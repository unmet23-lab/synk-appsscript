'use strict';

/* 가격표에 적어 두신 더 받는 값(2026-12-26). 가게마다 다르게 적으신다: 「레터링 3,000원」, 「토퍼 +3천원」, 「추가 옵션: 토퍼 3,000원, 레터링 2,000원」, 「레터링 5자까지 무료, 이후 3,000원」, 「각인 추가비 별도」.
   못 읽고 지나가면 그 값을 뺀 견적이 서고, 잘못 읽으면 틀린 값을 더한 견적이 선다. 그래서 셋을 지킨다.
   하나, 더하는 값은 조건 없이 하나로 정해진 것뿐이다. 「3,000원~5,000원」, 「3,000원 이상」처럼 하나가 아니거나 모르는 말이 붙었으면 얼마인지 모른다고 둔다(price가 null). 손님이 그것을 부탁하시면 견적을 비운다.
   둘, 상품인지 더 받는 값인지 또렷하지 않은 줄은 이름만 남긴다(strays). 손님이 그 이름을 부르셔도 견적을 비운다(solio-reply-sure.cjs).
   셋, 상품을 읽는 자리(solio-order-shop.cjs)가 이것을 상품으로 세지 않게, 알아들은 것은 「토퍼 추가금 3,000원」 한 꼴로 맞춘 가격표를 돌려준다(plused). 값은 그 글을 다시 풀지 않고 여기서 만든 표에서 본다(feeOf) */
const { priceRows } = require('./solio-order-shop.cjs');
const { cakeShop } = require('./solio-cake-inquiry.cjs');
const { THING, SOME } = require('./solio-studio-counts.cjs');

/* 「케익」과 「케잌」은 「케이크」다. 손님 글과 가격표를 모두 이 꼴로 바꾸어 맞춰 본다 */
const mend = s => String(s || '').normalize('NFKC').replace(/케[익잌읶]크?/g, '케이크'), flat = s => mend(s).replace(/\s/g, '').toLowerCase();
const esc = c => c.replace(/[\\^$.*+?()[\]{}|/]/, '\\$&'), spaced = name => [...flat(name)].map(esc).join('\\s*');

/* ── 값 ── 「3,000원」, 「3천500원」, 「1만 5,000원」, 「만 오천원」, 「+3000」. 「원」이 없으면 만이나 천이 붙었거나 쉼표를 찍은 수, 조각의 끝에 적은 네 자리 넘는 수만 값이다. 「10자」, 「2단」, 「5x7」의 수는 값이 아니다 */
const KO = '일이삼사오육칠팔구', DIGIT = `(?:\\d|[${KO}])`, AMOUNT = '\\d{1,3}(?:,\\d{3})+|\\d+';
const WON = new RegExp(`([+] ?)?(?:₩ ?)?(?:(?<![\\d.,])(?:(${AMOUNT})(?:\\.(\\d))? ?만(?: ?(\\d) ?천)?(?: ?(\\d) ?백)?(?: ?(\\d,\\d{3}|\\d{3,4})(?!\\d))?(?: ?원)?(?!\\s*(?:개|장|명|부|매))|(\\d) ?천(?: ?(\\d) ?백)?(?: ?(\\d{3})(?!\\d))?(?: ?원)?(?!\\s*(?:개|장|명|부|매))|(${AMOUNT}) ?원|(\\d{1,3}(?:,\\d{3})+)(?!\\s*(?:개|장|명|부|매|자))|(\\d{4,6})(?= ?(?:추가|별도)?[ ).]*$))|(?<![가-힣])(?:([${KO}]?십?[${KO}]?)만)?(?: ?([${KO}]?)천)?(?: ?([${KO}]?)백)? ?원(?![가-힣]))`, 'g');
const num = s => Number(String(s || '0').replace(/,/g, '')), ko = s => (s ? KO.indexOf(s) + 1 : 1);
const tens = s => { const m = new RegExp(`^([${KO}])?(십)?([${KO}])?$`).exec(s || ''); return !s ? 1 : m[2] ? ko(m[1]) * 10 + (m[3] ? ko(m[3]) : 0) : ko(m[1] || m[3]); };
function moneyIn(text) {
  return [...text.matchAll(WON)].map(m => {
    const [all, plus, man, tenth, chun, baek, more, chun1, baek1, rest, won, comma, bare, koMan, koChun, koBaek] = m;
    const n = man ? num(man) * 1e4 + num(tenth) * 1e3 + num(chun) * 1e3 + num(baek) * 100 + num(more) : chun1 ? num(chun1) * 1e3 + num(baek1) * 100 + num(rest) : won || comma || bare ? num(won || comma || bare)
      : (koMan === undefined ? 0 : tens(koMan) * 1e4) + (koChun === undefined ? 0 : ko(koChun) * 1e3) + (koBaek === undefined ? 0 : ko(koBaek) * 100);
    return { at: m.index, end: m.index + all.length, won: n, plus: !!plus, bare: !!bare };
  }).filter(x => x.won > 0 || /0 ?원$/.test(text.slice(x.at, x.end)));
}

/* ── 조각에 붙은 말 ── 이름과 값 말고 적힌 말에서 뜻을 읽는다. 다 읽고도 남는 말이 있으면(odd) 어떤 조건인지 모르는 것이다.
   per는 세는 말(「1개당」), free는 몇 자까지 받지 않는지, from과 to는 그 값을 받는 글자 수의 처음과 끝, after는 앞에 적은 글자 수를 넘으면 받는다는 말이다 */
const COUNTERS = `(?:${[...THING, ...SOME].join('|')})`, PER_WHAT = `(?:${COUNTERS}|인분?|명|분|회|번|시간|박|일|면)`, ONE = '(?:1|한) ?', LETTERS = '(?:글자|자(?![가-힣]*(?:수|개|명)))';
const WHEN_SO = '(?:(?: ?(?:할|될|하는|되는|하실))? ?(?:시|경우|때))?(?:에?는|에|부터)?', EXTRA = '추가 ?(?:금액?|비용?|요금|시|가능|선택|구매 ?시|주문 ?시|신청 ?시)?', PRICE_WORD = '가격|금액|단가|비용|요금|(?<![가-힣])값';
const PHRASES = {
  space: /(?:공백|띄어쓰기) ?(포함|제외|미포함|빼고)/g,
  letterEach: new RegExp(`${ONE}?${LETTERS} ?(?:당|마다|에(?![가-힣]))|(?<!\\d)${LETTERS} ?추가 ?시?(?: ?마다)?`, 'g'),
  free: new RegExp(`(?:기본 ?)?(?:최대 ?)?(\\d{1,2}) ?${LETTERS} ?(?:까지|이내|이하)?(?:는|은|만)? ?(?:기본 ?)?무료|(?:기본 ?)?무료 ?\\( ?(?:최대 ?)?(\\d{1,2}) ?${LETTERS} ?(?:까지|이내|이하)? ?\\)`, 'g'),
  over: new RegExp(`(?<!\\d)(\\d{1,2}) ?${LETTERS}(?:를|을|가)? ?(?:(초과|넘[가-힣]*|이후)|이상|부터)${WHEN_SO}`, 'g'),
  after: new RegExp(`(?:그 ?)?(?:이후|초과|넘[으을는][가-힣]*|(?<=그 ?)이상)${WHEN_SO}`, 'g'),
  max: new RegExp(`(?:최대|[~∼]) ?(\\d{1,2}) ?${LETTERS}(?: ?(?:까지|이내|이하))?|(?<!\\d)(\\d{1,2}) ?${LETTERS} ?(?:까지|이내|이하|기준|한정|내(?![가-힣]))?`, 'g'),
  per: new RegExp(`(?:${ONE})?${PER_WHAT} ?(?:당|마다|기준|씩)(?![가-힣])|(?<![\\d.,])${ONE}${PER_WHAT}(?![가-힣])|/ ?(?:1 ?)?${PER_WHAT}(?![가-힣])`, 'g'),
};
const VAGUE = /[~∼%]|(?<!\d )- ?\d|부터|이상|이하|미만|초과|최소|최대|또는|혹은|에서|내외|정도|안팎|전후|대략|보통|기본|무료|할인|(?<![가-힣])약(?![가-힣])|원대|상이|다름|달라/;
const MARK = new RegExp(`${EXTRA}|별도|유료|옵션|선택 ?(?:시|사항)?|원하(?:시면|실 ?(?:때|경우))|(?:넣으|하|추가하)시면|(?:신청|요청) ?시`, 'g');
const PLAIN = new RegExp(`(?:(?:환불|취소|교환|변경|반품) ?(?:및|과|와|[/,·])? ?)+(?:불가(?:능)?|안 ?(?:됨|됩니다|돼요|되요))(?:합니다|해요)?|(?:부가(?:가치)?세|vat|세금) ?포함|(?:${PRICE_WORD})[은는이가]?|(?:됩|입|받습|있습|드립)니다|이?에요|예요|있(?:음|어요)|(?:${PRICE_WORD}|추가)[은는이가]|발생(?:합니다|함|해요|됩니다)?|가능(?:합니다|해요)?|돼요|더(?![가-힣])|씩(?![가-힣])|각각?(?![가-힣])|(?<![가-힣])[은는이가](?![가-힣])`, 'gi');
/* 하지 않는다는 말. 「추가금 없음」은 받지 않는다는 말이고, 「10자 초과 불가」는 열 자까지 한다는 말이라 따로 본다 */
const CANT = '(?:불가(?:능)?|미제공|없(?:음|어요|습니다)|(?:제공 ?)?(?:안 ?(?:함|합니다|해요|해 ?드|됨|됩니다|돼요|되요|받)|못 ?(?:함|합니다|해요|해 ?드|받)|(?:하|되|받|드리)지 ?(?:않|못)|해 ?드리지 ?(?:않|못)))', CANNOT = new RegExp(`${CANT}|^ *[x×✕] *$`, 'i');
const INK_WORD = /레터링|문구|글씨|글자|작업비?|서비스|작성|제작비?|(?:케이크 ?)?위|한 ?줄|[1한] ?줄/g;
function judge(text, ink) {
  const got = { mark: false, per: '', free: null, from: null, to: null, after: false, space: null, tongue: '', vague: false, odd: false, letterEach: false, cant: false };
  let t = ` ${text} `;
  const take = (re, use = () => {}) => { t = t.replace(re, (...m) => { use(m); return ' '; }); };
  take(PHRASES.space, m => { got.space = m[1] === '포함'; });
  take(PHRASES.letterEach, () => { got.letterEach = true; });
  take(PHRASES.free, m => { got.free = Number(m[1] || m[2]); });
  take(PHRASES.over, m => { got.from = Number(m[1]) + (m[2] ? 1 : 0); });
  if (ink && got.from === null) take(PHRASES.after, () => { got.after = true; });
  take(PHRASES.max, m => { got.to = Number(m[1] || m[2]); });
  take(PHRASES.per, m => { if (got.per && got.per !== m[0].trim()) got.odd = true; got.per = m[0].trim().replace(/^\/ ?/, '').replace(/ ?씩$/, '당'); });
  // 「레터링 기본 무료, 10자 초과 시 3,000원」
  const none = () => { got.free ??= Infinity; };
  if (ink && !/\d/.test(t)) take(/(?:추가 ?(?:금액?|비용?|요금)?|(?:별도 ?)?(?:비용|요금))[은는이가]? ?없(?:음|습니다|어요)/g, none);
  if (ink) take(/[미불]포함/g, () => { got.mark = true; });
  got.cant = got.free === null && got.from === null && got.to === null && CANNOT.test(t);
  if (ink && !got.cant && !/\d/.test(t)) take(/(?:기본 ?)?(?:무료|포함|제공)(?: ?(?:무료|포함|제공|서비스))?/g, none);
  got.vague = VAGUE.test(t);
  take(MARK, () => { got.mark = true; });
  take(PLAIN);
  if (ink) { take(INK_WORD); take(/한글|국문/g, () => { got.tongue += 'ko'; }); take(/영문|영어/g, () => { got.tongue += 'en'; }); }
  got.odd ||= /[가-힣a-z\d%]/i.test(t);
  return got;
}

/* ── 줄을 조각으로 ── 한 줄에 여럿을 이어 적으신다: 「토퍼 3,000원, 레터링 2,000원」, 「레터링 +3,000원 / 토퍼 +5,000원」, 「* 토퍼 +3,000원 * 레터링 +2,000원」. 괄호 안과 수 안의 쉼표, 「3,000원/개」에서는 나누지 않는다 */
const BULLET = '[-*•·▪ᆞ・‣○●■□★☆✓✔※▶▷◆◇→]', HEAD = new RegExp(`^(?:(?:${BULLET}|\\d{1,2}(?:\\)|\\.(?=[\\s가-힣])))\\s*)+`);
const ADDS = '(?:(?:추가|선택|유료|별도) ?(?:옵션|사항|상품|품목|구성|금액?|비용?|요금)?|옵션)', LEAD = new RegExp(`^(?:[[<(【] ?${ADDS} ?[\\]>)】]|${ADDS} ?[:)]|추가 ?(?:옵션|사항|상품|품목|구성|금액?|비용?|요금)?(?= )|[+](?= ?[가-힣a-z])) ?`, 'i'), TITLE = new RegExp(`^[[<(【]? ?${ADDS} ?[\\]>)】]? ?:?$`);
const DOT = new RegExp(BULLET), SLASH_PER = new RegExp(`^ ?(?:1 ?)?${PER_WHAT} ?(?:$|[/|,、(])`);
function piecesOf(line) {
  const out = [];
  let depth = 0, from = 0;
  const push = (to, next) => { out.push({ text: line.slice(from, to), gap: line.slice(to, next) }); from = next; };
  for (let i = 0; i < line.length; i++) {
    const c = line[i], rest = line.slice(i + 1);
    if ('([【'.includes(c)) depth++;
    else if (')]】'.includes(c)) depth = Math.max(0, depth - 1);
    if (depth) continue;
    if (c === ',' ? !(/\d/.test(line[i - 1] || '') && /^\d{3}(?!\d)/.test(rest)) : c === '/' ? !SLASH_PER.test(rest) && !(/\d/.test(line[i - 1] || '') && /^\d/.test(rest)) : '|、·•'.includes(c)) push(i, i + 1);
    else if (/\s/.test(line[i - 1] || '') && DOT.test(c) && c !== '-' && /^\s*[가-힣a-z]/i.test(rest) && from < i) push(i, i + 1);
  }
  push(line.length, line.length);
  // 「토퍼 +3,000원 레터링 +2,000원」처럼 빈칸으로만 이은 것. 값마다 앞에 이름이 있을 때만 나눈다
  return out.flatMap(({ text, gap }) => {
    const cash = moneyIn(text), cuts = cash.slice(0, -1).map((x, i) => { const between = text.slice(x.end, cash[i + 1].at), m = /^(?: ?(?:추가|별도|씩|\([^()]*\)))* (?=[가-힣a-z])/i.exec(between); return m && !judge(between.slice(m[0].length), true).vague && /[가-힣a-z]/i.test(nameIn(between.slice(m[0].length)).name) ? x.end + m[0].length : 0; });
    if (!cuts.length || !cuts.every(Boolean)) return [{ text, gap }];
    return [0, ...cuts].map((at, i, all) => ({ text: text.slice(at, all[i + 1] ?? text.length), gap: i === cuts.length ? gap : ' ' }));
  });
}
/* 조각의 앞에서 이름을 떼어 낸다. 이름은 조건이나 값에 대한 말이 나오기 전까지다. 「토퍼는 3,000원」의 는은 이름이 아니다 */
const ASIDE = new RegExp(`(?<=[가-힣a-z)]) ?(?:${CANT}|(?<=[가-힣)] ?)[x×✕](?![a-z가-힣\\d])|[미불]포함|[[(:=~∼\\d₩+]|[-–—](?= ?\\d| )|${EXTRA}|별도|유료|옵션|선택(?= ?(?:시|사항|가능|\\())|원하(?:시면|실)|(?:넣으|하|추가하)시면|(?:신청|요청) ?시|최소|최대|대략|(?<= )약 |(?<= )(?:기본|보통|각각?|${ONE}${PER_WHAT}|${PER_WHAT} ?(?:당|마다))(?![가-힣])|무료|가능|${PRICE_WORD}|이후|초과|문의|상담|협의|발생|있음)`, 'i');
const closed = c => { const n = c.charCodeAt(0) - 0xAC00; return n >= 0 && n < 11172 && n % 28 > 0; };
/* 「레터링 작업비」, 「문구 작성」, 「포장비」의 이름은 레터링, 문구, 포장이다 */
const LETTERED = /\d ?(?:글자|자(?![가-힣]*(?:수|개|명)))/, TAIL = /(?<=레터링|문구|글씨|포장)(?: ?(?:작업비?|서비스|작성비?|제작비?|비|값))+$/, NAMELESS = /^ ?(?:\d|이후|초과|그 ?이상|기본(?! (?!무료|제공|포함|서비스|요금|금액|가격|비용|글자|문구|레터링|글씨)[가-힣]{2})|최대|최소|무료|[~∼+(])/, GOES_ON = /^ ?(?:\d{1,2} ?(?:글자|자(?=[ ,()]|까지|부터|이상|이하|이내|초과|넘|당|$))|\d+ ?(?:개|장|벌|명|인) ?(?:이상|부터|초과|까지|이하|째)|이후|초과|그 ?이상|기본|최대|최소|무료|[~∼+(]|추가 ?시)/;
function nameIn(head) {
  if (NAMELESS.test(head)) return { name: '', topical: false, aside: head };
  const at = ASIDE.exec(head)?.index ?? head.length, said = head.slice(0, at).trim().replace(TAIL, ''), topic = /^(.*[가-힣])([은는])$/.exec(said), topical = !!topic && closed(topic[1].at(-1)) === (topic[2] === '은') && (topic[1].length > 1 || /^[초컵]$/.test(topic[1]));
  return { name: topical ? topic[1].trim() : said, topical, aside: head.slice(at) };
}

/* ── 더 받는 값인지 ──
   추가나 별도, 더하기 표시가 있으면 그렇다. 레터링은 케이크 가게에서 케이크 값보다 훨씬 쌀 때(「레터링 45,000원」은 레터링 케이크다), 포장은 포장해 드리는 일을 파는 가게가 아닐 때 표시가 없어도 그렇다.
   요일이나 사람, 시간에 따라 더 받는 값과 상품 이름에 든 말, 본디 하는 일(WORK)은 「추가금」이라고 또렷이 적으셨을 때만 그렇다. 「보정 추가 1장 10,000원」, 「시안 추가 30,000원」은 그 일을 한 번 더 하는 값이라, 「보정도 해 주세요」만으로는 더하자는 말씀인지 모른다 */
const WORK = /^(?:보정|리터치|시안|수정|편집|교정|교열|감수|첨삭|피드백|인화|촬영|수업|레슨|클래스|강의|시술|상담|컷|커트|페이지|번역|통역)$/;
const NOT_FEE = /추가|인원|사람|시간|주말|평일|요일|휴일|명절|연휴|성수기|시즌|^[소중대특상하]$/, WHEN = /야간|심야|새벽|이른|급행|급건|긴급|당일|특급|빠른|크리스마스|성탄|연말|연초/, APART_NOT = /[비세료값]$|vat|주문|예약|단체|대량|수량|상담|주차|견적|기타|그 ?외|이외|포함|문의|가격|할인|결제|방문/i;
const INK = /^(?:케이크 ?)?(?:레터링|문구|글씨)(?: ?(?:레터링|문구|글씨))?$/, INKED = /레터링|문구|글씨|글자/, WRAPPED = /^(?:(?:선물|개별|낱개|고급|보자기|리본|박스|상자|진공) ?(?:용 ?)?(?:(?:박스|상자) ?)?)포장(?: ?[소중대특]형?)?$/, SENDS = /배달|배송|택배|퀵/;
const DINES = /식당|음식|분식|도시락|반찬|밀키트|케이터링|뷔페|한식|중식|일식|양식|고기|정육|치킨|족발|보쌈|국밥|초밥|샐러드|피자|떡볶이|죽집|찜닭|카페|커피/, NAME = /^[가-힣a-z][가-힣a-z ]{0,19}$/i, PLAIN_NAME = /^(?!.*(?:포함|가능|무료|제공|안내|필수|불가|니다|세요|어요|해요)$)[가-힣a-z][가-힣a-z ]{0,11}$/i;
const unitIn = per => per.replace(/^(?:1|한) ?/, '').replace(/ ?(?:당|마다|기준)$/, ''), byOf = per => { const unit = unitIn(per); return !unit || /^[건곳팀]$/.test(unit) ? '' : /[회번]/.test(unit) ? 'once' : /^(?:인분?|명|분)$/.test(unit) ? 'head' : /^(?:시간|[박일면])$/.test(unit) ? 'span' : 'each'; };
const RULE = /^(?:영업시간|휴무일|최소 준비시간|시간당 제작 한도|하루 제작 한도|별칭)\s*:/, linesOf = s => String(s || '').replace(/[①-⑳❶-❿](?!\s*(?:호|인|개|판|단|번|층))\s*/g, '\n').split(/[;\n]/);

/* 조각 하나를 읽는다. won은 하나로 정해진 값이고 모르면 null이다. opt는 이름 앞에 「옵션」이나 「선택」을 적으셨는지, mark는 더 받는 값이라는 표시가 있는지다. 값 뒤의 표시는 「토퍼 3,000원 추가」처럼 그 말뿐일 때만 본다(「가족사진 250,000원 (액자 별도)」의 별도는 액자를 두고 하신 말이다) */
function readPiece(text, lead) {
  const own = LEAD.exec(text)?.[0] || '', whole = text.slice(own.length).trim(), opt = own ? '' : /^(?:옵션|선택) (?=[가-힣]{2})/.exec(whole)?.[0] || '', s = whole.slice(opt.length), cash = s.length > 200 ? [] : moneyIn(s), head = cash.length ? s.slice(0, cash[0].at) : s, { name, topical, aside } = s.length > 200 ? { name: '', topical: false, aside: '' } : nameIn(head);
  const ink = INK.test(name), loose = ink || !name, tail = cash.length ? [...cash.slice(0, -1).map((x, i) => s.slice(x.end, cash[i + 1].at)), s.slice(cash.at(-1).end)].join(' ') : '', got = judge(`${aside} ${tail}`, loose), after = judge(tail, loose);
  const won = cash.length === 1 && !got.vague && !got.odd && !got.letterEach ? cash[0].won : null;
  return { text, name, topical, ink, cash, got, won, opt: !!opt, explicit: /추가 ?금(?!액)/.test(aside) || !!cash.length && /^추가 ?금/.test(own), mark: !!own || lead || !!cash[0]?.plus || judge(aside, loose).mark || cash.length === 1 && after.mark && !after.odd };
}
/* 「젤네일은 50,000원; 연장은 1개당 5,000원」. 상품 칸에 적으신 이름 바로 뒤의 은, 는은 이름이 아니다. 그대로 두면 손님이 「연장 2개요」라고 하셔도 그 값을 찾지 못하고, 답장에도 「젤네일은 가능합니다」라고 적힌다 */
const STARTS = `(?<=^|[;,/|\\n]\\s?|${BULLET}\\s?|\\d[.)]\\s?)`;
function untopic(canon, text) {
  const names = [...new Set(String(canon.products || '').normalize('NFKC').split(/[,、/;\n]/).map(s => s.replace(/\s/g, '')))].filter(s => s.length > 1 && s.length < 30 && /[가-힣]$/.test(s)).sort((a, b) => b.length - a.length);
  return names.length ? String(text || '').replace(new RegExp(`${STARTS}(${names.map(s => [...s].map(esc).join('\\s*')).join('|')})([은는])(?=\\s)`, 'gi'), (all, name, tail) => (closed(name.at(-1)) === (tail === '은') ? name : all)) : text;
}
/* 가게 자료를 읽어 { fees 더 받는 값들, typed 맞춰 적은 글, rows 상품으로 남는 등록 품목 }을 만든다 */
function build(canon) {
  const given = canon.priceList, cake = cakeShop(canon), industry = canon.industry || '', wraps = !/포장/.test(industry), listed = flat(canon.products), read = [];
  let section = false;
  const own = given ? given.typed : canon.pricing, typed = untopic(canon, own);
  for (const raw of linesOf(typed)) {
    const line = raw.normalize('NFKC').replace(/\s+/g, ' ').trim(), bare = line.replace(HEAD, '');
    if (!line || line.length > 3000 || RULE.test(line)) { read.push({ raw, pieces: null }); continue; }
    if (TITLE.test(bare)) { section = true; read.push({ raw, pieces: null }); continue; }
    const lead = LEAD.exec(bare)?.[0] || '', pieces = piecesOf(bare).map((x, i) => ({ ...x, ...readPiece(x.text.trim().replace(HEAD, ''), !!lead && i > 0) }));
    if (!pieces.some(x => x.cash.length)) section = false;
    for (const x of pieces) x.under = section;
    read.push({ raw, pieces });
  }
  const rows = (given?.rows || []).map(row => ({ row, piece: { gap: '', ...readPiece(`${row.item.normalize('NFKC').replace(/\s+/g, ' ').trim()} ${row.price}원`, false) } }));
  // 파는 것들. 표시 없이 값이 하나인 조각이다
  const all = [...read.flatMap(x => x.pieces || []), ...rows.map(x => x.piece)], goods = all.filter(x => x.cash.length && !x.mark && !x.ink && x.name).map(x => ({ piece: x, name: flat(x.text.slice(0, x.text.search(/\d{1,3}(?:,\d{3})+|\d+ ?(?:원|만|천)|$/))) || flat(x.name), words: x.name.split(' ').map(flat), price: x.cash[0].won }));
  const cakes = goods.filter(x => /케이크|\d호|\d단/.test(x.name)), dear = (won, list) => list.every(x => x.price >= won * 1.5);
  const onLetters = ({ got }) => got.free !== null || got.from !== null || got.to !== null || got.after;
  const like = (x, name) => goods.some(g => g.piece !== x && (flat(name).length > 1 ? g.name.includes(flat(name)) : g.words.includes(flat(name))));
  const kind = x => {
    const { name, got, cash, won } = x, priced = cash.length > 0;
    if (!name || !NAME.test(name)) return '';
    // 값을 적지 않은 줄: 「토퍼 추가비 별도」, 「레터링 추가 비용 있음」, 「레터링 금액 문의」, 「레터링 10자까지 무료」, 「레터링 불가」
    if (!priced) {
      if (cake && x.ink && got.cant) return 'none';
      if (cake && x.ink && (got.free !== null && !got.vague || onLetters(x) || /별도|유료|추가|발생|[미불]포함|(?:금액|가격|비용|요금).*(?:문의|상담|협의|있)/.test(x.text))) return 'ink';
      return /별도|유료|추가 ?(?:금액?|비용?|요금)|추가 ?(?:문의|상담|협의)/.test(x.text.slice(name.length)) && !APART_NOT.test(name) && !SENDS.test(name) && !/추가/.test(name) && !like(x, name) ? 'fee' : '';
    }
    if (cake && /^글자(?: ?수)?$/.test(name)) return 'ink';
    if (cake && x.ink) return x.mark || (won ?? cash.at(-1).won) <= 10000 && dear(won ?? cash.at(-1).won, cakes.length ? cakes : goods.filter(g => g.piece !== x)) && !(/레터링(?:케이크|떡|쿠키|도시락|풍선|꽃)/.test(listed) && !goods.some(g => /레터링/.test(g.name))) ? 'ink' : '';
    if (wraps && (WRAPPED.test(name) || name === '포장' && !DINES.test(industry))) return 'fee';
    if (SENDS.test(name)) return x.mark && !x.explicit && won ? 'way' : x.explicit ? 'fee' : '';
    if (x.explicit) return 'fee';
    const fine = !NOT_FEE.test(name) && !WORK.test(name) && !like(x, name) && !(WHEN.test(name) && won === null);
    // 「[추가 옵션]」 아래에 줄마다 적으신 것과 「옵션 토퍼 3,000원」은 상품 칸에 없고 상품보다 훨씬 쌀 때만 그렇게 본다. 「옵션 촬영 200,000원」은 상품일 수 있다
    const main = goods.filter(g => !g.piece.under && !g.piece.opt);
    if (fine && (x.mark || (x.under || x.opt) && won && !listed.includes(flat(name)) && main.length && dear(won, main))) return 'fee';
    // 케이크에 꽂는 초는 상품으로 읽히지 않는 한 글자다(「초 500원」)
    if (fine && name === '초') return won && !cash[0].bare && goods.length > 1 && dear(won, goods.filter(g => g.piece !== x)) ? 'fee' : 'unsure';
    // 「토퍼는 3,000원」. 더 받는 값인지 또렷하지 않으면 값을 모르는 것으로 둔다
    return fine && !listed.includes(flat(name)) && x.topical && goods.length > 1 && dear(cash.at(-1).won, goods.filter(g => g.piece !== x)) ? 'unsure' : '';
  };
  const fees = [], add = (x, more) => { const fee = { raw: x.name, label: x.name.replace(/ ?& ?/g, ' '), per: '', by: '', unit: '', space: null, tongue: '', tiers: [], known: false, kept: false, ...more }; fees.push(fee); return fee; };
  /* 그 조각이 받는 값. 글자 수를 적으셨으면 그 구간의 값이다. 적으신 조건은 하나도 버리지 않는다. 몇 자부터인지 알 수 없으면 값을 모르는 것이다(null). end는 앞에 적으신 구간의 끝이다(「5자까지 무료」의 5) */
  const tiersOf = (x, last) => {
    const { got, won, cash } = x, top = got.to ?? (!cash.length && got.from !== null ? got.from - 1 : Infinity), free = got.free === null ? null : cash.length ? got.free : Math.min(got.free, top), end = free !== null && free !== Infinity ? free : last?.end ?? null, out = free === null ? [] : [{ from: 0, to: free, won: 0 }];
    if (!cash.length) return out.length ? out : null;
    if (won === null || cash.length > 1 || got.after && got.from === null && end === null || last && !onLetters(x)) return null;
    const from = got.from ?? (end === null ? 0 : end + 1);
    return top < from ? null : [...out, { from, to: top, won }];
  };
  // 글자 수를 적지 않은 무료는 값을 받기 시작하는 글자 앞까지다: 「기본 무료, 10자 초과 시 3,000원」의 무료는 10자까지다
  const endOf = tiers => tiers.findLast(t => t.to !== Infinity)?.to ?? null;
  const put = (x, how) => {
    const ink = how === 'ink' || how === 'none', tiers = how === 'unsure' || how === 'none' || !x.ink && ink || !ink && onLetters(x) ? null : tiersOf(x, null);
    // 글자 하나마다 받는 값은 다른 조건 없이 그것만 적으셨을 때만 손님께 적는다. 「5자까지 무료 이후 1자당 500원」을 「1글자당 500원」이라고만 적으면 틀린 말이 된다
    return add(x, { label: ink ? '레터링' : x.name, per: x.got.letterEach ? '글자당' : x.got.per, by: byOf(x.got.per), unit: unitIn(x.got.per), space: x.got.space, tongue: x.got.tongue, tiers: tiers || [], known: !!tiers, ink, none: how === 'none', end: endOf(tiers || []), letter: ink && x.got.letterEach && x.cash.length === 1 && !x.got.vague && !x.got.odd && !onLetters(x) ? x.cash[0].won : 0 });
  };
  /* 줄마다 맞춰 적는다. 알아들은 것은 따로 줄을 내고, 나머지는 적으신 이음표까지 그대로 남긴다 */
  const write = fee => (fee.known && fee.tiers.length === 1 && fee.tiers[0].from === 0 && fee.tiers[0].to === Infinity ? fee.tiers[0].won ? `${fee.label} 추가금 ${fee.tiers[0].won.toLocaleString('ko-KR')}원` : `${fee.label} 추가금 무료` : `${fee.label} 추가금 별도`);
  let changed = typed !== own, last = null;
  /* 이름 없이 조건으로 이어 적으신 조각(「초과 시 3,000원」, 「6자부터 3,000원」, 「최대 10자」)은 앞의 것에 붙은 말이다. 문구가 아니면 그 값을 모르게 된 것이다 */
  const joins = x => {
    const { got } = x, more = last.ink && last.known ? x.cash.length || got.free !== null ? tiersOf(x, last) : [] : null, cap = x.cash.length || got.free !== null ? Infinity : got.from !== null ? got.from - 1 : got.to ?? (got.after && last.end === null ? 0 : Infinity);
    last.letter = 0;
    if (!more || !cap) { last.known = false; return; }
    // 「레터링 3,000원, 5자까지 무료」의 3,000원은 여섯 자부터다
    if (!x.cash.length && more.length) last.tiers = last.tiers.map(t => (t.won && t.from <= more[0].to ? { ...t, from: more[0].to + 1 } : t));
    last.tiers = settled([...last.tiers, ...more]).filter(t => t.from <= cap).map(t => ({ ...t, to: Math.min(t.to, cap) }));
    last.end = endOf(last.tiers);
  };
  const lineOf = pieces => {
    const kept = [], made = [], first = pieces[0];
    // 「레터링 기본 무료」 다음 줄에 「5자 초과 시 3,000원」이라고 적으신 것도 앞줄에 붙은 말이다
    if (!last?.ink || !first || first.name || !onLetters(first)) last = null;
    let joined = false;
    for (const [i, x] of pieces.entries()) {
      if (last && !x.name && GOES_ON.test(x.text) && (x.cash.length || onLetters(x))) { joins(x); joined = true; continue; }
      // 앞에 레터링이 없는데 글자 수로 값을 적으셨으면 케이크에 넣는 글의 값이다. 어떤 값인지는 모른다
      if (cake && !x.name && x.cash.length && onLetters(x) && LETTERED.test(x.text)) { made.push(last = add(x, { label: '레터링', ink: true })); continue; }
      const how = kind(x), next = pieces.slice(i + 1).find(y => y.cash.length || !PLAIN_NAME.test(y.text));
      // 「레터링/토퍼 추가 3,000원」. 값이 저마다인지 함께인지 모른다
      if (!how && !x.cash.length && next && PLAIN_NAME.test(x.text) && next.cash.length && ['fee', 'ink'].includes(kind(next)) && !like(x, x.name) && !listed.includes(flat(x.name)) && !/각각?(?![가-힣])/.test(next.text)) { next.shared = true; made.push(add(x, { label: cake && x.ink ? '레터링' : x.name, ink: cake && x.ink })); last = null; continue; }
      if (how === 'way') { kept.push({ text: `${x.name} ${x.won.toLocaleString('ko-KR')}원`, gap: '\n', was: true }); last = null; changed = true; continue; }
      if (!how) { kept.push(x); last = null; continue; }
      last = put(x, how);
      if (x.shared) last.known = false;
      last.kept = x.explicit && (!last.known || NOT_FEE.test(x.name) || WORK.test(x.name) || SENDS.test(x.name));
      last.line = x.text;
      made.push(last);
    }
    return { kept, made, joined };
  };
  const out = read.map(({ raw, pieces }) => { if (!pieces) last = null; return { raw, ...pieces && lineOf(pieces) }; }).map(({ raw, kept, made, joined }) => {
    if (!kept || !made.length && !joined && !kept.some(x => x.was)) return raw;
    const said = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
    const left = kept.map((x, i) => x.text + (i < kept.length - 1 ? x.gap || ', ' : '')).join('').trim(), text = [left, ...made.map(fee => (fee.kept ? fee.line : write(fee)))].filter(Boolean).join('\n');
    if (text !== said) changed = true;
    return text === said ? raw : text;
  });
  // 「레터링 당일 불가」, 「레터링 당분간 불가」. 레터링 값을 따로 적지 않으셨으면 넣어 드린다고 하지 않게 값을 모르는 것으로 둔다
  const barred = cake && !fees.some(x => x.ink) && all.find(x => !x.cash.length && INKED.test(x.text) && CANNOT.test(x.text) && !/(?:수정|변경|교환|환불|취소|반품) ?(?:은|는)? ?(?:불가|안|못|없)|추가 ?(?:금액?|비용?|요금)?[은는]? ?없/.test(x.text));
  if (barred) add(barred, { label: '레터링', ink: true });
  // 받지 않는다고만 적어 두신 것(「생일 토퍼 무료」). 비슷한 이름의 값을 붙이지 않게 이름을 남긴다(clearOf)
  const gratis = all.filter(x => !x.cash.length && !x.ink && NAME.test(x.name) && /^ ?(?:[은는:：(-]|기본|추가 ?(?:금액?|비용?|요금)?)? ?(?:무료|포함|제공|서비스|없)/.test(x.text.slice(x.name.length))).map(x => flat(x.name));
  const left = [], moved = [];
  last = null;
  for (const { row, piece } of rows) { const { made } = lineOf([piece]); if (made.length) { moved.push(...made.map(write)); changed = true; } else left.push(row); }
  return { fees: merged(fees), gratis, changed, text: [...out, ...moved].join('\n'), rows: left };
}
const settled = tiers => {
  const free = tiers.filter(t => !t.won && t.to === Infinity), paid = tiers.filter(t => t.won);
  return free.length === 1 && paid.length && paid.every(t => t.from > free[0].from + 1) ? tiers.map(t => (t === free[0] ? { ...t, to: Math.min(...paid.map(x => x.from)) - 1 } : t)) : tiers;
};
/* 같은 이름을 여러 번 적으셨으면 하나로 모은다. 글자 수로 나눈 문구의 값은 구간을 합치고, 그 밖에 값이 서로 다르면 얼마인지 모르는 것이다 */
function merged(fees) {
  const all = new Map();
  for (const fee of fees) { const key = flat(fee.label); if (all.has(key)) all.get(key).push(fee); else all.set(key, [fee]); }
  return [...all.values()].map(list => {
    const tiers = list.flatMap(x => x.tiers), one = { ...list[0], tiers: list[0].ink ? settled(tiers) : tiers };
    const { label, per, by, unit } = one, raws = list.map(x => x.raw);
    if (list.some(x => !x.known || x.by !== by || x.unit !== unit || x.space !== list[0].space || x.tongue !== list[0].tongue) || !one.ink && new Set(one.tiers.map(x => x.won)).size > 1) return { label, raws, per, by, unit, price: null, tiers: [], letter: list.length === 1 && list[0].letter || 0, none: list.every(x => x.none) };
    const plain = one.tiers.every(t => t.from === 0 && t.to === Infinity && t.won === one.tiers[0].won) && !one.tongue;
    return { label, raws, per, by, unit, price: plain && one.tiers.length ? one.tiers[0].won : null, tiers: plain ? [] : one.tiers, space: one.space, tongue: one.tongue };
  });
}

const MADE = new WeakMap(); // 편지마다 다시 읽지 않게 가게 자료에 붙여 둔다
function bookOf(canon) {
  const key = JSON.stringify([canon.industry, canon.products, canon.pricing, canon.priceList]), was = MADE.get(canon);
  if (was?.key === key) return was;
  const { fees, gratis, changed, text, rows } = build(canon), book = { key, fees, gratis, made: canon };
  if (changed) {
    book.made = { ...canon, ...(canon.priceList ? { priceList: { ...canon.priceList, typed: text, rows } } : { pricing: text }) };
    MADE.set(book.made, { key: JSON.stringify([book.made.industry, book.made.products, book.made.pricing, book.made.priceList]), fees, gratis, made: book.made });
  }
  MADE.set(canon, book);
  return book;
}
/* 더 받는 값을 한 꼴로 맞춰 적은 가게 자료. 고칠 것이 없으면 받은 것을 그대로 돌려준다 */
const plused = canon => bookOf(canon).made;
/* 더 받는 값 하나. price가 0이면 받지 않고, null이면 얼마인지 알 수 없다. 적어 두지 않으셨으면 null을 돌려준다.
   per는 적어 두신 세는 말이고, by는 그 값이 무엇마다 붙는지다: each 하나마다, head 한 분마다, once 몇 개든 한 번, span 시간이나 밤마다. 비어 있으면 적어 두지 않으신 것이다. unit은 세는 말의 단위, none은 하지 않는다고 적어 두신 레터링이다. tiers는 글자 수에 따라 달라지는 문구의 값이고(inkPrice), letter는 글자 하나마다 받는 값이다(「1글자당 500원」) */
const feeOf = (canon, name) => { const { fees } = bookOf(canon); return fees.find(x => flat(x.label) === flat(name)) || fees.find(x => x.raws.some(raw => flat(raw) === flat(name))) || null; };
/* 값을 받는 것들의 이름. 받지 않는다고 적어 두신 것은 뺀다 */
const feesIn = canon => bookOf(canon).fees.filter(x => x.price !== 0).map(x => flat(x.label));
/* 문구 하나에 더 받는 값. 띄어쓰기를 세는 가게도 있고 세지 않는 가게도 있어, 어느 쪽으로 세어도 같을 때만 안다. 「10자 초과 시 3,000원」이라고만 적으셨으면 그 안에서는 받지 않는다 */
function inkPrice(fee, text) {
  if (!fee?.tiers.length) return fee ? fee.price : 0;
  if (fee.tongue === 'ko' && /[a-z]/i.test(text) || fee.tongue === 'en' && /[가-힣]/.test(text)) return null;
  const long = s => [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(s)].length, all = long(text.trim()), bare = long(text.replace(/\s/g, ''));
  const at = n => { const hit = fee.tiers.filter(t => n >= t.from && n <= t.to); return hit.length ? (hit.every(t => t.won === hit[0].won) ? hit[0].won : null) : fee.tiers.every(t => t.from > n) ? 0 : null; };
  const [a, b] = [at(fee.space === false ? bare : all), at(fee.space ? all : bare)];
  return a === b ? a : null;
}
/* 글자 수로 달라지는 문구의 값을 손님께 드릴 한마디로. won은 금액을 적는 법이다. 구간이 셋을 넘거나 이어지지 않으면 적지 않는다 */
function inkSay(fee, won) {
  const list = [...fee.tiers].sort((a, b) => a.from - b.from), [a, b] = list;
  if (fee.letter) return `1글자당 ${won(fee.letter)}이 더해집니다.`;
  if (!a || b?.won === a.won || list.length > 2 || fee.tongue || b && a.to !== b.from - 1 || a.to === Infinity && a.from < 2) return '';
  if (!b) return a.from > 1 ? `${a.from - 1}자까지 추가금 없이 해 드리고, ${a.to === Infinity ? '넘으면' : `${a.to}자까지`} ${won(a.won)}이 더해집니다.` : a.won ? `${a.to}자까지 ${won(a.won)}이 더해집니다.` : `${a.to}자까지 추가금 없이 해 드립니다.`;
  return `${a.to}자까지 ${a.won ? `${won(a.won)},` : '추가금 없이 해 드리고,'} ${b.to === Infinity ? '넘으면' : `${b.to}자까지`} ${won(b.won)}이 더해집니다.`;
}
/* 글에 그 이름이 있는지. 한 글자짜리(「초」)는 다른 낱말의 토막(「초코」)이나 때를 이르는 말(「1월 초」, 「30초」)이 아닐 때만 그 이름으로 본다 */
const feeAt = name => (name.length > 1 ? spaced(name) : `(?<![가-힣\\d]|[월년달] ?|\\d )${name}(?=$|[^가-힣]|[은는이가을를도만요]|이?랑|하고|하나|추가|넣|까지)`);
const saysFee = (text, name) => new RegExp(feeAt(name), 'i').test(text);
/* 더 받는 값을 몇 번 더할지. 정하는 곳은 여기 하나다. 값이 무엇마다 붙는지(fee.by)와 찾으시는 상품의 수(many, 모르거나 여러 상품이면 0)와 그 세는 말(unit), 상품 이름에 든 양(「합주실 2시간」의 amount와 units), 손님이 말씀하신 수(said)로 정하고, 하나라도 모르면 0이다. 0이면 견적을 비운다.
   said의 n은 몇 개인지, people은 그것이 「8명분」처럼 몇 분 몫인지, each는 하나마다 그만큼인지(「2개씩」, 「각각」), all은 모두에 넣어 달라고 하신 말인지(「둘 다」), pair는 다른 것과 함께 부르셨는지(「토퍼랑 화병 하나씩」)다. heads는 상품을 한 분씩 셈하는지, crowd는 여러 분이 오신다고 하셨는지다 */
const HIRED = /직원|스태프|스텝|도우미|헬퍼|기사|작가|사회자|강사|모델|보조|인력|인원/;
function timesOf(fee, { many, unit = '', amount = 0, units = [], item = '', heads = false, crowd = false }, { n = 0, people = false, each = false, all = false, pair = false } = {}) {
  const own = units.includes(fee.unit) ? amount : unit && unit === fee.unit ? many : 0;
  // 몇 개라고 하셔도 한 번이다. 다만 여러 회를 묶어 파는 것에 「1회 5,000원」이면 회마다인지 알 수 없다
  if (fee.by === 'once') return fee.unit === '회' && (unit === '회' && many > 1 || /(?:[2-9]|\d\d)\s*회/.test(item)) ? 0 : 1;
  // 시간이나 밤, 면마다 받는 값은 상품을 그 단위로 팔 때만 안다
  if (fee.by === 'span') return n < 2 ? own : 0;
  // 「하나씩」, 「모두」가 찾으시는 상품마다인지 오시는 분마다인지 모른다. 하나뿐인 상품을 「모두」라고 하시지도 않는다
  // 케이크 두 개에 「토퍼랑 화병 하나씩」이면 하나씩 둘인지 케이크마다인지 모른다. 케이크가 하나면 「토퍼랑 화병 둘 다」는 그 둘이다
  if (pair && (each || all) && many > 1) return 0;
  if (pair && all && !each && many === 1) all = false;
  if ((each || all) && !(heads && many > 1) && (crowd || all && !n && many < 2)) return 0;
  // 「서빙 직원 1명 90,000원」의 한 명은 손님이 아니다. 몇 분을 부르시는지 말씀하셨을 때만 안다
  if (fee.by === 'head' && HIRED.test(fee.label)) return each || all ? 0 : n;
  // 몇 분 몫이라고 하신 수는 한 분마다 받는 값에만 맞는다
  if (people && fee.by !== 'head' && !/^[명분인]/.test(fee.unit)) return 0;
  if (n) return each ? n * many : all && many > 1 ? 0 : n;
  if (all) return fee.by === 'head' && !heads ? 0 : many;
  if (fee.by === 'head') return heads ? many : 0;
  // 「꽃다발 포장 1다발당 2,000원」은 다발로 세어 파는 것에, 「1개당」은 무엇에나 맞는다. 「명함 200장」에 「1장당 100원」이면 몇 장의 값인지 셈하지 않는다
  if (fee.by === 'each') return own || (/^[개판]$/.test(fee.unit) || new RegExp(`[가-힣]${fee.unit}$`).test(item) ? many : 0);
  return many === 1 ? 1 : 0;
}
/* 더한 것의 수를 손님께 적는 법. 「조식 8명분」, 「서빙 직원 2명」, 「의상 2벌」 */
const tallyOf = fee => `${fee.count}${fee.by === 'head' ? (HIRED.test(fee.label) ? '명' : '명분') : fee.by === 'each' && fee.unit || '개'}`;
/* 「생일 토퍼」를 부르셨으면 「토퍼」를 또 부르신 것이 아니다. 받지 않는 것까지 name보다 긴 이름이 든 자리를 같은 길이로 가린다 */
const clearOf = (canon, name, text) => [...bookOf(canon).fees.map(x => flat(x.label)), ...bookOf(canon).gratis].filter(x => x !== name && x.includes(name)).sort((a, b) => b.length - a.length).reduce((t, x) => t.replace(new RegExp(feeAt(x), 'gi'), all => '※'.repeat(all.length)), String(text));
/* 값과 함께 적어 두셨지만 상품으로도 더 받는 값으로도 읽지 못한 줄의 이름(「토퍼 3,000~5,000원」). 할인이나 예약금처럼 값에 대한 안내는 이름이 아니다 */
const NOTICE = /할인|쿠폰|적립|예약금|보증금|계약금|선금|환불|취소|입금|계좌|회원|멤버십|정기|^(?:최소|최대|무료|기본|이상|이하|초과|미만|이후)/, BOUND = /(?<=[가-힣a-z)]) ?(?:최소|최대|대략|약|기본|보통|각각?)(?![가-힣]).*$/i;
const MONEY = /\d\s*원|\d ?[만천](?!\s*(?:개|명|부|장))|\d{1,3}(?:,\d{3})+|(?:^|\s)\d{4,}\s*$|(?<![가-힣])[일이삼사오육칠팔구]?[만천]\s?[일이삼사오육칠팔구]?천?\s?원/; // 「마포구 월드컵로 123」, 「02-123-4567」은 값이 아니다
const strays = (canon, menu) => priceRows(canon).filter(row => row.line && !/추가금/.test(row.line) && MONEY.test(row.line) && !menu.some(x => (x.raw || x.item) === row.item)).flatMap(row => piecesOf(row.line.normalize('NFKC').replace(/\s+/g, ' ').trim().replace(HEAD, '')))
  .filter(x => MONEY.test(x.text)).map(x => x.text.split(/\d|(?<![가-힣])[일이삼사오육칠팔구]?[만천]\s?[일이삼사오육칠팔구]?천?\s?원/)[0].trim().replace(BOUND, '')).filter(name => name && !NOTICE.test(name))
  .map(name => name.replace(/[^가-힣a-z]+/gi, ' ').trim().split(' ').map(w => (w.length > 2 ? w.replace(/(?:[을를은는이가도]|하시면|하면)$/, '') : w)).filter(w => w.length > 1 && !/(?:면|니다|세요|어요|아요|해요)$/.test(w)).slice(0, 4).join(' ')).filter(Boolean);

module.exports = { mend, flat, spaced, plused, feeOf, feesIn, inkPrice, inkSay, timesOf, tallyOf, feeAt, saysFee, clearOf, strays, WORK, INKED, SENDS, COUNTERS };
