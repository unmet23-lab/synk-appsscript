import { FORM, counting, pageOf } from '/assets/v10/visit-count.js?v=37cff7e301e4';

const ORIGIN = 'https://synk.im';
const PAGES = new Set(['/shift/solio/', '/en/shift/']);
const ACTIONS = new Set([
  'solio_view', 'solio_download', 'solio_file', 'solio_consult', 'solio_task',
  'solio_contact', 'solio_setup', 'solio_marketing', 'solio_company', 'solio_form',
  'solio_cake_try', 'solio_cake_finish', 'solio_cake_consult', 'solio_cake_contact',
]);
const TASKS = { setup: 'solio_setup', marketing: 'solio_marketing', company: 'solio_company' };
const CAKE_PAGE = '/shift/solio/';
const OFF_KEY = 'synk.count.off', SKIP_KEY = 'synk.visit.skip', KEY_PREFIX = 'synk.daily:';
const VIEW_MS = 4000, KST_MS = 9 * 60 * 60 * 1000;

const kstDay = () => new Date(Date.now() + KST_MS).toISOString().slice(0, 10);
const keyOf = (page, name) => `${KEY_PREFIX}${page}:${name}`;
const isVisible = () => !document.prerendering && document.visibilityState === 'visible';
const currentPage = () => {
  try {
    const page = window.location.origin === ORIGIN ? pageOf(window.location.href) : '';
    return PAGES.has(page) ? page : '';
  } catch { return ''; }
};
const hasFlag = (getStore) => {
  try { const s = getStore(); return Boolean(s && (s.getItem(OFF_KEY) === '1' || s.getItem(SKIP_KEY) === '1')); } catch { return false; }
};
const isOptedOut = () => hasFlag(() => window.localStorage) || hasFlag(() => window.sessionStorage);
const canCount = () => {
  try { return !isOptedOut() && Boolean(counting(window, document)); } catch { return false; }
};
const hasSent = (key, day) => {
  try { return window.localStorage?.getItem(key) === day; } catch { return false; }
};

const withLock = (key, fn) => {
  if (navigator.locks?.request) {
    let ran = false;
    try {
      navigator.locks.request(key, () => { ran = true; try { fn(); } catch {} })
        .catch(() => { if (!ran) try { fn(); } catch {} });
      return;
    } catch {}
  }
  try { fn(); } catch {}
};

const send = (page, name) => {
  if (!PAGES.has(page) || !ACTIONS.has(name) || !FORM?.action || !FORM?.record) return;
  const key = keyOf(page, name);
  if (hasSent(key, kstDay()) || !canCount()) return;
  withLock(key, () => {
    if (!canCount()) return;
    const day = kstDay();
    try {
      const s = window.localStorage;
      if (!s || s.getItem(key) === day) return;
      s.setItem(key, day);
      if (s.getItem(key) !== day) return;
    } catch { return; }
    const rollback = () => withLock(key, () => {
      try { if (window.localStorage?.getItem(key) === day) window.localStorage.removeItem(key); } catch {}
    });
    try {
      Promise.resolve(fetch(FORM.action, {
        method: 'POST', mode: 'no-cors', keepalive: true,
        credentials: 'omit', referrerPolicy: 'no-referrer',
        body: new URLSearchParams({ [FORM.record]: JSON.stringify({ 판: 'action-v1', 쪽: page, 행동: name }) }),
      })).catch(rollback);
    } catch { rollback(); }
  });
};

const httpUrl = (raw) => {
  try { const u = new URL(raw, window.location.href); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; }
};

const actionsForLink = (link) => {
  const raw = (link.getAttribute('href') || '').trim();
  if (!raw) return null;
  if (link.matches('a[href="#platform"]')) return ['solio_download'];
  if (link.matches('a[href="#solio-consult"]')) return ['solio_consult'];
  if (link.matches('#solio-consult a.sc-link[data-solio-task]')) {
    const task = TASKS[link.getAttribute('data-solio-task') || ''];
    return task && /^mailto:hello@synk\.im(?:$|[?#])/i.test(raw) ? ['solio_task', 'solio_contact', task] : null;
  }
  if (link.matches('#solio-consult .sc-alt a[href]')) {
    const u = httpUrl(raw);
    return u && u.hostname === 'docs.google.com' && u.pathname.startsWith('/forms/') ? ['solio_form', 'solio_contact'] : null;
  }
  if (link.matches('[data-platform-downloads] a[href]') && !raw.startsWith('#') && link.getAttribute('aria-disabled') !== 'true') {
    return httpUrl(raw) ? ['solio_file'] : null;
  }
  return null;
};

const cakeActionsForClick = (el, type) => {
  const link = el.closest('a[href]');
  if (link) {
    if (link.matches('a[href="#solio-trial"]')) return ['solio_cake_try'];
    if (link.matches('a[href="#solio-workshop"], a[href="#solio-inquiry"]')) return ['solio_cake_consult'];
    if (link.matches('#solio-inquiry a#ws-mail[href^="mailto:hello@synk.im?"]')) return ['solio_cake_consult', 'solio_cake_contact'];
    if (link.matches('#solio-inquiry a#ws-web[href^="https://docs.google.com/forms/"]')) {
      const u = httpUrl(link.getAttribute('href') || '');
      return u && u.protocol === 'https:' && u.hostname === 'docs.google.com' && u.pathname.startsWith('/forms/')
        ? ['solio_cake_consult', 'solio_cake_contact'] : null;
    }
    return null;
  }
  if (type !== 'click') return null;
  const reply = el.closest('#solio-trial button#trial-reply');
  if (reply && !reply.disabled && !isHiddenNode(reply) && !reply.closest('#solio-fit')) {
    return ['solio_cake_try'];
  }
  const use = el.closest('#solio-trial button#trial-use');
  if (use && !use.disabled && !use.matches(':disabled') && !isHiddenNode(use) && !use.closest('#solio-fit')) {
    return ['solio_cake_consult'];
  }
  return el.closest('#solio-inquiry button#ws-copy') ? ['solio_cake_consult'] : null;
};

const isHiddenNode = (node) => {
  if (!node || node.hidden || (typeof node.closest === 'function' && node.closest('[hidden]'))) return true;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    for (let cur = node; cur && cur.nodeType === 1; cur = cur.parentElement) {
      const st = window.getComputedStyle(cur);
      if (st && (st.display === 'none' || st.visibility === 'hidden')) return true;
    }
  }
  return false;
};

const isTrialValidForFinish = (trial) => {
  const results = document.getElementById('trial-results');
  const error = document.getElementById('trial-error');
  const closing = document.getElementById('trial-closing');
  const quote = document.getElementById('trial-quote');
  if (!results || !trial.contains(results) || isHiddenNode(results)) return false;
  if (!error || !trial.contains(error) || !isHiddenNode(error) || Boolean(error.textContent?.trim())) return false;
  if (!closing || !quote || !closing.textContent?.trim() || !quote.textContent?.trim()) return false;
  for (const id of ['trial-units', 'trial-paid', 'trial-cost']) {
    const inp = document.getElementById(id);
    if (!inp || !trial.contains(inp) || inp.getAttribute('aria-invalid') === 'true') return false;
    if (typeof inp.value !== 'string' || inp.value.trim() === '') return false;
  }
  return true;
};

let timerId = 0, shownAt = 0, spentMs = 0, timerDay = '';
const stopTimer = () => { if (timerId) { clearTimeout(timerId); timerId = 0; } };
const pauseTimer = () => {
  stopTimer();
  if (shownAt > 0) { spentMs += Math.max(0, Date.now() - shownAt); shownAt = 0; }
};
const syncTimer = () => {
  const page = currentPage();
  if (!page || !isVisible()) return pauseTimer();
  const day = kstDay();
  if (timerDay !== day) { stopTimer(); timerDay = day; spentMs = 0; shownAt = 0; }
  if (hasSent(keyOf(page, 'solio_view'), day)) return pauseTimer();
  if (timerId) return;
  if (spentMs >= VIEW_MS) { shownAt = 0; return send(page, 'solio_view'); }
  shownAt = Date.now();
  timerId = window.setTimeout(() => {
    timerId = 0; shownAt = 0; timerDay = kstDay(); spentMs = VIEW_MS;
    const p = currentPage();
    if (p && isVisible()) send(p, 'solio_view');
  }, VIEW_MS - spentMs);
};
const markViewNow = (page) => { stopTimer(); shownAt = 0; timerDay = kstDay(); spentMs = VIEW_MS; send(page, 'solio_view'); };

const onInteract = (e) => { const p = e.isTrusted && isVisible() ? currentPage() : ''; if (p) markViewNow(p); };
const onClick = (e) => {
  if (!e.isTrusted || (e.type === 'auxclick' ? e.button !== 1 : (e.button ?? 0) !== 0)) return;
  const page = currentPage();
  const t = e.target;
  const el = page ? (typeof t?.closest === 'function' ? t : t?.parentElement) : null;
  const link = el?.closest?.('a[href]');
  const names = (link ? actionsForLink(link) : null)
    || (page === CAKE_PAGE && typeof el?.closest === 'function' ? cakeActionsForClick(el, e.type) : null);
  if (!names) return;
  markViewNow(page);
  for (const name of names) send(page, name);
};
const onField = (e) => {
  if (!e.isTrusted || currentPage() !== CAKE_PAGE) return;
  const t = e.target;
  if (typeof t?.closest !== 'function' || typeof t.matches !== 'function') return;
  let name = '';
  if (t.matches('#solio-trial input, #solio-trial select') && !t.closest('#solio-fit')) name = 'solio_cake_try';
  else if (e.type === 'change' && t.matches('#solio-inquiry select')) name = 'solio_cake_consult';
  if (!name) return;
  markViewNow(CAKE_PAGE);
  send(CAKE_PAGE, name);
};

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  for (const ev of ['visibilitychange', 'prerenderingchange']) document.addEventListener(ev, syncTimer, { passive: true });
  window.addEventListener('pageshow', syncTimer, { passive: true });
  window.addEventListener('pagehide', pauseTimer, { passive: true });
  for (const ev of ['pointerdown', 'wheel', 'keydown', 'touchstart', 'click']) document.addEventListener(ev, onInteract, { capture: true, passive: true });
  for (const ev of ['click', 'auxclick']) document.addEventListener(ev, onClick, { capture: true, passive: true });
  for (const ev of ['input', 'change']) document.addEventListener(ev, onField, { capture: true, passive: true });
  let activeFinishClick = null;
  document.addEventListener('click', (e) => {
    activeFinishClick = null;
    if (!e.isTrusted || e.defaultPrevented || (e.button ?? 0) !== 0) return;
    const t = e.target;
    const el = typeof t?.closest === 'function' ? t : t?.parentElement;
    const btn = el?.closest?.('#solio-trial button#trial-finish');
    if (!btn || btn.disabled || isHiddenNode(btn) || btn.closest('#solio-fit')) return;
    activeFinishClick = e;
  }, { capture: true, passive: true });
  document.addEventListener('click', (e) => {
    const wasVisible = activeFinishClick === e;
    activeFinishClick = null;
    if (!wasVisible || !e.isTrusted || e.defaultPrevented || (e.button ?? 0) !== 0) return;
    const page = currentPage();
    if (page !== CAKE_PAGE) return;
    const t = e.target;
    const el = typeof t?.closest === 'function' ? t : t?.parentElement;
    const btn = el?.closest?.('#solio-trial button#trial-finish');
    if (!btn || btn.disabled || btn.hidden || btn.closest('#solio-fit')) return;
    const finishWrap = btn.closest('.cw-finish-actions');
    if (isHiddenNode(btn) && (!finishWrap || !finishWrap.hidden || isHiddenNode(finishWrap.parentElement))) return;
    const trial = document.getElementById('solio-trial');
    const complete = document.getElementById('trial-complete');
    const done = document.getElementById('trial-done');
    if (!trial || !complete || !done || !trial.contains(btn) || !trial.contains(complete) || !trial.contains(done)) return;
    if (isHiddenNode(trial) || isHiddenNode(complete)) return;
    if (done.type !== 'checkbox' || !done.checked) return;
    if (!isTrialValidForFinish(trial)) return;
    markViewNow(page);
    send(page, 'solio_cake_try');
    send(page, 'solio_cake_finish');
  }, { passive: true });
  syncTimer();
}
