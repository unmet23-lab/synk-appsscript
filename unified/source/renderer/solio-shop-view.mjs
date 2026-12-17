/* 솔리오 「내 가게」 판의 장면과 그리기(2026-12-15, docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 4-2절).
   왼쪽 차례와 오른쪽 요약 한 장이다. 내 가게 정보(정본)에 적힌 글을 네 묶음으로 보이고, 솔리오가 그것으로 모은 자료, 일하는 순서, AI 심사를 잇는다.
   내 가게 정보는 여기서 고치지 않는다. 「고치기」는 내 가게 정보 방의 그 칸을, 나머지는 지금 있는 방과 창을 연다.
   솔리오가 정해진 때에 스스로 하는 일만 그 자리에서 켜고 끄고 바꾼다(구역의 form, solio-bots-model.mjs).
   buildShop은 DOM이 없는 장면이고, createShopView는 그리기와 누름만 맡는다. 화면 글에는 가운뎃점, 줄표를 쓰지 않는다 */
import { CANON_SECTIONS, CANON_STAGES, cleanUi, emptyCanon } from './solio-design-model.mjs';
import { COLLECT_ROWS, collectItems, collectHidden } from './solio-collect-model.mjs';
import { bizplanTodoItems } from './office-bizplan-model.mjs';
import { clockWords } from './solio-today-schedule.mjs';
import { SETUP_LABEL } from './solio-places.mjs';
import { KIND_LABELS } from './solio-ops-panel.mjs';
import { botSection, BOT_TEXT } from './solio-bots-model.mjs';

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
/* 왼쪽 차례의 두 묶음과 아래의 「더 손보기」 */
export const SHOP_GROUPS = Object.freeze([
  Object.freeze({ title: '내 가게 정보', keys: Object.freeze(['work', 'guest', 'price', 'brand']) }),
  Object.freeze({ title: '솔리오가 쓰는 것', keys: Object.freeze(['found', 'bots', 'order', 'review']) }),
]);
export const SHOP_TEXT = Object.freeze({
  l1: '솔리오는 이 정보를 보고', l2: '점검하고 모읍니다.',
  fix: '고치기', write: '적기', open: '열기', look: '보기',
  blank: '아직 적지 않았습니다.', left: '아직 적지 않은 칸',
  found: '모은 자료', order: '일하는 순서', review: 'AI 심사', more: '더 손보기',
  loading: '내 가게 정보를 불러오는 중입니다.', failed: '내 가게 정보를 불러오지 못했습니다.', retry: '다시 불러오기',
  foundOff: '꺼져 있습니다. 켜면 내 가게 정보로 지원사업과 공모전, 경쟁사 소식을 알아서 모읍니다.',
  foundWait: '모은 자료를 읽는 중입니다.', foundFail: '모은 자료를 읽지 못했습니다.', none: '아직 없음', off: '쉬는 중',
  orderNone: '아직 저장한 순서가 없습니다. 문의, 견적, 정산과 주문 자료를 내 순서대로 묶어 둘 수 있습니다.',
  orderFolder: '업무 폴더', orderLinked: '연결됨', orderUnlinked: '아직 연결하지 않음',
  orderWait: '일하는 순서를 읽는 중입니다.', orderFail: '일하는 순서를 읽지 못했습니다.',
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

/* ops: { data: 사업 점검 판, state: 'none' | 'loading' | 'failed' | 'ready' } */
function orderSection(ops) {
  if (!ops || ops.state === 'none') return null;
  const base = { key: 'order', title: SHOP_TEXT.order, rows: [], say: '', act: { label: SHOP_TEXT.open, arg: 'ops', name: `${SHOP_TEXT.order} ${SHOP_TEXT.open}` } };
  if (!isObj(ops.data)) return { ...base, say: ops.state === 'failed' ? SHOP_TEXT.orderFail : SHOP_TEXT.orderWait };
  const recipes = (Array.isArray(ops.data.recipes) ? ops.data.recipes : []).filter(r => isObj(r) && str(r.name).trim()).slice(0, 8);
  const folder = { k: 'folder', label: SHOP_TEXT.orderFolder, text: str(ops.data.source).trim() ? SHOP_TEXT.orderLinked : SHOP_TEXT.orderUnlinked, dim: true };
  return { ...base, say: recipes.length ? '' : SHOP_TEXT.orderNone,
    rows: [...recipes.map((r, i) => ({ k: 'recipe:' + i, label: cleanUi(r.name).slice(0, 40), text: (Array.isArray(r.kinds) ? r.kinds : []).map(k => KIND_LABELS[k]).filter(Boolean).join(', '), dim: true })), folder] };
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

/* 장면. canon: { state: 'loading' | 'failed' | 'ready', snap }, bots: { snap, form }, can: { motif, export } 두 창을 열 수 있나 */
export function buildShop({ canon = null, collect = null, bots = null, ops = null, bizplan = null, can = {}, now = Date.now() } = {}) {
  const head = { l1: SHOP_TEXT.l1, l2: SHOP_TEXT.l2 };
  const doc = canon?.snap?.canon, known = isObj(doc);
  const state = known ? 'ready' : canon?.state === 'failed' ? 'failed' : canon?.state === 'loading' ? 'loading' : 'ready';
  const info = state === 'ready' ? SHOP_INFO.map(s => infoSection(s, known ? doc : {})) : [];
  const secs = [...info, foundSection(collect, now), botSection(bots?.snap, { form: bots?.form, now }), orderSection(ops), reviewSection(bizplan, now)].filter(Boolean);
  const more = ['design-brand', 'design-refs', 'design-mcp', ...['motif', 'export'].filter(k => !!can[k])].map(key => ({ key, label: SETUP_LABEL[key], line: MORE_LINE[key] }));
  const has = new Set(secs.map(s => s.key));
  return {
    visible: true, state, head,
    say: state === 'loading' ? SHOP_TEXT.loading : state === 'failed' ? SHOP_TEXT.failed : '', retry: state === 'failed' ? { label: SHOP_TEXT.retry, arg: 'retry' } : null,
    nav: [...SHOP_GROUPS.map(g => ({ title: g.title, items: g.keys.filter(k => has.has(k)).map(k => ({ key: k, label: secs.find(s => s.key === k).title })) })).filter(g => g.items.length),
      { title: SHOP_TEXT.more, items: [], more: true }].filter(g => g.items.length),
    secs, more: { title: SHOP_TEXT.more, rows: more },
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

/* host: 스크롤하는 방. send(arg, values): 누른 것의 열쇠 하나('field:…', 'collect', 'ops', 'review', 'room:…', 'retry', 'bot:…').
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

  let last = '', current = '', jump = 0, jumpTimer = 0, shown = [];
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
    const box = mk(doc, 'div', 'sh-form');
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
    box.append(grid);
    if (f.table.length) {
      const dl = mk(doc, 'dl', 'sh-dl');
      for (const [k, v] of f.table) { const w = mk(doc, 'div'); w.append(mk(doc, 'dt', '', k), mk(doc, 'dd', '', v)); dl.append(w); }
      box.append(dl);
    }
    const row = mk(doc, 'div', 'sh-btns');
    for (const a of f.acts) { const b = button(a.go ? 'sh-act go' : 'sh-act', a.label, a.arg, `${title} ${a.label}`); b.disabled = f.busy === true; row.append(b); }
    box.append(row);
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
    if (s.act) top.append(button('sh-act', s.act.label, s.act.arg, s.act.name));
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
    if (s.left) {
      const p = mk(doc, 'p', 'sh-left');
      p.append(mk(doc, 'b', '', s.left.label), doc.createTextNode(' ' + s.left.text));
      sec.append(p);
    }
    return sec;
  }
  function mark(key) {
    current = key;
    for (const b of nav.querySelectorAll('button')) {
      if (b.dataset.shNav === key) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
  }
  /* 지금 읽는 차례: 방의 위쪽 3분의 1을 지난 마지막 구역. 끝까지 내렸으면 마지막 차례다 */
  function spy() {
    if (jump && Date.now() < jump) return;
    const secs = [...body.querySelectorAll('[data-sec]')];
    if (!secs.length) return;
    const top = host.getBoundingClientRect().top, line = top + host.clientHeight / 3;
    let key = secs[0].dataset.sec;
    if (host.scrollHeight > host.clientHeight + 4 && host.scrollTop + host.clientHeight >= host.scrollHeight - 4) key = secs.at(-1).dataset.sec;
    else for (const s of secs) if (s.getBoundingClientRect().top <= line) key = s.dataset.sec;
    if (key !== current) mark(key);
  }
  const onClick = e => {
    const n = e.target?.closest?.('[data-sh-nav]');
    if (n && nav.contains(n)) {
      const key = n.dataset.shNav, t = [...body.querySelectorAll('[data-sec]')].find(s => s.dataset.sec === key);
      if (!t) return;
      const wait = reduced() ? 0 : 700;
      jump = wait ? Date.now() + wait : 0;
      mark(key);
      // 움직임이 끝나면 지금 보이는 구역으로 차례를 다시 센다. 그 사이 손으로 옮긴 것도 놓치지 않는다(GPT 판 2 GC6)
      if (wait && win?.setTimeout) { if (jumpTimer) win.clearTimeout(jumpTimer); jumpTimer = win.setTimeout(() => { jumpTimer = 0; jump = 0; spy(); }, wait); }
      try { t.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); } catch { /* 스크롤하지 못하는 판이다 */ }
      return;
    }
    const b = e.target?.closest?.('[data-sh]');
    if (!b || !root.contains(b) || b.disabled) return;
    const typed = fieldsIn(b.closest('.sh-form'));
    if (typed.length) send(b.dataset.sh, Object.fromEntries(typed.map(x => [x.dataset.shField, str(x.value)]))); else send(b.dataset.sh);
  };
  host.addEventListener('click', onClick);
  host.addEventListener('scroll', spy, { passive: true });

  return {
    render(scene) {
      if (!scene?.visible) return;
      const sig = JSON.stringify(scene);
      // 같은 장면이어도 차례는 지금 자리로 다시 센다. 탭을 오가며 방이 숨었다 다시 서면 스크롤이 맨 위로 돌아가기 때문이다(카본 판 2 후속 C3)
      if (sig === last) { if (host.clientHeight > 0) spy(); return; }
      last = sig;
      const a = doc.activeElement, had = a && root.contains(a) ? a.dataset?.sh || (a.dataset?.shNav ? 'nav:' + a.dataset.shNav : a.dataset?.shField ? 'in:' + a.dataset.shField : '') : '';
      // 같은 단추가 두 구역에 설 수 있다(가게 정보가 비었을 때의 「적기」). 초점이 있던 구역을 함께 쥔다
      const hadSec = had && a.closest ? a.closest('[data-sec]')?.dataset.sec || '' : '';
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
      // 구역이 다시 서면(정보가 뒤늦게 읽혀 맨 위에 구역이 더해지는 때) 지금 보이는 구역으로 차례를 다시 센다(GPT 판 2 GC5)
      if (host.clientHeight > 0) spy();
      if (had) {
        const find = node => had.startsWith('in:') ? fieldsIn(node).find(x => x.dataset.shField === had.slice(3)) : [...node.querySelectorAll('button')].find(b => (had.startsWith('nav:') ? b.dataset.shNav === had.slice(4) : b.dataset.sh === had));
        const own = hadSec ? [...body.querySelectorAll('[data-sec]')].find(s => s.dataset.sec === hadSec) : null;
        // 누른 단추가 그 자리에서 다른 단추로 바뀌었으면(켜기가 닫기로) 그 구역의 첫 칸, 없으면 첫 단추로 간다
        const back = (own && (find(own) || fieldsIn(own)[0] || own.querySelector('[data-sh]'))) || find(root);
        // 초점이 그대로 있는 칸은 건드리지 않는다(한글을 적는 중에 조합이 끊기지 않게)
        if (!back || back !== doc.activeElement) { try { (back || say).focus({ preventScroll: true }); } catch { /* 초점을 못 받는 판이다 */ } }
      }
    },
    /* 계정이 바뀌었다: 앞 계정의 글을 지우고 처음 자리로 돌린다 */
    clear() {
      last = ''; current = ''; jump = 0; shown = [];
      if (jumpTimer) { win?.clearTimeout?.(jumpTimer); jumpTimer = 0; }
      nav.replaceChildren();
      body.replaceChildren();
      host.scrollTop = 0;
    },
    /* 여기서 연 방에서 돌아왔을 때의 초점: 눌렀던 단추. 「고치기」는 열었던 칸이 채워져 열쇠가 바뀌었을 수 있어 같은 묶음의 단추를 찾는다 */
    target(arg) {
      const want = str(arg), b = [...root.querySelectorAll('[data-sh]')].find(x => x.dataset.sh === want) || null;
      if (b || !want.startsWith('field:')) return b;
      const sec = SHOP_INFO.find(s => s.fields.includes(want.slice(6)));
      return (sec && [...body.querySelectorAll('[data-sec]')].find(s => s.dataset.sec === sec.key)?.querySelector('[data-sh]')) || null;
    },
    dispose() {
      if (jumpTimer) { win?.clearTimeout?.(jumpTimer); jumpTimer = 0; }
      host.removeEventListener('click', onClick);
      host.removeEventListener('scroll', spy);
      host.replaceChildren();
    },
  };
}

/* 화면 글 검사용(가운뎃점, 줄표, 「Claude Code」) */
export const allShopStrings = () => [...Object.values(SHOP_TEXT), BOT_TEXT.name, ...Object.values(MORE_LINE), ...SHOP_INFO.map(s => s.title), ...SHOP_GROUPS.map(g => g.title)];
