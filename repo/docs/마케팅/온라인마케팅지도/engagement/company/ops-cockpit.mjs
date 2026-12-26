// AI 연료통과 24시간 · 32코어 서버 조종석(2026-12-07, docs/설계_워크스페이스_5대생산성_20261207.md 기능 5).
// PC 동기화(tools/워크스페이스조종석동기.js)가 마스킹한 연료통 · 서버 상태를 sync로 올리고, 같은 응답으로 아직 받지 않은 원격 명령을 받아 간다.
// 원격 명령은 닫힌 7종(OPS_COCKPIT_ACTIONS)뿐이고 사용자 글은 명령에 실리지 않는다(PC는 정적 매핑 표만 부른다).
// 서버도 방어선으로 sync 본문의 모든 문자열과 열쇠에서 이메일(@) · API 키 접두어 · 로컬 절대 경로를 찾아 400 SYNK_COCKPIT_SECRET_BLOCKED로 거절한다.
// 저장은 documents 표의 두 종류(opsCockpitSnapshot, opsCockpitCommands)뿐이라 스키마가 바뀌지 않는다.
//
// 명령 수명: queued → (sync가 처음 내려보낼 때 dispatchedAt 기록, 회신 전까지 재전달) → running → done | failed. 관리자 취소는 queued이고 dispatchedAt이 없을 때만(cancelled).
//   받아 간 뒤 회신 없는 queued 10분 → timed_out, 받아 가지 않은 queued 2시간 → expired(교착 방지, r4).
//   running은 PC의 명시적 종료 회신(done · failed)으로만 닫는다(r6 GA8 · GA11). 시간이 지나도, 새 판(pullCommands)이 와도
//   종료 확인 없이 timed_out으로 닫지 않고, 그전까지는 같은 명령을 새로 받지 않는다(409 SYNK_COCKPIT_DUPLICATE).
//   실제 PC 동기화는 running을 보내지 않고 실행 직전 로컬 파일에 크래시 복구 failed를 남긴 뒤 done · failed만 회신하므로 교착이 없다.
//   GET은 만료를 계산만 해서 보여 주고, 쓰기 경로(requestCommand · cancelCommand · sync)가 DB에 확정한다.
//   완료 · 실패 · 취소 · 만료로 닫힌 명령에는 회신을 받지 않는다. 시간 초과로 닫힌 명령은 늦은 running을 받지 않고,
//   같은 명령이 새로 나가 있지 않을 때만 늦은 done · failed를 실제 결과로 받는다(r4).
//
// sync 본문(PC → 서버):
//   { version:1, generatedAt:ISO, fuel:{ providers:[Provider], expiringCredits:[Credit] }, servers:[Server],
//     commandUpdates?:[{ id, status:'running'|'done'|'failed', startedAt?, finishedAt?, resultSummary?, errorSummary? }], pullCommands?:boolean }
//   fuel     = { providers, expiringCredits, collectedAt?, creditError? }
//   Provider = { alias?, id?, label?, provider?, plan?, totalAccounts?, activeAccounts?, remainingPct?, usedPct?, resetAt?,
//                status?('ok'|'warn'|'low'|'empty'|'error'|'unknown'), note? } — alias가 없으면 label · id에서 만든다.
//   Credit   = { alias, provider?, amount?, unit?, expiresAt?, daysLeft?, status?('ok'|'warn'|'danger'|'unknown'), note? }
//   Server   = { id('synk-auto-1'|'synk-worker-1'), label?, state | status, checkedAt?, message? | summary?,
//               uptimeSec?, cpuPct?, memPct?, diskPct?, slotsBusy? | busySlots?, slotsTotal? | totalSlots?, timers?:[{ name, state?, lastRunAt?, nextRunAt? }] }
//   PC(tools/lib/워크스페이스조종석동기.js)는 서버를 { id, label, status, summary, busySlots?, totalSlots?, checkedAt }로 싣는다.
//   서버는 state · message · slotsBusy · slotsTotal 한 벌로 맞춰 저장한다(둘 다 오면 state 쪽 이름이 이긴다).
// 응답: { ok, stored, reason, revision, syncedAt, updated, pendingCommands:[{ id, action, label, requestedAt, dispatchedAt }] }
import {randomUUID} from 'node:crypto';

export const OPS_COCKPIT_KINDS=Object.freeze({snapshot:'opsCockpitSnapshot',commands:'opsCockpitCommands'});
export const OPS_COCKPIT_ACTIONS=Object.freeze({
  'auto-check-health':'24시간 자동화 서버 상태 점검',
  'auto-run-collect':'24시간 서버 수집 1회 즉시 실행',
  'auto-restart-timers':'24시간 서버 멈춘 타이머 재시작',
  'worker-check-health':'32코어 작업 서버 상태 점검',
  'worker-wake':'32코어 작업 서버 켜기',
  'worker-stop':'유휴 32코어 작업 서버 끄기',
  'refresh-fuel':'AI 연료통과 무료 크레딧 최신화',
});
export const OPS_COCKPIT_COMMAND_STATUSES=Object.freeze(['queued','running','done','failed','cancelled','timed_out','expired']);
export const OPS_COCKPIT_SERVER_IDS=Object.freeze(['synk-auto-1','synk-worker-1']);
export const OPS_COCKPIT_SERVER_STATES=Object.freeze(['online','idle','busy','offline','error','unknown','running','stopped','starting','stopping']);
export const OPS_COCKPIT_FUEL_STATES=Object.freeze(['ok','warn','low','empty','error','unknown']);
export const OPS_COCKPIT_CREDIT_STATES=Object.freeze(['ok','warn','danger','unknown']);
export const OPS_COCKPIT_LIMITS=Object.freeze({bytes:256*1024,providers:20,credits:50,servers:4,timers:30,updates:50,
  alias:60,provider:30,plan:60,note:200,unit:20,label:80,message:300,timerName:80,timerState:30,resultSummary:300,errorSummary:300,
  runningTimeoutMs:10*60000,queuedExpireMs:2*3600000,staleMs:3600000,futureSkewMs:5*60000,recent:30,keep:200,activeCommands:20,
  creditAlertDays:3,depth:8,strings:5000});
const ACTIVE=['queued','running'];
const FINAL=['done','failed','cancelled','timed_out','expired'];
const SNAPSHOT_ID='latest';
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_RE=/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:\d\d)$/;
const SYNC_KEYS=['version','generatedAt','fuel','servers','commandUpdates','pullCommands'];
const FUEL_KEYS=['providers','expiringCredits','collectedAt','creditError'];
const PROVIDER_KEYS=['alias','id','label','provider','plan','totalAccounts','activeAccounts','remainingPct','usedPct','resetAt','status','note'];
const CREDIT_KEYS=['alias','provider','amount','unit','expiresAt','daysLeft','status','note'];
const SERVER_KEYS=['id','label','state','status','checkedAt','message','summary','uptimeSec','cpuPct','memPct','diskPct','slotsBusy','slotsTotal','busySlots','totalSlots','timers'];
const TIMER_KEYS=['name','state','lastRunAt','nextRunAt'];
const UPDATE_KEYS=['id','status','startedAt','finishedAt','resultSummary','errorSummary'];

export const opsCockpitError=(message,status,code)=>Object.assign(new Error(message),{status,code});
const invalid=field=>{throw opsCockpitError(`서버 조종석 자료의 ${field} 값을 확인해 주세요.`,400,'SYNK_COCKPIT_INVALID');};
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);

// 민감정보 방어선(GA1 · CA4). 이메일과 단독 @, API 키 접두어, 로컬 절대 경로.
// 접두어는 앞이 영문 · 숫자가 아닐 때만 본다(task-runner의 「sk-」, https://의 「s:/」 같은 오탐을 막는다).
// 검사는 NFKC로 맞춘 글에 한다(전각 빗금(U+FF0F)으로 쓴 경로 같은 우회 차단, r4).
const SECRET_PATTERNS=Object.freeze([
  /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/,
  /@/,
  /(?:^|[^A-Za-z0-9])(?:sk-|ya29\.|AIza|ghp_|gho_|github_pat_|hf_|AKIA|GOCSPX-)/,
  /\bBearer\s/i,
  /(?:^|[^A-Za-z0-9])[A-Za-z]:[\\/]/,
  /\\\\[A-Za-z0-9.$_-]+\\/,
  /file:\/\//i,
  /%(?:LOCALAPPDATA|APPDATA|USERPROFILE|HOMEPATH)%/i,
  // 홈 축약(~/secret, ~\secret)과 $HOME · ${HOME}(r4).
  /(?<![A-Za-z0-9._~-])~[\\/]/,
  /\$\{?HOME\b/i,
]);
// 로컬 절대 경로 검사(r6 카본 A5 · A7 · GA4 · GA9 · GA12). 세 단계로 본다.
// 1) 점이 있는 호스트(선택 포트)를 가진 일반 웹 주소의 경로만 가린다. https:///home/… 이나 https://home/… 은 가리지 않아 뒤 경로 검사에 걸린다.
//    ?쿼리 · #조각은 남겨 그 안의 로컬 경로도 검사한다(r5 GA1).
const WEB_URL_RE=/\bhttps?:\/\/[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?::\d{1,5})?(?:\/[^\s"'<>?#]*)?/gi;
// 2) 빗금 하나로 시작하는 안전한 내부 API 주소(/api/ops-cockpit 등)만 가린다. &, #, 공백, 문장부호 앞에서 끝나야 한다
//    ?쿼리 · #조각은 이름=값 꼴(또는 #이름)이 공백 · 문장부호 · 끝까지 깨끗할 때만 경계로 본다(r8 GA4 · r9 GA3). 값에는 ISO 시각의 콜론도 받는다(r9 GA1).
//    값 안의 콜론은 뒤에 값 글자가 이어질 때만 받고 꼬리 콜론은 문장부호 쪽만 먹어, 두 반복이 겹치지 않는 선형 시간이다(r11 GA1 · GA2 · A1 · A2).
//    「/api/reports?draft/홍길동/계약서.pdf」처럼 쿼리 뒤에 경로가 붙으면 가리지 않아 뒤 경로 검사에서 막힌다.
//    (?next=/api/ops-cockpit&mode=summary, /api/ops-cockpit. 은 통과, //api/… · /api/../… · /api/홍길동/… 은 가리지 않아 뒤에서 막힌다).
const SAFE_API_Q='[?&][A-Za-z0-9_.-]+=[A-Za-z0-9_.%~+:-]*(?:&[A-Za-z0-9_.-]+=[A-Za-z0-9_.%~+:-]*)*';
const SAFE_API_H='#[A-Za-z0-9_.-]+(?:[,;:!?\\)\\]}][.,;:!?\\)\\]}]*)?';
const SAFE_API_TOKEN_RE=new RegExp(`(?<![A-Za-z0-9_가-힣/])\\/api\\/[a-z0-9-]+(?:\\/[a-z0-9-]+){0,2}(?=$|[\\s"'<>]|(?:(?:${SAFE_API_Q}(?:${SAFE_API_H}|(?:[,;!?\\)\\]}][.,;:!?\\)\\]}]*)?)|${SAFE_API_H}|[.,;:!?\\)\\]}]+)(?=$|[\\s"'<>])))`,'g');
// 3) 두 단 이상 절대 경로. 디렉터리 이름 안의 공백(한 칸씩 최대 세 번)도 받는다(「/공유 자료/홍길동 폴더/계약서.pdf」).
//    앞이 영문 · 숫자 · 밑줄 · 한글 · 빗금이 아닐 때 본다(a/b/c, 수집/분석/게시 같은 상대 표기와 2 / 8 은 통과).
const UNIX_ABS_RE=/(?<![A-Za-z0-9_가-힣/])\/+(?:[^\s/"'<>&#]+(?: [^\s/"'<>&#]+){0,3}\/)+[^\s/"'<>&#]+/;
// 글자에 바로 붙은 잘 알려진 루트(「오류/home/홍길동/x」) 보조 검사. 앞이 영문 · 숫자 · 점 · 밑줄 · 하이픈 · 물결 · %이면 통과(a/var/b).
const KNOWN_ROOT_RE=/(?<![A-Za-z0-9._~%-])\/+(?:Users|home|root|mnt|opt|var|tmp|etc|srv|media|proc|sys|dev|run|Volumes|private|usr)\/[^\s"'<>&#]+/i;
function hasUnixAbsolutePath(norm){
  const withoutUrl=norm.replace(WEB_URL_RE,' ');
  const cleaned=withoutUrl.replace(SAFE_API_TOKEN_RE,' ');
  return UNIX_ABS_RE.test(cleaned)||KNOWN_ROOT_RE.test(cleaned);
}
export function opsCockpitSecretLike(value){
  if(typeof value!=='string')return false;
  const norm=value.normalize('NFKC');
  return SECRET_PATTERNS.some(pattern=>pattern.test(norm))||hasUnixAbsolutePath(norm);
}
// 본문 전체를 재귀로 훑는다(열쇠 이름까지). 걸리면 값은 돌려주지 않고 위치만 알린다(위치의 열쇠 이름도 안전한 꼴만 싣는다).
// 비밀값으로 판정한 열쇠 이름은 안전한 꼴(영숫자 · 밑줄)이어도 오류 글에 싣지 않고 고정 자리표시자만 쓴다(ghp_… 같은 열쇠 원문 노출 차단, GA1).
const REDACTED_KEY='[가림]';
export function assertNoSecrets(value,path='body'){
  let seen=0;
  const walk=(node,at,depth)=>{
    if(depth>OPS_COCKPIT_LIMITS.depth)invalid(at);
    if(typeof node==='string'){
      if(++seen>OPS_COCKPIT_LIMITS.strings)invalid(at);
      if(opsCockpitSecretLike(node))throw opsCockpitError(`서버 조종석 자료의 ${at}에 비밀값이나 개인정보, 로컬 경로로 보이는 글이 있어 받지 않았어요. PC에서 가린 뒤 다시 올려 주세요.`,400,'SYNK_COCKPIT_SECRET_BLOCKED');
      return;
    }
    if(Array.isArray(node)){node.forEach((item,i)=>walk(item,`${at}[${i}]`,depth+1));return;}
    if(node&&typeof node==='object'){
      for(const key of Object.keys(node)){
        if(opsCockpitSecretLike(key))throw opsCockpitError(`서버 조종석 자료의 ${at}.${REDACTED_KEY} 열쇠에 비밀값이나 개인정보, 로컬 경로로 보이는 글이 있어 받지 않았어요.`,400,'SYNK_COCKPIT_SECRET_BLOCKED');
        const safeKey=/^[A-Za-z0-9_]{1,40}$/.test(key)?key:'?';
        walk(node[key],`${at}.${safeKey}`,depth+1);
      }
    }
  };
  walk(value,path,0);
  return value;
}

function exactKeys(value,keys,required,field){
  if(!plain(value)||Object.keys(value).some(key=>!keys.includes(key))||required.some(key=>!Object.hasOwn(value,key)))invalid(field);
  return value;
}
function text(value,max,field,{lines=false,required=false}={}){
  if(typeof value!=='string'||value.length>max||CONTROL.test(value)||!lines&&/[\r\n\t]/.test(value))invalid(field);
  const trimmed=value.trim();
  if(required&&!trimmed)invalid(field);
  return trimmed;
}
const optionalText=(value,max,field,options)=>value===undefined||value===null?'':text(value,max,field,options);
function instantOf(value){
  if(typeof value!=='string'||value.length>40||!ISO_RE.test(value))return null;
  const day=value.slice(0,10),check=Date.parse(day+'T00:00:00Z');
  if(!Number.isFinite(check)||new Date(check).toISOString().slice(0,10)!==day)return null;
  const ms=Date.parse(value);return Number.isFinite(ms)?ms:null;
}
function isoOrNull(value,field){
  if(value===undefined||value===null||value==='')return null;
  const ms=instantOf(value);if(ms===null)invalid(field);return new Date(ms).toISOString();
}
function numberOr(value,field,{min=0,max=Number.MAX_SAFE_INTEGER,integer=false}={}){
  if(value===undefined||value===null)return null;
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max||integer&&!Number.isSafeInteger(value))invalid(field);
  return value;
}

const PROVIDER_ID_RE=/^[a-z0-9][a-z0-9_-]{0,29}$/;
function providerOf(raw,i){
  const field=`fuel.providers[${i}]`;exactKeys(raw,PROVIDER_KEYS,[],field);
  if(raw.status!==undefined&&raw.status!==null&&!OPS_COCKPIT_FUEL_STATES.includes(raw.status))invalid(field+'.status');
  if(raw.id!==undefined&&raw.id!==null&&(typeof raw.id!=='string'||!PROVIDER_ID_RE.test(raw.id)))invalid(field+'.id');
  const id=typeof raw.id==='string'?raw.id:'';
  const label=optionalText(raw.label,OPS_COCKPIT_LIMITS.label,field+'.label');
  // 별칭이 없으면(PC 연료통수집은 id · label만 싣는다) 이름표에서 만든다. 셋 다 없으면 받지 않는다.
  const alias=raw.alias===undefined||raw.alias===null?(label||id):text(raw.alias,OPS_COCKPIT_LIMITS.alias,field+'.alias',{required:true});
  if(!alias)invalid(field+'.alias');
  const provider=optionalText(raw.provider,OPS_COCKPIT_LIMITS.provider,field+'.provider')||id;
  const total=numberOr(raw.totalAccounts,field+'.totalAccounts',{max:1000,integer:true}),active=numberOr(raw.activeAccounts,field+'.activeAccounts',{max:1000,integer:true});
  if(total!==null&&active!==null&&active>total)invalid(field+'.activeAccounts');
  return {alias:alias.slice(0,OPS_COCKPIT_LIMITS.alias),id,label,provider,
    plan:optionalText(raw.plan,OPS_COCKPIT_LIMITS.plan,field+'.plan'),totalAccounts:total,activeAccounts:active,
    remainingPct:numberOr(raw.remainingPct,field+'.remainingPct',{max:100}),
    usedPct:numberOr(raw.usedPct,field+'.usedPct',{max:100}),resetAt:isoOrNull(raw.resetAt,field+'.resetAt'),status:raw.status||'unknown',
    note:optionalText(raw.note,OPS_COCKPIT_LIMITS.note,field+'.note')};
}
function creditOf(raw,i){
  const field=`fuel.expiringCredits[${i}]`;exactKeys(raw,CREDIT_KEYS,['alias'],field);
  if(raw.status!==undefined&&raw.status!==null&&!OPS_COCKPIT_CREDIT_STATES.includes(raw.status))invalid(field+'.status');
  return {alias:text(raw.alias,OPS_COCKPIT_LIMITS.alias,field+'.alias',{required:true}),provider:optionalText(raw.provider,OPS_COCKPIT_LIMITS.provider,field+'.provider'),
    amount:numberOr(raw.amount,field+'.amount',{max:1e9}),
    unit:optionalText(raw.unit,OPS_COCKPIT_LIMITS.unit,field+'.unit'),expiresAt:isoOrNull(raw.expiresAt,field+'.expiresAt'),
    daysLeft:numberOr(raw.daysLeft,field+'.daysLeft',{min:-3650,max:3650,integer:true}),status:raw.status||'unknown',
    note:optionalText(raw.note,OPS_COCKPIT_LIMITS.note,field+'.note')};
}
// 같은 뜻의 두 이름(state · status 같은)에서 하나를 고른다. 둘 다 있으면 앞 이름이 이긴다.
const either=(raw,a,b)=>raw[a]!==undefined&&raw[a]!==null?raw[a]:raw[b];
function serverOf(raw,i){
  const field=`servers[${i}]`;exactKeys(raw,SERVER_KEYS,['id'],field);
  if(!OPS_COCKPIT_SERVER_IDS.includes(raw.id))invalid(field+'.id');
  const state=either(raw,'state','status');
  if(!OPS_COCKPIT_SERVER_STATES.includes(state))invalid(field+'.state');
  for(const key of ['state','status'])if(raw[key]!==undefined&&raw[key]!==null&&!OPS_COCKPIT_SERVER_STATES.includes(raw[key]))invalid(`${field}.${key}`);
  let timers=[];
  if(raw.timers!==undefined){
    if(!Array.isArray(raw.timers)||raw.timers.length>OPS_COCKPIT_LIMITS.timers)invalid(field+'.timers');
    timers=raw.timers.map((timer,j)=>{
      const at=`${field}.timers[${j}]`;exactKeys(timer,TIMER_KEYS,['name'],at);
      return {name:text(timer.name,OPS_COCKPIT_LIMITS.timerName,at+'.name',{required:true}),state:optionalText(timer.state,OPS_COCKPIT_LIMITS.timerState,at+'.state'),
        lastRunAt:isoOrNull(timer.lastRunAt,at+'.lastRunAt'),nextRunAt:isoOrNull(timer.nextRunAt,at+'.nextRunAt')};
    });
  }
  const message=optionalText(raw.message,OPS_COCKPIT_LIMITS.message,field+'.message',{lines:true}),summary=optionalText(raw.summary,OPS_COCKPIT_LIMITS.message,field+'.summary',{lines:true});
  const slotsBusy=numberOr(raw.slotsBusy,field+'.slotsBusy',{max:64,integer:true}),busySlots=numberOr(raw.busySlots,field+'.busySlots',{max:64,integer:true});
  const slotsTotal=numberOr(raw.slotsTotal,field+'.slotsTotal',{max:64,integer:true}),totalSlots=numberOr(raw.totalSlots,field+'.totalSlots',{max:64,integer:true});
  return {id:raw.id,label:optionalText(raw.label,OPS_COCKPIT_LIMITS.label,field+'.label'),state,checkedAt:isoOrNull(raw.checkedAt,field+'.checkedAt'),
    message:message||summary,uptimeSec:numberOr(raw.uptimeSec,field+'.uptimeSec',{integer:true}),
    cpuPct:numberOr(raw.cpuPct,field+'.cpuPct',{max:100}),memPct:numberOr(raw.memPct,field+'.memPct',{max:100}),diskPct:numberOr(raw.diskPct,field+'.diskPct',{max:100}),
    slotsBusy:slotsBusy??busySlots,slotsTotal:slotsTotal??totalSlots,timers};
}

// PC가 올린 sync 본문을 읽는다. 민감정보 검사를 먼저 전체에 걸고, 그다음 꼴을 엄격하게 본다.
export function normalizeOpsCockpitSync(input,{now=Date.now()}={}){
  if(!plain(input))invalid('body');
  let bytes;try{bytes=Buffer.byteLength(JSON.stringify(input),'utf8');}catch{invalid('body');}
  if(bytes>OPS_COCKPIT_LIMITS.bytes)throw opsCockpitError('서버 조종석 자료가 너무 커요.',413,'SYNK_COCKPIT_TOO_LARGE');
  assertNoSecrets(input,'body');
  exactKeys(input,SYNC_KEYS,['version','generatedAt','fuel','servers'],'body');
  if(input.version!==1)invalid('version');
  const generatedMs=instantOf(input.generatedAt);
  if(generatedMs===null||generatedMs>now+OPS_COCKPIT_LIMITS.futureSkewMs)invalid('generatedAt');
  if(input.pullCommands!==undefined&&typeof input.pullCommands!=='boolean')invalid('pullCommands');
  exactKeys(input.fuel,FUEL_KEYS,['providers','expiringCredits'],'fuel');
  const collectedAt=isoOrNull(input.fuel.collectedAt,'fuel.collectedAt');
  const creditError=optionalText(input.fuel.creditError,OPS_COCKPIT_LIMITS.note,'fuel.creditError',{lines:true});
  if(!Array.isArray(input.fuel.providers)||input.fuel.providers.length>OPS_COCKPIT_LIMITS.providers)invalid('fuel.providers');
  if(!Array.isArray(input.fuel.expiringCredits)||input.fuel.expiringCredits.length>OPS_COCKPIT_LIMITS.credits)invalid('fuel.expiringCredits');
  if(!Array.isArray(input.servers)||input.servers.length>OPS_COCKPIT_LIMITS.servers)invalid('servers');
  const servers=input.servers.map(serverOf),ids=new Set();
  servers.forEach((server,i)=>{if(ids.has(server.id))invalid(`servers[${i}].id`);ids.add(server.id);});
  let commandUpdates=[];
  if(input.commandUpdates!==undefined){
    if(!Array.isArray(input.commandUpdates)||input.commandUpdates.length>OPS_COCKPIT_LIMITS.updates)invalid('commandUpdates');
    const seen=new Set();
    commandUpdates=input.commandUpdates.map((raw,i)=>{
      const field=`commandUpdates[${i}]`;exactKeys(raw,UPDATE_KEYS,['id','status'],field);
      if(typeof raw.id!=='string'||!UUID_RE.test(raw.id))invalid(field+'.id');
      const id=raw.id.toLowerCase();if(seen.has(id))invalid(field+'.id');seen.add(id);
      if(!['running','done','failed'].includes(raw.status))invalid(field+'.status');
      return {id,status:raw.status,startedAt:isoOrNull(raw.startedAt,field+'.startedAt'),finishedAt:isoOrNull(raw.finishedAt,field+'.finishedAt'),
        resultSummary:optionalText(raw.resultSummary,OPS_COCKPIT_LIMITS.resultSummary,field+'.resultSummary',{lines:true}),
        errorSummary:optionalText(raw.errorSummary,OPS_COCKPIT_LIMITS.errorSummary,field+'.errorSummary',{lines:true})};
    });
  }
  return {generatedAt:new Date(generatedMs).toISOString(),generatedMs,pullCommands:input.pullCommands!==false,
    fuel:{providers:input.fuel.providers.map(providerOf),expiringCredits:input.fuel.expiringCredits.map(creditOf),
      ...(collectedAt?{collectedAt}:{}),...(creditError?{creditError}:{})},servers,commandUpdates};
}

// 명령 한 건이 시간 초과 · 만료로 닫히는 때. 닫히지 않는 명령이면 null. 저장하지 않는다.
// queued만 다룬다. 받아 갔지만 회신이 없는 queued는 10분, 받아 가지 않은 queued는 요청에서 2시간.
// running은 시계로 닫지 않는다(null). PC의 done · failed 회신으로만 닫힌다(r6 GA8 · GA11).
function opsCockpitDeadline(doc){
  if(!plain(doc)||doc.status!=='queued')return null;
  const dispatched=Date.parse(doc.dispatchedAt||''),requested=Date.parse(doc.requestedAt||'');
  if(Number.isFinite(dispatched))return {status:'timed_out',at:dispatched+OPS_COCKPIT_LIMITS.runningTimeoutMs,reason:'queued'};
  return Number.isFinite(requested)?{status:'expired',at:requested+OPS_COCKPIT_LIMITS.queuedExpireMs,reason:'expired'}:null;
}
// 명령 한 건의 지금 상태(만료 계산). 저장하지 않는다.
export function opsCockpitEffectiveStatus(doc,now){
  const deadline=opsCockpitDeadline(doc);
  return deadline&&now>=deadline.at?deadline.status:doc?.status;
}
// 닫힌 사유별 안내(r4). 받아 가지 않음(expired), 받아 간 뒤 회신 없음(queued).
const EXPIRED_NOTE=Object.freeze({
  expired:'PC가 2시간 안에 명령을 받아 가지 않아 만료했어요.',
  queued:'PC가 10분 안에 결과를 알리지 않아 시간 초과로 닫았어요.',
});
const CLOSED_BY_DEADLINE=['timed_out','expired'];
// 시간 초과 · 만료로 닫힌 명령의 종료 시각과 사유(쓰기 확정 settleExpired와 읽기 화면 commandView가 같은 값을 쓴다, A3).
// 종료 시각은 닫힌 기준 시각이라 읽을 때마다 바뀌지 않는다.
function expiredFields(doc,status,now){
  const deadline=opsCockpitDeadline(doc);
  const note=EXPIRED_NOTE[deadline?.reason]||(status==='expired'?EXPIRED_NOTE.expired:EXPIRED_NOTE.queued);
  return {finishedAt:doc.finishedAt||new Date(deadline?deadline.at:now).toISOString(),errorSummary:doc.errorSummary||note};
}

export function createOpsCockpitService({store,clock=()=>Date.now()}){
  const nowMs=()=>{const value=clock();const ms=typeof value==='number'?value:Date.parse(value);if(!Number.isFinite(ms))throw opsCockpitError('서버 시각을 읽지 못했어요.',500,'SYNK_COCKPIT_CLOCK');return ms;};
  const iso=ms=>new Date(ms).toISOString();
  function admin(user){
    if(!user)throw opsCockpitError('먼저 로그인해 주세요.',401,'SYNK_COCKPIT_LOGIN');
    if(user.role!=='admin')throw opsCockpitError('관리자만 볼 수 있어요.',403,'SYNK_COCKPIT_ADMIN');
    return user;
  }
  const snapshotDoc=()=>{const doc=store.get(OPS_COCKPIT_KINDS.snapshot,SNAPSHOT_ID);return plain(doc)&&doc.version===1?doc:null;};
  const commands=()=>store.all(OPS_COCKPIT_KINDS.commands).filter(doc=>plain(doc)&&typeof doc.id==='string'&&OPS_COCKPIT_COMMAND_STATUSES.includes(doc.status));
  const revisionOf=doc=>Number.isSafeInteger(doc?.revision)&&doc.revision>0?doc.revision:null;
  const newestFirst=(a,b)=>String(b.requestedAt||'').localeCompare(String(a.requestedAt||''));

  // 만료 전이를 DB에 확정한다(쓰기 경로의 거래 안에서만 부른다).
  function settleExpired(now){
    for(const doc of commands()){
      const status=opsCockpitEffectiveStatus(doc,now);
      if(status===doc.status)continue;
      store.put(OPS_COCKPIT_KINDS.commands,doc.id,{...doc,status,...expiredFields(doc,status,now)});
    }
  }
  // 끝난 명령이 너무 많이 쌓이지 않게 오래된 것부터 정리한다.
  function prune(){
    const closed=commands().filter(doc=>FINAL.includes(doc.status)).sort(newestFirst);
    for(const doc of closed.slice(OPS_COCKPIT_LIMITS.keep))store.remove(OPS_COCKPIT_KINDS.commands,doc.id);
  }
  const commandView=(doc,now)=>{
    const status=opsCockpitEffectiveStatus(doc,now);
    // 아직 쓰기 경로가 확정하지 않은 시간 초과 · 만료도 화면에는 종료 시각과 사유를 채워 보여 준다(A3).
    const closed=status!==doc.status&&CLOSED_BY_DEADLINE.includes(status)?expiredFields(doc,status,now):null;
    return {id:doc.id,action:doc.action,label:OPS_COCKPIT_ACTIONS[doc.action]||doc.label||doc.action,status,requestedAt:doc.requestedAt,requestedBy:doc.requestedBy,
      dispatchedAt:doc.dispatchedAt||null,startedAt:doc.startedAt||null,finishedAt:closed?closed.finishedAt:doc.finishedAt||null,resultSummary:doc.resultSummary||'',errorSummary:closed?closed.errorSummary:doc.errorSummary||'',
      canCancel:status==='queued'&&!doc.dispatchedAt};
  };
  // 크레딧 남은 날(GA8): 유효한 expiresAt이 있으면 늘 지금 시각 기준으로 다시 계산한다(PC가 적은 daysLeft는 올린 때 기준이라 낡는다.
  // 이미 지난 크레딧은 음수가 되어 임박 경보에서 빠진다). expiresAt이 없을 때만 daysLeft를 쓴다.
  const daysLeftOf=(credit,now)=>{
    const at=instantOf(credit?.expiresAt||'');
    if(at!==null)return Math.floor((at-now)/86400000);
    return Number.isSafeInteger(credit?.daysLeft)?credit.daysLeft:null;
  };
  function alertsOf(snap,now){
    if(!snap)return {servers:0,credits:0,total:0};
    const servers=(snap.servers||[]).filter(server=>server.state==='error').length;
    const credits=(snap.fuel?.expiringCredits||[]).filter(credit=>{const days=daysLeftOf(credit,now);return days!==null&&days>=0&&days<=OPS_COCKPIT_LIMITS.creditAlertDays;}).length;
    return {servers,credits,total:servers+credits};
  }

  // 순수 읽기 전용(store.readScope 안전). 만료는 계산해서 보여 주기만 한다.
  function workspace(user){
    admin(user);
    const now=nowMs(),snap=snapshotDoc(),syncedMs=Date.parse(snap?.syncedAt||'');
    const list=commands().sort(newestFirst),views=list.map(doc=>commandView(doc,now));
    const busy=new Set(views.filter(view=>ACTIVE.includes(view.status)).map(view=>view.action));
    return {hasSnapshot:!!snap,revision:revisionOf(snap),generatedAt:snap?.generatedAt||null,syncedAt:snap?.syncedAt||null,
      stale:!snap||!Number.isFinite(syncedMs)||now-syncedMs>OPS_COCKPIT_LIMITS.staleMs,
      // 남은 날은 경보(alerts.credits)와 같은 기준(조회 시각)으로 다시 계산해 싣는다(GA9 · A2).
      fuel:snap?.fuel?{...snap.fuel,expiringCredits:(snap.fuel.expiringCredits||[]).map(credit=>({...credit,daysLeft:daysLeftOf(credit,now)}))}:{providers:[],expiringCredits:[]},
      servers:snap?.servers||[],
      commands:views.slice(0,OPS_COCKPIT_LIMITS.recent),
      actions:Object.entries(OPS_COCKPIT_ACTIONS).map(([action,label])=>({action,label,busy:busy.has(action)})),
      alerts:alertsOf(snap,now),
      pendingCommands:views.filter(view=>ACTIVE.includes(view.status)).length};
  }

  function requestCommand(user,input){
    admin(user);
    exactKeys(input,['action'],['action'],'body');
    if(typeof input.action!=='string'||!Object.hasOwn(OPS_COCKPIT_ACTIONS,input.action))invalid('action');
    return store.transaction(()=>{
      const now=nowMs();
      settleExpired(now);
      const live=commands();
      if(live.some(doc=>doc.action===input.action&&ACTIVE.includes(doc.status)))
        throw opsCockpitError('같은 명령이 이미 대기 중이거나 실행 중이에요. 끝난 뒤 다시 보내 주세요.',409,'SYNK_COCKPIT_DUPLICATE');
      if(live.filter(doc=>ACTIVE.includes(doc.status)).length>=OPS_COCKPIT_LIMITS.activeCommands)
        throw opsCockpitError('대기 중인 명령이 너무 많아요. 잠시 뒤 다시 보내 주세요.',409,'SYNK_COCKPIT_FULL');
      const id=randomUUID(),doc={id,action:input.action,label:OPS_COCKPIT_ACTIONS[input.action],status:'queued',requestedAt:iso(now),requestedBy:user.id,
        dispatchedAt:null,startedAt:null,finishedAt:null,resultSummary:'',errorSummary:''};
      store.put(OPS_COCKPIT_KINDS.commands,id,doc);
      prune();
      return {ok:true,command:commandView(doc,now)};
    });
  }

  // PC가 아직 받아 가지 않은 queued 명령만 취소한다(GA10).
  function cancelCommand(user,input){
    admin(user);
    exactKeys(input,['id'],['id'],'body');
    if(typeof input.id!=='string'||!UUID_RE.test(input.id))invalid('id');
    const id=input.id.toLowerCase();
    return store.transaction(()=>{
      const now=nowMs();
      settleExpired(now);
      const doc=store.get(OPS_COCKPIT_KINDS.commands,id);
      if(!plain(doc))throw opsCockpitError('취소할 명령이 없어요. 새로고침해 주세요.',404,'SYNK_COCKPIT_NO_COMMAND');
      if(doc.status!=='queued'||doc.dispatchedAt)throw opsCockpitError('PC가 이미 명령을 받아 갔거나 끝난 명령이라 취소할 수 없어요.',409,'SYNK_COCKPIT_RECEIVED');
      const next={...doc,status:'cancelled',finishedAt:iso(now),cancelledBy:user.id};
      store.put(OPS_COCKPIT_KINDS.commands,id,next);
      return {ok:true,command:commandView(next,now)};
    });
  }

  function sync(user,input){
    admin(user);
    const now=nowMs(),snap=normalizeOpsCockpitSync(input,{now}),at=iso(now);
    return store.transaction(()=>{
      const updated=[];
      // 결과는 만료 확정보다 먼저 본다(r4 수락 판정표).
      //   받아 가지 않은 명령, 완료 · 실패 · 취소 · 만료로 닫힌 명령에는 회신을 받지 않는다.
      //   시간 초과(확정 전 포함)로 닫힌 명령은 늦은 running을 받지 않고, 같은 명령이 새로 나가 있으면 늦은 done · failed도 받지 않는다.
      //   그 밖의 늦은 done · failed는 실제 결과로 시간 초과를 대신한다(PC가 실제로 끝낸 일을 잃지 않는다).
      //   running 회신은 받을 때마다 생존 신호(lastHeartbeatAt)를 적는다(내부 전용, 화면 응답에는 싣지 않는다).
      const reqMs=doc=>Date.parse(doc?.requestedAt||'');
      const hasNewerSameAction=doc=>commands().some(other=>{
        if(other.id===doc.id||other.action!==doc.action)return false;
        const otherMs=reqMs(other),docMs=reqMs(doc);
        return otherMs>docMs||(otherMs===docMs&&!FINAL.includes(other.status));
      });
      for(const update of snap.commandUpdates){
        const doc=store.get(OPS_COCKPIT_KINDS.commands,update.id);
        if(!plain(doc)||!doc.dispatchedAt){updated.push({id:update.id,accepted:false});continue;}
        const effective=opsCockpitEffectiveStatus(doc,now);
        if(['done','failed','cancelled','expired'].includes(doc.status)||effective==='expired'){updated.push({id:update.id,accepted:false});continue;}
        const isTimedOut=doc.status==='timed_out'||effective==='timed_out';
        if(isTimedOut&&(update.status==='running'||hasNewerSameAction(doc))){updated.push({id:update.id,accepted:false});continue;}
        let next;
        if(update.status==='running'){
          next={...doc,status:'running',startedAt:doc.startedAt||update.startedAt||at,finishedAt:null,lastHeartbeatAt:at,
            resultSummary:update.resultSummary||doc.resultSummary||'',errorSummary:''};
        }else{
          // 끝난 시각은 받아 간 때 이후이고 지금(허용 오차 포함)보다 앞설 때만 믿는다. 아니면 서버 시각으로 적는다.
          const finMs=instantOf(update.finishedAt||''),dispMs=instantOf(doc.dispatchedAt||'');
          const finishedAt=finMs!==null&&(dispMs===null||finMs>=dispMs)&&finMs<=now+OPS_COCKPIT_LIMITS.futureSkewMs?new Date(finMs).toISOString():at;
          next={...doc,status:update.status,startedAt:doc.startedAt||update.startedAt||null,finishedAt,
            resultSummary:update.resultSummary||doc.resultSummary||'',
            errorSummary:update.status==='done'?'':update.errorSummary||''};
        }
        store.put(OPS_COCKPIT_KINDS.commands,doc.id,next);updated.push({id:update.id,accepted:true});
      }
      settleExpired(now);
      const prev=snapshotDoc(),prevMs=instantOf(prev?.generatedAt||'');
      // 같은 시각의 판도 덮어쓰지 않는다(엄격 단조 증가).
      const older=!!prev&&prevMs!==null&&prevMs>=snap.generatedMs;
      // running 명령은 새 판(pullCommands)에 실행 중 보고가 빠졌다는 이유만으로 닫지 않는다(r6 GA8 · GA11).
      // 종료 확인 없이 닫으면 같은 명령의 중복 발행이 풀리기 때문이다. PC의 done · failed 회신만 running을 닫는다.
      let stored=false,reason='',revision=revisionOf(prev),syncedAt=prev?.syncedAt||null;
      if(older)reason='older';
      else{
        revision=(revision||0)+1;syncedAt=at;stored=true;
        store.put(OPS_COCKPIT_KINDS.snapshot,SNAPSHOT_ID,{version:1,revision,generatedAt:snap.generatedAt,syncedAt:at,syncedBy:user.id,fuel:snap.fuel,servers:snap.servers});
      }
      let pendingCommands=[];
      if(snap.pullCommands){
        // queued 명령을 내려보낸다(GA11). 처음 내려갈 때만 dispatchedAt을 찍고(그때부터 관리자 취소는 409), PC가 running · done · failed를
        // 회신하기 전까지(10분 timed_out 전) 같은 명령을 다시 싣는다. 응답이 사라져도 다음 sync에서 받아 가고, PC는 done[id]로 멱등 실행한다.
        pendingCommands=commands().filter(doc=>doc.status==='queued'&&opsCockpitEffectiveStatus(doc,now)==='queued').sort((a,b)=>String(a.requestedAt).localeCompare(String(b.requestedAt))).map(doc=>{
          const dispatchedAt=doc.dispatchedAt||at;
          if(!doc.dispatchedAt)store.put(OPS_COCKPIT_KINDS.commands,doc.id,{...doc,dispatchedAt});
          return {id:doc.id,action:doc.action,label:OPS_COCKPIT_ACTIONS[doc.action]||doc.action,requestedAt:doc.requestedAt,dispatchedAt};
        });
      }
      prune();
      return {ok:true,stored,reason,revision,syncedAt,updated,pendingCommands};
    });
  }

  function badgeCount(user){
    admin(user);
    const now=nowMs();
    return {alerts:alertsOf(snapshotDoc(),now).total,pendingCommands:commands().filter(doc=>ACTIVE.includes(opsCockpitEffectiveStatus(doc,now))).length};
  }

  return {workspace,requestCommand,cancelCommand,sync,badgeCount};
}
