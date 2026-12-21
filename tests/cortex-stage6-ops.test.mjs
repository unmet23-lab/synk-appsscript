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
import guard from '../tools/lib/검수고유진단.js';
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

const p1 = 'guard.review.p1_resolved', p0 = 'guard.review.p0_resolved';
const choices = ['resolved', 'unresolved'];
const base = { category: 'quality', truncated: false, findingCount: 1 };
const full = { ...base, enforce: false, passed: true };
const post = { platform: 'youtube', format: 'youtube-shorts' };
const tasteRule = { ...bridge.sovereignInput('marketing.post_perf.ad_watch_72h', { ...post, horizon: 'ad_watch_72h' },
  'choice', ['poor', 'fair', 'good']), outcome: 'GRADUATED', promotable: true, label: 'good', confidence: 0.91 };
const guardRule = n => ({
  engine: 'SYNK-Guard-1', task: p1, questionType: 'choice', choices,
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

test('Guard는 12월 19일 두 키를 실제 브리지로 전체 특징 다음에 정확히 대조한다', async () => {
  const pack = policy([guardRule(1), guardRule(2)]);
  for (const findingCount of [1, 2]) {
    const calls = [];
    const 연결 = { tryDecideChoice(input) { calls.push(input); return bridge.tryDecideChoice(input); } };
    const hit = await guard.검수고유예측({ ...pack, ...full, findingCount, 연결, 메모: '원문' });
    assert.deepEqual(hit, { ok: true, provider: 'synk-sovereign', task: p1, verdict: 'resolved', confidence: 1,
      matchedVariant: 'base', features: { ...base, findingCount } });
    assert.deepEqual(calls.map(x => x.sovereignState), [{ task: p1, ...full, findingCount }, { task: p1, ...base, findingCount }]);
    for (const input of calls) {
      assert.deepEqual([input.provider, input.dataClass, input.allowPaid, input.choices],
        ['synk-sovereign', 'public_non_pii', false, choices]);
    }
    assert.equal(bridge.sovereignInput(p1, hit.features, 'choice', choices).featureKey, guardRule(findingCount).featureKey);
  }
  assert.equal((await guard.검수고유예측({ ...pack, ...full, truncated: true })).fallback, true);
  assert.equal((await guard.검수고유예측({ ...pack, ...full, env: { SYNK_SOVEREIGN_ENGINE: 'off' } })).fallback, true);
});

test('Guard 전체 키가 우선이고 P0도 허용하며 잘못된 과업, 제공자, 신뢰도, 예외는 자문을 내지 않는다', async () => {
  const rule = { ...guardRule(1), ...bridge.sovereignInput(p0, full, 'choice', choices), label: 'unresolved', confidence: 0.25 };
  const pack = policy([rule, { ...guardRule(1), task: p0 }]);
  const hit = await guard.검수고유예측({ ...pack, task: p0, ...full });
  assert.deepEqual([hit.verdict, hit.confidence, hit.matchedVariant, hit.features], ['unresolved', 0.25, 'full', full]);
  let called = 0;
  const 연결 = { tryDecideChoice() { called++; throw Error('offline'); } };
  assert.deepEqual(await guard.검수고유예측({ task: 'guard.invalid', 연결 }), { ok: false, fallback: true, reason: 'INVALID_TASK' });
  assert.equal((await guard.검수고유예측({ ...full, category: 'private@example.org', 연결 })).fallback, true);
  assert.equal(called, 0);
  assert.equal((await guard.검수고유예측({ ...full, 연결 })).fallback, true);
  for (const patch of [{ ok: 1 }, { provider: 'other' }, { choice: 'pass' },
    ...[0, -1, 1.1, NaN, Infinity, undefined, '1'].map(confidence => ({ confidence }))]) {
    const answer = await guard.검수고유예측({ ...full, 연결: { tryDecideChoice: async () =>
      ({ ok: true, choice: 'resolved', provider: 'synk-sovereign', confidence: 1, ...patch }) } });
    assert.equal(answer.fallback, true);
  }
});

function review(검토입력해시 = 'a'.repeat(64)) {
  return { 통과: true, 사유: [], 증명: { 검토입력해시, 정책: { 등급: '일상' },
    사슬: ['check', 'check-r2'], 최종파일: [{ 경로: 'source.js', 내용: 'private source' }] },
    다시: [{ 대상: [{ 등급: 'P1', 풀림: true, 메모: 'private memo' }] }] };
}

test('통과 사슬을 읽어 보조 진단만 더하고 미해결 예측도 기존 증명, 사유와 통과를 바꾸지 않는다', async t => {
  const statsFile = path.join(temp(t), 'telemetry', 'stats.json');
  const env = { SYNK_GUARD_ADVISORY_STATS: statsFile };
  const result = review();
  for (const verdict of choices) {
    const chain = verdict === 'resolved' ? result : review('b'.repeat(64));
    const before = structuredClone(chain);
    const pack = policy([{ ...guardRule(1), label: verdict }]);
    const answer = await guard.통과패치자문(chain, { ...pack, env });
    const { 고유진단, ...rest } = answer;
    assert.deepEqual(chain, before);
    assert.deepEqual(rest, before);
    assert.deepEqual(고유진단, { engine: 'SYNK-Guard-1', task: p1, verdict, confidence: 1,
      matchedActual: verdict === 'resolved', matchedVariant: 'base' });
    assert.match(guard.검수자문보고줄(answer), /^- SYNK-Guard-1 자문: [^\n]+$/);
  }
  const stats = guard.읽기검수자문통계({ statsFile });
  assert.deepEqual([stats.total, stats.hits, stats.misses], [2, 1, 1]);
  assert.deepEqual(stats.byTask[p1], { total: 2, hits: 1, misses: 1 });
  assert.equal(stats.lastReviewName, 'check-r2');
  const saved = fs.readFileSync(statsFile, 'utf8');
  assert.doesNotMatch(saved, /private|source.js|메모|검토입력해시|review_resolved|a{64}|b{64}/);
  assert.deepEqual(JSON.parse(saved).recordedKeys, ['a', 'b'].map(c =>
    sha256Hex(`${p1}|review_resolved:check-r2:${c.repeat(64)}`).slice(0, 24)));
  const repeat = { ...policy([guardRule(1)]), env };
  for (let i = 0; i < 3; i++) {
    const answer = await guard.통과패치자문(result, repeat);
    assert.equal(answer.고유진단.verdict, 'resolved');
    assert.deepEqual(guard.읽기검수자문통계({ statsFile }), stats);
  }
  assert.equal(fs.readFileSync(statsFile, 'utf8'), saved);
  const failedStats = await guard.통과패치자문(result, { ...policy([guardRule(1)]), env: { SYNK_GUARD_ADVISORY_STATS: path.dirname(statsFile) } });
  assert.equal(failedStats.고유진단.matchedActual, true);
  const 연결 = { tryDecideChoice() { throw Error('offline'); } };
  for (const options of [policy([]), { 연결 }]) {
    const unchanged = await guard.통과패치자문(result, { ...options, env });
    assert.equal(unchanged, result);
    assert.equal(guard.검수자문보고줄(unchanged), '');
  }
  let calls = 0;
  for (const invalid of [{ ...result, 통과: false, 사유: ['blocked'] }, { ...result, 다시: [] },
    { ...result, 다시: [{ 대상: [{ 등급: 'P2', 풀림: true }, { 등급: 'P1', 풀림: false }] }] },
    { ...result, 증명: { ...result.증명, 사슬: ['check'] } }]) {
    const answer = await guard.통과패치자문(invalid, { env, 연결: { tryDecideChoice() { calls++; } } });
    assert.equal(answer, invalid);
    assert.equal(guard.검수자문보고줄(answer), '');
  }
  assert.equal(calls, 0);
  assert.deepEqual(guard.읽기검수자문통계({ statsFile }), stats);
});

test('자문 통계는 같은 키를 한 번만 기록하고 최근 128개만 내부에 보관한다', t => {
  const statsFile = path.join(temp(t), 'guard-advisory.json');
  const record = dedupeKey => guard.기록검수자문적중({
    task: p1, predicted: 'resolved', actual: 'resolved', confidence: 1, statsFile, dedupeKey,
  });
  const key = 'a'.repeat(16);
  assert.deepEqual(record(key), { recorded: true });
  const saved = fs.readFileSync(statsFile, 'utf8');
  assert.deepEqual(record(key), { recorded: false, duplicate: true });
  assert.equal(fs.readFileSync(statsFile, 'utf8'), saved);
  const stats = guard.읽기검수자문통계({ statsFile });
  assert.deepEqual(JSON.parse(saved), { ...stats, recordedKeys: [key] });
  assert.equal('recordedKeys' in stats, false);
  for (const bad of ['', 'a'.repeat(15), 'a'.repeat(65), 'A'.repeat(16), [key], 1234567890123456]) {
    assert.deepEqual(record(bad), { recorded: false });
  }
  assert.equal(fs.readFileSync(statsFile, 'utf8'), saved);

  // 키가 없던 구판을 갱신한 뒤 64자리 키로 채워 종전 8192바이트 제한도 넘긴다.
  write(statsFile, stats);
  assert.deepEqual(guard.읽기검수자문통계({ statsFile }), stats);
  assert.deepEqual(record(null), { recorded: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(statsFile, 'utf8')).recordedKeys, []);
  const keys = Array.from({ length: 129 }, (_, i) => sha256Hex(String(i)));
  for (const k of keys) assert.deepEqual(record(k), { recorded: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(statsFile, 'utf8')).recordedKeys, keys.slice(1));
  assert.deepEqual(record(keys[1]), { recorded: false, duplicate: true });
  assert.deepEqual(record(keys[0]), { recorded: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(statsFile, 'utf8')).recordedKeys, [...keys.slice(2), keys[0]]);
  assert.equal(guard.읽기검수자문통계({ statsFile }).total, 132);

  for (const recordedKeys of [null, key, [key, key], ['invalid'], [[key]], keys]) {
    write(statsFile, { ...stats, recordedKeys });
    assert.equal(guard.읽기검수자문통계({ statsFile }), null);
    assert.deepEqual(record(key), { recorded: false });
  }
  write(statsFile, saved.padEnd(16385));
  assert.equal(guard.읽기검수자문통계({ statsFile }), null);
});

test('자문 통계는 시험 경로가 없으면 생략하고 과업별 적중률만 건강 점검에 노출한다', t => {
  const dir = temp(t), statsFile = path.join(dir, 'stats.json');
  const options = { task: p0, predicted: 'resolved', actual: 'resolved', confidence: 1, reviewName: 'check-r2' };
  const paths = savePolicy(dir, []);
  assert.deepEqual(guard.기록검수자문적중({ ...options, env: { NODE_TEST_CONTEXT: 'test', XDG_STATE_HOME: dir } }),
    { recorded: false, skipped: true });
  assert.equal('guardAdvisory' in engines.고유엔진건강점검(paths), false);
  const check = () => engines.고유엔진건강점검({ ...paths, guardAdvisoryStatsFile: statsFile });
  assert.equal(check().guardAdvisory, null);
  assert.equal(guard.기록검수자문적중({ ...options, statsFile }).recorded, true);
  guard.기록검수자문적중({ ...options, task: p1, statsFile, predicted: 'unresolved', reviewName: 'secret@example.org' });
  assert.equal(guard.기록검수자문적중({ ...options, task: '__proto__', statsFile }).recorded, false);
  const before = fs.readFileSync(statsFile, 'utf8');
  const stats = guard.읽기검수자문통계({ statsFile });
  assert.equal(stats.schema, 'synk-guard-advisory/v1');
  assert.deepEqual(stats.byTask, { [p0]: { total: 1, hits: 1, misses: 0 }, [p1]: { total: 1, hits: 0, misses: 1 } });
  assert.doesNotMatch(before, /secret/);
  assert.deepEqual(check().guardAdvisory, { total: 2, hits: 1, misses: 1, hitRate: 0.5 });
  assert.equal(fs.readFileSync(statsFile, 'utf8'), before);
  const folder = process.platform === 'win32' ? 'SYNK' : 'synk';
  write(path.join(dir, folder, 'cortex-native', 'telemetry', 'guard-advisory.json'), before);
  assert.deepEqual(guard.읽기검수자문통계({ env: { LOCALAPPDATA: dir, XDG_STATE_HOME: dir } }), stats);
  for (const data of ['{', { ...stats, hits: -1 }, { ...stats, byTask: {} }]) {
    write(statsFile, data);
    assert.equal(guard.읽기검수자문통계({ statsFile }), null);
    assert.equal(check().guardAdvisory, null);
    assert.equal(check().status, 'idle');
  }
  if (process.platform !== 'win32') {
    write(statsFile, before);
    const link = path.join(dir, 'link');
    fs.symlinkSync(dir, link, 'dir');
    const redirected = path.join(link, 'stats.json');
    assert.equal(guard.읽기검수자문통계({ statsFile: redirected }), null);
    assert.equal(guard.기록검수자문적중({ ...options, statsFile: redirected }).recorded, false);
    assert.equal(fs.readFileSync(statsFile, 'utf8'), before);
  }
});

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
  const result = await retirement(reader({ reads: [3, 0, 1, 0, 0, 0, 7], gaps: [0, 1] }), complete, () => false, archive, fixedClock);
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
  const active = await retirement(reader({ gaps: [0, 4, 6] }), complete, () => false,
    archive.filter(w => w.from !== start + 4 * day), fixedClock);
  assert.deepEqual(active.diagnostics.logExpiredGaps, { hasGaps: true, reason: 'ACTIVE_LOG_GAPS', expired: 1, active: 2 });
  assert.equal(active.log.gaps, 3);
  assert.equal(active.decision, 'HOLD');
  const ready = await retirement(reader(), complete, () => false, archivedDays, fixedClock);
  assert.deepEqual([ready.decision, exitFor(ready), ready.usageClear, ready.diagnostics.logExpiredGaps.hasGaps],
    ['REVIEW', 0, true, false]);
  assert.deepEqual(ready.diagnostics.fallbackBlockers, []);
  assert.equal((await retirement(reader(), complete, () => true, archivedDays, fixedClock)).decision, 'HOLD');
});

test('관측 시작 직전까지 영수증이 있으면 초반 이틀 공백은 보관 중 누락으로 본다', async () => {
  const archivedWindows = [
    { from: start - day, to: start, ...logsOK },
    ...archivedDays.slice(2),
  ];
  const result = await retirement(reader({ gaps: [0, 1] }), complete, () => false, archivedWindows, fixedClock);
  assert.equal(result.decision, 'HOLD');
  assert.deepEqual(result.diagnostics.logExpiredGaps, {
    hasGaps: true, reason: 'ACTIVE_LOG_GAPS', expired: 0, active: 2,
  });
});

test('보류 원인은 완료된 UTC 14일만으로 분류하고 증빙 부족이나 폴백 한 번도 통과시키지 않는다', async () => {
  const evidence = [{ ...complete[0], date: iso(due).slice(0, 10), fallback: 1 },
    { ...complete[14], coveredSeconds: 86399 }, complete[28]];
  const r = await retirement(reader(), { evidence, logWindows: archivedDays }, () => false, [], fixedClock);
  assert.equal(r.usageClear, false);
  assert.equal(exitFor(r), 1);
  assert.deepEqual(r.diagnostics.fallbackBlockers.map(x => [x.source, x.reason]), [
    [sources[0], 'NO_EVIDENCE'], [sources[1], 'UNDER_24H_CONTINUOUS_UPTIME'], [sources[2], 'INSUFFICIENT_14_DAYS'],
  ]);
  const one = { ...complete[0], fallback: 1 };
  for (const rows of [[one], [one, ...complete.slice(1)]]) {
    const used = await retirement(reader(), rows, () => false, archivedDays, fixedClock);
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

// ── 6단계 마무리 배선: 검수묶음 확인 · 집계의 SYNK-Guard-1 자문, 건강 점검 단위의 telemetry 쓰기 자리 ──
const repoRoot = path.resolve(import.meta.dirname, '..');
const reviewTool = path.join(repoRoot, 'tools', '검수묶음.mjs');
const reviewAnswer = ({ prompt, model, thinking, 설정 }, findings = []) => {
  const m = 설정?.모델 || model, e = 설정?.추론 || thinking || 'high';
  // 정본 아스트라 GPT 호출은 공식 CLI 시작 배너로 실제 모델을 증명한다(검수묶음.test.js의 가짜 call과 같다)
  const banner = /^gpt-6\.3-astra$/i.test(String(m || '')) ? { 모델확인: 'cli-banner', 모델배너: `model: ${m}\nreasoning effort: ${e}` } : {};
  const endMarker = /자료 끝 표식: (\S+)\s*$/.exec(prompt)[1];
  const seen = [...prompt.matchAll(/^### \[([^\]]+)\]/gm)].map(m => m[1]);
  const targets = [...prompt.matchAll(/^- \[(Q\d+)\]/gm)].map(m => ({ id: m[1], resolved: true, note: '고친 diff에서 확인' }));
  return { text: JSON.stringify({ findings, ...(targets.length ? { targets } : {}), seen,
    coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker }), ...banner };
};
function isolatedGit(t) {
  const saved = { ...process.env };
  t.after(() => { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); });
  for (const k of Object.keys(process.env)) if (/^GIT_/.test(k)) delete process.env[k];
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  Object.assign(process.env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-review-test-no-global-config'),
    GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid' });
}

test('검수묶음 확인 CLI는 활성 Guard 팩이 있을 때만 고유진단을 붙이고 통과 · 사유 · 증명 · 다시와 종료 코드는 그대로 둔다', async t => {
  isolatedGit(t);
  const { execFileSync, spawnSync } = await import('node:child_process');
  const api = await import(pathToFileURL(reviewTool));
  const dir = temp(t), repo = path.join(dir, 'repo');
  fs.mkdirSync(repo);
  const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'core.autocrlf=false', ...a], { encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  write(path.join(repo, 'a.js'), 'export const a = 1;\n');
  git('add', '-A'); git('commit', '-q', '-m', '바탕');
  const 바탕 = git('rev-parse', 'HEAD').trim();
  write(path.join(repo, 'a.js'), 'export const a = 2;\n');
  const 몫 = () => ({ 주간: 0.9 });
  const first = await api.준비하기({ 이름: 'guard-first', 폴더: path.join(dir, 'first'), 저장소: repo, 종류: '백엔드', 바탕 });
  await api.GPT보내기(first.폴더, first.목록, { call: async a => reviewAnswer(a, [{ grade: 'P1', location: 'a.js:1',
    quote: 'a = 2', problem: '부르는 곳이 1을 기대한다', fix: '부르는 곳도 고친다' }]), 몫 });
  api.지적표고치기(first.폴더, 표 => api.처리하기(표, ['GA1=반영']));
  write(path.join(repo, 'a.js'), 'export const a = 3;\n');
  const again = await api.다시하기({ 이름: 'guard-again', 폴더: path.join(dir, 'again'), 앞: first.폴더 });
  await api.GPT보내기(again.폴더, again.목록, { call: async a => reviewAnswer(a), 몫 });
  const expected = api.검수확인(again.폴더);
  assert.equal(expected.통과, true);
  assert.equal(expected.다시[0].대상[0].풀림, true);

  const statsFile = path.join(dir, 'telemetry', 'guard-advisory.json');
  const cli = (args, rules) => {
    const paths = savePolicy(fs.mkdtempSync(path.join(dir, 'pack-')), rules);
    const env = { ...process.env, SYNK_SOVEREIGN_MANIFEST_PATH: paths.manifestPath, SYNK_SOVEREIGN_PACK_PATH: paths.packPath,
      SYNK_GUARD_ADVISORY_STATS: statsFile,
      // 확인의 기존 학습 스풀도 시험 폴더에만 쓴다 — 홈 원장 스풀을 건드리지 않는다
      SYNK_LEARNING_SPOOL_DIR: path.join(dir, 'spool'), SYNK_TIER4_SPOOL_DIR: path.join(dir, 'spool') };
    delete env.NODE_TEST_CONTEXT;
    delete env.SYNK_SOVEREIGN_ENGINE;
    return spawnSync(process.execPath, [reviewTool, ...args], { cwd: repoRoot, env, encoding: 'utf8' });
  };
  const plain = cli(['확인', again.폴더], []);
  assert.equal(plain.status, 0, plain.stderr);
  const plainOut = JSON.parse(plain.stdout);
  assert.equal('고유진단' in plainOut, false);
  assert.deepEqual(plainOut, JSON.parse(JSON.stringify(expected)));
  assert.equal(guard.읽기검수자문통계({ statsFile }), null);

  const advised = cli(['확인', again.폴더], [guardRule(1)]);
  assert.equal(advised.status, 0, advised.stderr);
  const { 고유진단, ...rest } = JSON.parse(advised.stdout);
  assert.deepEqual(rest, plainOut);
  for (const key of ['통과', '사유', '증명', '다시']) assert.deepEqual(rest[key], plainOut[key], key);
  assert.deepEqual(고유진단, { engine: 'SYNK-Guard-1', task: p1, verdict: 'resolved', confidence: 1, matchedActual: true, matchedVariant: 'base' });
  assert.deepEqual(guard.읽기검수자문통계({ statsFile }).byTask[p1], { total: 1, hits: 1, misses: 0 });

  // 집계는 같은 보고서에 자문 한 줄만 더하고 적중 통계는 다시 세지 않는다
  const report = path.join(again.폴더, '보고.md');
  const plainSum = cli(['집계', again.폴더], []);
  assert.equal(plainSum.status, 0, plainSum.stderr);
  const plainReport = fs.readFileSync(report, 'utf8');
  assert.doesNotMatch(plainReport, /SYNK-Guard-1/);
  const advisedSum = cli(['집계', again.폴더], [guardRule(1)]);
  assert.equal(advisedSum.status, 0, advisedSum.stderr);
  const lines = fs.readFileSync(report, 'utf8').split('\n');
  const at = lines.findIndex(x => x.startsWith('- SYNK-Guard-1 자문:'));
  assert.equal(lines[at], '- SYNK-Guard-1 자문: resolved (신뢰도 100%, 실제 결과와 일치)');
  assert.match(lines[at - 1], /^- 배포 조건.*: 충족$/);
  assert.deepEqual(lines.filter((_, i) => i !== at), plainReport.split('\n'));
  assert.deepEqual(guard.읽기검수자문통계({ statsFile }).byTask[p1], { total: 1, hits: 1, misses: 0 });

  // 막힌 판정은 자문을 부르지 않고 종료 코드 1을 그대로 낸다
  write(path.join(repo, 'a.js'), 'export const a = 4;\n');
  const blocked = cli(['확인', again.폴더], [guardRule(1)]);
  assert.equal(blocked.status, 1);
  const blockedOut = JSON.parse(blocked.stdout);
  assert.equal(blockedOut.통과, false);
  assert.equal('고유진단' in blockedOut, false);
  assert.deepEqual(blockedOut, JSON.parse(JSON.stringify(api.검수확인(again.폴더))));
});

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
