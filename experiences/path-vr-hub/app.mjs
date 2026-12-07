// SYNK PATH live VR lobby: language switch, links keeping ?lang=, and browser-local stamp passport.
import { COPY, CARDS, LANGS, pickLang, withLang, reserveHref, lobbySearch } from './copy.mjs';
import { readStamps, passportSummary, passportCountText, passportSubtitle, buildPassportCardModel, downloadPassportCard } from './passport_card.mjs';

export function cardLinks(lang) {
  return Object.fromEntries(CARDS.map((c) => [c.id, withLang(c.href, lang)]));
}

function renderPassport(doc, lang) {
  const t = COPY[lang];
  const p = t.passport;
  const stamps = readStamps();
  const summary = passportSummary(stamps);

  const bar = doc.getElementById('passport-bar');
  if (bar) bar.classList.toggle('is-full', summary.allDone);

  const title = doc.getElementById('passport-title');
  if (title) title.textContent = p.title;

  const count = doc.getElementById('passport-count');
  if (count) count.textContent = passportCountText(summary, p);

  const sub = doc.getElementById('passport-sub');
  if (sub) sub.textContent = passportSubtitle(summary, p);

  const saveBtn = doc.getElementById('btn-save-passport');
  if (saveBtn) {
    saveBtn.textContent = p.saveBtn;
    saveBtn.disabled = !summary.canSave;
  }

  const chipsBox = doc.getElementById('passport-chips');
  if (chipsBox) chipsBox.setAttribute('aria-label', p.chipsLabel);

  doc.querySelectorAll('[data-stamp-chip]').forEach((chip) => {
    const id = chip.dataset.stampChip;
    const label = t.cards[id]?.title || '';
    const done = Boolean(stamps[id]);
    const statusText = done ? p.doneBadge : p.pendingBadge;
    chip.classList.toggle('is-done', done);
    chip.textContent = '';
    chip.append(doc.createTextNode(label));
    const sr = doc.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = `, ${statusText}`;
    chip.append(sr);
  });

  doc.querySelectorAll('.hub-card').forEach((card) => {
    const id = card.dataset.card;
    const badge = card.querySelector('[data-stamp-badge]');
    if (!badge) return;
    badge.textContent = p.doneBadge;
    badge.hidden = !stamps[id];
  });
}

function applyLang(doc, lang) {
  const t = COPY[lang];
  doc.documentElement.lang = t.htmlLang;
  doc.title = t.title;
  doc.querySelectorAll('[data-copy]').forEach((el) => {
    const v = t[el.dataset.copy];
    if (typeof v === 'string') el.textContent = v;
  });
  doc.querySelectorAll('.hub-card').forEach((card) => {
    const c = t.cards[card.dataset.card];
    if (!c) return;
    card.querySelectorAll('[data-card-copy]').forEach((el) => {
      const v = c[el.dataset.cardCopy];
      if (typeof v === 'string') el.textContent = v;
    });
  });
  const links = cardLinks(lang);
  doc.querySelectorAll('[data-card-link]').forEach((a) => {
    const href = links[a.dataset.cardLink];
    if (href) a.setAttribute('href', href);
  });
  const grid = doc.getElementById('hub-grid');
  if (grid) grid.setAttribute('aria-label', t.gridLabel);
  const reserve = doc.getElementById('btn-reserve');
  if (reserve) reserve.setAttribute('href', reserveHref(lang));
  const sw = doc.getElementById('lang-switch');
  if (sw) {
    sw.setAttribute('aria-label', t.langLabel);
    sw.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === lang ? 'true' : 'false'));
  }
  renderPassport(doc, lang);
}

function boot() {
  let lang = pickLang(new URLSearchParams(location.search).get('lang'));
  let toastTimer = 0;
  applyLang(document, lang);

  document.querySelectorAll('#lang-switch [data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = pickLang(btn.dataset.lang);
      if (next === lang) return;
      lang = next;
      applyLang(document, lang);
      const url = `${location.pathname}${lobbySearch(location.search, lang)}${location.hash}`;
      try { history.replaceState(null, '', url); } catch {}
    });
  });

  const saveBtn = document.getElementById('btn-save-passport');
  const toastEl = document.getElementById('passport-toast');
  if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
      const stamps = readStamps();
      if (!passportSummary(stamps).canSave) return;
      const model = buildPassportCardModel({ stamps, lang, date: new Date() });
      const res = await downloadPassportCard(model);
      if (res.ok && toastEl) {
        toastEl.textContent = COPY[lang].passport.savedToast;
        toastEl.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2800);
      }
    });
  }

  window.addEventListener('storage', () => renderPassport(document, lang));
  window.addEventListener('pageshow', () => renderPassport(document, lang));

  document.querySelectorAll('.card-media img').forEach((img) => {
    const hide = () => img.classList.add('is-missing');
    img.addEventListener('error', hide);
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) hide();
  });

  window.__SYNK_VR_HUB__ = {
    lang: () => lang,
    syncPassport: () => renderPassport(document, lang),
    readStamps,
    buildPassportCardModel: () => buildPassportCardModel({ stamps: readStamps(), lang, date: new Date() })
  };
}

if (typeof document !== 'undefined' && typeof location !== 'undefined') boot();

export { LANGS };
