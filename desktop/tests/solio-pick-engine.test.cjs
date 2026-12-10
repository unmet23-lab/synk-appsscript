'use strict';
// Solio Pick 1단계 엔진(WaveA_정밀계약_20261209.md 1.1 · 1.3절): 완결 토너먼트, BTL, 0승 부전승 차단, 스코프 격리, 원자 쓰기, 원문 미저장, 정밀 시크릿 정규식, 기준표 합성.
// 자료는 모두 합성이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const E = require('../src/solio-pick-engine.cjs');

const ACCOUNT = '30000000-0000-4000-8000-0000000000a1';
const OTHER = '30000000-0000-4000-8000-0000000000a2';
const SELF = { compartmentId: 'personal', scopeKind: 'self' };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'solio-pick-'));
function seeded(seed = 7) { let s = seed >>> 0; return n => { s = (s * 1664525 + 1013904223) >>> 0; return s % n; }; }
function auth(id = ACCOUNT, generation = 1) { const st = { signedIn: true, account: { synk_user_id: id }, sessionGeneration: generation }; return { get: () => st, set(next) { Object.assign(st, next); } }; }
/* policy(leftId, rightId, t) → 'left' | 'right' | 'both_bad'로 끝까지 돌린다 */
function play(ids, policy, rng = seeded()) {
  const t = E.createTournament(ids, { randomInt: rng });
  const seen = [];
  let guard = 0;
  while (t.status === 'running') {
    assert.ok(guard++ < 100, '무한 반복 없음');
    const { matchId, leftId, rightId } = t.current;
    seen.push({ phase: t.phase, progress: E.tournamentProgress(t) });
    E.applyVote(t, { matchId, outcome: policy(leftId, rightId, t) }, { randomInt: rng });
  }
  return { t, seen };
}
const byRank = rank => (l, r) => (rank.indexOf(l) <= rank.indexOf(r) ? 'left' : 'right');
const ids = n => Array.from({ length: n }, (_, i) => 'c' + (i + 1));

/* ── 토너먼트 ── */
test('N=2 is one match: a pick wins, both_bad ends no_winner with winnerId null', () => {
  const a = play(['a', 'b'], byRank(['b', 'a']));
  assert.deepEqual([a.t.status, a.t.winnerId, a.t.played.length], ['completed', 'b', 1]);
  const b = play(['a', 'b'], () => 'both_bad');
  assert.deepEqual([b.t.status, b.t.winnerId, b.t.played.length], ['no_winner', null, 1]);
});

test('N=3 and N=4 play every pair (3 and 6 matches) and a clear BTL leader wins without a tiebreak', () => {
  for (const [n, m] of [[3, 3], [4, 6]]) {
    const list = ids(n), { t } = play(list, byRank(list));
    assert.equal(t.status, 'completed');
    assert.equal(t.winnerId, 'c1');
    assert.equal(t.played.length, m);
    assert.equal(t.tiebreak, false);
    const pairs = new Set(t.played.map(p => [p.leftId, p.rightId].sort().join()));
    assert.equal(pairs.size, m, '모든 쌍을 한 번씩');
  }
});

test('N=3 rock-paper-scissors ties on BTL alone and goes to a final tiebreak among the co-leaders', () => {
  const beats = { a: 'b', b: 'c', c: 'a' };
  let finalWinner = null;
  const { t, seen } = play(['a', 'b', 'c'], (l, r, tt) => {
    if (tt.phase === 'tiebreak') { finalWinner ??= l; return l === finalWinner ? 'left' : r === finalWinner ? 'right' : 'left'; }
    return beats[l] === r ? 'left' : 'right';
  });
  assert.equal(t.tiebreak, true);
  assert.deepEqual([...t.tieIds].sort(), ['a', 'b', 'c']);
  assert.ok(seen.some(s => s.progress.tiebreak === true), '진행 표시에 공동 1위 결승');
  assert.equal(t.status, 'completed');
  assert.ok(t.played.filter(p => p.phase === 'tiebreak').length <= 3, '결승은 최대 3매치');
  assert.ok(t.winnerId);
});

test('N=4 with two BTL co-leaders plays exactly one tiebreak match; an all both_bad tiebreak ends no_winner', () => {
  const top = new Set(['c1', 'c2']);
  const policy = final => (l, r, tt) => {
    if (tt.phase === 'tiebreak') return final;
    if (top.has(l) && top.has(r)) return 'both_bad';
    if (top.has(l)) return 'left';
    if (top.has(r)) return 'right';
    return 'both_bad';
  };
  const a = play(ids(4), policy('left'));
  assert.deepEqual([a.t.tiebreak, [...a.t.tieIds].sort(), a.t.played.filter(p => p.phase === 'tiebreak').length, a.t.status], [true, ['c1', 'c2'], 1, 'completed']);
  assert.ok(top.has(a.t.winnerId));
  const b = play(ids(4), policy('both_bad'));
  assert.deepEqual([b.t.status, b.t.winnerId], ['no_winner', null]);
});

test('N=3..4 where every match is both_bad ends no_winner immediately without a tiebreak', () => {
  for (const n of [3, 4]) {
    const { t } = play(ids(n), () => 'both_bad');
    assert.deepEqual([t.status, t.winnerId, t.tiebreak, t.played.length], ['no_winner', null, false, n === 3 ? 3 : 6]);
  }
});

test('N=5, 8 and 16 run a single-elimination bracket of N-1 matches when every match has a pick', () => {
  for (const n of [5, 8, 16]) {
    const list = ids(n), { t, seen } = play(list, byRank(list));
    assert.equal(t.status, 'completed');
    assert.equal(t.winnerId, 'c1');
    assert.equal(t.played.length, n - 1);
    assert.equal(seen[0].progress.remainingEstimate, n - 1, '처음 남은 비교 추정 = N-1');
  }
});

test('N=8 both_bad drops two at once and remainingEstimate is recomputed from the survivors', () => {
  const rng = seeded(3), t = E.createTournament(ids(8), { randomInt: rng });
  assert.equal(E.tournamentProgress(t).remainingEstimate, 7);
  E.applyVote(t, { matchId: t.current.matchId, outcome: 'both_bad' }, { randomInt: rng });
  // 남은 3짝 + (생존 추정 3 - 1) = 5
  assert.equal(E.tournamentProgress(t).remainingEstimate, 5);
  assert.equal(E.tournamentProgress(t).current, 2);
});

test('a 0-win bye left alone is never crowned: no_winner with unplayedCandidateId; zero survivors is plain no_winner', () => {
  const five = play(ids(5), () => 'both_bad');
  assert.equal(five.t.status, 'no_winner');
  assert.equal(five.t.winnerId, null);
  assert.ok(five.t.unplayedCandidateId, '부전승 후보를 알린다');
  assert.equal(five.t.wins[five.t.unplayedCandidateId], 0);
  assert.equal(five.t.played.some(p => p.leftId === five.t.unplayedCandidateId || p.rightId === five.t.unplayedCandidateId), false);
  const six = play(ids(6), () => 'both_bad');
  assert.deepEqual([six.t.status, six.t.winnerId, six.t.unplayedCandidateId], ['no_winner', null, null]);
});

test('left and right placement and pairing come from the random source', () => {
  const ones = E.createTournament(['a', 'b'], { randomInt: () => 1 }), zeros = E.createTournament(['a', 'b'], { randomInt: () => 0 });
  assert.deepEqual([ones.current.leftId, zeros.current.leftId], ['b', 'a']);
  assert.throws(() => E.createTournament(['a']), { code: 'TOO_FEW' });
  assert.throws(() => E.createTournament(ids(17)), { code: 'TOO_MANY' });
  const t = E.createTournament(['a', 'b'], { randomInt: () => 0 });
  assert.throws(() => E.applyVote(t, { matchId: 'm9', outcome: 'left' }), { code: 'STALE_MATCH' });
  assert.throws(() => E.applyVote(t, { matchId: t.current.matchId, outcome: 'tie' }), { code: 'VALUE' });
});

test('BTL: both_bad is ignored, Laplace 0.1 smoothing, scores sum to 1000', () => {
  const s = E.btlScores(['a', 'b', 'c'], [{ a: 'a', b: 'b', outcome: 'a' }, { a: 'a', b: 'c', outcome: 'a' }, { a: 'b', b: 'c', outcome: 'both_bad' }]);
  assert.ok(Math.abs(s.a.score + s.b.score + s.c.score - 1000) < 1e-6);
  assert.ok(s.a.score > s.b.score);
  assert.ok(Math.abs(s.b.score - s.c.score) < 1e-6, 'both_bad는 행렬에 넣지 않는다');
  assert.ok(s.b.score > 0, '스무딩으로 0점이 없다');
});

/* 같은 MM 반복을 스무딩 값만 바꿔 따로 계산하는 기준 구현 */
function refBtl(ids, wins, smoothing) {
  const n = ids.length, at = new Map(ids.map((id, i) => [id, i]));
  const w = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : smoothing)));
  for (const [win, lose] of wins) w[at.get(win)][at.get(lose)] += 1;
  let p = new Array(n).fill(1 / n);
  for (let it = 0; it < 50; it++) {
    const next = p.map((_, i) => { let num = 0, den = 0; for (let j = 0; j < n; j++) if (j !== i) { num += w[i][j]; den += (w[i][j] + w[j][i]) / (p[i] + p[j]); } return num / den; });
    const sum = next.reduce((x, y) => x + y, 0);
    const norm = next.map(v => v / sum);
    const delta = Math.max(...norm.map((v, i) => Math.abs(v - p[i])));
    p = norm;
    if (delta < 1e-6) break;
  }
  return Object.fromEntries(ids.map((id, i) => [id, p[i] * 1000]));
}
test('BTL on an asymmetric chain (a > b, b > c, a vs c both_bad): both_bad changes nothing and the smoothing is exactly 0.1, not 1.0', () => {
  const ids3 = ['a', 'b', 'c'];
  const chain = [{ a: 'a', b: 'b', outcome: 'a' }, { a: 'b', b: 'c', outcome: 'a' }];
  const withBad = E.btlScores(ids3, [...chain, { a: 'a', b: 'c', outcome: 'both_bad' }]);
  const without = E.btlScores(ids3, chain);
  for (const id of ids3) assert.equal(withBad[id].score, without[id].score, 'both_bad는 점수를 바꾸지 않는다');
  const ref01 = refBtl(ids3, [['a', 'b'], ['b', 'c']], 0.1), ref10 = refBtl(ids3, [['a', 'b'], ['b', 'c']], 1.0);
  for (const id of ids3) assert.ok(Math.abs(withBad[id].score - ref01[id]) < 1e-6, `${id}: ${withBad[id].score} vs ${ref01[id]}`);
  assert.ok(withBad.a.score > withBad.b.score && withBad.b.score > withBad.c.score);
  // 0.1이면 a가 c보다 훨씬 크게 앞선다. 1.0이었다면 차이가 크게 줄어든다
  const gap01 = withBad.a.score - withBad.c.score, gap10 = ref10.a - ref10.c;
  assert.ok(gap01 > 700, String(gap01));
  assert.ok(gap10 < 500, String(gap10));
  assert.ok(Math.abs(withBad.b.score - ref10.b) > 1, '스무딩 1.0과는 수치가 다르다');
});

/* ── 정밀 시크릿 정규식 ── */
test('secret patterns block real token shapes only; mask-icon, task-list, sk- slugs and company contacts pass', () => {
  const bad = ['sk-' + 'A'.repeat(24), 'key sk-proj-' + 'b1'.repeat(12), 'ghp_' + 'x'.repeat(30), 'github_pat_' + 'a_'.repeat(12), 'AIza' + 'B'.repeat(35), 'AKIA' + 'ABCDEFGHIJKLMNOP',
    '-----BEGIN RSA PRIVATE KEY-----', 'Authorization: Bearer ' + 'abc.def-ghi_'.repeat(3)];
  for (const s of bad) assert.equal(E.hasSecret(s), true, s);
  const ok = ['<link rel="mask-icon" href="x.svg">', 'task-list', 'sk-telecom-brand-guidelines', 'sk-group-headquarters-seoul.jpg', 'sk-' + 'a'.repeat(10),
    '대표 전화 02-1234-5678, hello@synk.example, 사업자번호 123-45-67890', 'class="task-list-item"', 'sk-abcdefghijklmnopqrstuvwxyz-guidelines'];
  for (const s of ok) assert.equal(E.hasSecret(s), false, s);
  assert.equal(E.hasPersistSecret('password=hunter2hunter2'), true);
  assert.equal(E.hasPersistSecret('api_key: 12345678abc'), true);
  assert.equal(E.hasPersistSecret('acme-rebrand'), false);
});

/* ── 스코프 ── */
test('self and client_<id> resolve to physically different folders; reserved ids and bad compartments are VALUE', () => {
  const ud = '/u';
  const self = E.scopeDir(ud, ACCOUNT, E.normalizeScope(SELF));
  const client = E.scopeDir(ud, ACCOUNT, E.normalizeScope({ compartmentId: 'personal', scopeKind: 'client', projectId: 'acme' }));
  assert.equal(self, path.join(ud, 'Office', ACCOUNT, 'pick', 'personal', 'self'));
  assert.equal(client, path.join(ud, 'Office', ACCOUNT, 'pick', 'personal', 'client_acme'));
  assert.notEqual(path.dirname(self) + path.sep + 'self', client);
  for (const projectId of ['default', 'self', 'global', 'Acme', '../x', '', 'a'.repeat(49)]) assert.throws(() => E.normalizeScope({ compartmentId: 'personal', scopeKind: 'client', projectId }), { code: 'VALUE' }, projectId);
  assert.throws(() => E.normalizeScope({ scopeKind: 'self' }), { code: 'VALUE' });
  assert.throws(() => E.normalizeScope({ compartmentId: 'team', scopeKind: 'self' }), { code: 'VALUE' });
  assert.throws(() => E.normalizeScope({ compartmentId: 'personal', scopeKind: 'self', projectId: 'acme' }), { code: 'VALUE' });
  assert.throws(() => E.normalizeScope({ compartmentId: 'personal', scopeKind: 'other' }), { code: 'VALUE' });
});

/* ── 호스트: 저장 ── */
const cand = (id, content, attrs = {}) => ({ id, title: `제목 ${id}`, revealLabel: `GPT 안 ${id}`, kind: 'text', content, attrs });
async function runSession(host, scope, list, policy) {
  const start = await host.startSession({ ...scope, domain: 'copy_tone', candidates: list });
  assert.equal(start.ok, true, JSON.stringify(start));
  let res = start;
  while (res.status === 'running') {
    const { matchId, leftId, rightId } = res.match;
    res = await host.recordVote({ ...scope, sessionId: start.sessionId, matchId, outcome: policy(leftId, rightId), reasonChip: 'clean' });
    assert.equal(res.ok, true, JSON.stringify(res));
  }
  return { start, res };
}

test('host: votes are saved as closed records with hashes and attrs only, never the original text, and a free reason string is refused', async () => {
  const ud = tmp(), a = auth();
  const host = E.createSolioPickHost({ userData: ud, getAuthState: a.get, randomInt: seeded() });
  const secretish = '우리 매장 첫 문장 원문입니다 ChatGPT가 썼어요';
  const { start, res } = await runSession(host, SELF, [cand('x1', secretish, { copyTone: 'warm' }), cand('x2', '두 번째 원문', { copyTone: 'concise' })], byRank(['x2', 'x1']));
  // 블라인드 본문에서 모델 이름이 가려진다(idea-thinking-blind 재사용)
  assert.ok(start.candidates.every(c => !/ChatGPT/.test(c.blind)));
  assert.ok(start.candidates.some(c => c.blind.includes('[모델1]')));
  assert.ok(!('title' in start.candidates[0]) && !('revealLabel' in start.candidates[0]), '블라인드 동안 이름을 보내지 않는다');
  assert.equal(res.status, 'completed');
  assert.equal(res.winnerId, 'x2');
  assert.deepEqual(res.reveal.map(r => [r.id, r.title, r.revealLabel]).sort(), [['x1', '제목 x1', 'GPT 안 x1'], ['x2', '제목 x2', 'GPT 안 x2']]);
  const file = path.join(ud, 'Office', ACCOUNT, 'pick', 'personal', 'self', 'matches.json');
  const raw = fs.readFileSync(file, 'utf8');
  for (const s of ['원문', 'ChatGPT', '제목', 'GPT 안']) assert.ok(!raw.includes(s), s + ' 미저장');
  const saved = JSON.parse(raw).matches;
  assert.equal(saved.length, 1);
  assert.deepEqual(Object.keys(saved[0]).sort(), ['domain', 'id', 'left', 'outcome', 'reasonChip', 'right', 'ts']);
  assert.deepEqual(Object.keys(saved[0].left).sort(), ['attrs', 'candidateHash']);
  assert.match(saved[0].left.candidateHash, /^[a-f0-9]{64}$/);
  assert.equal(saved[0].reasonChip, 'clean');
  if (process.platform !== 'win32') {
    assert.equal((fs.statSync(file).mode & 0o777).toString(8), '600');
  }
  const again = await host.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('y1', '가'), cand('y2', '나')] });
  const bad = await host.recordVote({ ...SELF, sessionId: again.sessionId, matchId: again.match.matchId, outcome: 'left', reasonChip: '그냥 좋음' });
  assert.equal(bad.code, 'VALUE');
  assert.equal((await host.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('z1', '가'), cand('z2', '나', { extra: 'x' })] })).code, 'VALUE', '닫힌 속성만');
});

test('host: matches roll at 500 and self and client scopes never see each other', async () => {
  const ud = tmp(), a = auth();
  const host = E.createSolioPickHost({ userData: ud, getAuthState: a.get, randomInt: seeded(11) });
  const dir = path.join(ud, 'Office', ACCOUNT, 'pick', 'personal', 'self');
  fs.mkdirSync(dir, { recursive: true });
  const h = 'a'.repeat(64);
  const old = Array.from({ length: 500 }, (_, i) => ({ id: 'o' + i, ts: i, domain: 'copy_tone', left: { candidateHash: h, attrs: {} }, right: { candidateHash: h, attrs: {} }, outcome: 'left', reasonChip: null }));
  fs.writeFileSync(path.join(dir, 'matches.json'), JSON.stringify({ v: 1, matches: old }));
  await runSession(host, SELF, [cand('a', '하나'), cand('b', '둘')], () => 'left');
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'matches.json'), 'utf8')).matches;
  assert.equal(saved.length, 500);
  assert.equal(saved[0].id, 'o1', '가장 오래된 한 건이 빠진다');
  const client = { compartmentId: 'personal', scopeKind: 'client', projectId: 'acme' };
  const snapClient = await host.snapshot(client);
  assert.equal(snapClient.matchCount, 0);
  assert.equal(snapClient.motifAvailable, false);
  assert.equal((await host.snapshot(SELF)).matchCount, 500);
  assert.equal((await host.snapshot({ compartmentId: 'company', scopeKind: 'self' })).matchCount, 0, '칸도 나뉜다');
  assert.equal((await host.snapshot({ compartmentId: 'personal', scopeKind: 'client', projectId: 'default' })).code, 'VALUE');
  // 다른 스코프의 세션 번호로는 표를 넣을 수 없다
  const s = await host.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('a', '하나'), cand('b', '둘')] });
  assert.equal((await host.recordVote({ ...client, sessionId: s.sessionId, matchId: s.match.matchId, outcome: 'left' })).code, 'SESSION_NOT_FOUND');
  // 깨진 파일은 덮어쓰지 않는다
  fs.writeFileSync(path.join(dir, 'matches.json'), '{not json');
  assert.equal((await host.snapshot(SELF)).code, 'BROKEN');
  assert.equal(fs.readFileSync(path.join(dir, 'matches.json'), 'utf8'), '{not json');
});

test('host: candidate count, size and secret checks fail closed with the contract codes', async () => {
  const host = E.createSolioPickHost({ userData: tmp(), getAuthState: auth().get });
  const go = candidates => host.startSession({ ...SELF, domain: 'copy_tone', candidates });
  assert.equal((await go([cand('a', '하나')])).code, 'TOO_FEW');
  assert.equal((await go(ids(17).map(i => cand(i, i)))).code, 'TOO_MANY');
  assert.equal((await go([cand('a', 'sk-' + 'Q'.repeat(30)), cand('b', '둘')])).code, 'SECRET_DETECTED');
  assert.equal((await go([cand('a', '<link rel="mask-icon"> task-list sk-telecom-brand-guidelines'), cand('b', '둘')])).ok, true);
  assert.equal((await go([cand('a', 'x'.repeat(200001)), cand('b', '둘')])).code, 'VALUE');
  assert.equal((await host.startSession({ ...SELF, domain: 'poster', candidates: [cand('a', '1'), cand('b', '2')] })).code, 'VALUE');
  assert.equal((await host.snapshot({ ...SELF, member: OTHER })).code, 'VALUE', '모르는 칸은 받지 않는다');
  assert.equal((await host.snapshot({ compartmentId: 'personal', scopeKind: 'client', projectId: 'password=abcdefghij' })).code, 'VALUE');
});

test('atomic write order is mkdir, open wx 0o600, writeFile, sync, close, auth check, renameSync; an account switch before rename leaves the old file byte for byte', async () => {
  const ud = tmp(), a = auth();
  const calls = [];
  let flipOnClose = false;
  const io = {
    ...fs,
    renameSync: (...args) => { calls.push('renameSync'); return fs.renameSync(...args); },
    promises: {
      ...fs.promises,
      mkdir: async (p, o) => { calls.push(['mkdir', o.mode.toString(8)]); return fs.promises.mkdir(p, o); },
      open: async (p, flags, mode) => {
        calls.push(['open', flags, mode.toString(8)]);
        const h = await fs.promises.open(p, flags, mode);
        return { writeFile: async (...x) => { calls.push('writeFile'); return h.writeFile(...x); }, sync: async () => { calls.push('sync'); return h.sync(); },
          close: async () => { calls.push('close'); await h.close(); if (flipOnClose) a.set({ account: { synk_user_id: OTHER } }); } };
      },
    },
  };
  const host = E.createSolioPickHost({ userData: ud, getAuthState: a.get, io, randomInt: seeded() });
  await runSession(host, SELF, [cand('a', '하나'), cand('b', '둘')], () => 'left');
  assert.deepEqual(calls.slice(0, 6), [['mkdir', '700'], ['open', 'wx', '600'], 'writeFile', 'sync', 'close', 'renameSync']);
  const dir = path.join(ud, 'Office', ACCOUNT, 'pick', 'personal', 'self'), file = path.join(dir, 'matches.json');
  const before = fs.readFileSync(file);
  const s = await host.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('c', '셋'), cand('d', '넷')] });
  calls.length = 0;
  flipOnClose = true;
  const res = await host.recordVote({ ...SELF, sessionId: s.sessionId, matchId: s.match.matchId, outcome: 'left' });
  assert.equal(res.code, 'AUTH_CHANGED');
  assert.ok(!calls.includes('renameSync'), 'rename 전에 멈춘다');
  assert.deepEqual(fs.readFileSync(file), before, '기존 파일 1바이트도 그대로');
  assert.deepEqual(fs.readdirSync(dir).filter(n => n.endsWith('.tmp')), [], '임시 파일만 지운다');
  // 계정이 바뀐 뒤에는 앞 계정 비교를 이어 가지 못한다
  host.accountChanged();
  assert.equal((await host.recordVote({ ...SELF, sessionId: s.sessionId, matchId: s.match.matchId, outcome: 'left' })).code, 'SESSION_NOT_FOUND');
  a.set({ signedIn: false });
  assert.equal((await host.snapshot(SELF)).code, 'SIGN_IN_REQUIRED');
});

/* ── 기준표 ── */
const rec = (domain, L, R, outcome) => ({ domain, left: { attrs: L }, right: { attrs: R }, outcome });
test('rubric synthesis: one score wins / appearances over >= 3 appearances, adopt >= 0.70, avoid <= 0.30, both_bad only on common attrs', () => {
  const m = [];
  for (let i = 0; i < 3; i++) m.push(rec('copy_tone', { copyTone: 'concise', charBucket: 'short' }, { copyTone: 'formal', charBucket: 'short' }, 'left'));
  m.push(rec('copy_tone', { copyTone: 'warm', charBucket: 'long' }, { copyTone: 'direct', charBucket: 'long' }, 'both_bad'));
  m.push(rec('copy_tone', { copyTone: 'warm' }, { copyTone: 'direct' }, 'left'));
  const r = E.synthesizeRubric(m, 'copy_tone');
  const keys = side => r[side].map(x => `${x.attrKey}:${x.attrValue}`);
  assert.deepEqual(keys('adopt'), ['copyTone:concise']);
  assert.deepEqual(keys('avoid'), ['copyTone:formal']);
  // short: 승 3 패 3 = 0.5 → 어느 쪽도 아니다. long: bothBad 1(공통 1회)만 → 등장 1이라 빠진다. warm: 승 1(+ both_bad 비공통 0) → 등장 1
  assert.ok(!keys('adopt').includes('charBucket:short') && !keys('avoid').includes('charBucket:short'));
  for (const x of [...r.adopt, ...r.avoid]) assert.ok(x.appearances >= 3);
  const both = new Set([...keys('adopt'), ...keys('avoid')]);
  assert.equal(both.size, r.adopt.length + r.avoid.length, '한 속성이 adopt와 avoid에 동시에 서지 않는다');
  // 공통 속성 both_bad 3번이면 avoid로 선다
  const bb = Array.from({ length: 3 }, () => rec('reply_voice', { copyTone: 'formal', layoutStyle: 'dense' }, { copyTone: 'formal', layoutStyle: 'split' }, 'both_bad'));
  const r2 = E.synthesizeRubric(bb, 'reply_voice');
  assert.deepEqual(r2.avoid.map(x => `${x.attrKey}:${x.attrValue}:${x.bothBad}`), ['copyTone:formal:3']);
  // dismissedKeys는 자동 추천을 막는다
  assert.deepEqual(E.synthesizeRubric(m, 'copy_tone', { dismissedKeys: [E.ruleKey('copy_tone', 'copyTone', 'concise', 'adopt')] }).adopt, []);
  // 분량 편향 표식
  const longs = Array.from({ length: 5 }, () => rec('copy_tone', { charBucket: 'long' }, { charBucket: 'short' }, 'left'));
  assert.equal(E.synthesizeRubric(longs, 'copy_tone').lengthBias, true);
  assert.equal(E.synthesizeRubric(m, 'copy_tone').lengthBias, false);
});

test('rules: apply, pin, delete with dismissedKeys; pinned rules survive the rolling window while unpinned ones leave', async () => {
  const ud = tmp(), host = E.createSolioPickHost({ userData: ud, getAuthState: auth().get, randomInt: seeded(5) });
  const winsConcise = (l, r) => (l.startsWith('k') ? 'left' : 'right');
  for (let i = 0; i < 3; i++) await runSession(host, SELF, [cand('k' + i, '간결 ' + i, { copyTone: 'concise' }), cand('f' + i, '격식 ' + i, { copyTone: 'formal' })], winsConcise);
  const snap = await host.snapshot(SELF);
  assert.deepEqual(snap.suggestions.copy_tone.adopt.map(x => x.key), ['copy_tone|copyTone|concise|adopt']);
  assert.equal((await host.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'warm', polarity: 'adopt' })).code, 'NOT_QUALIFIED');
  let res = await host.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'adopt' });
  assert.equal(res.ok, true);
  res = await host.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'formal', polarity: 'avoid' });
  assert.deepEqual(res.rules.map(r => r.key).sort(), ['copy_tone|copyTone|concise|adopt', 'copy_tone|copyTone|formal|avoid']);
  res = await host.toggleRubricPin({ ...SELF, key: 'copy_tone|copyTone|concise|adopt', pinned: true });
  assert.equal(res.rules.find(r => r.key.endsWith('concise|adopt')).pinned, true);
  // 기록을 지우고 새 비교를 마치면 기준을 넘지 못하는 고정 안 한 규칙만 빠진다
  await host.clearHistory(SELF);
  await runSession(host, SELF, [cand('p', '하나'), cand('q', '둘')], () => 'left');
  res = await host.snapshot(SELF);
  assert.deepEqual(res.rules.map(r => r.key), ['copy_tone|copyTone|concise|adopt']);
  res = await host.deleteRubricRule({ ...SELF, key: 'copy_tone|copyTone|concise|adopt' });
  assert.deepEqual(res.rules, []);
  const rubric = JSON.parse(fs.readFileSync(path.join(ud, 'Office', ACCOUNT, 'pick', 'personal', 'self', 'rubric.json'), 'utf8'));
  assert.deepEqual(rubric.dismissedKeys, ['copy_tone|copyTone|concise|adopt']);
  assert.deepEqual(Object.keys(rubric).sort(), ['dismissedKeys', 'lastMotifWipeEpoch', 'lastMotifWipeSeq', 'motifMeta', 'pendingMotifOps', 'rules', 'v']);
  assert.equal((await host.toggleRubricPin({ ...SELF, key: 'copy_tone|copyTone|concise|adopt', pinned: 'yes' })).code, 'VALUE');
});

test('each polarity keeps at most 8 rules and evicts the oldest unpinned one; all pinned refuses', async () => {
  const ud = tmp(), clock = { t: 1 };
  const host = E.createSolioPickHost({ userData: ud, getAuthState: auth().get, now: () => clock.t++ });
  const dir = path.join(ud, 'Office', ACCOUNT, 'pick', 'personal', 'self');
  fs.mkdirSync(dir, { recursive: true });
  const h = 'b'.repeat(64), m = [];
  // 9개 서로 다른 속성 값이 모두 adopt 기준을 넘게 만든다
  const pairs = [['surfaceTone', 'dark'], ['surfaceTone', 'warm'], ['layoutStyle', 'minimal'], ['layoutStyle', 'split'], ['copyTone', 'concise'], ['copyTone', 'warm'], ['contrastGrade', 'AAA'], ['charBucket', 'short'], ['bulletBucket', 'none']];
  for (const [k, v] of pairs) for (let i = 0; i < 3; i++) m.push({ id: `${k}${v}${i}`, ts: 1, domain: 'design_visual', left: { candidateHash: h, attrs: { [k]: v } }, right: { candidateHash: h, attrs: {} }, outcome: 'left', reasonChip: null });
  fs.writeFileSync(path.join(dir, 'matches.json'), JSON.stringify({ v: 1, matches: m }));
  const apply = ([k, v]) => host.applyRubricRule({ ...SELF, domain: 'design_visual', attrKey: k, attrValue: v, polarity: 'adopt' });
  for (const p of pairs.slice(0, 8)) assert.equal((await apply(p)).ok, true);
  let res = await apply(pairs[8]);
  assert.equal(res.rules.length, 8);
  assert.ok(!res.rules.some(r => r.attrValue === 'dark'), '가장 오래된 규칙이 빠진다');
  for (const r of res.rules) await host.toggleRubricPin({ ...SELF, key: r.key, pinned: true });
  res = await apply(pairs[0]);
  assert.equal(res.code, 'RUBRIC_FULL');
});

test('source masking also covers palette cards and keeps their JSON readable', () => {
  const [p] = E.maskSources([{ id: 'p1', kind: 'palette', content: JSON.stringify({ palette: { primary: '#112233' }, headline: 'Claude가 만든 첫 문장', tagline: '구글 감성' }) }]);
  const v = JSON.parse(p.blind);
  assert.ok(!/Claude|구글/.test(p.blind));
  assert.equal(v.palette.primary, '#112233');
  assert.match(v.headline, /^\[모델1\]/);
});

/* ── GPT r1 회귀 ── */
test('GA8: lengthBias divides by every decided comparison in the domain, including winners without a charBucket', () => {
  const longWin = () => rec('copy_tone', { charBucket: 'long' }, { charBucket: 'short' }, 'left');
  const noBucketWin = () => rec('copy_tone', { copyTone: 'warm' }, { charBucket: 'long' }, 'left');
  // 승패 난 4건 중 긴 분량 승 3건 = 0.75 → 표식 없음(예전에는 3/3으로 잘못 켜졌다)
  assert.equal(E.synthesizeRubric([longWin(), longWin(), longWin(), noBucketWin()], 'copy_tone').lengthBias, false);
  // 5건 중 4건 = 0.80 → 표식
  assert.equal(E.synthesizeRubric([longWin(), longWin(), longWin(), longWin(), noBucketWin()], 'copy_tone').lengthBias, true);
  // both_bad와 다른 도메인은 분모에 들지 않는다. 승패 난 비교가 3건 미만이면 표식 없음
  const bb = rec('copy_tone', { charBucket: 'short' }, { charBucket: 'short' }, 'both_bad');
  assert.equal(E.synthesizeRubric([longWin(), longWin(), longWin(), bb, rec('reply_voice', { copyTone: 'warm' }, {}, 'left')], 'copy_tone').lengthBias, true);
  assert.equal(E.synthesizeRubric([longWin(), longWin(), bb], 'copy_tone').lengthBias, false);
});

function brokenSetup() {
  const ud = tmp(), a = auth();
  const host = E.createSolioPickHost({ userData: ud, getAuthState: a.get, randomInt: seeded() });
  const dir = path.join(ud, 'Office', ACCOUNT, 'pick', 'personal', 'self');
  return { host, dir, rubricFile: path.join(dir, 'rubric.json'), matchesFile: path.join(dir, 'matches.json') };
}
test('GA1: clearHistory with a broken rubric.json returns BROKEN and leaves the history and the running comparison untouched', async () => {
  const { host, dir, rubricFile, matchesFile } = brokenSetup();
  await runSession(host, SELF, [cand('a', '하나'), cand('b', '둘')], () => 'left');
  await host.snapshot(SELF);
  const s = await host.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('c', '셋'), cand('d', '넷')] });
  const matchesBefore = fs.readFileSync(matchesFile);
  fs.writeFileSync(rubricFile, '{broken');
  assert.equal((await host.clearHistory(SELF)).code, 'BROKEN');
  assert.deepEqual(fs.readFileSync(matchesFile), matchesBefore, '기록을 지우지 않았다');
  assert.equal(fs.readFileSync(rubricFile, 'utf8'), '{broken');
  assert.deepEqual(fs.readdirSync(dir).filter(n => n.endsWith('.tmp')), []);
  // 고친 뒤에는 진행 중이던 비교를 그대로 이어 간다
  fs.writeFileSync(rubricFile, JSON.stringify(E.emptyRubric()));
  const vote = await host.recordVote({ ...SELF, sessionId: s.sessionId, matchId: s.match.matchId, outcome: 'left' });
  assert.equal(vote.ok, true, '진행 중인 비교가 남아 있다');
  assert.equal((await host.clearHistory(SELF)).ok, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(matchesFile, 'utf8')).matches, []);
});

test('GA2: a final vote with a broken rubric.json is not saved, the session stays, and the same vote succeeds after repair', async () => {
  const { host, rubricFile, matchesFile } = brokenSetup();
  await runSession(host, SELF, [cand('a', '하나'), cand('b', '둘')], () => 'left');
  await host.snapshot(SELF);
  const good = fs.readFileSync(rubricFile);
  const s = await host.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('c', '셋'), cand('d', '넷')] });
  const matchesBefore = fs.readFileSync(matchesFile);
  fs.writeFileSync(rubricFile, '{"v":2}');
  const bad = await host.recordVote({ ...SELF, sessionId: s.sessionId, matchId: s.match.matchId, outcome: 'right' });
  assert.equal(bad.code, 'BROKEN');
  assert.deepEqual(fs.readFileSync(matchesFile), matchesBefore, '표를 저장하지 않았다');
  fs.writeFileSync(rubricFile, good);
  const ok = await host.recordVote({ ...SELF, sessionId: s.sessionId, matchId: s.match.matchId, outcome: 'right' });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(ok.status, 'completed');
  assert.equal(JSON.parse(fs.readFileSync(matchesFile, 'utf8')).matches.length, 2);
});

test('GA10: attrKey must be a string own key of the whitelist (arrays and inherited names are VALUE)', async () => {
  const ud = tmp(), host = E.createSolioPickHost({ userData: ud, getAuthState: auth().get });
  const dir = path.join(ud, 'Office', ACCOUNT, 'pick', 'personal', 'self');
  fs.mkdirSync(dir, { recursive: true });
  const h = 'e'.repeat(64);
  fs.writeFileSync(path.join(dir, 'matches.json'), JSON.stringify({ v: 1, matches: Array.from({ length: 3 }, (_, i) => ({ id: 'g' + i, ts: i, domain: 'copy_tone', left: { candidateHash: h, attrs: { copyTone: 'concise' } }, right: { candidateHash: h, attrs: {} }, outcome: 'left', reasonChip: null })) }));
  for (const attrKey of [['copyTone'], { toString: () => 'copyTone' }, 'toString', '__proto__', 'constructor']) {
    assert.equal((await host.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey, attrValue: 'concise', polarity: 'adopt' })).code, 'VALUE', String(attrKey));
  }
  assert.equal((await host.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: ['concise'], polarity: 'adopt' })).code, 'VALUE');
  assert.equal((await host.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'adopt' })).ok, true);
  assert.throws(() => E.sanitizeAttrs({ toString: 'x' }), { code: 'VALUE' });
  assert.throws(() => E.sanitizeAttrs(JSON.parse('{"constructor":"x"}')), { code: 'VALUE' });
});

test('GB10: a projectId that fits the scope grammar and also looks like a token (sk- + 24 lowercase) is SECRET_DETECTED in the engine too', async () => {
  const projectId = 'sk-' + 'abcdefghijklmnopqrstuvwx';
  assert.match(projectId, /^[a-z0-9][a-z0-9_-]{0,47}$/);
  assert.throws(() => E.normalizeScope({ compartmentId: 'personal', scopeKind: 'client', projectId }), { code: 'SECRET_DETECTED' });
  const host = E.createSolioPickHost({ userData: tmp(), getAuthState: auth().get });
  assert.equal((await host.snapshot({ compartmentId: 'personal', scopeKind: 'client', projectId })).code, 'SECRET_DETECTED');
});

/* ── GPT r2 지적 회귀 ── */
test('r2 GA5: a rubric.json whose elements are corrupt (rules: [null], bad dismissedKeys or pendingMotifOps) is BROKEN before the vote is saved', async () => {
  const { host, rubricFile, matchesFile } = brokenSetup();
  await runSession(host, SELF, [cand('a', '하나'), cand('b', '둘')], () => 'left');
  await host.snapshot(SELF);
  const good = fs.readFileSync(rubricFile);
  const base = E.emptyRubric();
  const rule = { key: 'copy_tone|copyTone|concise|adopt', domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'adopt', pinned: false, motifLinked: false, motifSynced: false, addedAt: 1 };
  const broken = [
    { ...base, rules: [null] },
    { ...base, rules: [{ ...rule, polarity: 'love' }] },
    { ...base, rules: [{ ...rule, attrValue: 'shouting' }] },
    { ...base, rules: [{ ...rule, key: 'copy_tone|copyTone|warm|adopt' }] },
    { ...base, rules: [[]] },
    { ...base, dismissedKeys: [null] },
    { ...base, dismissedKeys: [42] },
    { ...base, pendingMotifOps: [null] },
    { ...base, pendingMotifOps: [{ opId: 'x', domain: 'nope' }] },
    { ...base, motifMeta: { copy_tone: 'not an object' } },
  ];
  for (const r of broken) {
    const s = await host.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('c', '셋'), cand('d', '넷')] });
    const matchesBefore = fs.readFileSync(matchesFile);
    fs.writeFileSync(rubricFile, JSON.stringify(r));
    const bad = await host.recordVote({ ...SELF, sessionId: s.sessionId, matchId: s.match.matchId, outcome: 'left' });
    assert.equal(bad.code, 'BROKEN', JSON.stringify(r));
    assert.deepEqual(fs.readFileSync(matchesFile), matchesBefore, '표를 저장하지 않았다');
    fs.writeFileSync(rubricFile, good);
    const ok = await host.recordVote({ ...SELF, sessionId: s.sessionId, matchId: s.match.matchId, outcome: 'left' });
    assert.equal(ok.ok, true, '진행 중인 대결이 그대로 남아 고친 뒤 이어 간다');
  }
  // 온전한 원소는 그대로 읽는다
  fs.writeFileSync(rubricFile, JSON.stringify({ ...base, rules: [rule], dismissedKeys: ['copy_tone|copyTone|warm|avoid'], pendingMotifOps: [{ opId: 'ab12', domain: 'copy_tone', guideDomain: 'creative_leisure', slotKey: 'draft_format', expectedKind: 'reconcile', queuedAt: 1 }], motifMeta: { copy_tone: { lastWrittenPickBlockHash: null } } }));
  assert.equal((await host.snapshot(SELF)).ok, true);
});

test('r2 GA4: snapshot re-checks unpinned rules against the rolling window and saves the pruned rubric even when the vote-time prune write failed', async () => {
  const ud = tmp(), a = auth();
  let failRubric = false;
  const io = { ...fs, renameSync: (from, to) => { if (failRubric && to.endsWith('rubric.json')) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return fs.renameSync(from, to); } };
  const host = E.createSolioPickHost({ userData: ud, getAuthState: a.get, randomInt: seeded(), io });
  const dir = path.join(ud, 'Office', ACCOUNT, 'pick', 'personal', 'self');
  fs.mkdirSync(dir, { recursive: true });
  const h = 'e'.repeat(64);
  const mk = (i, outcome) => ({ id: 'q' + i, ts: i, domain: 'copy_tone', left: { candidateHash: h, attrs: { copyTone: 'concise' } }, right: { candidateHash: h, attrs: { copyTone: 'formal' } }, outcome, reasonChip: null });
  fs.writeFileSync(path.join(dir, 'matches.json'), JSON.stringify({ v: 1, matches: Array.from({ length: 3 }, (_, i) => mk(i, 'left')) }));
  assert.equal((await host.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'adopt' })).ok, true);
  assert.equal((await host.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'formal', polarity: 'avoid' })).ok, true);
  await host.toggleRubricPin({ ...SELF, key: 'copy_tone|copyTone|formal|avoid', pinned: true });
  // 기록이 뒤집혀 concise는 더 이상 adopt 자격이 없다. 표 저장 뒤 정리 쓰기가 실패한 상태를 흉내 낸다
  fs.writeFileSync(path.join(dir, 'matches.json'), JSON.stringify({ v: 1, matches: Array.from({ length: 6 }, (_, i) => mk(i, 'right')) }));
  failRubric = true;
  const failed = await host.snapshot(SELF);
  failRubric = false;
  assert.equal(failed.ok, true, '정리 쓰기가 실패해도 조회는 된다');
  const snap = await host.snapshot(SELF);
  assert.deepEqual(snap.rules.map(r => r.key), ['copy_tone|copyTone|formal|avoid'], '고정한 규칙만 남는다');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'rubric.json'), 'utf8')).rules.map(r => r.key), ['copy_tone|copyTone|formal|avoid'], '정리 결과를 저장했다');
});

test('앱의 삭제 차례: 그 칸의 비교만 버리고, 그 전에 시작한 호출은 비교를 되살리지 못한다', async () => {
  const ud = tmp(), a = auth();
  const host = E.createSolioPickHost({ userData: ud, getAuthState: a.get, randomInt: seeded() });
  const open = compartmentId => host.startSession({ compartmentId, scopeKind: 'self', domain: 'copy_tone', candidates: [cand('a', '하나'), cand('b', '둘')] });
  const vote = (compartmentId, s) => host.recordVote({ compartmentId, scopeKind: 'self', sessionId: s.sessionId, matchId: s.match.matchId, outcome: 'left' });
  const mine = await open('personal'), work = await open('company');
  const late = vote('company', work); // 읽는 사이 지운다
  host.wipeVolatile({ member: ACCOUNT, compartment: 'company', product: null });
  host.wipeVolatile({ member: OTHER, compartment: null, product: null });
  host.wipeVolatile({ member: ACCOUNT, compartment: 'personal', product: 'chief' });
  assert.equal((await late).ok, false);
  assert.equal(fs.existsSync(path.join(ud, 'Office', ACCOUNT, 'pick', 'company', 'self', 'matches.json')), false);
  assert.equal((await vote('company', work)).code, 'SESSION_NOT_FOUND');
  assert.equal((await vote('personal', mine)).ok, true, '다른 칸의 비교는 이어진다');
  assert.equal((await open('company')).ok, true, '지운 뒤의 새 비교는 열린다');
});
