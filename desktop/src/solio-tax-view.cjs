'use strict';
// 솔리오 장부가 화면에 주는 답(2026-12-22): 오늘 목록의 한 판(snapshotOf)과 장부 자리의 한 해(yearOf). 셈은 장부(solio-tax-ledger.cjs)가 하고 여기서는 보일 것만 고른다.
const {createHash} = require('node:crypto');
const {KINDS} = require('./solio-tax-read.cjs');
const D = require('./solio-tax-domain.cjs');
const {gap, dayOf, monthsPast} = require('./solio-tax-days.cjs');
const {UNSEEN} = require('./solio-tax-papers.cjs');
const {cutIn, gapsIn} = require('./solio-tax-reach.cjs');

/* 받은 파일에서 온 줄이 든 거래인가. 갈래가 더한 줄(part, 종이 영수증)만으로 선 거래는 그달의 파일을 받으셨다는 뜻이 아니다 */
const filed = e => e.raws.some(r => !r.part);
/* 읽은 줄의 갈래마다 건수와 첫날, 마지막 날, 자료가 든 달. 줄 목록이 그대로면 앞에서 센 것을 쓴다 */
const known = new WeakMap();
function factsOf(raws) {
  let f = known.get(raws); if (f) return f;
  f = {first: '9999', last: '', kinds: new Map(), months: new Set(), cards: new Set()};
  for (const {kind, date} of raws) {
    const m = date.slice(0, 7); let k = f.kinds.get(kind); if (!k) f.kinds.set(kind, k = {n: 0, from: date, to: date});
    k.n++; if (date < k.from) k.from = date; if (date > k.to) k.to = date; if (date < f.first) f.first = date; if (date > f.last) f.last = date;
    f.months.add(m); if (kind === 'card' || kind === 'biz') f.cards.add(m);
  }
  known.set(raws, f); return f;
}

/* 그 기간의 세금을 셀 때 쓰는 가게 사정 */
const termsIn = (b, p) => days => D.termsOf(days, p, b.shop);
/* 그 기간의 부가세. 확인 전 파일이 있으면 맞다고 하실 때와 빼실 때의 장부들(b.others)까지 견준다 */
const taxOn = (b, p) => D.vatIn([b.book, ...b.others], p, b.shop);
/* 지금 채우는 기간과 신고할 기간. 기한이 지났어도 신고했다고 적지 않으셨으면 두 달 동안은 그 기간을 신고할 기간으로 둔다(late: 지난 날 수와 달 수).
   기한 전에 그 기간의 자료를 넣어 두신 가게만 그렇다. 기한이 지난 뒤에 처음 넣으신 자료라면 이미 신고하신 기간일 때가 대부분이라 한 해 세금 달력에만 둔다 */
function spans(b) {
  const {now, filing, late: p} = D.periods(b.today, b.kinds, b.billed), known = !filing && p && !b.data.prefs.filed[p.key] && b.data.files.some(f => f.at && dayOf(f.at) <= p.deadline && f.from <= p.to && f.to >= p.from) && b.book.within(p).length > 0;
  return {now, filing: known ? {...p, late: {days: gap(p.deadline, b.today), months: monthsPast(p.deadline, b.today)}} : filing};
}
/* 이번에 고르신 갈래(ans: 마지막 답, ids: 고르신 거래)와, 오늘 목록에 보일 갈래: 아직 정하지 않으셨거나 이번에 고르신 것 */
const roundIn = (b, p) => new Map((b.data.prefs.ack.round || []).filter(r => r.from === p.from).map(r => [r.g, {ans: r.ans, ids: new Set(r.ids)}])), chosen = (list, round) => list.filter(e => e.ask && round.has(e.group) && D.inRound(e, round.get(e.group))), shown = round => (key, es) => es.some(e => e.open || (round.has(key) && D.inRound(e, round.get(key))));
/* 여쭐 것마다 달라지는 세금은 오래 걸릴 수 있어, 화면에 줄 답을 만들기 전에 토막 내어 미리 세어 둔다 */
function* warm(b) {
  const {now, filing} = spans(b);
  for (const p of [filing, now]) if (p) { const round = roundIn(b, p), mine = chosen(b.book.within(p), round); if (mine.length) yield* b.book.trying(mine, undefined); yield* b.book.asking(p, termsIn(b, p), shown(round), k => round.get(k)); }
}
/* 보낼 글에 적는 숫자를 한 낱말로 묶은 표. 글을 쓰신 뒤에 숫자가 달라졌으면 그 글로 보내지 않는다 */
const markOf = (b, p, {vat, list} = taxOn(b, p)) => [p.key, vat.outN, vat.innN, vat.due, new Set(b.book.within(p).filter(e => e.open).map(e => e.group)).size, createHash('sha256').update(JSON.stringify([vat.over, D.formRows(list, p, vat)])).digest('base64url').slice(0, 12)].join(':');
/* 여쭌 갈래 하나에서 그 기간에 함께 정할 거래(es). id는 장부에서 고르신 거래로, 손수 개인 돈이라고 적으신 것도 다시 정하실 수 있다. only: 같은 갈래의 다른 거래는 그대로 둔다 */
function groupIn(b, group, p, id) {
  const all = b.book.within(p).filter(e => e.group === group && e.ask), bag = all.filter(D.asking), e = id === undefined ? null : all.find(x => x.id === id), es = id === undefined ? D.scopeOf(bag, roundIn(b, p).get(group)) : e ? D.reachIn(bag)(e) : [];
  return {es, only: !!e && !e.open && es.length < all.length};
}
/* 두 자료에 같은 매출이 있는지 여쭐 때는 어느 파일들인지 말한다 */
function whichFiles(b, ids) {
  // 다른 폴더에서 넣으신 두 파일은 이름이 같기도 하다. 파일의 수는 이름이 아니라 파일로 센다
  const files = [...new Set(ids)].map(id => b.data.files.find(f => f.id === id)).filter(Boolean), [x, y] = [...new Set(files.map(f => f.name))], n = files.length;
  return !n ? '' : n === 1 ? `「${x}」의 여러 표에 같은 달의 매출이 있습니다. 한쪽 매출이 다른 쪽에 다 들어 있을 때만 같은 매출로 고르세요.` : `${y ? `「${x}」 파일과 「${y}」 파일${n > 2 ? ` 등 ${n}개` : ''}` : `「${x}」라는 이름의 파일 ${n}개`}에 같은 달의 매출이 있습니다. 한쪽 매출이 다른 쪽에 다 들어 있을 때만 같은 매출로 고르세요.`;
}
/* 세금계산서를 나눠 받은 돈인지 여쭐 때는 어느 세금계산서인지 말한다 */
function whichBills(b, ids) {
  const want = new Set(ids), list = b.entries.filter(e => want.has(e.id)), n = list.length, word = list.some(e => !e.raws[0]?.free) ? '세금계산서' : '계산서', [, m, d] = (list[0]?.date || '').split('-').map(Number), g = list.reduce((s, e) => s + e.g, 0).toLocaleString('ko-KR');
  return n ? `${n === 1 ? `${m}월 ${d}일에 끊은 ${word}` : `끊으신 ${word} ${n}장`} ${g}원을 나눠 받은 돈으로 보입니다. 같은 매출이면 한 번만 셉니다.` : '';
}
/* 한 기간의 부가세와 여쭐 것 */
function half(b, p, {form = false} = {}) {
  const {book} = b, list = book.within(p), terms = termsIn(b, p), tax = taxOn(b, p), {vat} = tax, round = roundIn(b, p), mine = chosen(list, round);
  let open = 0, ruled = 0; for (const e of list) { if (e.open) open++; if (D.byRule(e)) ruled++; }
  const gaps = gapsIn(b, p, factsOf(b.data.read).months);
  return {key: p.key, part: p.part === true, from: p.from, to: p.to, deadline: p.deadline, n: list.length, vat, start: vat.due + (mine.length ? book.due(p, terms, book.tryOn(mine, undefined)) - book.due(p, terms) : 0), asks: book.asks(p, terms, shown(round), k => round.get(k)).map(({files, bills, ...q}) => ({...q, why: (files ? whichFiles(b, files) : bills ? whichBills(b, bills) : '') || q.why})), open, ruled,
    last: list.findLast(filed)?.date || '', cards: [...factsOf(b.data.read).cards].filter(m => m >= p.from.slice(0, 7) && m <= p.to.slice(0, 7)).sort().at(-1) || '',
    ...(form ? {form: D.formRows(tax.list, p, vat), mark: markOf(b, p, tax)} : {}), ...(p.late ? {late: {...p.late, fine: D.lateFine(vat.due, p.late)}} : {}), ...(gaps ? {gaps} : {})};
}
/* 합친 거래 하나의 본보기. 카드 매출과 통장처럼 파일 둘에 있던 것이 먼저다 */
function pairOf(entries) {
  const two = e => e.raws.length > 1 && e.io !== 'move' && e.io !== 'tax' && e.raws.some(r => r.kind !== e.raws[0].kind), e = entries.findLast(x => x.got && x.raws.length === 2 && two(x)) || entries.findLast(two);
  if (!e) return null;
  const kinds = [...new Set(e.raws.map(r => r.kind))].slice(0, 2);
  return {date: e.date, name: e.name, g: e.g, from: kinds.map(k => { const r = e.raws.find(x => x.kind === k); return {kind: k, name: r.name || e.name, g: k === 'bank' && e.got ? e.got : r.g}; })};
}
/* 오늘 목록의 한 판. s: 읽는 중인 것과 여쭙는 표를 쥔 자리. paid: 통장이나 한 해 세금 달력에서 낸 것이 확인된 부가세의 기간 */
function snapshotOf(b, s, talk, paid = new Set()) {
  const {today, data, entries, book} = b, p = data.prefs, facts = factsOf(data.read), month = today.slice(0, 7), day = Number(today.slice(8)), before = D.monthShift(month, -1), past = String(Number(today.slice(0, 4)) - 1);
  const {now, filing} = spans(b), cover = !!filing && book.within(filing).length > 0, live = cover && !p.filed[filing.key] && !(filing.late && paid.has(filing.key)) ? half(b, filing, {form: true}) : null, cur = half(b, now);
  // 달마다 16일에 앞 달의 파일을 청한다. 앞 달의 것이 하나도 없으면 month, 달이 다 가기 전에 받은 것뿐인 자료가 있으면 rest다(since: 무엇을 언제 받으셨는가). 신고할 기간에 드는 달은 신고 줄이 빠진 파일을 말하니 거기서만 말한다
  const quiet = day < 16 || p.skip.files === month || !!live?.gaps?.sure && before + '-01' <= live.to, since = quiet || facts.last < before + '-01' ? null : cutIn(data.files, before);
  let span = 0, m = ''; for (const e of entries) if (filed(e) && !e.date.startsWith(m || '-')) { m = e.date.slice(0, 7); span++; }
  const filled = [...facts.months].filter(m => m.startsWith(past)).map(m => Number(m.slice(5))).sort((x, y) => x - y);
  // 확인하신 뒤에는 금액이 크게 달라지거나, 문을 연 달을 새로 여쭐 때만 다시 보인다
  const ack = p.ack.vat, moved = !ack || ack.key !== cur.key || ack.month !== month || Math.abs(ack.due - cur.vat.due) >= Math.max(50000, ack.due * .1) || (!!cur.vat.when && cur.vat.when !== ack.when);
  return {ok: true, today, on: entries.length > 0, kind: {type: b.kind, known: b.known, runs: Array.isArray(b.kinds) ? b.kinds.length : 1, rate: p.rate, corp: b.shop.corp, trade: p.trade, born: p.born, no: p.owner.no, name: p.owner.name}, now: cur, filing: live,
    need: !data.read.length ? (p.skip.files === month ? '' : 'first') : quiet ? '' : facts.last < before + '-01' ? 'month' : since ? 'rest' : '', since,
    showVat: cur.n > 0 && cur.vat.kind !== 'free' && !live && moved, cover, span, pair: pairOf(entries), talk, year: Number(today.slice(5, 7)) <= 5 && filled.length > 0 && filled.length < 12 && p.skip.year !== past ? {year: past, filled} : null,
    reading: s.reading, last: p.last || null, unknown: [...s.unknown.values()].map(u => ({id: u.id, name: u.name, head: u.head, sample: u.sample, ...(u.at ? {at: u.at} : {}), ...(u.either ? {either: true} : {}), ...(u.again ? {again: true} : {})})),
    // 읽은 금액이 맞는지 여쭐 파일. 여쭐 표에서 읽은 금액만 달마다 더해 보인다. 같은 파일에 이미 아는 표가 있어도 섞지 않고, 여쭐 표가 둘 이상이면 표마다(tab) 나눠 보인다
    doubts: data.files.filter(f => data.doubt.has(f.id)).map(f => { const list = data.doubt.get(f.id); return {id: f.id, name: f.name, off: list.some(d => d.off), months: list.flatMap(d => d.months.map(m => (list.length > 1 ? {...m, tab: d.tab + 1} : m)))}; }),
    tally: book.tally(data.raws.length), have: KINDS.map(kind => ({kind, ...(facts.kinds.get(kind) || {n: 0, from: '', to: ''})})),
    left: D.months(book.within(live || now), b.kinds).reduce((n, m) => n + m.left, 0), watch: p.watch.on, rule: p.rule, mail: p.mail, ack: ack || null,
    pays: data.pays.filter(x => x.state === 'wait').map(x => ({id: x.id, name: x.name, work: x.work, pay: x.pay, ...D.wage(x.pay, today, x.keep), due: D.wageDue(today), ...(x.keep ? {keep: x.keep} : {})})), wageMonths: [0, 1, 2].map(n => { const m = D.monthShift(month, -n); return {month: m, rate: D.wageRate(m + '-01'), due: D.wageDue(m + '-01').tax}; }), names: [...new Set(data.pays.map(x => x.name))].slice(0, 8)};
}

/* 거래 하나가 어느 파일의 몇째 줄에서 왔는가. 같은 줄이 다른 파일에도 있으면(also), 또는 같은 합계를 다시 받으셨으면(more) 그 파일도 함께 보여 하나씩 뺄 수 있게 한다. 줄이 많으면 열둘까지만 보이되, 처음 나오는 파일은 빠뜨리지 않는다 */
function rawsFor(e, files, more = []) {
  const all = [...e.raws, ...more.map(r => ({...r, twin: true}))].flatMap(r => (r.also ? [r, ...r.also.map(x => ({...r, ...x, twin: true}))] : [r])), met = new Set(), show = all.length < 13 ? all : all.filter((r, i) => { const first = !met.has(r.file); met.add(r.file); return i < 12 || (first && met.size <= 200); });
  return {raws: show.map(r => ({kind: r.kind, line: r.line || 0, file: files.get(r.file) || '', fid: files.has(r.file) ? r.file : '', cash: !!r.cash, date: r.date, g: r.g, name: r.name || '', ...(r.twin ? {twin: true} : {}), ...(r.part ? {part: r.part, ref: r.id.slice(r.part.length + 1)} : {})})), many: all.length - show.length};
}
/* 장부 자리: 한 해의 거래 전부. goods: 내 가게에 적으신 상품. 다시 받으신 합계(into)는 대신 세는 거래에 접어 넣는다 */
function yearOf(b, want, goods) {
  const years = [...new Set(b.entries.map(e => e.date.slice(0, 4)))].sort(), year = years.includes(want) ? want : years.at(-1) || b.today.slice(0, 4), files = new Map(b.data.files.map(f => [f.id, f.name])), all = b.book.within({from: year + '-01-01', to: year + '-12-31'}), asks = {}; let told = 0;
  const ids = new Set(all.map(e => e.id)), again = new Map(), folded = e => !!e.into && ids.has(e.into); for (const e of all) if (folded(e)) again.set(e.into, [...(again.get(e.into) || []), ...e.raws]);
  // 거래마다 그 물음에 답하실 때 함께 정할 거래의 수(n)와 표(mark). only면 이 거래만 바꾼다(groupIn과 같은 거래들이다)
  const bags = new Map(), marks = new Map();
  for (const e of all) if (e.ask) { const k = D.periodOf(e.date, b.kinds).key + '|' + e.group; let x = bags.get(k); if (!x) bags.set(k, x = {n: 0, bag: []}); x.n++; if (D.asking(e)) x.bag.push(e); marks.set(e, x); }
  for (const x of bags.values()) { x.reach = D.reachIn(x.bag); x.seen = new Map(); }
  // 물음의 설명(asks)은 함께 정할 거래마다 하나다. 같은 갈래라도 달마다 견준 파일이 다를 수 있다
  const asked = e => {
    const x = marks.get(e), es = x.reach(e); let had = x.seen.get(es);
    if (!had) { const q = D.ASKS[e.ask], say = e.group + '#' + told++; x.seen.set(es, had = {mark: D.markOf(es), say}); asks[say] = {type: e.ask, why: (e.ask === 'twice' ? whichFiles(b, es.flatMap(y => [y.raws[0].file, ...(y.mates || [])])) : e.ask === 'split' ? whichBills(b, es.flatMap(y => y.bills)) : '') || q.why, a: q.a, b: q.b}; }
    return {...had, n: es.length, ...(!e.open && es.length < x.n ? {only: true} : {})};
  };
  return {ok: true, year, years, today: b.today, wageRate: D.wageRate(b.today), kind: D.kindAt(b.kinds, year === b.today.slice(0, 4) ? b.today : year + '-12-31'), months: D.months(all, b.kinds), asks, cats: {in: ['매출', ...goods.filter(x => x !== '매출'), '지원금'], out: D.OUT_CATS},
    rows: all.filter(e => !folded(e)).map(e => ({id: e.id, date: e.date, name: e.name, io: e.io, cat: e.cat, g: e.g, vat: e.vat, ded: e.ded, own: e.own, open: !!e.open, hold: !!e.hold, why: e.why || (e.io === 'in' && e.raws[0]?.doubt ? UNSEEN : ''), note: e.note && e.note !== e.name ? e.note : '', net: D.net(e, D.kindAt(b.kinds, e.date) !== 'normal'),
      ...(e.got ? {got: e.got} : {}), ...(e.in ? {in: e.in} : {}), ...(e.cut ? {cut: e.cut} : {}), ...(e.dues ? {dues: {...e.dues[0], to: e.dues.at(-1).date, n: e.dues.length, ...(e.dues.some(x => x.name !== e.dues[0].name) ? {many: true} : {})}} : {}), ...(e.apart ? {apart: true} : {}), ...(e.wait ? {wait: true} : {}), ...(e.slip ? {slip: true} : {}), ...(D.canAid(e) ? {aid: true} : {}), ...(e.free ? {free: true} : {}), ...(e.calc ? {calc: e.calc} : {}), ...(e.mine ? {mine: true} : {}), ...(e.part ? {part: e.part, ref: e.id.slice(e.part.length + 1), say: e.say || ''} : e.pay ? {pay: true} : {}), ...(e.prepaid ? {prepaid: true} : {}), ...(D.byRule(e) ? {ruled: true} : {}), ...(e.count ? {count: e.count} : {}),
      ...(e.ask ? {ask: e.ask, group: e.group, pick: e.pick || '', ...asked(e)} : {}), ...rawsFor(e, files, again.get(e.id))}))};
}
module.exports = {whichFiles, taxOn, warm, snapshotOf, yearOf, spans, termsIn, factsOf, markOf, groupIn};
