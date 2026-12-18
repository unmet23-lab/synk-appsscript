// 손님 기기의 이 앱만 비우기 시험의 바탕(미리 서울 기록 약속 개정안 5-2 · 8절). 미리 서울(mongle-app)과 다른 체험(world-practice)의 문항을
// 한 지도에 두고, 같은 손님 저장소를 여러 탭이 여는 그릇(메모리 포트는 한 그릇을 함께 쓰고, IndexedDB는 같은 가짜 DB에 연결을 새로 연다)과
// 쓰기를 붙잡거나 실패시키는 감싸개를 둔다. 탭마다 저장소 이름(key)이 달라 호스트, 기록부, 차례, 알림 통로가 따로다. 다른 탭은 스스로 꼬리를
// 읽을 때만 바뀐 것을 안다. 같은 key로 열면 같은 문서(같은 호스트와 기록부)다. IndexedDB 위에 세우는 시험 파일은 맨 위에서
// installKeyRange()를 부른다(fake-idb.mjs).
import { clock, fakeMap } from '../coach/support.mjs';
import { fakeIndexedDB } from './fake-idb.mjs';
import { subject } from './subject.mjs';

export const { createCoach } = await subject('coach/index.mjs');
export const { memoryPort, storeName } = await subject('record/port.mjs');
export const { idbPort } = await subject('record/idb.mjs');
export const { EVENT_TYPES } = await subject('record/events.mjs');

export const MONGLE = 'mongle-app';
export const WORLD = 'world-practice';
export const T0 = Date.UTC(2026, 11, 9, 1, 0, 0);
export const RIGHT = Object.freeze({ correct: true, assessable: true });

const itemOf = (prefix, unit, i) =>
  Object.freeze({
    itemKey: `${prefix}.w${i}`,
    familyKey: `${prefix}.f${i}`,
    skillId: 'ko.reading.s0',
    difficulty: 1 + (i % 3),
    responseFormat: 'single-choice',
    units: Object.freeze([`ko.word.${unit}${i}`]),
    order: i,
    modality: 'reading',
  });
// 미리 서울 문항(열쇠가 mongle-app.으로 시작해 표시 없는 옛 몫의 뿌리 규칙에도 든다)과 다른 체험의 문항.
export const M_ITEMS = Object.freeze(Array.from({ length: 10 }, (_, i) => itemOf(MONGLE, 'm', i)));
export const W_ITEMS = Object.freeze(Array.from({ length: 10 }, (_, i) => itemOf('world', 'p', i)));
export const MAP = fakeMap([...M_ITEMS, ...W_ITEMS]);
export const MONGLE_KEYS = new Set(M_ITEMS.map(item => item.itemKey));

// 같은 손님 저장소. connect()는 탭 하나의 연결이다. IndexedDB는 failOn(쓰기 이름, 값, 열쇠)으로 고른 쓰기를 실패시킬 수 있다(fake-idb.mjs).
export const STORES = {
  memory() {
    const port = memoryPort();
    return { kind: 'memory', fake: null, connect: async () => port };
  },
  indexedDB({ failOn = null } = {}) {
    const fake = fakeIndexedDB({ failOn });
    return { kind: 'indexedDB', fake, connect: () => idbPort('t', { indexedDB: fake }) };
  },
};

let stores = 0;
export const newKey = () => `synk-atlas:app-reset-${process.pid}-${(stores += 1)}`;

// 탭 하나의 코치. game이 미리 서울이면 체험 표시를 켠다(appTag: false면 표시 없는 옛 코치). key가 같으면 같은 문서다. book은 그 탭의 지금
// 손님 책 이름(계정 잇기 설계 D5 — 주지 않으면 이름 없이 짓는다).
export async function openTab(
  port,
  {
    time,
    game = MONGLE,
    appTag = game === MONGLE,
    key = newKey(),
    onAppCleared = null,
    onAccount = null,
    health = null,
    prefs = null,
    setVariants = undefined,
    book = undefined,
  },
) {
  const coach = createCoach({
    gameId: game,
    appTag,
    setVariants,
    ...(book === undefined ? {} : { book }),
    onAppCleared,
    map: MAP,
    seed: 'app-reset',
    dayOffset: 0,
    host: { guest: true, port, key, now: time.now, onAccount, health, prefs },
  });
  await coach.ready;
  return coach;
}

// 시험 하나의 저장소, 시계, 연 코치(끝에 모두 놓는다). idle()은 그 저장소의 쓰기가 다 끝나도록 쉰다. options는 저장소에 넘긴다.
export function world(kind, options = {}) {
  const store = STORES[kind](options);
  const time = clock(T0);
  const opened = [];
  return {
    store,
    time,
    idle: () => (store.fake ? quietIdb(store.fake) : idle()),
    async tab(options = {}) {
      const port = options.port ?? (await store.connect());
      const coach = await openTab(port, { time, ...options });
      opened.push(coach);
      return coach;
    },
    close() {
      for (const coach of opened) {
        try {
          coach.dispose();
        } catch {
          // 시험이 먼저 놓았다
        }
      }
    },
  };
}

// 문항마다 내고 맞힌다. 제시와 답이 저장된 뒤에 돌아온다. [제시 번호, 답 번호, …]
export async function practise(coach, items, time) {
  const ids = [];
  for (const item of items) {
    time.advance();
    const pid = coach.present(item);
    time.advance();
    const answer = coach.answer(pid, RIGHT);
    if (!(await answer.stored)) throw new Error(`답이 저장되지 않았다(${item.itemKey})`);
    ids.push(pid, answer.eventId);
  }
  return ids;
}

// 메모리 포트의 저장과 뒤의 요약 저장이 다 끝나도록 몇 차례 쉰다. 메모리 포트와 차례(Web Locks)는 타이머 없이 돌아 setImmediate 차례로
// 넉넉하다(Windows의 setTimeout(0)은 한 차례가 15ms쯤이라 그것으로 쉬면 시험이 몇 배 느려진다).
export async function idle(turns = 60) {
  for (let i = 0; i < turns; i += 1) await new Promise(resolve => setImmediate(resolve));
}

// 가짜 IndexedDB는 요청과 커밋이 타이머 차례마다 하나씩 돈다. 저장소 내용(fake.rows()는 커밋마다 바뀐다)이 quiet 차례 동안 그대로일
// 때까지 쉰다(많아도 most 차례).
async function quietIdb(fake, { quiet = 12, most = 240 } = {}) {
  let last = fake.rows();
  let still = 0;
  for (let i = 0; i < most && still < quiet; i += 1) {
    await new Promise(resolve => setTimeout(resolve, 0));
    await idle(4);
    const now = fake.rows();
    still = now === last ? still + 1 : 0;
    last = now;
  }
}

export function spy() {
  const calls = [];
  const fn = value => {
    calls.push(value);
  };
  fn.calls = calls;
  return fn;
}

export const rowsOf = async (port, kind) =>
  (await port.read()).filter(row => row.value?.kind === kind);
export const eventsOf = async port => (await rowsOf(port, 'event')).map(row => row.value.event);
export const eventIds = async port => new Set((await eventsOf(port)).map(event => event.id));
// 머리 기록 둘. 앱 머리 기록(열쇠 -1)과 세대 기록(열쇠 0)이고, 없으면 null이다.
export async function headsOf(port) {
  const rows = await port.read();
  return {
    apps: rows.find(row => row.key === -1)?.value ?? null,
    gen: rows.find(row => row.key === 0)?.value ?? null,
  };
}
// 손님 요약 사본(local 기록의 값)에 접힌 문항 가운데 미리 서울 문항.
export const mongleFolded = value =>
  (value.summary?.lines?.item ?? []).map(([key]) => key).filter(key => MONGLE_KEYS.has(key));

// 사건을 쓰는 덧붙이기. 판의 결정과 마침(settleSet)은 값 없이 꼬리 계획(plan)으로 쓰므로 그것도 사건 쓰기로 본다(엔진 검수 GPT GC1 —
// 값만 보면 그 쓰기를 붙잡거나 실패시키지 못해 caught()가 끝없이 기다렸다).
export const isEventWrite = (values, options = null) =>
  values.some(value => value?.kind === 'event') || typeof options?.plan === 'function';
export const isSummaryWrite = values => values.some(value => value?.kind === 'local');

// 쓰기를 붙잡는 그릇. hold(고르기)부터 open()까지 고른 덧붙이기를 세워 둔다(고르기는 값 묶음과 덧붙이기 옵션을 받는다). held에는 붙잡은
// 덧붙이기의 값 묶음이 쌓이고, caught()는 마지막 hold() 뒤에 붙잡은 것이 생기면 풀린다 — 앞 hold()에서 붙잡은 것이 held에 남아 있어도
// 다음 hold()의 caught()는 새로 붙잡을 때까지 기다린다(엔진 검수 GPT GC2). outcomes에는 덧붙이기마다 쓴 값(kinds · values)과 결과(열쇠,
// 거절 코드)를 남긴다.
export function gated(port) {
  let chosen = null;
  let release = () => {};
  let gate = Promise.resolve();
  let onCaught = null;
  let from = 0;
  const held = [];
  const outcomes = [];
  async function append(values, options) {
    if (chosen?.(values, options)) {
      held.push(values);
      onCaught?.();
      await gate;
    }
    const kinds = values.map(value => value?.kind);
    try {
      const keys = await port.append(values, options);
      outcomes.push({ kinds, values, keys, code: null });
      return keys;
    } catch (error) {
      outcomes.push({ kinds, values, keys: null, code: error?.code ?? null });
      throw error;
    }
  }
  return {
    ...port,
    append,
    held,
    outcomes,
    hold(test = isEventWrite) {
      chosen = test;
      from = held.length;
      onCaught = null;
      gate = new Promise(resolve => {
        release = resolve;
      });
    },
    caught: () =>
      held.length > from
        ? Promise.resolve()
        : new Promise(resolve => {
            onCaught = resolve;
          }),
    open() {
      chosen = null;
      release();
    },
  };
}

// 비우기 트랜잭션 바로 앞에 한 번. 꼬리를 읽은 뒤 바꿔 쓰기(swap) 직전에 다른 탭의 일을 끼운다.
export function beforeSwap(port, work) {
  let pending = work;
  return {
    ...port,
    async swap(options) {
      const run = pending;
      pending = null;
      if (run) await run();
      return port.swap(options);
    },
  };
}

export const storageFailed = () =>
  Object.assign(new Error('저장소 실패'), { code: 'STORAGE_FAILED' });

// 저장이 실패하는 그릇. fail()부터 heal()까지 덧붙이기와 바꿔 쓰기가 던진다(only를 주면 그것이 고른 덧붙이기만 — 값 묶음과 덧붙이기 옵션을
// 받는다). 읽기는 그대로다.
export function flaky(port, only = () => true) {
  let failing = false;
  return {
    ...port,
    async append(values, options) {
      if (failing && only(values, options)) throw storageFailed();
      return port.append(values, options);
    },
    async swap(options) {
      if (failing && only([])) throw storageFailed();
      return port.swap(options);
    },
    fail: () => {
      failing = true;
    },
    heal: () => {
      failing = false;
    },
  };
}

// 옛 엔진 탭의 IndexedDB 쓰기. 앱 머리 기록을 모르는 옛 포트처럼 같은 가짜 DB에 트랜잭션 하나를 열어 write(store)가 낸 요청을 그대로 쓴다.
export async function oldEngine(fake, write) {
  const db = await new Promise(resolve => {
    const request = fake.open();
    request.onsuccess = () => resolve(request.result);
  });
  await new Promise((resolve, reject) => {
    const tx = db.transaction('records', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    write(tx.objectStore('records'));
  });
}
