import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import wal from '../tools/worker-loop/wal-bridge.cjs';
import acl from '../tools/worker-loop/win32-acl.cjs';
import model from '../tools/lib/판단모델.js';
import decision from '../tools/lib/판단모델연결.js';
import { ALLOWED_TASK_SIGNATURES } from '../tools/고유엔진주간증류.mjs';
import { SELF_SOURCES } from '../tools/고유엔진증류팩.mjs';
import capture from '../tools/lib/고유학습포집.js';
import { collectLedgerSnapshot } from '../tools/원장스크럽검증.mjs';
import { DatabaseSync } from 'node:sqlite';
import { example, INTERNAL_L2_RULE_PROVIDERS, INTERNAL_L0_RULE_PROVIDERS, INTERNAL_DELAYED_REWARD_PROVIDERS,
  multiEngineExtractionSql, rehearseMultiEngine, runMultiEngineRehearsal,
  publishSovereignArtifacts, evaluateSovereignPack } from '../tools/결정론리허설.mjs';
import bridge from '../tools/lib/cortex-native-bridge.cjs';
import { checkLogs, fallbackStatus, logReceipt, sources, retirement, statusSql, targets } from '../tools/은퇴판정.mjs';

test('ACL 도우미는 WAL 폴백 없이 실행되고 PowerShell 일시 오류만 다시 탐지한다', async () => {
  for (const key of Object.keys(acl)) assert.equal(wal[key], acl[key], key);
  assert.deepEqual(wal.protectRunDir('.', 'linux'), { status: 'skipped' });
  for (const failure of [{ status: 0, stdout: '7', error: { code: 'ETIMEDOUT' } },
    { status: null, signal: 'SIGTERM' }, { status: 1 }, { status: 0, stdout: 'invalid' }]) {
    let calls = 0;
    const find = wal.createPowerShellFinder(() => ++calls === 1 ? failure : { status: 0, stdout: '7\n' });
    assert.throws(find);
    assert.deepEqual(find(), { exe: 'pwsh', major: '7' });
    assert.equal(find(), find());
    assert.equal(calls, 2);
  }
  for (const missing of [{ error: { code: 'ENOENT' } }, { status: 0, stdout: '5' }]) {
    let calls = 0;
    const find = wal.createPowerShellFinder(() => { calls++; return missing; });
    assert.equal(find(), false);
    assert.equal(find(), false);
    assert.equal(calls, 1);
  }
  const { default: legacy } = await import('../tools/worker-loop/win32-wal-legacy.cjs');
  for (const key of Object.keys(acl)) assert.equal(legacy[key], acl[key], key);
});

test('프로세스의 호출 횟수만으로 하루 또는 14일의 관측 완료를 선언하지 않는다', () => {
  const now = Date.UTC(2026, 11, 15);
  const sample = { source: sources[0], date: '2026-12-14', ...bridge.getNativeUsageStats() };
  assert.deepEqual(fallbackStatus([sample], now), sources.map(source =>
    ({ source, days: 0, uses: null, complete: false })));
  const days = Array.from({ length: 14 }, (_, i) => ({
    ...sample, date: new Date(now - (i + 1) * 86400000).toISOString().slice(0, 10),
    coveredSeconds: 86400, native: 1, fallback: i === 13 ? 1 : 0,
  }));
  assert.deepEqual(fallbackStatus(days, now)[0], { source: sources[0], days: 14, uses: 1, complete: true });
});

const samples = [
  { task: 'taste.goreusim.image', features: {}, choices: ['photo', 'illustration'], label: 'photo' },
  { task: 'fluency.locale_prefilter.verdict', features: { lang: 'mn', totalLines: 12 }, choices: ['all_pass', 'needs_review'], label: 'all_pass' },
  { task: 'guard.comprehension.preflight', features: { enforce: true, defectCount: 3 }, questionType: 'yes_no', label: false },
  { task: 'motif.shift_triage.verdict', features: { bucket: 'high', horizon: '72h' }, questionType: 'score', choices: ['low', 'medium', 'high'], label: 2 },
];
const many = (row, n = 100) => Array.from({ length: n }, (_, i) => ({ ...row, epoch: i + 1 }));
const all = () => rehearseMultiEngine(samples.flatMap(s => many(s)));
const nowMs = Date.parse('2026-12-15T00:00:00Z');
const minute = 60000, hour = 60 * minute, day = 24 * hour;

function timeline(timestamps, end) {
  const aggregate = (from, to) => {
    const events = timestamps.filter(ts => ts >= from && ts < to);
    const hours = new Set(events.map(ts => Math.floor(ts / hour))).size;
    return { events: events.length, hours, errors: 0, denied: 0 };
  };
  return {
    receipt: (from, to) => ({ from, to, ...aggregate(from, to) }),
    logs: async (_, from, to) => aggregate(Math.max(from, end - day), to),
  };
}

function timestampsBetween(from, to, minutes = [10, 45]) {
  const times = [];
  for (let t = Math.floor(from / hour) * hour; t < to; t += hour) {
    for (const m of minutes) {
      const ts = t + m * minute;
      if (ts >= from && ts < to) times.push(ts);
    }
  }
  return times;
}

function cleanEvidence(end) {
  return sources.flatMap(source => Array.from({ length: 14 }, (_, i) => ({
    source, date: new Date(end - (i + 1) * day).toISOString().slice(0, 10), native: 2, fallback: 0, coveredSeconds: 86400,
  })));
}

async function watchReport({ cleanHours = 168, active = false, incident, pending = false, scans = [], firstHours } = {}) {
  const start = nowMs;
  const end = start + day + cleanHours * hour + (pending ? hour / 2 : 0);
  const iso = t => new Date(t).toISOString();
  const tables = targets.map((table_reg, i) => ({
    table_reg, started_at: iso(start), due_at: iso(start + 7 * day), read_delta: 0, write_delta: 0,
    non_owner_grant_leaks: 0, quarantine_active: true, stats_reset_valid: true, track_counts_on: true,
    drop_eligible: true, ...scans[i],
  }));
  const query = async () => [{ status: { checked_at: iso(end), tables, all_drop_eligible: true } }];
  const { logs, receipt } = timeline(timestampsBetween(start - day, start + day + cleanHours * hour), end);
  const archive = [];
  for (let from = start + day; from < end - day; from += day) archive.push(receipt(from, from + day));
  if (incident) archive[0][incident] = 1;
  if (active) archive.unshift(receipt(start - day, start));
  if (firstHours) archive.unshift(receipt(start + hour, start + (1 + firstHours) * hour));
  return retirement({ query, logs }, cleanEvidence(end), () => false, archive, { clock: () => 0 });
}

test('보관 시작 전 만료만 남으면 끝까지 연속 무사고 168시간부터 별도 검토할 수 있다', async () => {
  const ready = await watchReport();
  assert.equal(ready.log.restored, 6);
  assert.equal(ready.diagnostics.logExpiredGaps.reason, 'PRE_ARCHIVER_RETENTION_EXPIRED');
  assert.deepEqual([ready.log.verifiedCleanHours, ready.log.rolling168hVerified, ready.database, ready.decision],
    [168, true, true, 'REVIEW']);
  for (const cleanHours of [167, 167.99]) {
    const short = await watchReport({ cleanHours });
    assert.deepEqual([short.log.verifiedCleanHours, short.log.rolling168hVerified, short.decision], [167, false, 'HOLD']);
  }
  const active = await watchReport({ active: true });
  assert.equal(active.diagnostics.logExpiredGaps.active, 1);
  assert.deepEqual([active.log.verifiedCleanHours, active.log.rolling168hVerified, active.decision], [168, false, 'HOLD']);
  assert.equal((await watchReport({ firstHours: 23 })).decision, 'REVIEW');
  assert.equal((await watchReport({ firstHours: 22 })).decision, 'HOLD');
  const pending = await watchReport({ pending: true });
  assert.deepEqual([pending.log.pending, pending.log.verifiedCleanHours, pending.decision], [1, 0, 'HOLD']);
  for (const incident of ['errors', 'denied']) {
    const r = await watchReport({ cleanHours: 192, incident });
    assert.deepEqual([r.log[incident], r.log.verifiedCleanHours, r.log.rolling168hVerified, r.decision], [1, 168, false, 'HOLD']);
  }
});

test('순차 읽기만 있어도 은퇴를 보류하고 인덱스 읽기와 기존 통계의 누락을 구분한다', async () => {
  for (const key of ['seq_scan', 'idx_scan']) assert.ok(statusSql.includes(`coalesce(s.${key}, 0) - w.baseline_${key} as ${key}_delta`));
  assert.match(statusSql, /o\.read_delta = 0 and o\.write_delta = 0/);
  const seq = { read_delta: 4, seq_scan_delta: 4, idx_scan_delta: 0 };
  const r = await watchReport({ scans: [seq] });
  assert.deepEqual([r.tables[0].ok, r.database, r.retiredDatabase, r.decision], [false, false, false, 'HOLD']);
  const mixed = await watchReport({ scans: [seq, { read_delta: 3, seq_scan_delta: 1, idx_scan_delta: 2 }, { read_delta: 1 }] });
  assert.deepEqual(mixed.diagnostics.retiredNonZeroReads, [
    { table: targets[0], reads: 4, writes: 0, seqScanDelta: 4, idxScanDelta: 0, readPattern: 'seq_scan_only' },
    { table: targets[1], reads: 3, writes: 0, seqScanDelta: 1, idxScanDelta: 2, readPattern: 'idx_scan_detected' },
    { table: targets[2], reads: 1, writes: 0, seqScanDelta: null, idxScanDelta: null, readPattern: 'none' },
  ]);
  assert.equal(mixed.tables[1].readPattern, 'idx_scan_detected');
});

function paths(t) {
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-graduation-'));
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));
  return { homeDir, nowMs, manifestPath: path.join(homeDir, 'artifacts', 'manifest.json'), packPath: path.join(homeDir, 'artifacts', 'pack.json') };
}
const request = (state = {}) => ({ state: { task: samples[0].task, ...state }, question: 'choose', choices: samples[0].choices,
  dataClass: 'public_non_pii', nowMs, env: {} });

test('4대 엔진은 검증된 내부 결정만 읽고 개별 지문과 원문 없이 구조와 닫힌 정답만 남긴다', async () => {
  const rows = samples.flatMap(s => many({ ...s, features: { ...s.features, commentDigest: 'a'.repeat(64),
    postKey: 'private-post', note: 'private memo', id: '010-1234-5678' } }));
  const invalid = [
    { ...samples[1], features: { lang: '01012345678' } },
    { ...samples[1], features: { lang: 'x@example.org' } },
    { ...samples[1], features: { lang: 'private' } },
    { ...samples[1], features: { lang: 'a'.repeat(64) } },
    { ...samples[1], choices: ['all_pass', 'private'] },
    { ...samples[0], task: 'taste.goreusim.unknown' },
    { ...samples[2], features: { defectCount: 10000000 } },
    { ...samples[2], features: { enforce: 'false' } },
    { ...samples[3], features: { bucket: '010-1234-5678' } },
  ];
  const result = await runMultiEngineRehearsal({ query: sql => {
    assert.equal(sql, multiEngineExtractionSql);
    for (const token of ['left join engine.synk_human_diffs', "t.actor_scope = 'SYSTEM_INTERNAL'", 't.synk_user_id is null',
      "t.privacy_scrub_status = 'SCRUBBED_VERIFIED'", 't.training_eligible_after <= now()', 'h.training_eligible_after <= now()',
      "t.execution_layer in ('L0_CODE', 'L2_SYSTEM2_LLM', 'L3_HUMAN')", ...samples.map(s => s.task)]) assert.ok(sql.includes(token), token);
    assert.doesNotMatch(sql, /Digest|postKey|escalated_reason|ai_draft_payload|ops.weekly_refinery/i);
    return [{ observations: [...rows, ...invalid.map(r => ({ ...r, epoch: 101 }))] }];
  } });
  assert.equal(result.skipped, invalid.length);
  assert.deepEqual(result, { ...all(), skipped: invalid.length });
  assert.equal(result.activeEngines.length, 4);
  assert.equal(result.graduatedRules.length, 4);
  assert.doesNotMatch(JSON.stringify(result), /private|postKey|Digest|aaaaaaa|010[-1]/);
  await assert.rejects(runMultiEngineRehearsal({ query: () => [] }), /INVALID_INPUT/);
  assert.equal(rehearseMultiEngine(many(samples[0], 5001)).graduatedRules.length, 1);
  const binary = rehearseMultiEngine(many({ ...samples[2], choices: ['yes', 'no'], label: 'no' }));
  assert.equal(binary.graduatedRules[0].label, false);
  assert.deepEqual(binary.graduatedRules[0].choices, []);
});

test('판단모델 연결의 함수와 닫힌 어휘를 ESM 이름으로 가져올 수 있다', async () => {
  const named = await import('../tools/lib/판단모델연결.js');
  for (const key of ['loadGeminiFreeKey', 'tryDecideChoice', 'sovereignChoiceTokens', 'sovereignFeatureTokens']) {
    assert.ok(named[key], key);
    assert.equal(named[key], decision[key]);
  }
});

// 판정과 어휘 조건은 원래 SQL을 실행한다. SQLite의 ->는 JSON을 유지하므로
// json_each에서 풀린 값도 fullkey로 다시 읽어 문자열, 숫자, 불리언을 구별한다.
function sqliteExtractionSql(db) {
  db.function('now', () => 100);
  db.function('jsonb_strip_nulls', text => JSON.stringify(JSON.parse(text), (_, v) => v === null ? undefined : v));
  db.function('jsonb_typeof', text => {
    if (text == null) return null;
    const v = JSON.parse(text);
    return v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
  });
  db.function('scalar_text', text => {
    if (text == null) return null;
    const v = JSON.parse(text);
    return v === null ? null : typeof v === 'object' ? text : String(v);
  });
  db.function('has_any', { varargs: true }, (text, ...keys) => {
    if (text == null) return null;
    const obj = JSON.parse(text);
    return Number(keys.some(k => Array.isArray(obj) ? obj.includes(k) : obj !== null && Object.hasOwn(obj, k)));
  });
  db.function('regexp', (pattern, value) => value == null ? null : Number(new RegExp(pattern).test(value)));
  return multiEngineExtractionSql.replaceAll('::jsonb', '')
    .replaceAll('jsonb_array_length', 'json_array_length').replaceAll('jsonb_build_object', 'json_object')
    .replace(/action \?\| array\[([^\]]+)\]/g, 'has_any(action,$1)')
    .replace(/action \? ('[^']+')/g, 'has_any(action,$1)')
    .replace('jsonb_array_elements(choices) c(v)', 'json_each(choices)')
    .replace('jsonb_each(features) f(k,v)', 'json_each(features)').replace('case k ', 'case key ')
    .replace('k in (', 'key in (')
    // SQLite의 비교 결과 0과 1을 구형 검수의 JSON 불린으로 되돌린다.
    .replace("coalesce(truncated_flag = 'true', false)", "json(case when $& then 'true' else 'false' end)")
    .replaceAll('jsonb_typeof(v)', 'jsonb_typeof(json -> fullkey)')
    .replaceAll("v#>>'{}'", 'scalar_text(json -> fullkey)').replaceAll("label#>>'{}'", 'scalar_text(label)')
    .replaceAll(' !~ ', ' not regexp ').replaceAll(' ~ ', ' regexp ')
    .replace('jsonb_agg', 'json_group_array')
    .replace(/'(features|choices|label)',\1/g, "'$1',json($1)");
}

function extractionFixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`attach ':memory:' as engine;
    create table engine.synk_decision_traces (
      trace_id integer default 1, task_signature text, model_provider_id text, execution_layer text,
      sovereign_model_id text, frontier_assimilation_id text, actor_scope text default 'SYSTEM_INTERNAL',
      synk_user_id text, privacy_scrub_status text default 'SCRUBBED_VERIFIED', training_eligible_after int default 5,
      created_at int default 10, state_snapshot text default '{}', candidate_actions text default '[]', chosen_action text default '{}');
    create table engine.synk_human_diffs (
      trace_id int default 1, actor_role text, verified_by_test int, synk_user_id text, human_final_payload text,
      created_at int default 30, training_eligible_after int default 40, privacy_scrub_status text default 'SCRUBBED_VERIFIED');
    create table engine.synk_delayed_rewards (
      trace_id int default 1, synk_user_id text, observed_at int, clean_reward_score real, base_unhinted_score real, penalty_score real);`);
  const sql = sqliteExtractionSql(db);
  const eligible = db.prepare(sql.slice(0, sql.indexOf('), decisions as (')) + ') select * from eligible');
  const projected = db.prepare(sql);
  const trace = db.prepare(`insert into engine.synk_decision_traces
    (task_signature, model_provider_id, execution_layer, sovereign_model_id, frontier_assimilation_id, candidate_actions, chosen_action, state_snapshot)
    values (?, ?, ?, ?, ?, ?, ?, ?)`);
  const diff = db.prepare('insert into engine.synk_human_diffs (actor_role,verified_by_test,human_final_payload) values (?,?,?)');
  const reward = db.prepare('insert into engine.synk_delayed_rewards (synk_user_id,observed_at,clean_reward_score,base_unhinted_score,penalty_score) values (?,?,?,?,?)');
  function load(row) {
    db.exec('delete from engine.synk_decision_traces; delete from engine.synk_human_diffs; delete from engine.synk_delayed_rewards;');
    trace.run(row.task ?? samples[1].task, row.provider ?? row.model_provider_id ?? null, row.execution_layer ?? 'L2_SYSTEM2_LLM',
      row.sovereign_model_id ?? null, row.frontier_assimilation_id ?? null, JSON.stringify(row.choices ?? []),
      JSON.stringify(row.chosen_action ?? {}), JSON.stringify(row.features ?? {}));
    for (let i = 0; i < (row.diff_count ?? Number(!!row.has_human_diff || row.human_final_payload != null)); i++) {
      diff.run(row.actor_role === undefined ? 'FOUNDER_DIRECTOR' : row.actor_role,
        row.verified_by_test == null ? null : Number(row.verified_by_test), JSON.stringify(row.human_final_payload) ?? null);
    }
    for (let i = 0; i < (row.reward_count ?? Number(!!row.has_delayed_reward)); i++) {
      reward.run(i === 0 && row.reward_no_user === 0 ? 'user' : null, row.observed_at ?? 20, row.clean_reward_score ?? null,
        row.reward_score ?? 0.75, row.penalty_score ?? 0);
    }
  }
  function query(row) {
    load(row);
    const rows = eligible.all();
    assert.ok(rows.length <= 1, '한 TRACE에서 표본이 증폭됨');
    return rows[0];
  }
  query.observations = row => {
    load(row);
    return JSON.parse(projected.get().observations);
  };
  return query;
}

test('SQL 투영은 허용 어휘와 형식, 선택지 길이, 일곱 자리 숫자 제한을 최종 관측값에 적용한다', t => {
  const query = extractionFixture(t);
  const { task, choices, label } = samples[1];
  const features = { lang: 'mn', platform: 'youtube', totalLines: 999999, passed: false };
  const row = { task, choices, features, provider: 'internal-final-check', chosen_action: { verdict: label } };
  assert.deepEqual(query.observations(row), [{ task, features, choices, label, questionType: 'choice', epoch: 1, source: 'internal_rule' }]);
  const menu = decision.sovereignChoiceTokens.slice(0, 11);
  assert.equal(query.observations({ ...row, choices: menu.slice(0, 10), chosen_action: { choice: menu[0] } }).length, 1);
  for (const change of [
    { features: { lang: 'custom_lang' } }, { features: { platform: 'custom_site' } },
    { choices: ['all_pass', 'custom_choice'] }, { chosen_action: { verdict: 'custom_choice' } },
    { choices: menu, chosen_action: { choice: menu[0] } }, { choices: ['all_pass', 1] },
    { features: { totalLines: 1000000 } }, { features: { totalLines: [] } },
    { chosen_action: { score: 1234567 } }, { chosen_action: { verdict: ['all_pass'] } },
  ]) {
    const invalid = { ...row, ...change };
    assert.equal(query(invalid).source, 'internal_rule');
    assert.deepEqual(query.observations(invalid), [], JSON.stringify(change));
  }
});

const humanDiff = human_final_payload => ({ has_human_diff: true, verified_by_test: true, human_final_payload });

test('메일 RFC 특징은 불린만 허용하고 false도 그대로 투영한다', t => {
  const query = extractionFixture(t);
  const row = { task: 'motif.mail_triage.verdict', provider: 'internal-mail-l0', execution_layer: 'L0_CODE',
    choices: ['skip', 'review'], chosen_action: { verdict: 'skip' } };
  for (const key of ['hasUnsubscribe', 'autoSubmitted', 'isBulk']) {
    for (const value of [false, true]) {
      const features = { category: 'policy', [key]: value };
      assert.deepEqual(query.observations({ ...row, features })[0]?.features, features);
    }
    for (const value of [1, 0, 123456, 'true', 'false', {}, []]) {
      assert.deepEqual(query.observations({ ...row, features: { [key]: value } }), [], key + '=' + JSON.stringify(value));
    }
  }
});

test('메일 RFC 키가 없는 구형 행은 남기고 명시적 null은 다른 특징이 있어도 제외한다', t => {
  const query = extractionFixture(t);
  const row = { task: 'motif.mail_triage.verdict', provider: 'internal-mail-l0', execution_layer: 'L0_CODE',
    choices: ['skip', 'review'], chosen_action: { verdict: 'skip' }, features: { category: 'policy' } };
  assert.deepEqual(query.observations(row)[0]?.features, row.features);
  for (const key of ['hasUnsubscribe', 'autoSubmitted', 'isBulk']) {
    assert.deepEqual(query.observations({ ...row, features: { ...row.features, [key]: null } }), [], key);
  }
});

test('메일 RFC 특징이 섞인 구형 검수도 검수 기본 특징을 유지한다', t => {
  const query = extractionFixture(t);
  const row = { task: 'guard.review.p1_resolved', provider: 'internal-review-capture',
    choices: [{}, {}], chosen_action: { verifiedByReview: true } };
  for (const features of [{ isBulk: false }, { hasUnsubscribe: true, autoSubmitted: false }]) {
    const [observed] = query.observations({ ...row, features });
    assert.deepEqual(observed?.features, { category: 'quality', findingCount: 2, truncated: false });
    assert.equal(observed.label, 'resolved');
  }
});

test('사람 수정은 검증된 최종 답만 SQL과 리허설 양쪽에 남기고 원래 답이나 보상으로 복구하지 않는다', t => {
  const query = extractionFixture(t);
  const row = { task: 'marketing.post_perf.ad_watch_72h', features: { platform: 'youtube' },
    execution_layer: 'L0_CODE', provider: 'internal-post-perf', has_delayed_reward: true, reward_score: 0.2,
    choices: ['poor', 'fair', 'good'], chosen_action: { verdict: 'good' }, label: 'good', ...humanDiff({ verdict: 'fair' }) };
  for (const change of [{ verified_by_test: undefined }, { verified_by_test: null }, { verified_by_test: false },
    { actor_role: 'REDTEAM_CRITIC' }, { human_final_payload: undefined }, { human_final_payload: null },
    { human_final_payload: [] }, { human_final_payload: 'fair' }, { human_final_payload: {} },
    { has_human_diff: false, verified_by_test: false }]) {
    const invalid = { ...row, ...change };
    assert.deepEqual(query.observations(invalid), []);
    assert.equal(rehearseMultiEngine(many(invalid)).skipped, 100);
  }
  for (const [input, expected] of [
    [row, 'fair'], [{ ...row, questionType: 'yes_no', yes_no: true, ...humanDiff({ route: 'fair' }) }, 'fair'],
    [{ ...samples[0], label: 'illustration', ...humanDiff({ 고름: ['photo'] }) }, 'photo'],
    [{ ...samples[1], ...humanDiff({ choice: 'needs_review' }) }, 'needs_review'],
    [{ ...samples[2], label: true, ...humanDiff({ yes_no: false }) }, false],
    [{ ...samples[3], ...humanDiff({ score: 0 }) }, 0],
  ]) {
    const [observed] = query.observations(input);
    assert.equal(observed.source, 'human_verified');
    assert.equal(observed.label, expected);
    assert.equal(rehearseMultiEngine(many(input)).graduatedRules[0].label, observed.label);
  }
});

test('사람 검증이 없는 L2는 내부 공급자 두 곳만 허용하고 외부 판정 한 건이 졸업 규칙을 강등하지 않는다', t => {
  assert.ok(Object.isFrozen(INTERNAL_L2_RULE_PROVIDERS));
  assert.deepEqual(INTERNAL_L2_RULE_PROVIDERS, ['internal-review-capture', 'internal-final-check']);
  const query = extractionFixture(t);
  const check = (row, expected) => {
    const actual = query(row);
    assert.equal(actual?.source, expected);
    const result = rehearseMultiEngine(many({ ...samples[1], ...row }));
    assert.equal(result.verifiedByEngine['SYNK-Fluency-1'], expected ? 100 : 0);
    assert.equal(result.graduatedRules.length, expected ? 1 : 0);
  };
  for (const provider of INTERNAL_L2_RULE_PROVIDERS) check({ provider }, 'internal_rule');
  const internal = many({ ...samples[1], model_provider_id: 'internal-final-check' });
  for (const row of [{ provider: 'opus-blind-eye' }, { model_provider_id: 'claude-comment-triage' },
    { provider: 'system2-locale-check' }, { provider: 'unknown' }, { model_provider_id: null },
    { provider: 'synk-sovereign' }, { provider: 'internal-final-check', sovereign_model_id: 'self' },
    { provider: 'internal-review-capture', frontier_assimilation_id: 'external' }]) {
    check(row, undefined);
    check({ ...row, ...humanDiff({ verdict: 'needs_review' }) }, 'human_verified');
    check({ ...row, execution_layer: 'L3_HUMAN' }, 'human_verified');
    const mixed = rehearseMultiEngine([...internal, { ...samples[1], ...row, label: 'needs_review', epoch: 101 }]);
    assert.equal(mixed.canary[0].outcome, 'GRADUATED');
    assert.equal(mixed.eligible, 100);
  }
});

test('L0는 규칙 12종과 자체 보상 4종만 허용하고 사람 수정과 사용자 연결 보상을 먼저 검사한다', t => {
  assert.ok(Object.isFrozen(INTERNAL_L0_RULE_PROVIDERS) && Object.isFrozen(INTERNAL_DELAYED_REWARD_PROVIDERS));
  assert.deepEqual(INTERNAL_L0_RULE_PROVIDERS, ['internal-publish-gate', 'internal-final-check', 'l0-locale-rule',
    'shift-deterministic-triage', 'motif-phase0-gate', 'origin-v3-kernel', 'internal-test-weakening-guard', 'internal-comprehension-gate',
    'internal-contest-l0', 'internal-collect-l0', 'internal-mail-l0', 'internal-coach-l0']);
  assert.deepEqual(INTERNAL_DELAYED_REWARD_PROVIDERS, ['internal-post-perf', 'internal-comment-outcome',
    'internal-locale-publish', 'internal-tip-outcome']);
  const query = extractionFixture(t);
  const rule = { ...samples[1], execution_layer: 'L0_CODE', provider: 'internal-publish-gate' };
  const delayed = { task: 'marketing.post_perf.ad_watch_72h', execution_layer: 'L0_CODE', provider: 'internal-post-perf',
    features: { horizon: 'AD_WATCH_72H' }, choices: [], has_delayed_reward: true, reward_count: 1, reward_no_user: 1,
    reward_score: 0.75, penalty_score: 0 };
  const check = (row, source) => {
    assert.equal(query(row)?.source, source, row.provider);
    assert.equal(rehearseMultiEngine([{ ...row, epoch: 1 }]).eligible, Number(!!source), row.provider);
  };
  for (const provider of INTERNAL_L0_RULE_PROVIDERS) {
    check({ ...rule, provider }, provider.endsWith('-l0') ? undefined : 'internal_rule');
  }
  check({ ...rule, reward_count: 2 }, 'internal_rule');
  check({ ...rule, reward_count: 2, reward_no_user: 0 }, undefined);
  // 원문 선필터를 통과한 댓글만 L0에 남으므로 같은 특징의 일반 댓글이 분모에서 빠진다.
  assert.doesNotMatch(multiEngineExtractionSql, /internal-comment-rule/);
  for (const execution_layer of ['L0_CODE', 'L2_SYSTEM2_LLM']) {
    check({ task: 'fluency.sns_comment.triage', provider: 'internal-comment-rule', execution_layer,
      features: { platform: 'instagram', isChildReply: true }, choices: ['ignore', 'hold_review'], label: 'ignore' }, undefined);
  }
  for (const provider of ['l0-contest-rule', 'carbon-contest-elig', 'claude-comment-triage', 'gemini-4-carbon',
    'carbon-blind-eye', 'claude-tip-judge', 'gpt-review', 'opus-blind-eye', 'system2-locale-check', 'synk-sovereign', null]) {
    for (const execution_layer of ['L0_CODE', 'L2_SYSTEM2_LLM']) {
      check({ ...delayed, provider, execution_layer }, undefined);
      check({ ...delayed, provider, execution_layer, ...humanDiff({ verdict: 'fair' }) }, 'human_verified');
    }
    check({ ...rule, provider, source: 'internal_rule' }, undefined);
  }
  check({ ...rule, provider: 'internal-review-capture' }, undefined);
  check(delayed, 'delayed_reward');
  for (const provider of ['internal-comment-outcome', 'internal-locale-publish', 'internal-tip-outcome']) {
    check({ ...delayed, provider }, undefined);
  }
  for (const change of [{ execution_layer: 'L2_SYSTEM2_LLM' }, { sovereign_model_id: 'self' }, { frontier_assimilation_id: 'external' },
    { reward_count: 2 }, { reward_no_user: 0 }, { reward_count: 0, has_delayed_reward: false },
    { reward_score: -0.1 }, { reward_score: 10.1 }, { penalty_score: -1 }, { penalty_score: 11 },
    { ...humanDiff({ verdict: 'fair' }), verified_by_test: false }, { ...humanDiff({ verdict: 'fair' }), actor_role: 'REDTEAM_CRITIC' },
    { ...humanDiff({ verdict: 'fair' }), reward_no_user: 0 }]) check({ ...delayed, ...change }, undefined);
  for (const change of [{ observed_at: 9 }, { observed_at: 101 }, { ...humanDiff({ verdict: 'fair' }), diff_count: 2 }]) {
    assert.equal(query({ ...delayed, ...change }), undefined);
  }
  assert.equal(query({ ...rule, ...humanDiff({ verdict: 'all_pass' }), verified_by_test: false }), undefined);
  const human = query({ ...delayed, ...humanDiff({ verdict: 'fair' }), reward_count: 2 });
  assert.deepEqual([human.source, human.observed_at, JSON.parse(human.action).verdict], ['human_verified', 30, 'fair']);
  for (const [reward_score, penalty_score, expected] of [[0.75, 0, 'good'], [0.749, 0, 'fair'], [0.4, 0, 'fair'],
    [0.399, 0, 'poor'], [10, 0.01, 'poor']]) {
    const row = { ...delayed, reward_score, penalty_score };
    const result = query(row);
    assert.equal(result.observed_at, 20);
    assert.deepEqual(JSON.parse(result.choices), ['poor', 'fair', 'good']);
    assert.deepEqual(JSON.parse(result.action), { verdict: expected });
    assert.equal(rehearseMultiEngine(many(row)).graduatedRules[0].label, expected);
  }
  assert.equal(JSON.parse(query({ ...delayed, clean_reward_score: 0.2, choices: {} }).action).verdict, 'poor');
  for (const correction of [{ clean_reward_score: 0.2 }, { penalty_score: 0.5 }]) {
    const modern = { ...delayed, choices: ['poor', 'fair', 'good'], chosen_action: { verdict: 'good' }, label: 'good', ...correction };
    const [observed] = query.observations(modern);
    assert.equal(observed.label, 'poor');
    assert.equal(rehearseMultiEngine(many(modern)).graduatedRules[0].label, 'poor');
    assert.equal(rehearseMultiEngine(many(observed)).graduatedRules[0].label, 'poor');
  }
});

test('네 선판정의 공급자와 업무가 모두 맞는 L0만 SQL과 원시 행에서 자체 규칙으로 인정한다', t => {
  const query = extractionFixture(t);
  const thirdParty = ['carbon-contest-elig', 'claude-tip-judge', 'gpt-review', 'gemini-4-carbon', 'snap', 'subq'];
  for (const provider of thirdParty) {
    assert.ok(!INTERNAL_L0_RULE_PROVIDERS.includes(provider) && !INTERNAL_L2_RULE_PROVIDERS.includes(provider));
    assert.ok(!SELF_SOURCES.includes(provider) && !Object.hasOwn(capture.outcomeSources, provider));
  }
  for (const [provider, task, features, choices, verdict] of [
    ['internal-contest-l0', 'motif.contest_elig.verdict', { category: 'anyone', urgent: false, enforce: false },
      ['eligible', 'ineligible', 'needs_review'], 'eligible'],
    ['internal-collect-l0', 'motif.collect_judge.verdict', { category: 'contest', urgent: true, structured: false },
      ['filtered', 'review'], 'filtered'],
    ['internal-collect-l0', 'motif.collect_judge.verdict', { category: 'contest', urgent: false, structured: false },
      ['filtered', 'review'], 'review'],
    ['internal-mail-l0', 'motif.mail_triage.verdict', { category: 'policy', urgent: true, structured: true },
      ['skip', 'review'], 'review'],
    ['internal-coach-l0', 'fluency.coach_note.verdict', { lang: 'ko', category: 'quality', passed: true },
      ['pass', 'needs_fix'], 'pass'],
    ['internal-coach-l0', 'fluency.coach_note.verdict', { lang: 'ko', category: 'quality', passed: false },
      ['pass', 'needs_fix'], 'needs_fix'],
  ]) {
    assert.ok(ALLOWED_TASK_SIGNATURES.has(task) && INTERNAL_L0_RULE_PROVIDERS.includes(provider));
    const row = { task, features, choices, chosen_action: { verdict }, execution_layer: 'L0_CODE', provider };
    const [projected] = query.observations(row);
    assert.equal(projected.source, 'internal_rule');
    assert.equal(projected.label, verdict);
    assert.deepEqual(projected.features, features);
    const wrongTask = task === 'motif.collect_judge.verdict' ? 'motif.mail_triage.verdict' : 'motif.collect_judge.verdict';
    const corrected = { ...row, ...humanDiff({ verdict: choices.find(choice => choice !== verdict) }) };
    for (const invalid of [
      { ...row, task: wrongTask, execution_layer: 'L3_HUMAN' },
      { ...row, execution_layer: 'L3_HUMAN' },
      { ...corrected, execution_layer: 'L2_SYSTEM2_LLM' },
      { ...corrected, task: wrongTask },
    ]) {
      assert.equal(query(invalid), undefined, provider);
    }
    assert.deepEqual(query.observations(corrected), [
      { ...projected, source: 'human_verified', label: corrected.human_final_payload.verdict },
    ]);
    const raw = rehearseMultiEngine(many(row));
    assert.deepEqual(raw, rehearseMultiEngine(many(projected)));
    assert.equal(raw.graduatedRules[0].engine, task.startsWith('motif.') ? 'SYNK-Motif-Policy-1' : 'SYNK-Fluency-1');
    for (const bad of [{ execution_layer: 'L2_SYSTEM2_LLM' }, { task: samples[1].task }, { frontier_assimilation_id: 'external' },
      ...thirdParty.flatMap(provider => ['L2_SYSTEM2_LLM', 'L0_CODE'].map(execution_layer => ({ provider, execution_layer })))]) {
      const forged = { ...row, ...bad, source: 'internal_rule', epoch: 1 };
      assert.deepEqual(query.observations(forged), []);
      assert.equal(rehearseMultiEngine([forged]).eligible, 0);
    }
  }
});

test('최종 검사 54건의 양수 개수는 한 후보로 모이고 특징 버전 2인 팩에서만 존재 구간으로 추론한다', t => {
  const task = 'taste.final_check.verdict', choices = ['pass', 'minor_defect', 'needs_fix'];
  const rows = Array.from({ length: 54 }, (_, i) => ({
    epoch: i + 1, task, execution_layer: 'L0_CODE', provider: 'internal-publish-gate',
    stateSnapshot: { passed: false, category: 'quality', videoCount: 1, defectCount: [1, 8, 17][i % 3],
      findingCount: [2, 5, 10, 18][i % 4] },
    candidateActions: choices, chosenAction: { verdict: 'needs_fix' },
  }));
  const result = rehearseMultiEngine(rows);
  assert.equal(result.canary.length, 1);
  const [rule] = result.canary;
  assert.deepEqual([rule.outcome, rule.training, rule.holdout, rule.matches], ['CANDIDATE', 43, 11, 11]);
  assert.deepEqual(JSON.parse(rule.featureKey), { category: 'quality', passed: false, videoCount: 1, defectCount: 1, findingCount: 1 });
  const graduated = rehearseMultiEngine(rows, { verifiedByEngine: { 'SYNK-Taste-1': 100 } });
  const files = paths(t);
  const { pack } = publishSovereignArtifacts(graduated, files);
  assert.equal(JSON.parse(fs.readFileSync(files.packPath, 'utf8')).featureSchemaVersion, 2);
  const state = { task, ...rows[0].stateSnapshot, defectCount: 31, videoCount: 7, findingCount: 104 };
  const infer = (patch, artifact = pack) => evaluateSovereignPack(artifact, { sovereignState: { ...state, ...patch },
    questions: { decision: { type: 'choice', criteria: Object.fromEntries(choices.map(c => [c, c])) } } });
  const { featureSchemaVersion, ...legacy } = pack;
  assert.equal(featureSchemaVersion, 2);
  assert.equal(infer({}, legacy), null);
  for (const version of [1, '2', 3]) assert.equal(infer({}, { ...pack, featureSchemaVersion: version }), null);
  assert.equal(infer({}).answers.decision.choice, 'needs_fix');
  for (const key of ['defectCount', 'findingCount', 'videoCount']) {
    assert.equal(infer({ [key]: 0 }), null);
    for (const v of [-1, 0.5, 1_000_000, '1']) assert.equal(decision.sovereignInput(task, { [key]: v }, 'choice', choices), null);
    for (const n of [0, 1, 2, 5, 10, 25, 100]) {
      const other = decision.sovereignInput('guard.test_weakening.verdict', { [key]: n }, 'choice', choices);
      assert.equal(JSON.parse(other.featureKey)[key], n);
    }
  }
  assert.equal(JSON.parse(decision.sovereignInput(task, { itemCount: 17 }, 'choice', choices).featureKey).itemCount, 10);
});

test('게시 전 검사 세 판정은 같은 영상 수에서도 서로 다른 특징으로 충돌 없이 졸업한다', t => {
  const query = extractionFixture(t);
  const task = 'taste.final_check.verdict', choices = ['pass', 'minor_defect', 'needs_fix'];
  const rows = choices.flatMap(verdict => query.observations({ task, choices, chosen_action: { verdict },
    execution_layer: 'L0_CODE', provider: 'internal-publish-gate',
    features: { category: 'quality', videoCount: 1, defectCount: Number(verdict === 'needs_fix'),
      findingCount: Number(verdict === 'minor_defect'), passed: verdict === 'pass' } }));
  const keys = rows.map(row => decision.sovereignInput(task, row.features, 'choice', choices).featureKey);
  assert.equal(new Set(keys).size, 3);
  for (const [n, outcome] of [[25, 'CANDIDATE'], [40, 'GRADUATED']]) {
    const result = rehearseMultiEngine(rows.flatMap(row => many(row, n)));
    assert.deepEqual(result.canary.map(rule => rule.outcome), Array(3).fill(outcome));
    assert.deepEqual(result.canary.map(rule => rule.label).sort(), [...choices].sort());
    assert.equal(result.graduatedRules.length, n === 40 ? 3 : 0);
  }
});

test('구형 성과와 플랫폼별 성과가 같은 Taste 매니페스트 한 건으로 졸업해 인프로세스에서 실행된다', async t => {
  const task = 'marketing.post_perf.ad_watch_72h', choices = ['poor', 'fair', 'good'];
  const basic = { horizon: 'AD_WATCH_72H' };
  const detailed = { platform: 'youtube', category: 'content', horizon: 'ad_watch_72h' };
  const legacy = { task, features: { ...basic, postKey: 'private-post' }, choices: [], reward_score: 0.75, penalty_score: 0 };
  const modern = { task, state_snapshot: detailed, candidate_actions: choices, chosen_action: { verdict: 'fair' },
    execution_layer: 'L0_CODE', model_provider_id: 'internal-post-perf', has_delayed_reward: true };
  assert.equal(decision.sovereignPrefixOf(task), 'taste');
  assert.equal(decision.sovereignPrefixOf('marketing.other'), 'marketing');
  assert.equal(decision.sovereignInput('marketing.other', basic, 'choice', choices), null);
  assert.equal(Object.keys(decision.sovereignEngines).length, 4);
  assert.equal(Object.keys(decision.sovereignFamilies).length, 4);
  const result = rehearseMultiEngine([...many(legacy, 50), ...many(modern, 50)]);
  assert.equal(result.verifiedByEngine['SYNK-Taste-1'], 100);
  assert.equal(result.graduatedRules.length, 2);
  const { manifest, pack } = publishSovereignArtifacts(result, paths(t));
  assert.deepEqual(manifest.models.map(m => [m.role, m.task_role]), [['SYNK-Taste-1', 'taste']]);
  assert.doesNotMatch(JSON.stringify({ pack, manifest }), /private-post|postKey|reward_score/);
  for (const [features, expected] of [[basic, 'good'], [detailed, 'fair']]) {
    const state = { task, ...features };
    const questions = { decision: { type: 'choice', criteria: { poor: 'p', fair: 'f', good: 'g' } } };
    assert.equal(evaluateSovereignPack(pack, { state, questions }).answers.decision.choice, expected);
    const legacy = { ...pack };
    delete legacy.featureSchemaVersion;
    assert.equal(evaluateSovereignPack(legacy, { state, questions }).answers.decision.choice, expected);
    const hit = await decision.tryDecideChoice({ ...request(), state, choices, role: 'taste',
      provider: 'synk-sovereign', sovereignManifest: manifest, sovereignPack: pack });
    assert.deepEqual([hit.ok, hit.provider, hit.choice], [true, 'synk-sovereign', expected]);
  }
});

test('누적 100건과 규칙 25건, 시간 경계, 추출 결격, 홀드아웃 98%와 말미 5건을 각각 판정한다', () => {
  const run = (rows, n = 100) => rehearseMultiEngine(rows, { verifiedByEngine: { 'SYNK-Taste-1': n } });
  const group = (rows, n) => run(rows, n).canary[0];
  const small = many(samples[0], 25);
  assert.equal(group(small, 99).outcome, 'CANDIDATE');
  const mixed = rehearseMultiEngine([...many(samples[0], 99), { ...samples[0], task: 'taste.goreusim.video', epoch: 1, source: 'self_prediction' }]);
  assert.equal(mixed.verifiedByEngine['SYNK-Taste-1'], 99);
  assert.equal(mixed.graduatedRules.length, 0);
  assert.equal(group(small.slice(1)).outcome, 'INSUFFICIENT');
  assert.equal(group(small.map((r, i) => i === 19 ? { ...r, epoch: 21 } : r)).outcome, 'INSUFFICIENT');
  const graduated = group(small);
  assert.deepEqual([graduated.outcome, graduated.training, graduated.holdout, graduated.promotable], ['GRADUATED', 20, 5, true]);
  for (const change of [{ label: 'illustration' }, { source: 'self_prediction' }, { source: 'external_model' },
    { parent: { scope: 'USER_SESSION' } }, { child: { privacyScrubStatus: 'UNSCRUBBED' } }]) {
    const rows = small.map((r, i) => i === 2 ? { ...r, ...change } : r);
    assert.equal(group(rows).outcome, 'CONFLICT');
    assert.equal(run(rows).graduatedRules.length, 0);
  }
  function mismatch(...indexes) {
    return many(samples[0], 250).map((r, i) => indexes.includes(i) ? { ...r, label: 'illustration' } : r).reverse();
  }
  assert.equal(group(mismatch(200)).errorRate, 0.02);
  assert.equal(group(mismatch(244)).outcome, 'GRADUATED');
  for (const rows of [mismatch(200, 201), mismatch(245), mismatch(249)]) {
    assert.equal(group(rows).outcome, 'DISAGREEMENT');
    assert.equal(run(rows).graduatedRules.length, 0);
  }
});

test('정책 출력 폴더는 PC에서 소유자 전용이고 서버에서는 기존 폴더도 읽고 탐색할 수 있다', t => {
  const opts = paths(t), result = all();
  const dir = path.dirname(opts.packPath);
  publishSovereignArtifacts(result, opts);
  if (process.platform !== 'win32') assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
  publishSovereignArtifacts(result, { ...opts, serverArtifacts: true });
  if (process.platform !== 'win32') assert.equal(fs.statSync(dir).mode & 0o777, 0o755);
  const fresh = paths(t);
  publishSovereignArtifacts(result, { ...fresh, serverArtifacts: true });
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.dirname(fresh.packPath)).mode & 0o777, 0o755);
});

test('정책 원문 바이트와 매니페스트를 원자 교체하며 강등된 엔진만 즉시 제거한다', t => {
  const opts = paths(t);
  const result = all();
  assert.ok(publishSovereignArtifacts(result, { homeDir: opts.homeDir, packPath: opts.packPath }).skipped);
  assert.equal(fs.existsSync(opts.packPath), false);
  const { pack, manifest } = publishSovereignArtifacts(result, opts);
  const bytes = fs.readFileSync(opts.packPath);
  assert.deepEqual(JSON.parse(bytes), pack);
  const sampleCounts = ({ engine, training, holdout }) => ({ engine, training, holdout });
  assert.deepEqual(pack.rules.map(sampleCounts), result.graduatedRules.map(sampleCounts));
  assert.deepEqual(JSON.parse(fs.readFileSync(opts.manifestPath)), manifest);
  assert.deepEqual(fs.readdirSync(path.dirname(opts.packPath)).sort(), ['manifest.json', 'pack.json']);
  assert.equal(manifest.models.length, 4);
  for (const model of manifest.models) {
    assert.equal(model.artifact_sha256, createHash('sha256').update(bytes).digest('hex'));
    assert.equal(Date.parse(model.effective_retrain_due_at), nowMs + 8 * 86400000);
    assert.equal(model.missing_training_batch, false);
  }
  const bad = many(samples[0]);
  bad.at(-1).label = 'illustration';
  const reduced = rehearseMultiEngine([...bad, ...many(samples[1])]);
  const update = publishSovereignArtifacts(reduced, { ...opts, nowMs: nowMs + 60000 });
  assert.equal(update.manifest.syncedAt, nowMs + 60000);
  assert.deepEqual(update.manifest.models.map(m => m.role), ['SYNK-Fluency-1']);
  assert.equal(update.pack.rules.length, 1);
  const empty = publishSovereignArtifacts(rehearseMultiEngine(bad), opts);
  assert.deepEqual(empty.manifest.models, []);
  assert.deepEqual(empty.pack.rules, []);
  const link = path.join(opts.homeDir, 'linked');
  fs.symlinkSync(path.dirname(opts.packPath), link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => publishSovereignArtifacts(result, { ...opts, manifestPath: path.join(link, 'manifest.json') }), { code: 'SYMLINK_REJECTED' });
  assert.deepEqual(JSON.parse(fs.readFileSync(opts.packPath)), empty.pack);
});

test('누적 집계는 공급자가 NULL인 사람 검증과 L0를 세고 드라이런은 고르심 요약만 남긴다', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`attach ':memory:' as engine;
    create table engine.synk_decision_traces (
      task_signature text default 'taste.goreusim.image', execution_layer text, model_provider_id text,
      sovereign_model_id text, frontier_assimilation_id text, privacy_scrub_status text default 'SCRUBBED_VERIFIED',
      actor_scope text default 'SYSTEM_INTERNAL', synk_user_id text
    );
    insert into engine.synk_decision_traces (execution_layer, model_provider_id) values
      ('L3_HUMAN', null), ('L0_CODE', 'internal-final-check'), ('L2_SYSTEM2_LLM', 'synk-sovereign');`);
  const opts = paths(t);
  const ledger = await collectLedgerSnapshot(sql => {
    if (sql.includes('verified_count')) return db.prepare(sql.replace('::int', '')).all();
    assert.notEqual(sql, multiEngineExtractionSql);
    return [{ observations: example() }];
  }, { ...opts, dryRun: true });
  assert.equal(ledger.verifiedByEngine['SYNK-Taste-1'], 2);
  assert.equal(ledger.rehearsal.eligible, example().length);
  assert.equal(ledger.rehearsal.graduatedRules, undefined);
  assert.ok(!fs.existsSync(opts.manifestPath) && !fs.existsSync(opts.packPath));
});

test('고르심이 비어도 네 엔진 요약은 실제 적격 100건부터 졸업하고 L0와 유예 중인 행은 누적에만 남긴다', async t => {
  const opts = paths(t);
  const engine = 'SYNK-Fluency-1';
  for (const n of [25, 99, 100]) {
    const ledger = await collectLedgerSnapshot(sql => {
      if (sql.includes('verified_count')) return [{ task_signature: samples[1].task, verified_count: 120 }];
      if (sql === multiEngineExtractionSql) return [{ observations: many({ ...samples[1], source: 'human_verified' }, n) }];
      return [{ observations: [], scrubbed: 120, human: 100 }];
    }, opts);
    assert.equal(ledger.verifiedByEngine[engine], 120);
    const graduated = Number(n >= 100);
    assert.deepEqual(ledger.rehearsal, { status: 'REHEARSAL_ONLY', eligible: n, skipped: 0,
      candidateRules: 1, canaryCount: 1, scrubbedTraces: 120, humanDiffs: 100,
      graduatedRules: graduated, activeEngines: graduated });
    assert.deepEqual(JSON.parse(fs.readFileSync(opts.packPath)).rules.map(r => r.engine), graduated ? [engine] : []);
  }
});

test('구판 리허설 한도를 넘겨도 전체 원장에서 졸업하고 발행 실패 시 기존 보고서를 보존한다', async t => {
  const opts = paths(t);
  const snapshot = async (n, options) => {
    const replies = [[{ task_signature: samples[0].task, verified_count: 5001 }],
      [{ observations: many(example()[0], n), scrubbed: 5001, human: 5001 }], [{ observations: many(samples[0], 5001) }]];
    return collectLedgerSnapshot(() => replies.shift(), options);
  };
  const large = await snapshot(5001, opts);
  assert.equal(large.rehearsal.graduatedRules, 1);
  assert.equal(large.rehearsal.eligible, 5001);
  const before = fs.readFileSync(opts.manifestPath);
  const failed = await snapshot(12, { ...opts, packPath: opts.manifestPath });
  assert.equal(failed.rehearsal.eligible, 12);
  assert.equal(failed.rehearsal.activeEngines, undefined);
  assert.deepEqual(fs.readFileSync(opts.manifestPath), before);
});

test('인프로세스는 민감도 승격을 유지하며 정확한 선택, 예/아니요, 순서 있는 점수만 답한다', async t => {
  const { pack, manifest } = publishSovereignArtifacts(all(), paths(t));
  const base = { ...request(), sovereignPack: pack, sovereignManifest: manifest };
  const calls = [];
  t.mock.method(globalThis, 'fetch', () => { calls.push('fetch'); throw Error('unexpected'); });
  const hit = await decision.tryDecideChoice(base);
  assert.deepEqual([hit.ok, hit.choice, hit.provider, hit.fallback], [true, 'photo', 'synk-sovereign', false]);
  const lang = await decision.tryDecideChoice({ ...base, state: { task: samples[1].task, lang: 'mn', totalLines: 15,
    postKey: 'unseen', text: 'private@example.org' }, choices: samples[1].choices.slice().reverse() });
  assert.equal(lang.choice, 'all_pass');
  assert.equal(lang.dataClass, 'user_or_sensitive');
  const answer = await decision.tryDecideYesNoBatch({ ...base, state: { task: samples[2].task, enforce: true, defectCount: 4 },
    questions: { check: 'check' } });
  assert.equal(answer.answers.check.noul, 0);
  const score = { ...base, state: { task: samples[3].task, ...samples[3].features }, criteria: samples[3].choices };
  assert.equal((await decision.tryDecideScore(score)).score, 2);
  assert.ok((await decision.tryDecideScore({ ...score, state: { ...score.state, bucket: 'low' } })).fallback);
  assert.ok((await decision.tryDecideScore({ ...score, criteria: [...score.criteria].reverse() })).fallback);
  const typed = { state: base.state, questions: { decision: { type: 'choice', criteria: { photo: 'a', illustration: 'b' } } } };
  assert.equal(evaluateSovereignPack(pack, typed).answers.decision.choice, 'photo');
  for (const changed of [{ rules: [...pack.rules, ...pack.rules] }, { mode: 'REHEARSAL' }, { promotable: false },
    { rules: pack.rules.map(r => ({ ...r, outcome: 'CANDIDATE' })) }]) {
    assert.equal(evaluateSovereignPack({ ...pack, ...changed }, typed), null);
  }
  assert.deepEqual(calls, []);
});

test('예/아니요는 홀드아웃 49/50의 확신도를 유지하고 다중 문항은 각 ID에 특징이 있어야 답한다', async t => {
  const sample = samples[2];
  const rows = many(sample, 250);
  rows[200].label = !sample.label;
  const { pack, manifest } = publishSovereignArtifacts(rehearseMultiEngine(rows), paths(t));
  assert.equal(pack.rules[0].confidence, 0.98);
  const state = { task: sample.task, ...sample.features };
  const base = { state, dataClass: 'public_non_pii', nowMs, sovereignPack: pack, sovereignManifest: manifest,
    env: { SUBQ_API_KEY: 'test', SYNK_SNAP_PROMOTION_EXPIRES_KST: '2099-12-31' } };
  const single = await decision.tryDecideYesNoBatch({ ...base, questions: { check: 'check' } });
  assert.deepEqual([single.provider, single.answers.check.noul, single.answers.check.confidence], ['synk-sovereign', 0, 0.98]);

  const questions = { a: 'first', b: 'second' };
  const typed = { state, questions: { a: { type: 'noul' }, b: { type: 'noul' } } };
  const sovereignQuestions = { a: { defectCount: 3 }, b: { defectCount: 4 } };
  assert.ok(evaluateSovereignPack(pack, { ...typed, sovereignQuestions }));
  for (const incomplete of [undefined, null, [], { a: {} }, { b: {} }, { a: {}, b: null }, { a: {}, b: [] },
    Object.assign(Object.create({ b: {} }), { a: {} })]) {
    assert.equal(evaluateSovereignPack(pack, { ...typed, sovereignQuestions: incomplete }), null);
  }
  const original = model.decideYesNoBatch;
  const calls = [];
  t.mock.method(model, 'decideYesNoBatch', input => {
    if (input.provider === 'synk-sovereign') return original(input);
    calls.push(input);
    return { ok: true, answers: { a: { noul: 1 }, b: { noul: 0 } } };
  });
  const fallback = await decision.tryDecideYesNoBatch({ ...base, questions });
  assert.equal(fallback.provider, 'snap');
  assert.deepEqual(calls[0].questions, questions);
  const batch = await decision.tryDecideYesNoBatch({ ...base, questions, sovereignQuestions });
  assert.equal(batch.provider, 'synk-sovereign');
  assert.deepEqual(Object.values(batch.answers).map(a => [a.noul, a.confidence]), [[0, 0.98], [0, 0.98]]);
  assert.equal(calls.length, 1);
});

test('다중 선택은 홀드아웃 확신도와 별칭을 복원하며 한 문항의 미적중도 배치 전체를 원래 인자로 돌려보낸다', async t => {
  const task = 'motif.tip_triage.verdict';
  const choices = ['draft', 'record', 'reject'];
  const rows = many({ task, choices, features: { category: 'design' }, label: 'record' }, 250);
  rows[200].label = 'reject';
  const { pack, manifest } = publishSovereignArtifacts(rehearseMultiEngine(rows), paths(t));
  assert.equal(pack.rules[0].confidence, 0.98);
  const q = { instructions: '원문을 읽고 고르기', criteria: { 시안: '쓰기', 기록: '저장', 기각: '제외' } };
  const state = '외부 판단용 원래 글';
  const questions = { a: q, b: { ...q, instructions: '두 번째 글' } };
  const sovereignChoiceMap = { 시안: 'draft', 기록: 'record', 기각: 'reject' };
  const sovereignQuestions = { a: { category: 'design' }, b: { category: 'design' } };
  const base = { state, questions, dataClass: 'public_non_pii', nowMs, sovereignManifest: manifest, sovereignPack: pack,
    env: { SUBQ_API_KEY: 'test', SYNK_SNAP_PROMOTION_EXPIRES_KST: '2099-12-31' },
    sovereignState: { task }, sovereignQuestions, sovereignChoiceMap, sovereignChoices: ['bad', 'good'] };
  const called = [];
  const external = input => { called.push(input); return { ok: true, choice: 'external' }; };
  const original = model.decideChoice;
  t.mock.method(model, 'decideChoice', input => input.provider === 'synk-sovereign' ? original(input) : external(input));
  const hit = await decision.tryDecideChoice(base);
  assert.equal(hit.provider, 'synk-sovereign');
  assert.deepEqual(Object.values(hit.answers).map(a => [a.choice, a.confidence]), [['기록', 0.98], ['기록', 0.98]]);
  const partial = { ...base, sovereignQuestions: { ...sovereignQuestions, b: { category: 'tool' } } };
  for (const patch of [{}, { decisionFn: external }, { env: { SYNK_ENABLE_GEMINI_DECISION: '1', SYNK_GEMINI_FREE_API_KEY: 'test',
    SYNK_GEMINI_FREE_EXPIRES_KST: '2099-12-31' } }]) {
    assert.equal((await decision.tryDecideChoice({ ...partial, ...patch })).choice, 'external');
  }
  assert.deepEqual(called.map(c => c.provider), ['snap', 'snap', 'gemini-decision']);
  for (const input of called) {
    assert.equal(input.state, state);
    assert.deepEqual(input.questions, questions);
    assert.deepEqual(Object.keys(input).filter(k => k.startsWith('sovereign')), []);
  }
  assert.ok((await decision.tryDecideChoice({ ...partial, state: 'private@example.org' })).fallback);
  const sensitive = await decision.tryDecideChoice({ ...base, questions: { ...questions, b: { ...q, instructions: 'private@example.org' } } });
  assert.deepEqual([sensitive.provider, sensitive.dataClass, called.length], ['synk-sovereign', 'user_or_sensitive', 3]);

  const typed = { ...base, questions: { a: { ...q, type: 'choice' } } };
  for (const map of [{ 시안: 'draft', 기록: 'record' }, { ...sovereignChoiceMap, 기타: 'other' },
    { 시안: 'draft', 기록: 'record', 기타: 'reject' }, { ...sovereignChoiceMap, 기각: 'record' }, { ...sovereignChoiceMap, 기록: '원문' }]) {
    assert.equal(evaluateSovereignPack(pack, { ...typed, sovereignChoiceMap: map }), null);
  }
  const manyQs = n => ({ ...typed, sovereignState: { task, category: 'design' },
    questions: Object.fromEntries(Array.from({ length: n }, (_, i) => ['q' + i, typed.questions.a])),
    sovereignQuestions: Object.fromEntries(Array.from({ length: n }, (_, i) => ['q' + i, {}])) });
  assert.equal(evaluateSovereignPack(pack, manyQs(0)), null);
  assert.equal(Object.keys(evaluateSovereignPack(pack, manyQs(256)).answers).length, 256);
  assert.equal(evaluateSovereignPack(pack, manyQs(257)), null);
});

test('점수 문항은 각 루브릭과 같은 길이의 닫힌 메뉴만 순서대로 대조한다', t => {
  const { pack } = publishSovereignArtifacts(all(), paths(t));
  const { task, features, choices } = samples[3];
  const q = { type: 'score', criteria: ['낮음', '보통', '높음'] };
  const req = { state: '원문', sovereignState: { task, ...features }, questions: { a: q, b: q },
    sovereignQuestions: { a: {}, b: {} }, sovereignChoices: choices };
  for (const confidence of [0, 0.9912, 1, undefined]) {
    const rules = pack.rules.map(r => ({ ...r, confidence }));
    const result = evaluateSovereignPack({ ...pack, rules }, req);
    assert.deepEqual(result.answers.b, { type: 'score', score: 2, confidence: confidence ?? 1 });
  }
  for (const confidence of [NaN, -1, 2, '0.99']) {
    const rules = pack.rules.map(r => ({ ...r, confidence }));
    assert.equal(evaluateSovereignPack({ ...pack, rules }, req), null);
  }
  for (const invalid of [choices.slice(1), choices.slice().reverse(), ['low', 'medium', 'medium'], ['low', 'medium', 'text']]) {
    assert.equal(evaluateSovereignPack(pack, { ...req, sovereignQuestions: { a: {}, b: { sovereignChoices: invalid } } }), null);
  }
  assert.equal(evaluateSovereignPack(pack, { ...req, sovereignChoices: undefined,
    sovereignQuestions: { a: { sovereignChoices: choices }, b: { sovereignChoices: choices } } }).answers.a.score, 2);
});

test('미적중, 만료, 변조, 명시 공급자와 주입 판단기의 기존 경로를 보존한다', async t => {
  const { pack, manifest } = publishSovereignArtifacts(all(), paths(t));
  const env = { SUBQ_API_KEY: 'test', SYNK_SNAP_PROMOTION_EXPIRES_KST: '2027-01-01' };
  const base = { ...request(), sovereignPack: pack, sovereignManifest: manifest, env };
  let external = 0;
  const original = model.decideChoice;
  t.mock.method(model, 'decideChoice', async input => {
    if (input.provider === 'synk-sovereign') return original(input);
    assert.equal(input.provider, 'snap');
    assert.ok(!('sovereignManifest' in input) && !('sovereignPack' in input));
    external++;
    return { ok: true, choice: 'external' };
  });
  const tampered = { ...pack, rules: pack.rules.map(r => ({ ...r, label: 'illustration' })) };
  for (const change of [
    { choices: ['photo', 'silent'] }, { state: { task: 'taste.goreusim.video' } }, { role: 'guard' },
    { sovereignManifest: { ...manifest, syncedAt: nowMs - 86400001 } },
    { sovereignManifest: { ...manifest, models: manifest.models.map(m => ({ ...m, missing_training_batch: true })) } },
    { sovereignManifest: { ...manifest, models: manifest.models.map(m => ({ ...m, effective_retrain_due_at: new Date(nowMs).toISOString() })) } },
    { sovereignManifest: { ...manifest, models: [] } }, { sovereignPack: tampered },
    { sovereignManifest: undefined }, { provider: 'snap' }, { env: { ...env, SYNK_SOVEREIGN_ENGINE: 'off' } },
  ]) {
    const before = external;
    assert.equal((await decision.tryDecideChoice({ ...base, ...change })).choice, 'external');
    assert.equal(external, before + 1);
  }
  const before = external;
  const decisionFn = () => ({ ok: true, choice: 'custom' });
  assert.equal((await decision.tryDecideChoice({ ...base, decisionFn })).choice, 'custom');
  assert.equal((await decision.tryDecideChoice({ ...base, provider: 'synk-sovereign', decisionFn })).choice, 'photo');
  assert.ok((await decision.tryDecideChoice({ ...base, provider: 'synk-sovereign', sovereignPack: tampered })).fallback);
  assert.ok((await decision.tryDecideChoice({ ...base, env: { ...env, SYNK_AGENT_LOOP_V1: 'off' } })).fallback);
  assert.equal(external, before);
});

test('리눅스에서 홈에 없는 파일만 공유 폴더에서 읽고 명시 경로와 링크는 우회하지 않는다', t => {
  const opts = paths(t);
  const dir = path.join(opts.homeDir, 'srv', 'synk-auto', 'sovereign');
  publishSovereignArtifacts(all(), { ...opts, manifestPath: path.join(dir, '고유엔진_매니페스트.json'),
    packPath: path.join(dir, '고유엔진_정책팩.json') });
  const env = { ...process.env, HOME: opts.homeDir, USERPROFILE: opts.homeDir };
  for (const k of ['NODE_TEST_CONTEXT', 'SYNK_SOVEREIGN_MANIFEST_PATH', 'SYNK_SOVEREIGN_PACK_PATH']) delete env[k];
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import fs from 'node:fs';
    import path from 'node:path';
    import model from './tools/lib/판단모델.js';
    import decision from './tools/lib/판단모델연결.js';
    const win = process.platform === 'win32';
    Object.defineProperty(process, 'platform', { value: 'linux' });
    // 공유 경로만 임시 서버로 연결한다. 실제 lstat과 파일 읽기는 그대로 수행한다.
    const srv = path.resolve('/srv');
    for (const k of ['lstatSync', 'readFileSync']) {
      const real = fs[k];
      fs[k] = (p, ...args) => real(p === srv || String(p).startsWith(srv + path.sep)
        ? path.join(process.env.HOME, 'srv', path.relative(srv, p)) : p, ...args);
    }
    const req = { ...${JSON.stringify(request())}, provider: 'synk-sovereign', env: process.env };
    const run = async () => [(await decision.tryDecideChoice(req)).ok,
      (await model.decideChoice({ ...req, role: 'taste', inProcessRunner: () => ({ answers: { decision: { choice: 'photo' } } }) })).ok];
    const results = [await run()];
    process.env.SYNK_SOVEREIGN_MANIFEST_PATH = path.join(process.env.HOME, 'missing');
    results.push(await run());
    delete process.env.SYNK_SOVEREIGN_MANIFEST_PATH;
    const homeDir = path.join(process.env.HOME, 'SYNK_보안');
    fs.mkdirSync(homeDir);
    const local = path.join(homeDir, '고유엔진_매니페스트.json');
    fs.writeFileSync(local, '{}');
    results.push(await run());
    fs.unlinkSync(local);
    const shared = path.join(process.env.HOME, 'srv', 'synk-auto', 'sovereign');
    fs.renameSync(shared, shared + '-target');
    fs.symlinkSync(shared + '-target', shared, win ? 'junction' : 'dir');
    results.push(await run());
    console.log(JSON.stringify(results));
  `], { env, cwd: new URL('../', import.meta.url), encoding: 'utf8', windowsHide: true });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), [[true, true], [false, false], [false, false], [false, false]]);
});

test('파일 로더는 캐시 뒤의 같은 크기 변조, 바이트만 달라진 팩과 정션을 거부한다', t => {
  const opts = paths(t);
  publishSovereignArtifacts(all(), opts);
  const env = { ...process.env, HOME: opts.homeDir, USERPROFILE: opts.homeDir, SYNK_SOVEREIGN_PACK_PATH: opts.packPath,
    SYNK_SOVEREIGN_MANIFEST_PATH: opts.manifestPath };
  delete env.NODE_TEST_CONTEXT;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import fs from 'node:fs';
    import path from 'node:path';
    import decision from './tools/lib/판단모델연결.js';
    const file = process.env.SYNK_SOVEREIGN_PACK_PATH;
    const bytes = fs.readFileSync(file, 'utf8');
    const run = async () => (await decision.tryDecideChoice({ ...${JSON.stringify(request())}, env: process.env, provider: 'synk-sovereign' })).ok;
    const results = [await run(), await run()];
    fs.writeFileSync(file, bytes.replace('"ACTIVE"', '"BROKEN"'));
    results.push(await run());
    fs.writeFileSync(file, bytes + ' ');
    results.push(await run());
    fs.writeFileSync(file, bytes);
    results.push(await run());
    const link = path.join(path.dirname(file), '..', 'redirect');
    fs.symlinkSync(path.dirname(file), link, process.platform === 'win32' ? 'junction' : 'dir');
    process.env.SYNK_SOVEREIGN_PACK_PATH = path.join(link, path.basename(file));
    results.push(await run());
    console.log(JSON.stringify(results));
  `], { env, cwd: new URL('../', import.meta.url), encoding: 'utf8', windowsHide: true });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), [true, true, false, false, true, false]);
});

const windowStart = nowMs + 6 * day;
async function stitchedReport({ prefixHours = 19, gap = 0, archiveTail = false, missingHours = [],
  omitLate19 = false, prefix = {}, tail = {}, noPrefix = false, elapsed = 19 * hour,
  queryMs = 0, advanceMs = 0, deniedAt } = {}) {
  const mid = windowStart + prefixHours * hour, until = windowStart + day;
  const end = until + elapsed;
  const iso = ms => new Date(ms).toISOString();
  const tables = targets.map(table_reg => ({
    table_reg, started_at: iso(nowMs), due_at: iso(until), read_delta: 0, write_delta: 0,
    non_owner_grant_leaks: 0, quarantine_active: true, stats_reset_valid: true, track_counts_on: true, drop_eligible: true,
  }));
  let wall = 0;
  const query = async () => {
    wall += queryMs;
    return [{ status: { checked_at: iso(end), tables, all_drop_eligible: true } }];
  };
  const times = timestampsBetween(nowMs, end).filter(ts =>
    !missingHours.includes(Math.floor((ts - windowStart) / hour)) &&
    !(omitLate19 && ts === windowStart + 19 * hour + 45 * minute));
  const source = timeline(times, end);
  const archive = [];
  for (let from = nowMs; from < windowStart; from += day) archive.push(source.receipt(from, from + day));
  if (!noPrefix) {
    archive.push({ ...source.receipt(windowStart, windowStart + 12 * hour), ...prefix },
      source.receipt(windowStart + (12 + gap) * hour, mid));
  }
  if (archiveTail) archive.push({ ...source.receipt(mid, until), ...tail });
  const calls = [];
  const logs = async (sql, from, to) => {
    wall += advanceMs;
    const retained = Math.max(from, end + wall - day);
    const row = await source.logs(sql, retained, to);
    if (deniedAt >= retained && deniedAt < to) row.denied++;
    if (from === mid) {
      calls.push([from, to]);
      return { ...row, ...tail };
    }
    if (from === windowStart) {
      row.errors += tail.errors ?? 0;
      row.denied += tail.denied ?? 0;
    }
    return row;
  };
  const report = await retirement({ query, logs }, cleanEvidence(end), () => false, archive, { clock: () => wall });
  return { ...report, calls, mid, until };
}

test('보관 19시간과 보존 경계에서 시작한 실시간 5시간을 이어 무사고 시간을 보존한다', async () => {
  const { log, calls, mid, until, database, decision } = await stitchedReport();
  assert.equal(decision, 'REVIEW');
  assert.deepEqual(calls, [[mid, until]]);
  assert.deepEqual([log.gaps, log.restored, log.quietHours, log.verifiedCleanHours, database], [0, 7, 0, 187, true]);
  assert.equal((await stitchedReport({ missingHours: [20, 21, 22] })).log.quietHours, 3);
});

test('상태 조회에만 2초가 걸려 19시 00분 01초의 거부가 사라지면 보류한다', async () => {
  const deniedAt = windowStart + 19 * hour + 1000;
  assert.equal((await stitchedReport({ deniedAt })).log.denied, 1);
  const r = await stitchedReport({ queryMs: 2000, advanceMs: 0, deniedAt });
  assert.equal(r.log.denied, 0);
  assert.ok(r.log.gaps >= 1);
  assert.deepEqual([r.database, r.decision], [false, 'HOLD']);
});

test('조회마다 500ms가 지나 일곱 번째 창에서 19시 00분 01초의 거부가 사라지면 보류한다', async () => {
  const deniedAt = windowStart + 19 * hour + 1000;
  assert.equal((await stitchedReport({ deniedAt })).log.denied, 1);
  const r = await stitchedReport({ advanceMs: 500, deniedAt });
  assert.equal(r.log.denied, 0);
  assert.deepEqual(r.calls, []);
  assert.ok(r.log.gaps >= 1);
  assert.equal(r.diagnostics.logExpiredGaps.reason, 'ACTIVE_LOG_GAPS');
  assert.deepEqual([r.usageClear, r.database, r.decision], [true, false, 'HOLD']);
});

test('일곱 번째 창의 꼬리 조회 중 보존 경계가 영수증 끝을 지나면 봉합을 취소한다', async () => {
  const r = await stitchedReport({ advanceMs: 500, elapsed: 19 * hour - 3500 });
  assert.deepEqual(r.calls, [[r.mid, r.until]]);
  assert.deepEqual([r.log.gaps, r.log.restored, r.database, r.decision], [1, 6, false, 'HOLD']);
  assert.equal(r.diagnostics.logExpiredGaps.reason, 'ACTIVE_LOG_GAPS');
});

test('실시간 하루를 조회하는 동안 시작이 만료되면 보관 기록이 필요하다', async () => {
  const end = windowStart + day;
  const source = timeline(timestampsBetween(windowStart, end), end);
  let wall = 0;
  const logs = (...args) => { wall += 500; return source.logs(...args); };
  const check = archive => checkLogs(logs, windowStart, end, archive, { clock: () => wall });
  assert.equal((await check([])).gaps, 1);
  const saved = await check([source.receipt(windowStart, end)]);
  assert.deepEqual([saved.gaps, saved.restored], [0, 1]);
});

test('이벤트가 있는데 활동 시간은 0인 실시간 집계를 거부한다', async () => {
  const logs = async () => ({ events: 1, hours: 0, errors: 0, denied: 0 });
  await assert.rejects(checkLogs(logs, windowStart, windowStart + hour), /TIER4_LOGS_INCOMPLETE/);
  await assert.rejects(stitchedReport({ tail: { events: 1, hours: 0 } }), /TIER4_LOGS_INCOMPLETE/);
});

test('19.5시간과 4.5시간으로 나뉜 창은 경계 중복을 빼고 조각별 유휴 시간을 합친다', async () => {
  for (const archiveTail of [false, true]) {
    for (const [missingHours, quiet] of [[[], 0], [[19], 1], [[3, 19], 2], [[3], 1]]) {
      const { log, calls, mid, until, database } = await stitchedReport({
        prefixHours: 19.5, missingHours, archiveTail,
      });
      assert.deepEqual(calls, archiveTail ? [] : [[mid, until]]);
      assert.deepEqual([log.gaps, log.restored, log.quietHours, log.verifiedCleanHours, database],
        [0, 7, quiet, 187, true]);
    }
    const onlyEarly = await stitchedReport({ prefixHours: 19.5, omitLate19: true, archiveTail });
    assert.deepEqual([onlyEarly.log.quietHours, onlyEarly.log.gaps, onlyEarly.database], [0, 0, true]);
  }
});

test('실시간 사고는 중복 없이 보관 사고에 더하고 해당 창에서 무사고 시간을 끊는다', async () => {
  for (const incident of ['errors', 'denied']) {
    for (const previous of [0, 2]) {
      const { log, database } = await stitchedReport({ tail: { [incident]: 1 }, prefix: { [incident]: previous } });
      assert.deepEqual([log[incident], log.gaps, log.restored, log.verifiedCleanHours, database], [previous + 1, 0, 7, 19, false]);
    }
  }
});

test('보관 끝이 실시간 보존 경계보다 이르거나 영수증이 끊기면 봉합하지 않는다', async () => {
  for (const options of [{ prefixHours: 18 }, { gap: 1 }]) {
    const { log, diagnostics, calls, database } = await stitchedReport(options);
    assert.deepEqual(calls, []);
    assert.equal(diagnostics.logExpiredGaps.reason, 'ACTIVE_LOG_GAPS');
    assert.deepEqual([log.gaps, log.restored, log.verifiedCleanHours, database], [1, 6, 19, false]);
  }
});

test('실시간 꼬리에 관측이 없으면 공백으로 남기고 잘못된 꼬리 집계는 거부한다', async () => {
  const { log, diagnostics, database } = await stitchedReport({ missingHours: [19, 20, 21, 22, 23] });
  assert.equal(diagnostics.logExpiredGaps.reason, 'ACTIVE_LOG_GAPS');
  assert.deepEqual([log.gaps, log.restored, log.verifiedCleanHours, database], [1, 6, 19, false]);
  await assert.rejects(stitchedReport({ tail: { hours: 6, events: 6 } }), /TIER4_LOGS_INCOMPLETE/);
});

test('12시 45분부터 19시 15분까지 6시간 반에 걸친 정시 버킷 8개를 보관하고 복원한다', async () => {
  const noon = windowStart + 12 * hour + 45 * minute;
  const mid = windowStart + 19 * hour + 15 * minute;
  const until = windowStart + day, end = until + 19 * hour;
  const { receipt, logs } = timeline(timestampsBetween(windowStart, end), end);
  const prefix = [receipt(windowStart, noon), receipt(noon, mid)];
  assert.equal(logReceipt(prefix[1]).hours, 8);
  assert.throws(() => logReceipt({ ...prefix[1], hours: 9 }), /TIER4_EVIDENCE_INVALID/);
  for (const archive of [prefix, [...prefix, receipt(mid, until)]]) {
    const log = await checkLogs(logs, windowStart, end, archive);
    assert.deepEqual([log.gaps, log.restored, log.quietHours, log.verifiedCleanHours], [0, 1, 0, 43]);
  }
});

test('10시 45분부터 하루 동안 25개 버킷과 다음 날 5시 50분 이후 꼬리 6개를 검증한다', async () => {
  const from = windowStart + 10 * hour + 45 * minute, until = from + day;
  const mid = windowStart + day + 5 * hour + 50 * minute, end = until + 19 * hour;
  const times = timestampsBetween(from, end, [10, 45, 55]);
  const live = timeline(times, until);
  assert.equal((await live.logs(null, from, until)).hours, 25);
  const full = await checkLogs(live.logs, from, until, [], { clock: () => 0 });
  assert.deepEqual([full.windows, full.gaps, full.quietHours, full.verifiedCleanHours], [1, 0, 0, 24]);
  const { logs, receipt } = timeline(times, end);
  const calls = [];
  const stitched = await checkLogs(async (sql, start, to) => {
    const row = await logs(sql, start, to);
    calls.push([start, to, row.hours]);
    return row;
  }, from, end, [receipt(from, mid)]);
  assert.deepEqual(calls[1], [mid, until, 6]);
  assert.deepEqual([stitched.gaps, stitched.restored, stitched.quietHours, stitched.verifiedCleanHours], [0, 1, 0, 43]);
});

test('첫 40분이 만료되면 00시 45분부터 24개 버킷이 모두 남아 있어도 미보관 공백으로 차단한다', async () => {
  const until = windowStart + day, elapsed = 40 * minute, end = until + elapsed;
  const { logs, receipt } = timeline(timestampsBetween(windowStart, end), end);
  const surviving = await logs(null, windowStart, until);
  assert.deepEqual([surviving.events, surviving.hours], [47, 24]);
  const fixedClock = { clock: () => 0 };
  const uncovered = await checkLogs(logs, windowStart, end, [], fixedClock);
  assert.deepEqual([uncovered.gaps, uncovered.pending, uncovered.restored], [1, 0, 0]);
  const boundary = end - day;
  const short = await checkLogs(logs, windowStart, end, [receipt(windowStart, boundary - 1)], fixedClock);
  assert.deepEqual([short.gaps, short.restored], [1, 0]);
  const exact = await checkLogs(logs, windowStart, end, [receipt(windowStart, boundary)], fixedClock);
  assert.deepEqual([exact.gaps, exact.restored, exact.quietHours], [0, 1, 0]);
  // 은퇴 판정의 앞선 6일은 보관해 마지막 하루의 누락만 분리한다.
  const { log, diagnostics, database } = await stitchedReport({ noPrefix: true, elapsed });
  assert.deepEqual([log.gaps, log.restored, log.verifiedCleanHours, database], [1, 6, 0, false]);
  assert.deepEqual(diagnostics.logExpiredGaps, { hasGaps: true, expired: 0, active: 1, reason: 'ACTIVE_LOG_GAPS' });
});
