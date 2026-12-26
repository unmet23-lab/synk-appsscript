/* 솔리오 「가게 업무」 방(2026-12-22, docs/_ops/NEXT/솔리오_정리_20261222/설계.md).
   「사업 점검」 창과 그 안의 「주문과 업무」 창, 창마다 따로 있던 메뉴 열둘을 방 하나와 탭 넷(주문, 돈, 자주 하는 일, 자료)으로 합쳤다.
   짜임은 어느 탭이나 같다. 왼쪽 목록에서 고르면 오른쪽에 자세히가 서고, 지금 누를 단추 하나만 노랗다.
   탭마다의 그림과 일은 solio-work-{orders,quote,money,routine,data}.mjs에 있고, 여기는 고른 줄, 적던 글, 단축키, 메뉴, 되돌리기, 알림을 맡는다 */
import { h, T, btn, icon, patch, para, draftBox, actOf, rowsIn, roving, createWorkLine } from './solio-work-kit.mjs';
import { TABS, readWork, tabCounts } from './solio-work-model.mjs';
import { ordersActs, ordersDetail, ordersField, ordersFile, ordersFirst, ordersHas, ordersList, ordersMenu } from './solio-work-orders.mjs';
import { QUOTE_SOURCE, quoteImage, leaveShop } from './solio-work-quote.mjs';
import { moneyActs, moneyDetail, moneyField, moneyFirst, moneyHas, moneyList } from './solio-work-money.mjs';
import { routineActs, routineDetail, routineField, routineFirst, routineHas, routineList } from './solio-work-routine.mjs';
import { dataActs, dataDetail, dataField, dataFile, dataFirst, dataHas, dataList } from './solio-work-data.mjs';

const VIEWS = Object.freeze({
  orders: { list: ordersList, detail: ordersDetail, first: ordersFirst, has: ordersHas, field: ordersField, menu: ordersMenu },
  money: { list: moneyList, detail: moneyDetail, first: moneyFirst, has: moneyHas, field: moneyField },
  routine: { list: routineList, detail: routineDetail, first: routineFirst, has: routineHas, field: routineField },
  data: { list: dataList, detail: dataDetail, first: dataFirst, has: dataHas, field: dataField },
});
const ACTS = Object.freeze({ ...ordersActs, ...moneyActs, ...routineActs, ...dataActs });
const NARROW = 900, TOAST_MS = 9000, ACCEPT = { quote: 'image/png,image/jpeg', prices: 'image/png,image/jpeg', phone: '.json,application/json' };
const start = () => ({ tab: 'orders', sel: { orders: '', money: '', routine: '', data: '' }, q: '', filter: '', past: false, kind: '', panel: null, sure: '', copied: '', made: '', open: false, hand: null, note: null, toast: null, menu: null, work: 0, error: '', want: '', file: 'quote' });
const inText = el => !!el && (/^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === 'INPUT' && !['checkbox', 'button', 'file'].includes(el.type)) || el.isContentEditable === true);

export function createWorkRoom(host, { api, onAction = () => {}, doc = host.ownerDocument, now = () => Date.now(), copy = null } = {}) {
  const win = doc.defaultView, root = doc.createElement('div');
  root.className = 'wk';
  root.dataset.work = '';
  host.append(root);
  let s = start(), forms = Object.create(null), w = readWork(null), lastModel = null, account = null, told = '', shown = false, seq = null, dead = false, narrow = false, opening = false, empty = false, toastTimer = 0;
  const timers = new Map(), photos = new Set(), typed = new WeakSet();
  const line = createWorkLine({ api, onChange, onGone: () => { clear(); onAction('work', { act: 'gone' }); } });

  /* ── 탭 파일이 쓰는 손잡이 ── */
  const c = {
    get s() { return s; }, get forms() { return forms; }, get w() { return w; }, get data() { return line.data; }, get sel() { return s.sel[s.tab]; }, get narrow() { return narrow; }, get shown() { return shown; },
    get panel() { return s.panel?.at === here() ? s.panel.name : ''; }, here: () => here(),
    now, draw, say, toast, run, quiet, copy: copyText, later, focusField, focusPanel, showPanel, dropPhoto,
    studio: (cmd, value, o) => line.studio(cmd, value, o), daily: (section, input, o) => line.studio('daily', { section, input }, o), ops: (action, extra, o) => line.ops(action, extra, o), reload: () => line.reload(), pair: value => line.pair(value),
    form: (name, init) => (forms[name] ??= init ? init() : {}),
    // 손으로 적은 것이 없는 칸이면 버린다. 다시 열 때 그사이 바뀐 받은 돈과 날짜로 새로 채워진다
    renew: name => { if (!c.typed(name)) c.drop(name); },
    typed: name => !!forms[name] && typed.has(forms[name]),
    drop: name => { if (forms[name]?.photo) dropPhoto(forms[name]); delete forms[name]; },
    photo: file => { const url = win.URL.createObjectURL(file); photos.add(url); return url; },
    base64: file => new Promise((ok, no) => { const r = new win.FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(Error('그림을 읽지 못했습니다. 다시 골라 주세요.')); r.readAsDataURL(file); }),
    tab: name => { if (s.tab !== name) { s.tab = name; s.panel = s.menu = null; s.sure = ''; s.open = false; ensure(); } },
    pick: key => { s.sel[s.tab] = key; s.panel = s.menu = null; s.sure = ''; s.open = true; draw(); if (narrow) focusHead(); else reveal(); },
    open: name => { const had = !!s.panel; s.panel = name ? { at: here(), name } : null; s.sure = ''; draw(); if (name) focusPanel(name); else if (had) backToHead(); },
    follow: () => { if (!rowKeys().includes(rowKey())) { const next = view().first(c); if (next && next !== s.sel[s.tab]) { s.sel[s.tab] = next; s.panel = null; s.sure = ''; } } draw(); },
    menu: (items, e) => openMenu(items, e),
  };
  const view = () => VIEWS[s.tab], here = () => `${s.tab}/${s.sel[s.tab]}`;

  function dropPhoto(f) { if (f?.photo) { win.URL.revokeObjectURL?.(f.photo); photos.delete(f.photo); f.photo = ''; } }
  function later(key, ms, fn) { win.clearTimeout(timers.get(key)); timers.delete(key); if (!ms) { void fn(); return; } timers.set(key, win.setTimeout(() => { timers.delete(key); if (!dead) void fn(); }, ms)); }
  function say(text, tone = '') { s.note = text ? { text, tone } : null; draw(); }
  function toast(text, undo = '') {
    win.clearTimeout(toastTimer);
    s.toast = text ? { text, undo } : null;
    if (text) toastTimer = win.setTimeout(() => { if (!dead) { s.toast = null; draw(); } }, TOAST_MS);
    draw();
  }
  /* 저장하는 일은 한 번에 하나씩. 바로 앞에 적은 일을 되돌릴 수 있으면 알림에 「되돌리기」가 함께 선다 */
  async function run(fn, ok = '') {
    if (s.work) return false;
    const was = w.undo?.token, mine = s;
    mine.work++;
    s.note = null;
    s.menu = null;
    draw();
    try {
      await fn();
      if (dead || mine !== s) return false;
      const undo = w.undo && w.undo.token !== was ? w.undo.token : '';
      if (ok) toast(ok, undo);
      return true;
    } catch (e) {
      if (!dead && mine === s) fail(e);
      return false;
    } finally {
      mine.work--;
      if (!dead && mine === s) draw();
    }
  }
  function fail(e) {
    if (e.code === 'LATE' || !e.message) return;
    if (e.code === 'CANCELLED') say('취소했습니다.'); else say(e.message, 'bad');
  }
  /* 체크처럼 바로 켜지는 일. 여러 개를 잇달아 눌러도 차례대로 보낸다 */
  async function quiet(fn, done) { const mine = s; try { await fn(); } catch (e) { if (!dead && mine === s) fail(e); } finally { if (!dead && mine === s) { done?.(); draw(); } } }
  /* 복사가 막히면 복사하려던 글 전체를 그 자리에 보이고 미리 골라 둔다. 견적 글은 손님이 답할 주소까지 들어 있어야 쓸 수 있다.
     still(w)은 그 글이 아직 맞는지다. 그사이 금액이나 조건이 바뀌면 낡은 글을 거둔다. at은 누르신 자리다(글에 넣을 주소를 받아 온 뒤에 복사하면 누르실 때의 자리를 준다).
     기다리는 사이 다른 주문을 여셨거나 그 글이 달라졌으면 지금 보시는 일의 것이 아니다. 복사하기 전이면 멈추고, 복사가 됐든 막혔든 다시 복사해 달라고 한다 */
  async function copyText(text, still = null, at = here()) {
    const mine = s, moved = () => at !== here() || !!still && !still(w), stale = () => { say('그사이 화면이 바뀌었습니다. 보낼 글을 다시 복사해 주세요.', 'bad'); return false; };
    s.note = null;
    if (moved()) return stale();
    let ok = false;
    try { ok = copy ? await copy(text) !== false : (await win.navigator.clipboard.writeText(text), true); } catch { ok = false; }
    if (dead || mine !== s) return false;
    if (moved()) return stale();
    s.hand = ok ? null : { at, text, still };
    draw();
    if (ok) return true;
    const box = root.querySelector('[data-hand] [data-draft]');
    box?.scrollIntoView?.({ block: 'nearest' });
    try { const range = doc.createRange(), pick = win.getSelection(); range.selectNodeContents(box); pick.removeAllRanges(); pick.addRange(range); } catch {}
    return false;
  }

  /* ── 자료 ── */
  function onChange({ model, data }) {
    if (dead) return;
    if (model !== lastModel) {
      // 업무 폴더가 바뀌면 앞 폴더의 값으로 적던 칸은 맞지 않는다. 새로 받은 문의만 남긴다
      if (lastModel && model && model.shop !== lastModel.shop) {
        // 직접 받은 문의만 남긴다. 보관함에서 가져온 단가와 손님 표시는 앞 가게의 자료다.
        for (const k of Object.keys(forms)) {
          if (k !== 'q:new' || forms[k].past) c.drop(k);
          else leaveShop(forms[k]);
        }
        s.panel = s.hand = null; s.sure = '';
      }
      lastModel = model;
      w = readWork(model);
      if (s.hand?.still && !s.hand.still(w)) s.hand = null;
    }
    if (w.ready) s.error = '';
    const came = ensure();
    draw();
    if (came) { reveal(); if (!inText(doc.activeElement)) entry()?.focus?.(); }
    // 오늘 목록과 사무실의 수도 함께 바뀌게 알린다. 자료가 정말 달라졌을 때만 말한다. 저장을 누르고 바로 방을 나가도 알린다
    if (data && data.revision !== told) { told = data.revision; onAction('work', { act: 'data', data, account }); }
  }
  /* 고른 줄이 사라졌으면(취소, 삭제, 달 바꾸기) 그 탭의 첫 줄로 간다. 밖에서 보자고 한 줄(want)은 방을 떠난 사이에 생겼을 수 있어, 다 읽을 때까지 다른 주문을 대신 보이지 않는다 */
  function ensure() {
    const v = view(), key = s.sel[s.tab], want = s.want === here();
    if (!w.ready || (want && opening && !v.has(c, key))) return false;
    if (want) s.want = '';
    if (key && v.has(c, key)) return want;
    s.sel[s.tab] = v.first(c);
    s.panel = null;
    s.sure = '';
    if (want) s.note ??= { text: '누르신 일은 이제 목록에 없습니다. 지금 있는 일을 보여 드립니다.', tone: '' };
    return false;
  }
  /* again: 「다시 불러오기」를 눌렀다. 누른 단추가 사라지므로 초점을 제목 자리로 옮긴다 */
  function load(again = false) {
    if (opening || dead) return;
    const mine = s;
    opening = true;
    s.error = '';
    line.open().catch(e => { if (!dead && mine === s && e.code !== 'LATE') { if (w.ready) fail(e); else s.error = e.message || '가게 업무를 불러오지 못했습니다.'; } }).finally(() => { if (dead || mine !== s) return; opening = false; ensure(); draw(); });
    draw();
    if (again) keepFocus();
  }
  function go(target) {
    if (!target) return;
    if (target.tab && VIEWS[target.tab]) s.tab = target.tab;
    s.panel = s.menu = null;
    s.sure = '';
    if (target.id !== undefined) { s.sel[s.tab] = String(target.id); s.open = !!target.id; if (s.tab === 'orders') { s.q = ''; s.filter = target.filter || ''; } if (s.tab === 'data') s.kind = ''; } else s.open = false;
    s.want = target.id ? here() : '';
    s.fresh = target.id === 'new';
    ensure();
    draw();
    if (target.id) reveal();
    entry()?.focus?.();
  }
  /* 밖에서 「새 견적」을 바로 열었으면 문의 칸에 커서를 둔다. 들어오자마자 붙여 넣을 수 있다 */
  const entry = () => (s.fresh && here() === 'orders/new' ? fieldOf('q:new|text') : null);

  /* ── 그리기 ── */
  const tabId = name => `wk-t-${name}`;
  /* 적던 칸이 화면에서 빠지면 브라우저가 떼어 내기 직전에 「칸을 벗어났다」고 알려 온다. 그리는 중에는 또 그리지 않고, 다 그린 뒤에 한 번 더 그린다 */
  let drawing = false, again = false, seen = { at: '', step: '' };
  function draw(still = false) {
    if (dead) return;
    if (drawing) { again = true; return; }
    drawing = true;
    // 제목이나 목록의 줄에 둔 초점은 그 마디가 새로 그려져도 따라간다. 불러오는 동안의 글이 주문으로 바뀌거나, 새로 읽은 줄이 다른 묶음으로 옮겨 갈 때도 그렇다
    const on = root.contains(doc.activeElement) ? doc.activeElement : null, head = !!on?.hasAttribute?.('data-head'), row = on?.dataset?.row;
    try { paint(); } finally { drawing = false; }
    if (on && !root.contains(doc.activeElement)) { if (head) focusHead(); else if (row !== undefined) focusRow(row); }
    if (still !== true) toHead();
    if (again) { again = false; draw(); }
  }
  /* 같은 주문의 단계가 바뀌면 달라진 머리부터 보인다. 무엇을 적는 동안에는 그 자리를 지키고, 적던 칸이 닫힌 뒤에 올린다 */
  function toHead() {
    const box = root.querySelector('.wk-detail'), step = box?.querySelector('.wk-kk')?.textContent || '', at = here(), same = seen.at === at, on = doc.activeElement;
    if (same && on?.matches?.('input,select,textarea') && box.contains(on)) return;
    if (same && seen.step && step !== seen.step) box.scrollTop = 0;
    seen = { at, step };
  }
  let lastQuote = '';
  function paint() {
    // 견적을 떠난 사이에 자리가 찼거나 가격표가 바뀔 수 있다. 입력값은 지키고 이전 제안만 닫는다.
    const quote = shown && s.tab === 'orders' && (!narrow || s.open) ? 'q:' + c.sel : '';
    if (lastQuote && quote !== lastQuote && forms[lastQuote]) forms[lastQuote].ask = forms[lastQuote].slots = null;
    lastQuote = quote;
    const v = view(), counts = tabCounts(w, line.data), key = c.sel, ready = w.ready && s.want !== here(), detail = ready ? v.detail(c) : null, idle = '이 PC에만 저장합니다. 손님께 저절로 보내지 않습니다.', source = line.data?.source;
    root.dataset.tab = s.tab;
    root.dataset.open = s.open ? '1' : '0';
    if (s.work) root.setAttribute('aria-busy', 'true'); else root.removeAttribute('aria-busy');
    patch(doc, root, [
      h('header', { key: 'top', cls: 'top' },
        h('div', { cls: 'tabs', role: 'tablist', 'aria-label': '가게 업무' }, TABS.map(([id, name]) => h('button', { type: 'button', key: id, id: tabId(id), role: 'tab', cls: s.tab === id ? 'on' : '', act: { do: 'tab', tab: id }, 'aria-selected': String(s.tab === id), 'aria-controls': 'wk-list', tabindex: s.tab === id ? '0' : '-1' }, name, counts[id] ? h('b', { cls: 'nm' }, String(counts[id])) : null))),
        s.tab === 'orders' ? h('label', { key: 'find', cls: 'find' }, h('input', { type: 'search', 'data-f': 's|q', value: s.q, placeholder: '주문 찾기', 'aria-label': '주문 찾기', 'aria-keyshortcuts': '/', autocomplete: 'off', spellcheck: 'false' }), h('kbd', { 'aria-hidden': 'true' }, '/')) : null,
        btn('새 견적', { do: 'newQuote' }, { icon: 'plus', key: 'new', cls: 'new' })),
      h('div', { key: `l:${s.tab}`, cls: 'list', id: 'wk-list', role: 'tabpanel', 'aria-labelledby': tabId(s.tab) }, w.ready ? roving(v.list(c)) : null),
      h('div', { key: `d:${s.tab}/${key}`, cls: 'detail', role: 'region', 'aria-label': '자세히' },
        h('div', { key: 'in', cls: 'in' }, narrow ? h('button', { type: 'button', key: 'back', cls: 'b tx back', act: { do: 'back' } }, icon('back'), '목록') : null,
          s.hand?.at === here() ? h('section', { key: 'hand', cls: 'pan hand', 'data-hand': '' }, para('복사하지 못했습니다. 아래 글을 골라 직접 복사해 주세요.'), draftBox({ label: '복사할 글', text: s.hand.text }), h('div', { cls: 'do' }, btn('닫기', { do: 'closeHand' }, { text: true }))) : null,
          ready ? detail || h('p', { key: 'pick', cls: 'none' }, '왼쪽에서 골라 주세요.') : s.error ? [h('header', { key: 'head', cls: 'hd' }, h('h2', { tabindex: '-1', 'data-head': '' }, '가게 업무를 불러오지 못했습니다'), h('p', { cls: 'ld' }, s.error)), h('div', { key: 'do', cls: 'do' }, btn('다시 불러오기', { do: 'retry' }, { go: true }))] : h('p', { key: 'wait', cls: 'none', tabindex: '-1', 'data-head': '' }, '불러오고 있습니다.'))),
      h('footer', { key: 'foot', cls: 'foot' }, h('span', { key: 'say', cls: `say${s.note?.tone === 'bad' ? ' bad' : ''}`, role: 'status', 'aria-live': 'polite' }, T(s.note?.text || (s.work ? '저장하고 있습니다.' : idle))),
        w.ready ? h('button', { type: 'button', key: 'src', cls: 'src', act: { do: 'to', tab: 'data', id: 'folder' } }, source ? `업무 폴더 ${source}` : '업무 폴더 연결 안 함') : null),
      s.menu ? h('div', { key: 'menu', cls: 'menu', role: 'menu', style: { left: `${s.menu.x}px`, top: `${s.menu.y}px` } }, s.menu.items.map((m, i) => h('button', { type: 'button', key: `${i}:${m.label}`, role: 'menuitem', tabindex: '-1', cls: [m.bad && 'bad', m.cut && 'cut'].filter(Boolean).join(' '), act: { do: 'menuPick', i } }, m.label))) : null,
      s.toast ? h('div', { key: 'toast', cls: 'toast', role: 'status' }, h('span', null, T(s.toast.text)), s.toast.undo && s.toast.undo === w.undo?.token ? h('button', { type: 'button', key: 'undo', act: { do: 'undo', token: s.toast.undo } }, '되돌리기') : null) : null,
      h('input', { type: 'file', key: 'file', cls: 'file', 'data-file': s.file, accept: ACCEPT[s.file], tabindex: '-1', 'aria-hidden': 'true' }),
    ]);
    toItem();
  }
  /* 새 견적의 긴 가격표는 지금 품목이 적힌 줄부터 보인다. 손으로 굴린 자리는 품목이 바뀔 때까지 그대로 둔다 */
  let paperAt = '';
  function toItem() {
    const box = root.querySelector('.wk-paper .wk-txt'), at = box?.querySelector('b'), k = box ? `${c.sel}|${at?.textContent || ''}|${box.textContent.length}` : '';
    if (k !== paperAt && box) box.scrollTop = at ? at.offsetTop - box.offsetTop - 25 : 0;
    paperAt = k;
  }
  /* 단추가 다른 단추로 바뀌어 초점이 빠졌으면 자세히의 제목으로 옮겨, 무엇이 달라졌는지부터 읽게 한다 */
  function keepFocus() { const on = doc.activeElement; if (shown && (!on || on === doc.body || !on.isConnected)) focusHead(); }
  const focusHead = () => root.querySelector('[data-head]')?.focus?.({ preventScroll: true });
  /* 칸을 열 때 내려간 화면은 칸이 닫히면 그 주문의 머리로 돌아온다 */
  function backToHead() { const box = root.querySelector('.wk-detail'), head = box?.querySelector('.wk-hd'); if (head && head.getBoundingClientRect().top < box.getBoundingClientRect().top) box.scrollTop = 0; }
  const fieldOf = at => [...root.querySelectorAll('[data-f]')].find(x => x.dataset.f === at);
  function focusField(at) { fieldOf(at)?.focus?.(); }
  /* 한 화면에 칸이 둘 넘게 설 수 있다. 연 칸의 이름을 받아 그 칸으로 간다 */
  const panelOf = name => (name && root.querySelector(`[data-pan="${name}"]`)) || root.querySelector('[data-pan]');
  function showPanel(name) { panelOf(name)?.scrollIntoView?.({ block: 'nearest' }); }
  // 칸부터 보이게 하고 초점을 준다. 초점을 먼저 주면 노란 단추가 가운데로 오면서, 긴 칸의 첫 줄(무엇을 여쭙는지)이 위로 가려진다
  function focusPanel(name) { const box = panelOf(name); showPanel(name); (box?.querySelector('input,select,textarea') || box?.querySelector('.wk-go') || box?.querySelector('button'))?.focus?.(); }
  const rowEls = () => [...root.querySelectorAll('[data-row]')];
  /* 조건을 바꾸거나 같은 조건으로 새로 적는 중이면 왼쪽에서는 그 주문의 줄이다 */
  const rowKey = () => c.sel.replace(QUOTE_SOURCE, '');
  /* 그 줄이 목록에서 사라졌으면 지금 고른 줄, 그것도 없으면 첫 줄로 간다 */
  const focusRow = key => { const all = rowEls(), at = k => all.find(x => x.dataset.row === k); (at(key) || at(rowKey()) || all[0])?.focus?.({ preventScroll: true }); };
  const rowKeys = () => (w.ready ? rowsIn(view().list(c)).map(n => n.props['data-row']) : []);
  function reveal() { rowEls().find(x => x.dataset.row === rowKey())?.scrollIntoView?.({ block: 'nearest' }); }

  /* ── 누르기 ── */
  const ROOM = {
    select: a => { c.pick(a.id); },
    pickRow: a => c.pick(a.id),
    tab: a => { c.tab(a.tab); draw(); },
    to: a => { c.tab(a.tab); c.pick(a.id); if (a.open) c.open(a.open); },
    panel: a => c.open(c.panel === a.name ? '' : a.name),
    closePanel: () => { c.open(''); focusHead(); },
    closeHand: () => { s.hand = null; draw(); focusHead(); },
    sure: a => { s.sure = a.id; draw(); },
    copyText: async a => { if (await copyText(a.text)) toast(a.ok || '복사했습니다.'); },
    pickFile: a => { s.file = a.for; draw(); root.querySelector('[data-file]')?.click(); },
    undo: a => undo(a.token),
    estimate: async () => { if (await onAction('work', { act: 'estimate' }) !== true) say('견적 비서를 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.', 'bad'); },
    // 「목록」은 열린 칸이 있어도 바로 목록으로 간다. 적던 값은 남는다
    back: () => { s.menu = s.panel = null; s.sure = ''; back(); },
    retry: () => load(true),
    menuPick: (a, e) => { const m = s.menu?.items[a.i]; closeMenu(); if (m) return act(m.act, e); },
  };
  const act = (a, e) => (ROOM[a.do] ? ROOM[a.do](a, e) : ACTS[a.do]?.(c, a, e));
  async function undo(token) {
    const id = w.undo?.id;
    if (!token || token !== w.undo?.token) return;
    s.toast = null;
    if (await run(() => c.daily('ledger', { op: 'undo', token }), '되돌렸습니다.') && id && s.tab === 'orders' && w.rows.some(r => r.id === id)) c.pick(id);
  }
  /* 같은 자리를 이어 누르신 둘째 누름이 그사이 바뀐 단추에 닿으면 받지 않는다. 「글 복사」를 두 번 누르신 손이 그 자리에 선 「보냈어요」까지 적는다. 이름이 그대로인 단추(달 넘기기)는 이어 눌러도 된다 */
  let pressed = '';
  function onClick(e) {
    for (let n = e.target; n && n !== root; n = n.parentNode) {
      const a = actOf(n);
      if (!a) continue;
      if (n.getAttribute('aria-disabled') === 'true' || n.disabled) return;
      const name = n.getAttribute('aria-label') || n.textContent;
      if (e.detail > 1 && name !== pressed) return;
      pressed = name;
      const rowClick = a.do === 'select';
      Promise.resolve(act(a, e)).then(() => { if (!rowClick) keepFocus(); }).catch(fail);
      if (!rowClick) keepFocus();
      return;
    }
    if (s.menu) closeMenu();
  }
  /* 금액 칸을 벗어나면 쉼표를 넣어 다시 보인다 */
  const onLeave = e => { if (e.target?.dataset?.n) draw(true); };
  function onInput(e) {
    const el = e.target, at = el?.dataset?.f;
    if (!at) return;
    const cut = at.lastIndexOf('|'), form = at.slice(0, cut), name = at.slice(cut + 1), value = el.type === 'checkbox' ? el.checked : el.value;
    // 좁은 화면에서 찾기를 적으면 자세히 대신 찾은 주문의 목록을 보인다
    if (form === 's') { s[name] = value; if (narrow) s.open = false; c.follow(); return; }
    const f = c.form(form);
    f[name] = value;
    typed.add(f);
    s.note = null;
    view().field?.(c, form, name, value, e.inputType === 'insertFromPaste');
    draw();
  }
  async function onFile(e) {
    const el = e.target, kind = el?.dataset?.file, file = el?.files?.[0];
    if (!kind || !file) return;
    el.value = '';
    if (kind === 'quote') await quoteImage(c, `q:${c.sel}`, file);
    else if (!(await ordersFile(c, kind, file))) await dataFile(c, kind, file);
  }
  /* 캡처 그림은 견적을 적는 화면 어디에서 붙여 넣어도 문의 칸으로 간다 */
  function onPaste(e) {
    if (!usable() || !within() || (narrow && !s.open) || s.tab !== 'orders' || !forms[`q:${c.sel}`]) return;
    const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
    if (file) { e.preventDefault(); void quoteImage(c, `q:${c.sel}`, file); }
  }

  /* ── 메뉴 ── */
  /* 메뉴를 연 단추(by)를 다시 누르면 닫힌다. 자판으로 열면 닫을 때 누르기 전의 자리로 돌아간다 */
  let menuFrom = null;
  function openMenu(items, e, from = null) {
    if (!items.length) return;
    const box = root.getBoundingClientRect(), by = e?.target?.closest?.('button'), el = by || root.querySelector(narrow && s.open ? '[data-head]' : '[data-row][aria-current]'), at = el?.getBoundingClientRect() || box, point = e?.type === 'contextmenu' && (e.clientX || e.clientY);
    if (by && by === s.menu?.by && !point) { closeMenu(true); return; }
    menuFrom = from || el || null;
    s.menu = { items, by, x: Math.round((point ? e.clientX : at.left) - box.left), y: Math.round((point ? e.clientY : at.bottom + 4) - box.top) };
    draw();
    const m = root.querySelector('.wk-menu'), r = m.getBoundingClientRect(), x = Math.max(8, Math.min(s.menu.x, box.width - r.width - 8)), y = Math.max(8, Math.min(s.menu.y, box.height - r.height - 8));
    if (box.width && (x !== s.menu.x || y !== s.menu.y)) { s.menu = { ...s.menu, x, y }; draw(); }
    m.querySelector('button')?.focus({ preventScroll: true });
  }
  function closeMenu(back = false) { if (!s.menu) return; s.menu = null; draw(); if (back && menuFrom?.isConnected) menuFrom.focus({ preventScroll: true }); menuFrom = null; }
  function onContext(e) {
    let row = e.target;
    while (row && row !== root && row.dataset?.row === undefined) row = row.parentNode;
    if (!row || row === root || !view().menu) return;
    const key = row.dataset.row, items = view().menu(c, key);
    e.preventDefault();
    if (key !== c.sel && !narrow) c.pick(key);
    openMenu(items, e);
  }
  function onDown(e) { if (s.menu && !s.menu.by?.contains(e.target) && !root.querySelector('.wk-menu')?.contains(e.target)) closeMenu(); }

  /* ── 단축키 ── */
  // 앱의 찾기 창은 닫혀 있어도 문서에 남아 있다. 숨은 틀 안에 있는 것은 떠 있는 창으로 치지 않는다
  const modalUp = () => [...doc.querySelectorAll('dialog[open],[aria-modal="true"]')].some(d => !d.closest('[hidden],[inert]') && (d.checkVisibility?.() ?? true));
  const within = (on = doc.activeElement) => !on || on === doc.body || host.contains(on);
  const usable = () => !dead && shown && root.isConnected && !host.hidden && !host.closest('[hidden],[inert]') && !modalUp();
  function move(step, end = false) {
    const keys = rowKeys(), i = keys.indexOf(rowKey()), next = keys[end ? (step < 0 ? 0 : keys.length - 1) : i < 0 ? 0 : Math.max(0, Math.min(keys.length - 1, i + step))];
    if (!next) return;
    if (next !== c.sel) { s.sel[s.tab] = next; s.panel = null; s.sure = ''; draw(); }
    const el = rowEls().find(x => x.dataset.row === next);
    el?.focus?.({ preventScroll: true });
    el?.scrollIntoView?.({ block: 'nearest' });
  }
  function onKey(e) {
    if (e.defaultPrevented || e.isComposing || !usable()) return;
    const on = doc.activeElement, mine = within(), text = inText(on), stop = () => { e.preventDefault(); e.stopPropagation(); }, k = e.key;
    if (!mine) return;
    if (e.repeat && (k === 'Enter' || k === ' ') && on?.tagName === 'BUTTON') { stop(); return; }
    // 저장하거나 닫고 되돌리는 키는 길게 눌러도 한 번만 듣는다
    if (e.repeat && (k === 'Escape' || (e.ctrlKey || e.metaKey) && (k === 'Enter' || !text && k.toLowerCase() === 'z') || !text && !e.ctrlKey && !e.metaKey && !e.altKey && (k === 'n' || k === 'N' || k === 'ㅜ'))) { stop(); return; }
    if (s.menu) {
      const items = [...root.querySelectorAll('.wk-menu button')], i = items.indexOf(on);
      if (k === 'Escape' || k === 'Tab') { stop(); closeMenu(true); } else if (k === 'ArrowDown' || k === 'ArrowUp') { stop(); items[(i + (k === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); } else if (k === 'Home' || k === 'End') { stop(); items.at(k === 'Home' ? 0 : -1)?.focus(); }
      return;
    }
    if (k === 'Escape') { if (on?.type === 'search' && s.q) { stop(); s.q = ''; c.follow(); } else if (back()) stop(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      if (k === 'Enter') { const go = narrow && !s.open ? null : root.querySelector('.wk-detail .wk-go'); if (go && go.getAttribute('aria-disabled') !== 'true') { stop(); go.click(); } } else if (k.toLowerCase() === 'z' && !text && w.undo) { stop(); void undo(w.undo.token); }
      return;
    }
    if (e.altKey) return;
    if (k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) { const items = !text && view().menu?.(c, c.sel); if (items?.length) { stop(); openMenu(items, null, on && root.contains(on) ? on : null); } return; }
    if (on?.getAttribute?.('role') === 'tab' && (k === 'ArrowLeft' || k === 'ArrowRight')) { stop(); const i = TABS.findIndex(([id]) => id === s.tab), [id] = TABS[(i + (k === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length]; c.tab(id); draw(); doc.getElementById(tabId(id))?.focus(); return; }
    if (text) return;
    if (k === '/' && s.tab === 'orders') { stop(); focusField('s|q'); return; }
    if ((k === 'n' || k === 'N' || k === 'ㅜ') && !e.shiftKey) { stop(); ACTS.newQuote(c); return; }
    if (narrow && s.open) return;
    if (k === 'ArrowDown' || k === 'j' || k === 'ㅓ') { stop(); move(1); } else if (k === 'ArrowUp' || k === 'k' || k === 'ㅏ') { stop(); move(-1); } else if ((k === 'Home' || k === 'End') && on?.dataset?.row !== undefined) { stop(); move(k === 'Home' ? -1 : 1, true); }
  }
  /* 한 걸음 뒤로: 되묻는 자리, 열린 칸, 좁은 화면의 자세히 차례로 닫는다. 닫을 것이 없으면 false다. 방을 나가는 길은 머리 아래의 「‹ 내 가게」다 */
  function back() {
    if (s.menu) { closeMenu(true); return true; }
    if (s.sure) { s.sure = ''; draw(); keepFocus(); return true; }
    if (c.panel) { c.open(''); focusHead(); return true; }
    if (narrow && s.open) { s.open = false; draw(); focusRow(rowKey()); reveal(); return true; }
    return false;
  }
  function fit() { const width = root.clientWidth, next = width > 0 && width < NARROW; if (next !== narrow) { narrow = next; if (next) root.dataset.narrow = '1'; else delete root.dataset.narrow; draw(); } }

  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onFile);
  root.addEventListener('contextmenu', onContext);
  root.addEventListener('focusout', onLeave);
  doc.addEventListener('keydown', onKey);
  doc.addEventListener('paste', onPaste);
  doc.addEventListener('pointerdown', onDown, true);
  const watch = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(fit) : null;
  watch?.observe(root);

  function clear() {
    for (const t of timers.values()) win.clearTimeout(t);
    timers.clear();
    win.clearTimeout(toastTimer);
    for (const url of photos) win.URL.revokeObjectURL?.(url);
    photos.clear();
    line.reset();
    s = start();
    forms = Object.create(null);
    lastModel = null;
    w = readWork(null);
    seq = null;
    told = '';
    opening = false;
    empty = true;
    draw();
  }
  return {
    root,
    /* 장면이 그려질 때마다 불린다. 처음 열 때와 다시 들어올 때, 밖에서 자료가 바뀌었을 때만 새로 읽는다 */
    show({ account: who = null, target = null, data = null } = {}) {
      if (dead) return;
      if (who !== account) { account = who; clear(); }
      // 열린 채 비워졌으면(계정이 바뀌면) 처음 연 것처럼 다시 읽는다. 로그인이 없는 동안에는 읽지 않고 기다린다
      const enter = !shown || (empty && account !== null);
      shown = true;
      if (enter) { empty = false; line.seed(data); fit(); load(); } else if (data?.revision && line.data && data.revision !== line.data.revision && !line.busy && !opening) load();
      if (target && target.seq !== seq) { seq = target.seq; go(target); }
    },
    hide() { if (shown) { shown = false; s.menu = null; s.toast = null; s.note = null; draw(); } },
    clear, back, entry,
    title: () => TABS.find(([id]) => id === s.tab)[1],
    dispose() {
      if (dead) return;
      clear();
      dead = true;
      root.removeEventListener('click', onClick);
      root.removeEventListener('input', onInput);
      root.removeEventListener('change', onFile);
      root.removeEventListener('contextmenu', onContext);
      root.removeEventListener('focusout', onLeave);
      doc.removeEventListener('keydown', onKey);
      doc.removeEventListener('paste', onPaste);
      doc.removeEventListener('pointerdown', onDown, true);
      watch?.disconnect();
      root.remove();
    },
  };
}
