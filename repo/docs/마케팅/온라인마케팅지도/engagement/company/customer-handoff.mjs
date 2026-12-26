import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

// SYNK 2.0 Wave 3C: 동의 기반 핸드오프와 단일 동의 · 철회 장부.
// 한 서비스(진단 · 계산기 등)에서 고객이 동의한 칸만 골라 다른 서비스로 한 번 넘긴다. 넘길 내용은 암호화해 두고,
// 일회용 코드로 한 번만 꺼낼 수 있으며, 철회하면 그 자리에서 원문을 지우고 장부에 철회 기록만 남긴다.
const HANDOFFS='customerHandoffs',LEDGER='customerConsentLedger',CODE_INDEX='customerHandoffCodes';
const MINUTE=60000,DAY=86400000;
const fail=(code,message,status=400)=>Object.assign(new Error(message),{code,status});

export const HANDOFF_SOURCES=Object.freeze(['boss-diagnosis','studio-fit','study-cost-check','ai-one-task','synk-home','academy','life','marketing','shift','solio']);
export const HANDOFF_TARGETS=Object.freeze(['academy','shift','solio','marketing','studio-fit','life','artist','contents','inquiry']);
export const HANDOFF_PURPOSES=Object.freeze(['diagnosis-handoff','quote-prefill','training-match','solio-setup','inquiry-prefill']);
export const HANDOFF_LOCALES=Object.freeze(['ko','en','mn']);
// T2(돈 받기 직전) 전에는 라이프 고객의 여권 · 비자 · 체류 서류가 SHIFT 쪽(솔리오 포함)으로 넘어가지 않는다.
export const SHIFT_TARGETS=new Set(['shift','solio']);
export const LIFE_SOURCES=new Set(['life','study-cost-check']);
// 1차 잠금: SHIFT · 솔리오로는 업무 · 진단 칸만 넘긴다(중첩 경로도 칸마다 본다). 파일 · 문서 · 신분증 칸은 목록에 없다.
export const SHIFT_ALLOWED_FIELDS=new Set(['role','bottleneck','mode','budget','path','nextStep','companySize','teamSize','industry','useCase','locale','goal','toolNeeds',
  'workType','channel','summary','note','memo','plan','tier','product','platform','diagnosisVersion','range','category','stage','timeline','priority','level','region',
  'language','headcount','painPoint','preference','tools','score']);
// 2차 잠금: 칸 이름과 값 모두에서 본다. 퍼센트 인코딩(부분 · 2회) · 전각(NFKC) · 제로폭 문자를 풀고, 띄어 쓴 원문과 구분자를 뺀 글을 함께 본다.
// 「advisable」 · 「소비자」 · 「경비자동화」 · 「준비자료」 · 「비자발적」 · 「참여 권한」 · 「체류 증가」 · 「오픈 D-2 일정 변경」 같은 말은 막지 않는다.
const VISA_FALSE_POSITIVE=/(?:소비자|경비자|설비자|준비자|장비자|예비자|대비자|정비자|자비자|비자발적|비자금|비자나무|참여\s*권한|부여\s*권한|급여\s*권한|대여\s*권한)/gu;
const T2_SPACED=[
  /(?<![a-z])visas?(?![a-z])/u,
  /student\s*visas?|work\s*visas?/u,
  /(?<![a-z])arc(?:[\s_-]*(?:no|num(?:ber)?|id))?(?![a-z])/u,
  /여권|(?<![가-힣])여\s+권/u,
  /체류\s*(?:증(?!가)|자격|기간|허가서?|신고|연장|카드)/u,
  /외국인\s*등록/u,
  /(?<![가-힣])사증/u,
  /(?<![а-яёөү])виз/u,
  /оршин\s*суух/u,
];
const T2_COMPACT=/passport|alienreg|residencecard|residencepermit|staypermit|immigration|외국인등록|거소증|영주권|출입국|신분증|паспорт|оршинсуух/u;
// 체류자격 코드. D-2 · D-4 · D-10은 「오픈 D-2 일정 변경」 같은 한국어 카운트다운이면 막지 않는다(같은 글에 비자 · 체류 문맥이 있으면 막는다).
const STATUS_CODE=/(?<![a-z0-9가-힣])(?:(d)[-‐‑–—]?(?:2|4|10)|e[-‐‑–—]?7|f[-‐‑–—]?[2456])(?![a-z0-9])/gu;
const COUNTDOWN_BEFORE=/(?:오픈|행사|런칭|출시|개강|마감|공연)\s*$/u;
const VISA_CONTEXT=/비자|체류|체류자격|유학|취업|연장|자격\s*변경|(?<![가-힣])사증/u;
function statusCodeBlocked(spaced){
  const visaCleaned=spaced.replace(VISA_FALSE_POSITIVE,'');
  for(const match of spaced.matchAll(STATUS_CODE)){
    if(!match[1])return true;
    if(!COUNTDOWN_BEFORE.test(spaced.slice(Math.max(0,match.index-12),match.index))||VISA_CONTEXT.test(visaCleaned))return true;
  }
  return false;
}
export const T2_BLOCKED_KEY_RE={test:value=>t2Blocked(value)};
// 칸 이름: 긴 낱말은 어디에 있든 막고, 짧아서 다른 낱말(hotel · excel · thumbnail)에 섞이는 tel · cell · mail · dob · ssn · rrn은 낱말 · 카멜 경계에서만 막는다.
const MINOR_KEY_LOOSE=/e_?mail|phone|mobile|contact|birth|addr|marketing|ad_?track|third_?party|resident|이메일|메일|전화|연락처|휴대폰|핸드폰|생년월일|주소|주민|마케팅|광고/u;
const MINOR_KEY_TOKEN=/(?:^|_)(?:mail(?:_?addr(?:ess)?)?|cell(?:_?phone)?|tel(?:_?(?:no|num(?:ber)?|phone))?|dob|ssn|rrn)(?:_|$)/u;
export const MINOR_BLOCKED_FIELDS=new Set(['email','phone','contact','marketingOptIn','adTracking','thirdPartyShare','address','birthDate','ssn']);
// 값: 이메일 · 한국 휴대폰(앞 0이 빠진 숫자형 포함) · 국제 번호(괄호 지역번호 포함) · 북미식/지역 번호 · 몽골 8자리 번호 · 이어 쓴 8~11자리 전화 번호.
const MINOR_VALUE_RE=[/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,/01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/,/\+\d{1,3}[-\s.]*(?:\(\d{1,4}\)|\d{1,4})[-\s.]?\d{2,4}[-\s.]?\d{3,4}/,/(?:\(\d{2,4}\)|0\d{1,2})[-\s.]?\d{3,4}[-\s.]\d{4}/,/\b\d{3}[-\s.]\d{3}[-\s.]\d{4}\b/,
  /\b[6789]\d{3}[-\s.]?\d{4}\b/,/(?<!\d)(?:0\d{7,10}|1[016789]\d{7,8}|[6789]\d{7}|976[6789]\d{7}|8210\d{7,8})(?!\d)/];
const FORBIDDEN_KEYS=new Set(['__proto__','constructor','prototype']);
const FIELD=/^[a-zA-Z0-9_.-]{1,64}$/,IDEMPOTENCY=/^[a-zA-Z0-9_-]{8,128}$/,CODE=/^SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/,HEX64=/^[a-f0-9]{64}$/i;
const ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',MAX_PAYLOAD_BYTES=8192,MAX_DEPTH=8;
export const MAX_ACTIVE_HANDOFFS=5000;
// 한 접속 주소(HMAC으로만 적는다)가 동시에 쥘 수 있는 활성 연결 코드 수. 한 주소가 전체 상한을 독점하지 못하게 한다.
export const MAX_ACTIVE_HANDOFFS_PER_CLIENT=100;
const RETAIN_CLOSED_MS=90*DAY,PRUNE_EVERY_MS=MINUTE;
const INPUT_KEYS=new Set(['sourceService','targetService','purpose','locale','allowedFields','payload','snapshotHash','consentAccepted','consentVersion','expiresAt','idempotencyKey','minorSafeTrack','customerKey']);

// 퍼센트 인코딩 최대 2회(인코딩된 조각만 풀어 「할인 50%」 같은 낱 % 하나 때문에 통째로 실패하지 않게) · NFKC · 제로폭 문자 제거 · camelCase 띄우기 · 소문자.
const decodePercentRuns=text=>text.replace(/(?:%[0-9A-Fa-f]{2})+/g,run=>{try{return decodeURIComponent(run);}catch{return run;}});
export function normalizeForBoundary(value){
  let text=String(value??'');
  for(let i=0;i<2&&/%[0-9a-f]{2}/i.test(text);i++){const next=decodePercentRuns(text);if(next===text)break;text=next;}
  return text.normalize('NFKC').replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g,'').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase();
}
export function t2Blocked(value){
  const spaced=normalizeForBoundary(value),compact=spaced.replace(/[\s_\-.·:/|\\,;'"()[\]{}+*~`!?@#$%^&=<>]+/gu,'');
  const cleaned=spaced.replace(VISA_FALSE_POSITIVE,'');
  return /비자/u.test(cleaned)||T2_SPACED.some(pattern=>pattern.test(cleaned))||T2_COMPACT.test(compact)||statusCodeBlocked(spaced);
}
const minorKey=key=>{
  const words=String(key).normalize('NFKC').replace(/([a-z0-9])([A-Z])/g,'$1_$2').toLowerCase().replace(/[^a-z0-9가-힣]+/gu,'_');
  return MINOR_KEY_LOOSE.test(words)||MINOR_KEY_TOKEN.test(words);
};
const minorValue=value=>{
  const text=String(value).normalize('NFKC');
  const unwrapped=text.replace(/[()]/g,' ').replace(/\s+/g,' ');
  return MINOR_VALUE_RE.some(pattern=>pattern.test(text)||pattern.test(unwrapped));
};

const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype;
// 키 순서와 상관없이 같은 내용이면 같은 글이 되는 JSON(스냅숏 해시용).
export function canonicalJson(value){
  if(Array.isArray(value))return '['+value.map(canonicalJson).join(',')+']';
  if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonicalJson(value[key])).join(',')+'}';
  return JSON.stringify(value===undefined?null:value);
}
export const canonicalSnapshotHash=value=>createHash('sha256').update(canonicalJson(value)).digest('hex');

function walk(value,visit,depth=0){
  if(depth>MAX_DEPTH)throw fail('HANDOFF_INVALID','넘길 내용이 너무 깊습니다. 항목을 줄여 주세요.');
  if(Array.isArray(value)){for(const item of value)walk(item,visit,depth+1);return;}
  if(value&&typeof value==='object'){for(const [key,item]of Object.entries(value)){visit(key,'key');walk(item,visit,depth+1);}return;}
  if(typeof value==='string')visit(value,'value');
  else if(typeof value==='number'&&Number.isFinite(value))visit(String(value),'value');
}
function pick(payload,field){
  if(Object.hasOwn(payload,field))return {found:true,value:payload[field],path:[field]};
  const path=field.split('.');let current=payload;
  for(const part of path){if(!plain(current)||!Object.hasOwn(current,part))return {found:false};current=current[part];}
  return {found:true,value:current,path};
}
function place(target,path,value){let node=target;path.slice(0,-1).forEach(part=>{node[part]=plain(node[part])?node[part]:{};node=node[part];});node[path.at(-1)]=value;}
const t2Fail=()=>fail('T2_BOUNDARY_BLOCKED','이 내용은 이 서비스로 넘길 수 없습니다.',403);
// SHIFT · 솔리오 경계: 출처 · 칸 이름(화이트리스트) · 칸 이름과 값(정규화 낱말)을 모두 본다. 만들 때와 꺼낼 때 두 번 부른다.
function assertShiftBoundary({sourceService,allowedFields,payload,filteredPayload}){
  if(LIFE_SOURCES.has(sourceService))throw t2Fail();
  if(allowedFields.some(field=>field.split('.').some(part=>!SHIFT_ALLOWED_FIELDS.has(part)||t2Blocked(part))))throw t2Fail();
  // 넘길 칸 안쪽의 이름도 화이트리스트 안이어야 한다(배열 안의 값은 이름이 없으므로 값 낱말만 본다).
  walk(filteredPayload,(text,kind)=>{if(kind==='key'&&!SHIFT_ALLOWED_FIELDS.has(text))throw t2Fail();});
  walk(payload,text=>{if(t2Blocked(text))throw t2Fail();});
}

export function createCustomerHandoffService({store,clock=()=>new Date().toISOString(),random=randomBytes,maxActiveHandoffs=MAX_ACTIVE_HANDOFFS,maxActivePerClient=MAX_ACTIVE_HANDOFFS_PER_CLIENT,walRetryMs=[200,1000,5000]}={}){
  if(!store)throw new TypeError('store is required');
  const limits=new Map();
  let needsLegacyScan=false;
  let stopped=false,walTimer=null,walTries=0,lastPruneAt=-Infinity,activeCount=null;
  const nowIso=()=>{const value=Date.parse(clock());if(!Number.isFinite(value))throw new Error('Invalid handoff clock');return new Date(value).toISOString();};
  const keyed=(label,value)=>createHmac('sha256',store.key).update(label+'\0'+value).digest('hex');
  const idFor=idempotencyKey=>'ho-'+keyed('handoff-idempotency',idempotencyKey).slice(0,40);
  const withdrawTokenFor=id=>keyed('handoff-withdraw',id);
  const consentIdFor=id=>'consent-'+id.slice(3);
  const clientKeyFor=client=>keyed('handoff-client',String(client||''));
  const tx=fn=>store.db?.isTransaction?fn():store.transaction(fn);

  // 지운 칸은 secure_delete로 0을 채운다.
  function secure(fn){
    const before=store.db?.prepare('PRAGMA secure_delete').get()?.secure_delete;
    store.db?.exec('PRAGMA secure_delete=ON');
    try{return fn();}finally{if(before!==undefined)store.db.exec('PRAGMA secure_delete='+(['OFF','ON','FAST'][before]||'ON'));}
  }
  // 덮어쓰기 전 판이 -wal 파일에 남지 않게 비운다. 읽는 쪽이 있어 못 비우면 짧은 간격부터 다시 해 본다(website-inquiry-service.mjs와 같은 방식).
  function truncateWal(){
    if(!store.db)return true;
    const wait=store.db.prepare('PRAGMA busy_timeout').get()?.timeout;let done=false;
    try{store.db.exec('PRAGMA busy_timeout=0');done=store.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy===0;}catch{}
    finally{try{store.db.exec('PRAGMA busy_timeout='+(Number.isInteger(wait)?wait:5000));}catch{}}
    return done;
  }
  function cleanWal(fresh=false){
    if(truncateWal()){clearTimeout(walTimer);walTimer=null;walTries=0;return true;}
    if(fresh){clearTimeout(walTimer);walTimer=null;walTries=0;}
    if(!walTimer&&!stopped&&walRetryMs.length){walTimer=setTimeout(()=>{walTimer=null;if(!stopped)cleanWal();},walRetryMs[Math.min(walTries++,walRetryMs.length-1)]);walTimer.unref?.();}
    return false;
  }
  function stop(){stopped=true;clearTimeout(walTimer);walTimer=null;}

  function checkRate(client){
    const now=Date.parse(nowIso());
    for(const [key,value]of limits)if(value.until<=now)limits.delete(key);
    if(limits.size>5000)throw fail('HANDOFF_RATE_LIMITED','요청이 많습니다. 잠시 후 다시 시도해 주세요.',429);
    for(const [key,max]of [['client:'+clientKeyFor(client),30],['all',600]]){
      const value=limits.get(key)||{until:now+MINUTE,count:0};
      if(value.count>=max)throw fail('HANDOFF_RATE_LIMITED','요청이 많습니다. 잠시 후 다시 시도해 주세요.',429);
      value.count++;limits.set(key,value);
    }
  }
  // 라우트가 본문을 읽기 전에 이미 셌으면(rateChecked) 다시 세지 않는다.
  const rate=context=>{if(context?.rateChecked!==true)checkRate(context?.client);};
  function choice(value,allowed,label){if(typeof value!=='string'||!allowed.includes(value))throw fail('HANDOFF_INVALID',label+'을(를) 확인해 주세요.');return value;}

  // 코드 색인(kind customerHandoffCodes, id=코드)으로 한 번에 찾는다. 색인이 덜 찬 옛 자료인지는 서비스를 만들 때 한 번만 보고(needsLegacyScan),
  // 미스 때마다 전체 건수를 다시 세지 않는다(진짜 O(1) 미스).
  function indexed(){return store.count(CODE_INDEX)>=store.count(HANDOFFS);}
  function byCode(code){
    const normalized=typeof code==='string'?code.trim().toUpperCase():'';
    if(!CODE.test(normalized))throw fail('HANDOFF_NOT_FOUND','연결 코드를 찾을 수 없습니다.',404);
    const index=store.get(CODE_INDEX,normalized);
    if(index){const row=store.get(HANDOFFS,index.handoffId);if(row?.handoffCode===normalized)return row;}
    if(!needsLegacyScan)return null;
    return store.all(HANDOFFS).find(row=>row.handoffCode===normalized)||null;
  }
  function newCode(){
    const used=needsLegacyScan?new Set(store.all(HANDOFFS).map(row=>row.handoffCode)):null;
    for(let tries=0;tries<20;tries++){
      const bytes=random(8);let text='';
      for(let i=0;i<8;i++)text+=ALPHABET[bytes[i]%ALPHABET.length];
      const code=`SYNK-${text.slice(0,4)}-${text.slice(4)}`;
      if(!store.get(CODE_INDEX,code)&&!used?.has(code))return code;
    }
    throw fail('HANDOFF_UNAVAILABLE','연결 코드를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.',503);
  }
  // 옛 자료에 색인을 한 번 채운다.
  if(!indexed())tx(()=>{for(const row of store.all(HANDOFFS))if(row.handoffCode&&!store.get(CODE_INDEX,row.handoffCode))store.put(CODE_INDEX,row.handoffCode,{id:row.handoffCode,handoffId:row.id});});
  // 채운 뒤에도 색인 안 된 행(코드가 어긋난 옛 행)이 남았을 때만 미스에서 훑는다.
  needsLegacyScan=store.all(HANDOFFS).some(row=>row.handoffCode&&store.get(CODE_INDEX,row.handoffCode)?.handoffId!==row.id);
  // 활성 건수는 메모리가 아니라 DB에서 센다(여러 서버가 같은 DB를 써도 상한을 넘지 않게). 부르는 쪽 거래(BEGIN IMMEDIATE) 안에서 부른다.
  function activeInDb(now,clientKey=null){
    const iso=new Date(now).toISOString();
    if(store.db?.prepare){
      const sql="SELECT COUNT(*) AS count FROM documents WHERE kind=? AND json_extract(body,'$.status')='active' AND json_extract(body,'$.expiresAt')>?"+(clientKey?" AND json_extract(body,'$.clientKey')=?":'');
      return Number(store.db.prepare(sql).get(...[HANDOFFS,iso,...(clientKey?[clientKey]:[])])?.count)||0;
    }
    return store.all(HANDOFFS).filter(row=>row.status==='active'&&Date.parse(row.expiresAt)>now&&(!clientKey||row.clientKey===clientKey)).length;
  }

  // 만료된 원문을 지우고(장부는 남긴다), 90일 지난 끝난 행과 색인을 정리하고, 활성 건수를 다시 센다.
  function prune({force=false}={}){
    const at=nowIso(),now=Date.parse(at);
    if(!force&&now-lastPruneAt<PRUNE_EVERY_MS&&activeCount!==null)return {skipped:true};
    lastPruneAt=now;
    let expired=0,removed=0,active=0,purged=0;
    secure(()=>tx(()=>{
      for(let row of store.all(HANDOFFS)){
        // 원문이 남은 옛 소비 · 철회 행은 바로 원문을 지운다(구판에서 소비해도 원문이 남던 행).
        if(row.encryptedPayload&&(row.status==='consumed'||row.status==='withdrawn')){row={...row,encryptedPayload:null};store.put(HANDOFFS,row.id,row);purged++;}
        const done=row.status==='withdrawn'||row.status==='consumed'||row.status==='expired'||now>=Date.parse(row.expiresAt);
        if(!done){active++;continue;}
        if(row.encryptedPayload&&row.status==='active'&&now>=Date.parse(row.expiresAt)){store.put(HANDOFFS,row.id,{...row,encryptedPayload:null,status:'expired',expiredAt:at});expired++;continue;}
        const endedAt=Math.max(...[row.expiresAt,row.consumedAt,row.withdrawnAt,row.expiredAt].map(value=>Date.parse(value)).filter(Number.isFinite));
        if(Number.isFinite(endedAt)&&now-endedAt>=RETAIN_CLOSED_MS){store.remove(HANDOFFS,row.id);if(row.handoffCode)store.remove(CODE_INDEX,row.handoffCode);removed++;}
      }
    }));
    activeCount=active;
    if(expired||removed||purged)cleanWal(true);
    return {expired,removed,active,purged};
  }
  function maintain(){return prune({force:true});}

  function validate(input,context={}){
    if(!plain(input)||Object.keys(input).some(key=>!INPUT_KEYS.has(key)))throw fail('HANDOFF_INVALID','넘길 항목을 확인해 주세요.');
    const sourceService=choice(input.sourceService,HANDOFF_SOURCES,'보내는 서비스');
    const targetService=choice(input.targetService,HANDOFF_TARGETS,'받는 서비스');
    const purpose=choice(input.purpose,HANDOFF_PURPOSES,'넘기는 목적');
    const locale=input.locale===undefined?'ko':choice(input.locale,HANDOFF_LOCALES,'언어');
    if(input.minorSafeTrack!==undefined&&typeof input.minorSafeTrack!=='boolean')throw fail('HANDOFF_INVALID','미성년자 보호 여부를 확인해 주세요.');
    // 서버가 미성년자로 확인한 요청은 본문이 false여도 보호 과정으로 다룬다.
    const minorSafeTrack=context.forceMinorSafeTrack===true||input.minorSafeTrack===true;
    if(typeof input.idempotencyKey!=='string'||!IDEMPOTENCY.test(input.idempotencyKey))throw fail('HANDOFF_INVALID','요청 번호를 확인해 주세요.');
    if(input.consentAccepted!==true||typeof input.consentVersion!=='string'||!/^[A-Za-z0-9_.:-]{1,64}$/.test(input.consentVersion))throw fail('CONSENT_REQUIRED','넘기기 전에 동의가 필요합니다.');
    if(!Array.isArray(input.allowedFields)||input.allowedFields.length<1||input.allowedFields.length>20||input.allowedFields.some(field=>typeof field!=='string'||!FIELD.test(field))
      ||new Set(input.allowedFields).size!==input.allowedFields.length)throw fail('HANDOFF_INVALID','넘길 항목 이름을 확인해 주세요.');
    if(!plain(input.payload))throw fail('HANDOFF_INVALID','넘길 내용을 확인해 주세요.');
    if(input.customerKey!==undefined&&input.customerKey!==null&&(typeof input.customerKey!=='string'||!IDEMPOTENCY.test(input.customerKey)))throw fail('HANDOFF_INVALID','고객 확인 값을 확인해 주세요.');
    const allowedFields=[...input.allowedFields];
    // 프로토타입 오염: 칸 이름 · 내용 이름에 __proto__ · constructor · prototype을 받지 않는다.
    if(allowedFields.some(field=>field.split('.').some(part=>!part||FORBIDDEN_KEYS.has(part))))throw fail('HANDOFF_INVALID','넘길 항목 이름을 확인해 주세요.');
    walk(input.payload,(text,kind)=>{if(kind==='key'&&FORBIDDEN_KEYS.has(text))throw fail('HANDOFF_INVALID','넘길 내용을 확인해 주세요.');});
    const filteredPayload={};
    for(const field of allowedFields){const found=pick(input.payload,field);if(found.found)place(filteredPayload,found.path,found.value);}
    // 하드 경계: 라이프 출처나 체류 서류 낌새가 있으면 SHIFT · 솔리오로는 아예 받지 않는다(아무것도 쓰지 않는다).
    if(SHIFT_TARGETS.has(targetService))assertShiftBoundary({sourceService,allowedFields,payload:input.payload,filteredPayload});
    if(minorSafeTrack){
      let blocked=allowedFields.some(field=>field.split('.').some(minorKey));
      if(!blocked)walk(input.payload,(text,kind)=>{if(kind==='key'?minorKey(text):minorValue(text))blocked=true;});
      if(blocked)throw fail('MINOR_SAFE_FIELD_BLOCKED','미성년자 보호 과정에서는 연락처와 광고 관련 항목을 넘길 수 없습니다.');
    }
    if(Buffer.byteLength(JSON.stringify(filteredPayload))>MAX_PAYLOAD_BYTES)throw fail('HANDOFF_PAYLOAD_TOO_LARGE','넘길 내용이 너무 큽니다. 항목을 줄여 주세요.',413);
    const snapshotHash=canonicalSnapshotHash(filteredPayload);
    if(input.snapshotHash!==undefined&&input.snapshotHash!==null&&(typeof input.snapshotHash!=='string'||!HEX64.test(input.snapshotHash)||input.snapshotHash.toLowerCase()!==snapshotHash))
      throw fail('SNAPSHOT_HASH_MISMATCH','동의한 내용과 넘길 내용이 다릅니다. 다시 확인해 주세요.');
    const now=Date.parse(nowIso());let expiresAt;
    if(input.expiresAt===undefined||input.expiresAt===null)expiresAt=new Date(now+7*DAY).toISOString();
    else{
      const time=typeof input.expiresAt==='string'?Date.parse(input.expiresAt):NaN;
      // 여기서는 형식만 본다. 5분 · 30일 범위는 같은 요청 재시도(중복)를 먼저 확인한 뒤 create에서 본다.
      if(!Number.isFinite(time))throw fail('HANDOFF_INVALID','만료 시각은 5분 뒤부터 30일 안으로 정해 주세요.');
      expiresAt=new Date(time).toISOString();
    }
    // 공개 요청이 보낸 고객 값은 「확인 안 됨」으로만 적는다. 서버가 확인한 값(context.verifiedCustomerKey)만 고객 단위 연쇄 철회에 쓴다.
    const verified=typeof context.verifiedCustomerKey==='string'&&IDEMPOTENCY.test(context.verifiedCustomerKey)?context.verifiedCustomerKey:null;
    const rawKey=verified||input.customerKey||null;
    const customerKey=rawKey?keyed('handoff-customer',rawKey):null,customerKeyVerified=!!verified;
    const requestFingerprint=canonicalSnapshotHash({sourceService,targetService,purpose,consentVersion:input.consentVersion,snapshotHash,allowedFields,locale,minorSafeTrack,
      customerKey,customerKeyVerified,explicitExpiresAt:input.expiresAt??null});
    return {sourceService,targetService,purpose,locale,minorSafeTrack,allowedFields,filteredPayload,snapshotHash,consentVersion:input.consentVersion,expiresAt,customerKey,
      customerKeyVerified,idempotencyKey:input.idempotencyKey,requestFingerprint};
  }
  function meta(row){return {handoffId:row.id,handoffCode:row.handoffCode,consentId:row.consentId,status:statusOf(row),sourceService:row.sourceService,targetService:row.targetService,
    purpose:row.purpose,allowedFields:[...row.allowedFields],snapshotHash:row.snapshotHash,consentVersion:row.consentVersion,locale:row.locale,minorSafeTrack:row.minorSafeTrack,
    createdAt:row.createdAt,expiresAt:row.expiresAt};}

  function create(input={},context={}){
    rate(context);
    const value=validate(input,context),id=idFor(value.idempotencyKey),consentId=consentIdFor(id);
    prune();
    const clientKey=clientKeyFor(context?.client);
    return tx(()=>{
      // 같은 요청 재시도는 만료 하한(5분)보다 먼저 본다: 남은 시간이 5분 아래여도 같은 내용이면 그대로 돌려준다.
      const existing=store.get(HANDOFFS,id);
      if(existing){
        if(existing.requestFingerprint!==value.requestFingerprint)throw fail('HANDOFF_IDEMPOTENCY_CONFLICT','같은 요청 번호로 다른 내용을 보냈습니다. 새 요청으로 보내 주세요.',409);
        return {ok:true,duplicate:true,...meta(existing),withdrawToken:withdrawTokenFor(id)};
      }
      // 90일 정리로 행이 지워졌어도 같은 동의 번호의 장부(과거 동의 · 철회 감사 기록)는 절대 덮어쓰지 않는다.
      if(store.get(LEDGER,consentId))throw fail('HANDOFF_IDEMPOTENCY_CONFLICT','이미 쓴 요청 번호입니다. 새 요청으로 보내 주세요.',409);
      const now=Date.parse(nowIso()),expiry=Date.parse(value.expiresAt);
      if(input.expiresAt!==undefined&&input.expiresAt!==null&&(expiry<now+5*MINUTE||expiry>now+30*DAY))throw fail('HANDOFF_INVALID','만료 시각은 5분 뒤부터 30일 안으로 정해 주세요.');
      if(activeInDb(now)>=maxActiveHandoffs)throw fail('HANDOFF_CAPACITY_EXCEEDED','지금은 연결 코드를 더 만들 수 없습니다. 잠시 후 다시 시도해 주세요.',503);
      if(activeInDb(now,clientKey)>=maxActivePerClient)throw fail('HANDOFF_CAPACITY_EXCEEDED','이 연결에서 만든 연결 코드가 너무 많습니다. 쓰지 않는 코드를 철회하거나 잠시 후 다시 시도해 주세요.',429);
      const at=nowIso(),handoffCode=newCode();
      const row={id,handoffCode,consentId,requestFingerprint:value.requestFingerprint,sourceService:value.sourceService,targetService:value.targetService,purpose:value.purpose,
        locale:value.locale,allowedFields:value.allowedFields,snapshotHash:value.snapshotHash,consentVersion:value.consentVersion,minorSafeTrack:value.minorSafeTrack,
        customerKey:value.customerKey,customerKeyVerified:value.customerKeyVerified,clientKey,encryptedPayload:store.encrypt(value.filteredPayload),status:'active',createdAt:at,expiresAt:value.expiresAt,
        consumedAt:null,withdrawnAt:null};
      store.put(HANDOFFS,id,row);
      store.put(CODE_INDEX,handoffCode,{id:handoffCode,handoffId:id});
      store.put(LEDGER,consentId,{id:consentId,consentId,handoffId:id,customerKey:value.customerKey,customerKeyVerified:value.customerKeyVerified,sourceService:value.sourceService,
        targetService:value.targetService,purpose:value.purpose,allowedFields:value.allowedFields,snapshotHash:value.snapshotHash,consentVersion:value.consentVersion,locale:value.locale,
        minorSafeTrack:value.minorSafeTrack,status:'active',consentedAt:at,expiresAt:value.expiresAt,consumedAt:null,withdrawnAt:null,withdrawReason:null});
      if(activeCount!==null)activeCount++;
      return {ok:true,duplicate:false,...meta(row),withdrawToken:withdrawTokenFor(id)};
    });
  }
  // 고객 단위 철회는 철회 때 같은 고객 · 목적의 앞선 행을 한꺼번에 덮으므로, 여기서는 그 행 자신과 장부만 본다.
  function withdrawnLater(row){
    if(row.status==='withdrawn'||row.withdrawnAt)return true;
    return !!store.get(LEDGER,row.consentId)?.withdrawnAt;
  }
  // 사용 기한이 지난 코드는 소비했더라도 「만료」다(새 문의에 잇지 않는다).
  function statusOf(row,now=Date.parse(nowIso())){
    if(withdrawnLater(row))return 'withdrawn';
    if(row.status==='expired'||now>=Date.parse(row.expiresAt))return 'expired';
    if(row.status==='consumed')return 'consumed';
    return 'active';
  }
  function preview({handoffCode}={},context={}){
    rate(context);
    const row=byCode(handoffCode);if(!row)throw fail('HANDOFF_NOT_FOUND','연결 코드를 찾을 수 없습니다.',404);
    return {ok:true,status:statusOf(row),sourceService:row.sourceService,targetService:row.targetService,purpose:row.purpose,allowedFields:[...row.allowedFields],
      consentVersion:row.consentVersion,locale:row.locale,minorSafeTrack:row.minorSafeTrack,expiresAt:row.expiresAt};
  }
  function redeem({handoffCode,targetService}={},context={}){
    rate(context);
    if(typeof targetService!=='string'||!HANDOFF_TARGETS.includes(targetService))throw fail('HANDOFF_INVALID','받는 서비스를 확인해 주세요.');
    if(context.verifiedTargetService!==undefined&&context.verifiedTargetService!==targetService)throw fail('HANDOFF_TARGET_MISMATCH','이 서비스에서 쓸 수 없는 연결 코드입니다.',403);
    const result=secure(()=>tx(()=>{
      const row=byCode(handoffCode);
      if(!row)throw fail('HANDOFF_NOT_FOUND','연결 코드를 찾을 수 없습니다.',404);
      if(row.targetService!==targetService||(context.verifiedTargetService!==undefined&&row.targetService!==context.verifiedTargetService))
        throw fail('HANDOFF_TARGET_MISMATCH','이 서비스에서 쓸 수 없는 연결 코드입니다.',403);
      if(withdrawnLater(row))throw fail('CONSENT_WITHDRAWN','동의가 철회되어 내용을 넘길 수 없습니다.',410);
      if(row.status==='consumed')throw fail('HANDOFF_ALREADY_CONSUMED','이미 사용한 연결 코드입니다.',409);
      const at=nowIso();
      if(row.status==='expired'||Date.parse(at)>=Date.parse(row.expiresAt))throw fail('HANDOFF_EXPIRED','연결 코드의 사용 기한이 지났습니다.',410);
      if(!row.encryptedPayload)throw fail('CONSENT_WITHDRAWN','동의가 철회되어 내용을 넘길 수 없습니다.',410);
      const payload=store.decrypt(row.encryptedPayload);
      if(canonicalSnapshotHash(payload)!==row.snapshotHash)throw fail('HANDOFF_UNAVAILABLE','넘길 내용을 확인하지 못했습니다. 다시 동의를 받아 주세요.',409);
      // 꺼내기 직전 한 번 더 경계를 본다(저장 뒤 규칙이 바뀌었거나 옛 행이어도 SHIFT · 미성년자 보호로 새지 않게).
      if(SHIFT_TARGETS.has(row.targetService))assertShiftBoundary({sourceService:row.sourceService,allowedFields:row.allowedFields,payload,filteredPayload:payload});
      if(row.minorSafeTrack===true)walk(payload,(text,kind)=>{if(kind==='key'?minorKey(text):minorValue(text))throw fail('MINOR_SAFE_FIELD_BLOCKED','미성년자 보호 과정에서는 연락처 · 마케팅 동의 항목을 넘길 수 없습니다.');});
      // 소비와 같은 거래 안에서 원문을 지운다.
      store.put(HANDOFFS,row.id,{...row,status:'consumed',consumedAt:at,encryptedPayload:null});
      const ledger=store.get(LEDGER,row.consentId);if(ledger)store.put(LEDGER,ledger.id,{...ledger,consumedAt:at});
      return {ok:true,handoffId:row.id,status:'consumed',sourceService:row.sourceService,targetService:row.targetService,purpose:row.purpose,allowedFields:[...row.allowedFields],
        snapshotHash:row.snapshotHash,consentVersion:row.consentVersion,locale:row.locale,minorSafeTrack:row.minorSafeTrack,consumedAt:at,payload};
    }));
    if(activeCount!==null)activeCount=Math.max(0,activeCount-1);
    cleanWal(true);
    return result;
  }
  // 원문(encryptedPayload)을 지운 행으로 덮고 장부에는 철회 묘비만 남긴다. cascade면 같은 고객 · 같은 목적의 앞선 행과 장부도 같은 거래에서 함께 덮는다.
  function erase(row,reason,{cascade=false}={}){
    const at=nowIso();
    const result=secure(()=>tx(()=>{
      const current=store.get(HANDOFFS,row.id);if(!current)throw fail('HANDOFF_NOT_FOUND','연결 코드를 찾을 수 없습니다.',404);
      const already=current.status==='withdrawn'&&!current.encryptedPayload;
      const withdrawnAt=current.withdrawnAt||at;
      const targets=[current];
      // 일괄 철회는 대상 행과 형제 행이 모두 서버가 확인한 고객 값(customerKeyVerified)일 때만 한다.
      // 공개 요청이 보낸(확인 안 된) 고객 값은 남의 행을 건드릴 수 없으므로 그 한 건만 거둔다.
      if(cascade&&current.customerKey&&current.customerKeyVerified===true){
        const cutoff=Date.parse(withdrawnAt);
        for(const other of store.all(HANDOFFS))if(other.id!==current.id&&other.customerKeyVerified===true&&other.customerKey===current.customerKey&&other.purpose===current.purpose&&Date.parse(other.createdAt)<=cutoff)targets.push(other);
      }
      let cascaded=0;
      const scope=cascade&&current.customerKey&&current.customerKeyVerified===true?'customer':'single';
      for(const item of targets){
        const changed=item.encryptedPayload||item.status!=='withdrawn';
        store.put(HANDOFFS,item.id,{...item,encryptedPayload:null,status:'withdrawn',withdrawnAt:item.withdrawnAt||withdrawnAt});
        const ledger=store.get(LEDGER,item.consentId);
        if(ledger&&ledger.status!=='withdrawn')store.put(LEDGER,ledger.id,{...ledger,status:'withdrawn',withdrawnAt:ledger.withdrawnAt||item.withdrawnAt||withdrawnAt,withdrawReason:ledger.withdrawReason||reason,withdrawScope:ledger.withdrawScope||scope});
        if(item!==current&&changed)cascaded++;
      }
      return {ok:true,withdrawn:true,already,consentId:current.consentId,withdrawnAt,cascaded};
    }));
    activeCount=null;lastPruneAt=-Infinity;
    return {...result,wal:cleanWal(true)?'truncated':'pending'};
  }
  function withdraw({handoffCode,withdrawToken}={},context={}){
    rate(context);
    const row=byCode(handoffCode);
    const valid=row&&typeof withdrawToken==='string'&&HEX64.test(withdrawToken)&&timingSafeEqual(Buffer.from(withdrawToken.toLowerCase(),'hex'),Buffer.from(withdrawTokenFor(row.id),'hex'));
    if(!valid)throw fail('HANDOFF_WITHDRAW_FORBIDDEN','철회 확인 값을 확인해 주세요.',403);
    // 공개 철회는 이 코드 한 건만 지운다. 서버가 확인한 고객 값으로 만든 행이면 같은 고객 · 목적의 앞선 동의도 함께 거둔다.
    return erase(row,'customer',{cascade:row.customerKeyVerified===true});
  }
  function admin(user){
    const live=store.get('users',user?.id);
    if(!live?.active)throw fail('CONSENT_AUTH_REQUIRED','먼저 로그인해 주세요.',401);
    if(live.role!=='admin')throw fail('CONSENT_FORBIDDEN','동의 장부는 관리자만 볼 수 있습니다.',403);
    return live;
  }
  function withdrawByStaff(user,consentId,reason='',{cascadeCustomer=false}={}){
    admin(user);
    if(typeof consentId!=='string'||!/^consent-[a-f0-9]{40}$/.test(consentId))throw fail('HANDOFF_INVALID','철회할 동의를 확인해 주세요.');
    if(reason!==undefined&&(typeof reason!=='string'||reason.length>200||/[\u0000-\u001f\u007f]/.test(reason)))throw fail('HANDOFF_INVALID','철회 사유는 200자 안으로 적어 주세요.');
    const ledger=store.get(LEDGER,consentId),row=ledger&&store.get(HANDOFFS,ledger.handoffId);
    if(!row)throw fail('HANDOFF_NOT_FOUND','동의 기록을 찾을 수 없습니다.',404);
    return erase(row,reason?.trim()?'staff:'+reason.trim().slice(0,180):'staff',{cascade:cascadeCustomer===true&&row.customerKeyVerified===true});
  }
  // 두 종류를 한 번씩만 읽어 잇는다(O(N)). 옛 자료를 위해 고객 · 목적별 마지막 인증 일괄 철회 시각도 미리 센다(단건 철회 single은 다른 동의에 번지지 않는다).
  function listLedger(user){
    admin(user);
    const now=Date.parse(nowIso()),counts={total:0,active:0,consumed:0,expired:0,withdrawn:0};
    const handoffs=new Map(store.all(HANDOFFS).map(row=>[row.id,row])),ledgers=store.all(LEDGER),latestWithdrawal=new Map();
    for(const ledger of ledgers)if(ledger.status==='withdrawn'&&ledger.customerKey&&ledger.customerKeyVerified===true&&ledger.withdrawScope!=='single'){
      const key=ledger.customerKey+'\0'+ledger.purpose,time=Date.parse(ledger.withdrawnAt);
      if(Number.isFinite(time)&&!(latestWithdrawal.get(key)>=time))latestWithdrawal.set(key,time);
    }
    const items=ledgers.map(ledger=>{
      const row=handoffs.get(ledger.handoffId);
      let status;
      if(ledger.status==='withdrawn'||ledger.withdrawnAt||row?.status==='withdrawn'||row?.withdrawnAt)status='withdrawn';
      else if(ledger.customerKey&&ledger.customerKeyVerified===true&&latestWithdrawal.get(ledger.customerKey+'\0'+ledger.purpose)>=Date.parse(ledger.consentedAt))status='withdrawn';
      else if(row?.status==='consumed'||ledger.consumedAt)status='consumed';
      else if(row?.status==='expired'||now>=Date.parse(ledger.expiresAt))status='expired';
      else status='active';
      counts.total++;counts[status]=(counts[status]||0)+1;
      return {consentId:ledger.consentId,handoffId:ledger.handoffId,sourceService:ledger.sourceService,targetService:ledger.targetService,purpose:ledger.purpose,
        allowedFields:[...ledger.allowedFields],consentVersion:ledger.consentVersion,locale:ledger.locale,minorSafeTrack:ledger.minorSafeTrack,status,ledgerStatus:ledger.status,
        consentedAt:ledger.consentedAt,expiresAt:ledger.expiresAt,consumedAt:ledger.consumedAt||null,withdrawnAt:ledger.withdrawnAt||null,withdrawReason:ledger.withdrawReason||null};
    }).sort((a,b)=>String(b.consentedAt).localeCompare(String(a.consentedAt)));
    return {checkedAt:new Date(now).toISOString(),counts,items};
  }
  // 접수 때 고객이 붙인 코드가 실제로 있는지만 본다(내용은 꺼내지 않는다).
  function lookupCode(handoffCode){
    let row=null;try{row=byCode(handoffCode);}catch{return {found:false,status:'not_found'};}
    if(!row)return {found:false,status:'not_found'};
    const status=statusOf(row);
    return {found:true,status,linkable:status==='active'||status==='consumed',handoffId:row.id,targetService:row.targetService,purpose:row.purpose};
  }
  const isLinkable=handoffCode=>lookupCode(handoffCode).linkable===true;
  return {isLinkable,create,preview,redeem,withdraw,withdrawByStaff,listLedger,checkRate,maintain,prune,lookupCode,stop,cleanWal};
}
