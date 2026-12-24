'use strict';
// 솔리오 장부의 둘째 단계: 카드와 현금영수증 매출. 같은 매출이 여러 자료에 있는 달에 무엇을 셀지 정하고, 취소한 매출의 짝을 찾는다.
// 자료가 겹치는지를 정하는 자리는 장부에서 여기(weigh) 하나다. 같은 매출이라고 아는 자료끼리 줄을 긋고, 줄로 이어지지 않은 자료들을 더한 값이 가장 큰 것만 센다.
// 묻지 않고 줄을 긋는 것은 둘이다: 승인번호가 같은 결제와, 가게의 매출을 다 담은 홈택스의 합계. 금액이 같은 것은 우연일 수 있어 여쭙고, 정하시기 전에는 다 센다.
// 답하실수록 줄은 늘기만 해서, 정하시기 전에 센 매출이 정하신 뒤보다 적은 일이 없다.
const {createHash} = require('node:crypto');
const {gap, monthEnd, index, sum} = require('./solio-tax-days.cjs');
const {coOf, issuerOf, vague, apart, differs, apKey} = require('./solio-tax-words.cjs');
const {entry, inVat, mixedIn, before, closest, apOf, UNSEEN} = require('./solio-tax-papers.cjs');

/* 견준 상대를 가리키는 짧은 표 */
const markOf = rows => createHash('sha256').update(rows.map(r => r.id).sort().join()).digest('base64url').slice(0, 16);
const total = list => sum(list, r => r.g), summed = r => !!(r.month || r.sum);
const TWICE = '다른 파일에 이미 적은 매출', LISTED = '건별로 이미 적은 매출', IN_TOTAL = '더 큰 합계에 든 매출';
const BOTH = '모두', AGENT = '대행';

/* 승인번호와 금액이 같고 며칠 안이면 같은 결제다. 모양이 다른 두 파일에 함께 있으면 카드사가 적힌 쪽만 센다. 한 번호로 같은 금액을 두 번 물리기도 해서, 한 줄은 다른 파일의 한 줄하고만 짝이 된다. 이미 짝이 된 줄(kin) 모두와 카드사가 어긋나지 않아야 한다.
   fill: 남긴 줄에 없고 뺀 줄에만 적힌 면세, 세액, 수수료. heirs: 뺀 줄에 정하신 것(개인 돈, 분류, 답)을 물려받을 남긴 줄. 카드사가 적힌 파일이 나중에 와도 앞에서 정하신 것이 그대로다 */
function sameSlips(rows, out, fill, heirs) {
  for (const list of index(rows.filter(r => !r.month && r.ap), r => r.kind + '|' + apKey(r.ap) + '|' + r.g).values()) if (list.length > 1) {
    const at = [...list].sort((a, b) => !!a.doubt - !!b.doubt || vague(a) - vague(b) || (a.date + a.id < b.date + b.id ? -1 : 1)), met = new Set(), kin = new Map(at.map(r => [r.id, [r]]));
    at.forEach((r, i) => {
      const x = at.slice(0, i).find(y => !out.has(y.id) && y.src !== r.src && !met.has(y.id + '|' + r.src) && Math.abs(gap(y.date, r.date)) <= 7 && kin.get(y.id).every(z => !differs(z, r)));
      if (!x) return;
      met.add(x.id + '|' + r.src); kin.get(x.id).push(r); out.set(r.id, TWICE);
      if (!heirs.has(x.id)) heirs.set(x.id, []); heirs.get(x.id).push(r.id);
      const had = {...x, ...fill.get(x.id)}, more = {}; for (const k of ['vat', 'fee']) if ((had[k] ?? null) === null && (r[k] ?? null) !== null) more[k] = r[k];
      if (r.free && !had.free && !had.vat) Object.assign(more, {free: true, vat: 0});
      if (r.taxed && !had.taxed && (more.vat ?? had.vat) === r.vat) Object.assign(more, {mix: true, taxed: r.taxed});
      fill.set(x.id, {...fill.get(x.id), ...more});
    });
  }
}

/* 자료 하나. 건별은 같은 모양의 표끼리 한 자료고(같은 줄은 열쇠로 이미 하나가 됐다), 합계는 시트마다 한 자료다 */
const sourceOf = r => (summed(r) ? [r.file || '', r.tab || 0, r.src || ''].join('#') : r.src || '');
/* 한 달에 든 한 자료의 한 카드사 몫(part). narrow: 한 매장(1)이나 한 카드사(2)만 담은 자료인가. sure: 줄마다 승인번호가 있어 같은 결제를 이미 다 가려낸 건별인가 */
function partOf(rows, narrow) {
  const [r] = rows, files = new Set(rows.map(x => x.file || ''));
  return {rows, narrow, g: total(rows), due: sum(rows, r => dueOf(r)), from: sourceOf(r), src: r.src || '', many: summed(r), month: !!r.month, via: r.via || '', co: issuerOf(r.card), cover: !!r.cover, sure: !summed(r) && rows.every(x => x.ap),
    file: files.size === 1 ? [...files][0] : null, stores: rows.every(x => x.store) ? new Set(rows.map(x => x.store)) : null};
}
/* 견주는 차례. 넓게 담은 자료가 먼저고 좁게 담은 자료가 나중이다: 카드사와 매장을 두루 담은 것, 한 매장이나 한 카드사만 담은 것, 그 뒤에 홈택스의 신용카드 합계, 결제대행까지 든 합계(모두), 결제대행이다.
   그래야 단말기 자료에 든 현대카드와 들지 않은 네이버페이를 따로 여쭌다. 거꾸로 세우면 물음 하나가 둘을 함께 묶어, 같은 매출이라는 답 하나에 네이버페이까지 빠진다.
   그 안에서는 건별이 합계보다 먼저고, 그다음은 표의 모양 차례라 파일을 넣은 차례와 상관없고 달마다 따로 받은 파일도 늘 같은 쪽을 여쭙는다.
   취소가 더 많아 다 더하면 빼기가 되는 몫은 맨 뒤다. 여쭙지 않고 매출이나 부가세가 붙는 금액을 덜어 두면 안 된다 */
const rankOf = p => [Math.max(0, -p.due), Math.max(0, -p.g), p.via === BOTH ? 3 : p.via ? 4 : p.cover ? 2 : 0, p.via === AGENT ? 1 : 0, p.narrow, p.many ? (p.month ? 2 : 1) : 0, p.src, p.from, p.co];
const byRank = (a, b) => { const x = rankOf(a), y = rankOf(b), i = x.findIndex((v, n) => v !== y[n]); return i < 0 ? 0 : x[i] < y[i] ? -1 : 1; };
/* 두 몫에 같은 매출이 들어 있을 수 있는가. 카드사가 서로 다르거나, 신용카드와 결제대행처럼 갈래가 다르거나, 한 파일에서 매장이 다르면 아니다. 다른 파일이면 매장을 적는 방법만 다를 수도 있다 */
const sameWay = (a, b) => a === b || a === BOTH || b === BOTH || (!!a && !!b && (a === AGENT || b === AGENT));
/* 묻지 않고 같은 매출로 보는 짝인가. 홈택스 합계에는 가게의 신용카드 매출이 다 들어 있다. 결제대행의 매출은 늦게 올라오거나 빠지기도 해서 여쭙는다 */
const holds = (x, y) => (x.cover && (y.cover || y.via === x.via || !y.via)) || (y.cover && (x.via === y.via || !x.via));
const touch = (x, y) => x.from !== y.from && !(x.sure && y.sure) && !apart(x.co, y.co) && sameWay(x.via, y.via) && !(x.stores && y.stores && x.file !== null && x.file === y.file && ![...x.stores].some(s => y.stores.has(s)));

/* 줄로 이어지지 않은 몫들을 더한 값이 가장 큰 묶음. 값(size)은 앞의 숫자부터 견주고, 같으면 견주는 차례가 앞선 몫이 든 쪽이다.
   가장 많이 이어진 몫을 넣는 쪽과 빼는 쪽으로 나눠 보고, 서로 닿지 않게 갈라지면 저마다 따로 푼다. 넣을 수 있는데 빼 둔 몫은 남기지 않는다. 자료가 아주 많이 얽혀 다 못 보면(steps) 큰 것부터 담는다 */
const sizeOf = l => l.reduce((a, n) => a.map((v, i) => v + n.size[i]), [0, 0]), first = l => Math.min(...l.map(n => n.i));
const better = (a, b) => { const x = sizeOf(a), y = sizeOf(b), i = x.findIndex((v, n) => v !== y[n]); return i < 0 ? first(a) < first(b) : x[i] > y[i]; };
function largest(nodes, room = {steps: 20000}) {
  if (nodes.length < 2) return nodes;
  const left = new Set(nodes), parts = [];
  for (const n of nodes) if (left.delete(n)) { const l = [n]; for (const x of l) for (const y of x.near) if (left.delete(y)) l.push(y); parts.push(l); }
  if (parts.length > 1) return parts.flatMap(l => largest(l, room));
  if (--room.steps < 0) { const on = []; for (const n of [...nodes].sort((a, b) => (better([a], [b]) ? -1 : 1))) if (!on.some(x => x.near.has(n))) on.push(n); return on; }
  const all = new Set(nodes), degree = n => { let d = 0; for (const x of n.near) if (all.has(x)) d++; return d; }, top = nodes.reduce((a, n) => (degree(n) > degree(a) ? n : a));
  const on = [top, ...largest(nodes.filter(n => n !== top && !top.near.has(n)), room)], off = largest(nodes.filter(n => n !== top), room);
  return !off.some(n => n.near.has(top)) || better(on, off) ? on : off;
}
/* 부가세가 붙는 금액. 가게가 아니라 국세청이 끊은 현금영수증(승인번호가 Z0부터 Z3)은 발행 공제가 없다 */
/* told: 세액이 0원인 줄에 하신 답. 정하시기 전에는 판 것은 과세로 본다. 달마다 합친 취소는 무엇을 물렸는지 몰라 부가세를 덜지 않는다 */
const taxable = r => (r.free ? 0 : mixedIn(r) ? r.taxed ?? r.vat * 11 : r.g), dueOf = (r, told) => (r.zero && !r.free && (told ? told === 'free' : r.g < 0 && r.month) ? 0 : taxable(r)), byTax = r => r.kind === 'cash' && /^z[0-3]/i.test(r.ap || '');

/* 한 달의 한 갈래(카드나 현금영수증)에 자료가 여럿일 때 무엇을 셀지 정한다. parts: 견주는 차례로 선 몫. said(id, 여쭌 것): 하신 답.
   앞선 자료와 같은 매출이라고 하신 줄(yes)은 그 자료들과 잇고, 그 밖의 줄(rest)은 잇지 않는다. 홈택스 합계와 거기에 든 자료는 묻지 않고 잇는다(holds).
   정하시기 전의 취소 줄은 매출을 덜지 않으니 0원으로 견준다. 정하지 않으신 것이 남아 있으면 부가세가 붙는 금액부터 견주어 세금이 더 나오는 쪽을 센다. 세액이 0원인 것을 면세라고 이미 정하셨으면 그대로 따른다(said의 둘째 값이 없으면 그 답을 묻는 것이다).
   out: 세지 않을 줄과 그 까닭. maybe: 여쭐 줄과 그 갈래. 답하신 줄은 세지 않게 되어도(beat) 답을 바꾸실 수 있게 여쭌 것으로 남긴다. 세지 않는 줄은 어떻게 답하셔도 세금이 그대로라 여쭙지 않는다.
   cuts: 대신 세는 합계에서 발행 공제를 뺄 금액 */
function weigh(parts, said, {out, maybe, cuts}) {
  const nodes = [], asks = new Map(); let open = parts.some(x => x.rows.some(z => z.zero && !z.free && !said(z.id, null)));
  const join = (a, b) => { a.near.add(b); b.near.add(a); }, put = (x, rows, worth) => { const n = {x, i: nodes.length, rows, worth, near: new Set()}; if (rows.length) nodes.push(n); return n; };
  parts.forEach((x, i) => {
    const mates = parts.slice(0, i).filter(y => touch(x, y) && !holds(x, y)); if (!mates.length) { put(x, x.rows, () => 1); return; }
    const [r] = x.rows, half = r.date.slice(0, 4) + (r.date.slice(5, 7) < '07' ? 'H1' : 'H2'), near = mates.flatMap(y => y.rows), q = {group: `f:${r.kind}:${half}:${x.src}${x.many ? 'm' : ''}`, to: markOf(near), mates: [...new Set(near.map(z => z.file || ''))]};
    const told = new Map(x.rows.map(z => [z, said(z.id, q)])), before = nodes.filter(n => mates.includes(n.x)); for (const [z, v] of told) { asks.set(z.id, [q, v]); if (!v) open = true; }
    const yes = put(x, x.rows.filter(z => told.get(z) === 'same'), () => 1); if (yes.rows.length) for (const n of before) join(yes, n);
    put(x, x.rows.filter(z => told.get(z) !== 'same'), z => (z.g > 0 || told.get(z) ? 1 : 0));
  });
  for (const n of nodes) if (n.x.cover) for (const m of nodes) if (m !== n && touch(n.x, m.x) && holds(n.x, m.x)) join(n, m);
  for (const n of nodes) { const g = sum(n.rows, z => n.worth(z) * z.g); n.size = open ? [sum(n.rows, z => n.worth(z) * dueOf(z, z.zero ? said(z.id, null) : '')), g] : [g, 0]; }
  const on = new Set(largest(nodes));
  for (const n of nodes) {
    const heads = [...n.near].filter(m => on.has(m)), many = heads.some(m => m.x.many), why = n.x.many === many ? TWICE : many ? IN_TOTAL : LISTED;
    // 합계에 든 현금영수증 낱낱은 매출로는 세지 않아도 통장에 들어온 돈의 짝은 된다
    const inside = n.x.rows[0].kind === 'cash' && !n.x.many && many;
    for (const z of n.rows) { const [q, v] = asks.get(z.id) || []; if (on.has(n)) { if (q) maybe.set(z.id, q); } else if (v) maybe.set(z.id, {...q, beat: why, ...(inside ? {inside} : {})}); else out.set(z.id, why); }
    // 국세청이 끊은 현금영수증이 합계에 들었으면, 그만큼은 합계에서도 발행 공제를 하지 않는다
    const worth = z => dueOf(z, z.zero ? said(z.id, null) : ''); let left = on.has(n) ? 0 : sum(n.rows, z => (byTax(z) ? worth(z) : 0));
    for (const m of heads) for (const z of m.rows) { const g = Math.min(left, Math.max(0, worth(z)) - (cuts.get(z.id) || 0)); if (g > 0) { cuts.set(z.id, (cuts.get(z.id) || 0) + g); left -= g; } }
  }
}

/* 답에 기대지 않는 몫. 자료가 그대로면 한 번만 한다. cells: 자료가 둘 이상인 달과 갈래 */
function* sortSlips(slips) {
  // 읽은 금액을 확인하시기 전에는 취소한 줄로 매출을 덜지 않는다
  const out = new Map(slips.filter(r => r.doubt && r.g < 0).map(r => [r.id, UNSEEN])), fill = new Map(), heirs = new Map(), into = new Map();
  sameSlips(slips, out, fill, heirs); yield;
  // 홈택스 합계를 다시 받으셨으면 달마다 큰 쪽 하나만 남긴다. 앞에서 정하신 것은 남긴 줄이 물려받는다
  for (const list of index(slips.filter(r => r.cover), r => [r.kind, r.date.slice(0, 7), r.via || ''].join('|')).values()) {
    const [top, ...rest] = [...index(list, sourceOf).values()].sort((a, b) => total(b) - total(a) || (sourceOf(a[0]) < sourceOf(b[0]) ? -1 : 1));
    for (const r of rest.flat()) { out.set(r.id, TWICE); const to = top.find(x => !x.free === !r.free && !x.zero === !r.zero); if (to) { into.set(r.id, to.id); if (!heirs.has(to.id)) heirs.set(to.id, []); heirs.get(to.id).push(r.id); } }
  }
  yield;
  // 한 카드사나 한 매장만 담은 자료인가. 달마다 보면 우연히 하나만 있을 수 있어, 받은 자료 전체로 본다
  const narrow = new Map([...index(slips, sourceOf)].map(([from, l]) => [from, (l.every(r => r.store) && new Set(l.map(r => r.store)).size === 1 ? 1 : 0) + (new Set(l.map(r => issuerOf(r.card))).size === 1 && issuerOf(l[0].card) ? 2 : 0)]));
  const cells = [...index(slips.filter(r => !out.has(r.id)), r => r.kind + '|' + r.date.slice(0, 7)).values()].map(rows => [...index(rows, r => [sourceOf(r), r.via || '', issuerOf(r.card)].join('|')).values()].map(l => partOf(l, narrow.get(sourceOf(l[0])))).sort(byRank)).filter(parts => new Set(parts.map(p => p.from)).size > 1);
  yield;
  return {rows: slips.map(r => (fill.has(r.id) ? {...r, ...fill.get(r.id)} : r)), out, cells, heirs, into, made: new Map(), plain: []};
}
/* 매출 줄 하나를 거래로. out: 세지 않는 까닭, q: 여쭐 갈래(beat가 있으면 답하셨어도 다른 자료가 더 커서 세지 않는 것). inside: 매출로는 합계가 세지만, 통장에 들어온 돈과는 이 낱낱이 짝이 되는 현금영수증. into: 다시 받으신 홈택스 합계면, 대신 세는 줄의 열쇠. 장부 화면은 둘을 한 거래로 보인다.
   uncut: 매출이지만 발행 공제는 없는 금액. 국세청이 끊은 현금영수증과 읽은 금액을 아직 확인하지 않으신 것은 모두(true)이고, 국세청이 끊은 것이 든 합계는 그만큼(cut)이다 */
function slipEntry(r, out, q, into, cut) {
  const cash = r.kind === 'cash', word = cash ? '현금영수증' : '카드';
  const base = {name: r.month ? `${Number(r.month.slice(5))}월 ${word} 매출` : !cash && coOf(r.card) ? `${r.card} 매출` : `${word} 매출`, date: r.month ? monthEnd(r.month) : r.date, count: r.count, cat: '매출'};
  if (out) return entry(r, {...base, io: 'move', why: out, ...(cash && !summed(r) && out === IN_TOTAL ? {inside: true} : {}), ...(into ? {into} : {})});
  return entry(r, {...base, io: 'in', vat: r.free ? 0 : r.vat ?? inVat(r.g), slip: true, month: r.month, ...(byTax(r) || r.doubt ? {uncut: true} : cut ? {uncut: cut} : {}), ...(mixedIn(r) ? {mix: true, ...(r.taxed ? {taxed: r.taxed} : {})} : {}), ...(r.free ? {free: true, why: '면세'} : {}), ...(q ? {ask: 'twice', group: q.group, twin: q.to, mates: q.mates, ...(q.beat ? {beat: q.beat} : {}), ...(q.inside ? {inside: true} : {})} : {})});
}
/* said(id, 여쭌 것): 그 줄에 하신 답. 여쭌 것이 없으면 세액 0원 물음의 답이다.
   → list: 거래. copies: 답하신 뒤에 다른 자료가 더 커서 세지 않는 거래의 열쇠. 통장 입금을 덮지도, 물린 짝이 되지도 않는다.
   backs: 매출마다 물린 날과 금액. sale: 물린 매출의 짝. guess: 가장 가깝다는 것만으로 고른 짝. 한 번 만든 거래는 줄마다 기억해 두고 그대로 다시 쓴다(plain, made) */
function* sales(base, said) {
  const out = new Map(base.out), maybe = new Map(), cuts = new Map(), {made} = base;
  let n = 0; for (const parts of base.cells) { weigh(parts, said, {out, maybe, cuts}); if (!(++n % 12)) yield; }
  const list = base.rows.map((r, i) => {
    const why = out.get(r.id) || '', q = why ? null : maybe.get(r.id), cut = why || q?.beat ? 0 : cuts.get(r.id) || 0;
    if (!why && !q && !cut) return (base.plain[i] ||= slipEntry(r, ''));
    const key = [r.id, why, cut, ...(q ? [q.group, q.to, q.beat || '', q.inside ? 1 : 0] : [])].join('|');
    let e = made.get(key); if (!e) made.set(key, e = slipEntry(r, why, q, base.into.get(r.id), cut)); return e;
  });
  yield;
  const copies = new Set([...maybe].filter(([id, q]) => q.beat && !out.has(id)).map(([id]) => id));
  const got = cancels(list.filter(e => e.slip && !e.month && !copies.has(e.id))), inside = list.filter(e => e.inside);
  if (inside.length) for (const [e, l] of cancels(inside).backs) got.backs.set(e, l);
  return {list, copies, ...got};
}
/* 취소한 매출은 앞의 매출에서 덜어 둔다. 취소돼 들어오지 않을 돈이 다른 입금을 덮지 않는다 */
function cancels(slips) {
  const backs = new Map(), sale = new Map(), guess = new Map(), minus = slips.filter(e => e.g < 0);
  if (!minus.length) return {backs, sale, guess};
  const company = e => e.raws[0].kind + '|' + coOf(e.raws[0].card), plus = slips.filter(e => e.g > 0), left = e => e.g - sum(backs.get(e) || [], c => c.g);
  const keys = [e => e.raws[0].kind + '|' + (apOf(e) || '?' + e.id), e => company(e) + '|' + Math.abs(e.g), e => e.raws[0].kind + '|' + Math.abs(e.g), company].map(key => [key, index(plus, key)]);
  // 승인번호가 같은 것, 카드사와 금액이 같은 것, 한쪽에 카드사가 적히지 않았고 금액이 같은 것, 그 앞의 가장 가까운 것 차례로 찾는다. 확실한 짝부터 모두 정하고 나서 다음으로 넘어간다. 세액이 적힌 취소는 승인번호가 같을 때만 면세 매출의 것으로 본다
  for (const [i, [key, at]] of keys.entries()) for (const c of minus) if (!sale.has(c)) {
    const from = closest(at.get(key(c)), e => (i ? before(e, c) : e.date <= c.date) && left(e) >= -c.g && !(i && e.free && c.raws[0].vat) && !differs(e, c, true), c);
    if (!from) continue;
    backs.set(from, [...(backs.get(from) || []), {date: c.date, g: -c.g}]);
    // 가장 가깝다는 것만으로 고른 매출은 무엇을 물렸는지까지 말해 주지 않는다. 다만 그 매출을 세지 않기로 하셨는지는 답을 입힐 때 본다
    (i < 3 ? sale : guess).set(c, from);
  }
  return {backs, sale, guess};
}
module.exports = {sortSlips, sales, cancels};
