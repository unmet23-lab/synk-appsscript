'use strict';
// 솔리오 장부에 들어온 자료가 언제까지의 것인가(2026-12-25). 달이 다 가기 전에 받은 파일에는 그 뒤의 거래가 없다. 다 센 것으로 보면 부가세도 종합소득세도 덜 신고하게 된다.
// 파일마다 적어 둔 받은 때(saved, 없으면 넣으신 때 at)와 담긴 달만 본다. 받은 뒤로 거래가 없었던 것이면 같은 기간을 다시 받아 넣으실 때 안다. 내용이 같아도 받은 때는 뒤로 간다.
const {dayOf, monthShift, monthEnd, billBy} = require('./solio-tax-days.cjs');
const {KINDS} = require('./solio-tax-read.cjs');

/* 매출이 들어 있을 수 있는 자료 / 장사하는 달이면 거래가 있을 만한 자료 / 다음 달 15일쯤에야 홈택스에 올라오는 자료 / 그달이 지난 뒤에도 다음 달 10일까지 더 끊는 자료 */
const SELLS = Object.freeze(['io', 'card', 'cash', 'bank']), OFTEN = Object.freeze(['card', 'biz', 'bank']), SLOW = Object.freeze(['card', 'biz']), BILLS = Object.freeze(['io', 'ii']);

/* 자료의 종류마다 달마다, 그달이 담긴 파일을 가장 늦게 받은 날 → Map(종류 → Map(달 → 날)). Map의 rows는 그 자료의 거래가 있는 달들이다(통장은 담긴 달 모두). 파일 목록이 그대로면 앞에서 센 것을 쓴다 */
const known = new WeakMap();
function reachOf(files) {
  let out = known.get(files); if (out) return out;
  known.set(files, out = new Map());
  for (const f of files) {
    if (!f.from || !f.to) continue;
    const day = dayOf(f.saved || f.at), kinds = f.kinds?.length ? f.kinds : [f.kind];
    for (const kind of kinds) {
      // 여러 자료가 한 파일에 들었으면 그 자료의 달만 본다
      const rows = (f.months || []).filter(m => m.kind === kind).map(m => m.month).sort(), own = kinds.length > 1 ? rows : [], end = own.at(-1) || f.to.slice(0, 7);
      let by = out.get(kind); if (!by) out.set(kind, by = Object.assign(new Map(), {rows: new Set()}));
      for (let m = own[0] || f.from.slice(0, 7); m <= end; m = monthShift(m, 1)) { if (!(by.get(m) >= day)) by.set(m, day); if (kind === 'bank' || !rows.length) by.rows.add(m); }
      for (const m of rows) by.rows.add(m);
    }
  }
  return out;
}
/* 그달의 자료 가운데 달이 다 가기 전에 받은 파일뿐인 것. 마지막 날에 받은 것은 남은 것이 몇 시간뿐이라 다 온 것으로 본다 → {kinds, day: 그 가운데 가장 늦게 받은 날, all: 그달의 자료가 모두 그런가}. 없으면 null. only: 볼 종류 */
function cutIn(files, month, only = KINDS) {
  const on = only.map(kind => [kind, reachOf(files).get(kind)?.get(month)]).filter(([, d]) => d), cut = on.filter(([, d]) => d < monthEnd(month));
  return cut.length ? {kinds: cut.map(([k]) => k), day: cut.map(([, d]) => d).sort().at(-1), all: cut.length === on.length} : null;
}
/* 다 지난 기간(p)의 장부에서 빠진 것. months: 파일에 거래가 있는 달들. 아직 지나지 않은 기간이거나 빠진 것이 없으면 null이다
     late   기간이 다 가기 전에 받은 것이 마지막인 자료. {kinds, day: 그 가운데 가장 늦게 받은 날, all: 이 기간의 자료가 모두 그런가}. 그 뒤의 거래는 장부에 없다
     torn   달이 다 가기 전에 받은 파일뿐인 달. [{months, kinds}]       thin  앞의 두 달에는 거래가 있던 자료가 통째로 없는 달. [{months, kinds}]
     bills  세금계산서를 더 끊을 수 있는 날(다음 달 10일)이 지나기 전에 받은 달. [{months, kinds}]. 월말 날짜로 뒤늦게 온 것이 없을 수 있다. until은 마지막 달의 그날이 아직 지나지 않았으면 그날이다
     empty  첫 자료 뒤로 어느 파일에도 거래가 없는 달들. 쉬신 달일 수 있다      before  첫 자료보다 앞의 달들. 문을 열기 전일 수 있다
     wait   빠진 카드 자료가 아직 홈택스에 올라오지 않았으면 올라올 날. 그 전에는 받으셔도 없다
     sure   빠진 것이 있다고 보아도 되는가. 쉬셨거나 열기 전일 수 있는 달만 비었거나, 쓰신 카드의 달이나 뒤늦은 세금계산서뿐이면 거짓이다 */
function gapsIn(b, p, months) {
  if (b.today <= p.to) return null;
  const from = p.from.slice(0, 7), to = p.to.slice(0, 7), born = b.shop?.born || '', reach = reachOf(b.data.files), all = [], late = [], torn = new Map(), thin = new Map(), bills = new Map(); let n = 0;
  for (let m = born.length === 7 && born > from ? born : from; m <= to; m = monthShift(m, 1)) all.push(m);
  // 파일을 하나도 넣지 않으신 기간이면 손으로 적으신 거래가 있는 달을 자료가 온 달로 본다
  const have = all.some(m => months.has(m)) ? months : new Set(b.book.within(p).map(e => e.date.slice(0, 7))), first = all.find(m => have.has(m)) || '9999', none = all.filter(m => !have.has(m)), empty = none.filter(m => m > first), before = none.filter(m => m < first);
  const put = (map, kind, list) => { if (list.length) { const k = list.join(), x = map.get(k); if (x) x.kinds.push(kind); else map.set(k, {months: list, kinds: [kind]}); } };
  for (const kind of KINDS) {
    const by = reach.get(kind), on = all.filter(m => by?.has(m)); if (!on.length) continue; n++;
    // 기간이 다 가기 전에 받은 자료의 마지막 달부터는 late가 말한다
    const last = on.map(m => by.get(m)).sort().at(-1), end = last <= p.to ? on.at(-1) : '9999'; if (last <= p.to) late.push([kind, last]);
    put(torn, kind, on.filter(m => m < end && by.get(m) < monthEnd(m)));
    if (BILLS.includes(kind)) put(bills, kind, on.filter(m => m < end && by.get(m) >= monthEnd(m) && by.get(m) <= billBy(m)));
    if (OFTEN.includes(kind)) put(thin, kind, all.filter(m => { let k = m; while (k > on[0] && !by.has(k)) k = monthShift(k, -1); return m > on[0] && m < end && !by.has(m) && have.has(m) && by.rows.has(k) && by.rows.has(monthShift(k, -1)); }));
  }
  const open = monthShift(to, 1) + '-15', holes = [...torn.values(), ...thin.values()], wait = b.today < open && SLOW.some(k => late.some(([x]) => x === k) || holes.some(x => x.kinds.includes(k) && x.months.includes(to))) ? open : '', sure = late.length > 0 || torn.size > 0 || [...thin.values()].some(x => x.kinds.some(k => SELLS.includes(k))) || (n > 0 && empty.includes(to));
  const told = [...bills.values()], until = b.today <= billBy(to) && told.some(x => x.months.includes(to)) ? billBy(to) : '';
  return sure || none.length || holes.length || told.length ? {late: late.length ? {kinds: late.map(([k]) => k), day: late.map(([, d]) => d).sort().at(-1), all: late.length === n} : null, torn: [...torn.values()], thin: [...thin.values()], bills: told, until, empty, before, wait, sure} : null;
}

module.exports = {SELLS, reachOf, cutIn, gapsIn};
