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
  ['goods', '파는 것', '주로 파는 메뉴나 물건, 해 주는 일은 무엇인가요?', '문구 적는 한두 사람용 작은 케이크, 제철 과일 1호, 부모님 생신용 2호', 600, 'essence.products', 'name', 'service', '대표상품 상품과서비스 주요상품과서비스 상품 파는것과가격 메뉴와가격 메뉴및가격 서비스와가격 서비스및가격 상품과가격 메뉴 대표메뉴 주요메뉴 인기메뉴 추천메뉴 제품 대표제품 주요제품 주메뉴 시그니처메뉴 메뉴판 상품명 제품명 주요상품 인기상품 판매상품 판매제품 판매품목 판매메뉴 취급품목 품목 서비스 주요서비스 시술'],
  ['price', '값', '종류별 기본 가격과 추가 비용은 얼마인가요?', '작은 케이크 22,000원, 1호 43,000원, 2호 58,000원, 그림 추가 5,000원', 600, 'essence.pricing', '', 'price', '가격 가격구조 가격과단위 대표가격안내 가격표 가격안내 가격대 대표가격 메뉴가격 요금 요금표 이용요금 비용 단가 금액'],
  ['who', '주 손님', '주로 어떤 손님이 무슨 일로 찾나요?', '부모님 생신과 아이 백일을 챙기는 동네 손님', 600, 'audience.targetCustomers', 'audience', '', '주고객 핵심고객 고객 보는사람 주요고객 주요손님 손님 손님층 고객층 타깃 타겟'],
  ['worry', '손님의 걱정', '손님이 자주 묻거나 망설이는 점은 무엇인가요?', '너무 달까 봐, 사진과 다르게 나올까 봐', 600, 'audience.customerPain', '', '', '고민 고객의고민 걱정 손님고민 자주묻는질문 자주묻는것 자주받는질문 고객의걱정 자주하는걱정'],
  ['why', '고르는 까닭', '단골손님이 자주 칭찬하는 점은 무엇인가요?', '덜 달아 어른도 다 드신다, 찾으러 오기 전에 완성 사진을 보내 준다', 600, 'essence.differentiators', 'facts', '', '선택이유 차별점 차별점과강점 옆가게와다른점 강점 장점 특징 가게의강점 가게강점 가게의특징 가게특징 고르는이유 선택하는이유 칭찬하는점 자랑 자랑거리'],
  ['proof', '확인한 근거', '다녀간 손님 수나 판 개수는 얼마고 언제 확인했나요?', '3년 동안 1,840개, 다시 주문한 손님 410명(12월 20일 장부)', 600, 'essence.proof', 'facts', '', '근거 실적 판매실적 성과 성과근거 확인된근거와성과 확인한자료와날짜 확인한자료 확인자료와날짜 믿게할사실'],
  ['act', '바라는 행동', '가게를 알게 된 손님이 바로 무엇을 하기를 바라나요?', '찾아갈 날짜와 크기, 넣을 문구를 문자로 보내기', 600, 'audience.conversionGoal', '', '', '원하는행동과전환목표 원하는행동 원하는행동과행동할곳 보고나서'],
  ['way', '알게 되는 길', '새 손님은 주로 어떻게 가게를 처음 알게 되나요?', '지도 검색, 먼저 먹어 본 이웃의 소개', 600, 'audience.channels', '', '', '유입경로 주요유입경로 주요유입통로'],
  ['tone', '말투', '손님께 평소 말투로 보내는 문장은 무엇인가요?', '네, 토요일 오후로 잡아 드릴게요. 넣을 문구만 알려 주세요', 600, 'taste.voiceTone', '', '', '내말투 평소말투 응대말투 손님에게쓰는말투'],
  ['mood', '분위기', '사진이나 안내물은 어떤 색감과 느낌이 좋나요?', '낮 햇살이 드는 나무 탁자, 연한 미색과 연두색', 600, 'taste.brandMood', '', '', '화면분위기 원하는분위기'],
  ['avoid', '피할 것', '글이나 사진에서 피할 말과 느낌은 무엇인가요?', '지금 안 사면 품절이라는 재촉, 눈이 아픈 원색', 600, 'taste.avoidStyle', 'avoidNote', '', '피하고싶은느낌 피할느낌 피할말 피할표현 쓰지않을말 금지어'],
  ['rival', '견주는 곳', '손님이 우리 가게 대신 가는 곳은 어디인가요?', '역 앞 대형 빵집, 옆 동네 주문 케이크 가게', 600, '', '', '', '경쟁사 경쟁대안 대안두곳 경쟁가게와대안 경쟁가게 경쟁업체 경쟁매장 대신가는곳'],
  ['terms', '운영 조건', '여는 시간, 예약 등 꼭 알릴 점은 무엇인가요?', '화요일부터 토요일 12시에서 19시, 이틀 전 저녁 6시 마감, 매장 수령, 주문 마감 전까지 환불', 1000, 'promise.terms', '', 'rules', '운영 운영안내 운영정보 마감한도환불 예약과배송및매장규칙 영업조건 제공방식과조건 이용안내 매장안내 안내사항 유의사항 주의사항 공지사항 매장규칙'],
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
const OTHER = new Set('전화 전화번호 대표전화 대표번호 연락처 문의전화 휴대폰 휴대전화 핸드폰 팩스 이메일 메일 메일주소 인스타 인스타그램 블로그 홈페이지 누리집 웹사이트 사이트 페이스북 유튜브 틱톡 스레드 카카오톡 카톡 카톡채널 카카오채널 오픈채팅 네이버 스마트스토어 링크 사장 사장님 사장이름 대표 대표자 대표이름 대표자명 대표자이름 성함 매출 월매출 연매출 담당 담당자 원장 점장 직원 직원수 사업자번호 사업자등록번호 계좌 계좌번호 작성일 작성자 날짜 비고'.split(' '));
// 꾸밈 없이 홀로 적혀도 파는 것일 리 없는 이름. 「포장」, 「보관」, 「블로그」는 그 일을 파는 가게가 있어, 꾸몄거나(「[포장]」) 뒤에 대답이 올 때만 이름표로 본다
const ALONE = new Set(('영업시간 영업일 휴무일 쉬는날 영업안내 운영시간 이용시간 오픈시간 여는시간 여는날 브레이크타임 라스트오더 마지막주문 휴무 휴일 정기휴무 정기휴일 주문마감 주문방법 주문기한 예약안내 예약방법 예약변경 예약바꾸기 예약금 배달지역 배달비 배송비 택배비 받아가는법 찾아오는길 찾아오는법 오시는길 오는길 위치 주소 주차 주말문의 결제방법 교환환불 환불규정 취소규정 환불 취소 유통기한 보관방법 소요시간 준비물 상품문제 입실 퇴실 체크인 체크아웃 와이파이'
  + ' 전화번호 대표전화 대표번호 연락처 문의전화 메일주소 사장이름 대표자 대표이름 대표자명 대표자이름 성함 담당자 사업자번호 사업자등록번호 계좌 계좌번호 직원수 작성일 작성자').split(' '));
// 가게로 바로 닿는 번호와 주소. 어느 칸에 적었든 보내는 글에 싣지 않는다. 바라는 행동과 알게 되는 길의 첫 대답일 때만 둔다
const DIRECT = new Set('전화 전화번호 대표전화 대표번호 연락처 문의전화 휴대폰 휴대전화 핸드폰 팩스 이메일 메일 메일주소 사업자번호 사업자등록번호 계좌 계좌번호'.split(' ')), LEDGER = /계좌|사업자/u;
const known = name => NAMES.has(name) || TERMS.has(name) || OTHER.has(name);
/** 이름표의 이름. 「고르는 까닭(단골 칭찬)」, 「전화(예약)」은 괄호를 떼야 아는 이름이다 */
const labelOf = name => { const key = plainLabel(name), core = plainLabel(name.replace(/[(（][^()（）]*[)）]/g, '')); return known(key) || !known(core) ? key : core; };
// 번호 뒤의 이름을 제 말로 다듬어 적었을 때(「4. 판매 메뉴」) 그 줄의 이름으로 볼 낱말. 하나도 없으면 활동지에 없는 이름이다(「6. 매장 규모」)
const KIN = ['이름 상호', '하는일 업종 업태', '소개 문구 한마디', '파는 판매 메뉴 상품 제품 품목 서비스 시술', '값 가격 금액 요금 비용 단가', '손님 고객 타깃 타겟 대상', '걱정 고민 질문 묻는 망설', '까닭 이유 강점 장점 특징 차별 매력 칭찬 고르는', '근거 실적 성과 기록 후기',
  '행동 바라는 원하는', '경로 유입 알게 채널', '말투 어투 톤 응대', '분위기 색감 느낌 무드 톤', '피할 피하 금지', '견주는 경쟁 비교 대안 대신', '운영 조건 영업 안내 규칙'].map(words => words.split(' '));
// 이름에 쓰는 낱말만으로 된 줄: 「주요 고객」, 「확인된 근거」. 값 없이 홀로 있으면 비워 둔 칸의 이름이다. 「동네 손님」, 「친절한 말투」는 답이다
const ONLY = KIN.map(words => new RegExp(`^(?:${words.join('|')}|주요|주된|주|핵심|대표|우리|가게|매장|확인된|확인한|확인|평소|기본|유입|운영|영업|이용|판매|취급|한줄|자주|추가|가는|손님에게|손님께|손님이|손님의|고객에게|고객이|고객의|정보|내용|사항|방법|목록|종류|문구|포인트|표현|것|점|곳|말|안내|규칙|대상|업체|상대)+$`, 'u'));
// 한 줄로 끝나는 칸. 모르는 이름표가 붙은 줄을 잇지 않는다
const SHORT = new Set(['name', 'type', 'line']), BRIEF = new Set([...SHORT, 'goods', 'price']);
// 「네이버」, 「전화: 010」이 그 칸의 대답인 곳
const VIA = new Set(['way', 'act']);
// 책을 따라 적은 메모의 제목과, 답장을 받으려고 맨 밑에 두는 줄
const MEMO = /(?:^|\n)[^\S\n]*우리 가게 정보[^\S\n]*(?:\n|$)/, MEMO_END = '가게정보에없는것';
// 「이름: 값」, 「- **말투** : 값」, 「8. 한 줄 소개: 값」. 「10:00」과 「https://」의 쌍점은 이름표가 아니다.
// 앞 글자를 되돌아보는 정규식(뒤보기)은 쓰지 않는다: iOS 16.4 전 아이폰에서는 그런 식이 든 파일을 부르는 화면이 통째로 열리지 않는다
const PAIR = /^[\s>*•\-#]*(?:\d{1,2}[.)]\s*|[①-⑳]\s*)?([^:：]{0,23}[^:：\d](?=[:：])|[^:：]{1,24}(?=[:：](?!\d)))[:：](?!\/\/)(.*)$/u;
// 「메뉴 - 꽃다발」, 「**메뉴** 꽃다발」, 표에서 옮긴 「메뉴(탭)꽃다발」. 아는 이름일 때만 읽는다
const LOOSE = /^[\s>*•#]*(?:\d{1,2}[.)]\s*|[①-⑳]\s*)?([^:：\t]{1,16}?)(?:\s+[-–—=]\s+|\t+|\*\*\s+(?:[-–—=]\s+)?)(\S.*)$/u;
// 값이 다음 줄에 오는 제목: 「### 말투」, 「[말투]」, 「<말투>」, 「■ 말투」, 「**말투**」, 「말투」
const HEAD = /^(?:[\s<>*•\-#[「【〈《\u25a0-\u25ff]|\p{Extended_Pictographic}\ufe0f?)*(?:\d{1,2}[.)]\s*|[①-⑳]\s*)?([\p{L}\p{N} ,()]{1,24}?)[\]」】〉》>*\s]*$/u;
const EMPTY = /^[\s_()[\]\\*.·…~\/ㅡ–—―□☐-]*$|^[[(（]?\s*(?:추가 ?)?확인(?:이)? ?필요(?:함|합니다|해요)?\s*[\])）]?$|^\[[^\]]*\]$/u;
const BULLET = /^\s*(?:[-*•·>]|\d{1,2}[.)])\s*\S/u;
const AMOUNT = /\d[\d,.]*\s*(?:원|[만천백]|달러|%)|[₩$]\s*\d|\d,\d{3}/u;
const MONEY = /\d[\d,.]*\s*(?:원|[만천백]|달러)|[₩$]\s*\d|\d,\d{3}/u, COUNT = /[₩$]?\s*\d[\d,.]*\s*(?:[만천백]\s*원?|원|달러)?|부터|까지|이상|이하|~/gu, OVER = /이상|이하|미만|넘/u;
// 이름 뒤에 온 대답: 「가능」, 「없음」, 전화번호, 계정, 누리집과 메일 주소
const REPLY = /^[\s>*•\-]*(?:(?:가능|불가|안 ?[되돼됩하합함해받]|하지 |못 |없|있|무료|유료|필수|사절|환영)(?!.*[?？]\s*$)|(?:@|https?:|www\.|[\w.+-]{1,64}@)\S+$|[+\d][\d\s()-]{7,}$|[A-Za-z][\w.-]{2,}$)/u;
// 전화번호, 계정, 주소로 시작하는 말: 「010-0000-0000 (예약 전용)」
const DIALS = /^[\s>*•\-]*(?:[+\d(][\d\s()-]{7,}|@\w|https?:|www\.|[\w.+-]{1,64}@\S)/u;
const DRESSED = /[#<[「【〈《\u25a0-\u25ff]|\p{Extended_Pictographic}|\*\*/u, BOSS = /^(?:사장님?|대표|담당|원장|점장)$/u;
const bare = row => row.replace(/^(?:[\s>*•·]|\p{Extended_Pictographic}\ufe0f?|[-–—](?![\d₩$]))+/u, '').trim(); // 「-5,000원」의 빼기는 글머리표가 아니다
/** 「## 2. 손님」에 붙은 #의 수 */
const level = row => /^[\s>]*(#{1,6})\s/.exec(row)?.[1].length ?? 0;
/** 줄머리의 도형이나 이모지. 앞줄과 같으면 제목이 아니라 목록이다: 「💐 꽃다발」 아래의 「💐 포장」 */
const badge = row => /^[\s>*•·-]*([\u25a0-\u25ff]|\p{Extended_Pictographic})/u.exec(row)?.[1];
/** 줄머리의 꼴: 글머리표면 '-', 번호면 '1'. 칸을 연 줄과 꼴이 다르면 제목이 아니라 그 칸의 목록이다 */
const mark = row => /^\s*(?!\*\*)[-*•·>]\s*\S/u.test(row) ? '-' : /^\s*(?:\d{1,2}[.)]|[①-⑳])/u.test(row) ? '1' : '';
/** 「영업시간 10시~20시」, 「쉬는 날 월요일」, 「인스타 @bom」, 「가격 3만원」처럼 이름과 값을 띄어 적은 줄 → [이름, 값]. 「전화 상담」과 「보관 1일 5,000원」은 파는 것이다 */
function spaced(row) {
  const words = row.replace(/^[\s>*•·\-]*(?:\d{1,2}[.)]\s*|[①-⑳]\s*)?/u, '').split(/\s+/);
  for (let n = Math.min(3, words.length - 1); n > 0; n--) {
    const name = words.slice(0, n).join(' '), key = plainLabel(name), rest = words.slice(n).join(' ');
    if (rest.split('**').length % 2 === 0) continue; // 굵은 이름의 가운데서 갈렸다: 「**영업시간 문의** — 11시부터」
    if (NAMES.get(key) === 'price' ? /^[₩$]?\s*\d/u.test(rest) && MONEY.test(rest) : !MONEY.test(rest) && (TERMS.has(key) && ALONE.has(key) && !/[?？]\s*$/.test(rest) || (TERMS.has(key) || OTHER.has(key)) && REPLY.test(rest) || OTHER.has(key) && DIALS.test(rest))) return [name, rest];
  }
  return null;
}

// 연락처만 적은 줄: 「010-0000-0000 (예약 전용)」, 「예약 문의 02-000-0000」, 「국민 000000-01-000000」, 메일 주소. 「예약은 010-0000-0000으로 문자」는 문장이라 둔다
const CALL = /^(?:[^\p{L}\d]|전화|문의|예약|상담|주문|매장|가게|대표|번호|휴대폰|핸드폰|연락처|계좌|입금|팩스|이?메일|TEL|HP|[TMF](?=[ .:])|은행|뱅크|국민|신한|우리|하나|농협|기업|카카오|토스|새마을(?:금고)?|신협|우체국|수협|부산|대구|광주|전북|경남|제일)*(\+?\d[\d\s().-]{6,}\d|[\w.+-]{1,64}@[\w-]+\.[\w.-]+)\s*(?:[(（].*|[/|][\d\s().+-]*)?$/iu;
/** 전화번호나 메일 주소만 적은 줄이면 1, 계좌나 사업자 번호면 2 */
const call = row => {
  const pair = PAIR.exec(row), hit = CALL.exec(pair && !pair[1].includes(',') ? pair[2] : row)?.[1] ?? '', digits = hit.replace(/\D/g, '');
  if (hit.includes('@') || /^(?:(?:82|0)\d{8,11}|1(?:5(?:22|44|66|77|88|99)|6(?:44|61|66|68|70|88)|8(?:11|33|55|66|77|99))\d{4})$/.test(digits) && !/^\d+\.\d+$/.test(hit)) return 1;
  return /^\d{2,6}(?:-\d{2,8}){1,4}$|^\d+$/.test(hit) && digits.length > 9 && !/^20\d\d-[01]\d-/.test(hit) ? 2 : 0;
};
/** 열여섯 줄에 들지 않는 연락처와 장부의 줄이면 1, 이름만 홀로 적어 아랫줄이 그 값이면 2: 「전화: 010」, 「계좌번호」. 「블로그: 월 30만원」은 파는 것이고, 바라는 행동의 첫 줄에 적은 「전화: 010」은 대답이다 */
function contact(row, id, first) {
  const [, name = row, value = ''] = PAIR.exec(row) ?? LOOSE.exec(row) ?? [row, ...spaced(row) ?? []], key = plainLabel(name), said = REPLY.test(value) || DIALS.test(value), dial = call(row);
  if (dial) return VIA.has(id) && first && dial < 2 && !LEDGER.test(key) ? 0 : 1;
  const boss = id !== 'goods' && BOSS.test(key) && /^\s*[가-힣]{2,4}\s*$/u.test(value); // 「대표: 김아무개」. 「대표: 떡볶이」는 파는 것이다
  if (!OTHER.has(key) || VIA.has(id) && (first ? !LEDGER.test(key) : !DIRECT.has(key)) || !said && (!ALONE.has(key) && !boss || BRIEF.has(id) && MONEY.test(value))) return 0;
  return LETTER.test(value) ? 1 : 2;
}

// 옮긴 쪽이 덧붙인 말투: 「값: 지퍼는 길이마다 다른가요?」, 「값: 비어 있습니다」
const REMARK = /(?:[?？]|(?:세요|게요|습니다|입니다|어요|아요|해요|예요|네요)[.!)」”"]*)\s*$/u;
/** 다른 칸의 이름표를 단 줄이면 [그 칸, 글]: 「5. 값: 3만원」 아래의 「영업시간: 10시~19시」. 이름표는 맞지만 옮긴 쪽의 말로 보이면 칸이 ''다 */
function elsewhere(line, id) {
  const row = line.trim().replace(/^\d{1,2}\t+/, ''), [, name = '', value = ''] = PAIR.exec(row) ?? LOOSE.exec(row) ?? [row, ...spaced(row) ?? []], key = labelOf(name), text = value.replace(/\s+/g, ' ').replace(/^[\s*]+|[\s*]+$/g, '');
  const to = NAMES.get(key) ?? (TERMS.has(key) && id !== 'terms' && !VIA.has(id) && (ALONE.has(key) || REPLY.test(text)) && !(BRIEF.has(id) && MONEY.test(text)) ? 'terms' : '');
  if (!to || to === id || id === 'way' && to === 'line' || (id === 'worry' || id === 'why') && ['price', 'goods', 'mood', 'terms'].includes(to) && !(/^(?:운영조건|파는것)$/.test(key) || to === 'terms' && /\d ?시|\d:\d\d|휴무/.test(text))) return null; // 「8. 고르는 까닭」 아래의 「가격: 저렴하다」
  if (!LETTER.test(text)) return NAMES.has(key) && /[:：][\s*]*$/.test(row) ? [to, ''] : null; // 「주 손님:」. 값은 아랫줄에 있거나 비워 두었다
  return [REMARK.test(text) && to !== 'tone' && to !== 'worry' || /[(（]\s*(?:제안|추천|예시|추정|초안|가안|예상)/.test(name) ? '' : to, NAMES.has(key) ? text : `${name.replace(/[*]/g, '').trim()}: ${text}`];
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
const TOP = /^(?:\d{1,2}[.)]\s*)?(?:우리 ?가게 ?한 ?장(?!\p{L})|적은 ?날(?=[\s*:：_./()~\[\]-]*(?:$|\d|[월년빈미「]|비어)))/u, REPLIES = /^(?:손님 ?문자|내 ?답장|(?:(?:손님(?:에게|께)? ?)?(?:바로 ?)?보낼 ?)?답장 ?(?:셋|3개|세 ?개))(?!\p{L})/u;
// 옮겨 적은 쪽에서 붙인 말. 사진마다의 제목(「뒷면 (10~16번)」, 「사진 2」), 빈칸이라는 말(「(비어 있음)」), 무엇을 옮겼는지(「보기: …」, 「손글씨: 봄날」)
const FACE = /^(?:\d{1,2}[.)]\s*)?[\s[(<「=~–—-]*(?:앞|뒤|[앞뒤뒷][쪽면장]|(?:첫|두) ?번째 ?(?:사진|장|이미지|페이지)|(?:사진|그림|이미지|페이지) ?\d(?:[\s:：·–—-]+[앞뒤뒷][쪽면장])?|\d ?(?:쪽|페이지|번 ?사진)|IMG_?\w+|image ?\d+)(?:\.\w{3,4})?[\])>」]*\s*(?:[(（][^)）]*[)）])?[\s:：=~–—-]*$/iu;
const NIL = /^(?:빈 ?칸|비어 ?있음|미 ?(?:기재|작성|기입)|공란|공백)$|^[(（<「[]\s*(?:(?:아무것|아직|현재|이 ?칸|손?글씨|흐려|필기|답변?|내용|작성|기재|적힌|적은|쓴)\S{0,3}\s?(?:(?:것|글|내용)\S?\s?)?){0,2}(?:(?:빈 ?[칸줄]|비어 ?있\S{0,3})(?:\s*[,.:;–—-][^()（）\n]*)?|비워 ?\S{0,3}|없\S{0,3}|안 ?(?:적|쓰|됨|함|보)\S{0,3}|못 ?(?:읽|알아|적|쓰)\S{0,4}|(?:적|쓰|채우|적혀 ?있|보이|(?:기재|작성|기입|답)[하되])지 ?않\S{0,3}|미 ?(?:기재|작성|기입)|공란|공백|생략\S{0,2}|(?:판독|읽기|알아보기) ?(?:불가|어려|힘들)\S{0,3}|(?:읽을|알아볼) ?수 ?없\S{0,3})\s*[)）>」\]]$/u;
// 답을 다 옮긴 뒤 덧붙인 말의 제목: 「## 추가 확인이 필요한 사항」, 「**더 채우면 좋은 곳**」, 「**확인해 주세요**」. 「**예약 전에 확인해 주세요**」는 손님에게 하는 말이라 둔다. 그 아래는 답이 아니라 빈칸과 할 일을 알린 말이다
const AFTER = /^[ \t>]*(?=#{1,6} |[\u25a0-\u25ff]|\*\*[^*\n]*\*\*[ \t:：]*$).*(?:(?:추가(?:로|적으로)?|더|함께|나중에) ?(?:확인|작성|정리|보완|채[우워울]|적[어으]|알려)|보완|(?:확인|작성|입력)이 ?필요한|(?:아직|현재) ?(?:빈 ?칸|비어)|(?:비어 ?있는|비워 ?둔|남은|빠진|미 ?(?:작성|기재)|(?:적|채우|채워지|작성[하되])지 ?않은) ?(?:칸|항목|부분|내용|곳|번호)|빈 ?칸(?: ?(?:안내|목록|정리|항목|채우기)|으로|\**[ \t:：]*$)|제안(?:$|[ \t:：(（*]|드|합|해))|^[ \t>]*(?:#{1,6} |\*\*(?=[^*\n]*\*\*[ \t:：]*$))(?!.*(?:방문|예약|주문|구매|이용|신청|결제|시술|입실|수령)\S{0,4} ?전).*확인(?:해 ?[주보](?:세요|실|시면)|할 ?(?:것|점|내용|사항|부분)|하면 ?좋)/gmu;
// 「확인 필요」에 종이와 글씨 이야기를 붙였으면 옮긴 쪽이 알린 말이다: 「확인 필요 (16번까지 채운 뒤 작성)」, 「확인 필요 - 글씨가 흐림」. 활동지에서는 남은 글로 보여 준다.
// 「확인 필요, 장부에서 11월 바지 수 세기」는 사장님이 적은 할 일이라 그 칸에 둔다. 수업에서 모르는 칸에 그렇게 적으라고 읽어 준다
const UNSURE = /^[^\p{L}\p{N}]*(?:추가 ?)?확인이? ?필요(?:함|합니다|해요)?(?![\p{L}\p{N}]).*(?:빈 ?칸|비어|글씨|글자|흐[리려림릿]|번[져짐진]|판독|식별|알아보|사진|이미지|원본|종이|활동지|안 ?보|보이지|불분명|불명확|채[우운울워]|작성|기재|기입|입력|적지|적혀|\d{1,2}번(?:까지|[은을에]))/u;
// 괄호 없이 적은 말: 「비어 있습니다」, 「작성되지 않음」, 「빈칸 — 나중에 채워 주세요」, 「미작성 (…)」. 「없음」과 「미정」은 답일 수 있어 둔다
const VOID = new RegExp(`^[^\\p{L}\\p{N}]*(?:(?:현재|지금|아직|종이에\\S?|사진에\\S?|이 ?칸[은이]?)\\s*)*(?:공백|(?:${[
  '빈 ?칸(?:입니다|이에요|이네요|임|이다|으로 ?\\S{1,6})?', '비어 ?있\\S{0,4}', '미 ?(?:작성|기재|기입|입력)(?:입니다|이에요|임|됨)?', '공란(?:입니다|임)?',
  '(?:손?글씨|필기|답변?|(?:작성된? ?|적은 ?|적힌 ?|기재된? ?)?내용|작성|기재|기입|입력)[이은가는도]? ?(?:없\\S{0,4}|안 ?(?:됨|되\\S{0,4}|적\\S{0,4}|함)|[하되]지 ?않\\S{0,4})',
  '(?:적|쓰|적혀 ?있|쓰여 ?있|채우|채워지)지 ?않\\S{0,4}', '안 ?(?:적\\S{1,4}|썼\\S{0,3}|채\\S{1,4})', '(?:판독|식별|읽기|알아보기) ?(?:불가|어려|힘들)\\S{0,4}',
  '(?:(?:추가|직접|나중에|추후)로? ?)*(?:작성|기재|기입|입력|보완|보충)[이가]? ?(?:필요\\S{0,3}|전|예정|요망|해야 ?\\S{1,4})', '채워야 ?\\S{1,4}', '채워 ?(?:주세요|넣\\S{1,4})',
].join('|')})(?:\\s*(?:[(（].*[)）]|[,.:;–—-].*))?)[^\\p{L}\\p{N}]*$`, 'u');
const nil = row => NIL.test(row) || VOID.test(row);
/** 적지 않은 칸이다: 「(빈칸)」, 「확인 필요」, 밑줄만 그은 자리 */
const blank = row => nil(row) || nil(row.replace(/^\s*확인 필요\s*/, '')) || EMPTY.test(row.replace(/[「」『』"'“”‘’]/gu, ''));
/** 「확인 필요」만 적은 줄이다. 그 말만 있는 칸은 비워 두고, 앞이나 뒤에 적은 말이 있으면 함께 둔다. 떼면 이미 확인한 답처럼 읽힌다 */
const due = row => /확인/.test(row) && EMPTY.test(row.replace(/[「」『』"'“”‘’]/gu, ''));
/** 옮긴 쪽이 자신 없다고 대괄호로 감싼 글이다: 「[3만원?]」. 「[가게 이름]」, 「[메뉴를 적어 주세요]」는 채울 자리의 이름이다 */
const framed = row => /^\[[^\]]*\]$/.test(row) && !blank(row.slice(1, -1)) && !nil(row) && !known(plainLabel(row)) && !/(?:세요|입력|작성|기재|적기)\s*\]$/.test(row);
// 앞의 것은 인쇄된 글의 이름표라 줄째 빼고(「보기: …」, 「(보기 생략)」), 뒤의 것은 그 말만 떼고 남은 글을 읽는다(「손글씨: 봄날」)
const CUE = /^(?:[(（[<「]\s*(?:(보기|예시|예문|질문|물음|묻는 ?말|예(?=\s*[:：)）\]>」]))(?!\p{L})[^)）\]>」]*|답변?|대답|작성(?: ?내용)?|적은 ?(?:글|내용|답)|손글씨|필기|내용|설명|안내)[)）\]>」]\s*[:：]?|(?:(보기|예시?|예문|질문|물음|묻는 ?말)|답변?|대답|작성(?: ?내용)?|적은 ?(?:글|내용|답)|손글씨|필기|내용|설명|안내)\s*(?:[:：]|$))\s*/u;
const ASKING = /(^|[^\p{L}\p{N}])(?:인쇄된?(?: ?(?:글|글씨|내용|문구))?|보기|예시?|예문|질문|물음|묻는 ?말|설명|안내)[)）\]>」]*$/u;
const MINE = /^[^\p{L}\n]*(?:답변?|손글씨|필기|작성 ?내용|적은 ?(?:글|내용|답)|A(?=[\s*]*[.):：]))[\s)\]」*]*[:：.)]/mu; // 답마다 붙인 이름표
/** 줄 끝의 꾸밈을 뗀다. 긴 글에서도 느려지지 않게 정규식을 쓰지 않는다 */
const trimTail = (s, marks) => { let n = s.length; while (n && marks.includes(s[n - 1])) n--; return s.slice(0, n); };
const OPENERS = ' \t(（[{「『“‘|*_:：→=>#/-';
const LETTER = /[\p{L}\p{N}]/u, HOLE = '\u0000', PRINT = '\u0001';
/** 한 줄에서 인쇄된 글(HOLE로 메운 자리)과 꾸밈을 뺀 글. 남은 것이 없으면 ''. 「보기: …」처럼 인쇄된 글의 이름표를 단 줄은 앞에 PRINT를 붙여 준다.
 *  idle: 어느 줄에도 속하지 않는다, torn: 줄 가운데서 인쇄된 글을 만나 끝났다, qa: 물음과 답에 Q와 A를 붙인 글이다, mine: 번호 옆에 적은 답이다(「7. 손님의 걱정: 질문이 많다」) */
function clean(line, idle, torn, qa, mine) {
  let row = line.split(/\u0000+/).map((bit, k, bits) => {
    if (k) bit = bit.replace(/^(?:[\s?？!.,:：;|)）\]}」』”’*_/→=>]|[-–—](?![\d₩$]))+/u, '');
    return torn || k < bits.length - 1 ? trimTail(trimTail(bit, OPENERS).replace(ASKING, '$1'), OPENERS) : bit;
  }).filter(bit => LETTER.test(bit)).join(' ').replace(/\*\*+/g, '').replace(/(^|[^\p{L}\p{N}])\*|\*(?=[^\p{L}\p{N}]|$)/gu, '$1').replace(/^(?:[\s|]|#(?=[#\s]))+/, ''); // 「#당일배송」의 #은 둔다
  row = bare(trimTail(row, ' \t|').replace(/\s+/g, ' '));
  if (qa) row = row.replace(/^[QA]\s*(?:[.:：)]+\s*|$)/i, '');
  const m = CUE.exec(row), more = m ? bare(row.slice(m[0].length)) : row, told = m && (m[1] || m[2]);
  if (!LETTER.test(more) || LOGO.test(more) || FACE.test(more) || TOP.test(more)) return '';
  // 어느 줄에도 들지 않는 자리의 번호, 날짜, 표의 머리줄
  if (idle && (SMALL.test(more) || /^[^\p{L}\p{N}]?(?:[1-9]|1[0-6])(?:번|[^\p{L}\p{N}%])?$/u.test(more) || /^[\d년월일\s./-]*[년월일/][\d년월일\s./-]*$/u.test(more))) return '';
  return told ? idle || mine ? row : PRINT + row : more;
}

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

/** 묻는 말을 조금 바꿔 적은 글이다: 「6. 주 손님: 주로 어떤 손님이 무슨 일로 찾는지」. 빈칸마다 무엇을 적는지 알려 준 말이지 답이 아니다 */
const asked = (row, ask) => { const want = plainLabel(ask), text = plainLabel(row); return Boolean(closest(text, want, Math.floor(want.length * .45), 0, text.length)); };

/** 활동지를 옮긴 글을 읽는다. 활동지로 볼 근거가 없으면 null.
 *  번호, 이름, 묻는 말, 보기를 걷어 내고 남은 글을 그 줄의 답으로 읽어 { out, extra }로 준다(extra: 어느 줄에도 넣지 않은 글) */
function readPaper(all) {
  // flat: 글자와 숫자만 이은 글, at: 그 글자가 있던 자리, heads: 줄마다 첫 글자의 차례, line: 글자가 있는 줄(heads의 몇째)
  const at = [], heads = [], line = []; let flat = '', fresh = true;
  for (let i = 0; i < all.length; i++) {
    if (all[i] === '\n') fresh = true;
    else if (LETTER.test(all[i])) { if (fresh) heads.push(at.length); fresh = false; at.push(i); line.push(heads.length - 1); flat += all[i]; }
  }
  const lineEnd = from => { const end = all.indexOf('\n', from); return end < 0 ? all.length : end; }, rowAt = p => all.slice(at[p], lineEnd(at[p]));
  const tail = to => all.slice(at[to - 1] + 1, lineEnd(at[to - 1] + 1)); // 그 글자 뒤로 같은 줄에 남은 글
  const edge = q => !LETTER.test(all[at[q - 1] + 1] ?? ' '); // 낱말이 거기서 끝난다
  let rest = flat; // 찾은 인쇄 글을 구멍으로 메워 간다. 자리는 그대로다
  const cut = hit => { if (hit) rest = rest.slice(0, hit[0]) + HOLE.repeat(hit[1] - hit[0]) + rest.slice(hit[1]); return hit; };
  const find = (want, from = 0, to = rest.length) => { const p = rest.slice(from, to).indexOf(want) + from; return p < from ? null : [p, p + want.length]; };
  let tags = [], sure = false; // tags: 번호와 이름이 맞는 줄머리 [처음, 끝, 몇째 줄], sure: 묻는 말이 함께 있다
  // 정리해 준 쪽이 제 말을 하다가 인쇄된 글을 입에 올린 줄이다: 「회색 글씨는 연두지붕 케이크 공방의 보기라서 뺐습니다」
  const passing = ([from, to], i) => {
    const n = line[from], head = flat.slice(heads[n], from);
    return !sure && (heads[n + 1] ?? at.length) - heads[n] > (to - from) * 2 && !tags.some(([p]) => line[p] === n) && !(LINES[i] && [i + 1, `Q${i + 1}`, plainLabel(LINES[i].label)].some(own => head.startsWith(own))); // 표의 한 줄은 제 번호나 이름으로 시작한다
  };
  const every = (want, i) => { const hits = []; for (let from = 0, hit; (hit = find(want, from)); from = hit[1]) if (!passing(hit, i)) hits.push(cut(hit)); return hits; };
  const blur = (want, each, from = 0, to = rest.length) => to - from > 9000 ? null : closest(rest, want, Math.floor(want.length / each), from, to);

  // 손님의 걱정에 우리가 묻는 말과 같은 물음을 적은 가게도 있다. 묻는 말이 하나뿐이면 바로 앞에 제 이름이나 번호가 있어야 활동지로 본다
  let asks = LINES.map((l, i) => every(plainLabel(l.ask), i));
  sure = asks.filter(hits => hits.length).length > 1 || asks.some((hits, i) => hits.some(([p]) => {
    const name = plainLabel(LINES[i].label), before = flat.slice(Math.max(0, p - 40), p);
    return [name, name + ASIDE, String(i + 1)].some(end => before.endsWith(end));
  }));
  if (!sure) { rest = flat; asks = LINES.map(() => []); }

  const NUMBER = /^(\d{1,2})(?: *(번)(?!\p{L})| *[.:–—-](?!\d)| *[)*|]|(?=\s)|$)/u;
  /** 그 줄의 아랫줄이 다음 번호이거나 없다 */
  const alone = (p, i) => { const below = heads[line[p] + 1]; return below === undefined || NUMBER.exec(rowAt(below))?.[1] > i + 1; };
  /** 번호 i+1 바로 뒤(from)의 글을 가려, 답이 시작되는 자리를 준다. 제목이면 그 뒤(「4. 판매 메뉴: 장미」), 답만 적었으면 번호 뒤(「5. 25,000원」).
   *  활동지에 없는 이름이나 다른 칸의 이름을 달았으면 -1(「6. 매장 규모: 열 평」). inline: 제목과 답을 한 줄에 적는 글이다 */
  const place = (from, i, inline) => {
    const { id } = LINES[i], row = tail(from).replace(/^[^\p{L}\p{N}]+/u, ''), pair = /^([^:：\t]{1,40}?)\s*(?:[:：](?!\d)|\t|\s[-–—=]\s|\*\*\s)\s*\S/u.exec(row), name = pair?.[1] ?? row, key = labelOf(name);
    const last = alone(from - 1, i), akin = KIN[i].some(word => key.includes(word)), whole = plainLabel(row);
    // 값 없이 이름만 적은 줄은 비워 둔 칸이다: 「6. 주요 고객:」, 「9. 확인된 근거 —」, 표의 「3 소개」
    if (!pair && (NAMES.get(key) === id || akin && ONLY[i].test(whole) || /(?:[:：=–—-]|\t)[\s*]*$/u.test(row) && (i === 15 ? last && TERMS.has(key) : akin))) return from + whole.length;
    if (i === 15 && TERMS.has(key)) return from; // 「16. 영업시간: 10시」의 이름은 약속이라 답에 둔다
    if (!pair && (inline || last && !/^[ \t>]*#/.test(all.slice(all.lastIndexOf('\n', at[from - 1]) + 1)))) return from;
    const money = MONEY.test(row) && (id === 'price' || id === 'goods' && NAMES.get(key) !== 'price');
    if (NAMES.get(key) === id) return from + plainLabel(name).length;
    if (money && !(pair && id === 'goods' && akin && LETTER.test(row.slice(pair[0].length - 1).replace(COUNT, '')))) return from; // 「5. 기본 가격 3만원」, 「4. 세트 상품: 3만원」
    if (akin && !known(key) && name.length < 40) return from + plainLabel(name).length;
    return pair && VIA.has(id) && (TERMS.has(key) || OTHER.has(key)) ? from : -1;
  };
  // 「5 값」, 「4. 파는 것(하는 일): 바지」, 「12. 평소 말투: 네」. 이름 뒤에 바로 다른 말이 이어지면(「1. 이름 자수」) 파는 것에 적은 목록일 수 있어 따로 둔다
  const loosely = [];
  for (const p of heads) {
    const row = rowAt(p), m = /^(?:Q\s*)?(\d{1,2})번?(?![\p{L}\d])/iu.exec(row), l = m && rest[p] !== HOLE && LINES[m[1] - 1];
    if (!l) continue;
    const name = plainLabel(l.label), from = p + plainLabel(m[0]).length, to = from + name.length, body = row.slice(m[0].length).replace(/^[^\p{L}\p{N}]+/u, '');
    const head = /^[^:：\t]{1,60}(?=[:：\t])/.exec(body)?.[0] ?? '', key = plainLabel(head);
    if (flat.startsWith(name, from) && edge(to)) {
      const more = /^[^\p{L}\p{N}(（]*(?:[(（][^)）]*[)）][^\p{L}\p{N}]*|\/[^:：\t(（]*)$/u.test(head.slice(head.indexOf(l.label.at(-1)) + 1)), end = more ? from + key.length : to; // 「파는 것(하는 일):」의 괄호까지 이름이다. 「값 (부가세 포함) 장미:」의 장미는 답이다
      (rest[end] === HOLE || /^[\s*_)\]」』]*(?:$|[:：|\t(（–—=-])/u.test(tail(end)) ? tags : loosely).push([p, end, m[1] - 1]);
    } else if (key.includes(name) && key.length < name.length + 7 && !known(key)) tags.push([p, from + key.length, m[1] - 1]);
    else if (!sure && !head && body.length < 40 && plainLabel(body).endsWith(name) && (ONLY[m[1] - 1].test(plainLabel(body)) || !alone(p, m[1] - 1))) tags.push([p, from + plainLabel(body).length, m[1] - 1]); // 「10. 손님에게 바라는 행동」
  }
  for (const tag of loosely) if (!asks[tag[2]].length && !tags.some(t => t[2] === tag[2])) tags.push(tag);
  tags.sort((a, b) => a[0] - b[0]);
  // 이름을 셋 넘게 그대로 적은 글에서 앞뒤와 차례가 맞는 빠진 번호를 찾는다. odd: 번호만 맞고 다른 이름을 단 줄. 앞줄의 답이 아니다
  const odd = [];
  if (!sure && tags.length > 2) {
    const inline = tags.filter(([, end]) => LETTER.test(tail(end))).length * 2 > tags.length;
    heads.forEach((p, h) => {
      const m = NUMBER.exec(rowAt(p)), i = m ? m[1] - 1 : -1, above = heads[h - 1];
      if (!LINES[i] || rest[p] === HOLE || tags.some(t => t[2] === i) || /^\d+\s*$/.test(rowAt(p))) return; // 숫자만 있는 줄은 값에 적은 「커트」 아래의 「8」이다
      const k = tags.findIndex(t => t[0] > p), around = [tags.at(k < 0 ? -1 : k - 1), tags[k]];
      if (k && around[0][2] > i || around[1]?.[2] < i) return;
      if (h && Number(NUMBER.exec(rowAt(above))?.[1]) === i && !tags.some(t => t[0] === above) && !odd.includes(above)) return; // 답에 적은 번호 목록이 이어진다
      const end = place(p + m[1].length + (m[2] ? 1 : 0), i, inline);
      if (end < 0) odd.push(p); else tags.splice(k < 0 ? tags.length : k, 0, [p, end, i]);
    });
  }
  const printed = PRINTED.map(want => every(want));

  if (!sure && tags.length < 3) {
    // 1번부터(뒤쪽만 옮겼으면 10번부터) 커지는 번호만 있다. 번호를 붙인 상품 목록이나 이용 안내일 수도 있어, 빠진 번호나 비운 칸이나 활동지의 다른 말이 보이거나
    // 앞쪽 아홉 줄이 다 있고 다섯째에 금액이 있을 때만 활동지로 본다
    tags = []; let titled = false, others = 0; // others: 번호 아래의 줄이 다른 칸의 이름표를 달았다. 「1. 가게 기본 정보」처럼 옮긴 쪽이 새로 묶은 번호다
    for (const p of heads) {
      if (rest[p] === HOLE) continue;
      const row = rowAt(p), m = NUMBER.exec(row), i = m ? m[1] - 1 : -1;
      if (i >= 0 && i < LINES.length && (tags.length ? i > tags.at(-1)[2] : !i || i === 9)) tags.push([p, p + m[1].length + (m[2] ? 1 : 0), i]);
      else if (!tags.length) { const name = plainLabel((PAIR.exec(row) ?? (row.length < 60 && HEAD.exec(row)))?.[1] ?? ''); titled ||= NAMES.has(name) || TERMS.has(name) || MEMO.test(row); } // 「이용 안내」 아래의 번호 목록이다
      else if ((NAMES.get(plainLabel((PAIR.exec(row) ?? LOOSE.exec(row))?.[1] ?? '')) ?? LINES[tags.at(-1)[2]].id) !== LINES[tags.at(-1)[2]].id) others++;
    }
    const said = tags.map(([, to]) => tail(to).replace(/^[\s.):：*|–—-]+/, '')), sums = said.map(row => AMOUNT.test(row));
    // 「6. 계좌번호: …」처럼 우리 번호와 맞지 않는 이름표를 단 줄이 있으면 번호만 붙인 메모장 글이다. 「4. 메뉴: 장미」의 이름표는 번호와 맞는다. vague: 이름표인지 첫 낱말인지 모른다
    let own = 0, off = 0, vague = 0;
    said.forEach((row, k) => {
      const { id } = LINES[tags[k][2]], pair = [PAIR.exec(row), LOOSE.exec(row)].find(m => m && known(plainLabel(m[1]))), key = plainLabel(pair?.[1] ?? spaced(row)?.[0] ?? row.split(/\s/)[0]);
      if (NAMES.get(key) === id) own++;
      else if (known(key) && !(!NAMES.has(key) && (id === 'terms' || VIA.has(id) || BRIEF.has(id) && MONEY.test(row)))) pair ? off++ : vague++;
    });
    if (others > 1 || off > 1 || off && own > 1 || (off + vague) * 2 > said.length) return null;
    if (titled || tags.length < 5 || sums.filter(Boolean).length * 2 > tags.length || tags.some(([, , i], k) => i < 3 && sums[k])) return null;
    if (own < 3 && tags.at(-1)[2] < tags.length && !(tags.length > 8 && sums[4]) && !said.some(row => nil(row) || /^[「"'[(（]?확인 필요/.test(row)) && !/우리 ?가게 ?한 ?장|보낼 ?답장|내 ?답장/.test(all)) return null;
    const inline = said.filter(row => PAIR.test(row) || LOOSE.test(row)).length * 2 > said.length;
    tags = tags.map(([p, to, i], k) => [p, own > 2 || NAMES.get(plainLabel(PAIR.exec(said[k])?.[1] ?? '')) === LINES[i].id ? place(to, i, inline) : to, i]); // 「4. 메뉴: 장미」의 제 이름표
    odd.push(...tags.filter(t => t[1] < 0).map(t => t[0])); tags = tags.filter(t => t[1] >= 0);
  }

  if (sure) LINES.forEach((l, i) => { if (!asks[i].length) { const hit = cut(blur(plainLabel(l.ask), 5)); if (hit) asks[i].push(hit); } });
  // 줄 밖에 인쇄된 글이 나오면 앞줄은 거기서 끝난다
  const stops = [...odd, ...heads.filter(p => TOP.test(rowAt(p)) || REPLIES.test(rowAt(p)))], replies = new Set(heads.filter(p => REPLIES.test(rowAt(p)))); // replies: 답장 칸이다. 「손님: …」은 손님이 보낸 말이다
  printed.forEach((hits, k) => { for (const hit of hits.length ? hits : [blur(PRINTED[k], 5)]) if (hit && (hits.length || !passing(hit))) { stops.push(cut(hit)[0]); if (k > 5) replies.add(hit[0]); } });
  if (!every(ASIDE).length) cut(blur(ASIDE, 5));
  const qa = /^[^\p{L}\p{N}\n]*Q\s*(?:\d{1,2}\s*)?[*\s]*[.:：)]/imu.test(all);
  const holed = () => { const raw = all.split(''); at.forEach((i, p) => { if (rest[p] === HOLE) raw[i] = HOLE; }); return raw.join(''); };

  const egs = LINES.map(l => plainLabel(l.eg)), aside = [];
  const spots = asks.flatMap((hits, i) => hits.map(hit => [...hit, i])).sort((a, b) => a[0] - b[0]);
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
  /** 묻는 말 바로 다음 줄에 보기의 일부만 있다(사진에 덜 잡혔다). 짧은 조각은 아래에 다른 줄이 있을 때만 걷어 낸다. 손님이 「동네 손님」이라고 적었을 수도 있다 */
  const scrap = (eg, from, to) => {
    for (let p = from; p < to;) {
      while (p < to && rest[p] === HOLE) p++;
      let end = p; while (end < to && rest[end] !== HOLE && line[end] === line[p]) end++;
      let n = 0; for (const c of eg) if (n < end - p && c === rest[p + n]) n++;
      if (end - p < 6 || n < end - p || n * 2 < eg.length && !/[^\u0000]/.test(rest.slice(end, to))) return;
      cut([p, end]); p = end;
    }
  };
  // 보기는 묻는 말마다 하나씩만 걷어 낸다. 보기와 같은 말을 답으로 적은 가게도 있다
  const lost = spots.filter(([from, to, i], k) => !(cut(find(egs[i], to, after(k))) ?? split(egs[i], to, after(k)) ?? cut(find(egs[i], before(k), from))));
  // 보기가 거의 다 함께 온 글에서만 조금 틀리거나 덜 잡힌 보기까지 찾는다. 보기를 빼고 옮긴 글에서 보기와 비슷한 답을 지우지 않으려는 것이다
  if (lost.length * 2 <= spots.length) for (const s of lost) { const to = after(spots.indexOf(s)); cut(blur(egs[s[2]], 6, s[1], to)) ?? scrap(egs[s[2]], s[1], tags.find(([p]) => p >= s[1] && p < to)?.[0] ?? to); }
  if (sure) egs.forEach((eg, i) => { if (!asks[i].length) every(eg); });
  else { // 보기가 줄줄이 있으면 인쇄된 것이고, 한두 줄이면 보기와 같은 말을 답으로 적은 가게다
    const shown = egs.map(eg => find(eg)).filter(Boolean);
    if (shown.length > 2 && shown.length * 2 > tags.length) shown.forEach(cut);
  }

  const starts = new Map(); // 줄이 시작되는 자리 → 몇째 줄
  for (const [from, to, i] of tags) { cut([from, to]); starts.set(from, i); }
  spots.forEach(([ask, , i], k) => {
    const from = before(k), name = plainLabel(LINES[i].label), no = String(i + 1);
    const here = t => t[2] === i && t[0] >= from && t[1] <= ask, beside = loosely.filter(here).pop();
    if (tags.some(here)) return;
    if (beside) { cut(beside); starts.set(beside[0], i); return; } // 이름 옆의 빈자리에 답을 적었다: 「4 파는 것 바지 기장」 아래에 묻는 말이 온다
    let end = ask; while (end > from && rest[end - 1] === HOLE) end--;
    const near = heads.filter(h => h >= from && h < end);
    let p = rest.slice(from, end).endsWith(name) ? end - name.length : near.filter(h => rest.startsWith(name, h) && edge(h + name.length)).pop() ?? -1;
    if (p < 0) {
      // 이름을 다르게 읽거나 바꿔 적었다: 「5 갑」, 「5. 가격」. 묻는 말 바로 위에 제 번호로 시작하는 짧은 줄이면 이름이다
      p = near.slice(-2).find(h => rest[h] !== HOLE && /^(\d{1,2})번?(?![\p{L}\d])/u.exec(rowAt(h))?.[1] === no && end - h < no.length + name.length + 7) ?? ask;
      if (p < ask) cut([p, end]);
      starts.set(p, i); return;
    }
    cut([p, p + name.length]);
    const q = p - no.length;
    if (rest.slice(from, p).endsWith(no) && (!heads.includes(p) || heads.includes(q))) p = cut([q, p])[0]; // 모두 한 줄에 붙었거나, 번호만 윗줄에 있다
    starts.set(p, i);
  });

  // 답마다 대괄호로 감싸 옮겼으면 벗긴다(「손글씨: [꽃마루]」). 한두 칸만 그러면 옮긴 쪽이 빈칸이나 못 읽은 글자를 알린 말이다
  const boxed = /\[([^[\]\n]+)\](?=[ |*]*(?:$|\t))/gmu, held = holed(), boxes = [...held.matchAll(boxed)].filter(m => !blank(m[1]) && !nil(m[0])).length;
  const text = boxes > 2 && boxes * 2 > starts.size ? held.replace(boxed, (box, row) => nil(box) || blank(row) ? box : ` ${row} `) : held;
  const lines = all.split('\n').map(row => row.trim()), airy = lines.filter((row, i) => row && lines[i + 1]).length * 8 < lines.filter(Boolean).length; // 줄마다 한 칸씩 띄어 적었다
  const marks = [...new Set([0, ...starts.keys(), ...stops])].sort((a, b) => a - b);
  const take = (k, i) => {
    const from = marks[k], start = from ? at[from] : 0, stop = at[marks[k + 1]] ?? text.length, rows = [], extra = [], away = [], cells = text.slice(start, stop).split('\n');
    const lead = all.slice(all.lastIndexOf('\n', start) + 1, start + 8).split('\n')[0], titled = !sure && /^\s*#/.test(lead), sums = !sure && (i === 3 || i === 4); // titled: 제목 아래에는 으레 한 줄을 비운다
    const last = cells.map(cell => cell.includes(HOLE)).lastIndexOf(true); let said = 0, gap = false, pause = false, prev = '', shut = i < 0;
    let far = null, wait = null; // far: 다른 칸의 이름표를 단 마지막 줄. 바로 아랫줄은 그 칸의 글이다, wait: 답의 첫머리에 적은 「확인 필요」
    cells.forEach((cell, n) => {
      const hole = cell.includes(HOLE);
      if (!hole && !LETTER.test(cell)) { if (n > last) gap = pause = true; far = null; return; }
      if (pause && (said === 1 || said && !airy) && !(BULLET.test(cell) && BULLET.test(prev)) && !(sums && AMOUNT.test(cell))) shut = true; // 답을 적은 뒤의 빈 줄은 그 줄을 닫는다. 같은 꼴의 목록과 금액은 이어진다
      pause = false;
      const rank = hole ? 0 : level(cell);
      if (!hole && (shut && rank || !sure && (rank && !(level(lead) && rank > level(lead)) || FACE.test(bare(cell))))) { shut = true; return; } // 「## 2. 손님과 강점」, 「사진 2 (뒷면)」: 옮긴 쪽이 단 제목이다
      const neat = clean(cell, shut, n === cells.length - 1 && k + 1 < marks.length, qa, !sure && hole);
      if (!neat) return;
      if (neat[0] === PRINT) { aside.push(neat.slice(1)); return; }
      const to = !sure && !hole && !replies.has(from) && (shut || said && mark(cell) !== '-' && !/^\s/.test(cell)) && elsewhere(cell, shut ? '' : LINES[i].id);
      if (to) { far = [...to, neat]; if (!nil(to[1])) away.push(far); return; }
      if (far && !hole && !replies.has(from)) { if (!far[0] || nil(far[1]) || nil(neat) || UNSURE.test(neat) || contact(neat, far[0], !far[1])) extra.push(neat); else { far[1] += `\n${neat}`; far[2] += `\n${neat}`; } return; }
      const near = hole || said === 1 ? 1 : gap && !titled ? 3 : 2, note = UNSURE.test(neat); // 답이 시작된 자리. 1: 인쇄된 글의 옆, 2: 바로 아래, 3: 빈 줄을 두고 떨어진 아래
      if (note && !shut) said ||= near; // 이 자리에 글이 있었다. 빈 번호로 세면 차례가 어긋난 글로 보여 다른 답까지 빠진다
      if (shut || note || !sure && i !== 11 && /^[(（]?\s*예시?\s*[:：)]/.test(neat)) { extra.push(neat); return; }
      said ||= near; shut ||= nil(neat); prev = cell;
      if (due(neat)) { if (rows.length) rows.push([neat, near]); else wait = [neat, near]; return; }
      if (wait && !blank(neat) && !framed(neat)) { rows.push(wait); wait = null; }
      if (framed(neat)) extra.push(neat); else if (!blank(neat)) for (const row of SHORT.has(LINES[i].id) ? [neat] : neat.split(/\s+\/\s+/)) rows.push([row, near]); // 「월~토 10시 / 예약은 전날까지」의 빗금은 종이에서 줄이 바뀐 자리다
    });
    // fresh: 이 번호의 윗줄이 비어 있다, mine: 답에 이름표를 달았다(「손글씨: 봄날」), told: 제목이나 답에 꾸밈과 이름표를 달아 사람이나 AI가 갈라 적었다
    const mine = MINE.test(all.slice(start, stop));
    return { k, i, rows, extra, away, said, mine, fresh: /(?:^|\n)[^\S\n]*\n[^\n]*$/.test(all.slice(Math.max(0, start - 200), start)), told: mine || /#|\*\*/.test(lead) };
  };
  const parts = marks.map((from, k) => take(k, starts.get(from) ?? -1));
  // 요약과 전체를 잇달아 적거나, 사진마다 따로 옮겨 이어 붙이거나, 끝에서 한 번호를 다시 말한 글이 있다. 같은 번호는 한 묶음의 것만 읽는다:
  // 답이 셋 넘는 묶음 가운데 그 번호에 답이 있는 것, 다음은 답이 더 많은 것, 다음은 번호가 더 많은 것
  const runs = [], best = new Map(); let top = LINES.length;
  for (const part of parts) if (part.i >= 0) { if (part.i < top) runs.push([]); runs.at(-1).push(part); top = part.i; }
  for (const run of runs) {
    const full = run.filter(part => part.rows.length).length;
    for (const part of run) { part.run = run; part.rank = (full > 2 && part.rows.length ? 99 : 0) + full + run.length / 99; if (!(best.get(part.i)?.rank >= part.rank)) best.set(part.i, part); }
  }
  for (const part of runs.flat()) if (best.get(part.i).run !== part.run) Object.assign(part, take(part.k, -1), { echo: true });
  // 글자 인식은 왼쪽 인쇄 글과 오른쪽 손글씨를 따로 읽어, 답이 다음 줄의 이름 앞에 오거나 한쪽 끝에 몰린다. 답이 없는 줄이나 줄 밖의 글이 있으면
  // 차례가 어긋났을 수 있어, 자리가 분명한 답만 넣는다. 틀린 줄에 넣은 답은 사장님이 알아차리기 어렵다
  const most = (list, test) => list.filter(test).length * 2 > list.length, numbered = parts.filter(part => part.i >= 0), answered = numbered.filter(part => part.said);
  const loose = most(answered, part => part.said === 3), roomy = most(numbered.slice(1), part => part.fresh), told = most(answered, part => part.told);
  parts.forEach((part, k) => {
    part.end = part.i === 8 || !(parts[k + 1]?.i > part.i); // 한쪽의 마지막 번호다. 답이 여기에만 있으면 몰아 적은 것이고, 떨어져 있는 글은 쪽 제목이나 옮긴 쪽의 끝인사다
    part.off = part.said === 3 && part.end && !loose;
    part.stray = part.said === 3 && parts[k + 1]?.i >= 0 && !parts[k + 1].fresh; // 제 번호와는 떨어졌고 다음 번호에 붙었다. 다음 번호의 답일 수 있다
  });
  const isNumbered = parts.map(part => part.i >= 0), first = isNumbered.indexOf(true), until = isNumbered.lastIndexOf(true), placed = answered.filter(part => !part.end).length;
  const doubt = parts.some((part, k) => k <= until && (part.i >= 0 ? !part.said || part.off : part.extra.length && !part.echo && (k > first || k === first - 1 && (airy || !parts[first].fresh))));
  // 첫 번호 바로 위에 답의 이름표나 「(빈칸)」이 붙어 있으면 답을 저마다 제 번호 위에 적은 글이다. 표시가 없으면 마지막 번호가 비었는지로 안다
  const lead = all.slice(0, at[marks[first]] ?? 0).split('\n').at(-2) ?? '', above = LETTER.test(lead) && (nil(bare(lead)) || clean(lead, true) && (MINE.test(lead) || mark(lead) === '-' || !roomy && !numbered.at(-1).said && lead.length < 30 && !/[.:：!?]\s*$/.test(lead)));
  // 한쪽의 마지막 번호에 제자리에 적힌 답보다 많은 줄이 있으면 몰아 적은 것이다. 묻는 말이 없는 글은 사람이나 AI가 정리한 것이라 줄이 섞여 읽히지는 않는다
  const crowded = part => part.end && part.rows.length > placed + (part.mine ? 1 : 0);
  const vague = (part, near) => near > 1 && (above || part.off || doubt && (part.stray || crowded(part) || sure && !(near === 2 ? roomy || told : loose && told)));
  const got = {}, extra = [], seen = new Set(), own = new Set(numbered.map(part => LINES[part.i].id)); // 비워 둔 번호도 제 칸이다. 뒤에 이름표만 단 줄은 옮긴 쪽의 제안일 수 있다
  for (const part of parts) {
    const { id } = LINES[part.i] ?? {}; let kin = 0;
    for (const [n, [row, near]] of part.rows.entries()) {
      kin = kin === 2 ? 1 : contact(row, id, !n);
      const bits = row.split(/,\s+/), mine = kin || vague(part, near) ? [] : bits.filter((bit, k) => contact(bit, id, !n && !k) !== 1), text = mine.length < bits.length ? mine.join(', ') : row;
      if (text !== row) extra.push(...(mine.length ? bits.filter(bit => !mine.includes(bit)) : [row]));
      if (text && !got[id]?.includes(text)) { (got[id] ??= []).push(text); seen.add(plainLabel(text)); }
    }
    extra.push(...part.extra);
    // 번호 없이 다른 칸의 이름표를 단 줄. 그 칸의 번호가 따로 있으면 남은 글로 둔다
    for (const [to, text, row] of part.away) {
      if (!LETTER.test(text) || due(text)) continue;
      if (!to || part.echo || own.has(to) || contact(text, to, true) === 1) extra.push(...row.split('\n')); else { (got[to] ??= []).push(...text.trim().split('\n')); if (to !== 'terms') own.add(to); }
    }
  }
  return { out: Object.fromEntries(Object.entries(got).map(([id, rows]) => [id, rows.join(SHORT.has(id) ? ' ' : '\n')])), extra: [...extra.filter(row => !row.split(/\s+\/\s+/).every(bit => seen.has(plainLabel(bit)))), ...aside] };
}

const ASKED = /질문|물음|묻는|보기|예시|예문|설명|안내/, NOTED = /비고|상태|참고|여부|신뢰|판독|메모|검토|특이|확인 ?(?:필요|사항)/, WROTE = /답|작성|적은|적힌|기재|기입|입력|옮긴|손글씨|필기|내용/;
/** 표로 그려 준 글(「| 1 | 이름 | 봄날 |」)은 칸마다 탭으로 떼어 놓고, 칸 안에서 바꾼 줄은 줄로 되돌린다. 머리줄이 「항목 | 질문 요지 | 작성 내용 | 비고」이면 질문의 열은 빼고 비고의 열은 notes에 담는다 */
function untable(text, notes = []) {
  if (!/[|\t]/.test(text)) return text;
  const split = line => { const row = line?.trim() ?? ''; return row.length > 2 && row[0] === '|' && row.endsWith('|') ? row.slice(1, -1).split('|').map(cell => cell.trim()) : null; };
  const rule = cells => cells?.every(cell => /^:?-*:?$/.test(cell)), lines = text.split('\n'); let cast = null; // cast: 열마다 뺄 것이면 'ask', 비고면 'note'
  const plan = cells => {
    const heads = cells.map(cell => cell.replace(/\*/g, '').trim()), answer = heads.map(head => WROTE.test(head) && !ASKED.test(head) && !NOTED.test(head)).lastIndexOf(true);
    return answer > 0 && heads.some(head => /^(?:항목|구분|번호|순서|no\.?$)/i.test(head)) ? heads.map((head, k) => k === answer ? '' : ASKED.test(head) ? 'ask' : NOTED.test(head) ? 'note' : '') : null;
  };
  return lines.flatMap((line, n) => {
    const drawn = split(line), cells = drawn ?? (line.includes('\t') ? line.split('\t') : null); // 화면에서 긁어 온 표는 칸 사이가 탭이다
    if (!cells) { if (!line.trim()) cast = null; return [line]; }
    if (drawn && rule(cells)) return [];
    if (drawn ? rule(split(lines[n + 1])) : plan(cells)) { cast = plan(cells); if (cast) return []; }
    if (cast?.length === cells.length) cells.forEach((cell, k) => {
      if (cast[k] === 'note' && LETTER.test(cell) && !nil(cell) && !/^\W*(?:(?:작성|기재|기입|확인|옮김|판독)?\s?(?:됨|함|완료|가능)|정상|있음|없음|ok|o|x|양호|높음|중간|보통|낮음|명확\S?|선명\S?|해당 ?없음)\W*$/iu.test(cell)) notes.push(`${cells.find((c, j) => !cast[j] && /\p{L}/u.test(c)) ?? ''}: ${cell}`);
    });
    return (cast?.length === cells.length ? cells.filter((_, k) => !cast[k]) : cells).join('\t').split(/<br\s*\/?>/i);
  }).join('\n');
}

/** 이름표가 붙은 글에서 열여섯 줄을 읽는다: 우리가 내보낸 글, 책을 따라 적은 가게 정보, 솔리오가 내보낸 사업계획서, 메모장에 적어 둔 글.
 *  이름표 없는 줄은 앞줄에 이어 붙이고, 빈 줄이 나오면 그 칸을 닫는다. 빈 줄 뒤에도 같은 꼴의 목록이 이어지면 그 칸의 글로 본다 */
function readRows(all) {
  const out = {}, extra = [], rows = all.split('\n'), memo = MEMO.test(all), ours = all.trimStart().startsWith(TITLE), hollow = /^\s*우리 가게 한 장 \(\d/.test(all) ? row => EMPTY.test(row) : blank; // 우리가 날짜를 넣어 내보낸 글의 「공백」은 가게 이름이다
  const pass = row => { if (LETTER.test(row) && !(row.includes('\t') && SMALL.test(row))) extra.push(row.replace(/\s+/g, ' ').trim()); };
  // under: 지금 칸이 제목이나 값 없는 이름으로 열렸다, gap: 빈 줄을 지났다, last: 지금 칸에 마지막으로 넣은 줄, open: 칸을 연 줄의 줄머리 꼴, wait: 아랫줄의 값을 기다리는 약속이나 연락처 이름
  let at = '', under = false, gap = false, last = '', open = '', crest = '', wait = null, over = false, side = '', deep = 0; // over: 메모가 끝나 AI에게 시키는 말이 이어진다, side: 이름과 값을 한 줄에 적어 연 칸의 줄머리 꼴(표는 탭)
  const add = (id, row) => { last = row; if (!ours && call(row) && !(VIA.has(id) && !out[id] && call(row) < 2)) pass(row); else out[id] = out[id] ? `${out[id]}\n${row}` : row; };
  const put = (id, v) => {
    const row = trimTail(v.replace(/^[\s*]+/, ''), ' \t*');
    if (framed(row) && (hollow(row) || !id)) pass(row);
    else if (!hollow(row)) { if (id && !out[id] && due(last) && !call(row)) out[id] = last; id ? add(id, row) : pass(v); }
    else if (/확인 필요/.test(row)) { if (out[id] && due(row)) out[id] += `\n${row}`; last = row; }
  };
  const below = i => { while (++i < rows.length) if (rows[i].trim()) return rows[i]; return ''; };
  const settle = () => { if (wait?.row) add('terms', wait.row); else if (wait && !ALONE.has(plainLabel(wait.name))) pass(wait.name); wait = null; };
  const shut = () => { settle(); at = ''; under = false; };
  const kind = row => row.includes('\t') ? '\t' : mark(row) || (/^\s*\*\*/.test(row) ? '*' : '');
  const via = name => VIA.has(at) && (out[at] ? !DIRECT.has(name) : !LEDGER.test(name)) || at === 'proof' && name.includes('매출'); // 「전화: 010」이 바라는 행동의 대답이고 「월매출: 300만원」이 근거다. 대답을 적은 뒤의 전화번호와 계좌번호는 아니다
  const begin = (id, row) => { settle(); at = id; last = ''; open = mark(row); crest = badge(row); };
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i].trim()) { gap = true; continue; }
    if (ours && out[at] && !gap && /^ {2}\S/.test(rows[i])) { add(at, rows[i].trim()); continue; }
    const row = rows[i].trim().replace(/[^\S\t]+/g, ' ').replace(/ ?\t[\t ]*/g, '\t');
    if (gap && last && !((at === 'price' || at === 'goods') && AMOUNT.test(row)) && !(BULLET.test(row) && BULLET.test(last))) shut();
    gap = false;
    if (nil(bare(row))) { shut(); continue; }
    if (!at && /^[#*[ ]*우리 가게 (?:한 장|정보)(?: ?\([^)]*\))?[\]*:： ]*$/u.test(row)) continue;

    // 이름과 값이 한 줄에 있다: 쌍점, 줄표, 표의 탭. 칸 밖과 짧게 적는 칸에서는 띄어 적은 꼴까지 본다(운영 조건 칸에서는 연락처만)
    const loose = LOOSE.exec(row), near = spaced(row);
    const split = near && (at ? BRIEF.has(at) || at === 'terms' && OTHER.has(plainLabel(near[0])) : !over) ? near : null;
    // 「금액 - 1호: 43,000원」의 이름은 「금액」이다. 아는 이름을 먼저 찾고, 없으면 쌍점 앞을 이름으로 본다
    const colon = PAIR.exec(row), pair = [colon, loose].find(p => p && known(labelOf(p[1]))) ?? (split && [row, ...split]) ?? colon;
    const key = pair && labelOf(pair[1]), named = pair && NAMES.get(key);
    if (named) {
      const next = row.includes('\t') ? pair[2].split('\t')[0].trim() : '', value = known(plainLabel(next)) || /^(?:(?:가게의?|우리|내) ?)?(?:답변?|(?:작성 ?|적은 ?)?내용|설명|비고)$/u.test(next) ? '' : pair[2]; // 「메뉴(탭)가격」, 「손님의 걱정(탭)가게의 답변」은 표의 머리줄이다
      if (named === 'name' && out.name) { if (value.trim() !== out.name) pass(row); shut(); continue; } // 가게 이름은 하나다
      // 「메뉴(탭)가격」 아래의 「장미(탭)5,000원」은, 파는 것을 이미 적은 글에서는 값이다
      begin(named === 'goods' && out.goods && !out.price && NAMES.get(plainLabel(next)) === 'price' ? 'price' : named, row);
      under = EMPTY.test(value); side = under && !/확인 필요/.test(value) ? '' : kind(row); deep = rows[i].search(/\S/); put(at, value);
      if (nil(value.trim())) shut(); // 「(빈칸)」이라고 적었다. 아랫줄은 이 칸의 글이 아니다
      continue;
    }
    // 「- 말투: 네」 아래의 「- 매장 규모: 열 평」처럼 이름과 값이 나란한 글에서, 모르는 이름의 줄은 앞 칸의 글이 아니다. 값의 목록은 잇는다
    if (at && at !== 'terms' && side && side === kind(row) && rows[i].search(/\S/) <= deep && !known(key) && (key || side === '\t' || /\*\*\s+[-–—=]\s/.test(row)) && !((at === 'price' || at === 'goods') && MONEY.test(row))) { shut(); pass(row); continue; }
    if (key === MEMO_END) { shut(); over = true; continue; }
    if (key) {
      const value = pair[2], none = EMPTY.test(value) && !due(value), same = mark(row) && (last ? mark(row) === mark(last) : under);
      // 값이나 상품 목록의 한 줄이다: 「포장: 1,000원」, 「블로그: 월 30만원」, 「- 보관: 월 3만원」. 「환불: 100%」와 「배송: 5만원 이상 무료」는 약속이다
      const item = MONEY.test(value) && !OVER.test(value) && (at === 'price' || at === 'goods' && (OTHER.has(key) || same));
      if (!item && (TERMS.has(key) || memo && (!under || SHORT.has(at) || at === 'price'))) {
        if (!under || SHORT.has(at) || none && TERMS.has(key)) { begin('terms', row); under = false; }
        const name = bare(pair[1].replace(/^[\s>*•\-#]+|\**\s*$/g, ''));
        if (!none) { const keep = last; add('terms', `${name}: ${value.replace(/^\s*\**\s*/, '').trim()}`); if (at !== 'terms') last = keep; }
        else if (at === 'terms' && TERMS.has(key)) wait = { name, to: 'terms' };
        continue;
      }
      if (!item && !via(key) && (OTHER.has(key) || SHORT.has(at))) { shut(); none ? wait = { name: pair[1].replace(/^[\s>*•\-#]+|\**\s*$/g, '') } : pass(row); continue; }
      if (wait?.to) { add('terms', `${wait.name}: ${bare(row).replace(/\s*[:：]\s*/, ' ')}`); wait = null; continue; }
      if (at || !none) put(at, row);
      continue;
    }

    // 이름만 있고 값은 아랫줄에 있다
    const head = row.length < 60 ? HEAD.exec(row) : null, title = head ? plainLabel(head[1]) : '', titled = NAMES.get(title);
    if (titled) { begin(titled, row); under = true; continue; }
    const reach = OTHER.has(title), after = TERMS.has(title) || reach ? below(i) : '', told = REPLY.test(after) || reach && DIALS.test(after);
    const listed = badge(row) && (badge(last) || badge(after) || at && !last && !crest), dressed = DRESSED.test(row) && !listed; // 줄마다 이모지를 단 목록이다: 「☕ 커피」 아래의 「🎁 포장」
    if (after && (!listed || told || ALONE.has(title) && !badge(after) && !NAMES.has(labelOf((PAIR.exec(after) ?? HEAD.exec(after))?.[1] ?? ''))) && (dressed || reach && told && !via(title) || (!at || mark(row) === open) && (ALONE.has(title) && !known(plainLabel(after)) || told))) {
      const name = head[1].trim(), keep = at === 'terms' && !dressed ? row.trim() : '';
      if (reach) { shut(); wait = { name }; } else { begin('terms', row); under = false; wait = { name, to: 'terms', row: keep }; }
      continue;
    }
    if (/^\s*#/.test(row)) { shut(); continue; }
    if (at === 'name' && out.name) { pass(row); shut(); continue; } // 가게 이름은 한 줄이다
    if (wait) {
      const { name, to } = wait, value = bare(row);
      wait = null;
      if (!EMPTY.test(value) || due(value)) to ? add(to, `${name}: ${value}`) : pass(`${name}: ${value}`);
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
  const labeled = row => /^[^\p{L}\p{N}]*\d{1,2}[\s.):번*]/u.test(row) || NAMES.has(labelOf((PAIR.exec(row) ?? LOOSE.exec(row) ?? (row.length < 60 && HEAD.exec(row)))?.[1] ?? '')), count = part => untable(part).split('\n').filter(labeled).length;
  let whole = String(text ?? '').slice(0, 40000).normalize('NFC').replace(/\r\n?/g, '\n'), aside = '';
  const boxes = whole.split(/^[ \t>]*```.*$/m), fenced = boxes.filter((part, k) => k % 2 && k < boxes.length - 1), inside = fenced.some(part => count(part) > 2) ? fenced.filter(count) : []; // 앞면과 뒷면을 글 상자 둘로 나눠 주기도 한다
  if (inside.length) { const outside = boxes.filter(part => !inside.includes(part)).join('\n'); if (count(inside.join('\n')) >= count(outside)) { whole = inside.join('\n\n'); aside = outside; } }
  const notes = [], all = untable(whole.replace(/^[ \t>]*```.*$/gm, '').replace(/`/g, '')
    .replace(/[^\S\n]{40,}/g, run => run.includes('\t') ? '\t' : '    ')
    .replace(/^([ \t>]*)\*([^*\s][^*\n]*)\*[ \t]*$/gm, '$1$2'), notes); // 글 상자의 울타리와, 줄 전체를 기울인 별표(「*참고: …*」)를 뗀다. 글머리표가 아니다
  const own = row => { const key = plainLabel(row).replace(/^\d{1,2}번?/, ''); return LINES.some(l => key.startsWith(plainLabel(l.label))) || NAMES.has(labelOf(HEAD.exec(row.replace(/\s*[(（:：].*/, ''))?.[1] ?? '')); };
  const cutAt = [...all.matchAll(AFTER)].find(m => !own(m[0])), more = cutAt && count(all.slice(0, cutAt.index)) > 2 ? cutAt.index : all.length;
  const ringed = all.match(/^[^\p{L}\p{N}\n]*[①-⑯]/gmu)?.length > 3; // 줄마다 동그라미 번호를 붙였다. 답에 적은 「① 10% 할인」은 그대로 둔다
  // 번호를 이름 뒤에 단 글은 앞으로 옮긴다: 「**운영 조건 (16번):** 10시~19시」, 「## 4. 운영 조건 (16번)」. 앞의 4는 옮긴 쪽이 새로 붙인 번호다
  const body = all.slice(0, more).replace(/^([^\p{L}\p{N}\n]*)(?:\d{1,2}[.)]\s*)?([\p{L} /·,]{1,30}?)\s*[(（]\s*(\d{1,2})번\s*[)）]/gmu, (row, lead, name, no) => {
    const l = LINES[no - 1], key = plainLabel(name);
    return l && (NAMES.get(key) === l.id || key.includes(plainLabel(l.label))) ? `${lead}${no}. ${l.label}` : row;
  });
  const { out, extra } = readPaper(ringed ? body.replace(/[①-⑯]/g, c => `${c.charCodeAt() - 0x245F} `) : body) ?? readRows(body);
  // 여러 칸이 그러면 모두 알려 준 말이고, 한두 칸이면 물음이 남은 것만 그렇다. 답을 「가게를 알게 된 손님이 바로 전화하기를 바란다」고 적은 사람도 있다
  const told = LINES.filter(({ id, ask }) => out[id]?.split('\n').some(row => asked(row, ask)));
  for (const { id, ask } of told) {
    const kept = out[id].split('\n').filter(row => !asked(row, ask) || told.length < 3 && !/무엇|무슨|어떤|어떻게|어디|언제|얼마/.test(row) || !extra.push(row));
    out[id] = kept.join('\n');
  }
  extra.push(...notes, ...`${all.slice(more)}\n${untable(aside)}`.split('\n').map(row => clean(row, true)).filter(Boolean));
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

// ── 확인이 끝난 말만 고르기 ──
// 「확인 필요」라고 적은 말. 「확인 필요 없음」, 「예약 확인 필요한 분」, 「입금 확인 필요 시」, 「확인 필요하시면」은 그 표시가 아니다. OPENS는 그 말로 시작한 줄, LONE은 그 말만 적은 것
const NEED = '(?:추가 ?)?확인이? ?필요(?!한(?! ?(?:데|상태|상황|지))| ?시(?:에|엔)?(?![가-힣])|하(?:시|신|면|지는? ?않)|할 ?(?:때|경우)| ?[는가도]? ?없)';
const OPEN = new RegExp(NEED, 'u'), OPENS = new RegExp(`^[^\\p{L}\\p{N}]*${NEED}`, 'u'), LONE = /^[^\p{L}\p{N}]*(?:추가 ?)?확인이? ?필요(?:함|합니다|해요|하다|한 ?상태)?[^\p{L}\p{N}]*$/u;
// 스스로 모른다고 하는 말. 따듯한, 아마추어, 「잘 모르는 분」은 아니다
const MAYBE = /[것거] ?같|(?:^|[^따반산빠])듯|아마(?!추|존)|모르겠|모름|[라려]나[\s.!~)]*$|[?？]/u;
// 그 옆에 적은 메모: 늘 모르는 것(「남편과 상의」, 「옆 가게는 7일」), 할 일(「장부에서 세기」), 어림(「200상자쯤」), 옛 값(「작년 8,000원」)
const NOTYET = /물어|여쭤|알아보|모르|아직|(?:[과와랑고께]|한테) ?상의|상의 ?(?:후|해|하고|한 |중|필요|예정)|의논|정해야|[다라]고 (?:함|해|하)|(?:옆|다른) ?(?:가게|집)|(?:[할인한될는은일]지|확인|볼 ?것)[\s.!~)]*$/u;
const CHORE = /[세재묻찾보적듣]기[\s.!~)]*$|(?:장부|영수증)에 ?(?:있|적)|(?:께|에게|한테) ?(?:카톡|톡|문자)[\s.!~)]*$/u, ERRAND = /(?:[세재묻찾보적듣하]기|보고|가서|한테|[을할될볼올갈쓸줄릴]게요?)\s/u, TODO = /(?:하기|체크|조회|검색|통화|(?:께|에게|한테|거래처에|본사에|[과와랑]) ?(?:전화|연락|문의|문자|카톡|톡)|얘기해 ?(?:보고|보기|봄)|[아어여해]야 ?(?:함|한다|해))[\s.!~)]*$/u;
const DOING = /[^\s\d]기[\s.!~)]*$/u; // 「세금계산서 목록 뽑기」. 파는 것의 「허리 줄이기」는 상품이다
const ROUGH = /쯤|정도|대략|대충|(?:^|\s)한 ?\d/u, OLD = /보통|원래|예전|작년|지난|예상/u;
// 한 줄을 마디로 나누는 자리. 천 단위 쉼표와 괄호 안은 나누지 않는다. \uE002는 띄어만 쓴 줄에 apart가 넣은 자리다
const PARTS = /((?:\uE002\s*|\s*[·ㆍ、;]\s*|\s*\/\s+|\/(?=[가-힣])|,(?!\d{3}(?!\d))\s*|[.!?]\s+)(?![^(（\n]*[)）]))/u;
// 값을 말하는 낱말. 「펌(가격 확인 필요)」은 펌을 하는 가게이고 「펌(시술 가능 여부 확인 필요)」은 하는지 모르는 가게다
const COSTS = '(?:값|가격|금액|비용|요금|단가|얼마|판매가|[가-힣]료(?![가-힣]))';
const UNPRICED = new RegExp(`[(（[][^()（）[\\]\\n]*${COSTS}[^()（）[\\]\\n]*${NEED}`, 'u');
// 그 자체로 온전한 말
const WHOLE = /무휴|예약제|회원제|선착순|키즈존|(?:매일|연중|상시) ?(?:영업|운영)|(?:무료|유료) \S/u;
// 이름 없이 값만 적은 마디(「8,000원부터」)와, 값이나 약속 없이 이름만 적은 마디(「토요일, 일요일은 확인 필요」의 「토요일」)
const nameless = bit => /\d/.test(bit) && !bit.replace(/[만천백]?원|[만천백](?=[\s\d]|$)|부터|까지|이상|이하|[^\p{L}]/gu, '');
const nameOnly = bit => !WHOLE.test(bit) && !/\d|[만천백]원|[:：]|[은는] \S|[.!?]\s*$/u.test(bit) && bit.trim().split(' ').length < 3 && !/(?:수령|필수|가능|불가|금지|무료|유료|휴무|휴업|쉼|마감|제외|포함|별도|없음|있음|받음|결제|환영|문의|까지|[다요함됨]| [OXox○×])[\s,/·ㆍ、;\uE002]*$/u.test(bit);
// 「확인 필요」 바로 뒤에서도 따로 선 말로 믿는 것: 이름과 값이 함께 있는 것(「허리 12,000원」, 「2호 58,000원」, 「상담 무료」), 무엇의 약속인지 적은 것(「월요일 휴무」, 「취소는 전날까지」, 「매장 수령」)
const PRICED = /^(?!(?:총|각|약|개당|최소|최대|한 ?(?:벌|개|장|분|번|건|시간)) ?\d)(?:\D*\p{L}\D*|\d+호\D*)\d|^\p{L}\D* (?:무료|[일이삼사오육칠팔구십]*[만천백]원)[\s.!~)]*$/u;
const RULE = /^\D*(?:[월화수목금토일]요일|평일|주말|공휴일|명절)\S* \S|^\S+(?:[은는] |[:：] ?)\S|^(?:매장|현장|방문|택배|배달|배송|퀵|포장|예약|주차|반려동물|애견|현금|카드|계좌|선불)\S* (?:\S+ )?(?:수령|필수|가능|불가|금지|무료|유료|결제|환영|안 ?됨|됨|없음|받음|마감|[OXox○×])$|^(?:주차|예약금|보증금|배송비?|배달비?|택배비?|퀵비?|출장비?)\D{0,6}\d|(?:니다|세요|[가-힣]요)[.!~)]*$/u;
const stands = (id, bit) => id === 'goods' ? !nameless(bit) && namesIn(bit).length > 0 : id === 'price' ? PRICED.test(bit) : id === 'terms' && (RULE.test(bit) || WHOLE.test(bit));
// 메모로 볼 마디인가. near는 「확인 필요」와 한 줄에 적은 것. 운영 조건의 「예약은 사장님께 전화」, 「수선은 보통 이틀」, 근거의 「작년 3,200벌」은 아랫줄에 적었으면 제 말이다
const isMemo = (id, bit, near) => MAYBE.test(bit) || NOTYET.test(bit) || CHORE.test(bit) || ((TODO.test(bit) || (id !== 'goods' && DOING.test(bit))) && (near || id !== 'terms' || !RULE.test(bit)))
  || ((near || id !== 'terms') && ROUGH.test(bit)) || ((near || id === 'price') && OLD.test(bit)) || (near && (/[고서며][\s.!~)]*$/u.test(bit) || !stands(id, bit)));
// 값 칸에 값도 약속도 없이 적은 말. 표시 뒤에서는 메모다
const valueless = bit => !/\d|[만천백]원|무료|협의|상담|문의|포함|별도|서비스|같음|동일|[다요][.!~]*$/u.test(bit);
// 무엇의 이름이 아닌 말: 숫자와 기간, 어디에나 쓰는 말, 앞말을 되짚는 말, 할 일, 물어볼 사람과 찾아볼 곳
const PLAIN = /^(?:\d+(?:[원시분월일년개명번벌건천만%].*)?$|(?:이|그|위|위에|밑에|뒤에|옆에|맨|앞에|개|가지|다시|수|숫자|개수|건수|인원|것|거|건|다|둘|셋|두|세|네|몇|한|번|한번|재|더|꼭|곧|후|오늘|내일|모레|가서|\S?인지|할지|될지|\S{1,2}[는은]지|가능한지|어떤지|[이그요저]거|[이그요]건|[이그]것|부분|항목|사항|[윗앞]줄|줄|칸|맞[나음]|근데|그런데|일단|우선|때문|따라|중|중에|선|안팎|내외|씩|한달|보름|열흘|하루|이틀|사흘|나흘|일주일|간판|안내[문판]|게시판|노트|공책|수첩|일지|카드기|단말기|컴퓨터|엑셀|기록|전표|명세서|견적서|단가표|시간표|일정표|계약서|양|분량|용량|무게|짐작|짐작이라|느낌|기억|구청|시청|군청|주민센터|보건소|위생과|세무서|세무사|관리실|관리사무소|건물주|주인|은행|택배사|재료상|부품상|도매상|도매집|출판사|예전|옛날|원래|아|어|음|참|아참|아니|저|뭐|좀|글쎄|혹시|사실|같음|지난달|지난주|첫번째|두번째|세번째|마지막|달력|통장|장부|영수증|포스기?|네이버|인스타|카톡|홈페이지|메뉴판|며칠|뒤|때|아들|딸|와이프|집사람|이모|며느리|사위|동생|언니)$|확인|필요|추가|별도|가능|정확|자세|실제|현재|지금|요즘|요새|최근|최신|최종|올해|이번|인상|인하|변동|변경|바뀌|바뀐|바꿨|오른|올랐|올렸|올라|올린|올려|내렸|틀린|그대로|계속|아직|값|가격|금액|비용|요금|단가|기준|시간|날짜|기간|기한|여부|규정|조건|내용|얼마|언제|나머지|모두|전부|모든|나중|직접|따로|먼저|미리|전화|통화|문의|본사|거래처|현장|매장|가게|사장님|남편|아내|엄마|어머니|아버지|직원|실장|점장|매니저)|(?:께|에게|한테)$|(?:세|보|찾|묻|적|재|하)기$/u;
const stem = w => w.replace(/(.)(?:에[도는서]|까지|부터|으로|이랑|하고|[은는이가을를도의에만과와로랑])$/u, '$1').replace(/(..)(?:[되하]는지|인지|가능한지)$/u, '$1').replace(/^(?![헐반제]값)(.+)(?:값|가격|비용|요금|금액|짜리)$/u, '$1').replace(/^(..+)(?:[수율률]|시간|기간|기준|여부|날짜)$/u, '$1');
/** 적은 말에서 무엇의 이름만 고른다. 조사는 떼고 「3호」 같은 이름은 남긴다 */
export const namesIn = text => (String(text ?? '').match(/[\p{L}\p{N}]+/gu) || []).filter(w => !PLAIN.test(w)).map(stem).filter(w => !PLAIN.test(w));
// 값이나 영업시간 자체가 아니라 거기에 딸린 일: 「10시~19시 (공휴일 확인 필요)」, 「5,000원, 배송비는 확인 필요」. 「설기 세트」, 「주말반」은 아니다
const EXTRA = /^(공휴일|명절|연휴|설|추석|주말|[월화수목금토일](?=요일|$)|배송|배달|택배|퀵|주차|출장|점심|브레이크|마지막|주문|어린이?|아동|학생|단체|할인|환불|취소|교환|영업|운영|휴무)(?:날|요일|비|료|타임|시간)?$/u;
const extras = said => { const found = namesIn(said).map(n => EXTRA.exec(n)?.[1]); return found.length && found.every(Boolean) ? found : null; };
// 그 말에 이 이름이 있는가. 띄어쓰기는 보지 않고(「교환 불가」의 「환불」은 아니다), 한 글자는 낱말이 똑같을 때만이다. 「토요일」은 「토」도 알아보고, 「평일」의 「일」은 일요일이 아니다
const spoken = (text, n) => { const day = /^([월화수목금토일])(?:요일)?$/u.exec(n)?.[1];
  return day ? new RegExp(`(?:^|[^가-힣]|[월화수목금토일])${day}(?:요일|[^가-힣]|$)`, 'u').test(text) : (text.match(/[\p{L}\p{N}]+/gu) || []).some((w, i, all) => (n.length > 1 ? w.includes(n) || all.slice(i, i + 4).join('').startsWith(n) : stem(w) === n)); };
// 「지퍼는」처럼 무엇을 말하려는지 알리는 낱말인가. 「닫는 시간」, 「받은 상」의 꾸미는 말은 아니다. 받침 뒤의 「는」은 꾸미는 말이다
const MODIFIER = /^(?:.*(?:하|되|드리|맡기|시키|만드|바꾸|고치|키우|배우|다니|나오|들어가|들어오|끝나|걸리)|쉬|여|오|가|파|사|쓰|보|주|타|자|내|치)는$|^[작많받남늦좋같짧높낮넓좁젊밝얇굵깊깎닦찍먹맡]은$/u;
const isModifier = w => MODIFIER.test(w) || (/.는$/u.test(w) && (w.charCodeAt(w.length - 2) - 0xAC00) % 28 > 0);
const isTopic = w => /.[은는]$/u.test(w) && !isModifier(w);
// 앞에 적은 것 모두, 그것 말고 나머지, 바로 앞에 적은 것을 가리키는 말과, 앞에 적은 것이 달라졌는지 묻는 말, 말을 잇는 끝
const ALL = /(?:^|\s)(?:모두|전부|다|전체|이상|위|둘 ?다|셋 ?다|모든)(?=[은는도의\s]|$)/u, REST = /나머지|[그이] ?(?:외|밖)|다른|기타|말고|빼고|제외/u;
const ABOVE = /(?:^|\s)(?:위에?|윗|앞에|맨 ?(?:위|밑|아래|끝)에?) ?(?:[것거건]|값|가격|금액|두|세|네|다|모두|전부|적은|줄|내용|숫자|시간|확인|$)/u, THIS = /(?:^|\s)(?:[이그요저]거|[이그요]건|[이그]것|[이그] ?(?:부분|내용|규정|조건))/u;
const CHANGED = /올랐|올렸|올라|오른|올린|내렸|내린|바뀌|바뀐|바꿨|바꾼|맞[나는음을]|틀[린렸]|그대로|같은지|변경(?:됐|됨|되|했|여부)|변[동했한할]|인[상하]|아직|계속|여전|(?:요즘|요새|지금)도|듯|[이였]었?나/u;
const CLAUSE = /(?:는지|인지|[을할될갈올볼쓸열릴낼줄]지|[아어해라려워]서|때문에?|따라|마다|[으느뀌]니|[으려하]면|[는은던]데|지만|다가|려고|[어아해]야|거나|든지|에서|보다|대신|아니면|또는|혹은|[았었했였갔왔됐났셨겠썼샀졌렸쳤]나|[던인는건]가|던지|[을할될]까)[.!~]*$/u;
const KIND = /시간|기간|날짜|값|가격|금액|수[는가]?$/u; // 어느 이름의 것인지 밝히지 않고 갈래만 적은 말: 「닫는 시간은」
const TALLY = /\d[\d,.]* ?(?:[만천백]?원|개|명|분|시간|시|일|인분|장|벌|송이|상자|박스|판|줄|세트|회|번|%|kg|g)|\d{1,3}(?:,\d{3})+|\d{4,}/gu;
const VALUED = /\d[\d,.]*\s*(?:[만천백원시분일개명번벌건%~]|$)|\d,\d{3}|\d{4}|[만천백]원/u;
// 셈한 말을 견주기 좋게 고른다: 「3만원」, 「30,000원」, 「30000」은 같은 값이다
const tallied = text => (text.match(TALLY) || []).map(n => { const [, d, unit] = /^([\d,.]+) ?(.*)$/u.exec(n), won = /^([만천백]?)원?$/u.exec(unit); return won ? `${Math.round(d.replace(/,/g, '') * ({ 만: 10000, 천: 1000, 백: 100 }[won[1]] ?? 1))}` : d.replace(/,/g, '') + unit; });
// 앞에 적은 것을 번호로(「2번 3번」, 「②」), 개수로(「셋 다」, 「뒤에 두 개」) 가리키는 말
const ORDER = /^\s*(?:[(（]?(\d{1,2}) ?[.)）번]|([①-⑳]))/u, MANY = /(?:^|\s)(둘|셋|넷|다섯|두|세|네)(?: ?(?:개|가지|줄|건|곳|군데|종류|품목|메뉴)|(?= ?다(?:[\s은는]|$)))/u;
const numbered = text => [...text.replace(/[①-⑳]/gu, c => ` ${c.charCodeAt(0) - 0x245F}번 `).matchAll(/(?:^|[^\d.,])(\d{1,2}) ?번(?!째)/gu)].map(m => Number(m[1]));
const orderOf = text => { const m = ORDER.exec(text); return !m ? 0 : m[1] ? Number(m[1]) : m[2].charCodeAt(0) - 0x245F; };
// 「허리는 맞고 지퍼는」의 앞말은 아는 것이다
const SURE = /^.*(?:맞|되|있|같|확실하?|알겠|그대로[이인]?)(?:고요?|는데|은데|한데|지만|음)[,\s]+/u;
const COMMON = /^(?:코스|세트|상품|제품|품목|메뉴|시술|서비스|작업|종류|옵션|관련|쪽)$/u;
/** 「확인 필요」 앞에 적은 말이 무엇을 모른다는 것인가. found는 그 이름들(「김치하고 국은」은 둘), told는 「염색은 약값 올라서」처럼 무엇인지 밝혀 적은 것, need는 이름이 몇이나 같아야 그것으로 볼지다(「올랐는지」는 하나, 「몇 시까지 받는지」는 첫 이름이나 절반, 이름만 적었으면 모두). 까닭이나 물음이 붙은 말(hint)은 꼭 맞는 것이 없으면 이름 하나만 같아도 그것이다 */
function refer(text) {
  const rest = text.replace(SURE, ''), said = rest !== text && rest.split(/\s+/).some(w => isTopic(w) && namesIn(w).length) ? rest : text;
  const words = said.split(/\s+/).filter(Boolean), at = words.findIndex((w, i) => isTopic(w) && namesIn(words.slice(0, i + 1).join(' ')).length > 0), told = at >= 0, topics = [[]];
  for (const w of told ? words.slice(0, at + 1) : words) { topics[topics.length - 1].push(...namesIn(isModifier(w) ? /^(..+)(?:하|되|드리)는$/u.exec(w)?.[1] : w)); if (/(?:하고|이랑|..[과와랑])$/u.test(w)) topics.push([]); }
  if (told) for (const w of words.slice(at + 1)) if (isTopic(w)) topics.push(namesIn(w)); // 「토요일은 사람이 없고 일요일은」
  if (!topics.flat().length && !KIND.test(said)) topics[0].push(...namesIn(words.filter(isModifier).join(' ')));
  const asked = !told && !CHANGED.test(said) && words.some(w => CLAUSE.test(w)), need = n => (told ? n : CHANGED.test(said) ? 1 : asked ? Math.min(2, Math.ceil(n / 2)) : n);
  const hint = CHANGED.test(said) || /짐작|느낌|기억|가물/u.test(said) || words.some(w => CLAUSE.test(w)), exact = names => (names.every(n => COMMON.test(n)) ? names : names.filter(n => !COMMON.test(n)));
  return { said, found: topics.filter(names => names.length).map(exact).map(names => ({ names, need: need(names.length), head: asked, hint })), told, tally: tallied(said) };
}
// 값과 영업시간을 가른다. 「기장 5,000원, 허리 12,000원, 확인 필요」는 어느 값인지 모르니 같은 갈래를 모두 뺀다
const kindOf = bit => (/\d ?시|\d:\d\d/.test(bit) ? '시간' : /\d.*원|\d ?[만천]|[만천백]원/u.test(bit) ? '값' : '');
// 쉼표 없이 띄어만 쓴 줄에 나눌 자리(\uE002)를 넣는다. 온전한 말이 끝나고 새 이름이 시작되는 것이 분명한 자리만이다: 문장이 끝난 뒤, 「기장 5,000원 허리 12,000원」의 사이, 「허리 12,000원 지퍼 확인 필요 단추 3,000원」의 지퍼 앞과 단추 앞. 「지퍼 8,000원 맞는지 확인 필요」는 나누지 않는다
const DONE = /(?:[\d만천백]원(?:부터|까지|씩)?|\d ?(?:시|분|대|명|개|벌|곳|건|점|상자|%)|[있없받]음|됨|쉼|(?:^|[\s안못])함|가능|불가|필수|휴무|무휴|니다|요)$/u;
const fresh = (said, before) => { const names = namesIn(said), words = said.trim().split(/\s+/);
  return names.length > 0 && (names.length === words.length || isTopic(words[words.length - 1])) && !names.every(n => spoken(before, n)) && !DONE.test(said.trim()) && !/(?:가능|불가|필수)$/u.test(before.trim()) && !words.some(w => CLAUSE.test(w)) && ![NOTYET, OLD, MAYBE, ALL, CHANGED, ROUGH].some(r => r.test(said)); };
function apart(id, row) {
  const pairs = row.replace(/(\S)(\s*)(?=[①-⑳]\s*(?![은는이가도번]|하고|이랑)[\p{L}\d])/gu, '$1\uE002$2').replace(/(니다|세요|[해돼어아예에네려와워]요|[있없받]음|됨|쉼|휴무|무휴)(\s+)(?!확인|추가|\uE000)/gu, '$1\uE002$2')
    .replace(id === 'price' ? /([\d만천백]원(?:부터|까지|씩)?)(\s+)(?=([가-힣][^\d,/·;\uE002]*?) ?[\d만천백][\d,.]*[만천백]?원)/gu : /$^/u, (all, won, gap, name) => (fresh(name, '') ? `${won}\uE002${gap}` : all));
  return pairs.split(PARTS).map((bit, i) => (i % 2 ? bit : cut(id, bit))).join('');
}
function cut(id, bit) {
  const mark = OPEN.exec(bit); if (!mark) return bit;
  const said = bit.slice(0, mark.index), end = mark.index + mark[0].length, rest = /^\s+(?=\p{L})/u.exec(bit.slice(end)), next = rest && bit.slice(end + rest[0].length);
  const words = said.trimEnd().split(/(\s+)/); let at = 0;
  for (let k = words.length - 1; k > 0 && k > words.length - 7 && !at; k -= 2) {
    const known = words.slice(0, k - 1).join(''), name = words.slice(k).join('').trim(), aside = extras(name);
    if (DONE.test(known)) { if (REST.test(name) || fresh(name, known) || (aside && !aside.some(n => spoken(known, n)))) at = known.length; break; }
  }
  const tail = next && (id === 'price' || id === 'terms') && !isMemo(id, next.split(OPEN)[0].trim(), true) && !ERRAND.test(next) && !(id === 'price' && valueless(next.split(OPEN)[0])) ? `\uE002${rest[0]}${cut(id, next)}` : bit.slice(end);
  return (at ? `${bit.slice(0, at)}\uE002${bit.slice(at, end)}` : bit.slice(0, end)) + tail;
}
function settled(id, text, unpriced, note) {
  const rows = [], unsure = [], marked = OPEN.test(text), costs = id === 'price' || id === 'terms'; let open = false, vague = unpriced;
  const lose = said => note(id, namesIn(said));
  const left = () => rows.flat().filter(bit => !bit.gone);
  const drop = (bits, bad) => { for (const bit of bits) if (!bit.gone && bad(bit.said)) { bit.gone = true; lose(bit.said); } };
  const pop = () => { const bit = left().pop(); if (bit) drop([bit], () => true); return bit?.said ?? ''; };
  const same = said => { const kind = kindOf(said); if (kind) drop(rows.flat(), one => kindOf(one) === kind); };
  // 한 글자 이름은 똑같은 낱말이 없을 때만 그 글자로 시작한 낱말로 본다(「컷은」과 「컷트 18,000원」)
  const says = (said, n) => spoken(said, n) || (n.length === 1 && new RegExp(`(?:^|[^\\p{L}\\p{N}])${n}`, 'u').test(said) && !rows.flat().some(bit => !OPEN.test(bit.said) && spoken(bit.said, n)));
  const about = (said, { names, need, head }) => names.filter(n => says(said, n)).length >= need || (head && says(said, names[0]));
  // 번호나 자리나 개수로 앞에 적은 것을 가리켰으면 그것들을 뺀다. 어느 것인지 헷갈리면 앞에 적은 것을 모두 뺀다
  const pointed = (said, found) => {
    const items = []; for (const row of rows) row.forEach((bit, i) => { if (!i || ORDER.test(bit.said)) items.push([]); items[items.length - 1].push(bit); });
    const names = found.flatMap(one => one.names), nth = numbered(said), texts = items.map(bits => bits.map(bit => bit.said).join('')), plain = texts.map(t => Number(/^\s*(\d{1,2})\s+\D/u.exec(t)?.[1])), labels = plain[0] === 1 && plain[1] === 2 ? plain : texts.map(orderOf), many = MANY.exec(said)?.[1];
    if (nth.some(n => labels.includes(n))) { drop(items.filter((_, i) => nth.includes(labels[i])).flat(), () => true); return true; }
    if (ABOVE.test(said) || /번째|첫 ?줄/u.test(said) || (ALL.test(said) && (/^(?:모두|전부|다)\s/u.test(said) || (VALUED.test(said) && names.length) || !namesIn(said.replace(ALL, ' ')).length)) || (nth.length && !names.length && !labels.some(Boolean) && !left().some(bit => tallied(bit.said).some(n => tallied(said).includes(n))))) { drop(rows.flat(), () => true); return true; }
    if (!many) return false;
    const count = { 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5 }[many], hit = left().filter(bit => names.some(n => says(bit.said, n)));
    drop(hit.length >= count ? hit : /뒤|밑|아래|끝/u.test(said) ? left().slice(-count) : left(), () => true); return true;
  };
  // 「확인 필요」 앞에 적은 말이 앞의 어느 마디를 가리키는지 찾아 뺀다. 이름을 밝혔으면 다른 자리에 적은 그 이름의 말도 모르는 것이고, 밝히지 않았으면 앞에 적은 말을 되짚는 것이다
  const point = text => {
    const { said, found, told, tally } = refer(text), own = VALUED.test(said) && found.length > 0, known = unsure.some(one => found.some(({ names }) => names.some(n => one.names.includes(n))));
    if (REST.test(said) || pointed(said, found)) return;
    unsure.push(...found);
    const again = one => { const flat = one.replace(/[\s,]/g, ''), all = tallied(one); return tally.some(n => flat.includes(n) || all.includes(n)); }, number = one => costs && VALUED.test(one), some = test => left().some(bit => test(bit.said));
    if (tally.length && /^\d/.test(said) && (THIS.test(said) || CHANGED.test(said)) && some(again)) return drop(rows.flat(), again);
    if (own || (found.length && (told || known || !CHANGED.test(said) || left().some(bit => found.some(one => about(bit.said, one)))))) return;
    if (tally.length && some(again)) return drop(rows.flat(), again);
    if (tally.length && !said.replace(TALLY, '').replace(/부터|까지|이상|이하|짜리|[은는이가도만]|[^\p{L}]/gu, '')) return;
    const all = some(number) && (id === 'price' || !THIS.test(said));
    if (!all || !KIND.test(said)) pop();
    if (all) drop(rows.flat(), number);
  };
  // 괄호에 적은 표시는 앞말이 모르는 것이라는 뜻이다(\uE000으로 적어 둔다). 파는 것의 「지퍼 갈기(값 확인 필요)」와 앞에서 말하지 않은 딸린 일은 괄호만 떼고(\uE001), 따로 한 줄에 적은 괄호는 그 줄의 말로 읽는다
  const lines = text.replace(/(\d{1,2})\s*[,·/]\s*(?=\d{1,2} ?번(?!째)[^\n]*확인)/gu, '$1번 ').replace(/(\s*)[(（[]([^()（）[\]\n]*)[)）\]]/gu, (said, gap, inner, at, all) => {
    if (!OPEN.test(inner)) return said;
    const aside = extras(inner.split(OPEN)[0]);
    if (id === 'goods' && UNPRICED.test(said)) { note('price', namesIn(all.slice(0, at).split('\n').pop().split(PARTS).pop())); return '\uE001'; }
    if (aside && !aside.some(n => (id === 'goods' && n === '주문') || spoken(all.slice(0, at), n))) { lose(inner.split(OPEN)[0]); return '\uE001'; }
    return !at ? ' 확인 필요' : gap.includes('\n') && !LONE.test(inner) ? `\n${inner}` : ' \uE000';
  }).split('\n').map(line => apart(id, line));
  for (const line of lines) {
    if (OPENS.test(line)) {
      const told = line.split(PARTS).filter((_, i) => i % 2 === 0).map(bit => bit.replace(OPEN, ' ')), found = told.map(bit => refer(bit).found);
      told.filter(bit => !isMemo(id, bit, false)).forEach(lose); unsure.push(...found.flat());
      const aimed = told.filter((bit, i) => bit.trim() && pointed(bit.trim(), found[i])).length > 0;
      if (!aimed && !REST.test(line) && !told.some((bit, i) => found[i].length && !NOTYET.test(bit))) {
        const last = (rows.pop() ?? []).filter(bit => !bit.gone).map(bit => bit.said).join(''); lose(last);
        if (LONE.test(line) && /[:：]\s*$/.test(last)) { open = true; continue; } // 「주차:」 아랫줄에 적은 것은 그 이름만 뺀다
        same(last);
      }
      vague = true; break;
    }
    const bits = line.split(PARTS), row = []; let near = false, listing = false; rows.push(row);
    for (let i = 0; i < bits.length; i += 2) {
      const said = bits[i].replace(/\uE001/g, ''), bit = said.trim(), mark = OPEN.test(bit), unknown = mark || bit.includes('\uE000');
      if (unknown) {
        open = true; near ||= mark; vague ||= !extras(bit.split(OPEN)[0]);
        const told = bit.split(OPEN)[0].split('\uE000')[0].trim();
        note(id, namesIn(told).length ? refer(told).found.flatMap(one => one.names) : told.match(TALLY) ?? []);
        const after = told ? [] : refer(bit.split(OPEN)[1] ?? '').found; unsure.push(...after); lose(told ? '' : bit.split(OPEN)[1]);
        listing = after.length > 0 && /필요[^\p{L}\p{N}]*[:：]/u.test(bit);
        if (told) point(told); else if (!listing) { const last = pop(); same(last); if (MAYBE.test(last) || (!VALUED.test(last) && refer(last).told)) point(last.trim()); }
      }
      else if (listing && nameOnly(bit)) { unsure.push(...refer(bit).found); lose(bit); }
      row.push({ said: said + (bits[i + 1] || ''), gone: unknown || (open && (isMemo(id, bit, near) || (id === 'price' && valueless(bit)))) });
      if (said !== bits[i]) open = near = true;
    }
  }
  // 표시가 있는 칸에서는 「아마」, 「40명쯤」도 모르는 것이다
  const named = unsure.map(one => (one.hint && !left().some(bit => about(bit.said, one)) ? { ...one, need: 1 } : one));
  drop(rows.flat(), said => (marked && (MAYBE.test(said) || (id !== 'terms' && ROUGH.test(said)))) || (id === 'price' && vague && nameless(said)) || named.some(one => about(said, one)));
  // 뒤에 이어 적은 말이 빠져 이름만 남은 마디(「토요일, 일요일은 확인 필요」의 「토요일」)도 뺀다. 말을 모두 뺀 줄에 남은 번호와 글머리도 지운다
  if (costs) for (const row of rows) for (let i = row.length - 2; i >= 0; i--) if (row[i + 1].gone) drop([row[i]], nameOnly);
  return rows.map(row => row.filter(bit => !bit.gone).map(bit => bit.said).join('').replace(/\uE002/g, '').replace(/[\s,/·ㆍ、;]+$/u, '').replace(/^\s*(?:[-*•]|\d{1,2}[.)])$/u, '')).join('\n');
}
/** 확인이 끝난 말만 남긴 한 장. 적힌 글을 사실로 옮겨 쓰는 코드(광고의 특징과 값, 손님께 드리는 답)가 이것을 읽는다. 저장하거나 사람에게 보일 때는 적은 그대로 둔다.
 * 「확인 필요」가 든 마디와 그 앞에 나란히 적은 이름, 그 뒤에 적은 메모를 빼고, 그 말로 시작한 줄은 그 칸의 아랫줄까지 뺀다. 그 말만 따로 적었으면 바로 앞의 말이 모르는 것이다.
 * 품목의 값을 모르면 이름 없는 값도 뺀다. 무엇의 값인지 모른다. 헷갈리면 뺀다: 모르는 것을 사실로 쓰느니 빈칸이 낫다 */
export const sureSheet = sheet => sift(sheet).sure;
/** 아직 모른다고 적은 것의 이름을 줄마다 모은다. 손님이 그것을 물으셨는지 볼 때 쓴다. 할 일로 적은 말의 낱말은 넣지 않는다 */
export const openNames = sheet => sift(sheet).names;
function sift(sheet) {
  const s = cleanSheet(sheet), names = {}, unpriced = UNPRICED.test(s.goods ?? '');
  const note = (id, found) => { if (found.length) names[id] = [...names[id] ?? [], ...found]; };
  for (const id of Object.keys(s)) if (OPEN.test(s[id]) || (id === 'price' && unpriced)) s[id] = settled(id, s[id], id === 'price' && unpriced, note);
  return { sure: cleanSheet(s), names };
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
