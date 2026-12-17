// SYNK LEVEL 앱 안 실전 모의의 약속 모듈(experiences/play-common/level-full-mock.mjs) 시험.
// 합치기의 세 성질(교환 · 결합 · 멱등)은 씨앗을 고정한 무작위 값으로 여러 번 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FULL_MOCK_KEY, FULL_MOCK_ROWS, keyHead, isKeyHead, accountOfHead, runKey, resultKey, resultPrefix, isRun, newRun,
  canon, isRow, makeRow, isLast, emptyRecord, readRecord, mergeRecords, recordOfResult, confirmedIn, readRunCopy, rowFromCopy,
  envelope, isEnvelope, CHILD_TYPES, PARENT_TYPES,
} from '../experiences/play-common/level-full-mock.mjs';

test('열쇠 머리는 keyHead가 낸 꼴만 받고, 꼴이 아닌 결과는 확인으로 보지 않으며, 틀은 changed를 보낼 수 있다', () => {
  assert.equal(isKeyHead(`${FULL_MOCK_KEY}:%`), false, '홀로 선 %는 꼴이 아니다');
  assert.equal(accountOfHead(`${FULL_MOCK_KEY}:%`), null);
  assert.equal(accountOfHead(`${FULL_MOCK_KEY}:%FF`), null, 'UTF-8이 아닌 꼬리는 던지지 않고 null');
  for (const id of ['가'.repeat(200), '😀'.repeat(100), 'a:b/c?d']) {
    const head = keyHead(id);
    assert.equal(isKeyHead(head), true, id.slice(0, 4));
    assert.equal(accountOfHead(head), id);
  }
  assert.equal(confirmedIn(emptyRecord(), { row: null, state: {} }), false);
  assert.equal(confirmedIn(emptyRecord(), {}), false);
  assert.ok(CHILD_TYPES.includes('changed'));
});

// 씨앗이 같으면 같은 값을 내는 난수(mulberry32).
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, list) => list[Math.floor(r() * list.length)];
const RUNS = Array.from({ length: 18 }, (_, i) => newRun(1_700_000_000_000 + i * 86_400_000, () => (i * 7 % 36) / 36));
function area(r) { if (r() < 0.15) return null; const total = 50; return { correct: Math.floor(r() * (total + 1)), total }; }
function writing(r) {
  if (r() < 0.3) return null;
  const scored = Math.floor(r() * 5);
  return { points: Math.floor(r() * 101), max: 100, scored, total: 4, at: pick(r, [10, 20, 30, 40]) };
}
function row(r, run = pick(r, RUNS)) {
  return makeRow({ run, endedAt: pick(r, [1000, 2000, 3000, 4000, 5000]), formHash: pick(r, ['f1', 'f2']), listening: area(r), reading: area(r), writing: writing(r) });
}
function lastOf(r, x) {
  return { row: x, state: { v: 1, exam: 'topik-ii', stage: 'result', formHash: x.formHash, run: x.run, answers: { a: Math.floor(r() * 4) }, writing: {} } };
}
function record(r) {
  const rows = Array.from({ length: Math.floor(r() * 16) }, () => row(r));
  const last = r() < 0.7 ? lastOf(r, rows.length && r() < 0.5 ? pick(r, rows) : row(r)) : null;
  const read = readRecord({ v: 1, rows, last });
  assert.equal(read.ok, true);
  return read.value;
}
const same = (a, b, message) => assert.equal(canon(a), canon(b), message);
const rankOrder = (a, b) => (a.endedAt - b.endedAt) || (a.run < b.run ? -1 : a.run > b.run ? 1 : 0);

test('합치기는 순서와 횟수에 상관없이 같은 값을 낸다(교환 · 결합 · 멱등)', () => {
  for (let seed = 1; seed <= 600; seed += 1) {
    const r = rng(seed);
    const a = record(r), b = record(r), c = record(r);
    same(mergeRecords(a, b), mergeRecords(b, a), `교환 ${seed}`);
    same(mergeRecords(mergeRecords(a, b), c), mergeRecords(a, mergeRecords(b, c)), `결합 ${seed}`);
    same(mergeRecords(a, a), a, `멱등 ${seed}`);
    same(mergeRecords(a, emptyRecord()), a, `빈 값 ${seed}`);
    same(mergeRecords(mergeRecords(a, b), b), mergeRecords(a, b), `두 번 닿은 쓰기 ${seed}`);
  }
});

test('합친 값에서 끝난 회 줄은 늦은 열두 줄에 밀려날 때만 빠진다', () => {
  for (let seed = 1000; seed <= 1400; seed += 1) {
    const r = rng(seed);
    const a = record(r), b = record(r);
    const merged = mergeRecords(a, b);
    assert.ok(merged.rows.length <= FULL_MOCK_ROWS);
    for (const x of [...a.rows, ...b.rows]) {
      const kept = merged.rows.find(y => y.run === x.run);
      if (kept) continue;
      assert.equal(merged.rows.length, FULL_MOCK_ROWS, `${x.run}이 자리가 남는데 빠졌다 ${seed}`);
      assert.ok(merged.rows.every(y => rankOrder(y, x) > 0), `${x.run}보다 이른 줄이 남았다 ${seed}`);
    }
  }
});

test('같은 회 번호의 줄은 칸을 섞지 않고 늦게 매긴 줄 하나를 통째로 남긴다', () => {
  const run = RUNS[0];
  const early = makeRow({ run, endedAt: 1000, formHash: 'f1', listening: { correct: 30, total: 50 }, reading: { correct: 20, total: 50 }, writing: { points: 40, max: 100, scored: 4, total: 4, at: 10 } });
  const later = { ...early, writing: { points: 70, max: 100, scored: 4, total: 4, at: 20 } };
  const undone = { ...early, writing: { points: 0, max: 100, scored: 0, total: 4, at: 30 } };
  const one = mergeRecords(recordOfResult({ row: early, state: lastOf(rng(1), early).state }), recordOfResult({ row: later, state: lastOf(rng(1), later).state }));
  assert.equal(one.rows.length, 1);
  same(one.rows[0], later);
  same(one.last.row, later, 'last도 그 회의 늦은 점수');
  const two = mergeRecords(one, recordOfResult({ row: undone, state: lastOf(rng(1), undone).state }));
  same(two.rows[0], undone, '되돌린 매기기도 늦은 점수로 남는다');
});

test('계정 글 읽기: 판이 크면 newer, 꼴이 아니면 broken, 꼴이 틀린 줄은 그 줄만 버린다', () => {
  assert.deepEqual(readRecord(null), { ok: true, value: emptyRecord() });
  assert.deepEqual(readRecord(JSON.stringify({ v: 2, rows: [] })), { ok: false, reason: 'newer' });
  assert.deepEqual(readRecord('{'), { ok: false, reason: 'broken' });
  assert.deepEqual(readRecord(JSON.stringify([1])), { ok: false, reason: 'broken' });
  assert.deepEqual(readRecord(JSON.stringify({ rows: [] })), { ok: false, reason: 'broken' });
  const good = row(rng(7));
  const read = readRecord(JSON.stringify({ v: 1, rows: [good, { ...good, run: 'x' }, { ...good, extra: 1 }, 5], last: { row: good, state: { v: 1 } } }));
  assert.equal(read.ok, true);
  same(read.value.rows, [good]);
  assert.equal(read.value.last, null, '꼴이 틀린 last는 버린다');
});

test('last는 결과 단계 상태만, 크기 상한 안에서만 받는다', () => {
  const x = row(rng(3));
  assert.equal(isLast(lastOf(rng(3), x)), true);
  assert.equal(isLast({ row: x, state: { ...lastOf(rng(3), x).state, stage: 'section' } }), false);
  assert.equal(isLast({ row: x, state: { ...lastOf(rng(3), x).state, formHash: 'other' } }), false);
  assert.equal(isLast({ row: x, state: { ...lastOf(rng(3), x).state, writing: { big: '가'.repeat(13000) } } }), false);
});

test('확인: 그 회가 같거나 늦은 점수로 들었거나 열두 줄 밖으로 밀렸을 때만', () => {
  const r = rng(11);
  const mine = makeRow({ run: RUNS[5], endedAt: 2000, formHash: 'f1', listening: area(r), reading: area(r), writing: { points: 50, max: 100, scored: 4, total: 4, at: 30 } });
  const result = { row: mine, state: lastOf(r, mine).state };
  assert.equal(confirmedIn(emptyRecord(), result), false);
  for (let seed = 1; seed <= 200; seed += 1) {
    const account = mergeRecords(record(rng(seed)), recordOfResult(result));
    assert.equal(confirmedIn(account, result), true, `합친 값은 그 결과를 품는다 ${seed}`);
  }
  const older = { ...mine, writing: { ...mine.writing, at: 20 } };
  assert.equal(confirmedIn(recordOfResult({ row: older, state: lastOf(r, older).state }), result), false, '계정 점수가 이 기기 것보다 이르다');
  const olderLast = mergeRecords(readRecord({ v: 1, rows: [mine], last: null }).value, recordOfResult({ row: older, state: lastOf(r, older).state }));
  assert.equal(confirmedIn(olderLast, result), false, '줄은 들었어도 last가 그 회의 이른 점수다');
  const later = Array.from({ length: FULL_MOCK_ROWS }, (_, i) => makeRow({ run: RUNS[6 + i], endedAt: 9000 + i, formHash: 'f1', listening: null, reading: null, writing: null }));
  const pushed = readRecord({ v: 1, rows: [...later, mine], last: lastOf(r, later[11]) }).value;
  assert.equal(pushed.rows.some(x => x.run === mine.run), false);
  assert.equal(confirmedIn(pushed, result), true, '늦은 열두 줄에 밀려났다');
});

test('열쇠 머리는 계정 이름만 인코딩해 싣고, 손님 열쇠와 겹치지 않는다', () => {
  const head = keyHead('user:1/2');
  assert.equal(head, `${FULL_MOCK_KEY}:user%3A1%2F2`);
  assert.equal(isKeyHead(head), true);
  assert.equal(accountOfHead(head), 'user:1/2');
  assert.equal(isKeyHead('synk.topikMock.v1'), false);
  assert.equal(isKeyHead(`${FULL_MOCK_KEY}:`), false);
  assert.equal(isKeyHead(`${FULL_MOCK_KEY}:a:b`), false, '머리 안에 꼬리를 숨길 수 없다');
  assert.equal(runKey(head), `${head}:run`);
  assert.equal(resultKey(head, RUNS[0]).startsWith(resultPrefix(head)), true);
  assert.throws(() => keyHead(''));
  assert.equal(isRun(newRun()), true);
  assert.equal(isRun('../x'), false);
});

test('기기 사본 읽기: 없음 · 새 판 · 푸는 중 · 결과', () => {
  assert.equal(readRunCopy(null), null);
  assert.equal(readRunCopy('{'), null);
  assert.deepEqual(readRunCopy(JSON.stringify({ v: 2, anything: 1 })), { unsupported: true, v: 2 });
  const base = { v: 1, run: RUNS[2], exam: 'topik-ii', formHash: 'f1', order: ['listening', 'writing', 'reading'], current: 1, stage: 'section',
    sections: { listening: { closed: true, remainingMs: 0 }, writing: { closed: false, remainingMs: 120000 }, reading: { closed: false, remainingMs: 4200000 } } };
  assert.equal(readRunCopy(JSON.stringify({ ...base, run: undefined })), null, '회 번호가 없는 사본은 잇지 않는다');
  const open = readRunCopy(JSON.stringify(base));
  assert.deepEqual({ ...open }, { run: RUNS[2], v: 1, stage: 'section', formHash: 'f1', order: base.order, closed: ['listening'], remainingMs: 4320000, row: null });
  const done = readRunCopy(JSON.stringify({ ...base, stage: 'result', endedAt: 5000, counts: { listening: { correct: 31, total: 50 }, reading: { correct: 40, total: 50 } }, writingScore: null }));
  assert.equal(done.stage, 'result');
  assert.equal(isRow(done.row), true);
  same(done.row, makeRow({ run: RUNS[2], endedAt: 5000, formHash: 'f1', listening: { correct: 31, total: 50 }, reading: { correct: 40, total: 50 }, writing: null }));
  assert.equal(rowFromCopy({ ...base, stage: 'result' }), null, '맞은 수를 적지 않은 결과 사본은 줄이 없다');
});

test('말 봉투: 약속 판과 이름과 열림 번호를 본다', () => {
  assert.equal(isEnvelope(envelope(0, 'hello', { stateV: 1 }), CHILD_TYPES), true, 'init 전 인사는 0');
  assert.equal(isEnvelope(envelope(3, 'init', { head: 'h' }), PARENT_TYPES), true);
  assert.equal(isEnvelope(envelope(3, 'init'), CHILD_TYPES), false, '부모 말을 틀 말로 받지 않는다');
  assert.equal(isEnvelope({ ...envelope(3, 'ready'), p: 2 }, CHILD_TYPES), false, '다른 약속 판');
  assert.equal(isEnvelope({ ...envelope(3, 'ready'), synk: 'x' }, CHILD_TYPES), false);
  assert.equal(isEnvelope({ ...envelope(3, 'ready'), open: -1 }, CHILD_TYPES), false);
  assert.equal(envelope(2, 'ready', { synk: 'forged', open: 9 }).open, 2, '몸의 칸이 봉투를 덮지 못한다');
});
