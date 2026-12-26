/* 「가게 업무」 주문 탭(2026-12-22). 왼쪽은 지금 할 일부터 선 주문 목록, 오른쪽은 고른 주문 한 건과 그 주문에서 지금 누를 단추 하나.
   무엇을 누를 수 있는지는 solio-work-model.mjs의 orderPlan이, 장부에 적을 값은 ASK가 정한다. 여기서는 그 답을 그리고, 누른 일을 본체에 보낸다 */
import { h, T, btn, field, tick, rowTable, sub, para, linkRow, listRow, listGroup, headOf, draftBox } from './solio-work-kit.mjs';
import { addDay, allRows, ASK, askedOf, askText, billOf, buyPlan, costPreview, COSTS, countKo, dayKo, externalPlan, historyOf, josa, lastHour, lastRework, moneyRow, nameSay, num, numOf, onDay, orderGroups, orderLine, orderName, orderOf, orderPlan, orderTable, payPreview, planOf, planStart, prepLine, prepPlan, readyPlan, restOf, rowOf, spentOn, STEPS, totalKo, totalsOf, whenKo, won } from './solio-work-model.mjs';
import { agreeWith, ASK_MORE, backPlan, backStart, refundKey, refundPart, handFrom, lossOf, paidFrom, paidSay, partOf, partStart, refOf, restPlan, restStart } from './solio-work-sums.mjs';
import { billBox, billRead, cardActs, cardBody, recordField } from './solio-work-data.mjs';
import { collectFor } from './solio-work-money.mjs';
import { phoneActs, phoneFile, phonePanel, phoneSave } from './solio-work-phone.mjs';
import { QUOTE_SOURCE as FORM, quoteActs, quoteEdit, quoteField, quoteMove, quoteView } from './solio-work-quote.mjs';

const isQuote = key => key === 'new' || FORM.test(key), baseOf = key => String(key).replace(FORM, '');
/* 복사한 글이 아직 맞는지 보는 표식. 돈을 적어 글의 금액이 달라지면 앞에 복사한 글은 낡은 것이다 */
const mark = r => [r.key, r.version || 0, r.amend?.version || 0, r.step, r.paid ?? '', r.claim?.amount ?? '', r.draft || ''].join(':');
const still = r => w => { const x = rowOf(w, r.key); return !!x && mark(x) === mark(r); };
const act = (b, r, extra) => ({ ...b, do: b.act, key: r.key, ...extra });
const plan = (c, r) => orderPlan(r, c.w, { copied: c.s.copied === mark(r), made: !!r.amend && c.s.made === `${r.id}:${r.amend.version}` });
const SAID = '글을 복사했습니다. 손님께 보내 주세요.';
/* 글을 그대로 든 복사 단추. 다른 주문의 메뉴에서 눌러도 그 주문을 고른 뒤에 복사한다 */
const copyOf = (d, r) => ({ do: 'copyNote', key: r.key, text: d.text });
/* 메뉴에 세울 때는 하는 일의 묶음이 바뀌는 자리에 줄을 긋는다 */
const menuOf = (r, items) => items.map((b, i) => ({ label: b.label, act: b.text ? copyOf(b, r) : act(b, r), cut: i > 0 && b.g !== items[i - 1].g, bad: ['remove', 'cancel', 'decline', 'restOff'].includes(b.act) }));
/* 고른 주문이 접어 둔 지난 주문이면 모두 편다 */
const shelves = c => { const { w, s } = c, on = baseOf(c.sel), g = orderGroups(w, { q: s.q, filter: s.filter, past: s.past }); return g.some(x => x.hide) && rowOf(w, on) && !g.some(x => x.rows.some(r => r.key === on)) ? orderGroups(w, { q: s.q, filter: s.filter, past: true }) : g; };

/* ── 목록 ── */
export function ordersList(c) {
  const { w, s } = c, all = allRows(w), away = w.elsewhere.reduce((n, x) => n + (x.count || 0), 0), sum = totalsOf(all), prep = prepLine(w), groups = shelves(c), on = baseOf(c.sel);
  const count = (key, label, value) => h('button', { type: 'button', key: `n:${key}`, cls: `cnt${s.filter === key ? ' on' : ''}`, act: { do: 'filter', key }, 'aria-pressed': String(s.filter === key) }, h('span', null, label), h('b', null, T(value)));
  return [
    (sum.owedCount || sum.quiet) ? h('div', { key: 'nums', cls: 'nums' }, sum.owedCount ? count('owed', '받을 돈', won(sum.owed)) : null, sum.quiet ? count('quiet', '답이 없는 견적', `${num(sum.quiet)}건`) : null) : null,
    prep && !s.q && !s.filter ? h('section', { key: 'g:prep', cls: 'grp' }, listRow({ ...prep, id: prep.key }, on === 'prep')) : null,
    ...groups.map(g => [listGroup(g.key, g.title, g.rows.map(r => { const l = orderLine(r, w.today); return listRow({ ...l, id: l.key }, on === l.key); })), g.hide ? h('div', { key: 'past', cls: 'none' }, btn(`지난 주문 ${num(g.hide)}건 더 보기`, { do: 'pastAll' }, { text: true, icon: 'down', key: 'b:past' })) : null]),
    !groups.length ? h('p', { key: 'none', cls: 'none' }, !w.ready ? '' : s.q || s.filter ? '찾는 주문이 없습니다.' : away ? T(`이 업무 폴더에는 아직 주문이 없습니다. 다른 폴더에 적은 주문이 ${num(away)}건 있습니다.`) : '아직 주문이 없습니다. 견적을 하나 만들면 보내는 날부터 건네는 날까지 여기에서 차례대로 챙겨 드립니다.') : null,
    s.q || s.filter ? h('div', { key: 'clear', cls: 'none' }, btn('모든 주문 보기', { do: 'clearFind' }, { text: true })) : !groups.length && away ? h('div', { key: 'away', cls: 'none' }, btn('그 주문 보기', { do: 'to', tab: 'data', id: 'elsewhere' }, { key: 'b:away' })) : null,
  ];
}
export const ordersFirst = c => { const g = orderGroups(c.w, { q: c.s.q, filter: c.s.filter }); return g[0]?.rows[0]?.key || (c.w.ready && !allRows(c.w).length ? 'new' : ''); };
export const ordersHas = (c, key) => isQuote(key) ? key === 'new' || !!orderOf(c.w, baseOf(key)) : key === 'prep' ? !!prepLine(c.w) : !!rowOf(c.w, key);
export const ordersMenu = (c, key) => {
  const r = rowOf(c.w, key);
  if (!r?.own) return [];
  const p = plan(c, r);
  return menuOf(r, [p.go, p.draft?.side && { ...p.draft, label: `${p.draft.label} 복사` }, p.change?.copy && { ...p.change.copy, label: '바꾼 견적 글 복사' }, ...p.side, ...p.answer, ...p.more].filter(Boolean));
};

/* ── 자세히 ── */
export function ordersDetail(c) {
  if (isQuote(c.sel)) return quoteView(c);
  if (c.sel === 'prep') return prepView(c);
  const r = rowOf(c.w, c.sel);
  if (!r) return null;
  return r.own ? orderView(c, r) : outsideView(c, r);
}
function prepView(c) {
  const p = prepPlan(c.w), lack = buyPlan(c.w).short;
  return [headOf('내일', '내일 준비하기', `${dayKo(c.w.prep.day, c.w.today)} 건넬 주문 ${num(p.jobs.length)}건입니다. 일찍 시작할 것부터 적었습니다.`),
    h('div', { key: 'do', cls: 'do' }, btn('준비표 복사', { do: 'copyText', text: p.text, ok: '준비표를 복사했습니다.' }, { go: true })),
    rowTable(p.jobs), p.needs.length ? [sub('필요한 재료'), rowTable(p.needs)] : null, lack ? linkRow('buy', '사야 할 재료 보기', `${num(lack)}가지`, { do: 'to', tab: 'data', id: 'stock' }) : null, para(p.note, 'tip')];
}
function outsideView(c, r) {
  const p = externalPlan(r, c.data), table = [['받는 날', whenKo(r, c.w.today)], ...(r.amount ? [['금액', won(r.amount)]] : []), ...[moneyRow(r)].filter(Boolean), ['온 곳', r.source]];
  return [headOf(p.kicker, p.title, p.lead), h('div', { key: 'do', cls: 'do' }, p.mail ? btn('견적 비서 열기', { do: 'estimate' }, { go: p.ask, key: 'b:estimate' }) : btn('가져온 예약 고치기', { do: 'to', tab: 'data', id: 'bookings' }, { go: true })), rowTable(table), p.card ? cardBody(c, p.card, { bare: true, calm: p.ask }) : null];
}
function orderView(c, r) {
  const p = plan(c, r), open = c.panel, w = c.w, b = (x, go) => btn(x.label, act(x, r), { go, key: `${go ? 'go' : 'b'}:${x.act}:${x.result || (x.rest ? 'rest' : '')}`, expanded: PANELS[x.act] ? open === x.act : undefined });
  const lead = p.answer.length && !PANELS[open], more = p.more.length ? btn('더 하기', { do: 'more', key: r.key }, { icon: 'down', menu: true, key: 'more' }) : null;
  const bill = billOf(orderOf(w, r.id)), mates = r.code ? w.rows.filter(x => x.code === r.code && x.id !== r.id).slice(-3).reverse() : [];
  return [
    headOf(p.kicker, p.title, p.lead),
    p.reply ? draftBox({ label: '손님이 보낸 답', text: p.reply }) : null,
    p.go || p.side.length || !lead ? h('div', { key: 'do', cls: 'do' }, p.go && b(p.go, !open), ...p.side.map(x => b(x, false)), more) : null,
    PANELS[open] ? h('section', { key: `p:${open}:${r.key}`, cls: 'pan', 'data-pan': open }, PANELS[open](c, r, p)) : null,
    p.change?.rows.length ? h('section', { key: 'chg', cls: 'evs' }, h('div', { cls: 'ln' }, sub('바꾸는 조건'), p.change.copy ? btn(p.change.copy.label, act(p.change.copy, r), { small: true, text: true, key: 'b:again' }) : null), rowTable(p.change.rows)) : null,
    p.answer.length && !PANELS[open] ? answers(p, r, p.go || p.side.length ? null : more) : null,
    p.draft ? draftBox(p.draft, p.draft.side ? copyOf(p.draft, r) : null) : null,
    afterBox(c, r),
    readyBox(c, r),
    p.change ? sub('지금 약속') : null,
    rowTable(orderTable(r, w)),
    bill.length ? [sub('견적 내역'), rowTable(bill)] : null,
    mates.length ? [sub('이 손님의 다른 주문'), h('div', { key: 'mates' }, mates.map(x => linkRow(`m:${x.id}`, orderName(x), whenKo(x, w.today), { do: 'pickRow', id: x.id })))] : null,
    logBox(c, r),
    para(p.why, 'tip'),
  ];
}
/* 건네기 전에 챙길 것. 누르면 바로 적히고, 다 만들었다고 누르면 목록의 줄에도 보인다 */
function readyBox(c, r) {
  const p = readyPlan(r, c.w, c.now()), n = at(r, 'step'), wait = c.forms[n] || {};
  return p && h('section', { key: 'ready', cls: 'ready' }, sub('준비하기'), para(p.start), p.materials.length ? para(`재료는 ${p.materials.join(', ')}입니다.`) : null,
    h('div', { cls: 'steps' }, STEPS.map(([k, label]) => tick(`${n}|${k}`, label, k in wait ? wait[k] : p.checked.includes(k)))));
}
const SHORT = 5;
function logBox(c, r) {
  const all = historyOf(r, c.w.today), open = c.forms[at(r, 'log')]?.all;
  return all.length ? h('section', { key: 'log' }, sub('이 주문의 기록'), rowTable(open ? all : all.slice(0, SHORT)), all.length > SHORT && !open ? btn(`지난 기록 ${num(all.length - SHORT)}건 더 보기`, { do: 'logAll', key: r.key }, { text: true, icon: 'down', key: 'b:log' }) : null) : null;
}
const answers = ({ answer, go, reply }, r, more) => h('section', { key: 'ans', cls: 'ans' }, replies(reply ? '손님이 뭐라고 하셨나요?' : '손님이 답했나요?', answer, r, !go, more));
/* 손님이 답했을 때 누를 것. 보낸 뒤에도, 보내자마자 답이 온 때에도 같은 단추가 선다 */
const replies = (title, said, r, first, tail) => [h('h3', { cls: 'sec' }, title),
  h('div', { cls: 'do' }, said.filter(x => x.act !== 'reply').map(x => btn(x.label, act(x, r), { go: first && x.act === 'agree', key: `${first && x.act === 'agree' ? 'go' : 'b'}:${x.act}` })), tail),
  said.filter(x => x.act === 'reply').map(x => btn(x.label, act(x, r), { text: true, key: 'b:reply' }))];

/* ── 단추를 누르면 그 자리에 열리는 칸 ── */
const at = (r, name) => `${name}:${r.key}`;
const fact = (label, text) => h('div', { key: `k:${label}`, cls: 'f' }, h('span', { cls: 'f-l' }, label), h('span', { cls: 'f-s' }, h('span', null, T(text))));
const undoMode = r => btn('돌아가기', { do: 'panelMode', key: r.key, mode: '' }, { text: true, key: 'b:mode' });
const SPANS = Object.freeze([['1', '분'], ['60', '시간'], ['1440', '일']]), lateOf = f => (numOf(f.by) ?? 0) * Number(f.unit);
const save = (label, r, o = {}) => h('div', { key: 'save', cls: 'do' }, btn(label, { do: o.do || 'savePanel', key: r.key, ...o.with }, { go: true, off: o.off, key: o.name || 'go:save', cls: o.bad ? 'bad' : '' }), ...(o.side || []), btn('닫기', { do: 'closePanel' }, { text: true, key: 'b:close' }));
/* 확정하기 전에 고를 것. 조건에 돈 이야기가 있으면 글을 짐작하지 않고 사장님이 고른다. 먼저 받는 조건으로 읽히면 앞의 것이, 아니면 뒤의 것이 노란 단추다.
   바꾼 금액보다 더 받은 돈(excess)이 있으면 돌려드린 뒤에만 확정한다. 그 돈의 번호는 칸이 설 때 한 번 지어, 저장이 안 돼 다시 눌러도 같은 번호로 간다 */
const PAID = Object.freeze({ in: '돈이 들어왔어요, 예약 확정', later: '나중에 받기로 했어요, 예약 확정' });
const settle = (c, r, p) => {
  const [a, b] = p.payFirst ? ['in', 'later'] : ['later', 'in'], terms = p.payAsk ? draftBox({ label: '적어 둔 조건', text: p.terms }) : null;
  if (p.excess) c.form(at(r, 'back'), () => ({ ref: refOf('X', c.w.today, c.now()) }));
  if (p.excess) return [para(`바꾼 금액보다 ${won(p.excess)}을 더 받으셨습니다. 돌려드린 뒤에 확정해 주세요.`), terms, save(`${won(p.excess)} 돌려드렸어요, 예약 확정`, r, { name: 'go:book', with: { paid: 'back' } })];
  return [para('조건에 돈 이야기가 적혀 있습니다. 먼저 받기로 한 돈이 들어왔는지 보고 골라 주세요.'), terms, save(PAID[a], r, { name: 'go:book', with: { paid: a }, side: [btn(PAID[b], { do: 'savePanel', key: r.key, paid: b }, { key: 'b:paid' })] })];
};
/* 일부를 먼저 건넨 주문은 그날보다 이른 날로 적을 수 없다 */
const early = (on, from, t) => (on && on < from ? para(`앞서 ${onDay(from, t)} 일부를 건넸습니다. 그날부터 오늘 사이로 적어 주세요.`, 'tip bad') : null);
const baseDay = c => c.w.finance.base?.date || '';
const PANELS = {
  payPart(c, r) {
    const t = c.w.today, f = c.form(at(r, 'pay'), () => ({ add: '', on: t, due: r.due || '' })), p = payPreview(r, numOf(f.add)), n = at(r, 'pay'), from = paidFrom([r], t, baseDay(c)), late = p.ok ? paidSay(f.on, from, t) : '';
    return [h('div', { cls: 'fs' }, field(`${n}|add`, '이번에 받은 돈', f.add, { num: true, unit: '원', max: 15 }), field(`${n}|on`, '받은 날', f.on, { type: 'date', min: from, until: t }), p.ok && p.left > 0 && !r.payments.length ? field(`${n}|due`, '나머지를 받기로 한 날', f.due, { type: 'date' }) : null),
      f.add ? para(late || p.text, p.ok && !late ? 'tip' : 'tip bad') : null, save('이렇게 적기', r, { off: !p.ok || !!late })];
  },
  unpaid(c, r) {
    const t = c.w.today, n = at(r, 'due'), f = c.form(n, () => ({ due: r.due > t ? r.due : r.date > t ? r.date : addDay(t, 1) }));
    return [h('div', { cls: 'fs' }, field(`${n}|due`, '받기로 한 날', f.due, { type: 'date', min: t })), f.due && f.due < t ? para('받기로 한 날은 오늘이나 그 뒤로 골라 주세요.', 'tip bad') : para(`${r.paid === null ? '저장하면 지금까지 받은 돈은 0원으로 적습니다. ' : ''}그날이 되면 오늘 목록에서 알려 드립니다.`, 'tip'),
      save('이 날 받기로 했어요', r, { off: !(f.due >= t) || (f.due === r.due && r.paid !== null), side: r.due || r.paid === null ? [btn('아직 안 정했어요', { do: 'savePanel', key: r.key, none: true }, { key: 'b:none' })] : [] })];
  },
  /* 나눠 받기. 잔금은 나머지라 비율을 묻지 않는다 */
  plan(c, r) {
    const n = at(r, 'plan'), f = c.form(n, () => planStart(r, c.w.today)), p = planOf(r, f), part = (k, label) => [field(`${n}|${k}`, label, f[k], { num: true, unit: '%', max: 2 }), field(`${n}|${k}On`, `${label} 받을 날`, f[`${k}On`], { type: 'date' })];
    return [h('div', { cls: 'fs' }, part('first', '계약금'), f.three ? part('mid', '중도금') : null, fact('잔금', p.ok ? `나머지 ${p.plan.at(-1).rate}%` : '나머지'), field(`${n}|lastOn`, '잔금 받을 날', f.lastOn, { type: 'date' }), tick(`${n}|three`, '중도금도 받기', f.three)),
      para(p.ok ? `${p.text}입니다.${r.paid + p.back > 0 ? ` 이미 받은 ${won(r.paid + p.back)}은 앞의 것부터 채웁니다.${p.back ? ` 그 가운데 ${won(p.back)}은 돌려드렸습니다.` : ''}` : r.paid === null ? ' 앞서 받은 돈은 없는 것으로 적으니, 있으면 받은 돈부터 적어 주세요.' : ''} 받을 날이 되면 오늘 목록에서 알려 드립니다.` : p.text, p.ok ? 'tip' : 'tip bad'),
      save('이렇게 나눠 받기', r, { off: !p.ok, side: r.payments.length ? [btn('나눠 받지 않기', { do: 'savePanel', key: r.key, clear: true }, { key: 'b:clear' })] : [] })];
  },
  /* 고쳐 달라는 요청 세기. 처음에는 몇 번까지 그냥 해 드리는지 정하고, 그 뒤로는 한 번씩 적는다 */
  revision(c, r) {
    const n = at(r, 'revision'), k = r.rework, last = k || lastRework(c.w), f = c.form(n, () => ({ mode: '', free: String(last?.free ?? 2), price: String(last?.price ?? ''), count: String(Math.max(0, (k?.used || 0) - 1)), why: '잘못 셈' })), free = numOf(f.free), price = numOf(f.price), count = numOf(f.count), floor = r.billed ? k.free + r.billed : 0;
    if (!k || f.mode === 'base') return [para('몇 번까지 그냥 고쳐 드릴지 정해 두면, 넘긴 횟수와 더 받을 돈을 세어 드립니다.'), h('div', { cls: 'fs' }, field(`${n}|free`, '그냥 해 드리는 횟수', f.free, { num: true, unit: '번', max: 3 }), field(`${n}|price`, '그 뒤로 한 번에', f.price, { num: true, unit: '원', max: 13 })),
      save(k ? '기준 바꾸기' : '이렇게 정하기', r, { side: k ? [undoMode(r)] : [], off: free === null || free < 0 || !(price > 0) || (k && free === k.free && price === k.price) })];
    if (f.mode === 'fix') return [h('div', { cls: 'fs' }, field(`${n}|count`, '실제로 고친 횟수', f.count, { num: true, unit: '번', max: 3 }), field(`${n}|why`, '바로잡는 까닭', f.why, { max: 80 })), floor ? para(`손님이 승인한 추가 비용이 있어 ${num(floor)}번보다 적게는 바꿀 수 없습니다.`, 'tip') : null,
      save('횟수 바로잡기', r, { side: [undoMode(r)], off: count === null || count < floor || count >= k.used || !f.why.trim(), with: { fix: true } })];
    return [para(`지금까지 ${num(k.used)}번 고쳤습니다. ${num(k.free)}번까지는 그냥 해 드리고, 그 뒤로는 한 번에 ${won(k.price)}입니다.`), para(k.used >= k.free ? `이번에 고치면 ${won(k.price)}을 더 받습니다.` : k.free - k.used === 1 ? '이번까지 그냥 해 드리고, 다음부터 추가 비용을 받습니다.' : `이번에 고쳐도 ${num(k.free - k.used - 1)}번 더 그냥 해 드릴 수 있습니다.`, 'tip'),
      save(k.used ? '한 번 더 고쳤어요' : '한 번 고쳤어요', r, { with: { add: true }, side: [k.used > floor ? btn('횟수 바로잡기', { do: 'panelMode', key: r.key, mode: 'fix' }, { key: 'b:fix' }) : null, r.billed ? null : btn('기준 바꾸기', { do: 'panelMode', key: r.key, mode: 'base' }, { key: 'b:base' })] })];
  },
  /* 늦어질 때. 뒤의 주문과 겹치는지와 대신 되는 시각을 보고, 손님이 고른 시각은 조건 바꾸기로 잇는다. 셈은 본체가 한다 */
  delay(c, r) {
    const n = at(r, 'delay'), f = c.form(n, () => ({ by: '1', unit: '60', of: 0, got: null, said: '' })), g = f.got, wait = f.of !== lateOf(f), when = s => `${dayKo(s.slice(0, 10), c.w.today)} ${s.slice(11)}`;
    return [h('div', { cls: 'fs' }, field(`${n}|by`, '얼마나 늦어지나요', f.by, { num: true, max: 4 }), field(`${n}|unit`, '단위', f.unit, { options: SPANS })),
      f.said ? para(f.said, 'tip bad') : !g ? para('뒤의 주문과 겹치는지 보고 있습니다.', 'tip') : [rowTable([['지금 약속', when(g.from)], ['늦어지면', when(g.to)], ...g.clashes.map(x => [x.item, `${when(x.at)}, ${x.why}`, 'bad'])]),
        g.options.length ? [h('h3', { key: 'alt', cls: 'sec' }, '대신 되는 시각'), h('div', { key: 'alts', cls: 'do' }, g.options.map(x => btn(when(x), { do: 'moveTo', key: r.key, at: x }, { off: wait, key: `m:${x}` }))), para(r.parts?.length?'시각을 누르면 남은 약속 바꾸기가 열립니다.':'손님이 고른 시각을 누르면 그 시각을 넣은 채로 조건 바꾸기가 열립니다.', 'tip')] : g.monthEnd ? para('이달 안에 대신 제안할 시간이 없습니다. 다음 달 주문은 별도로 확인해 주세요.', 'tip') : g.known ? para('사흘 안에는 대신 되는 시각이 없습니다.', 'tip') : para('영업시간과 준비시간을 적어 두면 대신 되는 시각도 찾아 드립니다. 새 견적의 「되는 시간 보기」에 적는 예가 있습니다.', 'tip'),
        draftBox({ label: '손님께 보낼 글', text: g.draft })],
      h('div', { key: 'save', cls: 'do' }, btn('글 복사', copyOf({ text: g?.draft || '' }, r), { go: true, off: !g || wait || !!f.said, key: 'go:late' }), btn('닫기', { do: 'closePanel' }, { text: true, key: 'b:close' }))];
  },
  bill: (c, r) => billBox(c, r.code),
  fix(c, r) {
    const n = at(r, 'fix'), f = c.form(n, () => ({ paid: String(r.paid ?? 0), why: '잘못 적음' })), v = numOf(f.paid), ok = v !== null && v >= 0 && v <= r.amount;
    return [h('div', { cls: 'fs' }, field(`${n}|paid`, '지금까지 받은 돈 합계', f.paid, { num: true, unit: '원', max: 15 }), field(`${n}|why`, '고치는 까닭', f.why, { max: 80 })), ok ? null : para(`0원에서 ${won(r.amount)} 사이로 적어 주세요.`, 'tip bad'), save('합계 고치기', r, { off: !ok || v === r.paid || !f.why.trim() })];
  },
  /* 일부만 먼저 건넬 때. 이번에 건넨 수량과 남은 것을 건넬 날을 함께 적는다 */
  partly(c, r, x) {
    const t = c.w.today, n = at(r, 'partly'), f = c.form(n, () => partStart(r, t)), p = partOf(r, f, t, wholeOf(x)), open = r.goods.map((g, i) => [g, i]).filter(([g]) => g.left);
    return [h('div', { cls: 'fs' }, open.map(([g, i]) => field(`${n}|q${i}`, r.goods.length > 1 ? `건넨 ${g.item}` : '이번에 건넨 수량', f[`q${i}`] ?? '', { num: true, unit: g.unit || '개', max: 3, note: `${r.parts.length ? '남은 것' : '모두'} ${countKo(g.left, g)}` })), field(`${n}|on`, '건넨 날', f.on, { type: 'date', until: t }),
      field(`${n}|next`, '남은 것을 건넬 날', f.next, { type: 'date', min: t }), field(`${n}|time`, '시각', f.time, { type: 'time' })),
    para(p.text, p.ok || p.soft ? 'tip' : 'tip bad'), save('일부만 건넸다고 적기', r, { off: !p.ok })];
  },
  /* 남은 것을 하지 않기로 했을 때. 모두 얼마로 하기로 했는지 적으면 더 받을 돈이나 돌려드릴 돈을 셈한다 */
  restOff(c, r) {
    const n = at(r, 'restOff'), f = c.form(n, () => restStart(r, orderOf(c.w, r.id))), p = restPlan(r, f);
    return [para(`남은 ${josa(totalKo(r.left, r), '을/를')} 하지 않고 이 주문을 끝냅니다. 건넨 만큼의 값을 넣어 두었으니, 손님과 다르게 정하셨으면 고쳐 주세요.`),
      h('div', { cls: 'fs' }, field(`${n}|amount`, '모두 얼마로 하기로 했나요', f.amount, { num: true, unit: '원', max: 15, note: r.returns.length ? '앞서 환불한 돈은 뺀 값입니다.' : '' }), field(`${n}|why`, '까닭', f.why, { max: 80 }), p.refund ? tick(`${n}|back`, `${won(p.refund)} 돌려드렸어요`, f.back) : null),
      para(p.text, p.value ? 'tip' : 'tip bad'), save('남은 것 없이 끝내기', r, { off: !p.ok, bad: true })];
  },
  /* 건넨 것 가운데 일부를 환불했을 때 */
  giveBack(c, r) {
    const t = c.w.today, n = at(r, 'giveBack'), f = c.form(n, () => ({ ...backStart(r, t), ref: refOf('R', t, c.now()) })), o = orderOf(c.w, r.id), p = backPlan(r, o, f, t, baseDay(c));
    const many = r.goods.length > 1, about = x => refundPart(r, x, t, o?.rate), line = r.returnable.find(x => refundKey(x) === p.choice), at1 = line && about(line);
    return [h('div', { cls: 'fs' }, r.returnable.length > 1 ? field(`${n}|item`, '환불한 품목', p.choice, { wide: true, options: r.returnable.map(x => [refundKey(x), x.from == null ? `${x.item}, 한 개 ${about(x).unit}` : `${many ? `${x.item}, ` : ''}한 개 ${about(x).unit}, ${about(x).where} (${num(x.qty)}개)`]) }) : null, field(`${n}|qty`, '환불한 수량', f.qty, { num: true, unit: '개', max: 3, note: `${at1?.past ? '아직 환불하지 않은 것' : '건넨 것'} ${num(p.most)}개${at1 ? `, ${at1.price}, ${at1.where}` : ''}` }), field(`${n}|amount`, '돌려드린 돈', p.amount, { num: true, unit: '원', max: 15, note: `${won(p.cap)}까지` }),
      field(`${n}|on`, '돌려드린 날', f.on, { type: 'date', min: p.since, until: t }), field(`${n}|why`, '까닭', f.why, { max: 80 })), para(p.text, p.ok ? 'tip' : 'tip bad'), save('환불했다고 적기', r, { off: !p.ok })];
  },
  hand(c, r) {
    const t = c.w.today, n = at(r, 'hand'), rest = restOf(r), from = handFrom(r), f = c.form(n, () => ({ on: r.date < t ? r.date : t, rest: false }));
    return [h('div', { cls: 'fs' }, field(`${n}|on`, '건넨 날', f.on, { type: 'date', min: from, until: t }), rest > 0 ? tick(`${n}|rest`, `${r.paid ? '남은 ' : ''}${won(rest)}도 받았어요`, f.rest) : null), early(f.on, from, t), save('건넸다고 적기', r, { off: !f.on || f.on > t || f.on < from })];
  },
  fixDate(c, r) {
    const t = c.w.today, n = at(r, 'date'), from = handFrom(r, true), f = c.form(n, () => ({ on: r.done, why: '날짜를 잘못 적음' }));
    return [h('div', { cls: 'fs' }, field(`${n}|on`, '실제로 건넨 날', f.on, { type: 'date', min: from, until: t }), field(`${n}|why`, '고치는 까닭', f.why, { max: 80 })), early(f.on, from, t), save('건넨 날 고치기', r, { off: !f.on || f.on > t || f.on < from || f.on === r.done || !f.why.trim() })];
  },
  cost(c, r) {
    const n = at(r, 'cost'), was = r.expense, f = c.form(n, () => Object.fromEntries(COSTS.map(([k]) => [k, String((was ? was[k] : k === 'hour' ? lastHour(c.w) : '') || '')]))), p = costPreview(f, r.amount);
    return [h('div', { cls: 'fs' }, COSTS.map(([k, label, unit]) => field(`${n}|${k}`, label, f[k], { num: true, unit, max: unit === '분' ? 6 : 13 }))), para(p.text || '없는 칸은 비워 두면 됩니다.', p.text && !p.ok ? 'tip bad' : 'tip'),
      !was && spentOn(c.w, r.id) !== null ? para('지금은 업무 폴더의 원가 시트로 셈하고 있습니다. 여기에 적으면 적은 값으로 셈합니다.', 'tip') : null,
      save(was ? '비용 고치기' : '든 비용으로 적기', r, { off: !p.ok, side: was ? [btn('적은 비용 지우기', { do: 'savePanel', key: r.key, clear: true }, { key: 'b:clear' })] : [] })];
  },
  /* 취소하기 전에 이미 쓴 돈까지 견주어 볼 수 있다. 셈해 볼 뿐이고 장부에는 적지 않는다 */
  cancel(c, r) {
    const n = at(r, 'cancel'), e = r.expense, f = c.form(n, () => ({ back: '', mode: '', spent: String((e ? e.material + e.extra : 0) || ''), saved: '' })), v = numOf(f.back), ok = !r.paid || (v !== null && v >= 0 && v <= r.paid), p = ok ? lossOf(f, r.paid || 0, r.paid ? v : 0) : { soft: true, text: '돌려드린 돈을 먼저 적어 주세요.' };
    return [para(`취소하면 비워 둔 자리가 풀리고, 손님이 받은 주소로는 더 답할 수 없습니다.${r.paid ? ` 받은 돈 ${won(r.paid)} 가운데 돌려드린 돈을 적어 주세요. 돌려드리지 않았으면 0을 적습니다.` : ''}`),
      r.paid || f.mode ? h('div', { cls: 'fs' }, r.paid ? field(`${n}|back`, '돌려드린 돈', f.back, { num: true, unit: '원', max: 15 }) : null, f.mode ? [field(`${n}|spent`, '이미 쓴 돈', f.spent, { num: true, unit: '원', max: 15 }), field(`${n}|saved`, '그중 돌려받을 수 있는 돈', f.saved, { num: true, unit: '원', max: 15 })] : null) : null,
      f.mode ? para(p.text, p.ok || p.soft ? 'tip' : 'tip bad') : btn('이미 쓴 돈이 있으면 얼마가 남는지 보기', { do: 'panelMode', key: r.key, mode: 'loss' }, { text: true, icon: 'down', key: 'b:loss' }), save('주문 취소하기', r, { off: !ok, bad: true })];
  },
  agree: (c, r, p) => settle(c, r, p),
  /* 확정하려는데 그사이 자리가 찼거나 쉬는 날이 됐을 때. 까닭을 보이고, 그래도 받기로 하셨으면 그대로 확정한다. 까닭을 본 뒤에 견적이 바뀌었으면(of) 앞 견적의 말이라 누르지 못한다 */
  anyway(c, r) {
    const f = c.form(at(r, 'anyway'));
    return [para(f.reason), para('이미 약속하셨거나 맞출 수 있으면 이대로 확정하셔도 됩니다.'), save('그래도 예약 확정', r, { off: !f.value || f.of !== ask(r).version, name: 'go:book' })];
  },
  answer: (c, r, p) => [replies('손님이 뭐라고 하셨나요?', p.said, r, true, btn('닫기', { do: 'closePanel' }, { text: true, key: 'b:close' })), p.payAsk ? para('조건에 돈 이야기가 있어 확정하기 전에 한 번 더 여쭙니다.', 'tip') : null],
  reply(c, r, p) {
    const n = at(r, 'reply'), f = c.form(n, () => ({ text: '', got: null, of: 0 })), got = gotOf(r, f), on = askedOf(r, c.w) || r, yes = got?.status === 'confirmed';
    return [field(`${n}|text`, '손님이 확인 주소에서 보낸 답', f.text, { rows: 4, max: 6000, wide: true, hint: '손님이 보낸 글 전체를 붙여 넣어 주세요' }),
      got?.status === 'change' ? [para('손님이 바꿔 달라고 하셨습니다. 적으면 이 말을 넣은 채로 조건 바꾸기가 열립니다.'), draftBox({ label: '손님의 말', text: got.message })] : got ? para(`${r.amend ? '바꾼 견적' : '이 견적'}에 대한 답이 맞습니다. ${orderName(on)}, ${whenKo(on, c.w.today)}, ${won(on.amount)}입니다.`) : null,
      yes && (p.payAsk || p.excess) ? settle(c, r, p)
        : got ? save(yes ? '예약 확정하기' : '바꿔 달라는 답으로 적기', r, { name: 'go:book' }) : save('답 확인하기', r, { do: 'checkReply', off: !f.text.trim() })];
  },
  memo(c, r) {
    const n = at(r, 'memo'), people = c.w.customers, f = c.form(n, () => ({ who: r.code || (people.length ? '' : '+'), code: '', memo: '', from: r.channel || '' })), one = people.find(x => x.code === f.who), spots = [...new Set(c.w.rows.map(x => x.channel).filter(Boolean))], v = memoOf(f, r), say = v.fresh ? nameSay(v.code, people) : '';
    return [h('div', { cls: 'fs' }, field(`${n}|who`, '손님', f.who, { options: [['', '적지 않음'], ...people.map(x => [x.code, x.code]), ['+', '새 손님']] }), f.who === '+' ? field(`${n}|code`, '알아볼 이름', f.code, { max: 28, hint: '단골 01' }) : null,
      f.who === '+' ? field(`${n}|memo`, '메모', f.memo, { max: 300, wide: true, hint: '견과류를 못 드심' }) : null, field(`${n}|from`, '어디서 알고 오셨나요', f.from, { max: 30, hint: '인스타그램', list: spots.length ? 'wk-from' : '' })),
      h('datalist', { key: 'dl', id: 'wk-from' }, spots.map(x => h('option', { key: x, value: x }))), one?.memo ? para(one.memo) : null,
      para(say || '이 PC에만 남고 손님께는 보이지 않습니다. 전화번호 같은 연락처는 적지 않습니다.', say ? 'tip bad' : 'tip'), save(v.fresh ? '새 손님으로 적기' : '저장', r, { off: !!say || (!v.who && !v.from) || (f.who === '+' && !v.fresh && !!f.memo.trim()) })];
  },
  phone: phonePanel,
  remove: (c, r) => [para('이 주문의 예약과 회신, 받은 돈 기록이 함께 사라집니다. 이 일은 되돌릴 수 없습니다.'), save('이 주문 지우기', r, { bad: true })],
};

/* 손님 칸에서 바뀐 것: 새 손님(fresh)인지, 손님(who)과 알고 오신 곳(from)이 달라졌는지 */
const memoOf = (f, r) => { const fresh = f.who === '+' && !!f.code.trim(); return { fresh, code: fresh ? f.code.trim() : f.who, who: fresh || (f.who !== '+' && f.who !== (r.code || '')), from: f.from.trim() !== (r.channel || ''), at: f.from.trim() }; };

/* ── 누른 일 ── */
/* 본체가 써 둔 글(다시 연락할 글, 확인 글)을 복사한다 */
const copyDraft = async (c, r) => { if (await c.copy(r.draft, still(r))) { c.s.copied = mark(r); c.toast(SAID); } };
const key = r => ({ id: r.id, version: r.version });
/* 손님의 답과 주소는 손님이 보고 있는 견적의 판으로 주고받는다. 조건을 바꾸는 중이면 바꾼 견적의 것이다 */
const ask = r => ({ id: r.id, version: r.amend?.version ?? r.version });
/* 붙여 넣어 확인한 답. 확인한 뒤에 견적이 바뀌었으면 앞 견적의 답이라 다시 확인하게 한다 */
const gotOf = (r, f) => (f.of === ask(r).version ? f.got : null);
const look = r => w => w.rows.find(x => x.id === r.id && x.version === r.version);
/* 저장이 끝나면 그 칸(name)을 닫고 적던 값을 비운다. 안 되면 그대로 두어 고쳐 다시 누르게 한다.
   칸 밖의 단추로 한 일이면 열어 둔 다른 칸에 적던 글은 비우지 않고, 그 칸이 아직 쓸 데가 있으면 연 채로 둔다 */
const FORMS = Object.freeze({ payPart: 'pay', unpaid: 'due', fixDate: 'date' });
/* 이 주문을 다 건넸다고 적는 단추. 「더 하기」에 접혀 있으면 그 자리까지 말하고, 돈까지 받았다고 적는 단추와 건네기만 적는 단추가 함께 서면 둘을 갈라 말한다 */
const wholeOf = p => {
  const top = [p.go, ...p.side], name = act => top.find(x => x?.act === act)?.label, both = name('deliver'), only = name('handOnly'), fold = p.more.find(x => x.act === 'hand')?.label;
  return both && only ? `돈도 받으셨으면 「${both}」를, 아직이면 「${only}」를` : both || only ? `「${both || only}」를` : name('hand') ? `「${name('hand')}」를` : fold ? `「더 하기」의 「${fold}」를` : '';
};
const formAt = (r, name) => at(r, FORMS[name] || name);
async function finish(c, r, done, name = '') {
  if (!(await done)) return false;
  const next = rowOf(c.w, r.key), p = next && plan(c, next), left = c.panel;
  if (name) { c.drop(formAt(r, name)); c.drop(at(r, 'back')); } else if (left && p && c.typed(formAt(r, left)) && [...p.side, ...p.more, ...p.answer].some(x => x.act === left)) { c.focusPanel(left); return true; }
  c.open('');
  return true;
}
const put = (c, r, name, f, ok) => finish(c, r, c.run(() => c.daily('ledger', { ...key(r), ...(ASK[name] || ASK_MORE[name])(r, f, { today: c.w.today, o: orderOf(c.w, r.id), base: baseDay(c) }), approved: true }, { look: look(r) }), ok), PANELS[name] ? name : '');
const own = (c, a) => { const r = rowOf(c.w, a.key || c.sel); return r?.own ? r : null; };
/* 열자마자 본체에 묻는 칸. 답이 와서 길어지면 아래 단추까지 보이게 옮긴다 */
const READS = { delay: (c, r) => askDelay(c, r), bill: (c, r) => billRead(c, r.code, r.done?.slice(0, 7)) };
/* 본체나 휴대폰에서 받은 것이 들어 있어, 손으로 적지 않았어도 버리지 않는 칸 */
const KEPT = new Set(['delay', 'bill', 'reply', 'phone']);
const opener = name => async (c, a) => {
  const r = own(c, a);
  if (!r) return;
  if (c.sel !== r.key) c.pick(r.key);
  const shut = c.panel === name, n = formAt(r, name);
  // 다시 열면 늘 그 칸의 처음 모습부터 보인다. 적던 값은 그대로 두고, 손대지 않은 칸은 지금 값으로 새로 채운다
  if (!shut && !KEPT.has(name)) { c.renew(n); if (c.forms[n]?.mode) c.forms[n].mode = ''; }
  c.open(shut ? '' : name);
  if (shut || !READS[name]) return;
  await READS[name](c, r);
  if (c.sel === r.key && c.panel === name) c.showPanel(name);
};
const with_ = fn => async (c, a, e) => { const r = own(c, a); if (r) { if (c.sel !== r.key) c.pick(r.key); await fn(c, r, a, e); } };

const booked = r => (r.amend ? '바꾼 조건으로 확정했습니다.' : '예약을 확정했습니다.');
/* 손님의 답을 적는다. 그 날과 시각이 가게 규칙에 걸리면 본체가 적지 않고 까닭(ask)을 돌려준다. 그 까닭을 보이고 그래도 하실지 여쭙는다 */
async function accept(c, r, value, ok, name) {
  let held = null;
  const done = await finish(c, r, c.run(async () => {
    held = (await c.studio('accept', { agreed: [], ...ask(r), approved: true, ...value }, { look: look(r) })).response?.ask || null;
    if (held) throw Error('');
  }, ok), name);
  if (held) {
    // 되묻는 칸에서 누르신 뒤 또 걸리는 것이 생겨도, 다 끝나면 비울 칸은 처음 누르신 그 칸이다
    const first = name === 'anyway' ? c.form(at(r, 'anyway'))?.from : name;
    c.drop(at(r, 'anyway'));
    c.form(at(r, 'anyway'), () => ({ of: ask(r).version, reason: held.reason, value: { ...value, agreed: [...(value.agreed || []), ...held.agree] }, ok, from: first }));
    c.open('anyway');
  }
  return done;
}
const confirm = (c, r, extra = {}, name = '') => accept(c, r, { manual: true, ...extra }, booked(r), name);
async function askDelay(c, r) {
  const f = c.form(at(r, 'delay')), minutes = lateOf(f), same = () => lateOf(f) === minutes;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10080) { f.said = '1분에서 7일 사이로 적어 주세요.'; c.draw(); return; }
  await c.quiet(async () => {
    try { const { response } = await c.daily('growth', { ...key(r), op: 'delay', minutes }, { look: look(r) }); if (same()) Object.assign(f, { got: response, of: minutes, said: '' }); } catch (e) { if (!e.message) throw e; if (same()) f.said = e.message; }
  });
}
import {afterBox,afterActs,visitAt} from './solio-work-after.mjs';
export const ordersActs = {
  ...afterActs,
  ...quoteActs, ...cardActs,
  filter: (c, a) => { c.s.filter = c.s.filter === a.key ? '' : a.key; c.follow(); },
  clearFind: c => { c.s.filter = c.s.q = ''; c.follow(); },
  more: (c, a, e) => { const r = own(c, a); if (r) c.menu(menuOf(r, plan(c, r).more), e); },
  pastAll: c => { c.s.past = true; c.draw(); },
  panelMode: with_((c, r, a) => { c.form(at(r, c.panel)).mode = a.mode; c.draw(); c.focusPanel(c.panel); }),
  moveTo: with_((c, r, a) => { c.drop(at(r, 'delay')); if(r.parts?.length)visitAt(c,r,a.at);else quoteMove(c, r.id, a.at.slice(0, 10), a.at.slice(11)); }),
  ...Object.fromEntries(['payPart', 'unpaid', 'plan', 'revision', 'delay', 'bill', 'fix', 'hand', 'fixDate', 'cost', 'partly', 'restOff', 'giveBack', 'cancel', 'reply', 'answer', 'memo', 'phone', 'remove'].map(name => [name, opener(name)])),
  ...Object.fromEntries(Object.entries(phoneActs).map(([name, fn]) => [name, with_(fn)])),
  logAll: with_((c, r) => { c.form(at(r, 'log')).all = true; c.draw(); }),
  copyQuote: with_(async (c, r) => {
    const w = c.w, at = c.here();
    if (!askedOf(r, w)) return;
    await c.run(async () => {
      const { response } = await c.studio('link', ask(r), { look: look(r) });
      if (await c.copy(askText(r, w, response.link), still(r), at)) { c.s.copied = mark(r); c.toast(`${r.amend ? '바꾼 견적 글' : '견적 글'}을 복사했습니다. 손님께 보내 주세요.`); }
    }, '');
  }),
  copyFollow: with_(copyDraft),
  copyEve: with_(copyDraft),
  copyNote: with_(async (c, r, a) => { if (await c.copy(a.text, still(r))) c.toast(SAID); }),
  sent: with_((c, r) => put(c, r, 'sent', {}, '보냈다고 적었습니다. 이틀 동안 답이 없으면 알려 드립니다.')),
  follow: with_((c, r, a) => put(c, r, 'follow', a, a.result === 'done' ? '다시 연락했다고 적었습니다.' : '이 견적은 더 재촉하지 않습니다.')),
  eve: with_((c, r) => put(c, r, 'eve', {}, '약속을 확인했다고 적었습니다.')),
  agree: with_((c, r) => { const p = plan(c, r); return p.payAsk || p.excess ? c.open('agree') : confirm(c, r); }),
  together: with_((c, r) => collectFor(c, r.code)),
  drop: with_((c, r) => finish(c, r, c.run(() => c.studio('remove', { ...ask(r), discard: true, approved: true }, { look: look(r) }), '바꾸지 않기로 했습니다. 앞서 약속한 조건 그대로입니다.'))),
  decline: with_((c, r) => put(c, r, 'decline', {}, '진행하지 않는 주문으로 적었습니다.')),
  pay: with_((c, r, a) => put(c, r, 'pay', a, `${won(a.add)} 받았다고 적었습니다.`)),
  deliver: with_((c, r, a) => put(c, r, 'deliver', a, a.rest ? `${won(restOf(r))} 받고 건넸다고 적었습니다.` : '건넸다고 적었습니다.')),
  handOnly: with_((c, r, a) => put(c, r, 'handOnly', a, `건넸다고 적었습니다. 받을 돈 ${won(restOf(r))}은 계속 챙겨 드립니다.`)),
  checkReply: with_(async (c, r) => {
    const f = c.form(at(r, 'reply')), text = f.text;
    await c.run(async () => { const { response } = await c.studio('check', { ...ask(r), reply: text }, { look: look(r) }); if (f.text === text) Object.assign(f, { got: response.reply, of: ask(r).version }); }, '');
  }),
  savePanel: with_(async (c, r, a) => {
    const name = c.panel, f = c.forms[formAt(r, name)], t = c.w.today, money = a.paid ? agreeWith(plan(c, r), a.paid, c.forms[at(r, 'back')]?.ref) : {};
    if (name === 'payPart') return put(c, r, name, f, `${won(numOf(f.add))} 받았다고 적었습니다.`);
    if (name === 'unpaid') { const due = a.none ? '' : f.due; return put(c, r, name, { due }, due ? `${onDay(due, t)} 받기로 적었습니다.` : '받을 날은 정하지 않은 것으로 적었습니다.'); }
    if (name === 'plan') return put(c, r, name, { ...f, clear: a.clear }, a.clear ? '나눠 받지 않고 한 번에 받기로 적었습니다.' : '나눠 받기로 적었습니다. 받을 날이 되면 알려 드립니다.');
    if (name === 'revision') {
      const k = r.rework, v = a.add ? { add: true, used: k.used } : a.fix ? { correct: true, approved: true, used: k.used, count: numOf(f.count), reason: f.why.trim() } : { free: numOf(f.free), price: numOf(f.price) };
      if (!await c.run(() => c.daily('growth', { ...key(r), op: 'revision', ...v }, { look: look(r) }), a.add ? `${num(k.used + 1)}번째 고친 것으로 적었습니다.` : a.fix ? `고친 횟수를 ${num(v.count)}번으로 바로잡았습니다.` : '기준을 정했습니다. 고칠 때마다 한 번씩 눌러 주세요.')) return false;
      c.drop(at(r, name));
      // 기준을 처음 정했으면 닫지 않고, 바로 한 번 적을 수 있게 둔다
      if (k) c.open(''); else { c.draw(); c.focusPanel(name); }
      return true;
    }
    if (name === 'fix') return put(c, r, name, f, '받은 돈 합계를 고쳤습니다.');
    if (name === 'hand') return put(c, r, name, f, `${onDay(f.on, t)} 건넸다고 적었습니다.`);
    if (name === 'fixDate') return put(c, r, name, f, '건넨 날을 고쳤습니다.');
    if (name === 'partly') { const p = partOf(r, f, t); return put(c, r, name, f, `${josa(totalKo(p.n, r), '을/를')} 건넸다고 적었습니다. 남은 ${josa(totalKo(p.left, r), '은/는')} ${onDay(p.next, t)} 다시 알려 드립니다.`); }
    if (name === 'restOff') return put(c, r, name, f, '남은 것 없이 끝낸 주문으로 적었습니다.');
    if (name === 'giveBack') { const p = backPlan(r, orderOf(c.w, r.id), f, t, baseDay(c)); return put(c, r, name, f, `${won(p.value.amount)} 돌려드렸다고 적었습니다.`); }
    if (name === 'cancel') return put(c, r, name, f, '주문을 취소했습니다.');
    if (name === 'cost') { const p = costPreview(f, r.amount); return finish(c, r, c.run(() => c.daily('growth', { ...key(r), op: 'cost', ...(a.clear ? { clear: true } : p.value) }, { look: look(r) }), a.clear ? '적은 비용을 지웠습니다.' : `든 비용을 적었습니다. ${p.left < 0 ? `주문 금액보다 ${won(-p.left)} 더 들었습니다.` : `${won(p.left)} 남습니다.`}`), name); }
    if (name === 'agree') return confirm(c, r, money, name);
    if (name === 'anyway') { const ok = await accept(c, r, f.value, f.ok, name); if (ok && f.from) c.drop(formAt(r, f.from)); return ok; }
    if (name === 'reply') {
      const got = gotOf(r, f), asked = got?.status === 'change' ? got.message : '';
      const ok = await accept(c, r, { reply: f.text, ...money }, asked ? '바꿔 달라는 답으로 적었습니다.' : booked(r), name);
      if (ok && asked) await quoteEdit(c, r.id, asked);
      return ok;
    }
    if (name === 'memo') {
      const v = memoOf(f, r);
      return finish(c, r, c.run(async () => {
        // 손님을 적은 일은 바로 되돌릴 수 있게 맨 뒤에 적는다
        if (v.from) await c.daily('growth', { ...key(r), op: 'tag', channel: v.at }, { look: look(r) });
        if (v.fresh) await c.daily('ledger', { op: 'customer', code: v.code, memo: f.memo.trim(), edit: false }, { look: look(r) });
        if (v.who) await c.daily('ledger', { ...key(r), op: 'link', code: v.code }, { look: look(r) });
      }, v.who ? (v.code ? `${v.code} 손님의 주문으로 적었습니다.` : '손님 표시를 지웠습니다.') : v.at ? '알고 오신 곳을 적었습니다.' : '알고 오신 곳을 지웠습니다.'), name);
    }
    if (name === 'phone') return finish(c, r, phoneSave(c, r), name);
    if (name === 'remove') return c.run(() => c.studio('remove', { ...key(r), approved: true, confirmed: !!r.confirmed, change: !!orderOf(c.w, r.id)?.change }, { look: look(r) }), '주문 기록을 지웠습니다.');
  }),
};
export function ordersField(c, form, name, value, fast) {
  recordField(c, form, name);
  if (form.startsWith('care:') && name !== 'sure') {
    const f = c.forms[form];
    f.sure = false;
    if (name === 'item' && form.endsWith(':offerRest')) {
      const r = c.w.rows.find(x => x.id === c.sel);
      const price = r?.residualChanges?.findLast(x => x.item === value)?.price ?? r?.goods?.find(x => x.item === value)?.price;
      f.price = String(price ?? '');
    }
  }
  if (form.startsWith('q:')) return quoteField(c, form, name, value, fast);
  if (form.startsWith('bill:')) return void billRead(c, form.slice(5));
  if (form.startsWith('giveBack:')) { const f = c.forms[form]; if (name === 'amount') f.own = true; if (name === 'item') f.qty = '1'; if (name === 'item' || name === 'qty') Object.assign(f, { own: false, amount: '' }); return; }
  // 금액을 바꾸면 돌려드릴 돈도 바뀐다. 앞 금액에 켠 확인을 새 금액에 물려주지 않는다
  if (form.startsWith('restOff:') && name === 'amount') c.forms[form].back = false;
  if (form.startsWith('reply:') && name === 'text') c.forms[form].got = null;
  if (form.startsWith('delay:')) { const late = rowOf(c.w, form.slice(6)); c.forms[form].said = ''; if (late) c.later(form, 350, () => askDelay(c, late)); return; }
  if (!form.startsWith('step:')) return;
  // 준비는 누르는 대로 켜지고, 저장이 안 되면 제자리로 돌아온다
  const r = rowOf(c.w, form.slice(5)), done = () => { const f = c.forms[form]; if (f && f[name] === value) { delete f[name]; if (!Object.keys(f).length) c.drop(form); } };
  if (r) void c.quiet(() => c.daily('growth', { ...key(r), op: 'step', step: name, checked: value }, { look: look(r) }), done);
}
export async function ordersFile(c, kind, file) {
  if (kind !== 'phone') return false;
  await phoneFile(c, file);
  return true;
}
