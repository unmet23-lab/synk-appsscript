// SYNK PATH live VR lobby: language switch and links that keep the chosen language.
import { COPY, CARDS, LANGS, pickLang, withLang, reserveHref, lobbySearch } from './copy.mjs';

/** Card link addresses for a language, keyed by card id. Pure so it can be checked without a page. */
export function cardLinks(lang) {
  return Object.fromEntries(CARDS.map((c) => [c.id, withLang(c.href, lang)]));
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
}

function boot() {
  let lang = pickLang(new URLSearchParams(location.search).get('lang'));
  applyLang(document, lang);

  document.querySelectorAll('#lang-switch [data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = pickLang(btn.dataset.lang);
      if (next === lang) return;
      lang = next;
      applyLang(document, lang);
      const url = `${location.pathname}${lobbySearch(location.search, lang)}${location.hash}`;
      try { history.replaceState(null, '', url); } catch { /* file:// or sandboxed frames */ }
    });
  });

  // A card picture that cannot load leaves only the cinematic gradient behind it.
  document.querySelectorAll('.card-media img').forEach((img) => {
    const hide = () => img.classList.add('is-missing');
    img.addEventListener('error', hide);
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) hide();
  });
}

if (typeof document !== 'undefined' && typeof location !== 'undefined') boot();

export { LANGS };
