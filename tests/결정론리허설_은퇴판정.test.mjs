import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import model from '../tools/lib/판단모델.js';
import decision from '../tools/lib/판단모델연결.js';
import { collectLedgerSnapshot } from '../tools/원장스크럽검증.mjs';
import { DatabaseSync } from 'node:sqlite';
import { example, INTERNAL_L2_RULE_PROVIDERS, multiEngineExtractionSql, rehearseMultiEngine, runMultiEngineRehearsal,
  publishSovereignArtifacts, evaluateSovereignPack } from '../tools/결정론리허설.mjs';
import bridge from '../tools/lib/cortex-native-bridge.cjs';
import { fallbackStatus, sources } from '../tools/은퇴판정.mjs';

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
      "t.execution_layer in ('L2_SYSTEM2_LLM', 'L3_HUMAN')", ...samples.map(s => s.task)]) assert.ok(sql.includes(token), token);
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

test('사람 검증이 없는 L2는 내부 공급자 두 곳만 허용하고 외부 판정 한 건이 졸업 규칙을 강등하지 않는다', t => {
  assert.ok(Object.isFrozen(INTERNAL_L2_RULE_PROVIDERS));
  assert.deepEqual(INTERNAL_L2_RULE_PROVIDERS, ['internal-review-capture', 'internal-final-check']);
  // PostgreSQL과 SQLite가 공통으로 지원하는 출처 판정과 필터를 실제 추출문에서 가져온다.
  const source = multiEngineExtractionSql.match(/case when h[\s\S]*?end as source/)[0];
  const filter = multiEngineExtractionSql.split('and t.created_at <= now()')[1].split('and t.task_signature in')[0];
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const query = db.prepare(`select ${source} from
    (select ? as model_provider_id, ? as execution_layer, ? as sovereign_model_id, ? as frontier_assimilation_id) t
    cross join (select ? as trace_id) h where 1 ${filter}`);
  const check = (row, expected) => {
    const actual = query.get(row.provider ?? row.model_provider_id ?? null, row.execution_layer ?? 'L2_SYSTEM2_LLM',
      row.sovereign_model_id ?? null, row.frontier_assimilation_id ?? null, row.has_human_diff ? 1 : null);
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
    check({ ...row, has_human_diff: true }, 'human_verified');
    check({ ...row, execution_layer: 'L3_HUMAN' }, 'human_verified');
    const mixed = rehearseMultiEngine([...internal, { ...samples[1], ...row, label: 'needs_review', epoch: 101 }]);
    assert.equal(mixed.canary[0].outcome, 'GRADUATED');
    assert.equal(mixed.eligible, 100);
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

test('정책 원문 바이트와 매니페스트를 원자 교체하며 강등된 엔진만 즉시 제거한다', t => {
  const opts = paths(t);
  const result = all();
  assert.ok(publishSovereignArtifacts(result, { homeDir: opts.homeDir, packPath: opts.packPath }).skipped);
  assert.equal(fs.existsSync(opts.packPath), false);
  const { pack, manifest } = publishSovereignArtifacts(result, opts);
  const bytes = fs.readFileSync(opts.packPath);
  assert.deepEqual(JSON.parse(bytes), pack);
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
  for (const confidence of [0, 0.9912, 1, undefined, NaN, -1, 2, '0.99']) {
    const rules = pack.rules.map(r => ({ ...r, confidence }));
    const result = evaluateSovereignPack({ ...pack, rules }, req);
    const expected = [0, 0.9912, 1].includes(confidence) ? confidence : 1;
    assert.deepEqual(result.answers.b, { type: 'score', score: 2, confidence: expected });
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
