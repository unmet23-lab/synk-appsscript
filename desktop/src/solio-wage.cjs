'use strict';
// 솔리오 장부의 직원과 알바 급여(2026-12-24). 장부에 붙는 갈래의 꼴은 solio-tax-part.cjs, 셈은 solio-wage-calc.cjs, 해마다 바뀌는 값은 solio-wage-rates.cjs다. 화면은 renderer/solio-wage.mjs가 짓는다.
// 사람은 처음 한 번만 적고, 달마다 달라지는 것(일한 시간, 빠진 주)만 그달에 적는다. 보냈다고 적을 때 그때의 계산을 그대로 남긴다(slip). 뒤에 시급이나 요율이 바뀌어도 이미 보낸 급여는 바뀌지 않는다.
// 주민등록번호와 생년월일은 묻지도 적지도 않는다. 신고하고 돈을 보내는 일은 사람이 한다.
//
// 이 갈래가 적는 것
//   staff  사람. 꼴은 solio-wage-calc.cjs의 머리말에 있다. made: 솔리오에 적으신 날. 그 전에 기한이 지난 그분 몫의 보험료와 세금은 이미 내신 것으로 본다. 하루 일당은 한 번씩 오시는 분이라 늦게 적으시는 일이 많아, 급여를 처음 적기 시작하신 날을 기준으로 본다
//   month  월급과 시급의 한 달. 열쇠는 「사람.달」. {who, name, m, work, over, night, holi, miss, amt, more, edge: 앞달에서 이어진 첫 주에 빠진 날이 있었는지('cut' | 'full'), sent: 보낸 날, slip}. off: 일하지 않은 달로 넘기신 날
//   day    하루 일당 한 번. {who, name, first: 처음 일한 날(마지막 날과 다를 때만), last, n, pay, mins, long: 한 달 이상 이어 오시는 분인지. 이어 오신 동안의 답이라 한 달 넘게 비면 다시 여쭌다, sent, slip}
//   ins    내신 4대보험료. 열쇠는 일한 달. {at, rows: [[보험, 직원 몫, 사장님 몫]], who: 그 금액에 들어 있던 급여마다 {id: 열쇠, rows: 그 급여의 몫}}      tax  예전에 이 갈래의 줄에서 냈다고 적으신 원천세. 열쇠는 보낸 달. {at, a, b}. 새로 적지 않고 읽기만 한다
//   doc    내신 지급명세서와 근로내용 확인신고서. 열쇠는 papersOf와 worksOf의 key. {at, rows: 그때 옮겨 적으신 줄, tax: 확인신고서의 국세청 칸까지 적어 내셨는지, who: 솔리오에 적으시기 전에 기한이 지났는데 그때 함께 낸 급여들의 열쇠. 없으면 적지 않는다}      told 알려 드린 것. {at}. 입사와 퇴사를 신고하신 표시의 꼴은 solio-wage-report.cjs의 머리말에 있다
//   설정   crew: 일하는 분이 다섯 명 이상인지. 여쭙기 전에는 없다. began: 급여를 처음 적기 시작하신 날. 그때의 직원을 지우셔도 남는다
// 뗀 세금(원천세)의 신고서는 프리랜서의 것까지 가게마다 한 장이라, 내시라고 알리고 냈다고 적는 일은 한 해 세금 갈래(solio-year.cjs)가 맡는다. 여기서는 뗀 금액(snap의 withheld와 taxes)만 준다
const {randomUUID} = require('node:crypto');
const path = require('node:path');
const D = require('./solio-tax-days.cjs');
const C = require('./solio-wage-calc.cjs');
const R = require('./solio-wage-rates.cjs');
const {reportOf} = require('./solio-wage-report.cjs');
const {text, may, KEY, INT, BOOL, WON, DAY, SINCE, MONTH, one: only, list: some, rows: lines} = require('./solio-tax-takes.cjs');
const {near, told, quiet} = require('./solio-tax-words.cjs');
const {workbook} = require('./solio-tax-pack.cjs');

/* 급여와 세금 줄은 이레 앞부터 선다 */
const EARLY = 7;
/* 고지서를 보고 4대보험료를 내는 곳: 국민건강보험공단의 사회보험통합징수포털 */
const LEVY = 'https://si4n.nhis.or.kr/';
/* 근로내용 확인신고서를 내는 곳: 근로복지공단의 고용산재보험 토탈서비스 */
const COMWEL = 'https://total.comwel.or.kr/';
/* 입사와 퇴사를 네 공단에 한 번에 신고하고 보험료 지원을 신청하는 곳: 4대사회보험 정보연계센터 */
const SOCIAL = 'https://www.4insure.or.kr/';
const {won, wonOf} = C, monthNo = m => Number(m.slice(5)), keyOf = (id, month) => `${id}.${month}`, sum = (l, f) => l.reduce((n, x) => n + f(x), 0), day8 = d => d.slice(0, 7);
const dayKo = d => `${monthNo(day8(d))}월 ${Number(d.slice(8))}일`;
const cleaned = v => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim();

/* ── 그달에 적으시는 칸 ── */
/* 글을 값으로. 알아듣지 못하면 null이다. holi는 쉬는 날마다 쉼표로 나눠 적는다 */
const hourIn = v => { const m = C.minsOf(v); return m !== null && m <= 744 * 60 ? m : null; };
const READ = Object.freeze({work: hourIn, over: hourIn, night: hourIn, holi: v => { const l = v.split(/[,\n]+/).filter(x => x.trim()).map(C.minsOf); return !l.length || l.some(m => m === null || m > 1440) ? null : l.filter(Boolean).join(); }, miss: v => (/^[0-5]주?$/.test(v) ? Number(v[0]) : null), more: wonOf, amt: wonOf});
const SHOW = Object.freeze({work: C.timeKo, over: C.timeKo, night: C.timeKo, holi: v => v.split(',').filter(Boolean).map(m => C.timeKo(Number(m))).join(', '), miss: String, more: n => n.toLocaleString('ko-KR'), amt: n => n.toLocaleString('ko-KR')});
/* 적어 둔 것에 지금 적으시는 글(draft)을 얹는다. 지우신 칸은 약속대로 센다. wrong: 알아듣지 못한 칸 */
function recOf(saved, draft) {
  const rec = {...saved}, wrong = [];
  for (const [k, v] of Object.entries(draft || {})) { const t = v.trim(), n = t ? READ[k](t) : undefined; if (n === null) wrong.push(k); else if (n === undefined || n === '') delete rec[k]; else rec[k] = n; }
  return {rec, wrong};
}

/* ── 보낸 것 ── */
/* 급여 한 번을 세금과 지급명세서에서 세는 꼴로. work: 일한 달, daily: 하루 일당인가, casual: 세법의 일용인가(석 달을 넘겨 이어 오신 분의 일당은 아니다), made: 그분을 솔리오에 적으신 날(일당이면 직원을 처음 적으신 날). 이름을 나중에 고치셨으면 고친 이름이다. 지급명세서에 그 이름이 선다. once: 보내실 때의 이름. 통장에는 그 이름으로 적혔을 수 있다 */
const rowsOf = (staff, first = '') => { const who = new Map(staff.map(p => [p.id, p])), [began = ''] = [first, ...staff.map(p => p.made)].filter(Boolean).sort(); return (r, work, daily) => ({...r, name: who.get(r.who)?.name || r.name, once: r.name, made: daily ? began : who.get(r.who)?.made || '', work, daily, casual: daily && !r.slip.regular}); };
/* 보낸 급여를 보낸 날 차례로 */
function sentOf({staff = [], month = [], day = []}, began) {
  const row = rowsOf(staff, began);
  return [...month.filter(r => r.sent).map(r => row(r, r.m, false)), ...day.filter(r => r.sent).map(r => row(r, day8(r.last), true))].sort((x, y) => (x.sent < y.sent ? -1 : x.sent > y.sent ? 1 : 0));
}
const gather = (list, key, start, add) => { const m = new Map(); for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, start(x)); add(m.get(k), x); } return [...m.values()]; };
/* 그분을 솔리오에 적으시기 전에 기한이 지난 것은 이미 내신 것으로 보고 따로 묶는다(before). 뒤에 적으신 분의 지난 급여가 이미 낸 달을 다시 불러내지 않는다.
   그런데 신고서는 달마다 한 장이라, 먼저 적으신 분의 것이 아직 남은 달이면 함께 내야 한다. 함께 내셨으면 그 줄은 그 신고의 것이다(marks의 who).
   settled(열쇠, 먼저 적으신 분들과 함께 내신 줄): 그 장이 이미 끝났는가. 줄이 없으면 적어 내신 것도 없을 때 끝난 것이다 → 줄마다 이미 내신 것으로 볼지 */
const passed = (due, r) => due < r.made, taxMonth = r => C.taxedIn(r.work, r.sent), taxDue = r => C.tenth(taxMonth(r)), paperOf = r => C.paperOf(C.paperIn(r.work, r.sent), r.casual);
function clearedOf(list, keyOf, dueOf, marks, settled) {
  const past = r => passed(dueOf(r), r) && !marks.get(keyOf(r))?.who?.includes(r.id), live = new Map(list.map(r => [keyOf(r), []])); for (const r of list) if (!past(r)) live.get(keyOf(r)).push(r);
  const open = new Set([...live].filter(([k, l]) => !settled(k, l)).map(([k]) => k)); return r => past(r) && !open.has(keyOf(r));
}
/* 기한이 지난 뒤에 적으신 급여의 열쇠들. 하나도 없으면 칸을 두지 않는다 */
const lateIn = (list, due) => { const who = list.filter(r => passed(due, r)).map(r => r.id); return who.length ? {who} : {}; };
/* 뗀 세금. 홈택스 신고서의 갈래(A01 간이세액, A03 일용근로)와 일한 달마다 나눈다. month는 보낸 달, n은 사람 수, pay는 식대까지 넣은 금액이다(별지 제21호서식의 총지급액). wait: 아직 안 보냈지만 해를 넘겨 드린 것으로 보는 급여가 들어 있다.
   before: 이미 내신 것으로 보는 줄, late: 기한이 지난 뒤에 적으신 분의 것인데 그달에 먼저 적으신 분이 있어 함께 세는 줄. 그달을 이미 내셨는지는 한 해 세금 갈래가 알아서, 내셨으면 이 줄을 빼고 견준다 */
const withheldOf = (sent, before = r => passed(taxDue(r), r)) => { const as = r => (before(r) ? 'before' : passed(taxDue(r), r) ? 'late' : ''), at = x => x.month + x.work + x.code + (x.late ? 1 : 0);
  return gather(sent, r => [taxMonth(r), r.work, r.casual, as(r)].join('|'), r => ({month: taxMonth(r), work: r.work, code: r.casual ? 'A03' : 'A01', who: new Set(), pay: 0, a: 0, b: 0, ...(as(r) ? {[as(r)]: true} : {})}), (t, r) => { t.who.add(r.who); t.pay += r.slip.g; t.a += r.slip.cuts.a; t.b += r.slip.cuts.b; if (r.wait) t.wait = true; })
    .map(({who, ...t}) => ({...t, n: who.size, due: C.tenth(t.month)})).sort((x, y) => (at(x) < at(y) ? -1 : 1)); };
/* 표 한 줄을 견줄 꼴로 편 것. 줄은 이름, 드린 달, 일한 달 차례로 세운다. 적은 차례대로 두면, 일당 하나를 지웠다 되돌리시기만 해도 「내신 뒤에 바뀌었다」고 하게 된다 */
const lineOf = r => [r.name, r.paid, r.from, r.to, r.days, r.last, r.pay, r.a, r.b], lineUp = x => x.rows.map(lineOf), inLine = (x, y) => { const a = JSON.stringify(lineOf(x)), b = JSON.stringify(lineOf(y)); return a < b ? -1 : a > b ? 1 : 0; };
/* 옮겨 적을 표의 줄. 월급과 시급은 사람과 드린 달(paid)마다 한 줄이고(별지 제24호의4서식(1)의 작성방법 제9호가 지급월을 나눠 적으라고 한다), 하루 일당은 사람과 일한 달마다 한 줄이다. pay는 비과세를 뺀 금액, n은 사람 수, wait는 해를 넘겨 아직 안 보낸 급여의 수, open은 아직 안 보낸 일당이 있는지, who는 기한이 지난 뒤에 적으셨는데 함께 내는 급여들이다 */
function sheetOf({list, ...t}) {
  const rows = gather(list, r => [r.who, t.daily ? r.work : C.paperIn(r.work, r.sent)].join('|'), r => ({name: r.name, paid: t.work ? '' : C.paperIn(r.work, r.sent), from: r.work, to: r.work, days: 0, last: '', pay: 0, a: 0, b: 0}), (x, r) => {
    if (r.work < x.from) x.from = r.work; if (r.work > x.to) x.to = r.work; x.pay += r.slip.taxed; x.a += r.slip.cuts.a; x.b += r.slip.cuts.b; if (t.daily) { x.days += r.n; if (r.last > x.last) x.last = r.last; } }).sort(inLine), wait = list.filter(r => r.wait).length;
  return {...t, rows, n: new Set(list.map(r => r.who)).size, sum: sum(rows, x => x.pay), ...(wait ? {wait} : {}), ...(t.daily && list.some(r => r.wait || !r.sent) ? {open: true} : {}), ...(t.before || !t.due ? {} : lateIn(list, t.due))};
}
const inTurn = (x, y) => (x.due + x.key < y.due + y.key ? -1 : 1);
/* 지급명세서들 */
const papersOf = (sent, before = r => passed(paperOf(r).due, r)) => gather(sent, r => paperOf(r).key + before(r), r => ({...paperOf(r), daily: r.casual, list: [], ...(before(r) ? {before: true} : {})}), (t, r) => t.list.push(r)).map(sheetOf).sort(inTurn);
/* 근로복지공단에 내는 근로내용 확인신고서. 일당을 보냈는지와 상관없이 일한 달의 다음 달 15일까지다(고용보험법 시행령 제7조 제1항). 신고서의 국세청 칸까지 적어 내면 일용 지급명세서를 낸 것으로 본다(소득세법 제164조 제1항 단서, 시행령 제213조 제4항) */
const workOf = m => ({key: 'work:' + m, from: m, to: m, due: D.nextOpen(D.monthShift(m, 1) + '-15'), daily: true, work: true});
const worksOf = list => gather(list, r => r.work + passed(workOf(r.work).due, r), r => ({...workOf(r.work), list: [], ...(passed(workOf(r.work).due, r) ? {before: true} : {})}), (t, r) => t.list.push(r)).map(sheetOf).sort(inTurn);

/* ── 통장과 맞추기 ── */
const steady = p => p.kind !== 'day';
/* 그달에 다니신 분인가 */
const worked = (p, m) => steady(p) && day8(p.start) <= m && !(p.end && day8(p.end) < m);
/* 통장에서 나간 줄을 날짜순으로. 읽은 줄이 그대로면 앞에서 고른 것을 쓴다 */
const OUTS = new WeakMap(), outsOf = raws => { let l = OUTS.get(raws); if (!l) OUTS.set(raws, l = raws.filter(r => r.kind === 'bank' && r.dir === 'out' && r.g > 0).sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0))); return l; };
/* 급여마다 통장에서 나간 줄 → Map(id, {row, n: 그 줄에 든 급여의 수, lead: 그 가운데 첫 급여인가, whole: 떼지 않고 보내셨는가}). 한 줄은 한 번만 쓰고, 보낼 돈이 없던 급여는 찾지 않는다. 적은 차례가 아니라 날짜와 열쇠의 차례로 찾아, 지웠다 되돌리셔도 짝이 바뀌지 않는다.
   그분의 이름이 적힌 줄과, 이름 대신 「급여」라고 적혔거나 이름이 빈 줄을 함께 본다. 한 가게에서도 메모를 적어 보내신 날과 아닌 날이 섞인다. 급여 한 건과 한 분의 며칠 치와 여러 분께 한꺼번에 보내신 것을 모두 본다. 금액은 만 원이나 3%까지 어긋나도 되고(끝자리를 맞춰 보내시는 분이 많다), 떼기 전 금액(all)과 맞아도 된다(일당은 떼지 않고 보내시는 분도 많다).
   줄을 하나씩 정하고 넘어가지 않는다. 그러면 뒤의 줄과 꼭 맞는 급여를 앞의 줄이 가져가 뒤의 줄이 남고, 남은 줄은 장부에서 한 번 더 비용이 된다. 그래서 전체를 놓고 가장 많은 줄이 맞는 짝을 고른다(settle).
   보는 날은 적으신 날(date)의 앞뒤 이레와, 월급날이나 마지막으로 일한 날(from)의 이레 앞부터 스무 날 뒤까지다. 아직 적지 않으신 일당은 일하신 날부터다. 늦게 보내셨거나 한참 뒤에 적으셨어도 찾고, 다음 달 월급에는 닿지 않는다. names: 지금 이름과 보내실 때의 이름 */
const PAID = /급여|월급|알바(?!몬|천국)|상여|주급|일당|시급|인건비/, BULK = /대량|일괄|다건/, room = n => Math.max(10000, n * .03), about = (g, n) => Math.abs(g - n) <= room(n), most = g => Math.max(g + 10000, g / .97), said = row => PAID.test(told(row)) || BULK.test(told(row));
/* 짝의 점수(top). 앞의 것이 뒤의 것보다 훨씬 커서, 앞의 것이 같을 때만 뒤의 것으로 가린다.
   SAYS: 이름이나 급여라는 말이 적힌 줄이 맞았을 때. 「급여」라고 적힌 줄이 남으면 장부가 여쭙지 않고 비용으로 한 번 더 센다. MUTE: 글이 없는 줄이 맞았을 때. 남아도 장부가 무엇인지 여쭌다.
   CALLS: 그분의 이름이 적힌 줄이면 더한다. 급여 하나에 이름이 적힌 줄과 아닌 줄이 다 맞으면 이름이 적힌 줄이 그분의 것이다.
   NEAR: 맞은 금액이 꼭 같지 않으면 깎는다(fitOf). 일당을 현금으로 드리고 열네 번을 적으셨어도, 그 열네 번 치와 비슷한 남의 월급 줄을 가져가지 않는다.
   LOST: 보냈다고 적으신 급여가 끝내 줄을 못 찾으면 깎는다. 줄이 모자라면 적으신 급여가 먼저 갖고, 아직 안 보내신 급여를 나간 것으로 보지 않는다.
   마지막이 날의 거리(far)다. SKIP: 앞의 일당이 남아 있는데 뒤의 것을 먼저 드린 것으로 보면 아주 조금 깎는다. 같은 날 같은 일당을 받은 두 분은 이것으로 가린다. 그날그날 받는 분은 앞의 것이 남지 않는다.
   WAYS: 함께 가 볼 길의 수. LAG: 가장 앞선 길보다 이만큼 뒤처지면 그만 간다 */
const SAYS = 100000, MUTE = 30000, CALLS = 10000, NEAR = 3000, LOST = 30, SKIP = .05, WAYS = 80, LAG = 120000;
/* 적으신 날이나 일하신 날(월급은 월급날)의 앞뒤 이레에 나간 줄인가 */
const close = (x, row) => [x.date, x.from].some(d => Math.abs(D.gap(d, row.date)) <= EARLY);
/* 줄이 그 급여의 날에서 얼마나 먼가. 적으신 날과 일하신 날 가운데 가까운 쪽으로 재고, 같으면 일하신 날이 가까운 것이 먼저다. 거리는 제곱근으로 잰다. 그대로 더하면 누구의 급여로 보든 합이 같아지는 때가 있는데, 제날에 나간 짝이 많은 쪽이 맞다. 적으신 일당이면 그분의 이름이 적힌 줄(his)이 아니고는 날이 그럴듯해야 한다. 돈이 나간 뒤에 일하셨거나 보냈다고 적으신 지 이레가 넘어 나간 줄은 그 일당의 것이 아니다(Infinity) */
const far = (x, row, his) => (x.daily && x.sent && (row.date < x.from && row.date < x.date || row.date > D.shift(x.date, EARLY)) && !his ? Infinity : (([on, from]) => Math.sqrt(Math.min(on, from)) + from * .01)([x.date, x.from].map(d => Math.min(100, Math.abs(D.gap(d, row.date))))));
/* 급여라고 적혔거나 글이 아예 없는 줄. 이름 칸이 「모바일이체」여도 메모에 「재료비」라고 적으셨으면 급여가 아니다. 메모에 은행 이름이나 영문 부호만 있으면 은행이 붙인 것이다 */
const STAMP = /[가-힣]*(?:은행|뱅크|금고|증권|신협|우체국|농협|수협)|[a-z]+/gi, PLAIN = new WeakMap(), plainIn = outs => { let l = PLAIN.get(outs); if (!l) PLAIN.set(outs, l = outs.filter(x => said(x) || quiet(x) && quiet({name: (x.memo || '').replace(STAMP, '')}))); return l; };
/* 그 이름이 적힌 줄. 「김가상 알바」나 「주말알바」처럼 적으셨으면 알바라는 말을 뺀 이름으로 찾고, 「직원1」처럼 남는 이름이 없으면 그대로 적힌 줄만 그분의 것이다. 「알바비」와 「직원급여」는 누구의 것인지 모르는 줄이다 */
const WORK = new RegExp('알바생|' + PAID.source + '|직원', 'g'), solid = v => v.replace(/\s+/g, ''), calls = n => { const own = n.replace(WORK, ' '), name = own.replace(/[^\p{L}]+/gu, ''); return own === n ? x => near(n, told(x)) : name.length > 1 ? x => near(name, told(x)) : solid(own) ? x => solid(told(x)).includes(solid(n)) : () => false; };
const CALLED = new WeakMap(), calledIn = (outs, name) => { let m = CALLED.get(outs); if (!m) CALLED.set(outs, m = new Map()); if (!m.has(name)) m.set(name, outs.filter(calls(name))); return m.get(name); };
/* 급여 몇 건을 더한 것(t). n: 급여의 수, send: 보낼 돈, all: 떼기 전 돈, net: 소득세를 떼지 않은 돈, tax: 하루치마다의 세금 */
const none = () => ({n: 0, send: 0, net: 0, tax: 0, all: 0}), plus = (t, x) => { t.n++; t.send += x.send; t.net += x.net; t.tax += x.tax; t.all += x.all; };
/* 줄의 금액(g)이 급여 몇 건(t)과 얼마나 어긋나는가. 클수록 멀고, 그 급여의 줄이 아니면 -1이다. word: 이름이나 급여라는 말이 적힌 줄인가. near: 그 무렵에 나간 줄인가.
   꼭 맞는 것(0)이 먼저다. 그다음이 보낼 돈의 끝자리만 맞추셨거나 떼기 전 금액과 꼭 같은 것(NEAR)이고, 마지막이 만 원이나 3% 안에서 비슷하기만 한 것(NEAR의 두 배)이다. 같은 갈래에서는 덜 어긋난 쪽이 먼저고, 떼기 전 금액보다 보낼 돈에 가까운 쪽이 먼저다.
   하루 일당의 소득세는 한 번에 보내는 것을 더해 1천 원이 안 되면 떼지 않는다. 그래서 적으신 것과 다르게 묶어 보내셨으면 그 묶음의 세금을 다시 센 금액이 나간다. 다른 끝자리도 그때마다 조금 달라, 급여 하나에 20원까지는 꼭 맞는 것으로 본다. 받는 분 이름을 안 주는 은행의 줄(「모바일이체」)은 그 무렵에 이렇게 꼭 맞게 나간 것만 본다 */
function fitOf(g, t, word, near) {
  const send = Math.abs(g - t.send), due = Math.abs(g - t.net + C.dayOff(t.tax)), all = Math.abs(g - t.all), just = t.n * 20;
  if (word || near) { if (send <= just) return send / 1000; if (due <= just) return 1 + due / 1000; }
  if (!word) return -1; if (!all) return NEAR + 5;
  if (send <= room(t.send)) return (send < 10000 && g % 1000 === 0 ? NEAR : NEAR * 2) + 100 * send / room(t.send);
  return all <= room(t.all) ? NEAR * 2 + 100 + 100 * all / room(t.all) : -1;
}
/* 그 줄이 나갈 때 남아 있을 수 있는 급여들 → [{x: 급여, his: 그분의 이름이 적힌 줄인가, away: 날의 거리, near: 그 무렵인가}]. owns: 그 줄에 이름이 적힌 분들 */
function liveIn(l, row, owns) { const out = []; for (const x of l) if (x.lo <= row.date) { const his = owns.has(x.who); if (row.date > (his ? x.last : x.end)) continue; const away = far(x, row, his); if (away < Infinity) out.push({x, his, away, near: close(x, row)}); } return out; }
/* 한 분의 급여 몇 건을 더하면 그 금액에 닿을 수는 있는가. most: 보낼 돈이 이보다 크면 그 줄의 급여가 아니다 */
const could = (l, g) => { const top = Math.min(l.length, Math.floor(most(g) / Math.min(...l.map(v => v.x.send)))) * Math.max(...l.map(v => v.x.all)); return top + room(top) >= g; };
/* 한 분의 남은 급여(l) 가운데 이어진 몇 건이 그 줄과 맞는 것 → [{some: 급여들, bits, mix, due, top: 점수}] */
function runsIn(l, row) {
  const out = [], his = l.some(v => v.his), word = his || said(row), gain = (word ? SAYS : MUTE) + (his && CALLS);
  for (let e = l.length; e--;) for (let s = e, t = none(), bits = 0n, mix = 0, due = 0, hi = '', away = 0; s >= 0; s--) {
    const {x} = l[s]; plus(t, x); bits |= x.bit; mix += x.mix; due += x.due; away += l[s].away; if (x.hi > hi) hi = x.hi; if (t.send > most(row.g)) break; if (row.date > hi) continue;
    const off = fitOf(row.g, t, word, l[e].near); if (off >= 0) out.push({some: l.slice(s, e + 1).map(v => v.x), bits, mix, due, top: gain - off - away - (s && SKIP)});
  }
  return out;
}
/* 여러 분의 급여(all)를 한꺼번에 보내신 것이 그 줄과 맞는 것. 혼자 맞는 줄이 있는 분(solo)과 일당만 받는 분은 넣어도 보고 빼도 본다. 줄이 없는 분은 금액이 꼭 맞을 때만 뺀다(short). 현금으로 드렸거나 아직 안 보내셨을 수 있다. 일당만 받는 분들의 것은 한꺼번에 보내신 것으로 보지 않는다. 같은 일당을 받는 두 분의 것을 더하면 한 분의 며칠 치와 금액이 같아진다. any: 직원의 이름이 없는 줄인가. 이름이 있으면 그분이 든 것만 본다 */
function packsIn(all, row, owns, solo, any) {
  const live = liveIn(all, row, owns), out = []; let steps = 0; if (!live.some(({x}) => row.date <= x.hi)) return out;
  const each = [...D.index(live, v => v.x.who)].map(([who, l]) => ({who, send: sum(l, v => v.x.send), all: sum(l, v => v.x.all), free: l.every(v => v.x.daily) || l.some(v => solo.has(v.x))})).sort((x, y) => x.free - y.free || y.send - x.send), rest = each.map((_, i) => sum(each.slice(i), u => u.all));
  (function walk(i, who, send, all, short) {
    const u = each[i], max = all + (rest[i] || 0); if (send > most(row.g) || max + room(max) < row.g || ++steps > 3000) return;
    if (u) { walk(i + 1, [...who, u.who], send + u.send, all + u.all, short); walk(i + 1, who, send, all, short || !u.free); return; }
    const l = live.filter(v => who.includes(v.x.who)); if (who.length < 2 || l.every(v => v.x.daily) || !(any || l.some(v => v.his))) return;
    const word = said(row) || l.some(v => v.his), off = fitOf(row.g, {n: l.length, send, net: send, tax: 0, all}, word, l.some(v => v.near)); if (off >= 0 && (off < 1 || !short)) out.push({some: l.map(v => v.x), bits: 0n, mix: 0, due: 0, top: (word ? SAYS : MUTE) - off - sum(l, v => v.away)});
  })(0, [], 0, 0, false);
  return out;
}
/* 남은 급여(pays)와 남은 줄(rows)의 짝 → [[급여들, 줄]]. owned: 줄마다 이름이 적힌 분들. single: 이름이 없어 누구의 것일 수도 있는 줄인가. 여러 분의 것은 같은 날 보내셨거나, 월급날이나 일하신 날이 같은 것을 묶어 본다. 서로 얽히지 않은 급여와 줄은 따로 맞춘다(solve) */
function settle(pays, rows, owned, single) {
  if (!pays.length) return []; const people = [...D.index(pays, x => x.who).values()], groups = [x => x.sent && x.date, x => x.from].flatMap(key => [...D.index(pays.filter(key), key).values()]).filter(l => l.some(x => !x.daily) && l.some(x => x.who !== l[0].who)), solo = new Set(), home = new Map(), root = x => { while (home.has(x)) x = home.get(x); return x; };
  const plans = rows.map(row => { const owns = owned.get(row.id) || new Set(); return {row, owns, live: people.filter(l => owns.has(l[0].who) || single(row)).map(l => liveIn(l, row, owns)).filter(l => l.length && could(l, row.g))}; }); if (groups.length) for (const {row, live} of plans) for (const l of live) for (const v of runsIn(l, row)) for (const x of v.some) solo.add(x);
  const list = plans.map(p => { const packs = groups.flatMap(l => packsIn(l, p.row, p.owns, solo, single(p.row))); return {...p, packs, all: [...new Set([...p.live.flatMap(l => l.map(v => v.x)), ...packs.flatMap(v => v.some)])]}; }).filter(p => p.all.length);
  for (const p of list) for (const x of p.all) { const a = root(x), b = root(p.all[0]); if (a !== b) home.set(a, b); }
  return [...D.index(list, p => root(p.all[0])).values()].flatMap(solve);
}
/* 한데 얽힌 줄들(list)의 짝. 줄을 날짜 차례로 보고, 그래도 남은 줄이 있으면 며칠 치를 한 번에 보내신 줄을 금액이 큰 것부터 먼저 놓고 한 번 더 봐서 점수가 큰 쪽을 고른다. 하루 일당이 같은 분이 여럿이면 하루 치 줄은 누구의 것으로도 보여 길만 갈라지고, 며칠 치 줄은 맞는 곳이 몇 없다.
   알고 두는 드문 가게: 이름이 안 찍히는 통장에서 월요일과 수요일 치는 묶고 화요일 치는 따로 보내시듯 일당을 건너뛰어 묶으신 가게(무작위로 지은 천 곳에 두 곳쯤)와, 하루 일당이 같은 두세 분께 그날, 이레마다, 한 달에 한 번처럼 저마다 다르게 드리신 가게(천 곳에 여섯 곳쯤). 줄 하나가 짝을 못 찾아 그만큼 비용이 한 번 더 선다 */
function solve(list) {
  const a = walk(list), one = p => p.live.some(l => l.some(v => runsIn([v], p.row).length)); if (a.out.length === list.length) return a.out;
  const b = walk([...list.filter(p => !one(p)).sort((x, y) => y.row.g - x.row.g), ...list.filter(one)]); return b.top > a.top ? b.out : a.out;
}
/* 점수가 큰 것부터 세우고, 쓴 금액(mix)이 같은데 점수도 더 낮고 남긴 급여도 나을 것이 없는 것은 버린다. 그런 것이 자리를 다 차지하면 맞는 길이 밀려난다. 먼저 보낼 급여를 쓴 쪽(due가 작은 쪽)이 뒤의 줄에 맞출 것이 많다 */
const best = l => { const least = new Map(); return l.sort((x, y) => y.top - x.top).filter(v => { if (least.get(v.mix) <= v.due) return false; least.set(v.mix, v.due); return true; }); };
/* 줄을 list의 차례로 보면서, 그 줄을 어느 급여의 것으로 볼지와 아무 것도 아닌 줄로 남길지를 여러 길로 함께 가 보고, 끝에서 점수(top)가 가장 큰 길을 고른다. used: 그 길에서 이미 쓴 급여의 비트. mix: 분마다 쓴 금액. 분마다 다른 수를 곱해 하나로 더했다. due: 쓴 급여마다 보낼 수 있는 마지막 날을 더한 것. out: 그 길에서 맞춘 짝. last: 이 줄에서도 못 쓰면 끝내 줄이 없는 적으신 급여 */
function walk(list) {
  const out = [], bitsOf = l => l.reduce((n, x) => n | x.bit, 0n), all = [...new Set(list.flatMap(p => p.all))], own = new Map(); all.forEach((x, i) => { if (!own.has(x.who)) own.set(x.who, 1 + 7919 * own.size); x.bit = 1n << BigInt(i); x.mix = x.send * own.get(x.who); });
  let ways = [{top: 0, used: 0n, mix: 0, due: 0, out: null}], after = 0n;
  for (const p of [...list].reverse()) { p.last = p.all.filter(x => x.cut && !(after & x.bit)); after |= bitsOf(p.all); for (const v of p.packs) { v.bits = bitsOf(v.some); v.mix = sum(v.some, x => x.mix); v.due = sum(v.some, x => x.due); } }
  for (const {row, live, packs, last} of list) {
    const next = [], kept = l => l.map(v => ({...v, top: v.top + sum(v.some, x => (last.includes(x) ? x.cut : 0))})), many = kept(packs), mine = live.map(l => ({l, bits: bitsOf(l.map(v => v.x)), runs: new Map()}));
    for (const way of ways) {
      const top = way.top - sum(last, x => (way.used & x.bit ? 0 : x.cut)), add = v => next.push({top: top + v.top, mix: way.mix + v.mix, due: way.due + v.due, way, v}); next.push({top, mix: way.mix, due: way.due, way, v: null}); for (const v of many) if (!(way.used & v.bits)) add(v);
      for (const {l, bits, runs} of mine) { const gone = way.used & bits; if (!runs.has(gone)) runs.set(gone, best(kept(runsIn(l.filter(v => !(gone & v.x.bit)), row)))); runs.get(gone).forEach(add); }
    }
    const l = best(next); ways = l.slice(0, WAYS).filter(v => v.top >= l[0].top - LAG).map(({way, v, ...x}) => ({...x, used: v ? way.used | v.bits : way.used, out: v ? {some: v.some, row, out: way.out} : way.out}));
  }
  for (let v = ways[0].out; v; v = v.out) out.push([v.some, v.row]); return {out, top: ways[0].top};
}
/* taken: 이미 쓴 줄. names: 직원으로 적으신 이름들. 그 이름이 적힌 줄은 다른 분의 급여가 아니다. 「김가상 외 2명」처럼 여러 분께 한꺼번에 보내신 줄에는 한 분의 이름만 적히기도 해서, 그때만 함께 본다.
   lo, hi: 그 급여의 줄을 보는 첫날과 마지막 날. last: 여러 번 치를 모아 보내셨을 때 그 가운데 앞의 것이 닿는 마지막 날. end: 이름이 없는 줄이면 여기까지. 일당은 한 달 반이다. 몇 달 치 일당을 더하면 남의 월급과 우연히 맞는다. due: hi를 날수로. 적으신 일당은 이름 없는 줄이 닿는 마지막 날이다 */
function paidRows(outs, taken, pays, names) {
  // 같은 날이면 이름 차례다. 앱이 붙인 열쇠는 무작위라, 열쇠로만 세우면 같은 자료에서도 짝이 달라진다
  const place = x => x.from + x.date + x.names[0] + x.id, used = new Set(taken), found = new Map(), line = pays.filter(x => x.send).map(x => ({net: x.send, tax: 0, ...x, bit: 0n, mix: 0, cut: x.sent ? LOST : 0, lo: x.daily && !x.sent ? x.from : D.shift([x.from, x.date].sort()[0], -EARLY), hi: [D.shift(x.date, EARLY), D.shift(x.from, 20)].sort()[1], end: D.shift(x.from, x.daily ? 45 : 100), last: D.shift(x.from, 100)})).map(x => ({...x, due: D.gap(R.FIRST + '-01', x.daily && x.sent ? D.shift(x.date, EARLY) : x.hi)})).sort((x, y) => (place(x) < place(y) ? -1 : 1));
  const open = rows => rows.filter(x => !used.has(x.id)), keep = pairs => { for (const [l, row] of pairs) { used.add(row.id); const whole = !about(row.g, sum(l, x => x.send)); l.forEach((x, i) => found.set(x.id, {row, n: l.length, lead: !i, whole})); } return pairs.length; };
  if (!outs.length) return found;
  const owns = new Map(); for (const l of D.index(line, x => x.who).values()) for (const n of new Set(l.flatMap(x => x.names))) for (const row of n ? calledIn(outs, n) : []) owns.set(row.id, (owns.get(row.id) || new Set()).add(l[0].who));
  const plain = new Set(plainIn(outs)), rows = outs.filter(x => plain.has(x) || owns.has(x.id)), other = new Set(names.flatMap(n => calledIn(outs, n)).map(x => x.id));
  // 사이의 급여가 제 줄을 찾아 빠지면 앞뒤의 급여가 이어진다. 그래서 남은 것끼리 한 번 더 본다
  while (keep(settle(line.filter(x => !found.has(x.id)), open(rows), owns, row => plain.has(row) && !other.has(row.id))));
  return found;
}
/* 통장과 견줄 금액. r: 하루 일당이면 그 일당{pay, n}. 석 달을 이어 오신 분의 세금은 묶음에 따라 달라지지 않는다 */
const sumsOf = (slip, r) => ({send: slip.send, all: slip.g, ...(r && !slip.regular ? {net: slip.send + slip.cuts.a + slip.cuts.b, tax: C.dayTax(r)} : {})});
/* 보낸 급여를 통장에서 찾을 꼴로 */
const paidOf = r => ({id: r.id, who: r.who, names: [r.name, r.once], ...sumsOf(r.slip, r.daily && r), date: r.sent, from: r.last || r.slip.payday || r.sent, daily: !!r.daily, sent: true});
/* 통장 자료가 닿는 때. around: 그날의 앞 열흘과 뒤 열흘에 모두 통장 줄이 있는가. seen: 그달 보험료를 내실 수 있는 동안, 곧 그달 20일 앞부터 기한 뒤까지 닿는가 */
const REACH = new WeakMap(), reachOf = raws => {
  let v = REACH.get(raws); if (v) return v; const dates = new Set(raws.filter(r => r.kind === 'bank').map(r => r.date)), [first = '9'] = [...dates].sort(), around = due => [-9, 1].every(from => Array.from({length: 10}, (_, i) => D.shift(due, from + i)).some(d => dates.has(d)));
  REACH.set(raws, v = {around, seen: m => first <= m + '-20' && around(C.tenth(m))}); return v;
};
/* 보험료로 나간 줄이 무엇의 몫인가. 한 공단이 다른 보험료까지 걷으니 공단 이름을 떼고 보험 이름부터 찾고, 보험 이름이 없으면 그 공단의 것으로 본다. 보험회사에 내신 것은 직원의 4대보험이 아니다 */
const ALL = ['np', 'hi', 'ei', 'wc'], AT_ONCE = /사회보험|[4사]대\s*보험|통합징수/, COMPANY = /생명|화재|손보|손해|해상|라이프|무배당/, OFFICE = /국민건강보험(?:공단)?|건강보험공단|건보공단|국민연금공단|연금공단|근로복지공단/g;
const NAMED = [[/국민연금/, ['np']], [/건강보험|건보|장기요양/, ['hi']], [/고용.{0,3}산재/, ['ei', 'wc']], [/고용보험/, ['ei']], [/산재/, ['wc']]], HOUSE = [[/연금공단/, ['np']], [/건강보험|건보/, ['hi']], [/근로복지공단/, ['ei', 'wc']]];
function levyOf(text) {
  if (COMPANY.test(text)) return null; if (AT_ONCE.test(text)) return ALL;
  const rest = text.replace(OFFICE, ' '), ks = NAMED.filter(([re]) => re.test(rest)).flatMap(([, l]) => l); return ks.length ? ALL.filter(k => ks.includes(k)) : HOUSE.find(([re]) => re.test(text))?.[1] || null;
}
/* 일한 달마다 보험별 직원 몫과 사장님 몫. 장기요양은 건강보험과 한 고지서로 나온다. 보험료 지원이 끝난 다음 달에는 고지서가 직원에게 뗀 돈보다 적을 수 있다. 그때는 고지서만큼이 직원 몫이고, 0보다 작아지지는 않는다.
   cost: 비용을 셀 때 쓴다. 고지서보다 많이 뗀 돈은 사장님께 남으므로 다른 보험의 사장님 몫에서 뺀다. 그러고도 남은 것(over)은 그달 급여의 비용에서 뺀다(sparesOf) */
const shareOf = (slips, cost = false) => {
  const s = {np: 0, hi: 0, ei: 0, wc: 0}, b = {...s}; for (const {cuts: c, shop: h} of slips) { s.np += c.np; s.hi += c.hi + c.lc; s.ei += c.ei; b.np += h.np; b.hi += h.hi + h.lc; b.ei += h.ei; b.wc += h.wc; }
  let over = 0; for (const k of ['np', 'ei']) if (b[k] < 0) { const n = Math.min(-b[k], s[k]); s[k] -= n; over += n; b[k] = 0; }
  if (cost) for (const k of ['hi', 'wc', 'np', 'ei']) { const n = Math.min(over, b[k]); s[k] += n; b[k] -= n; over -= n; }
  return {staff: s, shop: b, ...(cost && over ? {over} : {})};
};
const amount = (o, ks) => sum(ks, k => o[k]);
/* 고지서와 계산이 이만큼까지 다른 것은 같은 것으로 본다. 몇천 원이나 5%까지다 */
const slack = n => Math.max(5000, n * .05), size = x => amount(x.staff, ALL) + amount(x.shop, ALL);
/* 보험료로 나간 줄마다 어느 달 무엇의 몫이고 얼마가 비용인지(list)와, 빠짐없이 낸 달(full). 직원 몫은 이미 급여에 들어 있어 뺀다. 계산보다 많이 나갔으면 사장님 본인 몫이 함께 나간 것으로 본다. 본인 국민연금은 비용이 아니고 본인 건강보험은 비용이다(소득세법 시행령 제55조 제1항 제11호와 제11호의2).
   계산보다 적게 나갔으면 두 몫의 크기대로 나누고, 남은 몫은 그 뒤에 나간 줄로 마저 채운다. 나눠 내실 수 있다. 그달 20일부터 다음 달 19일까지 나간 것을 그달 보험료로 보고, 그달 것이 이미 다 나갔으면 늦게 낸 앞 두 달의 것인지 본다.
   20일부터 그달 말일까지 나간 줄은, 기한이 다음 달인 그달 것보다 이달 10일이 기한이던 앞달 것을 늦게 내신 것이기 쉽다. 그 무렵부터 뒤에 냈다고 적으신 달(mark)이나 그 기한 무렵의 통장 자료가 있는데 나간 적이 없는 달(seen)이 있고, 금액이 그달 것보다 멀지 않으면 적으신 달, 앞의 달의 차례로 채운다. 이미 내신 달을 한 번 더 여쭙는 것보다 낼 달을 빠뜨리는 것이 나쁘다.
   waiting: 그달에 다니셨지만 급여를 보냈다고 적지 않으신 분들의 몫. 고지서에는 함께 들어 있어 사장님 본인 것으로 보지 않는다. 그분의 급여가 아직 장부에 없으니 직원 몫까지 비용이다. 그 가운데 shares에 이미 든 것(held)은 두 번 넣지 않는다. 그달 급여를 한 분도 보냈다고 적지 않으셨으면 앞달의 것으로 넘기지 않고 통장 줄 그대로 둔다.
   고지서가 모두 직원에게 뗀 돈이면 비용(g)은 0이다. 보험료 지원이 끝난 다음 달이 그렇다. 그래도 그 보험을 낸 줄이다. 빼 두면 통장 줄이 그대로 비용이 된다
   bits: 계산보다 조금 적게 나가 다 내신 것으로 본 보험의 나머지. 나눠 내신 것일 수 있어, 뒤에 그만큼이 나가면 그달 것으로 잇는다
   broad: 「건강보험」이라고만 적힌 줄을 네 가지를 한 번에 내신 것으로 어림한 달 */
function levied(outs, shares, {waiting = () => null, seen = () => false, mark = () => ''} = {}) {
  const rows = outs.flatMap(row => { const want = levyOf(told(row)); return want ? [{row, want, at: day8(D.shift(row.date, -19))}] : []; }), list = [], full = new Set(), broad = new Set();
  // 달과 보험마다 아직 안 나간 [직원 몫, 사장님 몫]
  const left = new Map([...shares].map(([m, x]) => [m, new Map(ALL.filter(k => x.staff[k] + x.shop[k] > 0).map(k => [k, [x.staff[k], x.shop[k]]]))])), bits = new Map([...shares.keys()].map(m => [m, new Map()]));
  for (const {row, want, at} of rows) {
    const alone = rows.filter(x => x.at === at).length === 1, last = D.monthShift(at, -1), prior = D.monthShift(at, -2), owed = m => { const x = left.get(m), w = x ? null : waiting(m); return x ? sum(want, k => sum(x.get(k) || [], n => n)) : w ? amount(w.staff, want) + amount(w.shop, want) : 0; };
    const behind = day8(row.date) !== at ? [] : [prior, last].filter(m => { const on = mark(m); return left.has(m) && owed(m) > 0 && (on ? on >= D.shift(row.date, -EARLY) && (m === last || seen(m)) : seen(m)) && Math.abs(row.g - owed(m)) <= Math.abs(row.g - owed(at)); }).sort((x, y) => !mark(x) - !mark(y));
    for (const m of new Set([...behind, at, last, prior])) {
      const x = left.get(m); if (!left.has(m) && size(waiting(m) || shareOf([]))) break; if (!x) continue;
      const bit = bits.get(m), few = want.some(k => x.has(k)) ? [] : (broad.has(m) ? ALL : want).filter(k => bit.has(k)), [mine0, shop0] = [0, 1].map(i => sum(few, k => bit.get(k)[i])), small = mine0 + shop0;
      if (small && row.g <= small + Math.min(small, slack(small))) {
        const {held = {}} = shares.get(m), part = Math.min(1, row.g / small); list.push({m, ks: few, row, g: Math.floor(shop0 * part) + Math.max(0, row.g - Math.ceil(small)), theirs: few.some(k => held[k] > 0), own: 0});
        for (const k of few) if (part < 1) bit.set(k, bit.get(k).map(n => n * (1 - part))); else bit.delete(k); break;
      }
      if (!x.size) continue;
      // 「건강보험」이라고만 적혔어도 남은 네 가지를 더한 금액이 다 나갔고 다른 보험료 줄이 없으면 한 번에 내신 것이다
      const every = [...x.keys()], rest = (ks, i) => sum(ks, k => x.get(k)[i]), whole = rest(every, 0) + rest(every, 1), wide = want !== ALL && alone && want.includes('hi') && x.has('hi') && row.g >= whole - slack(whole), ks = wide ? every : want.filter(k => x.has(k)), mine = rest(ks, 0), shop = rest(ks, 1), all = mine + shop;
      if (!all) continue;
      const {held = {}} = shares.get(m), past = Math.max(0, row.g - all), others = past ? waiting(m) : null, theirs = others ? Math.min(past, sum(ks, k => Math.max(0, others.staff[k] + others.shop[k] - (held[k] || 0)))) : 0, g = row.g < all ? Math.floor(row.g * shop / all) : Math.round(ks.includes('np') ? shop + theirs : row.g - mine);
      const less = Math.max(0, 1 - row.g / all), done = row.g >= all - slack(all); for (const k of ks) { const rest = x.get(k).map(n => n * less); if (done) x.delete(k); if (less) (done ? bit : x).set(k, rest); }
      // 네 가지를 더한 것보다 훨씬 많으면 사장님 본인 것까지 건강보험만 내신 것일 수도 있다. 비용은 적게 잡히는 쪽으로 세되, 네 가지를 다 내셨다고 보지는 않는다
      if (!x.size && !(wide && row.g > whole + slack(whole))) full.add(m); if (wide) broad.add(m); list.push({m, ks, row, g, theirs: theirs > 0 || ks.some(k => held[k] > 0), own: Math.max(0, Math.round(past - theirs))}); break;
    }
  }
  return {list, full, broad};
}
/* 앞달에 하루도 나오지 않으셨는가. 넘기신 달이거나 「0시간」이라고 적으신 달이다. 그러면 두 달에 걸친 첫 주의 주휴가 없다 */
const idleAt = (recs, p, m) => { const was = recs.get(keyOf(p.id, D.monthShift(m, -1))); return !!was && (!!was.off || was.work === 0); };
/* 보험료 지원금(solio-wage-calc.cjs의 helpOf)을 세는 한 곳. 그달 보험료를 기한 안에 다 내시면 다음 달 고지서에서 빼 주는 돈이다. 그래서 다음 달에 그 보험료를 낼 분이 가게에 한 분도 없으면 그달 몫은 지원받지 못한다(국민연금공단 「사업장 실무안내」의 보험료 지원 방법)
   as(사람, 달): 그달 조건의 사람. 지원받지 못하는 보험(lost)까지 적는다
   of(사람, 달): 그달 지원금. 보내실 때 얼마를 덜 떼셨는지와 상관없이, 지금 적힌 직원과 지원으로 센다. 뒤에 오신 분의 입사일을 고치시면 앞에 보내신 달의 지원금도 달라진다. 받지 않는 달이나 넘기신 달이면 null
   gives(사람, 달): 아직 안 보낸 그달에 드릴 돈이 있는가. 없으면 그달은 넘기시게 되니, 돌려 드릴 돈을 거기에 더하지 않는다
   left(사람, 달): 그달 급여가 없는 분의 앞달 지원금. 그만두셨어도 함께 일하는 분의 고지서에서 빠진다. 그 고지서를 내셨거나 기한의 달이 지났으면 그때 굳혀 둔 것(slip.rest)이다(lay). 그달 급여가 있는 분이면 undefined
   rest(달): 그달의 left를 모두 모은 것 → [{p: 사람, slip: 그것만 담은 셈}] */
function aidsOf({staff = [], month = [], day = []}, crew) {
  const recs = new Map(month.map(r => [r.id, r])), seen = new Map(), made = new Map(), runs = new Map(), here = (p, m) => worked(p, m) && !recs.get(keyOf(p.id, m))?.off;
  /* 지원을 빼기 전의 그달 보험료. 보내셨으면 그때의 셈이고, 아니면 약속대로 센다 */
  const bare = (p, m) => { const id = keyOf(p.id, m), r = recs.get(id); let v = made.get(id); if (!v) made.set(id, v = r?.sent ? {steady: r.slip.steady, ...C.bareOf(r.slip)} : C.slip({...C.personAt(p, m), aided: false}, m, r || {}, {crew, idle: idleAt(recs, p, m)})); return v; };
  const daily = r => { if (r.sent) return r.slip; let v = runs.get(r.who); if (!v) runs.set(r.who, v = C.dayRun(staff.find(p => p.id === r.who) || {}, day.filter(x => x.who === r.who))); return v.get(r.id).slip; };
  /* 그달에 국민연금과 고용보험의 보험료가 저마다 나오는가. 하루 일당만 있는 달과, 들어오셨지만 일할 날이 하루도 없는 달이 있어 금액으로 본다 */
  const due = m => { let v = seen.get(m); if (!v) { const l = [...staff.filter(p => here(p, m)).map(p => bare(p, m)), ...day.filter(r => day8(r.last) === m).map(daily)], has = k => l.some(x => x.cuts[k] + x.shop[k] > 0); seen.set(m, v = {np: has('np'), ei: has('ei')}); } return v; };
  const as = (p, m) => { const q = C.personAt(p, m), next = p.aided && due(D.monthShift(m, 1)), lost = next ? ['np', 'ei'].filter(k => !next[k]) : []; return lost.length ? {...q, lost} : q; };
  const of = (p, m) => { if (!p.aided || !p.aid || m < day8(p.aid) || !here(p, m)) return null; const x = bare(p, m); return C.helpOf(as(p, m), m, x.steady, x); };
  const held = (p, m) => recs.get(keyOf(p.id, D.monthShift(m, -1)))?.slip?.rest, left = (p, m) => (!steady(p) || here(p, m) ? undefined : held(p, m) ?? of(p, D.monthShift(m, -1)));
  return {as, of, gives: (p, m) => bare(p, m).g > 0, left, rest: m => staff.filter(p => p.aided || held(p, m)).flatMap(p => { const h = left(p, m); return h && C.helpAll(h) ? [{p, slip: C.relief(h)}] : []; })};
}
/* 그달에 다니셨지만 급여를 보냈다고 적지 않으신 분들의 보험료 몫. 요율을 모르는 앞의 달은 null. closed: 보낸 급여가 있는 달들. 급여가 없는 분의 앞달 지원금(rest)은 그런 달이면 보낸 급여의 몫에서 이미 뺐다 */
function waitingOf({staff = [], month = []}, aids, closed) {
  const recs = new Map(month.map(r => [r.id, r])), done = r => r?.sent || r?.off, seen = new Map();
  const of = m => shareOf([...staff.filter(p => worked(p, m) && !done(recs.get(keyOf(p.id, m)))).map(p => C.slip(aids.as(p, m), m, {}, {last: aids.of(p, D.monthShift(m, -1))})), ...(closed.has(m) ? [] : aids.rest(m).map(x => x.slip))]);
  return m => { if (!seen.has(m)) seen.set(m, m < R.FIRST ? null : of(m)); return seen.get(m); };
}
/* 냈다고 적으신 보험료(ins)에 지금 남은 몫. 적으신 뒤에 지우셨거나, 일하지 않은 달로 넘기셨거나, 다니신 날이나 일하신 날을 고쳐 그달에 안 계시게 된 분의 몫은 뺀다. 그대로 두면 없는 분의 보험료가 비용에 남는데 거두실 곳이 없다. 다 빠졌으면 적지 않으신 것과 같다 */
function marksOf({ins = [], staff = [], month = [], day = []}) {
  const off = new Set(month.filter(r => r.off).map(r => r.id));
  return ins.map(({who = [], ...x}) => {
    const here = new Set([...day.filter(r => day8(r.last) === x.id).map(r => r.id), ...staff.filter(p => worked(p, x.id)).map(p => keyOf(p.id, x.id)).filter(id => !off.has(id))]), gone = who.filter(w => !here.has(w.id));
    return {...x, who: who.map(w => w.id), rows: x.rows.map(([k, u, v], i) => [k, u - sum(gone, w => w.rows[i][1]), v - sum(gone, w => w.rows[i][2])])};
  }).filter(x => x.rows.some(([, u, v]) => u + v));
}
/* 보낸 급여와 보험료를 통장 줄과 맞춘 것. used: 급여로 나간 줄. 급여로 쓴 줄은 보험료로 다시 쓰지 않는다. 보험료는 보낸 급여에서 센 몫과 냈다고 적으실 때 센 몫 가운데 큰 것으로 맞춘다. 급여를 아직 안 적으신 달도, 냈다고 적으신 뒤에 더 적으신 급여가 있는 달도 통장의 보험료와 두 번 세지 않는다.
   비용에서 빼는 것은 보낸 급여에 들어 있는 직원 몫뿐이다. 냈다고 적으신 금액에 아직 급여를 안 적으신 분의 몫이 들어 있으면(held) 직원 몫까지 비용이고, 급여를 적으시면 빠진다 */
function matched(things, raws, began, crew) {
  const outs = outsOf(raws), sent = sentOf(things, began), ins = marksOf(things), aids = aidsOf(things, crew), paid = D.index(sent, r => r.work), waiting = waitingOf(things, aids, paid), shares = new Map([...paid].map(([m, l]) => [m, shareOf([...l, ...aids.rest(m)].map(x => x.slip), true)]));
  for (const {id, rows} of ins) {
    const {staff: s, shop: h, over} = shares.get(id) || shareOf([]); if (shares.has(id) && size({staff: s, shop: h}) >= sum(rows, ([, x, y]) => x + y)) continue;
    const late = waiting(id) || shareOf([]), held = Object.fromEntries(rows.map(([k, x, y]) => [k, Math.max(0, Math.min(late.staff[k] + late.shop[k], x + y - s[k] - h[k]))]));
    shares.set(id, {staff: s, shop: Object.fromEntries(rows.map(([k, x, y]) => [k, Math.max(h[k], x + y - s[k])])), held, ...(over ? {over} : {})});
  }
  const names = [...new Set((things.staff || []).map(p => p.name))].sort(), found = paidRows(outs, [], sent.map(paidOf), names), used = new Set([...found.values()].map(x => x.row.id)), marks = new Map(ins.map(x => [x.id, x.at]));
  return {sent, ins, names, aids, pays: sent.map(r => ({r, ...found.get(r.id)})), used, shares, levies: levied(outs.filter(x => !used.has(x.id)), shares, {waiting, seen: reachOf(raws).seen, mark: m => marks.get(m) || ''}).list};
}

/* ── 장부에 더할 나간 돈 ── */
/* 급여 줄. 세금과 보험료를 떼기 전 금액이 비용이고, 통장에서는 뗀 금액이 나간다. 뗄 돈이 더 많아 보낸 돈이 없는 급여는 통장에서 찾지 않는다(got이 없다). 여럿을 한 번에 보내셨으면 첫 급여(lead)만 그 줄과 한 건이 되고 나머지는 비용만 센다.
   통장에서 찾았으면 적으신 날이 아니라 통장의 날로 적는다. 장부는 앞뒤 이레에서 금액이 같은 가장 가까운 줄과 한 건으로 합치므로, 날이 다르면 짝이 어긋난다. spare: 떼신 보험료 가운데 고지서에 없어 사장님께 남은 돈. 비용에서 뺀다 */
const backOf = slip => (slip.back ? slip.back.np + slip.back.ei : 0), word = m => `${monthNo(m)}월`, wordsOf = list => list.map(x => word(x.m)).join(', '), payLine = ({r, row, n = 1, lead = true, whole}, spare = 0) => ({id: r.id, date: row?.date || r.sent, name: r.daily ? `${r.name} 일당` : `${r.name} ${word(r.work)} 급여`, g: r.slip.g - spare, cat: '급여', why: '인건비', ...(r.slip.send && lead ? {got: row?.g ?? r.slip.send} : {}), who: row && !near(r.name, told(row)) ? row.name : r.name, account: '급료', proof: '원천징수', say: (!r.slip.cut ? '떼는 돈 없이 보낸 급여입니다.' : r.slip.send ? `${won(r.slip.g)}에서 세금과 보험료 ${won(r.slip.cut)}을 ${whole && n < 2 ? `떼고 보내는 급여인데, 통장에서는 떼지 않은 ${won(row.g)}이 나갔습니다.` : '떼고 보낸 급여입니다.'}` : `${won(r.slip.g)}에서 떼는 세금과 보험료가 ${won(r.slip.cut)}이라 보낸 돈이 없는 급여입니다.`) + (r.slip.back ? ` 앞의 급여에서 더 떼었던 보험료 지원금 ${won(backOf(r.slip))}을 더해 보냈습니다.` : '') + (spare ? ` 떼신 보험료가 고지서보다 ${won(spare)} 많아 그만큼은 비용에서 뺐습니다.` : '') + (n > 1 ? ` 통장에서는 급여 ${n}건을 더한 ${won(row.g)}이 한 번에 나갔습니다.` : '')});
/* 4대보험료 줄. 통장의 그 출금과 한 건이 되어(got) 직원 몫을 뺀 만큼만 비용으로 남는다. 급여를 떼기 전 금액으로 적으므로, 이 줄이 없으면 통장의 보험료에 든 직원 몫을 두 번 세게 된다 */
const INS = Object.freeze({np: '국민연금 보험료', hi: '건강보험료', ei: '고용보험료', wc: '산재보험료'});
/* 보험료 줄의 열쇠. 같은 달 같은 보험을 나눠 내셨으면 뒤의 줄에 번호를 붙인다 */
const levyId = (l, i) => { const at = x => `ins.${x.m}.${x.ks.join('')}`, id = at(l[i]), n = l.slice(0, i).filter(x => at(x) === id).length; return n ? `${id}.${n + 1}` : id; };
function feesOf({levies, shares, ins}) {
  const told4 = ks => (ks.length > 2 ? '4대보험료' : ks.map(k => INS[k]).join('와 '));
  return [
    ...levies.map(({m, ks, row, g, theirs, own}, i) => ({id: levyId(levies, i), date: row.date, name: `${word(m)} ${told4(ks)}${theirs || !g ? '' : ' 사장님 몫'}`, g, cat: '보험', why: '면세', got: row.g, who: row.name,
      say: `통장에서 ${won(row.g)}이 나갔습니다.${!g ? ' 모두 급여에서 이미 뗀 직원 몫이라 비용으로 세지 않았습니다.' : g < row.g ? ' 직원 몫은 급여에 이미 들어 있어 뺐습니다.' : theirs ? '' : ' 모두 사장님 몫입니다.'}${theirs ? ' 아직 보냈다고 적지 않으신 급여의 보험료는 그대로 비용에 넣었습니다.' : ''}${own && ks.includes('np') ? ` 사장님 본인의 보험료로 보이는 ${won(own)}도 비용으로 세지 않았습니다.` : ''}`})),
    // 냈다고 적으신 달은 통장에서 찾지 못한 보험만 계산한 금액으로 적는다. 그 뒤에 적으신 급여가 있으면 그 몫까지다. 기한이 지나 적으셨으면 기한에 내신 것으로 본다. 자동이체로 내시는 분이 많고, 해를 넘겨 적으셔도 그해의 비용이다
    // 통장에서 계산보다 적게 나간 보험의 나머지는 적지 않는다. 보험료를 지원받는 가게는 고지서가 계산보다 적어, 더 적으면 내지 않은 돈이 비용이 된다
    ...ins.flatMap(x => { const {staff, shop, held = {}} = shares.get(x.id), met = levies.filter(l => l.m === x.id).flatMap(l => l.ks), rest = ALL.filter(k => shop[k] > 0 && !met.includes(k)), g = amount(shop, rest), mixed = rest.some(k => held[k] > 0); return g ? [{id: 'ins.' + x.id, date: [x.at, C.tenth(x.id)].sort()[0], name: `${word(x.id)} ${told4(rest)}${mixed ? '' : ' 사장님 몫'}`, g, cat: '보험', why: '면세', say: `솔리오가 계산한 금액이라 고지서와 조금 다를 수 있습니다.${amount(staff, rest) ? ' 직원 몫은 급여에 이미 들어 있어 뺐습니다.' : ''}${mixed ? ' 아직 보냈다고 적지 않으신 급여의 보험료는 그대로 비용에 넣었습니다.' : ''}`}] : []; }),
  ];
}
/* 직원에게 돌려 드린 보험료. 고지서에서 빠진 지원금 가운데 직원의 몫이라, 돌려 드린 만큼 비용이다. backLine: 그만두신 분께 따로 보내신 것(told의 back), addLine: 급여에 더해 보내신 것. 통장에서는 그 급여와 한 줄이라 got을 주지 않는다 */
const backsOf = ({told = []}) => told.filter(x => x.id.startsWith('back.')), backName = name => `${name}님께 돌려 드린 보험료`, backLine = ({id, at, name, list, np, ei}) => ({id, date: at, name: backName(name), g: np + ei, got: np + ei, cat: '보험', why: '면세', who: name, say: `${wordsOf(list)} 급여에서 더 떼었던 나라의 보험료 지원금을 돌려 드린 것입니다.`});
const addLine = ({r, row}) => ({id: 'back.' + r.id, date: row?.date || r.sent, name: backName(r.name), g: backOf(r.slip), cat: '보험', why: '면세', say: `${wordsOf(r.slip.back.list)} 급여에서 더 떼었던 나라의 보험료 지원금입니다. ${word(r.work)} 급여에 더해 보냈습니다.`});
/* 고지서를 모두 더한 것보다 더 떼신 보험료(over)를 그달 급여에 나눈 것 → Map(급여의 열쇠, 비용에서 뺄 금액). 그만두신 분의 지원금이 남은 분들의 고지서보다 클 때 생긴다. 저마다 떼신 보험료까지만 뺀다 */
function sparesOf({sent, shares}) {
  const left = new Map([...shares].map(([m, x]) => [m, x.over || 0])), out = new Map(); for (const {id, work, slip: {cuts, g}} of sent) { const n = Math.min(left.get(work), cuts.np + cuts.hi + cuts.lc + cuts.ei, g - 1); if (n > 0) { out.set(id, n); left.set(work, left.get(work) - n); } } return out;
}
/* 장부는 드린 차례대로 짝을 짓는다. 이름이 적힌 줄과 맞은 급여부터 드려, 「일당」 줄과 맞은 것이 같은 날 같은 금액의 「한일용 일당」 줄을 먼저 갖지 않게 한다 */
const spends = (things, raws) => { const m = matched(things, raws), spare = sparesOf(m), named = ({r, row}) => !!row && near(r.name, told(row)); return [...[...m.pays.filter(named), ...m.pays.filter(x => !named(x))].map(x => payLine(x, spare.get(x.r.id))), ...feesOf(m), ...backsOf(things).map(backLine), ...m.pays.filter(x => x.r.slip.back).map(addLine)]; };

/* ── 지금 할 일 ── */
/* 아직 안 보낸 달과 월급날. until: 이 날까지 월급날이 오는 달만 */
function openOf(p, recs, until) {
  const out = []; let n = 0;
  for (let m = p.from; (!p.end || m <= day8(p.end)) && n < 120; m = D.monthShift(m, 1), n++) { const day = C.paydayOf(p, m); if (day > until) break; const r = recs.get(keyOf(p.id, m)); if (!r?.sent && !r?.off) out.push({m, day}); }
  return out;
}
/* 화면에 보일 조건: 아직 안 보낸 첫 달의 것. 더 보낼 달이 없으면 이번 달의 것이다 */
const nextOf = (p, recs, today) => openOf(p, recs, D.shift(today, 400))[0], shownAt = (p, recs, today) => nextOf(p, recs, today)?.m || day8(today);
/* 달마다 바뀔 수 있는 칸. HOME은 드리는 방법이 바뀌어도 그대로 이어지는 것이다 */
const HOME = ['family', 'kids', 'age'], TERM = ['kind', 'pay', 'meal', 'days', 'mins', 'base', ...HOME];
/* 고치신 칸(keys)만 그달(on)부터 바꾼다. 뒤의 달에 정해 두신 칸은 그대로 두고, 정해 두지 않은 칸은 지금 고치신 것을 따라간다. 드리는 방법이 바뀌면 모든 칸을 새로 적고, 앞의 방법으로 정해 두신 금액과 시간은 버린다.
   월급은 일하는 시간이 달라지면 최저임금으로 맞춰 둔 금액(least)도 달라지니 그달부터 방법이 바뀌는 달 앞까지의 것을 함께 거둔다. 모자라면 그때 다시 알린다 */
function reterm(terms, {on, ...term}, keys) {
  const turn = keys.includes('kind'), pick = Object.fromEntries((turn ? TERM : keys).map(k => [k, term[k]])), [head] = terms, at = Math.max(0, terms.findIndex(x => x.on === on)), after = terms.slice(1).filter(x => x.on > on), next = after.findIndex(x => x.kind), again = term.kind === 'month' && (keys.includes('days') || keys.includes('mins'));
  // 금액을 고치시면 그달에 최저임금으로 맞춰 둔 것(least)은 없앤다
  const lay = ({least, ...was}) => ({...was, ...(least && !again && !Object.hasOwn(pick, 'pay') ? {least} : {}), ...pick, on}), some = l => l.filter(x => Object.keys(x).length > 1), home = x => Object.fromEntries(Object.entries(x).filter(([k]) => k === 'on' || HOME.includes(k)));
  const rest = turn ? [...some((next < 0 ? after : after.slice(0, next)).map(home)), ...(next < 0 ? [] : after.slice(next))] : again ? some(after.map((x, i) => { const {least, ...bare} = x; return next < 0 || i < next ? bare : x; })) : after;
  return on <= head.on ? [lay(head), ...rest] : [...terms.filter(x => x.on < on), lay(terms[at].on === on ? terms[at] : {}), ...rest];
}
/* 그달부터 금액이 이만큼은 되게 한다. 그 앞에 금액을 더 올리시면 올리신 금액이 이어진다 */
const atLeast = (terms, on, least) => (on <= terms[0].on ? [{...terms[0], least}, ...terms.slice(1)] : [...terms.filter(x => x.on < on), {...terms.find(x => x.on === on), on, least}, ...terms.filter(x => x.on > on)]);
/* 장부가 그대로면 다시 세지 않는 것들 */
const SEEN = new WeakMap(), weigh = b => { let v = SEEN.get(b); if (!v) SEEN.set(b, v = weighed(b)); return v; };
function weighed(b) {
  const T = b.things, crew = b.set.crew, {today} = b, staff = T.staff || [], began = b.set.began || '', recs = new Map((T.month || []).map(r => [r.id, r])), by = (l = []) => new Map(l.map(x => [x.id, x])), {sent, ins, names, aids, pays, used} = matched(T, b.data.read, began, crew), marks = {ins: by(ins), doc: by(T.doc), told: by(T.told)};
  // 지원받는 달인데 더 떼고 보내신 급여의 지원금은, 그 뒤에 아직 안 보낸 첫 급여에 더해 돌려 드린다(owedIn). 정해지기 전에 보내셨거나, 받고 계신 것을 늦게 적으셨거나, 뒤에 오신 분의 입사일을 고쳐 받게 된 보험이 는 때다. 그 뒤에 보낼 급여가 없으면 따로 돌려 드려야 한다(owes).
  // gave: 달마다 이미 돌려 드린 보험들. 한 달의 국민연금과 고용보험을 따로 돌려 드리실 수도 있어 보험마다 본다. 그 급여를 거두고 다시 적으실 때는 돌려 드린 보험의 지원을 빼지 않고 센다. 두 번 돌려 드리지 않는다. 뒤에 고시된 값으로 지원금이 몇십 원 달라져도 이미 덜 떼신 보험의 차액은 말하지 않는다
  const gave = new Map(); for (const {who, list} of [...[...recs.values()].filter(r => r.sent && r.slip.back).map(r => ({who: r.who, list: r.slip.back.list})), ...backsOf(T)]) for (const x of list) { const id = keyOf(who, x.m); gave.set(id, [...(gave.get(id) || []), ...['np', 'ei'].filter(k => x[k])]); }
  const owedIn = (p, m) => { let out = []; if (p.aided && p.aid) for (let x = [day8(p.aid), p.from].sort()[1]; x < m; x = D.monthShift(x, 1)) { const id = keyOf(p.id, x), r = recs.get(id); if (!r?.sent) { if (!r?.off && aids.gives(p, x)) out = []; continue; } const h = aids.of(p, x), [np, ei] = ['np', 'ei'].map(k => (h && !r.slip.help?.[k] && !gave.get(id)?.includes(k) ? h[k] : 0)); if (np + ei) out.push({m: x, np, ei}); } return out; }, owes = p => (p.end ? owedIn(p, D.monthShift(day8(p.end), 1)) : []);
  /* 한 달을 센다. 앞달을 넘기셨거나 하루도 안 나오셨으면 두 달에 걸친 첫 주의 주휴는 없다. 앞달에 빠진 날이 있으면 그 주였는지 여쭙고(edge), 정하시기 전에는 다 나오신 것으로 센다 */
  const slipOf = (p, m, rec) => {
    const last = D.monthShift(m, -1), was = recs.get(keyOf(p.id, last)), given = gave.get(keyOf(p.id, m)), q = {...aids.as(p, m), ...(given ? {given} : {})}, help = {last: aids.of(p, last), owed: owedIn(p, m)}, at = idle => C.slip(q, m, rec, {crew, idle, ...help}), none = idleAt(recs, p, m), missed = !none && (was?.miss > 0 || was?.slip?.gone > 0), cut = missed && rec.edge === 'cut', slip = at(none || cut);
    if (!missed || at(!cut).g === slip.g) return slip;
    const mon = D.shift(m + '-01', -((C.dow(m + '-01') + 6) % 7)); return {...slip, edge: {from: mon, to: D.shift(mon, 6), told: rec.edge || ''}, asks: rec.edge ? slip.asks : [...slip.asks, 'edge']};
  };
  // 하루 일당은 보내는 날(on)에 따라 뗄 세금이 달라질 수 있다. 날을 고르지 않으셨으면 오늘 보내시는 것으로 센다
  const runs = (who, on, id) => C.dayRun(staff.find(p => p.id === who) || {}, T.day.filter(r => r.who === who), on, id), days = new Map([...new Set((T.day || []).map(r => r.who))].flatMap(id => [...runs(id, today)])), dayOn = (r, on) => (on === today ? days : runs(r.who, on, r.id)).get(r.id);
  /* 해를 넘겨 아직 안 보낸 급여. 지급명세서에는 그해 12월에 드린 것으로 적고, 원천세는 정해진 날(deemed)이 지나면 드린 것으로 보고 낸다(소득세법 제135조). due: 뗀 세금을 셀 급여 */
  const row = rowsOf(staff, began), gone = m => m.slice(0, 4) < today.slice(0, 4), owing = [
    ...staff.filter(steady).flatMap(p => openOf(p, recs, D.shift(today, 400)).filter(x => gone(x.m)).map(({m}) => { const id = keyOf(p.id, m), r = recs.get(id) || {}; return row({...r, id, who: p.id, name: p.name, slip: slipOf(p, m, r)}, m, false); })),
    ...(T.day || []).filter(r => !r.sent && gone(r.last)).map(r => row({...r, slip: days.get(r.id).slip}, day8(r.last), true)),
  ].filter(r => r.slip.g).map(r => ({...r, sent: today, wait: true})), due = [...sent, ...owing.filter(r => C.deemed(r.work) < today)];
  // 4대보험료: 보낸 달은 보낸 대로, 나머지는 약속대로 센다. 급여를 적기 시작한 달(from)보다 먼저 들어오신 분도 다니신 달의 보험료는 나온다. 하루 일당은 보낸 것만 안다.
  // 솔리오에 적으시기 전에 기한이 지난 그분의 몫(past)은 이미 내신 것으로 본다. 그런 몫뿐인 달에는 before가 서고, 먼저 적으신 분이 있던 달이면 고지서처럼 모두 더한 금액으로 보인다. 통장에서 다 나갔는지는 모두 더한 금액으로 보고, 먼저 적으신 분들의 몫만 나갔어도 다 내신 것으로 본다. 그때 고지서에 없던 분일 수 있다
  const months = new Map(), seen = new Set(), add = (m, made, slip, guess, id) => { let t = months.get(m); if (!t) months.set(m, t = {list: [], past: [], guess: false}); (C.tenth(m) < made ? t.past : t.list).push({...slip, id}); if (guess) t.guess = true; };
  for (const p of staff.filter(steady)) for (let m = [R.FIRST, day8(p.start)].sort().at(-1), n = 0; m <= day8(today) && (!p.end || m <= day8(p.end)) && n < 120; m = D.monthShift(m, 1), n++) { const id = keyOf(p.id, m), rec = recs.get(id); if (rec?.off) continue; seen.add(id); add(m, p.made, rec?.sent ? {...rec.slip, help: aids.of(p, m)} : slipOf(p, m, rec || {}), !rec?.sent, id); }
  for (const r of sent) if (!seen.has(r.id)) add(r.work, r.made, r.slip, false, r.id);
  // 그달 급여가 없는 분의 앞달 지원금(rest). 이미 내신 것으로 보는 몫뿐인 달이면 그쪽에 넣는다
  for (const [m, t] of months) for (const {p, slip} of aids.rest(m)) (t.list.length && C.tenth(m) >= p.made ? t.list : t.past).push({...slip, rest: true});
  const laid = [...months].sort(([x], [y]) => (x < y ? -1 : 1)), rest = outsOf(b.data.read).filter(x => !used.has(x.id)), reach = reachOf(b.data.read), look = pick => levied(rest, new Map(laid.filter(([, t]) => t.list.length).map(([m, t]) => [m, shareOf(pick(t))])), {seen: reach.seen, mark: m => marks.ins.get(m)?.at || ''}), whole = look(t => [...t.list, ...t.past]), early = look(t => t.list);
  // 그달 보험이 통장에서 빠짐없이 나갔으면 마지막으로 나간 날. 먼저 적으신 분들의 몫만 볼 때는 어림한 것(broad)으로 다 내셨다고 보지 않는다
  const outOn = m => { const by = whole.full.has(m) ? whole : early.full.has(m) && !early.broad.has(m) ? early : null; return by ? by.list.filter(x => x.m === m).at(-1).row.date : ''; };
  // 통장 자료가 기한의 앞뒤 열흘에 모두 있으면 그때의 통장을 본 것으로 친다. 그런데도 그달 보험료로 나간 것이 하나도 없으면 그렇다고 말한다(unseen). 기한 뒤 같은 달 안에 나간 보험료가 있으면 다음 달 것으로 셌어도 말하지 않는다. 늦게 내신 이 달의 것일 수 있다
  const none = (m, due) => ![whole, early].some(v => v.list.some(x => x.m === m)) && !rest.some(x => x.date > due && day8(x.date) === day8(due) && levyOf(told(x)));
  const rowsIn = ({staff: s, shop: h}) => ALL.map(k => [k, s[k], h[k]]), inside = m => { const t = months.get(m); return [...t.list, ...t.past].filter(x => !x.rest).map(x => ({id: x.id, rows: rowsIn(shareOf([x]))})); };
  const insured = laid.map(([month, {list: fresh, past, guess}]) => {
    const before = !fresh.length, list = [...fresh, ...past], {staff: s, shop: h} = shareOf(list), due = C.tenth(month), mark = marks.ins.get(month), all = amount(s, ALL) + amount(h, ALL), known = size(shareOf([...fresh, ...past.filter(x => x.rest || mark?.who?.includes(x.id))])), caps = [...new Set(list.flatMap(x => x.caps || []))];
    // 고지서에서 실제로 빠지는 지원금. 그달 보험료보다 클 수는 없다
    const less = size(shareOf(list.map(x => (x.less ? C.billed(x, null) : x)))) - size({staff: s, shop: h});
    // 냈다고 적으신 뒤에 적은 급여로 보험료가 뚜렷이 늘었으면 다시 알린다. 그때 이미 적혀 있던 분의 지난 몫은 그 금액에 들어 있었다. 통장에서 그달 보험이 빠짐없이 나갔으면 냈다고 적지 않으셔도 낸 것으로 본다. 아직 안 보낸 급여의 몫까지 나가야 한다
    const was = mark ? sum(mark.rows, ([, x, y]) => x + y) : 0, grown = !!mark && known > was + slack(was), out = outOn(month), paid = mark && !grown ? {at: mark.at} : out ? {at: out, bank: true} : null;
    return {month, staff: amount(s, ALL), shop: amount(h, ALL), pension: s.np + h.np, due, rows: rowsIn({staff: s, shop: h}), guess, paid, ...(before ? {before} : {}), ...(grown && !paid ? {was} : {}), ...([R.EI, R.WC].some(l => R.on(l, month + '-01').plan) ? {plan: true} : {}), ...(caps.length ? {caps} : {}), ...(list.some(x => x.old) ? {old: true} : {}), ...(less ? {less} : {}), ...(list.some(x => x.help) ? {help: true} : {}), ...(!before && !paid && none(month, due) && reach.around(due) ? {unseen: true} : {}), now: !before && !paid && all > 0 && today >= D.shift(due, -EARLY)};
  });
  // 지급명세서와 근로내용 확인신고서. 내신 뒤에 이름이나 금액이 달라졌으면 다시 알린다(again). 적어 내신 급여를 모두 거두셨으면 빈 표로 세운다(gone)
  // 세금 두 칸은 그것까지 적어 내신 표에서만 견준다. 국세청 칸을 비우고 내신 확인신고서는 보지 않고, 아직 안 보내신 일당이 들어 있는 동안에도 보지 않는다. 안 보내신 일당의 세금은 보내시는 날에 따라 달라진다
  const slips = [...sent, ...owing], evenWith = (key, x) => { const mark = marks.doc.get(key), part = mark && x.daily && (x.open || x.work && !mark.tax) ? r => r.slice(0, -2) : r => r; return !!mark && JSON.stringify(mark.rows.map(part)) === JSON.stringify(lineUp(x).map(part)); };
  const sheets = [...papersOf(slips, clearedOf(slips, r => paperOf(r).key, r => paperOf(r).due, marks.doc, (key, l) => (l.length ? evenWith(key, sheetOf({daily: l[0].casual, list: l})) : !marks.doc.get(key)?.rows.length))), ...worksOf((T.day || []).map(r => row({...r, slip: days.get(r.id).slip}, day8(r.last), true)).filter(r => r.casual))], live = new Set(sheets.filter(x => !x.before).map(x => x.key));
  for (const x of T.doc || []) if (x.rows.length && !live.has(x.id)) sheets.push({...keyed(x.id), rows: [], n: 0, sum: 0, gone: true});
  const same = x => { const mark = x.before ? null : marks.doc.get(x.key); return mark ? {mark, even: evenWith(x.key, x)} : {}; };
  // 일한 달마다 확인신고서의 국세청 칸까지 적어 내셨으면 그 일당의 지급명세서는 따로 내지 않는다
  const inTax = new Set(sheets.filter(x => { const {mark, even} = same(x); return x.work && even && mark.tax; }).map(x => x.from));
  // 확인신고서는 다음 달 8일부터, 일당 지급명세서는 확인신고 기한이 지난 16일부터, 반년 치는 다음 달 10일부터, 달마다 내는 것은 열흘 앞부터 알린다
  const opens = x => (x.work ? D.monthShift(x.to, 1) + '-08' : x.daily ? D.monthShift(x.to, 1) + '-16' : x.from === x.to ? D.shift(x.due, -10) : D.monthShift(x.to, 1) + '-10');
  const papers = sheets.sort(inTurn).map(x => { const {mark, even} = same(x), by = x.daily && !x.work && x.rows.length > 0 && x.rows.every(r => inTax.has(r.from)), done = !!even || by; return {...x, done, ...(mark && !done ? {again: true} : {}), now: !x.before && !done && (!!x.gone || today >= opens(x))}; });
  const taxed = Object.fromEntries((T.tax || []).map(x => [x.id, {a: x.a, b: x.b, at: x.at}])), cleared = clearedOf(due, taxMonth, taxDue, new Map(), (m, l) => !l.length && !taxed[m]);
  // 급여에서 뗀 세금을 보낸 달마다 더한 것. 뗀 세금이 없는 달도 신고는 한다(소득세법 시행규칙 별지 제21호서식의 작성방법 제1호). 냈는지는 여기서 모른다.
  // 2월 급여의 연말정산(yearly)과 그만두신 달의 정산(quits)도 같은 신고서에 적는데, 솔리오는 그 금액을 세지 않는다(제134조 제2항, 제137조)
  const ends = new Map(staff.map(p => [p.id, p.end ? day8(p.end) : ''])), taxes = gather(due.filter(r => !cleared(r)), taxMonth, r => ({month: taxMonth(r), l: []}), (t, r) => t.l.push(r)).sort((x, y) => (x.month < y.month ? -1 : 1)).map(({month, l}) => ({month, due: C.tenth(month), n: new Set(l.map(r => r.who)).size, pay: sum(l, r => r.slip.g), a: sum(l, r => r.slip.cuts.a), b: sum(l, r => r.slip.cuts.b), ...(l.some(r => r.wait) ? {wait: true} : {}),
    ...(month.endsWith('-02') && staff.some(p => steady(p) && p.start.slice(0, 4) < month.slice(0, 4) && !(p.end && day8(p.end) < month)) ? {yearly: true} : {}), ...(l.some(r => !r.daily && ends.get(r.who) === r.work) ? {quits: true} : {})}));
  // 한 해가 가까운 분. 한 주 15시간보다 적게 일하시면 퇴직금이 없다
  const years = staff.filter(p => steady(p) && !p.end && !marks.told.has('year.' + p.id) && C.weekOf(C.personAt(p, day8(today))).week >= R.WEEK_MIN).map(p => ({id: p.id, name: p.name, day: C.yearDay(p.start)})).filter(x => x.day >= D.shift(today, -14) && x.day <= D.shift(today, 30));
  // 최저임금에 모자란 분. 그달 급여를 이미 보내셨거나 넘기신 분은 다음 달부터 본다. 새해에 오르는 값은 한 달 앞부터 본다. 직원 수를 모르면 네 명까지인 가게로 보아 확실히 모자란 분만 세우고, 맞출 금액은 다섯 명 이상으로 센다. 두 금액이 다르면 직원 수를 여쭙는다(sized)
  const next = R.MIN.find(x => x.from > today), rises = [day8(today), ...(next && D.gap(today, next.from) <= 31 ? [day8(next.from)] : [])].map(month => ({month, hour: R.on(R.MIN, month + '-01').hour, list: staff.filter(p => { const r = recs.get(keyOf(p.id, month)); return steady(p) && p.from <= month && !(p.end && day8(p.end) < month) && !r?.sent && !r?.off; }).flatMap(p => { const q = C.personAt(p, month), sure = C.low(q, month + '-01', crew ?? false), {need} = sure ? C.low(q, month + '-01', crew) : {}; return sure ? [{id: p.id, name: p.name, kind: q.kind, now: q.pay, need, ...(need === sure.need ? {} : {sized: true})}] : []; })}));
  const report = reportOf({staff, day: T.day || [], told: marks.told, today, recs, slipOf, owes, crew, began});
  return {crew, staff, recs, aids, sent, due, names, pays, used, insured, inside, papers, withheld: withheldOf(due, cleared), cleared, taxed, taxes, years, report, rise: rises.find(x => x.list.length) || null, slipOf, days, dayOn};
}
/* 열쇠에서 되살린 지급명세서의 달과 기한 */
const keyed = key => (key.startsWith('work:') ? workOf(key.slice(5)) : {...C.paperOf(key.slice(-7), key.startsWith('day:')), daily: key.startsWith('day:')});
/* 월급날이 지난 달 가운데 처음부터 금액이 똑같이 이어지는 달들. 두 달이 넘으면 한 번에 적으실 수 있다. 여쭐 것이나 고칠 것이 있는 달은 따로 보셔야 하니 그 앞에서 끊는다 */
function runOf(w, p, open, today, drafts) {
  const out = [];
  for (const {m, day} of open) {
    const q = C.personAt(p, m), {rec, wrong} = recOf(w.recs.get(keyOf(p.id, m)), drafts[keyOf(p.id, m)]), slip = w.slipOf(p, m, rec);
    if (day > today || wrong.length || q.kind !== 'month' || !slip.send || slip.asks.length || C.low(q, m + '-01', w.crew) || out.length && !alike(slip, out[0].slip)) break;
    out.push({m, day, rec, slip});
  }
  return out.length > 1 ? out : [];
}
/* 이미 내신 것으로 보는 줄(before)은 뺀다. 그런 줄뿐이면 그 줄이다 */
const liveOf = list => { const live = list.filter(x => !x.before); return live.length ? live : list; };

/* ── 급여명세서 엑셀 ── */
/* 근로기준법 시행령 제27조의2가 적으라고 한 것: 누구의 것인지, 월급날, 총액, 항목마다의 금액과 계산한 법, 뗀 것마다의 금액과 합. 보내는 날은 월급날과 다르거나 정해 둔 월급날이 없을 때 적는다 */
function paySheet({name, shop, sent, slip}) {
  const cuts = C.CUTS.filter(([k]) => slip.cuts[k]), back = slip.back ? [['돌려 드리는 보험료', backOf(slip), `${wordsOf(slip.back.list)} 급여에서 더 떼었던 나라의 보험료 지원금`]] : [], span = slip.from === slip.to ? `${slip.to} 하루` : `${slip.from}부터 ${slip.to}까지${slip.n ? ` ${slip.n}일` : ''}`;
  const top = [['급여명세서', `${slip.month.slice(0, 4)}년 ${monthNo(slip.month)}월`, shop || null], ['이름', name, null], ['일한 기간', span, null], ...(slip.payday ? [['월급날', slip.payday, null]] : []), ...(slip.payday === sent ? [] : [['보내는 날', sent, null]]), [null, null, null]], at = top.length + 1 + slip.lines.length, end = at + 5 + cuts.length + back.length;
  const rows = [...top, ['드리는 돈', '금액', '계산한 법'], ...slip.lines.map(x => [x.name, x.n, x.how || null]), ['더한 금액', slip.g, null], [null, null, null], ['떼는 돈', '금액', null], ...cuts.map(([k, name]) => [name, slip.cuts[k], slip.help?.[k] ? `나라에서 지원하는 ${won(slip.help[k])}을 뺀 금액` : null]), ['뗀 금액', slip.cut, null], ...back, [null, null, null], ['보내 드리는 돈', slip.send, null], ...(slip.lack ? [['따로 받을 돈', slip.lack, null]] : [])];
  return [{name: '급여명세서', head: 1, widths: [18, 26, 48], bold: [top.length, at, at + 2, at + 3 + cuts.length, end], rows}];
}

/* ── 동작 ── */
/* 한 분의 일한 날이 겹치지 않는가. 하루씩 걸으며 먼저 끝나는 일당부터 채워 모두 들어가는지 본다. 같은 날을 두 번 적으시면 하루 15만 원이 두 번 빠지고 신고서의 일한 날도 늘어난다 */
function apart(list) {
  const rows = list.map(r => ({from: C.firstOf(r), last: r.last, n: r.n})).sort((x, y) => (x.last < y.last ? -1 : x.last > y.last ? 1 : 0)), [start] = rows.map(r => r.from).sort();
  for (let d = start; d <= rows.at(-1).last; d = D.shift(d, 1)) { const x = rows.find(r => r.n && r.from <= d && d <= r.last); if (x) x.n--; }
  return rows.every(r => !r.n);
}
const FIELDS = Object.keys(READ), WRONG = Object.freeze({work: '일한 시간을 「56시간」처럼 적어 주세요.', over: '더 일한 시간을 「3시간」처럼 적어 주세요.', night: '밤에 일한 시간을 「2시간 30분」처럼 적어 주세요.', holi: '쉬는 날 일한 시간을 「8시간」처럼 적어 주세요. 이틀이면 「8, 6」처럼 나눠 적으시면 됩니다.', miss: '빠진 날이 있는 주를 0부터 5까지의 숫자로 적어 주세요.', more: '더 드릴 돈을 숫자로 적어 주세요.', amt: '이번 달 월급을 숫자로 적어 주세요.'});
const AHEAD = '아직 오지 않은 날입니다. 보내신 날을 골라 주세요.', CLASH = Object.freeze({over: '더 일한 시간', night: '밤에 일한 시간', holi: '쉬는 날에 일한 시간'}), clashKo = k => (k === 'both' ? '더 일한 시간과 쉬는 날에 일한 시간을 더하면 일한 시간보다 깁니다. 쉬는 날에 일한 시간은 더 일한 시간에 넣지 말고 적어 주세요.' : k ? `${CLASH[k]}이 일한 시간을 모두 더한 것보다 깁니다. 일한 시간에는 그 시간까지 더해서 적어 주세요.` : '');
/* 동작마다 받는 칸. 꼴은 장부의 것을 쓴다(solio-tax-takes.cjs) */
const AGE = only('', 'old', 'late'), takes = Object.freeze({
  staff: {id: may(KEY), name: text(40), kind: only('month', 'hour'), pay: WON, meal: may(WON), days: text(30), mins: text(20), payday: INT, lag: BOOL, start: SINCE, from: may(MONTH), age: AGE, end: may(text(10)), family: may(INT), kids: may(INT), base: may(WON), on: may(MONTH), aided: may(text(7))},
  daily: {id: may(KEY), name: text(40), pay: WON, n: INT, first: may(DAY), last: DAY, mins: may(text(20)), age: may(AGE)}, remove: {id: KEY}, drop: {id: KEY},
  draft: {id: KEY, k: only(...FIELDS, 'date'), v: text(60)}, keep: {id: KEY}, sent: {id: KEY, date: DAY}, sentAll: {id: KEY, to: MONTH}, sentEach: {list: lines({id: KEY, date: DAY, send: WON})}, off: {id: KEY}, back: {id: KEY},
  crew: {on: BOOL}, long: {id: KEY, on: BOOL}, enrolled: {id: KEY, on: BOOL}, edge: {id: KEY, on: BOOL}, cover: {id: KEY, k: only('np', 'hi', 'ei'), on: BOOL}, raise: {id: KEY, month: MONTH, pay: WON}, rise: {month: MONTH},
  insured: {month: MONTH}, insuredAll: {to: MONTH}, filed: {id: KEY, tax: may(BOOL)}, filedAll: {list: some(KEY)}, known: {list: some(KEY)}, file: {id: KEY, date: DAY}, levy: {}, comwel: {},
  reported: {kind: only('join', 'quit', 'brief', 'total'), list: some(KEY), aid: may(BOOL)}, aid: {list: some(KEY), on: BOOL}, aided: {id: KEY, on: BOOL}, repaid: {list: some(KEY)}, social: {},
});
function acts(kit) {
  const {bad} = kit, gone = () => bad('그 사이에 바뀌었거나 지우신 것입니다. 다시 열어 주세요.'), now = a => weigh(kit.book(a)), newId = k => k + randomUUID().replace(/-/g, '').slice(0, 10), draftsOf = a => (kit.hold(a).drafts ||= {});
  const person = (w, id) => w.staff.find(p => p.id === id) || (() => { throw gone(); })(), worker = (w, id) => { const p = person(w, id); if (!steady(p)) throw gone(); return p; };
  const daysOf = a => kit.book(a).things.day || [];
  /* 지금 적으신 대로 센 급여 한 번. id에 점이 있으면 사람의 한 달이고, 없으면 하루 일당이다. date: 보내는 날 */
  function drawn(a, id, date = kit.today()) {
    const w = now(a);
    if (!id.includes('.')) { const r = daysOf(a).find(x => x.id === id); if (!r) throw gone(); const {slip, wait} = w.dayOn(r, date); return {kind: 'day', r, work: day8(r.last), slip, wait}; }
    const [who, m] = id.split('.'), p = worker(w, who), {rec, wrong} = recOf(w.recs.get(id), draftsOf(a)[id]); if (!MONTH.ok(m)) throw gone(); if (wrong.length) throw bad(WRONG[wrong[0]]);
    const slip = rec.sent ? rec.slip : w.slipOf(p, m, rec); return {kind: 'month', r: {...rec, who, name: p.name, m}, work: m, slip, clash: rec.sent ? '' : C.clashOf(C.personAt(p, m), rec, slip.work)};
  }
  /* 보내거나 파일로 만들 급여. 넘기신 달은 먼저 「다시 적기」를 누르셔야 하고, 그달의 일당을 더해 센 일당은 앞의 것부터 보내셔야 한다 */
  function ready(a, id, date) {
    const x = drawn(a, id, date);
    if (x.r.off) throw bad('일하지 않은 달로 넘기셨습니다. 장부의 급여에서 「다시 적기」를 먼저 눌러 주세요.');
    if (x.clash) throw bad(clashKo(x.clash));
    if (x.wait) throw bad(`${dayKo(x.wait)}까지 일하신 일당을 먼저 보내 주세요. 그 일당까지 더해 뗄 돈을 계산했습니다.`);
    return x;
  }
  /* 보냈다고 적을 수 있는 급여인가 */
  function sendable(a, id, date) {
    const x = ready(a, id, date);
    if (x.r.sent) throw bad('이미 보냈다고 적으셨습니다.');
    if (date > kit.today()) throw bad(AHEAD);
    if (date < D.shift(x.work + '-01', -EARLY)) throw bad('보내는 날이 일한 달보다 빠릅니다. 날짜를 다시 골라 주세요.');
    // 뗄 돈이 더 많아 보낼 돈이 없는 급여도 적는다. 뗀 세금과 보험료, 비용은 그대로 생긴다
    if (!x.slip.g) throw bad('드릴 돈이 없습니다. 일한 시간을 확인해 주세요.');
    return x;
  }
  /* 적으시던 칸을 장부에 남긴다. 앱을 끄셔도 다시 적지 않게 글을 복사하거나 파일을 만들 때 부른다 */
  function settle(a, id) { const d = draftsOf(a); if (!d[id] || !id.includes('.')) return; const {r} = drawn(a, id); if (!r.sent && !r.off) kit.put(a, 'month', id, r); delete d[id]; }
  /* 사람과 급여를 적는다. list: [종류, 열쇠, 값], 값이 없으면 지운다. 이것이 바뀌면 고지서에서 빠지는 앞달 지원금도 달라진다. 급여를 벌써 보내셨어도 이달부터 내실 고지서에서는 지금 아는 대로 다시 빼고, 이미 내셨거나 기한의 달이 지난 고지서와 직원에게 뗀 돈은 그대로 둔다. 되돌리기는 하나다.
     그런 고지서에 그달 급여가 없는 분의 앞달 지원금이 들어 있었으면, 그 금액을 마지막 급여에 굳혀 둔다(slip.rest). 그만두신 분의 지원을 뒤에 켜거나 끄셔도 내신 고지서의 금액이 바뀌지 않는다 */
  function lay(a, list, more = () => {}) {
    const b = kit.book(a), w = weigh(b), next = {...b.things}, out = new Map(list.map(x => [x[0] + x[1], x])); for (const [kind, id, v] of list) next[kind] = [...(next[kind] || []).filter(x => x.id !== id), ...(v ? [{...v, id}] : [])];
    const aids = aidsOf(next, w.crew), who = new Map((next.staff || []).map(p => [p.id, p])), was = new Map(w.staff.map(p => [p.id, p])), open = new Map(w.insured.map(x => [x.month, !x.paid && day8(x.due) >= day8(kit.today())])), even = (x, y) => ['np', 'ei', 'shop'].every(k => (x?.[k] || 0) === (y?.[k] || 0));
    for (const r of next.month || []) {
      const p = who.get(r.who), old = was.get(r.who), after = D.monthShift(r.m, 1); if (!r.sent || !p) continue; let {slip} = r;
      if (open.get(r.m)) { const last = aids.of(p, D.monthShift(r.m, -1)); if (!even(last, slip.less)) slip = C.billed(slip, last); }
      if (open.get(after)) { if (slip.rest) { const {rest, ...live} = slip; slip = live; } }
      else if (open.has(after) && old) { const [x, y] = [w.aids.left(old, after), aids.left(p, after)]; if (x !== undefined && y !== undefined && !even(x, y)) slip = {...slip, rest: x || {np: 0, ei: 0, shop: 0}}; }
      if (slip !== r.slip) out.set('month' + r.id, ['month', r.id, {...r, slip}]);
    }
    return kit.many(a, y => { for (const [kind, id, v] of out.values()) y.put(kind, id, v); more(y); });
  }
  const edit = (a, id, make) => { const p = person(now(a), id); return lay(a, [['staff', id, {...p, ...make(p)}]]); };
  const web = url => async a => { const opened = await kit.browse(url); return kit.same(a) ? {opened} : null; };
  /* 급여를 처음 적기 시작하신 날을 한 번만 남긴다 */
  const begin = (a, x) => { if (!kit.book(a).set.began) x.set('began', kit.today()); };
  /* 내셨다고 적는 보험료와 서류. 그때의 금액을 함께 남겨, 뒤에 달라지면 다시 알린다 */
  const paidAs = (w, x) => ({at: kit.today(), rows: x.rows, who: w.inside(x.month)}), filedAs = (x, tax) => ({at: kit.today(), rows: lineUp(x), ...(x.work && tax ? {tax} : {}), ...(x.who ? {who: x.who} : {})}), sheet = (w, key) => w.papers.find(p => p.key === key && !p.before) || (() => { throw gone(); })();
  /* 직원 정보의 보험료 지원 칸. 어느 달 보험료부터 받는지(aided)를 고르시고, 빈 글이면 받지 않는다. 그대로 두셨으면 아무것도 바꾸지 않는다 */
  const helped = (was, aided) => (!was || aided === undefined || aided === (was.aided ? day8(was.aid) : '') ? {} : !aided ? {aided: false} : {aided: true, aid: was.aid && day8(was.aid) === aided ? was.aid : aided + '-01'});
  /* 지원을 켜신 뒤, 다 떼고 보내신 급여의 지원금(back). 다음에 보내실 급여가 있으면 그달(month) 것에 더해 두었고, 없으면 따로 돌려 드리셔야 한다. 하루도 일하지 않아 드릴 돈이 없는 달은 건너뛴다. 없으면 빈 것이다 */
  const owedTo = (a, p) => { const w = now(a), slipAt = m => { const id = keyOf(p.id, m); return w.slipOf(p, m, recOf(w.recs.get(id), draftsOf(a)[id]).rec); }, next = openOf(p, w.recs, D.shift(kit.today(), 400)).find(({m}) => slipAt(m).g), put = next ? backOf(slipAt(next.m)) : 0, back = put || w.report.owed.find(x => x.id === p.id)?.back || 0; return {...(back ? {back} : {}), ...(put ? {month: next.m} : {})}; };
  /* 그달부터 금액만 바꾼 사람 */
  const lifted = (p, month, pay) => ({...p, terms: reterm(p.terms, {on: month, pay}, ['pay'])});
  return {
    /* 월급과 시급 직원을 적거나 고친다. 금액과 시간이 달라지면 on에 적은 달부터 새것으로 센다 */
    staff(a, v) {
      const w = now(a), was = v.id ? worker(w, v.id) : null, name = cleaned(v.name), days = C.daysOf(v.days), mins = C.minsOf(v.mins), end = v.end || '', meal = v.kind === 'month' ? v.meal || 0 : 0, family = v.family ?? 0, kids = v.kids ?? 0, today = kit.today();
      if (!name) throw bad('이름을 적어 주세요.');
      // 그만두셨다가 다시 오신 분은 같은 이름으로 한 번 더 적으실 수 있다. 다니신 때가 겹칠 때만 막는다
      if (w.staff.some(p => p.id !== v.id && p.name === name && steady(p) && !(p.end && p.end < v.start) && !(end && end < p.start))) throw bad('같은 이름을 이미 적으셨습니다. 다른 분이면 이름 뒤에 구별할 말을 붙여 주세요.');
      if (!v.pay) throw bad(v.kind === 'month' ? '월급을 숫자로 적어 주세요.' : '시급을 숫자로 적어 주세요.');
      if (meal >= v.pay && meal) throw bad('식대는 월급 안에 든 금액만 적어 주세요.'); if (v.aided && !MONTH.ok(v.aided)) throw bad('다시 눌러 주세요.');
      if (!days) throw bad('일하는 요일을 「월수금」처럼 적어 주세요.');
      if (!mins || mins > 1440) throw bad('하루에 일하는 시간을 「8시간」처럼 적어 주세요.');
      if (v.payday < 1 || v.payday > 31) throw bad('월급날을 다시 골라 주세요.');
      if (end && !DAY.ok(end)) throw bad('그만둔 날을 다시 골라 주세요.');
      if (end && end < v.start) throw bad('그만둔 날이 들어온 날보다 빠릅니다.');
      const mine = [...w.recs.values()].filter(r => r.who === v.id && r.sent).map(r => r.m).sort();
      if (end && mine.length && day8(end) < mine.at(-1)) throw bad(`${monthNo(mine.at(-1))}월 급여를 이미 보내셨습니다. 그만둔 날은 그달이나 그 뒤로 골라 주세요. 잘못 적으신 급여면 장부에서 「다시 적기」를 먼저 눌러 주세요.`);
      // 가족 수를 적지 않으셨으면 0으로 두고 모르는 것으로 센다
      if (v.family !== undefined && (family < 1 || family > 20) || kids < 0) throw bad('가족 수는 본인까지 넣어 1부터 적어 주세요.');
      if (kids && kids >= (family || 1)) throw bad('자녀 수가 가족 수보다 많습니다. 가족 수에는 본인과 자녀를 모두 넣어 주세요.');
      // 어느 달부터 적을지 고르지 않으셨으면 월급날이 아직 오지 않은 첫 달부터다
      const base = [R.FIRST, day8(v.start)].sort().at(-1), pays = {payday: v.payday, lag: v.lag ? 1 : 0, start: v.start, end}, auto = () => { let m = base; while (C.paydayOf(pays, m) < today && (!end || m < day8(end))) m = D.monthShift(m, 1); return m; };
      const from = [v.from || was?.from || auto(), base].sort().at(-1), id = v.id || newId('s');
      if (mine.length && from > mine[0]) throw bad(`${monthNo(mine[0])}월 급여를 이미 보내셨습니다. 그달이나 그 앞의 달부터 적어 주세요.`);
      // 고치는 칸에 보였던 값과 견주어 달라진 칸만, 고르신 달부터 바꾼다. 고르지 않으셨으면 아직 안 보낸 첫 달부터다
      const at = was ? shownAt(was, w.recs, today) : from, on = was && v.on || at, term = {on, kind: v.kind, pay: v.pay, meal, days, mins, base: v.base || 0, family, kids, age: v.age}, unlike = m => { const q = C.personAt(was, m); return TERM.filter(k => (q[k] || 0) !== (term[k] || 0)); };
      // 그대로 두고 쓸 달만 고르셨으면 그달에 정해 두신 것을 보이는 값으로 되돌리시는 것이다. 고르신 달의 드리는 방법이 보이는 것과 다르면 모든 칸을 보이는 대로 바꾼다
      const plain = was ? unlike(at) : TERM, keys = !was || C.personAt(was, on).kind !== v.kind ? TERM : v.on && !plain.length ? unlike(on) : plain;
      const next = !was ? [term] : keys.length ? reterm(was.terms, term, keys) : was.terms;
      // 보이던 달부터 고치셨으면 보이던 금액이 그대로 남는다. 시간을 줄여 최저임금으로 맞춰 둔 것(least)을 거둔 때에도 그렇다
      const terms = was && on === at && C.personAt({terms: next}, at).pay !== v.pay ? reterm(next, term, ['pay']) : next, p = {...(was || {made: today}), name, kind: v.kind, payday: v.payday, lag: v.lag ? 1 : 0, start: v.start, from, end, terms, ...helped(was, v.aided)};
      // 뒤의 달에 따로 정해 두신 칸과 어긋나면 그달의 것부터 고치시게 한다
      for (const m of terms.map(x => x.on).filter(m => m >= on)) { const q = C.personAt(p, m); if (q.kids && q.kids >= (q.family || 1)) throw bad(`${monthNo(m)}월부터 적어 두신 가족 수 ${q.family || 1}명보다 자녀 수가 많아집니다. ${monthNo(m)}월 급여부터 쓸 가족 수를 먼저 고쳐 주세요.`); if (q.kind === 'month' && q.meal && q.meal >= q.pay) throw bad(`${monthNo(m)}월부터 적어 두신 월급보다 식대가 많아집니다. ${monthNo(m)}월 급여부터 쓸 금액을 먼저 고쳐 주세요.`); }
      // 최저임금은 이번 달과 고치신 달 가운데 늦은 달의 것으로 보되, 그 전에 그만두셨으면 그만두신 달의 것으로 본다
      const late = [on, day8(today)].sort().at(-1), seen = end && day8(end) < late ? day8(end) : late, first = end ? '' : nextOf(p, w.recs, today)?.day || '';
      const turned = !!was && (p.aided !== was.aided || p.aid !== was.aid), undo = lay(a, [['staff', id, p]], x => begin(a, x));
      return {undo, id, name, fresh: !was, low: C.low(C.personAt(p, seen), seen === day8(today) ? today : seen + '-01', w.crew ?? false), next: first, ...(first && first < today ? {late: true} : {}), ...(turned && p.aided ? owedTo(a, p) : {})};
    },
    /* 하루 일당 한 번. 같은 이름이면 앞에 적으신 분에게 이어 적는다 */
    daily(a, v) {
      // 같은 분을 또 적으실 때 시간을 비워 두셨으면 앞에 적으신 시간을 그대로 쓴다. 고치실 때 지우신 시간은 모르는 것으로 둔다
      const w = now(a), name = cleaned(v.name), p = w.staff.find(x => !steady(x) && x.name === name), was = v.id ? daysOf(a).find(r => r.id === v.id) : null, mins = cleaned(v.mins) ? C.minsOf(v.mins) : !was ? p?.mins || 0 : v.mins === undefined ? was.mins ?? p?.mins ?? 0 : 0, first = v.first || (v.n === 1 ? v.last : ''), wide = first ? D.gap(first, v.last) + 1 : 0;
      if (v.id && !was || was?.sent) throw gone();
      if (!name) throw bad('이름을 적어 주세요.');
      if (!v.pay) throw bad('하루 일당을 숫자로 적어 주세요.');
      if (v.n < 1 || v.n > 31) throw bad('며칠 일하셨는지 1부터 31까지의 숫자로 적어 주세요.');
      if (v.last > kit.today()) throw bad('아직 오지 않은 날입니다. 마지막으로 일한 날을 골라 주세요.');
      if (!first) throw bad('이틀 이상 일하셨으면 처음 일한 날도 골라 주세요.');
      if (wide < 1) throw bad('처음 일한 날이 마지막으로 일한 날보다 늦습니다.');
      if (v.n === 1 && wide > 1) throw bad('하루만 일하셨으면 처음 일한 날과 마지막으로 일한 날이 같아야 합니다.');
      if (day8(first) !== day8(v.last)) throw bad('두 달에 걸쳐 일하셨으면 달마다 나눠 적어 주세요. 홈택스에는 일한 달마다 따로 적습니다.');
      if (wide < v.n) throw bad(`처음 일한 날부터 마지막으로 일한 날까지가 ${wide}일입니다. 며칠 일하셨는지 다시 적어 주세요.`);
      if (v.last < R.FIRST + '-01') throw bad(`${R.FIRST.slice(0, 4)}년 ${monthNo(R.FIRST)}월부터 일한 것을 적으실 수 있습니다.`);
      if (mins === null || mins > 1440) throw bad('하루에 일하는 시간을 「8시간」처럼 적어 주세요.');
      // 이름을 고치셨고 그 이름으로 적은 것이 이것뿐이면 사람의 이름을 고친다. 고친 이름의 분이 이미 있으면 그분의 것으로 옮긴다
      const old = was && was.who !== p?.id && !daysOf(a).some(r => r.who === was.who && r.id !== was.id) ? person(w, was.who) : null, one = p || old, who = one?.id || newId('s'), id = v.id || newId('d'), low = C.low({kind: 'day', pay: v.pay, mins}, v.last, w.crew ?? false);
      // 하루에 일한 시간은 그날의 것으로 남기고, 사람에게는 다음에 적으실 때 쓸 값으로만 둔다. 나이는 사람의 것이라, 새로 적으실 때 고르지 않으셨으면 앞에 적으신 것을 잇는다
      const usual = one && v.id ? one.mins : mins, stay = was?.long === undefined ? {} : {long: was.long}, age = was ? v.age ?? (one || person(w, was.who)).age ?? '' : v.age || one?.age || '';
      if (!apart([...daysOf(a).filter(r => r.who === who && r.id !== id && day8(r.last) === day8(v.last)), {first, last: v.last, n: v.n}])) throw bad(`${name}님이 같은 날 일하신 것을 이미 적으셨습니다. 그날 더 드린 돈이 있으면 앞에 적으신 일당에 더해 주세요.`);
      return {id, name, low, undo: kit.many(a, x => { if (old && who !== old.id) x.put('staff', old.id); if (!one || one.mins !== usual || one.name !== name || (one.age || '') !== age) x.put('staff', who, {...(one || {kind: 'day', made: kit.today()}), name, mins: usual, age}); x.put('day', id, {who, name, ...(first === v.last ? {} : {first}), last: v.last, n: v.n, pay: v.pay, mins, ...stay}); begin(a, x); })};
    },
    remove(a, {id}) {
      const w = now(a), p = person(w, id), list = [...w.recs.values()].filter(r => r.who === id);
      if (list.some(r => r.sent) || daysOf(a).some(r => r.who === id)) throw bad('보내신 급여가 있어 지우지 않았습니다. 그만두신 분이면 그만둔 날을 적어 주세요.');
      return {name: p.name, undo: lay(a, [['staff', id], ...list.map(r => ['month', r.id])])};
    },
    drop(a, {id}) { const all = daysOf(a), r = all.find(x => x.id === id); if (!r || r.sent) throw gone(); return {name: r.name, undo: kit.many(a, x => { x.put('day', id); if (!all.some(y => y.who === r.who && y.id !== id)) x.put('staff', r.who); })}; },
    /* 적으시는 동안의 글. 장부에는 적지 않고, 다시 센 금액만 화면에 돌려준다 */
    draft(a, {id, k, v}) { if (k === 'date') { if (id.includes('.') || !DAY.ok(v)) throw gone(); if (v > kit.today()) throw bad(AHEAD); } const d = draftsOf(a); d[id] = {...d[id], [k]: v}; return {}; },
    keep(a, {id}) { ready(a, id); settle(a, id); return {}; },
    sent(a, {id, date}) {
      const {kind, r, slip} = sendable(a, id, date);
      // 일당에 고르신 보내는 날은 남겨 둔다. 되돌리시거나 「다시 적기」를 누르셔도 그날이 그대로 선다
      settle(a, id);
      return {undo: lay(a, [[kind, id, {...r, sent: date, slip}]]), name: r.name, sent: date, none: !slip.send, cut: slip.cut, tax: slip.cuts.a + slip.cuts.b};
    },
    /* 일하지 않은 달을 넘긴다. 보험료도 세지 않는다. 적으신 시간은 그대로 남겨, 되돌리시거나 「다시 적기」를 누르시면 돌아온다. 알아듣지 못한 글은 두고 간다 */
    off(a, {id}) { const [who, m = ''] = id.split('.'), w = now(a), {name} = worker(w, who), drafts = draftsOf(a); if (!MONTH.ok(m) || w.recs.get(id)?.sent) throw gone(); if (!recOf(w.recs.get(id), drafts[id]).wrong.length) settle(a, id); delete drafts[id]; return {undo: lay(a, [['month', id, {...now(a).recs.get(id), who, name, m, off: kit.today()}]]), name}; },
    /* 밀린 달을 월급날마다 보낸 것으로 한 번에 적는다. 화면에서 보신 달(to)까지 금액이 모두 같을 때만 적는다. 요율이나 금액이 달라지는 달은 따로 보셔야 한다 */
    sentAll(a, {id, to}) {
      const w = now(a), p = worker(w, id), today = kit.today(), drafts = draftsOf(a), all = runOf(w, p, openOf(p, w.recs, today), today, drafts); if (all.at(-1)?.m !== to) throw gone();
      for (const {m} of all) settle(a, keyOf(id, m));
      return {n: all.length, name: p.name, undo: lay(a, all.map(({m, day, rec, slip}) => ['month', keyOf(id, m), {...rec, who: id, name: p.name, m, sent: day, slip}]))};
    },
    /* 여러 분의 월급을 한 번에 적는다. 화면에서 보신 금액과 하나라도 다르면 아무것도 적지 않는다 */
    sentEach(a, {list}) {
      const all = list.map(({id, date, send}) => { const x = sendable(a, id, date); if (x.kind !== 'month' || x.slip.send !== send) throw gone(); return {id, date, ...x}; }); if (!all.length) throw gone();
      for (const {id} of all) settle(a, id);
      return {n: all.length, undo: lay(a, all.map(({id, date, r, slip}) => ['month', id, {...r, sent: date, slip}]))};
    },
    /* 보냈다고 적었거나 넘긴 것을 거두고 다시 적게 한다. 이 일당까지 더해 센 일당을 이미 보내셨으면 그것부터 거두셔야 뗀 돈이 맞는다 */
    back(a, {id}) {
      const {kind, r} = drawn(a, id), {sent, slip, off, ...rest} = r; if (!sent && !off) throw gone();
      const [on] = kind === 'day' ? daysOf(a).filter(x => x.sent && x.who === r.who && day8(x.last) === day8(r.last) && x.slip.prior > slip.prior && C.leans(x.slip)).sort((x, y) => y.slip.prior - x.slip.prior) : [];
      if (on) throw bad(`${dayKo(on.last)}까지 일하신 일당에 이 일당까지 더해 뗀 돈이 들어 있습니다. 그 일당부터 「다시 적기」를 눌러 주세요.`);
      return {undo: lay(a, [[kind, id, rest]]), name: r.name};
    },
    crew: (a, {on}) => ({undo: kit.set(a, 'crew', on)}),
    /* 직원은 석 달 이상 일하시는지, 하루 일당은 한 달 이상 이어 오시는지. 일당의 답은 그 일당에 적는다 */
    long(a, {id, on}) { const r = daysOf(a).find(x => x.id === id); if (r?.sent) throw gone(); return {undo: r ? kit.put(a, 'day', id, {...r, long: on}) : edit(a, id, () => ({long: on}))}; },
    /* 국민연금과 건강보험에 드신 분인지. 한 주 15시간과 한 달 60시간이 엇갈리는 동안만 쓰고, 시간이 늘거나 줄면 규칙대로 센다 */
    enrolled: (a, {id, on}) => ({undo: edit(a, id, () => ({enrolled: on}))}),
    /* 앞달에서 이어진 첫 주에 빠진 날이 있었는지 */
    edge(a, {id, on}) { settle(a, id); const {kind, r} = drawn(a, id); if (kind !== 'month' || r.sent || r.off) throw gone(); return {undo: kit.put(a, 'month', id, {...r, edge: on ? 'cut' : 'full'})}; },
    cover: (a, {id, k, on}) => ({undo: edit(a, id, () => ({[k]: on}))}),
    /* 그달부터 금액만 바꾼다. 최저임금에 모자랄 때 쓴다 */
    raise: (a, {id, month, pay}) => ({undo: lay(a, [['staff', id, lifted(worker(now(a), id), month, pay)]])}),
    /* 최저임금에 모자란 분을 그달부터 한 번에 맞춘다 */
    rise(a, {month}) { const w = now(a), {rise} = w; if (rise?.month !== month) throw gone(); const list = rise.list.map(({id, need}) => { const p = person(w, id); return ['staff', id, {...p, terms: atLeast(p.terms, month, need)}]; }); return {n: list.length, undo: lay(a, list)}; },
    insured(a, {month}) { const w = now(a), x = w.insured.find(i => i.month === month); if (!x) throw gone(); return {undo: kit.put(a, 'ins', month, paidAs(w, x))}; },
    /* 기한이 지난 달을 화면에서 보신 달(to)까지 모두 냈다고 적는다 */
    insuredAll(a, {to}) { const w = now(a), l = w.insured.filter(x => x.now && x.due < kit.today()); if (l.at(-1)?.month !== to) throw gone(); return {n: l.length, undo: kit.many(a, y => { for (const x of l) y.put('ins', x.month, paidAs(w, x)); })}; },
    /* tax: 근로내용 확인신고서의 국세청 칸까지 적어 내셨는지 */
    filed(a, {id, tax}) { return {undo: kit.put(a, 'doc', id, filedAs(sheet(now(a), id), tax))}; },
    filedAll(a, {list}) { const w = now(a), l = list.map(id => sheet(w, id)); if (!l.length) throw gone(); return {n: l.length, undo: kit.many(a, y => { for (const x of l) y.put('doc', x.key, filedAs(x)); })}; },
    known(a, {list}) { if (!list.length) throw gone(); return {undo: kit.many(a, y => { for (const id of list) y.put('told', id, {at: kit.today()}); })}; },
    async file(a, {id, date}) {
      ready(a, id, date); settle(a, id);
      const {r, slip} = drawn(a, id, date), shop = kit.book(a).data.prefs.owner?.name || '', file = kit.save(a, `급여명세서_${slip.month}_${r.name.replace(/[\\/:*?"<>|.]/g, '')}.xlsx`, workbook(paySheet({name: r.name, shop, sent: r.sent || date, slip}))), opened = await kit.show(file);
      return kit.same(a) ? {file: path.basename(file), opened} : null;
    },
    levy: web(LEVY), comwel: web(COMWEL), social: web(SOCIAL),
    /* 입사, 퇴사, 한 달이 안 된 근로내용, 한 해 보수를 신고하셨다고 적는다. aid: 보험료 지원도 함께 신청하셨는가. 신청은 가게가 한 번에 하므로 앞서 신고하신 분(report.aid)도 함께 적고, 이미 신청해 둔 가게면 새로 오신 분은 공단이 함께 보므로 신청한 것으로 적는다(auto) */
    reported(a, {kind, list, aid}) {
      const w = now(a), {report} = w, at = kit.today(), told = new Map((kit.book(a).things.told || []).map(x => [x.id, x])); if (!list.length) throw gone();
      if (kind === 'total') { if (list[0] !== report.total?.year) throw gone(); return {n: 1, undo: kit.put(a, 'told', 'total.' + list[0], {at, who: report.total.list.map(x => x.id)})}; }
      const all = list.map(id => report[kind].find(x => x.id === id) || (() => { throw gone(); })()), asked = kind === 'join' && (aid || report.applied) ? [...all.filter(x => x.gain), ...(aid ? report.aid : [])] : [], was = x => { const t = told.get('join.' + x.id); return t?.start === x.start ? t.ks : []; };
      // apart: 가입을 신고하신 분과 지원을 신청하신 분이 다르다. 보수가 많아 지원받지 못하는 분이 섞였거나, 앞서 가입만 신고하신 분을 함께 신청하셨을 때다
      return {n: all.length, name: all[0].name, asked: asked.length, ...(asked.length && !aid ? {auto: true} : {}), ...(asked.length === all.length && all.every(x => asked.includes(x)) ? {} : {apart: true}), undo: kit.many(a, y => { for (const x of all) y.put('told', `${kind}.${x.id}`, kind === 'join' ? {at, start: x.start, ks: [...was(x), ...x.list.map(v => v.k)]} : {at, end: x.end}); for (const x of asked) y.put('staff', x.id, {...person(w, x.id), aid: at}); })};
    },
    /* 보험료 지원을 신청하셨는지(on), 받을 수 없는 분인지. 신청하셨어도 공단이 정하기 전에는 다 떼는 것으로 센다 */
    aid(a, {list, on}) { const w = now(a), all = list.map(id => worker(w, id)); if (!all.length || all.some(p => p.aid || p.aided !== undefined)) throw gone(); return {n: all.length, name: all[0].name, undo: kit.many(a, y => { for (const p of all) y.put('staff', p.id, {...p, ...(on ? {aid: kit.today()} : {aided: false})}); })}; },
    /* 신청한 지원이 정해졌는지 */
    aided(a, {id, on}) {
      const p = worker(now(a), id); if (!p.aid || p.aided !== undefined) throw gone();
      const q = {...p, aided: on}, undo = lay(a, [['staff', id, q]]); return {undo, name: p.name, ...(on ? owedTo(a, q) : {})};
    },
    /* 더 보낼 급여가 없는 분께 더 떼었던 보험료를 따로 돌려 드렸다고 적는다 */
    repaid(a, {list}) {
      const {owed} = now(a).report, all = list.map(id => owed.find(x => x.id === id) || (() => { throw gone(); })()); if (!all.length) throw gone();
      return {n: all.length, name: all[0].name, back: sum(all, x => x.back), undo: kit.many(a, y => { for (const {id, name, list: [first, ...rest], np, ei} of all) y.put('told', `back.${id}.${first.m}.${first.np ? 'np' : 'ei'}`, {at: kit.today(), who: id, name, list: [first, ...rest], np, ei}); })};
    },
  };
}

/* ── 화면에 줄 값 ── */
const bare = ({asks, ...slip}) => slip, alike = (x, y) => x.g === y.g && x.send === y.send;
/* 뒤의 달에 정해 두신 금액. 드리는 방법까지 바뀌면 그것도 함께 준다 */
const soonOf = (p, at, q) => p.terms.filter(x => x.on > at).map(x => ({on: x.on, then: C.personAt(p, x.on)})).filter(({then}) => then.pay !== q.pay || then.kind !== q.kind).map(({on, then}) => ({on, pay: then.pay, ...(then.kind === q.kind ? {} : {kind: then.kind})}))[0];
function snap(b, kit, a) {
  const w = weigh(b), {today} = b, crew = w.crew, drafts = kit.hold(a).drafts || {}, outs = outsOf(b.data.read), T = b.things, pays = [];
  for (const p of w.staff.filter(steady)) {
    const open = openOf(p, w.recs, D.shift(today, EARLY)); if (!open.length) continue;
    const {m, day} = open[0], id = keyOf(p.id, m), q = C.personAt(p, m), {rec, wrong} = recOf(w.recs.get(id), drafts[id]), slip = w.slipOf(p, m, rec), low = C.low(q, m + '-01', crew);
    // 직원 수에 따라 최저임금에 모자라거나 아니면 그것부터 여쭌다
    const sized = crew === undefined && !!low && !C.low(q, m + '-01', false);
    const run = runOf(w, p, open, today, drafts);
    pays.push({id, who: p.id, name: p.name, kind: q.kind, month: m, day, left: open.length - 1, ...(run.length ? {run: {n: run.length, to: run.at(-1).m}} : {}), wrong: wrong[0] ? WRONG[wrong[0]] : clashKo(C.clashOf(q, rec, slip.work)), slip: bare(slip), asks: [...new Set([...slip.asks, ...(sized ? ['crew'] : [])])], low: sized ? null : low,
      texts: Object.fromEntries(FIELDS.map(k => [k, drafts[id]?.[k] ?? (rec[k] === undefined ? '' : SHOW[k](rec[k]))])), usual: {work: C.timeKo(rec.work === undefined ? slip.work : slip.promised), amt: SHOW.amt(slip.lines.filter(x => ['base', 'meal', 'fill'].includes(x.k)).reduce((n, x) => n + x.n, 0))},
      pay: q.pay, week: C.weekOf(q).week, short: !wrong.length && slip.gone > 0 && !rec.miss, alone: !q.family && slip.cuts.a > 0 && slip.cuts.a === R.monthTax(slip.taxed, 1, q.kids), ...(p.end && (day8(p.end) === m || day !== C.paydayOf({...p, end: ''}, m)) ? {quit: p.end} : {}), settle: !!p.end && day8(p.end) === m && (slip.cuts.a > 0 || w.sent.some(r => r.who === p.id && r.work.slice(0, 4) === m.slice(0, 4) && r.slip.cuts.a > 0)), cover: Object.fromEntries(['np', 'hi', 'ei'].map(k => [k, !slip.why[k]])), ...(sized ? {maybe: true} : {}),
      // 석 달보다 짧게 일하는 시급은 세법에서 하루 일당과 같게 본다. 두 셈 가운데 세금이 더 나오는 쪽으로 세고 그렇다고 말한다
      ...(C.briefly(q, m) ? {brief: true} : {}), ...(p.aid && p.aided === undefined ? {applied: true} : {})});
  }
  /* 하루 일당 한 번. on: 보내는 날. 고르신 날이고, 고르지 않으셨으면 통장에서 나간 날이나 오늘이다. 그날에 따라 뗄 세금이 달라질 수 있어 여기서 정한다 */
  const dayPay = (r, on) => {
    const p = w.staff.find(x => x.id === r.who) || {}, {slip, many, late, wait} = w.dayOn(r, on), one = {kind: 'day', pay: r.pay, mins: r.mins ?? p.mins ?? 0}, low = C.low(one, r.last, crew), sized = crew === undefined && !!low && !C.low(one, r.last, false);
    return {id: r.id, who: r.who, name: r.name, kind: 'day', month: slip.month, day: r.last, on, left: 0, wrong: '', slip: bare(slip), asks: [...slip.asks, ...(sized ? ['crew'] : [])], low: sized ? null : low, n: r.n, pay: r.pay, mins: one.mins, many, ...(late.length ? {late} : {}), ...(wait ? {wait} : {}), cover: Object.fromEntries(Object.entries(slip.why).map(([k, v]) => [k, !v])), ...(sized ? {maybe: true} : {})};
  }, daily = (T.day || []).filter(r => !r.sent), picked = r => { const d = drafts[r.id]?.date; return d && d <= today ? d : ''; };
  for (const r of daily) pays.push(dayPay(r, picked(r) || today));
  // 오늘이 든 달에서 석 달 뒤의 말일까지 보낼 급여와, 월급날이 지났는데 보냈다고 적지 않으신 급여
  const sums = new Map(pays.map(p => [p.id, p.slip])), unsent = w.staff.filter(steady).flatMap(p => openOf(p, w.recs, D.monthEnd(D.monthShift(day8(today), 3))).map(({m, day}) => { const id = keyOf(p.id, m); return {id, who: p.id, name: p.name, month: m, day, slip: sums.get(id) || w.slipOf(p, m, recOf(w.recs.get(id), drafts[id]).rec)}; }));
  // 통장에서 이미 나간 급여. 적으신 급여와 아직 안 적으신 급여를 한 번에 맞춰 한 줄을 두 분에게 쓰지 않는다. 한 번에 나간 것을 하나씩 적으시는 동안에도 짝이 흔들리지 않는다. 줄이 모자라면 적으신 급여의 것이다(LOST)
  const asDue = (x, daily) => ({id: x.id, who: x.who, names: [x.name], ...sumsOf(x.slip, daily && x), date: x.day, from: x.day, daily}), saw = paidRows(outs, [], [...w.pays.map(x => paidOf(x.r)), ...unsent.map(x => asDue(x, false)), ...pays.filter(p => p.kind === 'day').map(p => asDue(p, true))], w.names);
  for (const p of pays) if (saw.has(p.id)) { const {row: {date, g}, n, whole} = saw.get(p.id), r = daily.find(x => x.id === p.id); if (r && !picked(r) && date < today) Object.assign(p, dayPay(r, date)); p.saw = {date, g, ...(n > 1 ? {n} : {}), ...(whole ? {whole} : {})}; }
  // 앞으로 보낼 급여(ahead). 한 해 세금 갈래가 통장 앞일을 셀 때 읽는다. g는 떼고 나서 보낼 돈이다. 통장에서 이미 나간 것은 뺀다. 하루 일당은 앞날을 모르니 넣지 않는다
  const ahead = unsent.filter(x => x.slip.send && !saw.has(x.id)).map(({id, slip, ...x}) => ({...x, g: slip.send})).sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : 0));
  // 달마다 다음 달 10일에 낼 것을 한 줄로. 한 해 세금 갈래가 읽는다
  const months = [...new Set([...w.withheld, ...w.insured].map(x => x.month))].sort().map(month => { const l = liveOf(w.withheld.filter(x => x.month === month)), before = !!l[0]?.before, ins = w.insured.find(x => x.month === month), a = sum(l, x => x.a), b = sum(l, x => x.b);
    return {month, n: new Set(w.due.filter(r => taxMonth(r) === month && w.cleared(r) === before).map(r => r.who)).size, pay: sum(l, x => x.pay), a, b, ...(ins ? {ins: ins.staff + ins.shop} : {}), done: {ins: !ins || !!ins.paid || !!ins.before}}; });
  // 직원을 한 분도 안 적으셨는데 통장에 급여로 보이는 돈이 나갔으면 한 번 여쭌다
  const hints = w.staff.length ? [] : outs.filter(x => x.date >= D.shift(today, -62) && PAID.test(told(x)));
  return {
    crew: crew ?? null, first: R.FIRST, min: R.MIN, pays: pays.sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : 0)),
    staff: w.staff.map(p => { const sent = w.sent.filter(r => r.who === p.id).length; if (!steady(p)) return {...p, sent};
      // next: 다음에 보내실 월급날. 통장에서 이미 나간 달은 밀린 것이 아니니 건너뛴다
      const open = nextOf(p, w.recs, today), at = open?.m || day8(today), {terms, ...q} = C.personAt(p, at), soon = soonOf(p, at, q), next = openOf(p, w.recs, D.shift(today, 400)).find(x => !saw.has(keyOf(p.id, x.m))); return {...q, open: open?.m || '', next: next?.day || '', sent, hours: C.timeKo(q.mins), week: C.daysKo(q.days), ...(soon ? {soon} : {}),
        // helped: 이번 달에 보험료 지원을 받는 분, small: 보수가 지원받을 수 있는 만큼인 분
        ...(!(p.end && p.end < today) && w.aids.of(p, day8(today)) ? {helped: true} : {}), ...(p.aided || C.gainOf(q, day8(today)) ? {small: true} : {})}; }),
    withheld: w.withheld, taxed: w.taxed, taxes: w.taxes, insured: w.insured, papers: w.papers, years: w.years, report: w.report, months, ahead, rise: w.rise, ...(hints.length ? {hint: {n: hints.length, name: hints.at(-1).name || hints.at(-1).memo, date: hints.at(-1).date, g: hints.at(-1).g}} : {}),
    slips: w.pays.map(({r}) => ({id: r.id, name: r.name, month: r.work, sent: r.sent, g: r.slip.g, cut: r.slip.cut, send: r.slip.send, ...(r.slip.back ? {back: backOf(r.slip)} : {}), daily: r.daily, bank: saw.has(r.id)})).sort((x, y) => (x.sent < y.sent ? 1 : x.sent > y.sent ? -1 : 0)).slice(0, 24),
    skips: (T.month || []).filter(r => r.off).map(r => ({id: r.id, name: w.staff.find(p => p.id === r.who)?.name || r.name, month: r.m})).sort((x, y) => (x.month < y.month ? 1 : x.month > y.month ? -1 : 0)),
  };
}

/* 장부에 붙는 갈래. 나머지는 시험이 쓴다 */
const part = Object.freeze({key: 'wage', takes, acts, spends, snap});
module.exports = {part, levyOf, reterm, atLeast, recOf, sentOf, withheldOf, papersOf, openOf, paySheet, weigh};
