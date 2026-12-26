/* 솔리오 급여의 화면(2026-12-24). 본체 쪽 짝은 src/solio-wage.cjs이고, 장부에 붙는 꼴은 solio-tax-part.mjs에 있다. DOM이 없다.
   「오늘」에는 보낼 급여, 낼 4대보험료, 낼 지급명세서, 최저임금에 맞출 시급, 한 해가 되는 분이 선다. 들어오고 나가실 때의 4대보험 신고와 보험료 지원은 solio-wage-report.mjs가 짓는다. 뗀 세금의 줄은 한 해 세금 갈래(solio-year.mjs)가 세운다. 「장부」에는 직원을 적는 칸과 급여 판이 선다.
   한꺼번에 여러 줄이 서지 않게 접는다. 보낼 급여가 다섯을 넘으면 급한 넷만 세우고 나머지는 급여 판에 두고, 기한이 지난 보험료와 지급명세서는 둘부터 한 줄로 여쭙는다.
   금액은 모두 본체가 세고 여기서는 글과 조각으로만 옮긴다. 화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { won, dayKo, dayIn, monthIn, monthOf } from './solio-tax-today.mjs';
import { yearKo, timeKo, namesKo, titled, reportRows, reportSay, backSay } from './solio-wage-report.mjs';
export { timeKo };

const mon = m => `${monthOf(m)}월`, num = n => n.toLocaleString('ko-KR'), monthOn = d => String(d).slice(0, 7);
/* 지난 날과 달은 접점의 dayIn과 monthIn으로 말한다. 오래된 것에는 해가 붙는다. 이어지는 두 날이나 두 달은 해가 같으면 앞에만 붙인다 */
const between = (say, plain) => (a, b, today) => `${say(a, today)}부터 ${a.slice(0, 4) === b.slice(0, 4) ? plain(b) : say(b, today)}까지`, daysIn = between(dayIn, dayKo), monthsIn = between(monthIn, mon);
const shift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const nextMonth = m => { const [y, n] = m.split('-').map(Number); return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`; }, lastMonth = m => shift(m + '-01', -1).slice(0, 7);
const CUTS = [['np', '국민연금'], ['hi', '건강보험'], ['lc', '장기요양보험'], ['ei', '고용보험'], ['a', '소득세'], ['b', '지방소득세']], INS = { np: '국민연금', hi: '건강보험과 장기요양', ei: '고용보험', wc: '산재보험' };
const insOf = c => c.np + c.hi + c.lc + c.ei, taxOf = c => c.a + c.b, addUp = (l, f) => l.reduce((n, v) => n + f(v), 0);
/* 달을 세는 말: 「두 달 치」, 「넉 달 치」 */
const COUNT = ['', '한 ', '두 ', '석 ', '넉 ', '다섯 ', '여섯 ', '일곱 ', '여덟 ', '아홉 ', '열 ', '열한 ', '열두 '], monthsKo = n => `${COUNT[n] || n}달 치`;
/* 긴 목록은 몇 줄씩 넘겨 본다. 한 판의 조각 단추는 예순 개까지다: 보낼 급여 여덟과 한 번에 적기 하나, 직원 여덟 명의 열여섯, 보낸 급여 여덟의 열여섯, 넘긴 달 넷, 넘기는 단추 여덟, 직원 수 둘 */
const SIZE = { late: 12, docs: 12, pays: 8, people: 8, sent: 8, skips: 4 };
function pager(ui, x) {
  const acts = [], put = (...a) => { const v = x.inner(...a); acts.push(v); return v.id; };
  const turned = (what, list, draw, unit) => { const size = SIZE[what], end = Math.max(0, Math.ceil(list.length / size) - 1), at = Math.min(ui.mem.at?.[what] || 0, end), go = (id, label, to) => put(`${what}-${id}`, label, 'do', { ui: 'turn', what, at: Math.max(0, Math.min(end, to)) }, { disabled: to < 0 || to > end });
    return [...list.slice(at * size, (at + 1) * size).map(draw), ...(end ? [{ name: `${list.length}${unit} 가운데 ${at * size + 1}번째부터 ${Math.min(list.length, (at + 1) * size)}번째까지`, line: '', text: '', acts: [go('back', '이전', at - 1), go('next', '다음', at + 1)] }] : [])]; };
  return { acts, put, turned };
}

/* ── 직원 적기의 셈 한 줄 ── 적으시는 동안만 쓴다. 급여는 본체(solio-wage-calc.cjs)가 세고, 두 곳이 같은 글을 같게 읽는지 시험이 본다 */
const WEEK = '일월화수목금토';
/* 빈칸을 지운 글. 숫자와 숫자 사이에 빈칸이 있으면 따로 적으신 두 숫자라, 하나로 붙여 읽지 않게 빈 글을 준다 */
const tight = text => { const t = String(text ?? '').trim(); return /\d\s+\d/.test(t) ? '' : t.replace(/\s/g, ''); };
export function minsOf(text) {
  const t = tight(text), a = /^(\d{1,3}(?:\.\d{1,2})?)(?:시간)?$/.exec(t), b = /^(?:(\d{1,3})시간)?(\d{1,4})분$/.exec(t), c = /^(\d{1,3})(?::([0-5]\d)|시간반)$/.exec(t);
  return a ? Math.round(Number(a[1]) * 60) : b ? Number(b[1] || 0) * 60 + Number(b[2]) : c ? Number(c[1]) * 60 + Number(c[2] ?? 30) : null;
}
/* 금액 하나만 받는다. 「10,000원 5,000원」이나 「10000 5000」을 붙여 읽지 않는다 */
export function wonOf(text) {
  const m = /^₩?(\d{1,9}|\d{1,3}(?:,\d{3}){1,2})(만)?원?$/.exec(tight(text)), n = m && Number(m[1].replace(/,/g, '')) * (m[2] ? 10000 : 1);
  return m && n < 1e9 ? n : null;
}
export function daysOf(text) {
  const out = new Set(), rest = String(text ?? '').replace(/요일|[\s,./]/g, '').replace(/평일/g, '월~금').replace(/주말/g, '토일').replace(/매일/g, '월~일')
    .replace(/([일월화수목금토])[~\-]([일월화수목금토])/g, (_, a, b) => { for (let i = WEEK.indexOf(a); ; i = (i + 1) % 7) { out.add(i); if (i === WEEK.indexOf(b)) return ''; } });
  for (const c of rest) { const i = WEEK.indexOf(c); if (i < 0) return null; out.add(i); }
  return out.size ? [...out].sort().join('') : null;
}
/* min: 그날의 최저임금. crew: 일하는 분이 다섯 명 이상인가. 그러면 하루 8시간이나 한 주 40시간을 넘는 시간을 1.5배로 친다. 아직 정하지 않으셨으면(null) 네 명까지인 가게로 세고, 다섯 명 이상일 때 달라지는 금액을 함께 말한다 */
function tellOf(kind, v, min, crew) {
  const month = kind === 'month', pay = wonOf(v[kind]), days = daysOf(month ? v.week : v.days), mins = minsOf(month ? v.whole : v.mins) || 0, week = days ? days.length * mins : 0, juhyu = week >= 900 ? Math.min(480, Math.ceil(week / 5)) : 0;
  if (kind === 'hour') return pay && pay < min ? `최저임금 ${won(min)}보다 낮습니다. ${won(min)}부터 적어 주세요.` : !week ? '' : juhyu ? `한 주에 ${timeKo(week)}이라 주휴수당 ${timeKo(juhyu)}치를 주마다 더합니다.` : `한 주에 ${timeKo(week)}이라 주휴수당은 없습니다. 15시간부터 생깁니다.`;
  if (!pay || month && !week) return '';
  const plain = month ? days.length * Math.min(mins, 480) : 0, past = month ? week - plain + Math.max(0, plain - 2400) : Math.max(0, mins - 480), hours = heavy => Math.round((week + juhyu + (heavy ? past / 2 : 0)) / 60 * 365 / 84) || 209, needOf = heavy => (month ? min * hours(heavy) : Math.ceil(min * (mins + (heavy ? past / 2 : 0)) / 60));
  const need = needOf(crew === true), five = crew === null && needOf(true) > need ? needOf(true) : 0, more = five ? ` 직원이 다섯 명 이상이면 ${won(five)}부터입니다.` : '', each = month ? `한 시간에 ${won(Math.floor(pay / hours(crew === true)))}인 셈` : '';
  if (month) return pay < need ? `${each}이라 최저임금 ${won(min)}보다 낮습니다. 한 달에 ${won(need)}부터입니다.${more}` : pay < five ? `${each}입니다. 직원이 다섯 명 이상이면 한 달에 ${won(five)}부터 드려야 합니다.` : `${each}입니다.`;
  return pay < need ? `최저임금 ${won(min)}으로 세면 하루 ${won(need)}부터입니다.${more}` : pay < five ? `직원이 다섯 명 이상이면 하루 ${won(five)}부터 드려야 합니다.` : pay <= 150000 ? '하루 15만 원까지는 소득세를 떼지 않습니다.' : '하루 15만 원을 넘는 몫에만 소득세를 뗍니다.';
}

/* ── 급여명세서 글 ── */
/* 일한 기간: 「12월 6일 하루」, 「12월 1일부터 12월 9일까지」. 하루 일당이면 며칠인지도 붙인다. today를 주지 않으면 해를 말하지 않는다(명세서는 머리에 이미 적혀 있다) */
const spanKo = (q, today = q.to) => (q.from === q.to ? `${dayIn(q.to, today)} 하루` : `${daysIn(q.from, q.to, today)}${q.n ? ` ${q.n}일` : ''}`);

/* 앞의 급여에서 더 떼었던 보험료 지원금. 지원이 정해진 뒤에 돌려 드린다 */
const backOf = q => (q.back ? q.back.np + q.back.ei : 0), backIn = (q, today) => q.back.list.map(x => monthIn(x.m, today)).join(', ');
/* 근로기준법 제48조 제2항과 시행령 제27조의2가 적으라고 한 것을 모두 넣는다: 이름, 월급날, 드리는 돈의 합, 항목마다의 금액과 계산한 법, 떼는 돈마다의 금액과 합. 보내는 날은 월급날과 다르거나 정해 둔 월급날이 없을 때 적는다. 나라에서 지원받는 보험료는 뺀 금액을 함께 적는다 */
export function slipText(p, date, shop = '') {
  const q = p.slip, cuts = CUTS.filter(([k]) => q.cuts[k]), on = (word, d) => `${word}: ${yearKo(d)} ${dayKo(d)}`;
  return [`${shop ? `${shop} ` : ''}${yearKo(q.month)} ${mon(q.month)} 급여명세서`, `${p.name}님`, `일한 날: ${spanKo(q)}`, ...(q.payday ? [on('월급날', q.payday)] : []), ...(q.payday === date ? [] : [on('보내는 날', date)]), '',
    `드리는 돈 ${won(q.g)}`, ...q.lines.map(x => `${x.name} ${won(x.n)}${x.how ? ` (${x.how})` : ''}`), '',
    ...(cuts.length ? [`떼는 돈 ${won(q.cut)}`, ...cuts.map(([k, name]) => `${name} ${won(q.cuts[k])}${q.help?.[k] ? ` (나라에서 지원하는 ${won(q.help[k])}을 뺀 금액)` : ''}`)] : ['떼는 돈 없음']), ...(q.back ? ['', `돌려 드리는 보험료 ${won(backOf(q))}`, `${backIn(q, q.month + '-28')} 급여에서 더 떼었던 나라의 보험료 지원금입니다.`] : []), '', `보내 드리는 돈 ${won(q.send)}`, ...(q.lack ? [`따로 받을 돈 ${won(q.lack)}`] : []), '고생 많으셨습니다.'].join('\n');
}

/* ── 급여 보내기 ── */
const WHY = { short: '한 주에 15시간보다 적게 일하셔서', join: '달 가운데 들어오신 첫 달이라', brief: '한 달이 안 되게 일하셔서', three: '석 달보다 짧게 일하셔서', told: '직접 끄신 대로' }, NAMES = { np: '국민연금', hi: '건강보험', ei: '고용보험' };
/* 아직 새 값을 모르는 상한이나 하한에 걸린 보험 */
const capsKo = (caps, month) => `${caps.map(k => NAMES[k]).join('과 ')}의 상한과 하한은 ${yearKo(month)} ${mon(month)} 값을 아직 몰라 앞의 값으로 계산했습니다.`;
/* 떼지 않은 보험과 그 까닭, 아직 정해지지 않은 값으로 센 것 */
function whyOf(p, age) {
  const {why = {}, plan, line, turned, old, caps, month, help} = p.slip, names = NAMES, out = help ? [`나라에서 보험료를 지원받으셔서 ${won(help.np + help.ei)}을 덜 뗍니다.`] : [], plans = [plan && '요율 1%', line && '한 달 80만 원 기준'].filter(Boolean);
  for (const [k, text] of [...Object.entries(WHY), ['age', age === 'late' ? '65세가 되신 뒤에 들어오셔서' : '60세가 넘으셔서']]) { const l = Object.keys(names).filter(x => why[x] === k).map(x => names[x]); if (l.length) out.push(`${text} ${l.join('과 ')}은 떼지 않습니다.`); }
  if (old) out.push(`${yearKo(month)} 보험료율과 최저임금은 아직 몰라 앞의 값으로 계산했습니다.`); else if (plans.length) out.push(`${yearKo(month)} 고용보험은 아직 예고된 값인 ${plans.join('와 ')}${line ? '으로' : '로'} 계산했습니다.`);
  if (caps && !old) out.push(capsKo(caps, month));
  if (turned) out.push('일하신 지 석 달이 되어 이달부터 고용보험을 뗍니다. 앞의 달 보험료가 함께 고지될 수 있습니다.');
  return out.join(' ');
}
/* 보내는 날로 고르실 날: 일한 달의 1일부터 오늘까지의 모든 날과, 앞에 올 월급날. 늦게 적으셔도 실제로 보내신 날을 고르실 수 있다. 그만두신 분의 기한은 월급날이 아니라 앞날로 고르지 않는다.
   일한 달보다 앞의 날은 이레 안에 통장에서 나간 날만 남긴다(미리 보내실 때) */
function datesOf(today, { day, month, slip, saw, quit }, chosen) {
  const first = month + '-01', all = new Set([today, ...[saw?.date, chosen].filter(d => d && d <= today && d >= shift(first, -7))]), word = d => dayIn(d, today);
  for (let d = first; d < today; d = shift(d, 1)) all.add(d);
  if (day > today && !quit) all.add(day);
  return [...all].sort().reverse().map(value => ({ value, label: value === today ? `오늘, ${word(value)}` : word(value) + (value === slip.payday ? ', 월급날' : '') }));
}
/* 이 급여를 보내는 날(date)과 고르실 날들(dates), 장부에 적을 날(sent).
   월급날을 사흘 넘겼거나 달이 바뀌었으면 월급날에 보내신 것으로 본다. 월급은 제날에 보내시고 앱은 나중에 여시는 분이 많고, 원천세 낼 날이 앞당겨지는 쪽이라 기한을 놓치지 않는다. 월급날 앞에 여셨으면 오늘 보내시는 것으로 본다. 장부와 명세서에 같은 날이 적힌다.
   하루 일당은 보내는 날에 따라 뗄 세금이 달라질 수 있어 본체가 고른 날(on)을 쓴다. 월급날에 맞춰 두셨어도 장부에는 실제로 누르신 날보다 앞날로 적지 않는다 */
function dateOf(s, ui, x, p) {
  const daily = p.kind === 'day', ago = x.gap(p.day, s.today), past = !daily && ago > 0 && (ago > 3 || monthOn(p.day) !== monthOn(s.today)), chosen = daily ? p.on : ui.fields[x.field('date', p.id)], dates = datesOf(s.today, p, chosen), date = [chosen, p.saw?.date || (past ? p.day : s.today), s.today].find(d => dates.some(o => o.value === d));
  return { date, dates, sent: date > s.today ? s.today : date };
}
const weeks = [['', '없음'], ['1', '한 주'], ['2', '두 주'], ['3', '세 주'], ['4', '네 주'], ['5', '다섯 주']].map(([value, label]) => ({ value, label }));

/* 기한이 막 지난 것, 이번에 보낼 것, 한참 지난 것 차례로 선다. 통장에서 이미 나간 것(saw)은 「보냈어요」만 남아, 정말 안 보내신 것보다 늘 뒤다 */
const rankOf = (s, x, p) => { const ago = x.gap(p.day, s.today); return p.saw ? 187.5 : ago > 14 ? 187 : ago > 0 && p.kind !== 'day' ? 36 : 185; };
function payRow(s, ui, x, p, rank) {
  const w = s.parts.wage, q = p.slip, daily = p.kind === 'day', hour = p.kind === 'hour', ago = x.gap(p.day, s.today), staff = w.staff.find(m => m.id === p.who) || {}, own = name => x.field(name, p.id), day = d => dayIn(d, s.today), rows = [], acts = [], { date, dates, sent } = dateOf(s, ui, x, p);
  // none: 떼고 나면 보낼 돈이 없다
  const none = q.g > 0 && !q.send, sentKo = none ? '적어 두기' : date > s.today ? '오늘 보냈어요' : '보냈어요';
  const auto = slipText(p, date, s.kind?.name), textKey = x.field('text', `${p.id}.${x.hash(auto)}`), text = ui.fields[textKey] ?? auto, off = !!p.wrong || !q.g || !!p.wait, done = ui.mem.told?.[p.id] === true || !!p.saw, open = ui.mem.more === p.id;
  const alert = (line, a) => { rows.push({ text: line, ...(a ? { act: a.id } : {}) }); if (a) acts.push(a); }, ask = (label, list) => { acts.push(...list); return { t: 'choice', show: true, label, acts: list.map(a => a.id) }; }, box = (name, label, more = {}) => ({ key: own(name), label, value: p.texts[name], max: 20, ...more });
  if (p.wrong) alert(p.wrong);
  if (p.wait) alert(`${day(p.wait)}까지 일하신 일당을 먼저 보내 주세요. 그 일당까지 더해 뗄 돈을 계산했습니다.`);
  if (!daily && !p.wrong && (!q.g || hour && !q.work)) alert(q.g ? '일한 시간이 0시간입니다. 이번 달에 드릴 것이 따로 없으면 넘기셔도 됩니다.' : '이번 달에 드릴 돈이 없습니다. 일하지 않으신 달이면 넘기셔도 됩니다.', x.inner('off', '이번 달 넘기기', 'do', { do: 'off', id: p.id }));
  if (q.lack) alert(`뗄 돈이 드릴 돈보다 ${won(q.lack)} 많습니다. ${hour ? '일한 시간과 떼는 보험이 맞으면, ' : ''}모자란 금액은 사장님이 먼저 내시고 그분께 따로 받으시면 됩니다.`);
  if (p.low) alert(hour ? `시급 ${won(p.low.now)}은 최저임금 ${won(p.low.min)}보다 낮습니다.` : `한 시간에 ${won(p.low.now)}인 셈이라 최저임금 ${won(p.low.min)}보다 낮습니다.`,
    daily ? x.inner('fix', '일당 고치기', 'open', { ui: 'book', form: 'staff', id: p.id }) : x.inner('fix', `${won(p.low.need)}으로 고치기`, 'do', { do: 'raise', id: p.who, month: p.month, pay: p.low.need }));
  // n: 그 돈에 든 급여의 수. 며칠 치 일당이나 여러 분의 급여를 한 번에 보내신 때다. whole: 떼지 않고 보내신 금액이다
  const outKo = p.saw && (p.saw.n ? `급여 ${p.saw.n}건을 더한 ${won(p.saw.g)}이 한 번에` : `${p.saw.whole ? '세금과 보험료를 떼지 않은 ' : ''}${won(p.saw.g)}이`), mine = p.saw?.n ? '이 급여도 들어 있으면' : '이 급여가 맞으면', press = off ? `위의 것을 먼저 하신 뒤에 「${sentKo}」를` : `「${sentKo}」만`;
  if (p.saw && date === p.saw.date) alert(`${day(p.saw.date)}에 통장에서 ${outKo} 나갔습니다. ${mine} ${press} 눌러 주세요.`);
  else if (p.saw) alert(`통장에서는 ${day(p.saw.date)}에 ${outKo} 나갔는데 보내는 날은 ${day(date)}로 고르셨습니다. ${mine} 날짜를 맞춰 주세요.`, x.inner('same', '통장 날짜로 맞추기', 'do', daily ? { do: 'draft', id: p.id, k: 'date', v: p.saw.date } : { ui: 'same', id: p.id }));
  if (p.quit) alert(`${day(p.quit)}에 ${p.quit > s.today ? '그만두시는' : '그만두신'} 분이라 ${day(p.day)}까지 보내 드려야 합니다.`);
  if (p.settle) alert(`그만두시는 달에는 ${q.to.slice(0, 4) === s.today.slice(0, 4) ? '올해' : yearKo(q.to)} 뗀 소득세를 함께 정산합니다. 솔리오는 정산 금액을 계산하지 않으니 세무사님께 확인해 주세요.`);
  if (p.run) alert(`${monthsIn(p.month, p.run.to, s.today)} ${p.run.n}달은 보낼 금액이 같습니다. 모두 월급날에 보내셨으면 한 번에 적으셔도 됩니다.`, x.inner('all', `${p.run.n}달 모두 보냈어요`, 'do', { do: 'sentAll', id: p.who, to: p.run.to }));
  else if (p.left) alert(`이 달을 적으시면 다음 달 급여가 이어서 나옵니다. ${p.left}달 남았습니다.`);
  if (hour && q.red && !p.wrong && !p.texts.work && !p.texts.holi) alert(w.crew === false ? '노동절은 쉬신 것으로 보고 하루치를 넣었습니다. 그날 일하셨으면 그 시간까지 더해 일한 시간을 적어 주세요.' : `빨간 날 ${q.red}일은 쉬신 것으로 보고 하루치${q.red > 1 ? '씩' : '를'} 넣었습니다. 그날 일하셨으면 「이번 달에만 달라진 것 적기」에 그 시간을 적어 주세요.`);
  const fill = q.lines.find(l => l.k === 'fill'); if (fill) alert(`달을 다 채우지 않은 급여를 날수로 나누면 최저임금보다 적어져서, 모자란 ${won(fill.n)}을 더했습니다.`);
  if (q.evened) alert('주 가운데 들어오신 분이라 첫 주에는 주휴수당이 없었습니다. 들어오신 날부터 이레씩 세면 한 번이 모자라 이달에 더했습니다.');
  if (hour && q.weeks && !q.work) alert('앞달 마지막 주를 다 채우신 것으로 보아 그 주의 주휴수당이 이달 급여에 들어 있습니다.');
  else if (p.short && q.most) alert('약속한 시간보다 적습니다. 빠진 날이 있던 주는 주휴수당을 드리지 않으셔도 됩니다.');
  if (q.rough && q.over && !p.wrong) alert(`약속보다 적게 일하신 달이라, 하루 8시간이나 한 주 40시간을 넘긴 시간을 ${timeKo(q.over)}으로 어림했습니다. 정확한 시간을 아시면 「이번 달에만 달라진 것 적기」에 적어 주세요.`);
  const edge = q.edge && daysIn(q.edge.from, q.edge.to, s.today), cutWeek = () => ask(`${edge} 빠진 날이 있었나요`, [['edgeyes', '있었어요', true], ['edgeno', '없었어요', false]].map(([id, label, on]) => x.inner(id, label, 'do', { do: 'edge', id: p.id, on }, { on: q.edge.told === (on ? 'cut' : 'full') })));
  if (p.asks.includes('edge')) alert(`앞달에 약속보다 적게 일하셔서 여쭙니다. ${edge}는 두 달에 걸친 한 주라, 이때 빠진 날이 있었으면 이달 주휴수당이 한 번 줄어듭니다. 정하시기 전에는 다 나오신 것으로 계산합니다.`);
  if (q.back) alert(`${backIn(q, s.today)} 급여에서 더 떼었던 보험료 지원금 ${won(backOf(q))}을 ${none ? '그분께 받으실 돈에서 뺐습니다' : '함께 보냅니다'}.`);
  if (p.applied) alert('보험료 지원을 신청해 두셨습니다. 정해지기 전에는 다 떼는 것으로 계산합니다.');
  if (q.lost) { const names = q.lost.map(k => NAMES[k]).join('과 '); alert(`보험료 지원금은 다음 달 보험료에서 빼 주는데, 다음 달에는 ${names}을 낼 직원이 없습니다. 그래서 이번 ${names}은 지원 없이 다 떼는 것으로 계산했습니다.`); }
  if (p.alone) alert('부양가족을 모르니 본인 한 분으로 보고 세금이 더 나오는 쪽으로 계산했습니다.', x.inner('family', '가족 수 적기', 'open', { ui: 'book', form: 'staff', id: p.who }));
  // 다섯 명 이상인 가게에서 한 주 15시간 이상 일하는 시급은 쉬신 빨간 날에도 하루치를 받는다. 그때그때 정하는 날은 날짜표에 없어 그렇다고 말한다
  const paidRed = hour && w.crew !== false && p.week >= 900;
  if (p.asks.includes('crew')) alert(p.maybe ? `직원이 다섯 명 이상이면 ${daily ? '하루 8시간' : '하루 8시간이나 한 주 40시간'}을 넘긴 시간에 절반을 더 드려야 해서, 이 금액이 최저임금보다 낮을 수 있습니다.` : `직원이 다섯 명 이상이면 ${paidRed && q.red ? '빨간 날은 쉬셔도 하루치를 드리고, ' : ''}밤, 휴일, 더 일한 시간에 절반 이상을 더 드려야 합니다. 정하시기 전에는 더 드리는 쪽으로 계산합니다.`);
  const gray = (q.gray || []).map(k => NAMES[k]).join('과 ');
  if (gray) alert(`한 주에 ${timeKo(p.week)}이면 한 달로는 60시간이 넘어, ${gray}에 들어야 하는지가 공단마다 갈릴 수 있습니다. 정하시기 전에는 떼는 쪽으로 계산합니다.`);
  const both = ['np', 'hi'].filter(k => k in p.cover).map(k => NAMES[k]).join('과 ');
  if (p.asks.includes('long')) alert(daily ? `이번 달에 ${p.many}일 일하셨습니다. 한 달 이상 이어서 오시는 분이면 ${both}도 뗍니다. 정하시기 전에는 떼는 쪽으로 계산합니다.`
    : q.byDay ? '석 달보다 짧게 일하시는 분이면 소득세를 하루 일당처럼 셉니다. 정하시기 전에는 세금과 고용보험이 더 나오는 쪽으로 계산합니다.' : '석 달 이상 일하시면 시간이 짧아도 고용보험을 뗍니다. 정하시기 전에는 떼는 쪽으로 계산합니다.');
  if (p.brief) alert('석 달보다 짧게 일하시는 분의 시급은 세법에서 하루 일당과 같게 봅니다. 하루 15만 원까지는 소득세가 없고 지급명세서도 일당의 것으로 냅니다. 여기서는 세금이 더 나오는 쪽으로 계산했으니, 그렇게 맞추시려면 하루 일당으로 적어 주세요.');
  if (p.late) alert(`이번 달 일당을 모두 더하면 ${p.late.map(k => NAMES[k]).join('과 ')}을 떼야 해서, 앞에 보낸 일당의 몫까지 함께 뗍니다.`);
  if (q.regular) alert('처음 일하신 날부터 석 달을 채우셔서, 하루 15만 원을 빼지 않고 그달 일당을 더해 월급처럼 세금을 뗍니다. 부양가족은 본인 한 분으로 보았습니다. 계속 오실 분이면 시급이나 월급 직원으로 적으시는 편이 편합니다.');
  if (q.joint) alert('같은 날 보내시는 다른 일당과 더해 세금을 뗐습니다. 한 번에 보내는 돈에서 뗄 세금이 1천 원이 안 될 때만 떼지 않습니다.');
  if (daily && (q.cuts.np || q.cuts.hi) && !p.asks.includes('long')) alert(`${['np', 'hi'].filter(k => q.cuts[k]).map(k => NAMES[k]).join('과 ')}을 떼는 분은 4대보험 누리집에서 가입 신고도 하셔야 합니다.`);
  const may = `${q.to.slice(0, 4)}-05-01`; if (daily && q.from <= may && may <= q.to) alert('5월 1일 노동절에 일하셨으면 하루치를 더 드려야 할 수 있습니다.');
  if (daily && p.n >= 5) alert('한 주에 닷새를 다 채워 일하신 분께는 하루치를 주휴수당으로 더 드려야 할 수 있습니다.');
  // 빠진 주는 약속보다 적게 일하셨을 때 위에서 여쭙고, 시간을 다 채우신 달에는 「달라진 것 적기」 안에 둔다. 적으신 뒤에 열어 두신 칸이 자리를 옮기지 않는다
  const missed = hour && (q.most > 0 || !!p.texts.miss), atTop = missed && (q.gone > 0 || !q.work || !!p.texts.miss && !open), miss = missed ? [{ key: own('miss'), label: '빠진 날이 있던 주', value: p.texts.miss, options: weeks }] : [];
  // 네 명까지인 가게의 시급은 일한 시간 하나로 모두 셈이 된다. 앞에 적어 두신 칸은 지우실 수 있게 그대로 보인다
  const few = k => w.crew === false && !p.texts[k], more = daily ? [] : [...(atTop ? [] : miss), ...(!hour ? [box('over', '더 일한 시간 (쉬는 날은 빼고)', { hint: '0시간' })] : few('over') ? [] : [box('over', '그 가운데 더 일한 시간 (쉬는 날은 빼고)', { hint: '비우시면 저절로 계산' })]), ...(few('night') ? [] : [box('night', '밤 10시부터 아침 6시까지 일한 시간', { hint: '0시간' })]),
    ...(hour && few('holi') ? [] : [box('holi', hour ? '그 가운데 쉬는 날에 일한 시간' : '쉬는 날에 일한 시간', { hint: '이틀이면 8, 6처럼', max: 60 })]), box('more', '더 드릴 돈', { hint: '0', max: 14, num: true, unit: '원' }), ...(hour ? [] : [box('amt', '이번 달 월급', { hint: p.usual.amt, max: 14, num: true, unit: '원' })])];
  const why = whyOf(p, staff.age), line = `${won(q.send)}을 보냅니다.`, name = payName(p, s.today);
  acts.push(x.inner('more', daily ? '떼는 보험 고치기' : '이번 달에만 달라진 것 적기', 'do', { ui: 'more', id: p.id }, { on: open }));
  const blocks = [
    { t: 'fields', id: 'top', fields: [...(hour ? [box('work', '일한 시간', { hint: p.usual.work, side: '비워 두시면 약속한 시간대로' })] : []), { key: own('date'), label: '보내는 날', value: date, options: dates }] },
    atTop ? { t: 'fields', id: 'miss', fields: miss } : null,
    { t: 'table', rows: [...q.lines.map(l => [l.name, won(l.n)]), ...(insOf(q.cuts) ? [['떼는 4대보험료', won(insOf(q.cuts))]] : []), ...(taxOf(q.cuts) ? [['떼는 세금', won(taxOf(q.cuts))]] : []), ...(q.back ? [['돌려 드리는 보험료', won(backOf(q))]] : []), [`${p.name}님께 보낼 돈`, won(q.send), true]] },
    rows.length ? { t: 'alerts', rows } : null, why ? { t: 'say', text: why } : null,
    p.asks.includes('edge') ? cutWeek() : null,
    p.asks.includes('crew') ? ask('사장님을 빼고 일하는 분이 모두 몇 명인가요', [x.inner('few', '네 명까지', 'do', { do: 'crew', on: false }), x.inner('many', '다섯 명부터', 'do', { do: 'crew', on: true })]) : null,
    gray ? ask(`${gray}에 가입하신 분인가요`, [x.inner('in', '가입했어요', 'do', { do: 'enrolled', id: p.who, on: true }), x.inner('out', '가입하지 않았어요', 'do', { do: 'enrolled', id: p.who, on: false })]) : null,
    p.asks.includes('long') ? ask(`${daily ? '한 달 이상 이어서 오시는' : '석 달 이상 일하실'} 분인가요`, [['long', '이상', true], ['brief', '보다 짧게', false]].map(([id, word, on]) => x.inner(id, `${daily ? '한' : '석'} 달${on ? ' ' : ''}${word}`, 'do', { do: 'long', id: daily ? p.id : p.who, on }))) : null,
    { t: 'toggle', act: 'more', small: true },
    open && !daily ? { t: 'fields', id: 'more', fields: more } : null,
    open && paidRed ? { t: 'say', text: '선거일과 나라에서 그때그때 정하는 임시공휴일은 솔리오가 모릅니다. 그날 쉬신 하루치는 「더 드릴 돈」에 적어 주세요.' } : null,
    open && q.edge?.told ? cutWeek() : null,
    open ? ask('이분에게서 떼는 보험', [['np', '국민연금'], ['hi', '건강보험'], ['ei', '고용보험']].filter(([k]) => k in p.cover).map(([k, label]) => x.inner(k, label, 'do', { do: 'cover', id: p.who, k, on: !p.cover[k] }, { on: p.cover[k], disabled: q.why[k] === 'join' || q.why[k] === 'brief' && !daily }))) : null,
    { t: 'fields', id: 'text', one: true, fields: [{ key: textKey, label: '급여명세서', side: '고쳐 쓰셔도 됩니다', value: text, max: 1000, multi: true }] },
  ];
  return x.item('pay-' + p.id, { rank, title: `${name} 보내기`, line: p.saw ? `${day(p.saw.date)}에 통장에서 나갔습니다.` : none ? '떼고 나면 이번에는 보낼 돈이 없습니다.' : ago > 0 && !daily ? `월급날이 지났습니다. ${line}` : hour && !p.texts.work ? `약속한 시간대로면 ${line}` : line, fp: [p.id], head: `${name} 보내기`,
    lead: daily ? `${spanKo(q, s.today)} 일하신 일당입니다.${q.regular ? '' : ' 하루 15만 원까지는 소득세가 없습니다.'}` : `${spanKo(q, s.today)} 일하신 급여입니다. ${hour ? '일한 시간만 적으시면 주휴수당과 떼는 돈까지 계산합니다.' : '달라진 것이 없으면 그대로 보내시면 됩니다.'}`,
    blocks, note: `${q.own > 0 ? `이 급여에 사장님이 따로 내실 보험료는 예상 ${won(q.own)}입니다. ${q.shopPlan && !q.old ? `${yearKo(q.month)} 산재보험 요율은 아직 예고된 값입니다. ` : ''}` : ''}뗀 돈은 낼 때가 되면 오늘 목록에서 알려 드립니다.`,
    acts: [x.act('talk', s.talk ? '복사하고 카카오톡 열기' : '글 복사', 'copy', { ui: 'talk', id: p.id, text }, { go: !done, disabled: off }), x.act('sent', sentKo, 'do', { do: 'sent', id: p.id, date: sent }, { ends: true, go: done, disabled: off }),
      ...(daily ? [x.open('edit', '고치기', { form: 'staff', id: p.id }), x.act('drop', '지우기', 'do', { do: 'drop', id: p.id }, { ends: true })] : [x.act('file', '명세서 파일 만들기', 'do', { do: 'file', id: p.id, date }, { disabled: off }), x.open('edit', '직원 정보 고치기', { form: 'staff', id: p.who })]), ...acts] });
}

/* 월급날이 지났는데 통장에서 나간 것도 보이지 않는 급여 */
const lateOn = s => p => p.kind !== 'day' && p.day < s.today && !p.saw;
/* 한 분의 일당이 여럿 서도 제목으로 가릴 수 있게 일하신 날을 넣는다 */
const payName = (p, today) => (p.kind === 'day' ? `${p.name}님 ${dayIn(p.day, today)}${p.n > 1 ? '까지의' : ''} 일당` : `${p.name}님 ${monthIn(p.month, today)} 급여`);
/* 적으실 것도 여쭐 것도 없는 월급 */
const plainPay = p => p.kind === 'month' && !p.wrong && !p.asks.length && !p.low && !p.quit && !p.slip.back && p.slip.send > 0;
/* 한 번에 적을 월급. 월급날이 된 것부터 보고, 아직 하나도 안 되었으면 가장 앞의 월급날 것이다. 보내는 날은 한 분씩 열었을 때와 같고, 날이 서로 다르면 같은 날인 분이 가장 많은 것부터다 */
function eachOf(s, ui, x) {
  const plain = s.parts.wage.pays.filter(plainPay), come = plain.filter(p => p.day <= s.today), by = new Map();
  for (const p of come.length ? come : plain.filter(p => p.day === plain[0].day)) { const { sent } = dateOf(s, ui, x, p); by.set(sent, [...(by.get(sent) || []), p]); }
  const [date, list] = [...by].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))[0] || ['', []]; return { date, list: list.length > 1 ? list : [] };
}
/* 보낼 급여가 다섯을 넘으면 급한 넷과 급여 판에서 고르신 것만 세운다. 나머지가 하나뿐이면 접지 않는다.
   한 분의 그달 일당은 가장 급한 것의 자리에 일하신 차례로 함께 서고, 넷은 지금 보내실 것, 통장에서 이미 나간 것, 앞의 일당을 기다리는 것(wait) 차례로 고른다 */
function payRows(s, ui, x, pays) {
  const own = p => (p.kind === 'day' ? `${p.who} ${p.month}` : p.id), first = new Map(); for (const p of pays) first.set(own(p), Math.min(rankOf(s, x, p), first.get(own(p)) ?? 999));
  const all = pays.map((p, i) => ({ p, rank: first.get(own(p)) + i / 1000 })).sort((a, b) => a.rank - b.rank), turn = ({ p }) => (p.wait ? 2 : p.saw ? 1 : 0), four = [...all].sort((a, b) => turn(a) - turn(b)).slice(0, 4), top = all.filter(v => four.includes(v) || v.p.id === ui.mem.pick), rest = all.filter(v => !top.includes(v)), few = all.length < 6 || rest.length < 2;
  return [...(few ? all : top).map(({ p, rank }) => payRow(s, ui, x, p, rank)), ...(few ? [] : [restRow(s, x, rest.map(v => v.p), rest[0].rank, new Set(top.map(v => v.p.who)), eachOf(s, ui, x).list.length > 1)])];
}
function restRow(s, x, list, rank, shown, each) {
  // 위에 선 분의 것이 섞였거나 한 분이 여러 번이면 사람 수로 세지 않는다
  const who = new Set(list.map(p => p.who)), what = who.size === list.length && ![...who].some(id => shown.has(id)) ? `${list.length}명 급여` : `급여 ${list.length}건`, more = list.length - 10, out = list.every(p => p.saw), whole = out && !list.some(p => p.saw.n), sent = p => (whole ? p.saw.g : p.slip.send), cell = p => [payName(p, s.today), p.saw && !whole ? '이미 나감' : won(sent(p))], last = list.slice(10), total = l => won(addUp(whole ? l : l.filter(p => !p.saw), sent));
  return x.item('pay-rest', { rank, title: `그 밖에 ${what} 보내기`, line: out ? `모두 ${whole ? total(list) + '이 ' : ''}통장에서 나갔습니다.` : `${list.some(lateOn(s)) ? '월급날 지난 것까지' : '모두'} ${total(list)}입니다.`, fp: list.map(p => p.id),
    lead: `${out ? `통장에서 이미 나갔습니다. 급여 판에서 「보냈어요」만 눌러 주시면 됩니다.` : '급여 판에서 한 분씩 열어 보내시면 됩니다.'}${each ? ' 달라진 것이 없는 월급은 거기서 한 번에 보냈다고 적으실 수도 있습니다.' : ''}`, blocks: [{ t: 'table', rows: [...list.slice(0, 10).map(cell), ...(more > 0 ? [[`그 뒤로 ${more}건`, last.every(p => p.saw) && !whole ? '이미 나감' : total(last)]] : [])] }], acts: [x.open('page', '급여 판 열기', { page: true }, { go: true, quiet: false })] });
}

/* ── 낼 것 ── */
const wonOr = n => (n ? won(n) : '없음'), insName = list => (list.some(t => t.rows.some(([k, a, b]) => (k === 'np' || k === 'hi') && a + b)) ? '4대보험료' : '고용보험료와 산재보험료');
/* 지원받을 수 있는 분이 있는데 아직 켜지 않으셨으면, 이미 받고 계신지를 고지서에서 보시게 한다. 지원금은 그 앞달의 몫이라 앞달에 다니신 분이 있을 때만 말하고, 지원금을 뺀 고지서(less)에서는 말하지 않는다 */
const mayHelp = (p, m) => p.small && !p.aided && monthOn(p.start) <= m && !(p.end && monthOn(p.end) < m), billKo = (s, list) => `고지서에 적힌 금액이 맞습니다. 여기에는 사장님 본인의 보험료가 들어 있지 않습니다.${!list.some(t => t.less) && list.some(t => s.parts.wage.staff.some(p => mayHelp(p, lastMonth(t.month)))) ? ' 고지서에 「두루누리지원금」이 적혀 있으면 직원 정보에서 보험료 지원을 그 앞달 보험료부터 받는 중으로 바꿔 주세요.' : ''}`, GUESS = '보냈다고 적지 않으신 급여는 약속한 금액대로 계산했습니다.';
function insRow(s, x, t) {
  const late = s.today > t.due, all = t.staff + t.shop, rows = [], name = insName([t]);
  if (t.was) rows.push({ text: `앞서 ${won(t.was)}을 냈다고 적으셨는데, 그 뒤에 적으신 급여가 더해져 예상 금액이 늘었습니다. 고지서를 보시고 「냈어요」를 한 번 더 눌러 주세요.` });
  if (t.unseen) rows.push({ text: '넣어 주신 통장 자료에는 이 보험료가 나간 것이 보이지 않습니다. 다른 통장이나 카드로 내셨으면 「냈어요」만 눌러 주세요.' });
  // 지원금은 그달 보험료를 기한 안에 모두 낸 다음 달의 고지서에서 빠진다
  if (t.less) rows.push({ text: `앞달 몫으로 지원받는 ${won(t.less)}을 뺀 금액입니다. 고지서에 「두루누리지원금」이 없으면 직원 정보에서 보험료 지원을 「받지 않음」으로 바꿔 주세요.` });
  if (t.help) rows.push({ text: late ? '기한 안에 내지 못하셨으면 이 달의 보험료 지원금은 받지 못하실 수 있습니다.' : `이번 보험료를 기한 안에 모두 내셔야 다음 고지서에서${t.less ? '도' : ''} 지원금이 빠집니다.` });
  if (t.guess) rows.push({ text: GUESS });
  if (t.old) rows.push({ text: `${yearKo(t.month)} 보험료율은 아직 몰라 앞의 값으로 계산했습니다.` }); else { if (t.plan) rows.push({ text: `${yearKo(t.month)} 고용보험과 산재보험의 요율은 아직 예고된 값으로 계산했습니다.` }); if (t.caps) rows.push({ text: capsKo(t.caps, t.month) }); }
  return x.item(late ? 'ins-late' : 'ins-' + t.month, { rank: late ? 36 : 185, title: `${monthIn(t.month, s.today)} ${name} 내기`, line: late ? `${dayIn(t.due, s.today)} 기한이 지났습니다.` : `예상 ${won(all)}입니다. ${dayKo(t.due)}까지입니다.`, fp: [t.month],
    lead: `직원 급여에서 떼어 둔 ${won(t.staff)}에 사장님 몫 ${won(t.shop)}을 더해 냅니다. ${late ? '기한이 지났으니 오늘 내시는 편이 낫습니다.' : `${dayKo(t.due)}까지 냅니다.`}`,
    blocks: [{ t: 'cells', title: '보험마다 나눈 예상 금액', side: '', cols: ['보험', '직원 몫', '사장님 몫'], rows: [...t.rows.filter(([, a, b]) => a + b).map(([k, a, b]) => ({ name: INS[k], x: wonOr(a), y: wonOr(b) })), { name: '더한 금액', x: wonOr(t.staff), y: wonOr(t.shop), sum: true }] }, rows.length ? { t: 'alerts', rows } : null],
    note: billKo(s, [t]) + ' 자동이체로 내셨으면 「냈어요」만 눌러 주세요.',
    acts: [x.act('levy', '고지서 보고 내기', 'open', { do: 'levy' }, { go: true }), x.act('insured', '냈어요', 'do', { do: 'insured', month: t.month }, { ends: true })] });
}
/* 기한이 지난 보험료가 두 달 치 이상이면 한 줄로 접어 여쭙는다. 자동이체로 내시는 분이 많아 대부분 이미 낸 돈이다. 한 달 치면 위의 줄이 같은 자리에 선다 */
function insLate(s, ui, x, list) {
  const { acts, put, turned } = pager(ui, x), all = t => t.staff + t.shop, unseen = list.filter(t => t.unseen), rows = [], name = insName(list);
  if (unseen.length) rows.push({ text: `넣어 주신 통장 자료에는 ${unseen.length === list.length ? '이' : unseen.length > 3 ? monthsKo(unseen.length) : unseen.map(t => monthIn(t.month, s.today)).join(', ')} 보험료가 나간 것이 보이지 않습니다. 다른 통장이나 카드로 내셨으면 「냈어요」를 눌러 주세요.` });
  if (list.some(t => t.less)) rows.push({ text: `나라에서 지원받는 ${won(addUp(list, t => t.less || 0))}을 뺀 금액입니다. 고지서에 「두루누리지원금」이 없으면 직원 정보에서 보험료 지원을 「받지 않음」으로 바꿔 주세요.` });
  if (list.some(t => t.help)) rows.push({ text: '기한 안에 내지 못하신 달의 보험료 지원금은 받지 못하실 수 있습니다.' });
  if (list.some(t => t.guess)) rows.push({ text: GUESS });
  if (list.some(t => t.old || t.plan || t.caps)) rows.push({ text: '아직 정해지지 않은 요율이나 기준으로 계산한 달이 있어 고지서와 다를 수 있습니다.' });
  const months = turned('late', list, (t, i) => ({ name: monthIn(t.month, s.today), line: (t.was ? `앞서 냈다고 적으신 ${won(t.was)}보다 늘었습니다` : `${dayIn(t.due, s.today)}까지`) + (t.less ? `, 지원금 ${won(t.less)} 뺌` : ''), text: `예상 ${won(all(t))}`, acts: [put('paid' + i, '냈어요', 'do', { do: 'insured', month: t.month })] }), '달 치');
  return x.item('ins-late', { rank: 36, title: `${name} ${monthsKo(list.length)}, 내셨나요`, line: `기한이 지난 것을 더하면 예상 ${won(addUp(list, all))}입니다.`, fp: list.map(t => t.month),
    lead: '기한이 지났는데 냈다고 적지 않으신 달입니다. 자동이체로 나갔거나 이미 내셨으면 「모두 냈어요」만 눌러 주세요.', blocks: [{ t: 'list', title: '달마다 낼 돈', side: '직원 몫과 사장님 몫', rows: months }, rows.length ? { t: 'alerts', rows } : null], note: billKo(s, list),
    acts: [x.act('levy', '고지서 보고 내기', 'open', { do: 'levy' }, { go: unseen.length > 0 }), x.act('insuredAll', '모두 냈어요', 'do', { do: 'insuredAll', to: list.at(-1).month }, { ends: true, go: !unseen.length }), ...acts] });
}
/* 지급명세서와 근로내용 확인신고서. work: 근로복지공단에 내는 확인신고서, gone: 내셨다고 적으신 급여를 모두 거두셨다, wait: 해를 넘겨 아직 안 보낸 급여의 수 */
const spanOfPaper = (t, today) => (t.from === t.to ? monthIn(t.to, today) : monthIn(t.to, today).replace(/\d+월$/, t.to.endsWith('-06') ? '상반기' : '하반기')), paperName = (t, today) => `${spanOfPaper(t, today)} ${t.work ? '근로내용 확인신고서' : t.daily ? '일당 지급명세서' : '간이지급명세서'}`, paperId = t => 'doc-' + t.key.replace(':', '-');
function paperRow(s, x, t) {
  const late = s.today > t.due, span = spanOfPaper(t, s.today), name = paperName(t, s.today), [word, eun, eul] = t.daily ? ['일당', '은', '을'] : ['급여', '는', '를'], spanOf = r => (r.from === r.to ? monthIn(r.from, s.today) : monthsIn(r.from, r.to, s.today));
  const site = t.work ? '토탈서비스' : '홈택스', by = late ? '기한이 지났으니 오늘 내시는 편이 낫습니다.' : `${dayKo(t.due)}까지 냅니다.`, rows = [];
  if (t.again && !t.gone) rows.push({ text: `내셨다고 적으신 뒤에 이름이나 금액이 바뀌었습니다. ${site}에서 고쳐서 다시 내 주세요.` });
  if (t.wait) rows.push({ text: `아직 보내지 않으신 ${word} ${t.wait}번도 12월에 드린 것으로 적었습니다. 해를 넘긴 ${word}${eun} 그렇게 적게 되어 있습니다.` });
  if (t.work) rows.push({ text: `이 신고서의 국세청 칸까지 적어 내시면 ${span} 일당 지급명세서는 따로 내지 않으셔도 됩니다.` }); else if (t.daily && !t.gone) rows.push({ text: '근로내용 확인신고서에서 국세청 칸까지 적어 내셨으면 이 명세서는 내지 않으셔도 됩니다. 그러셨으면 「냈어요」만 눌러 주세요.' }); else if (!t.gone) rows.push({ text: '솔리오에 적으신 급여만 들어 있습니다. 그 밖에 드린 급여가 있으면 더해서 내 주세요.' });
  const open = t.work ? x.act('comwel', '토탈서비스 열기', 'open', { do: 'comwel' }, { go: true }) : x.hometax('홈택스 열기', { go: true }), filed = (id, label, more = {}) => x.act(id, label, 'do', { do: 'filed', id: t.key, ...more }, { ends: true }), fp = [t.key, t.sum, x.hash(JSON.stringify(t.rows))];
  if (t.gone) return x.item(paperId(t), { rank: 185, title: `${name} 고치기`, line: `냈다고 적으신 ${word}${eul} 모두 거두셨습니다.`, fp,
    lead: `앞서 냈다고 적으신 ${word}${eul} 모두 거두셔서, 이미 내신 ${name}와 솔리오가 다릅니다. ${site}에서 고쳐 주세요.`, blocks: [{ t: 'say', text: '내신 적이 없거나 이미 고치셨으면 「고쳤어요」만 눌러 주세요.' }], acts: [open, filed('filed', '고쳤어요')] });
  return x.item(paperId(t), { rank: late ? 36 : 185, title: `${name} 내기`, line: late ? `${dayIn(t.due, s.today)} 기한이 지났습니다.` : `${t.n}명${t.work ? '의 일당' : '에게 드린'} ${won(t.sum)}, ${dayKo(t.due)}까지입니다.`, fp,
    lead: `${t.work ? '일당으로 일하신 분은 다음 달 15일까지 근로복지공단에 알립니다. 고용산재보험 토탈서비스의 근로내용 확인신고서에' : '홈택스의 지급명세서 화면에'} 아래 표를 옮겨 적으시면 됩니다. ${by}`,
    blocks: [{ t: 'sheet', label: name, head: t.daily ? ['이름', '일한 달', '일한 날', '마지막 날', '지급액', '소득세', '지방소득세'] : ['이름', '드린 달', '일한 달', '지급액', '소득세', '지방소득세'], rows: t.rows.map(r => [r.name, ...(t.daily ? [] : [monthIn(r.paid, s.today)]), spanOf(r), ...(t.daily ? [`${r.days}일`, dayIn(r.last, s.today)] : []), num(r.pay), num(r.a), num(r.b)]) }, rows.length ? { t: 'alerts', rows } : null],
    note: t.work ? '며칠에 일하셨는지와 주민등록번호는 솔리오에 적지 않으니 토탈서비스에서 직접 적어 주세요.' : `${t.daily ? '' : '지급액에는 세금 없는 식대를 뺐습니다. '}주민등록번호는 솔리오에 적지 않으니 홈택스에서 직접 적어 주세요.`,
    acts: [open, ...(t.work ? [filed('both', '국세청 칸까지 냈어요', { tax: true }), filed('filed', '근로내용만 냈어요')] : [filed('filed', '냈어요')])] });
}

/* 기한이 지난 서류가 둘 이상이면 한 줄로 접어 여쭙는다. 세무사님이 대신 내시는 가게가 많다. 옮겨 적을 표는 한 장씩 열어 본다. 내신 뒤에 바뀌어 고쳐 내실 것은 접지 않는다 */
function paperLate(s, ui, x, list) {
  const { acts, put, turned } = pager(ui, x), names = [...new Set(list.map(t => (t.work ? '근로내용 확인신고서' : '지급명세서')))].sort().reverse();
  const rows = turned('docs', list, (t, i) => ({ name: paperName(t, s.today), line: `${dayIn(t.due, s.today)}까지`, text: won(t.sum), acts: [put('open' + i, '열기', 'do', { ui: 'pick', id: t.key, row: paperId(t) })] }), '장');
  return x.item('doc-late', { rank: 36, title: `${names.join('와 ')} ${list.length}장, 내셨나요`, line: '기한이 지났는데 냈다고 적지 않으셨습니다.', fp: list.map(t => t.key), lead: '세무사님이 내셨거나 이미 내셨으면 「모두 냈어요」만 눌러 주세요. 아직이면 한 장씩 열어 표를 옮겨 적으시면 됩니다.',
    blocks: [{ t: 'list', title: '기한이 지난 서류', side: '드린 돈', rows }], acts: [x.act('filedAll', '모두 냈어요', 'do', { do: 'filedAll', list: list.map(t => t.key) }, { ends: true }), ...acts] });
}

/* ── 미리 알려 드리는 것 ── */
const KIND = { month: '월급', hour: '시급' };
/* 직원 수를 모르면 다섯 명 이상인 가게의 금액으로 맞춘다. 그래서 금액이 달라지는 분이 있으면 그 자리에서 몇 명인지 여쭙는다 */
function riseRow(s, x, t) {
  const soon = t.month > monthOn(s.today), sized = t.list.some(p => p.sized), names = namesKo(t.list), acts = sized ? [x.inner('few', '네 명까지', 'do', { do: 'crew', on: false }), x.inner('many', '다섯 명부터', 'do', { do: 'crew', on: true })] : [];
  return x.item('rise-' + t.month, { rank: 187, title: soon ? `${mon(t.month)}부터 최저임금 ${won(t.hour)}에 맞추기` : `최저임금 ${won(t.hour)}에 맞추기`, line: `${names.length > 16 ? `직원 ${t.list.length}명` : names}의 급여가 모자랍니다.`, fp: [t.month, soon, ...t.list.map(p => p.id)],
    lead: `${yearKo(t.month)}에는 한 시간에 ${won(t.hour)}부터 드려야 합니다.${soon ? ' 그 전에 일한 급여는 지금 금액 그대로 계산합니다.' : ''}`,
    blocks: [{ t: 'table', rows: t.list.map(p => [`${p.name}님`, `${KIND[p.kind]} ${won(p.now)}에서 ${won(p.need)}으로`]) }, ...(sized ? [{ t: 'alerts', rows: [{ text: '직원이 다섯 명 이상이면 하루 8시간이나 한 주 40시간을 넘긴 시간에 절반을 더 드려야 해서, 그 금액으로 맞춰 두었습니다. 네 명까지면 더 적습니다.' }] }, { t: 'choice', show: true, label: '사장님을 빼고 일하는 분이 모두 몇 명인가요', acts: acts.map(a => a.id) }] : [])], note: '맞춘 금액보다 더 드리실 분은 장부의 급여에서 고쳐 적으시면 됩니다.',
    acts: [x.act('rise', `${mon(t.month)} 급여부터 맞추기`, 'do', { do: 'rise', month: t.month }, { go: true, ends: true }), x.open('page', '급여 보기', { page: true }), x.later(), ...acts] });
}
/* 한 해가 되는 분. 가게를 열 때 함께 뽑으신 분들은 같은 날 한 해가 되어, 둘부터는 한 줄로 모은다 */
const yearRow = (s, x, list, p = list[0], one = list.length < 2, past = list.every(p => p.day <= s.today)) => x.item(one ? 'year-' + p.id : 'year-all', { band: 'week', rank: 188, title: one ? titled(p.name, past ? '님이 일한 지 1년이 되었습니다' : `님이 ${dayKo(p.day)}이면 일한 지 1년입니다`) : `직원 ${list.length}명이 일한 지 1년이 ${past ? '되었습니다' : '됩니다'}`, line: past ? '이제 그만두실 때 퇴직금을 드려야 합니다.' : one ? '이날부터 퇴직금이 생깁니다.' : '1년이 되는 날부터 퇴직금이 생깁니다.', fp: list.map(p => p.id), head: one ? `${p.name}님이 일한 지 1년` : `직원 ${list.length}명이 일한 지 1년`,
  lead: `한 주에 15시간 이상 일하신 분은 1년을 채우면 퇴직금이 생깁니다. ${past ? '이제' : one ? `${dayKo(p.day)}부터` : '그날부터'} 그만두시면 14일 안에 드려야 합니다.`, blocks: [one ? null : { t: 'table', rows: list.map(p => [`${p.name}님`, dayKo(p.day)]) }, { t: 'say', text: '한 해에 한 달 치 급여쯤입니다. 달마다 조금씩 떼어 두시면 한꺼번에 나가지 않습니다.' }], note: '솔리오는 퇴직금을 계산하지 않습니다. 정확한 금액은 고용노동부 누리집의 퇴직금 계산기에서 보실 수 있습니다.', acts: [x.act('known', '확인했어요', 'do', { do: 'known', list: list.map(p => 'year.' + p.id) }, { go: true, ends: true })] });
const hintRow = (s, x, t) => x.item('hint', { band: 'week', rank: 189, title: '직원 급여 계산 맡기기', line: `${dayKo(t.date)}에 나간 ${won(t.g)}이 급여로 보입니다.`, fp: ['hint'], head: '직원 급여 계산 맡기기', lead: '직원을 처음 한 번만 적어 두시면, 월급날마다 주휴수당과 4대보험료를 계산하고 급여명세서까지 준비합니다.',
  blocks: [{ t: 'table', rows: [[t.name || '이름 없는 출금', won(t.g)]] }], note: '주민등록번호는 묻지 않습니다. 적으신 것은 이 컴퓨터 안에만 있습니다.', acts: [x.open('add', '직원 적기', { form: 'staff' }, { go: true, quiet: false }), x.later('괜찮아요')] });

function rows(s, ui, x) {
  const w = s.parts?.wage; if (!w) return [];
  // 기한이 지난 것이 둘 이상이면 접은 한 줄로 바꾼다
  const dues = w.insured.filter(t => t.now), late = dues.filter(t => s.today > t.due), papers = w.papers.filter(t => t.now), old = papers.filter(t => s.today > t.due && !t.again && !t.gone && t.key !== ui.mem.pick), fold = (list, make) => (list.length > 1 ? [make(s, ui, x, list)] : []);
  return [...payRows(s, ui, x, w.pays), ...fold(late, insLate), ...dues.filter(t => late.length < 2 || !late.includes(t)).map(t => insRow(s, x, t)), ...fold(old, paperLate), ...papers.filter(t => old.length < 2 || !old.includes(t)).map(t => paperRow(s, x, t)), ...reportRows(s, x), ...(w.rise ? [riseRow(s, x, w.rise)] : []), ...(w.years.length ? [yearRow(s, x, w.years)] : []), ...(w.hint ? [hintRow(s, x, w.hint)] : [])];
}

/* ── 장부의 급여 판 ── */
const paydayKo = p => (p.payday > 30 ? '매달 말일' : `매달 ${p.payday}일`);
/* 보낼 급여의 형편 */
const stateOf = (p, today) => (p.saw ? `${dayIn(p.saw.date, today)}에 통장에서 나갔습니다.` : plainPay(p) ? '그대로 보내시면 됩니다.' : p.quit ? '그만두신 분입니다.' : p.wrong || p.low || p.asks.length || p.wait || !p.slip.send ? '확인하실 것이 있습니다.' : p.kind === 'hour' ? (p.texts.work ? '적으신 시간으로 계산했습니다.' : '일한 시간을 적어 주세요.') : '');
function page(s, ui, x) {
  const w = s.parts?.wage; if (!w?.staff.length) return null;
  const { acts, put, turned } = pager(ui, x), dues = w.insured.filter(t => !t.paid && t.staff + t.shop && t.due >= s.today).slice(0, 2), guess = dues.filter(t => t.old || t.plan || t.caps), taxes = w.taxes.filter(t => t.a + t.b && t.due >= s.today).slice(0, 2);
  // 달라질 것이 없는 월급은 목록의 첫 줄에서 한 번에 적는다
  const { date, list: each } = eachOf(s, ui, x), bulk = each.length ? [{ name: `월급 ${each.length}명 한 번에`, line: `${namesKo(each)}입니다. 달라진 것이 없으면 ${date === s.today ? '오늘' : `${dayIn(date, s.today)}에`} 보내신 것으로 적습니다.`, text: won(addUp(each, p => p.slip.send)), acts: [put('each', '모두 보냈어요', 'do', { do: 'sentEach', list: each.map(p => ({ id: p.id, date, send: p.slip.send })) })] }] : [];
  const pays = turned('pays', w.pays, (p, i) => ({ name: p.kind === 'day' ? `${p.name}님 일당` : payName(p, s.today), line: [p.kind === 'day' ? `${dayIn(p.day, s.today)}${p.n > 1 ? `까지 ${p.n}일` : '에'} 일하셨습니다.` : p.saw ? '' : p.day < s.today ? `${dayIn(p.day, s.today)} 월급날이 지났습니다.` : `${dayKo(p.day)}이 월급날입니다.`, stateOf(p, s.today)].filter(Boolean).join(' '), text: won(p.slip.send), alert: lateOn(s)(p), acts: [put('pay' + i, '열기', 'do', { ui: 'pick', id: p.id, row: 'pay-' + p.id })] }), '건');
  // 지금 일하시는 분, 그만두신 분, 하루 일당 차례다. 그만두신 분은 보험료 지원을 받는 중이라고 하지 않고, 더 떼신 보험료가 남았으면 그것을 말한다
  const owed = p => w.report?.owed.find(q => q.id === p.id)?.back, aidKo = p => (owed(p) ? `, 돌려 드릴 보험료 ${won(owed(p))}` : p.end && p.end < s.today ? '' : p.helped ? ', 보험료 지원 중' : p.aid && p.aided === undefined ? ', 보험료 지원 신청함' : '');
  const turn = p => (p.kind === 'day' ? 2 : p.end && !p.next ? 1 : 0), people = turned('people', [...w.staff].sort((a, b) => turn(a) - turn(b)), (p, i) => (p.kind === 'day' ? { name: p.name, line: '하루 일당', text: p.sent ? `${p.sent}번 보냄` : '' }
    : { name: p.name, line: `${KIND[p.kind]} ${won(p.pay)}${p.soon ? `(${monthIn(p.soon.on, s.today)}부터 ${p.soon.kind ? `${KIND[p.soon.kind]} ` : ''}${won(p.soon.pay)})` : ''}, ${p.week} ${p.hours}씩, ${paydayKo(p)}${aidKo(p)}`, text: p.end ? `${dayIn(p.end, s.today)}까지` : !p.next ? '' : p.next < s.today ? `${dayIn(p.next, s.today)}부터 밀림` : `다음 ${dayKo(p.next)}`, dim: !!p.end && !p.next, acts: [put('edit' + i, '고치기', 'open', { ui: 'book', form: 'staff', id: p.id }), ...(p.sent ? [] : [put('cut' + i, '지우기', 'do', { do: 'remove', id: p.id })])] }), '명');
  const sent = turned('sent', w.slips, (p, i) => ({ k: dayIn(p.sent, s.today), name: `${p.name}님 ${p.daily ? '일당' : `${monthIn(p.month, s.today)} 급여`}`, line: `${p.cut ? `${won(p.g)}에서 ${won(p.cut)}을 뗐습니다` : '뗀 돈이 없습니다'}${p.back ? `. 보험료 지원금 ${won(p.back)}을 더했습니다` : ''}${p.bank ? '. 통장에서도 확인했습니다' : ''}`, text: won(p.send), acts: [put('file' + i, '명세서', 'do', { do: 'file', id: p.id, date: p.sent }), put('back' + i, '다시 적기', 'do', { do: 'back', id: p.id })] }), '번');
  const skips = turned('skips', w.skips, (p, i) => ({ name: `${p.name}님 ${monthIn(p.month, s.today)}`, line: '', text: '', dim: true, acts: [put('skip' + i, '다시 적기', 'do', { do: 'back', id: p.id })] }), '달');
  return { label: '급여', head: '직원과 급여', lead: '월급날이 다가오면 오늘 목록에 보낼 금액과 급여명세서를 준비해 둡니다.',
    blocks: [pays.length ? { t: 'list', title: '보낼 급여', side: `모두 ${won(addUp(w.pays, p => p.slip.send))}`, rows: [...bulk, ...pays] } : null,
      { t: 'list', title: '직원', side: `${w.staff.length}명`, rows: people },
      dues.length + taxes.length ? { t: 'table', rows: [...taxes.map(t => [`${mon(t.month)}에 보낸 급여에서 뗀 세금`, won(t.a + t.b)]), ...dues.map(t => [`${dayKo(t.due)}까지 낼 ${mon(t.month)} 4대보험료`, `예상 ${won(t.staff + t.shop)}`])] } : null,
      guess.length ? { t: 'say', text: `${guess.map(t => `${yearKo(t.month)} ${mon(t.month)}`).join('과 ')} 보험료에는 아직 정해지지 않은 요율이나 기준이 들어 있어 고지서와 다를 수 있습니다.` } : null,
      sent.length ? { t: 'list', title: '보낸 급여', side: w.slips.length > 23 ? '최근 24번' : `${w.slips.length}번`, rows: sent } : null,
      skips.length ? { t: 'list', title: '일하지 않아 넘긴 달', side: `${w.skips.length}달`, rows: skips } : null,
      { t: 'choice', show: true, label: '사장님을 빼고 일하는 분', acts: [put('few', '네 명까지', 'do', { do: 'crew', on: false }, { on: w.crew === false }), put('many', '다섯 명부터', 'do', { do: 'crew', on: true }, { on: w.crew === true })] }],
    note: `금액은 솔리오가 계산한 예상입니다. 세금과 4대보험은 홈택스와 고지서에 적힌 금액이 맞습니다.${[...w.insured, ...w.withheld, ...w.papers].some(t => t.before) ? ' 직원을 적으시기 전에 기한이 지난 보험료와 세금은 이미 내신 것으로 보았습니다.' : ''}`, acts: [x.open('add', '직원 적기', { form: 'staff' }, { quiet: false }), ...acts] };
}
/* 장부에서 고르신 거래가 급여에서 온 것일 때. 오래전에 보내신 급여도 여기서 명세서를 만들고 거두실 수 있다 */
function told(r, s, x) {
  const id = r.refs[0] || '', ins = id.startsWith('ins.') && (r.g === 0 ? '급여에서 떼어 두신 직원 몫으로 내신 4대보험료입니다.' : '직원 4대보험료 가운데 비용으로 세는 몫입니다.');
  if (!id || ins || id.startsWith('back.')) return { text: ins || '직원 급여에 적으신 것입니다.', acts: [x.open('page', '급여 보기', { page: true })] };
  return { text: '직원 급여에 적으신 것입니다.', acts: [x.act('file', '명세서 파일 만들기', 'do', { do: 'file', id, date: r.date }), x.act('back', '보내지 않은 것으로 고치기', 'do', { do: 'back', id })] };
}

/* ── 직원 적기 ── */
/* 본체가 아직 급여를 주지 않았을 때도 적는 칸은 선다 */
const NONE = { pays: [], staff: [], first: '2026-07', crew: null, min: [] }, isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || ''), wageOf = s => s.parts?.wage || NONE;
/* 그날의 최저임금 */
const minOn = (w, day) => (w.min.filter(m => m.from <= day).at(-1) || w.min[0])?.hour || 0, wonBox = (key, label, hint, value) => ({ key, label, hint, max: 14, num: true, unit: '원', value: value ? num(value) : '' });
/* 그날 보내는 급여가 지난달에 일한 몫인가. 새로 적으실 때는 월급날이 15일까지면 지난달 몫, 그 뒤면 그달 몫을 먼저 세운다. 칸을 둘(early, late)로 나눠, 월급날을 그 사이로 옮기시면 맞는 쪽이 다시 선다. 이미 적으신 분의 칸(lag)은 월급날을 바꾸셔도 고르신 대로다 */
const sideOf = payday => (payday <= 15 ? 'early' : 'late'), lagOf = (v, payday) => (v.lag || v[sideOf(payday)] || (payday <= 15 ? 'last' : 'same')) === 'last';
/* 나라의 보험료 지원을 어느 달 보험료부터 받는지. 지금 적힌 들어온 날(start)의 달부터 이번 달까지, 한 해 안에서 고른다. 그달부터 다 떼고 보낸 급여가 있으면 본체가 다음 급여에 더해 돌려 드린다. 들어온 날을 고치셔도 이미 저장된 달은 목록에 남긴다. 빠지면 칸이 비어 그대로 저장하실 때 지원이 꺼진다. 아직 들어오지 않으신 분처럼 고르실 달이 없으면 칸을 세우지 않는다 */
function aidField(who, start, today) {
  const now = who.aided ? monthOn(who.aid) : '', first = monthOn(start), till = monthOn(today), ago = nextMonth(`${till.slice(0, 4) - 1}${till.slice(4)}`), months = new Set(now ? [now] : []); for (let m = first > ago ? first : ago; m <= till; m = nextMonth(m)) months.add(m);
  return months.size ? { key: 'aided', label: '나라의 보험료 지원 (두루누리)', options: [['', who.aid && who.aided === undefined ? '신청하고 기다리는 중' : '받지 않음'], ...[...months].sort().reverse().map(m => [m, `${monthIn(m, today)}${m === ago && first < ago ? '이나 그 전' : ''} 보험료부터 받는 중`])], value: now } : null;
}
/* 적으시는 금액을 어느 날의 최저임금과 견줄지. 본체가 적을 때 보는 날과 같다(solio-wage.cjs의 staff와 daily): 이번 달과 새 금액을 쓰는 첫 달 가운데 늦은 달이고, 그 전에 그만두셨으면 그만두신 달이다 */
function seenOn(s, v, { day, who }) {
  if (day || (v.kind || who?.kind) === 'day') return v.last || day?.day || s.today;
  const now = monthOn(s.today), payday = Number(v.payday || 10), start = v.start || s.today, end = v.end ?? who?.end ?? '', size = Number(shift(nextMonth(now) + '-01', -1).slice(8)), paid = `${now}-${String(Math.min(payday, size)).padStart(2, '0')}`;
  // 새로 적으시는 분께 그달 몫을 드리는데 이번 달 월급날이 이미 지났으면 다음 달 급여부터 적는다
  const on = who ? v.on || who.open || now : [v.from || (!lagOf(v, payday) && paid < s.today && paid >= start ? nextMonth(now) : now), monthOn(start)].sort().at(-1), late = on > now ? on : now, seen = end && monthOn(end) < late ? monthOn(end) : late;
  return seen === now ? s.today : seen + '-01';
}
/* 고치시는 것이 무엇인가. 새로 적으시면 둘 다 없다 */
const pickOf = (w, id) => ({ day: w.pays.find(p => p.kind === 'day' && p.id === id), who: w.staff.find(p => p.kind !== 'day' && p.id === id) });
const AGES = [['', '60세 전'], ['old', '60세부터'], ['late', '65세를 넘겨 들어온 분']];
function form(s, v, id) {
  const w = wageOf(s), it = pickOf(w, id), { day, who } = it, kind = day ? 'day' : v.kind || who?.kind || 'hour', month = kind === 'month', min = minOn(w, seenOn(s, v, it)), payday = Number(v.payday || who?.payday || 10), name = { key: 'name', label: '이름', hint: '홍길동', max: 40, value: (day || who)?.name || '' };
  const ways = day ? [] : [{ key: 'kind', label: '드리는 방법', options: [['hour', '시급'], ['month', '월급'], ...(who ? [] : [['day', '하루 일당']])], value: kind }], tell = t => tellOf(kind, t, minOn(w, seenOn(s, { ...t, kind }, it)), w.crew);
  if (kind === 'day') return { title: day ? '일당 고치기' : '직원 적기', go: day ? '고치기' : '적기', stop: '취소', lead: '하루나 며칠만 도와주신 분입니다. 적으시면 오늘 목록에 보낼 금액과 명세서가 준비됩니다.', tell,
    fields: [name, ...ways, wonBox('day', '하루 일당', '150,000', day?.pay), { key: 'n', label: '며칠 일하셨나요', hint: '1', max: 4, num: true, unit: '일', value: day ? String(day.n) : '1' }, { key: 'first', label: '처음 일한 날 (이틀 이상이면)', date: true, max: s.today, value: day && day.n > 1 ? day.slip.from : '' }, { key: 'last', label: '마지막으로 일한 날', date: true, max: s.today, value: day?.day || s.today },
      { key: 'mins', label: '하루에 일한 시간 (최저임금과 국민연금 확인용)', hint: '8시간', max: 20, value: day?.mins ? timeKo(day.mins) : '' }, { key: 'age', label: '나이', options: day ? AGES : [['', '60세 전 (앞에 적으신 분이면 그대로)'], ...AGES.slice(1)], value: day ? w.staff.find(p => p.id === day.who)?.age || '' : '' }] };
  // 앞의 달부터 적으실 수 있게 들어온 달부터 이번 달까지를 보인다
  const start = [v.start, who?.start].find(isDay) || '', months = []; for (let m = [w.first, monthOn(start)].sort().at(-1); start && m <= monthOn(s.today); m = nextMonth(m)) months.push([m, `${yearKo(m)} ${mon(m)} 급여부터`]);
  const ahead = nextMonth(who?.open || monthOn(s.today)), left = v.end ?? who?.end ?? '', from = m => `${m.slice(0, 4) === s.today.slice(0, 4) ? '' : `${yearKo(m)} `}${mon(m)} 급여부터`;
  return { title: who ? `${who.name}님 정보 고치기` : '직원 적기', go: who ? '고치기' : '적기', stop: '취소', tell, lead: who ? '금액과 시간을 고치시면 아직 보내지 않은 급여부터 새것으로 계산합니다.' : '처음 한 번만 적으시면 월급날마다 보낼 금액과 급여명세서를 준비합니다. 주민등록번호는 적지 않습니다.',
    fields: [name, ...ways, ...(month ? [wonBox('month', '한 달 월급 (떼기 전)', '2,500,000', who?.kind === 'month' && who.pay), wonBox('meal', '월급에 든 식대', '없으면 비워 두세요', who?.meal)] : [wonBox('hour', '시급', min ? num(min) : '', who?.kind === 'hour' && who.pay)]),
      { key: month ? 'week' : 'days', label: '일하는 요일', hint: month ? '월화수목금' : '토일', max: 30, value: who?.week || (month ? '월화수목금' : '') }, { key: month ? 'whole' : 'mins', label: '하루에 일하는 시간 (쉬는 시간 빼고)', hint: month ? '8시간' : '4시간 30분', max: 20, value: who?.hours || (month ? '8시간' : '') },
      { key: 'start', label: '들어온 날', date: true, min: '1970-01-01', max: shift(s.today, 90), value: who?.start || '' },
      { key: 'payday', label: '월급날', options: [...Array.from({ length: 30 }, (_, i) => [String(i + 1), `${i + 1}일`]), ['31', '말일']], value: String(who?.payday || 10) },
      { key: who ? 'lag' : sideOf(payday), label: '그날 보내는 급여', options: [['last', '지난달에 일한 몫'], ['same', '그달에 일한 몫']], value: (who ? who.lag : payday <= 15) ? 'last' : 'same' },
      months.length > 1 || who ? { key: 'from', label: '솔리오에 적을 첫 급여', options: [['', who ? `${yearKo(who.from)} ${mon(who.from)} 급여부터` : '다음에 보낼 급여부터'], ...months.filter(([m]) => m !== who?.from)], value: '' } : null,
      { key: 'age', label: '나이', options: AGES, value: who?.age || '' },
      ...(who ? [{ key: 'on', label: '금액, 시간, 가족 수를 쓸 때', options: [['', '아직 안 보낸 급여부터'], ...[ahead, nextMonth(ahead)].filter(m => !left || m <= monthOn(left)).map(m => [m, from(m)])], value: '' }, { key: 'family', label: '부양가족 수 (본인까지)', hint: '모르시면 비워 두세요', max: 4, num: true, unit: '명', value: who.family ? String(who.family) : '' },
        { key: 'kids', label: '그 가운데 8세부터 20세까지 자녀', hint: '0', max: 4, num: true, unit: '명', value: who.kids ? String(who.kids) : '' }, wonBox('base', '고지서에 적힌 한 달 보수', '계산과 다를 때만', who.base),
        ...(who.small ? [aidField(who, start, s.today)] : []), { key: 'end', label: '그만둔 날', date: true, max: shift(s.today, 90), value: who.end || '' }] : [])].filter(Boolean) };
}
function take(v, s, id) {
  const { day, who } = pickOf(wageOf(s), id), kind = day ? 'day' : v.kind || 'hour', month = kind === 'month', word = t => String(t ?? '').trim();
  // 「3」과 「3명」, 날 수면 「3일」을 숫자로. 비우셨으면 undefined, 알아듣지 못하면 null이다
  const count = (t, unit = '명') => { const w = word(t), n = w.endsWith(unit) ? w.slice(0, -1).trim() : w; return !w ? undefined : /^\d{1,2}$/.test(n) ? Number(n) : null; };
  if (!word(v.name)) return { fail: '이름을 적어 주세요.' };
  if (kind === 'day') {
    const n = count(v.n, '일'); if (!v.last) return { fail: '마지막으로 일한 날을 골라 주세요.' }; if (!n) return { fail: '며칠 일하셨는지 「3일」처럼 숫자로 적어 주세요.' };
    return { do: 'daily', ...(day ? { id } : {}), name: word(v.name), pay: wonOf(v.day) || 0, n, ...(v.first ? { first: v.first } : {}), last: v.last, mins: word(v.mins), ...(day || v.age ? { age: v.age || '' } : {}) };
  }
  if (!v.start) return { fail: '들어온 날을 골라 주세요.' };
  if (month && word(v.meal) && wonOf(v.meal) === null) return { fail: '식대를 숫자로 적어 주세요. 없으면 비워 두세요.' };
  if (who && word(v.base) && wonOf(v.base) === null) return { fail: '고지서에 적힌 한 달 보수를 숫자로 적어 주세요. 모르시면 비워 두세요.' };
  const payday = Number(v.payday), family = count(v.family), kids = count(v.kids);
  if (who && family === null) return { fail: '부양가족 수를 「3명」처럼 숫자로 적어 주세요. 모르시면 비워 두세요.' };
  if (who && kids === null) return { fail: '자녀 수를 「1명」처럼 숫자로 적어 주세요. 없으시면 비워 두세요.' };
  return { do: 'staff', ...(who ? { id } : {}), name: word(v.name), kind, pay: wonOf(month ? v.month : v.hour) || 0, meal: month ? wonOf(v.meal) || 0 : 0, days: word(month ? v.week : v.days), mins: word(month ? v.whole : v.mins), payday, lag: lagOf(v, payday), start: v.start, ...(v.from ? { from: v.from } : {}), age: v.age || '',
    ...(who ? { end: v.end || '', ...(family === undefined ? {} : { family }), kids: kids || 0, base: wonOf(v.base) || 0, ...(v.on ? { on: v.on } : {}), ...(v.aided === undefined ? {} : { aided: v.aided }) } : {}) };
}

/* 적으시는 대로 본체가 다시 세는 칸 */
const LIVE = ['work', 'over', 'night', 'holi', 'miss', 'amt', 'more'];
const lowSay = r => (r.low ? ` 다만 한 시간에 ${won(r.low.now)}이라 최저임금 ${won(r.low.min)}보다 낮습니다.` : '');
export const part = {
  key: 'wage', name: '직원 급여', rows, page, told,
  forms: { staff: { label: '직원 적기', form, take } },
  fields: { ...Object.fromEntries(LIVE.map(k => [k, (v, s, id) => ({ do: 'draft', id, k, v: v.slice(0, 60) })])), date: (v, s, id) => (id.includes('.') ? null : { do: 'draft', id, k: 'date', v }) },
  say: {
    staff: (p, r) => (r.fresh ? `${r.name}님을 적었습니다.${lowSay(r) || (r.late ? ' 월급날이 지난 급여부터 오늘 목록에 준비해 두었습니다.' : r.next ? ` ${dayKo(r.next)} 월급날에 맞춰 보낼 금액을 준비해 두겠습니다.` : '')}` : `${r.name}님 정보를 고쳤습니다.${r.back ? ' ' + backSay(r) : ''}${lowSay(r)}`),
    daily: (p, r) => `${r.name}님 일당을 오늘 목록에 올렸습니다.${lowSay(r)}`,
    sent: (p, r) => `${r.name}님 급여를 ${r.none ? '보낸 돈 없이 ' : ''}장부에 적었습니다.${r.tax ? ` 뗀 세금 ${won(r.tax)}은 낼 때 알려 드립니다.` : ''}`, sentEach: (p, r) => `${r.n}명의 월급을 장부에 적었습니다. 급여명세서는 아래 「보낸 급여」에서 만드실 수 있습니다.`, sentAll: (p, r) => `${r.name}님 급여 ${r.n}달 치를 장부에 적었습니다.`, off: (p, r) => `${r.name}님은 이번 달에 일하지 않은 것으로 넘겼습니다.`, back: (p, r) => `${r.name}님 급여를 아직 보내지 않은 것으로 고쳤습니다.`,
    remove: (p, r) => `${r.name}님을 지웠습니다.`, drop: (p, r) => `${r.name}님 일당을 지웠습니다.`, crew: () => '직원 수에 맞춰 다시 계산했습니다.', long: () => '다시 계산했습니다.', enrolled: () => '다시 계산했습니다.', edge: () => '다시 계산했습니다.', cover: () => '다시 계산했습니다.', raise: p => `${won(p.pay)}으로 고쳐 다시 계산했습니다.`, rise: (p, r) => `${r.n}명의 급여를 ${mon(p.month)}부터 최저임금에 맞췄습니다.`,
    insured: () => '4대보험료를 냈다고 적었습니다.', insuredAll: (p, r) => `보험료 ${monthsKo(r.n)}를 냈다고 적었습니다.`, filedAll: (p, r) => `서류 ${r.n}장을 냈다고 적었습니다.`, filed: p => (!p.id.startsWith('work:') ? '지급명세서를 냈다고 적었습니다.' : p.tax ? '근로내용 확인신고서와 그달 일당 지급명세서를 냈다고 적었습니다.' : '근로내용 확인신고서를 냈다고 적었습니다.'), file: (p, r) => `「${r.file}」을 만들었습니다.`, levy: (p, r) => (r.opened ? '' : { ok: false, note: '누리집을 열지 못했습니다. 브라우저에서 사회보험통합징수포털을 찾아 열어 주세요.' }),
    comwel: (p, r) => (r.opened ? '' : { ok: false, note: '누리집을 열지 못했습니다. 브라우저에서 고용산재보험 토탈서비스를 찾아 열어 주세요.' }),
    ...reportSay,
  },
  pass: ['off', 'back', 'remove', 'drop', 'crew', 'long', 'enrolled', 'edge', 'cover', 'raise', 'known'],
  ui: {
    more(s, p) { s.ui.mem.more = s.ui.mem.more === p.id ? '' : p.id; return { ok: true }; },
    /* 고르신 날을 지우면 통장에서 나간 날이 다시 선다 */
    same(s, p, live, k) { delete s.ui.fields[k.x.field('date', p.id)]; return { ok: true }; },
    /* 접어 둔 급여나 서류 가운데 고르신 것을 오늘 목록에 따로 세우고 그 줄로 간다 */
    pick(s, p, live, k) { s.ui.mem.pick = p.id; return { ok: true, row: k.x.row(p.row) }; },
    /* 긴 목록을 넘겨 본다 */
    turn(s, p) { s.ui.mem.at = { ...s.ui.mem.at, [p.what]: p.at }; return { ok: true }; },
    /* 적으신 시간을 장부에 남기고 글을 복사한 뒤 카카오톡을 앞으로 꺼낸다 */
    async talk(s, p, live, k) {
      const kept = await k.ask({ do: 'keep', id: p.id }); if (!kept) return null; if (kept.ok !== true) return k.fail(kept);
      const r = await k.talk(p.text); if (r?.ok) s.ui.mem.told = { ...s.ui.mem.told, [p.id]: true };
      return r;
    },
  },
};
