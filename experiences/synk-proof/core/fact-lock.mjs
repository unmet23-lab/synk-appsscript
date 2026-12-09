// SYNK Proof Fact-Lock: 세그먼트 ID 1:1 고정 + 순서 보존 (anchor, value, direction) 튜플 대조
//
// 2겹 대조(verifySegment):
//  1겹(값): 양쪽 정규화본에서 뽑아 대조하고, 따옴표 안 표기만 원문끼리 한 번 더 대조한다. 수치의 값, 부호, 단위, 범위 수식어,
//     날짜, 연도, 시각, 법령, URL, 이메일, 고유명사(따옴표 안 포함), 모델명과 버전은 한 글자도 바뀌면 안 된다.
//  2겹(정규화본끼리): 양쪽 모두 slop-rules의 normalizeSlopText(고정점 정규화 단일 정본)를 거친 글에서
//     절 분할, 결합 앵커, 방향(명사 부호:서술어 방향), 날짜 앵커, 이름 + 직함을 뽑아 대조한다.
//     로컬 슬롭 제안은 정규화본이 원문과 같아 오탐 롤백이 없고, 슬롭 어휘를 위한 불용어 덧댐도 필요 없다.
//  수치가 2개 이상인 문장은 끝 2어절이 아니라 절 머리 전체(기본 불용어만 뺀 실질 어절)를 엄격히 대조해
//  셋째 어절 스왑(서울 지점 매출 ↔ 부산 지점 매출)과 수식어 스왑(핵심 기능 ↔ 새로운 기능)을 막는다.
//
// 추출하는 사실 시퀀스(문장 하나 안에서 등장 순서대로):
//  1) 수치: 부호(+, -, ±) 포함 숫자 + 단위, 퍼센트, 금액, 비율, 한글 수사 결합(삼십, 백만, 세 배).
//     범위 수식어(이상, 이하, 미만, 초과, 최소, 최대, 약, 정확히)는 숫자 / 수량 토큰에 바로 붙었을 때만 값에 넣는다.
//     서술어 방향(증가, 상승, 확대, 늘다, 상회, 웃돌다 → +, 감소, 하락, 축소, 줄다, 하회, 밑돌다 → -)과 지표 명사 부호(흑자, 이익 → +, 적자, 손실 → -)는
//     수치가 든 절(clause) 안에서만 따로 읽어 「명사 부호:서술어 방향」으로 묶는다(순이익 감소 ↔ 증가, 손실 축소 ↔ 확대 모두 막힌다).
//     그래서 「더 이상 미룰 수 없다」처럼 수치가 없는 문장에는 사실이 하나도 생기지 않는다.
//  2) 앵커: 불용어(무려, 대략, 약, 전년, 대비, 꾸준히, 각각, 총, 약간)를 건너뛴 수치 앞 핵심 명사구 최대 2어절(조사 제거).
//     「계약금 20%, 잔금 80%」와 「잔금 20%, 계약금 80%」는 튜플 순서가 달라 막힌다.
//  3) 날짜, 연도, 시각, 요일, 법령(제N조, 제N항, 제N호), 모델명과 버전(iPhone15, 3.10.2)
//  4) URL, 이메일
//  5) 고유명사: 따옴표 안 표기, (주) / 주식회사 앞뒤 이름, 상호 / 직함 접미사 앞 명사구, 영문 대문자 고유명사,
//     기관 라벨(납품처는, 거래처는, 발주처는, 주최는, 주관은) 바로 뒤 명사구
//
// 모든 정규식은 길이 상한이 있는 선형 꼴이다.

import { splitSegments } from './segments.mjs';
import { normalizeSlopText } from './slop-rules.mjs';

export const FACT_ERROR = Object.freeze({
  FACT_CHANGED: 'FACT_CHANGED',
  SEGMENT_MISSING: 'SEGMENT_MISSING',
  SEGMENT_DUPLICATED: 'SEGMENT_DUPLICATED',
  SEGMENT_MERGED: 'SEGMENT_MERGED',
  SEGMENT_SPLIT: 'SEGMENT_SPLIT',
  SEGMENT_UNKNOWN: 'SEGMENT_UNKNOWN',
});

/* 계약 2.1절 2항의 기본 불용어(외부 2차 교정의 「비용을 무려 20%」 → 「비용을 20%」 호환) */
export const BASE_STOPWORDS = Object.freeze(['무려', '대략', '약', '전년', '대비', '꾸준히', '각각', '총', '약간']);
/* 2어절 앵커에서 건너뛰는 말: 기본 불용어 + 범위, 어림, 접속, 때 말(슬롭 어휘는 넣지 않는다: 양쪽이 같은 정규화를 거친다) */
export const ANCHOR_STOPWORDS = Object.freeze([...BASE_STOPWORDS,
  '최소', '최대', '정확히', '거의', '모두', '또', '또한', '그리고', '및', '한편', '특히', '이번', '올해', '작년', '지난해', '현재', '기존', '당초', '연간', '월간', '평균']);
/* 저희, 우리, 귀사, 당사는 당사자를 가르는 말이라 앵커에 남긴다(「귀사 부담 30%, 당사 부담 70%」 당사자 스왑 차단) */
const STOP = new Set(ANCHOR_STOPWORDS);
/* 절 머리 전체 앵커(수치 2개 이상인 문장의 엄격 비교)에서 건너뛰는 말: 기본 불용어와 항목을 가르지 않는 접속, 어림 말.
 * 기존, 신규, 올해, 국내, 핵심, 새로운처럼 항목을 가르는 말은 남긴다 */
const FULL_SKIP = new Set([...BASE_STOPWORDS, '정확히', '거의', '모두', '또', '또한', '그리고', '및', '한편', '특히']);
const FULL_ANCHOR_MAX = 8;

export const RANGE_PRE = Object.freeze(['약', '최소', '최대', '정확히']);
export const RANGE_POST = Object.freeze(['이상', '이하', '미만', '초과']);

const JOSA_LIST = ['에서는', '으로는', '에게서', '이었다', '입니다', '에게', '에서', '으로', '까지', '부터', '보다', '처럼', '이며', '이고', '이다', '였다',
  '이라', '와', '과', '은', '는', '이', '가', '을', '를', '의', '에', '로', '도', '만', '인', '께', '랑'];

/** 낱말 끝 조사 하나를 뗀다. 남는 글자가 2자 이상일 때만 뗀다(「회의」가 「회」가 되지 않게). */
export function stripJosa(word) {
  const w = String(word || '').replace(/^[("'“‘「『\[]+|[)"'”’」』\].,!?:;]+$/g, '');
  for (const j of JOSA_LIST) {
    if (w.length - j.length >= 2 && w.endsWith(j)) return w.slice(0, -j.length);
  }
  return w;
}

// ───────── 패턴 ─────────
/* URL: 한글(조사)에서 끊고, 경로 안 균형 괄호(wiki/proof_(logic))는 남긴다 */
const URL_RE = /(?:https?:\/\/|www\.)(?:[^\s<>"'「」『』()　가-힣]|\([^\s<>"'「」『』()　가-힣]{0,256}\)){1,2048}/gi;
const EMAIL_RE = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,8}\.[A-Za-z]{2,24}/g;
/* 법령: 앞에 법령명(민법, 상법, 근로기준법, 개인정보 보호법, ...시행령, ...규칙)이 있으면 함께 묶는다 */
const LAW_RE = /(?:(?<![가-힣])(개인정보[ \t]?보호법(?:[ \t]?시행령|[ \t]?시행규칙)?|[가-힣]{1,20}?법(?:[ \t]?시행령|[ \t]?시행규칙)?|[가-힣]{1,20}?(?:시행령|시행규칙|규칙))[ \t]?)?제[ \t]?\d{1,4}[ \t]?(?:조|항|호)(?:의[ \t]?\d{1,3})?/g;
const DATE_RES = [
  /(?<!\d)\d{4}\s?[.\-/]\s?\d{1,2}\s?[.\-/]\s?\d{1,2}(?!\d)\.?/g,
  /(?<!\d)\d{4}\s?년(?:도)?(?:\s?\d{1,2}\s?월)?(?:\s?\d{1,2}\s?일)?/g,
  /(?<!\d)\d{1,2}\s?월(?:\s?\d{1,2}\s?일)?/g,
  /(?:오전|오후|새벽|저녁|밤)\s?\d{1,2}\s?시(?!간)(?:\s?\d{1,2}\s?분(?:\s?\d{1,2}\s?초)?|\s?반(?![가-힣])|\s?반(?=[에은는도부까이]))?/g,
  /* 14시입니다, 14시에, 14시까지 모두 같은 시각. 3시 반은 3시와 따로 뽑는다 */
  /(?<!\d)\d{1,2}\s?시(?!간)(?:\s?\d{1,2}\s?분|\s?반(?=$|[^가-힣]|[에은는도부까이라뿐]))?(?=$|[^가-힣]|[에부까입이은는도의를을쯤경정라뿐])/g,
  /(?<![\d:])\d{1,2}:\d{2}(?::\d{2})?(?![\d:])/g,
  /* 요일(월요일 ↔ 화요일 변조 차단) */
  /[월화수목금토일]요일/g,
];
/* 모델명, 버전: 영문자 뒤에 붙은 숫자(iPhone15, GPT-4o, v3.10.2)와 점 셋 이상 버전 번호(3.10.2) */
const MODEL_RES = [
  /(?<![A-Za-z0-9.\-])[A-Za-z][A-Za-z\-]{0,30}\d{1,6}(?:\.\d{1,6}){0,4}[A-Za-z]{0,6}(?![A-Za-z0-9])/g,
  /(?<![\d.])\d{1,4}(?:\.\d{1,4}){2,4}(?![\d.])/g,
];
/* 한글 단위 뒤 경계: 다음 글자가 한글이면 조사, 어미 첫 글자일 때만 단위로 본다(「버전 2 배포」의 배는 단위가 아니다).
 * 「2배라고」 「1위라고」의 라도 경계라 원문과 슬롭 제안(2배입니다) 모두 2배, 1위로 읽는다 */
const KO_END = '(?:(?![가-힣])|(?=[은는이가을를의에도만로으와과나며고간째씩당부까보처입여였짜란라뿐]))';
const SCALE = `(?:조|억|천만|백만|십만|만|천)`;
/* 영문 단위는 긴 것부터, 뒤에 영문자가 이어지면 단위가 아니다(500mg, 500ml, 500m, 10Gbps, 10Mbps 구분) */
const EN_UNIT = '(?:kbps|Kbps|Mbps|Gbps|Tbps|kHz|MHz|GHz|Hz|USD|KRW|EUR|JPY|mg|ml|mL|mm|cm|km|kg|KB|kB|MB|GB|TB|kW|MW|GW|bp|g|m|l|L)(?![A-Za-z])';
const KO_UNIT = `(?:원|달러|불|엔|위안|유로|명|개사|개국|개월|개|건|곳|회차|회|차|주년|주|년|일|시간|분기|분|초|톤|평|대|위|점|세|살|가지|권|장|단계|번째|번|포인트|배|자|줄|쪽|페이지)${KO_END}`;
const BASE_UNIT = `(?:${EN_UNIT}|${KO_UNIT}|㎡|㎞|㎏)`;
const PCT_UNIT = '(?:퍼센트\\s?포인트|%\\s?포인트|%p|퍼센트|%|‰)';
const NUM_RE = new RegExp(
  `(?:(?<![가-힣])(약|최소|최대|정확히)\\s?)?` + // 앞 범위 수식어(바로 앞)
  `(?<![A-Za-z0-9.])(?<!\\d,)(플러스|마이너스|[+\\-±])?\\s?` + // 부호(앞이 「숫자,」면 천 단위 쉼표 뒤 조각이라 받지 않는다. 「10%,20%」의 20%는 받는다)
  `([$₩€£¥]\\s?)?` + // 앞 통화 기호
  `(\\d{1,3}(?:,\\d{3})+(?!\\d)|\\d{1,15})(\\.\\d{1,6})?` + // 수
  `(\\s?(?:${PCT_UNIT}|${SCALE}?\\s?${BASE_UNIT}|${SCALE}${KO_END}))?` + // 단위
  `(?:\\s?(이상|이하|미만|초과)(?!하|한|해|했|적|형|스러|야릇))?`, // 뒤 범위 수식어(바로 뒤, 「이상한」은 아니다)
  'g');
/* 한글 수사 뒤에 붙을 수 있는 조사, 어미(「두 배였습니다」 「세 배라고」 「열 명이나」). 긴 것부터 */
const KNUM_TAIL = '(?:입니다|이었습니다|이었다|이었고|이었으며|였습니다|였다|였고|였으며|였던|였지만|이었|였|이라고|이라는|이라면|라고|라는|라면|이다|이며|이고|이라|이나|인|은|는|이|가|을|를|의|에|도|만|으로|로|씩|에서|까지|부터|나|며|고)';
const KNUM_RE = new RegExp(
  `(?:(?<![가-힣])(약|최소|최대|정확히)\\s)?` +
  `(?<![가-힣])([일이삼사오육칠팔구십백천만억조]{1,6})(?:\\s?(퍼센트|개월|만\\s?원|억\\s?원|배|명|개|원|곳|건|년|일|가지|달러))?` +
  `(?=${KNUM_TAIL}?(?:[^가-힣]|$))` +
  `(?:\\s?(이상|이하|미만|초과)(?!하|한|해|했|적|형|스러|야릇))?`,
  'g');
const KNUM_STOP = new Set(['구조', '이만', '일조', '오만', '만일', '사천', '천만', '구만', '이조', '조만', '백조', '십일조', '일이', '이일', '삼일']);
/** 한자어 수사 꼴 검사: 숫자 글자(일~구) 뒤에는 자릿수(십, 백, 천, 만, 억, 조)가 오고, 끝 숫자 글자는 십 / 백 / 천 뒤에만 온다(「조사」 「이사」는 수가 아니다) */
export function isSinoNumeral(word) {
  const w = String(word || '');
  if (!/[십백천만억조]/.test(w)) return false;
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    if ('일이삼사오육칠팔구'.includes(c)) {
      const next = w[i + 1];
      if (next === undefined) { if (!'십백천'.includes(w[i - 1] || '')) return false; }
      else if (!'십백천만억조'.includes(next)) return false;
    }
  }
  return true;
}
/* 단일 한자어 수사(육 개월, 오 만 원)는 이 단위와 붙었을 때만 수로 본다. 「이」는 지시어(이 건, 이 일)와 겹쳐 금액, 기간 단위만 받는다 */
const SINGLE_SINO_UNITS = new Set(['개월', '년', '일', '명', '개', '건', '원', '만원', '억원', '배', '퍼센트']);
const SINGLE_SINO_I_UNITS = new Set(['개월', '년', '원', '만원', '억원', '배', '퍼센트']);
const NATIVE_RE = new RegExp(
  String.raw`(?:(?<![가-힣])(약|최소|최대|정확히)\s?)?(?<![가-힣])(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|스무|스물|서른|마흔|쉰)(?:\s?(한|두|세|네|다섯|여섯|일곱|여덟|아홉))?\s?(배|명|곳|개|건|가지|달|해|차례|군데|시간|사람|분|번|주|살|대|시)` +
  `(?=${KNUM_TAIL}?(?:[^가-힣]|$))` +
  String.raw`(?:\s?(이상|이하|미만|초과)(?!하|한|해|했|적|형|스러|야릇))?`,
  'g');

/* 흑자, 이익(+)과 적자, 손실(-)은 지표 명사라 앵커에서는 건너뛰지 않고, 서술어 방향과 따로 「명사 부호:서술어 방향」으로 읽는다 */
const NOUN_PLUS = /흑자|이익/g;
const NOUN_MINUS = /적자|손실/g;
const DIR_PLUS = /상회|웃돌|증가|상승|확대|성장|급증|급등|개선|향상|인상(?!적|깊)|상향|증액|확충|늘(?:었|어|고|린|려|리|며|렸|지)|오르|올랐|올라|올린|올려|올렸|높아|높였/g;
const DIR_MINUS = /하회|밑돌|감소|하락|축소|급감|급락|악화|감축|절감|인하|하향|감액|삭감|줄(?:었|어|고|인|여|이|며|였|지)|내린|내렸|내려|떨어|낮아|낮췄|낮춘/g;

const DIR_NOUN = /^(?:흑자|이익|적자|손실)/;
const DIR_TEST = new RegExp(`${DIR_PLUS.source}|${DIR_MINUS.source}`);
/* 방향 서술어 바로 뒤의 부정(증가하지 않았다, 늘지 못했다, 감소 없이) */
const DIR_NEG = /^[가-힣]{0,3}[ \t]?(?:않|못(?:하|했|한|해)|없|아니)/;

/* 절 경계: 쉼표, 쌍반점, 빗금, 연결 어미 뒤 빈칸(숫자, 기호 뒤의 「20%이고」 「30%였고」도, 「함으로써」 「함으로서」 포함), 「및」 「반면」 */
const CLAUSE_BREAK = /,(?!\d)|[;/·]|(?<=(?:하고|했고|되고|됐고|었고|았고|였고|하며|이며|으며|지만|으나|는데|면서|어서|아서|해서|여서|하여|이고|이지만|이었고|반면|반면에|함으로써|함으로서))\s|\s(?:및|반면에?)(?=\s)/g;

/* 곧은 작은따옴표는 연도 줄임('24년)과 겹치므로 여는 따옴표 뒤가 「두 자리 숫자 + 년」이거나 닫는 따옴표 앞이 빈칸이면 인용으로 보지 않는다
 * ('10가지 다양한 맛'은 인용, slop-rules QUOTED_RE와 같은 꼴) */
const QUOTE_RES = [/"([^"\n]{1,40})"/g, /“([^”\n]{1,40})”/g, /'(?!\d{2}년)([^'\n]{1,40})(?<!\s)'/g, /‘([^’\n]{1,40})’/g, /「([^」\n]{1,40})」/g, /『([^』\n]{1,40})』/g];
const CORP_RES = [
  /(?:\(주\)|㈜|주식회사|유한회사)\s?([가-힣A-Za-z0-9&]{1,20})/g,
  /(?<![가-힣A-Za-z0-9&])([가-힣A-Za-z0-9&]{1,20}?)\s?(?:\(주\)|㈜|주식회사|유한회사)/g,
];
/* 법인명 끝 조사: 「새봄페이」의 이, 「인」, 「오로라」 「판도라」의 라는 이름의 일부일 수 있어 떼지 않는다 */
const CORP_JOSA = ['에서는', '에서의', '으로는', '에게서', '이었다', '입니다', '과의', '와의', '뿐만', '에게', '에서', '으로', '까지', '부터', '보다', '처럼', '이며', '이고', '이다', '였다',
  '와', '과', '은', '는', '가', '을', '를', '의', '에', '로', '도', '만', '께', '랑', '뿐'];
function stripCorpJosa(word) {
  const w = String(word || '');
  for (const j of CORP_JOSA) if (w.length - j.length >= 2 && w.endsWith(j)) return w.slice(0, -j.length);
  return w;
}
/* 기관 라벨 값 끝 조사(디자인의 「인」은 떼지 않는다) */
const LABEL_TAIL = /(?:입니다|이었다|이며|이고|이다|였다|과의|와의|에서|으로|에게|은|는|이|가|을|를|와|과|로|의|에)$/;
const SUFFIX_RE = /(?<![가-힣A-Za-z0-9])([가-힣A-Za-z0-9]{1,15}(?:상사|전자|건설|은행|재단|연구원|병원|대학교))(?=(?:에서의|과의|와의|뿐만|에서|에게|으로|이라|은|는|이|가|을|를|의|와|과|에|도|만|로|께|뿐|라)?(?:[^가-힣]|$))/g;
const TITLE_RE = /(?<![가-힣A-Za-z0-9])([가-힣A-Za-z]{1,10})\s?(대표|과장|팀장|부장|교수|님)(?=(?:님)?(?:은|는|이|가|을|를|의|와|과|에게|께|께서|도|만|으로|로|이며|이고|입니다)?(?:[^가-힣]|$))/g;
const LATIN_RE = /(?<![A-Za-z0-9])[A-Z][A-Za-z0-9&.\-]{0,30}(?:[ ][A-Z][A-Za-z0-9&.\-]{0,30}){0,4}/g;
const LABEL_RE = /(납품처|거래처|발주처|주최|주관)(?:는|은|[ \t]?[:：])[ \t]?([가-힣A-Za-z0-9&()]{1,30}(?:[ \t][가-힣A-Za-z0-9&()]{1,30}){0,3})/g;

/** 라벨 뒤 다어절 기관명: 조사, 서술어가 붙은 낱말에서 끝낸다(서울 디자인 협회입니다 → 서울 디자인 협회) */
function labelValue(raw) {
  const out = [];
  for (const word of raw.split(/[ \t]+/)) {
    const m = LABEL_TAIL.exec(word);
    if (m && word.length - m[0].length >= 2) { out.push(word.slice(0, -m[0].length)); break; }
    if (out.length && VERBISH.test(word) && !DOC_NOUN.test(word)) break;
    out.push(word);
  }
  return out.join(' ');
}

/** URL 끝 문장 부호를 걷는다. 닫는 괄호는 짝이 없을 때만 걷는다(wiki/proof_(logic)은 남긴다) */
export function trimUrl(raw) {
  let v = String(raw || '');
  for (;;) {
    const t = v.replace(/[.,;:!?\]]+$/, '');
    if (t.endsWith(')') && (t.match(/\(/g) || []).length < (t.match(/\)/g) || []).length) { v = t.slice(0, -1); continue; }
    if (t === v) return v;
    v = t;
  }
}

function blank(work, start, end) {
  return work.slice(0, start) + ' '.repeat(end - start) + work.slice(end);
}

function normNum(raw) {
  return String(raw || '').replace(/\s+/g, '').replace(/,/g, '');
}
function normUnit(u) {
  const s = String(u || '').replace(/\s+/g, '').replace(/^mL$/, 'ml').replace(/^kB$/, 'KB').replace(/^Kbps$/, 'kbps');
  if (/^(퍼센트포인트|%포인트|%p)$/.test(s)) return '%p';
  if (s === '퍼센트') return '%';
  return s;
}
function normSign(s) {
  if (!s) return '';
  if (s === '플러스') return '+';
  if (s === '마이너스') return '-';
  return s;
}

function clauseRanges(text) {
  const ranges = [];
  let start = 0;
  CLAUSE_BREAK.lastIndex = 0;
  for (const m of text.matchAll(CLAUSE_BREAK)) {
    ranges.push([start, m.index]);
    start = m.index + m[0].length;
  }
  ranges.push([start, text.length]);
  return ranges;
}

/**
 * 같은 절 안에서 수치에 가장 가까운 방향 어휘를 고른다(앞쪽 「매출 증가율 20%」의 증가도 바로 붙어 있으면 이긴다).
 * 거리가 같으면 뒤쪽을 고른다. 방향 어휘 바로 뒤에 부정(하지 않, 못하, 없, 아니)이 붙으면 neg+ / neg-로 둔다.
 * 지표 명사 부호(흑자, 이익 / 적자, 손실)와 서술어 방향(증가 / 감소)은 따로 고른다.
 * 명사 부호가 없으면 서술어 방향만(+, -, neg+), 있으면 「명사 부호:서술어 방향」(+:-는 순이익 감소)으로 돌려준다.
 */
function directionIn(clause, numStartInClause, numEndInClause) {
  const verb = nearestDir(clause, numStartInClause, numEndInClause, DIR_PLUS, DIR_MINUS, true);
  const noun = nearestDir(clause, numStartInClause, numEndInClause, NOUN_PLUS, NOUN_MINUS, false);
  return noun ? `${noun}:${verb}` : verb;
}

function nearestDir(clause, numStartInClause, numEndInClause, plusRe, minusRe, withNeg) {
  const hits = [];
  for (const m of clause.matchAll(plusRe)) hits.push({ at: m.index, end: m.index + m[0].length, d: '+' });
  for (const m of clause.matchAll(minusRe)) hits.push({ at: m.index, end: m.index + m[0].length, d: '-' });
  if (!hits.length) return '';
  let best = null;
  for (const h of hits) {
    let dist;
    if (h.at >= numEndInClause) dist = h.at - numEndInClause;
    else if (h.end <= numStartInClause) dist = numStartInClause - h.end + 0.5; // 같은 거리면 뒤쪽 우선
    else continue;
    if (!best || dist < best.dist) best = { ...h, dist };
  }
  if (!best) return '';
  if (!withNeg) return best.d;
  const neg = DIR_NEG.test(clause.slice(best.end, best.end + 12));
  return neg ? `neg${best.d}` : best.d;
}

/* 뒤 명사를 꾸미는 관형형 끝 */
const ADNOMINAL_END = /(?:한|된|던|는|운|난)$/;
const VERBISH = /(?:어|아|여|해|했|고|며|서|게|히|한|된|던|는|을|다|요|죠|겠|면|니|던|운|난)$/;
/* 「~서」로 끝나는 문서 명사(계약서, 제안서, 보고서)는 서술어가 아니라 앵커다 */
const DOC_NOUN = /(?:계약|제안|보고|신청|명세|동의|증명|확인|견적|청구|계획|기획|설명|소개|안내|지침|이력|의견|요청|발주|품의|결의|합의|진술|위임|각|문|도|영수|납품|위탁|약정|사업계획|자기소개)서$/;

/**
 * 수치 앞 핵심 명사구.
 * full이 아니면 불용어를 건너뛴 끝 2어절(조사 제거)을, full이면 앞 수치나 절 머리까지의 실질 어절 전체(기본 불용어와
 * 접속 말만 건너뜀, 최대 8어절)를 돌려준다. 슬롭 어휘는 따로 다루지 않는다: 양쪽이 같은 normalizeSlopText를 거친다.
 */
function anchorFor(clauseBefore, full = false) {
  const words = clauseBefore.split(/\s+/).filter(Boolean);
  const picked = [];
  const limit = full ? FULL_ANCHOR_MAX : 2;
  const skip = full ? FULL_SKIP : STOP;
  for (let i = words.length - 1; i >= 0 && picked.length < limit; i--) {
    const raw = words[i];
    if (/\d/.test(raw)) break; // 앞 수치에서 멈춘다
    const w = stripJosa(raw).replace(/[()[\]"'“”‘’「」『』]/g, '');
    if (!w || !/[가-힣A-Za-z]/.test(w)) continue;
    if (skip.has(w) || skip.has(raw)) continue;
    if (DIR_TEST.test(w) && !DIR_NOUN.test(w)) continue;
    // full 앵커에서는 뒤 명사를 꾸미는 관형형(새로운 매장, 폐점한 매장)을 항목을 가르는 말로 남긴다
    const modifier = full && picked.length > 0 && ADNOMINAL_END.test(w);
    if (!modifier && VERBISH.test(w) && !DOC_NOUN.test(w) && w === raw.replace(/[.,!?]+$/, '')) continue; // 서술어, 부사(조사가 붙지 않은 끝말)
    picked.unshift(w);
  }
  return picked.join(' ');
}

/**
 * 문장 하나에서 사실 시퀀스를 뽑는다.
 * propers는 모든 고유명사, fixedPropers는 1겹 대조용(따옴표, 법인, 상호 접미사, 영문, 기관 라벨: 정규화본끼리 순서대로 대조하고,
 * 원문에서 뽑힌 표기는 고친 문장 원문에 글자 그대로 남았는지도 본다), titles는 이름 + 직함이다.
 * @returns {{ nums:{anchor:string,fullAnchor:string,value:string,core:string,unit:string,direction:string,raw:string,start:number}[], dates:string[], dateKeys:string[], laws:string[], urls:string[], emails:string[], propers:string[], fixedPropers:string[], titles:string[], models:string[] }}
 */
export function extractFacts(text) {
  // 유니코드 빼기(U+2212)는 같은 길이의 하이픈으로 맞춘다(위치가 그대로라 앵커 계산에 영향이 없다)
  const src = String(text ?? '').replace(/\u2212/g, '-');
  let work = src;
  const take = (re, fn) => {
    re.lastIndex = 0;
    const found = [];
    for (const m of work.matchAll(re)) found.push(m);
    for (const m of found) {
      const r = fn(m);
      if (r !== false) work = blank(work, m.index, m.index + (typeof r === 'number' ? r : m[0].length));
    }
    return found;
  };
  const urls = [];
  const emails = [];
  const laws = [];
  const dates = [];
  take(URL_RE, (m) => { const v = trimUrl(m[0]); urls.push(v); return v.length; });
  take(EMAIL_RE, (m) => { emails.push(m[0].toLowerCase()); });
  take(LAW_RE, (m) => { laws.push(m[0].replace(/\s+/g, '')); });
  // 날짜는 위치 순서를 지키기 위해 모아서 정렬
  const dateHits = [];
  for (const re of DATE_RES) take(re, (m) => { dateHits.push({ at: m.index, v: m[0].replace(/\s+/g, '').replace(/\.$/, '') }); });
  dateHits.sort((a, b) => a.at - b.at).forEach((d) => dates.push(d.v));
  // 모델명, 버전 번호(날짜 뒤에 뽑아 2026.01.15를 버전으로 읽지 않는다)
  const modelHits = [];
  for (const re of MODEL_RES) take(re, (m) => { modelHits.push({ at: m.index, v: m[0] }); });
  const models = modelHits.sort((a, b) => a.at - b.at).map((x) => x.v);
  const clauses = clauseRanges(src);
  const clauseOf = (at) => {
    const ci = clauses.findIndex(([s, e]) => at >= s && at < Math.max(e, s + 1));
    return ci < 0 ? clauses.length - 1 : ci;
  };
  // 날짜, 시각도 같은 절의 사건 앵커(신청 12월 1일, 발표 12월 8일)와 짝지어 일정 스왑을 막는다
  const dateKeys = [];
  const lastDateAnchor = new Map();
  for (const d of dateHits) {
    const ci = clauseOf(d.at);
    let anchor = anchorFor(src.slice(clauses[ci][0], d.at));
    if (!anchor && lastDateAnchor.has(ci)) anchor = lastDateAnchor.get(ci);
    if (anchor) lastDateAnchor.set(ci, anchor);
    dateKeys.push(`${anchor}|${d.v}`);
  }

  // 고유명사(수치 앞에 뽑아 「2팀장」 같은 겹침을 피하지 않는다: 고유명사 정규식은 숫자만으로 된 이름을 받지 않는다)
  const properHits = [];
  for (const re of QUOTE_RES) { re.lastIndex = 0; for (const m of src.matchAll(re)) properHits.push({ at: m.index, v: `“${m[1].trim()}”` }); }
  CORP_RES.forEach((re, i) => {
    re.lastIndex = 0;
    for (const m of work.matchAll(re)) {
      const n = stripCorpJosa(m[1]);
      if (!n || /^\d+$/.test(n)) continue;
      if (i === 1 && n !== m[1]) continue; // 「한빛전자는 (주)라온」의 앞 낱말은 뒤 법인 표기의 이름이 아니다
      properHits.push({ at: m.index, v: `법인:${n}` });
    }
  });
  SUFFIX_RE.lastIndex = 0;
  for (const m of work.matchAll(SUFFIX_RE)) properHits.push({ at: m.index, v: m[1] });
  // 이름 + 직함은 앞 낱말이 슬롭 수식어(혁신적인 대표)일 수 있어 2겹(정규화본)에서 대조한다. 정규화는 사람 이름을 바꾸지 않는다
  const titleHits = [];
  TITLE_RE.lastIndex = 0;
  for (const m of work.matchAll(TITLE_RE)) { const n = stripJosa(m[1]); if (n && !STOP.has(n)) titleHits.push({ at: m.index, v: `${n} ${m[2]}` }); }
  LATIN_RE.lastIndex = 0;
  for (const m of work.matchAll(LATIN_RE)) properHits.push({ at: m.index, v: m[0].replace(/[.\-]+$/, '') });
  LABEL_RE.lastIndex = 0;
  for (const m of work.matchAll(LABEL_RE)) properHits.push({ at: m.index, v: `${m[1]}=${labelValue(m[2].replace(/[.,!?]+$/, ''))}` });
  properHits.sort((a, b) => a.at - b.at);
  const fixedPropers = properHits.map((p) => p.v);
  const titles = titleHits.map((p) => p.v);
  const propers = [...properHits, ...titleHits].sort((a, b) => a.at - b.at).map((p) => p.v);

  // 수치
  const numHits = [];
  NUM_RE.lastIndex = 0;
  for (const m of work.matchAll(NUM_RE)) {
    const [, pre, sign, cur, int, frac, unit, post] = m;
    if (!int) continue;
    const currency = cur ? cur.trim() : '';
    const core = `${normSign(sign)}${currency}${normNum(int)}${frac || ''}${normUnit(unit)}`;
    const value = `${pre ? pre + ' ' : ''}${core}${post ? ' ' + post : ''}`;
    numHits.push({ start: m.index, end: m.index + m[0].length, value, core, unit: `${currency}${normUnit(unit)}`, raw: m[0] });
  }
  let work2 = work;
  for (const h of numHits) work2 = blank(work2, h.start, h.end);
  KNUM_RE.lastIndex = 0;
  for (const m of work2.matchAll(KNUM_RE)) {
    const [, pre, word, unit, post] = m;
    const u = normUnit(unit);
    const single = word.length === 1 && '일이삼사오육칠팔구'.includes(word);
    if (single) {
      if (!unit || !(word === '이' ? SINGLE_SINO_I_UNITS : SINGLE_SINO_UNITS).has(u)) continue;
    } else if (!isSinoNumeral(word)) continue;
    if (!unit && (word.length < 2 || KNUM_STOP.has(word))) continue;
    const core = `${word}${normUnit(unit)}`;
    const value = `${pre ? pre + ' ' : ''}${core}${post ? ' ' + post : ''}`;
    numHits.push({ start: m.index, end: m.index + m[0].length, value, core, unit: normUnit(unit), raw: m[0] });
  }
  NATIVE_RE.lastIndex = 0;
  for (const m of work2.matchAll(NATIVE_RE)) {
    const [, pre, a, b, unit, post] = m;
    const core = `${a}${b || ''}${unit}`;
    const value = `${pre ? pre + ' ' : ''}${core}${post ? ' ' + post : ''}`;
    numHits.push({ start: m.index, end: m.index + m[0].length, value, core, unit, raw: m[0] });
  }
  numHits.sort((a, b) => a.start - b.start);

  const nums = [];
  const lastAnchorByClause = new Map();
  for (const h of numHits) {
    const ci = clauseOf(h.start);
    const [cs, ce] = clauses[ci];
    const clause = src.slice(cs, ce);
    // 앞 범위 수식어가 있으면 앵커는 그 앞에서 찾는다
    const before = src.slice(cs, h.start);
    const head = before.replace(/[+\-±]\s?$/, '').replace(/(?:약|최소|최대|정확히)\s?$/, '');
    let anchor = anchorFor(head);
    let fullAnchor = anchorFor(head, true);
    if (!anchor && lastAnchorByClause.has(ci)) [anchor, fullAnchor] = lastAnchorByClause.get(ci);
    if (!anchor) {
      // 절 머리가 비면(「매출은, 전년 대비, 20% 늘었습니다」) 앞 절들로 거슬러 앞 수치 전까지 찾는다
      const back = src.slice(0, h.start).replace(/[+\-±]\s?$/, '').replace(/(?:약|최소|최대|정확히)\s?$/, '');
      anchor = anchorFor(back);
      fullAnchor = anchorFor(back, true);
    }
    if (anchor) lastAnchorByClause.set(ci, [anchor, fullAnchor]);
    const direction = directionIn(clause, h.start - cs, h.end - cs);
    nums.push({ anchor, fullAnchor, value: h.value, core: h.core, unit: h.unit, direction, raw: h.raw.trim(), start: h.start });
  }
  return { nums, dates, dateKeys, laws, urls, emails, propers, fixedPropers, titles, models };
}

export const tupleKey = (n) => `${n.anchor}|${n.value}|${n.direction}`;

/**
 * 두 앵커가 같은 지표인가(문체 정리만 다르고 항목은 같은가). 앵커는 normalizeSlopText로 맞춘 뒤 본다(다양한 고객사 = 여러 고객사).
 * 같은 글이면 같다. 둘 중 하나라도 비었으면(지표를 확인할 수 없으면) 다르다.
 * 수치가 2개 이상인 문장은 이 함수 대신 절 머리 전체 앵커 엄격 비교를 쓴다(diffBindings).
 * 수치에 가장 가까운 핵심 명사(끝 어절)가 같아야 하고, 그 앞 둘째 어절은 한쪽에만 있거나(한쪽이 다른 쪽을 품음)
 * 양쪽 모두 불용어일 때만 같은 지표로 본다. 「국내 매출」과 「해외 매출」, 「신청」과 「발표」는 다르다.
 */
export function sameAnchor(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const na = normalizeSlopText(a);
  const nb = normalizeSlopText(b);
  if (na === nb) return true;
  const wa = na.split(' ');
  const wb = nb.split(' ');
  if (wa[wa.length - 1] !== wb[wb.length - 1]) return false;
  const pa = wa.length > 1 ? wa[0] : null;
  const pb = wb.length > 1 ? wb[0] : null;
  if (!pa || !pb) return true;
  return STOP.has(pa) && STOP.has(pb);
}

const splitKey = (k) => { const i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };
/* 앵커|나머지 꼴 키: 나머지(값, 방향)는 글자 그대로 같아야 하고 앵커는 sameAnchor로 본다 */
const sameAnchoredKey = (x, y) => {
  if (x === y) return true;
  if (typeof x !== 'string' || typeof y !== 'string') return false;
  const [ax, rx] = splitKey(x);
  const [ay, ry] = splitKey(y);
  return rx === ry && sameAnchor(ax, ay);
};

/**
 * 2겹 결합 대조(정규화본끼리): 같은 자리 수치의 값, 앵커, 방향이 함께 같아야 한다(값 순서는 1겹에서도 정규화본끼리 대조했다).
 * 한 문장에 수치가 2개 이상이면 절 머리 전체 앵커를 엄격히 같게 보고(셋째 어절, 수식어 스왑 차단),
 * 1개뿐이면 sameAnchor로 불용어 차이(「비용을 무려 20%」 ↔ 「비용을 20%」)를 허용한다.
 */
function diffBindings(a, b, out) {
  const strict = a.length > 1 || b.length > 1;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const x = a[i];
    const y = b[i];
    let same = false;
    if (x && y && x.value === y.value && x.direction === y.direction) {
      same = strict ? x.fullAnchor === y.fullAnchor : sameAnchor(x.anchor, y.anchor);
    }
    if (!same) out.push({ type: 'binding', index: i, expected: x ? `${strict ? x.fullAnchor : x.anchor}|${x.value}|${x.direction}` : null, actual: y ? `${strict ? y.fullAnchor : y.anchor}|${y.value}|${y.direction}` : null });
  }
}

function diffSeq(type, a, b, out, same = (x, y) => x === y) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (!same(a[i], b[i])) out.push({ type, index: i, expected: a[i] ?? null, actual: b[i] ?? null });
  }
}

/**
 * 원문 문장과 고친 문장의 사실을 2겹으로 대조한다.
 *  1겹(정규화본끼리): 수치 값(부호, 단위, 범위 수식어 포함), 날짜, 법령, URL, 이메일, 고유명사, 모델명과 버전.
 *    정규화가 고정 표기 안의 슬롭 낱말(시너지)을 양쪽에서 똑같이 바꿔 가리지 않도록, 원문(정규화 전)에서 뽑힌 고정 표기는
 *    고친 문장 원문에 글자 그대로 남았는지 보고, 따옴표 안 표기는 원문끼리 순서대로 한 번 더 대조한다.
 *  2겹(normalizeSlopText 정규화본끼리): 수치의 결합 앵커와 절 방향, 날짜 앵커, 이름 + 직함
 * @returns {{ ok:boolean, code?:string, diffs:{type:string,index:number,expected:string|null,actual:string|null}[] }}
 */
export function verifySegment(original, revised) {
  if (typeof revised !== 'string') return { ok: false, code: FACT_ERROR.FACT_CHANGED, diffs: [{ type: 'text', index: 0, expected: String(original), actual: null }] };
  const orig = String(original ?? '');
  const diffs = [];
  // 양쪽 모두 같은 normalizeSlopText를 거친 정규화본에서 뽑는다. 슬롭 제안이 회사명, 단위, 시각 바로 뒤를 바꿔도
  // (삼성전자뿐만 → 삼성전자에 더해, 14시라고 할 수 있습니다 → 14시입니다) 추출 경계가 양쪽에서 같아 오탐 롤백이 없다
  const na = extractFacts(normalizeSlopText(orig));
  const nb = extractFacts(normalizeSlopText(revised));
  // 1겹: 값과 고유 표기(정규화본끼리)
  diffSeq('number', na.nums.map((n) => n.value), nb.nums.map((n) => n.value), diffs);
  diffSeq('date', na.dates, nb.dates, diffs);
  diffSeq('law', na.laws, nb.laws, diffs);
  diffSeq('url', na.urls, nb.urls, diffs);
  diffSeq('email', na.emails, nb.emails, diffs);
  diffSeq('proper', na.fixedPropers, nb.fixedPropers, diffs);
  diffSeq('model', na.models, nb.models, diffs);
  // 원문 고정 표기: 정규화 전 원문에서 뽑힌 법인, 상호, 영문, 기관 라벨 표기는 고친 문장 원문에 글자 그대로 남아야 한다
  // ((주)시너지 → (주)협업 효과는 롤백, 삼성전자뿐만 → 삼성전자에 더해는 통과)
  const origFixed = extractFacts(orig).fixedPropers;
  origFixed.forEach((v, i) => {
    if (v.startsWith('“')) return;
    const bare = v.replace(/^법인:/, '').replace(/^[^=]{1,10}=/, '');
    if (bare && !revised.includes(bare)) diffs.push({ type: 'proper', index: i, expected: v, actual: null });
  });
  // 따옴표 안 표기(원문 인용 고유명사)는 원문끼리 순서대로 한 번 더 대조한다
  const quoted = (list) => list.filter((v) => v.startsWith('“'));
  diffSeq('proper', quoted(origFixed), quoted(extractFacts(revised).fixedPropers), diffs);
  // 2겹: 결합 앵커, 절 방향, 날짜 앵커, 이름 + 직함
  diffBindings(na.nums, nb.nums, diffs);
  diffSeq('date', na.dateKeys, nb.dateKeys, diffs, sameAnchoredKey);
  diffSeq('proper', na.titles, nb.titles, diffs);
  return diffs.length ? { ok: false, code: FACT_ERROR.FACT_CHANGED, diffs } : { ok: true, diffs };
}

/**
 * sid 1:1 대조. 원문 세그먼트마다 고친 세그먼트가 정확히 하나 있어야 한다.
 * - 사실 변경이면 그 세그먼트만 원문으로 되돌린다.
 * - 응답 sid 집합이 원문과 1:1로 맞지 않거나(낯선 sid, 중복, 누락), 병합(빈 문장), 분할(문장 수 증가)이 하나라도 보이면
 *   어느 문장끼리 섞였는지 특정할 수 없으므로 응답 전체를 원문으로 되돌리고 allLocked:false로 판정한다.
 * @param {{sid:string,text:string}[]} originalSegments
 * @param {{sid:string,text:string}[]} revisedSegments
 * @returns {{ results:{sid:string,original:string,revised:string,status:'unchanged'|'changed'|'rolledback',code?:string,diffs?:object[]}[], unknownSids:string[], allLocked:boolean }}
 */
export function verifySegments(originalSegments, revisedSegments) {
  const revised = Array.isArray(revisedSegments) ? revisedSegments : [];
  const counts = new Map();
  for (const r of revised) {
    if (!r || typeof r.sid !== 'string') continue;
    counts.set(r.sid, (counts.get(r.sid) || 0) + 1);
  }
  const known = new Set((originalSegments || []).map((s) => s.sid));
  const unknownSids = [...counts.keys()].filter((sid) => !known.has(sid));
  const results = [];
  for (const seg of originalSegments || []) {
    const n = counts.get(seg.sid) || 0;
    const base = { sid: seg.sid, original: seg.text };
    if (n === 0) { results.push({ ...base, revised: seg.text, status: 'rolledback', code: FACT_ERROR.SEGMENT_MISSING }); continue; }
    if (n > 1) { results.push({ ...base, revised: seg.text, status: 'rolledback', code: FACT_ERROR.SEGMENT_DUPLICATED }); continue; }
    const r = revised.find((x) => x && x.sid === seg.sid);
    const text = typeof r.text === 'string' ? r.text.replace(/\r\n?/g, '\n').trim() : null;
    if (text === null || (!text && seg.text.trim())) { results.push({ ...base, revised: seg.text, status: 'rolledback', code: FACT_ERROR.SEGMENT_MERGED }); continue; }
    if (splitSegments(text).length > Math.max(1, splitSegments(seg.text).length)) { results.push({ ...base, revised: seg.text, status: 'rolledback', code: FACT_ERROR.SEGMENT_SPLIT }); continue; }
    if (text === seg.text) { results.push({ ...base, revised: seg.text, status: 'unchanged' }); continue; }
    const v = verifySegment(seg.text, text);
    if (!v.ok) { results.push({ ...base, revised: seg.text, status: 'rolledback', code: v.code, diffs: v.diffs }); continue; }
    results.push({ ...base, revised: text, status: 'changed' });
  }
  const STRUCTURAL = new Set([FACT_ERROR.SEGMENT_MISSING, FACT_ERROR.SEGMENT_DUPLICATED, FACT_ERROR.SEGMENT_MERGED, FACT_ERROR.SEGMENT_SPLIT]);
  const structural = results.find((r) => STRUCTURAL.has(r.code));
  if (unknownSids.length || structural) {
    const code = unknownSids.length ? FACT_ERROR.SEGMENT_UNKNOWN : structural.code;
    const all = results.map((r) => (r.status === 'rolledback' ? r : { sid: r.sid, original: r.original, revised: r.original, status: 'rolledback', code }));
    return { results: all, unknownSids, allLocked: false, code };
  }
  return { results, unknownSids, allLocked: results.every((r) => r.status !== 'rolledback') };
}
