import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { sha256Hex } from '../tools/lib/cortex-common.mjs';
import nativeBridge from '../tools/lib/cortex-native-bridge.cjs';
import { drain, resolveNativeDrainTimeoutMs } from '../tools/원장드레인.mjs';
import { ledgerDrain, 원장드레인도구 } from '../tools/자동화서버/jobs/ledger-drain.mjs';
import bridge from '../tools/lib/판단모델연결.js';
import engines from '../tools/lib/고유엔진점검.js';
import morning from '../tools/아침점검.js';
import { health } from '../tools/자동화서버/jobs/health.mjs';
import { collectFiles } from '../tools/자동화서버/설치.mjs';
import { retirement, targets, sources, exitFor } from '../tools/은퇴판정.mjs';
import scheduling from '../tools/작업실예약.js';
import comments from '../tools/sns댓글소통/lib/워크스페이스.js';

const day = 86400000;
const iso = ms => new Date(ms).toISOString();
const temp = t => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cortex6-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  return file;
}

test('원장드레인은 전체 실행 시한을 단건 RPC 15초와 분리하고 잘못된 설정에는 기본값을 쓴다', async t => {
  const env = { SYNK_LEDGER_DRAIN_TIMEOUT_MS: '420000' };
  assert.equal(resolveNativeDrainTimeoutMs(15_000, {}), 300_000);
  assert.equal(resolveNativeDrainTimeoutMs(15_000, env), 420_000);
  assert.equal(resolveNativeDrainTimeoutMs(15_000, env, 360_000), 360_000);
  assert.equal(resolveNativeDrainTimeoutMs(15_000, env, 1), 20_000);
  assert.equal(resolveNativeDrainTimeoutMs(15_000, { SYNK_LEDGER_DRAIN_TIMEOUT_MS: '55000' }), 55_000);
  assert.equal(resolveNativeDrainTimeoutMs(15_000, env, 900_000), 600_000);
  assert.equal(resolveNativeDrainTimeoutMs(180_000, {}), 365_000);
  for (const value of ['bad', '90000ms', '', '0', '-1', 'Infinity', NaN]) {
    assert.equal(resolveNativeDrainTimeoutMs(15_000, { SYNK_LEDGER_DRAIN_TIMEOUT_MS: value }), 300_000);
    assert.equal(resolveNativeDrainTimeoutMs(15_000, env, value), 300_000);
  }

  const calls = [];
  t.mock.method(nativeBridge, 'runNativeCommand', async ({ cmd, timeoutMs, payload }) => {
    calls.push([cmd, timeoutMs, payload.timeoutMs]);
    return { result: { ok: true }, meta: { engine: 'rust' } };
  });
  const options = { spoolDir: temp(t), url: 'https://example.supabase.co', allowedRefs: ['example'], key: 'dummy' };
  await drain({ ...options, env: {} });
  await drain({ ...options, env });
  await drain({ ...options, env, drainTimeoutMs: 360_000, timeoutMs: 250 });
  assert.deepEqual(calls, [
    ['ledger-drain', 300_000, 15_000], ['ledger-drain', 420_000, 15_000], ['ledger-drain', 360_000, 250],
  ]);
});

function drainJob(t, run) {
  const data = temp(t);
  write(path.join(data, 'ledger-spool', 'seg-1-1.jsonl'), '{}\n');
  return {
    p: { data }, node: process.execPath, drainTool: 원장드레인도구, childEnv: env => env, log() {}, run,
    env: { SYNK_SUPABASE_URL: 'https://example.supabase.co', SYNK_SUPABASE_SERVICE_ROLE_KEY: 'dummy' },
  };
}

test('ledgerDrain은 한 스풀에서 잠금이 두 번 겹쳐도 남은 시한을 넘기고 세 시도의 전송 건수를 합친다', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const calls = [];
  const replies = [
    { code: 1, out: '{"reason":"SPOOL_BUSY","sent":25}' },
    { code: 1, out: '{"reason":"SPOOL_BUSY","drained":43}' },
    { code: 0, out: '{"sent":7}' },
  ];
  const c = drainJob(t, async (_, args, { env, timeoutMs }) => {
    assert.deepEqual(args, [원장드레인도구, '--스풀', path.join(c.p.data, 'ledger-spool'), '--json']);
    calls.push([timeoutMs, env.SYNK_LEDGER_DRAIN_TIMEOUT_MS]);
    now += [100_000, 320_000, 1_000][calls.length - 1];
    return replies.shift();
  });
  c.busyRetryDelays = [0, 0, 0];
  const result = await ledgerDrain(c);
  assert.deepEqual(calls, [[480_000, '420000'], [380_000, '350000'], [60_000, '55000']]);
  assert.deepEqual([result.status, result.code, result.detail.drained], ['ok', null, 75]);
});

test('ledgerDrain은 일반 실패와 시간 초과를 재시도하지 않고 잠금 재시도 소진이나 시한 부족도 실패로 남긴다', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const delays = [];
  let calls = 0;
  const busy = { code: 1, out: '{"reason":"SPOOL_BUSY","sent":2}' };
  let reply = { code: 1, out: '{"reason":"NETWORK"}' };
  const c = drainJob(t, async () => { calls++; return reply; });
  c.sleep = async ms => { delays.push(ms); };
  const check = async (code, attempts, drained) => {
    calls = 0;
    const result = await ledgerDrain(c);
    assert.deepEqual([result.status, result.code, calls, result.detail.drained], ['failed', code, attempts, drained]);
  };
  await check('EXIT_1', 1, null);
  reply = { ...busy, timedOut: true };
  await check('TIMEOUT', 1, 2);
  reply = busy;
  c.deadline = Date.now() + 18_000;
  await check('EXIT_1', 1, 2);
  delete c.deadline;
  await check('EXIT_1', 4, 8);
  assert.deepEqual(delays, [3_000, 8_000, 15_000]);
  // 대기를 시작할 때 여유가 있어도 실제로 깨어났을 때 15초만 남았다면 다시 실행하지 않는다.
  c.deadline = now + 20_000;
  c.sleep = async () => { now += 5_000; };
  await check('EXIT_1', 1, 2);
  assert.equal(now, c.deadline - 15_000);
});

const post = { platform: 'youtube', format: 'youtube-shorts' };
const tasteRule = { ...bridge.sovereignInput('marketing.post_perf.ad_watch_72h', { ...post, horizon: 'ad_watch_72h' },
  'choice', ['poor', 'fair', 'good']), outcome: 'GRADUATED', promotable: true, label: 'good', confidence: 0.91 };
const guardRule = n => ({
  engine: 'SYNK-Guard-1', task: 'guard.review.p1_resolved', questionType: 'choice', choices: ['resolved', 'unresolved'],
  featureKey: `{"category":"quality","truncated":false,"findingCount":${n}}`,
  outcome: 'GRADUATED', promotable: true, label: 'resolved', confidence: 1,
});
function policy(rules, roles = ['guard']) {
  const now = new Date();
  const sovereignPack = Buffer.from(JSON.stringify({ schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE', promotable: true, rules }) + '\n');
  const models = roles.map(prefix => ({
    model_id: 'synk-' + prefix + '-1-pack-v1', role: bridge.sovereignEngines[prefix],
    engine_family: bridge.sovereignFamilies[prefix], task_role: prefix, artifact_sha256: sha256Hex(sovereignPack),
    effective_retrain_due_at: iso(+now + 8 * day),
  }));
  return { now, sovereignPack, sovereignManifest: { schema: 'synk-sovereign-manifest/v1', syncedAt: +now, models } };
}
function savePolicy(dir, rules) {
  const p = policy(rules, ['guard', 'taste']);
  return { now: p.now, manifestPath: write(path.join(dir, 'manifest.json'), p.sovereignManifest),
    packPath: write(path.join(dir, 'pack.json'), p.sovereignPack.toString()) };
}

function morningOptions(dir, { now, manifestPath, packPath, ledgerPath }) {
  const checkedAt = now.toISOString();
  return { now, 점검방: path.join(dir, 'morning'), gitLockLogFile: path.join(dir, 'lock.jsonl'),
    sovereignManifestPath: manifestPath, sovereignPackPath: packPath, sovereignLedgerPath: ledgerPath,
    sovereignStateFile: path.join(dir, 'sent.json'),
    backupHealthFile: write(path.join(dir, 'backup.json'), { schemaVersion: 1, checkedAt,
      components: ['server', 'onedrive'].map(id => ({ id, label: id, status: 'healthy', lastSuccessAt: checkedAt, codes: [] })) }),
    opsStatusFile: write(path.join(dir, 'ops.json'), { schemaVersion: 1, checkedAt, state: 'ok', behind: 0, unpushed: 0, head: 'abc1234' }),
    uptimeSeconds: 7200, skipFieldNoteArchive: true, skipTempSweep: true, skipWorkflowBoardSync: true,
    staleWorktreesCheck: () => [], docHealthCheck: () => [], fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
    실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
    readSnsRemote: async () => ({ appRunning: true, connections: [{ platform: 'youtube', state: 'connected', checkedAt }],
      inbox: [], jobs: { total: 2, overdue: 0, recentFailed: 0 } }) };
}

test('Taste 규칙이 없으면 Guard가 활성화돼도 장부를 열지 않는다. 손상, 누락과 예외도 침묵한다', async t => {
  const dir = temp(t), ledgerPath = write(path.join(dir, 'ledger.jsonl'), post);
  const stat = t.mock.method(fs, 'lstatSync');
  for (const rules of [[], [guardRule(1), { ...tasteRule, outcome: 'CANDIDATE' }], [guardRule(1), { ...tasteRule, promotable: false }]]) {
    const opts = { ...savePolicy(dir, rules), ledgerPath };
    assert.equal(await engines.요약활성Taste예측(opts), null);
    const result = await morning.실행({ ...morningOptions(dir, opts), dryRun: true });
    assert.equal('sovereignTaste' in result, false);
    assert.doesNotMatch(result.text, /SYNK-Taste-1/);
    assert.equal(result.counts.attention, rules.length ? 1 : 0);
  }
  assert.ok(!stat.mock.calls.some(call => call.arguments[0] === ledgerPath));
  const opts = { ...savePolicy(dir, [tasteRule]), ledgerPath };
  const run = extra => engines.요약활성Taste예측({ ...opts, ...extra });
  assert.equal(await run({ env: { SYNK_SOVEREIGN_ENGINE: 'off' } }), null);
  assert.equal(await run({ 연결: { tryDecideChoice() { throw Error('offline'); } } }), null);
  assert.equal(await run({ now: new Date(+opts.now + day + 1) }), null);
  assert.equal(await run({ ledgerPath: ledgerPath + '.none' }), null);
  write(ledgerPath, '{');
  assert.equal(await run(), null);
  write(ledgerPath, post);
  write(opts.packPath, { rules: [tasteRule] });
  assert.equal(await run(), null);
});

test('Taste는 72시간 예상이 맞는 형식이 있을 때 최초 알림 한 줄만 추가하고 평소에는 요약만 돌려준다', async t => {
  const dir = temp(t), paths = savePolicy(dir, [guardRule(1), tasteRule]);
  const other = { ...post, format: 'youtube-video' };
  const ledgerPath = write(path.join(dir, 'ledger.jsonl'), other);
  const sent = [], calls = [];
  const opts = { ...morningOptions(dir, { ...paths, ledgerPath }),
    연결: { tryDecideChoice(input) { calls.push(input); return bridge.tryDecideChoice(input); } },
    sender: async (_, text) => { sent.push(text); return { ok: true }; } };
  const dry = await morning.실행({ ...opts, dryRun: true });
  assert.deepEqual(dry.sovereignTaste, { checked: 1, matched: 0, topItems: [] });
  assert.doesNotMatch(dry.text, /SYNK-Taste-1/);
  const source = [post, { ...post, title: 'private' }, other, { ...other, kind: '화면' }].map(row => JSON.stringify(row)).join('\n');
  write(ledgerPath, source);
  const first = await morning.실행(opts);
  assert.equal(first.sovereign.newlyActivated, true);
  assert.deepEqual(first.attentionIds, ['sovereign-activated']);
  assert.equal(first.sovereignTaste.checked, 2);
  assert.equal(first.sovereignTaste.matched, 1);
  assert.equal(first.sovereignTaste.topItems[0].verdict, 'good');
  assert.equal(sent[0].split('\n').filter(line => line.includes('SYNK-Taste-1')).length, 1);
  const again = await morning.실행(opts);
  assert.deepEqual(again.sovereignTaste, first.sovereignTaste);
  assert.deepEqual([again.sovereign.newlyActivated, again.text, sent.length], [false, '', 1]);
  assert.equal(fs.readFileSync(ledgerPath, 'utf8'), source);
  assert.equal(calls.length, 5);
  for (const req of calls) {
    assert.deepEqual([req.provider, req.allowPaid, req.dataClass], ['synk-sovereign', false, 'public_non_pii']);
    assert.doesNotMatch(JSON.stringify(req.sovereignState), /private/);
  }
});

function healthContext(dir) {
  const p = { repo: path.join(dir, 'repo'), state: path.join(dir, 'state'), exports: path.join(dir, 'exports') };
  p.runs = path.join(p.state, 'runs');
  fs.mkdirSync(p.runs, { recursive: true });
  return { p, node: process.execPath, sys: () => ({}), now: () => Date.parse('2026-12-17T00:10:00Z'),
    childEnv: overrides => overrides, send: async () => ({ ok: true }) };
}

test('health는 실행기와 실제 프로브가 있을 때만 격리된 WAL 내보내기를 실행하고 하루 연속 기록을 보존한다', async t => {
  const c = healthContext(temp(t));
  const script = path.join(c.p.repo, 'tools/worker-loop/wal-telemetry.cjs');
  const clean = { status: 'ok', code: null, detail: { issues: 0 } };
  let calls = 0;
  const at = c.now() - day;
  const row = { date: iso(at).slice(0, 10), source: 'synk-auto-1/wal', firstObservedAtMs: at, lastObservedAtMs: at,
    native: 1, fallback: 0, coveredSeconds: 86400 };
  const run = async (node, args, options) => {
    calls++;
    assert.equal(node, process.execPath);
    assert.deepEqual(args, [script, '--probe']);
    assert.deepEqual(options.env, { SYNK_CORTEX_TELEMETRY_DIR: path.join(c.p.state, 'telemetry', 'wal') });
    assert.equal(options.cwd, c.p.repo);
    return { code: 0, out: JSON.stringify([row]) };
  };
  assert.deepEqual(await health({ ...c, run, p: { ...c.p, repo: '' } }), clean);
  assert.deepEqual(await health({ ...c, run }), clean);
  if (process.platform !== 'win32') {
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.symlinkSync(write(script + '.real', ''), script);
    assert.deepEqual(await health({ ...c, run }), clean);
    fs.unlinkSync(script);
  }
  write(script, '');
  assert.deepEqual(await health(c), clean);
  assert.equal(calls, 0);
  const file = path.join(c.p.exports, 'telemetry', 'synk-auto-1-wal.json');
  for (const coveredSeconds of [86400, 50]) {
    row.coveredSeconds = coveredSeconds;
    assert.deepEqual(await health({ ...c, run }), { ...clean, detail: { issues: 0, walExport: 'ok' } });
    assert.deepEqual(JSON.parse(fs.readFileSync(file)).evidence, [{ ...row, coveredSeconds: 86400 }]);
  }
  assert.equal(calls, 2);
  const minimal = { p: c.p, now: c.now, sys: c.sys, run };
  assert.equal((await health(minimal)).detail.walExport, 'ok');
  assert.equal(calls, 3);
  const bundle = collectFiles();
  assert.ok(bundle.includes('tools/자동화서버/jobs/nightly-qa.mjs'));
  assert.ok(!bundle.includes('tools/worker-loop/wal-telemetry.cjs'));
  assert.ok(!bundle.includes('tools/lib/tier4-read.mjs'));
});

test('health의 WAL 오류는 코드만 남기고 기존 걸림, 알림 실패와 성공 상태를 바꾸지 않는다', async t => {
  const c = healthContext(temp(t));
  write(path.join(c.p.repo, 'tools/worker-loop/wal-telemetry.cjs'), '');
  for (const [run, walExport] of [
    [async () => ({ code: 1 }), 'WAL_PROBE_FAILED'],
    [async () => ({ code: 0, timedOut: true }), 'WAL_PROBE_FAILED'],
    [async () => ({ code: 0, out: '[]' }), 'WAL_TELEMETRY_EMPTY'],
    [async () => { throw Object.assign(Error('private'), { code: 'EROFS' }); }, 'EROFS'],
    [async () => { throw Error('private path'); }, 'WAL_EXPORT_FAILED'],
    [async () => { throw Error('PRIVATE_DATA'); }, 'WAL_EXPORT_FAILED'],
  ]) {
    assert.deepEqual(await health({ ...c, run }), { status: 'ok', code: null, detail: { issues: 0, walExport } });
  }
  const sys = () => ({ diskTotal: 1e11, diskFree: 1 });
  for (const ok of [true, false]) {
    const send = async () => ({ ok });
    const result = await health({ ...c, sys, send, run: async () => ({ code: 1 }) });
    assert.deepEqual(result, { status: ok ? 'ok' : 'failed', code: ok ? 'NOTIFIED' : 'SEND_FAILED',
      detail: { issues: 1, walExport: 'WAL_PROBE_FAILED' } });
  }
});

const start = Date.parse('2026-12-13T00:00:00Z'), due = start + 7 * day;
const complete = sources.flatMap(source => Array.from({ length: 14 }, (_, i) => ({
  source, date: iso(due - (i + 1) * day).slice(0, 10), native: 1, fallback: 0, coveredSeconds: 86400,
})));
const fixedClock = { clock: () => 0 };
const logsOK = { events: 24, hours: 24, denied: 0, errors: 0 };
const archivedDays = Array.from({ length: 6 }, (_, i) => ({
  from: start + i * day, to: start + (i + 1) * day, ...logsOK,
}));
function reader({ reads = [], gaps = [] } = {}) {
  const tables = targets.map((table_reg, i) => ({
    table_reg, started_at: iso(start), due_at: iso(due), stats_reset_valid: true, track_counts_on: true,
    read_delta: reads[i] ?? 0, write_delta: 0, non_owner_grant_leaks: 0, quarantine_active: true, drop_eligible: !reads[i],
  }));
  return {
    query: async () => [{ status: { checked_at: iso(due), tables, all_drop_eligible: !reads.some(Boolean) } }],
    logs: async (_, from) => from < due - day || gaps.includes((from - start) / day)
      ? { ...logsOK, events: 0, hours: 0 } : logsOK,
  };
}

test('은퇴 진단은 보관 전 만료와 현재 누락을 구분하고 활성 Drive 표를 은퇴 대상에 섞지 않는다', async () => {
  const archive = archivedDays.slice(1);
  const result = await retirement(reader({ reads: [3, 0, 1, 0, 0, 0, 7], gaps: [0, 1] }), complete, archive, fixedClock);
  assert.deepEqual([result.decision, exitFor(result), result.reviewOnly], ['HOLD', 1, true]);
  assert.deepEqual(result.retainActiveTables, [targets[6]]);
  assert.deepEqual(result.diagnostics.retiredNonZeroReads, [
    { table: targets[0], reads: 3, writes: 0, seqScanDelta: null, idxScanDelta: null, readPattern: 'none' },
    { table: targets[2], reads: 1, writes: 0, seqScanDelta: null, idxScanDelta: null, readPattern: 'none' },
  ]);
  assert.deepEqual([result.log.gaps, result.log.restored], [1, 5]);
  assert.deepEqual(result.diagnostics.logExpiredGaps, {
    hasGaps: true, reason: 'PRE_ARCHIVER_RETENTION_EXPIRED', expired: 1, active: 0,
  });
  const active = await retirement(reader({ gaps: [0, 4, 6] }), complete,
    archive.filter(w => w.from !== start + 4 * day), fixedClock);
  assert.deepEqual(active.diagnostics.logExpiredGaps, { hasGaps: true, reason: 'ACTIVE_LOG_GAPS', expired: 1, active: 2 });
  assert.equal(active.log.gaps, 3);
  assert.equal(active.decision, 'HOLD');
  const ready = await retirement(reader(), complete, archivedDays, fixedClock);
  assert.deepEqual([ready.decision, exitFor(ready), ready.usageClear, ready.diagnostics.logExpiredGaps.hasGaps],
    ['REVIEW', 0, true, false]);
  assert.deepEqual(ready.diagnostics.fallbackBlockers, []);
});

test('관측 시작 직전까지 영수증이 있으면 초반 이틀 공백은 보관 중 누락으로 본다', async () => {
  const archivedWindows = [
    { from: start - day, to: start, ...logsOK },
    ...archivedDays.slice(2),
  ];
  const result = await retirement(reader({ gaps: [0, 1] }), complete, archivedWindows, fixedClock);
  assert.equal(result.decision, 'HOLD');
  assert.deepEqual(result.diagnostics.logExpiredGaps, {
    hasGaps: true, reason: 'ACTIVE_LOG_GAPS', expired: 0, active: 2,
  });
});

test('보류 원인은 완료된 UTC 14일만으로 분류하고 증빙 부족이나 폴백 한 번도 통과시키지 않는다', async () => {
  const evidence = [{ ...complete[0], date: iso(due).slice(0, 10), fallback: 1 },
    { ...complete[14], coveredSeconds: 86399 }, complete[28]];
  const r = await retirement(reader(), { evidence, logWindows: archivedDays }, [], fixedClock);
  assert.equal(r.usageClear, false);
  assert.equal(exitFor(r), 1);
  assert.deepEqual(r.diagnostics.fallbackBlockers.map(x => [x.source, x.reason]), [
    [sources[0], 'NO_EVIDENCE'], [sources[1], 'UNDER_24H_CONTINUOUS_UPTIME'], [sources[2], 'INSUFFICIENT_14_DAYS'],
  ]);
  const one = { ...complete[0], fallback: 1 };
  for (const rows of [[one], [one, ...complete.slice(1)]]) {
    const used = await retirement(reader(), rows, archivedDays, fixedClock);
    assert.equal(used.decision, 'HOLD');
    assert.equal(used.diagnostics.fallbackBlockers[0].reason, 'FALLBACK_NONZERO');
  }
  await assert.rejects(retirement(reader(), { evidence: [], logWindows: [{}] }), /TIER4_EVIDENCE_INVALID/);
});

const credentials = { email: 'test@example.invalid', password: 'dummy' };
const session = () => Response.json({ csrfToken: 'test-csrf', user: { id: 1 } },
  { headers: { 'set-cookie': 'synk_company_session=test; HttpOnly' } });
const clients = {
  작업실예약: options => new scheduling.Workspace('https://workspace.example', options),
  댓글소통: options => new comments.WorkspaceClient({ origin: 'https://workspace.example', ...options }),
};
test('두 로그인 경로의 기본 재시도 간격은 1초와 3초다', async t => {
  const delays = [];
  t.mock.method(globalThis, 'setTimeout', (callback, ms) => { delays.push(ms); queueMicrotask(callback); });
  for (const create of Object.values(clients)) {
    const instance = create({ fetchImpl: async () => Response.json({}, { status: 503 }) });
    await assert.rejects(instance.login(credentials), { status: 503 });
    assert.deepEqual(delays.splice(0), [1000, 3000]);
  }
});

for (const [name, create] of Object.entries(clients)) {
  function client(sequence, retryDelays = [0, 0]) {
    const calls = [];
    const instance = create({ retryDelays, fetchImpl: async (url, options) => {
      const item = sequence[calls.length];
      calls.push({ url, options });
      if (item instanceof Error) throw item;
      if (typeof item === 'number') return Response.json({}, { status: item });
      return item;
    } });
    return { instance, calls };
  }

  test(name + ' 로그인은 502, 503, 504와 일시적인 네트워크 실패만 두 번까지 다시 시도한다', async () => {
    const reset = Object.assign(new Error('socket'), { code: 'ECONNRESET' });
    for (const error of [502, 503, 504, new TypeError('fetch failed'), new TypeError('fetch failed', { cause: reset })]) {
      const { instance, calls } = client([error, error, session()]);
      assert.deepEqual(await instance.login(credentials), { id: 1 });
      assert.equal(calls.length, 3);
      assert.equal(new Set(calls.map(c => c.options.signal)).size, 3);
      for (const { url, options } of calls) {
        assert.equal(url, 'https://workspace.example/api/login');
        assert.deepEqual([options.method, options.redirect, options.headers.origin], ['POST', 'error', 'https://workspace.example']);
        assert.deepEqual(JSON.parse(options.body), credentials);
      }
      assert.deepEqual([instance.cookie, instance.csrf], ['synk_company_session=test', 'test-csrf']);
    }
    const { instance, calls } = client([502, 503, 504, session()], [0, 0, 0]);
    await assert.rejects(instance.login(credentials), { status: 504 });
    assert.equal(calls.length, 3);
    const timeout = new DOMException('timeout', 'TimeoutError');
    const slow = client([timeout, timeout, session()]);
    await assert.rejects(slow.instance.login(credentials), { name: 'TimeoutError' });
    assert.equal(slow.calls.length, 2);
  });

  test(name + ' 로그인은 4xx, 중단, 세션 누락과 일시적이지 않은 오류를 즉시 반환하고 다른 POST는 재시도하지 않는다', async () => {
    for (const status of [400, 401, 403, 404, 408, 429, 499, 500, 501]) {
      const { instance, calls } = client([status, session()]);
      await assert.rejects(instance.login(credentials), { status });
      assert.equal(calls.length, 1);
    }
    for (const response of [Response.json({ csrfToken: 'token' }),
      Response.json({}, { headers: { 'set-cookie': 'synk_company_session=test' } })]) {
      const { instance, calls } = client([response, session()]);
      await assert.rejects(instance.login(credentials), { code: 'LOGIN_NO_SESSION' });
      assert.equal(calls.length, 1);
    }
    for (const error of [new DOMException('stop', 'AbortError'), new TypeError('invalid URL'),
      new TypeError('fetch failed', { cause: Error('unexpected redirect') })]) {
      const { instance, calls } = client([error, session()]);
      await assert.rejects(instance.login(credentials), e => e === error);
      assert.equal(calls.length, 1);
    }
    const { instance, calls } = client([502, 401, session()]);
    await assert.rejects(instance.login(credentials), { status: 401 });
    assert.equal(calls.length, 2);
    const post = client([503, session()]);
    await assert.rejects(post.instance.post('/api/social/test', {}), { status: 503 });
    assert.equal(post.calls.length, 1);
  });
}

// ── 6단계 마무리 배선: 건강 점검 단위의 telemetry 쓰기 자리 ──
const repoRoot = path.resolve(import.meta.dirname, '..');

test('서버 준비 시 tmpfiles.d가 exports/telemetry에 내보내기 그룹과 2750 권한을 지정한다', () => {
  const script = fs.readFileSync(path.join(repoRoot, 'tools', '자동화서버', '서버준비.sh'), 'utf8');
  const config = /cat > \/etc\/tmpfiles\.d\/synk-auto\.conf\.new <<EOF\r?\n([\s\S]*?)^EOF$/m.exec(script);
  assert.ok(config);
  assert.ok(config[1].split(/\r?\n/).includes('d $ROOT/exports/telemetry 2750 $BASE $EXPORT_GROUP -'));
});

test('건강 점검 단위는 state와 exports/telemetry만 쓰고 repo는 열지 않으며 생성된 단위 파일과 같다', async t => {
  const { spawnSync } = await import('node:child_process');
  const units = await import(pathToFileURL(path.join(repoRoot, 'tools', '자동화서버', '단위만들기.mjs')));
  assert.deepEqual(units.쓰기자리.health, ['exports/telemetry']);
  const service = fs.readFileSync(path.join(repoRoot, 'tools', '자동화서버', 'systemd', 'synk-auto-health.service'), 'utf8');
  assert.equal(service.includes('\r'), false, 'LF 줄끝');
  const rw = service.split('\n').filter(x => x.startsWith('ReadWritePaths='));
  assert.ok(rw.includes('ReadWritePaths=/srv/synk-auto/state /srv/synk-auto/exports/telemetry'));
  assert.equal(rw.some(x => /\/srv\/synk-auto\/repo\b/.test(x)), false);
  assert.equal(units.단위들()['synk-auto-health.service'], service);
  const check = spawnSync(process.execPath, [path.join(repoRoot, 'tools', '자동화서버', '단위만들기.mjs'), '--검사'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(check.status, 0, check.stdout + check.stderr);
});
