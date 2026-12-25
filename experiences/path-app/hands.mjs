// PATH 새 겉의 손(설계 3절, 6절): 사진 무대, 밀린 자리와 초점 되살리기, 찾기(Ctrl K), 오른쪽 클릭 메뉴, 알림과 되돌리기, 단축키 표.
// 화면은 손이 없어도 단추로 모든 일을 한다. 자리(#stage, #layer)나 창 기능이 없으면 아무 일도 하지 않는다(시험의 가짜 DOM 포함).
// 글을 내는 부분(findRows, findHtml, menuHtml, toastHtml, keysHtml)은 순수 함수다. 누르는 일은 모두 앱의 run(action, el)이 한다.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PATHS = {
  search: 'M7 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM10.4 10.4l3.1 3.1', fwd: 'M6 3l5 5-5 5',
  ext: 'M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11.5 9.5v4h-9v-9h4', copy: 'M5.5 5.5h8v8h-8zM10.5 5.5V2.5h-8v8h3',
  check: 'M3 8.4 6.4 11.6 13 4.6', ask: 'M2.5 3h11v7.6H8.2L5 13.2v-2.6H2.5z', doc: 'M4 1.8h5.2L12.5 5v9.2H4zM9 1.8V5h3.5',
  univ: 'M2 6.2 8 3l6 3.2M3.5 7v5.5M6.5 7v5.5M9.5 7v5.5M12.5 7v5.5M2 13.5h12', road: 'M3 13.5V3.2c0-.4.3-.7.7-.7h7.1l-1.6 3 1.6 3H3.7',
  jobs: 'M2.2 5.2h11.6v8.3H2.2zM5.8 5.2V3.4h4.4v1.8M2.2 8.8h11.6', news: 'M3 2.5h10v11H3zM5.4 5.4h5.2M5.4 8h5.2M5.4 10.6h3',
  settle: 'M2.5 7.4 8 2.8l5.5 4.6M4 6.4v7.1h8V6.4M6.6 13.5V10h2.8v3.5', compare: 'M2.5 3h4.5v10H2.5zM9 3h4.5v10H9z',
  practice: 'M8 2a2.2 2.2 0 0 1 2.2 2.2v3.4a2.2 2.2 0 0 1-4.4 0V4.2A2.2 2.2 0 0 1 8 2zM4 7.4a4 4 0 0 0 8 0M8 11.4v2.6', cal: 'M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 2v3M10.5 2v3',
};
const ico = (name) => `<svg class="i" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${PATHS[name] || ''}"/></svg>`;

// ── 찾기 ──
/** 낱말마다 이름이나 덧글에 들어 있는 줄만 남긴다. 아무것도 안 적었으면 top 줄(지금 화면의 것과 화면 목록)만. */
export function findRows(items, q, max = 40) {
  const words = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hay = (it) => `${it.label} ${it.sub || ''} ${it.words || ''}`.toLowerCase();
  const list = words.length ? items.filter((it) => words.every((w) => hay(it).includes(w))) : items.filter((it) => it.top);
  return list.slice(0, max);
}
/** 찾기 목록. 묶음 머리는 고를 수 없는 줄이고, 고르는 줄은 data-ci 차례다. 맨 끝 줄은 물어보기(두 글자부터). */
export function findListHtml(rows, sel, t) {
  if (!rows.length) return `<li class="none" role="presentation">${esc(t('find.none'))}</li>`;
  let g = null, out = '';
  rows.forEach((r, i) => {
    if (r.group !== g) { g = r.group; out += `<li class="gh" role="presentation">${esc(g)}</li>`; }
    out += `<li class="it" role="option" id="find-o${i}" data-ci="${i}" aria-selected="${i === sel}">${ico(r.icon || 'fwd')}<span class="lb">${esc(r.label)}</span>${r.sub ? `<span class="hint">${esc(r.sub)}</span>` : ''}</li>`;
  });
  return out;
}
export function findHtml(rows, sel, t, q = '') {
  return `<button type="button" class="scrim on" data-close tabindex="-1" aria-label="${esc(t('close'))}"></button><div class="cmd on" role="dialog" aria-modal="true" aria-label="${esc(t('find.title'))}">
<div class="in">${ico('search')}<input id="find-q" type="text" role="combobox" aria-label="${esc(t('find.title'))}" aria-expanded="true" aria-autocomplete="list" aria-controls="find-res" aria-activedescendant="${rows.length ? `find-o${sel}` : ''}" placeholder="${esc(t('find.place'))}" autocomplete="off" spellcheck="false" value="${esc(q)}"><kbd>Esc</kbd></div>
<ul class="res" id="find-res" role="listbox" aria-label="${esc(t('find.title'))}">${findListHtml(rows, sel, t)}</ul>
<p class="tip"><span><kbd>↑</kbd><kbd>↓</kbd> ${esc(t('find.pick'))}</span><span><kbd>Enter</kbd> ${esc(t('find.open'))}</span><span><kbd>Esc</kbd> ${esc(t('close'))}</span></p></div>`;
}

// ── 오른쪽 클릭 메뉴 ──
export function menuHtml(rows, t) {
  return `<div class="menu on" role="menu" aria-label="${esc(t('menu.label'))}">${rows.map((r, i) => `<button type="button" role="menuitem" data-mi="${i}" tabindex="-1">${ico(r.icon || 'fwd')}<span>${esc(r.label)}</span></button>`).join('')}</div>`;
}

// ── 알림과 되돌리기 ──
// 알림은 눈으로 보는 줄이다. 화면 읽기 알림은 앱이 한 번만 낸다(같은 말을 두 번 읽지 않게). 되돌리기는 단추와 Ctrl Z로 한다.
export function toastHtml(msg, undo, t) {
  return `<div class="toast on"><span>${esc(msg)}</span>${undo ? `<button type="button" data-action="undo" aria-keyshortcuts="Control+Z">${esc(t('t.undo'))}<kbd>Ctrl Z</kbd></button>` : ''}</div>`;
}

// ── 단축키 표 ──
export function keysHtml(t, on) {
  const row = (k, d) => `<div><dt>${k.map((x) => `<kbd>${esc(x)}</kbd>`).join('')}</dt><dd>${esc(t(d))}</dd></div>`;
  return `<button type="button" class="scrim on" data-close tabindex="-1" aria-label="${esc(t('close'))}"></button><div class="keys on" role="dialog" aria-modal="true" aria-labelledby="keys-h"><h2 id="keys-h">${esc(t('keys.title'))}</h2>
<dl>${row(['Ctrl', 'K'], 'keys.find')}${row(['1', '7'], 'keys.screens')}${row(['J', 'K'], 'keys.rows')}${row(['Enter'], 'keys.enter')}${row(['X'], 'keys.mark')}${row(['←', '→'], 'keys.side')}${row(['Ctrl', 'Z'], 'keys.undo')}${row(['Esc'], 'keys.esc')}</dl>
<div class="acts"><button type="button" class="btn sm line" data-keys-toggle>${esc(t(on ? 'keys.off' : 'keys.on'))}</button><button type="button" class="btn sm main" data-close>${esc(t('close'))}</button></div></div>`;
}

// ── 초점과 밀린 자리 ──
const cssEsc = (v) => String(v).replace(/["\\]/g, '\\$&');
/** 다시 그린 뒤 같은 단추를 찾을 열쇠: id, 없으면 data-action과 나머지 data-*, 여럿이면 몇 번째였는지. */
export function focusKey(el, root) {
  if (!el || !root || el === root || !root.contains(el)) return null;
  if (el.id) return { id: el.id };
  const ds = el.dataset || {};
  if (!ds.action) return null;
  const attrs = Object.entries(ds).filter(([k]) => k !== 'action').map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}="${cssEsc(v)}"]`).join('');
  const sel = `[data-action="${cssEsc(ds.action)}"]${attrs}`;
  const all = root.querySelectorAll(sel);
  return { sel, idx: Math.max(0, [...all].indexOf(el)) };
}
export function refocus(key, root, doc) {
  if (!key || !root) return false;
  const n = key.id ? doc.getElementById(key.id) : ([...root.querySelectorAll(key.sel)][key.idx] || root.querySelector(key.sel));
  if (!n || n.disabled) return false;
  try { n.focus({ preventScroll: true }); } catch { n.focus(); }
  return true;
}

/**
 * 손을 켠다. opts: { doc, win, root, run(action, el), items(), ask(q), step(dir), t, onUndoGone() }
 * 돌려주는 것: showPhoto, keep, restore, find, closeAll, toast, menuAt, keysOn
 */
export function createHands(opts) {
  const doc = opts.doc || globalThis.document, win = opts.win || globalThis, root = opts.root;
  const layer = () => doc?.getElementById?.('layer') || null;
  const stage = () => doc?.getElementById?.('stage') || null;
  let photoKey = null, photoImg = null, open = null, findState = null, menuState = null, toastTimer = null, lastFocus = null;
  let singleKeys = true;

  // ── 사진 무대: decode 뒤 겹쳐 켠다. 늦게 온 사진은 마지막 요청의 것일 때만 켜고(같은 열쇠가 A → B → A로 다시 와도 앞 요청은 버린다), 못 받으면 앞 사진을 거둬 검은 바탕 ──
  function showPhoto(key, ph) {
    const st = stage();
    if (!st || typeof doc.createElement !== 'function') return;
    st.setAttribute('data-ph', key || '');
    if (!key || !ph) { photoKey = null; photoImg = null; for (const o of [...st.querySelectorAll('img')]) o.remove(); return; }
    if (key === photoKey) return;
    photoKey = key;
    const img = doc.createElement('img');
    img.alt = ''; img.decoding = 'async';
    img.className = `ph ph-${String(key).replace(/[^\w-]/g, '')}`;
    if (ph.m && ph.mw) { img.srcset = `${ph.m} ${ph.mw}w, ${ph.src} ${ph.w}w`; img.sizes = '100vw'; }
    img.src = ph.src;
    if (ph.w) { img.width = ph.w; img.height = ph.h; }
    photoImg = img;
    st.appendChild(img);
    const on = () => {
      if (photoImg !== img) { img.remove(); return; }
      for (const o of [...st.querySelectorAll('img')]) if (o !== img) { o.classList?.remove('on'); win.setTimeout?.(() => o.remove(), 700); }
      img.classList?.add('on');
    };
    const fail = () => {
      if (img.complete && img.naturalWidth > 0) { on(); return; }
      img.remove();
      if (photoImg !== img) return;
      for (const o of [...st.querySelectorAll('img')]) o.remove();
      photoKey = null; photoImg = null; st.setAttribute('data-ph', '');
    };
    if (typeof img.decode === 'function') img.decode().then(on, fail);
    else { img.onload = on; img.onerror = fail; }
  }

  // ── 밀린 자리: 같은 화면 열쇠면 판(#pane)과 창의 밀린 자리를 되돌리고, 바뀌면 둘 다 맨 위에서 ──
  // 적어 두는 열쇠는 지금 그려져 있는 화면의 것이다. 앱은 쪽(S.page)을 바꾼 다음 그리므로, 그리기 직전의 열쇠로 적으면 옛 판의 밀린 자리가 새 화면에 옮겨 붙는다.
  let drawn = null;
  function keep() {
    const pane = doc?.getElementById?.('pane');
    return { key: drawn, pane: pane && typeof pane.scrollTop === 'number' ? pane.scrollTop : 0, y: typeof win.scrollY === 'number' ? win.scrollY : 0 };
  }
  function restore(place, key) {
    const pane = doc?.getElementById?.('pane');
    drawn = key;
    if (!place || place.key === null || place.key !== key) {
      // 같은 화면에서 다른 것을 연 경우(과정을 고르면 내 길이 바뀐다): 창이 밀려 있으면 맨 위로(새 판은 이미 맨 위다)
      if (place && typeof win.scrollY === 'number' && win.scrollY > 0 && typeof win.scrollTo === 'function') { try { win.scrollTo({ top: 0, behavior: 'instant' }); } catch { win.scrollTo(0, 0); } }
      solid();
      return;
    }
    if (pane && typeof pane.scrollTop === 'number' && place.pane) pane.scrollTop = place.pane;
    if (place.y && typeof win.scrollTo === 'function' && win.scrollY !== place.y) { try { win.scrollTo({ top: place.y, behavior: 'instant' }); } catch { win.scrollTo(0, place.y); } }
    solid();
  }
  // ── 휴대폰 머리줄: 흰 판이 머리줄까지 올라오면 머리줄을 흰 바탕으로 바꾼다(흰 글이 흰 판 위에 남지 않게) ──
  function solid() {
    const body = doc?.body, pane = root?.querySelector?.('.pane');
    if (!body?.classList || typeof pane?.getBoundingClientRect !== 'function') return;
    const phone = typeof win.matchMedia === 'function' && win.matchMedia('(max-width: 760px)').matches;
    const top = root.querySelector('.top')?.offsetHeight || 52;
    body.classList.toggle('solid', phone && pane.getBoundingClientRect().top <= top);
  }

  // ── 층 ──
  // 찾기와 단축키 표는 모달이다: 열린 동안 앱(#app)을 inert로 두어 누르기와 초점이 배경으로 새지 않게 한다.
  let openedAt = 0;
  const modal = (on) => { if (on && !root?.inert) openedAt = Date.now(); if (root) root.inert = on; };
  function closeAll(back = true) {
    const l = layer();
    if (!l || !open) return false;
    const was = open;
    open = null; findState = null; menuState = null;
    for (const n of [...l.querySelectorAll('.cmd, .menu, .keys, .scrim')]) n.remove();
    modal(false);
    if (back && lastFocus && root?.contains(lastFocus)) { try { lastFocus.focus({ preventScroll: true }); } catch { lastFocus.focus?.(); } }
    lastFocus = null;
    return was;
  }
  function put(html) {
    const l = layer();
    if (!l) return null;
    for (const n of [...l.querySelectorAll('.cmd, .menu, .keys, .scrim')]) n.remove();
    const box = doc.createElement('div');
    box.innerHTML = html;
    for (const c of [...box.children].filter((n) => typeof n === 'object')) l.appendChild(c);
    return l;
  }

  // 찾기
  function drawFind() {
    const l = layer(), res = l && l.querySelector('#find-res'), input = l && l.querySelector('#find-q');
    if (!res) return;
    res.innerHTML = findListHtml(findState.rows, findState.sel, opts.t);
    input?.setAttribute('aria-activedescendant', findState.rows.length ? `find-o${findState.sel}` : '');
    const cur = l.querySelector(`#find-o${findState.sel}`);
    cur?.scrollIntoView?.({ block: 'nearest' });
  }
  function filterFind(q) {
    const items = opts.items();
    const rows = findRows(items, q);
    const raw = String(q || '').trim();
    if (raw.length >= 2 && opts.askRow) rows.push(...opts.askRow(raw));
    findState = { q, rows, sel: 0 };
  }
  function find() {
    if (!layer()) return false;
    const ae = doc.activeElement, back = ae && root?.contains(ae) ? ae : lastFocus;
    closeAll(false);
    lastFocus = back; // 층을 바꿔 열어도(단축키 표 다음 찾기) 닫을 때 처음 누른 자리로 돌아간다
    filterFind('');
    put(findHtml(findState.rows, 0, opts.t));
    open = 'find'; modal(true);
    const input = layer().querySelector('#find-q');
    input?.focus();
    return true;
  }
  function pickFind(i) {
    const r = findState?.rows[i];
    if (!r) return;
    closeAll(false);
    r.run();
  }

  // 메뉴
  function menuAt(rows, x, y) {
    if (!layer() || !rows.length) return false;
    const ae = doc.activeElement, back = ae && root?.contains(ae) ? ae : lastFocus;
    closeAll(false);
    lastFocus = back; // 층을 바꿔 열어도(단축키 표 다음 찾기) 닫을 때 처음 누른 자리로 돌아간다
    menuState = { rows };
    const l = put(menuHtml(rows, opts.t));
    open = 'menu';
    const m = l.querySelector('.menu');
    if (m && m.style && typeof win.innerWidth === 'number') {
      const w = 240, h = rows.length * 38 + 12;
      m.style.left = `${Math.max(8, Math.min(x, win.innerWidth - w - 8))}px`;
      m.style.top = `${Math.max(8, Math.min(y, win.innerHeight - h - 8))}px`;
    }
    m?.querySelector('[data-mi="0"]')?.focus();
    return true;
  }

  // 알림
  function toast(msg, undo = false) {
    const l = layer();
    if (!l) return false;
    for (const n of [...l.querySelectorAll('.toast')]) n.remove();
    const box = doc.createElement('div');
    box.innerHTML = toastHtml(msg, undo, opts.t);
    for (const c of [...box.children].filter((n) => typeof n === 'object')) l.appendChild(c);
    if (toastTimer) win.clearTimeout?.(toastTimer);
    toastTimer = win.setTimeout?.(() => { dropToast(); opts.onUndoGone?.(); }, undo ? 8000 : 4200) ?? null;
    return true;
  }
  function dropToast() {
    const l = layer();
    if (toastTimer) { win.clearTimeout?.(toastTimer); toastTimer = null; }
    if (l) for (const n of [...l.querySelectorAll('.toast')]) n.remove();
  }

  // 단축키 표. 켜기와 끄기를 누르고 다시 그릴 때는 초점이 그 단추에 남는다(이어서 Enter를 눌러도 창이 닫히지 않게)
  function keysOn(toggled = false) {
    if (!layer()) return false;
    const ae = doc.activeElement;
    lastFocus = ae && root?.contains(ae) ? ae : lastFocus;
    put(keysHtml(opts.t, singleKeys));
    open = 'keys'; modal(true);
    layer().querySelector(toggled ? '[data-keys-toggle]' : '[data-close].btn')?.focus();
    return true;
  }

  // ── 듣기: 층 안의 누르기 ──
  const l0 = layer();
  if (l0) {
    l0.addEventListener('click', (e) => {
      const tgt = e.target;
      if (!tgt?.closest) return;
      const undo = tgt.closest('button[data-action="undo"]');
      if (undo) { opts.run('undo', undo); return; }
      // 여는 단추를 두 번 누른 손님의 둘째 누름이 바탕에 닿아 바로 닫히지 않게 한다.
      if (tgt.closest('.scrim') && Date.now() - openedAt < 600) return;
      if (tgt.closest('[data-close]')) { closeAll(); return; }
      const ci = tgt.closest('[data-ci]');
      if (ci && findState) { pickFind(Number(ci.getAttribute('data-ci'))); return; }
      const mi = tgt.closest('[data-mi]');
      if (mi && menuState) { const r = menuState.rows[Number(mi.getAttribute('data-mi'))]; closeAll(false); r?.run(); return; }
      if (tgt.closest('[data-keys-toggle]')) { singleKeys = !singleKeys; keysOn(true); }
    });
    // C1: 찾기와 단축키 표의 글이나 빈 곳을 눌러도 초점이 창 밖(body)으로 빠지지 않게 한다(방향키, Enter, Esc가 계속 듣게)
    l0.addEventListener('mousedown', (e) => {
      if ((open === 'find' || open === 'keys') && e.target?.closest?.('.cmd, .keys') && !e.target.closest('input, button')) e.preventDefault();
    });
    l0.addEventListener('input', (e) => {
      if (e.target?.id !== 'find-q' || !findState) return;
      filterFind(e.target.value); drawFind();
    });
    l0.addEventListener('keydown', (e) => {
      // 찾기와 단축키 표 안에서 Tab과 Shift Tab은 창 안의 칸만 돈다(찾기는 입력칸 하나라 그 자리에 머문다).
      if ((open === 'find' || open === 'keys') && e.key === 'Tab') {
        e.preventDefault();
        const box = layer()?.querySelector(open === 'find' ? '.cmd' : '.keys');
        const f = box ? [...box.querySelectorAll('input, button')].filter((n) => !n.disabled && n.getAttribute?.('tabindex') !== '-1') : [];
        if (f.length) { const i = f.indexOf(doc.activeElement); f[i < 0 ? 0 : (i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus(); }
        return;
      }
      if (open === 'find' && e.target?.id === 'find-q') {
        if (e.isComposing) return;
        const n = findState.rows.length;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (n) { findState.sel = (findState.sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; drawFind(); } return; }
        if (e.key === 'Enter') { e.preventDefault(); pickFind(findState.sel); return; }
        if (e.key === 'Escape') { e.preventDefault(); closeAll(); }
        return;
      }
      if (open === 'menu') {
        const items = [...layer().querySelectorAll('[data-mi]')], i = items.indexOf(doc.activeElement);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus(); return; }
        if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeAll(); }
        return;
      }
      if (open === 'keys' && e.key === 'Escape') { e.preventDefault(); closeAll(); }
    });
  }

  // ── 듣기: 창의 단축키와 오른쪽 클릭 ──
  const typing = (e) => { const el = e.target; return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)); };
  const composing = (e) => e.isComposing || e.keyCode === 229;
  const paneRows = () => { const p = doc.getElementById?.('pane'); return p ? [...p.querySelectorAll('.item-t')].filter((r) => !r.closest('.item-more') && (!r.getClientRects || r.getClientRects().length)) : []; };
  function moveRow(step) {
    const rows = paneRows();
    if (!rows.length) return;
    const ae = doc.activeElement, i = rows.findIndex((r) => r === ae || r.closest?.('.item')?.contains?.(ae));
    const next = rows[i < 0 ? 0 : Math.min(rows.length - 1, Math.max(0, i + step))];
    try { next.focus({ preventScroll: true }); } catch { next.focus(); }
    next.scrollIntoView?.({ block: 'nearest' });
  }
  if (typeof doc?.addEventListener === 'function' && layer()) {
    doc.addEventListener('keydown', (e) => {
      const k = String(e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && k === 'k') { e.preventDefault(); if (open === 'find') closeAll(); else find(); return; }
      // 층이 열려 있으면 층이 키를 받는다. 초점이 층 밖에 남아 있어도 Esc는 층을 닫고, Tab은 창의 첫 칸으로 돌아온다.
      if (open) {
        const out = !layer()?.contains?.(e.target);
        if (out && e.key === 'Escape') { e.preventDefault(); closeAll(); }
        else if (out && e.key === 'Tab' && (open === 'find' || open === 'keys')) { e.preventDefault(); layer()?.querySelector(open === 'find' ? '#find-q' : '.keys button:not([tabindex="-1"])')?.focus(); }
        return;
      }
      // 층이 Esc로 닫히며 이미 받은 키는 앱이 다시 받지 않는다(더 보기나 미리 보는 걸음까지 거두지 않게).
      if (e.key === 'Escape') { if (!e.defaultPrevented && opts.escape?.()) e.preventDefault(); return; }
      // Ctrl Z(맥 Cmd Z): 글 칸 밖에서 되돌리기 알림이 떠 있을 때만 받는다(글 칸의 되돌리기는 브라우저 것).
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && k === 'z' && !typing(e)) {
        const u = layer()?.querySelector('[data-action="undo"]');
        if (u) { e.preventDefault(); opts.run('undo', u); }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e) || composing(e) || !singleKeys) return;
      if (e.key === '?') { e.preventDefault(); keysOn(); return; }
      if (/^[1-7]$/.test(e.key)) { const b = root?.querySelector('nav.nav')?.querySelectorAll('button')[Number(e.key) - 1]; if (b) { e.preventDefault(); opts.run(b.dataset.action, b); } return; }
      const onRow = doc.activeElement?.closest?.('.item'), inSeg = doc.activeElement?.closest?.('[role="group"], [role="radiogroup"], .seg');
      if (k === 'j' || (k === 'arrowdown' && onRow && !inSeg)) { e.preventDefault(); moveRow(1); return; }
      if (k === 'k' || (k === 'arrowup' && onRow && !inSeg)) { e.preventDefault(); moveRow(-1); return; }
      if (k === 'x' && onRow) { const ck = onRow.querySelector('.ck[data-action], [data-x][data-action]'); if (ck && !ck.disabled) { e.preventDefault(); opts.run(ck.dataset.action, ck); } return; }
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !onRow && !doc.activeElement?.closest?.('[role="group"], [role="radiogroup"], .seg')) { if (opts.step?.(e.key === 'ArrowRight' ? 1 : -1)) e.preventDefault(); }
    });
    doc.addEventListener('pointerdown', (e) => { if (open === 'menu' && !e.target?.closest?.('.menu')) closeAll(false); }, true);
    // 휴대폰: 줄을 길게 누르면 같은 메뉴. 메뉴는 손가락 자리에 열려 첫 줄이 손가락 밑에 온다. 길게 누른 뒤에도 click을 보내는
    // 브라우저에서 그 줄이 눌리지 않게, 메뉴를 연 손을 뗀 바로 뒤의 click 한 번은 먹는다. 새로 누르면(메뉴 줄을 누르는 것까지) 먹지 않는다.
    // 안드로이드 크롬은 길게 누르면 contextmenu도 보내므로 같은 누름에서는 메뉴를 한 번만 연다(검수 path-c-move-1216b Opus 대체 F6).
    let press = null, held = false, eatUntil = 0, touching = false;
    const cancel = () => { if (press) { win.clearTimeout?.(press); press = null; } };
    root?.addEventListener('contextmenu', (e) => {
      if (String(win.getSelection?.() || '').trim() || e.target?.closest?.('a[href], input, textarea, select')) return;
      if (touching && held) { e.preventDefault(); return; } // 같은 누름에서 이미 열었다
      const li = e.target?.closest?.('.item');
      const rows = li ? opts.rowMenu?.(li) || [] : [];
      if (!rows.length) return;
      e.preventDefault();
      if (touching) { cancel(); held = true; } // contextmenu가 길게 누르기 시계보다 먼저 왔다
      menuAt(rows, e.clientX, e.clientY);
    });
    doc.addEventListener('touchstart', () => { eatUntil = 0; }, { capture: true, passive: true });
    root?.addEventListener('touchstart', (e) => {
      cancel(); // 새로 누르거나 두 번째 손가락이 닿으면 앞 길게 누르기는 거둔다
      held = false; touching = true;
      const li = e.target?.closest?.('.item');
      if (!li || e.touches?.length !== 1) return;
      const { clientX: x, clientY: y } = e.touches[0];
      press = win.setTimeout?.(() => {
        press = null;
        if (held) return;
        const rows = opts.rowMenu?.(li) || [];
        if (rows.length && menuAt(rows, x, y)) held = true;
      }, 520);
    }, { passive: true });
    root?.addEventListener('touchend', () => { cancel(); touching = false; if (held) { held = false; eatUntil = Date.now() + 700; } }, { passive: true });
    root?.addEventListener('touchmove', cancel, { passive: true });
    root?.addEventListener('touchcancel', () => { cancel(); touching = false; held = false; }, { passive: true });
    doc.addEventListener('click', (e) => {
      if (!eatUntil) return;
      const eat = Date.now() < eatUntil;
      eatUntil = 0;
      if (eat) { e.preventDefault?.(); e.stopPropagation?.(); }
    }, true);
    win.addEventListener?.('scroll', solid, { passive: true });
    win.addEventListener?.('resize', solid, { passive: true });
  }

  return { showPhoto, keep, restore, find, closeAll, toast, dropToast, menuAt, keysOn, isOpen: () => open, singleKeys: () => singleKeys };
}
