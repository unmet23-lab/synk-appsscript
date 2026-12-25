/* 「가게 업무」에서 견적과 달라진 뒤의 셈과 글(2026-12-24). DOM이 없다.
   일부만 건네기, 남은 것 하지 않기, 환불, 더 받은 돈 돌려드리기, 한 번에 받은 돈 나눠 적기, 얼마 남는지 보기가 여기 있다.
   적기 전에 무엇이 어떻게 되는지 먼저 말하고, 본체 solio-daily-fulfillment.cjs가 받을 값(value)을 만든다. 막히는 까닭은 본체보다 먼저 말한다 */
import { addDay, billMonths, catalogOf, countKo, dayKo, dayShort, josa, num, numOf, onDay, orderOf, totalKo, won } from './solio-work-model.mjs';

const str = v => (typeof v === 'string' ? v : ''), list = v => (Array.isArray(v) ? v : []), sum = a => a.reduce((n, x) => n + x, 0);
/* 적기 전에 보일 말. soft는 아직 적는 중이라 틀렸다고 하지 않는 것이다 */
const no = (text, soft = false) => ({ ok: false, soft, text });
const rateOf = o => 100 + (o?.rate || 0);
/* 같은 일을 두 번 적지 않게 본체가 보는 번호. 사장님께 묻지 않고 그날과 그 순간으로 짓는다 */
export const refOf = (kind, today, at) => `${kind}-${today.slice(5).replace('-', '')}-${Math.floor(at).toString(36).slice(-6).toUpperCase()}`;

/* ── 일부만 건네기 ── */
const lastGiven = r => list(r.parts).at(-1)?.date || '';
/* 건넨 날로 고를 수 있는 가장 이른 날. 일부를 먼저 건넸으면 그날 뒤여야 하고, 다 건넨 뒤에 고칠 때(fix)는 마지막 바로 앞의 날이다 */
export const handFrom = (r, fix = false) => list(r.parts).at(fix ? -2 : -1)?.date || '';
/* 마지막으로 돈이 오간 날. 본체는 그보다 앞선 날의 돈을 받지 않는다. 받은 돈이 없다고 적은 것(빈칸에서 0원)은 돈이 오간 것이 아니다 */
const lastPaid = (r, today) => list(r.history).filter(x => (x.after || 0) !== (x.before || 0) && x.date <= today && !['deliver', 'correctDate'].includes(x.op)).map(x => x.date).sort().at(-1) || '';
const latest = days => days.filter(Boolean).sort().at(-1) || '';
/* 받은 날로 고를 수 있는 가장 이른 날과, 그 사이를 벗어났을 때의 말. 잔액을 적은 날(base)보다 앞선 돈은 그 잔액에 이미 들어 있다 */
export const paidFrom = (rows, today, base = '') => latest([base, ...rows.map(r => lastPaid(r, today))]);
export const paidSay = (on, from, today) => (on && on <= today && on >= from ? '' : from === today ? '받은 날은 오늘로 적어 주세요.' : from ? `받은 날은 ${dayKo(from, today)}부터 오늘 사이로 적어 주세요.` : '받은 날은 오늘까지로 적어 주세요.');
export function partStart(r, today) {
  const open = r.goods.map((g, i) => [g, i]).filter(([g]) => g.left), one = open.length === 1 && open[0][0].left === 2 ? { [`q${open[0][1]}`]: '1' } : {};
  return { on: today, next: r.date > today ? r.date : addDay(today, 1), time: r.time, ...one };
}
/* whole: 이 주문을 다 건넸다고 적으려면 무엇을 눌러야 하는지. 「…」를 꼴로 받는다 */
export function partOf(r, f, today, whole = '') {
  const qty = r.goods.map((g, i) => (g.left && str(f[`q${i}`]).trim() ? numOf(f[`q${i}`]) : 0)), over = r.goods.find((g, i) => qty[i] > g.left), all = sum(r.goods.map(g => g.left)), n = sum(qty), last = lastGiven(r);
  if (qty.some(x => x === null || x < 0)) return no('건넨 수량은 숫자로만 적어 주세요.');
  if (over) return no(`${r.goods.length > 1 ? `${josa(`「${over.item}」`, '은/는')} ` : ''}${countKo(over.left, over)}까지 적을 수 있습니다.`);
  if (!n) return no('이번에 건넨 수량을 적으면 남은 수량을 셈해 드립니다.', true);
  if (n === all) return no(`남은 것을 모두 건네셨으면 ${whole ? `이 칸을 닫고 ${whole} 눌러` : '일부가 아니라 모두 건넨 것으로 적어'} 주세요.`);
  if (!f.on || f.on > today || f.on < last) return no(f.on && f.on < last ? `앞서 ${onDay(last, today)} 일부를 건넸습니다. 그날부터 오늘 사이로 적어 주세요.` : '건넨 날은 오늘까지로 적어 주세요.');
  if (!f.next || !f.time || f.next < today) return no('남은 것을 건넬 날과 시각을 오늘이나 그 뒤로 적어 주세요.');
  return { ok: true, n, left: all - n, next: f.next, text: `${josa(totalKo(n, r), '을/를')} 건네고 ${josa(totalKo(all - n, r), '이/가')} 남습니다. ${onDay(f.next, today)} 다시 알려 드립니다.`, value: { date: f.on, qty, nextDate: f.next, nextTime: f.time } };
}

/* ── 남은 것 하지 않기 ── 건넨 만큼의 값을 먼저 채워 둔다. 더 받은 돈이 있으면 돌려드렸는지 묻는다 */
export function restStart(r, o) {
  const fees = sum(list(o?.lines).filter(l => l.fee).map(l => l.price * l.count)), gave = Math.round(sum(r.goods.map(g => g.price * (g.count - g.left))) * rateOf(o) / 100) + fees - sum(list(r.returns).map(x => x.amount));
  return { amount: String(Math.max(0, Math.min(r.amount, gave))), why: '손님과 이야기함', back: false };
}
export function restPlan(r, f) {
  const amount = numOf(f.amount), paid = r.paid ?? 0;
  if (amount === null || amount < 0 || amount > r.amount) return no(`0원에서 ${won(r.amount)} 사이로 적어 주세요.`);
  const refund = Math.max(0, paid - amount), rest = Math.max(0, amount - paid), text = refund ? `받은 ${won(paid)} 가운데 ${won(refund)}을 돌려드려야 합니다.` : rest ? `받은 돈을 빼면 받을 돈이 ${won(rest)} 남습니다.` : '더 받거나 돌려드릴 돈이 없습니다.';
  return { ok: !!str(f.why).trim() && (!refund || !!f.back), refund, text, value: { amount, refund, reason: str(f.why).trim() } };
}

/* ── 일부 환불 ── 수량을 고르면 그 값을 채우고, 덜 돌려드렸으면 고쳐 적는다(own). 앞서 덜 돌려드린 몫은 다음 환불로 넘어가지 않고,
   급행료로 생긴 끝전은 앞의 것까지 합친 값의 반올림 차이로 나눠 맞춘다(solio-daily-fulfillment.cjs의 backMost와 같다). 날은 그 물건을 건넨 날과 마지막으로 돈이 오간 날, 잔액을 적은 날 뒤여야 한다 */
export const refundKey = line => line?.from == null ? line?.item || '' : JSON.stringify([line.item,line.from]);
/* 같은 품목도 단가가 바뀐 자리마다 나뉜다. 몇 번째 것인지와 건넨 날, 남은 수량을 함께 말해 어느 것인지 알아보게 한다.
   앞서 환불한 것은 그 구간의 앞에서부터 센다(본체의 given과 같다). rate는 급행료다 */
export function refundPart(r, line, today, rate = 0) {
  const i = r.goods.findIndex(g => g.item === line.item), start = line.from ?? 0, past = sum(list(r.returns).filter(x => x.item === line.item && x.from === line.from).map(x => x.qty));
  const first = start + past + 1, last = start + past + line.qty, days = [];
  let sent = 0;
  for (const x of list(r.parts)) { const a = sent + 1; sent += x.qty[i] || 0; if (x.qty[i] && a <= last && sent >= first) days.push(x.date); }
  if (sent < last && r.done) days.push(r.done);
  const on = [...new Set(days)].map(d => dayShort(d, today)), unit = line.unitPrice ?? r.goods[i]?.price ?? 0;
  return { unit: won(unit), price: `한 ${r.goods[i]?.unit || '개'} ${won(unit)}${rate ? `(급행료 ${rate}% 별도)` : ''}`, past, where: `${on.length ? `${on.join(', ')} 건넨 ` : ''}${first === last ? `${num(first)}번째` : `${num(first)}~${num(last)}번째`}` };
}
export const backStart = (r, today) => ({ item: refundKey(r.returnable[0]), qty: '1', amount: '', own: false, on: today, why: '손님과 이야기함' });
export function backPlan(r, o, f, today, base = '') {
  // 고른 구간이 사라졌으면 남은 첫 구간을 보이되, 앞 구간에 적은 금액은 물려주지 않는다
  const found = r.returnable.find(x => refundKey(x) === f.item), line = found || r.returnable[0], own = !!f.own && !!(found || !f.item), i = r.goods.findIndex(g => g.item === line?.item), qty = numOf(f.qty), past = list(r.returns);
  if (!line || i < 0) return { ...no('환불할 수 있는 것이 없습니다.'), amount: '', cap: 0, most: 0, item: '', since: '' };
  const worth = rows => Math.round(sum(rows.map(x => (x.unitPrice ?? r.goods.find(g => g.item === x.item).price) * x.qty)) * rateOf(o) / 100);
  const all = qty > 0 ? worth([...past, { ...line, qty }]) - worth(past) : 0;
  const cap = Math.max(0, Math.min(r.paid ?? 0, r.amount, all)), amount = own ? f.amount : cap ? String(cap) : '', v = numOf(amount);
  const count = (line.from ?? 0) + sum(past.filter(x => x.item === line.item && x.from === line.from).map(x => x.qty)) + (qty > 0 ? qty : 1);
  let sent = 0;
  const since = latest([list(r.parts).find(x => (sent += x.qty[i]) >= count)?.date || r.done || lastGiven(r), base, lastPaid(r, today)]), p = { amount, cap, most: line.qty, item: line.item, choice: refundKey(line), since };
  if (!(qty > 0 && qty <= line.qty)) return { ...no(line.qty > 1 ? `${countKo(1, r.goods[i])}에서 ${countKo(line.qty, r.goods[i])} 사이로 적어 주세요.` : `한 ${r.goods[i].unit || '개'}까지 적을 수 있습니다.`), ...p };
  if (!(v > 0 && v <= cap)) return { ...no(cap ? `돌려드린 돈은 1원에서 ${won(cap)} 사이로 적어 주세요.` : `${josa(`「${line.item}」`, '은/는')} 돌려드릴 돈이 없습니다.`), ...p };
  if (!f.on || f.on > today || f.on < since) return { ...no(since === today ? '돌려드린 날은 오늘로 적어 주세요.' : `돌려드린 날은 ${dayKo(since, today)}부터 오늘 사이로 적어 주세요.`), ...p };
  if (!str(f.why).trim()) return { ...no('까닭을 적어 주세요.'), ...p };
  return { ok: true, ...p, text: `받은 돈은 ${won(r.paid - v)}, 이 주문의 금액은 ${won(r.amount - v)}이 됩니다.`, value: { item: line.item, ...(line.from != null ? {from:line.from} : {}), qty, amount: v, date: f.on, reason: str(f.why).trim() } };
}

/* ── 취소하기 전에 ── 돌려드리고 남는 돈에서 돌려받지 못하는 비용을 뺀다. 손해면 얼마까지 돌려드려야 손해가 없는지 말한다. 장부에는 적지 않는다 */
export function lossOf(f, paid, back = 0) {
  const spent = numOf(f.spent), saved = str(f.saved).trim() ? numOf(f.saved) : 0;
  if (!str(f.spent).trim()) return no('재료비나 외주비처럼 이미 쓴 돈을 적으면 취소한 뒤 얼마가 남는지 셈합니다.', true);
  if (spent === null || spent < 0 || saved === null || saved < 0) return no('금액은 숫자로만 적어 주세요.');
  if (saved > spent) return no('돌려받을 수 있는 돈이 이미 쓴 돈보다 많습니다.');
  const lost = spent - saved, left = paid - back - lost, how = lost > paid ? `받은 돈이 이미 쓴 돈보다 ${won(lost - paid)} 적어서, 돌려드리지 않아도 손해가 납니다.` : lost < paid ? `${won(paid - lost)}까지만 돌려드리면 손해가 없습니다.` : '돌려드리지 않으면 손해가 없습니다.';
  return { ok: true, left, text: `${left < 0 ? `${won(-left)} 손해입니다. ${how}` : left ? `이대로 취소하면 ${won(left)}이 남습니다.` : '이대로 취소하면 남는 돈도 모자란 돈도 없습니다.'} 참고로만 보여 드리고 장부에는 적지 않습니다.` };
}

/* ── 확정할 때 함께 보낼 값 ── in은 조건에 적힌 돈이 들어온 것, later는 나중에 받기로 한 것, back은 바꾼 금액보다 더 받은 돈을 돌려드린 것이다 */
export const agreeWith = (p, choice, ref) => (choice === 'back' ? { excess: p.excess, ref, refundChecked: true, ...(p.payAsk ? { paymentChecked: true } : {}) } : choice === 'in' ? { paymentChecked: true } : choice === 'later' ? { payLater: true } : {});

/* ── 한 번에 받은 돈 나눠 적기 ── g는 owedBy가 낸 한 손님의 묶음이다. 받은 돈을 적으면 받을 날이 이른 주문부터 채우고, 주문마다 고칠 수 있다 */
export const shareKey = id => `s:${id}`;
export function shareOut(g, amount) {
  let left = Math.max(0, amount ?? 0);
  return Object.fromEntries(g.rows.map(x => { const n = Math.min(left, x.limit); left -= n; return [shareKey(x.id), n ? String(n) : '']; }));
}
export function sharePlan(g, f, today, base = '') {
  const got = numOf(f.amount), rows = g.rows.map(x => ({ ...x, n: str(f[shareKey(x.id)]).trim() ? numOf(f[shareKey(x.id)]) : 0 })), over = rows.find(x => x.n > x.limit), n = sum(rows.map(x => x.n || 0)), used = rows.filter(x => x.n > 0), unknown = used.some(x => x.unknown), late = paidSay(f.on, paidFrom(used.map(x => x.r), today, base), today), p = { unknown };
  if (!str(f.amount).trim()) return { ...no('받은 돈을 적으면 받을 날이 이른 주문부터 저절로 채웁니다.', true), ...p };
  if (!(got > 0) || rows.some(x => x.n === null || x.n < 0)) return { ...no('금액은 숫자로만 적어 주세요.'), ...p };
  if (got > g.sum) return { ...no(`이 손님께 받을 돈은 모두 ${won(g.sum)}입니다.`), ...p };
  if (over) return { ...no(`받을 돈보다 많이 나눈 주문이 있습니다. 그 주문은 ${won(over.limit)}까지입니다.`), ...p };
  if (n !== got) return { ...no(n < got ? `나눈 돈이 ${won(n)}입니다. ${won(got - n)}이 더 남아 있습니다.` : `나눈 돈이 ${won(n)}으로, 받은 돈보다 ${won(n - got)} 많습니다.`), ...p };
  if (used.length < 2) return { ...no('한 주문의 돈이면 그 주문에서 「받은 돈 적기」를 눌러 주세요.'), ...p };
  if (late) return { ...no(late), ...p };
  return { ok: !unknown || !!f.sure, soft: true, ...p, text: `주문 ${num(used.length)}건에 나눠 적습니다.${n < g.sum ? ` 받을 돈은 ${won(g.sum - n)}이 남습니다.` : ' 이 손님께 받을 돈이 모두 끝납니다.'}`,
    value: { code: g.code, amount: got, date: f.on, verifiedEmpty: unknown, allocations: used.map(x => ({ id: x.id, version: x.r.version, amount: x.n })) } };
}

/* ── 바꾸기 전과 후 ── 바꾼 날부터 어제까지를 그 앞의 같은 길이와 견준다. 오늘은 아직 다 지나지 않아 넣지 않는다.
   rows는 건넨 주문이고, 두 기간에 모두 그 품목의 주문이 있어야 견줄 수 있다 */
export function trialPlan(rows, item, on, today) {
  const last = addDay(today, -1);
  if (!on) return no('바꾼 날을 골라 주세요.', true);
  if (on > last || on < addDay(today, -366)) return no('바꾼 날은 지난 1년 가운데 어제까지로 골라 주세요.');
  const n = Math.round((Date.parse(last) - Date.parse(on)) / 86400000) + 1, a = addDay(on, -n), b = addDay(on, -1);
  const made = (x, y) => rows.filter(r => r.item === item && r.done >= x && r.done <= y).length, before = made(a, b), after = made(on, last);
  const line = (name, x, y, k) => [`${name} ${num(n)}일`, `${x === y ? dayKo(x, today) : `${dayKo(x, today)}부터 ${dayKo(y, today)}까지`}, 건넨 주문 ${num(k)}건`];
  const table = [line('바꾸기 전', a, b, before), line('바꾼 뒤', on, last, after)];
  if (!before || !after) return { ...no(`${before ? '바꾼 뒤' : after ? '바꾸기 전' : '두 기간'}에 건넨 주문이 없어 아직 견줄 수 없습니다.${before ? '' : ' 바꾼 날을 다시 골라 주세요.'}`, true), table };
  return { ok: true, value: { a, b, c: on, d: last }, table };
}

/* ── 얼마 남는지 보기 ── 비용만 적어도 남는 돈을 보이고, 시간과 품값을 적으면 한 시간에 버는 돈과 받아야 할 금액까지 셈한다. 셈은 본체와 같다.
   확정한 주문의 조건을 바꿀 때는 이미 쓴 돈(spent)에서 돌려받지 못하는 만큼도 뺀다 */
export function keepPlan(f, amount) {
  const blank = k => !str(f[k]).trim(), v = Object.fromEntries(['cost', 'minutes', 'hour', 'spent', 'saved'].map(k => [k, blank(k) ? 0 : numOf(f[k])]));
  if (['cost', 'minutes', 'spent'].every(blank)) return no('들어갈 비용과 걸릴 시간을 적으면 얼마가 남는지 보여 드립니다.', true);
  if (Object.values(v).some(x => x === null || x < 0)) return no('숫자로만 적어 주세요. 없으면 비워 두면 됩니다.');
  if (v.saved > v.spent) return no('돌려받을 수 있는 돈이 이미 쓴 돈보다 많습니다.');
  const lost = v.spent - v.saved, left = amount - v.cost - lost, need = v.cost + lost + Math.ceil(v.hour * v.minutes / 60), hourly = v.minutes ? Math.round(left * 60 / v.minutes) : null, short = need - amount;
  return { ok: true, text: '', left, need, hourly, rows: [...(lost ? [['이미 써서 돌려받지 못하는 돈', won(lost)]] : []), [left < 0 ? '모자라는 돈' : '비용을 빼고 남는 돈', won(Math.abs(left)), left < 0 ? 'bad' : ''], ...(hourly === null || left < 0 ? [] : [['한 시간에 버는 돈', won(hourly)]]),
    ...(v.hour && v.minutes ? [['품값까지 받으려면', `${won(need)}${short > 0 ? `, 지금보다 ${won(short)} 더` : ''}`, short > 0 ? 'bad' : '']] : [])] };
}
/* 같은 품목을 건넬 때 적어 둔 비용을 이번 수량에 맞춰 낸다. 처음이면 null이다 */
const same = s => str(s).normalize('NFKC').replace(/\s/g, '').toLowerCase();
export function pastCost(w, item, count) {
  const name = n => same(catalogOf(w, n)?.item || n), r = item && count > 0 ? [...w.rows].reverse().find(x => x.expense && x.kinds === 1 && x.count > 0 && name(orderOf(w, x.id)?.item) === name(item)) : null;
  if (!r) return null;
  const e = r.expense, fit = n => String(Math.ceil((n || 0) * count / r.count));
  return { cost: fit((e.material || 0) + (e.extra || 0)), minutes: fit((e.minutes || 0) + (e.revision || 0) + (e.consult || 0) + (e.travel || 0)), hour: e.hour ? String(e.hour) : '' };
}

/* ── 장부에 적을 값 ── solio-work-model.mjs의 ASK와 같은 꼴이다. ref는 칸을 열 때 지어 둔다. 저장이 됐는데 답만 못 받아 다시 눌러도 두 번 적히지 않는다 */
export const ASK_MORE = Object.freeze({
  partly: (r, f, { today }) => ({ op: 'part', ...partOf(r, f, today).value }),
  restOff: (r, f) => ({ op: 'closeRest', ...restPlan(r, f).value }),
  giveBack: (r, f, { today, o, base }) => ({ op: 'refundPart', ref: f.ref, ...backPlan(r, o, f, today, base).value }),
});

/* 장부가 차지한 자리. 80%를 넘으면 알린다 */
export function roomSay(u) {
  const full = u ? Math.max(u.bytes / u.limit, u.raw / u.rawLimit) : 0, near = u?.near === true;
  return { near, say: u ? `장부 자리는 ${num(Math.min(100, Math.ceil(full * 100)))}% 쓰고 있습니다.` : '' };
}

/* ── 손님 한 분의 글 ── 건넨 주문을 늘어놓는 거래 명세와, 지난달에서 넘어온 돈까지 맞추는 월말 정산 */
/* 월말 정산을 만들 수 있는 달: 처음 돈이 오가거나 건넨 달부터 이번 달까지, 가까운 달이 먼저다 */
function closeMonths(w, code) {
  const days = w.rows.filter(r => code && r.code === code && (r.confirmed || r.step === 'off')).flatMap(r => [r.done, ...list(r.history).map(x => x.date)]).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(str(d))).sort(), out = [];
  if (days.length) for (let [y, m] = w.today.split('-').map(Number), i = 0; i < 24; i++) { const at = `${y}-${String(m).padStart(2, '0')}`; if (at < days[0].slice(0, 7)) break; out.push(at); if (--m < 1) { m = 12; y--; } }
  return out;
}
/* 만들 수 있는 글과 달. 건넨 주문이 없으면 거래 명세는 서지 않는다 */
export const billKinds = (w, code) => [['statement', '거래 명세', billMonths(w, code)], ['monthEnd', '월말 정산', closeMonths(w, code)]].filter(x => x[2].length);
