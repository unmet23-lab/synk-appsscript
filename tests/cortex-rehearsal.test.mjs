import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { example, rehearse, replay, extractionSql, runRehearsal } from '../tools/결정론리허설.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { retirement, walDependency, exitFor, fallbackStatus, checkLogs, sources, targets, statusSql } from '../tools/은퇴판정.mjs';

const HOUR = 3600000, DAY = 24 * HOUR;
const start = Date.parse('2026-12-13T12:57:27.464Z'), due = start + 7 * DAY;
const logStart = Math.floor(start / HOUR) * HOUR;
const iso = t => new Date(t).toISOString();
const clean = () => ({
  checked_at: iso(due + HOUR), all_drop_eligible: true,
  tables: targets.map(table_reg => ({ table_reg, quarantine_active: true, started_at: iso(start), due_at: iso(due),
    stats_reset_valid: true, track_counts_on: true, read_delta: 0, write_delta: 0, non_owner_grant_leaks: 0, drop_eligible: true })),
});
const reader = (status = clean(), patch = () => ({})) => {
  const floor = Date.parse(status.checked_at) - DAY;
  const logs = async (sql, from, to) => {
    assert.match(sql, /42501/);
    assert.ok(to > from && to - from <= DAY);
    const hours = to <= floor ? 0 : Math.ceil(to / HOUR) - Math.floor(Math.max(from, floor) / HOUR);
    return { events: hours ? 1000 : 0, hours, errors: 0, denied: 0, ...patch(from) };
  };
  return { query: async () => [{ status }], logs };
};
function archive(status = clean()) {
  const receipts = [];
  for (let from = logStart; from < Date.parse(status.checked_at) - DAY; from += DAY) {
    receipts.push({ from, to: from + DAY, events: 1000, hours: 24, errors: 0, denied: 0 });
  }
  return receipts;
}

test('c21 일곱 관측값으로만 판정하고 은퇴 표의 원본이나 권한을 바꾸지 않는다', async () => {
  const migration = new URL('../../SYNK-talk/supabase/migrations/20261213120000_synk_phase2r_scream_test_quarantine_c21.sql', import.meta.url);
  if (existsSync(migration)) {
    const sql = readFileSync(migration, 'utf8').split('$status$')[1].trim().replaceAll('\r', '');
    // c21 원문에는 없는 진단용 두 열만 빼고 읽기 합계와 판정식을 포함한 나머지 전체를 대조한다.
    const diagnostics = '             coalesce(s.seq_scan, 0) - w.baseline_seq_scan as seq_scan_delta,\n' +
      '             coalesce(s.idx_scan, 0) - w.baseline_idx_scan as idx_scan_delta,\n';
    const query = statusSql.replaceAll('\r', '').replace(' as status from verdicts', ' from verdicts');
    assert.equal(sql.includes(diagnostics) ? query : query.replace(diagnostics, ''), sql);
  }
  assert.doesNotMatch(statusSql, /\b(?:drop table|grant |revoke |delete from|update ops|alter table)\b/i);
  const r = await retirement(reader(), [], undefined, archive());
  assert.equal(r.database, true);
  assert.equal(r.log.windows, 8);
  assert.equal(r.log.restored, 7);
  assert.equal(r.usageClear, false);
  assert.equal(r.decision, 'HOLD');
  assert.ok(r.fallbacks.every(x => x.uses === null));
});

test('기간 미달, 통계 초기화, 읽기 한 번, 동기화 갱신, 권한 변경, 빠진 표는 각각 보류한다', async () => {
  for (const patch of [{read_delta: 1},{write_delta: 536},{non_owner_grant_leaks: 1},{stats_reset_valid:false},
    {track_counts_on:false},{drop_eligible:false},{quarantine_active:false},{read_delta:null}]) {
    const s = clean();
    Object.assign(s.tables.at(-1), patch);
    assert.equal((await retirement(reader(s), [], undefined, archive(s))).database, false);
  }
  const s = clean();
  s.checked_at = iso(due - 1);
  assert.equal((await retirement(reader(s), [], undefined, archive(s))).database, false);
  s.tables[1] = s.tables[0];
  await assert.rejects(retirement(reader(s)), /WATCH_INVALID/);
  s.tables.pop();
  await assert.rejects(retirement(reader(s)), /WATCH_INVALID/);
});

test('로그가 비었거나 일부 기간 미관측, 조회 오류, 실제 거부, 대상 오류가 있으면 통과시키지 않는다', async () => {
  for (const patch of [{events:0, hours:0},{errors:1},{denied:1}]) {
    const r = await retirement(reader(clean(), () => patch), [], undefined, archive());
    assert.equal(r.database, false);
  }
  await assert.rejects(checkLogs(async () => { throw Error('no connection'); }, start, due), /no connection/);
  await assert.rejects(checkLogs(async () => ({}), start, due), /LOGS_INCOMPLETE/);
  await assert.rejects(checkLogs(async () => ({ events:1000, hours:0, errors:0, denied:0 }), logStart, due), /LOGS_INCOMPLETE/);
  const r = await checkLogs(async () => ({ events:0, hours:0, errors:0, denied:0 }), logStart, due);
  assert.equal(r.gaps, 7);
  assert.equal(r.pending, 1);
  const s = clean();
  s.checked_at = iso(due + 5 * DAY);
  const after = await retirement(reader(s, from => ({ denied: from > due ? 1 : 0 })), [], undefined, archive(s));
  assert.ok(after.log.denied > 0);
  assert.equal(after.database, false);
});

test('두 CLI 모두 잘못된 인자를 무시하고 0으로 끝내지 않는다', () => {
  for (const file of ['은퇴판정', '결정론리허설']) {
    const cli = fileURLToPath(new URL('../tools/' + file + '.mjs', import.meta.url));
    const r = spawnSync(process.execPath, [cli, '--invalid'], { encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /TIER4_BAD_ARGS/);
  }
});

test('14일 관측은 PC, 자동화 서버, 회사 DR 각각의 빠짐없는 집계가 필요하다', async () => {
  const evidence = sources.flatMap(source => Array.from({ length:14 }, (_, i) => ({
    source, date: iso(due - (i + 1) * DAY).slice(0, 10), coveredSeconds:86400, native:1, fallback:0,
  })));
  const ready = await retirement(reader(), evidence, () => false, archive());
  assert.equal(ready.decision, 'REVIEW');
  assert.equal(exitFor(ready), 0);
  assert.equal(walDependency(), false);
  assert.equal((await retirement(reader(), evidence, undefined, archive())).decision, 'REVIEW');
  const report = await retirement(reader(), evidence, () => true, archive());
  assert.equal(exitFor(report), 1);
  assert.equal(report.usageClear, true);
  assert.equal(report.walStillImported, true);
  assert.equal(report.decision, 'HOLD');
  assert.equal(fallbackStatus(evidence.slice(1), due)[0].complete, false);
  assert.equal(fallbackStatus([...evidence, evidence[0]], due)[0].complete, false);
  evidence[0].fallback++;
  assert.equal((await retirement(reader(), evidence, undefined, archive())).usageClear, false);
  evidence[0].coveredSeconds--;
  assert.equal(fallbackStatus(evidence, due)[0].complete, false);
});

test('System 2 사람 확정과 양쪽 스크럽, 유예가 끝난 내부 관측만 사전 정의한 선택지로 투영한다', async () => {
  for (const pattern of [/SYSTEM_INTERNAL/,/L2_SYSTEM2_LLM/,/verified_by_test is true/,/FOUNDER_DIRECTOR/,
    /t\.privacy_scrub_status='SCRUBBED_VERIFIED'/,/h\.privacy_scrub_status='SCRUBBED_VERIFIED'/,
    /t\.training_eligible_after <= now\(\)/,/h\.training_eligible_after <= now\(\)/,/copies=1/,/all_diffs.trace_id=t.trace_id/,/h.training_eligible_after is not null/,/t.training_eligible_after is not null/]) assert.match(extractionSql, pattern);
  assert.doesNotMatch(extractionSql, /select \*|\b(?:insert|update|delete|drop)\b/i);
  const empty = await runRehearsal({ query: async () => [{traces:33, system2:17, scrubbed:0, human:0, signals:0, rewards:16,
    unique_pairs:0, clean_pairs:0, scheduled_pairs:0, mature_pairs:0, supported_pairs:0, observations:[]}] });
  assert.equal(empty.status, 'NO_CANDIDATE');
  assert.equal(empty.pack.promotable, false);
  assert.deepEqual(empty.golden, []);
  await assert.rejects(runRehearsal({query:async () => [{}]}), /TOTALS_INVALID/);
});

test('검증을 마친 선택지의 일치 여부와 유예 기간은 한 조회에서 독립적으로 센다', async () => {
  const row = { traces:33, system2:17, scrubbed:12, human:4, signals:0, rewards:16,
    unique_pairs:3, clean_pairs:2, scheduled_pairs:1, mature_pairs:0, supported_pairs:1, observations:[], hidden:'PRIVATE' };
  let queries = 0;
  const run = fields => runRehearsal({ query: async sql => {
    assert.equal(sql, extractionSql);
    queries++;
    return [{ ...row, ...fields }];
  } });
  const waiting = await run({});
  assert.equal(queries, 1);
  assert.equal(waiting.status, 'NO_CANDIDATE');
  assert.deepEqual(waiting.stages, { uniquePairs:3, cleanPairs:2, scheduledPairs:1, maturePairs:0, supportedPairs:1 });
  assert.doesNotMatch(JSON.stringify(waiting), /PRIVATE/);
  assert.match(extractionSql, /from checked where clean and scheduled and mature and menu is not null/);
  assert.match(extractionSql, /filter\(where clean and menu is not null\) as supported_pairs/);
  const unsupported = await run({ mature_pairs:1, supported_pairs:0 });
  assert.equal(unsupported.eligible, 0);
  const ready = await run({ mature_pairs:1, observations:[example()[0]] });
  assert.equal(ready.eligible, 1);
  assert.equal(ready.canary[0].outcome, 'INSUFFICIENT');
  await assert.rejects(run({ observations:[example()[0]] }), /STAGES_INVALID/);
  await assert.rejects(run({ mature_pairs:1, supported_pairs:2 }), /STAGES_INVALID/);
  for (const invalid of [{unique_pairs:null}, {unique_pairs:5}, {clean_pairs:-1}, {scheduled_pairs:3},
    {mature_pairs:2}, {supported_pairs:'0'}, {observations:[{raw:'PRIVATE'}]}]) {
    await assert.rejects(run(invalid), /STAGES_INVALID/);
  }
});

test('전체 점검은 네 엔진의 비교 건수만 같은 시점에 읽고 적격 규칙이 있어도 발행하지 않는다', async () => {
  const row = { traces:100, system2:100, scrubbed:100, human:0, signals:0, rewards:0,
    unique_pairs:0, clean_pairs:0, scheduled_pairs:0, mature_pairs:0, supported_pairs:0, observations:[],
    engine_observations:Array.from({ length:100 }, (_, i) => ({ task:'fluency.locale_prefilter.verdict',
      features:{ lang:'mn', totalLines:12 }, choices:['all_pass','needs_review'], label:'all_pass',
      questionType:'choice', source:'internal_rule', epoch:i + 1 })) };
  let count = 0;
  const reader = { query: async sql => {
    count++;
    assert.match(sql, /taste cross join multi/);
    assert.doesNotMatch(sql, /\b(?:insert|update|delete|drop)\b/i);
    return [row];
  } };
  const { status, multiEngine, taste } = await runRehearsal(reader, { allEngines:true });
  assert.equal(count, 1);
  assert.equal(status, 'REHEARSAL_ONLY');
  assert.equal(taste.status, 'NO_CANDIDATE');
  assert.equal(multiEngine.engines.length, 4);
  assert.equal(multiEngine.published, false);
  assert.equal(taste.pack.promotable, false);
  const fluency = multiEngine.engines.find(g => g.engine === 'SYNK-Fluency-1');
  assert.equal(fluency.effectiveSamples, 100);
  assert.equal(fluency.qualifyingRules, 1);
  assert.deepEqual(fluency.comparisons, [{ training:80, holdout:20, matches:20, outcome:'QUALIFIED' }]);
  assert.doesNotMatch(JSON.stringify(multiEngine), /lang|all_pass|needs_review|totalLines|featureKey|graduatedRules/);
  delete row.engine_observations;
  await assert.rejects(runRehearsal(reader, { allEngines:true }), /INVALID_INPUT/);
});

test('후반 표본을 분리해 후보를 검증하고 같은 규칙 팩으로 골든 케이스를 재생한다', () => {
  const rows = example();
  rows[2].choices.reverse();
  const a = rehearse(rows, 'EXAMPLE');
  assert.deepEqual(rehearse(rows.reverse(), 'EXAMPLE'), a);
  assert.equal(a.pack.rules.length, 1);
  assert.deepEqual(a.canary.map(x => [x.training, x.holdout, x.matches]), [[9,3,3]]);
  assert.equal(a.pack.promotable, false);
  const [{ input, expected }] = a.golden;
  assert.equal(replay(a.pack, input).answers.decision.choice, expected);
  assert.equal(replay(a.pack, { ...input, state:{task:'guard.review.p0_resolved'} }), null);
  assert.equal(replay(a.pack, { ...input, questions:{} }), null);
  assert.equal(replay({ ...a.pack, mode:'ACTIVE_PRIMARY' }, input), null);
  const [rule] = a.pack.rules;
  for (const bad of [{schema:'v2'}, {source:'OTHER'}, {promotable:true}, {rules:null}, {rules:{}},
    {rules:[rule, null]}, {rules:[rule, {...rule, choices:[...rule.choices].reverse()}]},
    {rules:[rule, {...rule, choice:'silent'}]}, {rules:[{...rule, raw:'PRIVATE'}]}]) {
    assert.equal(replay({ ...a.pack, ...bad }, input), null);
  }
  assert.equal(replay(a.pack, null), null);
});

test('원문, 낯선 후보, 표본 부족, 동시각, 훈련 모순과 보류 집합 불일치는 규칙으로 내보내지 않는다', () => {
  assert.throws(() => rehearse(Array(5001), 'TIER4'), /TOO_MANY_OBSERVATIONS/);
  const invalid = example();
  invalid[0].memo = 'private-free-text';
  invalid[1].task = 'private-free-text';
  invalid[2].choices.push('private-free-text');
  const result = rehearse(invalid, 'EXAMPLE');
  assert.equal(result.skipped, 3);
  assert.ok(!JSON.stringify(result).includes('private-free-text'));
  for (const index of [0, 11]) {
    const rows = example();
    rows[index].label = 'illustration';
    const r = rehearse(rows, 'EXAMPLE');
    assert.equal(r.canary[0].outcome, index === 0 ? 'CONFLICT' : 'DISAGREEMENT');
    assert.equal(r.pack.rules.length, 0);
  }
  for (const rows of [example().slice(0,9),example().map(x => ({ ...x, epoch:1 }))])
    assert.equal(rehearse(rows,'EXAMPLE').pack.rules.length, 0);
});

test('구형 검수의 검증 성공과 실패는 같은 특징에서 서로 다른 라벨로 투영한다', async () => {
  const { rehearseMultiEngine, multiEngineExtractionSql } = await import('../tools/결정론리허설.mjs');
  for (const verifiedByReview of [false, true]) {
    const rows = Array.from({ length: 25 }, (_, i) => ({
      task_signature: 'guard.review.p1_resolved', model_provider_id: 'internal-review-capture',
      execution_layer: 'L2_SYSTEM2_LLM', state_snapshot: {}, epoch: i + 1,
      candidate_actions: [{ text: 'finding' }], chosen_action: { verifiedByReview },
    }));
    const result = rehearseMultiEngine(rows);
    assert.equal(result.eligible, 25);
    assert.equal(result.canary[0].label, verifiedByReview ? 'resolved' : 'unresolved');
    assert.deepEqual(JSON.parse(result.canary[0].featureKey), { category: 'quality', findingCount: 1, truncated: false });
  }
  const legacy = multiEngineExtractionSql.split('), eligible as (')[1].split('), decisions as (')[0];
  assert.doesNotMatch(legacy, /'passed', true/);
  assert.match(legacy, /then 'resolved' else 'unresolved'/);
});
