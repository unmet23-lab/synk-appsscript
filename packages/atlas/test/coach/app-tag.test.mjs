// 체험 표시(app 칸 — 미리 서울 기록 약속 개정안 5-2 첫 항목, 8절 「appTag 코치의 모든 사건」과 거절의 「잘못된 app 값」). 코치를 appTag로 만든
// 제품(처음에는 미리 서울 하나)만 2판 사건 모두에 게임 이름을 싣는다 — 판에 묶이지 않는 본인 말(unit.stated) · 제외 · 판 응답까지. 손님 기록을
// 옮긴 표지(record.carried)는 모든 체험의 옮긴 기록을 함께 덮으므로 싣지 않는다. 표시를 켜지 않은 코치의 사건은 지금과 같다.
// 잘못된 값은 쓰기 전에 TypeError다 — 코치 옵션 appTag가 참거짓이 아니거나, 체험 표시를 켜지 않은 게임의 appTag(만들 때), 사건 검사에서 app
// 칸의 꼴이 게임 이름이 아닌 사건.
import assert from 'node:assert/strict';
import test from 'node:test';
import { rng } from '../support/seeds.mjs';
import { subject } from '../support/subject.mjs';
import {
  bankOf,
  checkEvent,
  clock,
  createCoach,
  fakeMap,
  memoryPort,
  openCoach,
  STEP,
  T0,
} from './support.mjs';

const { createEvent, eventId, partitionLinks } = await subject('record/events.mjs');

const APP = 'mongle-app';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let stores = 0;
const keyOf = tag => `synk-atlas:app-tag-${process.pid}-${tag}-${(stores += 1)}`;
const eventsOf = async port =>
  (await port.read()).map(row => row.value?.event).filter(event => event != null);
// 번호들이 모두 포트에 들 때까지 — 제외 · 판 응답은 저장 약속을 돌려주지 않는다. 든 사건 전부를 돌려준다.
async function inPort(port, ids) {
  for (let i = 0; i < 400; i += 1) {
    const events = await eventsOf(port);
    const have = new Set(events.map(event => event.id));
    if (ids.every(id => have.has(id))) return events;
    await sleep(5);
  }
  assert.fail(`포트에 들지 않았다: ${ids.join(' · ')}`);
}
const typesOf = events => new Set(events.map(event => event.type));

test('appTag 코치의 모든 사건에 app이 실린다 — 제시 · 소리 전달 · 도움 · 답 · 본인 말(unit.stated)과 그 되돌림 · 제외 · 판 결정 · 마침 · 판 응답과 그 빼기', async () => {
  const items = bankOf(rng(5201), { items: 6 });
  const time = clock();
  const { coach, port } = await openCoach({ items, time, gameId: APP, appTag: true });
  const pid = coach.present(items[0]);
  const delivered = coach.delivery(pid, { audio: 'completed' });
  const helped = coach.help(pid, 'hint');
  time.advance(STEP);
  const first = coach.answer(pid, { correct: true, assessable: true });
  assert.equal(await first.stored, true);
  const stated = coach.tell(items[0].units[0], 'known');
  const untold = coach.untell(stated.id);
  assert.equal(await untold.stored, true);
  time.advance(STEP);
  const second = coach.present(items[1]);
  assert.equal(await coach.answer(second, { correct: false, assessable: true }).stored, true);
  const excluded = coach.exclude(first.eventId);
  const set = coach.finishSet({ kind: 'short' });
  assert.equal(await set.folded, true);
  const response = coach.feedback(set, 'helpful');
  const pulled = coach.excludeResponse(response.id);
  const events = await inPort(port, [
    pid,
    delivered.id,
    helped.id,
    first.eventId,
    stated.id,
    untold.event.id,
    second,
    excluded.id,
    set.decisionId,
    set.completionId,
    response.id,
    pulled.id,
  ]);
  assert.deepEqual(
    typesOf(events),
    new Set([
      'practice.presented',
      'practice.delivery',
      'practice.helped',
      'practice.attempted',
      'unit.stated',
      'record.excluded',
      'decision.made',
      'experience.completed',
      'feedback.given',
    ]),
    '2판 사건 종류(옮긴 표지 말고) 모두를 썼다',
  );
  for (const event of events) {
    assert.equal(event.app, APP, `${event.type} ${event.id}`);
    assert.doesNotThrow(() => checkEvent(event), '사건 검사를 지난다');
  }
  coach.dispose();
});

test('판 종류를 밝힌 appTag 코치도 — 첫 제시 앞의 판 결정, 닫을 때의 마침, 판 응답, 갚을 마침(completeSet)이 쓴 결정과 마침에 app이 실린다', async () => {
  const items = bankOf(rng(5202), { items: 4 });
  const time = clock();
  const { coach, port } = await openCoach({
    items,
    time,
    gameId: APP,
    appTag: true,
    setVariants: ['walk', 'homework'],
  });
  coach.startSet({ length: 2, variant: 'walk' });
  const pid = coach.present(items[0]);
  time.advance(STEP);
  assert.equal(await coach.answer(pid, { correct: true, assessable: true }).stored, true);
  const done = coach.finishSet();
  assert.equal(await done.folded, true);
  const response = coach.feedback(done, 'want_more');
  const point = await coach.clearPoint();
  assert.deepEqual(point, { gen: 0, turn: 0 });
  // 문서가 닫혀 마침을 못 쓴 판(결정도 없다) — 결정부터 쓰고 마침을 단다
  const owed = await coach.completeSet({
    setId: `set.${APP}.${T0}.owed01.1`,
    variant: 'homework',
    point,
  });
  assert.equal(owed.ok, true);
  assert.ok(owed.completionId);
  const events = await inPort(port, [
    pid,
    done.decisionId,
    done.completionId,
    response.id,
    owed.completionId,
  ]);
  const sets = events.filter(event =>
    ['decision.made', 'experience.completed'].includes(event.type),
  );
  assert.equal(sets.length, 4, '두 판의 결정과 마침');
  for (const event of events) {
    assert.equal(event.app, APP, `${event.type} ${event.id}`);
    assert.doesNotThrow(() => checkEvent(event));
  }
  coach.dispose();
});

test('손님 기록을 옮긴 표지(record.carried)에는 app을 싣지 않는다 — appTag 코치가 연 손님 저장소로 옛 장부를 옮겨도 그 표지는 모든 체험의 것이다', async () => {
  const items = bankOf(rng(5203), { items: 4 });
  const time = clock();
  const port = memoryPort();
  const legacy = async () => ({
    log: [],
    ledger: { keys: { [`family:${items[0].familyKey}`]: 1 }, cells: {} },
  });
  const { coach } = await openCoach({
    items,
    time,
    port,
    gameId: APP,
    appTag: true,
    host: { guest: true, port, key: keyOf('carried'), now: time.now, legacy },
  });
  const pid = coach.present(items[1]);
  assert.equal(await coach.answer(pid, { correct: true, assessable: true }).stored, true);
  const events = await inPort(port, [pid]);
  const carried = events.filter(event => event.type === 'record.carried');
  assert.equal(carried.length, 1, '옛 장부를 옮긴 표지 하나');
  assert.equal(Object.hasOwn(carried[0], 'app'), false, '옮긴 표지에는 체험 표시가 없다');
  for (const event of events.filter(event => event.type !== 'record.carried'))
    assert.equal(event.app, APP, `${event.type}에는 실린다`);
  assert.throws(
    () => checkEvent({ ...carried[0], app: APP }),
    { name: 'TypeError', message: /칸이 모자라거나 남는다/ },
    '사건 검사도 옮긴 표지의 app 칸을 받지 않는다',
  );
  coach.dispose();
});

test('appTag를 켜지 않은 코치의 사건에는 app 칸이 없다 — 같은 게임 이름(옛 미리 서울), appTag: false, 다른 체험 모두', async () => {
  const items = bankOf(rng(5204), { items: 4 });
  for (const options of [
    { gameId: APP },
    { gameId: APP, appTag: false },
    { gameId: 'world-mock' },
  ]) {
    const time = clock();
    const { coach, port } = await openCoach({ items, time, ...options });
    const pid = coach.present(items[0]);
    time.advance(STEP);
    const answered = coach.answer(pid, { correct: true, assessable: true });
    assert.equal(await answered.stored, true);
    const stated = coach.tell(items[0].units[0], 'relearn');
    const excluded = coach.exclude(answered.eventId);
    const set = coach.finishSet({ kind: 'short' });
    assert.equal(await set.folded, true);
    const response = coach.feedback(set, 'not_fit');
    const events = await inPort(port, [
      pid,
      answered.eventId,
      stated.id,
      excluded.id,
      set.completionId,
      response.id,
    ]);
    for (const event of events)
      assert.equal(Object.hasOwn(event, 'app'), false, `${JSON.stringify(options)} ${event.type}`);
    coach.dispose();
  }
});

test('거절 — 코치 옵션 appTag가 참거짓이 아니거나 체험 표시를 켜지 않은 게임의 appTag면 만들 때(쓰기 전에) TypeError다', async () => {
  const items = bankOf(rng(5205), { items: 3 });
  const map = fakeMap(items);
  const time = clock();
  const port = memoryPort();
  const host = { guest: true, port, key: keyOf('refuse'), now: time.now };
  for (const appTag of ['yes', 'true', 1, 0, null, {}, ['mongle-app']])
    assert.throws(
      () => createCoach({ gameId: APP, map, dayOffset: 0, host, appTag }),
      { name: 'TypeError', message: /appTag는 참거짓/ },
      JSON.stringify(appTag),
    );
  for (const gameId of ['world-mock', 'atlas', 'mongle-app.x', 'mongle-app2'])
    assert.throws(
      () => createCoach({ gameId, map, dayOffset: 0, host, appTag: true }),
      { name: 'TypeError', message: /체험 표시를 켜지 않은 게임/ },
      gameId,
    );
  assert.throws(
    () => createCoach({ map, dayOffset: 0, host, appTag: true }),
    { name: 'TypeError' },
    '게임 이름을 주지 않은 코치(atlas)도 표시를 켜지 않은 게임이다',
  );
  await sleep(10);
  assert.equal(port.size(), 0, '아무것도 쓰지 않았다');
  // appTag: false는 어느 게임에서나 받는다(지금 그대로)
  const plain = createCoach({ gameId: 'world-mock', map, dayOffset: 0, host, appTag: false });
  await plain.ready;
  plain.dispose();
});

test('거절 — 사건 검사는 app 칸의 꼴이 게임 이름이 아니면 TypeError다(묶음 검사도 받을 칸과 상관없이 던진다). 게임 이름 꼴이면 받는다', () => {
  const ids = { id: eventId(T0, 1, 'apptag00'), atMs: T0, revision: 0 };
  const event = createEvent('unit.stated', { unit: 'ko.word.u0', say: 'known', app: APP }, ids);
  assert.equal(checkEvent({ ...event }).app, APP);
  assert.doesNotThrow(
    () => checkEvent({ ...event, app: 'world-mock' }),
    '꼴만 본다 — 어느 게임이 표시를 켜는지는 코치가 본다',
  );
  const bad = [
    '',
    ' mongle-app',
    'mongle app',
    'mongle-app.',
    '.mongle-app',
    'mongle..app',
    'mongle/app',
    'é',
    'g'.repeat(81),
    1,
    true,
    null,
    ['mongle-app'],
    { app: APP },
  ];
  for (const app of bad) {
    assert.throws(
      () => checkEvent({ ...event, app }),
      { name: 'TypeError', message: /체험 표시\(app\)가 게임 이름이 아니다/ },
      JSON.stringify(app),
    );
    assert.throws(
      () => partitionLinks([{ ...event, app }], { find: () => null, accepts: ['app-gen'] }),
      { name: 'TypeError' },
      `묶음 검사 ${JSON.stringify(app)}`,
    );
  }
  assert.throws(
    () => createEvent('unit.stated', { unit: 'ko.word.u0', say: 'known', app: 'mongle app' }, ids),
    { name: 'TypeError' },
    '지을 때(쓰기 전에) 막는다',
  );
});
