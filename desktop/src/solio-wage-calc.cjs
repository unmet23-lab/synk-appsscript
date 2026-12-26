'use strict';
// 솔리오 급여의 셈(2026-12-24). 사람 하나와 한 달을 받아 드릴 돈, 뗄 돈, 보낼 돈과 사장님이 따로 내실 돈을 센다. 값은 solio-wage-rates.cjs에서 고르고, 파일도 시계도 건드리지 않는다.
// 정하지 않으신 것은 직원에게 더 드리고 세금과 보험료가 더 나오는 쪽으로 센 뒤 무엇을 그렇게 셌는지(asks)를 함께 준다. 화면이 그 자리에서 한 번 여쭌다.
//
// 사람(p): {id, name, kind: 'month' 월급 | 'hour' 시급 | 'day' 하루 일당, pay, meal: 월급 가운데 식대, days: 일하는 요일의 글(일요일이 0, '12345'), mins: 하루에 일하는 분(쉬는 시간은 뺀다),
//   payday: 1~31(31은 말일), lag: 0 그달 치 | 1 지난달 치, start, end, from: 급여를 적는 첫 달, family, kids, age: '' | 'old' 60세부터 | 'late' 65세를 넘겨 들어온 분,
//   long: 석 달 이상 일하는지(일당은 사람이 아니라 일한 것에 적는다. 한 달 이상 이어 오는지다), enrolled: 국민연금과 건강보험에 든 분인지(한 주 15시간과 한 달 60시간이 엇갈릴 때만 본다), base: 고지서에 적힌 한 달 보수,
//   np, hi, ei: 그 보험을 떼는지 직접 고르신 것(적지 않으면 규칙대로), aid: 보험료 지원(두루누리)을 신청한 날. 이날이 든 달부터 지원한다, aided: 지원받기로 정해졌는가. 정해지기 전에는 적지 않고 다 떼는 것으로 센다,
//   lost: 그달에 지원받지 못하는 보험(np, ei). 다음 달에 그 보험료를 낼 분이 없을 때다(solio-wage.cjs의 aidsOf가 넣는다), given: 그달 지원금을 이미 따로 돌려 드린 보험. 거두고 다시 적으실 때 두 번 빼지 않게 한다}
//   드리는 방법과 금액과 시간, 가족 수와 나이는 달마다 바뀔 수 있어 terms에 적는다: [{on: 바뀐 첫 달, kind, pay, meal, days, mins, base, family, kids, age}]. 첫 줄에는 모든 칸이, 뒤의 줄에는 그달부터 달라진 칸만 있다. 셀 때 그달의 것으로 편다(personAt)
// 달(rec): {work: 실제로 일한 분, over, night: 분, holi: 쉬는 날에 일한 분을 날마다 적은 글('480,600'), miss: 빠진 날이 있는 주의 수, amt: 이번 달 월급, more: 더 드릴 돈}. 적지 않은 칸은 약속대로 센다
const D = require('./solio-tax-days.cjs');
const R = require('./solio-wage-rates.cjs');

const won = n => n.toLocaleString('ko-KR') + '원';
const dow = d => new Date(d + 'T00:00:00Z').getUTCDay();
const later = (a, b) => (a > b ? a : b), sooner = (a, b) => (a && a < b ? a : b);
/* 드릴 돈은 모자라지 않게 올리고, 뗄 돈은 10원 아래를 버린다(국고금관리법 제47조 제1항) */
const up = n => Math.ceil(n - 1e-6), share = (n, rate) => Math.floor(n * rate / 1e6) * 10;
/* 한 해의 평균 주 수로 한 달을 센다(최저임금법 시행령 제5조 제1항 제3호). 주 40시간이면 주휴 8시간을 더해 209시간이다 */
const MONTH = 365 / 7 / 12;
const timeKo = m => { const h = Math.floor(m / 60), r = m % 60; return h && r ? `${h}시간 ${r}분` : r ? `${r}분` : `${h}시간`; };
/* 빈칸을 지운 글. 숫자와 숫자 사이에 빈칸이 있으면 따로 적으신 두 숫자라, 하나로 붙여 읽지 않게 빈 글을 준다 */
const tight = text => { const t = String(text ?? '').trim(); return /\d\s+\d/.test(t) ? '' : t.replace(/\s/g, ''); };
/* 적으신 시간을 분으로: 「8」「7.5」「4시간 30분」「4시간 반」「4:30」「90분」. 「1,5시간」처럼 어느 쪽인지 모를 글과 알아듣지 못한 글은 null */
function minsOf(text) {
  const t = tight(text), a = /^(\d{1,3}(?:\.\d{1,2})?)(?:시간)?$/.exec(t), b = /^(?:(\d{1,3})시간)?(\d{1,4})분$/.exec(t), c = /^(\d{1,3})(?::([0-5]\d)|시간반)$/.exec(t);
  return a ? Math.round(Number(a[1]) * 60) : b ? Number(b[1] || 0) * 60 + Number(b[2]) : c ? Number(c[1]) * 60 + Number(c[2] ?? 30) : null;
}
/* 적으신 금액. 숫자나 세 자리마다 쉼표를 찍은 숫자, 「250만」만 받는다. 두 금액이나 금액과 날수가 이어 적힌 글을 하나로 붙여 읽지 않는다. 알아듣지 못하면 null */
function wonOf(text) {
  const m = /^₩?(\d{1,9}|\d{1,3}(?:,\d{3}){1,2})(만)?원?$/.exec(tight(text)), n = m && Number(m[1].replace(/,/g, '')) * (m[2] ? 10000 : 1);
  return m && n < 1e9 ? n : null;
}
/* 적으신 요일을 숫자로: 「월수금」「월~금」「평일」「주말」「토, 일요일」. 알아듣지 못하면 null. daysKo는 거꾸로 월요일부터 적는다 */
const WEEK = '일월화수목금토';
function daysOf(text) {
  const out = new Set(), rest = String(text ?? '').replace(/요일|[\s,./]/g, '').replace(/평일/g, '월~금').replace(/주말/g, '토일').replace(/매일/g, '월~일')
    .replace(/([일월화수목금토])[~\-]([일월화수목금토])/g, (_, a, b) => { for (let i = WEEK.indexOf(a); ; i = (i + 1) % 7) { out.add(i); if (i === WEEK.indexOf(b)) return ''; } });
  for (const c of rest) { const i = WEEK.indexOf(c); if (i < 0) return null; out.add(i); }
  return out.size ? [...out].sort().join('') : null;
}
const daysKo = days => [...'1234560'].filter(i => days.includes(i)).map(i => WEEK[i]).join('');
/* 그달의 금액과 시간으로 편 사람. least: 그때까지의 금액이 이보다 적으면 이만큼으로 올린다(새해 최저임금에 맞춰 두신 것) */
function personAt(p, month) {
  const q = {...p};
  p.terms.forEach(({on, least, ...t}, i) => { if (i && on > month) return; Object.assign(q, t); if (least > q.pay) q.pay = least; });
  return q;
}
/* 유급으로 쉬는 빨간 날. 장부의 표(solio-tax-days.cjs의 offDays)를 함께 본다. 토요일이나 일요일에 겹친 빨간 날과 그 대체공휴일도 들어 있어, 그날 일하기로 한 분께 하루치를 드린다. 보통의 일요일은 넣지 않는다(근로기준법 시행령 제30조 제2항) */
const red = d => D.offDays(d.slice(0, 4)).has(d);
/* 쉬어도 하루치를 드리는 날. 노동절은 직원 수와 일하는 시간에 상관없이 모두에게 유급이다(노동절 제정에 관한 법률, 근로기준정책과-4361). 다른 빨간 날은 5명 이상 가게에서 한 주 15시간 이상 일하는 분에게만 유급이다(근로기준법 제55조 제2항, 제18조 제3항, 시행령 별표 1) */
const redToo = (p, crew) => crew && weekOf(p).week >= R.WEEK_MIN;

/* ── 약속한 시간 ── */
/* 한 주. juhyu: 주휴 하루의 분. 한 주 15시간부터 있고, 한 주 시간을 닷새로 나눈 만큼이며 8시간까지다(근로기준법 제18조와 제55조 제1항, 시행령 별표 2 제2호 나목). extra: 하루 8시간이나 한 주 40시간을 넘는 분(제53조) */
function weekOf(p) {
  const n = p.days.length, week = n * p.mins, plain = n * Math.min(p.mins, 480);
  return {n, week, juhyu: week >= R.WEEK_MIN ? Math.min(480, Math.ceil(week / 5)) : 0, extra: week - plain + Math.max(0, plain - 2400)};
}
/* 월급이나 시급을 시간으로 견주는 한 달 시간. heavy: 넘는 시간에 1.5배를 치는지 */
const hoursOf = (p, heavy = false) => { const w = weekOf(p); return Math.round((w.week - w.extra + w.juhyu + w.extra * (heavy ? 1.5 : 1)) / 60 * MONTH) || 209; };
/* 한 달을 날마다 걷는다. 한 주는 월요일부터 일요일까지라 그달 1일이 든 주의 월요일부터 보고, 앞달의 날은 앞달의 조건으로 센다. idle: 앞달에 일하지 않았는가.
   days: 일할 날 수, red: 일할 요일과 겹친 유급 빨간 날, over: 약속대로 일했을 때 하루 8시간이나 한 주 40시간을 넘는 분(근로기준법 제50조), daily: 그 가운데 하루 8시간을 넘는 분, weeks: 한 주마다 [이달에 일할 8시간까지의 분, 40시간을 넘는 분], part: 다닌 날의 몫,
   rests: 이달의 일요일에 생기는 주휴마다 {m: 하루치의 분, pay: 시급, here: 이달에 나오셔야 생기는가. 앞달에 그 주의 일할 날을 다 채우셨으면 아니다}. 그 주에 일할 날을 다 채울 수 있고 일요일까지 다녔을 때 생긴다. 주 가운데 들어오신 분은 이레는 다녀야 한다(근로기준법 시행령 제30조 제1항, 한 주의 근로관계가 이어져야 한다는 고용노동부의 2021년 8월 해석).
   앞달에서 이어진 주의 주휴는 앞달과 이달의 시급 가운데 높은 것으로 센다. 어느 쪽인지 정해 둔 글을 찾지 못해 더 드리는 쪽으로 정했다.
   evened: 주 가운데 들어와 첫 일요일의 주휴가 없던 분이 그만두실 때 더한 한 번이 rests에 들어 있는가 */
function planOf(p, month, crew, idle = false) {
  const first = month + '-01', last = D.monthEnd(month), start = p.start || '', from = later(start, first), to = sooner(p.end, last), was = p.terms ? personAt(p, D.monthShift(month, -1)) : p;
  const out = {from, to, days: 0, red: 0, over: 0, daily: 0, weeks: [], rests: [], part: from > to ? 0 : (D.gap(from, to) + 1) / (D.gap(first, last) + 1)};
  for (let mon = D.shift(first, -((dow(first) + 6) % 7)); mon <= last; mon = D.shift(mon, 7)) {
    const sun = D.shift(mon, 6), mine = [0, 0]; let week = 0, eight = 0, here = false, came = false, full = true;
    for (let d = mon; d <= sun && d <= last; d = D.shift(d, 1)) {
      const now = d >= first, q = now ? p : was, plain = Math.min(q.mins, 480); if (!q.days.includes(dow(d))) continue;
      week += q.mins; if (d < start || p.end && d > p.end || !now && idle) { full = false; continue; }
      const off = d.endsWith('-05-01') || redToo(q, crew) && red(d); if (now) out[off ? 'red' : 'days']++; if (!off) if (now) here = true; else came = true;
      // 빨간 날은 쉬신 것으로 보아 연장에 넣지 않는다. 하루 8시간까지를 쌓아 40시간을 넘는 날에 그 넘는 몫을 붙인다
      if (off) continue; if (now) { const past = Math.max(0, eight + plain - 2400) - Math.max(0, eight - 2400); out.daily += q.mins - plain; out.over += q.mins - plain + past; mine[0] += plain; mine[1] += past; } eight += plain;
    }
    if (mine[0]) out.weeks.push(mine);
    if (week >= R.WEEK_MIN && full && sun <= to && (start <= mon || !p.end || p.end >= D.shift(start, 6))) out.rests.push({m: Math.min(480, Math.ceil(week / 5)), pay: mon < first && was.kind === 'hour' ? Math.max(p.pay, was.pay) : p.pay, here: here || !came});
  }
  // 그만두실 때 이레씩 세어 모자란 한 번. 마지막 이레를 다 다니셨을 때다
  const {juhyu} = weekOf(p), owed = p.end && p.end.slice(0, 7) === month && juhyu ? owedOf(p) : ''; if (owed && !(idle && owed < first)) { out.rests.push({m: juhyu, pay: p.pay, here: true}); out.evened = true; }
  return out;
}
/* 주 가운데 들어오신 분의 첫 일요일은 주휴가 없어도 되지만, 들어온 날부터 이레씩 세어 주휴가 모자라면 더 드려야 한다(고용노동부 임금근로시간과-234, 2022년 1월 26일). 그만둔 날까지 세어 한 번이 모자라면 마지막 이레가 시작한 날을, 아니면 빈 글을 준다 */
function owedOf(p) {
  const {start, end} = p, sevens = Math.floor((D.gap(start, end) + 1) / 7), sun = D.shift(start, (7 - dow(start)) % 7), was = p.terms ? personAt(p, start.slice(0, 7)) : p, {days} = was;
  // 들어오실 때 한 주 15시간보다 적게 일하셨으면 첫 주에 빠진 주휴도 없다
  if (!sevens || !weekOf(was).juhyu) return '';
  // 첫 주에 들어오기 전의 일할 날이 있었으면 그 일요일의 주휴는 없었다
  let cut = false; for (let d = D.shift(sun, -6); d < start; d = D.shift(d, 1)) if (days.includes(dow(d))) cut = true;
  return cut && Math.floor(D.gap(sun, end) / 7) + 1 === sevens ? D.shift(start, (sevens - 1) * 7) : '';
}
/* 약속보다 gone만큼 적게 일한 달에 남는 연장. 어느 날 빠지셨는지 모르니 연장이 가장 많이 남는 쪽, 곧 온종일 빠진 날이 몇 주에 몰린 것으로 센다. 직원에게 더 드리는 쪽이다. 어느 주부터 빠지신 것이 그쪽인지는 모든 차례를 견주어 본다(한 달은 여섯 주까지다) */
const lostOf = (weeks, rest) => (rest && weeks.length ? Math.min(...weeks.map(([plain, past], i) => Math.min(past, rest) + lostOf(weeks.toSpliced(i, 1), Math.max(0, rest - plain)))) : 0);
function overLeft(p, plan, gone) {
  const top = p.mins - Math.min(p.mins, 480), day = Math.min(plan.daily, Math.floor(gone / p.mins) * top + Math.min(top, gone % p.mins));
  return plan.over - day - lostOf(plan.weeks, gone - day);
}
/* 쉬는 날에 일한 분을 날마다. 하루 8시간까지와 넘은 것을 나눈다(근로기준법 제56조 제2항). n: 며칠 */
const holiOf = text => String(text || '').split(',').map(Number).filter(n => n > 0).reduce((t, m) => ({n: t.n + 1, in8: t.in8 + Math.min(m, 480), past: t.past + Math.max(0, m - 480)}), {n: 0, in8: 0, past: 0});
/* 며칠 오셨는가. 시급은 일한 시간(work)만 적으시니 약속한 하루 시간으로 나눈 가까운 수로 어림한다. 하루에 더 오래 일하셨을 수 있어, 약속한 날과 쉬는 날에 나오신 날을 더한 것보다 많게는 세지 않는다. 월급은 그 둘을 더한 것이다. 앞달에 채우신 주의 주휴수당만 드린 달처럼 일한 시간이 없으면 0이다 */
function cameOf(p, plan, rec, work) { const most = plan.days + holiOf(rec.holi).n; return p.kind !== 'hour' ? most : work ? Math.max(1, Math.min(most, Math.round(work / p.mins))) : 0; }

/* ── 최저임금 ── */
/* 모자라면 {min: 그날의 최저임금 시급, now: 지금 한 시간에 드리는 돈, need: 고쳐 적을 금액}. 아니면 null */
function low(p, date, crew) {
  const {hour} = R.on(R.MIN, date);
  if (p.kind === 'hour') return p.pay < hour ? {min: hour, now: p.pay, need: hour} : null;
  // 하루 8시간을 넘긴 일당에는 다섯 명 이상인 가게의 연장 가산까지 들어 있어야 한다
  if (p.kind === 'day') { const all = p.mins || 0, mins = all + (crew !== false ? Math.max(0, all - 480) / 2 : 0), need = up(hour * mins / 60); return p.pay < need ? {min: hour, now: Math.floor(p.pay * 60 / mins), need} : null; }
  const hours = hoursOf(p, crew !== false), need = hour * hours;
  return p.pay < need ? {min: hour, now: Math.floor(p.pay / hours), need} : null;
}

/* ── 4대보험 ── */
/* day부터 세어 n달을 채우는 날. 달력으로 세어 같은 날짜의 하루 앞이고, 그 달에 같은 날짜가 없으면 말일이다(민법 제160조. 세법의 석 달도 이렇게 센다: 국세청 원천세과-501) */
function fullOn(day, n) { const m = D.monthShift(day.slice(0, 7), n), end = D.monthEnd(m), same = m + day.slice(7); return same > end ? end : D.shift(same, -1); }
/* 석 달을 채우는 날. 그날부터는 일용이나 석 달 안 된 분으로 보지 않는다 */
const quarter = start => fullOn(start, 3);
/* 어느 보험을 떼는가. steady: 약속대로 일했을 때의 한 달 보수(비과세를 뺀 것). why는 떼지 않는 까닭, asks는 여쭐 것이다. coverAt: 달마다의 조건을 적은 사람의 그달 */
function cover(p, month, steady) {
  const first = month + '-01', last = D.monthEnd(month), {week} = weekOf(p), thin = week < R.WEEK_MIN, why = {};
  // 18세가 안 된 분도 국민연금에 든 가게에서 일하면 든 것으로 보고, 본인이 원하지 않을 때만 빠진다(국민연금법 제8조 제2항). 그래서 따로 여쭙지 않고 떼고, 빠지신 분은 보험을 직접 끄신다
  // 들어온 달의 국민연금과 건강보험은 1일에 들어왔을 때만 낸다(국민연금법 제17조 제1항, 국민건강보험법 제69조 제2항). 한 달이 안 되게 다닌 분은 들지 않는다
  const brief = !!p.end && p.end < fullOn(p.start, 1), join = p.start > first ? 'join' : brief ? 'brief' : '';
  // 한 주 15시간은 안 되는데 한 달로는 60시간이 넘으면 드신 분인지 여쭙는다. 정하시기 전에는 떼는 쪽으로 센다
  const torn = thin && week * MONTH >= R.MONTH_MIN, short = thin && !(torn && p.enrolled !== false) ? 'short' : '', rich = steady >= R.NP_RICH;
  why.np = p.age ? 'age' : (!rich && short) || join;
  why.hi = short || join;
  const gray = torn && p.enrolled === undefined ? ['np', 'hi'].filter(k => !why[k] && p[k] === undefined && !(k === 'np' && rich)) : [];
  // 고용보험은 시간이 짧아도 석 달 이상 일하면 든다. 65세를 넘겨 들어온 분은 실업급여 몫을 내지 않는다(고용산재보험료징수법 제13조 제3항)
  // 석 달을 채우셨으면 앞에 「석 달보다 짧게」라고 고르셨어도 그달부터 뗀다. 그 전에 그만두신 분은 여쭙지 않아도 석 달보다 짧다. 다만 한 달이 안 되게 다닌 분은 고용보험법의 일용근로자라 시간이 짧아도 든다(고용보험법 제2조 제6호, 시행령 제3조 제2항)
  const line = R.on(R.EI_PAY, first), light = line.pay ? steady < line.pay : thin, over3 = sooner(p.end, last) >= quarter(p.start), long = over3 || (p.long ?? (p.end && p.end < quarter(p.start) ? false : undefined)), open = p.age !== 'late' && p.ei === undefined;
  // 시간이 짧고 석 달보다 짧게 일하면 나이와 상관없이 고용보험법에서 아예 빠져(제10조 제1항 제2호) 사장님의 고용안정 몫도 없다. 65세를 넘겨 들어온 분은 그 몫만 달라지니 여쭙지 않고 내는 쪽으로 센다
  why.ei = light && long === false && !brief ? 'three' : p.age === 'late' ? 'age' : '';
  for (const k of ['np', 'hi', 'ei']) if (p[k] === true) why[k] = k === 'ei' ? '' : join; else if (p[k] === false) why[k] = 'told';
  // out: 고용보험에 아예 들지 않는 분. 65세를 넘겨 들어온 분은 사장님만 고용안정 몫을 낸다. light: 시간이나 보수만으로는 고용보험에 들지 않는 달인가. line: 아직 예고뿐인 보수 기준이 지금의 주 15시간 기준과 다르게 갈렸는가, turned: 석 달보다 짧게 일한다던 분이 이달에 석 달을 채웠는가
  return {np: !why.np, hi: !why.hi, ei: !why.ei, why, gray, light, asks: [...(gray.length ? ['enrolled'] : []), ...(light && long === undefined && open ? ['long'] : [])], out: !!why.ei && why.ei !== 'age',
    line: !!line.plan && open && !long && !brief && light !== thin, turned: light && open && over3 && p.long === false && quarter(p.start).slice(0, 7) === month};
}
const coverAt = (p, month) => { const q = personAt(p, month); return cover(q, month, steadyOf(q)); };
/* 보험료. steady: 국민연금과 건강보험의 바탕(신고한 한 달 보수), paid: 고용보험과 산재보험의 바탕(이번 달에 드린 과세 급여). cuts는 직원 몫, shop은 사장님 몫이다. plan: 고용보험이, shopPlan: 사장님만 내는 산재보험이 아직 예고된 요율인가, caps: 아직 새 값을 모르는 상한이나 하한에 걸린 보험 */
function insure(c, month, steady, paid) {
  const day = month + '-01', np = R.on(R.NP, day), base = R.on(R.NP_BASE, day), hi = R.on(R.HI, day), lc = R.on(R.LC, day), ei = R.on(R.EI, day), wc = R.on(R.WC, day), sum = Math.floor(steady / 1000) * 1000;
  const pension = c.np ? share(Math.min(base.high, Math.max(base.low, sum)), np.rate) : 0, health = c.hi ? Math.min(hi.high, Math.max(hi.low, share(steady, hi.rate))) : 0, caps = [...(c.np && month > base.known && (sum <= base.low || sum >= base.high) ? ['np'] : []), ...(c.hi && month > hi.known && [hi.low, hi.high].includes(health) ? ['hi'] : [])], care = Math.floor(health * lc.of[0] / lc.of[1] / 10) * 10, job = c.ei ? share(paid, ei.rate) : 0;
  return {cuts: {np: pension, hi: health, lc: care, ei: job}, shop: {np: pension, hi: health, lc: care, ei: job + (c.out ? 0 : share(paid, ei.plus)), wc: share(paid, wc.rate)}, more: {...(ei.plan && c.ei ? {plan: true} : {}), ...(wc.plan ? {shopPlan: true} : {}), ...(caps.length ? {caps} : {})}};
}
/* 보험료 지원. 지원받기로 정해진 분(aided)의 국민연금과 고용보험에서 나라가 내는 몫이다. np는 직원과 사장님이 저마다 같은 금액이고, ei는 직원의 고용보험, shop은 사장님의 고용보험 몫이다. 받지 않는 달이면 null.
   바탕은 신고한 한 달 보수(steady)라, 그달에 더 일해 늘어난 고용보험료는 지원받는 것으로 세지 않는다. cuts와 shop: 지원을 빼기 전의 몫(bareOf). 다음 달 고지서에서 빼 주는 돈이라, 다음 달에 낼 보험료가 없는 보험(lost)의 것은 받지 못한다 */
function helpOf(p, month, steady, {cuts, shop}) {
  const since = (p.aid || '').slice(0, 7), day = month + '-01', t = R.on(R.AID, day);
  if (!p.aided || !since || month < since || month >= D.monthShift(since, R.AID_MONTHS) || steady >= t.pay) return null;
  const ei = R.on(R.EI, day), base = Math.min(t.top, steady), job = share(base, ei.rate), part = (n, most) => ten(Math.min(n, most) * t.part / 100);
  const off = [...(p.lost || []), ...(p.given || [])], h = {np: off.includes('np') ? 0 : part(cuts.np, share(t.top, R.on(R.NP, day).rate)), ...(off.includes('ei') ? {ei: 0, shop: 0} : {ei: part(cuts.ei, job), shop: cuts.ei ? part(shop.ei, job + share(base, ei.plus)) : 0})};
  return h.np + h.ei ? h : null;
}
/* 지원을 뺀 보험료. 직원에게서는 그달부터 덜 떼고, 고지서에서는 앞달의 지원금(last)이 빠진다. 그달 보험료를 기한 안에 다 내야 다음 달 고지서에서 빼 준다. 그래서 사장님 몫은 고지서 금액에서 직원에게 뗀 돈을 뺀 것이고, 지원이 끝난 다음 달에는 0보다 작을 수 있다 */
const NONE = Object.freeze({np: 0, ei: 0, shop: 0}), helpAll = h => h.np * 2 + h.ei + h.shop;
function eased({cuts, shop}, help, last) {
  const h = help || NONE, l = last || NONE, mine = {...cuts, np: cuts.np - h.np, ei: cuts.ei - h.ei};
  return {cuts: mine, shop: {...shop, np: cuts.np + shop.np - l.np * 2 - mine.np, ei: cuts.ei + shop.ei - l.ei - l.shop - mine.ei}};
}
/* 보낸 급여의 고지서에서 빠지는 앞달 지원금을 last로 바꾼다. 직원에게 뗀 돈은 보낸 그대로고 사장님 몫만 달라진다 */
function billed({less, ...s}, last) { const a = less || NONE, b = last || NONE; return {...s, ...(last ? {less: last} : {}), shop: {...s.shop, np: s.shop.np + (a.np - b.np) * 2, ei: s.shop.ei + a.ei + a.shop - b.ei - b.shop}}; }
/* 보낸 급여에서 지원을 빼기 전의 몫. 그때 덜 뗀 것(help)을 직원 몫에, 고지서에서 뺀 앞달 지원금(less)을 사장님 몫에 되돌려 놓는다 */
function bareOf({cuts, shop, help, less}) { const h = help || NONE, l = less || NONE; return {cuts: {...cuts, np: cuts.np + h.np, ei: cuts.ei + h.ei}, shop: {...shop, np: shop.np - h.np + l.np * 2, ei: shop.ei - h.ei + l.ei + l.shop}}; }
/* 이달 급여가 없는 분의 앞달 지원금(last)만 담은 셈. 그만두셨거나 이달을 넘기셨어도, 앞달 지원금은 함께 일하는 분의 이달 고지서에서 빠진다 */
const relief = last => billed({cuts: {np: 0, hi: 0, lc: 0, ei: 0, a: 0, b: 0}, shop: {np: 0, hi: 0, lc: 0, ei: 0, wc: 0}}, last);
/* 지원을 받으면 온 한 달에 덜 내는 금액 {staff: 직원, shop: 사장님}. 받을 수 없는 분이면 null */
function gainOf(p, month) { const steady = steadyOf(p), h = helpOf({...p, aided: true, aid: month + '-01'}, month, steady, insure(cover(p, month, steady), month, steady, steady)); return h && {staff: h.np + h.ei, shop: h.np + h.shop}; }

/* ── 한 달 급여 ── */
const CUTS = Object.freeze([['np', '국민연금'], ['hi', '건강보험'], ['lc', '장기요양보험'], ['ei', '고용보험'], ['a', '소득세'], ['b', '지방소득세']]);
const total = o => Object.values(o).reduce((n, x) => n + x, 0);
/* 주휴의 계산한 법: 「4시간 × 4번 × 11,000원」. 하루치가 다른 주가 있으면 「(3시간 × 3번 + 4시간 × 1번) × 11,000원」이고, 시급이 다른 주는 따로 적는다 */
const timesOf = list => { const n = new Map(); for (const {m} of list) n.set(m, (n.get(m) || 0) + 1); const t = [...n].map(([m, c]) => `${timeKo(m)} × ${c}번`); return t.length > 1 ? `(${t.join(' + ')})` : t.join(); };
const restsKo = rests => [...new Set(rests.map(x => x.pay))].map(pay => `${timesOf(rests.filter(x => x.pay === pay))} × ${won(pay)}`).join(' + ');
/* 드릴 돈의 줄: k 열쇠, name 이름, n 금액, how 계산한 법. 근로기준법 시행령 제27조의2가 적으라고 한 것이다 */
function linesOf(p, month, rec, crew, plan) {
  const out = [], put = (k, name, n, how = '') => { if (n > 0) out.push({k, name, n, how}); }, holi = holiOf(rec.holi), night = rec.night || 0, all = holi.in8 + holi.past;
  if (p.kind === 'hour') {
    // none: 일할 날이 있는데 「0시간」이라고 적으신 달. 앞달에 다 채우신 주의 주휴와 유급 빨간 날만 남는다
    const promised = plan.days * p.mins, none = rec.work === 0 && promised > 0, day = Math.min(p.mins, 480);
    // 일한 시간을 비워 두시면 약속한 시간이다. 쉬는 날에 일했거나 더 일했다고만 적으셨으면 그 시간을 얹는다. 약속 자체가 하루 8시간이나 한 주 40시간을 넘는 몫(plan.over)은 이미 들어 있다
    const work = rec.work ?? promised + all + Math.max(0, (rec.over || 0) - plan.over);
    // 빠진 날이 있던 주는 몇 주인지만 아니 주휴가 적은 주부터 뺀다. 앞달에 일할 날을 다 채우신 주의 주휴는 이달에 빠진 날로 줄지 않는다
    const small = (x, y) => x.m * x.pay - y.m * y.pay, can = none ? [] : plan.rests.filter(x => x.here).sort(small), rests = [...plan.rests.filter(x => !x.here), ...can.slice(rec.miss || 0)].sort(small);
    // gone: 쉬는 날에 일한 것을 빼고 약속보다 모자란 분. 약속보다 더 일한 시간은 연장으로 세고, 모자라면 약속에 든 연장을 줄여 센다
    const gone = Math.min(promised, Math.max(0, promised - work + all)), over = rec.over ?? (gone ? overLeft(p, plan, gone) : plan.over + work - promised - all);
    put('base', '기본급', up(work * p.pay / 60), `${timeKo(work)} × ${won(p.pay)}`);
    put('juhyu', '주휴수당', up(rests.reduce((n, x) => n + x.m * x.pay, 0) / 60), restsKo(rests));
    put('red', redToo(p, crew) ? '빨간 날 유급' : '노동절 유급', up(plan.red * day * p.pay / 60), `${timeKo(day)} × ${plan.red}일 × ${won(p.pay)}`);
    if (crew) {
      put('over', '연장근로 가산', up(over * p.pay / 120), `${timeKo(over)} × ${won(p.pay)} × 0.5`);
      put('night', '야간근로 가산', up(night * p.pay / 120), `${timeKo(night)} × ${won(p.pay)} × 0.5`);
      put('holi', '휴일근로 가산', up((holi.in8 / 2 + holi.past) * p.pay / 60), `${timeKo(holi.in8)} × ${won(p.pay)} × 0.5${holi.past ? `, 8시간을 넘긴 ${timeKo(holi.past)} × ${won(p.pay)}` : ''}`);
    }
    put('more', '더 드리는 돈', rec.more || 0);
    return {lines: out, meal: 0, work, over, weeks: rests.length, most: can.length, promised, gone, ...(crew && gone && plan.over && rec.over === undefined ? {rough: true} : {})};
  }
  // 달 가운데 들어오거나 그만두면 그달의 날수로 나눈다
  const size = D.gap(month + '-01', D.monthEnd(month)) + 1, piece = plan.part < 1 ? ` × ${Math.round(plan.part * size)}일 ÷ ${size}일` : '', whole = rec.amt ?? up(p.pay * plan.part), meal = Math.min(whole, up((p.meal || 0) * plan.part)), over = rec.over || 0, by = crew ? [1.5, .5, 1.5, 2] : [1, 0, 1, 1];
  // 통상시급. 다달이 똑같이 드리는 식대도 넣는다(근로기준법 시행령 제6조). 월급에 든 약속한 연장은 1.5배가 아니라 실제 시간으로 넣어 나눈다(대법원 2020년 1월 22일 2015다73067 전원합의체). 최저임금은 그 시간에 드릴 가산까지 들어 있어야 해서 1.5배로 견준다(low)
  const ord = up(p.pay / hoursOf(p)), one = x => `${won(ord)}${x === 1 ? '' : ` × ${x}`}`;
  put('base', '기본급', whole - meal, piece && rec.amt === undefined ? won(p.pay - (p.meal || 0)) + piece : '');
  put('meal', '식대', meal, piece && meal < whole ? won(p.meal) + piece : '');
  // 날수로 나눈 급여도 그동안 일하는 시간과 주휴로 견주면 최저임금은 되어야 한다(고용노동부 빠른인터넷상담의 「중도 입퇴사자 일할 계산의 경우 최저임금위반 여부 예시」). 같은 날들을 최저시급으로 일한 분께 드릴 돈보다 모자란 만큼 더한다. 월급 자체가 최저임금보다 낮으면 그것부터 고치시게 한다
  if (piece && rec.amt === undefined && !low(p, month + '-01', crew)) { const {hour} = R.on(R.MIN, month + '-01'), mins = plan.days * p.mins + plan.red * Math.min(p.mins, 480) + plan.rests.reduce((n, x) => n + x.m, 0) + (crew ? plan.over / 2 : 0); put('fill', '최저임금에 맞춰 더한 돈', up(mins * hour / 60) - whole, `${timeKo(mins)} × ${won(hour)} - ${won(whole)}`); }
  put('over', '연장근로수당', up(over * ord / 60 * by[0]), `${timeKo(over)} × ${one(by[0])}`);
  put('night', '야간근로 가산', up(night * ord / 60 * by[1]), `${timeKo(night)} × ${one(by[1])}`);
  put('holi', '휴일근로수당', up((holi.in8 * by[2] + holi.past * by[3]) * ord / 60), `${timeKo(holi.in8)} × ${one(by[2])}${holi.past ? `, 8시간을 넘긴 ${timeKo(holi.past)} × ${one(by[3])}` : ''}`);
  put('more', '더 드리는 돈', rec.more || 0);
  return {lines: out, meal, work: 0, over, weeks: 0, most: 0, promised: 0, gone: 0};
}
/* 시급에서 더 일한 시간, 밤, 쉬는 날의 시간이 일한 시간을 모두 더한 것(work)보다 길면 그 칸의 이름. 한쪽을 잘못 적으신 것이다. 쉬는 날의 시간은 8시간을 넘긴 몫까지 휴일 가산으로만 드리므로(근로기준법 제56조 제2항, 임금근로시간과-70) 더 일한 시간과 겹치지 않는다. 둘을 더해 넘치면 both다 */
const clashOf = (p, rec, work) => { const {in8, past} = holiOf(rec.holi), all = in8 + past; return p.kind !== 'hour' ? '' : rec.over > work ? 'over' : rec.night > work ? 'night' : all > work ? 'holi' : all && (rec.over || 0) + all > work ? 'both' : ''; };
/* 약속대로 일했을 때의 한 달 보수. 국민연금과 건강보험은 달마다 바뀌는 급여가 아니라 신고한 이 금액으로 나온다. 고지서와 다르면 사장님이 적어 주신다(base) */
const steadyOf = p => p.base || (p.kind === 'hour' ? up((weekOf(p).week + weekOf(p).juhyu) / 60 * MONTH * p.pay) : p.pay - Math.min(p.meal || 0, R.MEAL));
/* 석 달보다 짧게 일하는 시급인가. 세법에서는 하루 일당과 같게 본다(소득세법 시행령 제20조 제1항). 처음부터 석 달 이상 일하기로 하셨으면 일찍 그만두셔도 아니다(국세청 일용근로소득 안내) */
const briefly = (p, month) => p.kind === 'hour' && p.long !== true && (p.end ? p.end < quarter(p.start) : p.long === false && D.monthEnd(month) < quarter(p.start));
/* 하루 일당에서 뗄 세금. dayTax: 날마다 센 세금의 합. 한 번에 보내는 돈에서 뗄 세금(sum)이 1천 원이 안 되면 떼지 않는다. dayOff: 지방소득세까지 더한 것 */
const ten = n => Math.floor(n / 10 + 1e-9) * 10, dayTax = r => Math.max(0, r.pay - R.DAILY.free) * R.DAILY.part * r.n / 1000, dayCut = sum => (sum < R.DAILY.small ? 0 : ten(sum)), dayOff = sum => dayCut(sum) + ten(dayCut(sum) / 10);
/* 월급과 시급의 한 달. crew: 일하는 분이 다섯 명 이상인지. 모르면 다섯 명 이상으로 센다. idle: 앞달에서 이어진 첫 주를 다 나오지 않으셨는지. payday는 명세서에 적을 월급날이다.
   help: 이달 급여에서 덜 뗀 지원금. lost: 지원받는 분인데 이달 몫은 받지 못하는 보험. last: 앞달의 보험료 지원(helpOf). 이달 고지서에서 빠진다(less). owed: 지원받는데 더 떼고 보낸 달의 지원금 [{m, np, ei}]. 떼는 돈과 따로 이번에 보낼 돈에 더해 돌려 드린다(back: {np, ei, list: 달마다의 금액}) */
function slip(p, month, rec = {}, {crew, idle = false, last = null, owed = []} = {}) {
  const plan = planOf(p, month, crew !== false, idle), {lines, meal, ...time} = linesOf(p, month, rec, crew !== false, plan), g = lines.reduce((n, x) => n + x.n, 0), free = Math.min(meal, R.MEAL), taxed = g - free;
  const steady = steadyOf(p), c = cover(p, month, steady), full = insure(c, month, steady, taxed), help = helpOf(p, month, steady, full), ins = eased(full, help, last), most = p.lost ? helpOf({...p, lost: []}, month, steady, full) : null, lost = most ? p.lost.filter(k => most[k]) : [];
  // 석 달보다 짧거나 아직 모르는 시급은, 월급의 표와 하루 일당 가운데 세금이 더 나오는 쪽으로 센다. 하루가 15만 원을 넘는데 며칠만 오셨으면 일당 쪽이 더 나온다.
  // 하루 15만 원은 일한 날에만 빼고, 주휴수당과 쉬는 날의 유급은 일한 날의 일급에 더한다(소득세법 시행령 제104조 제3항, 국세청 서면-2022-소득관리-5649)
  const unsure = p.kind === 'hour' && !p.end && p.long === undefined && D.monthEnd(month) < quarter(p.start), days = Math.max(1, cameOf(p, plan, rec, time.work)), table = R.monthTax(taxed, p.family || 1, p.kids || 0), byDay = briefly(p, month) || unsure ? dayCut(dayTax({pay: taxed / days, n: days})) : 0;
  // 석 달 이상 일하실지에 따라 세금이 달라지면 여쭙는다(byDay)
  const a = Math.max(table, byDay), b = ten(a / 10), cuts = {...ins.cuts, a, b}, cut = total(cuts), split = unsure && byDay > table;
  // 드릴 돈이 없는 달은 보냈다고 적지 못한다. 돌려 드릴 돈도 그달에 더하지 않고 다음 급여로 미룬다
  const back = owed.length && g ? {np: owed.reduce((n, x) => n + x.np, 0), ei: owed.reduce((n, x) => n + x.ei, 0), list: owed} : null, due = back ? cut - back.np - back.ei : cut;
  const sized = crew === undefined && (time.over > 0 || rec.night > 0 || holiOf(rec.holi).in8 > 0 || p.kind === 'hour' && plan.red > planOf(p, month, false).red || plan.over > 0 && lines.some(x => x.k === 'fill'));
  return {month, payday: paydayIn(p, month), from: plan.from, to: plan.to, lines, g, free, taxed, cuts, cut, send: Math.max(0, g - due), ...(due > g ? {lack: due - g} : {}), ...(help ? {help} : {}), ...(lost.length ? {lost} : {}), ...(last ? {less: last} : {}), ...(back ? {back} : {}), shop: ins.shop, steady, why: c.why, asks: [...new Set([...(sized ? ['crew'] : []), ...c.asks, ...(split ? ['long'] : [])])], ...(split ? {byDay: true} : {}), ...(c.gray.length ? {gray: c.gray} : {}), ...full.more, ...(c.line ? {line: true} : {}), ...(c.turned ? {turned: true} : {}), ...(plan.evened && time.weeks && !rec.miss ? {evened: true} : {}), ...(month > R.KNOWN ? {old: true} : {}), ...time, red: plan.red};
}

/* ── 하루 일당 ── */
/* rec: {first: 처음 일한 날, last: 마지막으로 일한 날, n: 며칠, pay: 하루 일당, mins: 하루에 일한 분}. first가 없으면 날마다 이어서 일한 것으로 본다. 세금은 날마다 세어 더하고, 한 번에 보내는 돈에서 뗄 세금이 1천 원이 안 되면 떼지 않는다(국세청 일용근로소득 안내, 별지 제24호서식(3)의 작성방법).
   had: 그분이 같은 달에 앞서 일한 것을 더한 값 {n: 며칠, g, mins, cuts, shop}. 보험료는 한 번의 일당이 아니라 그달의 일당을 모두 더해 세고, 앞에 센 것을 뺀다. begin과 until: 이어서 오신 첫날과 마지막 날.
   lot: 한 번에 함께 보내는 일당 {all: 하루치 세금을 모두 더한 것, seen: 이것까지 더한 것, a, b: 그 가운데 앞에서 뗀 것}. 적지 않으면 이것만 보낸다. 함께 보내는 것을 더해 뗄 세금이 생기면 앞의 것에서 못 뗀 몫까지 뗀다.
   석 달을 이어 오시면 세법의 일용이 아니다(소득세법 시행령 제20조 제1항 제3호). 석 달을 채운 달부터(국세청 원천세과-599) 그달 일당을 모두 더해 간이세액표로 센다(regular). 하루 일당에는 부양가족을 적는 칸이 없어 본인 한 분으로 센다 */
const firstOf = r => r.first || D.shift(r.last, 1 - r.n), sumUp = (x, y) => Object.fromEntries(Object.entries(y).map(([k, n]) => [k, (x[k] || 0) + n])), lessOf = (x, y = {}) => Object.fromEntries(Object.entries(x).map(([k, n]) => [k, Math.max(0, n - (y[k] || 0))]));
/* 그달에 세법의 일용이 아닌가. 이어 오신 동안(begin부터 until까지)이 석 달을 채웠고, 이달이 그 달이거나 그 뒤인가 */
const grownBy = (month, begin, until) => until >= quarter(begin) && month >= quarter(begin).slice(0, 7);
function daySlip(p, rec, {had = {}, begin = firstOf(rec), until = rec.last, lot = {}} = {}) {
  const month = rec.last.slice(0, 7), g = rec.pay * rec.n, all = (had.g || 0) + g, regular = grownBy(month, begin, until), own = dayTax(rec), seen = lot.seen ?? own;
  const {a: a0 = 0, b: b0 = 0} = (regular ? had.cuts : lot) || {}, a = Math.max(0, (regular ? R.monthTax(all) : (lot.all ?? own) < R.DAILY.small ? 0 : ten(seen)) - a0), b = Math.max(0, ten((a0 + a) / 10) - b0);
  const often = (had.n || 0) + rec.n >= R.DAYS_MIN, hit = {np: often || (had.mins || 0) + (rec.mins || 0) * rec.n >= R.MONTH_MIN || all >= R.NP_RICH, hi: often}, why = {};
  // 1일에 시작하지 않은 첫 달은 내지 않는다. 한 달을 채웠는지는 이어 온 날로 알고, 아직 모르면 여쭙는다. 정하시기 전에는 떼는 쪽으로 센다
  const join = begin > month + '-01' ? 'join' : '', stay = until >= fullOn(begin, 1) || p.long;
  for (const k of ['np', 'hi']) if (hit[k]) why[k] = p[k] === false ? 'told' : k === 'np' && p.age && !p[k] ? 'age' : join || (stay === false && !p[k] ? 'brief' : '');
  // 하루만 일해도 고용보험은 든다(고용보험법 시행령 제3조 제2항). 65세를 넘겨 들어온 분은 사장님의 고용안정 몫만 낸다
  why.ei = p.ei === false ? 'told' : p.age === 'late' && !p.ei ? 'age' : '';
  const c = {np: why.np === '', hi: why.hi === '', ei: !why.ei, out: why.ei === 'told'}, ins = insure(c, month, all, all), cuts = {...lessOf(ins.cuts, had.cuts), a, b}, cut = total(cuts);
  return {month, from: firstOf(rec), to: rec.last, lines: [{k: 'base', name: '일당', n: g, how: `${rec.n}일 × ${won(rec.pay)}`}], g, free: 0, taxed: g, cuts, cut, send: Math.max(0, g - cut), ...(cut > g ? {lack: cut - g} : {}), shop: lessOf(ins.shop, had.shop), steady: 0, why, asks: stay === undefined && ['np', 'hi'].some(k => c[k] && p[k] === undefined) ? ['long'] : [], ...ins.more, ...(regular ? {regular} : {}), ...(month > R.KNOWN ? {old: true} : {}), n: rec.n, last: rec.last, prior: had.n || 0,
    // 함께 보내는 다른 일당을 더해 세금이 더 나온 일당. 끝수로 달라지는 10원은 아니다
    ...(!regular && a > dayCut(own) + 10 ? {joint: true} : {})};
}
/* 그달의 다른 일당까지 더해 센 것이 들어 있는가 */
const leans = slip => slip.cuts.np + slip.cuts.hi > 0 || !!slip.regular;
/* 한 분의 일당을 차례로 센다 → Map(id, {slip, begin: 이어서 오기 시작한 날, many: 그달에 이것까지 일한 날, late: 앞의 일당에서 못 뗀 몫까지 함께 떼는 보험들, wait: 먼저 보내야 할 일당의 마지막 날}). 보낸 것은 적어 둔 계산 그대로 먼저 넣고, 안 보낸 것은 일한 날 차례로 이어 센다.
   빈 날이 한 달을 채웠으면 새로 오신 것으로 보고, 한 달 이상 이어 오시는지(long)도 다시 여쭌다.
   on: 보내는 날. 그날 이미 보낸 일당과, 그날까지 일한 안 보낸 일당은 한 번에 함께 보내는 것으로 보고 뗄 세금이 적은지를 더해서 본다. 안 보낸 것은 정하지 않으셨으니 세금을 떼는 쪽이다. 적지 않으면 안 보낸 것을 모두 함께 보낸다. mine: 그날 보내기로 고르신 일당. 일하신 날보다 먼저 보내셔도 함께 본다 */
function dayRun(p, list, on = '', mine = '') {
  const mark = r => r.last + firstOf(r) + r.id, turn = key => (x, y) => (key(x) < key(y) ? -1 : 1), by = turn(mark), runs = new Map(), sums = new Map(), out = new Map(); let run = null;
  for (const r of [...list].sort(turn(r => firstOf(r) + mark(r)))) { const head = firstOf(r); if (!run || head > fullOn(D.shift(run.last, 1), 1)) run = {head, last: r.last}; run.last = later(run.last, r.last); runs.set(r.id, run); }
  for (const r of [...list].sort(by)) { const x = runs.get(r.id); x.long = r.long ?? x.long; }
  const casual = r => (r.sent ? !r.slip.regular : !grownBy(r.last.slice(0, 7), runs.get(r.id).head, runs.get(r.id).last)), lot = {all: 0, seen: 0, a: 0, b: 0}, with1 = new Set(list.filter(r => casual(r) && (r.sent ? r.sent === on : !on || r.last <= on || r.id === mine))); for (const r of with1) lot.all += dayTax(r);
  for (const r of [...list].sort((x, y) => Number(!x.sent) - Number(!y.sent) || by(x, y))) {
    const m = r.last.slice(0, 7), had = sums.get(m) || {n: 0, g: 0, mins: 0, cuts: {}, shop: {}, open: ''}, mins = r.mins ?? p.mins ?? 0, {head: begin, last: until, long} = runs.get(r.id), tied = with1.has(r); if (tied) lot.seen += dayTax(r);
    const slip = r.sent ? r.slip : daySlip({...p, long}, {...r, mins}, {had, begin, until, ...(tied ? {lot} : {})}); if (tied) { lot.a += slip.cuts.a; lot.b += slip.cuts.b; }
    out.set(r.id, {slip, begin, many: had.n + r.n, late: had.n ? ['np', 'hi', 'ei'].filter(k => slip.cuts[k] > 0 && !had.cuts[k]) : [], wait: !r.sent && leans(slip) ? had.open : ''});
    sums.set(m, {n: had.n + r.n, g: had.g + r.pay * r.n, mins: had.mins + mins * r.n, cuts: sumUp(had.cuts, slip.cuts), shop: sumUp(had.shop, slip.shop), open: had.open || (r.sent ? '' : r.last)});
  }
  return out;
}

/* ── 날짜 ── */
/* 그달 일한 몫을 드리는 날. 들어오신 날보다 앞이면 그다음 월급날이다. 그만두신 분께는 그때까지 안 보낸 급여를 모두 그만둔 날부터 14일 안에 드린다(근로기준법 제36조) */
function paydayOf(p, month) {
  const at = m => { const end = D.monthEnd(m); return p.payday >= Number(end.slice(8)) ? end : `${m}-${String(p.payday).padStart(2, '0')}`; }, m = D.monthShift(month, p.lag ? 1 : 0), day = at(m) < (p.start || '') ? at(D.monthShift(m, 1)) : at(m);
  return p.end ? sooner(D.shift(p.end, 14), day) : day;
}
/* 명세서에 적을 월급날. 그만두셔서 14일 안에 드려야 하는 급여는 정해 둔 월급날이 없어 빈 글이다 */
function paydayIn(p, month) { const day = paydayOf({...p, end: ''}, month); return p.end && (p.end.slice(0, 7) === month || paydayOf(p, month) !== day) ? '' : day; }
/* 아직 못 드렸어도 이날에 드린 것으로 보고 세금을 떼는 날. 1월부터 11월 몫은 12월 31일, 12월 몫은 다음 해 2월 말일이다(소득세법 제135조). taxedIn은 뗀 세금을 세는 달로, 보낸 달과 이날의 달 가운데 앞의 것이다 */
const deemed = work => (work.endsWith('-12') ? D.monthEnd(`${Number(work.slice(0, 4)) + 1}-02`) : work.slice(0, 4) + '-12-31'), taxedIn = (work, sent) => sooner(sent, deemed(work)).slice(0, 7);
/* 지급명세서에 적는 달. 그 해에 일한 몫을 다음 해에 보내면 12월에 드린 것으로 적는다(별지 제24호의4서식(1)과 제24호서식(3)의 작성방법) */
const paperIn = (work, sent) => (sent.slice(0, 4) > work.slice(0, 4) ? work.slice(0, 4) + '-12' : sent.slice(0, 7));
/* 지급명세서 한 장에 드는 달들과 내는 날. 하루 일당은 드린 달의 다음 달 말일(소득세법 제164조 제1항). 월급과 시급은 2026년에 드린 것까지 반년마다, 2027년부터 달마다 낸다(제164조의3 제1항, 법률 제19196호 부칙 제1조와 제6조) */
function paperOf(month, daily) {
  const y = month.slice(0, 4), half = !daily && month < '2027-01', h1 = month.slice(5) <= '06', to = half ? `${y}-${h1 ? '06' : '12'}` : month;
  return {key: (daily ? 'day:' : 'staff:') + to, from: half ? `${y}-${h1 ? '01' : '07'}` : month, to, due: D.nextOpen(D.monthEnd(D.monthShift(to, 1)))};
}
/* 다음 달 10일. 원천세는 보낸 달(소득세법 제128조 제1항), 4대보험료는 일한 달의 것이다(국민연금법 제89조 제1항, 국민건강보험법 제78조 제1항, 고용산재보험료징수법 제16조의7 제1항). 쉬는 날이면 다음 평일이다 */
const tenth = month => D.nextOpen(D.monthShift(month, 1) + '-10');
/* 한 해가 되는 날. 한 주 15시간 이상 일한 분은 이날부터 퇴직금이 생긴다(근로자퇴직급여보장법 제4조 제1항) */
const yearDay = start => D.shift(fullOn(start, 12), 1);

module.exports = {won, dow, timeKo, minsOf, wonOf, daysOf, daysKo, personAt, weekOf, hoursOf, planOf, cameOf, low, cover, coverAt, helpOf, helpAll, billed, bareOf, relief, gainOf, clashOf, steadyOf, briefly, slip, firstOf, dayTax, dayOff, daySlip, dayRun, leans, CUTS, total, paydayOf, deemed, taxedIn, paperIn, paperOf, tenth, quarter, yearDay, fullOn};
