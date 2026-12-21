import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sha256Hex } from '../tools/lib/cortex-common.cjs';
import { OS잠금 } from '../tools/lib/OS잠금.js';
import bridge from '../tools/lib/판단모델연결.js';
import gate from '../tools/lib/관문고유진단.js';
import { 고유엔진건강점검 } from '../tools/lib/고유엔진점검.js';
import { 포집최종확인판정 } from '../tools/최종확인.js';
import { 포집올리기전검사판정 } from '../tools/올리기전검사.js';
import { FIX, LOOK } from '../tools/lib/게시글규칙.js';
import { inspectTestWeakening } from '../tools/lib/시험약화점검.js';

const temp = t => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gate-advisory-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const cases = [
  ['finalCheck', { brand: 'lab', videoCount: 1 }, 'minor_defect'],
  ['finalCheck', { category: 'quality', videoCount: 1, defectCount: 0, findingCount: 1, passed: false }, 'minor_defect'],
  ['testWeakening', { truncated: false, findingCount: 1 }, 'weakened'],
  ['testWeakening', { truncated: false, findingCount: 0 }, 'clean'],
];
function policy(nowMs = Date.now()) {
  const rules = cases.map(([profile, features, label]) => {
    const { task, choices } = gate.profiles[profile];
    return { ...bridge.sovereignInput(task, features, 'choice', choices), outcome: 'GRADUATED', promotable: true, label, confidence: 0.95 };
  });
  const sovereignPack = { schema: 'synk-sovereign-pack/v1', featureSchemaVersion: bridge.FINAL_CHECK_FEATURE_SCHEMA_VERSION,
    mode: 'ACTIVE', promotable: true, rules };
  const models = ['taste', 'guard'].map(prefix => ({
    model_id: prefix + '-v1', role: bridge.sovereignEngines[prefix], task_role: prefix, engine_family: bridge.sovereignFamilies[prefix],
    artifact_sha256: sha256Hex(JSON.stringify(sovereignPack)), effective_retrain_due_at: new Date(nowMs + 86400000).toISOString(),
  }));
  return { sovereignManifest: { schema: 'synk-sovereign-manifest/v1', syncedAt: nowMs, models }, sovereignPack, nowMs };
}
function files(dir) {
  const env = { NODE_TEST_CONTEXT: 'child-v8', SYNK_SOVEREIGN_MANIFEST_PATH: path.join(dir, 'm.json'), SYNK_SOVEREIGN_PACK_PATH: path.join(dir, 'p.json'),
    SYNK_FINAL_CHECK_ADVISORY_STATS: path.join(dir, 'taste-final-check-advisory.json'),
    SYNK_WEAKENING_ADVISORY_STATS: path.join(dir, 'guard-test-weakening-advisory.json') };
  const { sovereignManifest, sovereignPack } = policy();
  fs.writeFileSync(env.SYNK_SOVEREIGN_MANIFEST_PATH, JSON.stringify(sovereignManifest));
  fs.writeFileSync(env.SYNK_SOVEREIGN_PACK_PATH, JSON.stringify(sovereignPack));
  return env;
}

test('두 관문의 세 특징 조합은 동기 평가하고 파일, 원문, 식별자를 버린다', () => {
  for (const [profile, features, verdict] of cases) {
    const result = gate.평가관문고유동기({ profile, features: { ...features, text: 'private', file: 'private', diffDigest: 'private' }, ...policy() });
    assert.deepEqual(result, { ok: true, task: gate.profiles[profile].task, provider: 'synk-sovereign', features, verdict, confidence: 0.95 });
    for (const key of ['SYNK_SOVEREIGN_ENGINE', 'SYNK_DECISION_MODEL', 'SYNK_AGENT_LOOP_V1']) {
      assert.equal(gate.평가관문고유동기({ profile, features, ...policy(), env: { [key]: 'off' } }).fallback, true);
    }
  }
});

test('낡은 매니페스트, 중복 역할, 재학습 만료, 변조와 구판 특징은 적중으로 세지 않는다', t => {
  const [profile, features] = cases[0];
  for (const mutate of [
    m => { m.syncedAt -= 86400001; }, m => { m.syncedAt += 60001; }, m => { m.models.push(m.models[0]); },
    m => { m.models[0].effective_retrain_due_at = '2020-01-01T00:00:00Z'; },
    m => { m.models[0].retrain_due_at = 'invalid'; }, m => { m.models[0].missing_training_batch = true; },
    m => { m.models[0].artifact_sha256 = '0'.repeat(64); },
    (m, p) => { p.featureSchemaVersion = 1; m.models[0].artifact_sha256 = sha256Hex(JSON.stringify(p)); },
  ]) {
    const opts = policy();
    mutate(opts.sovereignManifest, opts.sovereignPack);
    assert.equal(gate.평가관문고유동기({ profile, features, ...opts }).fallback, true);
  }
  const env = files(temp(t)), opts = { profile, features, env };
  assert.ok(gate.평가관문고유동기(opts).ok);
  const file = env.SYNK_SOVEREIGN_PACK_PATH;
  fs.writeFileSync(file + '.next', fs.readFileSync(file, 'utf8').replace('minor_defect', 'minor_defecX'));
  fs.renameSync(file + '.next', file);
  assert.ok(gate.평가관문고유동기(opts).fallback);
});

test('유효 재학습 기한은 필수이며 선택 기한도 값이 있으면 미래 시각이어야 한다', () => {
  const [profile, features] = cases[0];
  const opts = policy(), model = opts.sovereignManifest.models[0];
  const evaluate = () => gate.평가관문고유동기({ profile, features, ...opts });
  const future = model.effective_retrain_due_at;
  model.retrain_due_at = null;
  assert.equal(evaluate().ok, true);
  model.retrain_due_at = future;
  assert.equal(evaluate().ok, true);
  for (const due of [null, opts.nowMs + 60000, 'invalid', new Date(opts.nowMs).toISOString()]) {
    model.effective_retrain_due_at = due;
    assert.equal(evaluate().fallback, true);
  }
  delete model.effective_retrain_due_at;
  assert.equal(evaluate().fallback, true);
  model.effective_retrain_due_at = future;
  model.retrain_due_at = new Date(opts.nowMs).toISOString();
  assert.equal(evaluate().fallback, true);
});

test('재학습 기한은 달력에 있는 날짜와 유효한 현지 시각만 허용한다', () => {
  const [profile, features] = cases[0];
  const opts = policy(Date.parse('2026-12-20T00:00:00Z'));
  const model = opts.sovereignManifest.models[0];
  const evaluate = () => gate.평가관문고유동기({ profile, features, ...opts });
  for (const field of ['effective_retrain_due_at', 'retrain_due_at']) {
    for (const due of ['2027-02-30T00:00:00Z', '2027-02-29T00:00:00+09:00', '2027-04-31T12:00:00Z',
      '2027-01-01T24:00:00Z', '2027-01-01T23:60:00Z', '2027-01-01T23:00:60Z', '2027-01-01T12:00:00']) {
      model[field] = due;
      assert.equal(evaluate().fallback, true, field + ' ' + due);
    }
    model[field] = '2028-02-29T00:00:00.123+09:00';
    assert.equal(evaluate().ok, true);
  }
});

test('정책팩의 크기와 시각이 같아도 제자리 변조 직후 원본 해시와 대조한다', t => {
  const [profile, features] = cases[0], env = files(temp(t));
  const file = env.SYNK_SOVEREIGN_PACK_PATH, opts = { profile, features, env };
  const original = fs.readFileSync(file, 'utf8');
  const changed = original.replace('0.95', '0.85');
  assert.notEqual(sha256Hex(changed), sha256Hex(original));
  const stamp = new Date('2026-01-01T00:00:00Z');
  fs.utimesSync(file, stamp, stamp);
  const before = fs.lstatSync(file);
  assert.equal(gate.평가관문고유동기(opts).ok, true);
  fs.writeFileSync(file, changed, { flag: 'r+' });
  fs.utimesSync(file, stamp, stamp);
  const after = fs.lstatSync(file);
  for (const key of ['size', 'mtimeMs', 'dev', 'ino']) assert.equal(after[key], before[key]);
  // utimes로 되돌릴 수 없는 ctime도 같은 해상도 구간에 머문 경우를 재현한다.
  const lstat = fs.lstatSync;
  t.mock.method(fs, 'lstatSync', (target, ...args) => target === file ? before : lstat(target, ...args));
  assert.equal(gate.평가관문고유동기(opts).fallback, true);
});

test('캐시가 있어도 열린 정책팩이 사전 확인한 파일과 다르면 거부한다', t => {
  const [profile, features] = cases[0], env = files(temp(t));
  const evaluate = () => gate.평가관문고유동기({ profile, features, env });
  assert.equal(evaluate().ok, true);
  const pack = fs.lstatSync(env.SYNK_SOVEREIGN_PACK_PATH);
  const fstat = fs.fstatSync;
  let mismatch;
  t.mock.method(fs, 'fstatSync', (fd, ...args) => {
    const opened = fstat(fd, ...args);
    if (opened.dev === pack.dev && opened.ino === pack.ino) Object.assign(opened, mismatch);
    return opened;
  });
  for (mismatch of [{ dev: -1 }, { ino: -1 }, { size: pack.size + 1 }, { isFile: () => false }]) {
    assert.equal(evaluate().fallback, true);
  }
  mismatch = {};
  assert.equal(evaluate().ok, true);
});

test('최종 확인과 게시 전 검사는 실제 판정을 보존하고 외부 모델 지적과 불완전한 통과를 제외한다', async t => {
  const env = files(temp(t)), profile = 'finalCheck';
  const bundle = { name: 'private-name', prep: { 브랜드: 'LAB' } }, record = { 파일: [{ 경로: 'private-file', 해시: 'private-hash' }] };
  const actual = { ...record, 결과: '통과', 메모: 'private-memo' };
  const initial = structuredClone(actual);
  await 포집최종확인판정(bundle, actual, { env });
  assert.deepEqual(actual, initial);
  const findings = [{ code: 'aesthetic-error', level: FIX, message: 'private-message' }, { code: 'layout', level: LOOK }];
  await 포집올리기전검사판정(bundle, record, findings, { env });
  await 포집올리기전검사판정(bundle, record, findings, { env });
  await 포집올리기전검사판정(bundle, record, [], { env, noSave: true });
  await 포집올리기전검사판정(bundle, record, [], { env, skipOcr: true });
  const data = gate.읽기관문자문통계({ profile, env });
  assert.deepEqual([data.total, data.hits, data.agreed, data.disagreed], [2, 2, 1, 1]);
  assert.deepEqual(data.byVerdict, { pass: { total: 1, hits: 1, agreed: 0 }, minor_defect: { total: 1, hits: 1, agreed: 1 } });
  assert.doesNotMatch(JSON.stringify(data), /private/);
});

test('시험 약화 자문은 깨진 파일이나 잠금이 있어도 동기 반환값과 지적을 바꾸지 않는다', t => {
  const workDir = temp(t), env = files(workDir), profile = 'testWeakening';
  const diff = "diff --git a/tests/private.js b/tests/private.js\n--- a/tests/private.js\n+++ b/tests/private.js\n@@ -0,0 +1 @@\n+test.skip('private-data', fn);\n";
  const run = (text, env) => inspectTestWeakening({ workDir, env,
    spawnSyncImpl: (_, args) => ({ status: 0, stdout: args.includes('diff') ? text : '' }) });
  const before = run(diff, { NODE_TEST_CONTEXT: 'child-v8' });
  assert.equal(before.weakened, true);
  assert.deepEqual(run(diff, env), before);
  assert.equal(run('', env).weakened, false);
  const stats = gate.읽기관문자문통계({ profile, env });
  assert.deepEqual([stats.total, stats.agreed], [2, 2]);
  assert.doesNotMatch(JSON.stringify(stats), /private/);
  const file = env.SYNK_WEAKENING_ADVISORY_STATS, lock = OS잠금(file + '.lock.sqlite');
  try {
    assert.deepEqual(run(diff, env), before);
    assert.equal(gate.기록관문자문통계({ profile, env, key: 'busy', actualVerdict: 'clean' }).reason, 'LOCKED');
  } finally { lock.풀기(); }
  fs.writeFileSync(file, '{');
  assert.deepEqual(run(diff, env), before);
  assert.equal(fs.readFileSync(file, 'utf8'), '{');
});

test('시험 격리, 두 관문 통계의 독립된 경로와 아침 점검 알림을 확인한다', t => {
  const dir = temp(t), env = files(dir);
  const paths = { manifestPath: path.join(dir, 'missing-m'), packPath: path.join(dir, 'missing-p') };
  const isolated = { NODE_TEST_CONTEXT: 'child-v8', XDG_STATE_HOME: dir, LOCALAPPDATA: dir };
  const initial = 고유엔진건강점검({ ...paths, env: isolated });
  for (const [profile, features, actualVerdict] of [cases[0], cases[2]]) {
    const input = { profile, key: 'a', features, actualVerdict };
    assert.equal(gate.기록관문자문통계({ ...input, env: isolated }).skipped, true);
    assert.equal(gate.읽기관문자문통계({ profile, env: isolated }), null);
    assert.ok(gate.기록관문자문통계({ ...input, env }).recorded);
    assert.ok(gate.기록관문자문통계({ ...input, env }).duplicate);
  }
  const { tasteFinalCheckAdvisory, guardWeakeningAdvisory, ...after } = 고유엔진건강점검({ ...paths, env });
  assert.deepEqual(initial, after);
  const expected = { total: 1, hits: 1, misses: 0, agreed: 1, disagreed: 0, hitRate: 1, agreeRate: 1 };
  assert.deepEqual(tasteFinalCheckAdvisory, expected);
  assert.deepEqual(guardWeakeningAdvisory, expected);
  fs.writeFileSync(env.SYNK_FINAL_CHECK_ADVISORY_STATS, ' '.repeat(32769));
  const broken = 고유엔진건강점검({ ...paths, env: isolated, tasteFinalCheckAdvisoryStatsFile: env.SYNK_FINAL_CHECK_ADVISORY_STATS });
  assert.deepEqual(broken, { ...initial, tasteFinalCheckAdvisory: null });
});

test('아침 점검은 세 자문을 보고서에만 집계하고 알림은 늘리지 않는다', async t => {
  const { default: morning } = await import('../tools/아침점검.js');
  const { default: mail } = await import('../tools/lib/메일고유진단.js');
  const dir = temp(t), env = files(dir);
  env.SYNK_MAIL_ADVISORY_SERVER_STATS = path.join(dir, 'server.json');
  const now = new Date('2026-12-19T00:00:00Z'), checkedAt = now.toISOString();
  const write = (name, data) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, JSON.stringify(data));
    return file;
  };
  const options = {
    now, env, dryRun: true, 점검방: path.join(dir, 'morning'), gitLockLogFile: path.join(dir, 'lock.jsonl'),
    sovereignManifestPath: path.join(dir, 'missing-manifest'), sovereignPackPath: path.join(dir, 'missing-pack'),
    sovereignStateFile: path.join(dir, 'state.json'),
    backupHealthFile: write('backup.json', { schemaVersion: 1, checkedAt,
      components: ['server', 'onedrive'].map(id => ({ id, label: id, status: 'healthy', lastSuccessAt: checkedAt, codes: [] })) }),
    opsStatusFile: write('ops.json', { schemaVersion: 1, checkedAt, state: 'ok', behind: 0, unpushed: 0, head: 'abc1234' }),
    uptimeSeconds: 7200, skipFieldNoteArchive: true, skipTempSweep: true, skipWorkflowBoardSync: true,
    staleWorktreesCheck: () => [], docHealthCheck: () => [], fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
    실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
    readSnsRemote: async () => ({ appRunning: true, connections: [{ platform: 'youtube', state: 'connected', checkedAt }],
      inbox: [], jobs: { total: 2, overdue: 0, recentFailed: 0 } }),
  };
  const initial = await morning.실행(options);
  for (const [profile, features, actualVerdict] of [cases[1], cases[3]]) {
    assert.ok(gate.기록관문자문통계({ profile, features, actualVerdict, key: 'k', env }).recorded);
  }
  const statsFile = path.join(dir, 'local.json');
  mail.기록메일자문통계({ key: 'k', actualVerdict: 'skip', statsFile });
  write('server.json', mail.요약메일자문통계(mail.읽기메일자문통계({ statsFile })));
  const result = await morning.실행(options);
  for (const key of ['motifMailAdvisory', 'tasteFinalCheckAdvisory', 'guardWeakeningAdvisory']) {
    assert.equal(initial.sovereign[key], null);
    assert.equal(result.sovereign[key].total, 1);
  }
  assert.equal(result.counts.attention, initial.counts.attention);
  assert.doesNotMatch(result.text, /자문|Advisory/);
});
