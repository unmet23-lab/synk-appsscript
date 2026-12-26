'use strict';
// 솔리오 장부의 뗀 세금(원천세, 2026-12-25). 직원 급여와 프리랜서 보수에서 뗀 세금은 가게마다 신고서 한 장으로 낸다. 두 곳의 몫을 달이나 반기마다 모아 냈다고 적으신 것과 견주고, 지금 낼 것과 신고서에 옮겨 적을 표를 정한다. 파일도 시계도 건드리지 않는다.
// 기한을 정하고 통장에서 낸 줄을 찾는 것은 solio-year-dues.cjs, 적는 것은 solio-year.cjs, 화면의 글은 renderer/solio-year.mjs가 맡는다.
//
// ── 신고서 ── 2026-12-25에 국가법령정보센터에서 소득세법 시행규칙(재정경제부령 제33호, 2026-07-01 시행)의 별지 제21호서식 「원천징수이행상황신고서」 작성방법을 읽었다
//   제1호: 낼 세금이 없어도 신고한다. 귀속연월이 다르면 한 장씩 따로 낸다
//   제2호: 귀속연월은 일한 달, 지급연월은 준 달이고, 반기마다 내면 반기의 첫 달과 마지막 달이다(나목, 다목). 총지급액에는 비과세도 넣는다(라목)
//   제4호: 반기마다 낼 때의 인원. 간이세액(A01)은 반기 마지막 달의 사람 수, 일용근로(A03)는 달마다 센 사람 수를 여섯 달 더한 것, 사업소득(A25)은 지급명세서를 낼 사람 수다. 금액은 여섯 달을 더한다
//   수정신고는 처음 신고의 잘못을 고치는 것이고, 귀속연월과 지급연월은 처음과 같게 적는다
//
// 몫 하나(part): {who: crew 직원 | free 프리랜서, month: 보낸 달, n: 사람 수, pay: 떼기 전 금액, a: 소득세, b: 지방소득세, said, rows, names, yearly, quits}
//   said: 예전에 급여나 장부의 줄에서 냈다고 적으신 것 {a, b, at}. 그 몫만 낸 것이다. 보낸 것을 모두 거두셨으면 n이 0이고 said만 남는다
//   rows: 직원의 것만. 신고서의 칸(code)과 일한 달(work)마다 {code, work, n, pay, a, b, wait, late}. wait: 아직 안 보냈지만 해를 넘겨 드린 것으로 보는 급여가 들어 있다. late: 그달의 기한이 지난 뒤에 솔리오에 적으신 분의 것이다
//   names: 프리랜서의 이름들. 반기마다 낼 때 같은 분을 한 번만 센다
// 적은 것(mark): 이 갈래의 paid. {date, at, by: {crew: [a, b], free: [a, b]}, ids, rest, past: 고쳐 신고하시기 전에 적으신 것들 [{date, at, by, ids, rest}]}. date는 낸 날, at은 적으신 날이다. by는 그때 그달의 금액이고, 빈 것이면 모두 거두신 달을 고치신 것이다
//   ids: 이 세금이었다고 하신 통장 줄. rest: 그 줄이 그때의 금액에 못 미쳐, 나간 만큼만 by에 적었다. 나머지는 아직 낼 돈이다
const {sum, index} = require('./solio-tax-days.cjs');

const WHO = ['crew', 'free'], NIL = Object.freeze([0, 0]), BOTH = Object.freeze({a: true, b: true});
const plus = ([a, b], [c, d]) => [a + c, b + d], even = ([a, b], [c, d]) => a === c && b === d, taxOf = p => [p.a, p.b];
/* 몫들을 사람마다 더한다 → {crew: [a, b], free: [a, b]}. 몫이 없는 쪽은 칸도 없다 */
const byWho = l => { const out = {}; for (const p of l) out[p.who] = plus(out[p.who] || NIL, taxOf(p)); return out; };
const allOf = by => sum(Object.values(by), ([a, b]) => a + b);
/* 늦게 적으신 분(late)을 뺀 몫 */
const fresh = p => { const l = (p.rows || []).filter(r => !r.late); return !p.rows || l.length === p.rows.length ? p : {...p, rows: l, n: l.length && Math.max(1, p.n - sum(p.rows.filter(r => r.late), r => r.n)), pay: sum(l, r => r.pay), a: sum(l, r => r.a), b: sum(l, r => r.b)}; };
/* 예전에 냈다고 적으신 금액이 늦게 적으신 분을 빼야 맞으면 그분을 뺀다 */
const asSaid = p => { const q = fresh(p); return p.said && !even(taxOf(p.said), taxOf(p)) && even(taxOf(p.said), taxOf(q)) ? q : p; };
/* 적으신 것과 견줄 지금의 몫들. 이미 낸 달에 기한이 지난 뒤 적으신 분의 급여가 들어오면, 그분의 것도 그때 함께 내신 것으로 본다. 그분을 빼야 적으신 금액(full)과 똑같을 때다.
   full은 다 내셨다고 적으신 마지막 것이다. 통장에서 나간 만큼만 적으신 것(rest)뿐이면 그분의 것이 그 돈에 들지 않은 것이라 빼지 않는다 */
function nowOf(list, full) {
  const l = list.map(asSaid), same = t => t.some(p => p.n) && even(byWho(t).crew || NIL, full.by.crew || NIL);
  return !full ? l : [l, list, list.map(fresh)].find(same) || l;
}
/* 지금의 금액(by)에서 아직 안 낸 만큼(lack: [소득세, 지방소득세])을 덜어 낸 것. 지금 낼 몫(owe)의 뒤에서부터 던다 */
function cutBy(by, owe, lack) {
  let [x, y] = lack; const out = {...by};
  for (const {who, a, b} of [...owe].reverse()) for (const w of who ? [who] : WHO) if (out[w]) { const [c, d] = out[w], p = Math.min(a, c, x), q = Math.min(b, d, y); out[w] = [c - p, d - q]; x -= p; y -= q; }
  return out;
}
/* 앞서 낸 것(was)에서 지금 금액(now)까지 더 낼 것. 한쪽이라도 줄었으면, 신고서 한 장에서 서로 빼므로 합으로 본다(who가 빈 글) */
function riseOf(pairs) {
  const l = pairs.map(({was, now, ...p}) => ({...p, a: now[0] - was[0], b: now[1] - was[1]}));
  if (l.every(p => p.a >= 0 && p.b >= 0)) return l.filter(p => p.a + p.b);
  const a = Math.max(0, sum(l, p => p.a)), b = Math.max(0, sum(l, p => p.b)); return a + b ? [{who: '', a, b}] : [];
}
const pairsOf = (was, now) => WHO.map(who => ({who, was: was[who] || NIL, now: now[who] || NIL}));

/* 한 장에 적을 몫들을 냈다고 적으신 것과 견준다.
   → {state, parts, by, was, had, turned, saw, since, date, paid, owe, rest}. 모두 거두신 달을 이미 고치셨으면 세울 것이 없어 null이다
     state: new 아직 안 냈다(일부만 적으셨을 수 있다), done 냈다, fix 적으신 뒤에 금액이 달라졌다, gone 적으신 뒤에 모두 거두셨다
     by: 지금의 금액이고, 냈다고 하시면 이대로 적는다. was: 냈다고 적으신 합이고 had는 그 [소득세, 지방소득세]다. date: 마지막으로 적으신 날
     paid: 냈다고 적으신 것을 때마다 나눈 것 [{date, who, month, a, b, seen}], owe: 지금 낼 것 [{who, month, a, b}]. 통장에서는 이 몫들로 찾는다. 이 세금이었다고 하신 줄(saw)로 낸 몫은 더 찾지 않는다(seen). since: 다 내셨다고 마지막으로 적으신 날. 그날까지 나간 돈은 적으신 것에 들어 있다. turned: 적으신 뒤에 달라진 쪽. rest: 마지막에 나간 만큼만 적으셨다 */
function standOf(list, mark = null) {
  const marks = mark ? [...(mark.past || []), mark] : [], full = marks.findLast(m => !m.rest), parts = nowOf(list, full), real = parts.filter(p => p.n), told = parts.filter(p => p.said).sort((p, q) => (p.said.at < q.said.at ? -1 : p.said.at > q.said.at ? 1 : 0)), by = byWho(real);
  if (mark && !real.length && !Object.keys(mark.by).length) return null;
  // 예전 줄에 적으신 것이 먼저이고, 그 뒤로는 적으실 때마다 앞의 것보다 늘어난 만큼이 그때 낸 돈이다
  const paid = told.map(p => ({date: p.said.at || '', who: p.who, month: p.month, a: p.said.a, b: p.said.b})); let had = byWho(paid);
  for (const m of marks) { for (const p of riseOf(pairsOf(had, m.by))) paid.push({date: m.date, ...p, ...(m.ids ? {seen: BOTH} : {})}); had = m.by; }
  // 하나라도 적으셨으면, 뗀 세금이 없는 다른 몫은 같은 신고서로 끝난 것이다
  const pairs = mark ? pairsOf(had, by) : parts.map(p => ({who: p.who, month: p.month, was: p.said ? taxOf(p.said) : NIL, now: taxOf(p)})), turned = [...new Set((mark ? pairs.filter(p => !even(p.was, p.now)) : told.filter(p => !p.n || !even(taxOf(p.said), taxOf(p)))).map(p => p.who))];
  // 나간 만큼만 적으신 소득세가 다 찼으면 고쳐 신고하실 것이 아니라 위택스에서 지방소득세만 내시면 된다
  const town = mark?.rest === true && pairs.every(p => p.was[0] === p.now[0]) && pairs.some(p => p.now[1] > p.was[1]);
  const state = !real.length ? 'gone' : town ? 'new' : turned.length ? 'fix' : mark || told.length && real.every(p => p.said || !(p.a + p.b)) ? 'done' : 'new', date = marks.at(-1)?.date || told.at(-1)?.said.at || '';
  // 한 번에 적으신 반기는 달마다의 몫으로 찾는다. 한 달 치씩 내셨을 수 있다
  return {state, parts, by, was: allOf(had), had: Object.values(had).reduce(plus, NIL), turned, date, rest: state === 'fix' && mark?.rest === true, saw: marks.flatMap(m => m.ids || []), since: full ? full.at || full.date : '', paid: state === 'done' && marks.length === 1 && !told.length ? real.map(p => ({date, who: p.who, month: p.month, a: p.a, b: p.b, ...(mark.ids ? {seen: BOTH} : {})})) : paid, owe: state === 'done' || state === 'gone' ? [] : riseOf(pairs)};
}

/* 신고서에 옮겨 적을 줄 [{code, work, n, pay, a, b}]. key: 달(2026-12)이나 반기(2026H2). 달마다 내면 일한 달과 칸마다 한 줄이고, 반기마다 내면 칸마다 한 줄이다. 프리랜서가 일한 달은 적어 두신 것이 없어 보낸 달로 둔다 */
function sheetOf(parts, key) {
  const crew = parts.filter(p => p.who === 'crew'), rows = crew.flatMap(p => p.rows.map(r => ({...r, month: p.month}))), free = parts.filter(p => p.who === 'free' && p.n);
  const line = (code, work, n, l) => ({code, work, n, pay: sum(l, r => r.pay), a: sum(l, r => r.a), b: sum(l, r => r.b)});
  if (!key.includes('H')) return [...[...index(rows, r => r.work + r.code).values()].map(l => line(l[0].code, l[0].work, sum(l, r => r.n), l)), ...(free.length ? [line('A25', key, sum(free, p => p.n), free)] : [])];
  // 그달에 그 칸에 적을 사람 수. 일한 달이 둘이면 같은 분이 두 줄에 있을 수 있어, 그달에 받은 사람 수에서 다른 칸의 사람을 뺀 만큼을 넘지 않게 한다
  const most = l => Math.max(0, ...l.map(r => r.n)), heads = (code, month) => { const l = rows.filter(r => r.month === month && r.code === code), rest = rows.filter(r => r.month === month && r.code !== code); return Math.min(sum(l, r => r.n), Math.max(most(l), (crew.find(p => p.month === month)?.n || 0) - most(rest))); };
  const [first, last] = key.endsWith('H1') ? ['01', '06'] : ['07', '12'], y = key.slice(0, 4), of = code => rows.filter(r => r.code === code), names = new Set(free.flatMap(p => p.names || []));
  return [['A01', heads('A01', `${y}-${last}`), of('A01')], ['A03', sum(crew, p => heads('A03', p.month)), of('A03')], ['A25', names.size, free]].filter(([,, l]) => l.length).map(([code, n, l]) => line(code, `${y}-${first}`, n, l));
}
/* 화면에 줄 값. owe: 지금 낼 [소득세, 지방소득세], tax: 신고서에 적을 [소득세, 지방소득세], crew와 free: 그 돈을 뗀 사람 수와 준 돈(반기의 직원 수는 모른다), waits: 아직 안 보냈지만 드린 것으로 본 급여의 일한 달. rest: 통장에서 나간 만큼만 냈다고 적으셨다 */
function faceOf({state, parts, by, was, owe, rest}, key) {
  const real = parts.filter(p => p.n), side = who => { const l = real.filter(p => p.who === who), n = who === 'free' ? new Set(l.flatMap(p => p.names || [])).size : l.length === 1 ? l[0].n : 0; return l.length ? {[who]: {n, pay: sum(l, p => p.pay)}} : {}; };
  return {state, was, owe: [sum(owe, p => p.a), sum(owe, p => p.b)], tax: Object.values(by).reduce(plus, NIL), ...side('crew'), ...side('free'), rows: sheetOf(real, key), waits: real.flatMap(p => (p.rows || []).filter(r => r.wait).map(r => r.work)), ...(real.some(p => p.yearly) ? {yearly: true} : {}), ...(real.some(p => p.quits) ? {quits: true} : {}), ...(rest ? {rest: true} : {})};
}

module.exports = {WHO, allOf, cutBy, standOf, sheetOf, faceOf};
