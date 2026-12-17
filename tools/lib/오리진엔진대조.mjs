import { 추천대상 } from './세션별추천.mjs';
// 사내에서 끝난 업무만 대조한다. 미성숙 자료를 학습하거나 모델의 답을 정답으로 넣지 않는다.
import 연결 from './판단모델연결.js';

const 표 = {
  taste: {
    업무:'marketing.post_perf.ad_watch_72h', 이름:'게시 72시간 성과',
    특징:['horizon','platform','category'], 메뉴:[['poor','fair','good']],
    점검:['반응이 낮은 게시물과 같은 채널의 우수 게시물을 짝지어 첫 장면을 비교한다.',
      '같은 형식의 다음 게시물도 72시간 뒤에 반응이 유지되는지 확인한다.'],
    단서:'중점은 72시간 뒤 낮은 반응을 보인 게시물이다. 같은 조건에서 성과가 갈리면 형식 외 차이가 원인일 수 있다.',
  },
  fluency: {
    업무:'fluency.locale_prefilter.verdict', 이름:'현지어 검수',
    특징:['lang','totalLines','l0FailedCount'], 메뉴:[['all_pass','needs_review','mixed_verdict'],['all_confident','mixed_route','all_system2']],
    점검:['재검토가 필요했던 번역의 수치와 부정 표현이 원문과 같은지 먼저 대조한다.',
      '자동 검사에서 통과한 문장도 표본을 뽑아 원어민 관점에서 뜻을 확인한다.'],
    단서:'중점은 일부 또는 전체가 재검토 대상인 번역 묶음이다. 검토 요청 자체는 번역 오류 확정이 아니다.',
  },
  motif: {
    업무:'motif.origin_autonomy.cycle', 이름:'오리진 자율 기획',
    특징:['totalDecisions','droppedCount'], 메뉴:[['admit_autonomous','require_owner_approval','idle_no_proposal']],
    점검:['발의가 없던 회차의 수집 자료 도착 시각과 후보 제외 조건을 확인한다.',
      '발의된 작업의 승인 필요 여부와 실제 처리 상태를 업무판에서 대조한다.'],
    단서:'중점은 발의가 없는 자율 기획 회차다. 입력이 없었는지, 승인이나 제외 조건이 작동했는지 구분해야 한다.',
  },
  guard: {
    업무:'guard.test_weakening.verdict', 이름:'회귀 시험 검수',
    특징:['findingCount','truncated'], 메뉴:[['clean','weakened']],
    점검:['약해졌거나 잘린 시험에서 이전 오류를 다시 넣었을 때 실패하는지 확인한다.',
      '수정한 기능의 경계값 하나를 골라 기존 시험이 여전히 잡아내는지 확인한다.'],
    단서:'중점은 시험이 약해졌을 가능성이 있거나 긴 변경으로 검사가 잘린 경우다. 시험을 생략할 수 없다.',
  },
};
const 유형 = Object.keys(표);
const 수 = n => Number.isSafeInteger(n) && n >= 0;
const 중점 = new Set(['poor','mixed_verdict','needs_review','all_system2','mixed_route','idle_no_proposal','weakened']);
const 허용결과 = [...new Set(Object.values(표).flatMap(x => x.메뉴.flat()))];
const 나열 = list => list.map(k => "'"+k+"'").join(',');
const 범주 = 연결.sovereignFeatureTokens;

// SQL 결과에서부터 문자열을 공용 분류표로 제한한다. 키, 자유 입력, 고객 정보, 원문과 미검증 행은 읽지 않는다.
const 특징절 = Object.entries(표).map(([id,t]) => {
  const fields=t.특징.map(k=>{
    const value="s->'"+k+"'";
    const condition=범주[k] ? "lower(s->>'"+k+"') in ("+나열(범주[k])+")"
      : k==='truncated' ? "jsonb_typeof("+value+")='boolean'"
      : "jsonb_typeof("+value+")='number' and s->>'"+k+"' ~ '^[0-9]{1,6}$'";
    return "'"+k+"',case when "+condition+" then "+value+" end";
  });
  return "when '"+id+"' then jsonb_strip_nulls(jsonb_build_object("+fields.join(',')+"))";
}).join('\n');
const 업무절 = Object.entries(표).map(([k,t])=>"when '"+t.업무+"' then '"+k+"'").join('\n');
const 메뉴절 = Object.entries(표).flatMap(([k,t])=>t.메뉴.map((a,i)=>{
  const menu="'"+JSON.stringify(a)+"'::jsonb";
  return "when family='"+k+"' and (("+menu+" @> menu and menu @> "+menu+" and jsonb_array_length(menu)="+a.length+")"+
    (k==='taste'?" or menu='[]'::jsonb":"")+") then "+i;
})).join('\n');
export const 대조SQL = `with base as (
  select case task_signature ${업무절} end family, state_snapshot s,
    case when jsonb_typeof(candidate_actions)='array' then candidate_actions end menu,
    case when task_signature='marketing.post_perf.ad_watch_72h' then (
      select case when count(*)=1 and count(r.synk_user_id)=0 and min(r.observed_at)>=t.created_at and max(r.observed_at)<=now()
        and min(coalesce(r.clean_reward_score,r.base_unhinted_score)) between 0 and 10 and min(r.penalty_score) between 0 and 10
        then case when min(r.penalty_score)=0 and min(coalesce(r.clean_reward_score,r.base_unhinted_score))>=0.75 then 'good'
          when min(r.penalty_score)=0 and min(coalesce(r.clean_reward_score,r.base_unhinted_score))>=0.4 then 'fair' else 'poor' end end
      from engine.synk_delayed_rewards r where r.trace_id=t.trace_id)
    else coalesce(chosen_action->>'route',chosen_action->>'verdict') end outcome
  from engine.synk_decision_traces t
  where actor_scope='SYSTEM_INTERNAL' and synk_user_id is null and privacy_scrub_status='SCRUBBED_VERIFIED'
    and execution_layer in ('L0_CODE','L2_SYSTEM2_LLM') and sovereign_model_id is null
    and model_provider_id <> 'synk-sovereign' and frontier_assimilation_id is null
    and task_signature in (${나열(Object.values(표).map(x=>x.업무))})
    and created_at > now()-interval '7 days' and created_at <= now()
), grouped as (
  select family, case family ${특징절} end features, case ${메뉴절} end variant, outcome, count(*) n
  from base where outcome in (${나열(허용결과)}) group by 1,2,3,4
), limited as (
  select *, row_number() over(partition by family order by n desc, features, variant, outcome) rn,
    sum(n) over(partition by family)::int total from grouped
) select family, features, variant, outcome, n::int, total from limited where rn<=128 order by family, rn`;

function 분류(row,t) {
  const {features,variant,outcome}=row;
  if (!수(variant) || !t.메뉴[variant]?.includes(outcome) || !features || typeof features!=='object') return null;
  const keys=Object.keys(features);
  if (keys.some(k=>!t.특징.includes(k)) || !t.특징.every(k=>k in features || ['platform','category'].includes(k))) return null;
  const key=연결.sovereignInput(t.업무,features,'choice',t.메뉴[variant]);
  if (!key) return null;
  return { stamp:JSON.stringify(key), input:{
    provider:'synk-sovereign', dataClass:연결.SENSITIVE, allowPaid:false,
    state:{ task:t.업무,...features }, questions:{ decision:{instructions:'같은 업무와 조건에 검증된 자체 규칙을 대조한다.',criteria:t.메뉴[variant]} },
  }};
}

// 같은 구간은 한 번만 질의한다. 기발행 규칙으로 최근 이력을 다시 본 수치이며 정답률이나 새 실사용 수가 아니다.
export async function 자체대조(rows, local=연결.tryDecideChoice) {
  if (!Array.isArray(rows) || rows.length>512) throw Error('INVALID_GROUPS');
  const results=[];
  for (const k of 유형) {
    const t=표[k], groups=rows.filter(r=>r?.family===k);
    const r={종류:k, 업무:t.이름, 집계:groups[0]?.total??0, 대조대상:0, 중점확인:0, 자체조회:0, 적용가능:0, 다른판정:0, 재현조건:[]};
    const cache=new Map(), seen=new Map();
    for (const row of groups) {
      if (!수(row.n) || !row.n || !수(row.total) || row.total!==r.집계) throw Error('INVALID_COUNT');
      const pair=분류(row,t);
      if (!pair) continue;
      r.대조대상+=row.n;
      if (중점.has(row.outcome) || row.features.truncated) r.중점확인+=row.n;
      if (!seen.has(pair.stamp)) seen.set(pair.stamp,new Set());
      seen.get(pair.stamp).add(row.outcome);
      if (!cache.has(pair.stamp)) {
        const answer=await local(pair.input);
        const a=answer?.answers?.decision;
        const valid=answer?.ok===true && answer.provider==='synk-sovereign' &&
          t.메뉴[row.variant].includes(a?.choice) && Number.isFinite(a.confidence) && a.confidence>=0.70 && a.confidence<=1;
        cache.set(pair.stamp,valid?a.choice:null);
        r.자체조회++;
      }
      const choice=cache.get(pair.stamp);
      if (choice) {
        r.적용가능+=row.n;
        if (choice!==row.outcome) {
          r.다른판정+=row.n;
          // 첫 세 구간만 운영 PC에 저장한다. 실제 원문, 식별자와 개별 수치 대신 검증된 구간 키만 쓴다.
          if (r.재현조건.length<3) r.재현조건.push({
            구간:JSON.parse(JSON.parse(pair.stamp).featureKey),자체:choice,기존:row.outcome,건수:row.n,
          });
        }
      }
    }
    if (r.대조대상>r.집계) throw Error('INVALID_TOTAL');
    results.push({...r, 결과갈림:[...seen.values()].filter(x=>x.size>1).length, 제외:r.집계-r.대조대상});
  }
  return results;
}

// 추천에는 공개 분류와 구간만 쓴다. 정확한 건수, 작업 키, 원문과 판단 기준 자체는 전송하지 않는다.
function 비중(n,total) {
  return !n ? '없음' : n===total ? '전부' : n*2<total ? '절반 미만' : '절반 이상';
}
const 대조우선='기존 판정과 자체 규칙이 달랐던 조건을 먼저 재현하고 독립 검수로 원인을 확인한다.';
const 분리={
  taste:'반응이 달랐던 게시물을 주제와 노출 경로별로 나눠 차이가 계속되는지 확인한다.',
  fluency:'같은 언어와 비슷한 분량에서 검수 결과가 갈린 문장을 짝지어 대조한다.',
  motif:'입력 규모가 비슷한데 처리 경로가 달랐던 두 회차의 승인 사유를 대조한다.',
  guard:'지적 건수가 비슷해도 판정이 달랐던 시험 변경을 원래 요구 사항과 대조한다.',
};
const 후보 = r => {
  const [확인,일반]=표[r.종류].점검;
  return { ...(r.중점확인 && {focus:확인}), sample:일반, ...(r.결과갈림 && {split:분리[r.종류]}),
    hold:'근거가 부족해 추가 점검 순서를 정하지 않는다.' };
};

function 형식단서(v) {
  const 충분=v.구간.filter(x=>x.게시물>=5);
  const 갈림=충분.some(x=>x.저반응*2>=x.게시물) && 충분.some(x=>x.저반응*2<x.게시물);
  return '플랫폼과 게시 형식을 함께 구분해 보니 '+(충분.length<2?'비교 표본이 부족하다.':
    갈림?'저반응 비율이 절반 이상인 형식과 미만인 형식이 함께 있다. 같은 형식 안에서 비교한다.':
    '비교 가능한 여러 형식이 있다. 형식별로 저반응 사례와 보통 이상을 대조한다.');
}

export function 점검문항(rows) {
  return Object.fromEntries(rows.filter(r=>r.대조대상>0 && !r.다른판정).map(r=>{
    const t=표[r.종류];
    return [r.종류,{instructions:[
      t.이름+' 업무에서 재작업 원인을 가장 잘 가릴 수 있는 첫 점검을 고른다.',t.단서,
      ...(r.종류==='taste' && r.게시학습?.상태==='성공' && !r.게시학습.대조차이 ? [형식단서(r.게시학습)] : []),
      '사례 규모는 '+(r.대조대상<5?'소수':r.대조대상<25?'중간':'다수')+'다.',
      '중점 사례 비중은 '+비중(r.중점확인,r.대조대상)+', 유사한 조건에서 결과가 갈린 구간 비중은 '+비중(r.결과갈림,r.자체조회)+'이다.',
      '자체 규칙과 대조 가능한 사례는 '+비중(r.적용가능,r.대조대상)+'이다. 표본만으로 성과나 오류를 확정하지 않는다.',
    ].join(' '),criteria:후보(r)}];
  }));
}

export function 판단중지(env) {
  return env.SYNK_AGENT_LOOP_V1==='off' || env.SYNK_DECISION_MODEL==='off' || env.SYNK_ORIGIN_DECISION==='off' ||
    (env.SYNK_ENABLE_GEMINI_DECISION!=null && env.SYNK_ENABLE_GEMINI_DECISION!=='1') ||
    Boolean(env.SYNK_DECISION_PROVIDER && env.SYNK_DECISION_PROVIDER!=='gemini-decision');
}

export async function 후속선택(questions) {
  if (process.env.NODE_TEST_CONTEXT || process.env.CI || 판단중지(process.env)) return {ok:false,reason:'OFFLINE'};
  return 연결.tryDecideChoice({
    provider:'gemini-decision',dataClass:연결.PUBLIC,allowPaid:false,questions,
    state:'각 문항은 서로 독립된 업무 점검이다. 관찰한 증거로 확인 가능한 다음 행동을 하나 고른다.',
  });
}

export function 후속정리(rows,answer) {
  return rows.map(r=>{
    if (!r.대조대상) return {...r,판단:'자료 없음'};
    if (r.다른판정) return {...r,판단:'자체 대조',우선점검:대조우선};
    const a=answer?.answers?.[r.종류];
    const options=후보(r);
    if (!answer?.ok || answer.model!=='gemini-decision-2' || a?.type!=='choice' || !Object.hasOwn(options,a.choice) ||
        !Number.isFinite(a.confidence) || a.confidence<0 || a.confidence>1) return {...r,판단:'기존 기준 유지'};
    const ok=a.choice!=='hold' && a.confidence>=0.70;
    return {...r,판단:ok?'추천':'보류',신뢰도:a.confidence,...(ok && {우선점검:options[a.choice]})};
  });
}

// 제목과 사용자에게 달라지는 일을 먼저 본다. 부수적인 지시문과 절차 문구를 업무 목적으로 간주하지 않는다.
function 업무목적(장) {
  function 본문(이름) {
    const 절=장.절.get(이름);
    return 절 ? 장.줄들.slice(절.시작,절.끝).map(x=>x.글).join(' ').trim() : '';
  }
  const 목표=본문('한 문장') || (장.제목.length<=10 ? 본문('만들 것').split(/[.。]/)[0] : '');
  const 문장=(장.제목+', '+목표).replace(/`[^`]*`|https?:\/\/\S+|관문[·_ ]자동화/g,' ').replace(/\s+/g,' ');
  const 분류=new Map();
  if (/게시물|동영상|홍보 영상|릴스|쇼츠|숏폼|SNS|채널별|게시 (?:성과|주제|확인)|조회 가운데값/i.test(문장)
      && !/(?:게시물|영상) (?:삭제|백업|권한)/.test(문장)) 분류.set('taste','게시 콘텐츠와 시청 반응');
  if (/현지어|번역|외국어|다국어|몽골어|영어판|나라별 (?:글|번역|자막)|[0-9]+개 언어/.test(문장))
    분류.set('fluency','현지어 문구나 번역');
  if (문장.split(/[,，.。]/).some(절=>/오리진.{0,16}(?:자율 기획|자동 발의|기획 후보|자율 발의)|자율 기획.{0,14}(?:발의|승인|후보)|자동 발의.{0,14}(?:후보|승인|오리진)/.test(절)
      && !/(?:자율 기획|자동 발의)(?:은|는|을|를)?\s*(?:제외|다루지|건드리지)/.test(절)))
    분류.set('motif','오리진의 기획 후보 선택과 발의');
  if (/회귀|시험 코드|테스트 (?:누락|삭제|약화)|(?:다시|기존|이전|수정한).{0,18}(?:덮|깨|오류|실패|되돌|중단|누락)|(?:동기화|복구|덮어|중복).{0,45}(?:막|않|방지|보존|유지|되돌)|(?:누락|오류|손실|유실|중복|장애).{0,10}(?:재발|복구|막|방지)/.test(문장))
    분류.set('guard','기존 동작 보존과 회귀 방지');
  return 분류;
}

export function 관련점검(장,오늘) {
  if (!장 || !Array.isArray(오늘?.목록) || !추천대상(장)) return [];
  const 분류=업무목적(장);
  return 오늘.목록.filter(r=>r.우선점검 && 분류.has(r.종류)).map(({종류,업무,판단,우선점검,재현조건})=>
    ({종류,업무,판단,우선점검,재현조건,근거:분류.get(종류)}));
}
