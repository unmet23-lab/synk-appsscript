// 사업계획서 약속을 새 엔진에 다시 넣은 셋(12-05)의 장면 — 장면 하나가 test() 하나다.
//   ① 1 · 7 · 30일 확인: 혼자 맞힌 때부터 1 · 7 · 30일 뒤 처음 보는 문항을 혼자 맞혀야 넘고, 셋을 넘기면 익힘이다(memory · 고르기 · 이유 문장).
//   ② 고른 목표와 이어진 활동이면 이유 뒤에 꼬리 문장이 붙는다(select/plan.mjs withGoal · Vellum tail).
//   ③ 학습자가 확인해 준 문제 형식 성향은 같은 급한 정도 안에서만 차례를 바꾼다(select/choose.mjs formatPrefs).
import assert from 'node:assert/strict';
import test from 'node:test';
import { subject } from '../support/subject.mjs';

const {
  PARAMS,
  choose,
  createLearner,
  createMemory,
  planActivities,
  renderReason,
  say,
  startSession,
} = await subject();
const { CHECK_DAYS } = await subject('memory/index.mjs');
const memory = createMemory();
const DAY = 86_400_000;
const HOUR = 3_600_000;
const T0 = Date.parse('2026-12-01T09:00:00Z');
const SITTING = PARAMS.sittingHours * HOUR;
const answer = (at, grade, fresh = true) => ({
  at,
  grade,
  responseFormat: 'single-choice',
  ...(fresh ? { fresh: true } : {}),
});
const chain = rows => rows.reduce((state, row) => memory.append(state, row), null);

test('① 확인 칸 — 혼자 맞힌 첫 답이 시작이고, 1 · 7 · 30일 뒤 처음 보는 문항을 혼자 맞힐 때마다 하나씩 넘겨 셋이면 익힘이다', () => {
  assert.deepEqual(CHECK_DAYS, [1, 7, 30]);
  assert.equal(chain([answer(T0, 'hard')]).check, null, '도움받은 답은 시작이 아니다');
  let s = chain([answer(T0, 'weak', false)]);
  assert.deepEqual(
    s.check,
    { from: T0, passed: 0, at: null },
    '본 적 있는 문항이어도 혼자 맞히면 시작',
  );
  assert.equal(memory.checkDue(s, T0 + DAY - 1), null, '하루가 안 됐다');
  assert.equal(memory.checkDue(s, T0 + DAY), 1);
  s = memory.append(s, answer(T0 + DAY, 'good', false));
  assert.equal(s.check.passed, 0, '본 적 있는 문항은 확인이 아니다');
  s = memory.append(s, answer(T0 + DAY + HOUR, 'weak'));
  assert.deepEqual(s.check, { from: T0, passed: 1, at: T0 + DAY + HOUR }, '첫 확인');
  assert.equal(memory.checkDue(s, T0 + 7 * DAY - 1), null);
  assert.equal(memory.checkDue(s, T0 + 7 * DAY), 7);
  s = memory.append(s, answer(T0 + 6 * DAY, 'good'));
  assert.equal(s.check.passed, 1, '날이 안 된 확인은 넘기지 않는다');
  s = memory.append(s, answer(T0 + 7 * DAY, 'good'));
  assert.equal(s.check.passed, 2, '둘째 확인');
  assert.deepEqual(memory.checkView(s), {
    passed: 2,
    learned: false,
    learnedAt: null,
    nextDays: 30,
    nextAt: T0 + 30 * DAY,
  });
  s = memory.append(s, answer(T0 + 30 * DAY, 'weak'));
  assert.deepEqual(memory.checkView(s), {
    passed: 3,
    learned: true,
    learnedAt: T0 + 30 * DAY,
    nextDays: null,
    nextAt: null,
  });
  assert.equal(memory.checkDue(s, T0 + 400 * DAY), null, '익힌 뒤에는 확인하지 않는다');
  s = memory.append(s, answer(T0 + 60 * DAY, 'again'));
  assert.equal(s.check, null, '익힌 뒤에 놓치면 처음부터 다시 잰다');
  s = memory.append(s, answer(T0 + 61 * DAY, 'weak', false));
  assert.deepEqual(
    s.check,
    { from: T0 + 61 * DAY, passed: 0, at: null },
    '다음에 혼자 맞힌 답이 새 시작',
  );
});

test('① 확인 칸 — 늦게 와도 한 답은 확인 하나만 넘기고, 앞 확인과 같은 자리의 답은 다음 확인이 아니다', () => {
  let s = chain([answer(T0, 'good'), answer(T0 + 40 * DAY, 'weak')]);
  assert.equal(s.check.passed, 1, '40일 뒤의 답 하나는 첫 확인 하나만');
  const next = T0 + 40 * DAY + SITTING;
  assert.equal(
    memory.checkView(s).nextAt,
    next,
    '둘째 확인의 날은 지났고 앞 확인의 자리가 끝나는 때',
  );
  assert.equal(memory.checkDue(s, next - 1), null);
  assert.equal(memory.checkDue(s, next), 7);
  s = memory.append(s, answer(next - HOUR, 'good'));
  assert.equal(s.check.passed, 1, '같은 자리');
  s = memory.append(s, answer(next, 'good'));
  assert.equal(s.check.passed, 2);
});

test('① 확인 칸 — 놓침은 언제든, 확인할 때 처음 보는 문항을 도움받아 맞힌 것도 지운다. 본 적 있는 문항의 도움 · 「이미 알아요」는 그대로, 「다시 배울래요」는 비운다', () => {
  const started = chain([answer(T0, 'weak')]);
  assert.equal(
    memory.append(started, answer(T0 + 2 * HOUR, 'again')).check,
    null,
    '같은 자리의 놓침',
  );
  assert.equal(memory.append(started, answer(T0 + DAY, 'hard')).check, null, '확인할 때 도움');
  assert.deepEqual(
    memory.append(started, answer(T0 + DAY, 'hard', false)).check,
    started.check,
    '본 적 있는 문항의 도움은 확인이 아니다',
  );
  assert.deepEqual(
    memory.append(started, answer(T0 + 12 * HOUR, 'hard')).check,
    started.check,
    '확인의 날 전의 도움은 그대로',
  );
  const learner = createLearner();
  learner.memory.set('u0', started);
  assert.deepEqual(say(learner, memory, 'u0', 'known', T0 + 2 * DAY).check, started.check);
  assert.equal(memory.has(say(learner, memory, 'u0', 'relearn', T0 + 3 * DAY)), false);
});

// 고르기 — 확인할 차례인 단위(떠올릴 확률은 아직 높아 돌아오지 않은 것)는 처음 보는 문항으로만 돌아온 것(1층)이 된다.
const item = (itemKey, familyKey, unit, extra = {}) => ({
  itemKey,
  familyKey,
  units: [unit],
  skillId: 'ko.reading.vocabulary',
  difficulty: 1,
  responseFormat: 'single-choice',
  order: 0,
  ...extra,
});
const settled = chain([
  answer(T0 - 40 * DAY, 'weak', false),
  answer(T0 - 39 * DAY, 'good', false),
  answer(T0 - 30 * DAY, 'good', false),
  answer(T0 - 10 * DAY, 'good', false),
]);

test('① 고르기 — 확인할 차례인 단위는 처음 보는 문항으로만 1층에 들고, 이유는 혼자 맞힌 지 며칠 · 몇째 확인인지를 말한다', () => {
  assert.equal(memory.isDue(settled, T0), false, '떠올릴 확률은 아직 목표 위다');
  assert.equal(memory.checkDue(settled, T0), 1);
  const learner = createLearner();
  learner.memory.set('u0', settled);
  learner.met.set('famSeen', T0 - 40 * DAY);
  startSession(learner, T0, PARAMS);
  const seen = item('seen', 'famSeen', 'u0');
  const fresh = item('fresh', 'famNew', 'u0');
  const rows = choose([seen, fresh], learner, memory, T0);
  const top = rows[0];
  assert.equal(top.item.itemKey, 'fresh');
  assert.equal(top.tier, 1);
  assert.equal(top.why.code, 'unit.due');
  assert.equal(top.why.slots.check, 1);
  assert.equal(top.why.slots.since, 40);
  assert.equal(top.why.evidence.checkFrom, T0 - 40 * DAY);
  assert.notEqual(
    rows.find(row => row.item.itemKey === 'seen').tier,
    1,
    '본 적 있는 문항은 확인이 아니다',
  );
  const label = () => '사과';
  assert.equal(
    renderReason(top.why, { label }),
    '「사과」 혼자 맞힌 지 40일 됐어요. 처음 보는 문제로 첫 확인을 해요.',
  );
  // 본 적 있는 문항만 있으면 확인할 차례여도 돌아온 것으로 내지 않는다.
  assert.notEqual(choose([seen], learner, memory, T0)[0].tier, 1);
});

test('① 이유 문장 — 세 언어의 확인 줄, 칸이 틀리면 짓지 않는다', () => {
  const label = () => 'X';
  const why = (check, since) => ({
    code: 'unit.due',
    slots: { unit: 'u0', days: 3, check, since },
  });
  assert.equal(
    renderReason(why(30, 31), { label }),
    '「X」 혼자 맞힌 지 31일 됐어요. 마지막 확인이라, 처음 보는 문제를 혼자 풀면 익힌 것으로 봐요.',
  );
  assert.equal(
    renderReason(why(7, 1), { label, lang: 'en' }),
    'It’s been 1 day since you got ‘X’ right on your own. A question you haven’t seen checks it a second time.',
  );
  assert.equal(
    renderReason(why(1, 2), { label, lang: 'mn' }),
    '«X»: бие даан зөв хариулснаас хойш 2 хоног болжээ. Өмнө нь үзээгүй асуултаар анх удаа шалгая.',
  );
  for (const [check, since] of [
    [2, 3],
    [7, 0],
    [7, 1.5],
    [30, null],
  ])
    assert.equal(renderReason(why(check, since), { label }), null, `${check} · ${since}`);
  assert.equal(
    renderReason({ code: 'unit.due', slots: { unit: 'u0', days: 3 } }, { label }),
    '「X」 본 지 3일 됐어요. 잊기 전에 한 번 더 만나요.',
    '확인 칸이 없으면 돌아온 것의 문장 그대로',
  );
});

test('② 고른 목표와 이어진 활동 — 이유 뒤에 꼬리가 붙고, 숙제 · 연습 필요만이거나 이유가 이미 목표를 말하면 붙이지 않는다', () => {
  const learner = createLearner();
  const candidates = [item('n1', 'famN1', 'w1')];
  const plan = goals =>
    planActivities([{ id: 'a', candidates, facts: { goals } }], learner, memory, T0)[0].why;
  const linked = plan([{ kind: 'topik' }]);
  assert.equal(linked.code, 'unit.new');
  assert.deepEqual(linked.tail, { code: 'goal.linked', slots: {}, evidence: { goals: ['topik'] } });
  const label = () => '물';
  assert.equal(
    renderReason(linked, { label }),
    `${renderReason({ ...linked, tail: undefined }, { label })} 고른 목표와 이어지는 활동이에요.`,
  );
  assert.equal(
    renderReason(linked, { label, lang: 'en' }).endsWith(' It connects to the goal you chose.'),
    true,
  );
  assert.equal(
    renderReason(linked, { label, lang: 'mn' }).endsWith(
      ' Таны сонгосон зорилготой холбоотой дасгал юм.',
    ),
    true,
  );
  assert.equal(plan([{ kind: 'practiceNeed' }]).tail, undefined, '제품이 고른 연습 필요');
  assert.equal(
    plan([{ kind: 'homework', skill: 'ko.reading.vocabulary', status: 'review' }]).code,
    'host.homework',
  );
  assert.equal(
    plan([{ kind: 'homework', skill: 'ko.reading.vocabulary', status: 'review' }]).tail,
    undefined,
  );
  const interest = plan([{ kind: 'interest', topic: 'food' }]);
  assert.equal(interest.code, 'goal.match');
  assert.equal(interest.tail, undefined, '관심 문장이 이미 목표를 말한다');
  assert.equal(plan([]).tail, undefined, '목표가 없으면 꼬리도 없다');
  // 꼬리를 짓지 못해도 이유 줄은 선다.
  assert.equal(
    renderReason({ ...linked, tail: { code: 'nope', slots: {} } }, { label }),
    renderReason({ ...linked, tail: undefined }, { label }),
  );
  // 후보 없이 여는 활동은 꼬리가 홀로 이유가 된다.
  const alone = planActivities(
    [{ id: 'b', facts: { goals: [{ kind: 'topik' }] } }],
    learner,
    memory,
    T0,
  )[0].why;
  assert.equal(alone.code, 'goal.linked');
  assert.equal(renderReason(alone, { label }), '고른 목표와 이어지는 활동이에요.');
  // 시험 점검 칸의 설명은 이미 시험 목표를 말하니 꼬리를 달지 않는다.
  const start = planActivities(
    [{ id: 'c', facts: { goals: [{ kind: 'topik' }], describe: 'start' } }],
    learner,
    memory,
    T0,
  )[0].why;
  assert.equal(start.code, 'host.start');
  assert.equal(start.tail, undefined, '점검 칸 설명이 이미 목표를 말한다');
});

test('③ 문제 형식 성향 — 확인받은 편한 형식이 같은 급한 정도 안에서 앞서고, 불편한 형식은 뒤로, 둘 다이거나 모르는 값은 쓰지 않는다', () => {
  const learner = createLearner();
  startSession(learner, T0, PARAMS);
  const choice = item('c', 'famC', 'wc', { responseFormat: 'single-choice' });
  const cup = item('k', 'famK', 'wk', { responseFormat: 'cup-compose' });
  const first = formats => choose([choice, cup], learner, memory, T0, { formats })[0].item.itemKey;
  const plain = first(null);
  const other = plain === 'c' ? 'k' : 'c';
  const formatOf = key => (key === 'c' ? 'single-choice' : 'cup-compose');
  assert.equal(first({ liked: [formatOf(other)] }), other, '편한 형식이 앞선다');
  assert.equal(first({ disliked: [formatOf(plain)] }), other, '불편한 형식은 뒤로');
  assert.equal(
    first({ liked: [formatOf(other)], disliked: [formatOf(other)] }),
    plain,
    '둘 다면 쓰지 않는다',
  );
  assert.equal(first({ liked: ['essay', 42] }), plain, '모르는 값은 버린다');
  assert.equal(first('cup-compose'), plain, '꼴이 아닌 값은 버린다');
  // 성향은 층을 앞지르지 않는다 — 돌아온 것(1층)이 불편한 형식이어도 편한 형식의 새것보다 앞이다.
  const due = createLearner();
  due.memory.set('wd', chain([answer(T0 - 10 * DAY, 'again', false)]));
  startSession(due, T0, PARAMS);
  const review = item('d', 'famD', 'wd', { responseFormat: 'single-choice' });
  const top = choose([cup, review], due, memory, T0, {
    formats: { liked: ['cup-compose'], disliked: ['single-choice'] },
  })[0];
  assert.equal(top.item.itemKey, 'd');
  assert.equal(top.tier, 1);
});
