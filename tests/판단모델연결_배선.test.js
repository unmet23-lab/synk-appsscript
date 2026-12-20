'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { sha256Hex } = require('../tools/lib/cortex-common.cjs');
const bridge = require('../tools/lib/판단모델연결.js');
const { inspectBoardCard } = require('../tools/lib/이해도연결.js');
const { 고유추천 } = require('../tools/고르심장부.js');
const { 게시관문권고 } = require('../tools/올리기전검사.js');
const native = require('../tools/lib/cortex-native-bridge.cjs');

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cortex-wiring-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function policy(req, label, featureSchemaVersion) {
  const { task } = req.sovereignState;
  const key = bridge.sovereignInput(task, req.sovereignState, 'choice', req.choices);
  assert.ok(key);
  const prefix = bridge.sovereignPrefixOf(task);
  const sovereignPack = { schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE', promotable: true,
    rules: [{ ...key, label, outcome: 'GRADUATED', promotable: true }] };
  if (featureSchemaVersion !== undefined) sovereignPack.featureSchemaVersion = featureSchemaVersion;
  const sovereignManifest = { schema: 'synk-sovereign-manifest/v1', syncedAt: req.nowMs ?? Date.now(), models: [{
    task_role: prefix, role: key.engine, engine_family: bridge.sovereignFamilies[prefix], model_id: 'fixture',
    artifact_sha256: sha256Hex(JSON.stringify(sovereignPack)), effective_retrain_due_at: null,
  }] };
  return { sovereignManifest, sovereignPack };
}

test('고르심은 단계별 표준 메뉴만 보내고 졸업 규칙으로만 추천한다', async t => {
  const original = bridge.tryDecideChoice;
  const calls = [];
  const nowMs = Date.now();
  assert.equal(await 고유추천({ 단계: '이미지', 후보: ['photo', 'illustration'] }), null);
  t.mock.method(bridge, 'tryDecideChoice', req => {
    calls.push(req);
    return original({ ...req, ...policy(req, req.choices[0]) });
  });
  for (const [단계, 후보, label] of [
    ['이미지', ['photo', 'illustration'], 'illustration'],
    ['이미지', ['A=사진', 'B=일러스트'], 'illustration'],
    ['소리', ['대화', '내레이션', '무음'], 'dialogue'],
    ['글자', [{ 이름: 'B', 설명: '제목' }, { 이름: 'A', 설명: '자막' }], 'caption'],
  ]) assert.equal(await 고유추천({ 단계, 후보, nowMs, env: {} }), label);
  assert.equal(await 고유추천({ 단계: '이미지', 후보: ['A', '개인 원문'] }), null);
  assert.deepEqual(calls.map(c => c.sovereignState), ['image', 'image', 'audio', 'text'].map(s => ({ task: 'taste.goreusim.' + s })));
  assert.ok(calls.every(c => c.provider === 'synk-sovereign' && c.dataClass === 'public_non_pii'));
  assert.doesNotMatch(JSON.stringify(calls), /개인 원문/);
});

test('게시 관문은 고유 판정과 관계없이 걸린 항목과 기존 판정을 유지한다', async t => {
  const original = bridge.tryDecideChoice;
  const calls = [];
  t.mock.method(bridge, 'tryDecideChoice', req => {
    calls.push(req);
    return original({ ...req, ...policy(req, 'pass_all_gates') });
  });
  const fixes = Object.freeze([Object.freeze({ code: 'fix', message: '비공개 원문' })]);
  assert.equal(await 게시관문권고(fixes, [], {}), 'hold_failed_gate');
  assert.deepEqual(calls[0].sovereignState, { task: 'taste.publish_gate.verdict', category: 'quality', passed: false, failedGateCount: 1 });
  assert.doesNotMatch(JSON.stringify(calls), /비공개/);
  assert.equal(fixes.length, 1);
  assert.equal(await 게시관문권고([], [], { SYNK_SOVEREIGN_ENGINE: 'off' }), null);
});

test('게시 판정 전용 규칙이 없으면 주간 증류의 자체 검사 특징만 대조하고 걸림을 유지한다', async t => {
  const original = bridge.tryDecideChoice;
  const calls = [];
  let version;
  t.mock.method(bridge, 'tryDecideChoice', req => {
    if (req.sovereignState.task !== 'taste.final_check.verdict') return { ok: false };
    calls.push(req);
    return original({ ...req, ...policy(req, 'pass', version) });
  });
  const fixes = [{ code: 'caption', message: '검사 원문' }];
  assert.equal(await 게시관문권고(fixes, [{ code: 'audio-audit' }], {}, 3), null);
  version = 2;
  assert.equal(await 게시관문권고(fixes, [{ code: 'audio-audit' }], {}, 3), 'hold_failed_gate');
  assert.deepEqual(calls[0].sovereignState, {
    task: 'taste.final_check.verdict', category: 'quality', videoCount: 3, defectCount: 1, findingCount: 0, passed: false,
  });
  assert.doesNotMatch(JSON.stringify(calls), /검사 원문|caption|audio-audit/);
  assert.equal(await 게시관문권고([], [], {}, 3), 'pass_all_gates');
});

test('이해도 검문은 원문 없이 보수적 권고만 보강하고 L0 차단을 유지한다', t => {
  const mainRepo = temp(t);
  const dir = path.join(mainRepo, 'docs', '오리진', '판');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(mainRepo, 'tools'));
  fs.writeFileSync(path.join(mainRepo, 'tools', '이해도검문.mjs'), '');
  fs.writeFileSync(path.join(dir, 'secret-card.md'), '장 원문');
  const run = (pass = true) => inspectBoardCard({
    mainRepo, cardId: 'secret-card', env: {}, enforce: true,
    spawnSyncImpl: () => ({ status: pass ? 0 : 2, stdout: JSON.stringify({
      pass, comprehension_preflight_score: pass ? 1 : 0.1, blocked: pass ? [] : ['비공개'],
      parts: { existence: 0.9876, verification: 1, clarity: 0.8 },
    }) }),
  });
  const initial = run(), blocked = run(false);
  assert.equal(initial.advisory, false);
  assert.equal(blocked.hardBlocked, true);
  const original = bridge.tryDecideChoice;
  const calls = [];
  let label = 'pass', expired = false;
  t.mock.method(bridge, 'tryDecideChoice', req => {
    calls.push(req);
    const p = policy(req, label);
    if (expired) p.sovereignManifest.syncedAt -= 86_400_100;
    return original({ ...req, ...p });
  });
  assert.deepEqual(run(), initial);
  assert.deepEqual(run(false), blocked);
  for (label of ['advisory', 'hard_block']) {
    assert.deepEqual(run(), { ...initial, advisory: true, details: { ...initial.details, sovereignVerdict: label } });
  }
  expired = true;
  assert.deepEqual(run(), initial);
  assert.deepEqual(calls[0].sovereignState, {
    task: 'guard.comprehension.preflight', structured: false, enforce: true, existenceMilli: 988,
    verificationMilli: 1000, clarityMilli: 800, forbiddenCount: 0,
  });
  assert.doesNotMatch(JSON.stringify(calls), /secret-card|장 원문|비공개/);
});

test('선필터는 전부 정밀 검사할 때만 외부 문법 채점을 생략한다', async t => {
  const { L1문법선필터 } = require('../tools/lib/현지어선검사.js');
  const 목록 = [{ 원문: '첫째', 글: 'Private text' }, { 원문: '둘째', 글: '' }];
  const spoolDir = temp(t);
  for (const choice of ['all_system2', 'all_confident', 'mixed_route', 'unavailable', 'error']) {
    const calls = [];
    const 연결 = {
      PUBLIC: bridge.PUBLIC,
      tryDecideChoice(req) {
        calls.push(req);
        if (choice === 'error') throw Error('temporary');
        if (choice === 'unavailable') return { ok: false, choice: 'all_system2' };
        return bridge.tryDecideChoice({ ...req, ...policy(req, choice) });
      },
      async tryDecideScore(req) {
        calls.push(req);
        return { ok: true, provider: 'fixture', answers: { l0: { score: 3 } } };
      },
    };
    const r = await L1문법선필터(목록, { 언어코드: 'en', 연결, env: {}, spoolDir });
    assert.equal(calls[0].provider, 'synk-sovereign');
    assert.deepEqual(calls[0].sovereignState, {
      task: 'fluency.locale_prefilter.verdict', lang: 'en', totalLines: 2, l0FailedCount: 1,
    });
    assert.doesNotMatch(JSON.stringify(calls[0]), /첫째|둘째|Private text/);
    if (choice === 'all_system2') {
      assert.equal(calls.length, 1);
      assert.equal(r.reason, 'sovereign_all_system2');
      assert.equal(r.provider, 'synk-sovereign');
      assert.ok(r.L2전환필요 && !r.통과);
      assert.deepEqual(r.모호, 목록);
      assert.deepEqual(r.L0불합격.map(x => x.줄), [목록[1]]);
      assert.deepEqual(r.System2, 목록);
      assert.deepEqual(r.확신, []);
    } else {
      assert.equal(calls.length, 2);
      assert.ok(!Object.hasOwn(calls[1], 'sovereignState'));
      assert.match(calls[1].questions.l0.instructions, /Private text/);
      assert.deepEqual(r.확신, [목록[0]]);
      assert.deepEqual(r.System2, [목록[1]]);
    }
  }
  const rows = fs.readdirSync(spoolDir).map(n => JSON.parse(fs.readFileSync(path.join(spoolDir, n), 'utf8')));
  assert.equal(rows.filter(r => r.executionLayer === 'L1_SOVEREIGN_MODEL').length, 1);
  assert.doesNotMatch(JSON.stringify(rows), /첫째|둘째|Private text/);
});

test('Motif 메일 판정은 옛 특징 키를 유지하고 새 발송 신호는 불리언만 구분한다', () => {
  const old = { category: 'info', urgent: false, structured: false };
  const input = state => bridge.sovereignInput('motif.mail_triage.verdict', state, 'choice', ['skip', 'review']);
  assert.equal(input(old).featureKey, JSON.stringify(old));
  const review = { ...old, hasUnsubscribe: true, autoSubmitted: false, isBulk: false };
  const skip = { ...review, isBulk: true };
  assert.notEqual(input(review).featureKey, input(skip).featureKey);
  for (const key of ['hasUnsubscribe', 'autoSubmitted', 'isBulk']) {
    const state = { ...review, [key]: !review[key] };
    assert.deepEqual(JSON.parse(input(state).featureKey), state);
    assert.equal(input({ ...review, [key]: 'yes' }), null);
  }
});

test('WAL 관측은 UTC 날짜로 분리하고 시험 경로를 명시한 호출만 기록한다', async t => {
  const root = temp(t);
  const env = { SYNK_CORTEX_TELEMETRY_DIR: root, SYNK_CORTEX_NATIVE: 'off' };
  assert.equal(native.resolveWalTelemetryDir(env), root);
  assert.equal(native.recordWalTelemetry({ env: {}, engine: 'rust' }), undefined);
  const nowMs = Date.parse('2026-01-01T23:59:59.998Z');
  for (const [engine, diff] of [['rust', 1], ['js', 0], ['rust', 2]]) {
    native.recordWalTelemetry({ env, nowMs: nowMs + diff, engine, source: 'test' });
  }
  const read = day => JSON.parse(fs.readFileSync(path.join(root, 'wal-' + day + '.json'), 'utf8'));
  assert.deepEqual(read('2026-01-01'), { source: 'test', date: '2026-01-01', native: 1, fallback: 1,
    firstObservedAtMs: nowMs, lastObservedAtMs: nowMs+1, updatedAt: '2026-01-01T23:59:59.999Z' });
  assert.equal(read('2026-01-02').native, 1);
  const today = new Date().toISOString().slice(0, 10);
  const opts = { env, jsFallback: () => ({ done: true }) };
  native.runNativeCommandSync({ ...opts, cmd: 'wal-commit' });
  await native.runNativeCommand({ ...opts, cmd: 'wal-recover' });
  native.runNativeCommandSync({ ...opts, cmd: 'import-graph' });
  assert.equal(read(today).fallback, 2);
  const bad = { ...env, SYNK_CORTEX_TELEMETRY_DIR: path.join(root, 'wal-2026-01-01.json') };
  assert.equal(native.runNativeCommandSync({ ...opts, env: bad, cmd: 'wal-recover' }).result.done, true);
});
