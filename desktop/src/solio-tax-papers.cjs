'use strict';
// 솔리오 장부의 첫 단계: 증빙에서 거래를 세운다. 계산서, 사업용 카드와 지출증빙, 외주비, 손으로 적은 것, 메일.
// 사장님의 답에 기대지 않는다. 그래서 자료가 그대로면 답을 아무리 바꾸셔도 다시 세지 않는다. 여기서 만든 거래는 뒤의 단계가 고치지 않고 베껴 쓴다.
const {gap, shift, index, sum} = require('./solio-tax-days.cjs');
const {CAR, UNTAXED, mallOf, placeKey, sureOf, clash, near, calledOf, catOf, told: saidIn, apKey} = require('./solio-tax-words.cjs');
const {wage, wageWord} = require('./solio-tax-vat.cjs');

const inVat = g => Math.round(g / 11);
/* 거래 하나. 파일에서 온 것은 그 줄의 열쇠를 거래의 열쇠로 쓴다 */
const entry = (raw, more) => ({id: raw.id, date: raw.date, name: raw.name, g: raw.g, vat: 0, ded: false, own: false, raws: [raw], place: placeKey(raw.name), ...more});
/* 면세분이 따로 적혔거나, 적힌 세액의 열한 배가 합계에 못 미치면 면세로 사고판 것이 섞인 줄이다(mix). 달이나 하루의 합계는 건마다 버린 끝수만큼 봐준다 */
const mixedIn = (r, g = r.g, vat = r.vat) => !r.free && !!vat && (r.mix === true || Math.abs(g) - Math.abs(vat) * 11 > 11 * (r.count || (r.month || r.sum ? 500 : 1)));
/* 그 거래의 승인번호. 두 파일에 함께 있는 결제는 번호가 적힌 줄의 것을 쓴다 */
const apOf = e => apKey((e.raws.find(r => r.kind === e.raws[0].kind && r.ap) || e.raws[0]).ap);
/* c를 물리기 전에 있던 거래인가. 같은 날이면 적힌 시각까지 본다 */
const before = (e, c) => { const a = e.raws[0].time, b = c.raws[0].time; return e.date < c.date || (e.date === c.date && !(a && b && a > b)); };
/* 물린 거래의 짝은 승인번호까지 어긋나지 않는 것이 먼저고, 없으면 승인번호만 다른 것이다. 뒤에서부터 보되 어긋나지 않는 것을 이백 건 안에서만 더 찾는다 */
function closest(list, fit, c) {
  let spare = null;
  for (let i = (list || []).length - 1, n = 0; i >= 0 && n < 200; i--) if (fit(list[i])) { if (!clash(list[i], c)) return list[i]; spare ??= list[i]; n++; }
  return spare;
}

/* 취소한 몫(back: 물린 날과 금액)을 뺀 금액. date가 있으면 그날까지 물린 것만 뺀다 */
const kept = (e, back, date = '9999') => (back ? e.g - sum(back, c => (c.date <= date ? c.g : 0)) : e.g);
/* 그 거래의 대금으로 오갈 수 있는 금액: 처음 금액과, 물릴 때마다 남은 금액 */
const amountsOf = (e, back = e.back) => (back ? [...new Set([e.g, ...back.map(c => kept(e, back, c.date))])].filter(g => g > 0) : [e.g]);
const byAmounts = list => { const m = new Map(); for (const e of list) for (const g of amountsOf(e)) { const l = m.get(g); if (l) l.push(e); else m.set(g, [e]); } return m; };
/* date에 오간 g원이 그 거래의 대금일 수 있는가. 그 전날까지 다 물린 거래의 돈은 아니다. 일부만 물렸으면 처음 금액이거나 남은 금액이다 */
const owes = (e, date, g) => { if (!e.back) return e.g === g; const was = kept(e, e.back, shift(date, -1)); return was > 0 && (g === e.g || g === was || g === kept(e, e.back, date)); };

/* 가까운 짝부터 하나씩 앉힌다. wants: 앉을 것 → [[거리, 자리]] 가까운 차례. 자리를 못 얻은 것은 앞의 짝이 다른 자리로 옮겨 앉을 수 있으면 그 자리를 받는다(move). 그래서 되도록 많이 앉는다.
   shut(것, 자리): 그 자리에는 앉지 못하는가. bare(자리, 앉은 것): 앉은 것이 있어도 빈자리로 보는가. 가까운 자리 마흔 곳(NEAR)부터 보고, 그래도 못 앉은 것이 있을 때만 나머지를 본다 */
const NEAR = 40, byNear = list => list.sort((a, b) => a[0] - b[0]);
function seats(wants, {shut = () => false, bare = () => false} = {}) {
  const of = new Map(), held = new Map(), sit = (x, s) => { of.set(x, s); held.set(s, x); };
  const short = new Map([...wants].map(([x, l]) => [x, l.length > NEAR ? l.slice(0, NEAR) : l]));
  const near = items => { for (const [, x, s] of byNear(items.flatMap(x => short.get(x).map(([n, s]) => [n, x, s])))) if (!of.has(x) && !held.has(s)) sit(x, s); };
  const find = (x, seen, all) => seen.size < 200 && all.get(x).some(([, s]) => { if (seen.has(s) || shut(x, s)) return false; seen.add(s); const was = held.get(s); if (was && !bare(s, was) && !find(was, seen, all)) return false; sit(x, s); return true; });
  const move = (items, all = short) => { for (const x of items) if (!of.has(x)) find(x, new Set(), all); if (all === short && items.some(x => !of.has(x) && wants.get(x).length > NEAR)) move(items, wants); };
  return {of, held, sit, near, move};
}

/* 계산서: 세금계산서와 면세 계산서 */
const sold = r => entry(r, {io: 'in', cat: '매출', vat: r.vat, note: r.item || '', ...(r.free ? {free: true, why: '면세'} : {})});
function bought(r) {
  const car = CAR.test(r.name + ' ' + r.item);
  return entry(r, {io: 'out', cat: catOf(r.name, r.item) || '재료와 상품', vat: r.vat, ded: r.vat !== 0 && !r.free && !car, no: r.no, note: r.item || '', ...(mixedIn(r) ? {mix: true} : {}), ...(r.free ? {why: '면세'} : r.vat === 0 ? {why: '부가세 0원'} : {}), ...(car && r.vat ? {ask: 'car', group: 'car'} : {})});
}

/* 사업용 카드와 지출증빙 한 줄이 빼 주는 지출인가. cut: 달 합계에서 건별로 이미 적어 뺀 몫. 합계에 세액이 적혀 있으면 남은 세액도 그만큼 준다 */
function judge(e, r, cut = {g: 0, vat: 0}) {
  const cat = catOf(r.name, r.trade), {g} = e;
  // 가맹점 번호 칸이 비었고 이름에 한글이 없으면 해외 결제다. 그 칸이 없는 파일은 세액이나 공제라는 말이 없을 때만 그렇게 본다(「KT」도 영문이다)
  const foreign = !r.no && !/[가-힣]/.test(r.name) && /[a-z]/i.test(r.name) && (r.no === '' || (!r.vat && r.deduct !== 'yes'));
  // 보험료와 연금, 수돗물, 우편은 부가세가 없다. 세액이 적히지 않은 파일에서 짐작해 빼지 않는다
  const untaxed = cat === '보험' || UNTAXED.test(r.name);
  const sign = Math.sign(g), vat = (cut.g && r.vat ? sign * Math.max(0, sign * (r.vat - cut.vat)) : r.vat) ?? (r.type === 'free' || foreign || (untaxed && r.deduct !== 'yes') ? 0 : inVat(g)), mall = mallOf(r.name);
  for (const k of ['ask', 'group', 'why', 'mix']) delete e[k];
  Object.assign(e, {cat: cat || '그 밖에', vat, no: r.no, ded: false, ...(mixedIn(r, g, vat) ? {mix: true} : {})});
  if (r.type === 'free' || vat === 0) e.why = foreign ? '해외 결제' : r.type === 'free' || r.free || untaxed ? '면세' : '부가세 0원';
  // 홈택스가 이미 빼 주지 않는다고 적은 것은 여쭙지 않고 그대로 둔다
  else if (r.deduct === 'no' && r.type !== 'simple') e.why = r.why || '홈택스 불공제';
  // 세금계산서를 발급할 수 있는 간이과세자에게 산 것은 빼 준다. 홈택스가 공제라고 적은 것이 그것이다
  else if (r.type === 'simple' && r.deduct !== 'yes') e.why = '간이과세자';
  else if (foreign) e.why = '해외 결제';
  else if (cat === '교통') e.why = '교통 요금';
  else if (cat === '차량') Object.assign(e, {ask: 'car', group: 'car'});
  else if (cat === '식사') Object.assign(e, {ask: 'food', group: 'food'});
  else if (mall) Object.assign(e, {ask: 'shop', group: 's:' + e.place, name: mall});
  else if (r.deduct === 'yes' || cat) e.ded = true;
  else Object.assign(e, {ask: 'place', group: 's:' + e.place});
}
/* 두 파일에 적힌 같은 결제에서 모은 것. 어느 하나라도 빼 주지 않는다고 적었으면 빼 주지 않고, 세액은 적은 쪽이다 */
const joined = (a, r) => ({...a, no: a.no || r.no, trade: a.trade || r.trade, type: a.type || r.type, deduct: [a.deduct, r.deduct].includes('no') ? 'no' : a.deduct || r.deduct, ...(a.why || r.why ? {why: a.why || r.why} : {}), vat: a.vat === undefined || r.vat === undefined ? a.vat ?? r.vat : Math.abs(r.vat) < Math.abs(a.vat) ? r.vat : a.vat});

/* 결제 하나씩. 카드사 파일과 홈택스 파일에 함께 있는 줄은 한 결제다. one: 두 줄에 적힌 것을 모은 것.
   읽은 금액을 확인하시기 전인 줄(doubt)은 같은 결제인지 알아보는 데만 쓴다. 거기 적힌 공제와 세액이 확인하신 줄에 섞이면 안 된다. 그런 줄뿐인 결제에는 doubt를 단다.
   sure: 그 결제가 무엇인지 말해 주는 줄. 확인하신 줄이 있으면 그것만이다. 확인 전 줄에만 있는 승인번호나 이름은 세금이 느는 쪽으로만 쓴다 */
function payments(rows) {
  const list = [], at = new Map(), order = new Map(rows.map((r, i) => [r, i]));
  for (const r of [...rows].sort((a, b) => !!a.doubt - !!b.doubt)) {
    const day = r.date + '|' + r.g, met = at.get(day) || at.set(day, []).get(day);
    const was = met.find(x => x.cash === !!r.cash && !x.src.has(r.src) && !clash({raws: x.rows}, r) && ((r.no && x.rows.some(y => y.no === r.no)) || x.rows.some(y => near(y.name, r.name))));
    if (was) { was.src.add(r.src); was.rows.push(r); if (was.doubt || !r.doubt) { was.sure.push(r); was.one = joined(was.one, r); } continue; }
    const p = {rows: [r], sure: [r], one: r, src: new Set([r.src]), cash: !!r.cash, name: r.name, date: r.date, g: r.g, doubt: !!r.doubt};
    met.push(p); list.push(p);
  }
  return list.sort((a, b) => order.get(a.rows[0]) - order.get(b.rows[0]));
}
const numbersOf = p => new Set(p.sure.map(r => apKey(r.ap)).filter(Boolean)), nosOf = p => new Set(p.sure.map(r => r.no).filter(Boolean)), meets = (a, b) => [...a].some(v => b.has(v));
/* 같은 곳에서 한 결제인가. 두 파일에 함께 있는 결제는 파일마다 이름이 달라(결제대행 회사와 가게), 어느 쪽 이름이든 맞으면 된다 */
const sameShop = (a, b) => a.cash === b.cash && (meets(nosOf(a), nosOf(b)) || a.sure.some(x => b.sure.some(y => near(x.name, y.name))));
/* c를 물리기 전에 한 결제인가. 같은 날이면 적힌 시각까지 본다 */
const timeOf = p => p.sure.map(r => r.time).find(Boolean) || '', paidBefore = (p, c) => p.date < c.date || (p.date === c.date && !(timeOf(p) && timeOf(c) && timeOf(p) > timeOf(c)));
/* 다 물린 결제 → 물린 결제. 승인번호가 같은 짝부터 정한다. 물린 줄의 승인번호가 더 큰 결제의 것이면 그 결제의 일부를 물린 것이라, 금액만 같은 다른 결제의 짝이 아니다 */
function voided(pays) {
  const out = new Map(), took = new Set(), plus = pays.filter(p => p.g > 0), at = index(plus, p => p.g), minus = pays.filter(p => p.g < 0), byNo = new Map();
  if (minus.length) for (const p of plus) for (const n of numbersOf(p)) byNo.set(n, [...(byNo.get(n) || []), p]);
  for (const sure of [true, false]) for (const c of minus) if (!took.has(c)) {
    // 가장 늦게 한 결제를 물린 것으로 본다. 확인하신 취소는 확인하신 결제에서만 찾는다
    const last = p => p.date + timeOf(p), nos = numbersOf(c), part = !sure && [...nos].some(n => byNo.get(n)?.some(p => p.g > -c.g && paidBefore(p, c) && sameShop(p, c)));
    const one = part ? null : (at.get(-c.g) || []).filter(p => !out.has(p) && (c.doubt || !p.doubt) && paidBefore(p, c) && gap(p.date, c.date) <= (sure ? 365 : 60) && sameShop(p, c) && (!sure || meets(nos, numbersOf(p))) && !clash({raws: p.sure}, {raws: c.sure}, true)).reduce((a, p) => (!a || last(p) > last(a) ? p : a), null);
    if (one) { out.set(one, c); took.add(c); }
  }
  return out;
}
/* 계산서마다 그 대금을 낸 것 하나. 카드 결제와 이체(sent: 이체와 그 계산서들)를 나란히 놓고 앉힌다(seats). 산 것 하나를 계산서와 카드로 두 번 세지 않게 되도록 많이 앉힌다.
   냈다가 물린 결제(undid)는 계산서와 같은 날에 낸 것만 나란히 앉고, 그 자리는 뒤에 다시 낸 것이 잇는다. 계산서까지 다 물렸으면 다시 낸 것이 없다. 날이 다르면 물리지 않은 것이 다 앉은 뒤에 앉는다. 계산서는 그것을 물린 계산서가 와야 물린 것이다.
   확인하신 것끼리 나눠 낸 것까지 다 정한 뒤에 확인 전 결제를 본다(shaky). 확인 전 결제가 자리를 먼저 차지하면, 밀려난 결제가 따로 선 지출이 되어 부가세를 두 번 뺀다.
   → of: 결제의 계산서, dead: 계산서로 이미 세는 지출을 냈다가 물린 결제. 낸 날과 물린 날의 신고 기간이 갈리면 부가세를 두 번 빼고 다음에 도로 더하게 되어 세지 않는다 */
function seatBills(bills, pays, undid, billsOf, sent) {
  const plus = pays.filter(p => p.g > 0), first = new Map(), spans = new Map();
  // 물린 뒤에 끊은 계산서는 물린 결제의 것이 아니다
  const wants = new Map([...plus.map(p => [p, byNear(billsOf(p).filter(e => !undid.has(p) || e.date <= undid.get(p).date).map(e => [Math.abs(gap(e.date, p.date)), e])).slice(0, 400)]), ...sent]);
  const {of, held, sit, near, move} = seats(wants, {shut: (p, e) => first.has(e) && (first.get(e).date > p.date || !(kept(e, e.back) > 0)), bare: (e, p) => first.get(e) === p});
  const day = p => wants.get(p).filter(([n]) => !n).map(([, e]) => e).find(e => !held.has(e));
  for (const shaky of [false, true]) {
    const mine = p => !!p.doubt === shaky, now = plus.filter(p => mine(p) && !undid.has(p)), gone = plus.filter(p => mine(p) && undid.has(p)), lives = shaky ? now : [...now, ...sent.keys()];
    for (const p of lives) { const e = day(p); if (e) sit(p, e); }
    for (const p of gone) { const e = day(p); if (e) { sit(p, e); first.set(e, p); spans.set(e, [[p.date, undid.get(p).date]]); } }
    near(lives); move(lives);
    // 한 계산서를 여러 번 냈다가 물렸으면 낸 때와 물린 때가 서로 겹치지 않는다
    for (const p of gone) if (!of.has(p)) {
      const end = undid.get(p).date, [, e] = wants.get(p).find(([, e]) => (!held.has(e) || (held.get(e).date >= p.date && !(e.date > p.date && e.date === end && held.get(e).date === end))) && !(spans.get(e) || []).some(([a, b]) => p.date < b && a < end)) || [];
      if (e) { of.set(p, e); spans.set(e, [...(spans.get(e) || []), [p.date, end]]); }
    }
    // 나눠 낸 것도 물리지 않은 결제부터 앉힌다. 확인하신 결제와 확인 전 결제를 더해 꼭 맞으면 확인하신 것도 그 계산서의 대금으로 본다. 부가세를 덜 빼는 쪽이다
    for (const list of [now, shaky ? plus.filter(p => p.doubt || !undid.has(p)) : [...now, ...gone]]) splitPays(bills, list, {of, held}, undid);
  }
  return {of, dead: new Set([...undid.keys()].filter(p => of.has(p)))};
}
/* 계산서 한 장의 대금을 카드로 나눠 낸 것. 같은 곳에서 두 달 안에 산 두 건에서 네 건의 합이 계산서와 꼭 맞으면 그 계산서의 대금이다. 가까운 날의 것부터 열 건만 본다. 물린 결제(undid)는 물린 뒤에 끊은 계산서의 것이 아니다 */
function splitPays(bills, pays, {of, held}, undid) {
  const shop = x => x.no || placeKey(x.name), open = index(pays.filter(p => p.g > 0 && !of.has(p)), p => shop(p.one)); if (!open.size) return;
  for (const e of bills) if (e.g > 0 && !e.back && !held.has(e)) {
    const list = byNear([...new Set([e.no, placeKey(calledOf(e))])].flatMap(k => open.get(k) || []).filter(p => p.g < e.g && !of.has(p) && (!undid.has(p) || e.date <= undid.get(p).date) && p.sure.every(r => !clash(e, r))).map(p => [Math.abs(gap(e.date, p.date)), p]).filter(([n]) => n <= 60)).slice(0, 10).map(([, p]) => p);
    const pickFrom = (i, left, n) => { if (!left) return []; if (n) for (let j = i; j < list.length; j++) if (list[j].g <= left) { const more = pickFrom(j + 1, left - list[j].g, n - 1); if (more) return [list[j], ...more]; } return null; };
    const set = list.length > 1 && pickFrom(0, e.g, 4); if (set) { for (const p of set) of.set(p, e); held.set(e, set[0]); }
  }
}
/* 통장에서 나간 돈 가운데 계산서의 대금일 수 있는 것과 그 계산서들. 끊기 보름 전부터 넉 달 뒤까지만 본다. 같은 곳에서 카드로 산 날과 사흘 안에 나간 돈은 체크카드로 빠진 같은 결제일 수 있어 보지 않는다 */
function wired(bank, billed, pays) {
  const out = new Map(), cards = index(pays.filter(p => p.g > 0 && !p.cash), p => p.g);
  if (billed.size) for (const b of bank) if (b.dir === 'out' && billed.has(b.g)) {
    const say = saidIn(b), drawn = (cards.get(b.g) || []).filter(p => { const n = gap(p.date, b.date); return n >= 0 && n <= 3; }).flatMap(p => p.rows);
    const list = billed.get(b.g).filter(e => { const n = gap(e.date, b.date); return n >= -15 && n <= 120 && owes(e, b.date, b.g) && near(calledOf(e), say) && !drawn.some(r => (r.no && r.no === e.no) || near(r.name, say) || near(calledOf(e), r.name)); }).map(e => [Math.abs(gap(e.date, b.date)), e]).sort((x, y) => x[0] - y[0]).slice(0, 400); if (list.length) out.set(b, list);
  }
  return out;
}
/* 사업용 카드와 지출증빙. 세금계산서를 받고 카드로 낸 것은 한 거래다. bills: 받은 계산서, bank: 통장 줄 */
function spending(rows, bills, bank) {
  const list = [], billed = byAmounts(bills), days = [], monthly = rows.filter(r => r.month), pays = payments(rows.filter(r => !r.month));
  // 산 돈은 계산서와 맞추면 부가세를 한 번만 빼고, 물린 돈은 물린 계산서와 맞추면 한 번만 도로 더한다. 그래서 확인 전 줄은 산 돈을 맞추는 데(fits)와 물린 돈을 맞추지 않는 데(bars)만 쓴다
  const fits = p => (p.g > 0 ? p.rows : p.sure), bars = p => (p.g > 0 ? p.sure : p.rows);
  // 외상으로 산 것은 석 달 뒤에 내기도 한다. 날이 먼 것은 사업자번호까지 같아야 한다
  const inTime = (e, p) => { const n = gap(e.date, p.date); return Math.abs(n) <= 45 || (n > 0 && n <= 100 && fits(p).some(r => r.no && r.no === e.no)); };
  const billsOf = p => (billed.get(p.g) || []).filter(e => inTime(e, p) && owes(e, p.date, p.g) && bars(p).every(r => !clash(e, r)) && fits(p).some(r => (r.no && r.no === e.no) || near(calledOf(e), r.name)));
  const undid = bills.length ? voided(pays) : new Map(), {of, dead} = seatBills(bills, pays, undid, billsOf, wired(bank, billed, pays)), used = new Set();
  // 일부만 물린 것은, 그 결제의 계산서를 물린 계산서가 와 있을 때만 그것과 같은 것이다. 계산서 없이 산 것을 물린 돈을 남의 계산서에 붙이면 빼 준 부가세를 도로 더하지 못한다
  const backs = new Set(undid.values()), shops = pays.filter(p => p.g > 0);
  for (const c of pays) if (c.g < 0 && !backs.has(c)) {
    const notes = billsOf(c).filter(e => !used.has(e)); if (!notes.length) continue;
    const nos = numbersOf(c), all = shops.filter(p => p.g > -c.g && paidBefore(p, c) && sameShop(p, c)), sure = all.filter(p => meets(nos, numbersOf(p))), from = sure.length ? sure : all;
    const note = notes.sort((a, b) => Math.abs(gap(a.date, c.date)) - Math.abs(gap(b.date, c.date))).find(e => !from.length || from.some(p => of.has(p) && (!e.of || e.of === of.get(p)))); if (note) { of.set(c, note); used.add(note); }
  }
  for (const [p, c] of undid) if (dead.has(p)) dead.add(c);
  for (const p of pays) {
    const [r] = p.rows, bill = dead.has(p) ? null : of.get(p), e = bill || entry(r, {io: 'out', no: r.no});
    if (bill) bill.raws.push(...p.rows); else { e.raws = [...p.rows]; judge(e, p.one); list.push(e); }
    if (dead.has(p)) { for (const k of ['ask', 'group', 'mix']) delete e[k]; Object.assign(e, {io: 'move', ded: false, dead: true, why: '취소한 결제'}); }
    days.push([p.one, e, bill ? p.one.vat ?? Math.round((e.vat ?? inVat(e.g)) * p.g / e.g) : null]);
  }
  if (monthly.length) totals(monthly, days, list);
  // 처음 보는 모양의 파일은 읽은 금액을 확인하시기 전까지 부가세를 빼 주지 않는다. 다른 파일에도 있는 결제는 그 파일이 말해 준다
  for (const e of list) if (e.io === 'out' && e.g > 0 && e.raws.every(r => r.doubt)) { for (const k of ['ask', 'group']) delete e[k]; Object.assign(e, {ded: false, why: UNSEEN}); }
  return list;
}
/* 달마다 합친 지출. 건별이나 다른 합계와 겹치는지 앱은 모른다. 어느 것이든 가게가 쓴 돈의 일부이니, 가장 큰 자료 하나까지만 세면 쓴 돈보다 많이 빼 주는 일이 없다.
   같은 달의 합계가 여러 시트에 있으면 카드사가 서로 다를 때만 더하고, 건별로 이미 적은 금액은 합계에서 뺀다. 카드와 현금영수증은 서로 다른 자료다.
   물린 돈이 더 많아 0보다 작은 합계는 산 것의 합계에 묻히지 않는다. 묻히면 도로 더할 부가세가 사라진다. 그런 합계끼리는 가장 많이 물린 것만 세되, 확인 전 파일이 확인하신 것을 밀어내지 못한다. days: [결제, 거래, 계산서로 센 세액] */
function totals(monthly, days, list) {
  const cellOf = (r, m) => (r.cash ? '현금영수증 ' : '카드 ') + m, all = l => sum(l, r => r.g), told = index(days, ([r]) => cellOf(r, r.date.slice(0, 7)));
  for (const [cell, rows] of index(monthly, r => cellOf(r, r.month))) {
    const sets = [...index(rows, r => [r.file || '', r.tab || 0, r.src, sureOf(r)].join('#')).values()].sort((a, b) => Math.abs(all(b)) - Math.abs(all(a)) || (a[0].id < b[0].id ? -1 : 1)), on = [], less = l => all(l) < 0, dim = l => l.every(r => r.doubt), from = r => [r.file || '', r.tab || 0, r.src].join('#');
    for (const x of sets) { const c = sureOf(x[0]), y = on.find(l => from(l[0]) !== from(x[0]) && less(l) === less(x) && !(less(x) && dim(l) && !dim(x)) && (!c || !sureOf(l[0]) || sureOf(l[0]) === c)); if (y) for (const r of x) list.push(entry(r, {io: 'move', cat: '그 밖에', name: nameOf(r), why: '다른 합계와 겹칠 수 있어 큰 쪽만 셈'})); else on.push(x); }
    // 건별로 이미 적은 몫. 카드사가 적힌 합계에서는 그 카드사와 카드사를 모르는 건별만 뺀다. 한 번 뺀 몫은 다시 빼지 않는다
    const pool = new Map(); for (const [r, e, vat] of told.get(cell) || []) { const c = [r, ...e.raws].map(sureOf).find(Boolean) || '', x = pool.get(c) || {g: 0, vat: 0}; x.g += r.g; x.vat += vat ?? e.vat; pool.set(c, x); }
    // 카드사가 적힌 것부터 적고, 읽은 금액을 확인하신 줄과 공제라고 적힌 줄에서 먼저 뺀다. 부가세를 빼 주지 않는 줄에서 빼면 같은 지출의 부가세를 두 번 빼 주게 된다
    for (const r of on.flat().sort((a, b) => !!sureOf(b) - !!sureOf(a) || !!a.doubt - !!b.doubt || (b.deduct === 'yes') - (a.deduct === 'yes'))) {
      const c = sureOf(r), cut = {g: 0, vat: 0}, sign = Math.sign(r.g), size = Math.abs(r.g);
      for (const k of c ? [c, ''] : [...pool.keys()]) { const x = pool.get(k); if (!x || x.g * sign <= 0 || Math.abs(cut.g) >= size) continue; const n = sign * Math.min(size - Math.abs(cut.g), Math.abs(x.g)), v = n === x.g ? x.vat : Math.round(x.vat * n / x.g); x.g -= n; x.vat -= v; cut.g += n; cut.vat += v; }
      if (cut.g && Math.abs(cut.g) >= size) { list.push(entry(r, {io: 'move', cat: '그 밖에', name: nameOf(r), why: '건별로 이미 적은 지출'})); continue; }
      const e = entry(r, {io: 'out', g: r.g - cut.g, no: r.no, name: nameOf(r)});
      judge(e, r, cut); list.push(e);
    }
  }
}
const nameOf = r => `${Number(r.month.slice(5))}월 ${r.cash ? '현금영수증' : '카드'} 지출`, UNSEEN = '읽은 금액 확인 전';
/* 취소한 것은 앞의 어느 거래를 물린 것인지 찾아 둔다(of). 물린 지출은 그 지출의 답을 따라간다. 물린 거래에는 취소들을 적어 둔다(back). 두 번 사고 두 번 물렸으면 하나씩 짝이 된다.
   세금계산서를 물린 것은 카드로 산 것의 짝이 아니고, 승인번호가 같아도 이름이 전혀 다르면 다른 곳이다 */
function undone(list) {
  const from = list.filter(e => e.io !== 'move' && e.g > 0).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  // 두 파일에 함께 있는 결제는 파일마다 이름이 달라 두 이름으로 다 찾는다
  const places = e => [...new Set([e.place, ...e.raws.map(r => placeKey(r.name))])], at = (keysOf, m = new Map()) => { for (const e of from) for (const k of keysOf(e)) (m.get(k) || m.set(k, []).get(k)).push(e); return m; };
  const keys = [e => [(e.raws[0].kind === 'ii' ? '#i' : '#') + (apOf(e) || '?' + e.id)], e => places(e).map(p => p + '|' + Math.abs(e.g)), places].map(key => [key, at(key)]);
  for (const c of list) if (c.io !== 'move' && c.g < 0 && !c.of) {
    const {kind, name, free} = c.raws[0], fits = (e, i) => (i ? before(e, c) : e.date <= c.date) && e.raws.some(r => r.kind === kind && (r.month || near(r.name, name))) && kept(e, e.back) >= -c.g && !(kind !== 'biz' && !e.raws[0].free !== !free) && !clash(e, c, true);
    // 카드로 낸 돈만 물린 것은 계산서 없이 산 것부터 찾는다. 계산서를 받은 것을 물렸으면 물린 계산서가 따로 온다
    // 확인하신 취소는 확인하신 거래에서만 찾는다. 확인 전인 것은 부가세를 빼지 않아, 그것을 물린 것으로 보면 뺀 부가세를 도로 더하지 못한다
    const known = e => c.raws[0].doubt || !e.raws.every(r => r.doubt);
    for (const [i, [key, m]] of keys.entries()) for (const own of [true, false]) c.of ??= closest([...new Set(key(c).flatMap(k => m.get(k) || []))], e => known(e) && (e.raws[0].kind === kind) === own && fits(e, i), c);
    if (c.of) (c.of.back ||= []).push({date: c.date, g: -c.g});
  }
  return list;
}

/* 읽은 줄에서. → list: 거래(날짜순), bank와 slips: 아직 거래로 세우지 않은 통장 줄과 매출 줄, bizMonths: 사업용 카드 자료가 온 달. 갈래가 더한 줄(part, 종이 영수증)은 그달의 카드 자료가 다 왔다는 뜻이 아니다 */
function papers(raws) {
  const kinds = index(raws, r => r.kind), by = k => (kinds.get(k) || []).map(r => [r.date + r.time + r.id, r]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(x => x[1]);
  // 「신한체크카드」라고만 적힌 줄은 메모에 있는 가게 이름으로 본다
  const bank = by('bank').map(b => (b.memo && /^\S{0,8}(?:체크|직불)카드(?:결제|승인|출금)?$/.test(b.name.trim()) ? {...b, name: b.memo, memo: b.name} : b));
  const biz = by('biz'), bills = undone(by('ii').map(bought)), spends = undone([...bills, ...spending(biz, bills, bank)]);
  return {list: [...undone(by('io').map(sold)), ...spends], bank, slips: ['cash', 'card'].flatMap(k => by(k).filter(r => r.g)), bizMonths: new Set(biz.filter(r => !r.cash && !r.part).map(r => r.date.slice(0, 7)))};
}
/* 파일이 아닌 데서 온 것. pays: 프리랜서에게 보낸 것, spends: 갈래가 더한 나간 돈(solio-tax-part.cjs), manual: 손으로 적은 것, mails: 메일로 온 결제. → list: 거래, tags: 이미 적은 지출에 붙인 메일 */
function extras({list: docs, bizMonths}, {pays, spends = [], manual, mails}) {
  const list = [], tags = new Map();
  for (const p of pays) { const rate = wage(p.pay, p.date, p.keep).all || p.keep !== 'care' ? wageWord(p.date, p.keep) : ''; list.push(entry({id: 'pay:' + p.id, kind: 'pay', date: p.date, name: p.name, g: p.pay}, {io: 'out', cat: '외주', name: p.work ? `${p.name} ${p.work}` : p.name, why: rate, rate, got: p.send, pay: true, who: p.name, raws: []})); }
  // 통장에서 나간 금액(got)을 알면 프리랜서의 보수처럼 그 출금과 한 건으로 합친다
  for (const {id, date, name, g, got, who, ...more} of spends) list.push(entry({id: `${more.part}:${id}`, kind: 'part', date, name, g}, {io: 'out', why: '', ...more, ...(got ? {got, pay: true, who: who || name} : {}), raws: []}));
  for (const m of manual) list.push(entry({id: 'my:' + m.id, kind: 'my', date: m.date, name: m.name, g: m.g}, {io: m.io, cat: m.io === 'in' ? '매출' : '그 밖에', vat: m.io === 'in' ? inVat(m.g) : 0, mine: true, raws: [], ...(m.io === 'out' ? {why: '영수증 없음'} : {})}));
  // 메일로 온 결제는 카드 자료가 오기 전까지만 혼자 선다. 카드로 낸 것은 금액과 날짜로 맞추고, 세금계산서나 현금영수증을 받은 지출은 이름까지 닿아야 같은 결제로 본다
  const paid = mails.length ? index(docs.filter(e => e.io === 'out' && !e.raws[0].month), e => e.g) : null;
  for (const m of mails) {
    const far = x => Math.abs(gap(x.date, m.date)), e = (paid.get(m.g) || []).filter(x => far(x) <= 4 && !tags.has(x) && (x.raws.some(r => r.kind === 'biz' && !r.cash) || near(calledOf(x), m.name))).sort((a, b) => far(a) - far(b))[0], raw = {...m, kind: 'mail'};
    if (e) tags.set(e, raw); else if (!bizMonths.has(m.date.slice(0, 7))) list.push(entry(raw, {io: 'out', cat: catOf(m.name) || '소프트웨어', why: '카드 자료 전'}));
  }
  return {list, tags};
}
module.exports = {papers, extras, UNSEEN, entry, inVat, mixedIn, before, closest, apOf, kept, amountsOf, byAmounts, owes, seats, byNear};
