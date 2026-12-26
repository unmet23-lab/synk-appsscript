'use strict';

/* 손님 글에서 답장에 쓸 것을 읽는다(2026-12-24). 어떤 상품을 몇 개, 언제 찾는지와 견적으로 다 답하지 못한 말을 가려 solio-reply-ready.cjs에 넘긴다.
   칸을 읽는 법(renderer/solio-ask-read.mjs)과 수량을 세는 법(solio-studio-counts.cjs)은 「오늘」과 가게 업무가 쓰는 것을 그대로 쓴다(words와 parse).
   여기서는 그 앞뒤만 맡는다. 앞에서는 사연과 문구 속의 수를 걷어 잘못 세지 않게 하고, 뒤에서는 읽은 말을 이 가게의 가격표와 맞춰 본다.
   짐작한 것은 짐작이라고 표시해 돌려준다(alike, sureCount, sureWhen). 정하지 못하면 고르지 않고 비워 둔다 */
const { parse, offers } = require('./solio-studio-orders.cjs');
const { priceLines, priceRows, PRICED: ROW_PRICE } = require('./solio-order-shop.cjs');
const { cakeShop } = require('./solio-cake-inquiry.cjs');
const { subjects } = require('./solio-ops-shop-faq.cjs');
const { NUMBER, JOSAS, THING, SOME, ASKS_DO, valueOf } = require('./solio-studio-counts.cjs');
const { HERE, placed, DEAL, TAG, tagOf } = require('./solio-reply-whose.cjs');
const { mend, flat, spaced, feesIn, feeAt, WORK, COUNTERS } = require('./solio-reply-fees.cjs');
const TAGS = new RegExp(TAG.source, 'g');

/* 「남자 커트」와 「남성 커트」는 같은 말이다. 가격표에 적어 두신 말(names)로 바꾸어 맞춰 본다 */
const SEX = [['남자', '남성'], ['남성', '남자'], ['여자', '여성'], ['여성', '여자']], sexes = (names, s) => SEX.reduce((t, [a, b]) => (names.includes(b) && !names.includes(a) ? t.replace(new RegExp(`(?<![가-힣])${a}(?!\\s*(?:친구|친|분|아이|애|화장실|손님|사람|들|끼리|혼자|이에요|예요|이고|인데))`, 'g'), b) : t), s);
/* 카카오톡에서 옮겨 온 글의 「[이름] [오후 7:20]」. 그 시각은 받으실 때가 아니고 그 이름은 상품이 아니다 */
const BUBBLE = /^[ \t]*\[[^\]\n]{1,40}\][ \t]*\[(?:오전|오후)\s*\d{1,2}:\d{2}\][ \t]*/gm;
const esc = c => c.replace(/[\\^$.*+?()[\]{}|/]/, '\\$&');
const DAY = 86400000, OPEN = 4;

/* ── 가격표와 맞춰 보기 ── */
/* 이름 바로 뒤에 붙어도 다른 물건이 되지 않는 말: 조사와 맺음말, 주문하고 묻는 말. 「마카롱케이크」, 「쿠키세트」, 「명함지갑」은 다른 물건이다 */
const TAIL = new RegExp(`^(?:${JOSAS}|짜리|(?:[은는도만]요|에(?:는|도|서|서는)?|(?:으)?로(?:는|도|만|요|만요)|이?든지?|와|과|의|부터|처럼|보다|같은|같이|이?라(?:서|고|면|도|는|니)?|이?구요|이?고|이?죠|이?네요?|이예요|예여|이?여|인[가지]요?|이신가요|임|들[은이을도]?)(?![가-힣])|하나|둘|셋|넷|[한두세네]\\s?개|주문|예약|구매|구입|신청|의뢰|견적|문의|가격|비용|단가|값|얼마|픽업|수령|배송|배달|택배|포장(?![지재박])|부탁|추천|가능|[되될된돼됩했할합]|하[고는려실시나면신게였]|해(?:주|요|서|보|드|도)|있|없|주[세실시]|좀|보내|찾|받(?!침)|만들(?!기)|파[시나는]|말고|대신|빼|추가|크기|사이즈)`);
/* 「꽃바구니 중」, 「꽃바구니(대)」, 「갈비탕 특」처럼 크기나 등급 한 글자로 끝나는 이름은 그 글자로 부르신 자리에서만 그 상품이다: 「중으로요」, 「중짜 하나」, 「중간 사이즈 꽃바구니」, 「특 갈비탕」, 「고1」.
   「꽃바구니 중에 추천해 주세요」, 「알아보는 중이에요」, 「꽃바구니 대여 되나요」, 「과일바구니 하나요」, 「상자에 담아 주세요」의 그 글자는 크기가 아니다.
   called는 이름을 부르시는 꼴이고, level은 상품 이름과 떨어진 자리에서 크기만 부르신 꼴(「소자도 하나」, 「중간 사이즈로요」)이다 */
const GRADE = /^(.*[^\s(])\s*[\s(]\s*([대중소상하특초고남여])\s*\)?$/, SIZE_WORD = '\\s*(?:짜리|사이즈|크기)', TO = '(?:으로|로)?(?:을|를|은|는|도|만|이요|요|이랑|랑|하고';
const clear = letter => `(?:\\d{1,2}(?:\\s*학년)?|[${/[상하]/.test(letter) ? '' : '자짜'}${letter === '특' ? '대' : ''}형급간성]|등(?:학교(?:\\s*\\d\\s*학년)?|학?생|부)?|학생|학교)`, AS = `${TO}|인데요?|이고요?|이에요|예요|입니다|이나|나)?(?![가-힣])`;
// 「과외 중인데요」, 「만드는 중이에요」의 「중」은 크기가 아니다
const tail = letter => `(?:${clear(letter)}\\)?(?:${SIZE_WORD})?${AS}|\\)?${SIZE_WORD}${AS}|\\)?${letter === '중' ? `${TO})?(?![가-힣])` : AS})`;
const called = name => {
  const g = GRADE.exec(mend(name));
  return g ? `(?:${spaced(g[1])}[\\s(]*${g[2]}${tail(g[2])}|(?<![가-힣a-zA-Z0-9])${g[2]}(?:${clear(g[2])}(?:${SIZE_WORD})?|${SIZE_WORD}${/[특대소]/.test(g[2]) ? '|' : ''})(?:으로|로|의)?\\s+${spaced(g[1])})` : spaced(name);
};
// 「둘 중 하나」, 「이 중 두 개」의 「중」은 크기가 아니다
const level = letter => `(?<![가-힣]|[는은던]\\s{1,2})${letter}(?:${clear(letter)}(?:${SIZE_WORD})?${AS}|${SIZE_WORD}${AS}|(?=(?:으로|로)(?![가-힣])${letter === '중' ? '' : '|\\s*(?:하나|둘|셋|[한두세네\\d]\\s*개)'}))`;
// 크기만 따로 적으신 말(「크기는 중이요」, 「중간 거요」)
const sizeOnly = letter => `(?<![가-힣])(?:(?:크기|사이즈|등급)(?:는|은)?\\s*)?(?<![가-힣])${letter}(?:${clear(letter)})?(?:${SIZE_WORD})?(?:\\s*(?:거|걸|것))?${AS}`;
/* 「갈비탕 곱빼기」, 「특 갈비탕」을 찾으시는데 가격표에 「갈비탕」만 있으면 그 값이 아니다. 가격표에 없는 이름으로 보고 값을 정하지 않는다 */
const SIZES = '(?:특대?|왕특|곱[빼배]기|[대중소특]\\s?(?:[자짜형]|사이즈)|라지|스몰|점보|미니)', BIGGER = new RegExp(`^[\\s(]*${SIZES}\\)?(?=(?:으로|로)?(?:이?요|도|만|을|를|은|는)?(?![가-힣]))`), BIGGER_FIRST = new RegExp(`(?<![가-힣])${SIZES}(?:으로|로|의)?\\s+$`);
/* 글에 든 가격표의 상품(rows)과, 그 이름을 뺀 나머지 글(rest). 긴 이름부터 찾아 「딸기 케이크 1호」를 「딸기 케이크」로도 세지 않는다.
   「쌀케이크」와 「케이크상자」 속의 「케이크」는 다른 물건이라 other에 따로 담는다. 그 자리에서는 더 짧은 이름도 찾지 않는다(「생초코 케이크」의 「케이크」).
   cover는 찾은 자리에 대신 적을 글이다(없으면 같은 길이의 「|」). 다른 물건이면 row가 null이고 적으신 글을 함께 준다 */
function named(menu, text, cover = (row, n) => '|'.repeat(n)) {
  const at = new Map(), other = new Set();
  let rest = mend(text).toLowerCase();
  for (const row of [...menu].sort((a, b) => flat(b.item).length - flat(a.item).length)) {
    if (!flat(row.item)) continue;
    rest = rest.replace(new RegExp(`([가-힣a-z0-9]*?)${called(row.item)}([가-힣a-z]*)`, 'g'), (all, before, after, i, whole) => {
      // 자리를 지키려고 같은 길이로 비운다
      const first = !before && !GRADE.test(row.item) && BIGGER_FIRST.exec(whole.slice(0, i))?.[0] || '', size = !after && !GRADE.test(row.item) && BIGGER.exec(whole.slice(i + all.length))?.[0] || '';
      if (before && !STUCK.test(before) || after && !TAIL.test(after) || first || size) { other.add((first + all + size).replace(/\s+/g, ' ').trim()); return cover(null, all.length, all); }
      if (!at.has(row)) at.set(row, i);
      return before + cover(row, all.length - before.length - after.length) + after;
    });
  }
  // 「꽃바구니 대자 하나랑 소자 하나요」, 「과외 고1이랑 중2요」는 두 가지를 찾으시는 것이다
  for (const row of menu) {
    const g = !at.has(row) && GRADE.exec(row.item), i = g && [...at.keys()].some(x => flat(GRADE.exec(x.item)?.[1]) === flat(g[1])) ? rest.search(new RegExp(level(g[2]))) : -1;
    if (i >= 0) at.set(row, i);
  }
  return { rows: [...at].sort((a, b) => a[1] - b[1]).map(([row]) => row), rest, other: [...other] };
}
/* 「특 갈비탕」처럼 앞뒤를 바꿔 부르셨거나, 「꽃바구니 중 하나」처럼 「여럿 가운데 하나」일 수도 있는 말이면 그 상품으로 읽은 것을 알린다 */
function turned(name, text) {
  const g = GRADE.exec(mend(name));
  return !!g && (!new RegExp(`${spaced(g[1])}[\\s(]*${g[2]}`).test(mend(text).toLowerCase()) || g[2] === '중' && /중\s*(?:하나|둘|셋|[한두세네\d]\s*개)/.test(text));
}
const PARTICLE = /(?:으로|이랑|하고|로|를|을|은|는|이|가|도|랑|와|과|의|에|요|만|까지|부터)$/;
const wordsOf = (name, min = 2) => String(name || '').split(/\s+/).map(w => flat(w.length > min ? w.replace(PARTICLE, '') : w)).filter(Boolean);
/* 「딸기 케이크」라고만 하신 분께 가격을 알려 드릴 상품들. 낱말이 모두 든 것(all)이 먼저고, 없으면 끝 낱말(케이크)이 든 것이다 */
function near(W, menu, guess) {
  const words = wordsOf(guess), last = words.at(-1);
  const all = words.length ? menu.filter(row => words.every(w => flat(row.item).includes(w))) : [];
  return { all, some: all.length || !last || W.ASK_UNITS.includes(last) ? all : menu.filter(row => flat(row.item).includes(last) || last.endsWith(flat(row.item))) };
}
/* 「딸기 케이크로 2호 생각하고 있어요」처럼 이름이 떨어져 있어도 낱말이 모두 들었으면 그 상품이다. 더 짧은 이름은 긴 이름이 맞으면 뺀다 */
const SIZE = /^\d{1,2}호$/;
function apart(menu, text) {
  const t = flat(text), has = w => (/^\d/.test(w) ? new RegExp('(?<![\\d.,])' + spaced(w)).test(mend(text).toLowerCase()) : /^[대중소상하특초고남여]$/.test(w) ? new RegExp(level(w)).test(mend(text)) : t.includes(w));
  const rows = menu.map(row => ({ row, words: row.item.split(/\s+/).map(flat).filter(Boolean) })).filter(x => x.words.length > 1 && x.words.every(has) && ownAmount(x.row, text));
  return rows.filter(x => !rows.some(y => y !== x && y.words.length > x.words.length && x.words.every(w => y.words.includes(w)))).map(x => x.row);
}
/* 수나 양은 찾으시는 물건의 것일 때만 셈에 넣는다. 누구의 수인지는 solio-reply-whose.cjs의 placed가 본다. own은 찾으시는 물건의 이름을 HERE로 바꾼 글이다 */
/* 글에 적힌 그 수(n) 가운데 찾으시는 물건의 것이 있는지. 어디에 적으셨는지 찾지 못한 수는 읽은 대로 믿는다 */
const COUNT_AT = new RegExp(`(?:(?<![가-힣])|(?=\\d))(?:(${NUMBER})\\s*(?:${[...THING, ...SOME].join('|')}|명|사람|인(?=$|[^가-힣]|이|으로|예약|입|정)|분(?=$|[^가-힣]|이|입|정|쯤|으로))|(둘|셋|넷)(?![가-힣]*\\s*(?:더|씩)))`, 'g');
function placedAt(text, names, n) {
  const own = names.filter(Boolean).sort((a, b) => b.length - a.length).reduce((t, name) => t.replace(new RegExp(spaced(name), 'gi'), HERE), String(text).normalize('NFKC'));
  const said = [...own.matchAll(COUNT_AT)].filter(m => valueOf(m[1] || m[2]) === n);
  return !said.length || said.some(m => placed(own, m.index, m[0].length, names, { people: /[명분인]$|사람$/.test(m[0]) }));
}
/* 셈에 넣지 못한 그 수나 양이 든 문장. 비워 두는 까닭에 적는다 */
const strayAt = (text, it) => String(text).normalize('NFKC').split(/(?<=[.!?~])\s+|\n+/).map(s => s.trim()).find(s => (typeof it === 'string' ? flat(s).includes(flat(it)) : [...s.matchAll(COUNT_AT)].some(m => valueOf(m[1] || m[2]) === it))) || '';
/* 「백설기 한 되 25,000원」처럼 달거나 재어 파는 물건. 「두 되」를 찾으시면 그 두 배로 셈한다. 같은 물건을 여러 크기로 적어 두었거나(명함 100장, 200장),
   가격표의 양으로 나누어떨어지지 않으면(1kg를 파는데 1.5kg) 셈하지 않고 부르신 이름(name)만 돌려준다. rest는 그 양을 뺀 글이다. 「1kg 두 팩」의 두 팩은 거기서 센다.
   「회의실 1시간」, 「가족룸 1박」처럼 길이로 파는 자리도 같다. 다만 「3시간 60,000원」처럼 묶어 둔 값은 곱하지 않고, 「2시간 전에」, 「한 시간 걸려요」의 시간은 빌리시는 길이가 아니다.
   되로 파는 떡을 「한 말」이나 「30개」로 부르셨어도 이름만 돌려준다. 글에 양이 둘이거나 비슷한 이름의 다른 물건(「꿀백설기 1되랑 백설기 1되」)이 있으면 얼마나 찾으시는지 정하지 않는다(many) */
const AMOUNT = `(?!하나|둘|셋|넷)(${NUMBER})`, PERSONS = ['인분', '인', '명'], UNITS = [PERSONS, ['kg', '킬로', '키로'], ['g', '그램'], ['되'], ['말'], ['근'], ['단'], ['접'], ['판'], ['박스', '상자'], ['세트'], ['봉지'], ['병'], ['장', '매'], ['개'], ['팩']], LONG = [['시간'], ['박']];
const ELSE_LONG = '\\s*(?:(?:정도|쯤)\\s*)?(?:전|뒤|후|걸(?!로)|일찍|먼저|빨리|늦|이내|안에|마다|거리|만에', NOT_LONG = `(?!${ELSE_LONG}|반))`;
const measure = item => { for (const unit of [...UNITS, ...LONG]) { const m = new RegExp(`^(.+?)\\s*${AMOUNT}\\s*(?:${unit.join('|')})$`, 'i').exec(item); if (m && /[가-힣a-z]/i.test(m[1])) return { base: m[1].trim(), per: valueOf(m[2]), unit }; } return null; };
/* 시간, 박, 무게로 파는 것을 부르신 만큼(「합주실 3시간」)이 가격표에 적어 둔 말(「3시간 이상 10% 할인」, 「5kg부터 1kg당 11,000원」)에 걸리는지. 얼마나인지 모르면(known이 거짓) 그런 말이 하나라도 있는지 본다.
   개수와 사람 수로 적어 둔 말은 가게 업무와 같은 자리(solio-order-shop.cjs의 stepped)가 본다. 배송비나 취소, 최소 이용 시간 이야기는 뺀다 */
const HEAVY = '(kg|킬로|키로|g|그램|시간|박|되|말|근)', FAR = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(?:${HEAVY}\\s*)?(?:[~∼–-]\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*${HEAVY}(?![가-힣]*\\s*전)|(이상|부터|초과|넘[는게으]|↑|[~∼](?=[\\s)]|$)|이하|미만|이내))`, 'gi');
const PAID_BY = /\d\s*(?:원|만|천|%|퍼센트|프로)|할인|문의|협의|별도|추가|단가|요금|가격|저렴|무료/, NOT_PAID = /배송|배달|택배|퀵|출장|최소|주차|예약금|계약금|보증금|취소|환불|노쇼|위약|변경/;
const gauge = (n, word) => { const w = String(word || '').toLowerCase(); return /^(?:kg|킬로|키로)$/.test(w) ? ['g', n * 1000] : [w === '그램' ? 'g' : w, n]; };
function longer(canon, menu, row, known = true) {
  const own = measure(row.item);
  if (!own || !new RegExp(`^${HEAVY}$`, 'i').test(own.unit[0])) return false;
  const [kind, amount] = gauge(own.per, own.unit[0]), mine = flat(own.base), bases = [...new Set(menu.filter(x => !x.item.match(FAR)).map(x => flat(measure(x.item)?.base || x.item)))].filter(x => x.length > 1);
  return priceRows(canon).some(({ line, item }) => {
    const here = bases.filter(x => flat(line).includes(x));
    if (item && [row.item, row.by].some(x => flat(x) === flat(item)) || !PAID_BY.test(line) || NOT_PAID.test(line) || here.length && !here.includes(mine)) return false;
    return [...line.matchAll(FAR)].some(([, a, unit, b, until, word]) => {
      const n = s => Number(String(s).replace(/,/g, '')), [is, from] = gauge(n(a), unit || until), to = b ? gauge(n(b), until)[1] : 0;
      return is === kind && (!known || (b ? amount >= from && amount <= to : /이하|이내/.test(word) ? amount <= from : /미만/.test(word) ? amount < from : /초과/.test(word) ? amount > from : amount >= from));
    });
  });
}
/* 그 양에 곱하는 수는 양에 바로 붙었거나(「1kg 두 팩」, 「1kg짜리 2개」, 「3봉지 1kg씩」) 「수량」이라고 적으신 것뿐이다. 「두 되요. 50개로 나눠 주세요」, 「2kg이면 20개 되나요?」처럼 떨어져 있는 수는 무엇의 수인지 알 수 없다. 길이로 파는 자리는 「방 2개」도 그 수다 */
const TIE = '(?:\\s|[,x×*:/()]|짜리|씩|으로|[을를은는이가도로])*', ONCE = `(?:(?:(?<![가-힣])|(?=\\d))(${NUMBER})\\s*(?:${[...THING, ...SOME].join('|')})|(?<![가-힣])(하나|둘|셋|넷))`;
const tied = (n, [before, after], text) => [new RegExp(`^${TIE}${ONCE}`, 'i').exec(after), /^\s*(?:씩|짜리)/.test(after) && new RegExp(`${ONCE}${TIE}$`, 'i').exec(before), new RegExp(`(?:(?:수량|개수|갯수)\\s*[은는이]?\\s*[:：]?|(?<![가-힣])(?:방|객실|룸)\\s*[은는을를]?)\\s*(?:${ONCE}|(\\d{1,3})(?!\\d))`).exec(text)].some(m => m && valueOf(m[1] || m[2] || m[3]) === n);
/* 이름에 든 양(「명함 200장」의 200장)을 글에서 따로 부르셨으면 그 물건의 양인지. 양이 이름에 없는 상품이면 따지지 않는다 */
function ownAmount(row, text) {
  const m = measure(row.item);
  if (!m) return true;
  const own = String(text).normalize('NFKC').toLowerCase().replace(new RegExp(spaced(m.base), 'gi'), HERE), said = [...own.matchAll(new RegExp(`(?:(?<![가-힣])|(?=\\d))(${NUMBER})\\s*(?:${m.unit.join('|')})`, 'gi'))].filter(x => valueOf(x[1]) === m.per);
  return !said.length || said.some(x => placed(own, x.index, x[0].length, [row.item], { people: m.unit === PERSONS, long: LONG.includes(m.unit) }));
}
/* 시간이나 무게로 파는 것(「합주실 1시간」, 「꿀떡 1kg」)을 얼마나 찾으시는지 적지 않으셨으면 그 세는 말을 돌려준다. 하나로 셈하지 않고 여쭌다. 「1박」은 날을 말씀하시면 하룻밤이다 */
function unsized(row, text, count = 0) {
  const m = row && !row.by && measure(row.item), t = String(text).normalize('NFKC').toLowerCase();
  if (!m || m.unit[0] === '박' || !new RegExp(`^${HEAVY}$`, 'i').test(m.unit[0]) || new RegExp(`(?:${NUMBER}|반)\\s*(?:${m.unit.join('|')})${LONG.includes(m.unit) ? `(?!${ELSE_LONG}))` : ''}`, 'i').test(t)) return '';
  // 「마이크 하나」의 하나는 빌리시는 시간이 아니다. 떡의 수는 그 떡에 붙은 것만 센다(「보자기 하나」의 하나가 아니다)
  const own = t.replace(new RegExp(spaced(m.base), 'gi'), HERE);
  return m.unit[0] !== '시간' && count && [...own.matchAll(COUNTED)].some(x => valueOf(x[1] || x[2]) === count && placed(own, x.index, x[0].length, [row.item])) ? '' : m.unit[0];
}
/* 「합주실 1시간 하고 반」의 반. 가격표의 이름에 든 양을 그대로 부르셨어도 그 값으로 셈하지 않는다 */
const halved = (row, text) => { const m = row && measure(row.item); return m ? new RegExp(`[^.!?\\n]*(?:${NUMBER})\\s*(?:${m.unit.join('|')})\\s*(?:하고\\s*)?반(?![가-힣]{0,2}[찬드납품])[^.!?\\n]*`, 'i').exec(String(text).normalize('NFKC'))?.[0].trim() || '' : ''; };
const amountOf = row => { const m = row && measure(row.item); return m ? { amount: m.per, unit: m.unit } : {}; };
/* 「클래스 3명 2회요」처럼 몇 번인지도 말씀하셨으면 셋의 두 배인지 알 수 없다 */
const TIMES = new RegExp(`(?:(?<![가-힣])|(?=\\d))(${NUMBER})\\s*(?:회(?![원의])|번(?!째|호)|차례|타임)`, 'g');
function weighed(menu, text) {
  const plain = String(text).normalize('NFKC').toLowerCase(), t = menu.some(row => measure(row.item)?.unit === PERSONS) ? folk(plain) : plain, rows = [];
  for (const row of menu) {
    const size = measure(row.item), seen = size && named([{ item: size.base }], t);
    if (seen?.rows.length) rows.push({ row, ...size, mixed: seen.other.length > 0 });
  }
  if (rows.length !== 1) return null;
  const { row, base, per, unit, mixed } = rows[0], long = LONG.includes(unit), ends = `\\s*(?:${unit.join('|')})${long ? NOT_LONG : ''}(?![가-힣]*(?:사이즈|크기))(?=$|[^가-힣a-z]|${JOSAS}|(?:에서|부터)(?=\\s*(?:${NUMBER})\\s*(?:${unit.join('|')}))|이?고(?![가-힣])|이?구요|짜리|이서(?![가-힣])|주문|부탁|예약)`, amount = new RegExp(`(?:(?<![가-힣])|(?=\\d))${AMOUNT}${ends}`, 'gi');
  const own = t.replace(new RegExp(spaced(base), 'gi'), HERE), said = [...own.matchAll(amount)], fits = m => placed(own, m.index, m[0].length, [row.item], { people: unit === PERSONS, long }), half = new RegExp(`\\d+[.,]\\d+${ends}|${AMOUNT}\\s*(?:${unit.join('|')})\\s*(?:하고\\s*)?반(?![가-힣]{0,2}[찬드납품])|(?<![가-힣])반\\s*(?:${unit.join('|')})(?=$|[^가-힣a-z]|${JOSAS}|주문|부탁|예약)`, 'i').exec(own), times = !half && said.length === 1 ? valueOf(said[0][1]) / per : 0;
  // 「친구 1명이랑 갈게요」의 1명은 오시는 분의 수가 아니다
  if (unit === PERSONS && COMPANY.test(own)) return { many: true };
  // 이름 없이 「2인 100,000원」이라고만 적은 줄이 같이 있으면 그 값일 수 있어 곱하지 않는다. 네 명의 값으로 여덟 명의 값을 셈하지도 않는다
  if (said.length === 1 && !half && !fits(said[0])) return { many: true, stray: strayAt(text, said[0][0]) };
  if (mixed || said.length > 1 || said.length && menu.some(x => new RegExp(`^${AMOUNT}\\s*(?:${unit.join('|')})$`, 'i').test(x.item))) return { many: true };
  if (times >= 1 && Number.isInteger(times) && (times === 1 || per === 1 || unit !== PERSONS && !long)) { const at = [...t.matchAll(amount)][0]; return { row: { item: `${base} ${said[0][0].trim()}`, price: row.price * times, by: row.item, n: times }, rest: t.replace(amount, ' '), heads: unit === PERSONS, sides: [t.slice(0, at.index), t.slice(at.index + at[0].length)] }; }
  const other = !said.length && !half && !long && new RegExp(`(?:(?<![가-힣])|(?=\\d))${AMOUNT}\\s*(?:${UNITS.filter(u => u !== unit).flat().join('|')})(?=$|[^가-힣a-z]|${JOSAS}|주문|부탁|예약)`, 'i').exec(own);
  return half || said.length === 1 || other && fits(other) ? { name: `${base} ${(half || said[0] || other)[0].trim()}`, other: !half && !said.length } : null;
}
/* 낱개 값만 적어 둔 상품을 「3박스」로 부르셨으면 몇 개인지 알 수 없다. 이름에 묶음이 적혀 있거나(「쿠키 세트」), 한 판이 하나인 물건이거나, 몇 개인지도 적으셨으면 그대로 센다.
   「12개입 2박스」, 「10구 3상자」, 「12개짜리 2개」의 12와 10은 한 묶음에 든 수다. 그 수나 묶음의 수를 낱개로 세지 않는다 */
const INNER = new RegExp(`(?:(?<![가-힣])|(?=\\d))${AMOUNT}\\s*(?:개입(?!니)|입(?!니|금|구|학|장)|구(?=$|[^가-힣a-z]|\\s*짜리|${JOSAS})|개\\s*들이|들이(?![가-힣])|(?:개|알)\\s*짜리)`, 'i');
const BOXED = new RegExp(`(?:(?<![가-힣])|(?=\\d))${AMOUNT}\\s*(박스|상자|봉지|세트|판|팩|묶음|꾸러미|다스|타스)(?![가-힣]*(?:사이즈|크기))`, 'i'), PIECES = new RegExp(`(?:(?<![가-힣])|(?=\\d))${AMOUNT}\\s*(?:개|조각|입|구|잔|송이)`, 'i');
const PACKED = /박스|상자|봉|세트|판|팩|묶음|꾸러미|모음/, single = (row, unit) => !!row && !!unit && !PACKED.test(row.item) && !(unit === '판' && /피자|케이크|케익|파이|타르트|떡/.test(row.item));
/* 「원데이클래스 1인 55,000원」처럼 한 분의 값인 상품. 「둘이서」, 「친구랑」처럼 몇 분인지 셀 수 없게 말씀하셨으면 한 분 값으로 적지 않는다 */
const HEADED = new RegExp(`(?<![가-힣\\d.,])(${NUMBER})\\s*(?:명|인(?=$|[^가-힣]|이|으로|예약)|사람|(?<=[두세네섯])\\s*분)(?!\\s*(?:정도|쯤|이면))(?:이서)?`, 'g');
/* 본인을 뺀 수이거나 함께 오시기만 하는 분의 수(「저 외 2명」, 「친구 2명이랑」, 「아이 2명 데려가도」). 몇 분의 값인지는 알 수 없다. 「가족 4명」은 본인까지 센 수다 */
const BRING = '(?:친구|아이|애|아기|애기|남편|아내|딸|아들|조카|동생|언니|오빠|누나|형|동료|지인|엄마|아빠|부모님)들?', HEADS_N = `${NUMBER}\\s*(?:명|분|사람)`;
const COMPANY = new RegExp(`(?<![가-힣])(?:저|나|본인)\\s*(?:외에?|빼고|말고|제외하?고?)\\s*(?:에\\s*)?${NUMBER}\\s*(?:명|인|분|사람)|(?<![가-힣])(?:저|나|본인|제가)(?:랑|하고|와)\\s*${BRING}\\s*${HEADS_N}|${HEADS_N}\\s*(?:이랑|이?하고(?!\\s*싶)|과(?![가-힣])|(?:을|를)?\\s*데[리려])|(?<![가-힣])(?:${BRING}|(?:직원|일행|팀원|회원)들?)(?:이|은|는)?\\s*${HEADS_N}(?!\\s*이서)[^.!?\\n]{0,14}(?:같이|함께|데[리려]|동반|따라)`);
/* 「둘이서」, 「두 분」, 「세 사람」을 「N명」으로 적는다 */
const folk = text => text.replace(/(?<![가-힣])([둘셋넷])이(?:서|요)?(?=\s|$|[.,!?~요예입])/g, (all, w) => `${'둘셋넷'.indexOf(w) + 2}명`).replace(/(?<![가-힣])(한|두|세|네|다섯|여섯|일곱|여덟|\d{1,2})\s*사람(?!들|\s*(?:모두|다(?![가-힣])|전부))/g, '$1 명').replace(/(?<![가-힣])(두|세|네|다섯|여섯)\s*분(?=\s|$|[.,!?~요예입이])(?!\s*(?:모두|다(?![가-힣])|전부))/g, '$1 명');
/* 사진관에서 세는 말 없이 적으신 둘, 셋, 넷은 찍으실 분의 수다(「저희 둘이요」, 「총 넷이에요」). 「둘 다」와 「둘 중에」는 아니다. 「옷은 두 벌 가져갈게요」의 두 벌은 찍으실 사진의 수가 아니다 */
const VISIT = /네일|미용|헤어|속눈썹|피부|마사지|왁싱|클래스|레슨|수업|과외|상담|스튜디오|촬영|요가|필라테스|청소|수리|이사/, STUDIO = /사진|스튜디오|촬영/, crew = (ctx, text) => (STUDIO.test(ctx.canon.industry || '') ? text.replace(/(?<![가-힣])(둘|셋|넷|다섯|여섯|일곱|여덟)(?!\s*(?:다(?![가-힣])|중(?=에|$|[^가-힣])))(?=(?:이(?:서요?|요|에요|예요|고요?|라서?|랑)?|예요|입니다)?(?:$|[\s.,!?~]))/g, (all, w) => `${valueOf(w)}명`) : text);
const outfits = (ctx, menu, text) => (STUDIO.test(ctx.canon.industry || '') && !menu.some(row => /벌/.test(row.item)) ? text.replace(new RegExp(`(?:(?<![가-힣])|(?=\\d))${NUMBER}\\s*벌(?![가-힣]*(?:추가|더))`, 'g'), ' ') : text);
/* 오시는 분의 수만 남긴 글. 「선생님 2명이신가요?」, 「디자이너 두 분 계신가요?」의 수는 가게에 계신 분의 수다 */
const STAFF = new RegExp(`(?<![가-힣])(선생님|쌤|원장님?|디자이너|강사|관리사|작가님?)(?:들|분들)?(?:이|은|는|도|께서)?\\s*(?:총|모두|전부)?\\s*(?:${NUMBER})\\s*(?:명|분)(?=이?(?:신가|세요|신지|시죠)|이?(?:서|나)?\\s*(?:동시에|같이|함께|다|번갈아|직접)?\\s*(?:계신|계시|있으신|있으세|있나|하시|(?:해|봐)\\s*주시|시술하시|진행하시))`, 'g');
/* 「여자 둘 남자 하나예요」, 「남자 한 명 여자 한 명이요」는 모두 몇 분인지다. 남녀의 값을 따로 적어 둔 가게면 그대로 둔다. 어른과 아이는 값이 다를 수 있어 더하지 않는다 */
const SEXED = (() => { const one = '(?<![가-힣])(남|여)(?:자|성)?(?!\\s*친)(?:분)?(?:[은는이가])?\\s*(하나|둘|셋|넷|다섯|여섯|한|두|세|네|\\d{1,2})\\s*(?:명|분|사람|인)?'; return new RegExp(`${one}(?:이?랑|하고|이고|[와과])?\\s*[,+/·]?\\s*(?:그리고\\s*)?${one}(?![가-힣]*\\s*(?:시|살|층))`, 'g'); })();
const pairUp = (menu, text) => (menu.some(row => /[남여][자성\s]|[남여]$/.test(row.item)) ? text : text.replace(SEXED, (all, a, n, b, m) => (a === b ? all : `${valueOf(n) + valueOf(m)}명`)));
const guests = (ctx, text, menu = []) => crew(ctx, pairUp(menu, text.replace(STAFF, '$1')));
/* 글에 적힌 그 수가 사람 수로만 적혔는지(「4명입니다」). 사진관에서 그 수는 사진의 수가 아니다 */
const says = (text, n, re, any) => [...text.matchAll(re)].some(m => any || valueOf(m[1] || m[2]) === n), AMOUNTS = new RegExp(`${NUMBER}\\s*(?:kg|킬로|키로|그램|(?:되|말|근)(?=$|[^가-힣]|${JOSAS}|주문|부탁|예약))`, 'i'), byHeads = (text, n) => n > 1 && says(text, n, PEOPLED) && !says(text, n, COUNTED);
/* 한 분씩 받는 가게가 아니면 「하객이 100명이에요」의 100은 물건의 수가 아니다. 이름에 바로 붙은 수(「도시락 30명」, 「30명분 도시락」)와 음식점의 「30인분이요」만 그 물건의 수로 본다 */
const crowded = (ctx, text, names, n) => byHeads(text, n) && !VISIT.test(ctx.canon.industry || '') && !STUDIO.test(ctx.canon.industry || '') && !(SERVES.test(ctx.canon.industry || '') && says(text, n, new RegExp(`(${NUMBER})\\s*(?:명|인)\\s*분`, 'g'))) && ![...names.filter(Boolean).sort((a, b) => b.length - a.length).reduce((t, name) => t.replace(new RegExp(spaced(name), 'gi'), HERE), String(text).normalize('NFKC')).matchAll(new RegExp(`${HERE}\\s*(?:[을를은는]\\s*)?(${NUMBER})\\s*(?:명|인|사람)|(${NUMBER})\\s*(?:명|인|사람)\\s*분?\\s*(?:의\\s*)?${HERE}`, 'g'))].some(m => valueOf(m[1] || m[2]) === n);
/* 그 수를 가격표의 세는 말로 세셨는지(「티셔츠 30장」의 장, 「둘이서」의 명) */
const tallied = (text, n, per) => { const unit = UNITS.find(u => u.includes(per)) || [per]; return n === 1 || says(folk(String(text).normalize('NFKC')), n, new RegExp(`(?:(?<![가-힣])|(?=\\d))(${NUMBER})\\s*(?:${(unit === PERSONS ? [...unit, '분', '사람'] : unit).join('|')})`, 'g')); };
const PEOPLED = new RegExp(`(?<![가-힣\\d.,])(${NUMBER})\\s*(?:명|사람|인(?=$|[^가-힣]|이|으로|예약|입|정)|분(?=$|[^가-힣]|이|입|정|쯤|으로))`, 'g');
/* 한 분씩 받는 가게(네일, 미용실, 클래스)에서 「커트 두 명이요」는 두 분의 값이다. 사람 수를 한 번만, 또렷이 말씀하셨을 때만 그렇게 셈한다. 「단체」나 「커플」처럼 여럿의 값인 상품은 그대로 둔다 */
function forHeads(row, text) {
  if (!row) return null;
  const s = folk(String(text).normalize('NFKC')), own = s.replace(new RegExp(spaced(row.item), 'gi'), HERE), said = [...own.matchAll(HEADED)], n = said.length === 1 ? valueOf(said[0][1]) : 0;
  return row.by || !(n > 1) || n > 20 || !placed(own, said[0].index, said[0][0].length, [row.item], { people: true }) || COMPANY.test(s) || PER_HEAD.test(row.item) || /단체|커플|가족|그룹|패밀리|\d\s*(?:인|명)/.test(row.item) ? null : { item: `${row.item} ${said[0][0].replace(/이서$/, '').trim()}`, price: row.price * n, by: row.item, n };
}
/* 맡기실 물건의 수. 「에어컨 2대 청소요」, 「액정 수리 2대요」처럼 상품의 말 바로 뒤에 센 수다. 「차 2대 주차 되나요?」의 2대는 아니다 */
function handed(row, text) {
  // 「세 마리 다 위생미용이요」는 어디에 적으셨든 맡기실 아이의 수다
  const pets = [...new Set([...String(text).normalize('NFKC').matchAll(new RegExp(`(?:(?<![가-힣])|(?=\\d))(${NUMBER})\\s*마리`, 'g'))].map(m => valueOf(m[1])))];
  if (pets.length === 1 && pets[0] > 1) return pets[0];
  const words = row.item.split(/\s+/).filter(w => flat(w).length > 1).map(w => esc(w.normalize('NFKC'))), m = words.length ? new RegExp(`(?:${words.join('|')})\\s*(${NUMBER})\\s*(?:대|개|건|곳|군데|벌|켤레|자리|쌍|마리)(?![가-힣]*(?:형|용))`, 'i').exec(String(text).normalize('NFKC')) : null;
  return m ? valueOf(m[1]) : 0;
}
const PER_HEAD = /(?:^|[\s(])(?:1|한)\s*(?:인분?|명|분)\s*(?:당|기준)?\)?$|(?:^|[\s(])인당\)?$/;
/* 이름 없이 크기나 수만 적은 가격표의 줄(「2호 55,000원」, 「10개 9,000원」) */
const TOKEN = `(?:${NUMBER}\\s*(?:호|구|조각|컷|시간|박|회|송이|다발|${UNITS.flat().join('|')})|반\\s*되|[대중소특]|[대중소]형)`, NAMELESS = new RegExp(`^${TOKEN}$`, 'i'), BASED = new RegExp(`^(.+?)\\s+${TOKEN}$`, 'i');
/* 가격표를 읽는 쪽이 어느 상품의 값인지 몰라 상품으로 세우지 않은 그런 줄 가운데, 손님이 그 크기나 수를 말씀하셨거나 그 수만큼 찾으시는 것 */
const adrift = (canon, text, count) => priceRows(canon).filter(v => !v.item).map(v => ROW_PRICE.exec(v.line)).filter(m => m && NAMELESS.test(m[1].trim())).map(m => ({ item: m[1].trim(), price: Number(m[2].replace(/,/g, '')) }))
  .find(x => new RegExp(`(?<![\\d.,])${spaced(x.item)}(?!\\d)`, 'i').test(mend(text)) || /^\d+\s*(?:개|장|매|부|구|송이|조각)$/.test(x.item) && count >= Number.parseInt(x.item, 10) && Number.parseInt(x.item, 10) > 1);
/* 크기나 양을 뺀 이름만 부르신 상품들. 「원데이클래스 저 혼자 갈게요」의 원데이클래스는 「원데이클래스 1인」이다 */
const TASK = /^(?:세탁|청소|체험|수업|과외|레슨|클래스|촬영|수리|관리|시공|설치|대여|번역|통역)$/, taskOf = item => { const w = item.trim().split(/\s+/); return w.length > 1 && TASK.test(w.at(-1)) ? w.slice(0, -1).join(' ') : ''; };
const basesIn = (menu, text) => { const names = [...new Set(menu.flatMap(row => [BASED.exec(row.item)?.[1].trim(), taskOf(row.item)]).filter(x => x && flat(x).length > 1))].filter(name => named([{ item: name }], text).rows.length); return names.filter(name => !names.some(x => x !== name && x.includes(name))); };
/* 가격표의 상품을 부르실 만한 이름 모두. 크기나 양을 뺀 이름(「꿀떡」, 「꽃바구니」)은 그 이름이 든 상품 모두(of)를 가리킨다 */
function callings(menu) {
  const all = new Map();
  for (const row of menu) for (const name of new Set([row.item, measure(row.item)?.base, BASED.exec(row.item)?.[1], taskOf(row.item), GRADE.exec(mend(row.item))?.[1]])) if (name && flat(name).length > 1) { const x = all.get(flat(name)); if (x) x.of.push(row); else all.set(flat(name), { item: name.trim(), of: [row] }); }
  return [...all.values()];
}
const CROWD = /(?<![가-힣])(?:둘이|셋이|넷이|여럿|커플|부부|단체)|(?<![가-힣])(?:두|세|네|다섯|여섯|[2-9]|\d{2,3})\s*(?:분|명|사람)(?!\s*(?:정도|쯤|이면|만에|뒤|후|전|거리|걸))|(?:친구|남친|여친|남편|신랑|아내|와이프|엄마|아빠|부모님?|언니|동생|누나|오빠|형|딸|아들|아이|애기?|가족|식구|동료|직원)(?:들)?(?:이?랑|와|과|하고|끼리)/;
/* 「마카롱 세트」만 파는 가게에 「마카롱 20개요」는 스무 세트가 아니다 */
const SETS = /[세셋]트|박스|상자|팩|묶음|꾸러미|봉지/, apiece = (row, text) => !!row && SETS.test(row.item) && !SETS.test(text) && [...text.matchAll(new RegExp(`(?:(?<![가-힣])|(?=\\d))(${NUMBER})\\s*(?:개|알|조각|송이)(?!월|별)`, 'g'))].some(m => valueOf(m[1]) > 1);
const boxed = (row, text) => !!row && !INNER.test(row.item) && !PACKED.test(row.item) && INNER.test(text) || single(row, BOXED.exec(text)?.[2]) && !PIECES.test(text) || apiece(row, text);
/* 앞에서 읽은 상품(rows) 말고 줄여 말한 다른 상품. 「딸기 케이크 1호 하나랑 초코도 하나」, 「1호 하나, 2호 하나」.
   more는 함께 찾으시는 상품이다. 수를 적었거나 묻는 말이 아닌 자리에 있는 것이고, as는 글에 적힌 꼴, sure가 false면 어느 상품인지 고르지 못한 것이다.
   낱말이 다 있지 않으면 끝 낱말이 글에 있는 것 하나일 때만 고른다. 「바구니 하나」는 「생화 바구니」지만, 「초코 케이크 하나」는 「초코 쿠키」가 아니다.
   ask는 값만 물으신 상품이다(「2호는 얼마예요?」). 나머지 말은 답하지 못한 말(unanswered)에 남는다 */
const HOW_MANY = /^.{0,8}?(?:\d{1,3}(?:개|판|상자|박스|세트|병|다발|봉지|장)|한개|두개|세개|네개|한판|두판|한다발|두다발|하나|둘|셋|넷)/, COSTS = '얼마|얼만|가격|비용|단가|요금|금액|견적만|(?<![가-힣])값(?=[은이을도만요]|\\s|$|[?？])', PRICE = new RegExp(`${COSTS}|견적`);
/* 「마카롱 5개는 가격만 알려주세요」, 「2호 하나는 얼마인지 궁금해요」. 수를 적으셨어도 값만 물으신 말이다 */
const JUST_PRICE = new RegExp(`${HOW_MANY.source}(?:정도|쯤)?(?:(?:이?면|[은는]).{0,4}?|에|의)?(?:얼마|얼만|가격|비용|단가|요금|금액|값|견적만)`), JOINED = /(?:하고|이?랑|[와과]|그리고)요?,?\s*$|,\s*$/;
function besides(W, menu, rows, text, loose) {
  const more = new Map(), ask = new Set();
  if (!rows.length) return { more, ask: [] };
  const split = row => row.item.split(/\s+/).map(flat).filter(Boolean), head = x => x.words.filter(w => !/^\d/.test(w)).at(-1) || '', known = new Set(rows.flatMap(split)), names = rows.map(row => new RegExp(spaced(row.item), 'gi'));
  const mine = w => w.length > 1 && !known.has(w) && !NOT_NAME.test(w) && (SIZE.test(w) || !/^\d/.test(w)), left = menu.filter(row => !rows.includes(row)).map(row => ({ row, words: split(row) }));
  // 「2호」와 「바구니」는 앞에 수가 붙어 있으면(「12호」, 「두 바구니」) 상품이 아니다
  const found = w => (SIZE.test(w) || W.ASK_UNITS.includes(w) ? '(?<![\\d한두세네섯곱덟홉열])' : '') + spaced(w), rest = [...known].filter(w => w.length > 1).map(spaced).join('|');
  for (const line of String(text).normalize('NFKC').split(/(?<=[?!.~])\s+|\n+/)) {
    const body = flat(names.reduce((t, re) => t.replace(re, ' | '), line)), at = w => body.search(new RegExp(found(w)));
    for (const w of new Set(left.flatMap(x => x.words).filter(mine))) {
      if (at(w) < 0) continue;
      const after = body.slice(at(w)), many = HOW_MANY.test(after) && !(JUST_PRICE.test(after) && !body.includes('|')), hits = left.filter(x => x.words.includes(w)), whole = hits.filter(x => x.words.every(v => known.has(v) || !mine(v) || at(v) >= 0)), picks = whole.length ? whole : hits;
      if (PRICE.test(line) && !many && !loose) for (const x of picks) ask.add(x.row);
      else if (many || loose || !ASKING.test(line)) for (const x of picks) more.set(x.row, { as: found(w) + (rest ? `(?:\\s*(?:${rest}))*` : ''), sure: !loose && picks.length === 1 && (whole.length === 1 || at(head(x)) >= 0) });
    }
  }
  return { more, ask: [...ask].filter(row => !more.has(row)) };
}
/* 이름을 다 적으셨어도 값만 물으신 상품(「프로필 부탁드려요. 가족사진은 얼마예요?」의 가족사진). 부탁하신 상품이 따로 있을 때만 가른다. 그 이름이 나온 마디가 모두 값을 묻는 말이고, 수를 세거나 부탁하는 말이 없어야 한다.
   「견적 부탁드려요」는 부탁이고, 「둘 다」나 「프로필도 같이요」라고 하셨으면 모두 찾으시는 것이다 */
const PIECE_AT = /(?<=[?!.~])\s+|\n+|(?<=[가-힣](?:[고구]요?|[은는인한]데요?|[으하]?면서|거든요),?)\s+/, TOLD_PRICE = /(?:얼마|얼만|가격|비용|단가|요금|금액|값|견적만)[^.!?\n]*?(?:부탁|알려\s*주|알고\s*싶|궁금|문의)[가-힣]*|(?:견적|값|가격)만\s*(?:좀\s*)?주[세시][가-힣]*/g, WISHED = /견적|주문|예약|신청|부탁|할게|할께|하겠|하려|싶|추가|포함|주세요/, ALL_OF = /[둘셋넷]\s*다(?![가-힣])|모두|전부|같이|함께|[가-힣\d]도\s*(?:요|하나|부탁|할게|예약|주문|신청|찍)/;
const COSTLY = new RegExp(COSTS);
function priceOnly(rows, text) {
  if (rows.length < 2 || ALL_OF.test(text)) return [];
  // 두 상품을 한 마디에 적거나 이어 적고 얼마인지 물으셨으면(「쿠키 10개, 마카롱 5개는 얼마예요?」), 또 저마다 얼마인지 물으셨으면 모두 찾으시는 것이다
  const names = new Map(rows.map(row => [row, new RegExp(called(row.item), 'i')])), parts = String(text).normalize('NFKC').split(PIECE_AT).flatMap(s => s.split(/(?<=[가-힣](?:요|니다)),?\s+/)), only = rows.filter(row => {
    const mine = parts.map((s, i) => ({ s, m: names.get(row).exec(s), i })).filter(x => x.m), rest = parts.filter(s => [...names].some(([x, re]) => x !== row && re.test(s)));
    return mine.length > 0 && mine.every(({ s, m, i }) => {
      const after = s.slice(m.index + m[0].length), counted = HOW_MANY.test(flat(after)) && !(JUST_PRICE.test(flat(after)) && !rest.includes(s) && !JOINED.test(parts[i - 1] || '') && rest.some(x => !PRICE.test(x)));
      return COSTLY.test(s) && !WISHED.test(s.replace(TOLD_PRICE, ' ')) && !counted || /^\s*(?:은|는)?\s*요?\s*\?/.test(after);
    });
  });
  return only.length < rows.length ? only : [];
}
/* ── 주문에서 빼는 말 ── 안 하겠다거나 따로 하겠다는 말(NO), 다음으로 미루거나 정하지 못했다는 말(LATER), 지난번에 했다는 말(PAST_AT과 PAST_ACT).
   SELF는 손수 하시겠다는 말이다. 이런 말만 들은 상품은 찾으시는 것에서 뺀다(without). 금액에 닿았는데 셈에 넣지 못한 것이 있으면 견적을 비운다(solio-reply-sure.cjs). 「달지 않게」, 「안 맵게」, 「다음에 또 올게요」는 빼는 말이 아니다 */
const NO = ['(?<![가-힣])(?:안|못)\\s*(?:할|해|하|합|함|받|넣|주|찍|시[키킬켜]|살|사[려고도]|써|쓸|쓰|꽂|들어|정|원)', '(?:넣|꽂|주|하|받|찍|빼|사|싶)지\\s*(?:마|말|못|않(?![게은]))', '원(?:하지|치)\\s*않', '빼(?!빼|곡)|뺄|뺀|뺐|제외|생략|필요\\s*(?:는|도|가)?\\s*(?:없|하지)|없이|없어도|없앨|없애|없던', '(?:생각|관심|의향|마음)(?:이|은|도)?\\s*없',
  '(?<![가-힣])됐[어습고구네]|(?<![가-힣])패스(?![트포워])|사양(?=할|하|이?요|합)|거절|취소|철회|스킵|포기|보류|별로(?=요|예요|이|일|$|[^가-힣\\s])|넘어갈|말[고구아]|그만(?!큼)|관[두둘]|대신|아니(?:고|구|라)|어려울\\s*(?:것|거|듯)|힘들\\s*(?:것|거|듯)', '다른\\s*(?:데|곳|집|가게|샵)에?서\\s*(?:할|하|받|찍|살|구)'].join('|');
const SELF = '(?:제가|저희가|직접|알아서|따로|셀프로?)\\s*(?:할|하겠|준비|가져|챙|살게|구할|구매|만들|꽂|갖고|붙일)|집에?서\\s*(?:할|하|받|찍|살|준비|구)|집에\\s*(?:도\\s*)?있|다른\\s*(?:데|곳|가게|업체)(?:에서?|에다가?)?\\s*(?:이미\\s*)?(?:(?:예약|주문|구매|구입)(?:을|를)?\\s*(?:했(?=고|어|습|으니|거든)|해\\s*[뒀놨])|(?:샀|맞췄)(?=고|어|습|으니|거든))';
const LATER = ['(?<![가-힣])(?:다음|담|나중|추후|차후)(?:번|\\s*기회)?(?:에|으로)(?!\\s*(?:또|도|뵐|봬|뵙|다시\\s*(?:연락|문의)|연락|전화|문의|찾으러|픽업))|나중으로', '고민(?!하다|했|\\s*끝)|미정|(?:바뀔|달라질)\\s*(?:수|지)|유동적', '(?:[가-힣]*[할갈볼살쓸킬뺄을]지)(?:는|도)?\\s*(?:말지(?:는|도)?\\s*)?(?:고민|모르|몰라|아직|못|안|정하|결정|생각)|[할갈볼살킬뺄을]까\\s*말까', '생각\\s*(?:좀\\s*)?해\\s*(?:볼|봐야|보고|보려|보겠)|정해지|정하[면고]|정할(?!\\s*수)|상의|의논|물어보고|여쭤보고|글쎄'].join('|');
const NOT_YET = '아직\\s*(?:[가-힣]+\\s+)?(?:못|안|미정|고민|모르|정|결정|생각|확정)';
const PAST_AT = '(?<![가-힣])(?:지난\\s*번|저번|지난\\s*(?:주|달|해)|작년|예전|얼마\\s*전|며칠\\s*전|엊그제|어제|이미|벌써|전)(?:에도?|에는|엔)?', PAST_ACT = '[가-힣]*[았었했였갔왔봤샀됐렸졌](?!던)';
/* 상품 이름과 빼는 말 사이에 올 수 있는 말(「손 케어는 이번에는 그냥 안 할게요」) */
const MEANWHILE = '(?:은요|는요|은|는|을|를|도|이|가)?\\s*,?\\s*(?:(?:그냥|별로|일단|우선|아예|굳이|따로|역시|아마|아무래도|좀|저는|전|제가|저희는|추가(?:는|도|로)?|서비스(?:는|도)?|시술(?:은|도)?|이번(?:에는|에|엔|엔요)?|오늘은|지금은|예약(?:은|도)?|주문(?:은|도)?|(?:받는|하는|찍는)\\s*(?:건|거는?|것은|걸로))\\s*)*';
const AND_SO = '[가-힣]*(?:\\s*(?:중[이입인]|해\\s*[볼봐보주]|주[세시셔]|할게|할께|할래|하겠|하려|돼요|됩니다|될\\s*것\\s*같|[가-힣]*정[했하할]|받[을았]|했)[가-힣]*)*';
const LEFT = `${MEANWHILE}(?:${NO}|${SELF.replace('가져', '가져(?!\\s*[가갈])')}|${LATER}|${NOT_YET}|${PAST_AT}\\s*(?:[가-힣]+\\s+)?${PAST_ACT})${AND_SO}`, DID_BEFORE = `${PAST_AT}\\s*(?:[가-힣]+\\s+)?`, DID = `(?:은|는|을|를|도)?\\s*(?:[가-힣]+\\s+)?${PAST_ACT}${AND_SO}`, LEFT_OUT = new RegExp(`^${LEFT}`), DONE_BEFORE = new RegExp(`${DID_BEFORE}$`), DONE = new RegExp(`^${DID}`);
const cutOut = (names, text) => names.reduce((t, name) => t.replace(new RegExp(`${called(name)}${LEFT}|${DID_BEFORE}${called(name)}${DID}`, 'gi'), ' '), text);
/* 값만 물으신 상품에 붙은 수(「마카롱 5개는 얼마예요?」)를 걷은 글. 그 5개를 찾으시는 상품의 수로 세지 않는다 */
const ITS_COUNT = `\\s*(?:${NUMBER}\\s*(?:${[...THING, ...SOME].join('|')})|하나|둘|셋|넷)(?:\\s*(?:정도|쯤))?`;
const uncount = (menu, text) => (PRICE.test(text) ? priceOnly(named(menu, text).rows, text).reduce((t, row) => t.replace(new RegExp(`(${called(row.item)}(?:[은는도이가])?)${ITS_COUNT}(?:에(?![가-힣]))?`, 'gi'), '$1'), text) : text);
/* 글에 든 상품 가운데 모든 자리에서 그런 말만 들은 것을 걷은 글(text)과 그 이름들(off). 남는 상품이 없으면 걷지 않는다. 「손 케어도 빼면 되나요?」처럼 물으신 말은 보지 않는다 */
function without(menu, text) {
  const rows = named(menu, text).rows;
  if (rows.length < 2) return { text, off: [] };
  const parts = String(text).split(PIECE_AT).filter(s => s?.trim()), cuts = new Map(rows.map(row => {
    const name = new RegExp(called(row.item), 'gi'), list = parts.flatMap(s => [...s.matchAll(name)].map(m => {
      const after = s.slice(m.index + m[0].length), cut = /[?？]\s*$/.test(s) || QUERY.test(s) ? null : LEFT_OUT.exec(after)?.[0] || DONE_BEFORE.test(s.slice(0, m.index)) && DONE.exec(after)?.[0];
      return cut ? m[0] + cut : '';
    }));
    return [row, list.length && list.every(Boolean) ? list : null];
  })), off = rows.filter(row => cuts.get(row));
  return !off.length || off.length === rows.length ? { text, off: [] } : { text: off.flatMap(row => cuts.get(row)).reduce((t, s) => t.replace(s, ' '), String(text)), off: off.map(row => row.item) };
}
/* 크기를 여쭌 뒤 「1호요」라고만 답하면, 앞에서 하신 말과 합쳐 하나로 정해지는 상품을 찾는다 */
function pick(menu, guess, text) {
  const g = flat(guess), t = flat(text), rows = !g ? [] : menu.filter(row => {
    const grade = GRADE.exec(row.item);
    if (grade) return flat(grade[1]).includes(g) && new RegExp(`${level(grade[2])}|(?:^|[\\n,.])\\s*(?:(?:크기|사이즈|등급)(?:는|은)?\\s*)?${grade[2]}${tail(grade[2])}`).test(mend(text));
    const left = flat(row.item).replace(g, '');
    return left && left !== flat(row.item) && t.includes(left) && ownAmount(row, text);
  });
  return rows.length === 1 ? rows[0] : null;
}
/* 크기만 말씀하셨으면(「1호로 생각하고 있어요」) 그 크기의 값만 남긴다 */
function sized(list, text) {
  const sizes = [...String(text).normalize('NFKC').matchAll(/(?<![\d.])(\d{1,2})\s*호(?!선|실|점|차|텔)/g)].map(m => m[1] + '호');
  const rows = sizes.length ? list.filter(row => row.item.split(/\s+/).some(w => sizes.includes(flat(w)))) : [];
  return rows.length ? { rows, sizes } : { rows: list, sizes: [] };
}
/* 「주말 추가금 50,000원」, 「야간 할증 30,000원」처럼 때에 따라 붙는 값. 부탁하는 물건이 아니라서 손님께 「함께 원하시면」이라고 여쭙지 않는다.
   견적에 넣을지는 사장님이 정하시므로 셈에 더하지 않고, 받으실 때(date, time)에 해당하면 그 줄을 돌려주어 알린다. 언제 붙는지 앱이 모르는 것(성수기)은 늘 돌려준다 */
const WHEN_FEE = /주말|[월화수목금토일]요일|휴일|명절|연휴|성수기|시즌|크리스마스|성탄|연말|연초|야간|심야|새벽|이른|급행|급건|긴급|당일|특급|빠른/, OFF_DAYS = /-(?:01-01|03-01|05-05|06-06|08-15|10-03|10-09|12-25)$/;
function whenFees(canon, { date = '', time = '', today = '' }) {
  const day = date ? new Date(date).getUTCDay() : -1, near = date && (Date.parse(date) - Date.parse(today)) / DAY;
  const on = [[/주말/, day === 0 || day === 6], [/[월화수목금토일]요일/, null], [/휴일|명절|연휴/, day === 0 || OFF_DAYS.test(date)], [/크리스마스|성탄/, /-12-2[45]$/.test(date)], [/연말/, /-12-(?:2\d|3[01])$/.test(date)], [/연초/, /-01-0\d$/.test(date)],
    [/야간|심야/, !!time && time >= '18:00'], [/새벽|이른/, !!time && time < '09:00'], [/급행|급건|긴급|특급|빠른/, !!date && near < 2], [/당일/, !!date && near === 0]];
  return priceLines(canon).filter(line => {
    const said = /^(.{1,40}?)\s*(?:추가\s*(?:금|요금)|할증|가산)/.exec(line)?.[1];
    if (!said || !WHEN_FEE.test(said) || /(?<!\d)0\s*원|없음|무료/.test(line)) return false;
    const mine = on.filter(([re]) => re.test(said));
    return !mine.length || mine.some(([re, yes]) => (yes === null ? [...said.matchAll(/([월화수목금토일])요일/g)].some(m => '일월화수목금토'[day] === m[1]) : yes));
  });
}

/* ── 물건의 이름 ── 앞에 붙은 사연(「졸업식 꽃다발」)과 꾸밈말(「예쁜 케이크」)은 이름이 아니다. 가격표의 물건과 같은 갈래(케이크, 꽃다발, …사진)일 때만 이름으로 부른다 */
const EVENT = '(?:졸업|입학|생일|생신|돌잔치|첫돌|백일|결혼|웨딩촬영|예식|기념일|환갑|칠순|팔순|집들이|개업|오픈|프로포즈|행사|이벤트|파티|모임|잔치|회사|단체|선물|답례|어버이날|어린이날|스승의날|크리스마스|성탄절|연말|연초|송년회|신년회|워크숍|세미나|발렌타인|화이트데이|빼빼로데이|당일|전날)(?:식|품|용|기념|데이)?';
const NOT_NAME = new RegExp(`^(?:${EVENT}|레터링|매주|매일|매달|매월|정기|이번|다음|오늘|내일|기본|일반|보통|제일|가장|추천|인기|하얀|빨간|노란|파란|검은|비싼|싼)$|(?:는|은|을|를|의|고|며|면|게|한|운|른|쁜|큰|된|할|던|도|랑|와|과)$`);
/* 이름에 붙여 적었어도 다른 물건이 되지 않는 말: 쓰임새(「생일케이크」), 「수제쿠키」, 띄어쓰기를 빠뜨린 앞 말의 끝(「안녕하세요케이크」, 「2개케이크」) */
const STUCK = new RegExp(`(?:${EVENT}|돌|수제|기본|일반|요|니다|\\d(?:호|개|시|일)?)$`);
/* 물건의 이름으로 읽었지만 이름이 아닌 말(「가능한지도」) */
const NOT_ITEM = /(?:는지|은지|한지|인지|을지|ㄹ지)도?$|(?:나요|까요|세요|어요|아요|해요|니다|하면|으면|되면|이면|정도|라고|다고|전에도?|뒤에|후에)$|^(?:가능|되는|되나|있|없|얼마|어떻|어떤|어떨|언제|혹시|그냥|같이|함께|이거|그거|저거|이것|그것|여기|거기|문의|견적|주문|예약|픽업|수령|방문|처음|이번에|저번에|지난번|빨리|급하|바로|미리|예쁘게|이쁘게|시작(?=$|이|은|부터|시간|하))/;
function kindsOf(W, menu) {
  const lasts = menu.map(row => row.item.split(/\s+/).map(flat).filter(w => w && !SIZE.test(w) && !W.ASK_UNITS.includes(w) && !/^\d/.test(w)).at(-1)).filter(Boolean), out = new Set(lasts);
  for (const a of lasts) for (const b of lasts) if (a !== b) for (let n = Math.min(a.length, b.length) - 1; n > 1; n--) if (a.slice(-n) === b.slice(-n)) { out.add(a.slice(-n)); break; }
  return [...out];
}
/* { name, clean }: clean이면 「말씀하신 당근 케이크는 상품에 없습니다」라고 답할 만큼 또렷한 이름이다 */
function headOf(W, menu, guess) {
  const words = String(guess || '').trim().split(/\s+/).filter(Boolean), keep = [];
  while (words.length && /^(?:촬영|제작|주문|예약|의뢰|구매|상품|제품)$/.test(words.at(-1)) && words.length > 1) words.pop();
  for (const w of words.reverse()) { if (keep.length && (NOT_NAME.test(w) || !/^[\p{L}\p{N}]+$/u.test(w))) break; keep.unshift(w); }
  const name = keep.join(' '), last = keep.filter(w => !SIZE.test(flat(w))).at(-1) || '';
  return { name: name.replace(/(?<=[가-힣])[을를]$/, '').replace(/^.$/, ''), clean: name.length < 21 && keep.length < 4 && kindsOf(W, menu).some(k => flat(last).endsWith(k)) };
}
/* 「도시락 케이크도 만드시나요?」, 「여권사진도 찍나요?」. 주문한다는 말이 없어 이름을 읽지 못한 글에서 찾는다 */
const SELLS = /((?:[가-힣A-Za-z0-9]+\s+){0,2}[가-힣A-Za-z0-9]+?)\s*(?:도|은|는|을|를)?\s*(?:만드시|만드|만들어\s*주시|하시|파시|파|판매하시|판매하|취급하시|찍으시|찍|있으시|있)(?:나요|는지|는가요|을까요)/;
function sells(W, menu, text) {
  for (const line of String(text).normalize('NFKC').split(/[.!?~\n]+/)) {
    const guess = SELLS.exec(line)?.[1]?.replace(/^(?:안녕하세요|혹시|저기요|사장님)\s+/, ''), head = guess && !NOT_ITEM.test(guess) ? headOf(W, menu, guess) : null;
    if (head?.clean) return head.name;
  }
  return '';
}

/* ── 케이크에 넣을 글 ── 따옴표로 적으셨거나 케이크에 적을 만한 말(CHEER)이 든 것만 문구로 읽는다. 「문구는 생일 축하해로 부탁드려요」, 「레터링으로 엄마 사랑해요 써 주세요」, 「생일 축하해 레터링 부탁드려요」.
   「문구는 됐어요」, 「글씨는 흰색으로 해 주세요」, 「문구는 사진 참고해 주세요」는 케이크에 적을 말이 아니다. 문구로 옮기지 않고 그 문장을 사장님께 보인다 */
const NOUN = '(?:레터링|문구|글씨|글자|메시지)', ABOUT = `${NOUN}(?:\\s*(?:문구|글씨|글자|내용))?(?:으로는|로는|에는|으로|로|는|은|를|을|에)?\\s*(?:[:：]\\s*)?`, WRITE = '(?:부탁|해\\s*주|넣어|써\\s*주|적어|새겨|할게|할께|하겠|정했)';
const CHEER = /축하|생일|생신|사랑|감사|고마|고맙|땡큐|새해|복\s*많|오래\s*오래|만수무강|보고\s*싶|반가|결혼|졸업|합격|백일|돌(?:$|\s|잔치)|행복|건강|[파화]이팅|힘내|응원|수고|기념|주년|승진|취[업직]|개업|번창|대박|꽃길|은퇴|퇴[임직]|입[학대]|전역|환영|영원|평생|최고|해피|메리|^(?:사랑하는\s|우리\s)?[가-힣]{2,3}[아야이]\s|happy|birth|love|congrat|thank|merry|best|[♥♡]/i;
/* 적을 말이 아니라 적는 법이나 부탁인 말 */
const STYLE = /색|체$|줄$|줄로|펜|크기|크게|작게|가운데|중앙|위쪽|아래|영[어문]|한[글자]|간단|짧|예쁘|이쁘|귀[엽여]|깔끔|알아서|추천|아무|적당|대충|느낌|관련|문구|글귀|멘트/, OTHER_SAY = /이름|날짜|하트|그림|로고|캐릭터|숫자|나이|사진|참고|첨부|직접|제가|나중|미정|아직|정[해하]|고민|생각|보낼|보내\s*드|알려|연락|카톡|메일|파일|[다라]는|같은|말[로을]?$|라서?$|때문|필요|없|안\s|못|빼|얼마|가능|되나|될까|무료|추가|상관|[?？]/;
/* 넣지 않겠다고 하신 말(「문구는 생략해 주세요」, 「레터링 없이요」, 「문구는 됐어요」). 그 말만 걷고, 뒤에 이어 하신 부탁(「필요 없고 초 3개 넣어 주세요」)은 남긴다 */
const LETTER_OFF = new RegExp(`${NOUN}(?:는|은|를|을|도)?\\s*(?:[:：]\\s*)?(?:따로\\s*)?(?:생략|빼|뺄|뺍|제외|없|필요\\s*(?:없|하지)|안\\s*(?:넣|들어|해|하|할|적|써|쓰|쓸|새)|넣지|하지|적지|쓰지|괜찮|됐|패스|사양|스킵|[xX](?![a-zA-Z]))[가-힣]*(?:\\s*(?:주[세시셔]|돼|되|될|않|마|말|할게|해도|하셔도|부탁|좋|괜찮|상관)[가-힣]*)*`, 'g');
const QUOTED = new RegExp(`${NOUN}[^"'“‘「『\\n.!?]{0,14}["'“‘「『]([^"'“”‘’「」『』\\n]{1,40})["'”’」』]|["'“‘「『]([^"'“”‘’「」『』\\n]{1,40})["'”’」』]\\s*(?:이?라고|이?라는|으?로)?\\s*(?:좀\\s*)?(?:${NOUN}|적어|써|새겨|넣어)`);
/* 뒤에 붙은 「요」는 「사랑해요」의 것이면 문구에 남긴다 */
const SAYS = [new RegExp(`${ABOUT}(?=\\S)([^"'“”‘’「」『』\\n.?]{2,40}?)\\s{0,3}(?:이?라고|으?로|이요|(?<![해려워아어여줘세봐])요)?\\s*(?:좀\\s*)?${WRITE}`, 'g'), new RegExp(`${ABOUT}(?=\\S)([^"'“”‘’「」『』\\n.?!~]{2,40}?)\\s{0,3}(?:입니다|이에요|예요)?\\s*(?=[.!~\\n]|$)`, 'g')];
const BEFORE = new RegExp(`([^"'“”‘’「」『』\\n.,?!:]{2,40}?)\\s{0,3}(?:(?:이?라는|이?라고)\\s*)?${NOUN}(?:를|을|도|로|만)?\\s*(?:좀\\s*)?(?:넣|추가|부탁|새겨|써|적|해\\s*주|할게|가능|되|될)|([^"'“”‘’「」『』\\n.,?!:]{2,40}?)\\s{0,3}이?라고\\s*(?:좀\\s*)?(?:레터링|적어|써|새겨|넣어)`, 'g'), SPOKEN = /(?:축하|사랑|감사|행복|건강)(?:해|하[자세]|합|드)|고마워|고맙|happy\s*birth|congrat|love\s*you/i;
/* 문구 뒤에 붙은 손님의 말끝(「생일 축하해로요」, 「축하해만」, 「사랑해 이렇게」)과, 「생일 축하해이고 초는 3개요」처럼 이어 하신 다른 부탁은 케이크에 적을 말이 아니다. 뗀 부탁은 답하지 않은 말로 보인다 */
const SAID_SO = /\s*(?:(?:으로|(?<![서바새따])로|이?라고|이렇게|이런\s*식으로|이걸로|그대로)(?:\s*(?:만|좀))?(?:요|해\s*주[가-힣]*)?|(?<![너나신리])만|정도(?:면|로)?(?:요|\s*(?:돼|되|됩|좋|충분|괜찮)[가-힣]*)?|이고요?|이구요?)$/, NEXT_ASK = /(?:이고요?|이구요?|이며|(?:이?라고|으?로)\s*(?:하|해|넣|적|써)[가-힣]*(?:\s*주시?)?고)?,?\s+(?=(?:그리고\s*|또\s*)?(?:초|촛불|폭죽|토퍼|픽업|포장|배달|배송|보냉|쇼핑백|카드|주소|계좌|영수증|숫자\s*초)(?:[는은도를을](?=\s|요|$)|\s|\d))|(?:이고요?|이구요?)\s+/;
const trimSay = v => { let s = v, was = ''; const at = NEXT_ASK.exec(s); if (at && at.index > 1 && CHEER.test(s.slice(0, at.index))) s = s.slice(0, at.index); while (s !== was && s.replace(SAID_SO, '').length > 1 && CHEER.test(s.replace(SAID_SO, ''))) { was = s; s = s.replace(SAID_SO, ''); } return s.trim(); };
/* 견적에 넣은 문구를 손님 글에서 걷는다. 뒤에 붙은 말끝(「생일 축하해로요」)까지 답한 말이다 */
const SO_SAID = new RegExp(`^(?:${SAID_SO.source.slice(0, -1)})(?![가-힣])`), unletter = (line, letter) => { const at = line.indexOf(letter); return at < 0 ? line : `${line.slice(0, at)} ${line.slice(at + letter.length).replace(SO_SAID, ' ')}`; };
/* 글에 적힌 넣을 말과, 넣을 말인지 알 수 없어 그대로 보여 드릴 말이 있는지(odd), 무엇을 적을지는 말씀하지 않고 넣고 싶다고만 하셨는지(wish).
   「아 문구는 "축하해"로 할게요」처럼 고쳐 말씀하셨으면 뒤의 말을 쓰고 앞의 말은 was에 둔다. 고치신 것이 아닌데 서로 다른 말을 적으셨으면(「앞에는 "사랑해", 뒤에는 "고마워"」) 정하지 않는다(clash) */
const AMENDS = /(?:^|\s)(?:아니[요다]?|아뇨|아+|앗|참|아차|죄송[가-힣]*)[\s,]|정정|수정|변경|바꿔|바꿀|바꾸|말고/;
function letteringIn(text) {
  const s = String(text).replace(LETTER_OFF, ' '), q = QUOTED.exec(s), own = raw => { const v = trimSay(raw); return CHEER.test(v) && !STYLE.test(v) && !OTHER_SAY.test(v) ? v : ''; };
  const amended = (at, end) => AMENDS.test(`${/[^.!?？\n]*$/.exec(s.slice(0, at))[0]} ${/^[^.!?？\n]*/.exec(s.slice(end))[0]}`), fixes = m => own(m[1].trim()) && amended(m.index, m.index + m[0].length - 1), spelt = SAYS.flatMap(re => [...s.matchAll(re)]).sort((a, b) => a.index - b.index);
  if (q) {
    // 「앞에는 "사랑해", 뒤에는 "고마워"라고 써 주세요」의 앞말도 케이크에 적을 만한 말이면 함께 본다
    const named = new Set([...s.matchAll(new RegExp(QUOTED.source, 'g'))].map(m => (m[1] || m[2]).trim())), list = [...s.matchAll(/["'“‘「『]([^"'“”‘’「」『』\n]{1,40})["'”’」』]/g)].map(m => ({ at: m.index, end: m.index + m[0].length, text: m[1].trim() })).filter(x => named.has(x.text) || CHEER.test(x.text)), end = list.at(-1);
    const texts = [...new Set(list.map(x => x.text))], after = spelt.filter(m => m.index > end.at && fixes(m)).at(-1), last = after ? own(after[1].trim()) : texts.length < 2 || amended(end.at, end.end) ? end.text : '';
    return { say: last, was: texts.filter(x => x !== last), odd: !last, clash: !last, wish: false };
  }
  const said = spelt.map(m => m[1].trim()), kept = [...new Set(said.map(own).filter(Boolean))], fixed = spelt.filter(fixes).at(-1), found = fixed ? own(fixed[1].trim()) : kept[0];
  if (found) return { say: found, was: fixed ? kept.filter(x => x !== found) : [], odd: false, wish: false };
  // 「생일 축하해 레터링 부탁드려요」는 앞말에서 찾는다. 상품 이름이나 다른 말이 섞였으면 정하지 않는다
  const ahead = [...s.matchAll(BEFORE)].map(m => (m[1] || m[2]).replace(/^.*(?:에|에다가?|으로|하고|이고|[은는인한]데|요|다)\s+/, '').trim()).find(v => SPOKEN.test(v) && own(v) && !/\d|케이크|주문|예약|부탁/.test(v));
  if (ahead) return { say: own(ahead), odd: false, wish: false };
  const odd = said.some(v => !STYLE.test(v) && v.replace(/^(?:도|만|좀|까지|같이|함께|추가|따로|서비스|혹시|하나|한\s*줄|꼭)+/, '').replace(new RegExp(`(?:넣|추가|부탁|가능|되|될|돼|해|하|새겨|적어|써|좀|함께|같이|꼭|요|주|싶|비용|가격|금액|얼마|알려|궁금|무료|유료|있|인가)[가-힣]*`, 'g'), '').trim().length > 1);
  return { say: '', odd, wish: !odd && new RegExp(`${NOUN}[^.!?\\n]{0,16}(?:넣|추가|부탁|가능|되|될|돼|해\\s*주|새겨|적어|써|하고\\s*싶|할게|얼마|비용|가격|금액)`).test(s) };
}
/* 우리가 여쭌 문구에 「3시요. 생일 축하해로 해 주세요」처럼 문구라는 말 없이 답하신 것. 맺음말(「감사합니다」)과 사연(「엄마 생신이라 축하해 드리려고요」, 「결혼기념일이에요」)은 문구가 아니라 지나가고, 적어 달라고 하셨는데 무엇인지 알 수 없는 것(「생일 축하한다고 적어 주세요」)은 odd로 알린다 */
const NOT_INK = /\d|[갈올찾받]게|[찾받]을|픽업|(?:이라|라서|거든|려고|려구|드리|인데|이에요|예요|입니다|저희|사장님|선생님|주[세시]|[할갈]게|싶|때문)/;
const TO_WRITE = /["'“‘「『]|(?:이?라고|으?로)\s*(?:좀\s*)?(?:해|할|적|써|새겨|넣|부탁|요)|적어|써\s*주|새겨/, storied = s => !TO_WRITE.test(s) && (NOT_INK.test(s) || !SPOKEN.test(s));
const CLOSING = /(?:감사|고맙|고마)[가-힣]*|수고[가-힣]*|(?:좋은|행복한|즐거운|편안한|따뜻한)\s*(?:하루|주말|저녁|밤|시간|연말|명절|오후)[가-힣]*(?:\s*(?:되|보내)[가-힣]*)?/g;
const IN_QUOTES = /["'“‘「『][^"'“”‘’「」『』\n]{1,40}["'”’」』]/g;
function letterBack(list, wishes) {
  const at = wishes.findLastIndex(x => x.wish), later = at < 0 ? [] : [list[at].replace(new RegExp(`^[^]*?${NOUN}[^.!?\\n]*[.!?\\n]*`), ''), ...list.slice(at + 1)];
  if (at < 0 || later.some(text => new RegExp(LETTER_OFF.source).test(text))) return null;
  // 「"감사합니다 사랑합니다"로 부탁드려요」의 감사합니다는 케이크에 적을 말이다. 따옴표 없이 「감사합니다 사랑해로 해 주세요」라고 하셨으면 인사인지 적을 말인지 알 수 없다(clash)
  let clash = false;
  const bye = s => s.replace(CLOSING, (w, i) => { if (/(?:로|라고)$/.test(w)) return w; if (CHEER.test(s.slice(i + w.length)) && TO_WRITE.test(s.slice(i + w.length))) clash = true; return ' '; });
  const quotes = [], held = later.join('\n').replace(IN_QUOTES, q => { quotes.push(q); return `\u0001${quotes.length - 1}\u0002`; }), back = s => s.replace(/\u0001(\d+)\u0002/g, (all, i) => quotes[i]);
  const said = held.split(/(?<=[.!?~])\s*|\n+/).map(s => back(bye(s)).trim()).filter(s => CHEER.test(s) && !storied(s));
  const found = [...new Set(said.map(s => [s, letteringIn('문구는 ' + s).say]).map(([s, say]) => (say && (/["'“‘「『]/.test(s) || SPOKEN.test(say) && say.length <= 20 && !NOT_INK.test(say)) ? say.replace(/(?<=[a-z!?~♡♥])(?:이?요)$/i, '') : '')))];
  return { say: !clash && found.length === 1 ? found[0] : '', odd: clash || said.length > 0 && (found.length !== 1 || !found[0]), clash };
}
const lettersOf = text => { const { say, was = [] } = letteringIn(text); return [say, ...was].filter(x => x.length > 1); };
/* 견적 비서가 「문구:」 칸에서 읽어 둔 값. 넣지 않겠다는 말이나 적는 법이면 문구가 아니다 */
const letterField = value => { const v = String(value || '').trim(); return !v || STYLE.test(v) && !CHEER.test(v) || OTHER_SAY.test(v) || /^(?:됐|패스|pass|괜찮|사양|스킵|노|no|x)/i.test(v) ? '' : v; };
/* ── 앞에서 걷는 것 ── 케이크에 넣을 글 속의 수, 「두 돌」, 함께 먹을 사람 수는 주문한 수가 아니다 */
const BIRTHDAY = /(?:첫|한|두|세|네|다섯|\d{1,2})\s*돌(?=$|[^가-힣]|이|맞|잔|을|에|생|기|축|된|인|때|날)/g;
/* 「아이 백일이라」의 백일도 수가 아니다. 백일떡처럼 파는 물건이면 그대로 둔다 */
const HUNDRED = /(?<![가-힣])백일(?=$|[^가-힣]|이|잔|상|기|을|에|날|선|파)/g;
const HEADS = /(?:\d{1,3}|몇|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*(?:명|사람|식구)(?!분)(?:이서|에서|이면|정도|쯤|이나|이고|인데|이|은|는|도)*/g;
/* 자리를 빌려주는 가게. 몇 분이 오시든 방은 하나이니 사람 수를 수량으로 세지 않는다. 가격표의 한 분 값(「도미토리 1인」)을 부르셨을 때만 센다 */
const STAY = /펜션|숙박|민박|게스트|호텔|모텔|리조트|한옥|캠핑|글램핑|파티룸|공간|장소|대관|스터디|연습실|회의실|독서실|오피스/;
const ONE_NIGHT = /(?<![\d가-힣])(?:1|한|일)\s*박(?:\s*(?:2|이)\s*일)?(?:로|만|이고|이요|요)?(?![가-힣])/g;
const byRoom = (ctx, menu, text) => STAY.test(ctx.canon.industry || '') && !menu.some(row => PER_HEAD.test(row.item) && flat(text).includes(flat(row.item.replace(PER_HEAD, ''))));
/* 「저번에 초코 케이크 먹었는데 맛있어서」의 상품은 이번에 찾으시는 것이 아니다 */
const PAST = /(?:저번|지난\s*번|예전|지난\s*주|작년|전)에[^.!?\n]{0,30}?(?:먹어\s*[봤보]|먹었|먹은|맛있|좋았|예뻤|이뻤|마음에\s*들었)[가-힣]*(?:\s*(?:너무|정말|진짜|아주)?\s*(?:맛있|좋았|좋아|예뻐)[가-힣]*)?/g;
/* 주문서처럼 번호를 매겨 적은 줄의 번호(「3. 픽업 일시: 12/30」) */
const LISTED = /^[ \t]*(?:\(?\d{1,2}\s*[.)](?!\d)|[①-⑳])[ \t]*(?=\D)/gm;
const WHO = /(?<![가-힣])(?:동아리|학교|교회|성당|유치원|어린이집|학원|사무실|부서|팀|시?부모님|가족|남자친구|여자친구|친구|남친|여친|남편|아내|와이프|엄마|아빠|어머니|아버지|어머님|아버님|아이|아기|애기|딸|아들|할머니|할아버지|동생|언니|오빠|누나|동료|직원|지인|조카|하객|어른|애들)들?(?:까지|이랑|랑|하고|와|과|께서|께|에서|이|가|은|는|의|도|한테|에게|끼리)*(?![가-힣])/g;
/* 「여자친구 줄 꽃다발」, 「어머니 드릴 케이크」 */
const GIVE = new RegExp(`${WHO.source}\\s*(?:줄|드릴|보낼)(?=\\s)`, 'g');
/* 다른 분이 찾으러 오신다는 말. 「남편이 대신 갈 거예요」의 「대신」은 주문을 바꾸는 말이 아니다 */
const COMES = '(?=\\s*(?:찾|받|가[서요려면도]|갈|픽업|수령|방문|들[르를러]))', PROXY = new RegExp(`(${WHO.source})\\s*대신${COMES}|대신\\s*(${WHO.source})${COMES}`, 'g'), stand = text => text.replace(PROXY, (all, a, b) => (a || b) + ' ');
/* 답할 것은 없어도 사장님이 아셔야 하는 말: 다른 분이 오시거나 늦으신다는 말 */
const HEADS_UP = new RegExp(`${WHO.source}${COMES}|늦(?:으면|어|을|더라도)|(?:막히|밀리)면`);
/* 「질문이 하나 있어요」, 「하나만 더 여쭤볼게요」의 하나는 주문한 수가 아니다 */
const ONE_ASK = new RegExp(`(?:질문|문의|궁금한\\s*(?:것|거|게|점)|(?:여쭤|물어|확인)[가-힣]*\\s*(?:것|거|게))[이은도]?\\s*(?:드릴\\s*(?:게|것이)\\s*)?(?:하나|[한두]\\s*가지)(?:만)?\\s*(?:더\\s*)?(?:있|드|요)[가-힣]*|(?<![가-힣])(?:하나|[한두]\\s*가지)만?\\s*(?:더\\s*)?(?:여쭤|여쭐|여쭙|물어|질문|문의|확인|궁금)[가-힣]*`, 'g');
/* 「입금은 어떻게 하나요?」의 「하나」는 수가 아니다 */
const DOES = new RegExp(`(?<=${ASKS_DO})하나`, 'g');
/* 「너무 달게 하지 마시고」, 「전화는 하지 마시고 문자로 주세요」, 「걱정하지 마세요」는 주문을 거절하시는 말이 아니다. 읽을 때만 걷고, 그 문장은 답하지 않은 말로 보인다 */
const DONTS = /(?:[가-힣]+게(?:는|만)?|(?:전화|연락|문자|걱정|염려|무리|부담|신경)(?:은|는|을|를)?)\s*하지\s*마[가-힣]*/g;
/* 「레터링은 안 할게요」, 「토퍼는 넣지 말아 주세요」는 주문을 그만두신다는 말이 아니다. 답할 것도 아니라 보내기 전에 보시게만 한다. 「배달은 안 하시나요?」는 물으신 말이다 */
const NOT_THIS = /(?:레터링|문구|글씨|글자|토퍼|(?<![가-힣])초|촛불|폭죽|포장|쇼핑백|카드|장식|데코|배달|배송|보냉백)(?:은|는|을|를|도)?\s*(?:안\s*(?:할|해|하|넣|주|받)|(?:따로\s*)?(?:넣|꽂|주|추가\s*하|하)지\s*(?:마|말))(?![가-힣\s]{0,12}(?:[나까가]요|는지|[?？]))[가-힣]*(?:\s*(?:돼|되|괜찮|주[세시셔])[가-힣]*)?/g;
/* 「연장은 안 할게요」, 「액자는 안 해도 돼요」, 「토퍼는 제가 가져갈게요」처럼 이름을 들어 사양하시거나 손수 챙기시는 것이 파는 상품도 주문 그 자체(ITSELF)도 아니면 같은 말이다. 「오늘은 안 할게요」, 「예약은 못 할 것 같아요」는 주문을 그만두신다는 말이다 */
const SPARED = /(?<![가-힣A-Za-z])([가-힣A-Za-z]{2,})(?:은|는)\s*(?:(?:이번에는?|이번엔|따로|그냥|굳이|일단|우선)\s*)*(?:(?:안|못)\s*(?:할|해|하|넣|받)|(?:제가|저희가|직접)\s*(?:직접\s*|따로\s*)?(?:가져|준비|챙|꽂|갖고))(?![가-힣\s]{0,12}(?:[나까가]요|는지|[?？]))[가-힣]*(?:\s*(?:돼|되|괜찮|주[세시셔])[가-힣]*)?/g;
const ITSELF = new RegExp(`^(?:주문|예약|구매|구입|신청|계약|의뢰|진행|촬영|시술|방문|픽업|수령|입금|결제|수업|상담|견적|거래|작업|제작|서비스|이번|오늘|내일|모레|지금|당분간|당장|요즘|저희|우리|본인|그건|이건|그거|이거|그것|이것|하나|둘|셋|모두|전부|다음|다음번|일단|주말|평일|연말|[월화수목금토일]요일)$|(?:날|달|주|에|에서|까지|부터|으로|로|한테|께|에게|이랑|하고)$`);
const spare = (names, text) => text.replace(NOT_THIS, ' ').replace(SPARED, (all, w) => (ITSELF.test(w) || new RegExp(WHO.source).test(w) || names.some(n => n && (flat(n).includes(flat(w)) || flat(w).includes(flat(n)))) ? all : ' '));
/* 「로고 디자인 시안 3개」의 3은 로고의 수가 아니다 */
const DRAFTS = new RegExp(`시안\\s*(?:은|는|을|도)?\\s*${NUMBER}\\s*(?:개|종류?|가지|안)(?![가-힣]*내)`, 'g');
/* 「1호 하나요. 2호도 하나요」처럼 앞에서 수를 세어 주문하신 뒤에 다른 상품의 이름에 붙여 적으신 「하나요」와 「친구 것도 하나요」의 「하나요」는 수다. 물음표가 있으면 하는지 물으신 것이다 */
const COUNTS_AT = /하나|둘|셋|넷|[\d한두세네]\s*개/, SHARE = new RegExp(`(?<![가-힣])${BRING}(?:\\s*(?:것|거|꺼|몫))?$`), ONE_TOO = /([가-힣A-Za-z\d]+)도\s*하나(?=[요여용](?!\s*[?？]))/g, oneToo = (menu, s) => s.replace(ONE_TOO, (all, w, at) => (SHARE.test(s.slice(0, at) + w) || COUNTS_AT.test(s.slice(0, at)) && menu.some(row => row.item.split(/\s+/).some(x => flat(x) === flat(w))) ? `${w}도 한 개` : all));
/* 「초는 큰 거 5개 작은 거 3개요」의 수는 초의 수고, 「쿠키 20개 두 상자로 나눠 주세요」의 두 상자는 담는 수다. 따로 센 수가 없으면 담는 수도 그대로 둔다 */
const CANDLES = new RegExp(`(?<![가-힣])초(?:는|은|도|를)?\\s*(?:(?:긴|짧은|큰|작은)\\s*(?:거|것|걸|초)?(?:로|으로|를|을|는|은|만)?\\s*${NUMBER}\\s*(?:개|자루)?(?:씩|이랑|랑|하고|와|,)?\\s*)+`, 'g');
const HELD = '(?:상자|박스|봉지|봉투|묶음|통|팩)', EVENLY = '(?:(?:똑같이|골고루|각각|조금씩|작게|예쁘게|잘|좀)\\s*)*', DIVIDE = '(?:나눠|나누|소분|잘라|자르|썰|쪼개|커팅|컷팅)[가-힣]*';
/* 주문하신 수일 수 없는 수: 「50개로 나눠 주세요」, 「상자 2개에 담아 주세요」, 「20개 정도 나오나요?」. 한 분 몫으로 팔지 않는 가게에서는 「30인분 되나요?」의 30도 그렇다(served) */
const ASTRAY = [`${NUMBER}\\s*(?:개|알|덩이|덩어리)(?:으로|로|에)\\s*${EVENLY}${DIVIDE}`, `${HELD}\\s*${NUMBER}\\s*(?:개|장)(?:으로|로|에)\\s*${EVENLY}(?:${DIVIDE}|따로|담[가-힣]*|넣[가-힣]*|포장[가-힣]*)`, `${NUMBER}\\s*(?:개|알|조각|장|봉지|팩)\\s*(?:정도|쯤|가량)?\\s*나[오와올][가-힣]*`].join('|');
const SERVED = `${NUMBER}\\s*인분(?:\\s*(?:정도|쯤|가량))?(?:으로|로|은|는|이|도|을|를)?`, SERVES = /식당|음식|분식|도시락|반찬|밀키트|케이터링|뷔페|한식|중식|일식|양식|고기|정육|치킨|족발|보쌈|국밥|초밥|샐러드|피자|떡볶이|죽집|찜닭/;
const astray = (ctx, menu) => new RegExp(SERVES.test(ctx.canon.industry || '') || menu.some(row => /인분/.test(row.item)) ? ASTRAY : `${ASTRAY}|(?:(?<![가-힣])|(?=\\d))${SERVED}`, 'g');
const SPLIT = new RegExp(`${NUMBER}\\s*${HELD}(?:으로|로|에)\\s*(?:나눠|나누어|따로|소분|담)|${NUMBER}\\s*(?:조각|등분|쪽|토막)(?:으로|로|씩)?\\s*${EVENLY}${DIVIDE}`, 'g'), EACH = new RegExp(`(?:(?<![가-힣])|(?=\\d))${NUMBER}\\s*(?:개|알|조각|송이)씩\\s*(?:${NUMBER}\\s*${HELD}(?:으로|로|에)\\s*)?(?:나눠|나누어|따로|개별|소분|담|포장|묶|넣)|(?<![가-힣])(?:한|1)\\s*(?:명|분|사람)\\s*당\\s*(?:하나|(?:한|1)\\s*개)씩?`, 'g');
/* 「쇼핑백도 하나 주세요」, 「포크 5개 넣어 주세요」의 수는 함께 넣는 것의 수다. 그것을 파는 가게면 그대로 둔다 */
const SIDE = new RegExp(`(?<![가-힣])(촛불|폭죽|포크|스푼|숟가락|젓가락|수저|나이프|접시|빨대|냅킨|엽서|쇼핑백|종이백|봉투|스티커|리본|보냉[팩백]|아이스팩)((?:을|를|은|는|이|가|도|만)?)\\s*(?:(?:${NUMBER})\\s*(?:개|장|자루|벌|세트)|(?:하나|둘|셋|넷)(?![가-힣]*씩))(?=$|[^가-힣]|${JOSAS})`, 'g');
/* 찾으시는 수를 따로 적으셨으면 걷는 수: 하나의 값을 물으신 「한 개에 얼마예요?」와 얼마나 사면 깎아 주시는지 물으신 「2개 사면 할인되나요?」. 그 수뿐이면 그대로 둔다 */
const ONE_COSTS = new RegExp(`(?:(?<![가-힣])하나|(?:(?<![가-힣])한|(?<![\\d.,])1)\\s*(?:${[...THING, ...SOME].join('|')}|명|분|인))\\s*(?:에|당|의|씩)?(?=\\s*(?:얼마|얼만|가격|값|단가|비용|\\d[\\d,]*\\s*[만천]?\\s*원|[일이삼사오육칠팔구]?\\s?[만천]\\s?원))`, 'g'), DEALS = new RegExp(`(?:(?<![가-힣])|(?=\\d))(?:${NUMBER})\\s*(?:${[...THING, ...SOME].join('|')})(?=([^.!?？\\n]*))`, 'g');
function sideCounts(menu, text) {
  const t = text.replace(ONE_COSTS, ' ').replace(DEALS, (all, rest) => (DEAL.test(rest) ? ' ' : all));
  if (t === text) return text;
  const names = callings(menu).map(x => x.item), left = [...t.matchAll(COUNTED)].map(m => valueOf(m[1] || m[2]));
  return left.some(n => placedAt(t, names, n)) ? t : text;
}
/* 「꽃다발 하나요. 화병 2개 추가요」, 「토퍼랑 화병 둘 다요」, 「하나씩 포장해 주세요」의 수는 더 받는 것의 수다(addon이 셈한다). 찾으시는 수가 따로 남거나, 상품을 다른 문장에서 부르셨을 때만 걷는다. 「케이크 포장 2개요」의 2개는 케이크의 수일 수 있다 */
const extrasOf = (ctx, menu) => feesIn(ctx.canon).filter(x => x.length > 1 && x !== '레터링' && !menu.some(row => flat(row.item).includes(x)));
function extraCounts(ctx, menu, text) {
  const names = extrasOf(ctx, menu).map(spaced).join('|');
  if (!names) return text;
  const own = new RegExp(`((?:${names})(?:을|를|은|는|이|가|도|만)?(?:\\s*추가(?:로)?)?)\\s*(?:(?:${NUMBER})\\s*${PUT}|${PEOPLE_OF}|(?:하나|둘|셋|넷)(?:\\s*다)?)(?:씩|만)?(?:이?요(?![가-힣]))?(?=$|[^가-힣]|${JOSAS})|(?<![가-힣])(?:하나|한\\s*개|1\\s*개|낱개)씩\\s*(?=(?:${names}))`, 'gi'), clean = s => s.replace(own, '$1 ');
  // 「레터링이랑 토퍼 둘 다요」의 둘은 어느 때나 더 받는 것의 수다
  text = text.replace(new RegExp(`((?:이?랑|하고|와|과|,)\\s*(?:${names}))\\s*[둘셋넷]\\s*다(?=$|[^가-힣]|요|로|해|할)`, 'gi'), '$1 ');
  const t = clean(text);
  if (t === text) return text;
  if (new RegExp(`${COUNTED.source}|(?:${NUMBER})\\s*(?:시간|박|명|인(?![가-힣]))`, 'i').test(t)) return t;
  const said = text.split(/(?<=[.!?~])\s+|\n+/), apart = s => clean(s) !== s;
  return callings(menu).some(x => said.some(s => !apart(s) && flat(s).includes(flat(x.item))) && !said.some(s => apart(s) && flat(s).includes(flat(x.item)))) ? t : text;
}
const TEACHES = /클래스|레슨|수업|과외|교실|체험/;
function hush(ctx, menu, text, keep = false) {
  const s = (keep ? x => x : x => extraCounts(ctx, menu, spare(menu.map(row => row.item), x)))(unpack(ctx, menu, oneToo(menu, lettersOf(text).reduce((t, letter) => t.replace(letter, ' '), text))).replace(CANDLES, '초 ').replace(SIDE, (all, what, end) => (keep || menu.some(row => row.item.includes(what)) ? all : what + end)).replace(PAST, ' ').replace(ONE_ASK, ' ').replace(DONTS, ' ').replace(DOES, '되나').replace(menu.some(row => /시안/.test(row.item)) ? /(?!)/ : DRAFTS, '시안')), t = sideCounts(menu, stand(s));
  return t.replace(LISTED, '').replace(BIRTHDAY, ' ').replace(menu.some(row => /백일/.test(row.item)) ? /(?!)/ : HUNDRED, ' ').replace(cakeShop(ctx.canon) && !TEACHES.test(ctx.canon.industry || '') || byRoom(ctx, menu, text) ? HEADS : /(?!)/, ' ');
}
/* 손님 글을 읽기 좋게 고른 것과, 거기서 주문과 상관없는 수와 이야기를 걷은 것(settle). 뒤의 것은 solio-reply-sure.cjs가 쓴다 */
const plainly = (ctx, menu, said) => guests(ctx, outfits(ctx, menu, sexes(menu.map(row => row.item).join(' '), mend(said).replace(BUBBLE, ''))), menu), settle = (ctx, menu, said) => hush(ctx, menu, plainly(ctx, menu, said), true);
/* 「1월 16일 행사이고 전날 받고 싶어요」는 하루 앞이다. 「전날인 15일에」처럼 날을 다시 적으셨으면 그날 그대로 둔다. 「전날 14시」의 수는 시각이다 */
const EVE = /(?:행사|예식|결혼|잔치|생일|생신|모임|파티|개업|기념일|졸업|입학|촬영|워크숍|세미나|식)[가-힣]{0,6}[^!?\n]{0,14}(?:전날|하루\s*전)(?!\s*\(?\s*(?:인\s*)?\d{1,2}\s*(?:일|월|[/.-]\s*\d))(?:에|까지|날)?[^!?\n]{0,30}?(?:받|수령|픽업|찾|배송|도착|보내|필요)/;
const back = date => (date ? new Date(Date.parse(date) - DAY).toISOString().slice(0, 10) : '');
/* 받으실 날이 아닌 날. 「12월 25일이 결혼기념일이라」, 「생신이 28일이라서요」는 까닭이고 「1월 3일에도 또 주문할 것 같아요」는 다음 이야기다.
   받으실 날을 따로 적으셨을 때만 그 날을 걷고 읽는다. 「작년 12월 24일에도」처럼 지난 날은 늘 걷는다. 걷고 읽은 날은 사장님이 한 번 더 보시게 한다 */
const DATED = '(?:(?:1[0-2]|0?[1-9])\\s*월\\s*)?(?:3[01]|[12]\\d|0?[1-9])\\s*일(?:\\s*(?:\\([월화수목금토일]\\)|[월화수목금토일](?:요일|욜)))?|(?<!\\d)\\d{1,2}/\\d{1,2}(?!\\d)|(?:(?:이번|다다음|다음|담)\\s*주\\s*)?[월화수목금토일](?:요일|욜)|오늘|내일|모레|어제|그제|그저께|(?:지지난|지난|저번)\\s*주?\\s*[월화수목금토일](?:요일|욜)|크리스마스(?:\\s*이브)?';
const IS = '(?=\\s*(?:이(?:라|고|에|어|거|구|네)|예요|여서|라서|입니|인데|[.!?\\n)]|$))';
const OTHER_DAY = [`(?:${DATED})(?:이|은|는|에|날)?\\s*(?:[가-힣]{1,6}\\s+){0,2}[가-힣]{0,4}(?:${EVENT}|돌)${IS}`, `(?:${EVENT}|돌)(?:\\s*(?:날짜|일자|날|당일))?(?:이|가|은|는)?\\s*\\(?(?:${DATED})${IS}`, `(?:${DATED})에[도는]\\s*(?:또|다시)`].map(s => new RegExp(s, 'g')), DAY_SAID = new RegExp(`(?:${DATED})(?:에도|에는|이|은|는|에)?`), LONG_AGO = new RegExp(`(?<![가-힣])(?:작년|재작년|지난해|저번|지난번?)(?:\\s*해)?(?:의|에)?\\s*(?:${DATED})(?:에도|에는|에|날)?`, 'g'), FULL_DAY = /\d{1,2}\s*월\s*\d{1,2}\s*일(?:\s*(?:\([월화수목금토일]\)|[월화수목금토일](?:요일|욜)))?|(?<!\d)\d{1,2}\/\d{1,2}(?!\d)/g;
/* 때를 여럿 말씀하셨으면(「1월 2일에 입금할게요. 모레 3시에 찾으러 갈게요」) 글을 마디로 나누어 받거나 부탁하는 말(DUE)의 때만 본다.
   연락과 입금(ACT), 지난 일과 안 되는 날과 다음에 또 하실 주문(GONE), 잔치가 열리거나 쓰실 때(HAPPENS), 문을 여는지 물으신 때(OPENS)는 받으실 때가 아니다.
   찾아가시는 말(TAKE)이 있으면 그 말이 먼저다(「26일 결혼식에 쓸 케이크 주문하려고요. 25일 3시에 찾으러 갈게요」). 받거나 부탁하는 말이 없으면 날에 시각을 붙여 적으신 마디와 때만 적으신 마디(ONLY)를 보고(「26일 3시요. 7시까지 회사에 있어요」), 그것도 없으면 나머지를 본다.
   때를 못 박아 말씀하셨으면(firm) 다른 때도 되는지 물으신 마디(ALSO, 「2시도 되나요?」)와 안 될 때의 때(ELSE_AT, 「안 되면 2시요」)는 받으실 때가 아니다. 그 말은 답하지 않은 말로 보인다(asksOther).
   고쳐 말씀하신 마디(FIX)는 늘 함께 본다. 그래도 여럿이면(「26일 3시요. 5시요」, 「3시에 갈게요. 아 5시가 더 좋아요」) 정하지 않는다 */
const CLOCKED = /(?<![\d:])\d{1,2}\s*:\s*\d\d|(?:\d{1,2}|열한|열두|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*시(?!간|안|작|적|설|즌|장|판|럽)/, DAYS_SAID = new RegExp(DAY_SAID.source, 'g'), CLOCKS = new RegExp(`(?:${CLOCKED.source})(?:\\s*(?:반|\\d{1,2}\\s*분))?`, 'g'), WHEN_SAID = new RegExp(`${DATED}|${CLOCKED.source}`);
const THEN = new RegExp(`(?<=때문에|(?:잔치|파티|행사|회|모임|이벤트|세미나|워크숍|들이)라|건데|텐데|[가-힣](?:는데|은데|인데|한데|이라|니까|므로|다가|요|던)|[가-힣]\\s?거라|[가-힣](?<!에)서)\\s*,?\\s+|(?<=[가-힣]고)(?<!려고)\\s*,?\\s+(?!싶|있|계시|했|하[는고려]|나[서면])|[,\\s]+(?=(?:픽업|수령|방문|찾는|받는|받을|입금|결제|송금|전화|연락|행사|파티|예식|결혼식|생일|생신|돌잔치|모임|잔치)\\s*(?:날짜|날|일자|일시|시간|시각)?[은는이가]?\\s*:?\\s*(?:오전|오후|저녁)?\\s*(?:${WHEN_SAID.source}))`);
const TAKE = /찾(?!고\s*있)|픽업|수령|받[을고으]|방문|가지러|빌[릴려]|빌리[러고]|들[르를러]|갈\s*(?:게|거|것|건|수)|가겠|(?:시간|시각|날짜)[은는]/, ORDER = new RegExp(`${TAKE.source}|예약(?!금)|주문|가능|될까|되나|되면|필요|정했`), DUE = new RegExp(`${ORDER.source}|부탁`);
const GONE = /(?:(?<!정)했|[았었갔왔렀봤졌됐렸])(?:는데|어요|습니다|었|던|고요?|지만|거든)|려[던다]|안\s*(?:돼|됩(?!니까)|되(?!나|는지|려나|면|시면|실))|못\s*[가갈하할받찾와오올옵]|어려[워웠]|어렵습|힘들[어었]|힘듭|(?:어려울|힘들)\s*(?:것|거|듯)|불가(?!능?(?:한가|할까|하[나실]|합니까))|곤란(?!한가|할까|하[나실]|합니까)|(?<![가-힣])피[해하했]|만\s*아니|에[도는]\s*(?:또|다시)/;
const ACT = /(?:전화|연락|문자|메일|카톡)[가-힣]{0,2}\s*(?:드|했|주|부탁|할|하|받)|(?:전화|연락|문자|답장|답변|답)[은는]\s|다시\s*(?:연락|전화|문의)|답(?:장|변)?[을만좀]?\s*(?:주|부탁|기다|바라)|(?:입금|결제|송금|이체)(?:[은는]\s|[을를]?\s*(?:할|하|해\s*드|드리))|(?:예약금|계약금|선금|보증금|착수금|잔금|대금)[은는을를도]?\s|휴가|여행|이사(?!님)|출근|퇴근/;
/* 「28일 3시까지 주문하면 되나요?」의 때는 받으실 때가 아니라 주문을 마감하는 때를 물으신 것이다 */
const BY_WHEN = /(?:까지|전에|안에|내로)\s*(?:[가-힣]+\s+)?(?:주문|예약|신청|접수|결제|입금|송금|이체)(?:을|를)?\s*(?:(?:하|넣|드리|보내)(?:으?면|시면|으?시면|셔야|어야|려면)|해야|해도)|에\s*(?:결제|입금|송금|이체)(?:을|를)?\s*(?:해야|하(?:면|시면|셔야)|해도)/;
const BY_AT = new RegExp(`(?:(?:${WHEN_SAID.source})\\s?(?:반|\\d{1,2}\\s?분)?\\s?(?:(?:오전|오후|저녁|낮|밤)\\s?)?)+(?:${BY_WHEN.source})`, 'g'), lastCall = text => text.replace(/[^.!?？\n]+/g, s => { const t = s.replace(BY_AT, ' '); return t !== s && WHEN_SAID.test(t) ? t : s; });
const OPENS = /문\s*[을이은]?\s*(?:여|열|닫)|영업|휴무|쉬[시나는]/, HAPPENS = /(?:졸업|입학|생일|생신|돌잔치|첫돌|돌|백일|결혼|촬영|예식|기념일|환갑|칠순|팔순|집들이|개업|오픈|프로포즈|행사|이벤트|파티|모임|잔치|송년회|신년회|워크숍|세미나|공연(?!장)|발표회|연주회|대회|시험|면접|회의(?!실)|미팅|회식|수업|강의(?!실)|교육|간담회|예배|제사|상견례|약속|소풍|운동회|출발|출국)(?:식|날)?(?:이|가|은|는|예요|에요|입니다|라서|라(?![가-힣])|인데|$|\s*때문|\s*(?:있|시작|참석|예정|해요|합니다|하는데|가야|가요|갑니다|갈\s))|쓸\s|쓰려고|사용할|먹을\s*(?:거|건|예정|겁|꺼)/;
const FIX = /(?:^|\s)(?:아니[요다면]?|아+|앗|어|참|아차|죄송[가-힣]*|정정[가-힣]*|수정[가-힣]*)\s|생각해\s*보|더\s*(?:좋|낫|나을|편)|낫겠|좋겠|로\s*(?:할게|할래|해\s*주|바꿔|바꿀|변경|부탁|정정|수정|다시|옮|미[뤄루]|당[겨기])/, FIXES = /정정|수정|변경|바꿀게|바꿔|바꾸|잘못|착각|^\s*(?:아니[요다]?|아뇨|아차?|앗|참)[\s,]*$/;
const ONLY = s => !/[\p{L}\p{N}]/u.test(s.replace(DAYS_SAID, ' ').replace(CLOCKS, ' ').replace(/오전|오후|아침|점심|저녁|낮|밤|정도|쯤|아니(?:요|다|면)?|아뇨|아님|죄송(?:해요|합니다)?|정정|수정|그냥|이?[에예]?요|입니다|으?로|에|날/g, ' '));
const QUERY = /(?:나요|까요|가요|(?:[는은을인일할될된한쓸올갈받볼줄칠울살런른]지(?!\s*(?:않|마[세시십]|말|못))|려나)(?:요|도)?)(?![가-힣])/, ALSO = new RegExp(`(?:${WHEN_SAID.source})(?:\\s*(?:반|\\d{1,2}\\s*분))?(?:에도|에는|까지도|까지는|도|은|는)(?![가-힣])|안\\s*[되될돼]|어려[울우]|힘[들드]`), LATE = /늦(?:으면|으시면|어지면|게\s*되면|어도|더라도|을\s*(?:수도|것\s*같|듯|지도))|(?:막히|밀리)면/, ELSE_AT = new RegExp(`안\\s*되(?:면|시면)|안\\s*된다면|어려우(?:면|시면)|힘드(?:면|시면)|불가능?하(?:면|시면)|${LATE.source}`);
/* 상품과 수를 함께 적으신 마디(「28일에 딸기 케이크 1호 하나요」)도 때를 못 박은 말이다 */
const ORDERED = new RegExp(`(?<![가-힣])(?:하나|둘|셋|넷)(?![가-힣]*씩)|\\d\\s*(?:호|개|판|상자|박스|세트|병|다발|봉지|장|팩)`);
/* 글을 문장과 마디로 나눈다. q는 묻는 마디, next는 같은 문장에서 뒤에 이어지는 마디들, late는 늦으실 때를 말하는 마디다(「조금 늦을 수도 있는데 4시까지는 갈게요」는 두 마디 모두). fix는 고쳐 말씀하신 마디다(「시간 정정할게요. 4시입니다」는 뒤의 마디) */
const neat = text => text.replace(/[^\S\n]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n');
const pieces = text => [...neat(text).matchAll(/([^.!?？\n]+)([?？]?)/g)].flatMap(([, line, mark]) => { const list = line.split(THEN).filter(Boolean); return list.map((s, i) => ({ s, q: QUERY.test(s) || !!mark && i === list.length - 1, next: list.slice(i + 1), late: LATE.test(s) || i > 0 && LATE.test(list[i - 1]) && !CLOCKED.test(list[i - 1]) })); }).map((p, i, all) => ({ ...p, fix: FIX.test(p.s) || i > 0 && FIXES.test(all[i - 1].s) && !WHEN_SAID.test(all[i - 1].s) }));
// 지난 말은 때의 뒤에 올 때만 그때의 말이다(「도안은 준비했으니 15일까지 필요합니다」의 15일은 앞으로의 날이다)
const gone = s => GONE.test(s.slice(Math.max(0, s.search(WHEN_SAID)))), away = p => gone(p.s) || ACT.test(p.s) && !ORDER.test(p.s) || p.q && p.s.search(BY_AT) >= 0;
/* 「28일 퇴근하고 5시에 찾으러 갈게요」의 28일은 뒤의 마디까지 이어지는 날이다 */
/* 「28일 오전은 안 되고 오후 3시요」는 그날 가운데 안 되는 때만 말씀하신 것이라 날은 그대로 이어진다 */
const PARTLY = /(?:오전|오후|새벽|아침|점심|저녁|낮|밤|[\d두세네섯곱덟홉열한]\s*시(?:\s*반)?)(?:에는|에|엔|은|는|만|까지는|까지)?\s*(?:안\s*(?:돼|되|됩)|못|어려|힘|불가|곤란|피[해하했]|아니)/;
const carries = p => (!gone(p.s) || PARTLY.test(p.s)) && !p.next.some(s => DAY_SAID.test(s)) && p.next.some(s => TAKE.test(s) || CLOCKED.test(s));
/* 그 일을 하러 오시는 가게에서는 그 말이 곧 예약이다. 사진관의 「28일 2시에 프로필 촬영이요」는 케이크 가게에서 말씀하시는 「28일 2시가 촬영이라」와 다르다 */
const OWN = [[/사진|스튜디오|촬영|영상/, /촬영/g], [/파티룸|공간|대관|연회|모임|회의실|스터디|사무실|오피스/, /파티|모임|행사|세미나|워크숍|이벤트|촬영|생일|돌잔치|송년회|신년회|회의|미팅|회식|수업|강의|교육|간담회|면접|공연/g], [/클래스|레슨|수업|과외|교실|학원|체험|필라테스|요가|교습|피티|PT/i, /수업|강의|교육/g]];
/* 까닭에 붙여 적으신 시각. 「3시에 엄마 생신이라 케이크 하나 찾으러 갈게요」와 「3시까지 행사에 쓸 쿠키 20개요」의 3시는 받으실 때고(due), 「3시에 친구 결혼식이라 …」의 3시는 식이 시작하는 때일 수 있어 정하지도 다시 여쭙지도 않고 사장님께 보인다(heard) */
const CLOCK_AT = new RegExp(`(?:${CLOCKED.source})(?:\\s*(?:반|\\d{1,2}\\s*분))?\\s*(까지|(?:쯤|정도|경)?에|쯤|정도)(?![가-힣])\\s*`), TIMELESS = /(?:생일|생신|기념일|돌|백일|환갑|칠순|팔순)(?!\s*(?:잔치|파티|식|모임|행사))/;
function reasoned(p) {
  const m = CLOCK_AT.exec(p.s), rest = m ? p.s.slice(m.index + m[0].length) : '', at = rest.search(HAPPENS), before = rest.slice(0, at);
  if (at < 0 || DUE.test(p.s) || !ORDERED.test(p.s) && !p.next.some(s => DUE.test(s) || ORDERED.test(s))) return '';
  return m[1] === '까지' || ORDERED.test(before) || TIMELESS.test(rest) ? 'due' : /^(?:쓸|쓰려|사용할|먹을)/.test(rest) ? '' : 'heard';
}
/* 「오후 3시 행사에 쓸 쿠키 20개」의 3시는 행사가 시작하는 때다. 찾으실 시각을 따로 적으셨으면 그 시각을 보고, 없으면 사장님께 보인다(heard) */
const PARTY_AT = new RegExp(`(?:(?:오전|오후|저녁|낮|밤)\\s*)?(?:${CLOCKED.source})(?:\\s*(?:반|\\d{1,2}\\s*분))?(\\s*(?:에\\s*)?(?:(?:하는|있는|열리는|시작하는)\\s*)?(?:(?:회사|사내|직원|부서|학교|학원|유치원|어린이집|교회|성당|동아리|동창|아이|아기|조카|친구|가족|부모님|엄마|아빠|아들|딸|우리|저희|연말|생일|돌|졸업|입학)\\s*)?(?:졸업|입학|돌잔치|결혼|예식|집들이|개업|오픈|프로포즈|행사|이벤트|파티|모임|잔치|송년회|신년회|워크숍|세미나|회의|회식|공연|발표회|연주회|대회|미팅|수업|강의|교육|간담회|예배|소풍|운동회)(?:식|날)?\\s*(?:에서?|때|용으로)\\s*(?:쓸|쓰려|사용|먹을|나눠|돌릴|드릴|놓을|필요))`, 'g');
function dueIn(parts, off, happens, uses = /(?!)/) {
  const mine = parts.filter(p => !off(p)), plain = mine.filter(p => !happens(p) && !OPENS.test(p.s)), both = p => DAY_SAID.test(p.s) && CLOCKED.test(p.s), also = p => p.late || ELSE_AT.test(p.s) || p.q && ALSO.test(p.s);
  const firm = plain.some(p => !p.q && !also(p) && (DUE.test(p.s) || uses.test(p.s) || ONLY(p.s) || both(p) || ORDERED.test(p.s))), pool = firm ? mine.filter(p => !p.q && !also(p)) : plain.some(p => !also(p)) ? mine.filter(p => !also(p)) : mine, sure = plain.filter(p => pool.includes(p));
  const list = [pool.filter(p => TAKE.test(p.s) || uses.test(p.s)), sure.filter(p => DUE.test(p.s)), pool.filter(p => DUE.test(p.s) && !OPENS.test(p.s)), sure.some(both) ? sure.filter(p => both(p) || ONLY(p.s)) : sure].find(x => x.length) || [];
  return [...new Set([...list, ...sure.filter(p => p.fix)])];
}
/* 받으실 때가 아닌 날과 시각을 걷은 글(text). 어제나 지난 토요일 말고 다른 것까지 걷었거나 앞 마디의 날을 이어받았으면 torn이고, 받으실 시각이 여럿이라 고를 수 없으면 clash다.
   dated는 받으실 날로 볼 만한 날이 적혀 있는지, asked는 그 날과 시각이 묻는 말에서 나온 것인지다. 먼저 하신 말에 다른 때가 있으면 그 말이 이긴다(readAll) */
const GONE_BY = /(?<![가-힣])(?:어제|그제|그저께|엊그제|(?:지지난|지난|저번)\s*주?\s*[월화수목금토일](?:요일|욜))(?:에도|에는|에|날)?|(?:오늘|금일)\s*(?:바로\s*|지금\s*)?(?=(?:주문|예약|신청|결제|입금)(?:하면|하시면|드리면|해도))/g;
function dueOnly(W, whole, today, trade = '', rents = false) {
  // 자리를 시간으로 빌려 주는 가게에서 「3시에 2시간 쓰려고요」와 「3시부터 2시간이요」의 3시는 오시는 때다
  const uses = rents ? /시(?:\s*(?:반|\d{1,2}\s*분))?\s*부터|시간\s*(?:정도|쯤|만)?\s*(?:쓸|쓰[려고]|이용|사용|빌|대관)/ : undefined;
  const own = OWN.find(([re]) => re.test(trade))?.[1] || (rents ? /(?!)/g : null), happens = p => HAPPENS.test((own ? p.s.replace(own, ' ') : p.s).replace(rents ? /쓸\s|쓰려고|사용할/g : /(?!)/, ' ')) && reasoned(p) !== 'due';
  const calls = lastCall(whole.replace(GONE_BY, ' ')), kept = own ? calls : calls.replace(PARTY_AT, '$1'), party = kept !== calls && !CLOCKED.test(kept), raw = neat(kept), day = p => W.dayGuess(p.s, today), time = p => W.timeGuess(p.s), of = (text, re) => pieces(text).filter(p => re.test(p.s));
  const bare = (text, list, ...res) => list.reduce((t, p) => t.replace(p.s, () => res.reduce((x, re) => x.replace(re, ' '), p.s)), text), one = said => (said.every(x => x && x === said[0]) ? said[0] : ''), awayDay = p => away(p) && !carries(p) && !(PARTLY.test(p.s) && CLOCKED.test(p.s));
  let text = raw.replace(LONG_AGO, ' ');
  const days = of(text, DAY_SAID), dayDue = dueIn(days, awayDay, happens, uses), on = one(dayDue.map(day)), lent = dayDue.some(away);
  if (days.every(awayDay)) text = bare(text, days, DAYS_SAID, CLOCKS);
  else if (on) text = bare(text, days.filter(p => !dayDue.includes(p) && day(p) !== on), DAYS_SAID, CLOCKS);
  else { const left = OTHER_DAY.reduce((s, re) => s.replace(re, m => m.replace(DAY_SAID, ' ')), text); if (left !== text && day({ s: left })) text = left; }
  const clocks = of(text, CLOCKED), clockDue = dueIn(clocks, away, happens, uses), said = clockDue.map(time), at = one(said);
  if (clocks.every(p => away(p) || p.q && OPENS.test(p.s) || happens(p) && !DUE.test(p.s))) text = bare(text, clocks, CLOCKS);
  else if (at) text = bare(text, clocks.filter(p => !clockDue.includes(p) && time(p) !== at), CLOCKS);
  const torn = text !== raw || kept !== calls || lent || clockDue.some(p => reasoned(p) === 'due'), dated = pieces(text).some(p => DAYS.test(p.s) && !awayDay(p) && !OPENS.test(p.s) && !happens(p)), asks = list => list.length > 0 && list.every(p => p.q || ELSE_AT.test(p.s));
  return { text: text === raw ? kept : text, torn, dated, heard: party || clocks.some(p => reasoned(p) === 'heard'), clash: new Set(said.filter(Boolean)).size > 1, asked: { date: asks(dayDue), time: asks(clockDue) } };
}
/* 「1/4」과 「12.28」처럼 숫자로만 적으신 날. 견적에 쓴 그날이면 같은 말이다 */
const dotted = date => new RegExp(`(?<![\\d.])0?${Number(date.slice(5, 7))}\\s*[./-]\\s*0?${Number(date.slice(8))}(?![\\d])(?:\\s*일)?`, 'g');
/* 답장에 쓴 때와 다른 날이나 시각을 물으신 말(「5시까지도 괜찮나요?」, 「일요일도 되나요?」, 「안 되면 2시요」)인지. 언제까지 답을 달라는 말과, 뒤에 바꾸신 앞의 때(was)는 아니다 */
const asksOther = (W, line, { date, time, today, was = [] }) => pieces(line).some(({ s, q }) => {
  if (!(q || ELSE_AT.test(s) || ASKING.test(s)) || /답(?:장|변)?[을만좀]?\s*(?:주|부탁)/.test(s)) return false;
  const at = CLOCKED.test(s) ? W.timeGuess(s) : time, on = DAY_SAID.test(s) ? W.dayGuess(s, today) || (date && dotted(date).test(s) ? date : '') : date;
  return !!time && at !== time && !was.includes(at) || !!date && on !== date && !was.includes(on);
});
/* 「장미 꽃다발 100송이」는 꽃다발 백 개가 아니라 한 다발의 크기다 */
const PER = [[/(\d{1,4}|열|스무|서른|쉰|백)\s*송이/, /다발|바구니|부케|화환|화병|화분|상자|박스|리스/], [/(\d{1,2}|두|세|네|다섯|여섯|여덟|열)\s*조각(?!\s*(?:으로|로|씩)?\s*(?:커팅|컷팅|잘라|자르|썰|나눠|나누))/, /^(?!.*조각).*(?:케이크|파이|타르트|피자)/]];

/* 「오후 2시에서 4시 사이」는 앞의 시각으로 적고 사장님께 알린다. 「3시나 4시」처럼 둘 가운데 하나를 적으신 것은 정하지 않는다(dueOnly의 clash) */
const RANGE = /\d{1,2}\s*시(?:\s*(?:반|\d{1,2}\s*분))?\s*(?:에서|부터|이나|나|또는|혹은|아니면|[~\-–])\s*(?:오전|오후|저녁|낮)?\s*\d{1,2}\s*시/;
/* 날을 적으셨는데 하나로 읽지 못한 글(「26일이나 27일 중에」, 「금요일이나 토요일」, 「내일모레」, 「낼 3시」, 「사흘 뒤」). 날을 다시 여쭙지 않고 사장님께 알린다 */
const DAYS = /\d{1,2}\s*월\s*\d{1,2}\s*일|(?<![\d월])\s*\d{1,2}\s*일(?!정|찍|반|단|회|차|간|동안|이내|\s*(?:정도|전|뒤|후))|(?<!\d)\d{1,2}\/\d{1,2}(?!\d)|[월화수목금토일](?:요일|욜)|(?<![가-힣])(?:오늘|내일|명일|모레|글피)|(?<![가-힣])(?:낼|모래)(?=\s*(?:오전|오후|아침|점심|저녁|낮|밤|\d{1,2}\s*시|(?:한|두|세|네|열한|열두|열)\s*시|까지|찾|받|픽업|수령|방문))|(?:\d{1,2}\s*일|하루|이틀|사흘|나흘|닷새|엿새|열흘|보름|(?:\d|일|이|한|두|세)\s*주(?:일)?)\s*(?:뒤|후|있다가?)/;
/* 「처음 주문해 봐요. 딸기 1호 하나요」에서 「처음」처럼 상품이 아닌 말을 이름으로 읽었으면, 그 말을 걷고 다음 이름을 본다 */
const REASON = new RegExp(`^(?:${EVENT}|돌)(?:용|날)?$`);
/* 「케이크 종류랑 가격 알려 주세요」, 「케이크 뭐뭐 있나요?」의 이름은 「케이크」다 */
const GROUP = /\s*(?:저\s*혼자|혼자|저만|종류|메뉴|가격대|가격표|목록|뭐뭐|뭐|어떤|무슨)(?:들|별)?(?:이랑|랑|와|과|하고|로|가|는|은|도|를|을)?$/;
function itemIn(W, menu, text, first, extras = []) {
  const no = w => NOT_ITEM.test(w) || extras.includes(flat(w.replace(PARTICLE, ''))) || extras.includes(flat(w)) || REASON.test(w) && !near(W, menu, w).all.length;
  let word = String(first || '').replace(GROUP, ''), left = text;
  for (let i = 0; i < 3 && word && no(word); i++) { left = left.replace(word, ' '); word = W.itemGuess(left); }
  return /[\p{L}\p{N}]{2}/u.test(word) && !no(word) ? word : '';
}
/* 「12월 29일이나 토요일 3시에」, 「28일 아니면 내일이요」는 두 날 가운데 하나라 정하지 않는다 */
const EITHER_DAY = new RegExp(`(?:${DATED})\\s*(?:이?나(?![가-힣])|또는|혹은|아니면|아님)\\s*(?:${DATED})`);
/* 손님 글 하나를 읽는다. 값은 앱이 또렷하게 읽은 것과 짐작한 것(guessed)을 나눠 둔다 */
function readOne(ctx, W, menu, said) {
  // 이름을 양까지 다 적지 않으셔도(「쿠키 20개면 얼마예요?」) 값만 물으신 것인지 본다. 「명함 200장」을 부르셨으면 「명함 100장」은 그 이름으로 치지 않는다(based)
  const { text: raw, off } = without(menu, plainly(ctx, menu, said)), mine = dueOnly(W, uncount(menu, hush(ctx, menu, raw)), ctx.today, ctx.canon.industry, menu.some(x => measure(x.item)?.unit[0] === '시간')), text = mine.text, note = parse(ctx, text.trim() ? text : spare(menu.map(row => row.item), raw).trim() ? raw : '네'), r = W.askRead(text, note, ctx.today), f = note.fields || {}, { rows: spelt, rest, other } = named(menu, note.said || text), based = menu.filter(row => !spelt.includes(row) && measure(row.item) && !spelt.some(x => flat(measure(x.item)?.base || x.item) === flat(measure(row.item).base)) && named([{ item: measure(row.item).base }], text).rows.length), asides = priceOnly([...spelt, ...based.map(row => ({ item: measure(row.item).base, own: row }))], text).map(x => x.own || x);
  // 「택배로 보내 주세요」의 택배는 가격표에 값이 적혀 있어도 시키신 물건이 아니라 받으시는 방법이다. 견적에 넣지 않고 그렇다고 알린다(way)
  const sent = (note.way || []).flatMap(x => [x.item, ...offers(ctx).filter(y => y.item === x.item).map(y => y.raw)]), way = (note.way || []).filter(x => !asides.some(row => sent.includes(row.item) && row.price === x.price)), goods = menu.filter(x => !sent.includes(x.item)), exact = spelt.filter(row => !asides.includes(row) && goods.includes(row));
  const guessed = new Set(r.guessed), heavy = weighed(asides.length ? menu.filter(row => !asides.includes(row)) : menu, text);
  // 날짜를 또렷이 적으셨어도 다른 날을 함께 말씀하셨으면(「12월 29일 3시요. 내일 전화드릴게요」) 읽은 때를 알린다
  const spoken = f.date ? W.dayGuess(text.replace(FULL_DAY, ' '), ctx.today) : '', twice = !!spoken && spoken !== f.date, torn = mine.torn || twice, date = twice && EITHER_DAY.test(text) ? '' : r.values.date, time = mine.clash ? '' : r.values.time, times = !time && (mine.heard || CLOCKED.test(text));
  // 저울이나 되로 파는 물건은 부르신 만큼의 값으로 바꾼 한 가지로 본다. 그 양 말고 또 세신 수가 있으면 그만큼 찾으시는 것이다(「1kg 두 팩」)
  if (heavy?.row && !(exact.length && exact.some(x => x.item !== heavy.row.by))) {
    const eve = !!date && EVE.test(text), spare = heavy.rest.replace(HEADS, ' '), left = parse(ctx, spare.trim() ? spare : heavy.rest), k = W.askRead(spare, left, ctx.today), sure = left.fields?.count || 0, n = sure || (k.guessed.includes('count') ? Number(k.values.count) || 0 : 0), odd = heavy.heads ? [...spare.matchAll(TIMES)].some(m => valueOf(m[1]) > 1) : n > 1 ? !tied(n, heavy.sides, text) : !n && (left.unread || []).includes('count');
    return { text, off, stop: note.stop, change: note.change, rows: [heavy.row], as: new Map(), vague: false, ask: asides, rest, row: heavy.row, size: '', alike: false, guess: '', lettering: false, count: odd ? 0 : n || 1, sureCount: odd || !n || !!sure, odd, date: eve ? back(date) : date, time, times, torn, asked: mine.asked, eve, sureWhen: !eve && !torn && !guessed.has('date') && !guessed.has('time') && !RANGE.test(text), days: !date && mine.dated, way, sent };
  }
  // 「쌀케이크」는 가격표의 「케이크」가 아니다. 그 이름 그대로 찾는다. 셈하지 못한 양도 그 이름에 붙여 둔다(「백설기 1.5kg」)
  let word = !exact.length && (heavy?.name || other.length) ? heavy?.name || other[0] : itemIn(W, menu, text, r.values.item, extrasOf(ctx, menu));
  // 「쿠키 주문할게요. 풍선 20개도 있나요?」의 쿠키는 가격표의 「쿠키 20개」라고 정하지 않는다
  const packs = exact.length ? null : menu.find(x => x.item === word);
  if (packs && !ownAmount(packs, text)) word = measure(packs.item).base;
  const bases = !exact.length && !heavy && !other.length && !word ? basesIn(menu, text) : [];
  if (bases.length === 1) word = bases[0];
  // 가격표에 없는 이름 속의 말로 다른 상품을 고르지 않는다(「생초코 케이크」의 「초코 케이크」)
  const ours = other.reduce((t, name) => t.replace(new RegExp(spaced(name), 'gi'), ' '), text.normalize('NFKC'));
  // 이름을 조금 다르게 적었어도 가격표에 그 낱말이 모두 든 상품이 하나뿐이면 그 상품이다
  const loose = exact.length ? [] : apart(goods, ours), alike = exact.length || loose.length ? loose : near(W, goods, word).all, found = exact.length ? exact : loose;
  // 이름을 짐작해 고른 상품이면, 다른 상품의 말이 한마디라도 섞였을 때 그 짐작을 믿지 않는다(「초코 케이크 2호랑 딸기 케이크」)
  const guessedRow = !exact.length && alike.length === 1 ? alike[0] : null, { more, ask } = besides(W, goods.filter(x => !asides.includes(x)), exact.length ? exact : guessedRow ? [guessedRow] : found, ours, !exact.length);
  const rows = [...new Set([...found, ...more.size && guessedRow ? [guessedRow] : [], ...more.keys()])], row = more.size ? null : exact.length === 1 ? exact[0] : guessedRow;
  const letterOnly = /레터링/.test(word) && !menu.some(x => /레터링/.test(x.item));
  if (letterOnly) word = word.replace(/레터링/g, ' ').trim();
  if (!row && !rows.length && !heavy) word = near(W, menu, word).all.length ? word : word ? headOf(W, menu, word).name : sells(W, menu, text);
  const per = row && PER.find(([re, kind]) => re.test(text) && kind.test(row.item)), size = per && !f.count ? per[0].exec(text)[0].replace(/\s+/g, '') : '';
  const eve = !!date && EVE.test(text), guessedCount = !f.count && guessed.has('count') ? Number(r.values.count) || 0 : 0, whole = !!row && !exact.length && (f.count || guessedCount) > 1 && measure(row.item)?.per === (f.count || guessedCount), n = whole ? 0 : guessedCount;
  // 「명함을 200장 사고 싶어요」의 200장은 상품 이름에 든 양이라 곱하지 않는다(whole)
  if (whole) f.count = 0;
  const names = row ? [row.item] : rows.length ? rows.map(x => x.item) : [/^(?:최소|최대|기본|정원|보통)/.test(word) ? '' : word], stray = heavy?.stray || ((f.count || n) > 1 && (!placedAt(text, names, f.count || n) || crowded(ctx, text, names, f.count || n)) ? strayAt(text, f.count || n) || text.trim() : '');
  const unknown = !!heavy?.many || !!stray || astray(ctx, menu).test(text) || boxed(row, ours) || !!row && PER_HEAD.test(row.item) && CROWD.test(ours);
  // 「10분 정도 되는 영상」, 「25평 청소」의 수는 물건의 수가 아니다
  const span = n > 0 && new RegExp(`(?<!\\d)${n}\\s*(?:분(?!량|의)|평|페이지|쪽|시간|초|년|살|곳)`).test(text) && !new RegExp(`(?<!\\d)${n}\\s*${COUNTER}`).test(text);
  return { text, off, stop: note.stop, change: note.change, rows: rows.length || !row ? rows : [row], as: new Map([...more].map(([x, m]) => [x, m.as])), vague: [...more.values()].some(m => !m.sure), ask: [...new Set([...asides, ...ask])], rest, row, size, alike: !!row && (!exact.length || turned(row.item, text)), partly: !!row && !exact.length && row.item.split(/\s+/).some(w => flat(w).length > 1 && !NAMELESS.test(w) && !flat(text).includes(flat(w))), several: !row && !rows.length && bases.length > 1, guess: rows.length || row ? '' : word, lettering: letterOnly, strange: !exact.length && other.length > 0,
    heads: byHeads(text, f.count || n), stray, count: unknown ? 0 : size || span ? 1 : f.count || n, sureCount: !unknown && (!!f.count || !!size), odd: unknown || !size && !f.count && !guessed.has('count') && (note.unread || []).includes('count'),
    date: eve ? back(date) : date, time, times, torn, asked: mine.asked, eve, sureWhen: !eve && !torn && !guessed.has('date') && !guessed.has('time') && !RANGE.test(text), days: !date && mine.dated, way, sent };
}
/* 여러 글에 나눠 하신 말을 칸끼리 합친다. from부터가 아직 답하지 않은 글이고, 그 앞은 우리가 여쭙기 전에 하신 말이다.
   날과 시각은 나중에 하신 말이 이긴다. 다만 답을 기다리다 바꾸신 때는 사장님이 한 번 더 보시게 하고, 다른 때도 되는지 물으신 말(asked)은 먼저 하신 때를 바꾸지 않는다.
   여쭌 뒤의 답에 적힌 상품은 고르신 것이다. 「2호로 할게요」처럼 크기나 맛만 바꾸셔도 그 상품으로 본다. 답을 기다리다 다른 상품을 또 적으셨거나 더한다고 하셨으면 바꾼 것인지 알 수 없어 둘 다 둔다. 수량을 바꾸거나 더하고 줄이셨으면 정하지 않는다(clash).
   앞에서 정한 상품이 있는데 가격표에 없는 이름을 새로 적으셨으면 그 이름을 돌려준다(other) */
const ADDED = /추가|같이|함께|(?:하나|한\s*개)\s*더|더\s*(?:주문|부탁|할)/, TOO = /[가-힣\d]도\s*(?:하나|\d|[요여용]|주|부탁|할게)/, CHOSE = /(?:할게|할께|할래|하겠|부탁|주세|해\s*주세)[가-힣]*/g, SWAP = /(?:으?로)\s*(?:할게|할께|할래|하겠|해\s*주|부탁|바꿔|바꿀|주세|주문|예약|요|$)|낫겠|나을|좋겠/, MORE = new RegExp(`(?:하나|둘|셋|넷|${NUMBER}\\s*(?:개|판|상자|박스|세트|병|다발|봉지|장|팩|묶음|건))\\s*더(?![가-힣])|(?<![가-힣])더\\s*(?:하나|${NUMBER}\\s*개|주문|부탁|할게|해\\s*주)|추가(?:로|해)?\\s*(?:하나|${NUMBER}\\s*개|주문|부탁|할게)`);
function readAll(ctx, W, whole, texts, from) {
  const reads = texts.map(t => readOne(ctx, W, whole, t)), sent = [...new Set(reads.flatMap(r => r.sent))], menu = whole.filter(x => !sent.includes(x.item)), mine = reads.slice(from), was = [], seen = { ...reads[0], clash: false, was, gave: [], together: reads[0].rows.length > 1 ? reads[0].text : '' };
  let given = false;
  for (const [i, r] of reads.entries()) {
    if (!i) continue;
    // 「2호로 할게요」처럼 이름을 다 부르지 않고 크기만 바꾸신 글(partly)은 상품을 읽었어도 앞의 상품에서 고르신 것으로 본다
    const said = seen.row && (r.partly && r.row !== seen.row || !r.row && !r.rows.length) ? [...besides(W, menu, [seen.row], r.text.replace(CHOSE, ' '), false).more.keys()] : [], row = r.row || (seen.row ? said.length === 1 && said[0] : pick(menu, seen.guess, r.text)), both = ADDED.test(r.text) || TOO.test(r.text) || i > from && !(said.length && SWAP.test(r.text));
    // 바꾸신 말이 여러 상품에 걸리면 어느 것인지 정하지 않는다
    if (said.length > 1) seen.clash = true;
    // 「꿀떡 1kg 얼마예요?」에 이어 「3kg요」라고 하시면 그만큼으로 다시 셈한다. 셈할 수 없는 양이면 정하지 않는다
    const sold = !row && !r.rows.length && seen.row ? menu.find(x => x.item === (seen.row.by || seen.row.item)) : null, size = sold && measure(sold.item), again = size ? weighed([sold], `${size.base}. ${r.text}`) : null;
    if (again?.row && !(seen.count > 1 && seen.sureCount)) {
      seen.row = again.row; seen.rows = [again.row]; given ||= i >= from;
      if (r.count === Math.round(again.row.price / sold.price * size.per)) { r.count = 0; r.odd = false; }
      // 얼마나인지 말씀하셨으니 하나로 짐작한 것이 아니다
      if (!seen.count) { seen.count = 1; seen.sureCount = true; seen.alike = false; }
    }
    else if (again && (!again.other || /(?:kg|킬로|키로|g|그램|되|말|근)$/i.test(again.name))) seen.clash = true;
    if (r.rows.length > 1 || row && both && seen.rows.some(x => x !== row)) {
      // 한 글에 함께 적으신 것만 묶음으로 본다(together). 나눠 적으신 것은 더한 것인지 바꾼 것인지 알 수 없다
      seen.together = r.rows.length > 1 && (!both || seen.rows.every(x => r.rows.includes(x))) ? r.text : ''; seen.as = r.as; seen.vague = r.vague;
      seen.rows = [...new Set([...both ? seen.rows : [], ...r.rows.length ? r.rows : [row]])]; seen.row = null;
    } else if (row) { if (seen.row && seen.row !== row) seen.gave.push(seen.row.item); seen.row = row; seen.rows = [row]; seen.guess = ''; seen.alike = r.alike || !r.row; seen.size = r.size; seen.together = ''; }
    if (!seen.row && r.guess) seen.guess = r.guess;
    else if (i >= from && r.guess && !flat(seen.row?.item).includes(flat(r.guess)) && headOf(W, menu, r.guess).clean) seen.other = r.guess;
    // 「쿠키 주문할게요」, 「풍선도 있나요?」, 「20개요」로 나눠 보내셨으면 그 수가 어느 것의 것인지 앞의 글까지 이어 본다. 우리가 여쭌 바로 뒤의 답은 우리 물음의 답이다
    if (i > from && !seen.count && r.count > 1 && !r.rows.length && !r.guess && !placedAt([...reads.slice(from, i), r].map(x => x.text).join('\n'), seen.rows.length ? seen.rows.map(x => x.item) : [seen.guess], r.count)) { seen.stray ||= strayAt(r.text, r.count) || r.text.trim(); r.count = 0; r.odd = true; }
    // 앞에서 정한 상품이 있는데 새 글이 다른 이름 곁에 수를 적으셨으면(「하트 모양 20개 그려 주세요」) 그 수가 앞의 상품의 것일 때만 센다
    if (r.count > 1 && r.guess && seen.row && !flat(seen.row.item).includes(flat(r.guess)) && !placedAt(r.text, [seen.row.item], r.count)) { seen.stray ||= strayAt(r.text, r.count) || r.text.trim(); r.count = 0; r.odd = true; }
    // 앞 글에 수가 없고 새 글의 수를 읽지 못했으면 하나로 보지 않는다(「수량은 1500개입니다」). 「1개 더」는 앞 글에 수가 없었어도 더하신 것이다
    if (!seen.count && r.odd) seen.odd = true;
    if (!seen.count && r.count && i >= from && MORE.test(r.text) && (seen.rows.length || seen.guess)) seen.clash = true;
    else if (!seen.count && r.count) { seen.count = r.count; seen.sureCount = r.sureCount; seen.heads = r.heads; seen.odd = false; }
    else if (r.count && (r.count !== seen.count ? r.sureCount || i > from || says(r.text, r.count, COUNTED) || says(r.text, r.count, PEOPLED) : i > from && ADDED.test(r.text) || i >= from && MORE.test(r.text))) seen.clash = true;
    const day = r.date && !(r.asked.date && seen.date && r.date !== seen.date), time = r.time && !(r.asked.time && seen.time && r.time !== seen.time);
    if (i > from && (r.date && seen.date && r.date !== seen.date || r.time && seen.time && r.time !== seen.time) || (r.date || r.time) && !r.sureWhen) seen.sureWhen = false;
    if (day && seen.date && seen.date !== r.date) was.push(seen.date);
    if (time && seen.time && seen.time !== r.time) was.push(seen.time);
    if (day) { seen.date = r.date; seen.eve = r.eve; }
    seen.days = !seen.date && (seen.days || r.days);
    if (time) seen.time = r.time;
    seen.times = !seen.time && (seen.times || r.times);
    seen.torn ||= r.torn; seen.strange ||= r.strange; seen.stray ||= r.stray; seen.off = [...seen.off, ...r.off]; seen.way = [...seen.way, ...r.way.filter(x => !seen.way.some(y => y.item === x.item))];
    seen.rest += ' ' + r.rest; seen.lettering ||= r.lettering;
  }
  const fresh = given || mine.some(r => r.row || r.guess || r.count || r.date || r.time) || !!seen.row && !reads[0].row;
  return { ...seen, sent, ask: [...new Set(mine.flatMap(r => r.ask))].filter(x => !seen.rows.includes(x)), stop: mine.some(r => r.stop), change: mine.some(r => r.change), fresh };
}

/* ── 함께 찾는 상품과 더하는 것의 수 ── */
const COUNTER = '(?:개|판|상자|박스|세트|병|다발|봉지|장|팩|묶음|건)', JOINT = '(?:으로|로|를|을|은|는|이|가|도)?', LINKS = /^(?:[\s,+&/·]|이?랑|하고|와|과|및|그리고|도|을|를|은|는)*$/, PUT = `(?:${COUNTERS}|공기|번(?!째|호)|회(?![원의전])|스푼|방울)`;
const COUNTED = new RegExp(`(?:(?<![가-힣])|(?=\\d))(?:(${NUMBER})\\s*${COUNTERS}|(하나|둘|셋|넷))`, 'g');
/* 담는 수(SPLIT, ASTRAY)는 따로 센 수나 크기가 있을 때만 걷는다. 그것뿐이면 몇 개를 찾으시는지 읽지 못한 것이다(readOne). 「5개씩 나눠 담아 주세요」(EACH)는 앞에서 이미 세셨을 때만 걷는다. 「3개씩 포장해서 10개요」는 모두 몇 개인지 알 수 없다 */
const counts = s => says(s, 0, COUNTED, true) || AMOUNTS.test(s), unpack = (ctx, menu, s) => { const rest = s.replace(astray(ctx, menu), ' ').replace(SPLIT, '나눠'), t = rest !== s && (counts(rest) || cakeShop(ctx.canon) || /\d\s*호(?![가-힣])/.test(rest)) ? rest : s; return t.replace(EACH, (all, at) => (counts(t.slice(0, at)) ? '나눠' : all)); };
/* 상품이 아니라 함께 넣는 것의 수(「초 3개」, 「토퍼도 하나」) */
const BESIDE = /(?:초|촛불|폭죽|토퍼|포크|스푼|숟가락|젓가락|수저|나이프|칼|접시|빨대|냅킨|카드|엽서|편지|메시지|문구|리본|쇼핑백|종이백|봉투|스티커|보냉[팩백]|아이스팩)\s*(?:을|를|은|는|이|가|도|만)?\s*$/;
/* 「쿠키 2개, 마카롱과 휘낭시에 3개씩」. 이름과 수를 적힌 차례대로 짝짓는다. 「씩」이나 「각각」이 붙은 수는 그 문장에서 아직 수를 받지 못한 이름 모두의 것이고, 그냥 수는 바로 앞 이름의 것이다.
   { counts, sure }를 돌려준다. 여럿 가운데 고르시는 말이거나, 글에서 찾지 못한 이름이나 짝을 찾지 못한 수가 남으면 정하지 않는다(null).
   「쿠키 10개」처럼 묶음의 값을 적어 둔 상품을 「쿠키 20개」라고 부르셨으면, 그 수가 낱개인지 묶음인지 알 수 없어 정하지 않는다.
   「쿠키 5 마카롱 3」처럼 세는 말 없이 이름 바로 뒤에 적으신 수는 그 이름의 수로 읽되 짐작이라고 알린다(sure: false). 고쳐 말씀하신 글(「1호 아니고 2호요」)이면 정하지 않는다 */
const PACK = new RegExp(`(?:^|\\s|[가-힣a-z])${NUMBER}\\s*(?:${UNITS.flat().join('|')}|송이|조각|구|입|인분)$`, 'i');
const LARGE = /^(?!.*(?:조각|미니|컵|한입|낱개)).*(?:케이크|케익|꽃다발|꽃바구니|부케|화환|화분|\d\s*호(?![가-힣]))/;
function bundle(rows, raw, as = new Map(), heads = false) {
  // 한 분씩 받는 가게에서는 「남성 커트 2명 여성 커트 1명」의 사람 수가 그 상품의 수다
  const unit = heads ? `(?:${COUNTERS}|명(?!함|절|품)|분(?!량|의|정도|쯤|짜리))` : COUNTERS;
  // 「젤네일이랑 패디큐어 둘 다요」의 둘은 두 가지라는 말이다
  const text = String(raw).normalize('NFKC').replace(/(?<![가-힣])([둘셋넷])\s*다(?![가-힣])|(?<![가-힣])([둘셋넷])\s*다(?=요|\s*(?:부탁|주|예약|할|하))/g, (all, a, b) => ('둘셋넷'.indexOf(a || b) + 2 === rows.length ? ' ' : all));
  if (rows.length < 2 || rows.length > 6 || rows.some(row => as.has(row) && PACK.test(row.item)) || /(?<!나)중\s*에|중\s*하나|중\s*(?:어떤|뭐|무엇)|아니면|또는|혹은|거나|(?:호|크|키|발|트|사진)나\s|vs|말고|대신|(?<![가-힣])아니(?:고|라|요|다|에요|예요)?(?![가-힣])/i.test(text)) return null;
  const names = rows.map((row, i) => ({ i, own: !as.has(row), says: as.get(row) || spaced(row.item) })).sort((a, b) => b.own - a.own || b.says.length - a.says.length);
  const token = new RegExp(`${names.map(x => `(?<n${x.i}>${x.says})`).join('|')}|(?<each>각각?\\s*)?(?:(?<many>${NUMBER})\\s*(?:(?<box>박스|상자|봉지|세트|판|팩|묶음)|${unit})|(?<word>(?<![가-힣])(?:하나|둘|셋|넷)))(?<per>\\s*씩)?|각각?\\s*(?<bare>\\d{1,3})(?!\\d)|(?<![\\d.,:/~-])(?<num>[1-9]\\d{0,2})(?![\\d.:~/-]|,\\d|\\s*(?:[월일시분호원번만천년층차]|kg|g|cm|명|인|살|시간|주))`, 'gi');
  const counts = rows.map(() => 0), met = new Set();
  let waiting = [], first = 0, end = 0, after = false, loose = false;
  // 이름과 그 이름들이 함께 받을 수 사이에 다른 물건의 이름이 끼었으면 정하지 않는다(「쿠키, 마카롱, 스콘 2개씩」)
  const joined = (list, at) => list.every((x, k) => LINKS.test(text.slice(x.end, list[k + 1]?.at ?? at)));
  for (const m of text.matchAll(token)) {
    const g = m.groups, i = rows.findIndex((_, k) => g['n' + k] !== undefined), gap = text.slice(end, m.index), past = end;
    end = m.index + m[0].length;
    if (i >= 0) { met.add(i); if (!counts[i] && !waiting.some(x => x.i === i)) waiting.push({ i, at: m.index, end }); after = true; continue; }
    // 낱개 값만 있는 것을 박스로 부르셨으면 몇 개인지 알 수 없다(「쿠키 두 박스랑 휘낭시에 3개」)
    if (g.box && (waiting.length ? waiting : names).some(x => single(rows[x.i], g.box))) return null;
    if (g.num) {
      // 이름과 이 수 사이에 조사와 쌍점만 있어야 그 이름의 수다. 그 밖의 수는 답하지 않은 말로 보인다
      if (!after || !waiting.length || !new RegExp(`^\\s*${JOINT}\\s*[:：]?\\s*$`).test(gap)) { end = past; continue; }
      counts[waiting.pop().i] = Number(g.num); loose = true; after = false; continue;
    }
    const n = valueOf(g.many || g.word || g.bare), each = !!(g.each || g.per || g.bare), same = waiting.filter(x => !/[.!?]\s/.test(text.slice(x.at, m.index)));
    if (each && same.length) { if (!joined(same, m.index)) return null; for (const x of same) counts[x.i] = n; waiting = waiting.filter(x => !same.includes(x)); }
    else if (each && !counts.some(Boolean) && !waiting.length) first = n;
    else if (!each && after && waiting.length && new RegExp(`^\\s*${JOINT}\\s*$`).test(gap)) counts[waiting.pop().i] = n;
    // 나눠 담는 말(「2개씩 포장해 주세요」)과 함께 넣는 것의 수는 상품의 수가 아니다. 그 말은 답하지 못한 말로 보인다
    else if (!each && !BESIDE.test(gap)) return null;
    after = false;
  }
  if (met.size < rows.length || rows.some((row, i) => counts[i] > 1 && SETS.test(row.item) && !SETS.test(text))) return null;
  if (first && !counts.some(Boolean)) return { counts: counts.map(() => first), sure: true };
  if (counts.every(Boolean)) return { counts, sure: !loose, loose };
  // 「딸기 케이크 1호랑 마카롱 5개요」의 케이크는 하나다. 수가 없는 것이 모두 큰 것이고 수를 적으신 것이 모두 작은 것일 때만 그렇게 읽고, 짐작이라고 알린다. 「쿠키랑 마카롱 5개」는 정하지 않는다
  if (counts.some(Boolean)) return rows.every((row, i) => LARGE.test(row.item) === !counts[i]) ? { counts: counts.map(n => n || 1), sure: false, loose: true } : null;
  return new RegExp(`\\d\\s*${unit}`).test(text.replace(token, ' ')) ? null : { counts: rows.map(() => 1), sure: false };
}
const OFFED = new RegExp(`${NO}|${SELF}|${LATER}|${NOT_YET}`);
/* ── 곁들이를 두고 하신 말 ── 「토퍼도 하나 추가해 주세요」. 아는 꼴일 때만 값을 정한다. 모르는 풀이말(「토퍼 보관해 주세요」)이나 읽지 못한 수(「여러 개」, 「두 종류」)가 있으면 견적을 비운다.
   ASKS는 이름 뒤에서 넣어 달라고 하신 말까지를 통째로 읽는다: 조사, 수(MANY)와 어떻게(IN_WAY), 그리고 부탁(PUTS, WILLS). 그 사이에 모르는 말이 끼면 읽지 않는다 */
const PLEASE = '\\s*(?:(?:좀|꼭|다|함께|같이|모두)\\s*)?(?:주[세시십실심셔면신]|줘|주라|달라|드려|부탁|요청)', PEOPLE_OF = `(?:${NUMBER})\\s*(?:인분|명분|명(?!함|절|품)|분(?!량|의|정도|쯤|짜리))`, EA = `(?:하나|둘|셋|넷)|(?:${NUMBER})\\s*${PUT}|${PEOPLE_OF}`, EACH_OF = '(?:각각|각자|모두|전부|전원|[둘셋넷]\\s*다|다(?=\\s)|(?:인원|사람|머리)\\s*수?\\s*(?:대로|만큼)|(?:수량|개수|갯수)\\s*(?:대로|만큼))';
const JUST = `같이|함께|추가(?:로)?|따로|꼭|좀|그냥|혹시|또|더|(?:그것|그거|이것|이거)(?:도|을|를|로)?|${EACH_OF}(?:에(?:다가?)?|도)?`, IN_WAY = `(?:${JUST}|위에|(?:케이크|거기|여기|그)\\s*(?:위)?에(?:다가?|도)?|(?:[가-힣]+(?:은|는|ㄴ|쁜|큰|운|른)\\s*(?:거|걸|것))(?:로|으로|를|을)?|(?:가장\\s*|제일\\s*|좀\\s*)?(?:예쁘게|이쁘게|귀엽게|크게|작게|깔끔하게|심플하게|단순하게|화려하게)|[가-힣a-zA-Z]+(?:\\s*(?:모양|디자인|색|색상|컬러|스타일|버전|느낌|재질|문구))?(?:으로|(?<=[가-힣])로)(?:만)?)`;
/* 넣어 달라는 말. 꽂고, 묶고, 찍고, 빌리는 것까지 곁들이를 해 드리는 말만 둔다 */
const PUTS = `(?:넣어|꽂아|꼽아|올려|얹어|달아|붙여|끼워|둘러|묶어|더해|합쳐|곁들여|챙겨|담아|씌워|발라|뿌려|그려|꾸며|입혀|찍어|뽑아|빌려|(?:추가|포함|준비|마련|신청|선택|적용|제작|장식|포장|촬영|인쇄|출력|인화|진행|대여|시술)?해)`;
const WILLS = `(?:넣|꽂|얹|담|찍|받)(?:을게|을께|을래|겠|으려|고|구|기로|[은는]\\s*걸로|[었았]으면\\s*(?:좋|해요|합니다|하)|으면\\s*좋)|(?:올릴|달|붙일|끼울|두를|묶을|더할|곁들일|빌릴|쓸|살)(?:게|께|래)|(?:써|있어|넣어|(?:사용|이용|추가|포함)해)야\\s*(?:해|돼|되|합|됩|하|할)|(?:넣을|꽂을|받을|쓸|빌릴|(?:추가|포함|사용)?할)\\s*(?:수\\s*있(?:었)?으면\\s*(?:좋|해요|합니다)|거(?:예요|에요|라)|겁니다|건데|예정)|(?:올리|달|붙이|끼우|두르|묶|더하|곁들이|빌리|쓰)고\\s*싶|(?:올렸|달았|붙였|묶었)으면\\s*(?:좋|해요|합니다)|(?:추가|포함|신청|선택|적용|주문|예약|구매|구입|사용|이용|대여|진행|촬영|제작)?(?:도|을|를|으로|로|만)?\\s*(?:할게|할께|할래|하겠|하려[고구는]|하고(?:\\s*싶|\\s*시퍼|요)|하구요|하기로|합니다|했으면\\s*(?:좋|해요|합니다|하)|하면\\s*좋|하는\\s*걸로|하는\\s*것으로)`;
const NOUNED = '(?:추가|포함|신청|선택|적용)(?:하고(?![가-힣])|이?요|이?에요|예요|입니다|합니다|해요|원해|원합|희망|\\s*(?:(?:예약|주문|신청|구매)\\s*)?(?:부탁|요청|주[세시]|원해|원합|희망))|(?:추가|포함)(?=\\s*[.!~]?\\s*$)', WISH = '(?:부탁|요청(?:드|합|해|이)|주[세시십실심셔면]|줘|원해요|원합|원하[고구]|희망|필요(?:해요|합니다|하[고구]|해서|할\\s*것\\s*같)|있(?:었)?으면\\s*(?:좋|해요|합니다|하))';
const wishes = way => new RegExp(`^\\s*(도|까지|은|는|을|를|이|가|만|으로|로|이?랑|하고|와|과|에|에다가?|에도)?\\s*((?:(?:${EA})(?:에(?:만|다가?)?|만|씩|도|정도|쯤)?(?:으로|로|를|을|은|는)?(?=\\s|$|이?[요용여.!~]|추가|부탁|주|넣|더|할|해|만)\\s*|${way}(?=\\s|$|[요용여.!~]|추가|부탁|주|넣|할|해)\\s*)*)(?:(${PUTS})(?:${PLEASE}|서(?![가-힣]))|(${WILLS})|(${NOUNED})|(${WISH})|이?([요용여])(?![가-힣])|(?=\\s*[.!~]*\\s*$))`), ASKS = wishes(IN_WAY), ASKS_ONLY = wishes(`(?:${JUST})`);
const PER_ONE = /각각|각자|마다/, MANY = new RegExp(`(?:(하나|둘|셋|넷)(?!\\s*다)|(${NUMBER})\\s*(?:${PUT}|(인분|명분|명|분)))(만|씩)?`, 'g'), EVERY = new RegExp(`(?<![가-힣])(?:각각|각자|모두|전부|전원|[둘셋넷]\\s*다|다(?=\\s))`), LEAD_ALL = new RegExp(`(?:(?<![가-힣])(?:각각|각자|모두|전부|전원|[둘셋넷]\\s*다|다\\s*같이|다)|[가-힣](?:마다|에\\s*(?:모두|전부|다|각각)))(?:에(?:다가?|도)?|도)?\\s*(?:(?:하나|한\\s*개|1\\s*개)씩\\s*)?$|(?<![가-힣])(?:하나|한\\s*개|1\\s*개|낱개)씩\\s*$`);
/* 그 말이 부탁이면 { n 몇 개, people 「8명분」처럼 몇 분 몫인지, each 하나마다 그만큼인지, all 모두에인지, soft 이름만 부르신 것인지 }를, 아니면 null을 돌려준다. 수가 둘이면(「2개나 3개」) 정하지 않는다 */
function asksFor(rest, lead = '') {
  const m = ASKS.exec(rest);
  if (!m) return null;
  const [, josa = '', mid, puts, wills, nouned, wish] = m, many = [...mid.matchAll(MANY)], bare = !puts && !wills && !nouned && !wish;
  if (many.length > 1 && new Set(many.map(x => valueOf(x[1] || x[2]))).size > 1) return null;
  const n = many.length ? valueOf(many[0][1] || many[0][2]) : 0, over = `${mid} ${LEAD_ALL.exec(lead)?.[0] || ''}`, all = EVERY.test(mid) || LEAD_ALL.test(lead);
  // 부탁하는 말 없이 이름만 부르셨으면(「토퍼도요」, 「토퍼도 같이요」) 더하자는 말이 붙었을 때만 부탁이다
  if (bare && !n && !/^(?:도|까지)$/.test(josa) && !/같이|함께|추가/.test(mid)) return null;
  return { n, people: many.some(x => x[3]), each: many.some(x => x[4] === '씩') || PER_ONE.test(over), all, soft: bare || !puts && !wills && !nouned && !mid.trim() };
}
/* 값에 넣은 부탁을 걷는다. 넣어 달라는 말과 수로만 된 데까지다. 「토퍼는 핑크로 해 주세요」의 핑크처럼 어떻게 해 달라는 말은 남긴다 */
function pluck(text, name) {
  let out = '', at = 0;
  for (const m of text.matchAll(new RegExp(feeAt(name), 'gi'))) {
    const tail = text.slice(m.index + m[0].length), same = SAME_THING.exec(tail)?.[0].length || 0, said = ASKS_ONLY.exec(tail.slice(same).replace(IF_OK, all => ' '.repeat(all.length)));
    if (m.index < at || !said || !(said[3] || said[4] || said[5] || said[6])) continue;
    const end = m.index + m[0].length + same + said[0].length;
    out += `${text.slice(at, m.index)} `; at = end + /^[가-힣]*/.exec(text.slice(end))[0].length;
  }
  return out + text.slice(at);
}
/* 되는지, 얼마인지, 어떤 것이 있는지 물으신 말. 「가능하면 넣어 주세요」는 묻는 말이 아니라 부탁이고, 「가능하면 알려 주세요」는 묻는 말이다(IF_OK) */
const PRICED_AT = /얼마|비용|가격|금액|단가|요금|궁금|추가금/, WHETHER = /있나|있는(?:지|가(?!게)|\s*(?:거예요|거에요|건가|거죠))|되나|되는|될까|가능|하시나/, IF_OK = /(?:(?:가능|괜찮|되|된다|돼)[가-힣]{0,4}|[가-힣]+\s*수\s*있(?:으|다))면(?!\s*(?:좋|해요|합니다))/g, TELL = /알려|말씀|연락|답변|답장|답\s|확인|문의|궁금/;
/* 「토퍼도 하나요」는 하는지 물으신 말이다. 「토퍼 딸기 케이크 하나요」의 하나는 케이크의 수고, 「케이크에 토퍼 추가 하나요」는 어느 쪽인지 모른다 */
const DO_YOU = /^\s*(?:(?:제작|작업|추가|주문|서비스|장식|판매|대여|포장|옵션)\s*)?(도|은|는|을|를)?\s*(?:(?:따로|직접|같이|함께)\s*)?하나요/;
const TELL_ME = /(?:종류|사진|이미지|디자인|시안|샘플|예시|견적|정보|목록|안내|설명|크기|사이즈|색상)[^.!?\n]{0,12}(?:알려|보여|보내\s*주|볼\s*수|주[세시]|부탁|있(?:나|는|을|어)|궁금|문의)|(?:추천|확인|안내|설명|문의|상담)\s*(?:좀\s*)?(?:부탁|해\s*주|드려|드립|주세|받)|어떤\s*(?:게|거|것|종류|디자인)|어떻게|무슨|뭐가|뭐\s*있/;
/* 넣은 주문의 값이나 되는지를 물으신 말(「토퍼 2개 추가해서 될까요?」, 「포함해서 얼마예요?」)은 그것까지 부탁하신 것이다 */
const WITH_IT = /(?:추가|포함)\s*(?:해서|하고|한|된)|포함\s*(?:가격|금액|비용|견적|얼마)|넣어서|넣고|넣은|꽂아서|꽂고|꽂은|까지\s*(?:해서|하면|다|모두)|합쳐|합해|더해/;
/* 「케이크 하나요. 토퍼도 하나요」의 하나. 뒤에 다른 말 없이 수만 말씀하신 꼴이다. 「둘 다」는 수가 아니다 */
const ON_ITS_OWN = new RegExp(`^(?:도|는|은|만)?\\s*(?:(하나|둘|셋|넷)(?!\\s*다)|(${NUMBER})\\s*${PUT})(만|씩)?(?=[요여용이예\\s]|랑|하고|와(?![가-힣])|과(?![가-힣])|$)`);
/* 손님이 따로 마련하시는 것. OWNED는 이름 앞에서 꾸미는 말이고(「제가 산 토퍼」), OWN_DO는 그 말만으로 손수라는 것을 아는 말이며, OWN_ACT는 「제가」, 「직접」이 있을 때만 그렇다(「제가 토퍼 꽂을게요」). 「토퍼 챙겨 주세요」는 부탁이다 */
const MYSELF = '(?:제가|저희가|저흰|전|저는|저희는|저희\\s*쪽(?:에서|이|은)?|내가|직접|손수|셀프로?|알아서|따로|집에서|(?:친구|엄마|아빠|언니|누나|오빠|형|동생|남편|아내|와이프|신랑|신부|남자친구|여자친구|가족|부모님|어머니|아버지|지인)(?:들)?(?:이|가|께서))';
const OWNED = new RegExp(`(?:(?<![가-힣])(?:산|사\\s*(?:둔|온|간|놓은|놨던)|사온|사간|가져(?:간|온|갈|오는|가는)|챙겨\\s*(?:간|온|갈)|챙긴)|(?<![가-힣])(?:구매한|구입한|구한|준비한|준비해\\s*(?:간|온|둔|갈))|${MYSELF}\\s*(?:[^.!?\\n]{0,8}\\s)?(?:만든|만들어\\s*(?:간|온|갈)|맞춘|주문한|시킨|고른|갖고\\s*있는|가지고\\s*있는)|(?:집에|갖고|가지고)\\s*있(?:는|던))\\s*$`);
const OWN_DO = /가져\s*(?:갈|가겠|가려|가요|갑|왔|올|오겠|갔)|(?:가지고|갖고|들고|사서|구해서?|만들어서?|챙겨서?)\s*(?:갈|가겠|가려|가요|갑|왔|올|오신|온대|간대|갔)|챙(?:길게|길께|기겠|겼|긴대)|준비(?:할게|할께|하겠|했|한대|해\s*(?:갈|가겠|가려|뒀|놨|둘|둔|올|왔))|사\s*(?:갈|가겠|가려|뒀|놨|놓|왔|올)|^\s*(?:은|는)\s*(?:그냥\s*)?살[게께]|샀|구했|만들었|만들\s*거|(?:주문|구매|구입)(?:을\s*)?(?:했(?!으면)|해\s*(?:뒀|놨|둔))|배송\s*시|시켜\s*(?:놨|뒀)|시켰|집에\s*(?:도\s*)?있|^\s*(?:은|는|이|도)?\s*(?:이미\s*|벌써\s*)?있(?:어요|습니다|고요|구요|으니|어서|거든)/;
/* 「토퍼 제가 가져갈 건데 꽂아 주실 수 있나요?」, 「토퍼 가져가도 되나요?」 */
const BRING_IN = /(?:가져|가지고|갖고|들고|사서|챙겨서?|만들어서?)\s*(?:갈|가도|가면|가려|가는데|와도|왔|온|올)/;
const OWN_ACT = /(?:꽂|넣|얹|붙|달|올|끼|꾸|장식|준비|챙|만들|구|주문|구매|구입|살|사|할게|할께|하겠|한대)/, ADDS_ON = /추가|신청|선택|주문할|구매할|고를|고르/;
/* 물으신 바로 뒤나 다음 글에서 「되면 넣어 주세요」, 「그럼 2개씩 넣어 주세요」라고 이어 부탁하신 말. 무엇인지는 앞에 있다. if는 조건이나 「그것도」처럼 이어 받는 말이 있는지다 */
const AND_THEN = /^[\s.!?？~,ㅎㅋㅠㅜ^]*((?:(?:네|넵|아|혹시|그럼|그러면|만약)\s*,?\s*)*(?:(?:가능|되|된다|돼|괜찮|있)[가-힣]*면\s*,?\s*)?(?:(?:그것|그거|이것|이거)(?:도|을|를|로)?\s*)?)/;
const thenPut = text => { const lead = AND_THEN.exec(text)[1], rest = /^[^.!?？~\n]*/.exec(text.slice(AND_THEN.exec(text)[0].length))[0], put = /^\s*(?:도|까지|은|는|이|가)(?![가-힣])/.test(rest) ? null : asksFor(rest); return put && { ...put, led: !!lead.trim() }; };
/* 값을 여쭈신 뒤에 온 글의 「그럼 하나 넣어 주세요」 */
const putBack = text => { for (const s of String(text).normalize('NFKC').split(/(?<=[.!?~])\s*|\n+/)) { const put = thenPut(s); if (put && !(put.soft && !put.n)) return put; } return null; };
const MANNER = '(?:[가-힣]+(?<![가에])게|[가-힣]+히|잘|빨리|얼른|최대한|되도록)', DONE_SO = new RegExp(`^\\s*[은는이가을를]?\\s*${MANNER}(?=\\s|해|하|부)`), SO_DONE = new RegExp(`(?:^|[\\s,.!?~])${MANNER}\\s*$`);
/* 촬영에 본디 하나는 들어 있는 것. 「의상 2벌로 할게요」가 모두 두 벌인지 두 벌을 더하자는 말씀인지는 「추가」나 「더」가 있어야 안다 */
const HAS_ONE = /^(?:의상|옷|한복|드레스|턱시도|배경|콘셉트|컨셉|헤어|메이크업)$/;
/* 「토퍼에 이름 넣어 주세요」, 「토퍼 문구는 생일축하로 해 주세요」. 무엇을 적을지 말씀하신 것은 그것을 넣어 달라는 말이다 */
const LETTERS_ON = new RegExp(`^\\s*(?:에|에는|에다가?)?\\s*(?:문구|글씨|글자|이름|메시지|멘트)(?:는|은|를|을|도)?\\s[^.!?\\n]*(?:${PUTS}${PLEASE}|부탁|할게)`);
/* 그 곁들이를 몇 번 더할지. times는 말씀하신 수로 몇 번인지 셈하는 함수다(solio-reply-fees.cjs의 timesOf). 되는지, 얼마인지만 물으셨으면 -1이고, 넣지 말라고 하셨으면 null, 손수 마련하시면 undefined, 분명하지 않은 말이면 0이다.
   그 부탁이 끝난 데까지만 본다. 「토퍼도 넣어 주세요, 주차 가능할까요?」와 「토퍼 넣고 초는 빼 주세요」의 뒷말은 토퍼를 두고 하신 말이 아니다.
   여러 번 말씀하셨으면(「토퍼는 얼마예요? 토퍼도 넣어 주세요」, 「토퍼 필요 없어요. 아 토퍼 넣어 주세요」) 분명한 말 가운데 마지막 것을 따른다. 세신 수가 서로 다르면 정하지 않는다(0).
   others는 이 가게의 다른 것들의 이름이다. 「토퍼랑 화병 추가해 주세요」의 추가는 둘 다 넣어 달라는 말이고, 「토퍼랑 화병 2개요」의 2개는 화병의 수다 */
/* 「원본 파일도 꼭 주세요」의 파일은 이름에 붙는 말이다 */
const SAME_THING = /^\s*(?:파일|데이터|장식|옵션|제품|상품)(?=도|까지|은|는|을|를|이|가|만|\s|$|[요,.!?~])/;
const LINK_TO = '\\s*(?:이?랑|하고|와|과|및|도|[,+＋&·/])\\s*';
function addon(text, name, times, others = []) {
  const names = others.filter(x => x && x !== name).sort((a, b) => b.length - a.length).map(feeAt).join('|'), next = names && new RegExp(`^${LINK_TO}(?:${names})(?:도|를|을)?`, 'i'), prev = names && new RegExp(`(?:${names})${LINK_TO}$`, 'i');
  // 「토퍼 올린 딸기 케이크 하나요」, 「딸기 케이크 (토퍼 포함) 하나요」. 바로 뒤가 이 가게의 상품일 때만 그렇게 읽는다
  const onto = names && new RegExp(`^\\s*(?:(?:올린|얹은|달린|들어간|장식된|장식한|있는|포함|추가)|(없는))\\s*(?:(?:거|걸|것으)로\\s*)?(?:${names})`, 'i');
  const all = String(text).normalize('NFKC'), at = [...all.matchAll(new RegExp(feeAt(name), 'gi'))].map(m => [m.index, m.index + m[0].length]), heard = at.map(([from, end], i) => {
    let to = end + (SAME_THING.exec(all.slice(end))?.[0].length || 0), joined = false;
    for (let m; next && (m = next.exec(all.slice(to, to + 60))); joined = true) to += m[0].length;
    const part = /^[^.!?？~\n]{0,40}/.exec(all.slice(to, at[i + 1]?.[0]))[0], said = part.split(/[,;/]|(?<=주[세시]\S{0,3}|할게요?|부탁\S{0,5}|[해하]고요?|싶은데요?)\s(?!\s*(?:싶|시퍼))|(?<=(?:넣|꽂|달|올리)고)\s+(?=[가-힣]+(?:은|는|도|만|을|를)\s|[가-힣\s]{1,16}(?:빼|필요\s*없|없이|제외|말아))/)[0], ask = said.replace(IF_OK, ' '), query = said === part && /^\s*[?？]/.test(all.slice(to + part.length));
    const before = all.slice(0, from), lead = before.slice(before.search(/[^.!?？\n]*$/)), near = lead.slice(lead.search(/[^,]*$/)), pleads = new RegExp(PLEASE).test(said);
    const pair = joined || !!prev && prev.test(lead.slice(-40)), put = said => { const x = { ...said, n: joined && !said.each ? 0 : said.n || 0, pair }, n = times(x); return n > 0 ? { clear: true, n, told: x.n } : { n: 0 }; };
    // 손님이 따로 마련하시는 것이면 값을 받지 않고, 그 말은 답한 말로 치지 않는다(undefined). 「토퍼 꽂아서 가져갈게요」는 꽂아 둔 것을 찾아가신다는 말이다
    const taken = /^\s*(?:[가-힣]*[아어해워]서|[가-힣]*하고|[가-힣]*넣고)\s/.test(said);
    if (OWNED.test(near)) return { clear: true };
    if (!taken && (query ? BRING_IN.test(ask) : OWN_DO.test(ask)) && !new RegExp(`(?:챙겨|준비해)${PLEASE}`).test(ask)) return { clear: true };
    if (!query && !taken && !pleads && new RegExp(`${MYSELF}(?=\\s|$)`).test(`${near} ${said}`) && OWN_ACT.test(said)) return ADDS_ON.test(said) ? { n: 0 } : { clear: true };
    // 「토퍼는 괜찮아요」, 「토퍼 X」는 사양하시는 말이다
    if (!query && /^\s*(?:(?:은|는)\s*(?:따로\s*|그냥\s*)?괜찮(?:아요|습니다|을\s*것)|(?:은|는)?\s*[:：]?\s*[xX×](?![a-zA-Z]))/.test(said)) return { clear: true, n: null };
    // 「토퍼 없이 하나요」의 하나는 케이크의 수다
    if (OFFED.test(ask) || /마세|마시|마십|않|안\s|없어|없을|괜찮/.test(ask)) return /나요|까요|가요|는지|괜찮|안\s*되/.test(query ? said : said.replace(/((?:없이|빼고|빼구|제외하고|말고)(?:\s+[가-힣A-Za-z\d]+){0,4}\s+)하나요/, '$1')) ? { n: 0 } : { clear: true, n: null };
    // 「케이크 하나요. 토퍼도 하나요」, 「케이크 하나랑 토퍼 하나요」의 하나는 수다. 다른 것을 세지 않으셨으면 「토퍼 하나요」는 하는지 물으신 말일 수 있다
    const own = ON_ITS_OWN.exec(said), rest = own ? said.slice(own[0].length) : said, listed = COUNTS_AT.test(lead), more = !HAS_ONE.test(name) || /추가|더(?![가-힣]*(?:블|운))|^\s*(?:도|을|를|까지)?\s*(?:(?:꼭|좀|같이|함께)\s*)*넣/.test(said) || /추가\s*$/.test(before);
    // 본디 하나는 들어 있는 것이라 「의상 한 벌로 할게요」는 더하는 말이 아니고, 「의상 2벌로 할게요」는 두 벌을 더하자는 말씀인지 모른다
    if (!more && !query && /^\s*(?:은|는)?\s*(?:하나|(?:한|1)\s*[가-힣]{1,2}?)(?:만|으?로(?:만)?)(?:\s|$)/.test(said)) return { clear: true };
    const base = x => (more ? put(x) : !x.n && /^\s*(?:도|까지)/.test(said) ? put(x) : { n: 0 });
    // 「케이크+토퍼 2개요」의 2개는 토퍼의 수일 수도, 둘 다의 수일 수도 있다
    if (own && pair && !joined && valueOf(own[1] || own[2]) > 1 && !COUNTS_AT.test(lead)) return { n: 0 };
    const wish = own && { n: valueOf(own[1] || own[2]), each: own[3] === '씩' || PER_ONE.test(LEAD_ALL.exec(near)?.[0] || ''), all: LEAD_ALL.test(near) };
    if (own && !/^\s*(?:나|이나|또는|아니면|정도|쯤)/.test(rest) && !WHETHER.test(rest) && (PRICED_AT.test(rest) ? listed : !query) && (own[2] || pair || COUNTS_AT.test(before) || COUNTS_AT.test(all.slice(to + own[0].length))) && (asksFor(said, near) || PRICED_AT.test(rest) || !rest.trim() || /^\s*(?:이?요|이?에요|예요|입니다|이고|이구|(?:이?랑|하고|와|과)(?![가-힣]))/.test(rest) || /^\s/.test(rest) && COUNTS_AT.test(rest))) return base(wish);
    // 「토퍼 있는 거 꽂아 주세요」는 손님께 있는 것인지 가게에 있는 것인지 모른다
    if (/^\s*있(?:는|던)\s*(?:거|걸|것)(?!\s*으?로)/.test(said)) return { n: 0 };
    const on = onto && onto.exec(said);
    if (on && on[1]) return { clear: true, n: null };
    if (on || /[(（]\s*$/.test(before) && /^\s*(?:포함|추가)\s*[)）]/.test(said)) return base({});
    // 「캔들 55개 + 개별 포장이면 얼마예요?」는 그것까지 더한 값을 물으신 것이다
    if (/[+＋]\s*$/.test(before) || /^\s*(?:까지\s*)?이?면(?:은|요)?\s/.test(said) && PRICED_AT.test(said)) return base(asksFor(said, near) || {});
    const doing = DO_YOU.exec(said);
    if (doing && !doing[1] && !query && !PRICED_AT.test(said)) return { n: 0 };
    if ((PRICED_AT.test(said) || WHETHER.test(ask) || TELL_ME.test(said) || doing || ask !== said && TELL.test(said)) && !WITH_IT.test(said)) {
      if (/보내\s*드|보낼게|첨부|참고/.test(said)) return { n: 0 };
      const then = said === part && thenPut(all.slice(to + part.length));
      return !then ? { n: -1 } : then.soft && !then.led && !then.n ? { n: 0 } : base(then);
    }
    // 「보정은 자연스럽게 부탁드려요」, 「예쁘게 보정해 주세요」는 본디 하는 일을 어떻게 해 달라는 말씀이라 값을 더하지 않는다. 답한 말로도 치지 않는다
    const asked = asksFor(ask, near) || LETTERS_ON.test(said) && {} || WITH_IT.test(said) && !/[을ㄹ]지|고민/.test(said) && { n: own ? wish.n : 0, all: wish?.all };
    if (WORK.test(name) && !asked?.n && !/추가|더\s|^\s*(?:도|까지)/.test(said) && (DONE_SO.test(said) || SO_DONE.test(before))) return { clear: true };
    if (!asked || query && !WITH_IT.test(said)) return /[나까가]요|는지/.test(said) || query ? { n: 0 } : (joined || /(?:이?랑|하고|와|과|및|그리고|,|[+＋])\s*$/.test(before)) && /^\s*(?:이?[요용여])?\s*$/.test(said) ? base({}) : { n: 0 };
    return base(asked);
  });
  let last = null;
  for (const x of heard.filter(x => x.clear)) last = !last || !(x.n > 0 && last.n > 0) ? x : !x.told ? last : !last.told || last.told === x.told ? x : { n: 0, told: true };
  return last ? last.n : heard[0]?.n ?? 0;
}

/* ── 답을 쓰지 못한 말 ── 손님 글의 모든 문장을 본다. 답장에 쓴 말과 인사, 사연을 걷어 내고도 말이 남으면 그 문장을 빠짐없이 보여 드린다. 넉넉히 남기는 쪽이 놓치는 쪽보다 낫다.
   답을 더 적으실 만한 것(open)은 넷이다: 묻거나 부탁하는 문장, 값을 적은 상품이 든 문장(「생초코 케이크 하나요」의 「생초코」), 답장에 쓰지 않은 수가 든 문장, 뒤에 덧붙여 보내신 글의 문장(「생크림으로요」).
   그 밖에 남은 문장(aside)은 보내기 전에 볼 것으로만 알린다. 수는 답장에 쓴 것(used)만 걷는다. 읽지 못했거나 다르게 읽은 수는 이렇게 사장님 눈에 띈다.
   묻는 마디는 더 조심한다. 답장이 답한 말(ASKED)로만 되어 있을 때만 답한 것으로 보고, 그 밖의 말이 하나라도 있으면 보인다. 세는 말 없이 적힌 수도 답장에 쓴 것이 아니면 한 자리라도 보인다.
   off는 손님이 빼신 상품과 더하는 것의 이름이다(without, addon). 그 말은 보내기 전에 보시게만 한다.
   says는 답장에 적은 글이다. 가게 정보로 답한 주제의 문장에서는 거기 적힌 말을 답한 것으로 본다. echo면 사장님이 손님 글을 보고 지으신 견적이라 모든 문장에서 그렇게 보고, 견적과 겹치는 문장은 aside로만 알린다. reply면 우리가 여쭌 것에 답하신 글이라 모든 문장이 덧붙이신 말이다 */
const ASKING = /\?|？|나요|까요|가요|는지|은지|을지|주세요|주실|주시|주셔|부탁|궁금|알려|원해|원합|싶|될까|되나|가능|필요|문의|으?면\s*(?:해요|합니다|좋)|[가-힣]야\s*(?:해|합|돼|됩|되|할)|[할받을]게요|[할받을]께요|하겠|(?:추가|신청|구매|주문|예약)합/;
/* 「제거도 같이요」, 「쇼핑백도요」도 부탁이다 */
/* 그날 여는지 물으신 말. 「일요일에도 하시나요?」, 「크리스마스에 여나요?」. 「하나요」는 날 바로 뒤에 올 때만 그렇게 본다(「28일 3시 쿠키 하나요」의 하나는 수다) */
const THAT_DAY = '(?:요일|욜|주말|휴일|공휴일|크리스마스|성탄절|명절|설날|추석|신정|구정|연휴|오늘|내일|모레|\\d\\s*일)', OPEN_DAY = new RegExp(`${THAT_DAY}[^.!?\\n]{0,10}?(?:영업|운영|하시나|여시|여나|여세|열어|열려|열리|쉬[시는나])|${THAT_DAY}(?:에도|에는|에|은|는|도|날)?\\s*(?:정상\\s*)?(?:영업|운영|장사|촬영|작업|시술|수업|배달|픽업|문)?(?:도|은|을)?\\s*하나요`);
const ADDS = /[가-힣]도\s*(?:같이|함께)?\s*[요여용](?=[^가-힣]|$)/;
const WHEN = /사이(?=에|로|\s|$)|\(\s*[월화수목금토일]\s*\)|(?:20\d\d\s*년\s*)?\d{1,2}\s*월(?:\s*\d{1,2}\s*일)?|20\d\d[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}\/\d{1,2}|\d{1,2}\s*일(?!정|찍|반|단|회)|(?:이번|다다음|다음|(?<![가-힣])[담차금])\s*(?:주(?!문|소|차)(?:말)?|달)|[월화수목금토일](?:요일|욜)|오늘|내일|모레|글피|당일|이브|오전|오후|새벽|아침|점심|저녁|밤|낮|\d{1,2}\s*:\s*\d\d|(?:\d{1,2}|열한|열두|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*시(?!간|안|작|적|설)(?:\s*(?:반|\d{1,2}\s*분))?/g;
/* 인사, 주문하고 묻는 말, 끝맺음. 이 말로만 된 문장은 답한 것으로 본다. 두 글자부터는 그 말로 시작하면 되고, 한 글자짜리는 뒤에 어미가 붙을 때만 본다(「와이파이」를 「와」로 거르지 않는다) */
const PLAIN = new RegExp('^(?:' + ['안녕|반갑|감사|고맙|수고|문의|주문|예약(?!금)|구매|구입|신청|견적|상담|촬영|제작|작업|수강|수업|레슨|가능|픽업|수령|방문|들[르를러]|필요|부탁|혹시|그러면|그럼|그런데|그리고|근데',
  '같이|함께|알려|알아보|궁금|확인|연락(?!처)|답장|답변|회신|기다|주[시세실면신]|까지|쯤|정도|맞[는나을]|쓸게|쓸께|쓰려|쓰고|빌[릴리]|이용[할하]|이거|그거|이걸|그걸|바로|미리|빠른|빨리|급하|급히|얼마|가격|금액|비용|단가|요금|모두|전부|전체|합쳐|저[는도두]|나도|저희|제가|사장님|선생님|이상|의뢰|원[하합해]|희망|여부|여쭤|여쭙|여쭈',
  '정했|정해|정하|골랐|고르|선택|확정|접수|진행|직접|항상|언제나|특별히|같(?=[아습은네])|중(?:이에요|입니다|인데|이요)|만요$|[예이]쁜|멋진|맛있는|싱싱한|신선한|이대로|위와|아래와|다음과|입니|이에요|에요|예요|이요|이나|이고|이구|인데|으로|에서|하고|준비(?!물)|시간|날짜|수량|그대로|부터|결정|어떻|어떤|어떨|언제|무엇|뭐|처음|이번|다시|때문|드[려리릴린렸립]|[했됐왔]|해[주줄드]|만[드들](?!기)|파시|판매|취급|괜찮|생각|예정|계획|고려|일단|우선|그냥|예쁘게|이쁘게|맛있게|정성|깔끔|멋지게|봐요$|봅니다|보려|봤[어는습]|보는데|너무|정말|진짜|아주|매우|굉장|엄청|맡기|맡길',
  '(?:되|될|된|됩|돼|할|하|해|한|합|싶|찾|찍|받|갈|가|있|없|좋|사|살)(?:$|[고는은을으나까게께려러지면서아어여요습십시세실신겠니데었도])|(?:것|거|건)(?:$|[이은을도예에죠라는를가데지들])|(?:좀|꼭|총|네|넵|넹|몇|또|원)$',
  '(?:이랑|각각|이며)|씩(?:이[요에]|요)|(?:만도|만은|이면|이라면|라도|이라도|까지도|로는|으로는|에는|에도|에서는|한테|께서|씩은|씩)$'].join('|') + ')');
/* 묻는 마디에서 답장이 답한 말. 주문하고 찾으러 오시는 일이 되는지와 값은 견적이 답한다. 여기 없는 말이 섞였으면 따로 물으신 것이 있다(「1호는 몇 명이 먹을 수 있나요?」, 「뭘 준비하면 되나요?」, 「당일 제작인가요?」).
   말의 앞이 여기 있고 뒤가 어미로만 되어 있어야 한다(「주문제작인가요」는 주문이 아니다) */
const ENDS = '(?:가능|부탁|[가갈갔거건게겠고구까께나네니는다던데도되된될됩됐돼드든들라래랑러려렸로를리린릴립만면며보볼봐봅봤본부런서세셔셨습시신실싶십아았어었에엔여였예와요용으은을음의이인일입있자잖좀죠주줄줘준지쯤하한할함합했해])*$';
const ASKED = new RegExp('^(?!할인|돼지|가을|가지|가구|가게|하자|해지|한지|거리|있던)(?:' + ['안녕|반갑|감사|고맙|고마|수고|죄송|실례|혹시|그럼|그러면|그런데|근데|그리고|그냥|이거|그거|이걸|그걸|이대로|그대로|그때|그날|아직|저희|저[는도]|나도|제가|사장님|선생님',
  '주문|예약(?!금)|구매|구입|신청|의뢰|문의|픽업|수령|방문|들[르를러]|찾|받|찍|가능|만[드들]|파시|파[나는]|판매|취급|알려|알고|알아|궁금|부탁|필요|원[하합해]|생각|맞[는나을춰출추]|괜찮|여쭤|여쭙|여쭈|여부|급하|급히|희망|주[세시실셔신면]|모두|전부|전체|합쳐|합해|합계|같이|함께',
  '(?:되|될|된|됩|돼|할|하|해|한|합|싶|갈|가|있|없|좋)(?=$|[고는은을으나까게께려러지죠면서아어여요습십시세실신겠니데었도])|(?:것|거|건)(?=$|[이은을도예에죠라는를가데지들])',
  '까지|쯤|정도|부터|이면|이라면|이?라도|으?로|에[는도서]|이랑|하고|이에요|에요|예요|이요|이[나고구]|인[데가지]|일[까지]|만(?=$|[은도])|수(?=$|[가는도])|(?:좀|꼭|총|네|넵|넹|또|원|다|안)$', '각각|씩(?=이)|안(?=[되될돼됩])'].join('|') + ')' + ENDS);
/* 짝이 되는 말과 함께일 때만 답한 것이 되는 말(「가능한지 확인 부탁드려요」, 「28일까지 제작 가능할까요?」, 「지금 주문해도 될까요?」). 「지금 가도 되나요?」와 「이렇게 만들어 주실 수 있나요?」는 따로 물으신 것이다 */
const SENT = '(?:견적|가격|금액|비용|단가|요금|답|사진|시안|자료|메뉴|목록|리스트|파일|링크|문자|카톡|메일|계좌|내용|정보|도안|이미지|디자인|입금|돈)';
const WITH = [[/^보내/, new RegExp(SENT)], [/^(?:매장|가게)(?:에서|으로|로)?$/, /픽업|찾|수령|방문|받/], [/^(?:확인|답장|답변|답|회신|연락|안내)[을를좀]*$|^(?:확인|답장|답변|회신|연락)(?:부탁|주|바라|기다)/, /부탁|주[세시실면셔]|바라|기다/], [/^(?:제작|작업|촬영|시술|수업|수강|레슨|상담|준비)(?:이|가|은|는|을|를|도)?$|^(?:제작|작업|촬영|시술|수업|수강|레슨|상담|준비)(?:가능|되|될|돼|해(?=$|주)|하시|하나)/, /가능|되[나는]|될|돼|부탁|주[세시실]|하시|하나/],
  [/^직접$/, /찾|가[도면]|갈|픽업|방문|수령|받/], [/^지금$/, /^(?!.*(?:찾|가[도면]|갈|픽업|방문)).*(?:주문|예약|신청|구매)/], [/^[이그]렇게$/, /^(?!.*(?:만[드들]|제작|꾸[미며밀])).*(?:주문|예약|신청|하면|해도|해\s*주)/]];
/* 묻는 마디에서도 뜻이 되지 않는 한 글자. 「한 달 얼마예요?」의 「달」과 「하나 더 되나요?」의 「더」는 뜻이 된다 */
const FILLER = /^(?:[에로은는을를가도와과의만랑그이저제내네두한세총또꼭좀아음넵넹때날분것거건용및수다안요중시일월원호개님께씩쯤경엔])$/;
const PRICED = /얼마(?!나)|가격|비용|단가|요금|금액|견적/, HOW = /^(?:어떻게|얼마나|어느|시작[하되]|언제|어디|무엇|뭐|몇|어떤)/, PHONE = /(?<!\d)0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g, SUM = /(\d[\d,]*(?:\.\d+)?)\s*(만|천)?\s*(?:(\d)\s*천\s*)?원/g, sumOf = (n, unit, more) => Number(n.replaceAll(',', '')) * (unit === '만' ? 1e4 : unit ? 1e3 : 1) + Number(more || 0) * 1e3;
/* 「가격 알 수 있을까요?」, 「가격 알고 싶어요」, 「보내 주실 수 있나요?」는 무엇을 물으셨는지가 아니라 묻는 말투다 */
const POLITELY = /(?<![가-힣])(?:알\s*수\s*(?:있|없)|알고\s*싶|(?:알려|(?<=(?:견적|가격|금액|답장?|답변|사진|시안|자료|메뉴|목록|파일|링크|문자|카톡|메일)[^.!?\n]{0,12})보내)\s*주(?:실|시면|셨으면)\s*(?:수\s*있|감사|좋)|여쭤\s*(?:봐도|보고)\s*(?:되|될|돼|괜찮|싶)|(?:받아|들어)\s*볼\s*수\s*있|(?:살|구할|구매할|구입할|주문할|예약할|(?<=시간\s{0,2}(?:정도|쯤|만)?\s{0,2})(?:쓸|빌릴|이용할|사용할))\s*수\s*있|(?:주문|예약)(?:을|를)?\s*넣(?:을|겠|습|었|어\s*(?:볼|둘|주)))[가-힣]*/g;
/* 함께 가도 되는지, 손수 만들 수 있는지는 견적이 답한 말이 아니다 */
const ALONG = new RegExp(`(?:${WHO.source}|(?<![가-힣])(?:강아지|고양이|반려[가-힣]*|유모차|휠체어)[가-힣]*)[^.!?\\n]{0,6}(?:같이|함께|데[리려]|동반)[^.!?\\n]{0,8}(?:가|와|오|들어|입장)|(?:같이|함께|제가|저희가|직접)[^.!?\\n]{0,10}만(?:들(?!어\\s*주)|드는|드실)`);
/* 「아이도 되나요?」, 「남자친구도 가능한가요?」는 그분도 받을 수 있는지 물으신 말이다 */
const KIN_ASK = new RegExp(`(?<![가-힣])(?:남자\\s*|여자\\s*)?${BRING}(?:도|는|은)\\s*(?:되|될|돼|가능|하나|하시|할\\s*수|괜찮)`);
/* 「제 친구도 젤네일이요」, 「저 하나 친구 하나요」는 한 분이 더 받으신다는 말이다 */
const KIN_TOO = new RegExp(`(?<![가-힣])${BRING}(?:도\\s|는?\\s*하나)`);
/* 가격표의 상품을 모두 적어 드렸으면 답한 말 */
const WHICH = /^(?:게|걸|어떤|무슨|뭐|뭐뭐|무엇|종류|메뉴|목록|리스트|상품|제품|품목)(?:들)?(?:가|이|를|을|은|는|도|이랑|랑|별|로|있|예|이에)?[가-힣]?$/;
/* 「주문하려면 어떻게 해야 하나요?」, 「주문 방법 알려 주세요」. 답장이 주문에 모자란 것(날짜, 시각)을 여쭈었으면 답한 말이다 */
const HOWTO = /(?:주문|예약|구매|신청)(?:은|는|을|를)?\s*(?:(?:하려면|할려면|하고\s*싶은데|하는)\s*)?(?:방법(?:은|이|을|도|좀)?(?:\s*(?:좀\s*)?(?:알려\s*주[가-힣]*|뭔가요|무엇인가요|어떻게\s*(?:되|돼)[가-힣]*|있[가-힣]*|궁금[가-힣]*))?|어떻게\s*(?:해야\s*)?(?:하|되|돼|할|될|해)[가-힣]*(?:\s*(?:하|되|돼|할|될)[가-힣]*)?)/g;
/* 한 글자라도 답할 것이 되는 물건 */
const SOLO = /^(?:초|꽃|떡|빵|술|차|색|맛|컵|칼|퀵|팥|콩|쌀|끈|띠|잼|칸)$/;
/* 어디에 쓸지 알려 주신 말은 답할 것이 아니다. 다만 빼거나 바꾸거나 더하는 말이 섞였으면 걷지 않는다 */
const PURPOSE = /(?<![가-힣\d])(?:(?:\d{1,3}\s*(?:명|인|사람|식구|대|살)[가-힣]*|[가-힣]+)\s+){0,2}(?:\d{1,3}\s*(?:명|인|사람|식구|대|살)[가-힣]*|[가-힣]+)\s*(?:(?:쓸|사용할|선물할|드릴|돌릴|대접할|놓을|먹일|챙길|나눌|나눠\s*(?:줄|먹을|가질)|(?<=[가-힣]\s)줄)(?![게께])|쓰려|사용하려|선물하려|드리려|돌리려|먹을|먹으려|가져가려|가져갈|준비하)(?:\s*(?:거|건|것|예정|생각|계획))?[가-힣]*|(?<![가-힣])선물(?:할|하려)[가-힣]*(?:\s*(?:거|건|것)[가-힣]*)?|[가-힣]+용(?:으로|도로|이)[가-힣]*/g;
/* 쓰임을 걷을 때도 그 안의 맛과 크기(「초코맛으로 아이들 먹을 20개」, 「큰 사이즈로 선물할 20개」)는 남긴다 */
const KINDLY = /(?:[가-힣]+\s+)?(?:모양|색상?|컬러|버전|디자인|스타일|사이즈|크기|타입|느낌|옵션)(?:으로|로)?(?![가-힣])|[가-힣]+(?:맛|모양|색|색상|컬러|버전|디자인|스타일|사이즈|크기|타입|느낌)(?:으로|로)?(?![가-힣])/g, usage = m => ` ${(m.match(KINDLY) || []).join(' ')} `;
/* 수의 바로 앞이나 마디의 끝에 적으신 까닭과 쓰임(「행사에 쓸 20개」, 「맛있다고 해서 20개」, 「넉넉하게 20개」). 물으신 마디에서도 답할 것이 아니다 */
const AHEAD = `(?=(?:${NUMBER})\\s*(?:${COUNTERS}|kg|킬로|키로|g|그램|되|말|근|시간|박)|(?:하나|둘|셋|넷)(?![가-힣]*들))`, LEAD = new RegExp(`(?<![가-힣])(?:(?:(?:개수|갯수|수량)[은는]?|대략|한번에|한꺼번에|넉넉(?:하게|히)|간식(?:으로|용)|먹고\\s*싶어서|먹게|(?:(?:정말|너무|진짜|엄청)\\s*)?(?:맛있(?:다고\\s*(?:해서|하셔서|들어서)|어\\s*보여서|어서)|예뻐서)|급해서|(?:사|쓰|먹으|드리|돌리|선물하|주문하|답례하)려[고구])요?(?:,?\\s+${AHEAD}|\\s*$)|(?:[가-힣]+\\s+){0,2}(?:쓸|먹을|먹일|드릴|돌릴|나눌|챙길|선물할|답례할|대접할|사용할|(?<=[가-힣]\\s)줄)\\s+${AHEAD})`, 'g');
/* 「더 필요하면 말씀드릴게요」, 「추가할 거 있으면 연락드릴게요」. 지금 더 달라는 말이 아니다 */
const IF_MORE = '(?:(?:더|또)\\s*(?:(?:필요|궁금|시킬|주문할|살)[가-힣]*\\s*)?(?:(?:것|거|게|일|점)[이가은는]?\\s*)?(?:있|생기|필요|궁금)|추가(?:로|할|하실)?\\s*(?:필요한\\s*)?(?:(?:것|거|게|일)[이가은는]?\\s*)?(?:있|생기|필요|되|하게\\s*되))[가-힣]*면\\s*(?:(?:다시|따로|또|그때|바로|미리)\\s*)*(?:말씀|연락|문의|전화|문자|카톡|톡)[가-힣]*(?:\\s*(?:드릴|드리|할|하)[가-힣]*)?';
/* 인사와 끝맺음. 통째로 그 말일 때만 걷는다 */
const COURTESY = new RegExp([IF_MORE, '(?:오늘도\\s*|남은\\s*)?(?:좋은|즐거운|행복한|따뜻한|편안한)\\s*(?:하루|오전|오후|저녁|밤|주말|연말|연휴|명절|성탄절?|크리스마스|한\\s*주|시간|날)\\s*(?:되|보내)[가-힣]*', '새해\\s*복\\s*많이\\s*받으[가-힣]*', '(?:메리|해피)\\s*크리스마스(?:\\s*(?:되|보내)[가-힣]*)?',
  '(?:밤\\s*늦게|늦은\\s*(?:시간|밤|저녁)에?|이른\\s*(?:시간|아침)에?|갑자기|바쁘신데)\\s*(?:(?:연락|문의)\\s*드려서?\\s*)?(?:죄송|미안)[가-힣]*', '(?:추운데|더운데|추운\\s*날씨에|더운\\s*날씨에|바쁘신데|바쁘실\\s*텐데)(?:도|요)?\\s*(?:고생|수고)[가-힣]*(?:\\s*(?:많으|하시|하세)[가-힣]*)?',
  '(?:그날|그때)?\\s*(?:뵐게요|뵙겠습니다|봬요|뵈어요)', '(?:늦지\\s*않게|시간\\s*맞춰서?)(?=\\s*(?:갈|가겠|도착))', '기대(?:하고\\s*있|하겠|할게|돼|되|됩)[가-힣]*', '믿고\\s*맡[가-힣]*', '신경\\s*(?:좀\\s*)?써(?:서|\\s*주[가-힣]*)?', '급한\\s*(?:건|거|것은?)\\s*아[니닙][가-힣]*',
  '천천히\\s*(?:답|답장|답변|연락|회신)?(?:을|를)?\\s*주셔도\\s*(?:돼|되|괜찮)[가-힣]*', '(?:늘|항상|매번)?\\s*잘\\s*(?:먹고|쓰고|받고|보고)\\s*있[가-힣]*'].join('|'), 'g');
const SPECIAL = /알레르|알러지|빼|제외|없이|말고|대신|추가|바[꾸꿀꿔]|변경|색|포장|문구|레터링|글씨|배달|배송|택배|퀵|할인|깎|영수증|계산서|현금|카드|유통|보관|못\s*먹|주차|촛불|토퍼|덜\s*달|견과|비건|글루텐|유제품|임산부|포함|넣|얹|올려/;
/* 묻거나 부탁하지 않으셨어도 사장님이 아셔야 하는 말. 못 드시는 것과 빼 달라는 것, 예산이다. 보일 줄이 모자라면 이 말이 먼저다 */
const NOT_THING = '(?:오전|오후|오늘|내일|모레|당일|주말|평일|아침|점심|저녁|새벽|그날|그때|이날|카드|현금|계좌|이체|배달|배송|택배|주차|픽업|방문|전화|문자|연락|예약|주문|취소|환불|변경|할인|[가-힣]*(?:요일|욜|[시일날때주달월낮밤]))';
const TELLS = new RegExp(`들어가면\\s*안|들어\\s*있으면\\s*안|못\\s*드[시셔세십]|싫어(?:해요|합니다|하세요|하십)|(?<![가-힣\\d])(?!${NOT_THING}[은는])[가-힣]{2,}[은는]\\s*(?:절대로?\\s*)?안\\s*(?:돼|되(?!나|는지|려나)|됩(?!니까))(?![가-힣]*\\s*[?？])|${/알레르|알러지|못\s*먹|안\s*(?:먹|들어[가간갔]|넣)|빼(?:고|주|\s*[주줘])|제외|없이|말고|견과|비건|글루텐|유제품|임산부|예산|\d\s*[만천]?\s*원\s*(?:대|선|안|이하|이내|까지|정도|내외|미만)|(?:문구|메시지|요청\s*사항|배송지|주소|받는\s*분|받으시는\s*분)\s*[:：]\s*(?!없|x\b|-)\S/.source}`, 'i');
/* 「포장은 필요 없어요」, 「초는 안 주셔도 돼요」는 답할 것이 아니다. 보내기 전에 보시게만 한다. 「포장은 필요 없고 초 3개 넣어 주세요」처럼 다른 부탁이 이어지면 그 부탁에 답해야 한다 */
const DECLINED = /(?:[가-힣]+\s*)?(?:따로\s*)?(?:필요\s*없|안\s*(?:주|넣으|하|챙기|(?:해|넣어|꽂아)\s*주)셔도|없어도)[가-힣]*(?:\s*(?:돼|되|됩|괜찮|좋|상관)[가-힣]*)*/;
/* 물건 이름 앞에 띄어 적은 한 글자(「쌀 케이크」)는 다른 물건일 수 있다. 이런 말은 아니다 */
/* 「10시부터 12시까지」, 「3시~5시」처럼 두 때를 적으신 말. 몇 시간인지는 사장님이 보시고 셈하신다 */
const SPAN = new RegExp(`(?:${CLOCKS.source}|(?<!\\d)\\d{1,2})\\s*(?:부터|에서|[~∼–-])\\s*(?:(?:오전|오후|저녁|낮|밤|새벽)\\s*)?(?:${CLOCKED.source})`), spanIn = text => SPAN.exec(String(text).normalize('NFKC'))?.[0].trim() || '';
const CLOCKED_ON = new RegExp(`(?:${CLOCKS.source})[가-힣]*`, 'g'), LONE = /^(?:에|로|은|는|을|를|가|도|와|과|의|만|랑|그|이|저|제|내|네|두|한|세|총|또|꼭|좀|더|각|첫|새|몇|전|아|음|넵|넹|때|날|분|것|거|건|후|뒤|용|및|쯤|경|엔|께|쓸|줄|할|살|갈|올|볼|낼|될)$/;
/* 먹을 것을 파는 가게에서 「쿠키 10개 포장이요」, 「테이크아웃이요」는 가져가신다는 말이라 답할 것이 없다. 「선물 포장이요」, 「따로 포장해 주세요」는 부탁이다 */
const MEALS = /식당|음식|분식|도시락|치킨|족발|보쌈|국밥|초밥|샐러드|샌드위치|피자|떡|빵|베이커리|제과|디저트|케이크|케익|카페|커피|브런치|주스/, TOGO = /(?<!(?:선물|개별|따로|각각|낱개|하나씩|예쁘게|이쁘게|꼼꼼히|단단히|리본|상자|박스|나눠|같이|함께|추가)\s*)(?:포장|테이크\s*-?\s*아웃)(?:이에요|이요|예요|이고요?|입니다|으로(?:요|\s*(?:할|하|주문|부탁|예약|가져)[가-힣]*(?:\s*(?:할|하|드)[가-힣]*)?)|할게요?|하겠습니다|해서?\s*(?:갈|가져갈|가겠|가려)[가-힣]*|\s*(?:주문|예약)[가-힣]*(?:\s*(?:할|하|드|부탁)[가-힣]*)?)(?!\s*[?？])/g;
const togo = (ctx, text) => (MEALS.test(ctx.canon.industry || '') ? text.replace(TOGO, ' ') : text);
/* 사람 수는 수량이 아니다 */
const HEAD = /명$/;
/* 까닭과 사정을 말하는 마디(「어머니 환갑이라」, 「너무 맛있어서」). 뒤의 마디가 부탁이고, 앞의 마디에 물음이나 빼고 바꾸는 말이 없으면 답할 것이 아니다 */
const CLAUSE = /(?<=(?:건데|텐데|거라|[가-힣](?:는데|은데|인데|한데|던데|라서|이라|여서|아서|어서|해서|워서|와서|뻐서|파서|니까|므로|때문에|위해|했고|었고|았고))요?)\s*,?\s+/;
const WHY = new RegExp(`(?<![가-힣])(?:${EVENT}|돌)+(?:용으로|용도로|으로|로|이라서|이라|라서|라|에서|에는|에|때문에|때|을|를|이|가|은|는|날|이고요?|이구요|이에요|이예요|입니다|인데요?|겸|기념|의|도)*요?(?![가-힣])`, 'g');
/* 어디서 보고 오셨는지 */
const FOUND = /(?:인스타(?:그램)?|블로그|네이버|카페|지도|검색|유튜브|당근마켓|추천|소개|광고|홈페이지|사진|후기|리뷰|스토리|피드)(?:을|를|에서|에|로|으로)?\s*(?:통해서?\s*)?(?:보고|보다가|찾아서?|찾다가|받고|받아서?|듣고|알게\s*(?:되어|돼서|됐)|해서|(?=연락|문의))/g;
/* 값을 치르겠다는 말과 아이가 몇인지는 답할 것이 아니다. 계좌를 물으셨으면 그 말이 남는다 */
const SAID = /(?:입금|결제|이체|송금)(?:은|는|을|를|도)?\s*(?:바로|미리|먼저|당일(?:에)?|즉시|오늘|내일)?\s*(?:할게요|할께요|하겠습니다|(?:해\s*)?드릴게요|(?:해\s*)?드리겠습니다)|(?:아이|애|자녀|아들|딸|조카|손주|식구|가족)들?(?:이|가|는|은)?\s*(?:하나|둘|셋|넷|\d{1,2}\s*명)(?=이|입|예|여|인|라|[^가-힣]|$)/g;
/* 「예산은 10만 원 정도예요」, 「5만 원 이하로요」는 답장에 적은 금액이 그 안이면 답한 말이다. 「5만 원대로요」는 그만한 것을 찾으시는 말이라 금액이 그 언저리일 때만 그렇게 본다.
   「9천원에 해 주세요」는 값을 깎아 달라는 말이라 그 금액이 아니면 사장님이 답하신다 */
const HAGGLE = /원\s*(?:에|으로|로|만)\s*(?:좀\s*)?(?:해|맞|주|부탁|될|되|돼|가능|할|안|깎)/;
function affords(line, total) {
  const m = total > 0 ? new RegExp(`${SUM.source}\\s*(이하|이내|안|까지|미만)?`).exec(line) : null;
  if (!m) return false;
  const n = sumOf(m[1], m[2], m[3]);
  return /예산/.test(line) || m[4] ? total <= n : HAGGLE.test(line) ? total === n : total >= n * 0.8 && total <= n * 1.2;
}
const JAMO = /^[ᄀ-ᇿ㄰-㆏]+$/;
/* 주문서처럼 적으신 줄의 칸 이름. 이름과 연락처는 값까지 답할 것이 아니다 */
const LABELS = /(?:^|[\s/,-])(?:(?:받는\s*방법|방법|상품|품목|제품|메뉴|종류|사이즈|크기|맛|수량|개수|날짜|일자|일시|시간|시각|픽업|수령|희망|방문|예약|촬영|인원|주문|이용)[가-힣]{0,3}[\s/,]*){1,3}[:：]/g, WHOSE = /(?:이름|성함|성명|주문자|예약자|입금자|연락처|전화|휴대폰|핸드폰)[가-힣]{0,2}\s*[:：]\s*[^/,\n]*|^\s*[가-힣]{2,4}\s*(?:드림|올림)\s*$|(?:제\s*)?(?:(?:이름|성함)[은는]\s*[가-힣]{2,4}?|(?:연락처|(?:전화|휴대폰|핸드폰)?\s*번호)[은는]\s*0[\d\s.-]{8,14})(?:입니다|이에요|예요|이요|요|이고요?|고요)(?![가-힣])/g;
/* 가게 정보로 답한 주제에 딸린 말. 이 말만 남았으면 답한 물음이다. 다른 말이 섞였으면(「주차랑 강아지 동반 가능한가요?」) 그 문장을 보인다 */
const TOLD = { 주차: /주차|^차(?:를|는|가|도|로)?$|자리|공간|어디|^대[고는어도면]|댈|세[워우]|이용|무료|유료|건물|근처|^앞|매장|가게/, 환불: /환불|취소|반품|규정|조건|기준|수수료|정책|어디/, 배송: /배송|택배|발송|출고|도착|걸리|며칠|얼마나/, 준비물: /준비|챙겨|가져|지참/,
  예약안내: /예약|방법|절차|어디|링크/, 영업시간: /영업|운영|오픈|마감|^문|열|닫|^여[시나는세]|쉬|휴무|매장|가게/, 주말문의: /상담|전화|답변/, 주소: /주소|어디|위치|찾아|^길|매장|가게/, 결제: /결제|방법|방식/, 소요시간: /소요|걸리|얼마나/ };
/* 「크리스마스 당일에 되나요?」, 「28일 당일에요」의 당일은 주문한 날이 아니라 그날이다 */
const ON_DAY = new RegExp(`(${DATED})\\s*당일`, 'g');
/* 묻는 마디에서 답장에 쓴 때를 걷는다. 다른 날과 시각을 물으신 말은 asksOther가 먼저 가려 둔다. 「당일도 되나요?」, 「저녁에도 되나요?」, 「다음 주는 안 되나요?」처럼 답장에 쓴 때가 답이 되지 않는 말은 남긴다 */
const HALF = [[/새벽|아침|오전/, 0, 12], [/점심|낮/, 11, 15], [/오후/, 12, 24], [/저녁|밤/, 17, 24]];
const weekOf = date => Math.floor((Date.parse(date) / DAY + 3) / 7), monthOf = date => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
function spelled(s, { date = '', time = '', today = '' } = {}) {
  const day = DAY_SAID.test(s), clock = CLOCKED.test(s), hour = Number(String(time).slice(0, 2)), sat = !!date && [0, 6].includes(new Date(date).getUTCDay());
  // 「이번 주말에 될까요?」, 「다음 주에 되나요?」는 답장에 쓴 날이 그 주와 그 달에 들면 답한 말이다
  const within = m => !!date && !!today && (/달$/.test(m) ? monthOf(date) - monthOf(today) : weekOf(date) - weekOf(today)) === (/다다음/.test(m) ? 2 : /다음|담|차/.test(m) ? 1 : 0) && (!/말$/.test(m) || sat);
  return s.replace(/(?<![가-힣]|[가-힣]\s)주말(?=$|[에은도까]|[^가-힣])/g, m => (sat ? ' ' : m)).replace(WHEN, (m, ...rest) => {
    const after = s.slice(rest.at(-2) + m.length), part = HALF.find(([re]) => re.test(m)), also = /^\s*(?:에도|도|까지|엔|에는|은|는)/.test(after);
    if (/당일/.test(m)) return date && date === today ? ' ' : m;
    if (/[주달]말?$/.test(m)) return day || !date || within(m) ? ' ' : ' 다른때 ';
    return !part || clock || (time ? hour >= part[1] && hour < part[2] : !also) ? ' ' : ' 다른때 ';
  });
}
/* 「젤네일이랑 손 케어 둘 다 할게요」의 둘은 앞에서 이르신 것의 수다 */
const BOTH = /(?<![가-힣])([둘셋넷]|[두세네](?=\s*(?:개|가지)))\s*(?:개|가지)?\s*(?:다|모두)(?=$|[^가-힣]|요|로|해|할|예요)/g;
const vague = (s, goods) => !DAY_SAID.test(s) && !CLOCKED.test(s) && !goods.some(n => flat(s).includes(n)) && s.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).every(w => !w || FILLER.test(w) || ASKED.test(w) || PRICED.test(w) || HOW.test(w) || WITH.some(([re]) => re.test(w)));
function unanswered(W, texts, { names = [], facts = new Set(), says = '', money = false, letter = '', letters = [], wish = false, added = [], sizes = [], eve = false, must = null, used = [], both = [], echo = false, reply = false, total = 0, each = [], when = null, listed = false, next = false, off = [], people = s => s }) {
  const many = new RegExp(`(?:(?<![가-힣])|(?=\\d))(?:(${NUMBER})\\s*(?:${COUNTERS}|명(?!함|절|품))|(?:하나|둘|셋|넷))`, 'g'), out = [];
  const known = new Set(names.flatMap(n => wordsOf(n))), written = [letter, ...letters].filter(x => x && x !== '없음'), goods = names.map(flat).filter(Boolean), stem = w => flat(w.replace(/도[요여용]$/, '').replace(PARTICLE, '')), told = flat(says);
  const paid = new Set([total, ...each, ...[...says.matchAll(SUM)].map(m => sumOf(m[1], m[2], m[3]))]);
  for (const [later, raw] of [].concat(texts).flatMap((t, i) => String(t).replace(BUBBLE, '').replace(LISTED, '').split(/(?<=[?!.。？！~])\s+|\n+/).map(s => [reply || i > 0, s]))) {
    const shown = raw.trim(), line = sexes(names.join(' '), people(stand(names.some(n => /명$/.test(n)) ? folk(mend(shown)) : mend(shown)))), hours = facts.has('영업시간') && OPEN_DAY.test(line), about = [...new Set([...subjects(line), ...hours ? ['영업시간'] : []])].filter(k => facts.has(k));
    if (!line) continue;
    const within = affords(line, total), special = SPECIAL.test(line), quoted = echo && !special && line.split(/[^\p{L}\p{N}]+/u).some(w => w.length > 1 && !PLAIN.test(w) && told.includes(stem(w)));
    const show = odd => out.push({ say: shown.length > 90 ? shown.slice(0, 89) + '…' : shown, rank: !/[?？]/.test(line) && (within && !special || DECLINED.test(line) && !ASKING.test(line.replace(DECLINED, ' ')) && !/알레르|알러지|못\s*먹/.test(line)) ? 3 : TELLS.test(line) ? 0 : quoted && !odd ? 3 : special || ASKING.test(line) || ADDS.test(line) ? 1 : later || odd || goods.some(n => flat(line).includes(n)) ? 2 : 3 });
    // 케이크에 넣겠다고 답한 글은 그 글과 적어 달라는 말까지 함께 걷는다. 넣지 않겠다고 하신 문구는 답할 것이 아니다
    const body = written.length ? written.reduce((t, x) => unletter(t, mend(x)), line).replace(/(?<![가-힣])(?:위|윗면|표면)에(?:다가?)?(?![가-힣])|(?:문구|레터링|글씨|글자|메시지)[가-힣]*|(?:이?라고|으?로)?\s*(?:적어|넣어|새겨|써)(?=\s*주)/g, ' ') : line.replace(LETTER_OFF, ' ');
    // 「늦으면 4시쯤 갈게요」는 답할 것은 아니고 보내기 전에 보실 말이다(HEADS_UP)
    const due = pieces(body).filter(p => p.late && !p.q).reduce((t, p) => t.replace(p.s, ' '), body);
    // 답장에 쓴 때와 다른 때를 물으신 말은 답하지 않은 말이다. 그날 여는지는 영업시간과 쉬는 날로 답했다
    if (must?.test(line) || when && !hours && (asksOther(W, due, when) || pieces(due).some(p => p.q && BY_WHEN.test(p.s)))) { show(true); continue; }
    // 지난번에 드셔 보신 이야기는 마디로 나누기 전에 통째로 걷는다. 빼거나 바꾸는 말이 섞였으면 그대로 둔다. 사양하신 말(wanted에서 빠진 것)은 보내기 전에 보시게만 한다
    const current = due.replace(PAST, m => (SPECIAL.test(m) ? m : ' ')), wanted = cutOut(off, spare(names, current)), whole = wanted.replace(WHOSE, ' ').replace(LABELS, ' ').replace(SAID, ' ').replace(COURTESY, ' '), mark = /[?？]\s*$/.test(whole);
    const parts = whole.split(/(?<=[가-힣](?:요|니다))(?<!(?:데|서|니까|므로|때문에|고)요),?\s+/).filter(s => s.trim()).flatMap((s, k, runs) => s.split(CLAUSE).map((part, i, all) => ({ s: part, q: QUERY.test(part) || mark && k === runs.length - 1 && i === all.length - 1, last: i === all.length - 1 })))
      // 까닭을 말하는 마디는 답할 것이 아니다. 다만 뒤의 물음이 무엇을 물으신 것인지 말하지 않으면(「아이가 8살인데 괜찮을까요?」) 그 앞 마디를 물으신 것이다
      .filter((p, i, all) => p.last || p.q || ASKING.test(p.s) || SPECIAL.test(p.s) || goods.some(n => flat(p.s).includes(n)) || !!all[i + 1]?.q && all[i + 1].last && vague(all[i + 1].s, goods));
    let odd = false;
    const words = parts.flatMap(({ s, q }) => {
      let left = (q ? s : s.replace(FOUND, ' ')).replace(/[ᄀ-ᇿ㄰-㆏]+/g, ' ').replace(/(?<![가-힣])(?:저|저희|나|본인)(?:까지|를|을)?\s*포함(?:해서|하면|하여)?/g, ' ').replace(hours ? /주말/g : /(?!)/, ' ').replace(next ? HOWTO : /(?!)/, ' ').replace(POLITELY, ' ');
      // 값까지 답한 부탁(토퍼, 문구)은 더해 달라는 말과 함께 걷는다. 넣지 말라고 하셔서 값에 넣지 않은 것도 그 말까지 함께 걷는다
      for (const name of added) left = pluck(left, name);
      for (const name of [...added, ...wish ? ['문구', '레터링', '글씨'] : []]) left = left.replace(new RegExp(`${spaced(name)}(?:도|를|을|은|는|이|가)?\\s*(?:${EA})?\\s*(?:만|씩)?\\s*(?:더\\s*)?(?:(?:추가|넣|꽂|올린|얹은|달린|들어간|장식|있는(?!지)|포함|적|써|새|빼|없|말고|제외|생략|안)[가-힣]*)?(?:\\s*(?:마세|마시|마십|말아|않|넣|하)[가-힣]*)?`, 'g'), ' ');
      if (!q && !SPECIAL.test(left)) left = left.replace(HEADS, ' ').replace(PURPOSE, usage).replace(ONE_NIGHT, ' ');
      for (const name of names) if (name) {
        const one = new RegExp(`(?<![가-힣A-Za-z0-9])([가-힣])\\s+${spaced(name)}`, 'iu').exec(s.replace(CLOCKED_ON, ' | '))?.[1];
        left = left.replace(new RegExp(`(?<![가-힣A-Za-z0-9])(?:${EVENT}|돌|수제|기본|일반)?\\s*${called(name)}${/\d호$/.test(flat(name)) ? '(?:\\s*(?:사이즈|크기)(?:로도?)?(?![가-힣]))?' : ''}`, 'giu'), ' ') + (one && !LONE.test(one) && one !== GRADE.exec(mend(name))?.[2] ? ' 다른물건' : '');
        const grade = GRADE.exec(mend(name))?.[2];
        if (grade) left = left.replace(new RegExp(sizeOnly(grade), 'g'), ' ');
      }
      for (const size of sizes) left = left.replace(new RegExp(`(?<!\\d)${size.replace('호', '\\s*호')}(?:\\s*(?:사이즈|크기))?(?:짜리)?`, 'g'), ' ');
      // 「전날」을 셈에 넣지 못했으면 그 말은 남긴다
      left = eve ? left.replace(/전날|하루\s*전/g, ' ') : left.replace(/전날/g, ' 하루앞 ');
      // 「3~4시」의 3도 시각이다. 전화번호와 금액은 수량이 아니다. 답장에 적은 금액이면 답한 말이다
      left = left.replace(PHONE, ' 전화번호남김 ').replace(TAGS, m => (paid.has(tagOf(m)) ? ' ' : m)).replace(SUM, (m, n, unit, more) => (paid.has(sumOf(n, unit, more)) ? ' ' : ' 남은액수 ')).replace(/(?<![가-힣])짜리(?:으?로|[을를은는도만])?(?:이?요)?(?![가-힣])/g, ' ').replace(/\d{1,2}(?:\s*시)?\s*[~\-–]\s*(?=\d{1,2}\s*시)/g, ' ');
      if (when?.date) left = left.replace(dotted(when.date), ' ');
      if (q && (ALONG.test(s) || KIN_ASK.test(s)) || KIN_TOO.test(s) && goods.some(n => flat(s).includes(n))) left += ' 따로물음';
      const dated = DAY_SAID.test(left) || CLOCKED.test(left);
      left = (q ? spelled(left.replace(ON_DAY, '$1'), when || undefined) : left).replace(GIVE, ' ').replace(WHO, ' ').replace(WHY, m => (q && /당일/.test(m) ? ' 바로그날 ' : ' ')).replace(q ? /(?!)/ : WHEN, ' ');
      left = left.replace(LEAD, m => (SPECIAL.test(m) ? m : usage(m))).replace(BOTH, (all, n) => (both.includes(valueOf(n)) ? ' ' : all)).replace(many, (all, n) => { if (HEAD.test(all) ? !q || dated : used.includes(valueOf(n || all))) return ' '; odd = true; return ' 남은수 '; }).replace(/[^\p{L}\p{N}\s]/gu, ' ');
      const priced = money && PRICED.test(s), pair = [...WITH.filter(([, re]) => re.test(s)).map(([re]) => re), ...listed ? [WHICH] : []], fine = w => (q ? ASKED.test(w) || !!when?.time && /^시[간각](?:이|에|은|도|인가요)?$/.test(w) || !!when?.date && /^날짜?(?:가|에|는|도|인가요)?$/.test(w) || priced && (PRICED.test(w) || HOW.test(w)) || about.length > 0 && HOW.test(w) || pair.some(re => re.test(w)) : PLAIN.test(w) || money && PRICED.test(w) || pair.some(re => re.test(w)));
      return left.split(/\s+/).filter(Boolean).filter(w => {
        if (/^\d+$/.test(w)) { if (used.includes(Number(w))) return false; odd = true; return true; }
        return (w.length > 1 || (q ? !FILLER.test(w) : SOLO.test(w))) && !JAMO.test(w) && !/^[은는]요$/.test(w) && !fine(w) && !known.has(stem(w)) && !known.has(flat(w)) && !known.has(flat(w.replace(/이[요여용]$/, ''))) && !about.some(k => TOLD[k]?.test(w)) && !((echo || about.length) && w.length > 1 && told.includes(stem(w)));
      });
    });
    if (words.length) show(odd);
    // 「토퍼 없이 케이크 하나 주세요」는 다 답한 말이다. 빼 달라고 하신 것만 보내기 전에 보시게 한다
    else if (HEADS_UP.test(line) || wanted !== current) out.push({ say: shown.slice(0, 90), rank: HEADS_UP.test(line) && ASKING.test(wanted) ? 1 : 3 });
  }
  // 다 보이지 못하면 못 드시는 것, 그다음 물으신 것부터 남기고, 몇 가지가 더 있는지 알린다
  const list = out.filter(x => x.rank < 3), kept = new Set(list.length > OPEN ? [...list].sort((a, b) => a.rank - b.rank).slice(0, OPEN - 1) : list);
  return { open: [...list.filter(x => kept.has(x)).map(x => x.say), ...list.length > kept.size ? [`이 밖에 답하지 않은 말이 ${list.length - kept.size}가지 더 있습니다. 손님 글을 봐 주세요.`] : []], aside: out.filter(x => x.rank === 3).map(x => x.say) };
}
/* 글에 날이나 시각이 있는지 */
const saysWhen = text => String(text).normalize('NFKC').search(WHEN) >= 0;

module.exports = { flat, named, near, headOf, VISIT, guests, crew, togo, sized, whenFees, WHEN_FEE, PER_HEAD, STAY, NAMELESS, adrift, forHeads, handed, tallied, longer, letteringIn, letterField, letterBack, putBack, readOne, readAll, bundle, addon, unanswered, saysWhen, DAYS, CLOCKED, OPEN_DAY, amountOf, halved, unsized, spanIn,
  WORDS: { IF_MORE, BOTH, mend, spaced, measure, callings, settle, NO, SELF, LATER, PAST_AT, PAST_ACT, AND_SO, QUERY, WHEN, CLOCKS, PHONE, SUM, BRING, WHO, INNER, SIZE, NOT_NAME, ALONG, UNITS, LONG, SOLO } };
