import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { sha256Hex } from '../tools/lib/cortex-common.mjs';
import capture from '../tools/lib/고유학습포집.js';
import bridge from '../tools/lib/판단모델연결.js';
import forecast from '../tools/lib/게시성과고유진단.js';
import perf from '../tools/게시성과.js';
import receiver from '../tools/서버자동화/받기.cjs';
import { drain, recordToRpcCalls } from '../tools/원장드레인.mjs';
import { scanSpool } from '../tools/고유엔진주간증류.mjs';
import { inspectCanonicalPayload } from '../tools/원장스크럽검증.mjs';
import { wilsonLowerBound, rehearseMultiEngine, publishableRules, publishSovereignArtifacts,
  multiEngineExtractionSql, INTERNAL_DELAYED_REWARD_PROVIDERS } from '../tools/결정론리허설.mjs';
import * as refresh from '../tools/자동화서버/jobs/sovereign-refresh.mjs';
import * as origin from '../tools/오리진자율엔진.mjs';
import { FIX } from '../tools/lib/게시글규칙.js';
import publishing from '../tools/lib/게시묶음.js';
import locale from '../tools/올리기전검사.js';
import comments from '../tools/sns댓글소통/실행.js';
import generator from '../tools/sns댓글소통/lib/생성.js';
import tips from '../tools/크레딧작업/팁적용안.js';

const { sovereignRefresh, graduated } = refresh;
const { main: autonomy, kstCycleSlot } = origin;
const task = 'marketing.post_perf.ad_watch_72h';
const choices = ['poor', 'fair', 'good'];
const pair = { platform: 'youtube', format: 'youtube-shorts' };
const features = { ...pair, brand: 'lab', lang: 'mn', role: 'reach', horizon: 'ad_watch_72h' };
const post = { task, choices, features, label: 'good', source: 'delayed_reward' };
const many = (row, n = 100) => Array.from({ length: n }, (_, i) => ({ ...row, epoch: i + 1 }));
const group = rows => rehearseMultiEngine(rows).canary[0];
const wrong = (...indexes) => many(post).map((row, i) => indexes.includes(i) ? { ...row, label: 'fair' } : row);
const range = (start, n) => Array.from({ length: n }, (_, i) => i + start);
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cortex5-'));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const spoolDir = path.join(root, 'spool');
  const records = () => fs.readdirSync(spoolDir).filter(file => /^seg-.*\.jsonl$/.test(file))
    .flatMap(file => fs.readFileSync(path.join(spoolDir, file), 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)));
  return { root, spoolDir, records };
}

test('Wilson 양측 95% 구간 하한과 관측이 없는 경우를 검산한다', () => {
  assert.equal(wilsonLowerBound(0, 0), 0);
  assert.equal(wilsonLowerBound(0, 25), 0);
  assert.equal(wilsonLowerBound(2, 1), 0);
  assert.equal(wilsonLowerBound(1, 1, 0), 1);
  for (const [k, n, expected] of [[1, 1, 0.20654329147389294], [5, 10, 0.2365895936154873],
    [25, 25, 0.8668035060468213], [92, 100, 0.8500173312059693]]) {
    assert.ok(Math.abs(wilsonLowerBound(k, n) - expected) < 1e-12);
  }
});

test('시간 경계와 최소 표본, 동률, 훈련 75%, 검증 70%, 최근 다섯 건, 신뢰 하한을 각각 검사한다', () => {
  assert.equal(group(many(post, 24)).outcome, 'INSUFFICIENT');
  assert.equal(group(many(post, 25)).outcome, 'CANDIDATE');
  assert.equal(group(many(post, 25).map(r => r.epoch === 20 ? { ...r, epoch: 21 } : r)).outcome, 'INSUFFICIENT');
  for (const n of [21, 40]) assert.equal(group(wrong(...range(0, n))).outcome, 'CONFLICT');
  assert.equal(group(wrong(...range(80, 7))).outcome, 'DISAGREEMENT');
  assert.equal(group(wrong(97, 98, 99).reverse()).outcome, 'DISAGREEMENT');
  const threshold = group(wrong(...range(80, 4), 98, 99));
  assert.deepEqual([threshold.outcome, threshold.holdoutRate, threshold.recentMatches], ['GRADUATED', 0.7, 3]);
  const weak = group(wrong(...range(0, 20), ...range(80, 6)));
  assert.deepEqual([weak.outcome, weak.trainRate, weak.holdoutRate], ['LOW_CONFIDENCE', 0.75, 0.7]);
  assert.ok(weak.confidence < 0.7);
  assert.equal(publishableRules(rehearseMultiEngine(wrong(...range(0, 20), ...range(80, 6)))).length, 0);
  const bad = many(post);
  bad[0].child = { source: 'delayed_reward', scope: 'SYSTEM_INTERNAL', privacyScrubStatus: 'UNSCRUBBED' };
  assert.equal(group(bad).outcome, 'CONFLICT');
});

test('Wilson 하한이 반올림 뒤에만 0.70이면 후보 선정과 발행이 모두 거절된다', () => {
  const raw = wilsonLowerBound(76, 96);
  assert.ok(raw > 0.699995 && raw < 0.699996);
  const rows = many(post, 96);
  for (const i of [...range(0, 16), ...range(76, 4)]) rows[i].label = 'fair';
  const entry = group(rows);
  assert.deepEqual([entry.outcome, entry.confidence, entry.kTrain, entry.matches, entry.recentMatches],
    ['LOW_CONFIDENCE', 0.7, 60, 16, 5]);
  const forged = { ...entry, ruleKind: 'probabilistic', label: 'good', outcome: 'GRADUATED', promotable: true };
  const publish = rule => publishableRules({ graduatedRules: [rule], verifiedByEngine: { [entry.engine]: 100 } });
  assert.throws(() => publish(forged), /INVALID_GRADUATED_RULE/);
  assert.equal(publish({ ...forged, kTrain: 61, confidence: Number(wilsonLowerBound(77, 96).toFixed(4)) }).length, 1);
});

test('지연 보상이라는 표지만으로 내부 과업과 상수 특징 묶음을 확률 규칙으로 승격할 수 없다', () => {
  const localeTask = 'fluency.locale_prefilter.verdict';
  for (const row of [
    { ...post, task: 'guard.comprehension.preflight' },
    { ...post, task: 'taste.goreusim.image', choices: ['photo', 'illustration'], label: 'photo' },
    { ...post, task: 'taste.final_check.verdict' },
    { ...post, task: 'motif.phase0_eval.verdict' },
    { ...post, task: 'marketing.post_perf.immediate', features: { horizon: 'immediate', lang: null } },
    { ...post, task: localeTask, features: { category: 'quality', lang: null } },
    { ...post, task: localeTask, features: { category: 'quality', passed: true, horizon: 'immediate' } },
  ]) {
    const rows = many(row);
    const report = rehearseMultiEngine(rows);
    const [rule] = report.graduatedRules;
    assert.equal(rule.ruleKind, 'deterministic', row.task);
    const forged = { ...rule, ruleKind: 'probabilistic', kTrain: 80, recentMatches: 5,
      confidence: Number(wilsonLowerBound(100, 100).toFixed(4)) };
    assert.throws(() => publishableRules({ ...report, graduatedRules: [forged] }), /INVALID_GRADUATED_RULE/);
    rows[89].label = row.choices.find(choice => choice !== row.label);
    assert.equal(group(rows).outcome, 'DISAGREEMENT', row.task);
    rows[0].label = rows[89].label;
    assert.equal(group(rows).outcome, 'CONFLICT', row.task);
  }
  for (const { taskSignature, candidateActions } of Object.values(capture.outcomeSources)) {
    const row = { ...post, task: taskSignature, choices: candidateActions, label: candidateActions[0],
      features: taskSignature === localeTask ? { category: 'quality', lang: 'mn', passed: false } : { category: 'general' } };
    const [rule] = publishableRules(rehearseMultiEngine(many(row)));
    assert.equal(rule.ruleKind, 'probabilistic');
    assert.ok(!Object.hasOwn(JSON.parse(rule.featureKey), 'passed'));
  }
});

test('72시간 전역 묶음은 결정론으로 검사하고 구분 특징이 하나라도 있으면 확률 규칙을 허용한다', () => {
  const horizon = { horizon: 'ad_watch_72h' };
  const globalRows = many({ ...post, features: horizon });
  assert.equal(group(globalRows).ruleKind, 'deterministic');
  globalRows.at(-1).label = 'fair';
  assert.equal(group(globalRows).outcome, 'DISAGREEMENT');
  const cohort = rehearseMultiEngine(globalRows.map(r => ({ ...r, features: { ...horizon, platform: 'youtube' } })));
  const [rule] = cohort.graduatedRules;
  assert.equal(rule.ruleKind, 'probabilistic');
  const globalRule = { ...rule, featureKey: JSON.stringify(horizon) };
  assert.throws(() => publishableRules({ ...cohort, graduatedRules: [globalRule] }), /INVALID_GRADUATED_RULE/);
});

test('Guard와 내부 규칙, 사람 확정, 혼합 표본은 훈련 만장일치와 최근 다섯 건을 모두 요구한다', () => {
  for (const row of [
    { ...post, task: 'guard.comprehension.preflight' }, { ...post, source: 'internal_rule' },
    { ...post, source: 'human_verified' },
  ]) {
    const rows = many(row);
    assert.deepEqual([group(rows).ruleKind, group(rows).confidence], ['deterministic', 1]);
    rows[0].label = 'fair';
    assert.equal(group(rows).outcome, 'CONFLICT');
    rows[0].label = 'good';
    rows[99].label = 'fair';
    assert.equal(group(rows).outcome, 'DISAGREEMENT');
  }
  const mixed = wrong(0);
  mixed[99].source = 'human_verified';
  assert.equal(group(mixed).outcome, 'CONFLICT');
  for (const source of ['external_model', 'teacher_consensus', 'self_prediction']) {
    const report = rehearseMultiEngine(many({ ...post, source }));
    assert.equal(report.verifiedByEngine['SYNK-Taste-1'], 0);
    assert.equal(report.graduatedRules.length, 0);
  }
  assert.equal(rehearseMultiEngine(many({ ...post, executionLayer: 'L2_SYSTEM2_LLM' })).skipped, 100);
  const deterministic = many({ ...post, source: 'internal_rule' }, 250);
  deterministic[200].label = 'poor';
  const report = rehearseMultiEngine(deterministic);
  const [rule] = report.graduatedRules;
  assert.deepEqual([rule.matches, rule.holdout, rule.confidence], [49, 50, 0.98]);
  assert.equal(publishableRules(report)[0].confidence, 0.98);
  assert.equal(publishableRules({ ...report, graduatedRules: [{ ...rule, confidence: 1 }] })[0].confidence, 0.98);
  deterministic[249].label = 'fair';
  assert.equal(group(deterministic).outcome, 'DISAGREEMENT');
});

test('게시 특징은 계정명과 비공개 값을 버리고 닫힌 코드만 남긴다', () => {
  const classify = capture.postRewardFeatures;
  assert.deepEqual(classify(pair), pair);
  for (const role of ['', '  ', '\t', null, undefined]) {
    assert.deepEqual(capture.postCohort({ role }), {});
    assert.deepEqual(capture.postCohort({ account: 'lab-youtube', role }), { brand: 'lab', lang: 'mn', role: 'none' });
  }
  assert.deepEqual(classify({ platform: 'youtube', format: '쇼츠' }), { platform: 'youtube', category: 'content' });
  assert.deepEqual(classify({ ...pair, brand: ' LAB ', account: 'lab-youtube', role: '유입' }),
    { ...pair, brand: 'lab', lang: 'mn', role: 'reach' });
  for (const [country, lang] of Object.entries({ tw: 'zh', us: 'en', nz: 'en', ph: 'en', in: 'en', vn: 'vi', jp: 'ja',
    br: 'pt', mx: 'es', py: 'es', ru: 'ru', th: 'th', id: 'id', mm: 'my', uz: 'other', kg: 'other', kh: 'other', lk: 'other', np: 'other' })) {
    const f = classify({ account: 'lab-' + country + '-private' });
    assert.deepEqual(f, { brand: 'lab', lang, role: 'none' });
    assert.deepEqual(classify(f), f);
  }
  for (const brand of ['pulse', 'shift', 'synkbrief', 'yuhobuilds']) {
    assert.deepEqual(classify({ account: brand + '-private' }), { brand, lang: 'ko', role: 'none' });
  }
  assert.deepEqual(classify({ account: 'path-test', lang: 'EN', role: '전환' }), { brand: 'path', lang: 'en', role: 'conversion' });
  for (const [role, token] of Object.entries({ 유입: 'reach', 육성: 'nurture', 권위: 'authority', 전환: 'conversion', none: 'none' })) {
    assert.equal(classify({ role }).role, token);
    assert.equal(classify({ role: token }).role, token);
  }
  const privateText = 'private@example.org';
  assert.deepEqual(classify({ ...pair, brand: privateText }), { ...pair, brand: 'other', role: 'none' });
  assert.deepEqual(classify({ brand: privateText, role: privateText, lang: privateText, account: privateText, format: privateText }),
    { brand: 'other', role: 'other' });
  for (const key of ['brand', 'role', 'lang']) assert.equal(bridge.sovereignInput(task, { ...features, [key]: privateText }, 'choice', choices), null);
});

test('72시간 실측의 확률 규칙을 발행하고 서버가 확인한 바이트로 정확한 집단만 예측한다', async t => {
  const { root } = fixture(t);
  const strong = wrong(...range(0, 6), 80, 99);
  const weak = wrong(...range(0, 20), ...range(80, 6)).map(r => ({ ...r, features: { ...features, role: 'authority' } }));
  const multi = rehearseMultiEngine([...strong, ...weak].reverse());
  assert.equal(multi.graduatedRules.length, 1);
  const [rule] = multi.graduatedRules;
  assert.deepEqual([rule.outcome, rule.ruleKind, rule.trainRate, rule.holdoutRate, rule.errorRate, rule.confidence],
    ['GRADUATED', 'probabilistic', 0.925, 0.9, 0.1, 0.85]);
  assert.deepEqual(JSON.parse(rule.featureKey), features);
  assert.throws(() => publishableRules({ ...multi, graduatedRules: [{ ...rule, confidence: 1 }] }), /INVALID_GRADUATED_RULE/);
  const manifestPath = path.join(root, '고유엔진_매니페스트.json');
  const packPath = path.join(root, '고유엔진_정책팩.json');
  const { pack } = publishSovereignArtifacts(multi, { manifestPath, packPath });
  assert.deepEqual(pack.rules, publishableRules(multi));
  assert.equal(sovereignRefresh({ p: { sovereign: root }, now: Date.now }).code, 'SOVEREIGN_VERIFIED');
  const 연결 = { tryDecideChoice: input => bridge.tryDecideChoice({ ...input,
    sovereignManifest: JSON.parse(fs.readFileSync(manifestPath)), sovereignPack: fs.readFileSync(packPath) }) };
  const item = await forecast.예상등급({ ...features, horizon: '72h', 연결 });
  assert.deepEqual([item.ok, item.verdict, item.confidence], [true, 'good', 0.85]);
  const invalid = await forecast.예상등급({ ...features, horizon: 'private', 연결 });
  assert.equal(invalid.ok, false);
  assert.doesNotMatch(JSON.stringify(invalid), /private/);
  const row = { kind: '판정', ...pair, account: 'lab-youtube', role: '유입' };
  const summary = await forecast.요약고유예측([row, row, { ...row, role: '권위' }, { ...row, account: 'lab-us-youtube' }], { 연결 });
  assert.deepEqual(summary, { checked: 3, matched: 1, items: [item] });
  assert.match(forecast.고유예측마크다운(summary), /lab \| mn \| reach \| good \| 85%/);
  assert.equal(forecast.고유예측마크다운({ items: [] }), '');
});

test('정확한 규칙 우선, 레거시 한 건만 대체, 중복이나 신뢰도 오류는 즉시 거절한다', () => {
  const [exact] = publishableRules(rehearseMultiEngine(many(post)));
  const legacy = { ...exact, ...bridge.sovereignInput(task, { ...pair, horizon: '72h' }, 'choice', choices), label: 'fair' };
  const lookup = rules => bridge.evaluateSovereignPack({ schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE', promotable: true, rules },
    { state: { task, ...features }, questions: { decision: { type: 'choice', criteria: { fair: '', poor: '', good: '' } } } });
  assert.equal(lookup([legacy, exact]).answers.decision.choice, 'good');
  assert.equal(lookup([legacy]).answers.decision.choice, 'fair');
  assert.equal(lookup([legacy, legacy]), null);
  assert.equal(lookup([legacy, exact, exact]), null);
  for (const confidence of [undefined, null, NaN, Infinity, -1, 0.69999, 1.001, '0.9']) {
    assert.equal(lookup([legacy, { ...exact, confidence }]), null);
    assert.equal(lookup([{ ...legacy, ruleKind: undefined, confidence }]), null);
    assert.equal(graduated({ ...exact, confidence }), false);
  }
  for (const ruleKind of [null, 'other', false]) assert.equal(graduated({ ...exact, ruleKind }), false);
  assert.equal(graduated({ ...exact, engine: 'SYNK-Guard-1' }), false);
  assert.equal(graduated({ ...exact, confidence: 0.7 }), true);
  assert.equal(graduated({ ...exact, ruleKind: undefined, confidence: undefined }), true);
  const comment = { ...post, task: 'fluency.sns_comment.triage', features: {
    platform: 'instagram', lang: 'mn', category: 'general', isChildReply: false },
    choices: ['auto_reply', 'spam_deleted', 'escalated', 'hold_review'], label: 'hold_review' };
  const [fluency] = publishableRules(rehearseMultiEngine(many(comment)));
  const criteria = Object.fromEntries(comment.choices.map(choice => [choice, '']));
  const req = { state: { task: fluency.task, ...comment.features }, questions: { decision: { type: 'choice', criteria } } };
  const testPack = patch => bridge.evaluateSovereignPack({ schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE', promotable: true,
    rules: [{ ...fluency, ...patch }] }, req);
  assert.equal(testPack({ confidence: undefined }), null);
  for (const ruleKind of [undefined, 'deterministic', 'probabilistic']) {
    for (const confidence of [NaN, Infinity, -1, 1.01, '0.9', null, false]) assert.equal(testPack({ ruleKind, confidence }), null);
    if (ruleKind === 'probabilistic') {
      assert.equal(testPack({ ruleKind, confidence: 0.69999 }), null);
      assert.equal(testPack({ ruleKind, confidence: 0.7 }).answers.decision.confidence, 0.7);
    } else {
      assert.equal(testPack({ ruleKind, confidence: undefined }).answers.decision.confidence, 1);
      assert.equal(testPack({ ruleKind, confidence: 0 }).answers.decision.confidence, 0);
    }
  }
});

test('게시 보상과 보강 백필은 같은 UUID를 쓰고 닫힌 세 칸만 100건씩 보낸다', async t => {
  const { root, spoolDir, records } = fixture(t);
  const ledgerPath = path.join(root, 'perf.jsonl');
  const row = { kind: '판정', point: '72h', ...pair, post: 'yt:private', multiple: { value: 0.100005 },
    verdict: '보통', brand: 'LAB', role: '유입', account: 'lab-us-private', url: 'https://private.test', hook: 'private' };
  const ledger = [row, row, { ...row, point: '24h' }, { ...row, multiple: { value: null } },
    ...range(1, 100).map(n => ({ ...row, post: row.post + n }))];
  fs.writeFileSync(ledgerPath, ledger.map(r => JSON.stringify(r)).join('\n'));
  await perf.성과보상포집(row, { spoolDir });
  const [reward] = records();
  assert.deepEqual(reward.meta, { ...pair, brand: 'lab', lang: 'en', role: 'reach' });
  const [trace] = recordToRpcCalls(reward);
  for (const [key, value] of Object.entries(reward.meta)) assert.equal(trace.args.p_state_snapshot[key], value);
  const sent = [];
  const env = { SYNK_SUPABASE_URL: 'https://qiwxeddwwnzkwalpsuty.supabase.co', SYNK_SUPABASE_SERVICE_ROLE_KEY: 'test-only' };
  const fetchImpl = async (url, opts) => {
    assert.ok(url.endsWith('/functions/v1/tier4-drain/system_backfill_post_perf_closed_features'));
    assert.equal(opts.redirect, 'error');
    assert.doesNotMatch(opts.body, /private|yt:|https|account|hook|roleName|유입/);
    sent.push(JSON.parse(opts.body).p_rows);
    return Response.json({ ok: true, result: sent.length === 1 ? 60 : 0 });
  };
  const args = { ledgerPath, env, fetchImpl, dryRun: false };
  assert.throws(() => perf.인자(['--특징보강백필', '--적기목록', 'ignored']));
  const dry = await perf.backfillPostFeatures({ ledgerPath, env, fetchImpl });
  assert.equal(dry.dryRun, true);
  assert.deepEqual([dry.targets, dry.sent, sent.length, dry.distribution.role.reach], [101, 0, 0, 101]);
  assert.doesNotMatch(JSON.stringify(dry), /private|trace_id/);
  const mockFetch = 'globalThis.fetch = async () => Response.json({ ok: true, result: 0 })';
  const cli = (...flags) => JSON.parse(execFileSync(process.execPath, [
    '--import', 'data:text/javascript,' + encodeURIComponent(mockFetch), path.resolve(import.meta.dirname, '../tools/게시성과.js'),
    '--특징보강백필', '--장부', ledgerPath, '--json', ...flags,
  ], { env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true }));
  assert.deepEqual(cli(), dry);
  assert.deepEqual(cli('--드라이런'), dry);
  assert.deepEqual(cli('--실행', '--드라이런'), dry);
  const live = cli('--실행');
  assert.deepEqual([live.dryRun, live.sent], [false, 101]);
  const written = await perf.backfillPostFeatures(args);
  assert.deepEqual([written.sent, written.updated], [101, 60]);
  assert.deepEqual(sent.map(x => x.length), [100, 1]);
  assert.deepEqual(sent[0][0], { trace_id: reward.trace_id, brand: 'lab', lang: 'en', role: 'reach' });
  assert.equal(new Set(sent.flat().map(r => r.trace_id)).size, 101);
  await assert.rejects(perf.backfillPostFeatures({ ...args, fetchImpl: async () => Response.json({ ok: false, error: 'private' }) }),
    { message: 'TIER4_FEATURE_BACKFILL_FAILED' });
  await assert.rejects(perf.backfillPostFeatures({ ...args, fetchImpl: async () => Response.json({ ok: true, result: 101 }) }),
    { message: 'TIER4_FEATURE_BACKFILL_FAILED' });
});

test('서버에서 병합한 줄과 기존 장부의 보상 백필은 같은 특징과 시드로 전송한다', async t => {
  const { root, spoolDir, records } = fixture(t);
  const 자리 = { 게시장부: path.join(root, 'ledger.jsonl'), 게시잠금: path.join(root, 'lock'), 게시대기: path.join(root, 'pending.json') };
  const line = { kind: '판정', at: '2026-12-15T00:00:00Z', post: 'yt:private', point: '72h', ...pair,
    multiple: { value: 2 }, verdict: '잘됨', brand: 'LAB', account: 'lab-youtube', role: '유입', category: '이야기' };
  const original = capture.captureDelayedReward;
  t.mock.method(capture, 'captureDelayedReward', options => original({ ...options, spoolDir }));
  assert.equal(receiver.장부쓰기({ 자리 }, Buffer.from(JSON.stringify(line) + '\n')).더함, 1);
  assert.equal((await receiver.포집마무리()).failed, 0);
  const backfill = await perf.backfillRewardSpool({ ledgerPath: 자리.게시장부, existingPostKeys: [],
    spoolDir: path.join(root, 'second') });
  assert.equal(backfill.spooled, 1);
  const rows = records();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].trace_id, rows[1].trace_id);
  for (const row of rows) {
    const [trace] = recordToRpcCalls(row);
    assert.deepEqual(row.meta, { ...pair, category: 'content', brand: 'lab', lang: 'mn', role: 'reach' });
    const key = bridge.sovereignInput(task, trace.args.p_state_snapshot, 'choice', choices);
    assert.deepEqual(JSON.parse(key.featureKey), features);
  }
  const calls = [];
  const result = await drain({ spoolDir, url: 'https://qiwxeddwwnzkwalpsuty.supabase.co', key: 'test-only',
    fetchImpl: async (url, opts) => {
      calls.push({ rpc: url.split('/').at(-1), args: JSON.parse(opts.body) });
      return new Response(null, { status: 204 });
    } });
  assert.equal(result.sent, 2);
  assert.deepEqual(calls, rows.flatMap(row => recordToRpcCalls(row)).map(({ rpc, args }) => ({ rpc, args })));
  assert.doesNotMatch(JSON.stringify(calls), /private|lab-youtube|유입/);
});

test('보강 RPC의 UPDATE는 빈 칸만 채우고 재실행과 다른 업무 및 사용자 행을 건드리지 않는다', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`create table traces(trace_id integer, state_snapshot text, synk_user_id text,
    task_signature text default 'marketing.post_perf.ad_watch_72h', actor_scope text default 'SYSTEM_INTERNAL',
    execution_layer text default 'L0_CODE', model_provider_id text default 'internal-post-perf',
    sovereign_model_id text, frontier_assimilation_id text);
    insert into traces(trace_id,state_snapshot,synk_user_id) values
      (1,'{"brand":"pulse","lang":null,"role":" ","horizon":"72h"}',null), (2,'{}','user'), (3,'{}',null), (4,'{}',null);
    update traces set task_signature='motif.tip_triage.verdict' where trace_id=3;
    create table batch(trace_id int,brand text,lang text,role text);
    insert into batch values (1,'lab','ko','reach'),(2,'lab','mn','reach'),(3,'lab','mn','reach'),(4,'private','private','private');`);
  db.function('jsonb_strip_nulls', text => JSON.stringify(JSON.parse(text), (_, v) => v === null ? undefined : v));
  const ddl = perf.postFeatureBackfillRpcSql();
  const rpc = 'engine.system_backfill_post_perf_closed_features(jsonb)';
  assert.match(ddl, /security definer set search_path = pg_catalog, pg_temp as \$body\$/);
  assert.deepEqual(ddl.split('$body$;')[1].trim().split('\n'), [
    `revoke all on function ${rpc} from public, anon, authenticated, service_role, tier4_anon_ingestor, tier4_user_backend, tier4_system_worker, tier4_origin_autonomy;`,
    `grant execute on function ${rpc} to tier4_system_worker;`,
  ]);
  const sql = ddl.slice(ddl.indexOf('update engine.'), ddl.indexOf('returning 1'))
    .replace('engine.synk_decision_traces t', 'traces as t').replace('t.state_snapshot || ', 'json_patch(t.state_snapshot, ')
    .replace(/from jsonb_to_recordset\(p_rows\).*\n/, ') from batch as s\n')
    .replace('jsonb_array_length(p_rows)', '(select count(*) from batch)')
    .replaceAll('btrim(', 'trim(').replace('jsonb_build_object', 'json_object').replace('jsonb_typeof', 'json_type');
  const update = db.prepare(sql);
  assert.equal(update.run().changes, 1);
  assert.equal(update.run().changes, 0);
  assert.deepEqual(db.prepare('select state_snapshot from traces order by trace_id').all().map(r => JSON.parse(r.state_snapshot)),
    [{ brand: 'pulse', lang: 'ko', role: 'reach', horizon: '72h' }, {}, {}, {}]);
});

function checkPairs(records, provider, count) {
  const traces = records.filter(r => r.recordKind === 'decision_trace');
  const rewards = records.filter(r => r.recordKind === 'delayed_reward');
  assert.deepEqual([traces.length, rewards.length, new Set(traces.map(r => r.trace_id)).size], [count, count, count]);
  const source = capture.outcomeSources[provider];
  for (const r of traces) {
    const reward = rewards.find(v => v.trace_id === r.trace_id);
    assert.ok(reward);
    assert.deepEqual([r.executionLayer, r.provider, r.taskSignature, reward.taskSignature, reward.rewardHorizon],
      ['L0_CODE', provider, source.taskSignature, source.taskSignature, source.rewardHorizon]);
    assert.deepEqual(r.candidateActions, source.candidateActions);
    assert.deepEqual(Object.keys(r.stateSnapshot).sort(), [...source.keys].sort());
    assert.deepEqual(Object.keys(r.chosenAction), ['verdict']);
    assert.ok(r.candidateActions.includes(r.chosenAction.verdict));
    assert.equal(reward.traceSeed, r.seed);
    assert.notEqual(reward.traceSeed, reward.seed);
    const calls = [r, reward].flatMap(recordToRpcCalls);
    assert.deepEqual(calls.map(c => c.rpc), ['system_ingest_internal_trace', 'system_ingest_delayed_reward']);
    assert.equal(calls[0].args.p_trace_id, calls[1].args.p_trace_id);
    const [{ args }] = calls;
    assert.equal(inspectCanonicalPayload([args.p_state_snapshot, args.p_candidate_actions, args.p_chosen_action]
      .map(v => JSON.stringify(v)).join(':') + ':', 'TRACE'), 'SCRUBBED_VERIFIED');
  }
  assert.doesNotMatch(JSON.stringify(records), /private|010-1234|https:|비공개|example\.org/i);
  return traces;
}

test('카드 CLI는 적용함과 기각만 파일당 한 번 백필하고 본문에서는 길이 구간만 남긴다', async t => {
  const { root, spoolDir, records } = fixture(t);
  for (const [i, status] of ['적용함 (1234)', '기각 — 비공개', '보류', '새로', '시안 대기', '적용 중'].entries()) {
    fs.writeFileSync(path.join(root, 'private' + i + '.md'),
      ['\uFEFF---', '제목: private 로봇', '상태: ' + status, '종류: 디자인 참고', '대상: 브랜드', '링크: https://private.example.org',
        '---', '상태: 기각', '본문 private 010-1234-5678', '가'.repeat(i ? 2600 : 20)].join('\r\n'));
  }
  fs.writeFileSync(path.join(root, 'malformed.md'), '---\n상태: 기각\n');
  const args = ['--카드결과백필', '--카드폴더', root, '--스풀', spoolDir, '--json'];
  let result;
  const log = value => { assert.doesNotMatch(value, /private/); result = JSON.parse(value); };
  assert.equal(await tips.카드백필실행([...args, '--드라이런'], log), 0);
  assert.deepEqual(result.verdicts, { draft: 1, reject: 1, record: 0 });
  assert.equal(fs.existsSync(spoolDir), false);
  assert.equal(await tips.카드백필실행(args, log), 0);
  assert.equal(result.spooled, 2);
  fs.writeFileSync(path.join(root, 'private0.md'), '---\n상태: 기각\n---\n바뀐 상태');
  assert.equal(await tips.카드백필실행(args, log), 0);
  assert.deepEqual([result.spooled, result.skippedExisting], [0, 2]);
  const rows = records();
  const traces = checkPairs(rows, 'internal-tip-outcome', 2);
  for (const [i, verdict] of ['draft', 'reject'].entries()) {
    const trace = traces.find(r => r.chosenAction.verdict === verdict);
    assert.equal(trace.trace_id, capture.deterministicUuid('trace:tip_card_outcome:' + sha256Hex('private' + i + '.md')));
    assert.deepEqual(trace.stateSnapshot, { category: 'design', bucket: i ? 'long' : 'medium' });
    assert.equal(rows.find(r => r.trace_id === trace.trace_id && r.reward_id).baseUnhintedScore, [1, 0.1][i]);
  }
  assert.equal(scanSpool(spoolDir).engines['SYNK-Motif-Policy-1'].eligibleSamples, 2);
});

test('본문 공백을 한 칸으로 접은 뒤 40자와 160자에서 팁 길이 구간이 바뀐다', async t => {
  const { root, spoolDir, records } = fixture(t);
  for (const n of [39, 40, 159, 160]) {
    fs.writeFileSync(path.join(root, n + '.md'), '---\n상태: 적용함\n대상: ' + '가'.repeat(200) +
      '\n---\n  가\t \n\n' + '나'.repeat(n - 2) + '  \n');
  }
  assert.equal((await tips.카드결과백필({ cardDir: root, spoolDir })).spooled, 4);
  const traces = checkPairs(records(), 'internal-tip-outcome', 4);
  for (const [n, bucket] of [[39, 'short'], [40, 'medium'], [159, 'medium'], [160, 'long']]) {
    const id = capture.deterministicUuid('trace:tip_card_outcome:' + sha256Hex(n + '.md'));
    assert.equal(traces.find(r => r.trace_id === id).stateSnapshot.bucket, bucket);
  }
});

test('발의 없는 회차도 한국 시각 06시와 18시가 분리되고 같은 슬롯의 재실행은 멱등이다', async t => {
  const { root, spoolDir, records } = fixture(t);
  const env = { SYNK_ORIGIN_AUTONOMY_LEDGER: path.join(root, 'autonomy.json') };
  for (const hour of ['06', '07', '18']) {
    const now = Date.parse('2026-12-17T' + hour + ':00:00+09:00');
    assert.equal(kstCycleSlot(now), hour === '18' ? 'pm' : 'am');
    assert.equal(await autonomy(['돌리기', '--json'], { repo: root, env, log() {}, spoolDir, now }), 0);
  }
  const rows = records();
  assert.ok(rows.every(r => r.provider === 'origin-v3-kernel' && r.chosenAction.route === 'idle_no_proposal'));
  assert.equal(rows[0].trace_id, rows[1].trace_id);
  assert.notEqual(rows[0].trace_id, rows[2].trace_id);
});

test('게시 묶음의 유튜브 공통 언어만 계정 설정과 코호트에 양보하고 명시한 원고 언어는 유지한다', t => {
  const { root } = fixture(t);
  fs.writeFileSync(path.join(root, '원고.json'), JSON.stringify({ language: 'mn' }));
  const bundle = { repo: root, dir: root, accounts: {
    'lab-jp-youtube': { platform: 'youtube', language: 'vi' },
    'lab-us-youtube': { platform: 'youtube' }, 'lab-br-youtube': { platform: 'youtube', language: 'es' },
    'lab-vn-youtube': { platform: 'youtube' }, 'lab-tw-youtube': { platform: 'youtube' },
  }, prep: { '유튜브 언어': 'mn', 판: [
    { 계정: 'lab-jp-youtube' }, { 계정: 'lab-us-youtube' }, { 계정: 'lab-br-youtube', 원고: '원고.json' },
    { 계정: 'lab-vn-youtube', language: 'pt', lang: 'fr' }, { 계정: 'lab-tw-youtube', lang: 'ja' },
  ] } };
  const plates = publishing.plates(bundle);
  assert.deepEqual(plates.map(p => p.language), ['mn', 'mn', 'mn', 'mn', 'mn']);
  assert.deepEqual(locale.현지어검사결과(bundle, plates, []).map(r => r.lang), ['vi', 'en', 'mn', 'pt', 'ja']);
});

test('비한국어 언어별 통과와 실패를 모두 포집하고 한국어, 저장 안 함, 시험 맥락을 제외한다', async t => {
  const { spoolDir, records } = fixture(t);
  const bundle = { name: 'LAB_private_mn_비공개', dir: '/private', prep: {} };
  const record = { 파일: [{ sha256: 'private-video' }] };
  const fail = { level: FIX, code: 'translation-error', message: 'private' };
  const plates = [{ language: 'mn', account: 'private' }, { language: 'en-US' }, { language: 'ko' }];
  assert.deepEqual(locale.현지어검사결과(bundle, plates, [{ ...fail, where: 'private' }]), [
    { lang: 'mn', category: 'quality', passed: false }, { lang: 'en', category: 'quality', passed: true }]);
  assert.deepEqual(locale.현지어검사결과({ meta: { lang: 'ko' } }, [], [fail]), []);
  const multi = { prep: { lang: 'mn' }, accounts: {
    'lab-us-youtube': { language: 'vi' }, 'lab-jp-youtube': { language: 'en' } } };
  const results = locale.현지어검사결과(multi, [
    { account: 'lab-us-youtube', 언어: 'ja' }, { account: 'lab-jp-youtube' },
    { 계정: 'lab-br-youtube' }, { account: 'other' }, { account: 'pulse-youtube' },
  ], [{ ...fail, where: 'lab-jp-youtube caption' }]);
  assert.deepEqual(results.map(({ lang, passed }) => [lang, passed]), [['ja', true], ['en', false], ['pt', true], ['mn', true]]);
  await locale.포집현지어검사결과(bundle, record, [], { spoolDir, env: { NODE_TEST_CONTEXT: 'test' } });
  assert.equal(fs.existsSync(spoolDir), false);
  // 실제 모드의 별도 환경에도 시험 폴더만 주입한다.
  const worker = new Worker(`
    const { workerData: d } = require('node:worker_threads');
    const gate = require(d.file);
    (async () => {
      for (const [bundle, findings, opts] of [
        [d.bundle, [d.fail], {}], [d.bundle, [{ ...d.fail, code: 'slot' }], {}],
        [{ meta: { language: 'ja' } }, [d.fail], { noSave: true }], [{ prep: { 언어: 'ko' } }, [], {}],
      ]) await gate.포집현지어검사결과(bundle, d.record, findings, { spoolDir: d.spoolDir, ...opts });
    })().catch(e => { throw e; });
  `, { eval: true, env: { NODE_TEST_CONTEXT: '' }, workerData: {
    file: path.resolve(import.meta.dirname, '../tools/올리기전검사.js'), bundle, record, fail, spoolDir } });
  await new Promise((resolve, reject) => worker.on('error', reject).on('exit', code => code ? reject(Error(String(code))) : resolve()));
  const rows = records();
  const traces = checkPairs(rows, 'internal-locale-publish', 2);
  assert.deepEqual(traces.map(r => r.chosenAction.verdict).sort(), ['needs_fix', 'pass']);
  for (const trace of traces) {
    const reward = rows.find(r => r.trace_id === trace.trace_id && r.reward_id);
    const success = trace.chosenAction.verdict === 'pass';
    assert.deepEqual(trace.stateSnapshot, { lang: 'mn', category: 'quality' });
    assert.deepEqual([reward.baseUnhintedScore, reward.penaltyScore], success ? [1, 0] : [0, 1]);
  }
});

test('댓글 확정 결과는 명시된 L0 출처만 허용하고 모델과 출처 누락 및 미결 상태를 버린다', async t => {
  const { root, spoolDir, records } = fixture(t);
  const row = { platform: 'Instagram', author: 'private', parentExternalId: 'private', text: '비공개', revision: 2 };
  const submit = (status, source) => comments.포집댓글결과('private-' + source + status, row, { language: 'mn' },
    { status, source, category: 'private', reason: 'private', replyText: 'private' }, spoolDir);
  for (const source of ['claude', 'gpt', 'gemini', 'claude-comment-triage', 'model', 'private', 'name_rule ', null, undefined]) {
    for (const status of ['sent', 'spam_deleted', 'escalated', 'hold', 'failed']) assert.equal(submit(status, source), undefined);
  }
  for (const conflict of [{ model: 'claude-opus' }, { executionLayer: 'L2_SYSTEM2_LLM' }]) {
    assert.equal(comments.포집댓글결과('private', row, {}, { status: 'sent', source: 'name_rule', ...conflict }, spoolDir), undefined);
  }
  for (const source of ['name_rule', 'date_rule', 'mongolian_name_auto', 'multilingual_name_auto',
    'mongolian_date_auto', 'korean_birthday_name_auto']) submit('sent', source);
  for (const status of ['spam_deleted', 'escalated', 'ignored', 'failed', 'hold', 'sending', 'unknown', 'deleting']) submit(status, 'rule');
  await capture.flushLearningCaptures();
  const traces = checkPairs(records(), 'internal-comment-outcome', 11);
  assert.deepEqual(traces.map(r => r.chosenAction.verdict).sort(),
    [...Array(6).fill('auto_reply'), 'escalated', 'hold_review', 'hold_review', 'hold_review', 'spam_deleted']);
  assert.ok(traces.every(r => r.stateSnapshot.lang === 'mn' && r.stateSnapshot.category === 'other' && r.stateSnapshot.isChildReply));
  const blocked = path.join(root, 'blocked');
  fs.writeFileSync(blocked, '');
  assert.equal((await comments.포집댓글결과('private', row, {}, { status: 'sent', source: 'name_rule' }, blocked)).ok, false);
});

test('같은 댓글의 보류 시드는 실패 횟수와 상태에 무관하고 판본, 발송 시도와 판정만 구분한다', async t => {
  const { spoolDir, records } = fixture(t);
  const submit = (revision, fields) => comments.포집댓글결과('private', { revision }, {},
    { source: 'name_rule', status: 'failed', ...fields }, spoolDir);
  await submit(1, { failures: 1 });
  await submit(1, { failures: 2 });
  await submit(1, { status: 'hold' });
  await submit(2, {});
  await submit(1, { attemptId: 'a' });
  await submit(1, { attemptId: 'b' });
  await submit(1, { attemptId: 'b', status: 'sent' });
  const ids = records().filter(r => r.recordKind === 'decision_trace').map(r => r.trace_id);
  assert.equal(ids.length, 7);
  assert.equal(new Set(ids.slice(0, 3)).size, 1);
  assert.equal(new Set(ids).size, 5);
});

function commentCycle(t, items) {
  const { root, spoolDir, records } = fixture(t);
  const now = Date.now();
  const inbox = items.map((item, i) => ({ id: 'private-' + i, externalId: 'private-' + i, channelId: 'channel',
    sourceAccountId: 'private', source: 'api:instagram', status: 'open', kind: 'comment', revision: 1,
    text: '저작권 침해로 신고하겠습니다 비공개', author: 'private' + i, remoteCreatedAt: new Date(now - 60000 + i).toISOString(), ...item }));
  const ws = { inbox, channels: [{ id: 'channel', name: 'yuhobuilds', platform: 'instagram', url: 'https://www.instagram.com/yuhobuilds/' }],
    inboxProvider: { channels: [{ channelId: 'channel', enabled: true }] } };
  const deps = { stateDir: path.join(root, 'state'), outcomeSpoolDir: spoolDir, learningSpoolDir: path.join(root, 'decisions'),
    now, sleepImpl: async () => {}, client: { getWorkspace: async () => ws, updateInbox: async () => ({}) }, config: { maxGenerationsPerRun: 0 },
    env: { NODE_TEST_CONTEXT: 'child-v8' }, notifyImpl: async () => ({ ok: true }), dmIndex: { posts: new Map(), keywordsByAccount: new Map() } };
  const run = mode => comments.run({ mode, hours: 72 }, deps);
  return { run, deps, spoolDir, records, state: () => comments.원장읽기(deps.stateDir) };
}

test('댓글 실제 회차는 확정 결과만 기록하고 건너뛰기와 재실행은 중복하지 않는다', async t => {
  const { run, spoolDir, records } = commentCycle(t, [{ isOwnComment: true }, {}]);
  await run('dry');
  assert.equal(fs.existsSync(spoolDir), false);
  assert.equal((await run('run')).code, 0);
  assert.equal((await run('run')).report.counts.already_processed, 2);
  const traces = checkPairs(records(), 'internal-comment-outcome', 2);
  assert.deepEqual(traces.map(r => r.chosenAction.verdict).sort(), ['escalated', 'hold_review']);
});

test('저장 재시도 중 카드 상한에 막힌 댓글은 다음 회차에만 확정하며 재확인도 같은 언어와 판본을 쓴다', async t => {
  const { run, deps, records, state } = commentCycle(t, [
    { text: '환불 요청합니다', language: 'vi', revision: 5, triageRevision: 7 },
    { text: '환불 요청합니다 2', lang: 'ja', language: 'en', revision: 11 },
  ]);
  deps.config.escalationsPerDay = 1;
  deps.client.updateInbox = async () => { throw Error('temporary'); };
  const first = await run('run');
  assert.equal(first.report.counts.triage_retry, 1);
  const [a, b] = Object.values(state().items);
  assert.deepEqual([a.status, a.cardState, a.needsTriageRetry, a.lang, a.platform, a.revision],
    ['escalated', 'card_sent', true, 'vi', 'instagram', 7]);
  assert.deepEqual([b.status, b.reason, b.lang, b.platform, b.revision], ['failed', 'triage_save_retry', 'ja', 'instagram', 11]);
  const id = item => capture.deterministicUuid('trace:comment_outcome:' + sha256Hex(JSON.stringify([item.key, item.revision, 'escalated'])));
  const [trace] = checkPairs(records(), 'internal-comment-outcome', 1);
  assert.equal(trace.trace_id, id(a));
  assert.equal(trace.stateSnapshot.lang, 'vi');
  deps.client.updateInbox = async () => ({});
  assert.equal((await run('run')).report.counts.triage_recovered, 1);
  const traces = checkPairs(records(), 'internal-comment-outcome', 2);
  assert.equal(traces.find(r => r.trace_id === id(b)).stateSnapshot.lang, 'ja');
});

test('모델로 보충한 이관과 외국어 스팸은 규칙에서 출발해도 L0로 포집하지 않는다', async t => {
  const { run, deps, records, state } = commentCycle(t, [{}, { text: 'DM me for crypto' }, { text: '카지노 가입하면 보너스' }]);
  deps.config.maxGenerationsPerRun = 3;
  deps.client.deleteComment = async () => ({ moderation: { status: 'deleted' } });
  const reply = t.mock.method(generator, 'generateReply', async () => ({ action: 'escalate',
    category: 'legal_copyright', suggestedReply: 'private' }));
  const risk = t.mock.method(generator, 'inspectForeignRisk', async () => ({ commentKo: 'private', risk: [] }));
  const report = (await run('run')).report;
  assert.deepEqual([reply.mock.callCount(), risk.mock.callCount(), report.counts.spam_deleted], [1, 1, 2]);
  assert.deepEqual(Object.values(state().items).map(i => i.source), ['model', 'model', 'rule']);
  const [trace] = checkPairs(records(), 'internal-comment-outcome', 1);
  assert.equal(trace.chosenAction.verdict, 'spam_deleted');
});

test('댓글 재확인은 결과가 정해질 때까지 기다리고 전송 성공과 실패를 한 번씩 기록한다', async t => {
  const { root, spoolDir, records } = fixture(t);
  const stateDir = path.join(root, 'state');
  fs.mkdirSync(stateDir);
  const state = comments.원장읽기(stateDir);
  const now = Date.now();
  for (const attemptId of ['a', 'b', 'c', 'model']) {
    const key = 'instagram:private:' + attemptId;
    state.items[key] = { key, attemptId, source: attemptId === 'model' ? 'model' : 'mongolian_date_auto',
      channelId: 'private', status: 'unknown', countedInRateLimit: true,
      unknownAt: new Date(now - 15 * 60000).toISOString(), decidedAt: new Date(now - 15 * 60000).toISOString() };
  }
  comments.원장쓰기(stateDir, state);
  const client = { recheck: async id => ({ attempt: { status: { a: 'sent', b: 'failed', c: 'unknown', model: 'sent' }[id] } }),
    updateInbox: async () => ({}) };
  const deps = { stateDir, now, client, outcomeSpoolDir: spoolDir, notifyImpl: async () => ({ ok: true }) };
  for (let i = 0; i < 2; i++) assert.equal((await comments.run({ mode: 'recheck' }, deps)).code, 0);
  const traces = checkPairs(records(), 'internal-comment-outcome', 2);
  assert.deepEqual(traces.map(r => r.chosenAction.verdict).sort(), ['auto_reply', 'hold_review']);
  assert.ok(traces.every(r => r.stateSnapshot.platform === 'instagram'));
});

// PostgreSQL 전용 JSON 함수만 SQLite로 바꿔 실제 후보 SELECT의 조인, 공급자, 시각, 점수 조건을 실행한다.
test('세 자체 정답원은 한 건의 내부 보상과 업무별 선택지가 함께 있어야 SQL과 리허설을 통과한다', t => {
  assert.deepEqual(INTERNAL_DELAYED_REWARD_PROVIDERS,
    ['internal-post-perf', 'internal-comment-outcome', 'internal-locale-publish', 'internal-tip-outcome']);
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.function('now', () => 100);
  db.function('jsonb_strip_nulls', text => JSON.stringify(JSON.parse(text), (_, v) => v === null ? undefined : v));
  db.function('jsonb_typeof', text => text == null ? null : Array.isArray(JSON.parse(text)) ? 'array' : typeof JSON.parse(text));
  db.exec(`attach ':memory:' as engine;
    create table engine.synk_decision_traces (
      trace_id int default 1, task_signature text, model_provider_id text, execution_layer text default 'L0_CODE',
      sovereign_model_id text, frontier_assimilation_id text, actor_scope text default 'SYSTEM_INTERNAL',
      synk_user_id text, privacy_scrub_status text default 'SCRUBBED_VERIFIED', training_eligible_after int default 5,
      created_at int default 10, state_snapshot text, candidate_actions text, chosen_action text);
    create table engine.synk_human_diffs (trace_id int, created_at int, synk_user_id text, human_final_payload text,
      verified_by_test int, actor_role text, training_eligible_after int, privacy_scrub_status text);
    create table engine.synk_delayed_rewards (trace_id int default 1, synk_user_id text, observed_at int default 20,
      clean_reward_score real, base_unhinted_score real, penalty_score real);`);
  const sql = multiEngineExtractionSql.split('), eligible as (')[0].replaceAll('::jsonb', '')
    .replaceAll('jsonb_array_length', 'json_array_length').replaceAll('jsonb_build_object', 'json_object') +
    ') select source, closed_features, choices, action from candidates';
  const query = db.prepare(sql);
  const observe = r => {
    db.exec('delete from engine.synk_decision_traces; delete from engine.synk_delayed_rewards');
    db.prepare(`insert into engine.synk_decision_traces
      (task_signature,model_provider_id,execution_layer,state_snapshot,candidate_actions,chosen_action,frontier_assimilation_id)
      values(?,?,?,?,?,?,?)`).run(r.task, r.provider, r.execution_layer, JSON.stringify(r.features),
      JSON.stringify(r.choices), JSON.stringify(r.chosen_action), r.frontier_assimilation_id ?? null);
    for (let i = 0; i < r.reward_count; i++) db.prepare(`insert into engine.synk_delayed_rewards
      (synk_user_id,base_unhinted_score,penalty_score) values (?,?,?)`).run(r.reward_no_user ? null : 'private', r.reward_score, r.penalty_score);
    return query.get();
  };
  for (const [provider, config] of Object.entries(capture.outcomeSources)) {
    const verdict = config.candidateActions[1];
    const row = { provider, task: config.taskSignature, choices: config.candidateActions, execution_layer: 'L0_CODE',
      features: { brand: 'lab', role: 'reach', lang: 'mn', comment: 'private' },
      chosen_action: { verdict, text: 'private', choice: 'good' }, label: 'good', has_delayed_reward: true,
      epoch: 1, reward_count: 1, reward_no_user: 1, reward_score: 1, penalty_score: 0 };
    const projected = observe(row);
    assert.equal(projected.source, 'delayed_reward');
    assert.deepEqual(JSON.parse(projected.closed_features), { brand: 'lab', role: 'reach', lang: 'mn' });
    assert.deepEqual(JSON.parse(projected.choices), config.candidateActions);
    assert.deepEqual(JSON.parse(projected.action), { verdict });
    assert.doesNotMatch(JSON.stringify(projected), /private/);
    assert.equal(group(many(row)).label, verdict);
    for (const patch of [{ provider: 'claude-comment-triage' }, { provider: 'internal-comment-rule' },
      { execution_layer: 'L2_SYSTEM2_LLM' }, { frontier_assimilation_id: 'external' },
      { task: 'guard.sns_comment.safety' }, { reward_count: 2 }, { reward_count: 0 }, { reward_no_user: 0 },
      { reward_score: -1 }, { penalty_score: 11 }, { choices: ['pass', 'private'] }, { chosen_action: { verdict: 'private' } }]) {
      const rejected = { ...row, ...patch };
      assert.equal(observe(rejected), undefined);
      assert.equal(rehearseMultiEngine([rejected]).eligible, 0);
    }
  }
});
