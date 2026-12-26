'use strict';
// 솔리오의 4대보험 고지서(2026-12-26). 나라의 보험료 지원금(두루누리)을 세고, 가게에 달마다 오는 고지서 한 장을 만들고, 통장에서 나간 보험료를 그 고지서에 맞춘다. 한 분 한 달의 보험료는 solio-wage-calc.cjs가 준다. 파일도 시계도 건드리지 않는다.
//
// 급여명세(slip)에는 그분의 것만 있다. cuts는 직원에게 뗀 돈이고, cuts와 shop을 더하면 지원을 빼기 전의 그달 보험료 전부다.
// 고지서는 사람마다가 아니라 가게에 한 장이다. 보험마다 모든 분의 보험료를 더하고 앞달의 지원금을 뺀다. 그달 보험료를 기한 안에 다 내시면 다음 달 고지서에서 빼 주는 돈이기 때문이다(국민연금공단 「사업장 실무안내」의 보험료 지원 방법).
//   그래서 그만두신 분의 마지막 달 지원금은 남은 분들의 고지서에서 빠지고, 다음 달에 그 보험료를 낼 분이 한 분도 없으면 받지 못한다. 고지서보다 큰 지원금도 넘치는 만큼은 받지 못하는 것으로 센다.
// 이미 내셨거나 기한의 달이 지난 고지서는 뒤에 무엇을 고치셔도 그대로다. 고치는 동작(solio-wage.cjs의 lay)이 그 고지서에서 빠졌던 지원금을 사람마다 적어 둔다(told의 less.<사람>.<고지서의 달> {at, np, ei}).
const D = require('./solio-tax-days.cjs');
const C = require('./solio-wage-calc.cjs');
const R = require('./solio-wage-rates.cjs');
const {told} = require('./solio-tax-words.cjs');

const day8 = d => d.slice(0, 7), keyOf = (id, month) => `${id}.${month}`, sum = (l, f) => l.reduce((n, x) => n + f(x), 0), steady = p => p.kind !== 'day';
/* 그달에 다니신 분인가 */
const worked = (p, m) => steady(p) && day8(p.start) <= m && !(p.end && day8(p.end) < m);

/* ── 고지서 한 장 ── */
const ALL = Object.freeze(['np', 'hi', 'ei', 'wc']), zero = () => ({np: 0, hi: 0, ei: 0, wc: 0}), each = f => Object.fromEntries(ALL.map(k => [k, f(k)])), NO = Object.freeze({np: 0, ei: 0});
const amount = (o, ks = ALL) => sum(ks, k => o[k]), size = bill => amount(bill.staff) + amount(bill.shop);
/* 고지서와 계산이 이만큼까지 다른 것은 같은 것으로 본다. 몇천 원이나 5%까지다 */
const slack = n => Math.max(5000, n * .05);
/* 급여 몇 건의 보험료를 보험마다 더한 것 → {cut: 직원에게 뗀 돈, all: 지원을 빼기 전의 전부}. 장기요양은 건강보험과 한 고지서로 나온다 */
function poolOf(slips) {
  const cut = zero(), all = zero(); for (const {cuts: c, shop: h} of slips) { cut.np += c.np; cut.hi += c.hi + c.lc; cut.ei += c.ei; all.np += c.np + h.np; all.hi += c.hi + c.lc + h.hi + h.lc; all.ei += c.ei + h.ei; all.wc += h.wc; }
  return {cut, all};
}
/* 보험마다 고지서에 적히는 금액. less: 앞달 지원금 {np, ei}. 0보다 작아지지 않는다 */
const dueOf = (all, less) => each(k => Math.max(0, all[k] - (less[k] || 0)));
/* 고지서 한 장 → {staff: 직원 몫, shop: 사장님 몫}. 급여에서 뗀 돈이 고지서보다 많은 보험은 고지서만큼이 직원 몫이다. 지원이 끝난 다음 달이 그렇다.
   cost: 비용을 셀 때 쓴다. 고지서보다 많이 뗀 돈은 사장님께 남으므로 다른 보험의 사장님 몫에서 뺀다. 그러고도 남은 것(over)은 그달 급여의 비용에서 뺀다 */
function billOf({cut, all}, less = NO, cost = false) {
  const due = dueOf(all, less), staff = each(k => Math.min(cut[k], due[k])), shop = each(k => due[k] - staff[k]); let over = amount(cut) - amount(staff);
  if (cost) for (const k of ['hi', 'wc', 'np', 'ei']) { const n = Math.min(over, shop[k]); staff[k] += n; shop[k] -= n; over -= n; }
  return {staff, shop, ...(cost && over ? {over} : {})};
}

/* ── 다니신 달과 지원금 ── */
/* 두 달에 걸친 첫 주의 주휴가 없는가. 앞달을 넘기셨거나 「0시간」이라고 적으셨거나, 앞달의 빠진 날이 그 주였다고 하신(edge) 때다 */
const missedAt = was => !!was && (was.miss > 0 || was.slip?.gone > 0), idleAt = (recs, p, m, rec = {}) => { const was = recs.get(keyOf(p.id, D.monthShift(m, -1))); return !!was && (!!was.off || was.work === 0 || rec.edge === 'cut' && missedAt(was)); };
/* 직원에게 따로 돌려 드린 보험료(told의 back) */
const backsOf = ({told: l = []}) => l.filter(x => x.id.startsWith('back.'));
/* 이미 덜 떼셨거나 돌려 드린 보험(done)은 이만큼이 안 되는 차액을 말하지 않는다. 최대 지원 금액이 고시로 바뀌면 지난달의 것이 몇십 원씩 달라진다 */
const FEW = 1000, restOf = (all, done) => (all - done < (done ? FEW : 1) ? 0 : all - done);
/* 직원마다 달마다의 형편을 세는 한 곳. 고지서와 급여와 신고가 모두 이것을 본다.
   live(사람, 달): 그달의 급여와 보험료가 있는가. 그달에 다니셨고, 넘기지 않으셨고, 보내셨거나 드릴 돈이 있을 때다. 드릴 돈이 0원인 달은 보냈다고 적을 수 없어 넘기시게 되므로, 넘기시기 전부터 없는 달로 본다
   bare(사람, 달): 그달의 셈에서 지원을 빼기 전의 몫. 보내셨으면 그때의 셈이고, 아니면 적어 두신 시간이나 약속대로 센다
   as(사람, 달): 그달 조건의 사람. 지원받지 못하는 보험(lost)과 이미 돌려 드린 지원금(given)까지 적는다
   of(사람, 달): 그달 지원금(solio-wage-calc.cjs의 helpOf). 보내실 때 얼마를 덜 떼셨는지와 상관없이 지금 적힌 직원과 지원으로 센다. 뒤에 오신 분의 입사일을 고치시면 앞에 보내신 달의 지원금도 달라진다
   owed(사람, 달): 그달 급여에 더해 돌려 드릴 지원금 [{m: 더 떼고 보낸 달, np, ei}]. 지원받는 달인데 더 떼고 보내셨으면 그 뒤에 아직 안 보낸 첫 급여에 더한다. 덜 뗀 것과 이미 돌려 드린 것을 금액으로 뺀 나머지다
   fresh(사람, 달), credit(사람, 달): 그분 덕에 그달 고지서에서 빠지는 앞달 지원금 {np, ei}. 직원 몫과 사장님 몫을 더한 것이다. fresh는 지금 아는 대로 센 것이고, credit은 끝난 고지서면 그때 적어 둔 것이다
   less(달, 고를 분): 그달 고지서에서 빠지는 지원금을 모두 더한 것
   unsent(달): 그달에 다니셨지만 급여를 보냈다고 적지 않으신 분들의 셈 */
function aidsOf({staff = [], month = [], day = [], told: marks = []}, crew) {
  const recs = new Map(month.map(r => [r.id, r])), kept = new Map(marks.map(x => [x.id, x])), made = new Map(), dues = new Map(), runs = new Map(), gave = new Map();
  for (const {who, list} of [...month.filter(r => r.sent && r.slip.back).map(r => ({who: r.who, list: r.slip.back.list})), ...backsOf({told: marks})]) for (const x of list) { const id = keyOf(who, x.m), was = gave.get(id) || NO; gave.set(id, {np: was.np + x.np, ei: was.ei + x.ei}); }
  const bare = (p, m) => { const id = keyOf(p.id, m), r = recs.get(id); let v = made.get(id); if (!v) made.set(id, v = r?.sent ? {g: r.slip.g, steady: r.slip.steady, ...C.bareOf(r.slip)} : C.slip({...C.personAt(p, m), aided: false}, m, r || {}, {crew, idle: idleAt(recs, p, m, r)})); return v; };
  const live = (p, m) => { const r = recs.get(keyOf(p.id, m)); return worked(p, m) && !r?.off && (!!r?.sent || bare(p, m).g > 0); };
  const daily = r => { if (r.sent) return r.slip; let v = runs.get(r.who); if (!v) runs.set(r.who, v = C.dayRun(staff.find(p => p.id === r.who) || {}, day.filter(x => x.who === r.who))); return v.get(r.id).slip; };
  /* 그달 고지서에 그 보험이 있는가. 하루 일당으로 오신 분까지 실제 금액으로 본다 */
  const due = (m, k) => { let v = dues.get(m); if (!v) dues.set(m, v = poolOf([...staff.filter(p => live(p, m)).map(p => bare(p, m)), ...day.filter(r => day8(r.last) === m).map(daily)]).all); return v[k] > 0; };
  const as = (p, m) => { const q = C.personAt(p, m), given = gave.get(keyOf(p.id, m)), lost = p.aided ? ['np', 'ei'].filter(k => !due(D.monthShift(m, 1), k)) : []; return {...q, ...(lost.length ? {lost} : {}), ...(given ? {given} : {})}; };
  const of = (p, m) => { if (!p.aided || !p.aid || m < day8(p.aid) || !live(p, m)) return null; const x = bare(p, m); return C.helpOf(as(p, m), m, x.steady, x); };
  const owed = (p, m) => {
    let out = []; if (p.aided && p.aid) for (let x = [day8(p.aid), p.from].sort()[1]; x < m; x = D.monthShift(x, 1)) {
      const id = keyOf(p.id, x), r = recs.get(id); if (!r?.sent) { if (live(p, x)) out = []; continue; }
      const h = of(p, x) || NO, given = gave.get(id) || NO, [np, ei] = ['np', 'ei'].map(k => restOf(h[k], (r.slip.help?.[k] || 0) + given[k])); if (np + ei) out.push({m: x, np, ei});
    }
    return out;
  };
  const fresh = (p, m) => { const h = of(p, D.monthShift(m, -1)); return h ? {np: h.np * 2, ei: h.ei + h.shop} : NO; }, credit = (p, m) => kept.get(`less.${p.id}.${m}`) || fresh(p, m);
  const less = (m, pick = () => true) => staff.filter(p => steady(p) && pick(p)).map(p => credit(p, m)).reduce((t, x) => ({np: t.np + x.np, ei: t.ei + x.ei}), NO);
  return {recs, live, bare, as, of, owed, fresh, credit, less, unsent: m => staff.filter(p => live(p, m) && !recs.get(keyOf(p.id, m))?.sent).map(p => bare(p, m))};
}
/* 아직 급여를 보냈다고 적지 않으신 분들 때문에 고지서에 더 적히는 금액 → 달마다 보험별 금액. 요율을 모르는 앞의 달은 null. sent: Map(일한 달, 보낸 급여들). 보내신 분들의 몫보다 큰 지원금은 이분들의 몫에서 빠진다 */
function waitingOf(aids, sent) {
  const seen = new Map(), of = m => { const less = aids.less(m), had = poolOf((sent.get(m) || []).map(r => r.slip)).all, more = poolOf(aids.unsent(m)).all, now = dueOf(each(k => had[k] + more[k]), less), was = dueOf(had, less); return each(k => now[k] - was[k]); };
  return m => { if (!seen.has(m)) seen.set(m, m < R.FIRST ? null : of(m)); return seen.get(m); };
}
/* 냈다고 적으신 보험료(ins)에 지금 남은 몫 → [{id: 일한 달, at, who: 그 금액에 들어 있던 급여들, all: 지원을 빼기 전의 전부, staff, shop: 내신 고지서}]. 적으신 뒤에 지우셨거나, 일하지 않은 달로 넘기셨거나, 다니신 날이나 일하신 날을 고쳐 그달에 안 계시게 된 분의 몫은 뺀다. 그대로 두면 없는 분의 보험료가 비용에 남는데 거두실 곳이 없다. 다 빠졌으면 적지 않으신 것과 같다 */
function marksOf({ins = [], staff = [], day = []}, aids) {
  return ins.map(({id, at, rows, who = []}) => {
    const here = new Set([...day.filter(r => day8(r.last) === id).map(r => r.id), ...staff.filter(p => aids.live(p, id)).map(p => keyOf(p.id, id))]), left = who.filter(w => here.has(w.id)), at0 = Object.fromEntries(rows.map(([k, u, v]) => [k, [u, v]]));
    // 누구의 몫인지 적혀 있지 않은 표시는 그때의 금액 그대로 본다
    const of = i => each(k => (who.length ? sum(left, w => w.rows.find(([x]) => x === k)?.[i] || 0) : at0[k]?.[i - 1] || 0)), cut = of(1), rest = of(2), all = each(k => cut[k] + rest[k]);
    return {id, at, who: left.map(w => w.id), all: amount(all), ...billOf({cut, all}, who.length ? aids.less(id) : NO)};
  }).filter(x => x.all > 0);
}

/* ── 통장과 맞추기 ── */
/* 보험료로 나간 줄이 무엇의 몫인가. 한 공단이 다른 보험료까지 걷으니 공단 이름을 떼고 보험 이름부터 찾고, 보험 이름이 없으면 그 공단의 것으로 본다. 보험회사에 내신 것은 직원의 4대보험이 아니다 */
const AT_ONCE = /사회보험|[4사]대\s*보험|통합징수/, COMPANY = /생명|화재|손보|손해|해상|라이프|무배당/, OFFICE = /국민건강보험(?:공단)?|건강보험공단|건보공단|국민연금공단|연금공단|근로복지공단/g;
const NAMED = [[/국민연금/, ['np']], [/건강보험|건보|장기요양/, ['hi']], [/고용.{0,3}산재/, ['ei', 'wc']], [/고용보험/, ['ei']], [/산재/, ['wc']]], HOUSE = [[/연금공단/, ['np']], [/건강보험|건보/, ['hi']], [/근로복지공단/, ['ei', 'wc']]];
function levyOf(text) {
  if (COMPANY.test(text)) return null; if (AT_ONCE.test(text)) return ALL;
  const rest = text.replace(OFFICE, ' '), ks = NAMED.filter(([re]) => re.test(rest)).flatMap(([, l]) => l); return ks.length ? ALL.filter(k => ks.includes(k)) : HOUSE.find(([re]) => re.test(text))?.[1] || null;
}
/* n원으로 칸들(cells: [보험의 장부, 칸 이름])을 채운다. 모자라면 남은 크기대로 나눈다. 끝수는 쌓아 가며 버리므로 나눈 것의 합이 꼭 n원이다 → 채운 돈 */
function fill(n, cells) {
  const all = sum(cells, ([x, f]) => x[f]), use = Math.min(n, all); let up = 0, put = 0;
  if (all) for (const [x, f] of cells) { up += x[f]; const to = Math.floor(use * up / all); x[f] -= to - put; put = to; }
  return use;
}
/* 보험료로 나간 줄마다 어느 달 무엇의 몫이고 얼마가 비용인지(list)와, 빠짐없이 낸 달(full). 직원 몫은 이미 급여에 들어 있어 뺀다. 계산보다 많이 나갔으면 사장님 본인 몫이 함께 나간 것으로 본다. 본인 국민연금은 비용이 아니고 본인 건강보험은 비용이다(소득세법 시행령 제55조 제1항 제11호와 제11호의2).
   계산보다 적게 나갔으면 두 몫의 크기대로 나누고, 남은 몫은 그 뒤에 나간 줄로 마저 채운다. 나눠 내실 수 있다. 그달 20일부터 다음 달 19일까지 나간 것을 그달 보험료로 보고, 그달 것이 이미 다 나갔으면 늦게 낸 앞 두 달의 것인지 본다.
   20일부터 그달 말일까지 나간 줄은, 기한이 다음 달인 그달 것보다 이달 10일이 기한이던 앞달 것을 늦게 내신 것이기 쉽다. 그 무렵부터 뒤에 냈다고 적으신 달(mark)이나 그 기한 무렵의 통장 자료가 있는데 나간 적이 없는 달(seen)이 있고, 금액이 그달 것보다 멀지 않으면 적으신 달, 앞의 달의 차례로 채운다. 이미 내신 달을 한 번 더 여쭙는 것보다 낼 달을 빠뜨리는 것이 나쁘다.
   waiting: 그달에 다니셨지만 급여를 보냈다고 적지 않으신 분들 때문에 고지서에 더 적히는 금액. 사장님 본인 것으로 보지 않는다. 그분의 급여가 아직 장부에 없으니 직원 몫까지 비용이다. 그 가운데 shares에 이미 든 것(held)은 두 번 넣지 않는다. 그달 급여를 한 분도 보냈다고 적지 않으셨으면 앞달의 것으로 넘기지 않고 통장 줄 그대로 둔다.
   고지서가 모두 직원에게 뗀 돈이면 비용(g)은 0이다. 보험료 지원이 끝난 다음 달이 그렇다. 그래도 그 보험을 낸 줄이다. 빼 두면 통장 줄이 그대로 비용이 된다.
   broad: 「건강보험」이라고만 적힌 줄을 네 가지를 한 번에 내신 것으로 어림한 달 */
function levied(outs, shares, {waiting = () => null, seen = () => false, mark = () => ''} = {}) {
  const rows = outs.flatMap(row => { const want = levyOf(told(row)); return want ? [{row, want, at: day8(D.shift(row.date, -19))}] : []; }), list = [], full = new Set(), broad = new Set(); if (!rows.length) return {list, full, broad};
  // 달과 보험마다 아직 안 나간 돈을 원 단위로 적어 둔 장부. mine: 직원 몫, shop: 사장님 몫, wait: 급여를 안 적으신 분들의 몫, open: 아직 다 내셨다고 보지 않는 보험인가. 몇천 원이 모자라 다 내신 것으로 본 보험에도 남은 돈은 그대로 있다. 나눠 내신 것이면 뒤에 그만큼이 나간다
  const left = new Map([...shares].map(([m, {staff, shop, held = {}}]) => [m, new Map(ALL.map(k => [k, {mine: staff[k], shop: shop[k], wait: Math.max(0, (waiting(m)?.[k] || 0) - (held[k] || 0)), open: true}]).filter(([, x]) => x.mine + x.shop + x.wait))]));
  for (const {row, want, at} of rows) {
    const alone = rows.filter(x => x.at === at).length === 1, last = D.monthShift(at, -1), prior = D.monthShift(at, -2), owed = m => { const x = left.get(m); return x ? sum(want, k => { const v = x.get(k); return v?.open ? v.mine + v.shop + v.wait : 0; }) : amount(waiting(m) || zero(), want); };
    const behind = day8(row.date) !== at ? [] : [prior, last].filter(m => { const on = mark(m); return left.has(m) && owed(m) > 0 && (on ? on >= D.shift(row.date, -7) && (m === last || seen(m)) : seen(m)) && Math.abs(row.g - owed(m)) <= Math.abs(row.g - owed(at)); }).sort((x, y) => !mark(x) - !mark(y));
    for (const m of new Set([...behind, at, last, prior])) {
      const x = left.get(m); if (!x) { if (amount(waiting(m) || zero())) break; continue; }
      const on = k => !!x.get(k)?.open, cells = (ks, ...fs) => fs.flatMap(f => ks.map(k => [x.get(k), f])), rest = (...a) => sum(cells(...a), ([v, f]) => v[f]), every = ALL.filter(on), whole = rest(every, 'mine', 'shop', 'wait');
      // 「건강보험」이라고만 적혔어도 남은 네 가지를 더한 금액이 다 나갔고 다른 보험료 줄이 없으면 한 번에 내신 것이다
      const wide = want !== ALL && alone && want.includes('hi') && on('hi') && row.g >= whole - slack(whole), says = (wide || broad.has(m) ? ALL : want).filter(k => x.has(k)), first = wide ? every : want.filter(on), ks = first.length ? first : says.filter(k => rest([k], 'mine', 'shop', 'wait'));
      // 줄이 말하는 보험을 이미 다 내신 것으로 보았으면, 남은 돈과 비슷하거나 그보다 적을 때만 마저 내신 것으로 잇는다
      const need = first.length ? rest(ks, 'mine', 'shop') || rest(ks, 'wait') : rest(ks, 'mine', 'shop', 'wait'); if (!need || !first.length && row.g > need + Math.min(need, slack(need))) continue;
      // 그 보험의 고지서를 먼저 채우고, 넘는 돈은 앞에서 다 내신 것으로 본 보험의 남은 돈, 급여를 안 적으신 분들의 몫, 사장님 본인 몫의 차례다
      const shops = () => rest([...x.keys()], 'shop'), was = shops(); let n = row.g; n -= fill(n, cells(ks, 'shop', 'mine')); n -= fill(n, cells(says, 'shop', 'mine')); const paid = was - shops(), theirs = fill(n, cells(says, 'wait')); n -= theirs;
      if (first.length) { if (row.g >= need - slack(need)) for (const k of ks) x.get(k).open = false;
        // 네 가지를 더한 것보다 훨씬 많으면 사장님 본인 것까지 건강보험만 내신 것일 수도 있다. 비용은 적게 잡히는 쪽으로 세되, 네 가지를 다 내셨다고 보지는 않는다
        if (!ALL.some(on) && !(wide && row.g > whole + slack(whole))) full.add(m); if (wide) broad.add(m); }
      const {held = {}} = shares.get(m); list.push({m, ks, row, g: paid + theirs + (first.length && ks.includes('np') ? 0 : n), theirs: theirs > 0 || ks.some(k => held[k] > 0), own: first.length ? n : 0}); break;
    }
  }
  return {list, full, broad};
}

module.exports = {ALL, NO, steady, worked, amount, size, slack, zero, each, poolOf, billOf, missedAt, idleAt, backsOf, aidsOf, waitingOf, marksOf, levyOf, levied};
