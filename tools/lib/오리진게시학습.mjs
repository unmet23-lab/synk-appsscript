// 사내 원장의 게시 이력과 공개 게시 장부를 대조한다. 원본과 판정은 고치지 않는다.
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import 장부 from '../서버자동화/lib/게시장부.cjs';
import { rehearseMultiEngine } from '../결정론리허설.mjs';

const 종류 = ['youtube-shorts','youtube-video','instagram-reels','instagram-post','facebook-reels',
  'tiktok-video','rutube-video','telegram-post','threads-post','vk-clip','naver-blog-post','xiaohongshu-note'];
const 형식 = new Set(종류);
const 점수 = ['poor','fair','good'];
const task = 'marketing.post_perf.ad_watch_72h';
const 지문 = s => createHash('sha256').update(s,'utf8').digest('hex');

// 같은 게시물의 판정 수정은 한 번만 센다. 플랫폼이나 형식이 충돌한 것은 추측하지 않는다.
export function 게시분류(rows, ms) {
  const map = new Map();
  const 최근=rows.filter(r=>r?.kind==='판정' && r.point==='72h')
    .map(r=>({r,at:Date.parse(r.at)})).filter(x=>x.at<=ms && x.at>ms-90*86400000)
    .sort((a,b)=>b.at-a.at);
  for (const {r} of 최근) {
    if (typeof r.post !== 'string' || !r.post.trim() || r.post.length > 512) continue;
    const key = 지문(r.post);
    if (map.size>=10000 && !map.has(key)) continue;
    const type = 형식.has(r.format) && r.format.split('-')[0] === r.platform &&
      r.post.startsWith(r.platform + ':') && r.post.length > r.platform.length+1 ? r.format : null;
    if (map.has(key) && map.get(key) !== type) map.set(key,null);
    else map.set(key,type);
  }
  return map;
}

// 내부 읽기 전용 조회에는 장부의 SHA-256과 고정 번호만 넣는다. 공개 모델에는 전달하지 않는다.
// 예전 원장의 원키와 현재의 지문을 구분한다. 최근 7일 대조와 적격 자료의 90일 재검증을 분리한다.
export function 게시질의(map) {
  const 값 = [];
  for (const [k,v] of map) {
    if (typeof k !== 'string' || !/^[a-f0-9]{64}$/.test(k)) throw Error('INVALID_POST_DIGEST');
    if (형식.has(v)) 값.push("('"+k+"',"+종류.indexOf(v)+")");
  }
  const tags=값.length?'values '+값.join(','):'select null::text,null::int where false';
  return `with tags(digest,tag) as (${tags}),
  raw as (
    select t.trace_id, t.created_at, t.training_eligible_after, t.state_snapshot->>'platform' platform,
      case when t.state_snapshot->>'postKey' ~ '^[0-9a-f]{64}$' then t.state_snapshot->>'postKey'
        else encode(sha256(convert_to(t.state_snapshot->>'postKey','UTF8')),'hex') end digest,
      r.observed, case when r.penalty=0 and r.score>=0.75 then 'good'
        when r.penalty=0 and r.score>=0.4 then 'fair' else 'poor' end label
    from engine.synk_decision_traces t join lateral (
      select min(observed_at) observed, min(coalesce(clean_reward_score,base_unhinted_score)) score,
        min(penalty_score) penalty from engine.synk_delayed_rewards where trace_id=t.trace_id
      having count(*)=1 and count(synk_user_id)=0
    ) r on r.observed between t.created_at and now() and r.score between 0 and 10 and r.penalty between 0 and 10
    where t.task_signature='${task}' and t.actor_scope='SYSTEM_INTERNAL' and t.synk_user_id is null
      and t.privacy_scrub_status='SCRUBBED_VERIFIED' and t.model_provider_id='internal-post-perf'
      and t.execution_layer='L0_CODE' and t.sovereign_model_id is null and t.frontier_assimilation_id is null
      and t.created_at > now()-interval '90 days' and t.created_at<=now()
      and lower(t.state_snapshot->>'horizon')='ad_watch_72h'
      and not exists (select 1 from engine.synk_human_diffs h where h.trace_id=t.trace_id)
      and case when jsonb_typeof(t.candidate_actions)='array' then t.candidate_actions='[]'::jsonb or
        (jsonb_array_length(t.candidate_actions)=3 and t.candidate_actions @> '["poor","fair","good"]'::jsonb) else false end
  ), ranked as (
    select case when platform is null or lower(platform)=(array[${종류.map(x=>"'"+x.split('-')[0]+"'").join(',')}])[tag+1]
      then tag end tag, label, created_at>now()-interval '7 days' recent, training_eligible_after<=now() ready,
      dense_rank() over(order by observed) epoch, row_number() over(partition by digest order by observed desc,trace_id) rn,
      count(*) over(partition by digest,observed) ties
    from raw left join tags using(digest)

  ) select tag, count(*) filter(where recent)::int n, count(*) filter(where recent and rn=1 and ties=1)::int posts,
    count(*) filter(where recent and rn=1 and ties=1 and label='poor')::int poor,
    coalesce(jsonb_agg(jsonb_build_array(epoch,label) order by epoch)
      filter(where rn=1 and ties=1 and ready and tag is not null),'[]'::jsonb) samples
  from ranked group by tag order by tag`;
}

// 형식마다 별도의 공식 리허설을 실행한다. 작은 집단을 합쳐 최소 표본 수를 넘기거나 규칙을 발행하지 않는다.
export function 형식분석(rows) {
  const 구간 = [];
  let 미분류=0, 전체=0;
  for (const {tag,n,posts,poor,samples} of rows) {
    if (![n,posts,poor].every(v=>Number.isSafeInteger(v) && v>=0) || poor>posts || posts>n) throw Error('POST_COUNTS');
    전체+=n;
    if (tag===null) { 미분류+=n; continue; }
    if (!Number.isInteger(tag) || !종류[tag] || !Array.isArray(samples)) throw Error('POST_TAG');
    const 자료=samples.map(([epoch,label])=>{
      if (!Number.isSafeInteger(epoch) || epoch<=0 || !점수.includes(label)) throw Error('POST_SAMPLE');
      return {task,source:'delayed_reward',features:{horizon:'ad_watch_72h'},choices:점수,questionType:'choice',epoch,label};
    });
    const 확인=rehearseMultiEngine(자료);
    const r=확인.canary[0];
    if (확인.eligible !== 자료.length) throw Error('POST_SAMPLE_REJECTED');
    if (n || 자료.length) 구간.push({형식:종류[tag],대상:n,게시물:posts,저반응:poor,적격:자료.length,
      학습:r?.training??0,검증:r?.holdout??0,일치:r?.matches??0,판정:r?.outcome??'적격 없음'});
  }
  return {상태:'성공',전체,미분류,구간,분류:전체-미분류,형식수:구간.filter(x=>x.게시물>0).length,
    플랫폼수:new Set(구간.filter(x=>x.게시물>0).map(x=>x.형식.split('-')[0])).size};
}

export async function 게시학습(reader, ms) {
  const file=fileURLToPath(new URL('../../docs/_ops/게시성과.jsonl',import.meta.url));
  let 단계='게시 장부';
  try {
    const rows=장부.snapshot(file).text.split(/\r?\n/).filter(x=>x.trim()).map(JSON.parse);
    const sql=게시질의(게시분류(rows,ms));
    단계='원장 조회';
    const 결과=await reader.query(sql);
    단계='형식별 검증';
    return 형식분석(결과);
  } catch { return {상태:'분류 확인 필요',사유:단계}; }
}

