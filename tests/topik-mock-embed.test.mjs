// SYNK LEVEL 앱 안 실전 모의: 웹 시험장의 앱 안 모드(?embed=level), 틀 쪽 시험.
//   node --test tests/topik-mock-embed.test.mjs
// 셈: 열쇠 머리별 사본과 자리(손님 열쇠 불변), 판이 큰 사본과 지문이 다른 사본(지우지 않음), 방송 위치(되감지 않음, 들은 횟수 불변),
//     결과 사본의 맞은 수 · 끝낸 때 · 쓰기 점수와 약속의 줄, 원고지 칸 수, 말길의 거름, 약속 모듈 옮기기.
// 브라우저(Playwright, 없으면 건너뜀): init 전 저장소 접근 0, 다른 창 · 다른 출처의 init 무시, unsupported · mismatch에도 지우지 않음,
//     방송 위치를 적고 그 자리부터 이어 틂(막히면 그대로 두고 누르면 그 자리부터), 결과 → done · scored · sealed · view · next, 원고지 칸 수.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildForm, readParts } from '../experiences/topik-mock/tools/합치기.mjs';
import { vendorLoads, embedPage, EMBED_PAGE_META, SHARED } from '../experiences/topik-mock/build.mjs';
import {
  itemsOf, advance, startClock, submitSection, skipBreak, choose, setWriting, setSelfScore, scoreSection, writingSelfScore,
  broadcastPlan, broadcastStep, notePos, serialize, restore, recordBook, createSeat, webNames, STORAGE_KEY,
} from '../experiences/topik-mock/src/exam.mjs';
import {
  isEmbed, headNames, createLink, paperOf, copyBrief, planCopy, freshRun, areaCounts, writingScoreOf, withResult, withScore, rowOf, leftMs,
  weakestArea, weakestTies, nextStep, fitCells, fitInsert, fitBlank, capOf, capWriting, BLANK_CAP, CELL_CAP, hasProgress,
} from '../experiences/topik-mock/src/embed.mjs';
import { cellsOf } from '../experiences/topik-mock/src/writing.mjs';
import { COPY } from '../experiences/topik-mock/src/copy.mjs';
import {
  keyHead, runKey, runOwnerKey, runLeftKey, runLockName, isRow, isLast, canon, rowFromCopy, readRunCopy, envelope, FULL_MOCK_LAST_BYTES,
} from '../experiences/play-common/level-full-mock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MOCK = path.join(ROOT, 'experiences', 'topik-mock');
const FORM = buildForm('topik-ii', readParts());
const H1 = keyHead('student-one'), H2 = keyHead('student-two');
const RUN = 'r0000a-test1';
const GUEST = `${STORAGE_KEY}.topik-ii`;

// 기록을 남기는 가짜 저장소: 어떤 열쇠를 읽고 적었는지 본다.
function drawer(seed = {}) {
  const map = new Map(Object.entries(seed)), touched = [];
  return {
    map, touched,
    getItem: key => { touched.push(key); return map.has(key) ? map.get(key) : null; },
    setItem: (key, value) => { touched.push(key); map.set(key, String(value)); },
    removeItem: key => { touched.push(key); map.delete(key); },
  };
}
// 끝까지 푼 회: 듣기 20/30 맞힘, 51번과 53번을 쓰고, 읽기 33/40 맞힘. stage는 마지막 영역을 낸 closed.
function finished(run = RUN, { result = false } = {}) {
  let s = freshRun(FORM, run, 'tab');
  s = startClock(advance(advance(s)), 0);
  itemsOf(FORM, 'listening').slice(0, 30).forEach((item, i) => { s = choose(s, item, i < 20 ? item.answer : (item.answer + 1) % 4, 10); });
  s = submitSection(s, 1000);
  s = startClock(advance(advance(s)), 2000);
  const writing = itemsOf(FORM, 'writing');
  s = setWriting(s, writing[0], { a: '가나다', b: '라마바' }, 2100);
  s = setWriting(s, writing[2], { text: '가'.repeat(250) }, 2200);
  s = submitSection(s, 3000);
  s = startClock(advance(skipBreak(advance(s))), 4000);
  itemsOf(FORM, 'reading').slice(0, 40).forEach((item, i) => { s = choose(s, item, i < 33 ? item.answer : (item.answer + 1) % 4, 4100); });
  s = submitSection(s, 5000);
  return result ? advance(s) : s;
}

test('앱 안 모드 표시와 열쇠 머리 이름: 기기 사본 열쇠는 머리 하나에 하나이고 웹 시험장 이름과 섞이지 않는다', () => {
  assert.equal(isEmbed('?embed=level'), true);
  assert.equal(isEmbed('?x=1&embed=level'), true);
  for (const search of ['', '?embed=', '?embed=Level', '?embed=other', '?level']) assert.equal(isEmbed(search), false, search);
  const names = headNames(H1);
  assert.equal(names.record('topik-ii', 'real'), runKey(H1));
  assert.equal(names.record('topik-i', 'practice'), runKey(H1)); // TOPIK II 실전 하나라 시험과 방식에 상관없이 한 열쇠
  assert.equal(names.owner('topik-ii'), runOwnerKey(H1));
  assert.equal(names.left('topik-ii'), runLeftKey(H1));
  assert.equal(names.lock('topik-ii'), runLockName(H1));
  assert.notEqual(headNames(H2).record(), names.record());
  assert.ok(!names.record().startsWith(STORAGE_KEY) && webNames.record('topik-ii').startsWith(STORAGE_KEY));
});

test('열쇠 머리마다 사본과 자리가 따로고, 손님이 웹에서 풀던 기록은 읽히지도 바뀌지도 않는다', async () => {
  const guest = JSON.stringify({ v: 1, exam: 'topik-ii', mode: 'real', stage: 'section' });
  const store = drawer({ [GUEST]: guest, [`${STORAGE_KEY}.lang`]: 'en', [`${GUEST}.owner`]: 'web.1.1' });
  const one = recordBook(store, headNames(H1)), two = recordBook(store, headNames(H2));
  const a = freshRun(FORM, RUN, 'tab'), b = freshRun(FORM, 'r0000b-test2', 'tab');
  assert.equal(one.save(a, 0), 'saved');
  assert.equal(two.save(b, 0), 'saved');
  assert.equal(JSON.parse(store.map.get(runKey(H1))).run, RUN);
  assert.equal(JSON.parse(store.map.get(runKey(H2))).run, 'r0000b-test2');
  const seat = createSeat({ tab: 'tab', storage: store, locks: null, names: headNames(H1), waitMs: 20, settleMs: 40 });
  assert.equal(await seat.take('topik-ii'), true);
  assert.ok(store.map.get(runOwnerKey(H1)).startsWith('tab.'));
  seat.leave();
  assert.ok(store.touched.every(key => key.startsWith(H1) || key.startsWith(H2)), store.touched.filter(key => !key.startsWith('synk.level')).join(','));
  assert.equal(store.map.get(GUEST), guest);
  assert.equal(store.map.get(`${STORAGE_KEY}.lang`), 'en');
  assert.equal(store.map.get(`${GUEST}.owner`), 'web.1.1');
  // 기록장의 raw는 읽기만 하고, 읽은 글을 기억해 그다음 지우기가 그 글만 지운다.
  assert.equal(one.raw('topik-ii', 'real'), store.map.get(runKey(H1)));
  assert.equal(one.remove('topik-ii', 'real'), true);
  assert.equal(store.map.has(runKey(H1)), false);
  assert.equal(store.map.has(runKey(H2)), true);
});

test('판이 큰 사본은 unsupported, 지문이 다르거나 이을 수 없는 사본은 mismatch로 알리고 지우지 않는다', () => {
  const newer = JSON.stringify({ v: 2, run: RUN, exam: 'topik-ii' });
  const store = drawer({ [runKey(H1)]: newer });
  const book = recordBook(store, headNames(H1));
  assert.deepEqual(planCopy(book.raw('topik-ii', 'real'), FORM, RUN), { act: 'unsupported', v: 2 });
  assert.deepEqual(copyBrief(newer), { run: null, stage: null, formHash: null, v: 2 });
  assert.equal(store.map.get(runKey(H1)), newer);

  const other = JSON.stringify({ ...freshRun(FORM, RUN, 'tab'), formHash: 'deadbeef00000000' });
  store.map.set(runKey(H1), other);
  assert.deepEqual(planCopy(book.raw('topik-ii', 'real'), FORM, RUN), { act: 'mismatch', run: RUN });
  assert.equal(store.map.get(runKey(H1)), other);
  // 지문은 같아도 칸이 깨져 이을 수 없으면 지우지 않고 mismatch(부모가 새 회나 지우기를 고르게 한다).
  const fresh = freshRun(FORM, RUN, 'tab');
  const broken = JSON.stringify({ ...fresh, sections: { ...fresh.sections, listening: { ...fresh.sections.listening, remainingMs: -1 } } });
  assert.equal(readRunCopy(broken).run, RUN, '부모는 이 사본을 풀던 회로 읽는다');
  assert.deepEqual(planCopy(broken, FORM, RUN), { act: 'mismatch', run: RUN });
  // 다른 회 번호를 이으라고 하면 없는 것으로 본다. 사본이 없으면 none.
  assert.deepEqual(planCopy(JSON.stringify(freshRun(FORM, RUN, 'tab')), FORM, 'r0000z-other'), { act: 'none' });
  assert.deepEqual(planCopy(null, FORM, RUN), { act: 'none' });
  // 이어 열 수 있는 사본
  const open = planCopy(JSON.stringify(freshRun(FORM, RUN, 'tab')), FORM, RUN);
  assert.equal(open.act, 'open');
  assert.equal(open.state.run, RUN);
  // 결과 단계: 지문이 같으면 결과 전체, 다르면 적어 둔 맞은 수만(줄은 적어 둔 그대로)
  const done = withResult(FORM, finished(RUN, { result: true }), 1765000000000);
  const text = serialize(done, 6000);
  const full = planCopy(text, FORM, RUN);
  assert.equal(full.act, 'result');
  assert.equal(full.full, true);
  assert.deepEqual(full.row, rowFromCopy(JSON.parse(text)));
  const changed = JSON.stringify({ ...JSON.parse(text), formHash: 'deadbeef00000000' });
  const only = planCopy(changed, FORM, RUN);
  assert.equal(only.act, 'result');
  assert.equal(only.full, false);
  assert.deepEqual(only.row, { ...rowFromCopy(JSON.parse(text)), formHash: 'deadbeef00000000' });
  // 맞은 수가 빠진 결과 사본(이 모드가 적은 것은 늘 있다)은 지금 시험지로 채우고 fixed로 알린다.
  const bare = JSON.parse(text);
  delete bare.counts;
  const fixed = planCopy(JSON.stringify(bare), FORM, RUN, 1765000009999);
  assert.equal(fixed.fixed, true);
  assert.deepEqual(fixed.state.counts, done.counts);
});

test('방송 위치: 같은 차례에서는 앞으로만 가고 들은 횟수는 그대로이며, 차례가 바뀌면 지운다. 위치가 없는 옛 저장본도 열린다', () => {
  const plan = broadcastPlan(FORM);
  let b = broadcastStep({ idx: 0, play: 0, phase: 'idle', retried: false, gapLeftMs: 0 }, plan, 'start');
  assert.equal(b.phase, 'playing');
  b = notePos(b, 3.47);
  assert.equal(b.pos, 3.4);
  assert.equal(notePos(b, 2.0), b, '되감지 않는다');
  assert.equal(notePos(b, 3.4), b);
  assert.equal(notePos(b, Number.NaN), b);
  assert.equal(notePos(b, 0), b, '재생이 막혀 0인 위치는 움직이지 않는다');
  const later = notePos(b, 5.21);
  assert.equal(later.pos, 5.2);
  assert.equal(later.play, b.play, '들은 횟수는 그대로');
  assert.equal(later.idx, b.idx);
  assert.equal(notePos({ ...later, phase: 'answerGap' }, 9).pos, 5.2, '틈에서는 적지 않는다');
  // 차례가 바뀌는 모든 길에서 위치를 지운다(다시 튼 소리, 끝난 소리, 시간 끝)
  for (const event of ['error', 'ended', 'timeUp']) assert.equal(Object.hasOwn(broadcastStep(later, plan, event), 'pos'), false, event);
  assert.equal(broadcastStep(later, plan, 'start'), later, '이미 틀던 소리를 누르면 그 자리에서 잇는다');
  // 저장과 되살리기: 위치가 있는 사본, 위치가 없는 옛 저장본, 위치가 틀린 저장본
  let s = startClock(advance(advance(freshRun(FORM, RUN, 'tab'))), 0);
  s = { ...s, broadcast: later };
  assert.equal(restore(serialize(s, 100), FORM).state.broadcast.pos, 5.2);
  const old = { ...s, broadcast: { ...later } };
  delete old.broadcast.pos;
  assert.equal(restore(serialize(old, 100), FORM).state.broadcast.phase, 'playing');
  assert.equal(restore(serialize({ ...s, broadcast: { ...later, pos: -1 } }, 100), FORM).notice, 'broken');
  assert.equal(restore(serialize({ ...s, broadcast: { ...later, pos: '5' } }, 100), FORM).notice, 'broken');
});

test('결과에 들어선 회: 영역 맞은 수(웹과 같은 scoreSection) · 끝낸 때 · 쓰기 점수가 사본에 실리고 약속의 줄이 된다', () => {
  const s = finished(RUN, { result: true });
  const done = withResult(FORM, s, 1765000000000);
  for (const id of ['listening', 'reading']) {
    const { correct, total } = scoreSection(FORM, s, id);
    assert.deepEqual(done.counts[id], { correct, total }, id);
  }
  assert.deepEqual(done.counts, { listening: { correct: 20, total: 50 }, reading: { correct: 33, total: 50 } });
  assert.equal(done.endedAt, 1765000000000);
  assert.equal(done.writingScore, null);
  assert.equal(withResult(FORM, done, 1765000005555), done, '한 번 적은 결과는 다시 셈하지 않는다');
  const text = serialize(done, 6000);
  const row = rowFromCopy(JSON.parse(text));
  assert.ok(isRow(row));
  assert.deepEqual(row, { run: RUN, endedAt: 1765000000000, formHash: FORM.formHash, listening: done.counts.listening, reading: done.counts.reading, writing: null });
  assert.deepEqual(readRunCopy(text).row, row);
  // 건너뛴 영역은 null
  const skipped = { ...s, sections: { ...s.sections, listening: { ...s.sections.listening, closedBy: 'skip' } } };
  assert.equal(areaCounts(FORM, skipped).listening, null);
  // 쓰기 스스로 매기기: 바꿀 때마다 writingScore, 모두 되돌려도 null로 돌아가지 않는다
  const fifty3 = itemsOf(FORM, 'writing')[2];
  const scored = withScore(FORM, setSelfScore(done, fifty3, { 0: 0, 1: 0, 2: 0 }), 1765000001000);
  const self = writingSelfScore(FORM, scored);
  assert.deepEqual(scored.writingScore, { points: self.points, max: self.max, scored: self.scored, total: self.total, at: 1765000001000 });
  assert.equal(scored.writingScore.points, 30);
  const undone = withScore(FORM, { ...scored, selfScore: {} }, 1765000002000);
  assert.notEqual(undone.writingScore, null);
  assert.equal(undone.writingScore.at, 1765000002000);
  const scoredRow = rowFromCopy(JSON.parse(serialize(scored, 7000)));
  assert.ok(isRow(scoredRow));
  assert.deepEqual(scoredRow.writing, scored.writingScore);
  // 결과 보기의 줄: 부모가 준 줄에 지금 쓰기 점수만 얹는다
  assert.deepEqual(rowOf(scored, row), { ...row, writing: scored.writingScore });
  // 계정에 남기는 결과 상태: 가장 많이 쓴 답안(51 · 52 빈칸 60자, 53번 300칸, 54번 700칸, 모든 보기 답)도 약속의 글 길이 안이다
  let big = startClock(advance(advance(freshRun(FORM, RUN, 'tab'))), 0);
  for (const item of [...itemsOf(FORM, 'listening'), ...itemsOf(FORM, 'reading')]) big = { ...big, answers: { ...big.answers, [item.id]: 3 } };
  const [w51, w52, w53, w54] = itemsOf(FORM, 'writing');
  big = { ...big, writing: { [w51.id]: { a: '가'.repeat(60), b: '나'.repeat(60) }, [w52.id]: { a: '다'.repeat(60), b: '라'.repeat(60) }, [w53.id]: { text: fitCells('마'.repeat(400), 300) }, [w54.id]: { text: fitCells('바'.repeat(900), 700) } } };
  const bigDone = withResult(FORM, { ...finished(RUN, { result: true }), answers: big.answers, writing: big.writing }, 1765000000000);
  const state = JSON.parse(serialize(bigDone, 0));
  delete state.tabId;
  assert.ok(canon(state).length <= FULL_MOCK_LAST_BYTES, String(canon(state).length));
  assert.ok(isLast({ row: rowFromCopy(state), state }));
});

test('결과의 다음 단추는 맞힌 비율이 가장 낮은 영역으로 잇고, 남은 시간과 「처음부터 다시」의 잣대가 맞다', () => {
  const row = { listening: { correct: 20, total: 50 }, reading: { correct: 33, total: 50 }, writing: null };
  assert.equal(weakestArea(row), 'listening');
  assert.equal(weakestArea({ ...row, reading: { correct: 10, total: 50 } }), 'reading');
  assert.equal(weakestArea({ ...row, listening: { correct: 33, total: 50 } }), 'reading', '같으면 읽기');
  assert.equal(weakestArea({ ...row, writing: { points: 10, max: 100, scored: 4, total: 4, at: 1 } }), 'writing');
  assert.equal(weakestArea({ ...row, writing: { points: 10, max: 100, scored: 2, total: 4, at: 1 } }), 'listening', '다 매기기 전의 쓰기는 견주지 않는다');
  assert.equal(weakestArea({ listening: null, reading: null, writing: null }), 'reading');
  // 다음 단추: 앱이 쓰기 연습을 열 수 없으면(공개본 준비 중) 쓰기가 가장 약해도 읽기와 듣기 가운데 약한 쪽으로 잇는다
  const weakWriting = { ...row, writing: { points: 10, max: 100, scored: 4, total: 4, at: 1 } };
  assert.deepEqual(nextStep(weakWriting), { area: 'writing', ties: 1, go: 'writing' });
  assert.deepEqual(nextStep(weakWriting, ['listening', 'reading']), { area: 'writing', ties: 1, go: 'listening' });
  assert.deepEqual(nextStep({ listening: null, reading: null, writing: weakWriting.writing }, ['listening', 'reading']), { area: 'writing', ties: 1, go: 'reading' });
  assert.deepEqual(nextStep(row, ['listening', 'reading']), { area: 'listening', ties: 1, go: 'listening' });
  assert.equal(nextStep(weakWriting, []).go, null);
  // 가장 낮은 비율을 함께 가진 영역 수: 둘 이상이면 결과는 가장 약하다고 말하지 않는다
  assert.equal(weakestTies(row), 1);
  assert.equal(weakestTies({ ...row, listening: { correct: 33, total: 50 } }), 2);
  assert.equal(weakestTies({ listening: { correct: 0, total: 50 }, reading: { correct: 0, total: 50 }, writing: { points: 0, max: 100, scored: 4, total: 4, at: 1 } }), 3);
  assert.equal(weakestTies({ listening: { correct: 16, total: 25 }, reading: { correct: 32, total: 50 }, writing: null }), 2, '같은 비율이면 문항 수가 달라도 같다');
  assert.equal(weakestTies({ listening: null, reading: null, writing: null }), 0);
  const s = startClock(advance(advance(freshRun(FORM, RUN, 'tab'))), 0);
  assert.equal(leftMs(s, 60000), (60 + 50 + 70) * 60000 - 60000);
  assert.equal(hasProgress(freshRun(FORM, RUN, 'tab')), false);
  assert.equal(hasProgress(choose(s, itemsOf(FORM, 'listening')[0], 1, 10)), true);
  assert.equal(hasProgress(submitSection(s, 1000)), true);
  const paper = paperOf(FORM);
  assert.deepEqual([paper.exam, paper.listening, paper.writing, paper.reading, paper.formHash, paper.broadcast], ['topik-ii', 50, 4, 50, FORM.formHash, true]);
});

test('원고지 칸 수(앱 안 모드): 53번 300칸, 54번 700칸, 51 · 52번은 빈칸마다 60자', () => {
  const [w51, w52, w53, w54] = itemsOf(FORM, 'writing');
  assert.deepEqual([capOf(w51), capOf(w52), capOf(w53), capOf(w54)], [60, 60, 300, 700]);
  assert.deepEqual([BLANK_CAP, CELL_CAP[53], CELL_CAP[54]], [60, 300, 700]);
  assert.equal(fitBlank('가'.repeat(61)).length, 60);
  assert.equal(fitBlank('😀'.repeat(61)), '😀'.repeat(30), '입력 칸의 maxlength처럼 UTF-16 단위로 센다');
  assert.equal(fitBlank('가'.repeat(59) + '😀'), '가'.repeat(59), '글자는 쪼개지 않는다');
  assert.deepEqual(capWriting(w51, { a: '가'.repeat(70), b: '나' }), { a: '가'.repeat(60), b: '나' });
  for (const [item, cap] of [[w53, 300], [w54, 700]]) {
    const long = '우리는 매일 새로운 것을 배운다. '.repeat(80);
    const cut = capWriting(item, { text: long }).text;
    assert.ok(cellsOf(cut) <= cap && cellsOf(cut + '가') > cap, `${item.number}: ${cellsOf(cut)}`);
    assert.ok(long.startsWith(cut));
    assert.equal(capWriting(item, { text: '짧은 글' }).text, '짧은 글');
  }
  // 칸이 찬 글 가운데에 붙여 넣으면 넣은 부분만 잘리고 앞뒤 글은 그대로, 커서는 넣은 글 끝
  const full = fitCells('가'.repeat(400), 300);
  const head = full.slice(0, 100), tail = full.slice(100, 290);
  const prev = head + tail;
  const fit = fitInsert(prev, `${head}${'나'.repeat(50)}${tail}`, 300);
  assert.ok(cellsOf(fit.text) <= 300);
  assert.ok(fit.text.startsWith(head + '나') && fit.text.endsWith(tail));
  // 넣은 글이 뒤 글과 같은 글자로 시작해도(…나무 앞에 나비) 커서로 넣은 자리를 잡아 넣은 글의 앞부분만 든다
  // n: 300칸에 드는 가장 긴 글자 수(첫 칸 들여쓰기 같은 원고지 규칙은 cellsOf가 센다). x 뒤에 두 글자를 두면 한 칸이 남는다
  const n = fitCells('가'.repeat(400), 300).length, x = '가'.repeat(n - 3);
  assert.deepEqual(fitInsert(`${x}나무`, `${x}나비나무`, 300, n - 1), { text: `${x}나나무`, caret: n - 2 });
  assert.deepEqual(fitInsert(`${x}다라마`, `${x}다바사마`, 300, n), { text: `${x}다바마`, caret: n - 1 }, '고른 글을 바꿔 붙여도 커서 뒤 글은 그대로다');
  assert.deepEqual(fitInsert(`${x}나무`, `${x}나비나무`, 300, 5), fitInsert(`${x}나무`, `${x}나비나무`, 300), '커서 뒤가 쓰던 글의 끝과 다르면 앞뒤 맞추기로 돌아간다');
  assert.equal(fit.caret, fit.text.length - tail.length);
  assert.deepEqual(fitInsert('가', '가나', 300), { text: '가나', caret: null }, '칸 안이면 그대로');
});

test('말길: 부모 창 · 같은 출처 · 약속 봉투만 받고, init은 처음 한 번(열쇠 머리 꼴)만, 그 뒤로는 같은 열림 번호만 받는다', () => {
  const listeners = new Set(), sent = [];
  const parent = { postMessage: (data, target) => sent.push({ data, target }) };
  const win = { parent, location: { origin: 'https://synk.im' }, addEventListener: (type, fn) => listeners.add(fn), removeEventListener: (type, fn) => listeners.delete(fn) };
  const deliver = (data, { source = parent, origin = 'https://synk.im' } = {}) => [...listeners].forEach(fn => fn({ data, source, origin }));
  const inits = [], heard = [];
  const link = createLink(win, { onInit: init => inits.push(init), onMessage: data => heard.push(data.type) });
  assert.equal(link.post('ready', {}), false, 'init 전에는 hello만 보낸다');
  assert.equal(link.post('hello', { stateV: 1 }), true);
  assert.deepEqual(sent.at(-1), { data: envelope(0, 'hello', { stateV: 1 }), target: 'https://synk.im' });
  deliver(envelope(3, 'init', { head: H1, lang: 'mn' }), { source: {} }); // 다른 창
  deliver(envelope(3, 'init', { head: H1, lang: 'mn' }), { origin: 'https://evil.test' }); // 다른 출처
  deliver({ type: 'init', head: H1, open: 3 }); // 봉투가 아니다
  deliver(envelope(3, 'init', { head: 'synk.topikMock.v1' })); // 열쇠 머리 꼴이 아니다
  deliver(envelope(3, 'start', { how: 'new', run: RUN })); // init 전의 다른 말
  assert.deepEqual(inits, []);
  assert.deepEqual(heard, []);
  deliver(envelope(3, 'init', { head: H1, lang: 'mn' }));
  assert.deepEqual(inits, [{ head: H1, lang: 'mn' }]);
  assert.equal(link.open, 3);
  deliver(envelope(3, 'init', { head: H2, lang: 'ko' })); // 두 번째 init
  deliver(envelope(4, 'start', { how: 'new', run: RUN })); // 다른 열림 번호
  deliver(envelope(3, 'start', { how: 'new', run: RUN }), { source: {} });
  assert.deepEqual(inits.length, 1);
  assert.deepEqual(heard, []);
  deliver(envelope(3, 'start', { how: 'new', run: RUN }));
  deliver(envelope(3, 'ready', {})); // 부모가 보내는 말이 아니다
  assert.deepEqual(heard, ['start']);
  assert.equal(link.post('saved', { ok: true }), true);
  assert.deepEqual(sent.at(-1), { data: envelope(3, 'saved', { ok: true }), target: 'https://synk.im' });
  link.stop();
  assert.equal(listeners.size, 0);
  assert.equal(link.post('saved', { ok: true }), false, '멈춘 뒤에는 보내지 않는다');
  // 틀 안이 아니면(부모가 자기 자신) 아무것도 보내지 않는다
  const alone = { location: { origin: 'https://synk.im' }, addEventListener() {}, removeEventListener() {} };
  alone.parent = alone;
  assert.equal(createLink(alone).post('hello', {}), false);
});

test('약속 모듈 옮기기: 약속은 다른 파일을 부르지 않고, embed.mjs는 약속을 한 줄로 부르며, 지은 dist는 vendor 경로를 쓴다', () => {
  const contract = fs.readFileSync(path.join(ROOT, 'experiences', 'play-common', 'level-full-mock.mjs'), 'utf8');
  assert.equal(vendorLoads(contract), null);
  const embed = fs.readFileSync(path.join(MOCK, 'src', 'embed.mjs'), 'utf8');
  assert.equal(embed.split("'../../play-common/level-full-mock.mjs'").length - 1, 1);
  for (const key of ['guide.localApp', 'embed.correct', 'embed.prev', 'embed.weakest', 'embed.tied.2', 'embed.tied.3', 'embed.startWith', 'embed.restart', 'embed.resume', 'embed.countsOnly', 'embed.gone',
    ...['listening', 'reading', 'writing'].flatMap(area => [`embed.nextLead.${area}`, `embed.nextGo.${area}`]), 'embed.soon']) assert.ok(key in COPY, key);
  const dist = path.join(MOCK, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) return; // dist를 짓지 않은 사본(node experiences/topik-mock/build.mjs)
  assert.ok(fs.existsSync(path.join(dist, 'embed.mjs')), '지은 dist에는 embed.mjs가 있다');
  const built = fs.readFileSync(path.join(dist, 'embed.mjs'), 'utf8');
  assert.ok(built.includes("from './vendor/level-full-mock.mjs'") && !built.includes("'../../play-common/"));
  assert.ok(fs.readFileSync(path.join(dist, 'vendor', 'level-full-mock.mjs'), 'utf8').endsWith(contract));
});

// 앱 안 입구(embed.html): 공개 사본은 방문 셈을 index.html에만 넣으므로, 앱의 틀이 여는 이 쪽에서 푼 회는 웹 시험장의 방문과 완주로 세지 않는다.
test('앱 안 입구: index.html에 검색 제외와 측정 제외 두 줄을 CSP 바로 뒤에 더하고 공용 상자 한 줄을 빼며, 지은 dist의 embed.html이 그 꼴이며 셈을 싣지 않는다', () => {
  for (const nl of ['\n', '\r\n']) {
    const page = ['<!doctype html>', '<head>', '<meta charset="utf-8">', `<meta http-equiv="Content-Security-Policy" content="default-src 'none'">`, '<title>t</title>', '<script type="module" src="app.mjs"></script>', '</head>', ''].join(nl);
    const made = embedPage(page);
    assert.equal(embedPage(page.replace('<script type', `<script defer src="${SHARED}"></script>${nl}<script type`)), made, '앱 안에서는 공용 상자를 부르지 않는다');
    assert.equal(made, page.replace(`'none'">${nl}`, `'none'">${nl}${EMBED_PAGE_META.join(nl)}${nl}`));
    assert.equal(made.split(nl).length, page.split(nl).length + 2, '두 줄만 더한다');
  }
  assert.throws(() => embedPage('<head><title>t</title></head>'), /CSP 메타 줄이 0개/);
  const csp = `<meta http-equiv="Content-Security-Policy" content="x">\n`;
  assert.throws(() => embedPage(csp + csp), /CSP 메타 줄이 2개/);
  assert.throws(() => embedPage(csp + '<script type="module" src="/assets/v10/visit-count.js"></script>'), /이미 측정/);
  const dist = path.join(MOCK, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) return; // dist를 짓지 않은 사본(node experiences/topik-mock/build.mjs)
  assert.ok(fs.existsSync(path.join(dist, 'embed.html')), '지은 dist에는 embed.html이 있다');
  const built = fs.readFileSync(path.join(dist, 'embed.html'), 'utf8');
  assert.equal(built, embedPage(fs.readFileSync(path.join(dist, 'index.html'), 'utf8')));
  assert.ok(!/visit-count/.test(built) && EMBED_PAGE_META.every(meta => built.includes(meta)));
});

// ── 브라우저: 실제 Chromium에서 같은 출처의 가짜 부모가 틀을 띄운다 ──
let chromium = null;
try { ({ chromium } = await import('playwright')); } catch { chromium = null; }
const BROWSERS = ['/usr/bin/chromium', ...(process.platform === 'win32' ? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'] : [])];
const EXE = process.env.CHROMIUM_PATH || BROWSERS.find(file => fs.existsSync(file));
const SRC_URL = '/experiences/topik-mock/src/';
const EXAM = `${SRC_URL}index.html?embed=level`;
const MIME = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

// 저장소 접근을 세고(이 창 것만), 소리 요소를 잡아 두고, block=1이면 재생을 막는다(소리 허락 전). fail=1이면 기기 사본 쓰기가 실패한다(저장 공간 부족).
const INIT = `(() => {
  const touches = [], keys = [];
  Object.defineProperty(window, '__touches', { value: touches });
  Object.defineProperty(window, '__keys', { value: keys });
  const wrap = (target, name) => {
    const d = Object.getOwnPropertyDescriptor(target, name);
    if (!d || typeof d.get !== 'function') return false;
    Object.defineProperty(target, name, { ...d, get() { touches.push(name); return d.get.call(this); } });
    return true;
  };
  for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) wrap(window, name) || wrap(Window.prototype, name);
  for (const name of ['getItem', 'setItem', 'removeItem', 'key', 'clear']) {
    const original = Storage.prototype[name];
    Storage.prototype[name] = function (...args) {
      touches.push(name);
      if (args.length) keys.push(String(args[0]));
      if (name === 'setItem' && window.__failWrites && String(args[0]).startsWith('synk.level.')) throw new DOMException('가득 참', 'QuotaExceededError');
      return original.apply(this, args);
    };
  }
  window.__failWrites = /[?&]fail=1/.test(location.search);
  window.__blockPlay = /[?&]block=1/.test(location.search);
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    window.__audio = this;
    if (window.__blockPlay) return Promise.reject(new DOMException('막힘', 'NotAllowedError'));
    return play.call(this);
  };
})();`;
const HARNESS = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>가짜 부모</title>
<style>html,body{margin:0;height:100%}iframe#exam{display:block;border:0;width:100%;height:100vh}</style></head><body><script type="module">
import { envelope } from '/experiences/play-common/level-full-mock.mjs';
const q = new URLSearchParams(location.search);
const log = window.log = [];
let frame = null, openNo = 1;
window.touchesAtInit = null;
window.attach = (no, src = q.get('src')) => {
  openNo = no;
  frame?.remove();
  frame = document.createElement('iframe');
  frame.id = 'exam';
  frame.setAttribute('allow', 'autoplay');
  frame.src = src;
  document.body.prepend(frame);
};
window.post = (type, body = {}, open = openNo) => frame.contentWindow.postMessage(envelope(open, type, body), location.origin);
window.frameWin = () => frame.contentWindow;
window.addSibling = () => new Promise(done => { const s = document.createElement('iframe'); s.id = 'sib'; s.src = '/__level/sibling.html'; s.onload = done; document.body.append(s); });
window.poke = head => document.getElementById('sib').contentWindow.postMessage({ cmd: 'poke', head }, location.origin);
addEventListener('message', event => {
  if (event.source !== frame?.contentWindow || event.origin !== location.origin) return;
  log.push(event.data);
  if (event.data?.type === 'hello' && q.get('auto') !== '0') {
    setTimeout(() => { window.touchesAtInit = (frame.contentWindow.__touches || []).slice(); window.post('init', { head: q.get('head'), lang: q.get('lang') || 'ko' }); }, Number(q.get('delay') || 0));
  }
});
window.attach(1);
</script></body></html>`;
const SIBLING = `<!doctype html><meta charset="utf-8"><title>옆 창</title><script type="module">
import { envelope } from '/experiences/play-common/level-full-mock.mjs';
addEventListener('message', event => {
  if (event.data?.cmd !== 'poke') return;
  parent.document.getElementById('exam').contentWindow.postMessage(envelope(1, 'init', { head: event.data.head, lang: 'ko' }), location.origin);
});
</script>`;
const EVIL = `<!doctype html><meta charset="utf-8"><title>다른 출처</title><body><script>
const q = new URLSearchParams(location.search);
window.log = [];
addEventListener('message', event => window.log.push(event.data));
const f = document.createElement('iframe');
f.src = q.get('src');
f.onload = () => setTimeout(() => f.contentWindow.postMessage({ synk: 'level-full-mock', p: 1, open: 1, type: 'init', head: q.get('head'), lang: 'ko' }, '*'), 300);
document.body.append(f);
</script></body>`;

// 소리 없는 8초 WAV(8kHz 16비트 한 채널). 소리 파일 이름은 .mp3지만 브라우저가 내용을 보고 튼다.
function silentWav(seconds = 8, rate = 8000) {
  const data = Buffer.alloc(seconds * rate * 2), head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8); head.write('fmt ', 12);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
function serve() {
  const pages = { '/__level/blank.html': '<!doctype html><meta charset="utf-8"><title>빈 쪽</title>', '/__level/harness.html': HARNESS, '/__level/sibling.html': SIBLING, '/__level/evil.html': EVIL };
  const wav = silentWav();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const send = (code, type, body, extra = {}) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...extra }); res.end(body); };
    if (pages[url.pathname]) return send(200, MIME['.html'], pages[url.pathname]);
    if (url.pathname === `${SRC_URL}data/topik-ii-m01.json`) return send(200, MIME['.json'], JSON.stringify(FORM));
    if (url.pathname.startsWith(`${SRC_URL}audio/`)) {
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      if (!range) return send(200, 'audio/wav', wav, { 'accept-ranges': 'bytes' });
      const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]), wav.length - 1) : wav.length - 1;
      return send(206, 'audio/wav', wav.subarray(start, end + 1), { 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${wav.length}` });
    }
    const file = path.join(ROOT, ...decodeURIComponent(url.pathname).split('/').filter(Boolean));
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(404, 'text/plain; charset=utf-8', '');
    return send(200, MIME[path.extname(file)] || 'application/octet-stream', fs.readFileSync(file));
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => done(server)));
}

test('브라우저: 앱 안 모드의 틀이 부모와 약속대로 말하고, 기기 사본만 적는다', { skip: !chromium ? 'playwright 없음' : false, timeout: 240000 }, async t => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: EXE, args: ['--autoplay-policy=no-user-gesture-required', '--host-resolver-rules=MAP evil.test 127.0.0.1'] });
  } catch (error) {
    server.close();
    t.skip(`브라우저 실행 불가: ${String(error.message || error).split('\n')[0]}`);
    return;
  }
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(INIT);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  const harness = (head, { delay = 0, auto = true, extra = '' } = {}) => page.goto(`${base}/__level/harness.html?head=${encodeURIComponent(head)}&delay=${delay}${auto ? '' : '&auto=0'}&src=${encodeURIComponent(EXAM + extra)}`);
  const waitFor = (type, open = 1, count = 1) => page.waitForFunction(([kind, no, n]) => window.log.filter(m => m.type === kind && m.open === no).length >= n, [type, open, count], { timeout: 20000 });
  const messages = (type, open = 1) => page.evaluate(([kind, no]) => window.log.filter(m => m.type === kind && m.open === no), [type, open]);
  const post = (type, body = {}, open) => page.evaluate(([kind, data, no]) => window.post(kind, data, no ?? undefined), [type, body, open ?? null]);
  const item = key => page.evaluate(k => localStorage.getItem(k), key);
  const setItem = (key, value) => page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, value]);
  const exam = () => page.frameLocator('#exam');
  const examFrame = () => page.frames().find(frame => frame.url().includes(EXAM.split('?')[0]) && frame.parentFrame() === page.mainFrame());
  try {
    // 손님이 웹 시험장에서 풀던 기록과 말
    await page.goto(`${base}/__level/blank.html`);
    const guest = { [GUEST]: JSON.stringify({ v: 1, exam: 'topik-ii', mode: 'real', stage: 'section', note: '손님 것' }), [`${STORAGE_KEY}.lang`]: 'mn', [`${GUEST}.owner`]: 'web.1.1' };
    for (const [key, value] of Object.entries(guest)) await setItem(key, value);

    await t.test('init 전에는 저장소를 한 번도 건드리지 않고, 첫 화면 대신 빈 준비 화면이다', async () => {
      await harness(H1, { delay: 900 });
      await waitFor('hello', 0);
      const [hello] = await messages('hello', 0);
      assert.equal(hello.stateV, 1);
      await waitFor('ready');
      assert.deepEqual(await page.evaluate(() => window.touchesAtInit), []);
      const [ready] = await messages('ready');
      assert.deepEqual([ready.paper.exam, ready.paper.listening, ready.paper.writing, ready.paper.reading, ready.paper.formHash, ready.paper.broadcast], ['topik-ii', 50, 4, 50, FORM.formHash, true]);
      assert.equal(ready.copy, null);
      assert.equal(await exam().locator('.entry').count(), 0);
      assert.equal(await exam().locator('main.boot').count(), 1);
      assert.equal((await exam().locator('main.boot').innerText()).trim(), '');
    });

    await t.test('new: 그 머리에 새 회를 적고 되읽은 뒤 안내로 간다. 손님 열쇠는 그대로고 언어는 init의 말을 쓴다', async () => {
      await post('start', { how: 'new', run: RUN, prev: null, canNew: true, hasRun: false });
      await exam().locator('[data-key="guide-go"]').waitFor();
      const copy = JSON.parse(await item(runKey(H1)));
      assert.equal(copy.run, RUN);
      assert.equal(copy.stage, 'guide');
      for (const [key, value] of Object.entries(guest)) assert.equal(await item(key), value, key);
      const read = await examFrame().evaluate(() => window.__keys.slice());
      assert.ok(read.length && read.every(key => key.startsWith(H1)), `틀이 읽거나 적은 열쇠: ${[...new Set(read)].join(', ')}`);
      assert.deepEqual(await page.evaluate(prefix => Object.keys(localStorage).filter(key => key.startsWith(prefix)).sort(), STORAGE_KEY), Object.keys(guest).sort());
      const text = await exam().locator('.rules').last().innerText();
      assert.ok(text.includes(COPY['guide.localApp'].ko) && !text.includes(COPY['guide.local'].ko));
      assert.equal(await exam().locator('html').getAttribute('lang'), 'ko');
      assert.equal(await exam().locator('[data-key="restart-top"]').count(), 0, '아직 푼 것이 없는 회에는 「처음부터 다시」가 없다');
    });

    await t.test('방송 위치: 적을 때 소리 위치를 함께 적고, 다시 열면 그 자리부터 틀며, 막히면 위치를 움직이지 않고 누르면 그 자리부터', async () => {
      await exam().locator('[data-key="guide-go"]').click();
      await exam().locator('[data-key="ready-go"]').click();
      await waitFor('started');
      assert.deepEqual((await messages('started'))[0].run, RUN);
      await examFrame().waitForFunction(() => window.__audio && !window.__audio.paused && window.__audio.currentTime > 1.5, null, { timeout: 15000 });
      await post('save');
      await waitFor('saved');
      assert.equal((await messages('saved'))[0].ok, true);
      const first = JSON.parse(await item(runKey(H1))).broadcast;
      assert.equal(first.phase, 'playing');
      assert.ok(first.pos >= 1.5, JSON.stringify(first));
      await page.waitForTimeout(3500); // 부모가 닫지 않으면 3초 뒤 소리를 잇는다
      await post('save');
      await waitFor('saved', 1, 2);
      const second = JSON.parse(await item(runKey(H1))).broadcast;
      assert.ok(second.pos > first.pos, `${first.pos} → ${second.pos}`);
      assert.deepEqual([second.idx, second.play], [first.idx, first.play]);
      const left = JSON.parse(await item(runKey(H1))).sections.listening.remainingMs;

      // 틀을 떼었다 다시 붙인다(닫았다 다시 연 것과 같다). 사본에서 그 회를 잇는다.
      await page.evaluate(src => window.attach(2, src), EXAM);
      await waitFor('ready', 2);
      await post('start', { how: 'copy', run: RUN, prev: null, canNew: true, hasRun: false }, 2);
      await examFrame().waitForFunction(() => window.__audio && !window.__audio.paused && window.__audio.currentTime > 0, null, { timeout: 15000 });
      const resumedAt = await examFrame().evaluate(() => window.__audio.currentTime);
      assert.ok(resumedAt >= second.pos - 0.05 && resumedAt < second.pos + 1.5, `이은 자리 ${resumedAt}, 적은 자리 ${second.pos}`);
      const reopened = JSON.parse(await item(runKey(H1)));
      assert.ok(reopened.sections.listening.remainingMs <= left && reopened.sections.listening.remainingMs > left - 5000);
      assert.equal((await messages('started', 2)).length, 0, '회마다 한 번만');
      await post('save', {}, 2);
      await waitFor('saved', 2);
      const third = JSON.parse(await item(runKey(H1))).broadcast;
      assert.ok(third.pos >= second.pos);
      assert.deepEqual([third.idx, third.play], [second.idx, second.play]);

      // 소리 허락 전(재생이 막힘): 위치를 움직이지 않고, 누르면 그 자리부터
      await page.evaluate(src => window.attach(3, src), `${EXAM}&block=1`);
      await waitFor('ready', 3);
      await post('start', { how: 'copy', run: RUN, prev: null, canNew: true, hasRun: false }, 3);
      await exam().locator('[data-key="tap"]').waitFor();
      await page.waitForTimeout(600);
      await post('save', {}, 3);
      await waitFor('saved', 3);
      assert.equal(JSON.parse(await item(runKey(H1))).broadcast.pos, third.pos);
      await examFrame().evaluate(() => { window.__blockPlay = false; });
      await exam().locator('[data-key="tap"]').click();
      await examFrame().waitForFunction(() => !window.__audio.paused && window.__audio.currentTime > 0, null, { timeout: 15000 });
      const tappedAt = await examFrame().evaluate(() => window.__audio.currentTime);
      assert.ok(tappedAt >= third.pos - 0.05 && tappedAt < third.pos + 1.5, `누른 뒤 ${tappedAt}, 적은 자리 ${third.pos}`);
      await post('stop', {}, 3);
      await post('save', {}, 3);
      await page.waitForTimeout(400);
      assert.equal((await messages('saved', 3)).length, 1, 'stop 뒤에는 답하지 않는다');
    });

    await t.test('다른 창 · 다른 출처 · 다른 열림 번호의 말과 두 번째 init은 버린다', async () => {
      await harness(H2, { auto: false });
      await waitFor('hello', 0);
      await page.evaluate(() => window.addSibling());
      await page.evaluate(head => window.poke(head), H2);
      await post('init', { head: 'not-a-head', lang: 'ko' });
      await page.waitForTimeout(700);
      assert.deepEqual(await examFrame().evaluate(() => window.__touches.slice()), []);
      assert.equal((await messages('ready')).length, 0);
      await post('init', { head: H2, lang: 'en' });
      await waitFor('ready');
      await post('init', { head: H1, lang: 'ko' });
      await post('start', { how: 'new', run: 'r0000c-test3', prev: null, canNew: true, hasRun: false }, 2);
      await page.waitForTimeout(500);
      assert.equal(await item(runKey(H2)), null, '다른 열림 번호의 start는 버린다');
      await post('start', { how: 'new', run: 'r0000c-test3', prev: null, canNew: true, hasRun: false });
      await exam().locator('[data-key="guide-go"]').waitFor();
      assert.equal(JSON.parse(await item(runKey(H2))).run, 'r0000c-test3');
      assert.equal(JSON.parse(await item(runKey(H1))).run, RUN, '두 번째 init의 머리에는 적지 않는다');
      assert.equal(await exam().locator('html').getAttribute('lang'), 'en');
      assert.ok((await exam().locator('.rules').last().innerText()).includes(COPY['guide.localApp'].en));

      const evil = await context.newPage();
      await evil.goto(`http://evil.test:${server.address().port}/__level/evil.html?head=${encodeURIComponent(H2)}&src=${encodeURIComponent(base + EXAM)}`);
      await evil.waitForTimeout(1500);
      const inner = evil.frames().find(frame => frame.url().startsWith(base));
      assert.deepEqual(await inner.evaluate(() => window.__touches.slice()), []);
      assert.equal(await inner.locator('main.boot').count(), 1);
      assert.deepEqual(await evil.evaluate(() => window.log), [], '다른 출처의 부모에게는 hello도 가지 않는다');
      await evil.close();
    });

    await t.test('판이 큰 사본은 unsupported, 지문이 다르면 mismatch로 알리고 둘 다 지우지 않는다', async () => {
      const newer = JSON.stringify({ v: 2, run: RUN, exam: 'topik-ii' });
      await setItem(runKey(H2), newer);
      await harness(H2);
      await waitFor('ready');
      assert.deepEqual((await messages('ready'))[0].copy, { run: null, stage: null, formHash: null, v: 2 });
      await post('start', { how: 'copy', run: RUN, prev: null, canNew: true, hasRun: false });
      await waitFor('unsupported');
      assert.equal((await messages('unsupported'))[0].stateV, 2);
      assert.equal(await item(runKey(H2)), newer);
      await post('start', { how: 'new', run: 'r0000d-test4', prev: null, canNew: true, hasRun: false });
      await waitFor('unsupported', 1, 2);
      assert.equal(await item(runKey(H2)), newer, '새 회도 새 판 사본을 덮지 않는다');

      const other = JSON.stringify({ ...freshRun(FORM, RUN, 'tab'), formHash: 'deadbeef00000000' });
      await setItem(runKey(H2), other);
      await post('start', { how: 'copy', run: RUN, prev: null, canNew: true, hasRun: false });
      await waitFor('mismatch');
      assert.equal((await messages('mismatch'))[0].run, RUN);
      assert.equal(await item(runKey(H2)), other);
      // 부모가 고른 뒤에만 지운다: discard(지울 회를 싣는다)
      await post('discard', { run: RUN });
      await page.waitForFunction(key => localStorage.getItem(key) === null, runKey(H2));
    });

    await t.test('쓰다 실패하면 storageFailed로 알리고 안내로 가지 않으며, 반쯤 적힌 사본이 남지 않는다', async () => {
      await setItem(runKey(H2), serialize(freshRun(FORM, 'r0000e-old01', 'tab'), 0));
      await harness(H2, { extra: '&fail=1' });
      await waitFor('ready');
      await post('start', { how: 'new', run: 'r0000f-test5', replace: 'r0000e-old01', prev: null, canNew: true, hasRun: false });
      await waitFor('storageFailed');
      assert.equal((await messages('storageFailed'))[0].run, 'r0000f-test5');
      assert.equal(await item(runKey(H2)), null, '부모가 새 회를 고른 뒤라 옛 사본은 버리고, 새 회는 적히지 않았다');
      assert.equal(await exam().locator('[data-key="guide-go"]').count(), 0);
      assert.equal(await exam().locator('main.boot').count(), 1);
      assert.equal((await messages('started')).length, 0);
      // 다시 고르면(저장이 되는 기기) 그 회를 적는다
      await examFrame().evaluate(() => { window.__failWrites = false; });
      await post('start', { how: 'new', run: 'r0000f-test5', prev: null, canNew: true, hasRun: false });
      await exam().locator('[data-key="guide-go"]').waitFor();
      assert.equal(JSON.parse(await item(runKey(H2))).run, 'r0000f-test5');
    });

    await t.test('확인한 뒤 사본이 바뀌면(다른 창이 다른 회를 적음) 그 회를 덮지 않고 이을 회가 없다고 보인다', async () => {
      await setItem(runKey(H2), serialize(freshRun(FORM, RUN, 'tab'), 0));
      await harness(H2);
      await waitFor('ready');
      assert.equal((await messages('ready'))[0].copy.run, RUN);
      const other = serialize(freshRun(FORM, 'r0000y-other', 'tab'), 0);
      await setItem(runKey(H2), other);
      await post('start', { how: 'copy', run: RUN, prev: null, canNew: true, hasRun: false });
      await exam().locator('.card .lead-line').waitFor();
      assert.equal((await exam().locator('.card .lead-line').innerText()).trim(), COPY['embed.gone'].ko);
      await page.waitForTimeout(500);
      assert.equal(await item(runKey(H2)), other);
      assert.equal((await messages('done')).length + (await messages('started')).length, 0);
      assert.deepEqual((await messages('changed')).map(m => m.run), ['r0000y-other'], '부모가 지금 사본으로 다시 정하게 알린다');
    });

    await t.test('새 회는 부모가 본 사본(replace)이 아니면 덮지 않고 changed로 알리고, discard도 그 회일 때만 지운다', async () => {
      const other = serialize(freshRun(FORM, 'r0000y-other', 'tab'), 0);
      await setItem(runKey(H2), other);
      await harness(H2);
      await waitFor('ready');
      await post('start', { how: 'new', run: RUN, replace: 'r0000z-stale', prev: null, canNew: true, hasRun: false });
      await waitFor('changed');
      assert.equal((await messages('changed'))[0].run, 'r0000y-other');
      assert.equal(await item(runKey(H2)), other);
      await post('discard', { run: 'r0000z-stale' });
      await waitFor('changed', 1, 2);
      assert.equal(await item(runKey(H2)), other);
      await post('discard', { run: 'r0000y-other' });
      await page.waitForFunction(k => localStorage.getItem(k) === null, runKey(H2), { timeout: 20000 });
      assert.equal((await messages('changed')).length, 2);
    });

    await t.test('원고지 칸 수와 영역 내기: 53번 300칸, 54번 700칸, 빈칸 60자. 영역을 내면 section으로 남은 시간 합을 알린다', async () => {
      let s = freshRun(FORM, RUN, 'tab');
      s = startClock(advance(advance(s)), 0);
      s = submitSection(s, 1000);
      s = advance(advance(s)); // 쓰기 준비 → 쓰기 영역
      const copy = serialize({ ...s, started: true }, 2000);
      await setItem(runKey(H2), copy);
      await harness(H2);
      await waitFor('ready');
      await post('start', { how: 'copy', run: RUN, prev: null, canNew: true, hasRun: false });
      const blank = exam().locator('[data-key="w-51-a"]');
      await blank.waitFor();
      assert.equal(await blank.getAttribute('maxlength'), '60');
      await blank.pressSequentially('가'.repeat(70));
      assert.equal(await blank.inputValue(), '가'.repeat(60));
      for (const [number, cap] of [[53, 300], [54, 700]]) {
        await exam().locator(`[data-key="pick-${COPY['section.writing'].ko}-${number}"]`).click();
        const box = exam().locator(`[data-key="w-${number}"]`);
        await box.waitFor();
        await box.fill('우리는 매일 새로운 것을 배운다. '.repeat(70));
        const value = await box.inputValue();
        assert.ok(cellsOf(value) <= cap && cellsOf(value + '가') > cap, `${number}: ${cellsOf(value)}`);
      }
      await page.waitForTimeout(500);
      const saved = JSON.parse(await item(runKey(H2)));
      const [w51, , w53, w54] = itemsOf(FORM, 'writing');
      assert.equal(saved.writing[w51.id].a, '가'.repeat(60));
      assert.ok(cellsOf(saved.writing[w53.id].text) <= 300 && cellsOf(saved.writing[w54.id].text) <= 700);
      await exam().locator('[data-key="submit"]').click();
      await exam().locator('[data-key="dlg-submit"]').click();
      await waitFor('section');
      const [section] = await messages('section');
      assert.deepEqual([section.run, section.section, section.closedBy], [RUN, 'writing', 'submit']);
      assert.ok(Math.abs(section.remainingMs - 70 * 60000) < 1000, String(section.remainingMs));
      assert.equal((await messages('started')).length, 0, '사본에 이미 시작했다고 적힌 회는 다시 알리지 않는다');
    });

    await t.test('결과: done(적어 둔 맞은 수 · 끝낸 때), 쓰기 매기기마다 scored, sealed 뒤에는 사본을 지우고 더 적지 않는다', async () => {
      const closed = finished(RUN);
      await setItem(runKey(H2), serialize(closed, 6000));
      const prev = { run: 'r0000p-prev1', endedAt: 1764000000000, formHash: FORM.formHash, listening: { correct: 18, total: 50 }, reading: { correct: 30, total: 50 }, writing: null };
      await harness(H2);
      await waitFor('ready');
      await post('start', { how: 'copy', run: RUN, prev, canNew: true, hasRun: false });
      await exam().locator('[data-key="closed-go"]').click();
      await waitFor('done');
      const [done] = await messages('done');
      const stored = JSON.parse(await item(runKey(H2)));
      assert.deepEqual(done.row, rowFromCopy(stored));
      assert.deepEqual(stored.counts, { listening: { correct: 20, total: 50 }, reading: { correct: 33, total: 50 } });
      assert.ok(Number.isSafeInteger(stored.endedAt) && Math.abs(stored.endedAt - Date.now()) < 60000);
      assert.equal(stored.writingScore, null);
      assert.equal(done.state.run, RUN);
      assert.ok(isLast({ row: done.row, state: done.state }));
      // 결과 화면: 영역별 맞은 수와 지난 회, 가장 약한 영역(듣기 20/50)으로 잇는 다음 단추, 「다시 풀기」
      const head = await exam().locator('.result-head').innerText();
      assert.ok(head.includes('맞은 수 20/50, 지난 회 18') && head.includes('맞은 수 33/50, 지난 회 30'), head);
      assert.ok(head.includes('듣기가 가장 약해요'));
      for (const hidden of ['retry', 'home', 'lang-ko', 'resume']) assert.equal(await exam().locator(`[data-key="${hidden}"]`).count(), 0, hidden);
      assert.equal(await exam().locator('a[href*="/study-abroad/topik-expiry/"]').count(), 0, '틀 밖으로 나가는 「성적이 끝나는 날」 링크는 앱 안에서 그리지 않는다');
      await exam().locator('[data-key="self"]').click();
      await exam().locator('[data-key="lv-53-0-0"]').click();
      await waitFor('scored');
      const [scored] = await messages('scored');
      const after = JSON.parse(await item(runKey(H2)));
      assert.deepEqual(scored.row.writing, after.writingScore);
      assert.deepEqual(scored.row, rowFromCopy(after));
      assert.deepEqual(after.writingScore, writingScoreOf(FORM, after, after.writingScore.at));
      assert.ok(Math.abs(after.writingScore.at - Date.now()) < 60000);
      await post('sealed', { run: RUN });
      await page.waitForFunction(key => localStorage.getItem(key) === null, runKey(H2));
      await exam().locator('[data-key="lv-53-1-0"]').click();
      await waitFor('scored', 1, 2);
      await page.waitForTimeout(600);
      assert.equal(await item(runKey(H2)), null, 'sealed 뒤에는 다시 적지 않는다');
      const second = (await messages('scored'))[1];
      assert.deepEqual(second.row.writing, writingScoreOf(FORM, second.state, second.row.writing.at));
      await exam().locator('[data-key="self-done"]').click();
      await exam().locator('[data-key="next-area"]').click();
      await waitFor('next');
      assert.equal((await messages('next'))[0].section, 'listening');
      await exam().locator('[data-key="again"]').click();
      await waitFor('restart');
      assert.equal((await messages('restart'))[0].from, 'result');
      // 결과 보기: 사본을 읽지도 쓰지도 않고, 매기기는 부모에게만. 이 기기에 푸는 회가 있으면 「이어 풀기」
      const view = (await messages('scored'))[1];
      await post('start', { how: 'view', view: { row: view.row, state: view.state }, prev, canNew: false, hasRun: true });
      await exam().locator('[data-key="resume"]').waitFor();
      assert.equal(await exam().locator('[data-key="again"]').count(), 0);
      await exam().locator('[data-key="self"]').click();
      await exam().locator('[data-key="lv-53-2-0"]').click();
      await waitFor('scored', 1, 3);
      assert.equal(await item(runKey(H2)), null);
      const third = (await messages('scored'))[2];
      assert.equal(third.row.run, RUN);
      assert.equal(third.state.run, RUN);
      assert.equal(third.row.writing.points, 30, '53번을 다 매기면 그 점수가 실린다');
      assert.deepEqual({ ...third.row, writing: null }, { ...view.row, writing: null }, '결과 보기는 받은 줄에 쓰기 점수만 바꾼다');
      await exam().locator('[data-key="self-done"]').click();
      await exam().locator('[data-key="resume"]').click();
      await waitFor('resume');
      // 지문이 다른 지난 결과: 맞은 수만, 쓰기 매기기와 문항별 풀이 없음
      await post('start', { how: 'view', view: { row: { ...view.row, formHash: 'deadbeef00000000' }, state: { ...view.state, formHash: 'deadbeef00000000' } }, prev: null, canNew: false, hasRun: false });
      await exam().locator('[data-key="next-area"]').waitFor();
      assert.ok((await exam().locator('.result-head').innerText()).includes(COPY['embed.countsOnly'].ko));
      assert.equal(await exam().locator('[data-key="self"]').count(), 0);
      assert.equal(await exam().locator('.wrongnote').count(), 0);
      assert.equal(await exam().locator('[data-key="again"]').count() + await exam().locator('[data-key="resume"]').count(), 0, '새 회를 열 수 없고 푸는 회도 없으면 단추가 없다');
    });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
