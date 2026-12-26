/* 「오늘」에서 같은 돈을 두 줄로 말하지 않게 한다(2026-12-25). DOM이 없다.
   세금 장부는 홈택스와 통장 파일로 세고, 매출 관리와 가게 업무는 손으로 적으신 것으로 센다. 둘이 같은 일을 알면 한 줄만 세운다.
   부가세 신고: 장부가 그 기간을 맡았으면(cover) 매출 관리의 부가세 줄을 세우지 않는다.
   모자랄 돈: 통장 파일로 본 줄이 섰으면, 손으로 적으신 잔액으로 본 줄과 다음 달 챙길 돈을 세우지 않는다. 통장 파일로 본 쪽에 지금 잔액과 세금이 들어 있다.
     그 줄을 「확인했어요」로 접으신 뒤에도 같다. 이미 보신 일을 다른 이름으로 다시 세우지 않는다.
     통장 파일로는 모자라지 않아도 손으로 적으신 쪽은 그대로 둔다. 파일이 모르는 나갈 돈을 적어 두셨을 수 있다.
   받을 돈: 손으로 적으신 잔금과 틀림없이 같은 돈인 세금계산서는 세우지 않는다. 적으신 쪽에 받기로 한 날이 있다. 틀림없지 않으면 줄을 두고, 어느 건과 같은 돈일 수 있는지 그 줄에서 말한다(matchNotes, hint).
     매출 관리와 가게 업무에 적으신 것을 한꺼번에 견준다. 따로 견주면 한 장을 두 건이 저마다 가져가 남은 장이 또 선다. 두 곳에 같은 글과 금액으로 적으신 것은 한 건이다. 하신 날이 두 주 넘게 다르면 다른 달의 일이다.
     가게 업무에서는 「받을 돈」 줄(DUE)의 것만 받을 돈이다. 보낼 견적과 답을 기다리는 견적은 아직 아니다. 매출 관리의 것은 기한이 먼 것까지 모두 본다(money.owing. money.due에는 며칠 안의 것만 있다).
     본체가 매출 관리의 건과 틀림없이 맞다고 내린 장과 그 건들(tied)은 다시 짝짓지 않고, 남은 것끼리만 견준다. 한 번 정한 짝을 화면이 다시 풀면, 이미 쓴 건이 다른 장까지 내린다.
     줄이 없는 장도 함께 견준다. 아직 받을 때가 아니거나 미루신 장(unpaid)과, 다 받았거나 매출 관리의 건과 같은 돈일 수 있는 장(cleared)이다. 적으신 것이 그 장의 돈일 수 있다. 세금계산서 줄은 거래처마다 하나라, 든 장이 모두 적으신 것과 맞아야 내린다.
     줄은 세 곳까지만 세운다(MOST). 적으신 것과 같아 내린 뒤에 세므로 그 자리에 다음 곳이 올라오고, 나머지가 몇 곳인지는 마지막 줄이 말한다. */
const list = v => (Array.isArray(v) ? v : []);
/* 회사 꼴(주식회사, (주))과 띄어쓰기는 이름이 아니다 */
const plain = v => String(v ?? '').normalize('NFKC').toLowerCase().replace(/주식회사|유한회사|\([주유]\)/g, ' '), OTHER = /[^0-9a-z가-힣]+/g, bare = v => plain(v).replace(OTHER, '');
const FIRM = /^(?:유한책임회사|(?:농업|어업)회사법인|영농조합법인|(?:법무|세무|회계|노무|특허|사단|재단|의료|학교|사회복지)법인|(?:사회적)?협동조합)/;
/* 이름이 아닌 말: 날짜와 차수(「10월분」 「3회차」), 돈의 이름, 부르는 말, 하신 일. 「24시마트」와 「1급정비」는 숫자로 시작해도 이름이다 */
const ROLE = /^(?:\d+(?!\d)(?:년|월|일|주|차|회|번|건|장|부|편|컷|종|곡|화|권|분|기|째|초|말|중순|하순|까지|만|천|원)*|계약금?|착수금|선금|선입금|선수금|중도금|예약금|보증금|잔금|잔액|대금|미수금?|추가|대표|사장|님|촬영|편집|보정|납품|작업)+$/;
const KINDS = '카페|커피|디저트|베이커리|빵집|케이크|떡집|식당|분식|치킨|피자|키친|레스토랑|공방|꽃집|플라워|스튜디오|사진관|포토|미용실|헤어샵?|네일샵?|뷰티|학원|교습소|서점|책방|문구|갤러리|화실|디자인|인테리어|건축|웨딩|펜션|호텔|모텔|민박|게스트하우스|필라테스|요가|헬스|댄스|태권도|병원|의원|치과|한의원|약국|안경|마트|상회|농장|농원|교회|어린이집|유치원', TRADE = new RegExp(`^(?:${KINDS})$`), TRADES = [new RegExp(`^(?:${KINDS})(?=.)`), new RegExp(`(?<=.)(?:${KINDS})$`)];
/* 두 글자 상호가 그 낱말의 이름인가. 관리번호에는 빈칸을 못 써 「새론잔금」 「10월새론」처럼 붙여 적으신다. 「새론디자인」은 「새론」이 아니다 */
const alone = (w, n) => { const i = w.indexOf(n); return i >= 0 && [w.slice(0, i), w.slice(i + n.length)].every(v => !v || ROLE.test(v)); };
/* 이름 하나를 모두 붙여 쓴 것(full), 앞에 적은 업종과 법인의 종류를 뗀 것(short), 그 업종(trade) */
const wordsOf = v => plain(v).split(OTHER).filter(Boolean), formOf = name => { const l = wordsOf(name), full = l.join(''); return { full, short: (l.length > 1 && TRADE.test(l[0]) ? l.slice(1) : l).join('').replace(FIRM, ''), trade: TRADES.map(r => r.exec(full)?.[0]).find(Boolean) || '' }; };
/* 이름들의 머리 두 글자. 이것이 같은 두 곳은, 「달빛 촬영」처럼 줄여 적으시면 어느 쪽인지 모를 수 있다 */
export const headsOf = names => names.filter(Boolean).flatMap(n => { const { full, short } = formOf(n); return [full.slice(0, 2), short.slice(0, 2)]; });
/* 손으로 적으신 글이 아는 곳(names) 가운데 누구의 일인가 → 그 이름의 일인지 답하는 함수.
   상호나 대표자의 이름이 그대로 적혀 있으면 그곳이고, 이름이 겹치면 긴 쪽이다. 두 글자 상호는 다른 말 속에 우연히 들어 있기 쉬워 홀로 적힌 것만 본다(alone).
   그런 곳이 없을 때만 「달빛 제품 촬영」 「9월 달빛 촬영」처럼 상호를 줄여 첫 낱말로 적으신 것으로 본다. 「새론 촬영」은 새론의 일이고 새론디자인의 일이 아니다. 날짜와 돈의 이름, 법인의 종류나 업종만으로는 어디인지 모른다. 「카페 여름 촬영」과 「공방 봄날 촬영」은 「카페 봄날」의 일이 아니고, 「봄날 촬영」은 그곳의 일이다.
   「스튜디오202」는 「스튜디오101」이 아니다. 숫자와 숫자 사이는 띄워 읽는다(「스튜디오101 10월」). 관리번호에는 빈칸을 못 써 「세무법인_가온-기장」으로 온다 */
function whoseOf(names) {
  const forms = new Map(), form = name => { if (!forms.has(name)) forms.set(name, formOf(name)); return forms.get(name); }, known = [...new Set(names.filter(Boolean).map(n => form(n).full))];
  return say => {
    const words = wordsOf(say), all = words.join(''), flat = words.join(' ').replace(/(?<!\d) | (?!\d)/g, ''), at = words.findIndex(w => !/^\d/.test(w) && !ROLE.test(w) && !TRADE.test(w) && w.replace(FIRM, '').length > 1), head = words[at] || '', kinds = words.slice(0, Math.max(0, at)).filter(w => TRADE.test(w));
    const other = n => { const [, stem, no] = /^(.*\D)(\d+)$/.exec(n) || [], said = no ? flat.split(stem).slice(1).map(v => /^\d*/.exec(v)[0]).filter(Boolean) : []; return said.length > 0 && !said.includes(no); };
    const whole = n => (n.length > 2 ? all.includes(n) : n.length > 1 && words.some(w => alone(w, n))) && !other(n), most = Math.max(0, ...known.filter(whole).map(n => n.length));
    return name => { const { full: n, short, trade } = form(name); return most ? n.length === most && whole(n) : n.length > 1 && !!head && (n.startsWith(head) || short.startsWith(head)) && !(trade && kinds.length && !kinds.includes(trade)) && !other(n); };
  };
}
/* ── 언제의 일인가 ── */
const monthNo = date => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)), days = (a, b) => (a && b ? (Date.parse(b) - Date.parse(a)) / 864e5 : 0), sum = (l, k) => l.reduce((n, x) => n + x[k], 0);
/* 글에 적으신 달. 돈이 오는 달(「10월 입금 예정」 「9월 3-4일 결제」)과 먼저 받으신 달(「9월 선입금」)은 하신 달이 아니다. 돈의 이름을 앞에 적으셔도 같다(「선입금 9월」 「입금일 9월 10일」).
   앞에 적은 이름이 앞 달의 것이거나(「9월 선입금 11월」) 뒤에 하신 일이 오면(「선입금 9월 촬영」) 그 달은 하신 달이다. 글이 달로 끝나면 이름마다 뒤의 달을 가리킨다(「선입금 9월 촬영 11월」). 다른 달도 적으셨으면 잔금의 달도 아니다(「9월 촬영 10월 잔금」) */
const MONTH = /(?<!\d)(1[0-2]|0?[1-9])월/g, WHEN = /^[^0-9a-z가-힣]*(?:(?:\d{1,2}일?|초순?|중순?(?!도금)|하순|말일?)[^0-9a-z가-힣]*)*(?:에|쯤|경)?[^0-9a-z가-힣]*/, PAID = '(?:선? ?입금|결제|지급|수금|송금|받[기을음아는]|까지|선수금|선금|예약금|계약금|착수금|중도금)', REST = '(?:잔금|잔액|대금)', NAMED = `(?: ?예정)?(?: ?(?:일자?|날짜?))?(?:은|는|이)?[^0-9a-z가-힣]*$`;
const COMES = new RegExp(`^(?:${REST}[^0-9a-z가-힣]*)?${PAID}`), LEFT = new RegExp(`^${REST}`), ABOVE = new RegExp(`(?:${PAID}|(?<![가-힣])잔[금액])${NAMED}`), SPENT = new RegExp(`^(?:${REST}[^0-9a-z가-힣]*)?${PAID}${NAMED}`);
const monthsOf = say => {
  const s = String(say ?? ''), l = [...s.matchAll(MONTH)], after = l.map((m, i) => s.slice(m.index + m[0].length, l[i + 1]?.index).replace(WHEN, '')), ends = l.length > 0 && !after.at(-1);
  const own = l.map((m, i) => { const a = after[i], b = i ? after[i - 1] : s.slice(0, m.index); return COMES.test(a) || (ABOVE.test(b) && !(i && SPENT.test(b)) && (!a || LEFT.test(a) || ends)) ? '' : LEFT.test(a) ? 'left' : 'work'; }), of = k => l.filter((_, i) => own[i] === k).map(m => Number(m[1]));
  return of('work').length ? of('work') : of('left');
};
/* 하신 달에서 몇 달 뒤에 끊은 장인가. 앞서 끊었으면 0보다 작다. 글에 달을 적으셨으면 그 달이고, 해는 적어 두신 날에서 가장 가까운 해다. 때를 모르면 0 */
const lag = (n, x) => {
  if (!x.date) return 0;
  const to = monthNo(x.date), from = n.date ? monthNo(n.date) : to;
  return (n.months.length ? n.months.map(m => from + ((m - from) % 12 + 18) % 12 - 6) : [from]).map(v => to - v).reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
};
/* 제때 끊은 장. 세금계산서는 하신 달의 다음 달 10일까지 끊는다(그날이 쉬는 날이면 다음 평일이라 12일까지 본다). 하신 날의 이레 앞에 미리 끊거나, 끊고 며칠 뒤에 적어 두기도 한다 */
const timely = (n, x) => { const m = lag(n, x); return (m === 0 || (m === 1 && x.date.slice(8) <= '12') || (m === -1 && !!n.on)) && (!n.on || days(n.on, x.date || n.on) >= -7); };
const NOTE = ['date', 'due', 'sale', 'g', 'now', 'say'], inTurn = (l, keys) => l.map(x => [keys.map(k => x[k] ?? '').join('|'), x]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(v => v[1]);
/* 손으로 적으신 받을 돈(notes)이 어느 세금계산서(bills)의 돈인가. 통장 앞일을 세는 본체(src/solio-bill-find.cjs)와 「오늘」을 거르는 화면(onlyOnce)이 이것 하나로 견준다. 길이 둘이면 한쪽을 고칠 때마다 다른 쪽에서 같은 돈이 두 줄로 서거나 남의 줄이 사라진다.
   notes [{say: 적으신 글, g: 남은 돈, sale: 처음 금액, now: 나눠 받기로 하셨으면 이번에 받을 돈, date: 하신 날, due: 받기로 한 날}]
   bills [{firm: 거래처의 열쇠, names: 그곳의 이름들, date, due, said: 받기로 하신 날을 적으셨는가(false면 due는 어림한 날), g, left: 아직 못 받은 돈, shown: 지금 줄이 선 장, tied: 이미 다른 건과 짝지은 장. 다시 짝짓지 않고, 그 금액으로 자주 끊는 곳인지만 본다}]
   names: 그 밖에 아는 이름들 → Map(장 → {notes, sure, may})
   sure: 틀림없이 적으신 돈이라 「오늘」의 줄을 내린다. 맞는 장이 여럿이면 다 받은 장, 아직 줄이 없는 장이 먼저 가져간다. 그러고도 건이 남아야 못 받은 장의 돈이다. 거래처나 남은 돈이 다른 장의 것일 수도 있으면 틀림없는 것이 아니다.
   notes: 통장 앞일에서 두 번 세지 않게 이은 건들. sure가 아니어도 같은 돈일 수 있으면 잇는다. may: 그 줄에서 「이 건과 같은 돈일 수 있다」고 말할 건들 */
export function matchNotes(notes, bills, names = []) {
  const out = new Map(); if (!notes.length || !bills.length) return out;
  // 어떤 차례로 주어도 답이 같다
  notes = inTurn(notes, NOTE); bills = inTurn(bills, ['date', 'due', 'firm', 'g', 'left', 'shown', 'said', 'tied']);
  const who = whoseOf([...names, ...bills.flatMap(x => x.names)]), firms = [...Map.groupBy(bills, x => x.firm).values()], owing = x => x.left > 0;
  // on: 하신 날. 글에 적으신 달과 다르면 나중에 적어 두신 날이라 보지 않는다
  const all = notes.map(k => { const his = who(k.say), months = monthsOf(k.say); return { ks: [k], g: k.g, sale: k.sale, now: k.now || 0, date: k.date || '', due: k.due || '', months, on: k.date && (!months.length || months.includes(Number(k.date.slice(5, 7)))) ? k.date : '', firms: firms.filter(l => l.some(x => x.names.some(his))), to: [] }; });
  const fit = (n, tied = false) => n.firms.flatMap(l => l.filter(x => !!x.tied === tied && (x.g === n.g || x.g === n.sale || (owing(x) && x.left === n.g))));
  /* 얼마나 들어맞는가. 작을수록 먼저 잇는다. 처음 금액이 같은 것이 남은 돈만 같은 것보다 먼저다. 그 안에서는 하신 날에 끊었거나 받기로 하신 날이 같은 장, 하신 달이나 그다음 달 초에 끊은 장, 앞 달 끝에 미리 끊은 장, 때가 어긋난 장의 차례다.
     다달이 같은 금액이면 앞 달 끝에 끊어 다 받은 장보다 이달에 끊은 장이 이달 건의 것이다 */
  const rank = (n, x) => (x.g === n.sale ? 0 : 4) + (!timely(n, x) ? 3 : (n.on && n.on === x.date) || (n.due && x.said !== false && x.due === n.due) ? 0 : lag(n, x) < 0 ? 2 : 1);
  for (const n of all) n.to = fit(n).filter(x => timely(n, x)).map(x => [x, rank(n, x)]);
  /* 한 달 일을 모아 한 장으로 끊은 것(of: 그 건들). 그달에 끊은 날까지 하신 일을 모두 더해 본다. 몇 개만 골라 더해 보지는 않는다. 우연히 같은 합이 나온다 */
  const heapsOf = (some, ok = () => true) => {
    const heaps = new Map();
    for (const f of firms) { const ns = some.filter(n => n.firms.includes(f)); if (ns.length > 1) for (const x of f) if (!x.tied && ok(x)) {
      const near = ns.filter(n => timely(n, x) && !(n.on > x.date)), sums = owing(x) ? [x.g, x.left] : [x.g];
      for (const m of [0, 1]) {
        const l = near.filter(n => lag(n, x) === m), hit = [l.filter(n => n.firms.length === 1), l].find(v => v.length > 1 && ['g', 'sale'].some(k => sums.includes(sum(v, k)))); if (!hit) continue;
        const key = hit.map(n => all.indexOf(n)).join(); if (!heaps.has(key)) heaps.set(key, { ks: hit.flatMap(n => n.ks), of: hit, to: [] }); heaps.get(key).to.push([x, 1]);
      }
    } }
    return [...heaps.values()];
  };
  // 제 금액의 장이 따로 있는 건은 모은 것에 넣지 않는다. 한 건이 여러 묶음에 들면 어느 쪽인지 모른다
  const lone = all.filter(n => !n.to.length), heap = heapsOf(lone), sole = heap.filter(h => !heap.some(o => o !== h && o.of.some(n => h.of.includes(n)))), inside = new Set(sole.flatMap(h => h.of));
  // 때가 어긋난 장은 그 거래처에 그 금액의 장이 하나뿐일 때만 같은 일이다. 계약하신 날에 적어 두고 돈을 받을 때 끊거나, 끊은 뒤에 몰아 적기도 한다. 하신 때보다 앞 달에 끊은 장과 반년이 지난 장은 다른 일이다
  for (const n of lone) if (!inside.has(n)) { const l = fit(n), m = l.length === 1 && !fit(n, true).length ? lag(n, l[0]) : -1; if (m >= 0 && m <= 6) n.to = [[l[0], rank(n, l[0])]]; }
  /* 장마다 건을 하나씩, 되도록 많이 잇는다(links: [[건, [[장, 들어맞는 차례]]]]). 들어맞는 차례대로, 같은 차례면 다 받은 장, 줄이 없는 장, 줄이 선 장의 차례로 건을 찾는다. 맞는 건이 모두 쓰였으면 그 건의 장을 다른 건으로 바꾸어 자리를 낸다. 한 번 이은 장은 끝까지 이어져 있다
     → at: 장 → [[맞는 건, 차례]], own: 장 → 건, has: 건 → [장, 차례], rest: 짝이 없는 장 */
  const cover = links => {
    const at = new Map(), own = new Map(), has = new Map(), ranks = new Set(); for (const [n, to] of links) for (const [x, v] of to) { ranks.add(v); if (at.has(x)) at.get(x).push([n, v]); else at.set(x, [[n, v]]); }
    const far = x => Math.min(...at.get(x).map(([n]) => (n.of ? 0 : Math.abs(n.on ? days(n.on, x.date) : lag(n, x) * 31) * 1e4 + Math.abs(days(n.due, x.due))))), order = [...at.keys()].map(x => [x, owing(x) ? (x.shown ? 2 : 1) : 0, far(x)]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(v => v[0]);
    for (const most of [...ranks].sort((a, b) => a - b)) {
      const shut = new Set(); // 이 차례에서는 더 바꿀 것이 없는 장들
      for (const x0 of order) if (!own.has(x0)) {
        const via = new Map(), q = new Set([x0]); let free = null;
        seek: for (const x of q) for (const [n, v] of at.get(x)) if (v <= most && !via.has(n)) { via.set(n, [x, v]); const y = has.get(n)?.[0]; if (!y) { free = n; break seek; } if (!shut.has(y)) q.add(y); }
        if (!free) for (const x of q) shut.add(x);
        for (let n = free; n;) { const [x, v] = via.get(n), was = own.get(x); own.set(x, n); has.set(n, [x, v]); n = was; }
      }
    }
    return { at, own, has, rest: order.filter(x => !own.has(x)) };
  };
  const { at, own, has, rest } = cover([...all, ...sole].map(n => [n, n.to])), kin = x => x.firm + '|' + x.left, loose = new Set();
  // 짝이 없는 장이 이어진 장 못지않게 들어맞으면 그 건은 어느 쪽의 돈인지 모른다. 거래처와 남은 돈이 같은 장끼리는 어느 쪽이든 받을 돈이 같다
  for (const [k, l] of Map.groupBy(rest.filter(owing), kin)) { const q = new Set(l); for (const x of q) for (const [n, v] of at.get(x)) { const [y, u] = has.get(n); if (v <= u) { q.add(y); if (kin(y) !== k) loose.add(y); } } }
  // 제때 끊은 장이 아니고, 그 건을 다른 일과 모아 끊었을 수 있는 더 큰 장이 제때에 따로 있으면 어느 쪽인지 모른다
  const swept = n => has.get(n)[1] % 4 > 1 && n.firms.some(f => f.some(y => y.g > n.sale && !y.tied && !own.has(y) && timely(n, y)));
  const used = new Set(), may = new Map(); for (const [x, n] of own) if (owing(x)) { out.set(x, { notes: n.ks, sure: !loose.has(x) && !swept(n), may: n.ks }); for (const v of n.of || [n]) used.add(v); }
  for (const x of rest) { const l = owing(x) && at.get(x).find(([n, v]) => { const [y, u] = has.get(n); return v <= u; }); if (l) may.set(x, l[0].ks); }
  // 여러 장을 묶어 한 건으로 적으신 것. 그 거래처에 남은 장 모두이거나, 줄이 선 장 모두다. 모두 제때 끊은 장일 때만 틀림없다
  for (const n of all) if (!n.to.length && !inside.has(n)) {
    const l = n.firms.map(f => f.filter(x => owing(x) && !x.tied && !out.has(x))).flatMap(f => [f, f.filter(x => x.shown)]).filter(f => f.length > 1 && (sum(f, 'left') === n.g || sum(f, 'g') === n.sale));
    if (l.length && l.every(f => f[0].firm === l[0][0].firm)) { const sure = l[0].every(x => timely(n, x)); for (const x of l[0]) out.set(x, { notes: n.ks, sure, may: n.ks }); used.add(n); }
  }
  /* 남은 건도 매출 관리는 받을 돈으로 센다. 다 받은 장의 건을 지우지 않으셨거나 때가 어긋난 것이다. 통장 앞일에서는 남은 장과 겹쳐 본다. 다 받은 장과 금액이 같은 건까지 더해 꼭 그 장이면 모아 끊은 것일 수 있고, 아니면 하나씩이다. 계약금과 잔금으로 나눠 받기로 하신 건은 이번에 받을 돈만큼 끊은 장일 수도 있다. 금액이 다 같은 장을 먼저 잇는다. 이어지지 못한 장도, 맞을 만한 건이 있으면 그렇게 말한다.
     두 달 넘게 앞서 끊었거나 반년이 지나 끊은 장은 다른 일이라 겹쳐 보지 않는다. 겹쳐 보면 따로 받을 돈 하나가 통장 앞일에서 사라진다 */
  const open = x => owing(x) && !x.tied && !out.has(x), close = (n, x) => lag(n, x) >= -1 && lag(n, x) <= 6, part = n => (n.now ? n.firms.flatMap(l => l.filter(x => x.g === n.now || x.left === n.now)) : []);
  for (const h of heapsOf(all.filter(n => !used.has(n)), open)) { const x = h.to.map(v => v[0]).find(open); if (x && !h.of.some(n => used.has(n))) { out.set(x, { notes: h.ks, sure: false, may: h.of.some(n => !has.has(n)) ? h.ks : null }); for (const n of h.of) used.add(n); } }
  const last = cover(all.filter(n => !used.has(n)).map(n => [n, [...fit(n).map(x => [x, 0]), ...part(n).map(x => [x, 1])].filter(v => open(v[0]) && close(n, v[0]))]));
  for (const x of last.at.keys()) { const n = last.own.get(x), told = [n, ...last.at.get(x).map(v => v[0])].find(v => v && !has.has(v)); if (n || told) out.set(x, { notes: n?.ks || [], sure: false, may: may.get(x) || told?.ks || null }); }
  for (const [x, v] of may) if (!out.has(x)) out.set(x, { notes: [], sure: false, may: v });
  return out;
}
const SHORT = 'ops:tax-year-short', OWED = 'ops:tax-bill-due-', DUE = /^day-money-/, MOST = 3;
/* 같은 돈일 수 있는 줄에 어느 건인지 적는다. 두 줄이 서도 받을 돈이 둘이라고 읽지 않으시게 한다. 목록의 한 줄에 들어가야 해서 짧게 말하고, 무엇을 누를지는 자세히의 맨 앞에 적는다. 관리번호의 붙임표와 밑줄은 빈칸으로 보인다 */
const hint = (r, ks, many) => { const s = String(ks[0].say).replace(/[-_\s]+/g, ' ').trim(), it = `적어 두신 「${s.length > 16 ? s.slice(0, 15).trim() + '…' : s}」${ks.length > 1 ? ` 등 ${ks.length}건` : ' 건'}`; return many ? { ...r, line: `${it}도 들어 있을 수 있습니다.` } : { ...r, line: `${it}일 수 있습니다.`, detail: { ...r.detail, lead: `${it}과 같은 돈이면 「그만 알리기」를 눌러 주세요.` } }; };
const few = rows => { const l = rows.filter(r => r.id.startsWith(OWED)), keep = new Set(l.slice(0, MOST)), more = l.length - keep.size; return more ? rows.filter(r => !l.includes(r) || keep.has(r)).map(r => (r === l[MOST - 1] ? { ...r, detail: { ...r.detail, note: [r.detail?.note, `그 밖에 ${more}곳은 장부의 「세금계산서」에 모아 두었습니다.`].filter(Boolean).join(' ') } } : r)) : rows; };

/* money: 매출 관리의 오늘 요약, data: 가게 업무의 판, rows: 장부가 세울 줄, year: 한 해 세금 갈래의 값, owed: 세금계산서 갈래가 아는 못 받은 돈, unpaid: 줄이 없는 것까지 아직 받지 않은 장 모두, cleared: 다 받았거나(left 0) 본체가 매출 관리의 건과 이은 장(둘 다 tied에는 틀림없이 맞아 그 장을 내린 건들의 관리번호가 든다), firms: 그 갈래가 아는 거래처의 이름들 */
export function onlyOnce({ money = null, data = null, rows = [], year = null, owed = [], unpaid = [], cleared = [], firms = [], cover = false } = {}) {
  const short = rows.some(r => r.id === SHORT) || (year?.cash?.ok === true && !!year.cash.short && !!year.fold), cards = list(data?.cards);
  const told = l => list(l).filter(d => d?.currency === 'KRW').map(d => ({ say: d.ref, g: Number(d.amount), sale: Number(d.sale ?? d.amount), date: d.on, due: d.due })), sales = told(money?.owing || money?.due);
  const works = cards.filter(c => DUE.test(c?.id)).flatMap(c => list(c.jobs)).filter(j => Number.isFinite(j?.amount)).map(j => ({ say: j.item, g: j.amount - (Number(j.paid) || 0), sale: j.amount, now: j.claim?.amount, date: j.date, due: j.due }));
  // 여럿이면 하신 날이 가까운 것끼리 한 건이다. 이번에 받을 돈(now)은 가게 업무만 아니 매출 관리의 건에 옮겨 둔다
  const twin = new Set(), said = Map.groupBy(inTurn(sales, NOTE), d => bare(d.say)), pairs = inTurn(works, NOTE).flatMap(k => (said.get(bare(k.say)) || []).filter(d => d.g === k.g || d.sale === k.sale).map(d => [Math.abs(days(d.date, k.date)), k, d])).filter(v => v[0] <= 14).sort((a, b) => a[0] - b[0]);
  for (const [, k, d] of pairs) if (!twin.has(k) && !twin.has(d)) { twin.add(k).add(d); d.now = k.now; }
  const jobs = works.filter(k => !twin.has(k)), extra = [...list(cleared).map(x => ({ ...x, left: x.left || 0 })), ...list(unpaid).map(x => ({ ...x, left: x.g }))], spent = new Set(extra.flatMap(x => list(x.tied)));
  // 장이 따로 없으면 그 줄 하나를 한 장으로 본다. 같은 장이 두 목록에 있으면 앞의 것이다
  const lines = list(owed).filter(o => o.left > 0).map(o => ({ id: OWED + o.key, l: (list(o.list).length ? o.list : [o]).map(x => ({ id: x.id, firm: o.key, names: [o.name, ...list(o.names)], date: x.date, due: x.due, said: x.said, g: x.g, left: x.left, shown: true })) })), seen = new Set(lines.flatMap(v => v.l.map(x => x.id)).filter(Boolean));
  const others = extra.filter(x => !x.id || (!seen.has(x.id) && seen.add(x.id))).map(x => ({ firm: x.firm, names: list(x.names), date: x.date, due: x.due, g: x.full, left: x.left, tied: list(x.tied).length > 0 }));
  const notes = [...(money?.owing ? sales.filter(d => !spent.has(d.say)) : []), ...jobs], met = notes.length && lines.length ? matchNotes(notes, [...lines.flatMap(v => v.l), ...others], list(firms)) : new Map();
  // 매출 관리에 적으신 것과는 본체가 이미 견주었다. 가게 업무에 적으신 것이 있을 때만 줄을 더 내린다
  const gone = new Set(jobs.length ? lines.filter(v => v.l.every(x => met.get(x)?.sure)).map(v => v.id) : []), may = new Map(lines.filter(v => !gone.has(v.id)).map(v => [v.id, [v.l.map(x => met.get(x)?.may).find(Boolean), v.l.length > 1]]).filter(([, [ks]]) => ks));
  return {
    money: money && ((cover && money.vat) || (short && money.ahead)) ? { ...money, ...(cover ? { vat: null } : {}), ...(short ? { ahead: null } : {}) } : money,
    data: short && cards.some(c => c?.short === true) ? { ...data, cards: cards.filter(c => c?.short !== true) } : data,
    rows: few(gone.size || may.size ? rows.filter(r => !gone.has(r.id)).map(r => (may.has(r.id) ? hint(r, ...may.get(r.id)) : r)) : rows),
  };
}
