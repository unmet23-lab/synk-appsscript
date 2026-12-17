// 시험용 가짜 IndexedDB — IndexedDB 규칙 가운데 기기 포트(src/record/idb.mjs)가 기대는 것만 흉내 낸다. 요청의 onsuccess 안에서 낸 요청도
// 같은 트랜잭션이고, 그 밖의 차례(타이머 · 다른 작업)에서 낸 요청은 비활성 트랜잭션이라 거절되며, 트랜잭션은 만든 차례로 하나씩 돌고 남은
// 요청이 없으면 한꺼번에 반영되고, abort하면 아무것도 반영되지 않는다. store.clear()는 열쇠 생성기를 되돌리지 않는다. 범위 읽기는 아래
// fakeKeyRange의 범위만 거른다(범위를 주지 않으면 모두 읽는다). 막이 시험(test/record/idb-fence.test.mjs)에서 꺼내 판 기록 시험과 함께 쓴다.
// 읽기 전용(readonly, 모드를 주지 않은 때도)으로 연 트랜잭션의 쓰기(add · put · delete · clear)는 진짜처럼 ReadOnlyError로 던진다(엔진 검수
// GPT GC3 — 모드를 무시하면 포트가 readwrite를 빠뜨려도 시험이 지났다). failOn(쓰기 이름, 값, 열쇠)이 참을 돌려주는 쓰기는 요청을 내기 전에
// 던진다(값을 복제할 수 없을 때처럼) — 막이 트랜잭션 안에서 지우기를 낸 뒤의 실패를 흉내 낸다.
// IDBKeyRange 흉내 — 포트가 쓰는 lowerBound만. 가짜 DB의 읽기는 범위를 받으면 includes로 거른다. 포트는 범위를 전역 IDBKeyRange로 만들므로,
// 쓰는 시험이 그 자리에 둔다(installKeyRange — 시험 파일은 저마다 프로세스에서 돈다).
// 열쇠가 아닌 lower(null · undefined · NaN 따위)는 진짜처럼 DataError로 던진다 — 비교로 흘리면 null이 0처럼 굴어 포트가 빈 자리를 넘겨도
// 시험이 지났다(엔진 검수 카본 C4). 가짜 DB의 열쇠는 수와 글만 쓴다.
const isKey = key => (typeof key === 'number' && !Number.isNaN(key)) || typeof key === 'string';
export const fakeKeyRange = Object.freeze({
  lowerBound(lower, open = false) {
    if (!isKey(lower))
      throw Object.assign(new Error('IDBKeyRange: 열쇠가 아니다'), { name: 'DataError' });
    return Object.freeze({
      lower,
      lowerOpen: open,
      includes: key => (open ? key > lower : key >= lower),
    });
  },
});
export function installKeyRange() {
  globalThis.IDBKeyRange ??= fakeKeyRange;
}
const within = (keys, range) => (range ? keys.filter(key => range.includes(key)) : keys);

export function fakeIndexedDB({ failOn = null } = {}) {
  let rows = new Map();
  let next = 1;
  const later = fn => setTimeout(fn, 0);
  const sorted = map => [...map.keys()].sort((a, b) => a - b);
  // 트랜잭션은 만든 차례로 하나씩 돈다 — 앞 트랜잭션이 끝나야 다음이 시작하고, 시작할 때 저장소를 읽는다. 시작 전에 낸 요청은 기다린다
  // (4-5 끝 판 GPT GF1 — 만들 때 저장소를 베끼면 겹쳐 돈 두 쓰기의 앞 것이 뒤 것에 덮였다).
  // 차례 넘기기 — 기다리는 트랜잭션이 있으면 busy를 내리지 않고 그것에 넘긴다. 내렸다가 다음 차례에 시작하게 두면, 그 틈에 뒤에 만든
  // 트랜잭션이 바로 시작해 앞에 만든 것과 겹쳐 돌았고 둘이 같은 열쇠를 써 앞 쓰기가 사라졌다(진짜 IndexedDB는 만든 차례를 지킨다 — 미리 서울
  // 판 기록 시험이 찾음, 12-17).
  let busy = false;
  const waiting = [];
  const done = () => {
    const start = waiting.shift();
    if (start) later(start);
    else busy = false;
  };
  function transaction(_names, mode = 'readonly') {
    const tx = { oncomplete: null, onabort: null, onerror: null, error: null };
    // 쓰기 요청을 내기 전 — 읽기 전용이면 진짜처럼 던지고, 시험이 고른 쓰기면 실패로 던진다
    const writable = (name, value, key) => {
      if (mode !== 'readwrite')
        throw Object.assign(new Error(`읽기 전용 트랜잭션의 ${name}`), { name: 'ReadOnlyError' });
      if (failOn?.(name, value, key))
        throw Object.assign(new Error(`가짜 저장소가 ${name}를 거절했다`), { name: 'DataError' });
    };
    let staged = null;
    let stagedNext = 0;
    let pending = 0;
    let started = false;
    let state = 'live'; // live · done · aborted
    // 요청을 받는 때(실제 IndexedDB의 active 플래그)는 트랜잭션을 만든 차례와 요청마다 onsuccess를 부르는 차례뿐이다 — 그 차례의
    // 마이크로태스크가 다 돈 뒤 내린다. 내렸을 때 남은 요청이 없으면 곧 커밋한다(자동 커밋). 그 뒤의 차례(타이머 · 다른 작업)에서 낸
    // 요청은 TransactionInactiveError다(4-5 끝 판 카본 F2 — 끝남과 활성을 한 상태로 합쳐 두면 그런 변경도 시험을 지났다).
    let active = true;
    const queued = [];
    const commit = () => {
      state = 'done';
      rows = staged;
      next = stagedNext;
      later(() => tx.oncomplete?.());
      done();
    };
    const settle = async () => {
      for (let tick = 0; tick < 64; tick += 1) await null;
      active = false;
      if (state === 'live' && started && pending === 0) commit();
    };
    const run = (op, req) =>
      later(() => {
        pending -= 1;
        if (state !== 'live') return;
        req.result = op();
        active = true;
        req.onsuccess?.();
        void settle();
      });
    const start = () => {
      if (state !== 'live') {
        done(); // 시작 전에 되돌린 트랜잭션 — 차례를 다음에 넘긴다
        return;
      }
      busy = true;
      started = true;
      staged = new Map(rows);
      stagedNext = next;
      for (const [op, req] of queued.splice(0)) run(op, req);
      void settle();
    };
    const issue = op => {
      if (state !== 'live' || !active)
        throw Object.assign(new Error('비활성 트랜잭션'), { name: 'TransactionInactiveError' });
      const req = { onsuccess: null, onerror: null, result: undefined, error: null };
      pending += 1;
      if (started) run(op, req);
      else queued.push([op, req]);
      return req;
    };
    tx.abort = () => {
      if (state !== 'live')
        throw Object.assign(new Error('끝난 트랜잭션'), { name: 'InvalidStateError' });
      const wasStarted = started;
      state = 'aborted';
      active = false;
      later(() => {
        tx.error = Object.assign(new Error('aborted'), { name: 'AbortError' });
        tx.onabort?.();
      });
      if (wasStarted) done();
    };
    tx.objectStore = () => ({
      get: key => issue(() => structuredClone(staged.get(key))),
      add(value) {
        writable('add', value);
        const copy = structuredClone(value);
        return issue(() => {
          const key = stagedNext++;
          staged.set(key, copy);
          return key;
        });
      },
      put(value, key) {
        writable('put', value, key);
        const copy = structuredClone(value);
        return issue(() => {
          staged.set(key, copy);
          return key;
        });
      },
      delete(key) {
        writable('delete', undefined, key);
        return issue(() => void staged.delete(key));
      },
      clear() {
        writable('clear');
        return issue(() => void staged.clear());
      },
      getAllKeys: (range = null) => issue(() => within(sorted(staged), range)),
      getAll: (range = null) =>
        issue(() => within(sorted(staged), range).map(key => structuredClone(staged.get(key)))),
    });
    if (busy) waiting.push(start);
    else start();
    void settle(); // 만든 차례 — 요청이 하나도 없는 트랜잭션도 끝난다
    return tx;
  }
  const db = {
    objectStoreNames: { contains: () => true },
    transaction,
    onversionchange: null,
    close() {},
  };
  return {
    rows: () => rows,
    open() {
      const req = { onsuccess: null, onerror: null, result: db };
      later(() => req.onsuccess?.());
      return req;
    },
  };
}
