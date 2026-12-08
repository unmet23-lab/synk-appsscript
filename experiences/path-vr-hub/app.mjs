// SYNK PATH live VR lobby: 7 workplaces (6 live-action + care interview), browser-local stamp passport,
// 30-second first-workplace explorer & First-Day Card PNG, 21-phrase 0.8x shadowing voice phrasebook,
// mobile one-tap sharing, offline booth QR modal, and expo booth kiosk mode (?booth=1).
import { COPY, CARDS, LANGS, pickLang, withLang, reserveHref, lobbySearch } from './copy.mjs?v=3';
import {
  readStamps,
  passportSummary,
  passportCountText,
  passportSubtitle,
  buildPassportCardModel,
  renderPassportCardBlob,
  downloadPassportCard,
} from './passport_card.mjs?v=3';
import { PHRASES, PHRASE_WORKPLACES, PHRASEBOOK_COPY } from './phrases_data.mjs?v=3';
import { buildPhraseSheetModel, renderPhraseSheetBlob, renderQrPosterBlob } from './phrase_card.mjs?v=3';
import { renderQrSvg } from './qr_svg.mjs?v=3';
import { sharePngOrLink, copyTextSafe, triggerBlobDownload, SHARE_LABELS } from './share_kit.mjs?v=3';
import {
  normalizeSpeed,
  readPracticed,
  markPracticed,
  createShadowRecorder,
} from './shadow_recorder.mjs?v=3';
import { EXPLORER_QUESTIONS, EXPLORER_COPY, matchWorkplaces } from './explorer_data.mjs?v=3';
import { buildExplorerCardModel, renderExplorerCardBlob } from './explorer_card.mjs?v=3';
import { BOOTH_SLIDES, BOOTH_COPY, parseBoothConfig, resetBoothStorage, withBoothParams } from './booth_mode.mjs?v=3';

const ALL_PHRASE_IDS = PHRASES.map((p) => p.id);

export function cardLinks(lang, boothCfg = null) {
  return Object.fromEntries(CARDS.map((c) => [c.id, withBoothParams(withLang(c.href, lang), boothCfg)]));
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
  const boothCfg = parseBoothConfig(location.search);

  let activeFilter = 'all';
  let playbackSpeed = 1;
  let activeAudio = null;
  let activePhraseId = null;
  let activePlayKind = null; // 'scene' | 'mine' | 'compare'
  let compareTimer = null;
  let compareSeq = 0;
  let recordingId = null;
  let explorerAnswers = {};
  let lastTriggerEl = null;
  let boothSlideIdx = 0;
  let boothSlideTimer = null;
  let boothIdleTimer = null;
  let boothVideoReady = false;
  const timers = new Map();

  const showToast = (el, text) => {
    if (!el || !text) return;
    el.textContent = text;
    el.hidden = false;
    clearTimeout(timers.get(el));
    timers.set(el, setTimeout(() => { el.hidden = true; }, 3200));
  };

  const recorder = createShadowRecorder({
    onStateChange({ recordingId: nextRec }) {
      const wasRec = Boolean(recordingId);
      recordingId = nextRec || null;
      syncPhraseStates();
      if (wasRec && !recordingId && boothCfg.enabled) scheduleBoothIdle();
    },
  });

  function stopAudio() {
    const wasPlaying = Boolean(activeAudio || compareTimer);
    compareSeq += 1;
    clearTimeout(compareTimer);
    compareTimer = null;
    if (activeAudio) {
      try {
        activeAudio.pause();
        activeAudio.currentTime = 0;
      } catch {}
    }
    activeAudio = null;
    activePhraseId = null;
    activePlayKind = null;
    syncPhraseStates();
    if (wasPlaying && boothCfg.enabled) scheduleBoothIdle();
  }

  function syncSpeedButtons() {
    const pb = PHRASEBOOK_COPY[lang];
    const group = document.getElementById('phrase-speed-group');
    if (group) group.setAttribute('aria-label', pb.speedLabel);
    document.querySelectorAll('#phrase-speed-group [data-speed]').forEach((btn) => {
      const sp = normalizeSpeed(btn.dataset.speed);
      btn.setAttribute('aria-pressed', sp === playbackSpeed ? 'true' : 'false');
      btn.textContent = sp === 0.8 ? pb.speedSlow : pb.speedNormal;
    });
  }

  function syncPracticedCounter() {
    const pb = PHRASEBOOK_COPY[lang];
    const practiced = readPracticed(ALL_PHRASE_IDS);
    const done = PHRASES.filter((p) => Boolean(practiced[p.id])).length;
    const counterEl = document.getElementById('phrase-practiced-count');
    if (counterEl) {
      counterEl.textContent = pb.practicedProgress
        .replace('{n}', String(done))
        .replace('{total}', String(PHRASES.length));
      counterEl.classList.toggle('has-progress', done > 0);
    }
  }

  function syncPhraseStates() {
    const pb = PHRASEBOOK_COPY[lang];
    const practiced = readPracticed(ALL_PHRASE_IDS);
    syncPracticedCounter();
    document.querySelectorAll('.phrase-card').forEach((card) => {
      const id = card.dataset.phraseId;
      const job = card.dataset.jobLabel || '';
      const line = card.dataset.lineKo || '';
      const isSceneOn = id === activePhraseId && activePlayKind === 'scene';
      const isMineOn = id === activePhraseId && activePlayKind === 'mine';
      const isCompareOn = id === activePhraseId && activePlayKind === 'compare';
      const isRecOn = id === recordingId;
      const hasRec = recorder.hasRecording(id);
      const isPracticed = Boolean(practiced[id]);

      card.classList.toggle('is-playing', id === activePhraseId);
      card.classList.toggle('is-recording', isRecOn);
      card.classList.toggle('is-practiced', isPracticed);

      const practicedPill = card.querySelector('.phrase-practiced-pill');
      if (practicedPill) {
        practicedPill.textContent = pb.practicedBadge;
        practicedPill.hidden = !isPracticed;
      }

      const playBtn = card.querySelector('.phrase-play');
      if (playBtn) {
        const lbl = isSceneOn ? pb.stop : pb.play;
        playBtn.textContent = lbl;
        playBtn.setAttribute('aria-label', `${job} ${line} ${lbl}`.trim());
      }

      const recBtn = card.querySelector('.phrase-record');
      if (recBtn) {
        const lbl = isRecOn ? pb.stopRecord : pb.record;
        recBtn.textContent = lbl;
        recBtn.classList.toggle('is-live', isRecOn);
        recBtn.setAttribute('aria-pressed', isRecOn ? 'true' : 'false');
        recBtn.setAttribute('aria-label', `${job} ${line} ${lbl}`.trim());
      }

      const mineBtn = card.querySelector('.phrase-mine');
      if (mineBtn) {
        mineBtn.hidden = !hasRec;
        const lbl = isMineOn ? pb.stop : pb.playMine;
        mineBtn.textContent = lbl;
        mineBtn.setAttribute('aria-label', `${job} ${line} ${lbl}`.trim());
      }

      const cmpBtn = card.querySelector('.phrase-compare');
      if (cmpBtn) {
        cmpBtn.hidden = !hasRec;
        const lbl = isCompareOn ? pb.comparing : pb.compare;
        cmpBtn.textContent = lbl;
        cmpBtn.setAttribute('aria-label', `${job} ${line} ${lbl}`.trim());
      }
    });
  }

  function playPhrase(item) {
    const toastEl = document.getElementById('phrase-toast');
    if (activePhraseId === item.id && activePlayKind === 'scene') {
      stopAudio();
      return;
    }
    if (recordingId) recorder.stop();
    stopAudio();
    try {
      const audio = new Audio(item.audio);
      audio.playbackRate = playbackSpeed;
      activeAudio = audio;
      activePhraseId = item.id;
      activePlayKind = 'scene';
      syncPhraseStates();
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

  function playMyVoice(item) {
    const toastEl = document.getElementById('phrase-toast');
    const url = recorder.getUrl(item.id);
    if (!url) return;
    if (activePhraseId === item.id && activePlayKind === 'mine') {
      stopAudio();
      return;
    }
    if (recordingId) recorder.stop();
    stopAudio();
    try {
      const audio = new Audio(url);
      activeAudio = audio;
      activePhraseId = item.id;
      activePlayKind = 'mine';
      syncPhraseStates();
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

  function comparePhrase(item) {
    const toastEl = document.getElementById('phrase-toast');
    const myUrl = recorder.getUrl(item.id);
    if (!myUrl) return;
    if (activePhraseId === item.id && activePlayKind === 'compare') {
      stopAudio();
      return;
    }
    if (recordingId) recorder.stop();
    stopAudio();
    const mySeq = compareSeq;
    try {
      const sceneAudio = new Audio(item.audio);
      sceneAudio.playbackRate = playbackSpeed;
      activeAudio = sceneAudio;
      activePhraseId = item.id;
      activePlayKind = 'compare';
      syncPhraseStates();
      sceneAudio.addEventListener('error', () => {
        if (activeAudio === sceneAudio) {
          stopAudio();
          showToast(toastEl, PHRASEBOOK_COPY[lang].audioError);
        }
      });
      sceneAudio.addEventListener('ended', () => {
        if (compareSeq !== mySeq || activeAudio !== sceneAudio) return;
        compareTimer = setTimeout(() => {
          if (compareSeq !== mySeq) return;
          const userUrl = recorder.getUrl(item.id);
          if (!userUrl) { stopAudio(); return; }
          const mine = new Audio(userUrl);
          activeAudio = mine;
          mine.addEventListener('ended', () => {
            if (activeAudio === mine) stopAudio();
          });
          mine.addEventListener('error', () => {
            if (activeAudio === mine) {
              stopAudio();
              showToast(toastEl, PHRASEBOOK_COPY[lang].audioError);
            }
          });
          const pm = mine.play();
          if (pm && typeof pm.catch === 'function') {
            pm.catch(() => { if (activeAudio === mine) stopAudio(); });
          }
        }, 350);
      });
      const p = sceneAudio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (activeAudio === sceneAudio) {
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

  async function toggleRecord(item) {
    const toastEl = document.getElementById('phrase-toast');
    const pb = PHRASEBOOK_COPY[lang];
    if (recordingId === item.id || recorder.getPendingId() === item.id) {
      recorder.stop();
      return;
    }
    stopAudio();
    const res = await recorder.start(item.id);
    if (res.ok) {
      markPracticed(item.id, ALL_PHRASE_IDS);
      syncPhraseStates();
      showToast(toastEl, pb.recordedToast);
    } else if (res.reason === 'cancelled') {
      return;
    } else if (res.reason === 'denied') {
      showToast(toastEl, pb.micDenied);
    } else if (res.reason === 'unsupported' || res.reason === 'unavailable') {
      showToast(toastEl, pb.micUnsupported);
    } else {
      showToast(toastEl, pb.micError);
    }
  }

  function renderPhrasebook() {
    const pb = PHRASEBOOK_COPY[lang];
    const links = cardLinks(lang, boothCfg);
    const practiced = readPracticed(ALL_PHRASE_IDS);
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('phrasebook-eyebrow', pb.eyebrow);
    setText('phrasebook-title', pb.title);
    setText('phrasebook-sub', pb.sub);
    setText('btn-save-phrases', pb.saveSheet);
    setText('btn-share-phrases', pb.shareSheet);
    setText('phrase-mic-privacy', pb.micPrivacy);
    syncSpeedButtons();
    syncPracticedCounter();

    const filterBox = document.getElementById('phrase-filters');
    if (filterBox) {
      const focusedFilter = filterBox.contains(document.activeElement) ? document.activeElement?.dataset?.filter || null : null;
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
          if (recordingId) recorder.stop();
          renderPhrasebook();
        });
        filterBox.append(btn);
      }
      if (focusedFilter) {
        const nextBtn = filterBox.querySelector(`[data-filter="${focusedFilter}"]`);
        if (nextBtn) nextBtn.focus();
      }
    }

    const listEl = document.getElementById('phrase-list');
    if (!listEl) return;
    listEl.textContent = '';
    const items = activeFilter === 'all' ? PHRASES : PHRASES.filter((x) => x.workplace === activeFilter);
    for (const item of items) {
      const jobName = pb.workplaceNames[item.workplace] || item.workplace;
      const card = document.createElement('article');
      card.className = 'phrase-card';
      card.dataset.phraseId = item.id;
      card.dataset.jobLabel = jobName;
      card.dataset.lineKo = item.ko;
      if (activePhraseId === item.id) card.classList.add('is-playing');
      if (recordingId === item.id) card.classList.add('is-recording');
      if (practiced[item.id]) card.classList.add('is-practiced');

      const meta = document.createElement('div');
      meta.className = 'phrase-meta';
      const metaLeft = document.createElement('div');
      metaLeft.className = 'phrase-meta-left';
      const job = document.createElement('span');
      job.className = 'phrase-job';
      job.textContent = jobName;
      const pill = document.createElement('span');
      pill.className = 'phrase-practiced-pill';
      pill.textContent = pb.practicedBadge;
      pill.hidden = !practiced[item.id];
      metaLeft.append(job, pill);

      const spk = document.createElement('span');
      spk.className = 'phrase-speaker';
      spk.textContent = item.speaker[lang] || item.speaker.ko;
      meta.append(metaLeft, spk);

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

      const audioRow = document.createElement('div');
      audioRow.className = 'phrase-audio-row';

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'phrase-play';
      const playLbl = activePhraseId === item.id && activePlayKind === 'scene' ? pb.stop : pb.play;
      playBtn.textContent = playLbl;
      playBtn.setAttribute('aria-label', `${jobName} ${item.ko} ${playLbl}`.trim());
      playBtn.addEventListener('click', () => playPhrase(item));

      const recBtn = document.createElement('button');
      recBtn.type = 'button';
      recBtn.className = 'phrase-record';
      const isRecOn = recordingId === item.id;
      const recLbl = isRecOn ? pb.stopRecord : pb.record;
      recBtn.textContent = recLbl;
      recBtn.classList.toggle('is-live', isRecOn);
      recBtn.setAttribute('aria-pressed', isRecOn ? 'true' : 'false');
      recBtn.setAttribute('aria-label', `${jobName} ${item.ko} ${recLbl}`.trim());
      recBtn.addEventListener('click', () => { void toggleRecord(item); });

      const mineBtn = document.createElement('button');
      mineBtn.type = 'button';
      mineBtn.className = 'phrase-mine';
      mineBtn.hidden = !recorder.hasRecording(item.id);
      const mineLbl = activePhraseId === item.id && activePlayKind === 'mine' ? pb.stop : pb.playMine;
      mineBtn.textContent = mineLbl;
      mineBtn.setAttribute('aria-label', `${jobName} ${item.ko} ${mineLbl}`.trim());
      mineBtn.addEventListener('click', () => playMyVoice(item));

      const cmpBtn = document.createElement('button');
      cmpBtn.type = 'button';
      cmpBtn.className = 'phrase-compare';
      cmpBtn.hidden = !recorder.hasRecording(item.id);
      const cmpLbl = activePhraseId === item.id && activePlayKind === 'compare' ? pb.comparing : pb.compare;
      cmpBtn.textContent = cmpLbl;
      cmpBtn.setAttribute('aria-label', `${jobName} ${item.ko} ${cmpLbl}`.trim());
      cmpBtn.addEventListener('click', () => comparePhrase(item));

      audioRow.append(playBtn, recBtn, mineBtn, cmpBtn);

      const go = document.createElement('a');
      go.className = 'phrase-go';
      go.href = links[item.workplace] || '/path/vr/';
      go.setAttribute('aria-label', `${jobName} ${pb.tryScene}`.trim());
      go.textContent = pb.tryScene;

      foot.append(audioRow, go);
      card.append(meta, ko, mean, tip, foot);
      listEl.append(card);
    }
  }

  function renderExplorer() {
    const ex = EXPLORER_COPY[lang];
    const hub = COPY[lang];
    const links = cardLinks(lang, boothCfg);
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('explorer-eyebrow', ex.eyebrow);
    setText('explorer-title', ex.title);
    setText('explorer-sub', ex.sub);
    setText('btn-explorer-reset', ex.resetBtn);
    setText('explorer-result-title', ex.resultLabel);
    setText('explorer-result-sub', ex.resultSub);
    setText('btn-save-explorer', ex.saveCardBtn);
    setText('btn-share-explorer', ex.shareCardBtn);

    const matched = matchWorkplaces(explorerAnswers);
    setText('explorer-step', ex.stepHint.replace('{n}', String(matched.answered)));
    const resetBtn = document.getElementById('btn-explorer-reset');
    const resetWasFocused = Boolean(resetBtn && document.activeElement === resetBtn);
    if (resetBtn) resetBtn.hidden = matched.answered === 0;

    const qWrap = document.getElementById('explorer-questions');
    if (qWrap) {
      const focusedOpt = qWrap.contains(document.activeElement)
        ? { q: document.activeElement?.dataset?.exQ || null, opt: document.activeElement?.dataset?.exOpt || null }
        : null;
      qWrap.textContent = '';
      for (const q of EXPLORER_QUESTIONS) {
        const qCopy = ex.questions[q.id];
        const block = document.createElement('div');
        block.className = 'explorer-q';
        const prompt = document.createElement('p');
        prompt.className = 'explorer-prompt';
        prompt.textContent = qCopy.prompt;
        const optRow = document.createElement('div');
        optRow.className = 'explorer-opts';
        optRow.setAttribute('role', 'group');
        optRow.setAttribute('aria-label', qCopy.prompt);
        for (const opt of q.options) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'explorer-opt';
          btn.dataset.exQ = q.id;
          btn.dataset.exOpt = opt.id;
          const active = explorerAnswers[q.id] === opt.id;
          btn.setAttribute('aria-pressed', active ? 'true' : 'false');
          btn.textContent = qCopy.options[opt.id];
          btn.addEventListener('click', () => {
            explorerAnswers = { ...explorerAnswers, [q.id]: opt.id };
            renderExplorer();
          });
          optRow.append(btn);
        }
        block.append(prompt, optRow);
        qWrap.append(block);
      }
      if (focusedOpt && focusedOpt.q && focusedOpt.opt) {
        const nextOpt = qWrap.querySelector(`[data-ex-q="${focusedOpt.q}"][data-ex-opt="${focusedOpt.opt}"]`);
        if (nextOpt) nextOpt.focus();
      } else if (resetWasFocused && matched.answered === 0) {
        const firstOpt = qWrap.querySelector('.explorer-opt');
        if (firstOpt) firstOpt.focus();
      }
    }

    const resWrap = document.getElementById('explorer-result');
    const picksWrap = document.getElementById('explorer-picks');
    if (!resWrap || !picksWrap) return;
    resWrap.hidden = !matched.complete;
    picksWrap.textContent = '';
    if (!matched.complete) return;

    matched.picks.forEach((jobId, idx) => {
      const cardInfo = hub.cards[jobId];
      if (!cardInfo) return;
      const box = document.createElement('article');
      box.className = 'explorer-pick';
      box.dataset.pickJob = jobId;

      const badge = document.createElement('span');
      badge.className = 'explorer-pick-badge';
      badge.textContent = `0${idx + 1}  ${cardInfo.badge}`;

      const title = document.createElement('h4');
      title.className = 'explorer-pick-title';
      title.textContent = cardInfo.title;

      const place = document.createElement('p');
      place.className = 'explorer-pick-place';
      place.textContent = cardInfo.place;

      const reason = document.createElement('p');
      reason.className = 'explorer-pick-reason';
      reason.textContent = ex.reasons[jobId] || '';

      const link = document.createElement('a');
      link.className = 'explorer-pick-cta';
      link.href = links[jobId] || '/path/vr/';
      link.textContent = `${cardInfo.title} ${ex.openBtn}`;

      box.append(badge, title, place, reason, link);
      picksWrap.append(box);
    });
  }

  function renderBoothUi() {
    const bar = document.getElementById('booth-bar');
    if (bar) bar.hidden = !boothCfg.enabled;
    const bc = BOOTH_COPY[lang];
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('booth-badge', bc.barBadge);
    setText('booth-info', bc.barInfo.replace('{sec}', String(boothCfg.idleSec)));
    setText('btn-booth-attract', bc.attractBtn);
    setText('btn-booth-reset', bc.resetBtn);
    setText('booth-attract-tag', bc.attractTag);
    setText('booth-attract-title', bc.attractTitle);
    setText('booth-attract-sub', bc.attractSub);
    setText('btn-booth-start', bc.attractTap);
    setText('booth-qr-hint', bc.attractQrHint);
    const url = publicLobbyUrl(lang);
    setText('booth-qr-url', url);
    const overlay = document.getElementById('booth-attract');
    if (overlay) overlay.setAttribute('aria-label', bc.attractDialogLabel);
    const qrWrap = document.getElementById('booth-qr-svg');
    if (qrWrap) {
      qrWrap.innerHTML = renderQrSvg(url, { margin: 2, dark: '#110e0b', light: '#ffffff', label: COPY[lang].qr.title });
    }
    syncBoothSlide();
  }

  function syncBoothSlide() {
    const slide = BOOTH_SLIDES[boothSlideIdx % BOOTH_SLIDES.length];
    const img = document.getElementById('booth-slide-img');
    const pill = document.getElementById('booth-slide-pill');
    const cardInfo = COPY[lang].cards[slide.id];
    if (img) img.setAttribute('src', slide.img);
    if (pill && cardInfo) pill.textContent = `${cardInfo.title} | ${cardInfo.place}`;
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
    const boothOverlay = document.getElementById('booth-attract');
    if (!boothOverlay || boothOverlay.hidden) setBackgroundInert(false);
    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') lastTriggerEl.focus();
  }

  function resetForNextVisitor({ showNotice = true } = {}) {
    stopAudio();
    if (recordingId) recorder.stop();
    recorder.clearAll();
    resetBoothStorage();
    explorerAnswers = {};
    activeFilter = 'all';
    playbackSpeed = 1;
    closeQrModal();
    renderPassport(document, lang);
    renderExplorer();
    renderPhrasebook();
    if (showNotice) showToast(document.getElementById('passport-toast'), BOOTH_COPY[lang].resetToast);
    try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch {}
  }

  function isVisitorActiveMedia() {
    return Boolean(recordingId || activeAudio || compareTimer || recorder.isBusy());
  }

  function openBoothAttract({ clearVisitor = true } = {}) {
    const overlay = document.getElementById('booth-attract');
    if (!overlay) return;
    clearTimeout(boothIdleTimer);
    boothIdleTimer = null;
    if (clearVisitor) {
      resetForNextVisitor({ showNotice: false });
    } else {
      stopAudio();
      if (recordingId || recorder.isBusy()) recorder.stop();
      closeQrModal();
    }
    renderBoothUi();
    overlay.hidden = false;
    setBackgroundInert(true);
    clearInterval(boothSlideTimer);
    boothSlideTimer = setInterval(() => {
      boothSlideIdx = (boothSlideIdx + 1) % BOOTH_SLIDES.length;
      syncBoothSlide();
    }, 4500);
    const vid = document.getElementById('booth-loop-video');
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (vid && !reduced) {
      if (!vid.getAttribute('src')) {
        vid.setAttribute('src', 'assets/promo/booth_loop.mp4');
        vid.addEventListener('loadeddata', () => {
          boothVideoReady = true;
          vid.classList.add('is-ready');
        }, { once: true });
        vid.addEventListener('error', () => {
          boothVideoReady = false;
          vid.classList.remove('is-ready');
        }, { once: true });
      }
      if (boothVideoReady) vid.classList.add('is-ready');
      try {
        const pv = vid.play();
        if (pv && typeof pv.catch === 'function') pv.catch(() => {});
      } catch {}
    }
    const startBtn = document.getElementById('btn-booth-start');
    if (startBtn) startBtn.focus();
  }

  function closeBoothAttract({ resetVisitor = true } = {}) {
    const overlay = document.getElementById('booth-attract');
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    clearInterval(boothSlideTimer);
    boothSlideTimer = null;
    const vid = document.getElementById('booth-loop-video');
    if (vid) {
      try { vid.pause(); } catch {}
    }
    setBackgroundInert(false);
    if (resetVisitor) resetForNextVisitor({ showNotice: true });
    const bar = document.getElementById('booth-bar');
    const focusTarget = (bar && !bar.hidden ? document.getElementById('btn-booth-reset') : null)
      || document.getElementById('btn-open-qr');
    if (focusTarget && typeof focusTarget.focus === 'function') focusTarget.focus();
    scheduleBoothIdle();
  }

  function scheduleBoothIdle() {
    if (!boothCfg.enabled) return;
    clearTimeout(boothIdleTimer);
    boothIdleTimer = setTimeout(() => {
      const overlay = document.getElementById('booth-attract');
      if (!overlay || !overlay.hidden) return;
      if (isVisitorActiveMedia()) {
        scheduleBoothIdle();
        return;
      }
      openBoothAttract({ clearVisitor: true });
    }, boothCfg.idleSec * 1000);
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
    const links = cardLinks(nextLang, boothCfg);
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
    renderExplorer();
    renderPhrasebook();
    renderQrModal(doc, nextLang);
    renderBoothUi();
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

  // Phrasebook speed toggle
  document.querySelectorAll('#phrase-speed-group [data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = normalizeSpeed(btn.dataset.speed);
      if (next === playbackSpeed) return;
      playbackSpeed = next;
      syncSpeedButtons();
      if (activeAudio && (activePlayKind === 'scene' || activePlayKind === 'compare')) {
        try { activeAudio.playbackRate = playbackSpeed; } catch {}
      }
    });
  });

  // Explorer reset & First-Day Card save / share
  const explorerToast = document.getElementById('explorer-toast');
  const explorerResetBtn = document.getElementById('btn-explorer-reset');
  if (explorerResetBtn) {
    explorerResetBtn.addEventListener('click', () => {
      explorerAnswers = {};
      renderExplorer();
    });
  }
  const saveExplorerBtn = document.getElementById('btn-save-explorer');
  if (saveExplorerBtn) {
    saveExplorerBtn.addEventListener('click', async () => {
      const model = buildExplorerCardModel({ answers: explorerAnswers, lang, date: new Date() });
      if (!model.complete) return;
      const blob = await renderExplorerCardBlob(model);
      const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
      if (blob && triggerBlobDownload(blob, model.filename)) {
        showToast(explorerToast, EXPLORER_COPY[lang].cardSavedToast);
      } else {
        showToast(explorerToast, sl.shareError);
      }
    });
  }
  const shareExplorerBtn = document.getElementById('btn-share-explorer');
  if (shareExplorerBtn) {
    shareExplorerBtn.addEventListener('click', async () => {
      if (shareExplorerBtn.disabled) return;
      const model = buildExplorerCardModel({ answers: explorerAnswers, lang, date: new Date() });
      if (!model.complete) return;
      shareExplorerBtn.disabled = true;
      try {
        const blob = await renderExplorerCardBlob(model);
        const res = await sharePngOrLink({
          blob,
          filename: model.filename,
          title: model.title,
          text: model.sub,
          url: publicLobbyUrl(lang),
        });
        const ex = EXPLORER_COPY[lang];
        const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
        if (res.mode === 'file-share') showToast(explorerToast, ex.cardSharedToast);
        else if (res.mode === 'download-and-copy') showToast(explorerToast, ex.cardSavedCopiedToast);
        else if (res.mode === 'download-only') showToast(explorerToast, ex.cardSavedToast);
        else if (res.mode === 'link-copied') showToast(explorerToast, sl.linkCopied);
        else if (res.mode === 'error') showToast(explorerToast, sl.shareError);
      } finally {
        shareExplorerBtn.disabled = false;
      }
    });
  }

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
      const practiced = readPracticed(ALL_PHRASE_IDS);
      const model = buildPhraseSheetModel({ workplace: activeFilter, lang, practiced, date: new Date() });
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
        const practiced = readPracticed(ALL_PHRASE_IDS);
        const model = buildPhraseSheetModel({ workplace: activeFilter, lang, practiced, date: new Date() });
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
      const q = COPY[lang].qr;
      const url = publicLobbyUrl(lang);
      const blob = await renderQrPosterBlob({
        url,
        title: q.title,
        sub: q.sub,
        scanHint: q.scanHint,
        notice: COPY[lang].notice,
        lang,
      });
      const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
      const fname = `synk-path-qr-${lang}.png`;
      if (blob && triggerBlobDownload(blob, fname)) showToast(qrToast, q.posterSavedToast);
      else showToast(qrToast, sl.shareError);
    });
  }

  // Booth kiosk controls & attract overlay
  const boothAttractBtn = document.getElementById('btn-booth-attract');
  if (boothAttractBtn) boothAttractBtn.addEventListener('click', () => openBoothAttract({ clearVisitor: true }));
  const boothResetBtn = document.getElementById('btn-booth-reset');
  if (boothResetBtn) boothResetBtn.addEventListener('click', () => resetForNextVisitor({ showNotice: true }));
  const boothOverlay = document.getElementById('booth-attract');
  if (boothOverlay) {
    boothOverlay.addEventListener('click', () => closeBoothAttract({ resetVisitor: true }));
  }

  window.addEventListener('keydown', (e) => {
    const boothEl = document.getElementById('booth-attract');
    if (boothEl && !boothEl.hidden) {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        closeBoothAttract({ resetVisitor: true });
      }
      return;
    }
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

  if (boothCfg.enabled) {
    let lastActivityAt = 0;
    const markBoothActivity = (throttled = false) => {
      const overlay = document.getElementById('booth-attract');
      if (!overlay || !overlay.hidden) return;
      if (throttled) {
        const now = Date.now();
        if (now - lastActivityAt < 1000) return;
        lastActivityAt = now;
      }
      scheduleBoothIdle();
    };
    for (const evName of ['pointerdown', 'keydown', 'touchstart', 'wheel']) {
      window.addEventListener(evName, () => markBoothActivity(false), { passive: true });
    }
    for (const evName of ['scroll', 'pointermove']) {
      window.addEventListener(evName, () => markBoothActivity(true), { passive: true });
    }
    if (boothCfg.startAttract) openBoothAttract({ clearVisitor: true });
    else scheduleBoothIdle();
  }

  if (new URLSearchParams(location.search).get('qr') === '1' && !boothCfg.startAttract) {
    openQrModal();
  }

  window.addEventListener('storage', () => {
    renderPassport(document, lang);
    syncPhraseStates();
  });
  window.addEventListener('pageshow', () => {
    renderPassport(document, lang);
    syncPhraseStates();
  });
  window.addEventListener('pagehide', () => {
    stopAudio();
    recorder.clearAll();
  });
}

if (typeof document !== 'undefined' && document.getElementById('hub-grid')) {
  boot();
}
