// 서울행 「내 팬」 대사별 칭찬의 줄 결과(experiences/seoul-arrival/팬설계.md 13-2)를 실제 1화 기록기(createRecorder)가 남긴 사건으로 본다.
// 손으로 쓴 사건이 아니라 1화가 쓰는 Atlas 게임 · 시계 · 저장으로 만든다. 훑기는 1화 revisitFacts와 함께 쓴다(tests/drama-review.test.mjs가 그쪽을 본다).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import PILOT from '../experiences/drama/pilot/content.mjs';
import { lineResults, pickLines, scanPresentations, judgePresentation, NOTE_ORDER } from '../experiences/synk-world-app/drama-lines.mjs';

const require = createRequire(import.meta.url);
const Drama = require('../experiences/drama/pilot/learning-entry.cjs');
const LINES = PILOT.scene.filter((x) => x.type === 'student');
const [L6, L7, L8] = LINES.map((x) => x.id);
const GOAL = LINES.find((x) => x.goal)?.id;
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const ok = (kind, note) => ({ kind: 'result', data: { status: 'ok', transcript: 'x', observation: { kind, note: note || null, sure: kind === 'pass' }, trail: { correct: kind === 'pass', assessable: false } } });
const NOTE = (kind) => ok('note', kind === 'missing' ? { kind, word: '편의점' } : { kind, want: 'polite', got: 'plain', at: 'x' });
const TAKE = {
  pass: ok('pass'), ending: NOTE('ending'), length: NOTE('length'), missing: NOTE('missing'), hold: ok('pending'),
  unheard: { kind: 'result', data: { status: 'no_speech', transcript: '', trail: { correct: null, assessable: false, reason: 'unanswered' } } },
  unclear: { kind: 'result', data: { status: 'unclear', transcript: 'hello', trail: { correct: null, assessable: false } } },
  down: { kind: 'down' },
};
const T0 = Date.parse('2026-11-26T03:00:00Z');

// rounds: [{at, lines: {lineId: [걸음…]}}] — 걸음은 TAKE의 이름, 'answer'(대사 전체 보기), 'exclude'(「제가 한 말과 달라요」), 'retake:<걸음>'(테이크 2).
function record(rounds) {
  const box = { now: T0 }, mem = memory();
  let coach = null;
  const owner = { createGame: (meta, factory) => (coach = factory({ gameId: meta.gameId, clock: () => new Date(box.now).toISOString(), storage: mem })) };
  const rec = Drama.createRecorder({ owner });
  for (const round of rounds) {
    box.now = round.at;
    for (const s of LINES) {
      const steps = round.lines[s.id]; if (!steps) continue;
      const line = rec.open({ lineId: s.id, skillId: s.skill, phase: 'scene' });
      let retake = null;
      for (const step of steps) {
        if (step === 'answer') line.help('answer');
        else if (step === 'exclude') line.excludeLast();
        else if (step.startsWith('retake:')) { retake ||= rec.open({ lineId: s.id, skillId: s.skill, phase: 'retake' }); retake.take(TAKE[step.slice(7)]); }
        else line.take(TAKE[step]);
      }
      box.now += 1000;
    }
  }
  return coach.events();
}
const one = (steps) => lineResults(record([{ at: T0, lines: { [L6]: steps } }]))[0] || null;

test('줄 결과: 표의 네 갈래', () => {
  assert.deepEqual(one(['pass']), { line: L6, result: 'clean' });
  assert.deepEqual(one(['ending', 'pass']), { line: L6, result: 'fixed', kind: 'ending' });
  assert.deepEqual(one(['length', 'hold', 'pass']), { line: L6, result: 'fixed', kind: 'length' }, '판정 보류는 건너뛴다');
  assert.deepEqual(one(['unheard', 'pass']), { line: L6, result: 'heard' });
  assert.deepEqual(one(['missing', 'missing']), { line: L6, result: 'todo', kind: 'missing' });
  assert.deepEqual(one(['ending', 'unheard', 'length']), { line: L6, result: 'todo', kind: 'length' }, 'note → 안 들림 → note: 마지막 판정');
  assert.deepEqual(one(['unheard', 'ending', 'ending', 'ending']), { line: L6, result: 'todo', kind: 'ending' }, '안 들림 → note 셋');
  assert.deepEqual(one(['ending', 'pass', 'length']), { line: L6, result: 'todo', kind: 'length' }, '마지막 판정이 note면 칭찬하지 않는다');
});

test('줄 결과: 칭찬하지 않는 경우', () => {
  assert.equal(one(['unclear', 'pass']), null, '한국어인지 못 가린 첫 시도는 안 들림이 아니다');
  assert.equal(one(['down', 'pass']), null, '서버 사정 뒤 통과는 시도 1이 통과가 아니다');
  assert.equal(one(['answer', 'pass']), null, '대사 전체를 보고 통과');
  assert.equal(one(['ending', 'answer', 'pass']), null, '고친 통과 앞에 대사 전체를 봄');
  assert.equal(one(['unheard', 'answer', 'pass']), null, '안 들림 뒤 대사 전체를 보고 통과');
  assert.equal(one(['hold']), null, '판정이 없는 줄');
  assert.equal(one([]), null, '시도가 없는 줄');
});

test('줄 결과: 뺀 시도와 같은 ms의 도움', () => {
  assert.equal(one(['pass', 'exclude', 'pass']), null, '뺀 시도가 있는 보임은 clean이 아니다');
  assert.equal(one(['ending', 'exclude', 'pass']), null, '뺀 시도가 있는 보임은 시도 1이 남지 않아 칭찬하지 않는다');
  // 같은 시각(ms)의 도움과 판정: 시계를 멈춘 채 판정 → 도움 차례면 판정 앞에 도움이 없다
  const events = record([{ at: T0, lines: { [L6]: ['pass', 'answer'] } }]);
  const p = [...scanPresentations(events).values()].find((x) => x.phase === 'scene');
  assert.equal(new Set(events.filter((e) => e.presentationId === p.id).map((e) => e.at)).size, 1, '모두 같은 ms');
  assert.deepEqual(judgePresentation(p), { result: 'clean' }, '판정 뒤에 본 도움은 그 판정을 무르지 않는다');
});

test('줄 결과: 테이크 2는 넣지 않고, 장면 보임만 본다', () => {
  const events = record([{ at: T0, lines: { [L6]: ['ending', 'retake:pass'] } }]);
  assert.deepEqual(lineResults(events), [{ line: L6, result: 'todo', kind: 'ending' }]);
});

test('판의 경계: 완주 시각으로 가르고, 앞 판도 같은 방식으로 센다', () => {
  const W1 = T0 + 10000, W2 = T0 + 30000;
  const round1 = { at: T0, lines: { [L6]: ['ending', 'pass'], [L7]: ['pass'], [L8]: ['unheard', 'pass'] } };
  const round2 = { at: T0 + 20000, lines: { [L6]: ['pass'], [L7]: ['length', 'length'], [L8]: ['pass'] } };
  const both = record([round1, round2]);
  assert.deepEqual(lineResults(both, { until: W1 }), [{ line: L6, result: 'fixed', kind: 'ending' }, { line: L7, result: 'clean' }, { line: L8, result: 'heard' }], '앞 판');
  assert.deepEqual(lineResults(both, { since: W1, until: W2 }), [{ line: L6, result: 'clean' }, { line: L7, result: 'todo', kind: 'length' }, { line: L8, result: 'clean' }], '이번 판');
  // 둘째 판 중간에 닫기: 첫 완주의 판은 그 뒤의 보임과 섞이지 않는다
  const half = record([round1, { at: T0 + 20000, lines: { [L6]: ['missing'] } }]);
  assert.deepEqual(lineResults(half, { until: W1 }), lineResults(both, { until: W1 }));
  // 앞 완주 뒤에 보이지 않은 줄은 이번 판에 없다(앞 판의 결과를 끌어오지 않는다)
  assert.deepEqual(lineResults(half, { since: W1, until: W2 }), [{ line: L6, result: 'todo', kind: 'missing' }]);
});

test('접힌 기록 · 다른 게임 · 빈 입력', () => {
  const events = record([{ at: T0, lines: { [L6]: ['pass'], [L7]: ['pass'] } }]);
  const folded = events.filter((e) => !(e.type === 'practice.presented' && e.itemKey === L6));
  assert.deepEqual(lineResults(folded), [{ line: L7, result: 'clean' }], '보임이 접힌 줄은 말하지 않는다');
  const other = events.map((e) => (e.type === 'decision.made' ? { ...e, experienceId: 'world-home' } : e));
  assert.deepEqual(lineResults(other), [], '다른 게임의 결정은 세지 않는다');
  assert.deepEqual(lineResults(null), []);
  assert.deepEqual(lineResults([{ type: 'practice.attempted' }]), []);
});

test('누가 무엇을 말하나: 칭찬은 fixed → clean(목표 줄) → heard, 남은 일은 코치 노트 차례', () => {
  assert.equal(GOAL, L7, '목표 줄');
  // 부르는 말 노트 둘(12-09, WORLD 그룹 합류)은 판정기 차례대로 맨 앞이다. 1화 줄에는 나지 않는다.
  assert.deepEqual(NOTE_ORDER, ['call-wrong', 'call-unheard', 'ending', 'length', 'missing']);
  const r = (line, result, kind) => (kind ? { line, result, kind } : { line, result });
  assert.deepEqual(pickLines([r(L6, 'clean'), r(L7, 'fixed', 'length'), r(L8, 'fixed', 'ending')], { goal: GOAL }).praise, r(L7, 'fixed', 'length'), 'fixed는 대본 차례');
  assert.deepEqual(pickLines([r(L6, 'clean'), r(L7, 'clean'), r(L8, 'heard')], { goal: GOAL }).praise, r(L7, 'clean'), 'clean은 목표 줄 먼저');
  assert.deepEqual(pickLines([r(L6, 'clean'), r(L8, 'clean')], { goal: GOAL }).praise, r(L6, 'clean'), '목표 줄이 없으면 대본 차례');
  assert.deepEqual(pickLines([r(L6, 'heard'), r(L7, 'todo', 'ending')], { goal: GOAL }), { praise: r(L6, 'heard'), todo: r(L7, 'todo', 'ending') });
  assert.deepEqual(pickLines([r(L6, 'todo', 'missing'), r(L7, 'todo', 'length'), r(L8, 'todo', 'length')], { goal: GOAL }).todo, r(L7, 'todo', 'length'), '끝맺음 → 길이 → 빠진 말, 같으면 목표 줄');
  assert.deepEqual(pickLines([r(L6, 'todo', 'length'), r(L8, 'todo', 'length')], { goal: GOAL }).todo, r(L6, 'todo', 'length'), '같은 갈래 · 목표 줄 밖이면 대본 차례');
  assert.deepEqual(pickLines([], { goal: GOAL }), { praise: null, todo: null });
});

test('서울행 통로: 부모 창은 이 모듈만 읽고, 1화 새 길 · 공개 목록이 같은 모듈을 쓴다', async () => {
  const fs = await import('node:fs');
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(read('experiences/synk-world-app/seoul-entry.mjs'), /import \{logResults\} from '\.\/drama-lines\.mjs';/);
  assert.match(read('experiences/drama/pilot/learning-entry.cjs'), /require\('\.\.\/\.\.\/synk-world-app\/drama-lines\.mjs'\)/);
  assert.match(read('experiences/drama/pilot/atlas-next-play.mjs'), /from '\.\.\/\.\.\/synk-world-app\/drama-lines\.mjs';/, '1화 새 길이 같은 모듈로 줄 기록을 적는다');
  assert.match(read('tools/build-world-app-public.mjs'), /'seoul-record\.mjs','drama-lines\.mjs'/);
  assert.match(read('experiences/synk-world-app/server.mjs'), /'\/drama-lines\.mjs'/);
  assert.match(read('experiences/seoul-arrival/qa/공개묶음.cjs'), /'drama-lines\.mjs'/);
  // 의존이 없는 모듈이다(부모 창이 1화 묶음 · Atlas를 따라 부르지 않는다)
  assert.doesNotMatch(read('experiences/synk-world-app/drama-lines.mjs'), /^\s*import\s/m);
});

// ── 1화 줄 기록(12-05 — 새 엔진 한 길): 1화 새 길(atlas-next-play.mjs)이 적고 서울행 · 다시 만나기가 읽는다 ──
const { presentationResults, revisitOf, readLineLog, writeLineLog, logResults, lineLogKey, LINE_LOG_LIMIT, LINE_LOG_DAYS } = await import('../experiences/synk-world-app/drama-lines.mjs');

test('줄 기록의 셈은 사건 훑기와 같다 — 같은 보임 목록이면 줄 결과 · 다시 만나기 재료가 같다', () => {
  const events = record([
    { at: T0, lines: { [L6]: ['ending', 'pass'], [L7]: ['answer', 'pass'], [L8]: ['unheard', 'pass', 'exclude'] } },
    { at: T0 + 86400000, lines: { [L6]: ['pass'], [L7]: ['length', 'retake:pass'] } },
  ]);
  const shown = [...scanPresentations(events).values()];
  for (const opts of [{}, { since: T0 + 1000, until: Infinity }, { since: -Infinity, until: T0 + 5000 }])
    assert.deepEqual(presentationResults(shown, opts), lineResults(events, opts), JSON.stringify(opts));
  const ask = { lineIds: [L6, L7, L8], transferId: null };
  const old = Drama.revisitFacts(events, ask);
  const now = revisitOf(shown, ask);
  assert.deepEqual(now.history, old.history);
  assert.deepEqual([...now.shown].sort(), [...old.shown].sort());
  assert.equal(now.transferAt, old.transferAt);
});

test('줄 기록 읽기 · 쓰기: 주인마다 따로이고, 꼴이 틀린 보임 · 시도는 버리고, 오래된 것과 넘친 것은 덜어 낸다', () => {
  const mem = memory();
  const p = (id, at, more = {}) => ({ id, lineId: L6, phase: 'scene', at, attempts: [{ no: 1, choice: 'pass', unanswered: false, at, k: 0 }], answers: [], dropped: 0, ...more });
  assert.equal(readLineLog(mem, 'a'), null, '없는 기록');
  assert.equal(writeLineLog(mem, 'a', { gen: 2, presentations: [p('p1', T0)] }, { now: T0 }), true);
  assert.deepEqual(readLineLog(mem, 'a'), { gen: 2, presentations: [p('p1', T0)] });
  assert.equal(readLineLog(mem, 'b'), null, '다른 주인의 열쇠');
  assert.equal(lineLogKey('a/b'), 'synk.drama.lines.v1:a%2Fb');
  // 저장소의 값은 믿지 않는다 — 꼴이 틀린 보임 · 시도는 빼고, 받아 적은 글 같은 다른 칸은 옮기지 않는다
  mem.setItem(lineLogKey('a'), JSON.stringify({ v: 1, gen: 'x', presentations: [
    p('ok', T0, { transcript: '안녕하세요', attempts: [{ no: 1, choice: '<b>', at: T0, k: 0 }, { no: 0, choice: 'pass', at: T0, k: 1 }] }),
    p('bad-line', T0, { lineId: '../x' }), p('bad-phase', T0, { phase: 'other' }), p('', T0), null, 7,
  ] }));
  assert.deepEqual(readLineLog(mem, 'a'), { gen: null, presentations: [{ id: 'ok', lineId: L6, phase: 'scene', at: T0, attempts: [{ no: 1, choice: null, unanswered: false, at: T0, k: 0 }], answers: [], dropped: 0 }] });
  mem.setItem(lineLogKey('a'), '{깨진 글');
  assert.equal(readLineLog(mem, 'a'), null);
  // 오래된 보임(120일)과 넘친 보임(200개)
  const many = Array.from({ length: LINE_LOG_LIMIT + 5 }, (_, i) => p(`n${i}`, T0 + i));
  writeLineLog(mem, 'a', { gen: 0, presentations: [p('old', T0 - LINE_LOG_DAYS * 86400000), ...many] }, { now: T0 + 1000 });
  const kept = readLineLog(mem, 'a').presentations;
  assert.equal(kept.length, LINE_LOG_LIMIT);
  assert.deepEqual([kept[0].id, kept.at(-1).id], ['n5', `n${LINE_LOG_LIMIT + 4}`]);
  // 쓰지 못하는 저장소는 false
  assert.equal(writeLineLog({ setItem() { throw new Error('가득 참'); } }, 'a', { presentations: [] }), false);
});

test('서울행 logResults: 그 주인의 기록에서 (since, until] 사이 장면 보임의 줄 결과 — 기록이 없으면 빈 배열', () => {
  const mem = memory();
  assert.deepEqual(logResults(mem, 'a', {}), []);
  const events = record([{ at: T0, lines: { [L6]: ['ending', 'pass'], [L7]: ['pass'] } }]);
  writeLineLog(mem, 'a', { gen: 0, presentations: [...scanPresentations(events).values()] }, { now: T0 });
  assert.deepEqual(logResults(mem, 'a', { since: T0 - 1, until: T0 + 60000 }), lineResults(events, { since: T0 - 1, until: T0 + 60000 }));
  assert.deepEqual(logResults(mem, 'a', { since: T0 + 60000 }), []);
  assert.deepEqual(logResults(mem, 'b', {}), [], '다른 주인');
});
