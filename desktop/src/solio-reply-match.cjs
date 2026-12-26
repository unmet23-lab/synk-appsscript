'use strict';

/* 고쳐 적으신 답장이 함께 나갈 견적과 어긋나는지 본다(2026-12-25). 앱이 쓴 글과 고치신 글에서 날, 시각, 금액, 수량을 같은 방법으로 자리와 함께 뽑아 견준다.
   조용히 지나가는 것은 읽은 것이 모두 견적과 같을 때뿐이다. 앱이 쓰지 않은 말에 읽지 못한 수나 때가 남았거나, 깎거나 바꾸거나 못 한다는 말이 있으면 한 번 여쭙는다.
   그래도 처음 듣는 말은 지나칠 수 있다. 그래서 고치신 글이 견적과 함께 나갈 때는 화면의 단추에 늘 그 견적의 합계를 적는다(renderer/solio-today-reply.mjs). 적으신 글을 대신 고치지는 않는다. */
const { NUMBER, THING, valueOf } = require('./solio-studio-counts.cjs');
const PRICE_MAX = 1e8;
const isPrice = n => Number.isSafeInteger(n) && n >= 1 && n <= PRICE_MAX, won = n => `${n.toLocaleString('ko-KR')}원`;

/* 견주기 전에 글을 다듬는다. 줄이 바뀐 자리는 ¶로 남겨 앞뒤 줄의 수를 잇지 않는다. 링크와 전화번호, 계좌, 우편번호의 수는 견적과 상관이 없어 지운다 */
const ASIDE = /https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w.-]+|(?<!\d)0\d{1,2}[-. )]{0,2}\d{3,4}[-. ]?\d{4}(?!\d)|(?<!\d)1[568]\d\d[- ]\d{4}(?!\d)|(?<![\d-])(?!(?:20)?\d\d-\d{1,2}-\d{1,2}(?![\d-]))\d{2,6}(?:-\d{2,8}){2,}|(?<!\d)\d{10,16}(?!\d)|(?<!\d)0\d{4}(?!\d)/g;
const tidy = text => String(text).normalize('NFKC').toLowerCase().replace(/[^\S\n]*\n\s*/g, '¶').replace(/\s+/g, ' ').replace(ASIDE, ' ¤ ').replace(/(?:내일|낼) ?모레/g, '모레').replace(/(?<![가-힣])낼(?= ?(?:오전|오후|새벽|아침|점심|저녁|낮|밤|\d|까지|봬|뵐|뵙))/g, '내일')
  .replace(/(?<![\d.])(\d{1,3})((?:\.\d{3})+)(?![\d.])/g, (all, head, rest) => head + rest.replaceAll('.', ',')).replace(/(?:₩|krw) ?(\d[\d,]*)/g, '$1원').replace(/(?<=[\d십백천만억]) ?(?:won|krw)(?![a-z])/g, '원');

/* ── 금액 ── 글에 적힌 금액을 모두 수(n)로 읽는다. 「3만 5천원」, 「3.5만」, 「삼만오천 원」, 「35,000」은 같은 값이다. 「3~4만원」처럼 하나로 읽을 수 없으면 NaN이다.
   each는 한 개 값으로(「하나에」, 「각각」, 「씩」), all은 합계로(「모두」, 「두 개에」) 적은 것이고, side는 깎거나 더하거나 먼저 받는 돈(「배송비 3,000원」, 「5천원 빼 드릴게요」)이다. out은 그 값이 아니라는 말이다(「45,000원 말고」, 「원래 5만원」).
   one은 「1개 45,000원」이다. 한 개 값인지 한 개만 준비한다는 말인지 알 수 없다. told는 그 금액이 값이라고 또렷이 적은 것이다(「40,000원입니다」, 「40,000원에 해 드릴게요」). 견적을 새 금액에 맞추자고 권하는 것은 이것뿐이다. 「2만원 예약금 부탁드려요」의 2만원은 값이 아니다
   글자를 하나씩 보며 수와 단위(십, 백, 천, 만, 억)를 모은다. 「원」까지 적었으면 금액이고, 적지 않았으면 만이나 천이 붙었거나 쉼표를 찍었거나 백 원 단위로 떨어지는 네 자리 넘는 수일 때만 금액으로 본다. 「200장」, 「2026년」은 금액이 아니다 */
const UNIT = { 십: 10, 백: 100, 천: 1e3, 만: 1e4, 억: 1e8 }, KO = '일이삼사오육칠팔구';
const PIECE = /(\d[\d,]*(?:\.\d+)?)|([일이삼사오육칠팔구](?=[십백천만억]))|([십백천만억])|(원(?![하래]))|( )|[^]/gu;
const COUNT = /^ ?(?:장|부(?!탁|터|담)|개|명|매|번|통|권|자|회|건|시|분|초|년|월|일(?!단|괄)|주(?!시|세|문)|인|세트|박스|상자|배|쪽|층|호|평|[%a-z])/;
const ONE = '(?:개|장|매|부|권|분|명|인|건|벌|병|잔|곡|컷|팀|박스|세트|상자|송이|다발|판|시간|글자|봉지|팩|통|조각|마리|되|말|근|kg)', WORDS = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'], ALONE = { 하나: 1, 둘: 2, 셋: 3, 넷: 4 };
const NEAR = '(?: ?(?:가격|금액|값|비용|요금|기준))?(?:에는|에|은|는|이|가|으로|로)? ?:? ?(?:약 ?)?¶?$';
const EACH = new RegExp(`(?:${ONE} ?당|(?<![가-힣])하나당?|(?<![가-힣\\d])(?:한|1) ?${ONE}|단가|낱개|개별|(?<![가-힣])각각?|[가-힣](?<![식담해상적강성할배부타합정일])당)${NEAR}`), EACH_END = new RegExp(`^(?: ?씩| ?/ ?(?:1 ?)?${ONE}| ?\\( ?(?:${ONE} ?당|(?:1|한) ?${ONE}|하나당?|각각?|개별|단가)[^)]{0,6}\\))`);
const ONLY_ONE = new RegExp(`^(?:하나|(?:한|1) ?${ONE}) ?$`);
const ALL = '모두|합계|합(?:쳐|해)서?|합하면|(?<![가-힣])총(?:액|합계?| ?금액)?|전부|도합|다 ?(?:해서?|합쳐서?|합해서?)|전체|최종', manyOf = n => (n > 1 ? `|(?<![\\d.,가-힣])(?:${[n, WORDS[n]].filter(Boolean).join('|')}) ?${ONE}${n < 5 ? `|(?<![가-힣])${Object.keys(ALONE)[n - 1]}이?` : ''}` : '');
const SIDE = /(?:예약금|계약금|선금|선입금|착수금|보증금|잔금|배송[비료]?|배달[비료]?|택배비?|퀵비?|출장비?|추가(?: ?(?:금|비용|요금|금액))?|할인(?!가|된|해|율|받)|쿠폰|적립금?|포인트|포장비?|(?<![가-힣])초|촛불|폭죽|토퍼|문구|레터링|보냉[백팩]|아이스팩|쇼핑백|봉투|카드|옵션|수수료|부가세|vat|세금)(?: ?(?:가격|금액|값|비용|추가금?))?(?:으로|로|은|는|이|가|도|을|를|만)? ?(?:별도로?|따로|먼저|미리)? ?:? ?(?:약 ?)?$/;
const SIDE_END = /^(?: ?정도| ?가량)?(?:을|를|은|는|이|가|만|도|까지)? ?(?:바로 ?|그냥 ?)?(?:더(?!블)|덜|깎|빼|뺀|할인(?!가)|차감|추가|내려|내린|낮춰|낮춘|에누리|먼저|미리|별도|따로|붙|들어|듭|드는|발생|보태|적립|돌려|환불|싸|저렴|서비스|예약금|계약금|선금|배송비|배달비|택배비|출장비|포장비)/;
const TOLD = /^(?: ?\([^)]{0,12}\))? ?(?:$|[.,!?¶~)]|(?:입니다|이?[에예]요|이?고요?|이며|이?[구거]든요|이?요|임|됩니다|돼요|되세요|나옵니다|나와요)(?![가-힣])|이?고 |(?:만|에|으로|로|에만|으로만)? ?(?:해 ?(?:드|주)|드[리려릴립]|받[을아겠습]|주(?:세|시)|부탁|준비|맞춰|맞추|확정|가능|진행|할게|하겠|판매|모시|모실|계산|안내|잡아|됩|되)|이면 (?:됩|돼|충분)|이 (?:됩|나옵))/, PAID = /^(?:만|을|를|으로)? ?(?:입금|결제|이체|송금)/;
const OUT = /(?:원래|정가|기존|평소|이전|본래|앞서 ?(?:안내|말씀)[가-힣 ]{0,8})[가-힣]{0,4} ?(?:가격|금액|값)?(?:은|는|이|가)? ?:? ?$/, OUT_END = /^ ?(?:말고|대신|이? ?아니(?:고|라)|에서|→|->|=>|⇒|>)/, OUT_SOFT = /^ ?(?:인데|이지만|이었|였|이던|짜리)|^[을를] ?(?=\d)/;
/* ── 금액의 임자 ── 새 값으로 권해도 되는 것은 임자를 따로 적지 않았거나, 금액이나 값이라고 하셨거나, 견적에 있는 그 상품의 값이라고 하신 금액뿐이다. 「상자는 2,000원이에요」, 「주차 요금은 3,000원입니다」는 케이크의 새 값이 아니다.
   아닌 물건의 이름은 끝이 없어 허락하는 말만 적어 둔다. 금액 앞에서 세는 말과 「모두」를 걷고(LEAD), 값이라는 말을 걷은(PRICED) 뒤, 남은 말이 한 마디의 끝이거나 때이거나(FREE) 그 상품이면 된다. 2는 값이라고 또렷이 적은 것이다 */
const LEAD = new RegExp(` ?(?:약|대략|정확히|기준|(?<![가-힣])(?:각각?|(?:하나|둘|셋|넷)[이당]?|단가|낱개|개별|${ONE} ?당)|${ALL}|(?<![\\d.,가-힣])(?:\\d{1,4}|${WORDS.slice(1).join('|')}) ?${ONE}(?: ?당)?)(?:에는|에|은|는|이|가|으로|로)?$`);
const PRICED = / ?(?:가격|금액|값|비용|요금|견적가?|판매가|할인가|최종가|특가)(?:에는|에|은|는|이|가|으로|로|만)?$/;
const FREE = /(?:^|[.,!?¶~)¤:>→⇒]|[가-힣](?:니다|[어아여해세에예이지네]요|죠|니까|으니|이니|하니|시니|드리니|하고|되고|있고|이고|시고|드리고|하며|이며|있으며|[해여아어와워춰쳐셔려]서|이라서?|시라서?|는데|은데|인데|지만|만큼)|포함(?:해서?|하여|하면|한|된)?|까지|원 ?(?:에서|말고|을|보다|짜리를?|이? ?아니(?:라|고)|대신)|(?:깎아|빼고?|낮춰|내려|올려|더해|넣어|합쳐|맞춰|[가-힣]해)(?: ?드려)?|(?:\d ?(?:시|분|일)|(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|열한|열두) ?시|시 반|정오|오전|오후|아침|점심|저녁|밤|낮|[월화수목금토일](?:요일|욜)|오늘|내일|모레|주말)(?:에는|에|엔|로|은|는)?|(?:^|[ ,.!?¶~])(?:그럼|그러면|그래서|그래도|그냥|특별히|딱|이번 ?(?:달|주|번|한 ?번)?(?:엔|에는?|은|만|만큼은)?|지금|이대로|그대로|제가|저희가?|저희는|저는|전|난|내가|우리가|사장님이|단골이?|마음을 담아|최대한|단돈|다|네|넵|예|즉|또))$/;
const WHOSE = /(?:최종|총|결제|입금|전체|합계|견적|제작|주문|새|[변조수][경정]된|할인된?|이번|상품|제품|드[릴린리는렸]+|주[신실]|내실|하[실신]|받[을는]|해당|예상|확정|실제|기본|합쳐서?|합한|더해서?|더한|뺀)$/;
function mine(front, item) {
  let f = front.replace(/[ :]+$/, ''), sum = false, priced = false;
  for (let was = null; was !== f;) {
    was = f;
    const m = LEAD.exec(f) || PRICED.exec(f);
    if (m) { if (PRICED.test(f)) priced = true; else if (new RegExp(`(?:${ALL})`).test(m[0])) sum = true; f = f.slice(0, m.index).trimEnd(); }
  }
  const yes = priced || sum ? 2 : 1, said = f.replace(/(?<=[가-힣\d])(?:에는|에|은|는|이|가|으로|로|도|의|당)$/, '');
  if (FREE.test(f) || (priced || sum) && WHOSE.test(f)) return yes;
  // 상품 이름은 통째로 적거나(딸기 케이크 1호), 크기를 빼거나(케이크), 크기만 적는다(1호). 앞에 다른 이름이 붙으면(초코 케이크) 다른 상품이다
  const names = item.split(' ').filter(Boolean), size = names.length > 1 && /\d|^(?:[대중소특]|대형|중형|소형|미니|[smlx]+)$/.test(names.at(-1)) ? names.pop() : '', words = said.split(/[.,!?¶~()¤:]/).at(-1).split(' ').filter(Boolean), whole = names.join('');
  if (!words.length || !whole) return whole ? 0 : yes;
  if (words.at(-1) === size) words.pop();
  const last = words.at(-1), before = words.at(-2) || '';
  if (!last || size && last === whole + size || names.length > 1 && last === whole) return yes;
  return last === names.at(-1) && (!before || before === size || names.includes(before) || /(?:신|한|던|은|는|의|된|린|할|실|이|그|요|다|고|서|에|로|저희|이번|해당|주문|예약|문의)$/.test(before)) ? yes : 0;
}
function amountsIn(s, count = 1, item = '') {
  const out = [], all = new RegExp(`(?:${ALL}${manyOf(count)})(?: ?(?:다|모두|전부|해서|합쳐서?))?${NEAR}`), all_end = new RegExp(`^ ?\\( ?(?:${ALL}${manyOf(count)})[^)]{0,6}\\)`);
  const add = (n, from, to) => {
    const front = s.slice(Math.max(0, from - 24), from), back = s.slice(to, to + 16), unit = EACH.exec(front), after = EACH_END.exec(back), each = !!unit || !!after, rest = after ? s.slice(to + after[0].length, to + after[0].length + 16) : back;
    // 상품 이름이 「…카드」처럼 끝나면 그 뒤의 금액은 상품의 값이다
    const own = item && front.replace(/(?:은|는|이|가)?[ :]*$/, '').endsWith(item), side = !own && SIDE.test(front) || SIDE_END.test(rest), whose = mine(s.slice(Math.max(0, from - 48), from), item);
    out.push({ n, from: unit ? from - front.length + unit.index : from, to: after ? to + after[0].length : to, each, one: !after && !!unit && ONLY_ONE.test(unit[0]), all: !each && (all.test(front) || all_end.test(back)), side, out: OUT.test(front) || OUT_END.test(rest), soft: OUT_SOFT.test(back), told: !side && (TOLD.test(rest) && whose > 0 || PAID.test(rest) && whose > 1) });
  };
  for (const m of s.matchAll(/(\d[\d,.]*) ?[-~∼〜] ?(?=\d[\d,.]* ?(?:[십백천만억]|원))/gu)) add(NaN, m.index, m.index + m[1].length);
  // whole은 만과 억까지 셈한 것, part는 그 아래 단위까지, n은 아직 단위가 붙지 않은 수다. told는 「만」 앞에 수를 적었는지다(「딸기만으로」의 만은 수가 아니다)
  let whole, part, n, unit, digit, comma, gap, from, told;
  const clear = () => { whole = part = 0; n = null; unit = digit = comma = gap = told = false; };
  const end = (at, said) => {
    const sum = Math.round(whole + part + (n ?? 0)), rest = s.slice(at), plain = !unit && !comma && !(Number.isInteger(n) && n >= 1000 && n < 1e8 && n % 100 === 0 && !/[-./#\d]$/.test(s.slice(0, from)));
    // 「0원으로 해 드릴게요」처럼 분명히 적은 0원도 금액이다. 우리말로만 적고 「원」을 빠뜨렸으면 「사만오천」처럼 두 단위이거나 값이라는 말이 이어질 때만 금액으로 본다
    if (said ? sum > 0 || digit : sum > 0 && (digit ? !plain && !COUNT.test(rest) && !/^[-/]\d/.test(rest) : told && (whole > 0 && part > 0 || /만$/.test(s.slice(from, at).trim()) && /^ ?(?:에|으로|정도|입니다|이에요|예요)/.test(rest)))) add(sum, from, said ? at + 1 : at);
    clear();
  };
  clear();
  for (const m of s.matchAll(PIECE)) {
    const [, num, ko, mark, said, space] = m, at = m.index;
    if (num || ko) {
      const value = num ? Number(num.replaceAll(',', '')) : KO.indexOf(ko) + 1;
      // 앞의 수에 이어지지 않는 수면 거기서 끊는다. 「3만 26일」의 26, 「1만 45,000원」의 45,000이 그렇다
      if (n !== null || unit && (value >= 1e4 || gap && num && !/^[\d,.]+ ?(?:[십백천]|원)/.test(s.slice(at)))) end(at - gap, false);
      if (!unit && n === null) from = at;
      n = value; digit ||= !!num; comma ||= /\d,\d{3}/.test(num || ''); told = true;
    } else if (mark) {
      if (!unit && n === null) from = at;
      const size = UNIT[mark];
      if (size < 1e4) part += (n ?? 1) * size; else { whole += (part + (n ?? (part ? 0 : 1))) * size; part = 0; }
      n = null; unit = true;
    } else if (said) { if (unit || n !== null) end(at, true); }
    else if (space && (unit || n !== null)) { gap = true; continue; }
    else if (unit || n !== null) end(at - gap, false);
    gap = false;
  }
  if (unit || n !== null) end(s.length, false);
  return out;
}
const amounts = (text, count) => amountsIn(tidy(text), count);

/* ── 날과 시각 ── 「1월 5일」, 「1/5」, 「1.5(화)」, 「2027-01-05」는 같은 날이다(md 1-5). 달 없이 「5일」이면 날만(dom), 「화요일」이면 요일만(week) 안다. 「다음 주 화요일」, 「내일」, 「이틀 뒤」는 오늘에서 세어 날로 바꾼다.
   「3일 전까지」, 「1. 3시에」, 「2-3일 걸립니다」는 날이 아니고, 「매주 일요일은 쉽니다」는 쉬는 날을 알리는 말이다 */
const MM = '(?<m>1[0-2]|0?[1-9])', DD = '(?<d>3[01]|[12]\\d|0?[1-9])', WEEK = '(?: ?\\((?<w>[월화수목금토일])(?:요일|욜)?\\)| ?(?<k>[월화수목금토일])(?:요일|욜))?', STOP = '(?=$|[ ,.!?()~¶]|에|까지|부터|은|는|이|로)';
const DAYS = [`(?:(?<!\\d)(?:20)?\\d\\d ?년 ?)?(?<!\\d)${MM} ?월 ?${DD} ?일${WEEK}`, `(?<!\\d)20\\d\\d ?[-./] ?${MM} ?[-./] ?${DD}(?!\\d)\\.?${WEEK}`, `(?<![\\d.,/-])${MM} ?/ ?${DD}(?![\\d/])${WEEK}`, `(?<![\\d.,])${MM}\\.${DD} ?일${WEEK}`, `(?<![\\d.,])${MM}\\. ?${DD}(?:\\.(?!\\d)|${STOP})${WEEK}`, `(?<![\\d-])${MM}-${DD}${STOP}${WEEK}`,
  '(?<next>이번|다다음|다음|담) ?주 ?(?<k>[월화수목금토일])(?:요일|욜)', `(?<![\\d.,])${DD} ?일(?! ?(?:전|뒤|후|간|동안|안|이내|정도|차|째|치|걸|분|소요|만에|내|(?:냉장|냉동|실온)? ?(?:보관|숙성)))${WEEK}`, '(?<![가-힣])(?<near>오늘|내일|모레|글피)', '(?<![\\d가-힣-])(?<in>\\d{1,2} ?일|하루|이틀|사흘|나흘|닷새|엿새|열흘|보름|(?:\\d|일|이|한|두) ?주일?) ?(?:뒤|후)(?! ?까지)', '(?<x>크리스마스(?: ?이브)?)(?= ?(?:에(?![가-힣])|날|당일|오전|오후|\\d))', '(?<!매주 ?)(?<k>[월화수목금토일])(?:요일|욜)(?!(?:은|는|에는?)? ?(?:정기 ?)?(?:휴무|쉬|쉽))', '\\((?<w>[월화수목금토일])\\)'].map(s => new RegExp(s, 'g'));
const later = (today, n) => { const d = new Date(Date.parse(today) + n * 86400000); return `${d.getUTCMonth() + 1}-${d.getUTCDate()}`; };
const SPANS = { 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 닷새: 5, 엿새: 6, 열흘: 10, 보름: 15 };
function dayOf({ m, d, w, k, next, near, x, in: after }, today) {
  if (after) return today ? { md: later(today, SPANS[after] || (/주/.test(after) ? ({ 두: 2, 이: 2 }[after[0]] || +after[0] || 1) * 7 : parseInt(after, 10))) } : null;
  if (near) return today ? { md: later(today, ['오늘', '내일', '모레', '글피'].indexOf(near)), now: near === '오늘' } : null;
  if (x) return { md: /이브/.test(x) ? '12-24' : '12-25' };
  if (next && today) return { md: later(today, ['이번', '다음', '다다음'].indexOf(next.replace('담', '다음')) * 7 + '월화수목금토일'.indexOf(k) - (new Date(Date.parse(today)).getUTCDay() + 6) % 7), week: k };
  return m ? { md: `${+m}-${+d}`, week: w || k } : d ? { dom: +d, week: w || k } : { week: w || k };
}
const domOf = t => t.dom || +t.md?.split('-')[1] || 0;
const sameDay = (a, b) => (a.md && b.md ? a.md === b.md : domOf(a) && domOf(b) ? domOf(a) === domOf(b) : !!a.week && a.week === b.week), slip = (a, b) => sameDay(a, b) && !!a.week && !!b.week && a.week !== b.week;

/* 시각은 하루 가운데 몇 분째인지로 읽는다. 오전인지 오후인지 적지 않은 「3시」는 둘 다일 수 있다. 「3시 반」은 30분이고 「3시 반갑습니다」는 3시다. 「2~3시」는 시각이 둘이다 */
const WORD = '열두|열한|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉', PART = '오전|새벽|아침|오후|낮|저녁|밤';
const SPAN = new RegExp(`(?:(${PART}) ?)?(?<![\\d:.])(\\d{1,2}) ?[-~∼〜] ?(?=\\d{1,2} ?시(?!간))`, 'g'), TIME = new RegExp(`(?:(${PART}) ?)?(?:(?:(?<!\\d)(\\d{1,2})|(?<![가-힣])(?!두시(?:고|다|지(?!나)|던|거|길|기|려|어|겠|신|도록|구요)|(?<=(?:에|서|로|어|아|해|놔|히|게|잘|따로|그대로|둘) ?)두시[면는]|한시(?:라도|적|름|바삐|도 ?(?:빨|쉬)|가 ?(?:급|바)))(${WORD})) ?시(?!간|즌|트|험|작|리|안(?!에))(?: ?(\\d{1,2}) ?분| ?(반)(?=$|[^가-힣]|에|까|부|이|으|쯤|경|정|입|도|은|을))?|(?<!\\d)(\\d{1,2}):(\\d\\d)(?!\\d))|(정오|자정)`, 'g');
function timeOf([, part, digits, word, min, half, clock, past, name]) {
  if (name) return [name === '정오' ? 720 : 0];
  const said = digits ?? clock, h = word ? WORDS.indexOf(word) : +said, more = +(min ?? past ?? (half ? 30 : 0)), early = h % 12 * 60 + more, late = early + 720;
  if (h > 24 || more > 59) return null;
  if (!part) return h > 12 || /^0/.test(said || '') ? [h % 24 * 60 + more] : [early, late];
  return [/오전|새벽|아침/.test(part) || part === '밤' && (h === 12 || h < 6) || part === '낮' && (h === 10 || h === 11) ? early : late];
}

/* ── 수량, 깎아 준다는 말, 그 밖의 수 ── 「3일 전까지」, 「2시간」, 「2명」, 「1층」, 「201호」는 알려 드리는 말이라 묻지 않는다. 「3호로 준비할게요」나 「2kg」처럼 읽을 줄 모르는 수는 앱이 쓴 글에 없던 것이면 여쭙는다.
   우리말 수(「열세 개」, 「스무 장」)는 문의를 읽는 자리와 같은 것으로 읽는다. 「두세 개」는 몇 개인지 모르는 수(NaN)다 */
const VAGUE = '(?:열|스물|서른|마흔|쉰)?(?:한두|두세|두어|서너|네댓|너댓|네다섯|대여섯|예닐곱|일고여덟|여덟아홉|댓)|여남은|이삼십|삼사십|여러';
const PCS = [...THING, '송이', '벌', '부(?!탁|분|터|모|부|서|산|피|드|스|담)', '인분', '통(?!화|장|합|신|상|증|해|틀)', '조각', '되(?!나|는|면|요|죠|었|겠|지|어|니|고|게|묻|도|려|세|실|십|ㅂ)', '말(?!씀|고|랑|일|투|하|했|한|할|해|로|을|이|은|도)', '근(?!처|데|무|황|육|사|본|거|방)', '단(?!계|지|어|체|위|독|골|순|가|호|풍)', '접(?!시|수|근|히|어|는)', '마리', '쌍', '알(?!레|려|아|았|겠|뜰|코|바|맞|록|게|고)', '피스'].join('|');
const MANY = new RegExp(`((?<![\\d.,])\\d{1,4}|(?<![가-힣])(?:${VAGUE}|${NUMBER})) ?(?:${PCS})(?<more> ?더(?![가-힣]))?`, 'g'), SOLO = /(?<![가-힣])(하나|둘|셋|넷)(?! ?다(?:$|[^가-힣]))(?=$|[^가-힣]|(?:로|를|을|은|는|이|만|요|씩|랑|하고)(?:$|[^가-힣])|이?[에예]요|입니다|으로|이면)(?<more> ?더(?![가-힣]))?/g;
/* 사람 수로 받는 상품(「원데이 클래스 4명」)의 견적에서만 사람 수가 수량이다. 다른 견적의 「2명 예약」은 알려 드리는 말이다. 「30분」은 시간이라 「분」은 우리말 수에만 붙여 읽는다 */
const PERSONS = new RegExp(`((?<![\\d.,])\\d{1,3}(?= ?(?:명|인))|(?<![가-힣])(?:${VAGUE}|${NUMBER})(?= ?(?:명|인))|(?<![가-힣])(?:${WORD})(?= ?분)) ?(?:명|인(?!분)|분(?![가-힣]*(?:전|뒤|후)))(?<more> ?더(?![가-힣]))?`, 'g');
const CUT = /할인|세일|에누리|깎|빼 ?(?:드|줄게|주|서 ?드|고 ?받)|덜 ?받|싸게|저렴|반(?:값|만|액)|절반|무료|공짜|무상|거저|(?:서비스|덤|선물)로|그냥 ?(?:드|해 ?드|가져)|(?<!카드[는를]? ?|전화[는를]? ?)(?:안 ?받|받지 ?않)|면제|(?<!\d)(?!100 ?%)\d+ ?(?:%|퍼센트|프로(?![가-힣]))/g;
/* 읽지 못한 때: 「다음 주에」, 「주말에」, 「오전 중에」, 「한 시간 늦게」. 하루의 때(part)는 견적의 시각이 그 안에 들면 같은 말이다 */
const SOMEDAY = /(?:다다음|다음|담) ?(?:주|달)(?! ?[월화수목금토일](?:요일|욜))|주말(?! ?(?:은|는|에는?|에도|엔|도)? ?(?:휴무|쉬|쉽|영업|운영|문 ?[을을닫]))|월[초말]|연[초말]|며칠 ?(?:뒤|후)|다른 ?(?:날|요일)|(?:다음 ?|이튿)날(?! ?까지)|하루 ?(?:이틀|더|늦|일찍|빨리|당겨|미뤄|먼저)/g;
const SOMETIME = /(?:\d+|한|두|세|몇) ?(?:시간|분) ?(?:정도|쯤)? ?(?:늦|일찍|빨리|당겨|앞당|미뤄|먼저|뒤에|후에)|(?<part>오전|아침|점심|낮|오후|저녁|밤) ?(?:중|때|시간|늦게|일찍|쯤|까지|에)(?!는? ?(?:맛|드시|먹))/g, PARTS = { 오전: [0, 720], 아침: [0, 720], 점심: [660, 900], 낮: [600, 1080], 오후: [720, 1440], 저녁: [1020, 1440], 밤: [1080, 1440] };
/* 바꾸거나 못 한다는 말(「그날은 어려울 것 같아요」, 「딸기 대신 초코로」). 배송과 주차처럼 주문 밖의 일을 알리는 마디는 묻지 않는다 */
const TURN = /어렵|어려[울워운우]|힘들|곤란|안 ?(?:돼|되|됩|될|됐)|못 ?(?:하|해|합|할|한|만들|드(?!려서? ?죄송)|맞)|불가|품절|매진|소진|떨어[졌져]|다 ?(?:나갔|팔렸)|마감|취소|변경|바꿔|바꾸|바꿀|바뀌|바뀐|옮겨|옮기|미뤄|미루|당겨|당길|앞당|늦춰|늦출|다른 ?(?:날|시간|요일|상품|크기|걸|것)|대신|말고|아니(?!면)|없(?:어|습|네)|빠졌/, ELSE = /주차|엘리베이터|(?:배송|배달|택배|퀵|환불|교환|반품|취소|변경|카드|현금|영수증|계산서|포장|보관|냉장|냉동|전화|통화|연락|답장|답변|방문|쿠폰|적립|반려견?|화장실)(?:은|는|이|가|도|을|를|이?나|및|장|시|하[시실]|해 ?주)/;
/* 「즐거운 주말 보내세요」의 주말은 견적의 때가 아니고, 「문제없습니다」나 「어려운 점 있으시면」은 못 한다는 말이 아니다 */
const GREET = /(?:(?:즐거|행복|좋|편안|편히|따뜻|따듯|알찬|여유로|멋진|남은|포근|건강|풍성|뜻깊|기쁜)[가-힣]* ?)*(?:메리 ?)?(?:주말|연말(?: ?연시)?|연시|한 ?[주해]|새해|명절|연휴|하루|저녁|밤|오후|오전|아침|점심|크리스마스|성탄절|추석|날)(?: ?(?:도|은|을))? ?(?:잘|즐겁게|행복하게|편안히|편안하게|따뜻하게|건강하게)? ?(?:보내|되|맞이하|맞으)(?:세요|시길|시기|십시오|셔요|시고|시구)/g;
const FINE = /(?:문제|상관|이상|걱정|부담|지장|무리|불편(?:함|하심)?)(?:은|는|이|가|도|될 ?(?:것|거|일)(?:은|는|이|도)?)? ?(?:전혀 ?|하나도 ?)?없[가-힣]*|(?:[가-힣]+(?:고 ?싶[가-힣]*)? ?)?(?:점|부분|사항|것|거|내용|일|게)(?:이|은|도)? ?(?:더 ?)?(?:있으(?:면|시)|있을 ?(?:때|경우)|생기(?:면|시))[가-힣]*|(?:어려우|힘드|곤란하|안 ?되)시(?:면|거든)/g;
const NOTE = /오늘(?:도|은|하루도?)? ?(?:하루|좋은|즐거|행복|편안|남은)|(?:^|¶ ?)\d{1,2}[.)] |100 ?%|\d+(?: ?[-~] ?\d+)? ?(?:시간|분|일|주일?|달|개월|년|박|명|인|대|층|회|번|동|호선|번길|길|로|가지|위|살|학년|도(?![가-힣]))|\d{3,} ?호|\d{2,}-\d+/g;
function read(text, { today = '', count = 1, item = '', heads = false } = {}) {
  const s = tidy(text), money = amountsIn(s, count, tidy(item)), days = [], times = [], counts = [], parts = [], whens = [];
  let left = s;
  const hide = (from, to) => { left = left.slice(0, from) + '¤'.repeat(to - from) + left.slice(to); }, take = (re, fn) => { for (const m of [...left.matchAll(re)]) if (fn(m) !== null) hide(m.index, m.index + m[0].length); };
  const put = (list, m, value) => (value ? list.push({ ...value, from: m.index, to: m.index + m[0].length }) : null);
  for (const x of money) hide(x.from, x.to);
  take(/오늘(?:도|은|하루도?)? ?(?=하루|좋은|즐거|행복|편안|남은)/g, () => {});
  take(GREET, () => {});
  if (today) take(new RegExp(`(?<![\\d.,/-])(?:${+today.slice(2, 4)}|${+today.slice(2, 4) + 1})([-./]) ?${MM}\\1 ?${DD}(?!\\d)(?! ?시)\\.?${WEEK}`, 'g'), m => put(days, m, dayOf(m.groups, today)));
  for (const re of DAYS) take(re, m => put(days, m, dayOf(m.groups, today)));
  for (const re of [SPAN, TIME]) take(re, m => put(times, m, (at => at && { at })(timeOf(m))));
  // 「26일 3시 말고」, 「26일 3시에서 27일로 변경」의 앞쪽 때는 그때가 아니라는 말이다
  const last = [...days, ...times].sort((a, b) => b.from - a.from);
  for (const m of s.matchAll(/ ?(?:말고|대신|이? ?아니(?:고|라)|에서(?=[^.!?¶]{0,24}(?:변경|바꿔|바꾸|바꿀|옮겨|옮기|미뤄|미루|당겨)))/g)) {
    let edge = m.index;
    for (const w of last) if (w.to <= edge) { if (!/^[ ,]*(?:에|으?로|은|는|이|가)?[ ,]*$/.test(s.slice(w.to, edge))) break; w.no = true; edge = w.from; }
  }
  const cuts = (s.match(CUT) || []).map(x => x.replace(/ /g, ''));
  take(CUT, () => {});
  for (const re of heads ? [PERSONS, MANY] : [MANY]) take(re, m => put(counts, m, { n: valueOf(m[1]) || NaN, more: !!m.groups.more }));
  take(SOLO, m => put(counts, m, { n: ALONE[m[1]], more: !!m.groups.more }));
  take(SOMEDAY, m => { whens.push(m[0].replace(/ /g, '')); });
  take(SOMETIME, m => { parts.push(m.groups.part || m[0].replace(/ /g, '')); });
  take(NOTE, () => {});
  const turns = s.replace(FINE, ' ').split(/[.!?~¶]/).filter(x => !ELSE.test(x)).map(x => TURN.exec(x)?.[0].replace(/ /g, '')).filter(Boolean);
  return { money, days, times, counts, cuts, whens, parts, turns, rest: [...left.matchAll(/(\d[\d,.]*\d|\d) ?([^\d\s¶¤]?)/g)].map(m => m[1] + m[2]) };
}

/* own은 앱이 쓴 글, order는 가게 장부에 적을 견적, checks는 견적의 합계와 때다. 어긋나면 드릴 말(say)과 이어 갈 길(fit)을 준다.
   fit.price  새로 적으신 금액이 하나로 읽혀 견적이 그 값을 따라갈 수 있다(한 개 값과 합계)
   fit.keep   견적은 그대로 두고 보낼 수 있다. 글에 더 적혔거나 빠진 것이 news에 있다. 「변경」은 수나 때를 적지 않고 바꾸거나 못 한다고 하신 말이다
   fit.ask    값을 따로 적으셔야 한다
   fit이 없으면 날짜나 시각이 다른 것이다 */
const listed = list => `${list.join(', ')}${/[짜자]$/.test(list.at(-1)) ? '가' : '이'}`;
function differs(text, { send: { own, order, checks: [total, when] } }, today = '') {
  // 앱이 쓴 글에서 그 상품을 무엇으로 세었는지 본다(「티셔츠 30장」의 장)
  const extras = order.extras || [], many = order.count > 1, per = new RegExp(`^ ?${order.count} ?(${ONE})`).exec((order.item && own.split(order.item)[1]) || '')?.[1] || '개', o = { today, count: order.count, item: order.item || '', heads: /^(?:명|인|분)$/.test(per) };
  const now = read(text, o), was = read([own, order.item, ...extras.map(x => x.item)].filter(Boolean).join('\n'), o), due = read(when, o), [{ n: sum }] = amounts(total);
  /* 때: 견적의 때가 글에 있으면 그대로이고, 다른 때만 있으면 어긋난 것이다. 아예 적지 않으셨으면 빠졌다고 알린다 */
  const strange = (t, list, old, same) => !t.now && !list.some(d => same(t, d)) && !old.some(d => same(t, d)), sameTime = (a, b) => a.at.some(x => b.at.includes(x));
  const seat = (list, want, old, same) => (want.every(d => list.some(t => !t.no && same(t, d))) ? 'ok' : list.some(t => t.no && want.some(d => same(t, d)) || strange(t, want, old, same)) ? 'off' : 'none');
  const day = seat(now.days, due.days, was.days, sameDay), time = seat(now.times, due.times, was.times, sameTime);
  if (day === 'off' || time === 'off') return { say: `글의 날짜나 시각이 견적(${when})과 다릅니다. 견적을 빼고 보내거나 글을 맞춰 주세요.` };
  /* 금액: 상품이 하나뿐이고 수만큼 곱한 값이 합계면 한 개 값도 견적에 있는 값이다. 두 개 이상이면 한 개 값과 합계를 나누어 본다.
     더하거나 먼저 받는 돈(side)은 수가 우연히 상품 값과 같아도 앱이 그렇게 적은 것이 아니면 새 금액이다 */
  const even = !extras.length && order.price * order.count === sum, ones = new Set([order.price, ...extras.map(x => x.price), ...was.money.filter(x => x.each).map(x => x.n)]), sums = new Set([sum, order.price * order.count, ...extras.map(x => x.price * x.count), ...was.money.filter(x => !x.each).map(x => x.n)]);
  const total1 = x => x.n === sum && !(many && x.each), known = x => total1(x) || (x.side ? was.money.some(y => y.side && y.n === x.n) : many && x.each ? ones.has(x.n) : many && x.all ? sums.has(x.n) : ones.has(x.n) || sums.has(x.n)), other = now.money.filter(x => !known(x));
  // 「90,000원 말고 45,000원만 받을게요」의 45,000원은 한 개 값과 같은 수여도 새로 적으신 금액이다. 두 개인 견적에 「1개 45,000원」만 적으셨으면 한 개만 준비한다는 말일 수 있다
  const pieces = now.counts.some(x => x.n === order.count && !x.more), states = now.money.filter(x => total1(x) || even && x.each && (!x.one || pieces) && x.n === order.price), denied = states.length > 0 && states.every(x => x.out || x.soft), fresh = now.money.filter(x => !x.side && !x.out && (!known(x) || denied && !x.each && !states.includes(x))), said = states.some(x => !x.out && !x.soft) || states.length > 0 && !fresh.length;
  if (!said && fresh.length && fresh.every(x => x.told)) {
    const prices = [...new Set(fresh.map(x => (!many || x.each ? x.n : x.all && x.n !== order.price ? x.n / order.count : NaN)))], [price] = prices;
    // 반값보다 낮거나 두 배보다 높은 돈은 값이라고 적으셨어도 잘못 적으셨거나 다른 돈일 수 있다. 큰 단추로 권하지 않고 값을 적으시게 한다
    if (prices.length === 1 && !extras.length && isPrice(price) && price >= order.price / 2 && price <= order.price * 2) return { say: `글에 적으신 ${many ? `한 ${per} ${won(price)}, 모두 ` : ''}${won(price * order.count)}으로 견적도 맞춰 보냅니다. 금액이 맞는지 확인해 주세요.`, fit: { price, amount: price * order.count } };
  }
  if (!said && (now.money.length || now.cuts.length > was.cuts.length)) return { say: many && fresh.length === 1 && !fresh[0].each && Number.isFinite(fresh[0].n) && !extras.length ? `글에 적으신 금액이 한 ${per} 값인지 모두 합한 값인지 알 수 없습니다. 견적을 빼고 보내거나 한 ${per} 값을 적어 주세요.` : `글의 금액이 견적(${total})과 다릅니다. 견적을 빼고 보내거나 값을 새로 적어 주세요.`, fit: { ask: true } };
  const lack = [day === 'none' && '날짜', time === 'none' && '시각', !said && '금액'].filter(Boolean);
  if (!said && lack.length > (due.days.length > 0) + (due.times.length > 0)) return { say: `글에 ${listed(lack)} 적혀 있지 않습니다. 견적을 빼고 보내거나 글에 적어 주세요.` };
  // 앱이 쓴 글에도 있던 말은 그 수만큼 뺀다(「주차 무료」)
  const units = new Set([...was.counts.map(x => x.n), order.count, ...extras.map(x => x.count)]), added = (list, old) => { const rest = [...old]; return list.some(x => { const i = rest.indexOf(x); if (i >= 0) rest.splice(i, 1); return i < 0; }); };
  const within = p => was.parts.includes(p) || !!PARTS[p] && due.times.some(t => t.at.some(x => x >= PARTS[p][0] && x < PARTS[p][1]));
  const news = [(now.days.some(t => !t.no && (strange(t, due.days, was.days, sameDay) || due.days.some(d => slip(t, d)))) || added(now.whens, was.whens)) && '날짜', (now.times.some(t => !t.no && strange(t, due.times, was.times, sameTime)) || !now.parts.every(within)) && '시각', other.length > 0 && '금액',
    now.counts.some(x => !units.has(x.n) || x.more && !was.counts.some(y => y.more && y.n === x.n)) && '수량', added(now.cuts, was.cuts) && '할인', now.rest.some(x => !was.rest.includes(x)) && '숫자'].filter(Boolean);
  const turned = !news.length && added(now.turns, was.turns);
  if (!lack.length && !news.length && !turned) return null;
  const say = turned ? `글에 ${lack.length ? `${listed(lack)} 적혀 있지 않고, ` : ''}내용을 바꾸거나 어렵다는 말이 있습니다.` : !news.length ? `글에 ${listed(lack)} 적혀 있지 않습니다.` : lack.length ? `글에 ${listed(lack)} 적혀 있지 않고, 견적에 없는 ${listed(news)} 있습니다.` : `견적에 없는 ${listed(news)} 글에 있습니다.`;
  return { say: `${say} 견적은 ${when}, ${total} 그대로 함께 나갑니다.`, fit: { keep: true }, news: [...lack.map(x => `${x} 없음`), ...news, ...(turned ? ['변경'] : [])] };
}

module.exports = { differs, amounts, isPrice, PRICE_MAX };
