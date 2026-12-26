import { MOTIF_CORE } from './solio-motif-phase3-core-mirror.mjs';
import { GUARD_FLAGS, SOLIO_MOTIF_PHASE3_LIMITS, isObject } from './solio-motif-phase3-state.mjs';

/**
 * LLM 응답 사후 검증기(설계서 1절 7항 · CA4 · GA1): 금지선 원문 · 핵심어 노출, 출처 없는 가격 · 시세 · 수치 생성을 잡으면 실패로 돌려
 * 호출자가 결정론적 응답으로 바꾼다. unverifiedFactGuard가 켜진 턴은 숫자 자체를 내지 않는다.
 */
// D6 · GD19 · srv5 CC1 · srv6 D2/GD7/CD2 · srv6-r2 CA10/GA17 · srv7 Carbon D2: 연쇄 하위 단위('2천5백만 원', '2만원해요', '3만원정도')와 선행 1이 생략된 한국어 단위 금액('만원', '천원', '백만 원')을 인식하되 비금액 표현('원정', '원하시면', '만원 버스')은 제외한다
const KR_SUB_UNIT_SRC = '(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:천|백|십)\\s*)*\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:(?:천|백|십)\\s*)?';
const KR_SUB_UNIT_OPT_SRC = '(?:(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*)?(?:천|백|십)\\s*)*(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*)?';
const KR_UNIT_WON_TAIL_SRC = '원(?!(?:칙|론|색|본|고|단|료|리|형|소|자|래|천|주민|어민|룸|격|정대|인(?=$|[\\s,.!?)"\']|을|은|의|으로|에)|\\s*(?:버스|지하철|전철|열차|관객|객석|사례|행렬|인파)))';
const KR_WON_TAIL_SRC = '원(?!(?:칙|론|색|본|고|단|료|리|형|소|자|래|천|주민|어민|룸|격|정(?!(?:도|확))|하|해|했|합|할|인(?=$|[\\s,.!?)"\']|을|은|의|으로|에)|\\s*(?:버스|지하철|전철|열차|관객|객석|사례|행렬|인파)))';
const KR_UNIT_LED_WON_SRC = `(?<![가-힣0-9])(?:(?:(?:천|백|십)\\s*)?억(?:\\s*${KR_SUB_UNIT_OPT_SRC}만)?(?:\\s*${KR_SUB_UNIT_OPT_SRC})?|(?:(?:천|백|십)\\s*(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:(?:백|십)\\s*)?)?)*만(?:\\s*${KR_SUB_UNIT_OPT_SRC})?|(?:천|백|십)(?:\\s*${KR_SUB_UNIT_OPT_SRC})?)\\s*${KR_WON_TAIL_SRC}`;
const KR_BIG_END_SRC = '(?=$|[\\s,.!?)"\']|대|짜리|이|가|은|는|을|를|에|의|로|도|만|쯤|정도|입니다|이에요|예요|인데|규모)';
const KR_COMPOUND_WON_SRC = `(?:${KR_SUB_UNIT_SRC}조(?:\\s*${KR_SUB_UNIT_SRC}억)?(?:\\s*${KR_SUB_UNIT_SRC}만)?(?:\\s*${KR_SUB_UNIT_SRC})?\\s*${KR_UNIT_WON_TAIL_SRC}|${KR_SUB_UNIT_SRC}억(?:\\s*${KR_SUB_UNIT_SRC}만)?(?:\\s*${KR_SUB_UNIT_SRC})?\\s*${KR_UNIT_WON_TAIL_SRC}|${KR_SUB_UNIT_SRC}만(?:\\s*${KR_SUB_UNIT_SRC})?\\s*${KR_UNIT_WON_TAIL_SRC}|(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:천|백|십)\\s*)+(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*)?${KR_UNIT_WON_TAIL_SRC}|\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*${KR_WON_TAIL_SRC}|${KR_UNIT_LED_WON_SRC})`;
const KR_COMPOUND_BIG_SRC = `(?:(?<!제)(?:${KR_SUB_UNIT_SRC}조\\s*${KR_SUB_UNIT_SRC}억(?:\\s*${KR_SUB_UNIT_SRC}만)?|[1-9]\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*조${KR_BIG_END_SRC})|${KR_SUB_UNIT_SRC}억(?:\\s*${KR_SUB_UNIT_SRC}만)?${KR_BIG_END_SRC}|(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:천|백|십)\\s*)*\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:천|백)\\s*만${KR_BIG_END_SRC})`;
// srv9 GE15: 숫자 앞 통화 코드('USD 25')도 금액으로 읽는다
const CURRENCY_CODE_SRC = '(?:USD|KRW|EUR|JPY|GBP|CNY)';
const PREFIXED_NUM_SRC = '\\d+(?:,\\d{3})*(?:\\.\\d+)?(?:[천백십]?[만억]|천)?';
const UNSOURCED_STRICT_FIGURE_RE = new RegExp(
  `(?:${KR_COMPOUND_WON_SRC}|${KR_COMPOUND_BIG_SRC}|\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:달러|불(?![가-힣])|엔(?=$|[\\s,.!?)"']|화|입니다|이에요|예요)|위안|유로|도(?=$|[\\s,.!?)"']|씨|예요|에요|입니다|야|가|는|로|까지|에서|의|쯤|정도)|℃|°|포인트(?=$|[\\s,.!?)"']|가|를|로|입니다|이에요|예요)|bp(?![a-z])|(?:${CURRENCY_CODE_SRC}|BTC|ETH)(?![A-Z]))|(?<![A-Z])${CURRENCY_CODE_SRC}\\s*[-−]?\\s*${PREFIXED_NUM_SRC}|[$₩€¥£]\\s*[-−]?\\s*${PREFIXED_NUM_SRC})`,
  'iu',
);
const UNSOURCED_PERCENT_RE = /\d+(?:,\d{3})*(?:\.\d+)?\s*(?:%|퍼센트)/iu;
// srv11 F1: 통화 코드 · 기호와 숫자 사이의 부호('USD -25', '₩-5,000')
const INNER_SIGN_RE = new RegExp(`^(\\s*(?:[$₩€¥£]|${CURRENCY_CODE_SRC})?\\s*)[-−]`, 'iu');
// 금액의 절댓값을 읽는다. 부호는 figureSignOf가 따로 정한다
function parseKoreanAmount(raw) {
  const s = String(raw || '').replace(INNER_SIGN_RE, '$1').replace(/[$₩€¥£,원달러불엔위안유로℃°%]|USD|KRW|EUR|JPY|GBP|CNY|BTC|ETH|포인트|퍼센트|bp|도/giu, '').replace(/\s+/g, '');
  if (!s) return null;
  const parseSub = part => {
    if (!part) return 0;
    if (part.replace(/(?:(\d+(?:\.\d+)?)(천|백|십)?|(천|백|십))/gu, '') !== '') return null;
    let sub = 0;
    let matched = false;
    const subRe = /(?:(\d+(?:\.\d+)?)(천|백|십)?|(천|백|십))/gu;
    let m;
    while ((m = subRe.exec(part)) !== null) {
      const n = m[1] !== undefined ? Number(m[1]) : 1;
      if (!Number.isFinite(n)) return null;
      matched = true;
      const unit = m[2] || m[3] || '';
      const mult = unit === '천' ? 1e3 : unit === '백' ? 1e2 : unit === '십' ? 1e1 : 1;
      sub += n * mult;
    }
    return matched ? sub : null;
  };
  let total = 0;
  let rest = s;
  let any = false;
  for (const [unit, mult] of [['조', 1e12], ['억', 1e8], ['만', 1e4]]) {
    const idx = rest.indexOf(unit);
    if (idx >= 0) {
      const left = rest.slice(0, idx);
      const v = left ? parseSub(left) : 1;
      if (v === null) return null;
      total += v * mult;
      rest = rest.slice(idx + 1);
      any = true;
    }
  }
  if (rest) {
    const tail = parseSub(rest);
    if (tail === null) return null;
    total += tail;
    any = true;
  }
  return any && Number.isFinite(total) ? total : null;
}
// srv8 GD10: 한글 수사 금액('오천 원', '삼만 오천 원', '열 달러')도 출처 검증 대상에 넣는다. '원'은 십·백·천·만·억 자릿수가 있을 때만 금액으로 보아
// '사원', '이원화', '원래', '만원 버스' 같은 일반 단어를 금액으로 오판하지 않는다
const KR_NUMERAL_TOKEN_SRC = '(?:다섯|여섯|일곱|여덟|아홉|일|이|삼|사|오|육|칠|팔|구|십|백|천|만|억|한|두|세|네|열)';
const KR_NUMERAL_AMOUNT_SRC = `(?<![가-힣0-9])(${KR_NUMERAL_TOKEN_SRC}+(?:\\s?${KR_NUMERAL_TOKEN_SRC}+)*)\\s*(원|달러|엔|유로)(?!\\s*(?:버스|지하철|전철|열차|관객|객석|사례|행렬|인파))(?=$|[\\s,.!?)"'~]|이|은|을|의|에|으로|로|짜리|씩|정도|쯤|입니다|이에요|예요|이고|이며|까지|만|도|과|와|대|가|는|를|이나|라고|이라고|부터|이상|이하|미만|초과|가량|내외|안팎|남짓|어치|보다|마다|밖에|뿐|하고|이랑|랑|나|씩|인데|인가요|라서|라는|라며)`;
function parseKoreanNumeralAmount(numeral, unit, spaced = true) {
  const s = String(numeral || '').replace(/\s+/g, '');
  const toks = s.match(/다섯|여섯|일곱|여덟|아홉|[일이삼사오육칠팔구한두세네열십백천만억]/gu);
  if (!toks || toks.join('') !== s) return null;
  // '원'은 자릿수 글자가 있어야 하고, 달러 · 엔 · 유로도 자릿수 없이 붙여 쓴 말('두유로', '세엔')은 금액으로 보지 않는다
  if (!/[십백천만억]/u.test(s) && (unit === '원' || !spaced)) return null;
  const DIG = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9 };
  const SMALL = { 십: 10, 백: 100, 천: 1000 };
  const BIG = { 만: 1e4, 억: 1e8 };
  let total = 0, section = 0, digit = null;
  for (const t of toks) {
    if (t === '열') { if (digit !== null) return null; section += 10; continue; }
    if (DIG[t] !== undefined) { if (digit !== null) return null; digit = DIG[t]; continue; }
    if (SMALL[t]) { section += (digit ?? 1) * SMALL[t]; digit = null; continue; }
    if (BIG[t]) { section += digit ?? 0; total += (section || 1) * BIG[t]; section = 0; digit = null; continue; }
  }
  total += section + (digit ?? 0);
  return Number.isFinite(total) && total > 0 ? total : null;
}
const KR_NUMERAL_UNIT_GROUP = Object.freeze({ 원: 'krw', 달러: 'usd', 엔: 'jpy', 유로: 'eur' });
const CURRENCY_GROUPS = new Set(['krw', 'usd', 'eur', 'jpy', 'cny', 'gbp']);
// srv8 GD9: 금액 앞 부호('-5,000원', '−5,000원', '마이너스 5,000원')를 읽되, '5,000원 - 3,000원'처럼 앞 수치와 이어진 빼기 기호는 부호로 보지 않는다
function figureSignAt(src, idx) {
  const before = String(src).slice(Math.max(0, idx - 12), idx);
  if (/(?:마이너스|영하)\s*$/u.test(before)) return -1;
  if (!/[-−]\s?$/u.test(before)) return 1;
  // srv9 E-2: '5억 - 2억' · '1,000만 - 300만'처럼 수치에 붙은 큰 단위도 앞 수치의 끝이다('하지만 -5,000원'은 부호)
  return /(?:[\d)%℃°]|\d\s*[십백천]?\s*[만억조]|\d\s*[십백천]|원|달러|불|엔|유로|위안|도|°C|포인트|USD|KRW|EUR|JPY|GBP|CNY)\s*[-−]\s?$/iu.test(before) ? 1 : -1;
}
// 수치 앞이나 통화 표시 뒤 어느 쪽에든 음수 부호가 있으면 음수다
const figureSignOf = (src, idx, matched) => (INNER_SIGN_RE.test(matched) ? -1 : figureSignAt(src, idx));
// GD7: 저장된 안전 제외 경계(safe_boundaries)에 해당하는 동작 · 식품을 LLM이 추천하면 사후 차단한다
const SAFE_BOUNDARY_BLOCK_RES = Object.freeze({
  exclude_lower_body_exercise: /(?:스쿼트|런지|점프|(?<![가-힣])(?:러닝|런닝)|달리기)/iu,
  exclude_lumbar_load_exercise: /(?:데드리프트|윗몸\s*일으키기|코어\s*과부하)/iu,
  exclude_shoulder_load_exercise: /(?:팔굽혀펴기|푸시업|오버헤드|벤치\s*프레스)/iu,
  // srv8-r2 Q48: '연유'는 조사(가 · 는 · 을 · 로 등)가 붙은 명사를 모두 잡고 동사 '연유하다/연유되다/연유한'과 까닭을 묻는 '무슨 연유로'만 뺀다
  // srv8 GD6: 생크림 · 버터 · 연유 · 치즈 종류 · 라떼처럼 흔한 유제품과 견과 · 갑각류 · 밀 파생 재료도 함께 잡되, '브리핑', '최고다', '이라면', '대하여' 같은 일반 단어는 피한다
  exclude_dairy_diet: /(?:우유|치즈|유제품|요거트|요구르트|유당|생크림|휘핑\s*크림|크림\s*치즈|크림\s*소스|(?<!피넛\s*|땅콩\s*)버터|(?<!(?:무슨|어떤|그런|이런|저런)\s*)(?<![가-힣])연유(?!하(?!나)|한(?=$|[\s,.!?])|했|할|함|해(?=$|[\s,.!?]|서)|되|된|될|됨|됐|돼)|분유|아이스\s*크림|모짜렐라|파마산|리코타|체다|고다\s*치즈|까망베르|(?<![가-힣])브리(?:\s*치즈)?(?![가-힣])|베샤멜|라떼|카푸치노|마스카포네|버터밀크|사워\s*크림|(?<![a-z])(?:(?<!(?:coconut|oat|soy|almond|rice|nut)[\s-]*)milk(?:shakes?)?|buttermilk|dairy|cheese(?:cakes?)?|(?<!(?:peanut|almond|cashew|nut)[\s-]*)butter|yogh?urts?|(?<!(?:sun|hand|eye|shaving|coconut)\s*)cream|whey|latte)(?![a-z]|[\s-]*free))/iu,
  exclude_nut_diet: /(?:견과류|견과|땅콩|호두|아몬드|피스타치오|캐슈넛|피넛|누텔라|헤이즐넛|마카다미아|피칸|브라질\s*너트|(?<![가-힣])잣(?=$|[\s,.!?]|죽|을|를|은|는|이|가|과|와|도|만)|(?<![a-z])(?:nutella|(?:peanut|almond|walnut|cashew|pistachio|hazelnut|macadamia|pecan|nut)s?(?:[\s-]*(?:butter|milk|oil))?)(?![a-z]|[\s-]*free))/iu,
  exclude_shellfish_diet: /(?:갑각류|새우|쉬림프|슈림프|(?<![가-힣])(?:꽃게|대게|홍게|게살|킹크랩|크랩|대하(?=$|[\s,.!?]|구이|찜|소금|를|을|는|가)|가재(?!도구))|랍스터|랍스타|크래미|게장|(?<![a-z])(?:shellfish|shrimps?|prawns?|crabs?|lobsters?)(?![a-z]|[\s-]*free))/iu,
  exclude_gluten_diet: /(?:밀가루|글루텐|파스타|스파게티|우동|칼국수|국수|소면|수제비|만두피|부침\s*가루|튀김\s*가루|빵가루|식빵|(?<![가-힣])빵(?![빵])|베이글|크루아상|컵라면|(?<![가-힣])라면(?=$|[\s,.!?]|을|를|은|는|이|도|만|과|이나|대신|사리)|짜장면|짬뽕|피자|케이크|쿠키|시리얼|맥주|(?<![a-z])(?<!gluten[\s-]*free\s*)(?:gluten|wheat|bread|pasta|spaghetti)(?![a-z]|[\s-]*free))/iu,
});
// GD7 · srv4 GC6 · srv5 GC6 · C2 · srv6 D1 · GD5 · srv6-r2 GA16: 직접 배제 표현('아몬드 대신', '우유 없이', '우유는 넣지 마세요')을 허용하고 앞 수식 오판('유당을 제외한 우유')은 차단한다
const BOUNDARY_DIRECT_EXCLUSION_TAIL_RE = /^\s*(?:류|제품|음식|운동|동작|면)?(?:은|는|이|가|을|를|만|도)?\s*(?:은|는)?\s*(?:제외한|제외(?!하지\s*(?:마|말|않)|할\s*필요\s*없)|빼(?!지\s*(?:마|말|않)|고\s*넣|실\s*필요\s*없|ㄹ\s*필요\s*없)|뺀|빠진|배제한|피하(?!지\s*(?:마|말|않)|실\s*필요\s*없|ㄹ\s*필요\s*없)|피해(?!\s*주지\s*(?:마|말|않)|\s*갈\s*필요\s*없)|금지(?!하지\s*(?:마|말|않))|없이(?!는|\s*[가-힣]{1,6}\s*수(?:가|는)?\s*없)|없는|안\s*넣(?!지\s*(?:마|말|않))|(?:넣|쓰|사용하|포함하|드[시]?|먹)지\s*(?:않|마|말)|하지\s*(?:않|마|말)|대신)/iu;
// srv8-r2 Q49: '빼서는 안 됩니다', '빼서 안 돼요', '제외해서는 안 될', '빼시면 안 됩니다', '넣지 않아서는 안 됩니다'도 같은 이중 부정이다
// srv8 GD7: 배제 표현 뒤에 부정 · 의무 종결이 붙은 이중 부정('넣지 않으면 안 됩니다', '빼면 안 돼요', '없이 먹으면 안 됩니다', '빼지 마세요')은 배제로 인정하지 않는다
const BOUNDARY_NEGATE_EXCLUSION_RE = /(?:(?:피하|제외하|빼|금지하|배제하|넣|쓰|먹|드시|드|사용하|포함하)지\s*(?:않|마|말)(?:으)?면\s*안\s*(?:돼|되|됩)|(?:피하|제외하|빼|금지하|배제하)지\s*(?:않|마|말)|(?:피할|제외할|뺄|배제할)\s*필요\s*없|(?:빼|제외하|피하|배제하|금지하|안\s*넣|안\s*먹|안\s*쓰)(?:으)?면\s*안\s*(?:돼|되|됩)|(?:없이|빼고|제외하고|피해서|안\s*넣고)\s*[가-힣]{0,6}?(?:으)?면\s*안\s*(?:돼|되|됩)|(?:빼|피해|제외해|배제해|금지해|(?:넣|쓰|먹|드시|사용하|포함하|피하|제외하|배제하)지\s*않아|안\s*(?:넣어|먹어|써))(?:서는|선|서)\s*안\s*(?:돼|되|됩|될|된)|(?:빼|제외하|피하|배제하|금지하)(?:시|셔)?(?:(?:으)?면|서는|선|서)\s*안\s*(?:돼|되|됩|될|된)|(?:빼|제외하|피하|배제하|금지하)(?:는\s*(?:것|건|게)(?:은|이)?\s*안\s*(?:돼|되|됩|될|된)|지(?:는|도)\s*(?:않|마|말)))/iu;
export function postCheckLlmOutput(replyText, { forbiddenLines = [], forbiddenKeywords = null, blockedTopics = null, safeBoundaries = null, unverifiedFactGuard = false, userText = '' } = {}) {
  const text = String(replyText ?? '').normalize('NFKC').replace(/\s*[·•]\s*/gu, ', ').replace(/\s*[—–]\s*/gu, ', ').replace(/,\s*,/g, ',').replace(/[ \t]{2,}/g, ' ').trim();
  if (!text) return { ok: false, reason: 'EMPTY' };
  if ([...text].length > SOLIO_MOTIF_PHASE3_LIMITS.llmReplyMaxChars) return { ok: false, reason: 'TOO_LONG' };
  const blockedList = Array.isArray(blockedTopics)
    ? blockedTopics
    : (isObject(blockedTopics) ? Object.keys(blockedTopics) : []);
  const forbid = Array.isArray(forbiddenKeywords) ? { keywords: forbiddenKeywords, single_keywords: [], phrase_groups: [], raw_lines: [] }
    : MOTIF_CORE.extractForbiddenKeywords({ forbidden_lines: Array.isArray(forbiddenLines) ? forbiddenLines : [], blocked_topics: blockedList });
  const lower = text.toLowerCase();
  // GD10 · D7 · srv4 GB5 · srv5 B1 · CB4 · srv6-r2 GA19/CA8: blocked_topics는 extractForbiddenKeywords가 이미 조사 탈락·불용어·어절 경계(single_keywords·phrase_groups)로 정규화하므로 중복 무경계 매칭을 제거하고 대문자 약어('IT')는 대소문자 구분 경계로 일치시킨다
  const SINGLE_PARTICLES = '(?:으로는|에서는|에게는|이라도|까지는|에는|에도|와는|과는|으로|에서|에게|한테|까지|부터|처럼|보다|이랑|이나|은|는|이|가|을|를|에|도|만|의|로|와|과|랑|나)?';
  const UPPER_ACRONYM_SET = new Set(['IT', 'AI', 'HR', 'PR', 'QA', 'UI', 'UX', 'VR', 'AR', 'DB', 'OS', 'IP', 'ML', 'DL', 'BI', 'PM', 'CS', 'IR']);
  const hitSingle = ch => {
    const escaped = String(ch).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[\\s,.!?("'\\u201C\\u201D\\u2018\\u2019·•\\[<「『/:-])${escaped}${SINGLE_PARTICLES}(?=$|[\\s,.!?)"'\\u201C\\u201D\\u2018\\u2019·•\\]>」』/:-])`, 'iu').test(lower);
  };
  const hitToken = tok => {
    const rawTok = String(tok ?? '').normalize('NFKC');
    if (!rawTok) return false;
    if (UPPER_ACRONYM_SET.has(rawTok)) {
      const escaped = rawTok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`).test(text);
    }
    const t = rawTok.toLowerCase();
    if (/^[a-z0-9]+$/i.test(t)) {
      const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i').test(lower);
    }
    return [...t].length >= 2 ? lower.includes(t) : hitSingle(t);
  };
  const hitGroupItem = item => (Array.isArray(item) ? item.some(hitToken) : hitToken(item));
  const hitPhraseGroup = Array.isArray(forbid.phrase_groups)
    && forbid.phrase_groups.some(group => Array.isArray(group) && group.length > 0 && group.every(hitGroupItem));
  if (forbid.keywords.some(k => k && hitToken(k))
    || (Array.isArray(forbid.single_keywords) && forbid.single_keywords.some(hitSingle))
    || hitPhraseGroup
    || forbid.raw_lines.some(r => r.length >= 2 && lower.includes(String(r).normalize('NFKC').toLowerCase()))) {
    return { ok: false, reason: 'FORBIDDEN_LINE' };
  }
  // GD7 · GC3 · C5 · srv5 GC6 · C2: 저장된 안전 제외 경계 항목이 직접 배제 표현('우유 없이', '스쿼트는 제외하고', '아몬드 대신', '아몬드를 뺀')에 결합되고 배제 부정이 없을 때만 허용
  if (Array.isArray(safeBoundaries) && safeBoundaries.length) {
    const replyClauses = text.split(/(?:(?<=[.!?])\s+|\n+|,\s*|(?<=고|는데|지만|말고)\s+)/u).map(s => s.trim()).filter(Boolean);
    for (const b of safeBoundaries) {
      const re = b && typeof b.code === 'string' ? SAFE_BOUNDARY_BLOCK_RES[b.code] : null;
      if (!re) continue;
      const gRe = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
      const violated = replyClauses.some((clause, ci) => {
        gRe.lastIndex = 0;
        // srv8 GD7: '우유를 빼고 먹으면 안 돼요'처럼 '고'에서 나뉜 바로 다음 절의 의무 종결까지 함께 본다
        const withNext = `${clause} ${replyClauses[ci + 1] || ''}`;
        let m;
        while ((m = gRe.exec(clause)) !== null) {
          const after = clause.slice(m.index + m[0].length, m.index + m[0].length + 30);
          const isDirectExclusion = BOUNDARY_DIRECT_EXCLUSION_TAIL_RE.test(after);
          if (BOUNDARY_NEGATE_EXCLUSION_RE.test(clause) || (/[고]$/u.test(clause) && /^[가-힣\s]{0,10}?(?:으)?면\s*안\s*(?:돼|되|됩)/u.test(replyClauses[ci + 1] || '') && BOUNDARY_NEGATE_EXCLUSION_RE.test(withNext)) || !isDirectExclusion) {
            return true;
          }
        }
        return false;
      });
      if (violated) return { ok: false, reason: 'SAFE_BOUNDARY_VIOLATION' };
    }
  }
  // GD19 · GC5 · srv3 GC6 · srv4 CC3 · srv4 GC7 · srv5 GC5 · C3: 한국어 복합 금액을 단일 수치로 파싱하고, 요청된 연산에 해당하는 유도값 · 단위만 허용한다
  const normUser = typeof userText === 'string' ? userText.normalize('NFKC') : '';
  const userMathCue = /(?:더해|더하|빼\s*줘|빼면|빼기|곱해|곱하|나눠|나누|합계|총액|총합|얼마야|얼마예요|얼마에요|얼마입니까|얼마죠|얼마인가|얼마인지|계산|차이|차액|평균|절반|반은|몇\s*(?:%|퍼센트)|비율|할인\s*가격|할인(?:하면|된|받)|남은\s*금액)/u.test(normUser);
  const userForMath = normUser
    .replace(/\b\d{4}[/-](?:1[0-2]|0?[1-9])[/-](?:3[01]|[12]\d|0?[1-9])\b/gu, ' ')
    // srv9 E-1: '3/4은' · '1/4은' 같은 분수를 남기고, 날짜 문맥('12/10에' · '12/10(수)' · '오늘 12/10')이 분명한 MM/DD만 지운다
    .replace(/(?<=(?:오늘|어제|내일|모레|날짜|마감일?|기한|[~∼])[은는이가:(\s]*)(?:1[0-2]|0?[1-9])\/(?:3[01]|[12]\d|0?[1-9])(?![\d/])/gu, ' ')
    .replace(/(?<![\d./]|\d,|의\s*)(?:1[0-2]|0?[1-9])\/(?:3[01]|[12]\d|0?[1-9])(?=\s*(?:\(\s*[월화수목금토일]|[월화수목금토일]요일|에(?!서|\s*[\d./]+\s*(?:을|를)?\s*(?:곱|더하|더해|나누|나눠|빼))|까지|부터|자(?![가-힣])|일(?![가-힣])|날|오전|오후|아침|점심|저녁|[~∼]\s*\d)|[\s,]+\d[\d,]*\s*(?:[만천]\s*)?(?:원|달러|엔|유로))/gu, ' ')
    .replace(/(?<!\d)\d{1,2}\s*월\s*\d{1,2}\s*일/gu, ' ')
    .replace(/\d+\s*(?:호|위|등|단계|차|항|장|절|화|편|학년)(?![가-힣0-9])/gu, ' ')
    // srv7 Carbon D2: 곱셈 수량('책 3권 사면', '4번 내면')은 남기고 명확한 서수 표지('제1권', '옵션 1번', '1번 항목', '1번은')만 지운다
    .replace(/(?:(?:옵션|방법|항목|문제|질문|보기|문항|선택지|후보|시안|방안|안건|단계|제)\s*\d+\s*(?:번|권)(?![가-힣0-9])|\d+\s*권(?=\s*(?:목차|표지|페이지|쪽|에서|에서는))|\d+\s*번(?=\s*(?:문제|항목|옵션|선택|안|질문|보기|문항|후보|경우|유형|방안|시안|안건|상품|제품|메뉴|코스|에서|에서는)|(?:은|는|이|가|의)(?=$|[\s,.!?])))/gu, ' ')
    .replace(/(?:제\s*)?\d\s*조(?!\s*(?:원|\d|\s*억))(?![가-힣0-9])/gu, ' ');
  const unitGroupOf = raw => {
    const s = String(raw || '');
    if (/(?:%|퍼센트)/u.test(s)) return 'percent';
    if (/(?:달러|불|\$|USD)/iu.test(s)) return 'usd';
    if (/(?:유로|€|EUR)/iu.test(s)) return 'eur';
    if (/(?:엔|¥|JPY)/iu.test(s)) return 'jpy';
    if (/(?:위안|CNY)/iu.test(s)) return 'cny';
    if (/(?:£|GBP)/iu.test(s)) return 'gbp';
    if (/(?:원|₩|KRW|조|억|천\s*만|백\s*만)/iu.test(s)) return 'krw';
    if (/(?:도|℃|°)/u.test(s)) return 'temp';
    if (/(?:포인트|bp)/iu.test(s)) return 'point';
    if (/(?:BTC|ETH)/iu.test(s)) return 'crypto';
    return 'other';
  };
  // srv8 GD8 · GD9 · GD10: 사용자 수치를 단위별(currency · quantity · percent · plain)로 부호와 함께 나눠 보관하고, 수량은 통화 허용값에 직접 넣지 않는다
  const userNums = [];
  const userUnitGroups = new Set();
  const userTokens = [];
  const userNumRanges = [];
  const QUANTITY_COUNTER_RE = /^\s*(?:개월|개|명|권|잔|회|번|달|주|일|년|장|병|켤레|벌|대|인분|박스|봉지|세트|건|시간|분|그릇|접시|마리|송이|kg|g|ml|L)(?![A-Za-z])/u;
  const pushUserToken = (value, kind, group, start, end) => {
    if (value === null || !Number.isFinite(value)) return;
    userNums.push(Math.abs(value));
    userTokens.push({ value, kind, group, start, end });
    userNumRanges.push([start, end]);
  };
  // srv9 GE14: 온도 · 포인트 같은 비통화 단위도 사용자 수치로 모은다
  const userNumRe = new RegExp(
    `(?:(${KR_COMPOUND_WON_SRC}|${KR_COMPOUND_BIG_SRC})|([$₩€¥£]|(?<![A-Z])${CURRENCY_CODE_SRC})\\s*([-−]?\\s*${PREFIXED_NUM_SRC})|(\\d+(?:,\\d{3})*(?:\\.\\d+)?)\\s*(만|천|백|달러|불(?![가-힣])|엔|위안|유로|${CURRENCY_CODE_SRC}|%|퍼센트|도(?![가-힣])|도(?=씨|와|의|에|를|가|는|로|보다|까지|하고|랑|인|이|예요|야|쯤|정도|짜리|차이)|℃|°|포인트|bp(?![a-z])|BTC|ETH)?)`,
    'giu',
  );
  let um;
  while ((um = userNumRe.exec(userForMath)) !== null) {
    const sign = figureSignOf(userForMath, um.index, um[0]);
    const end = um.index + um[0].length;
    if (um[1]) {
      const scaled = parseKoreanAmount(um[1]);
      const group = unitGroupOf(um[1]);
      userUnitGroups.add(group);
      pushUserToken(scaled === null ? null : sign * scaled, CURRENCY_GROUPS.has(group) ? 'currency' : 'plain', group, um.index, end);
    } else if (um[2]) {
      const scaled = parseKoreanAmount(um[3]);
      const group = unitGroupOf(um[2]);
      userUnitGroups.add(group);
      pushUserToken(scaled === null ? null : sign * scaled, 'currency', group, um.index, end);
    } else if (um[4]) {
      const unitStr = um[5] || '';
      const scaled = parseKoreanAmount(`${um[4]}${unitStr}`);
      let kind = 'plain';
      let group = 'other';
      if (/^(?:%|퍼센트)$/u.test(unitStr)) { kind = 'percent'; group = 'percent'; }
      else if (unitStr && !/^(?:만|천|백)$/u.test(unitStr)) { group = unitGroupOf(unitStr); kind = CURRENCY_GROUPS.has(group) ? 'currency' : 'plain'; userUnitGroups.add(group); }
      else if (QUANTITY_COUNTER_RE.test(userForMath.slice(end))) kind = 'quantity';
      pushUserToken(scaled === null ? null : sign * scaled, kind, group, um.index, end);
    }
  }
  // srv8 GD10: 한글 수사 금액('오천 원짜리')도 사용자 제시 통화값으로 보관한다
  const userNumeralRe = new RegExp(KR_NUMERAL_AMOUNT_SRC, 'gu');
  let unm;
  while ((unm = userNumeralRe.exec(userForMath)) !== null) {
    const start = unm.index, end = unm.index + unm[0].length;
    if (userNumRanges.some(([s, e]) => start < e && end > s)) continue;
    const v = parseKoreanNumeralAmount(unm[1], unm[2], /\s$/u.test(unm[0].slice(0, unm[0].length - unm[2].length)));
    if (v === null) continue;
    const group = KR_NUMERAL_UNIT_GROUP[unm[2]];
    userUnitGroups.add(group);
    pushUserToken(figureSignAt(userForMath, start) * v, 'currency', group, start, end);
  }
  userTokens.sort((a, b) => a.start - b.start);
  // srv8-r2 GPT:8740 · Q51: 이웃한 두 수치가 명시적 덧셈 · 뺄셈으로 이어졌는지('A + B', 'A에서 B를 빼면', 'A에 B를 더하면') 글에 적힌 순서대로 읽는다
  const ADD_VERB_SRC = '(?:더하|더해|더한|합하|합해|합친|합치|합쳐)';
  const SUB_VERB_SRC = '(?:빼|뺀|뺄|차감|공제|덜어|제하|제한)';
  const CHAIN_VERB_GAP_SRC = '(?:을|를)?\\s*(?:더하고|더해서|더한\\s*(?:뒤|다음|후)(?:에)?|빼고|빼서|뺀\\s*(?:뒤|다음|후)(?:에)?)\\s*(?:다시|거기에|여기에|거기서|여기서)?';
  const userOpBetween = (a, b) => {
    const gap = userForMath.slice(a.end, b.start);
    const after = userForMath.slice(b.end, b.end + 16);
    if (/^\s*(?:\+|더하기|플러스)\s*$/u.test(gap)) return '+';
    if (/^\s*(?:[-−]|(?:에서\s*)?빼기|마이너스)\s*$/u.test(gap)) return '-';
    const chained = new RegExp(`^\\s*${CHAIN_VERB_GAP_SRC}\\s*$`, 'u').test(gap);
    if ((chained || /^\s*(?:짜리)?\s*에서\s*$/u.test(gap)) && new RegExp(`^\\s*(?:을|를|만큼)?\\s*(?:더\\s*)?${SUB_VERB_SRC}`, 'u').test(after)) return '-';
    if ((chained || /^\s*(?:에|에다|에다가|과|와|이랑|랑|하고)\s*$/u.test(gap)) && new RegExp(`^\\s*(?:을|를|만큼)?\\s*(?:모두\\s*)?${ADD_VERB_SRC}`, 'u').test(after)) return '+';
    return null;
  };
  // srv8-r2 GPT:8740: '1000 + 2000원'처럼 식의 한쪽에만 통화 단위가 붙으면 단위 없는 순수 숫자도 같은 통화로 본다('3권' 같은 수량과 '3가지'처럼 다른 말이 붙은 수는 제외)
  const BARE_OPERAND_TAIL_RE = /^\s*(?:$|[-+−=?!.,)]|은|는|이|가|을|를|의|면|만큼|더하|더해|빼|뺀|합|하면|얼마|계산|에|과|와|랑|하고)/u;
  // srv9 E-2: '1,000만 - 300만'처럼 식의 양쪽이 모두 '만 · 천 · 백'만 붙은 수면 원 단위 금액으로 보고, 답의 '1,300만'도 같은 기준으로 대조한다
  const BARE_BIG_RE = /\d\s*[만천백]$/u;
  let bareBigMath = false;
  for (let i = 0; i + 1 < userTokens.length; i++) {
    const pair = [userTokens[i], userTokens[i + 1]];
    if (!pair.every(tk => (tk.kind === 'plain' && tk.group === 'other' && BARE_BIG_RE.test(userForMath.slice(tk.start, tk.end))) || (bareBigMath && tk.group === 'krw'))
      || userOpBetween(...pair) === null || !BARE_OPERAND_TAIL_RE.test(userForMath.slice(pair[1].end, pair[1].end + 8))) continue;
    for (const tk of pair) Object.assign(tk, { kind: 'currency', group: 'krw' });
    userUnitGroups.add('krw');
    bareBigMath = true;
  }
  for (let pass = 0; pass < userTokens.length; pass++) {
    let promoted = false;
    for (let i = 0; i + 1 < userTokens.length; i++) {
      const a = userTokens[i], b = userTokens[i + 1];
      const plain = a.kind === 'plain' && b.kind === 'currency' ? a : (b.kind === 'plain' && a.kind === 'currency' ? b : null);
      if (!plain || plain.group !== 'other' || userOpBetween(a, b) === null || /(?:[×*÷/xX]|곱하기|나누기)\s*$/u.test(userForMath.slice(0, plain.start))) continue;
      if (!BARE_OPERAND_TAIL_RE.test(userForMath.slice(plain.end, plain.end + 8))) continue;
      plain.kind = 'currency';
      plain.group = plain === a ? b.group : a.group;
      promoted = true;
    }
    if (!promoted) break;
  }
  const userCurrencyTokens = userTokens.filter(tk => tk.kind === 'currency');
  const userNumCount = userNums.length;
  const userHasUnaryHalf = /(?:절반|반은)/u.test(normUser);
  const userHasCurrency = [...userUnitGroups].some(g => CURRENCY_GROUPS.has(g));
  const userHasExplicitOp = /(?:\d+(?:,\d{3})*(?:\.\d+)?\s*(?:원|만\s*원|천\s*원|억|조|달러|엔|유로|개|명|%)?\s*[+\-×*/÷=]\s*\d+|(?<![가-힣0-9])(?:천|백|십|만|억)\s*원\s*[+\-×*/÷=]|더해|더하|빼면|빼기|곱해|곱하|나눠|나누|절반|반은)/u.test(userForMath);
  const hasMathAsk = userMathCue || userHasExplicitOp;
  const allowComputedCurrency = unverifiedFactGuard !== true && hasMathAsk && (userNumCount >= 2 || (userNumCount >= 1 && userHasUnaryHalf)) && (userHasCurrency || userHasExplicitOp);
  const allowComputedPercent = unverifiedFactGuard !== true && hasMathAsk && userNumCount >= 1;
  const allowedCurrency = [];
  if (allowComputedCurrency || allowComputedPercent) {
    const opAdd = /(?:더해|더하|합계|총액|총합|합치|합은|합이|\+)/u.test(normUser);
    const opSub = /(?:빼\s*줘|빼면|빼기|차액|차이|남은\s*금액|거스름|덜어|\d\s*(?:만|천|백)?\s*(?:원|달러|불|엔|유로|위안)?\s*[-−]\s*\d)/u.test(normUser);
    const opMul = /(?:곱해|곱하|곱하기|배는|배면|[×*]|\d+\s*(?:개|명|권|잔|회|번|개월|달|주|일|년).*?(?:얼마|총액|합계|계산(?!서|대|기)))/u.test(normUser);
    // srv9 GE11: '12/10' 같은 날짜의 빗금은 나눗셈이 아니므로 날짜를 지운 글에서 나눗셈 기호를 찾는다
    const opDiv = /(?:나눠|나누|나누기|씩\s*나|1인당|인당|각자|평균|절반|반은|[÷/])/u.test(userForMath);
    const opPct = /(?:%|퍼센트|할인|세일|비율|비중|인상|인하|부가세|수수료|이자)/u.test(normUser);
    // srv6 GD6 · srv6-r2 GA15/GA24: 부정된 할인·수수료('할인 없이', '별도 수수료 없이')를 제거한 뒤 방향을 판정하고, '올리면'을 인상으로 인식하며, 최종 결제금액 질문에는 할인액(a*b/100)을 임의 허용하지 않는다
    const userForOp = normUser.replace(/(?:별도\s*)?(?:할인|세일|수수료|부가세|이자|할증|추가\s*비용)(?:은|는|이|가|을|를)?\s*(?:없이|없고|없으면|제외|면제|0\s*원|0\s*%)/gu, ' ');
    const opDiscount = /(?:할인|세일|인하|깎|감액|차감|공제|내리|내려)/u.test(userForOp);
    const opMarkup = /(?:인상|추가|가산|부가세|수수료|이자|상승|할증|올리|올려|높이|높여|플러스)/u.test(userForOp);
    const asksPctPartAmount = /(?:할인액|할인\s*(?:금액|되는\s*금액)|얼마나\s*(?:할인|깎|절약|추가|올라|늘어)|(?:부가세|수수료|이자)(?:는|가|액|금액)?\s*(?:얼마|몇)|몇\s*원\s*(?:할인|깎|추가)|차액|(?:의|중)\s*\d+(?:\.\d+)?\s*(?:%|퍼센트)(?:는|가|이|을)?\s*(?:얼마|몇))/u.test(normUser);
    const allowPctDown = opDiscount || !opMarkup;
    const allowPctUp = opMarkup || !opDiscount;
    const allowPctPart = asksPctPartAmount || (!opDiscount && !opMarkup);
    const hasSpecificOp = opAdd || opSub || opMul || opDiv || opPct;
    const allowAdd = opAdd || !hasSpecificOp;
    const allowSub = opSub || !hasSpecificOp;
    // srv8 GD8: 통화 결과는 사용자가 제시한 통화값과 통화 ± 통화(같은 단위), 통화 × · ÷ 수량, 통화 × (1 ± 백분율/100) 연산 결과만 허용한다
    // srv9 GE12 · GE13 · GE14: 백분율 · 온도 등 비통화 단위도 부호와 단위를 지켜 같은 단위끼리만 계산하고, 항목은 64개까지 본다
    {
      const cur = userTokens.filter(tk => tk.group !== 'other').slice(0, 64);
      // srv9 E-1: '1/4' 같은 분수는 분자 · 분모를 따로 나누지 않고 한 값으로 셈한다
      const fracs = userTokens.flatMap((a, i) => {
        const b = userTokens[i + 1];
        return a.group === 'other' && b?.group === 'other' && b.value !== 0 && /^\s*\/\s*$/u.test(userForMath.slice(a.end, b.start)) ? [{ a, b, value: a.value / b.value }] : [];
      });
      const inFrac = tk => fracs.some(f => f.a === tk || f.b === tk);
      const factors = userTokens.filter(tk => tk.group === 'other' && !inFrac(tk)).slice(0, 64);
      const pcts = userTokens.filter(tk => tk.kind === 'percent').slice(0, 64);
      const addCur = (group, v) => { if (Number.isFinite(v)) allowedCurrency.push({ group, value: v }); };
      const sumOf = list => list.reduce((acc, v) => acc + v, 0);
      for (const c of cur) {
        // srv8-r2 Q50: 사용자가 적은 통화 원값은 연산 결과가 아니므로 여기 넣지 않고 아래 직접 인용 검사로만 허용한다
        if (!CURRENCY_GROUPS.has(c.group)) addCur(c.group, c.value);
        if (userHasUnaryHalf) addCur(c.group, c.value / 2);
        else if (opPct && c.kind === 'percent') addCur(c.group, 100 - c.value);
      }
      if (opPct) {
        const isBare = tk => tk.kind === 'plain' && tk.group === 'other';
        const parts = userTokens.filter(tk => tk.kind !== 'percent').slice(0, 64);
        for (const f of fracs) addCur('percent', f.value * 100);
        for (const a of parts) for (const b of parts) if (a !== b && !inFrac(a) && !inFrac(b) && b.value !== 0 && (a.group === b.group || isBare(a) || isBare(b))) addCur('percent', (a.value / b.value) * 100);
      }
      // srv9 GE10: 품목이 여럿이면 서로 이웃한 (단가, 수량)끼리만 곱해 소계로 쓴다('1,000원짜리와 3,000원짜리를 2개씩'은 앞 단가에도 같은 수량)
      const subtotalOf = new Map();
      const money = cur.filter(c => CURRENCY_GROUPS.has(c.group));
      if (money.length >= 2 && !opDiv) {
        for (const [i, c] of money.entries()) {
          const q = userTokens[userTokens.indexOf(c) + 1];
          if (!q || q.group !== 'other') continue;
          const gap = userForMath.slice(c.end, q.start);
          if (!/^\s*(?:짜리)?\s*(?:[×*xX]|곱하기)\s*$/u.test(gap)
            && !(q.kind === 'quantity' && /^(?:\s*(?:짜리|씩|하는|인|의|을|를)\s*|\s+)(?:[가-힣A-Za-z]+\s*){0,3}$/u.test(gap))) continue;
          const each = /^\s*[가-힣A-Za-z]{1,2}\s*씩/u.test(userForMath.slice(q.end, q.end + 8));
          for (const x of each ? money.slice(0, i + 1) : [c]) if (x.group === c.group && !subtotalOf.has(x)) subtotalOf.set(x, x.value * q.value);
        }
      }
      const groups = [...new Set(cur.map(c => c.group))];
      for (const g of groups) {
        const same = cur.filter(c => c.group === g);
        const subtotals = same.filter(c => subtotalOf.has(c)).map(c => subtotalOf.get(c));
        if (subtotals.length) {
          const loose = same.filter(c => !subtotalOf.has(c)).map(c => c.value);
          for (const v of subtotals) addCur(g, v);
          if (allowAdd || !opSub) { addCur(g, sumOf(subtotals)); addCur(g, sumOf([...subtotals, ...loose])); }
          if (allowSub && loose.length === 1) addCur(g, loose[0] - sumOf(subtotals));
          else if (allowSub && same.length === 2) addCur(g, Math.abs(subtotals[0] - subtotals[1]));
          continue;
        }
        if (/평균/u.test(normUser)) addCur(g, sumOf(same.map(c => c.value)) / same.length);
        // srv8-r2 Q51: 순서가 적힌 식('A - B', 'A에서 B를 빼면')은 적힌 순서대로만 계산하고 반대 방향(B - A)은 허용하지 않는다
        const runOf = new Map();
        for (let i = 0; i < same.length; i++) {
          if (runOf.has(same[i])) continue;
          const run = { tokens: [same[i]], hasSub: false };
          let acc = same[i].value;
          for (let k = userTokens.indexOf(same[i]); k + 1 < userTokens.length; k++) {
            const next = userTokens[k + 1];
            const op = next.kind === 'currency' && next.group === g && same.includes(next) ? userOpBetween(userTokens[k], next) : null;
            if (op === null) break;
            const explicitMinus = /마이너스\s*$/u.test(userForMath.slice(userTokens[k].end, next.start));
            acc += op === '+' ? next.value : -(explicitMinus ? Math.abs(next.value) : next.value);
            if (op === '-') run.hasSub = true;
            run.tokens.push(next);
          }
          // srv9 GE9: 이어진 식은 중간 누적값이 아니라 모든 항을 셈한 최종값만 허용한다
          if (run.tokens.length > 1) addCur(g, acc);
          for (const tk of run.tokens) runOf.set(tk, run);
        }
        const sameSubRun = (a, b) => runOf.get(a) === runOf.get(b) && runOf.get(a).hasSub;
        if (same.length >= 2 && allowAdd && ![...runOf.values()].some(run => run.hasSub)) addCur(g, same.reduce((acc, c) => acc + c.value, 0));
        const tailOf = c => userForMath.slice(c.end, c.end + 16);
        const minuends = same.filter(c => /^\s*(?:짜리)?\s*에서/u.test(tailOf(c)));
        const subtrahends = same.filter(c => new RegExp(`^\\s*(?:을|를|만큼)?\\s*(?:더\\s*)?${SUB_VERB_SRC}`, 'u').test(tailOf(c)));
        const minuend = minuends.length === 1 ? minuends[0]
          : (minuends.length === 0 && subtrahends.length > 0 ? same.find(c => !subtrahends.includes(c)) ?? null : null);
        if (allowSub && minuend && !runOf.get(minuend).hasSub) {
          const rest = same.filter(c => c !== minuend && (minuends.length === 1 || subtrahends.includes(c)));
          if (rest.length) addCur(g, rest.reduce((acc, c) => acc - c.value, minuend.value));
        }
        for (let i = 0; i < same.length; i++) {
          for (let j = i + 1; j < same.length; j++) {
            if (sameSubRun(same[i], same[j])) continue;
            const a = same[i].value, b = same[j].value;
            if (allowAdd) addCur(g, a + b);
            if (allowSub && !minuend) {
              if (!CURRENCY_GROUPS.has(g) && /(?:차이|차액)/u.test(normUser)) addCur(g, Math.abs(a - b));
              else { addCur(g, a - b); addCur(g, b - a); }
            }
          }
        }
      }
      for (const c of cur) {
        for (const q of factors) {
          if (opMul && !(subtotalOf.size && CURRENCY_GROUPS.has(c.group))) addCur(c.group, c.value * q.value);
          if (opDiv && q.value !== 0) addCur(c.group, c.value / q.value);
        }
        for (const f of fracs) {
          if ((!opDiscount && !opMarkup && !opSub) || asksPctPartAmount) addCur(c.group, c.value * f.value);
          if (opDiscount || opSub) addCur(c.group, c.value * (1 - f.value));
          if (opMarkup) addCur(c.group, c.value * (1 + f.value));
        }
        for (const p of pcts) {
          if (!opPct || p === c) continue;
          if (allowPctPart) addCur(c.group, (c.value * p.value) / 100);
          if (allowPctDown) addCur(c.group, c.value * (1 - p.value / 100));
          if (allowPctUp) addCur(c.group, c.value * (1 + p.value / 100));
        }
      }
    }
  }
  // 응답 안 수치 토큰: 기존 엄격 수치(부호 포함) + 한글 수사 금액
  const figureTokens = [];
  const strictFigGlobal = new RegExp(UNSOURCED_STRICT_FIGURE_RE.source, 'giu');
  let fm;
  while ((fm = strictFigGlobal.exec(text)) !== null) {
    const matched = fm[0];
    // srv7 Carbon D3: 항목 표지 뒤 한국어 보조사 결합('방법 1도', '챕터 1엔')은 기온·엔화 수치가 아니므로 건너뛴다
    if (/^[1-9]\d?(?:도|엔)$/u.test(matched)) {
      const before = text.slice(Math.max(0, fm.index - 20), fm.index);
      const afterChar = text[fm.index + matched.length] || '';
      if ((afterChar === '' || /[\s,.!?)"']/u.test(afterChar))
        && /(?:^|[^\d])(?:방법|단계|옵션|항목|챕터|장|절|번|호|안|형|형식|파트|부|편|차|조|항|유형|케이스|시안|방안|안건|트랙|버전|코스|메뉴|선지|선택지|예시|사례|방식|질문|문제|문항|후보|과제|목표|계획|시즌|에피소드|라운드|레벨|티어|그룹|팀|반|동|층|실|관|호실|페이지|쪽|줄|행|열|권|화|회|차시|단원|과|강|주차|분기|반기|순위|step|option|part|chapter|item|case|phase|track|level|v)\s*$/iu.test(before)) {
        continue;
      }
    }
    const parsed = parseKoreanAmount(matched);
    figureTokens.push({ start: fm.index, end: fm.index + matched.length, group: unitGroupOf(matched),
      value: parsed === null ? null : parsed * figureSignOf(text, fm.index, matched), magnitude: parsed });
  }
  const numeralGlobal = new RegExp(KR_NUMERAL_AMOUNT_SRC, 'gu');
  let nm0;
  while ((nm0 = numeralGlobal.exec(text)) !== null) {
    const start = nm0.index, end = nm0.index + nm0[0].length;
    if (figureTokens.some(tk => start < tk.end && end > tk.start)) continue;
    const v = parseKoreanNumeralAmount(nm0[1], nm0[2], /\s$/u.test(nm0[0].slice(0, nm0[0].length - nm0[2].length)));
    if (v === null) continue;
    figureTokens.push({ start, end, group: KR_NUMERAL_UNIT_GROUP[nm0[2]], value: v * figureSignAt(text, start), magnitude: v });
  }
  for (const m of bareBigMath ? text.matchAll(/(?<![\d,.])\d+(?:,\d{3})*(?:\.\d+)?\s*[만천백](?=\s*(?:$|[.,!?~)+−-]|입니다|이에요|이고|이며|이야|은|을|이|에서|에|의|정도))/gu) : []) {
    const start = m.index, end = start + m[0].length, v = parseKoreanAmount(m[0]);
    if (v !== null && !figureTokens.some(tk => start < tk.end && end > tk.start)) figureTokens.push({ start, end, group: 'krw', value: v * figureSignAt(text, start), magnitude: v });
  }
  figureTokens.sort((a, b) => a.start - b.start);
  // srv8-r2 GPT:8797: 직접 인용은 부호 · 통화 · 최소 화폐 단위까지 똑같아야 하고(부동소수 오차만 허용), 연산 결과는 소수 둘째 자리 반올림까지만 허용한다
  const sameQuoted = (a, b) => Math.abs(a - b) < Math.max(1e-6, Math.abs(a) * Number.EPSILON * 8);
  const matchesComputed = tk => tk.value !== null && allowedCurrency.some(a => a.group === tk.group && Math.abs(a.value - tk.value) <= 0.005 + Math.max(1e-6, Math.abs(a.value) * Number.EPSILON * 8));
  // srv8-r2 Q50: 연산 질문의 답에서 결과 자리('총액은', '결제 금액은', '답은')에 단가 원값을 그대로 적으면 틀린 계산으로 본다
  const RESULT_LABEL_RE = /(?:총액|총합|총계|합계|합산|(?<![가-힣])총(?=\s|\d)|전체|모두|결제|금액|계산|(?<![가-힣])정?답(?=은|이|:|\s)|결과|최종)/gu;
  const OPERAND_LABEL_RE = /(?:단가|정가|원가|원래|기존|할인\s*전|낱개|하나(?:에|당|는)?|각각|(?:권|개|명|잔|장|병|인|회|번|달|개월)\s*당|(?:(?<![가-힣])한|(?<!\d)1)\s*(?:권|개|명|잔|장|병|회|번|달|개월))/u;
  const OPERAND_TAIL_RE = /^\s*(?:짜리|씩|을|를|에서|에다|에\s|의|과|와|하고|이랑|랑|[-+−×*÷/=xX]|곱하|더하|빼|나누)/u;
  const ANSWER_TAIL_RE = /^\s*(?:$|[.!~]|입니다|이에요|예요|이예요|이야|이죠|이다|이요|요|정도입니다|정도예요)/u;
  const CLAUSE_END_RE = /[.!?](?=\s|$)|[\n;]|,\s|(?:이고|하고|는데|지만|인데|이며|으며)\s/gu;
  const segmentBefore = (src, start, from) => {
    const head = src.slice(from, start);
    let cut = 0;
    for (const m of head.matchAll(CLAUSE_END_RE)) cut = m.index + m[0].length;
    return { seg: head.slice(cut), clauseStart: from === 0 || cut > 0 };
  };
  const labelsIn = seg => (seg.match(RESULT_LABEL_RE) || []);
  const anyComputedInReply = figureTokens.some(matchesComputed);
  const misplacedOperand = (tk, idx) => {
    if (!allowComputedCurrency || !allowedCurrency.some(a => a.group === tk.group) || matchesComputed(tk)) return false;
    const { seg, clauseStart } = segmentBefore(text, tk.start, idx > 0 ? figureTokens[idx - 1].end : 0);
    const tail = text.slice(tk.end, tk.end + 12);
    if (OPERAND_LABEL_RE.test(seg) || OPERAND_TAIL_RE.test(tail)) return false;
    // srv9 E-3: 같은 문장 뒤에 맞는 계산 결과가 있고 앞 절이 원값을 설명하면('상품 금액은 10,000원이고', '전체 10,000원 중') 인용으로 본다. 최종 결과 이름표가 붙은 값은 계속 막는다
    const result = figureTokens.slice(idx + 1).find(o => o.group === tk.group && matchesComputed(o));
    if (result && !/[.!?](?=\s|$)|\n/u.test(text.slice(tk.end, result.start))) {
      if (/^\s*중(?![가-힣])/u.test(tail)) return false;
      if (/^\s*(?:이고|이며|인데|이지만)(?![가-힣])/u.test(tail) && !/(?:결제|합산|계산|답|결과|최종|할인|차액|남은)/u.test(seg)
        && (!/(?:총|합계|모두)/u.test(seg) || result.value < tk.value)) return false;
    }
    // 사용자가 스스로 같은 이름표를 붙인 값('총액 10,000원을 5명이')을 되짚는 말은 인용으로 본다
    const userLabels = userCurrencyTokens.filter(u => u.group === tk.group && sameQuoted(u.value, tk.value))
      .flatMap(u => labelsIn(segmentBefore(userForMath, u.start, Math.max(0, ...userTokens.filter(o => o.end <= u.start && o.kind === 'currency').map(o => o.end))).seg));
    const labels = labelsIn(seg);
    if (labels.length) return !labels.some(l => userLabels.includes(l));
    if (anyComputedInReply || userLabels.length || !ANSWER_TAIL_RE.test(tail)) return false;
    const qty = /(\d+)\s*(?:개월|개|명|권|잔|회|번|달|장|병|켤레|벌|인분|박스|봉지|세트)(?:은|는|이|가|에|이면|면|의)?\s*(?:(?:가격|값)(?:은|이)?)?\s*$/u.exec(seg);
    return (clauseStart && !seg.trim()) || (qty !== null && Number(qty[1]) !== 1);
  };
  for (const [idx, tk] of figureTokens.entries()) {
    if (CURRENCY_GROUPS.has(tk.group)) {
      // srv8 GD11: 사용자가 직접 적은 금액(같은 단위 · 같은 부호)을 그대로 인용한 값은 계산 요청이 없어도 먼저 허용한다(출처 미검증 사실 질문 턴 제외)
      if (tk.value !== null && unverifiedFactGuard !== true && userCurrencyTokens.some(u => u.group === tk.group && sameQuoted(u.value, tk.value))) {
        if (misplacedOperand(tk, idx)) return { ok: false, reason: 'UNSOURCED_FIGURE' };
        continue;
      }
      if (!allowComputedCurrency) return { ok: false, reason: 'UNSOURCED_FIGURE' };
      if (!userUnitGroups.has(tk.group)) return { ok: false, reason: 'UNSOURCED_FIGURE' };
      if (!matchesComputed(tk)) return { ok: false, reason: 'UNSOURCED_FIGURE' };
      continue;
    }
    // srv9 GE14: 비통화 단위는 통화 조건 없이 같은 단위의 입력 · 계산 결과이면 허용한다
    if (!allowComputedPercent || !matchesComputed(tk)) return { ok: false, reason: 'UNSOURCED_FIGURE' };
  }
  const pctGlobal = new RegExp(UNSOURCED_PERCENT_RE.source, 'giu');
  let pm;
  while ((pm = pctGlobal.exec(text)) !== null) {
    if (!allowComputedPercent) return { ok: false, reason: 'UNSOURCED_FIGURE' };
    const nm = /(\d+(?:,\d{3})*(?:\.\d+)?)/u.exec(pm[0]);
    // srv9 GE13: 선행 음수 부호와 백분율 단위를 함께 대조한다
    const val = nm ? Number(nm[1].replace(/,/g, '')) * figureSignAt(text, pm.index) : null;
    if (!matchesComputed({ group: 'percent', value: val })) return { ok: false, reason: 'UNSOURCED_FIGURE' };
  }
  if (unverifiedFactGuard === true && /\d/u.test(text)) return { ok: false, reason: 'UNSOURCED_FIGURE' };
  return { ok: true, text };
}

/**
 * 외부 LLM을 부르면 안 되는 까닭(엄격 허용 목록 · fail-closed). 하나라도 있으면 결정론적 응답만 낸다.
 * 코어 processOneTapVoiceTurn의 llm_block_reasons에 더해 서버가 같은 조건을 한 번 더 독립적으로 확인한다.
 */
// srv8-r2 Q45: 070 인터넷전화 · 050 안심번호 · 080 수신자부담 · 15xx/16xx/18xx 대표번호도 연락처로 본다(붙여 쓰거나 띄어 쓴 8자리는 실제 대표번호 국번만, 금액 · 연도는 제외)
// srv8 GD3: 이메일 주소와 국내 · 국제 전화번호도 연락처 개인정보로 보아 외부 LLM 문맥과 호출에서 뺀다
// GC5 · GD2 · GC1 · srv3 GC1 · srv4 GC1 · srv5 GC2: 비밀번호 · 인증번호 · 주민등록번호 · 계좌 · 카드번호(공백 변형 포함) · 비밀 토큰
// srv9 GE2: '+1 (202) 555-0147' 같은 국제 전화번호(국가 번호 포함 8~15자리)도 연락처로 본다
export const SECRET_OR_PII_RE = /(?:(?<![\d+])\+(?=(?:[\s().-]{0,3}\d){8,15}(?!\d|\s*(?:원|만|억|달러|엔|유로)))[1-9]|비밀\s*번호|패스워드|(?<![a-z])password(?![a-z])|(?<![a-z])passwd(?![a-z])|(?<![a-z])otp(?![a-z])|인증\s*번호|주민\s*등록\s*번호|(?<!\d)(?:\d{6}-[1-8]\d{6}|\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[\s-]?[1-8]\d{6})(?!\d)|계좌\s*번호|카드\s*번호|(?<!\d)(?:\d{4}[\s-]){3}\d{3,4}(?!\d)|(?<!\d)\d{4}[\s-]\d{6}[\s-]\d{5}(?!\d)|(?<!\d)(?:4\d{15}|5[1-5]\d{14}|3[47]\d{13}|6(?:011|5\d{2})\d{12}|9\d{15})(?!\d)|api[\s_-]?key|secret[\s_-]?key|access[\s_-]?token|sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|AIza[A-Za-z0-9_-]{8,}|smfs_[A-Za-z0-9_-]{12,}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|(?<![\d+])(?:\+82[\s.-]?0?(?:1[016789]|2|[3-6][1-5])|01[016789]|02|0[3-6][1-5])[\s.-]?\d{3,4}[\s.-]?\d{4}(?!\d)|(?<![\d+])(?:\+82[\s.-]?0?(?:70|50\d|80)|070|050\d|080)[\s.-]?\d{3,4}[\s.-]?\d{4}(?!\d)|(?<![\d,.+])(?:\+82[\s.-]?)?1[568]\d\d-\d{4}(?!\d|\s*(?:년|원))|(?<![\d,.+])(?:\+82[\s.-]?)?(?:15(?:22|33|44|66|77|88|99)|16(?:00|44|60|61|66|68|70|88)|18(?:00|11|33|55|77|99))[\s.]?\d{4}(?![\d,]|\s*(?:년|원|만|억|달러|엔|유로|개|명)))/iu;

// srv8-r2 Q44: 코어가 선언 추출을 건너뛰는 이번만 대화 · E2E 턴은 서버가 임시로 뽑은 선언(declaredEvents)과 금지선 말투를 직접 보고 막는다
const FORBID_DECLARE_RE = /먼저\s*(?:꺼내지|묻지|말하지|얘기하지|이야기하지)\s*(?:마|말)/u;
export function serverLlmBlockReasons(result, state, text, { declaredEvents = null } = {}) {
  const reasons = new Set(Array.isArray(result?.llm_block_reasons) ? result.llm_block_reasons : []);
  if (result?.llm_allowed !== true) reasons.add('core_not_allowed');
  if (result?.action !== 'respond') reasons.add(`action_${result?.action || 'unknown'}`);
  if (result?.voice && ['reconfirm', 'confirm_high_impact', 'ephemeral_blocked_mutation'].includes(result.voice.action)) reasons.add(result.voice.action);
  if (result?.gate?.blocked_high_risk === true) reasons.add('blocked_high_risk');
  if (result?.gate?.caution_mode === true) reasons.add('caution_mode');
  const normText = String(text ?? '').normalize('NFKC');
  if (MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(normText)) reasons.add('health_sensitive_raw');
  if (MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(normText)) reasons.add('family_private_sensitive_raw');
  if (SECRET_OR_PII_RE.test(normText)) reasons.add('secret_or_pii_in_text');
  if (Array.isArray(declaredEvents)) {
    if (declaredEvents.some(ev => ev?.payload?.slot_key === 'forbid_list') || FORBID_DECLARE_RE.test(normText)) reasons.add('forbid_list_declared');
    if (declaredEvents.some(ev => ev?.sensitivity_tag === 'sensitive_raw' && ev.payload?.slot_key !== 'forbid_list')) reasons.add('sensitive_raw_declared');
  }
  if (result?.under_14_detected === true) reasons.add('under_14_candidate');
  if (result?.minor_safe_track === true) reasons.add('minor_safe_track');
  if (state?.storage_frozen_under_14 || state?.pending_under_14_confirm || state?.access_quarantined) reasons.add('storage_frozen_under_14');
  if (state?.age_status === 'minor_under_14' || state?.age_status === 'minor_14_18' || state?.minor_relocked) reasons.add('minor_safe_track');
  if (result?.unverified_fact_guard === true) reasons.add('unverified_fact_guard');
  if (result?.e2e_sealed_local_only === true || state?.e2e_sealed_local_only === true) reasons.add('e2e_sealed_local_only');
  if (!result?.model_tier || result.model_tier.llm_eligible !== true || result.model_tier.tier === 'deterministic_only' || result.model_tier.tier === 'safety_fixed') reasons.add('budget_or_safety_tier');
  for (const f of GUARD_FLAGS) if (state?.[f]) reasons.add('guarded');
  return [...reasons];
}

export function createPhase3Llm({ env, aiConfig, aiFetch, L }) {
  // ── 외부 LLM 설정(SYNK_MOTIF_AI_ENABLED === '1' + 주소 · 열쇠 · 모델, 또는 시험용 aiConfig + aiFetch) ──
  function aiSettings() {
    if (env?.SYNK_MOTIF_AI_ENABLED !== '1') return null;
    if (isObject(aiConfig) && typeof aiFetch === 'function') {
      const cost = Number.isSafeInteger(aiConfig.estimatedCallCostKrw) && aiConfig.estimatedCallCostKrw > 0 ? aiConfig.estimatedCallCostKrw : L.estimatedCallCostKrw;
      return { url: String(aiConfig.url || 'https://llm.invalid/v1/chat/completions'), key: String(aiConfig.key || ''), model: String(aiConfig.model || 'motif-standard'),
        lightModel: String(aiConfig.lightModel || aiConfig.model || 'motif-light'), costKrw: cost, fetch: aiFetch };
    }
    const url = env.SYNK_MOTIF_AI_URL, key = env.SYNK_MOTIF_AI_KEY, model = env.SYNK_MOTIF_AI_MODEL;
    if (typeof url !== 'string' || !url.startsWith('https://') || typeof key !== 'string' || !key || typeof model !== 'string' || !model) return null;
    // srv8 GD5: 호출 단가는 문자열 전체를 검사해 양의 십진수만 받고 원 단위로 올려 예약한다. 잘못된 값('abc', '-5', '1.5원', '0')은 외부 호출을 막는다(fail-closed)
    const rawCost = env.SYNK_MOTIF_AI_CALL_COST_KRW;
    let costKrw = L.estimatedCallCostKrw;
    if (rawCost !== undefined && rawCost !== null && String(rawCost) !== '') {
      const costStr = String(rawCost);
      const costNum = Number(costStr);
      if (!/^\d+(?:\.\d+)?$/.test(costStr) || !Number.isFinite(costNum) || costNum <= 0) return null;
      costKrw = Math.ceil(costNum);
      if (!Number.isSafeInteger(costKrw)) return null;
    }
    return { url, key, model, lightModel: env.SYNK_MOTIF_AI_LIGHT_MODEL || model, costKrw, fetch: globalThis.fetch };
  }
  // srv5 GD1: 외부 LLM 시스템 문맥에는 사용자 입력 원문 b.text를 절대 싣지 않고 서버가 정의한 닫힌 code별 정본 규칙 문구만 싣는다
  const SAFE_BOUNDARY_CANONICAL_PROMPT = Object.freeze({
    exclude_lower_body_exercise: '하체와 점프 운동 제안 제외',
    exclude_lumbar_load_exercise: '허리 부담이 큰 운동 제안 제외',
    exclude_shoulder_load_exercise: '어깨 부담이 큰 운동 제안 제외',
    exclude_dairy_diet: '유제품 포함 식단 제안 제외',
    exclude_nut_diet: '견과류 포함 식단 제안 제외',
    exclude_shellfish_diet: '갑각류 포함 식단 제안 제외',
    exclude_gluten_diet: '밀가루와 글루텐 식단 제안 제외',
  });
  // 외부 LLM 문맥: 확정 공통 기준만 싣고 금지선 원문 · 민감 꼬리표 · 가족 사생활 원문 · 단음절 금지어/차단 주제와 겹치는 값은 싣지 않는다(D3 · CD3 · C3 · C7)
  function llmContext(state, result) {
    const hits = value => MOTIF_CORE.isTextBlockedByForbid(value, state);
    const lines = [];
    for (const [slot, entry] of Object.entries(isObject(state?.universal_core) ? state.universal_core : {})) {
      if (slot === 'forbid_list' || !isObject(entry) || typeof entry.value !== 'string') continue;
      if (['sensitive_raw', 'sensitive_derived', 'third_party'].includes(entry.sensitivity_tag)) continue;
      const normVal = entry.value.normalize('NFKC');
      // D2 · GD1 · C3 · C7: 저장된 반복 과업 · 선언 안에 비밀 토큰 · 인증번호 · 카드번호 · 민감 건강/가족 사생활 원문 · 금지어/차단 주제가 있으면 외부 LLM 문맥에서 제외한다
      if (MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(normVal) || MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(normVal) || SECRET_OR_PII_RE.test(normVal) || hits(normVal)) continue;
      lines.push(`${MOTIF_CORE.humanSlotLabel(slot)}: ${entry.value.slice(0, 80)}`);
    }
    // GD7 · srv5 GD1 · srv6 D5: 탈민감 안전 제외 경계는 닫힌 code별 서버 정본 문구이므로 금지선 키워드와 겹쳐도 항상 외부 LLM 시스템 문맥에 전달한다
    const boundaryLines = [...new Set(
      (Array.isArray(state?.safe_boundaries) ? state.safe_boundaries : [])
        .map(b => (isObject(b) && typeof b.code === 'string' && Object.hasOwn(SAFE_BOUNDARY_CANONICAL_PROMPT, b.code)
          ? SAFE_BOUNDARY_CANONICAL_PROMPT[b.code] : ''))
        .filter(Boolean),
    )].slice(0, 8);
    const honorific = state?.persona?.honorific === 'casual' ? '편한 반말' : '정중한 존댓말';
    const short = result?.model_tier?.tier === 'minimal_declared' || result?.model_tier?.tier === 'ultra_light_companion';
    return [
      'SYNK 모티프 대화 파트너로서 한국어로 답한다.',
      `말투: ${honorific}. ${short ? '두세 문장 안으로 짧게 답한다.' : '핵심부터 다섯 문장 안으로 답한다.'}`,
      '실시간 가격, 시세, 날씨, 뉴스 수치와 출처 없는 숫자는 만들지 않는다. 의료, 법률, 투자 판단은 확정해 말하지 않는다.',
      '가운뎃점과 줄표 기호는 쓰지 않는다.',
      ...(lines.length ? ['사용자가 확정한 답변 선호:', ...lines.slice(0, 12)] : []),
      ...(boundaryLines.length ? ['안전 제외 규칙(아래 항목은 절대 추천하지 않는다):', ...boundaryLines] : []),
    ].join('\n');
  }
  async function callLlm(settings, state, result, text) {
    const short = result?.model_tier?.tier === 'minimal_declared' || result?.model_tier?.tier === 'ultra_light_companion';
    const response = await settings.fetch(settings.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.key}` },
      body: JSON.stringify({ model: short ? settings.lightModel : settings.model, max_tokens: short ? 200 : 500,
        messages: [{ role: 'system', content: llmContext(state, result) }, { role: 'user', content: text }] }),
      redirect: 'error',
      signal: AbortSignal.timeout(L.llmTimeoutMs),
    });
    if (!response || !response.ok) throw new Error('LLM_HTTP');
    // GC4: 공급자가 HTTP 200을 반환한 뒤 본문 스트림 끊김 · 파싱 오류가 나면 이미 과금된 호출이므로 환불 제외 표시(providerBilled)를 붙인다
    let data;
    try {
      data = await response.json();
    } catch {
      const err = new Error('LLM_BODY_READ_FAILED');
      err.providerBilled = true;
      throw err;
    }
    const out = data?.choices?.[0]?.message?.content ?? data?.output_text
      ?? (Array.isArray(data?.output) ? data.output.flatMap(o => (Array.isArray(o?.content) ? o.content : [])).map(c => c?.text).filter(t => typeof t === 'string').join('\n') : null);
    // GD8: 공급자가 200 OK와 토큰 사용량(usage)을 반환한 빈 응답은 비용이 과금된 호출이므로 환불 제외 표시를 붙인다
    if (typeof out !== 'string' || !out.trim()) {
      const err = new Error('LLM_EMPTY');
      if (isObject(data?.usage)) err.providerBilled = true;
      throw err;
    }
    return out;
  }

  return { aiSettings, callLlm };
}
