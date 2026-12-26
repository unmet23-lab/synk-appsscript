/* 솔리오 「내 가게」 판의 장면과 그리기(2026-12-15, docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 4-2절).
   왼쪽 차례와 오른쪽 요약 한 장이다. 내 가게 정보(정본)에 적힌 글을 네 묶음으로 보이고, 가게 업무와 가게 돈, 솔리오가 그 정보로 모은 자료, AI 심사를 잇는다.
   내 가게 정보는 여기서 고치지 않는다. 「고치기」는 내 가게 정보 방의 그 칸을, 나머지는 지금 있는 방과 창을 연다.
   솔리오가 정해진 때에 스스로 하는 일만 그 자리에서 켜고 끄고 바꾼다(구역의 form, solio-bots-model.mjs).
   buildShop은 DOM이 없는 장면이고, createShopView는 그리기와 누름만 맡는다. 화면 글에는 가운뎃점, 줄표를 쓰지 않는다 */
import { CANON_SECTIONS, CANON_STAGES, cleanUi, emptyCanon } from './solio-design-model.mjs';
import { COLLECT_ROWS, collectItems, collectHidden } from './solio-collect-model.mjs';
import { bizplanTodoItems } from './office-bizplan-model.mjs';
import { clockWords } from './solio-today-schedule.mjs';
import { SETUP_LABEL } from './solio-places.mjs';
import { botSection, BOT_TEXT } from './solio-bots-model.mjs';
import { planCardNode } from './solio-plan-view.mjs';
import { callsSection } from './solio-calls-model.mjs';
import { dayShort, num as count, won } from './solio-work-model.mjs';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/* 정본의 칸 스물을 손님이 떠올리는 네 묶음으로 나눈다. 모든 칸이 꼭 한 번 든다(tests/solio-shop-view.test.mjs) */
export const SHOP_INFO = Object.freeze([
  Object.freeze({ key: 'work', title: '하는 일', fields: Object.freeze(['identity.brandName', 'identity.oneLiner', 'identity.industry', 'identity.stage', 'essence.problem', 'essence.solution']) }),
  Object.freeze({ key: 'guest', title: '손님', fields: Object.freeze(['audience.targetCustomers', 'audience.customerPain', 'audience.conversionGoal', 'audience.channels']) }),
  Object.freeze({ key: 'price', title: '상품과 가격', fields: Object.freeze(['essence.products', 'essence.pricing', 'essence.differentiators', 'essence.proof']) }),
  Object.freeze({ key: 'brand', title: '브랜드', fields: Object.freeze(['taste.brandMood', 'taste.voiceTone', 'taste.visualKeywords', 'taste.avoidStyle', 'taste.avoidColors', 'taste.referenceNotes']) }),
]);
/* 왼쪽 차례의 세 묶음과 아래의 「더 손보기」. 날마다 하는 일이 맨 위다 */
export const SHOP_GROUPS = Object.freeze([
  Object.freeze({ title: '가게 일', keys: Object.freeze(['order', 'money', 'biz']) }),
  Object.freeze({ title: '내 가게 정보', keys: Object.freeze(['work', 'guest', 'price', 'brand']) }),
  Object.freeze({ title: '솔리오가 쓰는 것', keys: Object.freeze(['found', 'bots', 'calls', 'plan', 'hand', 'review']) }),
]);
export const SHOP_TEXT = Object.freeze({
  l1: '가게 일은 여기서 하고,', l2: '정보는 한 번만 적습니다.',
  fix: '고치기', write: '적기', open: '열기', look: '보기',
  blank: '아직 적지 않았습니다.', left: '아직 적지 않은 칸',
  found: '모은 자료', order: '가게 업무', review: 'AI 심사', more: '더 손보기',
  loading: '내 가게 정보를 불러오는 중입니다.', failed: '내 가게 정보를 불러오지 못했습니다.', retry: '다시 불러오기',
  foundOff: '꺼져 있습니다. 켜면 내 가게 정보로 지원사업과 공모전, 경쟁사 소식을 알아서 모읍니다.',
  foundWait: '모은 자료를 읽는 중입니다.', foundFail: '모은 자료를 읽지 못했습니다.', none: '아직 없음', off: '쉬는 중',
  orderNone: '손님이 보낸 글을 붙여 넣으면 견적부터 받은 돈, 건네는 날까지 한 건으로 이어집니다.', orderNew: '새 견적', orderOpen: '진행 중인 주문',
  orderFolder: '업무 폴더', orderLinked: '연결됨', orderUnlinked: '아직 연결하지 않음',
  orderWait: '가게 업무를 읽는 중입니다.', orderFail: '가게 업무를 읽지 못했습니다.', orderMail: '메일로 온 문의', orderMailSay: '견적 비서가 답장 초안을 만듭니다.', estimate: '견적 비서',
  money: '가게 돈', moneyNone: '이번 달 매출과 받을 돈, 지출을 한 화면에서 맞춥니다.', revenue: '매출 관리', book: '장부',
  owed: '지금 받을 돈', owedNone: '없음', owedClear: '주문에는 없음. ', owedSee: '주문 보기', cash: '예상 잔액', cashNone: '지금 통장 잔액을 적으면 모자라는 날을 미리 알려 드립니다.',
  reviewNone: '계획서를 넣으면 AI 심사위원 둘이 읽고 고칠 곳을 짚어 줍니다.',
  reviewBusy: '지금 심사하고 있습니다.', reviewFail: '지난 심사는 결과를 내지 못했습니다.', reviewRead: '계획서를 읽어 두었습니다. 아직 심사는 받지 않았습니다.',
  reviewClean: '더 고칠 곳이 없습니다.', reviewWait: '심사 기록을 읽는 중입니다.', reviewLost: '심사 기록을 읽지 못했습니다.',
});
const MORE_LINE = Object.freeze({
  'design-brand': '색과 글꼴, 말투', 'design-refs': '솔리오가 참고할 디자인', 'design-mcp': '내 정보를 다른 AI 도구에서도 쓰기',
  motif: '내 가게만의 무늬', export: '다른 PC로 옮길 설정 파일',
});
const FIELD = new Map(CANON_SECTIONS.flatMap(s => s.fields.map(f => [`${s.key}.${f.key}`, f])));
const HOLE = '[확인 필요]';
/* 현재 단계는 처음부터 이 값으로 서 있다 */
const STAGE_START = emptyCanon().identity.stage;
const touched = canon => [...FIELD.keys()].some(p => p !== 'identity.stage' && !!valueOf(canon, p));
const valueOf = (canon, path) => {
  const [s, k] = path.split('.'), v = canon?.[s]?.[k];
  if (Array.isArray(v)) return v.filter(x => typeof x === 'string').map(x => x.replaceAll(HOLE, '').trim()).filter(Boolean).join(', ');
  // 현재 단계는 처음부터 「아이디어」로 서 있는 칸이다. 다른 칸을 하나도 적지 않았고 그대로면 사람이 고른 것으로 치지 않는다.
  // 다른 단계로 바꿨으면 다른 칸이 비어 있어도 적은 것이다(GPT 판 2 GC1)
  if (k === 'stage') return touched(canon) || (typeof v === 'string' && v && v !== STAGE_START) ? CANON_STAGES.find(x => x.key === v)?.label || '' : '';
  // 솔리오가 비워 둔 「확인 필요」 표시만 있는 칸은 적은 것으로 치지 않는다
  return str(v).replaceAll(HOLE, '').replace(/[ \t]+\n/g, '\n').trim();
};

function infoSection({ key, title, fields }, canon) {
  const rows = [], blank = [];
  for (const path of fields) {
    const text = valueOf(canon, path), label = FIELD.get(path)?.label || '';
    if (text) rows.push({ k: path, label, text }); else blank.push({ k: path, label });
  }
  // 빈 칸이 있으면 그 칸부터 연다. 다 찼으면 첫 칸이다
  return { key, title, rows, say: rows.length ? '' : SHOP_TEXT.blank, left: rows.length && blank.length ? { label: SHOP_TEXT.left, text: blank.map(b => b.label).join(', ') } : null,
    act: { label: rows.length ? SHOP_TEXT.fix : SHOP_TEXT.write, arg: `field:${(blank[0] || { k: fields[0] }).k}`, name: `${title} ${rows.length ? SHOP_TEXT.fix : SHOP_TEXT.write}` } };
}

/* collect: { snap: 수집기 판, feeds: { [feature]: 엔진 판 }, state } */
function foundSection(collect, now) {
  const base = { key: 'found', title: SHOP_TEXT.found, rows: [], say: '', note: '', act: { label: SHOP_TEXT.look, arg: 'collect', name: `${SHOP_TEXT.found} ${SHOP_TEXT.look}` } };
  const snap = collect?.snap;
  if (!collect || collect.state === 'none' || collectHidden(snap)) return null;
  if (!isObj(snap)) return { ...base, say: collect.state === 'failed' ? SHOP_TEXT.foundFail : SHOP_TEXT.foundWait };
  if (snap.ok === false) return { ...base, say: SHOP_TEXT.foundFail };
  const engines = new Map((Array.isArray(snap.engines) ? snap.engines : []).filter(isObj).map(e => [e.feature, e]));
  const rows = COLLECT_ROWS.map(r => ({ r, e: engines.get(r.feature), n: collectItems(r.feature, collect.feeds?.[r.feature], now).total }));
  if (snap.on !== true && !rows.some(x => x.n)) return { ...base, say: SHOP_TEXT.foundOff, act: { ...base.act, label: SHOP_TEXT.open, name: `${SHOP_TEXT.found} ${SHOP_TEXT.open}` } };
  const last = Math.max(0, ...rows.map(x => num(x.e?.lastDoneAt) || 0));
  return { ...base, note: last && last <= now ? clockWords(last, now) : '',
    rows: rows.map(({ r, e, n }) => ({ k: r.feature, label: r.name, ...(n ? { count: n } : { text: e?.state === 'blocked' || e?.state === 'off' ? SHOP_TEXT.off : SHOP_TEXT.none, dim: true }) })) };
}

/* ops: { data: 가게 업무의 판, state: 'none' | 'loading' | 'failed' | 'ready', mail: 견적 비서를 열 수 있나 }. 새 견적은 날마다 쓰는 일이라 열기와 나란히 둔다 */
function orderSection(ops) {
  if (!ops || ops.state === 'none') return null;
  // 견적 비서는 가게 업무의 판과 따로 열린다. 판을 읽지 못한 날에도 여는 줄은 남긴다
  const mail = ops.mail ? [{ k: 'mail', label: SHOP_TEXT.orderMail, text: SHOP_TEXT.orderMailSay, dim: true, go: { label: SHOP_TEXT.open, arg: 'estimate', name: `${SHOP_TEXT.estimate} ${SHOP_TEXT.open}` } }] : [];
  const base = { key: 'order', title: SHOP_TEXT.order, rows: mail, say: '', act: { label: SHOP_TEXT.open, arg: 'work', name: `${SHOP_TEXT.order} ${SHOP_TEXT.open}` }, also: { label: SHOP_TEXT.orderNew, arg: 'work:new', name: SHOP_TEXT.orderNew } };
  if (!isObj(ops.data)) return { ...base, say: ops.state === 'failed' ? SHOP_TEXT.orderFail : SHOP_TEXT.orderWait };
  const open = Number.isSafeInteger(ops.data.orders) && ops.data.orders > 0 ? ops.data.orders : 0, linked = !!str(ops.data.source).trim();
  return { ...base, say: open ? '' : SHOP_TEXT.orderNone,
    rows: [...(open ? [{ k: 'open', label: SHOP_TEXT.orderOpen, text: `${open}건` }] : []), ...mail, { k: 'folder', label: SHOP_TEXT.orderFolder, text: linked ? SHOP_TEXT.orderLinked : SHOP_TEXT.orderUnlinked, dim: true }] };
}

/* 매출 관리에 적어 둔 잔금 가운데 받을 날이 된 것. 외화가 섞였거나 먼저 확인할 거래가 있으면 금액을 말하지 않는다(sum이 null) */
function lateDues(money) {
  const all = Array.isArray(money?.due) ? money.due.filter(isObj) : [], now = all.filter(d => d.late === true || d.days === 0), more = num(money?.dueMore) || 0;
  // 판에 다 싣지 못할 만큼 많으면 「이상」이라고만 한다. 못 실은 것이 모두 앞날에 받을 돈일 수도 있다
  const over = more > 0 && now.length === all.length, sure = !over && now.every(d => d.currency === 'KRW' && !d.doubt && /^\d{1,13}$/.test(String(d.amount)));
  return { n: now.length, over, sum: sure ? now.reduce((n, d) => n + Number(d.amount), 0) : null };
}
/* 가게 돈의 첫 두 줄(12-24): 지금 받을 돈과 예상 잔액. ops: 가게 업무의 판, money: { state, snap } 매출 관리의 판. state는 none(쓰지 않음), loading, failed, partial(지출만 못 읽음), ready다.
   book: 장부의 갈래가 준 줄 { owed: 못 받은 세금계산서, cash: 통장 파일로 센 앞일 }.
   받을 돈은 세 곳에 따로 적으므로 더하지 않고 나눠 말한다. 같은 건을 두 곳에 적으셨으면 더한 값이 부풀기 때문이다.
   「없음」은 두 곳을 다 읽었을 때만 말한다. 덜 읽은 곳이 있으면 그 이름을 댄다 */
function purseRows(ops, money, book = {}) {
  const p = ops?.state === 'ready' && isObj(ops.data?.money) ? ops.data.money : null, owed = isObj(p?.owed) ? p.owed : { count: 0, blank: 0, sum: 0 }, cash = isObj(p?.cash) ? p.cash : null, today = str(ops?.data?.asOf);
  const snap = ['ready', 'partial'].includes(money?.state) && isObj(money.snap) ? money.snap : null, late = lateDues(snap), files = Array.isArray(snap?.unread) && snap.unread.length ? num(snap.unreadCount) || snap.unread.length : 0;
  const lost = money?.state === 'failed' ? '매출 관리는 읽지 못했습니다.' : files ? `매출 관리에 읽지 못한 파일이 ${count(files)}개 있습니다.` : '';
  const less = [p || !ops || ops.state === 'none' ? '' : ops.state === 'loading' ? '주문은 읽는 중입니다.' : '주문은 읽지 못했습니다.', lost || (money?.state === 'loading' ? '매출 관리는 읽는 중입니다.' : '')].filter(Boolean).join(' ');
  const say = [owed.count ? `주문 ${count(owed.count)}건 ${won(owed.sum)}` : '', late.n ? `매출 관리 ${count(late.n)}건${late.over ? ' 이상' : late.sum === null ? '' : ` ${won(late.sum)}`}` : '', str(book.owed?.text), owed.blank ? `받은 돈을 적지 않은 주문 ${count(owed.blank)}건` : ''].filter(Boolean).join(', ');
  const at = (arg, label, title) => ({ label, arg, name: `${title} ${label}` }), rows = [];
  if (say || p?.orders || lost) rows.push({ k: 'owed', label: SHOP_TEXT.owed, text: less ? `${say ? `${say}. ` : p ? SHOP_TEXT.owedClear : ''}${less}` : say || SHOP_TEXT.owedNone, dim: !say && !lost, ...(owed.count || owed.blank ? { go: at('work:owed', SHOP_TEXT.owedSee, SHOP_TEXT.owed) } : book.owed ? { go: at(book.owed.go.arg, SHOP_TEXT.look, SHOP_TEXT.owed) } : {}) });
  // 통장 파일로 센 앞일이 있으면 그것을 말한다. 손으로 적으신 일정에서만 모자라면, 놓치지 않으시게 그쪽을 말한다
  if (book.cash && (book.cash.short || !isObj(cash?.short))) rows.push({ k: 'cash', label: SHOP_TEXT.cash, text: book.cash.text, go: at(book.cash.go.arg, SHOP_TEXT.look, SHOP_TEXT.cash) });
  else if (cash) rows.push({ k: 'cash', label: SHOP_TEXT.cash, text: isObj(cash.short) ? `${dayShort(str(cash.short.date), today)} ${won(-cash.short.balance)} 모자람` : cash.overdue ? `처리했는지 적을 지난 일정 ${count(cash.overdue)}건` : `${won(cash.balance)} (${cash.ahead ? `${dayShort(str(cash.date), today)}까지 ` : ''}모자라는 날 없음)`, go: at('work:cash', SHOP_TEXT.look, SHOP_TEXT.cash) });
  else if (p?.orders) rows.push({ k: 'cash', label: SHOP_TEXT.cash, text: SHOP_TEXT.cashNone, dim: true, go: at('work:cash', SHOP_TEXT.write, SHOP_TEXT.cash) });
  return rows;
}
/* 가게 돈: 지금 받을 돈과 예상 잔액이 먼저 서고, 장부(solio-tax-ctl.mjs가 지은 구역)의 줄이 이어진다. 매출 관리는 장부 옆에 나란히 두고, 장부가 없는 계정에서는 매출 관리만으로 선다 */
function moneySection(tax, revenue, ops, money) {
  const book = Array.isArray(tax) ? tax.find(x => isObj(x) && x.key === 'money') : null, open = { label: SHOP_TEXT.revenue, arg: 'revenue', name: `${SHOP_TEXT.revenue} ${SHOP_TEXT.open}` };
  const seats = ['owed', 'cash'], mine = k => book?.rows.find(r => r.k === k), rows = purseRows(ops, money, { owed: mine('owed'), cash: mine('cash') });
  if (!book) return revenue || rows.length ? { key: 'money', title: SHOP_TEXT.money, rows, say: rows.length ? '' : SHOP_TEXT.moneyNone, act: revenue ? { ...open, label: rows.length ? SHOP_TEXT.revenue : SHOP_TEXT.open } : null } : null;
  // 다른 줄이 서면 빈 장부의 안내는 장부 줄로 내려간다. 구역 맨 위에 두면 주문까지 없다는 말로 읽힌다
  const shut = rows.length && book.say ? [{ k: 'book', label: SHOP_TEXT.book, text: book.say, dim: true }] : [];
  return { ...book, say: rows.length ? '' : book.say, rows: [...rows, ...shut, ...book.rows.filter(r => !seats.includes(r.k))], ...(revenue ? { also: open } : {}) };
}

/* bizplan: 사업계획서 판(main의 solioBizplan.snapshot). 마지막 심사가 언제였고 남은 일이 몇 가지인지 한 줄로 말한다 */
function reviewSection(bizplan, now) {
  const base = { key: 'review', title: SHOP_TEXT.review, rows: [], say: '', act: { label: SHOP_TEXT.open, arg: 'review', name: `${SHOP_TEXT.review} ${SHOP_TEXT.open}` } };
  if (bizplan === undefined || bizplan === null) return { ...base, say: SHOP_TEXT.reviewWait };
  if (bizplan.ok === false) return { ...base, say: SHOP_TEXT.reviewLost };
  if (bizplan.busy) return { ...base, say: SHOP_TEXT.reviewBusy };
  const v = isObj(bizplan.view) ? bizplan.view : null, read = ['ok', 'partial'].includes(v?.read?.status);
  const judges = Array.isArray(v?.scores?.judges) ? v.scores.judges.filter(isObj) : [];
  if (read && judges.some(j => j.status === 'ok')) {
    const at = num(v.scores.at) || num(v.read.at);
    let left = 0;
    // 남은 일을 세지 못했으면 다 끝났다고 하지 않는다(GPT 판 2 GC3)
    try { left = bizplanTodoItems(bizplan, now).length; } catch { return { ...base, say: SHOP_TEXT.reviewLost }; }
    return { ...base, note: at && at <= now ? clockWords(at, now) : '', say: left ? `고칠 곳이 ${left}가지 남았습니다.` : SHOP_TEXT.reviewClean };
  }
  if (bizplan.notice?.code === 'JUDGES_FAILED' || (read && judges.length)) return { ...base, say: SHOP_TEXT.reviewFail };
  return { ...base, say: read ? SHOP_TEXT.reviewRead : SHOP_TEXT.reviewNone };
}

/* 장면. canon: { state: 'loading' | 'failed' | 'ready', snap }, bots: { snap, form }, calls: { snap, form }(개발판의 전화 문의), can: { motif, export, revenue } 세 창을 열 수 있나 */
export function buildShop({ canon = null, collect = null, bots = null, calls = null, ops = null, bizplan = null, plan = null, hand = null, tax = null, money = null, reveal = null, can = {}, now = Date.now() } = {}) {
  const head = { l1: SHOP_TEXT.l1, l2: SHOP_TEXT.l2 };
  const doc = canon?.snap?.canon, known = isObj(doc);
  const state = known ? 'ready' : canon?.state === 'failed' ? 'failed' : canon?.state === 'loading' ? 'loading' : 'ready';
  const info = state === 'ready' ? SHOP_INFO.map(s => infoSection(s, known ? doc : {})) : [];
  // plan: 요금제와 크레딧 구역(solio-plan-ctl.mjs가 지은 장면 그대로). 봇이 쓰는 양과 크레딧이라 봇 구역 바로 뒤에 둔다
  // tax: 가게 돈과 사업자 두 구역(solio-tax-ctl.mjs가 지은 장면 그대로)
  // hand: 맡기기 구역(solio-hand-ctl.mjs가 지은 장면 그대로). 충전한 크레딧으로 맡기는 일이라 요금제 구역 다음에 둔다
  const secs = [orderSection(ops), moneySection(tax, !!can.revenue, ops, money), Array.isArray(tax) ? tax.find(x => isObj(x) && x.key === 'biz') : null, ...info, foundSection(collect, now), botSection(bots?.snap, { form: bots?.form, now }), callsSection(calls?.snap, { form: calls?.form }), isObj(plan) && plan.key === 'plan' ? plan : null,
    isObj(hand) && hand.key === 'hand' ? hand : null, reviewSection(bizplan, now)].filter(Boolean);
  const more = ['design-brand', 'design-refs', 'design-mcp', ...['motif', 'export'].filter(k => !!can[k])].map(key => ({ key, label: SETUP_LABEL[key], line: MORE_LINE[key] }));
  const has = new Set(secs.map(s => s.key));
  return {
    visible: true, state, head,
    say: state === 'loading' ? SHOP_TEXT.loading : state === 'failed' ? SHOP_TEXT.failed : '', retry: state === 'failed' ? { label: SHOP_TEXT.retry, arg: 'retry' } : null,
    nav: [...SHOP_GROUPS.map(g => ({ title: g.title, items: g.keys.filter(k => has.has(k)).map(k => ({ key: k, label: secs.find(s => s.key === k).title })) })).filter(g => g.items.length),
      { title: SHOP_TEXT.more, items: [], more: true }].filter(g => g.items.length),
    secs, more: { title: SHOP_TEXT.more, rows: more },
    // 다른 자리에서 「내 가게에서 보기」로 온 구역. 그 구역이 섰을 때만 싣는다
    reveal: isObj(reveal) && typeof reveal.key === 'string' && has.has(reveal.key) && Number.isSafeInteger(reveal.seq) ? { key: reveal.key, seq: reveal.seq } : null,
  };
}

/* ── 그리기 ── */
const SVGNS = 'http://www.w3.org/2000/svg';
function mk(doc, tag, cls, text) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null && text !== '') n.textContent = String(text);
  return n;
}
function chev(doc) {
  const svg = doc.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 6 10');
  svg.setAttribute('class', 'mo-chev');
  svg.setAttribute('aria-hidden', 'true');
  const p = doc.createElementNS(SVGNS, 'path');
  p.setAttribute('d', 'M1 1l4 4-4 4');
  svg.append(p);
  return svg;
}

/* host: 스크롤하는 방. send(arg, values): 누른 것의 열쇠 하나('field:…', 'collect', 'work', 'work:new', 'estimate', 'revenue', 'review', 'room:…', 'retry', 'bot:…').
   그 자리에서 고르는 칸이 있는 구역의 단추면 그 칸에 적힌 글을 함께 보낸다 */
export function createShopView(host, send, doc, { reduced = () => false } = {}) {
  if (!host || !doc) return { render() {}, clear() {}, target() { return null; }, dispose() {} };
  host.replaceChildren();
  const root = mk(doc, 'div', 'sh');
  const nav = mk(doc, 'nav', 'sh-nav');
  nav.setAttribute('aria-label', '내 가게 차례');
  const main = mk(doc, 'div', 'sh-main');
  const say = mk(doc, 'h1', 'sh-say');
  say.id = 'orb-shop-h';
  say.tabIndex = -1;
  const l1 = mk(doc, 'span', 'l1'), l2 = mk(doc, 'span', 'l2');
  say.append(l1, doc.createTextNode(' '), l2);
  const body = mk(doc, 'div', 'sh-body');
  main.append(say, body);
  root.append(nav, main);
  host.append(root);

  let last = '', current = '', jump = 0, jumpTimer = 0, jumpFrom = 0, jumpMoved = false, shown = [], revealed = 0, hold = null;
  const win = doc.defaultView;
  const button = (cls, label, arg, name) => {
    const b = mk(doc, 'button', cls, label);
    b.type = 'button';
    b.dataset.sh = arg;
    if (name) b.setAttribute('aria-label', name);
    return b;
  };
  /* 그 자리에서 고르는 칸. 적는 글은 화면이 쥐고 있다가 단추를 누를 때 함께 보낸다(적는 동안 장면을 다시 그리지 않는다) */
  function formOf(f, title) {
    const box = mk(doc, 'div', f.fields.length ? 'sh-form' : 'sh-form bare');
    const grid = mk(doc, 'div', 'sh-fields');
    for (const x of f.fields) {
      const lab = mk(doc, 'label', 'sh-f'), input = mk(doc, Array.isArray(x.options) ? 'select' : 'input');
      if (Array.isArray(x.options)) for (const o of x.options) { const opt = mk(doc, 'option', '', o.label); opt.value = o.value; input.append(opt); }
      else { input.type = 'text'; input.setAttribute('autocomplete', 'off'); input.setAttribute('spellcheck', 'false'); input.setAttribute('maxlength', String(x.max)); input.setAttribute('placeholder', x.hint); }
      input.dataset.shField = x.key;
      input.value = x.value;
      lab.append(mk(doc, 'span', '', x.label), input);
      grid.append(lab);
    }
    // 칸이 없는 펼침(전화 문의의 켜기 안내)에는 빈 칸 틀을 두지 않는다. 빈 틀이 제목과 표 사이에 띠로 남는다
    if (f.fields.length) box.append(grid);
    if (f.table.length) {
      const dl = mk(doc, 'dl', 'sh-dl');
      for (const [k, v] of f.table) { const w = mk(doc, 'div'); w.append(mk(doc, 'dt', '', k), mk(doc, 'dd', '', v)); dl.append(w); }
      box.append(dl);
    }
    const row = f.acts.length ? mk(doc, 'div', 'sh-btns') : null;
    // 하는 중인 단추는 disabled 대신 aria-disabled로 쉰다. disabled 단추는 초점을 받지 못해, 누르는 순간 초점이 문서 처음으로 떨어지고 끝난 뒤에도 돌아오지 않는다(1단계 화면 검수 F2)
    for (const a of f.acts) { const b = button(a.go ? 'sh-act go' : 'sh-act', a.label, a.arg, `${title} ${a.label}`); if (f.busy === true) b.setAttribute('aria-disabled', 'true'); row.append(b); }
    if (row) box.append(row);
    if (f.note) { const p = mk(doc, 'p', f.fail ? 'sh-said fail' : 'sh-said', f.note); p.setAttribute('role', f.fail ? 'alert' : 'status'); box.append(p); }
    return box;
  }
  const fieldsIn = node => [...(node?.querySelectorAll?.('[data-sh-field]') || [])];
  /* 같은 구역을 다시 지을 때 적던 글을 잇는다 */
  function carry(from, to) {
    const was = new Map(fieldsIn(from).map(x => [x.dataset.shField, x.value]));
    for (const x of fieldsIn(to)) if (was.has(x.dataset.shField)) x.value = was.get(x.dataset.shField);
  }
  function section(s) {
    const sec = mk(doc, 'section', 'sh-sec');
    sec.dataset.sec = s.key;
    const h = mk(doc, 'h2', 'sh-h');
    h.id = 'orb-shop-' + s.key;
    sec.setAttribute('aria-labelledby', h.id);
    h.append(mk(doc, 'span', '', s.title));
    // 제목과 시각 사이에 빈칸을 둔다. 여백만 있으면 읽어 주는 이름과 복사한 글에서 「모은 자료방금」처럼 붙는다(카본 판 2 후속 C2)
    if (s.note) h.append(doc.createTextNode(' '), mk(doc, 'small', '', s.note));
    const top = mk(doc, 'div', 'sh-top');
    top.append(h);
    const acts = [s.also, s.act].filter(Boolean).map(a => button('sh-act', a.label, a.arg, a.name));
    if (acts.length > 1) { const box = mk(doc, 'div', 'sh-acts'); box.append(...acts); top.append(box); } else top.append(...acts);
    sec.append(top);
    if (s.say) sec.append(mk(doc, 'p', 'sh-none', s.say));
    if (s.form) sec.append(formOf(s.form, s.title));
    if (s.rows.length) {
      const dl = mk(doc, 'dl', s.key === 'found' ? 'sh-dl n' : 'sh-dl');
      for (const r of s.rows) {
        const w = mk(doc, 'div', r.dim ? 'dim' : '');
        const dd = r.count !== undefined ? mk(doc, 'dd', 'sh-n', r.count) : mk(doc, 'dd', '', r.text);
        // 줄 끝의 작은 단추(찾는 때의 「사무실에서 바꾸기」)
        if (r.go && r.count === undefined) dd.append(doc.createTextNode(' '), button('sh-lnk', r.go.label, r.go.arg, r.go.name));
        w.append(mk(doc, 'dt', '', r.label), dd);
        dl.append(w);
      }
      sec.append(dl);
    }
    // 요금제 구역과 맡기기 구역의 펼친 카드(solio-plan-view.mjs). 단추는 이 화면의 단추 짓기와 누름 길을 그대로 쓴다
    if (s.card) sec.append(planCardNode(doc, s.card, s.title, button, s.key));
    if (s.left) {
      const p = mk(doc, 'p', 'sh-left');
      p.append(mk(doc, 'b', '', s.left.label), doc.createTextNode(' ' + s.left.text));
      sec.append(p);
    }
    return sec;
  }
  /* 구역을 방의 맨 위로 올린다. scrollIntoView는 방을 감싼 바깥 틀(넘침을 숨긴 칸)까지 굴려 제목줄과 자리 탭을 위로 밀어 올리므로,
     방 하나만 구역의 자리로 옮긴다. 구역의 scroll-margin-top은 그대로 지킨다 */
  function toTop(t, smooth) {
    const m = parseFloat(win?.getComputedStyle?.(t)?.scrollMarginTop) || 0;
    const y = Math.max(0, host.scrollTop + t.getBoundingClientRect().top - host.getBoundingClientRect().top - m);
    try { host.scrollTo({ top: y, behavior: smooth ? 'smooth' : 'auto' }); } catch { host.scrollTop = y; }
    // 방이 멈출 자리를 돌려준다. 짧은 구역이 맨 위까지 오르지 못하면 방의 끝이다
    const most = host.scrollHeight - host.clientHeight;
    return most > 0 ? Math.min(y, most) : 0;
  }
  // 구역이 방 안에서 서 있는 자리(방을 굴려도 바뀌지 않는다)
  const placeOf = key => {
    const t = [...body.querySelectorAll('[data-sec]')].find(s => s.dataset.sec === key);
    return t ? host.scrollTop + t.getBoundingClientRect().top - host.getBoundingClientRect().top : NaN;
  };
  /* 구역을 올리고 차례에 붙잡는다. 방과 그 구역이 이 자리에 있는 동안은 셈이 다른 구역에 걸려도 이 차례가 남는다
     (짧은 구역이 맨 위까지 오르지 못해 방이 끝에 닿거나 다음 구역이 위쪽 3분의 1에 들 때).
     사람이 방을 굴리거나, 탭을 오가 방이 맨 위로 돌아가거나, 위의 칸이 자라 구역이 움직이면 놓고 다시 센다 */
  function pin(key, t, smooth) {
    mark(key);
    const top = toTop(t, smooth);
    hold = { key, top, at: placeOf(key) };
  }
  /* 초점을 옮긴 칸이 방 밖이면 방 하나만 굴려 보이게 한다(낮은 창에서 카드 아래의 실패 글이나 카드 위의 묻는 글이 가려지지 않게).
     위가 가려졌거나 칸이 방보다 크면 그 위를, 아래가 가려졌으면 그 아래를 맞춘다. 이미 보이면 굴리지 않는다 */
  function bringIn(el) {
    if (!(host.clientHeight > 0) || typeof el?.getBoundingClientRect !== 'function') return;
    const pad = 16, from = host.scrollTop, view = host.clientHeight, r = el.getBoundingClientRect();
    if (!r.height && !r.width) return;
    const top = from + r.top - host.getBoundingClientRect().top, bottom = top + r.height;
    const y = top - pad < from || bottom - top + pad * 2 > view ? top - pad : bottom + pad > from + view ? bottom + pad - view : from;
    if (Math.abs(y - from) < 1) return;
    const to = Math.max(0, y);
    try { host.scrollTo({ top: to, behavior: 'auto' }); } catch { host.scrollTop = to; }
  }
  /* 칸이 방의 보이는 자리에 조금이라도 걸쳐 있는가. 자리를 잴 수 없는 판이면 보인다고 친다 */
  function inRoom(el) {
    if (typeof el?.getBoundingClientRect !== 'function') return true;
    const r = el.getBoundingClientRect(), h = host.getBoundingClientRect();
    return r.bottom >= h.top && r.top <= h.bottom;
  }
  /* 다음 초점 표식(묻는 글, 실패 글, 확인을 불렀던 단추)을 가르는 글. 다시 지은 뒤 새 표식이 섰는지 보는 데 쓴다 */
  const markSig = el => (el ? (el.id || el.dataset?.sh || el.getAttribute?.('role') || '') + '|' + el.textContent : '');
  function mark(key) {
    current = key;
    for (const b of nav.querySelectorAll('button')) {
      if (b.dataset.shNav === key) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
  }
  /* 지금 읽는 차례: 방의 위쪽 3분의 1을 지난 마지막 구역. 끝까지 내렸으면 마지막 차례다 */
  function spy() {
    if (jump && Date.now() < jump) return;
    if (hold) {
      if (Math.abs(host.scrollTop - hold.top) < 2 && Math.abs(placeOf(hold.key) - hold.at) < 2) { if (hold.key !== current) mark(hold.key); return; }
      hold = null;
    }
    const secs = [...body.querySelectorAll('[data-sec]')];
    if (!secs.length) return;
    const top = host.getBoundingClientRect().top, line = top + host.clientHeight / 3;
    let key = secs[0].dataset.sec;
    if (host.scrollHeight > host.clientHeight + 4 && host.scrollTop + host.clientHeight >= host.scrollHeight - 4) key = secs.at(-1).dataset.sec;
    else for (const s of secs) if (s.getBoundingClientRect().top <= line) key = s.dataset.sec;
    if (key !== current) mark(key);
  }
  // 차례를 눌러 시작한 굴림이 끝났다(방이 알려 주었거나 정해 둔 시간이 지났다). 그 자리로 차례를 한 번 센다
  function endJump() {
    if (!jump) return;
    jump = 0;
    jumpMoved = false;
    if (jumpTimer) { win?.clearTimeout?.(jumpTimer); jumpTimer = 0; }
    spy();
  }
  // 방이 알린 굴림의 끝. 누르기 전에 시작한 굴림(손으로 굴린 직후 바로 누른 때)의 끝 알림이 누른 뒤에 늦게 오면,
  // 방은 누른 자리에서 아직 움직이지도 목표에 닿지도 않았으니 이번 굴림의 끝이 아니다. 넘기고, 끝내 움직이지 않으면 정해 둔 시간이 센다.
  // 누른 뒤 방이 한 번이라도 누른 자리를 떠났으면, 사람이 그 자리로 되돌려 놓았어도 이번 굴림의 끝이다(화면 GPT 판 3 GA1)
  function onScrollEnd() {
    if (jump && hold && !jumpMoved && Math.abs(host.scrollTop - jumpFrom) < 1 && Math.abs(host.scrollTop - hold.top) >= 2) return;
    endJump();
  }
  // 방이 구른다. 차례를 눌러 시작한 굴림 동안 방이 누른 자리를 떠난 적이 있는지 적어 두고 차례를 센다
  function onScroll() {
    if (jump && Math.abs(host.scrollTop - jumpFrom) >= 1) jumpMoved = true;
    spy();
  }
  const onClick = e => {
    const n = e.target?.closest?.('[data-sh-nav]');
    if (n && nav.contains(n)) {
      const key = n.dataset.shNav, t = [...body.querySelectorAll('[data-sec]')].find(s => s.dataset.sec === key);
      if (!t) return;
      // 방이 보낸 자리에 멈췄으면 누른 차례가 남는다(짧은 구역이라 맨 위까지 오르지 못해도)
      const smooth = !reduced(), from = host.scrollTop;
      if (jumpTimer) { win?.clearTimeout?.(jumpTimer); jumpTimer = 0; }
      jump = 0;
      jumpMoved = false;
      pin(key, t, smooth);
      // 부드럽게 구르는 동안은 차례를 다시 세지 않고, 움직임이 끝나면 지금 보이는 구역으로 한 번 센다. 그 사이 손으로 옮긴 것도 놓치지 않는다(GPT 판 2 GC6).
      // 끝은 방이 알려 주는 굴림의 끝(scrollend)으로 잡는다. 느린 창에서 정해 둔 시간이 먼저 지나 다 구르기 전에 세지 않게 한다. 그 알림이 없는 판은 정해 둔 시간 뒤에 센다
      if (smooth && Math.abs(hold.top - from) >= 1 && win?.setTimeout) {
        const wait = 'onscrollend' in host ? 3000 : 700;
        jump = Date.now() + wait;
        jumpFrom = from;
        jumpTimer = win.setTimeout(endJump, wait);
      }
      return;
    }
    const b = e.target?.closest?.('[data-sh]');
    if (!b || !root.contains(b) || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
    const typed = fieldsIn(b.closest('.sh-form'));
    if (typed.length) send(b.dataset.sh, Object.fromEntries(typed.map(x => [x.dataset.shField, str(x.value)]))); else send(b.dataset.sh);
  };
  host.addEventListener('click', onClick);
  host.addEventListener('scroll', onScroll, { passive: true });
  host.addEventListener('scrollend', onScrollEnd, { passive: true });

  return {
    render(scene) {
      if (!scene?.visible) return;
      const sig = JSON.stringify(scene);
      // 같은 장면이어도 차례는 지금 자리로 다시 센다. 탭을 오가며 방이 숨었다 다시 서면 스크롤이 맨 위로 돌아가기 때문이다(카본 판 2 후속 C3)
      if (sig === last) { if (host.clientHeight > 0) spy(); return; }
      last = sig;
      const a = doc.activeElement, had = a && root.contains(a) ? a.dataset?.sh || (a.dataset?.shNav ? 'nav:' + a.dataset.shNav : a.dataset?.shField ? 'in:' + a.dataset.shField : a.dataset?.shFocus ? 'mark:' : '') : '';
      // 같은 단추가 두 구역에 설 수 있다(가게 정보가 비었을 때의 「적기」). 초점이 있던 구역을 함께 쥔다
      const hadSec = had && a.closest ? a.closest('[data-sec]')?.dataset.sec || '' : '';
      // 초점이 있던 구역에 앞서 서 있던 실패 알림. 다시 지은 뒤 새 알림이 섰는지 가르는 데 쓴다
      const failBefore = hadSec ? (shown.find(x => x.key === 'sec:' + hadSec)?.node.querySelector('.sh-said.fail')?.textContent || '') : '';
      const markBefore = hadSec ? markSig(shown.find(x => x.key === 'sec:' + hadSec)?.node.querySelector('[data-sh-focus]')) : '';
      // 다시 짓기 전에 초점이 있던 칸이 방 안에 보였는지. 방을 굴려 다른 구역을 읽는 동안 그 구역이 다시 지어지면 읽던 자리를 지킨다
      const seen = had ? inRoom(a) : false;
      const at = host.scrollTop;
      l1.textContent = scene.head.l1;
      l2.textContent = scene.head.l2;
      nav.replaceChildren(...scene.nav.flatMap(g => [mk(doc, 'b', '', g.title), ...g.items.map(i => { const b = mk(doc, 'button', '', i.label); b.type = 'button'; b.dataset.shNav = i.key; return b; })]));
      // 바뀐 구역만 새로 짓는다. 한 구역에서 고르거나 적는 동안 다른 구역의 자료가 늦게 와도 그 칸이 다시 지어지지 않는다
      const want = [];
      if (scene.say) {
        want.push(['say', scene.say, () => { const p = mk(doc, 'p', 'sh-state', scene.say); p.setAttribute('role', 'status'); return p; }]);
        if (scene.retry) want.push(['retry', JSON.stringify(scene.retry), () => button('sh-act', scene.retry.label, scene.retry.arg)]);
      }
      for (const s of scene.secs) want.push(['sec:' + s.key, JSON.stringify(s), () => section(s)]);
      if (scene.more.rows.length) want.push(['more', JSON.stringify(scene.more), () => {
        const sec = mk(doc, 'section', 'sh-sec sh-more'), h = mk(doc, 'h2', 'sh-h', scene.more.title), ul = mk(doc, 'ul', 'mo-list');
        h.id = 'orb-shop-more';
        sec.setAttribute('aria-labelledby', h.id);
        for (const r of scene.more.rows) {
          const li = mk(doc, 'li'), b = button('mo-row', '', 'room:' + r.key), t = mk(doc, 'span');
          t.append(mk(doc, 'b', '', r.label), mk(doc, 'small', '', r.line));
          b.append(t, chev(doc));
          li.append(b);
          ul.append(li);
        }
        sec.append(h, ul);
        return sec;
      }]);
      const was = new Map(shown.map(x => [x.key, x]));
      const next = want.map(([key, sig, make]) => {
        const old = was.get(key);
        if (old && old.sig === sig) return old;
        const node = make();
        if (old) carry(old.node, node);
        return { key, sig, node };
      });
      if (next.length === shown.length && next.every((x, i) => x.key === shown[i].key)) next.forEach((x, i) => { if (x.node !== shown[i].node) shown[i].node.replaceWith(x.node); });
      else body.replaceChildren(...next.map(x => x.node));
      shown = next;
      const keys = scene.nav.flatMap(g => g.items.map(i => i.key));
      mark(keys.includes(current) ? current : keys[0] || '');
      host.scrollTop = at;
      // 다른 자리에서 「내 가게에서 보기」로 왔으면 그 구역을 한 번 맨 위로 올리고 차례에 붙잡는다
      if (scene.reveal && scene.reveal.seq !== revealed) {
        const t = [...body.querySelectorAll('[data-sec]')].find(s => s.dataset.sec === scene.reveal.key);
        if (t) { revealed = scene.reveal.seq; pin(scene.reveal.key, t, false); }
      }
      // 구역이 다시 서면(정보가 뒤늦게 읽혀 맨 위에 구역이 더해지는 때) 지금 보이는 구역으로 차례를 다시 센다(GPT 판 2 GC5)
      if (host.clientHeight > 0) spy();
      if (had) {
        const find = node => had.startsWith('in:') ? fieldsIn(node).find(x => x.dataset.shField === had.slice(3)) : [...node.querySelectorAll('button')].find(b => (had.startsWith('nav:') ? b.dataset.shNav === had.slice(4) : b.dataset.sh === had));
        const own = hadSec ? [...body.querySelectorAll('[data-sec]')].find(s => s.dataset.sec === hadSec) : null;
        // 누른 단추가 그 자리에서 다른 단추로 바뀌었으면(켜기가 닫기로) 그 구역의 첫 칸, 없으면 첫 단추로 간다
        // 구역이 다음 초점을 정해 두었으면(요금제 구역의 묻는 글, 실패 글, 확인을 불렀던 단추) 누른 단추가 사라졌거나 쉬는 때 그리로 간다
        const kept = own && find(own), marked = own?.querySelector('[data-sh-focus]') || null;
        // 이번에 새로 선 실패 알림은 그대로 남은 단추보다 먼저 초점을 받는다(약관을 열지 못함, 예약 취소가 거절됨). 앞서 서 있던 알림이면 단추에 그대로 둔다
        const fresh = marked?.classList.contains('fail') && marked.textContent !== failBefore ? marked : null;
        const back = (own && (fresh || (kept && !(kept.disabled && marked) ? kept : null) || marked || fieldsIn(own)[0] || own.querySelector('[data-sh]'))) || find(root);
        // 초점이 그대로 있는 칸은 건드리지 않는다(한글을 적는 중에 조합이 끊기지 않게)
        if (!back || back !== doc.activeElement) {
          try { (back || say).focus({ preventScroll: true }); } catch { /* 초점을 못 받는 판이다 */ }
          // 보던 자리에서 일어난 일이면 방을 굴려 따라간다. 새로 선 묻는 글과 실패 글은 보던 자리가 아니어도 보이게 한다(화면 Fable 판 2 F2 후속)
          if (back && (seen || (back === marked && markSig(marked) !== markBefore))) bringIn(back);
        }
      }
    },
    /* 계정이 바뀌었다: 앞 계정의 글을 지우고 처음 자리로 돌린다 */
    clear() {
      last = ''; current = ''; jump = 0; jumpMoved = false; shown = []; revealed = 0; hold = null;
      if (jumpTimer) { win?.clearTimeout?.(jumpTimer); jumpTimer = 0; }
      nav.replaceChildren();
      body.replaceChildren();
      host.scrollTop = 0;
    },
    /* 여기서 연 방에서 돌아왔을 때의 초점: 눌렀던 단추. 「고치기」는 열었던 칸이 채워져 열쇠가 바뀌었을 수 있어 같은 묶음의 단추를 찾는다 */
    target(arg) {
      const want = str(arg), b = [...root.querySelectorAll('[data-sh]')].find(x => x.dataset.sh === want) || null;
      if (b) return b;
      // 요금제와 맡기기, 가게 돈 구역에 그 단추가 없으면(판매가 닫힌 독자 특전 구역에는 접기가 없고, 카드를 접으면 요청서의 고치기가 없고, 받을 돈을 다 받으면 「주문 보기」가 없다) 그 구역의 제목이 초점을 받는다
      const key = want.startsWith('plan:') ? 'plan' : want.startsWith('hand:') ? 'hand' : ['work:owed', 'work:cash'].includes(want) ? 'money' : '';
      if (key) {
        const h = [...body.querySelectorAll('[data-sec]')].find(s => s.dataset.sec === key)?.querySelector('.sh-h') || null;
        if (h) h.tabIndex = -1;
        return h;
      }
      if (!want.startsWith('field:')) return null;
      const sec = SHOP_INFO.find(s => s.fields.includes(want.slice(6)));
      return (sec && [...body.querySelectorAll('[data-sec]')].find(s => s.dataset.sec === sec.key)?.querySelector('[data-sh]')) || null;
    },
    dispose() {
      if (jumpTimer) { win?.clearTimeout?.(jumpTimer); jumpTimer = 0; }
      host.removeEventListener('click', onClick);
      host.removeEventListener('scroll', onScroll);
      host.removeEventListener('scrollend', onScrollEnd);
      host.replaceChildren();
    },
  };
}

/* 화면 글 검사용(가운뎃점, 줄표, 「Claude Code」) */
export const allShopStrings = () => [...Object.values(SHOP_TEXT), BOT_TEXT.name, ...Object.values(MORE_LINE), ...SHOP_INFO.map(s => s.title), ...SHOP_GROUPS.map(g => g.title)];
