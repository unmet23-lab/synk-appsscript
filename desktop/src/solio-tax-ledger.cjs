'use strict';
// 솔리오 장부 한 권. 증빙(papers), 매출(sales), 통장(bank), 답(answers), 세금(vat)을 이어 거래 목록을 세운다.
// 서로 닿을 수 있는 거래끼리 묶음(part)으로 나누고, 답이 바뀌면 그 답이 닿는 묶음만 다시 센다.
// 누르셨을 때와 「이렇게 답하면 얼마」가 같은 길(step)을 지난다. 그래서 미리 보인 금액과 정하신 뒤의 금액이 같고, 거래가 늘어도 누를 때 기다리지 않는다.
const {isDeepStrictEqual: eq} = require('node:util');
const {gap, shift, monthShift, kindAt, periodOf, between, index, sum, run} = require('./solio-tax-days.cjs');
const {isCo, isBack, near} = require('./solio-tax-words.cjs');
const {papers, extras, entry, amountsOf} = require('./solio-tax-papers.cjs');
const {sortSlips, sales} = require('./solio-tax-sales.cjs');
const {selfPairs, selfMoves, deposit, deposits, attach} = require('./solio-tax-bank.cjs');
const {isBill, payable, payees} = require('./solio-tax-dues.cjs');
const {ASKS, ONCE, Answers, answer, asking, markOf, fieldOf, onceOnly, placeRule, usesRule, settleAll, scopeOf} = require('./solio-tax-answers.cjs');
const {byDay, Days, taxOf, counts, tallyOf} = require('./solio-tax-vat.cjs');

/* ── 묶음 나누기 ── */
/* 이어진 것끼리 한 묶음으로 모으는 표. 번호 둘을 이으면(join) 같은 첫 번호(find)를 갖는다 */
class Ties {
  constructor(size, was = null) { this.runs = new Map(); this.up = new Int32Array(size); if (was) this.up.set(was.up); for (let i = was ? was.up.length : 0; i < size; i++) this.up[i] = i; }
  find(i) { const {up} = this; while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; }
  /* 이 표에서 줄 l의 이웃을 어디까지 이었는가 */
  next(l) { let n = this.runs.get(l); if (!n) this.runs.set(l, n = Int32Array.from(l, (_, k) => k)); return n; }
  join(a, b) { const x = this.find(a), y = this.find(b); if (x < y) this.up[y] = x; else this.up[x] = y; }
}
/* 금액마다 날짜순으로 모은 번호 */
const spots = list => { const m = index(list, x => x.g); for (const l of m.values()) l.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)); return m; };
/* 그 금액의 줄 가운데 날짜가 닿는 것을 모두 i와 한 묶음으로 잇는다. 이웃끼리 이미 이은 줄(next)은 건너뛰어, 같은 금액이 수천 건이어도 줄마다 한 번만 잇는다 */
const tie = (ties, at, i, g, date, before, after) => {
  const l = at.get(g); if (!l) return;
  const a = spotOf(l, shift(date, -before)), b = spotOf(l, shift(date, after + 1)); if (a >= b) return;
  const next = ties.next(l), skip = k => { while (next[k] !== k) { next[k] = next[next[k]]; k = next[k]; } return k; };
  ties.join(i, l[a].i); for (let k = skip(a); k < b - 1; k = skip(k)) { ties.join(l[k].i, l[k + 1].i); next[k] = k + 1; }
};
/* 날짜순으로 선 줄에서 그날이나 그 뒤의 첫 자리 */
const spotOf = (l, date) => { let lo = 0, hi = l.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (l[mid].date < date) lo = mid + 1; else hi = mid; } return lo; };

/* 읽은 줄에서 세운 바탕. 답이 바뀌어도 그대로다. 번호는 증빙, 통장 줄, 매출 줄의 차례로 매긴다.
   여기 적은 날수는 통장 맞추기(solio-tax-bank.cjs의 attach)가 보는 날수와 같거나 넓어야 한다. 좁으면 묶음을 나눈 결과가 한데 놓고 센 것과 달라진다 */
function* ground(raws, boss) {
  const {list, bank, slips: rows, bizMonths} = papers(raws); yield;
  const slips = yield* sortSlips(rows), pairs = selfPairs(bank, {boss}), n = list.length, m = n + bank.length, ties = new Ties(m + rows.length);
  const spot = (x, i, g = x.g) => ({i, g, date: x.date}), docs = list.map((e, i) => [e, i]), of = (kind, sign = 1) => docs.filter(([e]) => e.raws[0].kind === kind && e.g * sign > 0 && !e.raws[0].month).flatMap(([e, i]) => (sign > 0 ? amountsOf(e) : [-e.g]).map(g => spot(e, i, g)));
  const bills = spots(of('io')), ii = spots(of('ii')), biz = spots(of('biz')), undone = spots([...of('ii', -1), ...of('biz', -1)]), lines = dir => spots(bank.map((b, i) => [b, n + i]).filter(([b]) => b.dir === dir).map(([b, i]) => spot(b, i))), came = lines('in'), went = lines('out');
  yield;
  bank.forEach((b, j) => {
    const i = n + j;
    if (b.dir === 'in') { tie(ties, bills, i, b.g, b.date, 120, 60); if (isBack(b)) tie(ties, undone, i, b.g, b.date, 60, 30); } else { tie(ties, ii, i, b.g, b.date, 120, 60); tie(ties, biz, i, b.g, b.date, 3, 3); }
  });
  // 금액이 다른 대금까지 맞추는 출금은 받는 곳의 계산서를 모두 한 묶음에 둔다
  const billAt = new Map(docs.filter(([e]) => isBill(e))), dueTo = payees([...billAt.keys()]), tied = new Set();
  if (billAt.size) bank.forEach((b, j) => { if (payable(b)) for (const s of dueTo(b).shops) { const [first] = s.es, at = billAt.get(first); ties.join(n + j, at); if (!tied.has(s)) { tied.add(s); for (const e of s.es) ties.join(billAt.get(e), at); } } });
  /* 매출 줄 하나와 닿는 계산서와 입금 */
  const reach = (t, r, i, g) => { tie(t, bills, i, g, r.date, 14, 14); if (r.kind === 'cash') tie(t, came, i, g, r.date, 5, 5); };
  yield;
  rows.forEach((r, j) => { if (r.g > 0 && !r.month) reach(ties, r, m + j, r.g); });
  yield;
  const docAt = new Map(docs), bankAt = new Map(bank.map((b, i) => [b.id, n + i])), slipAt = new Map(rows.map((r, i) => [r.id, m + i]));
  for (const [e, i] of docs) if (e.of) ties.join(i, docAt.get(e.of));
  for (const [to, from] of slips.heirs) for (const id of from) ties.join(slipAt.get(to), slipAt.get(id));
  for (const [a, l] of pairs) for (const x of l) ties.join(bankAt.get(a.id), bankAt.get(x.id));
  // 계좌마다 통장 자료가 있는 첫날과 끝날
  const spans = new Map(); for (const b of bank) { const s = spans.get(b.acct); if (!s) spans.set(b.acct, [b.date, b.date]); else { if (b.date < s[0]) s[0] = b.date; if (b.date > s[1]) s[1] = b.date; } }
  return {raws, boss, list, bank, slips, pairs, bizMonths, spans, ties, docAt, bankAt, slipAt, went, reach, cardRows: bank.filter(deposit), made: new Map()};
}

/* 매출과 카드사 입금까지 맞춘 뒤의 묶음(parts). 여기까지 닿는 답은 몇 되지 않아, 그 답이 그대로면 앞의 것(was)을 그대로 쓴다 */
function* frame(base, more, A, was) {
  const told = (id, q) => (q ? A.said(id, 'twice', q.to) : A.said(id, 'zero')), kept = was?.base === base ? was : null;
  let S = kept?.S;
  if (!S || S.tried.some(([id, q, v]) => told(id, q) !== v)) {
    const tried = [], s = yield* sales(base.slips, (id, q) => { const v = told(id, q); tried.push([id, q, v]); return v; });
    yield;
    S = {...s, tried, cards: s.list.filter(e => e.slip && e.raws[0].kind === 'card' && !s.copies.has(e.id))};
  }
  const moved = new Set(selfMoves(base.pairs, A).map(([, b]) => b.id)), rows = base.cardRows.filter(b => !moved.has(b.id) && !A.mine(b)), still = kept && kept.S === S && kept.rows.length === rows.length && kept.rows.every((b, i) => b === rows[i]);
  if (still && kept.more === more) return kept;
  yield;
  const D = still ? kept : deposits(rows, S.cards, S.backs, (id, key, make) => { const k = key + id; let e = base.made.get(k); if (!e) base.made.set(k, e = make()); return e; });
  yield;
  return divide({base, more, S, rows, links: D.links, made: D.made, rest: D.rest});
}
function divide(F) {
  const {base, more, S, rows, links, made, rest} = F, gone = new Set(rows.map(b => b.id).filter(id => !rest.has(id))), n = base.list.length + base.bank.length, k = n + S.list.length, ties = new Ties(k + more.list.length + made.length, base.ties), at = e => base.slipAt.get(e.id);
  for (const [e, back] of S.backs) for (const g of amountsOf(e, back)) if (g !== e.g) base.reach(ties, e.raws[0], at(e), g);
  for (const m of [S.sale, S.guess]) for (const [c, e] of m) ties.join(at(c), at(e));
  const met = new Map();
  for (const [e, l] of links) for (const r of l.raws) if (met.has(r.id)) ties.join(met.get(r.id), at(e)); else met.set(r.id, at(e));
  more.list.forEach((e, i) => { if (e.pay) tie(ties, base.went, k + i, e.got, e.date, 7, 7); });
  const parts = [], place = new Int32Array(ties.up.length).fill(-1), owner = new Map();
  const partAt = i => { const root = ties.find(i); if (place[root] < 0) { place[root] = parts.length; parts.push({es: [], bank: [], pairs: []}); } return place[root]; };
  const own = (id, x) => { owner.set(id, x); };
  const put = (e, i) => { const x = partAt(i); parts[x].es.push(e); own(e.id, x); for (const r of e.raws) if (r.id !== e.id) own(r.id, x); for (const r of links.get(e)?.raws || []) own(r.id, x); const mail = more.tags.get(e); if (mail) own(mail.id, x); };
  base.list.forEach(put);
  base.bank.forEach((b, i) => { if (gone.has(b.id)) return; const x = partAt(base.list.length + i); parts[x].bank.push(b); own(b.id, x); });
  S.list.forEach((e, i) => put(e, n + i));
  more.list.forEach((e, i) => put(e, k + i));
  made.forEach((e, i) => put(e, k + more.list.length + i));
  for (const [a, l] of base.pairs) { const left = l.filter(x => !gone.has(x.id)); if (left.length) parts[partAt(base.bankAt.get(a.id))].pairs.push([a, left]); }
  return {...F, parts, owner};
}
const sameLink = (a, b) => a === b || (!!a && !!b && ['got', 'sure', 'in', 'batch'].every(k => a[k] === b[k]) && a.raws.length === b.raws.length && a.raws.every((r, i) => r.id === b.raws[i].id && r.shared === b.raws[i].shared));
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const head = p => p.es[0] || p.bank[0];
/* 두 바탕에서 묶음 하나가 똑같은가. 똑같으면 앞에서 센 것을 그대로 쓴다 */
function samePart(F, p, G, q) {
  if (!sameList(p.es, q.es) || !sameList(p.bank, q.bank) || p.pairs.length !== q.pairs.length || !p.pairs.every(([a, l], i) => a === q.pairs[i][0] && sameList(l, q.pairs[i][1]))) return false;
  return p.es.every(e => sameLink(F.links.get(e), G.links.get(e)) && F.more.tags.get(e) === G.more.tags.get(e)
    && (F.S === G.S || (F.S.copies.has(e.id) === G.S.copies.has(e.id) && F.S.sale.get(e) === G.S.sale.get(e) && F.S.guess.get(e) === G.S.guess.get(e) && eq(F.S.backs.get(e), G.S.backs.get(e)))));
}

/* 묶음 하나를 센다. 앞 단계의 거래는 고치지 않고 베껴 쓴다. → out: 거래, rules: 찾아본 규칙 */
function solve(F, part, A, {kinds, me}) {
  const {S, links, more, base} = F, copy = new Map(), list = part.es.map(e => {
    const l = links.get(e), mail = more.tags.get(e), back = S.backs.get(e), c = {...e, raws: [...e.raws, ...(mail ? [mail] : []), ...(l ? l.raws : [])], ...(back ? {back} : {})};
    if (l) for (const k of ['got', 'sure', 'in', 'batch']) if (l[k] !== undefined) c[k] = l[k];
    copy.set(e, c); return c;
  });
  A.seen = new Set();
  for (const e of part.es) {
    const c = copy.get(e), sale = S.sale.get(e), guess = S.guess.get(e);
    if (e.of) c.of = copy.get(e.of);
    if (guess) c.guess = copy.get(guess);
    // 면세로 판 것을 물렸으면 면세다. 세액은 처음 판 것의 답까지 정한 뒤에 맞춘다
    if (sale) { c.sale = copy.get(sale); if (sale.free && !e.free) Object.assign(c, {free: true, vat: 0, why: '면세'}); }
  }
  const months = base.bizMonths, hasBiz = m => months.has(m) || months.has(monthShift(m, -1));
  if (part.bank.length || (part.es.length > 1 && part.es[0].raws[0]?.kind === 'io')) attach({list, bank: part.bank, pairs: part.pairs}, A, {copies: S.copies, kinds, me, hasBiz, spans: base.spans});
  // 세액이 0원인데 면세라는 말이 없는 매출은 부가세가 든 금액으로 세고 여쭙는다. 같은 매출인지부터 여쭌 것은 세는 매출로 정하신 다음에 여쭙는다
  for (const e of list) if (e.slip && !e.free && e.raws[0].zero && e.raws[0].vat === undefined && kindAt(kinds, e.date) !== 'free') {
    if (A.counted(e) || (e.ask === 'dup' && A.said(e.id, 'dup', e.twin) === 'other')) Object.assign(e, {ask: 'zero', group: 'z:' + e.raws[0].kind, twin: undefined});
    // 면세로 파신 것이라고 이미 답하셨으면, 같은 매출인지 새로 여쭙는 동안에도 그 답을 그대로 쓴다
    else if (A.said(e.id, 'zero') === 'free') Object.assign(e, {free: true, vat: 0});
  }
  // 이미 매출로 센 세금계산서를 나눠 받은 돈으로 보이는 입금은 「가게 매출인가요」 대신 같은 매출인지 여쭙는다. 「가게 매출」이라고 답하시면 두 번 세게 된다. 견준 세금계산서가 달라지면 다시 여쭙는다
  for (const e of list) { const bills = e.ask === 'in' ? A.splits.get(e.id) : null; if (bills) Object.assign(e, {ask: 'split', group: 'n:' + e.group.slice(2), bills, twin: bills.join('+')}); }
  return {out: settleAll(list, A, kinds), rules: [...A.seen]};
}

/* ── 장부 ── */
const order = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1);
/* 날짜순으로 선 두 목록을 하나로 */
function merge(a, b) {
  if (!b.length) return a;
  const out = []; let i = 0;
  for (const x of b) { while (i < a.length && order(a[i], x) < 0) out.push(a[i++]); out.push(x); }
  while (i < a.length) out.push(a[i++]);
  return out;
}
/* 거래가 걸친 달: 「5월」이나 「1월부터 6월까지」 */
const spanWord = es => { const ms = es.map(e => Number(e.date.slice(5, 7))), a = Math.min(...ms), b = Math.max(...ms); return a === b ? `${a}월` : `${a}월부터 ${b}월까지`; };
const slipWord = es => (es[0].raws[0]?.kind === 'cash' ? '현금영수증' : '카드');
const ASK_WORDS = {car: n => `주유소와 차 정비 ${n}건`, food: n => `식당과 카페 ${n}건`, twice: (n, es) => `${spanWord(es)} ${slipWord(es)} 매출 ${n}건`, zero: (n, es) => `부가세 0원인 ${slipWord(es)} 매출 ${n}건`, dup: (n, es) => (es[0].group.startsWith('c:') ? `현금영수증과 금액이 같은 입금 ${n}건` : es[0].raws[0]?.kind !== 'bank' && es[0].mate ? `${es[0].mate} 계산서와 금액이 같은 ${slipWord(es)} 매출 ${n}건` : '')};
function titleOf(es) {
  const type = es[0].ask, n = es.length, label = type === 'car' && es.every(e => /주유|충전|오일|칼텍스|에너지/i.test(e.name)) ? `주유소 ${n}건` : ASK_WORDS[type]?.(n, es) || `${es[0].name} ${n}건`;
  if (type === 'tax') return `${Number(es[0].date.slice(5, 7))}월 ${es[0].name}`;
  return type === 'in' || type === 'split' || (type === 'dup' && es[0].raws[0]?.kind === 'bank' && !es[0].group.startsWith('c:')) ? label.replace(/ (\d+건)$/, ' 입금 $1') : label;
}

/* entries: 거래 전부(날짜순), days: 날마다 더한 값. 한 번 세운 장부는 바뀌지 않는다. 자료나 답이 바뀌면 open이 앞의 장부에서 달라진 것만 다시 센 새 장부를 준다 */
class Ledger {
  constructor({F, A, cells, ways, body, days, tried}) {
    Object.assign(this, {F, A, cells, ways, body, days, tried});
    this.calc = this.fees(); this.entries = merge(body, this.calc);
  }
  /* 답이 A로 바뀌었을 때 다시 센 묶음. ids와 keys: 달라진 답과 규칙의 열쇠. all: 모두 다시 센다 */
  *step(A, ids, keys, {more = this.F.more, ways = this.ways, all = false} = {}) {
    const F = yield* frame(this.F.base, more, A, this.F), stale = new Set(), cells = [], gone = new Set(), fresh = [];
    for (const id of ids) { const x = this.F.owner.get(id); if (x !== undefined) stale.add(x); }
    if (keys.size) this.cells.forEach((c, i) => { if (c.rules.some(k => keys.has(k))) stale.add(i); });
    const redo = part => { const c = solve(F, part, A, ways); fresh.push(c); return c; };
    if (F === this.F) {
      if (!all) for (const c of this.cells) cells.push(c);
      let n = 0; for (const i of all ? F.parts.keys() : stale) { if (!(++n % 200)) yield; gone.add(this.cells[i]); cells[i] = redo(F.parts[i]); }
    } else {
      yield;
      const was = new Map(this.F.parts.map((p, i) => [head(p), i])), kept = new Set(); let n = 0;
      for (const part of F.parts) { if (!(++n % 500)) yield; const i = was.get(head(part)); if (!all && i !== undefined && !stale.has(i) && samePart(this.F, this.F.parts[i], F, part)) { kept.add(i); cells.push(this.cells[i]); } else cells.push(redo(part)); }
      this.cells.forEach((c, i) => { if (!kept.has(i)) gone.add(c); });
    }
    return {F, cells, gone, fresh};
  }
  /* 카드로 판 금액과 통장에 들어온 금액의 차이가 카드 수수료다. 자료에 수수료 칸이 있으면 그것을 쓴다. 부가세가 없는 돈이라 세금을 미리 셀 때는 보지 않는다 */
  fees() {
    const {F, A, cells} = this, months = new Map();
    // 매출마다의 수수료는 답이 바뀌어도 그대로라 한 번만 센다
    F.fees ||= F.S.cards.flatMap(e => { const l = F.links.get(e), fee = e.raws[0].fee ?? (!e.month && l?.got ? l.sure - l.got : 0); return fee ? [{id: e.id, date: e.date, m: e.date.slice(0, 7), fee}] : []; });
    for (const {id, date, m, fee} of F.fees) {
      if (A.of(id)?.own === true) continue;
      const f = months.get(m); if (!f) months.set(m, {g: fee, date}); else { f.g += fee; if (date > f.date) f.date = date; }
    }
    // 카드사가 수수료를 통장에서 따로 빼 갔으면 그 줄이 이미 지출이다. 개인 돈으로 빼신 줄은 가게의 수수료가 아니다
    if (months.size) for (const b of F.base.bank) if (b.dir === 'out' && /수수료/.test(b.name) && isCo(b.name)) { const f = months.get(b.date.slice(0, 7)); if (f && cells[F.owner.get(b.id)].out.some(e => e.id === b.id && e.io === 'out' && !e.own)) f.g = Math.max(0, f.g - b.g); }
    const list = [...months].filter(([, f]) => f.g).map(([m, f]) => entry({id: 'fee:' + m, kind: 'calc', date: f.date, name: '카드 수수료', g: f.g}, {io: 'out', cat: '수수료', why: '면세', calc: 'fee', raws: []}));
    return settleAll(list, A, this.ways.kinds).sort(order);
  }
  /* 읽은 줄 n개가 모두 어느 거래에 들었는지 맞춰 본다. 한 줄은 한 묶음에만 있어 묶음마다 센 것을 더한다 */
  tally(n) { const t = counts(this.calc); for (const c of this.cells) { const x = c.count ||= counts(c.out); for (const k in t) t[k] += x[k]; } return tallyOf(t, n); }
  within(p) { return between(this.entries, p.from, p.to); }
  /* 그 거래들을 모두 ans로 답하신 뒤의 날마다 더한 값. ans가 undefined면 정하시기 전이다. 앞에서 세어 둔 것은 닿은 묶음이 그대로일 때만 다시 쓴다 */
  tryOn(es, ans) { return run(this.trying(es, ans)); }
  *trying(es, ans) {
    const key = [es[0].group, es[0].id, es.at(-1).id, es.length, ans].join('|'), had = this.tried.get(key);
    let t = had && had.F === this.F && had.ids.length === es.length && had.ids.every((id, i) => id === es[i].id) && had.gone.every(([i, c]) => this.cells[i] === c) ? had : null;
    if (!t) {
      const {F, gone, fresh} = yield* this.step(this.A.over(es, ans), es.map(e => e.id), new Set()), delta = byDay([...gone].flatMap(c => c.out), -1);
      byDay(fresh.flatMap(c => c.out), 1, delta);
      // 바탕까지 달라지는 답이면 이 장부에서만 쓴다
      t = {F: this.F, ids: es.map(e => e.id), gone: F === this.F ? [...gone].map(c => { const i = F.owner.get(c.out[0].id); return [i, c]; }) : [], rules: new Set(fresh.flatMap(c => c.rules)), delta, whole: F !== this.F};
      this.tried.set(key, t);
    }
    return this.days.over(t.delta);
  }
  /* 낼 부가세. terms(days): 그 기간의 세금을 셀 때 쓰는 가게 사정 */
  due(p, terms, days = this.days) { return taxOf(days.sum(p.from, p.to), p, terms(days)).due; }
  /* 여쭐 것. files: 같은 매출이 들어 있을 수 있는 파일들. 답마다 부가세가 얼마나 달라지는지까지 센다. 큰 것부터 선다. want: 볼 갈래만 고른다. last(갈래): 이번에 그 갈래에 하신 답과 그 거래들({ans, ids}) */
  asks(p, terms, want, last) { return run(this.asking(p, terms, want, last)); }
  *asking(p, terms, want = () => true, last = () => undefined) {
    const now = this.due(p, terms), out = [];
    for (const [key, all] of index(this.within(p).filter(asking), e => e.group)) if (want(key, all)) {
      const es = scopeOf(all, last(key)), q = ASKS[es[0].ask], picks = new Set(es.map(e => e.pick || '')), pick = picks.size === 1 ? [...picks][0] : '';
      // 지금 고른 답은 그대로 두고 한 갈래만 바꿔 본다. 아직 아무것도 고르지 않으셨으면 정하시기 전이 곧 지금이다
      const before = es.some(e => e.pick) ? this.due(p, terms, yield* this.trying(es, undefined)) : now, best = pick === q.good ? now : this.due(p, terms, yield* this.trying(es, q.good));
      out.push({key, mark: markOf(es), type: es[0].ask, title: titleOf(es), n: es.length, sum: sum(es, e => e.g), names: new Set(es.map(e => e.name)).size, why: q.why, a: q.a, b: q.b, good: q.good, pick, save: Math.max(0, before - best), ids: es.map(e => e.id), open: es.some(e => e.open), last: es.at(-1).date, ...(es[0].ask === 'twice' ? {files: [...new Set([...es.map(e => e.raws[0].file || ''), ...es.flatMap(e => e.mates || [])])]} : es[0].ask === 'split' ? {bills: [...new Set(es.flatMap(e => e.bills))]} : {})});
      yield;
    }
    return out.sort((a, b) => b.save - a.save || b.sum - a.sum || (a.key < b.key ? -1 : 1));
  }

  /* ── 정하신 것을 적을 자리 ── */
  /* 규칙을 쓰기 시작하는 날. 이번에 답하신 것(es)이 아닌데 그 규칙을 찾아보는 거래가 있으면 그 마지막 날의 다음 날부터다. 여쭙지 않은 거래를 이 답으로 정하지 않는다 */
  startOf(key, es, from = '') {
    const mine = new Set(es), last = this.entries.reduce((d, e) => (mine.has(e) || !usesRule(e, key) ? d : [e.date, ...e.raws.map(r => r.date)].reduce((x, y) => (y > x ? y : x), d)), '');
    return last >= from && last ? shift(last, 1) : from;
  }
  /* 규칙이 정한 칸을 그 거래에 굳힐 때 적을 것 */
  fixed(e, k) { return {scope: 'entry', id: e.id, field: k === 'ans' ? fieldOf(e) : k, value: k === 'ans' ? answer(e, e.set.ans) : e.set[k]}; }
  /* 규칙 하나를 바꾸기 전에, 그 규칙으로 정해져 있던 다른 거래에 그 답을 굳힌다. fields: 볼 칸 */
  hold(key, es, fields = ['ans', 'own']) {
    const mine = new Set(es);
    return this.entries.filter(e => !mine.has(e) && e.auto.length && usesRule(e, key)).flatMap(e => fields.filter(k => e.auto.includes(k)).map(k => this.fixed(e, k)));
  }
  /* 규칙을 모두 거두기 전에, 규칙으로 정해져 있던 거래에 그 답을 굳힌다 */
  holdAll() { return this.entries.flatMap(e => e.auto.map(k => this.fixed(e, k))); }
  /* 여쭌 갈래의 규칙 하나. by: 답하신 기간의 첫날, from: 쓰기 시작하는 날. 더 뒤의 기간에 이미 정하신 규칙(was)이 있으면 앞 기간의 답으로 바꾸지 않는다. 그때의 증빙을 보고 답하시는 갈래(ONCE)는 규칙으로 두지 않는다 */
  ruleOf(group, ans, by, from, was = this.A.rules.get(group)?.ans) { return ONCE.test(group) || (was?.by || was?.from) > by ? [] : [{scope: 'rule', id: group, field: 'ans', value: ans === undefined ? undefined : {v: ans, from, by}}]; }
  /* 한 갈래(group)의 거래 es를 ans로 답하실 때 적을 것. from: 여쭌 기간의 첫날, ruling: 다음부터 이렇게 적기를 켜 두셨는가, only: 같은 갈래의 다른 거래와 규칙은 그대로 두고 이것만 바꾼다 */
  plan(group, es, ans, {from, ruling, only = false}) {
    const steps = es.map(e => ({scope: 'entry', id: e.id, field: fieldOf(e), value: answer(e, ans)}));
    return only || ONCE.test(group) ? steps : [...this.hold(group, es), ...steps, ...this.ruleOf(group, ruling ? ans : undefined, from, ruling ? this.startOf(group, es, from) : '')];
  }
  /* 이번에 고르신 답들(round: {g, ans, from})로 규칙을 만들 때 적을 것. 같은 갈래는 뒤 기간의 답이 남는다 */
  planRules(round) { return [...round].sort((x, y) => (x.from < y.from ? -1 : 1)).flatMap(r => this.ruleOf(r.g, r.ans, r.from, this.startOf(r.g, [], r.from))); }
  /* 거래 하나(e)의 칸(k)을 고치실 때 적을 것. 같은 곳의 다음 거래에 쓸 규칙까지 준다 */
  planOne(e, k, v, {ruling}) {
    const steps = [{scope: 'entry', id: e.id, field: k, value: v}], key = placeRule(e);
    if (!e.place || e.mine) return steps;
    return [...steps, ...this.hold(key, [e], [k]), {scope: 'rule', id: key, field: k, value: ruling && !onceOnly(e, k, v) ? {v, from: this.startOf(key, [])} : undefined}];
  }
}

/* 자료와 답으로 장부를 세운다. was: 앞의 장부. 읽은 줄(raws)이 같은 목록이면 달라진 답과 손으로 적은 것이 닿는 묶음만 다시 센다.
   raws: 읽은 줄 전부. pays: 프리랜서에게 보낸 것. spends: 갈래가 더한 나간 돈. mails: 메일로 온 결제. manual: 손으로 적은 것. choices: Map(줄이나 거래의 열쇠 → {own, cat, ans, dup, split, zero}), rules: Map(갈래나 곳 → 같은 꼴). splits: Map(입금 → 그 돈으로 받은 세금계산서들). me: {boss, name}, kinds: 과세 유형 */
function* raise({raws = [], pays = [], spends = [], mails = [], manual = [], choices = new Map(), rules = new Map(), splits = new Map(), me = {}, kinds = 'normal'} = {}, was = null) {
  const boss = me.boss || '', base = was && was.F.base.raws === raws && was.F.base.boss === boss ? was.F.base : yield* ground(raws, boss), given = {pays, spends, mails, manual}, ways = {kinds, me: {boss}};
  const A = new Answers({choices, rules, splits, heirs: base.slips.heirs});
  if (was?.F.base !== base) {
    const F = yield* frame(base, {...extras(base, given), given}, A, null), cells = [];
    for (const p of F.parts) { cells.push(solve(F, p, A, ways)); if (!(cells.length % 200)) yield; }
    const body = cells.flatMap(c => c.out).sort(order); yield;
    return new Ledger({F, A, cells, ways, body, days: new Days(byDay(body)), tried: new Map()});
  }
  const more = eq(was.F.more.given, given) ? was.F.more : {...extras(base, given), given}, all = !eq(was.ways, ways), ids = [...changes(was.A.choices, choices), ...changes(was.A.splits, splits)], keys = new Set(changes(was.A.rules, rules));
  const {F, cells, gone, fresh} = yield* was.step(A, ids, keys, {more, ways, all}), out = new Set([...gone].flatMap(c => c.out)), added = fresh.flatMap(c => c.out).sort(order);
  // 미리 세어 둔 것 가운데 이번에 바뀐 규칙을 찾아본 것은 버린다. 닿은 묶음이 바뀐 것은 쓸 때 가려낸다. 바탕까지 달라졌던 것(whole)은 아무것도 바뀌지 않았을 때만 남긴다
  const still = !ids.length && !keys.size, tried = new Map(all || F !== was.F ? [] : [...was.tried].filter(([, t]) => (still || !t.whole) && ![...keys].some(k => t.rules.has(k))));
  return new Ledger({F, A, cells, ways, body: merge(was.body.filter(e => !out.has(e)), added), days: was.days.with(byDay(added, 1, byDay([...out], -1))), tried});
}
const open = (args, was) => run(raise(args, was));
/* 두 표에서 달라진 열쇠 */
function changes(a, b) {
  if (a === b) return [];
  const out = []; for (const [k, v] of b) if (a.get(k) !== v && !eq(a.get(k), v)) out.push(k); for (const k of a.keys()) if (!b.has(k)) out.push(k);
  return out;
}
module.exports = {open, raise};
