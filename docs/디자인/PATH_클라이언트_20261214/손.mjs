// PATH 클라이언트 시안 — 자료와 상관없는 손(명령창, 오른쪽 클릭 메뉴, 되돌리기 알림, 아래 시트, 단축키)과 아이콘(2026-12-14).
// 아이콘은 16칸 격자, 선 1.6, 둥근 끝 한 벌로만 그린다.

const P = {
  road: 'M3 13.5V3.2c0-.4.3-.7.7-.7h7.1l-1.6 3 1.6 3H3.7',
  univ: 'M2 6.2 8 3l6 3.2M3.5 7v5.5M6.5 7v5.5M9.5 7v5.5M12.5 7v5.5M2 13.5h12',
  docs: 'M4 1.8h5.2L12.5 5v9.2H4zM9 1.8V5h3.5M6.2 8.2h4M6.2 10.8h4',
  practice: 'M8 2a2.2 2.2 0 0 1 2.2 2.2v3.4a2.2 2.2 0 0 1-4.4 0V4.2A2.2 2.2 0 0 1 8 2zM4 7.4a4 4 0 0 0 8 0M8 11.4v2.6',
  jobs: 'M2.2 5.2h11.6v8.3H2.2zM5.8 5.2V3.4h4.4v1.8M2.2 8.8h11.6',
  news: 'M3 2.5h10v11H3zM5.4 5.4h5.2M5.4 8h5.2M5.4 10.6h3',
  settle: 'M2.5 7.4 8 2.8l5.5 4.6M4 6.4v7.1h8V6.4M6.6 13.5V10h2.8v3.5',
  ask: 'M2.5 3h11v7.6H8.2L5 13.2v-2.6H2.5z',
  search: 'M7 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM10.4 10.4l3.1 3.1',
  back: 'M10 3 5 8l5 5', fwd: 'M6 3l5 5-5 5',
  chev: 'M4 6l4 4 4-4',
  cal: 'M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 2v3M10.5 2v3',
  ext: 'M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11.5 9.5v4h-9v-9h4',
  check: 'M3 8.4 6.4 11.6 13 4.6',
  more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
  sun: 'M8 5.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6zM8 1.5v1.4M8 13.1v1.4M1.5 8h1.4M13.1 8h1.4M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1',
  moon: 'M13 9.6A5.6 5.6 0 0 1 6.4 3a5.6 5.6 0 1 0 6.6 6.6z',
  copy: 'M5.5 5.5h8v8h-8zM10.5 5.5V2.5h-8v8h3',
  link: 'M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.6.6M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.6-.6',
  plus: 'M8 3v10M3 8h10',
  side: 'M2.5 3h11v10h-11zM6 3v10',
  undo: 'M5.5 3.5 2.5 6.5l3 3M2.5 6.5h7a4 4 0 0 1 0 8H7',
  compare: 'M2.5 3h4.5v10H2.5zM9 3h4.5v10H9z',
  pen: 'M10.5 2.8l2.7 2.7L6 12.7H3.3V10z',
  globe: 'M8 2a6 6 0 1 1 0 12A6 6 0 0 1 8 2zM2 8h12M8 2c1.8 2 2.6 4 2.6 6S9.8 12 8 14M8 2C6.2 4 5.4 6 5.4 8S6.2 12 8 14',
  home: 'M2.5 7.4 8 2.8l5.5 4.6v6.1h-11z',
  bell: 'M4 11V7.2a4 4 0 0 1 8 0V11l1.2 1.5H2.8zM6.6 13.8a1.6 1.6 0 0 0 2.8 0',
  flag: 'M3.5 14V2.5M3.5 3h8.5l-1.8 2.8L12 8.6H3.5',
  alert: 'M8 2.3 14.6 13.6H1.4zM8 6.4v3.3M8 11.7v.1',
  phone: 'M4.2 2.5h2l1 2.6-1.3 1a7.5 7.5 0 0 0 3.9 3.9l1-1.3 2.6 1v2a1.4 1.4 0 0 1-1.5 1.4A11 11 0 0 1 2.8 4a1.4 1.4 0 0 1 1.4-1.5z',
};
export function ico(name, cls = '') {
  return `<svg class="${cls}" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[name] || ''}"/></svg>`;
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// 한글을 조합하는 동안과 입력 칸 안에서는 단축키가 먹지 않는다.
export function typing(e) {
  if (e.isComposing || e.keyCode === 229) return true;
  const t = e.target;
  return !!(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)));
}

// ── 되돌리기 알림 ──
let toastTimer = 0, undoFn = null;
export function toast(msg, undo) {
  const el = $('#toast');
  undoFn = undo || null;
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button type="button" data-undo>${ico('undo')}되돌리기 <kbd>Ctrl Z</kbd></button>` : ''}`;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 5200);
}
export function runUndo() {
  if (!undoFn) return false;
  const f = undoFn; undoFn = null;
  $('#toast').classList.remove('on');
  f();
  return true;
}
document.addEventListener('click', e => { if (e.target.closest('[data-undo]')) runUndo(); });

// ── 오른쪽 클릭 메뉴(휴대폰은 길게 누르기) ──
let menuItems = [];
export function openMenu(x, y, items) {
  const el = $('#menu');
  menuItems = items;
  el.innerHTML = items.map((it, i) => it === '-' ? '<hr>' :
    `<button type="button" role="menuitem" data-mi="${i}">${ico(it.icon || 'more')}<span>${esc(it.label)}</span>${it.key ? `<kbd>${esc(it.key)}</kbd>` : ''}</button>`).join('');
  el.classList.add('on');
  const r = el.getBoundingClientRect();
  el.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
  el.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  el.querySelector('button')?.focus({ preventScroll: true });
}
export function closeMenu() { $('#menu').classList.remove('on'); }
document.addEventListener('click', e => {
  const b = e.target.closest('#menu [data-mi]');
  if (b) { const it = menuItems[+b.dataset.mi]; closeMenu(); it?.run?.(); return; }
  if (!e.target.closest('#menu')) closeMenu();
});
document.addEventListener('keydown', e => {
  if (!$('#menu').classList.contains('on')) return;
  const bs = $$('#menu button'); const i = bs.indexOf(document.activeElement);
  if (e.key === 'Escape') { closeMenu(); e.preventDefault(); }
  if (e.key === 'ArrowDown') { bs[(i + 1) % bs.length]?.focus(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { bs[(i - 1 + bs.length) % bs.length]?.focus(); e.preventDefault(); }
}, true);
export function longPress(root, sel, cb) {
  let t = 0, sx = 0, sy = 0;
  root.addEventListener('touchstart', e => {
    const el = e.target.closest(sel); if (!el) return;
    const p = e.touches[0]; sx = p.clientX; sy = p.clientY;
    t = setTimeout(() => { cb(el, sx, sy); if (navigator.vibrate) navigator.vibrate(8); }, 480);
  }, { passive: true });
  const stop = () => clearTimeout(t);
  root.addEventListener('touchmove', e => { const p = e.touches[0]; if (Math.hypot(p.clientX - sx, p.clientY - sy) > 8) stop(); }, { passive: true });
  root.addEventListener('touchend', stop); root.addEventListener('touchcancel', stop);
}

// ── 명령창 ──
let cmdSrc = () => [], cmdSel = 0, cmdList = [];
export function setCommands(fn) { cmdSrc = fn; }
let cmdAsk = null;
/** 친 글을 그대로 물어보는 맨 끝 줄. */
export function setCmdAsk(fn) { cmdAsk = fn; }
let cmdReturn = null;
export function openCmd(q = '') {
  cmdReturn = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  $('#scrim').classList.add('on'); $('#cmd').classList.add('on');
  const inp = $('#cmd input'); inp.value = q; drawCmd(); inp.focus();
}
// 닫으면 찾기 칸의 초점을 놓는다: 숨은 칸에 초점이 남으면 J, K, X 단축키가 글쓰기로 읽혀 먹지 않는다
export function closeCmd() {
  $('#scrim').classList.remove('on'); $('#cmd').classList.remove('on');
  $('#cmd input').blur();
  if (cmdReturn && document.contains(cmdReturn)) cmdReturn.focus({ preventScroll: true });
  cmdReturn = null;
}
function norm(s) { return String(s).toLowerCase().replace(/\s+/g, ''); }
function drawCmd() {
  const q = norm($('#cmd input').value);
  cmdList = cmdSrc().filter(c => !q || norm(c.label + ' ' + (c.hint || '') + ' ' + (c.words || '')).includes(q)).slice(0, 40);
  const raw = $('#cmd input').value.trim();
  if (raw.length >= 2 && cmdAsk) cmdList.push(cmdAsk(raw));
  cmdSel = 0;
  const groups = [];
  for (const c of cmdList) { const g = groups.find(x => x.name === c.group); g ? g.items.push(c) : groups.push({ name: c.group, items: [c] }); }
  let i = 0;
  $('#cmd .res').innerHTML = cmdList.length ? groups.map(g => `<div class="gh">${esc(g.name)}</div>` + g.items.map(c =>
    `<button type="button" class="it" role="option" data-ci="${i}" aria-selected="${i++ === 0}">${ico(c.icon || 'flag')}<span>${esc(c.label)}</span>${c.hint ? `<small>${esc(c.hint)}</small>` : ''}</button>`).join('')).join('')
    : '<div class="empty">맞는 것이 없어요. 대학 이름이나 서류 이름으로 찾아보세요.</div>';
}
function pickCmd(i) { const c = cmdList[i]; if (!c) return; closeCmd(); c.run(); }
document.addEventListener('input', e => { if (e.target.closest('#cmd input')) drawCmd(); });
document.addEventListener('click', e => {
  const b = e.target.closest('#cmd [data-ci]'); if (b) pickCmd(+b.dataset.ci);
  if (e.target.id === 'scrim') { closeCmd(); closeSheet(); }
});
document.addEventListener('keydown', e => {
  if (!$('#cmd').classList.contains('on')) return;
  if (e.isComposing) return;
  const items = $$('#cmd [data-ci]');
  if (e.key === 'Escape') { closeCmd(); e.preventDefault(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    cmdSel = (cmdSel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(items.length, 1);
    items.forEach((b, j) => b.setAttribute('aria-selected', String(j === cmdSel)));
    items[cmdSel]?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') { e.preventDefault(); pickCmd(cmdSel); }
}, true);

// ── 휴대폰 아래 시트 ──
export function openSheet(html) {
  const el = $('#sheet');
  el.innerHTML = `<div class="grab"><i></i></div>${html}`;
  el.scrollTop = 0;
  $('#scrim').classList.add('on'); el.classList.add('on');
}
export function closeSheet() { $('#sheet')?.classList.remove('on'); if (!$('#cmd').classList.contains('on')) $('#scrim').classList.remove('on'); }
export const isPhone = () => matchMedia('(max-width:760px)').matches;
