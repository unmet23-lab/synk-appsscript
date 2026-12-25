'use strict';
/* 손님 문의를 AI가 알아듣고 값은 가게가 적어 둔 표에서 셈하는 길(2026-12-25). 파일, 화면, 통신을 모르는 순수한 부분이다.
   AI에는 가게가 적은 차례 그대로 번호를 매긴 값표와 연락처를 가린 손님 글만 보낸다. AI는 줄 번호와 개수, 규칙 번호와 횟수, 날짜, 사장님께 넘길지만 답하고 돈은 답하지 않는다.
   총액은 언제나 여기서 셈한다. 고른 줄의 근거가 손님 글에 없거나 값의 뜻이 하나로 서지 않으면 셈하지 않고 사장님께 넘긴다.
   켜고 끄는 자리는 회사 서버의 solio-plans.mjs(SOLIO_READ) 하나다. 꺼져 있으면 readAsk는 받은 것을 그대로 돌려준다. */
const { maskSensitive } = require('./bizplan-profile-schema.cjs');

const ONCE = '한 번 더하기', EACH = '개수마다 더하기', PLUS = '비율 더하기', MINUS = '비율 깎기', TIER = '수량이나 크기 구간', NOTE = '조건만';
const EFFECTS = Object.freeze([ONCE, EACH, PLUS, MINUS, TIER, NOTE]), ADDS = [ONCE, EACH, PLUS, MINUS];
const LIMITS = Object.freeze({ rows: 150, row: 200, store: 200, said: 1500, count: 99999, won: 1e9 });
// 누리집에서 긁어 붙인 글에는 보이지 않는 글자가 섞여 있다. 그대로 두면 빈 줄이 되거나 전화번호가 갈라져 가려지지 않는다
const str = v => (typeof v === 'string' ? v.replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '') : ''), isObj = v => !!v && typeof v === 'object' && !Array.isArray(v), list = v => (Array.isArray(v) ? v : []);
const tidy = s => s.replace(/\s+/g, ' ').replace(/^[\s,./·|→>~:)=-]+|[\s,./·|→>:(=-]+$/g, '').trim(), bare = s => s.replace(/\([^()]*\)/g, ' ');
const flat = s => s.replace(/\s/g, '').toLowerCase(), esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 이름 뒤에 값이나 셈하는 법을 붙여도 한 줄의 한도(row)를 넘지 않게 30자를 남긴다
const cut = s => (s.length > LIMITS.row - 30 ? s.slice(0, LIMITS.row - 31) + '…' : s), comma = n => Math.abs(n).toLocaleString('en-US'), number = s => Number(s.replaceAll(',', ''));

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
const unmoney = s => moneys(s).reduceRight((t, m) => `${t.slice(0, m.start)} ${t.slice(m.end)}`, s);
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
    // 「1~3만원」은 앞 수에 돈을 세는 말이 없어도 폭으로 적은 돈이다
    const low = /(?<![\d.])\d[\d.]*\s*(?:만|천)?\s*~\s*$/.exec(before);
    if (low) m.start -= low[0].length;
    if (low || /(?:최저|최소|최대|약|대략|평균)\s*$/.test(before)) m.from = true;
    m.sign = /[+＋]\s*$/.test(before) ? 1 : /[△▽]\s*$|\([-−–]$/.test(before) || (/\s[-−–]$/.test(before) && OFF.test(text)) ? -1 : 0;
    out.push(m);
  }
  return out;
}

/* ── 줄의 뜻을 가르는 말 ── */
const ADD = /추가(?!\s*(?:구매|주문|구성|할인|[&/]))|더하|더함|할증|가산/, OFF = /할인(?!\s*(?:가|된|판매|행사가))|깎|빼|차감|감액|낮은\s*값/, MORE_PAY = /(?:^|\s)더(?=$|[\s(.])|더\s*(?:받|붙|내|드|들)/;
/* 값 바로 뒤에 붙은 말. 「추가」, 「씩 더함」, 「을 더 받습니다」, 「할인」 */
const ADD_AFTER = /^\s*(?:을|를|이|가|씩|까지)?\s*(?:추가(?!\s*할인)|더(?=$|[\s(.,하해함받붙내드들])|할증|가산|별도(?!\s*(?:문의|견적|상담)))/, OFF_AFTER = /^\s*(?:을|를|이|가|씩|까지)?\s*(?:추가\s*)?(?:할인|깎|빼|차감|감액|낮은)/;
const WORK = /(?:디자인|시안|도안|제판|스크린|샘플|설치|철거|포장|편집)비/, FEE = new RegExp(`배송|택배|배달|퀵|출장비|운송|운임|주차비|수수료|급행료|${WORK.source}`), SHIP = /배송|택배|배달|퀵|운송|운임/;
/* 「리본을 금색으로 바꾸면 얼마」는 더하는 돈이고, 「7장 이상이면 얼마」, 「작은 방이면 얼마」, 「둘을 구매하면 얼마」는 파는 값이다 */
const IF = /(?<!이상|이하|미만|초과|부터|(?:구매|주문|구입|결제)하)(?<=[하되드우추꾸키리기시]|[가-힣]으)면(?=[\s,(]|$)|(?<!(?:이상|이하|미만|초과|이내)[일인할]?\s?)경우(?:에는|엔|에)?\s*$|바꾸기|(?:넘으면|넘기면|초과하면|초과\s*시).*마다|늘\s*때/;
const AFTERWARD = /(?:무료|포함|까지)[^\d]{0,14}(?:이후|초과|그\s*뒤)/;
const CASH = /취소|환불|위약금|예약금|계약금|보증금|선금|착수금/, BACK = /^\s*(?:을|를|은|이|가)?\s*(?:돌려|환불|적립|환급|페이백|(?:선\s*)?입금)/;
const PER = /(?:때|개|장|매|벌|대|건|명|인|사람|곳|군데|권|판|구|쪽|평|평수|번|회|팀|자|박스|세트|상자|제품|상품|케이크|페이지|헤베|㎡|m|미터|kg|키로|킬로|시간|(?<=\d\s?)분|색|도|면|단|줄|자리|층|칸|박|송이|다발|병|팩|묶음|봉지|롤|마리)\s*(?:마다|당(?!일)|씩)|(?<!\d)1\s?(?:개|장|매|벌|대|명|인|권|구|쪽|평|번|회|박스|세트|상자|시간|마리|층)\s*(?:더\s*)?(?:추가|늘)(?:\s*시(?![가-힣])|하면|하실|할\s*(?:때|경우)|될\s*(?:때|경우)|되면|날\s*때|어날\s*때|마다)/;
const ONE = /한\s*번|1회만|주문당|건당|배송|택배|배달|퀵|출장|운송|운임|급행료|(?:디자인|시안|도안|제판|샘플|편집)(?:비|[을를]?\s*(?:맡기|의뢰|부탁))|찾아가|픽업|방문|수령/;
/* 값을 물어봐야 아는 줄. 수량이나 크기마다 값이 다르다는 말은 표에 이미 줄로 있으니 조건으로만 본다 */
const APART = /별도|따로|시가|견적/, UNKNOWN = /별도|따로|시가|견적|(?:상담|문의|협의)\s*(?:후|뒤에?|로|시)?\s*(?:결정|정함|정한다|정합니다|조율)?\s*$|달라|다름|차이|변동/;
/* 「답례품은 7일 전에 일정 문의」는 날짜를 맞추자는 말이지 값을 모른다는 말이 아니다 */
const ASK_DAY = /(?:일정|날짜|예약|재고|시간)[은는을를이가]?\s*(?:[가-힣]+으?로\s*)?(?:상담|문의|협의|조율)/;
const SURE = /정확한|최종|확정|실제\s*(?:값|금액|가격)/, BY_SIZE = /(?:수량|장수|매수|크기|사이즈|호수|평수|종이|재질|면)[^.]*(?:마다|따라|별로)/;
const VAT = /(?:부가세|부가가치세|vat)(?:\s*\((?:부가세|부가가치세|vat)\))?\s*(?:(?:는|가|은|이)\s*)?(?:10\s*(?:%|퍼센트|프로)\s*)?(?:(?:는|가|은|이)\s*)?(별도|따로|미포함|불포함|제외|추가|더|포함)/i;
/* 「가까운 곳은 추가비 없음」은 더할 돈이 없다는 말이다. 「배송 기간 3일」은 돈 이야기가 아니다 */
const NONE = /(?:추가|비용|요금|할증)(?:비|금|료)?[이은는가도]?\s*(?:없|안\s*받|무료)/, NOT_FEE = /(?:배송|택배|배달|발송)\s*(?:기간|소요|일정|일자|시간|방법|업체|조회)/g;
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
const kind = w => (/^(?:미니|도시락)$/.test(w) ? '호' : /^\(?\s*(?:[A-Za-z](?=\s*[가-힣])|\d[\d,.]*(?:\s*[~-]\s*\d[\d,.]*)?)\s*([가-힣㎡]+?|[a-z]+)(?=$|[\s()\d]|이상|이하|이내|미만|초과|까지|부터|이나|[은는을를시]|짜리)/i.exec(w)?.[1] || '').toLowerCase();
const PICK = /^(?:단면|양면|[소중대]|특대|[특소중대]형|소량|대량|[SMLX]{1,3}|[AB]\d(?:\s*이[하상내])?|유색|백색|흰색|검정|미니|도시락|기본|고급|일반|특수|프리미엄|성인|아동|학생|남[성자]?|여[성자]?|평일|주말|오전|오후|가정용|업소용|실내용?|실외용?)[은는이만]?(?:\([^()]*\))?$/;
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
  // 「작은 꾸러미 4알」 다음의 「큰 꾸러미 12알 이상」은 제 이름과 수를 다 갖춘 온전한 이름이다
  if (mine.length > 1 && mine.some(w => kind(w) && base.some(b => kind(b) === kind(w)))) return tidy(own);
  if (mine.length === 1 && base.length > 1 && (k || PICK.test(own))) return tidy([...base.slice(0, base.at(-1).startsWith('(') ? undefined : -1), own].join(' '));
  return tidy(MORE.test(own + ' ') && !(mine.length > 1 && mine.at(-1) === base.at(-1)) ? first + ' ' + own : own);
}

/* ── 줄 하나 ── 값마다 이름과 뒤에 붙은 말을 떼어 값 줄과 규칙 줄로 나눈다. under는 위의 제목이 「출장비」처럼 붙는 돈일 때의 그 제목이다.
   더하는 돈인지 뚜렷하지 않으면 값 줄로 둔다. 어느 쪽으로 읽어도 더한 총액은 같다 */
const TAIL = /^\s*(?:(?:을|를|이|가|씩|까지)?\s*(?:추가\s*할인|추가|더함|더하기|더|할인|할증|차감|별도|낮은 값)(?:\s*(?:됩니다|돼요|입니다|이에요|예요|받습니다|받아요|붙습니다|붙어요|붙는다|드립니다))?)?\s*(?:\([^()]*\))?/;
/* 날과 때에 붙는 돈. 주문에 한 번인지 물건마다인지 적지 않는 가게가 많다 */
const BY_DAY = /공휴일|휴일|주말|명절|연휴|성수기|야간|심야|새벽|이른\s*아침|당일|급행|긴급|급하/;
/* 「수정 2번을 넘으면 1번마다」, 「10명 초과 시 1인당」, 「3회까지 무료, 이후 회당」의 2, 10, 3. 넘은 만큼만 센다 */
const PAST = /(\d+)\s*(번|회|장|매|개|벌|명|인|쪽|페이지|시간|평|글자|자|곳|컷|km|키로|킬로)\s*(?:(?:을|를|이|가)?\s*(?:넘|초과)|(?:까지|무료|포함|기준)[^\d]{0,14}(?:1\s*[가-힣]{1,2}\s*)?(?:이후|초과|추가|넘|그\s*뒤))/;
const stepOf = (near, each) => Number(new RegExp(`(\\d+)\\s*(?:\\S{1,3}\\s*(?:늘(?:어날|릴)?|넘을)\\s*)?${esc(each)}`).exec(near)?.[1] || 1);
/* 「45,000원 → 32,000원」은 예전 값과 지금 값이다. 뒤가 더 낮으면 앞 값을 지우고 지금 값으로 읽는다. 뒤가 더 높으면 언제부터인지 알 수 없어 그대로 두고 셈하지 않는다 */
function nowOnly(text) {
  const all = moneys(text), cuts = all.filter((m, i) => all[i + 1] && all[i + 1].won < m.won && /^\s*(?:→|⇒|➜|➡|->|=>)\s*$/.test(text.slice(m.end, all[i + 1].start)));
  return cuts.reduceRight((t, m) => t.slice(0, m.start) + t.slice(all[all.indexOf(m) + 1].start), text);
}
function readLine(source, under = '') {
  const lines = [], rules = [], typed = source.replaceAll('￦', '₩'), now = nowOnly(typed), settled = now !== typed, paid = FEE.test(under);
  const raw = now.replace(/(?<=원|\d)\s*\/\s*(?:1\s*)?(인|명|개|장|매|벌|시간|회|건|평|일|박)(?=$|[\s,/.)])/g, ' (1$1당)').replace(/(?<=^|[\s:(])만(?=\s*(?:\d\s*천\s*)?원)/g, '1만'), say = tidy(raw);
  const rule = (words, effect, won, more = {}) => rules.push({ words: cut(tidy(words)), effect, amount: won, ...more }), vat = VAT.exec(raw), apart = !!vat && vat[1] !== '포함';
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
    const sized = [...text.matchAll(RANGES)].length > 0, fee = FEE.test(text.replace(NOT_FEE, ' ')) && !/포함|착불/.test(text) && !FREE.test(text);
    if (CASH.test(text) || NONE.test(text)) rule(say, NOTE, null);
    else if (rates.length && (OFF.test(text) || more || FEE.test(text) || /더해/.test(text))) rule(say, OFF.test(text) ? MINUS : PLUS, rates.length === 1 && !/%\s*(?:~|부터)|~\s*\d+\s*%/.test(text) ? Number(rates[0][1]) : null, { ...gates, ...range(text) });
    else if (times > 1) rule(say, PLUS, Math.round((times - 1) * 1000) / 10);
    else if (FREE.test(text) && (gated || SHIP.test(text))) rule(say, NOTE, null, { free: true, ...gates });
    else if ((more || fee || OFF.test(text) || (UNKNOWN.test(text) && (APART.test(text) || !(sized || BY_SIZE.test(text) || ASK_DAY.test(text))))) && !SURE.test(text)) rule(say, EACH, null);
    else rule(say, sized ? TIER : NOTE, null, range(text));
    return { lines, rules };
  }
  // 값과 값 사이의 글을 앞 값의 꼬리와 다음 값의 이름으로 나눈다. 「향 추가: 장미 700원, 백합 900원」의 향 추가는 모든 값의 이름이다
  const lead = text.slice(0, won[0].start), open = won.length > 1 && /^([^()]*[^()\s])\s*\((?=[^()]*$)/.exec(lead), shared = open && !text.slice(won[0].end, won[1].start).includes(')');
  const parts = [], headed = shared ? open : /^\s*([^:：\d]{1,24}?)\s*[:：]\s*(?=\S)/.exec(lead);
  let at = headed ? headed[0].length : 0, rest0 = '';
  for (const [i, v] of won.entries()) {
    const name = text.slice(at, v.start).replace(/[+＋−△▽₩–-]\s*$/, ''), end = won[i + 1]?.start ?? text.length, rest = text.slice(v.end, end), ask = i === won.length - 1 && /^(.*?)\s*[/,|]\s*([^/,|()]*(?:상담|문의|견적|협의|시가)[^/,|()]*)$/.exec(rest), nested = /^\s*\(/.test(name) && i > 0;
    const tail = i < won.length - 1 ? TAIL.exec(rest)[0] : (ask ? ask[1] : rest).replace(/^([^(]*)\)/, '$1');
    if (ask) rest0 = tidy(ask[2]);
    at = v.end + (i === won.length - 1 ? rest.length : tail.length);
    parts.push({ ...v, nested, from: !!v.from || (nested && parts[i - 1].from), sign: v.sign || (/^[\s,/·|]*[+＋]/.test(name) ? 1 : 0), own: tidy(name.replace(/^\s*[()]/, m => (i || m.includes(')') ? ' ' : '('))), after: tail, tail: tidy(tail) });
  }
  // 「기본 가격 : 13,000원」의 앞말은 값의 딱지라 이름으로 물려주지 않는다
  const title = headed && !nameless(headed[1]) ? tidy(headed[1]) : '', first = parts[0].own, last = parts.at(-1), adding = s => ADD.test(bare(s)) || IF.test(bare(s)) || AFTERWARD.test(bare(s)) || (FEE.test(bare(s)) && !/포함/.test(s));
  // 끝의 「추가」가 앞의 값에도 걸리는지. 「소형 700원, 대형 900원 더」는 모두 더하는 돈이고 「화분 12,300원, 받침 700원 추가」는 받침만이다
  const alike = parts.every(p => kind(pieces(p.own).at(-1) || '') === kind(pieces(last.own).at(-1) || '')) && (!!kind(pieces(last.own).at(-1) || '') || (parts.every(p => !/\s/.test(p.own)) && Math.max(...parts.map(p => p.won)) < 3 * Math.min(...parts.map(p => p.won))));
  const every = (ADD_AFTER.test(last.after) || OFF_AFTER.test(last.after)) && !ADD.test(last.own) && (!!title || alike || /[은는]\s/.test(first));
  // 이름 없이 값만 잇따르면(「1,230원 / 4,560원」, 「6만원 → 7만원」) 어느 값인지 갈린다. 줄을 통째로 두고 셈하지 않는다
  if (stray || parts.slice(1).some(p => !p.own)) {
    if (paid || parts.some(p => p.sign) || ADD_AFTER.test(last.after) || adding(first) || adding(title)) rule(say, EACH, null);
    else lines.push({ text: cut(say), won: null, from: false });
    return { lines, rules };
  }
  if (parts.length === 1 && !first && !paid && (ADD.test(last.after) || FEE.test(last.after)) && SPOKEN.test(last.after)) { rule(say, FEE.test(last.after) ? ONCE : EACH, null); return { lines, rules }; }
  // 「배송비 3,400원, 제주 6,700원」의 제주는 파는 물건이 아니라 배송비가 갈리는 곳이다
  const names = [first], fare = parts.length > 1 && !title && /\S*(?:배송|택배|배달|퀵|출장|운송|운임)\S*/.exec(first)?.[0];
  if (rest0) rule(named([named([first], last.own)], rest0), EACH, null);
  let ruled = false;
  for (const [i, p] of parts.entries()) {
    const outer = i && p.nested ? names.at(-1) : '', name = outer ? tidy(`${outer} ${p.own}`) : i && !title ? (fare && !FEE.test(p.own) && !kind(p.own) ? tidy(`${fare} ${p.own}`) : named(names, p.own)) : p.own, near = ` ${p.own} ${p.won}원${p.after}`, off = p.sign < 0 || (!p.sign && !ADD_AFTER.test(p.after) && (OFF_AFTER.test(p.after) || (every && OFF_AFTER.test(last.after))));
    if (i && !p.nested) names.push(name);
    // 돌려주거나 미리 받는 돈은 값이 아니다. 「할인」이 이름에만 있으면 깎는 돈인지 깎은 값인지 갈려 셈하지 않는다
    if (CASH.test(bare(p.own)) || CASH.test(title) || BACK.test(p.after)) { rule(parts.length === 1 ? say : `${name} ${comma(p.won)}원 ${p.tail}`, NOTE, null); continue; }
    const doubt = !settled && !off && !p.sign && !ADD_AFTER.test(p.after) && (OFF.test(bare(p.own)) || OFF.test(title)) && !/%/.test(p.own), price = p.won > LIMITS.won ? null : p.won;
    ruled = !!(paid || p.sign || off || doubt || every || ((p.nested || shared) && ruled) || ADD_AFTER.test(p.after) || adding(p.nested ? p.own : name) || adding(title) || all.length > won.length);
    if (!ruled) {
      const words = [title && !name.includes(title) ? title : '', name, p.tail].filter(Boolean).join(' ');
      lines.push({ text: cut(tidy(words)), won: price, from: p.from, ...(apart ? { taxed: true } : {}), ...range(words) });
      continue;
    }
    const words = parts.length === 1 ? say : [title && `${title}:`, name, `${off ? '-' : ''}${comma(p.won)}원${p.from ? '부터' : ''}`, p.tail || (off ? '할인' : '더함')].filter(Boolean).join(' ');
    const where = parts.length === 1 ? text : `${title} ${name} ${near}`, each = PER.exec(where)?.[0] || (/^\s*씩/.test(p.after) ? '씩' : ''), once = !each && (paid || ONE.test(where) || all.length > won.length), step = each && each !== '씩' ? stepOf(where, each) : 1, past = each && PAST.exec(where);
    // 「배송비 3,400원」과 「제주 6,700원」은 둘 가운데 하나만 받는 돈이다. 「제주 2,900원 추가」는 앞 돈에 더한다
    const fee = off || p.sign || ADD_AFTER.test(p.after) || ADD.test(p.own) ? '' : SHIP.test(`${title} ${name} ${under}`) ? 'ship' : /출장/.test(`${title} ${name} ${under}`) ? 'trip' : '';
    rule(words, once ? ONCE : EACH, p.from || doubt || price == null ? null : off ? -price : price, { ...(each || once || (p.sign && !BY_DAY.test(where)) ? {} : { loose: true }), ...(once && fee ? { fee } : {}), ...(step > 1 ? { step } : {}), ...(past ? { past: Number(past[1]), of: past[2] } : {}), ...gates, ...(off && !past ? range(name) : {}) });
  }
  return { lines, rules };
}

/* ── 이름이 떨어진 값 ── 값의 딱지(판매가, 수강료), 크기와 수량(2호, 60분), 등급(S, 프리미엄), 세는 법(1인당)만 적힌 값은 제 이름이 없다. 위의 제목이나 앞 상품에 이어 읽는다 */
const UNITS = '(?:호|장|매|구|명|인|분|평|시간|회|단|개|종|p|도|way|폭|m|cm|mm|kg|g|ml|l|㎡|송이|박스|상자|세트|부|권|쪽|페이지|팩|묶음|병|잔|층|일|박|개월|달|년|월|주|곡|컷|번|벌|대|켤레|자|글자|줄|롤|타입|코스|마리|미터|센치|센티|키로|킬로|리터)';
const PRICES = '(?:(?:기본|정상|일반|할인|행사|이벤트|회원|비회원|판매|소비자|시중|특별|최종|오픈|공시|시술|제작|서비스|이용|대여|렌탈|수업|수강|교육|레슨|참가|체험|작업|시공|현금|카드|세일)\\s?(?:가격|요금|금액|비용|단가|값|[가료비])|정상?가|원가|특가|가격|요금|금액|비용|단가|값)';
const LABEL = new RegExp(`(?<![가-힣A-Za-z\\d])${PRICES}(?:표)?(?![가-힣])`, 'g'), LISTED = /(?:소비자|시중|정상?|원)\s?가(?:격)?$/, SOLD = /(?:판매|할인|행사|이벤트|특|세일)\s?가(?:격)?$/;
const LOOSE = /^(?:[월주연]|하루|매[월주]|정기|기준|이상|이하|미만|이내|초과|까지|부터|(?:추가|제거|교체|탈착|철거|변경)(?:[&/·](?:추가|제거|교체|탈착|철거|변경))*|[+&~/,·→×xX-]+)$/;
const COLUMN = /^(?:구분|품목|품명|상품명?|제품명?|메뉴|종류|항목|내용|이름|규격|사이즈|크기|용량|수량|단위|소요시간|시간|기간|비고|옵션|설명|차종|시술명?|코스명?|서비스명?)$/;
const GRADE = /^(?:basic|standard|semi|deluxe|premium|mini|big|vip|vvip|special|regular|lite|light|gold|silver|bronze|platinum|베이직|스탠[다더]드|세미|디럭스|스페셜|레귤러|라이트|골드|실버|브론즈|플래티넘|빅|작은|중간|넓은|좁은|긴|짧은|것|거|[A-Z가-하]|\d+|[A-Z가-하\d]\s?(?:세트|코스|타입|패키지|플랜|반|급))$/i;
const SIZED = new RegExp(`^(?:약\\s*)?[×xX*]?\\d[\\d,.]*(?:\\s*[~–x×*-]\\s*\\d[\\d,.]*)*\\s*${UNITS}?(?:권|용|짜리|입|이상|이하|미만|이내|초과|까지|부터|기준|정도|씩|당|마다)*$`, 'i'), EVERY = new RegExp(`^${UNITS}(?:당|마다|씩)$`);
const unlabel = s => tidy(s.replace(LABEL, ' ')), wordsOf = s => pieces(unlabel(s).replace(new RegExp(`(\\d)\\s+(?=${UNITS}(?![가-힣A-Za-z]))`, 'gi'), '$1')).map(w => (w.startsWith('(') ? '' : tidy(bare(w)))).filter(Boolean);
const nameless = s => wordsOf(s).every(w => LOOSE.test(w) || COLUMN.test(w) || GRADE.test(w) || PICK.test(w) || SIZED.test(w) || EVERY.test(w));

/* ── 붙여 넣은 표 풀기 ── 누리집이나 엑셀의 표를 긁으면 칸이 탭이나 세로줄로 이어지거나 한 칸이 한 줄씩 떨어진다.
   「화분 | 한 달 | 두 달」 아래의 「난초 | 12,300원 | 21,500원」은 「난초 한 달 12,300원」과 「난초 두 달 21,500원」으로 푼다 */
const lone = row => { const [m, ...more] = moneys(row); return !!m && !more.length && !tidy(row.slice(0, m.start) + row.slice(m.end)); };
const cells = row => (row.includes('\t') ? row.split('\t') : row.includes('|') ? row.replace(/^\s*\||\|\s*$/g, '').split('|') : row.split(/\s{2,}/)).map(c => c.trim());
function unfold(rows) {
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    let k = 0;
    while (lone(rows[i + 1 + k] || '')) k++;
    const full = j => !!rows[j] && !moneys(rows[j]).length && rows.slice(j + 1, j + 1 + k).filter(lone).length === k && !lone(rows[j + 1 + k] || '');
    // 값만 적힌 줄이 이름 한 줄마다 똑같이 둘 넘게 되풀이되면 표다. 그 바로 위의 줄들이 칸 이름이다
    if (k < 2 || !full(i) || !full(i + k + 1) || out.slice(-k).filter(r => r && !moneys(r).length).length < k) { out.push(rows[i]); continue; }
    out.push(['', ...out.splice(-k)].join('\t'));
    for (; full(i); i += k + 1) out.push(rows.slice(i, i + k + 1).join('\t'));
    i--;
  }
  return out;
}
function ungrid(rows) {
  const out = [], priced = c => moneys(c).length === 1, ask = c => /^(?:별도\s*)?(?:문의|상담|협의|시가|별도)$/.test(c);
  for (let i = 0; i < rows.length; i++) {
    const top = cells(rows[i]), width = cells(rows[i + 1] || '').length, off = width - top.length, from = i;
    if (top.length > 1 && (off === 0 || off === 1) && !top.some(c => moneys(c).length)) for (; ; i++) {
      const row = cells(rows[i + 1] || '');
      if (row.length !== width || moneys(row[0]).length || row.filter(priced).length < (i === from ? 2 : 1)) break;
      const name = row.filter(c => c && !moneys(c).length && !ask(c) && !/^[-–xX]$/.test(c)).join(' ');
      row.forEach((c, k) => { if (k && (priced(c) || ask(c))) out.push(`${name} ${top[k - off] || ''} ${c}`.replace(/\s+/g, ' ')); });
    }
    if (i === from) out.push(moneys(rows[i]).length > 1 ? rows[i] : rows[i].replace(/\s*[|\t]\s*/g, ' ').trim());
  }
  return out;
}
function page(source) {
  const rows = source.replace(/[∼〜～]/g, '~').split(/[\n;]/).map(s => s.replace(/\*\*/g, '').replace(/^[ \u00a0■□●○▶▷▸►◆◇★☆※▪•·*#✔✅☑]+/, '').trimEnd()).filter(s => !/^[\s|:=_-]+$/.test(s) || !s);
  // 거의 한 줄마다 빈 줄이 끼어 있으면 빈 줄은 묶음을 가르는 표시가 아니다
  return ungrid(unfold(rows.filter(r => !r).length * 3 > rows.length ? rows.filter(Boolean) : rows)).map(s => s.trim());
}

/* ── 값표 ── 가게 정보의 상품 칸과 가격 칸을 가게가 적은 차례대로 번호 붙은 줄로 만든다. rows가 AI에 보내는 글이고, lines(값 줄)와 rules(규칙 줄)의 n은 rows의 몇 번째 줄인지다. 번호는 서버가 같은 차례로 매긴다.
   loose는 한 번인지 개수마다인지 적히지 않은 돈, step은 「2쪽마다」의 2, past와 of는 「2번을 넘으면」의 2와 번, under와 over는 합계 문턱, min과 max는 수량 문턱, fee는 둘 가운데 하나만 받는 배송비나 출장비, always는 모든 값에 붙는 부가세다 */
const SETTING = /^(?:영업\s*시간|운영\s*시간|휴무일?|최소 준비시간|시간당 제작 한도|하루 제작 한도|시간대|정기|계좌|입금처|주소|위치|전화|연락처|문의처|홈페이지|인스타그램)\s*[:：]/;
const EXAMPLE = /^(?:ex|예시?)\s*[).:]\s*/i, ASIDE = /^[(※]|^[^:：]{1,14}[:：]\s*\S/, SPOKEN = /(?:니다|세요|[어아해예]요|까요|나요|네요)[\s.!?~)]*$/;
const baseOf = text => tidy(text.replace(RANGES, ' ').replace(/(?:^|\s)[장매개벌]당(?=\s|$)/g, ' ').replace(/\(\s*\)/g, ' ')), rootOf = text => flat(baseOf(text).replace(new RegExp(`(?:^|\\s)1\\s*${LOT}당?(?=\\s|$)`, 'g'), ' '));
/* 「화분 가격은 어떻게 되나요?」, 「[화분 가격표]」의 화분 */
const titleOf = s => tidy(s.replace(/[[\]<>「」【】]/g, ' ').replace(/(?:기본\s*)?(?:가격|요금|비용|금액|할인가|단가)(?:표|\s*안내)?(?:[은이]?요?\s*[가-힣\s]*\?)?(?=\s*(?:\(|$))/, ' '));
/* 이름 없는 값 바로 위에 모인 줄에서 이름을 고른다. 제목은 모두 쓰고, 마지막 줄은 말하듯 적은 것(「1. 기장을 줄이고 싶어요!」)이어도 쓴다. 괄호 속 설명과 「모임 시간 : 3시간」 같은 줄은 뺀다 */
function above(block) {
  const plain = block.filter(t => !ASIDE.test(t) && !moneys(t).length && !wordsOf(t).every(w => COLUMN.test(w) || LOOSE.test(w))), last = plain.at(-1);
  return plain.filter(t => (t === last ? plain.length === 1 || !/니다[\s.!)]*$/.test(t) : !SPOKEN.test(t))).map(t => cut60(titleOf(t) || tidy(t)));
}
const cut60 = s => (s.length > 60 ? s.slice(0, 59) + '…' : s), joined = (names, own) => tidy([...names.filter((w, i) => names.indexOf(w) === i && !own.includes(w)), own].join(' '));
/* 같은 돈을 두 칸에 다르게 적은 줄(「금색 리본 700원 추가」와 「금색 리본은 700원 추가」)은 하나로 본다 */
const sameRule = x => unmoney(x.words).replace(/추가(?:금|비용)?|더함|더하기|더|[+\s,.:()]/g, '').replace(/[은는을를]$/, '') + x.amount;
/* 한 칸의 글을 차례대로 읽는다. 한 줄은 {line}(값), {rule}(규칙), {note}(제목과 설명) 가운데 하나고 say는 AI에 보이는 글이다 */
function readPage(source) {
  const rows = page(source), out = [], reads = rows.map(row => readLine(row.replace(EXAMPLE, ''))), adds = r => r.rules.filter(x => ADDS.includes(x.effect) || x.free);
  const after = i => { do i++; while (i < rows.length && !rows[i]); return i; }, money = i => moneys(rows[i] || '').length > 0;
  const kinds = rows.map((row, i) => (!row || SETTING.test(row) ? '' : reads[i].lines.length ? 'P' : adds(reads[i]).length ? 'R' : 'T'));
  const titles = new Set();
  for (let i = rows.length - 1; i >= 0; i--) {
    const k = kinds[i], below = after(i);
    // 「리본 추가」처럼 돈 없이 적은 말 바로 아래에 값이나 다른 제목이 이어지면 값을 모르는 돈이 아니라 제목이다
    if (k === 'R' && !money(i) && (money(below) || titles.has(below)) && adds(reads[i]).every(x => x.amount == null && !x.free) && rows[i].length <= 40 && !/[은는]\s|추가금|비용|금액|안\s*적|없|문의|상담|협의|별도|따로|견적|시가|달라|다름|변동|발생/.test(rows[i])) { kinds[i] = 'T'; titles.add(i); }
    // 「1~3개마다 1,300원 추가」 다음의 「예) 1~3개 1,300원, 4~6개 2,600원」은 그 셈의 보기다
    const rule = EXAMPLE.test(rows[i]) && kinds[i - 1] === 'R' && adds(reads[i - 1])[0]?.amount;
    if (rule > 0 && moneys(rows[i]).every(m => m.won % rule === 0)) kinds[i] = 'T';
  }
  const priced = kinds.map((k, i) => (k === 'P' ? i : -1)).filter(i => i >= 0), notes = (from, to) => rows.slice(from, to).filter((r, i) => r && kinds[from + i] === 'T');
  // 첫 줄부터 이름 없는 값이면 이름이 값 아래에 적히는 글이다. 값 뒤에 설명이 붙는 글이면 둘째 값부터는 첫 값과 같은 수의 줄만 이름으로 본다
  const start = priced[0] ?? 0, below = priced.length > 0 && !above(notes(0, start)).length && reads[start].lines.every(x => nameless(x.text)) && priced.every(p => kinds[after(p)] === 'T'), ahead = above(notes(0, start)).length, trail = above(notes((priced.at(-1) ?? 0) + 1)).length > 0;
  let block = [], used = true, head = [], parent = null;
  const inherit = own => { const mine = wordsOf(own).map(kind).filter(Boolean), base = parent.words.filter(w => !w.startsWith('(') && !SIZED.test(tidy(bare(w))) && !mine.includes(kind(tidy(bare(w))))).join(' '); return base ? [base] : []; };
  rows.forEach((row, i) => {
    if (!row) { head = []; parent = null; return; }
    if (!kinds[i]) return;
    if (kinds[i] === 'T') { if (used) { block = []; used = false; } block.push(row); out.push({ note: { words: cut(tidy(row)), effect: NOTE, amount: null, ...reads[i].rules.find(x => x.effect === TIER) }, say: row }); return; }
    const over = used || below ? [] : above(block), near = over.at(-1) || head.at(-1) || '', read = FEE.test(near) && !FEE.test(row) && kinds[i] === 'P' ? readLine(row, near) : reads[i];
    const take = names => { used = true; head = names.filter(w => !nameless(w)); return names; };
    for (const x of read.lines) {
      const own = nameless(x.text) ? unlabel(x.text) : x.text, say = lineText(x);
      let names = [];
      if (nameless(x.text)) {
        const beside = parent && (read.lines[0].won === parent.won || wordsOf(x.text).some(w => parent.units.has(kind(w))) || (parent.at === i - 1 && PICK.test(wordsOf(x.text)[0] || '') && !/^(?:기본|고급|일반|특수|프리미엄)/.test(wordsOf(x.text)[0])));
        names = below ? above(notes(i + 1, priced.find(p => p > i) ?? rows.length)).slice(0, 1) : over.length ? take(over.length > ahead && ahead && trail ? over.slice(-ahead) : over.every(nameless) ? [...head, ...over] : over) : beside ? inherit(x.text) : head;
      } else {
        if (over.length) take(over.slice(-1));
        parent = { words: pieces(own), units: new Set(wordsOf(x.text).map(kind).filter(Boolean)), won: read.lines[0].won, at: i };
      }
      out.push({ line: { ...x, text: cut(joined(names, own)) || say }, tag: tidy((x.text.match(LABEL) || []).join(' ')), say });
    }
    for (const x of read.rules) {
      const own = unmoney(x.words).replace(/추가(?:금|비용|요금)?|더(?:함|하기|받습니다)?|할인|할증|부터|원|[+()]/g, ' '), lost = read !== reads[i] || nameless(own);
      if (!ADDS.includes(x.effect) && !x.free) { out.push({ note: x, say: x.words }); continue; }
      const names = !lost || x.always ? [] : over.length ? take(over.filter(w => !nameless(w)).slice(-1)) : parent && parent.at === i - 1 ? inherit(own) : head.slice(-1);
      out.push({ rule: { ...x, words: cut(joined(names, x.words)) }, say: ruleText(x) });
    }
  });
  // 「정가 19,000원, 판매가 17,000원」은 뒤의 값만 판다. 다른 딱지면 이름에 남겨 가른다
  for (const e of out) if (e.line && e.tag) {
    const twins = out.filter(o => o !== e && o.line && o.tag && o.line.text === e.line.text && o.line.won !== e.line.won);
    if (LISTED.test(e.tag) && twins.some(o => SOLD.test(o.tag))) { e.note = { words: e.say, effect: NOTE, amount: null }; e.sale = true; }
    else if (twins.some(o => o.tag !== e.tag && !o.sale && !(SOLD.test(e.tag) && LISTED.test(o.tag)))) e.name = tidy(`${e.line.text} ${e.tag}`);
  }
  return out.map(({ line, rule, note, name, say }) => (note ? { note, say } : line ? { line: { ...line, text: name || line.text }, say } : { rule, say }));
}
function tableOf(...sources) {
  const seen = new Set(), all = [];
  sources.map(str).forEach((source, s) => {
    const read = readPage(source), priced = read.some(e => e.line);
    let here = new Set();
    for (const e of read) {
      const key = e.line ? flat(e.line.text) + e.line.won : e.rule ? (e.rule.amount == null ? e.rule.words : sameRule(e.rule)) : e.note.words;
      // 같은 추가금이라도 다른 상품 아래에 다시 적혀 있으면 그 자리의 줄로 둔다
      if (e.line) here = new Set();
      if (e.note ? !(s && !priced && seen.has(key)) : !seen.has(key) && !here.has(key)) all.push(s && !priced ? { ...e, extra: true } : e);
      if (e.rule) here.add(key); else if (e.line) seen.add(key);
      e.key = key;
    }
    read.forEach(e => seen.add(e.key));
  });
  // 「액자 설치비 17,000원」처럼 붙는 돈만 적어 둔 값표는 그 일이 곧 파는 것이다. 값 줄이 하나도 없으면 금액이 선 줄을 값 줄로 옮긴다
  if (!all.some(e => e.line)) for (const e of all) {
    const x = e.rule;
    if (x?.amount > 0 && WORK.test(x.words) && !ADD.test(x.words) && !IF.test(x.words) && !('under' in x || 'over' in x)) { e.line = { text: tidy(unmoney(x.words)), won: x.amount, from: false }; e.say = lineText(e.line); delete e.rule; }
  }
  const lines = all.flatMap(e => e.line || []), tiers = [...lines, ...all.flatMap(e => e.rule || [])], nameOf = x => baseOf(x.text ?? unmoney(x.words).replace(/\d+(?:\.\d+)?\s*%/g, '%'));
  // 「설치비는 벽마다 따로 붙음」은 값 줄에 이미 있는 돈을 세는 법이다. 값을 모르는 돈으로 보지 않는다
  for (const e of all) { const x = e.rule, fee = x && x.amount == null && ADDS.includes(x.effect) && /(?:마다|당|별로)\s*(?:따로|별도|각각)/.test(x.words) && FEE.exec(x.words)?.[0]; if (fee && lines.some(l => l.won != null && l.text.includes(fee))) { e.note = { ...x, effect: NOTE }; e.say = x.words; delete e.rule; } }
  // 「7장 이상」 다음에 「24장 이상」이 있으면 앞 값은 23장까지다
  for (const x of tiers) if (x.min && !x.max) { const next = tiers.filter(y => y.min > x.min && 'text' in y === 'text' in x && nameOf(y) === nameOf(x)).map(y => y.min); if (next.length) x.max = Math.min(...next) - 1; }
  // 「티셔츠 한 장 15,300원 (10장 이상 13,200원)」의 앞 값은 9장까지다
  for (const x of lines) if (!x.min && !x.max) { const next = lines.filter(y => y.min > 1 && rootOf(y.text) === rootOf(x.text)).map(y => y.min); if (next.length) x.max = Math.min(...next) - 1; }
  // 상품 칸에 이름만 적은 줄(「화분, 꽃바구니」)은 값 줄에 이미 있는 이름이면 보내지 않는다
  const known = x => x.words.split(/[,/·]/).every(w => lines.some(l => flat(l.text).includes(flat(w)))), rows = all.filter(e => !e.note || !e.extra || !known(e.note));
  rows.forEach((e, i) => { (e.line || e.rule || e.note).n = i + 1; });
  return { lines, rules: rows.flatMap(e => e.rule || (e.note && !known(e.note) ? e.note : [])), rows: rows.map(e => (e.note ? maskSaid(e.say).slice(0, LIMITS.row) : e.say)) };
}
/* 같은 추가금을 두 칸에 말을 바꿔 적은 줄(「금색 리본 추가」와 「금색이나 은색 리본으로 바꾸면」). 돈이 같고 한쪽의 낱말이 모두 다른 쪽에 들어 있다. 둘 다 고르면 두 번 더해진다 */
const gist = x => unmoney(x.words).split(/[\s,.:;/()+]+/).map(w => w.replace(/(?:은|는|을|를|이|가|으로|로|의|에|도|나|이나|하면|시)$/, '')).filter(w => w.length > 1 && !/^(?:추가|더함|더하|금액|비용|가격|마다|경우|바꾸|기본)|당$/.test(w));
const within = (few, many) => few.some(w => many.join('').includes(w)) && few.every(w => many.join('').includes(w) || many.some(m => w.includes(m)));
const again = (a, b) => a.amount === b.amount && (within(gist(a), gist(b)) || within(gist(b), gist(a)));
/* AI에 보내는 줄 글. 이름 없는 값도 가게가 적은 그대로 두고, 제목은 제자리의 줄로 따로 보인다 */
const HOW = { [ONCE]: '한 번', [EACH]: '개수마다', [PLUS]: '비율', [MINUS]: '비율' };
function lineText(x) { const won = x.won == null ? '값 모름' : `${comma(x.won)}원${x.from ? '부터' : ''}`; return x.text ? `${x.text} = ${won}` : won; }
function ruleText(x) { return x.effect === NOTE || x.effect === TIER ? x.words : `${x.words} (${x.always ? '앱이 저절로 더함' : x.amount == null ? '값 모름' : HOW[x.effect]})`; }

/* ── 손님 글에서 사람을 알아볼 것 가리기 ── 전화, 메일, 계좌, 카드 번호는 사업계획서에서 쓰는 가리개를 함께 쓴다.
   지역 이름은 출장비를 가르는 말이라 시, 구, 동까지 남기고 그 뒤의 상세 주소만 가린다. 배송을 알아듣도록 주소 자리는 따로 표시한다 */
const HID = '[가림]', HOME = '[주소]', PHONE = '[전화]', DIGIT = '[0-9공영일이삼사오육칠팔구]';
const LINK = /(?:https?:\/\/|www\.)\S+|(?<![\w@.-])(?:[a-z0-9-]+\.)+(?:com|net|kr|me|io|im|gl|ly|be|app|page|link|shop|store|co)(?:\/\S*)?(?![\w.])/gi;
const SPELLED = new RegExp(`[0공영]\\s*[1일]\\s*[016-9공영일육칠팔구][\\s-]*(?:${DIGIT}[\\s-]*){6,7}${DIGIT}`, 'g');
const HANDLE = /(?<!\S)@[A-Za-z0-9._]{3,}|(?<=(?:카톡|카카오톡|인스타|아이디|ID)\s*(?:아이디|ID)?\s*[:은는]?\s*)[A-Za-z][A-Za-z0-9._-]{3,}/gi;
const HOUSE = '(?:아파트|오피스텔|빌라|빌딩|타워|맨션|자이|푸르지오|래미안|힐스테이트|아이파크|더샵|롯데캐슬)', DOOR = String.raw`(?:(?:지하\s*|[A-Za-z]-?)?\d+\s*(?:층|호|동)|[A-Za-z가-하]\s?동)(?![가-힣]*\s*케)`, UNIT = String.raw`(?:\s*,?\s*${DOOR})*`;
/* 도로 번호와 층, 호 사이에 적은 건물과 동네 이름. 「235, 해오름스퀘어 나동 7층」, 「152 (보기동) 12층」. 뒤에 층이나 호가 이어질 때만 함께 가린다 */
const BUILDING = String.raw`(?:\s*,?\s*(?:\([가-힣0-9·,\s]{2,20}\)|(?![가-힣]*케[이익])[가-힣A-Za-z0-9·]{2,20}(?=\s*(?:지하\s*)?(?:[A-Za-z]?\d{1,3}\s*층(?!\s*(?:짜리|케))|[A-Za-z]?-?\d{3,4}\s*호|(?:[A-Za-z가-하]|\d{2,4})\s?동\s*\d)))){0,2}`;
const REGION = '(?:(?!혹시|다시|역시|잠시|즉시|동시|임시|친구|가구|도구|입구|출구|문구|누구|하면|되면|이면|으면|라면|화면|단면|양면|측면|앞면|뒷면|자동|활동|이동|운동)[가-힣]{1,6}(?:시|군|구|읍|면|동)\\s+)', NOT_LOT = String.raw`(?!\d|\s*(?:개|장(?!소)|매|벌|명(?!동)|인(?!천|근)|세트|박스|상자|판(?!교)|권|번|색|도(?!착|로)|원|만(?!나)|천(?!안)|시(?!청|장|내|외)|일(?!요일)|월(?!요일)|분(?!당)|센[치티]|cm|m))`;
/* 지역 없이 적은 길 이름. 「그대로 2」, 「시안대로 3」, 「별도로 10」은 길이 아니다 */
const ROAD = String.raw`(?<![가-힣])(?!(?:그|이|저|제|맘|마음|멋|뜻|시안|사진|도안|견본|원래|평소|순서|차례|예정|계획|말씀|[가-힣]*[는던한])대로)[가-힣]{2,10}\d{0,3}(?:대로|(?<![가세으별도새바따서])로|길)\s*\d{1,4}(?:-\d{1,4})?(?:\s*번?[가나다라]?길\s*\d+(?:-\d+)?)?(?:번지)?`;
const ADDRESS = [
  [new RegExp(String.raw`(${REGION}+)[가-힣A-Za-z0-9·]{1,20}(?:(?<![가세으])로|길)\s*(?:\d+(?:-\d+)?(?:번?길|번가길|가길)\s*)?\d+(?:-\d+)?(?:번지)?${NOT_LOT}${BUILDING}${UNIT}`, 'g'), `$1${HOME}`],
  [new RegExp(String.raw`(?<![가-힣])[가-힣0-9]{2,12}(?:(?<![가세으])로|길)\s*\d+(?:-\d+)?\s+(?:\d+\s*동\s*)?(?:지하\s*)?(?:\d{1,2}\s*층|\d{3,4}\s*호)(?:\s*\d{2,4}\s*호)?`, 'g'), HOME],
  [new RegExp(String.raw`${ROAD}${NOT_LOT}(?:(?<=대로\s*\d[\d-]*)|(?=${BUILDING}\s*,?\s*${DOOR})|(?=으?로\s|에\s|이에요|예요|입니다))${BUILDING}${UNIT}`, 'g'), HOME],
  [new RegExp(String.raw`([가-힣]{1,6}\d?(?:동|읍|면|리)\s*)(?:\d{1,4}-\d{1,4}(?:번지)?|\d{1,4}번지)${NOT_LOT}${BUILDING}${UNIT}`, 'g'), `$1${HOME}`],
  // 「보기읍 들말리 1234」, 「보기동 123입니다」. 「단면 700」, 「자리 10」은 주소가 아니다
  [new RegExp(String.raw`((?:[가-힣]{1,5}[읍면]\s+[가-힣]{1,5}리|(?<![가-힣])(?!자동|수동|활동|운동|이동|행동|전동|공동|변동|아동|합동)[가-힣]{1,4}\d?동)\s*)\d{2,4}(?=\s*(?:으?로(?![가-힣])|에(?![가-힣])|이에요|예요|입니다|이요|[,.\n]|$))${BUILDING}${UNIT}`, 'g'), `$1${HOME}`],
  [new RegExp(String.raw`(?:[가-힣A-Za-z0-9]*${HOUSE}\s*)?\d{2,4}\s*동\s*\d{2,4}\s*호`, 'g'), HOME],
  [new RegExp(String.raw`[가-힣A-Za-z0-9]*${HOUSE}(?:\s*[A-Za-z]?-?\d+\s*(?:층|호|동))+|\d{1,2}\s*층\s*\d{2,4}\s*호`, 'g'), HOME],
];
const FAMILY = '[김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용]', AFTER_NAME = '(?=\\s*(?:이고|이구|이에요|예요|이요|입니다|이며|님|씨|\\d|[,./\\n]|$|\\[))';
const NOT_NAME = /^(?:안[들넣쓰써되돼보]|인원|정보|전[부체]|이[거걸것]|이니셜|한글|영[문어]|한자|문구|정확|현재|변경|추후|이따|미정|조부모|주인장|주인공|배우자|임산부|이모부|고모부|전문가|안주인|장인어|이벤트|이번주|이정도|이거는|여기는|지금은|오늘은|선생|원장|신랑신|신혼부|구매자|주문.|유치원|어머니|공방장|이용자|문의자|유튜브|인스타|연락처|전화[는은번]|주소[는지]|배송지|이메일|문의는|금요일|오[전후]중|오[전후]엔|주말|현수막|전단지|강아지|고양이|기본형|양면|원룸|하나만|한(?:개|장|번|벌|통|팩|박스|세트|마리|송이|시간)[만도]?$|[이오육백천]{1,2}[십백천만][장개매부권벌원]$|(?:강[남동북서]|구로|금천|노원|도봉|마포|서초|성[동북]|송파|양천|용산|은평|연수|남동|유성|수영|연제)구)/;
/* 이름을 적는 자리. 「주문자 홍길동」, 「수령인: 홍 길동 (010-…)」, 「입금자명 홍길동으로」는 넉넉하게 가린다. 「이름」 뒤에는 「이름 전사는 얼마」처럼 새기거나 찍는 말이 오기 쉬워 이름으로 끝난 것만 가린다 */
const CALL = '(?:이름|성함|성명)', ROLE = `(?:예금주|고객명|담당자|수취인|(?:입금|주문|신청|예약|수령|구매|의뢰|발송)(?:자|인(?!원|용|분))(?:명|\\s?${CALL})?|(?:받|보내|찾)(?:는|으실|시는|으시는)\\s*(?:분|사람|이(?=[\\s:：]))(?:\\s?${CALL})?)`;
const NAME_END = '(?=(?:님|씨)?(?:이고|이구|이에요|예요|이요|입니다|이며|이라고|라고|으?로|한테|에게|께서?|이?랑|하고|[은는이가을를의])?(?![가-힣]))';
const NAMES = [
  new RegExp(`(?<=(?:${CALL}|${ROLE})\\s*(?:[은는]|[:：])\\s*)[가-힣]{2,4}?${AFTER_NAME}`, 'g'),
  new RegExp(`(?<=${CALL}\\s*)${FAMILY}[가-힣]{2}${AFTER_NAME}`, 'g'),
  new RegExp(`(?<=${ROLE}\\s*(?:[은는이]|[:：=])?\\s*)${FAMILY}[가-힣]{2}${NAME_END}`, 'g'),
  new RegExp(`(?<=(?:${CALL}\\s*(?:[은는]|[:：=])|${ROLE}\\s*(?:[은는이]|[:：=])?)\\s*)[김박최정강조윤임오권황송류홍허유심노곽민엄함변염추맹탁]\\s[가-힣]\\s?[가-힣]${NAME_END}|(?<=(?:${CALL}|${ROLE})\\s*[:：]\\s*)[이서장배남양손문백]\\s[가-힣]\\s?[가-힣](?![가-힣])`, 'g'),
  new RegExp(`(?<![가-힣])${FAMILY}[가-힣]{2}(?=\\s?(?:님|씨)(?![가-힣]))`, 'g'),
  new RegExp(`(?<=(?:^|[\\s,.!?~])(?:저는|저|전)\\s)${FAMILY}[가-힣]{2}(?=이고|이구|이라고|라고|입니다|이에요|예요|인데|이요)`, 'g'),
  new RegExp(`(?<![가-힣])${FAMILY}[가-힣]{2}(?=이?라고\\s*(?:합니다|해요|하는데|하고))`, 'g'),
  // 전화번호 바로 앞의 세 글자. 「두 송이요 010-」, 「오후쯤 010-」처럼 말끝이 붙었거나 세는 말 뒤에 온 것과 「서면역」 같은 자리 이름은 사람 이름이 아니다
  new RegExp(`(?<![가-힣]|(?:[한두세]|다섯|여섯|일곱|여덟|아홉|열|\\d|이번|다음|주)\\s)${FAMILY}[가-힣](?![시군역요에쯤는를까죠께])[가-힣](?=\\s?[,/:]?\\s?(?:\\[전화\\]|01[016-9]|0[2-6]\\d?-))`, 'g'),
], NAME_AFTER = new RegExp(`(?<=\\[가림\\]\\s?[,/]?\\s?)${FAMILY}[가-힣](?![요만로는도를면다까에])[가-힣](?=입니다|이에요|예요|이요|이고|이구|\\s*(?:$|[,.!\\n]))`, 'g');
function maskSaid(raw) {
  const hide = name => (NOT_NAME.test(name) ? name : HID);
  let text = str(raw).replace(/[ㄱ-ㅎㅏ-ㅣ]+/g, ' ').replace(/(?<!\d)\d{6}\s*-\s*[1-4]\d{6}(?!\d)/g, HID).replace(LINK, HID).replace(SPELLED, PHONE).replace(HANDLE, HID);
  for (const [re, to] of ADDRESS) text = text.replace(re, to);
  for (const re of NAMES) text = text.replace(re, hide);
  return maskSensitive(text).replaceAll(PHONE, HID).replace(NAME_AFTER, hide).replace(/[ \t]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim();
}

/* ── 손님 글에 나온 수 ── 「두 개」, 「이백장」, 「6천 장」처럼 말로 적은 수를 먼저 숫자로 바꾼 글(「2 개」, 「200장」, 「6000 장」)에서 읽는다. AI가 고른 줄과 개수의 근거로만 쓴다 */
const TENS = { 열: 10, 스물: 20, 스무: 20, 서른: 30, 마흔: 40, 쉰: 50, 예순: 60, 일흔: 70, 여든: 80, 아흔: 90 }, BRIEF = { 한: 1, 두: 2, 세: 3, 석: 3, 네: 4, 넉: 4 }, ONES = { 하나: 1, 둘: 2, 셋: 3, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, ...BRIEF };
const ROUGH = { 한두: '1~2', 두세: '2~3', 두서너: '2~4', 서너: '3~4', 네다섯: '4~5', 네댓: '4~5', 대여섯: '5~6', 예닐곱: '6~7', 일고여덟: '7~8', 여덟아홉: '8~9', 엳아홉: '8~9', 열두어: '10~12' }, LOAN = { 원: 1, 투: 2, 쓰리: 3, 포: 4 }, SINO = ' 일이삼사오육칠팔구', BIG = { 만: 10000, 천: 1000, 백: 100 }, any = o => Object.keys(o).join('|');
const PIECE = '(?:개(?!월|업|봉)|장(?!소|면|식|미|갑)|매(?!장|일|번|주|달|년)|벌(?!써)|세트|박스|상자|판(?!매|넬|촉)|부(?=$|[\\s.,!?~)요만씩로를]|이[요고])|권|팩|묶음|병(?!원)|송이|다발|대(?!여|형|량|표|학|회|신|략|충|부분))';
const COUNTER = `(?:${PIECE}|명|분|인|사람|가지|색|곳|군데|알|구|줄|시|번|쌍|쪽|페이지|글자|자|마리|통|조|팀|층|호|폭|도|면|방향|컷|종|건|회|말|롤|미터|센치|센티|키로|킬로|평|꺼|커플|가족|단|칸|방|집|달|주|박|봉지|켤레|짝|잔|그릇)`;
const NATIVE = new RegExp(`(?<![가-힣])(?:(${any(TENS)})\\s?(${any(ONES)})?|(${any(ONES)}))(?=\\s?${COUNTER}|이?[요서]|에서|이나|[은는을를이도에만씩로랑와과]|하고|[\\s.,!?~)]|$)`, 'g'), COUNTS_ON = new RegExp(`^\\s?${COUNTER}|^에서|^이나|^~`);
const HANJA = /(?:([일이삼사오육칠팔구])?천)?\s?(?:([일이삼사오육칠팔구])?백)?\s?(?:([일이삼사오육칠팔구])?십)?([일이삼사오육칠팔구])?(?=\s?(?:장|매|개|벌|명|부|권|세트|박스|상자|팩|병|인분|인용|페이지|쪽|층|호(?!수)))/g;
const hanja = (all, chun, baek, ten, one, at, text) => {
  const digit = (c, has) => (c ? SINO.indexOf(c) : has ? 1 : 0), before = text.slice(0, at), after = text.slice(at + all.length), big = /[천백십]/.test(all), glued = /^\S/.test(all) && /[가-힣]$/.test(before);
  // 「사장님」, 「구매」, 「이 매장」은 수가 아니다. 한 글자는 「삼호」, 「오인분」처럼 한자말로 세는 것만 읽는다. 「천장에 거는」, 「동백 세트」, 「몇십 장」도 뺀다
  if (!all.trim() || (big ? /[수몇]$/.test(before) || (glued && /^[천백십]/.test(all)) || (/^\s*천$/.test(all) && !/^장\s*(?:이?요|이에|이고|이구|이면|정도|쯤|씩|만|으로|하면|주문|인쇄|제작|뽑|부탁|[.,!?~\d]|$)/.test(after)) : glued || !/^(?:인분|인용|페이지|층|호)/.test(after))) return all;
  return /^\s*/.exec(all)[0] + (digit(chun, /천/.test(all)) * 1000 + digit(baek, /백/.test(all)) * 100 + digit(ten, /십/.test(all)) * 10 + digit(one));
};
const digits = said => str(said).replace(/(\d),(?=\d{3})/g, '$1')
  // 「세 분」은 사람이고 「30분」은 시간이다
  .replace(new RegExp(`(?<![가-힣])((?:${any(TENS)})?\\s?(?:${any(ONES)})|${any(TENS)})\\s?분(?![가-힣]{0,2}\\s*(?:전|후|뒤))`, 'g'), '$1 명')
  .replace(new RegExp(`(?<=[가-힣])(?=(?:${any(TENS)})?(?:${any(ONES)}|${any(TENS)})(?:개|장|벌|매|박스|세트|상자|다발|송이|병|권)(?:[요만씩로랑]|이[요랑]|하고|[\\s.,!?~]|$))`, 'g'), ' ')
  .replace(/(?<![가-힣])(원|투|쓰리|포)\s?(?=웨이|도어|버너|인원)/g, (_, w) => LOAN[w])
  .replace(/(\d+(?:\.\d+)?)\s*([만천백])(?:\s*(\d)\s*([천백]))?/g, (_, n, unit, more, small) => Math.round(Number(n) * BIG[unit] + (more ? Number(more) * BIG[small] : 0)))
  .replace(HANJA, hanja).replace(new RegExp(`(?<![가-힣])(${any(ROUGH)})(?=\\s?${COUNTER})`, 'g'), (_, w) => ROUGH[w])
  // 「네, 맞아요」의 네와 「문 열 때」의 열은 세는 말 앞이 아니라 수로 보지 않는다. 「한쪽만 칠해」의 한쪽도 쪽수가 아니다
  .replace(NATIVE, (all, ten, one, only, at, text) => { const after = text.slice(at + all.length), last = one || only || ''; return ((last in BRIEF || all === '열') && !COUNTS_ON.test(after)) || (all === '한' && /^\s?쪽/.test(after)) ? all : (TENS[ten] || 0) + (ONES[last] || 0); });
/* 날짜, 시각, 전화번호, 층은 개수의 근거가 아니다. 「3일 대여」는 남긴다 */
const WHEN = /20\d\d\s*[-.년]|\d{1,2}\s*월(?:\s*\d{1,2}(?:\s*일)?(?!\d|\s*(?:개|장|매|벌|명)))?|\d{1,2}\s*일(?!\s*(?:동안|간|대여|치|권|짜리))|\d{1,2}\s*시(?!간)(?:\s*\d{1,2}\s*분|\s*반)?|(?<!\d)\d{1,2}\s*\/\s*\d{1,2}(?!\d)|\d{2,4}-\d{3,4}-\d{4}|\d+\s*층/g;
/* 시간으로 붙는 돈의 한 번이 몇 분인지. 「30분당」은 30, 「1시간마다」와 「시간당」은 60이다. minutesIn은 글에 적힌 시간들을 분으로 읽는다 */
const PER_TIME = [/(?:(\d+(?:\.\d+)?)\s*(분)|(\d+(?:\.\d+)?)?\s*(시간))\s*(?:마다|당|씩)/, /(?:(\d+(?:\.\d+)?)\s*(분)|(\d+(?:\.\d+)?)\s*(시간))\s*(?:[을를이가]\s*)?(?:추가|연장|초과|늘|더(?![가-힣]))/];
const lap = words => { const m = PER_TIME[0].exec(words) || PER_TIME[1].exec(words); return m ? Number(m[1] || m[3] || 1) * (m[4] ? 60 : 1) : 0; };
const AWAY = '(?!\\s*(?:쯤|정도)?\\s*(?:뒤|후|안|내|전|걸))', TIMES = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*시간(?:\\s*(반)|\\s*(\\d+)\\s*분)?${AWAY}|(\\d+)\\s*분(?!홍|위|리|할|당|마다|씩)${AWAY}`, 'g');
const minutesIn = s => [...s.matchAll(TIMES)].map(m => ({ at: m.index, end: m.index + m[0].length, n: m[1] ? Number(m[1]) * 60 + (m[2] ? 30 : Number(m[3] || 0)) : Number(m[4]) }));
/* 물건의 크기를 말하는 수. 「24쪽짜리」, 「여섯 구」, 「15키로」, 「세 시간」. 앞 둘(쪽과 구)은 표의 수와 꼭 같아야 하고, 나머지는 「20kg까지」처럼 폭으로 적힐 수 있어 표에 그 말이 있는지만 본다 */
const MEASURES = [['쪽|페이지|p(?![a-z])'], ['구(?![가-힣])|폭'], ['(?:kg|키로|킬로)(?!\\s*(?:[을를이가나]|정도|쯤)?\\s*(?:뺐|빠|찌|쪘|늘|감량))', /kg|키로|킬로/i], ['평(?!일)', /평(?!일)|㎡/], ['시간(?!\\s*(?:쯤|정도)?\\s*(?:뒤|후|안|내|전|걸))', /시간|\d\s*분/], ['센치|센티|cm|mm|인치|미터|m(?![a-z])', /센치|센티|cm|mm|인치|미터|\dm|헤베|㎡|\d\s*[x×*]\s*\d/i]];
/* 산 개수의 근거. 세어 말한 수(「두 개」, 「30명」, 「화분 2」)와, 단위가 같은 것끼리 더한 수, 단위가 다른 것끼리 곱한 수(「세 개씩 두 곳」)만 믿는다.
   「가로 5미터」, 「A4」, 「30수」, 「9평」, 「두 시간」은 물건을 센 수가 아니다. 「평당」, 「시간당」처럼 그 단위로 파는 줄에서만 근거가 되고, 넓이로 파는 줄은 가로와 세로를 곱한 수만 본다 */
const SPANS = [['평', '평'], ['시간', '시간'], ['분(?!홍|위|리|할)', '\\d\\s*분'], ['쪽|페이지|p(?![a-z])', '쪽|페이지|p'], ['kg|키로|킬로|g(?![a-z])|그램', 'kg|키로|킬로|그램|g'], ['센치|센티|cm|mm|m(?![a-z])|미터|인치', 'cm|센치|센티|m|미터'], ['박(?!스)', '박'], ['일(?!반|단)|월(?!요)|주(?!년|세요|시|문|면)', '일|월|주'], ['도(?![가-힣])', '도'], ['헤베|㎡|제곱', '헤베|㎡']];
/* 「종류가 두 개던데」, 「둘 다」, 「5에서 7명」, 「포웨이」의 수도 산 개수가 아니다 */
const NOT_COUNT = new RegExp(`^\\s?(?:${SPANS.map(u => u[0]).join('|')}|층|(?:개|가지|종류)\\s?(?:던데|더라|중에)|다(?![가-힣])|에서\\s?\\d|웨이|도어|버너|way|호(?!텔|실)|구(?![가-힣])|폭|수(?!건|량)|ml|리터|[x×*%.:/-]|프로|퍼센|원(?!형|목|룸|단|피)|시(?!스|안|루|트|계|작)|살|세(?!트)|학년|반|동|번지|년|주년|짜리)`, 'i');
const SIZED_BY = /(?:가로|세로|높이|폭|너비|길이|지름|사이즈|크기|두께|[A-Za-z]|[x×*]|\d\s*[.:/-])\s*$/, UNIT_AFTER = new RegExp(`^\\s?(${COUNTER}|이(?=서|\\s))`), PERSON = /^(?:명|분|인|사람|이)$/;
/* 사람 수는 「1인당」으로 파는 줄이거나 「두 명 것」, 「각각」, 「하나씩」이라고 말했을 때만 물건의 수가 된다 */
const EACH_OF = /각각|각자|씩|(?:명|분|사람)\s?(?:꺼|것|거|치|몫|분(?![가-힣]))/, BY_HEAD = /인당|명당|1\s?인|인분|사람/, BY_AREA = /㎡|헤베|평방|1\s*m\s*[x×*]\s*1\s*m(?!\s*(?:이하|미만|이내|까지))/i;
const SOLD_BY = new RegExp(`^(?:${PIECE}|잔|그릇|접시|켤레|봉지|캔|마리)$`);
function mix(list) {
  const out = new Set(list.map(x => x.n)), all = new Map();
  list.forEach((a, i) => list.slice(i + 1).forEach(b => { const same = a.unit === b.unit; if (same || !a.unit || !b.unit) out.add(a.n + b.n); if (!same || !a.unit) out.add(a.n * b.n); }));
  for (const x of list) all.set(x.unit, (all.get(x.unit) || 0) + x.n);
  return new Set([...out, ...all.values()]);
}
function evidence(text, floors) {
  const at = [...text.replace(WHEN, w => ' '.repeat(w.length)).matchAll(/\d+(?:\.\d+)?/g)].map(m => {
    const before = text.slice(0, m.index), after = text.slice(m.index + m[0].length), unit = (UNIT_AFTER.exec(after)?.[1] || '').replace('매', '장');
    return { n: Number(m[0]), at: m.index, before, after, unit };
  }).filter(x => x.n).slice(0, 40);
  const things = at.filter(x => !NOT_COUNT.test(x.after) && !SIZED_BY.test(x.before)), sides = at.filter(x => /^\s?(?:m(?![a-z])|미터|cm|센치|센티)|^\s*[x×*]\s*\d/i.test(x.after) || /(?:가로|세로|[x×*])\s*$/.test(x.before)).map(x => x.n);
  const area = new Set([...sides.flatMap((a, i) => sides.slice(i + 1).flatMap(b => [a * b, a * b / 10000])), ...[...text.matchAll(/가로\s?세로\s*(\d+(?:\.\d+)?)/g)].map(m => Number(m[1]) ** 2)]);
  // 「이름표 300장 = 13,000원」 두 개는 600장을 말했거나, 장이 아닌 것(「두 명 것」)을 둘 센 것이다. lots는 그 줄 한 개에 든 수다
  const bought = (n, words, lots = []) => {
    if (BY_AREA.test(words) && area.size) return area.has(n);
    if (/층\s*(?:당|마다|씩)/.test(words)) return floors.has(n);
    const counted = things.filter(x => !PERSON.test(x.unit) || BY_HEAD.test(words) || EACH_OF.test(text)), units = SPANS.filter(u => new RegExp(`(?:${u[1]})\\s*(?:당|마다|씩)`, 'i').test(words)).map(u => new RegExp(`^\\s?(?:${u[0]})`, 'i'));
    const own = at.filter(x => units.some(u => u.test(x.after))).map(x => x.n);
    if (own.length) return own.includes(n) || own.reduce((a, b) => a + b, 0) === n || own.some(k => counted.some(x => k * x.n === n));
    const told = mix(counted);
    return lots.length ? lots.some(k => told.has(n * k)) || counted.some(x => x.n === n && !/^[장부개]$/.test(x.unit)) : told.has(n);
  };
  return { bought, things, area: n => area.has(n) || at.some(x => x.n === n && /^\s?(?:헤베|㎡|제곱|평방)/.test(x.after)) };
}
/* 손님이 물린 수는 지우고 읽는다. 「쉰 개 할까 하다가 서른 개로」, 「세 잔 말고 다섯 잔」, 「10명 예약하려다가 8명」의 앞 수다. 「쉰 장이냐 백 장이냐 하다가 백 장으로 정했어요」는 정한 수만 남긴다 */
const BACKED = new RegExp(`(\\d+)(?=\\s?${COUNTER}[가-힣]{0,3}\\s*(?:(?:정도|쯤)\\s*)?(?:(?:[가-힣]{1,4}\\s?)?(?:[가-힣]{0,3}까\\s?(?:하다|했|고민하다|생각했|싶었)|[가-힣]{0,3}려다|[가-힣]{0,3}려고\\s?했)|생각했(?:는데|다가|지만)|하다가|말고(?!도)|아니고|아니라|에서\\s*\\d+\\s?${COUNTER}[가-힣]{0,2}으?로\\s*(?:늘|줄|바꾸|바꿔|변경)))`, 'g');
const SETTLED = new RegExp(`(\\d+)\\s?${COUNTER}[가-힣]?으?로\\s*(?:정|결정|하기로|할게|갈게|부탁|주문|해\\s?주)`), WAVER = new RegExp(`(\\d+)(?=\\s?${COUNTER}이?냐)`, 'g'), TORN = new RegExp(`(\\d+)\\s?${COUNTER}\\S{0,3}\\s*할까요?\\s*(?:아니면\\s*)?(\\d+)\\s?${COUNTER}\\S{0,3}\\s*할까`);
function kept(text) {
  const blank = n => ' '.repeat(n.length), fixed = SETTLED.exec(text)?.[1];
  return text.replace(BACKED, blank).replace(WAVER, n => (fixed && n !== fixed ? blank(n) : n));
}
function numbersIn(said) {
  const text = kept(digits(said)), torn = TORN.exec(text), minutes = minutesIn(text.replace(WHEN, w => ' '.repeat(w.length))), nums = s => [...s.matchAll(/\d+(?:\.\d+)?/g)].map(m => Number(m[0])), counted = unit => [...text.matchAll(new RegExp(`(\\d+)\\s?${unit}(?!\\s*(?:들|짜리|입|던데|더라|중에))`, 'g'))].map(m => Number(m[1]));
  const found = [...nums(text.replace(WHEN, ' ')), ...(/커플|부부|둘이|쌍으로/.test(str(said)) ? [2] : [])].filter(Boolean).slice(0, 60), all = [...new Set(found)], out = new Set(all), floors = new Set();
  // 「한 시간」은 60분, 「한 시간 반」과 「1시간 30분」은 90분이다
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*시간(?:\s*(반)|\s*(\d+)\s*분)?/g)) out.add(Number(m[1]) * 60 + (m[2] ? 30 : Number(m[3] || 0)));
  // 「걸어서 세 층」, 「3개 층」은 층의 수다. 「3층」은 사는 층이라 수의 근거로 보지 않는다
  for (const m of str(said).matchAll(new RegExp(`(?<![가-힣])(?:(${any(ONES)})\\s?(?:개\\s?)?|(\\d+)\\s?개\\s?)층(?!짜리)`, 'g'))) { floors.add(ONES[m[1]] || Number(m[2])); out.add(ONES[m[1]] || Number(m[2])); }
  // 세어 말한 개수(「두 개」, 「200장」). 「200장짜리」, 「12개입」은 물건의 크기라 세지 않는다. 「두세 개」, 「10~15장」은 개수가 정해지지 않은 것이다
  const wants = counted(`(?:${PIECE}|잔(?!디|여|금)|그릇|접시|켤레|봉지|캔|마리)`).filter(n => n > 1), rough = [...text.matchAll(new RegExp(`(\\d+)\\s*[~-]\\s*(\\d+)\\s?${PIECE}`, 'g')), ...(torn && torn[1] !== torn[2] ? [torn] : [])].map(m => `${m[1]}~${m[2]}`), ho = new Set([...text.matchAll(/(\d+)\s*호(?!수)/g)].map(m => Number(m[1])));
  const sizes = [...text.matchAll(/(\d+(?:\.\d+)?)(?:\s*(?:[~-]|에서|이나)\s*(\d+(?:\.\d+)?))?\s*(?:센치|센티|cm|인치|인분|인용|명\s*(?:이서|이|정도|쯤)?\s*(?:먹|드실|나눠))/gi)].map(m => [Number(m[1]), Number(m[2] || m[1])]);
  const marks = MEASURES.flatMap(([unit, near], i) => [...text.matchAll(new RegExp(`(\\d+(?:\\.\\d+)?)\\s?(?:${unit})`, 'gi'))].map(m => ({ n: Number(m[1]), word: flat(m[0]), near, long: i === 5 })));
  // 「30분 더」, 「연장 1시간」처럼 넘는 시간을 바로 말한 것
  const longer = minutes.filter(m => /^\s*(?:만|정도|쯤)?\s*(?:더(?![가-힣])|추가|연장)/.test(text.slice(m.end)) || /(?:추가|연장|더)(?:로|[는은을])?\s*$/.test(text.slice(0, m.at)));
  return { text, ...evidence(text, floors), minutes: minutes.map(m => m.n), longer: longer.map(m => m.n), has: n => out.has(n), counted, all, wants, rough, marks, ho, sizes, most: Math.max(0, ...counted(PIECE), ...counted('명')) };
}

/* ── AI의 답으로 셈하기 ── answer는 {lines:[{n,count}], rules:[{n,times}], date, human}이다. 넘길 때는 까닭(why)을 사장님이 읽을 말로 낸다 */
const day = v => (/^20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(str(v)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v ? v : '');
const whole = (n, max = LIMITS.count) => Number.isSafeInteger(n) && n >= 1 && n <= max, short = s => (s.length > 32 ? s.slice(0, 31) + '…' : s);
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
  ['실내|실외|야외', /안에서|밖|바깥|공원|바다|바닷가|해변|한강|스튜디오|집|마당|정원|카페|식당|가게|매장|행사장|호텔|연회장|강당|사무실|학교/],
  ['개인|단체|그룹', /혼자|저만|둘이|셋이|커플|친구|가족|직원|회사|모임|동호회|동아리|팀|\d\s*(?:명|인)/],
  ['온라인|오프라인|비대면|대면|화상|방문|출장', /줌|zoom|인터넷|영상|집으로|집에서|와\s?주|오셔|찾아|매장|직접|들러/i],
  ['유광|무광', /반짝|번들|매트|광택/],
].map(([words, heard]) => [new RegExp(words, 'gi'), heard]), ANY_CHOICE = new RegExp(CHOICES.map(([words]) => words.source).join('|'), 'gi'), frame = s => flat(s.replace(ANY_CHOICE, '@'));
/* 「자당」으로 받는 값은 손님이 글자 수를 말했을 때만 셈한다. 「7번, 10번, 23번」의 글자 수를 AI가 센 것은 믿지 않는다 */
const LETTER = /글자\s*(?:1개)?(?:마다|당|씩)|(?<![가-힣])자\s*(?:마다|당|씩)/, letters = (words, count, said) => !LETTER.test(words) || said.counted('(?:글자|자(?![가-힣]))').some(k => count === k || (count % k === 0 && said.has(count / k)));
/* 그 줄 위에서 가장 가까운 제목이나 설명 */
function head(table, n) { while (--n > 0) if (!table.lines.some(x => x.n === n) && !table.rules.some(r => r.n === n && ADDS.includes(r.effect))) return table.rows[n - 1]; return ''; }
/* 줄을 알아보는 낱말과 손님이 그 낱말을 말한 자리. 등급은 손님이 한글로 적기 쉬워 한쪽으로 맞춘다. 「고급형 말고」처럼 물린 말은 뺀다 */
const GRADES = [[/베이[직식]/g, 'basic'], [/스탠[다더]드/g, 'standard'], [/디럭스/g, 'deluxe'], [/프리미엄/g, 'premium'], [/세미(?!나)/g, 'semi']], plainly = s => GRADES.reduce((t, [a, b]) => t.replace(a, b), s.toLowerCase());
const COMMON = /^(?:추가|기본|이상|이하|미만|이내|초과|포함|기준|가능|선택|별도|전체|합계|최소|최대|가격|요금|비용|금액|세트|박스|상자|묶음|장당|개당|벌당|인당|명당|대당|건당|시간|cm|mm|ml|kg)$/;
const nameWords = t => [...new Set(plainly(t).replace(/\d[\d,.]*\s?(?:[가-힣]{1,2}(?![가-힣])|[a-z㎡%]+)?/g, ' ').split(/[^가-힣a-z]+/).filter(w => w.length > 1 && !COMMON.test(w)))];
function hearing(table, said) {
  const text = plainly(said.text), spots = new Map();
  const find = w => {
    if (!spots.has(w)) spots.set(w, [...text.matchAll(new RegExp([...w].map(esc).join('\\s?'), 'g'))].map(m => ({ at: m.index, end: m.index + m[0].length })).filter(s => !/^[가-힣]{0,2}\s?(?:말고(?!도)|아니고|빼고|없이|안\s?(?:해|하|넣))/.test(text.slice(s.end))));
    return spots.get(w);
  };
  const names = new Map(table.lines.map(x => [x.n, nameWords(x.text).filter(w => find(w).length)]));
  // 수마다 바로 앞에서 가장 가까운 이름을 가진 줄들. 「걸개 두 개랑 이름표 300장」의 300은 이름표의 수다
  const owners = said.things.map(x => {
    const near = table.lines.flatMap(l => names.get(l.n).flatMap(w => find(w).filter(s => s.end <= x.at && x.at - s.end <= 30).map(s => ({ n: l.n, end: s.end })))), end = Math.max(0, ...near.map(s => s.end));
    return { ...x, of: new Set(near.filter(s => s.end === end).map(s => s.n)) };
  });
  return { counts: n => owners.filter(x => x.of.has(n)) };
}
/* 고른 줄을 다른 줄과 가르는 수(1호와 2호, 200장과 400장, 2구와 3구)는 손님 글에도 있어야 한다. 없으면 AI가 짐작한 것이다 */
function unsure(line, count, { table, lines, rows, said, heard, picked: rules, text }) {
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
  for (const x of others) if (x.won !== line.won && frame(x.text) === frame(line.text)) {
    // 갈리는 말마다 손님이 이 줄을 말했는지(1), 저 줄을 말했는지(-1), 아무 말이 없는지(0) 본다
    const heardAs = CHOICES.flatMap(([words, heard]) => {
      const [mine, theirs, spoken] = [line.text, x.text, str(text)].map(s => (s.match(words) || []).map(flat));
      if (mine.join() === theirs.join()) return [];
      return spoken.length ? (!spoken.some(w => mine.includes(w)) && spoken.some(w => theirs.includes(w)) ? -1 : 1) : heard.test(text) ? 1 : 0;
    });
    if (heardAs.length && (heardAs.includes(-1) || !heardAs.includes(1))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  }
  if (line.min || line.max) {
    const most = count > 1 ? count : said.most || count;
    if (most < (line.min || 0) || most > (line.max || Infinity)) return `「${short(line.text)}」 값은 손님이 말한 수량에 맞지 않습니다.`;
  }
  const mine = numbers(outside(line.text)), twins = others.filter(x => !x.min && !x.max && shape(x.text) === shape(line.text)).map(x => numbers(outside(x.text)));
  const apart = ho ? [] : mine.filter((n, i) => twins.some(t => t[i] !== n)), lots = [...outside(table.rows[line.n - 1].split(' = ')[0]).matchAll(LOTS)].map(m => number(m[1])).filter(n => n > 1);
  for (const n of new Set([...apart, ...lots])) if (!said.has(n) && !rules.some(r => said.has(n + r.times * (r.step || 1)))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「이름표 (최소 300매)」, 「1세트(9개)」, 「(70벌 이내 묶음)」처럼 괄호에 적힌 것도 한 개에 든 수다. 「(1~40장)」은 장당 값의 구간이라 아니다
  const packs = [...lots, ...inner(table.rows[line.n - 1]).flatMap(s => [...(/묶음|일괄/.test(s) ? s : s.replace(RANGES, ' ')).matchAll(LOTS)].map(m => number(m[1]))).filter(n => n > 1)];
  // 「연습실 1시간」을 세 시간 쓰면 세 번 산 것이다. 시간을 늘리는 돈이 따로 적혀 있으면 그 돈으로 셈한다
  const span = count > 1 ? minutesIn(line.text) : [];
  if (span.length === 1 && !table.rules.some(r => ADDS.includes(r.effect) && lap(r.words)) && said.minutes.some(m => m === span[0].n * count)) return '';
  if (lap(line.text)) return overtime(line.text, count, { table, rows: rows.filter(x => x.text !== line.text), said }) ? '' : `「${short(line.text)}」을 몇 번 더하는지 손님 글에서 확인하지 못했습니다.`;
  // 이름 바로 뒤에 말한 수가 있으면 그 수만 근거다. 옷과 인쇄처럼 같은 수로 함께 사는 것과 「세미 2」처럼 이름에 든 수는 보지 않는다
  const named = x => new RegExp(`(?<![\\d.,])${x.n}\\s?${x.unit}`).test(digits(line.text).replace(/매(?!장)/g, '장')), own = heard.counts(line.n).filter(x => !named(x) && (!PERSON.test(x.unit) || BY_HEAD.test(line.text)));
  // 「라떼 세 잔」인데 라떼를 하나만 골랐는지도 본다. 「케이크 두 개요, 1호랑 2호로」의 둘은 두 줄이 함께 가진 수라 보지 않는다
  const only = own.length > 0 && !packs.length && !rules.some(r => r.past || MORE_ONE.test(r.words)) && own.every(x => x.n > 1 && SOLD_BY.test(x.unit) && ![...lines.keys()].some(n => n !== line.n && x.of.has(n)));
  // 「네 명이요. 화분 하나씩」처럼 말했으면 사람 수도 함께 본다
  const heads = EACH_OF.test(said.text) ? said.things.filter(x => PERSON.test(x.unit) && !own.includes(x)) : [];
  if (count > 1 ? own.length && !BY_AREA.test(line.text) && !rows.some(x => x.count === count && x.text !== line.text) && !mix([...own, ...heads]).has(count) : only) return '손님 글에서 개수를 확인하지 못했습니다.';
  // 「이름표 (최소 300매) 19,000원」은 한 장 값인지 300장 값인지 적혀 있지 않다. 한 장 값이면 가장 적게 사도 큰돈이 되는 줄만 여쭌다
  if (count > 1 && line.min > 1 && /최소/.test(line.text) && !PER.test(line.text) && line.won * line.min >= 500000) return `「${short(line.text)}」이 하나 값인지 묶음 값인지 값표에 적혀 있지 않습니다.`;
  // 「넘는 넓이 ㎡당」처럼 넘은 만큼을 세는 줄은 넘은 수를 바로 말했거나, 가로와 세로를 곱한 넓이에서 1을 뺀 만큼이어야 한다
  return (/(?:넘는|초과).{0,8}(?:당|마다)/.test(line.text) ? said.area(count) || said.area(count + 1) : count === 1 || said.bought(count, `${line.text} ${head(table, line.n)}`, packs)) ? '' : '손님 글에서 개수를 확인하지 못했습니다.';
}
/* 「2호는 금색 리본으로」, 「한 개만 카드」, 「그 화분만」, 「카드 하나」처럼 여럿 가운데 하나를 짚어 청했는지. 그러면 한 번인지 개수마다인지 적혀 있지 않은 추가금도 값이 하나다 */
function onlyOne(rule, rows, said) {
  if (/도\s?요|똑같|마찬가지|동일/.test(said.text)) return false;
  const names = rows.filter(r => r.count === 1).flatMap(r => pieces(bare(r.text))).filter(w => w.length > 1 && rows.filter(r => r.text.includes(w)).length === 1), ends = '(?:에?만|[은는]|에는|엔)';
  const point = new RegExp([`(?<!\\d)1(?:\\s?${COUNTER})?${ends}`, '(?<![가-힣])[그이]\\s?[가-힣]{1,5}만\\s', ...names.map(w => `${esc(w)}[가-힣]{0,4}${ends}`)].join('|'));
  return gist(rule).map(w => w.replace(/(?<=..)이?면$/, '')).some(w => [...said.text.matchAll(new RegExp(esc(w), 'g'))].some(m => point.test(said.text.slice(Math.max(0, m.index - 30), m.index).split(/[\n.!?]/).at(-1)) || /^[가-힣]{0,3}\s?1(?!\d)/.test(said.text.slice(m.index + w.length))));
}
const SAME_UNIT = [['번', '회'], ['장', '매'], ['쪽', '페이지'], ['명', '인', '사람'], ['마리', '견', '묘']];
/* 「1마리 추가 3,000원」은 기준을 넘는 마리마다다. 기준은 규칙(「2인 기준」)이나 고른 줄(「2마리 기준」, 「4인」)에 적힌 수고, 없으면 고른 물건의 수다 */
const MORE_ONE = /(?<!\d)1\s?([가-힣]{1,2})\s*추가/;
function bases(r, rows, units) {
  const unit = MORE_ONE.exec(r.words)?.[1];
  if (r.past || !unit) return r.past ? [r.past] : [];
  const same = (SAME_UNIT.find(u => u.includes(unit)) || [unit]).join('|'), told = rows.flatMap(x => [...x.text.matchAll(new RegExp(`(\\d+)\\s*(?:${same}|[가-힣]{1,2}\\s*(?:기준|까지|포함))`, 'g'))].map(m => Number(m[1])));
  return told.length ? told : [units];
}
/* 물건이 아닌 것을 세는 돈. 「1회당」, 「2쪽마다」, 「1인당」 */
const NOT_PIECE = /(?:회|번|쪽|페이지|시간|분|명|인|사람|팀|평|층|키로|글자|자|색|도|면|곳|군데|m|미터|일)\s*(?:마다|당|씩)/i, fits = (r, ns) => ns.some(n => n >= (r.min || 1) && n <= (r.max || Infinity));
/* 「추가 30분당」을 몇 번 더하는지. 손님이 말한 시간에서 고른 줄이나 그 돈에 적힌 기본 시간을 뺀 만큼이다. 기본 시간을 모르면 「시간당 얼마」일 때만 말한 시간 그대로 센다 */
function overtime(words, times, { table, rows, said }) {
  const each = lap(words), base = [...minutesIn(words.replace(PER_TIME[0], ' ').replace(PER_TIME[1], ' ')), ...rows.flatMap(x => minutesIn(x.text))].map(m => m.n);
  const more = /추가|연장|초과|이후|넘|더/.test(unmoney(words).replace(/더함\s*$/, '')), from = base.length ? base : more ? table.rows.flatMap(x => minutesIn(x)).map(m => m.n) : [0];
  return said.minutes.some(m => from.some(b => m > b && Math.ceil((m - b) / each) === times)) || said.longer.some(m => m === each * times);
}
/* 고른 규칙을 그 횟수만큼 더해도 되는지. 막을 까닭이 없으면 빈 글이다 */
function unsureRule(r, { table, rows, counts, units, sums, said }) {
  const name = `「${short(r.words)}」`, step = r.step || 1, lost = `${name}을 몇 번 더하는지 손님 글에서 확인하지 못했습니다.`;
  if (!ADDS.includes(r.effect)) return r.effect === TIER && r.min && units < r.min && said.most < r.min ? `${name}에 맞지 않는 수량입니다.` : '';
  if (r.amount == null) return `${name}은 값표에 금액이 하나로 적혀 있지 않습니다.`;
  // 「20장 이상 장당 1,000원 할인」은 그만큼 살 때만 깎는다
  if ((r.min || r.max) && !fits(r, [units, ...counts, said.most])) return `${name}에 맞지 않는 수량입니다.`;
  if (r.effect === PLUS || r.effect === MINUS) return '';
  if (r.effect === ONCE ? r.times !== 1 : r.loose && (r.times > 1 || (units > 1 && !onlyOne(r, rows, said)))) return `${name}을 몇 번 더하는지 값표에 적혀 있지 않습니다.`;
  // 「트임 +4,000원」처럼 무엇마다인지 적지 않은 돈은 고른 물건의 수보다 여러 번 더할 수 없다. 「1마리 추가 +3,000원」은 넘는 마리마다다
  if (r.effect === EACH && r.times > units && !PER.test(r.words) && !MORE_ONE.test(r.words)) return `${name}을 몇 번 더하는지 값표에 적혀 있지 않습니다.`;
  if (lap(r.words)) return overtime(r.words, r.times, { table, rows, said }) ? '' : lost;
  // 「2번을 넘으면 1번마다」는 손님이 말한 수에서 기준을 뺀 만큼이거나, 「두 번 더」처럼 넘는 만큼을 바로 말한 것이어야 한다
  const over = r.past || /^(?:인|명|마리|견|묘|시간|박|평|층)$/.test(MORE_ONE.exec(r.words)?.[1] || '') ? bases(r, rows, units) : [], more = new RegExp(`(?<!\\d)${r.times * step}\\s?[가-힣]{0,3}\\s*(?:더|추가|초과)|(?:더|추가)[가-힣]{0,2}\\s*${r.times * step}(?!\\d)`);
  if (over.length) return said.all.some(n => over.some(b => n > b && Math.ceil((n - b) / step) === r.times)) || more.test(said.text) ? '' : lost;
  // 「카드 1개당」인데 화분 세 개에 한 번만 더했으면 하나에만 청했다는 말이 있어야 한다
  if (r.effect === EACH && r.times === 1 && Math.max(...counts) > 1 && !NOT_PIECE.test(r.words) && !onlyOne(r, rows, said)) return `${name}을 몇 개에 더하는지 손님 글에서 확인하지 못했습니다.`;
  if (!letters(r.words, r.times, said)) return lost;
  // 「2쪽마다」 4번은 손님이 8쪽을 더하거나, 24쪽짜리를 32쪽으로 말한 것이다
  const grown = rows.some(x => numbers(x.text).some(b => said.has(b + r.times * step)));
  return grown || (step > 1 ? said.has(r.times * step) : r.times === 1 || sums.has(r.times) || said.bought(r.times, r.words)) ? '' : lost;
}
/* 「커튼+이불」, 「창틀+유리」처럼 묶어 적은 값. 묶음과 그 속의 것을 함께 고르면 두 번 셈하고, 묶음 값이 있는데 속의 것을 따로따로 고르면 다른 값을 낸다. 제목에 적힌 묶음은 그 아래 값에 든다 */
const sets = s => (s.match(/[가-힣A-Za-z0-9]{2,}(?:\s*[+＋&]\s*[가-힣A-Za-z0-9]{2,})+/g) || []).map(b => b.split(/\s*[+＋&]\s*/));
function doubled({ table, lines, said }) {
  const all = table.lines.map(x => ({ n: x.n, text: x.text, near: `${table.rows[x.n - 1]} / ${head(table, x.n)}` })).map(x => ({ ...x, sets: sets(x.near) })), mine = all.filter(x => lines.has(x.n)), same = (x, set) => x.sets.some(s => s.join() === set.join()), name = set => `「${short(set.join('+'))}」`;
  for (const x of mine) for (const set of x.sets) for (const y of mine) {
    const part = y !== x && !same(y, set) && set.find(w => y.text.includes(w));
    if (part && !new RegExp(`${part}[가-힣]{0,2}\\s*(?:\\d+\\s?${PIECE}\\s*)?(?:더(?![가-힣])|따로|추가)`).test(said.text)) return `${name(set)} 값에 「${part}」 값이 이미 들어 있는지 확인해 주세요.`;
  }
  // 「큰 이불」처럼 묶음에 없는 말이 붙은 것은 묶음 속의 것이 아니다
  const plain = (x, w, b) => x.text.includes(w) && x.text.split(/\s+/).every(p => p.includes(w) || b.near.includes(p));
  const pack = mine.length > 1 && all.filter(x => !lines.has(x.n)).flatMap(b => b.sets.filter(set => !mine.some(x => same(x, set)) && set.every(w => mine.some(x => plain(x, w, b)))))[0];
  return pack ? `${name(pack)}로 묶은 값이 따로 있어 어느 값인지 확인이 필요합니다.` : '';
}
/* 손님이 말했는데 셈에 들지 않은 것. 있으면 빠뜨렸거나 짐작한 것이다 */
function leftOut({ table, rules, rows, picked, units, sums, said }) {
  const parts = [...rows.map(r => [r.text, r.count]), ...picked.map(r => [r.words, r.times])], all = ns => ns.reduce((a, b) => a + b, 0);
  // 「예닐곱 송이」는 값표에 「6~7송이」가 있을 때만 하나로 정해진 말이다
  if (said.rough.some(r => !rows.some(x => x.text.replace(/\s/g, '').includes(r)))) return '손님이 개수를 하나로 정해 말하지 않았습니다.';
  // 「2in1(창틀+유리) 한 세트와 창틀 하나」는 셋이다
  const packed = new Set([0]);
  for (const r of rows) { const k = Number(/(\d)\s?in\s?1/i.exec(r.text)?.[1]) || Math.max(1, ...sets(r.text).map(s => s.length)); for (const s of [...packed]) if (packed.size < 2000) { packed.add(s + r.count); packed.add(s + r.count * k); } }
  // 세어 말한 개수. 「모두 5개」는 고른 개수의 합으로, 「2개, 3개 더」는 말한 개수의 합으로 본다
  const uses = new Set([...parts.flatMap(([t, c]) => [c, ...numbers(t).flatMap(n => [n, n * c])]), ...picked.flatMap(r => bases(r, rows, units).map(b => b + r.times * (r.step || 1)))]), left = said.wants.filter(n => !sums.has(n) && !uses.has(n) && !packed.has(n));
  if (left.length && !sums.has(all(left)) && all(said.wants) !== units) return '손님이 말한 개수 가운데 셈에 넣지 못한 것이 있습니다.';
  // 표에 있는 호수를 말했는데 고른 줄에 없으면 빠뜨린 것이다
  const hos = xs => xs.flatMap(x => [...x.text.matchAll(/(\d+)\s*호(?!수)/g)].map(m => Number(m[1]))), dropped = hos(table.lines).find(n => said.ho.has(n) && !hos(rows).includes(n));
  if (dropped) return `손님이 말한 ${dropped}호가 셈에 들어 있지 않습니다.`;
  // 크기. 고른 줄에도 표에도 없으면 어느 줄인지 짐작한 것이다
  const every = table.rows.join('\n');
  const told = m => parts.some(([t, c]) => c === m.n || numbers(t).some(b => b === m.n || b * c === m.n || picked.some(r => b + r.times * (r.step || 1) === m.n) || (m.long && [10, 100, 1000].some(k => b === m.n * k || b * k === m.n))));
  const strange = said.marks.find(m => !told(m) && !m.near?.test(every));
  if (strange) return `손님이 말한 크기(${strange.word})가 값표에 적혀 있지 않습니다.`;
  // 넘긴 횟수. 「수정 여섯 번」인데 「2번을 넘으면 1번마다」를 고르지 않은 경우다
  const missed = table.rules.find(r => r.past && !rules.has(r.n) && !picked.some(p => p.past === r.past && p.of === r.of) && said.counted(`(?:${(SAME_UNIT.find(u => u.includes(r.of)) || [r.of]).join('|')})`).some(n => n > r.past));
  return missed ? `「${short(missed.words)}」을 더하는지 확인해 주세요.` : '';
}
/* 택배로 받겠다는 말과 직접 찾아간다는 말. 주소만 적어 준 것도 보내 달라는 말로 본다 */
const PLACE = /제주|도서|산간|섬|울릉|수도권|지방|시외|서울|경기|인천|강원|충[청남북]|전[라남북]|경[상남북]|부산|대구|대전|광주|울산|세종/g;
const SEND = /택배|배송|배달|퀵|발송|부쳐|보내\s?주/, SELF = /찾으러|가지러|찾아\s?[가갈]|픽업|방문|직접|들러|들고|수령|안\s?(?:해|하)|필요\s?없|말고|빼고|없이|착불/;
/* 다른 가게의 값을 이야기한 금액은 이 가게 값과 견주지 않는다. 그 값에 맞춰 달라는 말이면 견준다 */
const ELSEWHERE = /(?:다른|딴)\s?(?:데|곳|집|가게|업체)|옆\s?(?:집|가게)|타\s?업체|(?:맡긴|맡겼던|했던|하던|샀던)\s?(?:데|곳|집)/, HAGGLE = /맞춰|깎|할인|가능|되나|될까|되죠|비슷|그\s?(?:값|가격)/;
function total(table, answer, raw) {
  const text = str(raw), date = day(answer?.date), rows = [], pass = why => ({ human: true, why, won: null, rows, item: rows[0]?.text || '', date }), broken = 'AI의 답을 읽지 못했습니다.';
  // 개수의 근거는 AI가 본 글, 곧 연락처와 주소를 가린 글에서만 찾는다
  const lines = new Map(), rules = new Map(), from = new Map(), seen = maskSaid(text), said = numbersIn(seen);
  if (!isObj(answer)) return pass(broken);
  const line = n => table.lines.find(x => x.n === n), rule = n => table.rules.find(x => x.n === n);
  // 번호가 줄마다 하나라 값 줄과 규칙 줄을 바꿔 담아 와도 제자리로 돌린다. 설명 줄은 규칙으로 골라도 더할 돈이 없고, 물건으로 고르면 무엇인지 알 수 없다.
  // 같은 번호가 한 칸에 두 번 오면(「흰색 둘, 분홍 셋」) 더하고, 두 칸에 걸쳐 오면 두 번 셈할 수 있어 넘긴다
  const under = n => (!line(n) && line(n + 1) && !line(n + 2) && flat(line(n + 1).text).startsWith(flat(cut60(titleOf(table.rows[n - 1])))) ? n + 1 : n);
  for (const [x, count, thing] of [...list(answer.lines).map(x => [x, x?.count, true]), ...list(answer.rules).map(x => [x, x?.times, false])]) {
    const n = thing && whole(x?.n, table.rows.length) ? under(x.n) : x?.n, into = line(n) ? lines : rule(n) && ADDS.concat(thing ? [] : EFFECTS).includes(rule(n).effect) ? rules : null;
    if (!whole(n, table.rows.length) || !whole(count) || (into ? from.has(n) && from.get(n) !== thing : thing)) return pass(broken);
    if (into) { from.set(n, thing); into.set(n, (into.get(n) || 0) + count); }
  }
  for (const [n, count] of lines) { const x = line(n); rows.push({ text: x.text, won: x.won, count, sum: (x.won || 0) * count, fee: false }); }
  if (answer.human === true || !lines.size) return pass('적어 두신 값표만으로는 값이 하나로 정해지지 않습니다.');

  // 셈하기 전에 AI가 고른 것마다 손님 글과 값표에서 근거를 찾는다. sums는 고른 개수로 만들 수 있는 합이다
  const picked = [...rules].map(([n, times]) => ({ ...rule(n), times })).filter(r => !r.always), counts = [...lines.values()], units = counts.reduce((a, b) => a + b, 0), sums = new Set([0]);
  for (const c of counts) for (const s of [...sums]) if (sums.size < 2000) sums.add(s + c);
  const all = { table, lines, rules, rows, picked, counts, units, sums, said, heard: hearing(table, said), text };
  for (const [n, count] of lines) { const why = unsure(line(n), count, all); if (why) return pass(why); }
  const lost = doubled(all) || leftOut(all);
  if (lost) return pass(lost);
  const adds = [], rates = [];
  for (const r of picked) {
    const why = unsureRule(r, all) || (adds.some(x => again(x, r)) ? `「${short(r.words)}」이 값표에 두 번 적혀 있어 한 번만 더하는지 확인해 주세요.` : '');
    if (why) return pass(why);
    if (ADDS.includes(r.effect)) (r.effect === PLUS || r.effect === MINUS ? rates : adds).push(r);
  }

  // 배송비처럼 합계로 갈리는 돈은 물건값을 모두 더한 뒤에 본다
  const goods = rows.reduce((a, r) => a + r.sum, 0), sub = goods + adds.filter(r => !SHIP.test(r.words) && !('under' in r) && !('over' in r)).reduce((a, r) => a + r.amount * r.times, 0), gift = table.rules.find(r => r.free && r.over && sub >= r.over && SHIP.test(r.words));
  const gated = r => 'under' in r || 'over' in r, idle = r => ('under' in r && sub >= r.under) || ('over' in r && sub < r.over), ships = table.rules.filter(r => ADDS.includes(r.effect) && SHIP.test(r.words) && !idle(r)), sent = SEND.test(text);
  if (ships.some(r => !/착불/.test(r.words)) && !gift) {
    if (ships.some(r => rules.has(r.n)) ? !sent && !seen.includes(HOME) : sent && !SELF.test(text)) return pass('배송비를 더하는지 확인해 주세요.');
  }
  // 손님이 사는 층은 주소와 함께 가려져 AI가 보지 못한다. 층이나 계단에 붙는 돈이 값표에 있으면 더하는지 여쭌다
  const floor = Number(/(\d+)\s*층/.exec(seen) ? 0 : /(\d+)\s*층/.exec(text)?.[1] || 0);
  if (floor > 1 && table.rules.some(r => ADDS.includes(r.effect) && !rules.has(r.n) && /층(?!고)|계단|사다리|엘리베이터|엘베|승강기/.test(r.words) && floor >= Number(/(\d+)\s*층\s*(?:이상|부터)/.exec(r.words)?.[1] || 2))) return pass('손님이 사는 층에 따라 더하는 돈이 있는지 확인해 주세요.');
  // 합계나 수량으로 갈리는 할인과 할증은 AI가 빠뜨렸는지 여기서 안다. 배송비와 출장비는 하나만 받고, 손님이 말한 곳의 것이어야 한다
  const missed = table.rules.find(r => ADDS.includes(r.effect) && !rules.has(r.n) && !r.always && !SHIP.test(r.words) && (gated(r) ? !idle(r) : (r.min || r.max) && fits(r, [units, said.most])));
  if (missed) return pass(`「${short(missed.words)}」에 드는지 확인해 주세요.`);
  if (picked.some((r, i) => r.fee && picked.slice(i + 1).some(x => x.fee === r.fee))) return pass('배송비나 출장비를 두 번 더하는지 확인해 주세요.');
  const far = table.rules.find(r => r.fee && !rules.has(r.n) && (r.fee === 'trip' || (sent && !SELF.test(text))) && r.words.match(PLACE)?.some(p => text.includes(p)));
  if (far) return pass(`「${short(far.words)}」에 드는지 확인해 주세요.`);
  for (const r of adds) {
    if (idle(r)) continue;
    if (gift && SHIP.test(r.words)) { if (!rules.has(gift.n)) return pass(`「${short(gift.words)}」에 드는지 확인해 주세요.`); continue; }
    rows.push({ text: r.words, won: r.amount, count: r.times, sum: r.amount * r.times, fee: true });
  }
  // 「10만원 이상 구매 시 10% 할인」은 합계가 그만큼일 때만 셈한다
  const due = rates.filter(r => !idle(r));
  if (due.length > 1 || (due.length && rows.length > 1 && ((!gated(due[0]) && !/합계|총|전체|결제|모든/.test(due[0].words)) || rows.some(r => r.fee && SHIP.test(r.text))))) return pass(`「${short(due[0].words)}」을 어디까지 셈하는지 값표에 적혀 있지 않습니다.`);
  const taxed = [...lines.keys()].filter(n => line(n).taxed).length, vat = table.rules.find(r => r.always);
  if (taxed && !vat && (taxed < lines.size || rows.length > lines.size)) return pass('부가세를 어디까지 더하는지 값표에 적혀 있지 않습니다.');
  const sum = () => rows.reduce((a, r) => a + r.sum, 0), rate = (words, by) => { const won = Math.round(sum() * by / 100); rows.push({ text: words, won, count: 1, sum: won, fee: true }); };
  for (const r of due) rate(r.words, r.effect === MINUS ? -r.amount : r.amount);
  if (vat || taxed) rate('부가세 10%', vat ? vat.amount : 10);

  // 손님이 「5만원이죠?」처럼 금액을 말했는데 고른 값에도 총액에도 없으면 서로 달리 알고 있거나 예산을 말한 것이다
  const won = sum(), known = new Set([won, goods, ...rows.flatMap(r => [Math.abs(r.won), Math.abs(r.sum)]), ...table.rules.flatMap(r => [r.under, r.over])]);
  const aside = m => ELSEWHERE.test(text.slice(Math.max(0, m.start - 30), m.start)) && !HAGGLE.test(text.slice(m.end, m.end + 40));
  if (moneys(text).some(m => /[만원]/.test(text.slice(m.start, m.end)) && !known.has(m.won) && !aside(m))) return pass('손님이 말한 금액과 셈한 값이 다릅니다.');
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
  if (!table.lines.length || table.rows.length > LIMITS.rows) return note;
  // 글이 잘린 채 가면 빠뜨린 물건이 있어도 모른다. 가린 글이 길어졌으면 보내지 않는다
  const doc = maskSaid(said);
  if (!doc || doc.length > LIMITS.said) return note;
  let got;
  try { got = await send({ store: maskSaid(canon.oneLiner).slice(0, LIMITS.store) || '작은 가게', rows: table.rows, doc }, { signal }); } catch { return note; }
  return got?.ok === true && isObj(got.answer) ? noteWith(note, total(table, got.answer, said)) : note;
}

module.exports = { tableOf, maskSaid, numbersIn, total, noteWith, readAsk, EFFECTS, LIMITS };
