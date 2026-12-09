// 미리 서울 — 엔진 기록 한 길의 시험. 코치는 계약(packages/atlas/src/coach/index.mjs)과 같은 꼴로 거절하는 흉내를 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRecord, itemOf, parseKey, idOf, textOf, VARIANT_OF, SET_VARIANTS, GAME_ID, RecordError } from '../experiences/mongle-app/lib/record.mjs';
import { ORDERS, CHECK, RETURN, MORE } from '../experiences/mongle-app/lib/progress.mjs';
import { RESPONSE_FORMATS } from '../packages/atlas/src/record/events.mjs';

const ID = /^[a-zA-Z0-9_.:-]{1,120}$/;

function fakeCoach({ rows = [], picks = null, fail = null } = {}) {
  const log = []; let open = null; let n = 0; const shown = new Map();
  return {
    log,
    startSet(o) {
      log.push(['startSet', o]);
      if (!Number.isInteger(o.length) || o.length < 1) throw new TypeError('length');
      if (open) return { opened: false, setId: open };
      open = `${GAME_ID}.set.${++n}`; return { opened: true, setId: open };
    },
    finishSet(o = {}) { log.push(['finishSet', o]); const setId = open; open = null; return { setId, folded: Promise.resolve(true) }; },
    recommend(c) { log.push(['recommend', c.map((x) => x.itemKey)]); if (!picks) return { selected: c.at(-1), why: { code: 'unit.due' }, none: false, idle: false }; return picks.shift() ?? { none: true, selected: null }; },
    present(item) {
      log.push(['present', item]); if (fail === 'present') throw new TypeError('꼴이 아니다');
      const pid = `p${shown.size + 1}`; shown.set(pid, 0); return pid;
    },
    answer(pid, r) {
      assert.equal(typeof r.assessable, 'boolean'); assert.equal(r.attemptNo, shown.get(pid) + 1); shown.set(pid, r.attemptNo);
      for (const v of Object.values(r.choice)) assert.match(v, ID);
      log.push(['answer', pid, r]); return { correct: r.correct };
    },
    delivery(pid, o) { log.push(['delivery', pid, o]); },
    help(pid, k) { log.push(['help', pid, k]); },
    answerLog(o) { log.push(['answerLog', o]); return { rows }; },
  };
}
const calls = (c, name) => c.log.filter((l) => l[0] === name);

test('진도의 차례마다 엔진 판의 이름이 하나씩 있다', () => {
  assert.deepEqual(Object.keys(VARIANT_OF).sort(), [...ORDERS, CHECK, RETURN, MORE].sort());
  assert.equal(new Set(SET_VARIANTS).size, SET_VARIANTS.length);
  assert.equal(VARIANT_OF.morning, 'walk');
});

test('문항은 엔진이 받는 꼴이고 이름에 한글이 없다', () => {
  for (const kind of ['read', 'hear', 'build']) for (const text of ['가', '가방', '바나나빵']) {
    const it = itemOf({ kind, text, units: ['ko.hangul.c-g'] });
    assert.match(it.itemKey, ID); assert.match(it.familyKey, ID); assert.ok(it.itemKey.length <= 120);
    assert.ok(RESPONSE_FORMATS.includes(it.responseFormat)); assert.ok([1, 2, 3].includes(it.difficulty));
    assert.equal(typeof it.audioRequired, 'boolean'); assert.equal(it.confounded, false);
    assert.deepEqual(parseKey(it.itemKey), { kind, text });
  }
  assert.equal(textOf(idOf('꽃빵')), '꽃빵');
  assert.equal(parseKey('hangul-stage.read.xz4'), null);
  assert.throws(() => itemOf({ kind: 'typed', text: '가' }), RecordError);
});

test('차례 이름을 받는 코치에는 길이와 이름을 함께 넘기고 마친 판만 기록한다', async () => {
  const c = fakeCoach(); const r = createRecord({ coach: c, variants: true });
  for (const [order, variant] of Object.entries(VARIANT_OF)) {
    const s = r.start(order, { length: 4 });
    assert.deepEqual(calls(c, 'startSet').at(-1)[1], { length: 4, variant });
    assert.ok(s.setId); await s.end();
    assert.deepEqual(calls(c, 'finishSet').at(-1)[1], { record: true });
  }
  await r.start('homework', { length: 3 }).end(false);
  assert.deepEqual(calls(c, 'finishSet').at(-1)[1], { record: false });
});

test('차례 이름을 아직 받지 않는 코치에는 이름을 넘기지 않고 다른 종류로 적지도 않는다', async () => {
  const c = fakeCoach(); const r = createRecord({ coach: c });
  const s = r.start('scene', { length: 5 }); await s.end();
  assert.deepEqual(c.log, [['startSet', { length: 5 }], ['finishSet', { record: false }]]);
});

test('제품이 차례를 정한 판은 recommend를 부르지 않는다(엔진이 host로 적는다)', () => {
  const c = fakeCoach(); const r = createRecord({ coach: c });
  for (const order of ['scene', 'homework', 'night', 'check']) {
    const s = r.start(order, { length: 2 }); s.ask(itemOf({ text: '가' }));
    assert.throws(() => s.pick([itemOf({ text: '가' })]), RecordError);
  }
  assert.equal(calls(c, 'recommend').length, 0);
  assert.equal(calls(c, 'present').length, 4);
});

test('엔진이 고르는 판은 고른 문항을 그대로 내고, 낼 것이 없으면 멈춘다', () => {
  const a = itemOf({ text: '가' }); const b = itemOf({ text: '나' });
  const c = fakeCoach({ picks: [{ selected: b, why: { code: 'unit.due' } }, { none: true, selected: null }] });
  const s = createRecord({ coach: c }).start('morning', { length: 5 });
  assert.deepEqual(s.pick([a, b]), { item: b, why: { code: 'unit.due' }, idle: false });
  assert.equal(s.pick([a, b]), null);
  assert.equal(s.pick([]), null);
});

test('답은 차례 번호가 이어지고, 소리가 나지 않은 답은 맞고 틀림으로 세지 않는다', () => {
  const c = fakeCoach(); const s = createRecord({ coach: c }).start('homework', { length: 2 });
  const q = s.ask(itemOf({ text: '가나' })); q.heard(true); q.heard(false);
  q.answer({ correct: false, selected: '나가', right: '가나' });
  q.answer({ correct: true, selected: '가나', right: '가나' });
  assert.deepEqual(calls(c, 'answer').map((l) => [l[2].attemptNo, l[2].correct, l[2].assessable]), [[1, false, true], [2, true, true]]);
  assert.deepEqual(calls(c, 'delivery').map((l) => l[2]), [{ audio: 'completed' }]);
  const d = s.ask(itemOf({ text: '나' })); d.heard(false);
  d.answer({ correct: true, selected: '나', right: '나' });
  assert.deepEqual([calls(c, 'answer').at(-1)[2].assessable, calls(c, 'answer').at(-1)[2].reason], [false, 'audio']);
});

test('앞 판을 닫지 않고 새 판을 열면 앞 판은 마침 없이 닫힌다', () => {
  const c = fakeCoach(); const r = createRecord({ coach: c, variants: true });
  const a = r.start('scene', { length: 3 }); const b = r.start('homework', { length: 3 });
  assert.notEqual(a.setId, b.setId);
  assert.deepEqual(calls(c, 'finishSet'), [['finishSet', { record: false }]]);
  assert.equal(a.ask(itemOf({ text: '가' })).pid, null); // 닫힌 판에는 더 내지 않는다
});

test('길이가 없거나 모르는 차례면 판을 열지 않는다', () => {
  const r = createRecord({ coach: fakeCoach() });
  assert.throws(() => r.start('scene', {}), RecordError);
  assert.throws(() => r.start('scene', { length: 0 }), RecordError);
  assert.throws(() => r.start('walk', { length: 3 }), RecordError);
});

test('오늘 놓친 것은 엔진 기록에서만 나온다', () => {
  const k = (t) => itemOf({ text: t }).itemKey;
  const c = fakeCoach({ rows: [
    { itemKey: k('가'), at: 10, correct: false }, { itemKey: k('나가'), at: 110, correct: false },
    { itemKey: k('가나'), at: 120, correct: true }, { itemKey: k('나가'), at: 130, correct: false },
    { itemKey: 'other.read.x', at: 140, correct: false } ] });
  assert.deepEqual(createRecord({ coach: c }).missedSince(100), ['나가']);
  assert.deepEqual(calls(c, 'answerLog')[0][1], { days: 2, games: [GAME_ID] });
});

test('엔진이 없거나 중간에 실패해도 수업은 이어지고, 실패 뒤로는 기록을 멈춘다', async () => {
  const none = createRecord(); assert.equal(none.ready, false);
  const s = none.start('morning', { length: 3 }); const a = itemOf({ text: '가' });
  assert.equal(s.pick([a]).item, a);
  assert.equal(s.ask(a).answer({ correct: true, selected: '가', right: '가' }), null);
  assert.deepEqual(none.missedSince(0), []); assert.equal(await s.end(), false);
  const c = fakeCoach({ fail: 'present' }); let seen = 0; const r = createRecord({ coach: c, onTrouble: () => { seen += 1; } });
  const t = r.start('scene', { length: 2 }); const q = t.ask(a); q.heard(true); q.answer({ correct: true, selected: '가', right: '가' });
  t.ask(a); assert.equal(r.ready, false); assert.equal(seen, 1);
  assert.equal(calls(c, 'answer').length + calls(c, 'delivery').length, 0); assert.equal(calls(c, 'present').length, 1);
});

test('이 길은 저장소와 한글 단계의 진도를 만지지 않는다', () => {
  const src = fs.readFileSync(new URL('../experiences/mongle-app/lib/record.mjs', import.meta.url), 'utf8');
  // 코치를 여는 은행 이름 한 곳은 된다(엔진의 글자 지도를 여는 데에만 쓴다)
  const rest = src.replace("banks: Object.freeze(['hangul-stage'])", '');
  for (const w of ['localStorage', 'sessionStorage', 'indexedDB', 'hangul-stage', 'STEPS']) assert.ok(!rest.includes(w), w);
});
