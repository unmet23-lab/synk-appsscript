'use strict';
/* 시험용 카드들. 앱에는 실리지 않는다. 「보내는」 기능, 사장님이 돈과 주문을 「적는」 기능, 「점검하는」 기능이 표준에서 어떻게 도는지 보려고 둔 본보기다.
   카드를 처음 쓰시는 분은 여기서 가까운 것을 하나 골라 견주어 보시면 된다 */
const {need, oops} = require('./세상.cjs');
const {why} = need('standard/solio-why.cjs');
const won = v => { if (!Number.isInteger(v) || v <= 0) throw why('BAD_VALUE', {what: '금액'}); return v; };
const find = (d, id) => { const o = d.orders.find(x => x.id === id); if (!o) throw why('GONE'); return o; };
const paid = o => o.pays.reduce((a, b) => a + b, 0);

/* 아무 일도 하지 않는 가장 짧은 카드. 상황마다 필요한 칸만 바꿔 쓴다 */
const plainCard = (id, more) => ({id, name: id, bot: 'grant', when: ['every 5m'], reads: [], makes: '시험용', many: true, good: v => v !== null && v !== undefined, prepare: async () => [], place: 'today', says: (_, {key}) => ({title: key}),
  button: null, goes: 'none', keeps: {v: 1, empty: () => ({version: 1}), good: d => ({data: d})}, stops: [], undo: {no: '시험용'}, ...more});

/* 문의에 답장 보내기(영업 몽글) */
const replyCard = ({draft, send, went, once = false}) => ({
  id: 'reply-sample', name: '문의 답장', bot: 'guest',
  when: ['on mail', 'every 5m'],
  reads: [{say: '상품과 가격', must: true, has: d => d.prices.length > 0}],
  makes: '받은 문의마다 값이 가격표와 맞는 답장 한 통',
  many: true, good: v => typeof v?.to === 'string' && typeof v.body === 'string' && v.body.length > 10 && Number.isInteger(v.price),
  place: 'today', says: (v, {key}) => (v ? {title: `${key} 답장이 준비됐습니다`, line: v.body, rows: [['받는 분', v.to], ['값', `${v.price}원`]]} : {title: `${key} 문의`}),
  button: {say: '보내기'},
  goes: 'send', once, went,
  keeps: {v: 1, empty: () => ({version: 1, prices: [], inbox: []}), good: d => (Array.isArray(d.prices) ? {data: d} : null)},
  stops: ['SIGN_IN', 'NEED', 'RECONNECT', 'OFFLINE', 'SLOW', 'LIMIT', 'REFUSED', 'CHANGED', 'UNSURE'],
  undo: {no: '보낸 메일은 되돌릴 수 없어, 보내기 전에 받는 분과 글을 먼저 보여 드립니다.'},
  outside: {make: 'AI', press: '메일'}, limitMs: 3000,
  from: (key, d) => [d.inbox.includes(key), d.prices], // 그 문의와 가격표가 그대로면 AI를 또 부르지 않고, 바뀌었으면 옛 글을 보내지 못한다
  prepare: (ctx, d) => ctx.each(d.inbox, m => m, m => draft(ctx, m, d)),
  press: (ctx, v, key) => send(v, ctx, key),
  edits: {prices: (d, v) => ({...d, prices: v}), inbox: (d, v) => ({...d, inbox: v})},
});

/* 가게 장부(회계 유주). 적는 일은 모두 한 장부의 edits이고, 셈하고 알리는 일은 장부를 읽는 카드다 */
const book = more => ({
  id: 'shop-book', name: '가게 장부', bot: 'money', when: ['open', 'daily 00:00'], reads: [], makes: '주문마다 받을 돈과 받은 돈', many: true,
  good: v => Number.isInteger(v?.left) && v.left >= 0, place: 'shop', says: (v, {key}) => ({title: `주문 ${key}`, rows: v ? [['받으실 돈', `${v.left}원`]] : []}), button: null, goes: 'none',
  keeps: {v: 1, past: 5, empty: () => ({version: 1, orders: [], spends: []}), good: d => (Array.isArray(d.orders) ? {data: {spends: [], ...d}} : null)},
  stops: ['BAD_VALUE'], undo: {no: '적으신 것은 「방금 적은 것 되돌리기」로 되돌립니다.'},
  prepare: async (_, d) => d.orders.map(o => ({key: o.id, value: {who: o.who, total: o.total, left: o.total - paid(o), due: o.due}})),
  edits: {
    order: (d, o) => ({...d, orders: [...d.orders, {id: o.id, who: o.who, total: won(o.total), due: o.due, pays: []}]}),
    pay: (d, {id, amount}) => { const o = find(d, id); won(amount); if (paid(o) + amount > o.total) throw why('BAD_VALUE', {what: '받은 돈'}); o.pays.push(amount); return d; },
    // 한 번에 받은 돈을 여러 주문에 나눠 적기. 하나라도 틀리면 하나도 적지 않는다
    split: (d, list) => { for (const {id, amount} of list) { const o = find(d, id); won(amount); if (paid(o) + amount > o.total) throw why('BAD_VALUE', {what: '나눈 금액'}); o.pays.push(amount); } return d; },
    drop: (d, id) => { find(d, id); return {...d, orders: d.orders.filter(o => o.id !== id)}; },
    spend: (d, s) => ({...d, spends: [...d.spends, {slip: s.slip, amount: won(s.amount)}]}),
    note: (d, text) => ({...d, note: text}),
  }, ...more,
});
/* 받을 날이 된 잔금마다 안내 한 통. 장부를 읽는다 */
const dues = ({send, now, more}) => ({
  id: 'due-notice', name: '잔금 안내', bot: 'guest', when: ['change', 'daily 09:00'], uses: ['shop-book'], reads: [], makes: '받을 날이 된 잔금마다 안내 한 통', many: true,
  good: v => Number.isInteger(v?.left) && v.left > 0, place: 'today', says: (v, {key}) => ({title: `주문 ${key}의 잔금을 받으실 때입니다`, rows: v ? [['받으실 돈', `${v.left}원`]] : []}), button: {say: '안내 보내기'}, goes: 'send', outside: {press: '메일'}, limitMs: 3000,
  keeps: {v: 1, empty: () => ({version: 1}), good: d => ({data: d})}, stops: ['OFFLINE', 'REFUSED', 'UNSURE'], undo: {no: '보낸 안내는 되돌릴 수 없어, 보내기 전에 받는 분과 금액을 먼저 보여 드립니다.'},
  from: (key, _, sees) => { const o = sees['shop-book'].find(x => x.key === key)?.value; return o && [o.left, o.due]; },
  prepare: async ctx => ctx.sees['shop-book'].filter(o => o.value.left > 0 && o.value.due <= now()).map(o => ({key: o.key, value: {who: o.value.who, left: o.value.left}})),
  press: (ctx, v, key) => send(v, ctx, key), ...more,
});
/* 영수증 한 장마다 [장부에 넣기]. 넣었는지는 장부가 기억한다(into) */
const slips = ({list, more}) => ({
  id: 'slips', name: '영수증 가르기', bot: 'money', when: ['every 5m'], reads: [], makes: '영수증마다 장부에 넣을 한 줄', many: true,
  good: v => Number.isInteger(v?.amount), place: 'today', says: (v, {key}) => ({title: `영수증 ${key}`, rows: v ? [['금액', `${v.amount}원`]] : []}), button: {say: '장부에 넣기'}, goes: 'save', into: ['shop-book', 'spend'],
  keeps: {v: 1, empty: () => ({version: 1}), good: d => ({data: d})}, stops: ['BAD_VALUE', 'NEED'], undo: {no: '막 넣은 것은 바로 되돌리고, 그 뒤에는 가게 장부에서 고칩니다.'},
  prepare: async () => list().map(s => ({key: s.id, value: {amount: s.amount}})), press: (_, v, key) => ({slip: key, amount: v.amount}), ...more,
});

/* 점검하는 카드(점검 솔리오). w.finds가 이번에 보이는 것이다. 수는 부르는 정도(0 괜찮음, 1 보실 것, 2 급한 것), null은 볼 수 없음, 글은 보지 못한 까닭, 객체는 값 그대로.
   w.looks 몇 번 보았나, w.saw 그때마다 무엇을 볼지(only)와 왜 불렸는지(cause) */
const CK = 'pc-check', NAMES = {a: '방화벽', b: '백신', c: '저장 공간'};
const watchCard = (w, more) => plainCard(CK, {name: 'PC 점검', bot: 'guard', when: ['open', 'every 60m'], good: v => v?.call === null || Number.isInteger(v?.call), calls: v => v.call, kind: v => v.kind ?? 'same', says: (v, {key}) => ({title: NAMES[key] ?? key, line: v ? String(v.call) : null}), stops: ['SLOW', 'OFFLINE'],
  button: {say: v => (v.call === 2 ? '바로 고치기' : '설정 열기')}, goes: 'open', from: key => key, press: async (_, v, key) => { w.opened.push(key); },
  prepare: async ctx => {
    w.looks = (w.looks ?? 0) + 1; (w.saw ??= []).push({only: ctx.only, cause: ctx.cause, old: ctx.old});
    if (w.hold) await w.hold.wait;
    if (w.fall) throw oops(w.fall);
    return Object.entries(w.finds ?? {}).filter(([key]) => !ctx.only || ctx.only.includes(key)).map(([key, v]) => (typeof v === 'string' ? {key, missed: v} : {key, value: v !== null && typeof v === 'object' ? v : {call: v}}));
  }, ...more});

module.exports = {plainCard, replyCard, book, dues, slips, paid, watchCard, CK, NAMES};
