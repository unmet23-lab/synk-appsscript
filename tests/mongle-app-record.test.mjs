// 미리 서울 — 엔진 기록 한 길의 시험. 코치는 계약(packages/atlas/src/coach/index.mjs)과 같은 꼴로 거절하는 흉내를 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRecord, itemOf, parseKey, idOf, textOf, VARIANT_OF, SET_VARIANTS, GAME_ID, RecordError } from '../experiences/mongle-app/lib/record.mjs';
import { ORDERS, CHECK, RETURN, MORE } from '../experiences/mongle-app/lib/progress.mjs';
import { RESPONSE_FORMATS } from '../packages/atlas/src/record/events.mjs';

const ID = /^[a-zA-Z0-9_.:-]{1,120}$/;

// caps: 코치가 알리는 능력(capabilities). 이 개정을 모르는 옛 엔진은 null로 흉내 낸다. folded: 닫기의 결과(true · false · null · 'reject')
function fakeCoach({ rows = [], picks = null, fail = null, caps = { setVariants: true, appTag: true, appReset: true }, folded = true } = {}) {
  const log = []; let open = null; let n = 0; const shown = new Map();
  return {
    log,
    ...(caps ? { capabilities: () => Object.freeze({ ...caps }) } : {}),
    startSet(o) {
      log.push(['startSet', o]);
      if (!Number.isInteger(o.length) || o.length < 1) throw new TypeError('length');
      if (!SET_VARIANTS.includes(o.variant)) throw new TypeError('variant');
      if (open) return { opened: false, setId: open };
      open = `${GAME_ID}.set.${++n}`; return { opened: true, setId: open };
    },
    finishSet(o = {}) {
      log.push(['finishSet', o]); const setId = open; open = null;
      return { setId, folded: folded === 'reject' ? Promise.reject(new Error('저장 실패')) : Promise.resolve(folded) };
    },
    recommend(c) { log.push(['recommend', c.map((x) => x.itemKey)]); if (!picks) return { selected: c.at(-1), why: { code: 'unit.due' }, none: false, idle: false }; return picks.shift() ?? { none: true, selected: null }; },
    present(item) {
      log.push(['present', item]); if (fail === 'present') throw new TypeError('꼴이 아니다');
      const pid = `p${shown.size + 1}`; shown.set(pid, 0); return pid;
    },
    answer(pid, r) {
      assert.equal(typeof r.assessable, 'boolean'); assert.equal(r.attemptNo, shown.get(pid) + 1); shown.set(pid, r.attemptNo);
      // 엔진의 보기 식별자 꼴(record/events.mjs optionId): 영숫자로 시작하는 80자까지
      for (const v of Object.values(r.choice ?? {})) assert.match(v, /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/);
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

test('코치에는 길이와 차례 이름을 함께 넘기고, 닫기의 결과를 그대로 돌려준다(마치지 않고 나간 판은 마침을 쓰지 않는다)', async () => {
  const c = fakeCoach(); const r = createRecord({ coach: c });
  for (const [order, variant] of Object.entries(VARIANT_OF)) {
    const s = r.start(order, { length: 4 });
    assert.deepEqual(calls(c, 'startSet').at(-1)[1], { length: 4, variant });
    assert.ok(s.setId); assert.equal(await s.end(), true);
    assert.deepEqual(calls(c, 'finishSet').at(-1)[1], { record: true });
  }
  assert.equal(await r.start('homework', { length: 3 }).end(false), true);
  assert.deepEqual(calls(c, 'finishSet').at(-1)[1], { record: false });
  // 저장 실패는 false, 쓸 것이 없었으면 null 그대로다(실패를 true로 바꾸지 않는다 — 개정안 5-6)
  for (const [folded, want] of [[false, false], [null, null], ['reject', false]]) {
    assert.equal(await createRecord({ coach: fakeCoach({ folded }) }).start('scene', { length: 2 }).end(), want, String(folded));
  }
});

test('이 개정을 모르는 코치(옛 엔진)로는 기록하지 않고 엔진 없이 수업을 잇는다', async () => {
  for (const caps of [null, { setVariants: true, appTag: true }, { setVariants: true, appTag: true, appReset: 'yes' }]) {
    const c = fakeCoach({ caps }); const r = createRecord({ coach: c });
    assert.equal(r.ready, false);
    const s = r.start('morning', { length: 5 }); const a = itemOf({ text: '가' });
    assert.equal(s.setId, null);
    assert.deepEqual(s.pick([a]), { item: a, why: null, idle: false, engine: false });
    assert.equal(s.ask(a).pid, null);
    assert.equal(await s.end(), null);
    assert.deepEqual(c.log, [], '옛 엔진의 어느 메서드도 부르지 않는다');
  }
  const throwing = fakeCoach(); throwing.capabilities = () => { throw new Error('없음'); };
  assert.equal(createRecord({ coach: throwing }).ready, false);
});

test('낼 문항이 없는 판(길이 0)은 엔진에 열지 않고 기록 없이 걷는다', async () => {
  const c = fakeCoach(); const r = createRecord({ coach: c });
  const s = r.start('scene', { length: 0 });
  assert.equal(s.setId, null); assert.equal(s.ask(itemOf({ text: '가' })).pid, null); assert.equal(await s.end(), null);
  assert.deepEqual(c.log, []);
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
  assert.deepEqual(s.pick([a, b]), { item: b, why: { code: 'unit.due' }, idle: false, engine: true });
  assert.equal(s.pick([a, b]), null);
  assert.equal(s.pick([]), null);
});

test('답의 보기에는 보인 보기의 식별자만 싣는다: 짓는 답은 정답이거나 other, 긴 보기는 짧은 표, 빈 보기는 싣지 않는다', () => {
  const c = fakeCoach(); const s = createRecord({ coach: c }).start('scene', { length: 9 });
  const choice = () => calls(c, 'answer').at(-1)[2].choice;
  const built = s.ask(itemOf({ kind: 'build', text: '가방', format: 'cup-compose' }));
  built.answer({ correct: false, selected: '가밤', right: '가방' });
  assert.deepEqual(choice(), { selectedId: 'other', correctId: idOf('가방') }, '사람이 지은 글은 넘기지 않는다');
  built.answer({ correct: true, selected: '가방', right: '가방' });
  assert.deepEqual(choice(), { selectedId: idOf('가방'), correctId: idOf('가방') });
  // 물건을 담아 내는 꼴(action)도 짓는 꼴이다: 담은 것은 넘기지 않는다
  const served = s.ask(itemOf({ kind: 'said', text: '커피 두 잔', format: 'action' }));
  served.answer({ correct: false, selected: 'other', right: '커피 두 잔' });
  assert.deepEqual(choice(), { selectedId: 'other', correctId: idOf('커피 두 잔') });
  // Day 17 뒤의 긴 문장 보기: 번호로 바꾸면 80자를 넘는다. 엔진이 받는 짧은 표로 싣고, 같은 글은 같은 표다
  const long = '저는 한국어를 배우는 학생이에요 그리고 음악을 좋아해요';
  assert.ok(idOf(long).length > 80);
  const q = s.ask(itemOf({ kind: 'said', text: '가', format: 'single-choice' }));
  q.answer({ correct: false, selected: long, right: '가' });
  const id = choice().selectedId;
  assert.match(id, /^x\.[0-9a-z]+$/); assert.ok(id.length <= 80);
  q.answer({ correct: false, selected: long, right: '가' });
  assert.equal(choice().selectedId, id);
  // 빈 보기면 그 답에서 choice만 뺀다
  const e = s.ask(itemOf({ text: '나' })); e.answer({ correct: true, selected: '', right: '나' });
  assert.equal('choice' in calls(c, 'answer').at(-1)[2], false);
});

test('답은 차례 번호가 이어지고, 소리가 나지 않은 답은 맞고 틀림으로 세지 않는다', () => {
  const c = fakeCoach(); const s = createRecord({ coach: c }).start('homework', { length: 2 });
  const q = s.ask(itemOf({ kind: 'hear', text: '가나' })); q.heard(true); q.heard(false);
  q.answer({ correct: false, selected: '나가', right: '가나' });
  q.answer({ correct: true, selected: '가나', right: '가나' });
  assert.deepEqual(calls(c, 'answer').map((l) => [l[2].attemptNo, l[2].correct, l[2].assessable]), [[1, false, true], [2, true, true]]);
  assert.deepEqual(calls(c, 'delivery').map((l) => l[2]), [{ audio: 'completed' }]);
  const d = s.ask(itemOf({ kind: 'hear', text: '나' })); d.heard(false); // 소리를 듣고 고르는 꼴만 소리가 나야 답으로 센다
  d.answer({ correct: true, selected: '나', right: '나' });
  assert.deepEqual([calls(c, 'answer').at(-1)[2].assessable, calls(c, 'answer').at(-1)[2].reason], [false, 'audio']);
});

test('앞 판을 닫지 않고 새 판을 열면 앞 판은 마침 없이 닫힌다', () => {
  const c = fakeCoach(); const r = createRecord({ coach: c });
  const a = r.start('scene', { length: 3 }); const b = r.start('homework', { length: 3 });
  assert.notEqual(a.setId, b.setId);
  assert.deepEqual(calls(c, 'finishSet'), [['finishSet', { record: false }]]);
  assert.equal(a.ask(itemOf({ text: '가' })).pid, null); // 닫힌 판에는 더 내지 않는다
});

test('길이가 없거나 모르는 차례면 판을 열지 않는다', () => {
  const r = createRecord({ coach: fakeCoach() });
  assert.throws(() => r.start('scene', {}), RecordError);
  assert.throws(() => r.start('scene', { length: -1 }), RecordError);
  assert.throws(() => r.start('scene', { length: 1.5 }), RecordError);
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
  assert.deepEqual(none.missedSince(0), []); assert.equal(await s.end(), null);
  const c = fakeCoach({ fail: 'present' }); let seen = 0; const r = createRecord({ coach: c, onTrouble: () => { seen += 1; } });
  const t = r.start('scene', { length: 2 }); const q = t.ask(a); q.heard(true); q.answer({ correct: true, selected: '가', right: '가' });
  t.ask(a); assert.equal(r.ready, false); assert.equal(seen, 1);
  assert.equal(calls(c, 'answer').length + calls(c, 'delivery').length, 0); assert.equal(calls(c, 'present').length, 1);
});

test('이 길은 저장소와 한글 단계의 진도를 만지지 않는다', () => {
  const src = fs.readFileSync(new URL('../experiences/mongle-app/lib/record.mjs', import.meta.url), 'utf8');
  // 문항 은행도 이 앱의 것(mongle-app)이라 한글 단계의 이름은 한 곳도 없다
  for (const w of ['localStorage', 'sessionStorage', 'indexedDB', 'hangul-stage', 'STEPS']) assert.ok(!src.includes(w), w);
});
