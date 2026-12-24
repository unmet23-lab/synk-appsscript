'use strict';
/* 손님 문의를 AI가 알아듣고 값은 가게가 적어 둔 표에서 셈하는 길(2026-12-25). 파일, 화면, 통신을 모르는 순수한 부분이다.
   AI에는 번호 붙은 값 줄과 규칙 줄, 연락처를 가린 손님 글만 보낸다. AI는 줄 번호와 개수, 규칙 번호와 횟수, 날짜, 사장님께 넘길지만 답하고 돈은 답하지 않는다.
   총액은 언제나 여기서 셈한다. 고른 줄의 근거가 손님 글에 없거나 값의 뜻이 하나로 서지 않으면 셈하지 않고 사장님께 넘긴다.
   켜고 끄는 자리는 회사 서버의 solio-plans.mjs(SOLIO_READ) 하나다. 꺼져 있으면 readAsk는 받은 것을 그대로 돌려준다. */
const { maskSensitive } = require('./bizplan-profile-schema.cjs');

const ONCE = '한 번 더하기', EACH = '개수마다 더하기', PLUS = '비율 더하기', MINUS = '비율 깎기', TIER = '수량이나 크기 구간', NOTE = '조건만';
const EFFECTS = Object.freeze([ONCE, EACH, PLUS, MINUS, TIER, NOTE]), ADDS = [ONCE, EACH, PLUS, MINUS];
const LIMITS = Object.freeze({ lines: 100, rules: 60, row: 120, store: 200, said: 1500, count: 9999, won: 1e9 });
const str = v => (typeof v === 'string' ? v : ''), isObj = v => !!v && typeof v === 'object' && !Array.isArray(v), list = v => (Array.isArray(v) ? v : []);
const tidy = s => s.replace(/\s+/g, ' ').replace(/^[\s,./·|→>~:)-]+|[\s,./·|→>:(-]+$/g, '').trim(), bare = s => s.replace(/\([^()]*\)/g, ' ');
const flat = s => s.replace(/\s/g, '').toLowerCase(), esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cut = s => (s.length > LIMITS.row ? s.slice(0, LIMITS.row - 1) + '…' : s), comma = n => Math.abs(n).toLocaleString('en-US'), number = s => Number(s.replaceAll(',', ''));

/* ── 돈 읽기 ── 「12,300원」, 「1만 2천원」, 「1.2만 원」, 「7만」, 「₩1,200」, 「12300」. 「7,000장」처럼 세는 말이 붙은 수와 모델 번호는 돈이 아니다 */
const COUNTED = /^(?:대|\s?(?:장|매|개|건|부|권|벌|세트|박스|상자|팩|묶음|명|인분?|분|시간|일|주|개월|월|년|번|회|호|구|판|도|폭|평|층|곳|군데|자|쪽|페이지|단|줄|수|컷|다발|송이|병|통|롤|그램|키로|cm|mm|km|m|kg|g|ml|l|px?|%|×|x|\*|헤베|㎡|인치))(?=$|[^가-힣A-Za-z]|이상|이하|이내|이나|미만|초과|까지|부터|기준|당|씩|짜리|정도|[이은는을를의에로만])/i;
const NUM = String.raw`\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?`;
const MONEY = new RegExp(String.raw`(?<![\d.,A-Za-z×]|\d-)(?:₩\s*)?(?:(${NUM})\s*만(?:\s*(\d)\s*천)?(?:\s*(\d{3,4})(?![\d,]))?|(\d+(?:\.\d+)?)\s*천(?:\s*(\d{3})(?![\d,]))?|(${NUM}))(?!\d|-\d)(\s*원(?![형두단피목]))?`, 'g');
function moneys(text) {
  const out = [];
  for (const m of text.matchAll(MONEY)) {
    const [all, man, manChun, manRest, chun, chunRest, plain, unit] = m, before = text.slice(0, m.index), after = text.slice(m.index + all.length), signed = /[+＋]\s*$|[(\s]-$/.test(before) || all.startsWith('₩');
    const won = Math.round(man ? number(man) * 10000 + Number(manChun || 0) * 1000 + Number(manRest || 0) : chun ? Number(chun) * 1000 + Number(chunRest || 0) : number(plain));
    // 「원」이 없으면 세는 말이 붙지 않은 천 원 넘는 수만 돈으로 본다. 「2027」이나 「00123」은 백 원 단위로 떨어지지 않는다. 백 원 단위는 「+300」이나 「1호 300, 2호 1,300원」처럼 값이 늘어선 줄에서만 본다
    const small = !!plain && won < 1000, listed = /[호장매개구형]\s$/.test(before) && /^\s*[,/·]/.test(after);
    const odd = plain && (won % 10 || (!plain.includes(',') && (won % 100 || plain.startsWith('0')))), word = !plain && /^(?!부터|정도|대(?![가-힣])|내외|안팎|이상|이하|미만|까지|씩|추가|할인)[가-힣]/.test(after);
    if (!unit && (COUNTED.test(after) || (/[A-Za-z]-$/.test(before) && plain && !plain.includes(',')) || (!signed && (odd || word)) || (small && (won < 100 || won % 100 || !(signed || listed))))) continue;
    out.push({ start: m.index, end: m.index + all.length, won, small: small && !unit && !signed });
  }
  return out.some(m => !m.small) ? out : [];
}
/* 값 바로 앞뒤의 말로 「부터」, 폭(3,000~7,000원), 문턱(20만원 미만이면), 부호를 가른다. 「머리 손질 - 12,300원」의 줄은 빼는 표가 아니다 */
const FROM = /^(?:대(?=부터|$|[^가-힣])|\s*(?:부터|~(?!\s*\d)|\+\s*[@aα&]|이상|내외|안팎|정도|쯤|전후))+/i;
const GATE = /^\s*(이상|초과|(?:을|를)?\s*넘|미만|이하|까지|이내|안\s*(?:되|넘))(?=\s*(?:이?면|[은는을기]|시(?![가-힣])|일\s|주문|결제|구매|구입|이용|상당|무료|배송|택배|할인|서비스|[₩\d]))/;
function values(text) {
  const all = moneys(text), out = [];
  for (let i = 0; i < all.length; i++) {
    const m = { ...all[i] }, next = all[i + 1], before = text.slice(0, m.start), gate = GATE.exec(text.slice(m.end));
    if (gate) { out.push({ ...m, gate: /이상|초과|넘/.test(gate[1]) && !/안/.test(gate[1]) ? 'over' : 'under' }); continue; }
    if (next && /^\s*(?:~|-|–|에서)\s*$/.test(text.slice(m.end, next.start))) { m.end = next.end; m.from = true; i++; }
    const more = FROM.exec(text.slice(m.end));
    if (more) { m.from = true; m.end += more[0].length; }
    if (/(?:최저|최소|최대|약|대략|평균)\s*$/.test(before)) m.from = true;
    m.sign = /[+＋]\s*$/.test(before) ? 1 : /[△▽]\s*$|\([-−–]$/.test(before) || (/\s[-−–]$/.test(before) && OFF.test(text)) ? -1 : 0;
    out.push(m);
  }
  return out;
}

/* ── 줄의 뜻을 가르는 말 ── */
const ADD = /추가(?!\s*(?:구매|주문|구성))|더하|더함|할증|가산/, OFF = /할인(?!\s*(?:가|된|판매|행사가))|깎|빼|차감|감액|낮은\s*값/, MORE_PAY = /(?:^|\s)더(?=$|[\s(.])|더\s*(?:받|붙|내|드|들)/;
/* 값 바로 뒤에 붙은 말. 「추가」, 「씩 더함」, 「을 더 받습니다」, 「할인」 */
const ADD_AFTER = /^\s*(?:을|를|이|가|씩|까지)?\s*(?:추가|더(?=$|[\s(.,하함받붙내드들])|할증|가산|별도(?!\s*(?:문의|견적|상담)))/, OFF_AFTER = /^\s*(?:을|를|이|가|씩|까지)?\s*(?:할인|깎|빼|차감|감액|낮은)/;
const WORK = /(?:디자인|시안|도안|제판|스크린|샘플|설치|철거|포장|편집)비/, FEE = new RegExp(`배송|택배|배달|퀵|출장비|운송|운임|주차비|수수료|급행료|${WORK.source}`), SHIP = /배송|택배|배달|퀵|운송|운임/;
/* 「리본을 금색으로 바꾸면 얼마」는 더하는 돈이고, 「7장 이상이면 얼마」, 「작은 방이면 얼마」, 「둘을 구매하면 얼마」는 파는 값이다 */
const IF = /(?<!이상|이하|미만|초과|부터|(?:구매|주문|구입|결제)하)(?<=[하되드우추꾸키리기시]|[가-힣]으)면(?=[\s,(]|$)|바꾸기|(?:넘으면|넘기면|초과하면|초과\s*시).*마다|늘\s*때/;
const AFTERWARD = /(?:무료|포함|까지)[^\d]{0,14}(?:이후|초과|그\s*뒤)/;
const CASH = /취소|환불|위약금|예약금|계약금|보증금|선금|착수금/, BACK = /^\s*(?:을|를|은|이|가)?\s*(?:돌려|환불|적립|환급|페이백)/;
const PER = /(?:때|개|장|매|벌|대|건|명|인|사람|곳|군데|권|판|구|쪽|평|평수|번|회|팀|자|박스|세트|상자|제품|상품|케이크|페이지|헤베|㎡|m|미터|시간|(?<=\d\s?)분|색|도|면|단|줄|자리)\s*(?:마다|당(?!일)|씩)/;
const ONE = /한\s*번|1회만|주문당|건당|배송|택배|배달|퀵|출장|운송|운임|급행료|(?:디자인|시안|도안|제판|샘플|편집)(?:비|[을를]?\s*(?:맡기|의뢰|부탁))|찾아가|픽업|방문|수령/;
/* 값을 물어봐야 아는 줄. 수량이나 크기마다 값이 다르다는 말은 표에 이미 줄로 있으니 조건으로만 본다 */
const APART = /별도|따로|시가|견적/, UNKNOWN = /별도|따로|시가|견적|(?:상담|문의|협의)\s*(?:후|뒤에?|로|시)?\s*(?:결정|정함|정한다|정합니다|조율)?\s*$|달라|다름|차이|변동/;
const SURE = /정확한|최종|확정|실제\s*(?:값|금액|가격)/, BY_SIZE = /(?:수량|장수|매수|크기|사이즈|호수|평수|종이|재질|면)[^.]*(?:마다|따라|별로)/;
const VAT = /(?:부가세|부가가치세|vat)\s*(?:(?:는|가|은|이)\s*)?(?:10\s*(?:%|퍼센트|프로)\s*)?(?:(?:는|가|은|이)\s*)?(별도|따로|미포함|불포함|제외|추가|더|포함)/i;
const FREE = /무료|(?<!금액\s?)없음|없어|없다|면제|안\s*받|서비스/;
/* 주문하는 수를 세는 말. 「몇 인용」, 「몇 구」, 「몇 호」, 「몇 kg」은 물건의 크기라 수량으로 보지 않는다 */
const LOT = '(?:장|매|벌|세트|박스|상자|부|권|개|대|팩|묶음|판)';
const RANGES = new RegExp([`(\\d[\\d,]*)\\s*${LOT}?\\s*[~–-]\\s*(\\d[\\d,]*)\\s*${LOT}(?!입)`, `(\\d[\\d,]*)\\s*${LOT}\\s*(?:이상|부터|~(?!\\s*\\d))`, `최소\\s*(?:주문\\s*)?(?:수량\\s*)?(\\d[\\d,]*)\\s*${LOT}`,
  `(\\d[\\d,]*)\\s*${LOT}\\s*(미만|이하|까지|이내)`, `(\\d[\\d,]*)\\s*${LOT}\\s*(?:을|를)?\\s*(?:초과|넘)`, `(\\d[\\d,]*)\\s*${LOT}\\s+(?=(?:장|매|개|벌|세트)당)`].join('|'), 'g');
function range(text) {
  const all = [...text.matchAll(RANGES)].map(([, a, b, least, min, most, how, over, lot]) => (a ? { min: number(a), max: number(b) } : least || min || lot ? { min: number(least || min || lot) } : over ? { min: number(over) + 1 } : { max: number(most) - (how === '미만' ? 1 : 0) }));
  return all.length === 1 ? all[0] : {};
}

/* ── 한 줄에 값이 여럿일 때의 이름 ── 「리본 5폭 2m 4,100 / 3m 6,200」의 둘째는 「리본 5폭 3m」다.
   같은 종류의 말(m, 장, 호)이 앞 이름에 있으면 그 자리를 갈고, 고르는 말(단면과 양면, A4와 A3) 하나면 끝 낱말을 간다. 나머지는 적힌 그대로 둔다 */
const pieces = s => s.match(/\([^()]*\)|[^\s()]+(?:\([^()]*\))?/g) || [];
const kind = w => (/^(?:미니|도시락)$/.test(w) ? '호' : /^\(?\s*(?:[A-Za-z]|\d[\d,.]*(?:\s*[~-]\s*\d[\d,.]*)?)\s*([가-힣㎡]+?|[a-z]+)(?=$|[\s()\d]|이상|이하|이내|미만|초과|까지|부터|이나|[은는을를시]|짜리)/i.exec(w)?.[1] || '').toLowerCase();
const PICK = /^(?:단면|양면|[소중대]|특대|[특소중대]형|소량|대량|[SMLX]{1,3}|[AB]\d(?:\s*이[하상내])?|유색|백색|흰색|검정|미니|도시락|기본|고급|일반|특수|프리미엄|성인|아동|남성?|여성?|평일|주말|오전|오후|가정용|업소용|실내용?|실외용?)[은는이만]?(?:\([^()]*\))?$/;
const PER_ONLY = /^1?\s*(?:장|매|벌|개|대|건|명|인|권|곳|세트|박스|시간)당(?:\s*추가)?$/, MORE = /비수기|성수기|주말|평일|야간|할인가?|이벤트|참여|이상|이하|미만|초과|당일|시\s|[대장개]당/;
/* before는 앞 값들의 온전한 이름이다. 같은 종류의 말이 든 가장 가까운 이름을 바탕으로 삼는다 */
function named(before, own) {
  const mine = pieces(own), k = kind(mine[0] || ''), first = (own && k && before.findLast(name => pieces(name).some(w => kind(w) === k))) || before.at(-1) || '', base = pieces(first);
  if (!first || !own) return tidy(own || first);
  if (PER_ONLY.test(own)) return tidy(first.replace(/\s*\S+당$/, '') + ' ' + own);
  // 「단면 20장」 다음의 「양면 20장」은 두 말을 제자리에서 함께 간다
  const spots = mine.map(w => base.findLastIndex(b => (kind(w) ? kind(b) === kind(w) : PICK.test(w) && PICK.test(b))));
  if (mine.length > 1 && !spots.includes(-1) && new Set(spots).size === mine.length) return tidy(base.map((w, i) => (spots.includes(i) ? mine[spots.indexOf(i)] : w)).join(' '));
  const at = k ? base.findLastIndex(w => kind(w) === k || kind(w.replace(/^[^(]*\(/, '(')) === k) : -1;
  if (at >= 0) {
    const inside = kind(base[at]) !== k, rest = base.slice(at + 1).filter(w => !kind(w) && !PICK.test(w) && !/^(?:\(|이상|이하|이내|미만|초과|까지|부터)/.test(w) && !mine.includes(w));
    return tidy([...base.slice(0, at), ...(inside ? [bare(base[at])] : []), ...mine, ...rest].join(' '));
  }
  if (mine.length === 1 && base.length > 1 && (k || PICK.test(own))) return tidy([...base.slice(0, base.at(-1).startsWith('(') ? undefined : -1), own].join(' '));
  return tidy(MORE.test(own + ' ') && !(mine.length > 1 && mine.at(-1) === base.at(-1)) ? first + ' ' + own : own);
}

/* ── 줄 하나 ── 값마다 이름과 뒤에 붙은 말을 떼어 값 줄과 규칙 줄로 나눈다. head는 윗줄에서 물려받은 상품 이름이다.
   더하는 돈인지 뚜렷하지 않으면 값 줄로 둔다. 어느 쪽으로 읽어도 더한 총액은 같다 */
const TAIL = /^\s*(?:(?:을|를|이|가|씩|까지)?\s*(?:추가|더함|더하기|더|할인|할증|차감|별도|낮은 값)(?:\s*(?:됩니다|돼요|입니다|이에요|예요|받습니다|받아요|붙습니다|붙어요|붙는다|드립니다))?)?\s*(?:\([^()]*\))?/;
/* 「수정 2번을 넘으면 1번마다」, 「10명 초과 시 1인당」, 「3회까지 무료, 이후 회당」의 2, 10, 3. 넘은 만큼만 센다 */
const PAST = /(\d+)\s*(번|회|장|매|개|벌|명|인|쪽|페이지|시간|평|글자|자|곳|컷|km|키로|킬로)\s*(?:(?:을|를|이|가)?\s*(?:넘|초과)|(?:까지|무료|포함)[^\d]{0,14}(?:이후|초과|추가|넘|그\s*뒤))/;
const stepOf = (near, each) => Number(new RegExp(`(\\d+)\\s*(?:\\S{1,3}\\s*(?:늘(?:어날|릴)?|넘을)\\s*)?${esc(each)}`).exec(near)?.[1] || 1);
/* 「45,000원 → 32,000원」은 예전 값과 지금 값이다. 뒤가 더 낮으면 앞 값을 지우고 지금 값으로 읽는다. 뒤가 더 높으면 언제부터인지 알 수 없어 그대로 두고 셈하지 않는다 */
function nowOnly(text) {
  const all = moneys(text), cuts = all.filter((m, i) => all[i + 1] && all[i + 1].won < m.won && /^\s*(?:→|⇒|➜|➡|->|=>)\s*$/.test(text.slice(m.end, all[i + 1].start)));
  return cuts.reduceRight((t, m) => t.slice(0, m.start) + t.slice(all[all.indexOf(m) + 1].start), text);
}
function readLine(source, head = '') {
  const lines = [], rules = [], raw = nowOnly(source).replaceAll('￦', '₩').replace(/(?<=원|\d)\s*\/\s*(?:1\s*)?(인|명|개|장|매|벌|시간|회|건|평|일|박)(?=$|[\s,/.)])/g, ' (1$1당)').replace(/(?<=^|[\s:(])만(?=\s*(?:\d\s*천\s*)?원)/g, '1만'), say = tidy(raw), withHead = s => tidy(head && !s.includes(head) ? `${head} ${s}` : s);
  const rule = (words, effect, won, more = {}) => rules.push({ words: cut(withHead(words)), effect, amount: won, ...more }), vat = VAT.exec(raw), apart = !!vat && vat[1] !== '포함';
  let text = raw;
  if (vat) {
    text = raw.replace(vat[0], ' ').replace(/\(\s*[,/]?\s*\)/g, ' ');
    if (!moneys(text).length) { rule(say, apart ? PLUS : NOTE, apart ? 10 : null, apart ? { always: true } : {}); return { lines, rules }; }
  }
  const all = values(text), won = all.filter(v => !v.gate), gates = {}, left = all.reduceRight((t, v) => t.slice(0, v.start) + ' '.repeat(v.end - v.start) + t.slice(v.end), text);
  // 돈인지 알 수 없는 「4천」이 남았으면 어느 이름의 값인지 갈린다. 줄을 통째로 두고 셈하지 않는다
  const stray = won.length > 0 && [...left.matchAll(/\d\s*(?:만|천)(?!\s*\d)|\d\s*원(?![형두단피목])/g)].some(m => !COUNTED.test(left.slice(m.index + m[0].length)));
  // 「5만원 이상 무료배송, 미만 3,000원」의 3,000원은 5만원에 못 미칠 때의 돈이다
  for (const g of all) if (g.gate) gates[g.gate === 'over' && won.length && /^[^,/\d]*(?:무료|없음|없어|면제|서비스)/.test(text.slice(g.end)) ? 'under' : g.gate] = g.won;
  if (!won.length) {
    const rates = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|퍼센트|프로(?![가-힣]))/g)], times = Number(/(?:단가|값|가격|요금|금액)의?\s*(\d+(?:\.\d+)?)\s*배/.exec(text)?.[1] || 0), more = ADD.test(text) || MORE_PAY.test(text), gated = Object.keys(gates).length > 0;
    const sized = [...text.matchAll(RANGES)].length > 0, fee = FEE.test(text) && !/포함|착불/.test(text) && !FREE.test(text);
    if (CASH.test(text)) rule(say, NOTE, null);
    else if (rates.length && (OFF.test(text) || more || FEE.test(text))) rule(say, OFF.test(text) ? MINUS : PLUS, rates.length === 1 && !/%\s*(?:~|부터)|~\s*\d+\s*%/.test(text) ? Number(rates[0][1]) : null, gates);
    else if (times > 1) rule(say, PLUS, Math.round((times - 1) * 1000) / 10);
    else if (FREE.test(text) && (gated || SHIP.test(text))) rule(say, NOTE, null, { free: true, ...gates });
    else if ((more || fee || OFF.test(text) || (UNKNOWN.test(text) && (APART.test(text) || !(sized || BY_SIZE.test(text))))) && !SURE.test(text)) rule(say, EACH, null);
    else rule(say, sized ? TIER : NOTE, null, range(text));
    return { lines, rules };
  }
  // 값과 값 사이의 글을 앞 값의 꼬리와 다음 값의 이름으로 나눈다. 「향 추가: 장미 700원, 백합 900원」의 향 추가는 모든 값의 이름이다
  const parts = [], headed = /^\s*([^:：\d]{1,24}?)\s*[:：]\s*(?=\S)/.exec(text.slice(0, won[0].start));
  let at = headed ? headed[0].length : 0, rest0 = '';
  for (const [i, v] of won.entries()) {
    const name = text.slice(at, v.start).replace(/[+＋−△▽₩–-]\s*$/, ''), end = won[i + 1]?.start ?? text.length, rest = text.slice(v.end, end), ask = i === won.length - 1 && /^(.*?)\s*[/,|]\s*([^/,|()]*(?:상담|문의|견적|협의|시가)[^/,|()]*)$/.exec(rest), nested = /^\s*\(/.test(name) && i > 0;
    const tail = i < won.length - 1 ? TAIL.exec(rest)[0] : (ask ? ask[1] : rest).replace(/^\s*\)/, '');
    if (ask) rest0 = tidy(ask[2]);
    at = v.end + (i === won.length - 1 ? rest.length : tail.length);
    parts.push({ ...v, nested, from: !!v.from || (nested && parts[i - 1].from), sign: v.sign || (/^[\s,/·|]*[+＋]/.test(name) ? 1 : 0), own: tidy(name.replace(/^\s*[()]/, m => (i || m.includes(')') ? ' ' : '('))), after: tail, tail: tidy(tail) });
  }
  const title = headed && !/^(?:가격표?|값|메뉴|요금|단가|상품|품목|기본)$/.test(tidy(headed[1])) ? tidy(headed[1]) : '', first = parts[0].own, last = parts.at(-1), adding = s => ADD.test(bare(s)) || IF.test(bare(s)) || AFTERWARD.test(bare(s)) || (FEE.test(bare(s)) && !/포함/.test(s));
  // 끝의 「추가」가 앞의 값에도 걸리는지. 「소형 700원, 대형 900원 더」는 모두 더하는 돈이고 「화분 12,300원, 받침 700원 추가」는 받침만이다
  const alike = parts.every(p => kind(pieces(p.own).at(-1) || '') === kind(pieces(last.own).at(-1) || '')) && (!!kind(pieces(last.own).at(-1) || '') || (parts.every(p => !/\s/.test(p.own)) && Math.max(...parts.map(p => p.won)) < 3 * Math.min(...parts.map(p => p.won))));
  const every = (ADD_AFTER.test(last.after) || OFF_AFTER.test(last.after)) && !ADD.test(last.own) && (!!title || alike || /[은는]\s/.test(first));
  // 이름 없이 값만 잇따르면(「1,230원 / 4,560원」, 「6만원 → 7만원」) 어느 값인지 갈린다. 줄을 통째로 두고 셈하지 않는다
  if (stray || parts.slice(1).some(p => !p.own)) {
    if (parts.some(p => p.sign) || ADD_AFTER.test(last.after) || adding(first) || adding(title)) rule(say, EACH, null);
    else lines.push({ text: cut(withHead(say)), won: null, from: false });
    return { lines, rules };
  }
  const names = [first];
  if (rest0) rule(named([named([first], last.own)], rest0), EACH, null);
  let ruled = false;
  for (const [i, p] of parts.entries()) {
    const name = i && !title ? named(names, p.own) : p.own, near = ` ${p.own} ${p.won}원${p.after}`, off = p.sign < 0 || (!p.sign && !ADD_AFTER.test(p.after) && (OFF_AFTER.test(p.after) || (every && OFF_AFTER.test(last.after))));
    if (i) names.push(name);
    // 돌려주거나 미리 받는 돈은 값이 아니다. 「할인」이 이름에만 있으면 깎는 돈인지 깎은 값인지 갈려 셈하지 않는다
    if (CASH.test(bare(p.own)) || CASH.test(title) || BACK.test(p.after)) { rule(parts.length === 1 ? say : `${name} ${comma(p.won)}원 ${p.tail}`, NOTE, null); continue; }
    const doubt = !off && !p.sign && !ADD_AFTER.test(p.after) && (OFF.test(bare(p.own)) || OFF.test(title)) && !/%/.test(p.own), price = p.won > LIMITS.won ? null : p.won;
    ruled = !!(p.sign || off || doubt || every || (p.nested && ruled) || ADD_AFTER.test(p.after) || adding(name) || adding(title) || all.length > won.length);
    if (!ruled) {
      const words = withHead([title && !name.includes(title) ? title : '', name, p.tail].filter(Boolean).join(' ')) || say;
      lines.push({ text: cut(words), won: price, from: p.from, ...(apart ? { taxed: true } : {}), ...range(words) });
      continue;
    }
    const words = parts.length === 1 ? say : [title && `${title}:`, name, `${off ? '-' : ''}${comma(p.won)}원${p.from ? '부터' : ''}`, p.tail || (off ? '할인' : '더함')].filter(Boolean).join(' ');
    const where = parts.length === 1 ? text : `${title} ${name} ${near}`, each = PER.exec(where)?.[0] || (/^\s*씩/.test(p.after) ? '씩' : ''), once = !each && (ONE.test(where) || all.length > won.length), step = each && each !== '씩' ? stepOf(where, each) : 1, past = each && PAST.exec(where);
    rule(words, once ? ONCE : EACH, p.from || doubt || price == null ? null : off ? -price : price, { ...(each || once || p.sign ? {} : { loose: true }), ...(step > 1 ? { step } : {}), ...(past ? { past: Number(past[1]), of: past[2] } : {}), ...gates });
  }
  return { lines, rules };
}

/* ── 값표 ── 가게 정보의 상품 칸과 가격 칸을 번호 붙은 줄로 만든다. 번호는 서버가 매기는 차례와 같다.
   loose는 한 번인지 개수마다인지 적히지 않은 돈, step은 「2쪽마다」의 2, past와 of는 「2번을 넘으면」의 2와 번, under와 over는 합계 문턱, always는 모든 값에 붙는 부가세다 */
const SETTING = /^(?:영업\s*시간|운영\s*시간|휴무일?|최소 준비시간|시간당 제작 한도|하루 제작 한도|시간대|정기|계좌|입금처|주소|위치|전화|연락처|문의처|홈페이지|인스타그램)\s*[:：]/;
const OPTION = /^(?:\d+(?:\.\d+)?\s*(?:호|장|매|구|명|인|평|분|시간|회|단|개|P|도|way)|미니|[소중대](?:형)?(?=[\s(:])|[SML](?=[\s(:])|단면|양면|평일|주말)/i;
const baseOf = text => tidy(text.replace(RANGES, ' ').replace(/(?:^|\s)[장매개벌]당(?=\s|$)/g, ' ').replace(/\(\s*\)/g, ' '));
/* 같은 돈을 두 칸에 다르게 적은 줄(「금색 리본 700원 추가」와 「금색 리본은 700원 추가」)은 하나로 본다 */
const sameRule = x => x.words.replace(MONEY, ' ').replace(/추가(?:금|비용)?|더함|더하기|더|[+\s,.:()]/g, '').replace(/[은는을를]$/, '') + x.amount;
function tableOf(...sources) {
  const lines = [], rules = [], seen = new Set(), rows = sources.map(str).join('\n').split(/[\n;]/).map(s => s.replace(/^[\s■□●○▶▷◆◇★☆※▪•·*]+/, '').trim());
  let head = '', parent = '';
  for (const [i, row] of rows.entries()) {
    if (!row) { head = parent = ''; continue; }
    if (SETTING.test(row)) continue;
    const option = OPTION.test(row.replace(/^[-\s]+/, ''));
    // 값 없이 상품 이름만 적은 줄 아래로 크기나 수량이 이어지면 그 이름을 물려준다. 「꽃바구니 1호 12,300원」 다음의 「2호 15,300원」도 같다
    const next = (rows[i + 1] || '').replace(/^[-\s]+/, '');
    if (/^\D{2,24}$/.test(row) && row.split(/\s+/).length < 5 && !/가능|불가|무료|포함|안내|문의|예약|주문|다$|요$/.test(row) && OPTION.test(next) && moneys(next).length) { head = tidy(row.replace(/[[\]<>「」【】]/g, ' ')); parent = ''; continue; }
    if (!option) head = '';
    const read = readLine(row, option ? head || (/^\d+\s*호/.test(row) ? parent : '') : '');
    for (const x of read.lines) {
      const key = x.text.replace(/\s/g, '') + x.won;
      parent = /^(.*\S)\s+(?:\d+\s*호|미니)\S*(?:\s*\([^()]*\))?$/.exec(x.text)?.[1] || (option ? parent : '');
      if (!seen.has(key)) { seen.add(key); lines.push(x); }
    }
    for (const x of read.rules) { const key = x.amount == null ? x.words : sameRule(x); if (!seen.has(key)) { seen.add(key); rules.push(x); } }
  }
  // 「액자 설치비 17,000원」처럼 붙는 돈만 적어 둔 값표는 그 일이 곧 파는 것이다. 값 줄이 하나도 없으면 금액이 선 줄을 값 줄로 옮긴다
  if (!lines.length) for (const x of rules.splice(0)) {
    if (x.amount > 0 && WORK.test(x.words) && !ADD.test(x.words) && !IF.test(x.words) && !('under' in x || 'over' in x)) lines.push({ text: tidy(moneys(x.words).reduceRight((t, m) => `${t.slice(0, m.start)} ${t.slice(m.end)}`, x.words)), won: x.amount, from: false });
    else rules.push(x);
  }
  // 「설치비는 벽마다 따로 붙음」은 값 줄에 이미 있는 돈을 세는 법이다. 값을 모르는 돈으로 보지 않는다
  for (const x of rules) { const fee = x.amount == null && ADDS.includes(x.effect) && /(?:마다|당|별로)\s*(?:따로|별도|각각)/.test(x.words) && FEE.exec(x.words)?.[0]; if (fee && lines.some(l => l.won != null && l.text.includes(fee))) x.effect = NOTE; }
  // 「7장 이상」 다음에 「20장 이상」이 있으면 앞 값은 19장까지다
  for (const x of lines) if (x.min && !x.max) { const next = lines.filter(y => y.min > x.min && baseOf(y.text) === baseOf(x.text)).map(y => y.min); if (next.length) x.max = Math.min(...next) - 1; }
  // 상품 칸에 이름만 적은 줄(「화분, 꽃바구니」)은 값 줄에 이미 있는 이름이면 규칙으로 보내지 않는다
  const named = x => x.effect === NOTE && x.words.split(/[,/·]/).every(w => lines.some(l => flat(l.text).includes(flat(w))));
  return { lines: lines.map((x, i) => ({ n: i + 1, ...x })), rules: rules.filter(x => !named(x)).map((x, i) => ({ n: i + 1, ...x })) };
}
/* 같은 추가금을 두 칸에 말을 바꿔 적은 줄(「금색 리본 추가」와 「금색이나 은색 리본으로 바꾸면」). 돈이 같고 한쪽의 낱말이 모두 다른 쪽에 들어 있다. 둘 다 고르면 두 번 더해진다 */
const gist = x => x.words.replace(MONEY, ' ').split(/[\s,.:;/()+]+/).map(w => w.replace(/(?:은|는|을|를|이|가|으로|로|의|에|도|나|이나|하면|시)$/, '')).filter(w => w.length > 1 && !/^(?:추가|더함|더하|금액|비용|가격|마다|경우|바꾸|기본)|당$/.test(w));
const within = (few, many) => few.some(w => many.join('').includes(w)) && few.every(w => many.join('').includes(w) || many.some(m => w.includes(m)));
const again = (a, b) => a.amount === b.amount && (within(gist(a), gist(b)) || within(gist(b), gist(a)));
/* AI에 보내는 줄 글. 앞 번호는 서버가 매긴다 */
const lineText = x => `${x.text} = ${x.won == null ? '값 모름' : `${comma(x.won)}원${x.from ? '부터' : ''}`}`;
const HOW = { [ONCE]: '한 번', [EACH]: '개수마다', [PLUS]: '비율', [MINUS]: '비율', [TIER]: '조건', [NOTE]: '조건' };
const ruleText = x => `${x.words} (${x.always ? '앱이 저절로 더함' : ADDS.includes(x.effect) && x.amount == null ? '값 모름' : HOW[x.effect]})`;

/* ── 손님 글에서 사람을 알아볼 것 가리기 ── 전화, 메일, 계좌, 카드 번호는 사업계획서에서 쓰는 가리개를 함께 쓴다.
   지역 이름은 출장비를 가르는 말이라 시, 구, 동까지 남기고 그 뒤의 상세 주소만 가린다. 배송을 알아듣도록 주소 자리는 따로 표시한다 */
const HID = '[가림]', HOME = '[주소]', PHONE = '[전화]', DIGIT = '[0-9공영일이삼사오육칠팔구]';
const LINK = /(?:https?:\/\/|www\.)\S+|(?<![\w@.-])(?:[a-z0-9-]+\.)+(?:com|net|kr|me|io|im|gl|ly|be|app|page|link|shop|store|co)(?:\/\S*)?(?![\w.])/gi;
const SPELLED = new RegExp(`[0공영]\\s*[1일]\\s*[016-9공영일육칠팔구][\\s-]*(?:${DIGIT}[\\s-]*){6,7}${DIGIT}`, 'g');
const HANDLE = /(?<!\S)@[A-Za-z0-9._]{3,}|(?<=(?:카톡|카카오톡|인스타|아이디|ID)\s*(?:아이디|ID)?\s*[:은는]?\s*)[A-Za-z][A-Za-z0-9._-]{3,}/gi;
const HOUSE = '(?:아파트|오피스텔|빌라|빌딩|타워|맨션|자이|푸르지오|래미안|힐스테이트|아이파크|더샵|롯데캐슬)', UNIT = String.raw`(?:\s*,?\s*(?:(?:지하\s*)?\d+\s*(?:층|호|동)|[A-Za-z가-하]\s?동)(?![가-힣]*\s*케))*`;
const REGION = '(?:(?!혹시|다시|역시|잠시|즉시|동시|임시|친구|가구|도구|입구|출구|문구|누구|하면|되면|이면|으면|라면|화면|단면|양면|측면|앞면|뒷면|자동|활동|이동|운동)[가-힣]{1,6}(?:시|군|구|읍|면|동)\\s+)', NOT_LOT = String.raw`(?!\d|\s*(?:개|장|매|벌|명|인|세트|박스|상자|판|권|번|색|도|원|만|천|시|일|월|분|센|cm|m))`;
const ADDRESS = [
  [new RegExp(String.raw`(${REGION}+)[가-힣A-Za-z0-9·]{1,20}(?:(?<![가세으])로|길)\s*(?:\d+(?:-\d+)?(?:번?길|번가길|가길)\s*)?\d+(?:-\d+)?(?:번지)?${NOT_LOT}${UNIT}`, 'g'), `$1${HOME}`],
  [new RegExp(String.raw`(?<![가-힣])[가-힣0-9]{2,12}(?:(?<![가세으])로|길)\s*\d+(?:-\d+)?\s+(?:\d+\s*동\s*)?(?:지하\s*)?(?:\d{1,2}\s*층|\d{3,4}\s*호)(?:\s*\d{2,4}\s*호)?`, 'g'), HOME],
  [new RegExp(String.raw`([가-힣]{1,6}\d?(?:동|읍|면|리)\s*)(?:\d{1,4}-\d{1,4}(?:번지)?|\d{1,4}번지)${NOT_LOT}${UNIT}`, 'g'), `$1${HOME}`],
  [new RegExp(String.raw`(?:[가-힣A-Za-z0-9]*${HOUSE}\s*)?\d{2,4}\s*동\s*\d{2,4}\s*호`, 'g'), HOME],
  [new RegExp(String.raw`[가-힣A-Za-z0-9]*${HOUSE}(?:\s*\d+\s*(?:층|호|동))+|\d{1,2}\s*층\s*\d{2,4}\s*호`, 'g'), HOME],
];
const FAMILY = '[김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용]', AFTER_NAME = '(?=\\s*(?:이고|이구|이에요|예요|이요|입니다|이며|님|씨|\\d|[,./\\n]|$|\\[))';
const NOT_NAME = /^(?:조부모|주인장|주인공|배우자|임산부|이모부|고모부|전문가|안주인|장인어|이벤트|이번주|이정도|이거는|여기는|지금은|오늘은|선생|원장|신랑신|신혼부|구매자|주문자|유치원|어머니|공방장|이용자|문의자|유튜브|인스타|연락처|전화[는은번]|주소[는지]|배송지|이메일|문의는)/;
const NAMES = [
  new RegExp(`(?<=(?:이름|성함|성명|예금주|입금자명?|수령인|수취인|주문자|신청자|예약자|받(?:는|으실)\\s*(?:분|사람)|보내는\\s*(?:분|사람))\\s*(?:[은는]|[:：])\\s*)[가-힣]{2,4}?${AFTER_NAME}`, 'g'),
  new RegExp(`(?<=(?:이름|성함|성명)\\s*)${FAMILY}[가-힣]{2}${AFTER_NAME}`, 'g'),
  new RegExp(`(?<=(?:예금주|입금자명?|수령인|받는\\s*(?:분|사람))\\s*)${FAMILY}[가-힣]{2}(?![가-힣])`, 'g'),
  new RegExp(`(?<![가-힣])${FAMILY}[가-힣]{2}(?=\\s?(?:님|씨)(?![가-힣]))`, 'g'),
  new RegExp(`(?<=(?:^|[\\s,.!?~])(?:저는|저|전)\\s)${FAMILY}[가-힣]{2}(?=이고|이구|이라고|라고|입니다|이에요|예요|인데|이요)`, 'g'),
  new RegExp(`(?<![가-힣])${FAMILY}[가-힣]{2}(?=이?라고\\s*(?:합니다|해요|하는데|하고))`, 'g'),
  // 전화번호 바로 앞의 세 글자. 「예시구 010-」처럼 구, 동, 역으로 끝나면 지역 이름으로 본다
  new RegExp(`(?<![가-힣])${FAMILY}[가-힣](?![구동시군역])[가-힣](?=\\s?[,/:]?\\s?(?:\\[전화\\]|01[016-9]|0[2-6]\\d?-))`, 'g'),
], NAME_AFTER = new RegExp(`(?<=\\[가림\\]\\s?[,/]?\\s?)${FAMILY}[가-힣](?![요만로는도를면다까에])[가-힣](?=입니다|이에요|예요|이요|이고|이구|\\s*(?:$|[,.!\\n]))`, 'g');
function maskSaid(raw) {
  const hide = name => (NOT_NAME.test(name) ? name : HID);
  let text = str(raw).replace(/[ㄱ-ㅎㅏ-ㅣ]+/g, ' ').replace(LINK, HID).replace(SPELLED, PHONE).replace(HANDLE, HID);
  for (const [re, to] of ADDRESS) text = text.replace(re, to);
  for (const re of NAMES) text = text.replace(re, hide);
  return maskSensitive(text).replaceAll(PHONE, HID).replace(NAME_AFTER, hide).replace(/[ \t]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim();
}

/* ── 손님 글에 나온 수 ── 「두 개」, 「이백장」, 「4천 장」처럼 말로 적은 수를 먼저 숫자로 바꾼 글(「2 개」, 「200장」, 「4000 장」)에서 읽는다. AI가 고른 줄과 개수의 근거로만 쓴다 */
const TENS = { 열: 10, 스물: 20, 스무: 20, 서른: 30, 마흔: 40, 쉰: 50, 예순: 60, 일흔: 70, 여든: 80, 아흔: 90 }, BRIEF = { 한: 1, 두: 2, 세: 3, 석: 3, 네: 4, 넉: 4 }, ONES = { 하나: 1, 둘: 2, 셋: 3, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, ...BRIEF };
const ROUGH = { 한두: '1~2', 두세: '2~3', 두서너: '2~4', 서너: '3~4', 네다섯: '4~5', 네댓: '4~5', 대여섯: '5~6', 예닐곱: '6~7' }, LOAN = { 원: 1, 투: 2, 쓰리: 3, 포: 4 }, SINO = ' 일이삼사오육칠팔구', BIG = { 만: 10000, 천: 1000, 백: 100 }, any = o => Object.keys(o).join('|');
const PIECE = '(?:개(?!월|업|봉)|장(?!소|면|식|미|갑)|매(?!장|일|번|주|달|년)|벌(?!써)|세트|박스|상자|판(?!매|넬|촉)|부(?=$|[\\s.,!?~)요만씩로를]|이[요고])|권|팩|묶음|병(?!원)|송이|다발|대(?!여|형|량|표|학|회|신|략|충|부분))';
const COUNTER = `(?:${PIECE}|명|분|인|사람|가지|색|곳|군데|알|구|줄|시|번|쌍|쪽|페이지|글자|자|마리|통|조|팀|층|호|폭|도|면|방향|컷|종|건|회|말|롤|미터|센치|센티|키로|킬로|평|꺼|커플|가족|단|칸|방|집|달|주|박|봉지|켤레|짝|잔|그릇)`;
const NATIVE = new RegExp(`(?<![가-힣])(?:(${any(TENS)})\\s?(${any(ONES)})?|(${any(ONES)}))(?=\\s?${COUNTER}|이?[요서]|에서|이나|[은는을를이도에만씩로랑와과]|하고|[\\s.,!?~)]|$)`, 'g'), COUNTS_ON = new RegExp(`^\\s?${COUNTER}|^에서|^이나|^~`);
const HANJA = /(?:([일이삼사오육칠팔구])?천)?\s?(?:([일이삼사오육칠팔구])?백)?\s?(?:([일이삼사오육칠팔구])?십)?([일이삼사오육칠팔구])?(?=\s?(?:장|매|개|벌|명|부|권|세트|박스|상자|팩|병|인분|인용|페이지|쪽|층|호(?!수)))/g;
const hanja = (all, chun, baek, ten, one, at, text) => {
  const digit = (c, has) => (c ? SINO.indexOf(c) : has ? 1 : 0), before = text.slice(0, at), after = text.slice(at + all.length), big = /[천백십]/.test(all), glued = /^\S/.test(all) && /[가-힣]$/.test(before);
  // 「사장님」, 「구매」, 「이 매장」은 수가 아니다. 한 글자는 「삼호」, 「오인분」처럼 한자말로 세는 것만 읽는다. 「천장에 달린」, 「동백 세트」, 「몇십 장」도 뺀다
  if (!all.trim() || (big ? /[수몇]$/.test(before) || (glued && /^[천백십]/.test(all)) || (/^\s*천$/.test(all) && !/^장\s*(?:이?요|이에|이고|이구|이면|정도|쯤|씩|만|으로|하면|주문|인쇄|제작|뽑|부탁|[.,!?~\d]|$)/.test(after)) : glued || !/^(?:인분|인용|페이지|층|호)/.test(after))) return all;
  return /^\s*/.exec(all)[0] + (digit(chun, /천/.test(all)) * 1000 + digit(baek, /백/.test(all)) * 100 + digit(ten, /십/.test(all)) * 10 + digit(one));
};
const digits = said => str(said).replace(/(\d),(?=\d{3})/g, '$1')
  .replace(new RegExp(`(?<=[가-힣])(?=(?:${any(TENS)})?(?:${any(ONES)}|${any(TENS)})(?:개|장|벌|매|박스|세트|상자|다발|송이|병|권)(?:[요만씩로랑]|이[요랑]|하고|[\\s.,!?~]|$))`, 'g'), ' ')
  .replace(/(?<![가-힣])(원|투|쓰리|포)\s?(?=웨이|도어|버너|인원)/g, (_, w) => LOAN[w])
  .replace(/(\d+(?:\.\d+)?)\s*([만천백])(?:\s*(\d)\s*([천백]))?/g, (_, n, unit, more, small) => Math.round(Number(n) * BIG[unit] + (more ? Number(more) * BIG[small] : 0)))
  .replace(HANJA, hanja).replace(new RegExp(`(?<![가-힣])(${any(ROUGH)})(?=\\s?${COUNTER})`, 'g'), (_, w) => ROUGH[w])
  // 「네, 맞아요」의 네와 「문 열 때」의 열은 세는 말 앞이 아니라 수로 보지 않는다. 「한쪽만 인쇄」의 한쪽도 쪽수가 아니다
  .replace(NATIVE, (all, ten, one, only, at, text) => { const after = text.slice(at + all.length), last = one || only || ''; return ((last in BRIEF || all === '열') && !COUNTS_ON.test(after)) || (all === '한' && /^\s?쪽/.test(after)) ? all : (TENS[ten] || 0) + (ONES[last] || 0); });
/* 날짜, 시각, 전화번호, 층은 개수의 근거가 아니다. 「3일 대여」는 남긴다 */
const WHEN = /20\d\d\s*[-.년]|\d{1,2}\s*월(?:\s*\d{1,2}(?:\s*일)?(?!\d|\s*(?:개|장|매|벌|명)))?|\d{1,2}\s*일(?!\s*(?:동안|간|대여|치|권|짜리))|\d{1,2}\s*시(?!간)(?:\s*\d{1,2}\s*분|\s*반)?|(?<!\d)\d{1,2}\s*\/\s*\d{1,2}(?!\d)|\d{2,4}-\d{3,4}-\d{4}|\d+\s*층/g;
/* 물건의 크기를 말하는 수. 「24쪽짜리」, 「여섯 구」, 「15키로」, 「세 시간」. 앞 둘(쪽과 구)은 표의 수와 꼭 같아야 하고, 나머지는 「20kg까지」처럼 폭으로 적힐 수 있어 표에 그 말이 있는지만 본다 */
const MEASURES = [['쪽|페이지|p(?![a-z])'], ['구(?![가-힣])|폭'], ['kg|키로|킬로', /kg|키로|킬로/i], ['평(?!일)', /평(?!일)|㎡/], ['시간(?!\\s*(?:쯤|정도)?\\s*(?:뒤|후|안|내|전|걸))', /시간|\d\s*분/], ['센치|센티|cm|mm|인치|미터|m(?![a-z])', /센치|센티|cm|mm|인치|미터|\dm|헤베|㎡|\d\s*[x×*]\s*\d/i]];
function numbersIn(said) {
  const text = digits(said), nums = s => [...s.matchAll(/\d+(?:\.\d+)?/g)].map(m => Number(m[0])), counted = unit => [...text.matchAll(new RegExp(`(\\d+)\\s?${unit}(?!\\s*(?:들|짜리|입))`, 'g'))].map(m => Number(m[1]));
  const found = [...nums(text.replace(WHEN, ' ')), ...(/커플|부부|둘이|쌍으로/.test(str(said)) ? [2] : [])].filter(Boolean).slice(0, 60), all = [...new Set(found)], out = new Set(all), made = new Set(all), area = new Set([...text.matchAll(/가로\s?세로\s*(\d+(?:\.\d+)?)/g)].map(m => Number(m[1]) ** 2));
  // 둘을 곱하거나 더한 수도 근거다(「세 개씩 두 곳」, 「흰색 열 개, 분홍 다섯 개」). 한 번 나온 수를 저와 짝짓지는 않는다
  found.forEach((a, i) => found.slice(i + 1).forEach(b => { area.add(a * b); made.add(a * b); made.add(a + b); }));
  // 세어 말한 개수(「두 개」, 「200장」). 「200장짜리」, 「12개입」은 물건의 크기라 세지 않는다. 「두세 개」, 「10~15장」은 개수가 정해지지 않은 것이다
  const wants = counted(PIECE).filter(n => n > 1), rough = new RegExp(`\\d\\s*[~-]\\s*\\d+\\s?${PIECE}`).test(text), ho = new Set([...text.matchAll(/(\d+)\s*호(?!수)/g)].map(m => Number(m[1])));
  const sizes = [...text.matchAll(/(\d+(?:\.\d+)?)(?:\s*(?:[~-]|에서|이나)\s*(\d+(?:\.\d+)?))?\s*(?:센치|센티|cm|인치|인분|인용|명\s*(?:이서|이|정도|쯤)?\s*(?:먹|드실|나눠))/gi)].map(m => [Number(m[1]), Number(m[2] || m[1])]);
  const marks = MEASURES.flatMap(([unit, near], i) => [...text.matchAll(new RegExp(`(\\d+(?:\\.\\d+)?)\\s?(?:${unit})`, 'gi'))].map(m => ({ n: Number(m[1]), word: flat(m[0]), near, long: i === 5 })));
  return { text, has: n => out.has(n), made: n => made.has(n) || area.has(n), area: n => area.has(n), counted, all, wants, rough, marks, ho, sizes, most: Math.max(0, ...counted(PIECE), ...counted('명')) };
}

/* ── AI의 답으로 셈하기 ── answer는 {lines:[{n,count}], rules:[{n,times}], date, human}이다. 넘길 때는 까닭(why)을 사장님이 읽을 말로 낸다 */
const day = v => (/^20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(str(v)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v ? v : '');
const at = (rows, n) => (Number.isSafeInteger(n) ? rows[n - 1] : undefined), whole = (n, max = LIMITS.count) => Number.isSafeInteger(n) && n >= 1 && n <= max, short = s => (s.length > 32 ? s.slice(0, 31) + '…' : s);
const HO = /(\d+)\s*호(?!선|기|점|수|봉)/, SIZE = /(\d+(?:\.\d+)?)(?:\s*[~-]\s*(\d+(?:\.\d+)?))?\s*(?:cm|센치|센티|인치|인|명)/gi, LOTS = new RegExp(`(\\d[\\d,]*)\\s*${LOT}(?![가-힣]*당)`, 'g');
const outside = t => bare(t).replace(RANGES, ' '), numbers = t => [...t.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map(m => number(m[0])), shape = t => outside(t).replace(/\d[\d,.]*/g, '#').replace(/\s+/g, ' ').trim();
/* 형제 줄과 이 말로만 갈리면(「거치대 단면」과 「거치대 양면」) 손님이 그것을 말했어야 한다. 뒤는 말한 것으로 볼 말이다. 「기본」은 말하지 않아도 되는 값이라 넣지 않는다 */
const CHOICES = [
  ['단면|양면', /(?:한|양|두)\s?(?:쪽|면)|앞|뒤/],
  ['평일|주말|공휴일|[월화수목금토일]요일', /휴일|[월화수목금토일](?:요일|욜)|\d\s*일|\d\s*\/\s*\d|오늘|내일|낼|모레|글피|(?:이번|다음|담)\s?주/],
  ['주간|야간|오전|오후', /아침|점심|저녁|새벽|밤|낮|\d\s*시(?!간)|[한두세네]\s?시(?!간)/],
  ['소형|중형|대형|특대형?|스몰|미디엄|라지|(?<![가-힣])[소중대](?![가-힣])|(?<![A-Za-z])[SMLX]{1,3}(?![A-Za-z])', /작은|작게|조그|쪼그|자그|큰|크게|커다|사이즈|크기|제일|가장|중간|보통|\d\s*(?:cm|mm|센치|센티|인치|미터|호|인|명|kg|키로|킬로|평|리터|[x×*])|(?<![A-Za-z])[AB]\s?\d/i],
  ['일반|고급|특수|프리미엄|스탠다드|디럭스|standard|deluxe|premium', /스탠|디럭|프리미|저렴|싼|싸게|비싼|좋은|최고|제일|가장|등급|중간|보통|기본/],
  ['컬러|칼라|흑백|유색|백색|흰색|검정색?', /색|흰|하얀|하양|검은|까만/],
  ['성인|어른|아동|어린이|유아|키즈|학생|초등', /아이|애기|아기|아가|애들|딸|아들|조카|손주|엄마|아빠|부모|친구|직원|회사|\d\s*살/],
  ['남성|여성|남자|여자', /남편|아내|와이프|딸|아들|엄마|아빠|신랑|신부|언니|누나|오빠|형|할머니|할아버지|어머니|아버지|이모|삼촌/],
  ['왕복|편도', /돌아|다시|오가|갔다/],
].map(([words, heard]) => [new RegExp(words, 'gi'), heard]);
/* 「자당」으로 받는 값은 손님이 글자 수를 말했을 때만 셈한다. 「7번, 10번, 23번」의 글자 수를 AI가 센 것은 믿지 않는다 */
const LETTER = /글자\s*(?:1개)?(?:마다|당|씩)|(?<![가-힣])자\s*(?:마다|당|씩)/, letters = (words, count, said) => !LETTER.test(words) || said.counted('(?:글자|자(?![가-힣]))').some(k => count === k || (count % k === 0 && said.has(count / k)));
/* 고른 줄을 다른 줄과 가르는 수(1호와 2호, 200장과 400장, 2구와 3구)는 손님 글에도 있어야 한다. 없으면 AI가 짐작한 것이다 */
function unsure(line, count, { table, said, picked: rules, text }) {
  if (line.won == null) return `「${short(line.text)}」은 값표에 값이 하나로 적혀 있지 않습니다.`;
  if (line.from) return `「${short(line.text)}」은 「부터」로 적힌 값이라 사장님이 정해 주셔야 합니다.`;
  const others = table.lines.filter(x => x.n !== line.n), me = flat(line.text), inner = s => [...s.matchAll(/\(([^()]*)\)/g)].map(m => flat(m[1])), ho = Number(HO.exec(bare(line.text))?.[1] || 0), small = /미니|도시락/.exec(line.text)?.[0] || '';
  if (others.some(x => Number(HO.exec(bare(x.text))?.[1] || ho) !== ho) && (ho ? !said.ho.has(ho) : small && said.sizes.length)) {
    // 「1호(7인치)」처럼 표의 어느 줄이든 그 크기를 함께 적어 두었으면 센치나 인원으로 찾아도 된다
    const same = ho ? new RegExp(`(?<!\\d)${ho}\\s*호`) : new RegExp(small), rows = [...table.lines.map(x => x.text), ...table.rules.map(x => x.words)].filter(t => same.test(t));
    if (!rows.some(t => said.sizes.some(([a, b]) => [...t.matchAll(SIZE)].some(m => Number(m[1]) <= b && Number(m[2] || m[1]) >= a)))) return '손님이 말한 크기가 값표의 어느 크기인지 적혀 있지 않습니다.';
  }
  // 「큰 방 23,000원」과 「넓은 자리(큰 방) 21,000원」처럼 같은 이름의 값이 둘이면 어느 쪽인지 정할 수 없다
  if (others.some(x => x.won !== line.won && (flat(x.text) === me || inner(x.text).includes(me) || inner(line.text).includes(flat(x.text))))) return `「${short(line.text)}」의 값이 값표에 두 가지로 적혀 있습니다.`;
  if (!letters(line.text, count, said)) return `「${short(line.text)}」은 손님이 글자 수를 말하지 않아 몇 글자인지 확인이 필요합니다.`;
  for (const [words, heard] of CHOICES) {
    const mine = line.text.match(words)?.map(flat), same = s => flat(s.replace(words, '@'));
    const theirs = mine ? others.filter(x => same(x.text) === same(line.text)).flatMap(x => x.text.match(words) || []).map(flat).filter(w => !mine.includes(w)) : [];
    if (!theirs.length) continue;
    const spoken = (str(text).match(words) || []).map(flat);
    if (spoken.length ? !spoken.some(w => mine.includes(w)) && spoken.some(w => theirs.includes(w)) : !heard.test(text)) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  }
  if (line.min || line.max) {
    const most = count > 1 ? count : said.most || count;
    if (most < (line.min || 0) || most > (line.max || Infinity)) return `「${short(line.text)}」 값은 손님이 말한 수량에 맞지 않습니다.`;
  }
  const mine = numbers(outside(line.text)), twins = others.filter(x => !x.min && !x.max && shape(x.text) === shape(line.text)).map(x => numbers(outside(x.text)));
  const apart = ho ? [] : mine.filter((n, i) => twins.some(t => t[i] !== n)), lots = [...outside(line.text).matchAll(LOTS)].map(m => number(m[1])).filter(n => n > 1);
  for (const n of new Set([...apart, ...lots])) if (!said.has(n) && !rules.some(r => said.has(n + r.times * (r.step || 1)))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「넘는 넓이 ㎡당」처럼 넘은 만큼을 세는 줄은 넘은 수를 바로 말했거나, 가로와 세로를 곱한 넓이에서 1을 뺀 만큼이어야 한다
  return (/(?:넘는|초과).{0,8}(?:당|마다)/.test(line.text) ? said.has(count) || said.area(count + 1) : count === 1 || said.made(count)) ? '' : '손님 글에서 개수를 확인하지 못했습니다.';
}
/* 「2호는 금색 리본으로」, 「한 개만 카드」, 「그 화분만」, 「카드 하나」처럼 여럿 가운데 하나를 짚어 청했는지. 그러면 한 번인지 개수마다인지 적혀 있지 않은 추가금도 값이 하나다 */
function onlyOne(rule, rows, said) {
  if (/도\s?요|똑같|마찬가지|동일/.test(said.text)) return false;
  const names = rows.filter(r => r.count === 1).flatMap(r => pieces(bare(r.text))).filter(w => w.length > 1 && rows.filter(r => r.text.includes(w)).length === 1), ends = '(?:에?만|[은는]|에는|엔)';
  const point = new RegExp([`(?<!\\d)1(?:\\s?${COUNTER})?${ends}`, '(?<![가-힣])[그이]\\s?[가-힣]{1,5}만\\s', ...names.map(w => `${esc(w)}[가-힣]{0,4}${ends}`)].join('|'));
  return gist(rule).map(w => w.replace(/(?<=..)이?면$/, '')).some(w => [...said.text.matchAll(new RegExp(esc(w), 'g'))].some(m => point.test(said.text.slice(Math.max(0, m.index - 30), m.index).split(/[\n.!?]/).at(-1)) || /^[가-힣]{0,3}\s?1(?!\d)/.test(said.text.slice(m.index + w.length))));
}
/* 물건이 아닌 것을 세는 돈. 「1회당」, 「2쪽마다」, 「1인당」 */
const NOT_PIECE = /(?:회|번|쪽|페이지|시간|분|명|인|사람|팀|평|층|키로|글자|자|색|도|면|곳|군데|m|미터|일)\s*(?:마다|당|씩)/i, TIME = /시간|\d\s*분/;
/* 고른 규칙을 그 횟수만큼 더해도 되는지. 막을 까닭이 없으면 빈 글이다 */
function unsureRule(r, { rows, counts, units, sums, said, text }) {
  const name = `「${short(r.words)}」`, step = r.step || 1, lost = `${name}을 몇 번 더하는지 손님 글에서 확인하지 못했습니다.`;
  if (!ADDS.includes(r.effect)) return r.effect === TIER && r.min && units < r.min && said.most < r.min ? `${name}에 맞지 않는 수량입니다.` : '';
  if (r.amount == null) return `${name}은 값표에 금액이 하나로 적혀 있지 않습니다.`;
  if (r.effect === PLUS || r.effect === MINUS) return '';
  if (r.effect === ONCE ? r.times !== 1 : r.loose && (r.times > 1 || (units > 1 && !onlyOne(r, rows, said)))) return `${name}을 몇 번 더하는지 값표에 적혀 있지 않습니다.`;
  // 「2번을 넘으면 1번마다」는 손님이 말한 수에서 기준을 뺀 만큼이거나, 「두 번 더」처럼 넘는 만큼을 바로 말한 것이어야 한다
  if (r.past) return said.all.some(n => n > r.past && Math.ceil((n - r.past) / step) === r.times) || (said.has(r.times * step) && /더|추가|초과/.test(text)) ? '' : lost;
  // 「카드 1개당」인데 화분 세 개에 한 번만 더했으면 하나에만 청했다는 말이 있어야 한다
  if (r.effect === EACH && r.times === 1 && Math.max(...counts) > 1 && !NOT_PIECE.test(r.words) && !onlyOne(r, rows, said)) return `${name}을 몇 개에 더하는지 손님 글에서 확인하지 못했습니다.`;
  if (!letters(r.words, r.times, said)) return lost;
  // 「2쪽마다」 4번은 손님이 8쪽을 더하거나, 24쪽짜리를 32쪽으로 말한 것이다
  const reached = said.has(r.times * step) || rows.some(x => numbers(x.text).some(b => said.has(b + r.times * step)));
  return (step > 1 ? reached : r.times === 1 || reached || sums.has(r.times) || said.made(r.times)) || (TIME.test(r.words) && TIME.test(text)) ? '' : lost;
}
/* 손님이 말했는데 셈에 들지 않은 것. 있으면 빠뜨렸거나 짐작한 것이다 */
const SAME_UNIT = [['번', '회'], ['장', '매'], ['쪽', '페이지'], ['명', '인', '분', '사람']];
function leftOut({ table, rules, rows, picked, units, sums, said }) {
  const parts = [...rows.map(r => [r.text, r.count]), ...picked.map(r => [r.words, r.times])], all = ns => ns.reduce((a, b) => a + b, 0);
  if (said.rough) return '손님이 개수를 하나로 정해 말하지 않았습니다.';
  // 세어 말한 개수. 「모두 5개」는 고른 개수의 합으로, 「2개, 3개 더」는 말한 개수의 합으로 본다
  const uses = new Set(parts.flatMap(([t, c]) => [c, ...numbers(t).flatMap(n => [n, n * c])])), left = said.wants.filter(n => !sums.has(n) && !uses.has(n));
  if (left.length && !sums.has(all(left)) && all(said.wants) !== units) return '손님이 말한 개수 가운데 셈에 넣지 못한 것이 있습니다.';
  // 표에 있는 호수를 말했는데 고른 줄에 없으면 빠뜨린 것이다
  const hos = xs => xs.flatMap(x => [...x.text.matchAll(/(\d+)\s*호(?!수)/g)].map(m => Number(m[1]))), dropped = hos(table.lines).find(n => said.ho.has(n) && !hos(rows).includes(n));
  if (dropped) return `손님이 말한 ${dropped}호가 셈에 들어 있지 않습니다.`;
  // 크기. 고른 줄에도 표에도 없으면 어느 줄인지 짐작한 것이다
  const every = [...table.lines.map(x => x.text), ...table.rules.map(x => x.words)].join('\n');
  const told = m => parts.some(([t, c]) => c === m.n || numbers(t).some(b => b === m.n || b * c === m.n || picked.some(r => b + r.times * (r.step || 1) === m.n) || (m.long && [10, 100, 1000].some(k => b === m.n * k || b * k === m.n))));
  const strange = said.marks.find(m => !told(m) && !m.near?.test(every));
  if (strange) return `손님이 말한 크기(${strange.word})가 값표에 적혀 있지 않습니다.`;
  // 넘긴 횟수. 「수정 여섯 번」인데 「2번을 넘으면 1번마다」를 고르지 않은 경우다
  const missed = table.rules.find(r => r.past && !rules.has(r.n) && said.counted(`(?:${(SAME_UNIT.find(u => u.includes(r.of)) || [r.of]).join('|')})`).some(n => n > r.past));
  return missed ? `「${short(missed.words)}」을 더하는지 확인해 주세요.` : '';
}
/* 택배로 받겠다는 말과 직접 찾아간다는 말. 주소만 적어 준 것도 보내 달라는 말로 본다 */
const SEND = /택배|배송|배달|퀵|발송|부쳐|보내\s?주/, SELF = /찾으러|가지러|찾아\s?[가갈]|픽업|방문|직접|들러|들고|수령|안\s?(?:해|하)|필요\s?없|말고|빼고|없이|착불/;
/* 다른 가게의 값을 이야기한 금액은 이 가게 값과 견주지 않는다. 그 값에 맞춰 달라는 말이면 견준다 */
const ELSEWHERE = /(?:다른|딴)\s?(?:데|곳|집|가게|업체)|옆\s?(?:집|가게)|타\s?업체|(?:맡긴|맡겼던|했던|하던|샀던)\s?(?:데|곳|집)/, HAGGLE = /맞춰|깎|할인|가능|되나|될까|되죠|비슷|그\s?(?:값|가격)/;
function total(table, answer, text) {
  const date = day(answer?.date), rows = [], pass = why => ({ human: true, why, won: null, rows, item: rows[0]?.text || '', date }), broken = 'AI의 답을 읽지 못했습니다.';
  const lines = new Map(), rules = new Map(), said = numbersIn(text);
  if (!isObj(answer)) return pass(broken);
  for (const x of list(answer.lines)) { if (!at(table.lines, x?.n) || !whole(x.count)) return pass(broken); lines.set(x.n, (lines.get(x.n) || 0) + x.count); }
  for (const x of list(answer.rules)) { if (!at(table.rules, x?.n) || !whole(x.times)) return pass(broken); rules.set(x.n, (rules.get(x.n) || 0) + x.times); }
  for (const [n, count] of lines) { const x = table.lines[n - 1]; rows.push({ text: x.text, won: x.won, count, sum: (x.won || 0) * count, fee: false }); }
  if (answer.human === true || !lines.size) return pass('적어 두신 값표만으로는 값이 하나로 정해지지 않습니다.');

  // 셈하기 전에 AI가 고른 것마다 손님 글과 값표에서 근거를 찾는다. sums는 고른 개수로 만들 수 있는 합이다
  const picked = [...rules].map(([n, times]) => ({ ...table.rules[n - 1], times })).filter(r => !r.always), counts = [...lines.values()], units = counts.reduce((a, b) => a + b, 0), sums = new Set([0]);
  for (const c of counts) for (const s of [...sums]) if (sums.size < 2000) sums.add(s + c);
  const all = { table, rules, rows, picked, counts, units, sums, said, text };
  for (const [n, count] of lines) { const why = unsure(table.lines[n - 1], count, all); if (why) return pass(why); }
  const lost = leftOut(all);
  if (lost) return pass(lost);
  const adds = [], rates = [];
  for (const r of picked) {
    const why = unsureRule(r, all) || (adds.some(x => again(x, r)) ? `「${short(r.words)}」이 값표에 두 번 적혀 있어 한 번만 더하는지 확인해 주세요.` : '');
    if (why) return pass(why);
    if (ADDS.includes(r.effect)) (r.effect === PLUS || r.effect === MINUS ? rates : adds).push(r);
  }

  // 배송비처럼 합계로 갈리는 돈은 물건값을 모두 더한 뒤에 본다
  const goods = rows.reduce((a, r) => a + r.sum, 0), sub = goods + adds.filter(r => !SHIP.test(r.words) && !('under' in r) && !('over' in r)).reduce((a, r) => a + r.amount * r.times, 0), gift = table.rules.find(r => r.free && r.over && sub >= r.over && SHIP.test(r.words));
  const fees = table.rules.filter(r => ADDS.includes(r.effect) && SHIP.test(r.words) && !/착불/.test(r.words)), sent = SEND.test(text);
  if (fees.length && !gift) {
    if (fees.some(r => rules.has(r.n)) ? !sent && !maskSaid(text).includes(HOME) : sent && !SELF.test(text)) return pass('배송비를 더하는지 확인해 주세요.');
  }
  for (const r of adds) {
    if (('under' in r && sub >= r.under) || ('over' in r && sub < r.over)) continue;
    if (gift && SHIP.test(r.words)) { if (!rules.has(gift.n)) return pass(`「${short(gift.words)}」에 드는지 확인해 주세요.`); continue; }
    rows.push({ text: r.words, won: r.amount, count: r.times, sum: r.amount * r.times, fee: true });
  }
  if (rates.length > 1 || (rates.length && rows.length > 1 && !/합계|총|전체|결제|모든/.test(rates[0].words))) return pass(`「${short(rates[0].words)}」을 어디까지 셈하는지 값표에 적혀 있지 않습니다.`);
  const taxed = [...lines.keys()].filter(n => table.lines[n - 1].taxed).length, vat = table.rules.find(r => r.always);
  if (taxed && !vat && (taxed < lines.size || rows.length > lines.size)) return pass('부가세를 어디까지 더하는지 값표에 적혀 있지 않습니다.');
  const sum = () => rows.reduce((a, r) => a + r.sum, 0), rate = (words, by) => { const won = Math.round(sum() * by / 100); rows.push({ text: words, won, count: 1, sum: won, fee: true }); };
  for (const r of rates) rate(r.words, r.effect === MINUS ? -r.amount : r.amount);
  if (vat || taxed) rate('부가세 10%', vat ? vat.amount : 10);

  // 손님이 「5만원이죠?」처럼 금액을 말했는데 고른 값에도 총액에도 없으면 서로 달리 알고 있거나 예산을 말한 것이다
  const won = sum(), known = new Set([won, goods, ...rows.flatMap(r => [Math.abs(r.won), Math.abs(r.sum)]), ...table.rules.flatMap(r => [r.under, r.over])]);
  const aside = m => ELSEWHERE.test(text.slice(Math.max(0, m.start - 30), m.start)) && !HAGGLE.test(text.slice(m.end, m.end + 40));
  if (moneys(str(text)).some(m => /[만원]/.test(text.slice(m.start, m.end)) && !known.has(m.won) && !aside(m))) return pass('손님이 말한 금액과 셈한 값이 다릅니다.');
  const even = counts.every(c => c === counts[0]) && counts[0] <= 999 && won % counts[0] === 0;
  return whole(won, LIMITS.won) ? { human: false, why: '', won, rows, item: rows[0].text, count: even ? counts[0] : 1, date } : pass('셈한 값이 맞지 않습니다.');
}

/* ── 지금 화면이 받는 꼴 ── note는 문의 읽기(solio-studio-orders의 parse)가 낸 것이다. 단가에 수량을 곱하면 늘 총액이 된다.
   날짜는 지금 규칙이 읽은 것이 먼저고 AI는 빈칸만 채운다. 시각은 규칙이 읽은 그대로 둔다. 무엇을 더했는지는 read.rows에 한 줄씩 있다 */
function noteWith(note, read) {
  const f = isObj(note.fields) ? note.fields : {}, more = read.rows.filter(r => !r.fee).length - 1, name = baseOf(read.item) || read.item, tail = more > 0 ? ` 외 ${more}가지` : '';
  const item = name ? name.slice(0, 48 - tail.length).trim() + tail : '', date = f.date || read.date;
  const fields = read.human ? { ...f, item: f.item || item, price: null, date } : { ...f, item, count: read.count, price: read.won / read.count, date };
  return { ...note, fields, unread: list(note.unread).filter(k => (k !== 'count' || read.human) && (k !== 'date' || !date)), read: { human: read.human, why: read.why, won: read.won, rows: read.rows } };
}
/* 문의 하나를 읽는다. send는 본체의 회사 서버 부르기(solio-work-server의 now)다. 꺼져 있거나 몫이 다했거나 답이 오지 않으면 받은 note를 그대로 돌려주어 지금과 똑같이 움직인다 */
async function readAsk(note, canon, { send, signal } = {}) {
  if (!isObj(note) || note.stop || note.change || !str(note.said).trim() || typeof send !== 'function') return note;
  const said = str(note.said), table = said.length > LIMITS.said ? { lines: [] } : tableOf(canon?.pricing, canon?.products);
  if (!table.lines.length || table.lines.length > LIMITS.lines || table.rules.length > LIMITS.rules) return note;
  // 글이 잘린 채 가면 빠뜨린 물건이 있어도 모른다. 가린 글이 길어졌으면 보내지 않는다
  const doc = maskSaid(said);
  if (!doc || doc.length > LIMITS.said) return note;
  let got;
  try { got = await send({ store: maskSaid(canon.oneLiner).slice(0, LIMITS.store) || '작은 가게', rows: table.lines.map(lineText), rules: table.rules.map(ruleText), doc }, { signal }); } catch { return note; }
  return got?.ok === true && isObj(got.answer) ? noteWith(note, total(table, got.answer, said)) : note;
}

module.exports = { tableOf, readLine, maskSaid, numbersIn, total, noteWith, readAsk, lineText, ruleText, EFFECTS, LIMITS };
