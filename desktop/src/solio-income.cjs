'use strict';
// 솔리오 종합소득세(2026-12-24): 장부에 붙는 갈래(접점: solio-tax-part.cjs, 화면: renderer/solio-income.mjs). 한 해에 번 돈으로 다음 해 5월에 낼 소득세와 개인지방소득세를 미리 세고, 신고서에 옮겨 적을 숫자를 준비한다.
// 세법의 셈은 solio-income-tax.cjs, 장부에서 뽑는 숫자는 solio-income-books.cjs가 맡고, 여기서는 적어 주신 것을 쥐고 화면에 줄 답을 짓는다. 신고와 납부는 사장님이 하신다. 법인은 법인세를 내므로 세우지 않는다.
//
// 적어 두는 것(kit.set): p<해> 가족, s<해> 노란우산과 연금, m<해> 다른 소득과 낸 세금(guess: 중간예납을 냈다고만 하셔서 prepay가 예상 금액인 것), trade 업종, rate<해> 단순경비율(0.1% 단위), off<해> 감면 비율, rest<해> 장사를 쉰 달, ack 확인하신 금액, filed<해> 신고하신 것. 물음의 답은 things의 ask다
// 신고하셨는지와 중간예납을 얼마 내셨는지는 여기 한 자리에만 적는다. 한 해 세금 달력(solio-year.cjs)은 snap의 years로 읽고, 적을 때도 여기의 filed와 paid를 부른다
const X = require('./solio-income-tax.cjs');
const {CELLS, step, monthsOf, tradedIn, booksOf, incomeIn, goodsIn} = require('./solio-income-books.cjs');
const {gap, shift, monthShift, nextOpen, monthsPast} = require('./solio-tax-days.cjs');
const P = require('./solio-tax-pack.cjs');
const T = require('./solio-tax-takes.cjs');

const YEAR = {ok: v => typeof v === 'string' && /^20\d\d$/.test(v), eg: '2026'}, NUM = max => ({ok: v => Number.isInteger(v) && v >= 0 && v <= max, eg: 1}), MAYBE = T.may(T.WON), SIGNED = T.may(T.INT);
/* 신고 기한(제70조): 다음 해 5월 31일. 성실신고확인을 받는 가게는 6월 30일이다(제70조의2) */
const dueOf = (year, check) => nextOpen(`${step(year, 1)}-${check ? '06-30' : '05-31'}`);
/* 기한이 지난 뒤에 지난해를 먼저 보이는 날 수와, 한 번에 여쭙는 수 */
const LATE = 30, ASK_MAX = 12;
/* 물음의 갈래마다 고르실 답과, 세금이 줄어드는 쪽. ins: 보험료, loan: 대출 이자, gear: 큰 장비, pre: 11월에 낸 국세, lease: 세금계산서 없이 낸 월세의 건물주가 간이과세자인가(easy)
   앞선 해에 산 장비(old)는 그때 어떻게 신고하셨는지를 여쭙는다. 나눠 넣고 계시면 올해 몫이 남아 있다 */
const ANSWERS = Object.freeze({ins: ['shop', 'mine'], loan: ['shop', 'mine'], gear: ['once', 'spread'], pre: ['pre', 'other'], lease: ['easy', 'real']}), GOOD = Object.freeze({ins: 'shop', loan: 'shop', gear: 'once', pre: 'pre', lease: 'easy'}), goodOf = q => (q.old ? 'spread' : GOOD[q.kind]);

/* 연초에 있던 상품. 적어 주시지 않으면 지난해 말에 남았다고 적으신 것이고, 지난해에 산 것보다 많이 적으셨으면 그때 비용에서 뺀 만큼만 잇는다 */
function openingOf(b, year) {
  const s = b.set || {}, last = step(year, -1), {opening} = s['m' + year] || {}, {stock = 0} = s['m' + last] || {};
  return opening ?? (stock ? Math.min(Math.max(0, goodsIn(b, last) + openingOf(b, last)), stock) : 0);
}
/* 적어 주신 것. before: 지난해에 적으신 가족. 아이의 나이와 가족의 소득은 해마다 달라져, 그대로 쓰지 않고 적는 칸에 미리 채워 드린다 */
function toldIn(b, year) {
  const s = b.set || {};
  return {people: s['p' + year] || null, before: s['p' + step(year, -1)] || null, save: s['s' + year] || {}, more: s['m' + year] || {}, opening: openingOf(b, year), trade: s.trade || '', rate: s['rate' + year] || 0, relief: s['off' + year] || 0, fewer: s['fewer' + year] || 0, rest: s['rest' + year] || [], filed: s['filed' + year] || null};
}
/* 고르신 답: 물음의 열쇠 → 답. 종이 영수증으로 적은 장비의 카드 내역이 나중에 오면 같은 거래의 열쇠가 바뀐다. 열쇠를 잃은 답은 그 무렵 같은 금액의 거래로 하나씩 잇는다. 잇지 않으면 답하신 것을 다시 여쭙고 예상도 되돌아간다 */
const heard = new WeakMap(), kindOf = id => id.slice(0, id.indexOf(':')), rowOf = id => id.slice(id.indexOf(':') + 1), holds = (e, id) => e.id === id || e.raws.some(r => r.id === id);
function picksIn(b) {
  let m = heard.get(b); if (m) return m;
  const list = b.things?.ask || [], lone = list.filter(x => x.g), took = new Set(); heard.set(b, m = new Map(list.map(x => [x.id, x.v])));
  const here = lone.length ? new Set(b.entries.flatMap(e => [e.id, ...e.raws.map(r => r.id)])) : null;
  for (const x of lone) if (!here.has(rowOf(x.id))) {
    const kind = kindOf(x.id), e = b.entries.filter(e => e.g === x.g && !took.has(e.id) && Math.abs(gap(e.date, x.date)) <= 7).sort((p, q) => Math.abs(gap(p.date, x.date)) - Math.abs(gap(q.date, x.date)))[0]; if (!e) continue;
    took.add(e.id); if (![e.id, ...e.raws.map(r => r.id)].some(id => m.has(`${kind}:${id}`))) m.set(`${kind}:${e.id}`, x.v);
  }
  return m;
}
/* 신고하셨다고 적으신 지난해. 금액을 고치거나 신고 전으로 돌리실 수 있게 그해가 가기 전까지 보인다. guess: 금액은 적지 않으셔서 예상으로 적어 둔 것 */
const lastIn = b => { const year = step(b.today.slice(0, 4), -1), f = toldIn(b, year).filed; return f ? {year, on: f.on, a: f.a, b: f.b, ...(f.guess ? {guess: true} : {})} : null; };

/* 한 해의 셈 전부. 같은 장부면 앞에서 센 것을 쓴다. 장사하지 않은 해면 null */
const made = new WeakMap();
function reckon(b, year) {
  let had = made.get(b); if (!had) made.set(b, had = new Map()); if (had.has(year)) return had.get(year);
  const v = work(b, year); had.set(year, v); return v;
}
function work(b, year) {
  const told = toldIn(b, year), {more, save, rest, people} = told; if (!monthsOf(b, year, rest).all.length || !tradedIn(b, year)) return null;
  const ahead = midIn(b, year), picks = picksIn(b), {held = 0} = more, open = (pick, {side = '', mid = ahead} = {}) => booksOf(b, year, pick, {held, stock: more.stock || 0, opening: told.opening, rest, side}, mid ? [mid.g, ...mid.or] : []), books = open(picks);
  // 지난해에 번 돈이 문턱을 정한다. 올해 문을 여셨으면 지난해에 번 돈이 없다
  const last = toldIn(b, step(year, -1)), fresh = (b.shop.born || '').slice(0, 4) === year, known = fresh ? 0 : incomeIn(b, step(year, -1), {rest: last.rest, held: last.more.held}), past = fresh ? 0 : more.past ?? known;
  const duty = X.dutyOf({trade: told.trade, income: books.full.income, sure: books.now.income, past, fresh}), due = dueOf(year, duty.check), over = told.filed ? 0 : gap(due, b.today);
  // 기한이 지났으면 오늘 신고하고 내실 때의 가산세를 더한다. 기한 뒤의 신고에는 감면이 없다(조세특례제한법 제128조 제2항). 신고하실 때까지 몇 달이 지나도 그렇다
  const late = over > 0 ? {days: over, months: monthsPast(due, b.today), double: duty.books !== 'easy', check: duty.check, income: books.full.income} : null;
  // 11월에 내실 중간예납은 5월에 낼 세금에서 미리 뺀다. 기한이 지나도록 통장에 보이지 않고 적어 주시지도 않았으면 빼지 않는다. 냈다고만 하셨으면 예상 금액을 빼 두고, 통장에서 실제로 내신 금액을 찾으면 그것으로 센다
  const coming = (k, m = ahead) => (more.prepay === undefined && !k.prepay && m && b.today <= m.date ? m.g : 0), midOf = (k, m = ahead) => (more.guess ? k.prepay || (m?.g ?? more.prepay) : more.prepay ?? (k.prepay || coming(k, m)));
  // 지난해에 번 돈이 4,800만 원에 못 미치거나 올해 문을 연 가게에는 증빙 가산세와 장부 가산세가 없다(제81조의5, 제81조의6). 모르면 있는 것으로 센다
  const fineOf = k => (duty.small === true ? 0 : X.bareFine(k.noSlip.g)), cutA = Math.floor(held * 10 / 11), noYellow = X.TRADES[told.trade]?.yellow === false;
  const base = {people, kids: people?.kids || 0, born: X.bornOn(year) ? people?.born || 0 : 0, yellow: noYellow ? 0 : save.yellow || 0, saving: save.saving || 0, irp: save.irp || 0, loss: more.loss || 0, salary: more.salary ?? null, earned: more.earned ?? null, relief: late ? 0 : told.relief, fewer: told.fewer, held: {a: cutA, b: held - cutA}, late};
  /* k: 장부에서 뽑은 숫자, x: 그 가운데 지금까지의 것(now)이나 한 해로 늘린 것(full) */
  const tax = (k, x, o) => X.incomeTax({...base, profit: x.profit, pension: x.pension, penalty: fineOf(k), mid: midOf(k), ...o});
  // 단순경비율: 장부 없이 수입에 비율을 곱해 비용으로 본다. 쓸 수 있는 가게이고 그쪽이 적으면 그 금액으로 보인다
  const rated = (k, o) => tax(k, k.full, {profit: Math.floor(k.full.income * (1000 - told.rate) / 1000), penalty: 0, guessed: true, bookless: duty.small !== true, ...o});
  const full = tax(books, books.full), now = tax(books, books.now), guess = told.rate && duty.simple !== false ? rated(books) : null, either = !!guess && duty.simple === true, byRate = either && guess.due < full.due, best = byRate ? guess : full;
  // 기한 안에 신고하셨을 때의 금액. 기한이 지나 「신고했어요」를 누르시는 분은 대개 제때 신고하고 누르기를 잊으신 분이라 이 금액으로 적는다
  const timely = late ? (byRate ? rated : (k, o) => tax(k, k.full, o))(books, {relief: told.relief, late: null}) : best;
  /* 다음 해 중간예납의 기준이 되는 세금 {basis, or}. 아직 답하지 않으신 장비는 이 해의 세금이 적은 쪽으로 센다. 많은 쪽으로 세면, 답하신 뒤에 11월에 먼저 낼 돈이 줄어 그만큼 5월에 낼 돈이 오른다. 장부에서 여쭌 지출은 답하시기 전까지 비용으로 세지 않는다. 모르는 출금이 많은 가게에 11월에 낼 돈을 크게 적게 말하지 않으려는 것이고, 답하시면 11월에 낼 돈이 준 만큼만 5월로 옮겨 간다.
     or: 여쭌 것(장비와 장부의 물음)을 모두 세금이 적은 쪽으로, 또는 모두 많은 쪽으로 답하셨을 때의 세금. basisOf(over): 장비의 답 몇을 over(물음의 열쇠 → 답)로 바꿔 볼 때 */
  const gears = books.asks.filter(q => q.kind === 'gear'), basisWith = (said, side) => { const k = open(new Map([...picks, ...gears.map(q => [q.id, said(q)])]), {side}), o = {relief: told.relief, late: null}, a = tax(k, k.full, o), g = either ? rated(k, o) : null; return (g && g.due < a.due ? g : a).basis; };
  const basisOf = over => (gears.length ? basisWith(q => (over?.has(q.id) ? over.get(q.id) : q.v) || goodOf(q)) : timely.basis);
  let next = null; const nextOf = () => (next ??= {basis: basisOf(), or: gears.length || books.asked ? [basisWith(goodOf, 'low'), basisWith(q => ANSWERS.gear.find(v => v !== goodOf(q)), 'high')] : []});
  /* 장부와 단순경비율 가운데 적은 쪽. 무엇을 적거나 고르시면 어느 쪽이 적은지도 바뀔 수 있어, 달라질 금액은 늘 이것으로 견준다 */
  const lowest = (k, o) => Math.min(tax(k, k.full, o).due, either ? rated(k, o).due : Infinity), less = g => Math.max(0, best.due - Math.min(tax(books, books.full, {profit: books.full.profit - g}).due, either ? guess.due : Infinity));
  /* 여쭐 것. 단순경비율이 더 적은 가게에는, 모두 줄어드는 쪽으로 답하셔도 장부가 더 적어지지 않으면 비용을 여쭙지 않는다. 이미 고르신 것도 줄어드는 쪽으로 바꿔 견준다. 잘못 고르신 것을 다시 고치실 수 있어야 한다.
     증빙 가산세가 없는 작은 가게에는 건물주를 여쭙지 않는다 */
  const able = () => {
    let costs = !byRate; if (!costs) { const all = new Map(picks); for (const q of books.asks) all.set(q.id, goodOf(q)); const k = open(all); costs = tax(k, k.full).due < rated(k).due; }
    return books.asks.filter(q => q.g > 0 && (q.kind === 'pre' ? more.prepay === undefined || more.guess : costs && !(q.kind === 'lease' && duty.small === true)));
  };
  /* 큰 것부터 열둘씩 보인다. 선 차례는 답하셔도 바뀌지 않는다. from: 넘겨 보신 자리. 없으면(null) 아직 고르지 않으신 것이 있는 첫 쪽이다 */
  const askAll = from => {
    const all = able().sort((x, y) => y.g - x.g || (x.id < y.id ? -1 : 1)), first = Math.max(0, all.findIndex(q => !q.v)), at = from !== null && from < all.length ? from : first - first % ASK_MAX, dueWith = (q, v) => { const m = q.old ? midIn(b, year, new Map([[q.id, v]])) : ahead, k = open(new Map(picks).set(q.id, v), {mid: m}); return lowest(k, {mid: midOf(k, m)}); };
    // 고르시면 달라질 세금. 고르신 것은 고르기 전과 견준다. 지난해에 산 장비의 답은 11월에 낼 중간예납까지 바꾼다
    return {n: all.length, from: at, open: all.filter(q => !q.v).length, list: all.slice(at, at + ASK_MAX).map(q => ({...q, good: goodOf(q), save: Math.max(0, dueWith(q, q.kind === 'pre' ? 'other' : '') - dueWith(q, goodOf(q))), ...(q.kind === 'gear' && !q.old ? {wear: X.wearOf(q.g, q.date, year)} : {})}))};
  };
  const pages = new Map(), asks = (from = null) => { if (!pages.has(from)) pages.set(from, askAll(from)); return pages.get(from); }, one = Math.max(0, best.due - lowest(books, {people: {...(people || {}), kin: (people?.kin || 0) + 1}}));
  return {year, told, books, nextOf, basisOf, months: books.months, duty, past, fresh, known: known !== null, coming: coming(books), fine: fineOf(books), full, now, guess, byRate, best, timely, able, asks, less, one, due, late, noYellow};
}

/* 지금 볼 해. 해가 바뀌면 신고하실 때까지 지난해를 보이고, 신고하셨거나 기한에서 한 달이 지나면 올해를 보인다 */
function yearOn(b) {
  const now = b.today.slice(0, 4), last = step(now, -1), r = toldIn(b, last).filed ? null : reckon(b, last);
  return r && b.today <= shift(r.due, LATE) ? last : now;
}

/* ── 중간예납(제65조) ── */
/* 그 해 11월에 낼 금액. 지난해 세금의 절반이고, 지난해에 문을 열지 않았거나 중간예납이 없는 일이면 없다. 지난해를 신고하셨으면 그때 적으신 금액으로 세고, 신고하셨는지 모르면 제때 신고하신 것으로 보아 늦은 신고의 가산세를 넣지 않는다. 신고하지 않으셨으면 고지서도 오지 않는다. sure: 신고하신 금액을 적어 주셨는가. 모르면 null.
   or: 지난해의 물음에 어떻게 답하셨는지에 따라 갈릴 두 끝의 금액. 통장의 「국세」가 그 사이의 금액이어도 중간예납으로 본다. 물음에 하나 답하셨다고, 이미 내신 세금이 모르는 돈으로 돌아가지 않게 한다. over: 지난해에 산 장비의 답을 바꿔 볼 때 */
const noMid = b => X.TRADES[b.set?.trade]?.mid === false;
function midIn(b, year, over = null) {
  const last = step(year, -1), born = b.shop.born || ''; if (born && born.slice(0, 4) >= year || noMid(b)) return null;
  const {filed} = toldIn(b, last), r = filed ? null : reckon(b, last); if (!filed && !r) return null;
  return {year, date: nextOpen(year + '-11-30'), g: X.prepayOf(filed ? midFor(b, last, filed) + filed.a : over ? r.basisOf(over) : r.nextOf().basis), or: r ? r.nextOf().or.map(X.prepayOf) : [], sure: !!filed && !filed.guess && !paidIn(b, last).guess};
}
/* 신고하신 해의 중간예납. 신고서의 금액을 적어 주셨으면 지금 아는 금액이라, 나중에 고치시면 따라간다. 예상으로 적어 둔 신고는 그 예상에서 뺀 금액이다 */
function midFor(b, year, f) { const p = f.guess ? null : paidIn(b, year); return (p?.done ? p.g : f.mid) || 0; }
/* 그해의 중간예납으로 이미 내신 것. 적어 주셨으면 그 금액, 아니면 통장에서 찾은 금액이다. 올해 거래를 아직 넣지 않으셨어도 적으신 것은 남고, 0원이라고 적으셨으면 낼 것이 없었던 것이다. guess: 냈다고만 하셨고 통장에서도 찾지 못해 예상 금액인 것 */
function paidIn(b, year) {
  const {prepay, guess} = toldIn(b, year).more; if (prepay !== undefined && !guess) return {g: prepay, done: true};
  const m = midIn(b, year), found = (reckon(b, year)?.books || booksOf(b, year, picksIn(b), {}, m ? [m.g, ...m.or] : [])).prepay;
  return {g: found || (guess ? m?.g ?? prepay : 0), done: !!guess || found > 0, ...(guess && !found ? {guess: true} : {})};
}

/* ── 한 해 세금 달력에 줄 것 ── */
/* 해마다의 세금 {2026: {due, local, all, mid, careful, filed}}. due와 local은 5월에 낼 소득세와 개인지방소득세(돌려받을 것이면 음수), all은 다음 해 중간예납의 기준(중간예납이 없는 일이면 0), mid는 이미 뺀 그해의 중간예납, careful은 기한이 6월인가.
   filed: 신고하셨는가. guess: 신고하신 금액을 몰라 예상으로 적어 둔 것. timely: 기한이 지난 해에만, 제때 신고하고 내셨을 때의 금액 {due, local}. due와 local에는 가산세가 들어 있어, 5월에 내신 돈은 이것과 견줘야 한다 */
function yearsOf(b) {
  const now = b.today.slice(0, 4), out = {};
  for (const year of [step(now, -2), step(now, -1), now]) {
    const f = toldIn(b, year).filed, r = reckon(b, year); if (!f && !r) continue; const mid = f ? midFor(b, year, f) : r.best.mid;
    out[year] = {due: f ? f.a : r.best.dueA, local: f ? f.b : r.best.dueB, all: noMid(b) ? 0 : f ? Math.max(0, mid + f.a) : r.nextOf().basis, mid, careful: !!r?.duty.check, filed: !!f, ...(f?.guess ? {guess: true} : {}), ...(!f && r.late ? {timely: {due: r.timely.dueA, local: r.timely.dueB}} : {})};
  }
  return out;
}

/* 해마다 11월의 중간예납 {2026: {g, date, sure, paid, done}}. g는 낼 금액(지난해를 몰라 못 세면 null), paid는 이미 내신 금액, done은 내셨거나 낼 것이 없는가. 그해 거래를 아직 넣지 않으셨어도 적으신 것은 남는다. none: 중간예납이 없는 일이라 낼 것이 없다. 달력이 앞 해의 세금으로 다시 세우지 않게 다음 해의 것까지 적는다 */
function midsOf(b) {
  const now = b.today.slice(0, 4), out = {};
  if (noMid(b)) { for (const year of [step(now, -1), now, step(now, 1)]) out[year] = {g: 0, date: nextOpen(year + '-11-30'), sure: true, paid: year > now ? 0 : paidIn(b, year).g, done: true, none: true}; return out; }
  for (const year of [step(now, -1), now]) { const m = midIn(b, year), p = paidIn(b, year); if (m || p.done) out[year] = {g: m ? m.g : null, date: m ? m.date : nextOpen(year + '-11-30'), sure: !!m?.sure, paid: p.g, done: p.done, ...(p.guess ? {guess: true} : {})}; }
  return out;
}

/* ── 신고서의 칸 ── */
/* 부표 「총수입금액 및 필요경비명세서」와 본표 「간편장부소득금액계산서」의 칸 차례. 지금까지의 장부로만 적고, 늘려 본 금액은 적지 않는다 */
function formOf(r) {
  const {cost, now, goods, opening, kept} = r.books, rows = [['매출액', now.sales], ['기타 수입', now.other], ['수입금액 합계', now.income, true]];
  if (kept || opening) rows.push(['기초재고액', opening], ['당기 상품매입액', goods], ['기말재고액', kept], ['매출원가', cost.goods, true]); else rows.push(['당기 상품매입액', goods]);
  for (const [k, name] of CELLS) if (k !== 'goods' && Math.round(cost[k])) rows.push([name, Math.round(cost[k])]);
  rows.push(['필요경비 합계', now.cost, true], [now.profit < 0 ? '결손금' : '소득금액', Math.abs(now.profit), true]);
  return {rows};
}

/* ── 화면에 줄 판 ── */
function snapOf(b, kit, a) {
  if (b.shop.corp || !b.entries.length) return null;
  const {today} = b, now = today.slice(0, 4), year = yearOn(b), r = reckon(b, year), turned = kit?.hold(a).asks, years = yearsOf(b), mids = midsOf(b), last = lastIn(b), nov = midIn(b, now), pre = nov?.g && today >= now + '-11-01' && today <= nov.date && !paidIn(b, now).done ? {...nov, days: gap(today, nov.date)} : null;
  // 지난해를 신고하셨는지 아직 모르는데 이미 올해를 보일 때. 신고하신 금액을 적어 주시면 올해의 중간예납이 정확해진다
  const open = !last && year === now && reckon(b, step(now, -1)) ? step(now, -1) : '';
  if (!r) return last || pre || Object.keys(years).length || Object.values(mids).some(m => m.done && !m.none) ? {on: false, year, trade: b.set.trade || '', last, open, pre, years, mids} : null;
  const {told, books, months, duty, full, best, guess, late} = r, {more} = told, here = year === now, start = `${step(year, 1)}-05-01`, stage = today > r.due ? 'late' : today >= start ? 'file' : 'plan', asks = r.asks(turned?.year === year ? turned.from : null);
  // 자료가 온 달이 여섯이 넘거나, 해가 거의 다 갔을 때 알려 드린다. 확인하신 뒤에는 금액이 크게 달라졌을 때만 다시 알린다
  const ready = months.seen.length >= 6 || (months.seen.length >= 3 && (!here || today.slice(5) >= '10-01')) || (!months.miss.length && !here), ack = b.set.ack, moved = !ack || ack.year !== year || Math.abs(ack.due - best.due) >= Math.max(100000, Math.abs(ack.due) * .1);
  const wait = Math.max(0, (Number(r.due.slice(0, 4)) - Number(now)) * 12 + Number(r.due.slice(5, 7)) - Number(today.slice(5, 7))), first = X.firstPart(Math.max(0, best.dueA));
  return {
    on: true, year, here, stage, start, due: r.due, days: gap(today, r.due), show: stage === 'plan' && ready && moved, n: best.due, a: best.dueA, b: best.dueB, soFar: (r.byRate ? null : r.now.due), split: first < best.dueA && !late ? {first, rest: best.dueA - first, date: nextOpen(`${step(year, 1)}-${duty.check ? '08-31' : '07-31'}`)} : null,
    months: {all: months.all.length, seen: months.seen.length, miss: months.miss, left: months.left.length, part: months.part}, grown: books.grown, each: best.due > 0 && wait > 0 ? Math.ceil(best.due / wait / 10000) * 10000 : 0, wait,
    so: {income: books.now.income, cost: books.now.cost}, sums: {sales: books.full.sales, salesN: books.salesN, aid: books.aid, credit: books.credit, held: books.held, income: books.full.income, cost: books.full.cost, costN: books.costN, profit: books.full.profit},
    calc: {profit: best.profit, used: best.used, total: best.total, cut: best.cut, base: best.base, pay: best.pay, all: best.all, pct: best.pct, gross: best.gross, lift: best.lift, spared: best.spared, off: best.off, decided: best.decided, fines: best.fines, local: localOf(best), paid: best.heldA + best.heldB + (r.coming ? 0 : best.mid), coming: r.coming, midGuess: more.guess && !books.prepay ? best.mid : 0, job: best.job, cap: r.noYellow ? 0 : best.cap, lost: best.lost, tight: best.tight, rough: best.rough, young: !best.job && X.youngIrp(year, told.save.irp, best.total)}, cuts: best.cuts, credits: best.credits,
    byRate: r.byRate, rate: told.rate, guess: guess ? guess.due : null, book: full.due, simple: duty.simple, books: duty.books, check: duty.check, trade: told.trade, relief: told.relief, fewer: told.fewer, late: late ? {days: late.days, months: late.months, relief: told.relief > 0, slowed: best.slowed} : null, past: r.past, asksPast: !r.fresh && !r.known,
    left: {n: books.left.n, g: books.left.g, save: r.less(books.left.g)}, unseen: books.unseen, bare: {n: books.noSlip.n, g: books.noSlip.g, fine: r.byRate ? 0 : r.fine, small: duty.small}, rent: r.byRate || duty.small === true ? 0 : books.rent.n, treat: {over: r.byRate ? 0 : books.treat.over, bare: r.byRate ? 0 : books.treat.bare},
    // pres: 11월에 낸 「국세」가 중간예납이었는지 여쭌 것 전부. 한 해 세금 달력이 읽는다. 지금 펼치신 쪽(asks)에 없다고 낸 것이 사라지지 않게 한다
    pres: r.able().filter(q => q.kind === 'pre').map(({date, g, v}) => ({date, g, v})),
    asks: asks.list, asksOpen: asks.open, asksN: asks.n, asksFrom: asks.from, one: r.one, people: told.people, before: told.people ? null : told.before, limit: X.kinLimit(year), kidAge: X.kidAge(year), bornOn: X.bornOn(year), save: told.save, more: told.more, opening: told.opening, goods: books.goods, foundPrepay: books.prepay, born: b.shop.born || '',
    rest: months.rest, form: stage === 'plan' ? null : formOf(r), last, open, pre, years, mids,
  };
}

/* 지방소득세는 10원 미만을 버리고 낸다. 표의 금액이 위에서 말한 금액과 끝자리까지 같게 한다 */
const localOf = r => Math.floor((r.local + r.localFine) / 10) * 10;

/* ── 세무사님께 드릴 엑셀 ── */
const ANSWER_KO = Object.freeze({shop: '가게 비용', mine: '개인 돈', once: '한 번에 비용', spread: '다섯 해에 나눠 비용', pre: '종합소득세 중간예납', other: '다른 세금', easy: '건물주가 간이과세자, 송금명세서를 함께 냄', real: '건물주가 일반과세자, 가산세를 더함'});
const UNSAID = Object.freeze({gear: '정하지 않아 다섯 해에 나눠 비용', pre: '정하지 않아 낸 세금에서 뺌', lease: '건물주가 간이과세자인지 몰라 가산세를 더함'}), sayOf = q => ANSWER_KO[q.v] || (q.old ? '산 해에 어떻게 넣었는지 몰라 올해 비용에 넣지 않음' : UNSAID[q.kind] || '정하지 않아 비용에서 뺌');
const TRADE_KO = Object.fromEntries(Object.entries(X.TRADES).map(([k, t]) => [k, t.name]));
function packOf(b, r) {
  const {year, told, books, months, best, full, byRate} = r, num = v => Math.round(v), dash = null, by = byRate ? '단순경비율로' : '장부로', last = (name, g, how) => [`${g < 0 ? '돌려받을' : name} 세금(${how} 계산한 예상 금액)`, Math.abs(g)];
  const calc = [['항목', '금액'], ['수입금액', books.now.income], ['필요경비', books.now.cost], ['장부로 본 소득금액', books.now.profit],
    ...(books.grown ? [['남은 달까지 늘려 본 수입금액', books.full.income], ['남은 달까지 늘려 본 필요경비', books.full.cost]] : []),
    ...(byRate ? [[`단순경비율 ${told.rate / 10}%로 본 소득금액`, best.biz]] : []), ...(best.used ? [['이월결손금', best.used]] : []), ...best.cuts.map(([k, g]) => ['소득공제, ' + k, g]), ['과세표준', best.base],
    ...(best.job ? [['직장의 과세표준', best.pay], ['직장까지 더한 과세표준', best.all]] : []), [best.job ? '가게 때문에 늘어난 산출세액' : '산출세액', best.gross], ...(best.lift ? [['최저한세로 더한 세금', best.lift]] : []),
    ...(best.spared ? [[`세액감면 ${told.relief}%`, best.spared]] : []), ...best.credits.map(([k, g]) => ['세액공제, ' + k, g]), ['결정세액', best.decided], ...best.fines, ['개인지방소득세', localOf(best)], ['거래처가 떼고 보낸 세금', best.heldA + best.heldB], [r.coming ? '11월에 낼 중간예납' : told.more.guess && !books.prepay ? '이미 낸 중간예납(예상 금액)' : '이미 낸 중간예납', best.mid],
    ...(byRate ? [last('낼', full.due, '장부로')] : []), last('낼', best.due, by)];
  const note = [['확인하실 것', dash], ['업종', TRADE_KO[told.trade] || '고르지 않음'], ['자료가 온 달', `${months.seen.length}개월`], ...(months.miss.length ? [['자료가 없는 달', months.miss.map(m => Number(m.slice(5)) + '월').join(', ')]] : []), ...(months.part.length ? [['자료가 다 오지 않은 달', months.part.map(x => `${Number(x.m.slice(5))}월(${Number(x.day.slice(8))}일에 받은 것까지)`).join(', ')]] : []),
    ...(books.aid ? [['기타 수입에 든 지원금', num(books.aid)]] : []), ...(books.credit ? [['기타 수입에 든 카드 매출 세액공제', num(books.credit)]] : []), ...(books.held ? [['기타 수입에 든, 거래처가 떼고 보낸 세금', num(books.held)]] : []), ...(books.now.pension ? [['비용이 아니라 소득공제로 넣은 국민연금', num(books.now.pension)]] : []),
    ...(books.left.n ? [[`아직 정하지 않아 비용에서 뺀 지출 ${books.left.n}건`, num(books.left.g)]] : []), ...(books.unseen.n ? [[`읽은 금액을 확인하기 전이라 비용에서 뺀 지출 ${books.unseen.n}건`, num(books.unseen.g)]] : []), ...(books.noSlip.n ? [[`카드 영수증이나 세금계산서가 없는 지출 ${books.noSlip.n}건`, num(books.noSlip.g)]] : []), ...(books.rent.n ? [[`건물주가 간이과세자인 월세 ${books.rent.n}건, 송금명세서를 함께 내야 하는 것`, num(books.rent.g)]] : []), ...(books.treat.bare ? [['증빙이 없어 비용에서 뺀 접대비', num(books.treat.bare)]] : []),
    ...r.able().map(q => [`${q.name}, ${sayOf(q)}`, num(q.g)])];
  const form = formOf(r).rows, sheets = [{name: '종합소득세 계산', head: 1, widths: [44, 18], bold: [calc.length - 1], rows: calc}, {name: '수입과 필요경비', head: 1, widths: [30, 18], bold: form.flatMap(([, , sum], i) => (sum ? [i + 1] : [])), rows: [['신고서 칸', '금액'], ...form.map(([k, g]) => [k, g])]},
    ...(books.gear.length ? [{name: '나눠 넣는 장비', head: 1, widths: [30, 14, 16, 18], rows: [['이름', '산 날', '산 값', `${year}년에 넣은 비용`], ...books.gear.map(x => [x.name, x.date, num(x.g), x.wear])]}] : []), {name: '확인하실 것', head: 1, widths: [58, 18], rows: note}];
  // 간편장부에도 이 계산과 같은 것만 비용으로 적는다. 재고와 나눠 넣은 비용은 신고서의 칸에서 더하고 뺀다
  return [[`종합소득세 계산_${year}.xlsx`, P.workbook(sheets)], [`간편장부_${year}.xlsx`, P.simpleBook(b.entries, year, b.kinds, books)]];
}

/* 가족 공제가 서로 맞는가. 맞지 않으면 까닭을 말한다. 화면의 칸이 먼저 막지만, 받는 자리에서도 본다 */
function peopleOff({spouse, kin, kids, old, disabled, born, lone}, year) {
  const all = 1 + (spouse === 1 ? 1 : 0) + kin;
  return kids > kin ? '자녀는 부양가족 수보다 많을 수 없습니다.' : born && !kin ? '새로 태어난 아이도 부양가족에 넣어 주세요.' : born && !X.bornOn(year) ? '출산과 입양 공제는 2026년에 태어나거나 입양한 아이까지입니다.' : old > all || disabled > all ? '70세 이상이신 분과 장애인이신 분은 함께 적으신 가족 수를 넘을 수 없습니다.'
    : lone === 'parent' && spouse ? '한부모 공제는 배우자가 없으셔야 받습니다.' : lone === 'parent' && !kin ? '한부모 공제는 부양하는 자녀가 있어야 받습니다.' : lone === 'wife' && !spouse && !kin ? '부녀자 공제는 배우자가 있거나 가족을 부양하셔야 받습니다.' : '';
}

const part = Object.freeze({
  key: 'income',
  takes: {
    people: {year: YEAR, spouse: NUM(2), kin: NUM(12), kids: NUM(12), old: NUM(14), disabled: NUM(14), born: NUM(3), lone: T.one('', 'parent', 'wife')},
    save: {year: YEAR, yellow: T.WON, saving: T.WON, irp: T.WON}, more: {year: YEAR, salary: MAYBE, earned: MAYBE, held: T.WON, prepay: MAYBE, loss: T.WON, past: MAYBE, stock: T.WON, opening: MAYBE},
    trade: {trade: T.one('', ...Object.keys(X.TRADES))}, rate: {year: YEAR, rate: NUM(999)}, relief: {year: YEAR, pct: {ok: v => X.OFFS.includes(v), eg: 50}}, fewer: {year: YEAR, n: NUM(20)}, pick: {year: YEAR, id: T.KEY, v: T.one(...Object.values(ANSWERS).flat())},
    turn: {year: YEAR, from: NUM(400)}, seen: {year: YEAR, due: T.INT}, rest: {year: YEAR, on: T.BOOL}, filed: {year: YEAR, a: SIGNED, b: SIGNED}, unfile: {year: YEAR}, paid: {year: YEAR, g: MAYBE}, pack: {year: YEAR},
  },
  acts(kit) {
    const dueAt = (a, year) => reckon(kit.book(a), year)?.best.due ?? 0;
    /* 적기 전과 뒤의 낼 돈을 견줘 얼마 줄었는지 함께 알린다 */
    const told = (a, year, work) => { const was = dueAt(a, year), undo = work(); return {undo, cut: was - dueAt(a, year)}; };
    return {
      people(a, {year, ...v}) { const off = peopleOff(v, year); if (off) throw kit.bad(off); return told(a, year, () => kit.set(a, 'p' + year, v)); },
      save: (a, {year, ...v}) => told(a, year, () => kit.set(a, 's' + year, v)),
      /* 중간예납을 냈다고만 하신 것은, 그 칸을 비워 두고 다른 것을 적으셔도 남는다 */
      more(a, {year, ...v}) { const {prepay, guess} = toldIn(kit.book(a), year).more; return told(a, year, () => kit.set(a, 'm' + year, guess && v.prepay === undefined ? {...v, prepay, guess} : v)); },
      trade: (a, {trade}) => ({undo: kit.set(a, 'trade', trade)}),
      rate: (a, {year, rate}) => told(a, year, () => kit.set(a, 'rate' + year, rate || undefined)),
      /* idle: 고르신 감면이 금액에 들지 않은 까닭. 기한이 지났거나(late), 직장의 근로소득금액을 모르거나(earned), 감면할 세금이 없다(none) */
      relief(a, {year, pct}) {
        const r = told(a, year, () => kit.set(a, 'off' + year, pct || undefined)), now = pct ? reckon(kit.book(a), year) : null;
        return !now || now.best.spared > 0 ? r : {...r, idle: now.late ? 'late' : now.best.lost ? 'earned' : 'none'};
      },
      fewer: (a, {year, n}) => told(a, year, () => kit.set(a, 'fewer' + year, n || undefined)),
      pick(a, {year, id, v}) {
        if (!ANSWERS[kindOf(id)]?.includes(v)) throw kit.bad('다시 골라 주세요.');
        // 거래 하나에 남는 답에는 그 거래의 날짜와 금액도 적어 둔다. 거래의 열쇠가 바뀌어도 그 답을 찾는다(picksIn)
        const e = ['gear', 'pre'].includes(kindOf(id)) && kit.book(a).entries.find(x => holds(x, rowOf(id)));
        return told(a, year, () => kit.put(a, 'ask', id, {v, ...(e ? {date: e.date, g: e.g} : {})}));
      },
      /* 여쭐 것을 넘겨 본다. 적어 두지 않고 앱을 켜 둔 동안만 쥔다 */
      turn(a, {year, from}) { kit.hold(a).asks = {year, from}; return {}; },
      seen: (a, {year, due}) => ({undo: kit.set(a, 'ack', {year, due})}),
      /* 자료가 없는 달이 장사를 쉰 달인지. 쉬셨으면 그 달에는 번 돈도 쓴 돈도 없는 것으로 센다 */
      rest(a, {year, on}) {
        const r = reckon(kit.book(a), year); if (!r || on && !r.months.miss.length) throw kit.bad('비어 있는 달이 없습니다.');
        return told(a, year, () => kit.set(a, 'rest' + year, on ? [...r.told.rest, ...r.months.miss].sort() : undefined));
      },
      /* 신고하신 금액(a: 소득세, b: 개인지방소득세. 돌려받으셨으면 음수). 그해의 중간예납과 더해 두었다가 다음 11월의 중간예납을 센다. 금액을 적지 않으셨으면 제때 신고하셨을 때의 예상 금액을 적고 guess로 남긴다. 앞서 적어 주신 금액이 있으면 예상으로 덮지 않는다 */
      filed(a, {year, a: income, b: local}) {
        const b = kit.book(a), r = reckon(b, year), had = toldIn(b, year).filed, kept = !!had && !had.guess, was = r && !kept ? {a: r.timely.dueA, b: r.timely.dueB} : had; if (!was) throw kit.bad('이 해에 적은 거래가 없습니다.');
        return {undo: kit.set(a, 'filed' + year, {on: had?.on || kit.today(), a: income ?? was.a, b: local ?? was.b, mid: r ? r.best.mid : had.mid || 0, ...(income === undefined && !kept ? {guess: true} : {})})};
      },
      unfile: (a, {year}) => ({undo: kit.set(a, 'filed' + year, undefined)}),
      /* 11월에 내신 중간예납. 금액을 적지 않고 냈다고만 하셨으면 고지서의 예상 금액을 적고 guess로 남긴다. 지난해 신고하신 금액을 알면 그 절반이 고지서의 금액이다 */
      paid(a, {year, g}) {
        const b = kit.book(a), {guess: had, ...more} = toldIn(b, year).more, m = g === undefined ? midIn(b, year) : null; if (g === undefined && !m?.g) throw kit.bad('낼 중간예납이 없습니다.');
        const guess = !!m && !m.sure; return {...told(a, year, () => kit.set(a, 'm' + year, {held: 0, loss: 0, stock: 0, ...more, prepay: g ?? m.g, ...(guess ? {guess} : {})})), ...(guess ? {guess: m.g} : {})};
      },
      async pack(a, {year}) {
        const b = kit.done(a), r = reckon(b, year); if (!r) throw kit.bad('이 해에 적은 거래가 없습니다.');
        const files = packOf(b, r).map(([name, data]) => kit.save(a, name, data)), opened = await kit.show(files[0]);
        return kit.same(a) ? {n: files.length, opened} : null;
      },
    };
  },
  snap: snapOf,
});
module.exports = {part, reckon, snapOf, yearsOf, midsOf, midIn, yearOn, formOf, packOf};
