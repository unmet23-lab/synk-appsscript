import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { main, runAutonomousScrubAndPublish, runScrubVerification } from '../tools/원장스크럽검증.mjs';
import { sovereignRefresh } from '../tools/자동화서버/jobs/sovereign-refresh.mjs';
import comments from '../tools/sns댓글소통/실행.js';

const url = 'https://stage7.supabase.co', key = 'stage7-test-key';
const env = { SYNK_SUPABASE_ALLOWED_REFS: 'stage7' };
const nowMs = Date.parse('2026-12-18T00:00:00Z');
const rows = (start, count) => Array.from({ length: count }, (_, i) => ({
  kind: 'TRACE', id: String(start + i), canonical_payload: '{}:[]:{}:',
}));
const sensitive = { kind: 'TRACE', id: 'sensitive', canonical_payload: '{"mail":"test@example.org"}:[]:{}:' };
const emptySnapshot = { verified_by_task: [], observations: [], engine_observations: [] };

function temporaryDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cortex7-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function remote(t, pages, { applyStatus = () => 200, snapshot = emptySnapshot } = {}) {
  const outDir = temporaryDir(t);
  const reads = [], writes = [], snapshots = [];
  async function fetchImpl(endpoint, init) {
    const rpc = endpoint.split('/').at(-1);
    const args = JSON.parse(init.body);
    if (rpc === 'system_fetch_unscrubbed_tier4_batch') {
      const result = pages[reads.length] ?? [];
      reads.push(args.p_limit);
      return result instanceof Response ? result : Response.json({ ok: true, rpc, result });
    }
    if (rpc === 'system_apply_scrub_verdict') {
      writes.push(args.p_target_id);
      return Response.json({ ok: true, rpc }, { status: applyStatus(args.p_target_id) });
    }
    if (rpc === 'system_read_sovereign_rehearsal_snapshot') {
      snapshots.push(writes.length);
      return Response.json({ ok: true, rpc, result: snapshot });
    }
    throw Error('unexpected RPC ' + rpc);
  }
  return { options: { url, key, env, nowMs, outDir, fetchImpl }, reads, writes, snapshots };
}

test('원격 스크럽은 500 + 500 + 120건을 처리하고 마지막에 한 번 리허설을 발행한다', async t => {
  const { options, reads, writes, snapshots } = remote(t, [rows(0, 500), { rows: rows(500, 500) }, rows(1000, 120)]);
  const { ledger, ...result } = await runAutonomousScrubAndPublish(options);
  assert.deepEqual(result, { ok: true, dryRun: false, scanned: 1120, verified: 1120, excluded: 0, failed: 0, batches: 3 });
  assert.deepEqual(reads, [500, 500, 500]);
  assert.equal(new Set(writes).size, 1120);
  assert.deepEqual(snapshots, [1120]);
  assert.equal(ledger.rehearsal.activeEngines, 0);
  assert.ok(fs.existsSync(path.join(options.outDir, '고유엔진_매니페스트.json')));
});

test('같은 ID라도 원장이 다르면 처리하고, 이미 본 키만 돌아오면 재시도하지 않는다', async t => {
  const trace = rows(0, 1);
  const signal = [{ kind: 'SIGNAL', id: '0', canonical_payload: 'SPEECH:{}' }];
  const { options, reads, writes, snapshots } = remote(t, [trace, signal, trace, rows(1, 1)]);
  const result = await runAutonomousScrubAndPublish({ ...options, limit: 1 });
  assert.deepEqual([result.batches, result.verified, reads.length], [2, 2, 3]);
  assert.deepEqual(writes, ['0', '0']);
  assert.deepEqual(snapshots, [2]);
});

test('빈 큐는 배치로 집계하지 않고 리허설을 갱신한다', async t => {
  const { options, reads, writes, snapshots } = remote(t, [[], rows(1, 1)]);
  const result = await runAutonomousScrubAndPublish({ ...options, limit: 1 });
  assert.deepEqual([result.ok, result.batches, result.scanned], [true, 0, 0]);
  assert.deepEqual([reads, writes, snapshots], [[1], [], [0]]);
});

const invalidRows = [{ kind: 'TRACE', id: 'x', canonical_payload: null }, { kind: 'SIGNAL', canonical_payload: 'SPEECH:{}' }];
const invalidResult = { ok: false, dryRun: false, scanned: 2, verified: 0, excluded: 0, failed: 2, batches: 1 };

test('로컬 다중 조회는 모든 행이 비정상이면 실패 건수를 집계하고 멈춘다', async t => {
  const queryRows = t.mock.fn(() => invalidRows);
  const callEdgeRpc = t.mock.fn();
  const result = await runScrubVerification({ queryRows, callEdgeRpc, limit: 2, maxBatches: 3 });
  assert.deepEqual(result, invalidResult);
  assert.equal(queryRows.mock.callCount(), 1);
  assert.equal(callEdgeRpc.mock.callCount(), 0);
});

test('원격 배치의 모든 행이 비정상이면 실패를 집계하고 다음 조회와 발행을 중단한다', async t => {
  const { options, reads, writes, snapshots } = remote(t, [invalidRows, rows(1, 2)]);
  const result = await runAutonomousScrubAndPublish({ ...options, limit: 2, maxBatches: 3 });
  assert.deepEqual(result, invalidResult);
  assert.deepEqual([reads, writes, snapshots], [[2], [], []]);
});

test('둘째 배치에 이미 본 정상 행이 섞이면 새 행만 확정하고 다음 배치도 확인한다', async () => {
  const pages = [rows(0, 2), rows(1, 2), rows(3, 1)];
  const writes = [];
  const result = await runScrubVerification({
    queryRows: () => pages.shift(), limit: 2, maxBatches: 3,
    callEdgeRpc: (_, args) => { writes.push(args.p_target_id); },
  });
  assert.deepEqual(writes, ['0', '1', '2', '3']);
  assert.deepEqual(result, { ok: true, dryRun: false, scanned: 4, verified: 4, excluded: 0, failed: 0, batches: 3 });
});

test('확인과 제외가 모두 0이면 다음 배치로 넘어가지 않는다', async t => {
  const { options, reads, snapshots } = remote(t, [rows(0, 2), rows(2, 2)], { applyStatus: () => 400 });
  const result = await runAutonomousScrubAndPublish({ ...options, limit: 2 });
  assert.deepEqual(result, { ok: false, dryRun: false, scanned: 2, verified: 0, excluded: 0, failed: 2, batches: 1 });
  assert.deepEqual(reads, [2]);
  assert.deepEqual(snapshots, []);
});

test('시한에 도달하면 새 조회를 멈추고 처리한 행으로 리허설을 갱신한다', async t => {
  const { options, reads, snapshots } = remote(t, [rows(0, 1), rows(1, 1)]);
  const result = await runAutonomousScrubAndPublish({ ...options, limit: 1, timeBudgetMs: 25, clock: () => 100 + reads.length * 25 });
  assert.deepEqual([result.batches, result.verified, result.ledger.rehearsal.status], [1, 1, 'NO_CANDIDATE']);
  assert.deepEqual(reads, [1]);
  assert.deepEqual(snapshots, [1]);
});

test('드라이런은 가득 찬 첫 배치만 읽고 확정과 리허설을 건너뛴다', async t => {
  const { options, reads, writes, snapshots } = remote(t, [[...rows(0, 1), sensitive], rows(1, 2)]);
  const result = await runAutonomousScrubAndPublish({ ...options, limit: 2, dryRun: true });
  assert.deepEqual(result, { ok: true, dryRun: true, scanned: 2, verified: 1, excluded: 1, failed: 0, batches: 1 });
  assert.deepEqual([reads, writes, snapshots], [[2], [], []]);
});

test('둘째 배치의 부분 실패까지 합산하고 다음 조회와 발행을 중단한다', async t => {
  const { options, reads, writes, snapshots } = remote(t, [[...rows(0, 1), sensitive], rows(1, 2), rows(3, 2)],
    { applyStatus: id => id === '1' ? 400 : 200 });
  const result = await runAutonomousScrubAndPublish({ ...options, limit: 2 });
  assert.deepEqual(result, { ok: false, dryRun: false, scanned: 4, verified: 2, excluded: 1, failed: 1, batches: 2 });
  assert.deepEqual([reads.length, writes.length, snapshots.length], [2, 4, 0]);
});

test('확정 중 일시 장애가 나면 실패한 배치를 포함해 누적 건수를 예외에 싣는다', async t => {
  const { options, reads, snapshots } = remote(t, [[sensitive], rows(1, 1), rows(2, 1)],
    { applyStatus: id => id === '1' ? 503 : 200 });
  await assert.rejects(runAutonomousScrubAndPublish({ ...options, limit: 1 }), {
    message: 'TIER4_HTTP_503', retryable: true,
    scrubCounts: { scanned: 2, verified: 0, excluded: 1, failed: 1, batches: 2 },
  });
  assert.deepEqual([reads.length, snapshots.length], [2, 0]);
});

test('다음 배치 조회 오류와 리허설 오류에도 완료한 배치 집계를 보존한다', async t => {
  const scrubCounts = { scanned: 2, verified: 2, excluded: 0, failed: 0, batches: 2 };
  for (const [page, message] of [[new Response(null, { status: 503 }), 'TIER4_HTTP_503'],
    [rows(2, 2), 'INVALID_RESULT'], [{ rows: 'bad' }, 'INVALID_RESULT'], [[], 'TIER4_INVALID_INPUT']]) {
    const { options } = remote(t, [rows(0, 1), rows(1, 1), page], { snapshot: {} });
    await assert.rejects(runAutonomousScrubAndPublish({ ...options, limit: 1 }), { message, scrubCounts });
  }
});

test('로컬 기본 호출은 기존 키와 한도를 유지하고 다중 조회는 짧은 배치에서 끝난다', async () => {
  const callEdgeRpc = () => true;
  const single = await runScrubVerification({ queryRows: () => rows(0, 3), callEdgeRpc, limit: 2 });
  assert.deepEqual(single, { ok: true, dryRun: false, scanned: 2, verified: 2, excluded: 0, failed: 0 });
  const pages = [rows(0, 2), [sensitive], rows(2, 2)];
  const result = await runScrubVerification({ queryRows: () => pages.shift(), callEdgeRpc, limit: 2, maxBatches: 5 });
  assert.deepEqual(result, { ok: true, dryRun: false, scanned: 3, verified: 2, excluded: 1, failed: 0, batches: 2 });
  assert.equal(pages.length, 1);
});

test('로컬 다중 조회도 중복 키와 시한을 확인하며 잘못된 시한은 6분으로 대체한다', async () => {
  for (const timeBudgetMs of [0, -1, NaN, Infinity, '5']) {
    let n = 0;
    const result = await runScrubVerification({ limit: 1, maxBatches: 20, timeBudgetMs, clock: () => n * 180_000,
      queryRows: () => rows(n++, 1), callEdgeRpc: () => true });
    assert.deepEqual([n, result.batches], [2, 2]);
  }
  let reads = 0;
  const result = await runScrubVerification({ limit: 1, maxBatches: 3,
    queryRows: () => { reads++; return rows(0, 1); }, callEdgeRpc: () => true });
  assert.deepEqual([reads, result.batches], [2, 1]);
});

test('잘못된 한도와 배치 수는 조회 전에 거부한다', async () => {
  for (const run of [runScrubVerification, runAutonomousScrubAndPublish]) {
    await assert.rejects(run({ limit: 501 }), { name: 'RangeError', message: 'INVALID_LIMIT' });
    for (const maxBatches of [0, 21, 1.5, '2', NaN]) {
      await assert.rejects(run({ maxBatches }), { name: 'RangeError', message: 'INVALID_MAX_BATCHES' });
    }
  }
  for (const value of ['0', '21', '1.5', '2e0']) assert.equal(await main(['--배치', value]), 2);
});

test('CLI는 원격 기본 6배치와 지정 상한을 따르고 로컬에도 --배치를 전달한다', async t => {
  const credentials = { ...env, SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, SUPABASE_ACCESS_TOKEN: 'test' };
  for (const [flags, count] of [[[], 6], [['--배치', '2'], 2]]) {
    const { options, reads } = remote(t, Array.from({ length: 7 }, (_, i) => rows(i, 1)));
    const logs = [];
    assert.equal(await main(['--원격rpc', '--한도', '1', '--json', ...flags], {
      ...options, env: credentials, log: line => logs.push(JSON.parse(line)),
    }), 0);
    assert.deepEqual([reads.length, logs[0].batches], [count, count]);
  }
  const dir = temporaryDir(t);
  for (const flags of [[], ['--배치', '20']]) {
    const logs = [];
    assert.equal(await main(['--드라이런', '--json', ...flags], { root: dir, homeDir: dir, env: credentials,
      fetchImpl: async () => Response.json(rows(0, 1)), log: line => logs.push(JSON.parse(line)) }), 0);
    assert.equal(logs[0].batches, flags.length ? 1 : undefined);
  }
});

function refreshContext(t, options) {
  const root = temporaryDir(t);
  fs.writeFileSync(path.join(root, 'tier4-drain.json'), JSON.stringify({ url, serviceRoleKey: key }));
  return { p: { root, cred: root, sovereign: options.outDir }, env, now: () => nowMs, fetchImpl: options.fetchImpl };
}

test('sovereign-refresh는 설정한 배치 상한과 누적 건수를 보고한다', async t => {
  const { options, reads, snapshots } = remote(t, [rows(0, 500), [...rows(500, 499), sensitive], rows(999, 1)]);
  const result = await sovereignRefresh({ ...refreshContext(t, options), scrubMaxBatches: 2 });
  assert.deepEqual(result, { status: 'ok', code: 'AUTONOMOUS_NO_ACTIVE_MODELS',
    detail: { active: 0, scanned: 1000, verified: 999, excluded: 1, batches: 2 } });
  assert.deepEqual([reads, snapshots], [[500, 500], [1000]]);
});

test('sovereign-refresh는 설정한 스크럽 시한에 맞춰 리허설을 시작한다', async t => {
  const { options, reads, snapshots } = remote(t, [rows(0, 500), rows(500, 1)]);
  t.mock.method(Date, 'now', () => nowMs + reads.length * 50);
  const result = await sovereignRefresh({ ...refreshContext(t, options), scrubTimeBudgetMs: 50 });
  assert.equal(result.detail.batches, 1);
  assert.deepEqual([reads, snapshots], [[500], [500]]);
});

test('sovereign-refresh는 둘째 배치에서 거절된 행까지 기존 실패 보고에 합산한다', async t => {
  const { options, snapshots } = remote(t, [rows(0, 500), [sensitive, ...rows(500, 1)]],
    { applyStatus: id => id === '500' ? 400 : 200 });
  const result = await sovereignRefresh(refreshContext(t, options));
  assert.deepEqual(result, { status: 'failed', code: 'AUTONOMOUS_SCRUB_FAILED',
    detail: { reason: 'SCRUB_PARTIAL_FAILED', scanned: 502, verified: 500, excluded: 1, failed: 1, expired: 0 } });
  assert.deepEqual(snapshots, []);
});

function records(dir) {
  return fs.readdirSync(dir).filter(file => /^seg-.*\.jsonl$/.test(file))
    .flatMap(file => fs.readFileSync(path.join(dir, file), 'utf8').trim().split('\n').map(line => JSON.parse(line)));
}

test('확정된 이름과 날짜 규칙은 결과와 보상만 기록하고 중복 판정은 생략한다', async t => {
  const spool = temporaryDir(t), row = { platform: 'instagram', lang: 'mn' };
  const cases = [['name_rule', 'sent'], ['date_rule', 'hold'], ['mongolian_name_auto', 'ignored'],
    ['mongolian_date_auto', 'failed'], ['multilingual_name_auto', 'unknown_unresolved'],
    ['korean_birthday_name_auto', 'deleting_unknown_unresolved'], ['rule', 'sent'], ['rule', 'ignored']];
  for (const [source, status] of cases) {
    const fields = { source, status, model: 'deterministic:' + source, executionLayer: 'L0_CODE' };
    const key = source + '-' + status;
    assert.equal((await comments.포집댓글결과(key, row, {}, fields, spool)).ok, true);
    assert.deepEqual(await comments.포집댓글판정(key, row, {}, fields, {}, spool),
      { ok: true, skipped: true, reason: 'covered_by_comment_outcome' });
  }
  const all = records(spool);
  assert.equal(all.length, cases.length * 2);
  assert.equal(all.filter(r => r.provider === 'internal-comment-outcome').length, cases.length);
  assert.equal(all.filter(r => r.reward_id).length, cases.length);
  assert.ok(!all.some(r => r.provider === 'internal-comment-rule'));
});

test('사전 무시, 안전 판정, 모델 판정, 결과 저장 재시도는 기존 판정을 남긴다', async t => {
  const spool = temporaryDir(t);
  const cases = [
    [{ status: 'ignored', reason: 'self_comment' }, { action: 'ignore' }],
    [{ source: 'rule', status: 'ignored', reason: 'self_comment' }, { action: 'ignore' }],
    [{ source: 'rule', status: 'escalated' }],
    [{ source: 'rule', status: 'spam_deleted' }],
    [{ source: 'rule', status: 'hold', reason: 'spam_suspect' }],
    [{ source: 'claude-comment-triage', status: 'sent' }],
    [{ source: 'name_rule', status: 'sent', model: 'claude' }],
    [{ source: 'date_rule', status: 'sent', executionLayer: 'L2_SYSTEM2_LLM' }],
    [{ source: 'rule', status: 'failed', reason: 'triage_save_retry' }],
    [{ source: 'rule', status: 'pending' }],
  ];
  for (const [i, [fields, pre]] of cases.entries()) {
    assert.equal((await comments.포집댓글판정('key-' + i, {}, {}, fields, pre, spool)).ok, true);
  }
  const traces = records(spool);
  const triage = 'fluency.sns_comment.triage', safety = 'guard.sns_comment.safety';
  const rule = 'internal-comment-rule', model = 'claude-comment-triage';
  assert.deepEqual(traces.map(r => [r.provider, r.taskSignature, r.chosenAction.verdict]), [
    [rule, triage, 'ignore'], [rule, triage, 'ignore'],
    [rule, safety, 'escalated'], [rule, safety, 'spam_deleted'], [rule, safety, 'spam_suspect'],
    [model, triage, 'auto_reply'], [model, triage, 'auto_reply'], [model, triage, 'auto_reply'],
    [rule, triage, 'ignore'], [rule, triage, 'ignore'],
  ]);
  assert.equal(traces[0].chosenAction.reasonCode, 'self_comment');
  assert.equal(traces[1].chosenAction.reasonCode, 'self_comment');
});
