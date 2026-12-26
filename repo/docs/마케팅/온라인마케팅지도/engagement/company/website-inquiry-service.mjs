import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {WEBSITE_INQUIRY_FORM_ID} from './website-inquiry-google.mjs';
import {websiteInquiryRegistration,summarizeWebsiteRegistrations,launchPlan} from './website-inquiry-registration.mjs';
import {eraseSolioFeedbackShots,pruneSolioFeedbackSends,readSolioFeedbackShot,receiveSolioFeedback,solioFeedbackRowId,SOLIO_FEEDBACK_SOURCE} from './solio-feedback.mjs';
import {DEPARTMENT_DRAFTS,FAQ_DRAFTS,websiteReceiptStatus} from './cs-triage.mjs';
import {directInquiryCandidate,directRetentionPeriod,eligibleFact,formInquiryCandidate,formInquiryChannel,funnelPeriod,funnelSummary,mergeSalesCounts,salesContribution,normalizeSalesOutcome,salesOutcomeView} from './website-inquiry-funnel.mjs';

const ROWS='websiteInquiries',STATE='websiteInquiryState',CONFIG='websiteInquiryConfig',ERASED='websiteInquiryErasures',FINALIZED='websiteInquiryFinalCounts',LEGACY_PENDING='websiteInquiryHistoricalUnconfirmed',CONFIRM_MINUTES=10;
const CONFIRMED_RIGHTS_REASON='담당자가 원문을 확인하고 개인정보 권리 요청으로 분류했어요.';
const fail=(code,message,status=400)=>Object.assign(new Error(message),{code,status});
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const iso=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const STATES=new Set(['new','reviewing','replied','closed']);
const CATEGORIES=[
  {id:'lab',selected:'LAB · 한국어 교육',label:'한국어 교육',next:'학습 목표 · 지금 수준 · 원하는 수업 방식을 보고 초안을 다듬어요.',draft:'한국어 교육 문의를 남겨 주셔서 감사합니다. 원하시는 학습 목표, 현재 한국어 수준, 수업이나 프로그램 이용 희망 방식을 알려 주시면 안내를 준비하는 데 도움이 됩니다.'},
  {id:'shift-lecture',selected:'SHIFT · 학교·기업·기관 AI 강의',label:'학교·기업·기관 AI 강의',next:'강의 대상 · 주제 · 원하는 일정과 시간을 보고 초안을 다듬어요.',draft:'AI 강의 문의를 남겨 주셔서 감사합니다. 강의 대상, 원하시는 주제와 일정, 시간을 확인해 안내를 준비하겠습니다.'},
  {id:'shift-agency',selected:'SHIFT · AI 강사·진로 강사 에이전시',label:'AI 강사·진로 강사 에이전시',next:'강사 요청 분야 · 대상 · 일정 · 지역을 보고 초안을 다듬어요.',draft:'강사 연결 문의를 남겨 주셔서 감사합니다. 요청하신 분야, 대상, 일정과 지역을 확인해 안내를 준비하겠습니다.'},
  {id:'shift-automation',selected:'SHIFT · AI 업무 자동화',label:'AI 업무 자동화',next:'반복하는 업무 · 지금 쓰는 도구 · 원하는 결과를 보고 초안을 다듬어요.',draft:'AI 업무 자동화 문의를 남겨 주셔서 감사합니다. 반복하는 업무와 지금 쓰는 도구, 원하시는 결과를 확인해 안내를 준비하겠습니다.'},
  {id:'path-career',selected:'PATH · 유학·취업 연계',aliases:['SHIFT · 유학·취업 연계'],label:'유학·취업 연계',next:'관심 과정 · 나라 · 원하는 시기를 보고, 확정된 안내만 초안에 넣어요.',draft:'유학·취업 연계에 관해 문의해 주셔서 감사합니다. 관심 있는 과정이나 국가, 희망 시기를 알려 주시면 확인 가능한 안내를 준비하겠습니다.'},
  {id:'shift-business',selected:'SHIFT · 기관 강의·기업 컨설팅·브랜딩',label:'SHIFT · 기존 기관·기업 문의',next:'이전 문의 유형이에요. 원문에서 강의 · 컨설팅 · 브랜딩 가운데 어떤 요청인지 먼저 확인해요.',draft:'협업 문의를 남겨 주셔서 감사합니다. 진행 목적, 대상, 희망 일정과 범위를 알려 주시면 요청에 맞는 진행 가능 여부를 확인하겠습니다.'},
  {id:'pulse',selected:'PULSE · 제작 협업·작품 이용·광고',label:'제작·작품 이용',next:'제작물 · 이용 범위 · 매체 · 일정을 보고 권리와 견적을 정해요.',draft:'제작·작품 이용에 관해 문의해 주셔서 감사합니다. 원하시는 제작물 또는 작품, 이용 매체와 범위, 희망 일정을 알려 주시면 확인 후 안내하겠습니다.'},
  {id:'release',selected:'출시 소식 문의',label:'출시 소식',next:'관심 제품과 연락받고 싶은 까닭을 봐요. 홍보 목록에 저절로 넣지 않아요.',draft:'출시 소식에 관심을 보내 주셔서 감사합니다. 소식을 받고 싶은 제품을 알려 주시면, 요청하신 내용에 대해 확인 가능한 사항을 안내하겠습니다.'},
  // SYNK 2.0 6부서 문의 유형(12-07). 위의 구 유형과 aliases는 예전 응답을 그대로 읽게 남긴다.
  {id:'artist',selected:'아티스트 · 캐릭터·버추얼 IP·굿즈',label:'아티스트',next:'관심 캐릭터나 IP · 협업 형태 · 일정을 보고 초안을 다듬어요.',draft:DEPARTMENT_DRAFTS.ARTIST},
  {id:'contents',selected:'콘텐츠 · 패러디 숏폼·웹드라마·채널 협업',label:'콘텐츠',next:'콘텐츠 형식 · 채널 · 일정을 보고 초안을 다듬어요.',draft:DEPARTMENT_DRAFTS.CONTENTS},
  {id:'academy',selected:'아카데미 · 한국어·AI 실무 교육',label:'아카데미',next:'교육 대상 · 인원 · 주제 · 일정을 보고 초안을 다듬어요.',draft:DEPARTMENT_DRAFTS.ACADEMY},
  {id:'life',selected:'라이프 · 유학·취업·정착',label:'라이프',next:'관심 과정 · 희망 시기를 보고, 확정된 안내만 초안에 넣어요.',draft:DEPARTMENT_DRAFTS.LIFE},
  {id:'marketing',selected:'마케팅 · 광고·브랜딩·자동화',label:'마케팅',next:'업종 · 목적 · 원하는 결과물과 일정을 보고 초안을 다듬어요.',draft:DEPARTMENT_DRAFTS.MARKETING},
  {id:'shift',selected:'SHIFT · 솔리오·모티프·AI 도구',label:'SHIFT',next:'쓰는 환경 · 겪은 상황 · 원하는 결과를 보고 초안을 다듬어요.',draft:DEPARTMENT_DRAFTS.SHIFT},
];
function text(value,label,max){
  if(typeof value!=='string'||!value.trim()||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))throw fail('INQUIRY_INVALID',label+' 칸이 비었거나 형식이 맞지 않아요. Google 원본에서 그 응답을 봐 주세요.');
  return value.trim();
}
function normalize(input){
  const email=text(input.email,'답변 이메일',254);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!iso(input.createdAt)||!iso(input.submittedAt))throw fail('INQUIRY_INVALID','문의의 답변 이메일이나 접수 시각 형식이 맞지 않아요. Google 원본에서 그 응답을 봐 주세요.');
  const consent=text(input.consent,'개인정보 동의',1000);
  if(consent!=='위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.')throw fail('INQUIRY_CONSENT_CHANGED','개인정보 동의 답변이 양식의 동의 문장과 달라 수집을 멈췄어요. 문의 양식의 동의 문장이 바뀌었는지 봐 주세요.',409);
  const responseId=text(input.responseId,'응답 번호',200);
  if(!/^[\w-]+$/.test(responseId))throw fail('INQUIRY_INVALID','응답 번호 형식이 맞지 않아요. Google 원본에서 그 응답을 봐 주세요.');
  return {responseId,email,type:text(input.type,'문의 유형',200),message:text(input.message,'문의 내용',16000),consent,
    createdAt:new Date(input.createdAt).toISOString(),submittedAt:new Date(input.submittedAt).toISOString(),
    ...(formInquiryChannel(input.receivedChannel)?{receivedChannel:input.receivedChannel}:{})};
}
// This is an inbox reply hint only. Never derive a marketing decision from it.
// Only an entire direct request receives the rights-specific draft. Ambiguous
// references to personal data/rights get a neutral draft for human review.
function rightsHint(message){
  const text=String(message||'').trim();
  const hasSubject=/(?:정보|연락처|이메일|전화번호|이름|동의)/u.test(text);
  const hasAction=/(?:삭제|지워|철회|파기|열람|중단|취소)/u.test(text);
  // Detect sensitive content across the full message, including wrapped lines,
  // e-mail addresses and quoted examples. Only a standalone request is direct.
  const entire=text.replace(/\s+/gu,' ').replace(/[.!。！]+$/u,'').trim();
  const direct=/^(?:(?:이제|그리고|부디)\s+)?(?:(?:제|내|저의|본인의)\s*)?(?:개인\s*정보(?:\s*(?:수집|이용)(?:[·ㆍ\s]*(?:및|이용|수집))*\s*동의)?|정보|연락처|이메일(?:\s*주소)?|전화번호|이름|(?:마케팅|광고)\s*(?:수신\s*)?동의|동의)(?:를|을|는|은)?\s*(?:좀\s*)?(?:(?:삭제|철회|파기|열람|중단)(?:를|을)?\s*(?:해\s*(?:주세요|주십시오|줘요|줘)|요청(?:합니다|드려요|드립니다)?|부탁(?:합니다|드립니다|해요)|합니다|하고\s*(?:싶어요|싶습니다))|지워\s*(?:주세요|주십시오|줘요|줘))$/u;
  return {direct:direct.test(entire),review:hasSubject&&hasAction};
}
import {internalCheck,inquiryKind,inquiryLanguage,isShopSheet,sheetRightsRequest,textLanguage} from './inquiry-routing.mjs';

export function classifyWebsiteInquiry(input,{confirmedPrivacy=false}={}){
  const category=CATEGORIES.find(row=>row.selected===input.type||row.aliases?.includes(input.type));
  // Preserve the inbox's existing reply classification. Marketing eligibility has its own human review.
  // 가게 한 장(synk.im/ai/owners/sheet/)에는 「가게 이름」과 「당일 취소」가 늘 함께 있다. 보낸 분이 자기 정보를 두고 하는 말만 확인 대기로 둔다.
  const sheet=isShopSheet(input.message);
  const hint=sheet?{direct:false,review:sheetRightsRequest(input.message)}:rightsHint(input.message);
  const privacy=confirmedPrivacy||hint.direct;
  const test=internalCheck(input);
  if(test)return {category:'test',label:'합성 기능 점검',reason:'문의 내용에 기능 점검 표식이 있어요.',nextAction:'기능 점검 응답이라 고객 문의와 실적에서 빠져요.',draft:'',isTest:true};
  if(privacy)return {category:'privacy',label:'개인정보 요청',reason:confirmedPrivacy?CONFIRMED_RIGHTS_REASON:'문의 내용에 개인정보 삭제 · 열람이나 동의 철회 표현이 있어요. 원문을 직접 읽어 봐야 해요.',nextAction:'원문에서 요청 범위와 본인 확인 방법을 보고 답을 정해요. 자동으로 지우거나 답하지 않아요.',draft:'개인정보 관련 요청을 보내 주셔서 감사합니다. 요청 범위와 필요한 확인 절차를 검토한 뒤 안내드리겠습니다.',isTest:false};
  if(hint.review)return {category:'other',reviewNeeded:true,label:'문의 내용 확인',reason:'개인정보나 연락 처리에 관한 내용이 있어요. 담당자가 원문을 확인해요.',nextAction:'기능 문의인지 권리 요청인지 원문을 읽고 답변을 정해요.',draft:'문의해 주셔서 감사합니다. 말씀해 주신 내용을 확인한 뒤 안내드리겠습니다.',isTest:false};
  if(sheet)return {category:category?.id||'other',label:'오늘 세 가지',reason:'가게 이야기를 적어 보내고 문의 답장 셋, 15초 광고 대본, 소개 한 줄을 부탁했어요.',nextAction:'승인함에 올라온 초안을 읽고, 가게가 적지 않은 약속이 섞이지 않았으면 보내요.',draft:'',isTest:false};
  if(!category)return {category:'other',label:'분류 확인',reason:'등록된 문의 유형과 맞지 않아요. 직접 읽고 분류해야 해요.',nextAction:'원문과 고른 유형을 읽고 초안을 써요.',draft:'문의해 주셔서 감사합니다. 보내 주신 내용을 확인한 뒤 안내드리겠습니다.',isTest:false};
  const registration=websiteInquiryRegistration(input);
  if(registration)return {category:category.id,label:registration.label+' 관심 등록',reason:'관심 등록 페이지의 표식과 문의 유형이 맞아요.',nextAction:registration.waitlistOnly?'대기 명단에 모아 두어요. 확인 메일은 따로 보내지 않아요.':registration.resubmitted?'다시 등록한 응답이에요. 앞 등록과 같은 분인지 원문을 확인해요. 자동으로 합치거나 지우지 않아요.':'등록에 적힌 내용이나 질문을 읽고 필요한 답장만 검토해요.',draft:'',isTest:false};
  return {category:category.id,label:category.label,reason:'문의 양식에서 「'+input.type+'」 유형을 직접 골랐어요.',nextAction:category.next,draft:category.draft,isTest:false};
}
// 10-21 관리자 화면 글을 해요체로 바꾸기 전에 저장된 분류 글(근거 · 다음 할 일)은 보일 때만 새 글로 바꾼다. 분류(category · isTest)와 고객용 초안은 저장된 그대로다.
const CLASSIFICATION_COPY_20261021=new Map([["학습 목표·현재 수준·희망 방식을 확인하고 답변을 검토해 주세요.", "학습 목표 · 지금 수준 · 원하는 수업 방식을 보고 초안을 다듬어요."], ["협업 목적·대상·희망 일정·범위를 확인하고 답변을 검토해 주세요.", "협업 목적 · 대상 · 원하는 일정 · 범위를 보고 초안을 다듬어요."], ["관심 과정·국가·희망 시기를 확인하고 확정된 안내만 답변에 넣어 주세요.", "관심 과정 · 나라 · 원하는 시기를 보고, 확정된 안내만 초안에 넣어요."], ["제작물·이용 범위·매체·일정 확인 후 권리와 견적을 검토해 주세요.", "제작물 · 이용 범위 · 매체 · 일정을 보고 권리와 견적을 정해요."], ["관심 제품과 후속 연락 목적을 확인해 주세요. 자동 홍보 목록에는 추가하지 않습니다.", "관심 제품과 연락받고 싶은 까닭을 봐요. 홍보 목록에 저절로 넣지 않아요."], ["문의 내용에 기존 기능 점검 표식이 있습니다.", "문의 내용에 기능 점검 표식이 있어요."], ["기능 점검 응답입니다. 고객 문의나 실적으로 집계하지 않습니다.", "기능 점검 응답이라 고객 문의와 실적에서 빠져요."], ["문의 내용에 개인정보 삭제·열람 또는 동의 철회 표현이 있습니다. 운영자가 원문을 확인해야 합니다.", "문의 내용에 개인정보 삭제 · 열람이나 동의 철회 표현이 있어요. 원문을 직접 읽어 봐야 해요."], ["원문의 요청 범위와 본인 확인 방법을 검토해 주세요. 자동 삭제·외부 답변은 수행하지 않습니다.", "원문에서 요청 범위와 본인 확인 방법을 보고 답을 정해요. 자동으로 지우거나 답하지 않아요."], ["등록된 문의 유형과 일치하지 않습니다. 운영자의 확인이 필요합니다.", "등록된 문의 유형과 맞지 않아요. 직접 읽고 분류해야 해요."], ["문의 원문과 유형을 확인한 뒤 답변을 작성해 주세요.", "원문과 고른 유형을 읽고 초안을 써요."]]);
export function websiteInquiryClassificationView(classification){
  if(!classification||typeof classification!=='object')return classification;
  const selected=/^응답자가 「(.+)」를 직접 선택했습니다\.$/.exec(classification.reason||'');
  return {...classification,reason:selected?'문의 양식에서 「'+selected[1]+'」 유형을 직접 골랐어요.':CLASSIFICATION_COPY_20261021.get(classification.reason)??classification.reason,nextAction:CLASSIFICATION_COPY_20261021.get(classification.nextAction)??classification.nextAction};
}
const sourceHref=id=>'/?tab=workroom&section=tools&tool=inquiries&inquiryId='+encodeURIComponent(id);
const taskHref=(room,id)=>'/?tab=messenger&panel=tasks&channelId='+encodeURIComponent(room)+'&messageId='+encodeURIComponent(id);

export function createWebsiteInquiryService({store,reader,tasks,origin='',clock=()=>new Date().toISOString(),directReady=()=>false,onChange=()=>{},onImported=null,onErased=null,onSolioReceived=null,walRetryMs=[5000,30000,120000,600000,1800000,3600000]}={}){
  if(!store||!reader||!tasks||['options','create','find','get','remove'].some(key=>typeof tasks[key]!=='function'))throw new TypeError('store, reader and synchronous task adapter are required');
  const sourceOrigin=origin?new URL(origin).origin:'';
  const confirmKey=createHmac('sha256',store.key).update('website-inquiry-erase-confirm\0v1').digest();
  let pending=null,stopped=false;
  function now(){const value=clock();if(!iso(value))throw new Error('Invalid inquiry clock');return new Date(value).toISOString();}
  function current(user,context={}){
    context.signal?.throwIfAborted();const authorized=context.authorize?.(),live=store.get('users',user?.id);
    if(!live?.active||authorized&&authorized.id!==live.id)throw fail('INQUIRY_AUTH_REQUIRED','먼저 로그인해 주세요.',401);
    if(live.role!=='admin')throw fail('INQUIRY_FORBIDDEN','홈페이지 문의는 회사 관리자만 볼 수 있어요.',403);
    return live;
  }
  const config=()=>store.get('settings',CONFIG)||{enabled:false,actorId:null,intervalMinutes:5,revision:0};
  const state=()=>store.get('settings',STATE)||{status:'not-connected',lastSuccessAt:null,nextCheckAt:null};
  function synchronous(value){if(value&&typeof value.then==='function')throw new TypeError('Task adapter must be synchronous');return value;}
  // Inquiry rows hold customer text. Every write of one zeroes the cells and pages it frees (secure_delete), so an
  // older payload or draft never waits in free pages for a later erase. Synchronous, so no other write runs in between.
  function secure(fn){const before=store.db.prepare('PRAGMA secure_delete').get().secure_delete;store.db.exec('PRAGMA secure_delete=ON');
    try{return fn();}finally{store.db.exec('PRAGMA secure_delete='+(['OFF','ON','FAST'][before]||'OFF'));}}
  const putRow=(id,row)=>secure(()=>store.put(ROWS,id,row));
  // Older frames of a rewritten or erased row wait in the -wal file until it is reset. Truncate it without waiting for a
  // reader (a backup, a read-only check); while one is open, try again later. Returns whether the file is empty now.
  let walTimer=null,walTries=0;
  function truncateWal(){const wait=store.db.prepare('PRAGMA busy_timeout').get().timeout;let done=false;
    try{store.db.exec('PRAGMA busy_timeout=0');done=store.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy===0;}catch{}
    finally{store.db.exec('PRAGMA busy_timeout='+(Number.isInteger(wait)?wait:5000));}
    return done;}
  function cleanWal(fresh=false){
    if(truncateWal()){clearTimeout(walTimer);walTimer=null;walTries=0;return true;}
    // A new erase starts the waits again from the shortest. Past the last listed wait it keeps trying at that wait
    // until the reader is gone (a stop or restart ends it; closing the database checkpoints the WAL anyway).
    if(fresh){clearTimeout(walTimer);walTimer=null;walTries=0;}
    if(!walTimer&&!stopped&&walRetryMs.length){walTimer=setTimeout(()=>{walTimer=null;if(!stopped)cleanWal();},walRetryMs[Math.min(walTries++,walRetryMs.length-1)]);walTimer.unref?.();}
    return false;}
  // A personal room prevents customer information or even source references
  // from reaching unrelated crew through notification previews.
  function personalTarget(user){
    user=current(user);
    const room=(synchronous(tasks.options(user))?.channels||[]).find(row=>row.kind==='self'&&row.companyUserIds?.length===1&&row.companyUserIds[0]===user.id);
    const person=room?.taskAssignees?.find(row=>row.companyUserId===user.id);
    if(!room||!person)throw fail('INQUIRY_TASK_TARGET','할 일을 받을 「나에게」 대화방을 찾지 못했어요. 이 관리자 계정이 메신저 계정과 이어져 있는지 봐 주세요.',409);
    return {roomId:room.id,taskUserId:person.id};
  }
  // 솔리오 앱의 「피드백 · 문의」 줄(solio-feedback.mjs). 홈페이지 글 분류, 영업 집계, Google 확인, 할 일을 거치지 않는다.
  const fromSolio=row=>row?.source===SOLIO_FEEDBACK_SOURCE;
  function rowClassification(row,data){
    if(fromSolio(row))return row.classification;
    if(internalCheck(data))return classifyWebsiteInquiry(data);
    // Preserve known excluded records while interpreting historical types from the current form.
    return websiteInquiryClassificationView(row.salesFinalized||row.classification?.isTest||['test','privacy'].includes(row.classification?.category)?row.classification:classifyWebsiteInquiry(data));
  }
  const finalizedForm=row=>row.salesFinalized===true;
  function storedFormCandidate(row){
    if(finalizedForm(row)||fromSolio(row))return null;
    const data=store.decrypt(row.payload);
    return formInquiryCandidate(data,rowClassification(row,data),row.salesPurpose);
  }
  function snapshot(row){
    const data=store.decrypt(row.payload);
    if(finalizedForm(row)||row.salesLegacyPending)delete data.receivedChannel;
    const original=rowClassification(row,data);
    const classification=row.salesPurpose==='privacy'?classifyWebsiteInquiry(data,{confirmedPrivacy:true}):original;
    const draft=classification!==original&&!row.draftEdited?classification.draft:row.replyDraft;
    const registration=websiteInquiryRegistration({...data,classification});
    const reviewedLanguage=row.checkedReplyRevision===row.revision&&row.status==='reviewing'&&row.draftEdited?textLanguage(String(row.replyDraft||'')):null;
    const view={...data,registration,classification,routing:{reviewedLanguage}};
    const routing=fromSolio(row)?null:{kind:inquiryKind(view),...inquiryLanguage(view),reviewedLanguage,receipt:websiteReceiptStatus(store,row.id),followUpStage:row.followUpStage||0};
    const candidate=finalizedForm(row)||fromSolio(row)?null:formInquiryCandidate(data,original,row.salesPurpose);
    return {id:row.id,revision:row.revision,...data,status:row.status,classification,registration,...(routing?{routing}:{}),salesPurpose:candidate?{...candidate.purpose,revision:row.revision}:null,salesOutcome:salesOutcomeView(eligibleFact(candidate),row.salesOutcome,row.revision),replyDraft:draft,draftEdited:row.draftEdited===true,
      importedAt:row.importedAt,...(row.editedAt?{editedAt:row.editedAt}:{}),updatedAt:row.updatedAt,sourceHref:sourceHref(row.id),task:row.task?.state==='linked'?{state:'linked',href:taskHref(row.task.roomId,row.task.messageId),id:row.task.taskId}:row.task?{state:row.task.state}:null};
  }
  function workspace(user,context={}){
    user=current(user,context);
    const settings=config(),run=state();
    const rows=store.all(ROWS).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    const items=rows.map(snapshot);
    return {settings,connection:{configured:reader.configured?.()===true,formId:WEBSITE_INQUIRY_FORM_ID,adminUrl:'https://docs.google.com/forms/d/'+WEBSITE_INQUIRY_FORM_ID+'/edit#responses'},
      run,items,followUpFailed,registrations:summarizeWebsiteRegistrations(items),
      launch:launchPlan(items,(id,product)=>{
        const meta=store.get('crmInquiryMeta',id);
        return meta?.launch?.[product]||null;
      }).summary,draftOnly:true,categories:CATEGORIES.map(row=>({id:row.id,label:row.label})),canConfigure:true};
  }
  function get(user,id,context={}){current(user,context);const row=store.get(ROWS,id);if(!row)throw fail('INQUIRY_NOT_FOUND','문의 기록을 찾지 못했어요. 새로 읽어 주세요.',404);return snapshot(row);}
  // 솔리오 글에 함께 온 화면 사진 한 장(JPG 바이트). 관리자만 읽는다
  function shot(user,id,n,context={}){
    current(user,context);
    const row=store.get(ROWS,id),bytes=fromSolio(row)&&Number.isInteger(n)?readSolioFeedbackShot(store,id,n):null;
    if(!bytes)throw fail('INQUIRY_SHOT_NOT_FOUND','화면 사진을 찾지 못했어요. 새로 읽어 주세요.',404);
    return bytes;
  }
  function sales(user,id,input,context={},changePurpose=false){
    user=current(user,context);
    let scrubbed=false,reclassifyRow=null;
    const result=secure(()=>store.transaction(()=>{
      const direct=id.startsWith('web-'),row=store.get(direct?'socialInbox':ROWS,id);
      const candidate=direct?(directReady(user)===true&&directInquiryCandidate(store,user,row,now,true)):row&&storedFormCandidate(row);
      if(!candidate||(!changePurpose&&!candidate.purpose.eligible))throw fail('INQUIRY_NOT_FOUND','영업 결과를 기록할 실제 문의를 찾지 못했어요.',404);
      if(!Number.isSafeInteger(input?.revision)||input.revision!==row.revision)throw fail('INQUIRY_REVISION','그사이 문의가 바뀌었어요. 새로 읽어 주세요.',409);
      const at=now();let patch;
      if(changePurpose){
        if(Object.keys(input).length!==2||!Object.hasOwn(input,'decision')||![null,'product','privacy','other'].includes(input.decision))
          throw fail('INQUIRY_PURPOSE','원문에서 확인한 문의 용도를 선택해 주세요.');
        patch={salesPurpose:input.decision};
        if(['privacy','other'].includes(input.decision))patch.salesOutcome=null;
      }else patch={salesOutcome:normalizeSalesOutcome(input,candidate,at)};
      if(direct){
        const receipt=store.get('socialInquiryReceipts',id);
        store.put('socialInquiryReceipts',id,{...receipt,...patch});
        store.put('socialInbox',id,{...row,revision:row.revision+1,updatedAt:at});
      }else{
        const privacyChanged=changePurpose&&((row.salesPurpose==='privacy')!==(input.decision==='privacy'));
        // 최초 접수 메일 대기가 아직 남았으면 계승하고, 긴급 경보 기준 시각(alertAt)은 용도 변경 시각(at)에 고정해 후속 초안·상태 수정과 분리한다.
        const pendingNeedsReceipt=row.csTriagePending?pendingFlags(row.csTriagePending).needsReceipt:false;
        const preservedPending=!privacyChanged&&row.csTriagePending&&!row.csTriagePending.alertAt?{csTriagePending:{...row.csTriagePending,alertAt:row.updatedAt}}:{};
        let next={...row,...patch,...preservedPending,...(privacyChanged?{csTriaged:false,csTriagePending:{isUpdate:true,updated:true,needsReceipt:pendingNeedsReceipt,alertAt:at,token:randomUUID()}}:{}),revision:row.revision+1,updatedAt:at};
        // A reopened legacy inquiry stays editable until the manager closes it again.
        if(row.salesLegacyPending&&row.status==='closed'&&changePurpose&&input.decision){
          next=finalizeForm(next);scrubbed=true;
        }
        store.put(ROWS,id,next);
        if(privacyChanged&&!fromSolio(next))reclassifyRow=next;
      }
      return {ok:true};
    }));
    if(reclassifyRow&&typeof onImported==='function'){
      try{triage(reclassifyRow,store.decrypt(reclassifyRow.payload),pendingFlags(reclassifyRow.csTriagePending));}catch{/* 다음 수집 복구 루프에서 다시 분류한다 */}
    }
    if(scrubbed)cleanWal(true);
    return result;
  }
  function funnel(user,params,context={}){
    user=current(user,context);const {start,end}=funnelPeriod(params,now),at=now();
    const facts=[];
    for(const row of store.all(ROWS)){
      const fact=storedFormCandidate(row);
      if(fact)facts.push({...fact,outcome:row.salesOutcome});
    }
    const receiptsLive=directReady(user)===true;
    let invalidDirectDates=false;
    for(const receipt of receiptsLive?store.all('socialInquiryReceipts'):[]){
      if(receipt.deletedAt)continue;
      const fact=directInquiryCandidate(store,user,store.get('socialInbox',receipt.id),now,false,()=>{invalidDirectDates=true;});
      if(fact)facts.push(fact);
    }
    const run=state(),formsConnected=reader.configured?.()===true;
    const collectionIncomplete=!!run.continuation||['failed','catching-up'].includes(run.lastCollectionStatus)||['failed','catching-up'].includes(run.status);
    const formsState=!formsConnected||!config().enabled?'미연결':collectionIncomplete||!run.lastSuccessAt||
      Date.parse(at)-Date.parse(run.lastSuccessAt)>30*60000?'못 읽음':'됨';
    const finalized=store.db.prepare('SELECT body FROM documents WHERE kind=? AND id>=? AND id<?')
      .all(FINALIZED,start+'/',end+'0').map(record=>JSON.parse(record.body));
    const summary=funnelSummary(facts,{start,end,at,lastSync:run.lastSuccessAt,receiptsLive,finalized});
    // Immutable, anonymous counts measured at the pre-ledger close; deliberately
    // separate from confirmed marketing conversions and today's purpose queue.
    const historical=new Map();
    for(const record of store.db.prepare('SELECT body FROM documents WHERE kind=? AND id>=? AND id<?').all(LEGACY_PENDING,start+'/',end+'0')){
      const {채널,건수}=JSON.parse(record.body);
      historical.set(채널,(historical.get(채널)||0)+건수);
    }
    summary.과거종결당시용도미확인=[...historical].map(([채널,건수])=>({채널,건수}));
    const retention=directRetentionPeriod(start,end,at);
    const directState=!receiptsLive?'미연결':retention.범위;
    const hasObservations=summary.채널별.length>0||summary.용도확인대기>0||formsState==='됨'||(receiptsLive&&!invalidDirectDates&&retention.범위!=='범위 밖');
    const availability=hasObservations?'됨':invalidDirectDates?'못 읽음':formsState;
    const partialSource=formsState!=='됨'||!receiptsLive||invalidDirectDates;
    const partial=partialSource||directState!=='전체';
    return {...summary,상태:availability,양식상태:formsState,일부원천:partialSource,집계범위:hasObservations?(partial?'일부':'전체'):'확인 불가',
      직접접수기간:directState,직접접수보존경계일:retention.시작,직접접수시각누락:invalidDirectDates};
  }
  async function verify(user,context={}){
    current(user,context);const result=await reader.verify({signal:context.signal});current(user,context);
    store.put('settings',STATE,{...state(),connectionVerifiedAt:result.verifiedAt,status:config().enabled?'ready':'paused',errorCode:null,error:null});
    return {connection:result};
  }
  async function configure(user,input,context={}){
    user=current(user,context);
    if(!input||Object.keys(input).some(key=>!['enabled','revision'].includes(key))||typeof input.enabled!=='boolean'||input.revision!==config().revision)throw fail('INQUIRY_CONFIG_CHANGED','그사이 설정이 바뀌었어요. 새로 읽어 주세요.',409);
    const previous=config();
    if(input.enabled){personalTarget(user);await reader.verify({signal:context.signal});current(user,context);if(config().revision!==previous.revision)throw fail('INQUIRY_CONFIG_CHANGED','그사이 설정이 바뀌었어요. 새로 읽어 주세요.',409);}
    const next={enabled:input.enabled,actorId:user.id,intervalMinutes:5,revision:previous.revision+1,updatedAt:now()};
    store.put('settings',CONFIG,next);store.put('settings',STATE,{...state(),status:next.enabled?'ready':'paused',nextCheckAt:next.enabled?now():null,errorCode:null,error:null});
    return {settings:next};
  }
  function finalizeForm(row){
    // 솔리오 글은 영업 집계가 아니라 옮길 값이 없다. 닫은 것만 적는다.
    if(fromSolio(row))return {...row,salesFinalized:true};
    const data=store.decrypt(row.payload);
    const candidate=formInquiryCandidate(data,rowClassification(row,data),row.salesPurpose);
    if(candidate?.purpose.pending)throw fail('INQUIRY_PURPOSE_PENDING','종결하기 전에 문의 목적을 골라 저장해 주세요. 확인 대기로 둔 문의의 상담·계약 기록은 보존돼요.',409);
    if(candidate?.purpose.eligible){
      const contribution=salesContribution({...candidate,observed:row.salesLegacyPending?null:candidate.observed,outcome:row.salesOutcome});
      const key=contribution.day+'/'+contribution.row.채널;
      store.put(FINALIZED,key,mergeSalesCounts(store.get(FINALIZED,key),contribution.row));
    }
    delete data.receivedChannel;
    const {classification,replyDraft}=snapshot(row);
    const clean={...row,classification,replyDraft,payload:store.encrypt(data),fingerprint:hash(data),salesFinalized:true};
    if(row.salesPurpose==='privacy')clean.replyPrivacyConfirmed=true;
    delete clean.salesLegacyPending;
    delete clean.salesOutcome;
    delete clean.salesPurpose;
    return clean;
  }
  function update(user,id,input,context={}){
    current(user,context);
    const next=secure(()=>store.transaction(()=>updateRow(id,input)));
    if(next.salesFinalized)cleanWal(true);
    return {item:snapshot(next)};
  }
  function updateRow(id,input){
    let row=store.get(ROWS,id);
    if(!row)throw fail('INQUIRY_NOT_FOUND','문의 기록을 찾지 못했어요. 새로 읽어 주세요.',404);
    if(!input||Object.keys(input).some(key=>!['revision','status','replyDraft'].includes(key))||input.revision!==row.revision)throw fail('INQUIRY_REVISION','그사이 문의가 바뀌었어요. 새로 읽어 주세요.',409);
    if(input.status!==undefined&&!STATES.has(input.status))throw fail('INQUIRY_STATUS','처리 상태 값이 맞지 않아요. 상태를 다시 골라 주세요.');
    if(input.replyDraft!==undefined&&(typeof input.replyDraft!=='string'||input.replyDraft.length>6000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(input.replyDraft)))throw fail('INQUIRY_INVALID','답변 초안이 너무 길거나 쓸 수 없는 글자가 있어요. 6,000자 안으로 줄여 주세요.');
    if(!row.salesFinalized&&input.status==='closed'&&row.status!=='closed')row=finalizeForm(row);
    // 솔리오 글에는 답변 초안이 없다. 옛 화면이 빈 초안을 보내도 남기지 않는다.
    const edited=!fromSolio(row)&&input.replyDraft!==undefined,draft=edited?input.replyDraft.trim():row.replyDraft;
    // 구판 대기 행(alertAt 없음)은 초안·상태 수정으로 updatedAt이 바뀌기 전의 원래 updatedAt을 alertAt에 고정해 후속 수정이 긴급 경보 시각을 덮지 않게 한다.
    const preservedPending=row.csTriagePending&&!row.csTriagePending.alertAt?{csTriagePending:{...row.csTriagePending,alertAt:row.updatedAt}}:{};
    const next={...row,...preservedPending,status:input.status||row.status,replyDraft:draft,draftEdited:row.draftEdited||edited,revision:row.revision+1,updatedAt:now()};
    // 상태와 초안의 저장 순서는 무관하다. 원문 변경, 개인정보 판정 변경은 별도 경로에서 revision을 올려 무효화한다.
    if(draft&&((edited&&draft!==row.replyDraft)||row.checkedReplyRevision===row.revision))next.checkedReplyRevision=next.revision;
    store.put(ROWS,id,next);return next;
  }
  // Erasing one inquiry (a deletion request, or the end of a cohort) takes two calls. checkErase() states what
  // will go — and whether Google still holds the response, which should be deleted there first — and returns a
  // confirmation token for this admin and this revision. erase() needs that token. Nothing is kept for the
  // token; the erasure record is the row number and the time only.
  function erasable(id,input,keys){
    const row=store.get(ROWS,id);
    if(!row)throw fail('INQUIRY_NOT_FOUND','문의 기록을 찾지 못했어요. 새로 읽어 주세요.',404);
    if(!input||Object.keys(input).some(key=>!keys.includes(key))||input.revision!==row.revision)throw fail('INQUIRY_REVISION','그사이 문의가 바뀌었어요. 새로 읽어 주세요.',409);
    return row;
  }
  function confirmation(user,row,until){return until+'.'+createHmac('sha256',confirmKey).update([user.id,row.id,row.revision,until].join('\0')).digest('hex');}
  function confirmed(user,row,token){
    const match=typeof token==='string'&&/^(\d{13})\.[0-9a-f]{64}$/.exec(token);
    if(!match||Number(match[1])<=Date.parse(now()))return false;
    const expected=Buffer.from(confirmation(user,row,Number(match[1]))),given=Buffer.from(token);
    return expected.length===given.length&&timingSafeEqual(expected,given);
  }
  async function checkErase(user,id,input,context={}){
    user=current(user,context);
    const found=erasable(id,input,['revision']),solio=fromSolio(found),{responseId}=store.decrypt(found.payload);
    // 솔리오 글은 Google에 원본이 없다.
    let google=solio?'none':'unknown';
    // Read with the responseId field only. A failed check never blocks the erasure; it is shown as unknown.
    if(!solio&&reader.configured?.()===true&&typeof reader.responseState==='function'){
      try{google=await reader.responseState({responseId,signal:context.signal});}catch{context.signal?.throwIfAborted();}
    }
    user=current(user,context);const row=erasable(id,input,['revision']),until=Date.parse(now())+CONFIRM_MINUTES*60000;
    return {erasure:{id,revision:row.revision,google:['present','deleted','none'].includes(google)?google:'unknown',task:taskPlan(row),isTest:row.classification?.isTest===true,
      expiresAt:new Date(until).toISOString(),token:confirmation(user,row,until)}};
  }
  // What erase() will do with the task: remove (linked · pending), leave it in a room nobody can open (unreachable), or none.
  function taskPlan(row){const task=row.task;if(!task||!['linked','pending'].includes(task.state))return null;return store.get('users',task.actorId)?.active?task.state:'unreachable';}
  // The 「홈페이지 문의 답변 검토」 task was made for this inquiry alone (a link, no customer text), so it goes
  // too — taken back as the admin it was made for. A room nobody can open any more is left as it is.
  function eraseTask(row){
    const task=row.task;
    if(!task||!['linked','pending'].includes(task.state))return 'none';
    const owner=store.get('users',task.actorId);
    if(!owner?.active)return 'unreachable';
    let result;
    try{result=synchronous(tasks.remove(owner,{requestId:task.requestId,...(task.state==='linked'?{messageId:task.messageId}:{})}));}
    catch(error){
      if(error.status===403)return 'unreachable';
      if(error.status===409)throw fail('INQUIRY_TASK_REMOVE','이 문의의 할 일을 지우지 못해 문의도 그대로 뒀어요. 메신저 「나에게」에서 그 할 일을 직접 지운 뒤 다시 해 주세요.',409);
      throw fail('INQUIRY_TASK_REMOVE','이 문의의 할 일을 지우지 못해 문의도 그대로 뒀어요. 잠시 뒤 다시 해 주세요.',502);
    }
    return result?.removed===true?'removed':'none';
  }
  function erase(user,id,input,context={}){
    user=current(user,context);
    // A repeated call after a lost response answers from the erasure record.
    const done=store.get(ERASED,id);if(done&&!store.get(ROWS,id))return {erased:{id,erasedAt:done.erasedAt,task:'none',repeated:true}};
    let row=erasable(id,input,['revision','token']);
    if(!confirmed(user,row,input.token))throw fail('INQUIRY_ERASE_CONFIRM','지우기 확인 시간이 지났거나 확인한 내용과 달라요. 「지우기 전에 확인」을 다시 눌러 주세요.',409);
    // The task goes first. If a new task attaches or a pending task finishes linking before commit,
    // abort the delete transaction without erasing the row and re-run eraseTask() so any 409 keeps the inquiry whole.
    let task=eraseTask(row);
    const removedTaskIds=new Set(),cancelledPendingIds=new Set();
    if(row.task?.requestId){
      if(task==='removed')removedTaskIds.add(row.task.requestId);
      else if(row.task.state==='pending'&&task==='none')cancelledPendingIds.add(row.task.requestId);
    }
    const erasedAt=now();
    try{
      for(let attempt=0;attempt<3;attempt++){
        const tx=secure(()=>store.transaction(()=>{
          const latest=store.get(ROWS,id);
          if(latest?.revision!==row.revision)throw fail('INQUIRY_REVISION','그사이 문의가 바뀌었어요. 새로 읽어 주세요.',409);
          const needRetry=latest.task&&['linked','pending'].includes(latest.task.state)&&
            (latest.task.requestId!==row.task?.requestId||(task!=='removed'&&latest.task.state==='linked'&&row.task?.state!=='linked'));
          if(needRetry)return {retryTask:latest.task};
          store.remove(ROWS,id);store.put(ERASED,id,{id,erasedAt});
          // 고객응대관 분류 메타 · 접수 확인 기록도 같은 거래에서 지운다.
          if(typeof onErased==='function')onErased(id);
          // 솔리오 글: 같은 글로 이어 둔 번호(solio-feedback.mjs aliases)로 다시 와도 되살아나지 않게 한다. 함께 온 화면 사진도 같은 거래에서 지운다.
          for(const alias of row.aliases||[])store.put(ERASED,alias,{id:alias,erasedAt,of:id});
          if(fromSolio(latest))eraseSolioFeedbackShots(store,id);
          return {done:true};
        }));
        if(tx.done)break;
        if(attempt===2)throw fail('INQUIRY_REVISION','그사이 문의의 후속 할 일이 바뀌었어요. 새로 읽어 주세요.',409);
        const retryStatus=eraseTask({task:tx.retryTask});
        if(retryStatus==='removed'){task='removed';if(tx.retryTask?.requestId)removedTaskIds.add(tx.retryTask.requestId);}
        else if(task==='none')task=retryStatus;
        if(tx.retryTask?.state==='pending'&&retryStatus==='none'&&tx.retryTask?.requestId)cancelledPendingIds.add(tx.retryTask.requestId);
        row={...row,task:tx.retryTask};
      }
    }catch(error){
      // 단일 SQL UPDATE(json_set)로 삭제 표식 부재와 실제 회수·취소한 requestId 일치를 원자적으로 확인해,
      // 삭제된 원문 복원(INSERT 없음), 타 requestId 덮어쓰기, 읽기-쓰기 사이 경합을 원천 차단한다.
      try{
        secure(()=>{
          for(const rid of removedTaskIds){
            store.db.prepare("UPDATE documents SET body=json_set(body,'$.task.state','unavailable') WHERE kind=? AND id=? AND NOT EXISTS (SELECT 1 FROM documents WHERE kind=? AND id=?) AND json_extract(body,'$.task.requestId')=?")
              .run(ROWS,id,ERASED,id,rid);
          }
          for(const rid of cancelledPendingIds){
            store.db.prepare("UPDATE documents SET body=json_set(body,'$.task.state','unavailable') WHERE kind=? AND id=? AND NOT EXISTS (SELECT 1 FROM documents WHERE kind=? AND id=?) AND json_extract(body,'$.task.requestId')=? AND json_extract(body,'$.task.state')='pending'")
              .run(ROWS,id,ERASED,id,rid);
          }
        });
      }catch{}
      throw error;
    }
    // wal 'pending' when a reader kept the -wal file from being truncated; cleanWal() tries again on its own. It says
    // nothing about free pages that versions before every write was zeroed may have left in the database file.
    const wal=cleanWal(true)?'truncated':'pending';
    try{onChange();}catch{}
    return {erased:{id,erasedAt,task,wal}};
  }
  function importOne(raw){
    const data=normalize(raw),id=hash([WEBSITE_INQUIRY_FORM_ID,data.responseId]);
    // An erased inquiry leaves only {id, erasedAt}. Check erasure and store atomically in one transaction
    // so a concurrent erase() can never be overwritten by putRow, while keeping triage() outside the transaction.
    const saved=secure(()=>store.transaction(()=>{
      if(store.get(ERASED,id))return {erased:true};
      const prior=store.get(ROWS,id);
      const finalized=prior&&finalizedForm(prior);
      if(finalized||prior?.salesLegacyPending)delete data.receivedChannel;
      const fingerprint=hash(data);
      // 같은 내용이어도 앞서 고객응대관 분류(csTriaged)가 실패한 응답이면 최초 · 수정 · 메일 대기 구분을 지켜 다시 분류한다(구판 대기 표식 없음은 최초 접수).
      if(prior?.fingerprint===fingerprint)return {row:prior,shouldTriage:prior.csTriaged!==true,flags:pendingFlags(prior.csTriagePending,false)};
      const previousData=prior&&store.decrypt(prior.payload);
      const sameMessage=previousData?.message===data.message;
      // 본문이 같아도 고른 유형(type)이나 자동 분류(category)가 바뀌면 다시 분류한다.
      const sameRoute=sameMessage&&previousData?.type===data.type;
      const freshClassification=classifyWebsiteInquiry(data);
      const priorAutomatic=finalized&&classifyWebsiteInquiry(previousData);
      // Compare the old and new automatic reply routes. A confirmed rights routing
      // decision is independent of the marketing fields removed at closure.
      const confirmedReplyPrivacy=finalized&&(prior.replyPrivacyConfirmed===true||
        (prior.classification?.category==='privacy'&&prior.classification?.reason===CONFIRMED_RIGHTS_REASON));
      const keepReply=finalized&&(confirmedReplyPrivacy||
        (priorAutomatic.category===freshClassification.category&&!!priorAutomatic.reviewNeeded===!!freshClassification.reviewNeeded));
      const classification=keepReply?prior.classification:freshClassification;
      // Keep explicit exclusions across edits. A changed product inquiry is hidden pending re-confirmation.
      // The original confirmed milestones remain available unless the administrator excludes the inquiry.
      const salesPurpose=prior&&(sameMessage||['privacy','other'].includes(prior.salesPurpose))?prior.salesPurpose:null;
      // 사람이 고치지 않은 FAQ 확정 초안은 다시 분류해 FAQ가 아니라고 나오기 전까지 일반 부서 초안으로 덮지 않는다.
      const priorFaqDraft=!!prior&&!prior.draftEdited&&FAQ_DRAFT_SET.has(prior.replyDraft);
      const sameCategory=prior?.classification?.category===classification.category;
      const needsTriage=!prior||!sameRoute||!sameCategory||prior.csTriaged!==true;
      const at=now();
      // 고친 글이나 유형을 서버가 받은 때. 수집이 늦으면 손님이 고친 때보다 뒤라, 그사이 옛 글로 쓴 승인함 초안을 이것으로 가른다(crm-hub-reminders.mjs)
      const editedAt=prior&&!sameRoute?at:prior?.editedAt;
      const contentChanged=!!prior&&(!sameRoute||!sameCategory);
      const pendingEntry=!prior
        ?{isUpdate:false,updated:false,needsReceipt:true,alertAt:data.createdAt,token:randomUUID()}
        :{isUpdate:true,updated:true,needsReceipt:prior.csTriagePending?pendingFlags(prior.csTriagePending).needsReceipt:false,
          alertAt:contentChanged?at:(prior.csTriagePending?.alertAt||data.createdAt),token:randomUUID()};
      const row={id,payload:store.encrypt(data),fingerprint,classification,replyDraft:prior?.draftEdited||keepReply||priorFaqDraft?prior.replyDraft:classification.draft,
        draftEdited:prior?.draftEdited===true,status:prior?.status||'new',revision:(prior?.revision||0)+1,
        ...(!needsTriage&&prior?.csTriaged===true?{csTriaged:true}:{csTriagePending:pendingEntry}),
        ...(finalized?{salesFinalized:true}:{}),...(confirmedReplyPrivacy?{replyPrivacyConfirmed:true}:{}),...(prior?.salesLegacyPending?{salesLegacyPending:true}:{}),...(!finalized&&salesPurpose?{salesPurpose}:{}),...(!finalized&&prior?.salesOutcome?{salesOutcome:prior.salesOutcome}:{}),...(editedAt?{editedAt}:{}),importedAt:prior?.importedAt||at,updatedAt:at,task:prior?.task||null};
      store.put(ROWS,id,row);
      return {row,shouldTriage:needsTriage,flags:pendingFlags(row.csTriagePending)};
    }));
    if(saved.erased)return null;
    // 고객응대관에 알린다: 처음 들어온 응답, 원문 · 유형 · 자동 분류가 바뀐 수정, 앞서 알리지 못한 응답.
    // 실패해도 수집은 그대로다(csTriaged가 비어 있고 csTriagePending이 남아 다음 수집 복구 루프에서 워터마크와 무관하게 다시 분류한다).
    if(typeof onImported==='function'&&saved.shouldTriage)
      return triage(saved.row,data,saved.flags);
    return saved.row;
  }
  // 대기 표식에서 수정/재분류 여부(isUpdate)와 최초 접수 메일 필요 여부(needsReceipt)를 분리해 읽는다(구판 {isUpdate} 모양도 하위 호환).
  function pendingFlags(pending,defaultIsUpdate=false){
    if(!pending)return {isUpdate:defaultIsUpdate,needsReceipt:!defaultIsUpdate};
    const isUpdate=pending.updated!==undefined?pending.updated===true:pending.isUpdate===true;
    const needsReceipt=pending.needsReceipt!==undefined?pending.needsReceipt===true:pending.isUpdate===false;
    return {isUpdate,needsReceipt};
  }
  const FAQ_DRAFT_SET=new Set(Object.values(FAQ_DRAFTS));
  function triage(row,data,{isUpdate=false,needsReceipt}={}){
    if(store.get(ERASED,row.id)||!store.get(ROWS,row.id))return null;
    const resolvedNeedsReceipt=needsReceipt===undefined?!isUpdate:needsReceipt===true;
    const snapPayload=row.payload,snapPurpose=row.salesPurpose??null,snapHasPending=!!row.csTriagePending,snapToken=row.csTriagePending?.token??null;
    // 현재 행이 삭제되지 않았고 원문 · 용도 · 대기 표식 존재/완료 상태 · 대기 토큰(구판 null 포함)이 그대로인지 확인한다.
    // 메타 · 메일 발송 예약 거래(cs-triage)와 행 완료 저장 거래 양쪽에서 같은 버전 검사를 적용한다.
    const matchesCurrent=()=>{
      if(store.get(ERASED,row.id))return false;
      const latest=store.get(ROWS,row.id);
      if(!latest)return false;
      if(snapHasPending&&(!latest.csTriagePending||latest.csTriaged===true))return false;
      return latest.payload===snapPayload&&(latest.salesPurpose??null)===snapPurpose&&(latest.csTriagePending?.token??null)===snapToken;
    };
    const effectiveClassification=row.salesPurpose==='privacy'?classifyWebsiteInquiry(data,{confirmedPrivacy:true}):rowClassification(row,data);
    const viewRow=effectiveClassification===row.classification?row:{...row,classification:effectiveClassification};
    let result=null;
    try{result=onImported({id:row.id,row:viewRow,data,isUpdate:isUpdate===true,needsReceipt:resolvedNeedsReceipt,waitlistOnly:!!websiteInquiryRegistration({...data,classification:effectiveClassification})?.waitlistOnly,
      isAlive:matchesCurrent});}catch{result=undefined;}
    if(result===undefined||result===null){
      // 삭제된 문의는 null을 돌려주어 최초 수집(importOne → linkTask)이 삭제 전 행을 되살리거나 할 일을 만들지 않게 한다.
      if(store.get(ERASED,row.id))return null;
      return store.get(ROWS,row.id)||null;
    }
    return store.transaction(()=>{
      if(store.get(ERASED,row.id))return null;
      const latest=store.get(ROWS,row.id);
      if(!latest)return null;
      if(!matchesCurrent())return latest;
      const merged={...latest,csTriaged:true};
      delete merged.csTriagePending;
      if(!latest.draftEdited&&latest.salesPurpose!=='privacy'&&result?.triage){
        // 사람이 고치지 않은 초안이면 고객응대관이 고른 FAQ 확정 초안으로 바꾼다. FAQ가 아니라고 다시 나오면 양식 유형 초안으로 돌린다.
        const draft=result.triage.tier==='faq'&&typeof result.triage.draft==='string'?result.triage.draft:'';
        if(draft&&merged.replyDraft!==draft)merged.replyDraft=draft;
        else if(!draft&&FAQ_DRAFT_SET.has(merged.replyDraft)&&typeof latest.classification?.draft==='string')merged.replyDraft=latest.classification.draft;
      }
      if(merged.csTriaged!==latest.csTriaged||merged.replyDraft!==latest.replyDraft||latest.csTriagePending!==undefined){
        putRow(row.id,merged);
        return merged;
      }
      return latest;
    });
  }
  // 솔리오 앱에서 온 글 한 건. 관리자 화면의 동작이 아니라 로그인한 회원의 접수라 current()를 거치지 않는다(누구인지는 solio-feedback.mjs가 Bearer로 확인했다).
  // 확인과 저장은 한 거래 안이다. 할 일은 만들지 않고, 새로 받은 글만 고객응대관(cs-triage.mjs onSolioReceived)에 알린다. 알리지 못해도 접수는 그대로다.
  function receiveSolio(input){
    if(stopped)throw fail('INQUIRY_STOPPED','문의 수집을 멈추는 중이에요. 잠시 뒤 다시 해 주세요.',503);
    const result=secure(()=>store.transaction(()=>receiveSolioFeedback({store,rows:ROWS,erased:ERASED,at:now(),write:(id,row)=>store.put(ROWS,id,row),
      rights:message=>{const hint=rightsHint(message);return hint.direct||hint.review;}},input)));
    if(!result.duplicate&&typeof onSolioReceived==='function')try{onSolioReceived(solioFeedbackRowId(input.account,input.requestId));}catch{/* 두 시간 뒤 미응답 확인이 받친다 */}
    return result;
  }
  function linkTask(row,user){
    if(row.classification.isTest)return;
    if(store.get(ERASED,row.id)||!store.get(ROWS,row.id))return;
    // Existing tasks and pending receipts keep their lifecycle. Only a new, plain registration skips a task.
    if(!row.task&&websiteInquiryRegistration({...store.decrypt(row.payload),classification:row.classification})?.waitlistOnly)return;
    user=current(user);
    if(row.task?.state==='linked'||row.task?.state==='unavailable')return;
    // personalTarget()은 외부 tasks.options()를 호출하므로 거래 바깥에서 먼저 계산해 중첩 거래를 피한다.
    const resolvedTarget=row.task?null:personalTarget(user);
    // 할 일 예약을 저장하는 거래 안에서 삭제 표식과 최신 행을 확인해 삭제된 문의의 원문 복원 및 할 일 생성을 차단한다.
    const reserved=store.transaction(()=>{
      if(store.get(ERASED,row.id))return null;
      const latest=store.get(ROWS,row.id);
      if(!latest)return null;
      if(latest.task?.state==='linked'||latest.task?.state==='unavailable')return {skip:true};
      if(latest.task)return {row:latest,task:latest.task};
      const pendingTask={state:'pending',requestId:randomUUID(),actorId:user.id,...resolvedTarget,createdAt:now()};
      const updated={...latest,task:pendingTask};
      putRow(row.id,updated);
      return {row:updated,task:pendingTask};
    });
    if(!reserved||reserved.skip)return;
    row=reserved.row;let task=reserved.task;
    if(task.actorId!==user.id)throw fail('INQUIRY_TASK_ACTOR','다른 관리자가 이 문의의 할 일을 만들던 중이에요. 그 관리자 계정으로 다시 모아 주세요.',409);
    if(store.get(ERASED,row.id)||!store.get(ROWS,row.id))return;
    let result;
    try{result=synchronous(tasks.find(user,{requestId:task.requestId}));}
    catch(error){
      if(store.get(ERASED,row.id)||!store.get(ROWS,row.id))return;
      if(error.status!==410)throw error;
      secure(()=>store.db.prepare("UPDATE documents SET body=json_set(body,'$.task.state','unavailable') WHERE kind=? AND id=? AND NOT EXISTS (SELECT 1 FROM documents WHERE kind=? AND id=?) AND json_extract(body,'$.task.requestId')=?")
        .run(ROWS,row.id,ERASED,row.id,task.requestId));
      return;
    }
    if(!result){
      const target=personalTarget(user);
      if(target.roomId!==task.roomId||target.taskUserId!==task.taskUserId)throw fail('INQUIRY_TASK_TARGET','문의 후속 할 일을 받을 대화방이 바뀌었어요. 새로 읽은 뒤 다시 모아 주세요.',409);
      // 대상 조회(personalTarget) 도중 문의가 삭제됐으면 메신저 할 일을 만들지 않고 즉시 멈춘다.
      if(store.get(ERASED,row.id)||!store.get(ROWS,row.id))return;
      // No customer text/email or model-generated claims are copied to chat.
      try{
        result=synchronous(tasks.create(user,{requestId:task.requestId,channelId:task.roomId,title:'홈페이지 문의 답변 검토',
          body:'문의 원문과 분류 근거를 읽고 답변 초안을 다듬어요.\n고객에게 보내는 일은 담당자가 따로 해요.\n\n문의 접수함: '+sourceOrigin+sourceHref(row.id),
          assigneeId:task.taskUserId,reviewerId:null,dueDate:null}));
      }catch(error){
        if(error.status===410){
          secure(()=>store.db.prepare("UPDATE documents SET body=json_set(body,'$.task.state','unavailable') WHERE kind=? AND id=? AND NOT EXISTS (SELECT 1 FROM documents WHERE kind=? AND id=?) AND json_extract(body,'$.task.requestId')=?")
            .run(ROWS,row.id,ERASED,row.id,task.requestId));
          return;
        }
        throw error;
      }
    }
    if(!result?.task?.id||!result.message?.id||result.task.channelId!==task.roomId||String(result.task.messageId)!==String(result.message.id))
      throw fail('INQUIRY_TASK_RESULT','후속 할 일이 만들어졌는지 확인하지 못했어요. 다음 수집 때 다시 확인해요.',502);
    const linked=store.transaction(()=>{
      if(store.get(ERASED,row.id))return false;
      const latest=store.get(ROWS,row.id);
      if(!latest)return false;
      putRow(row.id,{...latest,task:{...task,state:'linked',taskId:result.task.id,messageId:String(result.message.id),linkedAt:now()}});
      return true;
    });
    // tasks.create() 직후 삭제가 끼어들어 연결을 버렸으면 방금 만든 고아 할 일도 즉시 회수한다.
    if(!linked){
      try{synchronous(tasks.remove(user,{requestId:task.requestId,messageId:String(result.message.id)}));}catch{}
    }
  }
  let followUp=null,followUpFailed=0;
  function setFollowUp(check){followUp=check;}
  async function scan({force=false,user,context={},signal}={}){
    if(stopped)throw fail('INQUIRY_STOPPED','문의 수집을 멈추는 중이에요. 잠시 뒤 다시 해 주세요.',503);
    if(user)current(user,context);
    const initial=config(),before=state(),at=now();
    // 이미 접수된 건은 새 응답 수집이 정지되거나 Google 연결이 끊겨도 확인한다.
    if(followUp)followUpFailed=followUp();
    if(!initial.enabled)return {skipped:true,reason:'paused'};
    if(!force&&before.nextCheckAt&&Date.parse(before.nextCheckAt)>Date.parse(at))return {skipped:true,reason:'not-due'};
    const binding=hash(initial),actor=store.get('users',initial.actorId);
    const check=()=>{if(stopped)throw fail('INQUIRY_STOPPED','문의 수집을 멈추는 중이에요. 잠시 뒤 다시 해 주세요.',503);signal?.throwIfAborted();context.signal?.throwIfAborted();if(hash(config())!==binding)throw fail('INQUIRY_CONFIG_CHANGED','수집하는 동안 설정이 바뀌어 멈췄어요. 새로 읽은 뒤 다시 모아 주세요.',409);current(actor);if(user)current(user,context);};
    try{
      check();personalTarget(actor);
      store.put('settings',STATE,{...before,status:'running',lastAttemptAt:at,errorCode:null,error:null});
      // A fixed filter is kept with each nextPageToken. Advance the watermark
      // only after the whole response set has been consumed.
      let cursor=before.continuation||{after:before.watermark?new Date(Date.parse(before.watermark)-60000).toISOString():undefined,pageToken:undefined,maximum:before.watermark||null};
      let pages=0,questionMap;
      do{
        const page=await reader.readPage({after:cursor.after,pageToken:cursor.pageToken,questionMap,signal:signal||context.signal});check();questionMap=page.questionMap;
        if(!Array.isArray(page.items))throw fail('INQUIRY_PROVIDER_INVALID','Google에서 받은 문의 형식이 맞지 않아 멈췄어요. 잠시 뒤 다시 모아 주세요.',502);
        // Validate an entire page before committing any of its customer records.
        const normalized=page.items.map(normalize);
        for(const raw of normalized){check();const row=importOne(raw);if(row)linkTask(row,actor);if(!cursor.maximum||Date.parse(raw.submittedAt)>Date.parse(cursor.maximum))cursor.maximum=raw.submittedAt;}
        cursor={...cursor,pageToken:page.nextPageToken||undefined};
        store.put('settings',STATE,{...state(),continuation:cursor.pageToken?cursor:null,watermark:cursor.pageToken?before.watermark||null:cursor.maximum});
        pages++;
      }while(cursor.pageToken&&pages<10);
      // Repair an interrupted two-database link or pending CS triage even when no fresh response is
      // returned by Google on this run (independent of the watermark).
      for(const row of store.all(ROWS)){
        check();
        if(row.task?.state==='pending')linkTask(row,actor);
        if(row.csTriagePending&&row.csTriaged!==true&&!fromSolio(row)&&typeof onImported==='function'){
          const fresh=store.get(ROWS,row.id);
          if(fresh&&!store.get(ERASED,row.id)&&fresh.csTriagePending&&fresh.csTriaged!==true)
            triage(fresh,store.decrypt(fresh.payload),pendingFlags(fresh.csTriagePending));
        }
      }
      check();const doneAt=now(),partial=!!cursor.pageToken;
      store.put('settings',STATE,{...state(),status:partial?'catching-up':'ready',lastCollectionStatus:partial?'catching-up':'ready',lastSuccessAt:partial?before.lastSuccessAt||null:doneAt,
        nextCheckAt:new Date(Date.parse(doneAt)+(partial?60000:initial.intervalMinutes*60000)).toISOString(),errorCode:null,error:null});
      try{onChange();}catch{}
      return {completed:!partial,status:partial?'catching-up':'ready'};
    }catch(error){
      // Keep the previous successful cursor. Provider errors never echo raw
      // responses, customer text or credential diagnostics into status.
      if(hash(config())===binding)store.put('settings',STATE,{...state(),status:'failed',lastCollectionStatus:'failed',errorCode:/^[A-Z_]+$/.test(error.code||'')?error.code:'INQUIRY_SYNC_FAILED',
        error:'문의 수집이나 후속 할 일 연결을 끝내지 못했어요. 「연결 확인」으로 Google 연결과 권한을 봐 주세요.',nextCheckAt:new Date(Date.parse(now())+300000).toISOString()});
      throw error;
    }
  }
  function tick(options={}){
    // 솔리오 글의 하루 횟수 기록에서 하루가 지난 때를 지운다. 못 지워도 수집은 이어 간다.
    if(!stopped)try{pruneSolioFeedbackSends(store,now());}catch{}
    if(pending)return pending;
    pending=scan(options).finally(()=>{pending=null;});return pending;
  }
  function health(user){
    current(user);const run=state(),settings=config(),configured=reader.configured?.()===true;
    return {id:'website-inquiries',enabled:settings.enabled,configured,status:configured?(settings.enabled?run.status:'paused'):'not-connected',
      lastAttemptAt:run.lastAttemptAt||null,lastSuccessAt:run.lastSuccessAt||null,nextCheckAt:settings.enabled?run.nextCheckAt||null:null,
      errorCode:run.errorCode||null,error:run.error||null,href:'/?tab=workroom&section=tools&tool=inquiries'};
  }
  async function close(){stopped=true;clearTimeout(walTimer);walTimer=null;await pending?.catch(()=>{});}
  // Before serving any request, migrate pre-ledger closures exactly once. Historical
  // closures without a manager's decision stay available for purpose review.
  const migrateClosed=()=>store.transaction(()=>{
    const legacy=store.db.prepare("SELECT body FROM documents WHERE kind=? AND json_extract(body,'$.status')='closed' AND coalesce(json_extract(body,'$.salesFinalized'),0)=0 AND coalesce(json_extract(body,'$.salesLegacyPending'),0)=0").all(ROWS);
    for(const record of legacy){
      const row=JSON.parse(record.body),candidate=storedFormCandidate(row);
      let next;
      if(candidate?.purpose.pending){
        const data=store.decrypt(row.payload);
        const channel=formInquiryChannel(row.salesOutcome?.channel)||formInquiryChannel(data.receivedChannel);
        if(channel){
          const {day}=salesContribution(candidate),key=day+'/'+channel;
          const previous=store.get(LEGACY_PENDING,key);
          store.put(LEGACY_PENDING,key,{채널:channel,건수:(previous?.건수||0)+1});
        }
        delete data.receivedChannel;
        next={...row,payload:store.encrypt(data),fingerprint:hash(data),salesLegacyPending:true};
        if(next.salesOutcome)next.salesOutcome={...next.salesOutcome,channel:null};
      }else next=finalizeForm(row);
      store.put(ROWS,row.id,{...next,revision:row.revision+1});
    }
    return legacy.length;
  });
  if(secure(migrateClosed))cleanWal(true);
  return {setFollowUp,workspace,get,shot,verify,configure,update,sales,funnel,checkErase,erase,receiveSolio,tick,health,close};
}
