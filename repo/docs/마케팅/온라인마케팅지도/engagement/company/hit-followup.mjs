// 72시간 상위 25% 후속 3편 제안(2026-12-07, docs/설계_워크스페이스_5대생산성_20261207.md 기능 4).
// publication-learning.mjs가 이미 판정한 v2 §6 「같은 형식으로 세 편 더」(experiment.id === 'repeat-format')를 그대로 다시 쓴다.
// 후보 계산(candidates · workspaceItems)은 DB에 아무것도 쓰지 않는다(CA7, store.readScope 안전). 메모리에서 후보를 세고
// opsHitFollowups에 저장된 결정 · 상태 문서와 매번 합친다. 문서 쓰기는 scan · recordDecision · cancelDecision · applyAck · pendingDecisions 다섯 길뿐이다.
// 결정은 운영 승인함과 같은 2단계 확정이다: 화면 결정 → PC가 pendingDecisions로 받아 감(dispatchedAt) → PC가 멱등 기록 후 ackIds로 회신 → done / done_rejected.
// 끝난(done / done_rejected) entryId는 다시 pending으로 만들지 않는다.
//
// opsHitFollowups 문서(문서 ID = 항목 id, `hit:<entryId>`):
//   { id, entryId, kind:'hit-followup', title, summary, detail, fingerprint, createdAt, updatedAt, url, meta, followup,
//     status:'pending'|'done'|'done_rejected', decision:null|{ decisionId, decision:'approve'|'reject', feedback, decidedAt, decidedBy, dispatchedAt },
//     settledAt?, settledDecisionId? }
import {createHash,randomUUID} from 'node:crypto';
import {opsApprovalLink} from './ops-approvals.mjs';

export const HIT_FOLLOWUP_KIND='opsHitFollowups';
export const HIT_FOLLOWUP_ITEM_KIND='hit-followup';
export const HIT_FOLLOWUP_LABELS=Object.freeze({ok:'3편 기획 대기열에 올리기',no:'이번엔 제외'});
export const HIT_FOLLOWUP_LIMITS=Object.freeze({windowMs:30*24*3600000,cacheMs:10*60000,cacheUsers:50,futureSkewMs:5*60000,
  id:80,title:200,summary:500,detail:4500,metaText:200,resultSummary:300,feedback:600,ackIds:200,shortTitle:40,channelName:60});
const SUMMARY='72시간 성과에서 상위 25%에 오른 형식이에요. 같은 구조로 다음 3편 기획안을 대기열에 올릴까요?';
// 같은 형식 · 도입 · 길이는 그대로 두고 상황만 바꾸는 세 칸(설계서 기능 4).
export const HIT_FOLLOWUP_SLOTS=Object.freeze([
  Object.freeze({slot:1,label:'1편 인접 상황 변주',guide:'같은 형식과 도입, 길이를 그대로 두고 바로 옆 상황 하나로 옮겨요.'}),
  Object.freeze({slot:2,label:'2편 질문형 예시 변주',guide:'같은 구조로 시청자가 실제로 묻는 질문 하나를 예시로 바꿔 넣어요.'}),
  Object.freeze({slot:3,label:'3편 대비 상황 변주',guide:'같은 구조로 반대이거나 대비되는 상황을 보여 줘요.'}),
]);
const ID_RE=/^[A-Za-z0-9._:/-]{1,80}$/;
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const DECISIONS=['approve','reject'];
const DONE=['done','done_rejected'];

export const hitFollowupError=(message,status,code)=>Object.assign(new Error(message),{status,code});
const invalid=field=>{throw hitFollowupError(`상위 25% 후속 제안 자료의 ${field} 값을 확인해 주세요.`,400,'SYNK_HIT_INVALID');};
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const sha16=value=>createHash('sha256').update(value).digest('hex').slice(0,16);
const instant=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?Date.parse(value):null;
// 화면 문구(title · summary · 단추)에는 가운뎃점과 줄표를 쓰지 않는다. 채널 이름이나 제목에 섞여 와도 바꿔 넣는다.
const calm=(value,max)=>{
  const out=String(value??'').replace(/[\u0000-\u001f\u007f-\u009f]/g,' ').replace(/[·•∙⋅]/g,' ').replace(/[—–―]/g,'-').replace(/\s+/g,' ').trim();
  return out.length>max?out.slice(0,Math.max(1,max-3)).trimEnd()+'...':out;
};
const clip=(value,max)=>{const out=String(value??'');return out.length>max?out.slice(0,max-3)+'...':out;};
const unitText=unit=>unit==='percent'?'%':unit==='seconds'?'초':'회';
const valueText=(value,unit)=>typeof value==='number'&&Number.isFinite(value)?`${value}${unitText(unit)}`:'기록 없음';

const HASH_ENTRY_RE=/^h-[0-9a-f]{40}$/i;
// 결정적 ID. entryId가 ID 꼴(영문 · 숫자 · ._:/-)이고 짧으면 그대로, 아니면 해시로 안전하게 줄인다(충돌 방지를 위해 바꿀 때는 원문 전체의 해시).
export function hitFollowupId(entryId){
  const raw=String(entryId??'');
  if(!raw)invalid('entryId');
  const direct=`hit:${raw}`;
  // 원문이 해시 ID와 똑같은 꼴(h-와 16진수 40자)일 때만 해시 경로로 보내 원문 ID와 해시 ID 공간이 겹치지 않게 한다(GA12).
  // h-series-1 같은 예전 ID는 그대로 hit:h-series-1이다(r4 GA1 하위 호환).
  if(!HASH_ENTRY_RE.test(raw)&&ID_RE.test(direct))return direct;
  return `hit:h-${createHash('sha256').update(raw).digest('hex').slice(0,40)}`;
}

// 카드에서 상위 25%로 판정된 지표만 뽑는다(지표마다 실측값 · 이전 N편 중앙값 · 변화율).
function topMetricsOf(card){
  return (Array.isArray(card?.facts)?card.facts:[]).filter(fact=>fact?.comparison?.status==='ready'&&fact.comparison.standing?.label==='top25')
    .map(fact=>({id:String(fact.id),label:calm(fact.label,60),value:fact.value,unit:fact.unit,median:fact.comparison.median,
      deltaPercent:fact.comparison.deltaPercent??null,sampleCount:fact.comparison.standing.sampleCount??fact.comparison.sampleCount??0,
      ...(fact.window?{window:true}:{})}));
}
// 승인 지문(GA6): 관리자가 본 내용과 PC에 내려갈 내용이 하나라도 바뀌면 지문이 바뀐다.
// entryId · 관측 시각 · 제목 · 형식 · 게시 링크 · 비교 지표(지표, 실측, 기준 중앙값, 변화율) · 후속 3편 기획안 전체를 담는다.
export function hitFollowupFingerprint(entryId,observedAt,topMetrics,{title='',format=null,postUrl='',followup=null}={}){
  const metrics=(topMetrics||[]).map(metric=>JSON.stringify([String(metric.id),metric.value??null,metric.unit??null,metric.median??null,metric.deltaPercent??null])).sort();
  return sha16(JSON.stringify({entryId:String(entryId),observedAt:observedAt||'',title:String(title||''),format:format||null,postUrl:String(postUrl||''),metrics,followup:followup??null}));
}

// 게시물 링크. 운영 승인함 링크 규칙(쿼리 · 조각 금지)을 따른다. 성과 기록은 YouTube 주소를 watch?v=<id>로 맞춰 두므로
// v 하나뿐인 YouTube 주소는 쿼리 없는 https://youtu.be/<id>로 바꿔 링크를 잃지 않는다(GB5에서 드러남).
function postLinkOf(value){
  if(typeof value!=='string'||!value)return '';
  try{
    const parsed=new URL(value);
    const keys=[...parsed.searchParams.keys()],id=parsed.searchParams.get('v');
    if(parsed.protocol==='https:'&&['youtube.com','www.youtube.com','m.youtube.com'].includes(parsed.hostname)&&parsed.pathname==='/watch'
      &&!parsed.hash&&keys.length===1&&keys[0]==='v'&&/^[A-Za-z0-9_-]{11}$/.test(id||''))return `https://youtu.be/${id}`;
  }catch{return '';}
  try{return opsApprovalLink(value);}catch{return '';}
}

// 카드 하나를 운영 승인함 표준 항목 꼴로 만든다(문서에 저장할 원본도 함께).
function buildFromCard(card,nowIso){
  const entryId=String(card.entryId);
  const id=hitFollowupId(entryId);
  const observedAt=card.observedAt||card.dueAt||null;
  const topMetrics=topMetricsOf(card);
  const channelName=calm(card.channelName||'채널',HIT_FOLLOWUP_LIMITS.channelName)||'채널';
  const shortTitle=calm(card.title||'게시한 콘텐츠',HIT_FOLLOWUP_LIMITS.shortTitle)||'게시한 콘텐츠';
  const formatLabel=calm(card.format?.label||'형식 미확정',HIT_FOLLOWUP_LIMITS.metaText);
  const experiment=(card.experiments||[]).find(row=>row?.id==='repeat-format')||null;
  const metricLine=metric=>{
    const delta=metric.deltaPercent===null||metric.deltaPercent===undefined?'변화율 계산 안 함':`변화율 ${metric.deltaPercent>0?'+':''}${metric.deltaPercent}%`;
    return `- ${metric.label}: 실측 ${valueText(metric.value,metric.unit)}, 이전 ${metric.sampleCount}편 중앙값 ${valueText(metric.median,metric.unit)}, ${delta}${metric.window?' (게시 5일 뒤 받은 같은 창 지표)':''}`;
  };
  const lines=[
    '[72시간 상위 25% 지표]',
    ...(topMetrics.length?topMetrics.map(metricLine):['- 상위 25% 지표 기록 없음']),
    '',
    '[형식]',
    `- 채널: ${channelName}`,
    `- 플랫폼: ${calm(card.platform||'',40)||'미기록'}`,
    `- 형식: ${formatLabel}`,
    `- 원본: ${calm(card.title||'게시한 콘텐츠',120)}`,
    `- 관측 시각: ${observedAt||'미기록'}`,
    '',
    '[후속 3편 기획 슬롯]',
    ...HIT_FOLLOWUP_SLOTS.map(slot=>`${slot.slot}. ${slot.label}: ${slot.guide}`),
    '',
    `[유지할 것] ${experiment?.change?calm(experiment.change,300):'형식과 길이, 도입은 그대로 두고 주제나 예시만 바꿔요.'}`,
    `[확인할 것] ${experiment?.measure?calm(experiment.measure,300):'세 편 모두 72시간 무렵 같은 방식으로 숫자를 남겨 상위 25%가 또 나오는지 봐요.'}`,
    '[한계] 상위 25%는 같은 계정과 형식의 이전 편과 견준 화면 기준일 뿐이에요. 성과의 원인을 증명하지는 않아요.',
  ];
  const first=topMetrics[0];
  const resultSummary=first?clip(`상위 25% 지표 ${topMetrics.length}개. ${first.label} ${valueText(first.value,first.unit)} (이전 ${first.sampleCount}편 중앙값 ${valueText(first.median,first.unit)})`,HIT_FOLLOWUP_LIMITS.resultSummary):'상위 25% 지표 기록 없음';
  const url=postLinkOf(card.url);
  const format=card.format?{id:String(card.format.id||''),label:formatLabel}:null;
  // PC가 후속3편대기.jsonl에 옮길 구조 자료(화면 항목에는 싣지 않는다).
  const followup={entryId,channelName,platform:calm(card.platform||'',40),title:calm(card.title||'',200),url,format,
    observedAt,topMetrics,slots:HIT_FOLLOWUP_SLOTS.map(slot=>({...slot}))};
  return {
    id,entryId,kind:HIT_FOLLOWUP_ITEM_KIND,
    title:clip(`상위 25% 후속 3편 제안 (${channelName}, ${shortTitle})`,HIT_FOLLOWUP_LIMITS.title),
    summary:SUMMARY,
    detail:clip(lines.join('\n'),HIT_FOLLOWUP_LIMITS.detail),
    status:'pending',
    fingerprint:hitFollowupFingerprint(entryId,observedAt,topMetrics,{title:followup.title,format,postUrl:url,followup}),
    createdAt:observedAt&&instant(observedAt)!==null?new Date(instant(observedAt)).toISOString():nowIso,
    updatedAt:nowIso,
    okLabel:HIT_FOLLOWUP_LABELS.ok,noLabel:HIT_FOLLOWUP_LABELS.no,url,
    meta:{account:channelName,episode:shortTitle,stage:formatLabel,resultSummary},
    followup,
  };
}

const ITEM_FIELDS=['id','kind','title','summary','detail','status','fingerprint','createdAt','updatedAt','okLabel','noLabel','url','meta'];
const itemOf=doc=>Object.fromEntries(ITEM_FIELDS.map(key=>[key,doc[key]]));

export function createHitFollowupService({store,publicationLearning,clock=()=>Date.now()}){
  if(!store||!publicationLearning)throw new Error('Hit follow-up requires store and publicationLearning.');
  const nowMs=()=>{const value=clock();const ms=typeof value==='number'?value:Date.parse(value);if(!Number.isFinite(ms))throw hitFollowupError('서버 시각을 읽지 못했어요.',500,'SYNK_HIT_CLOCK');return ms;};
  function admin(user){
    if(!user)throw hitFollowupError('먼저 로그인해 주세요.',401,'SYNK_HIT_LOGIN');
    if(user.role!=='admin')throw hitFollowupError('관리자만 볼 수 있어요.',403,'SYNK_HIT_ADMIN');
    return user;
  }
  // 바깥(운영 승인함 sync 등)이 이미 거래 안에서 부르면 그 거래를 그대로 쓴다(node:sqlite는 BEGIN을 겹쳐 열지 못한다).
  const tx=fn=>store.db?.isTransaction?fn():store.transaction(fn);
  const docs=()=>store.all(HIT_FOLLOWUP_KIND).filter(doc=>plain(doc)&&typeof doc.id==='string'&&typeof doc.entryId==='string');
  const docOf=id=>{const doc=store.get(HIT_FOLLOWUP_KIND,id);return plain(doc)&&typeof doc.entryId==='string'?doc:null;};

  // 메모리 캐시: 사용자마다 { key(성과 학습이 읽는 모든 저장소 세대 + SQLite data_version), at, cards }. 저장 상태는 캐시하지 않는다(매번 합친다).
  // 채널 보관 · 게시 준비 · 제작 · 영상 원본(studioMedia) · 팀 · 사용자 변경도 후보를 바꾸므로 모두 열쇠에 넣는다(GPT 5pillars-wire GA2 · r2 GA3).
  // studioMedia: 게시 묶음의 원본 영상이 지워지면 성과 학습이 형식을 확정하지 못해 repeat-format 후보에서 빠진다.
  // data_version은 다른 프로세스가 같은 DB에 쓴 변경도 잡는다. opsHitFollowups 쓰기는 이 목록에 없어 캐시 효율은 그대로다.
  const cache=new Map();
  const SOURCE_KINDS=['postPerformanceEntries','channels','studioPublicationPackages','studioProductions','studioMedia','teams','users'];
  let dataVersionStmt=null,dataVersionDb=null;
  function sourceVersion(){
    const gens=typeof store.generation==='function'?SOURCE_KINDS.map(kind=>String(store.generation(kind))).join(':'):'';
    let external='';
    if(store.db&&typeof store.db.prepare==='function'){
      if(dataVersionDb!==store.db){dataVersionStmt=store.db.prepare('PRAGMA data_version');dataVersionDb=store.db;}
      external=String(dataVersionStmt.get()?.data_version??'');
    }
    return `${gens}|${external}`;
  }
  function readyCards(user,{fresh=false,includeExpiredWindow=false}={}){
    const now=nowMs(),key=`${user.id}\0${sourceVersion()}`;
    const hit=cache.get(user.id);
    let cards;
    if(!fresh&&hit&&hit.key===key&&now-hit.at<HIT_FOLLOWUP_LIMITS.cacheMs)cards=hit.cards;
    else{
      const result=publicationLearning.workspace(user);
      cards=(Array.isArray(result?.cards)?result.cards:[]).filter(card=>plain(card)&&card.entryId!=null&&card.status==='ready'
        &&Array.isArray(card.experiments)&&card.experiments.some(row=>row?.id==='repeat-format'));
      cache.delete(user.id);cache.set(user.id,{key,at:now,cards});
      while(cache.size>HIT_FOLLOWUP_LIMITS.cacheUsers)cache.delete(cache.keys().next().value);
    }
    // 최근 30일 안에 관측(observedAt, 없으면 dueAt)한 카드만. 시각 창은 캐시와 상관없이 매번 지금 시각으로 다시 본다.
    // includeExpiredWindow면 30일 하한만 빼고 본다(r3 GA1): 이미 승인한 후보가 첫 PC 동기화 전에 30일을 넘겨도 살아 있는 것으로 인정한다.
    // 채널 보관 · 성과 삭제 · studioMedia 삭제 · repeat-format 탈락(위 publicationLearning 판정)과 미래 시각 상한은 그대로 적용한다.
    return cards.filter(card=>{const at=instant(card.observedAt||card.dueAt);
      return at!==null&&(includeExpiredWindow||at>=now-HIT_FOLLOWUP_LIMITS.windowMs)&&at<=now+HIT_FOLLOWUP_LIMITS.futureSkewMs;});
  }

  // 저장된 문서와 지금 후보를 합친 화면 항목. pendingDecision · pcReceived는 운영 승인함 viewItem과 같은 꼴이다.
  function viewOf(doc){
    const out={...itemOf(doc),pendingDecision:null,pcReceived:false};
    if(doc.status==='pending'&&plain(doc.decision))out.pendingDecision={decisionId:doc.decision.decisionId,decision:doc.decision.decision,choiceIndex:null,
      feedback:doc.decision.feedback||'',decidedAt:doc.decision.decidedAt,decidedBy:doc.decision.decidedBy,canCancel:!doc.decision.dispatchedAt};
    return out;
  }
  // 한 후보와 저장 문서를 합친다. 끝난 문서는 그대로(다시 pending으로 만들지 않는다). 결정이 걸린 pending 문서는 결정 당시 내용을 지킨다.
  // 결정 없는 pending 문서는 새 관측 내용(지문)을 따른다.
  function merge(built,stored){
    if(!stored)return built;
    if(DONE.includes(stored.status)||plain(stored.decision))return stored;
    return {...built,createdAt:stored.createdAt||built.createdAt,status:'pending',decision:null};
  }
  function liveDocs(user,options){
    const nowIso=new Date(nowMs()).toISOString();
    const stored=new Map(docs().map(doc=>[doc.id,doc]));
    const out=new Map();
    for(const card of readyCards(user,options)){
      const built=buildFromCard(card,nowIso);
      if(out.has(built.id))continue;
      out.set(built.id,merge(built,stored.get(built.id)));
    }
    return {live:out,stored};
  }
  const byCreated=(a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''));

  // 아직 끝나지 않은 후보(결정 전 + PC 반영 대기). 순수 읽기 전용.
  function candidates(user){
    admin(user);
    const {live}=liveDocs(user);
    return [...live.values()].filter(doc=>doc.status==='pending').sort(byCreated).map(viewOf);
  }

  // 운영 승인함 화면에 합칠 항목: 지금 후보 + 판에서 빠졌지만 저장된 최근 30일 문서(결정 대기 · 끝난 기록). 순수 읽기 전용.
  // 결정도 없고 끝나지도 않은 저장 문서는 지금 후보(repeat-format)에서 빠졌으면 결재 대기로 싣지 않는다(GA7, 새 승인 불가).
  // 성과 학습 계산이 실패하면 저장본으로만 보여 주고 error:true로 알린다(401 · 403은 그대로 던진다, GA12 · A2).
  function workspaceResult(user){
    admin(user);
    const now=nowMs();
    let live=new Map(),stored,error=false;
    try{({live,stored}=liveDocs(user));}
    catch(failure){if(failure?.status===401||failure?.status===403)throw failure;error=true;stored=new Map(docs().map(doc=>[doc.id,doc]));}
    const out=new Map(live);
    for(const doc of stored.values()){
      if(out.has(doc.id))continue;
      const decided=plain(doc.decision)&&doc.status==='pending';
      if(doc.status==='pending'&&!decided)continue;
      const at=instant(doc.settledAt||doc.decision?.decidedAt||doc.updatedAt||doc.createdAt);
      // 결정이 걸린 문서는 기간과 관계없이 보인다(PC 반영 전까지 숨기지 않는다).
      if(decided||at!==null&&at>=now-HIT_FOLLOWUP_LIMITS.windowMs)out.set(doc.id,doc);
    }
    return {items:[...out.values()].sort(byCreated).map(viewOf),error};
  }
  // 예전 호출자 호환: 항목 목록만 돌려준다.
  const workspaceItems=user=>workspaceResult(user).items;

  // 지금 후보를 문서로 굳힌다(쓰기 경로: POST /api/ops-approvals/scan-hits). 이미 있는 문서는 건드리지 않는다.
  function scan(user){
    admin(user);
    // 후보는 거래(BEGIN IMMEDIATE) 안에서 계산해 쓰기와 같은 스냅샷을 본다(r2 GA2).
    return tx(()=>{
      const {live}=liveDocs(user,{fresh:true});
      let created=0;
      for(const doc of live.values()){
        if(docOf(doc.id))continue;
        store.put(HIT_FOLLOWUP_KIND,doc.id,{...doc,decision:null});created++;
      }
      const pending=[...live.values()].filter(doc=>doc.status==='pending').length;
      return {ok:true,created,pending,items:candidates(user)};
    });
  }

  // 화면 결정 저장(쓰기 경로: POST /api/ops-approvals/decide가 hit:* 항목에 부른다).
  // item: { id, fingerprint }. decisionRecord: { decisionId?, decision:'approve'|'reject', feedback?, decidedAt?, decidedBy? }.
  function recordDecision(user,item,decisionRecord){
    admin(user);
    if(!plain(item)||typeof item.id!=='string'||!ID_RE.test(item.id)||!item.id.startsWith('hit:'))invalid('id');
    if(typeof item.fingerprint!=='string'||!item.fingerprint)invalid('fingerprint');
    if(!plain(decisionRecord)||!DECISIONS.includes(decisionRecord.decision))invalid('decision');
    const feedback=decisionRecord.feedback===undefined||decisionRecord.feedback===null?'':String(decisionRecord.feedback);
    if(feedback.length>HIT_FOLLOWUP_LIMITS.feedback||CONTROL.test(feedback))invalid('feedback');
    if(decisionRecord.decisionId!==undefined&&(typeof decisionRecord.decisionId!=='string'||!UUID_RE.test(decisionRecord.decisionId)))invalid('decisionId');
    // 후보는 거래(BEGIN IMMEDIATE) 안에서 계산한다(r2 GA2). 쓰기 잠금을 잡은 뒤 PRAGMA data_version과 후보를 읽으므로
    // 거래 시작 직전에 다른 SQLite 연결이 채널 보관 등을 커밋해도 캐시가 풀려 최신 후보로 판정하고 409로 거절한다.
    return tx(()=>{
      const {live}=liveDocs(user);
      // 새 결정은 지금 후보로 살아 있고 지문이 같을 때만 받는다(GA7). 판정에서 빠졌거나 내용이 바뀌었으면 409.
      const stored=docOf(item.id),candidate=live.get(item.id);
      if(!candidate||candidate.fingerprint!==item.fingerprint)throw hitFollowupError('그 사이 후보 판정이나 내용이 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.',409,'SYNK_OPS_CHANGED');
      const current=merge(candidate,stored);
      if(!current||current.fingerprint!==item.fingerprint)throw hitFollowupError('그 사이 내용이 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.',409,'SYNK_OPS_ITEM_CHANGED');
      if(current.status!=='pending')throw hitFollowupError('이미 처리 중이거나 끝난 항목이에요.',409,'SYNK_OPS_NOT_PENDING');
      if(plain(stored?.decision))throw hitFollowupError('이미 결정한 항목이에요. 되돌린 뒤 다시 골라 주세요.',409,'SYNK_OPS_ALREADY_DECIDED');
      const nowIso=new Date(nowMs()).toISOString();
      const decision={decisionId:(decisionRecord.decisionId||randomUUID()).toLowerCase(),decision:decisionRecord.decision,feedback:feedback.trim(),
        decidedAt:typeof decisionRecord.decidedAt==='string'&&instant(decisionRecord.decidedAt)!==null?decisionRecord.decidedAt:nowIso,
        decidedBy:typeof decisionRecord.decidedBy==='string'&&decisionRecord.decidedBy?decisionRecord.decidedBy:user.id,dispatchedAt:null};
      const doc={...current,status:'pending',decision,updatedAt:nowIso};
      store.put(HIT_FOLLOWUP_KIND,doc.id,doc);
      const view=viewOf(doc);
      return {ok:true,decision:{...view.pendingDecision,id:doc.id,fingerprint:doc.fingerprint}};
    });
  }

  // 결정 되돌리기(쓰기 경로: POST /api/ops-approvals/cancel). PC가 받아 간 결정(dispatchedAt)은 되돌리지 않는다.
  function cancelDecision(user,id,decisionId){
    admin(user);
    if(typeof id!=='string'||!ID_RE.test(id))invalid('id');
    if(decisionId!==undefined&&(typeof decisionId!=='string'||!UUID_RE.test(decisionId)))invalid('decisionId');
    return tx(()=>{
      const doc=docOf(id);
      const decision=plain(doc?.decision)?doc.decision:null;
      if(!doc||doc.status!=='pending'||!decision||decisionId&&decision.decisionId!==decisionId.toLowerCase())
        throw hitFollowupError('되돌릴 결정이 없어요. 새로고침해 주세요.',409,'SYNK_OPS_NO_DECISION');
      if(decision.dispatchedAt)throw hitFollowupError('PC가 이미 결정을 받아 가서 되돌릴 수 없어요.',409,'SYNK_OPS_RECEIVED');
      store.put(HIT_FOLLOWUP_KIND,id,{...doc,decision:null,updatedAt:new Date(nowMs()).toISOString()});
      return {ok:true,cancelled:true};
    });
  }

  // PC에 내려보낼 결정(쓰기 경로: POST /api/ops-approvals/sync). ACK 전까지 같은 결정을 계속 내려보낸다(응답 유실 대비).
  // markDispatched:false면 dispatchedAt을 찍지 않고 목록만 돌려준다(ACK 확인 전용 요청).
  // 아직 한 번도 내려보내지 않은 승인(approve)은 거래 안에서 지금 후보로 살아 있을 때만 싣는다(r2 GA1).
  // 채널 보관 · 영상 원본 삭제 · 후보 탈락으로 빠졌으면 싣지 않고 dispatchedAt도 찍지 않으며, markDispatched면 결정을 정리한다.
  // 승인 뒤 30일 관측 창이 지나도 후보 판정 자체가 살아 있으면 전달한다(includeExpiredWindow, r3 GA1).
  // 후보 계산이 401 · 403이 아닌 이유로 실패하면 이번 응답에서만 미전달 승인을 건너뛴다(fail-closed, 결정은 남겨 복구 뒤 다시 본다).
  // 이미 내려보낸 결정의 재전송과 반려(reject)는 그대로 둔다.
  function pendingDecisions(user,{markDispatched=true}={}){
    admin(user);
    return tx(()=>{
      const nowIso=new Date(nowMs()).toISOString();
      const out=[];
      const all=docs();
      const fresh=doc=>doc.status==='pending'&&plain(doc.decision)&&!doc.decision.dispatchedAt&&doc.decision.decision==='approve';
      let live=null,liveFailed=false;
      if(all.some(fresh)){
        try{({live}=liveDocs(user,{includeExpiredWindow:true}));}
        catch(failure){if(failure?.status===401||failure?.status===403)throw failure;liveFailed=true;}
      }
      for(const doc of all){
        if(doc.status!=='pending'||!plain(doc.decision))continue;
        if(fresh(doc)){
          if(liveFailed)continue;
          if(!live.has(doc.id)){
            if(markDispatched)store.put(HIT_FOLLOWUP_KIND,doc.id,{...doc,decision:null,updatedAt:nowIso});
            continue;
          }
        }
        let decision=doc.decision;
        if(markDispatched&&!decision.dispatchedAt){decision={...decision,dispatchedAt:nowIso};store.put(HIT_FOLLOWUP_KIND,doc.id,{...doc,decision});}
        out.push({decisionId:decision.decisionId,id:doc.id,kind:HIT_FOLLOWUP_ITEM_KIND,fingerprint:doc.fingerprint,decision:decision.decision,choiceIndex:null,
          feedback:decision.feedback||'',decidedAt:decision.decidedAt,decidedBy:decision.decidedBy,decidedSource:'workspace',entryId:doc.entryId,followup:doc.followup||null});
      }
      return out.sort((a,b)=>String(a.decidedAt).localeCompare(String(b.decidedAt)));
    });
  }

  // PC 회신 반영(쓰기 경로: POST /api/ops-approvals/sync). ackIds → done(승인) · done_rejected(반려)로 확정한다.
  // invalidAckIds → 결정만 지워 다시 고를 수 있게 둔다. 모르는 ID는 조용히 넘긴다(운영 승인함 결정 ID와 섞여 온다).
  function applyAck(user,ackIds=[],invalidAckIds=[]){
    admin(user);
    const list=(value,field)=>{
      if(value===undefined||value===null)return new Set();
      if(!Array.isArray(value)||value.length>HIT_FOLLOWUP_LIMITS.ackIds)invalid(field);
      return new Set(value.map((id,i)=>{if(typeof id!=='string'||!UUID_RE.test(id))invalid(`${field}[${i}]`);return id.toLowerCase();}));
    };
    const ack=list(ackIds,'ackIds'),gone=list(invalidAckIds,'invalidAckIds');
    if(!ack.size&&!gone.size)return {ok:true,acked:[],invalidated:[]};
    return tx(()=>{
      const nowIso=new Date(nowMs()).toISOString(),acked=[],invalidated=[];
      for(const doc of docs()){
        const decision=plain(doc.decision)?doc.decision:null;
        // PC에 한 번도 내려보내지 않은 결정(dispatchedAt 없음)은 ACK · 무효 회신으로 닫지 않는다(GA6).
        if(!decision||doc.status!=='pending'||!decision.dispatchedAt)continue;
        if(ack.has(decision.decisionId)){
          const status=decision.decision==='approve'?'done':'done_rejected';
          store.put(HIT_FOLLOWUP_KIND,doc.id,{...doc,status,decision,settledAt:nowIso,settledDecisionId:decision.decisionId,updatedAt:nowIso});
          acked.push({id:doc.id,decisionId:decision.decisionId,status});
        }else if(gone.has(decision.decisionId)){
          store.put(HIT_FOLLOWUP_KIND,doc.id,{...doc,decision:null,updatedAt:nowIso});
          invalidated.push({id:doc.id,decisionId:decision.decisionId});
        }
      }
      return {ok:true,acked,invalidated};
    });
  }

  // 운영 승인함 decide · cancel이 hit:* 항목인지 가를 때 쓴다.
  const owns=id=>typeof id==='string'&&id.startsWith('hit:');
  const clearCache=()=>cache.clear();

  return {candidates,workspaceItems,workspaceResult,scan,recordDecision,cancelDecision,pendingDecisions,applyAck,owns,clearCache};
}
