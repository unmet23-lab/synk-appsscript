// 수집 자료(2026-12-01, 2판 2026-12-03) — 바깥에서 모은 정보를 종류별 칸 일곱으로 관리자에게 보이고,
// 사람의 판단(써 볼 것 · 써 봄 · 보류 · 안 씀)을 받는다. 계약은 COLLECTED.md, 설계는 docs/디자인/수집자료_워크스페이스_20261201/설계.md와
// docs/수집서버_24시간_설계.md 6-8 · 6-12(2판).
// 칸마다 판 하나를 통째로 올리고 서버는 최신 판만 둔다. 올리는 곳은 칸마다 한 곳이다: PC 수집 도구(로그인 세션, snapshot)와
// 수집 서버(올리기 토큰, push). 서버에 쌓이는 것은 사람의 판단과 수집 서버 소식 문서 하나뿐이다. 저장은 documents 표라 스키마가 바뀌지 않는다.
// 남의 재료(화면 캡처 · 원문)는 회사 서버로 옮기지 않는다 — 원본 링크 · 실측 값 · 요약 · PC 보관함 경로만 받는다(Fable 설계 검토 12-01 P1-3).
import {createHash,timingSafeEqual} from 'node:crypto';
import {lstatSync,openSync,fstatSync,readSync,closeSync,constants as FS} from 'node:fs';
import {join,resolve} from 'node:path';

export const COLLECTED_KINDS=Object.freeze({snapshot:'collectedItems',decision:'collectedDecisions',status:'collectedStatus',contestMap:'collectedContestMap'});
// 칸 일곱(2판, 12-18 강사 모집 추가). 수집 서버는 contest · content · info · benchmark · lecturer, PC는 design · opensource를 올린다(설계 6-8 「한 칸은 한 곳만 올린다」).
// lecturer는 국내 기관의 외부 강사 모집 공고다(정보판뿐, 지원 흐름 없음). docs/SHIFT/강사관리와_모집공고_설계_20261218.md 4절.
export const COLLECTED_SECTIONS=Object.freeze(['contest','content','info','benchmark','design','opensource','lecturer']);
export const COLLECTED_LABELS=Object.freeze({contest:'공모전과 지원사업',content:'콘텐츠 소재',info:'정보',benchmark:'벤치마킹',design:'디자인 참고',opensource:'오픈소스와 도구',lecturer:'강사 모집'});
export const COLLECTED_STATUSES=Object.freeze(['써 볼 것','써 봄','보류','안 씀']);
// 2판 줄의 선별 상태와 사실마다의 근거 확인 결과(설계 6-7)
export const COLLECTED_SCREENS=Object.freeze(['pass','filtered','pending','expired']);
export const COLLECTED_CHECKS=Object.freeze(['확인됨','인용 없음','열리지 않음','확인 못 함']);
// 수집 서버 소식 문서(설계 6-8 「수집 상태」)의 줄 · 도구 · 결과
export const COLLECTED_LANES=Object.freeze(['gpt','grok','docs','muse']);
export const COLLECTED_LANE_STATES=Object.freeze(['idle','running','stopped']);
export const COLLECTED_WHO=Object.freeze(['gpt','grok','gemini','muse']);
export const COLLECTED_RESULTS=Object.freeze(['ok','empty','failed','skipped','late','pending']);
// rows · bytes는 PC 수집 도구의 1판(세션 길) 한도다 — tools/수집/공모전동기화.js가 이 값으로 판을 묶는다. 수집 서버 2판(토큰 길)은 pushRows · pushBytes.
export const COLLECTED_LIMITS=Object.freeze({rows:200,bytes:1000000,pushRows:300,pushBytes:1500000,id:200,title:200,source:80,text:600,label:40,value:300,facts:16,
  reviewers:4,reviewer:24,localPath:260,note:300,url:1000,decisions:3000,futureSkewMs:5*60000,pushers:500,pusherSessionMs:8*24*3600000,
  summary:600,foundBy:4,finder:24,screenReason:200,screenBy:40,groupCount:99,groupOthers:5,
  statusBytes:64*1024,jobs:60,alerts:20,alertDetail:200,statusId:80,code:80,stopReason:200,count:1000000});
// 수집 서버만 올리는 판의 버전. 세션 snapshot(PC 도구)은 지금처럼 버전 1만 받는다.
export const COLLECTED_PUSH_VERSION=2;
const ROW_KEYS=['id','title','url','source','collectedAt','firstSeenAt','facts','readme','take','reviewers','localPath'];
// 2판에서 더한 줄 칸. 모두 선택이고, 버전 1 판의 줄에는 올 수 없다(버전 1 판은 지금 검사 그대로).
const ROW_KEYS_2=['summary','foundBy','deadline','screen','group'];
const TAKE_KEYS=['where','how','gain','cost','risk'];
const STATUS_KEYS=['version','generatedAt','lanes','jobs','quotas','screen','outbox','alerts'];
const LANE_KEYS=['state','job','since','stopReason'];
const JOB_KEYS=['id','section','who','scheduledAt','deadlineAt','startedAt','finishedAt','result','newCards','code'];
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
// 올리기 토큰 원문의 꼴: 공백 · 제어 문자 없는 ASCII 32~512자(짧은 토큰을 받지 않는다)
const PUSH_TOKEN_SHAPE=/^[!-~]{32,512}$/;
const PUSHERS_ID='pushers';
const DECIDERS_ID='deciders';
const STATUS_ID='server';

export const collectedError=(message,status,code)=>Object.assign(new Error(message),{status,code});
const invalid=field=>{throw collectedError(`수집 자료의 ${field} 값을 확인해 주세요.`,400,'SYNK_COLLECTED_INVALID');};
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function exactKeys(value,keys,required,field){
  if(!plain(value)||Object.keys(value).some(key=>!keys.includes(key))||required.some(key=>!Object.hasOwn(value,key)))invalid(field);
  return value;
}
// 짝 없는 대리 문자는 받지 않는다 — UTF-8로 바꾸면 다른 글자와 같은 바이트가 되어 판단 열쇠가 겹친다(GPT collected-backend GA3)
function text(value,max,field,{lines=true}={}){
  if(typeof value!=='string'||value.length>max||CONTROL.test(value)||!value.isWellFormed()||!lines&&/[\r\n]/.test(value))invalid(field);
  return value;
}
const line=(value,max,field)=>text(value,max,field,{lines:false});
// 비어 있지 않은 한 줄 글(앞뒤 빈칸을 뺀다)
function name(value,max,field){const value2=line(value,max,field).trim();if(!value2)invalid(field);return value2;}
const nullable=(value,read)=>value===null?null:read(value);
// 링크는 http · https만 받는다. 서버는 이 주소를 열지 않는다(화면이 새 탭으로만 연다).
export function collectedLink(value,field='url',{required=false}={}){
  line(value,COLLECTED_LIMITS.url,field);
  if(value==='')return required?invalid(field):'';
  let parsed;try{parsed=new URL(value);}catch{invalid(field);}
  if(!['http:','https:'].includes(parsed.protocol)||!parsed.hostname||parsed.username||parsed.password)invalid(field);
  return parsed.href;
}
// 없는 날(2026-02-30)은 Date.parse가 다음 달로 넘겨 받아 주므로, 되돌린 날이 같은지 본다(GPT collected-backend GA4)
const realDay=value=>{const ms=Date.parse(value+'T00:00:00Z');return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value;};
const day=(value,field)=>{line(value,10,field);if(!/^\d{4}-\d\d-\d\d$/.test(value)||!realDay(value))invalid(field);return value;};
// 세션 snapshot의 generatedAt(지금 그대로): UTC Z 꼴만
function isoTime(value,field){
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)||!Number.isFinite(Date.parse(value))||!realDay(value.slice(0,10)))invalid(field);
  return Date.parse(value);
}
// 2판에서 받는 시각: ISO 8601에 UTC Z 또는 +09:00 같은 시간대가 붙은 것. 저장은 UTC Z로 바꿔 둔다.
const INSTANT=/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
function instant(value,field){
  if(typeof value!=='string'||!INSTANT.test(value)||!realDay(value.slice(0,10)))invalid(field);
  const ms=Date.parse(value);
  if(!Number.isFinite(ms))invalid(field);
  return ms;
}
const instantIso=(value,field)=>new Date(instant(value,field)).toISOString();
function count(value,field,{min=0,max=COLLECTED_LIMITS.count}={}){if(!Number.isInteger(value)||value<min||value>max)invalid(field);return value;}
function amount(value,field){if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>COLLECTED_LIMITS.count)invalid(field);return value;}
export function collectedSection(value){if(!COLLECTED_SECTIONS.includes(value))throw collectedError('수집 칸 이름을 확인해 주세요.',404,'SYNK_COLLECTED_NOT_FOUND');return value;}
function itemId(value,field){
  line(value,COLLECTED_LIMITS.id,field);
  if(!value.trim())invalid(field);
  return value;
}
// 2판 선별 상태: 통과 · 걸러짐 · 판정 전 · 지남과 까닭 한 줄, 누가 매겼는지, 언제(설계 6-7)
function screenOf(raw,field){
  exactKeys(raw,['status','reason','by','at'],['status','reason','by','at'],field);
  if(!COLLECTED_SCREENS.includes(raw.status))invalid(field+'.status');
  return {status:raw.status,reason:line(raw.reason,COLLECTED_LIMITS.screenReason,field+'.reason'),by:line(raw.by,COLLECTED_LIMITS.screenBy,field+'.by'),at:instantIso(raw.at,field+'.at')};
}
// 2판 「함께 나온 곳」: count는 같은 것이 함께 나온 다른 곳의 수, others는 그 가운데 다섯까지(Feedly 「Also in」 방식, 설계 6-7)
function groupOf(raw,field){
  exactKeys(raw,['count','others'],['count','others'],field);
  const total=count(raw.count,field+'.count',{min:1,max:COLLECTED_LIMITS.groupCount});
  if(!Array.isArray(raw.others)||raw.others.length>COLLECTED_LIMITS.groupOthers||raw.others.length>total)invalid(field+'.others');
  const others=raw.others.map((other,i)=>{
    exactKeys(other,['url','source'],['url','source'],`${field}.others[${i}]`);
    return {url:collectedLink(other.url,`${field}.others[${i}].url`,{required:true}),source:line(other.source,COLLECTED_LIMITS.source,`${field}.others[${i}].source`)};
  });
  return {count:total,others};
}
// 줄 하나. facts는 기계가 읽은 값이나 근거가 붙은 사실, readme는 README 인용과 대조 결과,
// take는 AI가 쓴 「어디에 · 어떻게 · 얻는 것 · 드는 일 · 걸리는 것」이다. 화면이 셋을 다른 이름으로 나눠 보인다(Fable P2-5).
// version 2 판의 줄에는 summary · foundBy · deadline · screen · group과 사실마다 source · check를 더할 수 있다(모두 선택).
// 버전 1 꼴의 줄은 어느 판에서나 그대로 통과하고, 더한 칸이 없는 줄은 저장 꼴과 해시가 지금과 같다.
export function collectedRow(raw,index=0,{version=COLLECTED_PUSH_VERSION}={}){
  const field=`rows[${index}]`,second=version>=2;
  exactKeys(raw,second?[...ROW_KEYS,...ROW_KEYS_2]:ROW_KEYS,ROW_KEYS,field);
  if(!Array.isArray(raw.facts)||raw.facts.length>COLLECTED_LIMITS.facts)invalid(field+'.facts');
  const facts=raw.facts.map((fact,i)=>{
    const at=`${field}.facts[${i}]`;
    exactKeys(fact,second?['label','value','source','check']:['label','value'],['label','value'],at);
    const label=line(fact.label,COLLECTED_LIMITS.label,at+'.label').trim();
    if(!label)invalid(at+'.label');
    const out={label,value:line(fact.value,COLLECTED_LIMITS.value,at+'.value')};
    if(Object.hasOwn(fact,'source'))out.source=collectedLink(fact.source,at+'.source',{required:true});
    if(Object.hasOwn(fact,'check')){if(!COLLECTED_CHECKS.includes(fact.check))invalid(at+'.check');out.check=fact.check;}
    return out;
  });
  let readme=null;
  if(raw.readme!==null){
    exactKeys(raw.readme,['quote','url','matched'],['quote','url','matched'],field+'.readme');
    if(typeof raw.readme.matched!=='boolean')invalid(field+'.readme.matched');
    readme={quote:text(raw.readme.quote,COLLECTED_LIMITS.text,field+'.readme.quote'),url:collectedLink(raw.readme.url,field+'.readme.url'),matched:raw.readme.matched};
  }
  exactKeys(raw.take,TAKE_KEYS,TAKE_KEYS,field+'.take');
  const take=Object.fromEntries(TAKE_KEYS.map(key=>[key,text(raw.take[key],COLLECTED_LIMITS.text,`${field}.take.${key}`)]));
  if(!Array.isArray(raw.reviewers)||raw.reviewers.length>COLLECTED_LIMITS.reviewers)invalid(field+'.reviewers');
  const reviewers=raw.reviewers.map((who,i)=>name(who,COLLECTED_LIMITS.reviewer,`${field}.reviewers[${i}]`));
  const title=line(raw.title,COLLECTED_LIMITS.title,field+'.title').trim();
  if(!title)invalid(field+'.title');
  const row={id:itemId(raw.id,field+'.id'),title,url:collectedLink(raw.url,field+'.url',{required:true}),
    source:line(raw.source,COLLECTED_LIMITS.source,field+'.source'),
    collectedAt:day(raw.collectedAt,field+'.collectedAt'),firstSeenAt:day(raw.firstSeenAt,field+'.firstSeenAt'),
    facts,readme,take,reviewers,localPath:line(raw.localPath,COLLECTED_LIMITS.localPath,field+'.localPath')};
  if(Object.hasOwn(raw,'summary'))row.summary=text(raw.summary,COLLECTED_LIMITS.summary,field+'.summary');
  if(Object.hasOwn(raw,'foundBy')){
    if(!Array.isArray(raw.foundBy)||raw.foundBy.length>COLLECTED_LIMITS.foundBy)invalid(field+'.foundBy');
    row.foundBy=raw.foundBy.map((who,i)=>name(who,COLLECTED_LIMITS.finder,`${field}.foundBy[${i}]`));
  }
  if(Object.hasOwn(raw,'deadline'))row.deadline=day(raw.deadline,field+'.deadline');
  if(Object.hasOwn(raw,'screen'))row.screen=screenOf(raw.screen,field+'.screen');
  if(Object.hasOwn(raw,'group'))row.group=groupOf(raw.group,field+'.group');
  return row;
}
const canonical=value=>JSON.stringify(value,(_,entry)=>plain(entry)?Object.fromEntries(Object.keys(entry).sort().map(key=>[key,entry[key]])):entry);
const hashRows=rows=>createHash('sha256').update(canonical(rows)).digest('hex');
// 판단 문서의 열쇠: 칸 이름과 출처 열쇠의 해시. 출처 열쇠(주소 등)를 그대로 문서 id로 쓰지 않는다.
const decisionKey=(section,id)=>`${section}:${createHash('sha256').update(id).digest('hex').slice(0,40)}`;
// 「판단 전」에 세는 줄: 걸러짐 · 지남이 아닌 줄(2판 설계 6-8). screen이 없는 버전 1 꼴의 줄도 센다.
const waitsForDecision=row=>!['filtered','expired'].includes(row?.screen?.status);

// 수집 서버 소식 문서(설계 6-8 「수집 상태」). 모르는 열쇠는 받지 않는다. 시각은 UTC Z로 바꿔 둔다.
// lanes · quotas · outbox는 정해진 이름만 열쇠로 쓴다(빠진 열쇠는 괜찮다). 그 밖의 칸은 모두 있어야 한다.
export function collectedStatusDoc(raw){
  exactKeys(raw,STATUS_KEYS,STATUS_KEYS,'body');
  if(raw.version!==1)invalid('version');
  const limitOf=(value,max,field)=>{if(!Array.isArray(value)||value.length>max)invalid(field);return value;};
  if(!plain(raw.lanes)||Object.keys(raw.lanes).some(key=>!COLLECTED_LANES.includes(key)))invalid('lanes');
  const lanes=Object.fromEntries(COLLECTED_LANES.filter(key=>Object.hasOwn(raw.lanes,key)).map(key=>{
    const at=`lanes.${key}`,lane=exactKeys(raw.lanes[key],LANE_KEYS,LANE_KEYS,at);
    if(!COLLECTED_LANE_STATES.includes(lane.state))invalid(at+'.state');
    return [key,{state:lane.state,job:nullable(lane.job,value=>name(value,COLLECTED_LIMITS.statusId,at+'.job')),
      since:nullable(lane.since,value=>instantIso(value,at+'.since')),stopReason:nullable(lane.stopReason,value=>line(value,COLLECTED_LIMITS.stopReason,at+'.stopReason'))}];
  }));
  const jobs=limitOf(raw.jobs,COLLECTED_LIMITS.jobs,'jobs').map((job,i)=>{
    const at=`jobs[${i}]`;exactKeys(job,JOB_KEYS,JOB_KEYS,at);
    if(!COLLECTED_SECTIONS.includes(job.section))invalid(at+'.section');
    if(!COLLECTED_WHO.includes(job.who))invalid(at+'.who');
    if(!COLLECTED_RESULTS.includes(job.result))invalid(at+'.result');
    return {id:name(job.id,COLLECTED_LIMITS.statusId,at+'.id'),section:job.section,who:job.who,
      scheduledAt:instantIso(job.scheduledAt,at+'.scheduledAt'),deadlineAt:instantIso(job.deadlineAt,at+'.deadlineAt'),
      startedAt:nullable(job.startedAt,value=>instantIso(value,at+'.startedAt')),finishedAt:nullable(job.finishedAt,value=>instantIso(value,at+'.finishedAt')),
      result:job.result,newCards:count(job.newCards,at+'.newCards'),code:nullable(job.code,value=>name(value,COLLECTED_LIMITS.code,at+'.code'))};
  });
  if(!plain(raw.quotas)||Object.keys(raw.quotas).some(key=>!['gpt','grok','muse'].includes(key)))invalid('quotas');
  const quotas={};
  if(Object.hasOwn(raw.quotas,'gpt')){
    const gpt=exactKeys(raw.quotas.gpt,['weeklyUsedPct','at'],['weeklyUsedPct','at'],'quotas.gpt');
    quotas.gpt={weeklyUsedPct:nullable(gpt.weeklyUsedPct,value=>amount(value,'quotas.gpt.weeklyUsedPct')),at:nullable(gpt.at,value=>instantIso(value,'quotas.gpt.at'))};
  }
  if(Object.hasOwn(raw.quotas,'grok')){
    const grok=exactKeys(raw.quotas.grok,['billedUsd','at'],['billedUsd','at'],'quotas.grok');
    quotas.grok={billedUsd:nullable(grok.billedUsd,value=>amount(value,'quotas.grok.billedUsd')),at:nullable(grok.at,value=>instantIso(value,'quotas.grok.at'))};
  }
  // muse 줄(12-04): 구독 몫의 짧은 창과 주간 사용률(%). 계정별 자세한 몫은 서버에만 둔다.
  if(Object.hasOwn(raw.quotas,'muse')){
    const muse=exactKeys(raw.quotas.muse,['windowUsedPct','weeklyUsedPct','at'],['windowUsedPct','weeklyUsedPct','at'],'quotas.muse');
    quotas.muse={windowUsedPct:nullable(muse.windowUsedPct,value=>amount(value,'quotas.muse.windowUsedPct')),weeklyUsedPct:nullable(muse.weeklyUsedPct,value=>amount(value,'quotas.muse.weeklyUsedPct')),at:nullable(muse.at,value=>instantIso(value,'quotas.muse.at'))};
  }
  const screen=exactKeys(raw.screen,['pendingJudge','lastRunAt'],['pendingJudge','lastRunAt'],'screen');
  if(!plain(raw.outbox)||Object.keys(raw.outbox).some(key=>!COLLECTED_SECTIONS.includes(key)))invalid('outbox');
  const outbox=Object.fromEntries(COLLECTED_SECTIONS.filter(key=>Object.hasOwn(raw.outbox,key)).map(key=>{
    const at=`outbox.${key}`,entry=exactKeys(raw.outbox[key],['pendingSince','lastOkAt','failures'],['pendingSince','lastOkAt','failures'],at);
    return [key,{pendingSince:nullable(entry.pendingSince,value=>instantIso(value,at+'.pendingSince')),lastOkAt:nullable(entry.lastOkAt,value=>instantIso(value,at+'.lastOkAt')),failures:count(entry.failures,at+'.failures')}];
  }));
  const alerts=limitOf(raw.alerts,COLLECTED_LIMITS.alerts,'alerts').map((alert,i)=>{
    const at=`alerts[${i}]`;exactKeys(alert,['code','at','detail'],['code','at','detail'],at);
    return {code:name(alert.code,COLLECTED_LIMITS.code,at+'.code'),at:instantIso(alert.at,at+'.at'),detail:line(alert.detail,COLLECTED_LIMITS.alertDetail,at+'.detail')};
  });
  return {version:1,generatedAt:instantIso(raw.generatedAt,'generatedAt'),lanes,jobs,quotas,
    screen:{pendingJudge:count(screen.pendingJudge,'screen.pendingJudge'),lastRunAt:nullable(screen.lastRunAt,value=>instantIso(value,'screen.lastRunAt'))},outbox,alerts};
}

// 공모 지도(2026-12-07): 자동화 서버가 하루 세 번 올리는 「지금 할 만한 공모 추천 · 진행 현황 · 낼 수 있는 공모」 한 판.
// 판은 하나(id 'latest')만 두고 통째로 바꾼다. 모르는 열쇠는 받지 않고, 링크는 http · https만, 글은 한 줄 · 길이 한도를 지킨다.
export const COLLECTED_MAP_KEYS=Object.freeze(['version','generatedAt','asOf','today','summary','topPicks','board','open']);
export const COLLECTED_MAP_SUMMARY=Object.freeze(['prep','wait','win','end','overdue','open','aiVideo','shift','recommended']);
export const COLLECTED_MAP_PICK_TRACKS=Object.freeze(['AI 영상','SHIFT · AI']);
export const COLLECTED_MAP_TRACKS=Object.freeze(['AI 영상','SHIFT · AI','영상','기타 공모']);
export const COLLECTED_MAP_STAGES=Object.freeze(['준비 중','결과 기다림','선정','안 됨','접음']);
export const COLLECTED_MAP_ELIGIBILITY=Object.freeze(['됨','확인 필요','확인 전']);
export const COLLECTED_MAP_LIMITS=Object.freeze({topPicks:10,board:300,open:500,reasons:12,reason:80,foundBy:6,finder:24,summaryCount:100000,
  prizeManwon:10000000,awardCount:100000,entryLimit:1000});
const MAP_PICK_KEYS=['id','name','fullName','track','deadline','deadlineText','url','score','reasons','summary','prizeManwon','awardCount','participationReward','eligibility','urgent'];
const MAP_BOARD_KEYS=['id','name','fullName','stage','kind','aiVideo','deadline','owner','result','next'];
const MAP_OPEN_KEYS=['id','name','fullName','track','deadline','deadlineText','url','unverified','eligibility','foundBy','score','recommended','urgent','reasons','basis',
  'paidToolRequired','onsiteRequired','prizeManwon','awardCount','participationReward','entryLimit'];
const MAP_OPEN_OPTIONAL=['deadlineChanged','paidToolQuote'];
const flag=(value,field)=>{if(typeof value!=='boolean')invalid(field);return value;};
const oneOf=(value,list,field)=>{if(!list.includes(value))invalid(field);return value;};
const dayOrEmpty=(value,field)=>value===''?'':day(value,field);
// 진행 판의 마감: 빈 글, 날짜, 날짜와 시:분(T 또는 빈칸으로 잇는다)
function boardDeadline(value,field){
  if(value==='')return '';
  line(value,16,field);
  const m=/^(\d{4}-\d\d-\d\d)(?:[T ]([01]\d|2[0-3]):[0-5]\d)?$/.exec(value);
  if(!m||!realDay(m[1]))invalid(field);
  return value;
}
function mapList(value,max,field){if(!Array.isArray(value)||value.length>max)invalid(field);return value;}
const mapReasons=(value,field)=>mapList(value,COLLECTED_MAP_LIMITS.reasons,field).map((reason,i)=>line(reason,COLLECTED_MAP_LIMITS.reason,`${field}[${i}]`));
const mapNote=(value,field)=>nullable(value,raw=>{exactKeys(raw,['date','text'],['date','text'],field);return {date:dayOrEmpty(raw.date,field+'.date'),text:line(raw.text,200,field+'.text')};});
const mapPrize=(value,field)=>nullable(value,raw=>count(raw,field,{max:COLLECTED_MAP_LIMITS.prizeManwon}));
const mapAwards=(value,field)=>nullable(value,raw=>count(raw,field,{min:1,max:COLLECTED_MAP_LIMITS.awardCount}));
function uniqueIds(items,field){const seen=new Set();for(const item of items){if(seen.has(item.id))invalid(field+'.id');seen.add(item.id);}}
// 공모 지도 판 검사(순수 함수). now는 앞선 시각 한도를 재는 지금(밀리초)이다. 돌려주는 것은 정리한 판이다(generatedAt은 UTC Z).
export function contestMapDoc(raw,{now=Date.now()}={}){
  exactKeys(raw,COLLECTED_MAP_KEYS,COLLECTED_MAP_KEYS,'body');
  if(raw.version!==1)invalid('version');
  const generated=isoTime(raw.generatedAt,'generatedAt');
  if(generated>now+COLLECTED_LIMITS.futureSkewMs)invalid('generatedAt');
  const asOf=name(raw.asOf,40,'asOf');
  const today=day(raw.today,'today');
  exactKeys(raw.summary,COLLECTED_MAP_SUMMARY,COLLECTED_MAP_SUMMARY,'summary');
  const summary=Object.fromEntries(COLLECTED_MAP_SUMMARY.map(key=>[key,count(raw.summary[key],'summary.'+key,{max:COLLECTED_MAP_LIMITS.summaryCount})]));
  const topPicks=mapList(raw.topPicks,COLLECTED_MAP_LIMITS.topPicks,'topPicks').map((pick,i)=>{
    const at=`topPicks[${i}]`;exactKeys(pick,MAP_PICK_KEYS,MAP_PICK_KEYS,at);
    return {id:itemId(pick.id,at+'.id'),name:name(pick.name,200,at+'.name'),fullName:line(pick.fullName,240,at+'.fullName'),track:oneOf(pick.track,COLLECTED_MAP_PICK_TRACKS,at+'.track'),
      deadline:dayOrEmpty(pick.deadline,at+'.deadline'),deadlineText:line(pick.deadlineText,60,at+'.deadlineText'),url:collectedLink(pick.url,at+'.url'),
      score:count(pick.score,at+'.score',{max:100}),reasons:mapReasons(pick.reasons,at+'.reasons'),summary:line(pick.summary,240,at+'.summary'),
      prizeManwon:mapPrize(pick.prizeManwon,at+'.prizeManwon'),awardCount:mapAwards(pick.awardCount,at+'.awardCount'),
      participationReward:flag(pick.participationReward,at+'.participationReward'),eligibility:line(pick.eligibility,20,at+'.eligibility'),urgent:flag(pick.urgent,at+'.urgent')};
  });
  const board=mapList(raw.board,COLLECTED_MAP_LIMITS.board,'board').map((item,i)=>{
    const at=`board[${i}]`;exactKeys(item,MAP_BOARD_KEYS,MAP_BOARD_KEYS,at);
    return {id:itemId(item.id,at+'.id'),name:name(item.name,200,at+'.name'),fullName:line(item.fullName,240,at+'.fullName'),stage:oneOf(item.stage,COLLECTED_MAP_STAGES,at+'.stage'),
      kind:line(item.kind,40,at+'.kind'),aiVideo:flag(item.aiVideo,at+'.aiVideo'),deadline:boardDeadline(item.deadline,at+'.deadline'),owner:line(item.owner,120,at+'.owner'),
      result:mapNote(item.result,at+'.result'),next:mapNote(item.next,at+'.next')};
  });
  uniqueIds(board,'board');
  const open=mapList(raw.open,COLLECTED_MAP_LIMITS.open,'open').map((item,i)=>{
    const at=`open[${i}]`;exactKeys(item,[...MAP_OPEN_KEYS,...MAP_OPEN_OPTIONAL],MAP_OPEN_KEYS,at);
    const out={id:itemId(item.id,at+'.id'),name:name(item.name,200,at+'.name'),fullName:line(item.fullName,240,at+'.fullName'),track:oneOf(item.track,COLLECTED_MAP_TRACKS,at+'.track'),
      deadline:dayOrEmpty(item.deadline,at+'.deadline'),deadlineText:line(item.deadlineText,60,at+'.deadlineText'),url:collectedLink(item.url,at+'.url'),
      unverified:flag(item.unverified,at+'.unverified'),eligibility:oneOf(item.eligibility,COLLECTED_MAP_ELIGIBILITY,at+'.eligibility'),
      foundBy:mapList(item.foundBy,COLLECTED_MAP_LIMITS.foundBy,at+'.foundBy').map((who,j)=>line(who,COLLECTED_MAP_LIMITS.finder,`${at}.foundBy[${j}]`)),
      score:count(item.score,at+'.score',{max:100}),recommended:flag(item.recommended,at+'.recommended'),urgent:flag(item.urgent,at+'.urgent'),
      reasons:mapReasons(item.reasons,at+'.reasons'),basis:text(item.basis,600,at+'.basis'),
      paidToolRequired:flag(item.paidToolRequired,at+'.paidToolRequired'),onsiteRequired:flag(item.onsiteRequired,at+'.onsiteRequired'),
      prizeManwon:mapPrize(item.prizeManwon,at+'.prizeManwon'),awardCount:mapAwards(item.awardCount,at+'.awardCount'),
      participationReward:flag(item.participationReward,at+'.participationReward'),entryLimit:nullable(item.entryLimit,value=>count(value,at+'.entryLimit',{min:1,max:COLLECTED_MAP_LIMITS.entryLimit}))};
    if(Object.hasOwn(item,'deadlineChanged'))out.deadlineChanged=line(item.deadlineChanged,120,at+'.deadlineChanged');
    if(Object.hasOwn(item,'paidToolQuote'))out.paidToolQuote=line(item.paidToolQuote,240,at+'.paidToolQuote');
    return out;
  });
  uniqueIds(open,'open');
  return {version:1,generatedAt:new Date(generated).toISOString(),asOf,today,summary,topPicks,board,open};
}

// 수집 서버 올리기 토큰 설정. 토큰 원문은 서버에 두지 않고 sha256(64자리 hex)만 둔다. 해시가 없거나 꼴이 틀리면 토큰 길 셋이 모두 꺼진다(404).
// 칸 목록(쉼표)은 이 토큰이 올리고 판단을 읽을 수 있는 칸이다. 모르는 칸 이름은 버린다.
export function collectedPushConfig({tokenSha256,sections}={}){
  const hash=typeof tokenSha256==='string'?tokenSha256.trim().toLowerCase():'';
  const list=String(sections??'').split(',').map(item=>item.trim()).filter(item=>COLLECTED_SECTIONS.includes(item));
  return Object.freeze({hash:/^[0-9a-f]{64}$/.test(hash)?hash:null,sections:Object.freeze([...new Set(list)])});
}
const PUSH_OFF=Object.freeze({hash:null,sections:Object.freeze([])});
// 토큰 길 설정 파일(자료 폴더의 collected-push.json)의 꼴. 정확히 이 세 열쇠이고, 해시는 소문자 64자리, 칸은 일곱 가운데 겹침 없이.
export const COLLECTED_PUSH_FILE='collected-push.json';
export const COLLECTED_PUSH_FILE_BYTES=64*1024;
export function collectedPushFileDoc(raw){
  const wrong=field=>Object.assign(collectedError('수집 서버 토큰 설정 파일의 꼴이 틀렸어요.',500,'SYNK_COLLECTED_PUSH_FILE'),{field});
  if(!plain(raw)||Object.keys(raw).length!==3||!['version','tokenSha256','sections'].every(key=>Object.hasOwn(raw,key)))throw wrong('keys');
  if(raw.version!==1)throw wrong('version');
  if(typeof raw.tokenSha256!=='string'||!/^[0-9a-f]{64}$/.test(raw.tokenSha256))throw wrong('tokenSha256');
  if(!Array.isArray(raw.sections)||raw.sections.some(item=>!COLLECTED_SECTIONS.includes(item))||new Set(raw.sections).size!==raw.sections.length)throw wrong('sections');
  return Object.freeze({hash:raw.tokenSha256,sections:Object.freeze([...raw.sections])});
}
// 일반 파일만 연다(심볼릭 링크는 lstat에서, 여는 사이에 바뀐 것은 O_NOFOLLOW와 fstat에서 거절). 64KB를 넘으면 읽지 않는다.
// lstat 뒤에 쓰는 쪽이 없는 FIFO로 바뀌면 보통 열기는 쓰는 쪽을 기다리며 서버 전체를 세우므로 O_NONBLOCK으로 바로 열고 fstat에서 거절한다(GPT collect-server-backend b GA2).
// 일반 파일 읽기에는 O_NONBLOCK이 아무 일도 하지 않는다. Windows에는 이 표시와 FIFO가 없다.
function readPushFile(file){
  const fd=openSync(file,FS.O_RDONLY|(FS.O_NOFOLLOW||0)|(FS.O_NONBLOCK||0));
  try{
    const stat=fstatSync(fd);
    if(!stat.isFile())throw Object.assign(new Error('not regular'),{reason:'NOT_REGULAR'});
    const buffer=Buffer.alloc(COLLECTED_PUSH_FILE_BYTES+1);
    let length=0,read;
    while(length<buffer.length&&(read=readSync(fd,buffer,length,buffer.length-length,null))>0)length+=read;
    if(length>COLLECTED_PUSH_FILE_BYTES)throw Object.assign(new Error('too big'),{reason:'TOO_BIG'});
    // TextDecoder가 맨 앞의 BOM을 떼어 준다(ignoreBOM 기본값)
    return new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,length));
  }finally{closeSync(fd);}
}
// 판에 실려 나가는 수집 서버 토큰 설정(2026-12-03). 해시만 담는다: 토큰 원문은 수집 서버 /etc/synk-collect/push.token(root 0600)에만 있고,
// 원문은 무작위 32바이트(약 238비트)라 해시에서 되찾을 수 없다. 토큰을 바꾸면 이 줄을 고쳐 판을 올리거나, 자료 폴더에 collected-push.json을 둔다.
export const COLLECTED_PUSH_BUNDLED=Object.freeze({version:1,tokenSha256:'5e86b22e7b752d86be02d0ec645503873a60735a1071e826966930aa034b69ff',
  sections:Object.freeze(['contest','content','info','benchmark','lecturer'])});
// 토큰 길 설정을 어디서 읽는가(2판). 환경변수 둘 가운데 하나라도 값이 있으면 그것만 쓴다(시험 · 다른 배치).
// 없으면 file(서버는 앱이 실제로 연 저장소 폴더의 collected-push.json, collectedPushPlace)을 읽는다. 파일 번호(ino) · 크기 · 고친 때(mtime) ·
// 바뀐 때(ctime) · 권한 · 주인이 바뀌었을 때만 다시 읽어, 서버를 다시 켜지 않고 토큰을 바꿀 수 있다. 권한을 거두거나 고친 때를 그대로 두고
// 덮어써도 ctime이 바뀌어 다시 읽는다(GPT collect-server-backend GA2). 꼴이 틀리면 꺼짐과 서버 기록 한 줄(값은 적지 않는다).
// 파일이 없으면 bundled가 참일 때 판에 실린 설정(COLLECTED_PUSH_BUNDLED)을, 아니면 꺼짐(404)을 쓴다.
export function collectedPushSource({env={},file,bundled=false,log=()=>{}}={}){
  const named=key=>typeof env?.[key]==='string'&&env[key].trim()!=='';
  if(named('SYNK_COLLECTED_PUSH_TOKEN_SHA256')||named('SYNK_COLLECTED_PUSH_SECTIONS')){
    const fixed=collectedPushConfig({tokenSha256:env.SYNK_COLLECTED_PUSH_TOKEN_SHA256,sections:env.SYNK_COLLECTED_PUSH_SECTIONS});
    return ()=>fixed;
  }
  const standby=bundled===true?collectedPushFileDoc(COLLECTED_PUSH_BUNDLED):PUSH_OFF;
  if(typeof file!=='string'||!file)return ()=>standby;
  let seen='',config=PUSH_OFF;
  const off=(stamp,line)=>{seen=stamp;config=PUSH_OFF;if(line)log(line);return config;};
  return function currentPushConfig(){
    let stat;
    try{stat=lstatSync(file,{bigint:true});}
    catch(error){
      const code=String(error?.code||'ERROR');
      if(`missing:${code}`===seen)return config;
      // 파일이 없으면 판에 실린 설정(있을 때) 또는 꺼짐이다(기록 없이)
      if(code==='ENOENT'){seen='missing:ENOENT';config=standby;return config;}
      return off(`missing:${code}`,`SYNK_COLLECTED_PUSH_FILE_UNREADABLE ${code}`);
    }
    const stamp=`${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}:${stat.mode}:${stat.uid}:${stat.gid}`;
    if(stamp===seen)return config;
    if(!stat.isFile())return off(stamp,'SYNK_COLLECTED_PUSH_FILE_NOT_REGULAR');
    if(stat.size>BigInt(COLLECTED_PUSH_FILE_BYTES))return off(stamp,'SYNK_COLLECTED_PUSH_FILE_TOO_BIG');
    let text;
    try{text=readPushFile(file);}catch(error){return off(stamp,`SYNK_COLLECTED_PUSH_FILE_${error?.reason||'UNREADABLE'}${error?.reason?'':' '+String(error?.code||'ERROR')}`);}
    let doc;
    try{doc=JSON.parse(text);}catch{return off(stamp,'SYNK_COLLECTED_PUSH_FILE_INVALID json');}
    try{config=collectedPushFileDoc(doc);seen=stamp;return config;}
    catch(error){return off(stamp,`SYNK_COLLECTED_PUSH_FILE_INVALID ${error?.field||'keys'}`);}
  };
}
// 토큰 길 설정의 자리는 앱이 실제로 연 저장소 폴더로 정한다(GPT collect-server-backend b GB1). 설정 파일은 그 폴더의 collected-push.json이고,
// 판에 실린 해시는 운영 컨테이너 표시 둘(NODE_ENV=production · SYNK_COMPANY_DATA=/data, Dockerfile과 deploy/compose.yaml)이 모두 있고
// 실제로 연 저장소도 /data일 때만 쓴다. 표시가 하나뿐이거나 다른 저장소를 열었으면 쓰지 않는다. 폴더를 모르면 꺼짐(404)이다.
export function collectedPushPlace({env={},dataDir,log}={}){
  const folder=typeof dataDir==='string'&&dataDir!==''?resolve(dataDir):null;
  const markers=env?.NODE_ENV==='production'&&env?.SYNK_COMPANY_DATA==='/data';
  return {env,file:folder?join(folder,COLLECTED_PUSH_FILE):undefined,bundled:Boolean(folder)&&markers&&folder===resolve('/data'),log};
}
// 서비스가 받는 push 설정: 읽는 함수, {env, dataDir, log}(서버: 실제로 연 저장소 폴더), {env, file, bundled, log}(시험), 또는 고정 값 {tokenSha256, sections}(시험)
function pushReader(setting){
  if(typeof setting==='function')return setting;
  if(plain(setting)&&Object.hasOwn(setting,'dataDir'))return collectedPushSource(collectedPushPlace(setting));
  if(plain(setting)&&(Object.hasOwn(setting,'env')||Object.hasOwn(setting,'file')))return collectedPushSource(setting);
  const fixed=collectedPushConfig(plain(setting)?setting:{});
  return ()=>fixed;
}

// 솔리오 디자인부 공동 템플릿(2026-12-08, docs/설계_솔리오_디자인부_공동템플릿_20261208.md 4·5절)과 함께 쓰는 원장 이름과 도우미.
// 템플릿 원장 · 삭제 출처 원장 · 카탈로그 메타는 design-templates.mjs가 쓰고, 여기서는 「안 씀」 판단과 판 올리기가 같은 트랜잭션에서
// 메타의 exclusionsSeq를 올리고 삭제 출처를 읽는 데만 쓴다. collectedDecisions는 사람 판단 전용으로 남는다.
export const DESIGN_TEMPLATE_KINDS=Object.freeze({meta:'designTemplateMeta',items:'designTemplateItems',idempotency:'designTemplateIdempotency',deleted:'designDeletedSources'});
export const DESIGN_META_ID='catalog';
const sha256Hex=value=>createHash('sha256').update(value).digest('hex');
// 삭제 출처 문서 열쇠: sha256(sourceId) 앞 40자리, 수집함 승격 템플릿 열쇠: tpl_ + 앞 16자리
export const designSourceKey=sourceId=>sha256Hex(sourceId).slice(0,40);
export const designTemplateIdOf=sourceId=>`tpl_${sha256Hex(sourceId).slice(0,16)}`;
export function designMetaOf(store){
  const doc=store.get(DESIGN_TEMPLATE_KINDS.meta,DESIGN_META_ID);
  const int=value=>Number.isSafeInteger(value)&&value>=0?value:0;
  return {version:1,nextSeq:int(doc?.nextSeq),exclusionsSeq:int(doc?.exclusionsSeq),recentPurgedFloorSeq:int(doc?.recentPurgedFloorSeq),
    recentPurged:Array.isArray(doc?.recentPurged)?doc.recentPurged.filter(item=>typeof item?.sourceId==='string'&&Number.isSafeInteger(item.seq)):[],
    catalogRevision:int(doc?.catalogRevision),updatedAt:typeof doc?.updatedAt==='string'?doc.updatedAt:null,publishedCount:int(doc?.publishedCount),pinnedCount:int(doc?.pinnedCount),
    catalogBytes:int(doc?.catalogBytes),catalogHash:typeof doc?.catalogHash==='string'?doc.catalogHash:null,etag:typeof doc?.etag==='string'?doc.etag:null};
}
export const putDesignMeta=(store,meta)=>store.put(DESIGN_TEMPLATE_KINDS.meta,DESIGN_META_ID,meta);
// 재수집 차단 중인(active === true) 출처 id 전부. 날짜로 자르지 않는다.
export const designActiveDeletedIds=store=>store.all(DESIGN_TEMPLATE_KINDS.deleted).filter(doc=>doc?.active===true&&typeof doc.sourceId==='string').map(doc=>doc.sourceId);

// 세션이 아직 살아 있는지(서버 토큰 표에 그 해시의 로그인 세션이 남았는지). 읽지 못하면 살아 있다고 본다(막는 쪽으로).
function storeSessionAlive(store){
  return (hash,at)=>{try{return Boolean(store.db.prepare("SELECT 1 FROM tokens WHERE hash=? AND purpose='session' AND expiresAt>?").get(hash,at));}catch{return true;}};
}

export function createCollectedService({store,clock=()=>Date.now(),sessionAlive=storeSessionAlive(store),push:pushSetting={}}){
  // 토큰 길 설정은 부를 때마다 지금 값을 받는다(파일이면 바뀌었을 때만 다시 읽는다)
  const pushNow=pushReader(pushSetting);
  const nowMs=()=>{const value=clock();const ms=typeof value==='number'?value:Date.parse(value);if(!Number.isFinite(ms))throw collectedError('서버 시각을 읽지 못했어요.',500,'SYNK_COLLECTED_CLOCK');return ms;};
  const iso=ms=>new Date(ms).toISOString();
  function admin(user){
    if(!user)throw collectedError('먼저 로그인해 주세요.',401,'SYNK_COLLECTED_LOGIN');
    if(user.role!=='admin')throw collectedError('관리자만 볼 수 있어요.',403,'SYNK_COLLECTED_ADMIN');
  }
  // 올리는 쪽(PC 수집 도구)의 로그인 세션은 판단을 쓰지 못한다 — 도구가 「안 씀」으로 추천을 조용히 묻지 못하게(Fable P1-1).
  // PC 도구는 유호님 관리자 계정(작업실 자동화 자격)으로 들어오므로 계정이 아니라 세션으로 가른다(공유한 게시물 11-17과 같은 규칙).
  const sessionOf=ctx=>{const value=ctx?.session;if(typeof value!=='string'||!value)throw collectedError('로그인 상태를 다시 확인해 주세요.',401,'SYNK_COLLECTED_LOGIN');return value;};
  // 세션의 종류는 첫 행동으로 굳는다(Fable 설계 검토 12-01 「다시 설계(줄이는 쪽)」). 판을 올린 세션(pushers)은 판단을 쓰지 못하고,
  // 판단을 쓴 세션(deciders)은 판을 올리지 못한다. 그래서 「올리기 전에 쓴 판단」이라는 경우가 없다. 두 목록 모두 세션이 끝나는 때와
  // 그때부터 8일 가운데 이른 때까지 두고, 끝난 세션은 등록할 때 뺀다. 같은 계정의 다른 세션 둘로 판단하고 올리는 것은 가를 수 없다(COLLECTED.md 「한계」).
  const listOf=id=>(store.get(COLLECTED_KINDS.snapshot,id)?.sessions||[]).filter(item=>typeof item?.hash==='string'&&Date.parse(item.until)>nowMs());
  const inList=(id,hash)=>Boolean(hash)&&listOf(id).some(item=>item.hash===hash);
  const isPusher=hash=>inList(PUSHERS_ID,hash);
  function enrollIn(id,ctx,fullMessage,fullCode){
    const hash=sessionOf(ctx),now=nowMs(),expires=Date.parse(ctx.expiresAt);
    const until=iso(Math.min(Number.isFinite(expires)?expires:Infinity,now+COLLECTED_LIMITS.pusherSessionMs));
    const kept=listOf(id).filter(item=>item.hash!==hash&&sessionAlive(item.hash,iso(now)));
    if(kept.length>=COLLECTED_LIMITS.pushers)throw collectedError(fullMessage,403,fullCode);
    kept.push({hash,until,at:iso(now)});
    store.put(COLLECTED_KINDS.snapshot,id,{sessions:kept});
  }
  const snapshotOf=section=>store.get(COLLECTED_KINDS.snapshot,section);
    // 판단으로 읽는 것은 지금 상태 값이 있는 문서뿐이다 — 꼴이 다른 문서는 요약 · 화면 · PC 답 · 상한 어디에도 세지 않는다(GPT collected-backend d GA1 · GA4)
  const decisionsOf=section=>store.all(COLLECTED_KINDS.decision).filter(item=>item.section===section&&COLLECTED_STATUSES.includes(item.status));
  const decisionView=item=>item?{status:item.status,note:item.note,decidedAt:item.decidedAt}:null;
  // 수집 서버가 받아 가는 판단: 메모와 판단한 때까지(「안 씀」 까닭 단추의 글이 메모로 온다)
  const decisionsWithNotes=section=>decisionsOf(section).map(item=>({id:item.id,status:item.status,note:typeof item.note==='string'?item.note:'',decidedAt:typeof item.decidedAt==='string'?item.decidedAt:null}));

  // 칸 목록과 칸마다의 수(서랍 · 머리에 쓰는 요약). 판단 전 줄 수는 판단이 없고 걸러짐 · 지남이 아닌 줄이다.
  // 수집 서버 소식 문서가 있으면 받은 때와 함께 싣는다(칸 머리의 「수집 상태」).
  // 디자인 참고 칸에서 삭제(재수집 차단)된 줄은 판단 전 수에 세지 않는다. 삭제 출처 원장은 design 칸을 셀 때만 한 번 읽는다(설계 5.2).
  const deletedOf=section=>section==='design'?new Set(designActiveDeletedIds(store)):null;
  // 판단 전 수: 판단도 없고 걸러짐 · 지남도 아닌 줄 가운데 삭제(재수집 차단)되지 않은 줄. 그런 줄이 하나도 없으면(빈 판 · 모두 판단함)
  // 차단 원장(최대 3,300건)을 읽지 않고 0이다(GPT 6.2 SOL MAX GB3).
  const undecidedOf=(section,rows,decided)=>{
    const waiting=rows.filter(row=>!decided?.has(row.id)&&waitsForDecision(row));
    if(!waiting.length)return 0;
    const deleted=deletedOf(section);
    return deleted?waiting.filter(row=>!deleted.has(row.id)).length:waiting.length;
  };
  function sections(user){
    admin(user);
    return {sections:COLLECTED_SECTIONS.map(section=>{
      const current=snapshotOf(section),rows=current?.rows||[],decided=new Set(decisionsOf(section).map(item=>item.id));
      return {section,label:COLLECTED_LABELS[section],ready:Boolean(current),generatedAt:current?.generatedAt||null,receivedAt:current?.receivedAt||null,
        count:rows.length,undecided:undecidedOf(section,rows,decided)};
    }),status:store.get(COLLECTED_KINDS.status,STATUS_ID)||null};
  }

  // 디자인 참고 줄에 붙이는 공동 템플릿 요약(설계 5.2): 결정론적 tpl_<hash> 문서가 있으면 상태 · 고정 · 판 번호만
  function curationIndex(){
    const map=new Map();
    for(const doc of store.all(DESIGN_TEMPLATE_KINDS.items))if(typeof doc?.sourceId==='string'&&doc.id===designTemplateIdOf(doc.sourceId))
      map.set(doc.sourceId,{id:doc.id,status:doc.status,pinned:doc.pinned===true,pinOrder:Number.isSafeInteger(doc.pinOrder)?doc.pinOrder:null,revision:doc.revision,publishedAt:doc.publishedAt||null});
    return map;
  }
  function view(user,section,ctx){
    admin(user);collectedSection(section);
    const current=snapshotOf(section),decided=new Map(decisionsOf(section).map(item=>[item.id,item]));
    const canDecide=Boolean(current)&&typeof ctx?.session==='string'&&Boolean(ctx.session)&&!isPusher(ctx.session);
    // 공동 템플릿 요약(미공개 초안 id · 상태 · 판 번호)은 판단할 수 있는 브라우저 관리자 세션에만 싣는다.
    // 판을 올린 자동화 세션(pusher)에는 curation을 null로 내린다(GPT 6.2 SOL MAX GB1). 삭제 여부는 수집 도구도 선조회로 아는 값이라 그대로 싣는다.
    const deleted=deletedOf(section),curation=section==='design'&&canDecide?curationIndex():null;
    const rows=(current?.rows||[]).map(row=>({...row,decision:decisionView(decided.get(row.id)),...(section==='design'?{curation:curation?.get(row.id)||null,deleted:deleted.has(row.id)}:{})}));
    return {section,label:COLLECTED_LABELS[section],ready:Boolean(current),generatedAt:current?.generatedAt||null,receivedAt:current?.receivedAt||null,
      canDecide,rows};
  }

  // 사람의 판단. status ''는 판단을 지운다. 판에 있는 줄만 고를 수 있다(지우기는 판 밖 줄도 된다).
  // 지난 판단은 줄이 판 밖으로 나가도 남는다 — 「안 씀」을 다시 추천하지 않게.
  function decide(user,section,input,ctx){
    admin(user);collectedSection(section);
    const hash=sessionOf(ctx);
    exactKeys(input,['id','status','note','expectedDecidedAt'],['id','status'],'body');
    const id=itemId(input.id,'id');
    if(input.status!==''&&!COLLECTED_STATUSES.includes(input.status))invalid('status');
    const note=Object.hasOwn(input,'note')?text(input.note,COLLECTED_LIMITS.note,'note').trim():'';
    // expectedDecidedAt(화면이 본 판단 시각, 판단 전이면 null)이 오면 지금 저장된 판단 시각과 같을 때만 바꾼다 — 두 화면이 엇갈려 덮지 않게(GPT 5pillars-wire GA1).
    // 보내지 않는 기존 호출은 그대로 덮어쓴다.
    const checkExpected=Object.hasOwn(input,'expectedDecidedAt');
    const expected=!checkExpected||input.expectedDecidedAt===null?null:isoTime(input.expectedDecidedAt,'expectedDecidedAt');
    store.transaction(()=>{
      if(isPusher(hash))throw collectedError('수집 자료를 올리는 자동화 연결로는 고를 수 없어요.',403,'SYNK_COLLECTED_PUSHER');
      // 공동 템플릿에서 삭제한 디자인 참고 줄의 판단은 저장 · 수정 · 지우기 모두 막는다 — 삭제 직전에 열어 둔 탭이 사람 메모를 건드리지 못하게(설계 5.2)
      if(section==='design'&&store.get(DESIGN_TEMPLATE_KINDS.deleted,designSourceKey(id))?.active===true)throw collectedError('솔리오 디자인부 제공에서 삭제한 항목이에요. 되살린 뒤 다시 골라 주세요.',409,'SYNK_DESIGN_TPL_DELETED');
      const key=decisionKey(section,id),prev=store.get(COLLECTED_KINDS.decision,key);
      if(checkExpected){
        // 밀리초를 생략한 같은 시각도 같은 때로 본다(rsi-health와 같은 비교)
        const stored=Boolean(prev)&&COLLECTED_STATUSES.includes(prev.status),at=stored?Date.parse(prev.decidedAt):null;
        if(!(expected===null?!stored:stored&&Number.isFinite(at)&&at===expected))throw collectedError('다른 화면에서 판단이 바뀌었어요. 새로 고침한 뒤 다시 골라 주세요.',409,'SYNK_COLLECTED_DECISION_CHANGED');
      }
      if(input.status!==''&&!(snapshotOf(section)?.rows||[]).some(row=>row.id===id))throw collectedError('목록이 바뀌었어요. 새로 고침한 뒤 다시 골라 주세요.',409,'SYNK_COLLECTED_ROW_CHANGED');
      if(input.status!==''&&!prev&&decisionsOf(section).length>=COLLECTED_LIMITS.decisions)throw collectedError('이 칸의 판단이 너무 많아요. 서버 담당에게 알려 주세요.',409,'SYNK_COLLECTED_DECISIONS_FULL');
      // 이 세션은 이제 판단한 세션이다 — 판을 올리지 못한다(지우기도 판단이다)
      enrollIn(DECIDERS_ID,ctx,'판단을 남기는 연결이 너무 많이 남아 있어요. 서버 담당에게 알려 주세요.','SYNK_COLLECTED_DECIDERS_FULL');
      if(input.status==='')store.remove(COLLECTED_KINDS.decision,key);
      else store.put(COLLECTED_KINDS.decision,key,{section,id,status:input.status,note,decidedAt:iso(nowMs()),decidedBy:user.id});
      // 디자인 참고의 「안 씀」 소속이 바뀌면(더하기 · 바꾸기 · 지우기) 수집 도구의 제외 목록 번호를 같은 트랜잭션에서 올린다(설계 4.2)
      if(section==='design'&&(COLLECTED_STATUSES.includes(prev?.status)&&prev.status==='안 씀')!==(input.status==='안 씀')){
        const meta=designMetaOf(store);meta.nextSeq+=1;meta.exclusionsSeq=meta.nextSeq;putDesignMeta(store,meta);
      }
    });
    return view(user,section,ctx);
  }

  // 판 꼴 검사(두 길 공통): 정확히 version · generatedAt · rows, 받는 버전, 앞선 시각 한도, 줄 수, 줄마다 검사, 같은 id 두 번 금지.
  function boardOf(input,{versions,time,maxRows}){
    exactKeys(input,['version','generatedAt','rows'],['version','generatedAt','rows'],'body');
    if(!versions.includes(input.version))invalid('version');
    const generated=time(input.generatedAt,'generatedAt'),now=nowMs();
    if(generated>now+COLLECTED_LIMITS.futureSkewMs)invalid('generatedAt');
    if(!Array.isArray(input.rows)||input.rows.length>maxRows)invalid('rows');
    const rows=input.rows.map((row,index)=>collectedRow(row,index,{version:input.version})),seen=new Set();
    for(const row of rows){if(seen.has(row.id))invalid('rows.id');seen.add(row.id);}
    return {version:input.version,generated,now,rows,contentHash:hashRows(rows)};
  }
  // 판 갈아 끼우기(트랜잭션 안에서 부른다). 겹친 두 실행에서 늦게 읽은 쪽이 먼저 온 판을 덮지 않게, 더 오래된 판은 받지 않는다.
  // 같은 시각인데 내용이 다른 판도 받지 않는다 — 앞 판을 다시 보내 뒤 판을 덮는 길을 막는다(GPT collected-backend GA2).
  // contentHash는 처리 뒤 그 칸에 서 있는 판의 해시다.
  function storeBoard(section,board,receivedBy){
    const current=snapshotOf(section);
    const storedAt=current?Date.parse(current.generatedAt):-Infinity;
    const stale=storedAt>board.generated||storedAt===board.generated&&board.contentHash!==current.contentHash;
    let changed=false;
    if(!stale){
      changed=board.contentHash!==current?.contentHash;
      store.put(COLLECTED_KINDS.snapshot,section,{version:board.version,section,generatedAt:iso(board.generated),receivedAt:iso(board.now),receivedBy,contentHash:board.contentHash,rows:changed?board.rows:current.rows});
    }
    return {stored:!stale,changed,contentHash:stale?current.contentHash:board.contentHash};
  }

  // PC 수집 도구가 부른다(로그인 세션). 칸의 판을 통째로 갈아 끼우고, 그 칸의 판단을 모두 돌려준다(PC가 「안 씀」을 다시 추천하지 않게).
  // 버전 1 판만 받는다(지금 계약 그대로).
  // 디자인 참고 칸의 판 올리기는 expectedExclusionsSeq(제외 목록 번호)를 함께 받는다(설계 5.2 · 9절). 다른 칸에 보내면 400이다.
  function snapshot(user,section,input,ctx){
    admin(user);collectedSection(section);
    const hash=sessionOf(ctx);
    let expectedSeq;
    if(plain(input)&&Object.hasOwn(input,'expectedExclusionsSeq')){
      if(section!=='design')invalid('expectedExclusionsSeq');
      ({expectedExclusionsSeq:expectedSeq,...input}=input);
      if(!Number.isSafeInteger(expectedSeq)||expectedSeq<0)invalid('expectedExclusionsSeq');
    }
    const board=boardOf(input,{versions:[1],time:isoTime,maxRows:COLLECTED_LIMITS.rows});
    const result=store.transaction(()=>{
      // 수집 서버가 2판을 올린 칸은 1판으로 덮지 않는다 — 넘기기 전에 시작한 PC 회차가 늦게 끝나도 2판 카드가 남게(GPT collect-server-backend GA1)
      if((snapshotOf(section)?.version??1)>=COLLECTED_PUSH_VERSION)throw collectedError('이 칸은 수집 서버가 올리는 칸이에요. PC 수집 도구의 목록에서 빼 주세요.',403,'SYNK_COLLECTED_SERVER_SECTION');
      if(inList(DECIDERS_ID,hash))throw collectedError('판단을 남긴 연결로는 수집 자료를 올릴 수 없어요. 새로 로그인해 올려 주세요.',403,'SYNK_COLLECTED_DECIDER');
      // 판을 올리는 세션은 자동화 연결이다 — 올린 판이 옛 판이라 받지 않아도 등록한다.
      enrollIn(PUSHERS_ID,ctx,'수집 자료를 올리는 연결이 너무 많이 남아 있어요. 서버 담당에게 알려 주세요.','SYNK_COLLECTED_PUSHERS_FULL');
      if(section!=='design'){
        const {stored,changed}=storeBoard(section,board,user.id);
        return {stored,changed,decisions:decisionsOf(section).map(item=>({id:item.id,status:item.status}))};
      }
      // 제외 목록 번호를 빠뜨렸거나 그사이 바뀌었으면 판을 커밋하지 않고 최신 제외 목록을 돌려준다(자동화 등록은 남긴다).
      const exclusions=designExclusions();
      if(expectedSeq!==exclusions.exclusionsSeq)return {stale:true,exclusions};
      const {stored,changed}=storeBoard(section,board,user.id);
      return {stored,changed,decisions:decisionsOf(section).map(item=>({id:item.id,status:item.status})),...exclusions};
    });
    if(result.stale)throw Object.assign(collectedError('삭제하거나 안 씀으로 고른 디자인 참고가 바뀌었어요. 최신 제외 목록으로 다시 걸러 올려 주세요.',409,'SYNK_COLLECTED_EXCLUSIONS_STALE'),{exclusions:result.exclusions});
    return result;
  }
  // 디자인 참고 칸에서 다시 올리지 않을 출처 전부(날짜로 자르지 않는다): 삭제한 출처 · 사람이 「안 씀」으로 고른 출처 · 지금 번호
  const getDesignSkipIds=()=>decisionsOf('design').filter(item=>item.status==='안 씀').map(item=>item.id);
  function designExclusions(){
    return {deletedSourceIds:designActiveDeletedIds(store),skippedSourceIds:getDesignSkipIds(),exclusionsSeq:designMetaOf(store).exclusionsSeq};
  }
  // 공동 템플릿 원장(design-templates.mjs)이 같은 세션 가르기를 같은 트랜잭션 안에서 쓴다(설계 5.1). 둘 다 트랜잭션을 열지 않는다.
  function assertNotPusher(ctx){
    if(isPusher(sessionOf(ctx)))throw collectedError('수집 자료를 올리는 자동화 연결로는 공동 템플릿을 다룰 수 없어요.',403,'SYNK_COLLECTED_PUSHER');
  }
  function enrollDecider(ctx){
    enrollIn(DECIDERS_ID,ctx,'판단을 남기는 연결이 너무 많이 남아 있어요. 서버 담당에게 알려 주세요.','SYNK_COLLECTED_DECIDERS_FULL');
  }

  // 수집 서버 토큰 길(설계 6-8). 토큰 원문의 sha256과 설정한 해시를 상수 시간으로 견준다. 이 길은 판단을 쓰지 못한다.
  const pushEnabled=()=>Boolean(pushNow().hash);
  // 토큰을 설정 한 판으로 보고 그 판을 돌려준다. 부르는 쪽은 돌려받은 판의 칸 목록으로만 더 묻는다 — 설정을 두 번 읽으면
  // 그 사이에 파일이 바뀔 때 옛 토큰이 새 설정의 칸을 얻는다(GPT collect-server-backend b GA1). 칸을 말하지 않는 소식 문서 길만 이것 하나로 끝난다.
  function pushToken(rawToken){
    const push=pushNow();
    if(!push.hash)throw collectedError('수집 자료 주소를 확인해 주세요.',404,'SYNK_COLLECTED_NOT_FOUND');
    const refused=()=>collectedError('수집 서버 올리기 토큰을 확인해 주세요.',401,'SYNK_COLLECTED_PUSH_TOKEN');
    if(typeof rawToken!=='string'||!PUSH_TOKEN_SHAPE.test(rawToken))throw refused();
    const given=createHash('sha256').update(rawToken,'utf8').digest(),expected=Buffer.from(push.hash,'hex');
    if(!timingSafeEqual(given,expected))throw refused();
    return push;
  }
  // 칸을 지정하는 길(판 올리기 · 판단 읽기): 같은 한 판으로 토큰을 본 뒤 칸을 늘 본다. 칸이 null · undefined여도 건너뛰지 않는다 — 모르는 칸은 404,
  // 맡지 않은 칸은 403이다(한 칸은 한 곳만 올린다, GPT collect-server-backend 3회차 GA1). 토큰을 먼저 보므로, 틀린 토큰에는 칸이 묶였는지 알려 주지 않는다.
  function pushSectionOf(rawToken,section){
    const push=pushToken(rawToken);
    collectedSection(section);
    if(!push.sections.includes(section))throw collectedError('이 칸은 수집 서버가 올리는 칸이 아니에요.',403,'SYNK_COLLECTED_PUSH_SECTION');
    return push;
  }
  // 경로가 본문을 읽기 전에 부른다(collected-routes.mjs). 소식 문서 길은 칸 자리에 null을 주므로 null만 토큰 하나로 보고, 그 밖(빠뜨린 칸 포함)은 칸까지 본다.
  // 기본값을 두지 않는다 — 칸을 빠뜨린 부름이 소식 문서 길로 새지 않게. 받는 쪽(pushBoard · pushDecisions · pushStatus)은 제 길의 검사를 다시 한다.
  function authenticatePush(rawToken,section){
    return section===null?pushToken(rawToken):pushSectionOf(rawToken,section);
  }
  // POST /api/collected/<칸>/push: 버전 2 판만 받는다. receivedHash는 이번에 받은 줄(서버가 정리한 꼴)의 해시라,
  // 수집 서버는 stored가 참이고 contentHash와 receivedHash가 같을 때만 보낸 것으로 친다(해시 셈법을 서버 밖에 둘 필요가 없다).
  function pushBoard(rawToken,section,input){
    pushSectionOf(rawToken,section);
    const board=boardOf(input,{versions:[COLLECTED_PUSH_VERSION],time:instant,maxRows:COLLECTED_LIMITS.pushRows});
    return store.transaction(()=>{
      const {stored,changed,contentHash}=storeBoard(section,board,'collect-server');
      return {stored,changed,contentHash,receivedHash:board.contentHash,decisions:decisionsWithNotes(section)};
    });
  }
  // GET /api/collected/<칸>/decisions: 사람 판단과 메모(수집 서버가 5분마다 읽는다)
  function pushDecisions(rawToken,section){
    pushSectionOf(rawToken,section);
    return {section,decisions:decisionsWithNotes(section)};
  }
  // POST /api/collected/status: 수집 서버 소식 문서를 통째로 바꿔 둔다(64KB 안). 받은 때를 붙인다.
  function pushStatus(rawToken,input){
    const push=pushToken(rawToken);
    let size;try{size=Buffer.byteLength(JSON.stringify(input),'utf8');}catch{invalid('body');}
    if(!(size<=COLLECTED_LIMITS.statusBytes))invalid('body');
    const doc=collectedStatusDoc(input),now=nowMs();
    // 화면은 jobs · outbox에 나온 칸을 수집 서버 담당으로 보니, 이 토큰이 맡은 칸만 말하게 한다(GPT collect-server-backend GA3).
    // 칸 목록은 토큰을 확인한 그 설정 판의 것이다(GPT collect-server-backend b GA1).
    const bound=push.sections;
    if(doc.jobs.some(job=>!bound.includes(job.section))||Object.keys(doc.outbox).some(key=>!bound.includes(key)))throw collectedError('이 칸은 수집 서버가 올리는 칸이 아니에요.',403,'SYNK_COLLECTED_PUSH_SECTION');
    if(Date.parse(doc.generatedAt)>now+COLLECTED_LIMITS.futureSkewMs)invalid('generatedAt');
    const receivedAt=iso(now);
    store.put(COLLECTED_KINDS.status,STATUS_ID,{...doc,receivedAt});
    return {stored:true,receivedAt};
  }

  // 공모 지도(관리자 세션 길). 읽기는 저장된 판 그대로, 올리기는 판을 올리는 자동화 연결(pushers)로 등록한다 — 판 올리기(snapshot)와 같은 세션 가르기.
  const MAP_ID='latest';
  function contestMap(user){
    admin(user);
    const doc=store.get(COLLECTED_KINDS.contestMap,MAP_ID);
    if(!doc)return {ready:false,generatedAt:null,receivedAt:null,map:null};
    return {ready:true,generatedAt:doc.generatedAt,receivedAt:doc.receivedAt,map:doc.map};
  }
  function saveContestMap(user,input,ctx){
    admin(user);
    const hash=sessionOf(ctx);
    const map=contestMapDoc(input,{now:nowMs()}),contentHash=hashRows(map),generated=Date.parse(map.generatedAt);
    return store.transaction(()=>{
      if(inList(DECIDERS_ID,hash))throw collectedError('판단을 남긴 연결로는 수집 자료를 올릴 수 없어요. 새로 로그인해 올려 주세요.',403,'SYNK_COLLECTED_DECIDER');
      // 판을 올리는 세션은 자동화 연결이다 — snapshot과 같이 올린 판이 옛 판이라 받지 않아도 등록해 이후 판단 쓰기를 막는다.
      enrollIn(PUSHERS_ID,ctx,'수집 자료를 올리는 연결이 너무 많이 남아 있어요. 서버 담당에게 알려 주세요.','SYNK_COLLECTED_PUSHERS_FULL');
      const current=store.get(COLLECTED_KINDS.contestMap,MAP_ID);
      const storedAt=current?Date.parse(current.generatedAt):-Infinity;
      // 더 오래된 판, 같은 시각인데 내용이 다른 판은 받지 않는다(storeBoard와 같은 규칙)
      if(current&&(storedAt>generated||storedAt===generated&&contentHash!==current.contentHash))return {stored:false,changed:false,contentHash:current.contentHash,receivedAt:current.receivedAt};
      const receivedAt=iso(nowMs()),changed=contentHash!==current?.contentHash;
      store.put(COLLECTED_KINDS.contestMap,MAP_ID,{version:1,generatedAt:map.generatedAt,receivedAt,receivedBy:user.id,contentHash,map});
      return {stored:true,changed,contentHash,receivedAt};
    });
  }

  function badgeCount(user){
    admin(user);
    const bySection=new Map();
    for(const item of store.all(COLLECTED_KINDS.decision)){
      if(!COLLECTED_STATUSES.includes(item.status))continue;
      let set=bySection.get(item.section);if(!set)bySection.set(item.section,set=new Set());
      set.add(item.id);
    }
    let undecided=0;
    for(const section of COLLECTED_SECTIONS){
      undecided+=undecidedOf(section,snapshotOf(section)?.rows||[],bySection.get(section));
    }
    return {undecided};
  }

  return {sections,badgeCount,view,decide,snapshot,contestMap,saveContestMap,pushEnabled,authenticatePush,pushBoard,pushDecisions,pushStatus,
    isPusher,assertNotPusher,enrollDecider,getDesignSkipIds,designExclusions,snapshotOf};
}
