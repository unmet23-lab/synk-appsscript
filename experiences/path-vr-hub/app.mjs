// SYNK PATH live VR lobby: 6 workplaces, browser-local stamp passport, real-cast audio phrasebook,
// mobile one-tap sharing, and offline booth QR modal.
import { COPY, CARDS, LANGS, pickLang, withLang, reserveHref, lobbySearch } from './copy.mjs?v=2';
import {
  readStamps,
  passportSummary,
  passportCountText,
  passportSubtitle,
  buildPassportCardModel,
  renderPassportCardBlob,
  downloadPassportCard,
} from './passport_card.mjs?v=2';
import { PHRASES, PHRASE_WORKPLACES, PHRASEBOOK_COPY } from './phrases_data.mjs?v=2';
import { buildPhraseSheetModel, renderPhraseSheetBlob, renderQrPosterBlob } from './phrase_card.mjs?v=2';
import { renderQrSvg } from './qr_svg.mjs?v=2';
import { sharePngOrLink, copyTextSafe, triggerBlobDownload, SHARE_LABELS } from './share_kit.mjs?v=2';

export function cardLinks(lang) {
  return Object.fromEntries(CARDS.map((c) => [c.id, withLang(c.href, lang)]));
}

export function publicLobbyUrl(lang) {
  const l = pickLang(lang);
  return l === 'ko' ? 'https://synk.im/path/vr/' : `https://synk.im/path/vr/?lang=${l}`;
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

  const shareBtn = doc.getElementById('btn-share-passport');
  if (shareBtn) {
    shareBtn.textContent = p.shareBtn;
    shareBtn.disabled = !summary.canSave;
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

function renderQrModal(doc, lang) {
  const t = COPY[lang];
  const q = t.qr;
  const url = publicLobbyUrl(lang);

  const openBtn = doc.getElementById('btn-open-qr');
  if (openBtn) openBtn.textContent = q.openBtn;
  const titleEl = doc.getElementById('qr-title');
  if (titleEl) titleEl.textContent = q.title;
  const subEl = doc.getElementById('qr-sub');
  if (subEl) subEl.textContent = q.sub;
  const hintEl = doc.getElementById('qr-scan-hint');
  if (hintEl) hintEl.textContent = q.scanHint;
  const urlEl = doc.getElementById('qr-url-text');
  if (urlEl) urlEl.textContent = url;
  const copyBtn = doc.getElementById('btn-qr-copy');
  if (copyBtn) copyBtn.textContent = q.copyBtn;
  const posterBtn = doc.getElementById('btn-qr-poster');
  if (posterBtn) posterBtn.textContent = q.posterBtn;
  const closeBtn = doc.getElementById('btn-close-qr');
  if (closeBtn) closeBtn.setAttribute('aria-label', q.closeBtn);

  const wrap = doc.getElementById('qr-svg-wrap');
  if (wrap) {
    wrap.innerHTML = renderQrSvg(url, { margin: 2, dark: '#110e0b', light: '#ffffff', label: q.title });
  }
}

function boot() {
  let lang = pickLang(new URLSearchParams(location.search).get('lang'));
  let activeFilter = 'all';
  let activeAudio = null;
  let activePhraseId = null;
  let lastTriggerEl = null;
  const timers = new Map();

  const showToast = (el, text) => {
    if (!el || !text) return;
    el.textContent = text;
    el.hidden = false;
    clearTimeout(timers.get(el));
    timers.set(el, setTimeout(() => { el.hidden = true; }, 2800));
  };

  function stopAudio() {
    if (activeAudio) {
      try {
        activeAudio.pause();
        activeAudio.currentTime = 0;
      } catch {}
    }
    activeAudio = null;
    activePhraseId = null;
    syncPlayButtons();
  }

  function syncPlayButtons() {
    const pb = PHRASEBOOK_COPY[lang];
    document.querySelectorAll('.phrase-card').forEach((card) => {
      const id = card.dataset.phraseId;
      const on = id === activePhraseId;
      card.classList.toggle('is-playing', on);
      const btn = card.querySelector('.phrase-play');
      if (btn) {
        const job = btn.dataset.jobLabel || '';
        const line = btn.dataset.lineKo || '';
        const actionLabel = on ? pb.stop : pb.play;
        btn.textContent = actionLabel;
        btn.setAttribute('aria-label', `${job} ${line} ${actionLabel}`.trim());
      }
    });
  }

  function playPhrase(item) {
    const toastEl = document.getElementById('phrase-toast');
    if (activePhraseId === item.id) {
      stopAudio();
      return;
    }
    stopAudio();
    try {
      const audio = new Audio(item.audio);
      activeAudio = audio;
      activePhraseId = item.id;
      syncPlayButtons();
      audio.addEventListener('ended', () => {
        if (activeAudio === audio) stopAudio();
      });
      audio.addEventListener('error', () => {
        if (activeAudio === audio) {
          stopAudio();
          showToast(toastEl, PHRASEBOOK_COPY[lang].audioError);
        }
      });
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (activeAudio === audio) {
            stopAudio();
            showToast(toastEl, PHRASEBOOK_COPY[lang].audioError);
          }
        });
      }
    } catch {
      stopAudio();
      showToast(toastEl, PHRASEBOOK_COPY[lang].audioError);
    }
  }

  function renderPhrasebook() {
    const pb = PHRASEBOOK_COPY[lang];
    const links = cardLinks(lang);
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('phrasebook-eyebrow', pb.eyebrow);
    setText('phrasebook-title', pb.title);
    setText('phrasebook-sub', pb.sub);
    setText('btn-save-phrases', pb.saveSheet);
    setText('btn-share-phrases', pb.shareSheet);

    const filterBox = document.getElementById('phrase-filters');
    if (filterBox) {
      filterBox.setAttribute('aria-label', pb.filterAriaLabel);
      filterBox.textContent = '';
      for (const id of PHRASE_WORKPLACES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'phrase-filter';
        btn.dataset.filter = id;
        btn.setAttribute('aria-pressed', id === activeFilter ? 'true' : 'false');
        btn.textContent = id === 'all' ? pb.filterAll : (pb.workplaceNames[id] || id);
        btn.addEventListener('click', () => {
          if (activeFilter === id) return;
          activeFilter = id;
          stopAudio();
          renderPhrasebook();
        });
        filterBox.append(btn);
      }
    }

    const listEl = document.getElementById('phrase-list');
    if (!listEl) return;
    listEl.textContent = '';
    const items = activeFilter === 'all' ? PHRASES : PHRASES.filter((x) => x.workplace === activeFilter);
    for (const item of items) {
      const card = document.createElement('article');
      card.className = 'phrase-card';
      card.dataset.phraseId = item.id;
      if (activePhraseId === item.id) card.classList.add('is-playing');

      const meta = document.createElement('div');
      meta.className = 'phrase-meta';
      const job = document.createElement('span');
      job.className = 'phrase-job';
      job.textContent = pb.workplaceNames[item.workplace] || item.workplace;
      const spk = document.createElement('span');
      spk.className = 'phrase-speaker';
      spk.textContent = item.speaker[lang] || item.speaker.ko;
      meta.append(job, spk);

      const ko = document.createElement('p');
      ko.className = 'phrase-ko';
      ko.lang = 'ko';
      ko.textContent = item.ko;

      const mean = document.createElement('p');
      mean.className = 'phrase-meaning';
      mean.textContent = item.meaning[lang] || item.meaning.ko;

      const tip = document.createElement('p');
      tip.className = 'phrase-tip';
      tip.textContent = item.tip[lang] || item.tip.ko;

      const foot = document.createElement('div');
      foot.className = 'phrase-foot';

      const jobName = pb.workplaceNames[item.workplace] || item.workplace;
      const isPlaying = activePhraseId === item.id;
      const playLabel = isPlaying ? pb.stop : pb.play;
      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'phrase-play';
      playBtn.dataset.jobLabel = jobName;
      playBtn.dataset.lineKo = item.ko;
      playBtn.setAttribute('aria-label', `${jobName} ${item.ko} ${playLabel}`.trim());
      playBtn.textContent = playLabel;
      playBtn.addEventListener('click', () => playPhrase(item));

      const go = document.createElement('a');
      go.className = 'phrase-go';
      go.href = links[item.workplace] || '/path/vr/';
      go.setAttribute('aria-label', `${jobName} ${pb.tryScene}`.trim());
      go.textContent = pb.tryScene;

      foot.append(playBtn, go);
      card.append(meta, ko, mean, tip, foot);
      listEl.append(card);
    }
  }

  function applyLang(doc, nextLang) {
    const t = COPY[nextLang];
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
    const links = cardLinks(nextLang);
    doc.querySelectorAll('[data-card-link]').forEach((a) => {
      const href = links[a.dataset.cardLink];
      if (href) a.setAttribute('href', href);
    });
    const grid = doc.getElementById('hub-grid');
    if (grid) grid.setAttribute('aria-label', t.gridLabel);
    const reserve = doc.getElementById('btn-reserve');
    if (reserve) reserve.setAttribute('href', reserveHref(nextLang));
    const sw = doc.getElementById('lang-switch');
    if (sw) {
      sw.setAttribute('aria-label', t.langLabel);
      sw.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === nextLang ? 'true' : 'false'));
    }
    renderPassport(doc, nextLang);
    renderPhrasebook();
    renderQrModal(doc, nextLang);
  }

  function setBackgroundInert(flag) {
    document.querySelectorAll('header.hub-top, main.hub-main').forEach((el) => {
      if ('inert' in el) el.inert = flag;
      if (flag) el.setAttribute('aria-hidden', 'true');
      else el.removeAttribute('aria-hidden');
    });
  }

  function openQrModal(trigger = null) {
    const modal = document.getElementById('qr-modal');
    if (!modal) return;
    lastTriggerEl = trigger || document.activeElement;
    renderQrModal(document, lang);
    modal.hidden = false;
    setBackgroundInert(true);
    const closeBtn = document.getElementById('btn-close-qr');
    if (closeBtn) closeBtn.focus();
  }

  function closeQrModal() {
    const modal = document.getElementById('qr-modal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    setBackgroundInert(false);
    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') lastTriggerEl.focus();
  }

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

  // Passport save & share
  const passportToast = document.getElementById('passport-toast');
  const savePassportBtn = document.getElementById('btn-save-passport');
  if (savePassportBtn) {
    savePassportBtn.addEventListener('click', async () => {
      const stamps = readStamps();
      if (!passportSummary(stamps).canSave) return;
      const model = buildPassportCardModel({ stamps, lang, date: new Date() });
      const res = await downloadPassportCard(model);
      if (res.ok) showToast(passportToast, COPY[lang].passport.savedToast);
    });
  }
  const sharePassportBtn = document.getElementById('btn-share-passport');
  if (sharePassportBtn) {
    sharePassportBtn.addEventListener('click', async () => {
      const stamps = readStamps();
      if (!passportSummary(stamps).canSave || sharePassportBtn.disabled) return;
      sharePassportBtn.disabled = true;
      try {
        const model = buildPassportCardModel({ stamps, lang, date: new Date() });
        const blob = await renderPassportCardBlob(model);
        const res = await sharePngOrLink({
          blob,
          filename: model.filename,
          title: model.title,
          text: model.subline,
          url: publicLobbyUrl(lang),
        });
        const p = COPY[lang].passport;
        const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
        if (res.mode === 'file-share') showToast(passportToast, p.sharedToast);
        else if (res.mode === 'download-and-copy') showToast(passportToast, p.savedAndCopiedToast);
        else if (res.mode === 'download-only') showToast(passportToast, p.savedToast);
        else if (res.mode === 'link-copied') showToast(passportToast, sl.linkCopied);
        else if (res.mode === 'error') showToast(passportToast, sl.shareError);
      } finally {
        sharePassportBtn.disabled = !passportSummary(readStamps()).canSave;
      }
    });
  }

  // Phrasebook save & share
  const phraseToast = document.getElementById('phrase-toast');
  const savePhrasesBtn = document.getElementById('btn-save-phrases');
  if (savePhrasesBtn) {
    savePhrasesBtn.addEventListener('click', async () => {
      const model = buildPhraseSheetModel({ workplace: activeFilter, lang, date: new Date() });
      const blob = await renderPhraseSheetBlob(model);
      const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
      if (blob && triggerBlobDownload(blob, model.filename)) {
        showToast(phraseToast, PHRASEBOOK_COPY[lang].cardSaved);
      } else {
        showToast(phraseToast, sl.shareError);
      }
    });
  }
  const sharePhrasesBtn = document.getElementById('btn-share-phrases');
  if (sharePhrasesBtn) {
    sharePhrasesBtn.addEventListener('click', async () => {
      if (sharePhrasesBtn.disabled) return;
      sharePhrasesBtn.disabled = true;
      try {
        const model = buildPhraseSheetModel({ workplace: activeFilter, lang, date: new Date() });
        const blob = await renderPhraseSheetBlob(model);
        const res = await sharePngOrLink({
          blob,
          filename: model.filename,
          title: model.title,
          text: model.sub,
          url: `${publicLobbyUrl(lang)}#phrasebook`,
        });
        const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
        if (res.mode === 'file-share') showToast(phraseToast, sl.sharedOk);
        else if (res.mode === 'download-and-copy') showToast(phraseToast, sl.savedAndCopied);
        else if (res.mode === 'download-only') showToast(phraseToast, sl.savedOnly);
        else if (res.mode === 'link-copied') showToast(phraseToast, sl.linkCopied);
        else if (res.mode === 'error') showToast(phraseToast, sl.shareError);
      } finally {
        sharePhrasesBtn.disabled = false;
      }
    });
  }

  // QR modal events
  const openQrBtn = document.getElementById('btn-open-qr');
  if (openQrBtn) openQrBtn.addEventListener('click', () => openQrModal(openQrBtn));
  const closeQrBtn = document.getElementById('btn-close-qr');
  if (closeQrBtn) closeQrBtn.addEventListener('click', closeQrModal);
  document.querySelectorAll('[data-qr-close]').forEach((el) => el.addEventListener('click', closeQrModal));
  window.addEventListener('keydown', (e) => {
    const modal = document.getElementById('qr-modal');
    if (!modal || modal.hidden) return;
    if (e.key === 'Escape') {
      closeQrModal();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = [...modal.querySelectorAll('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')];
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  const qrToast = document.getElementById('qr-toast');
  const qrCopyBtn = document.getElementById('btn-qr-copy');
  if (qrCopyBtn) {
    qrCopyBtn.addEventListener('click', async () => {
      const ok = await copyTextSafe(publicLobbyUrl(lang));
      const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
      showToast(qrToast, ok ? COPY[lang].qr.copiedToast : sl.shareError);
    });
  }
  const qrPosterBtn = document.getElementById('btn-qr-poster');
  if (qrPosterBtn) {
    qrPosterBtn.addEventListener('click', async () => {
      const t = COPY[lang];
      const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
      const blob = await renderQrPosterBlob({
        url: publicLobbyUrl(lang),
        title: t.qr.title,
        sub: t.qr.sub,
        scanHint: t.qr.scanHint,
        notice: t.notice,
        lang,
      });
      if (blob && triggerBlobDownload(blob, `synk-path-qr-${lang}.png`)) {
        showToast(qrToast, t.qr.posterSavedToast);
      } else {
        showToast(qrToast, sl.shareError);
      }
    });
  }

  // Auto-open booth QR modal when ?qr=1 is present
  if (new URLSearchParams(location.search).get('qr') === '1') {
    openQrModal(openQrBtn);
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
    filter: () => activeFilter,
    syncPassport: () => renderPassport(document, lang),
    readStamps,
    openQrModal,
    closeQrModal,
    buildPassportCardModel: () => buildPassportCardModel({ stamps: readStamps(), lang, date: new Date() }),
    buildPhraseSheetModel: () => buildPhraseSheetModel({ workplace: activeFilter, lang, date: new Date() }),
  };
}

if (typeof document !== 'undefined' && typeof location !== 'undefined') boot();

export { LANGS };
