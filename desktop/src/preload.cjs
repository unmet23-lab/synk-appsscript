'use strict';
const {contextBridge,ipcRenderer,webUtils}=require('electron');
const billingObservers = new Map();
function onBillingChanged(session, callback, onAvailability) {
  if (typeof session !== 'string' || session.length !== 36 || typeof callback !== 'function') {
    throw new TypeError('Expected a billing session and callback');
  }
  const observer = {callback, onAvailability:typeof onAvailability === 'function' ? onAvailability : null};
  let group = billingObservers.get(session);
  if (group) {
    group.observers.add(observer);
    if (group.ready) Promise.resolve().then(() => {
      if (group.ready && group.observers.has(observer)) observer.onAvailability?.(true);
    });
  } else {
    group = {observers:new Set([observer]), ready:false, failed:false};
    billingObservers.set(session, group);
    group.listener = (_event, data) => {
      if (data === session) {
        for (const item of group.observers) item.callback();
      } else if (data?.session === session && data.unavailable === true) {
        group.failed = true;
        group.ready = false;
        for (const item of group.observers) item.onAvailability?.(false);
      }
    };
    ipcRenderer.on('synk:billing-assistant-disk', group.listener);
    ipcRenderer.invoke('synk:billing-assistant-watch', session, true).then(result => {
      if (billingObservers.get(session) !== group || group.failed || result?.ok !== true) return;
      group.ready = true;
      for (const item of group.observers) item.onAvailability?.(true);
    }).catch(() => {});
  }
  return () => {
    if (!group.observers.delete(observer)) return;
    if (!group.observers.size) {
      ipcRenderer.removeListener('synk:billing-assistant-disk', group.listener);
      billingObservers.delete(session);
      ipcRenderer.invoke('synk:billing-assistant-watch', session, false).catch(() => {});
    }
  };
}
// Fixed operations only. Tokens, raw IPC, paths, URLs and commands stay in main.
const SUBSCRIPTION_SERVICES=['claude','gpt','higgsfield','gemini'],SUBSCRIPTION_KEY_SERVICES=['typecast'],SUBSCRIPTION_HELP=['node','claude-plans','chatgpt-plans','claude-install','codex-install','higgsfield-install','gemini-plans','antigravity-install','typecast-api','higgsfield-credits','codex-resets','claude-resets','claude-usage','claude-api-credits','claude-console-billing','claude-benefit-settings','gpt-api-credits','gpt-credit-grants','gpt-benefit-settings','gemini-api-credits','gemini-ai-studio-billing','gemini-studio-usage','gemini-dev-benefits','flow-app','flow-activity','flow-credits','higgsfield-pricing','higgsfield-annual','typecast-api-pricing'];
const unknownSubscription=code=>Promise.resolve({ok:false,code});
// The entry portal names a visit purpose; main opens that purpose's fixed page.
const PORTAL_PURPOSES=['shift'];
// A customer's own invite, taken from a complete link the portal checked: its
// token crosses with the portal's request, as a fresh exact
// {token,requestId,accountGeneration} (company-entry-contract-v1 §7).
// accountGeneration is the UUID from the latest auth status, never the numeric
// sessionGeneration. A lone {token} and every other form are refused here
// without crossing. Main checks the same again; a refusal here has main's
// answer form. The UUIDs are lowercase, of versions 1 to 8 with the RFC
// variant, as main and the company entry check them.
const INVITE_TOKEN=/^[A-Za-z0-9_-]{16,200}$/,INVITE_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const inviteFields=(input,keys)=>{if(!input||typeof input!=='object'||Array.isArray(input))return null;const own=Reflect.ownKeys(input);if(own.length!==keys.length||!keys.every(key=>own.includes(key)))return null;const fields={};for(const key of keys){const field=Object.getOwnPropertyDescriptor(input,key);if(!field||!('value' in field))return null;fields[key]=field.value;}return fields;};
const inviteUuid=value=>typeof value==='string'&&INVITE_UUID.test(value);
const pulseInvite=input=>{
  const fields=inviteFields(input,['token','requestId','accountGeneration']);
  return fields&&typeof fields.token==='string'&&INVITE_TOKEN.test(fields.token)&&inviteUuid(fields.requestId)&&inviteUuid(fields.accountGeneration)?{token:fields.token,requestId:fields.requestId,accountGeneration:fields.accountGeneration}:null;
};
const inviteNamed=(input,key)=>{try{const field=input&&typeof input==='object'?Object.getOwnPropertyDescriptor(input,key):null;return field&&'value' in field&&inviteUuid(field.value)?field.value:null;}catch{return null;}};
// The company entry (company-entry.cjs, company-entry-destinations.cjs). Each
// call crosses as a fresh object with exactly its own keys. An employee's
// complete link is https://workspace.synk.im/#invite=<token> and nothing else;
// a bare code is the token alone, sent without guessing its kind. Main picks
// the window, its storage partition, the URL and the account itself and takes
// none of them from here. A refusal here has main's answer form, and a cancel
// refused here cancels nothing (null). A destination to open is one of the two
// fixed names the member's own lookup confirmed, '/' or '/pulse-app/', with that
// lookup's own two IDs; main opens it with an existing product function only.
const COMPANY_LINK=/^https:\/\/workspace\.synk\.im\/#invite=[A-Za-z0-9_-]{16,200}$/,COMPANY_DESTINATIONS=['/','/pulse-app/'];
const companyLink=input=>{const fields=inviteFields(input,['href','requestId','accountGeneration']);return fields&&typeof fields.href==='string'&&COMPANY_LINK.test(fields.href)&&inviteUuid(fields.requestId)&&inviteUuid(fields.accountGeneration)?{href:fields.href,requestId:fields.requestId,accountGeneration:fields.accountGeneration}:null;};
const companyCode=input=>{const fields=inviteFields(input,['code','requestId','accountGeneration']);return fields&&typeof fields.code==='string'&&INVITE_TOKEN.test(fields.code)&&inviteUuid(fields.requestId)&&inviteUuid(fields.accountGeneration)?{code:fields.code,requestId:fields.requestId,accountGeneration:fields.accountGeneration}:null;};
const companyEntryIds=input=>{const fields=inviteFields(input,['requestId','accountGeneration']);return fields&&inviteUuid(fields.requestId)&&inviteUuid(fields.accountGeneration)?{requestId:fields.requestId,accountGeneration:fields.accountGeneration}:null;};
const companyDestination=input=>{const fields=inviteFields(input,['destination','requestId','accountGeneration']);return fields&&typeof fields.destination==='string'&&COMPANY_DESTINATIONS.includes(fields.destination)&&inviteUuid(fields.requestId)&&inviteUuid(fields.accountGeneration)?{destination:fields.destination,requestId:fields.requestId,accountGeneration:fields.accountGeneration}:null;};
const companyInvalid=input=>Promise.resolve({ok:false,requestId:inviteNamed(input,'requestId'),accountGeneration:inviteNamed(input,'accountGeneration'),code:'INVALID_INPUT',retryable:false});
// 솔리오 「사무실」(구현설계.md 13절): 부서 번호와 세션 번호는 정해진 꼴만, 부서 폴더는 'choose'(본체의 고르기 창)나 {fromSession}(그 세션의 작업 폴더)뿐이다.
// 부서 폴더와 더할 보는 폴더는 경로 글자로 건너가지 않는다. 빼는 보는 폴더만 글자로 건너가고, 본체가 손님이 더한 목록에 있는지 다시 본다.
const OFFICE_ID=/^[A-Za-z0-9_-]{4,32}$/,OFFICE_SESSION=/^[A-Za-z0-9_-]{8,128}$/,OFFICE_VIEWS=['tilted','top'];
const OFFICE_SKINS=['black','walnut'],OFFICE_HATS=['beanie','beret','gat','phones','sprout'],OFFICE_SEAT=/^(?:d:[A-Za-z0-9_-]{4,32}|lobby):(?:0|[1-9]\d?)$/,OFFICE_DESK_SIZES=[1,2,3,4],OFFICE_DESK_FINISHES=['black','walnut'];
const officeId=value=>typeof value==='string'&&OFFICE_ID.test(value);
const officeSession=value=>typeof value==='string'&&OFFICE_SESSION.test(value);
const officeInvalid=()=>Promise.resolve({ok:false,code:'VALUE'});
// 솔리오 「시스템 건강」(rsi-health.cjs): 결정은 제안 번호(16자리 hex나 마침표 없는 4~64자 안전한 열쇠, API 키 꼴은 거절), 정해진 넷 가운데 하나의 결정(빈 글은 지우기), 제어문자와 보이지 않는 글자가 없는 300자 안의 메모만 건너간다.
// 번호 규칙은 본체(rsi-health.cjs validId)와 모델(rsi-health-model.mjs)이 같다. 되돌리기는 커밋 40자리(소문자 hex) 하나만 건너간다. 본체가 계정과 실행 기록을 다시 확인한다
// 화면이 본 결정 때(expectedDecidedAt)는 null(결정 없음)이나 40자 안의 날짜 글만 건너간다. 본체가 잠금 안에서 최신 파일과 견주고 다르면 CHANGED로 답한다
const RSI_DECISION_ID=/^(?:[0-9a-f]{16}|[A-Za-z0-9:_-]{4,64})$/,RSI_SECRET_ID=/(?:^|[^A-Za-z0-9])(?:sk-|gh[pousr]_|AKIA|AIza|xox)/,RSI_STATUSES=['승인','보류','안 함',''],RSI_COMMIT=/^[0-9a-f]{40}$/;
const rsiInvalid=()=>Promise.resolve({ok:false,code:'INVALID'});
const rsiHiddenChar=text=>[...text].some(ch=>{const c=ch.codePointAt(0);return c<32||(c>=127&&c<=159)||(c>=0x200b&&c<=0x200f)||(c>=0x2028&&c<=0x202e)||(c>=0x2066&&c<=0x2069)||c===0xfeff;});
const rsiSeenAt=value=>value===null||(typeof value==='string'&&value.length<=40&&Number.isFinite(Date.parse(value)));
const rsiDecision=input=>{if(!input||typeof input!=='object'||Array.isArray(input))return null;const {id,status,note,expectedDecidedAt}=input;if(typeof id!=='string'||!RSI_DECISION_ID.test(id)||RSI_SECRET_ID.test(id)||['__proto__','constructor','prototype'].includes(id)||!RSI_STATUSES.includes(status))return null;if(expectedDecidedAt!==undefined&&!rsiSeenAt(expectedDecidedAt))return null;const out={id,status};if(note!==undefined&&note!==null){if(typeof note!=='string'||note.length>300||rsiHiddenChar(note))return null;out.note=note;}if(expectedDecidedAt!==undefined)out.expectedDecidedAt=expectedDecidedAt;return out;};
const officeTaskId=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
function officeTaskInput(input){
  if(!input||!officeTaskId(input.id)||!['claude','codex'].includes(input.provider)||typeof input.prompt!=='string'||!input.prompt.trim()||input.prompt.length>8000)return null;
  if(input.departmentId!=null&&!officeId(input.departmentId)||input.previousId!=null&&!officeTaskId(input.previousId))return null;
  if(input.mailSearch!=null&&(typeof input.mailSearch!=='boolean'||input.mailSearch&&input.provider!=='codex'))return null;
  if(input.quoteHandoff!=null&&(typeof input.quoteHandoff!=='boolean'||input.quoteHandoff&&(input.provider!=='codex'||input.mailSearch===false||input.mailRetry)))return null;
  if(input.quoteResumeOf!=null&&(!officeTaskId(input.quoteResumeOf)||input.quoteHandoff!==true||input.mailSearch!==true||input.previousId!=null))return null;
  if(input.mailRetry!=null&&(typeof input.mailRetry!=='boolean'||input.mailRetry&&(!input.mailSearch||!input.previousId)))return null;
  return {id:input.id,provider:input.provider,departmentId:input.departmentId??null,prompt:input.prompt,previousId:input.previousId??null,...(typeof input.mailSearch==='boolean'?{mailSearch:input.mailSearch}:{}),...(input.mailRetry===true?{mailRetry:true}:{}),...(input.quoteHandoff===true?{quoteHandoff:true}:{}),...(input.quoteResumeOf?{quoteResumeOf:input.quoteResumeOf}:{})};
}
// 기능(사업계획서_설계.md 9절): 기능 이름, 부서 번호, 정해 둔 동작과 그 동작의 칸만 건너간다. 경로는 건너가지 않는다(파일은 본체가 고르기 창으로 받는다)
const OFFICE_FEATURE=/^[a-z][a-z0-9-]{1,31}$/;
const OFFICE_FEATURE_ACTIONS=['pick-plan','pick-data','remove-data','criteria','start','choose','draft','save','reveal','handoff','clear','write-save','write-done','rescore','setting','compose','revise','undo','export','reveal-export',
  // 개발부 「오픈소스」(조사관_오픈소스_설계.md 13절). 후보 id는 repo 칸으로만 건너간다
  'about-save','level','scan','hide','unhide','plan','reset','seen'];
const OFFICE_OSS_ID=/^(?:gh:[\w-][\w.-]{0,99}\/[\w-][\w.-]{0,99}|hf:(?:model|space):[\w-][\w.-]{0,99}\/[\w-][\w.-]{0,99})$/;
const officeText=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
function officeCompetitorArgs(action, input={}){
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  const fields={
    'page-add':['url','owner','name','kind','label'],'page-edit':['owner','page','url','kind','label'],
    'page-remove':['owner','page'],'owner-rename':['owner','name'],'owner-remove':['owner'],
    weekly:['on','day','hour'],level:['level'],schedule:['on','intervalDays','hour','day'],read:['requestId'],clear:['confirm'],seen:[],
    'response-draft':['ref','index'],'response-submit':['text','confirm'],
    // 계획서 초안 채우기: 보기는 넘기는 값이 없고, 넣기는 손님의 확인(true)만 건너간다
    'plan-draft':[],'plan-fill':['confirm','draftToken'],
    // 원문 열기: 바뀐 것은 읽기 번호와 차례, 가게 페이지는 가게와 페이지 번호만 건너간다. 주소는 건너가지 않는다(본체가 다시 찾는다)
    open:['ref','index','owner','page']
  };
  if(action==='open'){const k=Object.keys(input).sort().join(',');if(k!=='index,ref'&&k!=='owner,page')return null;}
  const short=v=>officeText(v,80)&&!!v.trim(), id=v=>typeof v==='string'&&/^[a-z0-9_-]{1,64}$/i.test(v);
  const validators={url:v=>officeText(v,2048)&&!!v,owner:id,page:id,name:short,label:short,kind:v=>['auto','product','shipping','posts'].includes(v),
    requestId:officeTaskId,level:v=>[1,2,3].includes(v),intervalDays:v=>Number.isInteger(v)&&v>=1&&v<=30,on:v=>typeof v==='boolean',day:v=>(action==='schedule'&&v===null)||(Number.isInteger(v)&&v>=0&&v<=6),
    hour:v=>Number.isInteger(v)&&v>=0&&v<24,confirm:v=>action==='clear'?officeTaskId(v):v===true,draftToken:v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),
    ref:v=>typeof v==='string'&&/^\d{8}T\d{6}Z-[a-f0-9-]{36}$/.test(v),index:v=>Number.isInteger(v)&&v>=0&&v<100,
    text:v=>officeText(v,2000)&&!!v.trim()};
  // 깊이와 주기는 칸이 빠지면 건너가지 않는다(day만 고르는 칸)
  const need={level:['level'],schedule:['on','intervalDays','hour']};
  if(Object.hasOwn(need,action)&&need[action].some(k=>input[k]===undefined))return null;
  return Object.hasOwn(fields,action)&&Object.entries(input).every(([k,v])=>fields[action].includes(k)&&validators[k](v))?{...input}:null;
}
// 기획부 「시장 수요 조사관」: 나라 1~5개, 조사 · 복구, 빈 [출처] 칸 대조만 건너간다. 회원과 회차는 본체가 붙인다
const OFFICE_MARKET_SLOT={placeholder:v=>v==='[출처]',field:v=>typeof v==='string'&&v.length<=48&&/^[a-z0-9.]+$/.test(v),n:v=>Number.isSafeInteger(v)&&v>=1&&v<=999,
  country:v=>typeof v==='string'&&/^[A-Z]{2}$/.test(v),seriesId:v=>typeof v==='string'&&/^[A-Za-z0-9._:-]{1,80}$/.test(v),kind:v=>typeof v==='string'&&/^[A-Za-z]{1,32}$/.test(v),
  year:v=>(Number.isSafeInteger(v)&&v>=1900&&v<=2100)||(typeof v==='string'&&/^\d{4}$/.test(v)),value:v=>(typeof v==='number'&&Number.isFinite(v))||(typeof v==='string'&&/^-?[\d,]{1,40}(?:\.\d{1,12})?$/.test(v)),
  unit:v=>typeof v==='string'&&/^[A-Za-z%]{1,32}$/.test(v),label:v=>v==='원문'||v==='추정',startYear:v=>Number.isSafeInteger(v)&&v>=1900&&v<=2100,displayDecimals:v=>Number.isSafeInteger(v)&&v>=0&&v<=6};
function officeMarketDemandArgs(action,a){
  if(a==null)a={};
  if(typeof a!=='object'||Array.isArray(a))return null;
  const keys=Object.keys(a);
  if(action==='set-countries')return keys.length===1&&Array.isArray(a.countries)&&a.countries.length<=5&&
    a.countries.every(c=>typeof c==='string'&&/^[\p{L}\p{N} .'-]{2,64}$/u.test(c.trim()))?{countries:a.countries.map(c=>c.trim())}:null;
  if(action==='run')return keys.every(k=>k==='recoverCorrupt')&&(a.recoverCorrupt===undefined||typeof a.recoverCorrupt==='boolean')?(a.recoverCorrupt===undefined?{}:{recoverCorrupt:a.recoverCorrupt}):null;
  if(action==='recover')return keys.length?null:{};
  if(action==='gap-check'){
    const slot=keys.includes('slot')&&keys.every(k=>k==='slot'||k==='planFingerprint')?a.slot:null;
    if(!slot||typeof slot!=='object'||Array.isArray(slot))return null;
    if(a.planFingerprint!==undefined&&(typeof a.planFingerprint!=='string'||!/^[a-f0-9]{16}$/.test(a.planFingerprint)))return null;
    const entries=Object.entries(slot);
    return entries.length&&entries.every(([k,v])=>Object.hasOwn(OFFICE_MARKET_SLOT,k)&&OFFICE_MARKET_SLOT[k](v))?{slot:Object.fromEntries(entries),...(a.planFingerprint!==undefined?{planFingerprint:a.planFingerprint}:{})}:null;
  }
  // 원문 열기: 조사 회차 · 나라 · 지표 번호와 산식의 몇째 원문인지만 건너간다. 주소는 본체가 저장된 조사에서 다시 꺼낸다
  if(action==='open')return keys.every(k=>['revision','country','seriesId','operand'].includes(k))&&Number.isSafeInteger(a.revision)&&a.revision>=1&&
    typeof a.country==='string'&&/^[A-Z]{2}$/.test(a.country)&&typeof a.seriesId==='string'&&/^[a-z0-9_-]{1,48}$/.test(a.seriesId)&&
    (a.operand===undefined||(Number.isSafeInteger(a.operand)&&a.operand>=0&&a.operand<100))
    ?{revision:a.revision,country:a.country,seriesId:a.seriesId,...(a.operand===undefined?{}:{operand:a.operand})}:null;
  return null;
}
// 개발부 「안 쓰는 코드 정리」: 폴더는 부서 폴더나 본체의 고르기 창으로만 정한다(경로를 보내지 않는다). 검증 명령은 정해진 이름만, 지울 후보는 프로젝트 안의 상대 경로만 건너간다
const OFFICE_CLEAN_CHECKS=['npm-test','npm-build','npm-lint','node-test'];
const officeRelative=v=>typeof v==='string'&&v.length>0&&v.length<=1024&&!/^(?:[A-Za-z]:|[\\/])/.test(v)&&!v.split(/[\\/]/).includes('..')&&!/[\u0000-\u001f]/.test(v);
function officeHarnessCleanArgs(action,a){
  if(a==null)a={};
  if(typeof a!=='object'||Array.isArray(a))return null;
  const keys=Object.keys(a);
  if(action==='scan')return keys.every(k=>k==='source')&&(a.source===undefined||['department','choose'].includes(a.source))?(a.source===undefined?{}:{source:a.source}):null;
  if(action==='verify')return keys.length===2&&Array.isArray(a.paths)&&a.paths.length>=1&&a.paths.length<=200&&a.paths.every(officeRelative)&&
    Array.isArray(a.checks)&&a.checks.length>=1&&a.checks.length<=4&&a.checks.every(c=>OFFICE_CLEAN_CHECKS.includes(c))?{paths:[...a.paths],checks:[...a.checks]}:null;
  // 저장은 화면이 검증했다고 아는 파일 목록(paths)과 검증한 폴더 표(rootId)를 반드시 함께 건넨다. 본체가 자기 검증과 대조한다(VERIFY_STALE, R2A-P1-4)
  if(action==='save-patch')return keys.length===2&&Array.isArray(a.paths)&&a.paths.length>=1&&a.paths.length<=200&&a.paths.every(officeRelative)&&
    typeof a.rootId==='string'&&/^[a-f0-9]{16}$/.test(a.rootId)?{paths:[...a.paths],rootId:a.rootId}:null;
  return null;
}
// 기획부 「공모전 조사관」(12-04): 동작마다 정해진 칸만, 글은 길이와 제어 글자를 보고, 공고 출처는 HTTPS 주소 글만 건너간다(본체가 사설 주소 · 비밀 물음 값을 다시 거른다)
const OFFICE_CONTEST_ID=/^[a-f0-9]{16}$/,OFFICE_CONTEST_SOURCE=/^[a-f0-9]{12}$/,OFFICE_CONTEST_READ=/^\d{8}T\d{6}Z-[0-9a-f-]{36}$/;
const officeContestText=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/.test(v);
function officeContestsArgs(action,a){
  if(a==null)a={};
  if(typeof a!=='object'||Array.isArray(a))return null;
  const keys=Object.keys(a),only=list=>keys.every(k=>list.includes(k));
  if(action==='about-save')return keys.length&&only(['work','target','strength'])&&keys.every(k=>officeContestText(a[k],400))?Object.fromEntries(keys.map(k=>[k,a[k]])):null;
  if(action==='level')return keys.length===1&&[1,2,3].includes(a.level)?{level:a.level}:null;
  if(action==='source-add')return only(['url','label'])&&typeof a.url==='string'&&a.url.length<=2048&&/^https:\/\/[^\s/@]+(?:[/?#]\S*)?$/i.test(a.url)&&(a.label===undefined||officeContestText(a.label,80))
    ?{url:a.url,...(a.label===undefined?{}:{label:a.label})}:null;
  if(action==='preset-apply'){
    if(keys.length!==1)return null;
    if(keys[0]==='packId')return typeof a.packId==='string'&&/^[a-z_]{1,32}$/.test(a.packId)?{packId:a.packId}:null;
    return keys[0]==='sourceKeys'&&Array.isArray(a.sourceKeys)&&a.sourceKeys.length>=1&&a.sourceKeys.length<=10&&a.sourceKeys.every(k=>typeof k==='string'&&/^[a-z][a-z0-9-]{1,39}$/.test(k))?{sourceKeys:[...a.sourceKeys]}:null;
  }
  if(action==='source-remove')return keys.length===1&&typeof a.id==='string'&&OFFICE_CONTEST_SOURCE.test(a.id)?{id:a.id}:null;
  if(action==='scan')return only(['provider'])&&(a.provider===undefined||['claude','codex'].includes(a.provider))?(a.provider===undefined?{}:{provider:a.provider}):null;
  if(action==='hide'||action==='unhide')return keys.length===1&&typeof a.contestId==='string'&&OFFICE_CONTEST_ID.test(a.contestId)?{contestId:a.contestId}:null;
  if(action==='seen')return keys.length===1&&typeof a.readId==='string'&&OFFICE_CONTEST_READ.test(a.readId)?{readId:a.readId}:null;
  // 공고 원문 열기(open)도 번호 둘만 건너간다. 주소는 본체가 기록에서 꺼내 출처 목록의 도메인인지 보고 연다(notice-link.cjs)
  if(action==='prepare'||action==='open')return keys.length===2&&typeof a.readId==='string'&&OFFICE_CONTEST_READ.test(a.readId)&&typeof a.contestId==='string'&&OFFICE_CONTEST_ID.test(a.contestId)?{readId:a.readId,contestId:a.contestId}:null;
  return null;
}
// 「자동 답장 비서」(12-04): 동작마다 정해진 칸만, 길이(글자 수)와 제어 글자를 보고 새 객체로 건너간다. 본체가 비밀값까지 다시 본다
const OFFICE_REPLY_TONES=['polite_warm','concise_polite','formal'],OFFICE_REPLY_PLATFORMS=['instagram','youtube','threads','x','blog'];
const officeReplyLine=(v,max,empty=false)=>typeof v==='string'&&v.length<=max*2&&[...v].length<=max&&(empty||!!v.trim())&&officeContestText(v,max*2);
const officeReplyBody=(v,max)=>officeRulesText(v,max)&&!!v.trim();
const OFFICE_SEND_PROVIDERS=['gmail','outlook'];
// 받는 사람 · 보내는 주소 하나. 본체(office-auto-reply-mail-send.cjs addressOK) · 화면(office-auto-reply-model.mjs replyAddressOK)과 같은 규칙이다
const OFFICE_SEND_LOCAL=/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const OFFICE_SEND_DOMAIN=/^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const officeSendAddress=v=>{
  if(typeof v!=='string'||!v||v.length>254||/[\x00-\x20\x7f-\x9f\u2028\u2029]/.test(v))return false;
  const at=v.lastIndexOf('@');if(at<1||at!==v.indexOf('@'))return false;
  const local=v.slice(0,at),domain=v.slice(at+1);
  return local.length<=64&&OFFICE_SEND_LOCAL.test(local)&&OFFICE_SEND_DOMAIN.test(domain)&&!/^\d+$/.test(domain.split('.').at(-1));
};
function officeAutoReplyArgs(action,a){
  if(!a||typeof a!=='object'||Array.isArray(a))return null;
  const keys=Object.keys(a),shape=(need,opt=[])=>need.every(k=>a[k]!==undefined)&&keys.every(k=>need.includes(k)||opt.includes(k));
  const pick=()=>Object.fromEntries(keys.filter(k=>a[k]!==undefined).map(k=>[k,Array.isArray(a[k])?[...a[k]]:a[k]]));
  const settings=()=>typeof a.on==='boolean'&&Number.isInteger(a.intervalMinutes)&&a.intervalMinutes>=15&&a.intervalMinutes<=1440&&OFFICE_REPLY_TONES.includes(a.tone)&&
    Array.isArray(a.rules)&&a.rules.length<=10&&a.rules.every(r=>officeReplyLine(r,160));
  const channel=()=>a.channel==='mail'||a.channel==='sns';
  let ok=false;
  if(action==='mail-settings')ok=shape(['on','intervalMinutes','tone','signature','rules'])&&settings()&&officeReplyLine(a.signature,120,true);
  else if(action==='sns-settings')ok=shape(['on','intervalMinutes','tone','rules'])&&settings();
  else if(action==='sns-page-add')ok=shape(['platform','label','handle'])&&OFFICE_REPLY_PLATFORMS.includes(a.platform)&&officeReplyLine(a.label,60)&&officeReplyLine(a.handle,100);
  else if(action==='sns-page-toggle')ok=shape(['pageId'],['active'])&&officeTaskId(a.pageId)&&(a.active===undefined||typeof a.active==='boolean');
  else if(action==='sns-page-remove')ok=shape(['pageId'])&&officeTaskId(a.pageId);
  else if(action==='draft-create')ok=shape(['channel','sender','incomingText'],['pageId','subject'])&&channel()&&officeReplyLine(a.sender,120)&&officeReplyBody(a.incomingText,3000)&&
    (a.pageId===undefined||a.channel==='sns'&&officeTaskId(a.pageId))&&(a.subject===undefined||officeReplyLine(a.subject,200,true));
  else if(action==='draft-edit')ok=shape(['draftId','replyText'])&&officeTaskId(a.draftId)&&officeReplyBody(a.replyText,2000);
  else if(action==='draft-status')ok=shape(['draftId','status'])&&officeTaskId(a.draftId)&&['pending','failed','approved','sent','dismissed'].includes(a.status);
  else if(action==='draft-remove'||action==='draft-mailto')ok=shape(['draftId'])&&officeTaskId(a.draftId);
  else if(action==='mail-brief')ok=shape([],['query'])&&(!keys.includes('query')||typeof a.query==='string'&&a.query.length<=120);
  else if(['mail-brief-note','mail-brief-verified','mail-brief-measure','mail-brief-event',
           'mail-brief-cancel-event','mail-brief-event-check'].includes(action)){
    const hex=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
    const minutes=v=>Number.isInteger(v)&&v>=1&&v<=1440;
    if(!hex(a.session))return null;
    if(action==='mail-brief-measure'){
      ok=shape(['session','manual','assisted'])&&
        ((a.manual===null&&a.assisted===null)||(minutes(a.manual)&&minutes(a.assisted)));
    }else if(officeTaskId(a.id)){
      if(action==='mail-brief-note')ok=shape(['session','id','kind','token','version','text'])&&
        ['suggestion','personal','handoff:quote','handoff:order','longwait'].includes(a.kind)&&
        hex(a.token)&&Number.isSafeInteger(a.version)&&a.version>=0&&a.version<Number.MAX_SAFE_INTEGER&&
        (a.text===null||typeof a.text==='string'&&a.text.length<=4000&&!a.text.includes('\0'));
      else if(action==='mail-brief-verified')ok=shape(['session','id','method'])&&['site','app','phone','elsewhere'].includes(a.method);
      else if(action==='mail-brief-event')ok=shape(['session','id','day','time'])&&
        typeof a.day==='string'&&/^20\d\d-\d\d-\d\d$/.test(a.day)&&
        typeof a.time==='string'&&(!a.time||/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(a.time));
      else ok=shape(['session','id']);
    }
  }
  else if(action==='mail-brief-delegate')ok=shape(['id','target'])&&officeTaskId(a.id)&&['quote','order'].includes(a.target);
  else if(action==='mail-brief-coach')ok=shape(['on'])&&typeof a.on==='boolean';
  else if(action==='mail-brief-plan')ok=shape(['id','field','date'])&&officeTaskId(a.id)&&
    ['due','wake'].includes(a.field)&&typeof a.date==='string'&&(!a.date||/^20\d\d-\d\d-\d\d$/.test(a.date));
  else if(action==='mail-brief-skip')ok=shape(['id','token'])&&officeTaskId(a.id)&&officeTaskId(a.token);
  else if(action==='mail-brief-classify')ok=shape(['id','value'])&&officeTaskId(a.id)&&['auto','reply','direct','note'].includes(a.value);
  else if(action==='mail-brief-priority')ok=shape(['id','level'])&&officeTaskId(a.id)&&['normal','high','low'].includes(a.level);
  else if(action==='mail-brief-schedule')ok=shape(['on'])&&typeof a.on==='boolean';
  else if(['mail-brief-open','mail-brief-draft','mail-brief-done','mail-brief-reopen'].includes(action))ok=shape(['id'])&&officeTaskId(a.id);
  else if(action==='mail-brief-clear')ok=shape([]);
  else if(action==='check-now')ok=shape(['channel'])&&channel();
  // 공식 메일 발송(12-04 후속 1번): 연결과 해제는 채널과 제공자만, 보내기는 초안 번호 · 받는 사람 한 명 · 제목 · 확인(true)만 건너간다. 본체가 다섯 가지 안전 확인을 다시 한다
  else if(action==='channel-connect'||action==='channel-disconnect')ok=shape(['channelId','provider'])&&(a.channelId==='mail'||a.channelId==='sns')&&OFFICE_SEND_PROVIDERS.includes(a.provider);
  // 보내기는 확인 창에 고정한 제공자 · 보내는 주소 · 승인 판본(approvalHash)이 모두 있어야 건너간다
  else if(action==='draft-send')ok=shape(['draftId','to','subject','provider','fromAddress','approvalHash','confirm'])&&officeTaskId(a.draftId)&&a.confirm===true&&officeSendAddress(a.to)&&officeReplyLine(a.subject,200)&&
    OFFICE_SEND_PROVIDERS.includes(a.provider)&&officeSendAddress(a.fromAddress)&&typeof a.approvalHash==='string'&&/^[0-9a-f]{64}$/.test(a.approvalHash);
  // 보냈는지 모르는 답장의 정리: 보낸편지함에서 확인함(mark-sent) 또는 보내지 않음(reopen-approved)
  else if(action==='draft-resolve-uncertain')ok=shape(['draftId','resolution'])&&officeTaskId(a.draftId)&&['mark-sent','reopen-approved'].includes(a.resolution);
  return ok?pick():null;
}
// 「브랜딩 시안」(유료 5) · 「홈페이지 제작」(유료 4)(12-04): 동작마다 정해진 칸만 새 객체로 건너간다. 저장할 경로와 HTML은 건너가지 않는다
const OFFICE_BRAND_COLORS=['primary','secondary','accent','surface','ink'];
const officeMakerPlain=a=>!!a&&typeof a==='object'&&!Array.isArray(a);
const officeMakerProvider=v=>v===undefined||['claude','codex'].includes(v);
function officeBrandingArgs(action,a){
  if(a==null)a={};
  if(!officeMakerPlain(a))return null;
  const keys=Object.keys(a),only=list=>keys.every(k=>list.includes(k)&&a[k]!==undefined),copy=()=>Object.fromEntries(keys.map(k=>[k,officeMakerPlain(a[k])?{...a[k]}:a[k]]));
  let ok=false;
  if(action==='about-save')ok=keys.length>0&&only(['brandName','work','target','audienceMood','avoidColors'])&&keys.every(k=>officeReplyLine(a[k],k==='brandName'?60:400,true));
  else if(action==='generate')ok=only(['provider'])&&officeMakerProvider(a.provider);
  else if(action==='select')ok=keys.length===2&&only(['readId','optionId'])&&typeof a.readId==='string'&&OFFICE_CONTEST_READ.test(a.readId)&&typeof a.optionId==='string'&&/^[a-f0-9]{12}$/.test(a.optionId);
  else if(action==='customize')ok=keys.length>0&&only(['brandName','tagline','palette','voice'])&&(a.brandName===undefined||officeReplyLine(a.brandName,60,true))&&(a.tagline===undefined||officeReplyLine(a.tagline,100))&&(a.voice===undefined||officeReplyLine(a.voice,200))&&
    (a.palette===undefined||officeMakerPlain(a.palette)&&Object.keys(a.palette).length>0&&Object.entries(a.palette).every(([k,v])=>OFFICE_BRAND_COLORS.includes(k)&&typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)));
  else if(action==='export-css')ok=!keys.length;
  else if(action==='save-file')ok=only(['format'])&&(a.format===undefined||['css','md'].includes(a.format));
  else if(action==='handoff-prepare')ok=only(['to'])&&(a.to===undefined||['marketing','development'].includes(a.to));
  return ok?copy():null;
}
// 홈페이지 제작의 참고 번호: 공동 템플릿(tpl_*) 또는 직접 넣은 주소(12자리), 겹침 없이 8개까지(롤백 직후 templateIds 4 + selected 4를 모두 보이려고)
const OFFICE_HOME_TEMPLATE=/^tpl_[a-z0-9][a-z0-9_-]{3,47}$/;
// 희소 배열의 빈 칸(Array(1) · [a, ,])은 every가 건너뛰므로 칸마다 있는지부터 본다
const officeHomeRefs=v=>{
  if(!Array.isArray(v)||v.length>8)return false;
  const seen=new Set();
  for(let i=0;i<v.length;i++){
    if(!Object.hasOwn(v,i))return false;
    const k=v[i];
    if(typeof k!=='string'||!(OFFICE_HOME_TEMPLATE.test(k)||/^[a-f0-9]{12}$/.test(k))||seen.has(k))return false;
    seen.add(k);
  }
  return true;
};
function officeHomepageArgs(action,a){
  if(a==null)a={};
  if(!officeMakerPlain(a))return null;
  const keys=Object.keys(a),only=list=>keys.every(k=>list.includes(k)&&a[k]!==undefined),copy=()=>Object.fromEntries(keys.map(k=>[k,Array.isArray(a[k])?[...a[k]]:a[k]]));
  const record=v=>typeof v==='string'&&OFFICE_CONTEST_READ.test(v),expected=()=>a.expectedReferenceIds===undefined||officeHomeRefs(a.expectedReferenceIds);
  let ok=false;
  if(action==='about-save')ok=keys.some(k=>k!=='expectedReferenceIds')&&only(['siteType','goal','pagesNote','expectedReferenceIds'])&&expected()&&(a.siteType===undefined||['brand','product','service','portfolio'].includes(a.siteType))&&(a.goal===undefined||officeReplyLine(a.goal,400,true))&&(a.pagesNote===undefined||officeReplyLine(a.pagesNote,600,true));
  else if(action==='preset-apply')ok=keys.length===1&&['dark_tech','editorial_saas','modern_studio'].includes(a.packId);
  else if(action==='references-select')ok=keys.length===1&&officeHomeRefs(a.referenceIds);
  else if(action==='recommended-apply')ok=keys.length===1&&['all','brand','product','service','portfolio'].includes(a.siteType);
  else if(action==='catalog-refresh')ok=!keys.length;
  else if(action==='source-add')ok=only(['url','label','expectedReferenceIds'])&&expected()&&typeof a.url==='string'&&a.url.length<=2048&&/^https:\/\/[^\s/@]+(?:[/?#]\S*)?$/i.test(a.url)&&(a.label===undefined||officeReplyLine(a.label,80,true));
  else if(action==='source-remove'||action==='source-open')ok=keys.length===1&&typeof a.id==='string'&&OFFICE_CONTEST_SOURCE.test(a.id);
  else if(action==='generate')ok=only(['provider','proceedWithoutReferences','expectedReferenceIds'])&&expected()&&officeMakerProvider(a.provider)&&(a.proceedWithoutReferences===undefined||typeof a.proceedWithoutReferences==='boolean');
  else if(action==='select')ok=keys.length===2&&record(a.runId)&&['A','B'].includes(a.draftId);
  else if(action==='revise')ok=only(['instruction','provider'])&&officeReplyBody(a.instruction,1000)&&officeMakerProvider(a.provider);
  else if(action==='revert')ok=keys.length===1&&record(a.revisionId);
  else if(action==='export-html'||action==='handoff-prepare')ok=!keys.length;
  return ok?copy():null;
}
// 개발부 「오픈소스」: 원문 열기는 결과 번호(id)와 카드 번호(repo) 둘만 건너간다. 주소는 건너가지 않는다. 다른 동작은 기본 칸 검사(officeFeatureArgs)를 그대로 쓴다
function officeOssArgs(action,a){
  if(action!=='open')return officeFeatureArgs(action,a);
  if(!a||typeof a!=='object'||Array.isArray(a)||Object.keys(a).length!==2)return null;
  return typeof a.id==='string'&&OFFICE_CONTEST_READ.test(a.id)&&typeof a.repo==='string'&&a.repo.length<=220&&OFFICE_OSS_ID.test(a.repo)?{id:a.id,repo:a.repo}:null;
}
const OFFICE_FEATURE_ARGS={branding:officeBrandingArgs,homepage:officeHomepageArgs,'auto-reply':officeAutoReplyArgs,competitors:officeCompetitorArgs,'market-demand':officeMarketDemandArgs,'harness-clean':officeHarnessCleanArgs,contests:officeContestsArgs,oss:officeOssArgs};
// 솔리오 기본 6(보고 스타일 · 실행 권한 · 처음 안내), 유료 9(워크플로우 지도), 유료 3(직원 규칙 · MD): 정해진 값과 꼴만 새 객체로 건너간다. 계정 번호는 건너가지 않는다
const SOLIO_REPORT_STYLES=['detailed','brief','ultrabrief'],SOLIO_PERMISSION_MODES=['readonly','confirm','auto_scoped'];
const SOLIO_FEATURE_TUTORIALS=['office','competitors','market-demand','harness-clean','contests','pc-audit','workflows','export','employee-rules','auto-reply','branding','homepage'];
// 솔리오 커스텀 메뉴(12-07 · 12-08 디자인실 6방 · SYNK Calm · 솔리오 치프 추가): 손님이 고른 방과 도구의 차례. 정해진 이름만, 겹침을 덜어 새 배열로 건너간다. 목록은 화면 카탈로그(renderer/solio-custom-menu.mjs) 하나에서 만든다
// <커스텀 키: 생성됨, 직접 고치지 않음. 고칠 때는 node desktop/tools/preload-build.cjs>
const SOLIO_CUSTOM_MENU_KEYS=['oneclick','pc','backup','subs','workflows','office-oneclick','todo','office','bizplan','health','visits','rsi','chief','shortform','design-studio','design-canon','design-brand','design-refs','design-pack','design-mcp','contests','competitors','market-demand','idea','branding','homepage','auto-reply','harness-clean','oss','motif','export','books','community','calm','settings','account'];
// </커스텀 키>
const SOLIO_WORKFLOW_NODES=['writer','reviewPrimary','reviewFinal','collectDesign','collectOss','collectContests'];
const SOLIO_WORKFLOW_MODELS=['claude-opus-5-6','claude-fable-5-2','claude-haiku-5-5','gpt-6.3-astra-xhigh','gpt-6.3-astra','gpt-6-luna','gemini-4-neon','gemini-4-carbon-high'];
const SOLIO_WORKFLOW_PRESETS=['solio_recommended','speed_saving','gpt_lead','claude_lead'];
const solioInvalid=()=>Promise.resolve({ok:false,code:'VALUE'});
const solioPlain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
// 손님 메일의 답장(12-24): 판(revision)이 아니라 화면이 본 답장의 번호(mark)나 누른 것의 번호(token)로 가리킨다. 동작마다 제 칸만 새 객체로 건너간다(solio-reply-desk.cjs)
const REPLY_MARK=/^[0-9a-f]{24}$/,REPLY_TOKEN=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
function solioReplyInput({op,mark,token,text,first,quote,price,late}){
  if(op==='unsend')return typeof token==='string'&&REPLY_TOKEN.test(token)?{action:'reply',op,token}:null;
  if(!['send','draft','fill','open','sent','unsent'].includes(op)||typeof mark!=='string'||!REPLY_MARK.test(mark))return null;
  const value={action:'reply',op,mark};
  if(op==='draft'||op==='send'&&text!==undefined){if(typeof text!=='string'||text.length>12000)return null;value.text=text;}
  if(op==='draft'&&late===true)value.late=true;
  // 견적 쓰기를 되돌리면 그 앞의 값(없었으면 0)이 함께 온다
  if(op==='draft'&&price!==undefined){if(!Number.isSafeInteger(price)||price<0||price>1e8)return null;value.price=price;}
  if(op==='send'&&first===true)value.first=true;
  if(op==='send'&&typeof quote==='boolean')value.quote=quote;
  if(op==='fill'||op==='send'&&price!==undefined){if(!Number.isSafeInteger(price)||price<1||price>1e8)return null;value.price=price;}
  return value;
}
// 솔리오 점검실 · 사무실 원클릭(12-07): 점검 범위와 최신화 대상은 정해진 이름만, 사이트 주소는 http(s) 글만 새 객체로 건너간다. 로컬 경로는 본체에 닿지 않는다
const ONECLICK_SCOPES=['ai-runtime','pc-hygiene','all'],ONECLICK_TARGETS=['sns','visits'];
// 솔리오가 스스로 하는 일(12-17): 동작마다 정해진 칸만 새 객체로 건너간다. 공고 주소는 화면에 없고 번호만 오간다
// key는 화면이 읽은 판의 열쇠다. 본체가 지금 로그인의 열쇠와 맞을 때만 적는다
function solioBotsInput(input){
  if(!solioPlain(input))return null;
  const {type,key}=input,word=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\u0000-\u001f\u007f-\u009f]/.test(v);
  if(typeof key!=='string'||!/^[\w-]{8,64}$/.test(key))return null;
  if(type==='off')return {type,key};
  if(type==='level')return [1,2,3].includes(input.level)?{type,level:input.level,key}:null;
  if(type==='on'||type==='place'){
    if(!word(input.sido,10)||!word(input.sigungu,20))return null;
    if(type==='place')return {type,sido:input.sido,sigungu:input.sigungu,key};
    return Number.isSafeInteger(input.consent)?{type,sido:input.sido,sigungu:input.sigungu,consent:input.consent,key}:null;
  }
  return ['skip','unskip','source'].includes(type)&&typeof input.no==='string'&&/^[\w-]{1,60}$/.test(input.no)?{type,no:input.no,key}:null;
}
// 휴대폰 통화 읽기(12-19): 켜기와 끄기만, 화면이 읽은 판의 열쇠와 함께 새 객체로 건너간다
function solioCallsInput(input){
  if(!solioPlain(input)||typeof input.key!=='string'||!/^[0-9a-f]{16}$/.test(input.key))return null;
  if(input.type==='off')return {type:'off',key:input.key};
  return input.type==='on'&&Number.isSafeInteger(input.consent)?{type:'on',consent:input.consent,key:input.key}:null;
}
// 가게 장부와 부가세(12-19): 동작마다 정해진 칸만 새 객체로 건너간다. 파일 경로는 화면에 닿지 않고, 놓은 파일의 경로는 이 다리에서만 얻는다
const SOLIO_TAX_ACTS={files:[],told:['stamp'],trade:['on'],born:['month'],map:['id','kind','at'],forget:['id'],sure:['id','ok'],pick:['group','ans','mark','key','id'],rule:['on'],asked:[],seen:['key','due'],skip:['what'],own:['id','own'],cat:['id','cat'],apart:['id','on'],watch:['on'],kind:['kind','all'],rate:['rate'],mail:['to','name'],
  payNew:['name','work','pay','keep'],paySet:['id','pay'],paySent:['id','pay','date'],payDrop:['id'],add:['io','date','name','g'],dropMine:['id'],dropFile:['id'],vatMail:['key','to','mark','text'],talk:['text'],hometax:[],wetax:[],filed:['key'],export:['year'],undo:['token']};
// 장부에 붙은 갈래의 동작(「갈래.동작」, solio-tax-part.cjs): 글, 정수, 참거짓과 그것들의 목록과 표만 새 객체로 옮긴다. 무엇을 받을지는 본체의 표가 본다. 파일의 자리는 drop에서만 건너간다
function solioTaxValue(v,deep=0){
  if(typeof v==='boolean'||Number.isSafeInteger(v)||typeof v==='string'&&v.length<=12000)return v;
  if(deep>=3)return undefined;
  if(Array.isArray(v)){if(v.length>400)return undefined;const out=v.map(x=>solioTaxValue(x,deep+1));return out.includes(undefined)?undefined:out;}
  if(!solioPlain(v)||Object.prototype.toString.call(v)!=='[object Object]')return undefined;
  const all=Object.entries(v).filter(([,x])=>x!==undefined),out={};
  if(all.length>60)return undefined;
  for(const [k,x] of all){const y=/^[a-zA-Z]{1,20}$/.test(k)&&k!=='constructor'?solioTaxValue(x,deep+1):undefined;if(y===undefined)return undefined;out[k]=y;}
  return out;
}
function solioTaxInput(input){
  if(solioPlain(input)&&typeof input.do==='string'&&/^[a-z]{2,12}\.[a-zA-Z]{1,30}$/.test(input.do)){const {do:what,...rest}=input,out=Object.hasOwn(rest,'paths')||Object.hasOwn(rest,'do')?undefined:solioTaxValue(rest);return out===undefined?null:{do:what,...out};}
  if(!solioPlain(input)||typeof input.do!=='string'||!Object.hasOwn(SOLIO_TAX_ACTS,input.do)||Object.keys(input).some(k=>k!=='do'&&!SOLIO_TAX_ACTS[input.do].includes(k)))return null;
  const out={do:input.do};
  for(const k of SOLIO_TAX_ACTS[input.do]){
    const v=input[k];
    if(v===undefined)continue;
    if(k==='at'){
      if(!solioPlain(v)||Object.keys(v).length>8||!Object.entries(v).every(([name,n])=>/^[a-z]{1,12}$/.test(name)&&Number.isSafeInteger(n)&&n>=0&&n<400))return null;
      out.at={...v};
    }else if(k==='keep'&&v==='care')out.keep=v; // 의료보건 일의 보수
    else if(['on','own','all','ok','keep'].includes(k)?typeof v==='boolean':typeof v==='string'&&v.length<=12000||typeof v==='number'&&Number.isSafeInteger(v))out[k]=v;
    else return null;
  }
  return out;
}
// 솔리오 요금제와 크레딧(2단계 설계 10장): 동작마다 정해진 칸만 새 객체로 건너간다. 금액과 약관 판은 서버가 보여 준 값을 그대로 돌려보내는 것이고,
// 본체(solio-plan.cjs)와 회사 서버가 다시 맞춰 본다. 카드 번호는 이 길로 오가지 않는다
const SOLIO_PLAN_FIELDS={stop:['pay','was'],keep:['pay','do','was'],forget:['card'],buy:['pack','won','terms','card'],up:['won','terms','pay','was'],down:['won','terms','pay','was'],quit:['pay','back'],refund:['pay','won']};
const SOLIO_PLAN_TICKET={card:[],join:['plan','won','terms'],credits:['pack','won','terms']};
// 결제 번호는 달마다 내는 기간의 번호이고, 돌려받기만 한 번 낸 결제의 번호다(본체 solio-plan.cjs의 PERIOD, CHARGE와 같은 꼴)
const SOLIO_PLAN_PERIOD=/^so-[a-f0-9]{32}-\d{1,6}-\d{1,6}$/,SOLIO_PLAN_CHARGE=/^sc-[a-f0-9]{32}-1$/;
const SOLIO_PLAN_OK={pay:(v,op)=>typeof v==='string'&&(op==='refund'?SOLIO_PLAN_CHARGE:SOLIO_PLAN_PERIOD).test(v),was:v=>typeof v==='string'&&/^[a-f0-9]{16}$/.test(v),card:v=>typeof v==='string'&&/^[a-f0-9]{16}$/.test(v),
  do:v=>v==='stop'||v==='up'||v==='down',plan:v=>v==='basic'||v==='ultra',terms:v=>typeof v==='string'&&/^[\w.-]{1,80}$/.test(v),
  won:v=>Number.isSafeInteger(v)&&v>=0,back:v=>Number.isSafeInteger(v)&&v>=0,pack:v=>Number.isSafeInteger(v)&&v>0};
function solioPlanInput(input){
  if(!solioPlain(input)||input.version!==1||typeof input.op!=='string'||typeof input.key!=='string'||!/^[\w-]{8,64}$/.test(input.key))return null;
  const op=input.op,ticket=op==='ticket'&&typeof input.for==='string'&&Object.hasOwn(SOLIO_PLAN_TICKET,input.for);
  const fields=ticket?SOLIO_PLAN_TICKET[input.for]:op!=='ticket'&&Object.hasOwn(SOLIO_PLAN_FIELDS,op)?SOLIO_PLAN_FIELDS[op]:null;
  if(!fields||fields.some(k=>!SOLIO_PLAN_OK[k](input[k],op)))return null;
  const out={version:1,op};
  if(ticket)out.for=input.for;
  for(const k of fields)out[k]=input[k];
  out.key=input.key;
  return out;
}
// 솔리오 맡기기(3단계 설계 10장): 동작마다 정해진 칸만 새 객체로 건너간다. 요청서는 여덟 칸의 글만, 맡기기의 잡을 수와 받을 날은 서버가 보여 준 값을
// 그대로 돌려보내는 것이고 본체(solio-hand.cjs)와 회사 서버가 다시 맞춰 본다. 요청 번호는 본체가 붙인다
const SOLIO_HAND_FIELDS={ask:['kind','brief'],withdraw:['id','rev'],refuse:['id','rev'],confirm:['id','rev'],reclaim:['id','rev'],take:['id','rev','n','due'],trouble:['id','rev','why']};
const SOLIO_HAND_BRIEF=['name','line','field','goods','guests','where','mood','avoid'];
const SOLIO_HAND_ID=/^[0-9a-f]{32}$/;
const SOLIO_HAND_OK={kind:v=>v==='s15'||v==='photo',id:v=>typeof v==='string'&&SOLIO_HAND_ID.test(v),rev:v=>Number.isSafeInteger(v)&&v>=0,
  n:v=>Number.isSafeInteger(v)&&v>=1&&v<=30000,due:v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v),why:v=>v==='diff'||v==='open'||v==='fix',
  brief:v=>solioPlain(v)&&SOLIO_HAND_BRIEF.every(k=>typeof v[k]==='string'&&v[k].length<=300)};
function solioHandInput(input){
  if(!solioPlain(input)||typeof input.op!=='string'||!Object.hasOwn(SOLIO_HAND_FIELDS,input.op)||typeof input.key!=='string'||!/^[\w-]{8,64}$/.test(input.key))return null;
  const fields=SOLIO_HAND_FIELDS[input.op];
  if(fields.some(k=>!SOLIO_HAND_OK[k](input[k])))return null;
  const out={op:input.op};
  for(const k of fields)out[k]=k==='brief'?Object.fromEntries(SOLIO_HAND_BRIEF.map(b=>[b,input.brief[b]])):input[k];
  out.key=input.key;
  return out;
}
// 결과물 열기는 주문 번호만 건너간다. 주소는 본체가 들고 있는 상태에서 꺼낸다
function solioHandOpen(input){
  if(!solioPlain(input)||typeof input.key!=='string'||!/^[\w-]{8,64}$/.test(input.key)||typeof input.id!=='string'||!SOLIO_HAND_ID.test(input.id))return null;
  return {key:input.key,id:input.id};
}
const SOLIO_ROOM_SETS=['oak','walnut','bakery']; // src/solio-room-sets.cjs의 이름과 같다(tests/solio-room-sets.test.mjs가 대 본다)
function solioPrefsPatch(input){
  if(!solioPlain(input))return null;
  const keys=Object.keys(input);
  if(!keys.length||keys.some(k=>!['reportStyle','permissionMode','customMenu','room','wear'].includes(k)))return null;
  if(['room','wear'].some(k=>input[k]!==undefined&&!SOLIO_ROOM_SETS.includes(input[k])))return null;
  if(input.reportStyle!==undefined&&!SOLIO_REPORT_STYLES.includes(input.reportStyle))return null;
  if(input.permissionMode!==undefined&&!SOLIO_PERMISSION_MODES.includes(input.permissionMode))return null;
  let customMenu;
  if(input.customMenu!==undefined){
    const list=input.customMenu;
    if(!Array.isArray(list)||list.length>SOLIO_CUSTOM_MENU_KEYS.length)return null;
    const seen=new Set();
    for(let i=0;i<list.length;i++){const v=list[i];if(typeof v!=='string'||!SOLIO_CUSTOM_MENU_KEYS.includes(v))return null;seen.add(v);}
    customMenu=[...seen];
  }
  return {...(input.reportStyle!==undefined?{reportStyle:input.reportStyle}:{}),...(input.permissionMode!==undefined?{permissionMode:input.permissionMode}:{}),...(customMenu?{customMenu}:{}),...(input.room!==undefined?{room:input.room}:{}),...(input.wear!==undefined?{wear:input.wear}:{})};
}
function solioPrefsTutorial(input){
  return solioPlain(input)&&Object.keys(input).length===2&&SOLIO_REPORT_STYLES.includes(input.reportStyle)&&SOLIO_PERMISSION_MODES.includes(input.permissionMode)
    ?{reportStyle:input.reportStyle,permissionMode:input.permissionMode}:null;
}
// 글자 수는 본체와 같이 유니코드 글자(코드 포인트)로 센다. 이모지 하나가 두 글자로 세어지지 않는다
const officeRulesText=(v,max)=>typeof v==='string'&&v.length<=max*2&&[...v].length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/.test(v);
function officeRulesDept(input){
  if(!solioPlain(input)||!officeId(input.departmentId))return null;
  const keys=Object.keys(input);
  if(keys.some(k=>!['departmentId','role','prohibitions','expectedRulesSha256'].includes(k))||(input.role===undefined&&input.prohibitions===undefined))return null;
  if(input.expectedRulesSha256!==undefined&&!(typeof input.expectedRulesSha256==='string'&&/^[a-f0-9]{64}$/.test(input.expectedRulesSha256)))return null;
  // 저장소와 같은 글자 수로 세도록 먼저 NFC로 모은다(풀어 쓴 한글은 한 글자가 두세 개로 나뉜다)
  const nfc=(v,max)=>typeof v==='string'&&v.length<=max*8?v.normalize('NFC'):null;
  const role=typeof input.role==='string'?nfc(input.role,1000):input.role;
  if(role!==undefined&&(input.role!==null&&!officeRulesText(role,1000)))return null;
  let prohibitions;
  if(input.prohibitions!==undefined){
    if(!Array.isArray(input.prohibitions)||input.prohibitions.length>20)return null;
    prohibitions=[...input.prohibitions].map(v=>nfc(v,200));
    if(!prohibitions.every(v=>v!==null&&[...v].length<=200&&officeContestText(v,400)))return null;
  }
  return {departmentId:input.departmentId,...(role!==undefined?{role}:{}),...(prohibitions?{prohibitions}:{}),...(input.expectedRulesSha256!==undefined?{expectedRulesSha256:input.expectedRulesSha256}:{})};
}
function officeRulesMd(input){
  if(!solioPlain(input)||Object.keys(input).some(k=>!['departmentId','fileName','content','expectedSha256','expectedFolderToken'].includes(k))||!officeId(input.departmentId)||!['CLAUDE.md','AGENTS.md'].includes(input.fileName))return null;
  if(typeof input.content!=='string'||input.content.length>65536||input.content.includes('\u0000'))return null;
  if(!(input.expectedSha256===null||(typeof input.expectedSha256==='string'&&/^[a-f0-9]{64}$/.test(input.expectedSha256))))return null;
  // 화면이 글을 읽은 폴더의 지문(반드시 있어야 한다). 그사이 부서 폴더가 바뀌었으면 본체가 저장하지 않는다
  if(!(typeof input.expectedFolderToken==='string'&&/^[a-f0-9]{64}$/.test(input.expectedFolderToken)))return null;
  return {departmentId:input.departmentId,fileName:input.fileName,content:input.content,expectedSha256:input.expectedSha256,expectedFolderToken:input.expectedFolderToken};
}
// 책상 정리(문맥 이어받기): 세션 번호 · 도구 · 요약 · 남은 일 · 바뀐 파일(프로젝트 안 상대 경로)만 건너간다
function officeHandoffInput(input){
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  const {sessionId,provider,summary,nextSteps=[],changedFiles=[],firstCheckCommand}=input;
  const ok=officeSession(sessionId)&&['claude','codex'].includes(provider)&&officeText(summary,2000)&&!!summary.trim()&&
    Array.isArray(nextSteps)&&nextSteps.length<=20&&nextSteps.every(v=>officeText(v,400)&&!!v.trim())&&
    Array.isArray(changedFiles)&&changedFiles.length<=50&&changedFiles.every(v=>officeRelative(v)&&v.length<=260)&&
    (firstCheckCommand===undefined||(officeText(firstCheckCommand,200)&&!!firstCheckCommand.trim()));
  return ok?{sessionId,provider,summary,nextSteps:[...nextSteps],changedFiles:[...changedFiles],...(firstCheckCommand===undefined?{}:{firstCheckCommand})}:null;
}
// 작업 지침 내보내기: 도구 이름과 칸 이름만 건너간다. 폴더는 본체의 고르기 창으로만 받는다
const EXPORT_TARGETS=['claude','codex','cursor','windsurf'],EXPORT_SECTIONS=['businessPlan','departments','prohibitions','activeTasks','recentDecisions','folders'];
const exportOptions=input=>{if(!input||typeof input!=='object'||Array.isArray(input))return null;const {targets,sections}=input;
  return Array.isArray(targets)&&targets.length>=1&&targets.length<=4&&targets.every(t=>EXPORT_TARGETS.includes(t))&&new Set(targets).size===targets.length&&
    (sections===undefined||(Array.isArray(sections)&&sections.length>=1&&sections.length<=6&&sections.every(k=>EXPORT_SECTIONS.includes(k))&&new Set(sections).size===sections.length))
    ?{targets:[...targets],...(sections===undefined?{}:{sections:[...sections]})}:null;};
// PC 점검: 범위 이름과 정해진 설정 화면 이름만 건너간다. 설정 화면은 본체가 고정 목록의 ms-settings: 주소로 연다
const PC_AUDIT_SCOPES=['all','security','startup'],PC_AUDIT_SETTINGS=['windowsdefender','startupapps','windowsupdate','lockscreen','powersleep','deviceencryption','firewall'];
function officeFeatureArgs(action,a){
  if(a==null)a={};
  if(typeof a!=='object'||Array.isArray(a))return null;
  const out={};
  const take=(k,ok)=>{if(a[k]===undefined)return true;if(!ok(a[k]))return false;out[k]=a[k];return true;};
  const ok=take('index',v=>Number.isInteger(v)&&v>=0&&v<100)&&take('mode',v=>['default','pasted'].includes(v))&&take('text',v=>officeText(v,4000))&&
    take('provider',v=>['claude','codex'].includes(v))&&take('key',v=>typeof v==='string'&&/^n\d{1,3}$/.test(v))&&take('kind',v=>['fix','edit','keep','undo'].includes(v))&&
    take('item',v=>officeText(v,40))&&take('answers',v=>Array.isArray(v)&&v.length<=3&&v.every(x=>Number.isInteger(x)&&x>=0&&x<4))&&take('remove',v=>typeof v==='boolean')&&
    take('departmentId',officeId)&&take('extra',v=>officeText(v,2000))&&take('confirm',v=>typeof v==='boolean')&&
    take('chapter',v=>Number.isInteger(v)&&v>=0&&v<7)&&take('skipped',v=>typeof v==='boolean')&&
    take('name',v=>['others','marks','use','calc','paper'].includes(v))&&take('value',v=>typeof v==='boolean'||v===3||v===4||v==='summary'||v==='submit'||v==='white'||v==='dark')&&
    take('id',v=>typeof v==='string'&&/^\d{8}T\d{6}Z-[0-9a-f-]{36}$/.test(v))&&take('part',v=>Number.isInteger(v)&&v>=1&&v<=40)&&
    take('work',v=>officeText(v,400))&&take('make',v=>officeText(v,400))&&take('tools',v=>officeText(v,400))&&take('level',v=>v===1||v===2)&&
    take('repo',v=>typeof v==='string'&&v.length<=220&&OFFICE_OSS_ID.test(v))&&take('where',v=>officeText(v,200));
  return ok&&Object.keys(a).every(k=>k in out)&&OFFICE_FEATURE_ACTIONS.includes(action)?out:null;
}
// 번호가 있는 부서는 이름이나 폴더 가운데 하나만 건너갈 수 있다. 뺀 칸은 본체가 저장된 값으로 채운다(GPT 검수 GA3)
const officeDepartment=input=>{if(!input||typeof input!=='object'||(input.id!==undefined&&input.id!==null&&!officeId(input.id)))return null;const id=officeId(input.id);if(typeof input.name!=='string'&&!(input.name===undefined&&id))return null;const value={...(id?{id:input.id}:{}),...(typeof input.name==='string'?{name:input.name.slice(0,200)}:{})},folder=input.folder;if(folder==='choose')value.folder='choose';else if(folder&&typeof folder==='object'&&officeSession(folder.fromSession))value.folder={fromSession:folder.fromSession};else if(folder!==undefined||!value.id||value.name===undefined)return null;return value;};
// 꾸미기(사무실스킨 PC앱_설계.md 4절)는 스킨 하나나 자리 하나의 모자 · 이름 하나만, 다른 설정과 섞지 않고 보낸다. 본체가 다시 본다
const officeLook=input=>{if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.seat!=='string'||input.seat.length>48||!OFFICE_SEAT.test(input.seat))return null;const hat=input.hat!==undefined,name=input.name!==undefined;if(hat===name)return null;if(hat)return input.hat===null||OFFICE_HATS.includes(input.hat)?{seat:input.seat,hat:input.hat}:null;return typeof input.name==='string'&&input.name.length<=64?{seat:input.seat,name:input.name}:null;};
// 부서의 책상(사무실책상 README 5절)은 부서 하나의 칸 하나(크기 · 수 · 재질)만, 다른 설정과 섞지 않고 보낸다. 본체가 다시 본다
const officeDesk=input=>{if(!input||typeof input!=='object'||Array.isArray(input)||!officeId(input.department))return null;const given=['size','count','finish'].filter(k=>input[k]!==undefined);if(given.length!==1)return null;const k=given[0],v=input[k];const ok=k==='size'?OFFICE_DESK_SIZES.includes(v):k==='count'?Number.isInteger(v)&&v>=1&&v<=6:v===null||OFFICE_DESK_FINISHES.includes(v);return ok?{department:input.department,[k]:v}:null;};
const officeSettings=input=>{if(!input||typeof input!=='object')return null;const solo=['skin','look','desk'].filter(k=>input[k]!==undefined);if(solo.length){if(input.view!==undefined||input.manualCap!==undefined||solo.length!==1)return null;if(input.skin!==undefined)return OFFICE_SKINS.includes(input.skin)?{skin:input.skin}:null;if(input.desk!==undefined){const desk=officeDesk(input.desk);return desk?{desk}:null;}const look=officeLook(input.look);return look?{look}:null;}const value={};if(input.view!==undefined){if(!OFFICE_VIEWS.includes(input.view))return null;value.view=input.view;}if(input.manualCap!==undefined){if(input.manualCap!==null&&!Number.isInteger(input.manualCap))return null;value.manualCap=input.manualCap;}return 'view' in value||'manualCap' in value?value:null;};
const pulseViewPlace=input=>input&&typeof input==='object'&&typeof input.visible==='boolean'&&typeof input.top==='number'&&Number.isFinite(input.top)&&input.top>=0&&input.top<=160?{visible:input.visible,top:input.top}:null;
// 계정 열쇠(솔리오 통합 합류 설계 5-2절). 화면이 뜰 때 첫 열쇠를 받고, 계정 알림마다 화면에 알리기 전에 확인을 보낸다.
// 이 듣기를 화면의 구독보다 먼저 걸어, 화면이 새 계정으로 부를 때 본체는 이미 이 창이 그 열쇠를 안다는 것을 안다
let synkAuthKey=null;
const synkKeyOf=value=>value&&typeof value==='object'&&value.authKey&&typeof value.authKey==='object'?{authKey:value.authKey,disabledProducts:Array.isArray(value.disabledProducts)?value.disabledProducts:[]}:null;
const synkTell=async(...args)=>{try{return await ipcRenderer.invoke(...args);}catch{return null;}};
ipcRenderer.on('synk:auth-changed',(_event,status)=>{const next=synkKeyOf(status);if(next){synkAuthKey=next;void synkTell('synk:auth-ack',next.authKey);}});
const synkFirstKey=synkTell('synk:auth-key').then(value=>{synkAuthKey??=synkKeyOf(value);});
// <등록부 조각: 생성됨, 직접 고치지 않음. 고칠 때는 node desktop/tools/preload-build.cjs>
const SYNK_PRODUCT_BRIDGES=(()=>{
  const bridges={};
  const plainKey=key=>key&&typeof key==='object'&&typeof key.member==='string'&&key.member?Object.freeze({generation:key.generation??null,member:key.member}):null;
  const add=(name,prefix,verbs,events,load)=>{
    let make=null;
    try{const module={exports:null};load(module,module.exports);make=module.exports;}catch{make=null;}
    if(typeof make!=='function')return;
    bridges[name]=Object.freeze({bind:authKey=>{
      const key=plainKey(authKey);if(!key)return null;
      const invoke=(verb,...args)=>verbs.includes(verb)?ipcRenderer.invoke('synk:'+prefix+'-'+verb,{authKey:key,args}):Promise.resolve({ok:false,code:'VALUE'});
      const subscribe=(event,callback)=>{if(!events.includes(event))throw new TypeError('Unknown event');return listen('synk:'+prefix+'-'+event,callback);};
      try{const api=make({invoke,subscribe});return api&&typeof api==='object'?Object.freeze(api):null;}catch{return null;}
    }});
  };
  const listen=(channel,callback)=>{if(typeof callback!=='function')throw new TypeError('A callback is required');const listener=(_event,value)=>callback(value);ipcRenderer.on(channel,listener);return ()=>ipcRenderer.removeListener(channel,listener);};
  // std (src/preload/std.fragment.cjs)
  add("solioStd","solio-std",["look","turn","press","undo","edit","answer"],["changed"],(module,exports,require,ipcRenderer,contextBridge,webUtils)=>{
/* 솔리오 표준의 화면 다리. synkDesktop.solioStd.bind(authKey)가 이 묶음을 준다. 답은 늘 얼굴이거나 {ok: false, code}다 */
module.exports = ({invoke, subscribe}) => ({
  look: id => invoke('look', {id}),
  turn: (id, bot) => invoke('turn', {id, bot}),
  press: (id, seen) => invoke('press', {id, seen}),
  undo: (id, seen) => invoke('undo', {id, seen}),
  edit: (id, name, input, seen) => invoke('edit', {id, name, input, seen}),
  answer: (id, what, seen) => invoke('answer', {id, what, seen}),
  onChanged: callback => subscribe('changed', callback),
});
  });
  return Object.freeze(bridges);
})();
// </등록부 조각>
contextBridge.exposeInMainWorld('synkDesktop',Object.freeze({
  ...SYNK_PRODUCT_BRIDGES,
  // 지금 계정 열쇠와 꺼진 제품. 화면은 제품 묶음(bind)에 이 열쇠를 넘긴다. 본체가 알려 주지 않으면 null이다
  authKey:async()=>{await synkFirstKey;return synkAuthKey;},
  // 이 PC의 자료 지우기. 무엇을 지울지 묻는 창과 결과는 본체가 띄운다
  dataWipe:Object.freeze({
    member:()=>ipcRenderer.invoke('synk:data-wipe-member'),
    compartment:id=>id==='personal'||id==='company'?ipcRenderer.invoke('synk:data-wipe-compartment',id):Promise.resolve({ok:false,code:'VALUE'}),
  }),
  openEstimate:()=>ipcRenderer.invoke('synk:open-estimate'),
  openCalm:()=>ipcRenderer.invoke('synk:open-calm'),
  teacher:Object.freeze({
    getEnvironment:()=>ipcRenderer.invoke('synk:teacher-environment'),
    authStatus:()=>ipcRenderer.invoke('synk:teacher-auth-status'),
    authSignIn:()=>ipcRenderer.invoke('synk:teacher-auth-sign-in'),
    authCancelSignIn:()=>ipcRenderer.invoke('synk:teacher-auth-cancel'),
    authSignOut:()=>ipcRenderer.invoke('synk:teacher-auth-sign-out'),
    accountRequest:(operation,params={})=>ipcRenderer.invoke('synk:teacher-account-request',operation,params),
    onAuthChanged:callback=>subscribe('synk:teacher-auth-changed',callback),
  }),
  getEnvironment:()=>ipcRenderer.invoke('synk:environment'),
  updateStatus:()=>ipcRenderer.invoke('synk:update-status'),
  checkForUpdate:()=>ipcRenderer.invoke('synk:check-for-update'),
  downloadUpdate:()=>ipcRenderer.invoke('synk:download-update'),
  installUpdate:()=>ipcRenderer.invoke('synk:install-update'),
  onUpdateChanged:callback=>subscribe('synk:update-changed',callback),
  // 조용한 업데이트(1-가 구현 설계 2절): 본체가 쓰다 만 초안이 있는지 물으면 화면의 판단(참, 거짓)만 돌려준다. 답하지 못하면 「있음」이다
  answerDraftCheck:callback=>{
    if(typeof callback!=='function')throw new TypeError('A callback is required');
    const listener=(_event,id)=>{let unsaved=true;try{unsaved=callback()!==false;}catch{unsaved=true;}if(Number.isSafeInteger(id))ipcRenderer.send('synk:draft-answer',id,unsaved);};
    ipcRenderer.on('synk:draft-check',listener);
    return ()=>ipcRenderer.removeListener('synk:draft-check',listener);
  },
  getDesktopPreferences:()=>ipcRenderer.invoke('synk:desktop-preferences'),
  careNotifications:Object.freeze({
    status:()=>ipcRenderer.invoke('synk:care-notifications-status'),
    configure:patch=>ipcRenderer.invoke('synk:care-notifications-configure',patch),
    test:()=>ipcRenderer.invoke('synk:care-notifications-test'),
    onChanged:callback=>subscribe('synk:care-notifications-changed',callback),
  }),
  updateDesktopPreferences:patch=>ipcRenderer.invoke('synk:desktop-preferences-update',patch),
  copyPlatformDiagnostics:summary=>ipcRenderer.invoke('synk:copy-platform-diagnostics',summary),
  onDesktopPreferences:callback=>subscribe('synk:desktop-preferences',callback),
  onDesktopAction:callback=>subscribe('synk:desktop-action',callback),
  draftRecoveryStatus:owner=>ipcRenderer.invoke('synk:draft-recovery-status',owner),
  setDraftRecoveryEnabled:(value,owner)=>ipcRenderer.invoke('synk:draft-recovery-enabled',value,owner),
  draftRecoveryLoad:(slot,owner)=>ipcRenderer.invoke('synk:draft-recovery-load',slot,owner),
  draftRecoverySave:(slot,value,owner)=>ipcRenderer.invoke('synk:draft-recovery-save',slot,value,owner),
  draftRecoveryClear:(slot,owner)=>ipcRenderer.invoke('synk:draft-recovery-clear',slot,owner),
  onDraftRecoveryChanged:callback=>subscribe('synk:draft-recovery-changed',callback),
  getClients:()=>ipcRenderer.invoke('synk:clients'),
  openTeacherPreview:()=>ipcRenderer.invoke('synk:teacher-preview'),
  openProductPreview:id=>typeof id==='string'&&['path','care','fortune'].includes(id)?ipcRenderer.invoke('synk:product-preview',id):Promise.resolve({ok:false,code:'UNKNOWN_PREVIEW'}),
  openPublicApp:id=>typeof id==='string'&&['care','fortune','path'].includes(id)?ipcRenderer.invoke('synk:open-public-app',id):Promise.resolve({ok:false,code:'UNKNOWN_PUBLIC_APP'}),
  openPortalPurpose:id=>typeof id==='string'&&PORTAL_PURPOSES.includes(id)?ipcRenderer.invoke('synk:open-portal-purpose',id):Promise.resolve({ok:false,code:'UNKNOWN_PORTAL_PURPOSE'}),
  prepareClient:id=>typeof id==='string'&&id==='world'?ipcRenderer.invoke('synk:prepare-client',id):Promise.resolve({ok:false,code:'UNKNOWN_CLIENT'}),
  cancelPreparation:id=>typeof id==='string'&&id==='world'?ipcRenderer.invoke('synk:cancel-preparation',id):Promise.resolve({ok:false,code:'UNKNOWN_CLIENT'}),
  openInstaller:id=>typeof id==='string'&&id==='world'?ipcRenderer.invoke('synk:open-installer',id):Promise.resolve({ok:false,code:'UNKNOWN_CLIENT'}),
  launch:id=>typeof id==='string'&&['platform','world'].includes(id)?ipcRenderer.invoke('synk:launch',id):Promise.resolve({ok:false,code:'UNKNOWN_CLIENT'}),
  getWindowState:()=>ipcRenderer.invoke('synk:window-state'),
  // 켜짐부터 열림까지: 구가 드러나기 시작한 때와 움직임 종류를 묻고, 첫 구를 그렸다고 알린다(인자 없음)
  orbBoot:()=>ipcRenderer.invoke('synk:orb-boot'),
  orbFirstFrame:()=>ipcRenderer.invoke('synk:orb-first-frame'),
  windowAction:action=>['minimize','toggle-maximize','close'].includes(action)?ipcRenderer.invoke('synk:window-action',action):Promise.resolve({ok:false,code:'INVALID_WINDOW_ACTION'}),
  authStatus:()=>ipcRenderer.invoke('synk:auth-status'),
  authSignIn:()=>ipcRenderer.invoke('synk:auth-sign-in'),
  authSignUp:()=>ipcRenderer.invoke('synk:auth-sign-up'),
  authCancelSignIn:()=>ipcRenderer.invoke('synk:auth-cancel'),
  authSignOut:()=>ipcRenderer.invoke('synk:auth-sign-out'),
  accountRequest:(operation,params={})=>ipcRenderer.invoke('synk:account-request',operation,params),
  accountIdentity:()=>ipcRenderer.invoke('synk:account-identity'),
  authSecurity:section=>ipcRenderer.invoke('synk:auth-security',['password','email','google'].includes(section)?section:null),
  authRecover:()=>ipcRenderer.invoke('synk:auth-recover'),
  companyRequest:(operation,params={})=>ipcRenderer.invoke('synk:company-request',operation,params),
  openPulseApp:()=>ipcRenderer.invoke('synk:pulse-app-open'),
  // 창 안의 PULSE 뷰(3단계 구현 설계 2.3). 자리는 꼭 {visible, top}으로만 건넌다. 본체가 다시 거른다(pulse-view.cjs)
  pulseView:Object.freeze({
    place:input=>{const value=pulseViewPlace(input);return value?ipcRenderer.invoke('synk:pulse-view-place',value):Promise.resolve({ok:false,code:'INVALID_INPUT'});},
    state:()=>ipcRenderer.invoke('synk:pulse-view-state'),
    focus:()=>ipcRenderer.invoke('synk:pulse-view-focus'),
    close:()=>ipcRenderer.invoke('synk:pulse-view-close'),
    open:()=>ipcRenderer.invoke('synk:pulse-app-open'),
    onChanged:callback=>subscribe('synk:pulse-view-changed',callback),
    onEvent:callback=>subscribe('synk:pulse-view-event',callback),
  }),
  // 창 안의 Workspace 뷰(4단계 구현 설계 3.5). PULSE 뷰와 같은 꼴이고, 화면 공유 고르기의 물음과 답이 더 있다(4.2)
  workspaceView:Object.freeze({
    place:input=>{const value=pulseViewPlace(input);return value?ipcRenderer.invoke('synk:workspace-view-place',value):Promise.resolve({ok:false,code:'INVALID_INPUT'});},
    state:()=>ipcRenderer.invoke('synk:workspace-view-state'),
    focus:()=>ipcRenderer.invoke('synk:workspace-view-focus'),
    close:()=>ipcRenderer.invoke('synk:workspace-view-close'),
    open:()=>ipcRenderer.invoke('synk:workspace-app-open'),
    onChanged:callback=>subscribe('synk:workspace-view-changed',callback),
    onEvent:callback=>subscribe('synk:workspace-view-event',callback),
    onShareAsk:callback=>subscribe('synk:workspace-share-ask',callback),
    answerShare:input=>input&&typeof input==='object'&&Number.isInteger(input.id)&&(input.pick===null||Number.isInteger(input.pick)&&input.pick>=0&&input.pick<24)?ipcRenderer.invoke('synk:workspace-share-answer',{id:input.id,pick:input.pick}):Promise.resolve({ok:false,code:'INVALID_INPUT'}),
  }),
  openPulseAppInvite:input=>{const invite=pulseInvite(input);return invite?ipcRenderer.invoke('synk:pulse-app-open-invite',invite):Promise.resolve({ok:false,requestId:inviteNamed(input,'requestId'),accountGeneration:inviteNamed(input,'accountGeneration'),code:'PULSE_APP_INVITE_INVALID',retryable:false});},
  handoffCompanyInviteLink:input=>{const value=companyLink(input);return value?ipcRenderer.invoke('synk:company-invite-handoff',value):companyInvalid(input);},
  inspectCompanyInviteCode:input=>{const value=companyCode(input);return value?ipcRenderer.invoke('synk:company-invite-inspect',value):companyInvalid(input);},
  cancelCompanyEntry:input=>{const value=companyEntryIds(input);return value?ipcRenderer.invoke('synk:company-entry-cancel',value):Promise.resolve(null);},
  resolveCompanyEntryDestinations:input=>{const value=companyEntryIds(input);return value?ipcRenderer.invoke('synk:company-entry-destinations',value):companyInvalid(input);},
  openAssignedCompanyDestination:input=>{const value=companyDestination(input);return value?ipcRenderer.invoke('synk:company-entry-open-destination',value):companyInvalid(input);},
  cardReconciliation:Object.freeze({
    status:owner=>ipcRenderer.invoke('synk:card-reconciliation-status',owner),
    select:(role,owner)=>['statement','receipt'].includes(role)?ipcRenderer.invoke('synk:card-reconciliation-select',role,owner):Promise.resolve({ok:false,code:'INVALID_INPUT'}),
    compare:owner=>ipcRenderer.invoke('synk:card-reconciliation-compare',owner),
    clear:owner=>ipcRenderer.invoke('synk:card-reconciliation-clear',owner)
  }),
  billingAssistant:Object.freeze({
    onChanged:onBillingChanged,
    revenue:(action,owner,input={})=>ipcRenderer.invoke('synk:billing-assistant-revenue',action,owner,input),
    snapshot:owner=>ipcRenderer.invoke('synk:billing-assistant-snapshot',typeof owner==='string' && owner ? owner : null),
    checkChanges:cursor=>ipcRenderer.invoke('synk:billing-assistant-changes',
      typeof cursor?.session==='string' && cursor.session.length===36 && Number.isSafeInteger(cursor.revision) && cursor.revision>=0
        ? {session:cursor.session,revision:cursor.revision} : null),
    importMail:session=>ipcRenderer.invoke('synk:billing-assistant-import',
      typeof session==='string' && session.length===36 ? session : null)
  }),
  subscriptions:Object.freeze({
    byok:(action,input={})=>{
      if(!['state','register','policy','remove','ask','reconcile','ack'].includes(action)||
          !['openai','claude','gemini'].includes(input?.provider)||typeof input.accountId!=='string'||
          input.accountId.length>128)return unknownSubscription('invalid_request');
      const fields={provider:input.provider,accountId:input.accountId,stamp:input.stamp};
      if(action==='register')fields.key=input.key;
      if(action==='policy')Object.assign(fields,{enabled:input.enabled,dailyMicros:input.dailyMicros,monthlyMicros:input.monthlyMicros});
      if(action==='ask')Object.assign(fields,{requestId:input.requestId,text:input.text});
      if(action==='ack'||action==='reconcile')fields.confirmed=input.confirmed===true;
      if(action==='reconcile')fields.receiptId=input.receiptId;
      return ipcRenderer.invoke('synk:subscriptions-byok',action,fields);
    },
    onByokEvent:callback=>subscribe('synk:subscriptions-byok-event',callback),
    snapshot:(options={})=>ipcRenderer.invoke('synk:subscriptions-snapshot',{refreshTools:options?.refreshTools===true}),
    check:(ids)=>ipcRenderer.invoke('synk:subscriptions-check',Array.isArray(ids)?ids.filter(id=>typeof id==='string').slice(0,200).map(id=>id.slice(0,80)):null),
    useExisting:service=>SUBSCRIPTION_SERVICES.includes(service)?ipcRenderer.invoke('synk:subscriptions-use-existing',service):unknownSubscription('UNKNOWN_SERVICE'),
    login:(service,options={})=>SUBSCRIPTION_SERVICES.includes(service)?ipcRenderer.invoke('synk:subscriptions-login',service,{email:typeof options?.email==='string'?options.email.trim().slice(0,254):undefined,console:options?.console===true,replace:typeof options?.replace==='string'?options.replace.slice(0,40):null}):unknownSubscription('UNKNOWN_SERVICE'),
    submitCode:(id,code)=>typeof id==='string'&&typeof code==='string'?ipcRenderer.invoke('synk:subscriptions-code',id,code.slice(0,2048)):unknownSubscription('INVALID_CODE'),
    cancel:id=>typeof id==='string'?ipcRenderer.invoke('synk:subscriptions-cancel',id):unknownSubscription('NO_LOGIN'),
    openLoginUrl:id=>typeof id==='string'?ipcRenderer.invoke('synk:subscriptions-open-url',id):unknownSubscription('NO_URL'),
    install:service=>SUBSCRIPTION_SERVICES.includes(service)?ipcRenderer.invoke('synk:subscriptions-install',service):unknownSubscription('UNKNOWN_SERVICE'),
    help:key=>SUBSCRIPTION_HELP.includes(key)?ipcRenderer.invoke('synk:subscriptions-help',key):unknownSubscription('UNKNOWN_LINK'),
    save:patch=>patch&&typeof patch==='object'?ipcRenderer.invoke('synk:subscriptions-save',JSON.parse(JSON.stringify(patch))):unknownSubscription('INVALID_REQUEST'),
    connectKey:(service,key,options={})=>SUBSCRIPTION_KEY_SERVICES.includes(service)&&typeof key==='string'?ipcRenderer.invoke('synk:subscriptions-key',service,key.trim().slice(0,512),{replace:typeof options?.replace==='string'?options.replace.slice(0,40):null}):unknownSubscription('INVALID_KEY_FORMAT'),
    onChanged:callback=>subscribe('synk:subscriptions-changed',callback),
  }),
  // synk.im 방문자 분석(11-17): 요약 파일을 읽은 결과만 받는다. 넘기는 값은 없다.
  siteVisits:Object.freeze({snapshot:()=>ipcRenderer.invoke('synk:site-visits-snapshot')}),
  // 솔리오 계정 건강(11-19): 진단 요약을 읽은 결과만 받는다. 넘기는 값은 없다(계정은 본체가 로그인 상태에서 읽는다).
  snsHealth:Object.freeze({snapshot:()=>ipcRenderer.invoke('synk:sns-health-snapshot')}),
  // 솔리오 시스템 건강(12-02): 계기판을 읽은 결과를 받는다. 넘기는 값은 멈춤 여부, 결정 한 건, 되돌릴 커밋뿐이다(경로와 명령은 건너가지 않는다).
  rsiHealth:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:rsi-health-snapshot'),
    refresh:()=>ipcRenderer.invoke('synk:rsi-health-refresh'),
    setPaused:paused=>typeof paused==='boolean'?ipcRenderer.invoke('synk:rsi-health-pause',paused):rsiInvalid(),
    decide:input=>{const value=rsiDecision(input);return value?ipcRenderer.invoke('synk:rsi-health-decide',value):rsiInvalid();},
    revert:input=>{const commit=input&&typeof input==='object'?input.commit:undefined;return typeof commit==='string'&&RSI_COMMIT.test(commit)?ipcRenderer.invoke('synk:rsi-health-revert',{commit}):rsiInvalid();},
  }),
  // 솔리오 백업·복구(11-20): 엔진 상태를 읽은 결과만 받고, 넘기는 값은 정해진 낱말 하나뿐이다(경로 · 자유 글 없음).
  solioBackup:Object.freeze({
    snapshot:options=>options?.forceFeed===true?ipcRenderer.invoke('synk:solio-backup-snapshot',{forceFeed:true}):ipcRenderer.invoke('synk:solio-backup-snapshot'),
    start:mode=>['protect','move'].includes(mode)?ipcRenderer.invoke('synk:solio-backup-start',mode):Promise.resolve({ok:false,code:'INVALID'}),
    open:topic=>typeof topic==='string'&&/^[a-z]{1,16}$/.test(topic)?ipcRenderer.invoke('synk:solio-backup-open',topic):Promise.resolve({ok:false,code:'INVALID'}),
    dismiss:()=>ipcRenderer.invoke('synk:solio-backup-dismiss'),
    oneClick:()=>ipcRenderer.invoke('synk:solio-backup-oneclick'),
    // 한 몸(11-26): 방 안 엔진 화면의 자리는 꼭 {shown, top}으로만 건넌다(본체 workbackup-view.cjs doorPlacement가 다시 거른다)
    place:input=>input&&typeof input==='object'&&typeof input.shown==='boolean'&&typeof input.top==='number'&&Number.isFinite(input.top)&&input.top>=0&&input.top<=160?ipcRenderer.invoke('synk:solio-backup-place',{shown:input.shown,top:input.top}):Promise.resolve({ok:false,code:'INVALID_INPUT'}),
    closeView:()=>ipcRenderer.invoke('synk:solio-backup-close-view'),
    update:()=>ipcRenderer.invoke('synk:solio-backup-update'),
    openWindow:()=>ipcRenderer.invoke('synk:solio-backup-window'),
    onChanged:callback=>subscribe('synk:solio-backup-changed',callback),
  }),
  // 솔리오 「사업계획서 원클릭」(12-01): 화면은 경로를 보내지 않는다. 끌어 놓은 파일은 여기서 그 파일의 경로를 읽어 건넨다(만든 File에는 경로가 없다).
  // 그 밖의 동작은 정해진 낱말과 메모 열쇠 · 고름, 동의가 가리키는 목록의 지문만 건너간다
  solioBizplan:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:solio-bizplan-snapshot'),
    act:(action,args)=>{
      if(!['pick','consent','cancel','dismiss','stop','revoke','save','choose','reveal','open','rescore','refresh'].includes(action))return Promise.resolve({ok:false,code:'VALUE'});
      if(action==='choose')return typeof args?.key==='string'&&/^n\d{1,3}$/.test(args.key)&&['keep','undo','fix'].includes(args?.kind)?ipcRenderer.invoke('synk:solio-bizplan-action','choose',{key:args.key,kind:args.kind}):Promise.resolve({ok:false,code:'VALUE'});
      // 동의는 화면이 띄운 목록의 지문과 함께 간다. 떨어뜨리면 본체가 늘 거절해 심사가 시작되지 않는다(2026-12-26)
      if(action==='consent')return typeof args?.dataSignature==='string'&&/^(none|[0-9a-f]{64})$/.test(args.dataSignature)?ipcRenderer.invoke('synk:solio-bizplan-action','consent',{dataSignature:args.dataSignature}):Promise.resolve({ok:false,code:'VALUE'});
      return ipcRenderer.invoke('synk:solio-bizplan-action',action,{});
    },
    dropFiles:files=>{
      const paths=[];
      for(const file of Array.from(files||[]).slice(0,20)){let p='';try{p=webUtils.getPathForFile(file);}catch{p='';}if(typeof p==='string'&&p)paths.push(p);}
      return paths.length?ipcRenderer.invoke('synk:solio-bizplan-action','drop',{paths}):Promise.resolve({ok:false,code:'PLAN_FORMAT'});
    },
    onChanged:callback=>subscribe('synk:solio-bizplan-changed',callback),
  }),
  // 솔리오 「사람 멘토 피드백」 1단계(12-05): 정해진 동작 낱말과 객체 인자만 건너간다(본체 mentorArgs와 solio-mentor.cjs가 다시 거른다)
  solioMentor:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:solio-mentor-snapshot'),
    act:(action,args)=>['prepare','submit','resume','reconcile','cancel','delete','fetch','decide','suggest','apply','rate','dispute'].includes(action)?ipcRenderer.invoke('synk:solio-mentor-act',action,args&&typeof args==='object'&&!Array.isArray(args)?args:{}):Promise.resolve({ok:false,code:'VALUE'}),
    onChanged:callback=>subscribe('synk:solio-mentor-changed',callback),
  }),
  solioBots:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:solio-bots-snapshot'),
    act:input=>{const value=solioBotsInput(input);return value?ipcRenderer.invoke('synk:solio-bots-act',value):solioInvalid();},
    // 개발판에서만 봇 기능 목록을 받는다(설치판의 본체는 null을 준다). 받을 값이 없다
    devCaps:()=>ipcRenderer.invoke('synk:solio-bots-dev'),
    onChanged:callback=>subscribe('synk:solio-bots-changed',callback),
  }),
  solioCalls:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:solio-calls-snapshot'),
    act:input=>{const value=solioCallsInput(input);return value?ipcRenderer.invoke('synk:solio-calls-act',value):solioInvalid();},
    onChanged:callback=>subscribe('synk:solio-calls-changed',callback),
  }),
  solioTax:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:solio-tax-snapshot'),
    ledger:input=>ipcRenderer.invoke('synk:solio-tax-ledger',typeof input?.year==='string'&&/^\d{4}$/.test(input.year)?{year:input.year}:{}),
    act:input=>{const value=solioTaxInput(input);return value?ipcRenderer.invoke('synk:solio-tax-act',value):solioInvalid();},
    drop:files=>{
      const paths=[];
      // 너무 많은 것은 잘라 내지 않고 본체가 거절한다. 자리를 모르는 파일이 하나라도 섞이면 모두 넣지 않는다. 몇 개만 읽고 다 읽은 것처럼 보이지 않게 한다
      for(const file of Array.from(files||[])){let p='';try{p=webUtils.getPathForFile(file);}catch{p='';}if(typeof p!=='string'||!p)return solioInvalid();paths.push(p);}
      return paths.length?ipcRenderer.invoke('synk:solio-tax-act',{do:'drop',paths}):solioInvalid();
    },
    onChanged:callback=>subscribe('synk:solio-tax-changed',callback),
  }),
  // 솔리오 요금제와 크레딧(2단계 설계 10장): 상태 읽기, 정해진 꼴의 부탁, 약관 열기만 건너간다. 약관 주소는 본체가 서버 상태에서 꺼낸다
  solioPlan:Object.freeze({
    snapshot:fresh=>ipcRenderer.invoke('synk:solio-plan-snapshot',fresh===true),
    act:input=>{const value=solioPlanInput(input);return value?ipcRenderer.invoke('synk:solio-plan-act',value):solioInvalid();},
    terms:()=>ipcRenderer.invoke('synk:solio-plan-terms'),
    onChanged:callback=>subscribe('synk:solio-plan-changed',callback),
  }),
  solioHand:Object.freeze({
    snapshot:fresh=>ipcRenderer.invoke('synk:solio-hand-snapshot',fresh===true),
    act:input=>{const value=solioHandInput(input);return value?ipcRenderer.invoke('synk:solio-hand-act',value):solioInvalid();},
    open:input=>{const value=solioHandOpen(input);return value?ipcRenderer.invoke('synk:solio-hand-open',value):solioInvalid();},
    onChanged:callback=>subscribe('synk:solio-hand-changed',callback),
  }),
  // 솔리오 사업계획서 정본(12-08): 정해진 동작과 값만 건너간다. 정본 내용은 본체(solio-canon.cjs)가 칸마다 다시 거르고 비밀값을 막는다
  solioCanon:(()=>{
    const ver=v=>Number.isSafeInteger(v)&&v>=0;
    const go=(action,value)=>ipcRenderer.invoke('synk:solio-canon-act',action,value);
    const plainDeep=(v,depth=0)=>depth<6&&(v===null||typeof v==='boolean'||typeof v==='string'&&v.length<=4000||typeof v==='number'&&Number.isFinite(v)
      ||Array.isArray(v)&&v.length<=40&&v.every(x=>plainDeep(x,depth+1))
      ||solioPlain(v)&&(Object.getPrototypeOf(v)===null||Object.getPrototypeOf(Object.getPrototypeOf(v))===null)&&Object.keys(v).length<=40&&Object.values(v).every(x=>plainDeep(x,depth+1)));
    // 정본 네 칸(본체 solio-canon.cjs SECTIONS와 같은 이름). stage만 정해진 낱말, visualKeywords만 글 목록이다
    const CANON_SECTIONS={identity:['brandName','oneLiner','industry','stage'],essence:['problem','solution','products','pricing','differentiators','proof'],
      audience:['targetCustomers','customerPain','conversionGoal','channels'],taste:['brandMood','voiceTone','visualKeywords','avoidStyle','avoidColors','referenceNotes']};
    const CANON_STAGES=['','idea','early','operating','growth'];
    const CANON_SOURCES=['manual','imported','guided'];
    const canonText=v=>typeof v==='string'&&v.length<=4000;
    // 아직 저장하지 않은 화면 편집 내용(GA8 · GA10): 네 칸과 경쟁사(competitors)를 정해진 이름만 골라 새 객체로 다시 짓는다. 꼴이 틀린 값이 있으면 통째로 거절(null)
    const canonPatch=draft=>{
      if(!solioPlain(draft)||!plainDeep(draft))return null;
      const out={};
      for(const [section,fields] of Object.entries(CANON_SECTIONS)){
        if(!Object.hasOwn(draft,section)||draft[section]===undefined)continue;
        const from=draft[section];if(!solioPlain(from))return null;
        const into={};
        for(const field of fields){
          if(!Object.hasOwn(from,field)||from[field]===undefined)continue;
          const v=from[field];
          if(field==='visualKeywords'){if(!Array.isArray(v)||v.length>40||!v.every(canonText))return null;into[field]=v.map(String);}
          else if(field==='stage'){if(!CANON_STAGES.includes(v))return null;into[field]=v;}
          else if(canonText(v))into[field]=String(v);
          else return null;
        }
        out[section]=into;
      }
      if(Object.hasOwn(draft,'competitors')&&draft.competitors!==undefined){
        if(!Array.isArray(draft.competitors)||draft.competitors.length>20)return null;
        const rows=[];
        for(const row of draft.competitors){
          if(!solioPlain(row))return null;
          const name=row.name===undefined?'':row.name, url=row.url===undefined?'':row.url, note=row.note===undefined?'':row.note;
          if(typeof name!=='string'||name.length>200||typeof url!=='string'||url.length>512||typeof note!=='string'||note.length>400)return null;
          rows.push({name,url,note});
        }
        out.competitors=rows;
      }
      let size=0;try{size=JSON.stringify(out).length;}catch{return null;}
      return size<=120000?out:null;
    };
    // r6 A1 · GA1: 전역 lastCanonStamp 폴백을 두지 않고 화면이 읽은 스냅샷의 sessionStamp를 모든 정본 변경 요청에 필수로 실어 보낸다
    const STAMP_RE=/^[0-9a-f]{32}$/;
    const reqStamp=input=>solioPlain(input)&&typeof input.sessionStamp==='string'&&STAMP_RE.test(input.sessionStamp)?input.sessionStamp:null;
    return Object.freeze({
      snapshot:()=>ipcRenderer.invoke('synk:solio-canon-snapshot'),
      noticeBoard:input=>{
        const st=reqStamp(input);
        if(!st||!ver(input.expectedVersion)||typeof input.op!=='string')return solioInvalid();
        const ops={list:[],recommend:[],open:['sourceId'],remove:['id','revision'],put:['item','revision']};
        const exact=(v,fields)=>solioPlain(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
        if(!Object.hasOwn(ops,input.op)||!exact(input,['expectedVersion','op','sessionStamp',...ops[input.op]]))return solioInvalid();
        const str=(v,n)=>typeof v==='string'&&v.length<=n;
        if(input.op==='open'&&(!str(input.sourceId,20)||!/^PBLN_\d{15}$/.test(input.sourceId)))return solioInvalid();
        if(input.op==='remove'&&(!ver(input.revision)||!str(input.id,36)))return solioInvalid();
        if(input.op==='put'){
          const x=input.item;
          if(!ver(input.revision)||!exact(x,['id','title','text','deadline','sourceId','remind','checked'])||
            !str(x.id,36)||!str(x.title,100)||!str(x.text,20000)||!str(x.deadline,10)||!str(x.sourceId,20)||
            typeof x.remind!=='boolean'||!Array.isArray(x.checked)||x.checked.length>302||!x.checked.every(v=>str(v,20)))return solioInvalid();
        }
        return go('noticeBoard',input);
      },
      compareNotice:input=>{
        const st=reqStamp(input);
        if(!st||Object.keys(input).length!==3||!['text','expectedVersion','sessionStamp'].every(k=>Object.hasOwn(input,k)))return solioInvalid();
        const {text,expectedVersion}=input;
        if(!ver(expectedVersion)||typeof text!=='string'||text.length>20000||!text.trim()||
          /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/.test(text)||text.split(/\r\n?|\n/).length>300)return solioInvalid();
        return go('compareNotice',{text,expectedVersion,sessionStamp:st});
      },
      save:input=>{
        const st=reqStamp(input);
        if(!st||!ver(input.expectedVersion)||!solioPlain(input.canon)||!plainDeep(input.canon))return solioInvalid();
        if(input.sourceKind!==undefined&&!CANON_SOURCES.includes(input.sourceKind))return solioInvalid();
        let size=0;try{size=JSON.stringify(input.canon).length;}catch{return solioInvalid();}
        return size<=120000?go('save',{canon:input.canon,expectedVersion:input.expectedVersion,sessionStamp:st,...(input.sourceKind!==undefined?{sourceKind:input.sourceKind}:{})}):solioInvalid();
      },
      importBizplan:input=>{
        const st=reqStamp(input);
        if(!st||!['fill-empty','overwrite'].includes(input.mode??'fill-empty')||!ver(input.expectedVersion))return solioInvalid();
        return go('importBizplan',{mode:input.mode??'fill-empty',expectedVersion:input.expectedVersion,sessionStamp:st});
      },
      guideDraft:input=>{
        const st=reqStamp(input);
        if(!st||!ver(input.expectedVersion))return solioInvalid();
        if(input.draft===undefined)return go('guideDraft',{expectedVersion:input.expectedVersion,sessionStamp:st});
        const draft=canonPatch(input.draft);
        return draft?go('guideDraft',{expectedVersion:input.expectedVersion,sessionStamp:st,draft}):solioInvalid();
      },
      strengthen:input=>{
        const st=reqStamp(input);
        if(!st||!['all','identity','essence','audience','taste'].includes(input.section??'all')||!ver(input.expectedVersion))return solioInvalid();
        return go('strengthen',{section:input.section??'all',expectedVersion:input.expectedVersion,sessionStamp:st});
      },
      revert:input=>{
        const st=reqStamp(input);
        if(!st||typeof input.historyId!=='string'||!/^\d{8}T\d{6}Z-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(input.historyId)||!ver(input.expectedVersion))return solioInvalid();
        return go('revert',{historyId:input.historyId,expectedVersion:input.expectedVersion,sessionStamp:st});
      },
      exportMarkdown:()=>go('exportMarkdown',{}),
      sendToBizplan:input=>{const st=reqStamp(input);return st?go('sendToBizplan',{sessionStamp:st}):solioInvalid();},
      onChanged:callback=>subscribe('synk:solio-canon-changed',callback),
    });
  })(),
  // 솔리오 디자인실(12-08): 형식 · 공급자 · 호스트는 정해진 낱말만, 글은 길이와 제어 글자를 보고, 주소는 https만 건너간다. 파일 경로는 받지도 보내지도 않는다
  solioDesign:(()=>{
    const go=(action,value)=>ipcRenderer.invoke('synk:solio-design-act',action,value);
    const FORMATS=['landing','webapp','mobile','slides'];
    const PROVIDERS=['auto','claude','codex','byok','byok:claude','byok:openai','byok:gemini'];
    const PREFS=['auto','claude','codex','byok'];
    const HOSTS=['claude_cli','claude_desktop','codex','cursor','gemini_cli'];
    const PACKS=['dark_tech','editorial_saas','modern_studio','warm_craft'];
    const ABOUT=['brandName','work','target','audienceMood','avoidColors'];
    const COLORS=['primary','secondary','accent','surface','ink'];
    const STAMP_RE=/^[0-9a-f]{32}$/;
    const reqStamp=input=>solioPlain(input)&&typeof input.sessionStamp==='string'&&STAMP_RE.test(input.sessionStamp)?input.sessionStamp:null;
    const id=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{7,63}$/.test(v);
    const text=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
    const line=(v,max)=>text(v,max)&&!/[\r\n\t]/.test(v);
    const bool=v=>typeof v==='boolean';
    const opt=(v,test)=>v===undefined||test(v);
    const only=(o,keys)=>solioPlain(o)&&Object.keys(o).every(k=>keys.includes(k));
    const provider=v=>v===undefined||v===null||PROVIDERS.includes(v);
    const none=input=>input===undefined||only(input,[]);
    const bytes=v=>{let n=0;for(const ch of v){const c=ch.codePointAt(0);n+=c<0x80?1:c<0x800?2:c<0x10000?3:4;if(n>204800)break;}return n;};
    const custom=c=>c===undefined||c===null||only(c,['tagline','voice','palette'])&&opt(c.tagline,v=>line(v,200))&&opt(c.voice,v=>line(v,200))
      &&opt(c.palette,p=>only(p,COLORS)&&Object.values(p).every(x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x)));
    const PACK_MODULES=['presets','hooks','certificate','sound','ambassador','goods','stickers','compliance','localization','rulebook'];
    const PACK_EXPORTS=['presets-json','presets-md','hooks-md','certificate-html','sound-md','ambassador-html','ambassador-qr-svg',
      'goods-html','goods-diecut-svg','goods-stamp-svg','stickers-html','stickers-json','compliance-html','compliance-md','localization-md','localization-json','rulebook-html','rulebook-md'];
    const PACK_FIELDS={presets:['subjectName','loraTrigger','loraWeight','studioUrl'],hooks:['productFocus','campaignGoal','aspect'],
      certificate:['brandName','modelName','exclusiveId','loraHash','assetScope','mediaScope','similarityChecked','exclusiveLocked'],
      sound:['soundMood','tempoBpm','keySignature','instruments'],ambassador:['personaName','roleLine','greeting','targetUrl','voiceTone','faqs'],
      goods:['itemName','productTypes','stickerShape','bleedMm','stampInk'],stickers:['characterName','speechStyle','channels'],
      compliance:['brandName','adChannels','aiUsageScope','disclosureStyle','hasHealthClaim'],localization:['brandName','heroProduct','keyBenefit','pricePoint','activeLang'],
      rulebook:['brandName','modelName','allowedAngles','forbiddenLook','captionRule','tuningIncluded']};
    const PACK_BOOL=['similarityChecked','exclusiveLocked','hasHealthClaim','tuningIncluded'];
    // 새 다섯 모듈(12-08): 고르는 칸은 정해진 낱말만, 스탬프 색은 #RRGGBB, 도련은 2~5 정수, 여러 줄 칸은 줄바꿈까지 받는다
    const PACK_CHOICE={stickerShape:['round','rounded','arch','diecut'],speechStyle:['friendly','polite'],disclosureStyle:['minimal','standard','detailed'],activeLang:['en','ja','zh']};
    const PACK_MULTI=['keyBenefit','allowedAngles','forbiddenLook','captionRule'];
    const faqs=v=>Array.isArray(v)&&v.length>=1&&v.length<=5&&v.every(x=>only(x,['q','a'])&&line(x.q??'',120)&&text(x.a??'',320));
    const packPatch=(mod,p)=>only(p,PACK_FIELDS[mod])&&Object.keys(p).length>0&&Object.entries(p).every(([k,v])=>PACK_BOOL.includes(k)?bool(v)
      :k==='faqs'?faqs(v):k==='tempoBpm'||k==='loraWeight'?(typeof v==='number'&&Number.isFinite(v))||line(v,8)
      :k==='bleedMm'?Number.isInteger(v)&&v>=2&&v<=5:k==='stampInk'?typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)
      :Object.prototype.hasOwnProperty.call(PACK_CHOICE,k)?PACK_CHOICE[k].includes(v):PACK_MULTI.includes(k)?text(v,512):line(v,512));
    return Object.freeze({
      snapshot:()=>ipcRenderer.invoke('synk:solio-design-snapshot'),
      generate:input=>{
        const st=reqStamp(input);
        if(!st||!only(input,['format','brief','useCanon','useBrand','useRefs','slopCheck','includeImages','provider','sessionStamp'])||!FORMATS.includes(input.format)||!opt(input.brief,v=>text(v,2000))
          ||![input.useCanon,input.useBrand,input.useRefs,input.slopCheck,input.includeImages].every(v=>opt(v,bool))||!provider(input.provider))return solioInvalid();
        return go('generate',{format:input.format,brief:input.brief??'',useCanon:input.useCanon??true,useBrand:input.useBrand??true,useRefs:input.useRefs??true,
          slopCheck:input.slopCheck??true,includeImages:input.includeImages??false,provider:input.provider??null,sessionStamp:st});
      },
      selectDraft:input=>{const st=reqStamp(input);return st&&only(input,['runId','draftId','sessionStamp'])&&id(input.runId)&&['A','B'].includes(input.draftId)?go('selectDraft',{runId:input.runId,draftId:input.draftId,sessionStamp:st}):solioInvalid();},
      revise:input=>{const st=reqStamp(input);return st&&only(input,['revisionId','instruction','slopCheck','provider','sessionStamp'])&&id(input.revisionId)&&text(input.instruction,2000)&&input.instruction.trim()&&opt(input.slopCheck,bool)&&provider(input.provider)
        ?go('revise',{revisionId:input.revisionId,instruction:input.instruction,slopCheck:input.slopCheck??true,provider:input.provider??null,sessionStamp:st}):solioInvalid();},
      revert:input=>{const st=reqStamp(input);return st&&only(input,['revisionId','targetRevisionId','expectedHead','sessionStamp'])&&opt(input.revisionId,id)&&opt(input.targetRevisionId,id)&&opt(input.expectedHead,id)&&(input.revisionId||input.targetRevisionId)
        ?go('revert',{...(input.revisionId?{revisionId:input.revisionId}:{}),...(input.targetRevisionId?{targetRevisionId:input.targetRevisionId}:{}),...(input.expectedHead?{expectedHead:input.expectedHead}:{}),sessionStamp:st}):solioInvalid();},
      exportHtml:input=>only(input,['revisionId'])&&id(input.revisionId)?go('exportHtml',{revisionId:input.revisionId}):solioInvalid(),
      exportReact:input=>only(input,['revisionId','save'])&&id(input.revisionId)&&opt(input.save,bool)?go('exportReact',{revisionId:input.revisionId,save:input.save??false}):solioInvalid(),
      checkSlop:input=>only(input,['html','format'])&&typeof input.html==='string'&&input.html.length<=200*1024&&bytes(input.html)<=200*1024&&opt(input.format,v=>FORMATS.includes(v))
        ?go('checkSlop',{html:input.html,format:input.format??'landing'}):solioInvalid(),
      setPreference:input=>{const st=reqStamp(input);return st&&only(input,['preferredProvider','allowMcpImages','sessionStamp'])&&(input.preferredProvider!==undefined||input.allowMcpImages!==undefined)&&opt(input.preferredProvider,v=>PREFS.includes(v))&&opt(input.allowMcpImages,bool)
        ?go('setPreference',{...(input.preferredProvider!==undefined?{preferredProvider:input.preferredProvider}:{}),...(input.allowMcpImages!==undefined?{allowMcpImages:input.allowMcpImages}:{}),sessionStamp:st}):solioInvalid();},
      brandGenerate:input=>{const st=reqStamp(input);return st&&only(input,['about','sessionStamp'])&&only(input.about,ABOUT)&&Object.values(input.about).every(v=>line(v,400))?go('brandGenerate',{about:{...input.about},sessionStamp:st}):solioInvalid();},
      brandConfirm:input=>{const st=reqStamp(input);return st&&only(input,['readId','optionId','custom','sessionStamp'])&&id(input.readId)&&typeof input.optionId==='string'&&/^[a-f0-9]{12}$/.test(input.optionId)&&custom(input.custom)
        ?go('brandConfirm',{readId:input.readId,optionId:input.optionId,custom:input.custom?JSON.parse(JSON.stringify(input.custom)):null,sessionStamp:st}):solioInvalid();},
      brandImportOffice:input=>{const st=reqStamp(input);return st&&only(input,['sessionStamp'])?go('brandImportOffice',{sessionStamp:st}):solioInvalid();},
      refsSelect:input=>{const st=reqStamp(input);return st&&only(input,['ids','sessionStamp'])&&Array.isArray(input.ids)&&input.ids.length<=4&&input.ids.every(v=>line(v,40))?go('refsSelect',{ids:[...input.ids],sessionStamp:st}):solioInvalid();},
      refsApplyPreset:input=>{const st=reqStamp(input);return st&&only(input,['packId','sessionStamp'])&&PACKS.includes(input.packId)?go('refsApplyPreset',{packId:input.packId,sessionStamp:st}):solioInvalid();},
      refsAutoPick:input=>{const st=reqStamp(input);return st&&only(input,['sessionStamp'])?go('refsAutoPick',{sessionStamp:st}):solioInvalid();},
      refsAdd:input=>{const st=reqStamp(input);return st&&only(input,['url','label','sessionStamp'])&&line(input.url,512)&&/^https:\/\/[^\s/]+/i.test(input.url)&&opt(input.label,v=>line(v,80))?go('refsAdd',{url:input.url,label:input.label??'',sessionStamp:st}):solioInvalid();},
      refsRemove:input=>{const st=reqStamp(input);return st&&only(input,['id','sessionStamp'])&&typeof input.id==='string'&&/^url-[0-9a-f]{12}$/.test(input.id)?go('refsRemove',{id:input.id,sessionStamp:st}):solioInvalid();},
      // 브랜드 팩(12-08 6번째 방): 모듈 이름과 칸 이름을 정해진 것만 받고, 경로나 여분 칸은 건너지 않는다
      packGenerate:input=>{const st=reqStamp(input);return st&&only(input,['module','useAi','sessionStamp'])&&opt(input.module,v=>PACK_MODULES.includes(v)||v==='all')&&opt(input.useAi,bool)
        ?go('packGenerate',{module:input.module??'all',useAi:input.useAi??false,sessionStamp:st}):solioInvalid();},
      packUpdate:input=>{const st=reqStamp(input);return st&&only(input,['module','patch','sessionStamp'])&&PACK_MODULES.includes(input.module)&&packPatch(input.module,input.patch)
        ?go('packUpdate',{module:input.module,patch:JSON.parse(JSON.stringify(input.patch)),sessionStamp:st}):solioInvalid();},
      packExport:input=>only(input,['format'])&&PACK_EXPORTS.includes(input.format)?go('packExport',{format:input.format}):solioInvalid(),
      mcpConnect:input=>{const st=reqStamp(input);return st&&only(input,['hostId','sessionStamp'])&&HOSTS.includes(input.hostId)?go('mcpConnect',{hostId:input.hostId,sessionStamp:st}):solioInvalid();},
      mcpDisconnect:input=>{const st=reqStamp(input);return st&&only(input,['hostId','sessionStamp'])&&HOSTS.includes(input.hostId)?go('mcpDisconnect',{hostId:input.hostId,sessionStamp:st}):solioInvalid();},
      mcpRotateToken:input=>{const st=reqStamp(input);return st&&only(input,['hostId','sessionStamp'])&&HOSTS.includes(input.hostId)?go('mcpRotateToken',{hostId:input.hostId,sessionStamp:st}):solioInvalid();},
      mcpSkillText:input=>none(input)?go('mcpSkillText',{}):solioInvalid(),
      mcpSaveSkill:input=>none(input)?go('mcpSaveSkill',{}):solioInvalid(),
      onChanged:callback=>subscribe('synk:solio-design-changed',callback),
    });
  })(),
  // 솔리오 「피드백 · 문의」(12-02): 앱 판과 계정 번호를 받고, 보낼 때는 번호 · 종류 · 글 · 화면이 보인 계정 번호와 고른 사진(세 장까지, 본체가 다시 그린 JPG)만 건넨다(본체 solio-feedback.cjs가 다시 거른다).
  // 사진(12-18): 창을 열 때 이 창 화면 한 장을 찍고(capture), 손님이 붙인 그림 하나(25MB까지)를 보낼 꼴로 다시 그린다(shot)
  solioFeedback:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:solio-feedback-snapshot'),
    capture:()=>ipcRenderer.invoke('synk:solio-feedback-capture'),
    shot:input=>{const bytes=input&&typeof input==='object'?input.bytes:null,size=bytes&&(bytes instanceof ArrayBuffer||ArrayBuffer.isView(bytes))?bytes.byteLength:0;
      return size>0&&size<=26214400?ipcRenderer.invoke('synk:solio-feedback-shot',{bytes}):Promise.resolve({ok:false,code:size>26214400?'SHOT_BIG':'SHOT_TYPE'});},
    send:input=>{const {requestId,kind,text,account,shots=[]}=input&&typeof input==='object'?input:{};
      return [requestId,kind,text,account].every(v=>typeof v==='string')&&['idea','bug','question'].includes(kind)&&requestId.length<=40&&account.length<=40&&text.length<=2000
        &&Array.isArray(shots)&&shots.length<=3&&shots.every(v=>typeof v==='string'&&v.length<=1200000)
        ?ipcRenderer.invoke('synk:solio-feedback-send',{requestId,kind,text,account,...(shots.length?{shots:[...shots]}:{})}):Promise.resolve({ok:false,code:'VALUE'});},
  }),
  // 솔리오 「SYNK 서재」(12-07): 서재 읽기 · 주문 · 홈페이지 주문 연결 · 정해진 주소 열기. 정해진 칸만 다시 만들어 건넌다(본체 solio-books.cjs가 다시 거른다)
  solioStarter:Object.freeze({run(input){
    const bad=()=>Promise.resolve({ok:false,code:'VALUE'});
    if(!input||typeof input!=='object'||typeof input.stamp!=='string'||input.stamp.length>128||
      !Number.isSafeInteger(input.version)||input.version<0||!['state','terms','order','setup','check','work','practice','consult','refund','reorder','care','help','feedback','desk'].includes(input.action))return bad();
    const {action,stamp,version}=input,value={action,stamp,version};
    if(action==='help'){
      if(typeof input.question!=='string'||input.question.length>400)return bad();
      value.question=input.question;
    }
    if(action==='feedback'){
      if(input.consent!==true||typeof input.used!=='boolean'||![-1,0,7,30].includes(input.day)||
        !Number.isInteger(input.rating)||input.rating<1||input.rating>5||
        !['none','price','setup','fit','error','support','other'].includes(input.reason))return bad();
      Object.assign(value,{consent:true,day:input.day,used:input.used,rating:input.rating,reason:input.reason});
    }
    if(action==='refund'||action==='reorder'||action==='care'||action==='feedback'){
      if(typeof input.orderRef!=='string'||!/^[0-9a-f]{64}$/.test(input.orderRef))return bad();
      value.orderRef=input.orderRef;
      if(action==='refund'){
        if(input.confirm!==true)return Promise.resolve({ok:false,code:'CONSENT'});
        value.confirm=true;
      }
    }
    if(action==='order'||action==='reorder'){
      if(input.consent!==true||typeof input.termsVersion!=='string'||!/^starter-v[1-9][0-9]{0,5}$/.test(input.termsVersion))return Promise.resolve({ok:false,code:'CONSENT'});
      Object.assign(value,{consent:true,termsVersion:input.termsVersion});
    }
    if(action==='check'){if(![0,7,30].includes(input.day))return bad();value.day=input.day;}
    if(action==='setup'){
      const p=input.profile;
      if(!p||!Number.isSafeInteger(p.price)||!['brand','industry','product','target'].every(k=>typeof p[k]==='string'&&p[k].length<=64))return bad();
      value.profile={brand:p.brand,industry:p.industry,product:p.product,price:p.price,target:p.target};
    }
    if(action==='work'){
      if(typeof input.payload!=='string'||input.payload.length>12000)return bad();
      value.payload=input.payload;
    }
    if(action==='desk'){
      if(typeof input.payload!=='string'||input.payload.length>24000)return bad();
      value.payload=input.payload;
    }
    return ipcRenderer.invoke('synk:solio-starter-run',value);
  }}),
  solioBooks:(()=>{
    const str=(v,max)=>typeof v==='string'&&v.length<=max;
    const bad=code=>Promise.resolve({ok:false,code});
    return Object.freeze({
      snapshot:()=>ipcRenderer.invoke('synk:solio-books-snapshot'),
      claimOrder:input=>{const {orderId,accessCode,account}=input&&typeof input==='object'?input:{};
        return str(orderId,40)&&str(accessCode,40)&&str(account,40)?ipcRenderer.invoke('synk:solio-books-claim',{orderId,accessCode,account}):bad('CODE');},
      openLink:(kind,url)=>str(kind,20)&&str(url,2048)?ipcRenderer.invoke('synk:solio-books-open',kind,url):bad('VALUE'),
      // 12-09: 외부 서점 독자 코드 연결 · 주간 업데이트 · 작업 폴더 11종 설치 · 설치한 폴더 열기
      claimReaderCode:input=>{const {accessCode,channel,bookId='ai-manual-v1',account}=input&&typeof input==='object'?input:{};
        return str(accessCode,40)&&str(channel,20)&&str(bookId,40)&&str(account,40)?ipcRenderer.invoke('synk:solio-books-claim-reader',{accessCode,channel,bookId,account}):bad('READER_CODE');},
      readUpdates:input=>{const {account,bookId}=input&&typeof input==='object'?input:{};
        return str(account,40)&&(bookId===undefined||str(bookId,40))?ipcRenderer.invoke('synk:solio-books-updates',bookId===undefined?{account}:{account,bookId}):bad('VALUE');},
      installKit:input=>{const {account,bookId,createSubfolder=true}=input&&typeof input==='object'?input:{};
        return str(account,40)&&(bookId===undefined||str(bookId,40))&&typeof createSubfolder==='boolean'?ipcRenderer.invoke('synk:solio-books-install-kit',bookId===undefined?{account,createSubfolder}:{account,bookId,createSubfolder}):bad('VALUE');},
      openFolder:(dir,input)=>{const {account}=input&&typeof input==='object'?input:{};
        return str(dir,4096)&&str(account,40)?ipcRenderer.invoke('synk:solio-books-open-folder',dir,{account}):bad('VALUE');},
    });
  })(),
  // 솔리오 「커뮤니티」(12-05 · 12-09 3단계): 글 · 댓글 · 신고 · 공감 · 크레딧 지갑 · 1차 진단 · 비공개 진단 요청. 넘기는 칸은 정해진 이름뿐이고 본체가 다시 거르고 검사한다
  solioCommunity:(()=>{
    const go=(action,input)=>ipcRenderer.invoke('synk:solio-community',action,input);
    const goDiag=(action,input)=>ipcRenderer.invoke('synk:solio-community-diagnose',action,input);
    const str=(v,max)=>typeof v==='string'&&v.length<=max;
    const opt=(v,max)=>v==null||str(v,max);
    const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
    const bad=()=>Promise.resolve({ok:false,code:'VALUE'});
    const listOf=(arr,maxItems,maxLen)=>arr==null?[]:(Array.isArray(arr)&&arr.length<=maxItems&&arr.every(x=>str(x,maxLen))?arr.slice():null);
    const metaOf=m=>{if(m==null)return undefined;if(typeof m!=='object'||Array.isArray(m))return null;const out={};for(const [k,v] of Object.entries(m).slice(0,12)){if(!str(k,20))return null;if(v==null||v==='')continue;if(typeof v==='boolean'){out[k]=v;continue;}if(typeof v==='number'){if(!Number.isFinite(v)||Math.abs(v)>=1e9)return null;out[k]=v;continue;}if(Array.isArray(v)){if(v.length>20||!v.every(x=>str(x,400)))return null;out[k]=v.slice();continue;}if(!str(v,400))return null;out[k]=v;}return out;};
    const diagOf=d=>{
      if(d==null)return undefined;
      if(typeof d!=='object'||Array.isArray(d))return null;
      const {feature,symptom,environment,triedSteps,suspectedCauses,humanAsk,selfChecks,diagnosticSource}=d;
      if(!str(feature,160)||!str(symptom,6000)||!opt(humanAsk,2000)||!opt(diagnosticSource,30))return null;
      const tried=listOf(triedSteps,10,600),causes=listOf(suspectedCauses,10,600),checks=listOf(selfChecks,10,600);
      if(!tried||!causes||!checks)return null;
      let env;
      if(environment!=null){
        if(typeof environment!=='object'||Array.isArray(environment))return null;
        const {appVersion,platform,arch,aiTool,recentErrorCodes}=environment;
        const codes=listOf(recentErrorCodes,5,240);
        if(!opt(appVersion,80)||!opt(platform,80)||!opt(arch,80)||!opt(aiTool,80)||!codes)return null;
        env={...(appVersion!=null?{appVersion}:{}),...(platform!=null?{platform}:{}),...(arch!=null?{arch}:{}),...(aiTool!=null?{aiTool}:{}),recentErrorCodes:codes};
      }
      return {feature,symptom,...(env?{environment:env}:{}),triedSteps:tried,suspectedCauses:causes,...(humanAsk!=null?{humanAsk}:{}),selfChecks:checks,...(diagnosticSource!=null?{diagnosticSource}:{})};
    };
    const bountyOf=v=>v==null?undefined:(Number.isInteger(v)&&v>=0&&v<=2000?v:null);
    const post=(input,withId)=>{
      const raw=obj(input),{board,postId,title,body,meta,bountyCredits,diagnostic,consentHash,requestId}=raw,m=metaOf(meta);
      if(m===null||!str(title,400)||!str(body,40000)||(withId?!str(postId,64):!str(board,20)))return bad();
      if(withId)return go('editPost',{postId,title,body,meta:m});
      const bc=bountyOf(bountyCredits),dg=diagOf(diagnostic);
      if(bc===null||dg===null||!opt(consentHash,64)||!opt(requestId,64))return bad();
      return go('createPost',{board,title,body,meta:m,...(bc!==undefined?{bountyCredits:bc}:{}),...(dg!==undefined?{diagnostic:dg}:{}),...(consentHash!=null?{consentHash}:{}),...(requestId!=null?{requestId}:{})});
    };
    const targetOf=input=>{const {targetType,targetId}=obj(input);return str(targetType,10)&&str(targetId,64)?{targetType,targetId}:null;};
    const replyOf=r=>{
      if(r==null)return undefined;
      if(typeof r!=='object'||Array.isArray(r))return null;
      const {summary,steps,prevention}=r,suggestedRule=r.suggestedRule!==undefined?r.suggestedRule:r.suggested_rule,st=listOf(steps,10,800);
      if(!opt(summary,4000)||!st||!opt(prevention,2000)||!opt(suggestedRule,8000))return null;
      return {...(summary!=null?{summary}:{}),steps:st,...(prevention!=null?{prevention}:{}),...(suggestedRule!=null?{suggestedRule}:{})};
    };
    return Object.freeze({
      readFeed:input=>{
        const {board,sort,q,page,onlyBounty,hasDiagnostic}=obj(input);
        const flagsOk=(onlyBounty===undefined||typeof onlyBounty==='boolean')&&(hasDiagnostic===undefined||typeof hasDiagnostic==='boolean');
        return opt(board,20)&&opt(sort,20)&&opt(q,200)&&(page==null||str(page,200)||(typeof page==='number'&&Number.isFinite(page)))&&flagsOk
          ?go('readFeed',{board,sort,q,page,...(onlyBounty!==undefined?{onlyBounty}:{}),...(hasDiagnostic!==undefined?{hasDiagnostic}:{})}):bad();
      },
      readPost:postId=>str(postId,64)?go('readPost',postId):bad(),
      createPost:input=>post(input,false),
      editPost:input=>post(input,true),
      createComment:input=>{const {postId,body}=obj(input);return str(postId,64)&&str(body,8000)?go('createComment',{postId,body}):bad();},
      acceptComment:commentId=>str(commentId,64)?go('acceptComment',commentId):bad(),
      toggleReact:input=>{const t=targetOf(input);return t?go('toggleReact',t):bad();},
      report:input=>{const t=targetOf(input),{reason,note}=obj(input);return t&&str(reason,20)&&opt(note,1000)?go('report',{...t,reason,...(note?{note}:{})}):bad();},
      deleteOwn:input=>{const t=targetOf(input);return t?go('deleteOwn',t):bad();},
      myPosts:()=>go('myPosts'),
      appeal:input=>{const t=targetOf(input),{reason}=obj(input);return t&&str(reason,2000)?go('appeal',{...t,reason}):bad();},
      openWeb:postId=>postId==null||postId===''?go('openWeb'):str(postId,64)?go('openWeb',postId):bad(),
      wallet:()=>go('wallet'),
      cancelBounty:input=>{const {postId}=obj(input);return str(postId,64)?go('cancelBounty',{postId}):bad();},
      requestBountyReview:input=>{const {postId,reason}=obj(input);return str(postId,64)&&str(reason,1000)?go('requestBountyReview',{postId,reason}):bad();},
      listDiagnostics:()=>go('listDiagnostics'),
      readDiagnostic:diagnosticId=>str(diagnosticId,64)?go('readDiagnostic',diagnosticId):bad(),
      createDiagnostic:input=>{
        const {diagnostic,consentHash,bountyCredits,sourcePostId,requestId}=obj(input),dg=diagOf(diagnostic),bc=bountyOf(bountyCredits);
        if(!dg||!str(consentHash,64)||bc===null||!opt(sourcePostId,64)||!opt(requestId,64))return bad();
        return go('createDiagnostic',{diagnostic:dg,consentHash,...(bc!==undefined?{bountyCredits:bc}:{}),...(sourcePostId!=null?{sourcePostId}:{}),...(requestId!=null?{requestId}:{})});
      },
      followupDiagnostic:input=>{const {diagnosticId,message}=obj(input);return str(diagnosticId,64)&&str(message,4000)?go('followupDiagnostic',{diagnosticId,message}):bad();},
      resolveDiagnostic:input=>{const {diagnosticId,replyId}=obj(input);return str(diagnosticId,64)&&opt(replyId,64)?go('resolveDiagnostic',{diagnosticId,...(replyId!=null?{replyId}:{})}):bad();},
      deleteDiagnostic:input=>{const {diagnosticId,deleteWithReview}=obj(input);return str(diagnosticId,64)&&(deleteWithReview===undefined||typeof deleteWithReview==='boolean')?go('deleteDiagnostic',{diagnosticId,...(deleteWithReview!==undefined?{deleteWithReview}:{})}):bad();},
      publishDiagnosticToQna:input=>{
        const {diagnosticId,title,body,includeReply,replyId,consentHash}=obj(input);
        if(!str(diagnosticId,64)||!str(title,400)||!str(body,40000)||!str(consentHash,64)||(includeReply!==undefined&&typeof includeReply!=='boolean')||!opt(replyId,64))return bad();
        return go('publishDiagnosticToQna',{diagnosticId,title,body,consentHash,...(includeReply!==undefined?{includeReply}:{}),...(replyId!=null?{replyId}:{})});
      },
      diagnoseLocal:input=>{
        const {feature,symptom,triedNote,useByok}=obj(input);
        return str(feature,160)&&str(symptom,6000)&&opt(triedNote,4000)&&(useByok===undefined||typeof useByok==='boolean')
          ?goDiag('diagnoseLocal',{feature,symptom,...(triedNote!=null?{triedNote}:{}),...(useByok!==undefined?{useByok}:{})}):bad();
      },
      prepareConsent:input=>{
        const {kind,title,body,meta,bountyCredits,diagnostic,sourcePostId,diagnosticId,includeReply,replyId,reply}=obj(input);
        const m=metaOf(meta),dg=diagOf(diagnostic),bc=bountyOf(bountyCredits),rp=replyOf(reply);
        if(!str(kind,40)||m===null||dg===null||bc===null||rp===null||!opt(title,400)||!opt(body,40000)||!opt(sourcePostId,64)||!opt(diagnosticId,64)||!opt(replyId,64)||(includeReply!==undefined&&typeof includeReply!=='boolean'))return bad();
        return goDiag('prepareConsent',{kind,...(title!=null?{title}:{}),...(body!=null?{body}:{}),...(m!==undefined?{meta:m}:{}),...(bc!==undefined?{bountyCredits:bc}:{}),...(dg!==undefined?{diagnostic:dg}:{}),...(sourcePostId!=null?{sourcePostId}:{}),...(diagnosticId!=null?{diagnosticId}:{}),...(includeReply!==undefined?{includeReply}:{}),...(replyId!=null?{replyId}:{}),...(rp!==undefined?{reply:rp}:{})});
      },
    });
  })(),
  // 솔리오 워크플로우(12-02): 오브제를 세울지만 묻는다(넘기는 값 없음). 방 안 계기판의 자리는 {shown, top}, 창 아래로 내려간 「다음 일」 줄이 있으면 {shown, top, bottom}으로만 건넌다
  // (bottom은 0~160 CSS px, GPT 검수 GA5. 본체 workflow-board-view.cjs doorPlacement가 다시 거른다)
  workflowBoard:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:workflow-board-status'),
    place:input=>input&&typeof input==='object'&&typeof input.shown==='boolean'&&typeof input.top==='number'&&Number.isFinite(input.top)&&input.top>=0&&input.top<=160&&(input.bottom===undefined||(typeof input.bottom==='number'&&Number.isFinite(input.bottom)&&input.bottom>=0&&input.bottom<=160))?ipcRenderer.invoke('synk:workflow-board-place',input.bottom>0?{shown:input.shown,top:input.top,bottom:input.bottom}:{shown:input.shown,top:input.top}):Promise.resolve({ok:false,code:'INVALID_INPUT'}),
  }),
  // 솔리오 「내 PC 진단」(11-24): 이 PC의 사양(수와 종류)만 받는다. 넘기는 값은 없다.
  pcProfile:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:pc-profile'),
    again:()=>ipcRenderer.invoke('synk:pc-profile-again'),
    seen:()=>ipcRenderer.invoke('synk:pc-profile-seen'),
    openStorage:()=>ipcRenderer.invoke('synk:pc-open-storage'),
  }),
  // 솔리오 「사무실」(11-20): 세션 모음의 모습을 받고, 부서 · 보낼 부서 · 설정 · 보는 폴더를 고친다. 인자는 위의 꼴로 다시 만든 것만 건너간다.
  chatgptConnection:Object.freeze({
    status:()=>ipcRenderer.invoke('synk:chatgpt-status'),
    connect:()=>ipcRenderer.invoke('synk:chatgpt-connect'),
    cancel:()=>ipcRenderer.invoke('synk:chatgpt-cancel'),
    disconnect:()=>ipcRenderer.invoke('synk:chatgpt-disconnect'),
    onChange:callback=>subscribe('synk:chatgpt-changed',callback),
  }),
  office:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:office-snapshot'),
    ideaSnapshot:()=>ipcRenderer.invoke('synk:office-idea-snapshot'),
    ideaStart:topic=>typeof topic==='string' && topic.trim() && topic.length<=8192
      ? ipcRenderer.invoke('synk:office-idea-start',topic.trim()) : officeInvalid(),
    ideaResume:()=>ipcRenderer.invoke('synk:office-idea-resume'),
    ideaCancel:()=>ipcRenderer.invoke('synk:office-idea-cancel'),
    connectMail:p=>['gmail','outlook'].includes(p)?ipcRenderer.invoke('synk:office-mail-connect',p):officeInvalid(),
    disconnectMail:p=>['gmail','outlook'].includes(p)?ipcRenderer.invoke('synk:office-mail-disconnect',p):officeInvalid(),
    openMailResult:(task,item)=>officeTaskId(task)&&officeTaskId(item)?ipcRenderer.invoke('synk:office-mail-open',task,item):officeInvalid(),
    moreMail:(task,provider,page)=>officeTaskId(task)&&['gmail','outlook'].includes(provider)&&Number.isSafeInteger(page)&&page>=0
      ?ipcRenderer.invoke('synk:office-mail-more',task,provider,page):officeInvalid(),
    submitTask:input=>{const value=officeTaskInput(input);return value?ipcRenderer.invoke('synk:office-task-submit',value):officeInvalid();},
    taskAction:(id,action,text)=>{
      if(!officeTaskId(id))return officeInvalid();
      if(action==='saveAnswer')return typeof text==='string' && text.trim() && text.length<=524288
        ? ipcRenderer.invoke('synk:office-task-action',id,action,text) : officeInvalid();
      if(action==='reviewMail')return text===undefined?ipcRenderer.invoke('synk:office-task-action',id,action):officeInvalid();
      if(action==='confirmMail'){
        if(!text||typeof text!=='object'||Array.isArray(text)||!Object.hasOwn(text,'reviewId')||!Object.hasOwn(text,'filter')||!officeTaskId(text.reviewId))return officeInvalid();
        const choices=['allowUnboundedPeriod','omitUnmet'].filter(key=>Object.hasOwn(text,key));
        const hasRoles=Object.hasOwn(text,'roleDecisions'),roles=text.roleDecisions;
        if(Object.keys(text).length!==2+choices.length+Number(hasRoles)||choices.some(key=>typeof text[key]!=='boolean'))return officeInvalid();
        if(hasRoles&&(!roles||typeof roles!=='object'||Array.isArray(roles)||!Object.keys(roles).length||
          Object.keys(roles).some(k=>!['from','folder'].includes(k)||!['apply','exclude','edit'].includes(roles[k]))))return officeInvalid();
        const f=text.filter,fields=['from','after','before','folder','provider','attachment'];
        if(!f||Object.keys(f).length!==7||!Object.hasOwn(f,'terms')||!Array.isArray(f.terms)||f.terms.length>6||
          !f.terms.every(term=>typeof term==='string'&&term.length>0&&term.length<=80)||!fields.every(k=>Object.hasOwn(f,k)&&typeof f[k]==='string'&&f[k].length<=80)||
          !['received','inbox','sent','inbox_sent','all'].includes(f.folder)||!['gmail','outlook','all'].includes(f.provider)||!['','has'].includes(f.attachment))return officeInvalid();
        const filter={terms:[...f.terms],from:f.from,after:f.after,before:f.before,folder:f.folder,provider:f.provider,attachment:f.attachment};
        return ipcRenderer.invoke('synk:office-task-action',id,action,{reviewId:text.reviewId,filter,...Object.fromEntries(choices.map(key=>[key,text[key]])),
          ...(hasRoles?{roleDecisions:{...roles}}:{})});
      }
      // mailDraft: 견적 초안을 메일 프로그램에 넣어 연다. 번호만 건너가고 받는 사람 · 글은 본체가 기록에서 읽는다(솔리오 첫 화면 12-02)
      return ['cancel','resume','terminal','mailDraft'].includes(action)?ipcRenderer.invoke('synk:office-task-action',id,action):officeInvalid();
    },
    collectSnapshot:()=>ipcRenderer.invoke('synk:solio-collect-snapshot'),
    collectAct:(action,args={})=>{
      if(!['on','off','nudge','country'].includes(action)||!solioPlain(args)||
        Object.keys(args).some(k=>k!=='accountKey'&&(k!=='code'||action!=='country')))return officeInvalid();
      const {accountKey,code}=args;
      if((action!=='nudge'||accountKey!==undefined)&&(typeof accountKey!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(accountKey)))return officeInvalid();
      if(action==='country'&&(typeof code!=='string'||!/^[A-Z]{2}$/.test(code)))return officeInvalid();
      return ipcRenderer.invoke('synk:solio-collect-act',{action,...(accountKey?{accountKey}:{}),...(action==='country'?{code}:{})});
    },
    featureSnapshot:(feature,departmentId)=>OFFICE_FEATURE.test(feature||'')&&officeId(departmentId)?ipcRenderer.invoke('synk:office-feature-snapshot',feature,departmentId):officeInvalid(),
    featureAction:(feature,departmentId,action,args)=>{const value=OFFICE_FEATURE.test(feature||'')&&officeId(departmentId)?(Object.hasOwn(OFFICE_FEATURE_ARGS,feature)?OFFICE_FEATURE_ARGS[feature](action,args):officeFeatureArgs(action,args)):null;return value?ipcRenderer.invoke('synk:office-feature-action',feature,departmentId,action,value):officeInvalid();},
    watch:on=>ipcRenderer.invoke('synk:office-watch',on===true),
    saveDepartment:input=>{const value=officeDepartment(input);return value?ipcRenderer.invoke('synk:office-department-save',value):officeInvalid();},
    removeDepartment:id=>officeId(id)?ipcRenderer.invoke('synk:office-department-remove',id):officeInvalid(),
    assign:(sessionId,departmentId)=>officeSession(sessionId)&&(departmentId===null||officeId(departmentId))?ipcRenderer.invoke('synk:office-session-assign',sessionId,departmentId):officeInvalid(),
    saveSettings:input=>{const value=officeSettings(input);return value?ipcRenderer.invoke('synk:office-settings-save',value):officeInvalid();},
    addRoot:()=>ipcRenderer.invoke('synk:office-roots-add'),
    removeRoot:dir=>typeof dir==='string'&&dir.length>0&&dir.length<=1024?ipcRenderer.invoke('synk:office-roots-remove',dir):officeInvalid(),
    seen:departmentId=>departmentId===null||officeId(departmentId)?ipcRenderer.invoke('synk:office-seen',departmentId):officeInvalid(),
    handoffStatus:()=>ipcRenderer.invoke('synk:office-handoff-status'),
    triggerHandoff:input=>{const value=officeHandoffInput(input);return value?ipcRenderer.invoke('synk:office-handoff-trigger',value):officeInvalid();},
    onChanged:callback=>subscribe('synk:office-changed',callback),
    // 디자인부 공동 템플릿 카탈로그를 뒤에서 새로 읽었다(열린 홈페이지 방이 판을 다시 읽는다). 값은 건너오지 않는다
    // 카탈로그를 뒤에서 새로 읽었다는 알림만 건넨다. 이벤트와 값은 넘기지 않는다(인자 0개)
    onHomepageCatalog:callback=>{if(typeof callback!=='function')throw new TypeError('A callback is required');const listener=()=>{callback();};ipcRenderer.on('synk:office-homepage-catalog',listener);return ()=>ipcRenderer.removeListener('synk:office-homepage-catalog',listener);},
  }),
  // 솔리오 기본 6(12-04): 보고 스타일 · 실행 권한 · 처음 안내 · 기능별 첫 진입 안내
  solioPrefs:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:solio-prefs-snapshot'),
    update:patch=>{const value=solioPrefsPatch(patch);return value?ipcRenderer.invoke('synk:solio-prefs-update',value):solioInvalid();},
    completeTutorial:input=>{const value=solioPrefsTutorial(input);return value?ipcRenderer.invoke('synk:solio-prefs-complete-tutorial',value):solioInvalid();},
    markFeatureSeen:featureId=>typeof featureId==='string'&&SOLIO_FEATURE_TUTORIALS.includes(featureId)?ipcRenderer.invoke('synk:solio-prefs-mark-feature',featureId):solioInvalid(),
    resetTutorials:()=>ipcRenderer.invoke('synk:solio-prefs-reset-tutorials'),
    onChanged:callback=>subscribe('synk:solio-prefs-changed',callback),
  }),
  // 솔리오 유료 9(12-04): 워크플로우 지도. 자리와 모델은 정해진 이름만 건너간다
  solioWorkflow:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:solio-workflow-snapshot'),
    setAssignment:input=>solioPlain(input)&&Object.keys(input).length===2&&SOLIO_WORKFLOW_NODES.includes(input.nodeId)&&SOLIO_WORKFLOW_MODELS.includes(input.modelId)
      ?ipcRenderer.invoke('synk:solio-workflow-set',{nodeId:input.nodeId,modelId:input.modelId}):solioInvalid(),
    applyPreset:presetId=>typeof presetId==='string'&&SOLIO_WORKFLOW_PRESETS.includes(presetId)?ipcRenderer.invoke('synk:solio-workflow-preset',presetId):solioInvalid(),
    reset:()=>ipcRenderer.invoke('synk:solio-workflow-reset'),
    onChanged:callback=>subscribe('synk:solio-workflow-changed',callback),
  }),
  // 솔리오 유료 3(12-04): 직원 특징. 부서 번호, 역할 · 금지 사항 글, MD 이름(CLAUDE.md · AGENTS.md)과 내용 · 본 지문만 건너간다. 경로는 오가지 않는다
  officeRules:Object.freeze({
    snapshot:departmentId=>officeId(departmentId)?ipcRenderer.invoke('synk:office-rules-snapshot',departmentId):solioInvalid(),
    saveDepartmentRules:input=>{const value=officeRulesDept(input);return value?ipcRenderer.invoke('synk:office-rules-save-dept',value):solioInvalid();},
    saveMarkdown:input=>{const value=officeRulesMd(input);return value?ipcRenderer.invoke('synk:office-rules-save-md',value):solioInvalid();},
    onChanged:callback=>subscribe('synk:office-rules-changed',callback),
  }),
  // 솔리오 「작업 지침 내보내기」: 미리보기와 내보내기, 마지막 폴더 열기. 폴더 경로는 오가지 않는다
  solioExport:Object.freeze({
    preview:()=>ipcRenderer.invoke('synk:solio-export-preview'),
    exportBundle:input=>{const value=exportOptions(input);return value?ipcRenderer.invoke('synk:solio-export-run',value):Promise.resolve({ok:false,code:'VALUE'});},
    openLastFolder:()=>ipcRenderer.invoke('synk:solio-export-open'),
  }),
  // 솔리오 「내 모티프」(12-07): 시작 카테고리 · 2층 나 설명서 · 7축 성격 · 원클릭 MCP 연결. 허용 칸만 다시 만들어 건네며 경로는 오가지 않는다
  solioMotif:(()=>{
    const bad=()=>Promise.resolve({ok:false,code:'VALUE'});
    const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:null;
    const str=(v,max)=>typeof v==='string'&&v.length<=max;
    const optComp=o=>o?.compartmentId===undefined?{}:['personal','company'].includes(o.compartmentId)?{compartmentId:o.compartmentId}:null;
    const COMPS=['personal','company'];
    const CATS=['routine_coach','work_chief','warm_companion','study_pacemaker','creative_mate','neutral_default'];
    const AXES=['warmth','directness_push','energy','humor','structure_accountability','analytical_depth','brevity_density'];
    const SCOPES=['global','work','routine','daily_social','study','creative'];
    const GUIDES=['work_finance','creative_leisure','study','routine_life','daily_taste','relation_values'];
    const INTENTS=['work_biz','writing_shortform','study','routine_life','relation_philosophy'];
    const HOSTS=['claude_cli','claude_desktop','codex','gemini_cli'];
    const DESTS=[...HOSTS,'card_copy'];
    // 2단계 원격 목적지(CA4 · GA8): 웹 원격 MCP 열쇠마다 목적지별 민감 동의를 따로 받는다
    const REMOTE_DEST=/^remote_mcp:(?:gemini_web|claude_web|mobile_web|custom:[A-Za-z0-9_-]{4,64})$/;
    const destOk=v=>DESTS.includes(v)||(typeof v==='string'&&REMOTE_DEST.test(v));
    const REMOTE_LABELS=['gemini_web','claude_web','mobile_web','custom'];
    // GA5: 화면 · 호스트와 같은 규칙(NFC 정규화 뒤 코드포인트 12자 이상 512자 이하)
    const pass=v=>{if(typeof v!=='string'||v.length>8192)return false;const norm=v.normalize('NFC');const cpLen=[...norm].length;return cpLen>=12&&cpLen<=512;};
    const go=(action,payload)=>ipcRenderer.invoke('synk:solio-motif-act',action,payload);
    const rebuild=(action,input)=>{
      const o=obj(input)||{};
      const comp=optComp(o);
      if(comp===null)return null;
      switch(action){
        case 'setCompartment': return COMPS.includes(o.compartmentId)?{compartmentId:o.compartmentId}:null;
        case 'selectCategory': return CATS.includes(o.categoryId)&&(o.mode===undefined||['A','B'].includes(o.mode))?{...comp,categoryId:o.categoryId,...(o.mode?{mode:o.mode}:{})}:null;
        case 'applyDirectText': return str(o.text,160)&&(o.mode===undefined||['A','B'].includes(o.mode))?{...comp,text:o.text,...(o.mode?{mode:o.mode}:{})}:null;
        case 'cancelCategorySwitch': return Number.isInteger(o.wipeEpoch)&&Number.isInteger(o.confirmSeq)&&str(o.switchId,80)?{...comp,wipeEpoch:o.wipeEpoch,confirmSeq:o.confirmSeq,switchId:o.switchId}:null;
        case 'declareCore': return str(o.slotKey,40)&&str(o.value,240)?{...comp,slotKey:o.slotKey,value:o.value}:null;
        case 'upsertOverlay': return GUIDES.includes(o.guideDomain)&&str(o.slotKey,60)&&str(o.value,240)?{...comp,guideDomain:o.guideDomain,slotKey:o.slotKey,value:o.value}:null;
        case 'deleteOverlay': return GUIDES.includes(o.guideDomain)&&str(o.slotKey,60)?{...comp,guideDomain:o.guideDomain,slotKey:o.slotKey}:null;
        case 'updatePersonaAxis': { const hasVal=o.value!==undefined; const valOk=typeof o.value==='number'&&Number.isFinite(o.value)&&o.value>=0&&o.value<=1; return SCOPES.includes(o.scope??'global')&&AXES.includes(o.axis)&&typeof o.locked==='boolean'&&(o.locked?valOk:(!hasVal||valOk))?{...comp,scope:o.scope??'global',axis:o.axis,locked:o.locked,...(hasVal?{value:o.value}:{})}:null; }
        case 'feedbackTone': return AXES.includes(o.axis)&&['up','down'].includes(o.direction)&&SCOPES.includes(o.scope??'global')?{...comp,axis:o.axis,direction:o.direction,scope:o.scope??'global'}:null;
        case 'setHonorific': return ['polite','casual'].includes(o.mode)&&typeof o.explicitUserRequest==='boolean'?{...comp,mode:o.mode,explicitUserRequest:o.explicitUserRequest}:null;
        case 'confirmWeeklyCard':
        case 'rollbackWeeklyCard': return Number.isInteger(o.wipeEpoch)&&Number.isInteger(o.confirmSeq)&&str(o.cardCheckpointId,80)?{...comp,wipeEpoch:o.wipeEpoch,confirmSeq:o.confirmSeq,cardCheckpointId:o.cardCheckpointId}:null;
        case 'answerExplore': return str(o.questionId,60)&&CATS.includes(o.framingKey)&&['optionA','optionB','skip','block'].includes(o.action)&&(o.predictedOption===undefined||str(o.predictedOption,60))?{...comp,questionId:o.questionId,framingKey:o.framingKey,action:o.action,...(o.predictedOption?{predictedOption:o.predictedOption}:{})}:null;
        case 'approveQuarantine':
        case 'rejectQuarantine': return str(o.proposalId,80)&&(o.guideDomain===undefined||GUIDES.includes(o.guideDomain))?{...comp,proposalId:o.proposalId,...(o.guideDomain?{guideDomain:o.guideDomain}:{})}:null;
        case 'deleteEvent': return str(o.eventId,80)?{...comp,eventId:o.eventId}:null;
        case 'unblockTopic': return str(o.topicPath,120)?{...comp,topicPath:o.topicPath}:null;
        case 'updateConsent': {
          const out={...comp};let has=false;
          if(typeof o.sensitiveDerivedConsent==='boolean'){out.sensitiveDerivedConsent=o.sensitiveDerivedConsent;has=true;}
          if(destOk(o.destinationId)&&typeof o.destinationConsented==='boolean'){out.destinationId=o.destinationId;out.destinationConsented=o.destinationConsented;has=true;}
          if(['unknown','minor_under_14','minor_14_18','adult'].includes(o.ageStatus)){out.ageStatus=o.ageStatus;has=true;}
          return has?out:null;
        }
        case 'confirmUnder14': return {...comp,purge:o.purge===true};
        case 'dismissUnder14':
        case 'requestWipe':
        case 'cancelWipe':
        case 'finalizeWipe':
        case 'recordCopiedCard': return {...comp};
        // 3단계 5단계 선제적 촉매: 식별자 길이 · 초안 4,000자 · 사람 직접 확인(true만) · 넘기기 사유 160자
        case 'generateCatalyst': return {...comp,...(o.maxCount===1||o.maxCount===2?{maxCount:o.maxCount}:{})};
        case 'acceptCatalyst': return str(o.proposalId,80)&&str(o.branchId,40)?{...comp,proposalId:o.proposalId,branchId:o.branchId}:null;
        case 'editCatalystDraft': return str(o.proposalId,80)&&str(o.draftId,80)&&typeof o.editedText==='string'&&o.editedText.length<=32768?{...comp,proposalId:o.proposalId,draftId:o.draftId,editedText:o.editedText}:null;
        case 'markCatalystUsed': return str(o.proposalId,80)&&str(o.draftId,80)&&o.humanConfirmed===true?{...comp,proposalId:o.proposalId,draftId:o.draftId,humanConfirmed:true}:null;
        case 'dismissCatalyst': return str(o.proposalId,80)&&(o.reason===undefined||(typeof o.reason==='string'&&o.reason.length<=160))?{...comp,proposalId:o.proposalId,...(o.reason!==undefined?{reason:o.reason}:{})}:null;
        case 'setCompanySync': return typeof o.enabled==='boolean'?{enabled:o.enabled}:null;
        case 'previewBrief': return INTENTS.includes(o.intentEnum)&&str(o.taskSummary??'',600)&&(o.destinationId===undefined||DESTS.includes(o.destinationId))?{...comp,intentEnum:o.intentEnum,taskSummary:o.taskSummary??'',...(o.destinationId?{destinationId:o.destinationId}:{})}:null;
        case 'bindMcp':
        case 'unbindMcp':
        case 'rotateToken': return HOSTS.includes(o.hostId)?{...comp,hostId:o.hostId}:null;
        case 'setCloudSync': return typeof o.enabled==='boolean'?{...comp,enabled:o.enabled}:null;
        case 'syncNow':
        case 'rotateEncryptionKey':
        case 'disableE2eSync': return {...comp};
        case 'enableE2eSync':
        case 'unlockE2eSync': return pass(o.passphrase)?{...comp,passphrase:o.passphrase}:null;
        case 'manageRemoteMcp': {
          if(o.action==='list')return {...comp,action:'list'};
          if(o.action==='issue')return REMOTE_LABELS.includes(o.label)?{...comp,action:'issue',label:o.label}:null;
          if(o.action==='revoke'){
            if(o.all===true)return {...comp,action:'revoke',all:true};
            return typeof o.tokenId==='string'&&/^[A-Za-z0-9_-]{4,64}$/.test(o.tokenId)?{...comp,action:'revoke',tokenId:o.tokenId}:null;
          }
          return null;
        }
        default: return null;
      }
    };
    return Object.freeze({
      snapshot:input=>{const o=input==null?{}:obj(input);const comp=o?optComp(o):null;return comp===null?bad():ipcRenderer.invoke('synk:solio-motif-snapshot',comp);},
      act:(action,input)=>{if(typeof action!=='string')return bad();const p=rebuild(action,input);return p?go(action,p):bad();},
      onChanged:callback=>subscribe('synk:solio-motif-changed',callback),
    });
  })(),
  // Solio Pick 1단계(WaveA_정밀계약_20261209.md 1절): 8개 채널만. 모든 호출은 { compartmentId, scopeKind, projectId? }를 싣고 정해진 칸만 새 객체로 건너간다.
  // 크기 상한을 넘거나 실제 비밀키 꼴이면 보내지 않는다(mask-icon, task-list 같은 낱말은 그대로 지나간다). 경로와 회원은 오가지 않는다
  solioPick:(()=>{
    const bad=code=>Promise.resolve({ok:false,code});
    const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:null;
    const only=(o,keys)=>!!obj(o)&&Object.keys(o).every(k=>keys.includes(k));
    const SECRET=[/(?<![A-Za-z0-9_-])sk-(?:proj-|live-|ant-)?[A-Za-z0-9]{20,}(?![A-Za-z0-9_-])/,/(?<![A-Za-z0-9_-])gh[pousr]_[A-Za-z0-9]{20,}/,/(?<![A-Za-z0-9_-])github_pat_[A-Za-z0-9_]{22,}/,/(?<![A-Za-z0-9_-])AIza[0-9A-Za-z_-]{35}/,/(?<![A-Za-z0-9_-])AKIA[0-9A-Z]{16}/,/-----BEGIN [A-Z ]*PRIVATE KEY-----/,/\bBearer\s+[A-Za-z0-9._-]{20,}/i];
    const PERSIST=/\b(?:password|passwd|api_?key|secret_?key)\s*[:=]\s*\S{8,}/i;
    const secret=v=>typeof v==='string'&&SECRET.some(re=>re.test(v));
    const PROJECT=/^[a-z0-9][a-z0-9_-]{0,47}$/;
    const DOMAINS=['design_visual','copy_tone','biz_strategy','reply_voice','shortform_hook'];
    const ATTRS={surfaceTone:['dark','light','warm','cool'],layoutStyle:['minimal','editorial','dense','split'],copyTone:['concise','warm','direct','formal'],contrastGrade:['AAA','AA','warn'],charBucket:['short','medium','long'],bulletBucket:['none','few','many'],hasLeadingNumber:['true','false']};
    const CHIPS=['clean','impact','trust','voice'];
    const RULE=/^[a-z_]{1,20}\|[A-Za-z]{1,20}\|[A-Za-z]{1,10}\|(?:adopt|avoid)$/;
    const CH={snapshot:'snapshot',startSession:'start-session',recordVote:'record-vote',applyRubricRule:'apply-rubric-rule',unlinkMotifRule:'unlink-motif-rule',toggleRubricPin:'toggle-rubric-pin',deleteRubricRule:'delete-rubric-rule',clearHistory:'clear-history'};
    const SCOPE=['compartmentId','scopeKind','projectId'];
    const scope=o=>{
      if(!['personal','company'].includes(o.compartmentId))return null;
      if(o.scopeKind==='self')return o.projectId===undefined?{compartmentId:o.compartmentId,scopeKind:'self'}:null;
      if(o.scopeKind!=='client'||typeof o.projectId!=='string'||!PROJECT.test(o.projectId)||['self','default','global'].includes(o.projectId))return null;
      return {compartmentId:o.compartmentId,scopeKind:'client',projectId:o.projectId};
    };
    const attrKey=k=>typeof k==='string'&&Object.prototype.hasOwnProperty.call(ATTRS,k);
    const attrs=a=>{if(a===undefined)return {};if(!obj(a))return null;const out={};for(const [k,v] of Object.entries(a)){if(!attrKey(k)||!ATTRS[k].includes(v))return null;out[k]=v;}return out;};
    const text=(v,max)=>v===undefined?'':typeof v==='string'&&v.length<=max?v:null;
    const candidates=list=>{
      if(!Array.isArray(list))return 'VALUE';
      if(list.length<2)return 'TOO_FEW';
      if(list.length>16)return 'TOO_MANY';
      let total=0;const out=[],ids=new Set();
      for(const c of list){
        if(!only(c,['id','title','revealLabel','kind','content','attrs']))return 'VALUE';
        const title=text(c.title,120),revealLabel=text(c.revealLabel,120),a=attrs(c.attrs);
        if(typeof c.id!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(c.id)||ids.has(c.id)||!['text','html','palette'].includes(c.kind)||typeof c.content!=='string'||!c.content.trim()||c.content.length>200000||title===null||revealLabel===null||!a)return 'VALUE';
        if(secret(c.content)||secret(title)||secret(revealLabel)||PERSIST.test(title)||PERSIST.test(revealLabel))return 'SECRET_DETECTED';
        ids.add(c.id);total+=c.content.length;
        out.push({id:c.id,title,revealLabel,kind:c.kind,content:c.content,attrs:a});
      }
      return total>1600000?'VALUE':out;
    };
    const build=(action,input)=>{
      const o=obj(input);
      if(!o)return {code:'VALUE'};
      // projectId의 비밀값 꼴은 스코프 문법이 맞든 틀리든 먼저 막는다(sk-와 소문자 24자처럼 두 꼴에 함께 맞는 값도 건너가지 않는다)
      if(typeof o.projectId==='string'&&(secret(o.projectId)||PERSIST.test(o.projectId)))return {code:'SECRET_DETECTED'};
      const sc=scope(o);
      if(!sc)return {code:'VALUE'};
      const extra=keys=>only(o,[...SCOPE,...keys]);
      switch(action){
        case 'snapshot':case 'clearHistory':return extra([])?{payload:sc}:{code:'VALUE'};
        case 'startSession':{
          if(!extra(['domain','candidates'])||!DOMAINS.includes(o.domain))return {code:'VALUE'};
          const list=candidates(o.candidates);
          return typeof list==='string'?{code:list}:{payload:{...sc,domain:o.domain,candidates:list}};
        }
        case 'recordVote':{
          const chip=o.reasonChip===undefined?null:o.reasonChip;
          return extra(['sessionId','matchId','outcome','reasonChip'])&&typeof o.sessionId==='string'&&/^[a-f0-9]{24}$/.test(o.sessionId)&&typeof o.matchId==='string'&&/^m[0-9]{1,3}$/.test(o.matchId)
            &&['left','right','both_bad'].includes(o.outcome)&&(chip===null||CHIPS.includes(chip))?{payload:{...sc,sessionId:o.sessionId,matchId:o.matchId,outcome:o.outcome,reasonChip:chip}}:{code:'VALUE'};
        }
        case 'applyRubricRule':
          return extra(['domain','attrKey','attrValue','polarity','motif'])&&DOMAINS.includes(o.domain)&&attrKey(o.attrKey)&&typeof o.attrValue==='string'&&ATTRS[o.attrKey].includes(o.attrValue)&&['adopt','avoid'].includes(o.polarity)&&(o.motif===undefined||typeof o.motif==='boolean')
            ?{payload:{...sc,domain:o.domain,attrKey:o.attrKey,attrValue:o.attrValue,polarity:o.polarity,...(o.motif!==undefined?{motif:o.motif}:{})}}:{code:'VALUE'};
        case 'unlinkMotifRule':case 'deleteRubricRule':
          return extra(['key'])&&typeof o.key==='string'&&RULE.test(o.key)?{payload:{...sc,key:o.key}}:{code:'VALUE'};
        case 'toggleRubricPin':
          return extra(['key','pinned'])&&typeof o.key==='string'&&RULE.test(o.key)&&typeof o.pinned==='boolean'?{payload:{...sc,key:o.key,pinned:o.pinned}}:{code:'VALUE'};
        default:return {code:'VALUE'};
      }
    };
    const go=(action,input)=>{const r=build(action,input);return r.code?bad(r.code):ipcRenderer.invoke('synk:solio-pick-'+CH[action],r.payload);};
    return Object.freeze(Object.fromEntries(Object.keys(CH).map(action=>[action,input=>go(action,input)])));
  })(),
  // 저녁달(12-25): 하루 기록과 받아쓰기. 정해진 칸만 새 객체로 건너간다. 약속은 치프의 일정 창구(solioChief.agenda)로 적는다. 하루 말의 길이는 본체가 재고(LONG) 여기서는 터무니없는 것만 막는다
  solioMoon:(()=>{
    const KEYS={open:[],write:['day','say','letters'],answered:['day','n'],arm:[],hear:['pcm'],ear:[],hush:[]};
    const go=(action,input)=>{
      const v={action,compartment:'company'};
      for(const k of KEYS[action])if(input?.[k]!==undefined)v[k]=input[k];
      if(v.day!==undefined&&!/^\d{4}-\d\d-\d\d$/.test(String(v.day))||v.say!==undefined&&(typeof v.say!=='string'||v.say.length>60000)||v.letters!==undefined&&!Array.isArray(v.letters)||v.n!==undefined&&!Number.isSafeInteger(v.n))return solioInvalid();
      return ipcRenderer.invoke('synk:solio-moon',v);
    };
    return Object.freeze(Object.fromEntries(Object.keys(KEYS).map(action=>[action,input=>go(action,input)])));
  })(),
  // 솔리오 치프 1단계(12-08): 9개 채널만. 호출 칸(compartment)을 늘 받고, 정해진 칸만 새 객체로 건너간다. 경로는 오가지 않는다
  solioChief:(()=>{
    const bad=()=>Promise.resolve({ok:false,code:'VALUE'});
    const COMPS=['personal','company'];
    const RID=/^[A-Za-z0-9_-]{8,80}$/,RUN=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,STEP=/^[A-Za-z0-9_-]{1,32}$/;
    const TEMPLATES=['ch-morning-triage','ch-inquiry-draft','ch-research-brief','ch-brand-homepage','ch-mail-brief'];
    const pick=(input,keys)=>{
      if(!input||typeof input!=='object'||Array.isArray(input)||!COMPS.includes(input.compartment))return null;
      const out={compartment:input.compartment};
      for(const k of keys)if(input[k]!==undefined)out[k]=input[k];
      // 정규식 앞에서 글자인지부터 본다(['s1'] 같은 한 칸 배열이 글자로 바뀌어 지나가지 않게)
      for(const k of ['requestId','runId','roomSessionId'])if(out[k]!==undefined&&typeof out[k]!=='string')return null;
      if(out.stepId!==undefined&&out.stepId!==null&&typeof out.stepId!=='string')return null;
      if(out.requestId!==undefined&&!RID.test(out.requestId))return null;
      if(out.runId!==undefined&&!RUN.test(out.runId))return null;
      if(out.stepId!==undefined&&out.stepId!==null&&!STEP.test(out.stepId))return null;
      if(out.planVersion!==undefined&&!Number.isSafeInteger(out.planVersion))return null;
      return out;
    };
    const go=(input,keys,ok,send)=>{const v=pick(input,keys);return v&&ok(v)?send(v):bad();};
    // 빠른 시작에서 고른 부서 {기능 이름: 부서 id}: 빠른 시작일 때만 받고, 고른 값만 새 객체에 옮겨 보낸다
    const pickOk=v=>{
      const p=v.departmentPick;
      if(p===undefined||p===null){delete v.departmentPick;return true;}
      if(!TEMPLATES.includes(v.template)||!p||typeof p!=='object'||Array.isArray(p))return false;
      const keys=Object.keys(p);
      if(keys.length>9)return false;
      const out={};
      for(const k of keys){const id=p[k];if(!/^[a-z][a-z-]{0,31}$/.test(k)||typeof id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(id))return false;out[k]=id;}
      v.departmentPick=out;
      return true;
    };
    return Object.freeze({
      agenda:input=>{
        if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.action!=='string')return bad();
        if(input.action==='today'){
          const v={action:'today',compartment:'company'};
          return ipcRenderer.invoke('synk:solio-chief-agenda',v);
        }
        if(!COMPS.includes(input.compartment)||!['list','parse','voice','stopVoice','preview','save','cancel','restore','result','allow','step','settings','testNotification','connect','stopConnect','disconnect','refresh','export','removeCopy'].includes(input.action))return bad();
        const v={};
        for(const key of ['action','compartment','session','revision','id','title','start','minutes','before','after','notes','text','settings','key','done','result','write','allowOverlap'])if(input[key]!==undefined)v[key]=input[key];
        return ipcRenderer.invoke('synk:solio-chief-agenda',v);
      },
      snapshot:input=>go(input,['reason','roomSessionId','requestId'],v=>v.reason===undefined||['enter_room','poll','refresh'].includes(v.reason),v=>ipcRenderer.invoke('synk:solio-chief-snapshot',v)),
      plan:input=>go(input,['goal','template','departmentPick','requestId'],v=>(v.goal===undefined||(typeof v.goal==='string'&&v.goal.length<=4000))&&(v.template===undefined||v.template===null||TEMPLATES.includes(v.template))&&pickOk(v),v=>ipcRenderer.invoke('synk:solio-chief-plan',v)),
      approvePlan:input=>go(input,['runId','planVersion','requestId'],()=>true,v=>ipcRenderer.invoke('synk:solio-chief-approve-plan',v)),
      decideGate:input=>go(input,['runId','stepId','approvalToken','decision','planVersion','requestId'],v=>['approve','skip'].includes(v.decision)&&typeof v.approvalToken==='string'&&v.approvalToken.length<=200,v=>ipcRenderer.invoke('synk:solio-chief-decide-gate',v)),
      acknowledgeOutcome:input=>go(input,['runId','stepId','requestId'],()=>true,v=>ipcRenderer.invoke('synk:solio-chief-acknowledge-outcome',v)),
      cancel:input=>go(input,['runId','requestId'],()=>true,v=>ipcRenderer.invoke('synk:solio-chief-cancel',v)),
      recordReviewMetrics:input=>go(input,['runId','event','humanEditMinutes','requestId'],v=>['opened_artifact','adopted_without_edit','edited'].includes(v.event)&&(v.humanEditMinutes===undefined||(typeof v.humanEditMinutes==='number'&&Number.isFinite(v.humanEditMinutes))),v=>ipcRenderer.invoke('synk:solio-chief-record-review-metrics',v)),
      exportBenchmarkDraft:input=>go(input,['runId','requestId'],()=>true,v=>ipcRenderer.invoke('synk:solio-chief-export-benchmark-draft',v)),
      wipe:input=>go(input,['scope','confirmToken','requestId'],v=>['compartment','member'].includes(v.scope)&&typeof v.confirmToken==='string'&&v.confirmToken.length<=2000,v=>ipcRenderer.invoke('synk:solio-chief-wipe',v)),
      onProgress:callback=>subscribe('synk:solio-chief-progress',callback),
    });
  })(),
  // 가게 숏폼 제작 1단계(12-08): 11개 채널 + 진행 알림 + 미디어 읽기. 파일 경로는 오가지 않는다(가게 번호 · 자료 번호 · 실행 번호만 건너간다)
  solioShortform:(()=>{
    const bad=()=>Promise.resolve({ok:false,code:'VALUE'});
    const SID=/^[a-f0-9]{16}$/,ID=/^[a-z0-9]{8,32}$/,RID=/^[A-Za-z0-9_-]{8,80}$/,SHA=/^[a-f0-9]{64}$/;
    const KINDS=['mascot','store_photo','bgm'],PRESETS=['sf-cafe-15s','sf-lunch-15s','sf-event-15s'];
    const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
    /* 고르기 칸(가게 번호 · 배경음 · 가게 색 · 만드는 방식 · 실행 · 자료 번호)은 본체와 같게 null(없음)도 받는다 */
    const NULLABLE=['storeId','runId','assetId','bgmAssetId','adapter'];
    /* 안쪽 묶음(선언 · 사실 · 가게 · 고친 글자)은 정해진 열쇠의 글자 · 참거짓 · 숫자만 새 객체로 옮긴다 */
    const flat=(v,keys,max=600,nullable=[])=>{if(!plain(v)||!Object.keys(v).every(k=>keys.includes(k)))return null;const out={};for(const k of keys){const x=v[k];if(x===undefined)continue;if(x===null&&nullable.includes(k)){out[k]=null;continue;}if(!(typeof x==='string'&&x.length<=max)&&typeof x!=='boolean'&&!(typeof x==='number'&&Number.isFinite(x)))return null;out[k]=x;}return out;};
    const edits=v=>{if(!plain(v)||!Object.keys(v).every(k=>['captions','accent','lastPhrase'].includes(k)))return null;const out={};if(v.captions!==undefined){const c=flat(v.captions,['0','1','2','3','4','5'],200);if(!c)return null;out.captions=c;}for(const k of ['accent','lastPhrase'])if(v[k]!==undefined){if(typeof v[k]!=='string'||v[k].length>200)return null;out[k]=v[k];}return out;};
    const pick=(input,keys)=>{
      if(!plain(input)||!Object.keys(input).every(k=>keys.includes(k)))return null;
      const out={};
      for(const k of keys)if(input[k]!==undefined)out[k]=input[k];
      for(const k of ['storeId','runId','assetId','bgmAssetId','requestId','roomSessionId','confirmToken','mp4Sha256','kind','scope','reason','preset','brief','adapter'])if(out[k]!==undefined&&!(out[k]===null&&NULLABLE.includes(k))&&typeof out[k]!=='string')return null;
      if(out.storeId!==undefined&&out.storeId!==null&&!SID.test(out.storeId))return null;
      for(const k of ['runId','assetId','bgmAssetId'])if(out[k]!==undefined&&out[k]!==null&&!ID.test(out[k]))return null;
      if(out.requestId!==undefined&&!RID.test(out.requestId))return null;
      if(out.mp4Sha256!==undefined&&!SHA.test(out.mp4Sha256))return null;
      if(out.confirmToken!==undefined&&out.confirmToken.length>2000)return null;
      for(const k of ['expectedVersion','baseVersion','version'])if(out[k]!==undefined&&!Number.isSafeInteger(out[k]))return null;
      if(out.declaration!==undefined&&!(out.declaration=flat(out.declaration,['rightsConfirmed','aiGenerated','assetStyle','containsHumanFace','realistic','mascotName'],60,['assetStyle','mascotName','containsHumanFace','realistic'])))return null;
      if(out.facts!==undefined&&!(out.facts=flat(out.facts,['menuName','price','feature'],60)))return null;
      if(out.brand!==undefined&&out.brand!==null&&!(out.brand=flat(out.brand,['brandName','primary','secondary'],80)))return null;
      if(out.edits!==undefined&&!(out.edits=edits(out.edits)))return null;
      return out;
    };
    const go=(input,keys,ok,send)=>{const v=pick(input,keys);return v&&ok(v)?send(v):bad();};
    return Object.freeze({
      snapshot:input=>go(input??{},['storeId','reason','roomSessionId','requestId'],v=>v.reason===undefined||['enter_room','poll','refresh'].includes(v.reason),v=>ipcRenderer.invoke('synk:solio-shortform-snapshot',v)),
      saveAsset:input=>go(input,['storeId','kind','declaration','requestId'],v=>KINDS.includes(v.kind)&&!!v.declaration,v=>ipcRenderer.invoke('synk:solio-shortform-save-asset',v)),
      deleteAsset:input=>go(input,['storeId','kind','assetId','expectedVersion','confirmToken','requestId'],v=>KINDS.includes(v.kind),v=>ipcRenderer.invoke('synk:solio-shortform-delete-asset',v)),
      plan:input=>go(input,['storeId','preset','brief','facts','brand','useAiCopy','bgmAssetId','adapter','requestId'],v=>PRESETS.includes(v.preset)&&typeof v.brief==='string'&&v.brief.length<=1200&&!!v.facts&&(v.useAiCopy===undefined||typeof v.useAiCopy==='boolean'),v=>ipcRenderer.invoke('synk:solio-shortform-plan',v)),
      render:input=>go(input,['storeId','runId','requestId'],()=>true,v=>ipcRenderer.invoke('synk:solio-shortform-render',v)),
      reviseText:input=>go(input,['storeId','runId','baseVersion','edits','activeEditSeconds','requestId'],v=>!!v.edits&&(v.activeEditSeconds===undefined||(typeof v.activeEditSeconds==='number'&&Number.isFinite(v.activeEditSeconds))),v=>ipcRenderer.invoke('synk:solio-shortform-revise-text',v)),
      confirmPlatformAiDisclosure:input=>go(input,['storeId','runId','version','mp4Sha256','requestId'],()=>true,v=>ipcRenderer.invoke('synk:solio-shortform-confirm-platform-ai-disclosure',v)),
      exportVideo:input=>go(input,['storeId','runId','version','requestId'],()=>true,v=>ipcRenderer.invoke('synk:solio-shortform-export-video',v)),
      exportBenchmarkDraft:input=>go(input,['storeId','runId','requestId'],()=>true,v=>ipcRenderer.invoke('synk:solio-shortform-export-benchmark-draft',v)),
      cancel:input=>go(input,['storeId','runId','requestId'],()=>true,v=>ipcRenderer.invoke('synk:solio-shortform-cancel',v)),
      wipe:input=>go(input,['storeId','scope','confirmToken','requestId'],v=>['store','member'].includes(v.scope)&&typeof v.confirmToken==='string',v=>ipcRenderer.invoke('synk:solio-shortform-wipe',v)),
      dismissNotice:input=>go(input,['storeId','noticeId','requestId'],v=>typeof v.noticeId==='string'&&/^[a-f0-9]{16}$/.test(v.noticeId),v=>ipcRenderer.invoke('synk:solio-shortform-dismiss-notice',v)),
      media:input=>go(input,['storeId','runId','kind','assetId'],v=>['video','strip','asset'].includes(v.kind),v=>ipcRenderer.invoke('synk:solio-shortform-media',v)),
      onProgress:callback=>subscribe('synk:solio-shortform-progress',callback),
    });
  })(),
  // 솔리오 「PC 점검」(보안 · 시작 프로그램): 읽기만 하고, 고칠 곳은 정해진 설정 화면만 연다
  pcAudit:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:pc-audit-snapshot'),
    run:input=>{const scope=input&&typeof input==='object'?input.scope??'all':'all';return PC_AUDIT_SCOPES.includes(scope)?ipcRenderer.invoke('synk:pc-audit-run',{scope}):Promise.resolve({ok:false,code:'VALUE'});},
    openSetting:key=>PC_AUDIT_SETTINGS.includes(key)?ipcRenderer.invoke('synk:pc-audit-open-setting',key):Promise.resolve({ok:false,code:'VALUE'}),
    onChanged:callback=>subscribe('synk:pc-audit-changed',callback),
  }),
  // 솔리오 점검실 원클릭(12-07): AI 도구 연결 · PC 위생 점검과 사무실 최신화. 범위와 대상은 정해진 이름만 건너간다
  oneclickInspect:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:oneclick-inspect-snapshot'),
    run:input=>{const scope=input===undefined?'all':solioPlain(input)?input.scope??'all':null;return ONECLICK_SCOPES.includes(scope)?ipcRenderer.invoke('synk:oneclick-inspect-run',{scope}):solioInvalid();},
    refreshOffice:input=>solioPlain(input)&&ONECLICK_TARGETS.includes(input.target)?ipcRenderer.invoke('synk:oneclick-refresh-office',{target:input.target}):solioInvalid(),
    onChanged:callback=>subscribe('synk:oneclick-inspect-changed',callback),
  }),
  // 솔리오 사무실 원클릭(12-07): 내 사이트와 공개 링크 생존 점검. 주소와 이름, 안전한 번호만 건너간다
  solioOps:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('synk:solio-ops-snapshot'),
    onChanged:callback=>subscribe('synk:solio-ops-changed',callback),
    run:input=>{
      if(solioPlain(input)&&input.action==='reply'){const value=solioReplyInput(input);return value?ipcRenderer.invoke('synk:solio-ops-run',value):solioInvalid();}
      if(solioPlain(input)&&input.action==='copied'){
        if(typeof input.on==='boolean')return ipcRenderer.invoke('synk:solio-ops-run',{action:'copied',on:input.on});
        const seen=Array.isArray(input.seen)&&input.seen.length<=24&&input.seen.every(p=>typeof p==='string'&&/^[0-9a-z]{1,16}$/.test(p))?[...input.seen]:null;
        return seen?ipcRenderer.invoke('synk:solio-ops-run',{action:'copied',seen}):solioInvalid();
      }
      if(!solioPlain(input)||typeof input.revision!=='string'||!/^[0-9a-f]{24}$/.test(input.revision))return solioInvalid();
      const {action,revision,id,choice,month,kinds,name}=input;
      if(action==='studio'){
        const payload=input.payload;
        if(typeof payload!=='string'||payload.length>8*1024*1024+128)return solioInvalid();
        return ipcRenderer.invoke('synk:solio-ops-run',{action,revision,payload});
      }
      if(!['setup','connect','open','disconnect','month','export','choose','saveRecipe','runRecipe','removeRecipe'].includes(action))return solioInvalid();
      const value={action,revision};
      if(['choose','export','runRecipe','removeRecipe'].includes(action)){
        if(typeof id!=='string'||!/^[-a-zA-Z0-9_.]{1,100}$/.test(id))return solioInvalid();
        value.id=id;
      }
      if(action==='choose'){
        if(typeof choice!=='string'||!/^[-a-zA-Z0-9_]{1,40}$/.test(choice))return solioInvalid();
        value.choice=choice;
      }
      if(action==='month'){
        if(typeof month!=='string'||!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month))return solioInvalid();
        value.month=month;
      }
      if(action==='saveRecipe'){
        if(!Array.isArray(kinds)||!kinds.length||kinds.length>8||!kinds.every(k=>['lead','balance','shop','delivery','tax','wait','faq','work'].includes(k))||
          typeof name!=='string'||!name.trim()||name.length>32)return solioInvalid();
        value.kinds=kinds.slice();value.name=name;
      }
      return ipcRenderer.invoke('synk:solio-ops-run',value);
    }
  }),
  onAuthChanged:callback=>{if(typeof callback!=='function')throw new TypeError('A callback is required');const listener=(_event,status)=>callback(status);ipcRenderer.on('synk:auth-changed',listener);return ()=>ipcRenderer.removeListener('synk:auth-changed',listener);},
  onClientsChanged:callback=>subscribe('synk:clients-changed',callback),
  onClientProgress:callback=>subscribe('synk:client-progress',callback),
  onWindowStateChanged:callback=>subscribe('synk:window-state-changed',callback),
  onOpenView:callback=>subscribe('synk:open-view',callback),
}));
function subscribe(channel,callback){if(typeof callback!=='function')throw new TypeError('A callback is required');const listener=(_event,value)=>callback(value);ipcRenderer.on(channel,listener);return ()=>ipcRenderer.removeListener(channel,listener);}

