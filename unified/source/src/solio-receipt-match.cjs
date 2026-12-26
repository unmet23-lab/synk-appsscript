'use strict';
// 종이 영수증과 같은 결제를 찾는다(2026-12-24). 홈택스와 카드사 파일에 이미 있는 결제, 통장에서 나간 그 돈, 두 번 찍은 같은 영수증을 알아본다. 파일과 화면은 모른다.
// 글자 인식은 승인번호의 한두 글자와 날짜를 틀린다. 그래서 꼭 같은지가 아니라 얼마나 닿는지로 본다. 다른 결제라는 근거가 없으면 같은 결제로 본다. 두 번 세면 부가세를 두 번 빼게 되고, 한 번만 세면 세금이 더 나올 뿐이라 사장님이 「다른 거래입니다」로 고치실 수 있다.
// 카드 내역과 계산서에서 같은 결제로 본 영수증은 장부의 줄로 내지 않는다. 파일의 줄과 합치게 두면, 잘못 읽은 부가세가 파일의 바른 값을 깎는다(solio-tax-papers.cjs의 joined).
// 통장의 출금은 증빙이 아니라서 영수증을 장부에 적고, 그 출금과 한 건으로 합치게 받은 사람 이름을 함께 준다(solio-tax-bank.cjs의 attach).
const {gap} = require('./solio-tax-days.cjs');
const {near, clash, apKey, sureCo, sureOf, told, taxLine, billLine, OWN_MOVE, LOAN} = require('./solio-tax-words.cjs');
const {alike, sameName} = require('./solio-receipt-read.cjs');
const {PAYS, isPlain} = require('./solio-receipt-tax.cjs');

/* 카드 내역에 가게 대신 적히는 결제대행 회사. 그런 줄의 이름과 번호는 산 곳의 것이 아니다 */
const AGENT = /토스페이먼츠|토스플레이스|비바리퍼블리카|나이스페이|nice\s*pay|kcp|케이씨피|이니시스|inicis|네이버\s*(?:페이|파이낸셜)|카카오페이|쿠팡페이|페이코|payco|다날|헥토파이낸셜|세틀뱅크|스마트로|ksnet|케이에스넷|한국정보통신|kicc/i;
const isNote = pay => pay === 'bill' || pay === 'note', sameShop = (a, b) => (!!a.no && a.no === b.no) || near(a.name, b.name);
/* 꼭 같은 곳인가. 「다이소 강남점」과 「다이소 홍대점」처럼 번호가 서로 다르면 이름이 닿아도 다른 곳이다 */
const oneShop = (a, b) => (a.no && b.no ? a.no === b.no : near(a.name, b.name));
/* 장부에 비용으로만 적는 영수증인가(solio-receipt-tax.cjs의 fateOf). 카드 전표와 계산서는 저마다 장부의 줄이 되어 장부가 한 건으로 묶지만, 이런 것은 장부가 계산서나 돌려받은 돈과 묶지 못한다. 그래서 이 갈래가 짝을 찾아 준다 */
const lone = x => !x.back && (isPlain(x.pay) || x.pay === 'home' || x.cat === '접대');
/* 계산서(bill)와, 그 대금을 내셨거나 함께 받으신 영수증의 날이 닿는가. 계산서는 늦게 끊기도 하고, 외상으로 산 것은 석 달 뒤에 내기도 한다. 장부가 계산서와 카드 결제를 묶는 날과 같다(solio-tax-papers.cjs의 spending). no: 사업자번호가 같은가 */
const paidIn = (bill, x, no) => { const n = gap(bill.date, x.date); return Math.abs(n) <= 45 || (no && !isPlain(x.pay) && n > 0 && n <= 100); };
/* 승인번호와 금액이 꼭 같으면 날짜를 잘못 읽은 것이다. 한 자리만 틀려도 한 달 가까이 벌어진다 */
const MONTH = 31, NONE = Object.freeze([]), min = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/* 파일의 줄을 금액마다. 달이나 하루의 합계는 결제 하나가 아니라 뺀다. 세금과 카드값으로 나간 돈도 뺀다. 같은 목록이면 한 번만 만든다 */
const TABLES = new WeakMap();
function tableOf(raws) {
  let m = TABLES.get(raws); if (m) return m;
  TABLES.set(raws, m = new Map());
  for (const r of raws) if ((r.kind === 'biz' || r.kind === 'ii' || (r.kind === 'bank' && r.dir === 'out' && !taxLine(r) && !billLine(r))) && !r.month && !r.sum && !r.part) { const l = m.get(r.g); if (l) l.push(r); else m.set(r.g, [r]); }
  return m;
}
/* 그 금액의 결제 하나하나(자리). 같은 결제가 홈택스와 카드사 파일에 함께 있으면 한 자리다. 장부가 한 결제로 합치는 차례와 조건을 그대로 따른다(solio-tax-papers.cjs의 papers와 payments). 어긋나면 시험이 알린다 */
const SEATS = new WeakMap();
function seatsOf(rows) {
  let list = SEATS.get(rows); if (list) return list;
  const at = new Map(), when = r => r.date + (r.time || '') + r.id; SEATS.set(rows, list = []);
  for (const r of [...rows].sort((a, b) => !!a.doubt - !!b.doubt || (when(a) < when(b) ? -1 : 1))) {
    const k = `${r.kind}|${r.date}|${!!r.cash}`, met = at.get(k) || at.set(k, []).get(k), was = r.kind === 'biz' && met.find(s => !s.src.has(r.src) && !clash({raws: s.rows}, r) && s.rows.some(y => (r.no && y.no === r.no) || near(y.name, r.name)));
    if (was) { was.src.add(r.src); was.rows.push(r); } else { const s = {kind: r.kind, date: r.date, src: new Set([r.src]), rows: [r]}; met.push(s); list.push(s); }
  }
  return list;
}
/* 승인번호가 얼마나 닿는가. 2: 같다, 1: 한두 글자를 잘못 읽었거나 빠뜨린 만큼만 다르다, 0: 모른다, -1: 다른 번호다.
   파일은 앞의 0을 떼고 적기도 하고, 현금영수증의 앞에 붙은 영문을 글자 인식은 숫자로 읽는다. 그래서 뒤의 여덟 자리를 0으로 채워 견준다 */
function apNear(a, b) {
  const [p, q] = [a, b].map(v => String(v || '').replace(/\D/g, '')), [x, y] = [p, q].map(apKey), [s, t] = [x, y].map(v => v.slice(-8).padStart(8, '0')); if (!Number(x) || !Number(y) || Math.max(p.length, q.length) < 6) return 0;
  return s === t ? 2 : Math.min(x.length, y.length) < 6 ? 0 : alike(s, t) >= .75 || (Math.abs(x.length - y.length) < 3 && (x.includes(y) || y.includes(x))) ? 1 : -1;
}
/* 영수증 x와 파일의 결제 s(자리나 줄 하나)가 같은 결제일 수 있는가 → {n: 닿는 정도, ap: 승인번호가 닿는 정도, sure: 여쭙지 않아도 될 만큼 닿는가} 또는 null */
function fits(x, s) {
  const rows = s.rows || [s], [r] = rows, late = gap(x.date, r.date), days = Math.abs(late), paper = isNote(x.pay), no = !!x.no && rows.some(y => y.no === x.no), name = rows.some(y => near(x.name, y.name));
  // 사업자번호나 카드사가 양쪽에 다 적혔는데 다르다(odd: 몇 가지나). 「다이소 강남점」과 「다이소 홍대점」이면 다른 가게고 카드가 다르면 다른 결제다. 그런데 카드 내역에는 본점이나 결제대행의 번호, 전표를 사들인 카드사의 이름이 적히기도 한다. 하나만 어긋난 같은 날의 것은 같은 결제로 보되, 솔리오가 정하지 않고 여쭌다
  const card = r.kind === 'biz' ? sureCo(x.card) : '', cards = rows.map(sureOf).filter(Boolean), odd = (x.no && !no && rows.some(y => y.no && !AGENT.test(y.name)) ? 1 : 0) + (card && cards.length && !cards.includes(card) ? 1 : 0);
  // 시각을 적지 않는 파일은 0시로 채우기도 한다
  const clocks = x.time && !/^00:00/.test(x.time) ? rows.map(y => y.time || '').filter(v => v && !/^00:00/.test(v)) : NONE, soon = clocks.some(v => Math.abs(min(x.time) - min(v)) <= 10);
  // 날이나 시각이 어긋난 것은 승인번호가 닿을 때만 여쭙지 않는다. 날마다 같은 금액을 내는 가게의 어제 결제이거나, 같은 날 한 번 더 낸 것일 수 있다. 파일은 매입일로 적어 늦기는 해도, 산 날보다 이르지는 않다
  const by = (ap, each) => ({n: ap * 100 + (no ? 60 : 0) + (name ? (no ? 5 : 30) : 0) + (soon ? 4 : 0) - odd * 20 - days * each - (late < 0 ? 6 : 0), ap, sure: ap > 1 || (!odd && (no || name) && (ap > 0 || (!days && (soon || !clocks.length))))});
  if (r.kind === 'bank') {
    // 통장에는 가게 이름이 적히기도 하고 대표자 이름이 적히기도 한다. 계좌로 보냈다고 하셨으면 장부가 견주는 이레까지, 아니면 사흘까지 본다. 이름이 안 닿는 것은 보냈다고 하셨을 때만, 그런 출금이 하나뿐인지 보고 정한다(meet)
    if (!(isPlain(x.pay) || x.pay === 'home') || x.back || days > (x.pay === 'sent' ? 7 : 3)) return null;
    // 은행 이름이 앞에 붙은 것(「인터넷뱅킹 온새미로」)은 적요만 떼어 한 번 더 본다. 이름이 안 닿는 적금이나 대출 상환은 가게에 보낸 돈이 아니다
    const say = told(r), is = name => near(name, say) || near(name, r.memo || ''), sure = is(x.name) || is(x.boss); return sure || (x.pay === 'sent' && !OWN_MOVE.test(say) && !LOAN.test(say)) ? {n: (sure ? 30 : 0) - days, ap: 0, sure} : null;
  }
  // 전자세금계산서를 종이로 뽑은 것은 날짜가 같아야 하고, 늦게 끊은 날을 읽었을 때만 며칠 벌어진다. 더 먼 것은 달마다 같은 금액을 내는 곳의 다른 달 계산서다. 비용으로만 적는 것(lone)은 그 대금을 내신 것이거나 함께 받은 영수증이다. 그 밖의 카드 전표는 장부가 스스로 맞춘다
  if (r.kind === 'ii') return (paper ? days <= 10 : lone(x) && paidIn(r, x, no)) && (no || (name && !odd)) ? by(0, 1) : null;
  // 계산서의 대금을 카드로 내신 것은 장부가 스스로 한 건으로 묶는다(solio-tax-papers.cjs의 spending). 접대라고 하신 계산서만 비용으로 적어 장부가 묶지 못하니, 여기서 그 결제를 찾아 접대라고 덧붙인다
  if (paper) return lone(x) && paidIn(x, r, no) && (no || (name && !odd)) ? by(0, 1) : null;
  // 간이영수증이라고 하셨어도 카드나 지출증빙으로 내신 것이 파일에 있으면 그 결제다. 이름이나 번호가 닿을 때만 그렇게 본다
  if (isPlain(x.pay) || x.pay === 'home') return (no || name) && days <= (odd ? 0 : 1) ? by(0, 12) : null;
  if (!r.cash !== (x.pay === 'card')) return null;
  // 한 결제의 두 줄 가운데 승인번호는 한 줄에만 적혀 있기도 하다. 취소 전표는 새 승인번호를 받기도 해서, 번호만 다른 것은 어긋난 것으로 보지 않는다(solio-tax-words.cjs의 clash와 같다)
  const aps = rows.map(y => (x.ap && y.ap ? apNear(x.ap, y.ap) : 0)), ap = Math.max(0, ...aps);
  // 승인번호가 다르면 다른 결제다. 어긋난 것이 있으면 번호나 이름이라도 닿아야 같은 결제로 본다. 이름은 한 글자쯤 잘못 읽은 것까지 봐준다
  if (!ap && ((aps.includes(-1) && !x.back) || odd > 1 || (odd && !no && !name && !rows.some(y => sameName(x.name, y.name))))) return null;
  // 매입일로 적은 파일은 며칠 늦다. 날이 벌어질수록 더 센 근거가 있어야 한다
  return days > (ap > 1 ? MONTH : odd ? 0 : ap ? 5 : no ? 3 : name ? 1 : 0) ? null : by(ap, ap > 1 ? 1 : 12);
}
/* 영수증마다 파일에서 찾은 같은 결제. slips: 받은 차례, was: 앞에서 이미 다른 영수증이 앉은 파일의 줄. → {of: id → {id, kind, src, date, name, sure}, rows: id → 그 결제의 첫 줄, took: 앉은 줄}. 통장의 줄(kind: 'bank')은 증빙이 있는 줄을 찾지 못한 영수증에만 붙인다
   결제 하나에는 영수증 한 장만 앉고, 영수증 한 장은 결제 하나에만 앉는다. 많이 닿는 짝부터 앉힌 뒤, 자리를 못 얻은 장은 앉은 장을 다른 자리로 옮겨서라도 앉힌다. 같은 가게에서 이틀 잇달아 같은 금액을 내셨고 파일에는 하루씩 늦게 적혔을 때, 한 장이라도 남으면 두 번 세게 된다.
   승인번호로 앉은 장은 승인번호가 그만큼 닿는 자리로만 옮긴다. 파일에 있는 것과 다른 결제라고 하신 것(apart)은 앉히지 않는다 */
function meet(slips, raws, was = new Set()) {
  const at = tableOf(raws), took = new Set(was), of = new Map(), rows = new Map();
  if (at.size) for (const bank of [false, true]) {
    const wants = new Map(), sat = new Map(), held = new Map(), sit = (x, v, s) => { sat.set(x.id, [v, s]); held.set(s, x); };
    for (const x of slips) if (x.date && x.g && x.name && !x.apart && !of.has(x.id)) {
      const can = seatsOf(at.get(x.back ? -x.g : x.g) || NONE).filter(s => (s.kind === 'bank') === bank && !s.rows.some(r => took.has(r.id))).map(s => [fits(x, s), s]).filter(([v]) => v).sort((a, b) => b[0].n - a[0].n), sure = can.filter(([v]) => v.sure);
      // 통장에서 이름이 닿는 출금이 있으면 그것만 본다. 없으면 그런 출금이 하나뿐일 때만 그 돈으로 본다
      const list = !bank || sure.length === can.length ? can : sure.length ? sure : can.length === 1 ? can : NONE; if (list.length) wants.set(x, list);
    }
    for (const [v, x, s] of [...wants].flatMap(([x, l]) => l.map(([v, s]) => [v, x, s])).sort((a, b) => b[0].n - a[0].n)) if (!sat.has(x.id) && !held.has(s)) sit(x, v, s);
    const find = (x, ap, seen) => wants.get(x).some(([v, s]) => { if (v.ap < ap || seen.has(s)) return false; seen.add(s); const y = held.get(s); if (y && !find(y, sat.get(y.id)[0].ap, seen)) return false; sit(x, v, s); return true; });
    for (const x of wants.keys()) if (!sat.has(x.id)) find(x, 0, new Set());
    for (const x of wants.keys()) if (sat.has(x.id)) {
      const [v, s] = sat.get(x.id), r = s.rows.find(y => (x.no && y.no === x.no) || near(x.name, y.name)) || s.rows[0]; for (const y of s.rows) took.add(y.id);
      rows.set(x.id, s.rows[0]); of.set(x.id, matchOf(r, v.sure));
    }
  }
  return {of, rows, took};
}
/* 화면에 말할 그 결제. sure: 여쭙지 않아도 될 만큼 닿는가 */
const matchOf = (r, sure) => ({id: r.id, kind: r.kind, src: r.src || '', date: r.date, name: r.name || told(r).trim(), sure});

/* 이 갈래가 장부에 더하는 카드 줄마다 적을 출처를 정한다. 장부는 갈래의 줄을 파일의 줄 뒤에 하나씩 세우고, 출처가 다르고 어긋남이 없는 첫 결제에 붙인다(solio-tax-papers.cjs의 payments). 아무 출처나 적으면 파일에 없는 결제가 옆 결제에 묻히거나, 접대라고 덧붙이는 말이 남의 결제에 붙는다.
   그래서 출처를 바꿔 가며 장부가 합치는 그대로 세워 보고(seatsOf), 파일의 결제들이 앞과 똑같이 묶이고 이 갈래의 줄이 모두 제자리에 서는 출처만 쓴다. 그래도 안 되면 읽은 승인번호와 카드사를 실어 본다. 늘 싣지는 않는다. 장부는 카드사가 적힌 달 합계에서 그 카드사와 모르는 카드사의 낱낱만 덜어 내, 잘못 읽은 카드사가 적히면 두 번 센다(같은 파일의 totals).
   list: [[줄, 말을 덧붙일 결제의 파일 줄(새로 설 결제면 null), 더 실을 수 있는 것 {ap, card}]] → {lines: 출처를 적은 줄, stuck: 어떻게 해도 제자리에 세우지 못한 줄의 id → 장부가 그 줄을 붙이는 파일의 줄} */
const named = r => ({...r, id: 'receipt:' + r.id});
/* 시각과 열쇠만 다른 결제 둘은 어느 쪽에 말을 덧붙여도 장부가 같다 */
const faceOf = s => s.rows.map(r => JSON.stringify({...r, id: '', time: ''})).sort().join();
function place(list, raws) {
  const lines = [], stuck = new Map(), days = new Map();
  for (const p of list) { const [t] = p, k = `${t.date}|${t.g}|${!!t.cash}`, l = days.get(k); if (l) l.push(p); else days.set(k, [p]); }
  for (const group of days.values()) {
    const [[one]] = group, file = (tableOf(raws).get(one.g) || NONE).filter(r => r.kind === 'biz' && r.date === one.date && !r.cash === !one.cash), srcs = ['receipt', ...new Set(file.map(r => r.src))], aim = new Map(group.map(([t, r]) => [named(t).id, r])), home = new Map();
    for (const s of seatsOf(file)) for (const r of s.rows) home.set(r.id, s);
    const ways = ([t, , {ap, card} = {}]) => [{}, ...(ap ? [{ap}] : NONE), ...(card ? [{card}] : NONE), ...(ap && card ? [{ap, card}] : NONE)].flatMap(more => srcs.map(src => ({...t, ...more, src})));
    const right = put => seatsOf([...file, ...put.map(named)]).every(s => {
      const own = s.rows.filter(r => aim.has(r.id)), rest = s.rows.filter(r => !aim.has(r.id)), was = rest.length ? home.get(rest[0].id) : null; if (was && (was.rows.length !== rest.length || rest.some(r => home.get(r.id) !== was))) return false;
      const to = own.length === 1 && aim.get(own[0].id); return !own.length || (own.length === 1 && (to ? !!was && (was === home.get(to.id) || faceOf(was) === faceOf(home.get(to.id))) : !was));
    });
    /* 하나씩 세우다 막히면 앞의 줄까지 처음부터 다시 정해 본다. 한없이 찾지는 않는다 */
    const again = (rows, done, left) => { if (done.length === rows.length) return done; for (const r of ways(rows[done.length])) { const now = [...done, r]; if (left.n-- <= 0) return null; const out = right(now) && again(rows, now, left); if (out) return out; } return null; };
    let put = [], stood = [];
    for (const p of group) {
      const next = ways(p).map(r => [...put, r]).find(right) || (put.length ? again([...stood, p], [], {n: 400}) : null); if (next) { put = next; stood.push(p); continue; }
      const [t, to] = p, own = named(t).id; stuck.set(t.id, to || seatsOf([...file, named({...t, src: 'receipt'})]).find(s => s.rows.some(r => r.id === own)).rows.find(r => r.id !== own) || file[0]);
    }
    lines.push(...put);
  }
  return {lines, stuck};
}

/* 증빙이 센 차례. 같은 거래를 카드 전표와 계산대 영수증으로 두 장 받으면 카드 전표 쪽을 남긴다 */
const RANK = Object.fromEntries(['card', 'proof', 'bill', 'note', 'home', 'plain', 'sent'].map((k, i) => [k, i]));
if (PAYS.some(k => RANK[k] === undefined)) throw Error('RANK');
const better = (a, b) => RANK[a.pay] < RANK[b.pay];
const apIn = (a, b) => (a.ap && b.ap ? apNear(a.ap, b.ap) : 0);
/* 서로 다른 거래의 영수증이라는 근거가 있는가. two: 다른 영수증이라고 하신 상대들 */
function parted(a, b) {
  if (a.two?.includes(b.id) || b.two?.includes(a.id) || !a.g || a.g !== b.g || !a.back !== !b.back || !a.date || !b.date) return true;
  // 계산서와 그 대금을 내신 영수증은 날이 달라도 같은 거래일 수 있다. 같은 곳의 것이고 날이 닿아야 한다
  const odd = !!a.no && !!b.no && a.no !== b.no; if (isNote(a.pay) !== isNote(b.pay)) return odd || !sameShop(a, b) || !paidIn(...(isNote(a.pay) ? [a, b] : [b, a]), !!a.no && a.no === b.no);
  // 승인번호가 꼭 같으면 날짜를 잘못 읽은 같은 영수증이다. 물린 전표 두 장은 원래의 승인번호와 새 번호를 따로 읽었을 수 있어, 번호만 다르면 나머지를 본다
  const ap = apIn(a, b); if (ap > 1) return Math.abs(gap(a.date, b.date)) > MONTH; if (a.date !== b.date || (ap < 0 && !a.back)) return true;
  // 시각이 다르면 다른 거래다. 주문한 때와 결제한 때가 한 시간쯤 벌어질 수 있어 두 시간까지는 같은 것으로 본다. 사업자번호가 서로 다르면 같은 때에 낸 것만 같은 거래다
  const late = a.time && b.time ? Math.abs(min(a.time) - min(b.time)) : null; return late > 120 || (odd && !(late !== null && late <= 1));
}
/* 두 장이 같은 거래의 영수증인가 */
const twinOf = (a, b) => !parted(a, b) && (apIn(a, b) > 0 || sameShop(a, b) || (!a.name && !b.name) || (!!a.time && a.time === b.time));
/* 두 번 찍은 같은 영수증과, 한 거래에서 받은 여러 영수증. → id → 남기는 영수증의 id. 한 묶음에는 서로 다른 거래라는 근거가 있는 두 장이 함께 들지 않는다. 다른 영수증이라고 하신 두 장이 셋째 장을 사이에 두고 한 건으로 줄지 않는다.
   계산서는 계산서끼리, 내신 영수증은 내신 영수증끼리 묶은 뒤에 날이 가까운 것부터 짝짓는다. 카드와 현금영수증은 계산서 하나에 하나만 짝이 된다. 같은 곳에서 같은 금액을 여러 번 사셨을 때 남의 계산서를 가져가면 안 된다. 간이영수증은 값을 치르기 전에 받은 명세서이기도 해서, 카드로 내신 계산서에도 붙는다.
   카드 전표와 계산서는 둘 다 남긴다. 장부가 한 건으로 묶고 부가세는 계산서대로 센다. 다만 한 장이라도 접대라고 하셨거나 소득공제용이면 장부가 묶지 못하니(lone) 한 장만 남긴다 */
function twins(slips) {
  const at = new Map(), out = new Map(), rank = x => RANK[x.pay] ?? 9, off = s => !s[0].back && (lone(s[0]) || s.some(x => x.cat === '접대'));
  for (const x of slips) if (x.date && x.g) { const l = at.get(x.g); if (l) l.push(x); else at.set(x.g, [x]); }
  for (const l of at.values()) if (l.length > 1) {
    const sets = [], paid = new Map(), used = new Set(), free = (s, v) => !s.some(x => v.some(y => parted(x, y)));
    for (const x of [...l].sort((a, b) => rank(a) - rank(b))) { const s = sets.find(s => isNote(s[0].pay) === isNote(x.pay) && s.some(y => twinOf(y, x)) && free(s, [x])); if (s) s.push(x); else sets.push([x]); }
    const bills = sets.filter(s => isNote(s[0].pay)), pairs = weak => bills.flatMap(b => sets.filter(s => !isNote(s[0].pay) && isPlain(s[0].pay) === weak && free(b, s)).map(s => [Math.min(...b.flatMap(x => s.map(y => Math.abs(gap(x.date, y.date))))), b, s])).sort((a, b) => a[0] - b[0]);
    for (const [, b, s] of pairs(false)) if (!paid.has(b) && !used.has(s)) { paid.set(b, s); used.add(s); }
    for (const [, b, s] of pairs(true)) if (s.length && free(b, s)) b.push(...s.splice(0));
    for (const [b, s] of paid) if (off(s) || off(b)) s.push(...b.splice(0));
    for (const s of sets) { const [top, ...rest] = s.sort((a, b) => rank(a) - rank(b)); for (const x of rest) out.set(x.id, top.id); }
  }
  return out;
}
/* 이 장(x)과 같은 거래로 묶이는, 앞서 넣으신 영수증. 누르신 뒤에 세는 것과 똑같이 묶어 본다. 여럿이면 지금 남아 있는 것이다. 없으면 null */
function twinFor(x, slips) {
  const like = x.date && x.g ? slips.filter(y => y.id !== x.id && y.g === x.g) : NONE, out = like.length ? twins([...like, x]) : new Map(), top = out.get(x.id);
  return like.find(y => y.id === top) || like.filter(y => out.get(y.id) === x.id).sort((a, b) => RANK[a.pay] - RANK[b.pay])[0] || null;
}
/* 카드나 지출증빙으로 내신 것의 계산서가 파일이나 앞서 넣으신 영수증(slips)에 있는가. 장부가 스스로 한 건으로 묶는다(solio-tax-papers.cjs의 spending) */
const noted = (x, raws, slips) => [...(tableOf(raws).get(x.back ? -x.g : x.g) || NONE).filter(r => r.kind === 'ii'), ...slips.filter(y => isNote(y.pay) && y.g === x.g && !y.back === !x.back)].some(r => Math.abs(gap(r.date, x.date)) <= 100 && sameShop(r, x));

module.exports = {meet, matchOf, place, twins, twinOf, twinFor, isNote, lone, oneShop, noted, better, apNear, fits, seatsOf};
