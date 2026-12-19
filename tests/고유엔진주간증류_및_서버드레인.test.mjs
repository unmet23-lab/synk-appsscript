// SYNK CORTEX 트랙 3(2026-12-12): 고유 엔진 주간 역증류(tools/고유엔진주간증류.mjs)와
// 서버 드레인 배선(설치.mjs 묶음 · 자격, 서버준비.sh · 목록.json · 단위만들기.mjs, 원장스풀러.js 동적 import 분리, Windows 예약 스크립트).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import bridge from '../tools/lib/cortex-native-bridge.cjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUTO = path.join(REPO, 'tools', '자동화서버');
const TOOL = path.join(REPO, 'tools', '고유엔진주간증류.mjs');
const imp = (rel) => import(pathToFileURL(path.join(REPO, ...rel.split('/'))).href);
const 읽 = (f) => fs.readFileSync(f, 'utf8');
const SECRET = 'sk-SECRET-VALUE-should-never-leak-0123456789';
const RAW = '상담원문비밀문장';

function tmp(t, name) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `synk-refinery-${name}-`));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
function write(f, text) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
const uuid = () => crypto.randomUUID();

/** 스풀 한 줄 — 원문 칸(aiDraftPayload · humanFinalPayload의 자유 글)을 일부러 넣어 둔다 */
const tasteLine = (i) => JSON.stringify({ schema: 'synk-learning-spool/v1', recordKind: 'taste_human_diff', source: 'pairwise', businessUnit: 'CONTENTS', taskSignature: 'taste.pairwise.vote', seed: `t${i}`, trace_id: uuid(), diff_id: uuid(), stateSnapshot: { memo: RAW }, aiDraftPayload: { 원문: RAW }, humanFinalPayload: { 고름: ['a'], 메모: RAW }, rejectedAlternatives: ['b'], candidateActions: ['a', 'b'], tags: [] });
const guardLine = (i) => JSON.stringify({ recordKind: 'decision_trace', source: 'review', businessUnit: 'CORE_OPS', taskSignature: 'guard.review.p0_resolved', executionLayer: 'L2_LLM', provider: 'internal-review-capture', seed: `g${i}`, trace_id: uuid(), stateSnapshot: { transcript: RAW }, candidateActions: [], chosenAction: { ok: true } });
const motifLine = (i) => JSON.stringify({ recordKind: 'decision_trace', source: 'motif', businessUnit: 'CORE_OPS', taskSignature: 'motif.policy.route', executionLayer: 'L0_CODE', provider: 'internal', seed: `m${i}`, trace_id: uuid(), chosenAction: { r: 1 } });

function makeSpool(dir, { taste = 0, guard = 0, motif = 0, deferred = 0, quarantine = 0, bad = 0 } = {}) {
  const lines = [...Array.from({ length: taste }, (_, i) => tasteLine(i)), ...Array.from({ length: guard }, (_, i) => guardLine(i)), ...Array.from({ length: motif }, (_, i) => motifLine(i))];
  // 원문이 시그니처 칸에 들어간 줄 · 깨진 줄
  for (let i = 0; i < bad; i += 1) lines.push(JSON.stringify({ recordKind: 'decision_trace', taskSignature: `${RAW} 010-1234-5678`, seed: `x${i}`, trace_id: uuid(), executionLayer: 'L0_CODE', provider: 'p', businessUnit: 'CORE_OPS', chosenAction: {} }));
  write(path.join(dir, 'seg-1700000000000-1.jsonl'), `${lines.join('\n')}\n{깨진 줄\n`);
  if (deferred) write(path.join(dir, 'deferred', 'seg-1700000000001-1.jsonl'), `{"_spoolHold":{"deferredAt":1}}\n${Array.from({ length: deferred }, (_, i) => tasteLine(100 + i)).join('\n')}\n`);
  if (quarantine) write(path.join(dir, 'quarantine', 'seg-1700000000002-1.jsonl'), `{"_spoolHold":{"quarantinedAt":1}}\n${Array.from({ length: quarantine }, (_, i) => guardLine(100 + i)).join('\n')}\n`);
}

const bundle = (expiresAtMs) => JSON.stringify({ schema: 'synk-sovereign-extraction-batch/v1', bundle_marker: 'synk-distill-bundle/v1', batch_id: 'x', engine: 'SYNK-Taste-1', createdAtMs: expiresAtMs - 86_400_000, expiresAtMs, included: [], excluded: [], stats: {} });

/** 자격이 없는 깨끗한 자식 환경(실제 홈 · 환경 자격을 보지 않는다) */
function cleanEnv(home, extra = {}) {
  const e = { ...process.env, HOME: home, USERPROFILE: home, LOCALAPPDATA: path.join(home, 'local'), ...extra };
  for (const k of ['SYNK_SUPABASE_URL', 'SYNK_SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SYNK_LEARNING_SPOOL_DIR', 'SYNK_AGENT_LOOP_V1', 'SYNK_TIER4_TRACE_V1', 'NODE_TEST_CONTEXT']) if (!(k in extra)) delete e[k];
  return e;
}
function runTool(args, env) {
  // 임시 홈에서도 require 모드로 실행할 수 있도록 검증한 실행 파일만 복사한다.
  if (process.platform === 'win32' && bridge.parseNativeMode(env) === 'require') {
    const pin = bridge.verifyPinnedBinary();
    assert.ok(pin.available, pin.reason);
    const dir = bridge.defaultNativeBinDir({ env });
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(pin.binPath, path.join(dir, path.basename(pin.binPath)));
  }
  return spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8', env, timeout: 180_000 });
}
/** 가짜 자격(네트워크로 가지 않는다 — 드레인 자식은 아래 realish가 늘 --드라이런으로 돌린다) */
const FAKE_CREDS = Object.freeze({ SYNK_SUPABASE_URL: 'https://abcdefgh.supabase.co', SYNK_SUPABASE_SERVICE_ROLE_KEY: SECRET });
/** live 경로 시험용 run — 청소 자식은 실제로 돌리고, 드레인 자식만 --드라이런을 붙여 실제 도구로 돌린다 */
const realish = (m) => (tool, args, opts) => m.runNodeTool(tool, tool === m.DRAIN_TOOL ? [...args.filter((a) => a !== '--드라이런' && a !== '--json'), '--드라이런', '--json'] : args, opts);

// ---------- 고유엔진주간증류.mjs ----------

test('주간증류 GA2: 자격이 없으면 회차 전체가 드라이런 — 스풀 · 번들 · 리포트 어느 파일도 건드리지 않고 엔진별로 원문 없이 집계해 JSON만 낸다', (t) => {
  const d = tmp(t, 'nocred');
  const home = path.join(d, 'home');
  fs.mkdirSync(home, { recursive: true });
  const spool = path.join(d, 'spool'), out = path.join(d, 'out'), bundles = path.join(d, 'bundles');
  makeSpool(spool, { taste: 101, guard: 3, motif: 2, deferred: 4, quarantine: 5, bad: 2 });
  const spoolBefore = fs.readdirSync(spool).map((n) => [n, fs.existsSync(path.join(spool, n)) && fs.statSync(path.join(spool, n)).isFile() ? 읽(path.join(spool, n)) : 'dir']);
  const now = Date.now();
  write(path.join(bundles, 'distill-bundle-old.json'), bundle(now - 25 * 3600_000));
  write(path.join(bundles, 'distill-bundle-fresh.json'), bundle(now + 3600_000));
  write(path.join(bundles, '입력표본.json'), '{"samples":[]}');
  const r = runTool(['--스풀', spool, '--출력', out, '--번들방', bundles, '--json'], cleanEnv(home));
  assert.equal(r.status, 0, r.stderr);
  const rep = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.equal(rep.schema, 'synk-cortex-weekly-refinery/v1');
  assert.deepEqual([rep.dryRun, rep.requestedDryRun, rep.drainMode], [true, false, 'dry_run_no_credentials']);
  assert.equal(rep.steps.drain.credentials, 'none');
  assert.equal(rep.steps.drain.ok, true);
  assert.equal(rep.steps.drain.result.records, 101 + 3 + 2 + 2 + 4, '드라이런은 본 스풀 · deferred만 센다');
  for (const [n, text] of spoolBefore) if (text !== 'dir') assert.equal(읽(path.join(spool, n)), text, n);
  // ② 청소도 드라이런 — 만료 번들은 지우지 않고 셈만
  assert.deepEqual([rep.steps.purge.skipped, rep.steps.purge.reason, rep.steps.purge.wouldRemove], [true, 'dry_run', 1]);
  assert.deepEqual(fs.readdirSync(bundles).sort(), ['distill-bundle-fresh.json', 'distill-bundle-old.json', '입력표본.json']);
  // ④ 리포트 폴더를 만들지 않는다
  assert.equal(fs.existsSync(out), false);
  // ③ 집계
  assert.deepEqual(rep.spool.segments, { active: 1, deferred: 1, quarantine: 1 });
  assert.deepEqual(rep.spool.records, { active: 108, deferred: 4, quarantine: 5 });
  assert.equal(rep.spool.unreadableLines, 1);
  const taste = rep.engines['SYNK-Taste-1'];
  assert.deepEqual([taste.records, taste.deferred, taste.eligibleSamples, taste.minEffectiveSamples, taste.readyForDistillation], [101, 4, 101, 100, true]);
  assert.deepEqual(taste.taskSignatures, { 'taste.pairwise.vote': 105 });
  assert.deepEqual(taste.executionLayers, { L3_HUMAN: 105 });
  const guard = rep.engines['SYNK-Guard-1'];
  assert.deepEqual([guard.records, guard.quarantined, guard.eligibleSamples, guard.progress, guard.readyForDistillation], [3, 5, 3, 0.03, false]);
  assert.deepEqual(guard.executionLayers, { L2_SYSTEM2_LLM: 3 }, '격리 줄은 계층 집계에서 뺀다 · L2_LLM은 DDL 이름으로');
  const motif = rep.engines['SYNK-Motif-Policy-1'];
  assert.deepEqual([motif.eligibleSamples, rep.engines['SYNK-Fluency-1'].eligibleSamples], [2, 0]);
  assert.deepEqual(motif.taskSignatures, { unregistered: 2 }, '정본에 없는 시그니처는 이름 없이 고정 버킷으로만 센다');
  assert.deepEqual(rep.readyEngines, ['SYNK-Taste-1']);
  assert.deepEqual(Object.keys(rep.engines), ['SYNK-Taste-1', 'SYNK-Fluency-1', 'SYNK-Motif-Policy-1', 'SYNK-Guard-1']);
  assert.equal(rep.spool.unassigned.records, 2, '원문이 든 시그니처 줄은 엔진에 넣지 않는다');
  for (const text of [r.stdout, r.stderr]) {
    for (const bad of [RAW, '010-1234-5678', spool, home, d, 'memo', 'transcript', 'motif.policy.route']) assert.ok(!text.includes(bad), `출력에 ${bad}`);
  }
  assert.equal(rep.privacy.rawTextBytesExtracted, 0);
});

test('주간증류 live(가짜 자격 주입): 만료 번들만 실제로 청소하고, 원문 없이 집계한 리포트를 원자 저장한다', async (t) => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const d = tmp(t, 'livefs');
  const home = path.join(d, 'home');
  fs.mkdirSync(home, { recursive: true });
  const spool = path.join(d, 'spool'), out = path.join(d, 'out'), bundles = path.join(d, 'bundles');
  makeSpool(spool, { taste: 101, guard: 3, motif: 2, deferred: 4, quarantine: 5, bad: 2 });
  const now = Date.now();
  write(path.join(bundles, 'distill-bundle-old.json'), bundle(now - 25 * 3600_000));
  write(path.join(bundles, 'distill-bundle-fresh.json'), bundle(now + 3600_000));
  write(path.join(bundles, '입력표본.json'), '{"samples":[]}');
  const env = cleanEnv(home, FAKE_CREDS);
  const go = async () => { const logs = []; const code = await m.main(['--스풀', spool, '--출력', out, '--번들방', bundles, '--json'], { env, homeDir: home, nowMs: now, log: (x) => logs.push(x), err: (x) => logs.push(x), run: realish(m) }); return { code, logs }; };
  const { code, logs } = await go();
  assert.equal(code, 0, logs.join('\n'));
  const rep = JSON.parse(logs.join('\n'));
  assert.deepEqual([rep.dryRun, rep.drainMode, rep.steps.drain.credentials], [false, 'live', 'env']);
  // ② 만료 번들만 지웠다
  assert.deepEqual(fs.readdirSync(bundles).filter((n) => !n.startsWith('.')).sort(), ['distill-bundle-fresh.json', '입력표본.json']);
  assert.equal(rep.steps.purge.removedBundles, 1);
  assert.deepEqual(rep.engines['SYNK-Taste-1'].taskSignatures, { 'taste.pairwise.vote': 105 });
  for (const text of [logs.join('\n'), 읽(path.join(out, 'latest.json'))]) {
    for (const bad of [RAW, '010-1234-5678', spool, home, d, 'memo', 'transcript', SECRET, 'abcdefgh']) assert.ok(!text.includes(bad), `리포트에 ${bad}`);
  }
  // ④ 원자 저장 — 날짜 파일과 latest가 같고 임시 파일이 남지 않는다
  const kst = m.seoulDate(now);
  assert.deepEqual(fs.readdirSync(out).sort(), ['latest.json', `weekly-${kst}.json`].sort());
  assert.equal(읽(path.join(out, 'latest.json')), 읽(path.join(out, `weekly-${kst}.json`)));
  assert.equal((await go()).code, 0);
  assert.deepEqual(fs.readdirSync(out).sort(), ['latest.json', `weekly-${kst}.json`].sort());
});

test('주간증류 GA2: 반쪽 자격(URL만 있고 키 없음)으로 --드라이런 없이 돌려도 드레인 · 청소 · 리포트 모두 드라이런이다', (t) => {
  const d = tmp(t, 'halfcred');
  const home = path.join(d, 'home');
  fs.mkdirSync(home, { recursive: true });
  const spool = path.join(d, 'spool'), out = path.join(d, 'out'), bundles = path.join(d, 'bundles');
  makeSpool(spool, { taste: 2 });
  const old = path.join(bundles, 'distill-bundle-old.json');
  write(old, bundle(Date.now() - 25 * 3600_000));
  write(path.join(out, 'latest.json'), '{"keep":true}\n');
  const r = runTool(['--스풀', spool, '--출력', out, '--번들방', bundles, '--json'], cleanEnv(home, { SYNK_SUPABASE_URL: 'https://abcdefgh.supabase.co' }));
  assert.equal(r.status, 0, r.stderr);
  const rep = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.deepEqual([rep.drainMode, rep.dryRun, rep.requestedDryRun], ['dry_run_no_credentials', true, false]);
  assert.ok(['none', 'partial'].includes(rep.steps.drain.credentials), rep.steps.drain.credentials);
  assert.deepEqual([rep.steps.purge.skipped, rep.steps.purge.wouldRemove], [true, 1]);
  assert.ok(fs.existsSync(old), '만료 번들을 지우지 않는다');
  assert.deepEqual(fs.readdirSync(out), ['latest.json'], 'weekly 리포트를 만들지 않는다');
  assert.equal(읽(path.join(out, 'latest.json')), '{"keep":true}\n', '기존 리포트를 교체하지 않는다');
  assert.ok(!(r.stdout + r.stderr).includes('abcdefgh'));
});

test('주간증류 --드라이런: 리포트 · 번들 어느 파일도 쓰거나 지우지 않고 JSON만 낸다', (t) => {
  const d = tmp(t, 'dry');
  const home = path.join(d, 'home');
  fs.mkdirSync(home, { recursive: true });
  const spool = path.join(d, 'spool'), out = path.join(d, 'out'), bundles = path.join(d, 'bundles');
  makeSpool(spool, { taste: 2 });
  write(path.join(bundles, 'distill-bundle-old.json'), bundle(Date.now() - 25 * 3600_000));
  const r = runTool(['--스풀', spool, '--출력', out, '--번들방', bundles, '--드라이런'], cleanEnv(home));
  assert.equal(r.status, 0, r.stderr);
  const rep = JSON.parse(r.stdout.trim());
  assert.equal(rep.dryRun, true);
  assert.equal(rep.drainMode, 'dry_run');
  assert.deepEqual([rep.steps.purge.skipped, rep.steps.purge.wouldRemove], [true, 1]);
  assert.equal(fs.existsSync(out), false, '리포트 폴더를 만들지 않는다');
  assert.ok(fs.existsSync(path.join(bundles, 'distill-bundle-old.json')), '드라이런은 번들을 지우지 않는다');
});

test('주간증류: 자격이 있으면 실제 드레인(live)을 부르고 키 원문은 리포트 · 출력에 남지 않는다', async (t) => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const d = tmp(t, 'live');
  const calls = [];
  const run = (tool, args, { env }) => {
    calls.push([path.basename(tool), args, env.SYNK_SUPABASE_SERVICE_ROLE_KEY === SECRET]);
    if (tool === m.DRAIN_TOOL) return { code: 0, timedOut: false, spawnError: null, stderrBytes: 0, json: { ok: true, sent: 3, dropped: 0, deferred: 0, quarantined: 0, expired: 0, retained: 1, key: SECRET, reason: `${SECRET} https://x` } };
    if (tool === m.SCRUB_TOOL) return { code: 0, timedOut: false, spawnError: null, stderrBytes: 0, json: { ok: true, skipped: true, reason: 'no_management_token', scanned: 0, verified: 0, excluded: 0 } };
    return { code: 0, timedOut: false, spawnError: null, stderrBytes: 0, json: { removed: [] } };
  };
  const logs = [];
  const code = await m.main(['--스풀', path.join(d, 'spool'), '--출력', path.join(d, 'out'), '--json'], { env: { ...FAKE_CREDS }, homeDir: d, log: (x) => logs.push(x), err: (x) => logs.push(x), run });
  assert.equal(code, 0);
  assert.deepEqual(calls.map(([name]) => name), ['원장드레인.mjs', '원장스크럽검증.mjs', '고유엔진증류팩.mjs']);
  assert.ok(!calls[0][1].includes('--드라이런') && calls[0][1].includes('--json'), '실제 드레인');
  assert.equal(calls[0][2], true, '자식에게는 환경으로 넘긴다');
  assert.equal(calls[2][1][0], '청소');
  const rep = JSON.parse(logs.join('\n'));
  assert.deepEqual([rep.drainMode, rep.steps.drain.credentials, rep.steps.drain.result.sent, rep.steps.drain.result.retained, rep.steps.drain.result.reason], ['live', 'env', 3, 1, undefined]);
  for (const text of [logs.join('\n'), 읽(path.join(d, 'out', 'latest.json'))]) { assert.ok(!text.includes(SECRET)); assert.ok(!text.includes('abcdefgh')); }
  // GA9 — 자격이 반쪽(URL만 있고 키 없음)이면 --드라이런 인자 없이 돌려도 스스로 드라이런으로 내려간다
  calls.length = 0;
  const half = [];
  assert.equal(await m.main(['--스풀', path.join(d, 'spool'), '--출력', path.join(d, 'half'), '--json'], { env: { SYNK_SUPABASE_URL: 'https://abcdefgh.supabase.co' }, homeDir: d, log: (x) => half.push(x), err: (x) => half.push(x), run }), 0);
  assert.ok(calls[0][1].includes('--드라이런'), '드레인 자식은 드라이런');
  assert.equal(calls.length, 1, '드레인만 호출하고 스크럽과 청소는 건너뛴다');
  assert.equal(fs.existsSync(path.join(d, 'half')), false, '리포트 폴더를 만들지 않는다');
  const halfRep = JSON.parse(half.join('\n'));
  assert.deepEqual([halfRep.dryRun, halfRep.drainMode, halfRep.steps.purge.skipped], [true, 'dry_run_no_credentials', true]);
  assert.ok(['none', 'partial'].includes(halfRep.steps.drain.credentials), halfRep.steps.drain.credentials);
});

test('주간증류는 env를 생략해도 스크럽을 실행하고 검증 건수를 보고한다', async t => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const d = tmp(t, 'default-env');
  const calls = [];
  const report = m.buildReport({
    spoolDir: path.join(d, 'spool'), bundleDir: d, homeDir: d, nowMs: Date.now(), hasCredentials: true,
    run(tool) {
      calls.push(tool);
      return { code: 0, json: tool === m.SCRUB_TOOL ? { ok: true, verified: 2, excluded: 1 } : { ok: true, removed: [] } };
    },
  });
  assert.deepEqual(calls, [m.DRAIN_TOOL, m.SCRUB_TOOL, m.DISTILL_TOOL]);
  assert.deepEqual(report.scrubVerification, { ran: true, ok: true, verified: 2, excluded: 1, skippedReason: null });
});

test('주간증류 GA2: 청소 자식에는 비밀값을 넘기지 않고 스크럽 자식에는 필요한 Supabase 자격만 넘긴다', async (t) => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const d = tmp(t, 'env');
  const seen = {};
  const run = (tool, args, { env }) => {
    seen[tool === m.DRAIN_TOOL ? 'drain' : tool === m.SCRUB_TOOL ? 'scrub' : 'purge'] = env;
    return { code: 0, timedOut: false, spawnError: null, stderrBytes: 0, json: tool === m.DISTILL_TOOL ? { removed: [] } : { ok: true } };
  };
  const env = { PATH: process.env.PATH ?? '', SYNK_SUPABASE_URL: 'https://abcdefgh.supabase.co', SYNK_SUPABASE_SERVICE_ROLE_KEY: SECRET, SUPABASE_URL: 'https://abcdefgh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: SECRET, SYNK_LEARNING_LOCAL_SALT: SECRET, TELEGRAM_BOT_TOKEN: SECRET, OPENAI_API_KEY: SECRET,
    SYNK_SOVEREIGN_MANIFEST_PATH: path.join(d, 'manifest.json'), SYNK_SOVEREIGN_PACK_PATH: path.join(d, 'pack.json') };
  assert.equal(await m.main(['--스풀', path.join(d, 'spool'), '--출력', path.join(d, 'out')], { env, homeDir: d, log: () => {}, err: () => {}, run }), 0);
  assert.equal(seen.drain.SYNK_SUPABASE_SERVICE_ROLE_KEY, SECRET, '드레인은 자격을 받는다');
  assert.equal(seen.scrub.SYNK_SOVEREIGN_MANIFEST_PATH, path.join(d, 'manifest.json'));
  assert.equal(seen.scrub.SYNK_SOVEREIGN_PACK_PATH, path.join(d, 'pack.json'));
  assert.equal(seen.scrub.SYNK_SUPABASE_SERVICE_ROLE_KEY, SECRET, '스크럽은 Supabase 자격을 받는다');
  for (const k of ['SYNK_LEARNING_LOCAL_SALT', 'TELEGRAM_BOT_TOKEN', 'OPENAI_API_KEY']) assert.equal(seen.scrub[k], undefined, k);
  for (const k of ['SYNK_SUPABASE_URL', 'SYNK_SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SYNK_LEARNING_LOCAL_SALT', 'TELEGRAM_BOT_TOKEN', 'OPENAI_API_KEY']) assert.equal(seen.purge[k], undefined, k);
  assert.ok(!Object.values(seen.purge).includes(SECRET));
  assert.equal(seen.purge.PATH, env.PATH, '비밀이 아닌 환경은 남긴다');
  assert.equal(seen.purge.HOME, d);
});

test('주간증류 GA1: 하이픈 · 점 · 밑줄로 끊은 7자리 이상 숫자열이 든 시그니처는 리포트 · 표준 출력에 0바이트', (t) => {
  const d = tmp(t, 'digits');
  const home = path.join(d, 'home');
  fs.mkdirSync(home, { recursive: true });
  const spool = path.join(d, 'spool'), out = path.join(d, 'out');
  const sigs = ['taste.010-1234-5678', 'taste.010.1234.5678', 'taste.010_1234_5678', 'guard.123-4567', 'motif.1234567'];
  write(path.join(spool, 'seg-1700000000000-1.jsonl'), `${[tasteLine(0), ...sigs.map((s, i) => JSON.stringify({ recordKind: 'decision_trace', source: 's', businessUnit: 'CORE_OPS', taskSignature: s, executionLayer: 'L0_CODE', provider: 'p', seed: `d${i}`, trace_id: uuid(), chosenAction: {} }))].join('\n')}\n`);
  const r = runTool(['--스풀', spool, '--출력', out, '--번들방', path.join(d, 'b'), '--json'], cleanEnv(home));
  assert.equal(r.status, 0, r.stderr);
  for (const text of [r.stdout, r.stderr]) {
    for (const bad of ['010-1234-5678', '010.1234.5678', '010_1234_5678', '1234-5678', '123-4567', '1234567']) assert.ok(!text.includes(bad), `출력에 ${bad}`);
  }
  const rep = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.deepEqual(rep.engines['SYNK-Taste-1'].taskSignatures, { 'taste.pairwise.vote': 1 });
  assert.equal(rep.engines['SYNK-Taste-1'].invalidSignature, 0, '숫자열 시그니처는 머리로 엔진을 정하지 않는다');
  assert.equal(rep.spool.unassigned.records, sigs.length);
});

test('주간증류 GA1 단위: 끊어 쓴 숫자열은 거부하고 짧은 숫자 꼬리는 그대로 둔다', async () => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const sig = (s) => m.classifyRecord({ recordKind: 'decision_trace', taskSignature: s, executionLayer: 'L0_CODE' }).signature;
  for (const s of ['taste.010-1234-5678', 'taste.010.1234.5678', 'taste_010_1234_5678', 'taste.123-4567', 'taste.1234567', 'taste.1.2.3.4.5.6.7']) assert.equal(sig(s), null, s);
  for (const s of ['taste.pairwise.vote', 'marketing.post_perf.d7_unassisted_transfer', 'guard.review.p0_resolved', 'taste.goreusim.storyboard', 'taste.rejected_cut.gaze', 'ops.weekly_refinery']) assert.equal(sig(s), s, s);
  // 꼴은 맞지만 정본에 없는 값(짧은 숫자 꼬리 포함)은 원문 · 해시 없이 고정 버킷
  for (const s of ['marketing.post_perf.d7', 'taste.v2.round-12', 'guard.p0.2026', 'taste.sk-test-abcdefghijklmnopqrstuv', 'motif.policy.route']) assert.equal(sig(s), 'unregistered', s);
});

test('주간증류 GA1 · GA4: 정본 목록은 포집기의 실제 시그니처와 고정 상수뿐이다', async () => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const req = (await import('node:module')).createRequire(import.meta.url);
  const { signatureSlug } = req(path.join(REPO, 'tools', 'lib', '고유학습포집.js'));
  const { 단계들 } = req(path.join(REPO, 'tools', '고르심장부.js'));
  const { DEFECTS } = req(path.join(REPO, 'tools', '탈락컷보관.js'));
  const horizons = /const REWARD_HORIZONS = new Set\(\[([^\]]+)\]\)/.exec(읽(path.join(REPO, 'tools', '원장드레인.mjs')))[1].match(/'([A-Z0-9_]+)'/g).map((x) => x.slice(1, -1));
  assert.ok(읽(path.join(REPO, 'tools', '맞대결심사.mjs')).includes("taskSignature: 'taste.pairwise.vote'"));
  assert.ok(읽(path.join(REPO, 'tools', '검수묶음.mjs')).includes("'guard.review.p0_resolved' : 'guard.review.p1_resolved'"));
  const captures = { 'lib/현지어선검사.js': 'fluency.locale_prefilter.verdict', 'SHIFT적재분류.js': 'motif.shift_triage.verdict',
    '크레딧작업/팁적용안.js': 'motif.tip_triage.verdict', 'lib/contest-eligibility.cjs': 'motif.contest_elig.verdict',
    '수집서버/lib/판정.mjs': 'motif.collect_judge.verdict', '자동화서버/bin/메일훑기.mjs': 'motif.mail_triage.verdict',
    '대표노트채점.mjs': 'fluency.coach_note.verdict',
    '모티프선검증포집.mjs': 'motif.phase0_eval.verdict', '오리진자율엔진.mjs': 'motif.origin_autonomy.cycle',
    '최종확인.js': 'taste.final_check.verdict', '미학맹검.js': 'taste.blind_aesthetic.verdict',
    'sns댓글소통/실행.js': ['fluency.sns_comment.triage', 'guard.sns_comment.safety'],
    'lib/이해도연결.js': 'guard.comprehension.preflight', 'lib/시험약화점검.js': 'guard.test_weakening.verdict' };
  for (const [file, signatures] of Object.entries(captures)) {
    const source = 읽(path.join(REPO, 'tools', file));
    for (const sig of [signatures].flat()) assert.ok(source.includes(sig), `${file}에 ${sig} 누락`);
  }
  const expected = new Set([...Object.values(captures).flat(), signatureSlug('taste.pairwise.vote'), 'guard.review.p0_resolved', 'guard.review.p1_resolved',
    ...단계들.map((x) => signatureSlug(`taste.goreusim.${x}`)), ...DEFECTS.map((x) => signatureSlug(`taste.rejected_cut.${x}`)),
    ...horizons.map((h) => `marketing.post_perf.${h.toLowerCase()}`), 'ops.weekly_refinery']);
  assert.deepEqual([...m.ALLOWED_TASK_SIGNATURES].sort(), [...expected].sort());
});

test('주간증류 GA1 · GA4: 키 꼴 미등록 시그니처는 드레인 전 · 후 리포트와 표준 출력에 0바이트이고 unregistered 버킷으로만 센다', async (t) => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const d = tmp(t, 'keysig');
  const home = path.join(d, 'home');
  fs.mkdirSync(home, { recursive: true });
  const spool = path.join(d, 'spool'), out = path.join(d, 'out');
  const keyLine = (i) => JSON.stringify({ recordKind: 'taste_human_diff', source: 'x', businessUnit: 'CONTENTS', taskSignature: 'taste.sk-test-abcdefghijklmnopqrstuv', seed: `k${i}`, trace_id: uuid(), diff_id: uuid(), stateSnapshot: {}, aiDraftPayload: { a: 1 }, humanFinalPayload: { b: 2 }, rejectedAlternatives: [], candidateActions: ['a'], tags: [] });
  const seg = path.join(spool, 'seg-1700000000000-1.jsonl');
  write(seg, `${[tasteLine(0), keyLine(1), keyLine(2), keyLine(3)].join('\n')}\n`);
  const bad = ['sk-test-', 'abcdefghijklmnopqrstuv', 'sk-test'];
  // 자격 없음(전체 드라이런) — 표준 출력
  const r = runTool(['--스풀', spool, '--출력', out, '--json'], cleanEnv(home));
  assert.equal(r.status, 0, r.stderr);
  for (const b of bad) assert.ok(!(r.stdout + r.stderr).includes(b), `드라이런 출력에 ${b}`);
  const dry = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.deepEqual(dry.engines['SYNK-Taste-1'].taskSignatures, { 'taste.pairwise.vote': 1, unregistered: 3 });
  // live(가짜 자격) — 드레인이 본 스풀을 비우는 회차: 드레인 전 3건 · 드레인 뒤 0건이 모두 정확하고 리포트 파일에도 0바이트
  const run = (tool) => {
    if (tool === m.DRAIN_TOOL) { fs.rmSync(seg); return { code: 0, timedOut: false, spawnError: null, stderrBytes: 0, json: { ok: true, sent: 4 } }; }
    return { code: 0, timedOut: false, spawnError: null, stderrBytes: 0, json: { removed: [] } };
  };
  const logs = [];
  assert.equal(await m.main(['--스풀', spool, '--출력', out, '--json'], { env: { ...FAKE_CREDS }, homeDir: home, log: (x) => logs.push(x), err: (x) => logs.push(x), run }), 0, logs.join('\n'));
  const rep = JSON.parse(logs.join('\n'));
  const taste = rep.engines['SYNK-Taste-1'];
  assert.deepEqual(taste.taskSignatures, { 'taste.pairwise.vote': 1, unregistered: 3 });
  assert.deepEqual([taste.preDrainActiveEligible, taste.postDrainActiveEligible, taste.eligibleSamples, taste.records, taste.postDrain.records], [4, 0, 4, 4, 0]);
  assert.deepEqual([rep.spool.preDrain.records.active, rep.spool.records.active], [4, 0]);
  const files = fs.readdirSync(out).map((n) => 읽(path.join(out, n)));
  assert.equal(files.length, 2);
  for (const text of [logs.join('\n'), ...files]) for (const b of bad) assert.ok(!text.includes(b), `리포트에 ${b}`);
});

test('주간증류 GA3 · GA6: 조상이 정션이면 없는 하위 폴더도 mkdir 전에 거부하고, latest.json만 고리여도 weekly 파일을 쓰지 않는다', async (t) => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const d = tmp(t, 'chain');
  const real = path.join(d, 'real');
  fs.mkdirSync(real);
  const link = path.join(d, 'link');
  fs.symlinkSync(real, link, 'junction');
  const calls = [];
  const run = (tool) => { calls.push(tool); return { code: 0, timedOut: false, spawnError: null, stderrBytes: 0, json: { ok: true, removed: [] } }; };
  const errs = [];
  // link/reports — 말단은 없고 조상이 정션
  assert.equal(await m.main(['--스풀', path.join(d, 'spool'), '--출력', path.join(link, 'reports', 'deep')], { env: { ...FAKE_CREDS }, homeDir: d, log: () => {}, err: (x) => errs.push(x), run }), 1);
  assert.match(errs.join('\n'), /OUTPUT_SYMLINK_REJECTED/);
  assert.deepEqual(fs.readdirSync(real), [], '정션 너머에 하위 폴더를 만들지 않는다');
  assert.deepEqual(calls, [], '출력 자리가 고리면 드레인 · 청소 전에 멈춘다');
  assert.throws(() => m.assertNoSymlinkChain(path.join(link, 'reports')), /OUTPUT_SYMLINK_REJECTED/);
  assert.throws(() => m.writeJsonAtomic(path.join(link, 'reports'), 'x.json', {}), /OUTPUT_SYMLINK_REJECTED/);
  assert.deepEqual(fs.readdirSync(real), []);
  assert.doesNotThrow(() => m.assertNoSymlinkChain(path.join(d, 'plain', 'not', 'yet')));
  // latest.json만 고리(디렉터리 정션 — 권한 없이도 만들 수 있다) · weekly는 이전 내용 그대로
  const nowMs = Date.parse('2026-12-12T03:00:00Z');
  const out = path.join(d, 'out');
  fs.mkdirSync(out);
  const weekly = path.join(out, 'weekly-2026-12-12.json');
  fs.writeFileSync(weekly, 'old');
  const victim = path.join(d, 'victim');
  fs.mkdirSync(victim);
  fs.symlinkSync(victim, path.join(out, 'latest.json'), 'junction');
  assert.equal(await m.main(['--스풀', path.join(d, 'spool'), '--출력', out], { env: { ...FAKE_CREDS }, homeDir: d, nowMs, log: () => {}, err: () => {}, run }), 1);
  assert.equal(읽(weekly), 'old', 'weekly 파일을 고치지 않는다');
  assert.deepEqual(fs.readdirSync(victim), []);
  fs.rmSync(weekly);
  assert.equal(await m.main(['--스풀', path.join(d, 'spool'), '--출력', out], { env: { ...FAKE_CREDS }, homeDir: d, nowMs, log: () => {}, err: () => {}, run }), 1);
  assert.equal(fs.existsSync(weekly), false, 'weekly 파일을 만들지 않는다');
  // 실행 도중 latest.json 고리가 생겨도 두 파일 쓰기 직전 검증에서 멈추고 weekly를 먼저 쓰지 않는다
  const out2 = path.join(d, 'out2');
  const lateRun = (tool, args, opts) => { if (tool === m.DISTILL_TOOL) fs.symlinkSync(victim, path.join(out2, 'latest.json'), 'junction'); return run(tool, args, opts); };
  fs.mkdirSync(out2);
  assert.equal(await m.main(['--스풀', path.join(d, 'spool'), '--출력', out2], { env: { ...FAKE_CREDS }, homeDir: d, nowMs, log: () => {}, err: () => {}, run: lateRun }), 1);
  assert.deepEqual(fs.readdirSync(out2), ['latest.json']);
  assert.deepEqual(fs.readdirSync(victim), []);
});

test('주간증류 GA4: 모르는 인자 원문(전화번호 꼴 플래그 포함)은 오류 글에 한 바이트도 되풀이하지 않는다', async (t) => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const errs = [];
  for (const argv of [['--010-1234-5678'], ['--모름'], [`--${'a'.repeat(40)}`], ['010-1234-5678']]) assert.equal(await m.main(argv, { err: (x) => errs.push(x), log: () => {} }), 2);
  const all = errs.join('\n');
  for (const bad of ['010-1234-5678', '1234', '--모름', 'aaaa']) assert.ok(!all.includes(bad), bad);
  assert.ok(errs.every((x) => x === '받지 않음: 모르는 선택 또는 위치 인자(비노출)'), all);
  const d = tmp(t, 'argv');
  const r = runTool(['--010-1234-5678'], cleanEnv(d));
  assert.equal(r.status, 2);
  assert.ok(!(r.stdout + r.stderr).includes('010-1234-5678'));
});

test('주간증류 GA5: 자식이 끝 코드 0이어도 ok:false나 깨진 JSON이면 드레인 · 청소 · 리포트가 실패다', async (t) => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const d = tmp(t, 'json');
  const base = { code: 0, timedOut: false, spawnError: null, stderrBytes: 0 };
  const go = (drainJson, purgeJson) => m.buildReport({ spoolDir: path.join(d, 'spool'), bundleDir: path.join(d, 'b'), dryRun: false, env: {}, hasCredentials: true, homeDir: d, nowMs: Date.now(), run: (tool) => ({ ...base, json: tool === m.DRAIN_TOOL ? drainJson : purgeJson }) });
  const good = go({ ok: true }, { removed: [] });
  assert.deepEqual([good.steps.drain.ok, good.steps.purge.ok, good.ok], [true, true, true]);
  for (const [dj, pj, dOk, pOk] of [[{ ok: false }, { removed: [] }, false, true], [null, { removed: [] }, false, true], [{ skipped: true }, { removed: [] }, false, true], [[1], { removed: [] }, false, true], [{ ok: true }, { ok: false, removed: [] }, true, false], [{ ok: true }, null, true, false], [{ ok: true }, 'x', true, false]]) {
    const rep = go(dj, pj);
    assert.deepEqual([rep.steps.drain.ok, rep.steps.purge.ok, rep.ok], [dOk, pOk, false], JSON.stringify([dj, pj]));
  }
  // 실제 비정상 끝(시한 · 실행 실패)도 그대로 실패
  assert.equal(m.buildReport({ spoolDir: path.join(d, 'spool'), dryRun: false, env: {}, hasCredentials: true, homeDir: d, nowMs: Date.now(), run: () => ({ ...base, code: null, timedOut: true, json: { ok: true } }) }).ok, false);
});

test('주간증류 GA7 · A2: businessUnit · taskSignature가 constructor · toString · __proto__여도 예외 없이 숫자로 센다', async (t) => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const d = tmp(t, 'proto');
  for (const u of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) assert.equal(m.engineOf(null, u), 'unassigned', u);
  assert.equal(m.engineOf('ops.x', 'ACADEMY'), 'SYNK-Fluency-1');
  const line = (sig, unit, i) => JSON.stringify({ recordKind: 'decision_trace', source: 's', businessUnit: unit, taskSignature: sig, executionLayer: 'L0_CODE', provider: 'p', seed: `p${i}`, trace_id: uuid(), chosenAction: {} });
  write(path.join(d, 'spool', 'seg-1700000000000-1.jsonl'), `${[line('constructor', 'constructor', 1), line('constructor', 'toString', 2), line('tostring', '__proto__', 3), line('hasownproperty', 'valueOf', 4)].join('\n')}\n`);
  const s = m.scanSpool(path.join(d, 'spool'));
  const u = s.engines.unassigned;
  assert.equal(u.records, 4);
  assert.deepEqual(JSON.parse(JSON.stringify(u.taskSignatures)), { unregistered: 4 }, '정본 밖 이름은 원문 없이 고정 버킷');
  for (const v of Object.values(u.taskSignatures)) assert.equal(typeof v, 'number');
  assert.deepEqual(JSON.parse(JSON.stringify(u.executionLayers)), { L0_CODE: 4 });
  const rep = m.buildReport({ spoolDir: path.join(d, 'spool'), dryRun: true, env: {}, homeDir: d, nowMs: Date.now(), run: () => ({ code: 0, timedOut: false, spawnError: null, stderrBytes: 0, json: { ok: true } }) });
  assert.equal(rep.spool.unassigned.records, 4);
  assert.equal(Object.getPrototypeOf({}).constructor, Object, '전역 프로토타입을 건드리지 않는다');
});

test('주간증류 A3: deferred · quarantine 폴더 lstat이 EACCES · EPERM이어도 죽지 않고 진단에 남기며 리포트는 실패로 본다', async (t) => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const d = tmp(t, 'eacces');
  const spool = path.join(d, 'spool');
  makeSpool(spool, { taste: 2, deferred: 1, quarantine: 1 });
  const orig = fs.lstatSync;
  fs.lstatSync = function (p, ...rest) {
    const base = path.basename(String(p));
    if (base === 'deferred') throw Object.assign(new Error('denied'), { code: 'EACCES' });
    if (base === 'quarantine') throw Object.assign(new Error('denied'), { code: 'EPERM' });
    return orig.call(this, p, ...rest);
  };
  try {
    const s = m.scanSpool(spool);
    assert.deepEqual(s.folderErrors, { deferred: 'EACCES', quarantine: 'EPERM' });
    assert.equal(s.skippedEntries, 2);
    assert.deepEqual(s.records, { active: 2, deferred: 0, quarantine: 0 });
    const rep = m.buildReport({ spoolDir: spool, dryRun: true, env: {}, homeDir: d, nowMs: Date.now(), run: () => ({ code: 0, timedOut: false, spawnError: null, stderrBytes: 0, json: { ok: true } }) });
    assert.equal(rep.ok, false);
    assert.deepEqual(rep.spool.folderErrors, { deferred: 'EACCES', quarantine: 'EPERM' });
    assert.deepEqual(rep.spool.preDrain.folderErrors, { deferred: 'EACCES', quarantine: 'EPERM' });
  } finally { fs.lstatSync = orig; }
});

test('주간증류 A4: live 드레인이 본 스풀을 비워도 드레인 직전 적격 표본이 리포트에 남고 전 · 후 스냅샷이 함께 보인다', async (t) => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const d = tmp(t, 'prepost');
  const spool = path.join(d, 'spool');
  makeSpool(spool, { taste: 101, guard: 3 });
  const run = (tool) => {
    if (tool === m.DRAIN_TOOL) { fs.rmSync(path.join(spool, 'seg-1700000000000-1.jsonl')); return { code: 0, timedOut: false, spawnError: null, stderrBytes: 0, json: { ok: true, sent: 104 } }; }
    return { code: 0, timedOut: false, spawnError: null, stderrBytes: 0, json: { removed: [] } };
  };
  const rep = m.buildReport({ spoolDir: spool, dryRun: false, env: { ...FAKE_CREDS }, homeDir: d, nowMs: Date.now(), run });
  assert.equal(rep.ok, true);
  assert.equal(rep.drainMode, 'live');
  const taste = rep.engines['SYNK-Taste-1'];
  assert.deepEqual([taste.preDrainActiveEligible, taste.postDrainActiveEligible, taste.eligibleSamples, taste.eligibleBasis, taste.readyForDistillation], [101, 0, 101, 'max_pre_post_drain', true]);
  assert.deepEqual([taste.records, taste.postDrain.records], [101, 0]);
  assert.deepEqual(rep.engines['SYNK-Guard-1'].preDrainActiveEligible, 3);
  assert.deepEqual(rep.readyEngines, ['SYNK-Taste-1']);
  assert.deepEqual([rep.spool.records.active, rep.spool.preDrain.records.active], [0, 104]);
  assert.deepEqual(rep.snapshotBasis, { spool: 'post_drain', engines: 'pre_drain', eligibleSamples: 'max_pre_post_drain' });
  assert.ok(!JSON.stringify(rep).includes(SECRET) && !JSON.stringify(rep).includes(RAW));
});

test('주간증류: 출력 폴더나 리포트 파일이 고리(심볼릭 링크 · 정션)면 쓰지 않고 끝 코드 1', async (t) => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const d = tmp(t, 'link');
  const real = path.join(d, 'real');
  fs.mkdirSync(real);
  const link = path.join(d, 'link');
  fs.symlinkSync(real, link, 'junction');
  const run = () => ({ code: 0, timedOut: false, spawnError: null, stderrBytes: 0, json: { ok: true, removed: [] } });
  const errs = [];
  assert.equal(await m.main(['--스풀', path.join(d, 'spool'), '--출력', link], { env: { ...FAKE_CREDS }, homeDir: d, log: () => {}, err: (x) => errs.push(x), run }), 1);
  assert.match(errs.join('\n'), /OUTPUT_SYMLINK_REJECTED/);
  assert.deepEqual(fs.readdirSync(real), [], '고리 너머에 쓰지 않는다');
  // 파일 고리(Windows 권한이 없으면 이 부분만 건너뛴다)
  const out = path.join(d, 'out');
  fs.mkdirSync(out);
  const victim = path.join(d, 'victim.json');
  fs.writeFileSync(victim, 'keep');
  try { fs.symlinkSync(victim, path.join(out, 'latest.json'), 'file'); } catch (e) { if (['EPERM', 'EACCES'].includes(e.code)) return; throw e; }
  assert.equal(await m.main(['--스풀', path.join(d, 'spool'), '--출력', out], { env: { ...FAKE_CREDS }, homeDir: d, log: () => {}, err: () => {}, run }), 1);
  assert.equal(읽(victim), 'keep');
  assert.throws(() => m.writeJsonAtomic(out, 'latest.json', {}), /OUTPUT_SYMLINK_REJECTED/);
});

test('주간증류: 인자 오류는 끝 코드 2이고 값을 찍지 않으며, 기본 리포트 폴더는 OS 규칙을 따른다', async (t) => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const errs = [];
  for (const argv of [['--모름'], ['--출력'], ['--스풀', '--json'], [SECRET]]) assert.equal(await m.main(argv, { err: (x) => errs.push(x), log: () => {} }), 2, argv.join(' '));
  assert.ok(!errs.join('\n').includes(SECRET));
  assert.equal(m.defaultOutputDir({ env: { LOCALAPPDATA: 'C:\\L' }, homeDir: 'C:\\H', platform: 'win32' }), path.join('C:\\L', 'synk', 'cortex-refinery'));
  assert.equal(m.defaultOutputDir({ env: {}, homeDir: '/home/u', platform: 'linux' }), path.join('/home/u', '.local', 'share', 'synk', 'cortex-refinery'));
  assert.equal(m.seoulDate(Date.parse('2026-12-12T15:30:00Z')), '2026-12-13');
  assert.deepEqual([m.engineOf('taste.x'), m.engineOf('academy.drill'), m.engineOf('motif.a'), m.engineOf('guard.b'), m.engineOf('ops.x', 'CORE_OPS'), m.engineOf(null, 'ACADEMY')], ['SYNK-Taste-1', 'SYNK-Fluency-1', 'SYNK-Motif-Policy-1', 'SYNK-Guard-1', 'unassigned', 'SYNK-Fluency-1']);
});

test('빈 주간 스풀에서도 원장 검증 수와 리허설 요약을 반영하되 자식의 자유 문자열은 버린다', async t => {
  const m = await imp('tools/고유엔진주간증류.mjs');
  const homeDir = tmp(t, 'ledger'), spoolDir = path.join(homeDir, 'empty');
  const report = ledger => {
    const calls = [];
    const r = m.buildReport({ homeDir, spoolDir, env: {}, hasCredentials: true, nowMs: Date.now(),
      run(tool, args) {
        calls.push([tool, args]);
        return { code: 0, json: tool === m.SCRUB_TOOL ? { ok: true, verified: 3, ledger } : { ok: true, removed: [] } };
      } });
    assert.deepEqual(calls.map(([tool]) => tool), [m.DRAIN_TOOL, m.SCRUB_TOOL, m.DISTILL_TOOL]);
    assert.deepEqual(calls[1][1], ['--json']);
    assert.deepEqual(r.scrubVerification, { ran: true, ok: true, verified: 3, excluded: 0, skippedReason: null });
    for (const v of [SECRET, homeDir, RAW]) assert.ok(!JSON.stringify(r).includes(v));
    return r;
  };
  const rehearsal = { status: 'NO_CANDIDATE', eligible: 0, skipped: 3, candidateRules: 0, canaryCount: 0, scrubbedTraces: 245, humanDiffs: 5 };
  const verifiedByEngine = { 'SYNK-Taste-1': 99, 'SYNK-Fluency-1': 100, 'SYNK-Motif-Policy-1': 45, 'SYNK-Guard-1': 1 };
  const r = report({ verifiedByEngine: { ...verifiedByEngine, [SECRET]: 1000 }, raw: RAW, rehearsal: { ...rehearsal, rules: [SECRET], path: homeDir } });
  assert.deepEqual(r.readyEngines, ['SYNK-Fluency-1']);
  assert.deepEqual(r.ledgerRehearsal, rehearsal);
  const counts = { ...rehearsal, graduatedRules: 7, activeEngines: 3 };
  assert.deepEqual(report({ rehearsal: { ...counts, rules: [SECRET] } }).ledgerRehearsal, counts);
  for (const invalid of [{ activeEngines: 5 }, { graduatedRules: 1.5 }, { activeEngines: SECRET }, { graduatedRules: -1 }]) {
    assert.deepEqual(report({ rehearsal: { ...counts, ...invalid } }).ledgerRehearsal, rehearsal);
  }
  assert.equal(r.snapshotBasis.eligibleSamples, 'max_pre_post_drain_and_ledger');
  for (const [id, n] of Object.entries(verifiedByEngine)) {
    const e = r.engines[id];
    assert.deepEqual([e.eligibleBasis, e.ledgerVerifiedSamples, e.eligibleSamples], [r.snapshotBasis.eligibleSamples, n, n]);
  }
  const invalid = report({ verifiedByEngine: { 'SYNK-Taste-1': 1_000_001, 'SYNK-Fluency-1': '100', 'SYNK-Guard-1': -2, [SECRET]: 120 },
    rehearsal: { ...rehearsal, status: SECRET } });
  assert.equal(invalid.snapshotBasis.eligibleSamples, 'max_pre_post_drain');
  assert.ok(!('ledgerVerifiedSamples' in invalid.engines['SYNK-Taste-1']) && !('ledgerRehearsal' in invalid));
  const partial = report({ verifiedByEngine, rehearsal: { ...rehearsal, eligible: 0.5, humanDiffs: RAW } });
  assert.ok(!('ledgerRehearsal' in partial));
  assert.deepEqual(partial.readyEngines, ['SYNK-Fluency-1']);
  const id = 'SYNK-Taste-1';
  assert.equal(m.engineReadiness({ [id]: { eligibleSamples: 104 } }, { [id]: { eligibleSamples: 102 } }, verifiedByEngine)[id].eligibleSamples, 104);
});

test('서버 원장 드레인은 두 스풀을 먼저 검사하고 각각 한 번씩 실행해 실패와 합계를 보존한다', async t => {
  const { ledgerDrain } = await imp('tools/자동화서버/jobs/ledger-drain.mjs');
  const root = tmp(t, 'dual'), data = path.join(root, 'data'), home = path.join(root, 'home');
  const primary = path.join(data, 'ledger-spool'), secondary = path.join(home, 'SYNK_보안', '원장스풀');
  const calls = [], logs = [], replies = [];
  const c = { p: { data }, env: {}, node: process.execPath, drainTool: TOOL, log: x => logs.push(x), childEnv: e => e,
    run: async (_, args) => { calls.push(args); return replies.shift(); } };
  const success = n => ({ code: 0, out: JSON.stringify({ drained: n }) });
  write(path.join(secondary, 'seg-1.jsonl'), '{}');
  assert.deepEqual(await ledgerDrain(c), { status: 'ok', code: 'EMPTY_SPOOL', detail: { segments: 0 } });
  c.env.HOME = home;
  assert.deepEqual(await ledgerDrain(c), { status: 'skipped', code: 'NO_DRAIN_CREDENTIALS', detail: { segments: 1 } });
  Object.assign(c.env, FAKE_CREDS);
  replies.push(success(4));
  assert.deepEqual(await ledgerDrain(c), { status: 'ok', code: null, error: null, detail: { tail: '{"drained":4}', segments: 1, drained: 4 } });
  assert.deepEqual(calls.pop(), [TOOL, '--스풀', secondary, '--json']);
  c.p.home = home;
  delete c.env.HOME;
  for (const n of ['seg-a.jsonl', 'seg-b.jsonl', 'other.jsonl']) write(path.join(primary, n), '{}');
  fs.mkdirSync(path.join(primary, 'seg-folder.jsonl'));
  replies.push(success(2), success(4));
  const result = await ledgerDrain(c);
  assert.deepEqual([result.status, result.detail.segments, result.detail.drained], ['ok', 3, 6]);
  assert.deepEqual(calls, [primary, secondary].map(dir => [TOOL, '--스풀', dir, '--json']));
  assert.equal(logs.length, 3);
  replies.push({ code: 0, out: '{"ok":true,"sent":3}' }, { code: 0, out: '{"ok":true,"sent":8}' });
  assert.equal((await ledgerDrain(c)).detail.drained, 11);
  replies.push(success(2), success(null));
  assert.equal((await ledgerDrain(c)).detail.drained, 2);
  replies.push({ code: 9, err: 'failed' }, success(4), success(2), { code: 0, timedOut: true });
  for (const code of ['EXIT_9', 'TIMEOUT']) {
    const failed = await ledgerDrain(c);
    assert.deepEqual([failed.status, failed.code], ['failed', code]);
  }
  assert.equal(replies.length, 0);
  const linked = path.join(root, 'linked');
  fs.mkdirSync(linked);
  fs.symlinkSync(path.join(home, 'SYNK_보안'), path.join(linked, 'SYNK_보안'), 'junction');
  c.p.home = linked;
  const before = calls.length;
  const rejected = await ledgerDrain(c);
  assert.deepEqual([rejected.status, rejected.code, calls.length], ['failed', 'SYMLINK_REJECTED', before]);
});

// ---------- 원장스풀러.js 동적 import 분리 ----------

test('원장스풀러: 나이 관문 경로는 조각으로 두어 서버 묶음의 정적 추적에 걸리지 않고, 런타임 해석은 같은 자리다', async () => {
  const text = 읽(path.join(REPO, 'tools', 'lib', '원장스풀러.js'));
  assert.doesNotMatch(text, /import\(\s*['"]\.\.\/\.\.\/packages/);
  assert.match(text, /\['\.\.', '\.\.', 'packages', 'motif', 'src', 'gate\.mjs'\]\.join\('\/'\)/);
  const { SPEC } = { SPEC: /(?:require\(\s*|import\s*\(\s*|createRequire\(import\.meta\.url\)\(\s*|from\s+|import\s+)(['"])(\.{1,2}\/[^'"]+)\1/g };
  assert.deepEqual([...text.matchAll(SPEC)].map((x) => x[2]).filter((s) => s.includes('packages')), []);
  // 조각 경로가 실제로 모듈 자리 기준 ../../packages/motif/src/gate.mjs로 풀린다(fail-closed 대체 경로는 그대로)
  assert.ok(fs.existsSync(path.join(REPO, 'tools', 'lib', '..', '..', 'packages', 'motif', 'src', 'gate.mjs')));
  assert.match(text, /\.catch\(\(\) => text => FALLBACK_AGE\.test\(text\.normalize\('NFKC'\)\)\)/);
});

// ---------- 설치.mjs ----------

const 서버스크럽모듈 = [
  'tools/결정론리허설.mjs', 'tools/고유엔진주간증류.mjs',
  'tools/고유엔진증류팩.mjs', 'tools/원장스크럽검증.mjs',
];

test('설치: 묶음에 원장드레인.mjs와 원장스풀러.js가 들어가고 tools 밖 오류가 없으며, 둘 다 CRLF여도 LF로 묶고 같은 blob으로 본다', async (t) => {
  const m = await imp('tools/자동화서버/설치.mjs');
  const files = m.collectFiles();
  const pins = 'tools/cortex-native/pins.json';
  for (const f of ['tools/원장드레인.mjs', 'tools/lib/원장스풀러.js', 'tools/lib/텔레그램보내기.js', 'tools/lib/cortex-native-bridge.cjs', pins]) assert.ok(files.includes(f), f);
  assert.deepEqual(files.filter((f) => !/^tools\/(?:(?:자동화서버|lib)\/|원장드레인\.mjs$|cortex-native\/pins\.json$)/.test(f)),
    ['packages/motif/src/constants.mjs', 'packages/motif/src/gate.mjs', ...서버스크럽모듈, 'tools/판단예산발급.mjs'], '판단용 파일과 서버 스크럽 모듈만 추가');
  assert.ok(!files.includes('tools/lib/tier4-read.mjs'), '서버 묶음에서 tier4-read.mjs 제외');
  // CRLF 사본 → LF 묶음
  const d = tmp(t, 'bundle');
  write(path.join(d, 'tools', '원장드레인.mjs'), 'a\r\nb\r\n');
  write(path.join(d, 'tools', 'lib', 'x.js'), 'c\r\n');
  write(path.join(d, 'tools', '자동화서버', 'y.mjs'), 'd\r\n');
  write(path.join(d, pins), '{}\r\n');
  const b = JSON.parse(m.buildBundle(['tools/원장드레인.mjs', 'tools/lib/x.js', pins], d));
  assert.deepEqual(b.files.map((f) => Buffer.from(f.b64, 'base64').toString()), ['a\nb\n', 'c\n', '{}\n']);
  assert.throws(() => m.buildBundle(['tools/자동화서버/y.mjs'], d), /CRLF/, 'tools/자동화서버 안은 여전히 LF만');
  assert.deepEqual([m.LF로맞춤('tools/원장드레인.mjs'), m.LF로맞춤('tools/lib/a.js'), m.LF로맞춤('tools/자동화서버/a.mjs'), m.LF로맞춤('tools/다른도구.mjs')], [true, true, false, false]);
  // 검증된파일: 줄끝만 다른 원장드레인.mjs는 같은 것으로 본다, 다른 tools 파일은 아니다
  const lf = Buffer.from('a\nb\n'), blob = m.깃blob(lf), 준비 = 'tools/자동화서버/서버준비.sh', pb = m.깃blob(Buffer.from('p\n'));
  const git = (args) => ({ code: 0, out: args[0] === 'status' ? '' : args[0] === 'ls-files' ? ['tools/원장드레인.mjs', 'tools/기타.mjs', 준비].join('\0') : args.includes('--name-only') ? 준비 : [`100644 blob ${blob}\ttools/원장드레인.mjs`, `100644 blob ${blob}\ttools/기타.mjs`, `100644 blob ${pb}\t${준비}`].join('\0') });
  const readFile = (f) => Buffer.from(f === 준비 ? 'p\n' : 'a\r\nb\r\n');
  const { 걸림, 버퍼 } = m.검증된파일(['tools/원장드레인.mjs', 'tools/기타.mjs'], { git, readFile });
  assert.deepEqual(걸림, ['tools/기타.mjs']);
  assert.ok(버퍼.has('tools/원장드레인.mjs'));
});

test('설치 자격: supabase-tier4-drain.json이 있으면 url · serviceRoleKey만 tier4-drain.json으로 싣고, 없거나 꼴이 틀리면 0바이트로 건너뛴다', async (t) => {
  const m = await imp('tools/자동화서버/설치.mjs');
  const d = tmp(t, 'creds');
  const o = (home) => ({ home, local: path.join(d, 'none'), store: () => null, mail: () => null });
  // 없음 — 기존 호출 그대로(etc 비어 있음, 목록에는 0바이트)
  const 없음 = m.credsPayload(o(path.join(d, 'nohome')));
  assert.deepEqual(JSON.parse(없음.payload).etc, {});
  assert.deepEqual(없음.목록.find(([n]) => n === 'tier4-drain.json'), ['tier4-drain.json', 0]);
  // 있음
  write(path.join(d, 'h1', 'SYNK_보안', 'supabase-tier4-drain.json'), `\uFEFF${JSON.stringify({ url: 'https://abcdefgh.supabase.co/', serviceRoleKey: SECRET, note: 'NOPE', SUPABASE_ANON_KEY: 'NOPE' })}`);
  const 있음 = m.credsPayload(o(path.join(d, 'h1')));
  const etc = JSON.parse(있음.payload).etc;
  assert.deepEqual(Object.keys(etc), ['tier4-drain.json']);
  assert.deepEqual(JSON.parse(Buffer.from(etc['tier4-drain.json'], 'base64').toString()), { url: 'https://abcdefgh.supabase.co', serviceRoleKey: SECRET });
  assert.ok(!JSON.stringify(있음.목록).includes(SECRET), '목록에는 이름과 크기뿐');
  // 꼴이 틀리면 건너뜀(던지지 않는다)
  for (const [i, v] of [{ url: 'https://abcdefgh.supabase.co' }, { serviceRoleKey: 'k' }, { url: 'http://abcdefgh.supabase.co', serviceRoleKey: 'k' }, { url: 'https://evil.example.com', serviceRoleKey: 'k' }, { url: 'https://u:p@abcdefgh.supabase.co', serviceRoleKey: 'k' }, { url: 'https://abcdefgh.supabase.co/rest', serviceRoleKey: 'k' }, '{깨짐'].entries()) {
    write(path.join(d, `b${i}`, 'SYNK_보안', 'supabase-tier4-drain.json'), typeof v === 'string' ? v : JSON.stringify(v));
    assert.deepEqual(JSON.parse(m.credsPayload(o(path.join(d, `b${i}`))).payload).etc, {}, String(i));
  }
});

// ---------- 서버준비.sh · 목록.json · 단위만들기.mjs ----------

test('서버준비 · 목록 · 단위: tier4-drain.json이 CRED_NAMES · 자격 검사 표 · 빈 기본값에 있고, ledger-drain과 sovereign-refresh만 그 자격을 싣는다', () => {
  const sh = 읽(path.join(AUTO, '서버준비.sh'));
  const names = /^CRED_NAMES=\((.+)\)$/m.exec(sh)[1].split(' ');
  assert.ok(names.includes('tier4-drain.json'));
  assert.ok(sh.includes('  "tier4-drain.json": (v) => '), 'install_creds 검사 표');
  // ensure_dirs: mail-accounts 기본값 바로 아래에 빈 객체 기본값
  const lines = sh.split('\n');
  const at = lines.findIndex((l) => l.includes('[ -s "$SECRETS/mail-accounts.json" ] ||'));
  assert.ok(at > 0);
  const next = lines.slice(at + 1, at + 3).join('\n');
  assert.ok(next.includes(`[ -s "$SECRETS/tier4-drain.json" ] || { printf '{}\\n' > "$SECRETS/tier4-drain.json"; chmod 0600 "$SECRETS/tier4-drain.json"; }`), next);
  // install_app에서 파일을 풀기 전에 실행하는 경로 검사를 그대로 시험한다.
  const install = sh.match(/^install_app\(\) \{[^]*?^\}/m)[0];
  const guard = install.match(/for \(const f of j\.files\) \{([^]*?)const buf = Buffer\.from/)[1];
  const added = JSON.parse(/const decision = (\[.*\])\.includes\(f\.path\)/.exec(guard)[1]);
  assert.deepEqual(added, ['tools/판단예산발급.mjs', 'packages/motif/src/gate.mjs', 'packages/motif/src/constants.mjs']);
  assert.ok(guard.includes('throw Error("BAD_PATH " + f.path);'));
  const checkPath = new Function('f', guard);
  for (const path of [...added, ...서버스크럽모듈, 'tools/원장드레인.mjs', 'tools/lib/a.js', 'tools/자동화서버/b.mjs', 'tools/cortex-native/pins.json']) {
    assert.doesNotThrow(() => checkPath({ path }), path);
  }
  for (const path of ['tools/lib/tier4-read.mjs', 'tools/원장드레인.mjs.bak', 'tools/다른.mjs', 'packages/x.mjs',
    'tools/cortex-native/pins.json.bak', 'tools/cortex-native/install.cjs', 'tools/cortex-native/crates/pins.json']) {
    assert.throws(() => checkPath({ path }), { message: 'BAD_PATH ' + path }, path);
  }
  // 목록 · 단위
  const 목록 = JSON.parse(읽(path.join(AUTO, '목록.json'))).units;
  const 자격단위 = ['ledger-drain', 'sovereign-refresh'];
  for (const u of 목록) assert.equal(u.credentials.includes('tier4-drain.json'), 자격단위.includes(u.id), u.id);
  for (const id of 자격단위) {
    const svc = 읽(path.join(AUTO, 'systemd', 'synk-auto-' + id + '.service'));
    assert.match(svc, /^LoadCredential=tier4-drain\.json:\/etc\/synk-auto\/secrets\/tier4-drain\.json$/m, id);
  }
  const r = spawnSync(process.execPath, [path.join(AUTO, '단위만들기.mjs'), '--검사'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('install-native는 복사한 바이트까지 검사하고 현재 핀과 최신 세 판을 보존한다', t => {
  const bash = process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash';
  if (process.platform === 'win32' && !fs.existsSync(bash)) return t.skip('bash 없음');
  const sh = 읽(path.join(AUTO, '서버준비.sh'));
  assert.match(sh, /^d \$ROOT\/bin 0755 root root -$/m);
  assert.match(sh, /install-native\) install_lock; install_native "\$@"/);
  assert.doesNotMatch(sh, /\b(?:rustc|cargo)\b/);
  const d = tmp(t, 'native');
  const bin = path.join(d, 'srv', 'bin');
  const elf = Buffer.from('\x7fELF\0bytes');
  const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');
  const name = 'synk-cortex-' + sha(elf).slice(0, 12);
  const old = [1, 2, 3, 4].map(n => 'synk-cortex-' + String(n).repeat(12));
  for (const [i, entry] of old.entries()) {
    const f = path.join(bin, entry);
    write(f, entry);
    fs.utimesSync(f, 100000 + i, 100000 + i);
  }
  write(path.join(bin, 'synk-cortex-other'), 'keep');
  write(path.join(d, 'opt/app/tools/cortex-native/pins.json'), JSON.stringify({ binaries: { 'linux-x64': { sha256: '1'.repeat(64) } } }));
  // 임시 폴더에서 실제 함수를 실행한다. 관리자 소유권 인자만 검사 후 생략한다.
  const functions = sh.slice(sh.indexOf('prune_native() {'), sh.indexOf('install_app() {')).replace('"$OPT/bin/node"', 'node');
  const script = [
    'set -euo pipefail', 'ROOT="$PWD/srv"', 'OPT="$PWD/opt"', 'say() { echo "$*"; }', 'die() { echo "$*" >&2; exit 1; }',
    sh.match(/^ensure_native_bin\(\) \{[^]*?^\}/m)[0],
    // 정상 경로만 ELF 실행을 모사한다. 실패 경로에서는 실제 가짜 ELF를 실행해 배치 거부를 확인한다.
    'smoke() { [ "$1" = "$stage/$name" ] && [ "$2" = --version ] && [ -f "$1" ] || return 1; if [ "$damage" = noexec ]; then "$@"; fi; }',
    functions.replace('"$stage/$name" --version', 'smoke "$stage/$name" --version'),
    'install() {',
    '  local dir=(); if [ "$1" = -d ]; then dir=(-d); shift; fi',
    '  [ "$1 $2 $3 $4 $5 $6" = "-o root -g root -m 0755" ] || exit 90',
    '  shift 6; command install "${dir[@]}" "$@"',
    '  if [ "$damage" = yes ] && [ "$1" = -- ]; then printf X >> "$3"; fi',
    '}',
    'src=/tmp/synk-auto-native-$1.bin; damage=$4',
    'trap \'if [ -f "$src" ]; then rm -f "$src"; exit 91; fi\' EXIT',
    'cp input "$src"', 'install_native "$src" "$2" "$3"',
  ].join('\n');
  const run = (bytes, hash = sha(bytes), size = bytes.length, damage = 'no') => {
    write(path.join(d, 'input'), bytes);
    return spawnSync(bash, ['-c', script, 'test', crypto.randomBytes(12).toString('hex'), hash, String(size), damage], { cwd: d, encoding: 'utf8' });
  };
  for (const bad of [run(elf, '0'.repeat(64)), run(elf, sha(elf), 1), run(Buffer.from('fake')), run(elf, sha(elf), elf.length, 'noexec')]) {
    assert.equal(bad.status, 1, bad.stderr);
  }
  assert.equal(fs.existsSync(path.join(bin, name)), false);
  const ok = run(elf);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(run(elf, sha(elf), elf.length, 'yes').status, 1);
  assert.deepEqual(fs.readFileSync(path.join(bin, name)), elf);
  assert.deepEqual(fs.readdirSync(bin).sort(), [name, old[0], old[2], old[3], 'synk-cortex-other'].sort());
});

test('서버준비: ensure_dirs의 빈 자격 기본값은 실제 bash에서 {}를 0600으로 두고, 있던 자격은 덮지 않는다', { skip: process.platform === 'win32' && !fs.existsSync('C:\\Program Files\\Git\\bin\\bash.exe') && 'bash 없음' }, (t) => {
  const bash = process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash';
  const syntax = spawnSync(bash, ['-n', path.join(AUTO, '서버준비.sh')], { encoding: 'utf8' });
  assert.equal(syntax.status, 0, syntax.stderr);
  const sh = 읽(path.join(AUTO, '서버준비.sh'));
  const line = sh.split('\n').find((l) => l.includes('[ -s "$SECRETS/tier4-drain.json" ] ||'));
  const d = tmp(t, 'sh');
  const secrets = path.join(d, 'secrets').replace(/\\/g, '/');
  fs.mkdirSync(secrets, { recursive: true });
  const go = () => spawnSync(bash, ['-c', `set -euo pipefail\nSECRETS="${secrets}"\n${line}`], { encoding: 'utf8' });
  assert.equal(go().status, 0);
  assert.equal(읽(path.join(secrets, 'tier4-drain.json')), '{}\n');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(secrets, 'tier4-drain.json')).mode & 0o777, 0o600);
  fs.writeFileSync(path.join(secrets, 'tier4-drain.json'), '{"url":"https://a.supabase.co","serviceRoleKey":"k"}');
  assert.equal(go().status, 0);
  assert.match(읽(path.join(secrets, 'tier4-drain.json')), /serviceRoleKey/, '있던 자격은 덮지 않는다');
});

test('서버 자격 검사 표: tier4-drain.json은 https://<ref>.supabase.co와 키가 있어야 받는다', () => {
  const sh = 읽(path.join(AUTO, '서버준비.sh'));
  const row = sh.split('\n').find((l) => l.startsWith('  "tier4-drain.json": (v) => '));
  const str = (v) => typeof v === 'string' && v.length > 0;
  const check = new Function('str', `return ${row.trim().replace(/^"tier4-drain\.json":\s*/, '').replace(/,$/, '')};`)(str);
  assert.equal(check({ url: 'https://abcdefgh.supabase.co', serviceRoleKey: 'k' }), true);
  for (const v of [{}, { url: 'https://abcdefgh.supabase.co' }, { url: 'https://evil.example.com', serviceRoleKey: 'k' }, { url: 'https://abcdefgh.supabase.co/x', serviceRoleKey: 'k' }, { url: 'https://abcdefgh.supabase.co', serviceRoleKey: 'a b' }]) assert.equal(check(v), false, JSON.stringify(v));
});

test('tools/자동화서버/ 아래 모든 파일은 LF이고(CRLF 0건), 예약 스크립트는 PowerShell 5.1 표준 패턴을 따른다', () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
  const crlf = walk(AUTO).filter((f) => fs.readFileSync(f).includes(13));
  assert.deepEqual(crlf.map((f) => path.relative(REPO, f)), []);
  const ps = 읽(path.join(REPO, 'tools', '코텍스원장예약설치.ps1'));
  assert.ok(ps.startsWith('\uFEFF'), 'PowerShell 5.1이 한글을 읽도록 BOM');
  for (const k of ['SupportsShouldProcess', '[switch]$Uninstall', "'SYNK 코텍스 원장드레인'", "'SYNK 코텍스 주간증류'", "tools\\원장드레인.mjs", "tools\\고유엔진주간증류.mjs", "tools\\숨김실행.py", "synk\\ops\\SYNK-appsscript", '-RepetitionInterval (New-TimeSpan -Hours 1)', "At = '00:55'", '-DaysOfWeek Sunday', "At = '04:00'", '--json', '$PSCmdlet.ShouldProcess', 'Unregister-ScheduledTask', '-MultipleInstances IgnoreNew']) assert.ok(ps.includes(k), k);
});

test('원장 예약 세 개의 대상, 시작 시각과 반복 간격을 확인한다', () => {
  const ps = 읽(path.join(REPO, 'tools', '코텍스원장예약설치.ps1'));
  const tasks = ps.split(/\r?\n/).filter(line => line.includes("Name = 'SYNK 코텍스"));
  assert.equal(tasks.length, 3);
  for (const [name, script, limit, minutes, kind, at] of [
    ['원장드레인', '원장드레인', 280, 10, 'Hourly', '00:55'],
    ['주간증류', '고유엔진주간증류', 600, 15, 'Weekly', '04:00'],
    ['원장스크럽', '원장스크럽검증', 280, 10, 'TwiceDaily', '04:15'],
  ]) {
    const expected = `Name = 'SYNK 코텍스 ${name}'; Script = 'tools\\${script}.mjs'; Limit = ${limit}; Minutes = ${minutes}; Kind = '${kind}'; At = '${at}'`;
    assert.ok(tasks.some(line => line.includes(expected)), expected);
  }
  assert.match(ps, /'TwiceDaily'\) \{\s+\$trigger = New-ScheduledTaskTrigger -Once -At \$at -RepetitionInterval \(New-TimeSpan -Hours 12\)/);
});

test('코텍스원장예약설치.ps1 A1 · GA8: WindowsApps 0바이트 pythonw 스텁을 건너뛰고, 첫 등록 전에 모든 대상 도구를 한꺼번에 확인한다', () => {
  const ps = 읽(path.join(REPO, 'tools', '코텍스원장예약설치.ps1'));
  for (const k of ["-like '*\\Microsoft\\WindowsApps\\*'", '$item.Length -gt 0', 'Get-Command pythonw.exe -All', 'if (Test-RealPythonw $found.Source)', 'if (Test-RealPythonw $candidate)']) assert.ok(ps.includes(k), k);
  const pre = ps.indexOf('$missing = @($Tasks');
  assert.ok(pre > 0 && ps.indexOf('if ($missing.Count -gt 0) { throw') > pre);
  assert.ok(pre < ps.indexOf('Register-ScheduledTask -TaskPath'), '사전 검사가 첫 등록보다 앞');
  const loop = ps.search(/foreach\s*\(\$t\s+in\s+\$Tasks\)\s*\{\r?\n\s*\$script/);
  assert.ok(loop > 0 && pre < loop, '사전 검사가 등록 반복보다 앞(LF · CRLF 모두)');
});

test('코텍스원장예약설치.ps1 GA8 실행: 도구가 하나라도 없는 저장소면 아무 예약도 등록하지 않고 오류로 끝난다', { skip: process.platform !== 'win32' && 'Windows 전용' }, (t) => {
  const d = tmp(t, 'ps-missing');
  write(path.join(d, 'tools', '원장드레인.mjs'), '// 있음\n');
  write(path.join(d, 'tools', '고유엔진주간증류.mjs'), '// 있음\n');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(REPO, 'tools', '코텍스원장예약설치.ps1'), '-RepoRoot', d, '-WhatIf'], { encoding: 'utf8', timeout: 120_000 });
  assert.notEqual(r.status, 0, r.stdout);
  // 콘솔 글은 코드 페이지에 따라 한글이 깨지므로 경로 꼴과 ShouldProcess(WhatIf) 출력 유무만 본다
  assert.match(r.stdout + r.stderr, /tools\\[^\r\n]*\.mjs/);
  assert.doesNotMatch(r.stdout + r.stderr, /WhatIf:|Register-ScheduledTask" /, '어느 예약도 등록 단계로 가지 않는다');
});

test('코텍스원장예약설치.ps1: Windows PowerShell 5.1 파서 오류 0건', { skip: process.platform !== 'win32' && 'Windows 전용' }, () => {
  const file = path.join(REPO, 'tools', '코텍스원장예약설치.ps1').replace(/'/g, "''");
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$e=$null;$t=$null;[void][System.Management.Automation.Language.Parser]::ParseFile('${file}',[ref]$t,[ref]$e);Write-Output ('ERRORS=' + $e.Count)`], { encoding: 'utf8', timeout: 120_000 });
  assert.match(r.stdout, /ERRORS=0/, r.stdout + r.stderr);
});
