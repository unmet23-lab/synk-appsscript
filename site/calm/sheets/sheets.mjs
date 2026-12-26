// 시트의 틀: 소리, 기록, 근거, 도움 전화. 넓은 화면은 오른쪽에서, 휴대폰은 아래에서 나온다.
// 열면 첫 단추로 초점이 가고, 닫으면 열었던 단추로 돌아간다. 휴대폰은 머리를 끌어내려 닫는다.
import { NEAR_COPY, UI_COPY, UX_COPY } from '../core/index.mjs';
import { ICON, NEW_COPY, esc } from '../ui/dom.mjs';
import { mountSound, soundBody } from './sound-sheet.mjs';
import { mountRecords } from './records-sheet.mjs';
import { mountScience } from './science-sheet.mjs';

const CLOSE_MS = 460;

const sheet = (id, title, body, foot = '') => `
  <aside class="sheet" id="${id}" role="dialog" aria-modal="true" aria-labelledby="${id}Title" hidden>
    <header class="sheet-head">
      <span class="sheet-grip" aria-hidden="true"></span>
      <h2 class="sheet-title" id="${id}Title">${esc(title)}</h2>
      <button type="button" class="icon-btn sheet-close" data-close-sheet aria-label="${esc(NEW_COPY.close)}">${ICON.close}</button>
    </header>
    ${body}
    ${foot}
  </aside>`;

/** 읽기만 하는 시트의 몸. 누를 것이 없으므로 몸에 초점이 서야 방향키로 밀 수 있다 */
const reading = (sheetId, id) => `<div class="sheet-body" id="${id}" tabindex="0" role="region" aria-labelledby="${sheetId}Title"></div>`;

/** 도움 전화. PC에서는 눌러도 걸리지 않으니 번호가 글로 보여야 한다 */
const call = ([number, name]) => `<a class="call" href="tel:${number}"><b class="num">${number}</b><span>${esc(name)}</span></a>`;

export const sheetsMarkup = () => `
  <div class="scrim" id="drawerScrim" hidden></div>
  ${sheet('soundDrawer', UX_COPY.soundSpace, `<div class="sheet-body">${soundBody()}</div>`)}
  ${sheet('recordsDrawer', UX_COPY.records, reading('recordsDrawer', 'recordsDrawerBody'), `<p class="sheet-foot">${esc(UX_COPY.weekKept)}</p>`)}
  ${sheet('scienceModal', UI_COPY.scienceButton, reading('scienceModal', 'scienceBody'), `<p class="sheet-foot">${esc(UX_COPY.scienceFooter)}</p>`)}
  ${sheet('nearSheet', NEAR_COPY.title, `<div class="sheet-body">${NEAR_COPY.calls.map(call).join('')}<p class="part-hint">${esc(NEAR_COPY.always)}<br />${esc(NEAR_COPY.limit)}</p></div>`)}`;

export function mountSheets(app) {
  const { root } = app;
  const $ = (s) => root.querySelector(s);
  const nodes = { sound: $('#soundDrawer'), records: $('#recordsDrawer'), science: $('#scienceModal'), near: $('#nearSheet') };
  const scrim = $('#drawerScrim');
  const timers = new Map();
  const low = window.matchMedia('(max-width: 860px) and (orientation: portrait), (max-width: 559px)'); // 시트가 아래에서 오르는 화면(styles/sheets.css와 같은 조건)
  let open = null;
  let opener = null;

  const api = {
    get open() { return open; },
    get low() { return low.matches; },
    show, close,
    sync(state) {
      if (open === 'sound') sound.sync(state);
      if (open === 'records' && state.lastResult) records.sync(); // 기록을 펴 둔 사이에 숨이 끝났다
    },
    syncExpanded() {
      for (const btn of root.querySelectorAll('[data-open-sheet][aria-expanded]')) btn.setAttribute('aria-expanded', String(btn.dataset.openSheet === open));
    },
  };
  app.sheets = api;
  const sound = mountSound(app);
  const records = mountRecords(app);
  const science = mountScience(app);

  function show(target, { from = null } = {}) {
    const kind = target === 'presets' ? 'sound' : target;
    const node = nodes[kind];
    if (!node) return;
    if (open === kind && target !== 'presets') { close(); return; }
    const by = from || (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    app.menus?.hide();
    if (open) close({ restoreFocus: false, keepScrim: true });
    open = kind;
    opener = by;
    root.dataset.sheet = kind;
    clearTimeout(timers.get(node));
    node.style.transform = '';
    node.hidden = false;
    scrim.hidden = false;
    if (kind === 'sound') sound.open(); else if (kind === 'records') records.open(); else if (kind === 'science') science.render(app.protocol());
    requestAnimationFrame(() => {
      if (open !== kind) return; // 첫 장을 그리기 전에 닫았다
      scrim.classList.add('is-open');
      node.classList.add('is-open');
      if (target === 'presets') sound.toPresets(); else node.querySelector('.sheet-close').focus({ preventScroll: true });
    });
    api.syncExpanded();
    app.paint();
    app.hold();
    app.back?.sync();
  }

  function close({ restoreFocus = true, keepScrim = false } = {}) {
    if (!open) return;
    const node = nodes[open];
    if (open === 'records') records.close();
    open = null;
    delete root.dataset.sheet;
    node.classList.remove('is-open');
    node.style.transform = '';
    if (!keepScrim) scrim.classList.remove('is-open');
    timers.set(node, setTimeout(() => {
      if (!node.classList.contains('is-open')) node.hidden = true;
      if (!open) scrim.hidden = true;
    }, CLOSE_MS));
    api.syncExpanded();
    if (restoreFocus) {
      const back = opener && document.contains(opener) && !opener.closest('[inert]') ? opener : app.view === 'done' ? $('#again') : null; // 보는 사이 숨을 다 마쳤으면 끝 화면의 첫 단추로 간다
      back?.focus({ preventScroll: true });
    }
    opener = null;
    app.paint();
    app.wake();
    app.back?.sync();
  }

  scrim.addEventListener('click', () => close());
  root.addEventListener('click', (e) => {
    const go = e.target.closest('[data-open-sheet]');
    if (go) { show(go.dataset.openSheet, { from: app.menus.openerOf(go) }); return; }
    if (e.target.closest('[data-close-sheet]')) close();
  });

  // 시트가 열려 있는 동안 Tab은 그 안에서만 돈다. 글을 눌러 초점이 어디에도 없는 때에도 뒤의 화면으로 나가지 않는다
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !open) return;
    const node = nodes[open];
    const list = Array.from(node.querySelectorAll('button, [href], input, [tabindex="0"]')).filter((n) => !n.disabled && !n.hidden && n.offsetParent !== null);
    if (e.shiftKey) list.reverse();
    const at = document.activeElement;
    if (node.contains(at) && at !== list[list.length - 1]) return;
    e.preventDefault();
    list[0]?.focus();
  });

  for (const node of Object.values(nodes)) {
    const head = node.querySelector('.sheet-head');
    let from = null;
    let at = 0;
    let when = 0;
    let speed = 0;
    head.addEventListener('pointerdown', (e) => {
      if (!low.matches || e.target.closest('button')) return;
      from = at = e.clientY; when = performance.now(); speed = 0;
      node.classList.add('is-dragging');
      head.setPointerCapture?.(e.pointerId);
    });
    head.addEventListener('pointermove', (e) => {
      if (from === null) return;
      const now = performance.now();
      speed = (e.clientY - at) / Math.max(1, now - when);
      at = e.clientY; when = now;
      node.style.transform = `translate3d(0, ${Math.max(0, at - from)}px, 0)`;
    });
    const drop = () => {
      if (from === null) return;
      const gone = at - from > 120 || speed > 0.55;
      from = null;
      node.classList.remove('is-dragging');
      if (gone) close(); else node.style.transform = '';
    };
    head.addEventListener('pointerup', drop);
    head.addEventListener('pointercancel', drop);
  }
  return api;
}
