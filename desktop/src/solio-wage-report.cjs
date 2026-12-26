'use strict';
// 솔리오의 직원 신고(2026-12-26). 직원이 들어오고 나갈 때 4대보험에 신고할 것과 그 기한, 나라의 보험료 지원(두루누리)을 받을 수 있는 분을 고른다. 보험에 드는지와 금액은 solio-wage-calc.cjs가, 해마다 바뀌는 값은 solio-wage-rates.cjs가 준다. 파일도 시계도 건드리지 않는다.
// 신고하고 신청하는 일은 사람이 한다. 여기서는 언제까지 무엇을 적어 내는지만 센다.
//
// 날을 세는 법: 첫날은 넣지 않고(민법 제157조), 마지막 날이 토요일이나 공휴일이면 그다음 날까지다(제161조).
// 들어오신 날: 건강보험은 14일 안(국민건강보험법 제8조 제2항, 시행규칙 제4조 제2항), 국민연금과 고용보험은 다음 달 15일까지(국민연금법 시행규칙 제6조 제1항, 고용보험법 시행령 제7조 제1항). 산재보험은 고용보험으로 신고하면 따로 하지 않는다(고용산재보험료징수법 제16조의10 제7항).
// 나가신 날: 자격은 그만둔 다음 날에 없어진다(국민연금법 제12조 제1항 제3호, 고용보험법 제14조 제1항 제3호). 건강보험은 그날부터 14일 안(국민건강보험법 제10조 제2항, 시행규칙 제4조 제4항), 나머지는 그만둔 달의 다음 달 15일까지(징수법 제16조의10 제4항).
// 적으신 표시(told): join.<사람> {at, start, ks: 신고하신 보험}, quit.<사람> {at, end}, brief.<사람> {at, end}, total.<해> {at}. 들어온 날이나 그만둔 날을 고치시면 다시 선다. grown: 들어온 날이 아니라 뒤에 시간이나 보수가 늘어 드는 보험인가, three: 짧게 일하다 석 달을 채워 들어온 날로 거슬러 드는 보험인가
const D = require('./solio-tax-days.cjs');
const C = require('./solio-wage-calc.cjs');
const R = require('./solio-wage-rates.cjs');

/* 기한이 지나고 이만큼이 넘으면 더 묻지 않는다. 한 해 치 보수총액(PAST)은 세무사님이 하시는 가게가 많아 한 달만 묻는다 */
const KEEP = 92, PAST = 31;
const KS = Object.freeze(['hi', 'np', 'ei']), monthOf = d => d.slice(0, 7), sooner = (a, b) => (a < b ? a : b), later = (a, b) => (a > b ? a : b), steady = p => p.kind !== 'day', keyOf = (p, m) => `${p.id}.${m}`;
/* 그 보험의 기한. on: 자격을 얻거나 잃은 날, base: 그 일이 생긴 달 */
const dueOf = (k, on, base) => D.nextOpen(k === 'hi' ? D.shift(on, 14) : D.monthShift(base, 1) + '-15');
/* 들어온 날부터 한 달이 안 되게 다니신 분. 보험에 드는 신고 대신 근로내용 확인신고서로 갈음한다(고용보험법 제2조 제6호, 시행령 제7조 제1항) */
const briefIn = p => !!p.end && p.end < C.fullOn(p.start, 1);
const coverAt = (p, m) => { const q = C.personAt(p, m); return C.cover(q, m, C.steadyOf(q)); };
/* 그달에 그 보험에 든 분인가. 1일이 아닌 날에 들어온 첫 달은 보험료가 없어도 든 것이고, 65세를 넘겨 들어온 분도 고용보험에는 신고한다 */
const holds = (c, k) => c[k] || c.why[k] === 'join' || k === 'ei' && c.why.ei === 'age';
/* 보험마다 드신 첫날과 그 일이 생긴 달 → {hi, np, ei: {on, base}}. 처음부터 드는 분은 들어온 날이다. 시간이나 보수가 늘어 중간에 드는 분은 그달 1일이다. 짧게 일하다 석 달을 채운 분의 고용보험은 처음 들어온 날로 거슬러 든다(근로복지공단의 가입 및 부과업무 실무편람).
   솔리오에 적으시기 석 달 앞부터만 본다. 그 전부터 들었던 보험은 들어온 날에 든 것으로 본다 */
function entryOf(p, until) {
  const out = {}, from = later(monthOf(p.start), D.monthShift(monthOf(p.made || p.start), -3)), last = p.end ? sooner(until, monthOf(p.end)) : until; let was = null;
  for (let m = from; m <= last; m = D.monthShift(m, 1)) {
    const c = coverAt(p, m); for (const k of KS) if (!out[k] && holds(c, k)) out[k] = {on: !was || k === 'ei' && was.why.ei === 'three' && monthOf(C.quarter(p.start)) === m ? p.start : m + '-01', base: was ? m : monthOf(p.start)};
    was = c;
  }
  return out;
}
/* 신청한 지원이 정해져 알림이 온 뒤의 날. 공단은 달마다 15일 무렵까지 받은 신청을 정해 25일쯤 알린다(국민연금공단 사업장 실무안내) */
const answerOf = aid => (aid.slice(8) <= '15' ? monthOf(aid) : D.monthShift(monthOf(aid), 1)) + '-26';

/* told: Map(열쇠, 표시), recs: Map(「사람.달」, 그달에 적은 것), slipOf(사람, 달, 적은 것): 한 달 셈, day: 하루 일당 줄, began: 급여를 처음 적기 시작하신 날
   → {join, quit, brief, aid, answer, total}. 세울 것이 없는 것은 빈 목록이나 null이다 */
function reportOf({staff, day, told, today, recs, slipOf, crew, began}) {
  const now = monthOf(today), next = D.monthShift(now, 1), people = staff.filter(p => steady(p) && p.start <= today), here = people.filter(p => !(p.end && p.end < today)), fresh = (due, keep = KEEP) => D.shift(due, keep) >= today, mark = (kind, p) => told.get(`${kind}.${p.id}`);
  /* 아직 신고하실 것. 지난 지 오래된 것은 더 묻지 않고, 남은 기한이 모두 솔리오에 적으시기 전에 지났으면(old) 이미 하신 것으로 본다. 하나라도 남았으면 함께 보인다 */
  const openIn = (p, list) => { const left = list.filter(x => fresh(x.due)).map(x => (x.due < (p.made || '') ? {...x, old: true} : x)); return left.every(x => x.old) ? [] : left; };
  const small = here.filter(p => { const c = coverAt(p, now); return KS.some(k => holds(c, k)); }).length < R.AID_CREW, applied = staff.some(p => p.aid && p.aided !== false);
  /* 지원을 신청하실 수 있는 분이면 한 달에 덜 내는 금액. 신청하기 한 해 전부터 고용보험이나 국민연금에 든 적이 없는 분만 받는데, 우리 가게에 드신 지 석 달 안이면 그 기록은 보지 않는다(근로복지공단 보험료 지원 안내). 다른 가게의 기록은 솔리오가 알 수 없다. 한 달을 다 다니시는 다음 달의 값으로 센다 */
  const gainOf = (p, entry) => (small && !p.end && p.aid === undefined && p.aided === undefined && ['np', 'ei'].some(k => entry[k]?.base >= D.monthShift(now, -3)) ? C.gainOf(C.personAt(p, next), next) : null);

  const join = people.filter(p => !briefIn(p)).flatMap(p => {
    // 달 가운데 들어오신 첫 달에는 국민연금과 건강보험의 보험료가 없어 셈이 여쭐 것이 없다. 신고는 드는지부터 정해야 하니 다음 달의 물음까지 함께 본다
    const cap = m => (p.end ? sooner(m, monthOf(p.end)) : m), m = cap(now), q = C.personAt(p, m), asks = [...new Set([m, cap(D.monthShift(m, 1))].flatMap(x => coverAt(p, x).asks))], was = mark('join', p), done = was?.start === p.start ? was.ks : [], entry = entryOf(p, now), gain = gainOf(p, entry);
    const list = openIn(p, KS.filter(k => entry[k] && !done.includes(k)).map(k => ({k, on: entry[k].on, due: dueOf(k, entry[k].on, entry[k].base), ...(entry[k].on !== p.start ? {grown: true} : entry[k].base !== monthOf(p.start) ? {three: true} : {})})));
    return list.length ? [{id: p.id, name: p.name, start: p.start, list, pay: C.steadyOf(q), week: C.weekOf(q).week, asks: asks.filter(a => list.some(x => (a === 'long') === (x.k === 'ei'))), ...(gain ? {gain} : {})}] : [];
  });
  /* 그해에 일한 몫으로 드린 보수(비과세를 뺀 것)와 달 수. 신고서의 보수총액은 드린 날이 아니라 일한 달로 더한다. since: 솔리오에 적기 시작한 달. 그 앞은 모른다. guess: 아직 보냈다고 적지 않아 약속대로 센 달이 있다 */
  const yearOf = (p, year) => {
    const first = later(year + '-01', monthOf(p.start)), last = p.end ? sooner(year + '-12', monthOf(p.end)) : year + '-12'; let pay = 0, months = 0, guess = false;
    for (let m = later(first, p.from); m <= last; m = D.monthShift(m, 1)) { const r = recs.get(keyOf(p, m)); if (r?.off) continue; pay += (r?.sent ? r.slip : slipOf(p, m, r || {})).taxed; months++; if (!r?.sent) guess = true; }
    return {year, pay, months, ...(p.from > first ? {since: p.from} : {}), ...(guess ? {guess} : {})};
  };
  const quit = people.filter(p => p.end && p.end < today && mark('quit', p)?.end !== p.end && !(briefIn(p) && !mark('join', p))).flatMap(p => {
    const m = monthOf(p.end), c = coverAt(p, m), lost = D.shift(p.end, 1), y = p.end.slice(0, 4), list = openIn(p, (briefIn(p) ? mark('join', p).ks : KS.filter(k => holds(c, k))).map(k => ({k, due: dueOf(k, lost, m)})));
    // 3월에 한 해 치를 신고하기 전에 그만두셨으면 신고서의 전년도 칸도 적는다
    return list.length ? [{id: p.id, name: p.name, end: p.end, lost, list, years: [...(p.end < y + '-03-15' && p.start < y ? [String(y - 1)] : []), y].map(x => yearOf(p, x))}] : [];
  });
  const brief = people.filter(p => briefIn(p) && p.end < today && !mark('join', p) && mark('brief', p)?.end !== p.end && p.ei !== false).flatMap(p => {
    const all = []; for (let m = monthOf(p.start); m <= monthOf(p.end); m = D.monthShift(m, 1)) { const r = recs.get(keyOf(p, m)), q = C.personAt(p, m); if (r?.off) continue; const slip = r?.sent ? r.slip : slipOf(p, m, r || {}); if (slip.g) all.push({m, from: slip.from, to: slip.to, days: q.kind === 'hour' ? Math.max(1, Math.round(slip.work / q.mins)) : C.planOf(q, m, crew !== false).days, pay: slip.taxed, due: dueOf('ei', '', m)}); }
    const list = openIn(p, all); return list.length ? [{id: p.id, name: p.name, start: p.start, end: p.end, list}] : [];
  });
  // 입사 신고 줄이 서 있는 분은 그 줄에서 함께 여쭙는다. 이미 신청해 둔 가게는 새로 오신 분을 공단이 함께 본다
  const aid = applied ? [] : here.filter(p => !briefIn(p) && !join.some(x => x.id === p.id)).flatMap(p => { const gain = gainOf(p, entryOf(p, now)); return gain ? [{id: p.id, name: p.name, gain}] : []; });
  const answer = here.filter(p => p.aid && p.aided === undefined).map(p => ({id: p.id, name: p.name, since: monthOf(p.aid), open: answerOf(p.aid)})).filter(x => x.open <= today && fresh(x.open));
  return {join, quit, brief, aid, answer, total: totalOf(), applied,
    // 먼저 들어오신 분이 없으면 직원을 처음 쓰시는 가게일 수 있다. 더 남은 분이 없으면 사업장 탈퇴도 신고한다
    first: join.length > 0 && !people.some(p => !join.some(x => x.id === p.id) && (p.start < join[0].start || mark('join', p))), last: quit.length > 0 && !here.length};

  /* 고용보험과 산재보험의 한 해 치 보수총액. 그해 안에 그만두신 분은 퇴사를 신고할 때 적어 내므로 뺀다. 하루 일당은 모두 더해 한 칸에 적는다 */
  function totalOf() {
    const {year, open: from, due} = R.TOTAL, end = year + '-12-31'; if (today < from || !fresh(due, PAST) || told.has('total.' + year)) return null;
    const list = people.filter(p => p.start <= end && !(p.end && p.end <= end) && (p.made || '') <= due).map(p => ({name: p.name, start: p.start, ...yearOf(p, year)})), rows = began && began > due ? [] : day.filter(r => r.last.startsWith(year)), left = people.filter(p => p.end && p.end <= end && p.end >= year).length;
    return list.length + rows.length ? {year, due, list, left, ...(rows.length ? {daily: {n: new Set(rows.map(r => r.who)).size, pay: rows.reduce((n, r) => n + r.pay * r.n, 0)}} : {})} : null;
  }
}

module.exports = {KS, reportOf, entryOf, answerOf, briefIn};
