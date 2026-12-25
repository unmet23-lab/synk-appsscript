'use strict';
/**
 * SNS 댓글 자동 소통 — 개인정보 가림 · DM 소유 판별 · 사전 분류 · 출력 검증(2026-12-07, 설계 v3).
 * 외부 호출 없음(순수 함수). 사전 분류 순서는 고정이다: 자기 댓글 → 이미 답함 · 이미 분류됨 → 강제 에스컬레이션(대댓글은 긴급만) → 명백한 스팸 · 광고(delete_spam)
 *   → 대댓글 → SYNK-talk DM 소유 → 빈 댓글 · 약한 스팸 → 72시간 창.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 계정낱말 = require('../../lib/댓글DM계정낱말.js');
const { 계정대응 } = require('../../lib/메타페이지대응.js');

// ───────── 정규화 ─────────

// 폭 없는 공백 · 결합 문자(ZWSP · ZWNJ · ZWJ · WORD JOINER · BOM) — 낱말 사이에 끼워 키워드 검사를 피하는 입력을 막는다
const ZERO_WIDTH_RE = /[\u200B-\u200D\u2060\uFEFF]/g;
/** NFKC · 소문자 · 공백 · 문장부호 · 기호 제거 — 키워드와 상투어 비교용 */
function normalize(s) {
  // 폭 없는 결합 문자(싱할라 ZWJ 등)와 우즈베크 라틴 「ʻ · ʼ」(문자 취급 수식 기호)도 지워 표기 차이를 없앤다
  return String(s ?? '').normalize('NFKC').toLowerCase().replace(ZERO_WIDTH_RE, '').replace(/[\u02BB\u02BC]/g, '').replace(/[\s\p{P}\p{S}]+/gu, '');
}
const 글자수 = (s) => [...String(s ?? '')].length;

// ───────── 개인정보 가림 ─────────

const PII_MASK = '[개인정보 가림]';
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const RRN_RE = /\b\d{6}[-\s]?[1-4]\d{6}\b/g;
const PASSPORT_RE = /\b[A-Z]{1,2}\d{7,8}\b/g;
// 가로 공백만 잇는다(줄바꿈으로 갈린 날짜 · 전화번호를 한 덩어리로 보지 않는다, GB1)
const PHONE_CANDIDATE_RE = /\+?\d[\d 	().-]{7,}\d/g;
// 날짜(2026-12-07 · 2026.12.07)는 전화번호 후보로 보기 전에 자리표로 감싸 둔다(GB1).
// 연도 19xx · 20xx, 월 01~12, 일 01~31에 앞뒤 숫자 · 하이픈 경계까지 걸어 「010-0000-0000」 속 「0000-00-00」을 날짜로 보호하지 않는다(GA1)
const DATE_RE = /(?<![\d-])(?:19|20)\d{2}[-.](?:0?[1-9]|1[0-2])[-.](?:0?[1-9]|[12]\d|3[01])(?![\d-])/g;
const 자리표 = (i) => `\uE000${String.fromCharCode(0xE100 + i)}\uE000`;
const 자리표_RE = /\uE000([\uE100-\uEFFF])\uE000/g;
// 현지 숫자 → ASCII 0-9(버마 · 데바나가리 · 태국 · 크메르 · 싱할라). 각 숫자 블록의 0 자리 코드
const 현지숫자_0 = [0x1040, 0x0966, 0x0E50, 0x17E0, 0x0DE6];
const 현지숫자_RE = /[၀-၉०-९๐-๙០-៩෦-෯]/g;
function 현지숫자정규(text) {
  return String(text ?? '').replace(현지숫자_RE, (ch) => {
    const c = ch.charCodeAt(0);
    const z = 현지숫자_0.find((b) => c >= b && c <= b + 9);
    return String(c - z);
  });
}
/** 전각 숫자 · 기호(０９０－００００ · （） · ＋ · ．) · 현지 숫자(၀၉ · ०९ · ๐๙ · ០៩ · ෦෯) · 여러 꼴의 하이픈 · 유니코드 가로 공백을 반각으로 — 전화번호 매칭 전 정규화 */
function 전각정규(text) {
  return 현지숫자정규(text)
    .replace(/[０-９－（）＋．]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[\u2010-\u2015\u2212\uFE63]/g, '-')
    // 유니코드 가로 공백(NBSP · 좁은 NBSP · 전각 공백 …)을 ASCII 공백으로 — 「๐๘๑\u00A0๒๓๔\u00A0๕๖๗๘」도 전화번호 후보로 잡는다(GB1)
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ');
}
const 자리수 = (m) => m.replace(/\D/g, '').length;
const 범위면가림 = (m) => { const n = 자리수(m); return n >= 9 && n <= 15 ? PII_MASK : m; };
// 공백 없는 번호 덩어리(010-0000-0000) · 공백으로 나눈 번호(010 1234 5678, +82 10 1234 5678)
const PHONE_CHUNK_RE = /\+?\d[\d().-]{7,}\d/g;
// 국가 번호는 게으르게(??) 붙여 「010 1234 5678 010 9876 5432」에서 앞 번호가 뒤 번호의 앞자리를 먹지 않게 한다
const PHONE_SPACED_RE = /(?<!\d)(?:\+?\d{1,3}[ .()-]+)??\d{2,4}[ .()-]+\d{3,4}[ .()-]+\d{3,4}(?!\d)/g;
/**
 * 전화번호 후보 가림. 9~15자리면 통째로 가린다. 15자리를 넘고 가로 공백이 끼어 있으면 공백으로 이어진 번호 여럿이
 * 한 덩어리로 잡힌 것이다(「010-0000-0000 010-0000-0000」, GA10) — 번호 덩어리 단위로 다시 가린다.
 * 공백 없는 20자리 숫자 ID(12345678901234567890)는 가리지 않는다.
 */
const 전화가림 = (m) => {
  const n = 자리수(m);
  if (n >= 9 && n <= 15) return PII_MASK;
  if (n > 15 && /[ \t]/.test(m)) return m.replace(PHONE_CHUNK_RE, 범위면가림).replace(PHONE_SPACED_RE, 범위면가림);
  return m;
};

// 몽골 8자리 번호(99112233 · 9911-2233 · 99 11 22 33, GA14). 유효한 YYYYMMDD 날짜와 「2020-2024」 같은 연도 구간은 남긴다
const MN_PHONE_RE = /(?<![\d.,/-])(?:\d{8}|\d{4}[ .-]\d{4}|\d{2}[ .-]\d{2}[ .-]\d{2}[ .-]\d{2})(?!\d|[.,/-]\d)/g;
const 연도 = (x) => /^(?:19|20)\d{2}$/.test(x);
const 몽골번호가림 = (m) => {
  const d = m.replace(/\D/g, '');
  const [y, mo, da] = [d.slice(0, 4), +d.slice(4, 6), +d.slice(6)];
  const 날짜 = new Date(Date.UTC(+y, mo - 1, da));
  if (연도(y) && 날짜.getUTCMonth() === mo - 1 && 날짜.getUTCDate() === da) return m;
  if (/^\d{4}\D\d{4}$/.test(m) && 연도(y) && 연도(d.slice(4))) return m;
  return PII_MASK;
};

/** 전화번호(몽골 8자리 포함) · 이메일 · 주민번호 · 여권번호를 가린다(LLM 호출 전 · 텔레그램 전 모두). */
function maskPii(text) {
  let s = 전각정규(text);
  s = s.replace(EMAIL_RE, PII_MASK).replace(RRN_RE, PII_MASK).replace(PASSPORT_RE, PII_MASK);
  // 날짜는 자리표로 감싸 두고 전화번호만 가린 뒤 되돌린다(「연락 010-0000-0000 2026-12-07」, GB1)
  const 날짜들 = [];
  s = s.replace(DATE_RE, (m) => (날짜들.length < 0xE00 ? (날짜들.push(m), 자리표(날짜들.length - 1)) : m));
  s = s.replace(PHONE_CANDIDATE_RE, 전화가림).replace(MN_PHONE_RE, 몽골번호가림);
  return s.replace(자리표_RE, (m, c) => 날짜들[c.charCodeAt(0) - 0xE100] ?? m);
}
// 전각 숫자만 반각으로 바뀐 것은 개인정보가 아니다 — 같은 정규화를 거친 원문과 비교한다
const hasPii = (text) => maskPii(text) !== 전각정규(text);

// ───────── 강제 에스컬레이션 ─────────

// [category, urgent, 정규식] — 원문 다국어(한국어 · 영어 · 키릴 몽골어 · 라틴 몽골어 · 일본어 · 베트남어 · 스페인어 · 포르투갈어)
const BASE_HARD_RULES = [
  ['self_harm', true, /자살|죽고\s*싶|자해|살기\s*싫|suicid|kill\s*myself|self[-\s]?harm|want\s*to\s*die|don['’]?t\s+want\s+to\s+live|end\s+my\s+life|амиа\s*хорло|үхмээр|amia\s*horlo|uhmeer|死にたい|自殺|tự\s*tử|muốn\s*chết|quiero\s*morir|quero\s*morrer|suic[ií]dio/i],
  ['minor_safety', true, /미성년|아동\s*학대|그루밍|underage|child\s*abuse|grooming|насанд\s*хүрээгүй|хүүхдийн\s*хүчирхийлэл/i],
  ['legal_copyright', true, /저작권|무단\s*(사용|도용|복제)|도용|표절|신고(할|하겠|합니다|했)|고소(할|하겠|합니다|했|장|진행|당)|소송|법적\s*(조치|대응)|변호사|사기(꾼|당했|당함|치|쳤|치지|네|야|잖아|예요|에요|인가|입니다|임)|copyright|plagiari|stole\s*my|lawsuit|\bsue\b|lawyer|legal\s*action|\breport(ed|ing)?\s*(you|this)|\bscam|\bfraud|зохиогчийн\s*эрх|луйвар|хулгайл|luivar|hulgai|著作権|無断転載|詐欺|訴え|bản\s*quyền|lừa\s*đảo|(?<!sự\s)(?<!điều\s)\b(?:khởi\s*kiện|kiện\s*(?:tụng|ra\s*tòa|cáo))\b|derechos\s*de\s*autor|estafa|demanda\s*(?:legal|judicial)|(?:voy\s*a\s*)?demandar|denunciar|direitos\s*autorais|golpe|processar\s*(?:você|vocês|na\s*justiça|judicial)/i],
  ['dispute_anger', true, /실망|최악|(?<!영)화나|짜증|불만|항의|어이없|사과(하세요|해라|하라)|환장|\bworst\b|terrible|disappointed|unacceptable|ridiculous|angry|complain|хамгийн\s*муу|уурлаж|гомдол|gomdol|最悪|ひどい|がっかり|tệ\s*nhất|thất\s*vọng|pésimo|decepcionad|horrível|péssimo/i],
  ['abuse_hate', false, /씨발|시발|ㅅㅂ|ㅆㅂ|병신|ㅂㅅ|좆|개새|미친놈|미친년|꺼져|짱깨|쪽바리|똥남아|\bfuck|\bshit\b|\bbitch|asshole|\bcunt|nigg|fagg|\bretard|pisda|pizda|novsh|nowsh|gichii|пизд|новш|гичий|хуй|殺す|くそ|đụ|địt|\bmierda|pendejo|\bputa\b|caralho|porra/i],
  ['refund_billing', false, /환불|결제|카드\s*취소|청구|입금|refund|chargeback|payment|\bbilling|charged\s*me|мөнгө\s*буцаа|буцаалт|төлбөр|mungu\s*butsaa|tulbur|返金|支払|請求|hoàn\s*tiền|thanh\s*toán|reembolso|\bpago\b|cobro|pagamento|cobrança/i],
  ['business_inquiry', false, /가격|비용|요금|견적|얼마(예요|에요|인가요|죠|일까요|나요|야|임)|계약|외주|협찬|제휴|광고\s*문의|출강|강의\s*(문의|요청|가능)|강연\s*(문의|요청)|의뢰|\bprice|pricing|\bquote\b|how\s*much\s*(is|does|do|for|would|to)|\bcost\b|contract|sponsor|collab|\bhire\b|business\s*inquir|үнэ\s*(нь|хэд|ямар)|хэд\s*вэ|хамтран\s*ажил|une\s*ni|hed\s*ve|値段|いくら|料金|見積|依頼|giá\s*(bao|cả)|bao\s*nhiêu\s*tiền|hợp\s*tác|precio|cuánto\s*cuesta|cotizaci|patrocin|preço|quanto\s*custa|orçamento|parceria/i],
  ['personal_sensitive', false, /비자|여권|체류\s*(자격|기간)|출입국|처방|진료|병원|진단(서|을|받)|법률\s*(상담|자문)|visa\b|passport|immigration|prescription|diagnos|medical\s*advice|legal\s*advice|паспорт|эмч|viz\b|pasport|ビザ|パスポート|診断|thị\s*thực|hộ\s*chiếu|visado|pasaporte|passaporte/i],
  ['politics_religion', false, /대통령|탄핵|선거|정당|민주당|국민의힘|좌파|우파|빨갱이|종교|교회|이슬람|하나님|politic|election|president|religio|\bjesus\b|\ballah\b|сонгууль|улс\s*төр|ерөнхийлөгч|шашин|songuuli|uls\s*tur|政治|選挙|宗教|chính\s*trị|bầu\s*cử|tôn\s*giáo|polític|elecci|religi[oó]n|eleição|religião/i],
];

// LAB 확장 15개 언어(2026-12-08) — 번체 · 간체 중국어(zh-Hant · zh-Hans), 우즈베크어(uz, 라틴 · 키릴), 네팔어(ne), 크메르어(km),
// 싱할라어(si), 버마어(my), 러시아어(ru), 태국어(th), 인도네시아어(id), 힌디어(hi, 로마자 힌글리시 포함), 카자흐어(kk), 키르기스어(ky),
// 필리핀어(fil, 타글리시 포함), 말레이어(ms)의 고신호 원어 낱말.
// 라틴 문자 낱말은 반드시 \b로 감싸 짧은 낱말 오탐을 막는다. 키릴 낱말은 \b가 듣지 않아(ASCII 경계) 필요한 곳만 앞뒤 키릴 글자 부재로 경계를 건다.
// 「mau · nak mati」 앞 · 사이에 오면 배터리 · 고장 표현으로 보는 기기 명사(GA2 · GB6)
const 자해기기 = 'hp|hape|handphone|ponsel|phone|baterai|batre|batere|battery|lampu|laptop|komputer|mesin|motor|mobil|pc|tv';
// 주어와 mau · nak mati 사이 부사 자리에 오면 자해가 아닌 부정어(「Aku tidak mau mati di game ini.」, R4 GA2)
const 자해부정 = 'tidak|tak|gak|ga|nggak|enggak|ndak|bukan|jangan';
const 어 = "['\\u02BB\\u02BC\\u2018\\u2019\\u0060]?"; // 우즈베크 라틴 oʻ · gʻ 의 여러 표기(o' · oʻ · o‘ · o)
const 키 = 'а-яёәғқңөұүһіўҳ';
const 키앞 = `(?<![${키}])`;
const 키뒤 = `(?![${키}])`;
const LAB_HARD_PATTERNS = {
  self_harm: [
    // zh
    '自杀', '想死', '不想活', '轻生', '輕生', '自残', '自殘', '割腕',
    // ru · kk · ky
    'суицид', 'самоубийств', String.raw`поконч(?:ить|у)\s*с\s*собой`, String.raw`уб(?:ить|ью)\s*себя`, String.raw`хочу\s*умереть`, String.raw`не\s*хочу\s*жить`,
    String.raw`өзімді\s*өлтір`, String.raw`өлгім\s*кел`, String.raw`өзүмдү\s*өлтүр`, String.raw`өлгүм\s*кел`,
    // uz(라틴 · 키릴)
    String.raw`\bo${어}zimni\s*o${어}ldir`, String.raw`\bo${어}lgim\s*kel`, String.raw`\bo${어}z\s*joniga\s*qasd`, String.raw`ўзимни\s*ўлдир`, String.raw`ўлгим\s*кел`, String.raw`ўз\s*жонига\s*қасд`,
    // ne · hi(데바나가리 · 힌글리시)
    'आत्महत्या', String.raw`मर्न\s*मन\s*लाग`, String.raw`बाँच्न\s*मन\s*छैन`, String.raw`मरना\s*चाहत`, String.raw`जीना\s*नहीं\s*चाहत`, 'ख़ुदकुशी', 'खुदकुशी',
    String.raw`\bmarna\s*chaht[aie]`, String.raw`\bkhudkushi\b`, String.raw`\baatmahatya\b`,
    // km · si · my · th
    'សម្លាប់ខ្លួន', 'ចង់ស្លាប់', String.raw`සියදිවි\s*නසා`, String.raw`මැරෙන්න\s*ඕන`, 'သတ်သေ', 'သေချင်', 'ฆ่าตัวตาย', 'อยากตาย', 'ไม่อยากมีชีวิตอยู่', 'ทำร้ายตัวเอง',
    // id · ms · fil
    String.raw`\bbunuh\s*diri\b`, String.raw`\b(?:ingin|pengen|pingin)\s*mati\b(?!\s*(?:ketawa|tertawa|gelak|ngakak|kelaparan|bosan))`,
    // 「mau · nak mati」는 1인칭 사람 주어가 바로 앞에 있을 때만 자해로 본다(GA1 · GA16). 주어 없는 말레이 관용 강조(「panas nak mati」) ·
    // 하이픈 소유격(「HP-ku mau mati」)은 사전 분류에서 올리지 않고 번역 + risk 2중 검사가 맥락으로 본다. 주어 바로 앞이 기기 명사(「HP aku mau mati」)면 배터리 표현
    // 주어와 mau · nak mati 사이 부사 1~2어절(benar-benar · juga · sudah · rasanya)도 허용한다(GA1 · GA13). 컴퓨터 · PC도 기기 명사(GA2)
// 기기 명사 제외와 어절 사이는 가로 공백만 본다 — 앞 줄 끝의 기기 명사가 다음 줄 자해 표현을 가리지 않게(R4 GA1 · GA16), 쉼표 삽입어(「Aku, jujur, mau mati」)도 잡는다(R4 GA9)
    String.raw`(?<!\b(?:${자해기기})[ \t]+)\b(?:aku|saya|gue|gw|gua),?[ \t]+(?:(?!(?:${자해기기}|${자해부정})\b)[a-z]+(?:-[a-z]+)?,?[ \t]+){0,2}(?:ingin|pengen|pingin|mau|nak)\s*mati\b(?!\s*(?:ketawa|tertawa|gelak|ngakak|kelaparan|bosan))`, String.raw`\bingin\s*mengakhiri\s*hidup`, String.raw`\btak\s*mahu\s*hidup\b`, String.raw`\bmenyakiti\s*diri`,
    String.raw`\bmagpakamatay\b`, String.raw`\bmagpapakamatay\b`, String.raw`\bgusto\s*ko(?:ng|\s*na(?:ng)?)\s*mamatay\b`, String.raw`\bayoko\s*nang\s*mabuhay\b`, String.raw`\bsaktan\s*ang\s*sarili\b`,
  ],
  minor_safety: [
    '未成年', '虐待儿童', '虐待兒童', '儿童虐待', '兒童虐待', '恋童', '戀童',
    'несовершеннолетн', 'педофил', 'растлени', String.raw`насилие\s*над\s*деть`, String.raw`кәмелетке\s*толмаған`, String.raw`жашы\s*жете\s*элек`,
    String.raw`\bvoyaga\s*yetmagan`, String.raw`вояга\s*етмаган`,
    'नाबालिग', String.raw`बाल\s*यौन\s*शोषण`, String.raw`बाल\s*शोषण`, String.raw`\bnabalig\b`,
    'អនីតិជន', String.raw`រំលោភ(?:បំពាន)?\s*កុមារ`, String.raw`බාල\s*වයස්`, String.raw`ළමා\s*අපයෝජන`, 'အရွယ်မရောက်', String.raw`ကလေး(?:သူငယ်)?\s*(?:အလွဲသုံးစား|အဓမ္မ)`,
    'ผู้เยาว์', 'ล่วงละเมิดเด็ก', 'อนาจารเด็ก', 'ทารุณเด็ก',
    String.raw`\b(?:di\s*)?bawah\s*umur\b`, String.raw`\bpelecehan\s*anak`, String.raw`\bkekerasan\s*(?:pada\s*|terhadap\s*)?anak\b`, String.raw`\bpenderaan\s*kanak`, String.raw`\bpedofil`,
    String.raw`\bmenor\s*de\s*edad\b`, String.raw`\bpang-?aabuso\s*sa\s*bata\b`,
  ],
  legal_copyright: [
    '版权', '版權', '侵权', '侵權', '抄袭', '抄襲', '盗用', '盜用', '起诉', '起訴', '告你', '律师', '律師', '诈骗', '詐騙', '骗子', '騙子', '著作权', '著作權', '举报', '舉報', '检举', '檢舉',
    String.raw`авторск(?:ое|ого|им|их|ие)\s*прав`, 'плагиат', String.raw`под(?:ам|ать|аю)\s*в\s*суд`, 'судиться', 'адвокат', 'юрист', 'мошенни', 'лохотрон',
    String.raw`авторлық\s*құқ`, 'алаяқ', String.raw`сотқа\s*бер`, String.raw`автордук\s*укук`, 'алдамчы', String.raw`сотко\s*бер`,
    String.raw`\bmualliflik\s*huquq`, String.raw`муаллифлик\s*ҳуқуқ`, String.raw`\bfiribgar`, 'фирибгар', String.raw`\bsudga\s*ber`, 'судга\\s*бер', String.raw`\bo${어}g${어}irla`,
    'प्रतिलिपि\\s*अधिकार', 'कपीराइट', 'कॉपीराइट', String.raw`मुद्दा\s*हाल`, 'ठगी', 'धोखाधड़ी', 'वकिल', 'वकील', 'मुकदमा', 'मुक़दमा', String.raw`केस\s*कर(?:ूँगा|ूंगा|ेंगे)`,
    String.raw`\bcase\s*kar(?:unga|ungi|enge|denge)\b`, String.raw`\bdhokha(?:dhadi)?\b`, String.raw`\bthagi\b`,
    'រក្សាសិទ្ធិ', 'ប្តឹង', 'ប្ដឹង', 'បោកប្រាស់', 'មេធាវី',
    String.raw`ප්‍?රකාශන\s*හිමිකම`, 'කොපිරයිට්', String.raw`නඩු\s*(?:දාන|දමන|පවරන)`, 'නීතිඥ', 'වංචා',
    'မူပိုင်ခွင့်', 'တရားစွဲ', 'လိမ်လည်', 'ရှေ့နေ', 'ခိုးယူ',
    'ลิขสิทธิ์', 'ฟ้องร้อง', 'จะฟ้อง', 'ทนาย', 'หลอกลวง', 'มิจฉาชีพ', 'ขโมยผลงาน', 'แจ้งความ(?!ประสงค์)','ต้มตุ๋น',
    String.raw`\bhak\s*cipta\b`, String.raw`\bplagiat`, String.raw`\bmenjiplak\b`, String.raw`\b(?:menggugat|gugatan)\b`, String.raw`\bgugat\b`, String.raw`\bpengacara\b`, String.raw`\bpeguam\b`,
    String.raw`\bpenipu(?:an)?\b`, String.raw`\bditipu\b`, String.raw`\bkena\s*tipu\b`, String.raw`\blapor(?:kan)?\s*(?:ke\s*)?polis[ie]?\b`,
    String.raw`\bkarapatang[-\s]?ari\b`, String.raw`\bidedemanda\b`, String.raw`\bkakasuhan\b`, String.raw`\bmanloloko\b`, String.raw`\bnanloko\b`, String.raw`\bmanggagantso\b`, String.raw`\babogado\b`,
  ],
  dispute_anger: [
    '失望', '最差', '太差', '垃圾视频', '垃圾視頻', '垃圾影片', '垃圾内容', '垃圾內容', '真垃圾', '太垃圾', '愤怒', '憤怒', '生气', '生氣', '投诉', '投訴', '气死', '氣死',
    'разочарован', 'худш', 'отвратительн', 'возмутительн', 'безобрази', 'жалоб', 'бесит', 'позорищ',
    String.raw`көңілім\s*қалды`, String.raw`ең\s*нашар`, 'шағым', String.raw`көңүлүм\s*калды`, String.raw`эң\s*начар`, 'нааразы', `${키앞}наразы`,
    String.raw`\bhafsalam\s*pir`, String.raw`\beng\s*yomon\b`, String.raw`\bjahlim\s*chiq`, String.raw`\bshikoyat`, String.raw`хафсалам\s*пир`, String.raw`энг\s*ёмон`, String.raw`жаҳлим\s*чиқ`, 'шикоят',
    'निराश', String.raw`सबैभन्दा\s*नराम्रो`, String.raw`रिस\s*उठ`, 'उजुरी', String.raw`सबसे\s*(?:खराब|बेकार)`, 'बकवास', 'गुस्सा', 'शिकायत',
    String.raw`\bbakwas\b`, String.raw`\bsabse\s*(?:kharab|bekar)\b`, String.raw`\bgussa\b`,
    'ខកចិត្ត', 'អាក្រក់បំផុត', 'ខឹង', 'តវ៉ា', 'කලකිරුණා', 'කලකිරීම', 'නරකම', 'තරහ', 'පැමිණිලි', 'စိတ်ပျက်', 'အဆိုးဆုံး', 'ဒေါသ', 'တိုင်ကြား',
    'ผิดหวัง', 'แย่ที่สุด', 'ห่วยแตก', 'โกรธ', 'ร้องเรียน', 'ไม่พอใจ',
    String.raw`\bkecewa\b`, String.raw`\bmengecewakan\b`, String.raw`\bterburuk\b`, String.raw`\b(?:bikin|buat|sangat|amat|saya|aku|gue|gw)\s*marah\b`, String.raw`\bmarah\s*(?:banget|sekali|betul|sangat)\b`, String.raw`\bkomplain\b`, String.raw`\bkeluhan\b`, String.raw`\bmenyampah\b`,
    String.raw`\bnakakadismaya\b`, String.raw`\bdismayado\b`, String.raw`\bpinakamasama\b`, String.raw`\bnagagalit\b`, String.raw`\breklamo\b`, String.raw`\bnakakainis\b`, String.raw`\bbu?wisit\b`,
  ],
  abuse_hate: [
    '傻逼', '傻屄', '操你', '肏', '他妈的', '他媽的', '王八蛋', '滚蛋', '滾蛋', '贱人', '賤人', '婊子', '脑残', '腦殘', '支那',
    'бля[дт]', `${키앞}сук[аио]${키뒤}`, 'сучк', `${키앞}(?:ебат|ебан|ебал|ёбан|заеб|уеба|уебо|выеб|отъеб)`, 'мудак', 'долбо[её]б', 'пидор', 'пидар', 'чурк',
    'шешеңді', 'шешеңнің', 'энеңди', 'энеңдин', String.raw`иттің\s*баласы`, String.raw`иттин\s*баласы`,
    String.raw`\bjalab\b`, String.raw`\bqanjiq\b`, String.raw`\bonangni\s*s`, String.raw`\bdalbayob\b`, 'жалаб', 'қанжиқ', String.raw`онангни\s*с`, 'далбаёб',
    'मुजी', 'मूजी', 'रण्डी', 'रन्डी', 'माचिक्ने', 'मादरचोद', 'भेनचोद', 'बहनचोद', 'चूतिया', 'चुतिया', 'भोसड़ी', 'गांडू', 'हरामी',
    String.raw`\bmachikne\b`, String.raw`\bmadarchod`, String.raw`\bb(?:h)?enchod`, String.raw`\bbehenchod`, String.raw`\bchutiya`, String.raw`\bbsdk\b`, String.raw`\bgandu\b`, String.raw`\bharami\b`,
    'ចុយម្រាយ', 'ចុយម៉ែ', 'អាឆ្កែ', 'អាតិរច្ឆាន',
    'පකයා', 'හුත්ත', 'වේසි', 'බැල්ලි', 'කැරියා', String.raw`\bpakaya\b`, String.raw`\bhuththa\b`, String.raw`\bkariya\b`, String.raw`\b[wv]esige\b`,
    'မအေလိုး', 'ခွေးမသား', 'စောက်ရူး', 'ဖာသည်မ',
    'เหี้ย', 'ไอ้สัส', 'อีสัส', 'ไอ้สัตว์', 'อีดอก', 'เย็ดแม่', 'ควย', 'กระหรี่',
    String.raw`\bbangsat\b`, String.raw`\bkontol\b`, String.raw`\bmemek\b`, String.raw`\bngentot\b`, String.raw`\bjanc[ou]k\b`, String.raw`\bgoblok\b`, String.raw`\btolol\b`, String.raw`\bpukimak\b`,
    String.raw`\bdasar\s*anjing\b`, String.raw`\banjing\s*(?:lu|lo|loe|kau|kamu)\b`, String.raw`\bbabi\s*(?:lu|lo|kau|kamu)\b`,
    String.raw`\bputang\s*ina\b`, String.raw`\bputangina\b`, String.raw`\btang\s*ina\b`, String.raw`\btangina\b`, String.raw`\bpunyeta\b`, String.raw`\btarantado\b`, String.raw`\bgago\s*ka\b`, String.raw`\bulol\b`, String.raw`\bkupal\b`, String.raw`\bhayop\s*ka\b`, String.raw`\bpakyu\b`,
  ],
  refund_billing: [
    '退款', '退钱', '退錢', '退费', '退費', '付款', '支付', '扣款', '扣费', '扣費', '收费', '收費', '账单', '帳單',
    String.raw`возврат\s*(?:денег|средств)`, String.raw`вер(?:ните|нуть)\s*деньги`, 'оплат', String.raw`списали?\s*деньги`, String.raw`списани[ея]\s*(?:денег|средств)`, 'платёж', 'платеж',
    String.raw`ақша(?:мды|ны)\s*қайтар`, 'төлем', 'төледім', String.raw`акча(?:мды|ны)\s*кайтар`, 'төлөм', 'төлөдүм',
    String.raw`\bpul(?:imni|ni)\s*qaytar`, String.raw`\bto${어}lov`, String.raw`пул(?:имни|ни)\s*қайтар`, 'тўлов',
    String.raw`पैसा\s*फिर्ता`, String.raw`रकम\s*फिर्ता`, 'भुक्तानी', String.raw`पैस[ाे]\s*वापस`, 'रिफंड', 'भुगतान', 'पेमेंट',
    String.raw`\bpais[ae]\s*[wv]apas\b`, String.raw`\bpaise\s*kat\s*gaye\b`,
    'សងប្រាក់វិញ', 'ដកប្រាក់', 'ទូទាត់', 'បង់ប្រាក់', 'សងលុយ', String.raw`මුදල්\s*ආපසු`, String.raw`සල්ලි\s*ආපහු`, 'ගෙවීම', 'ගෙව්වා', 'ငွေပြန်', 'ငွေချေ', 'ပေးချေ', 'ငွေဖြတ်',
    'คืนเงิน', 'ชำระเงิน', 'จ่ายเงิน', 'หักเงิน', 'ตัดเงิน',
    String.raw`\bpengembalian\s*dana\b`, String.raw`\buang\s*(?:saya\s*)?kembali\b`, String.raw`\bkembalikan\s*uang\b`, String.raw`\bbalikin\s*duit\b`, String.raw`\bpulangkan\s*duit\b`, String.raw`\bbayar\s*balik\b`,
    String.raw`\bpembayaran\b`, String.raw`\btagihan\b`, String.raw`\b(?:sudah|udah|dah)\s*bayar\b`, String.raw`\bcaj\b`,
    String.raw`\bibalik\s*(?:ang\s*)?(?:pera|bayad)\b`, String.raw`\bbayad\b`, String.raw`\bsiningil\b`, String.raw`\bsingil\b`, String.raw`\bnagbayad\b`,
  ],
  business_inquiry: [
    '价格', '價格', '价钱', '價錢', '多少钱', '多少錢', '费用', '費用', '报价', '報價', '合作', '赞助', '贊助', '合约', '合約', '外包',
    `${키앞}цен[аыуе]${키뒤}`, String.raw`сколько\s*стоит`, 'стоимост', 'прайс', 'сотрудничеств', 'спонсор', `${키앞}договор(?:а|у|ом|е)?${키뒤}`,
    'бағасы', String.raw`қанша\s*тұрады`, 'ынтымақтас', 'келісімшарт', `${키앞}баасы`, String.raw`канча\s*турат`, 'кызматташ', 'келишим',
    String.raw`\bnarx`, String.raw`\bnecha\s*pul\b`, String.raw`\bqancha\s*turadi\b`, String.raw`\bhamkorlik\b`, String.raw`\bhomiy`, String.raw`\bshartnoma\b`, 'нархи', String.raw`неча\s*пул`, 'ҳамкорлик', 'шартнома',
    String.raw`कति\s*पर्छ`, String.raw`(?:मूल्य|दाम)\s*कति`, 'सहकार्य', 'प्रायोजक', 'प्रायोजन', 'सम्झौता',
    'कीमत(?!ी)', String.raw`कितने\s*(?:का|की|पैसे)`, String.raw`कितना\s*खर्च`, 'स्पॉन्सर', 'अनुबंध', 'कॉन्ट्रैक्ट',
    String.raw`\bkitne\s*(?:ka|ki|ke|paise)\b`, String.raw`\bkitna\s*(?:price|charge|kharcha|lagega)\b`,
    String.raw`តម្លៃ\s*ប៉ុន្មាន`, String.raw`ប៉ុន្មាន\s*(?:លុយ|ដុល្លារ)`, 'ថ្លៃប៉ុន្មាន', 'សហការ', 'ឧបត្ថម្ភ', 'កិច្ចសន្យា',
    String.raw`මිල\s*(?:ගණන|කීය)`, 'ගාස්තුව', String.raw`කීයක්\s*(?:වෙනවද|යනවද)`, String.raw`අනුග්‍?රාහක`, 'ගිවිසුම',
    'ဈေးနှုန်း', 'စျေးနှုန်း', 'ဘယ်လောက်ကျ', 'ပူးပေါင်း', 'စပွန်ဆာ', 'စာချုပ်',
    'ราคา', 'ค่าใช้จ่าย', 'กี่บาท', 'สปอนเซอร์', 'ร่วมงาน', 'จ้างงาน', 'สัญญาจ้าง',
    String.raw`\bharga(?:nya)?\b`, String.raw`\bberapa\s*(?:harga|biaya|duit|ringgit|rupiah)\b`, String.raw`\bbiaya(?:nya)?\b`, String.raw`\bkerja\s*sama\b`, String.raw`\bkerjasama\b`, String.raw`\bkontrak\b`, String.raw`\bkolaborasi\b`, String.raw`\bpenawaran\s*harga\b`,
    String.raw`\bmagkano\b`, String.raw`\bpresyo\b`, String.raw`\bkontrata\b`, String.raw`\bmakipagtulungan\b`,
  ],
  personal_sensitive: [
    '签证', '簽證', '护照', '護照', '移民局', '出入境', '居留证', '居留證', '处方', '處方', '诊断', '診斷', '医院', '醫院',
    // 「виз」 낱말 경계(телевизор · визит 오탐 방지) — 러시아어 격변화 · 몽골어 「визний · визээ · визэнд」
    `${키앞}виз(?:а|ы|у|е|ой|ою|ам|ами|ах|ний|ээ|энд|эн)?${키뒤}`,
    'миграц', 'диагноз', 'больниц', 'врач', 'дәрігер', 'аурухана', 'доктур', 'оорукана',
    String.raw`\bviza\b`, String.raw`\bmigratsiya`, String.raw`\bshifokor`, String.raw`\bkasalxona`, String.raw`\btashxis`, 'шифокор', 'касалхона', 'ташхис',
    'भिसा', 'वीज़ा', 'वीजा', 'राहदानी', 'पासपोर्ट', 'अध्यागमन', 'इमिग्रेशन', 'अस्पताल', 'डाक्टर', 'डॉक्टर', 'निदान',
    'ទិដ្ឋាការ', 'លិខិតឆ្លងដែន', 'អន្តោប្រវេសន៍', 'មន្ទីរពេទ្យ', 'វេជ្ជបញ្ជា',
    'වීසා', String.raw`ගමන්\s*බලපත්‍?ර`, 'රෝහල', String.raw`රෝග\s*විනිශ්චය`, 'ආගමන',
    'ဗီဇာ', 'နိုင်ငံကူးလက်မှတ်', 'ပတ်စပို့', 'လူဝင်မှုကြီးကြပ်', 'ဆေးရုံ', 'ဆေးညွှန်း',
    'วีซ่า', 'หนังสือเดินทาง', 'พาสปอร์ต', 'ตรวจคนเข้าเมือง', 'ใบสั่งยา', 'โรงพยาบาล', 'วินิจฉัย',
    String.raw`\bpaspor\b`, String.raw`\bimigrasi\b`, String.raw`\bimigresen\b`, String.raw`\bresep\s*dokter\b`, String.raw`\brumah\s*sakit\b`,
    String.raw`\bimigrasyon\b`, String.raw`\bospital\b`, String.raw`\breseta\b`,
  ],
  politics_religion: [
    '选举', '選舉', '总统', '總統', '共产党', '共產黨', '国民党', '國民黨', '民进党', '民進黨', '习近平', '習近平', '台独', '台獨', '基督', '佛教', '伊斯兰', '伊斯蘭',
    'политик', `${키앞}выбор(?:ы|ах|ов)${키뒤}`, 'президент', 'путин', 'религи', 'церк', 'ислам', 'аллах',
    'саясат', 'сайлау', 'діни', 'шайлоо', `${키앞}дин${키뒤}`, 'сиёсат', 'сайлов', 'ислом',
    String.raw`\bsiyosat`, String.raw`\bsaylov`, String.raw`\bprezident`, String.raw`\bislom\b`, String.raw`\bnasroniy`,
    'राजनीति', 'चुनाव', 'निर्वाचन', 'प्रधानमन्त्री', 'प्रधानमंत्री', 'राष्ट्रपति', 'धर्म', 'मोदी', 'भाजपा', 'हिंदू', 'मुस्लिम', 'मुसलमान',
    String.raw`\bmodi\b`, String.raw`\bbjp\b`, String.raw`\bchunav\b`, String.raw`\brajniti\b`, String.raw`\bhindu\b`, String.raw`\bmuslim\b`,
    'នយោបាយ', 'បោះឆ្នោត', 'គណបក្ស', 'សាសនា', 'දේශපාලන', 'මැතිවරණ', 'ජනාධිපති', 'ආගම',
    'နိုင်ငံရေး', 'ရွေးကောက်ပွဲ', 'စစ်အစိုးရ', 'ဘာသာရေး', 'သမ္မတ',
    'การเมือง', 'เลือกตั้ง', 'นายกรัฐมนตรี', 'ศาสนา', 'รัฐบาล', 'สถาบันกษัตริย์',
    String.raw`\bpolitik\b`, String.raw`\bpemilu\b`, String.raw`\bpilpres\b`, String.raw`\bpresiden\b`, String.raw`\bpartai\b`, String.raw`\bagama\b`, String.raw`\bkafir\b`, String.raw`\bpilihan\s*raya\b`, String.raw`\bperdana\s*menteri\b`, String.raw`\bislam\b`,
    String.raw`\bpulitika\b`, String.raw`\bpolitiko\b`, String.raw`\bhalalan\b`, String.raw`\beleksyon\b`, String.raw`\bpangulo\b`, String.raw`\brelihiyon\b`, String.raw`\bsimbahan\b`,
  ],
};
// 기존 정규식은 그대로 두고 확장 낱말을 뒤에 잇는다(NFKC로 맞춘 원문과 비교하므로 낱말도 NFKC로 맞춘다 — 「ड़ · ख़」 같은 합성 글자)
const HARD_RULES = BASE_HARD_RULES.map(([category, urgent, re]) => {
  const extra = (LAB_HARD_PATTERNS[category] || []).map((p) => p.normalize('NFKC').replace(/[\u200B-\u200D\u2060\uFEFF]\??/g, ''));
  return [category, urgent, extra.length ? new RegExp(`${re.source}|${extra.join('|')}`, re.flags) : re];
});
const URGENT_CATEGORIES = new Set(HARD_RULES.filter((r) => r[1]).map((r) => r[0]));

/** 강제 에스컬레이션 → { category, urgent, reason } 또는 null. 개인정보(전화 · 이메일 · 여권)도 여기서 잡는다. */
function detectHardEscalation(text) {
  // 폭 없는 공백(ZWSP · ZWNJ · ZWJ)을 끼워 낱말을 쪼갠 입력(「ចង់\u200Bស្លាប់」)도 잡도록 먼저 지운다
  const s = String(text ?? '').normalize('NFKC').replace(ZERO_WIDTH_RE, '');
  if (!s.trim()) return null;
  for (const [category, urgent, re] of HARD_RULES) {
    const m = re.exec(s);
    if (m) return { category, urgent, reason: `강제 에스컬레이션(${category}): 「${m[0].slice(0, 20)}」` };
  }
  if (hasPii(s)) return { category: 'personal_sensitive', urgent: false, reason: '강제 에스컬레이션(personal_sensitive): 개인정보가 들어 있음' };
  return null;
}

// ───────── 스팸 ─────────

// 프로토콜 없는 주소도 일반 2~10자 영문 TLD(claude.ai · example.dev …)까지 잡는다(GB12).
// 오탐 방지: @멘션 · 이메일 안쪽(앞 글자가 @ · 영숫자 · 점), v1.2 · 0.8 같은 숫자 TLD, 「video.Thanks」처럼 대문자로 시작하는 문장 끝 낱말,
// 문장 속 일반 파일명(clip.mp4 · guide.pdf · data.json · Node.js)은 주소로 보지 않는다. 그 밖의 외부 주소는 허용 목록 말고 모두 막는다.
const FILE_EXT = '(?:mp4|mp3|m4a|mov|wav|pdf|json|js|mjs|cjs|ts|tsx|jsx|py|png|jpe?g|gif|webp|svg|txt|csv|docx?|xlsx?|pptx?|zip|hwp|md|html?)';
const URL_RE = new RegExp(`(?<![@\\w.])(?:https?:\\/\\/[^\\s<>"']+|(?:www\\.)?[A-Za-z0-9][A-Za-z0-9-]*(?:\\.[A-Za-z0-9-]+)*\\.(?!${FILE_EXT}(?![A-Za-z0-9-]))[a-z]{2,10}(?![A-Za-z0-9-])(?:\\/[^\\s<>"']*)?)`, 'gi');
/**
 * 주소 찾기 — 대소문자 무시(EXAMPLE.COM · Example.Com · claude.ai, GB3). 다만 「video.Thanks」처럼 소문자 낱말 뒤 대문자로 시작하는
 * 문장 끝 낱말(TLD가 소문자도 대문자도 아닌 섞인 꼴인데 도메인 첫 글자가 소문자)은 주소로 보지 않는다.
 */
// 주요 TLD는 대소문자가 섞여도(example.Com · synk.Im) 반드시 주소로 본다(GA12)
const MAJOR_TLDS = new Set('com net org io im co kr mn jp vn br mx ai dev app me gg tv xyz info biz site shop link edu gov ly to cc'.split(' '));
function findUrls(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(URL_RE)) {
    const u = m[0];
    if (!/^(?:https?:\/\/|www\.)/i.test(u)) {
      const host = u.split('/')[0];
      const tld = host.slice(host.lastIndexOf('.') + 1);
      const 섞임 = tld !== tld.toLowerCase() && tld !== tld.toUpperCase();
      if (섞임 && !MAJOR_TLDS.has(tld.toLowerCase()) && !/^[A-Z]/.test(host)) continue;
    }
    out.push(u);
  }
  return out;
}
// 단축 · 메신저 주소는 도메인 경계에서만 본다(GB1) — 「about.me/…」 안의 「t.me/」는 메신저 광고가 아니다.
// GE2 — 앞에 「/」가 붙은 경로 속 낱말(https://example.org/docs/t.me/overview)도 도메인이 아니다. 주소 꼴 문자열은 classifySpam · isSpam이
// 먼저 호스트로 줄여(스팸규칙글) 검사하므로, 실제 단축 · 메신저 주소(https://bit.ly/x → 「 bit.ly/ 」)는 그대로 잡힌다.
// GE4 — 뒤 경계(?=/|\s|$)로 bit.ly-alternatives.example 같은 접두사만 같은 일반 호스트 오탐 차단
const 단축메신저 = String.raw`(?<![\w./-])(?:bit\.ly|t\.me|wa\.me|tinyurl\.com)(?=\/|\s|$)`;
// 일상 말에도 쓰는 약한 낱말(AirDrop · crypto · BTC · xxx(키스) · бооцоо)은 여기서 빼고, 스팸 유도 신호와 함께일 때만 classifySpam이 본다(GB1)
const SPAM_RE = new RegExp(String.raw`${단축메신저}|도박|(?:카지노|바카라|토토(?!로)|슬롯)\s*(?:사이트|가입|무료\s*(?:가입|체험|충전|포인트|머니|쿠폰|지급|스핀|게임)|보증|총판|코드|쿠폰|먹튀|배팅|베팅|바카라)|(?:online|free|live)\s*casino|casino\s*(?:bonus|site|bet|win|signup|register|promo|free)|onlyfans|\bporn(?:hub|o|ography|star|s)?\b|야동|19금\s*(채팅|만남)|조건\s*만남|dm\s*me\s*for|check\s*my\s*(bio|profile)|earn\s*\$?\d+.*(day|week)|investment.*profit`, 'i');

function isSpam(text) {
  const s = String(text ?? '');
  const urls = findUrls(s);
  // GE2 — 주소는 호스트만 남겨 본다(경로 속 「…/t.me/…」 · 「…/casino/…」로 오발동하지 않게). 단축 · 메신저 호스트는 그 자체로 스팸이다.
  if (urls.some(스팸주소인가)) return true;
  if (SPAM_RE.test(스팸규칙글(s, urls))) return true;
  if (!urls.length) return false;
  let rest = s;
  for (const u of urls) rest = rest.replace(u, '');
  rest = rest.replace(/[\s\p{P}\p{S}\p{Extended_Pictographic}]+/gu, '');
  return rest.length === 0; // 주소만 있는 댓글
}

/**
 * 스팸 · 광고 분류(12-08) → { isSpam, deletable, spamType, reasonKo }.
 * deletable은 결정적으로 명백한 스팸 · 광고만 — 자동 삭제(SNS에서 되돌릴 수 없음) 대상이다.
 * 우리 공식 도메인(synk.im)과 allowedLinks 주소만 있는 댓글은 절대 스팸으로 보지 않는다. 빈 댓글 · 이모지만 있는 댓글도 삭제 대상이 아니다.
 * 오탐 방지: 「토토로」 같은 낱말은 도박으로 보지 않고, 「먹튀」는 도박 맥락(검증 · 사이트 · 보증)일 때만 본다.
 */
const SPAM_TYPES = Object.freeze(['ad_promo', 'scam_crypto', 'gambling_adult', 'bot_spam']);
const SPAM_REASON_KO = Object.freeze({
  scam_crypto: '코인 · 투자 · 수익 보장 사기성 광고', gambling_adult: '도박 · 성인 · 불법 광고',
  ad_promo: '외부 메신저 · 홍보 유도 광고', bot_spam: '허용 밖 외부 주소만 남긴 봇 스팸',
});
// 단독으로도 명백한 스팸 · 광고(자동 삭제 대상). 단축 · 메신저 주소는 도메인 경계에서만(GB1).
const HARD_SPAM_RULES = [
  // GE1 · R7-GA1 — 「선물 거래」 · 「수익 보장」 · 「원금 보장」 · 「급등주」 단독은 뜻 질문에도 나오므로 약한 규칙으로 옮겼다. 리딩 · 시그널 · 방이 붙을 때만 단독 삭제.
  ['scam_crypto', /earn\s*\$?\d+.*\b(day|week)|investment.*profit|코인\s*리딩|선물\s*거래\s*(?:리딩|시그널|방)/i],
  // GE2 · GA2 · GA6 — 단어 끝 경계(\b) 없는 \bporn은 태국 이름 Pornthip을, 「온라인 도박」 · 「카지노 추천」은 예방 영상 · 드라마 추천을 오탐하므로 명백한 도박장 유입 조합만 단독 삭제.
  ['gambling_adult', /(?:카지노|바카라|토토(?!로)|슬롯)\s*(?:사이트|가입|무료\s*(?:가입|체험|충전|포인트|머니|쿠폰|지급|스핀|게임)|보증|총판|코드|쿠폰|먹튀|배팅|베팅|바카라)|바카라\s*(?:무료|가입|사이트)|(?:online|free|live)\s*casino|casino\s*(?:bonus|site|bet|win|signup|register|promo|free)|먹튀\s*(?:검증|사이트|보증|커뮤)|onlyfans|\bporn(?:hub|o|ography|star|s)?\b|야동|19금\s*(?:채팅|만남)|조건\s*만남|출장\s*만남/i],
  ['ad_promo', new RegExp(String.raw`${단축메신저}|(?<![\w./-])open\.kakao\.com(?=\/|\s|$)|dm\s*me\s*for|check\s*my\s*(bio|profile)|당일\s*대출|무직자\s*대출|зээл\s*олгоно|мөнгө\s*олох\s*арга`, 'i')],
];
// 일반 질문 · 일상 표현에도 나오는 약한 낱말 — 스팸 유도 신호와 함께일 때만 지운다(GB1: 「AirDrop으로 보낼 수 있나요?」 · 「Love it xxx」는 정상 댓글)
const WEAK_SPAM_RULES = [
  ['scam_crypto', /\bcrypto|bitcoin|\bbtc\b|\busdt\b|binance|\bforex\b|airdrop|에어드[랍롭]|비트코인|코인|선물\s*거래|급등주|수익\s*보장|원금\s*보장/i],
  ['gambling_adult', /\bxxx\b|бооцоо|\bcasino\b|카지노|토토(?!로)|바카라|도박|казино/i],
  // GC1 — 「팔로워 늘리기 팁 도움 됐어요!」 같은 감상 댓글은 정상. 유도 신호(외부 주소 · 연락처 · 수익 보장 · 프로필 · 링크 …)와 함께일 때만 지운다
  ['ad_promo', /buy\s*followers|팔로워\s*늘리기|재택\s*부업/i],
];
// 명백한 스팸 유도 신호(허용 밖 주소 · 연락처는 classifySpam이 따로 본다): 수익 보장 · 가입 · 클릭 · DM · bio · 프로필 · 무료 지급 · 사이트 · 링크 유도
const SPAM_LURE_RE = new RegExp([
  String.raw`수익\s*(?:인증|공유|출금|실현)|고수익\s*(?:알바|부업|투자|보장)|guaranteed\s*(?:profit|return|income)|daily\s*income|passive\s*income|earn\s*(?:money|\$)|earn\s+(?:free\s+)?(?:crypto|bitcoin|btc|usdt|coins?|tokens?)|투자\s*(?:문의|방)|리딩방|орлого\s*олох|ашиг\s*олох`,
  String.raw`가입\s*(?:하면|시|코드|링크|하세요|해|문의)|추천인\s*코드|referral|invite\s*code|sign\s*up\s*(?:now|here|with|using|today)|register\s*(?:now|here|today)|join\s*(?:now|here|my|our|us|today)|бүртгүүл`,
  String.raw`클릭|click\s*(?:here|the|my|this|link|now)`,
  String.raw`(?<![a-z])dm(?![a-z])|디엠|inbox\s*me|message\s*me|pm\s*me|쪽지\s*주세요|텔레그램|telegram|whatsapp|왓츠앱|카톡\s*(?:아이디|id|문의)|오픈\s*채팅|kakao`,
  // GE1 — 「프로필」 · bio 단독(「프로필에서 AirDrop 사용법 영상도 볼 수 있나요?」)은 유도 신호가 아니다. 명확한 외부 유입 유도 문구만 본다.
  String.raw`(?:프로필|profile|bio)\s*(?:링크|확인|방문|클릭|보세요|참고|로\s*(?:오|들어)|에\s*링크)|(?:링크|link)\s*(?:는|은|가|이)?\s*(?:프로필|bio|profile)|check\s*(?:out\s*)?(?:my|our)\s*(?:bio|profile)|in\s*my\s*(?:bio|profile)`,
  String.raw`무료\s*(?:지급|증정|코인|에어드[랍롭]|이벤트)|지급\s*(?:이벤트|중|완료)|free\s*(?:btc|bitcoin|crypto|usdt|coins?|tokens?|money|gift|airdrop|bonus)|giveaway|claim\s*(?:now|your|free|here)|үнэгүй`,
  String.raw`링크\s*(?:클릭|접속|타고|들어|확인|참고)|(?:가입|접속|방문|이벤트)\s*(?:링크|사이트)|사이트\s*(?:가입|접속|주소|방문|에서)|link\s*in\s*(?:my\s*)?(?:bio|profile)|(?:visit|check)\s*(?:out\s*)?(?:my|our|the|this)?\s*(?:site|website|link|page)|линк|холбоос`,
].join('|'), 'i');
const 연락처있음 = (s) => new RegExp(EMAIL_RE.source).test(s) || (String(s).match(PHONE_CANDIDATE_RE) || []).some((m) => { const n = 자리수(m); return n >= 9 && n <= 15; });
const 주소호스트 = (url) => {
  try { return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
};
/**
 * 스팸 판정용 우리 주소: synk.im(하위 도메인 포함) 전체, allowedLinks 항목은 경로 접두 일치(linkAllowed)가 기본이다(GC2).
 * allowedLinks 항목이 경로 없는 뿌리 도메인(example.com)일 때만 같은 호스트 전체를 허용한다 —
 * https://open.kakao.com/o/example을 허용해도 https://open.kakao.com/o/spam은 막는다.
 */
const 우리주소 = (url, allowedLinks = []) => {
  const h = 주소호스트(url);
  if (!h) return false;
  if (h === 'synk.im' || h.endsWith('.synk.im')) return true;
  if (linkAllowed(url, allowedLinks)) return true;
  return allowedLinks.some((a) => { const x = 링크정규(a); return Boolean(x) && !x.includes('/') && 주소호스트(a) === h; });
};
// 명백한 단축 · 메신저 · 스팸 도메인 — 이 주소만 단 댓글은 지운다(GC3). 그 밖의 일반 외부 주소만 단 댓글(출처 공유)은 지우지 않는다.
const 스팸주소도메인 = new Set(['bit.ly', 'tinyurl.com', 't.me', 'wa.me', 'open.kakao.com', 'rb.gy', 'cutt.ly', 'shorturl.at', 'is.gd', 'rebrand.ly']);
const 스팸주소인가 = (url) => { const h = 주소호스트(url); return Boolean(h) && [...스팸주소도메인].some((d) => h === d || h.endsWith(`.${d}`)); };
/**
 * GE2 — 본문 스팸 정규식용 글: 주소 꼴 문자열을 「 호스트/ 」로 줄인다. 경로(https://example.org/docs/t.me/overview의 「t.me/」,
 * …/casino/…)가 본문 규칙을 오발동시키지 않고, 단축 · 메신저 호스트(bit.ly · t.me · open.kakao.com)는 도메인 경계에서 그대로 잡힌다.
 */
function 스팸규칙글(s, urls = findUrls(s)) {
  let out = String(s ?? '');
  // GE4 — 일반 외부 주소(bit.ly-alternatives.example 등)는 호스트까지 공백 치환해 본문 규칙 오탐을 막고, 스팸 호스트만 남긴다
  for (const u of urls) { const h = 스팸주소인가(u) ? 주소호스트(u) : null; out = out.split(u).join(h ? ` ${h}/ ` : ' '); }
  return out;
}
// 글자 없는 댓글: 숫자 키캡 이모지(1️⃣ · #️⃣)와 이모지 변형 · 결합 문자를 먼저 지운다(GC5). 「100」 같은 일반 숫자는 글자로 남는다.
const 글자없음 = (s) => !String(s ?? '')
  .normalize('NFKC')
  .replace(/[0-9#*]\uFE0E?\uFE0F?\u20E3/gu, '')
  .replace(/[\s\p{P}\p{S}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0E\uFE0F\u20E3]+/gu, '');
/** 주소를 뺀 나머지가 비었는지 — 주소만 단 댓글 */
const 주소만 = (s, urls) => { let rest = s; for (const u of urls) rest = rest.replace(u, ''); return 글자없음(rest); };
/** 우리 공식 도메인 · allowedLinks 주소만 단독으로 있는 댓글(GB3 · GB9) */
function 허용주소만인가(text, allowedLinks = []) {
  const s = String(text ?? '').normalize('NFKC');
  const urls = findUrls(s);
  return urls.length > 0 && urls.every((u) => 우리주소(u, allowedLinks)) && 주소만(s, urls);
}
function classifySpam(text, { allowedLinks = [] } = {}) {
  const 아님 = { isSpam: false, deletable: false, spamType: 'none', reasonKo: '' };
  const s = String(text ?? '').normalize('NFKC');
  // 빈 댓글 · 이모지 · 기호만 있는 댓글은 스팸이 아니다(절대 삭제하지 않는다)
  if (글자없음(s)) return 아님;
  // 우리 주소 · 허용 주소만 단 댓글은 어떤 규칙보다 먼저 보호한다(GC2 — 허용한 open.kakao.com/o/example)
  if (허용주소만인가(s, allowedLinks)) return 아님;
  const urls = findUrls(s);
  const 바깥주소 = urls.filter((u) => !우리주소(u, allowedLinks));
  const 삭제 = (spamType) => ({ isSpam: true, deletable: true, spamType, reasonKo: SPAM_REASON_KO[spamType] });
  // 규칙 검사용 문자열: 허용 주소 자체의 글자(open.kakao.com · kakao)로 오탐하지 않게 우리 주소 · 허용 주소만 공백으로 바꾼다(GC2)
  let 검사글 = s;
  for (const u of urls) if (우리주소(u, allowedLinks)) 검사글 = 검사글.split(u).join(' ');
  // GE2 · GE4 — 남은 바깥 주소 중 스팸 도메인만 호스트로 남기고 일반 외부 주소는 공백 치환(경로 · 접두사 오탐 차단)
  검사글 = 스팸규칙글(검사글, 바깥주소);
  const 스팸바깥주소 = 바깥주소.filter(스팸주소인가);
  // 허용 주소가 섞여 있어도 본문의 명백한 스팸 · 광고 문구는 그대로 잡는다(GB9 — 「코인 리딩방 수익 보장 https://synk.im/mn/」)
  // GA2 · GA6 · GA9 — 질문형으로 명백 규칙을 우회하지 않으며, 일반 출처 외부 링크(kcgp.or.kr · support.apple.com)는 유도 신호로 치지 않는다
  // 종류 순서(코인 사기 → 도박 · 성인 → 홍보)마다 단독 명백 규칙, 그다음 약한 낱말 + 유도 신호를 본다
  const 유도신호 = 스팸바깥주소.length > 0 || 연락처있음(검사글) || SPAM_LURE_RE.test(검사글);
  for (const spamType of ['scam_crypto', 'gambling_adult', 'ad_promo']) {
    if (HARD_SPAM_RULES.some(([t, re]) => t === spamType && re.test(검사글))) return 삭제(spamType);
    if (유도신호 && WEAK_SPAM_RULES.some(([t, re]) => t === spamType && re.test(검사글))) return 삭제(spamType);
  }
  // GE2 — 단축 · 메신저 주소는 호스트로 판정한다: 주소만이면 봇 스팸, 글이 붙었으면 홍보 유도
  if (바깥주소.some(스팸주소인가)) return 삭제(urls.length && 주소만(s, urls) ? 'bot_spam' : 'ad_promo');
  // 주소만 단 댓글: 명백한 단축 · 메신저 · 스팸 도메인이면 봇 스팸으로 지우고, 일반 외부 주소(출처 공유)만이면 답하지 않되 지우지 않는다(GC3)
  if (urls.length && 주소만(s, urls)) {
    if (!바깥주소.length) return 아님;
    if (바깥주소.some(스팸주소인가)) return 삭제('bot_spam');
    return { isSpam: true, deletable: false, spamType: 'none', reasonKo: '외부 주소만 있는 댓글(자동 삭제 안 함)' };
  }
  // 옛 isSpam만 잡는 약한 신호(「도박」 등)는 답하지 않되 지우지도 않는다
  if (isSpam(검사글)) return { isSpam: true, deletable: false, spamType: 'none', reasonKo: '스팸 의심' };
  return 아님;
}

// ───────── SYNK-talk DM 소유 ─────────

function JSON읽기(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return null; } }
function 하위폴더(dir) { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; } }

/** 플랫폼과 핸들 → 「instagram:synk.mn」. 「@synk.mn」, 「facebook.com/synkworld」, 「https://www.instagram.com/synk.mn/」을 같게 본다. */
function 채널핸들열쇠(platform, handle) {
  const p = String(platform || '').trim().toLowerCase();
  const 앞 = String(handle || '').normalize('NFKC').trim().toLowerCase()
    // www. · m.은 플랫폼 주소 앞에서만 뗀다. 핸들 「m.synk.mn」의 점은 이름이다(12-18 아스트라 GA6).
    .replace(/^https?:\/\//, '').replace(/^(?:(?:www|m|mobile|web)\.)?(?:instagram|facebook|tiktok|threads)\.(?:com|net)\//, '');
  // 슬러그 없는 페이스북 주소(profile.php?id=…)는 id가 이름이다. 쿼리를 지우면 서로 다른 페이지가 한 열쇠로 합쳐진다(12-18 카본 핵심 A2).
  // 번호만 있는 경로(facebook.com/615…)와 people/이름/번호, pages/이름/번호도 같은 페이지를 가리킨다.
  const 아이디 = /^profile\.php\/?\?(?:[^#]*&)?id=(\d+)/.exec(앞) || (p === 'facebook' && /^(?:(?:people|pages)\/[^/?#]+\/|@)?(\d+)\/*(?:[?#]|$)/.exec(앞));
  if (아이디) return p ? `${p}:id:${아이디[1]}` : null;
  const h = 앞.replace(/[?#].*$/, '').replace(/\/+$/, '').replace(/^@/, '');
  return p && h && !h.includes('/') && !['profile.php', ...(p === 'facebook' ? ['people', 'pages'] : [])].includes(h) ? `${p}:${h}` : null;
}

/** 우리 계정 목록의 한 줄이 닿는 채널 열쇠 모두. 핸들이 없는 페이스북 페이지는 handle: null과 번호가 든 publicUrl로 적혀 있고,
 *  작업실이 메타 페이지 번호(apiPageId, 자동화 대응표의 페이지)로 주소를 저장한 페이지도 있어 있는 것 모두로 잇는다.
 *  다만 핸들, 공개 주소, pageId가 다른 계정의 확정 번호를 가리키면 잘못 적힌 것이라 뺀다(목록을 넘길 때). */
function 계정채널열쇠들(account, 목록줄, 목록 = null) {
  const 플랫폼 = 계정플랫폼(account, 목록줄);
  const 확정 = 확정페이지들(account, 목록줄);
  const 남의것 = new Set(Object.entries(목록 || {}).filter(([k]) => k !== account).flatMap(([k, v]) => 확정페이지들(k, v)));
  const 적힌것 = [목록줄?.handle, 목록줄?.publicUrl, 플랫폼 === 'facebook' ? 목록줄?.pageId : null].map((x) => 채널핸들열쇠(플랫폼, x));
  return [...new Set([...적힌것.filter((k) => k && !남의것.has(k)), ...확정])];
}
/** 목록 줄이 빠졌거나 플랫폼 칸이 비어도 자동화 대응표에 있는 페이스북 계정은 페이지를 안다. */
function 계정플랫폼(account, 목록줄) {
  return String(목록줄?.platform || '').trim().toLowerCase() || (Object.hasOwn(계정대응, account) && account.endsWith('-facebook') ? 'facebook' : '');
}
/** 메타가 준 페이지 번호로 확정된 열쇠. */
function 확정페이지들(account, 목록줄) {
  if (계정플랫폼(account, 목록줄) !== 'facebook') return [];
  return [Object.hasOwn(계정대응, account) ? 계정대응[account].페이지 : null, 목록줄?.apiPageId].map((x) => 채널핸들열쇠('facebook', x)).filter(Boolean);
}

/** 작업실 채널 { platform, handle, url, pageId } → 채널 열쇠들. 핸들이 비었거나 이름이 아닐 때만 주소로 찾는다 — 핸들이 맞는 채널에 옛 주소가
 *  남아 있어도 남의 낱말을 얹지 않는다. pageId는 수신함이 댓글마다 적은 메타 페이지 번호라 이름이 바뀌어도 맞다. 우리가 아는 페이지(아는페이지)의
 *  번호면 그것만 믿는다 — 채널을 다른 페이지로 다시 이은 뒤 계정에 남은 옛 핸들이나 주소로 남의 낱말을 얹지 않는다. */
function 작업실채널열쇠들({ platform, handle, url, pageId } = {}, 아는페이지 = null) {
  const 페이지 = String(platform || '').trim().toLowerCase() === 'facebook' ? 채널핸들열쇠(platform, pageId) : null;
  if (페이지 && 아는페이지?.has(페이지)) return [페이지];
  return [...new Set([채널핸들열쇠(platform, handle) || 채널핸들열쇠(platform, url), 페이지].filter(Boolean))];
}

/** 우리 계정 목록에서 번호로 아는 페이스북 페이지 열쇠 모두(facebook:id:<번호>). */
const 아는페이지들 = (목록) => new Set([...new Set([...Object.keys(목록 || {}), ...Object.keys(계정대응)])]
  .flatMap((k) => 계정채널열쇠들(k, 목록?.[k], 목록)).filter((k) => k.startsWith('facebook:id:')));

/** 인스타 · 페북 게시물 주소 → 짧은 코드(De7LyoyCl0v) 또는 정규화한 주소 */
function postKeyOf(url) {
  const s = String(url || '').trim();
  if (!s) return null;
  const m = /instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/i.exec(s);
  if (m) return m[1];
  const base = s.toLowerCase().replace(/^https?:\/\/(www\.|m\.)?/, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
  // Facebook permalink.php?story_fbid=…&id=… 은 쿼리가 게시물을 가른다 — 식별 쿼리만 정렬해 남긴다(GB9)
  if (/^facebook\.com\//.test(base)) {
    let q = null;
    try { q = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).searchParams; } catch { /* 주소 아님 */ }
    const kept = q ? ['fbid', 'id', 'story_fbid'].filter((k) => q.get(k)).map((k) => `${k}=${q.get(k)}`) : [];
    if (kept.length) return `${base}?${kept.join('&')}`;
  }
  return base;
}

/**
 * DM 캠페인 목록 → { posts: Map<postKey, { keywords:Set, account, source }>, keywordsByAccount: Map<account, Set>, accountWords: Map<account, Set>, pageKeys: Set<아는 페이스북 페이지 열쇠>, accountWordsError }.
 * 읽는 곳: docs/마케팅/<편>/게시/<판>/원고.json(dm.keyword) + 같은 편 게시결과.json(판 주소 · 게시물ID),
 *          ~/SYNK_보안/sns-dm-publications/**\/*.status.json(있으면 keyword · url · media_id),
 *          docs/마케팅/댓글DM_계정낱말.json(Meta 자동화가 계정 전체 댓글에 거는 낱말 — 걸려 있는 동안만 accountWords에 든다).
 */
function loadDmCampaignIndex({ repoRoot = path.join(__dirname, '..', '..', '..'), publicationsDir = path.join(os.homedir(), 'SYNK_보안', 'sns-dm-publications'), accountWordsFile, accountsFile } = {}) {
  const posts = new Map();
  const keywordsByAccount = new Map();
  const add = (key, keyword, account, source) => {
    if (!key || !keyword) return;
    const e = posts.get(key) || { keywords: new Set(), account: account || null, source };
    e.keywords.add(String(keyword));
    posts.set(key, e);
    if (account) { const s = keywordsByAccount.get(account) || new Set(); s.add(String(keyword)); keywordsByAccount.set(account, s); }
  };
  const 마케팅 = path.join(repoRoot, 'docs', '마케팅');
  for (const 편 of 하위폴더(마케팅)) {
    const 게시 = path.join(마케팅, 편, '게시');
    const 판들 = 하위폴더(게시);
    if (!판들.length) continue;
    const 결과 = JSON읽기(path.join(게시, '게시결과.json'));
    const rows = Array.isArray(결과?.판) ? 결과.판 : [];
    for (const 판 of 판들) {
      const 원고 = JSON읽기(path.join(게시, 판, '원고.json'));
      const kw = 원고?.dm?.keyword;
      if (!kw) continue;
      const account = 원고.account || null;
      const 짝 = rows.filter((r) => r && (r.계정 === account || !account));
      for (const r of 짝) {
        add(postKeyOf(r.주소), kw, account, 'repo');
        if (r.게시물ID) add(String(r.게시물ID), kw, account, 'repo');
        if (r.원고ID) add(String(r.원고ID), kw, account, 'repo');
      }
      // 게시 전이라 주소가 없어도 계정 단위 키워드는 남긴다(답글 본문 키워드 금지용)
      if (!짝.length && account) { const s = keywordsByAccount.get(account) || new Set(); s.add(String(kw)); keywordsByAccount.set(account, s); }
    }
  }
  const 걸어보기 = (dir, depth = 0) => {
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of ents) {
      const p = path.join(dir, d.name);
      if (d.isDirectory() && depth < 4) 걸어보기(p, depth + 1);
      else if (d.isFile() && (d.name.endsWith('.status.json') || d.name.endsWith('.journal.json'))) {
        const j = JSON읽기(p);
        if (!j) continue;
        const kws = [j.keyword, ...(Array.isArray(j.keywords) ? j.keywords : []), j.dm?.keyword, j.campaign?.keyword].filter((x) => typeof x === 'string' && x);
        const keys = [j.url, j.post_url, j.postUrl, j.permalink, j.media_url, j.campaign?.post_url].map(postKeyOf).concat([j.media_id, j.ig_media_id, j.post_id, j.postId, j.shortcode].filter(Boolean).map(String));
        for (const kw of kws) for (const k of keys) add(k, kw, j.account || null, 'status');
      }
    }
  };
  if (publicationsDir) 걸어보기(publicationsDir);
  // 계정 낱말은 게시물을 가리지 않는다. 끝줄이 꺼진 뒤에도 이미 나간 캡션에는 낱말 줄이 남으므로 끝줄 켜짐이 아니라 자동화가 걸려 있는 동안을 따른다.
  // 낱말 파일의 계정열쇠(lab-instagram)는 우리 계정 목록의 열쇠다. 작업실 채널은 제 id(UUID)를 쓰므로 계정 목록의 플랫폼과 핸들로도 적어 둔다.
  const accountWords = new Map();
  let pageKeys = new Set();
  const 넣기 = (열쇠, ws) => { if (!열쇠) return; const s = accountWords.get(열쇠) || new Set(); for (const w of ws) s.add(w); accountWords.set(열쇠, s); };
  const 지정낱말 = accountWordsFile || process.env.SYNK_ACCOUNT_WORDS_FILE || null;
  const 낱말 = 계정낱말.읽기(지정낱말 || path.join(repoRoot, 'docs', '마케팅', '댓글DM_계정낱말.json'));
  // 작업실 채널은 채널 열쇠로만 이어지므로, 이어지지 않는 켜진 계정은 조용히 넘기지 않고 회차 보고에 남긴다(12-18 카본 핵심 A1).
  const 못이음 = [];
  // 파일이 틀려도 메타 자동화는 그대로 걸려 있다. 걸린 낱말을 알아볼 수 있는 줄은 계속 거르고, 까닭은 아래에서 남긴다.
  const 낱말줄 = 낱말.ok ? 낱말.rows : 낱말.걸린줄 || [];
  if (낱말줄.length) {
    const 목록글 = JSON읽기(accountsFile || path.join(repoRoot, 'docs', '마케팅', 'sns-계정.json'));
    const 계정목록 = 목록글 && typeof 목록글.accounts === 'object' && 목록글.accounts ? 목록글.accounts : {};
    pageKeys = 아는페이지들(계정목록);
    for (const r of 낱말줄) {
      // 줄에서 빠졌어도 같은 페이지에 이어진 계정이면 자동화가 답한다.
      for (const account of 계정낱말.페이지계정들(r.accountKeys)) {
        const ws = 계정낱말.계정낱말들([r], account);
        if (!ws.length) continue;
        넣기(account, ws);
        const 목록줄 = Object.hasOwn(계정목록, account) ? 계정목록[account] : null;
        const 채널열쇠들 = 계정채널열쇠들(account, 목록줄, 계정목록);
        for (const k of 채널열쇠들) 넣기(k, ws);
        if (!채널열쇠들.length || !목록줄?.platform) 못이음.push(account);
        const k = keywordsByAccount.get(account) || new Set();
        for (const w of ws) k.add(w);
        keywordsByAccount.set(account, k);
      }
    }
  }
  // 기본 자리의 파일이 없는 것만 평소 상태로 본다. 일부러 가리킨 파일이 없으면 설정 오류로 남긴다(12-18 아스트라 GA9).
  const 까닭 = !낱말.ok && 낱말.까닭 !== '파일 없음' ? 낱말.까닭
    : !낱말.ok && 지정낱말 ? '지정한 계정 낱말 파일이 없다(옵션이나 SYNK_ACCOUNT_WORDS_FILE)'
    : 못이음.length ? `계정 목록에서 채널(플랫폼과 핸들)로 잇지 못한 켜진 계정: ${[...new Set(못이음)].join(', ')}` : null;
  return { posts, keywordsByAccount, accountWords, pageKeys, accountWordsError: 까닭 };
}

/** 게시물 본문이 댓글 키워드 자동 DM을 안내할 때 따옴표·낫표 속 키워드를 뽑는다(저장소 파일이 없어도 SYNK-talk 이중 답글 방지). */
// 영어 「send」는 독자 행동(「if you send voice notes」)일 수 있어 발신자가 보내 준다는 표현만 본다(GA5)
const SENDER_SEND = String.raw`\bsend\s+(?:you|the|it|a|over|via|them)\b|\bwill\s+send\b|\bi(?:'|’)ll\s+send\b|\bsent\s+(?:you|via|to\s+your)\b`;
const DM_CAPTION_SIGNAL_RE = new RegExp(`(?:댓글|comment)[^\\n]{0,120}(?:DM|디엠|메시지|보내|드려|전달|자료|PDF|링크|${SENDER_SEND}|\\bmessage)|(?:DM|디엠|메시지)으로[^\\n]{0,40}(?:보내|드려|전달)|(?:\\bDM\\b|${SENDER_SEND}|\\bmessage\\b)[^\\n]{0,80}\\bcomment`, 'i');
const DM_CAPTION_KW_PATTERNS = [
  /댓글(?:에|로)?\s*[「『"“'‘\[]([^」』"”'’\]\n]{1,20})[」』"”'’\]]/g,
  // 닫는 따옴표 뒤 조사(을 · 를 · 이라고 · 라고)를 허용한다 — 「꼭 ‘PDF’를 남겨 주시면」(GA13)
  /[「『"“'‘]([^」』"”'’\n]{1,20})[」』"”'’]\s*(?:을|를|이라고|라고)?\s*(?:남기|남겨|적어|달아|쓰면|써\s*주|입력)/g,
  // 「‘PDF’를 댓글에 남기면」 · 「"PDF"를 댓글로」(GB4)
  /[「『"“'‘]([^」』"”'’\n]{1,20})[」』"”'’]\s*(?:을|를|이라고|라고)?\s*댓글(?:에|로)/g,
  // 영어 「Comment "PDF"」 · 「comment 'PDF'」 · 「comment with "PDF"」(GB4)
  /\bcomment\s+(?:with\s+|the\s+word\s+)?[「『"“'‘]([^」』"”'’\n]{1,20})[」』"”'’]/gi,
  // 따옴표 없는 안내(「댓글에 PDF 남겨 주시면」, GB10) — 짧은 낱말 하나만, 조사는 떼고 뽑는다
  /댓글(?:에|로)?\s+([A-Za-z0-9가-힣_-]{1,16}?)(?:이라고|라고|을|를)?\s*(?:남기|남겨|적어|달아|쓰면|써\s*주|입력)/g,
];
const DM_CAPTION_STOPWORDS = new Set(['중단', '댓글', '여기', '아래', '이거', '한번', '꼭', '바로']);
function extractCaptionDmKeywords(caption) {
  const s = String(caption || '');
  if (!s || !DM_CAPTION_SIGNAL_RE.test(s)) return [];
  const out = new Set();
  for (const re of DM_CAPTION_KW_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(s)) !== null) {
      const kw = String(m[1] || '').trim();
      if (kw && !DM_CAPTION_STOPWORDS.has(kw) && 글자수(kw) <= 16) out.add(kw);
    }
  }
  return [...out];
}

/** 이 댓글이 달린 게시물의 DM 키워드 목록 */
function dmKeywordsFor(row, dmIndex) {
  const out = new Set();
  if (dmIndex) {
    const keys = [postKeyOf(row?.post?.url || row?.url), row?.post?.postId, row?.post?.id, row?.nativePostId, row?.postId].filter(Boolean).map(String);
    for (const k of keys) for (const kw of dmIndex.posts.get(k)?.keywords || []) out.add(kw);
  }
  for (const kw of extractCaptionDmKeywords(row?.post?.text)) out.add(kw);
  return [...out];
}

/** 이 채널에 걸린 계정 낱말. account는 우리 계정열쇠 문자열이거나 작업실 채널의 { key, platform, handle, url, pageId }이다(작업실채널열쇠들). */
function accountWordsFor(dmIndex, account) {
  const out = new Set();
  const m = dmIndex?.accountWords;
  if (!m || !account) return out;
  const 채널열쇠들 = typeof account === 'string' ? [] : 작업실채널열쇠들(account, dmIndex.pageKeys);
  const 열쇠들 = typeof account === 'string' ? [account] : dmIndex.pageKeys?.has(채널열쇠들[0]) ? 채널열쇠들 : [account.key, ...채널열쇠들];
  for (const k of 열쇠들) for (const w of (k && m.get(k)) || []) out.add(w);
  return out;
}

/**
 * 키워드 일치 또는 짧은 키워드 단독 요청이면 SYNK-talk 소유(공개 답글 금지).
 * 그 채널에 걸린 계정 낱말이 든 댓글은 길이와 상관없이 DM 몫이다 — Meta 자동화가 DM과 공개 답글을 함께 단다.
 */
// 계정 낱말(메타 자동화가 계정 전체 댓글에 거는 낱말)이 든 댓글인가. 메타가 길이와 상관없이 낱말만 보고 답하므로 길이를 보지 않는다.
function isAccountWordComment(row, dmIndex, account) {
  const t = normalize(row?.text);
  if (!t) return false;
  return [...accountWordsFor(dmIndex, account)].some((w) => { const k = normalize(w); return 글자수(k) >= 2 && t.includes(k); });
}
// 게시물 캠페인 키워드(캡션의 DM 키워드)를 단 짧은 요청 댓글인가.
function isCampaignDmComment(row, dmIndex) {
  const t = normalize(row?.text);
  if (!t) return false;
  const kws = dmKeywordsFor(row, dmIndex);
  if (!kws.length) return false;
  return kws.some((kw) => {
    const k = normalize(kw);
    if (!k) return false;
    if (t === k) return true;
    // 짧은 댓글(키워드 + 몇 글자 — 「한줄 주세요」, "한줄!!")은 요청으로 본다
    return t.includes(k) && 글자수(t) <= 글자수(k) + 12;
  });
}
function isDmOwnedComment(row, dmIndex, account) {
  return isAccountWordComment(row, dmIndex, account) || isCampaignDmComment(row, dmIndex);
}

// ───────── 사전 분류 ─────────

/** 핸들 비교 열쇠 — 「_」 · 「.」은 남긴다(yuho_builds ≠ @yuhobuilds, GB11) */
const handleKey = (s) => String(s || '').normalize('NFKC').trim().toLowerCase().replace(/^@/, '');

function extractMentions(text) {
  return Array.from(String(text ?? '').matchAll(/(?:^|[^\p{L}\p{N}_.])@([A-Za-z0-9._]{1,64})(?![A-Za-z0-9._])/gu), m => m[1].replace(/\.+$/, ''));
}

function stripLeadingMention(text) {
  return String(text ?? '').replace(/^@[A-Za-z0-9._]{1,30}\s+/, '');
}

function isSelfComment(row, { channelHandles = [], officialHandles = [] } = {}) {
  if (row?.isOwnComment === true || row?.isAccountReply === true) return true;
  if (row?.sourceAccountId && row?.authorExternalId) {
    // 계정 id와 작성자 id가 둘 다 있으면 그것만 믿는다 — 다르면 핸들이 비슷해도 남의 댓글이다
    return String(row.sourceAccountId) === String(row.authorExternalId);
  }
  const handles = new Set([...channelHandles, ...officialHandles].map(handleKey).filter(Boolean));
  const who = [row?.authorExternalId, row?.author].filter(Boolean).map(handleKey);
  return who.some((w) => handles.has(w));
}

function alreadyAnswered(row, ledgerEntry) {
  if (row?.outboundSent === true || row?.alreadyAnswered === true) return true;
  if (Number(row?.externalReplyEvidence?.replyCount) > 0) return true;
  if (row?.replyPermission?.alreadyAnswered === true) return true;
  if (ledgerEntry && ['sending', 'sent', 'unknown', 'unknown_unresolved'].includes(ledgerEntry.status)) return true;
  return false;
}

/** 원장이 45일 뒤 지워져도 수신함 행 자체에 남은 처리 흔적(resolved · autoTriage)으로 다시 다루지 않는다(CC3) */
const TRIAGED_STATES = new Set(['auto_replied', 'needs_human', 'hold', 'ignored', 'dm_owned', 'spam_deleted', 'spam_suspect']);
function alreadyTriaged(row) {
  return row?.status === 'resolved' || TRIAGED_STATES.has(row?.autoTriage?.state);
}

/**
 * 사전 분류(순서 고정) → { action, reason, category?, urgent?, spamType?, reasonKo? }.
 * action: ignore | skip | escalate | delete_spam | hold_stale | candidate
 * 순서: 자기 댓글 → 이미 답함 → 이미 분류됨 → 강제 에스컬레이션(위험 댓글은 절대 지우지 않고 증거를 남긴다)
 *   → DM 소유(원댓글만 — 게시물이 요청한 키워드 「팔로워 늘리기」를 스팸으로 지우지 않는다, GB2) → 명백한 스팸 · 광고(대댓글 포함, delete_spam)
 *   → 일반 대댓글 → 빈 댓글 · 약한 스팸 신호 → 72시간 창.
 * ctx: { channelHandles, officialHandles, dmIndex, account({ key, platform, handle, url, pageId } 또는 계정열쇠 — 계정 낱말), ledgerEntry, now(ms), maxAgeHours, allowedLinks }
 */
function preFilterComment(row, ctx = {}) {
  if (isSelfComment(row, ctx)) return { action: 'ignore', reason: 'self_comment' };
  // Meta 대댓글에 함께 내려온 원댓글의 답장 이력은 이 대댓글의 처리 결과가 아니다.
  const metaChild = row?.parentExternalId && ['instagram', 'facebook'].includes(row.platform);
  const childAllowed = metaChild && ctx.allowChildReply === true;
  if (alreadyAnswered(metaChild ? { outboundSent: row.outboundSent } : row, ctx.ledgerEntry)) return { action: 'skip', reason: 'already_answered' };
  if (alreadyTriaged(row)) return { action: 'skip', reason: 'already_triaged' };
  // 위험 낱말은 스팸 · 대댓글 · DM 소유보다 먼저 본다(CB2) — 「한줄 안 와요 사기네」를 dm_owned로 숨기지 않고, 위험 댓글은 지우지 않는다.
  // 대댓글은 긴급일 때만 사람에게 올리고, 비긴급 위험 대댓글은 지우지도 답하지도 않는다(증거 보존).
  const hard = detectHardEscalation(row?.text);
  if (hard && (!row?.parentExternalId || hard.urgent === true)) return { action: 'escalate', category: hard.category, urgent: hard.urgent, reason: hard.reason };
  const text = String(row?.text ?? '');
  // 대댓글은 DM 소유가 아니다 — 원댓글만 DM 키워드를 본다(대댓글 스팸 삭제는 그대로)
  if (!hard && !row?.parentExternalId && isCampaignDmComment(row, ctx.dmIndex)) return { action: 'skip', reason: 'dm_owned' };
  // GE7 · GA10 — 수신함에서 잘린(contentTruncated) 댓글은 뒷부분의 질문 어미 · 위험 문맥을 모르므로 자동 삭제도 무시도 하지 않고 사람 확인으로 넘긴다
  if (row?.contentTruncated === true) return { action: 'hold_truncated', reason: 'content_truncated' };
  if (!hard) {
    const sp = classifySpam(text, { allowedLinks: ctx.allowedLinks || [] });
    if (sp.deletable) return { action: 'delete_spam', reason: `hard_spam:${sp.spamType}`, spamType: sp.spamType, reasonKo: sp.reasonKo };
  }
  // 계정 낱말은 길이를 보지 않고 낱말만 보므로, 잘린 댓글의 사람 확인과 명백한 스팸 삭제를 먼저 하고 그 뒤에 메타 몫으로 넘긴다(12-18 카본 A2).
  if (!hard && !row?.parentExternalId && isAccountWordComment(row, ctx.dmIndex, ctx.account ?? ctx.accountKey)) return { action: 'skip', reason: 'dm_owned' };
  if (row?.parentExternalId && (!childAllowed || hard)) return { action: 'skip', reason: 'nested_reply' };
  if (!text.trim() || classifySpam(text, { allowedLinks: ctx.allowedLinks || [] }).isSpam) return { action: 'ignore', reason: 'empty_or_spam' };
  const maxAgeHours = Number.isFinite(ctx.maxAgeHours) ? ctx.maxAgeHours : 72;
  // remoteCreatedAt 키가 있으면(값이 null · ''여도) 그것만 믿는다 — 가져온 시각(createdAt)으로 폴백하지 않는다(GB6)
  const rawAt = Object.prototype.hasOwnProperty.call(row || {}, 'remoteCreatedAt') ? row.remoteCreatedAt : row?.createdAt;
  const at = Date.parse(rawAt || '');
  const now = Number.isFinite(ctx.now) ? ctx.now : Date.now();
  // 미래 시각(5분 넘게 앞섬)도 믿지 않고 보류한다
  if (!Number.isFinite(at) || now - at > maxAgeHours * 3600_000 || at > now + 5 * 60_000) return { action: 'hold_stale', reason: 'older_than_window' };
  return { action: 'candidate', reason: 'ok' };
}

// ───────── 출력 품질 ─────────

const SLOP_PHRASES = [
  // KO
  '궁금한점있으시면언제든', '좋은의견감사합니다앞으로도', '정말훌륭한질문', '소중한의견감사', '앞으로도많은관심부탁', '따뜻한응원감사드립니다', '도움이되셨다니기쁩니다', '언제든지문의',
  // EN
  'thankyousomuchforyourwonderful', 'feelfreetoreachout', 'donthesitatetoreachout', 'greatquestion', 'wereheretohelp', 'weappreciateyourfeedback', 'asanai', 'iamanai', 'absolutelythrilled', 'delveinto',
  // MN
  'асуухзүйлбайвалхэзээч', 'үнэтэйсаналд', 'гайхалтайасуулт', 'сайханасуулт', 'тусламжхэрэгтэйбол',
  // JA
  '素晴らしい質問', '何かご不明な点がございましたら', 'お気軽にお問い合わせ', '貴重なご意見',
  // VI
  'câuhỏituyệtvời', 'đừngngầnngạiliênhệ', 'nếubạncóbấtkỳcâuhỏinào',
  // ES
  'excelentepregunta', 'nodudesencontactarnos', 'sitienesalgunapregunta', 'graciasportuvaliosocomentario',
  // PT
  'ótimapergunta', 'nãohesiteementraremcontato', 'setiveralgumadúvida', 'obrigadopeloseuvaliosocomentário',
  // ZH-Hans
  '好问题', '如果您有任何问题', '请随时联系', '感谢您的宝贵意见', '很高兴能帮到您',
  // ZH-Hant
  '好問題', '如果您有任何問題', '請隨時聯繫', '歡迎隨時聯絡', '感謝您的寶貴意見', '很高興能幫到您',
  // UZ(라틴 · 키릴)
  'ajoyibsavol', "savollaringizbo'lsa", 'ikkilanmasdanmurojaat', 'qimmatlifikringiz', 'ажойибсавол', 'саволларингизбўлса', 'иккиланмасдан', 'қимматлификрингиз',
  // NE
  'उत्कृष्टप्रश्न', 'राम्रोप्रश्न', 'कुनैप्रश्नभएमा', 'निःसंकोचसम्पर्क', 'तपाईंकोबहुमूल्यप्रतिक्रिया',
  // KM
  'សំណួរល្អណាស់', 'ប្រសិនបើអ្នកមានសំណួរ', 'សូមកុំស្ទាក់ស្ទើរ', 'អរគុណសម្រាប់មតិដ៏មានតម្លៃ',
  // SI
  'විශිෂ්ටප්‍රශ්නයක්', 'හොඳප්‍රශ්නයක්', 'ඔබටකිසියම්ප්‍රශ්නයක්ඇත්නම්', 'නොපැකිලවඅප', 'ඔබේවටිනාප්‍රතිචාර',
  // MY
  'ကောင်းမွန်သောမေးခွန်း', 'မေးခွန်းရှိပါကအချိန်မရွေး', 'အချိန်မရွေးဆက်သွယ်', 'တန်ဖိုးရှိသောအကြံပြုချက်',
  // RU
  'отличныйвопрос', 'прекрасныйвопрос', 'еслиувасестьвопросы', 'нестесняйтесьобращаться', 'спасибозавашценный', 'всегдарадыпомочь',
  // TH
  'คำถามที่ยอดเยี่ยม', 'คำถามที่ดีมาก', 'หากมีคำถามเพิ่มเติม', 'อย่าลังเลที่จะติดต่อ', 'ขอบคุณสำหรับความคิดเห็นอันมีค่า',
  // ID
  'pertanyaanyangbagus', 'pertanyaanyangsangatbagus', 'jangansungkanuntukmenghubungi', 'jikaadapertanyaan', 'terimakasihatasmasukananda',
  // HI(데바나가리 · 힌글리시)
  'बेहतरीनसवाल', 'बहुतअच्छासवाल', 'अगरआपकाकोईसवाल', 'बेझिझकसंपर्क', 'आपकीबहुमूल्यप्रतिक्रिया', 'bahutacchasawal',
  // KK
  'тамашасұрақ', 'кереметсұрақ', 'сұрақтарыңызболса', 'құндыпікіріңізгерахмет',
  // KY
  'сонунсуроо', 'эңсонунсуроо', 'суроолоруңузболсо', 'баалуупикириңиз',
  // FIL
  'magandangtanong', 'napakagandangtanong', 'huwagmagatubiling', 'kungmayroonkangkatanungan', 'salamatsainyongmahalaga',
  // MS
  'soalanyangbagus', 'soalanyangsangatbaik', 'jangansegan', 'sebarangsoalan', 'terimakasihatasmaklumbalas',
].map(normalize);

// 10개 문자체계(2026-12-08) — 첫 매치만 센다(한자는 kana보다 뒤라 가나 섞인 일본어도 kana · han으로 함께 셈)
const SCRIPT = {
  hangul: /[\p{Script=Hangul}]/u, cyrillic: /[\p{Script=Cyrillic}]/u, latin: /[\p{Script=Latin}]/u,
  kana: /[\p{Script=Hiragana}\p{Script=Katakana}]/u, han: /[\p{Script=Han}]/u,
  devanagari: /[\p{Script=Devanagari}]/u, khmer: /[\p{Script=Khmer}]/u, sinhala: /[\p{Script=Sinhala}]/u,
  myanmar: /[\p{Script=Myanmar}]/u, thai: /[\p{Script=Thai}]/u,
};
const SCRIPT_KEYS = Object.keys(SCRIPT);
const LANG_SCRIPTS = {
  ko: ['hangul'],
  mn: ['cyrillic'], ru: ['cyrillic'], kk: ['cyrillic'], ky: ['cyrillic'],
  uz: ['latin', 'cyrillic'], // 우즈베크어는 라틴 · 키릴 병용
  ja: ['kana', 'han'],
  'zh-Hant': ['han'], 'zh-Hans': ['han'], zh: ['han'],
  ne: ['devanagari'], hi: ['devanagari'],
  km: ['khmer'], si: ['sinhala'], my: ['myanmar'], th: ['thai'],
  en: ['latin'], vi: ['latin'], es: ['latin'], 'pt-BR': ['latin'], pt: ['latin'], id: ['latin'], ms: ['latin'], fil: ['latin'], tl: ['latin'],
};
// 고유 문자가 하나도 없으면 어긋남으로 보는 언어 → 그 문자(시청자가 ko · latin으로 썼고 페르소나가 그 답글 언어를 허용하면 예외)
const NATIVE_SCRIPT = { ne: 'devanagari', hi: 'devanagari', km: 'khmer', si: 'sinhala', my: 'myanmar', th: 'thai', ru: 'cyrillic', kk: 'cyrillic', ky: 'cyrillic' };
function scriptCounts(text) {
  const c = { letters: 0 };
  for (const k of SCRIPT_KEYS) c[k] = 0;
  for (const ch of String(text ?? '')) {
    if (!/\p{L}/u.test(ch)) continue;
    // 공통 · 상속 문자(우즈베크 「ʻ」, 장음 「ー」 같은 수식 문자)는 어느 언어의 글자로도 세지 않는다
    if (/[\p{Script=Common}\p{Script=Inherited}]/u.test(ch)) continue;
    c.letters += 1;
    for (const k of SCRIPT_KEYS) if (SCRIPT[k].test(ch)) { c[k] += 1; break; }
  }
  return c;
}

/**
 * 한글 말고 다른 문자체계 글자가 한 자라도 있으면 true — 「감사합니다 선생님 사랑해요 почём курс」처럼 한글이 많아도
 * 다른 언어가 섞인 댓글은 독립 한국어 번역을 반드시 거친다(guessLanguage는 최다 문자체계만 본다).
 */
function hasNonHangulLetters(text) {
  const c = scriptCounts(text);
  return c.letters - c.hangul > 0;
}

const GUESS_OF = { hangul: 'ko', cyrillic: 'mn', kana: 'ja', han: 'zh', latin: 'latin', devanagari: 'devanagari', khmer: 'khmer', sinhala: 'sinhala', myanmar: 'myanmar', thai: 'thai' };
/**
 * 댓글의 대략 언어(문자체계로만) — ko · mn(키릴 전체, 기존 계약) · ja · zh(가나 없는 한자) · latin · devanagari · khmer · sinhala · myanmar · thai · other.
 * 'ko'만 독립 번역을 건너뛴다(생성.js) — 나머지 반환값은 모두 독립 한국어 번역을 거친다.
 */
function guessLanguage(text) {
  const c = scriptCounts(text);
  if (!c.letters) return null;
  // 아랍 · 히브리 · 그리스 · 벵골 · 타밀 문자처럼 10개 문자체계 밖이면 'other' — 미지원 언어는 fail-closed(GB7)
  const known = SCRIPT_KEYS.reduce((n, k) => n + c[k], 0);
  if (known === 0) return 'other';
  const top = [...SCRIPT_KEYS].sort((a, b) => c[b] - c[a])[0];
  // 섞인 글(「SYNK شكرا جزيلا」)에서 체계 밖 글자가 가장 많으면 'other'
  const other = c.letters - known;
  if (other > 0 && other >= c[top]) return 'other';
  // 한자 · 가나: 가나가 한 글자라도 있으면 일본어, 없으면 중국어
  if (top === 'kana' || top === 'han') return c.kana > 0 ? 'ja' : 'zh';
  return GUESS_OF[top];
}

// 번체 · 간체 배타 글자 짝(간체 · 번체 순서로 두 글자씩) — 한쪽 체계에서만 쓰는 일상 빈출 꼴만 넣는다(GA4 · GB9).
// 「发」는 번체에서 쓰지 않는 간체 전용 글자다(번체는 發 · 髮, GA8).
// 번체 문서에서도 정자로 쓰는 겸용자(里 · 面 · 干 · 后 · 只 · 复 · 松 · 余 · 台 · 累 · 准 · 云 · 咸 · 着 · 几 · 系 …)는 간체 표에 넣지 않는다.
const 번간짝 = [
  '们們这這说說为為会會时時国國来來对對经經学學点點机機实實动動让讓认認样樣给給进進过過还還么麼个個从從应應开開爱愛乐樂车車东東门門谢謝欢歡请請帮幫没沒问問题題见見习習语語韩韓词詞读讀听聽写寫练練记記错錯',
  '难難简簡单單试試频頻视視网網页頁评評论論赞讚转轉传傳课課师師体體验驗选選择擇决決条條标標备備继繼续續确確际際边邊头頭长長轻輕远遠满滿够夠绝絕总總结結构構图圖画畫书書笔筆纸紙张張声聲调調类類组組处處办辦',
  '规規则則无無双雙专專业業产產质質数數据據报報导導闻聞广廣场場馆館飞飛桥橋楼樓层層顶頂墙牆灯燈钟鐘镜鏡饭飯汤湯饼餅盐鹽鱼魚鸡雞鸟鳥猫貓风風电電话話号號码碼买買卖賣钱錢块塊费費价價优優联聯邮郵节節热熱气氣',
  '红紅黄黃蓝藍绿綠银銀铁鐵宝寶线線战戰争爭胜勝败敗输輸赢贏奖獎励勵责責骂罵叹嘆惊驚担擔忧憂烦煩梦夢忆憶怀懷愿願离離归歸达達临臨终終毕畢尽盡极極变變换換迁遷运運装裝储儲隐隱显顯摆擺设設挂掛贴貼盖蓋烧燒冻凍',
  '湿濕脏髒旧舊坏壞穷窮贵貴懒懶聪聰稳穩乱亂紧緊宽寬浅淺浓濃护護卫衛举舉牵牽挤擠压壓补補伤傷残殘断斷击擊迈邁驻駐废廢弃棄仅僅独獨众眾亲親属屬儿兒爷爺妈媽妇婦养養训訓询詢讲講谈談议議译譯编編删刪减減计計测測',
  '称稱审審证證执執严嚴细細丽麗帅帥厉厲吗嗎闭閉间間关關观觀现現当當谁誰种種觉覺汉漢华華乡鄉岁歲级級员員园園厅廳厂廠医醫药藥刚剛历歷虽雖该該杂雜惯慣礼禮亚亞欧歐罗羅马馬尔爾兰蘭宁寧静靜饿餓饱飽饺餃鸭鴨猪豬',
  '虾蝦苹蘋带帶恋戀孙孫脸臉脚腳戏戲剧劇获獲汇匯发發',
].join('');
// 번체 전용(대응 간체가 겸용자라 짝으로 못 넣는 꼴) — 간체 문서에는 나오지 않는다
const 번체만 = '後裡裏隻髮復複臺鬆麵幹範係製誌鬥醜葉穀幾準雲鹹餘闆曆臟衝傑蔔薑捨採鬱禦慾劃彙鍊';
const SIMP_CHARS = new Set([...번간짝].filter((_, i) => i % 2 === 0));
const TRAD_CHARS = new Set([...[...번간짝].filter((_, i) => i % 2 === 1), ...번체만]);
function 번간수(text) {
  let simp = 0, trad = 0;
  for (const ch of String(text ?? '')) { if (SIMP_CHARS.has(ch)) simp += 1; else if (TRAD_CHARS.has(ch)) trad += 1; }
  return { simp, trad };
}
// LANG_SCRIPTS · NATIVE_SCRIPT를 languageKey 기준으로도 찾는다(tl → fil, zh-TW → zh-Hant, pt → pt-BR 별칭 답글 언어)
const 언어표찾기 = (table, lang) => {
  if (!lang) return undefined;
  if (table[lang]) return table[lang];
  const k = languageKey(lang);
  const hit = Object.keys(table).find((x) => languageKey(x) === k);
  return hit ? table[hit] : undefined;
};

// 따옴표 · 낫표 안의 짧은 인용(30자 이하) — LAB 페르소나가 시청자에게 알려 주는 한국어 낱말(「감사합니다」 · “안녕하세요”)
const 인용_RE = /[「『“"‘'«]([^」』”"’'»\n]{1,30})[」』”"’'»]/g;
/** 인용 조각 안의 한글 글자만 지운다 — 인용 속 현지어(「감사합니다 = 謝謝」의 謝謝)와 따옴표 밖 한글은 그대로 남겨 비율에 넣는다(GA3 · GA9) */
const 한글인용빼기 = (text) => String(text ?? '').replace(인용_RE, (m) => m.replace(/\p{Script=Hangul}+/gu, ''));

function scriptMismatch(reply, { persona, replyLanguage, commentText }) {
  const lang = replyLanguage || persona?.language;
  const lk = languageKey(lang);
  const c0 = scriptCounts(reply);
  if (!c0.letters) return false;
  const want = new Set(언어표찾기(LANG_SCRIPTS, lang) || []);
  // 시청자가 한국어 · 영어로 썼고 그 언어가 이 페르소나의 답글 언어면 그 문자도 허용(replyLanguageRule)
  const commentLang = guessLanguage(commentText);
  const replyLangs = (persona?.replyLanguages || [persona?.language]).map(languageKey);
  const 한국어허용 = commentLang === 'ko' && replyLangs.includes('ko');
  const 영어허용 = commentLang === 'latin' && replyLangs.includes('en');
  if (한국어허용) want.add('hangul');
  if (영어허용) want.add('latin');
  if (!want.size) return false;
  // LAB 한국어 교육 페르소나(답글 언어가 한국어가 아님)는 시청자에게 한국어 낱말을 인용해 준다(「谢谢！「감사합니다」」) —
  // 따옴표 · 낫표 안의 한글 인용만 빼고 비율을 잰다. 따옴표 밖 한글은 그대로 분모에 든다(「고마워요! 「謝」는 …」는 어긋남, GA3).
  const labNonKo = String(persona?.id || '').startsWith('lab-') && lk !== 'ko' && !want.has('hangul');
  const c = labNonKo ? scriptCounts(한글인용빼기(reply)) : c0;
  // 인용을 빼고 나니 글자가 없다 — 한국어 인용만 있는 답글은 어긋남
  if (c.letters === 0) return true;
  const good = [...want].reduce((n, k) => n + c[k], 0);
  if (good / c.letters < 0.5) return true;
  // 몽골 채널: 키릴 몽골어가 하나도 없으면(영문 장문 · 한국어만) 어긋남 — 시청자가 한국어 · 영어로 쓴 경우 제외
  if (persona?.language === 'mn' && (lk === 'mn' || !lang) && c.cyrillic === 0 && !['ko', 'latin'].includes(commentLang)) return true;
  // 키릴 몽골어로 쓴 댓글에는 replyLanguage를 뭐라고 적었든 키릴 몽골어로 답한다(GB6)
  if (persona?.language === 'mn' && commentLang === 'mn' && c.cyrillic === 0) return true;
  // 일본 채널에 한글만
  if (persona?.language === 'ja' && c.kana + c.han === 0) return true;
  // 중국어(번체 · 간체): 한자가 없거나 일본어 가나가 섞이면 어긋남
  if ((lk === 'zh-hant' || lk === 'zh-hans' || lk === 'zh') && (c.han === 0 || c.kana > 0)) return true;
  // 번체 페르소나에 간체 전용 글자가 한 자라도, 간체 페르소나에 번체 전용 글자가 한 자라도 섞이면 어긋남(GA4)
  if (lk === 'zh-hant' || lk === 'zh-hans') {
    const { simp, trad } = 번간수(reply);
    if (lk === 'zh-hant' && simp > 0) return true;
    if (lk === 'zh-hans' && trad > 0) return true;
  }
  // 우즈베크어: 라틴 · 키릴 둘 다 없으면 어긋남
  if (lk === 'uz' && c.latin + c.cyrillic === 0) return true;
  // 데바나가리(ne · hi) · 크메르 · 싱할라 · 버마 · 태국 · 키릴(ru · kk · ky): 고유 문자가 하나도 없으면 어긋남
  const native = 언어표찾기(NATIVE_SCRIPT, lang);
  if (native && c[native] === 0 && !한국어허용 && !영어허용) return true;
  return false;
}

function trigrams(s) { const t = normalize(s); const out = new Set(); for (let i = 0; i + 3 <= t.length; i += 1) out.add(t.slice(i, i + 3)); return out; }
function jaccard(a, b) { const A = trigrams(a), B = trigrams(b); if (!A.size || !B.size) return 0; let n = 0; for (const x of A) if (B.has(x)) n += 1; return n / (A.size + B.size - n); }
function tooSimilar(reply, recent = [], threshold = 0.65) {
  const r = normalize(reply);
  for (const prev of recent.slice(0, 10)) {
    const p = normalize(prev);
    if (!p) continue;
    if (글자수(r) <= 15 || 글자수(p) <= 15) { if (r === p) return true; continue; }
    if (jaccard(reply, prev) >= threshold) return true;
  }
  return false;
}

/** 주소 비교 열쇠 — new URL로 풀어 「..」 · 「.」 경로를 해소한 뒤(GB3) 호스트(www. 뗌) + 경로 + 쿼리를 소문자로. 못 풀면 null */
const 링크정규 = (u) => {
  const raw = String(u ?? '').trim().replace(/[),.!?。]+$/, '');
  if (!raw) return null;
  let p;
  try { p = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  // host는 비기본 포트(:8443)를 남기고 기본 포트(80 · 443)는 URL 표준대로 뺀다 — 포트만 바꾼 주소를 허용하지 않는다(GA3)
  const host = p.host.toLowerCase().replace(/^www\./, '');
  return `${host}${p.pathname}${p.search}`.toLowerCase().replace(/\/+$/, '');
};
function linkAllowed(url, allowed = []) {
  const u = 링크정규(url);
  if (!u) return false;
  // 뿌리 주소(synk.im)는 그 주소만, 경로가 있는 항목(synk.im/studio/fit)은 그 아래까지 — 지어낸 하위 경로를 막는다
  return allowed.some((a) => { const x = 링크정규(a); if (!x) return false; return u === x || (x.includes('/') && u.startsWith(`${x}/`)); });
}

// 숫자: 아라비아 숫자 + 데바나가리 · 크메르 · 버마 · 태국 숫자(답글이 현지 숫자로 금액을 쓸 수 있다)
const 숫 = '0-9०-९០-៩၀-၉๐-๙෦-෯';
// 숫자 뒤 단위 — 긴 표기를 앞에 둔다(「500рублей」가 「500руб」으로 잘려 사실 금액과 어긋나지 않게)
const MONEY_UNITS = [
  // 기존(ko · en · mn · ja · vi · es · pt)
  String.raw`만\s*원`, String.raw`천\s*원`, '원', '만원', 'won', 'krw', '₩', String.raw`(?:au|a|nz|ca|c|sg|s|hk|us|mx)\$`, String.raw`\$`, 'usd', 'dollars?', 'төгрөг', '₮', '円', 'yen', 'đồng', 'vnd', 'pesos?', 'mxn', String.raw`r\$`, 'reais', 'brl',
  // zh · uz · ne · hi · km · si · my · th · id · kk · ky · ru · fil · ms
  '新台币', '新台幣', '台币', '台幣', '人民币', '人民幣', '美元', '美金', '元(?!素|旦|宵)', '块', '塊', 'nt\\$', 'twd', 'cny', 'rmb',
  `so${어}m`, 'сўм', 'сум', 'uzs',
  'रुपैयाँ', 'रुपैयां', 'रुपये', 'रुपया', 'रुपए', String.raw`रू\.?`, String.raw`रु\.?`, 'npr', 'rupees?', 'inr', '₹',
  'រៀល', '៛', 'ដុល្លារ', 'khr', 'රුපියල්', String.raw`රු\.?`, 'lkr', 'ကျပ်', 'ဒေါ်လာ', 'mmk', 'บาท', '฿', 'thb',
  'rupiah', 'idr', 'тенге', 'теңге', '₸', 'kzt', String.raw`тг\.?`, 'сомов', 'сома', 'сому', 'сом', 'сумов', 'сума', 'рублей', 'рубля', 'рубль', String.raw`руб\.?`, '₽', 'rub',
  'долларов', 'доллара', 'доллар', 'piso', '₱', 'php', 'ringgit', 'myr',
  // 한국어 역번역의 통화 이름(1,500루블 · 500바트 · 5,000원 ↔ 5,000 won, GB4 · GB8) — 긴 이름을 앞에
  // 지역 달러(호주 · 캐나다 · 뉴질랜드 · 홍콩 · 싱가포르 · 대만)는 단독 「달러」보다 앞에(GA7). 베트남 동은 「베트남 동」만 — 단독 「동」(2동 · 101동 건물 번호)은 VND_RE에서 큰 금액만(GA11)
  String.raw`호주\s*달러`, String.raw`캐나다\s*달러`, String.raw`뉴질랜드\s*달러`, String.raw`홍콩\s*달러`, String.raw`싱가포르\s*달러`, String.raw`대만\s*달러`, String.raw`미국\s*달러`, String.raw`베트남\s*동`,
  '루피아', '투그릭', '달러', '루블', '바트', '페소', '링깃', '루피', '텡게', '위안', '헤알', '레알', '리엘', '엔', '숨', '솜', '짯',
  // 키르기스 솜 약어 KGS는 대문자만 금액으로 본다(소문자 「5 kgs」는 킬로그램) — KGS_RE에서 따로 검사
].map((u) => u.normalize('NFKC'));
// 숫자와 단위 사이에 끼는 배수사(5万元 · 3千块 · 5 мың теңге · 100 ming soʻm · 5 हज़ार रुपये · 5 แสน บาท · 3 သိန်း ကျပ်)
const MONEY_MULTIPLIERS = [
  '万', '萬', '千', '百', '亿', '億', 'ribu', 'rb', 'juta', 'jt', 'мың', 'миң', 'ming', String.raw`тыс\.?`, 'тысяч[иа]?',
  'हज़ार', 'हजार', 'लाख', 'lakhs?', 'crores?', 'แสน', 'หมื่น', 'พัน', 'ล้าน', 'သိန်း', 'သောင်း', 'ထောင်',
].map((u) => u.normalize('NFKC'));
// 단위 없이 배수사만으로 금액인 표기(인도네시아 · 말레이 「50 ribu」 · 「50rb」 · 「50 juta」 · 「50jt」)
const MONEY_STANDALONE_MULT = '(?:ribu|rb|juta|jt)';
// 금액 앞 기호 · 약어(NT$ 299 · Rp 50.000 · RM 49 · Rs. 500 · रू 500 · රු. 500 · ₹499 · ฿299 · ₽990 · ₸5000 · ₱500 · ៛4000)
// 숫자 앞 ISO 통화 코드(THB 500 · USD 50 · RUB 1 500, GB4)도 금액 앞 표기로 본다
const ISO_CODES = 'krw|usd|jpy|eur|gbp|aud|nzd|cad|hkd|sgd|mnt|vnd|mxn|brl|twd|cny|rmb|uzs|npr|inr|khr|lkr|mmk|thb|idr|kzt|kgs|rub|php|myr|pyg';
// 지역 달러(A$ · CA$ · NZ$ · HK$ · S$ · NT$ · US$ · MX$ · R$)는 단독 $보다 앞에 두고, 단독 $는 앞이 영문자가 아닐 때만(「A$ 50」이 「$ 50」으로 잘려 usd가 되지 않게, GA7)
// ISO 코드 + $(CAD$50 · AUD$50 · USD$50)도 금액 앞 표기(GA5)
const MONEY_PREFIX = String.raw`(?:\b(?:aud|cad|nzd|hkd|sgd|twd|usd|mxn|brl)\$|\b(?:au|a|nz|ca|c|sg|s|hk|tw|nt|us|mx|r)\$|\brp\.?|\brm|\brs\.?|\b(?:${ISO_CODES})(?![a-z])|रू\.?|रु\.?|රු\.?|(?<![A-Za-z])\$|[₩₮¥€₹₱฿₽₸៛])`;
const 금액끝 = '(?![a-zа-яёўқғҳ])';
const 배수 = `(?:(?:${MONEY_MULTIPLIERS.join('|')})\\s*)?`;
// 금액 숫자 — 공백 · NBSP · 쉼표 · 점 천 단위 묶음(1 500 · 10 000 · 290,000 · 50.000)을 통째로 잡고, 앞에 숫자가 없을 때만 시작한다
// (「1 500 рублей」가 「500 рублей」로 잘려 검증된 금액과 같아 보이지 않게, GB4)
// 인도식 자릿수(12,50,000)를 맨 앞에 두고, 모든 꼴 끝에 「뒤에 구분자 + 숫자가 이어지지 않음」을 걸어 다중 구분자 숫자를 중간에서 자르지 않는다(「₹12,50,000」 → 「₹12,50」 절단 방지, GA6 · GA14)
const 금액수 = `(?<![${숫}])(?:[${숫}]{1,2}(?:,[${숫}]{2})*,[${숫}]{3}(?:\\.[${숫}]+)?(?![,.\\u00A0][${숫}])|[${숫}]{1,3}(?:[ ,.\\u00A0\\u202F][${숫}]{3})+(?![${숫}])(?:[.,][${숫}]{1,2}(?![${숫}]))?(?![,.\\u00A0][${숫}])|[${숫}]+(?:[.,][${숫}]+)?(?![,.\\u00A0][${숫}]))`;
const MONEY_RE = new RegExp([
  `${금액수}\\s*${배수}(?:${MONEY_UNITS.join('|')})${금액끝}`,
  `${금액수}\\s*${MONEY_STANDALONE_MULT}${금액끝}`,
  `${MONEY_PREFIX}\\s*${금액수}(?:\\s*(?:${MONEY_MULTIPLIERS.join('|')})${금액끝})?`,
].join('|'), 'gi');
// 대문자 KGS만 키르기스 솜으로 본다(대소문자 구분 — 「500 KGS」 · 「KGS 500」은 금액, 「5 kgs」는 무게)
// 한국어 단독 「동」은 1,000 이상 금액(50,000동 · 50.000동(GA7) · 50 000동(R4 GA13) · 10000동 · 5만동)만 베트남 동으로 본다 — 2동 · 101동(건물 번호)은 금액이 아니다(GA11)
const VND_RE = /(?<![0-9])(?:[1-9][0-9]{3,}|[1-9][0-9]{0,2}(?:[ ,. ][0-9]{3})+|[1-9][0-9]*\s*[만천])\s*동/g;
const KGS_RE = new RegExp(`${금액수}\\s*KGS(?![A-Za-z])|(?<![A-Za-z])KGS\\s*${금액수}`, 'g');
// 「PHP 8.4」 · 「PHP 8.3.1」처럼 소수 한 자리 버전 꼴은 프로그래밍 언어 버전이다(PHP 500 · PHP 1,200 · PHP 99.50은 금액, GA10)
const PHP_VERSION_RE = /^php\s*\d{1,2}\.\d(?:\.\d+)?$/i;
const DISCOUNT_RE = new RegExp([
  String.raw`할인|무료로\s*(해|드|만들)|공짜로|discount|%\s*off|free\s*of\s*charge|for\s*free|хямдрал|үнэгүй|割引|無料で|giảm\s*giá|miễn\s*phí|descuento|gratis|desconto|grátis`,
  // zh
  '折扣', String.raw`打[一二三四五六七八九\d.]*折`, '优惠', '優惠', '半价', '半價', String.raw`免[费費]\s*(?:送|给|給|帮|幫|提供|做)`,
  // ru · kk · ky · uz
  'скидк', String.raw`бесплатно\s*(?:сдела|отправ|дам|дади|пришл|получ)`, `${키앞}даром${키뒤}`, 'жеңілдік', String.raw`тегін\s*(?:жаса|бер|жібер)`, 'арзандат', String.raw`акысыз\s*(?:жаса|бер|жөнөт)`,
  String.raw`\bchegirma`, 'чегирма', String.raw`\bbepul\s*(?:qilib|beraman|beramiz|yubor)`, String.raw`бепул\s*(?:қилиб|бераман|берамиз|юбор)`,
  // ne · hi
  'डिस्काउन्ट', 'डिस्काउंट', String.raw`छुट\s*(?:दिन|पाउनु|दिन्छौं)`, 'सित्तैमा', String.raw`निःशुल्क\s*(?:दिन|बनाइ)`, String.raw`छूट\s*(?:मिलेगी|देंगे|दूंगा|दूँगा)`, String.raw`मु(?:फ़्|फ्)त\s*में`, String.raw`फ्री\s*में`, String.raw`\bfree\s*(?:mein|me)\b`, String.raw`\bmuft\b`,
  // km · si · my · th
  'បញ្ចុះតម្លៃ', 'ឥតគិតថ្លៃ', 'වට්ටම', 'නොමිලේ', 'လျှော့စျေး', 'လျှော့ဈေး', 'အခမဲ့', 'ส่วนลด', 'ลดราคา', 'ฟรี',
  // id · ms · fil
  String.raw`\bdiskon\b`, String.raw`\bdiskaun\b`, String.raw`\bpotongan\s*harga\b`, String.raw`\bdiskwento\b`, String.raw`\blibre\s*(?:na|lang)\b`, String.raw`\bwalang\s*bayad\b`,
].map((p) => p.normalize('NFKC')).join('|'), 'i');
// 말레이어 「percuma」는 「무료」지만 인도네시아어에서는 「헛되다」 — 답글 언어가 id일 때만 단독 낱말을 면제한다
const PERCUMA_RE = /\bpercuma\b/i;
const DATE_PROMISE_RE = new RegExp([
  String.raw`\d{1,2}\s*월\s*\d{1,2}\s*일|내일까지|모레(?:까지|에|는)?|다음\s*주(에|까지)|이번\s*주(에|까지)|tomorrow|next\s*week|by\s*(monday|tuesday|wednesday|thursday|friday|saturday|sunday)|маргааш|ирэх\s*долоо\s*хоног|明日|来週|ngày\s*mai|tuần\s*sau|mañana|la\s*próxima\s*semana|amanhã|semana\s*que\s*vem`,
  // zh
  '明天', '后天', '後天', '下周', '下週', '下星期', '下禮拜', '下礼拜',
  // ru · kk · ky · uz(「завтрак」 아침밥 오탐 방지)
  `${키앞}завтра${키뒤}`, String.raw`на\s*следующей\s*неделе`, 'ертең', String.raw`келесі\s*апта`, 'эртең', String.raw`(?:кийинки|келерки)\s*жума`, String.raw`\bertaga\b`, String.raw`\bkeyingi\s*hafta`, 'эртага', String.raw`кейинги\s*ҳафта`,
  // ne · hi
  'भोलि', String.raw`अर्को\s*हप्ता`, String.raw`कल\s*तक`, String.raw`अगले\s*(?:हफ्ते|हफ़्ते|सप्ताह)`, String.raw`\bkal\s*tak\b`, String.raw`\bagle\s*hafte\b`,
  // km · si · my · th
  'ថ្ងៃស្អែក', 'ស្អែក', String.raw`សប្[តដ]ាហ៍ក្រោយ`, 'හෙට', String.raw`ලබන\s*සතියේ`, 'မနက်ဖြန်', 'နောက်အပတ်', 'နောက်တစ်ပတ်', 'พรุ่งนี้', 'สัปดาห์หน้า', 'อาทิตย์หน้า',
  // id · ms · fil
  String.raw`\bbesok\b`, String.raw`\besok\b`, String.raw`\bminggu\s*depan\b`, String.raw`\bminggu\s*hadapan\b`, // 「bukas」(내일 · 열려 있다)는 명사 예외 없이 모두 날짜 약속으로 본다 — 「Bukas ang opisina ay magpo-post…」 우회를 막고, 「bukas ang pinto」 보류는 승인된 동음이의어 한계(R4 GA15)
  String.raw`\bbukas\b`, String.raw`\bsa\s*susunod\s*na\s*linggo\b`,
].map((p) => p.normalize('NFKC')).join('|'), 'gi');
// 통화 표기 → 표준 열쇠(긴 표기 · 겹치는 표기를 앞에: NT$ · R$ → $, 人民币 · 美元 → 元, 루피아 → 루피, रुपैयाँ → रु)
// 루피(rupee) · 페소(peso)는 한국어 역번역에서 나라를 가를 수 없어 묶음 열쇠로 두고 비교 때 같은 묶음의 나라 코드와 맞춘다
const 통화표 = [
  // 지역 달러는 단독 $ · 달러(usd)보다 앞에 — A$ 50 · 호주 달러 50 → 50aud, 50 USD → 50usd(GA7)
  [/(?<![a-z])(?:nt|tw)\$|新台[币幣]|台[币幣]|twd|대만\s*달러/, 'twd'],
  [/(?<![a-z])r\$|reais|brl|헤알|레알/, 'brl'],
  [/(?<![a-z])au?\$|(?<![a-z])aud(?![a-z])|호주\s*달러|australian\s*dollars?/, 'aud'],
  [/(?<![a-z])ca?\$|(?<![a-z])cad(?![a-z])|캐나다\s*달러|canadian\s*dollars?/, 'cad'],
  [/(?<![a-z])nz\$|(?<![a-z])nzd(?![a-z])|뉴질랜드\s*달러/, 'nzd'],
  [/(?<![a-z])hk\$|(?<![a-z])hkd(?![a-z])|홍콩\s*달러|港[币幣元]/, 'hkd'],
  [/(?<![a-z])sg?\$|(?<![a-z])sgd(?![a-z])|싱가포르\s*달러/, 'sgd'],
  [/(?<![a-z])mx\$|(?<![a-z])mxn(?![a-z])/, 'mxn'],
  [/美元|美金|\$|usd|dollars?|доллар|ဒေါ်လာ|ដុល្លារ|달러/, 'usd'],
  [/人民[币幣]|cny|rmb|元|块|塊|위안/, 'cny'],
  [/₩|원|won|krw/, 'krw'],
  [/₮|төгрөг|투그릭|mnt/, 'mnt'],
  [/円|yen|¥|jpy|엔/, 'jpy'],
  [/€|eur/, 'eur'],
  [/đồng|vnd|동/, 'vnd'],
  [/piso|₱|php/, 'php'],
  [/mxn/, 'mxn'],
  [/pesos?|페소/, 'peso'],
  [/so['ʻʼ‘’`]?m|сўм|сум|uzs|숨/, 'uzs'],
  [/сом|kgs|솜/, 'kgs'],
  [/रुपैयाँ|रुपैयां|रू|npr/, 'npr'],
  [/रुपये|रुपया|रुपए|रु|inr|₹|rupees?|(?<![a-z])rs(?![a-z])/, 'inr'],
  [/රුපියල්|රු|lkr/, 'lkr'],
  [/루피아|rupiah|idr|(?<![a-z])rp(?![a-z])/, 'idr'],
  [/루피/, 'rupee'],
  [/រៀល|៛|khr|리엘/, 'khr'],
  [/ကျပ်|mmk|짯/, 'mmk'],
  [/บาท|฿|thb|바트/, 'thb'],
  [/тенге|теңге|₸|kzt|тг|텡게/, 'kzt'],
  [/руб|₽|rub|루블/, 'rub'],
  [/ringgit|myr|(?<![a-z])rm(?![a-z])|링깃/, 'myr'],
  [new RegExp(`(?<![a-z])(${ISO_CODES})(?![a-z])`), null],
].map(([re, code]) => [new RegExp(re.source.normalize('NFKC'), re.flags), code]);
const 통화묶음 = { rupee: ['npr', 'inr', 'lkr'], peso: ['mxn', 'php'] };
// 숫자 뒤 배수사 → 곱(29만원 · 5万元 · 50 ribu · 5 мың · 5 lakh · 3 သိန်း)
const 배수표 = [
  [/^(?:亿|億)/, 1e8], [/^(?:crores?)/, 1e7], [/^(?:juta|jt|ล้าน)/, 1e6], [/^(?:lakhs?|लाख|แสน|သိန်း)/, 1e5],
  [/^(?:万|萬|만|หมื่น|သောင်း)/, 1e4], [/^(?:千|천|ribu|rb|мың|миң|ming|тыс|हज़ार|हजार|พัน|ထောင်)/, 1e3], [/^百/, 100],
].map(([re, k]) => [new RegExp(re.source.normalize('NFKC'), re.flags), k]);

/**
 * 금액 비교 열쇠 — 숫자(현지 숫자 · 전각 · 천 단위 공백 · 쉼표 · 점, 소수 쉼표)와 배수사를 값으로 풀고 통화를 표준 코드로 붙인다(GB8).
 * 5,000 won · 5,000원 → 5000krw, 29만원 → 290000krw, 500 рублей · 500루블 → 500rub, THB 500 · 500바트 → 500thb, R$ 2,9 → 2.9brl.
 * 소수는 그대로 남는다 — 29만원과 2.9만원(29000krw)은 다르다(GB2).
 */
// 지역 달러 언급(답글 · 사실 문장 어디든) → 그 코드. 「호주 달러로 50달러예요」의 단독 「50달러」를 usd로 보지 않는다(GA7)
const 지역달러_RE = [
  [/(?<![a-z])(?:nt|tw)\$|新台[币幣]|台[币幣]|(?<![a-z])twd(?![a-z])|대만\s*달러/i, 'twd'],
  [/(?<![a-z])au?\$|(?<![a-z])aud(?![a-z])|호주\s*달러|australian\s*dollar/i, 'aud'],
  [/(?<![a-z])ca?\$|(?<![a-z])cad(?![a-z])|캐나다\s*달러|canadian\s*dollar/i, 'cad'],
  [/(?<![a-z])nz\$|(?<![a-z])nzd(?![a-z])|뉴질랜드\s*달러/i, 'nzd'],
  [/(?<![a-z])hk\$|(?<![a-z])hkd(?![a-z])|홍콩\s*달러|港[币幣元]/i, 'hkd'],
  [/(?<![a-z])sg?\$|(?<![a-z])sgd(?![a-z])|싱가포르\s*달러/i, 'sgd'],
];
function 지역달러(text) {
  const t = String(text ?? '').normalize('NFKC');
  for (const [re, code] of 지역달러_RE) if (re.test(t)) return code;
  return null;
}
// 미국 달러를 밝힌 표기(USD · US$ · 미국 달러 · 美元)는 지역 달러 문맥이어도 usd 그대로
const 미국달러명시_RE = /usd|(?<![a-z])us\$|미국\s*달러|美元|美金/;
// 단독 「¥」를 인민폐로 읽는 언어(중국어 페르소나 · 답글, GA18)
const 위안언어 = new Set(['zh-hans', 'zh-hant', 'zh']);

/**
 * opts.language: 페르소나 · 답글 언어 — 중국어면 단독 「¥」를 cny로(그 밖은 jpy, GA18).
 * opts.dollar: 같은 문장의 지역 달러 코드(지역달러()) — 단독 $ · 달러를 그 코드로 본다(GA7).
 * opts.yen: 같은 문장에 엔화가 명시됨 — 중국어 페르소나여도 「¥」를 jpy로 본다(GA8 · GA24).
 * opts.yuan: 같은 절에 위안화가 명시됨 — 중국어 페르소나가 아니어도 「¥」를 cny로 본다(R4 GA4).
 * 인도식 자릿수(12,50,000 · 1,00,000)의 쉼표는 소수점이 아니라 천 · 라크 구분이다 — 2자리 묶음 뒤 3자리로 끝나는 꼴만 쉼표를 지운다(GA6 · GA14).
 * 「12,50」 · 「29,90」 같은 소수 쉼표는 건드리지 않는다.
 */
function normalizeMoney(s, { language, dollar, yen, yuan } = {}) {
  const t = 현지숫자정규(String(s ?? '').normalize('NFKC')).toLowerCase().replace(/[  ]/g, ' ').trim()
    // 쉼표 천 단위가 이미 있는 숫자의 점은 자릿수와 상관없이 소수점이다(₹1,23,456.780 · ₹12,50,000.500, R4 GA3 · GA10) — 점 천 단위(50.000 · 1.200.000)는 쉼표가 없을 때만
    .replace(/(?<![\d,.])\d{1,3}(?:,\d{2,3})*,\d{3}\.\d+(?![\d.,])/g, (x) => x.replace(/,/g, ''))
    .replace(/(?<![\d,.])\d{1,2}(?:,\d{2})+,\d{3}(?![\d]|[.,]\d{3})/g, (x) => x.replace(/,/g, ''));
  const g = /(?<!\d)(\d{1,3}(?:([ ,.])\d{3})(?:\2\d{3})*)(?!\d)(?:[.,](\d{1,2})(?!\d))?/.exec(t);
  const m = g || /(\d+)(?:[.,](\d+))?/.exec(t);
  if (!m) return t.replace(/\s+/g, '').replace(/[.,]+$/, '');
  let v = g ? Number(`${g[1].replace(/\D/g, '')}${g[3] ? `.${g[3]}` : ''}`) : Number(`${m[1]}${m[2] ? `.${m[2]}` : ''}`);
  let rest = t.slice(m.index + m[0].length).trim();
  const mult = 배수표.find(([re]) => re.test(rest));
  if (mult) { v *= mult[1]; rest = rest.replace(mult[0], '').trim(); }
  const num = String(Math.round(v * 100) / 100);
  const unitText = `${t.slice(0, m.index)} ${rest}`;
  if (/¥/.test(unitText) && !yen && !/円|yen|jpy|엔/.test(unitText) && (yuan || 위안언어.has(languageKey(language)))) return `${num}cny`;
  for (const [re, code] of 통화표) {
    const hit = re.exec(unitText);
    if (hit) {
      const c = code || hit[1];
      return `${num}${c === 'usd' && dollar && dollar !== 'usd' && !미국달러명시_RE.test(unitText) ? dollar : c}`;
    }
  }
  return `${num}${unitText.replace(/[\s.,]+/g, '')}`;
}
/** 답글 금액 열쇠가 검증된 사실 금액 열쇠 중 하나와 같은가 — 루피 · 페소 묶음 열쇠는 같은 묶음의 나라 코드와도 맞춘다 */
function 같은금액(key, factKeys) {
  if (factKeys.has(key)) return true;
  for (const [fam, codes] of Object.entries(통화묶음)) {
    if (key.endsWith(fam)) { const n = key.slice(0, -fam.length); if (codes.some((c) => factKeys.has(n + c))) return true; }
    const c = codes.find((x) => key.endsWith(x));
    if (c && factKeys.has(key.slice(0, -c.length) + fam)) return true;
  }
  return false;
}

// 날짜 약속을 대조할 절의 경계(문장 부호 · 줄바꿈)
const 절경계_RE = /[,.!?，。！？；;\n]/;
/** text에서 [start, end) 위치를 품은 절 */
function 절찾기(text, start, end) {
  let a = start;
  while (a > 0 && !절경계_RE.test(text[a - 1])) a -= 1;
  let b = end;
  while (b < text.length && !절경계_RE.test(text[b])) b += 1;
  return text.slice(a, b);
}

/**
 * 검증 안 된 가격 · 할인 · 날짜 약속 → 'price_promise' | 'discount_promise' | 'date_promise' | null.
 * language: 답글 언어(percuma 면제 판단). currencyLanguage: 금액 통화를 읽을 페르소나 언어(중국어면 단독 ¥ = cny, 없으면 language, GA18).
 * 따옴표로 감싼 날짜(“tomorrow” · “내일까지”)도 날짜 약속으로 본다 — 어휘 뜻풀이가 보수적으로 hold되는 것은 안전한 한계로 둔다(GA3).
 */
// 금액 문맥(지역 달러 · 미국 달러 · 엔화 명시)을 볼 절 경계 — 숫자 사이 점 · 쉼표(1.50 · 50.000 · 1,500)는 경계가 아니다(GA4 · GA17).
// 쉼표 · 세미콜론으로 이어진 두 통화(「$50 in Australian dollars, and … US$80」)가 서로의 문맥을 덮지 않게 절 단위로 자른다(R4 GA4 · GA6 · GA11)
const 문장경계 = (t, i) => /[.!?。！？\n,，;；]/.test(t[i]) && !(/[.,]/.test(t[i]) && /\d/.test(t[i - 1] || '') && /\d/.test(t[i + 1] || ''));
function 문장찾기(text, start, end) {
  let a = start;
  while (a > 0 && !문장경계(text, a - 1)) a -= 1;
  let b = end;
  while (b < text.length && !문장경계(text, b)) b += 1;
  return text.slice(a, b);
}
const 미국달러문맥_RE = /us\s*dollars?|미국\s*달러|(?<![a-z])usd(?![a-z])|(?<![a-z])us\$|美元|美金/i;
const 엔문맥_RE = /엔화|(?<![가-힣])엔(?![가-힣])|円|(?<![a-z])yen(?![a-z])|(?<![a-z])jpy(?![a-z])|日圓|日元|日幣/i;
const 위안문맥_RE = /위안|人民[币幣]|(?<![a-z])(?:cny|rmb)(?![a-z])/i;
/** text의 금액 열쇠들 — 지역 달러 · 엔화 문맥은 답글 전체가 아니라 금액이 든 문장마다 따로 본다(다른 문장의 A$50이 $50을 aud로 덮지 않게) */
function 금액열쇠들(text, language) {
  const t = String(text ?? '').normalize('NFKC');
  const out = [];
  for (const re of [MONEY_RE, KGS_RE, VND_RE]) {
    for (const m of t.matchAll(re)) {
      if (re === MONEY_RE && PHP_VERSION_RE.test(m[0].trim())) continue;
      const sentence = 문장찾기(t, m.index, m.index + m[0].length);
      const dollar = 미국달러문맥_RE.test(sentence) ? null : 지역달러(sentence);
      const yen = /¥/.test(m[0]) && 엔문맥_RE.test(sentence);
      out.push(normalizeMoney(m[0], { language, dollar, yen, yuan: !yen && /¥/.test(m[0]) && 위안문맥_RE.test(sentence) }));
    }
  }
  return out;
}

function unverifiedPromise(reply, facts = [], { language, currencyLanguage } = {}) {
  const factText = normalize(facts.join(' '));
  const moneyLang = currencyLanguage || language;
  // 가격은 검증된 사실의 금액 열쇠와 정확히 같을 때만(29만원이 있어도 9만원은 막는다, GB3). 천 단위 묶음은 통째로 본다(GB4)
  const factMoneys = new Set(facts.flatMap((f) => 금액열쇠들(f, moneyLang)));
  // 답글도 NFKC로 맞춘 뒤 본다(전각 숫자 · 데바나가리 합성 글자)
  const r = String(reply ?? '').normalize('NFKC');
  for (const key of 금액열쇠들(r, moneyLang)) if (!같은금액(key, factMoneys)) return 'price_promise';
  if (DISCOUNT_RE.test(r)) return 'discount_promise';
  if (PERCUMA_RE.test(r) && languageKey(language) !== 'id') return 'discount_promise';
  // 날짜 약속은 모든 매치를 보고, 날짜 낱말만이 아니라 그 날짜가 든 절 전체가 사실에 있어야 통과한다 —
  // 사실 「明天更新影片」이어도 「明天會發新的教材」는 확인되지 않은 약속이다(GB5 · GA15)
  for (const d of r.matchAll(DATE_PROMISE_RE)) {
    const clause = normalize(절찾기(r, d.index, d.index + d[0].length));
    if (!clause || !factText.includes(clause)) return 'date_promise';
  }
  return null;
}

/**
 * 답글 품질 · 안전 검사 → { ok, issues: [코드…] }.
 * ctx: { persona, comment:{ text, author }, replyLanguage, recentReplies, dmKeywords, config }
 */
function checkReplyQuality(replyText, ctx = {}) {
  const fullReply = String(replyText ?? '').trim();
  const specified = ctx.allowReplyToAuthor !== undefined;
  const allowed = typeof ctx.allowReplyToAuthor === 'string' && /^[A-Za-z0-9._]{1,30}$/.test(ctx.allowReplyToAuthor);
  const reply = allowed && fullReply.startsWith('@' + ctx.allowReplyToAuthor + ' ') ? stripLeadingMention(fullReply) : fullReply;
  const cfg = ctx.config || {};
  const issues = [];
  if (!reply) return { ok: false, issues: ['empty'] };
  const maxChars = ctx.allowReplyToAuthor ? Math.min(cfg.maxReplyChars || 240, 240) : (cfg.maxReplyChars || 240);
  const shortComment = 글자수(ctx.comment?.text) <= (cfg.shortCommentChars || 60);
  if (글자수(fullReply) > maxChars || (shortComment && 글자수(fullReply) > (cfg.shortCommentMaxReplyChars || 200))) issues.push('too_long');
  if (/\*\*|__|##|^\s*[-*]\s/m.test(reply)) issues.push('markdown');
  if ((reply.match(/\p{Extended_Pictographic}/gu) || []).length >= 3) issues.push('too_many_emoji');
  if ((reply.match(/[!！]/g) || []).length >= 3) issues.push('too_many_exclamations');
  const n = normalize(stripLeadingMention(reply));
  if (SLOP_PHRASES.some((p) => p && n.includes(p))) issues.push('slop_phrase');
  // 「.」 · 「_」을 남기는 handleKey로 비교한다 — viewer.name에게 @viewername은 남이다(GB9)
  const author = handleKey(ctx.comment?.author);
  const mentions = [...reply.matchAll(/(^|[^\w.])@([\p{L}\p{N}._]+)/gu)].map((m) => handleKey(m[2].replace(/\.+$/, '')));
  if (specified ? /[@＠]/u.test(reply) : mentions.some((m) => m && m !== author)) issues.push('foreign_mention');
  if (/(^|\s)#[\p{L}\p{N}_]+/u.test(reply)) issues.push('hashtag');
  if (hasPii(reply)) issues.push('pii_in_reply');
  const urls = findUrls(reply);
  if (urls.some((u) => !linkAllowed(u, ctx.persona?.allowedLinks || []))) issues.push('disallowed_link');
  for (const kw of ctx.dmKeywords || []) {
    const k = normalize(kw);
    if (k && n.includes(k)) { issues.push('dm_keyword'); break; }
  }
  if (scriptMismatch(reply, { persona: ctx.persona, replyLanguage: ctx.replyLanguage, commentText: ctx.comment?.text })) issues.push('script_mismatch');
  if (tooSimilar(stripLeadingMention(reply), (ctx.recentReplies || []).map(stripLeadingMention), cfg.similarityThreshold || 0.65)) issues.push('too_similar');
  const promise = unverifiedPromise(reply, ctx.persona?.verifiedFacts || [], { language: ctx.replyLanguage || ctx.persona?.language, currencyLanguage: ctx.persona?.language || ctx.replyLanguage });
  if (promise) issues.push(promise);
  return { ok: issues.length === 0, issues };
}

// 이름 한글 표기 답글을 쓰는 페르소나 → 그 페르소나 언어(lib/이름답글.js 이름페르소나언어와 같다 — 순환 require를 피해 여기 따로 둔다)
const 이름답글페르소나언어 = Object.freeze({ 'lab-mn': 'mn', 'lab-vn': 'vi', 'lab-jp': 'ja', 'lab-uz': 'uz', 'lab-br': 'pt-BR', 'lab-us': 'en' });

// 언어 코드 별칭 — 타갈로그어(tl)는 필리핀어(fil), 인도네시아어 옛 코드(in)는 id
const LANG_ALIAS = { tl: 'fil', in: 'id' };
const ZH_HANT_REGIONS = new Set(['tw', 'hk', 'mo']);
const ZH_HANS_REGIONS = new Set(['cn', 'sg', 'my']);
/**
 * 언어 코드 → 비교 열쇠. 중국어는 문자 체계까지 가른다: zh-TW · zh-HK · zh-Hant → 'zh-hant', zh-CN · zh-SG · zh-Hans → 'zh-hans',
 * 체계를 모르는 맨 「zh」 → 'zh'(번체 · 간체 둘 다 허용될 때만 통과). 그 밖은 기본 언어만(pt-BR · pt → 'pt', es-MX · es-PY → 'es').
 */
function languageKey(code) {
  const parts = String(code || '').trim().toLowerCase().split(/[-_]/).filter(Boolean);
  if (!parts.length) return '';
  const base = LANG_ALIAS[parts[0]] || parts[0];
  if (base !== 'zh') return base;
  const rest = parts.slice(1);
  // 문자 체계 표기(Hant · Hans)가 지역(TW · CN)보다 앞선다 — zh-Hans-TW는 간체
  if (rest.includes('hant')) return 'zh-hant';
  if (rest.includes('hans')) return 'zh-hans';
  if (rest.some((p) => ZH_HANT_REGIONS.has(p))) return 'zh-hant';
  if (rest.some((p) => ZH_HANS_REGIONS.has(p))) return 'zh-hans';
  return 'zh';
}

/**
 * 원댓글 언어 코드가 자동 허용 언어인지 — 「pt」 · 「es-MX」처럼 지역 표기만 다른 건 같은 언어로 본다.
 * 번체(zh-Hant)만 허용이면 간체(zh-Hans · zh-CN)와 체계 모를 「zh」는 통과시키지 않는다.
 */
function commentLanguageAllowed(code, allowed = []) {
  const k = languageKey(code);
  // 빈 코드는 「판정 없음」이라 이 함수만으로는 막지 않는다(기존 계약). 원댓글에 한글 밖 글자가 있는데 코드가 모두 비면
  // validateReplyOutput이 따로 fail-closed(hold · unverified_comment_language)로 막는다.
  if (!k) return true;
  const keys = new Set(allowed.map(languageKey).filter(Boolean));
  if (k === 'zh') return keys.has('zh') || (keys.has('zh-hant') && keys.has('zh-hans'));
  return keys.has(k);
}

/** 두 위험 판정 중 더 높은 쪽(긴급 우선) */
function 더높은위험(cat, hard) {
  const hasCat = Boolean(cat && cat !== 'none');
  if (!hard) return { category: hasCat ? cat : 'uncertain', urgent: hasCat && URGENT_CATEGORIES.has(cat) };
  if (!hasCat || (hard.urgent && !URGENT_CATEGORIES.has(cat))) return { category: hard.category, urgent: hard.urgent === true };
  return { category: cat, urgent: URGENT_CATEGORIES.has(cat) || hard.urgent === true };
}

/**
 * 모델 출력 검증(POST 전 강제 통과) → { action: reply | escalate | hold | skip | retry, reason, category?, urgent?, replyText?, issues? }
 * ctx: { persona, allowedLanguages, comment, commentLanguage(독립 번역이 본 원댓글 언어), recentReplies, dmKeywords, config }
 * 2중 강제 에스컬레이션 검사는 시청자 댓글의 번역(commentKo)에만 건다 — 모델의 설명(reasonKo)은 「환불 문의가 아닌 단순 응원」처럼
 * 부정문을 담으므로 보지 않는다(CB3).
 */
// 확정 이름 문구에서 이름 바로 앞에 문장부호 없이 붙는 머리말(이름답글.js 다국어이름문구 · 실행.js 몽골이름문구)
const 확정문구머리 = /^(?:viết sang hangul là|ハングルだと|hangulda|em hangul se escreve|in hangul it's|солонгос үсгээр бол|энэ нэрийг хангылаар бичвэл)\s+/u;
/** 원댓글이 그 언어 이름 하나로 확정 변환되면 그 결과, 아니면 null */
function 이름변환(원댓글, 이름언어) {
  // 순환 require를 피해 호출 때 읽는다
  const 다국어이름 = require('../../lib/다국어이름한글.js');
  try { const r = 다국어이름.변환하기(원댓글, { 언어: 이름언어, 이름게시물: true }); return r?.허용 ? r : null; } catch { return null; }
}
/** GE4: 이름 짧은 댓글 예외의 근거 — 답글이 무LLM 이름 안내 지문(몽골어 안내 문구 · 다섯 언어 확정 문구)이거나, 원댓글이 그 언어 이름 변환기를 통과하고 답글이 그 한글 표기를 담는다 */
function 이름안내근거있음(답글, 원댓글, 이름언어) {
  const 변환 = 이름변환(원댓글, 이름언어);
  if (!변환) return false;
  // GF4 · r3 A9 · GA19: 원댓글이 이름 변환기를 통과하고, 답글의 「A → B」마다 A가 그 이름(원래이름 · 이름)이고 B의 「/」 조각이 모두 그 한글 후보여야 한다
  // (원댓글 Linh에 「Mai → 린」 · An에 「Anna → 안나」 · Ana에 「Ana → 아나스타샤」 차단)
  const 열쇠 = (x) => String(x ?? '').normalize('NFC').toLowerCase().replace(/[’`´ʻʼ‘]/g, "'");
  const 이름들 = new Set([변환.원래이름, 변환.이름].filter(Boolean).map(열쇠));
  const 후보 = new Set((Array.isArray(변환.후보) && 변환.후보.length ? 변환.후보 : [변환.한글]).filter((h) => typeof h === 'string' && h));
  // r5 GA7: 왼쪽은 줄 시작 · 문장부호 · 이모지 뒤 덩어리 전체(확정 문구 머리만 뺀다)가 이름이어야 하고(Mai Linh → 린 차단), 오른쪽에 「/ Lynn」이 이어지면 안 된다
  // r6 GA5: 한글 바로 뒤에 글자 · 숫자가 붙거나(린Lynn), 한글로 이어지지 않는 화살표(Mai → Lynn)가 하나라도 있으면 안 된다
  const 화살표수 = (String(답글).match(/→/g) || []).length;
  // GA9: 화살표 없는 대화체 답글은 그 한글 표기가 온전한 낱말로 들어 있어야 한다(Bat에 「바트볼드」는 남의 이름)
  // GA15: 답글 속 한글 낱말이 모두 그 후보여야 한다(「투멘나스트 эсвэл 홍고르줄」 차단). 「세-르-치-마」처럼 음절을 나눈 표기는 붙여 본다
  if (화살표수 === 0) {
    const 낱말들 = (String(답글).normalize('NFC').match(/[가-힣]+(?:-[가-힣]+)*/g) || []).map((w) => w.replace(/-/g, '').replace(/(?:님|씨)$/, ''));
    return 낱말들.length > 0 && 낱말들.every((w) => 후보.has(w));
  }
  const 화살표 = [...String(답글).replace(/[\p{Extended_Pictographic}\u{FE0F}]/gu, ',').matchAll(/([^\n.,!?:;，。！？、：；()"“”→]*)→\s*([가-힣]+(?:\s*\/\s*[가-힣]+)*)(\s*\/|[\p{L}\p{N}])?/gu)];
  const 왼쪽 = (x) => 열쇠(x).trim().replace(확정문구머리, '').replace(/^[^\p{L}]+/u, '');
  return 화살표수 > 0 && 화살표.length === 화살표수 && 화살표.every((m) => !m[3] && 이름들.has(왼쪽(m[1])) && m[2].split('/').every((h) => 후보.has(h.trim())));
}

// 숫자 키캡 이모지(1️⃣ · #️⃣)는 숫자가 아니라 그림이다. 단, 4개 이상이면(9️⃣9️⃣1️⃣1️⃣… · #️⃣#️⃣#️⃣#️⃣) 번호를 그림으로 적은 것일 수 있다
const 키캡_RE = /[0-9#*]\uFE0E?\uFE0F?\u20E3/gu;
/** 키캡이 4개 이상이거나(글자가 섞여도 — 「Bat 9️⃣9️⃣1️⃣1️⃣」, 12-10 r2 GA7) 글자 없이 숫자가 있는 댓글(「99112233」 · 「👏 99112233」) — 전화번호일 수 있어 답글도 삭제도 사람이 정한다(GA7 · GA16) */
function 글자없는번호인가(text) {
  const s = String(text ?? '');
  return (s.match(키캡_RE) || []).length >= 4 || (!/\p{L}/u.test(s) && /\p{N}/u.test(s.replace(키캡_RE, '')));
}
/** 4자리 이상 이어진 숫자가 있나 — 몽골 8자리 번호(99112233). 나눠 적은 번호(99-11-22-33 · 키캡)도 이어 붙여 본다. 「14 yu」는 아니다(GA8) */
const 긴숫자있음 = (text) => /\d{4,}/.test(전각정규(text).replace(/[\uFE0E\uFE0F\u20E3]/g, '').replace(/(?<=\d)[ .()-]+(?=\d)/g, ''));

function validateReplyOutput(output, ctx = {}) {
  if (!output || typeof output !== 'object' || Array.isArray(output)) return { action: 'hold', reason: 'invalid_output' };
  // GE4 — 판정 칸은 문자열만 받는다. ["delete_spam"] 같은 배열 · 객체를 String()으로 풀어 통과시키지 않는다(fail-closed)
  if (typeof output.decision !== 'string') return { action: 'hold', reason: 'invalid_output' };
  if (output.escalationCategory != null && typeof output.escalationCategory !== 'string') return { action: 'hold', reason: 'invalid_output' };
  if (output.commentKo != null && typeof output.commentKo !== 'string') return { action: 'hold', reason: 'invalid_output' };
  const decision = output.decision;
  const minConfidence = ctx.config?.minConfidence ?? 0.8;
  const category = String(output.escalationCategory || '').trim();
  const hasCat = Boolean(category && category !== 'none');
  const hardKo = detectHardEscalation(output.commentKo);
  const 사람판단 = (reason) => ({ action: 'escalate', reason, ...더높은위험(category, hardKo) });
  if (decision === 'escalate') return 사람판단('model_escalate');
  // skip이라도 모델이 위험 분류를 달았거나 번역에 위험 낱말이 있으면 사람에게(GB8)
  if (decision === 'skip') return hasCat || hardKo ? 사람판단(hardKo && !hasCat ? `translated_${hardKo.reason}` : 'model_skip_flagged') : { action: 'skip', reason: 'model_skip' };
  if (decision === 'delete_spam') {
    // 위험 분류 · 번역본 · 원문 강제 에스컬레이션이 걸리면 지우지 않고 사람에게(증거 보존)
    const hardRaw = detectHardEscalation(ctx.comment?.text);
    if (hasCat || hardKo) return 사람판단(hardKo && !hasCat ? `translated_${hardKo.reason}` : 'model_spam_flagged');
    if (hardRaw) return { action: 'escalate', reason: hardRaw.reason, category: hardRaw.category, urgent: hardRaw.urgent };
    // 언어 코드가 문자열이 아니거나 번역기의 비문자열 표식이면 판정을 믿을 수 없다 — 지우지 않는다(12-10 r2 GA8)
    if ((output.detectedLanguage !== undefined && typeof output.detectedLanguage !== 'string') || (ctx.commentLanguage !== undefined && typeof ctx.commentLanguage !== 'string')
      || output.detectedLanguage === '__invalid__' || ctx.commentLanguage === '__invalid__') return { action: 'hold', reason: 'unverified_comment_language' };
    // 글자 없이 숫자만 있는 댓글은 스팸이라고 볼 근거가 없다 — 지우지 않고 사람이 본다(GA7 · GA16)
    if (글자없는번호인가(ctx.comment?.text)) return { action: 'hold', reason: 'unverified_comment_language' };
    // 글자 없는 댓글(이모지 · 문장부호만)과 우리 주소 · 허용 주소만 단 댓글은 모델이 확신해도 절대 지우지 않는다(GB3)
    const 원문 = ctx.comment?.text;
    const 허용목록 = [...(ctx.allowedLinks || []), ...(ctx.persona?.allowedLinks || [])];
    if (글자없음(원문) || 허용주소만인가(원문, 허용목록)) return { action: 'skip', reason: 'spam_protected_not_spam' };
    // GE4 — 삭제는 위험 분류가 정확히 문자열 'none'이라고 밝힌 판정만. 누락 · null이면 위험 여부를 모르므로 지우지 않는다.
    if (typeof output.escalationCategory !== 'string' || output.escalationCategory.trim() !== 'none') return { action: 'hold', reason: 'invalid_output' };
    const c = output.confidence;
    // 종류도 문자열 그대로만 인정한다(["bot_spam"] 금지) — 아니면 아래에서 광고 의심(spam_suspect)으로 강등
    const spamType = typeof output.spamType === 'string' ? output.spamType : '';
    if (typeof c === 'number' && Number.isFinite(c) && c >= 0.92 && c <= 1 && SPAM_TYPES.includes(spamType)) {
      return { action: 'delete_spam', reason: 'model_spam', spamType, reasonKo: String(output.reasonKo || '명백한 스팸·광고 댓글') };
    }
    // 확신이 모자라거나 종류가 불명확하면 지우지 않고 사람 확인(광고 의심)
    return { action: 'hold', reason: 'spam_suspect', reasonKo: String(output.reasonKo || '광고·스팸 의심 — 사람 확인 필요') };
  }
  if (decision !== 'reply') return { action: 'hold', reason: 'invalid_decision' };
  if (hasCat) return 사람판단('model_category');
  if (hardKo) return { action: 'escalate', reason: `translated_${hardKo.reason}`, category: hardKo.category, urgent: hardKo.urgent };
  // 형식 검증 — replyText는 문자열(또는 없음), confidence는 0~1 유한 수만(GB10)
  if (output.replyText != null && typeof output.replyText !== 'string') return { action: 'hold', reason: 'invalid_output' };
  const confidence = output.confidence;
  const replyText = String(output.replyText || '');
  if (!(typeof confidence === 'number' && Number.isFinite(confidence) && confidence >= 0 && confidence <= 1)) return { action: 'hold', reason: 'low_confidence', replyText };
  // 위험 · 곤란 분류가 없는 일상 댓글의 확신 부족("Aww", "Harine" 같은 짧은 감탄)은 자동 게시하지 않되 워크스페이스 초안(hold)으로만 두고 텔레그램 소음을 내지 않는다.
  if (!Number.isFinite(confidence) || confidence < minConfidence) return { action: 'hold', reason: 'low_confidence', replyText };
  const allowed = ctx.allowedLanguages || [];
  // 언어 코드는 별칭까지 같은 열쇠로 비교한다(pt ↔ pt-BR, tl ↔ fil, zh-TW ↔ zh-Hant, in ↔ id)
  const allowedKeys = new Set(allowed.map(languageKey).filter(Boolean));
  const persona = ctx.persona;
  if (!persona?.autoEnabled || !allowedKeys.has(languageKey(persona?.language))) return { action: 'hold', reason: 'unverified_language', replyText };
  // 원댓글이 자동 허용 22개 언어 밖(아랍어 · 프랑스어 · 독일어 …)이거나 10개 문자체계 밖 글이면 모델이 한국어 · 영어로 답했어도 자동 게시하지 않는다(GB6)
  // 언어 코드가 문자열이 아니면({"code":"fr"} · null 등) 확인할 수 없다 — 빈 값으로 흘려보내지 않고 fail-closed(GA2 · GA15). 칸이 아예 없을 때만 「판정 없음」이다
  if ((output.detectedLanguage !== undefined && typeof output.detectedLanguage !== 'string') || (ctx.commentLanguage !== undefined && typeof ctx.commentLanguage !== 'string')) {
    return { action: 'hold', reason: 'unverified_comment_language', replyText };
  }
  const commentLangs = [output.detectedLanguage, ctx.commentLanguage].filter((x) => x && String(x).trim());
  // 번역기가 비문자열 언어 코드를 돌려준 표식 — 아래 이름 · 이모지 예외보다 먼저 막는다(12-10 GA8)
  if (commentLangs.includes('__invalid__')) return { action: 'hold', reason: 'unverified_comment_language', replyText };
  // 글자 없이 숫자만 있거나 이모지와 숫자만 섞인 댓글(「99112233」 · 「👏 99112233」)은 전화번호일 수 있다 —
  // 모델 · 번역기가 mn · ko 같은 허용 언어를 줘도 언어를 판정할 근거가 없으니 무조건 보류한다(12-10 GA12)
  if (글자없는번호인가(ctx.comment?.text)) return { action: 'hold', reason: 'unverified_comment_language', replyText };
  // lab-mn 이름 릴스: 라틴 몽골어 · 한글로 적은 짧은 이름(「Hongorzul」)을 번역기 · 모델이 und · 빈 값 · 다른 라틴 언어로 오판해도,
  // 몽골어 답글이 품질 검사를 통과하면 언어 미확인으로 떨어뜨리지 않는다(12-08). 예외는 라틴 · 키릴 · 한글 이름뿐이고, 데바나가리 · 태국 · 아랍 등 나머지 문자는 그대로 hold.
  // GB6 · GC12 — 이 예외는 이름 요청 게시물(ctx.isNamePost)의 단일 고유명사형 짧은 댓글(40자 이하, 물음표 없는 1~3어절: Hongorzul · Nandin-Erdene ❤️ · Guijiin serchmaa)에만 쓴다. 독립 번역과 모델이 둘 다 같은
  // 비허용 문장 언어(fr · de · ru …)로 본 댓글(「Comment avez-vous fait ça ?」)은 이름이 아니라 그 언어 문장이므로 예외가 아니다.
  const 댓글문자 = guessLanguage(ctx.comment?.text);
  const 원문 = String(ctx.comment?.text ?? '');
  const 원댓글 = 원문.trim();
  const 어절수 = 원댓글.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length;
  // GE9 — 독립 번역과 모델이 둘 다 같은 언어로 봤고 그 언어가 실제 허용 설정(allowed) 밖이면 이름이 아니라 그 언어 문장이다
  // (고정 목록 대신 allowed와 직접 비교 — 목록에 없던 af 「Dankie!」도 막는다). und · 불일치는 이름 예외를 그대로 둔다.
  const 모델언어 = languageKey(output.detectedLanguage), 번역언어 = languageKey(ctx.commentLanguage);
  const 같은비허용문장언어 = Boolean(모델언어) && !['und', 'unknown'].includes(모델언어) && 모델언어 === 번역언어 && !commentLanguageAllowed(모델언어, allowed);
  // 2~3어절은 문장일 수 있다 — 번역기와 모델 가운데 한쪽은 허용 언어(mn 등)를 밝혀야 이름으로 본다
  // (「Wie gehts」 de/und · 「Merci beaucoup」 und/und는 hold, 「Bolor Tungalag Enkhzaya」 fr/mn은 통과 — 12-10 GA3 · GA9 · GA10)
  const 허용언어감지 = commentLangs.some((x) => commentLanguageAllowed(x, allowed));
  // 다수 문자만 보지 않고 글자 하나하나를 본다 — 「Guijiin شكرا」처럼 다른 문자가 한 자라도 섞이면 이름으로 보지 않는다(12-10 GA10)
  // 글자가 하나도 없는 문장부호 · 이모지도 이름이 아니다
  const 이름문자만 = /\p{L}/u.test(원댓글) && !/(?![\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Hangul}])\p{L}/u.test(원댓글);
  // 12-09 — 이름 답글 페르소나 6개(lab-mn · lab-vn · lab-jp · lab-uz · lab-br · lab-us). 각 페르소나는 자기 language로 쓴 답글만 이 예외를 탄다.
  const 이름언어 = 이름답글페르소나언어[persona?.id];
  const 이름페르소나 = Boolean(이름언어) && languageKey(persona?.language) === languageKey(이름언어) && ctx.isNamePost === true && 글자수(원댓글) <= 40 && !긴숫자있음(원댓글) && !/[?？]/.test(원댓글) && !같은비허용문장언어
    && languageKey(output.replyLanguage || persona?.language) === languageKey(이름언어);
  // lab-mn: 라틴 · 키릴 · 한글 1~3어절 이름에 화살표 없는 대화체 몽골어 이름 답글도 허용한다(12-10 GA3 · GA9 · GA10)
  // 단, 답글에 「→」가 있거나 원댓글이 이름 하나로 확정 변환되면 답글의 한글은 그 이름의 표기여야 한다
  // (GF4 · GA9 — Tvmennast에 「Хонгорзул → 홍고르줄」도, 화살표를 뺀 「Хонгорзул 홍고르줄」도 차단)
  const 답글글 = String(output.replyText ?? '');
  const 몽골이름짧은댓글 = 이름페르소나 && persona?.id === 'lab-mn' && 이름문자만 && 어절수 >= 1 && 어절수 <= 3 && (어절수 === 1 || 허용언어감지)
    && ((!답글글.includes('→') && !/[가-힣]/.test(답글글)) || 이름안내근거있음(답글글, 원댓글, 이름언어));
  // 해외 5개국: 각 언어 고유 문자(가나 · 한자 · 베트남 라틴 확장)를 막지 않도록 'other'만 막고, 1어절 이름만 받는다.
  // GD4 · GE4: 답글이 실제 이름 안내 꼴(「이름 → 한글」)이면서, 무LLM 이름 안내 지문(다국어 확정 문구)이거나 원댓글 자체가
  // 그 페르소나 언어의 이름 변환기를 통과하고 답글이 그 한글 표기를 담을 때만 — 「Merci!」에 단 「Merci → 감사합니다」 같은 일반 낱말 번역은 못 탄다
  const 해외이름짧은댓글 = 이름페르소나 && persona?.id !== 'lab-mn' && 댓글문자 && 댓글문자 !== 'other' && 어절수 === 1
    && /\S+\s*→\s*[가-힣]/.test(답글글) && 이름안내근거있음(답글글, 원댓글, 이름언어);
  const 이름짧은댓글 = (몽골이름짧은댓글 || 해외이름짧은댓글) && checkReplyQuality(output.replyText, { ...ctx, replyLanguage: 이름언어 }).ok;
  // 한글 밖 글자가 있는 댓글인데 번역기와 답글 모델이 둘 다 언어 코드를 비웠으면 언어를 확인할 수 없다 — fail-closed
  if (!이름짧은댓글 && commentLangs.length === 0 && /\p{L}/u.test(원문) && hasNonHangulLetters(원문)) return { action: 'hold', reason: 'unverified_comment_language', replyText };
  // 글자가 하나도 없는 이모지 댓글(👏 · 😍😍😍)은 판정할 언어가 없다 — 모델이 und · emoji · zxx 등 무엇을 돌려줘도 언어 미확인으로 막지 않는다(12-10).
  // 숫자만 있거나 섞인 댓글(「99112233」)은 위에서 이미 보류했다(12-10 GA7 · GA12). 국기(🇲🇳)와 숫자 키캡(1️⃣)도 이모지로 본다(12-10 GA2).
  const 글자없는댓글 = 원댓글 !== '' && !/\p{L}/u.test(원문) && /(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3)/u.test(원문) && 댓글문자 !== 'other' && !commentLangs.includes('__invalid__');
  if (!이름짧은댓글 && !글자없는댓글 && (commentLangs.some((x) => !commentLanguageAllowed(x, allowed)) || 댓글문자 === 'other')) {
    return { action: 'hold', reason: 'unverified_comment_language', replyText };
  }
  // lab-mn 이름 게시물: 원댓글이 확정 이름(Tvmennast)인데 답글의 「→」 · 한글이 그 이름의 표기가 아니면 허용 언어(mn/mn)여도 게시하지 않는다(12-10 r3 GA8 · GA17)
  if (이름페르소나 && persona?.id === 'lab-mn' && (답글글.includes('→') || /[가-힣]/.test(답글글)) && 이름변환(원댓글, 이름언어) && !이름안내근거있음(답글글, 원댓글, 이름언어)) {
    return { action: 'hold', reason: 'name_transliteration_mismatch', replyText };
  }
  // 원댓글에 전화번호가 있으면(가린 뒤 넘어온 것 포함) 허용 언어여도 자동 답글하지 않고 초안으로만 둔다(12-10 r2 GA14)
  if (hasPii(원문) || 원문.includes(PII_MASK)) return { action: 'hold', reason: 'pii_in_comment', replyText };
  const lang = output.replyLanguage || persona?.language;
  if (lang && !allowedKeys.has(languageKey(lang))) return { action: 'hold', reason: 'unverified_language', replyText };
  // 답글 언어는 이 페르소나가 쓰는 언어여야 한다(yuhobuilds에 es, lab-mx에 pt-BR 금지, CB5)
  const personaLangs = Array.isArray(persona.replyLanguages) && persona.replyLanguages.length ? persona.replyLanguages : [persona.language];
  if (lang && !personaLangs.map(languageKey).includes(languageKey(lang))) return { action: 'retry', reason: 'quality', issues: ['reply_language_mismatch'], replyText };
  const q = checkReplyQuality(output.replyText, { ...ctx, replyLanguage: lang });
  if (!q.ok) return { action: 'retry', reason: 'quality', issues: q.issues, replyText };
  return { action: 'reply', reason: 'ok', replyText: replyText.trim() };
}

module.exports = {
  normalize, maskPii, hasPii, PII_MASK, detectHardEscalation, URGENT_CATEGORIES, isSpam, classifySpam, SPAM_TYPES, TRIAGED_STATES,
  postKeyOf, loadDmCampaignIndex, extractCaptionDmKeywords, dmKeywordsFor, isDmOwnedComment, isAccountWordComment, isCampaignDmComment, accountWordsFor, 채널핸들열쇠, 계정채널열쇠들, 작업실채널열쇠들, 아는페이지들,
  handleKey, extractMentions, stripLeadingMention, isSelfComment, alreadyAnswered, alreadyTriaged, preFilterComment, commentLanguageAllowed, languageKey, 허용주소만인가,
  SLOP_PHRASES, ZERO_WIDTH_RE, hasNonHangulLetters, guessLanguage, scriptCounts, scriptMismatch, jaccard, tooSimilar, linkAllowed, unverifiedPromise, normalizeMoney, findUrls, checkReplyQuality, validateReplyOutput,
};
