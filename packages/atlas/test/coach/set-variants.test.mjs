// 판 종류를 밝힌 코치(미리 서울 기록 약속 개정안 5-1, 8절) — 판의 결정은 첫 제시에서, 마침은 닫을 때 한 번만 쓴다. 저장이 실패하면 같은 판의
// 다음 제시 · 닫기 · 다음 판 열기에서 한 번 다시 맞추고, 문서가 닫혀 못 쓴 마침은 제품이 적어 둔 갚을 마침(completeSet)으로 갚는다. 어느
// 길로 겹쳐도 한 판에 결정 하나, 한 결정에 마침 하나다(메모리 포트와 IndexedDB 포트 둘 다). 판 종류를 밝히지 않은 코치는 지금과 같은 사건을 낸다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { gated } from '../support/app-reset.mjs';
import { fakeIndexedDB, installKeyRange } from '../support/fake-idb.mjs';
import { subject } from '../support/subject.mjs';
import { clock, createCoach, EVENT_TYPES, fakeMap, memoryPort, openCoach } from './support.mjs';

const { idbPort } = await subject('record/idb.mjs');
installKeyRange();

const itemOf = (prefix, i) =>
  Object.freeze({
    itemKey: `t.${prefix}${i}`,
    familyKey: `t.${prefix}${i}`,
    skillId: 'ko.reading.s0',
    difficulty: 1,
    responseFormat: 'single-choice',
    units: Object.freeze([`ko.word.${prefix}${i}`]),
    order: i,
    modality: 'reading',
  });
const BANK = Array.from({ length: 8 }, (_, i) => itemOf('v', i));
const VARIANTS = ['walk', 'homework', 'more'];
// 이 개정을 아는 코치의 표 — 판 종류 · 체험 표시 · 이 앱 비우기(개정안 5-1 · 5-2)와 계정 잇기(설계 5절).
const CAPS = { setVariants: true, appTag: true, appReset: true, appMove: true };
const RIGHT = { correct: true, assessable: true };
const WRONG = { correct: false, assessable: true };
const QUOTA = () => Object.assign(new Error('디스크 가득'), { name: 'QuotaExceededError' });

// 저장(메모리 포트는 마이크로태스크, 가짜 IndexedDB는 트랜잭션마다 차례)이 다 끝나도록 몇 차례 쉰다.
const idle = async (turns = 30) => {
  for (let i = 0; i < turns; i += 1) await new Promise(resolve => setTimeout(resolve, 0));
};

// 미리 서울 코치 — 체험 표시를 켠 게임(mongle-app)에 차례 이름을 밝힌다. 같은 포트로 또 열면 다른 탭(다른 호스트 · 기록부)이다.
async function miri({ port = memoryPort(), time = clock(), ...rest } = {}) {
  const { coach } = await openCoach({
    items: BANK,
    port,
    time,
    gameId: 'mongle-app',
    appTag: true,
    setVariants: VARIANTS,
    ...rest,
  });
  return coach;
}

const PORTS = {
  memory: async () => {
    const port = memoryPort();
    return [port, port, port, port];
  },
  indexedDB: async () => {
    const fake = fakeIndexedDB();
    const one = () => idbPort('t', { indexedDB: fake });
    return [await one(), await one(), await one(), await one()];
  },
};

async function eventsOf(port) {
  return (await port.read()).filter(row => row.value.kind === 'event').map(row => row.value.event);
}
async function setRows(port, setId) {
  const events = await eventsOf(port);
  return {
    decisions: events.filter(e => e.type === EVENT_TYPES.setDecided && e.setId === setId),
    completions: events.filter(e => e.type === EVENT_TYPES.setCompleted && e.setId === setId),
  };
}
// 한 판에 결정 하나, 한 결정에 마침 하나(완료가 있으면 결정에 달렸다).
async function onePair(port, setId, { completed = true } = {}) {
  const { decisions, completions } = await setRows(port, setId);
  assert.equal(decisions.length, 1, `판 ${setId}의 결정은 하나다`);
  assert.equal(
    completions.length,
    completed ? 1 : 0,
    `판 ${setId}의 마침은 ${completed ? 1 : 0}개다`,
  );
  if (completed)
    assert.equal(completions[0].decisionId, decisions[0].id, '마침이 그 판의 결정에 달렸다');
  return { decision: decisions[0], completion: completions[0] ?? null };
}
// 판을 열고 문항 몇 개를 내고 답한다 — 판 번호를 돌려준다.
function walk(coach, { variant = 'walk', items = BANK.slice(0, 2), length = items.length } = {}) {
  const { setId } = coach.startSet({ length, variant });
  for (const item of items) coach.answer(coach.present(item), RIGHT);
  return setId;
}

// 바탕 판 엔진(개정 전)이 같은 장면에서 낸 사건 — 번호는 처음 나온 차례의 이름, 시각 칸은 뺐다. 제시는 칸 이름과 판 · 문항만 견준다.
const SNAPSHOT = [
  {
    type: 'practice.presented',
    setId: 's1',
    itemKey: 't.n0',
    fields:
      'arm audioRequired confounded difficulty editions expected familyKey firstExposure id itemKey modality reason responseFormat revision schema setId skillId type units',
  },
  {
    type: 'practice.presented',
    setId: 's1',
    itemKey: 't.n1',
    fields:
      'arm audioRequired confounded difficulty editions expected familyKey firstExposure id itemKey modality reason responseFormat revision schema setId skillId type units',
  },
  {
    type: 'practice.presented',
    setId: 's1',
    itemKey: 't.n2',
    fields:
      'arm audioRequired confounded difficulty editions expected familyKey firstExposure id itemKey modality reason responseFormat revision schema setId skillId type units',
  },
  {
    schema: 2,
    id: 'e4',
    type: 'decision.made',
    revision: 0,
    experienceId: 'snap-game.set',
    variant: 'short',
    setId: 's1',
  },
  {
    schema: 2,
    id: 'e5',
    type: 'practice.attempted',
    revision: 0,
    presentationId: 'e1',
    attemptNo: 1,
    verdict: 'correct',
    errorTags: [],
  },
  {
    schema: 2,
    id: 'e6',
    type: 'practice.attempted',
    revision: 0,
    presentationId: 'e2',
    attemptNo: 1,
    verdict: 'incorrect',
    errorTags: [],
  },
  {
    schema: 2,
    id: 'e7',
    type: 'practice.helped',
    revision: 0,
    presentationId: 'e3',
    helpId: 'hint',
    level: 'cue',
    contentRef: 'snap-game.hint',
  },
  {
    schema: 2,
    id: 'e8',
    type: 'practice.attempted',
    revision: 0,
    presentationId: 'e3',
    attemptNo: 1,
    verdict: 'correct',
    errorTags: [],
  },
  {
    schema: 2,
    id: 'e9',
    type: 'experience.completed',
    revision: 0,
    decisionId: 'e4',
    experienceId: 'snap-game.set',
    variant: 'short',
    setId: 's1',
  },
  {
    schema: 2,
    id: 'e10',
    type: 'practice.attempted',
    revision: 0,
    presentationId: 'e2',
    attemptNo: 2,
    verdict: 'correct',
    errorTags: [],
  },
  {
    schema: 2,
    id: 'e11',
    type: 'feedback.given',
    revision: 0,
    completionId: 'e9',
    value: 'helpful',
    decisionId: 'e4',
  },
  {
    type: 'practice.presented',
    setId: 's2',
    itemKey: 't.n3',
    fields:
      'arm audioRequired confounded difficulty editions expected familyKey firstExposure id itemKey modality reason responseFormat revision schema setId skillId type units',
  },
  {
    schema: 2,
    id: 'e13',
    type: 'decision.made',
    revision: 0,
    experienceId: 'snap-game.set',
    variant: 'diagnostic',
    setId: 's2',
  },
  {
    schema: 2,
    id: 'e14',
    type: 'practice.attempted',
    revision: 0,
    presentationId: 'e12',
    attemptNo: 1,
    verdict: 'correct',
    errorTags: [],
  },
  {
    schema: 2,
    id: 'e15',
    type: 'experience.completed',
    revision: 0,
    decisionId: 'e13',
    experienceId: 'snap-game.set',
    variant: 'diagnostic',
    setId: 's2',
  },
  { schema: 2, id: 'e16', type: 'unit.stated', revision: 0, unit: 'ko.word.n5', say: 'known' },
];

test('판 종류를 밝히지 않은 코치는 지금과 같은 사건을 낸다(바탕 판 엔진과 견준 스냅샷 — 결정과 마침을 finishSet에서 함께, app 칸 없음)', async () => {
  const items = Array.from({ length: 6 }, (_, i) => itemOf('n', i));
  const time = clock();
  const port = memoryPort();
  const { coach } = await openCoach({ items, port, time, seed: 'snap', gameId: 'snap-game' });
  coach.startSet({ length: 3 });
  time.advance();
  let pid = coach.present(items[0]);
  time.advance();
  coach.answer(pid, RIGHT);
  time.advance();
  pid = coach.present(items[1]);
  time.advance();
  coach.answer(pid, WRONG);
  time.advance();
  coach.answer(pid, RIGHT);
  time.advance();
  pid = coach.present(items[2]);
  time.advance();
  coach.help(pid, 'hint');
  time.advance();
  coach.answer(pid, RIGHT);
  time.advance();
  const done = coach.finishSet({ kind: 'short' });
  await done.folded;
  time.advance();
  coach.feedback(done, 'helpful');
  time.advance();
  pid = coach.present(coach.recommend(items.slice(3)).selected);
  time.advance();
  coach.answer(pid, RIGHT);
  time.advance();
  await coach.finishSet({ kind: 'diagnostic' }).folded;
  time.advance();
  coach.tell('ko.word.n5', 'known');
  await idle();
  const names = new Map();
  const sets = new Map();
  const label = (map, prefix, value) => {
    if (!map.has(value)) map.set(value, `${prefix}${map.size + 1}`);
    return map.get(value);
  };
  const shaped = (await eventsOf(port)).map(raw => {
    const event = { ...raw };
    for (const field of ['id', 'presentationId', 'targetId', 'decisionId', 'completionId'])
      if (typeof event[field] === 'string') event[field] = label(names, 'e', event[field]);
    if (typeof event.setId === 'string') event.setId = label(sets, 's', event.setId);
    delete event.at;
    delete event.atMs;
    if (event.type !== EVENT_TYPES.presented) return event;
    const fields = Object.keys(event).sort().join(' ');
    return { type: event.type, setId: event.setId, itemKey: event.itemKey, fields };
  });
  assert.deepEqual(shaped, SNAPSHOT);
  assert.deepEqual(coach.capabilities(), CAPS);
  coach.dispose();
});

test('capabilities() — 이 개정을 아는 코치는 얼린 { setVariants, appTag, appReset, appMove }를 알린다(옵션과 상관없이). 준비 전에는 NOT_READY', async () => {
  // 준비 전(await coach.ready 앞) — 엔진 검수 GPT GB6
  const early = createCoach({
    gameId: 'mongle-app',
    appTag: true,
    setVariants: VARIANTS,
    map: fakeMap(BANK),
    seed: 'caps-early',
    dayOffset: 0,
    host: {
      guest: true,
      port: memoryPort(),
      key: `synk-atlas:caps-early-${process.pid}`,
      now: clock().now,
    },
  });
  assert.throws(() => early.capabilities(), { code: 'NOT_READY' });
  await early.ready;
  assert.deepEqual(early.capabilities(), CAPS);
  early.dispose();
  const coach = await miri();
  const caps = coach.capabilities();
  assert.deepEqual(caps, CAPS);
  assert.ok(Object.isFrozen(caps));
  coach.dispose();
  assert.throws(() => coach.capabilities(), { code: 'DISPOSED' });
});

for (const [kind, ports] of Object.entries(PORTS)) {
  test(`${kind} — 밝힌 차례로 연 판: 첫 제시에 결정 하나, 끝까지 닫으면 같은 판 번호의 마침 하나. 닫기가 돌려준 번호가 저장된 번호다`, async () => {
    const [port] = await ports();
    const coach = await miri({ port });
    const { opened, setId } = coach.startSet({ length: 3, variant: 'homework' });
    assert.equal(opened, true);
    coach.answer(coach.present(BANK[0]), RIGHT);
    await idle();
    const first = await setRows(port, setId);
    assert.equal(first.decisions.length, 1, '첫 제시에서 결정을 쓴다');
    assert.equal(first.completions.length, 0);
    coach.answer(coach.present(BANK[1]), WRONG);
    coach.answer(coach.present(BANK[2]), RIGHT);
    const done = coach.finishSet();
    assert.equal(done.setId, setId);
    assert.equal(await done.folded, true);
    const { decision, completion } = await onePair(port, setId);
    assert.equal(decision.variant, 'homework');
    assert.equal(decision.experienceId, 'mongle-app.set');
    assert.equal(decision.app, 'mongle-app');
    assert.equal(completion.variant, 'homework');
    assert.equal(done.decisionId, decision.id);
    assert.equal(done.completionId, completion.id);
    const presented = (await eventsOf(port)).filter(e => e.type === EVENT_TYPES.presented);
    assert.ok(decision.id < presented[0].id, '결정은 그 판의 첫 제시보다 먼저다');
    coach.dispose();
  });

  test(`${kind} — 한 문항만 풀고 나간 판은 결정만 남고 마침이 없다. 문항을 안 낸 판은 아무것도 남기지 않고 번호가 null이다`, async () => {
    const [port, other] = await ports();
    const coach = await miri({ port });
    const { setId } = coach.startSet({ length: 4, variant: 'walk' });
    coach.answer(coach.present(BANK[0]), RIGHT);
    await idle();
    coach.dispose(); // 판 도중에 닫혔다
    await onePair(port, setId, { completed: false });

    const next = await miri({ port: other });
    const empty = next.startSet({ length: 2, variant: 'walk' });
    const done = next.finishSet();
    assert.equal(done.decisionId, null);
    assert.equal(done.completionId, null);
    assert.equal(done.folded, null);
    await idle();
    const rows = await setRows(port, empty.setId);
    assert.equal(rows.decisions.length + rows.completions.length, 0);
    next.dispose();
  });

  test(`${kind} — 결정 저장이 실패하면 같은 판의 다음 제시가 한 번만 다시 쓰고, 마침은 그 결정에 단다`, async () => {
    const [raw] = await ports();
    const port = flaky(raw);
    const coach = await miri({ port });
    const { setId } = coach.startSet({ length: 3, variant: 'walk' });
    port.fail();
    coach.answer(coach.present(BANK[0]), RIGHT);
    await idle();
    port.heal();
    assert.equal((await setRows(port, setId)).decisions.length, 0, '결정을 쓰지 못했다');
    coach.answer(coach.present(BANK[1]), RIGHT);
    await idle();
    assert.equal(
      (await setRows(port, setId)).decisions.length,
      1,
      '닫기 전에 다음 제시가 다시 썼다',
    );
    coach.answer(coach.present(BANK[2]), RIGHT);
    await idle();
    assert.equal((await setRows(port, setId)).decisions.length, 1, '한 번만 다시 쓴다');
    const done = coach.finishSet();
    assert.equal(await done.folded, true);
    const { decision, completion } = await onePair(port, setId);
    assert.equal(done.decisionId, decision.id);
    assert.equal(done.completionId, completion.id);
    coach.dispose();
  });

  test(`${kind} — 결정 저장이 실패한 판을 다음 제시 없이 닫으면 닫기가 결정부터 다시 쓰고 마침을 단다`, async () => {
    const [raw] = await ports();
    const port = flaky(raw);
    const coach = await miri({ port });
    const { setId } = coach.startSet({ length: 1, variant: 'walk' });
    port.fail();
    coach.answer(coach.present(BANK[0]), RIGHT);
    await idle();
    port.heal();
    const done = coach.finishSet();
    assert.equal(await done.folded, true);
    const { decision, completion } = await onePair(port, setId);
    assert.equal(done.decisionId, decision.id);
    assert.equal(done.completionId, completion.id);
    coach.dispose();
  });

  test(`${kind} — 마침 저장이 실패하면 folded가 false로 풀리고, 다음 판을 열면 앞 판의 마침을 한 번 다시 써서 둘 다 하나씩 남는다`, async () => {
    const [raw] = await ports();
    const port = flaky(raw);
    const coach = await miri({ port });
    const first = walk(coach);
    await idle();
    port.fail();
    assert.equal(await coach.finishSet().folded, false);
    port.heal();
    const second = walk(coach, { variant: 'homework', items: BANK.slice(2, 4) });
    assert.equal(await coach.finishSet().folded, true);
    await idle();
    await onePair(port, first);
    await onePair(port, second);
    coach.dispose();
  });

  test(`${kind} — 결정과 마침이 모두 실패한 판은 다음 판에서 결정부터 다시 쓰고 마침을 단다`, async () => {
    const [raw] = await ports();
    const port = flaky(raw);
    const coach = await miri({ port });
    port.fail();
    const first = walk(coach);
    await idle();
    assert.equal(await coach.finishSet().folded, false);
    port.heal();
    assert.equal((await setRows(port, first)).decisions.length, 0);
    const second = walk(coach, { variant: 'more', items: BANK.slice(2, 3) });
    await coach.finishSet().folded;
    await idle();
    const { decision } = await onePair(port, first);
    assert.equal(decision.variant, 'walk', '앞 판의 차례로 결정을 쓴다');
    await onePair(port, second);
    coach.dispose();
  });

  test(`${kind} — completeSet: 마침이 있으면 그 번호, 결정만 있으면 새 마침, 결정도 없으면 variant로 결정부터 써서 그 마침의 번호`, async () => {
    const [port, other] = await ports();
    const coach = await miri({ port });
    const point = await coach.clearPoint();
    assert.deepEqual(point, { gen: 0, turn: 0 });
    // 끝까지 닫은 판
    const closed = walk(coach);
    const done = coach.finishSet();
    await done.folded;
    // 결정만 남은 판(마침 없이 닫았다) — 갚기 전에 저장소에 결정만 있는지 본다(엔진 검수 GPT GB4: 마침 없이 닫기가 마침을 써도 지나던 빈틈)
    const open = walk(coach, { items: BANK.slice(2, 3) });
    coach.finishSet({ record: false });
    await idle();
    await onePair(port, open, { completed: false });
    const later = await miri({ port: other }); // 다시 연 앱
    const paid = await later.completeSet({ setId: closed, variant: 'walk', point });
    assert.deepEqual(paid, { ok: true, completionId: done.completionId });
    assert.ok(Object.isFrozen(paid));
    const owed = await later.completeSet({ setId: open, variant: 'walk', point });
    assert.equal(owed.ok, true);
    const { completion } = await onePair(port, open);
    assert.equal(owed.completionId, completion.id);
    const lost = 'lostset01';
    const fresh = await later.completeSet({ setId: lost, variant: 'homework', point });
    assert.equal(fresh.ok, true);
    const made = await onePair(port, lost);
    assert.equal(made.decision.variant, 'homework');
    assert.equal(made.decision.app, 'mongle-app');
    assert.equal(fresh.completionId, made.completion.id);
    await onePair(port, closed);
    coach.dispose();
    later.dispose();
  });

  test(`${kind} — completeSet: 비운 자리가 point와 다르면(전체 비우기 · 이 앱 비우기) 아무것도 쓰지 않고 { ok: true, completionId: null }`, async () => {
    const [port, other, third, fourth] = await ports();
    const coach = await miri({ port });
    const point = await coach.clearPoint();
    const open = walk(coach);
    coach.finishSet({ record: false });
    await idle();
    coach.dispose();
    // 이 앱만 비웠다(다른 탭) — 판의 결정도 지워졌다
    const wiper = await miri({ port: other });
    const wiped = await wiper.reset({ scope: 'app' });
    assert.equal(wiped.ok, true);
    const later = await miri({ port: third });
    const app = await later.completeSet({ setId: open, variant: 'walk', point });
    assert.deepEqual(app, { ok: true, completionId: null });
    const none = await setRows(port, open);
    assert.equal(none.decisions.length + none.completions.length, 0);
    // 전체 비우기(다른 체험 · 옛 엔진이 세대를 올렸다) 뒤에 다시 연 앱 — 적어 둔 갚을 마침의 point는 비우기 전 세대다. 다시 연 기록부는
    // 새 세대를 읽고 섰으니, 갚을 마침이 point의 세대를 막이로 걸어야 비우기 전 판을 새 세대에 쓰지 않는다.
    const before = await later.clearPoint();
    assert.deepEqual(before, { gen: 0, turn: 1 });
    wiper.dispose();
    later.dispose();
    await port.swap({ expect: 0, gen: 1, removeAll: true });
    const reopened = await miri({ port: fourth });
    const store = await reopened.completeSet({
      setId: 'lostset02',
      variant: 'walk',
      point: before,
    });
    assert.deepEqual(store, { ok: true, completionId: null });
    assert.equal((await setRows(port, 'lostset02')).decisions.length, 0);
    const fresh = await reopened.completeSet({
      setId: 'lostset02',
      variant: 'walk',
      point: await reopened.clearPoint(),
    });
    assert.equal(fresh.ok && typeof fresh.completionId, 'string', '새 자리로는 갚는다');
    reopened.dispose();
  });

  test(`${kind} — 한 판에 결정 하나 · 한 결정에 마침 하나: 세션의 다시 쓰기와 completeSet이 겹쳐도, 두 연결이 같은 판을 같은 때 갚아도(자물쇠 없이)`, async () => {
    const [raw, other, third] = await ports();
    const port = flaky(raw);
    const coach = await miri({ port });
    const point = await coach.clearPoint();
    const first = walk(coach);
    await idle();
    port.fail();
    assert.equal(await coach.finishSet().folded, false); // 세션이 마침을 못 쓴 판으로 든다
    port.heal();
    const b = await miri({ port: other });
    const c = await miri({ port: third });
    // 세션의 다시 쓰기(다음 판 열기)와 두 탭의 갚을 마침이 한꺼번에
    coach.startSet({ length: 1, variant: 'more' });
    const [paidB, paidC] = await Promise.all([
      b.completeSet({ setId: first, variant: 'walk', point }),
      c.completeSet({ setId: first, variant: 'walk', point }),
    ]);
    await idle();
    const { completion } = await onePair(port, first);
    assert.deepEqual(paidB, { ok: true, completionId: completion.id });
    assert.deepEqual(paidC, { ok: true, completionId: completion.id });
    // 결정부터 없는 판을 두 탭이 함께 갚아도
    const [x, y] = await Promise.all([
      b.completeSet({ setId: 'lostset03', variant: 'walk', point }),
      c.completeSet({ setId: 'lostset03', variant: 'walk', point }),
    ]);
    const lost = await onePair(port, 'lostset03');
    // 두 탭 모두 저장된 한 쌍의 마침 번호를 받는다(엔진 검수 GPT GB5 — 둘 다 null이거나 같은 틀린 번호여도 지나던 빈틈)
    assert.deepEqual(x, { ok: true, completionId: lost.completion.id });
    assert.deepEqual(y, { ok: true, completionId: lost.completion.id });
    for (const one of [coach, b, c]) one.dispose();
  });

  test(`${kind} — completeSet: 저장소에 쓰지 못하면 { ok: false, completionId: null }이고, 고친 뒤 다시 갚으면 하나만 남는다`, async () => {
    const [raw] = await ports();
    const port = flaky(raw);
    const coach = await miri({ port });
    const point = await coach.clearPoint();
    port.fail();
    const failed = await coach.completeSet({ setId: 'lostset04', variant: 'walk', point });
    assert.deepEqual(failed, { ok: false, completionId: null });
    port.heal();
    const paid = await coach.completeSet({ setId: 'lostset04', variant: 'walk', point });
    assert.equal(paid.ok, true);
    await onePair(port, 'lostset04');
    coach.dispose();
  });
}

// 저장이 실패하는 그릇 — 받은 포트(메모리 · IndexedDB)를 감싸 덧붙이기 · 바꿔 쓰기를 던지게 한다. 읽기는 그대로다.
function flaky(port) {
  let failing = false;
  return {
    ...port,
    async append(values, options) {
      if (failing) throw QUOTA();
      return port.append(values, options);
    },
    async swap(options) {
      if (failing) throw QUOTA();
      return port.swap(options);
    },
    fail: () => (failing = true),
    heal: () => (failing = false),
  };
}

test('거절 — 밝히지 않은 이름 · variant 없는 startSet · 빈 setVariants · finishSet의 kind · 판을 열기 전의 recommend와 present · 판 옵션 · 다른 차례의 startSet', async () => {
  const coach = await miri();
  assert.throws(() => coach.startSet({ length: 2, variant: 'night' }), TypeError);
  assert.throws(() => coach.startSet({ length: 2 }), TypeError);
  assert.throws(() => coach.present(BANK[0]), TypeError, '판을 열기 전의 제시');
  assert.throws(() => coach.recommend(BANK.slice(0, 2)), TypeError, '판을 열기 전의 추천');
  coach.startSet({ length: 2, variant: 'walk' });
  assert.throws(
    () => coach.recommend(BANK.slice(0, 2), { set: { length: 2 } }),
    TypeError,
    '판 옵션은 startSet으로만',
  );
  assert.throws(
    () => coach.startSet({ length: 2, variant: 'homework' }),
    TypeError,
    '열린 판과 다른 차례',
  );
  assert.equal(
    coach.startSet({ length: 2, variant: 'walk' }).opened,
    false,
    '같은 차례면 열지 않는다',
  );
  assert.throws(() => coach.finishSet({ kind: 'short' }), TypeError);
  coach.dispose();
  const port = memoryPort();
  const time = clock();
  // 빈 칸이 있는 배열(new Array(1) · 둘째 칸이 빈 배열)도 이름이 아니다 — every는 빈 칸을 건너뛴다(엔진 검수 GPT GA6)
  const holes = [new Array(1), Array(2).fill('walk', 0, 1)];
  for (const setVariants of [[], ['walk', 'walk'], ['bad name'], 'walk', ...holes])
    await assert.rejects(
      openCoach({ items: BANK, port, time, gameId: 'mongle-app', setVariants }),
      TypeError,
    );
});

test('거절 — completeSet의 틀린 인자(밝히지 않은 판 종류 포함), 판 종류를 밝히지 않은 코치의 completeSet, 꼬리 계획을 모르는 포트로 만든 setVariants 코치는 TypeError', async () => {
  const port = memoryPort();
  const coach = await miri({ port });
  const point = { gen: 0, turn: 0 };
  const bad = [
    { setId: 'bad id', variant: 'walk', point },
    { setId: 'set1', variant: '', point },
    // 밝히지 않은 판 종류 — startSet처럼 쓰기 전에 거절한다(엔진 검수 GPT GA3)
    { setId: 'set1', variant: 'short', point },
    { setId: 'set1', variant: 'night', point },
    { setId: 'set1', variant: 'walk' },
    { setId: 'set1', variant: 'walk', point: { gen: -1, turn: 0 } },
    { setId: 'set1', variant: 'walk', point: { gen: 0 } },
    { setId: 'set1', variant: 'walk', point: { gen: 0, turn: 1.5 } },
  ];
  for (const args of bad) await assert.rejects(coach.completeSet(args), TypeError);
  await assert.rejects(coach.completeSet(), TypeError);
  await idle();
  assert.deepEqual(
    await setRows(port, 'set1'),
    { decisions: [], completions: [] },
    '거절은 아무것도 쓰지 않는다',
  );
  coach.dispose();
  const { coach: plain } = await openCoach({ items: BANK, time: clock() });
  await assert.rejects(plain.completeSet({ setId: 'set1', variant: 'walk', point }), TypeError);
  plain.dispose();
  const old = { ...memoryPort(), tailPlan: false };
  await assert.rejects(
    openCoach({
      items: BANK,
      port: old,
      time: clock(),
      gameId: 'mongle-app',
      setVariants: VARIANTS,
    }),
    TypeError,
  );
});

// 엔진 검수 GPT 묶음 A(12-17) — 판 응답의 막이, 받은 point의 값, 저장 중인 결정을 두고 닫은 판의 번호, 문항 없이 마침 없이 닫은 판.
const isResponse = values => values.some(value => value?.event?.type === EVENT_TYPES.feedback);

for (const [kind, ports] of Object.entries(PORTS)) {
  test(`${kind} — 저장 중인 마침에 단 판 응답도 그 마침의 몫(이 앱)과 차례로 막이를 건다: 마침이 저장된 뒤 다른 탭이 이 앱을 비우면 응답을 쓰지 않는다(체험 표시를 끈 코치 — 엔진 검수 GPT GA1)`, async () => {
    const [raw, other] = await ports();
    const port = gated(raw);
    const coach = await miri({ port, appTag: false });
    const setId = walk(coach);
    await idle();
    port.hold(isResponse);
    const done = coach.finishSet();
    coach.feedback(done, 'helpful'); // 마침이 아직 저장 중일 때 단 응답
    await port.caught(); // 마침이 저장된 뒤에 응답의 쓰기가 섰다
    assert.equal((await setRows(raw, setId)).completions.length, 1);
    const wiper = await miri({ port: other });
    assert.equal((await wiper.reset({ scope: 'app' })).ok, true);
    port.open();
    await done.folded;
    await idle();
    const responses = (await eventsOf(raw)).filter(e => e.type === EVENT_TYPES.feedback);
    assert.deepEqual(responses, [], '지운 마침에 단 응답이 비운 뒤에 남지 않는다');
    coach.dispose();
    wiper.dispose();
  });

  test(`${kind} — 다른 탭이 쓴 마침을 completeSet으로 돌려받은 뒤 이 앱이 비워지면, 그 마침에 단 판 응답을 쓰지 않는다(엔진 검수 GPT GA2)`, async () => {
    const [port, other] = await ports();
    const a = await miri({ port });
    const point = await a.clearPoint();
    const setId = walk(a);
    const closed = a.finishSet();
    assert.equal(await closed.folded, true);
    const b = await miri({ port: other });
    const paid = await b.completeSet({ setId, variant: 'walk', point });
    assert.deepEqual(paid, { ok: true, completionId: closed.completionId });
    assert.equal((await a.reset({ scope: 'app' })).ok, true);
    assert.deepEqual(await b.clearPoint(), { gen: 0, turn: 1 });
    b.feedback({ completionId: paid.completionId }, 'helpful');
    await idle();
    const responses = (await eventsOf(port)).filter(e => e.type === EVENT_TYPES.feedback);
    assert.deepEqual(responses, [], '비운 판의 응답이 남지 않는다');
    a.dispose();
    b.dispose();
  });
}

test('completeSet — point는 부른 그때의 값으로 막이를 건다: 부른 뒤 같은 객체의 차례를 고쳐도 비우기 전 판을 새 차례에 쓰지 않는다(엔진 검수 GPT GA4)', async () => {
  const port = memoryPort();
  const coach = await miri({ port });
  const point = { ...(await coach.clearPoint()) };
  const wiper = await miri({ port });
  assert.equal((await wiper.reset({ scope: 'app' })).ok, true);
  const pending = coach.completeSet({ setId: 'lostset09', variant: 'walk', point });
  point.turn = 1;
  assert.deepEqual(await pending, { ok: true, completionId: null });
  assert.deepEqual(await setRows(port, 'lostset09'), { decisions: [], completions: [] });
  coach.dispose();
  wiper.dispose();
});

test('finishSet — 첫 제시의 결정이 저장 중일 때 닫고 그 결정의 저장만 실패해도, 닫기가 돌려준 결정 번호가 저장된 마침의 결정이다(엔진 검수 GPT GA5)', async () => {
  const raw = memoryPort();
  let failing = 1;
  const port = {
    ...raw,
    async append(values, options) {
      if (options?.plan && failing > 0) {
        failing -= 1;
        throw QUOTA(); // 첫 제시의 결정만 저장하지 못한다
      }
      return raw.append(values, options);
    },
  };
  const coach = await miri({ port });
  const setId = walk(coach);
  const done = coach.finishSet(); // 결정은 아직 저장 중이다
  assert.equal(await done.folded, true);
  const { decision, completion } = await onePair(raw, setId);
  assert.equal(done.decisionId, decision.id, '돌려준 결정이 저장된 결정이다');
  assert.equal(done.completionId, completion.id);
  coach.dispose();
});

test('finishSet — 첫 제시의 결정이 저장 중일 때 닫고 그 결정이 저장되면, 마침의 트랜잭션이 같은 결정 번호를 잡아 닫기가 돌려준 결정이 저장된 결정이다(엔진 검수 GPT GA5)', async () => {
  const raw = memoryPort();
  const port = gated(raw);
  const coach = await miri({ port });
  port.hold();
  const setId = walk(coach);
  await port.caught(); // 첫 제시의 결정을 붙잡았다
  const done = coach.finishSet(); // 결정은 아직 저장 중이다
  port.open();
  assert.equal(await done.folded, true);
  const { decision, completion } = await onePair(raw, setId);
  assert.equal(done.decisionId, decision.id, '돌려준 결정이 저장된 결정이다');
  assert.equal(done.completionId, completion.id);
  assert.equal(completion.decisionId, decision.id);
  coach.dispose();
});

test('finishSet({ record: false }) — 문항이 없던 판은 아무것도 쓰지 않고 folded가 null이다. 문항이 나간 판은 손님 요약을 다시 접고 null로 풀린다(엔진 검수 GPT GA7)', async () => {
  const port = memoryPort();
  const coach = await miri({ port });
  coach.startSet({ length: 2, variant: 'walk' });
  const empty = coach.finishSet({ record: false });
  assert.equal(empty.folded, null);
  assert.equal(empty.decisionId, null);
  assert.equal(empty.completionId, null);
  walk(coach);
  const shut = coach.finishSet({ record: false });
  assert.equal(typeof shut.folded?.then, 'function');
  assert.equal(await shut.folded, null);
  coach.dispose();
});

// 카본 A1(12-17) — 저장소 전체 비우기는 세대만 올리고 앱 차례는 그대로라 「이 앱 비움」 알림이 없다. 판 종류를 밝힌 코치의 열린 판과 마침을 못
// 쓴 판이 남으면 지운 판의 결정과 마침을 비운 뒤의 저장소에 다시 썼다.
test('손님 전체 비우기(이 코치) — 열린 판을 버린다: 닫아도 지운 판의 결정과 마침을 다시 쓰지 않고, 다른 차례의 판을 바로 연다(카본 A1)', async () => {
  const port = memoryPort();
  const coach = await miri({ port });
  const setId = walk(coach);
  await idle();
  assert.equal((await setRows(port, setId)).decisions.length, 1, '첫 제시의 결정이 저장됐다');
  const wiped = await coach.reset();
  assert.equal(wiped.ok, true);
  const done = coach.finishSet();
  assert.equal(done.folded, null, '버린 판은 쓸 것이 없다');
  await idle();
  assert.deepEqual(await setRows(port, setId), { decisions: [], completions: [] });
  assert.equal(coach.startSet({ length: 1, variant: 'homework' }).opened, true);
  coach.dispose();
});

test('손님 전체 비우기(다른 탭) — 마침을 못 쓴 판을 버린다: 다음 판을 열어도 지운 판의 마침을 비운 뒤의 저장소에 쓰지 않는다(카본 A1)', async () => {
  const raw = memoryPort();
  const port = flaky(raw);
  const coach = await miri({ port });
  const setId = walk(coach);
  await idle();
  port.fail();
  assert.equal(await coach.finishSet().folded, false); // 마침을 못 쓴 판으로 든다
  port.heal();
  const other = await miri({ port: raw });
  assert.equal((await other.reset()).ok, true);
  await coach.clearPoint(); // 이 탭이 새 세대를 읽었다(셸이 은퇴시키기 전)
  coach.startSet({ length: 1, variant: 'walk' });
  await idle();
  assert.deepEqual(await setRows(raw, setId), { decisions: [], completions: [] });
  coach.dispose();
  other.dispose();
});
