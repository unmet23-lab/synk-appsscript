/* 「가게 업무」 돈 탭(2026-12-22). 모자라는 날을 먼저 말하고, 셈에 들어간 돈을 날짜별로 보인다. 받은 돈은 주문 탭에서 적은 것이 그대로 들어온다.
   이번 달 목표, 지난주, 성사율, 다달이 나가는 돈은 본체 solio-daily-growth.cjs가 셈한 것을 읽는 말로 옮긴 것이다(2026-12-23) */
import { h, T, btn, field, tick, para, rowTable, sub, linkRow, headOf, acts, listRow, listGroup } from './solio-work-kit.mjs';
import { actionTo, addDay, bestSay, dayKo, dayShort, eventState, fixedSay, goalSay, josa, moneyGroups, num, numOf, offersOf, onDay, orderName, owedBy, rateSay, reviewOf, spentOn, weekSay, whenKo, won } from './solio-work-model.mjs';
import { refOf, shareKey, shareOut, sharePlan, trialPlan } from './solio-work-sums.mjs';

export const moneyList = c => moneyGroups(c.w).map(g => listGroup(g.key, g.title, g.rows.map(r => listRow(r, c.sel === r.id)), { count: false }));
export const moneyFirst = () => 'cash';
export const moneyHas = (c, key) => Object.hasOwn(VIEWS, key);
export const moneyDetail = c => VIEWS[c.sel]?.(c) || null;

const sure = (c, id, label, act, o = {}) => (c.s.sure === id ? h('span', { key: `q:${id}`, cls: 'qs' }, btn(o.ask || '정말 지우기', act, { small: true, cls: 'bad', key: `y:${id}` }), btn('그대로 두기', { do: 'sure', id: '' }, { small: true, text: true, key: `n:${id}` })) : btn(label, { do: 'sure', id }, { small: true, text: true, key: `a:${id}` }));
const finance = (c, value, ok, o) => c.run(() => c.daily('finance', value, o), ok);

/* 「그」만 줄 끝에 남지 않게 붙여 둔다 */
const tie = s => s.replaceAll('그 앞 주', '그\u00a0앞\u00a0주');
const costRow = (r, date, c) => linkRow(`c:${r.id}`, `${orderName(r)}, ${dayShort(date, c.w.today)}`, won(r.amount), { do: 'to', tab: 'orders', id: r.id, open: 'cost' });
/* 목표 칸의 값. 다달이 나가는 돈은 비우면 0이고, 한 건에 남는 돈은 비우면 이번 달 평균(null)이다 */
function goalOf(f) {
  const net = numOf(f.net), fixed = f.fixed.trim() ? numOf(f.fixed) : 0, unit = f.unit.trim() ? numOf(f.unit) : null;
  return net !== null && net >= 0 && fixed !== null && fixed >= 0 && (!f.unit.trim() || unit > 0) ? { net, fixed, unit } : null;
}

/* 최근 석 달의 견적과 건넨 주문으로 본 다음 달 가격. 셈은 본체가 하고, 누르면 아래 칸에 그 가격을 넣어 바로 보인다 */
function raiseBox(c) {
  const all = c.w.growth.pricing, ready = all.filter(x => x.ready), wait = all.filter(x => !x.ready);
  return [ready.length ? h('section', { key: 'raise', cls: 'evs' }, sub('다음 달 가격 제안'), ready.map(x => h('div', { key: x.item, cls: `ev${x.tone ? ' bad' : ''}` }, h('span', null, T(x.item), h('small', null, T(x.action)), h('small', null, T(x.reason))), h('span', { cls: 'r' }, T(`지금 ${won(x.price)}`)), btn('셈해 보기', { do: 'tryItem', item: x.item }, { small: true, key: 'b:try' })))) : null,
    wait.length ? para(`${josa(wait.map(x => x.item).join(', '), '은/는')} 아직 제안할 만큼 쌓이지 않았습니다. 석 달 안에 견적 다섯 건과 비용을 적은 주문 세 건이 있으면 다음 달 가격을 제안해 드립니다.`, 'tip') : null];
}
/* 한 손님이 여러 주문의 돈을 한 번에 보냈을 때 적던 값. 고른 손님이 이제 목록에 없으면 맨 앞의 손님으로 본다 */
const shareForm = c => c.form('m:collect', () => ({ code: '', amount: '', on: c.w.today, sure: false, ref: refOf('P', c.w.today, c.now()) }));
const shareOf = (c, f) => { const all = owedBy(c.w); return all.find(x => x.code === f.code) || all[0] || null; };
/* 손님이나 받은 돈을 바꾸면 주문마다 나눈 돈도 새로 채운다 */
const planShare = (c, g, f) => sharePlan(g, f, c.w.today, c.w.finance.base?.date);
const refill = (f, g) => { if (g) Object.assign(f, { sure: false }, shareOut(g, numOf(f.amount))); };
const VIEWS = {
  collect(c) {
    const all = owedBy(c.w), t = c.w.today, f = shareForm(c), g = shareOf(c, f);
    if (!g) return headOf('돈', '한 번에 받은 돈 나눠 적기', '같은 손님께 받을 주문이 둘 이상 있으면, 한 번에 들어온 돈을 여기에서 주문마다 나눠 적습니다.');
    // 적던 손님을 이름으로 쥔다. 그 손님이 다 받아 목록에서 빠지면 다음 손님의 칸은 새로 나눈다
    if (f.code !== g.code) { if (f.code) refill(f, g); f.code = g.code; }
    const p = planShare(c, g, f);
    return [headOf('돈', '한 번에 받은 돈 나눠 적기', `${g.code} 손님께 받을 돈이 주문 ${num(g.rows.length)}건에 모두 ${won(g.sum)} 남아 있습니다.`),
      h('div', { key: 'fs', cls: 'fs' }, all.length > 1 ? field('m:collect|code', '손님', g.code, { wide: true, options: all.map(x => [x.code, `${x.code}, 받을 돈 ${won(x.sum)}`]) }) : null, field('m:collect|amount', '한 번에 받은 돈', f.amount, { num: true, unit: '원', max: 15 }), field('m:collect|on', '받은 날', f.on, { type: 'date', until: t })),
      sub('주문마다 나눈 돈'), h('div', { key: 'sh', cls: 'fs' }, g.rows.map(x => field(`m:collect|${shareKey(x.id)}`, `${orderName(x.r)}, ${whenKo(x.r, t)}`, f[shareKey(x.id)] ?? '', { num: true, unit: '원', max: 15, wide: true, note: `받을 돈 ${won(x.limit)}${x.unknown ? '. 이 주문은 받은 돈을 아직 적지 않았습니다' : ''}` }))), p.unknown ? tick('m:collect|sure', '받은 돈을 적지 않은 주문은 앞서 받은 돈이 없어요', f.sure) : null,
      para(p.text, p.value || p.soft ? 'tip' : 'tip bad'), acts(btn('이렇게 나눠 적기', { do: 'saveShare' }, { go: true, off: !p.ok, key: 'go:share' }))];
  },
  cash(c) {
    const f = c.w.finance, t = c.w.today, base = c.form('m:base', () => ({ balance: f.base ? String(f.base.balance) : '', date: f.base?.date || t }));
    const later = base.date > t, ready = numOf(base.balance) !== null && !!base.date && !later;
    const form = [h('div', { cls: 'fs' }, field('m:base|balance', '통장 잔액', base.balance, { num: true, unit: '원', max: 16 }), field('m:base|date', '언제 아침의 잔액인가요', base.date, { type: 'date', until: t })), later ? para('통장 잔액은 오늘까지의 날로 적어 주세요.', 'tip bad') : null];
    if (!f.base) return [headOf('돈', '예상 잔액', '지금 통장 잔액만 적으면, 주문에서 받을 돈과 나갈 돈을 더해 모자라는 날을 미리 알려 드립니다.'), h('section', { key: 'p:base', cls: 'pan' }, form, acts(btn('잔액 적기', { do: 'saveBase' }, { go: true, off: !ready, key: 'go:base' })))];
    const open = c.panel, ask = f.events.filter(e => eventState(e, c.w)[1]), ahead = f.flow.filter(x => x.date >= t), past = f.flow.filter(x => x.date < t);
    const event = c.form('m:event', () => ({ title: '', amount: '', date: t, kind: '지출' })), adding = kind => open === 'event' && event.kind === kind, okEvent = event.title.trim() && numOf(event.amount) > 0 && event.date >= f.base.date;
    const day = x => h('div', { key: `f:${x.date}`, cls: `day${x.balance < 0 ? ' bad' : ''}` }, h('b', null, T(dayKo(x.date, t))), h('b', { cls: 'r' }, T(won(x.balance))),
      x.items.map((i, n) => [c.w.rows.some(r => r.id === i.order) ? h('button', { type: 'button', key: `t${n}`, act: { do: 'to', tab: 'orders', id: i.order } }, T(i.title)) : h('span', { key: `t${n}` }, T(i.title)), h('span', { key: `m${n}`, cls: 'r' }, T(`${i.delta > 0 ? '+' : ''}${won(i.delta)}`))]));
    return [
      f.shortage ? headOf('돈', `${dayKo(f.shortage.date, t)} ${won(-f.shortage.balance)} 모자랍니다`, '이대로면 나갈 돈이 더 많습니다. 받을 돈을 당기거나 나갈 날을 미룰 수 있는지 봐 주세요.') : headOf('돈', '모자라는 날이 없습니다', `${dayKo(f.base.date, t)} 아침 잔액 ${won(f.base.balance)}에서 시작해 셈했습니다.`),
      acts(btn('나갈 돈 적기', { do: 'addEvent', kind: '지출' }, { go: !open, expanded: adding('지출'), key: 'b:out' }), btn('들어올 돈 적기', { do: 'addEvent', kind: '수입' }, { expanded: adding('수입'), key: 'b:in' }), btn('통장 잔액 다시 적기', { do: 'panel', name: 'base' }, { expanded: open === 'base', key: 'b:base' })),
      open === 'event' ? h('section', { key: 'p:event', cls: 'pan', 'data-pan': 'event' }, h('div', { cls: 'fs' }, field('m:event|title', event.kind === '지출' ? '무엇에 나가나요' : '무엇이 들어오나요', event.title, { max: 60, wide: true, hint: event.kind === '지출' ? '포장 상자' : '강의료' }), field('m:event|amount', '금액', event.amount, { num: true, unit: '원', max: 16 }), field('m:event|date', '날짜', event.date, { type: 'date', min: f.base.date })),
        acts(btn(event.kind === '지출' ? '나갈 돈으로 적기' : '들어올 돈으로 적기', { do: 'saveEvent' }, { go: true, off: !okEvent, key: 'go:event' }), btn('닫기', { do: 'closePanel' }, { text: true, key: 'b:close' })),
        event.date && event.date < f.base.date ? para(`통장 잔액을 적은 ${dayKo(f.base.date, t)}부터 적을 수 있습니다.`, 'tip bad') : para('주문에서 받을 돈은 저절로 들어오니 적지 않아도 됩니다.', 'tip')) : null,
      open === 'base' ? h('section', { key: 'p:base', cls: 'pan', 'data-pan': 'base' }, form, acts(btn('잔액 고치기', { do: 'saveBase' }, { go: true, off: !ready, key: 'go:base' }), btn('닫기', { do: 'closePanel' }, { text: true, key: 'b:close' }))) : null,
      ask.length ? h('section', { key: 'ask', cls: 'evs' }, sub('처리했는지 알려 주세요'), ask.map(e => h('div', { key: `k:${e.id}`, cls: 'ev' }, h('span', null, T(`${dayKo(e.date, t)} ${e.title}`)), h('span', { cls: 'r' }, T(won(e.amount))), btn(e.kind === '수입' ? '들어왔어요' : '나갔어요', { do: 'settle', id: e.id }, { small: true, key: `d:${e.id}` })))) : null,
      ahead.length ? h('section', { key: 'flow', cls: 'flow' }, sub('날짜별 잔액'), ahead.map(day)) : para('앞으로 들어오거나 나갈 돈을 적으면 날짜별 잔액이 여기에 섭니다.', 'tip'),
      f.omitted.length ? h('section', { key: 'miss', cls: 'miss' }, sub('셈에 넣지 못한 주문'), para('받은 돈이나 받을 날을 적으면 함께 셈합니다.', 'tip'), f.omitted.slice(0, 6).map(id => { const o = f.rows.find(r => r.id === id); return h('button', { type: 'button', key: `o:${id}`, cls: 'lk', act: { do: 'to', tab: 'orders', id } }, h('span', null, T(o ? orderName(o) : '주문')), h('span', null, T(o ? won(o.amount) : ''))); })) : null,
      f.events.length ? h('section', { key: 'evs', cls: 'evs' }, sub('직접 적은 돈'), [...f.events].sort((a, b) => b.date.localeCompare(a.date)).map(e => h('div', { key: `e:${e.id}`, cls: 'ev' }, h('span', null, T(`${dayKo(e.date, t)} ${e.title}`), h('small', null, eventState(e, c.w)[0])), h('span', { cls: 'r' }, T(`${e.kind === '수입' ? '+' : '-'}${won(e.amount)}`)), sure(c, `ev:${e.id}`, '지우기', { do: 'dropEvent', id: e.id })))) : null,
      past.length || f.oldCount ? h('section', { key: 'old', cls: 'old' }, past.length ? [sub('지난 날'), past.map(day)] : null, f.oldCount ? [para(`${dayKo(f.base.date, t)} 전에 받은 돈 기록이 ${num(f.oldCount)}건 있습니다. 지워도 주문에 적은 받은 돈은 그대로입니다.`, 'tip'), sure(c, 'old', '지난 기록 정리', { do: 'dropOld' })] : null) : null,
    ];
  },
  goal(c) {
    const g = c.w.growth.goal, was = g ? { ...g, unit: g.explicit } : c.w.growth.before, text = v => (v === null || v === undefined ? '' : String(v)), f = c.form('m:goal', () => ({ net: text(was?.net), fixed: text(was?.fixed), unit: text(was?.unit) })), v = goalOf(f), open = !g || c.panel === 'goal', month = `${Number(c.w.today.slice(5, 7))}월`;
    const bare = c.w.rows.filter(r => r.done?.startsWith(c.w.today.slice(0, 7)) && spentOn(c.w, r.id) === null), first = bare[0];
    const box = open ? h('section', { key: 'p:goal', cls: 'pan', 'data-pan': 'goal' }, h('div', { cls: 'fs' }, field('m:goal|net', `${month}에 남기고 싶은 돈`, f.net, { num: true, unit: '원', max: 13 }), field('m:goal|fixed', '월세처럼 다달이 나가는 돈', f.fixed, { num: true, unit: '원', max: 13 }), field('m:goal|unit', '한 건에 남는 돈', f.unit, { num: true, unit: '원', max: 13, wide: true, note: g?.avg > 0 ? `비워 두면 이번 달 평균 ${won(g.avg)}으로 셈합니다.` : '비워 두면 이번 달에 건넨 주문의 평균으로 셈합니다.' })),
      !g && was ? para('지난번에 적은 값을 넣어 두었습니다. 이번 달에 맞게 고쳐 주세요.', 'tip') : null, acts(btn(g ? '목표 고치기' : '목표 정하기', { do: 'saveGoal' }, { go: true, off: !v, key: 'go:goal' }), g ? btn('닫기', { do: 'closePanel' }, { text: true, key: 'b:close' }) : null)) : null;
    if (!g) return [headOf('돈', `${month} 목표`, '이번 달에 남기고 싶은 돈을 적으면, 앞으로 주문이 몇 건 더 필요한지 셈해 드립니다.'), box];
    const short = !g.missing && g.needed === null, edit = btn('목표 고치기', { do: 'panel', name: 'goal' }, { expanded: open, go: short && !open && !first, key: 'b:goal' });
    return [headOf(`${month} 목표`, goalSay(g), g.missing ? '재료비와 걸린 시간을 적으면 이번 달에 얼마가 남았는지 셈합니다.' : g.profit < 0 ? (g.profit + (g.back || 0) < 0 ? '이번 달에 건넨 주문으로는 아직 다달이 나가는 돈을 채우지 못했습니다.' : '지난 주문에서 돌려드린 돈이 이번 달에 남은 돈보다 많습니다.') : `이번 달에 건넨 주문에서 비용과 다달이 나가는 돈${g.back ? ', 지난 주문에서 돌려드린 돈' : ''}을 뺀 셈입니다.`),
      acts(first ? btn('든 비용 적기', { do: 'to', tab: 'orders', id: first.id, open: 'cost' }, { go: !open, key: 'b:cost' }) : null, edit), box,
      rowTable([['남기고 싶은 돈', won(g.net)], ...(g.profit === null ? [] : [['지금까지 남은 돈', won(g.profit), g.profit < 0 ? 'bad' : ''], ...(g.back ? [['지난 주문에서 돌려드린 돈', `${won(g.back)}, 남은 돈에서 뺐습니다`]] : []), ['목표까지', g.gap ? won(g.gap) : '다 채웠습니다']]), ['다달이 나가는 돈', won(g.fixed)], ...(g.unit === null ? [] : [['한 건에 남는 돈', `${won(g.unit)}${g.explicit === null ? ', 이번 달 평균' : ''}`]])]),
      bare.length ? h('section', { key: 'bare' }, sub('비용을 적지 않은 주문'), bare.slice(0, 8).map(r => costRow(r, r.done, c))) : null];
  },
  week(c) {
    const k = c.w.growth.week, t = c.w.today;
    if (!k) return headOf('돌아보기', '지난주', '건넨 주문이 생기면 지난주와 그 앞 주를 견주어 드립니다.');
    const two = f => `${f(k.last)}, 그 앞 주 ${f(k.prior)}`;
    return [headOf('돌아보기', tie(weekSay(k)), tie(`${dayShort(k.last.start, t)}부터 ${dayShort(k.last.end, t)}까지를 그 앞 주와 견주었습니다.`)),
      rowTable([['건넨 주문', two(x => `${num(x.count)}건`)], ['건넨 금액', two(x => won(x.sales))], ...(k.last.back || k.prior.back ? [['돌려드린 돈', two(x => won(x.back || 0))]] : []), ['들어온 돈', two(x => (x.received === null ? '알 수 없음' : won(x.received)))]]),
      k.last.received === null || k.prior.received === null ? para('지난 기록을 정리해서 그때 들어온 돈은 알 수 없습니다.', 'tip') : null,
      k.actions.length ? h('section', { key: 'next' }, sub('이번 주에 먼저 할 일'), k.actions.map((x, i) => linkRow(`a${i}`, x.text, '보기', actionTo(x)))) : null];
  },
  rate(c) {
    const g = c.w.growth, all = g.bands.reduce((n, x) => ({ closed: n.closed + x.closed, won: n.won + x.won, waiting: n.waiting + x.waiting }), { closed: 0, won: 0, waiting: 0 }), table = (title, rows) => (rows.length ? [sub(title), rowTable(rows.map(x => [x.name, rateSay(x)]))] : null), best = bestSay(g);
    if (!all.closed && !all.waiting) return headOf('돌아보기', '견적 성사율', '견적을 보내고 나면 어떤 견적이 잘 이루어지는지 견주어 드립니다.');
    return [headOf('돌아보기', '견적 성사율', `${all.closed ? `결과가 나온 견적 ${num(all.closed)}건 가운데 ${num(all.won)}건이 확정됐습니다.` : '아직 결과가 나온 견적이 없습니다.'}${all.waiting ? ` ${num(all.waiting)}건은 답을 기다리고 있습니다.` : ''}`),
      best.length ? para(`${best.join('. ')}.`) : null,
      h('section', { key: 'band' }, table('금액대별', offersOf(g))), h('section', { key: 'type' }, table('손님별', g.types)),
      g.channels.length ? h('section', { key: 'from' }, table('알고 오신 곳별', g.channels)) : para('주문의 「손님 적어 두기」에서 어디서 알고 오셨는지 적으면, 어느 홍보가 주문으로 이어지는지도 보입니다.', 'tip'),
      best.length ? null : para('견줄 만큼 쌓이면 어떤 견적이 가장 잘 이루어지는지 말씀드립니다.', 'tip')];
  },
  fixed(c) {
    const g = c.w.growth, t = c.w.today, ask = reviewOf(g), row = p => h('div', { key: p.id, cls: 'ev' }, h('span', null, T(p.title), h('small', null, T([fixedSay(p, t), p.usage === '미사용' ? '안 쓰는 것으로 적음' : ''].filter(Boolean).join(', ')))), h('span', { cls: 'r' }, T(won(p.amount))),
      h('span', { cls: 'qs' }, p.usage === '사용 중' ? btn('다시 고르기', { do: 'usage', id: p.id, usage: '확인 전' }, { small: true, text: true, key: 'b:re' }) : [btn('쓰고 있어요', { do: 'usage', id: p.id, usage: '사용 중' }, { small: true, key: 'b:yes' }), p.usage === '미사용' ? null : btn('안 써요', { do: 'usage', id: p.id, usage: '미사용' }, { small: true, key: 'b:no' })])), used = g.plans.filter(p => p.usage === '사용 중');
    if (!g.plans.length) return headOf('돌아보기', '다달이 나가는 돈', '예상 잔액에 나간 돈을 적다 보면, 달마다 되풀이되는 것을 여기에 모아 드립니다.');
    return [headOf('돌아보기', '다달이 나가는 돈', ask.length ? '나갔다고 적은 돈 가운데 되풀이되는 것을 모았습니다. 이제 쓰지 않는 것이 있는지 봐 주세요.' : '되풀이되는 것을 모두 확인하셨습니다.'),
      ask.length ? h('section', { key: 'ask', cls: 'evs' }, sub('아직 필요한가요?'), ask.map(row)) : null, ask.some(p => p.usage === '미사용') ? para('안 쓰는 것은 해지하셨는지 한 번 더 확인해 주세요.', 'tip') : null, used.length ? h('section', { key: 'used', cls: 'evs' }, sub('쓰고 있는 것'), used.map(row)) : null];
  },
  profit(c) {
    const f = c.w.finance, t = c.w.today, known = f.rows.filter(r => Number.isSafeInteger(r.cost)), sum = known.reduce((n, r) => n + r.amount - r.cost, 0), rest = f.rows.filter(r => !Number.isSafeInteger(r.cost));
    return [headOf('돈', '주문별 손익', !f.rows.length ? '예약이 확정된 주문부터 재료비와 작업비를 빼고 얼마가 남는지 보여 드립니다.' : known.length ? `셈한 주문 ${num(known.length)}건에서 ${sum < 0 ? `비용이 ${won(-sum)} 더 들었습니다.` : `${won(sum)}이 남습니다.`}` : '아직 재료비와 작업비를 적은 주문이 없습니다.'),
      known.length ? h('section', { key: 'pf', cls: 'flow' }, [...known].sort((a, b) => (a.amount - a.cost) - (b.amount - b.cost)).map(r => h('div', { key: r.id, cls: `day${r.amount < r.cost ? ' bad' : ''}` }, h('b', null, T(orderName(r))), h('b', { cls: 'r' }, T(won(r.amount - r.cost))), h('span', null, T(`${dayKo(r.date, t)}, ${r.breakdown.replace(/ \/ /g, ', ')}`)), h('span', { cls: 'r' }, T(won(r.amount)))))) : null,
      rest.length ? h('section', { key: 'rest' }, sub('비용을 적지 않은 주문'), rest.slice(0, 8).map(r => costRow(r, r.date, c)), para('누르면 재료비와 걸린 시간을 바로 적을 수 있습니다. 업무 폴더의 원가 시트와 작업비 시트에 적어 둔 것은 저절로 셈합니다.', 'tip')) : null,
      known.length ? acts(btn('손익 내역 복사', { do: 'copyText', text: c.w.profit, ok: '손익 내역을 복사했습니다.' })) : null];
  },
  trend(c) {
    const w = c.w;
    return [headOf('돈', '매출 변화', w.options.length ? '기록에서 찾은 변화입니다. 맞는 것만 사업계획서에 넣어 주세요.' : w.report ? '업무 폴더에 적은 영업과 홍보 기록을 견주었습니다.' : '홍보를 하기 전과 한 뒤를 견주어 무엇이 매출을 바꿨는지 보여 드립니다.'),
      !w.report && !w.options.length ? [rowTable([['적을 곳', '업무 폴더에 있는 사업자료 파일의 홍보성과 시트'], ['적을 것', '같은 상품과 채널로 길이가 같은 두 기간의 노출, 방문, 문의, 구매, 매출'], ['마지막에', '비교확인 칸에 예라고 적기']]), para('비워 둔 칸은 0으로 셈하지 않습니다.', 'tip'), acts(btn('업무 폴더 보기', { do: 'to', tab: 'data', id: 'folder' }, { key: 'b:folder' }))] : null,
      w.options.map((o, i) => h('section', { key: `o:${o.id}`, cls: 'pan' }, h('h3', { cls: 'sec' }, o.key === 'channels' ? '홍보 채널' : '사업 목표와 실적'), para(o.reason), rowTable([['지금', o.before || '적지 않음'], ['바꾸면', o.after]]), acts(btn('사업계획서에 넣기', { do: 'adopt', id: o.id }, { go: !i, key: `go:${o.id}` })))),
      w.report ? h('section', { key: 'rep', cls: 'dr' }, sub('견준 내용'), h('div', { cls: 'txt', 'data-draft': '' }, w.report), acts(btn('내용 복사', { do: 'copyText', text: w.report, ok: '내용을 복사했습니다.' }))) : null];
  },
  price(c) {
    const rows = c.w.finance.rows, f = c.form('m:price', () => ({ id: '', amount: '', count: '1', cost: '', price: '', margin: '20', got: null })), v = { price: numOf(f.price), count: numOf(f.count), cost: numOf(f.cost), margin: numOf(f.margin) }, amount = numOf(f.amount), ok = v.price > 0 && v.count > 0 && v.cost !== null && v.cost >= 0 && v.margin !== null && v.margin >= 0 && v.margin <= 95 && amount !== null && amount >= 0, g = f.got;
    return [headOf('계산해 보기', '가격 바꿔 보기', '여기서 셈해 봐도 견적과 가격표는 바뀌지 않습니다.'), raiseBox(c), c.w.growth.pricing.some(x => x.ready) ? sub('직접 셈해 보기') : null,
      h('div', { key: 'fs', cls: 'fs' }, rows.length ? field('m:price|id', '어느 주문으로 볼까요', f.id, { wide: true, options: [['', '직접 적기'], ...rows.map(r => [r.id, `${orderName(r)}, ${won(r.amount)}`])] }) : null,
        field('m:price|amount', '지금 받는 금액', f.amount, { num: true, unit: '원', max: 16 }), field('m:price|count', '수량', f.count, { num: true, unit: '개', max: 3 }), field('m:price|cost', '들어간 비용 모두', f.cost, { num: true, unit: '원', max: 16 }), field('m:price|price', '바꿔 볼 한 개 가격', f.price, { num: true, unit: '원', max: 13 }), field('m:price|margin', '남기고 싶은 비율', f.margin, { num: true, unit: '%', max: 2 })),
      acts(btn('얼마가 남는지 보기', { do: 'tryPrice' }, { go: true, off: !ok, key: 'go:price' })),
      g ? h('section', { key: 'got', cls: 'pan', 'data-pan': 'got' }, rowTable([['지금 남는 돈', won(g.now)], ['바꾸면 남는 돈', won(g.profit), g.profit < 0 ? 'bad' : ''], [`${g.margin}% 남기려면 한 개에`, won(g.recommended)]])) : null];
  },
  trial(c) {
    const w = c.w, items = trialItems(w), t = w.today, f = c.form('m:trial', () => ({ title: '', item: '', on: addDay(t, -14) })), item = trialItem(w, f), p = trialPlan(w.finance.rows, item, f.on, t), ok = f.title.trim() && item && p.ok, say = r => `${num(r.count)}개, 매출 ${won(r.sales)}${r.profit == null ? '' : `, 남은 돈 ${won(r.profit)}`}`;
    return [headOf('계산해 보기', '바꾸기 전과 후', '가격이나 홍보를 바꾼 날을 고르면 그 앞뒤를 같은 길이로 견줍니다. 다른 까닭도 있을 수 있으니 참고로 봐 주세요.'),
      items.length ? [h('div', { key: 'fs', cls: 'fs' }, field('m:trial|title', '무엇을 바꿨나요', f.title, { max: 60, wide: true, hint: '가격 3,000원 올림' }), field('m:trial|item', '품목', item, { wide: true, options: items.map(x => [x, x]) }), field('m:trial|on', '언제 바꿨나요', f.on, { type: 'date', min: addDay(t, -366), until: addDay(t, -1) })), p.table ? rowTable(p.table) : null, p.ok ? null : para(p.text, p.soft ? 'tip' : 'tip bad'),
        acts(btn('견주어 저장하기', { do: 'saveTrial' }, { go: true, off: !ok, key: 'go:trial' }))] : para('건넨 주문이 생기면 견줄 수 있습니다.', 'tip'),
      [...w.finance.tests].reverse().map(x => h('section', { key: `t:${x.id}`, cls: 'pan' }, h('h3', { cls: 'sec' }, T(`${x.title}, ${x.item}`)), rowTable([[`${dayKo(x.a, t)}부터 ${dayKo(x.b, t)}`, say(x.first)], [`${dayKo(x.c, t)}부터 ${dayKo(x.d, t)}`, say(x.second)]]), sure(c, `t:${x.id}`, '지우기', { do: 'dropTrial', id: x.id })))];
  },
  rush(c) {
    const w = c.w, fresh = w.proposals.filter(p => !w.rules.some(r => r.item === p.item && r.rate === p.rate));
    return [headOf('계산해 보기', '급행료', w.rules.length || fresh.length ? '정해 둔 급행료는 새 견적에서 급행을 고를 때 저절로 들어갑니다.' : '같은 품목에 같은 급행료를 세 번 넘게 쓰시면, 저절로 넣을지 여기에서 여쭙니다.'),
      fresh.map((p, i) => h('section', { key: `n:${p.item}`, cls: 'pan' }, para(`${p.item}, 최근 급행 ${num(p.total)}건 가운데 ${num(p.n)}건에 ${p.rate}%를 받으셨습니다.`), acts(btn('이 급행료를 저절로 넣기', { do: 'rushRule', item: p.item, rate: p.rate, enable: true }, { go: !i, key: `go:${p.item}` })))),
      w.rules.length ? h('section', { key: 'rs', cls: 'evs' }, sub('저절로 넣는 품목'), w.rules.map(r => h('div', { key: `r:${r.item}`, cls: 'ev' }, h('span', null, T(r.item)), h('span', { cls: 'r' }, T(`${r.rate}%`)), btn('그만 넣기', { do: 'rushRule', item: r.item, rate: r.rate, enable: false }, { small: true, text: true, key: `x:${r.item}` })))) : null];
  },
};
/* 견줄 수 있는 품목. 칸을 연 뒤에 건넨 주문이 생기거나 지워졌으면 지금 있는 품목으로 고른다 */
const trialItems = w => [...new Set(w.finance.rows.filter(r => r.done).map(r => r.item))];
const trialItem = (w, f) => { const items = trialItems(w); return items.includes(f.item) ? f.item : items[0] || ''; };
/* 주문의 「더 하기」에서 온 길. 그 손님을 고른 채로 연다. 다른 손님의 것으로 적던 돈은 합계만 남기고 새로 나눈다 */
export function collectFor(c, code) {
  c.renew('m:collect');
  const f = shareForm(c);
  if (f.code !== code) { f.code = code; refill(f, shareOf(c, f)); }
  c.tab('money');
  c.pick('collect');
  c.focusField('m:collect|amount');
}
export const moneyActs = {
  saveShare: async c => {
    const f = c.forms['m:collect'], g = shareOf(c, f), p = planShare(c, g, f);
    if (await c.run(() => c.daily('ledger', { op: 'collect', ref: f.ref, ...p.value, approved: true }, { look: w => owedBy(w).find(x => x.code === g.code) }), `${won(p.value.amount)}을 주문 ${num(p.value.allocations.length)}건에 나눠 적었습니다.`)) { c.drop('m:collect'); c.follow(); }
  },
  saveGoal: async c => { if (await c.run(() => c.daily('growth', { op: 'goal', ...goalOf(c.forms['m:goal']) }), '이번 달 목표를 적었습니다.')) { c.drop('m:goal'); c.open(''); } },
  usage: (c, a) => c.run(() => c.daily('growth', { op: 'usage', id: a.id, usage: a.usage }), a.usage === '사용 중' ? '쓰고 있는 것으로 적었습니다.' : a.usage === '미사용' ? '안 쓰는 것으로 적었습니다.' : ''),
  saveBase: async c => { const f = c.forms['m:base']; if (await finance(c, { op: 'balance', balance: numOf(f.balance), date: f.date }, '통장 잔액을 적었습니다.')) { c.drop('m:base'); c.open(''); } },
  addEvent: (c, a) => { const same = c.panel === 'event' && c.forms['m:event']?.kind === a.kind; Object.assign(c.form('m:event', () => ({ title: '', amount: '', date: c.w.today })), { kind: a.kind }); c.open(same ? '' : 'event'); },
  saveEvent: async c => { const f = c.forms['m:event']; if (await finance(c, { op: 'event', title: f.title.trim(), kind: f.kind, date: f.date, amount: numOf(f.amount) }, `${onDay(f.date, c.w.today)} ${f.kind === '지출' ? '나갈' : '들어올'} 돈으로 적었습니다.`)) { c.drop('m:event'); c.open(''); } },
  settle: (c, a) => finance(c, { op: 'settle', id: a.id, approved: true }, '처리한 것으로 적었습니다.', { look: w => w.finance.events.find(e => e.id === a.id) }),
  dropEvent: (c, a) => finance(c, { op: 'remove', list: 'events', id: a.id, approved: true }, '적은 돈을 지웠습니다.'),
  dropTrial: (c, a) => finance(c, { op: 'remove', list: 'tests', id: a.id, approved: true }, '견준 기록을 지웠습니다.'),
  dropOld: c => finance(c, { op: 'clearOld', date: c.w.finance.base.date, approved: true }, '지난 기록을 정리했습니다.', { look: w => [w.finance.base, w.finance.oldCount] }),
  adopt: (c, a) => { const o = c.w.options.find(x => x.id === a.id); return o && c.run(() => c.studio('plan', { id: o.id, before: o.before, after: o.after, approved: true }, { look: w => w.options.find(x => x.id === a.id) }), '사업계획서에 넣었습니다.'); },
  tryItem: async (c, a) => {
    const x = c.w.growth.pricing.find(y => y.item === a.item), f = c.forms['m:price'];
    if (!x) return;
    const keep = numOf(f.margin);
    Object.assign(f, { id: '', amount: String(x.price), count: '1', cost: String(x.cost), price: String(x.next || Math.max(x.price, x.cost)), margin: keep !== null && keep >= 0 && keep <= 95 ? f.margin : '20', got: null });
    if (await moneyActs.tryPrice(c)) c.focusPanel('got');
  },
  tryPrice: c => {
    const f = c.forms['m:price'], v = { price: numOf(f.price), count: numOf(f.count), cost: numOf(f.cost), margin: numOf(f.margin) }, now = numOf(f.amount) - v.cost;
    return c.run(async () => { const { response } = await c.daily('finance', { op: 'scenario', ...v }); f.got = { ...response, now, margin: v.margin }; }, '');
  },
  saveTrial: async c => { const f = c.forms['m:trial'], item = trialItem(c.w, f); if (await finance(c, { op: 'trial', title: f.title.trim(), item, ...trialPlan(c.w.finance.rows, item, f.on, c.w.today).value }, '바꾸기 전과 후를 견주어 저장했습니다.')) c.drop('m:trial'); },
  rushRule: (c, a) => c.run(() => c.studio('rule', { item: a.item, rate: a.rate, enable: a.enable }, { look: w => [w.rules, w.proposals] }), a.enable ? `${a.item} 급행료 ${a.rate}%를 저절로 넣습니다.` : '이제 저절로 넣지 않습니다.'),
};
export function moneyField(c, form, name, value) {
  if (form === 'm:collect') {
    const f = c.forms[form];
    if (name === 'amount' || name === 'code') refill(f, shareOf(c, f)); else if (name.startsWith('s:')) f.sure = false;
    return;
  }
  if (form !== 'm:price') return;
  const f = c.forms[form];
  f.got = null;
  if (name !== 'id') return;
  const o = c.w.finance.rows.find(r => r.id === value);
  if (o) Object.assign(f, { amount: String(o.amount), count: String(o.count), cost: o.cost == null ? '' : String(o.cost), price: String(Math.round(o.amount / o.count)) });
}
