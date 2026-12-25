// 홈페이지 문의 답장 초안(2026-12-12) — 순수 함수만 둔다(네트워크, 파일, 모델 호출 없음).
//   묶기: 워크스페이스 문의 접수(GET /api/website-inquiries)에서 답이 필요한 행을 골라 같은 메일 주소끼리 한 묶음으로 둔다.
//   맥락: 그 묶음이 어느 화면에서 무엇을 냈는지와 그 화면이 약속한 사실(아래 사실표)을 모은다. 손님에게 어디서 봤는지 묻지 않는다.
//   카드: 운영 승인함에 올릴 글(찾은 맥락, 보낼 제목, 보낼 본문, 한국어 뜻)과 지문을 만든다.
// 개인정보: 메일 주소는 카드, 모델 입력, 원장 어디에도 싣지 않는다. 이름은 등록 양식의 이름 칸 값과 자기소개 꼴(「저는 ○○입니다」 등)에서
//   찾아 모델 입력에서 가리고, 그 이름이 든 초안은 올리지 않는다(자유글 속 모든 이름을 다 찾지는 못한다). 묶음 열쇠는 주소의 해시다.
//   개인정보 요청이나 그렇게 보이는 글이 있는 분께는 자동 초안을 쓰지 않는다(사람이 맡는다). 공개 저장소에는 코드만 있다.
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const 가림모듈 = () => require('../lib/워크스페이스승인동기.js');
/** 승인함 동기화가 카드에 거는 것과 같은 가림(메일, 전화, 주소 쿼리, 비밀값) */
export const 가림 = (s) => 가림모듈().마스킹글(s);
/** 승인함 카드 상세에 보일 모습(가림, 줄바꿈 맞춤, 제어 문자 뺌). 밖으로 나갈 제목과 본문은 이 모습과 같아야 한다(보신 글 그대로 나가게) */
export const 상세모습 = (s) => 가림모듈().상세모습(s);

export const 종류 = 'inquiry-reply';
export const 승인글 = '이대로 보내기';
export const 거절글 = '보내지 않기';
import {inquiryLanguage,replyProblem,internalCheck,registrationQuestion,inquiryKind,isShopSheet,sheetRightsRequest} from '../../docs/마케팅/온라인마케팅지도/engagement/company/inquiry-routing.mjs';
export const 화면글최대 = 4500;
export const 본문최대 = 3000;
export const 제목머리 = '[SYNK] ';
export const 답할상태 = Object.freeze(['new', 'reviewing']);
const 빼는분류 = new Set(['test', 'privacy', 'solio-app']);
const 시간ms = 3_600_000;

export const 주소열쇠 = (email) => String(email || '').trim().toLowerCase();
const 주소해시 = (email) => crypto.createHash('sha256').update(주소열쇠(email)).digest('hex').slice(0, 24);
export const 묶음열쇠 = (email) => `inq:${주소해시(email)}`;
/** 시험 카드의 묶음 열쇠. 같은 주소의 실제 카드를 승인함에서 밀어내지 않게 따로 둔다(12-12 GPT GA16) */
export const 시험묶음열쇠 = (email) => `inqt:${주소해시(email)}`;
// 접수 시각은 읽을 수 있는 첫 값을 쓴다(createdAt이 깨졌으면 submittedAt, 그다음 importedAt). 모두 못 읽으면 0이고, 기다린 시간과 맥락의 접수 시각은
// 모르는 것으로 같게 다룬다(기다린 차례와 모델에 주는 접수 시각이 어긋나지 않게, 12회차 GPT). 숫자 밀리초 시각도 읽는다(시각읽기와 같게, 12회차 카본 F)
const 시각값 = (row) => {
  for (const v of [row?.createdAt, row?.submittedAt, row?.importedAt]) {
    const ms = typeof v === 'number' ? v : Date.parse(typeof v === 'string' ? v : '');
    if (Number.isFinite(ms) && ms > 0 && ms <= 8.64e15) return ms;
  }
  return 0;
};
// 손님 글은 NFC로 맞춘 뒤 본다. 맥에서 복사한 글처럼 자모를 풀어 쓴(NFD) 한글도 같은 글자로 읽어 이름 칸, 첫 줄, 캐스팅북 기본 문장, 말 짐작이
// 어긋나지 않게 한다(12회차 카본 F)
// 줄바꿈은 CR, LF와 함께 유니코드 줄 구분자(U+2028, U+2029)와 NEL, 세로 탭, 쪽 넘김도 LF 하나로 맞춘다. 「이름: 김서연\u2028관심: 한국어」처럼
// 한 줄로 읽혀 이름 칸을 찾지 못하고 모델 입력에 이름이 남지 않게 한다(13회차 GPT)
export const 손님글 = (message) => String(message || '').normalize('NFC').replace(/\r\n?|[\u2028\u2029\u0085\u000b\u000c]/gu, '\n');
const 첫줄 = (row) => 손님글(row?.message).split(/\r?\n/)[0].trim();
export const 견적상품 = (row) => {
  const title = 첫줄(row);
  if (['[한글 이름 선물 견적]', '[Hangul name gift quote]'].includes(title)) return 'name';
  if (['[호텔 프런트 교육 견적]', '[Hotel front desk training quote]'].includes(title)) return 'hotel';
  return '';
};
const 시험행인가 = (row) => internalCheck(row||{});
/**
 * 사장님이 synk.im/ai/owners/sheet/ 에서 가게 한 장을 적어 「오늘 세 가지」를 부탁한 문의인가(2026-12-24). 화면이 첫 줄에 이 표시를 붙이고, 아래에는
 * packages/shop-sheet의 줄(「가게 이름: …」)을 싣는다. 알아보는 규칙은 회사 서버와 함께 쓰는 inquiry-routing.mjs에 있다. 기능 점검 문의는 점검 표식 다음 줄에 붙이면 시험 회차가 같은 길을 돈다. 쓰는 기준은 세가지.mjs에 있다
 */
export const 세가지표시 = '[오늘 세 가지]';
export const 세가지행인가 = (row) => isShopSheet(row?.message);

// 권리 요청(개인정보 삭제, 열람, 동의 철회, 수신 거부)으로 보이는 글. 문의 접수 분류기(website-inquiry-service.mjs rightsHint)는 한국어만 보므로
// 영어, 몽골어, 러시아어를 더한 넓은 거름을 한 번 더 건다. 잘못 걸려도 사람이 맡을 뿐이다
const 권리식들 = Object.freeze([
  [/(?:정보|연락처|이메일|메일|전화|번호|이름|주소|동의|계정|회원|등록|기록)/u, /(?:삭제|지워|지우|철회|파기|열람|탈퇴|수신\s*거부|정정|수정|사본|내려받)/u],
  // 하는 말은 줄기로 본다(deleted, removed, withdrawn, corrected처럼 꼴이 바뀐 말과 수동태도 잡게, 12-14 GPT GE1).
  // 「correct」는 고친다는 말의 꼴만 보고 부사 correctly는 보지 않는다(「does not play correctly」, 11회차 GPT). 「access」는 내 정보를 볼 때만 본다
  // (「access more information about the course」 같은 말을 잡지 않게)
  [/\b(?:data|information|info|personal|consent|details|registrations?|profiles?|records?)\b/i,
    /\b(?:delet\w*|eras\w*|withdr[ae]w\w*|remov\w*|access\w*(?=\W+(?:\w+\W+){0,2}?(?:my|our)\b)|cop(?:y|ies|ied|ying)|export\w*|correct(?:s|ed|ing|ion|ions)?|rectif\w*)\b/i],
  [/(?:мэдээл|имэйл|и-мэйл|бүртгэл|дугаар|утас|хаяг|нэр|зөвшөөр)/iu, /(?:устга|арилга|цуцла|татгалз|засуул|засах|харуул|хуулбар)/iu],
  [/(?:данн|информац|почт|аккаунт|соглас|регистрац|телефон|номер|адрес|имя)/iu, /(?:удали|удален|удалит|отозв|отпис|стере|исправ|доступ|копи)/iu],
]);
// 메일 주소, 계정, 전화, 이름 같은 연락 자리는 「내」 것을 지우거나 고치라는 말이 가까이(네 낱말 안) 있을 때만 권리 요청으로 본다. 같은 글에 낱말이
// 따로 있기만 한 기능 문의(「access my account」, 「the video does not play correctly on my phone」)는 자동 초안 대상으로 둔다(11회차 GPT)
const 영어연락자리식 = /\b(?:delet\w*|eras\w*|withdr[ae]w\w*|remov\w*|correct(?:s|ed|ing|ion|ions)?|rectif\w*)\W+(?:\w+\W+){0,4}?(?:my|our)\s+(?:e-?mail|account|phone|number|address|name|contact)|\b(?:my|our)\s+(?:e-?mail|account|phone|number|address|name|contact)\w*\W+(?:\w+\W+){0,4}?(?:delet\w*|eras\w*|withdr[ae]w\w*|remov\w*|correct(?:s|ed|ing|ion|ions)?|rectif\w*)\b/i;
// 수신 중단 말(12-13 GPT GB10): 대상 낱말(정보, 이메일 등)이 없어도 이 말만으로 권리 요청으로 본다. 목록 밖 표현은 승인하실 때 맥락으로 거른다(한계).
// 「stop sending emails to this address」처럼 me가 없는 말과 unsubscribed, opted out 같은 꼴도 잡는다(11회차 GPT)
export const 수신중단식 = /\b(?:remove me from|take me off|stop (?:e-?mailing|sending|contacting|messaging|texting|mailing)\b|(?:do not|don'?t|never) (?:e-?mail|contact|message|text|send) me|no (?:more|further) (?:e-?mails?|messages?|newsletters?)|take my (?:e-?mail(?: address)?|address|name|details|number) off|(?:no longer|do not|don'?t) (?:want|wish) to hear from|unsubscrib\w*|opt(?:ed|ing|s)?[- ]?out\b|(?:don'?t|do not|no longer) (?:want|wish) to (?:receive|get) (?:any )?(?:more )?(?:e-?mails?|messages?|newsletters?))\b|수신\s*거부|(?:이메일|메일|문자|연락)\s*(?:은|을|를|도)?\s*(?:더\s*(?:이상|는)\s*)?(?:그만|보내지\s*(?:마|말)|하지\s*(?:마|말)|사절)|(?:이메일|메일|문자|연락|소식)\s*(?:은|을|를|도)?\s*(?:더\s*(?:이상|는)\s*)?(?:받고\s*싶지\s*않|받기\s*싫|안\s*받고\s*싶|받지\s*않겠)|그만\s*(?:보내|연락)|жагсаалтаас\s+хас|битгий\s+(?:илгээ|холбогд|бич)|отпи[сш]|не\s+(?:пишите|присылайте|отправляйте)\s+мне|удалите\s+меня/iu;
// 홈페이지가 미리 채우는 호텔 견적 첫 두 줄에서 요금 정정만 업무 동작이다.
// 원문과 별도 권리 판정은 보존하고, 뒤에 적은 요청과 '정보' 등의 대상은 그대로 검사한다.
const 호텔기본문장 = [
  ["[호텔 프런트 교육 견적] 호텔 한 지점 프런트팀의 미니바 요금 정정과 공항버스 안내 두 실습 유료 교육에 대한 무료 견적을 요청합니다. 교육 진행은 2027년 2월부터 희망하며, 직원과 고객 정보는 본문에 적지 않고 아래에 예산과 희망 구매 시기만 남깁니다.", '미니바 요금 정정', '미니바 요금'],
  ["[Hotel front desk training quote] I would like a free quote for paid front desk training for one hotel branch covering two practice exercises in minibar billing corrections and airport bus guidance from February 2027 onward. I am leaving out staff and guest details and sharing only our budget and purchase timing below.", 'minibar billing corrections', 'minibar billing'],
];
function 권리행동글(text) {
  const start = text.trimStart();
  for (const [prefix, action, label] of 호텔기본문장) {
    if (start === prefix || start.startsWith(prefix+' ')) return text.replace(action, label);
  }
  return text;
}
export const 권리요청의심 = (message) => {
  // 줄바꿈과 겹친 빈칸은 한 칸으로 본다(「stop emailing⏎me」도 한 줄로 쓴 것과 같게, 12-13 GPT GD5).
  // 휴대폰이 넣는 둥근 작은따옴표(don’t)는 곧은 따옴표로 본다(12-13 카본 D4)
  // 글자는 NFC로 맞춘다(자모로 풀어 쓴 「개인정보」도 같은 말로 읽게, 이름 찾기와 모델 입력과 같은 꼴, 12회차 GPT)
  const 글 = String(message || '').normalize('NFC').replace(/\s+/gu, ' ').replace(/[‘’ʼ]/gu, "'");
  return /\b(?:GDPR|CCPA|unsubscribe|opt[- ]?out|right to be forgotten)\b|개인\s*정보|personal\s+data|хувийн\s+мэдээлэл|персональн/iu.test(글)
    || 수신중단식.test(글)
    || 영어연락자리식.test(글)
    || 권리식들.some(([무엇, 하기]) => 무엇.test(글) && 하기.test(권리행동글(글)));
};
// 가게 한 장에는 「가게 이름」 줄과 운영 조건의 「당일 취소」, 「수정 2회」가 늘 함께 있어 위의 낱말 거름과 문의 접수의 확인 대기(rightsHint)에 거의 다 걸린다.
// 그래서 이 글에서는 우리에게 내 정보를 지워 달라거나 메일을 그만 보내라고 하는 문장만 권리 요청으로 본다(2026-12-24, 규칙은 inquiry-routing.mjs의 sheetRightsRequest). 가게가 제 손님께 두는 규정
// (「늦은 밤 연락은 사절」, 「개인정보는 예약이 끝나면 지웁니다」)은 넘긴다. 놓친 말은 초안 지시 13번과 승인하는 사람이 한 번 더 본다
/** 개인정보 요청(확정 또는 확인 대기)이거나 그렇게 보이는 행. 이런 행이 하나라도 있는 분께는 자동 초안을 쓰지 않고 그 글을 모델에 넘기지 않는다 */
export const 권리행인가 = (row) => row?.classification?.category === 'privacy'
  || (세가지행인가(row) ? sheetRightsRequest(row?.message) : Boolean(row?.classification?.reviewNeeded) || 권리요청의심(row?.message));

// 사전예약 등록(앱 출시 소식, AI 매뉴얼 시즌 1)은 이메일만 모으고 답장하지 않는다(12-14 유호님 「단순한 사전예약 이메일 수집만 하고 따로 답변은 하지마.
// 앞으로 사전예약 문의가 많이와도 똑같이 대응 해」). 서버가 대기 명단으로 세지 않은 등록(양식이 다르거나 다시 낸 등록)과 문의 유형이 달라 첫 줄 표식만 맞는
// 행도 빼되, 「궁금한 점」에 질문을 적은 등록에는 지금처럼 초안을 쓴다(12-14 유호님 「질문엔 초안 유지」, 「18회차 열어」). 뺀 등록은 같은 분의 다른 질문에
// 답할 때 지난 기록으로 싣는다
const 사전예약상품 = new Set(['app-reserve', 'ai-manual-season1']);
const 사전예약표식 = Object.freeze(['[SYNK 사전예약]', '[AI 매뉴얼 시즌 1 사전예약]']);
export const 사전예약행인가 = (row) => 사전예약상품.has(row?.registration?.productId) || 사전예약표식.includes(첫줄(row));
/**
 * 사전예약 등록에 질문이 있는가. 회사 서버가 읽은 hasNote(website-inquiry-registration.mjs)가 참이면 따르고, 서버가 등록으로 읽지 못한 행이나 풀어 쓴
 * 글자, 유니코드 줄 구분자 때문에 서버가 놓친 질문도 서버와 같은 규칙으로 글에서 직접 읽는다. 「궁금한 점:」 뒤에 글이 있거나, 그 줄 다음에 「들어온 곳」이나
 * 「다시 등록」 줄이 오기 전에 글이 있으면 질문이다
 */
export function 사전예약질문인가(row) {
  return registrationQuestion(row||{});
}

/**
 * 답장이 필요한 행인가. 24시간 미응답 경보(cs-triage pending)와 같은 거름(새 문의 또는 확인 중, 기능 점검 아님, 솔리오 앱 글 아님,
 * 사전예약 대기 명단만인 등록 아님)에 개인정보 요청(확인 대기 포함)과 메일 주소 없는 행, 질문 없는 사전예약 등록(위)을 더 뺀다. 개인정보 요청은 실제 처리가 따라야 해서 사람이 맡는다.
 */
export function 답할행인가(row) {
  if (!row || typeof row !== 'object' || typeof row.id !== 'string' || !row.id) return false;
  if (!답할상태.includes(row.status) || !주소열쇠(row.email).includes('@')) return false;
  if (시험행인가(row) || 빼는분류.has(row.classification?.category) || 권리행인가(row)) return false;
  if (사전예약행인가(row) && !사전예약질문인가(row)) return false;
  return !row.registration?.waitlistOnly;
}

/**
 * 같은 메일 주소끼리 묶는다 → [{ refId, rows(답할 행, 오래된 순), later(이번에 미룬 답할 행), history(그 주소의 다른 행), oldestAt, test }] 오래 기다린 묶음부터.
 *   개인정보 요청이 있는 주소(지난 것 포함)는 묶지 않는다. history에는 기능 점검과 솔리오 앱 글을 넣지 않는다(모델에 넘기는 자료다).
 * 시험행을 주면 그 기능 점검 행 하나만 답할 행으로 본다(시험 회차 전용, 따로 둔 열쇠, 승인해도 메일을 보내지 않는다).
 * 견적 답장은 본문에 금액이 있으면 멈추고(inquiry-quote.mjs checkBaseReply) 가게 한 장의 답에는 가게 값이 들어간다. 둘이 함께 왔으면 먼저 온 쪽만
 * 묶고, 그 답이 나간 다음 회차에 나머지를 묶는다. 미룬 행은 history에 싣지 않고 발송을 지켜볼 범위(watch)에만 둔다(2026-12-24).
 * 거절된(refId, rows)은 그 행들로 쓴 답을 「보내지 않기」 하셨는지 알려 준다. 먼저 온 쪽을 보내지 않기로 하셨으면 미룬 쪽을 묶는다. 그 답이 나가기를
 * 기다리면 미룬 문의가 영영 묻힌다(2026-12-25 깨 보기)
 */
export function 묶기(items, { 시험행 = '', 거절된 = null } = {}) {
  const 주소별 = new Map();
  for (const row of Array.isArray(items) ? items : []) {
    const k = 주소열쇠(row?.email);
    if (!k.includes('@')) continue;
    if (!주소별.has(k)) 주소별.set(k, []);
    주소별.get(k).push(row);
  }
  const 묶음들 = [];
  for (const [k, 행들] of 주소별) {
    // 번호(id)를 읽을 수 없는 행이 있는 주소는 묶지 않는다. 그 행이 개인정보 요청인지 거르기 전에 빠지거나, 발송을 지켜볼 범위를 정하지 못한 채
    // 자동 초안이 나가지 않게 한다(사람이 맡는다, 12회차 GPT)
    if (행들.some((r) => typeof r?.id !== 'string' || !r.id)) continue;
    // 접수 시각을 읽지 못한 행은 뒤로 보낸다. 0으로 앞에 세우면 가장 오래된 행처럼 보여 그 묶음이 기다린 시간이 0이 된다(13회차 GPT)
    행들.sort((a, b) => (시각값(a) || Infinity) - (시각값(b) || Infinity) || a.id.localeCompare(b.id));
    // 시험 회차는 그 기능 점검 행만 본다. 시험에 쓰는 회사 메일 주소로 전에 넣은 다른 시험 글이 권리 요청 꼴이면 새 시험까지 멈췄다(12-23)
    if ((시험행 ? 행들.filter((r) => r.id === 시험행) : 행들).some(권리행인가)) continue;
    const 답할 = 시험행
      ? 행들.filter((r) => r.id === 시험행 && 답할상태.includes(r.status) && 시험행인가(r))
      : 행들.filter((r) => 답할행인가(r));
    if (!답할.length) continue;
    const 답할id = new Set(답할.map((r) => r.id));
    // 시험 회차는 기능 점검 행 하나만 본다(같은 주소의 실제 문의를 모델에 넘기지 않게, 12-12 GPT GB4)
    const history = 시험행 ? [] : 행들.filter((r) => !답할id.has(r.id) && !시험행인가(r) && r.classification?.category !== 'solio-app');
    // 발송을 지켜볼 범위는 모델에 싣는 기록(history)과 따로 그 주소의 모든 문의다. 기능 점검 행이나 솔리오 글로 사람이 보낸 답장도 읽지 못한 초안이
    // 그 위에 나가지 않게 한다(12-14 Fable 설계 검토 4-2). 시험 회차는 기능 점검 행만 본다
    const watch = 시험행 ? 답할.map((r) => r.id) : 행들.map((r) => r.id);
    const refId = 시험행 ? 시험묶음열쇠(k) : 묶음열쇠(k);
    const 먼저 = 답할.find((r) => 견적상품(r) || 세가지행인가(r));
    const 미룰 = 답할.some(견적상품) && 답할.some(세가지행인가) ? (세가지행인가(먼저) ? 견적상품 : 세가지행인가) : () => false;
    let rows = 답할.filter((r) => !미룰(r)); let later = 답할.filter((r) => 미룰(r));
    if (later.length && 거절된?.(refId, rows) && !거절된(refId, later)) { rows = later; later = []; }
    묶음들.push({ refId, rows, later, history, watch, oldestAt: 시각값(rows[0]), test: Boolean(시험행) });
  }
  // 접수 시각을 읽지 못한 묶음(oldestAt 0)은 오래 기다린 묶음보다 뒤에 둔다(13회차 GPT)
  return 묶음들.sort((a, b) => (a.oldestAt || Infinity) - (b.oldestAt || Infinity) || a.refId.localeCompare(b.refId));
}
/** 묶음의 발송을 지켜볼 문의 id(그 주소의 모든 문의). watch가 없는 묶음은 답할 문의와 기록으로 본다 */
export const 감시id = (g) => (Array.isArray(g?.watch) ? [...g.watch] : [...(g?.rows || []), ...(g?.history || [])].map((r) => r.id));

/** 행 내용 지문: 초안을 쓸 때 본 글, 유형, 분류, 등록. 승인 뒤 이것이 바뀐 행이 있으면 보내지 않고 다시 쓴다(상태와 영업 기록 칸은 보지 않는다) */
export function 행지문(r) {
  const c = r?.classification || {}, g = r?.registration || null;
  // 모델 맥락에 싣는 분류 이름과 들어온 곳도 넣는다(그것만 바뀐 행도 승인 뒤 보내지 않고 다시 쓰게, 12-13 GPT GD7)
  const 값 = JSON.stringify([주소열쇠(r?.email), String(r?.message || ''), String(r?.type || ''), c.category || '', c.label || '', Boolean(c.reviewNeeded), Boolean(c.isTest),
    g ? [g.productId || '', g.label || '', g.source || '', Boolean(g.waitlistOnly), Boolean(g.resubmitted), g.language || ''] : null]);
  return crypto.createHash('sha256').update(값).digest('hex').slice(0, 24);
}
/**
 * 행 글 지문: 주소, 글, 유형, 등록만(분류는 뺀다). 보낸 답장이 그 행에 답한 것으로 보는 잣대다. 보낸 뒤 손님 글이나 주소가 바뀐 행은
 * 답한 것으로 덧씌우지 않고 다시 답할 문의로 본다. 분류만 바뀐 행은 그대로 답한 것으로 본다(분류기만 다시 돌아 같은 분께 두 통이 가지 않게, 12-12 GPT GA4)
 */
export function 행글지문(r) {
  const g = r?.registration || null;
  const 값 = JSON.stringify([주소열쇠(r?.email), String(r?.message || ''), String(r?.type || ''),
    g ? [g.productId || '', g.label || '', Boolean(g.waitlistOnly), Boolean(g.resubmitted), g.language || ''] : null]);
  return crypto.createHash('sha256').update(값).digest('hex').slice(0, 24);
}

/** 묶음 서명: 답할 행 id들. 새 문의가 더 들어오면 바뀌어 새 초안을 쓴다(분류 갱신 같은 revision 변화로는 바뀌지 않는다) */
export const 묶음서명 = (group) => group.rows.map((r) => r.id).sort().join(',');
// 접수 시각을 읽지 못한 묶음(oldestAt 0)은 기다린 시간을 0으로 둔다(1970년부터 기다린 것으로 세지 않게, 12회차 GPT)
export const 기다린시간 = (group, now) => (group.oldestAt ? Math.max(0, Math.floor((now - group.oldestAt) / 시간ms)) : 0);
export const 기다린날 = (group, now) => Math.floor(기다린시간(group, now) / 24);
/** 보낼 행: 답할 행 중 가장 최근 것(문의 접수의 직접 메일 보내기가 이 행에 보낸 기록을 남긴다) */
export const 대표행 = (rows) => [...rows].sort((a, b) => 시각값(b) - 시각값(a) || b.id.localeCompare(a.id))[0] || null;

// 이름 찾기: 등록 양식의 이름 칸과 이름을 밝히는 자기소개 꼴만 본다(자유글 속 모든 이름을 찾지는 못한다).
// 「저는 유학생입니다」, 「I am Mongolian」처럼 신분, 직업, 국적을 밝히는 말은 이름으로 잡지 않는다(모델 입력에서 가려 맥락을 잃지 않게, 12-12 카본 B1)
const 이름칸식 = /^\s*(?:이름|성함|Name|Full name|Нэр|Овог нэр|Имя)\s*[:：]\s*(.+?)\s*$/i;
const 성씨들 = new Set([...'김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반라왕금옥육인맹제모탁국어은편용예경봉사부가복태목형피두감음빈동온호범좌팽승간상갈단견당']);
// 이름 칸에 칸 이름(「이름」, 「성함」)이나 가림 표시 낱말(「가림」)을 그대로 적은 글은 이름이 아니다. 이름으로 잡으면 가림이 넣은 「(이름)」,
// 「[가림]」 표시가 그 이름에 걸려 그 분의 모든 초안이 거절된다(13회차 카본 F2)
const 이름아닌말 = new Set(['이름', '성함', '가림', '학생', '유학생', '대학생', '고등학생', '중학생', '초등학생', '대학원생', '졸업생', '신입생', '수험생', '학부모', '부모', '엄마', '아빠', '주부',
  '교사', '강사', '선생', '교수', '원장', '대표', '대표자', '사장', '직원', '회원', '고객', '손님', '담당자', '관리자', '책임자', '지원자', '신청자', '회사원', '연구원',
  '직장인', '군인', '성인', '일반인', '개인', '몽골인', '한국인', '외국인', '중국인', '일본인', '러시아인', '베트남인', '미국인', '개발자', '디자이너', '프리랜서', '사업자',
  '유튜버', '작가', '기자', '의사', '간호사', '모델', '배우', '가수', '상담사', '유학원', '학원', '회사', '저희', '처음', '문의',
  // 처지를 밝히는 말(「저는 방문자입니다」). 이름으로 잡으면 성을 뗀 「문자」, 「약자」까지 걸려 그 말이 든 바른 초안을 막는다(2026-12-25 Fable)
  ...`방문자 예약자 구매자 판매자 이용자 사용자 가입자 구독자 보호자 참가자 참여자 당사자 초보자 입문자 창업자 자영업자 운영자 소비자 투자자 후원자 응시자 합격자 수강자 문의자 의뢰자 의뢰인 대리인
  추천인 세입자 임차인 임대인 건물주 배우자 환자 장애인 소상공인 예술인 체육인 연예인 원어민 현지인 도예인 공예인 임산부 임신부 주민 시민 농민 어민 이주민 이민자 유학원장 공무원 사회초년생`.split(/\s+/u),
  // 땅 이름은 이름으로 잡지 않는다(영어 쪽 seoul, busan과 맞춘다, 12-13 카본 E2)
  '서울', '부산', '인천', '한국', '몽골']);
const 한글이름인가 = (s) => /^[가-힣]{2,4}$/.test(s) && !이름아닌말.has(s) && !/(?:생|님)$/.test(s);
// 영어 자기소개 뒤에 와도 이름이 아닌 말(소문자로 견준다). 신분, 국적, 하는 일, 기능어는 이름으로 잡지 않는다(12-12 카본 B1, 12-13 GPT GB11)
const 이름아닌영어 = new Set(['mongolian', 'korean', 'chinese', 'japanese', 'russian', 'kazakh', 'american', 'english', 'vietnamese', 'thai', 'indian', 'german', 'french',
  'student', 'students', 'teacher', 'parent', 'mother', 'father', 'interested', 'writing', 'looking', 'reaching', 'contacting', 'here', 'from', 'the', 'sorry', 'not', 'very',
  'so', 'happy', 'glad', 'sure', 'ready', 'available', 'applying', 'planning', 'going', 'trying', 'wondering', 'hoping', 'currently', 'also', 'still', 'just', 'now',
  'hello', 'hi', 'dear', 'regarding', 'about', 'please', 'thank', 'thanks', 'your', 'our', 'my', 'in', 'on', 'at', 'with', 'by', 'for', 'of', 'to', 'as', 'and', 'or',
  'but', 'a', 'an', 'i', 'me', 'we', 'you', 'he', 'she', 'it', 'they', 'this', 'that', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'working', 'studying',
  'living', 'based', 'google', 'gmail', 'synk', 'mr', 'mrs', 'ms', 'miss', 'dr', 'sir', 'madam', 'customer', 'company', 'team', 'manager', 'owner', 'ceo', 'founder',
  // 우리 서비스와 시험, 땅 이름, 문의에 흔한 말(「This is PULSE casting inquiry」, 「I am TOPIK 3」를 이름으로 잡지 않게, 12-13 카본 D2)
  'pulse', 'solio', 'lab', 'miri', 'mongle', 'world', 'drama', 'casting', 'book', 'topik', 'gks', 'eps', 'seoul', 'korea', 'mongolia', 'ulaanbaatar', 'ub', 'busan', 'incheon',
  'inquiry', 'question', 'request', 'proposal', 'applicant', 'application', 'level', 'grade', 'class', 'course', 'program', 'service', 'app', 'website', 'video', 'api']);
// 이름 앞에 오는 호칭. 건너뛰고 뒤의 이름을 읽는다(「My name is Mr. Kim」, 「This is Ms. Lee」, 12-13 카본 D3)
const 호칭영어 = new Set(['mr', 'mrs', 'ms', 'miss', 'mx', 'dr', 'prof', 'sir', 'madam']);
// 첫 낱말은 빈칸으로만 나눠 본다. 줄표로 이은 이름(「So-yeon Kim」, 「A-reum Lee」)의 앞 조각이 기능어 꼴(so, a, in)이어도 이름으로 받고,
// 조각이 모두 이름이 아닌 말인 낱말(「so-so」)만 거른다(11회차 카본 E1)
const 영어이름인가 = (s) => { const 첫 = String(s).split(' ')[0].toLowerCase(); return !이름아닌영어.has(첫) && !첫.split('-').every((x) => 이름아닌영어.has(x)); };
// 자기소개의 한글 이름은 붙여 쓴 꼴과, 흔한 한 글자 성 뒤를 띄어 쓴 꼴(「홍 길 동」, 「김 서연」)을 함께 읽는다. 띄어 쓴 꼴은 성을 뗀 이름 쪽도
// 이름이 아닌 말이 아니어야 받는다(「저는 이 회사입니다」의 이 회사를 이름으로 잡지 않게, 11회차 GPT)
const 띄운한글이름인가 = (s) => {
  const 조각 = String(s).split(' ');
  if (조각.length === 1) return 한글이름인가(s);
  const 이름쪽 = 조각.slice(1).join('');
  return 성씨들.has(조각[0]) && 한글이름인가(조각.join('')) && (이름쪽.length < 2 || 한글이름인가(이름쪽));
};
// 띄운 이름의 조각은 짧은 쪽부터 읽는다(「홍 길 동이라고」의 끝 조각이 조사의 「이」까지 삼켜 「동이」가 되지 않게, 12회차 GPT)
const 한글이름자리 = '((?:[가-힣] [가-힣]{1,2}?(?: [가-힣]{1,2}?)?)|[가-힣]{2,4}?)';
const 자기소개식들 = Object.freeze([
  { 식: new RegExp(`(?:제|저의)\\s*이름은\\s*${한글이름자리}(입니다|이에요|예요|이고|이며|이라고|라고)`, 'gu'), 맞나: 띄운한글이름인가 },
  // 「…라고 합니다」는 자기소개 표지(글 첫머리, 줄머리, 문장 끝, 인사, 「저는」) 뒤에서만 이름으로 본다(「내년 출시라고 합니다」의 출시를 이름으로 잡지 않게, 11회차 카본 E3).
  // 문장 끝 뒤도 표지로 본다(「처음 연락드립니다. 김서연이라고 합니다」를 놓치지 않게)
  { 식: new RegExp(`(?:^|\\n|[.!?。]\\s*|안녕하세요[.,!]?\\s*|저는\\s*)${한글이름자리}((?:이)?라고)\\s*합니다`, 'gu'), 맞나: 띄운한글이름인가 },
  { 식: new RegExp(`(?:안녕하세요[.,!]?\\s*|저는\\s*)${한글이름자리}(입니다|이에요|예요)`, 'gu'), 맞나: 띄운한글이름인가 },
  // 부칭 머리글자(「Б.Болд」, 「Б. Болд」)는 건너뛰고 이름을 잡는다(12-13 카본 D3)
  { 식: /[Нн]амайг\s+(?:[А-ЯЁӨҮ]\.\s?)?([А-ЯЁӨҮ][а-яёөү]+(?:-[А-ЯЁӨҮа-яёөү]+)?)\s+гэдэг/gu, 맞나: () => true },
  { 식: /[Мм]иний нэр(?:ийг)?\s+(?:бол\s+)?(?:[А-ЯЁӨҮ]\.\s?)?([А-ЯЁӨҮ][а-яёөү]+(?:-[А-ЯЁӨҮа-яёөү]+)?)/gu, 맞나: () => true },
]);
// 받침이 있는 한글 음절인가(「이라고, 이에요, 이고, 이며」의 「이」는 받침 뒤에만 조사로 붙는다)
const 받침있나 = (글자) => { const c = String(글자 || '').codePointAt(0) ?? 0; return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0; };
/**
 * 자기소개 식이 잡은 이름과 뒤의 조사로 이름 후보를 낸다. 조사가 「이」로 시작하면(이라고, 이에요, 이고, 이며) 그 「이」가 이름 끝 글자일 수 있다.
 * 앞 글자에 받침이 없으면 「이」는 조사일 수 없으니 이름에 붙이고(「김소이라고」의 김소이), 받침이 있으면 둘 다 넣는다(「한송이라고」는 한송과 한송이,
 * 가려서 새지 않는 쪽으로 넓게, 12-14 카본 E3)
 */
const 조사앞이름들 = (이름, 조사 = '') => {
  if (!/^이(?:라고|에요|고|며)$/.test(조사)) return [이름];
  const 붙임 = `${이름}이`;
  return 받침있나([...이름].at(-1)) ? [이름, 붙임] : [붙임];
};
/**
 * 영어 자기소개 속 이름. 「my name is」는 이름을 밝히는 말이 분명해 대소문자와 상관없이 뒤 낱말(셋까지)을 잡고,
 * 「this is, I am, I'm」은 대문자로 시작하는 낱말만 잡는다(「I am interested」 같은 말을 이름으로 잡지 않게). 이름이 아닌 말에서 멈춘다(12-13 GPT GB11)
 */
function 영어자기소개(글) {
  const 찾은 = [];
  for (const m of 글.matchAll(/\b(my\s+name\s+is|this\s+is|i\s+am|i['’]m)[ \t]+/giu)) {
    const 분명 = /^my/i.test(m[1]);
    // 한 글자 머리글자 뒤의 마침표는 이름 안의 것으로 보고 다음 낱말까지 읽는다(「J. Kim」, 「J.Kim」). 두 글자 넘는 낱말 뒤 마침표는 문장 끝이다(12-13 GPT GD2)
    // 결합 기호(e 뒤의 U+0301)도 낱말 안의 글자로 읽는다(글은 NFC로 맞춰 들어오지만 합친 글자가 없는 꼴도 있다, 11회차 GPT)
    const 낱식 = /(\p{Script=Latin}[\p{Script=Latin}\p{M}'’-]*)(\.?)[ \t]*/uy;
    낱식.lastIndex = m.index + m[0].length;
    const 낱들 = [];
    let t;
    let 호칭뒤 = false;
    let 통째 = false;
    while (낱들.length < 3 && (t = 낱식.exec(글))) {
      const 낱 = t[1].toLowerCase();
      // 호칭은 건너뛰고 뒤의 이름을 읽는다(12-13 카본 D3). 호칭 뒤의 낱말은 이름이 분명하다(대문자로만 적은 성도 읽는다, 「Ms. KIM Minji」, 12-13 GPT GD3)
      if (!낱들.length && 호칭영어.has(낱)) { 호칭뒤 = true; continue; }
      // 마침표가 붙은 한 글자 머리글자(「A. Kim」, 「I.Kim」)는 기능어(a, I)로 보지 않고 건너뛰어 뒤의 이름을 읽는다. 「my name is」 뒤에서는 소문자도
      // 머리글자로 본다(12-14 GPT GE2)
      if (t[2] && [...t[1]].length === 1 && (분명 || /^\p{Lu}$/u.test(t[1]))) continue;
      // 「my name is」 뒤 대문자로 쓴 기능어 꼴 이름(An, So, In)은 바로 뒤에 대문자 이름 낱말이 이어질 때만 이름의 앞 조각으로 읽고, 그 이름은 통째로만 넣는다
      // (an, in을 이름으로 가리면 영어 글과 초안이 모두 걸린다. 「My name is An Nguyen」, 11회차 GPT)
      if (분명 && 기능어꼴이름.has(낱) && /^\p{Lu}/u.test(t[1]) && !t[2] && 뒤가대문자이름(글, 낱식.lastIndex)) { 낱들.push(t[1]); 통째 = true; continue; }
      // 「this is, I am, I'm」 뒤의 대문자 줄임말(TOPIK, GKS, PULSE)은 이름이 아니다(12-13 카본 D2)
      if (이름아닌영어.has(낱) || (!분명 && !호칭뒤 && (!/^\p{Lu}/u.test(t[1]) || ([...t[1]].length > 1 && t[1] === t[1].toUpperCase())))) break;
      낱들.push(t[1]);
      if (t[2] && [...t[1]].length > 1) break;
    }
    if (낱들.length) 찾은.push({ 글: 낱들.join(' '), 통째: 통째 && 낱들.length > 1 });
  }
  return 찾은;
}
// 이름으로도 쓰는 영어 기능어(「my name is」 뒤에서 대문자로 쓰고 뒤에 이름이 이어질 때만 이름 조각으로 본다)
const 기능어꼴이름 = new Set(['an', 'so', 'in', 'on', 'to', 'by', 'me', 'we', 'he', 'it', 'am', 'as', 'at', 'or', 'be', 'is', 'a', 'i', 'the', 'and']);
const 뒤가대문자이름 = (글, 자리) => {
  const m = /(\p{Lu}[\p{Script=Latin}\p{M}'’-]*)/uy;
  m.lastIndex = 자리;
  const t = m.exec(글);
  return Boolean(t) && !이름아닌영어.has(t[1].toLowerCase());
};
// 「저는 원어민입니다」처럼 하는 일이나 처지를 밝히는 말에도 흔한 성으로 시작하는 세 글자가 많다. 이름에는 쓰지 않는 끝말과, 이름의 꼴이지만 하는 일인 낱말을 뺀다
const 하는일끝 = /[사가점집방업장버너공부맘꾼]$/u;
const 하는일 = new Set(`원어민 원주민 제주민 지역민 이민자 이주민 고려인 현지인 서예인 도예인 공예인 연예인 연극인 방송인 음악인 문학인 문화인 전문인 기능인 기술인 경영인 어업인 임업인
  목공인 봉제인 전공자 기술자 연구자 지도자 제작자 소유자 편집자 기획자 전수자 이수자 전승자 제조자 설계자 지휘자 연주자 진행자 인솔자 여행자 은퇴자 구직자 경력자 경영자 공무원 안내원 조리원 정비원 도슨트 왕초보`.split(/\s+/u));
/**
 * 가게 한 장에서 사장님이 자기를 소개한 이름. 가게 이름을 사람 이름으로 읽으면 그 이름이 든 바른 답장이 모두 걸리니, 가게 이름에 든 말은 넣지 않는다.
 * 한 장에는 하는 일과 손님께 건네는 말이 늘 섞여 있어(「저는 바리스타입니다」, 말투의 「안녕하세요, 모퉁이입니다」) 이름을 밝히는 말이 분명한
 * 「이름은 …」, 「…라고 합니다」와, 「저는」 뒤에 흔한 성으로 시작하는 세 글자(「저는 김민지입니다」)만 받는다(2026-12-25 GPT)
 */
function 한장이름들(message) {
  const 줄들 = 손님글(message).split('\n').map((s) => s.trim()).filter((s) => s && s !== 세가지표시 && !/^(?:들어온 곳|다시 보냄)\s*[:：]/u.test(s));
  const 가게 = 줄들.flatMap((s) => /^(?:가게 )?이름\s*[:：]\s*(.*)$/u.exec(s)?.[1] ?? []).join(' ').replace(/\s/gu, '');
  const 이름 = [];
  for (const 줄 of 줄들) {
    if (/^(?:가게 )?이름\s*[:：]/u.test(줄)) continue;
    const 글 = 줄.replace(/^[^:：\n]{1,12}[:：]\s*/u, '');
    for (const [k, { 식, 맞나 }] of 자기소개식들.slice(0, 3).entries()) {
      for (const m of 글.matchAll(식)) {
        if (가게.includes(m[1].replace(/ /g, ''))) continue;
        for (const n of 조사앞이름들(m[1], m[2])) {
          const 붙임 = n.replace(/ /g, '');
          if (!맞나(n) || (k === 2 && !(/^저는/u.test(m[0]) && 붙임.length === 3 && 성씨들.has(붙임[0]) && !하는일끝.test(붙임) && !하는일.has(붙임)))) continue;
          이름.push(n);
        }
      }
    }
  }
  return 이름;
}
/** 행들의 손님 이름(두 글자 이상). 흔한 성으로 시작하는 한글 세 글자 이름은 성을 뺀 두 글자도 넣는다(「서연입니다」처럼 쓰므로) */
export function 손님이름들(rows) {
  const 이름 = new Set();
  // 이름 조각은 띄어쓰기, 쉼표, 마침표로 나누고(「Б.Болд」, 「J.Kim」), 한 글자 머리글자는 버리며, 끝에 붙은 호칭(님, 씨)은 뗀다(12-13 카본 B6)
  const 호칭뗌 = (x) => x.replace(/(?:님|씨)$/u, '');
  // 신분, 국적, 서비스 이름 같은 말은 이름 칸에 적혀 와도 이름으로 넣지 않는다(「이름: 유학생」, 「이름: 김서연(유학생)」, 12-13 카본 D2)
  const 이름아님 = (x) => 이름아닌말.has(x) || 이름아닌영어.has(x.toLowerCase()) || 호칭영어.has(x.toLowerCase());
  // 성을 뗀 두 글자가 신분이나 하는 일을 이르는 말이면 넣지 않는다(「이름: 김학생」, 「김대표입니다」의 학생, 대표, 12-13 GPT D2)
  const 성뺌 = (x) => { if (/^[가-힣]{3}$/.test(x) && 성씨들.has(x[0]) && 한글이름인가(x.slice(1))) 이름.add(x.slice(1)); };
  const 넣기 = (v, 통째 = false) => {
    // 호칭은 붙었든 띄었든(「홍 길 동 님」, 「김 솔(님)」) 조각마다 떼고 빈 조각을 걷는다. 끝에 빈칸이 남아 띄어 쓴 이름을 놓치지 않게 한다(11회차 카본 E2)
    // 빗금으로 덧붙인 말(「김서연/유학생」)도 조각을 나눈다(12회차 카본 F)
    const s = String(v || '').normalize('NFC').replace(/[()（）"'«»/／|]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').map(호칭뗌).filter(Boolean).join(' ');
    if ([...s.replace(/[\s,.·]/g, '')].length < 2 || s.length > 60) return;
    // 글자를 띄어 쓴 한글 이름(「홍 길 동」, 「김 솔」, 「김 서연」)은 붙인 이름과 띄어 쓴 그대로를 함께 넣는다. 한 글자 조각을 버리면 이름이 통째로
    // 빠지거나 성이 떨어져 붙여 쓴 실명(「김서연께서」, 「홍길동님」)이 가림과 초안 확인을 지난다(12-14 카본 E2)
    // 이름이 아닌 조각(「홍 길 동(유학생)」의 유학생)은 빼고 띄어 쓴 이름을 본다(11회차 카본 E2)
    // 글자가 없는 조각(「Minji Kim (24)」의 나이, 「김서연 (2027)」의 연도)은 이름이 아니다. 넣으면 바른 초안의 「24시간」, 「2027년」까지 이름으로 걸린다(12회차 카본 F)
    const 글자조각 = (t) => /\p{L}/u.test(t);
    const 띄움 = s.split(/[\s,.·]+/).filter((t) => t && 글자조각(t) && !이름아님(t)).join(' ');
    const 붙임 = 띄움.replace(/ /g, '');
    if (띄움.includes(' ') && /^[가-힣]{1,2}(?: [가-힣]{1,2}){1,3}$/.test(띄움) && /^[가-힣]{2,4}$/.test(붙임) && !이름아님(붙임)) { 이름.add(붙임); 이름.add(띄움); 성뺌(붙임); }
    const 낱들 = s.split(/[\s,.·]+/).map(호칭뗌).filter((t) => [...t].length >= 2 && 글자조각(t) && !이름아님(t));
    if (!낱들.length) return;
    // 이름이 아닌 말이 섞인 값은 그 말을 뺀 조각만 넣는다. 기능어 꼴 이름이 앞에 선 자기소개 이름(「An Nguyen」)은 통째로도 넣는다
    if (통째 || 낱들.length === s.split(/[\s,.·]+/).filter(Boolean).length) { 이름.add(s); 성뺌(s); }
    for (const t of 낱들) { 이름.add(t); 성뺌(t); }
  };
  for (const r of rows || []) {
    if (세가지행인가(r)) { for (const n of 한장이름들(r.message)) 넣기(n); continue; }
    // 글자를 NFC로 맞춘다(e와 결합 기호로 쓴 José도 한 글자 é로 읽고, 가림과 확인도 같은 꼴로 견준다, 11회차 GPT)
    // 손님 글과 같은 꼴로 맞춘다(줄 구분자까지 줄바꿈으로, 13회차 GPT)
    const 글 = 손님글(r?.message);
    for (const 줄 of 글.split('\n')) { const m = 이름칸식.exec(줄); if (m) 넣기(m[1]); }
    for (const { 식, 맞나 } of 자기소개식들) {
      for (const m of 글.matchAll(식)) {
        // 「이」를 붙인 후보는 앞말이 이름이 아닌 말이면 넣지 않는다(「저는 직장인이에요」의 직장인이). 받침이 있는 앞말은 그 자체가 이름일 때만 붙인 꼴도 넣는다
        const 붙인꼴되나 = !이름아닌말.has(m[1].replace(/ /g, '')) && (맞나(m[1]) || !받침있나([...m[1]].at(-1)));
        for (const n of 조사앞이름들(m[1], m[2])) if (맞나(n) && (n === m[1] || 붙인꼴되나)) 넣기(n);
      }
    }
    for (const { 글: n, 통째 } of 영어자기소개(글)) if (통째 || 영어이름인가(n)) 넣기(n, 통째);
  }
  return [...이름].sort((a, b) => b.length - a.length);
}
const 정규식글 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 이름 하나를 찾는 식. 한글이 든 이름은 조사가 바로 붙으니 글자 그대로 찾되, 한글 두 글자 이름은 낱말(「지원 사업」의 지원)과 겹치므로
// 초안 확인에서는 부르는 꼴(님, 씨, 이가 …)일 때만 본다. 로마자, 키릴 이름은 같은 글자 종류끼리만 경계를 보고(Bold와 Bolder는 가르고,
// 「Alice님」처럼 한글이 바로 붙은 것은 찾는다) 대소문자를 가리지 않는다(12-12 GPT GB2)
const 부르는꼴 = '(?=\\s?(?:님|씨|양|군|학생|고객|언니|오빠|누나|형|이가|이는|이를|이랑|이도|이에게|이네|이야|입니다|이에요|예요|이라고|라고))';
// 낱말로도 흔히 쓰는 두 글자 이름. 이 이름들은 부르는 꼴과 홀로 선 꼴만 이름으로 본다(「정부 지원으로」, 「더 나은 방법」, 「연수 과정」을 거절하지 않게).
// 여기 없는 두 글자 이름은 낱말 앞머리에 오면 뒤에 무엇이 붙든 이름으로 본다. 조사 목록을 두지 않아 목록 밖 조사(「서연에서」)로 새지 않고,
// 겹쳐 붙는 조사 꼴의 되짚기로 검사가 멈추지도 않는다(12-13 GPT GA4 · GA7). 낱말과 겹치면 초안을 거절하는 쪽으로 틀린다(손님 이름이 새는 것보다 낫다)
const 낱말이름들 = new Set(['지원', '수정', '지수', '연수', '나은', '하나', '미소', '지우', '하늘', '보람', '소망', '은혜', '사랑', '희망', '미래', '한결', '나라',
  '바다', '가람', '기쁨', '행복', '평화', '승리', '영광', '지혜', '진리', '정의', '현재', '정원', '보라', '이슬', '구름', '노을', '단비', '햇살', '가을', '여름',
  '겨울', '우리', '누리', '믿음', '소원', '지성', '인성', '진심', '정성', '성실', '은하', '다정', '재원', '자원', '준수', '예지', '온유',
  // 「미리」는 흔한 이름이자 우리 앱 「미리 서울」과 「미리 안내드려요」의 낱말이다(김미리 손님의 바른 초안을 거절하지 않게, 12-13 카본 E2)
  '미리']);
// 로마자 경계는 영어 자기소개와 같이 라틴 글자 전부와 결합 기호로 본다(베트남어 「ứng」의 ứ 뒤 ng를 이름 Ng의 시작으로 보지 않게, 12-14 카본 E)
const 로마자 = '\\p{Script=Latin}\\p{M}';
const 키릴 = '\\u0400-\\u04FF';
function 이름식(n, { 넓게 = false, 전부 = false } = {}) {
  n = String(n).normalize('NFC');
  const e = 정규식글(n);
  const 깃발 = `${전부 ? 'g' : ''}iu`;
  const 글자 = `${/\p{Script=Latin}/u.test(n) ? 로마자 : ''}${/[Ѐ-ӿ]/.test(n) ? 키릴 : ''}`;
  // 한글, 한자처럼 띄어 쓰지 않거나 조사가 붙는 글자의 이름은 글자 그대로 찾는다.
  // 한글 두 글자 이름은 부르는 꼴(님, 씨, 이가 …)과 함께, 낱말 앞머리에 오는 꼴(「이름: 서연」, 「서연,」, 「서연으로」, 「서연에서」)도 본다.
  // 낱말로도 흔히 쓰는 이름은 줄머리에서 쉼표나 느낌표로 부르는 꼴(「지원, 」)과 이름 칸 꼴(「이름: 지원」)만 홀로 선 꼴로 본다. 「지원 사업」, 「지원으로」와 사실표의 낱말인
  // 「화면 지원,」, 「한국어 지원(무료)」, 목록 줄 끝의 「지원」은 낱말로 보고 넘긴다(12-13 GPT GD1 · GA7, 11회차 카본 E7)
  if (!글자 && /^[가-힣]{2}$/.test(n) && !넓게) {
    const 홀로 = 낱말이름들.has(n) ? `(?<![^\\n])[ \\t]*${e}(?=[ \\t]*[,，!！])|(?<=(?:이름|성함|Name|Нэр|Имя)[ \\t]*[:：][ \\t]*)${e}(?![가-힣])` : `(?<![가-힣])${e}`;
    return new RegExp(`${e}${부르는꼴}|${홀로}`, 깃발);
  }
  if (!글자) return new RegExp(e, 깃발);
  return new RegExp(`(?<![${글자}0-9])${e}(?![${글자}0-9])`, 깃발);
}
// 가리지 않는 우리 글: 우리 주소(synk.im)와 앱 이름 「미리 서울」. 「Im」, 「미리」 같은 손님 이름이 이 글자에 걸려 카드의 뜻과 맥락, 모델 입력의
// 공식 링크와 앱 이름이 「synk.(이름)」, 「(이름) 서울」로 바뀌지 않게 한다. 앞에 한글이 붙은 「김미리 서울」은 이름이 든 글이라 지키지 않는다(12-13 카본 E2 · E3)
// 사실표의 공식 경로(/ub/, /reserve/, /world/, /study-abroad/check/)까지 지킨다(「UB」를 이름으로 적은 손님 글에 synk.im/ub/가 바뀌지 않게, 12-14 카본 E)
const 우리경로 = '(?:\\/(?:ub|reserve|world|study-abroad\\/check)(?![A-Za-z0-9-])\\/?)?';
const 우리글식 = new RegExp(`(?:https?:\\/\\/)?(?:www\\.)?synk\\.im(?![A-Za-z0-9])${우리경로}|(?<![가-힣])미리[ \\t]?서울`, 'giu');
const 우리글빼고바꿈 = (글, 바꿈) => {
  const s = String(글 ?? '');
  let 끝 = 0; let 나옴 = '';
  for (const m of s.matchAll(우리글식)) { 나옴 += 바꿈(s.slice(끝, m.index)) + m[0]; 끝 = m.index + m[0].length; }
  return 나옴 + 바꿈(s.slice(끝));
};
// 모델 입력에서는 넓게 가린다(두 글자 한글 이름이 든 낱말까지 가려도 손님 정보가 새지 않는 쪽이 낫다)
export const 이름가림 = (글, 이름들) => 우리글빼고바꿈(String(글 ?? '').normalize('NFC'), (조각) => (이름들 || []).reduce((acc, n) => (n ? acc.replace(이름식(n, { 넓게: true, 전부: true }), '(이름)') : acc), 조각));
// 우리 글(synk.im 주소와 앱 이름 「미리 서울」)의 글자는 이름으로 보지 않는다. 가림이 지키는 글과 같은 잣대다(「Im」 같은 이름이 synk.im의 im에 걸려
// 바른 초안을 거절하지 않게, 12-13 GPT GD5. 가림은 남긴 앱 이름을 검사가 이름으로 읽어 카드 준비가 거절하지 않게, 13회차 카본 F3)
const 우리글빼기 = (글) => String(글 || '').replace(우리글식, ' ');
/** 글에 손님 이름이 보이는가(초안 확인용, 낱말과 겹치는 틀린 거절을 줄인 식) */
export const 이름있음 = (글, 이름들) => { const s = 우리글빼기(String(글 ?? '').normalize('NFC')); return (이름들 || []).some((n) => n && 이름식(n).test(s)); };
/**
 * 이름과 연락처 가림 하나: 상세모습(메일, 전화, 주소 쿼리, 비밀값, 제어 문자)을 먼저 하고, 넓은 이름 가림 뒤에 한 번 더 본다. 모델에 넣는 손님 글,
 * 원장과 카드에 남는 덧칸과 말 검사 글, 초안쓰기가 내보내는 까닭이 모두 이 함수를 지난다. 두 번 가려도 같은 글이다(12-13 5회차 Fable 설계 검토 3).
 * 이름을 먼저 가리면 이름이 든 메일 주소(sales.kim@…)가 「sales.(이름)@…」으로 깨져 메일 가림을 지나고, 제어 문자가 낀 이름(김\x07서연)은
 * 이름 가림을 지난 뒤 제어 문자만 빠져 실명이 남는다(12회차 카본 F)
 */
export const 글가림 = (글, 이름들 = []) => 상세모습(이름가림(상세모습(글), 이름들));

/** 손님 글을 모델에 넣기 전에 다듬는다. 이름 칸 값과 찾은 이름을 지우고 메일, 전화, 주소 쿼리, 비밀값, 제어 문자를 가린다 */
export function 손님글다듬기(message, 최대 = 1500, 이름들 = []) {
  const 줄들 = 손님글(message).replace(/\r\n?/g, '\n').split('\n')
    .map((줄) => (이름칸식.test(줄) ? 줄.replace(/[:：].*/, ': (가림)') : 줄));
  const 글 = 글가림(줄들.join('\n'), 이름들);
  return 글.length > 최대 ? `${글.slice(0, 최대)}\n(뒤는 줄임)` : 글;
}

// 캐스팅북(docs/마케팅/PULSE_AI모델_캐스팅_20260930/site-src/app.js inquiryText)은 모델을 하나도 담지 않아도 「문의 양식 열기」가
// 아래 기본 문장을 채워 연다. 손님이 고치지 않고 보내면 광고 문의처럼 보이지만 요청한 것이 없다(12-12 몽골 학생 사례).
const 캐스팅기본글들 = Object.freeze([
  ['Hello, I am reaching out via the SYNK PULSE Casting Book.', 'To discuss: media channels and duration, category exclusivity, photo and video quantity'],
  ['안녕하세요. SYNK PULSE 캐스팅북을 보고 문의합니다.', '상담에서 함께 정하고 싶은 것: 사용 매체와 기간, 업종 전속 여부, 사진·영상 수량'],
]);
export function 캐스팅기본글인가(message) {
  const 줄 = 손님글(message).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  return 캐스팅기본글들.some(([a, b]) => 줄.length === 2 && 줄[0] === a && 줄[1] === b);
}

/** 모든 답장에 주는 사실 */
export const 공통사실 = Object.freeze([
  '답장은 SYNK 회사 메일로 나간다. 손님이 이 메일에 답장하면 회사 문의 메일함으로 온다.',
  '손님에게 어디서 보고 왔는지, 무엇을 봤는지 묻지 않는다. 아래 맥락으로 이미 알고 있다.',
]);

/**
 * 손님이 거쳐 온 화면이 약속한 것과 지금의 사실(공개 화면과 결정 기록 기준, 2026-12-12 확인).
 * 답장은 이 표와 손님 글에 있는 것만 말한다. 화면이나 결정이 바뀌면 여기를 같은 커밋에서 고친다.
 *   사전예약: experiences/synk-reserve/src/copy.js, 울란바토르: https://synk.im/ub/, 결정 2026-12-12(울란바토르 교실 기각),
 *   유학 비용 확인: experiences/study-cost-check(https://synk.im/study-abroad/check/), 캐스팅북: 위 캐스팅기본글들
 *   솔리오 맞춤 설정 상담: experiences/synk-home-v2/public/shift/solio/ask.mjs의 첫 줄 표시와 그 구역의 글
 *   가게 한 장: experiences/synk-home-v2/public/ai/owners/sheet/의 첫 줄 표시와 그 화면의 약속
 * 파는 상품의 값과 조건은 여기 두지 않고 아래 파는상품에 한 번만 적는다(모든 초안에 함께 준다)
 */
export const 사실표 = Object.freeze([
  {
    맞음: r => 견적상품(r) === 'name',
    화면: '한글 이름 선물 견적 요청',
    사실: ['한글 이름 포스터와 따라 쓰기 연습지 두 쪽 PDF를 유료로 만든다. 견적은 무료이고 주문이나 결제가 되지 않는다.'],
  },
  {
    맞음: r => 견적상품(r) === 'hotel',
    화면: '호텔 프런트 교육 견적 요청',
    사실: ['미니바 청구 오류 정정과 공항버스 안내를 실습하는 유료 교육이다. 견적은 무료이고 신청만으로 수업이나 결제를 확정하지 않는다.'],
  },
  {
    맞음: (r) => r.registration?.productId === 'app-reserve' || 첫줄(r) === '[SYNK 사전예약]',
    화면: '앱 출시 사전예약 화면(synk.im/reserve/)',
    사실: [
      '손님은 앱 출시 소식을 받으려고 이메일을 남겼다. 화면은 고른 앱이 나올 때 이메일로 가장 먼저 알려 준다고 약속했다.',
      '고를 수 있는 앱: 한글을 처음 배우는 사람을 위한 「SYNK HANGUL 365」(영어와 몽골어도 같은 이름, 옛 이름 미리 서울, Miri Seoul, «Мири Сөүл», 몽글 앱), 한국에 사는 유학생을 위한 회화 앱 「SYNK LEVEL」(영어와 몽골어도 같은 이름, 옛 이름 나의 서울 드라마, My Seoul Drama, «Миний Сөүлийн драм», SYNK WORLD), AI 1인 기업가를 위한 「솔리오」(영어 SOLIO).',
      '세 앱 모두 2027년 2월에 나온다. 나오는 날 남긴 이메일로 알린다.',
      '등록 글의 「관심: 몽글 앱」은 SYNK HANGUL 365, 「SYNK WORLD」는 SYNK LEVEL이다. 두 앱은 2026년 12월 17일에 이름이 바뀌었으니, 손님이 옛 이름으로 물으면 새 이름을 함께 알려 준다. 「한국어, 유학, 취업」은 예전 화면의 관심 값이다.',
      '「다시 등록」 줄이 있으면 같은 주소로 한 번 더 등록한 것이다. 등록은 이미 잘 되어 있고 다시 낼 필요가 없다고 알려 주면 된다.',
      'TOPIK 4급 온라인 반은 열지 않기로 했다(사전예약 화면 공지).',
      '지금 무료로 해 볼 수 있는 연습: https://synk.im/world/ (몽골어 화면 지원, 한글 읽기부터 TOPIK II 쓰기 연습까지).',
    ],
  },
  {
    맞음: (r) => ['ub-consult', 'ub-academy'].includes(r.registration?.productId) || 첫줄(r).startsWith('[울란바토르 관심 등록'),
    화면: '울란바토르 한국 유학 준비 관심 등록 화면(synk.im/ub/)',
    사실: [
      '화면은 울란바토르의 한국어 학원과 한국 유학 상담(학교와 과정 고르기, 자기소개서와 학업계획서 점검, 비자 서류 확인)을 준비 중이라고 했다. 여는 날과 값은 정해지면 이메일로 먼저 알리고, 합격과 비자는 약속하지 않으며, 돈은 받지 않는다고 했다.',
      '2026년 12월 12일, 울란바토르에서 직접 여는 학원과 직접 만나는 상담 계획은 접었다. 이 사실을 솔직하고 정중하게 알린다.',
      '지금 바로 쓸 수 있는 것: 한국 유학 자격과 첫 해 비용 확인 화면 https://synk.im/study-abroad/check/ (화면 위 언어 단추로 몽골어를 고를 수 있다. 원하는 과정, 지금 한국어 급수, 준비한 자금을 고르면 한국 대학 어학당이 공개한 모집 정보로 첫 해 비용을 보여 준다).',
      '무료 한국어 연습: https://synk.im/world/ (몽골어 화면, 한글 읽기부터 TOPIK II 쓰기 연습까지).',
      '등록 글의 「궁금한 점」에 질문이 있으면 그 질문에 먼저 답한다. 답할 수 없는 것은 지어내지 않는다.',
    ],
  },
  {
    맞음: (r) => 첫줄(r) === '[솔리오 맞춤 설정 상담]',
    화면: '솔리오 유료 맞춤 설정 상담(synk.im/shift/solio/)',
    사실: [
      '화면에 적은 값은 49만 원이고 1회 비용이다. 담당자와 Windows PC 1대에서 주문 업무 하나를 맞춘다. 상담을 신청할 때는 결제하지 않는다.',
      '손님이 받는 것은 넷이다. 가격표, 재료와 원가, 가게 기준을 함께 입력한다. 첫 연습 주문으로 답장 초안과 견적, 일정을 확인한다. 둘째 연습 주문은 사장님이 직접 실행한다. Windows PC 1대 설정과 한 장 안내를 받는다.',
      '세금과 총액, 지원 기간, 작업 범위는 시작 전에 서면으로 정한다고 적었다. 접수한 뒤에는 담당자가 신청 내용을 확인하고 작업 범위, 세금, 총액, 지원 기간을 이메일로 알려 드린다고 약속했다. 아직 정하지 않은 값이나 날짜를 지어내지 않는다.',
      '「맡길 주문 업무」는 손님이 적은 글이고, 줄이 없으면 비워 둔 것이다. 비어 있으면 어떤 주문 업무를 맡기고 싶은지 하나만 묻는다.',
      '「함께 보낸 견적」은 손님이 화면의 견적 체험에서 직접 만든 가게 상품의 값이고, 우리가 낸 견적이 아니다. 고치지 않은 칸에는 화면의 예시 값이 남아 있을 수 있으니 가격을 손님 가게의 값으로 단정하지 않는다.',
      '「다시 신청」 줄이 있으면 앞서 보낸 신청을 고친 것이다. 새 글의 내용으로 답한다.',
    ],
  },
  {
    맞음: 세가지행인가,
    화면: '우리 가게 한 장을 적어 보내는 화면(synk.im/ai/owners/sheet/)',
    사실: [
      '사장님이 가게 이야기를 한 장에 적어 보냈다. 화면은 그 한 장으로 손님 문의에 보낼 답장 셋, 15초 광고 대본 하나, 고쳐 쓴 소개 한 줄을 무료로 써서 이메일로 보낸다고 약속했다. 사람이 읽고 확인한 뒤 평일에는 보통 그날, 늦어도 다음 날 보낸다고 했다. 받은 뒤 무엇을 살 의무는 없다.',
      '적은 한 장은 사장님이 적은 그 기기에 남는다. 그 기기에서 https://synk.im/ai/owners/sheet/ 를 다시 열면 그대로 있어서, 나중에 광고를 맡기거나 솔리오를 쓸 때 다시 적지 않아도 된다. 다른 기기에서 열면 보이지 않는다.',
      '빠진 줄을 더 적어 같은 화면에서 다시 보내면 새로 써서 보낸다. 「다시 보냄」 줄이 있으면 앞서 보낸 한 장을 고쳐 다시 보낸 것이니 새로 온 한 장으로 쓴다.',
      '한 장의 값과 기록, 조건은 그 가게의 것이다. 우리가 확인한 사실이나 우리 상품의 값이 아니다.',
    ],
  },
  {
    맞음: (r) => 캐스팅기본글인가(r.message),
    화면: 'SYNK PULSE 캐스팅북의 문의 양식',
    사실: [
      '캐스팅북은 기업이 광고에 쓸 AI 모델을 고르는 곳이다. 모델을 하나도 담지 않아도 문의 양식이 기본 문장을 채워 열린다.',
      '이 글은 그 기본 문장 그대로라 손님이 따로 요청한 것이 없다. 광고 문의로 다루지 말고, 같은 주소의 다른 문의에 맞춰 답하면서 이 글은 따로 하실 일이 없다고 짧게 덧붙인다.',
    ],
  },
  {
    맞음: (r) => r.classification?.category === 'pulse' && !캐스팅기본글인가(r.message),
    화면: 'PULSE 제작 협업, 작품 이용, 광고 문의',
    사실: [
      '광고 영상이나 광고 사진을 만들어 달라는 손님이면 손님 글에서 원하는 것을 확인하고 「지금파는것」의 값, 기간, 수정 횟수, 환불로 답한다. 정확한 값과 일정은 상담에서 함께 정한다고 덧붙인다. 이미 있는 영상의 광고 집행처럼 제작이 아닌 일을 맡기려는 손님이면 제작 상품의 값과 기간, 수정 횟수, 환불을 쓰지 않고 따로 상담해서 정하는 일이라고 답한다. 거기에 없는 값이나 날짜, 할인, 광고 성과를 지어내지 않는다.',
      '우리에게 무언가를 팔려는 제안(영상 API, 외주, 광고 대행, 마케팅 대행 등)이면 짧고 정중하게 지금은 진행하지 않는다고 답한다. 우리가 쓰는 모델, 공급처, 단가, 생성량, 원가는 물어도 알려 주지 않는다.',
    ],
  },
]);

/**
 * 지금 파는 네 상품의 값과 조건(공개 화면과 앱 기준, 2026-12-24 확인). 어느 문의든 초안에 같은 표를 주고, 손님이 묻는 상품에만 쓰는 것은
 * 초안지시문 2번이 정한다. 손님 글의 낱말로 상품을 맞히던 식은 처음 보는 말에서 빠지거나 상관없는 글에 붙어 쓰지 않는다(12-24 검수).
 *   광고: 값은 https://synk.im/studio/, 기간과 수정 횟수는 PULSE 앱 request-data.mjs의 PACKAGES, 결제하는 곳과 환불, 증빙, 사용 범위는
 *     docs/마케팅/PULSE_의뢰흐름_20261104/결제_환불_다섯줄.md(사진의 첫 장 기준은 앱의 결제 안내)
 *   전자책: https://synk.im/ai/book/, 솔리오: https://synk.im/shift/solio/, 한글 이름 선물: https://synk.im/korean/과 https://synk.im/korean/name/
 * 사실 한 줄은 글이거나, 그 시각 전에 쓰는 초안에만 싣는 { 까지, 글 }이다. 모델이 받는 접수 때는 UTC라 날짜 가르기를 모델에게 맡기지 않는다.
 */
const 판매첫날 = Date.parse('2027-01-04T00:00:00+09:00');
export const 파는상품 = Object.freeze([
  {
    상품: '광고 영상과 광고 사진 제작(SYNK PULSE)',
    사실: [
      { 까지: 판매첫날, 글: '새 의뢰와 상담은 2027년 1월 4일 월요일부터 받는다. 제작이 아닌 광고 집행 대행, 브랜딩, 자동화, 작품 이용 상담도 같은 날부터 받는다. 맡기려는 손님에게 이날부터 받는다고 알리고, 아직 오지 않은 날이니 지금 받고 있다고 쓰지 않는다.' },
      '공개한 값(https://synk.im/studio/): 제품 광고 사진 5장 9만 9천 원, 15초 세로 광고 29만 원, 30초 광고와 편집본 59만 원, 브랜드 필름 60초 또는 30초 시리즈 3편 129만 원, 기업 홍보영상 250만 원부터. 어떤 구성이 맞는지는 60초 견적 진단(https://synk.im/studio/fit/)에서 볼 수 있다. 정확한 값과 일정은 상담에서 함께 정한다.',
      '작업 기간은 결제와 필요한 자료가 모두 모인 날부터 주말과 공휴일도 넣어 세고 제품 광고 사진 5장 3일, 15초 세로 광고 10일, 30초 광고와 편집본 14일, 브랜드 필름 60초 또는 30초 시리즈 3편 21일이다. 정해진 수정은 제품 광고 사진과 15초 세로 광고가 2회, 30초 광고와 편집본, 브랜드 필름 60초, 30초 시리즈 3편이 3회이고 영상이나 사진이 나온 뒤부터 센다. 기업 홍보영상의 구성과 기간, 수정 횟수는 상담에서 정한다.',
      '영상은 글 콘티까지 값을 받지 않고, 결제한 뒤 장면 이미지를 확정하기 전에 그만두면 전액 돌려드린다. 사진은 첫 장까지 값을 받지 않고, 첫 장을 승인하기 전에 그만두면 결제했더라도 전액 돌려드린다. 그 뒤에는 맞춤 제작이라 환불 대신 정해진 수정 횟수 안에서 고치고, 합의와 다르게 만든 부분은 횟수와 상관없이 바로잡는다.',
      '완성본은 온라인 광고, SNS, 자사몰, 상세페이지에 상업적으로 쓸 수 있고, 영상에 넣은 음악과 목소리도 같은 범위로 쓸 수 있다. TV, 옥외, 극장, 인쇄 매체는 들어 있지 않아 따로 상담한다.',
      '결제는 영상은 글 콘티를 승인한 뒤에, 사진은 첫 장을 본 뒤에 하고 담당자가 작업방에 결제 안내를 적어 드린다. 부가세는 따로 받지 않는다. 의뢰서로 바로 의뢰한 손님은 계좌 이체로 결제한다. 카드 결제는 아직 준비하고 있어 된다고 쓰지 않고, 언제부터 되는지도 쓰지 않는다. 받는 계좌는 작업방에만 적으니 답장에 적지 않는다. 결제 증빙이 필요하면 결제하기 전에 작업방의 「나눈 말」로 알려 달라고 하고, 받을 수 있는 증빙은 그때 안내한다고 답한다.',
      '크몽 상품으로 의뢰한 손님은 크몽에서만 결제하고 크몽 구매 수수료가 더해진다. 손님이 크몽 상품이나 크몽 주문을 말하면 이 줄로만 답하고, 의뢰서로 옮겨 계좌로 내는 길은 물어도 권하지 않는다. 크몽에서 결제하면 카드 전표나 현금영수증을 결제 증빙으로 받을 수 있고(부가세 매입 공제용은 아니다) 서비스 금액의 세금계산서는 발행하지 못한다.',
      '광고 집행 대행, 브랜딩, 자동화, 작품 이용은 제작 상품이 아니다. 위의 값과 기간, 수정 횟수, 환불이 적용되지 않고 상담에서 따로 정한다.',
    ],
  },
  {
    상품: '전자책 『실전 AI & 바이브 코딩 매뉴얼』',
    사실: [
      '사는 곳은 크몽이고 https://synk.im/ai/book/ 의 단추로 연다. 모든 구성에 전자책 PDF 84쪽, 작업 폴더 11종, 1년 동안 매주 새 글 한 편이 들어 있다. 1년은 전용 웹 페이지를 처음 연 날부터 세고, 끝나도 그동안 나온 글과 PDF, 작업 폴더는 계속 쓴다.',
      '값은 기본 59,000원, 크몽 메시지 질문 세 번을 더한 구성 99,000원, 질문 세 번과 1시간 1대1 화면 공유를 더한 구성 199,000원(한 달에 다섯 분까지)이다. 결제할 때 크몽 수수료 4.5%(부가세 포함)가 따로 더해진다. 한 번만 결제하고 1년이 지나도 자동으로 다시 결제되지 않는다.',
      'PDF는 결제 직후 크몽 구매 관리에서 바로 내려받는다. 작업 폴더와 전용 웹 페이지 코드는 영업일 기준 24시간 안에 크몽 메시지로 보낸다.',
      '파일을 내려받거나 새 글을 열기 전에는 환불된다. 내려받거나 연 뒤에는 환불이 어렵고, 내용이 안내와 다르면 크몽 규정에 따라 환불을 요청할 수 있다. 세금계산서는 발행하지 못한다.',
      '윈도우 10, 11이나 맥 컴퓨터 한 대가 있으면 되고 휴대폰이나 태블릿만으로는 따라 할 수 없다. AI 도구 구독료는 책값과 따로 들 수 있다.',
    ],
  },
  {
    상품: '솔리오 PC 앱과 유료 맞춤 설정',
    사실: [
      { 까지: 판매첫날, 글: '유료 맞춤 설정의 상담 신청은 2027년 1월 4일 월요일부터 받는다. 맡기려는 손님에게 이날부터 신청할 수 있다고 알리고, 아직 오지 않은 날이니 지금 받고 있다고 쓰지 않는다. 이미 신청한 손님에게는 신청을 받았고 상담은 이날부터 차례로 시작한다고 알린다. 무료 웹 체험과 회원용 미리보기판은 지금도 쓸 수 있다.' },
      '유료 맞춤 설정은 1회 49만 원이다. 담당자와 Windows PC 1대에서 주문 업무 하나를 맞춘다. 세금과 총액, 지원 기간, 작업 범위는 시작 전에 서면으로 정한다. 상담을 신청할 때는 결제하지 않고, 아직 신청하지 않은 손님은 https://synk.im/shift/solio/ 의 유료 맞춤 설정 자리에서 상담을 신청한다.',
      '솔리오 앱의 정식 출시는 2027년 2월이다. 지금은 회원이 무료로 쓰는 미리보기판이 있고 Windows 64비트와 macOS 13 이상에서 쓸 수 있다. 설치 파일은 https://synk.im/shift/solio/ 에서 내려받는다.',
    ],
  },
  {
    상품: '한글 이름 선물(이름 포스터와 연습지 PDF, 무료 이름 카드)',
    사실: [
      '한글 이름 포스터와 따라 쓰기 연습지를 담은 두 쪽 PDF를 유료로 만든다. 정해 둔 가격표가 없고 견적은 무료다. 신청만으로 주문이나 결제가 되지 않는다. 아직 신청하지 않은 손님은 https://synk.im/korean/ 의 「한글 이름 PDF 무료 견적 요청」에서 신청한다.',
      '예산(통화 포함)과 구매 시기를 알려 주면 견적을 준비한다. 종이 인쇄나 배송은 안내한 적이 없으니 된다고 약속하지 않는다.',
      '몽골어 이름은 https://synk.im/korean/name/ 에서 무료로 한글로 써 보고 카드로 저장할 수 있고, 카드 아래에서 선물용 PDF의 무료 견적도 청할 수 있다.',
    ],
  },
]);
export const 지금파는것 = (now = Date.now()) => 파는상품.map(({ 상품, 사실 }) => ({ 상품, 사실: 사실.filter((x) => typeof x === 'string' || now < x.까지).map((x) => (typeof x === 'string' ? x : x.글)) }));

/**
 * 위 사실에서 값, 작업 기간, 수정 횟수 앞에 서는 구성 이름과, 답장이 그 구성을 부르는 말. 답장이 다른 구성의 값을 붙였는지 정한것대조.mjs가 본다.
 * 값은 위 문장에서 읽으니 여기에 적지 않는다. 구성을 더하거나 이름을 바꾸면 이 줄도 같은 커밋에서 고친다(tests/문의답장_정한것대조.test.mjs가 짝을 확인한다).
 * 무리는 상품이다. 「기본」이나 「1대1」처럼 다른 이야기에도 쓰는 말(곁말)은 그 상품을 말하던 중일 때만 구성 이름으로 센다
 */
export const 구성이름 = Object.freeze([
  { 이름: '제품 광고 사진 5장', 무리: '사진', 식: /(?:제품|상품|광고)\s?사진|사진\s?(?:5|다섯)\s?장/gu },
  { 이름: '15초 세로 광고', 무리: '영상', 식: /(?:15|십오)\s?초|세로\s?광고/gu },
  // 아래 줄의 정식 이름 「60초 또는 30초 시리즈」에 든 30초만 이 구성으로 세지 않는다. 「30초 영상 3편」은 두 구성을 함께 부른 것으로 읽는다
  { 이름: '30초 광고와 편집본', 무리: '영상', 식: /(?<!60\s?초\s?또는\s?)(?:30|삼십)\s?초|(?:30|삼십)\s?초(?!\s?시리즈)/gu },
  { 이름: '브랜드 필름 60초 또는 30초 시리즈 3편', 무리: '영상', 식: /브랜드\s?필름|(?:60\s?초\s?또는\s?30\s?초\s?)?시리즈|(?:30|삼십)\s?초[가-힣\s]{0,14}?(?:3|세)\s?(?:편|개(?!월|\s?(?:채널|매체)))|(?:3|세)\s?편의?\s?(?:30|삼십)\s?초|60\s?초(?!\s?(?:견적|진단|만에|안에))/gu },
  { 이름: '기업 홍보영상', 무리: '영상', 식: /(?:기업|회사)\s?(?:홍보|소개)\s?영상/gu },
  { 이름: '전자책 기본 구성', 무리: '전자책', 곁말: true, 식: /기본(?=\s?(?:구성|상품|형|은|이|\d|5만))/gu },
  { 이름: '전자책에 질문 세 번을 더한 구성', 무리: '전자책', 곁말: true, 식: /질문권|질문\s?(?:세|3)\s?(?:번|회)|(?:세|3)\s?(?:번|회)(?:까지|의)?\s?질문|질문[을이]?\s?(?:더[한하해]|포함|추가)/gu },
  { 이름: '전자책에 화면 공유까지 더한 구성', 무리: '전자책', 곁말: true, 식: /화면\s?공유|1\s?대\s?1|일대일/gu },
  { 이름: '솔리오 유료 맞춤 설정', 무리: '솔리오', 식: /맞춤\s?설정|솔리오\s?설정/gu },
]);
/** 구성 이름 없이 상품만 부르는 말 */
export const 상품말 = Object.freeze([
  ['사진', /사진/gu], ['영상', /영상|필름|광고(?!\s?(?:사진|집행|대행|비|주|성과|효과))/gu],
  ['전자책', /전자책|매뉴얼|작업\s?폴더|(?<![가-힣])책(?!임|상|장|자|갈)/gu], ['솔리오', /솔리오/gu], ['한글 이름 선물', /한글\s?이름|포스터|연습지/gu],
]);

const 언어이름 = Object.freeze({ ko: '한국어', mn: '몽골어', en: '영어', ru: '러시아어', zh: '중국어', ja: '일본어', vi: '베트남어' });
/**
 * 말 값에서 두 글자 말 코드만 꺼낸다(ko, en-US → en, 꼴이 다르면 빈 글). 등록 화면 언어 칸에 양식 값(메일 주소 같은)이 섞여 와도
 * 그 글을 맥락의 답장말짐작이나 카드에 그대로 싣지 않는다(12-14 GPT GE3)
 */
export const 말코드 = (v) => { const m = /^([a-z]{2})(?:[-_][a-z0-9]{2,8})?$/i.exec(String(v ?? '').trim()); return m ? m[1].toLowerCase() : ''; };
export const 언어말 = (code) => { const k = 말코드(code); return (k && Object.hasOwn(언어이름, k) ? 언어이름[k] : '') || (k ? `${k} 말` : '모르는 말'); };

/** Only the most recent authored question sets the reply language. Prefilled
 * casting text alone must not override a person's other inquiry. */
export function 언어짐작(group) {
  const rows = group.rows || [];
  const actual = [...rows].reverse().filter(r => !캐스팅기본글인가(r.message));
  const target = actual[0] || rows.at(-1);
  return target ? inquiryLanguage(target).language : 'review';
}
export function 답장언어문제(group,draft) {
  if (group.test) return false;
  const rows = group.rows.filter(r=>!캐스팅기본글인가(r.message));
  const row = rows.at(-1) || group.rows.at(-1);
  return !!(row?.responseId && replyProblem(row,draft.body,draft.language));
}

// 등록 이름, 들어온 곳, 화면 언어도 손님 글처럼 이름과 연락처를 가려 싣는다(양식 칸 값이 섞여 올 수 있다, 12-13 GPT GD4)
const 등록요약 = (reg, 이름들 = []) => (reg
  ? `${글가림(String(reg.label || '').replace(/\s*·\s*/g, ', '), 이름들)}(들어온 곳 ${글가림(String(reg.source || '모름'), 이름들)}, 화면 언어 ${글가림(언어말(reg.language), 이름들)}${reg.resubmitted ? ', 같은 주소로 다시 등록함' : ''}${reg.waitlistOnly ? ', 출시 알림 대기 명단' : ''})`
  : '');
const 상태말 = Object.freeze({ new: '새 문의', reviewing: '확인 중', replied: '답장함', closed: '닫음' });

const 때글 = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
/**
 * 발송 기록과 우리 보내기의 시각 하나를 ms로 읽는다(숫자 ms와 ISO 글 둘 다). 읽지 못하거나 Date가 나타낼 수 없는 시각은 null이다.
 * 문의 접수의 발송 기록(실행.mjs 발송기록), 맥락의 메일 답장과 우리 답장 견주기가 모두 이 함수 하나로 읽는다(12-14 GPT GD6 · GE6 · GE7)
 */
export const 시각읽기 = (v) => {
  const ms = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Date.parse(v) : NaN;
  return Number.isFinite(ms) && Math.abs(ms) <= 8.64e15 ? ms : null;
};

/** 손님께 이미 나간 답의 온 글을 담는 칸. 정한것대조.mjs만 읽는다. 이름이 글자가 아니라 JSON으로 옮길 때 빠지므로 모델에는 가지 않는다 */
export const 보낸온글 = Symbol('보낸온글');
/**
 * 모델에 줄 맥락(한국어 칸 이름의 JSON). 손님 글은 다듬어서(이름, 메일, 전화 가림) 싣고, 메일 주소는 싣지 않는다.
 * 답과 메일은 아는 것만 따로 싣고, 답 칸 글을 발송 기록과 시각으로 잇지 않는다(12-13 GPT GA2 · GA3 · GA5 · GA6, 시각 창 없음):
 *   우리가보낸답 · 우리가보낸때: 우리 원장의 보낸 카드가 이 문의를 맡아 보낸 본문과 보낸 때, 제목(보낸행덧씌우기의 sentByUs)
 *   메일답장: 문의 접수에 남은 이 문의의 마지막 발송 기록(때와 제목, 본문은 모름). 보낸기록들은 회차 처음에 읽은 Map(문의 id → { at, subject })이다.
 *     우리 보내기의 기록 시각(sentByUs.recordAt, 서버 시각)과 같으면 그 메일은 우리 답장이라 따로 싣지 않고, 그보다 뒤면 우리답장뒤다른메일답장으로 싣는다
 *   답칸글_나간본문인지모름: 메일 기록이 있거나 답장함이거나 우리가 답한 문의의 답 칸 글 가운데 우리가 보낸 본문이 아닌 것
 * 사람이 보낸 뒤 답 칸을 고치거나 다른 답을 따로 보낸 문의에서, 손님이 받지 않았을 수 있는 글을 받은 답으로 읽지 않게 한다
 */
export function 맥락만들기(group, { now = Date.now(), 표 = 사실표, 보낸기록들 = null } = {}) {
  const 모두 = [...group.rows, ...group.history];
  const 이름들 = 손님이름들(모두);
  const 답칸 = (r, 최대 = 600) => {
    // 발송 기록과 우리 보내기의 시각은 시각읽기 하나로 읽는다(숫자 ms와 ISO 글). 읽지 못하거나 나타낼 수 없는 시각의 기록은 없는 것으로 본다
    // (맥락 만들기가 멈추지 않게, 12-13 카본 E4, 12-14 GPT GE6 · GE7)
    const 날기록 = 보낸기록들?.get?.(r.id) || null;
    const 날때 = 시각읽기(날기록?.at);
    const 보냄 = 날기록 && 날때 !== null ? { ...날기록, at: 날때 } : null;
    const 우리 = r.sentByUs && typeof r.sentByUs === 'object' && String(r.sentByUs.body || '').trim() ? r.sentByUs : null;
    const 우리본문 = 우리 ? String(우리.body).trim() : '';
    const 우리기록때 = 시각읽기(우리?.recordAt);
    const 우리때 = 우리기록때 ?? 시각읽기(우리?.at);
    // 문의 접수의 발송 기록은 문의마다 마지막 하나다. 우리 보내기의 기록 시각과 같으면 마지막 메일이 우리 답장이고, 뒤면 그 뒤에 따로 나간 메일이다
    const 우리것 = Boolean(보냄 && 우리 && 우리기록때 !== null && 우리기록때 === 보냄.at);
    const 우리뒤 = Boolean(보냄 && 우리 && 우리기록때 !== null && 보냄.at > 우리기록때);
    const 제목글 = (s) => (s ? `(제목: ${손님글다듬기(s, 120, 이름들)})` : '');
    const 답칸글 = String(r.replyDraft || '').trim();
    return {
      ...(우리 ? { 우리가보낸답: 손님글다듬기(우리본문, 최대, 이름들), 우리가보낸때: `${우리때 !== null ? 때글(우리때) : '때 모름'}${제목글(우리.subject)}` } : {}),
      ...(보냄 && !우리것 ? { [우리뒤 ? '우리답장뒤다른메일답장' : '메일답장']: `${때글(보냄.at)}${제목글(보냄.subject)}` } : {}),
      ...(답칸글 && 답칸글 !== 우리본문 && (보냄 || 우리 || r.status === 'replied') ? { 답칸글_나간본문인지모름: 손님글다듬기(답칸글, 최대, 이름들) } : {}),
    };
  };
  const 행글 = (r, 답할) => ({
    // 접수 시각을 읽지 못한 행은 지금 시각으로 꾸미지 않고 모른다고 싣는다(기다린 시간과 같게, 12회차 GPT)
    언제: 시각값(r) ? new Date(시각값(r)).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '접수 시각 모름',
    // 유형, 분류, 등록도 이름과 연락처를 가려 싣는다(12-13 GPT GD4)
    문의유형: 글가림(String(r.type || '').replace(/\s*·\s*/g, ', '), 이름들),
    분류: 글가림([r.classification?.category, r.classification?.label].filter(Boolean).join(', '), 이름들),
    상태: 답할 ? '답장 기다림' : (상태말[r.status] || 글가림(String(r.status || ''), 이름들)),
    ...(r.registration ? { 등록: 등록요약(r.registration, 이름들) } : {}),
    ...(캐스팅기본글인가(r.message) ? { 표시: '캐스팅북 양식의 기본 문장 그대로(손님이 고쳐 쓴 것 없음)' } : {}),
    // 가게 한 장은 열여섯 줄을 다 읽어야 답을 쓸 수 있어 통째로 싣는다(줄마다의 한도를 더하면 8,600자다, packages/shop-sheet/shop-sheet.mjs)
    글: 손님글다듬기(r.message, !답할 ? 400 : 세가지행인가(r) ? 10_000 : 1500, 이름들),
    // 답장함 문의와, 문의 접수에 메일을 보낸 기록이 있는 문의의 답을 싣는다. 사람이 따로 보내고 닫은 답(12-13 GPT GA3)과, 답을 보낸 뒤
    // 다시 연 문의에 먼저 나간 답(GA1)도 새 초안이 읽고 쓴다. 우리가보낸답은 우리 원장이 보낸 답뿐이다(GA2 · GA3)
    ...답칸(r),
  });
  // 화면 사실은 모델에 싣는 행(답할 문의와 실은 최근 기록 여섯)에서만 찾고, 이번 문의에서 찾은 것인지 지난 기록에서만 찾은 것인지 적는다
  // (싣지 않은 옛 기록의 화면 사실이 이번 문의의 것처럼 들어가지 않게, 11회차 GPT)
  const 실은기록 = group.history.slice(-6);
  const 맞은 = 사실찾기(group.rows, 실은기록, 표);
  return {
    답할문의: group.rows.map((r) => 행글(r, true)),
    같은주소의다른기록: 실은기록.map((r) => 행글(r, false)),
    기다린시간: group.oldestAt ? `${기다린시간(group, now)}시간` : '모름(접수 시각을 읽지 못함)',
    답장말짐작: 언어짐작(group),
    ...(group.rows.some(row=>row.responseId)&&!group.test ? {문의언어확인:true} : {}),
    공통사실: [...공통사실],
    화면과사실: 맞은.map(({ f, 지난 }) => ({ 화면: f.화면, 어디서: 지난 ? '같은 주소의 지난 기록' : '이번 문의', 사실: [...f.사실] })),
    지금파는것: 지금파는것(now),
    [보낸온글]: [...group.rows, ...실은기록].map((r) => 답칸(r, 20_000)),
  };
}
const 맞나 = (f, r) => { try { return Boolean(f.맞음(r)); } catch { return false; } };
/** 사실표에서 이번 문의(rows)나 실은 지난 기록에 맞은 화면 → [{ f, 지난: 지난 기록에서만 찾았나 }] */
function 사실찾기(rows, 실은기록, 표) {
  return 표.map((f) => ({ f, 지금: rows.some((r) => 맞나(f, r)), 지난: 실은기록.some((r) => 맞나(f, r)) }))
    .filter((x) => x.지금 || x.지난).map(({ f, 지금 }) => ({ f, 지난: !지금 }));
}
// 카드의 화면 이름 뒤에 붙여 지난 기록에서만 찾은 화면을 가른다
export const 지난화면표 = ' (지난 기록)';
/** 맥락에 맞은 화면 이름들(카드의 「찾은 맥락」에 쓴다). 모델에 실은 행에서만 찾고, 지난 기록에서만 찾은 화면은 이름 뒤에 지난화면표를 붙인다 */
export const 맞은화면들 = (group, 표 = 사실표) => 사실찾기(group.rows, group.history.slice(-6), 표).map(({ f, 지난 }) => `${f.화면}${지난 ? 지난화면표 : ''}`);

// 링크 거름: 대소문자를 가리지 않고 https://, http://, www. 로 시작하는 주소와 맨 도메인(어떤 끝이든, example.edu 포함)까지 찾는다.
// 메일 앱은 이런 글을 누를 수 있는 링크로 바꾸므로 synk.im 밖이면 모두 거절한다(12-12 GPT GB7). 정해 둔 끝 목록에 기대지 않는다(12-13 GPT GD6).
// 도메인 끝이 아닌 흔한 파일 끝(report.pdf 같은)만 뺀다
const 허용주소 = /^(?:https:\/\/)?(?:www\.)?synk\.im(?:\/[^\s?#]*)?$/i;
const 파일끝 = new Set(['pdf', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'txt', 'hwp', 'hwpx', 'docx', 'xlsx', 'pptx', 'csv', 'mp3', 'wav', 'm4a']);
// 경계는 로마자와 숫자로만 본다(「example.com에서」, 「은example.com」처럼 한글 조사가 붙어도 찾는다). 주소 뒤에 바로 붙은 한글, 키릴 글자는 주소에 넣지 않는다
// 주소 글자는 영문, 숫자와 주소에 흔한 기호만 받는다. 괄호, 쉼표, 따옴표, 전각 문장부호, 한글, 키릴 문자에서 끊고 그 뒤에 이어진 주소는 따로 찾는다
// (「https://synk.im/world/(https://밖)」처럼 synk.im 주소에 붙인 밖 주소가 한 덩어리로 허용되지 않게, 12-13 카본 D1)
const 주소글자 = 'A-Za-z0-9\\-._~:/?#@!$&*+=%;';
// https://, http://, www.로 시작하는 주소의 호스트 자리는 한글, 키릴 문자, 기호 글자도 읽는다(「https://한글.한국/」, 「https://☕.ws/」 같은 국제 도메인,
// 12-13 GPT GD6 · GA8). 경로(/, ?, # 뒤)는 주소 글자만 읽어, 경로 뒤에 붙은 한글 낱말과 그 뒤의 다른 주소를 synk.im 경로로 삼키지 않는다(GA2).
// 맨 도메인은 로마자 도메인부터 찾되, 뒤에 포트(:숫자)나 /, ?, # 가 이어지면 그 뒤까지 읽고(「synk.im?utm」을 synk.im으로 잘라 허용하지 않게, 12-13 GPT D1),
// 끝에 붙은 한글이나 키릴 글자 뒤에 점과 낱말이 또 이어지면 한 주소로 읽는다(「synk.im에서.com」처럼 다른 도메인이 되는 글을 허용하지 않게).
// 글자만으로 된 맨 도메인(「한글.한국」)은 찾지 않는다. 띄어 쓰지 않은 문장(「안녕하세요.감사합니다」)과 가를 수 없고 메일 앱도 주소로 잘 바꾸지 않는다(한계)
const 호스트글자 = 'A-Za-z0-9\\-._~:@!$&*+=%;\\p{L}\\p{N}\\p{M}\\p{So}';
// 맨 도메인 끝 바로 뒤의 줄표는 그 뒤의 낱말까지 한 덩어리로 읽는다. 몽골어처럼 줄표 뒤에 붙인 조사(「example.com-оос」)는 조사뗌이 떼어 주소를 보고,
// 줄표 뒤가 로마자(「synk.im-abc」)면 다른 주소로 보아 거절한다(12-14 GPT GE4)
// 맨 도메인 앞 경계는 로마자, 숫자, @(메일 주소), 점만 본다. 슬래시나 줄표 바로 뒤의 맨 도메인(「유튜브/youtube.com」, 「-example.com」, 「//evil.com」)도
// 찾는다. 앞 주소의 경로는 그 주소가 이미 읽었으니 다시 찾지 않는다(12-14 카본 E1)
const 링크후보식 = new RegExp(`(?:https?:\\/\\/|www\\.)[${호스트글자}]+(?:[\\/?#][${주소글자}]*)?|(?<![A-Za-z0-9@.])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+([a-z]{2,24})(?![A-Za-z0-9])((?:-[\\p{L}\\p{N}][\\p{L}\\p{N}-]*)?(?:[\\p{L}\\p{N}-]*\\.[\\p{L}\\p{N}][\\p{L}\\p{N}-]*)*(?::\\d{1,5})?(?:[\\/?#][${주소글자}]*)?)`, 'giu');
// 파일 이름(「report.pdf」, 「report.pdf에서」, 「report.pdf-ийг」)만 뺀다. 파일 끝 뒤에 다른 도메인, 포트, 경로가 이어지면(「brochure.pdf/evil.com」,
// 「site.txt.한국」) 주소로 본다(12-14 카본 E1)
const 파일이름인가 = (m) => Boolean(m[1]) && 파일끝.has(m[1].toLowerCase()) && /^(?:-[^\x00-\x7F]+)?$/u.test(m[2] || '');
const 링크들 = (글) => [...String(글 || '').matchAll(링크후보식)].filter((m) => !파일이름인가(m)).map((m) => m[0]);
/** 본문 끝 표시. 승인함 카드에서 보낼 본문 바로 뒤에 붙어 본문이 어디서 끝나는지 보인다(그 뒤 칸은 메일에 실리지 않는다, 12-12 GPT GA13 · GB5) */
export const 본문끝 = '(본문 끝: 승인하면 여기까지 손님께 나가요)';
// 카드의 칸 이름. 보낼 제목이나 본문에 이 줄이 있으면 카드에서 칸 경계를 속일 수 있어 거절한다
const 칸이름들 = Object.freeze(['찾은 맥락', '보내기 전에 확인할 것', '보낼 제목', '보낼 본문', '뜻(한국어)', '뜻(따로 직역한 한국어)']);
const 칸이름줄인가 = (줄) => { const s = 줄.trim(); return 칸이름들.includes(s) || /^말 검사\(/.test(s) || s.includes(본문끝); };
// 밖 링크: synk.im 밖 주소(대소문자, www., 맨 도메인 포함)
// 로마자 도메인 끝에 바로 붙은 한글, 키릴 조사(「https://synk.im에서」)는 주소에서 뗀다. 조사 뒤에 점이나 경로가 또 이어지면 떼지 않는다(그때는 다른 주소다)
// 몽골어처럼 줄표를 사이에 두고 붙이는 조사(「synk.im-ээс」)도 뗀다
const 조사뗌 = (u) => u.replace(/^((?:https?:\/\/)?(?:www\.)?(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,24})-?[^\x00-\x7F]+$/u, '$1');
const 밖링크들 = (글) => 링크들(글).map((u) => 조사뗌(u.replace(/[.,;:!?]+$/, ''))).filter((u) => !허용주소.test(u));
// 프로토콜 표시(https://, http://)와 www.는 글 어디에 있든 그 자리에서 synk.im으로 시작해야 한다. 후보식이 앞 덩어리에 삼키거나(「guide.pdf:https://밖」),
// 읽지 못하는 글자로 시작하는 주소를 놓쳐도 여기서 한 번 더 거른다(12-13 GPT GA2 · GA8). synk.im 바로 뒤의 조사(「에서」, 「-ээс」)는 받는다
const 표시식 = /https?:\/\/|(?<![\p{L}\p{N}.\-])www\./giu;
const 우리로시작 = /^(?:https?:\/\/)?(?:www\.)?synk\.im(?![A-Za-z0-9_@]|-[A-Za-z0-9]|:\d|\.[\p{L}\p{N}])/iu;
const 밖표시수 = (글) => { const s = String(글 || ''); return [...s.matchAll(표시식)].filter((m) => !우리로시작.test(s.slice(m.index))).length; };

// 인사 줄: 본문 첫 문장(첫 줄에서 첫 마침표, 물음표, 느낌표까지)은 이름 없는 정해진 인사만 받는다. 「서연, 안녕하세요」, 「Dear Mina」처럼
// 이름 목록이 놓친 이름이 부름말로 들어오는 것을 한 번에 막는다(12-13 4회차 설계, Fable 검토). 표에 없는 말은 보지 않는다(한계)
const 인사들 = Object.freeze({
  ko: ['안녕하세요', '안녕하세요 synk입니다', '안녕하세요 synk 팀입니다', '안녕하세요 synk팀입니다', '고객님 안녕하세요', '안녕하세요 고객님'],
  en: ['hello', 'hi', 'hello there', 'hi there', 'greetings', 'good day', 'good morning', 'good afternoon', 'good evening', 'dear customer', 'dear sir or madam', 'hello from synk', 'hello from the synk team'],
  mn: ['сайн байна уу', 'сайн уу', 'эрхэм хэрэглэгч ээ', 'хүндэт хэрэглэгч ээ', 'сайн байна уу эрхэм хэрэглэгч ээ'],
  ru: ['здравствуйте', 'добрый день', 'добрый вечер', 'доброе утро', 'уважаемый клиент'],
  zh: ['您好', '你好'],
  ja: ['こんにちは', 'お問い合わせありがとうございます'],
  vi: ['xin chào', 'kính chào quý khách'],
});
/** 말마다 보기로 드는 인사(초안 지시문과 걸린 까닭에 쓴다) */
export const 인사보기 = Object.freeze({ ko: '안녕하세요.', en: 'Hello,', mn: 'Сайн байна уу?', ru: 'Здравствуйте!', zh: '您好！', ja: 'こんにちは。', vi: 'Xin chào,' });
const 첫문장 = (body) => String(body || '').split('\n')[0].split(/(?<=[.?!。？！~])/u)[0];
const 인사꼴 = (s) => s.toLowerCase().replace(/[.,!?。！？，、~:;…"'“”«»()]/gu, ' ').replace(/\s+/g, ' ').trim();
/** 본문 첫 문장이 그 말의 정해진 인사인가(표에 없는 말은 참). 표는 제 속성인 배열만 본다(「constructor」 같은 말 코드로 멈추지 않게, 12-14 GPT GE8) */
export const 인사줄맞나 = (language, body) => {
  const 표 = typeof language === 'string' && Object.hasOwn(인사들, language) ? 인사들[language] : null;
  return !Array.isArray(표) || 표.includes(인사꼴(첫문장(body)));
};
const 인사예글 = (language) => (typeof language === 'string' && Object.hasOwn(인사보기, language) ? 인사보기[language] : 인사보기.en);

/**
 * 초안 검사 → 문제 목록(빈 배열이면 통과). 사람이 쓴 초안(초안올리기), 모델 초안, 올리기 직전이 같은 검사를 지난다.
 * 보낼 제목과 본문은 승인함 카드에 보일 모습(가림, 줄바꿈, 제어 문자)과 같아야 한다(보신 글 그대로 나가게). 링크는 synk.im만 받는다.
 * 본문 첫 문장은 이름 없는 정해진 인사여야 한다. 뜻, 맥락, 확인할 것에는 카드 칸 이름이나 본문 끝 표시와 같은 줄을 넣지 않는다.
 * 이름들을 주면 그 이름이 든 초안을 거절한다. 문제 글에는 초안 속 주소나 이름을 옮겨 적지 않는다(오류 기록과 모델 재요청으로 새지 않게).
 */
export function 초안검사(d, { 이름들 = [] } = {}) {
  const 문제 = [];
  if (!d || typeof d !== 'object') return ['초안이 비었다'];
  const { language, subject, body, korean = '', context = '', check = [] } = d;
  if (typeof language !== 'string' || !/^[a-z]{2}$/.test(language)) 문제.push('language는 두 글자 말 코드다(ko, en, mn 등)');
  if (typeof subject !== 'string' || !subject.startsWith(제목머리)) 문제.push(`제목은 「${제목머리}」로 시작한다`);
  else {
    if (/[\r\n]/.test(subject)) 문제.push('제목은 한 줄이다');
    if (subject.length > 200 || subject.trim().length <= 제목머리.length + 2) 문제.push('제목은 3자 넘고 200자 안이다');
    if (상세모습(subject) !== subject) 문제.push('제목에 메일 주소, 전화번호, 주소, 비밀값이나 제어 문자처럼 승인함에서 가려지거나 바뀌는 글이 있다');
    // 제목은 synk.im을 포함해 어떤 링크도 받지 않는다(본문과 같은 거름으로 www.와 맨 도메인까지, 12-13 GPT GB16)
    // 본문과 같은 두 꼴(부호를 점으로, 부호와 로마자 밖 글자 뒤 마침표를 문장 끝으로)로 본다(「참고하세요。example.com」, 13회차 GPT)
    const 제목링크글 = subject.replace(/[\u3002\uFF0E\uFF61]/gu, '.');
    const 제목끝글 = subject.replace(/[\u3002\uFF0E\uFF61]/gu, ' ').replace(/(?<=[^\x00-\x7F])\./gu, '. ');
    if (/https?:\/\//i.test(subject) || 링크들(제목링크글).length || 링크들(제목끝글).length) 문제.push('제목에는 링크를 넣지 않는다');
  }
  if (typeof body !== 'string' || !body.trim()) 문제.push('본문이 비었다');
  else {
    if (body.length > 본문최대) 문제.push(`본문은 ${본문최대}자 안이다(지금 ${body.length}자)`);
    if (상세모습(body) !== body) 문제.push('본문에 메일 주소, 전화번호, 쿼리 붙은 주소, 비밀값이나 제어 문자처럼 승인함에서 가려지거나 바뀌는 글이 있다');
    // 메일 앱과 주소 해석은 「。」「．」「｡」를 도메인의 점으로 읽는다. 점으로 바꾼 뒤 거른다(「https://synk.im。com/」, 11회차 GPT).
    // 그 부호와 로마자 밖 글자 뒤의 마침표를 문장 끝으로 보아 빈칸을 둔 글도 함께 거른다(「참고하세요。example.com」, 「참고하세요.example.com」처럼
    // 문장 끝 바로 뒤에 붙은 맨 도메인을 놓치지 않게, 12회차 GPT)
    const 링크글 = body.replace(/[\u3002\uFF0E\uFF61]/gu, '.');
    const 끝글 = body.replace(/[\u3002\uFF0E\uFF61]/gu, ' ').replace(/(?<=[^\x00-\x7F])\./gu, '. ');
    const 밖 = Math.max(밖링크들(링크글).length, 밖링크들(끝글).length);
    const 표시 = Math.max(밖표시수(링크글), 밖표시수(끝글));
    // 문제 글에는 주소를 옮기지 않고 개수만 적는다(주소에 손님 이름이 들어 있을 수 있다, 12-13 GPT GD4)
    if (밖 || 표시) 문제.push(`synk.im 밖 링크 ${Math.max(밖, 표시)}개는 쓰지 않는다(맨 도메인 포함)`);
    if (/\{\{|\}\}|\*\*|^#+\s/m.test(body)) 문제.push('채우지 않은 자리나 마크다운 기호가 있다');
    if (body.split('\n').some(칸이름줄인가)) 문제.push('본문에 카드 칸 이름(보낼 본문, 뜻 등)이나 본문 끝 표시와 같은 줄이 있다');
    if (typeof language === 'string' && /^[a-z]{2}$/.test(language) && !인사줄맞나(language, body)) 문제.push(`본문 첫 문장은 이름이나 다른 부름말 없이 정해진 인사 한마디로 쓴다(예: 「${인사예글(language)}」)`);
  }
  for (const [이름, 글] of [['제목', subject], ['본문', body], ['뜻', korean]]) {
    if (typeof 글 === 'string' && /[·—]/.test(글)) 문제.push(`${이름}에 가운뎃점이나 긴 줄표가 있다`);
  }
  if (language !== 'ko' && !(typeof korean === 'string' && korean.trim())) 문제.push('한국어가 아닌 답장은 korean에 뜻을 적는다');
  if (typeof korean === 'string' && korean.length > 2500) 문제.push('korean은 2500자 안이다');
  if (typeof context !== 'string' || context.length > 700) 문제.push('context는 700자 안의 글이다');
  if (!Array.isArray(check) || check.length > 4 || check.some((x) => typeof x !== 'string' || x.length > 240)) 문제.push('check는 240자 안의 글 4개까지다');
  // 덧붙이는 칸에 카드 칸 이름 줄이 있으면 승인함에서 칸 경계를 속일 수 있다(12-13 GPT GB13)
  const 덧칸 = [korean, context, ...(Array.isArray(check) ? check : [])].filter((x) => typeof x === 'string');
  if (덧칸.some((x) => x.split('\n').some(칸이름줄인가))) 문제.push('뜻, 맥락, 확인할 것에 카드 칸 이름(보낼 본문 등)이나 본문 끝 표시와 같은 줄이 있다');
  const 모두글 = [subject, body, korean, context, ...(Array.isArray(check) ? check : [])].filter((x) => typeof x === 'string').join('\n');
  if (이름있음(모두글, 이름들)) 문제.push('초안에 손님 이름이 있다(인사와 맥락에 이름을 넣지 않는다)');
  return 문제;
}

/** 「확인할 것」 가운데 개인정보 요청으로 보인다고 적은 줄. 이 줄이 있는 초안에는 견적을 붙이지 않는다(견적.mjs 권리경고) */
export const 권리줄인가 = (x) => /^\s*개인정보\s*요청/.test(x);
/** 코드가 찾은 줄을 AI가 적은 「확인할 것」 앞에 싣는다. 개인정보 요청 줄은 늘 맨 앞에 두고, 네 줄을 넘으면 남은 줄을 마지막 줄에 이어 적는다 */
export function 확인합치기(찾은, check) {
  const 적은 = Array.isArray(check) ? check : [];
  const 줄 = [...적은.filter(권리줄인가), ...찾은, ...적은.filter((x) => !권리줄인가(x))];
  return 줄.length > 4 ? [...줄.slice(0, 3), 줄.slice(3).join(' / ').slice(0, 240)] : 줄;
}

/**
 * 카드 지문: 묶음 열쇠, 시험 여부, 답할 행 id들, 보낼 제목과 본문, 그 묶음에서 몇 번째로 올린 카드인지(n). 같은 글을 다시 써도 새 카드가 되고,
 * 원장의 초안이 승인한 카드와 같은지 실행 직전에 다시 맞춘다. 묶음 열쇠와 시험 여부를 넣어 다른 분이나 시험 카드와 겹치지 않는다(12-13 GPT GB5)
 */
export function 카드지문({ refId = '', test = false, rowIds, subject, body, n = 1 }) {
  const 값 = JSON.stringify({ ref: String(refId), test: Boolean(test), ids: [...rowIds].sort(), subject, body, n });
  return `iq3:${crypto.createHash('sha256').update(값).digest('hex').slice(0, 40)}`;
}

/**
 * 거절 서명: 답할 행 id들과 그 행들의 글 지문. 보내지 않기로 한 카드의 서명을 묶음에 적어 두고, 같은 행이 같은 글로 남아 있는 동안은 다시 쓰지 않는다.
 * 글 지문은 분류를 보지 않으므로 분류기만 다시 돌아서는 거절한 문의가 되살아나지 않는다. 새 문의나 고친 글은 서명이 달라 새로 쓴다(12-13 마)
 */
export function 거절서명(rows) {
  const 행들 = [...(rows || [])].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const 글 = crypto.createHash('sha256').update(JSON.stringify(행들.map((r) => [r.id, 행글지문(r)]))).digest('hex').slice(0, 16);
  return `${행들.map((r) => r.id).join(',')}#${글}`;
}

// ── 수명 표(12-13 4회차 설계, Fable 검토) ────────────────────────────────────────────────────────────
/** 승인 버스 항목 상태 가운데 아직 결정을 기다리거나 실행 중인 것 */
export const 버스산것 = Object.freeze(['sending', 'pending', 'approved', 'rejected', 'executing', 'executing_reject']);
/** 수명 표가 다루는 버스 상태(null은 항목 없음)와 원장 카드 상태 */
export const 버스상태들 = Object.freeze([null, ...버스산것, 'done', 'done_rejected', 'failed', 'needs_reconciliation', 'superseded']);
export const 카드상태들 = Object.freeze(['pending', 'sending', 'uncertain', 'sent', 'failed', 'skipped', 'superseded', 'rejected']);
/**
 * 원장 카드 한 장과 그 지문의 승인 버스 항목 상태(지문별 마지막 항목, 없으면 null)로 할 일을 정한다. 앞일맞추기, 초안 회차의 대기 건너뜀,
 * 결정 회차의 머리 검사가 모두 이 함수만 본다(순수 함수).
 *   지금카드: 이 카드가 그 묶음의 마지막 카드인가. 올림대기: 원장에 적고 아직 승인함에 못 올린 카드(다시 올리기가 맡는다). 흔적: 나간 흔적이 보이는가
 * → { 상태: 바꿀 카드 상태(그대로면 null), 까닭, 다시쓰기, 거절기록, 대기: 승인함에서 결정을 기다리는 산 카드, 보내기: 지금 보내도 되는 카드 }
 * 불변식: pending 카드는 보내기 요청을 낸 적이 없다(결정 회차가 요청 전에 sending을 먼저 적는다). 그래서 버스에서 죽은 대기 카드는 나간 메일 없이 닫는다.
 *   sending 카드가 버스에서 죽으면 나갔는지 모름(uncertain)이 된다. uncertain은 닫지 않는 상시 상태로, 나간 흔적(→ sent)이나 사람의 풀기(→ failed)로만 끝난다.
 */
export function 수명판정({ 카드, 버스 = null, 지금카드 = false, 올림대기 = false, 흔적 = false } = {}) {
  const 판 = (o = {}) => ({ 상태: null, 까닭: '', 다시쓰기: false, 거절기록: false, 대기: false, 보내기: false, ...o });
  const 닫기 = (상태, 까닭, o = {}) => 판({ 상태, 까닭, ...o });
  const s = 카드?.state;
  if (s === 'pending') {
    // 버스 항목 없음: 원장에 적고 못 올린 지금 카드는 다시 올리기가 맡고, 올렸다고 적었는데 없으면 죽은 카드다
    if (버스 === null) return 올림대기 && 지금카드 ? 판({ 까닭: 'NOT_POSTED' }) : 닫기('failed', 'CARD_GONE', { 다시쓰기: 지금카드 });
    if (버스 === 'executing') return 지금카드 ? 판({ 보내기: true }) : 닫기('superseded', 'SUPERSEDED');
    if (버스산것.includes(버스)) return 판({ 대기: true });
    if (버스 === 'done_rejected') return 닫기('rejected', 'REJECTED', { 거절기록: 지금카드 });
    if (버스 === 'superseded') return 닫기('superseded', 'SUPERSEDED', { 다시쓰기: 지금카드 });
    // done, failed, needs_reconciliation, 모르는 상태: 보내기를 시작하지 않은 채 버스에서 끝났다
    return 닫기('failed', 'STALE_CLAIM', { 다시쓰기: 지금카드 });
  }
  if (s === 'sending') {
    if (흔적) return 닫기('sent', 'SENT_EARLIER');
    if (버스 === 'executing') return 판({ 보내기: true });
    if (버스 === 'approved') return 판({ 대기: true });
    // 버스가 더는 다시 시도하지 않는다(보내다 끊긴 회차, 45분 넘은 실행 등): 그 요청이 나갔을 수 있다
    return 닫기('uncertain', 'STALE_SEND');
  }
  if (s === 'uncertain') return 흔적 ? 닫기('sent', 'SENT_EARLIER') : 판({ 까닭: 'UNCERTAIN' });
  // 닫힌 카드(sent, failed, skipped, superseded, rejected)와 모르는 상태는 그대로 둔다
  return 판({ 까닭: s === 'sent' ? 'SENT_EARLIER' : s === 'superseded' ? 'SUPERSEDED' : 'CLOSED' });
}

const 줄임 = (글, 최대) => (글.length > 최대 ? `${글.slice(0, Math.max(0, 최대 - 8))}(뒤는 줄임)` : 글);
/** 말 검사가 돌려줄 수 있는 판정(그 밖은 검사를 받지 못한 것이다) */
export const 판정값들 = Object.freeze(['정상', '어색', '파손']);
export const 제목칸 = (subject) => `보낼 제목\n${subject}`;
export const 본문칸 = (body) => `보낼 본문\n${body}\n${본문끝}`;
/** 카드에 빠짐없이 그대로 보여야 하는 글(보낼 제목, 보낼 본문, 본문 끝 표시). 보내기 직전에 승인함이 보인 글에 이것이 들어 있는지 본다 */
export const 필수글 = (draft) => `${제목칸(draft.subject)}\n\n${본문칸(draft.body)}`;
/** 운영 승인함이 이 카드 글을 보이는 모습(승인 동기화와 같은 가림, 줄바꿈, 4,500자 한도) */
export const 승인함보임 = (s) => 가림모듈().상세보임(s);

/**
 * 선택 칸 가림: 뜻, 맥락, 확인할 것과 말 검사 글(직역, 문제)에서 메일, 전화, 주소 쿼리, 비밀값과 찾은 이름을 가린다. 원장과 카드에는 가린 글만 둔다.
 * 보낼 제목과 본문은 손대지 않는다(초안검사가 이름과 가려질 글이 없어야 통과시킨다). 가린 뒤에 다시 검사해 가림으로 늘어난 글도 한도 안에 둔다(12-13 사)
 */
export function 선택칸가림(draft, review = null, 이름들 = []) {
  const 가려 = (s) => 글가림(s, 이름들);
  // 원장과 카드에 남는 말 검사는 정해 둔 칸(판정, 직역, 문제, 맞춤법 의심 낱말)만 가려서 둔다. 문제 수는 검사를 마친 뒤 20개로 줄인다(12-13 GPT GD3 · GC5)
  const 목록 = (x) => (Array.isArray(x) ? x : []);
  return {
    // 초안은 정해 둔 여섯 칸만 남긴다(손초안에 섞여 온 다른 칸이 검사와 가림 없이 원장과 카드로 가지 않게, 12-13 GPT GD2)
    draft: { language: draft?.language, subject: draft?.subject, body: draft?.body, korean: 가려(draft?.korean), context: 가려(draft?.context), check: 목록(draft?.check).map(가려) },
    review: review ? {
      // 판정은 정해 둔 세 값만 그대로 두고 그 밖의 값은 「판정 못 함」으로 바꾼다(판정 칸에 섞여 온 손님 이름이 원장과 카드에 남지 않게, 12-14 GPT GE5)
      // 가린 뒤 직역이 비면(제어 문자만 든 직역 등) 판정도 「판정 못 함」으로 내린다(카드가 「문법: 정상」으로 보이면서 뜻만 모델의 한국어로 바뀌지 않게, 11회차 카본 E6)
      verdict: 판정값들.includes(review.verdict) && String(가려(review.literal) ?? '').trim() ? review.verdict : '판정 못 함', literal: 가려(review.literal), problems: 목록(review.problems).slice(0, 20).map(가려),
      // 맞춤법 칸은 쓰지 않는다(밖 맞춤법 서비스를 끔). 들어온 값은 버리고 늘 비워 원장과 카드, 이름 검사에 남기지 않는다(12-14 Fable 설계 검토 B′, 12회차 GPT)
      spelling: null,
    } : review,
  };
}
/** 말 검사 글(판정, 직역, 문제, 맞춤법 의심 낱말)에 손님 이름이 보이는가(본문에 이름을 다른 글자로 적은 것으로 본다, 판정 칸도 본다 12-14 GPT GE5) */
// 판정이 정해 둔 세 낱말(정상, 어색, 파손)이면 그 칸은 보지 않는다. 이름 칸이 「김정상」인 분의 「정상」 판정을 이름으로 읽어 모든 카드를 거절하지 않게 한다(14회차 GPT)
export const 검사에이름 = (review, 이름들) => Boolean(review)
  && 이름있음([판정값들.includes(review.verdict) ? '' : String(review.verdict ?? ''), review.literal, ...(Array.isArray(review.problems) ? review.problems : [])].join('\n'), 이름들);

// 뜻 칸: 말 검사 직역이 있으면 그것, 없으면 한국어가 아닌 답장의 korean. 한국어 답장은 없다
// 빈칸만 든 직역이나 뜻은 없는 것으로 본다(12-13 카본 D5)
const 뜻칸 = (draft, review) => (String(review?.literal ?? '').trim() ? { 머리: '뜻(따로 직역한 한국어)', 내용: String(review.literal).trim() }
  : draft?.language !== 'ko' && String(draft?.korean ?? '').trim() ? { 머리: '뜻(한국어)', 내용: String(draft.korean).trim() } : { 머리: '', 내용: '' });
// 덧붙이는 칸 내용 속 카드 칸 이름 줄은 다른 말로 바꿔 싣는다(말 검사 직역 같은 모델 글이 칸 경계를 속이지 않게, 12-13 GPT GB13)
const 칸줄바꿈 = (글) => 글.split('\n').map((줄) => (칸이름줄인가(줄) ? '(카드 칸 이름과 같은 줄이라 바꿔 적었어요)' : 줄)).join('\n');
/** 덧붙이는 칸 하나의 카드 글(칸 이름 + 이름과 연락처를 가리고 칸 이름 줄을 바꾼 내용). 카드 자리 재기와 카드 글이 같은 글을 쓴다(12-13 GPT GD7) */
const 칸글 = (머리, 내용, 이름들) => (내용 ? `${머리}\n${칸줄바꿈(글가림(내용, 이름들))}` : '');
/**
 * 한국어가 아닌 답장의 뜻 칸(직역이나 한국어 뜻)에 카드 칸 이름과 같은 줄이 있는가. 카드는 그 줄을 바꿔 적으니 승인하는 사람이 뜻을 다 읽지 못한다.
 * 직역이 그런 줄 하나뿐이면 판정만 보이고 뜻은 한 줄도 보이지 않는다. 카드 준비와 초안 쓰기가 같이 보고 다시 쓴다(14회차 GPT)
 */
export const 뜻에칸이름줄 = (draft, review, 이름들 = []) => {
  if (draft?.language === 'ko') return false;
  const 뜻 = 뜻칸(draft, review);
  return Boolean(뜻.내용) && 글가림(뜻.내용, 이름들).split('\n').some(칸이름줄인가);
};
export const 뜻칸이름줄글 = '한국어 뜻에 카드 칸 이름과 같은 줄이 있어 카드에 뜻을 다 보일 수 없다. 본문에 칸 이름 같은 줄을 쓰지 않는다';
// 맥락과 확인할 것을 넣을 최소 자리
const 덧칸여유 = 600;
const 칸사이 = 2;
// 찾은 맥락 칸에 늘 남기는 자리(문의 수와 기다린 시간, 들어온 화면 줄이 들어간다, 12-14 GPT GE9)
const 맥락최소 = 200;
/**
 * 한국어가 아닌 답장은 보낼 제목, 본문과 뜻 전부가 카드 한 판에 들어가고 맥락과 확인할 것을 넣을 자리가 남아야 한다.
 * 모델 초안은 이것에 걸리면 줄일 까닭을 받아 다시 쓴다(뜻이 조용히 빠진 채 승인하지 않게, 12-13 카본 B4)
 */
export function 카드자리남나(draft, review = null, 이름들 = []) {
  const 뜻 = 뜻칸(draft, review);
  const 뜻길이 = draft?.language !== 'ko' && 뜻.내용 ? 칸글(뜻.머리, 뜻.내용, 이름들).length + 칸사이 : 0;
  return 필수글(draft).length + 뜻길이 + 덧칸여유 <= 화면글최대;
}
export const 자리모자람글 = '카드 한 판(4,500자)에 제목과 본문, 한국어 뜻이 함께 들어가지 않는다. 본문을 줄여 1,500자 안으로 쓴다';

/**
 * 승인함 카드의 글(찾은 맥락, 확인할 것, 보낼 제목, 보낼 본문, 뜻, 말 검사) → 글 또는 null(제목과 본문, 한국어가 아닌 답장의 뜻을 다 실을 수 없을 때).
 *   제목과 본문은 절대 줄이지 않는다. 한국어가 아닌 답장은 뜻도 통째로 싣는다(못 실으면 null). 남는 자리를 확인할 것, 맥락, 검사 차례로 나누고
 *   모자라면 그 칸만 줄인다. 보낼 제목, 보낼 본문, 본문 끝 표시는 카드에 꼭 한 번씩만 보인다.
 *   검사: 현지어검사 결과 { literal, verdict, problems } 또는 null(밖의 맞춤법 서비스는 쓰지 않는다)
 */
// 이번 문의가 들어온 화면이 없으면, 지난 기록에서 찾은 화면이 있어도 손님 글만 보고 썼다는 경고를 남긴다(11회차 GPT)
const 화면줄 = (화면들) => {
  const 지난 = 화면들.filter((x) => x.endsWith(지난화면표)).map((x) => x.slice(0, -지난화면표.length));
  const 지금 = 화면들.filter((x) => !x.endsWith(지난화면표));
  return [
    지금.length ? `들어온 화면: ${지금.join(', ')}` : '이번 문의는 미리 정리한 화면 사실이 없어 손님 글과 파는 상품의 값만 보고 썼어요. 약속하는 말이 없는지 꼭 읽어 주세요.',
    ...(지난.length ? [`지난 기록이 들어온 화면: ${지난.join(', ')}`] : []),
  ];
};
export function 카드글({ group, draft, review = null, now = Date.now(), 화면들 = [] }) {
  const n = group.rows.length;
  // 문의 수, 기다린 시간, 들어온 화면을 먼저 적고 모델이 쓴 맥락을 뒤에 둔다. 칸이 줄어도 출처와 기다린 시간은 남는다(12-14 GPT GE9)
  const 맥락줄 = [
    `문의 ${n}건${n > 1 ? '을 한 통으로 답해요' : '이에요'}. ${group.oldestAt ? `가장 오래된 것은 ${기다린시간(group, now)}시간째 답을 기다려요.` : '접수 시각을 읽지 못한 문의가 있어요.'}`,
    ...화면줄(화면들),
    ...(group.test ? ['기능 점검 문의로 만든 시험 초안이에요. 승인해도 메일은 나가지 않아요.'] : []),
    String(draft.context || '').trim(),
  ].filter(Boolean);
  const 확인 = [...(Array.isArray(draft.check) ? draft.check : [])];
  // 말 검사의 문제는 배열일 때만 읽는다(꼴이 다른 검사 결과에 카드 쓰기가 멈추지 않게, 12-14 카본 E)
  // 모델이 돌려준 문제 글에 든 본문 끝 표시는 바꿔 적는다. 그대로 두면 그 글을 실은 판정 줄과 확인 줄이 칸 줄로 바뀌어 파손 경고가 사라진다(13회차 GPT)
  const 문제들 = (Array.isArray(review?.problems) ? review.problems : []).map((x) => String(x).split(본문끝).join('(본문 끝 표시)'));
  // 말 검사가 찾은 문제는 확인할 것 첫 줄에 함께 싣는다(자리가 모자라 아래 검사 칸이 빠져도 무엇이 문제인지 보이게, 12-13 GPT GD8)
  const 문제요약 = 문제들.slice(0, 2).map((x) => String(x).replace(/\s+/g, ' ').trim()).filter(Boolean).join(' / ').slice(0, 300);
  const 문제덧 = 문제요약 ? `(${문제요약})` : '';
  if (review?.verdict === '파손') 확인.unshift(`말 검사에서 깨진 문장이 나왔어요${문제덧}. 이대로 보내지 말고 고쳐 주세요.`);
  else if (review?.verdict === '어색') 확인.unshift(`말 검사에서 어색한 문장이 나왔어요${문제덧}. 고칠지 정해 주세요.`);
  // 철자 문제도 말 검사가 문제 글로 적으니(B′) 판정이 정상이어도 문제가 있으면 확인할 것 첫 줄에 싣는다(12회차 카본 F)
  else if (review?.verdict === '정상' && 문제덧) 확인.unshift(`말 검사가 고칠 점을 적었어요${문제덧}. 보내기 전에 확인해 주세요.`);
  else if (review && !['정상', '어색', '파손'].includes(review.verdict)) 확인.unshift(`말 검사를 받지 못했어요${문제덧}. 뜻을 따로 확인한 뒤 정해 주세요.`);
  const 뜻 = 뜻칸(draft, review);
  // 밖의 맞춤법 서비스는 쓰지 않는다. 철자 문제는 말 검사가 문제 글로 적는다(12-14 Fable 설계 검토 B′)
  const 검사줄 = review ? `문법: ${판정값들.includes(review.verdict) ? review.verdict : '판정 없음'}${문제들.length ? ` (${문제들.slice(0, 3).map(String).join(' / ')})` : ''}` : '';
  const 필수 = 필수글(draft);
  let 남음 = 화면글최대 - 필수.length;
  if (남음 < 0) return null;
  // 손님 이름은 덧붙이는 칸(맥락, 확인, 뜻, 검사)에서도 가린다. 말 검사 직역이나 문제 글이 이름을 옮겨 올 수 있다(12-12 GPT GB3).
  // 보낼 제목과 본문은 이름이 없어야 올라오므로(초안검사) 손대지 않는다. 칸 이름(머리)은 그대로 두고 내용만 가리고 바꾼다
  const 이름들 = 손님이름들([...(group.rows || []), ...(group.history || [])]);
  const 칸 = (머리, 내용) => 칸글(머리, 내용, 이름들);
  const 나눔 = {};
  if (draft.language !== 'ko') {
    나눔.뜻 = 칸(뜻.머리, 뜻.내용);
    if (!나눔.뜻) return null;
    남음 -= 나눔.뜻.length + 칸사이;
    if (남음 < 0) return null;
  }
  // 남는 자리를 중요한 차례로 나눈다. 칸마다 승인함 가림을 먼저 거친 글로 재고(가림이 글을 늘릴 수 있다), 한 칸이 들어갈 자리가 40자도 안 되면 그 칸은 뺀다
  const 칸글들 = [['확인', '보내기 전에 확인할 것', 확인.map((x) => `- ${x}`).join('\n')], ['맥락', '찾은 맥락', 맥락줄.join('\n')], ['검사', `말 검사(${언어말(draft.language)})`, 검사줄]]
    .map(([이름, 머리, 내용]) => [이름, 칸(머리, 내용)]);
  // 찾은 맥락(문의 수, 기다린 시간, 들어온 화면)은 늘 싣는다. 확인할 것을 나누기 전에 맥락 몫(맥락최소)을 떼어 둔다(12-14 GPT GE9)
  const 맥락글 = 칸글들.find(([이름]) => 이름 === '맥락')[1];
  const 맥락몫 = 맥락글 ? Math.min(맥락글.length, 맥락최소) + 칸사이 : 0;
  for (const [이름, 글] of 칸글들) {
    if (!글) continue;
    // 확인할 것이 남는 자리를 다 쓰지 않게 뒤 칸 몫(400자)을 남긴다. 600자는 늘 받되 맥락 몫은 넘보지 않는다(12-13 GPT GD8)
    const 자리 = 이름 === '확인' ? Math.min(남음 - 칸사이 - 맥락몫, Math.max(600, 남음 - 칸사이 - 400)) : 남음 - 칸사이;
    if (자리 < 40) continue;
    나눔[이름] = 줄임(글, 자리);
    남음 -= 나눔[이름].length + 칸사이;
  }
  if (맥락글 && !나눔.맥락) return null;
  const 글 = [나눔.맥락, 나눔.확인, 필수, 나눔.뜻, 나눔.검사].filter(Boolean).join('\n\n');
  // 승인함은 이 글을 승인 동기화의 모습(가림, 4,500자 한도)으로 보인다(서버는 4,500자를 넘으면 판 전체를 거절한다).
  // 그 모습에 보낼 제목, 본문, 본문 끝 표시가 그대로, 그리고 한 번씩만 들어 있는지 본다
  const 보임 = 상세모습(글);
  const 줄수 = (s) => 보임.split('\n').filter((줄) => 줄 === s).length;
  const 한번씩 = 보임.split(본문끝).length === 2 && 줄수('보낼 제목') === 1 && 줄수('보낼 본문') === 1;
  return 글.length <= 화면글최대 && 보임.length <= 화면글최대 && 한번씩 && 승인함보임(글).includes(필수) ? 글 : null;
}

/**
 * 카드 준비: 검사(가리기 전, 이름 포함) → 선택 칸 가림 → 검사(가린 뒤) → 카드 자리 → 카드 글. 카드올리기와 초안올리기 미리보기가 같이 쓴다.
 * → { ok: true, draft(가린 초안), review(가린 검사), text } 또는 { ok: false, code, problems }
 */
export function 카드준비({ group, draft, review = null, now = Date.now() }) {
  const 이름들 = 손님이름들([...(group.rows || []), ...(group.history || [])]);
  let 문제 = 초안검사(draft, { 이름들 });
  if (!문제.length && 답장언어문제(group,draft)) 문제.push('문의자가 요청한 언어와 답장 본문이 일치하는지 확인해 주세요.');
  if (!문제.length && 검사에이름(review, 이름들)) 문제 = ['말 검사 직역에 손님 이름이 보인다. 본문에 이름을 어떤 글자로도 쓰지 않는다'];
  if (문제.length) return { ok: false, code: 'DRAFT_INVALID', problems: 문제 };
  const 가린 = 선택칸가림(draft, review, 이름들);
  // 말 검사 결과를 받았으면 직역이 글이고 가린 뒤에도 비지 않으며 판정이 정해 둔 세 값이고 문제 목록이 목록일 때만 카드를 만든다. 그렇지 않으면 모델의
  // 한국어 뜻으로 바꿔 싣지 않고 검사를 받지 못한 것으로 올리지 않는다(초안 쓰기와 같은 잣대를 공통 문에서 지킨다, 12회차 GPT)
  if (review && (typeof review.literal !== 'string' || !판정값들.includes(가린.review?.verdict)
    || !(Array.isArray(review.problems) && review.problems.every((x) => typeof x === 'string')))) {
    return { ok: false, code: 'CHECK_FAILED', problems: ['말 검사를 받지 못했어요'] };
  }
  문제 = 초안검사(가린.draft, { 이름들 });
  // 가린 뒤의 말 검사 글(직역, 문제)도 이름을 다시 본다. 가림을 지난 이름이 원장과 카드에 남지 않게 한다(12회차 카본 F)
  if (!문제.length && 검사에이름(가린.review, 이름들)) 문제 = ['말 검사 직역에 손님 이름이 보인다. 본문에 이름을 어떤 글자로도 쓰지 않는다'];
  if (문제.length) return { ok: false, code: 'DRAFT_INVALID', problems: 문제 };
  if (!카드자리남나(가린.draft, 가린.review, 이름들)) return { ok: false, code: 'CARD_TOO_LONG', problems: [자리모자람글] };
  if (뜻에칸이름줄(가린.draft, 가린.review, 이름들)) return { ok: false, code: 'DRAFT_INVALID', problems: [뜻칸이름줄글] };
  const text = 카드글({ group, draft: 가린.draft, review: 가린.review, now, 화면들: 맞은화면들(group) });
  if (!text) return { ok: false, code: 'CARD_TOO_LONG', problems: ['제목과 본문, 한국어 뜻을 카드에 다 실을 수 없다'] };
  return { ok: true, draft: 가린.draft, review: 가린.review, text };
}

// 카드 제목의 이름: 등록 화면 이름이 있는 가장 오래된 문의, 없으면 가장 오래된 문의의 분류(캐스팅북 기본 문장 같은 빈 글보다 먼저 낸 것이 손님의 본뜻이다)
// 카드 제목에 실리는 이름도 이름과 연락처를 가린다(12-13 GPT GD4)
const 묶음이름 = (group) => {
  // 가게 소개에 「판매해 드립니다」 같은 말이 있어도 공급사 제안으로 부르지 않는다
  if (group.rows.some(세가지행인가)) return '오늘 세 가지';
  if(group.rows.every(row=>inquiryKind(row)==='vendor'))return '공급사 제안';
  const 견적들 = new Set(group.rows.map(견적상품).filter(Boolean));
  if (견적들.size === 2) return '이름 선물과 호텔 교육 견적';
  if (견적들.has('name')) return '한글 이름 선물 견적';
  if (견적들.has('hotel')) return '호텔 프런트 교육 견적';
  const r = group.rows.find((x) => x.registration?.label) || group.rows[0];
  const 이름 = r.registration?.label || r.classification?.label || String(r.type || '').split('·')[0].trim() || '문의';
  return 글가림(String(이름).replace(/\s*·\s*/g, ', '), 손님이름들([...(group.rows || []), ...(group.history || [])]));
};
/** 카드 제목과 요약(이름, 주소, 연락처 없이) */
export function 카드머리({ group, draft, now = Date.now() }) {
  const n = group.rows.length;
  const 제목 = `${group.test ? '시험 ' : ''}홈페이지 문의 답장 초안(${묶음이름(group)}${n > 1 ? ` 외 ${n - 1}건` : ''}, ${언어말(draft.language)})`.slice(0, 200);
  const 요약 = group.test
    ? '기능 점검 문의로 만든 시험 초안이에요. 승인해도 메일은 나가지 않고 문의 상태도 그대로예요.'
    : `${group.oldestAt ? `${기다린시간(group, now)}시간째 답을 기다리는 문의예요.` : '접수 시각을 읽지 못한 문의예요.'} 찾은 맥락과 답장을 읽고 보낼지 정해 주세요. 승인하면 회사 메일로 바로 나가요.`;
  return { 제목, 요약 };
}
