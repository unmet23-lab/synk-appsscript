import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir,open,readdir,rename,statfs,unlink,stat} from 'node:fs/promises';
import {resolve,dirname,basename} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {validMediaSignature} from './studio-media.mjs';
import {ensureLocalMedia,MEDIA_NAME} from './studio-media-cloud.mjs';
import {emptyPulseStudio} from './pulse-studio.mjs';
import {recordSceneReview,closeSceneRequestsByRound} from './client-scene-requests.mjs';
import {ALL_CASTING_MODELS,OUTFIT_IDS,HAIR_IDS,isOriginalCharacter} from './public/pulse-app/casting-catalog.mjs';
import {castingOf,personaRefOf,MODEL_CHOICE_KINDS,MODEL_OPTIONAL_CHOICES} from './public/pulse-app/casting-choice.mjs';
import {LOCALES} from './public/pulse-app/i18n.mjs';
import {validPulseMailAddress,pulseMailRecipient} from './pulse-mail.mjs';
import {personaHoldsProject,PERSONA_SLOTS,requestClock,backfillOriginActivity,stoppedNoticeDue,stoppedDeleteDue} from './pulse-personas.mjs';
import {workspaceMediaNames,personaMediaNameSet} from './workspace-media.mjs';
import {applyInlineTranslations,missingTranslations,inlineObject,freshTranslation} from './pulse-translations.mjs';
import {PROGRESS_FIELDS,applyProgressAction,progressOf,progressCustomerView} from './pulse-progress.mjs';
import {kitSnapshot,kitOfRound,assertKitTranslations,assertNoCutInLook,readPartReviews,isPartReview} from './pulse-draft-kit.mjs';
import {auditFromAnswers,normalizeAuditCard,auditCoreHash,AUDIT_CORE_FIELDS} from './pulse-audit.mjs';
import {kmongPaidRequest,roomStateOf,makeStepsOf,makeStepOf,roomPayAccount} from './pulse-room-facts.mjs';
import {cleanMake,moveMake,restartMake} from './pulse-make-progress.mjs';
import {clearMakeCuts} from './pulse-make-cuts.mjs';
import {PAY_NOTICE_LIMIT,payGuideKey,payNoticesOf,customerPayNotice} from './pulse-pay-notices.mjs';
import {privatePurpose} from './pulse-asset-purposes.mjs';
import {READ_LIMITS,sheetFacts} from './pulse-request-read.mjs';
import {slotsFor,pagePhotoSlot,kindOf,isMail} from './public/pulse-app/request-data.mjs';
import {cleanSheet,countLines} from './public/pulse-app/shop-sheet.mjs';
import {readOnSheet,sheetMark} from './public/pulse-app/sheet-in.mjs';

// 초대 없이 시작하는 공개 의뢰서(2026-11-04, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/README.md 5절).
// 공개 경로라 프로젝트는 「보내기」에서만 생긴다. 그 전의 초안 · 파일은 따로 두어 스팸이 직원 서버의 프로젝트 · 백업으로 번지지 않게 하고,
// 같은 볼륨을 쓰므로 주소별 · 전체 문턱과 디스크 여유를 먼저 본다. 어떤 칸도 보내기를 막지 않는다 — 막는 것은 연락처와 동의뿐이다.
const KIND='pulseRequests',TOKEN='pulse-request',READ_BUDGET='pulseReadBudget';
// resendMinutes: 답이 끊긴 채 점심을 먹고 와 다시 눌러도 같은 의뢰로 잇는다(12-25 검수: 10분이던 때는 그 뒤에 의뢰가 한 건 더 섰다). 보낸 줄을 떼는 때와 같은 하루다.
export const REQUEST_LIMITS=Object.freeze({
  draftDays:14,tokenDays:30,resendMinutes:1440,sendingMinutes:2,
  startsPerHourByClient:20,startsPerDay:300,submitsPerDay:50,savesPerHourByClient:1200,uploadsPerHourByClient:200,
  uploadBytesPerDayByClient:2*1024**3,uploadBytesPerDay:10*1024**3,
  filesPerDraft:30,bytesPerDraft:400*1024**2,fileBytes:100*1024**2,attachmentBytes:30*1024**2,
  // 주소 먼저 읽기(12-14 B판): 주소(IP)마다 시간당 · 하루 문턱. AI 하루 상한은 pulse-request-read.mjs가 센다.
  readsPerHourByClient:20,readsPerDayByClient:60,
  // 상세페이지 캡처로 읽기(12-15)의 몸통 한도: 캡처 석 장(장마다 1.5MB)을 base64로 담은 JSON이 들어가는 크기.
  captureBody:7*1024**2,
  // 의뢰서 답과 읽기의 몸통 한도(12-25): 손님이 들고 온 우리 가게 한 장(많아야 8,600자, 약 26KB)이 다른 답과 함께 들어온다.
  answersBody:64*1024,answersChars:26000,
  messagePhotoBytes:15*1024**2, // 문의 사진 한 장(운영 조각 8-B) — 휴대폰 사진이 넉넉히 들어가는 크기
  minimumFreeBytes:20*1024**3,
});
// 오류 문장은 한국어 그대로 둔다 — 고정 문장은 화면이 그 문장을 키로 번역하고(i18n.mjs), 손님 글이 끼는 동적 문장만
// code(SYNK_PULSE_…, server.mjs가 SYNK_ 접두만 내린다)를 붙여 화면이 코드로 번역한다(기획 12-2 「서버 오류」).
const fail=(message,status=400,code='')=>Object.assign(new Error(message),{status,...(code?{code}:{})});
const busy=()=>fail('지금 의뢰가 많아요. 잠시 뒤에 다시 시도하거나 hello@synk.im으로 알려 주세요.',429);
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const digest=value=>createHash('sha256').update(value).digest('hex');
// 연락처 줄(row.contact)은 접수 때 「이름 · 메일 · 번호」로 시작하지만 담당자가 직통 번호나 메모를 덧붙여 둔다(12-25 검수).
// 그래서 메일이 바뀌어도 줄을 새로 짓지 않고 옛 메일 자리만 바꾼다. 옛 메일이 없으면 이름 뒤에 끼우고, 한도(300자)를 넘기면 적어 둔 글을 자르는 대신 그대로 둔다.
export function contactWithMail(line,{name='',phone='',olds=[],email=''}={}){
  const was=String(line||'').trim(),join=parts=>parts.map(part=>String(part||'').trim()).filter(Boolean).join(' · ');
  if(!was)return join([name,email,phone]).slice(0,300);
  const fits=next=>next.length<=300?next:was,find=address=>{
    for(let i=0;i+address.length<=was.length;i+=1)if(was.slice(i,i+address.length).toLowerCase()===address.toLowerCase()&&!/[\w.%+@-]$/.test(was.slice(0,i))&&!/^(?:[\w%+@-]|\.\w)/.test(was.slice(i+address.length)))return i;
    return -1;
  };
  for(const old of olds.map(value=>String(value||'').trim()).filter(Boolean)){const i=find(old);if(i>=0)return fits(join((was.slice(0,i)+email+was.slice(i+old.length)).split(' · ')));}
  if(!email||find(email)>=0)return was;
  const parts=was.split(' · ');return fits(name&&parts[0].trim()===String(name).trim()?join([name,email,...parts.slice(1)]):join([email,was]));
}
// 상세페이지 캡처(12-15): 화면이 JPEG나 PNG를 base64로 석 장까지 보낸다. 장마다 형식, 크기, 첫 바이트를 보고 하나라도 어긋나면 통째로 돌려보낸다.
const CAPTURE_TYPES=['image/jpeg','image/png'],CAPTURE_BAD='캡처 그림을 확인해 주세요. PNG나 JPG로 올려 주세요.';
function capturesOf(value){
  if(!Array.isArray(value)||!value.length||value.length>READ_LIMITS.captures)throw fail('캡처는 석 장까지 올릴 수 있습니다. 다시 올려 주세요.');
  return value.map(item=>{
    const type=object(item)&&typeof item.type==='string'?item.type:'',data=object(item)&&typeof item.data==='string'?item.data:'';
    if(!CAPTURE_TYPES.includes(type)||!data||data.length>Math.ceil(READ_LIMITS.captureBytes/3)*4||data.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw fail(CAPTURE_BAD);
    const bytes=Buffer.from(data,'base64');
    if(!bytes.length||bytes.length>READ_LIMITS.captureBytes||!validMediaSignature(type,bytes.subarray(0,16)))throw fail(CAPTURE_BAD);
    return {bytes,mimeType:type};
  });
}
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;
function text(value,max){if(value===undefined||value===null)return '';if(typeof value!=='string'||value.length>max||CONTROL.test(value))throw fail('입력 내용과 길이를 확인해 주세요.');return value.trim();}
// 주소는 쓰는 동안 막지 않는다(저장은 글자 그대로). 보낼 때만 고쳐 쓰고, 고칠 수 없으면 어느 칸인지 말한다.
// 칸마다 문장 하나를 통째로 받는다(번역 키가 고정 문장이 되게 — 이름을 끼워 잇지 않는다).
function link(value,strict,message){
  const raw=text(value,4000);if(!raw||!strict)return raw; // 주소 칸은 1,000자까지 받는다. 한글이 풀린 채 온 주소는 다듬으면 아홉 배까지 길어진다
  const candidate=/^[a-z][a-z0-9+-]*:/i.test(raw)?raw:'https://'+raw;let parsed;
  try{parsed=new URL(candidate);}catch{throw fail(message);}
  if(!['https:','http:'].includes(parsed.protocol)||parsed.username||parsed.password)throw fail(message);
  return parsed.href;
}
// 빈 값은 안 보냄(undefined · null)과 빈 글뿐이다 — false · 0처럼 목록 밖의 다른 값은 거절한다(11-13 백엔드 검수 GA2: 그대로 저장되던 것).
const one=(value,list)=>{const found=value===undefined||value===null?'':value;if(found!==''&&!list.includes(found))throw fail('고른 값을 확인해 주세요.');return found;};
function many(value,list,max=list?.length??8,itemMax=40){if(value===undefined||value===null)return [];if(!Array.isArray(value)||value.length>max)throw fail('고른 값을 확인해 주세요.');const out=[...new Set(value.map(item=>text(item,itemMax)))].filter(Boolean);if(list&&out.some(item=>!list.includes(item)))throw fail('고른 값을 확인해 주세요.');return out;}

export const REQUEST_KINDS=['food','beauty','fashion','living','digital','app','place','brand'];
export const REQUEST_CHANNELS=['shorts','youtube','store','screen'];
export const REQUEST_PACKAGES=['s15','s30','s60','corp','photo','ask'];
// 모델 정하는 법: 추천 · 사람 없이 · 새 전용 인물(custom) · 이미 있는 전용 인물(persona). 언어와 상관없는 ID다.
const ACTIONS=['buy','install','visit','ask','remember'],WINS=['story','impact','laugh','ask'],APPROVERS=['one','many'],MODEL_CHOICES=MODEL_CHOICE_KINDS;
// 의뢰서 탭(2026-11-13 — 더하기만): 얼마나 과감하게 · 광고에 꼭 붙일 표시가 있는 업종(none 해당 없음 · unsure 잘 모름) · 목소리. 화면 request-data.mjs의 BOLD · NOTICES · VOICES와 같은 ID다.
const BOLDS=['safe','twist','wild'],VOICES=['narration','model','none'];
// 의뢰서 세 막(2026-11-26 — 더하기만): 마무리를 추천대로(rec) · 직접(custom), 마지막 화면(로고만 · 로고 + 한 줄 · 로고 + 안내), 그 한 줄. 화면 request-data.mjs ENDS와 같은 ID다.
// 12-14 B판 의뢰서: 마지막 화면에 「로고 + 제품」(product)을 더했다. 장면(scene)과 소리(music)는 B판 초안의 일곱 칸 가운데 둘이다(화면 request-data.mjs SCENES · MUSIC과 같은 ID).
const FINISHES=['rec','custom'],ENDS=['logo','line','info','product'],SCENES=['gallery','linen','table','bar'],MUSIC=['warm','night','quiet'];
const NOTICE_LABEL={'health-food':'건강기능식품',alcohol:'주류','functional-cosmetic':'기능성 화장품','beauty-device':'미용 기기','medical-device':'의료기기',sanitizer:'살균 · 소독 제품',kids:'어린이 제품',finance:'금융 · 투자',game:'게임',clinic:'병의원',academy:'학원','medical-pharma':'의료 · 제약'};
const NOTICES=[...Object.keys(NOTICE_LABEL),'none','unsure'];
const POINTS=['전개 · 구성','색감 · 빛','카메라 · 속도','모델 연기','소리 · 음악'];
export const REQUEST_SLOTS=['front','side','logo','label','use','detail','screens','space','menu','guide','scene','sound','etc'];
// 되묻기가 묻는 자료 칸(P1-2): 담당자가 고른 칸이 먼저이고 기타를 골랐으면 기타다. 고르지 않았으면 물음 글에서 추정하되, 틀린 칸보다 정하지 않는 쪽을 고른다.
// 정하지 않으면 답 파일은 기타 칸에 남아 담당자가 옮기지만, 틀린 칸에 들어가면 손님 방 「받은 자료」와 직원 자동 점검이 그 칸을 채운 것으로 잘못 센다.
// 그래서 나머지 글을 닫힌 목록으로 본다(세 번째 다시 검수 뒤 Fable 설계 검토 12-17). 칸 이름(그 업종의 칸 이름이나 「 · 」, 쉼표, 「이나」, 「과」로 이은 한 갈래. 다른 칸에도 나오는 갈래는 빼고,
// 로고 칸이 있으면 낱말 「로고」)을 긴 것부터 자리표로 바꾼 뒤, 자리표가 한 칸 것뿐이고 나머지 글이 모두 아는 말(요청하는 말, 파일 종류, 조사, 영문과 숫자, 칸 이름 앞의 꾸밈말)일 때만 정한다.
// 모르는 말이 하나라도 남으면 정하지 않는다: 「로고가 잘 보이는 제품 사진」, 「응원단 명단」, 「가로고」, 「로고송」. 글에서는 기타를 고르지 않는다.
// 답으로 올린 파일이 기타로 들어와도 이 칸으로 옮겨, 손님 방 「받은 자료」와 직원 자동 점검이 그 칸을 채운 것으로 본다.
const ASK_MARK='\uE000',ASK_SPLIT=/[\s.,!?·~…"'“”‘’「」『』()（）[\]{}<>:;/\\|*+=_-]+/u,ASK_LATIN=/^[A-Za-z0-9]+$/u,ASK_PARTICLES=['을','를','이','가','은','는','만','도','로','으로','의','까지','요'];
const ASK_NOUNS=['파일','사진','영상','이미지','원본','자료'];
const ASK_TAIL=new RegExp(`(?:${ASK_PARTICLES.join('|')})+$`,'u'),ASK_NAMED=new RegExp(`^([^${ASK_MARK}]*)${ASK_MARK}((?:${ASK_PARTICLES.join('|')})*)$`,'u'),ASK_JOINED=new RegExp(`${ASK_MARK}(?=${ASK_NOUNS.join('|')})`,'gu');
// 칸 이름 앞에만 올 수 있는 꾸밈말(「브랜드 로고」, 「회사로고」)과, 어디에 와도 되는 요청하는 말. 목록에 없는 말이 끼면 정하지 않는다.
const ASK_BEFORE=new Set(['브랜드','매장','가게','제품','회사','저희','앱','기존','새','최신','공식']);
const ASK_WORDS=new Set([...ASK_NOUNS,'고화질','고해상도','한','두','세','장','개','번','한번','한장','하나','전부','모두','더','다시','새로','혹시','꼭','좀','먼저','따로',
  '보내','보내주세요','보내주시면','보내주실','보내주시겠어요','보내주실래요','주세요','주시면','주실','주시겠어요','주실래요','해주세요','수','있을까요','있나요','있으면','있으시면',
  '부탁','부탁드려요','부탁드립니다','부탁해요','부탁합니다','드려요','드립니다','올려','올려주세요','올려주시면','첨부','첨부해','첨부해주세요','공유','공유해','공유해주세요','전달','전달해','전달해주세요',
  '감사합니다','고맙습니다','필요해요','필요합니다','가능할까요','가능하면','좋아요','좋습니다','좋겠어요']);
// 칸 이름 속 갈래: 「라벨이나 패키지 인쇄 파일」은 「라벨」과 「패키지 인쇄 파일」이다(12-25 가운뎃점을 걷으며 이름을 「이나」, 「과」로 이었다).
const slotPieces=label=>String(label).split(/ · |, |(?:이나|나|과|와) /u);
export function askSlot(ask,answers){
  if(REQUEST_SLOTS.includes(ask?.slot))return ask.slot;
  const said=String(ask?.label||'').replace(/\s+/g,' ').trim();if(!said||said.includes(ASK_MARK))return '';
  const slots=slotsFor(answers?.kind).filter(slot=>slot.id!=='etc'&&REQUEST_SLOTS.includes(slot.id)),shared=(piece,own)=>slots.some(slot=>slot!==own&&String(slot.label).includes(piece));
  const names=slots.flatMap(slot=>[String(slot.label),...slotPieces(slot.label).filter(piece=>piece.length>=2&&!shared(piece,slot))].map(name=>({id:slot.id,name})));
  if(slots.some(slot=>slot.id==='logo'))names.push({id:'logo',name:'로고',bare:true});
  // 긴 이름부터 자리표로 바꾼다(「로고 소리」 속 「로고」가 다시 걸리지 않게). 두 칸을 함께 물으면 어느 칸의 파일이 올지 모르므로 정하지 않는다.
  let marked=said;const hits=[];
  for(const item of [...names].sort((a,b)=>b.name.length-a.name.length))if(marked.includes(item.name)){hits.push(item);marked=marked.replaceAll(item.name,ASK_MARK);}
  const ids=new Set(hits.map(item=>item.id));if(ids.size!==1)return '';
  // 자리표 토막은 앞에 꾸밈말이나 영문(BI로고), 뒤에 조사만 붙을 수 있다(가로고, 응원단, 로고송은 아니다). 붙여 쓴 파일 종류(로고파일, 라벨사진)는 띄어 쓴 것과 같게 본다.
  // 다른 토막은 아는 말이어야 하고(영문에는 조사가 붙어도 된다), 꾸밈말은 칸 이름 앞에서만 받는다.
  const words=marked.replace(ASK_JOINED,ASK_MARK+' ').split(ASK_SPLIT).filter(Boolean);let named=false;
  for(const word of words){
    if(word.includes(ASK_MARK)){const m=ASK_NAMED.exec(word);if(!m||m[1]&&!ASK_BEFORE.has(m[1])&&!ASK_LATIN.test(m[1]))return '';named=true;continue;}
    const stem=word.replace(ASK_TAIL,'');
    if(ASK_PARTICLES.includes(word)||ASK_LATIN.test(stem)||/^[0-9]+(?:장|개|번)$/u.test(word)||ASK_WORDS.has(word)||ASK_WORDS.has(stem)||!named&&(ASK_BEFORE.has(word)||ASK_BEFORE.has(stem)))continue;
    return '';
  }
  // 패션처럼 「로고」가 다른 칸 이름의 갈래이기도 한 업종에서 「로고 … 사진」은 그 칸(원단 · 로고 · 디테일 사진)의 사진일 수 있어 정하지 않는다.
  if(hits.some(item=>item.bare)&&slots.some(slot=>slot.id!=='logo'&&slotPieces(slot.label).includes('로고'))&&words.some(word=>word.replace(ASK_TAIL,'')==='사진'))return '';
  return [...ids][0];
}
// 초안만 받는 인물 사진 칸(판 3): 접수 뒤 프로젝트 길(receiveProjectFile)은 이 칸을 받지 않는다 — 인물 사진이 프로젝트 자료(초대 링크로 열림)로 가면 안 된다.
const DRAFT_SLOTS=[...REQUEST_SLOTS,...PERSONA_SLOTS];
// 다국어 · 전용 인물 판 1(2026-11-09, 기획 12-2 「답 구조」 — 더하기만): 고른 모델의 헤어(캐스팅북 헤어 1 · 2 · 3), 소통 언어,
// 납품 언어, 대상 나라(ISO 두 글자), 견적을 보일 통화(표시만 — 값과 결제는 원화 그대로). 옛 화면이 안 보내면 빈 값으로 채운다.
// 옷(outfit, 2026-11-10 옷 · 머리 고르기): 고른 모델의 옷 세 벌(fullbody 기본 옷 · look-1 · look-2). 의뢰서에는 칸이 없고 방향을 고를 때 받는다.
const ANSWER_FIELDS=['name','kind','pendingProduct','channels','paid','package','slots','size','useNote','pageUrl','driveUrl','audience','oneThing','action','screenText','avoid','avoidNote','facts','notice','noticeText','win','bold','refs','avoidFeel','models','modelChoice','hair','outfit','voice','date','dateFree','approver','approverName','contactName','company','email','phone','consent','rights','contactLocale','outputLocales','targetMarket','quoteCurrency','personaRequest','finish','endCard','endLine','marketingConsent','scene','music','actionPicked','readFilled','sheet'];
// 12-08 3축 개편: 오리지널 캐릭터(IP01~IP06)도 정식 출연진이다. 유효한 모델 코드는 카탈로그 전체(ALL_CASTING_MODELS: M03 · 아이돌 · 솔로 · 퇴역 다섯 · 오리지널 캐릭터)이고, 2026-12-09 지운 옛 스톡모델 12명의 코드는 더 이상 받지 않는다.
const MODEL_IDS=ALL_CASTING_MODELS.map(model=>model.id);
const HAIRS=HAIR_IDS,OUTFITS=OUTFIT_IDS,CURRENCIES=['KRW','USD','JPY','EUR'];
// 맞춤 인물 요청(판 3, modelChoice custom일 때만 쓰인다): 인물 종류, 원하는 인상 · 나이대 · 헤어와 참고할 점, 원하는 쓰임, 이번만 / 다음 광고에도,
// 실제 인물이면 관계(본인 · 소속 모델 · 그 밖)와 당사자 동의 확인 방법(확인 링크 · 서류). 국적 · 신체 치수 · 학습 설정은 묻지 않는다.
const PERSONA_REQUEST_KEYS=['kind','look','use','keep','relation','consentWay'];
export const emptyPersonaRequest=()=>({kind:'',look:'',use:'',keep:'',relation:'',consentWay:''});
function personaRequestOf(value){
  if(value===undefined||value===null)return emptyPersonaRequest();
  if(!object(value)||Object.keys(value).some(key=>!PERSONA_REQUEST_KEYS.includes(key)))throw fail('맞춤 인물 요청 항목을 확인해 주세요.');
  return {kind:one(value.kind,['virtual','real']),look:text(value.look,600),use:text(value.use,300),keep:one(value.keep,['once','reuse']),relation:one(value.relation,['self','agency','other']),consentWay:one(value.consentWay,['link','document'])};
}
const markets=value=>{const out=many(value,null,8,2);if(out.some(code=>!/^[A-Z]{2}$/.test(code)))throw fail('고른 값을 확인해 주세요.');return out;};

export function emptyRequestAnswers(){return {name:'',kind:'',pendingProduct:false,channels:[],paid:false,package:'',slots:{},size:'',useNote:'',pageUrl:'',driveUrl:'',audience:'',oneThing:'',action:'',screenText:'',avoid:[],avoidNote:'',facts:'',notice:'',noticeText:'',win:'',bold:'',refs:[],avoidFeel:'',models:[],modelChoice:'',hair:'',outfit:'',voice:'',date:'',dateFree:false,approver:'',approverName:'',contactName:'',company:'',email:'',phone:'',consent:false,rights:false,contactLocale:'',outputLocales:[],targetMarket:[],quoteCurrency:'',personaRequest:emptyPersonaRequest(),finish:'',endCard:'',endLine:'',marketingConsent:false,scene:'',music:'',actionPicked:false,readFilled:[],sheet:{}};}
// 저장(strict 아님)은 길이 · 제어문자 · 고르는 값만 본다. 칸을 쓰는 중에 형식 때문에 자동 저장이 끊기면 안 된다.
// 형식(메일 · 번호 · 주소 · 날짜)은 보낼 때 본다. 파일 목록은 서버가 쥐고, 답에서는 「지금 없어요」 표시만 받는다.
export function normalizeRequestAnswers(input,{strict=false}={}){
  if(!object(input)||Object.keys(input).some(key=>!ANSWER_FIELDS.includes(key)))throw fail('의뢰서 입력 항목을 확인해 주세요.');
  const slots={};if(input.slots!==undefined){if(!object(input.slots))throw fail('준비물 항목을 확인해 주세요.');for(const [key,value]of Object.entries(input.slots)){if(!REQUEST_SLOTS.includes(key)||!object(value))throw fail('준비물 항목을 확인해 주세요.');if(value.none===true)slots[key]={none:true};}}
  const refs=[];if(input.refs!==undefined){if(!Array.isArray(input.refs)||input.refs.length>3)throw fail('참고 광고는 셋까지 적어 주세요.');for(const ref of input.refs){if(!object(ref)||Object.keys(ref).some(key=>!['url','points','why'].includes(key)))throw fail('참고 광고 항목을 확인해 주세요.');const item={url:link(ref.url,strict,'참고 광고 주소를 확인해 주세요.'),points:many(ref.points,POINTS),why:text(ref.why,300)};if(item.url||item.points.length||item.why)refs.push(item);}}
  let date=text(input.date,10);if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)){if(strict)throw fail('받고 싶은 날을 확인해 주세요.');date='';}
  const email=text(input.email,254);if(strict&&email&&!isMail(email))throw fail('이메일 주소를 확인해 주세요.');
  // 점으로 나눈 번호(010.1234.5678 · +1 415.555.0134)도 받는다 — 국내 명함 · 북미에서 흔한 꼴인데 보내기 단계에서 거절되던 것(11-11 판 6 시나리오 12).
  const phone=text(input.phone,30);if(strict&&phone&&!/^[0-9+\-(). ]{7,30}$/.test(phone))throw fail('휴대폰 번호를 확인해 주세요.');
  // 「모델이 직접 말해요」는 사람이 나올 때만 뜻이 있다 — 「사람 없이」와 함께 오면 목소리를 비운다(화면도 같은 규칙).
  const modelChoice=one(input.modelChoice,MODEL_CHOICES),voice=one(input.voice,VOICES),models=many(input.models,MODEL_IDS,2),noLook=isOriginalCharacter(models[0]);
  // 오리지널 캐릭터는 옷 · 머리 사진이 없다 — 첫 출연진이 캐릭터면 옷 · 머리를 비운다.
  return {
    name:text(input.name,120),kind:one(input.kind,REQUEST_KINDS),pendingProduct:!strict&&!input.kind&&input.pendingProduct===true,channels:many(input.channels,REQUEST_CHANNELS),paid:input.paid===true,package:one(input.package,REQUEST_PACKAGES),
    slots,size:text(input.size,120),useNote:text(input.useNote,200),pageUrl:link(input.pageUrl,strict,'제품 페이지 주소를 확인해 주세요.'),driveUrl:link(input.driveUrl,strict,'드라이브 주소를 확인해 주세요.'),
    audience:text(input.audience,300),oneThing:text(input.oneThing,300),action:one(input.action,ACTIONS),
    screenText:text(input.screenText,300),avoid:many(input.avoid,null,12,40),avoidNote:text(input.avoidNote,300),facts:text(input.facts,300),notice:one(input.notice,NOTICES),noticeText:text(input.noticeText,300),
    win:one(input.win,WINS),bold:one(input.bold,BOLDS),refs,avoidFeel:text(input.avoidFeel,200),models,modelChoice,hair:noLook?'':one(input.hair,HAIRS),outfit:noLook?'':one(input.outfit,OUTFITS),voice:modelChoice==='none'&&voice==='model'?'':voice,
    date,dateFree:input.dateFree===true,approver:one(input.approver,APPROVERS),approverName:text(input.approverName,80),contactName:text(input.contactName,80),company:text(input.company,100),email,phone,consent:input.consent===true,rights:input.rights===true,
    contactLocale:one(input.contactLocale,LOCALES),outputLocales:many(input.outputLocales,LOCALES,LOCALES.length,8),targetMarket:markets(input.targetMarket),quoteCurrency:one(input.quoteCurrency,CURRENCIES),personaRequest:personaRequestOf(input.personaRequest),
    finish:one(input.finish,FINISHES),endCard:one(input.endCard,ENDS),endLine:text(input.endLine,80),
    // 후속 안내 메일 동의(선택, 12-07 Track 1): 접수 · 제작 동의(consent · rights)와 따로다. 비워도 접수 · 제작에 아무 차이가 없고, 납품 뒤 3일 · 14일 후속 메일만 이 값을 본다.
    marketingConsent:input.marketingConsent===true,
    // 손님이 「보고 나서 할 일」을 직접 눌렀다(12-19). 그 뒤 상세페이지를 다시 읽어도 행동을 바꾸지 않는다(다시 열어도 같게 저장한다).
    actionPicked:input.actionPicked===true,
    // 상세페이지 읽기가 채운 칸(12-19 검수 GA4): 다음 읽기는 이 칸만 바꾸고, 손님이 직접 쓴 칸은 읽은 글과 같아도 덮거나 비우지 않는다.
    readFilled:Array.isArray(input.readFilled)?['name','facts','oneThing'].filter(key=>input.readFilled.includes(key)):[],
    scene:one(input.scene,SCENES),music:one(input.music,MUSIC),
    // 함께 보낸 우리 가게 한 장(12-25): 아는 열여섯 줄의 글만 한도까지 다듬어 받는다. 꼴이 다르면 빈 한 장이다 — 값과 운영 조건을 다시 여쭙지 않으려고 담당자가 본다.
    sheet:cleanSheet(input.sheet),
  };
}
// 업로드 형식. 화면에 바로 띄우는 것은 서명을 재서 확인한 PNG · JPEG · MP4 · WebM뿐이고, 나머지는 내려받기 전용으로만 둔다.
// 소리(MP3 · WAV · M4A · AAC, 2026-11-13 의뢰서의 「브랜드 음악 · 로고 소리」 칸)도 내려받기 전용이다 — 화면에서 틀지 않는다.
const INLINE={'image/png':'png','image/jpeg':'jpg','video/mp4':'mp4','video/webm':'webm'};
const ATTACHMENT=/\.(webp|heic|heif|svg|ai|eps|pdf|ppt|pptx|mov|mp3|wav|m4a|aac)$/i;
const ftyp=head=>head.length>=12&&head.subarray(4,8).toString('ascii')==='ftyp';
// MPEG 소리 프레임 머리: 동기 11비트 뒤의 판(01은 없는 값) · 계층(II · III만 — 00은 ADTS, 11은 0xFF 0xFE로 시작하는 UTF-16 글과 겹친다) · 비트율(1111 없음) · 표본율(11 없음)까지 본다.
// 형식을 속인 파일을 거르는 확인일 뿐이고, 안전은 내려받기 전용으로만 내주는 데서 지킨다.
const mpegFrame=head=>head.length>=3&&head[0]===0xff&&(head[1]&0xe0)===0xe0&&(head[1]&0x18)!==0x08&&[0x02,0x04].includes(head[1]&0x06)&&(head[2]&0xf0)!==0xf0&&(head[2]&0x0c)!==0x0c;
const SIGNATURES={
  webp:head=>head.subarray(0,4).toString('ascii')==='RIFF'&&head.subarray(8,12).toString('ascii')==='WEBP',
  heic:ftyp,heif:ftyp,mov:head=>ftyp(head)||['moov','mdat','wide','free'].includes(head.subarray(4,8).toString('ascii')),
  svg:head=>/^\s*(?:﻿)?<(?:\?xml|svg|!--|!DOCTYPE)/i.test(head.toString('utf8')),
  pdf:head=>head.subarray(0,5).toString('ascii')==='%PDF-',
  ai:head=>['%PDF-','%!PS-'].includes(head.subarray(0,5).toString('ascii')),
  eps:head=>head.subarray(0,5).toString('ascii')==='%!PS-'||head.subarray(0,4).equals(Buffer.from([0xc5,0xd0,0xd3,0xc6])),
  pptx:head=>head.subarray(0,2).toString('ascii')==='PK',
  ppt:head=>head.subarray(0,4).equals(Buffer.from([0xd0,0xcf,0x11,0xe0])),
  // MP3는 ID3 머리나 MPEG 소리 프레임 머리, AAC는 ADTS 머리(계층 00 · 표본율 칸 0~12), WAV는 RIFF…WAVE, M4A는 ftyp.
  mp3:head=>head.subarray(0,3).toString('ascii')==='ID3'||mpegFrame(head),
  aac:head=>head.length>=3&&head[0]===0xff&&(head[1]&0xf6)===0xf0&&((head[2]>>2)&0x0f)<=12,
  wav:head=>head.subarray(0,4).toString('ascii')==='RIFF'&&head.subarray(8,12).toString('ascii')==='WAVE',
  m4a:ftyp,
};
export function requestFileKind(mimeType,fileName){
  const name=String(fileName||'');
  if(INLINE[mimeType]){const extension=INLINE[mimeType],suffix=name.split('.').pop().toLowerCase();if([extension,...(extension==='jpg'?['jpeg']:[])].includes(suffix))return {inline:true,extension};}
  const attachment=ATTACHMENT.exec(name);if(attachment)return {inline:false,extension:'intake',type:attachment[1].toLowerCase()};
  throw fail('이 형식은 받을 수 없어요. 사진(JPG · PNG), 영상(MP4), 로고(AI · SVG · PDF), 소리(MP3 · WAV · M4A) 같은 파일로 보내 주시거나 드라이브 링크를 적어 주세요.',415);
}
// 인물 사진: 화면에 띄우는 JPG · PNG, 또는 휴대폰 사진 HEIC · WebP(내려받기 전용 — 직원이 바꿔 판으로 올린다). 영상 · 문서는 받지 않는다.
export function personaFileKind(mimeType,fileName){
  let kind;try{kind=requestFileKind(mimeType,fileName);}catch{kind=null;}
  if(kind&&(kind.inline&&String(mimeType).startsWith('image/')||!kind.inline&&['webp','heic','heif'].includes(kind.type)))return kind;
  throw fail('인물 사진은 JPG · PNG로 보내 주세요. 휴대폰 사진(HEIC · WebP)도 받지만 담당자가 바꿔서 봐요.',415);
}
export const validRequestFile=(kind,mimeType,head)=>kind.inline?validMediaSignature(mimeType,head):!!SIGNATURES[kind.type]?.(head);
// 새 고객 방을 쓸 프로젝트: 의뢰서가 있거나, 담당자가 막 만들어 아직 아무 자료도 쌓이지 않은 프로젝트. 옛 자료가 쌓인 프로젝트는 옛 탭을 그대로 쓴다.
export function usesRequestFlow(row,studio){
  if(studio?.request)return true;
  return ['received','planning'].includes(row.stage)&&!studio?.strategy?.revision&&!studio?.scenes?.length&&!studio?.concepts?.length&&!studio?.references?.length&&!studio?.assets?.length&&!row.intake?.files?.length&&!row.messages?.length&&!row.versions?.length;
}
// 접수 번호의 날짜는 한국 날짜다(서버 시계는 UTC — 11-10 03:34 KST 접수가 P-1109로 찍혔다).
const kstMonthDay=at=>{const date=new Date(new Date(at).getTime()+9*3600000);return `${String(date.getUTCMonth()+1).padStart(2,'0')}${String(date.getUTCDate()).padStart(2,'0')}`;};
const requestNumber=at=>`P-${kstMonthDay(at)}-${randomBytes(2).toString('hex').toUpperCase()}`;
export function requestSummaryRows(a,files=[],personaFiles=null){
  return [kindOf(a)?.label,a.oneThing&&`남길 것: ${a.oneThing}`,a.audience&&`보는 사람: ${a.audience}`,a.channels?.length&&`올릴 곳: ${a.channels.join(', ')}`,a.package&&`구성: ${a.package}`,`받은 자료: ${files.length}개`,personaFiles&&`맞춤 인물: ${a.personaRequest?.kind==='real'?'실제 인물':'새 가상 인물'} · 사진 ${personaFiles.length}장`].filter(Boolean).join('\n');
}

// personas: 인물 서비스(pulse-personas.mjs createPersonaService — 스위치 확인 · 인물 만들기). 없으면 맞춤 인물 요청을 받지 않는다.
// workspaces: 고객 브랜드 서비스(pulse-workspaces.mjs — 판 4 내 모델 다시 쓰기의 붙임 검사 · 담당자). 없으면 다시 쓰기 의뢰를 받지 않는다.
// reader: 주소 먼저 읽기(pulse-request-read.mjs createPulseRequestReader). 없으면 /pulse/api/request/read는 없는 주소다.
// 접수에 옮기는 읽기 결과. 보낸 한 장으로 읽었거나 한 장 없이 읽은 것이면 그대로 옮긴다. 읽은 뒤 한 장을 고쳤으면 보낸 한 장에 맞추고, 빼고 보냈으면 한 장에서 온 글 가운데 손님이 답에 남긴 것만 옮긴다.
export function readToKeep(read,answers){
  const sheet=countLines(answers.sheet)?answers.sheet:null,lines=Array.isArray(read.lines)?read.lines:[];
  if(sheet&&read.mark===sheetMark(sheet)||!read.mark&&read.from!=='sheet')return read;
  const now=sheet?readOnSheet(read,answers,sheet):{...read,lines:lines.filter(item=>!item?.own||item.t===answers.oneThing)};
  if(read.from!=='sheet')return now;
  const facts=String(answers.facts||'').split('\n').map(item=>item.trim());
  return {...now,description:sheet?sheetFacts(read.name,'',sheet).description:'',brand:answers.company&&answers.company!==read.brand?'':read.brand||'',feats:(Array.isArray(read.feats)?read.feats:[]).filter(item=>facts.includes(item))};
}
export function createPulseRequests({store,clientProjects,clock=()=>new Date().toISOString(),freeBytes,personas=null,workspaces=null,intakePaused=null,intakeFull=null,reader=null}){
  const directory=()=>resolve(store.directory,'pulse-request-media'),media=()=>resolve(store.directory,'studio-media');
  const inDraft=name=>{if(!/^[a-f0-9-]{36}\.(?:part|mp4|webm|png|jpg|intake)$/.test(name))throw fail('파일 경로를 확인해 주세요.',404);const path=resolve(directory(),name);if(dirname(path)!==directory())throw fail('파일 경로를 확인해 주세요.',404);return path;};
  const inMedia=name=>{if(!/^[a-f0-9-]{36}\.(?:upload|mp4|webm|png|jpg|intake)$/.test(name))throw fail('파일 경로를 확인해 주세요.',404);const path=resolve(media(),name);if(dirname(path)!==media())throw fail('파일 경로를 확인해 주세요.',404);return path;};
  const now=()=>Date.parse(clock());
  // 문턱 값은 메모리에 둔다(쓰기 서버 하나). 시작 · 접수 수는 기록을 세어 재시작에도 이어지고, 파일 바이트 수는 재시작하면 다시 센다 — 디스크 여유 검사가 마지막 방어다.
  const counters=new Map();
  function count(key,amount,max,windowMs){
    const stamp=now();for(const [name,row]of counters)if(row.until<=stamp)counters.delete(name);
    if(counters.size>5000)throw busy();
    const row=counters.get(key)||{until:stamp+windowMs,value:0};if(row.value+amount>max)throw busy();
    row.value+=amount;counters.set(key,row);
  }
  const recent=hours=>store.all(KIND).filter(row=>now()-Date.parse(row.createdAt)<hours*3600000);
  async function assertDisk(){
    const check=freeBytes||(async()=>{const info=await statfs(store.directory);return Number(info.bavail)*Number(info.bsize);});
    let free;try{free=await check();}catch{return;}
    // 5xx는 회사 서버가 글을 가리므로(현장 노트 배포_공개) 손님이 읽어야 할 안내는 4xx로 낸다.
    if(free<REQUEST_LIMITS.minimumFreeBytes)throw fail('지금은 파일을 받을 수 없어요. 드라이브 링크를 적어 주시거나 hello@synk.im으로 알려 주세요.',409);
  }
  function draftOf(raw,csrf,{write=false}={}){
    const auth=store.readToken(raw,TOKEN);let row=auth&&store.get(KIND,auth.body.requestId);
    // 보낸 줄은 하루 뒤 떼지만(retireUnconfirmed) 초안 쿠키는 30일 간다. 그사이 보내기의 답을 못 받은 창이 다시 누르면 기한 지난 초안으로 알고 새로 만들어 같은 의뢰를 또 접수했다(12-27 검수).
    // 접수된 의뢰에 이 초안의 이름(draftId)이 남아 있으면 보낸 것이다.
    if(auth&&!row&&store.all('clientProjects').some(one=>one.studio?.request?.draftId===auth.body.requestId))throw fail('이미 보낸 의뢰서예요. 받은 링크로 열어 주세요.',401,'SYNK_PULSE_REQUEST_SENT');
    if(!row||row.status==='removing')throw fail('이어 쓸 의뢰서를 찾지 못했어요. 처음부터 시작해 주세요.',401);
    // 보내다 서버가 멈춘 초안은 잠시 뒤 다시 쓸 수 있다.
    if(row.status==='sending'&&now()-Date.parse(row.sendingAt)>REQUEST_LIMITS.sendingMinutes*60000){const {sendingAt,sendingId,...rest}=row;row={...rest,status:'draft'};}
    // 보낸 뒤의 토큰은 응답을 못 받은 경우의 다시 보내기만 하루 동안 허용한다.
    if(row.status==='submitted'&&now()-Date.parse(row.submittedAt)>REQUEST_LIMITS.resendMinutes*60000)throw fail('이미 보낸 의뢰서예요. 받은 링크로 열어 주세요.',401,'SYNK_PULSE_REQUEST_SENT');
    if(write&&(typeof csrf!=='string'||csrf!==auth.body.csrf))throw fail('화면을 새로 고친 뒤 다시 시도해 주세요.',403);
    return {auth,row};
  }
  const fileView=file=>({id:file.id,slot:file.slot,fileName:file.fileName,mimeType:file.mimeType,byteSize:file.byteSize,inline:file.inline,...(file.source?{source:file.source}:{})});
  // 읽기 결과(row.read): 손님이 지운 쪽 사진은 뺀다.
  const readView=row=>{const value=row?.read;if(!object(value))return null;const ids=new Set((row.files||[]).map(file=>file.id));return {...value,images:(Array.isArray(value.images)?value.images:[]).filter(id=>ids.has(id)),logo:ids.has(value.logo)?value.logo:''};};
  // droppedModels는 내리지 않고, 모델 단계를 열어 둘지(modelStepOpen)만 내린다(GA3 · GA4).
  const view=(row,auth)=>({id:row.id,status:row.status,step:row.step||'',answers:row.answers||emptyRequestAnswers(),files:(row.files||[]).map(fileView),csrf:auth?.body?.csrf,number:row.number||'',...(modelStepOpenOf(row)?{modelStepOpen:true}:{}),...(object(row.read)?{read:readView(row)}:{})});

  function start(input={},{client=''}={}){
    pruneDrafts().catch(()=>{});
    if(!object(input)||input.website)throw fail('의뢰서 요청을 확인해 주세요.');
    // 접수를 쉬는 동안(운영 조각 3, pulse-capacity.mjs): 막는 자리는 새 초안을 여는 여기 하나뿐이다. 쓰던 초안의 저장 · 보내기 · 다시 보내기는 이 길을 지나지 않는다.
    if(intakePaused?.())throw fail('지금은 잠시 접수를 쉬어요. 다시 열리면 이 화면에서 바로 시작하실 수 있어요.',409,'SYNK_PULSE_INTAKE_PAUSED');
    // 제작 자리 · 대기가 모두 찼을 때(운영 조각 6-B): 새로 쓰기 시작만 막는다 — 쓰던 초안의 보내기 · 다시 보내기는 그대로 받는다(대기로).
    if(intakeFull?.())throw fail('지금은 예약이 찼어요. 자리가 나면 이 화면에서 다시 받아요.',409,'SYNK_PULSE_INTAKE_FULL');
    count('start:'+digest(client),1,REQUEST_LIMITS.startsPerHourByClient,3600000);
    if(recent(24).length>=REQUEST_LIMITS.startsPerDay)throw busy();
    const at=clock(),id=randomUUID(),csrf=randomBytes(24).toString('base64url');
    const row={id,revision:1,status:'draft',createdAt:at,updatedAt:at,step:'',answers:emptyRequestAnswers(),files:[],bytes:0};
    store.put(KIND,id,row);
    const token=store.mint(TOKEN,null,{requestId:id,csrf},REQUEST_LIMITS.tokenDays*1440);
    return {token,draft:view(row,{body:{csrf}})};
  }
  // 쓰던 의뢰서가 있는지 묻는 자리다. 없거나 기한이 지났으면 「없음」으로 답해 첫 손님의 콘솔에 오류가 남지 않게 한다.
  function read(raw){try{const {auth,row}=draftOf(raw);return {draft:view(row,auth)};}catch(error){if(error.status===401)return {draft:null};throw error;}}
  function save(raw,csrf,input,{client=''}={}){
    count('save:'+digest(client),1,REQUEST_LIMITS.savesPerHourByClient,3600000);
    return store.transaction(()=>{
      const {auth,row}=draftOf(raw,csrf,{write:true});
      if(row.status!=='draft')throw fail('이미 보낸 의뢰서예요.',409);
      if(!object(input)||Object.keys(input).some(key=>!['answers','step'].includes(key)))throw fail('의뢰서 입력 항목을 확인해 주세요.');
      // 이 초안에 이미 있던 지운 모델 ID만 빼고 받는다 — 배포 전에 열어 둔 탭이 계속 자동 저장해도 막히지 않게(GA3).
      const {incoming,stale}=withoutStaleInput(row,input.answers);
      const answers=normalizeRequestAnswers(incoming);
      // 내 모델 다시 쓰기(판 4, 설계 5-4 · 5판 D8): persona는 붙이기(/api/customer/pulse/draft-persona)로만 생긴다 — 붙임이 있을 때만 그대로 두고(카탈로그 모델 · 헤어는 비운다),
      // 다른 선택으로 바꿔 저장하면 붙임을 지운다. 스위치가 꺼졌으면 붙임이 남아 있어도 persona를 받지 않는다.
      let personaAttach=row.personaAttach||null;
      if(answers.modelChoice==='persona'){if(!personaAttach||!workspaces?.enabled())throw fail('내 모델에서 다시 골라 주세요.',409);answers.models=[];answers.hair='';}
      else personaAttach=null;
      const {personaAttach:dropped,...rest}=row;
      const updated={...rest,answers,step:text(input.step,20),updatedAt:clock(),...(personaAttach?{personaAttach}:{}),...(stale.size?{droppedModels:[...stale].slice(0,4)}:{})};
      store.put(KIND,row.id,updated);
      return {draft:view(updated,auth)};
    });
  }
  // 파일 받기: 스트림으로 쓰면서 재고, 끝난 뒤 서명을 확인한다. 실패하면 조각을 남기지 않는다.
  async function receive(req,raw,csrf,{client=''}={}){
    const before=draftOf(raw,csrf,{write:true}).row;
    if(before.status!=='draft')throw fail('이미 보낸 의뢰서예요.',409);
    if(before.files.length>=REQUEST_LIMITS.filesPerDraft)throw fail('파일은 30개까지 보낼 수 있어요. 나머지는 드라이브 링크로 적어 주세요.',413);
    count('upload:'+digest(client),1,REQUEST_LIMITS.uploadsPerHourByClient,3600000);
    await assertDisk();
    const header=key=>{const value=req.headers[key];if(value==null)return '';try{return decodeURIComponent(value);}catch{throw fail('파일 이름을 확인해 주세요.');}};
    const fileName=text(header('x-file-name'),200),slot=one(header('x-request-slot'),DRAFT_SLOTS),mimeType=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();
    if(!fileName||!slot)throw fail('파일 정보를 확인해 주세요.');
    const personaSlot=PERSONA_SLOTS.includes(slot);
    if(personaSlot&&!personas?.flags().personaRequest)throw fail('맞춤 인물 요청은 아직 받지 않아요. 다른 모델 선택으로 보내 주세요.',409);
    const kind=personaSlot?personaFileKind(mimeType,fileName):requestFileKind(mimeType,fileName),limit=kind.inline?REQUEST_LIMITS.fileBytes:REQUEST_LIMITS.attachmentBytes,tooBig=()=>fail(kind.inline?'파일은 100MB까지 받을 수 있어요. 더 크면 드라이브 링크로 적어 주세요.':'이 형식은 30MB까지 받을 수 있어요. 더 크면 드라이브 링크로 적어 주세요.',413);
    const declared=Number(req.headers['content-length']);if(declared>limit)throw tooBig();
    if(before.bytes+(declared||0)>REQUEST_LIMITS.bytesPerDraft)throw fail('파일이 많아요. 나머지는 드라이브 링크로 적어 주세요.',413);
    if(declared){count('bytes:'+digest(client),declared,REQUEST_LIMITS.uploadBytesPerDayByClient,86400000);count('bytes:all',declared,REQUEST_LIMITS.uploadBytesPerDay,86400000);}
    const id=randomUUID(),temporary=inDraft(id+'.part');
    await mkdir(directory(),{recursive:true,mode:0o700});
    const handle=await open(temporary,'wx',0o600),sha=createHash('sha256');let size=0,head=Buffer.alloc(0);
    try{
      for await(const chunk of req.iterator({destroyOnReturn:false})){
        size+=chunk.length;if(size>limit){req.resume();throw tooBig();}
        if(head.length<4096)head=Buffer.concat([head,chunk.subarray(0,4096-head.length)]);
        sha.update(chunk);let offset=0;while(offset<chunk.length){const {bytesWritten}=await handle.write(chunk,offset,chunk.length-offset);offset+=bytesWritten;}
      }
      await handle.close();
      if(!size||!validRequestFile(kind,mimeType,head))throw fail('파일 내용이 형식과 달라요. 다른 파일을 골라 주세요.',415);
      if(!declared){count('bytes:'+digest(client),size,REQUEST_LIMITS.uploadBytesPerDayByClient,86400000);count('bytes:all',size,REQUEST_LIMITS.uploadBytesPerDay,86400000);}
      const diskName=`${id}.${kind.extension}`,file={id,slot,diskName,fileName,mimeType:kind.inline?mimeType:'application/octet-stream',byteSize:size,sha256:sha.digest('hex'),inline:kind.inline,at:clock()};
      await rename(temporary,inDraft(diskName));
      try{
        return store.transaction(()=>{
          const {auth,row}=draftOf(raw,csrf,{write:true});
          if(row.status!=='draft')throw fail('이미 보낸 의뢰서예요.',409);
          if(row.files.length>=REQUEST_LIMITS.filesPerDraft||row.bytes+size>REQUEST_LIMITS.bytesPerDraft)throw fail('파일이 많아요. 나머지는 드라이브 링크로 적어 주세요.',413);
          const updated={...row,files:[...row.files,file],bytes:row.bytes+size,updatedAt:clock()};store.put(KIND,row.id,updated);
          return {file:fileView(file),draft:view(updated,auth)};
        });
      }catch(error){await unlink(inDraft(diskName)).catch(()=>{});throw error;}
    }catch(error){await handle.close().catch(()=>{});await unlink(temporary).catch(()=>{});throw error;}
  }
  // 주소 먼저 읽기(12-14 B판, 설계 docs/디자인/PULSE_의뢰서_퀀텀점프_20261214/라이브_설계.md 3절). 몸통은 {url} 또는 {name, note}(+locale)다.
  // 읽은 쪽 사진 · 로고는 reader가 받아 온 바이트를 초안 파일(source:'page')로 적는다 — 손님 브라우저는 남의 서버로 가지 않는다(검수 GA1 · CA5).
  // 다시 읽으면 앞의 쪽 파일을 지우고 read를 바꾼다(검수 A2). 쪽을 못 읽어도 200이다(read.ok:false · reason).
  // 주소 읽기의 AI 하루 상한(reader가 넘기는 max)은 기록으로 센다. 메모리에만 두면 배포로 서버를 다시 켤 때마다 0부터 센다(검수 GA7).
  const spendRead=max=>store.transaction(()=>{const day=new Date(now()+9*3600000).toISOString().slice(0,10),row=store.get(READ_BUDGET,'ai'),used=row?.day===day?Number(row.used)||0:0;if(used>=max)return false;store.put(READ_BUDGET,'ai',{day,used:used+1});return true;});
  // 읽기 문턱은 주소 읽기와 캡처 읽기를 함께 센다.
  const countRead=client=>{count('read:'+digest(client),1,REQUEST_LIMITS.readsPerHourByClient,3600000);count('read-day:'+digest(client),1,REQUEST_LIMITS.readsPerDayByClient,86400000);};
  // 한 초안의 읽기는 번호표로 앞뒤를 가린다. 요청이 닿으면 번호를 받고(readSeq), 입력을 다 본 뒤 그 번호로 시작한다(readId). 적을 때도 제 번호가 마지막으로 시작한 것이어야 한다.
  // 시각을 보지 않으니 같은 순간에 닿은 요청도 차례가 섞이지 않는다.
  const readTurn=(raw,csrf)=>store.transaction(()=>{const {row}=draftOf(raw,csrf,{write:true});if(row.status!=='draft')throw fail('이미 보낸 의뢰서예요.',409);const turn=(Number(row.readSeq)||0)+1;store.put(KIND,row.id,{...row,readSeq:turn});return turn;});
  // 읽기 두 길(주소 /read, 캡처 /read-capture)이 함께 쓰는 문이다. 차례: 토큰과 초안 상태를 보며 번호표 받기, 몸통 받기(take), 입력 보기, 시작, 읽기, 적기.
  // 번호표를 몸통보다 먼저 받으니 어느 길의 몸통이 늦게 도착해도 나중에 닿은 읽기를 앞지르지 않는다.
  // capture: 몸통에 captures가 꼭 있고, 주소는 다시 열지 않고 초안의 주소로만 적는다. 그림만 보고 읽으므로 적은 이름과 소개는 함께 받지 않는다.
  // signal은 손님 연결이 끊기면 꺼진다(server.mjs). 화면이 받지 못하는 읽기는 초안에 적지 않는다. 손님이 멈춘 읽기가 나중에 초안을 바꿔 놓지 않게.
  async function readPage(take,raw,csrf,{client='',capture=false,signal}={}){
    if(!reader)throw fail('의뢰서 요청을 확인해 주세요.',404);
    const readId=readTurn(raw,csrf),late=()=>fail('화면을 새로 고친 뒤 다시 시도해 주세요.',409);
    // 캡처는 몸통이 크니(7MB) 파일 받기처럼 문턱부터 세고 통과한 요청의 몸통만 받는다. 주소는 꼴이 맞을 때만 센다.
    if(capture)countRead(client);
    const input=await take();
    const keys=capture?['captures','url','locale']:['url','name','note','locale','sheet'];
    if(!object(input)||Object.keys(input).some(key=>!keys.includes(key)))throw fail('의뢰서 입력 항목을 확인해 주세요.');
    const url=link(input.url,true,'제품 페이지 주소를 확인해 주세요.'),name=text(input.name,120),note=text(input.note,300),locale=one(input.locale,LOCALES)||'ko';
    const captures=capture?capturesOf(input.captures):[],sheet=cleanSheet(input.sheet);
    if(!url&&!name&&!captures.length)throw fail('제품 페이지 주소나 제품 이름을 알려 주세요.');
    if(!capture)countRead(client);
    // 같은 초안의 읽기가 겹치면 나중 번호의 읽기만 적는다. 먼저 시작해 늦게 끝난 읽기가 새 읽기의 사진을 지우거나 덮지 않게(검수 GA3).
    // 몸통이 늦게 도착하는 사이 더 나중 번호가 시작했으면 AI를 부르기 전에 물러난다.
    store.transaction(()=>{const {row}=draftOf(raw,csrf,{write:true});if(row.status!=='draft')throw fail('이미 보낸 의뢰서예요.',409);if(signal?.aborted||Number(row.readId)>readId)throw late();store.put(KIND,row.id,{...row,readId});});
    const got=await reader.read({url,name,note,locale,spend:spendRead,captures,...(Object.keys(sheet).length?{sheet}:{})});
    const incoming=[...(got.photos||[]).map((item,index)=>({...item,slot:'front',fileName:`page-${index+1}`})),...(got.logo?[{...got.logo,slot:'logo',fileName:'page-logo'}]:[])];
    const written=[];
    if(incoming.length&&await assertDisk().then(()=>true,()=>false)){
      await mkdir(directory(),{recursive:true,mode:0o700});
      for(const item of incoming){
        if(!['image/png','image/jpeg'].includes(item.mimeType)||!Buffer.isBuffer(item.bytes)||!item.bytes.length||item.bytes.length>REQUEST_LIMITS.fileBytes)continue;
        const id=randomUUID(),extension=item.mimeType==='image/png'?'png':'jpg',diskName=`${id}.${extension}`;let handle=null;
        try{handle=await open(inDraft(diskName),'wx',0o600);await handle.writeFile(item.bytes);await handle.close();handle=null;}
        catch{await handle?.close().catch(()=>{});await unlink(inDraft(diskName)).catch(()=>{});continue;}
        written.push({id,slot:item.slot,diskName,fileName:`${item.fileName}.${extension}`,mimeType:item.mimeType,byteSize:item.bytes.length,sha256:digest(item.bytes),inline:true,at:clock(),source:'page'});
      }
    }
    let result;
    try{
      result=store.transaction(()=>{
        const {auth,row}=draftOf(raw,csrf,{write:true});
        if(row.status!=='draft')throw fail('이미 보낸 의뢰서예요.',409);
        if(signal?.aborted||row.readId!==readId)throw late();
        // 주소만 넣은 읽기(또는 캡처 읽기)가 실패하면 앞서 읽은 것(쪽 사진 · 로고 · 읽기 결과)을 그대로 둔다. 초안에서 다시 읽기가 막혀도 만들던 초안이 비지 않게(12-14).
        if((url||captures.length)&&!name&&!got.read?.ok)return {old:[],kept:[],draft:view(row,auth),read:{...got.read,images:[],logo:''}};
        const old=(row.files||[]).filter(file=>file.source==='page'),kept=[];
        let files=(row.files||[]).filter(file=>file.source!=='page'),bytes=files.reduce((sum,file)=>sum+(file.byteSize||0),0);
        for(const file of written){if(file.slot==='logo'&&files.some(item=>item.slot==='logo'))continue; // 손님이 올리신 로고가 있으면 쪽의 로고는 담지 않는다. 바꾸신 로고 옆에 앞 로고가 다시 붙어 함께 접수됐다(12-26 검수)
          if(files.length>=REQUEST_LIMITS.filesPerDraft||bytes+file.byteSize>REQUEST_LIMITS.bytesPerDraft)continue;files=[...files,file];bytes+=file.byteSize;kept.push(file);}
        const pageRead={...got.read,images:kept.filter(file=>file.slot==='front').map(file=>file.id),logo:kept.find(file=>file.slot==='logo')?.id||''};
        const updated={...row,files,bytes,read:pageRead,updatedAt:clock()};store.put(KIND,row.id,updated);
        return {old,kept,draft:view(updated,auth)};
      });
    }catch(error){for(const file of written)await unlink(inDraft(file.diskName)).catch(()=>{});throw error;}
    for(const file of written)if(!result.kept.includes(file))await unlink(inDraft(file.diskName)).catch(()=>{});
    for(const file of result.old){await unlink(inDraft(file.diskName)).catch(()=>{});await unlink(inMedia(file.diskName)).catch(()=>{});}
    return {read:result.read||result.draft.read,draft:result.draft};
  }
  // 방 안 의뢰서 읽기(12-18 초대 손님, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/초대손님_상세페이지읽기_설계_20261218.md 2절).
  // 공개 readPage와 같은 차례다: 번호표(ticket), 몸통 받기(take), 입력 보기, 시작(begin), 읽기, 사진 쓰기, 적기(finish).
  // 방의 기록을 바꾸는 세 고리는 pulse-studio.mjs가 낸다(startRequestRead · beginRequestRead · finishRequestRead). 사진은 방 파일과 같은 미디어 폴더에 쓴다.
  // 문턱과 AI 하루 상한은 공개 읽기와 함께 센다. 쪽을 못 읽어도 200이고(read.ok:false), 주소만 넣은 읽기가 실패하면 앞서 읽은 사진과 결과를 그대로 둔다.
  // 방 안 읽기(12-18 초대 손님): 주소 읽기만 받는다(이름으로 읽기는 부르는 화면이 없어 열지 않는다, 설계 검토 CA6).
  // 몸통 꼴과 문턱을 먼저 보고 나서 번호표를 받는다. 400 · 429로 끝나는 요청은 방 기록을 바꾸지 않는다(설계 검토 CA4 · A5).
  // 번호표는 방과 번호의 짝이다(ticket → {room,turn}). 시작과 적기는 같은 방의 같은 번호일 때만 지나간다(설계 검토 CA10).
  async function readProjectPage(take,{ticket,begin,finish,client='',signal}={}){
    if(!reader)throw fail('의뢰서 요청을 확인해 주세요.',404);
    const input=await take();
    if(!object(input)||Object.keys(input).some(key=>!['url','locale'].includes(key)))throw fail('의뢰서 입력 항목을 확인해 주세요.');
    const url=link(input.url,true,'제품 페이지 주소를 확인해 주세요.'),locale=one(input.locale,LOCALES)||'ko';
    if(!url)throw fail('제품 페이지 주소를 확인해 주세요.');
    countRead(client);
    const readId=ticket(),aborted=()=>!!signal?.aborted;
    begin(readId,aborted);
    // 손님이 멈추거나 창을 닫으면(signal) 읽기 모듈도 AI 호출과 사진 받기를 건너뛰거나 끊는다(구현 검수 CB1).
    const got=await reader.read({url,name:'',note:'',locale,spend:spendRead,signal});
    const keepOld=!got.read?.ok;
    const incoming=keepOld?[]:[...(got.photos||[]).map((item,index)=>({...item,slot:'front',fileName:`page-${index+1}`})),...(got.logo?[{...got.logo,slot:'logo',fileName:'page-logo'}]:[])];
    const written=[];
    if(incoming.length&&await assertDisk().then(()=>true,()=>false)){
      await mkdir(media(),{recursive:true,mode:0o700});
      for(const item of incoming){
        if(!['image/png','image/jpeg'].includes(item.mimeType)||!Buffer.isBuffer(item.bytes)||!item.bytes.length||item.bytes.length>REQUEST_LIMITS.fileBytes)continue;
        const id=randomUUID(),extension=item.mimeType==='image/png'?'png':'jpg',diskName=`${id}.${extension}`;let handle=null;
        try{handle=await open(inMedia(diskName),'wx',0o600);await handle.writeFile(item.bytes);await handle.close();handle=null;}
        catch{await handle?.close().catch(()=>{});await unlink(inMedia(diskName)).catch(()=>{});continue;}
        written.push({id,slot:item.slot,diskName,fileName:`${item.fileName}.${extension}`,mimeType:item.mimeType,byteSize:item.bytes.length,sha256:digest(item.bytes),inline:true,at:clock()});
      }
    }
    let result;
    try{result=finish(readId,{read:got.read,written,keepOld,aborted,maxFiles:REQUEST_LIMITS.filesPerDraft*2});}
    catch(error){for(const file of written)await unlink(inMedia(file.diskName)).catch(()=>{});throw error;}
    for(const file of written)if(!result.kept.includes(file.id))await unlink(inMedia(file.diskName)).catch(()=>{});
    for(const diskName of result.removed||[])await unlink(inMedia(diskName)).catch(()=>{});
    return result.state;
  }
  async function removeFile(raw,csrf,fileId){
    const removed=store.transaction(()=>{
      const {row,auth}=draftOf(raw,csrf,{write:true});
      if(row.status!=='draft')throw fail('이미 보낸 의뢰서예요.',409);
      const file=row.files.find(item=>item.id===fileId);if(!file)throw fail('파일을 찾지 못했어요.',404);
      const updated={...row,files:row.files.filter(item=>item.id!==fileId),bytes:row.bytes-file.byteSize,updatedAt:clock()};store.put(KIND,row.id,updated);
      return {file,draft:view(updated,auth)};
    });
    await unlink(inDraft(removed.file.diskName)).catch(()=>{});
    // 앞서 보내다 실패했으면 프로젝트 쪽 폴더로 옮겨 가 있다(submit). 접수 전이라 어느 프로젝트도 가리키지 않는다.
    await unlink(inMedia(removed.file.diskName)).catch(()=>{});
    return {draft:removed.draft};
  }
  // 본인이 고르며 올린 사진을 다시 보여 줄 때. 화면에 바로 띄우는 형식만 내준다.
  function draftFilePath(raw,fileId){const {row}=draftOf(raw),file=(row.files||[]).find(item=>item.id===fileId);if(!file||!file.inline)throw fail('파일을 찾지 못했어요.',404);return {paths:[inDraft(file.diskName),inMedia(file.diskName)],file};}
  function newNumber(at){
    const day=kstMonthDay(at),used=new Set([...store.all(KIND).map(row=>row.number),...store.all('clientProjects').map(row=>row.studio?.request?.number)].filter(Boolean));
    for(let i=0;i<20;i++){const candidate=`P-${day}-${randomBytes(2).toString('hex').toUpperCase()}`;if(!used.has(candidate))return candidate;}
    throw busy();
  }
  async function submit(raw,csrf,input,{client=''}={}){
    const {row:peek}=draftOf(raw,csrf,{write:true});
    // 응답을 못 받고 다시 누른 경우(보낸 뒤 하루): 원문 초대는 저장하지 않으므로 새로 발급해 같은 프로젝트로 잇는다.
    const again=row=>{const {invite,expiresAt}=clientProjects.reissueRequestInvite(row.projectId),opened=clientProjects.open(invite);return {number:row.number,at:row.submittedAt,projectId:row.projectId,invite,expiresAt,session:opened.session,csrf:opened.csrf,duplicate:true};};
    if(peek.status==='submitted')return store.transaction(()=>again(peek));
    if(!object(input)||Object.keys(input).some(key=>key!=='answers'&&key!=='from'))throw fail('의뢰서 입력 항목을 확인해 주세요.');
    const {incoming,stale}=withoutStaleInput(peek,input.answers),cameFrom=cameFromOf(input.from);
    const answers=normalizeRequestAnswers(incoming,{strict:true});
    if(!answers.name)throw fail('제품이나 브랜드 이름을 알려 주세요.');
    if(!answers.contactName||!(answers.email||answers.phone))throw fail('성함과 연락받을 곳(이메일이나 휴대폰)을 알려 주세요.');
    if(!answers.consent||!answers.rights)throw fail('동의 칸을 확인해 주세요.');
    const custom=answers.modelChoice==='custom',flags=personas?.flags()||{personaRequest:false,personaReal:false};
    if(custom&&!flags.personaRequest)throw fail('맞춤 인물 요청은 아직 받지 않아요. 다른 모델 선택으로 보내 주세요.',409);
    if(custom&&answers.personaRequest.kind==='real'&&!flags.personaReal)throw fail('실제 인물 출연 요청은 아직 받지 않아요. 새 가상 인물로 요청해 주세요.',409);
    // 내 모델 다시 쓰기(판 4, 설계 5-4): 몸통이 persona면 붙임이 꼭 있어야 하고(24시간 안 · 붙인 사람이 그 브랜드의 지금 회원 · 브랜드 활성 · 다시 쓸 수 있음),
    // 아니면 「내 모델에서 다시 골라 주세요」 409. 몸통이 다른 선택이면 붙임을 보지 않는다(보낸 뒤 초안 줄이 바뀌며 사라진다). 잠근 뒤 같은 검사를 한 번 더 한다.
    const reuse=answers.modelChoice==='persona';
    if(reuse){if(!workspaces)throw fail('내 모델에서 다시 골라 주세요.',409);workspaces.attachedRequest(peek);answers.models=[];answers.hair='';}
    count('submit:'+digest(client),1,10,3600000);
    if(store.all(KIND).filter(row=>row.status==='submitted'&&now()-Date.parse(row.submittedAt)<86400000).length>=REQUEST_LIMITS.submitsPerDay)throw busy();
    // 보내는 동안에는 새 파일 · 저장을 받지 않는다. 기록하는 파일 목록이 잠근 때의 목록과 같아야 한다.
    const sending=store.transaction(()=>{
      const {row}=draftOf(raw,csrf,{write:true});
      if(row.status==='submitted')return row;
      if(row.status==='sending')throw fail('보내는 중이에요. 잠시 뒤 다시 확인해 주세요.',409);
      const at=clock(),{consent,rights,...kept}=answers,locked={...row,answers:kept,...(stale.size?{droppedModels:[...stale].slice(0,4)}:{}),status:'sending',sendingAt:at,sendingId:randomUUID(),updatedAt:at};store.put(KIND,row.id,locked);return locked;
    });
    if(sending.status==='submitted')return store.transaction(()=>again(sending));
    // 파일은 앞으로만 옮기고 되돌리지 않는다(옮기고 되돌리던 처음 설계는 잠금이 풀린 사이의 경쟁을 막지 못했다 — GPT 세 회차 · Fable 설계 검토).
    // 프로젝트 쪽 폴더의 파일은 프로젝트가 가리키기 전까지 아무 일도 하지 않고 백업에도 오르지 않는다. 어디서 실패하거나 서버가 멈춰도 파일은 두 폴더 중 한 곳에 그대로 있고,
    // 같은 요청을 다시 보내면 그대로 잇는다. 다시 보내지 않으면 14일 정리(pruneDrafts)나 파일 지우기(removeFile)가 두 폴더를 함께 지운다.
    try{
      await mkdir(media(),{recursive:true,mode:0o700});
      for(const file of sending.files){
        const source=inDraft(file.diskName),target=inMedia(file.diskName);
        try{await rename(source,target);}catch(error){if(error.code!=='ENOENT')throw error;if(!await stat(target).catch(()=>null))throw fail(`「${file.fileName}」 파일을 찾지 못했어요. 지우고 다시 올려 주세요.`,409,'SYNK_PULSE_FILE_MISSING');}
      }
      const done=store.transaction(()=>{
        const {row}=draftOf(raw,csrf,{write:true}),held=store.get(KIND,sending.id);
        // 늦게 끝난 보내기: 다른 보내기가 이미 접수했다. 여기서 새 초대를 만들면 손님이 쓰고 있는 세션이 끊긴다.
        if(held?.status==='submitted')throw fail('이미 보낸 의뢰서예요. 받은 링크로 열어 주세요.',409);
        // 옮기는 일이 2분을 넘기면 잠금이 풀린다. 그 사이 손님이 저장하거나 파일을 더했거나 다른 보내기가 잠금을 가져갔으면 잠근 때의 목록을 기록하면 안 되니 여기서 멈춘다.
        if(held?.status!=='sending'||held.sendingId!==sending.sendingId)throw fail('보내는 동안 내용이 바뀌었어요. 다시 보내 주세요.',409);
        // 인물 사진 칸은 프로젝트 자료로 가지 않는다: 맞춤 인물이면 인물 문서의 출처로, 아니면 접수 뒤 지운다(손님이 마음을 바꾼 얼굴 사진).
        const at=clock(),attached=reuse?workspaces.attachedRequest(held,at):null;
        // 읽기 결과는 보낸 답의 주소와 같을 때만 옮긴다(다른 탭에서 다른 주소를 읽었거나 주소를 바꾼 뒤 — 검수 GA3 · A2).
        // 옮기지 않는 읽기가 받아 온 쪽 사진 · 로고는 다른 제품의 것이니 이 의뢰의 자료로 넣지 않고 지운다(검수 GA2).
        const pageRead=readView(sending),carried=pageRead&&(pageRead.url||'')===(answers.pageUrl||'')?pageRead:null,stale=carried?[]:sending.files.filter(file=>file.source==='page');
        const no=newNumber(at),personaFiles=sending.files.filter(file=>PERSONA_SLOTS.includes(file.slot)),files=sending.files.filter(file=>!PERSONA_SLOTS.includes(file.slot)&&!stale.includes(file));
        const assets=files.filter(file=>file.inline).map(file=>({id:file.id,diskName:file.diskName,fileName:file.fileName,mimeType:file.mimeType,byteSize:file.byteSize,slot:file.slot,author:'customer',authorId:'customer',authorName:answers.contactName,at:file.at}));
        const attachments=files.filter(file=>!file.inline).map(file=>({id:file.id,diskName:file.diskName,fileName:file.fileName,byteSize:file.byteSize,mimeType:file.mimeType,sha256:file.sha256,kind:'attachment',slot:file.slot}));
        const {consent,rights,...kept}=answers;
        // 내 제품 광고 진단서 1장(12-07): 접수 직후 작업방에 바로 보이는 1차판. 담당자 · 자동화가 request_audit로 정밀판을 올리면 바뀐다.
        const request={schemaVersion:1,number:no,draftId:row.id,status:'submitted',submittedAt:at,consentAt:at,answers:kept,files:files.map(fileView),asks:[],notes:[],rounds:[],auditCard:auditFromAnswers(kept,at),...(carried?{read:readToKeep(carried,answers)}:{})};
        const studio={...emptyPulseStudio(),assets,request,...(cameFrom?{cameFrom}:{})};
        const contact=[answers.contactName,answers.email,answers.phone].filter(Boolean).join(' · ').slice(0,300);
        // 다시 쓰기 의뢰는 붙임을 workspaceRequest로 옮겨 적고(직원이 접수 때 확인한다 — 설계 3-3), 담당자는 그 브랜드 담당(일하는 직원이면).
        const {project,invite,expiresAt}=clientProjects.createFromRequest({title:answers.name,customerName:answers.company||answers.contactName,contact,summary:requestSummaryRows(answers,files,custom?personaFiles:null),studio,attachments,...(attached?{ownerId:attached.ownerId,workspaceRequest:attached.workspaceRequest}:{})});
        if(custom)personas.create({projectId:project.id,request:{...answers.personaRequest,kind:answers.personaRequest.kind||'virtual'},files:personaFiles,at});
        const opened=clientProjects.open(invite);
        store.put(KIND,row.id,{id:row.id,status:'submitted',createdAt:row.createdAt,submittedAt:at,updatedAt:at,files:[],bytes:0,projectId:project.id,number:no});
        return {receipt:{number:no,at,projectId:project.id,invite,expiresAt,session:opened.session,csrf:opened.csrf},discard:[...(custom?[]:personaFiles),...stale]};
      });
      for(const file of done.discard)await unlink(inMedia(file.diskName)).catch(()=>{});
      return done.receipt;
    }catch(error){
      store.transaction(()=>{const current=store.get(KIND,sending.id);if(current?.status==='sending'&&current.sendingId===sending.sendingId){const {sendingAt,sendingId,...rest}=current;store.put(KIND,sending.id,{...rest,status:'draft'});}});
      throw error;
    }
  }
  // 14일 안 건드린 초안을 지운다. 공개 요청에서 돌아도 되는 유일한 정리다(남의 프로젝트에 닿지 않는다).
  async function pruneDrafts(){
    const stamp=now(),stale=row=>row?.status==='removing'||['draft','sending'].includes(row?.status)&&stamp-Date.parse(row.updatedAt||row.createdAt)>REQUEST_LIMITS.draftDays*86400000;
    for(const {id} of store.all(KIND).filter(stale)){
      // 지우기 직전에 다시 보고 표시부터 한다(표시한 뒤로는 손님이 쓸 수 없다). 그 사이 손님이 저장했으면 그대로 둔다. 파일을 지운 뒤에 기록을 지우므로, 사이에 서버가 멈춰도 다음 정리가 잇는다.
      const marked=store.transaction(()=>{const row=store.get(KIND,id);if(!stale(row))return null;const next={...row,status:'removing'};store.put(KIND,id,next);return next;});
      if(!marked)continue;
      // 보내다 멈춘 초안의 파일은 프로젝트 쪽 폴더로 옮겨 가 있을 수 있다. 접수되지 않았으니 어느 프로젝트도 가리키지 않는다.
      for(const file of marked.files||[]){await unlink(inDraft(file.diskName)).catch(()=>{});await unlink(inMedia(file.diskName)).catch(()=>{});}
      store.remove(KIND,id);
    }
    // 파일을 지우거나 올리는 도중에 서버가 멈추면 파일만 남는다. 어느 초안도 가리키지 않고 하루 넘게 그대로인 파일을 지운다.
    const kept=new Set(store.all(KIND).flatMap(row=>(row.files||[]).map(file=>file.diskName)));
    for(const name of await readdir(directory()).catch(()=>[])){
      if(kept.has(name))continue;
      let file;try{file=inDraft(name);}catch{continue;}
      const info=await stat(file).catch(()=>null);
      if(info&&stamp-info.mtimeMs>86400000)await unlink(file).catch(()=>{});
    }
  }
  // 의뢰 기록 90일 시계(판 4 설계 11-7 — 11-18 유호님 「자율주행」 → (a), Fable 5.2 설계 검토 「고쳐서 진행」 반영): 동의 줄 「이 내용과 연락처를 … · 제작으로 이어지지 않으면
  // 90일 뒤 지워요」를 의뢰서를 낸 모든 프로젝트에(공개 의뢰서 · 방 안 의뢰서, 담당자 확인 전후). 마지막 움직임에서 90일 — 14일 전에 담당자 예고, 예고가 나간 의뢰만 지운다.
  // 유지보수 예약에서만 돈다(익명 요청이 방아쇠가 되면 안 된다). 움직임 하나라도 있으면 그때부터 다시 잰다. 보관은 따로 셈하지 않는다 — 보관한 의뢰도 지운다(예고 글이 「보관을 풀고」를 말한다).
  // 차례(11-6 「한 길」 그대로): ① 인물 쓸기(sweepRetention — 브랜드 인물의 기한 · 브랜드 없는 인물의 90일 시계) ② 지운 뒤 못 지운 파일 잇기 ③ 의뢰 기록 예고 ④ 의뢰 기록 지우기.
  // 브랜드 없는 인물(또는 열린 인물)이 살아 있는 의뢰는 지우지 않는다(지우는 바로 그 트랜잭션에서 본다) — 인물이 시계로 지워진 같은 회차에 정리된다.
  // startup(서버 시작 직후 회차): 예고만 내고 지우기 · 잇기는 다음 회차(6시간 뒤)부터 — 백업 복원 직후 잃은 구간의 움직임을 사람이 볼 틈을 둔다.
  // 결과: retired(지운 의뢰 수)와, 0이 아닐 때만 requests({noticed,held,failed,unclear,resumed}) · retention(인물 쓸기).
  async function finishRetire(projectId){
    const pending=store.get('clientProjects',projectId)?.retirePendingUnlink;if(!Array.isArray(pending)||!pending.length)return;
    // 다른 문서가 아직 가리키는 이름은 지우지 않는다(같은 이름이 다른 프로젝트 · 인물에 있으면 그대로) — 목록은 지운 뒤의 DB에서 읽는다.
    const used=new Set([...workspaceMediaNames(store.db),...personaMediaNameSet(store.db)]),left=[];
    for(const name of pending){
      // studio-media 이름 규칙(작업실 영상 클라우드와 같은 규칙 — 직원이 올린 소리 · 자막 파일 포함)이 아니면 그 폴더의 파일이 아니다.
      if(typeof name!=='string'||used.has(name)||!MEDIA_NAME.test(name))continue;
      const path=resolve(media(),name);if(dirname(path)!==media())continue;
      try{await unlink(path);}catch(error){if(error?.code!=='ENOENT')left.push(name);}
    }
    clientProjects.settleRetire(projectId,left);
    if(left.length)throw fail('지운 의뢰의 파일 일부를 지우지 못했어요.',500);
  }
  async function sweepRequestRecords({noticeOnly}){
    const result={retired:0,noticed:0,held:0,failed:0,unclear:0,resumed:0};
    if(!noticeOnly)for(const {id} of store.all('clientProjects').filter(row=>Array.isArray(row.retirePendingUnlink)&&row.retirePendingUnlink.length)){
      try{await finishRetire(id);result.resumed++;}catch{result.failed++;}
    }
    for(const row of store.all('clientProjects'))if(requestClock(store,row,clock())?.unclear)result.unclear++;
    for(const {id} of store.all('clientProjects').filter(row=>stoppedNoticeDue(requestClock(store,row,clock()),clock()))){
      try{
        store.transaction(()=>{
          const now=clock(),due=requestClock(store,store.get('clientProjects',id),now);
          if(!stoppedNoticeDue(due,now))return;
          clientProjects.noticeRequestRetention(id,{at:now,deleteAt:due.deleteAt});result.noticed++;
        });
      }catch{result.failed++;}
    }
    if(noticeOnly)return result;
    for(const {id} of store.all('clientProjects').filter(row=>stoppedDeleteDue(requestClock(store,row,clock()),clock()))){
      let retired=false;
      try{
        retired=store.transaction(()=>{
          const now=clock(),row=store.get('clientProjects',id),due=requestClock(store,row,now);
          if(!stoppedDeleteDue(due,now))return false;
          // 붙잡는 인물은 지우는 바로 그 순간에 본다(await 없이 트랜잭션 안 — 회차 도중의 귀속 취소 · 새 요청도 본다).
          if(personaHoldsProject(store,id)){result.held++;return false;}
          const request=row.studio?.request||{};
          // 결제가 확인됐다가 취소된 의뢰는 결제 기록만 남긴다(설계 검토 D7 — 법이 남기라는 것은 거래 기록이다). 이력이 없는 옛 결제는 그때의 payment에서 만든 이력을 적는다.
          const payment=due.keepPayment?{payment:request.payment,paymentLog:paymentLogOf(request)}:{};
          clientProjects.retireRequestWithin(id,{...emptyPulseStudio(),request:{schemaVersion:1,number:request.number||'',status:'retired',retiredAt:now,answers:{},files:[],asks:[],notes:[],rounds:[],...payment}});
          for(const line of store.all(KIND).filter(item=>item.projectId===id))store.remove(KIND,line.id);
          return true;
        });
      }catch{result.failed++;continue;}
      if(!retired)continue;
      result.retired++;
      try{await finishRetire(id);}catch{result.failed++;}
    }
    return result;
  }
  async function retireUnconfirmed({startup=false}={}){
    // 원 의뢰 쪽 움직임 칸이 없거나 어긋난 인물을 가장 먼저 채운다 — 인물 쓸기(시계의 지우기)가 인물 문서를 옮기기 전의 값으로. 시작 회차도 한다
    // (시스템 쓰기, 남기는 쪽 값 — Fable 5.2 설계 검토 3).
    let backfillFailed=0;try{backfillOriginActivity(store);}catch{backfillFailed=1;}
    const retention=workspaces?.sweepRetention?await workspaces.sweepRetention({noticeOnly:startup}):null;
    const {retired,...requests}=await sweepRequestRecords({noticeOnly:startup});requests.failed+=backfillFailed;
    // 공개 의뢰서 대기 줄(번호와 프로젝트 id만)은 접수 뒤 하루가 지나면 뗀다(시작 회차에서도). 지우기는 위 시계 하나가 하고, 이 줄을 읽는 일은 접수 직후의
    // 다시 보내기(24시간)와 하루 접수 상한(24시간)뿐이다(GPT 서버 검수 GA2). 이 판 전의 서버는 이 줄로 예고 없이 지웠다. 배포 도구는 새 판의 앱을 시작한 뒤에는
    // 옛 판으로 자동 복구하지 않으므로(deploy/ha/release-entry.mjs) 그 서버가 이 DB에서 다시 도는 길은 없다. 이 판 뒤로 그 정리 코드를 다시 올리지 않는다(결정 표 11-18).
    const stamp=now();
    for(const row of store.all(KIND))if(row.status==='submitted'&&!(stamp-Date.parse(row.submittedAt)<=86400000))store.remove(KIND,row.id);
    for(const key of Object.keys(requests))if(!requests[key])delete requests[key];
    return {retired,...(Object.keys(requests).length?{requests}:{}),...(retention&&(retention.deleted||retention.held||retention.failed||retention.noticed||retention.resumed||retention.unclear)?{retention}:{})};
  }
  // 접수 뒤 손님이 더 보내는 파일(되묻기 답 · 자료 더 보내기 · 담당자가 만든 프로젝트의 의뢰서). 받는 형식과 문턱은 초안과 같고, 자리는 처음부터 백업되는 폴더다.
  async function receiveProjectFile(req,{session,client=''}){
    const before=session();
    if(before.row.stage==='archived')throw fail('보관된 프로젝트예요.',409);
    if((before.row.studio?.request?.files||[]).length>=REQUEST_LIMITS.filesPerDraft*2)throw fail('파일이 많아요. 나머지는 드라이브 링크로 알려 주세요.',413);
    count('upload:'+digest(client),1,REQUEST_LIMITS.uploadsPerHourByClient,3600000);
    await assertDisk();
    const header=key=>{const value=req.headers[key];if(value==null)return '';try{return decodeURIComponent(value);}catch{throw fail('파일 이름을 확인해 주세요.');}};
    const fileName=text(header('x-file-name'),200),slot=one(header('x-request-slot'),REQUEST_SLOTS)||'etc',mimeType=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();
    if(!fileName)throw fail('파일 정보를 확인해 주세요.');
    const kind=requestFileKind(mimeType,fileName),limit=kind.inline?REQUEST_LIMITS.fileBytes:REQUEST_LIMITS.attachmentBytes,tooBig=()=>fail(kind.inline?'파일은 100MB까지 받을 수 있어요. 더 크면 드라이브 링크로 알려 주세요.':'이 형식은 30MB까지 받을 수 있어요. 더 크면 드라이브 링크로 알려 주세요.',413);
    const declared=Number(req.headers['content-length']);if(declared>limit)throw tooBig();
    if(declared){count('bytes:'+digest(client),declared,REQUEST_LIMITS.uploadBytesPerDayByClient,86400000);count('bytes:all',declared,REQUEST_LIMITS.uploadBytesPerDay,86400000);}
    const id=randomUUID(),temporary=inMedia(id+'.upload');
    await mkdir(media(),{recursive:true,mode:0o700});
    const handle=await open(temporary,'wx',0o600),sha=createHash('sha256');let size=0,head=Buffer.alloc(0);
    try{
      for await(const chunk of req.iterator({destroyOnReturn:false})){
        size+=chunk.length;if(size>limit){req.resume();throw tooBig();}
        if(head.length<4096)head=Buffer.concat([head,chunk.subarray(0,4096-head.length)]);
        sha.update(chunk);let offset=0;while(offset<chunk.length){const {bytesWritten}=await handle.write(chunk,offset,chunk.length-offset);offset+=bytesWritten;}
      }
      await handle.close();
      if(!size||!validRequestFile(kind,mimeType,head))throw fail('파일 내용이 형식과 달라요. 다른 파일을 골라 주세요.',415);
      if(!declared){count('bytes:'+digest(client),size,REQUEST_LIMITS.uploadBytesPerDayByClient,86400000);count('bytes:all',size,REQUEST_LIMITS.uploadBytesPerDay,86400000);}
      const diskName=`${id}.${kind.extension}`;
      await rename(temporary,inMedia(diskName));
      return {id,slot,diskName,fileName,mimeType:kind.inline?mimeType:'application/octet-stream',byteSize:size,sha256:sha.digest('hex'),inline:kind.inline,at:clock()};
    }catch(error){await handle.close().catch(()=>{});await unlink(temporary).catch(()=>{});throw error;}
  }
  // 고객 방에서 더 보내는 인물 사진(판 3). 같은 문턱 · 디스크 검사를 지나 처음부터 백업되는 폴더에 쓰고, 인물 출처 문서는 부른 쪽(pulse-personas addSource)이 남긴다.
  async function receivePersonaFile(req,{session,client=''}){
    const before=session();
    if(before.row.stage==='archived')throw fail('보관된 프로젝트예요.',409);
    count('upload:'+digest(client),1,REQUEST_LIMITS.uploadsPerHourByClient,3600000);
    await assertDisk();
    const header=key=>{const value=req.headers[key];if(value==null)return '';try{return decodeURIComponent(value);}catch{throw fail('파일 이름을 확인해 주세요.');}};
    const fileName=text(header('x-file-name'),200),purpose=one(header('x-persona-purpose'),['identity','mood']),mimeType=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();
    if(!fileName||!purpose)throw fail('파일 정보를 확인해 주세요.');
    const kind=personaFileKind(mimeType,fileName),limit=kind.inline?REQUEST_LIMITS.fileBytes:REQUEST_LIMITS.attachmentBytes,tooBig=()=>fail(kind.inline?'파일은 100MB까지 받을 수 있어요. 더 크면 드라이브 링크로 알려 주세요.':'이 형식은 30MB까지 받을 수 있어요. 더 크면 드라이브 링크로 알려 주세요.',413);
    const declared=Number(req.headers['content-length']);if(declared>limit)throw tooBig();
    if(declared){count('bytes:'+digest(client),declared,REQUEST_LIMITS.uploadBytesPerDayByClient,86400000);count('bytes:all',declared,REQUEST_LIMITS.uploadBytesPerDay,86400000);}
    const id=randomUUID(),temporary=inMedia(id+'.upload');
    await mkdir(media(),{recursive:true,mode:0o700});
    const handle=await open(temporary,'wx',0o600),sha=createHash('sha256');let size=0,head=Buffer.alloc(0);
    try{
      for await(const chunk of req.iterator({destroyOnReturn:false})){
        size+=chunk.length;if(size>limit){req.resume();throw tooBig();}
        if(head.length<4096)head=Buffer.concat([head,chunk.subarray(0,4096-head.length)]);
        sha.update(chunk);let offset=0;while(offset<chunk.length){const {bytesWritten}=await handle.write(chunk,offset,chunk.length-offset);offset+=bytesWritten;}
      }
      await handle.close();
      if(!size||!validRequestFile(kind,mimeType,head))throw fail('파일 내용이 형식과 달라요. 다른 파일을 골라 주세요.',415);
      if(!declared){count('bytes:'+digest(client),size,REQUEST_LIMITS.uploadBytesPerDayByClient,86400000);count('bytes:all',size,REQUEST_LIMITS.uploadBytesPerDay,86400000);}
      const diskName=`${id}.${kind.extension}`;
      await rename(temporary,inMedia(diskName));
      return {id,purpose,diskName,fileName,mimeType:kind.inline?mimeType:'application/octet-stream',byteSize:size,sha256:sha.digest('hex'),inline:kind.inline,at:clock()};
    }catch(error){await handle.close().catch(()=>{});await unlink(temporary).catch(()=>{});throw error;}
  }
  // 문의 사진(운영 조각 8-B · 설계 S1 「④ 문의에 사진 붙이기」): 손님이 담당자에게 묻는 글에 붙이는 JPG · PNG 한 장. 의뢰 자료(request.files)와 섞지 않고
  // 부른 쪽(pulse-studio addMessagePhoto)이 메시지 전용 자산(purpose message)으로 둔다. 문턱 · 디스크 검사 · 서명 확인은 자료 더 보내기와 같고, 크기는 15MB까지.
  async function receiveMessagePhoto(req,{session,client=''}){
    const before=session();
    if(before.row.stage==='archived')throw fail('보관된 프로젝트예요.',409);
    count('upload:'+digest(client),1,REQUEST_LIMITS.uploadsPerHourByClient,3600000);
    await assertDisk();
    const header=key=>{const value=req.headers[key];if(value==null)return '';try{return decodeURIComponent(value);}catch{throw fail('파일 이름을 확인해 주세요.');}};
    const fileName=text(header('x-file-name'),200),mimeType=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();
    if(!fileName)throw fail('파일 정보를 확인해 주세요.');
    const photo=()=>fail('문의에는 사진(JPG · PNG)만 붙일 수 있어요.',415);
    if(!['image/png','image/jpeg'].includes(mimeType))throw photo();
    let kind;try{kind=requestFileKind(mimeType,fileName);}catch{throw photo();}
    if(!kind.inline)throw photo();
    const limit=REQUEST_LIMITS.messagePhotoBytes,tooBig=()=>fail('사진은 한 장에 15MB까지 붙일 수 있어요.',413);
    const declared=Number(req.headers['content-length']);if(declared>limit)throw tooBig();
    if(declared){count('bytes:'+digest(client),declared,REQUEST_LIMITS.uploadBytesPerDayByClient,86400000);count('bytes:all',declared,REQUEST_LIMITS.uploadBytesPerDay,86400000);}
    const id=randomUUID(),temporary=inMedia(id+'.upload');
    await mkdir(media(),{recursive:true,mode:0o700});
    const handle=await open(temporary,'wx',0o600),sha=createHash('sha256');let size=0,head=Buffer.alloc(0);
    try{
      for await(const chunk of req.iterator({destroyOnReturn:false})){
        size+=chunk.length;if(size>limit){req.resume();throw tooBig();}
        if(head.length<4096)head=Buffer.concat([head,chunk.subarray(0,4096-head.length)]);
        sha.update(chunk);let offset=0;while(offset<chunk.length){const {bytesWritten}=await handle.write(chunk,offset,chunk.length-offset);offset+=bytesWritten;}
      }
      await handle.close();
      if(!size||!validRequestFile(kind,mimeType,head))throw fail('파일 내용이 형식과 달라요. 다른 파일을 골라 주세요.',415);
      if(!declared){count('bytes:'+digest(client),size,REQUEST_LIMITS.uploadBytesPerDayByClient,86400000);count('bytes:all',size,REQUEST_LIMITS.uploadBytesPerDay,86400000);}
      const diskName=`${id}.${kind.extension}`;
      await rename(temporary,inMedia(diskName));
      return {id,diskName,fileName,mimeType,byteSize:size,sha256:sha.digest('hex'),at:clock()};
    }catch(error){await handle.close().catch(()=>{});await unlink(temporary).catch(()=>{});throw error;}
  }
  const discardProjectFile=async file=>{await unlink(inMedia(file.diskName)).catch(()=>{});};
  // canRead: 이 서버에 읽기 모듈이 붙어 있다(손님 상태 features.requestRead — 방 안 의뢰서가 읽기 장을 연다).
  return {start,read,save,readPage,readProjectPage,canRead:()=>!!reader,receive,removeFile,draftFilePath,submit,pruneDrafts,retireUnconfirmed,receiveProjectFile,receivePersonaFile,receiveMessagePhoto,discardProjectFile,limits:REQUEST_LIMITS};
}
export async function streamDraftFile(res,{paths,file},req){
  let path,info;
  for(path of paths){
    // studio-media 쪽은 열기 전에 받아 놓는다 — 로컬에 있어도 부르면 쓴 시각이 적혀 비우기가 읽는 중인 파일을 건드리지 않는다.
    // 받은 바이트가 다르거나(502) 자리가 모자라면(503) 그대로 알린다(작업실 영상 클라우드 설계 3판 6절, 카본 끝 판 A1).
    if(basename(dirname(path))==='studio-media')await ensureLocalMedia(dirname(dirname(path)),basename(path));
    info=await stat(path).catch(()=>null);if(info)break;}
  if(!info)throw fail('파일을 찾지 못했어요.',404);
  res.writeHead(200,{'Content-Type':file.mimeType,'Content-Length':info.size,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"});
  if(req.method==='HEAD')return res.end();
  await pipeline(createReadStream(path),res);
}

// ── 프로젝트 안의 의뢰서 액션(pulse-studio의 mutate 확장 — 다른 액션과 같은 트랜잭션 · 판 검사를 탄다) ──
const FIELDS={
  request_note:['note'],request_ask:['items'],request_confirm:[],propose_model:['modelId','note','translation'],send_draft:['oneLine','note','translation','kind'],draft_submit:['oneLine','note','translation','kind','notify'],draft_release:['pendingId'],draft_return:['pendingId','note'],
  request_answer:['askId','text','fileId'],answer_model:['accept','modelId','note','outfit','hair'],request_save:['answers'],request_submit:['answers'],submit_draft_review:['round','items'],approve_draft:['round','terms'],
  propose_direction:['lead','options','modelId','price','dueDate','revisions','translation'],request_contact:['email','mailOff','marketingConsent'],settle_direction:['optionId','note','modelId'],answer_direction:['optionId','modelId','note','neither','outfit','hair'],
  payment_request:['amount','overSeat','guide','translation'],payment_confirm:['ref','dueDate','amount','channel','net','paidOn','prepaid','kmongOrderNo','package'],request_audit:['auditCard','ifUnset','manual','expectedCoreHash'],payment_cancel:['note'],due_change:['dueDate','reason','note'],
  // 작업 소식(운영 조각 4 · 설계 S1): 직원만 — 초안 쓰기 · 공개 · 거두기. 동작은 pulse-progress.mjs.
  ...PROGRESS_FIELDS,
  // 제작 세부 단계(12-18 제작 과정 공유 설계 5절): 직원만 — 다음 칸으로 넘기기와 되돌리기가 같은 동작이다.
  make_step:['step','from','since'],
  // 입금 알림(12-24): 손님만 — 결제 안내대로 보냈다는 말이다. 결제 확인이 아니다(pulse-pay-notices.mjs).
  payment_notice:[],
  // 소식 받을 메일(12-25): 손님만 — 휴대폰 번호만 적고 보낸 손님이 나중에 메일을 적거나, 잘못 적은 주소를 스스로 고친다. 의뢰서 확인이 끝난 뒤에도 된다.
  request_mail:['email'],
};
// 대표가 돌려보낸 까닭(최근 스무 줄). 손님 보기에는 싣지 않는다.
const DRAFT_RETURN_LIMIT=20;
export const draftReturnsOf=studio=>(Array.isArray(studio?.draftReturns)?studio.draftReturns:[]).filter(item=>object(item)&&typeof item.note==='string'&&item.note&&!Number.isNaN(Date.parse(item.at||'')));
// 어느 광고나 글을 보고 왔는지(12-25): 우리 주소의 from 값 하나. 손님이 적는 글이 아니라 짧은 영문 이름만 받고, 꼴이 다르면 버린다.
export const cameFromOf=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9_-]{1,59}$/i.test(value)?value.toLowerCase():'';
export const requestActions=action=>Object.hasOwn(FIELDS,action)?FIELDS[action]:undefined;
const STAFF_ONLY=['request_audit','request_note','request_ask','request_confirm','propose_model','send_draft','draft_submit','draft_release','draft_return','propose_direction','settle_direction','request_contact','payment_request','payment_confirm','payment_cancel','due_change','progress_save','progress_post','progress_withdraw','make_step'],CUSTOMER_ONLY=['request_answer','answer_model','request_save','request_submit','submit_draft_review','approve_draft','answer_direction','payment_notice','request_mail'];
// 카탈로그 모델로 정할 때는 붙어 있던 전용 인물 참조를 뗀다(「카탈로그로 바꿀 때만 교체」 — 기획 12-2 「선택 값」).
// 옷 · 머리(2026-11-10): 값은 모델마다 다르다(머리 2는 그 모델의 헤어 2). 모델이 바뀌면 옛 모델의 값을 비우고, 손님이 이번에 보낸 값(look)만 쓴다.
// 방향 고르기 · 직원 정리 · 글 콘티의 「다른 모델로 바꾸기」가 모두 이 한 자리를 지난다(설계 검토 1).
const LOOK_KEYS=['outfit','hair'];
const catalogCasting=(selection,modelId,look={})=>{
  const {personaRef,...rest}=selection||{},out={...rest,modelId};
  if(rest.modelId!==modelId)for(const key of LOOK_KEYS)out[key]='';
  for(const key of LOOK_KEYS)if(look[key]!==undefined)out[key]=look[key];
  return out;
};
// 의뢰서 답(의뢰 기록)도 같은 규칙: 첫 모델이 바뀌면 옷 · 머리를 비우고, 보낸 값만 쓴다.
function answersWithModel(answers,modelId,look={}){
  const out={...answers,models:[modelId],modelChoice:''};
  if(answers?.models?.[0]!==modelId)for(const key of LOOK_KEYS)out[key]='';
  for(const key of LOOK_KEYS)if(look[key]!==undefined)out[key]=look[key];
  return out;
}
// 손님이 방향을 고를 때 보낸 옷 · 머리(answer_direction): 칸이 없으면(옛 화면) 건드리지 않고, ''는 맡김(비움), 값은 그 모델의 옷 · 머리만.
// 하나라도 틀리면 400 — 화면이 고른 값을 서버가 조용히 바꾸지 않는다.
function lookOf(input){
  const look={};
  for(const [key,list]of [['outfit',OUTFITS],['hair',HAIRS]]){
    if(!Object.hasOwn(input,key))continue;
    const value=input[key];if(typeof value!=='string'||value&&!list.includes(value))throw fail('고르신 옷과 머리를 확인해 주세요.');
    look[key]=value;
  }
  return look;
}
// 전용 인물로 가는 프로젝트는 방향 제안 · 제작 시작 때 그 인물 판을 다시 본다(personas: pulse-personas.mjs createPersonaGuard).
// 제작 시작(start)은 더 엄격하다: 새 전용 인물(custom) · 이미 있는 인물(persona)을 고르고 아직 인물이 붙지 않았으면(손님 사용 승인 전) 시작하지 않는다.
// 방향 · 글 콘티는 인물을 만드는 동안에도 먼저 맞출 수 있다(GPT 검수 GA1, 2026-11-09).
function assertCasting(casting,personas,row,{start=false}={}){
  if(casting.kind==='persona'&&casting.personaRef){
    if(typeof personas!=='function')throw fail('전용 인물 판이 바뀌었어요. 최신 내용을 불러와 주세요.',409);
    personas(casting.personaRef,row);
    return;
  }
  if(start&&['custom','persona'].includes(casting.kind))throw fail('전용 인물이 아직 준비되지 않았어요. 준비되면 담당자가 알려 드려요.',409);
}
// 결제(판 4, 결정 11-10 D2): 결제는 크몽에서 받고 담당자가 앱에 적는다 — 요청함(requested) → 확인함(confirmed) · 취소(cancelled).
// 장면 이미지 판 보내기 · 제작 시작 승인 · 의뢰 흐름 시안 올리기는 확인함만 통과한다. 사진 상품은 첫 장을 승인하기 전의 판은 결제 없이 오간다(첫 장이 방향 확인 몫).
const PACKAGE_DAYS={s15:10,s30:14,s60:21,photo:3};
// 크몽 주문 번호: 빈칸 · 「#」 · 「주문번호」 같은 머리를 걷어 내고 숫자 · 영문 · 하이픈 4~40자만 받는다(손님 보기에 내리는 값이라 다른 글자는 남기지 않는다).
function kmongOrder(value){
  if(value===undefined||value===null||value==='')return '';
  // 머리말(주문번호 · 주문 · order no · no)은 뒤에 구분자(. : # 빈칸)가 있을 때만 걷는다 — 「NO-1234」의 NO를 뜯어 「-1234」로 만들지 않게(GC6).
  const cleaned=String(value).replace(/^\s*(?:크몽\s*)?(?:(?:주문\s*번호|주문|order\s*no|no)(?:\s*[.:#]+\s*|\s+))?/i,'').replace(/[\s#]+/g,'');
  // 하이픈으로 시작하거나 끝나는 값은 받지 않는다.
  if(!/^[0-9A-Za-z][0-9A-Za-z-]{2,38}[0-9A-Za-z]$/.test(cleaned))throw fail('크몽 주문 번호는 숫자 · 영문 · 하이픈 4~40자로 적어 주세요.');
  return cleaned;
}
// 메모(ref)에서 크몽 주문 번호로 볼 낱말(GA1 · GA21 v4-r2): 앞뒤 기호를 벗겨 소문자로 맞추고, 날짜 꼴(2026-12-07 · 20261207)은 주문 번호로 보지 않는다.
const KMONG_DATE_TOKEN=/^20\d{2}[-.]?(?:0[1-9]|1[0-2])[-.]?(?:0[1-9]|[12]\d|3[01])$/;
export function kmongRefTokens(ref){
  return String(ref||'').split(/[\s,:/()]+/).map(token=>token.replace(/^[#([{"']+|[\])}"'.,:;]+$/g,'').toLowerCase()).filter(token=>/^[0-9a-z-]{4,40}$/.test(token)&&/\d{4,}/.test(token)&&!KMONG_DATE_TOKEN.test(token));
}
// 받으실 날 고치기(운영 조각 6-A · 설계 S2): 결제를 확인한 뒤에는 받으실 날을 고칠 길이 없었는데, 메일은 「확인을 기다리는 날만큼 늦어져요」라고 말한다.
// 담당자가 날과 까닭(정해 둔 넷 — 손님에게는 손님 언어의 문장으로 보인다)을 골라 고치고, 메모(note)는 직원만 본다.
// 이력은 결제 이력에 due_changed 줄로 쌓인다(앞 날 from · 새 날 dueDate · 까닭 reason). 손님 일지 · 앱 알림 · 메일(due_changed 순간)이 이 줄에서 나온다.
export const DUE_REASONS=Object.freeze(['waiting','scope','agreed','ours']);
const DUE_CHANGE_LIMIT=20,DAY=/^\d{4}-\d{2}-\d{2}$/;
// 달력에 있는 날만 손님 보기에 내린다(꼴이 맞아도 「2026-13-40」은 뺀다 — 깨진 이력 문서).
const realDay=day=>typeof day==='string'&&DAY.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'))&&new Date(Date.parse(day+'T00:00:00Z')).toISOString().slice(0,10)===day;
export const requestPaid=request=>request?.payment?.status==='confirmed';
/* 크몽 선결제의 받으실 날(GB4): 결제한 날(paidOn)과 필수 자료 확인일(KST) 중 늦은 날 + 패키지 일수. */ const prepaidDue=(paidOn,confirmedAt,days)=>{const confirmed=new Date(Date.parse(confirmedAt)+9*3600000).toISOString().slice(0,10),from=realDay(paidOn)&&paidOn>confirmed?paidOn:confirmed,base=new Date(Date.parse(from+'T00:00:00Z'));return new Date(Date.UTC(base.getUTCFullYear(),base.getUTCMonth(),base.getUTCDate()+days)).toISOString().slice(0,10);}; // 결제 이력(2026-11-11 운영판 설계 S4): payment는 지금 상태 하나라, 취소한 뒤 다시 요청하면 앞 기록(취소 까닭 · 때)이 지워진다.
// 요청 · 확인 · 취소를 덮지 않고 paymentLog에 쌓는다 — 쓰는 자리는 logPayment 하나다(추가만, 고치거나 지우지 않는다).
// 이력 없이 결제가 적힌 옛 건은 그때의 payment에서 한 번 만들어 잇는다(seeded). 직원만 본다 — requestView가 손님 보기에서 뺀다.
const PAYMENT_LOG_LIMIT=100;
const paymentAmount=value=>Number.isSafeInteger(value)&&value>=10000&&value<=100000000;
// 결제 안내 고침(12-03 결제 카드 설계 검토 ③-6): 열린 결제 요청의 금액 · 안내를 고쳐 다시 보내는 것은 한 요청에 스무 번까지 — 고침만으로 결제 이력(100줄)이 차지 않게.
const PAYMENT_REVISE_LIMIT=20;
// 입금한 날(KST 날짜, 12-03 서버 검수 GA4): 비우면 오늘. 오늘 뒤 · 결제 안내를 남긴 날 앞 · 60일 넘게 지난 날은 받지 않는다.
function paidDay(value,now,requestedAt){
  const today=new Date(Date.parse(now)+9*3600000).toISOString().slice(0,10);
  if(value===undefined||value===null||value==='')return today;
  if(!realDay(value))throw fail('입금한 날을 확인해 주세요.');
  const from=requestedAt&&Number.isFinite(Date.parse(requestedAt))?new Date(Date.parse(requestedAt)+9*3600000).toISOString().slice(0,10):'';
  const back=(Date.parse(today+'T00:00:00Z')-Date.parse(value+'T00:00:00Z'))/86400000;
  if(back<0||back>60||from&&value<from)throw fail('입금한 날은 결제 안내를 남긴 날부터 오늘 사이로 적어 주세요.');
  return value;
}
// 결제 차례(12-03 결제 확인 설계 검토): 마지막 결제 확인 뒤에 보낸 결제 요청 줄들이다. 고쳐 보냄, 거두고 다시 보냄, 거둔 뒤의 확인이 모두 이 차례 안이다.
// 결제 확인의 기본값(입금한 날 하한, 금액, 결제 안내, 받은 곳)은 모두 여기서만 읽는다. 앞 판들은 이것들을 서로 다른 때의 값으로 읽어 어긋났다
// (셋째 서버 검수 GB2, 넷째 GA2 · GA3, 설계 검토 ③-1).
// - since: 차례의 첫 요청 때(입금한 날 하한). 요청을 거두고 다시 보낸 사이 앞 안내대로 입금한 손님의 실제 입금일을 받게. 첫 요청의 때를 읽을 수 없으면 하한을 두지 않는다.
// - amounts: 차례에 요청한 금액들. 둘 이상이면 손님이 어느 안내대로 입금했는지 서버가 정할 수 없다.
// - guides: 차례에 보낸 결제 안내를 (안내, 금액)마다 처음 보낸 때와 함께 순서대로. 요청 줄이 그때 보낸 안내를 적는다(payment_request).
//   이 판 앞의 요청 줄과 이력 없는 옛 건은 안내를 적지 않아, 마지막 요청 줄이 지금 결제 칸(열린 요청, 또는 확인한 적 없이 거둔 요청)과 같은 요청이면
//   (금액이 같고, 줄에 안내가 없거나 같은 안내) 그 칸의 안내를 그 줄의 것으로 본다(다섯째 서버 검수 GA3 — 거둔 뒤의 확인이 옛 결제 칸에 남은 안내를 잃고
//   받은 곳을 크몽으로 적지 않게). 같은 요청이 아니면 결제 칸을 차례의 마지막 요청으로 더한다(다섯째 서버 검수 GA2 — 이력에 없거나 줄을 읽지 못한
//   지금 요청의 금액도 차례에 든다). 줄의 때와 금액은 결제 칸으로 채우지 않는다(여섯째 서버 검수 GA1 — 결제 칸의 안내 보낸 때는 마지막 안내의 때라
//   첫 요청의 때가 아니고, 금액을 모르는 줄이 지금 금액을 가져가면 금액이 하나로 보인다).
// 때를 읽을 수 없는 요청 줄도 차례의 요청이다. 이력에서 요청 줄이 빠진 흔적이 있으면 그 자리에 때를 모르는 요청을 넣는다(일곱째 서버 검수 앞 점검):
// 한 요청의 첫 줄이 고쳐 보낸 줄(revised)이면 그 앞의 첫 요청 줄이, 확인 전 요청을 거둔 줄(was가 requested) 앞에 그 요청의 줄이 하나도 없으면 거둔 요청의 줄이 빠졌다(금액은 거둔 줄의 것).
// 첫 요청의 때를 모르면 하한을 두지 않는다. 거둔 결제 칸은 차례에 요청(빠진 흔적 포함)이 있을 때만 이 차례의 것으로 본다.
// 안내의 때는 그 안내를 보낸 요청 줄의 때다. 손으로 고친 저장본처럼 마지막 줄의 때를 읽을 수 없고 그 줄이 지금 결제 칸과 같은 요청이면, 결제 칸의 안내 보낸 때(guideAt)를
// 그 줄의 안내 때로 따로 둔다(일곱째 서버 검수 GA1 — 확인한 결제와 확인 줄에 안내 보낸 때가 남게). 하한(since)은 줄의 때로만 센다(여섯째 GA1 그대로).
// 같은 (안내, 금액)을 다시 보낸 줄은 처음 줄의 때를 쓰고, 처음 줄의 때를 모르면 뒤 줄의 때로 채운다.
// unsure: 차례의 금액이 둘 이상이거나, 요청이 둘 이상인데 금액을 모르는 요청이 끼었다. 손님이 어느 안내대로 입금했는지 서버가 정할 수 없다.
// 환불(확인한 결제의 취소) 뒤 새 요청 없이 바로 하는 확인은 차례에 요청이 없어 안내 없이 받은 곳이 크몽이다(넷째 서버 검수 GA3).
function payCycle(request){
  const sent=[],readable=at=>typeof at==='string'&&Number.isFinite(Date.parse(at)),lost=amount=>({at:'',amount:paymentAmount(amount)?amount:null,guide:''});
  let lines=0;
  for(const entry of paymentLogOf(request)){
    if(entry?.kind==='confirmed'){sent.length=0;lines=0;continue;}
    if(entry?.kind==='cancelled'){if(entry.was==='requested'&&!lines)sent.push(lost(entry.amount));lines=0;continue;}
    if(entry?.kind!=='requested')continue;
    if(!lines&&entry.revised===true)sent.push(lost());
    sent.push({at:readable(entry.at)?entry.at:'',amount:paymentAmount(entry.amount)?entry.amount:null,guide:typeof entry.guide==='string'?entry.guide.trim():''});
    lines++;
  }
  const payment=request?.payment,open=payment?.status==='requested'?payment:null;
  const current=open||(payment?.status==='cancelled'&&!payment.confirmedAt&&sent.length?payment:null);
  if(current){
    const guide=typeof current.guide==='string'?current.guide.trim():'',amount=paymentAmount(current.amount)?current.amount:null,last=sent.at(-1);
    if(last&&last.amount===amount&&(!last.guide||last.guide===guide)){last.guide=guide;if(!last.at&&readable(current.guideAt))last.guideAt=current.guideAt;}
    else{const at=sent.length?current.guideAt:current.requestedAt;sent.push({at:readable(at)?at:'',amount,guide});}
  }
  const guides=[];
  for(const item of sent){
    if(!item.guide)continue;
    const at=item.at||item.guideAt||'',same=guides.find(g=>g.guide===item.guide&&g.amount===item.amount);
    if(!same)guides.push({at,amount:item.amount,guide:item.guide});else if(!same.at)same.at=at;
  }
  const amounts=new Set(sent.map(item=>item.amount).filter(Boolean));
  return {open,since:sent[0]?.at||null,amounts,unsure:amounts.size>1||amounts.size===1&&sent.some(item=>item.amount===null),guides,distinct:[...new Set(guides.map(g=>g.guide))]};
}
function seedPaymentLog(payment){
  if(!payment||typeof payment!=='object')return [];
  const log=[],amount=paymentAmount(payment.amount)?{amount:payment.amount}:{};
  if(payment.requestedAt)log.push({kind:'requested',at:payment.requestedAt,by:payment.requestedBy||'',...amount,seeded:true});
  if(payment.confirmedAt)log.push({kind:'confirmed',at:payment.confirmedAt,by:payment.confirmedBy||'',...amount,...(payment.ref?{ref:payment.ref}:{}),...(payment.dueDate?{dueDate:payment.dueDate}:{}),seeded:true});
  if(payment.cancelledAt)log.push({kind:'cancelled',at:payment.cancelledAt,by:payment.cancelledBy||'',was:payment.confirmedAt?'confirmed':'requested',...amount,...(payment.note?{note:payment.note}:{}),seeded:true});
  return log;
}
// 크몽 결제 판정은 잎 모듈 pulse-room-facts.mjs 단일 함수를 그대로 재내보낸다(Fable 설계 검토 12-07).
export {kmongPaidRequest};
export const paymentLogOf=request=>Array.isArray(request?.paymentLog)?request.paymentLog:seedPaymentLog(request?.payment);
// 손님 일지에 오르는 결제 줄의 종류(requestView paymentTrail). 환불처럼 뒤에 더할 종류는 화면이 그 문장을 가진 뒤에 여기 넣는다.
// due_changed(받으실 날 고침 · 운영 조각 6-A): 옛 화면은 모르는 종류를 거르므로 먼저 실어도 깨지지 않는다.
const PAYMENT_TRAIL_KINDS=['requested','confirmed','cancelled','due_changed'];
// opens: 새 결제를 여는 줄(요청, 또는 요청 없이 바로 하는 확인)만 상한에 걸린다. 이미 열린 결제를 닫는 줄(요청한 결제의 확인 · 취소 · 환불)은
// 가득 차도 적는다 — 막으면 환불한 결제가 「확인함」으로 남아 제작 문턱이 열린 채가 된다(GPT 검수 GA1). 그래서 길이는 상한을 둘까지 넘을 수 있다.
// 열린 요청의 결제 안내를 고쳐 다시 보내는 줄도 요청 줄이라 상한에 걸린다(셋째 서버 검수 GB4 — 고침만으로 상한을 넘겨 뒤의 새 요청이 막히지 않게).
function logPayment(request,entry,{opens=false}={}){
  const log=paymentLogOf(request);
  if(opens&&log.length>=PAYMENT_LOG_LIMIT)throw fail('결제 기록이 가득 찼어요. 새 결제는 관리자에게 알려 주세요.',409);
  return [...log,entry];
}
const photoPackage=request=>request?.answers?.package==='photo';
// 제작을 시작하는 한 자리(12-24): 장면 이미지 승인과, 사진 상품이 먼저 승인한 첫 장으로 시작하는 결제 확인이 모두 여기를 지난다.
// 승인한 판과 때를 적고 세부 단계를 첫 칸부터 새로 시작하며 앞 회차의 컷 진행을 비운다. 직원 길(files)이면 정리한 클립을 돌려준다(커밋 뒤에 지운다).
function startMake(studio,row,request,{round,now,files=false}){
  studio.request=restartMake({...request,approvedRound:round,approvedAt:now},now);
  if(['received','planning'].includes(row.stage)){row.stage='producing';row.closeoutWorkRevision=(row.closeoutWorkRevision||0)+1;}
  return clearMakeCuts(row,studio,{now,files});
}
const photoSheetApproved=request=>photoPackage(request)&&(request.rounds||[]).some(round=>round.kind==='images'&&round.approvedAt);
// locale: 이 프로젝트의 소통 언어(pulse-locale.mjs). 한국어가 아니면 손님에게 보일 직원 글은 번역을 함께 받아야 보낸다(pulse-translations.mjs).
// seat(운영 조각 6-B): 그 프로젝트의 지금 자리(pulse-capacity.mjs seatFor — 자리가 모자라면 {state:'queue', noticeDate}, 있으면 null). 방향 제안이 보내는 순간에 굳힌다.
export function applyRequestAction({studio,row,input,staff,stamp,personas,locale='ko',seat=null,hasKmongOrderNo=null,reviewer=false}){
  const action=input.action,now=stamp.at;
  if(STAFF_ONLY.includes(action)&&!staff)throw fail('담당자 화면에서만 할 수 있어요.',403);
  if(CUSTOMER_ONLY.includes(action)&&staff)throw fail('고객 화면에서만 할 수 있어요.',403);
  const request=studio.request||{schemaVersion:1,number:'',status:'writing',answers:emptyRequestAnswers(),files:[],asks:[],notes:[],rounds:[]};
  if(action==='request_save'||action==='request_submit'){
    if(request.status==='confirmed'||request.confirmedAt)throw fail('확인이 끝난 의뢰서예요. 바꿀 내용은 담당자에게 알려 주세요.',409);
    // 지금 카탈로그 밖의 과거 모델 ID(지운 모델)가 이미 의뢰서에 남아 있고 화면이 그대로 돌려보내면, 그 ID만 빼고 나머지 칸을 받는다. 처음 보내는 카탈로그 밖 ID는 그대로 400.
    // droppedModels(내부 칸 — requestView로 내리지 않는다): 앞 저장에서 이미 뺀 이 의뢰의 과거 ID. 같은 구 화면이 2차 · 3차 자동 저장 · 제출에서 다시 보내도 400이 나지 않게 기억한다(GC4).
    const {incoming:sent,stale}=withoutStaleInput(request,input.answers);
    /* 12-18 구현 검수 CB2: 쓰는 중에 결제가 확인된 의뢰서는 화면이 실어 온 앞 구성 대신 결제한 구성으로 받는다. 정규화는 구성에 따라 칸을 거르지 않는다 — 사진 주문에서 목소리 · 소리 · 끝 화면을 빼는 것은 화면(answersForServer)이고, 화면은 저장 뒤 결제 구성으로 다시 맞춘다(12-19 검수 GB2). */ const paidPkg=requestPaid(request)&&request.status==='writing'?request.answers?.package||'':'',moved=paidPkg&&paidPkg!=='ask'&&object(sent)&&sent.package!==paidPkg; /* 구현 검수 B1: 보내기는 손님이 확인한 구성 그대로만 받는다 — 결제 구성과 다르면 바꿔치지 않고 돌려보내 화면이 결제 구성으로 맞춘 확인 화면을 다시 보이게 한다. 자동 저장만 맞춰 받는다. */ if(moved&&action==='request_submit')throw fail('결제하신 구성으로 맞췄어요. 확인한 뒤 다시 보내 주세요.',409); const incoming=moved?{...sent,package:paidPkg}:sent;
    const strict=action==='request_submit',answers=normalizeRequestAnswers(incoming,{strict}),{consent,rights,...kept}=answers;
    if(strict&&!(consent&&rights))throw fail('동의 칸을 확인해 주세요.');
    /* GD5(v3): 결제를 확인한 의뢰는 확인 전이라도 패키지를 바꾸지 않는다 — 결제한 구성과 만드는 구성이 갈리지 않게. */ const lockedPkg=request.answers?.package||''; /* GE6(v4): 미정('' · ask)으로 결제가 확인된 의뢰는 고객이 실제 구성을 채울 수 있고, 한 번 정해지면 잠근다. */ if(requestPaid(request)&&lockedPkg&&lockedPkg!=='ask'&&(kept.package??'')!==lockedPkg){/* 12-18 크몽 직통 입구(설계 검토 CA6): 쓰는 중에 담당자가 크몽 선결제를 적으면 손님 화면이 앞 구성을 실어 올 수 있다 — 쓰는 중이면 결제한 구성으로 맞춰 받고, 보낸 뒤에는 지금처럼 막는다. */ if(request.status==='writing')kept.package=lockedPkg;else throw fail('이미 결제가 확인된 의뢰는 패키지를 바꿀 수 없어요.',409);}
    /* GE2(v4 · 설계검토): 저장 중 이메일이 바뀌면 앞 주소에 받은 후속 안내 동의를 끄고, 동의한 주소(marketingConsentEmail)와 다른 주소로는 자동 저장만으로 동의가 다시 켜지지 않게 한다. */ const consentEmail=String(request.marketingConsentEmail??(request.answers?.marketingConsent===true?request.answers?.email:'')??'').trim().toLowerCase(),nextEmail=String(kept.email||'').trim().toLowerCase(); if(!strict&&kept.marketingConsent===true&&(!consentEmail||consentEmail!==nextEmail))kept.marketingConsent=false;
    // 판 4(설계 4-5 · 5판 D8): 방 안 의뢰서는 내 모델 다시 쓰기를 시작하지 않는다(스위치와 상관없이) — 다시 쓰기 의뢰로 생긴 프로젝트가 이미 고른 persona만 그대로 두고 카탈로그 모델 · 헤어를 비운다.
    if(kept.modelChoice==='persona'){if(!(object(row?.workspaceRequest)&&request.answers?.modelChoice==='persona'))throw fail('내 모델 다시 쓰기는 「내 모델」에서 시작해 주세요.',409);kept.models=[];kept.hair='';}
    /* 진단서 1차판(12-07): 보낼 때마다 다시 만든다 — 담당자가 올린 정밀판(source ai)은 핵심 진단 입력이 그대로일 때만 둔다(GD7: 제품 · 강조점이 바뀌면 옛 정밀판이 새 의뢰를 설명하지 않게). */ const before=request.answers||{},/* GD6(v3): 진단서에 적힌 입력 지문으로 비교한다 — 보내기 전 자동 저장(request_save)이 답을 먼저 바꿔 놓아도 옛 정밀판이 남지 않게. 지문이 없는 옛 진단서만 앞 답과 비교한다. */ sameCore=request.auditCard?.coreHash?request.auditCard.coreHash===auditCoreHash(kept):AUDIT_CORE_FIELDS.every(key=>(before[key]??'')===(kept[key]??''));
    const audit=strict&&!(request.auditCard?.source==='ai'&&sameCore)?{auditCard:auditFromAnswers(kept,now)}:{};
    const pendingProduct=kept.pendingProduct||(!kept.kind&&incoming?.pendingProduct===true);
    if((kept.kind||pendingProduct)&&request.files?.length){
      const slot=pagePhotoSlot(kept.kind);
      const ids=new Set(request.files.filter(file=>file.source==='page'&&file.slot!=='logo'&&file.slot!==slot).map(file=>file.id));
      if(ids.size){
        const move=file=>ids.has(file.id)?{...file,slot}:file;
        request.files=request.files.map(move);
        studio.assets=studio.assets.map(move);
        delete kept.slots[slot];
      }
    }
    studio.request={...request,answers:kept,...(stale.size?{droppedModels:[...stale].slice(0,4)}:{}),...(strict?{status:'submitted',number:request.number||requestNumber(now),submittedAt:request.submittedAt||now,consentAt:now,marketingConsentEmail:kept.marketingConsent===true?nextEmail:''}:!kept.marketingConsent&&consentEmail&&consentEmail!==nextEmail?{marketingConsentEmail:''}:{}),...audit,updatedAt:now};
    return;
  }
  /* 크몽 주문 직통 입구(12-18 설계 3절): 손님이 의뢰서를 쓰기 전에도 크몽 선결제를 적는다. 의뢰서 틀이 없으면 손님이 처음 저장할 때와 같은 빈 틀(writing)을 만들고
     그 위에 결제를 적는다 — 아직 아무것도 오가지 않은 새 프로젝트(의뢰 흐름)만. 결제 확인이 실패하면 트랜잭션이 틀째 되돌린다. */
  if(!studio.request&&action==='payment_confirm'&&staff&&input.prepaid===true&&usesRequestFlow(row,studio))studio.request={...request};
  if(!studio.request)throw fail('의뢰서가 아직 없어요.',409);
  // 작업 소식(운영 조각 4): 거둔 그림 중 지울 파일 이름을 돌려준다 — 파일은 커밋 뒤에 지운다(pulse-studio.mjs staffMutate → server.mjs).
  if(['progress_save','progress_post','progress_withdraw'].includes(action))return applyProgressAction({studio,row,input,stamp,locale});
  // 제작 세부 단계(12-18 설계 4 · 5절): 서버가 보는 고객 방 상태가 제작(make)일 때만. from은 누를 때 화면이 보던 칸이다 — 그사이 다른 분이 바꿨으면 409로 아무것도 바꾸지 않아
  // 두 번 눌러 두 칸을 건너뛰거나 되돌리기가 남의 변경을 덮지 않게 한다. 손님 알림은 앞으로 넘어간 저장마다 하나다(client-notifications.mjs — 손님 목록은 칸마다 마지막 것만, pulse-live.mjs).
  // trail의 from은 그 칸을 떠난 때를 손님 방이 「마쳤어요」로 읽는 근거다(앞으로 떠난 줄만 — 되돌린 줄은 마친 게 아니다).
  // 담당자 이름은 적지 않는다(손님 보기가 request를 통째로 내린다). 바꾼 사람은 프로젝트 기록(history)에 남는다.
  if(action==='make_step'){
    if(roomStateOf({...row,studio})!=='make')throw fail('제작 중인 프로젝트에서만 세부 단계를 바꿀 수 있어요.',409);
    const steps=makeStepsOf(photoPackage(request)),at=steps.findIndex(item=>item.id===input.step);
    if(typeof input.step!=='string'||at<0)throw fail('세부 단계를 골라 주세요.');
    const current=makeStepOf(request),prev=object(request.make)?request.make:{};
    // since(고를 때 본 make.at, 기록이 없으면 빈 글): 칸만 맞춰 보면 그사이 다른 분이 넘겼다가 같은 칸으로 돌아온 것을 못 가른다(설계 검수 GA1 —
    // 되돌리기가 남의 마지막 선택을 덮는다). 늘 보내야 하고 그 때까지 같아야 한다(구현 검수 2회차 — 이 동작은 이 판에 처음 생겨 since 없는 옛 화면이 없다).
    if(typeof input.since!=='string')throw fail('단계를 새로 불러온 뒤 다시 골라 주세요.');
    if(input.from!==current.id||input.since!==(typeof prev.at==='string'?prev.at:''))throw fail('다른 분이 그사이 단계를 바꿨어요. 새로 불러와 주세요.',409);
    if(at===current.index)throw fail('지금 단계예요. 바꿀 단계를 골라 주세요.',409);
    studio.request=moveMake(request,input.step,now);
    return;
  }
  // 담당자가 확인 뒤에도 알림 메일 주소를 고치거나 메일을 끈다(판 2 메일). 그때의 의뢰서 주소(basedOn)를 적어 두어
  // 손님이 그 뒤 의뢰서 주소를 고치면 손님 주소가 이긴다. 직원 화면의 연락처 줄도 함께 고친다.
  if(action==='request_contact'){
    const answers=request.answers||{},prev=request.contact||{};
    if(input.email===undefined&&input.mailOff===undefined&&input.marketingConsent===undefined)throw fail('고칠 내용을 골라 주세요.');
    const answered=String(answers.email||'').trim(),stale=!!prev.email&&prev.basedOn!==undefined&&prev.basedOn!==answered;
    const typed=input.email===undefined?(stale?'':(prev.email||'')):text(input.email,254);
    if(typed&&!validPulseMailAddress(typed))throw fail('이메일 주소를 확인해 주세요.');
    // 의뢰서 주소를 그대로 저장하면(메일 끄기만 바꿀 때 등) 고친 주소로 치지 않는다.
    const email=typed&&typed.toLowerCase()!==answered.toLowerCase()?typed:'';
    if(input.mailOff!==undefined&&typeof input.mailOff!=='boolean')throw fail('메일 끄기를 다시 골라 주세요.');
    // 후속 안내 수신 동의 철회(GC3 · CC3): 진행 메일(mailOff)은 켜 둔 채 후속 안내(3일 · 14일)만 끈다. 거두기만 받는다 — 손님이 하지 않은 동의를 담당자가 켜지 못하게.
    if(input.marketingConsent!==undefined&&input.marketingConsent!==false)throw fail('후속 안내 동의는 거두기만 할 수 있어요.');
    const withdrawn=input.marketingConsent===false||prev.marketingWithdrawn===true;
    const contact={email,mailOff:input.mailOff===undefined?prev.mailOff===true:input.mailOff,...(withdrawn?{marketingWithdrawn:true,marketingWithdrawnAt:prev.marketingWithdrawnAt||now}:{}),basedOn:answered,at:now,by:stamp.authorName};
    studio.request={...request,contact};
    /* GA3(v4): 주소를 고칠 때만 프로젝트 연락처의 메일 자리를 바꾼다 — 담당자가 따로 적은 직통 번호와 메모는 남는다(contactWithMail). */ if(input.email!==undefined)row.contact=contactWithMail(row.contact,{name:answers.contactName,phone:answers.phone,olds:[stale?'':prev.email,answered,prev.email],email:email||answered});
    return;
  }
  if(action==='request_note'){
    if(!object(input.note)||Object.keys(input.note).some(key=>!['summary','lines','model','ref','risks','by'].includes(key)))throw fail('메모 항목을 확인해 주세요.');
    const note={id:randomUUID(),at:now,by:text(input.note.by,40)||stamp.authorName,summary:text(input.note.summary,1000),lines:many(input.note.lines,null,5,200),model:text(input.note.model,300),ref:text(input.note.ref,500),risks:many(input.note.risks,null,8,300)};
    studio.request={...request,notes:[...request.notes,note].slice(-20)};
    return;
  }
  // 진단서 정밀판(12-07): 담당자 · 자동화(PULSE의뢰확인.js)가 강점 셋 · 주의 표현 다섯 · 첫 3초 셋을 올린다. 면책 고지는 늘 서버 문장이다.
  if(action==='request_audit'){
    /* ifUnset(GE2): 자동화는 정밀판이 이미 있으면 덮지 않는다 — 담당자가 올린 정밀판을 지킨다. */ if(input.ifUnset!==undefined&&typeof input.ifUnset!=='boolean')throw fail('진단서 항목을 확인해 주세요.'); /* GA25(v4-r2): 자동화는 기준 지문 없이 올리지 못한다(fail-closed). */ if(input.ifUnset===true&&typeof input.expectedCoreHash!=='string')throw fail('자동 진단서는 기준 지문이 필요해요.',400); if(input.ifUnset===true&&request.auditCard?.source==='ai')throw fail('정밀 진단서가 이미 있어요.',409); /* manual(GE1): 담당자가 직접 올린 판만 손님 방에 「담당자 확인판」으로 보이고, 자동화가 올린 판은 「1차 분석판」이다. */ if(input.manual!==undefined&&typeof input.manual!=='boolean')throw fail('진단서 항목을 확인해 주세요.'); /* GE1(v3) · Fable 설계 검토: expectedCoreHash가 오면 ifUnset과 무관하게 현재 답의 지문과 대조한다. */ if(input.expectedCoreHash!==undefined&&(typeof input.expectedCoreHash!=='string'||!/^[0-9a-f]{16}$/.test(input.expectedCoreHash)))throw fail('진단서 항목을 확인해 주세요.'); const core=auditCoreHash(request.answers); if(input.expectedCoreHash!==undefined&&input.expectedCoreHash!==core)throw fail('의뢰서 핵심 내용이 바뀌었어요. 새 내용으로 다시 분석해 주세요.',409);
    studio.request={...request,auditCard:{...normalizeAuditCard(input.auditCard,{source:'ai',at:now,by:stamp.authorName,manual:input.manual===true}),coreHash:core}};
    return;
  }
  if(action==='request_ask'){
    if(!Array.isArray(input.items)||!input.items.length||input.items.length>8)throw fail('물어볼 것을 확인해 주세요.');
    const pairs=[],items=input.items.map(item=>{if(!object(item))throw fail('물어볼 것을 확인해 주세요.');const label=text(item.label,120);if(!label)throw fail('물어볼 것을 적어 주세요.');const slot=askSlot({label,slot:item.slot},request.answers),made={id:randomUUID(),label,why:text(item.why,300),status:'open',at:now,...(slot?{slot}:{})},said=inlineObject(item.translation,['label','why']);pairs.push({key:`ask:${made.id}:label`,source:made.label,max:120,text:said.label},{key:`ask:${made.id}:why`,source:made.why,max:300,text:said.why});return made;});
    applyInlineTranslations(studio,pairs,{locale,stamp});
    // 확인을 마친 뒤에 더 물어도 「확인 끝」은 지우지 않는다(고객 방은 열린 물음을 먼저 보인다).
    studio.request={...request,status:request.confirmedAt?request.status:'asking',asks:[...request.asks,...items].slice(-40)};
    return;
  }
  if(action==='request_answer'){
    const ask=request.asks.find(item=>item.id===input.askId);if(!ask||ask.status!=='open')throw fail('이 질문이 바뀌었어요. 최신 내용을 불러와 주세요.',409);
    const value=text(input.text,1000),fileId=input.fileId?text(input.fileId,40):'';
    const file=fileId?(request.files||[]).find(item=>item.id===fileId):null;if(fileId&&!file)throw fail('올린 파일을 찾지 못했어요.',404);
    if(!value&&!fileId)throw fail('답이나 파일을 보내 주세요.');
    const asks=request.asks.map(item=>item.id===ask.id?{...item,status:'answered',answer:value,fileId,fileName:file?.fileName||'',answeredAt:now}:item);
    // 답 파일이 기타 칸으로 들어왔으면 물은 칸으로 옮긴다(옛 화면 · 칸 없이 올린 답). 의뢰서 파일 줄, 자료함, 내려받기 자료가 같은 칸을 가리킨다.
    const wanted=file&&file.slot==='etc'?askSlot(ask,request.answers):'',slot=wanted==='etc'?'':wanted,moved=item=>item.id===file?.id?{...item,slot}:item;
    if(slot){studio.assets=(studio.assets||[]).map(moved);if(Array.isArray(row?.intake?.files))row.intake={...row.intake,files:row.intake.files.map(moved)};}
    studio.request={...request,asks,...(slot?{files:(request.files||[]).map(moved)}:{}),status:request.confirmedAt?request.status:asks.some(item=>item.status==='open')?'asking':'submitted'};
    return;
  }
  if(action==='request_confirm'){
    if(request.status==='confirmed')throw fail('이미 확인했어요.',409);
    // 고객이 다시 저장하지 않은 채 확인해도 지운 모델(과 그 헤어 · 옷)은 정리한 답으로 확인하고 제작 설계에 옮긴다(GA2).
    const scrubbed=scrubStoredAnswers(request.answers,request.droppedModels);
    studio.request={...request,answers:scrubbed.answers,...(scrubbed.droppedModels.length?{droppedModels:scrubbed.droppedModels}:{}),status:'confirmed',confirmedAt:now,confirmedBy:stamp.authorName};
    // 날 없이 확인해 둔 크몽 선결제(GC4 · GB4): 결제한 날과 자료를 확인한 오늘(KST) 중 늦은 날부터 패키지 기간으로 받으실 날을 정한다.
    const pay=request.payment,days=PACKAGE_DAYS[request.answers?.package];
    if(pay?.status==='confirmed'&&pay.prepaid===true&&!pay.dueDate&&days)studio.request.payment={...pay,dueDate:prepaidDue(pay.paidOn,now,days)};
    studio.strategy=carryToStrategy(studio.strategy,studio.request.answers,stamp);
    return;
  }
  // 영상 전 세 번 확인의 첫 번째: 모델을 손님이 고르지 않았으면 먼저 제안해 확인받는다(장면을 굽고 나서 모델이 바뀌지 않게).
  if(action==='propose_model'){
    const modelId=one(input.modelId,MODEL_IDS);if(!modelId)throw fail('제안할 모델을 골라 주세요.');
    const note=text(input.note,300);
    applyInlineTranslations(studio,[{key:'model:note',source:note,max:300,text:inlineObject(input.translation,['note']).note}],{locale,stamp});
    studio.request={...request,modelProposal:{modelId,note,at:now,by:stamp.authorName,status:'open'}};
    return;
  }
  if(action==='answer_model'){
    const proposal=request.modelProposal;
    const picked=input.modelId?one(input.modelId,MODEL_IDS):'';
    // 옷 · 머리(2026-11-12 사진 상품 — 방향 제안이 없어 모델 제안 카드에서 고른다): 받는 규칙은 방향 고르기와 같다(lookOf — 칸이 없으면 건드리지 않고, ''는 맡김,
    // 틀린 값은 400). 값은 모델이 정해질 때만 쓰고(말로만 답하면 버린다), 모델이 바뀌면 옛 모델의 값은 비운다(answersWithModel · catalogCasting).
    const look=lookOf(input);
    if(input.accept!==true&&!picked&&!text(input.note,300))throw fail('진행할 모델을 고르거나 바라는 점을 적어 주세요.');
    // 제안 모델이 지금 카탈로그 밖(지운 모델)이면 받아들일 수 없다 — 다른 모델을 고르거나(picked) 말로 답한다.
    if(input.accept===true&&!picked&&!MODEL_IDS.includes(proposal?.modelId))throw fail('이전에 제안된 모델은 현재 선택할 수 없어요. 다른 모델을 골라 주세요.');
    const modelId=picked||(input.accept===true?proposal?.modelId:'');
    // look은 그때 정한 값의 기록(일지 · 담당자 칸이 읽는다 — 방향 제안의 proposal.look과 같은 뜻). 모델을 정하지 않은 답에는 남기지 않는다.
    const answers=modelId?answersWithModel(request.answers,modelId,look):request.answers,{look:_old,...rest}=proposal||{};
    studio.request={...request,answers,modelProposal:{...rest,status:modelId?'accepted':'declined',answer:text(input.note,300),answeredAt:now,...(modelId?{modelId,look:{outfit:answers.outfit||'',hair:answers.hair||''}}:{})}};
    // 확인 끝 뒤에 정해진 모델은 제작 설계에도 옮긴다(확인 때 옮긴 값을 고객이 바꿀 수 있다). 전용 인물이 붙어 있었으면 그 참조도 뗀다.
    if(modelId&&(request.confirmedAt||personaRefOf(studio.strategy?.data?.castingSelection?.personaRef)))studio.strategy=strategyWith(studio.strategy,{...studio.strategy.data,castingSelection:catalogCasting(studio.strategy.data?.castingSelection,modelId,look)},stamp);
    return;
  }
  // 영상 전 세 번 확인의 첫 번째(11-07 판): 방향 두세 안과 모델을 함께 내밀고 손님이 고른다. 설계 docs/마케팅/PULSE_의뢰흐름_20261104/판1_설계.md 1b.
  if(action==='propose_direction'){
    if(request.status!=='confirmed')throw fail('의뢰서 확인을 먼저 끝내 주세요.',409);
    if(request.rounds.length)throw fail('글 콘티를 보낸 뒤에는 방향을 다시 제안할 수 없어요.',409);
    if(request.answers?.package==='photo')throw fail('사진 상품은 첫 장으로 방향을 맞춰요.',409);
    const prev=request.directionProposal;
    if(prev&&['chosen','settled'].includes(prev.status))throw fail('고객이 이미 방향을 정했어요.',409);
    if(prev?.status==='declined'&&prev.round>=2)throw fail('다시 제안은 한 번이에요. 고객과 직접 이야기해 정한 안으로 정리해 주세요.',409);
    const modelId=one(input.modelId||'',MODEL_IDS),casting=castingOf(request,studio.strategy?.data?.castingSelection);
    // 사람 없이 · 전용 인물로 가는 의뢰는 카탈로그 모델 없이 보낸다. 전용 인물이 붙어 있으면 그 판을 다시 본다.
    if(!modelId&&!MODEL_OPTIONAL_CHOICES.includes(request.answers?.modelChoice)&&casting.kind!=='persona')throw fail('함께 보낼 모델을 골라 주세요.');
    if(!modelId)assertCasting(casting,personas,row);
    const price=input.price,revisions=input.revisions;
    if(!Number.isSafeInteger(price)||price<10000||price>100000000)throw fail('값은 원 단위로 1만 원에서 1억 원 사이로 적어 주세요.');
    if(!Number.isSafeInteger(revisions)||revisions<0||revisions>9)throw fail('수정 횟수를 확인해 주세요.');
    // 받으실 날은 비워 보낼 수 있다(12-26): 날은 결제를 확인할 때 결제한 날부터 세어 정해진다. 방향을 보낼 때 셈한 날은 손님이 글 콘티를 보고 결제하는 사이에 늘 어긋나므로, 비우면 손님에게 「결제한 날부터 N일」로 보인다.
    // 기간이 정해진 구성(PACKAGE_DAYS)만이다 — 기업 · 추천 구성은 그렇게 보일 기간이 없어 날이 꼭 든다(6-B 화면 Fable F1). 담당자가 적은 날은 그 날로 보인다.
    // 제작 자리가 모자란 때(대기) 비워 보낸 제안에는 seat:'queue'를 굳혀 둔다(볼 때마다 따지면 다른 손님의 결제에 따라 「자리가 나는 대로」가 생겼다 사라진다 — 설계 S2 「언제쯤」).
    const counted=Object.hasOwn(PACKAGE_DAYS,request.answers?.package??''),waiting=counted&&typeof seat==='function'?seat(row):null,undated=!(requestPaid(request)&&request.payment.prepaid===true&&realDay(request.payment.dueDate))&&counted&&(input.dueDate===undefined||input.dueDate===null||input.dueDate===''); /* 받으실 날이 정해진 크몽 선결제(GD4): 날을 비우면 결제 때 정한 날을 그대로 쓴다 — 요약과 방향 카드가 다른 두 날을 보이지 않게. */ const fixedDue=requestPaid(request)&&request.payment.prepaid===true&&realDay(request.payment.dueDate)?request.payment.dueDate:'',blank=input.dueDate===undefined||input.dueDate===null||input.dueDate==='';
    /* GC2(v4): 선결제 받으실 날은 결제 카드의 날 하나뿐이다 — 다른 날을 적으면 받지 않는다. GA6(v4-r2): 같은 날은 지난 날이어도 kstDay 과거 검사 없이 받는다. */ const rawDue=typeof input.dueDate==='string'?input.dueDate.trim():'';
    if(fixedDue&&!blank&&rawDue!==fixedDue)throw fail('이미 결제 확인에서 정한 받으실 날과 달라요. 날짜를 바꾸려면 결제 카드의 「받으실 날 고치기」를 써 주세요.',409);
    const dueDate=fixedDue?fixedDue:undated?'':kstDay(input.dueDate,now);
    const declined=prev?.status==='declined';
    const proposal={round:declined?prev.round+1:prev?.round||1,status:'open',at:now,by:stamp.authorName,lead:text(input.lead,200),options:directionOptions(input.options,studio),...(modelId?{modelId}:{}),price,dueDate,...(undated&&waiting?{seat:'queue'}:{}),revisions,...(declined?{prior:{round:prev.round,names:prev.options.map(option=>option.name),ids:prev.options.map(option=>option.id),answer:prev.answer||'',...(prev.at?{at:prev.at}:{}),...(prev.by?{by:prev.by}:{}),...(prev.answeredAt?{answeredAt:prev.answeredAt}:{})}}:prev?.prior?{prior:prev.prior}:{})};
    // 영어 프로젝트: 리드 · 안마다 이름 · 한 문장 · 흐름 · 이유 · 움직임 견본 메모의 영어를 같은 순서로 함께 받는다(input.translation.options[i]).
    const said=inlineObject(input.translation,['lead','options']),saidOptions=Array.isArray(said.options)?said.options:[];
    if(said.options!==undefined&&(!Array.isArray(said.options)||said.options.length>proposal.options.length))throw fail('번역 칸을 확인해 주세요.');
    applyInlineTranslations(studio,[{key:`direction:${proposal.round}:lead`,source:proposal.lead,max:200,text:said.lead},...proposal.options.flatMap((option,index)=>{const o=inlineObject(saidOptions[index],['name','sentence','why','filmNote','flow']),flow=o.flow===undefined?[]:Array.isArray(o.flow)&&o.flow.length<=option.flow.length?o.flow:(()=>{throw fail('번역 칸을 확인해 주세요.');})();return [{key:`option:${option.id}:name`,source:option.name,max:40,text:o.name},{key:`option:${option.id}:sentence`,source:option.sentence,max:160,text:o.sentence},{key:`option:${option.id}:why`,source:option.why,max:300,text:o.why},{key:`option:${option.id}:filmNote`,source:option.filmNote,max:80,text:o.filmNote},...option.flow.map((line,i)=>({key:`option:${option.id}:flow:${i}`,source:line.text,max:200,text:flow[i]}))];})],{locale,stamp});
    // 둘 다 열려 직원 화면이 「답을 기다려요」를 계속 띄우지 않게 열린 모델 제안은 닫는다.
    const model=request.modelProposal?.status==='open'?{...request.modelProposal,status:'replaced',answeredAt:now}:request.modelProposal;
    studio.request={...request,directionProposal:proposal,...(model?{modelProposal:model}:{})};
    return;
  }
  if(action==='answer_direction'){
    const proposal=request.directionProposal;
    if(!proposal||!['open','chosen'].includes(proposal.status))throw fail('방향 제안이 바뀌었어요. 최신 내용을 불러와 주세요.',409);
    if(request.rounds.length)throw fail('글 콘티가 이미 도착했어요. 바꿀 점은 글 콘티에서 알려 주세요.',409);
    if(input.neither===true){
      const note=text(input.note,300);if(!note)throw fail('어떤 점이 아쉬웠는지 한 줄 적어 주세요.');
      const {chosenId,...rest}=proposal;
      studio.request={...request,directionProposal:{...rest,status:'declined',answer:note,answeredAt:now}};
      return;
    }
    const option=proposal.options.find(item=>item.id===input.optionId);if(!option)throw fail('방향 제안이 바뀌었어요. 최신 내용을 불러와 주세요.',409);
    // 제안 모델이 지금 카탈로그 밖(지운 모델)이면 기본 제출값으로 세우지 않고 모델 없이 받는다.
    const fallbackModel=proposal.modelId&&MODEL_IDS.includes(proposal.modelId)?proposal.modelId:'';
    const modelId=input.modelId?one(input.modelId,MODEL_IDS):fallbackModel,look=lookOf(input);
    // 모델이 필요한 방향인데 제안 모델이 지워졌으면 대체 모델 없이 「사람 없는 방향」으로 확정하지 않는다(GC3).
    if(directionNeedsModel(studio,request,proposal)&&!modelId)throw fail('이전에 제안된 모델은 현재 선택할 수 없어요. 다른 모델을 골라 주세요.');
    // 옷 · 머리는 카탈로그 모델이 있을 때만 쓴다(사람 없이 · 전용 인물로 가는 방향은 받지 않고 버린다).
    chooseDirection(studio,request,proposal,{option,modelId,note:text(input.note,200),status:'chosen',now,stamp,look:modelId?look:{}});
    return;
  }
  // 회차 2도 거절되면 더 제안하지 않고, 담당자가 손님과 이야기해 정한 안을 적어 앞으로 간다(설계 검토 1).
  if(action==='settle_direction'){
    const proposal=request.directionProposal;
    if(!proposal||proposal.status!=='declined'||proposal.round<2)throw fail('두 번째 제안도 거절된 뒤에만 정리할 수 있어요.',409);
    if(request.rounds.length)throw fail('글 콘티를 보낸 뒤에는 방향을 바꿀 수 없어요.',409);
    const option=proposal.options.find(item=>item.id===input.optionId);if(!option)throw fail('정한 안을 골라 주세요.');
    const note=text(input.note,300);if(!note)throw fail('고객과 정한 내용을 한 줄 적어 주세요.');
    // 카탈로그 밖 과거 모델 ID는 검증 없이 확정값이 되지 않게 비운다. 담당자가 대체 모델(modelId)을 함께 보내면 그 모델로 정한다.
    const picked=input.modelId?one(input.modelId,MODEL_IDS):'',fallbackModel=proposal.modelId&&MODEL_IDS.includes(proposal.modelId)?proposal.modelId:'';
    const modelId=picked||fallbackModel;
    if(directionNeedsModel(studio,request,proposal)&&!modelId)throw fail('이전에 제안된 모델은 현재 선택할 수 없어요. 다른 모델을 골라 주세요.');
    chooseDirection(studio,request,proposal,{option,modelId,note,status:'settled',now,stamp,extra:{settledBy:stamp.authorName}});
    return;
  }
  if(action==='payment_request'){
    if(request.status!=='confirmed')throw fail('의뢰서 확인을 먼저 끝내 주세요.',409);
    if(requestPaid(request))throw fail('결제를 이미 확인했어요.',409);
    const amount=input.amount;
    if(!paymentAmount(amount))throw fail('값은 원 단위로 1만 원에서 1억 원 사이로 적어 주세요.');
    // 제작 자리 차례를 기다리는 건(운영 조각 6-B): 설계 S2대로 막지는 않지만(담당자 판단) 자리 경고를 띄운 결제 요청 창이 보낸 확인(overSeat)이 있어야 받는다 —
    // 경고를 모르는 옛 화면 · 다른 길로 대기 손님에게 결제 안내가 먼저 나가지 않게(서버 검수 GA1).
    if(input.overSeat!==undefined&&input.overSeat!==true)throw fail('자리 확인 값을 확인해 주세요.');
    if(typeof seat==='function'&&seat(row)&&input.overSeat!==true)throw fail('이 건은 아직 제작 자리 차례가 아니에요. 결제 요청 창을 닫고 다시 열면 자리 경고가 떠요 — 그걸 보고 보내 주세요.',409,'SYNK_PULSE_SEAT_WAIT');
    // 결제 안내(12-03 서버 검수 GA1 · 결제 카드 설계): 담당자가 이 창에 적은 안내(받는 계좌 등)는 결제 상태의 칸(payment.guide)이고 손님 결제 카드가 그린다.
    // 「나눈 말」 글이 아니라 글 상한 · 답 판정 · 거둠 글과 얽히지 않고, 손님 보기에는 요청 상태일 때만 내린다(requestView).
    // 안내 칸을 모르는 옛 직원 화면(판 어긋남 GB5)은 409로 새로 고치게 한다 — 안내 없이 「결제해 주세요」가 가지 않게.
    if(input.guide===undefined)throw fail('화면을 새로 고친 뒤 「결제 안내 보냄」 창에 받는 계좌를 적어 보내 주세요.',409);
    const guide=text(input.guide,1500);
    if(!guide)throw fail('손님 방에 보일 결제 안내(받는 계좌)를 적어 주세요.');
    // 열린 요청을 고쳐 다시 보내면(GB3) 처음 요청한 때 · 사람은 그대로 두고 금액 · 안내만 바꾼다 — 그 사이의 입금한 날이 거절되거나 받으실 날이 밀리지 않게.
    // 같은 내용이면 받지 않는다(알림 · 메일이 다시 가지 않게). 영어 프로젝트는 번역만 고쳐도 받는다.
    const open=request.payment?.status==='requested'?request.payment:null,said=inlineObject(input.translation,['guide']);
    if(open&&open.amount===amount&&open.guide===guide&&(!locale||locale==='ko'||freshTranslation(studio.translations,'payment:guide',guide,locale)===(typeof said.guide==='string'?said.guide.trim():'')))throw fail('지금 결제 안내와 같아요. 금액이나 안내를 고친 뒤 보내 주세요.',409);
    const revised=open?(Number.isSafeInteger(open.revised)?open.revised:0)+1:0;
    if(revised>PAYMENT_REVISE_LIMIT)throw fail('결제 안내를 스무 번 넘게 고쳤어요. 결제 요청을 취소한 뒤 새로 보내 주세요.',409);
    applyInlineTranslations(studio,[{key:'payment:guide',source:guide,max:1500,text:said.guide}],{locale,stamp});
    // 요청 줄에도 그때 보낸 안내를 적는다(결제 확인 설계 검토 ③-1): 고쳐 보내거나 거두고 다시 보내 지금 결제의 안내가 덮여도, 앞 안내의 원문이 직원 기록에 남고
    // 확인이 차례에 보낸 안내를 모두 안다(payCycle). 손님 일지(paymentTrail)는 허용 목록이라 내려가지 않고, 운영판은 때와 금액만 읽는다.
    studio.request={...request,payment:{status:'requested',requestedAt:open?.requestedAt||now,requestedBy:open?.requestedBy||stamp.authorName,amount,guide,guideAt:now,...(revised?{revised}:{})},paymentLog:logPayment(request,{kind:'requested',at:now,by:stamp.authorName,amount,guide,...(open?{revised:true}:{})},{opens:true})};
    return;
  }
  // 입금 알림(12-24): 안내 판마다 한 번. 결제 상태 · 이력 · 받으실 날은 그대로 두고, 담당자의 할 일과 알림만 선다.
  if(action==='payment_notice'){
    if(request.payment?.status!=='requested')throw fail('지금은 입금을 기다리는 결제 안내가 없어요. 화면을 새로 고쳐 주세요.',409);
    if(!roomPayAccount(request))throw fail('결제 안내에 받는 계좌가 없어요. 담당자에게 알려 주세요.',409);
    const guideAt=payGuideKey(request.payment),told=payNoticesOf(studio);
    if(told.some(item=>item.guideAt===guideAt))throw fail('이미 알려 주셨어요. 담당자가 입금을 확인하고 있어요.',409);
    studio.payNotices=[...told.map(({current,...item})=>item),{at:now,...(paymentAmount(request.payment.amount)?{amount:request.payment.amount}:{}),guideAt}].slice(-PAY_NOTICE_LIMIT);
    return;
  }
  // 소식 받을 메일(12-25): 번호만 남긴 손님께는 저절로 가는 알림이 없고, 다른 기기에서 이 방을 다시 열 길도 없다. 주소 하나만 받아 의뢰서의 메일 칸에 적는다.
  if(action==='request_mail'){
    if(!request.submittedAt)throw fail('의뢰서를 보낸 뒤에 메일을 남길 수 있어요.',409);
    const email=text(input.email,254),answers=request.answers||{};
    if(!validPulseMailAddress(email))throw fail('이메일 주소를 확인해 주세요.');
    const same=value=>String(value||'').trim().toLowerCase()===email.toLowerCase();
    // 견주는 것은 의뢰서의 글자가 아니라 지금 소식이 가는 주소다. 담당자가 알림 주소를 따로 고쳐 둔 방에서 손님이 자기 주소를 다시 적으면 손님 말이 앞선다.
    const live=pulseMailRecipient(row).email;
    if(same(live))throw fail('이미 이 주소로 알려 드리고 있어요.',400,'SYNK_PULSE_MAIL_SAME');
    // 후속 안내 동의는 그때 적은 주소에 준 것이다. 주소가 바뀌면 끈다(request_save의 GE2와 같은 약속).
    const agreed=answers.marketingConsent===true&&!same(answers.email);
    // 담당자가 고쳐 둔 주소는 지우지 않고 물러나게 한다(basedOn). 직원 화면은 이 값으로 「손님이 의뢰서 주소를 고쳐서 그 주소로 보내요」라고 말한다.
    studio.request={...request,answers:{...answers,email,...(agreed?{marketingConsent:false}:{})},...(agreed?{marketingConsentEmail:''}:{}),...(request.contact?.email?{contact:{...request.contact,basedOn:''}}:{}),updatedAt:now};
    row.contact=contactWithMail(row.contact,{name:answers.contactName,phone:answers.phone,olds:[live,answers.email,request.contact?.email],email});
    return;
  }
  if(action==='payment_confirm'){
    // 크몽 선결제(12-07 Track 1): 크몽은 결제 전 외부 링크를 막아 크몽 손님은 먼저 결제하고 이 방에 들어온다. 담당자가 접수 직후(의뢰서 확인 · 글 콘티 승인 전)에도
    // prepaid:true · 크몽 주문 번호로 결제를 확인해 두면, 글 콘티를 승인해도 결제 차례 · 결제 안내 · 결제 요청 메일이 다시 뜨지 않는다(payState는 confirmed면 false).
    if(input.prepaid!==undefined&&typeof input.prepaid!=='boolean')throw fail('선결제 값을 확인해 주세요.');
    const prepaid=input.prepaid===true;
    if(prepaid&&input.channel!==undefined&&input.channel!=='kmong')throw fail('선결제는 크몽에서 받은 결제만 적을 수 있어요.');
    /* 12-18 크몽 직통 입구: 손님이 쓰는 중(writing)인 의뢰서에도 크몽 선결제를 적는다 — 받으실 날은 그대로 의뢰서를 확인할 때 센다(GC4). */ if(prepaid?!['writing','submitted','asking','confirmed'].includes(request.status):request.status!=='confirmed')throw fail(prepaid?'접수된 의뢰서에만 크몽 선결제를 적을 수 있어요.':'의뢰서 확인을 먼저 끝내 주세요.',409);
    if(requestPaid(request))throw fail('결제를 이미 확인했어요.',409);
    if(input.kmongOrderNo!==undefined&&(typeof input.kmongOrderNo!=='string'||input.channel!=='kmong'&&!prepaid))throw fail('크몽 주문 번호는 크몽 결제에만 적어 주세요.');
    const kmongOrderNo=kmongOrder(input.kmongOrderNo);
    /* 같은 크몽 주문 번호가 다른 의뢰의 확인 결제에 있으면 받지 않는다(GD2 — 한 주문으로 두 의뢰를 열지 않게, 대소문자는 가리지 않는다). */ if(kmongOrderNo&&typeof hasKmongOrderNo==='function'&&hasKmongOrderNo(kmongOrderNo,row?.id))throw fail('이미 다른 의뢰에 등록된 크몽 주문 번호예요.',409); // 크몽 선결제는 크몽 주문 번호가 있어야 한다(GC5) — 번호 없이 적힌 선결제는 크몽 분쟁 때 근거가 없다.
    if(prepaid&&!kmongOrderNo)throw fail('크몽 선결제는 크몽 주문 번호를 함께 적어 주세요.');
    /* GA24(v4-r2): 크몽에서 실제로 산 구성을 담당자가 함께 적으면 의뢰서 구성을 그 구성으로 잠그고 납기도 그 구성으로 센다. */ if(input.package!==undefined&&(!prepaid||!['s15','s30','s60','corp','photo'].includes(input.package)))throw fail('구매 구성을 확인해 주세요.');
    const confirmedPkg=input.package||'';
    /* 12-18 구현 검수 CB1: 쓰는 중인 의뢰서의 구성 칸은 손님이 고르는 중인 값이라 결제 구성으로 삼지 않는다 — 크몽에서 실제로 산 구성을 함께 받아야 잠근다. */ if(prepaid&&request.status==='writing'&&!confirmedPkg)throw fail('손님이 아직 의뢰서를 쓰는 중이에요. 크몽에서 실제로 산 구성을 함께 골라 주세요.',400);
    /* GA1 · GA2 · GA5(v4-r5): 크몽 선결제는 방향 제안이나 시안이 나가기 전(접수 · 검토 단계)에만 확인한다. 이미 제안 · 시안이 나간 의뢰는 일반 결제 확인을 쓴다. */ if(prepaid&&(request.directionProposal||(request.rounds||[]).length>0))throw fail('이미 방향 제안이나 시안이 나간 의뢰는 일반 결제 확인을 써 주세요.',409);
    /* GA26(v4-r3): 구성이 미정인 의뢰의 크몽 선결제는 실제로 산 구성을 함께 받아야 한다 — 납기가 비고 손님도 못 고치는 상태를 막는다. */ if(prepaid){const finalPkg=confirmedPkg||request.answers?.package||'';if(!finalPkg||finalPkg==='ask')throw fail('의뢰서 구성이 미정이에요. 크몽에서 실제로 구매하신 구성을 골라 주세요.',400);}
    if(input.ref!==undefined&&typeof input.ref!=='string')throw fail('입금 메모를 확인해 주세요.');
    const ref=text(input.ref||'',40);
    // 받으실 날: 손님에게 「결제한 날부터 N일」이라 말하므로 입금한 날(paidOn, KST · 없으면 오늘) + 패키지 일수가 기본이고 담당자가 고칠 수 있다(12-03 서버 검수 GA4 —
    // 확인이 하루 늦어도 손님의 날이 밀리지 않게). 일수가 없는 패키지(기업 · 상담)는 방향 제안의 날을 쓴다.
    const cycle=payCycle(request),open=!!cycle.open;
    const days=PACKAGE_DAYS[confirmedPkg||request.answers?.package],paidOn=paidDay(input.paidOn,now,prepaid?'':cycle.since),paidAt=new Date(Date.parse(paidOn+'T00:00:00Z'));
    /* 의뢰서를 먼저 확인한 크몽 선결제(GB4): 결제한 날과 의뢰서 확인일(KST) 중 늦은 날부터 센다 — 결제를 먼저 적든 의뢰서를 먼저 확인하든 같은 날이 된다. */ const fallback=prepaid&&days&&request.confirmedAt?prepaidDue(paidOn,request.confirmedAt,days):days?new Date(Date.UTC(paidAt.getUTCFullYear(),paidAt.getUTCMonth(),paidAt.getUTCDate()+days)).toISOString().slice(0,10):request.directionProposal?.dueDate||'';
    // 비운 받으실 날의 기본값이 이미 지났으면 받지 않는다(결제 확인 설계 검토 ③-5): 확인이 늦은 결제가 지난 날을 손님 방과 메일에 약속으로 띄우지 않게. 담당자가 날을 고른다.
    const blankDue=input.dueDate===undefined||input.dueDate==='';
    // 의뢰서 확인(필수 자료 확인) 전의 크몽 선결제는 받으실 날을 미리 정하지 않는다(GC4) — 크몽 상품 안내대로 「결제와 필수 자료가 다 모인 날부터」 세어
    // 의뢰서를 확인할 때(request_confirm) 정한다. 담당자가 날을 직접 고르면 그 날을 쓴다.
    const beforeConfirm=prepaid&&request.status!=='confirmed';
    if(blankDue&&!beforeConfirm&&fallback&&fallback<new Date(Date.parse(now)+9*3600000).toISOString().slice(0,10))throw fail(days?'입금한 날부터 센 받으실 날이 이미 지났어요. 손님과 정한 받으실 날을 골라 주세요.':'방향 제안에 적은 받으실 날이 이미 지났어요. 손님과 정한 받으실 날을 골라 주세요.');
    const dueDate=blankDue?(beforeConfirm?'':fallback):kstDay(input.dueDate,now);
    // 금액: 담당자가 적으면 그 값(실제 결제액), 아니면 요청한 값. 둘 다 없으면 금액 없이 확인한다(이 칸을 모르는 옛 직원 화면 — 운영판은 「금액 없음」으로 따로 센다).
    // channel: 받은 곳(크몽 · 직접), net: 수수료를 뺀 실수령(선택). 둘 다 직원만 본다. 받은 곳을 비운 확인(옛 화면 호환)은 크몽으로 적어 왔지만,
    // 결제 안내(받는 계좌)를 보낸 결제는 계좌이체라 비우면 직접으로 적는다(셋째 서버 검수 GB3).
    if(input.amount!==undefined&&!paymentAmount(input.amount))throw fail('값은 원 단위로 1만 원에서 1억 원 사이로 적어 주세요.');
    // 요청 사이에 금액이 바뀐 결제(넷째 서버 검수 GA2)와 금액을 모르는 요청이 낀 차례(여섯째 서버 검수 GA1의 같은 뿌리)는 어느 안내대로 입금했는지
    // 서버가 정할 수 없어, 받은 금액을 비운 확인은 받지 않는다. 금액이 하나면 그 금액이 기본이다.
    if(input.amount===undefined&&cycle.unsure&&!prepaid)throw fail(cycle.amounts.size>1?'이번 결제 요청 사이에 금액이 바뀌었어요. 손님이 실제로 보낸 금액을 적어 주세요.':'이번 결제 요청 가운데 금액이 적히지 않은 요청이 있어요. 손님이 실제로 보낸 금액을 적어 주세요.');
    /* 크몽 선결제(GD4 v3)는 앞의 직접 결제 안내 금액을 물려받지 않는다 — 담당자가 적은 금액만 남긴다. */ const amount=input.amount??(!prepaid&&cycle.amounts.size===1?[...cycle.amounts][0]:undefined);
    if(input.channel!==undefined&&!['kmong','direct'].includes(input.channel))throw fail('결제를 받은 곳을 골라 주세요.');
    // 받은 곳을 비우면 차례에 결제 안내를 보냈을 때 직접(계좌이체), 아니면 크몽이다.
    const channel=prepaid?'kmong':input.channel||(cycle.guides.length?'direct':'kmong'),net=input.net;
    /* GE1(v4): 번호 칸 없이 메모(ref)에 적은 크몽 주문 번호도 다른 의뢰의 확인 결제와 겹치면 받지 않는다. */ if(channel==='kmong'&&!kmongOrderNo&&ref&&typeof hasKmongOrderNo==='function'&&kmongRefTokens(ref).some(token=>hasKmongOrderNo(token,row?.id)))throw fail('이미 다른 의뢰에 등록된 크몽 주문 번호예요.',409);
    if(net!==undefined&&(!amount||!Number.isSafeInteger(net)||net<0||net>amount))throw fail('실수령 금액은 결제 금액 안에서 원 단위로 적어 주세요.');
    const paid={...(amount?{amount}:{}),...(ref?{ref}:{}),paidOn,...(dueDate?{dueDate}:{}),channel,...(net!==undefined?{net}:{}),...(prepaid?{prepaid:true}:{}),...(kmongOrderNo?{kmongOrderNo}:{}),...(input.channel==='kmong'?{kmongExplicit:true}:{})};
    // 보낸 결제 안내는 확인한 결제와 확인 줄(결제 이력)에 남긴다(셋째 서버 검수 GB1, 넷째 GA6): 어느 계좌로 안내했는지 직원이 보고, 환불한 뒤 다시 요청해 지금 결제가 덮여도 남는다.
    // 차례의 안내가 하나면 그 안내와 처음 보낸 때(guide · guideAt)를, 둘 이상이면 손님이 어느 안내대로 입금했는지 서버가 정하지 않고 차례에 보낸 안내를
    // 모두 순서대로(guides) 적는다(결제 확인 설계 검토 ③-1). 손님 보기는 요청 상태일 때만 안내를 내리고, 손님 일지(paymentTrail)는 허용 목록이라 내려가지 않는다.
    // 안내가 하나인데 처음 보낸 때를 읽을 수 없으면(손으로 고친 저장본) 그 안내를 보낸 때 가운데 읽을 수 있는 첫 때를 적는다(일곱째 서버 검수 GA1).
    const one=cycle.distinct.length===1?cycle.guides[0]:null,oneAt=one?cycle.guides.find(item=>item.at)?.at:'';
    const sent=one?{guide:one.guide,...(oneAt?{guideAt:oneAt}:{})}:cycle.distinct.length?{guides:cycle.guides.map(item=>({...(item.at?{at:item.at}:{}),...(item.amount?{amount:item.amount}:{}),guide:item.guide}))}:{};
    studio.request={...request,...(confirmedPkg?{answers:{...request.answers,package:confirmedPkg}}:{}),payment:{status:'confirmed',...(open?{requestedAt:request.payment.requestedAt,requestedBy:request.payment.requestedBy}:{}),...sent,confirmedAt:now,confirmedBy:stamp.authorName,...paid},paymentLog:logPayment(request,{kind:'confirmed',at:now,by:stamp.authorName,...paid,...sent},{opens:!open})};
    // 사진 상품이 첫 장을 이미 승인했으면 결제를 확인하는 이때 제작을 시작한다. 결제를 거둔 사이 고친 첫 장을 승인했으면(12-19) 제작을 시작한 판도 그 판으로 옮긴다.
    const sheet=photoPackage(studio.request)?[...(studio.request.rounds||[])].reverse().find(round=>round.kind==='images'&&round.approvedAt):null;
    if(sheet&&sheet.round>(studio.request.approvedRound||0)){
      assertCasting(castingOf(studio.request,studio.strategy?.data?.castingSelection),personas,row,{start:true});
      return startMake(studio,row,studio.request,{round:sheet.round,now,files:true});
    }
    return;
  }
  // 받으실 날 고치기(운영 조각 6-A): 확인한 결제의 받으실 날만. 납품 · 보관한 뒤나 취소(환불)한 결제는 고치지 않는다.
  // 같은 날로는 고치지 않고(손님에게 뜻 없는 알림 · 메일), 한 결제 이력 안에서 스무 번까지(결제 이력 상한이 이 줄로 차지 않게).
  if(action==='due_change'){
    if(!requestPaid(request))throw fail('결제를 확인한 뒤에 받으실 날을 고칠 수 있어요.',409);
    if(['delivered','archived'].includes(row.stage))throw fail('납품을 마친 프로젝트는 받으실 날을 고치지 않아요.',409);
    if(!DUE_REASONS.includes(input.reason))throw fail('받으실 날을 고친 까닭을 골라 주세요.');
    const dueDate=kstDay(input.dueDate,now),from=realDay(request.payment.dueDate)?request.payment.dueDate:'',note=text(input.note,300);
    if(dueDate===from)throw fail('지금 받으실 날과 같아요. 바꿀 날을 골라 주세요.');
    if(paymentLogOf(request).filter(entry=>entry?.kind==='due_changed').length>=DUE_CHANGE_LIMIT)throw fail('받으실 날은 스무 번까지 고칠 수 있어요. 더 고쳐야 하면 관리자에게 알려 주세요.',409);
    studio.request={...request,payment:{...request.payment,dueDate,dueChangedAt:now},paymentLog:logPayment(request,{kind:'due_changed',at:now,by:stamp.authorName,...(from?{from}:{}),dueDate,reason:input.reason,...(note?{note}:{})})};
    return;
  }
  // 결제 뒤 전액 환불(D3) · 크몽 자동 취소(24시간 무응답)를 적는다. 취소 뒤에는 결제를 다시 요청할 수 있다.
  if(action==='payment_cancel'){
    if(!request.payment||request.payment.status==='cancelled')throw fail('취소할 결제가 없어요.',409);
    const note=text(input.note,300);if(!note)throw fail('취소한 까닭을 한 줄 적어 주세요.');
    // was: 무엇을 취소했나 — 확인한 결제(confirmed)면 환불이고, 요청만 한 결제(requested)면 받은 돈이 없다. 운영판이 이 값으로 환불을 센다.
    const was=request.payment.status,cancelled={kind:'cancelled',at:now,by:stamp.authorName,was,...(paymentAmount(request.payment.amount)?{amount:request.payment.amount}:{}),note};
    studio.request={...request,payment:{...request.payment,status:'cancelled',cancelledAt:now,cancelledBy:stamp.authorName,note},paymentLog:logPayment(request,cancelled)};
    // 거둔 요청의 결제 안내(guide)는 저장본에만 남고 손님 결제 카드에서 사라진다(requestView) — 옛 「결제해 주세요」 알림은 pulse-live가 뺀다.
    return;
  }
  // 1차안 대표 검수(12-18 설계 docs/마케팅/PULSE_의뢰흐름_20261104/1차안_대표검수_설계_20261218.md): 직원은 검수 대기 판(pendingRound)만 만들고,
  // 손님 판(rounds)은 대표(reviewer — 회사 주인, 주인 기록이 없으면 활성 관리자)가 승인할 때 생긴다. 판에는 그 순간의 장면 사본(스냅숏)을 굳혀,
  // 보낸 뒤 장면을 고쳐도 손님이 본 판 · 의견을 단 판 · 승인한 판이 바뀌지 않는다. 옛 send_draft는 대표만 부르고 같은 스냅숏으로 바로 보낸다.
  if(action==='send_draft'){
    if(!reviewer)throw fail('1차안은 대표 검수를 거쳐 보내요. 「대표 검수 요청」으로 올려 주세요.',403);
    const draft=draftCheck(studio,row,request,input,locale);
    releaseRound(studio,request,{...draft,...kitOfRound(draft.kit,request),by:stamp.authorName},{now,reviewer:stamp.authorName,locale,stamp});
    return;
  }
  // 검수 대기 판은 request 밖(studio.pendingDraft)에 둔다 — 서버를 앞 판으로 되돌려도 앞 판의 requestView가 손님에게 통째로 싣지 않게(작업 소식과 같은 까닭).
  // basedOn: 요청할 때의 앞 판과 그 판의 손님 답. 대기하는 사이 손님이 앞 판에 의견을 보내거나 확인하면 그 답 전에 굳힌 판을 내보내지 않는다(Fable 설계 검토 CA4).
  // notify(12-19): 대표가 지금 검수하지 않고 휴대폰 알림으로 받아 두기. AI가 대표 로그인으로 판을 준비하면 스스로 올린 판이 되어 알림이 없었다. 직원의 요청은 늘 알리므로 값을 남기지 않는다.
  if(action==='draft_submit'){
    if(input.notify!==undefined&&input.notify!==true)throw fail('알림으로 받을지 다시 골라 주세요.');
    const {kind,oneLine,note,said,scenes,kit}=draftCheck(studio,row,request,input,locale);
    // kitRevision: 굳힌 때의 꾸러미 판 번호 — 검수 창이 「올린 뒤 꾸러미가 바뀜」을 알린다(보내는 것은 굳힌 사본이다).
    studio.pendingDraft={id:randomUUID(),kind,oneLine,note,...(locale!=='ko'?{translation:{oneLine:typeof said.oneLine==='string'?said.oneLine.trim():'',note:typeof said.note==='string'?said.note.trim():''}}:{}),scenes,...kitOfRound(kit,request),kitRevision:kit.kitRevision,basedOn:basedOn(request),submittedAt:now,submittedBy:stamp.authorName,...(typeof stamp.authorId==='string'&&stamp.authorId?{submittedById:stamp.authorId}:{}),...(reviewer?{byApprover:true,...(input.notify===true?{notify:true}:{})}:{}),status:'waiting'};
    studio.request=request;
    return;
  }
  if(action==='draft_release'||action==='draft_return'){
    if(!reviewer)throw fail('대표만 1차안을 승인하거나 돌려보낼 수 있어요.',403);
    const pending=studio.pendingDraft;
    if(!pending||pending.status!=='waiting'||typeof input.pendingId!=='string'||input.pendingId!==pending.id)throw fail('검수할 판이 바뀌었어요. 최신 내용을 불러와 주세요.',409);
    if(action==='draft_return'){
      const note=text(input.note,300);if(!note)throw fail('돌려보내는 까닭을 한 줄 적어 주세요.');
      studio.pendingDraft={...pending,status:'returned',returnNote:note,returnedAt:now,returnedBy:stamp.authorName};studio.request=request;
      // 돌려보낸 까닭(12-25): 다음 판을 올리면 기다리는 판이 통째로 새로 쓰여 까닭이 사라졌다. 같은 지적을 다시 받지 않게 따로 쌓는다(직원만 본다 — studio.draftReturns, request 밖).
      studio.draftReturns=[...draftReturnsOf(studio),{id:pending.id,kind:pending.kind,round:(request.rounds?.length||0)+1,note,at:now,by:stamp.authorName}].slice(-DRAFT_RETURN_LIMIT);
      return;
    }
    // 요청한 뒤 바뀌었을 수 있는 것만 다시 본다(의뢰서 확인 · 방향 · 모델 · 장면 이미지 판의 결제 — 그사이 결제를 거뒀을 수 있다). 장면과 한 문장은 요청 때 굳힌 사본이다.
    draftGate(studio,request);
    const was=pending.basedOn||{},now_=basedOn(request);
    if(now_.round!==was.round||now_.feedbackAt!==was.feedbackAt||now_.approvedAt!==was.approvedAt)throw fail('검수를 요청한 뒤 손님이 앞 판에 답했어요. 손님 답을 반영해 다시 요청받아 주세요.',409);
    // 요청한 뒤 손님 언어가 바뀌었으면 굳힌 장면 번역이 없을 수 있다 — 지금 언어로 보일 번역이 다 있어야 내보낸다(카본 설계 검토 A3). 한 문장 · 말은 releaseRound가 본다.
    if(locale&&locale!=='ko'&&pending.scenes.some(snap=>['title','description'].some(field=>typeof snap[field]==='string'&&snap[field].trim()&&!(snap.tr?.locale===locale&&typeof snap.tr?.[field]==='string'&&snap.tr[field].trim()))))throw fail('손님 언어 번역이 빠진 장면이 있어요. 장면마다 번역을 넣은 뒤 다시 요청받아 주세요.',409);
    // 룩 보드 · 가편집 설명의 굳힌 번역도 지금 손님 언어여야 한다(장면 사본과 같은 까닭).
    assertKitTranslations(pending,locale);
    if(pending.kind==='images'&&!imagesAllowed(request))throw fail('결제가 확인된 뒤에 장면 이미지를 보낼 수 있어요. 결제를 확인하거나 글 콘티 판으로 다시 요청받아 주세요.',409);
    // 글 콘티 판: 요청한 뒤 대기 판의 룩 보드 그림을 컷에 붙였으면 결제 전에 그 그림이 열린다 — 승인 때 지금 컷과 다시 견준다(아스트라 GB2).
    if(pending.kind!=='images')assertNoCutInLook(studio,pending.look);
    releaseRound(studio,request,{kind:pending.kind,oneLine:pending.oneLine,note:pending.note||'',said:pending.translation||{},scenes:pending.scenes,...kitOfRound(pending,request),by:pending.submittedBy},{now,reviewer:stamp.authorName,locale,stamp});
    return;
  }
  const round=request.rounds.at(-1);
  if(!round||input.round!==round.round)throw fail('새 판이 도착했어요. 최신 내용을 불러와 주세요.',409);
  if(action==='submit_draft_review'){
    if(round.approvedAt)throw fail('이미 확인한 판이에요.',409);
    if(round.feedbackAt)throw fail('이 판의 의견은 이미 보내셨어요. 반영한 판을 곧 보내 드려요.',409);
    if(!Array.isArray(input.items)||!input.items.length||input.items.length>60)throw fail('의견을 확인해 주세요.');
    // 룩 보드 · 가편집 칸의 의견({part, status, text} — 12-18)은 판의 parts에 남기고 장면 기록(sceneReviews)과 장면 요청 일감에는 넣지 않는다. 칸 의견만 보내도 된다.
    const parts=readPartReviews(round,input.items.filter(isPartReview)),sceneItems=input.items.filter(item=>!isPartReview(item));
    if(studio.sceneReviews.length+sceneItems.length>240)throw fail('이 프로젝트의 기록이 가득 찼어요. 담당자에게 알려 주세요.',409);
    const items=sceneItems.map(item=>{if(!object(item)||!['confirmed','changes'].includes(item.status))throw fail('의견을 확인해 주세요.');const ref=round.scenes.find(value=>value.id===item.sceneId);if(!ref)throw fail('이 판에 없는 컷이에요.',404);const note=text(item.text,1000);if(item.status==='changes'&&!note)throw fail('고칠 내용을 적어 주세요.');return {ref,status:item.status,text:note};});
    for(const item of items){
      const scene=studio.scenes.find(value=>value.id===item.ref.id),review={id:randomUUID(),sceneId:item.ref.id,sceneRevision:item.ref.revision,title:typeof item.ref.title==='string'?item.ref.title:scene?.title||'',status:item.status,text:item.text,...stamp,author:'customer',round:round.round};
      studio.sceneReviews.push(review);
      row.sceneRequestWorkflows=recordSceneReview({...row,studio},review,{at:now})||row.sceneRequestWorkflows;
    }
    const changes=items.filter(item=>item.status==='changes').length+parts.filter(part=>part.status==='changes').length;
    studio.request={...request,rounds:request.rounds.map(value=>value.round===round.round?{...value,feedbackAt:now,changes,...(parts.length?{parts}:{})}:value)};
    dropStalePending(studio,request,round);
    return;
  }
  if(action==='approve_draft'){
    if(round.approvedAt)throw fail('이미 확인한 판이에요.',409);
    if(round.feedbackAt&&round.changes)throw fail('보내 주신 의견을 반영한 판을 곧 보내 드려요. 그 판에서 확인해 주세요.',409);
    // 판 전체 승인은 이 판에 든 장면의 열린 수정 요청(「장면을 고쳐 달래요」 일감)을 함께 닫는다(P2-5). 승인이 실제로 남는 길에서만 부른다.
    // 손님이 마지막 판을 확인하면 그 앞에서 굳힌 검수 대기 판은 더는 보낼 수 없다 — 승인이 남는 길마다 함께 비운다(카본 구현 검수 A1).
    const closeRoundRequests=()=>{row.sceneRequestWorkflows=closeSceneRequestsByRound({...row,studio},round,{at:now})||row.sceneRequestWorkflows;dropStalePending(studio,request,round);};
    if(round.kind==='script'){studio.request={...request,rounds:request.rounds.map(value=>value.round===round.round?{...value,approvedAt:now,approvedBy:stamp.authorName}:value),scriptApprovedAt:now};closeRoundRequests();return;}
    // 제작이 시작되는 승인: 맞춤 제작이라 시작 뒤에는 환불 대신 수정 횟수로 고친다는 안내에 손님이 동의해야 한다(크몽 판매 이용약관 12조 — 사전 고지와 서면 동의).
    if(input.terms!==true)throw fail('제작을 시작하기 전에 취소와 환불 안내를 확인해 주세요.');
    const rounds=request.rounds.map(value=>value.round===round.round?{...value,approvedAt:now,approvedBy:stamp.authorName,termsAcceptedAt:now}:value);
    // 사진 상품의 첫 장은 결제 전에도 승인을 받아 두고, 제작은 결제를 확인할 때 시작한다.
    if(photoPackage(request)&&!requestPaid(request)){studio.request={...request,rounds};closeRoundRequests();return;}
    if(!requestPaid(request))throw fail('결제가 확인된 뒤에 제작을 시작할 수 있어요. 담당자가 결제를 확인하면 알려 드려요.',409);
    // 제작을 시작하기 전에 전용 인물 판을 다시 본다(그사이 사용 중지 · 만료됐으면 409, 아직 붙지 않았으면 409).
    assertCasting(castingOf(request,studio.strategy?.data?.castingSelection),personas,row,{start:true});
    startMake(studio,row,{...request,rounds},{round:round.round,now});
    closeRoundRequests();
    return;
  }
  throw fail('의뢰서 요청을 확인해 주세요.');
}
// ── 1차안 대표 검수 · 보낸 판 고정(12-18) ──
// 검수 대기 판은 요청 때의 마지막 판과 그 판의 손님 답(basedOn) 위에 굳힌다. 손님이 마지막 판에 의견을 보내거나 확인하면 그 판은 승인할 수 없으니(release가 409)
// 기다리거나 돌려받은 판을 함께 지운다 — 데스크에 닫을 수 없는 「대표 검수」 칸이 남지 않고, 직원은 손님 답을 반영해 새로 요청한다(카본 구현 검수 A1).
function dropStalePending(studio,request,round){if(studio.pendingDraft&&round.round===request.rounds.at(-1)?.round)delete studio.pendingDraft;}
// 장면 사본에 굳히는 칸: 손님 방(room-view.mjs draftModel)이 그리는 것 전부. 손님 언어가 한국어가 아니면 그때의 검수된 번역(tr)도 함께 둔다 —
// 보낸 뒤 장면을 고치면 번역 표의 원문이 바뀌어 옛 판의 번역을 다시 찾을 수 없다.
const SNAPSHOT_KEYS=['title','description','narration','screenText','duration','assetId','imageUrl'];
export const isSceneSnapshot=ref=>!!ref&&typeof ref==='object'&&typeof ref.title==='string';
// 글 콘티 판(script)은 손님 방이 그림을 그리지 않으므로 그림(assetId · imageUrl)을 굳히지 않는다 — 결제 전 손님 API와 미디어 주소로 장면 그림이 열리지 않게(Fable 설계 검토 CA3).
function sceneSnapshot(studio,scene,locale,kind){
  const snap={id:scene.id,revision:scene.revision};
  for(const key of SNAPSHOT_KEYS)if(scene[key]!==undefined&&scene[key]!==null&&scene[key]!==''&&!(kind==='script'&&(key==='assetId'||key==='imageUrl')))snap[key]=scene[key];
  if(typeof snap.title!=='string')snap.title='';
  if(locale&&locale!=='ko'){const tr={};for(const field of ['title','description']){const said=freshTranslation(studio.translations,`scene:${scene.id}:${field}`,scene[field],locale);if(said)tr[field]=said;}if(Object.keys(tr).length)snap.tr={...tr,locale};}
  return snap;
}
const basedOn=request=>{const last=request.rounds.at(-1);return {round:last?.round||0,feedbackAt:last?.feedbackAt||'',approvedAt:last?.approvedAt||''};};
const imagesAllowed=request=>requestPaid(request)||photoPackage(request)&&!photoSheetApproved(request);
// 보내기 · 검수 요청 · 승인이 함께 보는 앞 조건.
function draftGate(studio,request){
  if(request.status!=='confirmed')throw fail('의뢰서 확인을 먼저 끝내 주세요.',409);
  const direction=request.directionProposal;
  if(direction&&!['chosen','settled'].includes(direction.status))throw fail('방향을 먼저 정해 주세요.',409);
  // 첫 영상 판은 방향 제안이 아직 없어도 막는다 — 화면(데스크 · 작업실의 canDirect)과 같은 조건이다. 사진 상품, 이미 판을 보낸 방,
  // 방향 단계 전의 옛 길(모델 제안으로 모델을 정한 방)은 그대로 간다(12-19 검수 GA1).
  if(!direction&&!(request.rounds||[]).length&&!photoPackage(request)&&!request.modelProposal)throw fail('방향을 먼저 정해 주세요. 첫 판은 손님과 방향을 맞춘 뒤 보내요.',409);
  // 모델이 정해졌는지: 고른 방향, 또는 손님이 고르거나 받아들인 모델 · 사람 없이 · 승인한 전용 인물(castingOf).
  const modelReady=direction||castingOf(request,studio.strategy?.data?.castingSelection).agreed;
  if(!modelReady)throw fail('모델을 먼저 제안해 확인받아 주세요.',409);
}
// 보낼 판을 검사하고 장면 사본을 만든다(쓰지 않는다). 번역은 빠졌는지만 본다 — 판 번호 키로 넣는 것은 손님 판이 생길 때(releaseRound).
function draftCheck(studio,row,request,input,locale){
  draftGate(studio,request);
  const scenes=studio.scenes.filter(scene=>scene.visibility==='customer');
  if(!scenes.length)throw fail('고객에게 보이는 장면을 먼저 준비해 주세요.',409);
  const oneLine=text(input.oneLine,300)||studio.strategy?.data?.primaryPromise||'';if(!oneLine)throw fail('이 광고가 남길 한 문장을 적어 주세요.');
  // 그림이 빠진 컷이 있으면 글 콘티 판이고, 모든 컷에 장면 이미지가 있어야 제작을 시작할 수 있는 판이다.
  // 담당자는 그림이 다 붙어 있어도 글 콘티 판으로 보낼 수 있다(kind:'script'). 장면 이미지 판은 결제를 확인한 뒤에만 보낸다(사진은 첫 장 승인 전 판은 예외).
  if(input.kind!==undefined&&input.kind!=='script')throw fail('보낼 판을 확인해 주세요.');
  const kind=input.kind==='script'?'script':scenes.every(scene=>scene.assetId||scene.imageUrl)?'images':'script';
  if(kind==='images'&&!imagesAllowed(request))throw fail('결제가 확인된 뒤에 장면 이미지를 보낼 수 있어요.',409);
  const note=text(input.note,600);
  // 영어 프로젝트: 한 문장 · 메모의 영어를 함께 받고, 보낼 장면의 제목 · 설명에도 reviewed 번역이 있어야 한다(광고 문구인 내레이션 · 화면 글은 출력 언어 그대로).
  const said=inlineObject(input.translation,['oneLine','note']);
  applyInlineTranslations({translations:{}},[{key:'round:check:oneLine',source:oneLine,max:300,text:said.oneLine},{key:'round:check:note',source:note,max:600,text:said.note}],{locale,stamp:null});
  if(missingTranslations(studio,row,locale,scenes.flatMap(scene=>[`scene:${scene.id}:title`,`scene:${scene.id}:description`])).length)throw fail('보낼 장면의 제목 · 설명에 손님 언어 번역이 빠졌어요. 장면마다 번역을 넣은 뒤 보내 주세요.',409);
  // 1차안 꾸러미(12-18 룩 보드 · 가편집 소리): 그 순간의 꾸러미를 장면과 함께 사본으로 굳힌다(pulse-draft-kit.mjs). 빈 꾸러미면 칸이 없다.
  return {kind,oneLine,note,said,scenes:scenes.map(scene=>sceneSnapshot(studio,scene,locale,kind)),kit:kitSnapshot(studio,request,locale,kind)};
}
// 손님 판 하나를 더한다 — 이때 처음 손님에게 열리고 알림 · 메일(draft_ready)이 나간다. 열린 검수 대기 판은 지운다.
function releaseRound(studio,request,draft,{now,reviewer,locale,stamp}){
  const round={round:request.rounds.length+1,kind:draft.kind,oneLine:draft.oneLine,note:draft.note||'',sentAt:now,by:draft.by,reviewedAt:now,reviewedBy:reviewer,scenes:draft.scenes,...kitOfRound(draft)};
  applyInlineTranslations(studio,[{key:`round:${round.round}:oneLine`,source:round.oneLine,max:300,text:draft.said?.oneLine},{key:`round:${round.round}:note`,source:round.note,max:600,text:draft.said?.note}],{locale,stamp});
  delete studio.pendingDraft;
  studio.request={...request,rounds:[...request.rounds,round]};
}
// 손님 보기의 장면(의뢰서 프로젝트): 보낸 판의 사본(같은 장면은 가장 최근 판의 것). 사본 없는 옛 판에 든 장면만 지금 장면 카드(손님에게 보이는 것)로 둔다.
// 판에 들지 않은 장면은 「고객에게 보이기」여도 싣지 않는다 — 대표 검수 전 장면 · 그림이 손님 API로 나가지 않게.
export function sentSceneCards(studio){
  const out=new Map();
  for(const round of studio?.request?.rounds||[])for(const ref of Array.isArray(round?.scenes)?round.scenes:[]){
    if(!ref||typeof ref.id!=='string')continue;
    if(isSceneSnapshot(ref)){out.delete(ref.id);out.set(ref.id,{...ref,visibility:'customer'});continue;}
    // 판 번호가 적힌 옛 판은 그 판 그대로: 보낸 뒤 직원이 고친 장면(대표 검수 전)은 지금 카드가 아니라 장면 기록의 같은 판을 쓰고, 없으면 싣지 않는다.
    const same=card=>card?.id===ref.id&&card.visibility==='customer'&&(!Number.isInteger(ref.revision)||card.revision===ref.revision);
    const live=(studio.scenes||[]).find(same);
    const kept=live?null:(studio.history||[]).findLast(card=>card?.type==='scene'&&Number.isInteger(ref.revision)&&same(card));
    const found=live||(kept?(({type,...card})=>card)(kept):null);
    if(found){out.delete(ref.id);out.set(ref.id,found);}
  }
  return [...out.values()];
}
// 방향 안: 두세 안, 추천은 하나까지, 그림은 이 프로젝트의 이미지 자산, 견본은 영상 자산. 안 id는 보낼 때마다 새로 만든다(밀린 화면이 옛 id로 다른 안을 고르지 못하게).
function directionOptions(list,studio){
  if(!Array.isArray(list)||list.length<2||list.length>3)throw fail('방향은 두 안이나 세 안으로 보내 주세요.');
  const asset=(id,kind)=>{const found=typeof id==='string'?studio.assets.find(item=>item.id===id):null;return !privatePurpose(found)&&found?.mimeType?.startsWith(kind+'/')?found:null;};
  const options=list.map(item=>{
    if(!object(item))throw fail('방향 안을 확인해 주세요.');
    const name=text(item.name,40),sentence=text(item.sentence,160);if(!name||!sentence)throw fail('안마다 이름과 한 문장을 적어 주세요.');
    if(!Array.isArray(item.flow)||!item.flow.length||item.flow.length>4)throw fail('흐름은 안마다 한 줄에서 네 줄까지 적어 주세요.');
    const flow=item.flow.map(line=>{const at=object(line)?text(line.at,8):'',body=object(line)?text(line.text,200):'';if(!/^\d{1,2}:\d{2}$/.test(at)||!body)throw fail('흐름 줄은 「0:00 내용」 꼴로 적어 주세요.');return {at,text:body};});
    const image=asset(item.assetId,'image');if(!image)throw fail('안마다 이 프로젝트에 올린 그림을 골라 주세요.');
    const film=item.filmAssetId?asset(item.filmAssetId,'video'):null;if(item.filmAssetId&&!film)throw fail('움직임 견본은 이 프로젝트에 올린 영상이어야 해요.');
    const workId=item.workId?text(item.workId,40):'';if(workId&&!/^[a-z0-9-]+$/.test(workId))throw fail('작품 이름을 확인해 주세요.');
    return {id:randomUUID(),name,sentence,flow,why:text(item.why,300),assetId:image.id,...(film?{filmAssetId:film.id,filmNote:text(item.filmNote,80)}:{}),...(workId?{workId}:{}),recommended:item.recommended===true};
  });
  if(options.filter(item=>item.recommended).length>1)throw fail('추천은 한 안에만 표시해 주세요.');
  if(new Set(options.map(item=>item.name)).size!==options.length)throw fail('안 이름이 겹쳐요.');
  return options;
}
// 받으실 날은 KST 날짜로만 견준다(서버 시계는 UTC). 오늘부터 120일 안.
function kstDay(value,now){
  const day=typeof value==='string'?value:'',at=Date.parse(day+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||Number.isNaN(at)||new Date(at).toISOString().slice(0,10)!==day)throw fail('받으실 날을 확인해 주세요.');
  const today=new Date(Date.parse(now)+9*3600000).toISOString().slice(0,10),days=(at-Date.parse(today+'T00:00:00Z'))/86400000;
  if(days<0||days>120)throw fail('받으실 날은 오늘부터 120일 안으로 정해 주세요.');
  return day;
}
// 고르거나(손님) 정리하면(직원) 모델을 의뢰서 답과 제작 설계에 옮긴다. 모델 없는 의뢰(사람 없이 제품만)는 그대로 둔다.
// 옷 · 머리(look — 손님만 보낸다, 직원 정리는 값을 더하지 않는다): 정본은 제작 설계(castingSelection), 답은 의뢰 기록,
// proposal.look은 그때 고른 값의 기록(고른 카드 · 일지가 읽는다 — 다시 고르면 덮어쓴다). 글 콘티 전에는 손님이 고른 값이 직원이 고친 값을 덮는다.
// 모델이 필요한 방향 제안: 제안에 모델이 있고, 모델을 비워도 되는 고름이 아니며, 전용 인물로 가는 의뢰가 아니다(GC3).
const directionNeedsModel=(studio,request,proposal)=>Boolean(proposal?.modelId)&&!MODEL_OPTIONAL_CHOICES.includes(request.answers?.modelChoice)&&castingOf(request,studio.strategy?.data?.castingSelection).kind!=='persona';
// 모델 없이 정하는 방향에서도 의뢰 답에 남은 카탈로그 밖 ID(지운 모델)는 캐스팅으로 쓰이지 않게 뺀다. 첫 모델이 바뀌면 옷 · 머리도 비운다.
function withoutRemovedModels(answers){
  if(!Array.isArray(answers?.models)||answers.models.every(id=>MODEL_IDS.includes(id)))return answers;
  const models=answers.models.filter(id=>MODEL_IDS.includes(id)),out={...answers,models};
  if((models[0]||'')!==(answers.models[0]||''))for(const key of LOOK_KEYS)out[key]='';
  return out;
}
// 이 의뢰(또는 공개 초안)에 이미 있던 지운 모델 ID(앞 답 ∪ 앞서 뺀 droppedModels)만 들어온 답에서 뺀다. 처음 보는 카탈로그 밖 ID는 그대로 두어 normalizeRequestAnswers가 400으로 막는다.
// 뺀 ID가 첫 모델이었으면 그 모델에 맞춰 고른 헤어 · 옷은 새 첫 모델과 맞지 않으니 비운다(GC5). 방 안 의뢰서(request_save · request_submit)와 공개 초안(save · submit)이 함께 쓴다(GA3).
function withoutStaleInput(saved,inputAnswers){
  const pastIds=[...(Array.isArray(saved?.answers?.models)?saved.answers.models:[]),...(Array.isArray(saved?.droppedModels)?saved.droppedModels:[])];
  const stale=new Set(pastIds.filter(id=>typeof id==='string'&&!MODEL_IDS.includes(id)));
  if(!stale.size||!object(inputAnswers)||!Array.isArray(inputAnswers.models))return {incoming:inputAnswers,stale};
  const rawFirst=inputAnswers.models[0]||'',models=inputAnswers.models.filter(id=>!stale.has(id)),incoming={...inputAnswers,models};
  if((models[0]||'')!==rawFirst){incoming.hair='';incoming.outfit='';}
  return {incoming,stale};
}
// 저장된 답에서 지운 모델을 정리하고(withoutRemovedModels), 뺀 과거 ID를 앞서 기억한 것(priorDropped)과 합쳐 돌려준다(GA2).
// 담당자가 고객 재저장 없이 바로 확인하는 길에서도 지운 모델 · 그 모델의 헤어 · 옷이 제작 설계로 넘어가지 않게 한다.
export function scrubStoredAnswers(answers,priorDropped){
  const removed=Array.isArray(answers?.models)?answers.models.filter(id=>typeof id==='string'&&!MODEL_IDS.includes(id)):[];
  const prior=Array.isArray(priorDropped)?priorDropped.filter(id=>typeof id==='string'&&!MODEL_IDS.includes(id)):[];
  return {answers:removed.length?withoutRemovedModels(answers):answers,droppedModels:[...new Set([...prior,...removed])].slice(0,4)};
}
function chooseDirection(studio,request,proposal,{option,modelId,note,status,now,stamp,extra={},look={}}){
  const answers=modelId?answersWithModel(request.answers,modelId,look):withoutRemovedModels(request.answers),{look:_old,...rest}=proposal;
  // 제안에 남은 카탈로그 밖 과거 모델 ID(지운 모델)는 고른 · 정리한 방향의 모델로 남기지 않는다.
  if(!modelId&&rest.modelId&&!MODEL_IDS.includes(rest.modelId))rest.modelId='';
  studio.request={...request,answers,directionProposal:{...rest,status,chosenId:option.id,...(modelId?{modelId,look:{outfit:answers.outfit||'',hair:answers.hair||''}}:{}),answer:note,answeredAt:now,...extra}};
  // 카탈로그 모델을 고르면 전용 인물 참조를 뗀다. 모델 없이 고른 방향(사람 없이 · 전용 인물)은 붙은 인물을 그대로 둔다.
  // 제안은 의뢰 확인 뒤에만 생기므로 이 조건은 사실상 늘 참이다(전용 인물 조건은 판 3 그대로).
  if(modelId&&(request.confirmedAt||personaRefOf(studio.strategy?.data?.castingSelection?.personaRef)))studio.strategy=strategyWith(studio.strategy,{...studio.strategy.data,castingSelection:catalogCasting(studio.strategy.data?.castingSelection,modelId,look)},stamp);
  // 모델 없이 정한 방향인데 제작 설계에 지운 모델이 남아 있으면 그 모델 · 헤어 · 옷만 비워 의뢰서와 맞춘다(GA5).
  // 전용 인물 참조 · 비공개 확장 칸 · 다른 전략 칸 · 이전 판 이력은 그대로 둔다(strategyWith가 앞 판을 이력에 쌓는다).
  const wasModel=studio.strategy?.data?.castingSelection?.modelId;
  if(!modelId&&request.confirmedAt&&typeof wasModel==='string'&&wasModel&&!MODEL_IDS.includes(wasModel))studio.strategy=strategyWith(studio.strategy,{...studio.strategy.data,castingSelection:{...studio.strategy.data.castingSelection,modelId:'',hair:'',outfit:''}},stamp);
}
// 확인이 끝나면 답을 제작 설계 칸으로 옮겨 담는다(직원 도구가 그대로 쓰게). 이미 저장한 칸은 덮지 않는다.
// 제작 설계에 칸이 없는 것(무엇으로 이길지 · 참고 광고 · 드라이브 · 쓰는 법 등)은 메모 칸에 줄로 남겨 옮겨 적는 일이 없게 한다.
const CHANNEL_MAP={shorts:['instagram','tiktok','youtube'],youtube:['youtube','website'],store:['website'],screen:['offline']};
const PACKAGE_SECONDS={s15:15,s30:30,s60:60,corp:30};
const OBJECTIVE={buy:'sales',install:'sales',visit:'sales',ask:'sales',remember:'brand'};
const WIN_LABEL={story:'이야기로 여운을',impact:'한 장면의 임팩트로',laugh:'웃음으로 퍼지게',ask:'맡김'};
const END_LABEL={logo:'로고만',line:'로고 + 한 줄',info:'로고 + 안내',product:'로고 + 제품'};
// 새 의뢰서(request-draft.mjs) 화면의 이름 그대로 — 담당자가 손님이 고른 이름으로 읽는다.
const SCENE_LABEL={gallery:'콘크리트 갤러리',linen:'창가의 하얀 침구',table:'밝은 나무 식탁',bar:'밤의 바'},MUSIC_LABEL={warm:'따뜻한 연주',night:'낮은 신스',quiet:'음악 없이'};
// 마무리(11-26 세 막)의 제작 메모 줄. 손님이 마무리 화면에서 본 것과 같은 규칙 하나로 낸다(화면 request-data.mjs endShown · request-flow.mjs more의 추천 목록).
// · 사진 주문: 마지막 화면 칸이 없다. 추천대로면 첫 장을 먼저 보여 드리고 방향을 맞춘다(방향 두 안은 사진 주문에 없다 — 아래 사진 상품 409).
// · 영상 주문: 추천대로면 화면 추천 목록의 기본값(마지막 화면은 로고 + 한 줄, 문구는 담당자가 써서 미리 보여 드림). 직접이면 지금 고른 마지막 화면과,
//   로고만이 아니면 그 문구(마지막 화면을 아직 안 골랐어도 문구는 옮긴다).
// · 직접이면 머리 줄 「마무리: 직접 고름」을 둬, 고른 것이 없어도 미정과 가린다. 마무리를 고르지 않은 초안(옛 단계로 저장된 것)은 줄이 없다.
// · 「추천대로」로 돌아온 뒤의 숨은 마지막 화면 · 문구는 옮기지 않는다. 느낌 · 과감함 · 목소리 · 화면 글자는 화면 추천 목록에 「고르신 그대로」 보이므로
//   위 메모 줄(무엇으로 이길지 · 얼마나 과감하게 · 목소리 · screenCopy)이 그대로 옮긴다(request-flow.mjs recList).
// 메모 끝에 붙는다. 3,000자를 넘으면 fitNotes가 가장 긴 손님 글 줄부터 줄이므로 마무리 줄도 앞의 항목 줄도 빠지지 않는다.
export function finishLines(a){
  const photo=a.package==='photo';
  if(a.finish==='rec')return [photo?'마무리: 추천대로(사진은 첫 장을 먼저 보여 드리고 방향을 맞춤)':'마무리: 추천대로(마지막 화면은 로고 + 한 줄, 문구는 담당자가 써서 미리 보여 드림)'];
  if(a.finish!=='custom')return [];
  return ['마무리: 직접 고름',...(photo?[]:[a.endCard&&`마지막 화면: ${END_LABEL[a.endCard]}`,a.endCard!=='logo'&&a.endLine&&`마지막 화면 문구: ${a.endLine}`])].filter(Boolean);
}
const BOLD_LABEL={safe:'정석대로',twist:'조금 다르게',wild:'확 다르게'},VOICE_LABEL={narration:'내레이션',model:'모델이 직접 말함',none:'말 없이 음악과 자막'};
// 메모의 한 줄은 「항목: 값」 하나다. 손님이 쓴 글에 줄바꿈이 있으면 그 뒤가 서버가 만든 다른 줄처럼 보이므로(11-13 백엔드 검수 GA1) 줄을 나누는 공백을 빈칸 하나로 잇는다.
const oneLine=value=>String(value).replace(/\s*[^\S \t]+\s*/g,' ');
// 꼭 붙일 표시: 「해당 없어요」는 줄을 만들지 않고, 「잘 모르겠어요」는 담당자가 확인할 일로 적는다. 고지 문구는 표시 업종을 골랐을 때만 붙인다.
// 메모는 3,000자까지다. 넘으면 끝을 자르지 않고 가장 긴 줄(참고 광고 · 쓰는 법 같은 손님 글)부터 줄여 끝에 「…」를 단다 —
// 끝을 자르면 맨 뒤의 마무리 줄 · 드라이브 · 확인하는 사람 줄이 먼저 사라졌다(11-27 세 막 후속 P2). 줄마다 앞 20자(「항목: 」)는 남긴다.
// 드라이브 줄은 주소가 잘리면 공유 링크가 쓸모없어져 줄이지 않는다(GPT GA2). 자르는 자리가 이모지의 반쪽이면 그 반쪽도 뺀다(GA1).
const KEEP_WHOLE=/^드라이브: /;
const cutAt=(text,end)=>{const out=text.slice(0,end);return /[\uD800-\uDBFF]$/.test(out)?out.slice(0,-1):out;};
export const fitNotes=(rows,max=3000)=>{rows=[...rows];for(let over=rows.join('\n').length-max;over>0;over=rows.join('\n').length-max){
  const i=rows.reduce((best,row,j)=>KEEP_WHOLE.test(row)||row.length<=21||best>=0&&row.length<=rows[best].length?best:j,-1);
  if(i<0)return cutAt(rows.join('\n'),max);
  rows[i]=cutAt(rows[i],rows[i].length-Math.min(over+1,rows[i].length-20))+'…';}
  return rows.join('\n');};
const noticeLine=a=>!a.notice||a.notice==='none'?'':a.notice==='unsure'?'꼭 붙일 표시: 손님이 잘 모름 — 확인 필요':`꼭 붙일 표시: ${[NOTICE_LABEL[a.notice],a.noticeText].filter(Boolean).join(' · ')}`;
export function carryToStrategy(strategy,a,stamp){
  const data={...strategy.data},put=(key,value)=>{if(value&&(data[key]===undefined||data[key]===''||data[key]===null||Array.isArray(data[key])&&!data[key].length))data[key]=value;};
  put('product',a.name);put('audience',a.audience);put('primaryPromise',a.oneThing);put('evidence1',a.facts);
  put('desiredAction',{buy:'제품 페이지에서 사기',install:'앱 설치하기',visit:'찾아오기',ask:'문의하기',remember:'브랜드를 기억하기'}[a.action]||'');
  put('objective',OBJECTIVE[a.action]||'');put('channels',[...new Set((a.channels||[]).flatMap(id=>CHANNEL_MAP[id]||[]))]);
  put('aspectRatio',a.channels?.length>1?'multiple':{shorts:'9:16',youtube:'16:9',store:'1:1',screen:'16:9'}[a.channels?.[0]]||'');
  put('durationSeconds',PACKAGE_SECONDS[a.package]||null);put('distribution',a.paid?'paid':'');
  put('screenCopy',a.screenText);put('destinationUrl',/^https:\/\//.test(a.pageUrl||'')&&a.pageUrl.length<=1000?a.pageUrl:'');put('proposedDeadline',a.date);
  const refs=(a.refs||[]).map(ref=>[ref.url,(ref.points||[]).join(', '),ref.why].filter(Boolean).join(' — ')).filter(Boolean);
  const lines=[a.win&&`무엇으로 이길지: ${WIN_LABEL[a.win]}`,a.bold&&`얼마나 과감하게: ${BOLD_LABEL[a.bold]}`,a.voice&&`목소리: ${VOICE_LABEL[a.voice]}`,noticeLine(a),refs.length&&`참고 광고: ${refs.join(' / ')}`,a.avoidFeel&&`피할 느낌: ${a.avoidFeel}`,[...(a.avoid||[]),a.avoidNote].filter(Boolean).length&&`피할 말: ${[...(a.avoid||[]),a.avoidNote].filter(Boolean).join(', ')}`,a.models?.[1]&&`함께 고민 중인 모델: ${a.models[1]}`,a.size&&`크기: ${a.size}`,a.useNote&&`쓰는 법: ${a.useNote}`,a.driveUrl&&`드라이브: ${a.driveUrl}`,a.approver==='many'&&`여러 명이 확인${a.approverName?` · 최종 ${a.approverName}`:''}`,a.scene&&`장면: ${SCENE_LABEL[a.scene]}`,a.music&&`소리: ${MUSIC_LABEL[a.music]}`,...finishLines(a)].filter(Boolean).map(oneLine);
  put('notes',fitNotes(lines));
  // 고른 모델의 헤어는 그 모델이 제작 설계의 모델일 때만 옮긴다(헤어 1 · 2 · 3은 모델마다 다르다). 전용 인물이 붙어 있으면 카탈로그 모델을 넣지 않는다.
  const casting={...data.castingSelection};if(a.models?.[0]&&!casting.modelId&&!personaRefOf(casting.personaRef))casting.modelId=a.models[0];
  if(a.hair&&!casting.hair&&casting.modelId&&casting.modelId===a.models?.[0])casting.hair=a.hair;
  if(a.outfit&&!casting.outfit&&casting.modelId&&casting.modelId===a.models?.[0])casting.outfit=a.outfit;
  data.castingSelection=casting;
  return strategyWith(strategy,data,stamp);
}
function strategyWith(strategy,data,stamp){
  if(JSON.stringify(data)===JSON.stringify(strategy.data))return strategy;
  const history=strategy.revision>0?[...strategy.history,{revision:strategy.revision,data:strategy.data,request:strategy.request,confirmation:strategy.confirmation,updatedAt:strategy.updatedAt,author:strategy.author,authorName:strategy.authorName}].slice(-20):strategy.history;
  return {...strategy,revision:strategy.revision+1,data,history,updatedAt:stamp.at,author:stamp.author,authorName:stamp.authorName,authorId:stamp.authorId};
}
// 지운 모델을 뺀 기억(droppedModels)이 있고, 새 모델도 모델 고름(modelChoice)도 아직 없을 때만 참이다.
const modelStepOpenOf=request=>Array.isArray(request?.droppedModels)&&request.droppedModels.length>0&&!(Array.isArray(request.answers?.models)&&request.answers.models.length>0)&&!request.answers?.modelChoice;
// 자동 확인에서 온 예전 자료 메모도 직원에게 보여 줄 때 함께 바로잡는다.
export function materialNoteView(note){
  const clean=value=>typeof value==='string'?value.replace(/모았어요\s*못했어요/g,'모으지 못했어요'):value;
  return Object.fromEntries(Object.entries(note).map(([key,value])=>[key,Array.isArray(value)?value.map(clean):clean(value)]));
}
export function requestView(studio,{staff=false}={}){
  const request=studio.request;if(!request)return null;
  // paymentLog(결제 이력 — 취소 까닭 · 담당자 이름 · 크몽 주문 번호 · 실수령)는 직원만 본다. 여기서 빼지 않으면 request가 통째로 손님에게 내려간다.
  // 작업 소식(운영 조각 4)은 studio.progress에 있다(request 밖 — 앞 판 서버로 되돌려도 새지 않게, pulse-progress.mjs). 혹시 request에 같은 이름 칸이 있어도 내리지 않는다.
  // droppedModels(앞 저장에서 뺀 과거 모델 ID)는 서버 안에서만 쓰는 칸이라 어느 보기에도 내리지 않는다.
  // readSeq · readId(12-18 방 안 읽기의 번호표)도 서버 안에서만 쓴다. 읽은 결과(read)는 손님과 직원 모두 본다.
  const {notes,contact,paymentLog,progress,droppedModels:_dropped,readSeq:_readSeq,readId:_readId,...safe}=request,pendingRound=studio.pendingDraft&&typeof studio.pendingDraft==='object'?studio.pendingDraft:null;
  // modelStepOpen(GA4): 지운 모델만 있던 의뢰를 저장해 모델 칸이 비었으면, 다시 열어도 모델 단계가 보이게 불리언 하나만 내린다(뺀 ID는 내리지 않는다).
  if(modelStepOpenOf(request))safe.modelStepOpen=true;
  // make(제작 단계 자국)는 아는 칸만 내린다 — 손으로 고친 기록의 다른 칸이 보기로 새지 않게(구현 검수 1218h GC1). 저장(make_step)과 같은 정리다.
  if(object(request.make))safe.make=cleanMake(request);
  // 읽어 온 사진(read.images · logo)은 아직 의뢰서에 붙어 있는 파일만 내린다. 손님이 자료 장에서 지운 사진이 깨진 그림으로 남지 않게(설계 검토 CA7).
  if(safe.read&&typeof safe.read==='object'){const ids=new Set((safe.files||[]).map(file=>file.id));safe.read={...safe.read,images:(Array.isArray(safe.read.images)?safe.read.images:[]).filter(id=>ids.has(id)),logo:ids.has(safe.read.logo)?safe.read.logo:''};}
  // 진단서의 담당자 이름(by)은 손님 보기에 내리지 않는다(CC5).
  if(!staff&&safe.auditCard&&typeof safe.auditCard==='object'){const {by:_by,coreHash:_core,...card}=safe.auditCard;safe.auditCard=card;}
  // 담당자가 고친 메일 주소 · 끈 사실은 손님 보기에 내리지 않는다(고객 방은 초대 링크를 가진 누구나 연다).
  // paymentFlow는 직원 보기에도 둔다 — 직원 화면의 결제 줄 · 글 콘티 판 고르기 · 의견 다시 묶기는 이 서버에서만 켠다(화면 묶음이 서버보다 먼저 나가도 옛 서버에 모르는 칸을 보내지 않게).
  // castingLooks(2026-11-10 옷 · 머리 고르기): 이 서버가 방향 고르기의 옷 · 머리(answer_direction outfit · hair)를 안다 — 화면은 이것이 있을 때만 그 줄을 그리고 칸을 보낸다.
  // messagePhotos(운영 조각 8-B): 이 서버가 문의 사진(POST /pulse/api/studio/message-photo · support의 photos)을 받는다 — 손님 화면은 이것이 있을 때만 「사진 붙이기」를 그린다.
  // modelProposalLooks(2026-11-12 사진 상품): 이 서버가 모델 답(answer_model)의 outfit · hair를 안다 — 화면은 이것이 있을 때만 모델 제안 카드에 그 줄을 그리고 칸을 보낸다.
  // paymentLedger: 이 서버가 결제 이력을 쌓고 payment_confirm의 amount · channel · net을 안다 — 직원 화면은 이것이 있을 때만 그 칸을 보낸다.
  // progressFeed: 이 서버가 작업 소식(progress_save · progress_post · progress_withdraw, 그림 올리기의 x-studio-purpose: progress)을 안다 — 직원 화면은 이것이 있을 때만 「소식 올리기」를 그린다.
  // makeSteps(12-18): 이 서버가 제작 세부 단계(make_step, 소식의 step, 소식 클립)를 안다 — 직원 화면은 이것이 있을 때만 「제작 단계」 칸 · 세부 단계 고르기 · 클립 붙이기를 그린다(Fable 설계 검수 CA2).
  // dueChange: 이 서버가 받으실 날 고치기(due_change)를 안다 — 직원 화면은 이것이 있을 때만 「받으실 날 고치기」를 그린다.
  // paymentGuide(12-03 결제 카드): 이 서버가 결제 안내를 결제 상태의 칸(payment_request의 guide · translation, payment_confirm의 paidOn)으로 받고 손님 보기에 요청 상태의 안내를 내린다.
  // 직원 화면은 이것이 있을 때만 안내 칸 · 입금한 날 칸을 보내고(없으면 옛 결제 창 그대로), 손님 화면은 이것이 없으면(옛 서버) 옛 「나눈 말」 안내 글을 그대로 둔다.
  // paymentAmounts(결제 확인 설계 검토 ③-4): 이번 결제 차례(마지막 결제 확인 뒤)에 요청한 금액이 둘 이상이면 그 금액들을 요청한 차례대로 직원 보기에만 내린다.
  // 직원 확인 창은 이것이 있으면 받은 금액 칸을 마지막 요청 금액으로 채우지 않고 안내한 금액들을 보여, 손님이 실제로 보낸 금액을 담당자가 적게 한다.
  // draftKit(12-18 룩 보드 · 가편집): 이 서버가 1차안 꾸러미(draft_kit_save)를 안다 — 직원 화면은 이것이 있을 때만 꾸러미 칸을 그린다. 꾸러미 자체는 studio.draftKit(직원 보기)에 있다.
  // draftNotify(12-19): 대표가 올린 판을 본인 휴대폰 알림으로 받아 나중에 검수하기(draft_submit의 notify)를 이 서버가 안다 — 화면은 이것이 있을 때만 그 단추를 둔다.
  if(staff){const amounts=[...payCycle(request).amounts];return {...safe,...(pendingRound?{pendingRound}:{}),draftReview:true,draftNotify:true,draftKit:true,notes:(notes||[]).map(materialNoteView),contact:contact||null,paymentLog:paymentLogOf(request),progress:progressOf(studio),paymentFlow:true,castingLooks:true,modelProposalLooks:true,paymentLedger:true,progressFeed:true,makeSteps:true,dueChange:true,messagePhotos:true,paymentGuide:true,kmongPrepaid:true,auditCards:true,...(amounts.length>1?{paymentAmounts:amounts}:{})};}
  // 결제는 상태 · 때 · 값 · 받으실 날 · 받으실 날을 고친 때만 내린다(크몽 주문 번호 · 취소 사유 · 담당자 이름은 직원만).
  // 결제 안내(guide — 받는 계좌)는 요청 상태일 때만 내린다. 거두거나 확인하면 저장본에 남아도 손님 결제 카드에서 사라진다(12-03 서버 검수 GB1).
  // 크몽 결제(12-07 Track 1): 확인한 크몽 결제는 받은 곳 · 선결제 · 크몽 주문 번호만 더 내린다 — 손님 방이 「크몽 결제 확인됨」을 띄우고 계좌 · 다른 금액 안내를 띄우지 않게.
  // 실수령(net) · 입금 메모(ref) · 결제 안내 원문 · 담당자 이름은 그대로 직원만 본다.
  if(safe.payment){const {status,requestedAt,confirmedAt,cancelledAt,amount,dueDate,dueChangedAt,guide,channel,prepaid,kmongOrderNo,kmongExplicit}=safe.payment,kmong=kmongPaidRequest(request);safe.payment={status,...(requestedAt?{requestedAt}:{}),...(confirmedAt?{confirmedAt}:{}),...(cancelledAt?{cancelledAt}:{}),...(amount?{amount}:{}),...(dueDate?{dueDate}:{}),...(dueChangedAt?{dueChangedAt}:{}),...(status==='requested'&&typeof guide==='string'&&guide?{guide}:{}),...(kmong?{channel:'kmong',...(prepaid===true?{prepaid:true}:{}),...(kmongExplicit===true||!(prepaid===true||kmongOrderNo)?{kmongExplicit:true}:{}),...(typeof kmongOrderNo==='string'&&/^[0-9A-Za-z-]{4,40}$/.test(kmongOrderNo)?{kmongOrderNo}:{})}:{})};}
  // 입금 알림(12-24): 열린 결제 요청일 때만 때와 지금 안내에 대한 것인지를 내린다. 직원 보기에는 목록이 studio.payNotices로 간다(pulse-studio.mjs view).
  // paymentNotice: 이 서버가 입금 알림(payment_notice)을 안다 — 화면은 이것이 있을 때만 「입금했어요」 단추를 그린다.
  const notice=safe.payment?customerPayNotice(studio):null;if(notice)safe.payment.notice=notice;
  // paymentTrail(운영 조각 2 · 11-11): 일지의 결제 줄 — 다시 요청해도 앞 요청 · 취소 줄이 남게 이력에서 만든다.
  // 허용 목록으로 종류 · 때 · 값 · (확인 줄의) 받으실 날만 담는다. 담당자 이름 · 크몽 주문 번호 · 취소 까닭 · 받은 곳 · 실수령은 내리지 않는다.
  // 결제가 한 번도 없었으면 싣지 않는다. 옛 서버에는 이 칸이 없어 화면이 payment의 때로 대신 그린다(room-view.mjs journalModel).
  // 때를 읽을 수 없는 줄(빈 값 · 깨진 값)은 내리지 않는다(카본 끝판 검수 A1).
  // 받으실 날 고침 줄(due_changed)은 종류 · 때 · 새 날 · 앞 날 · 까닭(정해 둔 넷)만 — 담당자 메모는 내리지 않는다. 새 날을 읽을 수 없는 줄은 뺀다.
  const trail=paymentLogOf(request).filter(entry=>PAYMENT_TRAIL_KINDS.includes(entry?.kind)&&typeof entry.at==='string'&&Number.isFinite(Date.parse(entry.at))&&(entry.kind!=='due_changed'||realDay(entry.dueDate))).map(entry=>entry.kind==='due_changed'
    ?{kind:entry.kind,at:entry.at,dueDate:entry.dueDate,...(realDay(entry.from)?{from:entry.from}:{}),...(DUE_REASONS.includes(entry.reason)?{reason:entry.reason}:{})}
    :{kind:entry.kind,at:entry.at,...(paymentAmount(entry.amount)?{amount:entry.amount}:{}),...(entry.kind==='confirmed'&&typeof entry.dueDate==='string'&&entry.dueDate?{dueDate:entry.dueDate}:{}),...(entry.kind==='requested'&&entry.revised===true?{revised:true}:{})});
  // paymentFlow: 이 서버가 결제 상태와 제작 시작 동의(terms)를 안다 — 화면은 이것이 있을 때만 terms를 보낸다(서버보다 화면 묶음이 먼저 나가도 승인이 막히지 않게).
  // 작업 소식: 올린 것만 {id, at, stage?, text, assets}로(pulse-progress.mjs progressCustomerView) request.progress 자리에 싣는다. 하나도 없으면 칸을 싣지 않는다.
  // 1차안 대표 검수(12-18): 검수 대기 판(studio.pendingDraft)은 직원 보기에만 pendingRound로 싣는다. 판을 승인한 대표 이름(reviewedBy)도 손님 보기에 내리지 않는다.
  if(Array.isArray(safe.rounds))safe.rounds=safe.rounds.map(round=>{if(!round||typeof round!=='object')return round;const {reviewedBy:_reviewer,...rest}=round;return rest;});
  const shown=progressCustomerView(studio);
  // 결제 줄의 revised: 열린 요청의 안내를 고쳐 다시 보낸 줄(일지가 「결제 안내를 고쳤어요」로 읽는다).
  return {...safe,...(trail.length?{paymentTrail:trail}:{}),...(shown.length?{progress:shown}:{}),paymentFlow:true,castingLooks:true,modelProposalLooks:true,messagePhotos:true,paymentGuide:true,paymentNotice:true};
}
