// 지금 판 엔진(690f2f40d)으로 연 탭과 새 엔진이 쓴 계정 잇기 줄(계정 잇기 설계 5절 「옛 엔진 탭」 — docs/디자인/몽글앱_계정잇기_20261218/README.md).
//   F1: 옛 기록부가 이 앱 옮김 표지(kind 'app-mark')와 책 이름 · 앱이 실린 사건 줄을 읽어도, LEVEL(다른 체험)의 손님 → 계정 옮기기 고르기
//       (guestUpload)의 경계와 범위는 그 줄 · 칸이 없을 때와 같다.
//   6-GA9: 같은 저장소(IndexedDB)를 옛 엔진의 LEVEL 손님 탭과 새 엔진 탭이 함께 열어도 옛 탭이 저장을 이어 간다(새 엔진이 꼴 판을 올리지 않는다).
//   5-A6: 옛 엔진의 올리기 문은 'app'만 안다 — 서버가 'app-gen'만 알리면 옛 기록부는 이 앱 사건을 올리지 않는다(세대 없이 올려 막히지 않게).
// 옛 엔진은 git 역사에서 꺼낸다(support/old-engine.mjs) — 역사가 없는 사본에서는 건너뛴다.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCoach,
  EVENT_TYPES,
  idbPort,
  M_ITEMS,
  MAP,
  memoryPort,
  MONGLE,
  MONGLE_KEYS,
  newKey,
  practise,
  rowsOf,
  storeName,
  T0,
  W_ITEMS,
  WORLD,
} from '../support/app-reset.mjs';
import { fakeIndexedDB, installKeyRange } from '../support/fake-idb.mjs';
import { oldEngine } from '../support/old-engine.mjs';
import { subject } from '../support/subject.mjs';
import { clock } from './support.mjs';

installKeyRange();
const { acquireHost, releaseHost } = await subject('coach/host.mjs');
const { PARAMS } = await subject('params.mjs');

const old = oldEngine();
const skip = old ? false : 'git 역사에 지금 판 엔진(690f2f40d)이 없다';
const O = old && {
  ...(await old.load('record/log.mjs')),
  ...(await old.load('record/idb.mjs')),
  ...(await old.load('record/adapt.mjs')),
  memory: (await old.load('memory/index.mjs')).createMemory((await old.load('params.mjs')).PARAMS),
  PARAMS: (await old.load('params.mjs')).PARAMS,
  createCoach: (await old.load('coach/index.mjs')).createCoach,
  installHostMaker: (await old.load('coach/host.mjs')).installHostMaker,
};

const ACCOUNT = 'acct-old';
const moveOf = book => ({ id: `move-${book}`, account: ACCOUNT, revision: 1, gen: 0, book });

// 옛 엔진의 창 — 호스트 등록부를 새 엔진과 나눈다(창 등록부의 이름이 같아 한 창이면 먼저 건 만들개를 함께 쓴다).
function oldWindow() {
  const top = {
    location: { origin: 'https://synk.test' },
    addEventListener() {},
    removeEventListener() {},
  };
  top.parent = top;
  O.installHostMaker(top, { openPort: () => memoryPort() });
  return top;
}

// 읽기만 하는 포트 — 준 줄(열쇠 그대로)을 보여 주고 쓰기는 보이지 않게 받는다(옛 기록부가 열 때 손님 요약을 저장해도 견줄 줄이 바뀌지 않게).
function frozenPort(rows) {
  const shown = structuredClone(rows);
  let next = Math.max(0, ...rows.map(row => row.key)) + 1;
  return {
    tailPlan: true,
    appTurns: true,
    read: async () => structuredClone(shown),
    range: async after => structuredClone(shown.filter(row => row.key > after)),
    append: async values => values.map(() => (next += 1)),
    swap: async () => [],
    remove: async () => {},
    close: async () => {},
  };
}
// 계정 잇기 줄 · 칸을 벗긴 줄 — 표지 줄을 빼고 사건 줄의 책 이름 · 앱을 지운다. 열쇠는 그대로다.
const stripped = rows =>
  rows
    .filter(row => row.value?.kind !== 'app-mark')
    .map(row => {
      if (row.value?.kind !== 'event') return row;
      const { book, app, ...rest } = row.value;
      return { key: row.key, value: rest };
    });
const plainOf = plan => ({
  until: plan.until,
  current: plan.current.map(event => event.id),
  legacy: plan.legacy.map(event => event.id),
  legacyExclusions: plan.legacyExclusions.map(event => event.id),
  touches: [...plan.touches.keys()].sort(),
});

test('F1 — 옛 기록부가 이 앱 옮김 표지와 책 이름이 든 줄을 읽어도 LEVEL의 손님 → 계정 옮기기 고르기는 경계(로그아웃 표지)와 범위가 그 줄 · 칸이 없을 때와 같다', {
  skip,
}, async () => {
  const time = clock(T0);
  const port = memoryPort();
  const levelKey = newKey();
  const open = (game, extra = {}) =>
    createCoach({
      gameId: game,
      appTag: game === MONGLE,
      map: MAP,
      seed: 'old-books',
      dayOffset: 0,
      ...extra,
      host: { guest: true, port, key: extra.key ?? newKey(), now: time.now },
    });
  const level = open(WORLD, { key: levelKey });
  const mongle = open(MONGLE, { book: 'b1' });
  await Promise.all([level.ready, mongle.ready]);
  const before = await practise(level, W_ITEMS.slice(0, 2), time);
  // LEVEL 경계 — 로그아웃 표지(그 뒤의 손님 기록만 옮긴다)
  const host = await acquireHost({ key: levelKey, params: PARAMS, now: time.now, guest: true });
  await host.turn('move', () => host.trail.record.mark({ mark: 'logout' }));
  const m1 = await practise(mongle, M_ITEMS.slice(0, 2), time);
  const after = await practise(level, W_ITEMS.slice(2, 4), time);
  await host.trail.refresh();
  time.advance();
  const onMongle = level.exclude(m1[1]); // 이 앱 답을 겨눈 LEVEL 코치의 제외 — 이 앱 몫
  time.advance();
  const onOwn = level.exclude(after[1]);
  assert.equal((await mongle.moveBook(moveOf('b1'))).ok, true);
  mongle.setBook('b2');
  const m2 = await practise(mongle, [M_ITEMS[2]], time);
  const last = await practise(level, [W_ITEMS[4]], time);
  await host.trail.refresh();
  releaseHost(host);
  for (const coach of [level, mongle]) coach.dispose();
  const rows = await port.read();
  assert.ok(
    rows.some(row => row.value?.kind === 'app-mark'),
    '표지 줄이 있다',
  );
  assert.ok(rows.some(row => row.value?.kind === 'event' && row.value.book === 'b2'));
  const openOld = async source =>
    O.openRecord({
      port: frozenPort(source),
      revision: 0,
      guest: true,
      memory: O.memory,
      params: O.PARAMS,
      index: O.EMPTY_INDEX,
      now: time.now,
    });
  const withRows = (await openOld(rows)).guestUpload(1, { account: ACCOUNT });
  const without = (await openOld(stripped(rows))).guestUpload(1, { account: ACCOUNT });
  assert.deepEqual(plainOf(withRows), plainOf(without));
  // 고른 것 — 경계 뒤의 LEVEL 몫만(이 앱 몫과 그 몫을 겨눈 제외는 아니다)
  const picked = new Set(plainOf(withRows).current);
  for (const id of [...after, onOwn.id, ...last]) assert.ok(picked.has(id), `고른다 ${id}`);
  for (const id of [...before, ...m1, ...m2, onMongle.id])
    assert.equal(picked.has(id), false, `고르지 않는다 ${id}`);
  assert.ok(withRows.until >= Math.max(...rows.map(row => row.key)) - 1);
});

test('6-GA9 — 같은 IndexedDB 저장소를 옛 엔진의 LEVEL 손님 탭과 새 엔진 탭이 함께 열어도, 새 엔진이 책 이름과 옮김 표지를 쓴 뒤 옛 탭이 저장을 이어 가고 새 탭도 그 쓰기를 읽는다(꼴 판을 올리지 않는다)', {
  skip,
}, async () => {
  const time = clock(T0);
  const fake = fakeIndexedDB();
  const oldTop = oldWindow();
  const oldLevel = O.createCoach({
    gameId: WORLD,
    map: MAP,
    seed: 'old-tab',
    dayOffset: 0,
    scope: oldTop,
    host: {
      guest: true,
      port: await O.idbPort('t', { indexedDB: fake }),
      key: newKey(),
      now: time.now,
    },
  });
  await oldLevel.ready;
  const newPort = await idbPort('t', { indexedDB: fake });
  const mongleKey = newKey();
  const mongle = createCoach({
    gameId: MONGLE,
    appTag: true,
    book: 'b1',
    map: MAP,
    seed: 'new-tab',
    dayOffset: 0,
    host: { guest: true, port: newPort, key: mongleKey, now: time.now },
  });
  await mongle.ready;
  const early = await practise(oldLevel, [W_ITEMS[0]], time);
  const moved = await practise(mongle, M_ITEMS.slice(0, 2), time);
  assert.equal((await mongle.moveBook(moveOf('b1'))).ok, true);
  // 표지 뒤에도 옛 탭이 저장한다
  const late = await practise(oldLevel, W_ITEMS.slice(1, 3), time);
  const check = await idbPort('t', { indexedDB: fake });
  const ids = new Set((await rowsOf(check, 'event')).map(row => row.value.event.id));
  for (const id of [...early, ...moved, ...late]) assert.ok(ids.has(id), `저장됐다 ${id}`);
  assert.equal((await rowsOf(check, 'app-mark')).length, 1);
  // 새 탭은 옛 탭의 쓰기를 읽고 옮긴 책을 손님 보기에서 뺀다
  const books = await mongle.books();
  assert.equal(books.marked[0].count, moved.length);
  // 표지 뒤의 옛 탭 쓰기는 새 탭의 기록부(같은 문서 호스트)가 실제로 읽어 손님 보기에 든다 — 다른 포트로 연 확인만으로는 새 탭이 못 읽어도
  // 지나갔다(GPT 화면 GE3)
  const host = await acquireHost({ key: mongleKey, params: PARAMS, now: time.now, guest: true });
  try {
    await host.trail.refresh();
    const held = new Set(host.trail.record.heldEvents().map(event => event.id));
    for (const id of late) assert.ok(held.has(id), `새 탭이 읽었다 ${id}`);
    for (const id of moved) assert.equal(held.has(id), false, `옮긴 책은 손님 보기에 없다 ${id}`);
  } finally {
    releaseHost(host);
  }
  for (const coach of [oldLevel, mongle]) coach.dispose();
});

test("5-A6 — 옛 엔진의 기록부는 서버가 'app-gen'만 알리면 새 엔진이 계정 저장소에 쓴 이 앱 사건을 올리지 않는다('app'을 알리면 올렸다)", {
  skip,
}, async () => {
  const time = clock(T0);
  const port = memoryPort();
  const key = storeName({ account: ACCOUNT, revision: 1 });
  const account = createCoach({
    gameId: MONGLE,
    appTag: true,
    map: MAP,
    seed: 'old-door',
    dayOffset: 0,
    host: { guest: false, account: ACCOUNT, revision: 1, key, port, now: time.now },
  });
  const level = createCoach({
    gameId: WORLD,
    map: MAP,
    seed: 'old-door',
    dayOffset: 0,
    host: { guest: false, account: ACCOUNT, revision: 1, key, port, now: time.now },
  });
  await Promise.all([account.ready, level.ready]);
  const app = await practise(account, M_ITEMS.slice(0, 2), time);
  const other = await practise(level, [W_ITEMS[0]], time);
  for (const coach of [account, level]) coach.dispose();
  const oldRecord = await O.openRecord({
    port,
    revision: 1,
    guest: false,
    memory: O.memory,
    params: O.PARAMS,
    index: O.EMPTY_INDEX,
    now: time.now,
  });
  const sent = accepts =>
    new Set(oldRecord.unsent(Number.POSITIVE_INFINITY, null, { accepts }).map(event => event.id));
  const gen = sent(['app-gen']);
  for (const id of app) assert.equal(gen.has(id), false, `'app-gen'이면 올리지 않는다 ${id}`);
  for (const id of other) assert.ok(gen.has(id), '다른 체험은 올린다');
  const door = sent(['app']);
  for (const id of app) assert.ok(door.has(id), `옛 문 'app'이면 올렸다 ${id}`);
  // 새 엔진이 쓴 이 앱 사건은 app 칸을 싣는다(옛 엔진이 그 몫을 가르는 근거)
  const events = (await rowsOf(port, 'event')).map(row => row.value.event);
  const presented = events.filter(event => event.type === EVENT_TYPES.presented);
  for (const event of presented)
    if (MONGLE_KEYS.has(event.itemKey)) assert.equal(event.app, MONGLE);
});
