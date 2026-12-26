/* 가게 한 장: 솔리오, PULSE, 책, 수업이 함께 읽는 열여섯 줄 (2026-12-24)
 * 원본은 packages/shop-sheet 하나다. 다른 폴더의 같은 이름 파일은 옮겨 온 사본이라 거기서 고치지 않는다. 옮기는 법도 docs/가게한장.md에 있다.
 * 계산만 한다. 저장하거나 보내지 않고 아무것도 불러오지 않아서 브라우저, Electron, Node가 같은 파일을 쓴다. 뜻과 쓰는 법은 docs/가게한장.md.
 * 줄의 차례와 id는 바꾸지 않는다. 주소에 실린 한 장은 차례로 읽는다. 새 줄은 맨 뒤에 더한다. */

/* id, 이름, 묻는 말, 보기, 글자 한도, 제품마다 그 줄이 들어갈 칸, 다른 화면과 문서가 같은 줄을 부르는 이름.
 * solio는 사업계획서(desktop/src/solio-canon.cjs)의 묶음.칸, pulse는 의뢰서 답(pulse-app/request-data.mjs)의 칸, desk는 사장님 업무실의 profile 칸이다.
 * 칸이 빈 곳은 글이 그대로 들어가지 않는 자리라 받는 화면이 따로 읽는다(솔리오의 견주는 곳, PULSE와 업무실의 고르는 칸). */
const ROWS = [
  ['name', '이름', '손님이 검색할 때 치는 가게 이름은 무엇인가요?', '연두지붕 케이크 공방', 80, 'identity.brandName', 'company', 'shop', '상호 가게이름 브랜드이름 상호나브랜드이름 회사 가게명 상호명 매장명 매장이름 업체명 업소명 브랜드명 브랜드 회사명 가게'],
  ['type', '하는 일', '무엇을 팔거나 해 주는 가게인가요?', '기념일 케이크를 주문받아 만드는 동네 공방', 120, 'identity.industry', '', '', '업종 업태'],
  ['line', '한 줄 소개', '처음 온 손님께 어떤 가게라고 한마디로 말하나요?', '설탕을 줄여 어른도 끝까지 드시는 주문 케이크', 200, 'identity.oneLiner', 'oneThing', '', '한문장소개 소개 가게소개 매장소개 소개글'],
  ['goods', '파는 것', '주로 파는 메뉴나 물건, 해 주는 일은 무엇인가요?', '문구 적는 한두 사람용 작은 케이크, 제철 과일 1호, 부모님 생신용 2호', 600, 'essence.products', 'name', 'service', '대표상품 상품과서비스 주요상품과서비스 상품 파는것과가격 메뉴 대표메뉴 주요메뉴 인기메뉴 추천메뉴 제품 대표제품 주요제품 주메뉴 시그니처메뉴 메뉴판 상품명 제품명 주요상품 인기상품 판매상품 판매제품 판매품목 취급품목 품목 서비스 주요서비스 시술'],
  ['price', '값', '종류별 기본 가격과 추가 비용은 얼마인가요?', '작은 케이크 22,000원, 1호 43,000원, 2호 58,000원, 그림 추가 5,000원', 600, 'essence.pricing', '', 'price', '가격 가격구조 가격과단위 대표가격안내 가격표 가격안내 가격대 대표가격 메뉴가격 요금 요금표 이용요금 비용 단가 금액'],
  ['who', '주 손님', '주로 어떤 손님이 무슨 일로 찾나요?', '부모님 생신과 아이 백일을 챙기는 동네 손님', 600, 'audience.targetCustomers', 'audience', '', '주고객 핵심고객 고객 보는사람 주요고객 주요손님 손님 손님층 고객층 타깃 타겟'],
  ['worry', '손님의 걱정', '손님이 자주 묻거나 망설이는 점은 무엇인가요?', '너무 달까 봐, 사진과 다르게 나올까 봐', 600, 'audience.customerPain', '', '', '고민 고객의고민 걱정 손님고민 자주묻는질문 자주묻는것 자주받는질문'],
  ['why', '고르는 까닭', '단골손님이 자주 칭찬하는 점은 무엇인가요?', '덜 달아 어른도 다 드신다, 찾으러 오기 전에 완성 사진을 보내 준다', 600, 'essence.differentiators', 'facts', '', '선택이유 차별점 차별점과강점 옆가게와다른점 강점 장점 특징 자랑 자랑거리'],
  ['proof', '확인한 근거', '다녀간 손님 수나 판 개수는 얼마고 언제 확인했나요?', '3년 동안 1,840개, 다시 주문한 손님 410명(12월 20일 장부)', 600, 'essence.proof', 'facts', '', '근거 성과근거 확인된근거와성과 확인한자료와날짜 확인한자료 확인자료와날짜 믿게할사실'],
  ['act', '바라는 행동', '가게를 알게 된 손님이 바로 무엇을 하기를 바라나요?', '찾아갈 날짜와 크기, 넣을 문구를 문자로 보내기', 600, 'audience.conversionGoal', '', '', '원하는행동과전환목표 원하는행동 원하는행동과행동할곳 보고나서'],
  ['way', '알게 되는 길', '새 손님은 주로 어떻게 가게를 처음 알게 되나요?', '지도 검색, 먼저 먹어 본 이웃의 소개', 600, 'audience.channels', '', '', '유입경로 주요유입통로'],
  ['tone', '말투', '손님께 평소 말투로 보내는 문장은 무엇인가요?', '네, 토요일 오후로 잡아 드릴게요. 넣을 문구만 알려 주세요', 600, 'taste.voiceTone', '', '', '내말투 응대말투 손님에게쓰는말투'],
  ['mood', '분위기', '사진이나 안내물은 어떤 색감과 느낌이 좋나요?', '낮 햇살이 드는 나무 탁자, 연한 미색과 연두색', 600, 'taste.brandMood', '', '', '화면분위기 원하는분위기'],
  ['avoid', '피할 것', '글이나 사진에서 피할 말과 느낌은 무엇인가요?', '지금 안 사면 품절이라는 재촉, 눈이 아픈 원색', 600, 'taste.avoidStyle', 'avoidNote', '', '피하고싶은느낌 피할느낌 피할말 쓰지않을말 금지어'],
  ['rival', '견주는 곳', '손님이 우리 가게 대신 가는 곳은 어디인가요?', '역 앞 대형 빵집, 옆 동네 주문 케이크 가게', 600, '', '', '', '경쟁사 경쟁대안 대안두곳 경쟁가게와대안 경쟁가게 경쟁업체'],
  ['terms', '운영 조건', '여는 시간, 예약 등 꼭 알릴 점은 무엇인가요?', '화요일부터 토요일 12시에서 19시, 이틀 전 저녁 6시 마감, 매장 수령, 주문 마감 전까지 환불', 1000, 'promise.terms', '', 'rules', '마감한도환불 예약과배송및매장규칙 영업조건 제공방식과조건 이용안내 매장안내 안내사항 유의사항 주의사항 공지사항 매장규칙'],
];
export const LINES = Object.freeze(ROWS.map(([id, label, ask, eg, max, solio, pulse, desk, also]) =>
  Object.freeze({id, label, ask, eg, max, solio, pulse, desk, also: Object.freeze(also.split(' '))})));
export const IDS = Object.freeze(LINES.map(l => l.id));
export const TITLE = '우리 가게 한 장';

const BAD = /[\p{Cc}\p{Cs}\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/gu;
const tidy = (v, max) => [...String(v ?? '').normalize('NFC').replace(/\r\n?|[\u2028\u2029]/g, '\n').split('\n')
  .map(row => row.replace(BAD, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')].slice(0, max).join('').trim();

/** 아는 줄만 남기고 글을 다듬는다. 빈 줄은 넣지 않는다 */
export function cleanSheet(input) {
  const out = {};
  if (input && typeof input === 'object') for (const {id, max} of LINES) {
    const v = Object.hasOwn(input, id) && typeof input[id] === 'string' ? tidy(input[id], max) : '';
    if (v) out[id] = v;
  }
  return out;
}
export const countLines = sheet => Object.keys(cleanSheet(sheet)).length;

/** 사람이 읽고 AI에게도 그대로 붙일 수 있는 글. 한 칸 안의 줄은 두 칸 들여 적어, 다시 읽을 때 그 칸의 글로 남는다 */
export function sheetText(sheet, {date = ''} = {}) {
  const s = cleanSheet(sheet);
  return [TITLE + (date ? ` (${date})` : ''), '', ...LINES.filter(l => s[l.id]).map(l => `${l.label}: ${s[l.id].replace(/\n/g, '\n  ')}`)].join('\n') + '\n';
}

const plainLabel = s => s.normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '');
const NAMES = new Map(LINES.flatMap(l => [l.label, ...l.also].map(name => [plainLabel(name), l.id])));
// 가게마다 다른 약속의 이름. 이름까지 운영 조건 줄에 담는다(「배달: 하지 않는다」).
const TERMS = new Set(('배달 배송 할인 마감 주문마감 환불 취소 교환 상품문제 수령 받아가는법 예약 예약안내 예약바꾸기 예약변경 영업시간 영업일 휴무일 쉬는날 주말문의 주차 오는길 위치 주소 결제 포장 준비물 소요시간'
  + ' 영업 영업안내 운영시간 이용시간 시간 마감시간 입실 퇴실 체크인 체크아웃 오픈 오픈시간 여는시간 여는날 브레이크타임 라스트오더 마지막주문 휴무 휴일 정기휴무 정기휴일 주문 주문방법 주문기한 예약방법 예약금 배달지역 배달비 배송비 택배 택배비 픽업 방문수령 찾아오는길 찾아오는법 오시는길 결제방법 교환환불 환불규정 취소규정 단체 단체주문 대량주문 좌석 반려동물 보관 보관방법 유통기한 알레르기 와이파이 화장실 주차장 주차안내 주차요금 제작기간 배송기간 배송안내 최소주문').split(' '));
// 열여섯 줄 어디에도 들지 않는 연락처와 사람 이름의 줄. 앞줄에 이어 붙이지 않고 지나간다
const OTHER = new Set('전화 전화번호 대표전화 대표번호 연락처 문의전화 휴대폰 휴대전화 핸드폰 팩스 이메일 메일 메일주소 인스타 인스타그램 블로그 홈페이지 누리집 웹사이트 사이트 페이스북 유튜브 틱톡 스레드 카카오톡 카톡 카톡채널 카카오채널 오픈채팅 네이버 스마트스토어 링크 사장 사장님 사장이름 대표 대표자 대표이름 담당 담당자 원장 점장 직원 직원수 사업자번호 사업자등록번호 계좌 계좌번호 작성일 작성자 날짜 비고'.split(' '));
// 꾸밈 없이 홀로 적혀도 파는 것일 리 없는 이름. 「포장」, 「보관」, 「블로그」는 그 일을 파는 가게가 있어, 꾸몄거나(「[포장]」) 뒤에 대답이 올 때만 이름표로 본다
const ALONE = new Set(('영업시간 영업일 휴무일 쉬는날 영업안내 운영시간 이용시간 오픈시간 여는시간 여는날 브레이크타임 라스트오더 마지막주문 휴무 휴일 정기휴무 정기휴일 주문마감 주문방법 주문기한 예약안내 예약방법 예약변경 예약바꾸기 예약금 배달지역 배달비 배송비 택배비 받아가는법 찾아오는길 찾아오는법 오시는길 오는길 위치 주소 주차 주말문의 결제방법 교환환불 환불규정 취소규정 환불 취소 유통기한 보관방법 소요시간 준비물 상품문제 입실 퇴실 체크인 체크아웃 와이파이'
  + ' 전화번호 대표전화 대표번호 연락처 문의전화 메일주소 사장이름 대표이름 사업자번호 사업자등록번호 계좌 계좌번호 직원수 작성일 작성자').split(' '));
const known = name => NAMES.has(name) || TERMS.has(name) || OTHER.has(name);
// 한 줄로 끝나는 칸. 모르는 이름표가 붙은 줄을 잇지 않는다
const SHORT = new Set(['name', 'type', 'line']), BRIEF = new Set([...SHORT, 'goods', 'price']);
// 「네이버」, 「전화: 010」이 그 칸의 대답인 곳
const VIA = new Set(['way', 'act']);
// 책을 따라 적은 메모의 제목과, 답장을 받으려고 맨 밑에 두는 줄
const MEMO = /(^|\n)\s*우리 가게 정보\s*(\n|$)/, MEMO_END = '가게정보에없는것';
// 「이름: 값」, 「- **말투** : 값」, 「8. 한 줄 소개: 값」. 「10:00」과 「https://」의 쌍점은 이름표가 아니다.
// 앞 글자를 되돌아보는 정규식(뒤보기)은 쓰지 않는다: iOS 16.4 전 아이폰에서는 그런 식이 든 파일을 부르는 화면이 통째로 열리지 않는다
const PAIR = /^[\s>*•\-#]*(?:\d{1,2}[.)]\s*|[①-⑳]\s*)?([^:：]{0,23}[^:：\d](?=[:：])|[^:：]{1,24}(?=[:：](?!\d)))[:：](?!\/\/)(.*)$/u;
// 「메뉴 - 꽃다발」, 「**메뉴** 꽃다발」, 표에서 옮긴 「메뉴(탭)꽃다발」. 아는 이름일 때만 읽는다
const LOOSE = /^[\s>*•#]*(?:\d{1,2}[.)]\s*|[①-⑳]\s*)?([^:：\t]{1,16}?)(?:\s+[-–—=]\s+|\t+|\*\*\s+)(\S.*)$/u;
// 값이 다음 줄에 오는 제목: 「### 말투」, 「[말투]」, 「**말투**」, 「말투」
const HEAD = /^[\s>*•\-#[「]*(?:\d{1,2}[.)]\s*|[①-⑳]\s*)?([\p{L}\p{N} ,()]{1,24}?)[\]」*\s]*$/u;
const EMPTY = /^[\s_()[\]\\*.·-]*$|^\[?\s*확인 필요\s*\]?$|^\[[^\]]*\]$/u;
const BULLET = /^\s*(?:[-*•·>]|\d{1,2}[.)])\s*\S/u;
const AMOUNT = /\d[\d,.]*\s*(?:원|[만천백]|달러|%)|[₩$]\s*\d|\d,\d{3}/u;
const MONEY = /\d[\d,.]*\s*(?:원|[만천백]|달러)|[₩$]\s*\d|\d,\d{3}/u, OVER = /이상|이하|미만|넘/u;
// 이름 뒤에 온 대답: 「가능」, 「없음」, 전화번호, 계정, 누리집과 메일 주소
const REPLY = /^[\s>*•\-]*(?:(?:가능|불가|안 ?[되돼됩하합함해받]|하지 |못 |없|있|무료|유료|필수|사절|환영)(?!.*[?？]\s*$)|(?:@|https?:|www\.|[\w.+-]{1,64}@)\S+$|[+\d][\d\s()-]{7,}$|[A-Za-z][\w.-]{2,}$)/u;
const DIALS = /^[\s>*•\-]*[+\d(][\d\s()-]{7,}/u;
const DRESSED = /[#[「]|\*\*/u;
const bare = row => row.replace(/^[\s>*•·\-]+/u, '').trim();
/** 줄머리의 꼴: 글머리표면 '-', 번호면 '1'. 칸을 연 줄과 꼴이 다르면 제목이 아니라 그 칸의 목록이다 */
const mark = row => /^\s*(?!\*\*)[-*•·>]\s*\S/u.test(row) ? '-' : /^\s*(?:\d{1,2}[.)]|[①-⑳])/u.test(row) ? '1' : '';
/** 「영업시간 10시~20시」, 「쉬는 날 월요일」, 「인스타 @bom」, 「가격 3만원」처럼 이름과 값을 띄어 적은 줄 → [이름, 값]. 「전화 상담」과 「보관 1일 5,000원」은 파는 것이다 */
function spaced(row) {
  const words = row.replace(/^[\s>*•·\-]*(?:\d{1,2}[.)]\s*|[①-⑳]\s*)?/u, '').split(/\s+/);
  for (let n = Math.min(3, words.length - 1); n > 0; n--) {
    const name = words.slice(0, n).join(' '), key = plainLabel(name), rest = words.slice(n).join(' ');
    if (NAMES.get(key) === 'price' ? /^[₩$]?\s*\d/u.test(rest) && MONEY.test(rest) : !MONEY.test(rest) && (TERMS.has(key) && ALONE.has(key) && !/[?？]\s*$/.test(rest) || (TERMS.has(key) || OTHER.has(key)) && REPLY.test(rest))) return [name, rest];
  }
  return null;
}

/* 수업 활동지를 사진으로 찍어 글로 옮긴 것. 열여섯 줄 말고 인쇄된 문장은 아래가 전부다(줄마다의 이름, 묻는 말, 보기는 ROWS에 있다).
 * 활동지의 문장을 바꾸면 여기도 바꾼다. 다르면 시험이 알린다 */
const PRINTED = ['1번부터 번호 차례대로 채웁니다.', '3번은 비워 두었다가 16번까지 채운 뒤에 적습니다.', '지금 모르는 것은 「확인 필요」라고 적습니다.', '손님 이름과 전화번호는 적지 않습니다.', '작은 글씨는 연습용으로 지어낸 연두지붕 케이크 공방의 보기입니다.', '10번부터는 뒤쪽에 있습니다.',
  '손님에게 바로 보낼 답장 셋', '7번의 손님 말 셋을 왼쪽에 옮겨 적고, 답이 있는 번호를 찾아 한두 문장, 길어도 세 문장으로 씁니다.', '휴대폰에 늘 쓰던 AI가 있는 분만 활동지 앞뒤를 사진 찍어 올리고 아래 말을 적습니다.', '사진 두 장은 우리 가게 이야기를 적은 종이야.', '둘째 손님 문자에 보낼 답장을 세 문장 안으로 써 줘.', '종이에 없는 값과 약속은 쓰지 마.',
  '셋째 답장은 사진을 다시 올리지 않고 위 글에서 「둘째」만 「셋째」로 바꿔 적습니다.', '받은 답장은 한 장과 맞춰 보고 고쳐 휴대폰 메모장에 저장합니다.', '답장 칸에는 「휴대폰」이라고 적습니다.', '1번부터 16번까지 빈 번호가 없습니다.', '5번 값과 16번 시간을 숫자로 적었습니다.', '답장 셋을 다 썼고 값, 날짜, 약속이 모두 한 장에 있습니다.', '휴대폰에 옮기려면 synk.im/ai/owners/sheet/ 를 열고 「여섯 줄 적기」와 「적은 글 모아 보기」를 차례로 누릅니다.'].map(plainLabel);
const ASIDE = plainLabel('16번까지 채운 뒤에 적습니다.'); // 한 줄 소개의 이름 옆에 붙은 말
// 낱말만 홀로 인쇄된 자리와, 표로 옮기며 붙인 머리줄(「번호 항목 적은 내용」)
const only = words => new RegExp(`^[\\s(（]*(?:(?:${words})[\\s/·|:：*()（）-]*)+$`, 'u');
const LOGO = only('SYNK|상단|하단'), SMALL = only('SYNK|상단|하단|손님 ?문자|내 ?답장|첫째|둘째|셋째|번호|순서|구분|항목|질문|물음|보기|예시|안내|답변?|내용|작성|적은|적힌|손글씨|글|비어 ?있음|빈 ?칸|미 ?기재|미 ?작성');
const TOP = /^(?:\d{1,2}[.)]\s*)?(?:우리 ?가게 ?한 ?장|적은 ?날)(?!\p{L})/u, REPLIES = /^(?:손님 ?문자|내 ?답장|(?:보낼 ?)?답장 ?(?:셋|3개|세 ?개))(?!\p{L})/u;
// 옮겨 적은 쪽에서 붙인 말. 사진마다의 제목(「뒷면」, 「사진 2」), 빈칸이라는 말(「(비어 있음)」), 무엇을 옮겼는지(「보기: …」, 「손글씨: 봄날」)
const FACE = /^(?:\d{1,2}[.)]\s*)?[[(<「]*(?:앞|뒤|[앞뒷][쪽면]|뒤쪽|(?:첫|두) ?번째 ?(?:사진|장|이미지|페이지)|(?:사진|그림|이미지|페이지) ?\d|\d ?(?:쪽|페이지|번 ?사진)|IMG_?\w+|image ?\d+)(?:\.\w{3,4})?[\])>」]*(?:\(\S*\))?\s*[:：]?$/iu;
const NIL = /^(?:빈 ?칸|비어 ?있음|미 ?(?:기재|작성)|공란|공백)$|^[(（<「]\s*(?:(?:손글씨|필기|답변?|내용|작성|기재|적힌|적은|쓴)\S{0,3}\s?(?:(?:것|글|내용)\S?\s?)?)?(?:빈 ?칸|비어 ?있\S{0,3}|없\S{0,3}|안 ?[됨함]|\S{0,4}지 ?않\S{0,3}|미 ?(?:기재|작성)|공란|공백)\s*[)）>」]$/u;
/** 적지 않은 칸이다: 「(빈칸)」, 「확인 필요」, 밑줄만 그은 자리 */
const blank = row => NIL.test(row) || EMPTY.test(row.replace(/[「」『』"'“”‘’]/gu, ''));
// 앞의 것은 줄째 버리고(「보기: …」, 「(보기 생략)」), 뒤의 것은 그 말만 떼고 남은 글을 읽는다(「손글씨: 봄날」)
const CUE = /^(?:[(（[<「]\s*(?:(보기|예시|예문|질문|물음|묻는 ?말|예(?=\s*[:：)）\]>」]))(?!\p{L})[^)）\]>」]*|답변?|대답|작성(?: ?내용)?|적은 ?(?:글|내용|답)|손글씨|필기|내용|설명|안내)[)）\]>」]\s*[:：]?|(?:(보기|예시?|예문|질문|물음|묻는 ?말)|답변?|대답|작성(?: ?내용)?|적은 ?(?:글|내용|답)|손글씨|필기|내용|설명|안내)\s*(?:[:：]|$))\s*/u;
const ASKING = /(^|[^\p{L}\p{N}])(?:보기|예시?|예문|질문|물음|묻는 ?말|설명|안내)[)）\]>」]*$/u;
/** 줄 끝의 꾸밈을 뗀다. 긴 글에서도 느려지지 않게 정규식을 쓰지 않는다 */
const trimTail = (s, marks) => { let n = s.length; while (n && marks.includes(s[n - 1])) n--; return s.slice(0, n); };
const OPENERS = ' \t(（[{「『“‘|*_:：→=>#/-';
const LETTER = /[\p{L}\p{N}]/u, HOLE = '\u0000';

/** text의 from부터 to까지에서 want와 가장 비슷한 자리 [처음, 끝). 글자 most개까지 틀리거나 빠지거나 끼어도 같은 글로 본다(사진에서 뽑은 글은 「뒤에」를 「위에」로 읽는다) */
function closest(text, want, most, from, to) {
  if (most < 1) return null;
  // cost[i]: want의 앞 i글자를 지금 글자까지에 맞추며 틀린 수, start[i]: 그 맞춤이 시작된 자리
  const n = want.length, cost = Array.from({ length: n + 1 }, (_, i) => i), start = Array(n + 1).fill(from);
  let least = most + 1, hit = null;
  for (let j = from; j < to; j++) {
    let slant = 0, origin = start[0];
    start[0] = j + 1;
    for (let i = 1; i <= n; i++) {
      let c = slant + (want[i - 1] === text[j] ? 0 : 1), s = origin;
      slant = cost[i]; origin = start[i];
      if (slant + 1 < c) { c = slant + 1; s = origin; }
      if (cost[i - 1] + 1 < c) { c = cost[i - 1] + 1; s = start[i - 1]; }
      cost[i] = c; start[i] = s;
    }
    if (cost[n] < least || cost[n] === least && hit?.[1] === j) { least = cost[n]; hit = [start[n], j + 1]; }
  }
  return hit;
}

/** 활동지를 옮긴 글에서 번호, 이름, 묻는 말, 보기를 걷어 내고 남은 글을 그 줄의 답으로 읽는다. 활동지로 볼 근거가 없으면 null.
 *  그대로 옮긴 글, 표, 「4. 파는 것: 바지 기장」처럼 정리한 글, 이름 없이 「4. 바지 기장」처럼 번호만 붙인 글을 모두 읽는다.
 *  sure: 묻는 말이 함께 있어 활동지가 틀림없다, guess: 번호만으로 짐작했다, named: 번호와 이름이 맞은 줄, extra: 어느 줄에도 넣지 않은 글 */
function readPaper(all) {
  // flat: 글자와 숫자만 이은 글, at: 그 글자가 있던 자리, heads: 줄마다 첫 글자의 차례
  const at = [], heads = []; let flat = '', fresh = true;
  for (let i = 0; i < all.length; i++) {
    if (all[i] === '\n') fresh = true;
    else if (LETTER.test(all[i])) { if (fresh) heads.push(at.length); fresh = false; at.push(i); flat += all[i]; }
  }
  const rowAt = p => { const end = all.indexOf('\n', at[p]); return all.slice(at[p], end < 0 ? all.length : end); };
  const edge = q => !LETTER.test(all[at[q - 1] + 1] ?? ' '); // 낱말이 거기서 끝난다
  let rest = flat; // 찾은 인쇄 글을 구멍으로 메워 간다. 자리는 그대로다
  const cut = hit => { if (hit) rest = rest.slice(0, hit[0]) + HOLE.repeat(hit[1] - hit[0]) + rest.slice(hit[1]); return hit; };
  const find = (want, from = 0, to = rest.length) => { const p = rest.indexOf(want, from); return p < 0 || p + want.length > to ? null : [p, p + want.length]; };
  let tags = [], sure = false, guess = false; // tags: 번호와 이름이 맞는 줄머리 [처음, 끝, 몇째 줄]
  // 정리해 준 쪽이 제 말을 하다가 인쇄된 글을 입에 올린 줄이다: 「회색 글씨는 연두지붕 케이크 공방의 보기라서 뺐습니다」
  const passing = ([from, to]) => {
    if (sure) return false;
    const head = all.lastIndexOf('\n', at[from]) + 1, end = all.indexOf('\n', at[from]), stop = end < 0 ? all.length : end;
    let own = 0; for (let i = head; i < stop; i++) if (LETTER.test(all[i])) own++;
    return own > (to - from) * 2 && !tags.some(([p]) => at[p] >= head && at[p] < stop);
  };
  const every = want => { const hits = []; for (let from = 0, hit; (hit = find(want, from)); from = hit[1]) if (!passing(hit)) hits.push(cut(hit)); return hits; };
  const blur = (want, each, from = 0, to = rest.length) => to - from > 9000 ? null : closest(rest, want, Math.floor(want.length / each), from, to);

  const asks = LINES.map(l => every(plainLabel(l.ask)));
  sure = asks.some(hits => hits.length);
  const printed = PRINTED.map(every);
  // 「5 값」, 「4. 파는 것(하는 일): 바지」, 「12. 평소 말투: 네」
  for (const p of heads) {
    const row = rowAt(p), m = /^(\d{1,2})번?(?![\p{L}\d])/u.exec(row), l = m && rest[p] !== HOLE && LINES[m[1] - 1];
    if (!l) continue;
    const name = plainLabel(l.label), from = p + m[0].length, to = from + name.length, body = row.slice(m[0].length).replace(/^[^\p{L}\p{N}]+/u, '');
    const head = /^[^:：\t]{1,24}(?=[:：\t])/.exec(body)?.[0] ?? '', key = plainLabel(head);
    if (flat.startsWith(name, from) && edge(to)) {
      const more = /^[^\p{L}\p{N}]*[(（/][^:：\t]*$/u.test(head.slice(head.indexOf(l.label.at(-1)) + 1)); // 「파는 것(하는 일):」의 괄호까지 이름이다
      tags.push([p, more ? from + key.length : to, m[1] - 1]);
    } else if (key.includes(name) && key.length < name.length + 7) tags.push([p, from + key.length, m[1] - 1]);
  }
  if (!sure && tags.length < 3) {
    // 1번부터(뒤쪽만 옮겼으면 10번부터) 커지는 번호만 있다. 번호를 붙인 상품 목록일 수도 있어, 활동지의 다른 말이 함께 있거나
    // 비운 칸이 보이거나 다섯째 값에만 금액이 있을 때 활동지로 본다
    tags = [];
    for (const p of heads) {
      const m = rest[p] !== HOLE && /^(\d{1,2}) *(번(?!\p{L})|[.):\t*]|$)/u.exec(rowAt(p)), i = m ? m[1] - 1 : -1;
      if (i >= 0 && i < LINES.length && (tags.length ? i > tags.at(-1)[2] : !i || i === 9)) tags.push([p, p + m[1].length + (m[2] === '번' ? 1 : 0), i]);
    }
    const said = tags.map(([, end]) => end < at.length ? rowAt(end) : ''), priced = AMOUNT.test(said[4]) && !said.slice(0, 3).some(row => AMOUNT.test(row));
    if (tags.length < 5 || tags.at(-1)[2] < tags.length && !priced && !said.some(blank) && !/우리 ?가게 ?한 ?장|보낼 ?답장|내 ?답장/.test(all)) return null;
    if (heads.some(p => LINES.some(l => rowAt(p).startsWith(`${l.label}:`)))) return null; // 「운영 조건:」 아래에 번호를 붙여 적은 우리 양식이다
    guess = true;
  }
  LINES.forEach((l, i) => { if (!asks[i].length) { const hit = cut(blur(plainLabel(l.ask), 5)); if (hit) asks[i].push(hit); } });
  // 줄 밖에 인쇄된 글이 나오면 앞줄은 거기서 끝난다
  const stops = heads.filter(p => TOP.test(rowAt(p)) || REPLIES.test(rowAt(p)));
  printed.forEach((hits, k) => { for (const hit of hits.length ? hits : [blur(PRINTED[k], 5)]) if (hit && (hits.length || !passing(hit))) stops.push(cut(hit)[0]); });
  if (!every(ASIDE).length) cut(blur(ASIDE, 5));

  const spots = asks.flatMap((hits, i) => hits.map(hit => [...hit, i])).sort((a, b) => a[0] - b[0]), egs = LINES.map(l => plainLabel(l.eg));
  const before = k => spots[k - 1]?.[1] ?? 0, after = k => spots[k + 1]?.[0] ?? rest.length;
  /** 인쇄된 두 줄 사이에 답이 끼어 나뉜 글. 조각을 모두 찾았을 때만 걷어 낸다 */
  const split = (want, from, to) => {
    const hits = [];
    for (let more = want; more; more = more.slice(hits.at(-1)[1] - hits.at(-1)[0])) {
      let n = more.length, hit = null;
      while (n >= Math.min(4, more.length) && !(hit = find(more.slice(0, n), hits.at(-1)?.[1] ?? from, to))) n--;
      if (!hit || hits.length > 3) return null;
      hits.push(hit);
    }
    return hits.map(cut);
  };
  // 보기는 묻는 말마다 하나씩만 걷어 낸다. 보기와 같은 말을 답으로 적은 가게도 있다
  const lost = spots.filter(([from, to, i], k) => !(cut(find(egs[i], to, after(k))) ?? split(egs[i], to, after(k)) ?? cut(find(egs[i], before(k), from))));
  // 보기가 거의 다 함께 온 글에서만 조금 틀린 보기까지 찾는다. 보기를 빼고 옮긴 글에서 보기와 비슷한 답을 지우지 않으려는 것이다
  if (lost.length * 2 <= spots.length) for (const s of lost) cut(blur(egs[s[2]], 6, s[1], after(spots.indexOf(s))));
  egs.forEach((eg, i) => { if (!asks[i].length) every(eg); });

  const starts = new Map(); // 줄이 시작되는 자리 → 몇째 줄
  for (const [from, to, i] of tags) { cut([from, to]); starts.set(from, i); }
  spots.forEach(([ask, , i], k) => {
    const from = before(k), name = plainLabel(LINES[i].label), no = String(i + 1);
    if (tags.some(t => t[2] === i && t[0] >= from && t[1] <= ask)) return;
    let end = ask; while (end > from && rest[end - 1] === HOLE) end--;
    let p = rest.slice(from, end).endsWith(name) ? end - name.length : heads.filter(h => h >= from && h < end && rest.startsWith(name, h) && edge(h + name.length)).pop() ?? -1;
    if (p < 0) { starts.set(ask, i); return; }
    cut([p, p + name.length]);
    if (!heads.includes(p) && rest.slice(from, p).endsWith(no)) p = cut([p - no.length, p])[0]; // 모두 한 줄에 붙은 글
    starts.set(p, i);
  });

  const raw = all.split(''); at.forEach((i, p) => { if (rest[p] === HOLE) raw[i] = HOLE; });
  const text = raw.join('');
  // 휴대폰의 글자 인식은 줄마다 한 칸씩 띄거나(airy) 한 번도 띄지 않는다(dense). 사람이나 AI가 옮긴 글은 번호가 바뀔 때만 띄거나,
  // 굵은 글씨와 「답:」 같은 이름표를 붙인다(retold)
  const lines = all.split('\n').map(line => line.trim()), full = lines.filter(Boolean).length, pairs = lines.filter((line, i) => line && lines[i + 1]).length;
  const airy = pairs * 8 < full, dense = (full - 1 - pairs) * 8 < full;
  const retold = /\*\*|^#+ /m.test(all) || /^[^\p{L}\n]*(?:답변?|손글씨|필기|작성 ?내용|적은 ?(?:글|내용|답))\s*[)\]]?\s*[:：]/mu.test(all);
  /** 한 줄에서 인쇄된 글과 꾸밈을 뺀 글. 남은 것이 없으면 ''. idle: 어느 줄에도 속하지 않는다, torn: 줄 가운데서 인쇄된 글을 만나 끝났다 */
  const clean = (line, idle, torn) => {
    const row = bare(trimTail(line.split(/\u0000+/).map((bit, k, bits) => {
      if (k) bit = bit.replace(/^[\s?？!.,:：;|)）\]}」』”’*_/→=>\-]+/u, '');
      return torn || k < bits.length - 1 ? trimTail(trimTail(bit, OPENERS).replace(ASKING, '$1'), OPENERS) : bit;
    }).filter(bit => LETTER.test(bit)).join(' ').replace(/\*\*+/g, '').replace(/(^|[^\p{L}\p{N}])\*|\*(?=[^\p{L}\p{N}]|$)/gu, '$1').replace(/^[\s|#]+/, ''), ' \t|').replace(/\s+/g, ' '));
    const m = CUE.exec(row), said = m ? (m[1] || m[2] ? '' : bare(row.slice(m[0].length))) : row;
    return !LETTER.test(said) || (idle ? SMALL : LOGO).test(said) || FACE.test(said) || TOP.test(said) || !/\p{L}/u.test(said) && /^\D?(?:[1-9]|1[0-6])\D?$/.test(said) || idle && /^[\d\s년월일./-]+$/u.test(said) ? '' : said;
  };
  const marks = [...new Set([0, ...starts.keys(), ...stops])].sort((a, b) => a - b);
  const parts = marks.map((from, k) => {
    const i = starts.get(from) ?? -1, rows = [], extra = []; let said = 0, shut = i < 0; // said: 답이 이름과 한 줄에 있으면 1, 아랫줄에 있으면 2
    text.slice(from ? at[from] : 0, at[marks[k + 1]] ?? text.length).split('\n').forEach((line, n, lines) => {
      if (!line.includes(HOLE) && !LETTER.test(line)) { shut ||= said === 1 || said && !airy; return; } // 답을 적은 뒤의 빈 줄은 그 줄을 닫는다
      const row = clean(line, shut, n === lines.length - 1 && k + 1 < marks.length);
      if (!row) return;
      if (shut) { extra.push(row); return; }
      said ||= n ? 2 : 1;
      if (!blank(row)) rows.push(row);
    });
    return { i, rows, extra, said };
  });
  // 글자 인식은 왼쪽 인쇄 글과 오른쪽 손글씨를 따로 읽어, 답이 다음 줄의 이름 앞에 오거나 뒤에 몰린다. 빈 줄이나 줄 밖의 글이 하나라도 있으면
  // 어느 줄의 답인지 알 수 없으니 아무 데도 넣지 않는다. 틀린 줄에 넣은 답은 사장님이 알아차리기 어렵다
  const told = parts.filter(part => part.said), last = parts.findLastIndex(part => part.i >= 0);
  const mixed = sure && (airy || dense) && !retold && told.filter(part => part.said === 1).length * 2 < told.length && parts.some((part, k) => k <= last && (part.i < 0 ? part.extra.length : !part.said));
  const got = {}, extra = [];
  for (const { i, rows, extra: more } of parts) {
    if (mixed) extra.push(...rows); else if (rows.length) { const id = LINES[i].id; got[id] = [...new Set([...got[id] ?? [], ...rows])]; }
    extra.push(...more);
  }
  return { out: Object.fromEntries(Object.entries(got).map(([id, rows]) => [id, rows.join(SHORT.has(id) ? ' ' : '\n')])), extra, sure, guess, named: tags.map(([, , i]) => LINES[i].id) };
}

/** 표로 그려 준 글(「| 1 | 이름 | 봄날 |」)은 칸마다 탭으로 떼어 놓고, 칸 안에서 바꾼 줄은 줄로 되돌린다 */
const untable = text => !text.includes('|') ? text : text.split('\n').flatMap(line => {
  const row = line.trim();
  if (row.length < 3 || row[0] !== '|' || !row.endsWith('|')) return [line];
  const cells = row.slice(1, -1).split('|').map(cell => cell.trim());
  return cells.every(cell => /^:?-*:?$/.test(cell)) ? [] : cells.join('\t').split(/<br\s*\/?>/i);
}).join('\n');

/** 이름표가 붙은 글에서 열여섯 줄을 읽는다: 우리가 내보낸 글, 책을 따라 적은 가게 정보, 솔리오가 내보낸 사업계획서, 메모장에 적어 둔 글.
 *  이름표 없는 줄은 앞줄에 이어 붙이고, 빈 줄이 나오면 그 칸을 닫는다. 빈 줄 뒤에도 같은 꼴의 목록이 이어지면 그 칸의 글로 본다 */
function readRows(all) {
  const out = {}, extra = [], rows = all.split('\n'), memo = MEMO.test(all), ours = all.trimStart().startsWith(TITLE);
  const pass = row => { if (LETTER.test(row)) extra.push(row.replace(/\s+/g, ' ').trim()); };
  // under: 지금 칸이 제목이나 값 없는 이름으로 열렸다, gap: 빈 줄을 지났다, last: 지금 칸에 마지막으로 넣은 줄, open: 칸을 연 줄의 줄머리 꼴, wait: 아랫줄의 값을 기다리는 약속이나 연락처 이름
  let at = '', under = false, gap = false, last = '', open = '', wait = null, over = false; // over: 메모가 끝나 AI에게 시키는 말이 이어진다
  const add = (id, row) => { out[id] = out[id] ? `${out[id]}\n${row}` : row; last = row; };
  const put = (id, v) => { const row = trimTail(v.replace(/^[\s*]+/, ''), ' \t*'); if (!blank(row)) id ? add(id, row) : pass(v); };
  const below = i => { while (++i < rows.length) if (rows[i].trim()) return rows[i]; return ''; };
  const settle = () => { if (wait?.row) add('terms', wait.row); wait = null; };
  const shut = () => { settle(); at = ''; under = false; };
  const begin = (id, row) => { settle(); at = id; last = ''; open = mark(row); };
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i].trim()) { gap = true; continue; }
    if (ours && out[at] && !gap && /^ {2}\S/.test(rows[i])) { add(at, rows[i].trim()); continue; }
    const row = rows[i].trim().replace(/[^\S\t]+/g, ' ').replace(/ ?\t[\t ]*/g, '\t');
    if (gap && last && !((at === 'price' || at === 'goods') && AMOUNT.test(row)) && !(BULLET.test(row) && BULLET.test(last))) shut();
    gap = false;
    if (!at && /^[#*[ ]*우리 가게 (?:한 장|정보)(?: ?\([^)]*\))?[\]*:： ]*$/u.test(row)) continue;

    // 이름과 값이 한 줄에 있다: 쌍점, 줄표, 표의 탭. 칸 밖과 짧게 적는 칸에서는 띄어 적은 꼴까지 본다(운영 조건 칸에서는 연락처만)
    const loose = LOOSE.exec(row), near = spaced(row);
    const split = near && (at ? BRIEF.has(at) || at === 'terms' && OTHER.has(plainLabel(near[0])) : !over) ? near : null;
    // 「금액 - 1호: 43,000원」의 이름은 「금액」이다. 아는 이름을 먼저 찾고, 없으면 쌍점 앞을 이름으로 본다
    const colon = PAIR.exec(row), pair = [colon, loose].find(p => p && known(plainLabel(p[1]))) ?? (split && [row, ...split]) ?? colon;
    const key = pair && plainLabel(pair[1]), named = pair && NAMES.get(key);
    if (named) {
      const value = row.includes('\t') && known(plainLabel(pair[2].split('\t')[0])) ? '' : pair[2]; // 「메뉴(탭)가격」은 표의 머리줄이다
      if (named === 'name' && out.name) { if (value.trim() !== out.name) pass(row); shut(); continue; } // 가게 이름은 하나다
      begin(named, row); under = EMPTY.test(value); put(at, value);
      if (!under && !last) shut(); // 「(빈칸)」이라고 적었다. 아랫줄은 이 칸의 글이 아니다
      continue;
    }
    if (key === MEMO_END) { shut(); over = true; continue; }
    if (key) {
      const value = pair[2], none = EMPTY.test(value), same = mark(row) && (last ? mark(row) === mark(last) : under);
      // 값이나 상품 목록의 한 줄이다: 「포장: 1,000원」, 「블로그: 월 30만원」, 「- 보관: 월 3만원」. 「환불: 100%」와 「배송: 5만원 이상 무료」는 약속이다
      const item = MONEY.test(value) && !OVER.test(value) && (at === 'price' || at === 'goods' && (OTHER.has(key) || same));
      if (!item && (TERMS.has(key) || memo && (!under || SHORT.has(at) || at === 'price'))) {
        if (!under || SHORT.has(at) || none && TERMS.has(key)) { begin('terms', row); under = false; }
        const name = pair[1].replace(/^[\s>*•\-#]+|\**\s*$/g, '');
        if (!none) { const keep = last; add('terms', `${name}: ${value.replace(/^\s*\**\s*/, '').trim()}`); if (at !== 'terms') last = keep; }
        else if (at === 'terms' && TERMS.has(key)) wait = { name, to: 'terms' };
        continue;
      }
      if (!item && !VIA.has(at) && (OTHER.has(key) || SHORT.has(at))) { shut(); none ? wait = { name: pair[1].replace(/^[\s>*•\-#]+|\**\s*$/g, '') } : pass(row); continue; }
      if (wait?.to) { add('terms', `${wait.name}: ${bare(row).replace(/\s*[:：]\s*/, ' ')}`); wait = null; continue; }
      if (at || !none) put(at, row);
      continue;
    }

    // 이름만 있고 값은 아랫줄에 있다
    const head = row.length < 60 ? HEAD.exec(row) : null, title = head ? plainLabel(head[1]) : '', titled = NAMES.get(title);
    if (titled) { begin(titled, row); under = true; continue; }
    const reach = OTHER.has(title), after = TERMS.has(title) || reach ? below(i) : '', told = REPLY.test(after) || reach && DIALS.test(after);
    if (after && (DRESSED.test(row) || reach && told && !VIA.has(at) || (!at || mark(row) === open) && (ALONE.has(title) && !known(plainLabel(after)) || told))) {
      const name = head[1].trim(), listed = at === 'terms' && !DRESSED.test(row) ? row.trim() : '';
      if (reach) { shut(); wait = { name }; } else { begin('terms', row); under = false; wait = { name, to: 'terms', row: listed }; }
      continue;
    }
    if (/^\s*#/.test(row)) { shut(); continue; }
    if (at === 'name' && out.name) { pass(row); shut(); continue; } // 가게 이름은 한 줄이다
    if (wait) {
      const { name, to } = wait, value = bare(row);
      wait = null;
      if (!EMPTY.test(value)) to ? add(to, `${name}: ${value}`) : pass(`${name}: ${value}`);
      continue;
    }
    put(at, row);
  }
  settle();
  return { out, extra };
}

/** 붙여 넣은 글에서 열여섯 줄을 읽는다. 수업 활동지를 옮긴 글이면 인쇄된 물음과 보기를 빼고 읽는다.
 *  left에 배열을 주면 어느 칸에도 넣지 않은 글을 적힌 차례로 담는다. 붙인 사람에게 빠진 것을 보여 주려는 것이다 */
export function readSheetText(text, left) {
  const all = untable(String(text ?? '').slice(0, 40000).normalize('NFC').replace(/\r\n?/g, '\n'));
  const paper = readPaper(all), rows = paper?.sure ? null : readRows(all), ids = Object.keys(rows?.out ?? {});
  // 묻는 말이 없으면 이름표로도 읽어 본다. 번호와 이름이 맞지 않는 줄까지 이름표로 더 읽힌 글은 이름표 쪽을, 번호만으로 짐작한 것은 이름표로 읽힌 줄이 없을 때만 쓴다
  const { out, extra } = !rows || paper && (paper.guess ? ids.every(id => id === 'terms') : ids.every(id => paper.named.includes(id)) || Object.keys(paper.out).length >= ids.length) ? paper : rows;
  // 칸의 한도를 넘어 잘리는 글도 빠진 글이다
  if (left) left.push(...extra, ...LINES.map(({ id, max }) => [...tidy(out[id], Infinity)].slice(max).join('').replace(/\s+/g, ' ').trim()).filter(row => LETTER.test(row)));
  return cleanSheet(out);
}

/* 주소에 싣는 꼴. 첫 글자가 b면 줄인 것이고 a면 그대로다(글을 줄이지 못하는 옛 브라우저).
 * 화면이 저장하거나 보내기 전에는 # 뒤에만 실어, 주소를 열어도 적은 글이 서버로 가지 않는다. */
const GAP = '\u001f', PACKED = /^[ab][A-Za-z0-9_-]{2,20000}$/, MAX_BYTES = 40000;
const toB64 = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const fromB64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function through(bytes, stream) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader(), parts = [];
  for (let size = 0; ;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) { await reader.cancel(); throw new RangeError('한 장이 너무 길다'); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
export async function packSheet(sheet) {
  const s = cleanSheet(sheet), bytes = new TextEncoder().encode(IDS.map(id => s[id] || '').join(GAP).replace(/\u001f+$/, ''));
  try { return 'b' + toB64(await through(bytes, new CompressionStream('deflate-raw'))); } catch { return 'a' + toB64(bytes); }
}
/** 읽지 못하면 null */
export async function unpackSheet(code) {
  if (typeof code !== 'string' || !PACKED.test(code)) return null;
  try {
    const raw = fromB64(code.slice(1)), bytes = code[0] === 'a' ? raw : await through(raw, new DecompressionStream('deflate-raw'));
    const rows = new TextDecoder('utf-8', {fatal: true}).decode(bytes).split(GAP);
    const sheet = cleanSheet(Object.fromEntries(IDS.map((id, i) => [id, rows[i] || ''])));
    return countLines(sheet) ? sheet : null;
  } catch { return null; }
}

/** 한 장을 제품의 칸으로 옮긴다. 같은 칸으로 가는 줄은 줄을 바꿔 잇는다. to: 'solio' | 'pulse' | 'desk' */
export function sheetTo(to, sheet) {
  const s = cleanSheet(sheet), out = {};
  for (const l of LINES) if (l[to] && s[l.id]) out[l[to]] = out[l[to]] ? `${out[l[to]]}\n${s[l.id]}` : s[l.id];
  return out;
}
/** 제품의 칸에서 한 장을 만든다. 두 줄이 한 칸을 함께 쓰면 앞줄에 담는다 */
export function sheetFrom(to, fields) {
  const out = {}, seen = new Set();
  for (const l of LINES) if (l[to] && !seen.has(l[to])) { seen.add(l[to]); out[l.id] = fields?.[l[to]]; }
  return cleanSheet(out);
}
