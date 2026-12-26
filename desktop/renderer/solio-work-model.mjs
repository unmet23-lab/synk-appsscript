/* 솔리오 「가게 업무」의 셈과 글(2026-12-22). DOM이 없다.
   주문마다 지금 할 일(step)과 받아 주는 일(can)은 본체 solio-daily-ledger.cjs가 정한다. 여기서는 그 답을 묶음, 줄, 단추로 옮기기만 한다.
   본체가 거절할 단추를 세우지 않도록 단추마다 필요한 can을 NEEDS에 적고, tests/solio-work-model.test.mjs가 실제 본체를 눌러 맞는지 본다 */
import { readOps, OPS_DRAFT } from './solio-today-ops.mjs';
import { dayPrice } from './solio-day-price.mjs';

export const WORK_ROOM = '가게 업무';
export const TABS = Object.freeze([['orders', '주문'], ['money', '돈'], ['routine', '자주 하는 일'], ['data', '자료']]);
export const KIND_LABELS = Object.freeze({ lead: '놓친 매출', balance: '변경 견적과 잔금', shop: '가게 점검', delivery: '납품', tax: '정산', wait: '빈자리', faq: '반복 질문', work: '업종별 업무' });
export const KIND_ORDER = Object.freeze(Object.keys(KIND_LABELS));

const str = v => (typeof v === 'string' ? v : '');
const list = v => (Array.isArray(v) ? v : []);
const int = v => (Number.isSafeInteger(v) ? v : null);
export const num = n => Number(n || 0).toLocaleString('ko-KR');
export const won = n => `${num(n)}원`;
/* 사람이 적은 금액: 「42,000원」도 42000으로 읽는다. 숫자가 아니면 null */
export function numOf(v) {
  const s = String(v ?? '').normalize('NFKC').replace(/[\s,]/g, '').replace(/원$/, '');
  return /^-?\d{1,13}$/.test(s) ? Number(s) : null;
}

/* ── 날 ── */
const DAY = 86400000, WEEK = '일월화수목금토';
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(str(s));
export const addDay = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
export function dayKo(d, today = '') {
  if (!isDay(d)) return '날짜 없음';
  const gap = isDay(today) ? Math.round((Date.parse(d) - Date.parse(today)) / DAY) : NaN;
  if (gap >= -1 && gap <= 1) return ['어제', '오늘', '내일'][gap + 1];
  const [y, m, n] = d.split('-').map(Number);
  return `${isDay(today) && today.slice(0, 4) === d.slice(0, 4) ? '' : `${y}년 `}${m}월 ${n}일 ${WEEK[new Date(d).getUTCDay()]}요일`;
}
/* 좁은 자리에는 요일을 뺀다: 「12월 27일」 */
export const dayShort = (d, today = '') => dayKo(d, today).replace(/ .요일$/, '');
/* 「오늘 보내고」, 「12월 19일 토요일에 보내고」 */
export const onDay = (d, today) => { const s = dayKo(d, today); return s.length > 2 ? `${s}에` : s; };
/* 단추처럼 좁은 자리: 「어제」, 「12월 20일에」 */
export const onShort = (d, today) => { const s = dayShort(d, today); return s.length > 2 ? `${s}에` : s; };
export const clockOf = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/* 본체가 준 글 속의 2026-12-28을 「12월 28일」로 바꿔 읽는다 */
export const sayDays = (text, today) => str(text).replace(/\d{4}-\d{2}-\d{2}/g, d => dayShort(d, today));
export const whenKo = (o, today) => [dayKo(o.date, today), str(o.time)].filter(Boolean).join(' ');
/* 24시 시각은 사장님이 말하는 대로 읽는다: 15:00 → 오후 3시, 09:30 → 오전 9시 30분 */
export const clockKo = text => str(text).replace(/\b([01]\d|2[0-3]):([0-5]\d)\b/g, (_, h, m) => `${+h < 12 ? '오전' : '오후'} ${+h % 12 || 12}시${m === '00' ? '' : ` ${+m}분`}`);
/* 손님께 보내는 글의 날과 시각. 하루 뒤에 읽을 수도 있어 「내일」이라고 하지 않고, 요일까지 적어 날이 다르면 손님이 알아채게 한다 */
export const slotKo = (o, today = '') => { const day = dayKo(o.date); return `${isDay(today) && day.startsWith(`${today.slice(0, 4)}년 `) ? day.slice(6) : day} ${clockKo(o.time)}`; };
/* 받침에 맞춰 조사를 붙인다. 「으로」는 ㄹ 받침 뒤에서 「로」가 된다(20일로). 20%는 퍼센트, 15:00은 시, 15:30은 분, 500g은 그램, 2L는 리터로 읽는다 */
export function josa(word, pair) {
  const said = String(word).replace(/%$/, '퍼센트').replace(/:00$/, '시').replace(/:\d\d$/, '분').replace(/(\d) ?[km]?g$/i, '$1그램').replace(/(\d) ?m?l$/i, '$1리터');
  const [a, b] = pair.split('/'), c = said.replace(/[^가-힣0-9A-Za-z]+$/, '').slice(-1), code = c.charCodeAt(0) - 0xac00;
  const hangul = code >= 0 && code < 11172, has = (hangul ? code % 28 > 0 : /[013678LMNRlmnr]/.test(c)) && !(a === '으로' && (hangul ? code % 28 === 8 : /[178LRlr]/.test(c)));
  return `${word}${has ? a : b}`;
}
/* 가격표에 「1벌 35,000원」으로 적은 상품은 「30개」가 아니라 「30벌」로 적는다. 사람은 「명」으로 센다. 세는 말을 적지 않은 상품은 「개」다 */
export const unitKo = per => (per === '인' ? '명' : /^(?:ea|pcs|갠)$/i.test(str(per)) ? '개' : str(per) || '개');
export const countKo = (n, o) => `${num(n)}${str(o?.unit) || '개'}`;
/* 주문과 그 품목들에 세는 말(unit)을 붙인다. 그렇게 파는 상품이 없는 가게면 받은 것을 그대로 둔다 */
const unitsIn = catalog => {
  const by = new Map(catalog.filter(c => c.per).flatMap(c => [c.item, c.raw].filter(Boolean).map(name => [same(name), unitKo(c.per)]))), known = new Set(catalog.map(c => same(c.item))), of = item => by.get(same(item)) || (known.has(same(item)) ? '' : by.get(kinOf([...by.keys()], item)));
  const put = o => {
    if (!o || typeof o !== 'object') return o;
    const unit = of(o.item), next = unit ? { ...o, unit } : { ...o };
    for (const k of ['lines', 'goods', 'returns', 'returnable']) if (Array.isArray(o[k])) next[k] = o[k].map(put);
    for (const k of ['pending', 'amend']) if (o[k]) next[k] = put(o[k]);
    return next;
  };
  return by.size ? put : o => o;
};
const localDay = ms => { const d = new Date(ms); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };

/* ── 본체 답 읽기: 없는 칸은 빈 것으로 두어, 자료가 덜 온 때에도 방이 멈추지 않는다 ── */
const growthOf = g => ({
  people: list(g.people), bands: list(g.bands), types: list(g.types), channels: list(g.channels), conditions: list(g.conditions), jobs: list(g.jobs), plans: list(g.plans),
  goal: g.goal || null, before: g.before || null, bestChannel: g.bestChannel || null, bestOffer: g.bestOffer || null, week: g.week?.last && g.week.prior ? { ...g.week, actions: list(g.week.actions) } : null, period: str(g.period), offer: !!g.offer,
  stock: { allocations: list(g.stock?.allocations), risks: list(g.stock?.risks), items: list(g.stock?.items), missing: list(g.stock?.missing), total: str(g.stock?.total), draft: str(g.stock?.draft), purchases: list(g.stock?.purchases) }, pricing: list(g.pricing?.items),
});
/* 저장한 영업시간. 저장한 적이 없으면 가게 정보에 글로 적어 둔 옛 줄에서 읽은 것이 온다(saved: false) */
const hoursOf = x => ({ saved: !!x.saved, open: str(x.open), close: str(x.close), closed: list(x.closed), holidays: list(x.holidays), leadHours: int(x.leadHours), dayLimit: int(x.dayLimit), hourly: int(x.hourly) || 0, say: str(x.say), old: !!x.old });
export function readWork(model) {
  const m = model && typeof model === 'object' ? model : {}, d = m.daily && typeof m.daily === 'object' ? m.daily : {};
  const ledger = d.ledger || {}, finance = d.finance || {}, routine = d.routine || {}, setup = d.setup || {}, saved = setup.saved || {}, unit = unitsIn([...list(m.units), ...list(m.catalog)]);
  return {
    ready: !!model, shop: str(m.shop), elsewhere: list(m.elsewhere), hours: hoursOf(m.hours && typeof m.hours === 'object' ? m.hours : {}), today: str(ledger.today) || localDay(Date.now()),
    orders: list(m.orders).map(unit), rows: list(ledger.rows).map(unit), external: list(ledger.external), customers: list(ledger.customers), undo: ledger.undo || null, usage: ledger.usage || null,
    rules: list(m.rules), proposals: list(m.proposals), catalog: list(m.catalog), fees: list(m.fees), units: list(m.units), tomorrow: str(m.tomorrow), prep: { day: str(m.prep?.day), jobs: list(m.prep?.jobs), needs: list(m.prep?.needs), incomplete: !!m.prep?.incomplete }, profit: str(m.profit), report: str(m.report), options: list(m.options),
    training: m.training && typeof m.training === 'object' ? m.training : null, notice: str(m.notice), mobile: list(d.mobile?.orders),
    finance: { ...finance, rows: list(finance.rows), flow: list(finance.flow), events: list(finance.events), tests: list(finance.tests), omitted: list(finance.omitted), base: finance.base || null, oldCount: finance.oldCount || 0, shortage: finance.shortage || null },
    growth: growthOf(d.growth && typeof d.growth === 'object' ? d.growth : {}),
    routine: { templates: routine.templates || {}, jobs: list(routine.jobs), industry: str(routine.industry) || '기타' },
    setup: { industries: list(setup.industries), active: !!setup.active, notices: list(setup.notices), known: list(setup.known), stock: list(setup.stock),
      saved: { industry: str(saved.industry) || '기타', prices: list(saved.prices), bookings: list(saved.bookings), stock: list(saved.stock) },
      candidates: { prices: list(setup.candidates?.prices), bookings: list(setup.candidates?.bookings) } },
  };
}
export const orderOf = (w, id) => w.orders.find(o => o.id === id) || null;
export const rowOf = (w, key) => allRows(w).find(r => r.key === key) || null;
/* 견적 비서와 가져온 예약은 번호가 이 가게의 주문과 겹칠 수 있어 열쇠를 나눈다. made는 건네기 전에 다 만들었다고 적은 것이다 */
const made = (w, id) => w.growth.jobs.some(j => j.id === id && !j.done && list(j.checked).includes('제작'));
export const allRows = w => [...w.rows.map(r => ({ ...r, key: r.id, own: true, can: list(r.can), payments: list(r.payments), amend: r.amend || null, goods: list(r.goods), parts: list(r.parts), returns: list(r.returns), returnable: list(r.returnable), left: int(r.left) || 0, made: made(w, r.id) })), ...w.external.map(r => ({ ...r, key: `x:${r.id}`, own: false, can: [] }))];

/* ── 돈 ── */
export const restOf = r => (r.own ? r.amount - (int(r.paid) ?? 0) : int(r.balance) ?? 0);
/* 지금 받을 돈. 나눠 받기로 했으면 날이 된 회차만 부르고, 아니면 남은 돈 모두다 */
export const claimOf = r => (r.claim && r.claim.label !== '남은 금액' ? { name: r.claim.label, amount: r.claim.amount } : { name: '', amount: restOf(r) });
/* 이 주문에 든 비용. 직접 적은 것이 먼저고, 없으면 업무 폴더의 원가표로 셈한 것이다. 모르면 null */
export const spentOn = (w, id) => int(w.finance.rows.find(x => x.id === id)?.cost);
const NOW = Object.freeze(['late', 'today', 'change', 'heard', 'amend', 'due', 'paid', 'eve', 'quiet', 'unsent']);
/* 받는 날을 앞두고 확인 글을 보낼 주문(eve)은 건넬 예정이어도 지금 할 일이다. 돈을 적을 주문이면 그 일이 먼저다 */
const todo = r => (r.step === 'booked' && r.eve === 'ask' ? 'eve' : r.step);
const PAST = Object.freeze(['over', 'done', 'off']);
const live = r => !PAST.includes(r.step) && (r.own ? r.confirmed : ['booked', 'today', 'late'].includes(r.step));
export const isOwed = r => live(r) && restOf(r) > 0;
export function moneyWords(r) {
  if (r.step === 'off') return r.refunded > 0 ? `${won(r.refunded)} 돌려드림` : '';
  if (!live(r) && r.step !== 'done') return '';
  if (r.own ? int(r.paid) === null : int(r.balance) === null) return r.own ? '받은 돈 안 적음' : '';
  const rest = restOf(r);
  return rest > 0 ? `남은 ${won(rest)}` : '다 받음';
}
/* 표에 세울 이름과 값. 「받은 돈: 남은 70,000원」처럼 이름과 값이 어긋나지 않게 함께 낸다 */
export function moneyRow(r) {
  const words = moneyWords(r);
  return !words ? null : r.step === 'off' ? ['돌려드린 돈', won(r.refunded)] : restOf(r) > 0 ? ['남은 돈', won(restOf(r))] : ['받은 돈', words];
}
export function totalsOf(rows) {
  const owed = rows.filter(isOwed), quiet = rows.filter(r => r.step === 'quiet');
  return { owed: owed.reduce((n, r) => n + restOf(r), 0), owedCount: owed.length, quiet: quiet.length };
}

/* 같은 손님께 받을 돈이 남은 주문이 둘 이상이면 한 번에 받은 돈을 나눠 적을 수 있다. 받을 날이 이른 것부터 세운다. unknown은 받은 돈을 아직 안 적은 주문이다 */
export function owedBy(w) {
  const by = new Map(), dayTo = r => r.due || r.date || '';
  for (const r of allRows(w)) if (r.own && r.code && r.can.includes('deposit')) by.set(r.code, [...(by.get(r.code) || []), { id: r.id, r, limit: restOf(r), unknown: int(r.paid) === null }]);
  return [...by].filter(([, rows]) => rows.length > 1).map(([code, rows]) => ({ code, rows: rows.sort((a, b) => dayTo(a.r).localeCompare(dayTo(b.r))), sum: rows.reduce((n, x) => n + x.limit, 0) }));
}

/* ── 목록 ── */
export const GROUPS = Object.freeze([['now', '지금 할 일'], ['booked', '건넬 예정'], ['wait', '기다리는 중'], ['past', '지난 주문']]);
export const groupOf = r => (NOW.includes(todo(r)) ? 'now' : ['booked', 'hold'].includes(r.step) ? 'booked' : ['wait', 'owing'].includes(r.step) ? 'wait' : 'past');
/* 줄을 세우는 날: 돈을 기다리면 받기로 한 날, 건넨 주문은 건넨 날, 나머지는 받는 날 */
const dayOf = r => (r.step === 'owing' ? r.due : r.done || r.date) || '';
const byTime = (a, b) => `${dayOf(a)}${a.time || ''}`.localeCompare(`${dayOf(b)}${b.time || ''}`);
const WHAT = Object.freeze({ late: '건넸는지 적기', today: '건네기', change: '조건 바꿔 답하기', heard: '답 확인하기', amend: '바꾼 조건 정하기', due: '남은 돈 확인하기', paid: '받은 돈 적기', eve: '확인 글 보내기', quiet: '다시 연락하기', unsent: '견적 보내기' });
/* 묶음은 「첫 품목 외 N가지」로 부른다. 여러 품목을 더한 수량은 무엇이 몇 개인지 말하지 못하므로 붙이지 않는다 */
const goodsOf = o => list(o.lines).filter(l => !l.fee);
/* 여러 품목을 더한 수는 한 가지 말로 셀 수 없어 「개」로 둔다 */
export const totalKo = (n, r) => countKo(n, list(r.goods).length > 1 ? null : r);
export const orderName = r => {
  const item = str(r.item) || '품목 확인', kinds = r.kinds || goodsOf(r).length || 1;
  return kinds > 1 ? (/ 외 \d+가지$/.test(item) ? item : `${item} 외 ${num(kinds - 1)}가지`) : `${item}${r.count > 1 ? ` ${countKo(r.count, r)}` : ''}`;
};
const sentWords = (r, today) => (r.sentAt ? `${dayKo(localDay(r.sentAt), today)} 보냄` : '');
const gaveWords = (r, today) => `${r.done ? `${dayShort(r.done, today)} ` : ''}건넴`;
export function orderLine(r, today) {
  const who = r.own ? r.code : r.source, when = whenKo(r, today), step = todo(r), ready = [r.left ? `남은 ${totalKo(r.left, r)}` : '', r.made ? '다 만듦' : ''].filter(Boolean).join(', '), part = r.step === 'due' ? claimOf(r).name : '';
  const sub = r.step === 'today' ? [`${when} ${WHAT.today}`, ready] : r.step === 'late' ? [when, WHAT.late, r.left ? `남은 ${totalKo(r.left, r)}` : ''] : step === 'booked' ? [when, ready] : r.step === 'hold' ? [when, '바꾼 조건의 답 기다림', ready] : r.step === 'wait' ? [when, sentWords(r, today)]
    : r.step === 'owing' ? [`${dayShort(r.due, today)} 받기로 함`, gaveWords(r, today)] : NOW.includes(step) ? [part ? `${part} 확인하기` : WHAT[step], r.delivered ? gaveWords(r, today) : when, ready]
      : r.step === 'done' && r.done ? [gaveWords(r, today)] : [when, { done: '건넴', off: '취소', over: '답할 기한 지남' }[r.step]];
  return { key: r.key, title: orderName(r), sub: [...sub, who].filter(Boolean).join(', '), right: int(r.amount) === null ? '' : won(r.amount), note: moneyWords(r),
    tone: r.step === 'late' ? 'bad' : NOW.includes(step) ? 'ask' : '', quiet: PAST.includes(r.step) };
}
const plain = s => str(s).normalize('NFKC').replace(/\s/g, '').toLowerCase();
/* 지난 주문은 쌓이기만 하므로 최근 것만 세우고, 나머지는 「더 보기」나 찾기로 본다. hide는 접어 둔 건수다 */
const LATEST = 30;
export function orderGroups(w, { q = '', filter = '', past = false } = {}) {
  const want = plain(q), rows = allRows(w).filter(r => (filter === 'owed' ? isOwed(r) : filter === 'quiet' ? r.step === 'quiet' : true))
    .filter(r => !want || [r.item, r.code, r.id, r.source, r.date, dayKo(r.date, w.today), r.amount, ...(r.kinds > 1 ? list(orderOf(w, r.id)?.lines).map(l => l.item) : [])].some(v => plain(String(v ?? '')).includes(want)));
  return GROUPS.map(([key, title]) => {
    const own = rows.filter(r => groupOf(r) === key);
    own.sort(key === 'now' ? (a, b) => NOW.indexOf(todo(a)) - NOW.indexOf(todo(b)) || byTime(a, b) : key === 'past' ? (a, b) => byTime(b, a) : byTime);
    const hide = key === 'past' && !want && !past ? Math.max(0, own.length - LATEST) : 0;
    return { key, title, rows: hide ? own.slice(0, LATEST) : own, hide };
  }).filter(g => g.rows.length);
}

/* ── 묶음과 바뀐 조건 ── */
const linesOf = o => (list(o.lines).length ? o.lines : [{ item: o.item, count: o.count, price: o.price, unit: o.unit }]);
const lineName = l => `${l.item}${l.automatic ? ` ${num(l.count)}번` : l.fee && l.count === 1 ? '' : ` ${countKo(l.count, l)}`}`;
/* 품목과 비용을 한 줄씩. 급행료는 상품에만 붙는다 */
export function billOf(o) {
  if (!list(o?.lines).length) return [];
  const goods = goodsOf(o).reduce((n, l) => n + l.price * l.count, 0);
  return [...o.lines.map(l => [lineName(l), won(l.price * l.count)]), ...(o.rate ? [[`급행료 ${o.rate}%`, won(Math.round(goods * (100 + o.rate) / 100) - goods)]] : [])];
}
/* 두 조건에서 달라진 것만 [이름, 앞, 뒤]로 낸다. 품목이 여럿이면 줄마다 견주고, 앞이 비면 더한 것, 뒤가 비면 뺀 것이다.
   바꾸는 중인 견적, 손님께 보낸 바꾼 조건, 지난 기록이 모두 이 셈을 쓴다 */
export function changesOf(a, b, today = '') {
  const x = linesOf(a), y = linesOf(b), out = [], add = (name, was, is) => { if (was !== is) out.push([name, was, is]); };
  if (a.date === b.date) add('받는 시각', a.time, b.time);
  else if (a.time === b.time) add('받는 날', dayKo(a.date, today), dayKo(b.date, today));
  else add('받는 날', whenKo(a, today), whenKo(b, today));
  if (x.length + y.length === 2) {
    add('품목', x[0].item, y[0].item);
    // 적고 있는 견적(b)에는 세는 말이 없다. 같은 품목이면 지금 약속의 것으로 센다
    const to = y[0].unit || same(x[0].item) !== same(y[0].item) ? y[0] : x[0];
    add('수량', countKo(x[0].count, x[0]), countKo(y[0].count, to));
    add(`한 ${str(to.unit) || '개'} 가격`, won(x[0].price), won(y[0].price));
  } else for (const item of new Set([...x, ...y].map(l => l.item))) add(item, ...[x, y].map(all => { const l = all.find(r => r.item === item); return l ? `${lineName(l).slice(item.length + 1)} ${won(l.price * l.count)}`.trim() : ''; }));
  add('수량 할인', cutSay(a.tier, x[0]), cutSay(b.tier, y[0].unit || same(x[0].item) !== same(y[0].item) ? y[0] : x[0]));
  add('급행료', a.rate ? `${a.rate}%` : '', b.rate ? `${b.rate}%` : '');
  add('조건', oneLine(a.terms), oneLine(b.terms));
  add('금액', won(a.amount), won(b.amount));
  return out;
}
const cutSay = (t, l) => (t ? `${countKo(t.min, l)}부터 ${won(t.sale)}` : '');
const oneLine = s => str(s).trim().replace(/\s*\n\s*/g, ' ');
const changed = (was, is) => (!was ? `${is} 더함` : !is ? `${was} 뺌` : `${was}에서 ${josa(is, '으로/로')}`);
export function changeTable(a, b, today) {
  const gap = b.amount - a.amount;
  return changesOf(a, b, today).map(([name, was, is]) => [name, name === '조건' ? is || '없앰' : `${changed(was, is)}${name === '금액' ? `, ${won(Math.abs(gap))} ${gap > 0 ? '늘어남' : '줄어듦'}` : ''}`]);
}
const changeWords = (a, b, today) => ['조건을 바꿈', ...changesOf(a, b, today).map(([name, was, is]) => (name === '조건' ? '적어 둔 조건 고침' : `${name} ${changed(was, is)}`))].join(', ');

/* ── 고른 주문 한 건 ── */
/* 단추마다 본체의 can 가운데 무엇이 있어야 하는가. 빈 것은 화면만 옮기는 일이라 본체에 묻지 않는다 */
export const NEEDS = Object.freeze({ copyQuote: 'copy', copyFollow: 'follow', sent: 'sent', follow: 'follow', agree: 'answer', reply: 'answer', answer: 'answer', edit: 'edit', drop: 'drop', decline: 'cancel', cancel: 'cancel',
  pay: 'deposit', payPart: 'deposit', unpaid: 'correct', plan: 'plan', fix: 'correct', revision: 'revision', delay: 'delay', again: '', bill: '', deliver: 'deliver', handOnly: 'deliver', hand: 'deliver', fixDate: 'correctDate', cost: 'cost', memo: 'link', phone: 'mobile', remove: 'remove', partly: 'part', restOff: 'closeRest', giveBack: 'refundPart', together: 'deposit', copyEve: 'eve', eve: 'eve' });
/* 손님께 보낼 견적 글. 「오늘」의 답장과 가게 업무의 견적이 같은 글로 나간다. 물건을 파는 가게도 예약을 받는 가게도 그대로 보낼 수 있는 말이다.
   주소는 누를 때 본체가 새로 내준다. 바꾼 조건이면 이미 주신 돈을 빼고 얼마가 남는지, 더 주셨으면 얼마를 돌려드리는지까지 적는다.
   예약금처럼 먼저 지킬 조건을 적어 두었거나 조건을 바꾸는 글이면, 답만 하면 잡아 둔다고 하지 않는다 */
const HELLO = '안녕하세요, 문의 주셔서 감사합니다.';
export function quoteText(o, link = '', { change = false, paid = 0, today = '' } = {}) {
  if (!o) return '';
  const bill = billOf(o), many = bill.length > 0, terms = str(o.terms).trim(), main = goodsOf(o)[0] || o;
  return [change ? '바뀐 내용으로 다시 보내 드립니다.' : HELLO,
    `${slotKo(o, today)}에 ${many ? '아래 내용으로' : orderName(o)} 가능합니다. 금액은 ${many || o.count > 1 ? '모두 ' : ''}${won(o.amount)}입니다.${!many && o.rush ? ` 급행료 ${o.rate}%를 포함했습니다.` : ''}`, ...bill.map(x => x.join(' ')),
    o.tier ? main.count >= o.tier.min ? `${countKo(o.tier.min, main)}부터 깎아 드리는 가격으로 셈했습니다.` : `${countKo(o.tier.min, main)}부터는 한 ${str(main.unit) || '개'}에 ${won(o.tier.sale)}으로 해 드립니다.` : '',
    terms, !change || !(paid > 0) || o.amount === paid ? '' : o.amount > paid ? `이미 주신 ${won(paid)}을 빼면 ${won(o.amount - paid)}이 남습니다.` : `이미 주신 ${won(paid)} 가운데 ${won(paid - o.amount)}을 돌려드립니다.`,
    link ? `아래 주소에서 ${change ? '바뀐 ' : ''}내용을 확인하고 ${change || terms ? '답해 주세요' : '답해 주시면 바로 잡아 두겠습니다'}.\n${link}` : ''].filter(Boolean).join('\n');
}
/* 바라는 시각이 안 될 때 손님께 여쭐 글. 되는 시각(options)이 있으면 함께 적고, 같은 날이면 날을 되풀이하지 않는다. 없으면 본체가 준 말(ask)로 여쭌다. 그 말도 없으면 인사만 남은 글을 내지 않고 비운다. first는 이 손님께 처음 보내는 글이다 */
export function slotText(options, ask, { today = '', first = false } = {}) {
  const at = list(options).map((o, i, all) => (all[i - 1]?.date === o.date ? clockKo(o.time) : slotKo(o, today)));
  const body = !at.length ? str(ask).trim() : `말씀하신 시간은 어렵습니다. ${at.length > 1 ? `${at.join(' 또는 ')} 가운데 편한 시간이 있으실까요?` : `${josa(at[0], '은/는')} 괜찮으실까요?`}`;
  return body && first ? `${HELLO}\n${body}` : body;
}
/* 이 주문에서 지금 손님이 답할 견적. 조건을 바꾸는 중이면 바꾼 조건이고, 답과 주소는 그 판의 번호로 주고받는다 */
export const askedOf = (r, w) => { const o = orderOf(w, r.id); return r.amend ? o?.pending || null : o; };
export const askText = (r, w, link = '') => quoteText(askedOf(r, w), link, { change: !!r.amend, paid: int(r.paid) ?? 0, today: w.today });
const KICK = Object.freeze({ late: '받는 날이 지난 주문', today: '오늘 건넬 주문', change: '조건을 바꿔 달라는 주문', heard: '답이 온 견적', amend: '조건을 바꾸는 주문', hold: '바꾼 조건의 답을 기다리는 주문', due: '돈을 받기로 한 날', paid: '예약 확정', quiet: '답이 없는 견적', unsent: '아직 안 보낸 견적',
  booked: '건넬 예정', wait: '답 기다리는 중', owing: '돈을 기다리는 주문', over: '답할 기한이 지난 견적', done: '건넨 주문', off: '취소한 주문' });
/* 지금 할 일 하나(go)와 곁 단추(side), 손님이 답했을 때 누를 것(answer), 「더 하기」에 접어 둔 일(more). change는 손님께 물은 바꾼 조건이고, 답을 받을 때까지 앞 약속은 그대로다. reply는 손님이 메일로 보낸 글, draft는 손님께 보낼 글이고 side면 글 옆에서 복사한다. copied는 견적 글을 방금 복사했는지(다음 단추가 「보냈어요」로 바뀐다) */
export function orderPlan(r, w, { copied = false, made = false } = {}) {
  const o = orderOf(w, r.id), today = w.today, rest = restOf(r), can = r.can, has = k => !NEEDS[k] || can.includes(NEEDS[k]), cost = spentOn(w, r.id);
  // 일부를 먼저 건넸거나 환불한 주문(pieces). 앞서 건넨 수량(gone)과 남은 수량(left)을 먼저 말하고, 조건 바꾸기와 취소 대신 남은 것을 정리하는 길을 낸다
  const gone = list(r.parts).reduce((n, x) => n + x.qty.reduce((a, q) => a + q, 0), 0), left = int(r.left) || 0, backs = list(r.returns).reduce((n, x) => n + x.amount, 0), pieces = !r.delivered && (left > 0 || backs > 0), gave1 = left ? '다 건넸어요' : '건넸어요';
  const next = r.amend ? o?.pending || null : null, asked = r.amend || r, claim = claimOf(r), split = list(r.payments).length > 0, extra = r.rework ? r.rework.used - r.rework.free - (r.billed || 0) : 0;
  const go = [], side = [], more = [], put = (at, act, label, extra = {}) => { if (has(act)) at.push({ act, label, ...extra }); };
  const p = { kicker: r.delivered && r.step === 'paid' ? KICK.done : r.delivered && r.step === 'due' && !r.due ? '돈을 덜 받은 주문' : KICK[r.step] || '', title: orderName(r), lead: '', reply: '', draft: null, change: null, answer: [], said: [], why: '', payAsk: asked.payAsk === true, payFirst: asked.payFirst === true, terms: str((next || o)?.terms), excess: r.amend && int(r.paid) !== null ? Math.max(0, r.paid - r.amend.amount) : 0 };
  // 온 답을 어떻게 읽어야 하는지. 앱이 읽지 못한 글이 있으면 그 말이 먼저다
  const came = (x, plain) => x?.unread ? '메일로 답이 왔지만 첨부가 있거나 글이 비어 있어 앱이 다 읽지 못했습니다. 메일에서 원문을 읽어 보시고 아래에서 눌러 주세요.'
    : r.shared > 1 ? `같은 메일로 견적을 ${num(r.shared)}건 보낸 손님의 답입니다. 어느 견적의 답인지 읽어 보시고 아래에서 눌러 주세요.` : plain;
  const said = () => { const a = []; put(a, 'agree', '이대로 하겠대요'); put(a, 'edit', '바꿔 달래요'); if (r.amend) put(a, 'drop', '바꾸지 않기로 했어요'); else put(a, 'decline', '안 하겠대요'); put(a, 'reply', '확인 주소에서 온 답 붙여 넣기'); return a; };
  const later = r.due ? '받을 날 바꾸기' : '받을 날 정하기', what = claim.name ? `${claim.name} ${won(claim.amount)}` : `남은 ${won(rest)}`;
  const gave = r.done ? `${onDay(r.done, today)} 건넨 주문` : '이미 건넨 주문';
  const fill = rest > 0 && int(r.paid) !== null && r.paid > 0 ? `남은 ${won(rest)}` : won(rest);
  if (r.step === 'late' || r.step === 'today') {
    // 늦은 주문은 약속한 날에 건넸을 때가 가장 많다. 그날로 적고, 다른 날이면 「더 하기」에서 고른다
    const late = r.step === 'late', date = late ? r.date : today, on = late ? `${onShort(r.date, today)} ` : '';
    p.lead = late ? `${dayKo(r.date, today)} ${r.time}에 건네기로 한 주문입니다. 건네셨으면 적어 주세요.` : rest > 0 ? `${r.time}에 건넵니다. 받을 돈이 ${won(rest)} 남았습니다.` : `${r.time}에 건넵니다. 돈은 다 받으셨습니다.`;
    put(go, 'deliver', rest > 0 ? `${fill} 받고 ${on}${gave1}` : `${on}${gave1}`, { rest: rest > 0, date });
    if (rest > 0) { put(side, 'handOnly', '건네기만 했어요', { date }); put(side, 'payPart', '돈만 받았어요'); }
    if (late) put(more, 'hand', '다른 날 건넸어요');
  } else if (r.step === 'paid') {
    p.lead = r.delivered ? `${gave}인데 받은 돈을 아직 적지 않았습니다.` : '예약이 확정됐습니다. 받은 돈이 있으면 적어 주세요.';
    put(go, 'pay', `${won(rest)} 다 받았어요`, { add: rest });
    put(side, 'payPart', '일부만 받았어요');
    put(side, 'unpaid', '아직 못 받았어요');
  } else if (r.step === 'due' || r.step === 'owing') {
    p.lead = [r.delivered ? `${gave}입니다.` : '', !r.due ? `남은 ${won(rest)}을 아직 받지 못했습니다.` : r.step === 'owing' ? `${what}은 ${onDay(r.due, today)} 받기로 했습니다.` : `${onDay(r.due, today)} 받기로 한 ${claim.name ? josa(claim.name, '이/가') : '돈이'} ${won(claim.amount)} 있습니다.`].filter(Boolean).join(' ');
    put(go, 'pay', `${claim.name ? `${claim.name} ` : ''}${won(claim.amount)} 받았어요`, { add: claim.amount });
    const text = str(w.growth.jobs.find(j => j.id === r.id)?.draft);
    if (text) p.draft = { label: r.step === 'owing' ? '남은 돈을 알려 드릴 글' : '남은 돈을 여쭐 글', text, side: true };
    put(side, 'payPart', split ? '다르게 받았어요' : '일부만 받았어요');
    put(side, split ? 'plan' : 'unpaid', later);
  } else if (todo(r) === 'eve') {
    // 받는 날을 앞두고는 확인 글부터 보낸다. 돈을 적는 단추는 곁에 둔다
    p.kicker = `${onShort(r.date, today)} 건넬 주문`;
    p.lead = `${whenKo(r, today)}에 건넬 주문입니다. 약속을 잊지 않으시게 아래 글을 보내 주세요.${int(r.paid) === null ? ' 받은 돈을 적으면 남은 금액도 글에 들어갑니다.' : ''}`;
    p.draft = { label: '보낼 확인 글', text: str(r.draft) };
    if (copied) { put(go, 'eve', '확인했어요'); put(side, 'copyEve', '글 다시 복사'); } else { put(go, 'copyEve', '확인 글 복사'); put(side, 'eve', '이미 확인했어요'); }
    if (rest > 0) { put(side, 'payPart', '받은 돈 적기'); put(side, split ? 'plan' : 'unpaid', later); }
    put(more, 'hand', '미리 건넸어요');
  } else if (r.step === 'booked') {
    if (rest > 0) {
      p.lead = r.due ? `${what}은 ${onDay(r.due, today)} 받기로 했습니다.` : `남은 ${won(rest)}을 언제 받을지 아직 정하지 않았습니다.`;
      put(go, 'payPart', '받은 돈 적기');
      put(side, split ? 'plan' : 'unpaid', later);
      put(more, 'hand', '미리 건넸어요');
    } else {
      // 받는 날까지 누를 것이 없으므로 노란 단추를 세우지 않는다
      p.lead = '돈은 다 받으셨습니다. 받는 날에 건네면 됩니다.';
      put(side, 'deliver', '미리 건넸어요', { rest: false, date: today });
    }
    if (r.eve === 'done') p.lead = `약속을 한 번 더 확인한 주문입니다. ${p.lead}`;
  } else if (r.step === 'hold' || r.step === 'amend') {
    const ask = has('agree');
    p.lead = r.step === 'hold' ? `${asked.mail ? '바꾼 견적을 메일로 보냈습니다. ' : ''}손님이 답하기 전까지 지금 약속은 그대로입니다. ${asked.mail ? '' : '바꾼 견적을 보내고, '}답이 오면 아래에서 눌러 주세요.`
      : r.amend?.change ? '손님이 바꾼 조건도 다르게 해 달라고 하셨습니다. 조건을 다시 바꾸거나, 앞서 한 약속 그대로 두세요.'
        : !ask ? '바꾼 조건에 답할 기한이 지났습니다. 다시 보내거나, 앞서 한 약속 그대로 두세요.'
          : r.shared ? came(r.amend, '바꾼 조건을 보낸 메일에 답이 왔습니다. 읽어 보시고 아래에서 눌러 주세요.') : '앞서 약속한 날이 됐습니다. 어느 조건으로 건넬지 먼저 정해 주세요.';
    if (r.step === 'amend' && r.amend?.answered) p.reply = str(r.amend.reply);
    if (!ask) { put(go, 'edit', '조건 다시 바꾸기'); put(side, 'drop', '앞 약속 그대로 두기'); } else if (r.shared) {
      if (str(r.draft)) p.draft = { label: '답장으로 쓸 글', text: str(r.draft), side: true };
    } else if (r.step === 'hold') {
      p.draft = { label: '보낼 견적 글', text: askText(r, w) };
      if (!copied && !asked.mail) put(go, 'copyQuote', '바꾼 견적 글 복사');
    }
    // 조건을 정하기 전이라도 받을 날이 된 돈은 말하고, 들어온 돈은 들어온 날에 적는다
    if (r.money) p.lead += r.money === 'due' ? ` ${what}도 받을 날이 됐습니다.` : ' 받은 돈도 아직 적지 않았습니다.';
    if (rest > 0) put(r.money ? side : more, 'payPart', '받은 돈 적기');
  } else if (r.step === 'change' || r.step === 'over') {
    p.lead = r.step === 'change' ? '손님이 다른 조건을 원하셨습니다. 조건을 바꿔 견적을 다시 보내 주세요.'
      : `답할 수 있는 기한이 지났습니다. ${r.answered ? '메일로 온 답을 읽어 보시고, ' : ''}다시 진행하려면 조건을 확인하고 새로 보내 주세요.`;
    if (r.step === 'over' && r.answered) p.reply = str(r.reply);
    put(go, 'edit', r.step === 'change' ? '조건 바꾸기' : '새 조건으로 다시 보내기');
  } else if (r.step === 'heard') {
    p.lead = came(r, '보낸 견적에 메일로 답이 왔습니다. 읽어 보시고 아래에서 눌러 주세요.');
    p.reply = str(r.reply);
    if (str(r.draft)) p.draft = { label: '답장으로 쓸 글', text: str(r.draft), side: true };
    p.answer = said();
  } else if (r.step === 'quiet') {
    // 문의 줄이 서지 않는 대화면 다시 연락해도 되는 손님인지 앱이 모른다. 보낼 글을 내지 않고 사장님이 정하게 한다
    const text = str(r.draft);
    p.lead = `${onDay(localDay(r.sentAt), today)} 보낸 견적에 아직 답이 없습니다. ${text ? '아래 글로 한 번 더 연락해 보세요.' : '다시 연락해도 되는 손님인지 앱이 알 수 없어 보낼 글은 만들지 않았습니다. 메일을 읽어 보고 정해 주세요.'}`;
    if (text) p.draft = { label: '다시 연락할 글', text };
    if (!text) put(side, 'follow', '연락했어요', { result: 'done' }); else if (copied) { put(go, 'follow', '연락했어요', { result: 'done' }); put(side, 'copyFollow', '글 다시 복사'); } else { put(go, 'copyFollow', '다시 연락할 글 복사'); put(side, 'follow', '연락했어요', { result: 'done' }); }
    put(side, 'follow', '이대로 두기', { result: 'skip' });
    p.answer = said();
  } else if (r.step === 'unsent') {
    p.lead = '아래 글을 복사해 손님께 보내 주세요. 복사할 때 손님이 답할 주소가 함께 들어갑니다.';
    p.draft = { label: '보낼 견적 글', text: askText(r, w) };
    if (copied) { put(go, 'sent', '보냈어요'); put(side, 'copyQuote', '글 다시 복사'); } else { put(go, 'copyQuote', '견적 글 복사'); put(side, 'sent', '이미 보냈어요'); }
  } else if (r.step === 'wait') {
    p.lead = `${r.follow === 'done' ? '한 번 더 연락하고 ' : `${onDay(localDay(r.sentAt), today)}${r.mail ? ' 메일로' : ''} 보내고 `}답을 기다리는 중입니다. 답이 오면 아래에서 눌러 주세요.`;
    p.answer = said();
  } else if (r.step === 'done') {
    const keep = cost === null ? 0 : r.amount - cost;
    p.lead = [r.closed ? `${josa(totalKo(gone, r), '을/를')} 건네고 나머지는 하지 않기로 했습니다.` : r.done ? `${onDay(r.done, today)} 건넸습니다.` : '건넨 것으로 적었습니다.', backs ? `${won(backs)}을 환불했습니다.` : '', cost === null ? '' : keep < 0 ? `받은 돈보다 비용이 ${won(-keep)} 더 들었습니다.` : `비용을 빼고 ${won(keep)} 남았습니다.`].filter(Boolean).join(' ');
    if (cost === null) put(side, 'cost', '든 비용 적기');
    put(side, 'again', '같은 조건으로 새 견적');
  } else if (r.step === 'off') {
    put(side, 'again', '같은 조건으로 새 견적');
    p.lead = r.refunded > 0 ? `취소하고 ${won(r.refunded)}을 돌려드렸습니다.` : '취소한 주문입니다.';
  }
  // 방금 만든 바꾼 견적은 돈을 적는 일보다 먼저 보낸다. 글을 복사하고 나면 돈을 적을 차례다
  if (made && !copied && r.amend && has('copyQuote') && go[0]?.act !== 'copyQuote') {
    side.unshift(...go.splice(0));
    put(go, 'copyQuote', '바꾼 견적 글 복사');
    Object.assign(p, { kicker: KICK.hold, lead: '손님이 답하기 전까지 지금 약속은 그대로입니다. 바꾼 견적부터 보내 주세요.', draft: { label: '보낼 견적 글', text: askText(r, w) } });
  }
  if (left && !r.delivered) p.lead = `앞서 ${josa(totalKo(gone, r), '을/를')} 건넸고 ${josa(totalKo(left, r), '이/가')} 남았습니다. ${p.lead}`;
  if (pieces) {
    const guide = r.proposal ? '손님이 변경 견적을 확인하기 전까지 기존 약속과 금액을 유지합니다.'
      : r.own && r.confirmed && gone && left && !list(r.returns).length ? '이미 건넨 수량의 가격은 그대로 두고, 남은 수량의 조건은 「남은 수량 변경 견적」에서 바꿀 수 있습니다.'
      : '이미 건네거나 환불한 기록은 그대로 둡니다. 추가 주문은 새 견적으로 보내 주세요.';
    const stop = !r.proposal && has('restOff') ? '남은 수량을 취소하려면 「더 하기」에서 적어 주세요.'
      : !r.proposal && left && int(r.paid) === null ? '남은 수량을 취소하려면 받은 돈부터 적어 주세요.' : '';
    p.why = [guide, stop].filter(Boolean).join(' ');
  }
  p.said = said();
  // 확인 글을 받은 손님이 바꾸거나 취소해 달라고 하면 여기서 바로 잇는다. 일부를 건넨 주문은 아래의 「남은 약속 바꾸기」가 맡는다
  if (r.step === 'booked' && r.eve) { put(p.answer, 'edit', '바꿔 달래요'); put(p.answer, 'cancel', '취소해 달래요'); }
  // 바꾼 조건은 돈을 받는 날과 겹쳐도 늘 함께 보이고, 답도 그 자리에서 적는다
  if (r.amend) {
    if (has('agree')) p.answer = p.said;
    p.change = { rows: next ? [...changeTable(o, next, today), ...(int(r.paid) === null ? [] : [p.excess ? ['돌려드릴 돈', won(p.excess)] : ['바꾸면 남을 돈', next.amount > r.paid ? won(next.amount - r.paid) : '없음']]), ...(has('agree') ? [['답할 기한', dayKo(localDay(next.expires), today)]] : [])] : [],
      copy: has('copyQuote') && go[0]?.act !== 'copyQuote' ? { act: 'copyQuote', label: '글 복사' } : null };
    p.why = '조건을 바꾸는 동안에는 건네거나 취소한 것으로 적을 수 없습니다. 바꾼 조건부터 정해 주세요.';
  }
  if (extra > 0 && !r.amend && can.includes('revision') && has('edit')) side.splice(1, 0, { act: 'edit', label: `추가 수정비 ${won(extra * r.rework.price)} 견적에 넣기` });
  p.go = go[0] || null;
  p.side = side;
  if (r.step === 'unsent') put(more, 'answer', '손님이 벌써 답했어요');
  if (r.step === 'wait') put(more, 'copyQuote', '견적 글 다시 복사');
  if (!r.amend && ![...side, ...p.answer].some(x => x.act === 'edit') && !['change', 'over', 'wait', 'quiet', 'heard'].includes(r.step)) put(more, 'edit', '조건 바꾸기');
  if (['paid', 'due'].includes(r.step)) {
    put(more, 'hand', '벌써 건넸어요');
    if (r.eve === 'ask') { put(more, 'copyEve', '확인 글 복사'); put(more, 'eve', '약속을 확인했어요'); }
  }
  put(more, 'partly', '일부만 건넸어요');
  if (!side.some(x => x.act === 'plan')) put(more, 'plan', split ? '나눠 받기 고치기' : '나눠 받기');
  put(more, 'revision', '수정 요청 적기');
  put(more, 'delay', '늦어질 것 같아요');
  if (owedBy(w).some(g => g.code === r.code)) put(more, 'together', '여러 주문 돈을 한 번에 받았어요');
  if (int(r.paid) !== null && r.amount > 0) put(more, 'fix', '받은 돈 고치기');
  put(more, 'giveBack', '일부 환불했어요');
  // 오늘 두 번에 나눠 건넸으면 고를 수 있는 다른 날이 없다
  if (list(r.parts).at(-2)?.date !== today) put(more, 'fixDate', '건넨 날 고치기');
  if (!side.some(x => x.act === 'cost')) put(more, 'cost', r.expense ? '든 비용 고치기' : '든 비용 적기');
  put(more, 'memo', r.code || r.channel ? '손님 고치기' : '손님 적어 두기');
  if (r.delivered && billMonths(w, r.code).length) put(more, 'bill', '거래 명세와 월말 정산');
  if (r.delivered && !side.some(x => x.act === 'again')) put(more, 'again', '같은 조건으로 새 견적');
  put(more, 'phone', '휴대폰에서 다시 보기');
  put(more, 'restOff', '남은 것은 안 하기로 했어요');
  if (!p.answer.length) put(more, 'cancel', '주문 취소');
  put(more, 'remove', '기록 지우기');
  // 곁에는 둘까지만 세우고, 넘친 것은 「더 하기」의 맨 위에 둔다
  more.unshift(...side.splice(2));
  p.more = more.map(x => ({ ...x, g: /^받을 날/.test(x.label) ? 0 : SHELF[x.act] || 0 })).sort((a, b) => a.g - b.g);
  return p;
}
const SHELF = Object.freeze({ plan: 1, together: 1, fix: 1, giveBack: 1, fixDate: 1, cost: 1, bill: 1, memo: 2, phone: 2, again: 2, restOff: 3, cancel: 3, remove: 3 });
export const lastRework = w => [...w.rows].reverse().find(r => r.rework)?.rework || null;
/* 「2번, 그냥 해 드리는 3번 가운데」, 「4번, 추가로 고친 1번은 10,000원」 */
export const reworkSay = k => `${num(k.used)}번, ${k.used > k.free ? `추가로 고친 ${num(k.used - k.free)}번은 ${won((k.used - k.free) * k.price)}` : `${num(k.free)}번까지 그냥 해 드림`}`;
export function orderTable(r, w) {
  const o = orderOf(w, r.id), today = w.today, cost = r.own ? spentOn(w, r.id) : null, t = [[r.left ? '남은 것 건넬 날' : '받는 날', `${whenKo(r, today)}${r.eve === 'done' ? ', 손님과 확인함' : ''}`]], goods = list(r.goods), back = list(r.returns).reduce((n, x) => n + x.amount, 0) + (r.closed?.refund || 0);
  if (r.left || r.closed) for (const g of goods) t.push([goods.length > 1 ? `건넨 ${g.item}` : '건넨 수량', `${countKo(g.count, g)} 가운데 ${countKo(g.count - g.left, g)}${r.closed && g.left ? ', 나머지는 안 하기로 함' : ''}`]);
  if (r.done) t.push(['건넨 날', dayKo(r.done, today)]);
  if (int(r.amount) !== null) t.push(['금액', int(r.original) !== null && r.original !== r.amount ? `${won(r.amount)}, 처음에는 ${won(r.original)}` : list(o?.lines).length ? won(r.amount) : o && o.count > 1 ? `${won(r.amount)} (${won(o.price)} ${countKo(o.count, o)}${o.rush ? `, 급행 ${o.rate}%` : ''})` : `${won(r.amount)}${o?.rush ? ` (급행 ${o.rate}%)` : ''}`]);
  const credited = list(r.history).reduce((n, x) => n + (x.op === 'creditUse' ? x.after - (x.before || 0) : 0), 0);
  if (int(r.paid) !== null) t.push(['받은 돈', `${won(r.paid)}${credited ? `, 예치금에서 쓴 ${won(credited)} 포함` : ''}`]);
  if (back) t.push(['돌려드린 돈', won(back)]);
  if (live(r) && (r.own ? int(r.paid) !== null : int(r.balance) !== null)) t.push(['남은 돈', restOf(r) > 0 ? `${won(restOf(r))}${r.due && !list(r.payments).length ? `, ${onDay(r.due, today)} 받기로 함` : ''}` : '없음']);
  // 받은 회차를 그대로 두고 금액을 바꾼 주문은 나머지도 처음의 비율이 아니다
  const kept = list(r.payments).some(x => x.closed);
  for (const x of list(r.payments)) t.push([kept ? x.label : `${x.label} ${x.rate}%`, `${won(x.amount)}, ${x.left === 0 ? '받음' : `${onDay(x.date, today)} 받기로 함${x.left < x.amount ? `, 남은 ${won(x.left)}` : ''}`}`]);
  if (r.rework) t.push(['고친 횟수', reworkSay(r.rework)]);
  if (cost !== null) t.push(['든 비용', `${won(cost)}, ${cost > r.amount ? `${won(cost - r.amount)} 모자람` : `${won(r.amount - cost)} 남음`}`]);
  if (int(r.hourly) !== null) t.push(['한 시간에 번 돈', r.hourly < 0 ? `${won(-r.hourly)} 손해` : won(r.hourly)]);
  if (r.code) { const c = w.customers.find(x => x.code === r.code); t.push(['손님', [r.code, c?.memo].filter(Boolean).join(', ')]); }
  if (str(r.channel)) t.push(['알고 오신 곳', r.channel]);
  if (o?.tier) t.push(['수량 할인', cutSay(o.tier)]);
  if (o?.terms) t.push(['조건', o.terms.replace(/\s*\n\s*/g, ' ')]);
  const asking = r.own && r.step !== 'off' && !r.confirmed;
  if (asking && r.sentAt) t.push(['보낸 날', `${dayKo(localDay(r.sentAt), today)}${r.mail ? ', 메일로 보냄' : ''}`]);
  if (asking && o?.expires && r.step !== 'over') t.push(['답할 기한', dayKo(localDay(o.expires), today)]);
  if (str(r.source) && r.source !== '직접 접수') t.push(['온 곳', r.source]);
  return t;
}
/* 건네기 전에 챙길 것: 언제 시작할지, 재료, 끝낸 단계 둘. 단계의 이름은 본체가 정한 것이다 */
export const STEPS = Object.freeze([['준비물', '준비물을 챙겼어요'], ['제작', '다 만들었어요']]);
export function readyPlan(r, w, now = 0) {
  const j = r.step !== 'late' && list(r.can).includes('step') ? w.growth.jobs.find(x => x.id === r.id) : null;
  if (!j) return null;
  const [day = '', time = ''] = str(j.start).split(' '), checked = list(j.checked), at = day && `${dayKo(day, w.today)} ${time}`, passed = now > 0 && `${day} ${time}` < `${localDay(now)} ${clockOf(now)}`;
  return { start: !day || checked.includes('제작') ? '' : passed ? `${at}에 시작할 일입니다. 아직이면 지금 시작해 주세요.` : `${at}부터 준비하면 됩니다.`, materials: list(j.materials).map(qty), checked };
}
/* 이 주문에 적은 돈과 건넨 기록, 바뀐 조건. 돈이 들어온 날과 적은 날이 다르면 둘 다 보인다 */
export function historyOf(r, today) {
  const say = x => {
    const wrote = localDay(x.at), on = dayShort(x.date, today), late = wrote === x.date ? '' : `, ${dayShort(wrote, today)} 적음`, why = str(x.reason) ? `, ${x.reason}` : '';
    if (x.after?.version) return [dayShort(wrote, today), changeWords(x.before, x.after, today)];
    if (x.op === 'rework') return [on, `고친 횟수를 ${num(x.before)}번에서 ${num(x.after)}번으로 바로잡음${why}`];
    if (x.op === 'correctDate') return [dayShort(wrote, today), `건넨 날을 ${x.before ? `${dayShort(x.before, today)}에서 ` : ''}${josa(dayShort(x.after, today), '으로/로')} ${x.before ? '고침' : '적음'}${why}`];
    if (x.op === 'deliver') return [on, `${list(r.parts).length ? '나머지까지 다 ' : ''}건넴${late}`];
    if (x.op === 'part') return [on, `${list(r.goods).map((g, i) => (x.qty[i] ? `${g.item} ${countKo(x.qty[i], g)}` : '')).filter(Boolean).join(', ')} 먼저 건넴`];
    const was = int(x.before), is = int(x.after) ?? 0, add = is - (was ?? 0);
    if (x.op === 'closeRest') return [on, `나머지는 하지 않기로 함${add ? `, ${won(-add)} 돌려드림` : ''}${why}`];
    if (x.op === 'refundPart') { const g = list(r.returns).find(y => y.ref === x.ref); return [on, `${g ? `${g.item} ${countKo(g.qty, g)}${int(g.unitPrice) === null ? '' : `(한 ${str(g.unit) || '개'} ${won(g.unitPrice)})`} 환불, ` : ''}${won(-add)} 돌려드림${why}${late}`]; }
    // 예치금은 앞서 받은 돈이다. 쓴 날에 돈이 새로 들어온 것처럼 적지 않는다
    if (x.op === 'creditUse') return [on, `예치금 ${won(add)}을 이 주문에 씀${late}`];
    if (x.op === 'excess') return [on, `${won(-add)} 돌려드림${why}`];
    if (x.op === 'correct') return [dayShort(wrote, today), `${add ? `받은 돈을 ${won(was ?? 0)}에서 ${won(is)}으로 고침` : '받을 날을 고침'}${why}`];
    return [on, `${add > 0 ? `${won(add)} 받음${x.ref ? ', 다른 주문 돈과 한 번에 받음' : ''}` : add < 0 ? `받은 돈을 ${won(is)}으로 줄임` : was === null ? '아직 못 받음' : '받을 날을 적음'}${late}`];
  };
  const noon = x => Date.parse(`${x.date}T12:00:00`), counts = list(r.rework?.corrections).map(x => ({ ...x, op: 'rework', at: noon(x) }));
  // 다 건넨 주문의 마지막 묶음은 「건넴」 줄이 말한다
  const parts = list(r.parts).slice(0, r.delivered && !r.closed ? -1 : undefined).map(x => ({ ...x, op: 'part', at: noon(x) }));
  return [...list(r.history), ...list(r.changes), ...counts, ...parts].sort((a, b) => a.at - b.at).map(say).reverse();
}
/* 든 비용. 비워 둔 칸은 0으로 센다. 품값은 본체와 같이 원 단위로 올린다 */
export const COSTS = Object.freeze([['material', '재료비', '원'], ['extra', '그 밖의 비용', '원'], ['minutes', '만드는 데 걸린 시간', '분'], ['revision', '고치는 데 쓴 시간', '분'], ['consult', '상담에 쓴 시간', '분'], ['travel', '오가는 데 쓴 시간', '분'], ['hour', '한 시간 품값', '원']]);
export const lastHour = w => [...w.rows].reverse().find(r => r.expense?.hour > 0)?.expense.hour || 0;
export function costPreview(f, amount) {
  const v = Object.fromEntries(COSTS.map(([k]) => [k, str(f[k]).trim() ? numOf(f[k]) : 0]));
  if (!COSTS.some(([k]) => k !== 'hour' && str(f[k]).trim())) return { ok: false, text: '' };
  if (COSTS.some(([k]) => v[k] === null || v[k] < 0)) return { ok: false, text: '숫자로만 적어 주세요. 없으면 비워 두면 됩니다.' };
  const time = v.minutes + v.revision + v.consult + v.travel, total = v.material + Math.ceil(time * v.hour / 60) + v.extra, left = amount - total, hourly = time ? Math.floor((amount - v.material - v.extra) * 60 / time) : 0;
  return { ok: true, value: v, left, text: `모두 ${won(total)} 들었고, ${left < 0 ? `${won(-left)} 모자랍니다` : `${won(left)} 남습니다`}.${hourly > 0 ? ` 쓴 시간으로 나누면 한 시간에 ${won(hourly)}입니다.` : ''}${time && !v.hour ? ' 한 시간 품값을 적으면 걸린 시간도 비용으로 셈합니다.' : ''}` };
}
/* 휴대폰으로 읽을 QR. 본체가 준 0과 1의 글줄을 그림 길 하나로 바꾸고, 둘레 네 칸은 비워 둔다 */
export const qrPath = grid => list(grid).map((line, y) => [...str(line).matchAll(/1+/g)].map(m => `M${m.index + 4} ${y + 4}h${m[0].length}v1h-${m[0].length}z`).join('')).join('');
/* 누른 일을 장부에 적을 값. 화면(solio-work-orders.mjs)과 시험이 같은 것을 쓴다. f는 단추에 실린 값이거나 그 자리에 연 칸의 값이다.
   받은 돈은 이번에 받은 만큼만 보내고(더하는 것은 본체다), 건넨 뒤의 받을 날과 합계는 까닭을 남기는 정정으로 보낸다 */
export const ASK = Object.freeze({
  sent: () => ({ op: 'sent' }),
  follow: (r, f) => ({ op: 'follow', result: f.result }), eve: () => ({ op: 'eve' }),
  pay: (r, f) => ({ op: 'deposit', amount: f.add, due: '' }),
  payPart: (r, f) => { const amount = numOf(f.add); return { op: 'deposit', amount, received: f.on, due: restOf(r) > amount ? f.due : '' }; },
  unpaid: (r, f) => ({ op: r.delivered ? 'correct' : 'payment', paid: int(r.paid) ?? 0, due: f.due, ...(r.delivered ? { reason: '받을 날 정함' } : {}) }),
  plan: (r, f) => ({ op: 'plan', ...(f.clear ? { clear: true } : { plan: planOf(r, f).plan, ...(r.paid === null ? { verifiedEmpty: true } : {}) }) }),
  fix: (r, f) => ({ op: 'correct', paid: numOf(f.paid), due: list(r.payments).length ? '' : r.due || '', reason: str(f.why).trim() }),
  deliver: (r, f) => ({ op: 'deliver', date: f.date, ...(f.rest ? { rest: true } : {}) }),
  handOnly: (r, f) => ({ op: 'deliver', date: f.date }),
  hand: (r, f) => ({ op: 'deliver', date: f.on, ...(f.rest && restOf(r) > 0 ? { rest: true } : {}) }),
  fixDate: (r, f) => ({ op: 'correctDate', date: f.on, reason: str(f.why).trim() }),
  decline: () => ({ op: 'cancel' }),
  cancel: (r, f) => ({ op: 'cancel', ...(r.paid ? { refundChecked: true, refund: numOf(f.back) } : {}) }),
});
/* 나눠 받기. 마지막 몫은 나머지라 비율을 묻지 않고, 원 단위 끝수도 본체와 같이 마지막에 붙인다 */
export const planStart = (r, today) => {
  const p = list(r.payments), last = r.date > today ? r.date : today;
  return { three: p.length === 3, first: String(p[0]?.rate || 30), firstOn: p[0]?.date || today, mid: String(p[2] ? p[1].rate : 40), midOn: p[2] ? p[1].date : '', lastOn: p.at(-1)?.date || last };
};
export function planOf(r, f) {
  const three = !!f.three, rates = [numOf(f.first), ...(three ? [numOf(f.mid)] : [])], dates = [f.firstOn, ...(three ? [f.midOn] : []), f.lastOn], names = three ? ['계약금', '중도금', '잔금'] : ['계약금', '잔금'];
  if (rates.some(n => !(n > 0)) || rates.reduce((n, x) => n + x, 0) >= 100) return { ok: false, text: '비율은 1% 이상이고, 잔금이 남게 적어 주세요.' };
  if (dates.some(d => !isDay(d)) || dates.some((d, i) => i && d < dates[i - 1])) return { ok: false, text: dates.some(d => !isDay(d)) ? '받을 날을 모두 정해 주세요.' : '받을 날은 이른 것부터 적어 주세요.' };
  // 돌려드린 돈이 있으면 본체처럼 돌려드리기 전의 금액을 나눈다. 앞에서부터 비율이 그대로인 회차는 이미 받아 닫은 금액을 지킨다(solio-studio-flow.cjs의 replan)
  const back = list(r.returns).reduce((n, x) => n + x.amount, 0), whole = r.amount + back, all = [...rates, 100 - rates.reduce((n, x) => n + x, 0)];
  let same = true, rest = whole;
  const sums = all.map((rate, i) => { const old = list(r.payments)[i]; same = same && old?.rate === rate; const n = i === all.length - 1 ? rest : Math.min(rest, same && old.closed ? old.amount : Math.floor(whole * rate / 100)); rest -= n; return n; });
  return { ok: true, back, plan: all.map((rate, i) => ({ rate, date: dates[i] })), text: sums.map((n, i) => `${names[i]} ${won(n)}`).join(', ') };
}
/* 새로 적는 손님 이름을 누르기 전에 본다. 본체와 같은 글자만 받고, 이미 있는 손님이면 그 손님을 골라 쓰게 한다 */
export function nameSay(text, people) {
  const name = str(text).trim();
  if (!name) return '';
  if (list(people).some(x => x.code === name)) return `「${name}」은 이미 적어 둔 손님입니다. 목록에서 그 손님을 골라 주세요.`;
  if (/(?:\d[\s-]*){9}/.test(name)) return '전화번호는 적지 않습니다. 「단골 01」처럼 알아볼 이름으로 적어 주세요.';
  return name.length <= 28 && /^[\p{L}\d][\p{L}\d _-]*$/u.test(name) ? '' : '이름은 글자와 숫자, 빈칸으로 28자까지 적을 수 있습니다.';
}
/* 이번에 받은 돈을 적기 전에 보이는 합계 */
export function payPreview(r, add) {
  const before = int(r.paid) ?? 0, after = before + (add ?? 0), left = r.amount - after;
  if (add === null || add <= 0) return { ok: false, text: '받은 금액을 적어 주세요.' };
  if (left < 0) return { ok: false, text: `받을 돈은 ${won(r.amount - before)}까지입니다.` };
  return { ok: true, left, text: `받은 돈 ${won(before)}에서 ${won(after)}으로, 남은 돈 ${left ? won(left) : '없음'}` };
}

/* ── 돈 탭 ── */
export function goalSay(g) {
  if (!g) return '한 달에 남기고 싶은 돈을 적으면 주문이 몇 건 더 필요한지 셈합니다';
  if (g.missing) return `비용을 적지 않은 주문이 ${num(g.missing)}건 있어 셈하지 못했습니다`;
  if (g.needed === 0) return '이번 달 목표를 채웠습니다';
  if (g.needed > 0) return `주문 ${num(g.needed)}건이 더 필요합니다`;
  return int(g.unit) === null ? '이번 달에 건넨 주문이 아직 없어, 한 건에 얼마가 남는지 적어 주셔야 합니다' : '한 건에 남는 돈이 없어 셈하지 못했습니다';
}
/* 견주는 두 주에 돌려드린 돈. 건넨 주문이 없어도 이것이 있으면 「지난주」 줄이 선다 */
const backOf = k => (k.last.back || 0) + (k.prior.back || 0);
export function weekSay(k) {
  const n = k.last.count - k.prior.count;
  if (!k.last.count && k.last.back) return `지난주에는 건넨 주문 없이 ${won(k.last.back)}을 돌려드렸습니다`;
  if (!k.last.count && !k.prior.count) return '지난 두 주에는 건넨 주문이 없습니다';
  return `지난주에 ${num(k.last.count)}건 건넸고, 그 앞 주${n ? `보다 ${num(Math.abs(n))}건 ${n > 0 ? '많습니다' : '적습니다'}` : '와 같습니다'}`;
}
/* 본체는 금액대마다 「기본」과 「급행」을 붙여 나눈다. 급행 견적이 없으면 나눌 까닭이 없으니 금액대만 보인다 */
const split = g => g.conditions.some(x => /, 급행$/.test(x.name)), offerName = (name, g) => (split(g) ? name.replace(/, 기본$/, ' 보통').replace(/, 급행$/, ' 급행') : name.replace(/, 기본$/, ''));
export const offersOf = g => (split(g) ? g.conditions.map(x => ({ ...x, name: offerName(x.name, g) })) : g.bands);
export const bestSay = g => [g.bestOffer && `${offerName(g.bestOffer.name, g)} 견적이 가장 잘 이루어집니다`, g.bestChannel && `${g.bestChannel.name}에서 오신 손님이 가장 많이 맡기십니다`].filter(Boolean);
export const rateSay = r => [r.closed ? `${num(r.closed)}건 가운데 ${num(r.won)}건 확정, ${r.rate}%` : '', r.waiting ? `${num(r.waiting)}건 답 기다리는 중` : ''].filter(Boolean).join(', ');
/* 「이번 주에 먼저 할 일」을 누르면 갈 자리. 비용은 그 주문의 비용 칸까지 연다 */
export const actionTo = x => (x.section === '고객' ? { do: 'to', tab: 'data', id: 'people' } : x.section === '고정비' ? { do: 'to', tab: 'money', id: 'fixed' } : { do: 'to', tab: 'orders', id: str(x.id), ...(x.section === '비용' ? { open: 'cost' } : {}) });
export const fixedSay = (p, today) => [p.series > 1 ? `${num(p.series)}개월 연속` : '', p.last ? `지난번 ${dayShort(p.last, today)}` : '', list(p.duplicate).length ? `${p.duplicate.map(d => monthKo(d, today)).join(', ')}에 두 번 이상 나감` : ''].filter(Boolean).join(', ');
export const reviewOf = g => g.plans.filter(p => p.usage !== '사용 중');
/* 돌아볼 것이 아직 없는 줄은 세우지 않는다. 처음 쓰는 가게에는 목록이 짧게 선다 */
export function moneyGroups(w) {
  const f = w.finance, g = w.growth, k = g.week, known = f.rows.filter(r => int(r.cost) !== null), profit = known.reduce((n, r) => n + r.amount - r.cost, 0);
  const last = f.flow.at(-1), tail = last ? last.balance : f.base?.balance, add = key => g.bands.reduce((n, r) => n + r[key], 0), sent = add('total'), closed = add('closed'), [best] = bestSay(g), look = reviewOf(g).length, raise = g.pricing.filter(x => x.next || x.tone).length, owed = owedBy(w);
  return [
    { key: 'cash', title: '', rows: [
      { id: 'cash', title: '예상 잔액', sub: !f.base ? '지금 통장 잔액을 적으면 모자라는 날을 미리 알려 드립니다' : f.shortage ? `${dayShort(f.shortage.date, w.today)} ${won(-f.shortage.balance)} 모자람` : f.overdue ? `처리했는지 적을 지난 일정 ${num(f.overdue)}건` : '모자라는 날이 없습니다', right: f.base ? won(tail) : '', note: last ? `${dayShort(last.date, w.today)}까지` : f.base ? '지금' : '', tone: f.shortage ? 'bad' : f.overdue ? 'ask' : '' },
      { id: 'goal', title: '이번 달 목표', sub: goalSay(g.goal), right: g.goal && int(g.goal.profit) !== null ? won(g.goal.profit) : '', note: g.goal ? `목표 ${won(g.goal.net)}` : '', tone: '' },
      { id: 'profit', title: '주문별 손익', sub: f.rows.length ? `확정한 주문 ${num(f.rows.length)}건 가운데 ${num(known.length)}건 계산` : '예약이 확정되면 계산합니다', right: known.length ? won(profit) : '', tone: known.some(r => r.amount < r.cost) ? 'bad' : '' },
      owed.length ? { id: 'collect', title: '한 번에 받은 돈 나눠 적기', sub: `${owed[0].code}${owed.length > 1 ? ` 등 손님 ${num(owed.length)}명` : ''}, 받을 주문 ${num(owed.reduce((n, x) => n + x.rows.length, 0))}건`, right: '', tone: '' } : null,
    ].filter(Boolean) },
    { key: 'back', title: '돌아보기', rows: [
      k && (k.last.count || k.prior.count || backOf(k) || k.actions.length) ? { id: 'week', title: '지난주', sub: weekSay(k), right: k.last.count ? won(k.last.sales) : '', tone: '' } : null,
      sent ? { id: 'rate', title: '견적 성사율', sub: best || (closed ? `결과가 나온 견적 ${num(closed)}건 가운데 ${num(add('won'))}건 확정` : `답을 기다리는 견적 ${num(sent)}건`), right: closed ? `${Math.round(add('won') / closed * 100)}%` : '', tone: '' } : null,
      { id: 'trend', title: '매출 변화', sub: w.options.length ? `사업계획서에 반영할 것 ${num(w.options.length)}건` : '홍보 성과와 영업 기록을 견줍니다', right: '', tone: w.options.length ? 'ask' : '' },
      g.plans.length ? { id: 'fixed', title: '다달이 나가는 돈', sub: look ? `아직 필요한지 볼 것 ${num(look)}건` : `쓰고 있는 것 ${num(g.plans.length)}건`, right: '', tone: '' } : null,
    ].filter(Boolean) },
    { key: 'try', title: '계산해 보기', rows: [
      { id: 'price', title: '가격 바꿔 보기', sub: raise ? `가격을 다시 볼 품목 ${num(raise)}개` : '가격을 바꾸면 얼마가 남는지 봅니다', tone: raise ? 'ask' : '' },
      { id: 'trial', title: '바꾸기 전과 후', sub: f.tests.length ? `저장한 비교 ${num(f.tests.length)}건` : '바꾼 날의 앞뒤를 견줍니다' },
      { id: 'rush', title: '급행료', sub: w.rules.length ? `저절로 넣는 품목 ${num(w.rules.length)}개` : '자주 쓰는 급행료를 저절로 넣습니다', tone: w.proposals.some(p => !w.rules.some(r => r.item === p.item && r.rate === p.rate)) ? 'ask' : '' },
    ] },
  ];
}
export function eventState(e, w) {
  const base = w.finance.base;
  if (base && e.date < base.date) return ['기준일 전', false];
  if (e.actual) return ['처리함', false];
  if (e.date > w.today) return ['예정', false];
  return [e.date === w.today ? '오늘' : e.kind === '수입' ? '들어왔는지 확인' : '나갔는지 확인', true];
}

/* ── 자주 하는 일 ── */
const EVERY = Object.freeze({ 1: '매일', 7: '매주', 14: '2주마다', 28: '4주마다' });
export const everyKo = n => EVERY[n] || `${num(n)}일마다`;
export const dayOfWeek = n => `${WEEK[n] || ''}요일`;
export function routineGroups(w, recipes = []) {
  const t = w.today, due = j => !j.paused && j.next <= t, line = j => ({ id: `job:${j.id}`, title: j.title, sub: j.paused ? '쉬는 중' : due(j) ? `${j.steps.length}단계 가운데 ${j.checked.length}단계 마침` : `${dayKo(j.next, t)}, ${everyKo(j.every)}`, right: '', tone: due(j) ? 'ask' : '', quiet: !!j.paused });
  const jobs = w.routine.jobs, lessons = w.training?.list || [];
  return [
    { key: 'due', title: '오늘 할 일', rows: jobs.filter(due).map(line) },
    { key: 'next', title: '다음 차례', rows: jobs.filter(j => !j.paused && !due(j)).map(line) },
    { key: 'lesson', title: '매주 만드는 보고서', rows: lessons.map(l => ({ id: `lesson:${l.id}`, title: lessonName(l.title), sub: `${dayOfWeek(l.day)}, ${w.training.detached ? '폴더 연결이 끊김' : lessonState(l)}`, right: '', quiet: !l.enabled })) },
    { key: 'recipe', title: '한 번에 저장하는 버튼', rows: list(recipes).map(r => ({ id: `recipe:${r.id}`, title: r.name, sub: list(r.kinds).map(k => KIND_LABELS[k] || k).join(', '), right: '' })) },
    { key: 'rest', title: '쉬는 일', rows: jobs.filter(j => j.paused).map(line) },
  ].filter(g => g.rows.length);
}
/* 본체의 보고서 이름은 「주문 / 접수 / 전체 / 품목별 수량 높은 순」 꼴이다 */
export const lessonName = t => str(t).split(' / ').filter(s => s !== '전체').join(', ');
export const lessonSay = l => (/준비 완료$/.test(l.status) ? '이번 주 보고서를 만들어 두었습니다.' : l.status === '다음 실행을 기다립니다.' ? '다음 차례를 기다리고 있습니다.' : `${l.status.replace(/\.$/, '')}.`);
export const lessonState = l => (!l.enabled ? '쉬는 중' : /준비 완료$/.test(l.status) ? '이번 주 보고서 준비됨' : l.status === '다음 실행을 기다립니다.' ? '다음 차례를 기다림' : l.status);

/* ── 자료 탭의 손님 ── */
/* 본체가 정한 차례(지금 연락해 볼 손님이 먼저, 그다음 다시 올 때가 가까운 손님) 그대로 세우고 메모를 붙인다 */
export function peopleOf(w) {
  const memo = new Map(w.customers.map(c => [c.code, c])), seen = new Set(w.growth.people.map(p => p.code)), work = c => ({ hourly: int(c?.profitability?.hourly), bare: int(c?.profitability?.missing) || 0 });
  return [...w.growth.people.map(p => ({ ...p, ...work(memo.get(p.code)), alerts: list(p.alerts), call: p.call || null, memo: str(memo.get(p.code)?.memo), total: memo.get(p.code)?.count ?? p.count ?? 0 })),
    ...w.customers.filter(c => !seen.has(c.code)).map(c => ({ code: c.code, memo: str(c.memo), total: c.count || 0, count: 0, alerts: [], call: null, ...work(c) }))];
}
export const callsOf = w => w.growth.people.filter(p => p.call);
export function personSay(p, today) {
  return [p.total ? `주문 ${num(p.total)}건` : '아직 주문 없음', p.last ? `지난 주문 ${dayShort(p.last, today)}` : '', p.next && p.next >= today ? `다음 주문은 ${dayShort(p.next, today)}쯤` : '',
    int(p.profit) !== null && p.count ? (p.profit < 0 ? `${won(-p.profit)} 손해` : `${won(p.profit)} 남음`) : '', int(p.hourly) !== null && p.hourly > 0 ? `한 시간에 ${won(p.hourly)}` : ''].filter(Boolean).join(', ');
}

/* ── 자료 탭의 확인할 것 ── */
/* 오늘 줄로 올린 주문과 돈 카드(open이 있는 것)는 주문과 돈 탭에 이미 있어 여기에 다시 세우지 않는다 */
export const checkCards = data => list(data?.cards).filter(c => c && !c.open);
export function cardGroups(data, kind = '', at = Date.now()) {
  const cards = checkCards(data), kinds = [...KIND_ORDER, ...new Set(cards.map(c => c.kind).filter(k => !KIND_ORDER.includes(k)))];
  const groups = kinds.map(k => ({ key: k, title: KIND_LABELS[k] || '그 밖의 확인', rows: cards.filter(c => c.kind === k).map(c => cardLine(c, at)) })).filter(g => g.rows.length);
  // 고른 종류의 일을 다 끝냈으면 나머지를 모두 보인다. 거르는 칸이 사라진 채 빈 목록만 남지 않게 한다
  const used = groups.some(g => g.key === kind) ? kind : '';
  return { groups: used ? groups.filter(g => g.key === used) : groups, kinds: groups.map(g => [g.key, g.title, g.rows.length]), kind: used, count: cards.length };
}
export function cardLine(c, at) {
  const r = readOps(c, at);
  return { id: `card:${c.id}`, title: r.title, sub: r.line, right: r.meta, tone: c.blocked ? 'ask' : '', quiet: false };
}
export function monthShift(month, n) {
  if (!/^\d{4}-\d{2}$/.test(str(month))) return '';
  const [y, m] = month.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
export const monthKo = (m, today = '') => (/^\d{4}-\d{2}$/.test(str(m)) ? `${m.slice(0, 4) === today.slice(0, 4) ? '' : `${m.slice(0, 4)}년 `}${Number(m.slice(5))}월` : '');

/* ── 새 견적 ── */
export const QUOTE_FIELDS = Object.freeze(['item', 'price', 'count', 'date', 'time']);
export const blankQuote = () => ({ text: '', source: '직접 접수', item: '', price: '', count: '1', date: '', time: '', extras: [], rush: false, rate: '', manualRate: false, leadMinutes: '', terms: '', image: '', cut: false, cutMin: '', cutPrice: '', cost: '', minutes: '', hour: '', more: false, touched: {} });
/* 깎아 주기는 앞 품목에만 붙는다. 품목이 바뀌면 푼다 */
export const NO_CUT = Object.freeze({ cut: false, cutMin: '', cutPrice: '' });
/* 더한 품목이나 비용 한 줄. 비용은 이름과 금액이면 되지만, 수량이 여럿인 비용(many)은 수량도 보인다. own은 가격을 손으로 적었는지, auto는 이름을 보고 비용으로 바꾼 줄인지 */
export const blankLine = fee => ({ item: '', price: '', count: '1', fee, many: false, own: false, auto: false });
export const LINES = 7;
/* 추가 수정비처럼 본체가 저절로 붙인 줄은 옮기지 않는다. 다시 만들 때 본체가 새로 셈한다 */
export const quoteFrom = (o, [main, ...rest] = linesOf(o).filter(l => !l.automatic)) => ({ ...blankQuote(), source: str(o.source) || '직접 접수', item: str(main.item), price: String(o.tier?.regular ?? main.price ?? ''), count: String(main.count ?? ''), extras: rest.map(l => ({ ...blankLine(!!l.fee), item: str(l.item), price: String(l.price), count: String(l.count), many: l.count > 1 || !!l.auto, own: true, auto: !!(l.fee && l.auto) })), date: str(o.date), time: str(o.time), rush: !!o.rush, rate: o.rush ? String(o.rate || '') : '',
  manualRate: !!o.rush, leadMinutes: o.leadMinutes == null ? '' : String(o.leadMinutes), terms: str(o.terms), image: str(o.image), ...(o.tier ? { cut: true, cutMin: String(o.tier.min), cutPrice: String(o.tier.sale) } : {}), more: !!(o.rush || o.terms || o.image || o.tier) });
const same = s => str(s).normalize('NFKC').replace(/\s/g, '').toLowerCase();
/* 가격표에서 그 이름의 줄 찾기. raw는 가격표에 적힌 이름이다(「티셔츠 1장」) */
const listed = (rows, item) => rows.find(c => same(c.item) === same(item)) || rows.find(c => c.raw && same(c.raw) === same(item)) || null;
export const catalogOf = (w, item) => listed(w.catalog, item);
/* 「흰색 단체 티셔츠」처럼 가격표의 이름에 말을 덧붙인 품목이면 그 이름. 「티셔츠 세트」는 묶음이라 티셔츠로 세지 않는다 */
const kinOf = (names, item) => { const it = same(item); return names.filter(n => n.length > 1 && it.includes(n) && !/세트|박스|상자|묶음|팩|봉지|꾸러미/.test(it.replace(n, ' '))).sort((a, b) => b.length - a.length)[0]; };
/* 그 품목을 세는 말. 다 읽지 못한 가격표에 「12,000원/장」으로 적은 상품(units)도 「장」으로 센다 */
export const perOf = (w, item) => {
  const own = catalogOf(w, item) || listed(list(w.units), item);
  if (own) return unitKo(own.per);
  const rows = [...w.catalog, ...list(w.units)].filter(c => c.per), kin = kinOf(rows.map(c => same(c.item)), item);
  return unitKo(rows.find(c => same(c.item) === kin)?.per);
};
/* 가격표의 더하는 돈(「토퍼 추가금」, 「배송비」). 만들 물건이 아니라서 비용 줄에 넣는다. 품목으로 넣으면 만드는 수량으로 세어 하루 제작 한도에 걸린다 */
export const feeOf = (w, item) => listed(w.fees, item);
/* 더한 줄의 이름을 적거나 고를 때. 「품목 더하기」에서 더하는 돈을 골랐으면 비용 줄로 바꾸고, 이름을 다시 바꾸면 품목으로 돌린다. 「비용 더하기」로 연 줄은 그대로 비용이다.
   손으로 적은 금액은 지킨다. 저절로 넣은 비용의 금액은 그 이름의 것이라, 가격표에 없는 이름으로 고치면 비운다 */
export function nameLine(w, x, item) {
  const fee = feeOf(w, item), auto = !!fee && (x.auto || !x.fee), hit = fee || (x.fee && !x.auto ? null : catalogOf(w, item));
  return { ...x, item, ...(x.auto || !x.fee ? { fee: auto, auto, many: auto } : {}), ...(x.own || !(hit || x.fee) ? {} : { price: String(hit?.price ?? '') }) };
}
/* 손으로 적은 품목의 가격. 가격표에 없는 이름이면 null이다. 글(note)이 추가금이 붙는 것을 부탁했으면 비우고(plus), 요일마다 값이 다른 품목이면 받는 날(date)의 값을 고르되 얼마인지 모르면 비운다(apart).
   week를 함께 내어, 받는 날을 고칠 때도 적으신 이름은 두고 그날의 가격으로 바꾸게 한다 */
export function ownDay(w, item, note, date = '') {
  const x = catalogOf(w, item), days = x && list(note?.varies).find(v => same(v.item) === same(x.item))?.days;
  if (!x || note?.plus) return x ? { price: '', plus: true } : null;
  if (!days) return { price: String(x.price) };
  const week = { days, off: list(note.off), base: { item: str(item).trim(), price: String(x.price), like: '', open: [] }, way: true, mine: true };
  return { ...dayPrice(week, date || str(note.fields?.date) || str(note.heard?.date), date ? '' : str(note.said)), week };
}
export const ownPrice = (w, item, note) => ownDay(w, item, note)?.price ?? null;
/* 승인한 급행료. 새 견적에서 급행을 고르고 비율을 직접 적지 않았을 때만 저절로 넣는다 */
export function rushOf(w, v, editing) {
  if (!v.rush) return { rate: '', note: '' };
  if (editing) return { rate: v.rate, note: '바꾸는 견적은 급행료를 직접 확인해 주세요.' };
  if (v.manualRate) return { rate: v.rate, note: '' };
  const official = catalogOf(w, v.item)?.item || v.item.trim(), rule = w.rules.find(r => (catalogOf(w, r.item)?.item || r.item) === official);
  return rule ? { rate: String(rule.rate), note: `${official}에 정해 둔 급행료 ${rule.rate}%를 넣었습니다.` } : { rate: v.rate, note: '이 품목에 정해 둔 급행료가 없습니다. 1에서 100 사이로 적어 주세요.' };
}
/* 많이 사면 깎아 주는 조건. 첫 품목의 수량이 정한 수에 닿으면 깎은 가격으로, 못 미치면 원래 가격으로 셈한다. 본체와 같은 셈이다 */
export const cutOf = v => (v.cut ? { min: numOf(v.cutMin), regular: numOf(v.price), sale: numOf(v.cutPrice) } : null);
const unitOf = v => { const t = cutOf(v); return t && t.min > 0 && t.sale > 0 && t.regular > 0 && numOf(v.count) >= t.min ? t.sale : numOf(v.price); };
/* 본체에 보낼 값. 빈 숫자는 null로 두어 본체가 확인하게 한다. 할인은 새로 정한 것이나 푼 것(null)만 보낸다 */
export const quoteInput = (v, old) => ({ ...(old ? { id: old.id, version: old.version } : {}), ...(v.cut ? { tier: cutOf(v) } : (old?.pending || old)?.tier || old?.tier ? { tier: null } : {}), source: v.source, item: v.item.trim(), price: unitOf(v), count: numOf(v.count), date: v.date, time: v.time,
  leadMinutes: v.leadMinutes === '' ? null : numOf(v.leadMinutes), rate: v.rush ? numOf(v.rate) : 0, rush: v.rush, terms: v.terms, image: v.image.trim(), ...(list(v.extras).length ? { extras: v.extras.map(x => ({ item: x.item.trim(), price: numOf(x.price), count: numOf(x.count), fee: x.fee, ...(x.auto ? { auto: true } : {}) })) } : {}) });
const priced = v => [{ item: v.item, price: unitOf(v), count: v.count, fee: false }, ...list(v.extras)].map(x => ({ item: str(x.item).trim(), price: numOf(x.price), count: numOf(x.count), fee: !!x.fee }));
/* 급행료는 상품에만 붙고, 비용과 추가 수정비(added)는 그대로 더한다. 본체와 한 원도 다르지 않아야 한다 */
export function quoteTotal(v, added = 0) {
  const all = priced(v), rate = v.rush ? numOf(v.rate) ?? 0 : 0, sum = fee => all.filter(x => x.fee === fee).reduce((n, x) => n + x.price * x.count, 0);
  return all.every(x => x.price > 0 && x.count > 0) ? Math.round(sum(false) * (100 + rate) / 100) + sum(true) + added : null;
}
/* 만들 물건의 수. 되는 시간을 찾을 때 쓴다 */
export const unitsOf = v => priced(v).reduce((n, x) => n + (x.fee ? 0 : Math.max(0, x.count ?? 0)), 0);
/* 그냥 해 드리는 횟수를 넘긴 수정. 견적을 만들면 본체가 이만큼을 저절로 더한다 */
export const billedOf = r => { const k = r?.rework, count = k ? Math.max(0, k.used - k.free) : 0; return { count, amount: count ? count * k.price : 0 }; };
/* 적고 있는 견적을 주문 꼴로 본다. 지금 약속과 견줄 때 쓴다 */
export function draftOf(v, billed = { count: 0, amount: 0 }) {
  const all = priced(v), lines = [...all, ...(billed.count ? [{ item: '추가 수정', price: billed.amount / billed.count, count: billed.count, fee: true, automatic: true }] : [])];
  return { ...all[0], date: v.date, time: v.time, terms: v.terms, rate: v.rush ? numOf(v.rate) ?? 0 : 0, tier: cutOf(v), amount: quoteTotal(v, billed.amount), lines: lines.length > 1 ? lines : null };
}
/* 빈칸을 하나씩 짚어 말하고, 데려갈 칸(at)을 함께 낸다 */
export function missOf(v) {
  const blank = [['item', '품목'], ['price', '가격'], ['count', '수량'], ['date', '받는 날'], ['time', '시각']].filter(([k]) => !str(v[k]).trim()), wrong = x => (!(x.price > 0) ? 'price' : !(x.count > 0) ? 'count' : ''), all = priced(v);
  if (blank.length) return { at: blank[0][0], text: `${josa(blank.map(([, name]) => name).join(', '), '을/를')} 적어 주세요.` };
  if (wrong(all[0])) return { at: wrong(all[0]), text: '가격과 수량은 1 이상인 숫자로 적어 주세요.' };
  for (const [i, x] of all.entries()) {
    const at = k => (i ? `x${i - 1}.${k}` : k), name = x.fee ? '비용' : '품목';
    if (!x.item) return { at: at('item'), text: `더한 ${name}의 이름을 적거나 그 줄을 빼 주세요.` };
    if (wrong(x)) return { at: at(wrong(x)), text: `「${x.item}」 줄의 ${x.fee && wrong(x) === 'price' ? '금액' : wrong(x) === 'price' ? '가격' : '수량'}을 1 이상인 숫자로 적어 주세요.` };
    if (all.slice(0, i).some(p => same(p.item) === same(x.item))) return { at: at('item'), text: `「${x.item}」 줄이 둘입니다. 한 줄에 합쳐 주세요.` };
  }
  const t = cutOf(v);
  if (t && !(t.min >= 2 && t.min <= 999)) return { at: 'cutMin', text: '몇 개부터 깎아 줄지 2에서 999 사이로 적어 주세요.' };
  if (t && !(t.sale > 0 && t.sale < t.regular)) return { at: 'cutPrice', text: '깎은 가격은 한 개 가격보다 낮게 적어 주세요.' };
  return v.rush && !(numOf(v.rate) > 0 && numOf(v.rate) <= 100) ? { at: 'rate', text: '급행료를 1에서 100 사이로 적어 주세요.' } : { at: '', text: '' };
}
export const quoteMiss = v => missOf(v).text;
/* 가격표와 다른 가격. 칸의 자리와 가격표의 값을 낸다. 깎아 주기로 한 가격은 방금 정한 것이라 원래 가격만 견준다. day는 받는 날의 값이 평소와 다른 품목의 {그날의 이름, 그날의 값}이다(본체가 견적을 만들 때 알려 준다. 얼마인지 모르면 값이 null이다). 그 이름을 from에 싣고, 요일을 적은 상품(「숙박 평일」)이라 이름도 함께 바꿔야 하면 dated를 달아 값이 같아도 낸다.
   「품목 더하기」에서 고른 더하는 돈(auto)은 품목처럼 견준다. 「비용 더하기」로 적은 것은 손으로 정한 값일 때가 많아, 본체가 받는 날의 값을 알려 준 줄만 견준다 */
export const offList = (w, v, day = {}) => priced({ ...v, cut: false }).map((x, i) => {
  const at = x.fee ? feeOf(w, x.item) : catalogOf(w, x.item), to = at && Object.hasOwn(day, at.item) ? day[at.item] : null, mine = x.fee && !v.extras[i - 1].auto;
  return { at: i ? `x${i - 1}.price` : 'price', item: x.item, price: x.price, listed: (to || (mine ? null : at))?.price ?? null, ...(to ? { from: to.item, ...(to.dated ? { dated: true } : {}) } : {}) };
}).filter(x => x.listed !== null && x.price !== null && (x.price !== x.listed || x.dated));
/* 문의를 읽은 답을 칸에 넣는다. 손으로 적은 칸(touched)은 그대로 둔다. 새 문의에서 읽지 못한 칸은 비워 두고,
   조건을 바꾸는 글(was가 있음)에서 말하지 않은 칸은 지금 조건 그대로 둔다 */
/* 글이 말한 칸과, 손으로 적어 두어 다시 읽어도 그대로 두는 칸. 비운 칸은 적은 것으로 치지 않는다 */
export const toldBy = note => QUOTE_FIELDS.filter(k => String(note?.fields?.[k] ?? '').trim());
export const owned = (v, k) => !!v.touched?.[k] && !!str(v[k]).trim();
/* 손으로 적은 칸 가운데 글이 같은 값이라고 확인해 주지 않은 칸. 모두 지켰다고 말한다. 글이 그 칸을 말했는지부터 가리려 들면 「토요일 7시」, 「2시나 4시」처럼
   하나로 정하지 못한 글에서 조용해지므로, 같은 값일 때만 뺀다(heard는 짐작까지 넣은 글의 값이다) */
const heardOf = (note, k) => String((note?.heard || note?.fields)?.[k] ?? '').trim();
export const stayOf = (v, note) => QUOTE_FIELDS.filter(k => {
  const said = heardOf(note, k);
  return owned(v, k) && (!said || (numOf(v[k]) ?? same(v[k])) !== (numOf(said) ?? same(said)));
});
export function applyParse(v, note, was = null) {
  if (!note || note.stop) return v;
  const f = note.fields || {}, next = { ...v };
  for (const k of QUOTE_FIELDS) if (!owned(v, k)) next[k] = k in f || !was ? (f[k] === null || f[k] === undefined ? '' : String(f[k])) : was[k];
  if (v.cut && str(v.item).trim() && str(next.item).trim() && same(next.item) !== same(v.item)) Object.assign(next, NO_CUT);
  return next;
}
/* 읽은 것을 한 줄로. 여럿으로 읽히거나 읽지 못한 말은 짐작하지 않고 어느 칸을 보면 되는지 말한다 */
const UNREAD = { item: '품목', count: '수량', date: '날짜', time: '시각', price: '가격' };
/* 가격표에 꼭 같은 이름이 없어 비슷한 상품의 가격을 채웠으면 그 이름을 말한다. 새 견적과 오늘 카드가 함께 쓴다 */
export const likeWords = name => (name ? `가격은 가격표의 「${name}」 것을 넣었습니다.` : '');
/* 가격을 여쭐 때 곁에 보여 드리는, 사장님이 적어 두신 가격표. 지금 품목의 이름만 굵게 보이도록 [글, 굵은지]로 가른다. 어느 줄이 이 품목의 것인지는 짐작하지 않는다.
   「단체티셔츠」라고 붙여 적으셔도 「단체 티셔츠」를 찾는다. 이름 전체가 없으면 크기를 뺀 이름, 그것도 없으면 낱말을 찾는다 */
const spelled = names => names.map(w => { const cs = [...w.replace(/\s/g, '')]; return cs.length ? (/[a-z\d]/i.test(cs[0]) ? '(?<![a-z\\d])' : '') + cs.map(c => (/[가-힣a-z\d]/i.test(c) ? c : `\\${c}`)).join('\\s*') + (/[a-z\d]/i.test(cs.at(-1)) ? '(?![a-z\\d])' : '') : ''; }).filter(Boolean).sort((a, b) => b.length - a.length).join('|');
const wordsIn = item => { const all = str(item).normalize('NFKC').match(/[가-힣]+|[a-z]{2,}/gi) || [], long = all.filter(w => w.length > 1); return long.length ? long : all; };
const findIn = (text, names) => { const p = spelled(names); return p && new RegExp(p, 'i').test(text) ? p : ''; };
export function sheetBits(sheet, item) {
  // 보이는 글은 적으신 글자 그대로 둔다(①, ㎡). 자모로 풀린 한글만 모은다
  const text = str(sheet).normalize('NFC'), name = str(item).normalize('NFKC').trim(), at = findIn(text, [name]) || findIn(text, [name.replace(/\s*\d+\s*[가-힣a-z]*$|\s+(?:[특대중소]형?|미니)$/i, '')]) || findIn(text, wordsIn(name));
  return at ? text.split(new RegExp(`(${at})`, 'i')).map((s, i) => [s, i % 2 === 1]).filter(([s]) => s) : text ? [[text, false]] : [];
}
/* 그 품목이 가격표에 적혀 있는가. 다 읽지 못한 가격표(rough)면 비슷한 이름까지 본다 */
export const inSheet = (sheet, item, rough = false) => { const text = str(sheet).replace(/[①-⓿❶-➓㉑-㊿]/g, ' ').normalize('NFKC'); return !!(findIn(text, [str(item).normalize('NFKC').trim()]) || rough && findIn(text, wordsIn(item))); };
/* 요일마다 값이 다른 가게에서 그날의 값을 모를 때, 평소 가격이 있는데도 비워 둔 까닭을 말한다 */
export const apartWords = on => (on ? '요일에 따라 가격이 다른 것 같아 가격은 비워 두었습니다.' : '');
/* 토퍼나 레터링처럼 추가금이 적힌 것을 부탁한 글이라 비워 둔 까닭 */
export const plusWords = on => (on ? '추가금이 붙는 주문이라 가격은 비워 두었습니다.' : '');
/* 「택배로 보내 주세요」의 택배에 값이 적힌 가게면, 그 값을 넣지 않았다고 말한다. how는 그 화면에서 더하는 길이다 */
export const wayWords = (way, how) => (list(way).length ? `${josa(way.map(x => `${x.item} ${won(x.price)}`).join(', '), '은/는')} 넣지 않았습니다. 받으실 값이면 ${how} 주세요.` : '');
/* 가격표에 여러 개면 값이 달라진다고 적은 가게(「30장 이상 10,000원」)라 비워 둔 까닭 */
export const stepWords = on => (on ? '수량에 따라 가격이 다르다고 적어 두셔서 가격은 비워 두었습니다.' : '');
export function readWords(note, today, { change = false, lines = false, stay = [] } = {}) {
  const f = Object.fromEntries(Object.entries(note?.fields || {}).filter(([k]) => !stay.includes(k) && !(k === 'count' && note.plain))), counts = list(note?.counts), many = !f.count && !stay.includes('count') && counts.length > 1;
  const per = { unit: unitKo(note?.per) }, got = [f.item, f.count ? countKo(f.count, per) : '', change && f.price ? `한 ${per.unit} ${won(f.price)}` : '', f.date ? dayKo(f.date, today) : '', f.time].filter(Boolean);
  const amount = lines ? list(note?.unread).some(k => ['item', 'count', 'price'].includes(k)) ? '품목이 여럿인 주문이라 품목과 수량, 가격은 아래에서 직접 고쳐 주세요.' : '' : many ? `수량이 ${josa(counts.map(n => countKo(n, per)).join(', '), '으로/로')} 여럿 적혀 있어 ${change ? '그대로 두었습니다' : '비워 두었습니다'}.` : '';
  const left = list(note?.unread).filter(k => !stay.includes(k) && (!amount || (k !== 'count' && !(lines && ['item', 'price'].includes(k))))).map(k => UNREAD[k]).filter(Boolean);
  const some = note?.packing ? note.warning : note?.part === 'first' ? '일부를 먼저 달라는 말이 있습니다. 수량에는 모두 몇 개인지 적고, 건넨 날 「일부만 건넸어요」로 적으면 됩니다.' : note?.part === 'pack' ? '몇 개씩 나누어 달라는 말이 있습니다. 수량에는 모두 몇 개인지 적어 주세요.' : '';
  // 짐작해 채운 칸(guessed)은 이름을 짚어 확인을 청한다. 새 문의에서 몇 개인지 정하지 못했으면 비워 두었다고 말한다
  const guessed = list(note?.guessed).map(k => UNREAD[k]).filter(Boolean), sure = guessed.length ? `${josa(guessed.length === 2 ? `${josa(guessed[0], '과/와')} ${guessed[1]}` : guessed.join(', '), '은/는')} 짐작한 것이니 맞는지 봐 주세요.` : '';
  const like = stay.includes('price') ? '' : f.price ? likeWords(note?.like) : apartWords(note?.apart) || plusWords(note?.plus && f.item) || stepWords(note?.steps && f.item);
  // 새로 읽은 것이 하나도 없어도, 지킨 칸을 글이 말했으면 못 찾았다고 하지 않는다
  const both = !change && left.includes(UNREAD.item), found = got.length > 0 || both || stay.some(k => heardOf(note, k) || list(note?.unread).includes(k));
  const items = both ? '품목이 여럿으로 읽혀 비워 두었습니다. 여럿이면 「품목 더하기」로 나누어 적어 주세요.' : '';
  const rest = !change ? !many && left.includes(UNREAD.count) ? '몇 개인지는 글만 보고 정할 수 없어 비워 두었습니다.' : '' : !found ? '' : left.length ? `${josa(left.join(', '), '은/는')} 읽지 못했으니 아래에서 직접 고쳐 주세요.` : note?.unsure && !amount && !sure ? '애매한 말이 있으니 받은 글과 견주어 봐 주세요.' : '';
  const own = stay.length ? `${josa(stay.map(k => UNREAD[k]).join(', '), '은/는')} 직접 적으신 값을 그대로 두었습니다.` : '';
  return [got.length ? `${josa(got.join(', '), '으로/로')} ${change ? '바꿔 적었습니다' : '읽었습니다'}.` : found ? '' : change ? '바뀐 조건을 찾지 못했습니다. 아래 칸에서 직접 고쳐 주세요.' : `품목이나 날짜를 찾지 못했습니다.${own ? '' : ' 직접 적어 주세요.'}`, sure, like, wayWords(note?.way, '「비용 더하기」로 적어'), own, items, amount, some, rest].filter(Boolean).join(' ');
}
/* 바꿔 달라는 글인데 새 견적을 만들고 있을 때, 바꿀 수 있는 주문을 보인다 */
export const editable = w => allRows(w).filter(r => r.own && r.can.includes('edit')).sort((a, b) => byTime(a, b)).slice(0, 4);

/* ── 내일 준비 ── */
export function prepLine(w) {
  const p = w.prep, short = p.needs.filter(n => n.state === 'short').length;
  if (!p.jobs.length) return null;
  return { key: 'prep', title: '내일 준비하기', sub: [`주문 ${num(p.jobs.length)}건`, short ? `모자란 재료 ${num(short)}가지` : ''].filter(Boolean).join(', '), right: '', note: '', tone: short ? 'ask' : '', quiet: false };
}
export function prepPlan(w) {
  const p = w.prep;
  return {
    jobs: p.jobs.map(j => [j.time, `${goodsOf(j).length > 1 ? goodsOf(j).map(lineName).join(', ') : orderName(j)}${j.start ? `, ${j.start.day === p.day ? '' : `${dayKo(j.start.day, w.today)} `}${j.start.time}부터 준비` : ''}`]),
    needs: p.needs.map(n => [n.name, n.state === 'ok' ? `${n.need} 필요, 충분함` : [n.need && `${n.need} 필요`, n.left].filter(Boolean).join(', '), n.state === 'short' ? 'bad' : n.state === 'check' ? 'ask' : '']),
    note: p.incomplete ? '재료와 양을 적어 둔 품목만 셈했습니다. 나머지는 자료의 원가표에 적으면 함께 셈합니다.' : '',
    text: w.tomorrow,
  };
}
/* 재료의 양. 본체가 「450 g」이나 「1500g」으로 주는 것을 「450g」과 「1,500g」으로 적는다 */
export const qty = s => str(s).replace(/(^| )(\d+)(\.\d+)? ?(?=[^\d\s.,]+$)/, (_, gap, n, rest = '') => `${gap}${num(n)}${rest}`);
/* 확정한 주문에 모자란 재료(need)와 넉넉한 재료(rows), 이미 주문해 둔 재료(coming). 재료표를 쓰지 않는 가게에는 빠진 것을 늘어놓지 않는다 */
export function buyPlan(w) {
  const s = w.growth.stock, short = s.items.filter(x => x.short), on = x => (x.coming ? `, ${qty(x.coming)} 오는 중` : '');
  return { short: short.length, total: s.total, draft: s.draft, missing: s.items.length ? s.missing : [],
    need: short.map(x => ({ name: x.name, say: `${qty(x.have)} 있음${on(x)}, ${qty(x.need)} 필요${x.late ? '. '+josa(qty(x.late),'은/는')+' 제때 도착하지 않아 재료를 주문하기 전에 확인해 주세요.' : ''}`, buy: x.buy ? `${qty(x.buy)} 사기 (${num(x.packs)}묶음, ${x.cost})` : `${qty(x.short)} 모자람`, order: x.order || null })),
    rows: s.items.filter(x => !x.short).map(x => [x.name, `${qty(x.have)} 있음${on(x)}, ${qty(x.need)} 필요`]),
    coming: [...s.purchases].reverse().map(x => boughtOf(x, w.today)) };
}
/* 재료 주문 한 줄. 오기로 한 날이 지났거나 받고도 재고표에 안 적었으면(ask) 확인할 것이다 */
function boughtOf(x, today) {
  const some = list(x.batches).length > 0, wait = some && Number(x.left) > 0 ? `, 아직 안 온 ${qty(`${x.left}${x.unit}`)}` : '', gone = Number(x.cancelledQty) > 0 ? `, 나머지 ${qty(`${x.cancelledQty}${x.unit}`)} 취소` : '';
  const late = ['ordered', 'shipping'].includes(x.state) && x.eta < today;
  return { ref: str(x.ref), batches:list(x.batches), state: x.state, title: `${x.item} ${qty(`${x.qty}${x.unit}`)}`, open: ['ordered', 'shipping', 'received'].includes(x.state), ask: late || x.state === 'received', late,
    say: x.state === 'cancelled' ? `${dayShort(x.date, today)} 주문하고 취소함` : x.state === 'posted' ? `${dayShort(x.received, today)} 받음${gone}` : x.state === 'received' ? `${dayShort(x.received, today)} 받음${gone}, 재고표에 아직 안 적음`
      : late ? `${onShort(x.eta, today)} 오기로 했는데 ${some ? '다 받지 않음' : '아직 받지 않음'}${wait}` : `${x.state === 'shipping' ? '보냈다고 함, ' : ''}${onShort(x.eta, today)} ${some ? '나머지가 ' : ''}오기로 함${wait}` };
}
/* 이 손님께 건넨 달. 거래 명세를 만들 수 있는 달이다 */
export const billMonths = (w, code) => [...new Set(w.rows.filter(r => code && r.code === code && r.delivered && r.done && r.step !== 'off').map(r => r.done.slice(0, 7)))].sort().reverse();

/* ── 확인할 것 카드와 바깥에서 온 주문 ── */
export function cardPlan(card, at) {
  const r = readOps(card, at), draft = str(card.draft).trim();
  return { id: card.id, kicker: KIND_LABELS[card.kind] || '확인할 것', title: r.title, lead: r.lead, table: r.table, preview: r.preview, facts: r.facts, tip: r.tip,
    draft: draft ? { label: OPS_DRAFT[card.kind] || '보낼 글', text: draft } : null, choices: list(card.choices), save: card.canExport ? str(card.label) || '파일로 저장' : '',
    blocked: !!card.blocked, look: [card.id, card.title, card.detail, draft, list(card.choices).map(c => c.id)] };
}
/* 견적 비서에서 온 주문은 그 메일 카드에서, 가져온 예약은 자료에서 고친다 */
export function externalPlan(r, data) {
  const card = r.action ? list(data?.cards).find(c => c.id === r.action) : null, mail = r.source !== '가져온 예약';
  const ask = mail && (r.blocked || !card);
  return { kicker: KICK[r.step] || str(r.state), title: orderName(r), card, mail, ask,
    lead: !mail ? '가격표와 함께 가져온 예약입니다. 받은 돈과 건넨 것은 원래 쓰시던 장부에 적어 주세요.' : ask ? '메일의 주문과 여기 적힌 내용이 서로 달라 확인이 필요합니다. 견적 비서에서 원래 메일을 열어 주세요.' : '견적 비서에서 받은 주문입니다. 아래에서 바로 처리할 수 있습니다.' };
}

/* 탭 이름 옆의 수: 그 탭에서 지금 할 일 */
export function tabCounts(w, data) {
  if (!w.ready) return {};
  const f = w.finance;
  return { orders: allRows(w).filter(r => groupOf(r) === 'now').length, money: (f.shortage ? 1 : 0) + (f.overdue || 0), routine: w.routine.jobs.filter(j => !j.paused && j.next <= w.today).length, data: checkCards(data).length + callsOf(w).length };
}
