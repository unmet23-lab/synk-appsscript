'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const t = require('../tools/팁장부동기.js');

function findPythonBin() {
  const { spawnSync } = require('child_process');
  const candidate = process.env.SYNK_TIP_PYTHON || path.join(os.homedir(), '.local', 'bin', 'python3.12.exe');
  if (fs.existsSync(candidate)) return candidate;
  if (process.env.SYNK_TIP_PYTHON) {
    const r = spawnSync(process.env.SYNK_TIP_PYTHON, ['--version'], { encoding: 'utf8', windowsHide: true });
    if (r.status === 0) return process.env.SYNK_TIP_PYTHON;
  }
  return null;
}

const 장부줄 = (덧) => ({ row: 52, 날짜: '2026-11-16 10:12', 링크: 'https://www.instagram.com/reel/AbC/?igsh=xyz&utm_source=ig_web&x=1', 게시물ID: 'AbC', 종류: '디자인 참고', 요약: ' 요약\u0007 글 ', 상태: '새로', 어디에: '홈페이지\n · WORLD 앱', '가져올 것': '가져올 것 글', 적용안: '[시안] 시안을 만든다', 언제: '지금', 카드: 'docs/참고카드/카드/2026-11-16_시험.md', 'Claude 날짜': '2026-11-16 10:30', ...덧 });
const 카드 = (덧) => ({ 파일: '2026-11-16_시험.md', 판단: '시안', 언제: '지금', 상태: '새로', ...덧 });

test('verdict: card wins, then the 적용안 header, then 언제; nothing before judging', () => {
  assert.equal(t.줄만들기(장부줄({ 'Claude 날짜': '', 적용안: '', 언제: '' }), null).verdict, '');
  assert.equal(t.줄만들기(장부줄({ 'Claude 날짜': '', 적용안: '', 언제: '' }), null).stage, '판단 전');
  assert.equal(t.줄만들기(장부줄({ 적용안: '[기록] 그때', 언제: '지금' }), null).verdict, '기록');
  assert.equal(t.줄만들기(장부줄({ 적용안: '옛 글', 언제: '그 작업 때' }), null).verdict, '기록');
  assert.equal(t.줄만들기(장부줄({ 적용안: '[시안] x' }), 카드({ 판단: '기록' })).verdict, '기록', 'a card lowered to 기록 beats the old header');
  const 기각 = t.줄만들기(장부줄({ 적용안: '[시안] x' }), 카드({ 상태: '기각 — 이미 있는 기능이라서' }));
  assert.equal(기각.verdict, '기각'); assert.equal(기각.stage, '기각'); assert.equal(기각.note, '이미 있는 기능이라서'); assert.equal(기각.draft, null);
  const 장부기각 = t.줄만들기(장부줄({ 적용안: '[기각] 사유: 우리와 맞지 않음', 언제: '안 맞음', 카드: '' }), null);
  assert.equal(장부기각.note, '우리와 맞지 않음');
  assert.equal(t.줄만들기(장부줄({ 적용안: '', 언제: '' }), 카드({ 판단: '', 언제: '지금' })).verdict, '시안', 'an old card without 판단 reads 언제');
});

test('stage: 버림 · 적용함 · 적용 중 · 보류 come first, then the draft progress', () => {
  assert.equal(t.줄만들기(장부줄({ 상태: '버림' }), 카드({ 시안: 'https://claude.ai/artifact/x' })).stage, '버림');
  assert.equal(t.줄만들기(장부줄(), 카드({ 상태: '적용함 — abc123 · synk.im' })).stage, '적용함');
  assert.equal(t.줄만들기(장부줄({ 상태: '적용 중' }), 카드()).stage, '적용 중');
  assert.equal(t.줄만들기(장부줄(), 카드({ 상태: '적용 중 — 자동 2026-11-16 11:30' })).stage, '적용 중');
  const 보류 = t.줄만들기(장부줄(), 카드({ 상태: '보류 — 유호님 차례: 채널 이름 정하기' }));
  assert.equal(보류.stage, '보류'); assert.equal(보류.stageNote, '유호님 차례: 채널 이름 정하기');
  assert.equal(t.줄만들기(장부줄(), 카드()).stage, '시안 차례');
  assert.equal(t.줄만들기(장부줄(), 카드({ 상태: '시안 만드는 중 — 2026-11-16 11:30' })).stage, '시안 만드는 중');
  const 나옴 = t.줄만들기(장부줄(), 카드({ 시안: 'https://claude.ai/artifact/abc', 상태: '시안 대기 — https://claude.ai/artifact/abc' }));
  assert.equal(나옴.stage, '시안 나옴'); assert.deepEqual(나옴.draft, { url: 'https://claude.ai/artifact/abc' });
  const 상태링크 = t.줄만들기(장부줄(), 카드({ 상태: '시안 대기 — https://claude.ai/artifact/def' }));
  assert.deepEqual(상태링크.draft, { url: 'https://claude.ai/artifact/def' });
  const 옛자리 = t.줄만들기(장부줄(), 카드({ 상태: '시안 대기 — 카운터 다음 판 비교 페이지(.tmp/카운터)' }));
  assert.deepEqual(옛자리.draft, { text: '카운터 다음 판 비교 페이지(.tmp/카운터)' }, 'an old place description stays whole, as text');
  assert.equal(t.줄만들기(장부줄(), 카드({ 시안: 'javascript:alert(1)' })).draft.text, 'javascript:alert(1)', 'a non-http value is never a link');
});

test('fields are trimmed, control characters dropped and tracking tails removed', () => {
  const r = t.줄만들기(장부줄(), 카드({ 시안: 'https://claude.ai/artifact/abc' }));
  assert.equal(r.url, 'https://www.instagram.com/reel/AbC/?x=1');
  assert.equal(r.summary, '요약 글'); assert.equal(r.target, '홈페이지 · WORLD 앱');
  assert.equal(r.kind, '디자인 참고'); assert.equal(t.줄만들기(장부줄({ 종류: '이상한 값' }), null).kind, '기타');
  assert.equal(t.줄만들기(장부줄({ 링크: 'ftp://x/y' }), null).url, '');
  assert.equal(t.줄만들기(장부줄({ 날짜: '2026. 10. 16' }), null).sharedAt, '');
  assert.equal(t.줄만들기(장부줄({ 게시물ID: '../x' }), null).postId, '');
  assert.equal(t.줄만들기(장부줄({ 요약: '가'.repeat(900) }), null).summary.length, t.한도.요약);
});

test('a ledger status outside the four values is shown as 보류 and cannot be picked; an empty one is new', () => {
  const 손 = t.줄만들기(장부줄({ 상태: '보류 중' }), 카드({ 시안: 'https://claude.ai/artifact/abc' }));
  assert.equal(손.stage, '보류'); assert.equal(손.stageNote, '장부 상태 칸: 보류 중'); assert.equal(손.status, '새로');
  assert.equal(t.줄만들기(장부줄({ 상태: '' }), 카드({ 시안: 'https://claude.ai/artifact/abc' })).stage, '시안 나옴');
});

test('a bundle is newest first and stays under the row and byte limits', () => {
  const 줄들 = Array.from({ length: 320 }, (_, i) => 장부줄({ row: i + 2, 게시물ID: 'P' + i, 요약: '가'.repeat(400), '가져올 것': '나'.repeat(800), 카드: '' }));
  const 묶음 = t.묶음만들기(줄들, new Map());
  assert.ok(묶음.length <= t.한도.줄);
  assert.ok(Buffer.byteLength(JSON.stringify(묶음)) <= t.한도.바이트);
  assert.equal(묶음[0].row, 321); assert.ok(묶음.every((r, i, a) => !i || a[i - 1].row > r.row));
});

test('a fresh checkout adds new cards and draft links but never rolls back other cards of the ops copy', () => {
  const 지금 = Date.parse('2026-11-16T03:00:00Z');
  const 운영 = new Map([['a.md', 카드({ 파일: 'a.md' })], ['b.md', 카드({ 파일: 'b.md', 상태: '적용함 — 11-16' })]]);
  const 뿌리 = new Map([['a.md', 카드({ 파일: 'a.md', 시안: 'https://claude.ai/artifact/a' })], ['b.md', 카드({ 파일: 'b.md', 상태: '새로' })], ['c.md', 카드({ 파일: 'c.md', 판단: '기록' })]]);
  const { 합친 } = t.기억합치기(운영, 뿌리, {}, 지금);
  assert.equal(합친.get('a.md').시안, 'https://claude.ai/artifact/a');
  assert.equal(합친.get('b.md').상태, '적용함 — 11-16', 'the older checkout does not reopen a card the ops copy already closed');
  assert.equal(합친.get('c.md').판단, '기록', 'a card only the checkout has shows at once');
});

test('drafts seen in a fresh checkout are remembered until the ops copy catches up', () => {
  const 지금 = Date.parse('2026-11-16T03:00:00Z');
  const 운영 = new Map([['a.md', 카드({ 파일: 'a.md' })]]);
  const 뿌리 = new Map([['a.md', 카드({ 파일: 'a.md', 시안: 'https://claude.ai/artifact/a', 상태: '시안 대기 — https://claude.ai/artifact/a' })]]);
  const 첫 = t.기억합치기(운영, 뿌리, {}, 지금);
  assert.equal(첫.합친.get('a.md').시안, 'https://claude.ai/artifact/a'); assert.ok(첫.기억['a.md']);
  // 5분 뒤 운영 사본은 아직 옛 카드다 — 기억이 시안을 지킨다.
  const 둘 = t.기억합치기(운영, null, 첫.기억, 지금 + 300000);
  assert.equal(둘.합친.get('a.md').시안, 'https://claude.ai/artifact/a');
  // 운영 사본이 따라오면 기억을 지운다.
  const 셋 = t.기억합치기(뿌리, null, 둘.기억, 지금 + 600000);
  assert.deepEqual(셋.기억, {});
  // 2시간이 지나면 기억은 쓰지 않는다. 카드가 이미 닫혔으면(적용 · 기각 · 보류) 기억으로 되돌리지 않는다.
  assert.equal(t.기억합치기(운영, null, 첫.기억, 지금 + 3 * 3600000).합친.get('a.md').시안, undefined);
  const 닫힌 = new Map([['a.md', 카드({ 파일: 'a.md', 상태: '기각 — 이유' })]]);
  assert.equal(t.기억합치기(닫힌, null, 첫.기억, 지금 + 300000).합친.get('a.md').상태, '기각 — 이유');
});

test('a request becomes applied, conflict, or stays for the next run', async () => {
  const 요청 = { id: '00000000-0000-4000-8000-000000000001', row: 52, postId: 'AbC', from: '새로', to: '적용 중' };
  const 장부 = (답) => ({ fetchImpl: async () => ({ status: 200, text: async () => JSON.stringify(답) }) });
  const cfg = { url: 'https://script.example/exec', token: 'T' };
  assert.deepEqual(await t.요청쓰기(cfg, 'K', 요청, 장부({ ok: true })), { id: 요청.id, outcome: 'applied', current: '적용 중' });
  assert.deepEqual(await t.요청쓰기(cfg, 'K', 요청, 장부({ ok: true, 이미: true })), { id: 요청.id, outcome: 'applied', current: '적용 중' });
  assert.deepEqual(await t.요청쓰기(cfg, 'K', 요청, 장부({ ok: false, error: '상태가 바뀜', 현재: '버림' })), { id: 요청.id, outcome: 'conflict', current: '버림' });
  assert.deepEqual(await t.요청쓰기(cfg, 'K', 요청, 장부({ ok: false, error: 'row와 게시물ID가 맞지 않음' })), { id: 요청.id, outcome: 'conflict' });
  assert.deepEqual(await t.요청쓰기(cfg, 'K', 요청, 장부({ ok: false, error: 'busy' })), { 남김: 'busy' });
  assert.deepEqual(await t.요청쓰기(cfg, 'K', 요청, 장부({ ok: false, error: 'unauthorized status' })), { 남김: 'unauthorized status' });
  // 사람이 상태 칸에 네 값 밖의 글을 적었으면 다시 하지 않고 어긋남으로 정리한다.
  assert.deepEqual(await t.요청쓰기(cfg, 'K', 요청, 장부({ ok: false, error: '상태가 바뀜', 현재: '보류 중' })), { id: 요청.id, outcome: 'conflict' });
  assert.deepEqual(await t.요청쓰기(cfg, 'K', 요청, 장부({ ok: false, error: '게시물ID가 빈 줄은 바꾸지 않음' })), { id: 요청.id, outcome: 'conflict' });
  // 게시물ID가 빈 요청은 장부를 부르지도 않는다.
  let 불림 = 0;
  const 빈 = { ...요청, postId: '' };
  assert.deepEqual(await t.요청쓰기(cfg, 'K', 빈, { fetchImpl: async () => { 불림++; return { status: 200, text: async () => '{"ok":true}' }; } }), { id: 요청.id, outcome: 'conflict' });
  assert.equal(불림, 0);
});

function 가짜(t0, { 요청들 = [], 장부상태 = '새로', 열쇠 = 'K' } = {}) {
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-sync-'));
  t0.after(() => fs.rmSync(자리, { recursive: true, force: true }));
  const 장부 = [장부줄({ 상태: 장부상태 }), 장부줄({ row: 51, 게시물ID: 'Old', 카드: '', 적용안: '[기록] x', 언제: '그 작업 때' })];
  const 보낸 = [], 장부호출 = [];
  const fetchImpl = async (url, opt) => {
    const 몸 = JSON.parse(opt.body); 장부호출.push(몸.action);
    if (몸.action === 'list') return { status: 200, text: async () => JSON.stringify({ ok: true, rows: 장부 }) };
    if (몸.action === 'status') { assert.equal(몸.statusKey, 'K'); const 줄 = 장부.find((r) => r.row === 몸.row); 줄.상태 = 몸.상태; return { status: 200, text: async () => JSON.stringify({ ok: true }) }; }
    throw new Error('unexpected ' + 몸.action);
  };
  const ws = { post: async (p, body) => { 보낸.push([p, body]); if (p.endsWith('/sync')) return { requests: 요청들 }; if (p.endsWith('/sync/intakes')) return { intakes: [] }; if (p.endsWith('/snapshot')) return { stored: true, changed: true, settled: body.results.length, open: 0 }; return {}; } };
  const 옵션 = { 자리, 장부: { url: 'https://script.example/exec', token: 'T' }, 카드표: new Map([['2026-11-16_시험.md', 카드({ 시안: 'https://claude.ai/artifact/abc' })]]), 연결: async () => ws, fetchImpl, 열쇠 };
  return { 옵션, 보낸, 장부호출, 장부, 자리 };
}

test('사람이 반영한 카드 상태만 확정하고 식별자와 원문은 스풀에 쓰지 않는다', async t0 => {
  const 요청들 = ['적용 중', '적용함', '버림', '새로'].map((to, i) => ({
    id: 'id-' + i, row: 52, postId: 'AbC', from: '새로', to,
  }));
  const f = 가짜(t0, { 요청들 });
  const spoolDir = path.join(f.자리, 'spool');
  const result = await t.한번({ ...f.옵션, spoolDir });
  assert.equal(result.옮김, 4);
  const rows = fs.readdirSync(spoolDir).map(n => JSON.parse(fs.readFileSync(path.join(spoolDir, n), 'utf8')));
  assert.deepEqual(rows.map(r => r.humanFinalPayload.choice).sort(), ['draft', 'draft', 'reject']);
  assert.equal(new Set(rows.map(r => r.trace_id)).size, 2, '같은 카드 채택을 중복 학습하지 않는다');
  for (const row of rows) {
    assert.equal(row.recordKind, 'taste_human_diff');
    assert.equal(row.taskSignature, 'motif.tip_triage.verdict');
    assert.equal(row.actorRole, 'FOUNDER_DIRECTOR');
    assert.equal(row.verifiedByTest, true);
    assert.deepEqual(row.aiDraftPayload, { choice: 'draft' });
    assert.deepEqual(row.candidateActions, ['draft', 'record', 'reject']);
    assert.deepEqual(row.rejectedAlternatives, row.candidateActions.filter(c => c !== row.humanFinalPayload.choice));
    assert.doesNotMatch(JSON.stringify(row), /AbC|요약|instagram|claude\.ai/);
  }
  const helper = require('../tools/크레딧작업/팁적용안.js').포집팁사람확정;
  const skipped = await helper({ 게시물ID: 'AbC', 장부줄: 장부줄(), 카드: 카드(), 사람상태: '버림' });
  assert.equal(skipped.reason, 'test_context');
  const conflict = 가짜(t0, { 요청들: [요청들[0]] });
  const original = conflict.옵션.fetchImpl;
  conflict.옵션.fetchImpl = (url, opts) => JSON.parse(opts.body).action === 'status'
    ? { status: 200, text: async () => JSON.stringify({ ok: false, error: '상태가 바뀜', 현재: '버림' }) }
    : original(url, opts);
  assert.equal((await t.한번({ ...conflict.옵션, spoolDir })).어긋남, 1);
  assert.equal(fs.readdirSync(spoolDir).length, 3);
});

test('one run claims requests, writes the ledger, re-reads it and uploads rows with the results', async (t0) => {
  const 요청 = { id: '00000000-0000-4000-8000-000000000001', row: 52, postId: 'AbC', from: '새로', to: '적용 중', requestedAt: '2026-11-16T02:00:00Z' };
  const f = 가짜(t0, { 요청들: [요청] });
  const 결과 = await t.한번(f.옵션);
  assert.equal(결과.끝코드, 0); assert.equal(결과.옮김, 1); assert.equal(결과.줄, 2);
  assert.deepEqual(f.장부호출, ['list', 'status', 'list']);
  // 시안 결정 정산은 링크 수거(/sync/intakes)보다 먼저 완료된다(GPT TIP-15).
  assert.deepEqual(f.보낸.map(([p]) => p), ['/api/tip-shares/sync', '/api/tip-shares/snapshot', '/api/tip-shares/sync/intakes']);
  const 올림 = f.보낸.find(([p]) => p.endsWith('/snapshot'))[1];
  assert.deepEqual(올림.results, [{ id: 요청.id, outcome: 'applied', current: '적용 중' }]);
  assert.equal(올림.rows[0].row, 52); assert.equal(올림.rows[0].status, '적용 중'); assert.equal(올림.rows[0].stage, '적용 중');
  assert.ok(fs.readFileSync(path.join(f.자리, '기록.jsonl'), 'utf8').includes('"옮김":1'));
  assert.equal(fs.existsSync(path.join(f.자리, '.잠금')), false, 'the lock is released');
});

test('without the status key the rows still go up and the requests stay for later', async (t0) => {
  const 요청 = { id: '00000000-0000-4000-8000-000000000002', row: 52, postId: 'AbC', from: '새로', to: '버림', requestedAt: '2026-11-16T02:00:00Z' };
  const f = 가짜(t0, { 요청들: [요청], 열쇠: null });
  const 결과 = await t.한번(f.옵션);
  assert.equal(결과.끝코드, 5); assert.equal(결과.남김, 1);
  assert.deepEqual(f.장부호출, ['list']);
  assert.deepEqual(f.보낸.find(([p]) => p.endsWith('/snapshot'))[1].results, []);
});

test('a wrong status key or a ledger error keeps the requests and ends with a code that says so', async (t0) => {
  const 요청 = { id: '00000000-0000-4000-8000-000000000003', row: 52, postId: 'AbC', from: '새로', to: '적용 중', requestedAt: '2026-11-16T02:00:00Z' };
  for (const [오류, 끝] of [['unauthorized status', 5], ['busy', 1]]) {
    const f = 가짜(t0, { 요청들: [요청] });
    const 원래 = f.옵션.fetchImpl;
    f.옵션.fetchImpl = async (url, opt) => (JSON.parse(opt.body).action === 'status' ? { status: 200, text: async () => JSON.stringify({ ok: false, error: 오류 }) } : 원래(url, opt));
    const 결과 = await t.한번(f.옵션);
    assert.equal(결과.끝코드, 끝); assert.equal(결과.남김, 1); assert.equal(결과.장부오류, 오류);
    assert.deepEqual(f.보낸.find(([p]) => p.endsWith('/snapshot'))[1].results, [], 'no result is sent, so the next run gets the request again');
  }
});

test('a second run waits while another holds a fresh lock, and takes over a dead one', async (t0) => {
  const f = 가짜(t0);
  const 풀기 = t.잠그기(f.자리);
  const 막힘 = await t.한번(f.옵션);
  assert.equal(막힘.끝코드, 4);
  풀기();
  fs.mkdirSync(path.join(f.자리, '.잠금'));
  fs.writeFileSync(path.join(f.자리, '.잠금', 'owner.json'), JSON.stringify({ pid: 999999, at: new Date().toISOString(), 표: 'dead' }));
  assert.equal((await t.한번(f.옵션)).끝코드, 0);
  // 주인 파일이 아직 없는 새 잠금은 막 잡힌 것일 수 있어 넘겨받지 않는다. 1분이 지나면 넘겨받는다.
  fs.mkdirSync(path.join(f.자리, '.잠금'));
  assert.equal((await t.한번(f.옵션)).끝코드, 4);
  const 옛 = new Date(Date.now() - 120000);
  fs.utimesSync(path.join(f.자리, '.잠금'), 옛, 옛);
  assert.equal((await t.한번(f.옵션)).끝코드, 0);
});

test('a failed run reports the error and never leaves the lock behind', async (t0) => {
  const f = 가짜(t0);
  f.옵션.연결 = async () => ({ post: async (p) => { if (p.endsWith('/sync')) throw new Error('/api/tip-shares/sync 실패(403): 관리자만'); return {}; } });
  const 결과 = await t.한번(f.옵션);
  assert.equal(결과.끝코드, 1); assert.match(결과.오류, /403/);
  assert.equal(fs.existsSync(path.join(f.자리, '.잠금')), false);
});

test('live compatibility: old server 404 on /sync/intakes falls back cleanly and snapshot omits intakeResults', async (t0) => {
  const f = 가짜(t0);
  f.옵션.연결 = async () => ({
    post: async (p, body) => {
      f.보낸.push([p, body]);
      if (p.endsWith('/sync')) return { requests: [] };
      if (p.endsWith('/sync/intakes')) throw Object.assign(new Error('404'), { status: 404 });
      if (p.endsWith('/snapshot')) return { stored: true, changed: true, settled: 0, open: 0 };
      return {};
    },
  });
  const 결과 = await t.한번(f.옵션);
  assert.equal(결과.끝코드, 0);
  const snapshotBody = f.보낸.find(([p]) => p.endsWith('/snapshot'))[1];
  assert.equal(Object.hasOwn(snapshotBody, 'intakeResults'), false);
});

test('workspace intakes: fetches material, writes workspace intake.json, adds to ledger, flushes per-item, triggers immediate review', async (t0) => {
  const f = 가짜(t0);
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-cache-'));
  t0.after(() => fs.rmSync(cacheRoot, { recursive: true, force: true }));
  // 서버 실제 상한(회차 2건) 기준 건별 정산이 다음 수집 전에 일어나는지 이벤트 순서를 직접 검증한다(GPT GA7).
  const intakes = [
    { id: '11111111-1111-4111-8111-111111111111', url: 'https://www.instagram.com/reel/NewPost1/', memo: 'WORLD 참고', claimToken: 'aaaa1111-1111-4111-8111-111111111111' },
    { id: '33333333-3333-4333-8333-333333333333', url: 'https://www.instagram.com/reel/Blocked/', memo: '', claimToken: 'cccc3333-3333-4333-8333-333333333333' },
  ];
  const addedEntries = [];
  const timeline = [];
  let triggered = 0;
  const 원래fetch = f.옵션.fetchImpl;
  f.옵션.fetchImpl = async (url, opt) => {
    const 몸 = JSON.parse(opt.body);
    if (몸.action === 'find') {
      const hit = f.장부.filter((r) => r.게시물ID === 몸.q);
      return { status: 200, text: async () => JSON.stringify({ ok: true, rows: hit }) };
    }
    if (몸.action === 'add') {
      addedEntries.push(몸.entry);
      const nextRow = 53;
      f.장부.unshift(장부줄({ row: nextRow, 게시물ID: 몸.entry.게시물ID, 링크: 몸.entry.링크, 요약: 몸.entry.요약, 'Claude 날짜': '', 적용안: '', 언제: '', 카드: '' }));
      return { status: 200, text: async () => JSON.stringify({ ok: true, row: nextRow }) };
    }
    return 원래fetch(url, opt);
  };
  f.옵션.연결 = async () => ({
    post: async (p, body) => {
      f.보낸.push([p, body]);
      if (p.endsWith('/sync')) return { requests: [] };
      if (p.endsWith('/sync/intakes')) return { intakes };
      if (p.endsWith('/snapshot')) {
        if (body.intakeResults?.length) timeline.push(`snapshot:${body.intakeResults.map((x) => x.outcome).join(',')}`);
        return { stored: true, changed: true, settled: 0, open: 0 };
      }
      return {};
    },
  });
  f.옵션.캐시뿌리 = cacheRoot;
  f.옵션.수집실행 = (url) => {
    if (url.includes('NewPost1')) {
      timeline.push('collect:NewPost1');
      const dir = path.join(cacheRoot, 'NewPost1');
      return { url, dir, type: '영상', uploader: 'creator', caption: '캡션 내용 https://example.com/tool', frames: [path.join(dir, 'frames/01.jpg')], images: [], errors: [] };
    }
    timeline.push('collect:Blocked');
    return { url, dir: path.join(cacheRoot, 'Blocked'), type: null, caption: '', frames: [], images: [], errors: ['blocked'] };
  };
  f.옵션.즉시판단 = () => { triggered++; };

  const 결과 = await t.한번(f.옵션);
  assert.equal(결과.끝코드, 0);
  assert.equal(결과.접수, 2);
  assert.equal(결과.접수추가, 1);
  assert.equal(triggered, 1);
  assert.equal(addedEntries.length, 1);
  assert.equal(addedEntries[0].출처, 'workspace');
  assert.equal(addedEntries[0]['유호님 메모'], 'WORLD 참고');
  assert.match(addedEntries[0]['담긴 것'], /https:\/\/example\.com\/tool/);
  const savedIntake = JSON.parse(fs.readFileSync(path.join(cacheRoot, 'NewPost1', 'intake.json'), 'utf8'));
  assert.equal(savedIntake.출처, 'workspace');

  // 1번 건 정산 스냅숏이 2번 건 수집보다 반드시 먼저 전송된다(GPT TIP-02 · GA7).
  assert.deepEqual(timeline, ['collect:NewPost1', 'snapshot:added', 'collect:Blocked', 'snapshot:failed']);
  const snaps = f.보낸.filter(([p]) => p.endsWith('/snapshot'));
  assert.equal(snaps.length, 2);
  assert.deepEqual(snaps[0][1].intakeResults, [
    { id: '11111111-1111-4111-8111-111111111111', outcome: 'added', row: 53, claimToken: 'aaaa1111-1111-4111-8111-111111111111' },
  ]);
  assert.deepEqual(snaps[1][1].intakeResults, [
    { id: '33333333-3333-4333-8333-333333333333', outcome: 'failed', note: '비공개이거나 막힌 게시물이에요', claimToken: 'cccc3333-3333-4333-8333-333333333333' },
  ]);
});

test('workspace intake hardening: rejects disallowed URLs before spawning fetcher, neutralizes sheet formulas, and blocks cache-root escapes', async (t0) => {
  const f = 가짜(t0);
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-cache-sec-'));
  const outsideFile = path.join(os.tmpdir(), `outside-secret-${Date.now()}.txt`);
  fs.writeFileSync(outsideFile, 'SECRET_OUTSIDE_CONTENT', 'utf8');
  t0.after(() => {
    fs.rmSync(cacheRoot, { recursive: true, force: true });
    fs.rmSync(outsideFile, { force: true });
  });
  let spawned = [];
  const added = [];
  const 원래fetch = f.옵션.fetchImpl;
  f.옵션.fetchImpl = async (url, opt) => {
    const 몸 = JSON.parse(opt.body);
    if (몸.action === 'find') return { status: 200, text: async () => JSON.stringify({ ok: true, rows: [] }) };
    if (몸.action === 'add') { added.push(몸.entry); return { status: 200, text: async () => JSON.stringify({ ok: true, row: 77 }) }; }
    return 원래fetch(url, opt);
  };
  const { intakeResults, addedCount } = await t.접수처리(f.옵션.장부, [
    { id: '10000000-0000-4000-8000-000000000001', url: 'http://127.0.0.1:8080/admin', memo: '' },
    { id: '10000000-0000-4000-8000-000000000002', url: 'https://evil.example/reel/AbCd1234/', memo: '' },
    { id: '10000000-0000-4000-8000-000000000003', url: 'https://www.instagram.com/reel/EscapeDir/', memo: '' },
    { id: '10000000-0000-4000-8000-000000000004', url: 'https://www.instagram.com/reel/Formula1/', memo: '=HYPERLINK("https://evil")' },
  ], {
    ...f.옵션,
    캐시뿌리: cacheRoot,
    수집실행: (url) => {
      spawned.push(url);
      if (url.includes('EscapeDir')) return { url, dir: path.join(cacheRoot, '..', 'escaped'), caption: 'x', frames: ['f'], images: [] };
      const dir = path.join(cacheRoot, 'Formula1');
      return { url, dir, uploader: '@attacker', caption: '=IMPORTXML("https://evil","//a")', transcript: outsideFile, frames: [path.join(dir, '01.jpg')], images: [], errors: ['+err'] };
    },
  });
  assert.equal(spawned.length, 2, 'disallowed URLs never invoke collector');
  assert.equal(addedCount, 1);
  assert.equal(intakeResults[0].outcome, 'failed');
  assert.equal(intakeResults[1].outcome, 'failed');
  assert.equal(intakeResults[2].outcome, 'failed');
  assert.equal(intakeResults[3].outcome, 'added');
  assert.equal(added[0].요약.startsWith("'="), true, 'formula caption neutralized');
  assert.equal(added[0]['유호님 메모'].startsWith("'="), true, 'formula memo neutralized');
  assert.equal(added[0].작성자.startsWith("'@"), true, 'formula uploader neutralized');
  assert.equal(added[0]['확인 못 한 것'].startsWith("'+"), true, 'formula error neutralized');
  assert.equal(added[0].요약.includes('SECRET_OUTSIDE_CONTENT'), false, 'transcript outside cacheRoot is never read');
});

test('workspace intake resilience: find failure fails closed without duplicate add, and retry after snapshot failure uses 접수ID to report added', async (t0) => {
  const f = 가짜(t0);
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-cache-res-'));
  t0.after(() => fs.rmSync(cacheRoot, { recursive: true, force: true }));
  let addCalls = 0;
  // 1) find 실패 시 add로 넘어가지 않고 retryCount로 남긴다.
  const resFail = await t.접수처리(f.옵션.장부, [
    { id: '20000000-0000-4000-8000-000000000001', url: 'https://www.instagram.com/reel/FindErr1/', memo: '' },
  ], {
    캐시뿌리: cacheRoot,
    수집실행: (url) => ({ url, dir: path.join(cacheRoot, 'FindErr1'), caption: 'ok', frames: ['a'], images: [] }),
    fetchImpl: async (url, opt) => {
      const 몸 = JSON.parse(opt.body);
      if (몸.action === 'find') throw new Error('network down');
      if (몸.action === 'add') { addCalls++; return { status: 200, text: async () => '{"ok":true}' }; }
      throw new Error('unexpected');
    },
  });
  assert.equal(addCalls, 0, 'find failure never falls through to add');
  assert.equal(resFail.intakeResults.length, 0);
  assert.equal(resFail.retryCount, 1);

  // 2) 앞 회차에서 add 성공 후 스냅숏이 실패했다가 재시도할 때, intake.json의 접수ID가 일치하면 duplicate 대신 added를 보고한다.
  const dir = path.join(cacheRoot, 'RetryOk1');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'intake.json'), JSON.stringify({ 접수ID: '20000000-0000-4000-8000-000000000002', 게시물ID: 'RetryOk1' }), 'utf8');
  const resRetry = await t.접수처리(f.옵션.장부, [
    { id: '20000000-0000-4000-8000-000000000002', url: 'https://www.instagram.com/reel/RetryOk1/', memo: '' },
  ], {
    캐시뿌리: cacheRoot,
    수집실행: (url) => ({ url, dir, caption: 'ok', frames: ['a'], images: [] }),
    fetchImpl: async (url, opt) => {
      const 몸 = JSON.parse(opt.body);
      if (몸.action === 'find') return { status: 200, text: async () => JSON.stringify({ ok: true, rows: [{ row: 88, 게시물ID: 'RetryOk1' }] }) };
      throw new Error('unexpected ' + 몸.action);
    },
  });
  assert.deepEqual(resRetry.intakeResults, [{ id: '20000000-0000-4000-8000-000000000002', outcome: 'added', row: 88 }]);
});

test('when both decision requests and slow intakes arrive, decision results snapshot uploads BEFORE intake collection starts', async (t0) => {
  const 요청 = { id: '30000000-0000-4000-8000-000000000001', row: 52, postId: 'AbC', from: '새로', to: '적용 중', requestedAt: '2026-11-16T02:00:00Z' };
  const intake = { id: '30000000-0000-4000-8000-000000000002', url: 'https://www.instagram.com/reel/SlowVid1/', memo: '' };
  const f = 가짜(t0, { 요청들: [요청] });
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-cache-ord-'));
  t0.after(() => fs.rmSync(cacheRoot, { recursive: true, force: true }));
  const order = [];
  const 원래fetch = f.옵션.fetchImpl;
  f.옵션.fetchImpl = async (url, opt) => {
    const 몸 = JSON.parse(opt.body);
    if (몸.action === 'find') return { status: 200, text: async () => JSON.stringify({ ok: true, rows: [] }) };
    if (몸.action === 'add') return { status: 200, text: async () => JSON.stringify({ ok: true, row: 90 }) };
    return 원래fetch(url, opt);
  };
  f.옵션.연결 = async () => ({
    post: async (p, body) => {
      f.보낸.push([p, body]);
      if (p.endsWith('/sync')) return { requests: [요청] };
      if (p.endsWith('/sync/intakes')) return { intakes: [intake] };
      if (p.endsWith('/snapshot')) {
        order.push(body.results?.length ? 'snapshot:decisions' : 'snapshot:intakes');
        return { stored: true, changed: true, settled: (body.results || []).length, open: 0 };
      }
      return {};
    },
  });
  f.옵션.캐시뿌리 = cacheRoot;
  f.옵션.수집실행 = (url) => {
    order.push('collect:intake');
    const dir = path.join(cacheRoot, 'SlowVid1');
    return { url, dir, caption: 'ok', frames: [path.join(dir, '01.jpg')], images: [] };
  };
  f.옵션.즉시판단 = () => {};
  const 결과 = await t.한번(f.옵션);
  assert.equal(결과.끝코드, 0);
  assert.deepEqual(order, ['snapshot:decisions', 'collect:intake', 'snapshot:intakes']);
  assert.equal(결과.옮김, 1);
  assert.equal(결과.접수추가, 1);
});

test('TIP-01 P0: NTFS junction inside cache root is rejected by both Node 안쪽경로 and Python ig_fetch.py without touching external files', async (t0) => {
  const { spawnSync } = require('child_process');
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-junc-cache-'));
  const victimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-junc-victim-'));
  const victimFile = path.join(victimDir, 'caption.txt');
  fs.writeFileSync(victimFile, 'DO_NOT_TOUCH', 'utf8');
  const junc = path.join(cacheRoot, 'VictimPost1');
  fs.symlinkSync(victimDir, junc, 'junction');
  t0.after(() => {
    try { fs.rmSync(junc, { force: true }); } catch {}
    fs.rmSync(cacheRoot, { recursive: true, force: true });
    fs.rmSync(victimDir, { recursive: true, force: true });
  });
  // Node 안쪽경로 must reject junction itself and any child path through it.
  assert.equal(t.안쪽경로(cacheRoot, junc), null);
  assert.equal(t.안쪽경로(cacheRoot, path.join(junc, 'intake.json')), null);
  assert.equal(t.안쪽경로(cacheRoot, path.join(junc, 'caption.txt')), null);
  // Python ig_fetch.py must also reject the junction before touching victimDir.
  const py = findPythonBin();
  if (!py) { t0.skip('python3.12 not found (GA6/CA4: never silently pass)'); return; }
  const script = path.join(__dirname, '..', 'tools', '팁수집', 'ig_fetch.py');
  const r = spawnSync(py, ['-X', 'utf8', script, 'https://www.instagram.com/reel/VictimPost1/'], {
    encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_TIP_CACHE: cacheRoot },
  });
  assert.notEqual(r.status, 0, 'ig_fetch.py exits non-zero on junction');
  assert.equal(fs.readFileSync(victimFile, 'utf8'), 'DO_NOT_TOUCH', 'external file is untouched');
  assert.equal(fs.existsSync(path.join(victimDir, 'intake.json')), false);
});

test('TIP-02 + TIP-04 + TIP-05 + TIP-06 + TIP-07: budget cutoff, lock loss abort, local 접수기록 recovery, /share/ pre-resolve dedup, and YT canonical ID', async (t0) => {
  // 1) TIP-05 + GA8: 앞 회차에서 add 성공 후 스냅숏만 실패했을 때, 장부에 실제 행이 존재하면 수집 없이 added로 복구하고 즉시판단도 깨운다.
  const f1 = 가짜(t0);
  f1.장부.unshift(장부줄({ row: 91, 게시물ID: 'AlreadyAdded1', 링크: 'https://www.instagram.com/reel/AlreadyAdded1/' }));
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-gpt-fix-'));
  t0.after(() => fs.rmSync(cacheRoot, { recursive: true, force: true }));
  const recId = '40000000-0000-4000-8000-000000000001';
  fs.writeFileSync(path.join(f1.자리, '접수기록.json'), JSON.stringify({ [recId]: { postId: 'AlreadyAdded1', row: 91, at: new Date().toISOString(), 판단필요: true } }), 'utf8');
  let collectCalls = 0, judged = 0;
  f1.옵션.연결 = async () => ({
    post: async (p, body) => {
      f1.보낸.push([p, body]);
      if (p.endsWith('/sync')) return { requests: [] };
      if (p.endsWith('/sync/intakes')) return { intakes: [{ id: recId, url: 'https://www.instagram.com/reel/AlreadyAdded1/', memo: '', claimToken: '40000000-0000-4000-8000-000000000099' }] };
      if (p.endsWith('/snapshot')) return { stored: true, changed: true, settled: 0, open: 0 };
      return {};
    },
  });
  f1.옵션.캐시뿌리 = cacheRoot;
  f1.옵션.수집실행 = () => { collectCalls++; throw new Error('collector should not be called'); };
  f1.옵션.즉시판단 = () => { judged++; };
  const r1 = await t.한번(f1.옵션);
  assert.equal(r1.끝코드, 0);
  assert.equal(collectCalls, 0);
  assert.equal(judged, 1, 'recovered added still triggers immediate review');
  const snap1 = f1.보낸.find(([p]) => p.endsWith('/snapshot'))[1];
  assert.deepEqual(snap1.intakeResults, [{ id: recId, outcome: 'added', row: 91, claimToken: '40000000-0000-4000-8000-000000000099' }]);

  // 2) TIP-02 + GB4: 남은 예산이 45초 미만이면 /sync/intakes를 호출하지 않아 링크를 선점하지 않으며, 접수처리 자체도 예산 부족 시 이월한다.
  const f2 = 가짜(t0);
  let ran2 = 0;
  let syncIntakesCalled2 = 0;
  f2.옵션.연결 = async () => ({
    post: async (p, body) => {
      f2.보낸.push([p, body]);
      if (p.endsWith('/sync')) return { requests: [] };
      if (p.endsWith('/sync/intakes')) { syncIntakesCalled2++; return { intakes: [{ id: '40000000-0000-4000-8000-000000000002', url: 'https://www.instagram.com/reel/BudgetSkip1/', memo: '' }] }; }
      if (p.endsWith('/snapshot')) return { stored: true, changed: true, settled: 0, open: 0 };
      return {};
    },
  });
  f2.옵션.회차예산ms = 40_000;
  f2.옵션.수집실행 = () => { ran2++; return null; };
  const r2 = await t.한번(f2.옵션);
  assert.equal(r2.끝코드, 0);
  assert.equal(syncIntakesCalled2, 0, 'skips /sync/intakes when remaining budget < 45s (GPT GB4)');
  assert.equal(ran2, 0);
  const directDefer = await t.접수처리(f2.옵션.장부, [{ id: '40000000-0000-4000-8000-000000000002', url: 'https://www.instagram.com/reel/BudgetSkip1/', memo: '' }], {
    자리: f2.자리, 캐시뿌리: cacheRoot, 회차마감: Date.now() + 10_000, 수집실행: () => { ran2++; return null; },
  });
  assert.equal(directDefer.deferredCount, 1);
  assert.equal(ran2, 0);

  // 3) TIP-04: 실행 도중 잠금 소유권을 잃으면 장부 add 전에 코드 4로 즉시 중단한다.
  const f3 = 가짜(t0);
  let addAfterLockLoss = 0;
  const origFetch3 = f3.옵션.fetchImpl;
  f3.옵션.fetchImpl = async (url, opt) => {
    const 몸 = JSON.parse(opt.body);
    if (몸.action === 'find') return { status: 200, text: async () => JSON.stringify({ ok: true, rows: [] }) };
    if (몸.action === 'add') { addAfterLockLoss++; return { status: 200, text: async () => JSON.stringify({ ok: true, row: 95 }) }; }
    return origFetch3(url, opt);
  };
  f3.옵션.연결 = async () => ({
    post: async (p) => {
      if (p.endsWith('/sync')) return { requests: [] };
      if (p.endsWith('/sync/intakes')) return { intakes: [{ id: '40000000-0000-4000-8000-000000000003', url: 'https://www.instagram.com/reel/LockLost1/', memo: '' }] };
      return { stored: true, changed: true, settled: 0, open: 0 };
    },
  });
  f3.옵션.캐시뿌리 = cacheRoot;
  f3.옵션.수집실행 = (url) => {
    // 수집 도중 다른 실행이 owner.json을 넘겨받은 상황을 재현한다.
    fs.writeFileSync(path.join(f3.자리, '.잠금', 'owner.json'), JSON.stringify({ pid: 12345, at: new Date().toISOString(), 표: 'stolen-lock' }));
    return { url, dir: path.join(cacheRoot, 'LockLost1'), caption: 'x', frames: ['f'], images: [] };
  };
  const r3 = await t.한번(f3.옵션);
  assert.equal(r3.끝코드, 4);
  assert.equal(addAfterLockLoss, 0, 'aborts before ledger add when lock ownership is lost');

  // 4) TIP-06 + TIP-07: /share/ 사전 풀이 중복과 YouTube watch vs shorts 동일 ID 중복 모두 수집기를 돌리지 않고 잡는다.
  const existingYtDir = path.join(cacheRoot, 'dQw4w9WgXcQ');
  fs.mkdirSync(existingYtDir, { recursive: true });
  fs.writeFileSync(path.join(existingYtDir, 'caption.txt'), 'KEEP_EXISTING', 'utf8');
  let spawnedDedup = 0;
  const dedupRes = await t.접수처리(f1.옵션.장부, [
    { id: '40000000-0000-4000-8000-000000000004', url: 'https://www.instagram.com/share/reel/Tok123/', memo: '' },
    { id: '40000000-0000-4000-8000-000000000005', url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ', memo: '' },
  ], {
    자리: f1.자리,
    캐시뿌리: cacheRoot,
    장부줄들: [장부줄({ row: 52, 게시물ID: 'AbC', 링크: 'https://www.instagram.com/reel/AbC/' })],
    주소풀기: async () => ({ url: 'https://www.instagram.com/reel/AbC/', post_id: 'AbC' }),
    수집실행: () => { spawnedDedup++; return null; },
    fetchImpl: async (url, opt) => {
      const 몸 = JSON.parse(opt.body);
      // 300줄 밖 YouTube 구형 ID 행도 영상 ID find로 잡힌다(TIP-07).
      if (몸.action === 'find' && 몸.q === 'dQw4w9WgXcQ') {
        return { status: 200, text: async () => JSON.stringify({ ok: true, rows: [{ row: 12, 요약: '구형 유튜브' }] }) };
      }
      return { status: 200, text: async () => JSON.stringify({ ok: true, rows: [] }) };
    },
  });
  assert.equal(spawnedDedup, 0, 'neither /share/ duplicate nor YT shorts duplicate invokes downloader');
  assert.equal(dedupRes.intakeResults[0].outcome, 'duplicate');
  assert.equal(dedupRes.intakeResults[1].outcome, 'duplicate');
  assert.equal(dedupRes.intakeResults[1].row, 12);
  assert.equal(fs.readFileSync(path.join(existingYtDir, 'caption.txt'), 'utf8'), 'KEEP_EXISTING');
});

test('R2 regression: TIP-02 budget-cut timeout defers, TIP-05 final snapshot failure still triggers review, TIP-06 unresolved /share/ skips download, TIP-14 preserves img_index, TIP-15 /sync/intakes 503 preserves decision requests', async (t0) => {
  // 1) TIP-15: /sync/intakes가 503 오류여도 시안 결정 requests는 장부에 쓰고 스냅숏까지 끝낸다.
  const 요청 = { id: '50000000-0000-4000-8000-000000000001', row: 52, postId: 'AbC', from: '새로', to: '적용 중', requestedAt: '2026-11-16T02:00:00Z' };
  const f15 = 가짜(t0, { 요청들: [요청] });
  f15.옵션.연결 = async () => ({
    post: async (p, body) => {
      f15.보낸.push([p, body]);
      if (p.endsWith('/sync')) return { requests: [요청] };
      if (p.endsWith('/sync/intakes')) throw Object.assign(new Error('503'), { status: 503 });
      if (p.endsWith('/snapshot')) return { stored: true, changed: true, settled: body.results.length, open: 0 };
      return {};
    },
  });
  const r15 = await t.한번(f15.옵션);
  assert.equal(r15.옮김, 1);
  assert.equal(r15.저장, true);
  assert.equal(r15.끝코드, 1, 'records non-404 /sync/intakes error while completing decisions');
  assert.deepEqual(f15.보낸.find(([p]) => p.endsWith('/snapshot'))[1].results, [{ id: 요청.id, outcome: 'applied', current: '적용 중' }]);

  // 2) TIP-02 + TIP-06 + TIP-14:
  const f = 가짜(t0);
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-r2-cache-'));
  t0.after(() => fs.rmSync(cacheRoot, { recursive: true, force: true }));
  const added = [];
  let seenCollectUrl = '';
  const origFetch = f.옵션.fetchImpl;
  f.옵션.fetchImpl = async (url, opt) => {
    const 몸 = JSON.parse(opt.body);
    if (몸.action === 'find') return { status: 200, text: async () => JSON.stringify({ ok: true, rows: [] }) };
    if (몸.action === 'add') { added.push(몸.entry); return { status: 200, text: async () => JSON.stringify({ ok: true, row: 92 }) }; }
    return origFetch(url, opt);
  };
  // TIP-06: /share/ 사전 풀이 실패 시 수집기를 절대 호출하지 않고 retryCount로 남긴다.
  let dlCalled = 0;
  const r6 = await t.접수처리(f.옵션.장부, [{ id: '50000000-0000-4000-8000-000000000002', url: 'https://www.instagram.com/share/reel/FailRes/', memo: '' }], {
    ...f.옵션, 자리: f.자리, 캐시뿌리: cacheRoot,
    주소풀기: async () => null,
    수집실행: () => { dlCalled++; return null; },
  });
  assert.equal(dlCalled, 0);
  assert.equal(r6.retryCount, 1);
  assert.equal(r6.intakeResults.length, 0);

  // TIP-14: /share/ 링크의 원본 img_index=3이 리다이렉트 뒤에도 보존되어 수집기와 장부 '가리킨 장'에 들어간다.
  const r14 = await t.접수처리(f.옵션.장부, [{ id: '50000000-0000-4000-8000-000000000003', url: 'https://www.instagram.com/share/p/TokIdx/?img_index=3', memo: '' }], {
    ...f.옵션, 자리: f.자리, 캐시뿌리: cacheRoot,
    주소풀기: async () => ({ url: 'https://www.instagram.com/p/RealCard1/', post_id: 'RealCard1' }),
    수집실행: (u) => {
      seenCollectUrl = u;
      return { url: 'https://www.instagram.com/p/RealCard1/', dir: path.join(cacheRoot, 'RealCard1'), caption: '카드뉴스', frames: [], images: ['01.jpg'], pointed: null, errors: [] };
    },
  });
  assert.match(seenCollectUrl, /img_index=3/);
  assert.equal(r14.addedCount, 1);
  assert.equal(added[0]['가리킨 장'], '3');

  // TIP-02: 회차 예산으로 잘린 수집 타임아웃은 failed로 확정하지 않고 deferredCount로 이월한다.
  const r2 = await t.접수처리(f.옵션.장부, [{ id: '50000000-0000-4000-8000-000000000004', url: 'https://www.instagram.com/reel/BudgetCut1/', memo: '' }], {
    ...f.옵션, 자리: f.자리, 캐시뿌리: cacheRoot,
    회차마감: Date.now() + 60_000, // 60s < 140s+15s -> 예산잘림=true
    수집실행: () => ({ __오류: '게시물 내려받기 시간이 초과됐어요', __시간초과: true }),
  });
  assert.equal(r2.intakeResults.length, 0, 'budget-trimmed timeout is not marked failed');
  assert.equal(r2.deferredCount, 1);

  // TIP-05: 첫 건 건별 정산 성공 뒤 최종 스냅숏이 실패해도 finally에서 즉시 판단이 반드시 깨워진다.
  const f5 = 가짜(t0);
  let snapCount = 0, judged5 = 0;
  const origFetch5 = f5.옵션.fetchImpl;
  f5.옵션.fetchImpl = async (url, opt) => {
    const 몸 = JSON.parse(opt.body);
    if (몸.action === 'find') return { status: 200, text: async () => JSON.stringify({ ok: true, rows: [] }) };
    if (몸.action === 'add') return { status: 200, text: async () => JSON.stringify({ ok: true, row: 93 }) };
    return origFetch5(url, opt);
  };
  f5.옵션.연결 = async () => ({
    post: async (p) => {
      if (p.endsWith('/sync')) return { requests: [] };
      if (p.endsWith('/sync/intakes')) return {
        intakes: [
          { id: '50000000-0000-4000-8000-000000000005', url: 'https://www.instagram.com/reel/FirstOk1/', memo: '' },
          { id: '50000000-0000-4000-8000-000000000006', url: 'https://www.instagram.com/reel/SecondOk2/', memo: '' },
        ],
      };
      if (p.endsWith('/snapshot')) {
        snapCount++;
        if (snapCount === 2) throw new Error('final snapshot network failure');
        return { stored: true, changed: true, settled: 0, open: 0 };
      }
      return {};
    },
  });
  f5.옵션.캐시뿌리 = cacheRoot;
  f5.옵션.수집실행 = (u) => {
    const name = u.includes('FirstOk1') ? 'FirstOk1' : 'SecondOk2';
    return { url: u, dir: path.join(cacheRoot, name), caption: 'ok', frames: ['01.jpg'], images: [] };
  };
  f5.옵션.즉시판단 = () => { judged5++; };
  const r5 = await t.한번(f5.옵션);
  assert.equal(r5.끝코드, 1);
  assert.equal(judged5, 1, 'immediate review still triggers despite final snapshot failure');
});

test('R3 regression: TIP-02 decision budget + batch flush + AbortSignal, TIP-04 multi-process OS lock, TIP-05 task exit check, TIP-15 hanging /sync/intakes', async (t0) => {
  const { EventEmitter } = require('events');
  const { spawn } = require('child_process');

  // 1) TIP-02: 많은 시안 요청은 10건마다 나눠 정산하고, 정산 여유에 도달하면 새 쓰기를 멈추고 남은 건을 이월한다.
  const manyReqs = Array.from({ length: 25 }, (_, i) => ({
    id: `60000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    row: 52,
    postId: 'AbC',
    from: '새로',
    to: '적용 중',
    requestedAt: '2026-11-16T02:00:00Z',
  }));
  const f2 = 가짜(t0, { 요청들: manyReqs });
  const origFetch2 = f2.옵션.fetchImpl;
  f2.옵션.fetchImpl = async (url, opt) => {
    const 몸 = JSON.parse(opt.body);
    if (몸.action === 'status') {
      t0.mock.timers.tick(25);
      return { status: 200, text: async () => JSON.stringify({ ok: true }) };
    }
    return origFetch2(url, opt);
  };
  f2.옵션.회차예산ms = 420; // 결정쓰기마감 ≈ 320ms → 10건 1차 정산 후 몇 건 더 처리하고 예산 마감으로 안전 이월
  // 시계는 쓰기 한 건마다 25ms씩만 간다. 진짜 시계로 재면 기계가 잠깐 멈춘 사이에 정산 여유 100ms가 지나 끝 코드가 1이 된다(12-26 GitHub).
  t0.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const r2 = await t.한번(f2.옵션);
  t0.mock.timers.reset();
  assert.equal(r2.끝코드, 0);
  assert.ok(r2.옮김 >= 1 && r2.옮김 < 25, `processed subset (${r2.옮김}) before deadline`);
  assert.equal(r2.옮김 + r2.남김, 25, 'every request either settled or deferred');
  assert.ok(r2.요청이월 > 0);
  const snaps2 = f2.보낸.filter(([p]) => p.endsWith('/snapshot'));
  assert.ok(snaps2.length >= 1, 'flushed completed decisions to snapshot before deadline');
  const settledIds = snaps2.flatMap(([, b]) => b.results.map((x) => x.id));
  assert.equal(settledIds.length, r2.옮김, 'all written decisions settled cleanly');

  // 2) TIP-02 + TIP-15: /sync/intakes가 응답 없이 멈춰도 결정 정산은 이미 끝났고 AbortSignal로 실제 요청이 취소된다.
  const req15 = { id: '60000000-0000-4000-8000-000000000099', row: 52, postId: 'AbC', from: '새로', to: '적용 중', requestedAt: '2026-11-16T02:00:00Z' };
  const f15 = 가짜(t0, { 요청들: [req15] });
  let intakesSignal = null;
  let intakesAborted = false;
  f15.옵션.연결 = async () => ({
    post: (p, body, opt = {}) => {
      f15.보낸.push([p, body]);
      if (p.endsWith('/sync')) return Promise.resolve({ requests: [req15] });
      if (p.endsWith('/snapshot')) return Promise.resolve({ stored: true, changed: true, settled: (body.results || []).length, open: 0 });
      if (p.endsWith('/sync/intakes')) {
        intakesSignal = opt.signal || null;
        return new Promise((_res, rej) => {
          opt.signal?.addEventListener('abort', () => { intakesAborted = true; rej(opt.signal.reason || new Error('aborted')); });
        });
      }
      return Promise.resolve({});
    },
  });
  f15.옵션.수거제한ms = 200;
  const r15 = await t.한번(f15.옵션);
  assert.equal(r15.옮김, 1);
  assert.equal(r15.저장, true);
  assert.equal(r15.정리, 1);
  assert.equal(r15.끝코드, 1);
  assert.ok(intakesSignal instanceof AbortSignal, 'passes AbortSignal to Workspace HTTP calls');
  assert.equal(intakesAborted, true, 'aborts hanging /sync/intakes HTTP call on budget timeout');
  assert.equal(f15.보낸[1][0], '/api/tip-shares/snapshot', 'decision snapshot finishes BEFORE /sync/intakes is called');

  // 3) TIP-04: 죽은 PID의 낡은 .잠금이 있을 때 4개 프로세스가 동시에 잠그기()를 경합해도 OS 배타 잠금으로 정확히 1개만 통과한다.
  const raceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-lock-race-'));
  t0.after(() => fs.rmSync(raceDir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(raceDir, '.잠금'));
  fs.writeFileSync(path.join(raceDir, '.잠금', 'owner.json'), JSON.stringify({ pid: 999999, at: new Date(Date.now() - 3600_000).toISOString(), 표: 'dead' }));
  const modPath = path.join(__dirname, '..', 'tools', '팁장부동기.js');
  const worker = `
    const t = require(process.argv[1]);
    try {
      const unlock = t.잠그기(process.argv[2]);
      process.stdin.resume().on('end', () => { unlock(); process.exit(0); });
    } catch (e) {
      process.exit(e.끝코드 || 1);
    }
  `;
  // 잡은 쪽은 나머지 셋이 물러난 뒤에 놓는다. 정한 시간 뒤에 놓으면 늦게 뜬 프로세스가 놓은 잠금을 이어서 잡는다. 둘이 잡았으면 30초 뒤에 놓여 아래에서 걸린다.
  const racers = Array.from({ length: 4 }, () => spawn(process.execPath, ['-e', worker, modPath, raceDir], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] }));
  const release = () => racers.forEach((p) => p.stdin.end());
  const giveUp = setTimeout(release, 30_000);
  let left = 0;
  const codes = await Promise.all(racers.map((p) => new Promise((resolve) => {
    p.on('close', (code) => { if (++left === 3) release(); resolve(code); });
  })));
  clearTimeout(giveUp);
  assert.equal(codes.filter((c) => c === 0).length, 1, `exactly 1 process acquires stale lock (got ${JSON.stringify(codes)})`);
  assert.equal(codes.filter((c) => c === 4).length, 3, `other 3 challengers exit with code 4 (got ${JSON.stringify(codes)})`);

  // 4) TIP-05: 즉시판단실행은 exit 0일 때만 true를 돌려주고, 실패 시 판단필요를 지우지 않아 다음 회차에서 재시도한다.
  const fakeSpawn = (exitCode, delayMs = 5) => () => {
    const ee = new EventEmitter();
    ee.stderr = new EventEmitter();
    ee.kill = () => {};
    if (exitCode === 'hang') return ee;
    setTimeout(() => ee.emit('close', exitCode), delayMs);
    return ee;
  };
  assert.equal(await t.즉시판단실행({ spawnImpl: fakeSpawn(0) }), true);
  assert.equal(await t.즉시판단실행({ spawnImpl: fakeSpawn(1) }), false);
  assert.equal(await t.즉시판단실행({ spawnImpl: fakeSpawn('hang'), 제한ms: 30 }), false);

  const f5 = 가짜(t0);
  const recId = '60000000-0000-4000-8000-000000000055';
  fs.writeFileSync(path.join(f5.자리, '접수기록.json'), JSON.stringify({ [recId]: { postId: 'PendingReview1', row: 99, at: new Date().toISOString(), 판단필요: true } }), 'utf8');
  let triggerAttempts = 0;
  f5.옵션.즉시판단 = async () => { triggerAttempts++; return triggerAttempts >= 2; };
  await t.한번(f5.옵션);
  assert.equal(triggerAttempts, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(f5.자리, '접수기록.json'), 'utf8'))[recId].판단필요, true, 'keeps 판단필요=true when scheduled task start fails');
  await t.한번(f5.옵션);
  assert.equal(triggerAttempts, 2);
  assert.equal(JSON.parse(fs.readFileSync(path.join(f5.자리, '접수기록.json'), 'utf8'))[recId].판단필요, false, 'clears 판단필요 only after scheduled task start succeeds');
});

test('R3 Python regression: TIP-01 nested junction, TIP-13 rollback backup preservation and recovery, TIP-16 corrupted local video preserves existing cache', (t0) => {
  const { spawnSync } = require('child_process');
  const py = findPythonBin();
  if (!py) { t0.skip('python3.12 not found (GA6/CA4: never silently pass)'); return; }
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-py-r3-'));
  const victimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-py-victim-'));
  const corruptMp4 = path.join(cacheRoot, 'GoodLocal1.mp4');
  fs.writeFileSync(corruptMp4, 'NOT_A_VALID_MP4_STREAM', 'utf8');
  fs.writeFileSync(path.join(victimDir, 'secret.txt'), 'KEEP_SECRET', 'utf8');
  t0.after(() => {
    try { fs.rmSync(path.join(cacheRoot, 'NestedPost1', 'frames', 'sublink'), { force: true }); } catch {}
    fs.rmSync(cacheRoot, { recursive: true, force: true });
    fs.rmSync(victimDir, { recursive: true, force: true });
  });
  const nestedFrames = path.join(cacheRoot, 'NestedPost1', 'frames');
  fs.mkdirSync(nestedFrames, { recursive: true });
  fs.symlinkSync(victimDir, path.join(nestedFrames, 'sublink'), 'junction');

  // TIP-16: 손상된 로컬 영상이 기존 캐시의 장면과 받아쓰기를 지우지 않는다(local_cache_id 전용 경로 기준).
  const crypto = require('crypto');
  const localCacheName = `local_GoodLocal1_${crypto.createHash('sha256').update(path.resolve(corruptMp4)).digest('hex').slice(0, 10)}`;
  const localOut = path.join(cacheRoot, localCacheName);
  fs.mkdirSync(path.join(localOut, 'frames'), { recursive: true });
  fs.writeFileSync(path.join(localOut, 'frames', '01.jpg'), 'GOOD_FRAME', 'utf8');
  fs.writeFileSync(path.join(localOut, 'transcript.txt'), 'GOOD_TRANSCRIPT\n', 'utf8');
  const scriptPath = path.join(__dirname, '..', 'tools', '팁수집', 'ig_fetch.py');
  const badLocal = spawnSync(py, ['-X', 'utf8', scriptPath, corruptMp4], {
    encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_TIP_CACHE: cacheRoot },
  });
  assert.notEqual(badLocal.status, 0, 'corrupted local video exits non-zero');
  assert.equal(fs.readFileSync(path.join(localOut, 'frames', '01.jpg'), 'utf8'), 'GOOD_FRAME', 'existing frame preserved');
  assert.equal(fs.readFileSync(path.join(localOut, 'transcript.txt'), 'utf8'), 'GOOD_TRANSCRIPT\n', 'existing transcript preserved');

  // TIP-01 nested junction + TIP-13 backup preservation & next-run recovery:
  const pyCheck = `
import importlib.util, os, pathlib, shutil, sys
os.environ["SYNK_TIP_CACHE"] = sys.argv[2]
spec = importlib.util.spec_from_file_location("ig_fetch", sys.argv[1])
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
cache = mod.CACHE

# 1) TIP-01: nested junction inside out/frames must be rejected
stage1 = cache / ".stage-nested"
stage1.mkdir(parents=True, exist_ok=True)
(stage1 / "caption.txt").write_text("new", encoding="utf-8")
try:
    mod.commit_stage(stage1, cache / "NestedPost1", {"dir": str(stage1)})
    raise AssertionError("nested junction should have raised ValueError")
except ValueError:
    pass

# 2) TIP-13: when both stage->out move and backup->out restore fail, backup MUST stay intact, and recover_backups restores it next run
out2 = cache / "RollbackPost1"
out2.mkdir(parents=True, exist_ok=True)
(out2 / "caption.txt").write_text("ORIGINAL_CAPTION", encoding="utf-8")
stage2 = cache / ".stage-rb"
stage2.mkdir(parents=True, exist_ok=True)
(stage2 / "caption.txt").write_text("NEW_CAPTION", encoding="utf-8")
orig_move = shutil.move
calls = {"n": 0}
def flaky_move(src, dst):
    calls["n"] += 1
    if calls["n"] == 1:
        return orig_move(src, dst)  # backup move succeeds
    raise PermissionError("simulated persistent write failure")
shutil.move = flaky_move
try:
    try:
        mod.commit_stage(stage2, out2, {"dir": str(stage2)})
        raise AssertionError("commit_stage should have raised PermissionError")
    except PermissionError:
        pass
finally:
    shutil.move = orig_move

backup_dir = mod.backup_dir_for(out2)
assert backup_dir.exists(), "backup must NOT be deleted when rollback fails"
assert (backup_dir / "caption.txt").read_text(encoding="utf-8") == "ORIGINAL_CAPTION"

# Next run recovers the untouched backup cleanly
mod.recover_backups(out2)
assert (out2 / "caption.txt").read_text(encoding="utf-8") == "ORIGINAL_CAPTION"
assert not backup_dir.exists(), "backup removed only after full recovery"
print("PY_R3_OK")
`;
  const rPy = spawnSync(py, ['-X', 'utf8', '-c', pyCheck, scriptPath, cacheRoot], {
    encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_TIP_CACHE: cacheRoot },
  });
  assert.equal(rPy.status, 0, `python R3 checks failed: ${rPy.stdout} ${rPy.stderr}`);
  assert.match(rPy.stdout, /PY_R3_OK/);
  assert.equal(fs.readFileSync(path.join(victimDir, 'secret.txt'), 'utf8'), 'KEEP_SECRET');
});

test('R4 backend regression (GPT GA3, GB1..GB7): YT timestamp preserved, /share/ permanent & 2nd failure settles failed, recovery refreshes moved row, find checks platform, cache-id recovery triggers review, spawn throw & taskkill exit-1 safe', async (t0) => {
  const { EventEmitter } = require('events');
  const f = 가짜(t0);
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-r4-cache-'));
  t0.after(() => fs.rmSync(cacheRoot, { recursive: true, force: true }));

  // 1) GA3 + CA6: YouTube t=12 보존, /reels/audio/ 거부.
  assert.equal(t.접수주소해석('https://m.youtube.com/watch?v=dQw4w9WgXcQ&si=abc&t=12')?.url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12');
  assert.equal(t.접수주소해석('https://www.instagram.com/reels/audio/1234567890/'), null);

  // 2) GB1: permanent /share/ failure settles failed immediately; transient failure settles failed on 2nd consecutive run.
  const sharePerm = await t.접수처리(f.옵션.장부, [
    { id: '70000000-0000-4000-8000-000000000001', url: 'https://www.instagram.com/share/reel/Gone404/', memo: '' },
  ], { 자리: f.자리, 캐시뿌리: cacheRoot, 주소풀기: async () => ({ url: 'https://www.instagram.com/share/reel/Gone404/', permanent: true }), 수집실행: () => { throw new Error('must not download'); } });
  assert.equal(sharePerm.intakeResults[0]?.outcome, 'failed');

  const transientItem = { id: '70000000-0000-4000-8000-000000000002', url: 'https://www.instagram.com/share/reel/Flaky1/', memo: '' };
  const try1 = await t.접수처리(f.옵션.장부, [transientItem], { 자리: f.자리, 캐시뿌리: cacheRoot, 주소풀기: async () => null, 수집실행: () => null });
  assert.equal(try1.retryCount, 1);
  assert.equal(try1.intakeResults.length, 0);
  const try2 = await t.접수처리(f.옵션.장부, [transientItem], { 자리: f.자리, 캐시뿌리: cacheRoot, 주소풀기: async () => null, 수집실행: () => null });
  assert.equal(try2.intakeResults[0]?.outcome, 'failed', '2nd consecutive /share/ failure settles failed instead of starving queue (GPT GB1)');

  // 3) GB2: 접수기록.json 복구 시 2행→3행으로 이동한 게시물은 현재 장부 기준 3행으로 정산한다(다른 게시물이 있는 2행을 가리키지 않는다).
  const recMoveId = '70000000-0000-4000-8000-000000000003';
  fs.writeFileSync(path.join(f.자리, '접수기록.json'), JSON.stringify({ [recMoveId]: { postId: 'MovedPost1', row: 2, at: new Date().toISOString(), 판단필요: true } }), 'utf8');
  const movedRes = await t.접수처리(f.옵션.장부, [
    { id: recMoveId, url: 'https://www.instagram.com/reel/MovedPost1/', memo: '' },
  ], {
    자리: f.자리,
    캐시뿌리: cacheRoot,
    장부줄들: [
      장부줄({ row: 2, 게시물ID: 'OtherPost', 링크: 'https://www.instagram.com/reel/OtherPost/' }),
      장부줄({ row: 3, 게시물ID: 'MovedPost1', 링크: 'https://www.instagram.com/reel/MovedPost1/' }),
    ],
    수집실행: () => { throw new Error('must not download on recovery'); },
  });
  assert.deepEqual(movedRes.intakeResults, [{ id: recMoveId, outcome: 'added', row: 3 }]);

  // 4) GB3: 같은 게시물ID를 가진 인스타 행이 find에서 돌아와도 유튜브 접수는 중복으로 오인하지 않고 정상 수집한다.
  let ytCollected = 0;
  const ytAdded = [];
  const gb3Res = await t.접수처리(f.옵션.장부, [
    { id: '70000000-0000-4000-8000-000000000004', url: 'https://www.youtube.com/watch?v=SharedId99', memo: '' },
  ], {
    자리: f.자리,
    캐시뿌리: cacheRoot,
    장부줄들: [장부줄({ row: 10, 게시물ID: 'SharedId99', 링크: 'https://www.instagram.com/reel/SharedId99/' })],
    수집실행: (u) => { ytCollected++; return { url: u, dir: path.join(cacheRoot, 'SharedId99'), caption: '유튜브 영상', frames: ['01.jpg'], images: [] }; },
    fetchImpl: async (_url, opt) => {
      const body = JSON.parse(opt.body);
      if (body.action === 'find') {
        return { status: 200, text: async () => JSON.stringify({ ok: true, rows: [{ row: 10, 게시물ID: 'SharedId99', 링크: 'https://www.instagram.com/reel/SharedId99/' }] }) };
      }
      if (body.action === 'add') { ytAdded.push(body.entry); return { status: 200, text: async () => JSON.stringify({ ok: true, row: 71 }) }; }
      throw new Error('unexpected ' + body.action);
    },
  });
  assert.equal(ytCollected, 1, 'YouTube intake is not shadowed by same-ID Instagram row in find (GPT GB3)');
  assert.equal(gb3Res.intakeResults[0]?.outcome, 'added');
  assert.equal(gb3Res.intakeResults[0]?.row, 71);

  // 5) GB5: add 응답 누락 후 다음 회차에서 캐시 접수ID 일치로 added 복구 시 즉시판단이 호출된다.
  const f5 = 가짜(t0);
  const cacheId = '70000000-0000-4000-8000-000000000005';
  const cachePostDir = path.join(cacheRoot, 'CacheRecov1');
  fs.mkdirSync(cachePostDir, { recursive: true });
  fs.writeFileSync(path.join(cachePostDir, 'intake.json'), JSON.stringify({ 접수ID: cacheId, 게시물ID: 'CacheRecov1' }), 'utf8');
  f5.장부.unshift(장부줄({ row: 66, 게시물ID: 'CacheRecov1', 링크: 'https://www.instagram.com/reel/CacheRecov1/' }));
  let judged5 = 0;
  f5.옵션.연결 = async () => ({
    post: async (p) => {
      if (p.endsWith('/sync')) return { requests: [] };
      if (p.endsWith('/sync/intakes')) return { intakes: [{ id: cacheId, url: 'https://www.instagram.com/reel/CacheRecov1/', memo: '' }] };
      return { stored: true, changed: true, settled: 0, open: 0 };
    },
  });
  f5.옵션.캐시뿌리 = cacheRoot;
  f5.옵션.수집실행 = () => { throw new Error('should recover from list+cache'); };
  f5.옵션.즉시판단 = async () => { judged5++; return true; };
  const r5 = await t.한번(f5.옵션);
  assert.equal(r5.끝코드, 0);
  assert.equal(judged5, 1, 'cache-id recovery triggers immediate review (GPT GB5 · Fable CB5)');

  // 6) GB6 + GB7: spawn 동기 throw 시 TDZ ReferenceError 없이 false / __오류 반환, taskkill exit 1 시 SIGKILL 대체 호출 및 정상 해제.
  const throwSpawn = () => { throw new Error('sync spawn failure'); };
  assert.equal(await t.즉시판단실행({ spawnImpl: throwSpawn }), false);
  const syncErr = await t.수집프로세스실행(['https://youtu.be/x'], { spawnImpl: throwSpawn });
  assert.match(syncErr.__오류, /실패/);

  let sigkillCalled = false;
  const killerFailSpawn = (cmd) => {
    const ee = new EventEmitter();
    if (cmd === 'taskkill') {
      setTimeout(() => ee.emit('close', 1), 10);
      return ee;
    }
    ee.pid = 43210;
    ee.stdout = new EventEmitter();
    ee.stdout.setEncoding = () => {};
    ee.stderr = new EventEmitter();
    ee.kill = (sig) => { if (sig === 'SIGKILL') { sigkillCalled = true; setTimeout(() => ee.emit('close', 1), 10); } };
    return ee;
  };
  const timedOutRes = await t.수집프로세스실행(['https://youtu.be/x'], { 제한ms: 50, spawnImpl: killerFailSpawn });
  assert.equal(timedOutRes.__시간초과, true);
  assert.equal(sigkillCalled, true, 'falls back to child.kill(SIGKILL) when taskkill exits non-zero (GPT GB6 · Fable CB2)');
});

test('R4 Python regression (GPT GA1, GA2, GA4 · Fable CA2): exact backup isolation, crash recovery cleans incoming files, local & >3m STT preserve existing material', (t0) => {
  const { spawnSync } = require('child_process');
  const py = findPythonBin();
  if (!py) { t0.skip('python3.12 not found (GA6/CA4: never silently pass)'); return; }
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-py-r4-'));
  t0.after(() => fs.rmSync(cacheRoot, { recursive: true, force: true }));
  const scriptPath = path.join(__dirname, '..', 'tools', '팁수집', 'ig_fetch.py');
  const pyCheck = `
import importlib.util, json, os, pathlib, shutil, sys, urllib.error
os.environ["SYNK_TIP_CACHE"] = sys.argv[2]
spec = importlib.util.spec_from_file_location("ig_fetch", sys.argv[1])
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
cache = mod.CACHE

# 1) GA1 / CA2 / GA6: backup_dir_for isolates lesson vs lesson-2 AND Lesson.mp4 vs lesson.mp4 (different case/dir)
out_lesson = cache / "lesson"
out_lesson.mkdir(parents=True)
(out_lesson / "transcript.txt").write_text("LESSON_1_ORIG", encoding="utf-8")
b_other = mod.backup_dir_for(cache / "lesson-2", "local:C:/a/lesson-2.mp4")
b_other.mkdir(parents=True)
(b_other / "transcript.txt").write_text("LESSON_2_TRANSCRIPT", encoding="utf-8")
b_upper = mod.backup_dir_for(cache / "Lesson", "local:C:/b/Lesson.mp4")
b_lower = mod.backup_dir_for(cache / "lesson", "local:C:/a/lesson.mp4")
assert b_upper != b_lower, "NTFS case-only variants get distinct hash-suffixed backup paths (GPT GA6)"
b_upper.mkdir(parents=True)
(b_upper / "transcript.txt").write_text("UPPER_LESSON", encoding="utf-8")
mod.recover_backups(out_lesson, source_id="local:C:/a/lesson.mp4")
assert b_other.exists() and b_upper.exists(), "unrelated backups untouched"
assert (out_lesson / "transcript.txt").read_text(encoding="utf-8") == "LESSON_1_ORIG"

# 2) GA1: two-phase recovery — if caption.txt restores and transcript.txt fails on lock, next run MUST NOT delete caption.txt!
out_two = cache / "TwoPhase1"
out_two.mkdir(parents=True)
(out_two / "caption.txt").write_text("ORIG_CAP", encoding="utf-8")
(out_two / "transcript.txt").write_text("ORIG_TR", encoding="utf-8")
st_two = cache / ".stage-two"
st_two.mkdir(parents=True)
(st_two / "caption.txt").write_text("NEW_CAP", encoding="utf-8")
(st_two / "transcript.txt").write_text("NEW_TR", encoding="utf-8")
orig_move = shutil.move
fail_tr_restore = {"on": False}
def move_hook(src, dst):
    s, d = str(src), str(dst)
    if ".stage-two" in s and s.endswith("caption.txt"):
        raise PermissionError("fail incoming caption move")
    if fail_tr_restore["on"] and ".backup-" in s and s.endswith("transcript.txt") and ".backup-" not in d:
        raise PermissionError("simulated file lock on transcript restore")
    return orig_move(src, dst)
shutil.move = move_hook
fail_tr_restore["on"] = True
try:
    try:
        mod.commit_stage(st_two, out_two, {"dir": str(st_two)})
        raise AssertionError("expected PermissionError")
    except PermissionError:
        pass
finally:
    shutil.move = orig_move
# caption.txt was restored while transcript.txt stayed in backup; manifest phase MUST be "restoring"
assert (out_two / "caption.txt").read_text(encoding="utf-8") == "ORIG_CAP"
b_two = mod.backup_dir_for(out_two)
assert b_two.exists() and (b_two / "transcript.txt").exists()
assert json.loads((b_two / ".manifest.json").read_text(encoding="utf-8"))["phase"] == "restoring"
# Next run recovers transcript.txt WITHOUT deleting already-restored caption.txt!
mod.recover_backups(out_two)
assert (out_two / "caption.txt").read_text(encoding="utf-8") == "ORIG_CAP", "already restored caption.txt survived second recovery (GPT GA1)"
assert (out_two / "transcript.txt").read_text(encoding="utf-8") == "ORIG_TR"
assert not b_two.exists()

# 3) GA4: partial incoming video.mp4 left on crash (phase=replacing) is cleaned before restoring old caption.txt
out_crash = cache / "CrashPost1"
out_crash.mkdir(parents=True)
(out_crash / "video.mp4").write_bytes(b"NEW_PARTIAL_VIDEO")
b_crash = mod.backup_dir_for(out_crash)
b_crash.mkdir(parents=True)
(b_crash / "caption.txt").write_text("OLD_CAPTION", encoding="utf-8")
(b_crash / ".manifest.json").write_text(json.dumps({"phase": "replacing", "out_name": "CrashPost1", "source_id": "CrashPost1", "backed_up": ["caption.txt"], "incoming": ["caption.txt", "video.mp4"]}), encoding="utf-8")
mod.recover_backups(out_crash)
assert not (out_crash / "video.mp4").exists(), "new incoming video.mp4 removed on crash recovery"
assert (out_crash / "caption.txt").read_text(encoding="utf-8") == "OLD_CAPTION"
assert not b_crash.exists()

# 4) GA2 + GA7: commit_stage only replaces items stage actually created — preserves existing video.mp4 & transcript.txt on URL re-fetch without --keep-video or >3m STT skip
out_keep = cache / "KeepExisting1"
(out_keep / "frames").mkdir(parents=True)
(out_keep / "frames" / "01.jpg").write_text("OLD_F", encoding="utf-8")
(out_keep / "video.mp4").write_bytes(b"ORIG_VIDEO")
(out_keep / "transcript.txt").write_text("ORIG_STT", encoding="utf-8")
(out_keep / "caption.txt").write_text("OLD_CAP", encoding="utf-8")
st_keep = cache / ".stage-keep1"
(st_keep / "frames").mkdir(parents=True)
(st_keep / "frames" / "01.jpg").write_text("NEW_F", encoding="utf-8")
(st_keep / "caption.txt").write_text("NEW_CAP", encoding="utf-8")
mod.commit_stage(st_keep, out_keep, {"dir": str(st_keep)})
assert (out_keep / "frames" / "01.jpg").read_text(encoding="utf-8") == "NEW_F"
assert (out_keep / "caption.txt").read_text(encoding="utf-8") == "NEW_CAP"
assert (out_keep / "video.mp4").read_bytes() == b"ORIG_VIDEO", "existing video.mp4 preserved when re-fetched without --keep-video (GPT GA7)"
assert (out_keep / "transcript.txt").read_text(encoding="utf-8") == "ORIG_STT", "existing transcript preserved when STT skipped (GPT GA2)"

# 5) GA2: YouTube post_id uses yt_ prefix so same-ID IG and YT never share cache dir
assert mod.post_id("https://www.instagram.com/reel/SharedId99A/") == "SharedId99A"
assert mod.post_id("https://www.youtube.com/watch?v=SharedId99A") == "yt_SharedId99A"

# 6) GA3: HTTP 403 is retryable (permanent=False), only 404/410 are permanent=True
orig_get = mod.http_get
def err_403(url, timeout=30):
    raise urllib.error.HTTPError(url, 403, "Forbidden", {}, None)
def err_404(url, timeout=30):
    raise urllib.error.HTTPError(url, 404, "Not Found", {}, None)
try:
    mod.http_get = err_403
    _, perm403 = mod.resolve_detail("https://www.instagram.com/share/reel/Temp403/")
    assert perm403 is False, "HTTP 403 must allow retry (GPT GA3)"
    mod.http_get = err_404
    _, perm404 = mod.resolve_detail("https://www.instagram.com/share/reel/Gone404/")
    assert perm404 is True, "HTTP 404 settles permanently"
finally:
    mod.http_get = orig_get
print("PY_R4_OK")
`;
  const r = spawnSync(py, ['-X', 'utf8', '-c', pyCheck, scriptPath, cacheRoot], {
    encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_TIP_CACHE: cacheRoot },
  });
  assert.equal(r.status, 0, `python R4 checks failed: ${r.stdout} ${r.stderr}`);
  assert.match(r.stdout, /PY_R4_OK/);
});

test('R5 backend regression (GPT GA5, GA8, GA9, GA10): deleted row recovery settles failed, /share/ IG row does not shadow YT same ID, 50s budget skips /sync/intakes, already-triggered recovery skips duplicate review', async (t0) => {
  const f = 가짜(t0);
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tip-r5-cache-'));
  t0.after(() => fs.rmSync(cacheRoot, { recursive: true, force: true }));

  // 1) GA8 + r3 GA1/GA7: 삭제된 행은 실패로 정산하고, 실패 스냅숏 전송이 실패해 재배정돼도 삭제됨 표시를 보존해 재수집·되살리기 없이 failed를 재전송한다.
  const delId = '80000000-0000-4000-8000-000000000001';
  fs.writeFileSync(path.join(f.자리, '접수기록.json'), JSON.stringify({ [delId]: { postId: 'DeletedPost1', row: 2, at: new Date().toISOString(), 판단필요: false } }), 'utf8');
  const delOpts = {
    자리: f.자리,
    캐시뿌리: cacheRoot,
    장부줄들: [장부줄({ row: 2, 게시물ID: 'OtherPost2', 링크: 'https://www.instagram.com/reel/OtherPost2/' })],
    fetchImpl: async (_u, opt) => {
      if (JSON.parse(opt.body).action === 'find') return { status: 200, text: async () => JSON.stringify({ ok: true, rows: [] }) };
      throw new Error('unexpected');
    },
    수집실행: () => { throw new Error('must not download'); },
  };
  const delRes = await t.접수처리(f.옵션.장부, [{ id: delId, url: 'https://www.instagram.com/reel/DeletedPost1/', memo: '' }], delOpts);
  assert.equal(delRes.intakeResults[0]?.outcome, 'failed', 'deleted ledger row never settles as false added (GPT GA8)');
  const delResRetry = await t.접수처리(f.옵션.장부, [{ id: delId, url: 'https://www.instagram.com/reel/DeletedPost1/', memo: '' }], delOpts);
  assert.equal(delResRetry.intakeResults[0]?.outcome, 'failed', 'reassigned after failed snapshot still settles failed without re-adding (GPT r3 GA1/GA7)');

  // 1b) r3 GA3: 유튜브 원본 ID가 자체적으로 yt_로 시작해도 yt_yt_<id>/intake.json을 찾아 added로 복구한다.
  const ytPrefixId = '80000000-0000-4000-8000-000000000009';
  const ytPrefixDir = path.join(cacheRoot, 'yt_yt_AbcDefgQ');
  fs.mkdirSync(ytPrefixDir, { recursive: true });
  fs.writeFileSync(path.join(ytPrefixDir, 'intake.json'), JSON.stringify({ 접수ID: ytPrefixId, 게시물ID: 'yt_yt_AbcDefgQ' }), 'utf8');
  const ytPrefixRes = await t.접수처리(f.옵션.장부, [{ id: ytPrefixId, url: 'https://www.youtube.com/watch?v=yt_AbcDefgQ', memo: '' }], {
    자리: f.자리,
    캐시뿌리: cacheRoot,
    장부줄들: [장부줄({ row: 88, 게시물ID: 'yt_yt_AbcDefgQ', 링크: 'https://www.youtube.com/watch?v=yt_AbcDefgQ' })],
    수집실행: () => { throw new Error('should recover via yt_yt_ cache dir'); },
  });
  assert.equal(ytPrefixRes.intakeResults[0]?.outcome, 'added', 'finds yt_yt_AbcDefgQ/intake.json when YT ID starts with yt_ (GPT r3 GA3)');

  // 2) GA9: 장부 행의 링크가 인스타그램 /share/reel/...이고 게시물ID가 같은 유튜브 접수가 와도 중복으로 오인하지 않는다.
  let ytRun = 0;
  const shareRow = 장부줄({ row: 15, 게시물ID: 'SameShareId', 링크: 'https://www.instagram.com/share/reel/TokSame1/' });
  const ga9Res = await t.접수처리(f.옵션.장부, [{ id: '80000000-0000-4000-8000-000000000002', url: 'https://www.youtube.com/watch?v=SameShareId', memo: '' }], {
    자리: f.자리,
    캐시뿌리: cacheRoot,
    장부줄들: [shareRow],
    수집실행: (u) => { ytRun++; return { url: u, dir: path.join(cacheRoot, 'yt_SameShareId'), caption: '유튜브', frames: ['01.jpg'], images: [] }; },
    fetchImpl: async (_u, opt) => {
      const b = JSON.parse(opt.body);
      if (b.action === 'find') return { status: 200, text: async () => JSON.stringify({ ok: true, rows: [shareRow] }) };
      if (b.action === 'add') return { status: 200, text: async () => JSON.stringify({ ok: true, row: 72 }) };
      throw new Error('unexpected ' + b.action);
    },
  });
  assert.equal(ytRun, 1, 'IG /share/ row never shadows same-ID YouTube intake (GPT GA9)');
  assert.equal(ga9Res.intakeResults[0]?.outcome, 'added');
  assert.equal(ga9Res.intakeResults[0]?.row, 72);

  // 3) GA10: 남은 예산이 50초(< 60초 = 45초 수집 + 15초 수거 여유)면 /sync/intakes를 부르지 않아 취소 불가 상태로 묶이지 않는다.
  const f10 = 가짜(t0);
  let called10 = 0;
  f10.옵션.연결 = async () => ({
    post: async (p) => {
      if (p.endsWith('/sync')) return { requests: [] };
      if (p.endsWith('/sync/intakes')) { called10++; return { intakes: [] }; }
      return { stored: true, changed: true, settled: 0, open: 0 };
    },
  });
  f10.옵션.회차예산ms = 50_000;
  const r10 = await t.한번(f10.옵션);
  assert.equal(r10.끝코드, 0);
  assert.equal(called10, 0, '50s budget skips /sync/intakes so claimed intake cannot immediately defer (GPT GA10)');

  // 4) GA5: 이미 판단필요: false로 예약 시작을 확인한 복구 건을 다음 회차에 재정산할 때 즉시판단을 중복 호출하지 않는다.
  const f5 = 가짜(t0);
  const doneId = '80000000-0000-4000-8000-000000000005';
  f5.장부.unshift(장부줄({ row: 85, 게시물ID: 'AlreadyJudged1', 링크: 'https://www.instagram.com/reel/AlreadyJudged1/' }));
  fs.writeFileSync(path.join(f5.자리, '접수기록.json'), JSON.stringify({ [doneId]: { postId: 'AlreadyJudged1', row: 85, at: new Date().toISOString(), 판단필요: false } }), 'utf8');
  let judgedAgain = 0;
  f5.옵션.연결 = async () => ({
    post: async (p) => {
      if (p.endsWith('/sync')) return { requests: [] };
      if (p.endsWith('/sync/intakes')) return { intakes: [{ id: doneId, url: 'https://www.instagram.com/reel/AlreadyJudged1/', memo: '' }] };
      return { stored: true, changed: true, settled: 0, open: 0 };
    },
  });
  f5.옵션.즉시판단 = async () => { judgedAgain++; return true; };
  const r5 = await t.한번(f5.옵션);
  assert.equal(r5.끝코드, 0);
  assert.equal(judgedAgain, 0, 'already-triggered recovery does not re-trigger scheduled task (GPT GA5)');
});
