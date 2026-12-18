// IndexedDB 저장 포트(port.mjs의 꼴). 자동 열쇠 저장소 하나 — 덧붙이기 한 번이 트랜잭션 하나라 탭 사이에서 원자적이다.
// 다른 탭 · 게임 틀이 덧붙이면 BroadcastChannel로 알린다(받는 쪽은 range로 꼬리만 읽는다 — 설계 §5-4 「탭과 틀」).
// 막이 트랜잭션(swap — 단계 4 계획 §22-4)은 지우기 세대를 열쇠 0의 머리 기록에 둔다(port.mjs).
import {
  APPS_KEY,
  appClearedError,
  appsMoved,
  clearedError,
  GEN_KEY,
  genOf,
  nextTurn,
  turnsOf,
} from './port.mjs';

const STORE = 'log';

const done = request =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const finished = transaction =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Atlas record: 저장이 취소됐다'));
    // 요청 하나의 오류가 트랜잭션으로 올라오는 동안에는 transaction.error가 아직 비어 있다 — 요청의 오류를 쓴다(아르곤 끝 판 C4).
    transaction.onerror = event =>
      reject(
        transaction.error ?? event?.target?.error ?? new Error('Atlas record: 저장에 실패했다'),
      );
  });

// 쓰기 트랜잭션 하나에 요청들을 낸다. 요청을 만드는 도중 동기 예외(값을 복제할 수 없음 · 잘못된 열쇠)가 나면 이미 낸 요청까지
// 트랜잭션째 되돌리고 그 예외를 던진다 — 그대로 두면 앞의 요청은 저절로 커밋되고 호출자는 실패를 받아 다시 쓰며 겹친다(GPT 끝 판 GB1).
async function atomically(transaction, issue) {
  const settled = finished(transaction);
  const requests = [];
  const track = request => requests.push(done(request));
  try {
    issue(transaction.objectStore(STORE), track);
  } catch (error) {
    for (const request of requests) request.catch(() => {});
    try {
      transaction.abort();
    } catch {
      // 이미 끝난 트랜잭션 — 되돌릴 것이 없다.
    }
    await settled.catch(() => {});
    throw error;
  }
  const [results] = await Promise.all([Promise.all(requests), settled]);
  return results;
}

const abortQuietly = transaction => {
  try {
    transaction.abort();
  } catch {
    // 이미 끝난 트랜잭션 — 되돌릴 것이 없다.
  }
};

// 막이 트랜잭션(단계 4 계획 §22-4 「늦게 쓰는 탭의 막이」) — 같은 쓰기 트랜잭션에서 머리 기록(GEN_KEY)의 지우기 세대와 앱 머리 기록(APPS_KEY)의
// 앱 차례를 먼저 읽고, 세대가 expect와 다르면 CLEARED로, 넘겨받은 앱의 차례(apps)가 하나라도 다르면 APP_CLEARED로 아무것도 쓰지 않고 되돌린다
// (미리 서울 기록 약속 개정안 5-2). 같으면 뒤 읽기의 onsuccess 안에서(트랜잭션이 아직 살아 있다 — 같은 트랜잭션의 요청은 낸 차례로 답한다) 나머지
// 요청을 낸다 — 읽기와 쓰기 사이에 다른 탭의 비우기가 끼지 못한다. 요청을 내다 동기 예외가 나면 트랜잭션째 되돌리고 그 예외를 던진다(atomically와
// 같은 규칙). issue(store, track, head, fail) — head는 읽은 { gen, turns }. track(요청)은 그 요청의 약속을 돌려준다. 요청의 onsuccess 안에서 요청을
// 더 낼 때(같은 트랜잭션) 그 안의 동기 예외는 fail(예외)로 넘긴다 — 트랜잭션째 되돌리고 그 예외를 던진다. 돌려주는 값은 track한 요청들의 결과(낸 차례).
async function fenced(transaction, { expect = null, apps = null }, issue) {
  const settled = finished(transaction);
  const store = transaction.objectStore(STORE);
  const outcome = { stale: null, moved: null, error: null, requests: [] };
  const fail = error => {
    outcome.error = error;
    abortQuietly(transaction);
  };
  const track = request => {
    const result = done(request);
    outcome.requests.push(result);
    return result;
  };
  const genRead = store.get(GEN_KEY);
  const appsRead = store.get(APPS_KEY);
  appsRead.onsuccess = () => {
    const head = { gen: genOf(genRead.result), turns: turnsOf(appsRead.result) };
    if (expect !== null && head.gen !== expect) outcome.stale = head.gen;
    else if (appsMoved(apps, head.turns)) outcome.moved = head.turns;
    if (outcome.stale !== null || outcome.moved !== null) {
      abortQuietly(transaction);
      return;
    }
    try {
      issue(store, track, head, fail);
    } catch (error) {
      fail(error);
    }
  };
  try {
    await settled;
  } catch (error) {
    for (const request of outcome.requests) request.catch(() => {});
    if (outcome.stale !== null) throw clearedError(outcome.stale);
    if (outcome.moved !== null) throw appClearedError(outcome.moved);
    throw outcome.error ?? error;
  }
  return Promise.all(outcome.requests);
}

// 막이 트랜잭션 swap의 쓰기 — 지우기(removeAll이면 머리 기록 둘까지 지우는 store.clear() 뒤 세대와 앱 머리 기록을 다시 쓴다 — 앱 차례는
// 그대로, 개정안 5-2) · 제자리 바꾸기(put — 읽은 기록의 열쇠 그대로, 지우는 열쇠와 머리 기록은 빼고, port.mjs swap) · 세대 · 앱 차례(app — 그
// 앱의 차례를 turn으로) · 덧붙이기. 덧붙인 요청의 약속을 added에 모은다. 고를 것이 없으면(plan이 null이거나 새 차례가 이미 지난 차례) 아무것도
// 쓰지 않는다.
function issueSwap(store, track, { removeAll, gen, head, app, turn, remove, append, put }, added) {
  if (!remove && !append && !put) return;
  if (removeAll) {
    track(store.clear());
    track(store.put({ kind: 'gen', gen: gen ?? head.gen }, GEN_KEY));
  } else issueEdits(store, track, { gen, remove, put });
  issueTurns(store, track, { removeAll, head, app, turn });
  for (const value of append ?? []) added.push(track(store.add(value)));
}

// 통째로 지우지 않는 swap의 쓰기 — 지울 열쇠, 제자리 바꾸기(지우는 열쇠와 머리 기록은 빼고), 세대.
function issueEdits(store, track, { gen, remove, put }) {
  const gone = new Set(remove ?? []);
  for (const key of gone) track(store.delete(key));
  for (const { key, value } of put ?? [])
    if (key > GEN_KEY && !gone.has(key)) track(store.put(value, key));
  if (gen !== null) track(store.put({ kind: 'gen', gen }, GEN_KEY));
}

// 앱 머리 기록 — 이 앱만 비우기면 그 앱의 차례를 turn으로, removeAll이면 읽은 차례 그대로 다시 쓴다(store.clear()가 지웠다 — 개정안 5-2).
function issueTurns(store, track, { removeAll, head, app, turn }) {
  if (app != null)
    track(store.put({ kind: 'apps', turns: { ...head.turns, [app]: turn } }, APPS_KEY));
  else if (removeAll && Object.keys(head.turns).length)
    track(store.put({ kind: 'apps', turns: head.turns }, APPS_KEY));
}

// 같은 트랜잭션에서 머리 기록 둘 말고 든 기록을 모두 읽어 decide(rows)에 넘긴다 — 값 읽기의 onsuccess 안이라 트랜잭션이 아직 살아 있어 decide가
// 낸 쓰기도 같은 트랜잭션이다(열쇠 · 값 읽기는 낸 차례로 답한다). decide가 던지면 fail로 넘겨 트랜잭션째 되돌린다.
function readAll(store, decide, fail) {
  const keyRead = store.getAllKeys();
  const valueRead = store.getAll();
  valueRead.onsuccess = () => {
    try {
      decide(
        keyRead.result
          .map((key, i) => ({ key, value: valueRead.result[i] }))
          .filter(row => row.key !== GEN_KEY && row.key !== APPS_KEY),
      );
    } catch (error) {
      fail(error);
    }
  };
}

// 같은 트랜잭션에서 after 뒤의 기록(머리 기록 둘은 빼고)을 읽어 decide(rows)에 넘긴다(꼬리 계획 — port.mjs append). 범위는 IDBKeyRange로
// 거르고, 범위가 없는 곳(시험의 가짜)에서는 모두 읽어 거른다. 값 읽기의 onsuccess 안이라 decide가 낸 쓰기도 같은 트랜잭션이다. decide가
// 던지면 fail로 넘겨 트랜잭션째 되돌린다.
function readTail(store, after, decide, fail) {
  const range = globalThis.IDBKeyRange?.lowerBound(after, true) ?? null;
  const keyRead = store.getAllKeys(range);
  const valueRead = store.getAll(range);
  valueRead.onsuccess = () => {
    try {
      decide(
        keyRead.result
          .map((key, i) => ({ key, value: valueRead.result[i] }))
          .filter(row => row.key > after),
      );
    } catch (error) {
      fail(error);
    }
  };
}

// 열기가 다른 연결에 막혔을 때(뒤 판 엔진이 저장소 꼴을 올리는데 옛 판 탭이 연결을 쥔 채) 기다리는 한도 — 넘으면 STORAGE_FAILED로
// 거절해 coach.ready가 거절도 없이 멈추지 않게 한다(단계 4 §18-5-5 G3). 시험만 blockedWait로 바꾼다.
export const BLOCKED_WAIT_MS = 3000;

const storageFailed = (message, cause) =>
  Object.assign(new Error(`Atlas record: ${message}`), { code: 'STORAGE_FAILED', cause });

// 열기 — 막히면(onblocked) 한도 뒤 거절하고, 그 뒤 늦게 열린 연결은 바로 닫는다(아무도 들지 않은 연결이 다른 탭의 판 올리기를 막지 않게).
function openDb(indexedDB, name, wait) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name, 1);
    let timer = null;
    let gaveUp = false;
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains(STORE))
        open.result.createObjectStore(STORE, { autoIncrement: true });
    };
    open.onblocked = () => {
      if (timer) return;
      timer = setTimeout(() => {
        gaveUp = true;
        reject(storageFailed('다른 연결이 저장소를 놓지 않는다'));
      }, wait);
      timer.unref?.();
    };
    open.onsuccess = () => {
      clearTimeout(timer);
      if (gaveUp) open.result.close();
      else resolve(open.result);
    };
    open.onerror = () => {
      clearTimeout(timer);
      reject(open.error ?? storageFailed('저장소를 열지 못했다'));
    };
  });
}

export async function idbPort(
  name,
  {
    indexedDB = globalThis.indexedDB,
    channel = null,
    blockedWait = BLOCKED_WAIT_MS,
    onClosed = null,
  } = {},
) {
  if (!indexedDB)
    throw Object.assign(new Error('Atlas record: IndexedDB가 없다'), {
      code: 'STORAGE_UNAVAILABLE',
    });
  const db = await openDb(indexedDB, name, blockedWait);
  // 다른 탭(뒤 판 엔진)이 저장소 꼴을 올리려 하거나 판이 오른 저장소를 열어 이 판 저장소를 지우면 이 연결을 닫아 비켜 준다 — 첫 공개 판에
  // 이 손잡이가 없으면 뒤 판에서는 고칠 수 없다(옛 탭은 이미 떠 있다, G3). 닫힌 뒤의 읽기 · 쓰기는 던지고 기록부는 저장 실패로 받는다.
  // 닫은 것은 onClosed로 알린다 — 호스트가 셸에 알려 판을 다시 정하게(Fable 5.2 끝 판 F5 — 저장 안 되는 연습이 알림 없이 이어졌다).
  db.onversionchange = () => {
    db.close();
    try {
      onClosed?.();
    } catch {
      // 알림이 던져도 연결은 닫혔다
    }
  };
  const each = async (range = null) => {
    const transaction = db.transaction(STORE, 'readonly');
    const store = transaction.objectStore(STORE);
    const [keys, values] = await Promise.all([
      done(store.getAllKeys(range)),
      done(store.getAll(range)),
    ]);
    return keys.map((key, i) => ({ key, value: values[i] }));
  };
  return {
    appTurns: true,
    tailPlan: true,
    read: () => each(),
    range: afterKey => each(globalThis.IDBKeyRange.lowerBound(afterKey, true)),
    // expect(지우기 세대) · apps(앱 차례)를 주면 막이 트랜잭션으로 덧붙인다(위 fenced — port.mjs append). plan을 주면 막이를 지난 뒤
    // 같은 트랜잭션에서 after 뒤의 꼬리를 읽고, 값 읽기의 onsuccess 안에서 plan이 고른 값을 덧붙인다(꼬리 계획 — 위 readTail).
    async append(values, { expect = null, apps = null, after = null, plan = null } = {}) {
      const transaction = db.transaction(STORE, 'readwrite');
      const issue = (store, track, _head, fail) => {
        if (!plan) {
          for (const value of values) track(store.add(value));
          return;
        }
        const add = chosen => {
          for (const value of chosen ?? []) track(store.add(value));
        };
        readTail(store, after ?? 0, rows => add(plan(rows)), fail);
      };
      const keys =
        expect === null && apps == null && !plan
          ? await atomically(transaction, issue)
          : await fenced(transaction, { expect, apps }, issue);
      // 알림은 저장과 따로 — 커밋한 뒤 채널이 닫혀 던져도 저장된 열쇠를 돌려준다(실패로 돌리면 다시 써서 겹친다, GPT 끝 판 GB2).
      try {
        if (keys.length) channel?.postMessage({ appended: keys.at(-1) });
      } catch {
        // 다른 탭은 다음 읽기에서 꼬리를 본다.
      }
      return keys;
    },
    async remove(keys) {
      await atomically(db.transaction(STORE, 'readwrite'), (store, track) => {
        for (const key of keys) track(store.delete(key));
      });
    },
    // 막이 트랜잭션(위 fenced · port.mjs swap). removeAll은 머리 기록까지 지우는 store.clear()라 같은 트랜잭션에서 세대와 앱 머리 기록을
    // 다시 쓴다. app의 새 차례는 to(없으면 읽은 차례 + 1)이고, 읽은 차례보다 크지 않으면 아무것도 쓰지 않는다(port.mjs swap).
    // plan을 주면 막이를 지난 뒤 같은 트랜잭션에서 기록을 모두 읽고(열쇠 · 값 — 같은 차례로 답한다), 값 읽기의 onsuccess 안에서 plan이 고른 것을
    // 지우고 덧붙인다(port.mjs swap — 계정 비우기의 넷째 걸음, 4-5 코드 검수 GPT GB1).
    async swap({
      expect = null,
      gen = null,
      app = null,
      to = null,
      removeAll = false,
      remove = [],
      append = [],
      plan = null,
    } = {}) {
      const added = [];
      await fenced(db.transaction(STORE, 'readwrite'), { expect }, (store, track, head, fail) => {
        const { current, turn, late } = nextTurn(head.turns, app, to);
        const write = chosen =>
          issueSwap(
            store,
            track,
            { removeAll, gen, head, app, turn, ...(late ? null : chosen) },
            added,
          );
        if (!plan) write({ remove, append });
        else readAll(store, rows => write(plan(rows, turn, current)), fail);
      });
      const keys = await Promise.all(added);
      try {
        channel?.postMessage({ appended: keys.at(-1) ?? null });
      } catch {
        // 다른 탭은 다음 읽기에서 꼬리를 본다.
      }
      return keys;
    },
    async close() {
      db.close();
    },
  };
}
