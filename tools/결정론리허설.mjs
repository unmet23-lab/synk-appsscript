#!/usr/bin/env node
// 운영 원장에는 SELECT 한 번만 보낸다. 표준 출력은 비개인 규칙 후보와 검증 결과뿐이다.
// node tools/결정론리허설.mjs [--예제]
import { ALLOWED_TASK_SIGNATURES } from './고유엔진주간증류.mjs';
import { stageExtractionBatch } from './고유엔진증류팩.mjs';
import { tier4Reader, failRead } from './lib/tier4-read.mjs';

const ENGINE = 'SYNK-Taste-1';
const tasks = [...ALLOWED_TASK_SIGNATURES].filter(s => /^taste\.goreusim\.[a-z]+$/.test(s));
// 후보 순서, 인명, 편 이름, 원문, 모델의 답을 학습하지 않는다. 의미가 정해진 선택지만 비교한다.
const menus = [['dialogue', 'narration', 'silent'], ['illustration', 'photo'], ['caption', 'headline']];
const options = menus.flat();
const literals = values => values.map(x => "'" + x.replaceAll("'", "''") + "'").join(',');
const LIMIT = 5000;
export const extractionSql = `with eligible as (
  select t.trace_id, t.task_signature as task, h.created_at, case when jsonb_typeof(t.candidate_actions)='array' then t.candidate_actions else '[]'::jsonb end as choices,
         h.human_final_payload->'고름'->>0 as label,
         (select count(*) from engine.synk_human_diffs all_diffs where all_diffs.trace_id=t.trace_id) as copies
  from engine.synk_decision_traces t join engine.synk_human_diffs h using(trace_id)
  where t.execution_layer in ('L2_SYSTEM2_LLM', 'L3_HUMAN') and t.actor_scope='SYSTEM_INTERNAL'
    and t.synk_user_id is null and h.synk_user_id is null
    and t.task_signature in (${literals(tasks)})
    and t.privacy_scrub_status='SCRUBBED_VERIFIED' and h.privacy_scrub_status='SCRUBBED_VERIFIED'
    and t.training_eligible_after is not null and t.training_eligible_after <= now()
    and h.training_eligible_after is not null and h.training_eligible_after <= now()
    and h.verified_by_test is true and h.actor_role='FOUNDER_DIRECTOR'
    and t.created_at <= h.created_at and h.created_at <= now()
    and case when jsonb_typeof(h.human_final_payload->'고름')='array'
      then jsonb_array_length(h.human_final_payload->'고름')=1 else false end
), projected as (
  select task, label, (select jsonb_agg(v order by v) from jsonb_array_elements_text(choices) as c(v)) as menu,
         dense_rank() over(order by created_at) as epoch, trace_id
    from eligible where copies=1 and label in (${literals(options)})
    and choices <@ '[${options.map(x => JSON.stringify(x)).join(',')}]'::jsonb
    and jsonb_array_length(choices) between 2 and 3
    order by created_at,trace_id limit ${LIMIT + 1}
), totals as (
  select count(*) as traces,
    count(*) filter(where execution_layer='L2_SYSTEM2_LLM') as system2,
    count(*) filter(where privacy_scrub_status='SCRUBBED_VERIFIED') as scrubbed,
    (select count(*) from engine.synk_human_diffs) as human,
    (select count(*) from engine.synk_delayed_rewards) as rewards,
    (select count(*) from engine.synk_micro_signals) as signals
  from engine.synk_decision_traces
) select totals.*,coalesce((select jsonb_agg(jsonb_build_object('task',task,'label',label,'choices',menu,'epoch',epoch)
       order by epoch,trace_id) from projected),'[]'::jsonb) as observations from totals`;

function menuOf(choices) {
  if (!Array.isArray(choices) || !choices.every(c => options.includes(c))) return null;
  return menus.find(m => m.length === choices.length && m.every(c => choices.includes(c))) ?? null;
}

// 판단모델.js의 inProcessRunner 계약으로 같은 정책 팩을 재생한다. 일치하지 않으면 상위 판정으로 남긴다.
export function replay(pack, { state, questions }) {
  const q = questions?.decision;
  if (pack?.slot !== 'synk-sovereign' || pack.engine !== ENGINE || pack.mode !== 'REHEARSAL' ||
      q?.type !== 'choice' || Object.keys(questions).length !== 1 || !tasks.includes(state?.task)) return null;
  const menu = menuOf(Object.keys(q.criteria ?? {}));
  if (!menu) return null;
  const matches = pack.rules.filter(r => r.task === state.task && menuOf(r.choices) === menu);
  if (matches.length !== 1 || !menu.includes(matches[0].choice)) return null;
  return { answers: { decision: { type: 'choice', choice: matches[0].choice } } };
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
  const pack = { schema: 'synk-refinery-choice/v1', slot: 'synk-sovereign', engine: ENGINE,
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

export async function runRehearsal(reader) {
  const [data] = await reader.query(extractionSql);
  const totals = {};
  for (const key of ['traces','system2','scrubbed','human','rewards','signals']) {
    if (!Number.isSafeInteger(data?.[key]) || data[key] < 0) throw Error('TIER4_TOTALS_INVALID');
    totals[key] = data[key];
  }
  return { totals, ...rehearse(data.observations, 'TIER4') };
}

export function example() {
  return Array.from({ length: 12 }, (_, i) => ({ task: 'taste.goreusim.image', epoch: i + 1,
    choices: ['photo','illustration'], label: 'photo' }));
}

if (typeof import.meta.main !== 'boolean') throw Error('TIER4_NODE_RUNTIME_UNSUPPORTED');
if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 1 || args[0] !== '--예제')) throw Error('TIER4_BAD_ARGS');
    console.log(JSON.stringify(args.length ? rehearse(example(), 'EXAMPLE') : await runRehearsal(tier4Reader()), null, 2));
  } catch (e) { failRead(e); }
}
