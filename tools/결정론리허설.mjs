#!/usr/bin/env node
// 운영 원장에는 SELECT 한 번만 보낸다. 표준 출력은 비개인 규칙 후보와 검증 결과뿐이다.
// node tools/결정론리허설.mjs [--예제 | --전체]
import { ALLOWED_TASK_SIGNATURES } from './고유엔진주간증류.mjs';
import { ENGINES, GOLDEN_MAX_FN_RATE, MIN_EFFECTIVE_SAMPLES, SELF_SOURCES, stageExtractionBatch } from './고유엔진증류팩.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bridge from './lib/판단모델연결.js';
import capture from './lib/고유학습포집.js';
import { assertNoSymlinkChain, sha256Hex, writeFileAtomicSync, writeJsonAtomicSync } from './lib/cortex-common.mjs';
import { callTier4ReadRpc } from './원장드레인.mjs';
import { randomUUID } from 'node:crypto';

const ENGINE = 'SYNK-Taste-1';
const tasks = [...ALLOWED_TASK_SIGNATURES].filter(s => /^taste\.goreusim\.[a-z]+$/.test(s));
// 후보 순서, 인명, 편 이름, 원문, 모델의 답을 학습하지 않는다. 의미가 정해진 선택지만 비교한다.
const menus = [['dialogue', 'narration', 'silent'], ['illustration', 'photo'], ['caption', 'headline']];
const literals = values => values.map(x => "'" + x.replaceAll("'", "''") + "'").join(',');
const LIMIT = 5000;
const SCHEMA = 'synk-refinery-choice/v1';
// 순서와 무관하게 정확히 같은 집합만 인정한다. 반환값은 원장에 있는 이름이 아닌 고정 상수다.
const knownMenu = menus.map(menu => {
  const json = `'${JSON.stringify(menu)}'::jsonb`;
  return `when jsonb_array_length(choices)=${menu.length} and choices @> ${json} and label in (${literals(menu)}) then ${json}`;
}).join('\n      ');
export const extractionSql = `with pairs as (
  select t.trace_id, t.task_signature as task, h.created_at,
         t.privacy_scrub_status='SCRUBBED_VERIFIED' and h.privacy_scrub_status='SCRUBBED_VERIFIED' as clean,
         t.training_eligible_after is not null and h.training_eligible_after is not null as scheduled,
         t.training_eligible_after <= now() and h.training_eligible_after <= now() as mature,
         case when jsonb_typeof(t.candidate_actions)='array' then t.candidate_actions else '[]'::jsonb end as choices,
         case when jsonb_typeof(h.human_final_payload->'고름')='array' then
           case when jsonb_array_length(h.human_final_payload->'고름')=1 then h.human_final_payload->'고름'->>0 end end as label,
         (select count(*) from (select 1 from engine.synk_human_diffs all_diffs where all_diffs.trace_id=t.trace_id limit 2) d) as copies
  from engine.synk_decision_traces t join engine.synk_human_diffs h using(trace_id)
  where t.execution_layer in ('L2_SYSTEM2_LLM', 'L3_HUMAN') and t.actor_scope='SYSTEM_INTERNAL'
    and t.synk_user_id is null and h.synk_user_id is null
    and t.task_signature in (${literals(tasks)})
    and h.verified_by_test is true and h.actor_role='FOUNDER_DIRECTOR'
    and t.created_at <= h.created_at and h.created_at <= now()
), checked as (
  select task, trace_id, created_at, clean, scheduled, mature,
    case when clean then case ${knownMenu} end end as menu,
    case when clean and scheduled and mature then label end as label
  from pairs where copies=1
), stages as (
  select count(*) as unique_pairs, count(*) filter(where clean) as clean_pairs,
    count(*) filter(where clean and scheduled) as scheduled_pairs,
    count(*) filter(where clean and scheduled and mature) as mature_pairs,
    count(*) filter(where clean and menu is not null) as supported_pairs
  from checked
), projected as (
  select task, label, menu, dense_rank() over(order by created_at) as epoch, trace_id
    from checked where clean and scheduled and mature and menu is not null
    order by created_at,trace_id limit ${LIMIT + 1}
), totals as (
  select count(*) as traces,
    count(*) filter(where execution_layer='L2_SYSTEM2_LLM') as system2,
    count(*) filter(where privacy_scrub_status='SCRUBBED_VERIFIED') as scrubbed,
    (select count(*) from engine.synk_human_diffs) as human,
    (select count(*) from engine.synk_delayed_rewards) as rewards,
    (select count(*) from engine.synk_micro_signals) as signals
  from engine.synk_decision_traces
) select totals.*,stages.*,coalesce((select jsonb_agg(jsonb_build_object('task',task,'label',label,'choices',menu,'epoch',epoch)
       order by epoch,trace_id) from projected),'[]'::jsonb) as observations from totals cross join stages`;

function menuOf(choices) {
  if (!Array.isArray(choices)) return null;
  return menus.find(m => m.length === choices.length && m.every(c => choices.includes(c))) ?? null;
}

// 판단모델.js의 inProcessRunner 계약으로 같은 정책 팩을 재생한다. 일치하지 않으면 상위 판정으로 남긴다.
export function replay(pack, input) {
  const { state, questions } = input ?? {};
  const q = questions?.decision;
  if (pack?.schema !== SCHEMA || pack.slot !== 'synk-sovereign' || pack.engine !== ENGINE || pack.mode !== 'REHEARSAL' ||
      pack.promotable !== false || !['EXAMPLE','TIER4'].includes(pack.source) || !Array.isArray(pack.rules) ||
      q?.type !== 'choice' || Object.keys(questions).length !== 1 || !tasks.includes(state?.task)) return null;
  const menu = menuOf(Object.keys(q.criteria ?? {}));
  if (!menu) return null;
  const seen = new Set();
  let choice;
  for (const rule of pack.rules) {
    const choices = menuOf(rule?.choices);
    if (!choices || !choices.includes(rule.choice) || !tasks.includes(rule.task) || Object.keys(rule).length !== 3) return null;
    const key = rule.task + '/' + choices.join(',');
    if (seen.has(key)) return null;
    seen.add(key);
    if (rule.task === state.task && choices === menu) choice = rule.choice;
  }
  return choice ? { answers: { decision: { type: 'choice', choice } } } : null;
}

export function rehearse(observations, source) {
  if (!['EXAMPLE','TIER4'].includes(source) || !Array.isArray(observations)) throw Error('TIER4_INVALID_INPUT');
  // 오래된 일부만 학습하면 최근 번복을 잃는다. 초과 시 부분 정책을 발행하지 않는다.
  if (observations.length > LIMIT) throw Error('TIER4_TOO_MANY_OBSERVATIONS');
  // 위 SQL에서 부모와 자식의 적격 판정을 끝낸 값만 받는다. 외부 원본 파일 입력은 열지 않는다.
  const groups = new Map();
  let skipped = 0;
  for (const row of observations) {
    const choices = menuOf(row?.choices);
    if (!choices || !choices.includes(row.label) || !tasks.includes(row.task) ||
        !Number.isSafeInteger(row.epoch) || row.epoch < 1 || Object.keys(row).length !== 4) {
      skipped++;
      continue;
    }
    const key = row.task + '/' + choices.join(',');
    if (!groups.has(key)) groups.set(key, { task: row.task, choices, rows: [] });
    groups.get(key).rows.push({ epoch: row.epoch, label: row.label });
  }
  const pack = { schema: SCHEMA, slot: 'synk-sovereign', engine: ENGINE,
    source, mode: 'REHEARSAL', promotable: false, rules: [] };
  const golden = [], canary = [];
  const verified = { scope: 'SYSTEM_INTERNAL', privacyScrubStatus: 'SCRUBBED_VERIFIED', source: 'human_verified' };
  for (const key of [...groups.keys()].sort()) {
    const { task, choices, rows } = groups.get(key);
    rows.sort((a, b) => a.epoch - b.epoch);
    // 시간순으로 나누며 같은 시각을 양쪽에 섞지 않는다. 한 번의 모순도 규칙으로 굳히지 않는다.
    const boundary = rows[Math.floor(rows.length * 0.8)].epoch;
    const train = rows.filter(x => x.epoch < boundary);
    const test = rows.filter(x => x.epoch >= boundary);
    const entry = { task, choices, training: train.length, holdout: test.length, matches: 0, outcome: 'INSUFFICIENT' };
    canary.push(entry);
    if (train.length < 8 || test.length < 2) continue;
    const batch = stageExtractionBatch({ engine: ENGINE,
      samples: train.map(({ label }) => ({ parent: verified, child: { ...verified, label }, label })) });
    const labels = new Set(batch.included.map(x => x.label));
    if (batch.excluded.length || labels.size !== 1) { entry.outcome = 'CONFLICT'; continue; }
    const rule = { task, choices, choice: batch.included[0].label };
    const candidate = { ...pack, rules: [rule] };
    const input = { state: { task }, questions: { decision: { type: 'choice', criteria: Object.fromEntries(choices.map(c => [c,c])) } } };
    const actual = replay(candidate, input)?.answers.decision.choice;
    entry.matches = test.filter(x => x.label === actual).length;
    if (entry.matches !== test.length) { entry.outcome = 'DISAGREEMENT'; continue; }
    entry.outcome = 'CANDIDATE';
    pack.rules.push(rule);
    golden.push({ input, expected: test[0].label, confirmations: test.length });
  }
  return { source, eligible: observations.length - skipped, skipped, pack, golden, canary,
    status: pack.rules.length ? 'REHEARSAL_ONLY' : 'NO_CANDIDATE' };
}

export async function runRehearsal(reader, { allEngines = false, ...opts } = {}) {
  const data = reader?.query && opts.snapshot === undefined && !opts.url
    ? (await reader.query(allEngines ? allEnginesSql : extractionSql))[0]
    : await loadRehearsalSnapshot({ ...reader, ...opts });
  const totals = {};
  for (const key of ['traces','system2','scrubbed','human','rewards','signals']) {
    if (!Number.isSafeInteger(data?.[key]) || data[key] < 0) throw Error('TIER4_TOTALS_INVALID');
    totals[key] = data[key];
  }
  // 선택지 일치는 유예 기간과 독립적으로 센다. 시간이 지나도 풀리지 않는 부족분을 구별한다.
  const stages = { uniquePairs: data.unique_pairs, cleanPairs: data.clean_pairs,
    scheduledPairs: data.scheduled_pairs, maturePairs: data.mature_pairs, supportedPairs: data.supported_pairs };
  const { uniquePairs, cleanPairs, scheduledPairs, maturePairs, supportedPairs } = stages;
  if (Object.values(stages).some(n => !Number.isSafeInteger(n) || n < 0) ||
      uniquePairs > totals.human || cleanPairs > uniquePairs || scheduledPairs > cleanPairs ||
      maturePairs > scheduledPairs || supportedPairs > cleanPairs) throw Error('TIER4_STAGES_INVALID');
  const result = rehearse(data.observations, 'TIER4');
  if (result.skipped || result.eligible > Math.min(maturePairs, supportedPairs) ||
      result.eligible < maturePairs + supportedPairs - cleanPairs) throw Error('TIER4_STAGES_INVALID');
  if (!allEngines) return { totals, stages, ...result };
  // 예약의 적격 판정만 재사용한다. 특징값, 선택지, 답과 발행용 규칙은 출력하지 않는다.
  const multi = rehearseMultiEngine(data.engine_observations);
  const inventory = inventoryByEngine(data.inventory === undefined ? [] : data.inventory, totals.traces);
  const engines = ENGINES.map(engine => {
    const groups = multi.canary.filter(g => g.engine === engine);
    return { engine, effectiveSamples: multi.verifiedByEngine[engine],
      missingSamples: Math.max(0, MIN_EFFECTIVE_SAMPLES - multi.verifiedByEngine[engine]),
      inventory: inventory.get(engine) ?? (data.inventory === undefined ? null : { total:0, unverified:0, unscheduled:0, waiting:0, mature:0, nextEligibleAt:null }),
      qualifyingRules: groups.filter(g => g.promotable).length,
      comparisons: groups.map(({ training, holdout, matches, outcome }) =>
        ({ training, holdout, matches, outcome: outcome === 'GRADUATED' ? 'QUALIFIED' : outcome })) };
  });
  const hasCandidate = result.pack.rules.length || multi.canary.some(g => g.promotable || g.outcome === 'CANDIDATE');
  return { totals, status: hasCandidate ? 'REHEARSAL_ONLY' : 'NO_CANDIDATE',
    taste: { stages, ...result }, multiEngine: { mode: 'REHEARSAL', published: false,
    eligible: multi.eligible, skipped: multi.skipped, engines } };
}

export function example() {
  return Array.from({ length: 12 }, (_, i) => ({ task: 'taste.goreusim.image', epoch: i + 1,
    choices: ['photo','illustration'], label: 'photo' }));
}

// 네 엔진의 공통 투영. 원문 객체나 개별 사건의 지문 대신 허용 칸과 시간 순위만 반환한다.
// 사람 수정이 있으면 그 행의 검증을 요구한다. 검증 전 수정이 붙은 AI 초안으로 되돌아가지 않는다.
const multiTasks = [...ALLOWED_TASK_SIGNATURES].filter(task => /^(?:taste|fluency|guard|motif)\.|^marketing\.post_perf\./.test(task));
const { sovereignInput, sovereignFamilies, sovereignEngines, sovereignFeatureKeys, sovereignChoiceTokens, sovereignFeatureTokens } = bridge;
export const { evaluateSovereignPack } = bridge;
export const INTERNAL_L2_RULE_PROVIDERS = Object.freeze(['internal-review-capture', 'internal-final-check']);
// 선판정에서 직접 확정한 업무만 허용한다. 같은 도구의 보조 모델과 후속 판정은 이 경로를 타지 않는다.
const l0TaskByProvider = Object.freeze({
  'internal-contest-l0': 'motif.contest_elig.verdict',
  'internal-collect-l0': 'motif.collect_judge.verdict',
  'internal-mail-l0': 'motif.mail_triage.verdict',
  'internal-coach-l0': 'fluency.coach_note.verdict',
});
const INTERNAL_SCOPED_L0_RULE_PROVIDERS = Object.freeze(Object.keys(l0TaskByProvider));
export const INTERNAL_L0_RULE_PROVIDERS = Object.freeze(['internal-publish-gate', 'internal-final-check', 'l0-locale-rule',
  'shift-deterministic-triage', 'motif-phase0-gate', 'origin-v3-kernel', 'internal-test-weakening-guard', 'internal-comprehension-gate',
  ...INTERNAL_SCOPED_L0_RULE_PROVIDERS]);
// 구형 포집 모듈에 추가 정답원이 없으면 게시 성과만 허용한다.
const { delayedRewardVerdict, outcomeSources = {} } = capture;
const outcomeTaskSet = new Set(Object.values(outcomeSources).map(s => s.taskSignature));
export const INTERNAL_DELAYED_REWARD_PROVIDERS = Object.freeze(['internal-post-perf', ...Object.keys(outcomeSources)]);
const internalProviderSql = literals(INTERNAL_L2_RULE_PROVIDERS);
const internalL0ProviderSql = literals(INTERNAL_L0_RULE_PROVIDERS.filter(p => !Object.hasOwn(l0TaskByProvider, p)));
const l0TaskSql = Object.entries(l0TaskByProvider).map(([provider, task]) =>
  `(t.model_provider_id = '${provider}' and t.task_signature = '${task}')`).join(' or ');
const internalRewardProviderSql = literals(INTERNAL_DELAYED_REWARD_PROVIDERS);
const ruleSql = `((t.execution_layer = 'L2_SYSTEM2_LLM' and t.model_provider_id in (${internalProviderSql}))
           or (t.execution_layer = 'L0_CODE' and (t.model_provider_id in (${internalL0ProviderSql}) or ${l0TaskSql})))`;
// 같은 L0라도 공급자가 맡은 업무의 확정 메뉴만 허용한다. 게시 성과만 점수에서 라벨을 다시 만든다.
const outcomeSql = Object.entries(outcomeSources).map(([provider, { taskSignature, candidateActions }]) =>
  `(t.model_provider_id = '${provider}' and t.task_signature = '${taskSignature}'
            and t.candidate_actions = '${JSON.stringify(candidateActions)}'::jsonb
            and t.chosen_action->>'verdict' in (${literals(candidateActions)}))`).join('\n          or ');
const rewardSql = `t.execution_layer = 'L0_CODE' and (
          (t.model_provider_id = 'internal-post-perf' and t.task_signature like 'marketing.post_perf.%')
          or ${outcomeSql || 'false'})`;
// 배열이 아닌 jsonb에 jsonb_array_length를 호출하지 않는다.
const legacyPostSql = `t.task_signature like 'marketing.post_perf.%' and r.trace_id is not null
      and case when jsonb_typeof(t.candidate_actions)='array' then jsonb_array_length(t.candidate_actions)=0 else true end`;
const mailRfcKeys = ['hasUnsubscribe', 'autoSubmitted', 'isBulk'];
const featureSql = sovereignFeatureKeys.map(k => mailRfcKeys.includes(k)
  ? `'${k}', case when t.task_signature = 'motif.mail_triage.verdict' then t.state_snapshot->'${k}' end`
  : `'${k}', t.state_snapshot->'${k}'`).join(',\n      ');
// 형식만 맞는 외부 식별자도 SQL 결과로 내보내지 않는다. 실행기와 같은 어휘로 제한한다.
const featureTokenSql = Object.entries(sovereignFeatureTokens)
  .map(([k, values]) => `when '${k}' then lower(v#>>'{}') in (${literals(values)})`).join('\n          ');
const choiceTokenSql = literals(sovereignChoiceTokens);
export const multiEngineExtractionSql = `with candidates as (
  select t.task_signature as task, t.trace_id,
    coalesce(h.created_at, case when t.model_provider_id in (${internalRewardProviderSql}) then r.observed_at end, t.created_at) as observed_at,
    case when h.trace_id is not null or t.execution_layer='L3_HUMAN' then 'human_verified'
         when t.sovereign_model_id is not null or t.model_provider_id='synk-sovereign' then 'self_prediction'
         when t.frontier_assimilation_id is null and r.trace_id is not null and ${rewardSql} then 'delayed_reward'
         when t.frontier_assimilation_id is null and ${ruleSql} then 'internal_rule'
         else 'external_model' end as source,
    jsonb_strip_nulls(jsonb_build_object(${featureSql})) as closed_features,
    case when t.model_provider_id = 'internal-review-capture'
          and jsonb_typeof(t.candidate_actions) = 'array' and jsonb_typeof(t.candidate_actions->0) = 'object'
         then true else false end as old_review,
    t.chosen_action->'잘림' as truncated_flag, h.trace_id is not null as has_human,
    case when ${legacyPostSql} then '["poor","fair","good"]'::jsonb
         when jsonb_typeof(t.candidate_actions)='array' then t.candidate_actions else '[]'::jsonb end as choices,
    case when h.trace_id is not null then h.human_final_payload
         when t.model_provider_id = 'internal-post-perf' and r.trace_id is not null
           then jsonb_build_object('verdict',
           case when r.penalty_score = 0 and r.reward_score >= 0.75 then 'good'
                when r.penalty_score = 0 and r.reward_score >= 0.4 then 'fair' else 'poor' end)
         when t.model_provider_id in (${literals(Object.keys(outcomeSources)) || 'null'})
           then jsonb_build_object('verdict', t.chosen_action->>'verdict')
         else t.chosen_action end as action
  from engine.synk_decision_traces t left join engine.synk_human_diffs h using (trace_id)
  left join (
    select trace_id, count(*) as reward_count,
      min(case when synk_user_id is null then 1 else 0 end) as reward_no_user,
      max(observed_at) as observed_at,
      min(coalesce(clean_reward_score, base_unhinted_score)) as reward_score,
      max(penalty_score) as penalty_score
    from engine.synk_delayed_rewards
    group by trace_id
  ) r using (trace_id)
  where t.actor_scope = 'SYSTEM_INTERNAL' and t.synk_user_id is null
    and t.privacy_scrub_status = 'SCRUBBED_VERIFIED'
    and t.training_eligible_after is not null and t.training_eligible_after <= now()
    and t.execution_layer in ('L0_CODE', 'L2_SYSTEM2_LLM', 'L3_HUMAN') and t.created_at <= now()
    and (r.trace_id is null or r.reward_no_user = 1)
    and (t.model_provider_id is null or t.model_provider_id not in (${literals(INTERNAL_SCOPED_L0_RULE_PROVIDERS)})
      or (t.execution_layer = 'L0_CODE' and (${l0TaskSql})))
    and (h.trace_id is not null or t.execution_layer = 'L3_HUMAN'
      or (t.sovereign_model_id is null and t.frontier_assimilation_id is null
        and (${ruleSql}
          or (${rewardSql} and r.trace_id is not null and r.reward_count = 1 and r.reward_no_user = 1
            and t.created_at <= r.observed_at and r.observed_at <= now()
            and r.reward_score >= 0 and r.reward_score <= 10 and r.penalty_score >= 0 and r.penalty_score <= 10))))
    and t.task_signature in (${literals(multiTasks)})
    and (t.task_signature <> 'motif.mail_triage.verdict' or not coalesce(
      ${mailRfcKeys.map(k => `jsonb_typeof(t.state_snapshot->'${k}') = 'null'`).join('\n      or ')}, false))
    and (h.trace_id is null or (
      h.synk_user_id is null and h.privacy_scrub_status = 'SCRUBBED_VERIFIED'
      and h.training_eligible_after is not null and h.training_eligible_after <= now()
      and h.verified_by_test is true and h.actor_role = 'FOUNDER_DIRECTOR'
      and jsonb_typeof(h.human_final_payload) = 'object'
      and t.created_at <= h.created_at and h.created_at <= now()
      and (select count(*) from engine.synk_human_diffs d where d.trace_id=t.trace_id)=1))
    and (t.task_signature not like 'taste.goreusim.%' or (h.trace_id is not null and
      case when jsonb_typeof(h.human_final_payload->'고름')='array'
        then jsonb_array_length(h.human_final_payload->'고름')=1 else false end))
), eligible as (
  select task, source, observed_at, trace_id,
    case when old_review and closed_features = '{}'::jsonb then jsonb_build_object(
           'category', 'quality', 'findingCount', case when jsonb_array_length(choices) > 999 then 999 else jsonb_array_length(choices) end,
           'truncated', coalesce(truncated_flag = 'true'::jsonb, false))
         else closed_features end as features,
    case when old_review then '["resolved","unresolved"]'::jsonb else choices end as choices,
    case when old_review and not has_human and not (action ? 'verdict') and jsonb_typeof(action->'verifiedByReview') = 'boolean'
         then jsonb_build_object('verdict', case when action->'verifiedByReview' = 'true'::jsonb
              then 'resolved' else 'unresolved' end) else action end as action,
    not exists (select 1 from jsonb_array_elements(choices) c(v)
      where case when old_review then jsonb_typeof(v)<>'object'
                 else jsonb_typeof(v)<>'string' or v#>>'{}' not in (${choiceTokenSql}) end) as valid_choices
  from candidates
), decisions as (
  select task, source, features, choices, observed_at, trace_id, valid_choices,
    case when action ?| array['고름','choice','verdict','route'] then 'choice'
         when action ? 'yes_no' then 'yes_no' when action ? 'score' then 'score' end as kind,
    coalesce(action->'고름'->0, action->'choice', action->'verdict', action->'route', action->'yes_no', action->'score') as label
  from eligible
), projected as (
  select task, source, features, choices, kind, label, trace_id, dense_rank() over(order by observed_at) as epoch
  from decisions
  where valid_choices and jsonb_array_length(choices) <= 10
    and not exists (select 1 from jsonb_each(features) f(k,v)
      where jsonb_typeof(v) not in ('boolean','number','string') or v#>>'{}' !~ '^[A-Za-z0-9_.:-]{1,64}$' or v#>>'{}' ~ '[0-9]{7}'
        or (k in (${literals(mailRfcKeys)}) and jsonb_typeof(v) <> 'boolean')
        or (jsonb_typeof(v)='string' and not case k ${featureTokenSql} else false end))
    and jsonb_typeof(label) in ('boolean','number','string') and label#>>'{}' ~ '^[A-Za-z0-9_.:-]{1,64}$'
    and (jsonb_typeof(label)<>'string' or label#>>'{}' in (${choiceTokenSql}))
    and label#>>'{}' !~ '[0-9]{7}'
) select coalesce(jsonb_agg(jsonb_build_object('task',task,'features',features,'choices',choices,
   'questionType',kind,'label',label,'epoch',epoch,'source',source) order by epoch, trace_id),'[]'::jsonb) as observations
  from projected`;

// 두 판정이 같은 시점의 원장을 보도록 하나의 읽기 전용 문장으로 묶는다.
// 같은 SELECT에서 지연 원인만 센다. 본문과 키는 꺼내지 않으며 예약의 후보 판정에는 관여하지 않는다.
const allEnginesSql = `with taste as (${extractionSql}), multi as (${multiEngineExtractionSql}),
  inventory as (
    select case when split_part(task_signature,'.',1)='marketing' then 'taste' else split_part(task_signature,'.',1) end as family, count(*) as total,
      count(*) filter(where privacy_scrub_status is distinct from 'SCRUBBED_VERIFIED') as unverified,
      count(*) filter(where privacy_scrub_status='SCRUBBED_VERIFIED' and training_eligible_after is null) as unscheduled,
      count(*) filter(where privacy_scrub_status='SCRUBBED_VERIFIED' and training_eligible_after > now()) as waiting,
      count(*) filter(where privacy_scrub_status='SCRUBBED_VERIFIED' and training_eligible_after <= now()) as mature,
      floor(extract(epoch from min(training_eligible_after) filter(where privacy_scrub_status='SCRUBBED_VERIFIED'
        and training_eligible_after > now())) * 1000)::bigint as next_ms
    from engine.synk_decision_traces where actor_scope='SYSTEM_INTERNAL' and synk_user_id is null
      and task_signature in (${literals(multiTasks)}) and execution_layer in ('L0_CODE','L2_SYSTEM2_LLM','L3_HUMAN') and created_at <= now()
    group by 1)
  select taste.*, multi.observations as engine_observations,
    coalesce((select jsonb_agg(to_jsonb(i)) from inventory i),'[]'::jsonb) as inventory
    from taste cross join multi`;

function inventoryByEngine(rows, traces) {
  if (!Array.isArray(rows)) throw Error('TIER4_INVENTORY_INVALID');
  let sum = 0;
  const totals = new Map();
  for (const row of rows) {
    const family = row?.family;
    if (typeof family !== 'string' || !Object.hasOwn(sovereignEngines, family)) throw Error('TIER4_INVENTORY_INVALID');
    const engine = sovereignEngines[family];
    const { total, unverified, unscheduled, waiting, mature, next_ms } = row;
    sum += total;
    if (totals.has(engine) || !ENGINES.includes(engine) ||
        [sum,total,unverified,unscheduled,waiting,mature].some(n => !Number.isSafeInteger(n) || n < 0) ||
        sum > traces || total !== unverified + unscheduled + waiting + mature ||
        (waiting ? !Number.isSafeInteger(next_ms) || next_ms <= 0 || next_ms > 8640000000000000 : next_ms !== null)) {
      throw Error('TIER4_INVENTORY_INVALID');
    }
    totals.set(engine, { total, unverified, unscheduled, waiting, mature, nextEligibleAt: waiting ? new Date(next_ms).toISOString() : null });
  }
  return totals;
}

function validLabel({ questionType, choices }, label) {
  if (questionType === 'choice') return choices.includes(label);
  if (questionType === 'yes_no') return typeof label === 'boolean';
  return Number.isInteger(label) && label >= 0 && label < choices.length;
}

const hasProvider = row => Object.hasOwn(row, 'provider') || Object.hasOwn(row, 'model_provider_id');

function inferredSource(row, task) {
  const provider = row.provider ?? row.model_provider_id;
  const layer = row.execution_layer ?? row.executionLayer ?? 'L2_SYSTEM2_LLM';
  if (row.has_human_diff === true || layer === 'L3_HUMAN') return 'human_verified';
  if (row.sovereign_model_id != null || provider === 'synk-sovereign') return 'self_prediction';
  if (row.frontier_assimilation_id != null) return 'external_model';
  if (hasProvider(row) || row.execution_layer !== undefined || row.executionLayer !== undefined) {
    if (layer === 'L0_CODE' && row.has_delayed_reward === true && INTERNAL_DELAYED_REWARD_PROVIDERS.includes(provider) &&
        (provider === 'internal-post-perf' ? task.startsWith('marketing.post_perf.') : outcomeSources[provider].taskSignature === task))
      return 'delayed_reward';
    if (layer === 'L2_SYSTEM2_LLM' && INTERNAL_L2_RULE_PROVIDERS.includes(provider)) return 'internal_rule';
    if (layer === 'L0_CODE' && INTERNAL_L0_RULE_PROVIDERS.includes(provider) &&
        (!Object.hasOwn(l0TaskByProvider, provider) || l0TaskByProvider[provider] === task)) return 'internal_rule';
    return 'external_model';
  }
  return task.startsWith('taste.goreusim.') ? 'human_verified' : task.startsWith('marketing.post_perf.') ? 'delayed_reward' : 'internal_rule';
}

function observationOf(row) {
  const task = row?.task ?? row?.task_signature;
  if (!multiTasks.includes(task)) return null;
  const epoch = row.epoch ?? Date.parse(row.observed_at ?? row.created_at);
  if (!Number.isSafeInteger(epoch) || epoch < 1) return null;
  // SQL 투영은 source만 보낸다. 원시 행은 공급자와 계층을 명시된 출처로 덮어쓸 수 없다.
  const inferred = inferredSource(row, task);
  if (row.provider != null && row.model_provider_id != null && row.provider !== row.model_provider_id) return null;
  if (row.execution_layer != null && row.executionLayer != null && row.execution_layer !== row.executionLayer) return null;
  const raw = hasProvider(row) || row.execution_layer !== undefined || row.executionLayer !== undefined || row.sovereign_model_id != null ||
    row.frontier_assimilation_id != null || row.has_human_diff === true;
  if (raw && (inferred === 'self_prediction' || inferred === 'external_model' || (row.source != null && row.source !== inferred))) return null;
  const source = row.source ?? inferred;
  if (row.reward_no_user === 0 || row.synk_user_id != null) return null;
  const human = row.has_human_diff === true ? row.human_final_payload : null;
  if (row.has_human_diff === true) {
    if (row.verified_by_test !== true || (row.actor_role !== undefined && row.actor_role !== 'FOUNDER_DIRECTOR') ||
        !human || typeof human !== 'object' || Array.isArray(human)) return null;
    if (task.startsWith('taste.goreusim.') && (!Array.isArray(human.고름) || human.고름.length !== 1)) return null;
  } else if (row.human_final_payload != null) return null;
  // 원시 보상에는 보정 전후 점수가 함께 올 수 있다. SQL 투영 뒤에는 이미 label만 남는다.
  const rewardScore = row.clean_reward_score ?? row.reward_score ?? row.base_unhinted_score;
  if (source === 'delayed_reward' && ((row.reward_count !== undefined && row.reward_count !== 1) ||
      [rewardScore, row.penalty_score].some(v => v !== undefined && (!Number.isFinite(v) || v < 0 || v > 10)))) return null;
  const chosen = row.chosen_action ?? row.chosenAction ?? {};
  let action = human ?? chosen;
  let choices = row.choices ?? row.candidate_actions ?? row.candidateActions ?? [];
  let state = row.features ?? row.state ?? row.state_snapshot ?? row.stateSnapshot ?? {};
  const provider = row.provider ?? row.model_provider_id;
  const outcome = source === 'delayed_reward' && Object.hasOwn(outcomeSources, provider) ? outcomeSources[provider] : null;
  if (outcome) {
    if (row.reward_count !== 1 || row.reward_no_user !== 1 || !Number.isFinite(rewardScore) || !Number.isFinite(row.penalty_score) ||
        !Array.isArray(choices) || choices.length !== outcome.candidateActions.length ||
        !outcome.candidateActions.every((v, i) => v === choices[i]) || !outcome.candidateActions.includes(chosen.verdict)) return null;
    action = { verdict: chosen.verdict };
  }
  // 파일로 받은 원시 행에도 SQL과 같은 좁은 구형 포집 조건을 적용한다.
  if ((row.provider ?? row.model_provider_id) === 'internal-review-capture' && Array.isArray(choices) &&
      choices.length && choices.every(v => v && typeof v === 'object' && !Array.isArray(v))) {
    if (!sovereignFeatureKeys.some(k => state[k] != null)) {
      state = { category: 'quality', findingCount: Math.min(999, choices.length),
        truncated: chosen.잘림 === true };
    }
    choices = ['resolved', 'unresolved'];
    if (!human && !Object.hasOwn(action, 'verdict') && typeof action.verifiedByReview === 'boolean')
      action = { verdict: action.verifiedByReview ? 'resolved' : 'unresolved' };
  }
  const postReward = task.startsWith('marketing.post_perf.') && rewardScore !== undefined;
  if (postReward && (!Array.isArray(choices) || !choices.length)) choices = ['poor', 'fair', 'good'];
  let label;
  if (!human && postReward) {
    label = delayedRewardVerdict(rewardScore, row.penalty_score ?? 0);
  } else {
    if (!human && !outcome) label = row.label ?? row.choice ?? row.verdict ?? row.yes_no ?? row.score;
    label ??= action.고름?.[0] ?? action.choice ?? action.verdict ?? action.route ?? action.yes_no ?? action.score;
    if (human && label == null) return null;
  }
  let type = outcome ? 'choice' : human ? undefined : row.questionType;
  type ??= (!human && row.yes_no !== undefined) || action.yes_no !== undefined || typeof label === 'boolean'
    ? 'yes_no' : typeof label === 'number' ? 'score' : 'choice';
  if (type === 'verdict') type = 'choice';
  if (type === 'yes_no' && (label === 'yes' || label === 'no')) label = label === 'yes';
  const key = sovereignInput(task, state, type, choices);
  if (!key || (row.engine !== undefined && row.engine !== key.engine)) return null;
  const verified = { scope: 'SYSTEM_INTERNAL', privacyScrubStatus: 'SCRUBBED_VERIFIED', source };
  const sample = { source, parent: row.parent ?? verified, child: row.child ?? verified, label: validLabel(key, label) ? label : null };
  return { key, epoch, sample };
}

export function wilsonLowerBound(successes, total, z = 1.96) {
  if (!Number.isSafeInteger(total) || total <= 0 || !Number.isSafeInteger(successes) || successes <= 0 ||
      successes > total || !Number.isFinite(z) || z < 0) return 0;
  const p = successes / total;
  const z2 = z * z;
  return (p + z2 / (2 * total) - z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / (1 + z2 / total);
}

const round4 = n => Math.round(n * 10000) / 10000;

function assessReward(entry, train, test) {
  const frequencies = new Map();
  for (const { label } of train) frequencies.set(label, (frequencies.get(label) ?? 0) + 1);
  const [top, second] = [...frequencies].sort((a, b) => b[1] - a[1]);
  const [label, kTrain] = top;
  const trainRate = kTrain / train.length;
  if (second?.[1] === kTrain || trainRate < 0.75) return { ...entry, outcome: 'CONFLICT' };
  const matches = test.filter(r => r.label === label).length;
  const holdoutRate = matches / test.length;
  const recentMatches = test.slice(-5).filter(r => r.label === label).length;
  Object.assign(entry, { matches, kTrain, recentMatches, trainRate: round4(trainRate),
    holdoutRate: round4(holdoutRate), errorRate: round4(1 - holdoutRate) });
  if (holdoutRate < 0.70 || recentMatches < 3) return { ...entry, outcome: 'DISAGREEMENT' };
  const rawConfidence = wilsonLowerBound(kTrain + matches, train.length + test.length);
  const confidence = round4(rawConfidence);
  if (rawConfidence < 0.70) return { ...entry, confidence, outcome: 'LOW_CONFIDENCE' };
  return { ...entry, outcome: 'CANDIDATE', label, confidence, ruleKind: 'probabilistic' };
}

function allowsProbabilisticRule(key) {
  if (key.engine === sovereignEngines.guard ||
      !(key.task.startsWith('marketing.post_perf.') || outcomeTaskSet.has(key.task))) return false;
  const locale = key.task === outcomeSources['internal-locale-publish']?.taskSignature;
  return Object.entries(JSON.parse(key.featureKey)).some(([k, v]) =>
    v != null && k !== 'horizon' && !(locale && k === 'category' && v === 'quality'));
}

function assessGroup(key, rows, counts, nowMs) {
  rows.sort((a, b) => a.epoch - b.epoch);
  const boundary = rows[Math.floor(rows.length * 0.8)].epoch;
  const training = rows.findIndex(r => r.epoch >= boundary);
  const holdout = rows.length - training;
  const entry = { ...key, training, holdout, matches: 0, outcome: 'INSUFFICIENT', promotable: false };
  // 추출팩의 약관 목록이 바뀌어도 리허설은 자체 정답원만 쓴다. 부모와 자식의 출처도 같아야 한다.
  const samples = rows.map(({ sample: { source, ...sample } }) =>
    SELF_SOURCES.includes(source) && sample.parent.source === source && sample.child.source === source ? sample : null);
  const batch = stageExtractionBatch({ engine: key.engine, nowMs, samples });
  counts[key.engine] += batch.included.length;
  if (training < 20 || holdout < 5) return entry;
  if (batch.excluded.length) return { ...entry, outcome: 'CONFLICT' };
  const train = batch.included.slice(0, training);
  const test = batch.included.slice(training);
  if (allowsProbabilisticRule(key) && rows.every(r => r.sample.source === 'delayed_reward')) {
    return assessReward(entry, train, test);
  }
  if (new Set(train.map(r => r.label)).size !== 1) {
    entry.outcome = 'CONFLICT';
    return entry;
  }
  const label = train[0].label;
  entry.matches = test.filter(r => r.label === label).length;
  entry.errorRate = (holdout - entry.matches) / holdout;
  if (entry.errorRate > GOLDEN_MAX_FN_RATE || test.slice(-5).some(r => r.label !== label)) {
    entry.outcome = 'DISAGREEMENT';
    return entry;
  }
  entry.outcome = 'CANDIDATE';
  entry.label = label;
  entry.ruleKind = 'deterministic';
  entry.confidence = Number((entry.matches / holdout).toFixed(4));
  return entry;
}

export function rehearseMultiEngine(rows, { verifiedByEngine, nowMs = Date.now() } = {}) {
  if (!Array.isArray(rows)) throw Error('TIER4_INVALID_INPUT');
  const groups = new Map();
  const counts = Object.fromEntries(ENGINES.map(engine => [engine, 0]));
  let skipped = 0;
  for (const row of rows) {
    const observation = observationOf(row);
    if (!observation) { skipped++; continue; }
    const { key, epoch, sample } = observation;
    const id = JSON.stringify(key);
    if (!groups.has(id)) groups.set(id, { key, rows: [] });
    groups.get(id).rows.push({ epoch, sample });
  }
  const canary = [...groups.keys()].sort().map(id => {
    const { key, rows } = groups.get(id);
    return assessGroup(key, rows, counts, nowMs);
  });
  if (verifiedByEngine !== undefined) {
    for (const engine of ENGINES) {
      const n = verifiedByEngine?.[engine] ?? 0;
      if (!Number.isSafeInteger(n) || n < 0) throw Error('INVALID_LEDGER_COUNT');
      counts[engine] = n;
    }
  }
  for (const entry of canary) {
    if (entry.outcome !== 'CANDIDATE' || counts[entry.engine] < MIN_EFFECTIVE_SAMPLES) continue;
    entry.outcome = 'GRADUATED';
    entry.promotable = true;
  }
  const graduatedRules = canary.filter(r => r.promotable);
  const activeEngines = ENGINES.filter(engine => graduatedRules.some(r => r.engine === engine));
  return { verifiedByEngine: counts, eligible: rows.length - skipped, skipped, canary, graduatedRules, activeEngines };
}

// RPC와 직접 주입 모두 SQL과 같은 두 관측 목록을 쓴다. 빠진 다중 엔진 결과를 빈 판으로 발행하지 않는다.
export async function loadRehearsalSnapshot(options) {
  const snapshot = options.snapshot !== undefined ? options.snapshot : await callTier4ReadRpc({
    ...options, rpc: 'system_read_sovereign_rehearsal_snapshot', args: {},
  });
  if (!Array.isArray(snapshot?.engine_observations)) throw Error('TIER4_INVALID_INPUT');
  return snapshot;
}

export async function runMultiEngineRehearsal(reader, opts = {}) {
  if (opts.snapshot !== undefined || opts.url || !reader?.query) {
    const data = await loadRehearsalSnapshot({ ...reader, ...opts });
    return rehearseMultiEngine(data.engine_observations, { nowMs: opts.nowMs ?? reader?.nowMs });
  }
  const result = await reader.query(multiEngineExtractionSql);
  if (!Array.isArray(result) || result.length !== 1 || !Array.isArray(result[0]?.observations)) throw Error('TIER4_INVALID_INPUT');
  return rehearseMultiEngine(result[0].observations, opts);
}

// 리포트가 외부에서 바뀐 경우에도 허용한 필드와 값만 새 객체에 담는다.
export function publishableRules({ graduatedRules, verifiedByEngine }) {
  const rules = [];
  for (const r of graduatedRules) {
    if (r.outcome !== 'GRADUATED' || r.promotable !== true || !multiTasks.includes(r.task)) continue;
    const key = sovereignInput(r.task, JSON.parse(r.featureKey), r.questionType, r.choices);
    if (!key || key.featureKey !== r.featureKey || key.engine !== r.engine || !validLabel(key, r.label) ||
        !Number.isSafeInteger(verifiedByEngine[key.engine]) || verifiedByEngine[key.engine] < MIN_EFFECTIVE_SAMPLES ||
        !Number.isSafeInteger(r.training) || r.training < 20 || !Number.isSafeInteger(r.holdout) || r.holdout < 5 ||
        !Number.isSafeInteger(r.matches) || r.matches < 0 || r.matches > r.holdout) {
      throw Error('INVALID_GRADUATED_RULE');
    }
    const ruleKind = r.ruleKind === undefined ? 'deterministic' : r.ruleKind;
    if (ruleKind === 'probabilistic') {
      if (!allowsProbabilisticRule(key) || !Number.isFinite(r.confidence) || r.confidence < 0.70 || r.confidence > 1 ||
          !Number.isSafeInteger(r.kTrain) || r.kTrain > r.training || r.kTrain / r.training < 0.75 ||
          r.matches / r.holdout < 0.70 || !Number.isSafeInteger(r.recentMatches) || r.recentMatches < 3 || r.recentMatches > 5) {
        throw Error('INVALID_GRADUATED_RULE');
      }
      const rawConfidence = wilsonLowerBound(r.kTrain + r.matches, r.training + r.holdout);
      if (rawConfidence < 0.70 || r.confidence !== round4(rawConfidence)) throw Error('INVALID_GRADUATED_RULE');
    } else if (ruleKind !== 'deterministic' || (r.holdout - r.matches) / r.holdout > GOLDEN_MAX_FN_RATE) {
      throw Error('INVALID_GRADUATED_RULE');
    }
    rules.push({ ...key, label: r.label, training: r.training, holdout: r.holdout,
      ruleKind, confidence: ruleKind === 'probabilistic' ? r.confidence : Number((r.matches / r.holdout).toFixed(4)),
      outcome: 'GRADUATED', promotable: true });
  }
  return rules;
}

// 정책 파일이 먼저 교체되어도 이전 매니페스트와 해시가 다르면 브리지가 즉시 물러난다.
export function publishSovereignArtifacts(multiResult, opts = {}) {
  const { nowMs = Date.now(), homeDir = os.homedir(), env = process.env } = opts;
  const testing = process.env.NODE_TEST_CONTEXT || env.NODE_TEST_CONTEXT;
  if (testing && (!opts.manifestPath || !opts.packPath)) return { published: false, skipped: true };
  const dir = path.join(homeDir, 'SYNK_보안');
  const manifestPath = path.resolve(opts.manifestPath ?? env.SYNK_SOVEREIGN_MANIFEST_PATH ?? path.join(dir, '고유엔진_매니페스트.json'));
  const packPath = path.resolve(opts.packPath ?? env.SYNK_SOVEREIGN_PACK_PATH ?? path.join(dir, '고유엔진_정책팩.json'));
  if (path.relative(packPath, manifestPath) === '') throw Error('SOVEREIGN_PATH_COLLISION');
  for (const file of [packPath, manifestPath]) {
    if (testing) {
      const rel = path.relative(path.join(os.homedir(), 'SYNK_보안'), file);
      if (!rel || (!path.isAbsolute(rel) && !rel.startsWith('..' + path.sep))) throw Error('SOVEREIGN_TEST_HOME');
    }
    assertNoSymlinkChain(path.parse(file).root, file);
  }
  const rules = publishableRules(multiResult);
  const pack = { schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE', promotable: true,
    featureSchemaVersion: bridge.FINAL_CHECK_FEATURE_SCHEMA_VERSION,
    generatedAt: new Date(nowMs).toISOString(), rules };
  const bytes = Buffer.from(JSON.stringify(pack));
  const artifact_sha256 = sha256Hex(bytes);
  const models = Object.entries(sovereignEngines).filter(([, engine]) => rules.some(r => r.engine === engine))
    .map(([prefix, engine]) => ({
      model_id: engine.toLowerCase() + '-pack-v1', engine_family: sovereignFamilies[prefix], role: engine, task_role: prefix,
      artifact_sha256, missing_training_batch: false, effective_retrain_due_at: new Date(nowMs + 8 * 86400_000).toISOString(),
    }));
  const manifest = { schema: 'synk-sovereign-manifest/v1', syncedAt: nowMs, models };
  const server = opts.serverArtifacts && process.platform !== 'win32';
  for (const outputDir of new Set([path.dirname(packPath), path.dirname(manifestPath)])) {
    fs.mkdirSync(outputDir, { recursive: true, mode: server ? 0o755 : 0o700 });
    if (server) fs.chmodSync(outputDir, 0o755);
  }
  function writeOptions(file) {
    const options = { mode: 0o600, rootDir: path.parse(file).root };
    if (!server) return options;
    // 서비스 UMask 아래에서도 다른 서비스 계정이 읽도록 교체 직전에 완성된 임시 파일만 연다.
    const tempName = '.' + randomUUID() + '.tmp';
    return { ...options, tempName, commit(rename) {
      fs.chmodSync(path.join(path.dirname(file), tempName), 0o644);
      rename();
    } };
  }
  writeFileAtomicSync(packPath, bytes, writeOptions(packPath));
  writeJsonAtomicSync(manifestPath, manifest, writeOptions(manifestPath));
  return { published: true, pack, manifest };
}

if (typeof import.meta.main !== 'boolean') throw Error('TIER4_NODE_RUNTIME_UNSUPPORTED');
if (import.meta.main) {
  // 관리 API는 PC에서 이 도구를 직접 실행할 때만 불러온다.
  const { tier4Reader, failRead } = await import('./lib/tier4-read.mjs');
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 1 || !['--예제','--전체'].includes(args[0]))) throw Error('TIER4_BAD_ARGS');
    const report = args[0] === '--예제' ? rehearse(example(), 'EXAMPLE')
      : await runRehearsal(tier4Reader(), { allEngines: args[0] === '--전체' });
    console.log(JSON.stringify(report, null, 2));
  } catch (e) { failRead(e); }
}
