// 드라마 1화의 새 길(12-05 — 옛 엔진 묶음 atlas-learning.js에서 새 엔진 한 길로) — atlas-next-play.mjs.
// 진짜 엔진 코치를 가짜 입구로 셸의 문(createGameDoor)에 넣고 틀 창의 키트로 열어 문을 거친 그대로 돈다(인수 복제 · 겉 닫힘까지 — 한글 만나기 시험과 같은 틀).
// 제시 · 도움 · 답 · 빼기 · 판 · 늦은 기록 · 줄 기록(3일 다시 만나기 · 서울행 「내 팬」) · 기록과 코치가 어긋날 때 · 겉이 닫힌 뒤 · 주인.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createGameDoor, GAME_BANKS } from '../../synk-world-app/world-atlas-game.mjs';
import { logResults, readLineLog, revisitOf, writeLineLog } from '../../synk-world-app/drama-lines.mjs';
import { openNext } from './kit/atlas-next.mjs';
import { BANKS, GAME_ID, SET_LENGTH, createDrama, itemKeyOf, judgedAs, openDrama, ownerOf, takeAnswer } from './atlas-next-play.mjs';
import { planRevisit } from './takes.mjs';

const require = createRequire(import.meta.url);
const atlas = await import('../../../packages/atlas/src/index.mjs');
const readJson = rel => JSON.parse(fs.readFileSync(new URL(rel, import.meta.url), 'utf8'));
const INDEX = readJson('../../../packages/atlas/map/index.json');
const UNITS = readJson('../../../packages/atlas/map/units.json');
const LESSON = readJson('./world-lesson.json').lesson;
const T0 = Date.UTC(2026, 10, 2, 1, 0, 0); // 서울 10시
const DAY = 24 * 3_600_000;
const TRANSCRIPT = '선배님 도서관이 어디예요';
const STUDENT = LESSON.scene.filter(x => x.type === 'student');
const LINES = STUDENT.map(x => x.id); // 장면에서 학생이 말하는 줄
const B = LESSON.transfer, C = LESSON.delayed; // 새 상황(B) · 사흘 뒤 새 상황(C)
const SKILL = Object.fromEntries([...STUDENT, B, C].map(x => [x.id, x.skill]));

function memoryStorage() {
  const map = new Map();
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k), dump: () => [...map.values()].join('\n') };
}

let stores = 0;
async function realCoach(clock, port = atlas.memoryPort()) {
  stores += 1;
  const coach = atlas.createCoach({ gameId: GAME_ID, mapData: { index: INDEX, units: UNITS }, dayOffset: 540,
    host: { guest: true, port, key: `synk-atlas:drama-test-${process.pid}-${stores}`, now: () => clock.t } });
  await coach.ready;
  return { coach, port };
}
// 셸 창 코치를 지켜보는 겉 — 부른 차례와 인수 · 결과를 적는다(문은 이 객체의 메서드를 부른다). fake의 함수는 진짜 코치를 this로 받는다.
function spied(coach, fake = {}) {
  const calls = [];
  const spy = { calls };
  for (const name of ['present', 'help', 'answer', 'exclude', 'exposure', 'summary', 'startSet', 'finishSet'])
    spy[name] = (...args) => { const row = [name, args]; calls.push(row); row.push((fake[name] ?? coach[name]).apply(coach, args)); return row[2]; };
  return spy;
}
// 셸 창 — 게임 문(SYNKAtlasGame)과 셸 상태(__synkWorld.client — 서울행 owner()가 읽는 그 값).
const shellOf = (door, account) => ({ SYNKAtlasGame: door.api, __synkWorld: { client: { snapshot: { accountId: account } } } });

// 패널을 열 때마다 문 하나 — 같은 셸 코치를 받는다. 판을 다시 정하는 입구(retired)와 판 끝(ended)을 지켜본다.
async function visit(game, { storage = game.storage } = {}) {
  let retire = null;
  const later = [];
  const entry = { gameCoach: async () => game.spy, retired: (_made, fn) => { retire = fn; return () => {}; }, ended: (_coach, end) => game.ends.push(end) };
  const door = createGameDoor({ entry, gameId: GAME_ID, later: fn => later.push(fn) });
  const listeners = [];
  const top = shellOf(door, game.account);
  const win = { parent: top, top, localStorage: storage, location: { hostname: 'synk.im', search: '' }, addEventListener: (type, fn) => listeners.push([type, fn]) };
  const coach = await openNext({ win, gameId: GAME_ID, banks: [...BANKS] });
  const drama = createDrama(coach, { owner: ownerOf(win, coach), storage, now: () => game.clock.t });
  Object.assign(game, { door, drama,
    retire: () => { retire({ reason: 'account' }); for (const fn of later.splice(0)) fn(); },
    close: () => { door.dispose(); for (const fn of later.splice(0)) fn(); },
    // 틀을 떠난다 — pagehide를 건 차례대로 부른 뒤 셸의 다음 차례(판 닫기)가 돈다.
    leave: () => { for (const [type, fn] of listeners) if (type === 'pagehide') fn(); for (const fn of later.splice(0)) fn(); } });
  return drama;
}
// 문을 거쳐 연 1화 하나.
async function opened({ t = T0, fake = {}, account = 'acct-1' } = {}) {
  const clock = { t };
  const { coach, port } = await realCoach(clock);
  const game = { clock, coach, port, spy: spied(coach, fake), storage: memoryStorage(), account, ends: [] };
  await visit(game);
  return game;
}
const rows = async ({ coach, port }) => {
  await coach.finishSet({ record: false })?.folded;
  return (await port.read()).filter(row => row.value?.kind === 'event').map(row => row.value.event).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
};
const step = (game, ms = 2000) => { game.clock.t += ms; };
// 테이크 결과(시범 서버 · WORLD 통로 응답의 꼴) — 판정 갈래(observation)와 서버가 정한 trail.
const result = (observation, trail) => ({ kind: 'result', data: { status: 'ok', transcript: TRANSCRIPT, observation, trail } });
const pass = (assessable = false) => result({ kind: 'pass' }, { correct: true, assessable });
const ending = (assessable = false) => result({ kind: 'note', note: { kind: 'ending', word: '요' } }, { correct: false, assessable });
const unheard = { kind: 'unheard' };
// 그 줄의 차례 하나를 연다 — 'answer'는 대사 전체(모범)를 본 것, 그 밖은 테이크 결과다.
function say(game, lineId, phase, ...outcomes) {
  const turn = game.drama.open({ lineId, skillId: SKILL[lineId], phase });
  for (const outcome of outcomes) {
    step(game);
    if (outcome === 'answer') turn.help('answer');
    else turn.take(outcome);
  }
  return turn;
}

test('은행 이름은 셸의 게임 은행 표와 같다 · 문이 null이면 기록 없이(null) 가고, RUN_ENDED는 그대로 던진다 · 문도 깃발도 없으면 null', async () => {
  assert.equal(GAME_ID, 'drama');
  assert.deepEqual([...BANKS], [...GAME_BANKS[GAME_ID]]);
  const win = give => { const top = { SYNKAtlasGame: { open: give } }; return { parent: top, top, location: { hostname: 'synk.im', search: '' }, addEventListener() {} }; };
  const asked = [];
  assert.equal(await openDrama({ win: win(async options => { asked.push(options); return null; }) }), null);
  assert.deepEqual(asked, [{ gameId: 'drama', banks: ['drama-pilot'] }]);
  await assert.rejects(openDrama({ win: win(async () => { throw Object.assign(new Error('닫힘'), { code: 'RUN_ENDED' }); }) }), error => error.code === 'RUN_ENDED');
  const alone = { location: { hostname: 'synk.im', search: '?atlas=next' }, addEventListener() {} };
  alone.parent = alone.top = alone;
  assert.equal(await openDrama({ win: alone }), null, '공개 주소에서는 개발 깃발을 받지 않는다');
});

test('1화의 말하는 줄(장면 · 새 상황 · 사흘 뒤 새 상황)은 모두 지도의 계열 줄로 제시된다 — 1화가 넘긴 능력 · 난도 · 응답 꼴(spoken) 그대로다', async () => {
  const game = await opened();
  for (const id of [...LINES, B.id, C.id]) {
    const phase = id === B.id || id === C.id ? 'transfer' : 'scene';
    assert.ok(game.drama.open({ lineId: id, skillId: SKILL[id], phase }), id);
  }
  game.close();
  const presented = (await rows(game)).filter(e => e.type === 'practice.presented');
  assert.deepEqual(presented.map(e => [e.itemKey, e.familyKey, e.skillId, e.difficulty, e.responseFormat, e.modality, e.audioRequired]),
    [...LINES, B.id, C.id].map(id => [itemKeyOf(id), id, SKILL[id], LINES.includes(id) ? 1 : 2, 'spoken', 'speaking', false]));
  assert.ok(presented.every(e => e.arm === 'host' && e.units.length === 1), '정해진 차례(제품) — 엔진이 고르지 않는다');
});

test('차례 하나 = 제시 하나, 테이크 = 시도 — 판은 첫 제시 바로 앞에 한 번 열린다 · 첫 시도만 판정할 수 있다 · 같은 도움은 차례마다 한 번 · 받아 적은 글은 사건 · 기기 어디에도 없다', async () => {
  const game = await opened();
  const { drama } = game;
  assert.deepEqual(game.spy.calls, [], '열기만 해서는 판도 제시도 없다');
  const scene = drama.open({ lineId: 's1e01-7', skillId: SKILL['s1e01-7'], phase: 'scene' });
  step(game); scene.help('text'); scene.help('text');
  step(game); scene.take({ kind: 'result', data: { status: 'no_speech', transcript: '', trail: { correct: null, assessable: false, reason: 'unanswered' } } });
  step(game); scene.take(result({ kind: 'note' }, { correct: false, assessable: false }));
  step(game); scene.help('answer');
  step(game); scene.take({ kind: 'off' });
  // 테이크 2 「다시 녹음」은 화면이 같은 차례를 다시 쓴다 — 여기서는 테이크 2 차례 하나를 새로 연다.
  const retake = drama.open({ lineId: 's1e01-7', skillId: SKILL['s1e01-7'], phase: 'retake' });
  step(game); retake.take(pass());
  retake.excludeLast(); retake.excludeLast();
  const transfer = drama.open({ lineId: B.id, skillId: B.skill, phase: 'transfer' });
  step(game); transfer.take(pass(true));
  step(game); transfer.help('answer');
  step(game); transfer.take({ kind: 'down' });
  const names = game.spy.calls.map(([name]) => name);
  assert.deepEqual(names.slice(0, 2), ['startSet', 'present']);
  assert.equal(names.filter(name => name === 'startSet').length, 1);
  assert.deepEqual(game.spy.calls[0][1], [{ length: SET_LENGTH }]);
  game.close();
  const list = await rows(game);
  const presented = list.filter(e => e.type === 'practice.presented');
  assert.deepEqual(presented.map(e => [e.itemKey, e.difficulty]), [['drama.s1e01-7', 1], ['drama.s1e01-7', 1], [itemKeyOf(B.id), 2]]);
  assert.equal(new Set(presented.map(e => e.setId)).size, 1, '1화 한 번이 판 하나');
  const attempts = list.filter(e => e.type === 'practice.attempted');
  assert.deepEqual(attempts.map(e => [e.presentationId, e.attemptNo, e.verdict, e.reason ?? null, e.choice?.selectedId ?? null]), [
    [presented[0].id, 1, 'unassessed', 'unanswered', null],
    [presented[0].id, 2, 'unassessed', null, 'hold'],
    [presented[0].id, 3, 'unassessed', null, null],
    [presented[1].id, 1, 'unassessed', null, 'pass'],
    [presented[2].id, 1, 'correct', null, 'pass'],
    [presented[2].id, 2, 'unassessed', null, null],
  ]);
  assert.deepEqual(list.filter(e => e.type === 'practice.helped').map(e => [e.presentationId, e.helpId]),
    [[presented[0].id, 'text'], [presented[0].id, 'answer'], [presented[2].id, 'answer']]);
  assert.deepEqual(list.filter(e => e.type === 'record.excluded').map(e => e.targetId), [attempts[3].id], '두 번 눌러도 한 번 뺀다');
  const sent = JSON.stringify(list);
  assert.ok(!sent.includes(TRANSCRIPT) && !sent.includes('도서관'), '받아 적은 글 · 대사 글은 사건에 없다');
  assert.ok(game.storage.dump().length > 0 && !game.storage.dump().includes(TRANSCRIPT), '기기의 줄 기록에도 없다');
});

test('늦은 기록 — true는 판정(맞음 · 고칠 점)이 난 첫 테이크에, \'transcribed\'는 받아 적기까지 간 첫 테이크(안 들림 포함)에 제시 · 모은 도움 · 답을 한꺼번에 남긴다 · 모범을 보면 그 자리에서 남긴다', async () => {
  const game = await opened();
  const { drama } = game;
  const c = drama.open({ lineId: C.id, skillId: C.skill, phase: 'transfer', lazy: true });
  c.help('text');
  for (const outcome of [{ kind: 'off' }, { kind: 'down' }, unheard, result({ kind: 'pending' }, { correct: null, assessable: false })]) assert.equal(c.take(outcome), null);
  assert.equal(c.recorded, false);
  assert.deepEqual(game.spy.calls, [], '판정이 나기 전에는 문항을 쓰지 않는다');
  step(game);
  assert.equal(c.take(ending(true)).verdict, 'incorrect');
  assert.equal(c.recorded, true);
  const b = drama.open({ lineId: B.id, skillId: B.skill, phase: 'transfer', lazy: 'transcribed' });
  for (const outcome of [{ kind: 'off' }, { kind: 'down' }]) assert.equal(b.take(outcome), null);
  step(game);
  assert.equal(b.take(unheard).verdict, 'unassessed');
  const shown = drama.open({ lineId: 's1e01-6', skillId: SKILL['s1e01-6'], phase: 'review', lazy: true });
  shown.help('text');
  step(game); shown.help('answer');
  assert.equal(shown.recorded, true, '모범을 본 lazy 문항은 다음에 「혼자 해 봄」으로 잡히지 않게 바로 남긴다');
  game.close();
  const list = (await rows(game)).filter(e => e.type.startsWith('practice.'));
  assert.deepEqual(list.map(e => [e.type, e.itemKey ?? e.helpId ?? e.verdict, e.type === 'practice.attempted' ? e.reason ?? null : null]), [
    ['practice.presented', itemKeyOf(C.id), null], ['practice.helped', 'text', null], ['practice.attempted', 'incorrect', null],
    ['practice.presented', itemKeyOf(B.id), null], ['practice.attempted', 'unassessed', 'unanswered'],
    ['practice.presented', 'drama.s1e01-6', null], ['practice.helped', 'text', null], ['practice.helped', 'answer', null],
  ]);
});

test('줄 기록 — 코치가 받은 보임 · 대사 전체 도움 · 시도를 주인 열쇠에 적고, 사흘 뒤 다시 만나기(틀린 장면 줄 · C 차례)와 서울행 「내 팬」이 그 기록을 읽는다 · 복습에서 대사를 보지 않고 맞히면 닫힌다', async () => {
  const game = await opened();
  say(game, 's1e01-6', 'scene', pass());
  say(game, 's1e01-7', 'scene', ending());
  say(game, 's1e01-7', 'retake', 'answer', pass()); // 테이크 2는 다시 만나기 · 「내 팬」에 들지 않는다
  say(game, 's1e01-8', 'scene', unheard, pass());
  say(game, B.id, 'transfer', pass(true));
  const saved = readLineLog(game.storage, 'acct-1');
  assert.equal(saved.gen, 0);
  assert.deepEqual(saved.presentations.map(p => [p.lineId, p.phase, p.attempts.map(a => [a.no, a.choice, a.unanswered, a.k]), p.answers, p.dropped]), [
    ['s1e01-6', 'scene', [[1, 'pass', false, 0]], [], 0],
    ['s1e01-7', 'scene', [[1, 'note-ending', false, 0]], [], 0],
    ['s1e01-7', 'retake', [[1, 'pass', false, 1]], [0], 0],
    ['s1e01-8', 'scene', [[1, null, true, 0], [2, 'pass', false, 1]], [], 0],
    [B.id, 'transfer', [[1, 'pass', false, 0]], [], 0],
  ]);
  assert.equal(readLineLog(game.storage, 'guest'), null, '주인마다 열쇠가 따로다');
  // 서울행 「내 팬」 — 같은 주인 열쇠의 장면 줄 결과.
  assert.deepEqual(logResults(game.storage, 'acct-1', { since: T0 - 1, until: game.clock.t }),
    [{ line: 's1e01-6', result: 'clean' }, { line: 's1e01-7', result: 'todo', kind: 'ending' }, { line: 's1e01-8', result: 'heard' }]);
  const day0 = game.clock.t;
  game.close();
  // 사흘 뒤 패널을 다시 연다 — 같은 셸 코치 · 새 문 · 새 판.
  game.clock.t = day0 + 3 * DAY;
  await visit(game);
  const facts = game.drama.review({ lineIds: LINES, transferId: B.id, delayedId: C.id });
  const want = revisitOf(saved.presentations, { lineIds: LINES, transferId: B.id });
  assert.deepEqual(facts, { history: want.history, unknown: [], transferAt: want.transferAt, delayedSeen: false });
  assert.deepEqual(Object.entries(facts.history).map(([id, list]) => [id, list.map(r => [r.choice, r.helped])]),
    [['s1e01-6', [['pass', false]]], ['s1e01-7', [['note-ending', false]]], ['s1e01-8', [['pass', false]]]]);
  assert.deepEqual([...LINES, B.id, C.id].map(id => game.drama.seen(id)), [true, true, true, true, false]);
  const plan = planRevisit(facts, { now: game.clock.t, days: LESSON.revisit.days });
  assert.deepEqual(plan.mistakes.map(m => [m.lineId, m.kind, m.fixed, m.due]), [['s1e01-7', 'ending', false, true]]);
  assert.equal(plan.due.lineId, 's1e01-7');
  assert.equal(plan.delayed, true, '새 상황을 사흘 전에 맞혔고 C를 아직 보지 않았다');
  say(game, 's1e01-7', 'review', pass());
  const after = planRevisit(game.drama.review({ lineIds: LINES, transferId: B.id, delayedId: C.id }), { now: game.clock.t, days: LESSON.revisit.days });
  assert.deepEqual(after.mistakes, [], '사흘째부터 대사를 보지 않고 통과하면 닫힌다');
  // 같은 날 다시 연 1화가 복습에서 대사를 보고 맞혔다면 고침 표시만 — 다시 만나기는 그대로다.
  const helped = await opened();
  say(helped, 's1e01-7', 'scene', ending());
  helped.clock.t += 3 * DAY;
  say(helped, 's1e01-7', 'review', 'answer', pass());
  const fixed = planRevisit(helped.drama.review({ lineIds: LINES, transferId: B.id, delayedId: C.id }), { now: helped.clock.t, days: LESSON.revisit.days });
  assert.deepEqual(fixed.mistakes.map(m => [m.lineId, m.fixed, m.due]), [['s1e01-7', true, true]]);
  helped.close();
  game.close();
});

test('기록과 코치가 어긋나면 코치를 믿는다 — 다른 기기에서 본 줄은 「모름」, 코치가 본 적 없다는 줄의 기록은 버리고, 기록을 비우면(세대가 바뀜) 앞 기록을 버리고 새로 적는다', async () => {
  let gen = 0;
  const game = await opened({ fake: { summary() { const s = this.summary(); return { ...s, storage: { ...s.storage, generation: gen } }; } } });
  say(game, 's1e01-6', 'scene', pass());
  say(game, 's1e01-7', 'scene', ending());
  say(game, B.id, 'transfer', pass(true));
  game.close();
  // 다른 기기 — 같은 계정 코치, 이 기기에는 줄 기록이 없다.
  const elsewhere = await visit(game, { storage: memoryStorage() });
  const facts = elsewhere.review({ lineIds: LINES, transferId: B.id, delayedId: C.id });
  assert.deepEqual(facts, { history: {}, unknown: ['s1e01-6', 's1e01-7'], transferAt: undefined, delayedSeen: false });
  assert.equal(planRevisit(facts, { now: game.clock.t + 3 * DAY }).delayed, null, '새 상황을 언제 맞혔는지 모른다');
  game.close();
  // 이 기기에 남은 기록 가운데 코치가 본 적 없다는 줄(s1e01-8)은 버린다.
  const stale = memoryStorage();
  writeLineLog(stale, 'acct-1', { gen: 0, presentations: [
    { id: 'old-8', lineId: 's1e01-8', phase: 'scene', at: T0 - DAY, attempts: [{ no: 1, choice: 'note-length', unanswered: false, at: T0 - DAY, k: 0 }], answers: [], dropped: 0 },
    { id: 'old-6', lineId: 's1e01-6', phase: 'scene', at: T0 - DAY, attempts: [{ no: 1, choice: 'note-missing', unanswered: false, at: T0 - DAY, k: 0 }], answers: [], dropped: 0 },
  ] }, { now: T0 });
  const seeded = await visit(game, { storage: stale });
  const kept = seeded.review({ lineIds: LINES, transferId: B.id, delayedId: C.id });
  assert.deepEqual(Object.keys(kept.history), ['s1e01-6']);
  assert.deepEqual(kept.unknown, ['s1e01-7']);
  game.close();
  // 기록을 비웠다(코치 세대 1) — 앞 세대의 기록은 읽지 않고, 다음에 적을 때 버린다.
  await visit(game);
  gen = 1;
  assert.deepEqual(game.drama.review({ lineIds: LINES, transferId: B.id, delayedId: C.id }).history, {});
  say(game, 's1e01-8', 'scene', pass());
  const now = readLineLog(game.storage, 'acct-1');
  assert.deepEqual([now.gen, now.presentations.map(p => p.lineId)], [1, ['s1e01-8']]);
  game.close();
});

test('다시 만나기는 코치가 저장소를 못 쓰거나, 계정 요약이 아직 없거나, 보기가 내 답을 다 얹지 못한 동안은 모름(null)이다', async () => {
  for (const storage of [{ available: false }, { base: false }, { waiting: true }]) {
    const game = await opened({ fake: { summary() { const s = this.summary(); return { ...s, storage: { ...s.storage, ...storage } }; } } });
    say(game, 's1e01-7', 'scene', ending());
    assert.equal(game.drama.review({ lineIds: LINES, transferId: B.id, delayedId: C.id }), null, JSON.stringify(storage));
    game.close();
  }
});

test('「제가 한 말과 달라요」 — 판이 열린 동안 뺀 답은 엔진 · 셸의 판 셈 · 줄 기록에서 모두 빠진다 · 판이 닫힌 뒤에는 겉이 거절하고(RUN_ENDED) 시도는 그대로 남는다', async () => {
  const kept = await opened();
  say(kept, B.id, 'transfer', pass(true));
  kept.close();
  assert.deepEqual(await kept.ends[0].counted, ['speaking'], '빼지 않은 판 — 맞힌 새 상황이 판의 셈에 든다');
  const dropped = await opened();
  const turn = say(dropped, B.id, 'transfer');
  step(dropped);
  const recorded = turn.take(pass(true));
  turn.excludeLast();
  assert.deepEqual(readLineLog(dropped.storage, 'acct-1').presentations.map(p => [p.attempts.length, p.dropped]), [[0, 1]]);
  dropped.close();
  assert.deepEqual(await dropped.ends[0].counted, [], '뺀 답은 판의 셈에서도 빠진다');
  assert.deepEqual((await rows(dropped)).filter(e => e.type === 'record.excluded').map(e => e.targetId), [recorded.eventId]);
  const late = await opened();
  const lateTurn = say(late, B.id, 'transfer', pass(true));
  late.close();
  lateTurn.excludeLast();
  assert.equal(late.drama.closed, true);
  assert.ok(!late.spy.calls.some(([name]) => name === 'exclude'), '닫힌 겉은 코치에 닿지 않는다');
  assert.deepEqual(readLineLog(late.storage, 'acct-1').presentations.map(p => [p.attempts.length, p.dropped]), [[1, 0]]);
  assert.deepEqual(await late.ends[0].counted, ['speaking']);
  assert.deepEqual((await rows(late)).filter(e => e.type === 'record.excluded'), []);
});

test('겉이 닫히면(패널 닫기 · 틀을 떠남 · 판을 다시 정함) 그 뒤로는 기록 없이 간다 — 코치를 더 부르지 않고 장면은 멈추지 않는다', async () => {
  for (const way of ['close', 'leave', 'retire']) {
    const game = await opened();
    const turn = say(game, 's1e01-6', 'scene', pass());
    game[way]();
    const before = game.spy.calls.length;
    assert.doesNotThrow(() => { turn.help('answer'); turn.take(pass()); turn.excludeLast(); }, way);
    assert.equal(turn.take(pass()), null, way);
    assert.equal(game.drama.open({ lineId: 's1e01-7', skillId: SKILL['s1e01-7'], phase: 'scene' }), null, way);
    assert.equal(game.drama.seen('s1e01-6'), null, way);
    assert.equal(game.drama.review({ lineIds: LINES }), null, way);
    assert.equal(game.drama.closed, true, way);
    assert.equal(game.spy.calls.length, before, `${way}: 닫힌 뒤에는 코치에 닿지 않는다`);
    assert.deepEqual(readLineLog(game.storage, 'acct-1').presentations.map(p => [p.lineId, p.attempts.length, p.answers.length]), [['s1e01-6', 1, 0]], way);
    if (way !== 'close') game.close();
  }
});

test('RUN_ENDED 밖의 오류는 그 부르기만 버린다 — 제시가 던진 차례는 기록 없이 가고, 다음 차례는 기록한다', async () => {
  let fail = true;
  const game = await opened({ fake: { present(product) { if (fail) { fail = false; throw new Error('지도에 없는 줄'); } return this.present(product); } } });
  assert.equal(game.drama.open({ lineId: 's1e01-6', skillId: SKILL['s1e01-6'], phase: 'scene' }), null);
  assert.equal(game.drama.closed, false);
  assert.ok(say(game, 's1e01-7', 'scene', ending()).recorded);
  assert.equal(game.drama.open({ lineId: 'bad line', phase: 'scene' }), null, '줄 이름 꼴이 아니면 열지 않는다');
  assert.equal(game.drama.open({ lineId: 's1e01-7', phase: 'audition' }), null, '모르는 차례');
  game.close();
  assert.deepEqual((await rows(game)).filter(e => e.type === 'practice.presented').map(e => e.itemKey), ['drama.s1e01-7']);
});

test('줄 기록의 주인은 서울행 owner()와 같은 값이다 — 셸의 계정, 셸에 계정이 없으면 손님, 셸을 못 읽으면 손님 코치일 때만 손님(아니면 적지 않는다) · openDrama는 그 주인 열쇠로 창의 저장소에 적는다', async () => {
  const coachOf = guest => ({ summary: () => ({ storage: { guest } }) });
  const winOf = up => { const win = { location: { hostname: 'synk.im', search: '' } }; win.parent = win.top = up ?? win; return win; };
  assert.equal(ownerOf(winOf({ __synkWorld: { client: { snapshot: { accountId: 'acct-9' } } } }), coachOf(false)), 'acct-9');
  assert.equal(ownerOf(winOf({ __synkWorld: { client: { snapshot: {} } } }), coachOf(false)), 'guest');
  assert.equal(ownerOf(winOf({ __synkWorld: { client: { snapshot: null } } }), coachOf(true)), 'guest');
  assert.equal(ownerOf(winOf(), coachOf(true)), 'guest', '혼자 뜨는 손님 코치');
  assert.equal(ownerOf(winOf(), coachOf(false)), null);
  const foreign = {};
  Object.defineProperty(foreign, '__synkWorld', { get() { throw new Error('SecurityError'); } });
  assert.equal(ownerOf(winOf(foreign), coachOf(false)), null, '다른 출처의 위 창');
  assert.equal(ownerOf(winOf(), { summary() { throw new Error('닫힘'); } }), null);
  // openDrama — 셸 창의 계정 열쇠로 이 창의 저장소에 적는다. 주인이 없으면 적지 않아도 코치 기록은 그대로다.
  for (const [account, key] of [['acct-9', 'acct-9'], [null, 'guest']]) {
    const clock = { t: T0 };
    const { coach, port } = await realCoach(clock);
    const later = [];
    const door = createGameDoor({ entry: { gameCoach: async () => coach, retired: () => () => {}, ended() {} }, gameId: GAME_ID, later: fn => later.push(fn) });
    const storage = memoryStorage();
    const top = shellOf(door, account);
    const drama = await openDrama({ win: { parent: top, top, localStorage: storage, location: { hostname: 'synk.im', search: '' }, addEventListener() {} } });
    drama.open({ lineId: 's1e01-6', skillId: SKILL['s1e01-6'], phase: 'scene' }).take(pass());
    assert.deepEqual(readLineLog(storage, key).presentations.map(p => p.lineId), ['s1e01-6'], key);
    door.dispose();
    for (const fn of later.splice(0)) fn();
    assert.equal((await rows({ coach, port })).filter(e => e.type === 'practice.attempted').length, 1);
  }
  const lonely = createDrama(coachOf(false), { owner: null, storage: memoryStorage() });
  assert.equal(lonely.review({ lineIds: LINES }), null, '저장소를 모르는 코치는 다시 만나기를 모른다');
});

test('테이크 결과를 답으로 옮기는 규칙(판정 갈래 · 서버 trail · 대답 없음)은 옛 기록기(learning-entry.cjs)와 같다', () => {
  const Old = require('./learning-entry.cjs');
  const outcomes = [
    pass(true), pass(), ending(true), ending(),
    result({ kind: 'note', note: { kind: 'length' } }, { correct: false, assessable: false }),
    result({ kind: 'note', note: { kind: 'missing', word: '요' } }, { correct: false, assessable: true }),
    result({ kind: 'note', note: { kind: 'odd' } }, { correct: false, assessable: false }),
    // 부르는 말 노트(12-08, WORLD 그룹 합류 설계 5절): 틀린 호칭 · 막내에게 낸 호칭(받는 말 없음) · 호칭이 들리지 않음.
    result({ kind: 'note', note: { kind: 'call-wrong', got: '오빠', want: '언니' } }, { correct: false, assessable: true }),
    result({ kind: 'note', note: { kind: 'call-wrong', got: '오빠', want: null } }, { correct: false, assessable: true }),
    result({ kind: 'note', note: { kind: 'call-unheard', want: '선배님' } }, { correct: false, assessable: false }),
    result({ kind: 'pending' }, { correct: null, assessable: false }),
    { kind: 'result', data: { status: 'no_speech', transcript: '', trail: { correct: null, assessable: false, reason: 'unanswered' } } },
    { kind: 'result', data: { status: 'unclear', transcript: '뭐라고', trail: { correct: null, assessable: false } } },
    { kind: 'result', data: { status: 'unclear', transcript: '  ', trail: { correct: null, assessable: false, reason: 'unanswered' } } },
    { kind: 'result', data: { status: 'ok', observation: { kind: 'pass' } } },
    { kind: 'result', data: { status: 'ok', observation: { kind: 'pass' }, trail: { correct: 'yes', assessable: true } } },
    unheard, { kind: 'off' }, { kind: 'down' }, { kind: 'other' }, null,
  ];
  for (const outcome of outcomes) {
    assert.deepEqual(takeAnswer(outcome), Old.answerOf(outcome), JSON.stringify(outcome));
    assert.equal(judgedAs(outcome?.data), Old.judgedAs(outcome?.data));
  }
  assert.ok(!JSON.stringify(outcomes.map(takeAnswer)).includes('요'), '빠진 낱말은 답에 없다');
  // 부르는 말 노트는 판정 보류(hold)로 접히지 않고 제 갈래로 남는다. 들린 호칭 · 받는 말은 답에 없다.
  const calls = outcomes.filter((outcome) => String(outcome?.data?.observation?.note?.kind || '').startsWith('call-'));
  assert.deepEqual(calls.map((outcome) => judgedAs(outcome.data)), ['note-call-wrong', 'note-call-wrong', 'note-call-unheard']);
  assert.deepEqual(calls.map((outcome) => Old.judgedAs(outcome.data)), ['note-call-wrong', 'note-call-wrong', 'note-call-unheard']);
  assert.deepEqual(calls.map((outcome) => takeAnswer(outcome).choice), [
    { selectedId: 'note-call-wrong', correctId: 'pass' }, { selectedId: 'note-call-wrong', correctId: 'pass' }, { selectedId: 'note-call-unheard', correctId: 'pass' },
  ]);
  assert.ok(!/오빠|언니|선배님/.test(JSON.stringify(outcomes.map(takeAnswer))), '들린 호칭과 받는 말은 답에 없다');
});
