'use strict';
// 솔리오 장부의 세금과 손익: 부가세, 홈택스 신고서에 옮겨 적을 칸, 달마다 손익, 프리랜서에게서 떼는 세금. 거래 목록만 받아 센다.
const {monthShift, monthEnd, nextOpen, kindAt, periodOf, sum} = require('./solio-tax-days.cjs');

/* 카드와 현금영수증 매출의 공제율과 한 해 한도(부가가치세법 제46조). 2026년 12월 2일 국회가 1.3%, 1,000만 원을 2027년 말까지 한 해 더 늘렸다 */
const CREDIT = date => (date < '2028-01-01' ? {rate: .013, cap: 10000000} : {rate: .01, cap: 5000000});
const live = list => list.filter(e => !e.own && !e.hold && e.io !== 'move');
const within = (list, p) => list.filter(e => e.date >= p.from && e.date <= p.to);
/* 과세로 사고판 금액(세금을 더한 값). 면세가 섞인 줄은 적힌 과세분(taxed)이고, 그것이 없으면 적힌 세액만큼만 과세다 */
const taxedOf = e => (e.mix && !e.free ? e.taxed ?? e.vat * 11 : e.g);
/* 부가세를 0원으로 적어 파신 세금계산서(영세율) */
const nil = e => !e.free && !e.vat && e.raws[0]?.vat === 0;
/* 거래를 더한 값. sold는 판 건수, sales는 부가세가 붙는 매출의 공급가액(10억 원 기준, 면세는 넣지 않는다), nilG는 영세율로 판 금액이다. 지원금은 판 돈이 아니라 문을 연 달을 셀 때 보지 않는다. rows는 세는 거래의 건수로, 자료가 온 날을 아는 데 쓴다. slipD는 읽은 금액을 확인하시면 공제가 생길 카드와 현금영수증 매출이다 */
const ZERO = {rows: 0, out: 0, outG: 0, outN: 0, inn: 0, innG: 0, innN: 0, slipG: 0, slipN: 0, nilG: 0, prepaid: 0, preN: 0, sold: 0, sales: 0, slipD: 0};
function add(t, e, n = 1) {
  if (e.own || e.hold || e.io === 'move') return t;
  t.rows += n;
  if (e.io === 'in') { if (e.cat !== '지원금') t.sold += n; t.out += n * e.vat; if (!e.free) { t.sales += n * (taxedOf(e) - e.vat); t.outG += n * taxedOf(e); t.outN += n; if (nil(e)) t.nilG += n * taxedOf(e); } if (e.slip && !e.free && e.uncut !== true) { t.slipG += n * (taxedOf(e) - (e.uncut || 0)); t.slipN += n; } else if (e.slip && !e.free && e.raws[0]?.doubt) t.slipD += n * taxedOf(e); }
  if (e.ded) { t.inn += n * e.vat; t.innG += n * taxedOf(e); t.innN += n; }
  if (e.prepaid) { t.prepaid += n * e.g; t.preN += n; }
  return t;
}
/* corp: 법인은 카드 매출 공제가 없다. big: 앞 해 매출이 10억 원을 넘은 사업장도 없다(제46조). 공제가 있는지 문을 연 달에 달렸으면 guess다. trade: 손님이 아니라 사업자에게만 파는 곳에서 공제가 있는 매출(able)과, 앞선 해의 자료를 몰라 아직 모르는 것까지 더한 매출(most). used: 같은 해 상반기에 이미 쓴 공제. months: 간이과세자가 그 해에 장사한 달 수.
   when: 문을 연 달을 몰라 첫 매출의 달로 셌으면 그 달(2026-03). full: 그 전부터 문을 열었을 때의 달 수 */
function taxOf(t, p, {kind = p.kind || 'normal', rate = 0, corp = false, big = false, trade = null, used = 0, when = '', full = 0, months = Number(p.to.slice(5, 7)) - Number(p.from.slice(5, 7)) + 1} = {}) {
  const c = CREDIT(p.to), room = Math.max(0, c.cap - used), slipG = Math.max(0, trade ? trade.able : t.slipG), {rows, sold, sales, slipD, ...told} = t, base = {...told, kind, slipG, rate, percent: c.rate * 100};
  if (kind === 'free') return {...base, out: 0, inn: 0, credit: 0, due: 0, over: 0};
  const simple = kind === 'simple', out = simple ? Math.floor((t.outG - t.nilG) * rate / 1000) : t.out, inn = simple ? Math.floor(t.innG * .005) : t.inn;
  const left = Math.max(0, out - inn), most = corp || big === 'past' ? 0 : Math.floor(Math.max(slipG, trade?.most || 0) * c.rate), cut = corp || big ? 0 : Math.floor(slipG * c.rate), credit = Math.min(left, room, cut);
  // held: 앞 해 매출을 다 알지 못해 10억 원을 넘은 것으로 보거나, 앞선 해의 매출이나 문을 연 달을 몰라(fresh) 빼 주지 않은 공제. 화면이 그 까닭과 금액을 말한다
  const held = Math.min(left, room, most) - credit, fresh = held > 0 && !big;
  const due = Math.max(0, Math.floor((left - credit - t.prepaid) / 10) * 10);
  // 간이과세자는 한 해 매출이 4,800만 원에 못 미치면 내지 않는다. 해 가운데 시작했거나 유형이 바뀌었으면 열두 달로 늘려 견준다(제69조). 7월에 내는 상반기 몫에서는 미리 정하지 않는다
  const exempt = simple && !p.part && t.outG * 12 / months < 48000000;
  // early: 문을 더 일찍 열었으면 면제일 수도 있다. 그때와 공제를 뺀 까닭이 문을 연 달에 달렸을 때만 그 달을 여쭙는다
  const early = !!when && simple && !p.part && !exempt && (due > 0 || (t.prepaid > 0 && left > credit)) && t.outG * 12 / Math.max(full, months) < 48000000;
  // over: 낼 세금보다 더 낸 돈. 간이과세자는 매입으로 빼고 남은 것은 없어지지만, 미리 낸 부가세는 돌려받는다
  return {...base, ...(held ? {held, ...(fresh ? {fresh} : {})} : {}), ...(early ? {early} : {}), ...(when && (held || early) ? {when} : {}), out, inn, credit, capped: credit > 0 && credit < cut && credit === room, due: exempt ? 0 : due, exempt, over: simple ? Math.max(0, t.prepaid - (exempt ? 0 : left - credit)) : Math.max(0, inn + t.prepaid + credit - out)};
}
const vatOf = (list, p, opts) => taxOf(within(list, p).reduce((t, e) => add(t, e), {...ZERO}), p, opts);
/* ── 늦은 신고 ── */
/* 늦게라도 스스로 신고하면 신고하지 않은 가산세를 덜어 준다(국세기본법 제48조 제2항 제2호): 한 달 안이면 절반, 석 달 안이면 30%, 여섯 달 안이면 20%, 2027년부터 일주일 안이면 75%. 지방세에는 일주일의 몫이 없다(week: false).
   days: 기한에서 지난 날 수, months: 기한에서 몇 달째인가 → 덜고 남는 몫(%) */
const keptOf = ({days, months}, week = true) => (week && days <= 7 ? 25 : months <= 1 ? 50 : months <= 3 ? 70 : months <= 6 ? 80 : 100);
/* 늦게 내는 동안 하루에 10만분의 22씩 붙는 돈(국세기본법 제47조의4와 시행령 제27조의4, 지방세기본법 제55조) */
const slowOn = (g, days) => Math.floor(g * days * 22 / 100000);
/* 기한이 지난 부가세를 오늘 신고하고 내실 때 더 붙는 돈: 신고하지 않은 가산세(제47조의2: 낼 세금의 20%)에서 덜어 주는 몫을 뺀 것과, 늦게 내는 가산세 */
const lateFine = (due, late) => Math.floor(Math.floor(due / 5) * keptOf(late) / 100) + slowOn(due, late.days);
/* 사업자번호 가운데 두 자리로 아는 것: 81부터 88까지는 법인과 그 지점, 비영리와 외국 법인, 90~99는 면세 개인사업자 */
const corpNo = no => /^\d{3}8[1-8]\d{5}$/.test(no || ''), freeNo = no => /^\d{3}9\d{6}$/.test(no || '');

/* 홈택스 신고서에 옮겨 적을 칸. [칸 이름, 금액(없으면 null), 세액] */
function formRows(list, p, v) {
  const all = live(within(list, p)), ins = all.filter(e => e.io === 'in' && !e.free), ded = all.filter(e => e.ded), first = k => e => e.raws[0]?.kind === k;
  const net = e => taxedOf(e) - e.vat, S = (a, f) => sum(a, f);
  const full = ins.filter(e => !nil(e)), none = ins.filter(nil), bill = full.filter(first('io')), slip = full.filter(e => e.slip), etc = full.filter(e => !first('io')(e) && !e.slip), ii = ded.filter(first('ii')), card = ded.filter(e => !first('ii')(e));
  // 면세사업자는 부가세 신고서를 내지 않는다. 사업장 현황신고에 적을 수입 금액만 준다
  const aid = e => e.cat === '지원금', aids = all.filter(e => e.io === 'in' && aid(e));
  if (v.kind === 'free') return [['면세 수입 금액', S(all.filter(e => e.io === 'in' && !aid(e)), e => e.g), 0], ...(aids.length ? [['지원금, 수입 금액에 넣지 않은 돈', S(aids, e => e.g), 0]] : [])];
  if (v.kind === 'simple') return [['과세표준, 공급대가', v.outG - v.nilG, v.out], ...(v.nilG ? [['영세율, 공급대가', v.nilG, 0]] : []), ['매입세금계산서 등 수취세액공제', v.innG, v.inn], ['신용카드매출전표 등 발행세액공제', v.slipG, v.credit], ['예정부과세액', null, v.prepaid]];
  return [['과세, 세금계산서 발급분', S(bill, net), S(bill, e => e.vat)], ['과세, 신용카드와 현금영수증 발행분', S(slip, net), S(slip, e => e.vat)], ['과세, 기타', S(etc, net), S(etc, e => e.vat)],
    // 부가세를 0원으로 적어 파신 것(영세율)은 세액이 금액의 10%여야 하는 과세 칸과 나눠 적는다
    ...[['영세율, 세금계산서 발급분', none.filter(first('io'))], ['영세율, 기타', none.filter(e => !first('io')(e))]].filter(([, l]) => l.length).map(([t, l]) => [t, S(l, net), 0]),
    ['세금계산서 수취분, 일반매입', S(ii, net), S(ii, e => e.vat)], ['그 밖의 공제매입세액', S(card, net), S(card, e => e.vat)], ['신용카드매출전표 등 발행공제', v.slipG, v.credit], ['예정고지세액', null, v.prepaid]];
}

/* ── 손익 ── */
/* 부가세를 뺀 금액으로 본다. 빼 주지 않는 부가세는 그대로 가게가 쓴 돈이다. whole: 부가세를 나눠 적지 않는 간이과세자와 면세사업자 */
const net = (e, whole) => (whole ? e.g : e.io === 'in' ? e.g - e.vat : e.ded ? e.g - e.vat : e.g);
function months(list, kinds = 'normal') {
  const out = new Map();
  for (const e of live(list)) {
    if (e.io === 'tax') continue;
    const m = e.date.slice(0, 7), x = out.get(m) || {m, sales: 0, spend: 0, n: 0};
    x[e.io === 'in' ? 'sales' : 'spend'] += net(e, kindAt(kinds, e.date) !== 'normal'); x.n++;
    out.set(m, x);
  }
  return [...out.values()].map(x => ({...x, left: x.sales - x.spend})).sort((a, b) => (a.m < b.m ? -1 : 1));
}

/* ── 날마다 더한 값 ── */
/* 장부 전체를 날마다 더해 둔 것. 어느 기간이든 여기서 더하고, 답 하나로 바뀐 거래는 그 차이(delta)만 얹어 센다(over). 그래서 「이렇게 답하면 얼마」도 정하신 뒤와 같은 길로 센다 */
const FIELDS = Object.keys(ZERO), plus = (t, x) => { for (const k of FIELDS) t[k] += x[k]; return t; };
const byDay = (list, n = 1, at = new Map()) => { for (const e of list) { let t = at.get(e.date); if (!t) at.set(e.date, t = {...ZERO}); add(t, e, n); } return at; };
class Days {
  constructor(at, under = null) { Object.assign(this, {at, under, sums: new Map(), dates: null}); this.moved = !under || [...at.values()].some(t => t.sold); }
  over(delta) { return delta.size ? new Days(delta, this) : this; }
  with(delta) { const at = new Map(this.at); for (const [d, x] of delta) at.set(d, plus({...ZERO, ...at.get(d)}, x)); return new Days(at); }
  sum(from, to) {
    const key = from + to; let t = this.sums.get(key);
    if (!t) { t = this.under ? {...this.under.sum(from, to)} : {...ZERO}; for (const [d, x] of this.at) if (d >= from && d <= to) plus(t, x); this.sums.set(key, t); }
    return t;
  }
  rowsOn(d) { return (this.at.get(d)?.rows || 0) + (this.under?.rowsOn(d) || 0); }
  soldOn(d) { return (this.at.get(d)?.sold || 0) + (this.under?.soldOn(d) || 0); }
  list() { return this.dates ||= this.under ? [...new Set([...this.under.list(), ...this.at.keys()])].sort() : [...this.at.keys()].sort(); }
  /* 그 사이에 처음 판 날과 마지막으로 판 날 */
  first(from = '', to = '9999') { return this.moved ? this.list().find(d => d >= from && d <= to && this.soldOn(d) > 0) : this.under.first(from, to); }
  last(from = '', to = '9999') { return this.moved ? this.list().findLast(d => d >= from && d <= to && this.soldOn(d) > 0) : this.under.last(from, to); }
}
/* 그 기간의 세금을 셀 때 쓰는 가게 사정. shop: {kinds, today, rate, corp, trade, born}. born은 사장님이 적어 주신 문을 연 달(2026-03)이고, 해만 있으면(2025) 그 해나 그 전이다 */
function termsOf(days, p, shop) {
  const {today} = shop, y = p.from.slice(0, 4), past = String(Number(y) - 1), sold1 = days.first() || p.from, told = shop.born || '', month1 = told.length === 7 ? told + '-01' : '9999', born = told.length === 4 && told < y ? '0000' : month1 < sold1 ? month1 : sold1, last = days.last(p.from, p.to);
  // 아직 채우는 기간은 매출 자료가 온 마지막 달까지만 센다. 자료가 덜 온 달 때문에 한 해로 늘려 본 매출이 줄지 않는다
  const end = today > p.to ? p.to : last && last < today ? last : today, span = from => Math.max(1, Number(end.slice(5, 7)) - Number(from.slice(5, 7)) + 1);
  // 장사한 달 수: 적어 주신 달이나 처음 파신 달 가운데 이른 쪽부터 센다. 앞 해의 매출이 있으면 첫 달부터다. 문을 열기 전의 개인 돈과 준비하며 쓴 돈은 장사한 달이 아니다
  const months = span(born < p.from || born > end ? p.from : born), before = days.first(past + '-01-01', past + '-12-31');
  // 앞 해 매출이 10억 원을 넘은 개인사업자는 카드 매출 공제가 없다. 앞 해 가운데 시작했어도 한 해로 늘리지 않고 그해에 판 금액 그대로 본다(제46조 제1항). 자료가 덜 온 달이 있을 때만 그만큼 늘려 본다.
  // since는 앞 해의 자료가 처음 온 달이고(매출이 없던 달도 지출이나 통장이 있으면 온 달이다), open은 앞 해에 장사한 첫 달이다. 적어 주신 달보다 먼저 파신 것이 있으면 그달이다. 앞 해보다 더 앞의 매출이 있으면 앞 해 내내 장사한 것이지만, 앞 해의 자료가 온 것은 아니라 since는 그대로 둔다. 언제 열었는지 모르면(빈 글) 한 해 내내 장사한 것으로 본다. 앞 해 매출이 없으면 올해 이 기간까지의 매출을 늘려 보되, 앞 해에 문을 연 가게는 연 달부터만 그만큼 팔았다고 본다(12월에 열었으면 한 달치). 올해 문을 연 가게에는 앞 해 매출이 없다
  const left12 = d => 13 - Number(d.slice(5, 7)), old = sold1 < past + '-01-01', open = old || (told && told < past) ? past + '-01' : month1.startsWith(past) ? (sold1 < month1 ? sold1.slice(0, 7) : told) : '', seen = days.list().find(d => d >= past + '-01-01' && days.rowsOn(d) > 0) || '';
  const was = before ? days.sum(past + '-01-01', past + '-12-31') : null, since = !was ? '' : !open ? before : seen < open ? open : seen, whole = was ? 12 / left12(since) : 0, fresh = month1.startsWith(y);
  // 간이과세자의 4,800만 원은 해 가운데 시작했으면 한 해로 늘려 견주는 금액이다(제36조 제1항 제2호)
  const yearly = was ? was.sales * (open ? left12(open) : 12) / left12(since) : fresh ? 0 : days.sum(y + '-01-01', end).sales * (month1.startsWith(past) ? left12(month1) : 12) / span(born < y || born > end ? y + '-01-01' : born);
  /* 사업자에게만 파는 곳이라도, 세금계산서 대신 영수증을 끊는 간이과세자는 공제가 있다(제46조 제1항 제1호 나목). 문을 연 날부터 다음 해 6월까지, 그리고 한 해 매출이 4,800만 원에 못 미치면 그다음 해 7월부터 한 해 동안이다(제36조의2). 그래서 상반기는 재작년, 하반기는 작년의 매출로 본다.
     앞 해에 문을 연 달부터 자료가 있는데 판 것이 없으면 앞 해 매출은 0원이다 */
  const ago = String(Number(y) - 2), start2 = days.first(ago + '-01-01', ago + '-12-31'), mine = months1 => told && !old ? months1.some(x => month1.startsWith(x)) : false, blank = !told && !old;
  const small2 = () => { const seen2 = days.list().find(d => d >= ago + '-01-01' && days.rowsOn(d) > 0) || ''; if (!start2 || seen2 > ago + '-12-31') return 'guess'; const from = month1.startsWith(ago) && !(sold1 < ago) ? (sold1 < month1 ? sold1 : seen2 < told ? month1 : seen2) : told || sold1 < ago ? seen2 : start2; return days.sum(ago + '-01-01', ago + '-12-31').outG * 12 / left12(from) < 48000000; };
  const first = mine([y, past]) ? true : blank ? 'guess' : small2(), second = was ? was.outG * whole < 48000000 : fresh || (!old && month1.startsWith(past) && !!seen && seen.slice(0, 7) <= told) ? true : blank ? 'guess' : false;
  const trade = !shop.trade ? null : [[y + '-01-01', y + '-06-30', first], [y + '-07-01', y + '-12-31', second]].reduce((t, [a, b, ok]) => { const from = a > p.from ? a : p.from, to = b < p.to ? b : p.to, g = p.kind === 'simple' && ok && from <= to ? days.sum(from, to).slipG : 0; return {able: t.able + (ok === true ? g : 0), most: t.most + g}; }, {able: 0, most: 0});
  // 카드 매출 공제 한도는 한 해 몫이라 상반기에 쓴 만큼 뺀다. 상반기의 확인 전 매출은 맞다고 하시면 그 한도를 쓰므로 미리 쓴 것으로 본다
  const h1 = p.key.endsWith('H2') ? periodOf(y + '-01-01', shop.kinds) : null, t1 = h1 && days.sum(h1.from, h1.to);
  return {kind: p.kind, rate: shop.rate || 40, corp: shop.corp, trade, ...(!told && !old && sold1.slice(0, 4) >= past ? {when: sold1.slice(0, 7), full: before ? months : span(p.from)} : {}), big: was?.sales > 1e9 ? 'past' : yearly > 1e9 ? 'guess' : false, months, used: h1 ? taxOf({...t1, slipG: t1.slipG + t1.slipD}, h1, termsOf(days, h1, shop)).credit : 0};
}
/* 한 기간의 부가세와 그것을 센 거래(list), 가게 사정(terms). books: 지금 장부와, 읽은 금액을 확인하시기 전인 파일이 있을 때 함께 세운 장부들(맞다고 하실 때, 빼실 때).
   낼 세금이 가장 큰 쪽을 준다. 그래서 어느 쪽으로 답하셔도 보신 것보다 더 내게 되지 않고, 확인 전 파일이 확인하신 거래의 짝이나 견준 자료, 공제와 면제를 흔들어도 세금이 줄지 않는다 */
function vatIn(books, p, shop) {
  const all = books.map(b => { const terms = termsOf(b.days, p, shop); return {list: b.entries, terms, vat: taxOf(b.days.sum(p.from, p.to), p, terms)}; }), cost = x => x.vat.due - x.vat.over;
  return all.reduce((x, y) => (cost(y) > cost(x) ? y : x));
}

/* 읽은 줄 수를 맞춰 본다: 읽은 줄 − 겹쳐서 합친 줄 + 계산해서 더한 것 = 장부에 적은 거래. 어느 거래에도 들지 못한 줄(lost)은 합친 것으로 세지 않는다 */
/* 거래 목록 하나에 든 줄(rows)과 계산해서 더한 것(calc)의 수 */
function counts(list) {
  const ids = new Set(); let calc = 0;
  for (const e of list) { if (e.pay || e.mine || e.calc || !e.raws.length || e.raws[0].kind === 'mail') calc++; for (const r of e.raws) if (r.kind !== 'mail' && !r.shared) ids.add(r.id); }
  return {rows: ids.size, calc, entries: list.length};
}
const tallyOf = ({rows, calc, entries}, n = rows) => ({total: n, merged: rows - (entries - calc), lost: n - rows, calc, entries}), tally = (list, n) => tallyOf(counts(list), n);

/* ── 프리랜서에게서 떼는 세금 ── */
/* 소득세율(%). 일한 날이 아니라 보낸 날로 정한다. 2026년 12월 2일 국회가 3%를 2%로 낮췄고, 2027년 1월 1일에 보내는 돈부터다. 다만 보험 모집, 방문판매, 음료 배달 판매, 의료보건 일(keep)은 그대로 3%다. 어느 쪽인지는 보수를 적으실 때 고르신 대로 따른다. 의료보건 일(keep이 care)은 한 번에 뗄 소득세가 1,000원이 안 되면 떼지 않는다. 다른 일은 1,000원이 안 돼도 뗀다(소득세법 제86조, 시행령 제149조의3). 지방소득세는 그 10분의 1이라 더하면 3.3%, 2.2%다 */
const wageRate = (date, keep) => (date < '2027-01-01' || keep ? 3 : 2), wageWord = (date, keep) => wageRate(date, keep) * 11 / 10 + '%';
function wage(pay, date, keep) {
  const rate = wageRate(date, keep), full = Math.floor(pay * rate / 1000) * 10, a = keep === 'care' && full < 1000 ? 0 : full, b = Math.floor(a / 100) * 10;
  return {a, b, all: a + b, send: pay - a - b};
}
/* 뗀 세금은 다음 달 10일까지, 간이지급명세서는 다음 달 말일까지 */
const wageDue = date => { const m = monthShift(date.slice(0, 7), 1); return {tax: nextOpen(m + '-10'), paper: nextOpen(monthEnd(m))}; };

module.exports = {CREDIT, live, within, vatOf, corpNo, freeNo, formRows, net, months, byDay, Days, termsOf, vatIn, taxOf, counts, tallyOf, tally, wage, wageRate, wageWord, wageDue, keptOf, slowOn, lateFine};
