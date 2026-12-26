'use strict';
// 솔리오 장부의 날짜: 신고 기한과 쉬는 날, 과세 유형이 바뀐 때, 부가세를 묶는 기간. 파일도 시계도 건드리지 않는다.

const DAY = 86400000;
/* 날짜 글과 날 번호(1970년 1월 1일부터 센 날 수)를 오간다. 같은 날짜를 수없이 견주므로 한 번 바꾼 값을 기억한다 */
const NOS = new Map(), TEXTS = new Map(), once = (m, k, make) => { let v = m.get(k); if (v === undefined) { v = make(k); if (m.size > 9999) m.clear(); m.set(k, v); } return v; };
const noOf = d => once(NOS, d, x => Date.parse(x + 'T00:00:00Z') / DAY), textOf = n => once(TEXTS, n, x => new Date(x * DAY).toISOString().slice(0, 10));
const gap = (a, b) => noOf(b) - noOf(a), shift = (d, n) => textOf(noOf(d) + n);
/* 이 PC의 시계로 본 날 */
const dayOf = ms => { const d = new Date(ms), pad = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const monthShift = (m, n) => { const [y, x] = m.split('-').map(Number); return new Date(Date.UTC(y, x - 1 + n, 1)).toISOString().slice(0, 7); };
const monthEnd = m => shift(monthShift(m, 1) + '-01', -1);

/* 뒤의 여덟은 토요일이나 일요일과 겹치면 다음 평일이 대체공휴일이 된다. 노동절과 제헌절은 2026년 5월부터 그렇다(관공서의 공휴일에 관한 규정 제2조와 제3조, 대통령령 제36290호) */
const HOLIDAYS = ['01-01', '06-06'], MOVING = ['03-01', '05-01', '05-05', '07-17', '08-15', '10-03', '10-09', '12-25'];
/* 음력으로 정하는 설, 추석, 부처님오신날. 그 대체공휴일까지 적었다(한국천문연구원 월력요항) */
const MOON = ['2026-02-16', '2026-02-17', '2026-02-18', '2026-05-24', '2026-05-25', '2026-09-24', '2026-09-25', '2026-09-26', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', '2027-05-13', '2027-09-14', '2027-09-15', '2027-09-16', '2028-01-26', '2028-01-27', '2028-01-28', '2028-05-02', '2028-10-02', '2028-10-03', '2028-10-04', '2028-10-05', '2029-02-12', '2029-02-13', '2029-02-14', '2029-05-20', '2029-05-21', '2029-09-21', '2029-09-22', '2029-09-23', '2029-09-24', '2030-02-02', '2030-02-03', '2030-02-04', '2030-02-05', '2030-05-09', '2030-09-11', '2030-09-12', '2030-09-13'];
const OFF = new Map(), dow = d => new Date(noOf(d) * DAY).getUTCDay();
/* 그해의 쉬는 날. 주말 값을 고르는 문의 읽기(solio-day-words.cjs)와 급여의 빨간 날(solio-wage-calc.cjs)도 이 표를 본다. 그때그때 정하는 임시공휴일과 선거일은 모른다 */
function offDays(y) {
  if (OFF.has(y)) return OFF.get(y);
  const off = new Set([...[...HOLIDAYS, ...MOVING].map(d => `${y}-${d}`), ...MOON.filter(d => d.startsWith(y))]);
  for (const d of MOVING) if ([0, 6].includes(dow(`${y}-${d}`))) { let t = `${y}-${d}`; do t = shift(t, 1); while ([0, 6].includes(dow(t)) || off.has(t)); off.add(t); }
  OFF.set(y, off);
  return off;
}
/* 기한이 쉬는 날이면 다음 평일 */
function nextOpen(day) {
  for (let n = 0, d = day; n < 15; n++, d = shift(d, 1)) if (![0, 6].includes(dow(d)) && !offDays(d.slice(0, 4)).has(d)) return d;
  return day;
}
/* 그달에 판 것의 세금계산서를 끊는 마지막 날. 다음 달 10일까지이고, 그날이 토요일이나 공휴일, 노동절이면 바로 다음 영업일까지다(부가가치세법 제34조 제3항). 면세사업자의 계산서도 같다(소득세법 시행령 제212조 제2항이 이 조를 준용한다) */
const billBy = date => nextOpen(monthShift(date.slice(0, 7), 1) + '-10');
/* 과세 유형. 해마다 1월이나 7월에 바뀔 수 있어 「언제부터 무엇」의 목록으로 받는다. 글 하나면 바뀐 적이 없는 것이다 */
const runsOf = k => (Array.isArray(k) && k.length ? k : [{from: '', kind: (typeof k === 'string' && k) || 'normal'}]);
const kindAt = (k, date) => { const runs = runsOf(k); return (runs.findLast(r => r.from <= date) || runs[0]).kind; };
/* 부가세를 묶는 기간. 일반과세자는 여섯 달, 간이과세자는 한 해다. 면세사업자는 부가세 대신 한 해의 수입 금액을 다음 해 2월 10일까지 적어 낸다(소득세법 제78조). 해 가운데 유형이 바뀌면 간이도 여섯 달만 묶는다 */
function periodOf(date, k) {
  const y = date.slice(0, 4), kind = kindAt(k, date), end = `${Number(y) + 1}-01-25`;
  if (kind !== 'normal' && kindAt(k, y + '-01-01') === kind && kindAt(k, y + '-12-31') === kind) return {key: y + 'Y', kind, from: `${y}-01-01`, to: `${y}-12-31`, deadline: nextOpen(kind === 'free' ? `${Number(y) + 1}-02-10` : end)};
  const due = half => nextOpen(kind === 'free' ? `${Number(y) + 1}-02-10` : half);
  return date < y + '-07-01' ? {key: y + 'H1', kind, from: `${y}-01-01`, to: `${y}-06-30`, deadline: due(`${y}-07-25`)} : {key: y + 'H2', kind, from: `${y}-07-01`, to: `${y}-12-31`, deadline: due(end)};
}
/* 지금 채우는 기간과, 신고하는 달이면 신고할 기간. billed: 상반기에 세금계산서를 발급한 간이과세자는 7월에도 상반기 몫을 신고한다(제66조와 제67조) */
function periods(today, k, billed = false) {
  const now = periodOf(today, k), before = periodOf(shift(now.from, -1), k), y = today.slice(0, 4);
  const half = now.key.endsWith('Y') && now.kind === 'simple' && billed ? {key: y + 'H1', kind: 'simple', part: true, from: `${y}-01-01`, to: `${y}-06-30`, deadline: nextOpen(`${y}-07-25`)} : null;
  // 면세로 지낸 기간은 해가 바뀐 뒤에 적어 낸다. 그 해 안에 일반과세자가 되셨으면 하반기의 부가세부터 보인다
  const due = p => p && today > p.to && today <= p.deadline && !(p.kind === 'free' && p.to.slice(0, 4) === y);
  // late: 기한이 지난 지 두 달이 안 된 부가세. 신고하셨는지는 여기서 모른다(solio-tax-view.cjs의 spans가 본다). 면세사업자의 사업장 현황신고는 한 해 세금 갈래가 맡는다
  const all = [before, periodOf(shift(before.from, -1), k), half], late = all.filter(p => p && p.kind !== 'free' && today > p.deadline && gap(p.deadline, today) <= 60).sort((a, b) => (a.deadline < b.deadline ? 1 : -1))[0] || null;
  return {now, filing: all.find(due) || null, late};
}
/* 기한에서 몇 달째인가. 기한 다음 날부터 세어 한 달이 차는 날까지가 1이다. 늦은 신고의 가산세를 덜어 주는 몫이 달마다 줄어든다 */
const monthsPast = (due, today) => { const from = shift(due, 1); let n = 1; while (n < 12 && today >= monthShift(from.slice(0, 7), n) + from.slice(7)) n++; return n; };


/* 날짜순으로 선 거래에서 두 날짜 사이의 것만 */
function between(list, from, to) {
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid].date < from) lo = mid + 1; else hi = mid; }
  let end = lo;
  while (end < list.length && list[end].date <= to) end++;
  return list.slice(lo, end);
}
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
/* 열쇠가 같은 것끼리 차례대로 모은다 */
const index = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x), l = m.get(k); if (l) l.push(x); else m.set(k, [x]); } return m; };
/* 오래 걸리는 셈을 토막 내어 적은 것(function*)을 돌린다. run은 한 번에 끝까지, soon은 20ms마다 창에 차례를 넘기며 돌린다. live가 거짓이 되면 그만두고 undefined를 준다 */
const run = steps => { let s; do s = steps.next(); while (!s.done); return s.value; };
async function soon(steps, live = () => true) {
  for (let t = performance.now(), s; live();) { if ((s = steps.next()).done) return s.value; if (performance.now() - t > 20) { await new Promise(r => setImmediate(r)); t = performance.now(); } }
}
module.exports = {gap, shift, monthShift, monthEnd, offDays, nextOpen, billBy, kindAt, periodOf, periods, monthsPast, dayOf, between, sum, index, run, soon};
