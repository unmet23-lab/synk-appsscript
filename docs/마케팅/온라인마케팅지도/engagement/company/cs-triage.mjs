import {createHash,createHmac,randomUUID} from 'node:crypto';
import {websiteInquiryRegistration} from './website-inquiry-registration.mjs';
import {authoredMessage,inquiryLanguage,inquiryKind,registrationQuestion} from './inquiry-routing.mjs';

// SYNK 2.0 Wave 3C: 3단 고객응대관.
// 0단계 고정 접수 확인(사람 · AI가 쓰지 않은 확정 문구 1종), 1단계 3갈래 자동 분류(긴급 · FAQ · 일반),
// 2단계 24시간 미응답 승격(listOverdue → 아침 점검). 고객 이름 · 이메일 · 전화 · 원문은 이 모듈이 저장하거나 밖으로 내지 않는다.
const META='csTriageMeta',DISPATCHES='csReceiptDispatches',MAIL_LIMITS='csReceiptMailLimits',WEBSITE_ERASED='websiteInquiryErasures';
const MINUTE=60000,HOUR=3600000,ESCALATION_HOURS=24,STALE_MS=5*MINUTE,NOTICE_RETRY_MINUTES=[5,15,60,240];
const fail=(code,message,status=400)=>Object.assign(new Error(message),{code,status});
const sha=value=>createHash('sha256').update(String(value)).digest('hex');
const TEST_MARKER=/\[SYNK 기능 점검\s*[·-]\s*실제 문의 아님\]/;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const FIXED_RECEIPT_VERSION='cs-receipt-v1';
// 2026-12-07 확정 문구. 한 글자도 바꾸지 않는다. {{receiptNo}} · {{receivedAtKst}}만 채운다.
export const FIXED_RECEIPT_TEMPLATES=Object.freeze({
  ko:Object.freeze({
    subject:'[SYNK] 문의가 정상 접수되었습니다 (접수번호: {{receiptNo}})',
    body:'안녕하세요, SYNK입니다.\n문의가 정상적으로 접수되었습니다.\n\n접수번호: {{receiptNo}}\n접수시각: {{receivedAtKst}} (KST)\n응대 안내: 평일 오전 10시부터 오후 7시 사이에 순차 확인 후 답변드립니다.\n\n접수하신 문의의 확인 및 삭제 요청은 아래 경로에서 진행하실 수 있습니다.\nhttps://synk.im/data-deletion/',
  }),
  en:Object.freeze({
    subject:'[SYNK] Your inquiry has been received (Ref: {{receiptNo}})',
    body:'Hello from SYNK.\nYour inquiry has been received.\n\nReference number: {{receiptNo}}\nReceived at: {{receivedAtKst}} (KST)\nResponse hours: Weekdays 10:00-19:00 KST. Our team will review your inquiry and follow up.\n\nTo check or request deletion of your inquiry data, please visit:\nhttps://synk.im/data-deletion/',
  }),
  mn:Object.freeze({
    subject:'[SYNK] Таны хүсэлт амжилттай бүртгэгдлээ (Дугаар: {{receiptNo}})',
    body:'Сайн байна уу, SYNK байна.\nТаны хүсэлт амжилттай бүртгэгдлээ.\n\nБүртгэлийн дугаар: {{receiptNo}}\nБүртгэсэн цаг: {{receivedAtKst}} (KST)\nХариу өгөх цаг: Ажлын өдрүүдэд 10:00-19:00 (KST) дарааллаар шалгаж хариу өгнө.\n\nБүртгүүлсэн мэдээллээ шалгах эсвэл устгуулах бол доорх хаягаар хандана уу.\nhttps://synk.im/data-deletion/',
  }),
});

// 2026-12-07 확정 FAQ 답변 초안. 자동 외부 발송하지 않는다(draftOnly).
export const FAQ_DRAFTS=Object.freeze({
  faq_launch_schedule:'SYNK 교육 앱과 유학·취업 전용 SYNK PATH는 2027년 2월 정식 출시를 목표로 준비 중입니다. 사전예약은 교육 앱(https://synk.im/reserve/)과 유학·취업 전용(https://synk.im/reserve/path/)에서 무료로 신청하실 수 있습니다.',
  faq_solio_install:'솔리오 미리보기판은 Windows 64비트와 macOS 13 이상에서 이용하실 수 있습니다. 홈페이지(https://synk.im/#platform)에서 설치 파일을 내려받으신 뒤, Windows에서는 추가 정보 후 실행을, Mac에서는 시스템 설정 개인정보 보호 및 보안에서 그대로 열기를 선택해 주세요.',
  faq_ad_pricing:'SYNK 마케팅 광고 제작은 제품 사진 5장 9.9만원부터, 15초 세로 광고 29만원부터, 30초 광고와 편집본 59만원부터 안내합니다. 60초 통합 진단(https://synk.im/studio/fit/)에서 업종과 목적을 고르시면 예상 구성과 준비 메모를 바로 확인하실 수 있습니다.',
  faq_study_fee:'SYNK 라이프 한국 유학은 수속비를 사전에 모두 공개하는 정찰제로 준비 중입니다. 계약 시 착수금 일부만 받고 잔금은 대학 합격 후 정산하며, 불합격 시 잔금은 받지 않습니다. 60초 유학 자격·비용 확인(https://synk.im/study-abroad/check/)에서 예상 비용을 먼저 확인하실 수 있습니다.',
  faq_ai_training:'SYNK 아카데미 AI 실무 교육은 90분 특강, 4시간 워크숍, 7시간 하루 마스터 과정, 기관 맞춤 4주 과정으로 진행합니다. 대상별 커리큘럼과 진행 형태는 https://synk.im/ai/ 에서 확인하실 수 있으며, 대상·일정·인원을 알려 주시면 맞춤 제안서를 준비하겠습니다.',
});

// 부서별 기본 답변 초안(일반 · 긴급). 2026-12-07 네온 검토 완료 · 확정 문구다. 자동 발송하지 않고 사람이 확인해 보낸다(draftOnly).
export const DEPARTMENT_DRAFTS=Object.freeze({
  ARTIST:'아티스트 관련 문의를 남겨 주셔서 감사합니다. 관심 있는 캐릭터나 IP, 원하시는 협업 형태와 일정을 확인해 안내드리겠습니다.',
  CONTENTS:'콘텐츠 협업 문의를 남겨 주셔서 감사합니다. 원하시는 콘텐츠 형식과 채널, 일정을 확인해 안내드리겠습니다.',
  ACADEMY:'아카데미 교육 문의를 남겨 주셔서 감사합니다. 교육 대상과 인원, 원하시는 주제와 일정을 확인해 안내드리겠습니다.',
  LIFE:'라이프 문의를 남겨 주셔서 감사합니다. 관심 있는 과정과 희망 시기를 확인해 확정된 내용만 안내드리겠습니다.',
  MARKETING:'마케팅 문의를 남겨 주셔서 감사합니다. 업종과 목적, 원하시는 결과물과 일정을 확인해 안내드리겠습니다.',
  SHIFT:'SHIFT 문의를 남겨 주셔서 감사합니다. 사용 중인 환경과 겪으신 상황, 원하시는 결과를 확인해 안내드리겠습니다.',
  ALL:'문의해 주셔서 감사합니다. 보내 주신 내용을 확인한 뒤 안내드리겠습니다.',
});

export const URGENT_REASON_LABELS=Object.freeze({payment_refund:'결제 또는 환불',outage:'서비스 장애',privacy_rights:'개인정보 요청',paid_request:'유료 의뢰'});
export const CS_DEPARTMENTS=Object.freeze(['ARTIST','CONTENTS','ACADEMY','LIFE','MARKETING','SHIFT']);

// 분류 칸(category · type · source)에만 맞추는 영문 키. 고객 원문에는 대지 않는다(「my life」 같은 글이 부서를 바꾸지 않게).
const DEPARTMENT_IDS=[
  ['ARTIST',['artist']],
  ['CONTENTS',['contents']],
  ['ACADEMY',['lab','shift-lecture','shift-agency','academy']],
  ['LIFE',['path-career','life']],
  ['MARKETING',['pulse','marketing']],
  ['SHIFT',['shift-automation','shift','solio-app']],
];
// 원문 · 유형 글에 맞추는 낱말. 위에서부터 먼저 맞는 부서를 고른다.
const DEPARTMENT_WORDS=[
  ['ARTIST',/아티스트|버추얼\s*아이돌|캐릭터\s*굿즈|몽글\s*굿즈|이모티콘/iu],
  ['CONTENTS',/웹\s*드라마|숏폼\s*협업|라디오|콘텐츠\s*제휴/iu],
  ['ACADEMY',/한국어|TOPIK|AI\s*강의|출강|워크숍|기업\s*교육|강사/iu],
  ['LIFE',/유학|(?<![가-힣])비자|정착|취업\s*연계|일터\s*체험/iu],
  ['MARKETING',/광고|브랜딩|마케팅|영상\s*제작\s*의뢰|견적/iu],
  ['SHIFT',/솔리오|모티프|업무\s*자동화|앱\s*오류/iu],
];
const lower=value=>String(value||'').trim().toLowerCase();

export function inferDepartment({message='',type='',category='',source=''}={}){
  const ids=[category,source,type].map(lower).filter(Boolean);
  for(const [dept,keys]of DEPARTMENT_IDS)if(ids.some(id=>keys.includes(id)))return dept;
  for(const field of [category,type,message]){
    const text=String(field||'');if(!text)continue;
    for(const [dept,pattern]of DEPARTMENT_WORDS)if(pattern.test(text))return dept;
  }
  return 'ALL';
}

const URGENT_PATTERNS=[
  // 「사전예약은 결제가 필요한가요?」 같은 사전 질문은 긴급이 아니다. 결제 사고(오류 · 실패 · 중복 · 취소)와 환불만 본다(「결제가 안 돼요」「결제가 되지 않아요」처럼 조사·활용을 함께 잡는다).
  ['payment_refund',/환불|이중\s*결제|결제(?:가|를|도|는|에|했는데)?\s*(?:오류|실패|취소|중복|두\s*번|2번|안\s*됨|안\s*돼|안\s*되|되지\s*않|문제)|두\s*번\s*(?:빠져나|결제|청구)|카드\s*승인(?:이|을)?\s*(?:오류|취소|중복|실패)|영수증\s*(?:발급|재발급|오류)|\brefund\b|\bchargeback\b|double\s+charge|charged\s+twice|billing\s+error|payment\s+(?:failed|error|did\s+not\s+go\s+through)|буцаалт|төлбөр\s*буцаах|давхар\s*төлбөр|төлбөрийн\s*алдаа/iu],
  // 「발달 장애」 · 「장애인」 · 「장애 인식」 · 「장애 학생」 · 「접속 안내」 · 「로그인 안전/안 해도」 · 「서버 500대」 · 「화면 멈춤 효과」 · 「crash course」는 장애로 보지 않는다.
  ['outage',/(?:접속|로그인)(?:이|을|도|은|는)?\s*(?:불가|할\s*수\s*없|되지\s*않|안\s*(?:됨|돼|되|됩|열|들))|(?<!발달\s*|시각\s*|청각\s*|지체\s*|정신\s*|학습\s*|언어\s*)장애(?!\s*(?:인식|학생|아동|청소년)|인)|(?:http\s*)?500\s*(?:에러|오류|error)|(?:서버|http)\s*(?:에러|오류|error)?\s*500(?![\d,.]|\s*(?:대|건|명|개|원|만))|(?:에러|오류|error)\s*(?:코드\s*)?500(?![\d,.]|\s*(?:대|건|명|개|원|만))|(?:앱|화면|프로그램|페이지|서버|결제|실행|사이트)(?:이|가)?\s*(?:계속\s*)?(?:멈춤(?!\s*효과)|멈췄|멈춰|안\s*열려|안\s*열립)|먹통|크래시|서버\s*(?:오류|에러|다운)|\boutage\b|(?:service|site|app|website|server)\s+(?:is\s+)?down\b|can(?:not|['’]t)\s+log\s*in|\bcrash(?:es|ed|ing)?\b(?!\s+course)|500\s+error|нэвтэрч\s*чадахгүй|холбогдохгүй|алдаа\s*500|ажиллахгүй\s*байна/iu],
  ['paid_request',/유료\s*의뢰|제작\s*의뢰|출강\s*확정|견적\s*요청|계약\s*문의|기업\s*워크숍\s*의뢰|대행\s*의뢰|공식\s*제안서|paid\s+inquiry|quote\s+request|\bcontract\b|enterprise\s+training/iu],
];
// 권리 요청: 대상(개인정보 · 데이터 · 회원 · 계정 · 이름 · 연락처)과 행동(삭제 · 열람 · 탈퇴)이 같은 문장(절) 안에 함께 있을 때만 본다.
// 「이메일 열람률」 · 「마케팅 캠페인을 잠시 중단」 · 「연락이 중단된 건가요?」처럼 권리와 무관한 문장은 권리 요청이 아니다.
const PRIVACY_SUBJECT=/개인\s*정보|내\s*정보|제\s*정보|저의\s*정보|제\s*데이터|내\s*데이터|회원\s*정보|회원|계정|이름|성함|연락처|이메일|전화번호/u;
const PRIVACY_ACTION=/삭제|지워|파기|열람(?!률)|탈퇴/u;
const PRIVACY_WITHDRAW=/(?:개인\s*정보|수집|마케팅\s*수신|광고\s*수신|안내\s*메일).{0,18}(?:동의\s*철회|철회|중단|거부)|연락\s*(?:동의\s*철회|거부|중지)|동의\s*철회|회원\s*탈퇴|탈퇴\s*(?:부탁|요청|하고|원합|진행)/u;
const PRIVACY_ENGLISH=/\b(?:delete|remove|erase|export|copy)\s+(?:to\s+)?(?:all\s+(?:of\s+)?)?my\s+(?:personal\s+)?(?:data|information|info|name|email|phone|account)\b|\baccess\s+(?:to\s+)?(?:all\s+(?:of\s+)?)?my\s+(?:personal\s+)?(?:data|information|info|name|email|phone|account(?!\s+settings))\b|\bwithdraw\s+(?:my\s+)?consent\b|\bgdpr\b|\bprivacy\s+request\b/iu;
// 몽골어는 격 변화(мэдээллийг · мэдээллээ · нэрийг)를 함께 잡도록 어간으로 본다.
const PRIVACY_MONGOLIAN=/(?:хувийн\s*)?мэдээл\S*\s*(?:ээ|ийг|ыг)?\s*устг|нэр\S*\s*устг|зөвшөөр\S*\s*цуцл/iu;
const EMAIL_IN_TEXT=/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const clauses=text=>String(text||'').replace(EMAIL_IN_TEXT,match=>match.replaceAll('.','\u0000')).split(/[\n.!?。！？]+/u).map(part=>part.replaceAll('\u0000','.').trim()).filter(Boolean);
export function privacyRightsRequested(text){
  if(PRIVACY_ENGLISH.test(text)||PRIVACY_MONGOLIAN.test(text))return true;
  return clauses(text).some(part=>(PRIVACY_SUBJECT.test(part)&&PRIVACY_ACTION.test(part))||PRIVACY_WITHDRAW.test(part));
}

export function urgentReasonsFor({message='',type='',confirmedPrivacy=false}={}){
  const text=[String(type||''),String(message||'')].join('\n');
  const reasons=[];
  for(const [reason,pattern]of URGENT_PATTERNS)if(pattern.test(text))reasons.push(reason);
  if(confirmedPrivacy===true||privacyRightsRequested(message))reasons.push('privacy_rights');
  return ['payment_refund','outage','privacy_rights','paid_request'].filter(reason=>reasons.includes(reason));
}

const FAQ_PATTERNS=[
  ['faq_launch_schedule',/출시일|언제\s*출시|출시\s*(?:는|가|일정|예정|언제)|오픈\s*예정|사전\s*예약/u],
  ['faq_solio_install',/솔리오\S{0,3}\s*(?:설치|다운로드|다운)|윈도우\s*보호|windows\s*보호|맥\s*(?:에서\s*)?(?:안\s*)?열|mac\s*(?:에서\s*)?(?:안\s*)?열|pc\s*앱\s*설치/iu],
  ['faq_ad_pricing',/광고\s*가격|광고\s*비용|(?<![가-힣])정가|(?:광고|사진|영상)[\s\S]{0,40}얼마|얼마[\s\S]{0,40}(?:광고|사진|영상)/u],
  ['faq_study_fee',/유학\s*비용|수속비|정찰제|불합격/u],
  ['faq_ai_training',/ai\s*강의|출강|커리큘럼|워크숍|강사\s*소개/iu],
];
// FAQ는 고객이 직접 쓴 본문에서만 찾는다(양식이 고정으로 붙이는 유형 제목 「SHIFT · 학교·기업·기관 AI 강의」로는 고르지 않는다).
export function faqFor({message=''}={}){
  const text=String(message||'');
  for(const [id,pattern]of FAQ_PATTERNS)if(pattern.test(text))return id;
  return null;
}

function iso(value,fallback){const time=Date.parse(value);return Number.isFinite(time)?new Date(time).toISOString():fallback;}
const addHours=(at,hours)=>new Date(Date.parse(at)+hours*HOUR).toISOString();

export function classifyCsTriage({message='',type='',category='',source='',locale='ko',createdAt,confirmedPrivacy=false,isTest=false}={}){
  if(isTest===true)return {tier:'ignored',dept:'ALL',urgentReasons:[],faqId:null,slaHours:null,slaDueAt:null,shouldNotifyTelegram:false,draft:''};
  const created=iso(createdAt,new Date().toISOString());
  const dept=inferDepartment({message,type,category,source});
  const urgentReasons=urgentReasonsFor({message,type,confirmedPrivacy});
  // 응대 목표(slaDueAt)는 긴급 2시간 · 그 밖 24시간, 미응답 승격(escalationDueAt)은 모든 등급이 24시간이다.
  const escalationDueAt=addHours(created,ESCALATION_HOURS);
  if(urgentReasons.length)return {tier:'urgent',dept,urgentReasons,faqId:null,slaHours:2,slaDueAt:addHours(created,2),escalationDueAt,shouldNotifyTelegram:true,draft:DEPARTMENT_DRAFTS[dept],draftOnly:true};
  const faqId=faqFor({message});
  if(faqId)return {tier:'faq',dept,urgentReasons:[],faqId,slaHours:24,slaDueAt:addHours(created,24),escalationDueAt,shouldNotifyTelegram:false,draft:FAQ_DRAFTS[faqId],draftOnly:true};
  return {tier:'normal',dept,urgentReasons:[],faqId:null,slaHours:24,slaDueAt:addHours(created,24),escalationDueAt,shouldNotifyTelegram:false,draft:DEPARTMENT_DRAFTS[dept],draftOnly:true};
}

const normalLocale=locale=>Object.hasOwn(FIXED_RECEIPT_TEMPLATES,locale)?locale:'ko';
export function formatKst(value){
  const time=Date.parse(value);if(!Number.isFinite(time))return '';
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(time)).map(part=>[part.type,part.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}
// 화면 · 메일에 보이는 짧은 접수 번호. 문의 id에서 정해지므로 다시 불러도 같다.
export function receiptNumberFor(inquiryId,createdAt){
  const kst=formatKst(createdAt)||formatKst(new Date().toISOString());
  return 'CS-'+kst.slice(2,10).replaceAll('-','')+'-'+sha('cs-receipt\0'+inquiryId).slice(0,6).toUpperCase();
}
const RECEIPT_NO=/^[A-Za-z0-9-]{4,40}$/;

export function buildFixedReceipt({receiptNo,receivedAt,locale='ko'}={}){
  if(typeof receiptNo!=='string'||!RECEIPT_NO.test(receiptNo))throw fail('CS_RECEIPT_INVALID','접수 번호를 확인해 주세요.');
  const chosen=normalLocale(locale),template=FIXED_RECEIPT_TEMPLATES[chosen];
  const receivedAtKst=formatKst(receivedAt);if(!receivedAtKst)throw fail('CS_RECEIPT_INVALID','접수 시각을 확인해 주세요.');
  const fill=text=>text.replaceAll('{{receiptNo}}',receiptNo).replaceAll('{{receivedAtKst}}',receivedAtKst);
  return {locale:chosen,subject:fill(template.subject),body:fill(template.body),fixedTemplateVersion:FIXED_RECEIPT_VERSION,receiptNo,receivedAtKst};
}

const dispatchId=key=>'dispatch-'+sha('cs-receipt-dispatch\0'+key).slice(0,48);
// 이미 보냈거나 보내는 중이거나 보낼 수 없는 줄은 다시 보내지 않는다. 실패 줄은 retryFailed일 때만 다시 잡는다.
// 보내는 중(sending · queued)으로 5분 넘게 멈춘 줄(서버가 보내다 죽은 줄)은 retryFailed일 때 다시 잡는다. 발송 상한(rate_limited)은 다시 보내지 않는다.
const SETTLED_MAIL=new Set(['sent','sending','queued','template_only','rate_limited']);
const IN_FLIGHT_MAIL=new Set(['sending','queued']);
const RETRYABLE_MAIL=new Set(['failed','relay_off','relay_upgrade_needed','test_disabled']);
export function websiteReceiptStatus(store,id){
  const r=store.get(DISPATCHES,dispatchId('website-form:'+id));
  if(!r||r.inquiryId!==id)return null;
  return {status:SETTLED_MAIL.has(r.mailStatus)||RETRYABLE_MAIL.has(r.mailStatus)?r.mailStatus:'unknown',
    language:['ko','en','mn'].includes(r.locale)?r.locale:null,at:iso(r.settledAt||r.dispatchedAt,null)};
}
const mailStatusOf=value=>value?.ok===false?(RETRYABLE_MAIL.has(value?.mailStatus)||value?.mailStatus==='rate_limited'?value.mailStatus:'failed'):'sent';
const inTransaction=(store,fn)=>store.db?.isTransaction?fn():store.transaction(fn);
// 같은 idempotencyKey로는 한 번만 보낸다. 보낼 권리는 한 거래(BEGIN IMMEDIATE) 안에서 먼저 잡은 호출만 갖는다.
// 메일 실패는 접수를 막지 않고 mailStatus로만 남는다. 받는 주소는 저장하지 않는다.
export function dispatchFixedReceipt({store,inquiryId,receiptNo,receivedAt,locale='ko',idempotencyKey,sendMail,recipientEmail,retryFailed=false,isAlive=null,clock=()=>new Date().toISOString()}={}){
  if(!store)throw new TypeError('store is required');
  if(typeof inquiryId!=='string'||!inquiryId||inquiryId.length>200)throw fail('CS_RECEIPT_INVALID','문의 번호를 확인해 주세요.');
  const key=typeof idempotencyKey==='string'&&idempotencyKey?idempotencyKey.slice(0,200):'receipt:'+inquiryId;
  const id=dispatchId(key);
  const canSend=typeof sendMail==='function'&&typeof recipientEmail==='string'&&recipientEmail.length<=254&&EMAIL.test(recipientEmail);
  const claimed=inTransaction(store,()=>{
    if(store.get(WEBSITE_ERASED,inquiryId)||(typeof isAlive==='function'&&!isAlive()))return {erased:true};
    const existing=store.get(DISPATCHES,id);
    const stale=!!existing&&IN_FLIGHT_MAIL.has(existing.mailStatus)&&Date.parse(clock())-Date.parse(existing.dispatchedAt)>=STALE_MS;
    const retryable=retryFailed===true&&canSend&&existing?.locale===normalLocale(locale)&&(RETRYABLE_MAIL.has(existing?.mailStatus)||stale);
    if(existing&&!retryable)return {duplicate:true,record:existing};
    const receipt=existing?buildFixedReceipt({receiptNo:existing.receiptNo,receivedAt:existing.receivedAt||receivedAt,locale:existing.locale}):buildFixedReceipt({receiptNo,receivedAt,locale});
    const attemptToken=canSend?randomUUID():null;
    const record={...(existing||{}),id,idempotencyKey:key,inquiryId,receiptNo:receipt.receiptNo,locale:receipt.locale,fixedTemplateVersion:FIXED_RECEIPT_VERSION,
      receivedAt:existing?.receivedAt||iso(receivedAt,clock()),dispatchedAt:clock(),mailStatus:canSend?'sending':'template_only',...(attemptToken?{attemptToken}:{}),...(existing?{attempts:(existing.attempts||1)+1}:{attempts:1})};
    store.put(DISPATCHES,id,record);
    return {duplicate:false,retried:!!existing,record,receipt,attemptToken};
  });
  if(claimed.erased)return null;
  if(claimed.duplicate){
    const record=claimed.record;
    return {duplicate:true,receipt:buildFixedReceipt({receiptNo:record.receiptNo,receivedAt:record.receivedAt||receivedAt,locale:record.locale}),record};
  }
  let {record}=claimed;const {receipt,attemptToken}=claimed;
  if(canSend){
    const save=status=>{try{inTransaction(store,()=>{const current=store.get(DISPATCHES,id);if(!current||current.attemptToken!==attemptToken||current.mailStatus==='sent')return;record={...current,mailStatus:status,settledAt:clock()};store.put(DISPATCHES,id,record);});}catch{/* 저장소가 닫힌 뒤의 늦은 결과는 버린다 */}};
    try{
      const result=sendMail({to:recipientEmail,subject:receipt.subject,text:receipt.body,receiptNo:receipt.receiptNo,inquiryId,locale:receipt.locale,fixedTemplateVersion:FIXED_RECEIPT_VERSION});
      if(result&&typeof result.then==='function'){
        save('queued');
        result.then(value=>save(mailStatusOf(value)),()=>save('failed'));
      }else save(mailStatusOf(result));
    }catch{save('failed');}
  }
  return {duplicate:false,retried:claimed.retried,receipt,record};
}

export function formatUrgentTelegramAlert({receiptNo,urgentReasons=[],dept='ALL',receivedAt,receivedAtKst,origin='',inquiryId,source=''}={}){
  const reasonLabels=urgentReasons.map(reason=>URGENT_REASON_LABELS[reason]||'확인 필요');
  const at=receivedAtKst||formatKst(receivedAt);
  return `[SYNK 긴급 CS] 접수번호 ${receiptNo}\n구분: ${reasonLabels.join(', ')} (${dept})\n접수: ${at} KST\n확인: ${crmInquiryHref(origin,inquiryId,source)}`;
}
// 회사 프로그램에서 그 문의를 연다. 직접 문의(socialInbox)는 SNS 문의함, 양식 응답은 CRM 문의함으로 보낸다.
export const crmInquiryHref=(origin,inquiryId,source='')=>{
  const base=String(origin||'').replace(/\/+$/,'');
  return source==='website-inquiry'
    ?`${base}/?tab=social&section=inbox&inboxId=${encodeURIComponent(inquiryId)}`
    :`${base}/?tab=crm&section=inquiries&inquiryId=${encodeURIComponent(inquiryId)}`;
};

// 답을 기다리는 손님 글 알림(2026-12-25). 긴급이 아닌 상품 문의와 솔리오 앱의 고장 · 문의도 텔레그램으로 한 건에 한 줄 알린다.
// 줄에는 여기 적어 둔 상품 이름과 주제만 싣는다. 이름 · 연락처 · 원문은 물론 손님이 적은 유형 글도 옮기지 않는다.
const PRODUCT_NAMES=Object.freeze({lab:'한국어 교육','shift-lecture':'AI 강의','shift-agency':'강사 섭외','shift-automation':'업무 자동화','shift-business':'기관과 기업 의뢰','path-career':'유학과 취업',life:'유학과 취업',
  pulse:'제작과 작품 이용',release:'출시 소식',artist:'캐릭터와 굿즈',contents:'콘텐츠',academy:'한국어와 AI 교육',marketing:'광고와 브랜딩',shift:'솔리오와 AI 도구'});
// 홈페이지 화면이 첫 줄에 붙이는 이름. 손님이 대괄호로 적은 말을 옮기지 않으려고 정해 둔 줄만 본다.
const FORM_NAMES=new Map([['[한글 이름 선물 견적]','한글 이름 선물 견적'],['[Hangul name gift quote]','한글 이름 선물 견적'],['[호텔 프런트 교육 견적]','호텔 프런트 교육 견적'],['[Hotel front desk training quote]','호텔 프런트 교육 견적'],
  ['[솔리오 맞춤 설정 상담]','솔리오 맞춤 설정 상담'],['[수업 복습 문의]','수업 복습'],['[SYNK EXPERIENCE 팀 소통 XR 워크숍 가견적 문의]','팀 소통 XR 워크숍 견적'],['[SYNK EXPERIENCE 기억의 소풍 기관 방문 가견적 문의]','기억의 소풍 방문 견적'],['[오늘 세 가지]','오늘 세 가지 답장'],
  ['[기관 시범 수업과 안내 신청]','기관 시범 수업'],['[Байгууллагадаа туршилтын хичээл авах хүсэлт]','기관 시범 수업'],['[Trial class for an institution]','기관 시범 수업'],['[Trial class and info request for institutions]','기관 시범 수업']]);
const formName=view=>FORM_NAMES.get(String(view.message||'').normalize('NFC').trim().split(/\r?\n/u)[0].trim())||'';
// 고장은 앱이나 화면이 바로 이어지는 말로 안 된다고 할 때만이다(「버튼이 안 눌려요」, 「로그인이 안 됩니다」). 「사이트에 가격이 안 나와요」, 「토요일에는 안 되나요」,
// 「강의 화면 공유는 되나요」, 「오류 없이 만드는 법」, 「쓰기 점수가 안 나와요」처럼 앱 이야기와 안 된다는 말이 한 글에 있기만 한 것은 고장이 아니다.
const PART=String.raw`(?:솔리오|앱|어플|프로그램|사이트|홈페이지|페이지|링크|버튼|창|화면|영상|알림|로그인|접속|가입|첨부|설치|저장|다운로드|업데이트|업로드|재생|실행)(?:이|가|은|는|도|을|를|에|만)?\s*`;
// 앱과 「안 켜져요」 사이에 낄 수 있는 말. 다른 주어나 값, 일정이 끼면(「사이트에 가격이」) 앱이 안 된다는 말이 아니다.
const NOT_BETWEEN=String.raw`(?!\S*(?:이|[^다\s]가|은|는|을|를)\s|(?:가격|비용|금액|요금|일정|시간표|정보|안내|주소|후기))`,between=max=>String.raw`(?:${NOT_BETWEEN}\S{1,12}\s+){0,${max}}`;
const FAILS=new RegExp([
  String.raw`${PART}${between(4)}(?:안\s*(?:켜|열|눌|떠|뜨|뜹|넘어가|움직|울)|(?:켜|열리|눌리|뜨|작동하|실행되|넘어가|움직이)지\s*(?:가\s*)?않|멈(?:춰|췄|춥|춤|추(?!는\s*법|지))|꺼(?:져|졌|집|짐)|튕(?:겨|겼|깁|김|기)|이상(?:해|합|하네))`,
  String.raw`${PART}(?:\S{1,12}(?:에서|에서는|으로|로|부터|는데|면|다가)\s+)?(?:(?:자꾸|계속|아예|전혀|잘|아직|지금|갑자기|오늘|또|왜|다시|여전히|제대로)\s*){0,3}(?:안\s*(?:돼|되|됩|됨|된)|되지\s*(?:가\s*)?않)`,
  String.raw`(?:화면|영상|소리|음성|글자|자막|사진|이미지)(?:이|가|은|는|도|들이)?\s*${between(2)}(?:안\s*(?:나[오와온옵]|보[이여인입]|들[리려린립])|(?:보이|나오|들리)지\s*(?:가\s*)?않|깨(?:져|졌|지|집|짐))(?!\s*있)`,
  String.raw`${PART}[^.!?\n]{0,30}아무(?:것도|\s*반응(?:이|도)?)\s*(?:안\s*(?:나|보|떠|뜨)|없)|인증\s*(?:번호|메일|문자)[^.!?\n]{0,12}(?:안\s*(?:와|왔|오|옵)|오지\s*않)|링크[^.!?\n]{0,8}잘못`,
  // 화면이 하는 말을 옮긴 글: 「만료됐다고 나와요」, 「없는 방이라고 떠요」
  String.raw`(?:만료|실패|없|잘못|거부|차단|초과|오류|에러)[^.!?\n]{0,12}(?:다고|라고)\s*(?:자꾸\s*|계속\s*)?(?:나[오와온옵]|떠|뜨|뜹|떴)|\b404\b`,
  String.raw`(?:솔리오|앱|저장|파일|자료|기록|데이터)[^.!?\n]{0,50}(?:사라졌|날아갔|없어졌|지워졌)`,
  String.raw`(?<!(?:문법|맞춤법|띄어쓰기|번역|발음|문장|표현)\s?)(?:오류|에러)(?:\s*(?:메시지|코드|창|화면|문구))?(?:가|이|만|도|는)?\s*(?:자꾸|계속|또)?\s*(?:나(?!은)|났|납|떠|뜨|뜹|떴|뜬|발생|생기|생겨|생겼|입니|예요|이에)`,
  String.raw`${PART}(?:오류|에러)(?!\s*(?:없|를|을))|고장\s*(?:났|나서|나네|나요|난\s*(?:것|거|듯)|이\s*(?:났|나)|인\s*(?:것|거|듯|가)|입니|이에|예요|신고|문의)|먹통|버그(?:가|인|예요|네요|\s*(?:있|신고|제보|같|발견))|무한\s*로딩|(?:흰|하얀|검은|까만|빈)\s*화면`,
  String.raw`\b(?:solio|app|(?:web)?site|link|log[\s-]?in|page|button|screen|video|audio|sound|download|install(?:er|ation)?|update)s?\b(?:\s+(?:is|are|just|still|also|now|always|page|button|link|on\s+my\s+\w+))*\s*(?:(?:isn|aren)['’]?t\s+(?:working|loading|opening|playing|responding)|\bnot\s+(?:working|loading|opening|playing|responding)|\b(?:(?:do|does|did)(?:n['’]?t|\s+not)|won['’]?t)\s+(?:work|open|load|start|play|respond|launch)|\bkeeps?\s+(?:buffer|stop|freez|crash|load|clos|logg|disconnect|restart)\w*|\b(?:crash|freez)(?:es|ed|ing|e)?\b|\b(?:broken|down|stuck|frozen|blank)\b)`,
  String.raw`\b(?:i|we)\s+(?:can(?:['’]?t|not|\s+not)|couldn['’]?t|(?:am|are)\s+unable\s+to)\s+(?:log\s*in|sign\s*in|open|install|download|access|load|play|launch)\b|\bnone\s+of\b[^.!?\n]{0,60}\b(?:load|work|open|play)(?:s|ing)?\b`,
  String.raw`\b(?:i|we|it|screen|page|site|app|solio|there)\b[^.!?\n]{0,20}(?:\b(?:get|got|getting|see|seeing|shows?|showing|says?|gives?|is|are)|['’]s)\s+(?:an?\s+|this\s+|the\s+)?(?:(?!grammar|spelling)\w+\s+)?errors?\b|\b(?:found|report(?:ing)?|there(?:['’]s|\s+(?:is|are)))\s+(?:an?\s+|some\s+)?bugs?\b`,
  String.raw`(?:апп|сайт|програм|линк|холбоос|хуудас|товч|видео|solio)\p{L}*[^.!?\n]{0,30}(?:ажилла(?:хгүй|даггүй)|нээгд(?:эхгүй|дэггүй)|орохгүй|хаагд(?:аад|даг|аж)|гацаж|гацаад)(?!\s*(?:юу|бол))|алдаа\s*(?:гар|заа|өг)`,
].join('|'),'giu');
// 「맥에서 안 되나요?」, 「안 켜지면 어떻게 하나요?」, "if the app does not work"는 되는지 미리 묻는 말이고, 「보안 때문에 설치가 안 됩니다」는 사정이다. 까닭을 묻거나(왜) 자꾸 그렇다고 하면 고장이다.
const isBroken=text=>[...text.matchAll(FAILS)].some(found=>{
  const before=text.slice(0,found.index).split(/[.!?。！？\n]/u).at(-1),after=text.slice(found.index+found[0].length);
  return /왜|자꾸|계속|갑자기/u.test(found[0])||!/\bif\b|때문에/iu.test(before)&&!/^[가-힣]{0,3}(?:나요|까요|가요|는지|은지|면|도(?![가-힣]))|^니까|^\s*(?:이\s*)?(?:나면|났을\s*때|시(?:에|\s|$))/u.test(after);
});
// 앞에서부터 둘까지 싣는다.
const TOPICS=[
  ['견적',/견적|\b(?:quote|quotation|estimate)\b|үнийн\s*санал/iu],
  ['비용',/비용|가격|얼마(?!나?\s*(?:걸|오래|자주|동안))|요금|학비|금액|단가|(?:수강|강사|수업|사용|이용)료|(?:제작|수속|수업|교육)비(?!자)|(?<![가-힣])값(?!진|지)|\b(?:how\s+much|costs?|pric(?:e|es|ing)|fees?|tuition)\b|(?<!\p{L})үнэ(?:тэй|гүй|ийн|ийг|г)?(?!\p{L})|төлбөр/iu],
  ['일정',/일정(?!한|하게)|언제(?!나|든)|기간|시간표|개강|출시일|얼마나\s*(?:걸|오래)|\b(?:when\s+(?:do|does|is|are|can|will)|schedule|start\s+dates?|deadline|how\s+long)\b|хэзээ|хуваарь/iu],
  ['출강',/출강|방문\s*(?:강의|교육|수업)/u],
  ['신청',/신청|등록\s*(?:하고|하려|할|방법|가능)|\b(?:apply|sign\s*up|register|enrol+\w*)\b|бүртгүүл|элсэ/iu],
  ['구성',/구성(?!원)|커리큘럼|목차|\b(?:curriculum|syllabus)\b|хөтөлбөр/iu],
  ['구매',/구매|구입|사고\s*싶|살\s*수\s*있|\b(?:buy|purchase)\b|худалдан\s*ав/iu],
  ['협업',/협업|제휴|협력(?!사|업체)|\b(?:collaborat\w*|partnership)\b|хамтран/iu],
  ['설치',/설치|다운로드|내려받|\b(?:install|download)\w*|суулга/iu],
  ['상담',/상담(?!사|원)|\bconsult(?:ation|ing)?\b|зөвлөгөө/iu],
];
// 화면이 덧붙인 줄은 손님의 물음이 아니다(「함께 보낸 견적」은 손님이 체험에서 만든 자기 가게 상품의 값이다).
const APPENDED=/^(?:들어온 곳|다시 등록|다시 신청|함께 보낸 견적)\s*[:：]|^\[SYNK SNS /u;
const askedText=view=>authoredMessage(view).split('\n').filter(line=>!APPENDED.test(line)).join('\n').slice(0,4000);
function askedTopics(text,product=''){
  if(isBroken(text))return '고장';
  const found=TOPICS.filter(([name,pattern])=>pattern.test(text)&&!product.includes(name)).map(([name])=>name);
  const [first,second]=found[0]==='견적'?found.filter(name=>name!=='비용'):found;
  return !first?'':!second?first:first+((first.charCodeAt(first.length-1)-0xac00)%28?'과 ':'와 ')+second;
}
// 분류가 고른 유형을 먼저 쓴다. 여러 상품이 함께 든 유형일 때만 본문에서 한 번 더 좁힌다.
function productFor(view,text){
  const category=String(view.classification?.category||''),dept=inferDepartment({message:view.message,type:view.type,category});
  const id=Object.hasOwn(PRODUCT_NAMES,category)?category:dept==='ALL'?'':dept.toLowerCase();
  if(/솔리오|\bsolio\b/iu.test(text))return '솔리오';
  if(!['lab','shift-lecture','shift-agency','shift-automation','path-career','life'].includes(id)){
    const book=/(?<![가-힣])책(?!임|정|상|방|망)|전자책|\be-?books?\b|\bbooks\b|\b(?:the|your|this)\s+book\b|(?<!\p{L})ном(?:ын|ыг)?(?!\p{L})/iu.test(text);
    const video=/(?:광고|홍보)\s*영상|영상\s*(?:광고|제작)|\b(?:ad|commercial|promo\w*)\s+videos?\b/iu.test(text);
    if(video&&(!book||['marketing','pulse'].includes(id)))return '광고 영상';
    if(book)return '책';
  }
  if(id==='academy'){
    const korean=/한국어|토픽|\btopik\b/iu.test(text),ai=/(?<![a-z])ai(?![a-z])|인공지능|gpt|지피티/iu.test(text);
    if(korean!==ai)return korean?PRODUCT_NAMES.lab:'AI 교육';
  }
  return PRODUCT_NAMES[id]||'';
}
// 우리에게 무엇을 팔려는 글. 「도시락을 납품해 드려요」처럼 자기 장사를 파는 말로 소개한 뒤 맡기는 손님이 많아 말투만으로는 가를 수 없다. 거른 손님은 답을 못 받고, 잘못 울린 파는 글은
// 소리 없는 한 줄일 뿐이라, 검색 노출이나 매출을 늘려 주겠다는 뻔한 말이 있고 우리에게 묻거나 부탁하는 말이 하나도 없을 때만 거른다. 나머지 파는 글은 울려도 그대로 둔다.
const PITCHES=[
  /\b(?:we|i|our\s+(?:team|agency|company|experts?))\b[^.!?\n]{0,80}\b(?:help|boost|improve|increase|grow|rank|generate|promote|redesign|optimi[sz]e|drive)\b(?:(?!\b(?:our|my)\b)[^.!?\n]){0,60}(?<!\b(?:with|through|from|by|via|using)\s)\byour\s+(?:web\s?site|site|business|company|brand|sales|traffic|rankings?|revenue|channel|store|online\s+presence)\b/iu,
  /\b(?:seo|backlinks?|guest\s+posts?|link[\s-]building|lead\s+generation|web\s+design)\b[^.!?\n]{0,60}\b(?:services?|packages?|offers?|pricing|proposal|audit)\b/iu,
  /(?:상위\s*노출|백링크|체험단|바이럴|검색\s*최적화|구독자|팔로워|방문자|매출|(?:마케팅|광고|홍보|제작)\s*대행|정책\s*자금)[^\n]{0,80}(?:도와|올려|늘려|높여|(?:제공|소개|진행|대행|제작|컨설팅|보장)(?:해|을|를)?|해)\s*드(?:립|리|려|릴|린)/iu,
];
const ASKS_US=new RegExp([
  String.raw`견적(?:을|이|도|서를)?\s*(?:요청|문의|부탁|받(?!아\s*보세)|알|좀|주시|주세|필요|원)|(?:의뢰|신청|수강|구매|주문|예약)(?:을|를)?\s*(?:하고|하려|할|합니다|드리|드립|가능)|협업|제휴|협력|맡기|맡길|배우고|(?<!드리)고\s*싶(?:어|은|습|네|다)|궁금(?:합|해|한데|하고|하여)|필요(?:합|해|한데)|문의\s*(?:드|합)`,
  String.raw`\b(?:how\s+much|quote\s+for|collaborat\w*|partnership|enrol+\w*|sign\s+up|interested\s+in\s+(?:your|learning|taking|joining)|do\s+you\s+(?:offer|teach|provide|have(?!\s+(?:\d|a\s+(?:few|quick|minute|moment|second)|(?:some\s+|any\s+)?time)))|your\s+(?:pric\w+|rates?|fees?)|(?:we|i)\s+need|(?:we|i|and|but)\s+want\s+(?!to\s+(?:help|offer|introduce|share|show))|(?:and|but)\s+need|(?:we|i)(?:['’]d|\s+would)\s+like\s+to\s+(?:know|learn|ask|buy|order|join|book|take|request|apply)|looking\s+for\s+(?:a|an|some|your|someone))\b`,
  String.raw`\b(?:what|which)\b[^.!?\n]{0,40}\b(?:pric\w+|costs?|fees?|rates?)\b`,
].join('|'),'iu');
// 「병원 마케팅을 대행해 드리는 회사입니다. 로고 비용이 얼마인가요?」처럼 묻거나 부탁하는 문장이 하나라도 있으면 손님으로 본다.
const ASKING=/[?？]|(?:나|까|가|래)요(?![가-힣])|(?:습|입)니까|얼마|싶(?:어|습|은|네|다|고)|부탁|주(?:세요|시면|실\s*수|십시오)|문의\s*(?:입|해요|예요|이에|남)|(?<!드리)(?:려고|고자)\s*(?:요|합|해|하)|(?:으)?면\s*(?:해요|합니다|좋겠)|찾고\s*있|알아보|모르겠|\blooking\s+for\b|\bplease\s+(?:send|tell|give|quote)\b/iu;
// 파는 글도 묻고 재촉한다(「관심 있으신가요?」, 「통화 가능하실까요?」, "Would you like a free audit?"). 우리 사정을 떠보거나 답을 재촉하는 문장은 우리 상품을 묻는 말로 세지 않는다.
const NUDGES=new RegExp([
  String.raw`(?:관심|생각|고민|계획|의향|필요|어려움|불편|걱정|시간|여유)[^.!?\n]{0,12}(?:있으|계시|계신|이신|이세|하신|하세|하십|되시|되신|괜찮으)|(?:원하|찾고\s*계|궁금하|고민하|망설이|힘드|어려우|바쁘|부족하|답답하|부담되|막막하|않으|어떠)(?:시|신|세|십)|(?<!주)시죠`,
  String.raw`(?:통화|전화|미팅|회신|답장|답변|연락|검토|확인|제안서|소개서|자료|방문|인사|관심)[^.!?\n]{0,14}(?:가능|될까|되실까|괜찮|부탁|주세|주시|주십|기다|드려도|드릴까|보내)`,
  String.raw`\b(?:are\s+you\s+(?:interested|looking|struggling|tired|ready|open|happy|the)|would\s+you\s+(?:like|be\s+(?:interested|open))|(?:can|could|may|shall)\s+(?:we|i)\s+(?:schedule|talk|chat|connect|discuss|set\s+up|hop|call|send|share|show|have\s+a\s+(?:quick|short|brief))|do\s+you\s+(?:have\s+(?:\d+|a\s+(?:few|quick|minute|moment|second)|(?:some\s+|any\s+)?time)|need|want)|(?:need|want)\s+more|let\s+(?:me|us)\s+know|interested|how\s+about|why\s+not)\b`,
].join('|'),'iu');
const asksUs=text=>ASKS_US.test(text)||text.split(/(?<=[.!?。！？])\s+|\n+/u).some(line=>ASKING.test(line)&&!NUDGES.test(line));
// 답을 기다리는 손님 글인가. 우리 시험 글, 사전예약만 남긴 글, 우리에게 파는 글은 아니다.
export function inquiryAwaitsReply(view){
  const kind=inquiryKind(view);
  if(['test','waitlist','registration-review'].includes(kind)||view.registration&&!registrationQuestion(view)||/utm_source=outreach\b/iu.test(view.message))return false;
  // 우리 화면의 양식으로 온 글은 부탁이다. 가게가 자기 장사를 적은 줄을 우리에게 파는 말로 읽지 않는다.
  if(formName(view))return true;
  const text=askedText(view);
  return !(kind==='vendor'||PITCHES.some(pattern=>pattern.test(text)))||asksUs(text);
}
const READ_FIRST=' 개인정보에 관한 말이 있으니 원문을 먼저 읽어 주세요.';
export function formatInquiryAlert(view){
  const form=formName(view),text=askedText(view);
  const product=form||view.registration?.label||productFor(view,text);
  return `[SYNK 문의] ${[product||'홈페이지에서',form?'':askedTopics(text,product),'문의가 왔어요.'].filter(Boolean).join(' ')}${inquiryKind(view)==='manual'?READ_FIRST:''}`;
}
// 솔리오 앱에서 손님이 고른 종류로 본다. 의견은 답을 기다리지 않지만, 환불이나 개인정보처럼 놓치면 안 되는 말이 있으면 함께 본다.
// 「견적 요청 기능이 있으면 좋겠어요」는 기능을 바라는 말이지 의뢰가 아니라서, 의견에서는 유료 의뢰를 까닭으로 삼지 않는다.
const solioReason=({kind='',message=''}={})=>urgentReasonsFor({message}).find(reason=>kind!=='idea'||reason!=='paid_request')||'';
export const solioAwaitsReply=({kind='',message=''}={})=>['bug','question'].includes(kind)||kind==='idea'&&!!solioReason({kind,message});
export function formatSolioAlert({kind,message='',reviewNeeded=false}={}){
  const reason=URGENT_REASON_LABELS[solioReason({kind,message})]||'';
  const what=kind==='bug'?'앱에서 고장 신고가 왔어요.':kind==='question'?['앱에서',reason||askedTopics(message.slice(0,4000),'솔리오'),'문의가 왔어요.'].filter(Boolean).join(' '):`앱 의견에 ${reason} 이야기가 있어요.`;
  return '[SYNK 솔리오] '+what+(reviewNeeded?READ_FIRST:'');
}

// 접수 확인 메일 발송 상한(중계 하루 200통을 남용으로 다 쓰지 않게): 같은 주소(HMAC으로만 적는다)는 24시간에 1통, 전체는 KST 하루 40통.
// 넘으면 보내지 않고 rate_limited를 돌려준다(접수는 그대로). 보내지 못한 몫은 돌려놓는다.
export const RECEIPT_MAIL_LIMITS=Object.freeze({perAddressHours:24,dailyMax:40});
export function createReceiptMailLimiter({store=null,clock=()=>new Date().toISOString(),dailyMax=RECEIPT_MAIL_LIMITS.dailyMax,perAddressMs=RECEIPT_MAIL_LIMITS.perAddressHours*HOUR}={}){
  const memory=new Map();
  const persistent=typeof store?.transaction==='function'&&typeof store?.put==='function'&&typeof store?.get==='function'&&typeof store?.all==='function';
  const read=id=>persistent?store.get(MAIL_LIMITS,id):memory.get(id)||null;
  const write=(id,value)=>{if(persistent){if(value)store.put(MAIL_LIMITS,id,value);else store.remove(MAIL_LIMITS,id);}else if(value)memory.set(id,value);else memory.delete(id);};
  const rows=()=>persistent?store.all(MAIL_LIMITS):[...memory.values()];
  const run=fn=>persistent?inTransaction(store,fn):fn();
  const addressId=to=>{
    const value='cs-receipt-mail\0'+String(to||'').trim().toLowerCase();
    return 'addr-'+(store?.key?createHmac('sha256',store.key).update(value).digest('hex'):sha(value)).slice(0,48);
  };
  const dayId=at=>'day-'+formatKst(at).slice(0,10);
  function reserve(to,inquiryId=''){
    const at=iso(clock(),new Date().toISOString()),nowMs=Date.parse(at),addr=addressId(to),day=dayId(at);
    return run(()=>{
      // 지난 기록을 치운다(주소 기록은 24시간 · 하루 기록은 이틀).
      for(const row of rows()){
        if(row.id.startsWith('addr-')&&!(nowMs-Date.parse(row.reservedAt)<perAddressMs))write(row.id,null);
        else if(row.id.startsWith('day-')&&!(nowMs-Date.parse(row.updatedAt)<2*24*HOUR))write(row.id,null);
      }
      const prevAddr=read(addr);
      // 5분 정체 복구처럼 같은 문의의 재시도는 자기 자신의 예약에 막히지 않게 통과한다.
      // 단 자정이 지나 KST 날짜가 바뀌었으면 새 날짜의 일일 상한을 다시 확인하고 차감한다.
      if(prevAddr&&(!inquiryId||prevAddr.inquiryId!==inquiryId))return {ok:false,reason:'address'};
      // 구판 주소 예약에는 day 필드가 없으므로 reservedAt에서 KST 날짜를 복원해 같은 날 재시도를 인정한다.
      const prevDay=prevAddr?.day||(prevAddr?.reservedAt?dayId(prevAddr.reservedAt):null);
      const sameDay=!!prevAddr&&prevDay===day;
      const total=read(day)?.count||0;
      if(!sameDay&&total>=dailyMax)return {ok:false,reason:'daily'};
      write(addr,{id:addr,reservedAt:at,inquiryId:inquiryId||'',day});
      if(!sameDay)write(day,{id:day,count:total+1,updatedAt:at});
      return {ok:true,addr,day,at,counted:!sameDay};
    });
  }
  function release(ticket){
    if(!ticket?.ok)return;
    try{run(()=>{
      if(read(ticket.addr)?.reservedAt===ticket.at)write(ticket.addr,null);
      if(ticket.counted!==false){const total=read(ticket.day);if(total?.count>0)write(ticket.day,{...total,count:total.count-1});}
    });}catch{/* 저장소가 닫힌 뒤면 버린다 */}
  }
  return {reserve,release};
}

const draftFor=meta=>meta.tier==='ignored'?'':meta.faqId?FAQ_DRAFTS[meta.faqId]||'':DEPARTMENT_DRAFTS[meta.dept]||DEPARTMENT_DRAFTS.ALL;
const triageView=meta=>({tier:meta.tier,dept:meta.dept,urgentReasons:[...(meta.urgentReasons||[])],faqId:meta.faqId||null,slaHours:meta.slaHours??null,slaDueAt:meta.slaDueAt||null,
  ...(meta.tier==='ignored'?{}:{escalationDueAt:meta.escalationDueAt||addHours(meta.createdAt,ESCALATION_HOURS)}),
  shouldNotifyTelegram:meta.tier==='urgent',draft:draftFor(meta),...(meta.tier==='ignored'?{}:{draftOnly:true})});
const HANDOFF_CODE=/^SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

// 홈페이지 양식(website-inquiry-service) → 고객응대관(cs-triage) 연결 계약 단일 정본.
// 서버(server.mjs)와 시험 픽스처가 같은 함수를 써서 메일 필요 여부 · 재분류 허용 · 긴급 경보 기준 시각의 불일치를 막는다.
export function buildWebsiteTriageEvent({id,row,data,isUpdate=false,needsReceipt,waitlistOnly=false,isAlive=null,now}){
  const nowIso=typeof now==='function'?now():now;
  const nowMs=Date.parse(nowIso);
  const within=at=>{const time=Date.parse(at);return Number.isFinite(time)&&Number.isFinite(nowMs)&&nowMs-time<=86400000;};
  const recent=within(data?.createdAt);
  const privacyConfirmed=row?.salesPurpose==='privacy';
  const createdMs=Date.parse(data?.createdAt),submittedMs=Date.parse(data?.submittedAt);
  const submittedLater=Number.isFinite(createdMs)&&Number.isFinite(submittedMs)&&submittedMs>createdMs;
  const pendingAlertAt=row?.csTriagePending?.alertAt||null;
  const legacyEdited=(row?.revision||0)>1&&!!row?.csTriagePending&&row.csTriagePending.updated===undefined;
  const hasUpdate=isUpdate===true||privacyConfirmed||submittedLater||legacyEdited;
  // 긴급 경보 기준 시각: (1) 대기 표식에 고정된 alertAt(초안·상태 수정과 격리), (2) 구판 원문 수정은 submittedAt, (3) 그 외 변경은 updatedAt, (4) 최초 접수는 createdAt.
  const alertSource=pendingAlertAt||(submittedLater&&!privacyConfirmed?data.submittedAt:hasUpdate?(row?.updatedAt||nowIso):data?.createdAt);
  const alertRecent=within(alertSource);
  const reclassifyOnly=needsReceipt===undefined?isUpdate===true:needsReceipt!==true;
  const registration=websiteInquiryRegistration({...data,classification:row?.classification});
  const view={...data,registration,classification:row?.classification,salesPurpose:row?.salesPurpose};
  const {language}=inquiryLanguage(view),kind=inquiryKind(view);
  const supported=Object.hasOwn(FIXED_RECEIPT_TEMPLATES,language);
  return {
    inquiryId:id,source:'website-form',message:data?.message||'',type:data?.type||'',category:row?.classification?.category||'',
    createdAt:data?.createdAt,confirmedPrivacy:row?.classification?.category==='privacy',isTest:kind==='test',
    idempotencyKey:'website-form:'+id,locale:language,
    recipientEmail:supported&&!waitlistOnly&&!['waitlist','test','registration-review'].includes(kind)&&recent?data?.email:undefined,
    reclassifyOnly,reclassify:hasUpdate,suppressExternalAlerts:!alertRecent,isAlive,
    alertText:inquiryAwaitsReply(view)?formatInquiryAlert(view):'',
  };
}

export function createCsTriageService({store,origin='',websiteInquiries=null,socialInquiries=null,ownerAlerts=null,onUrgentAlert=null,onInquiryAlert=null,sendReceiptMail=null,handoff=null,deliveryHealth=null,clock=()=>new Date().toISOString()}={}){
  if(!store)throw new TypeError('store is required');
  const base=String(origin||'').replace(/\/+$/,'');
  const now=()=>iso(clock(),new Date().toISOString());
  const hrefFor=(id,source='')=>crmInquiryHref(base,id,source);
  void socialInquiries;
  let nextFollowUp=0,notifyFailures=0;
  websiteInquiries?.setFollowUp?.(()=>{
    const ms=Date.parse(now());
    if(ms<nextFollowUp)return notifyFailures;
    notifyFailures=0;
    try{notifyDue(ms);}catch{notifyFailures++;}
    nextFollowUp=ms+(notifyFailures?1:5)*60*1000;
    return notifyFailures;
  });

  // 긴급 알림 두 갈래(작업실 · 텔레그램)를 따로 적는다. 실패한 갈래만 다음 재호출 · 재분류 때 다시 보낸다.
  // 작업실 알림은 ownerAlerts.record()가 실제 줄을 돌려줄 때만 보냈다고 적는다(회사 주인이 없으면 다음에 다시 적는다).
  // 텔레그램은 보내기 직전 거래 안에서 telegramInFlightAt을 먼저 잡은 호출만 보낸다(같은 문의의 겹친 요청 · 다른 서버가 두 번 보내지 않게, 5분 지나면 풀린다).
  const ALERT_KEYS=['ownerAlertNotifiedAt','telegramNotifiedAt','telegramInFlightAt','telegramClaimId','telegramSuppressedAt','urgentNotifiedAt'];
  function saveAlert(id,next,ownClaimId=null,expectedGen=null){
    const wantGen=expectedGen??(next.alertGeneration||0);
    return inTransaction(store,()=>{
      const latest=store.get(META,id);
      // 그사이 문의를 지웠거나 등급 · 경보 세대가 바뀌었으면 삭제된 행을 되살리거나 옛 알림을 덮어쓰지 않는다.
      if(!latest||latest.tier!=='urgent'||(latest.alertGeneration||0)!==wantGen)return latest||next;
      const merged={...latest};
      for(const key of ALERT_KEYS){
        if((key==='telegramInFlightAt'||key==='telegramClaimId')&&ownClaimId&&latest.telegramClaimId===ownClaimId){merged[key]=next[key]??null;continue;}
        if(key==='telegramNotifiedAt'&&ownClaimId&&latest.telegramClaimId&&latest.telegramClaimId!==ownClaimId)continue;
        if(next[key]&&!merged[key])merged[key]=next[key];
      }
      store.put(META,id,merged);return merged;
    });
  }
  function notifyUrgent(meta,{suppressExternalAlerts=false}={}){
    if(meta.tier!=='urgent'||meta.urgentNotifiedAt)return {meta,attempted:false};
    const id=meta.inquiryId;
    const expectedGen=meta.alertGeneration||0;
    const text=formatUrgentTelegramAlert({receiptNo:meta.receiptNo,urgentReasons:meta.urgentReasons,dept:meta.dept,receivedAt:meta.createdAt,origin:base,inquiryId:id,source:meta.source});
    const ownerHref=crmInquiryHref('',id,meta.source);
    const ownerActive=typeof ownerAlerts?.record==='function',telegramActive=typeof onUrgentAlert==='function';
    let attempted=false,next={...meta};
    if(ownerActive&&!next.ownerAlertNotifiedAt){
      const alive=store.get(META,id);
      if(!alive||alive.tier!=='urgent'||(alive.alertGeneration||0)!==expectedGen)return {meta:alive||next,attempted:false};
      if(alive.ownerAlertNotifiedAt){next.ownerAlertNotifiedAt=alive.ownerAlertNotifiedAt;}
      else{
        attempted=true;
        try{const recorded=ownerAlerts.record({actorId:null,action:'cs-urgent',text,href:ownerHref});if(recorded)next.ownerAlertNotifiedAt=now();}catch{/* 다음 재호출에서 다시 적는다 */}
      }
    }
    // 옛 응답을 처음 모아 올 때는 외부(텔레그램) 경보를 보내지 않고, 다시 시도하지도 않는다.
    if(telegramActive&&!next.telegramNotifiedAt&&suppressExternalAlerts&&!next.telegramSuppressedAt)next.telegramSuppressedAt=now();
    const telegramDone=()=>!telegramActive||!!next.telegramNotifiedAt||!!next.telegramSuppressedAt;
    const settle=()=>{if((!ownerActive||next.ownerAlertNotifiedAt)&&telegramDone()&&!next.urgentNotifiedAt)next.urgentNotifiedAt=next.telegramNotifiedAt||next.ownerAlertNotifiedAt||now();};
    let pendingPromise=null,claimed=false,claimedGen=expectedGen,ownClaimId=null;
    if(telegramActive&&!next.telegramNotifiedAt&&!next.telegramSuppressedAt){
      claimed=inTransaction(store,()=>{
        const latest=store.get(META,id);
        // 삭제되었거나 긴급이 아니거나 경보 세대가 바뀌었으면 메타를 되살리거나 알림을 예약하지 않는다.
        if(!latest||latest.tier!=='urgent'||(latest.alertGeneration||0)!==expectedGen)return false;
        if(latest.telegramNotifiedAt){next.telegramNotifiedAt=latest.telegramNotifiedAt;return false;}
        const inFlight=Date.parse(latest.telegramInFlightAt||'');
        if(Number.isFinite(inFlight)&&Date.parse(now())-inFlight<STALE_MS){next.telegramInFlightAt=latest.telegramInFlightAt;return false;}
        ownClaimId=randomUUID();
        claimedGen=latest.alertGeneration||0;
        next.telegramInFlightAt=now();
        next.telegramClaimId=ownClaimId;
        store.put(META,id,{...latest,telegramInFlightAt:next.telegramInFlightAt,telegramClaimId:ownClaimId,...(next.ownerAlertNotifiedAt&&!latest.ownerAlertNotifiedAt?{ownerAlertNotifiedAt:next.ownerAlertNotifiedAt}:{})});
        return true;
      });
    }
    if(claimed){
      attempted=true;
      try{
        const result=onUrgentAlert({inquiryId:id,receiptNo:meta.receiptNo,dept:meta.dept,urgentReasons:[...meta.urgentReasons],text,createdAt:meta.createdAt});
        if(result&&typeof result.then==='function')pendingPromise=result;
        else{if(result?.ok!==false)next.telegramNotifiedAt=now();next.telegramInFlightAt=null;next.telegramClaimId=null;}
      }catch{next.telegramInFlightAt=null;next.telegramClaimId=null;/* 텔레그램 실패가 접수를 막지 않는다 */}
    }
    settle();
    next=saveAlert(id,next,ownClaimId,claimedGen);
    if(pendingPromise){
      // 발송을 예약한 시점의 세대와 예약 식별자를 고정해 새 경보 세대의 알림을 이전 발송이 완료 처리하지 않게 막는다.
      const boundGen=claimedGen,boundClaimId=ownClaimId;
      const finish=ok=>{
        try{inTransaction(store,()=>{
          const latest=store.get(META,id);
          if(!latest||latest.tier!=='urgent'||(latest.alertGeneration||0)!==boundGen||latest.telegramClaimId!==boundClaimId)return;
          const at=now(),updated={...latest,telegramInFlightAt:null,telegramClaimId:null};
          if(ok&&!updated.telegramNotifiedAt){
            updated.telegramNotifiedAt=at;
            if(!updated.urgentNotifiedAt&&(!ownerActive||updated.ownerAlertNotifiedAt))updated.urgentNotifiedAt=at;
          }
          store.put(META,id,updated);
        });}catch{/* 저장소가 닫힌 뒤의 늦은 결과는 버린다 */}
      };
      pendingPromise.then(value=>finish(value?.ok!==false),()=>finish(false));
    }
    return {meta:next,attempted};
  }
  // 답을 기다리는 손님 글 알림(긴급 알림과 따로 적는다). 분류 메타의 notice 칸에 보낼 줄 · 넣은 때 · 보낸 때만 둔다.
  // 한 문의에 한 번만 보낸다: 보냈거나 보내는 중이면 원문이 바뀌어도 그대로 두고, 긴급으로 이미 다룬 문의에는 더하지 않는다.
  const noticeActive=typeof onInquiryAlert==='function';
  function withNotice(next,prior,text,suppressed){
    const kept=prior?.notice||null;
    if(!noticeActive||kept?.sentAt||kept?.claimId)return next;
    // 지금 규칙이 파는 글로 본 직접 문의에만 표시를 남긴다(noteQuietDirect가 본다). 이 알림이 생기기 전에 온 문의에는 표시가 없어 새 판을 켠 날 엉뚱한 확인이 뜨지 않는다.
    if(!text&&!kept&&next.source==='website-inquiry'&&!next.quietAt)return {...next,quietAt:now()};
    const wants=!!text&&['faq','normal'].includes(next.tier)&&(!!kept||prior?.tier!=='urgent');
    // 하루가 지난 옛 글은 눌러 둔 표시만 남긴다. 나중에 원문을 고쳐 다시 물으면 그때 보낸다.
    const notice=!wants?null:suppressed?kept||{text,suppressedAt:now()}:{text,queuedAt:now()};
    if(notice===kept)return next;
    const {notice:_replaced,...rest}=next;
    return notice?{...rest,notice}:rest;
  }
  const noticeDue=(notice,ms)=>!!notice?.queuedAt&&!notice.sentAt&&!notice.claimId&&(notice.tries||0)<=NOTICE_RETRY_MINUTES.length&&
    ms-Date.parse(notice.queuedAt)<=24*HOUR&&(!notice.retryAt||ms>=Date.parse(notice.retryAt));
  // 거래 안에서 claimId를 먼저 잡은 호출만 보낸다. 실패하면 간격을 벌려 다시 보내고(notifyDue), 보내는 중에 서버가 멈춘 건은 이미 갔을 수 있어 다시 보내지 않는다.
  function sendNotice(id,ms=Date.parse(now())){
    const claimId=randomUUID();let meta=null;
    try{
      if(!noticeActive||!noticeDue(metaFor(id)?.notice,ms))return;
      meta=inTransaction(store,()=>{
        const latest=store.get(META,id);if(!noticeDue(latest?.notice,ms))return null;
        const claimed={...latest,notice:{...latest.notice,claimId}};store.put(META,id,claimed);return claimed;
      });
    }catch{return;/* 알림을 잡지 못해도 접수를 막지 않는다. 다음 미응답 확인 때 다시 본다 */}
    if(!meta)return;
    const settle=ok=>{try{inTransaction(store,()=>{
      const latest=store.get(META,id);if(latest?.notice?.claimId!==claimId)return;
      const {text,queuedAt,tries=0}=latest.notice,retry=NOTICE_RETRY_MINUTES[tries];
      store.put(META,id,{...latest,notice:ok?{text,queuedAt,sentAt:now()}:{text,queuedAt,tries:tries+1,...(retry?{retryAt:new Date(ms+retry*MINUTE).toISOString()}:{})}});
    });}catch{/* 저장소가 닫힌 뒤의 늦은 결과는 버린다 */}};
    try{
      const result=onInquiryAlert({inquiryId:id,silent:true,receiptNo:meta.receiptNo,text:`${meta.notice.text}\n확인: ${hrefFor(id,meta.source)}`,createdAt:meta.createdAt});
      if(typeof result?.then==='function')result.then(value=>settle(value?.ok!==false),()=>settle(false));
      else settle(result?.ok!==false);
    }catch{settle(false);/* 텔레그램 실패가 접수를 막지 않는다 */}
  }
  // 솔리오 앱에서 새로 받은 글(website-inquiry-service.mjs receiveSolio). 접수 확인 메일과 긴급 분류는 거치지 않고, 답을 기다리는 글만 한 줄 알린다.
  function onSolioReceived(id){
    const row=store.get('websiteInquiries',id);
    if(!noticeActive||row?.source!=='solio-app'||store.get(META,id))return;
    const data=store.decrypt(row.payload);if(!solioAwaitsReply(data))return;
    const createdAt=iso(data.createdAt,row.importedAt);
    store.put(META,id,{tier:'normal',dept:'SHIFT',urgentReasons:[],faqId:null,slaHours:24,slaDueAt:addHours(createdAt,24),escalationDueAt:addHours(createdAt,ESCALATION_HOURS),
      id,inquiryId:id,source:'solio-app',receiptNo:data.receiptNo,createdAt,notice:{text:formatSolioAlert({...data,reviewNeeded:row.classification?.reviewNeeded===true}),queuedAt:now()}});
    sendNotice(id);
  }
  // 접수 때 붙은 연결 코드가 실제로 쓸 수 있는 코드인지 본다(없음 · 철회 · 만료면 잇지 않는다).
  function handoffLink(code){
    if(code===undefined||code===null||code==='')return {handoffCode:null,handoffLinked:false,handoffStatus:null};
    if(typeof code!=='string'||!HANDOFF_CODE.test(code)||typeof handoff?.lookupCode!=='function')return {handoffCode:null,handoffLinked:false,handoffStatus:'invalid'};
    const found=handoff.lookupCode(code);
    return found?.linkable?{handoffCode:code,handoffLinked:true,handoffStatus:found.status}:{handoffCode:null,handoffLinked:false,handoffStatus:found?.status||'not_found'};
  }
  function triageMeta({inquiryId,source,number,created,message,type,category,locale,confirmedPrivacy,test}){
    const triage=classifyCsTriage({message,type,category,source,locale,createdAt:created,confirmedPrivacy,isTest:test});
    return {tier:triage.tier,dept:triage.dept,urgentReasons:triage.urgentReasons,faqId:triage.faqId,slaHours:triage.slaHours,slaDueAt:triage.slaDueAt,
      escalationDueAt:triage.tier==='ignored'?null:triage.escalationDueAt,id:inquiryId,inquiryId,source:String(source||'').slice(0,60),receiptNo:number,createdAt:created};
  }

  function onInquiryReceived({inquiryId,receiptNo,source='',message='',type='',category='',locale='ko',createdAt,confirmedPrivacy=false,isTest=false,idempotencyKey,recipientEmail,
    handoffCode,reclassifyOnly=false,reclassify=false,suppressExternalAlerts=false,isAlive=null,alertText}={}){
    if(typeof inquiryId!=='string'||!inquiryId||inquiryId.length>200)throw fail('CS_TRIAGE_INVALID','문의 번호를 확인해 주세요.');
    const aliveNow=()=>!store.get(WEBSITE_ERASED,inquiryId)&&(typeof isAlive!=='function'||isAlive());
    if(!aliveNow())return null;
    const prior=store.get(META,inquiryId);
    const created=prior?.createdAt||iso(createdAt,now());
    const number=prior?.receiptNo||(typeof receiptNo==='string'&&RECEIPT_NO.test(receiptNo)?receiptNo:receiptNumberFor(inquiryId,created));
    const test=isTest===true||(source==='website-form'?inquiryKind({message})==='test':TEST_MARKER.test(String(message||'')));
    const link=handoffLink(handoffCode);
    // 양식 응답은 buildWebsiteTriageEvent가 만든 줄을 쓰고, 회사 서버로 바로 온 문의는 여기서 만든다.
    const line=!noticeActive?'':alertText!==undefined?alertText:inquiryAwaitsReply({message,type})?formatInquiryAlert({message,type}):'';
    let meta=prior,reclassified=false,dispatched=null,skippedExisting=false;
    if(reclassifyOnly){
      // 분류 전용 호출(원문 수정 · 관리자 용도 확정): 기존 메타가 없어도 접수 확인 메일을 보내지 않고 메타만 생성 · 갱신한다.
      const saved=inTransaction(store,()=>{
        if(!aliveNow())return null;
        const latestPrior=store.get(META,inquiryId);
        const fresh=triageMeta({inquiryId,source:latestPrior?.source||source,number:latestPrior?.receiptNo||number,created:latestPrior?.createdAt||created,message,type,category,locale,confirmedPrivacy,test});
        let nextMeta;
        if(latestPrior){
          reclassified=fresh.tier!==latestPrior.tier||fresh.dept!==latestPrior.dept||fresh.faqId!==(latestPrior.faqId||null)||String(fresh.urgentReasons)!==String(latestPrior.urgentReasons||[]);
          const priorReasons=latestPrior.tier==='urgent'?latestPrior.urgentReasons||[]:[];
          const newAlert=fresh.tier==='urgent'&&(latestPrior.tier!=='urgent'||fresh.urgentReasons.some(reason=>!priorReasons.includes(reason)));
          const reset=newAlert?{alertGeneration:(latestPrior.alertGeneration||0)+1,urgentNotifiedAt:null,ownerAlertNotifiedAt:null,telegramNotifiedAt:null,telegramInFlightAt:null,telegramClaimId:null,telegramSuppressedAt:null}:{};
          const allowExt=newAlert?!suppressExternalAlerts:(fresh.tier==='urgent'&&!suppressExternalAlerts?true:latestPrior.externalAlertsAllowed);
          nextMeta={...latestPrior,...fresh,...reset,...(allowExt!==undefined?{externalAlertsAllowed:allowExt}:{}),source:latestPrior.source||fresh.source,triagedAt:latestPrior.triagedAt,...(reclassified?{reclassifiedAt:now()}:{})};
        }else{
          nextMeta={...fresh,externalAlertsAllowed:!suppressExternalAlerts,triagedAt:now(),urgentNotifiedAt:null,ownerAlertNotifiedAt:null,telegramNotifiedAt:null,escalatedAt:null};
        }
        nextMeta=withNotice(nextMeta,latestPrior,line,suppressExternalAlerts);
        store.put(META,inquiryId,nextMeta);
        return nextMeta;
      });
      if(!saved)return null;
      meta=saved;
    }else{
      // 기능 점검 응답에는 고객 메일을 보내지 않는다(문구만 만든다). 앞서 실패한 메일만 다시 보낸다.
      // 삭제된 문의는 거래 안에서 걸러 발송 기록과 접수 메일이 다시 생기지 않게 막는다.
      dispatched=dispatchFixedReceipt({store,inquiryId,receiptNo:number,receivedAt:created,locale,idempotencyKey:idempotencyKey||`${source||'inquiry'}:${inquiryId}`,
        sendMail:test?null:sendReceiptMail,recipientEmail,retryFailed:!!prior,isAlive:aliveNow,clock:now});
      if(!dispatched)return null;
      meta=inTransaction(store,()=>{
        if(!aliveNow())return null;
        const existing=store.get(META,inquiryId);
        const fresh=triageMeta({inquiryId,source:existing?.source||source,number:existing?.receiptNo||number,created:existing?.createdAt||created,message,type,category,locale,confirmedPrivacy,test});
        if(!existing){
          const createdMeta=withNotice({...fresh,externalAlertsAllowed:!suppressExternalAlerts,triagedAt:now(),urgentNotifiedAt:null,ownerAlertNotifiedAt:null,telegramNotifiedAt:null,escalatedAt:null},null,line,suppressExternalAlerts);
          store.put(META,inquiryId,createdMeta);
          return createdMeta;
        }
        // 일반 접수 재시도(reclassify!==true)는 이미 확정된 분류(예: 관리자 privacy urgent)를 덮지 않는다.
        if(!reclassify){skippedExisting=true;return existing;}
        const changed=fresh.tier!==existing.tier||fresh.dept!==existing.dept||fresh.faqId!==(existing.faqId||null)||String(fresh.urgentReasons)!==String(existing.urgentReasons||[]);
        if(!changed){
          if(fresh.tier==='urgent'&&!suppressExternalAlerts&&existing.externalAlertsAllowed!==true){
            const upgraded={...existing,externalAlertsAllowed:true};
            store.put(META,inquiryId,upgraded);
            return upgraded;
          }
          // 등급은 그대로여도 사전예약에 질문이 붙은 것처럼 이제 답을 기다리는 글이 되었을 수 있다.
          const noted=withNotice(existing,existing,line,suppressExternalAlerts);
          if(noted!==existing)store.put(META,inquiryId,noted);
          return noted;
        }
        reclassified=true;
        const priorReasons=existing.tier==='urgent'?existing.urgentReasons||[]:[];
        const newAlert=fresh.tier==='urgent'&&(existing.tier!=='urgent'||fresh.urgentReasons.some(reason=>!priorReasons.includes(reason)));
        const reset=newAlert?{alertGeneration:(existing.alertGeneration||0)+1,urgentNotifiedAt:null,ownerAlertNotifiedAt:null,telegramNotifiedAt:null,telegramInFlightAt:null,telegramClaimId:null,telegramSuppressedAt:null}:{};
        const allowExt=newAlert?!suppressExternalAlerts:(fresh.tier==='urgent'&&!suppressExternalAlerts?true:existing.externalAlertsAllowed);
        const nextMeta=withNotice({...existing,...fresh,...reset,...(allowExt!==undefined?{externalAlertsAllowed:allowExt}:{}),source:existing.source||fresh.source,triagedAt:existing.triagedAt,reclassifiedAt:now()},existing,line,suppressExternalAlerts);
        store.put(META,inquiryId,nextMeta);
        return nextMeta;
      });
      if(!meta)return null;
    }
    if(link.handoffLinked&&!meta.handoffCode){
      const linkedMeta=inTransaction(store,()=>{
        if(!aliveNow())return null;
        const cur=store.get(META,inquiryId)||meta;
        if(cur.handoffCode)return cur;
        const nextMeta={...cur,handoffCode:link.handoffCode};
        store.put(META,inquiryId,nextMeta);
        return nextMeta;
      });
      if(!linkedMeta)return null;
      meta=linkedMeta;
    }
    // 일반 중복 재시도가 기존 urgent 메타를 그대로 돌려줄 때: 이미 외부 경보가 허용된 메타면 옛 suppressExternalAlerts로 억제하지 않고 텔레그램·작업실 모두 재시도하고,
    // 원래 억제된 옛 문의라면 suppressExternalAlerts를 유지해 작업실 알림만 재시도한다.
    const existingAllowsExternal=meta.externalAlertsAllowed===true||(meta.externalAlertsAllowed===undefined&&!!meta.reclassifiedAt&&!meta.telegramSuppressedAt);
    const effectiveSuppress=skippedExisting&&existingAllowsExternal?false:suppressExternalAlerts;
    const alerted=notifyUrgent(meta,{suppressExternalAlerts:effectiveSuppress});meta=alerted.meta;
    sendNotice(inquiryId);
    const receipt=dispatched?{...dispatched.receipt,mailStatus:dispatched.record.mailStatus,duplicate:dispatched.duplicate}:null;
    // 앞서 이은 코드도 지금 다시 본다(그사이 철회 · 만료된 코드는 이어졌다고 하지 않는다).
    const linkedNow=!!meta.handoffCode&&(meta.handoffCode===link.handoffCode?link.handoffLinked:handoffLink(meta.handoffCode).handoffLinked);
    return {receipt,triage:triageView(meta),urgentAlerted:alerted.attempted,reclassified,handoffLinked:linkedNow,
      ...(handoffCode!==undefined&&handoffCode!==null&&handoffCode!==''?{handoffStatus:link.handoffStatus}:{})};
  }
  // 문의를 지우거나 보관 기간이 끝나면 분류 메타와 접수 확인 기록도 함께 지운다(같은 번호로 다시 와도 옛 접수 번호가 살아나지 않게).
  // 부르는 쪽의 거래 안에서 불리므로 여기서 거래를 열지 않는다.
  function onInquiryErased(inquiryId){
    if(typeof inquiryId!=='string'||!inquiryId)return {removed:0};
    let removed=0;
    if(store.get(META,inquiryId)){store.remove(META,inquiryId);removed++;}
    for(const row of store.all(DISPATCHES))if(row.inquiryId===inquiryId){store.remove(DISPATCHES,row.id);removed++;}
    return {removed};
  }

  function metaFor(id){return store.get(META,id);}
  function websiteCreatedAt(row){
    const data=store.decrypt(row.payload);
    if(row.source==='solio-app')return {createdAt:iso(data.createdAt,row.importedAt),waitlistOnly:!solioAwaitsReply(data)};
    const registration=websiteInquiryRegistration({...data,classification:row.classification});
    const kind=inquiryKind({...data,registration,classification:row.classification,salesPurpose:row.salesPurpose});
    return {createdAt:iso(data.createdAt,row.importedAt),waitlistOnly:['test','waitlist'].includes(kind)};
  }
  // 직접 문의(social-inquiries.mjs)의 비밀 원문에 기능 점검 표식이 있으면 메타가 없어도 점검 건으로 뺀다(websiteInquiryView와 같은 비밀값).
  function socialTest(row){
    try{const value=store.secret('social-inquiry:'+row.id);return TEST_MARKER.test(String(value?.message||''))||TEST_MARKER.test(String(row.text||''));}catch{return false;}
  }
  // 아직 답하지 않은 문의(기능 점검 · 대기 명단 · 솔리오 앱의 의견 · 점검 무시 제외). 고객 정보 없이 분류 메타만 담는다. 읽기만 한다.
  function pending(){
    const items=[];let unreadableCount=0;
    for(const row of store.all('websiteInquiries')){
      if(!['new','reviewing'].includes(row.status)||row.classification?.isTest)continue;
      const meta=metaFor(row.id);if(meta?.tier==='ignored')continue;
      let createdAt=meta?.createdAt;
      if(!row.payload&&!createdAt)continue;
      if(row.payload){
        // 원문을 못 읽으면 일반 미응답으로 세지 않고 따로 센다.
        let seen;try{seen=websiteCreatedAt(row);}catch{unreadableCount++;continue;}
        if(seen.waitlistOnly)continue;createdAt=createdAt||seen.createdAt;
      }
      if(!createdAt)continue;
      items.push({id:row.id,source:meta?.source||row.source||'website-form',meta,createdAt,dept:inferDepartment({category:row.classification?.category,source:row.source})});
    }
    for(const row of store.view('socialInbox')){
      if(row.source!=='website-inquiry'||!['open','assigned'].includes(row.status))continue;
      const meta=metaFor(row.id);if(meta?.tier==='ignored')continue;
      if(!meta&&socialTest(row))continue;
      const createdAt=meta?.createdAt||iso(row.createdAt,null);if(!createdAt)continue;
      items.push({id:row.id,source:'website-inquiry',meta,createdAt});
    }
    return {unreadableCount,items:items.map(({id,source,meta,createdAt,dept})=>({id,source,tier:meta?.tier||'normal',dept:meta?.dept||dept||'ALL',urgentReasons:[...(meta?.urgentReasons||[])],createdAt,
      slaDueAt:meta?.slaDueAt||addHours(createdAt,24),escalationDueAt:meta?.escalationDueAt||addHours(createdAt,ESCALATION_HOURS)}))};
  }
  // 회사 서버로 바로 온 문의 가운데 파는 글로 보여 텔레그램으로 알리지 않은 것. 규칙이 손님을 잘못 걸렀을 수 있어 두 시간 뒤 작업실에 한 번 알린다.
  function noteQuietDirect({id,source,tier,createdAt},ms){
    const age=(ms-Date.parse(createdAt))/HOUR,meta=metaFor(id);
    if(!noticeActive||!meta?.quietAt||meta.notice||meta.quietNotedAt||tier==='urgent'||age<2||age>=24)return 0;
    try{return ownerAlerts.record({actorId:null,action:'cs-follow-up',text:'홈페이지 문의 1건. 파는 글로 보여 바로 알리지 않았어요. 손님 글이 아닌지 한 번 봐 주세요.',href:crmInquiryHref('',id,source),
      afterWrite:()=>store.put(META,id,{...store.get(META,id),quietNotedAt:now()})})?1:0;}catch{notifyFailures++;return 0;}
  }
  // 24시간 미응답(escalationDueAt 지남)만 센다. 긴급 2시간 목표를 넘긴 것은 summary의 urgentSlaBreached로 따로 본다.
  // 기본은 읽기 전용이다. recordEscalation일 때만 처음 넘긴 시각을 남긴다.
  function notifyDue(ms=Date.parse(now())){
    if(!ownerAlerts?.record){notifyFailures++;return 0;}
    let recorded=0;
    const open=pending();notifyFailures+=open.unreadableCount;
    for(const item of open.items){
      sendNotice(item.id,ms);
      if(item.source==='website-inquiry'){recorded+=noteQuietDirect(item,ms);continue;}
      try{
      const row=store.get('websiteInquiries',item.id);
      if(!row?.payload)continue;
      const age=(ms-Date.parse(item.createdAt))/HOUR;
      const stage=age>=24?24:age>=20?20:age>=2?2:0;
      if(!stage||row.followUpStage>=stage)continue;
      const solio=row.source==='solio-app',data=store.decrypt(row.payload);
      // 이 알림이 생기기 전에 와서 이미 하루가 지난 솔리오 글은 처음 켤 때 한꺼번에 뜨지 않게 단계만 적는다. 미응답 수와 아침 점검에는 그대로 잡힌다.
      if(solio&&stage===24&&!row.followUpStage&&!metaFor(item.id)){store.put('websiteInquiries',item.id,{...row,followUpStage:stage});continue;}
      const registration=websiteInquiryRegistration({...data,classification:row.classification});
      const language=inquiryLanguage({...data,registration}).language;
      // 솔리오 앱에는 답장 길이 없어 답장 대신 처리 상태로 마무리한다.
      const note=solio?(stage===24?'24시간이 지나도록 마무리되지 않았어요.':'접수 후 '+stage+'시간이 지났어요.')+(stage===20?' 24시간이 되기 전에':'')+' 글을 읽고 처리 상태를 바꿔 주세요.':stage===24?'24시간이 지나도록 답장 기록이 없어요.':stage===20?'접수 후 20시간이 지났어요. 24시간이 되기 전에 답장을 확인해 주세요.':'접수 후 2시간이 지났어요. 담당자와 답장 준비 상태를 확인해 주세요.';
      const kind=inquiryKind({...data,registration,classification:row.classification,salesPurpose:row.salesPurpose});
      const label=solio?row.classification?.label||'솔리오 글':kind==='vendor'?'공급사 제안':kind==='registration-review'?'등록 내용 확인':kind==='manual'?'담당자 직접 확인':'홈페이지 문의';
      const text=label+' 1건. '+note+(!solio&&language==='review'?' 답변 언어도 확인해 주세요.':'');
      const wrote=ownerAlerts.record({actorId:null,action:'cs-follow-up',text,href:crmInquiryHref('',item.id,item.source),afterWrite:()=>{
        const current=store.get('websiteInquiries',item.id);
        if(!current||current.revision!==row.revision||current.followUpStage>=stage)throw new Error('Inquiry changed');
        store.put('websiteInquiries',item.id,{...current,followUpStage:stage});
      }});
      if(wrote)recorded++;else notifyFailures++;
      }catch{notifyFailures++;}
    }
    return recorded;
  }
  function listOverdue({nowIso,recordEscalation=false}={}){
    const checkedAt=iso(nowIso,now()),nowMs=Date.parse(checkedAt),open=pending();
    const items=open.items.filter(row=>nowMs>=Date.parse(row.escalationDueAt))
      .sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt)||a.id.localeCompare(b.id))
      .map(row=>({...row,overdueHours:Math.floor((nowMs-Date.parse(row.escalationDueAt))/HOUR),href:hrefFor(row.id,row.source)}));
    if(recordEscalation)for(const item of items){const meta=metaFor(item.id);if(meta&&!meta.escalatedAt)store.put(META,item.id,{...meta,escalatedAt:checkedAt});}
    return {checkedAt,count:items.length,items,unreadableCount:open.unreadableCount};
  }
  function admin(user){
    const live=store.get('users',user?.id);
    if(!live?.active)throw fail('CS_AUTH_REQUIRED','먼저 로그인해 주세요.',401);
    if(live.role!=='admin')throw fail('CS_FORBIDDEN','고객 문의 현황은 관리자만 볼 수 있습니다.',403);
    return live;
  }
  function healthView(){
    const fallback={receiptMail:{mode:typeof sendReceiptMail==='function'?'custom':'off',ready:typeof sendReceiptMail==='function',reason:typeof sendReceiptMail==='function'?null:'not_configured'},
      urgentTelegram:{configured:typeof onUrgentAlert==='function'}};
    if(typeof deliveryHealth!=='function')return fallback;
    try{const value=deliveryHealth()||{};return {receiptMail:{...fallback.receiptMail,...(value.receiptMail||{})},urgentTelegram:{...fallback.urgentTelegram,...(value.urgentTelegram||{})}};}
    catch{return fallback;}
  }
  function summary(user,{nowIso}={}){
    admin(user);
    const checkedAt=iso(nowIso,now()),nowMs=Date.parse(checkedAt),open=pending(),rows=open.items;
    const tiers={urgent:0,faq:0,normal:0},departments=Object.fromEntries([...CS_DEPARTMENTS,'ALL'].map(key=>[key,0]));
    let urgentSlaBreached=0;
    for(const row of rows){
      if(Object.hasOwn(tiers,row.tier))tiers[row.tier]++;departments[Object.hasOwn(departments,row.dept)?row.dept:'ALL']++;
      if(row.tier==='urgent'&&nowMs>=Date.parse(row.slaDueAt))urgentSlaBreached++;
    }
    return {checkedAt,open:rows.length,tiers,departments,urgentSlaBreached,unreadableCount:open.unreadableCount,overdue:listOverdue({nowIso:checkedAt}),deliveryHealth:healthView()};
  }
  return {onInquiryReceived,onInquiryErased,onSolioReceived,notifyDue,listOverdue,summary,classify:classifyCsTriage};
}
