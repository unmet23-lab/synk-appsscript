/* 솔리오 「SYNK 서재」 창(장면은 solio-books.mjs, 겉은 solio-books.css).
   순흑 무대 위 옵시디언 카드 한 장(<dialog>)이다. 왼쪽은 산호색 책, 오른쪽은 서재 · 결제 폼 · 서재 연결 · 영수증 가운데 하나.
   보유 서재의 「이번 주 업데이트」와 설치한 폴더 줄은 글 칸이 없어 바뀔 때마다 그 자리만 다시 그린다.
   body에 붙여 얼굴 화면의 Esc · Tab · 붙여 넣기 처리가 이 창을 바깥 창으로 알아보고 손대지 않는다(solio-feedback-view.mjs와 같다).
   글 칸은 다시 그리지 않는다. 쓰던 자리와 한글 조합이 그대로여야 해서, 장면이 바뀔 때만 통째로 그리고 그 밖에는 바뀐 값만 갈아 끼운다.
   꽉 찬 단추는 하나다(흰 알약) */
import { createSolioBooks, BOOKS_COVER } from './solio-books.mjs';

function h(doc, tag, attrs = {}, ...kids) {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : doc.createTextNode(String(kid)));
  return el;
}
const button = (doc, act, label, cls, extra = {}) => h(doc, 'button', { type: 'button', class: cls, 'data-sb': act, ...extra }, label);
const facts = (doc, rows, cls) => h(doc, 'dl', { class: cls }, ...rows.map(r => h(doc, 'div', { class: r.total ? 'sb-total' : null }, h(doc, 'dt', {}, r.k), h(doc, 'dd', { 'data-sb-v': r.k, class: r.code ? 'sb-code' : null }, r.v))));
const head = (doc, sc) => [
  h(doc, 'p', { class: 'sb-meta' }, h(doc, 'i', { 'aria-hidden': 'true' }), sc.meta),
  h(doc, 'h2', { class: 'sb-title', id: 'sb-title', tabindex: '-1', 'data-sb-head': '' }, sc.title),
  h(doc, 'p', { class: 'sb-lead', 'data-sb-lead': '' }, sc.lead),
];
const notice = doc => h(doc, 'p', { class: 'sb-notice', id: 'sb-notice', role: 'status', 'aria-live': 'polite', 'data-sb-notice': '' });
/* 상태에 따라 붙는 단추 자리(다시 불러오기 · 결제 완료 확인 · 결제창 다시 열기 · 기존 주문 결제 이어하기). paint가 채운다 */
const extra = doc => h(doc, 'div', { class: 'sb-extra', 'data-sb-extra': '' });

function buyNodes(doc, sc) {
  return [
    ...head(doc, sc),
    h(doc, 'section', { class: 'sb-sec' },
      h(doc, 'p', { class: 'sb-common' }, sc.common),
      h(doc, 'div', { class: 'sb-opts', role: 'group', 'aria-label': '구성' }, ...sc.plans.map(p => h(doc, 'button', { type: 'button', class: 'sb-opt', 'data-sb-plan': p.id, 'aria-pressed': String(p.on) },
        h(doc, 'span', { class: 'sb-opt-name' }, p.name), h(doc, 'span', { class: 'sb-opt-sub' }, p.sub), h(doc, 'span', { class: 'sb-opt-price', 'data-sb-price': p.id }, p.price))))),
    h(doc, 'section', { class: 'sb-sec' }, h(doc, 'p', { class: 'sb-lab' }, '결제 수단'),
      h(doc, 'div', { class: 'sb-methods', role: 'group', 'aria-label': '결제 수단' }, ...sc.methods.map(m => h(doc, 'button', { type: 'button', class: 'sb-m', 'data-sb-method': m.id, 'aria-pressed': String(m.on) }, m.label)))),
    h(doc, 'section', { class: 'sb-sec' },
      h(doc, 'label', { class: 'sb-field' }, h(doc, 'span', { class: 'sb-lab' }, sc.email.label),
        h(doc, 'input', { type: 'email', class: 'sb-input', 'data-sb-email': '', autocomplete: 'email', inputmode: 'email', spellcheck: 'false', maxlength: '254', placeholder: 'name@example.com', 'aria-describedby': 'sb-notice' }))),
    facts(doc, sc.sum, 'sb-sum'),
    h(doc, 'label', { class: 'sb-agree' }, h(doc, 'input', { type: 'checkbox', 'data-sb-consent': '' }), h(doc, 'span', { class: 'sb-agree-t' }, ...sc.consent.lines.map(l => h(doc, 'span', {}, l)))),
    h(doc, 'div', { class: 'sb-acts' },
      notice(doc),
      button(doc, sc.main.id, sc.main.label, 'sb-pay', { 'data-sb-main': '' }),
      h(doc, 'p', { class: 'sb-pending', 'data-sb-pending': '' }, sc.pending),
      extra(doc),
      h(doc, 'p', { class: 'sb-foot' }, button(doc, sc.claimLink.id, sc.claimLink.label, 'sb-link'), button(doc, sc.alt.id, sc.alt.label, 'sb-quiet'))),
  ];
}
function ownedBadgesNodes(doc, sc) {
  return [...sc.badges.map(b => h(doc, 'span', { class: 'sb-badge' }, b)), sc.perk ? h(doc, 'span', { class: 'sb-perk', 'data-sb-perk': '' }, sc.perk) : null].filter(Boolean);
}
function ownedActsNodes(doc, sc) {
  return sc.acts.map(a => button(doc, a.id, a.label, 'sb-tile', { 'data-sb-act': a.id, 'data-ready': String(a.ready) }));
}
/* 판본 두 칸(한국어판 · English Edition). attr는 서재 연결 data-sb-edition, 보유 서재 data-sb-active-edition */
function editionsNodes(doc, list, attr, label) {
  return h(doc, 'div', { class: 'sb-tabs sb-editions', role: 'group', 'aria-label': label }, ...list.map(e => h(doc, 'button', { type: 'button', class: 'sb-tab', [attr]: e.id, 'aria-pressed': String(e.on) }, e.label)));
}
function ownedNodes(doc, sc) {
  const en = sc.bookId === 'ai-manual-en-v1';
  return [
    ...head(doc, sc),
    ...(sc.editions ? [editionsNodes(doc, sc.editions, 'data-sb-active-edition', en ? 'Book edition' : '도서 판본')] : []),
    h(doc, 'p', { class: 'sb-badges', 'aria-label': en ? 'Owned items' : '보유 구성', 'data-sb-badges': '' }, ...ownedBadgesNodes(doc, sc)),
    h(doc, 'div', { class: 'sb-install' }, button(doc, sc.main.id, sc.main.label, 'sb-pay', { 'data-sb-main': '' }), h(doc, 'div', { class: 'sb-installed', 'data-sb-installed': '' })),
    h(doc, 'section', { class: 'sb-upd', 'aria-labelledby': 'sb-upd-title', 'data-sb-updates': '' }),
    h(doc, 'div', { class: 'sb-shelf', 'data-sb-shelf': '' }, ...ownedActsNodes(doc, sc)),
    h(doc, 'div', { class: 'sb-acts' }, extra(doc), h(doc, 'p', { class: 'sb-foot' }, button(doc, sc.claimLink.id, sc.claimLink.label, 'sb-link'), button(doc, sc.alt.id, sc.alt.label, 'sb-quiet'))),
    h(doc, 'div', { class: 'sb-sticky-notice' }, notice(doc)),
  ];
}
/* 설치한 폴더: 경로 한 줄과 「설치한 폴더 열기」 */
function installedNodes(doc, sc) {
  if (!sc.installed) return [];
  return [h(doc, 'p', { class: 'sb-path', 'data-sb-path': '' }, sc.installed.path), button(doc, sc.installed.open.id, sc.installed.open.label, 'sb-tile', { 'data-ready': 'true' })];
}
/* 이번 주 업데이트: 머리(제목 · 주 전환), 신호등과 머리글, 본문, 헛돈 경보, 이번 주 레시피와 단추 둘 */
function updatesNodes(doc, u) {
  const top = h(doc, 'div', { class: 'sb-upd-top' }, h(doc, 'h3', { class: 'sb-upd-title', id: 'sb-upd-title' }, u.title),
    u.toggle ? button(doc, u.toggle.id, u.toggle.label, 'sb-link') : null);
  if (!u.week) {
    return [top, h(doc, 'p', { class: 'sb-upd-msg', 'data-sb-upd-msg': '', role: u.phase === 'error' ? 'alert' : null }, u.message),
      ...(u.reload ? [button(doc, u.reload.id, u.reload.label, 'sb-tile sb-upd-reload', { 'data-ready': 'true' })] : [])];
  }
  const w = u.week;
  const block = (cls, label, ...kids) => h(doc, 'div', { class: 'sb-upd-block ' + cls }, h(doc, 'p', { class: 'sb-upd-lab' }, label), ...kids);
  return [
    top,
    h(doc, 'p', { class: 'sb-upd-week', 'data-sb-week': w.key }, w.title),
    h(doc, 'p', { class: 'sb-light', 'data-light': w.light }, h(doc, 'i', { 'aria-hidden': 'true' }), w.lightLabel),
    h(doc, 'p', { class: 'sb-upd-head' }, w.headline),
    w.body ? h(doc, 'p', { class: 'sb-upd-body' }, w.body) : null,
    w.waste ? block('sb-waste', w.waste.label, h(doc, 'p', { class: 'sb-upd-name' }, w.waste.name), w.waste.why ? h(doc, 'p', { class: 'sb-upd-text' }, w.waste.why) : null,
      w.waste.instead ? h(doc, 'p', { class: 'sb-upd-text' }, w.waste.instead) : null) : null,
    w.recipe ? block('sb-recipe', w.recipe.label, h(doc, 'p', { class: 'sb-upd-name' }, w.recipe.title), w.recipe.when ? h(doc, 'p', { class: 'sb-upd-text' }, w.recipe.when) : null,
      h(doc, 'pre', { class: 'sb-prompt', 'data-sb-prompt': '' }, w.recipe.prompt),
      h(doc, 'div', { class: 'sb-recipe-acts' }, button(doc, w.recipe.run.id, w.recipe.run.label, 'sb-tile sb-run', { 'data-ready': 'true' }), button(doc, w.recipe.copy.id, w.recipe.copy.label, 'sb-tile', { 'data-ready': 'true' }))) : null,
  ];
}
function claimNodes(doc, sc) {
  return [
    ...head(doc, sc),
    h(doc, 'div', { class: 'sb-tabs', role: 'group', 'aria-label': '연결 방법' }, ...sc.tabs.map(t => h(doc, 'button', { type: 'button', class: 'sb-tab', 'data-sb-tab': t.id, 'aria-pressed': String(t.on) }, t.label))),
    ...(sc.channels ? [h(doc, 'section', { class: 'sb-sec' }, h(doc, 'p', { class: 'sb-lab' }, sc.channels.label),
      h(doc, 'div', { class: 'sb-channels', role: 'group', 'aria-label': sc.channels.label }, ...sc.channels.list.map(c => h(doc, 'button', { type: 'button', class: 'sb-m', 'data-sb-channel': c.id, 'aria-pressed': String(c.on) }, c.label))))] : []),
    ...(sc.editions ? [h(doc, 'section', { class: 'sb-sec' }, h(doc, 'p', { class: 'sb-lab' }, sc.editions.label), editionsNodes(doc, sc.editions.list, 'data-sb-edition', sc.editions.label))] : []),
    ...sc.fields.map(f => h(doc, 'section', { class: 'sb-sec' }, h(doc, 'label', { class: 'sb-field' }, h(doc, 'span', { class: 'sb-lab' }, f.label),
      h(doc, 'input', { type: 'text', class: 'sb-input sb-mono', 'data-sb-claim': f.id, autocomplete: 'off', spellcheck: 'false', maxlength: '40', placeholder: f.placeholder, 'aria-describedby': 'sb-notice' })))),
    h(doc, 'div', { class: 'sb-acts' }, notice(doc), button(doc, sc.main.id, sc.main.label, 'sb-pay', { 'data-sb-main': '' }), extra(doc), h(doc, 'p', { class: 'sb-foot' }, button(doc, sc.alt.id, sc.alt.label, 'sb-quiet'))),
  ];
}
function receiptNodes(doc, sc) {
  return [
    h(doc, 'p', { class: 'sb-meta' }, h(doc, 'i', { 'aria-hidden': 'true' }), sc.meta),
    h(doc, 'h2', { class: 'sb-title', id: 'sb-title', tabindex: '-1', 'data-sb-head': '' }, sc.say),
    h(doc, 'p', { class: 'sb-lead' }, sc.lead),
    facts(doc, sc.facts, 'sb-sum sb-receipt'),
    h(doc, 'div', { class: 'sb-acts' }, notice(doc),
      ...(sc.copy ? [button(doc, sc.copy.id, sc.copy.label, 'sb-tile', { 'data-sb-act': sc.copy.id, 'data-ready': 'true' })] : []),
      extra(doc),
      button(doc, sc.main.id, sc.main.label, 'sb-pay', { 'data-sb-main': '' }),
      ...(sc.alt ? [h(doc, 'p', { class: 'sb-foot' }, button(doc, sc.alt.id, sc.alt.label, 'sb-quiet'))] : [])),
  ];
}
const NODES = { buy: buyNodes, owned: ownedNodes, claim: claimNodes, receipt: receiptNodes };

/* onRunRecipe({ title, prompt }): AI 직원 입력칸에 레시피를 채운다({ ok: true } 또는 { ok: false, code: 'OFFICE_UNAVAILABLE' }). 없으면 클립보드로 넘어간다 */
export function mountSolioBooks({ doc = globalThis.document, api = null, onClose = () => {}, uuid, copy = null, onRunRecipe = null } = {}) {
  const win = doc.defaultView || globalThis;
  const dialog = h(doc, 'dialog', { class: 'sb', 'aria-labelledby': 'sb-title', 'data-solio-books': '' });
  const cover = h(doc, 'img', { src: BOOKS_COVER, alt: '', width: '640', height: '640', decoding: 'async', draggable: 'false' });
  const stage = h(doc, 'figure', { class: 'sb-stage', 'aria-hidden': 'true' }, cover);
  // 그림을 읽지 못하면 빈 틀을 남기지 않고 책 자리를 접는다(판본 표지를 바꾼 뒤에도 다시 알아보게 한 번만 듣지 않는다)
  cover.addEventListener?.('error', () => dialog.classList.add('no-cover'));
  const card = h(doc, 'div', { class: 'sb-card' });
  dialog.append(h(doc, 'div', { class: 'sb-frame' }, stage, card));
  const clip = typeof copy === 'function' ? copy : text => {
    try { const c = win.navigator?.clipboard; return typeof c?.writeText === 'function' ? c.writeText(String(text)).then(() => true, () => false) : Promise.resolve(false); } catch { return Promise.resolve(false); }
  };
  let shown = '', back = null, openedFor = '', extraKey = '', updKey = '', instKey = '', badgesKey = '', actsKey = '';
  const low = v => String(v || '').toLowerCase();
  const model = createSolioBooks({ api, copy: clip, ...(uuid ? { uuid } : {}), changed: paint, runRecipe: typeof onRunRecipe === 'function' ? recipe => onRunRecipe(recipe) : null });
  const $ = sel => card.querySelector(sel);
  const put = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  const busyOn = (el, on) => { if (!el) return; if (on) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled'); };
  /* 앱 창에는 윈도우 틀이 없어 창 단추가 화면 안에 있다. 이 창이 그것을 덮으므로 같은 단추를 같은 자리에 둔다(피드백 창과 같다) */
  function placeWindowButtons() {
    dialog.querySelector('.sb-win')?.remove();
    const from = [...doc.querySelectorAll('#portal-entry .portal-window-actions button[data-window]')].filter(b => b.offsetWidth > 0 && !b.disabled);
    dialog.classList.toggle('framed', from.length > 0);
    if (!from.length) return;
    dialog.append(h(doc, 'div', { class: 'sb-win', role: 'group', 'aria-label': '창 조절' }, ...from.map(b => {
      const c = b.cloneNode(true);
      c.addEventListener('click', e => { e.stopPropagation(); b.click(); });
      return c;
    })));
  }
  function paint() {
    if (!model.isOpen()) return;
    // 창을 열 때의 계정과 다른 계정의 서재가 오면 그리지 않고 닫는다
    const who = model.account();
    if (openedFor && who && low(who) !== openedFor) { close(); return; }
    const sc = model.scene();
    dialog.dataset.view = sc.view;
    dialog.toggleAttribute('data-busy', sc.busy || sc.loading);
    // 판본 표지: 바뀌었을 때만 갈아 끼우고, 접어 둔 책 자리를 다시 편다
    if (sc.cover && cover.getAttribute('src') !== sc.cover) { dialog.classList.remove('no-cover'); cover.setAttribute('src', sc.cover); }
    // 보유 서재는 판본과 판본 전환 바 유무가 바뀌면 통째로 다시 그린다
    const shape = sc.view === 'claim' ? 'claim:' + sc.tab : sc.view === 'owned' ? `owned:${sc.bookId}:${sc.editions ? 2 : 1}` : sc.view;
    if (shown !== shape) {
      const tabWas = shown.startsWith('claim:') && shape.startsWith('claim:');
      const editionWas = shown.startsWith('owned:') && shape.startsWith('owned:') && Boolean(doc.activeElement?.dataset?.sbActiveEdition);
      shown = shape;
      card.replaceChildren(...NODES[sc.view](doc, sc));
      const st = model.state();
      const email = $('[data-sb-email]'); if (email) email.value = st.email;
      for (const f of card.querySelectorAll('[data-sb-claim]')) f.value = st[f.dataset.sbClaim] || '';
      // 연결 탭 · 보유 판본을 바꾸면 고른 단추에 초점을 유지한다(자판으로 옆 탭·판본을 오갈 수 있게)
      if (dialog.open) (tabWas ? $(`[data-sb-tab="${sc.tab}"]`) : editionWas ? $(`[data-sb-active-edition="${sc.bookId}"]`) : sc.view === 'claim' ? $('[data-sb-claim]') : $('[data-sb-head]'))?.focus({ preventScroll: true });
      card.scrollTop = 0;
      extraKey = ''; updKey = ''; instKey = ''; badgesKey = ''; actsKey = '';
    }
    const box = $('[data-sb-extra]'), list = Array.isArray(sc.extra) ? sc.extra : [], key = JSON.stringify(list);
    if (box && key !== extraKey) { extraKey = key; box.replaceChildren(...list.map(x => button(doc, x.id, x.label, 'sb-tile', { 'data-ready': 'true' }))); }
    if (box) for (const b of box.querySelectorAll('[data-sb]')) busyOn(b, sc.busy || sc.loading);
    put($('[data-sb-lead]'), sc.lead);
    const note = $('[data-sb-notice]');
    put(note, sc.notice); note?.classList.toggle('alert', !!sc.alert);
    const main = $('[data-sb-main]');
    if (main && sc.main) { put(main, sc.main.label); busyOn(main, sc.main.busy || sc.loading || sc.main.off); main.toggleAttribute('data-off', !!sc.main.off); }
    if (sc.view === 'buy') {
      for (const p of sc.plans) { const b = $(`[data-sb-plan="${p.id}"]`); b?.setAttribute('aria-pressed', String(p.on)); busyOn(b, sc.busy); put($(`[data-sb-price="${p.id}"]`), p.price); }
      for (const m of sc.methods) { const b = $(`[data-sb-method="${m.id}"]`); b?.setAttribute('aria-pressed', String(m.on)); busyOn(b, sc.busy); }
      for (const r of sc.sum) put([...card.querySelectorAll('[data-sb-v]')].find(v => v.dataset.sbV === r.k), r.v);
      const email = $('[data-sb-email]');
      if (email) { email.readOnly = sc.busy; if (sc.email.bad || (sc.alert && /이메일/.test(sc.notice))) email.setAttribute('aria-invalid', 'true'); else email.removeAttribute('aria-invalid'); }
      const box = $('[data-sb-consent]'); if (box) { box.checked = sc.consent.on; box.disabled = sc.busy; }
      put($('[data-sb-pending]'), sc.pending);
    }
    if (sc.view === 'owned') {
      // 바뀐 자리만 다시 그린다. 누른 단추가 다시 그려지면 같은 단추로 초점을 돌려준다
      const redo = (box, nodes) => {
        let n = doc.activeElement; while (n && n !== box) n = n.parentNode;
        const had = n === box ? doc.activeElement?.dataset?.sb : null;
        box.replaceChildren(...nodes.filter(Boolean));
        if (had) (box.querySelector(`[data-sb="${had}"]`) || box.querySelector('[data-sb]'))?.focus({ preventScroll: true });
      };
      const ub = $('[data-sb-updates]'), uk = JSON.stringify(sc.updates);
      if (ub && uk !== updKey) { updKey = uk; redo(ub, updatesNodes(doc, sc.updates)); }
      const ib = $('[data-sb-installed]'), ik = JSON.stringify(sc.installed);
      if (ib && ik !== instKey) { instKey = ik; redo(ib, installedNodes(doc, sc)); }
      const bb = $('[data-sb-badges]'), bk = JSON.stringify([sc.badges, sc.perk || '']);
      if (bb && bk !== badgesKey) { badgesKey = bk; bb.replaceChildren(...ownedBadgesNodes(doc, sc)); }
      const ab = $('[data-sb-shelf]'), ak = JSON.stringify(sc.acts);
      if (ab && ak !== actsKey) { actsKey = ak; redo(ab, ownedActsNodes(doc, sc)); }
    }
    if (sc.view === 'claim') {
      for (const f of card.querySelectorAll('[data-sb-claim]')) f.readOnly = sc.busy;
      for (const t of sc.tabs) { const b = $(`[data-sb-tab="${t.id}"]`); b?.setAttribute('aria-pressed', String(t.on)); busyOn(b, sc.busy); }
      for (const c of sc.channels?.list || []) { const b = $(`[data-sb-channel="${c.id}"]`); b?.setAttribute('aria-pressed', String(c.on)); busyOn(b, sc.busy); }
      for (const e of sc.editions?.list || []) { const b = $(`[data-sb-edition="${e.id}"]`); b?.setAttribute('aria-pressed', String(e.on)); busyOn(b, sc.busy); }
      put($('[data-sb-head]'), sc.title);
    }
  }
  function close() {
    if (!model.isOpen()) return false;
    model.close();
    if (dialog.open) dialog.close();
    const to = back; back = null; shown = ''; openedFor = ''; extraKey = ''; updKey = ''; instKey = ''; badgesKey = ''; actsKey = '';
    card.replaceChildren();
    if (to && to.isConnected && typeof to.focus === 'function') { try { to.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } }
    onClose();
    return true;
  }
  /* account를 주면 그 계정으로 연 창으로 기억한다(주지 않으면 첫 sync가 정한다) */
  function open(account) {
    if (model.isOpen()) return false;
    openedFor = low(account);
    if (!dialog.isConnected) doc.body.append(dialog);
    placeWindowButtons();
    const a = doc.activeElement;
    back = a && a !== doc.body && typeof a.focus === 'function' ? a : null;
    shown = '';
    const loading = model.open();
    try { dialog.showModal(); } catch { model.close(); shown = ''; card.replaceChildren(); return false; }
    $('[data-sb-head]')?.focus({ preventScroll: true });
    void loading;
    return true;
  }
  const onClick = e => {
    const t = e.target;
    const plan = t?.closest?.('[data-sb-plan]'); if (plan) { model.setPlan(plan.dataset.sbPlan); return; }
    const method = t?.closest?.('[data-sb-method]'); if (method) { model.setMethod(method.dataset.sbMethod); return; }
    const tab = t?.closest?.('[data-sb-tab]'); if (tab) { model.setClaimTab(tab.dataset.sbTab); return; }
    const channel = t?.closest?.('[data-sb-channel]'); if (channel) { model.setReaderChannel(channel.dataset.sbChannel); return; }
    const edition = t?.closest?.('[data-sb-edition]'); if (edition) { model.setReaderBook(edition.dataset.sbEdition); return; }
    const activeEdition = t?.closest?.('[data-sb-active-edition]'); if (activeEdition) { model.setActiveBook(activeEdition.dataset.sbActiveEdition); return; }
    const act = t?.closest?.('[data-sb]')?.dataset.sb;
    if (!act) return;
    if (act === 'close') close();
    else if (act === 'to-claim' || act === 'open-claim') model.go('claim');
    else if (act === 'refresh' || act === 'reload') void model.refresh();
    else if (act === 'to-shelf') model.go('shelf');
    else if (act === 'order') void model.order().then(ok => { if (!ok && model.isOpen() && /EMAIL/.test(model.state().notice)) $('[data-sb-email]')?.focus({ preventScroll: true }); });
    else if (act === 'claim') void model.claim();
    else void model.act(act);
  };
  const onInput = e => {
    const t = e.target;
    if (t?.matches?.('[data-sb-email]')) model.setEmail(t.value);
    else if (t?.matches?.('[data-sb-claim]')) model.setClaim(t.dataset.sbClaim, t.value);
  };
  const onChange = e => { if (e.target?.matches?.('[data-sb-consent]')) model.setConsent(e.target.checked); };
  const onBlur = e => { if (e.target?.matches?.('[data-sb-email]')) model.touchEmail(); };
  // Esc는 이 창만 닫는다
  const onCancel = e => { e.preventDefault(); close(); };
  // 브라우저 결제창에서 솔리오로 돌아오면 결제를 기다리는 동안 한 번 서재를 다시 읽는다(결제가 끝났으면 곧장 보유 서재로 바뀐다)
  const onFocus = () => { if (model.isOpen() && model.awaitingPayment()) void model.refresh({ quiet: true }); };
  win.addEventListener?.('focus', onFocus);
  dialog.addEventListener('click', onClick); dialog.addEventListener('input', onInput); dialog.addEventListener('change', onChange);
  dialog.addEventListener('focusout', onBlur); dialog.addEventListener('cancel', onCancel);
  return {
    open, close,
    isOpen: () => model.isOpen(),
    /* 로그인한 계정이 바뀌거나 로그아웃하면 창을 닫는다 */
    /* 첫 서재 읽기가 끝나기 전이라도 연 때의 계정(openedFor)과 다르거나 로그아웃이면 곧바로 닫는다 */
    sync(account) {
      if (!model.isOpen()) return;
      const now = low(account), who = low(model.account()) || openedFor;
      if (!now) { close(); return; }
      if (!who) { openedFor = now; return; }
      if (now !== who) close();
    },
    dispose() {
      if (model.isOpen()) { back = null; close(); }
      dialog.removeEventListener('click', onClick); dialog.removeEventListener('input', onInput); dialog.removeEventListener('change', onChange);
      dialog.removeEventListener('focusout', onBlur); dialog.removeEventListener('cancel', onCancel);
      win.removeEventListener?.('focus', onFocus);
      dialog.remove();
    },
  };
}
