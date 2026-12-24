// SYNK PATH live VR lobby: 8 workplaces (7 live-action + care interview), browser-local stamp passport,
// 30-second first-workplace explorer & First-Day Card PNG, 24-phrase 0.8x shadowing voice phrasebook
// with commute auto-play & blind listening drill, mobile one-tap sharing, offline expo print kit,
// booth QR modal, expo booth kiosk mode (?booth=1), today's 5-minute shift mission with a 7-day
// streak card, and a classroom pack (big-screen presentation and A4 worksheets) in six languages.
import { COPY, CARDS, LANGS, pickLang, withLang, reserveHref, lobbySearch } from './copy.mjs?v=6';
import {
  readStamps,
  passportSummary,
  passportCountText,
  passportSubtitle,
  buildPassportCardModel,
  renderPassportCardBlob,
  downloadPassportCard,
} from './passport_card.mjs?v=6';
import { PHRASES, PHRASE_WORKPLACES, PHRASEBOOK_COPY } from './phrases_data.mjs?v=6';
import { buildPhraseSheetModel, renderPhraseSheetBlob, renderQrPosterBlob } from './phrase_card.mjs?v=6';
import { renderQrSvg } from './qr_svg.mjs?v=6';
import { sharePngOrLink, copyTextSafe, triggerBlobDownload, SHARE_LABELS } from './share_kit.mjs?v=6';
import {
  normalizeSpeed,
  readPracticed,
  markPracticed,
  createShadowRecorder,
} from './shadow_recorder.mjs?v=6';
import { EXPLORER_QUESTIONS, EXPLORER_COPY, matchWorkplaces } from './explorer_data.mjs?v=6';
import { buildExplorerCardModel, renderExplorerCardBlob } from './explorer_card.mjs?v=6';
import { BOOTH_SLIDES, BOOTH_COPY, HINT_LANG_STORAGE_KEYS, parseBoothConfig, visitorStorage, resetBoothStorage, withBoothParams } from './booth_mode.mjs?v=6';
import { AUTOPLAY_GAP_MS, QUIZ_COPY, buildQuizRound, evaluateQuizPick } from './phrase_quiz.mjs?v=6';
import {
  KIT_COPY,
  KIT_IDLE_PRESETS,
  buildKioskLaunchUrl,
  buildA4PosterModel,
  renderA4PosterBlob,
  buildMiniCardModel,
  renderMiniCardBlob,
} from './expo_kit.mjs?v=6';
import {
  DAILY_COPY,
  syncDailyAuto,
  recordDailyPhrasePlay,
  recordDailyQuizAnswer,
  buildDailyCardModel,
  renderDailyCardBlob,
  dailyLobbyUrl,
} from './daily_mission.mjs?v=6';
import {
  CLASSROOM_COPY,
  pickWeek,
  buildPresentSlides,
  buildWeekWorksheetModel,
  renderWeekWorksheetBlob,
  partnersHref,
} from './classroom_kit.mjs?v=6';

const ALL_PHRASE_IDS = PHRASES.map((p) => p.id);

/** HTML lang value for a page language code; Chinese text here is simplified. */
export function langAttr(code) {
  return code === 'zh' ? 'zh-Hans' : code;
}

export function cardLinks(lang, boothCfg = null) {
  return Object.fromEntries(CARDS.map((c) => [c.id, withBoothParams(withLang(c.href, lang), boothCfg)]));
}

export function publicLobbyUrl(lang) {
  const l = pickLang(lang);
  return l === 'ko' ? 'https://synk.im/path/vr/' : `https://synk.im/path/vr/?lang=${l}`;
}

function renderPassport(doc, lang, storage) {
  const t = COPY[lang];
  const p = t.passport;
  const stamps = readStamps(storage);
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
  // Daily missions default to persistent storage if passed null. Stay stateless when storage is blocked.
  const storage = visitorStorage(boothCfg) ?? { getItem: () => null, setItem() {}, removeItem() {} };

  let activeFilter = 'all';
  let phraseMode = 'browse'; // 'browse' | 'quiz'
  let playbackSpeed = 1;
  let activeAudio = null;
  let activePhraseId = null;
  let activePlayKind = null; // 'scene' | 'mine' | 'compare' | 'autoplay' | 'quiz'
  let compareTimer = null;
  let compareSeq = 0;
  let autoPlayActive = false;
  let autoPlayQueue = [];
  let autoPlayIdx = 0;
  let autoPlayTimer = null;
  let autoPlaySeq = 0;
  let quizSeed = 1;
  let quizRound = [];
  let quizIdx = 0;
  let quizPickedId = null;
  let quizHits = 0;
  let quizAnswered = 0;
  let quizDone = false;
  let kitLang = lang;
  let kitIdleSec = 30;
  let kitStartAttract = true;
  let recordingId = null;
  let explorerAnswers = {};
  let lastTriggerEl = null;
  let boothSlideIdx = 0;
  let boothSlideTimer = null;
  let boothIdleTimer = null;
  let boothVideoReady = false;
  let classWeek = 'week1';
  let classLang = lang;
  let presentSlides = [];
  let presentIdx = 0;
  let presentShowTr = false;
  let presentSpeed = 1;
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

  function syncAutoPlayControls() {
    const qc = QUIZ_COPY[lang];
    const btn = document.getElementById('btn-phrase-autoplay');
    const statusEl = document.getElementById('phrase-autoplay-status');
    if (btn) {
      btn.hidden = phraseMode !== 'browse';
      btn.setAttribute('aria-pressed', autoPlayActive ? 'true' : 'false');
      btn.textContent = autoPlayActive ? qc.autoPlayStopBtn : qc.autoPlayBtn;
    }
    if (statusEl) {
      if (autoPlayActive && autoPlayQueue.length) {
        statusEl.hidden = false;
        statusEl.textContent = qc.autoPlayStatus
          .replace('{cur}', String(Math.min(autoPlayIdx + 1, autoPlayQueue.length)))
          .replace('{total}', String(autoPlayQueue.length))
          .replace('{speed}', playbackSpeed === 0.8 ? '0.8' : '1.0');
      } else {
        statusEl.hidden = true;
        statusEl.textContent = '';
      }
    }
  }

  function stopAutoPlay() {
    const wasActive = autoPlayActive || Boolean(autoPlayTimer);
    autoPlaySeq += 1;
    clearTimeout(autoPlayTimer);
    autoPlayTimer = null;
    autoPlayActive = false;
    autoPlayQueue = [];
    autoPlayIdx = 0;
    syncAutoPlayControls();
    return wasActive;
  }

  function stopAudio({ keepAutoPlay = false } = {}) {
    const wasPlaying = Boolean(activeAudio || compareTimer || autoPlayActive || autoPlayTimer);
    compareSeq += 1;
    clearTimeout(compareTimer);
    compareTimer = null;
    if (!keepAutoPlay) stopAutoPlay();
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
    if (wasPlaying && !autoPlayActive && boothCfg.enabled) scheduleBoothIdle();
  }

  function filteredPhrases() {
    return activeFilter === 'all' ? PHRASES : PHRASES.filter((x) => x.workplace === activeFilter);
  }

  function playAutoPlayItem(index, seq) {
    if (!autoPlayActive || seq !== autoPlaySeq) return;
    const item = autoPlayQueue[index];
    const toastEl = document.getElementById('phrase-toast');
    if (!item) {
      stopAudio();
      showToast(toastEl, QUIZ_COPY[lang].autoPlayDoneToast);
      return;
    }
    autoPlayIdx = index;
    syncAutoPlayControls();
    if (activeAudio) {
      try { activeAudio.pause(); activeAudio.currentTime = 0; } catch {}
    }
    try {
      const audio = new Audio(item.audio);
      audio.playbackRate = playbackSpeed;
      activeAudio = audio;
      activePhraseId = item.id;
      activePlayKind = 'autoplay';
      noteDailyPhrase(item.id);
      syncPhraseStates();
      const card = document.querySelector(`.phrase-card[data-phrase-id="${item.id}"]`);
      if (card && typeof card.scrollIntoView === 'function') {
        try { card.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
      audio.addEventListener('ended', () => {
        if (activeAudio !== audio || !autoPlayActive || seq !== autoPlaySeq) return;
        activeAudio = null;
        if (index + 1 >= autoPlayQueue.length) {
          stopAudio();
          showToast(toastEl, QUIZ_COPY[lang].autoPlayDoneToast);
          return;
        }
        autoPlayTimer = setTimeout(() => {
          autoPlayTimer = null;
          playAutoPlayItem(index + 1, seq);
        }, AUTOPLAY_GAP_MS);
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

  function toggleAutoPlay() {
    if (autoPlayActive) {
      stopAudio();
      return;
    }
    if (recordingId) recorder.stop();
    stopAudio();
    const queue = filteredPhrases();
    if (!queue.length) return;
    phraseMode = 'browse';
    autoPlaySeq += 1;
    autoPlayActive = true;
    autoPlayQueue = queue;
    autoPlayIdx = 0;
    const seq = autoPlaySeq;
    syncModeButtons();
    syncAutoPlayControls();
    playAutoPlayItem(0, seq);
  }

  function syncModeButtons() {
    const qc = QUIZ_COPY[lang];
    const browseBtn = document.getElementById('btn-mode-browse');
    const quizBtn = document.getElementById('btn-mode-quiz');
    const listEl = document.getElementById('phrase-list');
    const quizEl = document.getElementById('phrase-quiz-panel');
    if (browseBtn) {
      browseBtn.textContent = qc.modeBrowseBtn;
      browseBtn.setAttribute('aria-pressed', phraseMode === 'browse' ? 'true' : 'false');
    }
    if (quizBtn) {
      quizBtn.textContent = qc.modeQuizBtn;
      quizBtn.setAttribute('aria-pressed', phraseMode === 'quiz' ? 'true' : 'false');
    }
    if (listEl) listEl.hidden = phraseMode !== 'browse';
    if (quizEl) quizEl.hidden = phraseMode !== 'quiz';
    syncAutoPlayControls();
  }

  function startQuizRound({ nextSeed = false } = {}) {
    if (nextSeed) quizSeed += 1;
    quizRound = buildQuizRound({ phrases: PHRASES, workplace: activeFilter, lang, seed: quizSeed });
    quizIdx = 0;
    quizPickedId = null;
    quizHits = 0;
    quizAnswered = 0;
    quizDone = false;
  }

  function playQuizAudio(item, speed = 1) {
    const toastEl = document.getElementById('phrase-toast');
    if (!item?.audio) return;
    if (recordingId) recorder.stop();
    stopAudio();
    try {
      const audio = new Audio(item.audio);
      audio.playbackRate = normalizeSpeed(speed);
      activeAudio = audio;
      activePhraseId = item.id;
      activePlayKind = 'quiz';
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

  function jumpToShadowPhrase(phrase) {
    if (!phrase) return;
    stopAudio();
    phraseMode = 'browse';
    playbackSpeed = 0.8;
    if (activeFilter !== 'all' && activeFilter !== phrase.workplace) {
      activeFilter = phrase.workplace;
    }
    renderPhrasebook();
    const card = document.querySelector(`.phrase-card[data-phrase-id="${phrase.id}"]`);
    if (card) {
      try { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch {}
      const recBtn = card.querySelector('.phrase-record');
      if (recBtn) recBtn.focus();
    }
  }

  function renderQuizPanel() {
    const panel = document.getElementById('phrase-quiz-panel');
    if (!panel) return;
    if (phraseMode !== 'quiz') {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    if (!quizRound.length) startQuizRound();
    const qc = QUIZ_COPY[lang];
    const pb = PHRASEBOOK_COPY[lang];
    const total = quizRound.length;
    panel.textContent = '';

    const head = document.createElement('div');
    head.className = 'quiz-head';
    const headCopy = document.createElement('div');
    const eye = document.createElement('p');
    eye.className = 'quiz-eyebrow';
    eye.textContent = qc.quizEyebrow;
    const h3 = document.createElement('h3');
    h3.className = 'quiz-title';
    h3.textContent = quizDone ? qc.quizDoneTitle : qc.quizTitle;
    const sub = document.createElement('p');
    sub.className = 'quiz-sub';
    sub.textContent = quizDone
      ? qc.quizDoneBody.replace('{hits}', String(quizHits)).replace('{total}', String(total))
      : qc.quizSub;
    headCopy.append(eye, h3, sub);

    const badges = document.createElement('div');
    badges.className = 'quiz-badges';
    const stepPill = document.createElement('span');
    stepPill.className = 'quiz-pill';
    stepPill.textContent = qc.quizStep.replace('{cur}', String(Math.min(quizIdx + 1, total))).replace('{total}', String(total));
    const hitPill = document.createElement('span');
    hitPill.className = 'quiz-pill';
    hitPill.textContent = qc.quizHits.replace('{hits}', String(quizHits)).replace('{answered}', String(quizAnswered));
    badges.append(stepPill, hitPill);
    head.append(headCopy, badges);
    panel.append(head);

    if (quizDone) {
      const doneRow = document.createElement('div');
      doneRow.className = 'quiz-actions';
      const restartBtn = document.createElement('button');
      restartBtn.id = 'btn-quiz-restart';
      restartBtn.type = 'button';
      restartBtn.className = 'quiz-play-btn';
      restartBtn.textContent = qc.quizRestartBtn;
      restartBtn.addEventListener('click', () => {
        stopAudio();
        startQuizRound({ nextSeed: true });
        renderQuizPanel();
        document.getElementById('btn-quiz-play')?.focus();
      });
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'quiz-slow-btn';
      backBtn.textContent = qc.modeBrowseBtn;
      backBtn.addEventListener('click', () => {
        stopAudio();
        phraseMode = 'browse';
        renderPhrasebook();
        document.getElementById('btn-mode-browse')?.focus();
      });
      doneRow.append(restartBtn, backBtn);
      panel.append(doneRow);
      return;
    }

    const q = quizRound[quizIdx];
    const phrase = q.phrase;
    const audioBar = document.createElement('div');
    audioBar.className = 'quiz-audio-bar';
    const playBtn = document.createElement('button');
    playBtn.id = 'btn-quiz-play';
    playBtn.type = 'button';
    playBtn.className = 'quiz-play-btn';
    playBtn.textContent = quizPickedId ? qc.quizReplayBtn : qc.quizPlayBtn;
    playBtn.addEventListener('click', () => playQuizAudio(phrase, 1));
    const slowBtn = document.createElement('button');
    slowBtn.id = 'btn-quiz-slow';
    slowBtn.type = 'button';
    slowBtn.className = 'quiz-slow-btn';
    slowBtn.textContent = qc.quizSlowBtn;
    slowBtn.addEventListener('click', () => playQuizAudio(phrase, 0.8));
    audioBar.append(playBtn, slowBtn);
    panel.append(audioBar);

    const prompt = document.createElement('p');
    prompt.className = 'quiz-prompt';
    prompt.textContent = qc.quizPrompt;
    panel.append(prompt);

    const choicesBox = document.createElement('div');
    choicesBox.className = 'quiz-choices';
    const phraseById = new Map(PHRASES.map((p) => [p.id, p]));
    for (const ch of q.choices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiz-choice';
      btn.dataset.choiceId = ch.id;
      const livePhrase = phraseById.get(ch.id);
      const jobTag = pb.workplaceNames[ch.workplace] || ch.workplace;
      const liveLabel = livePhrase?.meaning?.[lang] || livePhrase?.meaning?.ko || ch.label;
      btn.textContent = `[${jobTag}] ${liveLabel}`;
      if (quizPickedId) {
        btn.disabled = true;
        if (ch.id === q.correctId) btn.classList.add('is-correct');
        else if (ch.id === quizPickedId) btn.classList.add('is-wrong');
      }
      btn.addEventListener('click', () => {
        if (quizPickedId) return;
        const evalRes = evaluateQuizPick(q, ch.id);
        quizPickedId = ch.id;
        quizAnswered += 1;
        if (evalRes.correct) quizHits += 1;
        recordDailyQuizAnswer({ storage });
        renderDaily();
        renderQuizPanel();
        const nextBtn = document.getElementById('btn-quiz-next');
        if (nextBtn) nextBtn.focus();
      });
      choicesBox.append(btn);
    }
    panel.append(choicesBox);

    if (quizPickedId) {
      const reveal = document.createElement('div');
      reveal.className = 'quiz-reveal';
      const isRight = quizPickedId === q.correctId;
      const fb = document.createElement('p');
      fb.className = `quiz-feedback${isRight ? '' : ' is-miss'}`;
      fb.textContent = isRight ? qc.quizRight : qc.quizWrong;
      const koLine = document.createElement('p');
      koLine.className = 'quiz-reveal-ko';
      koLine.lang = 'ko';
      koLine.textContent = phrase.ko;
      const tipLine = document.createElement('p');
      tipLine.className = 'quiz-reveal-tip';
      tipLine.textContent = phrase.tip[lang] || phrase.tip.ko;

      const actRow = document.createElement('div');
      actRow.className = 'quiz-actions';
      const nextBtn = document.createElement('button');
      nextBtn.id = 'btn-quiz-next';
      nextBtn.type = 'button';
      nextBtn.className = 'quiz-play-btn';
      nextBtn.textContent = quizIdx + 1 < total ? qc.quizNextBtn : qc.quizDoneTitle;
      nextBtn.addEventListener('click', () => {
        stopAudio();
        if (quizIdx + 1 < total) {
          quizIdx += 1;
          quizPickedId = null;
        } else {
          quizDone = true;
        }
        renderQuizPanel();
        const focusAfter = document.getElementById(quizDone ? 'btn-quiz-restart' : 'btn-quiz-play');
        if (focusAfter) focusAfter.focus();
      });
      const shadowBtn = document.createElement('button');
      shadowBtn.id = 'btn-quiz-shadow';
      shadowBtn.type = 'button';
      shadowBtn.className = 'quiz-slow-btn';
      shadowBtn.textContent = qc.quizShadowBtn;
      shadowBtn.addEventListener('click', () => jumpToShadowPhrase(phrase));
      actRow.append(nextBtn, shadowBtn);
      reveal.append(fb, koLine, tipLine, actRow);
      panel.append(reveal);
    }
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
    const practiced = readPracticed(ALL_PHRASE_IDS, storage);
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
    const practiced = readPracticed(ALL_PHRASE_IDS, storage);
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
      noteDailyPhrase(item.id);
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
      markPracticed(item.id, ALL_PHRASE_IDS, storage);
      noteDailyPhrase(item.id);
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
    const practiced = readPracticed(ALL_PHRASE_IDS, storage);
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
    syncModeButtons();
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
          if (phraseMode === 'quiz') startQuizRound({ nextSeed: true });
          else { quizRound = []; quizIdx = 0; quizPickedId = null; quizHits = 0; quizAnswered = 0; quizDone = false; }
          renderPhrasebook();
        });
        filterBox.append(btn);
      }
      if (focusedFilter) {
        const nextBtn = filterBox.querySelector(`[data-filter="${focusedFilter}"]`);
        if (nextBtn) nextBtn.focus();
      }
    }

    if (phraseMode === 'quiz') {
      renderQuizPanel();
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
    document.querySelectorAll('header.hub-top, main.hub-main, footer.foot').forEach((el) => {
      if ('inert' in el) el.inert = flag;
      if (flag) el.setAttribute('aria-hidden', 'true');
      else el.removeAttribute('aria-hidden');
    });
  }

  function renderKitModal() {
    const kc = KIT_COPY[lang];
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('btn-open-kit', kc.openBtn);
    setText('kit-title', kc.modalTitle);
    setText('kit-sub', kc.modalSub);
    setText('kit-print-head', kc.printSectionTitle);
    setText('btn-kit-a4', kc.a4Btn);
    setText('btn-kit-mini', kc.miniBtn);
    setText('kit-kiosk-head', kc.kioskSectionTitle);
    setText('kit-lang-label', kc.langLabel);
    setText('kit-idle-label', kc.idleLabel);
    setText('kit-attract-label', kc.attractLabel);
    setText('btn-kit-copy', kc.copyUrlBtn);
    setText('btn-kit-open', kc.openKioskBtn);
    const closeBtn = document.getElementById('btn-close-kit');
    if (closeBtn) closeBtn.setAttribute('aria-label', COPY[lang].qr.closeBtn);

    document.querySelectorAll('#kit-lang-group [data-kit-lang]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.kitLang === kitLang ? 'true' : 'false');
    });
    document.querySelectorAll('#kit-idle-group [data-kit-idle]').forEach((btn) => {
      const sec = Number(btn.dataset.kitIdle);
      btn.setAttribute('aria-pressed', sec === kitIdleSec ? 'true' : 'false');
      btn.textContent = kc.secUnit.replace('{sec}', String(sec));
    });
    const attractCb = document.getElementById('kit-attract-toggle');
    if (attractCb) attractCb.checked = kitStartAttract;

    const origin = /^https?:/.test(location.origin) ? location.origin : 'https://synk.im';
    const pathname = location.pathname.endsWith('/') ? location.pathname : '/path/vr/';
    const url = buildKioskLaunchUrl({
      origin,
      pathname,
      lang: kitLang,
      idleSec: kitIdleSec,
      startAttract: kitStartAttract,
    });
    const urlEl = document.getElementById('kit-kiosk-url');
    if (urlEl) urlEl.textContent = url;
    const openLink = document.getElementById('btn-kit-open');
    if (openLink) openLink.setAttribute('href', url);
  }

  function syncVisitorDaily() {
    return syncDailyAuto({ storage, stamps: readStamps(storage), practiced: readPracticed(ALL_PHRASE_IDS, storage) });
  }

  function noteDailyPhrase(phraseId) {
    const before = syncVisitorDaily();
    if (!before.phraseIds.includes(phraseId)) return;
    recordDailyPhrasePlay(phraseId, { storage });
    renderDaily();
  }

  function renderDaily() {
    const dc = DAILY_COPY[lang];
    const summary = syncVisitorDaily();
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('daily-eyebrow', dc.eyebrow);
    setText('daily-title', dc.title);
    setText('daily-sub', dc.sub);
    setText('daily-streak', dc.streakBadge.replace('{n}', String(summary.streak)));
    setText('daily-job-label', dc.todayJobLabel);
    setText('daily-job-name', COPY[lang].cards[summary.workplace]?.title || summary.workplace);
    setText('daily-step1-title', dc.step1Title);
    setText('daily-step2-title', dc.step2Title);
    setText('daily-step3-title', dc.step3Title);
    setText('btn-daily-phrases', dc.step1Btn);
    setText('btn-daily-quiz', dc.step2Btn);
    setText('link-daily-shift', dc.step3Btn);
    setText('btn-save-daily', dc.saveCardBtn);
    setText('btn-share-daily', dc.shareCardBtn);
    const sec = document.getElementById('daily-mission-sec');
    if (sec) sec.classList.toggle('is-today-done', summary.allDone);
    const cal = document.getElementById('daily-calendar');
    if (cal) cal.setAttribute('aria-label', dc.calendarLabel);
    document.querySelectorAll('[data-daily-day]').forEach((cell) => {
      const d = Number(cell.dataset.dailyDay);
      const active = d <= summary.calendarActive;
      cell.classList.toggle('is-active', active);
      cell.textContent = dc.dayPrefix.replace('{d}', String(d));
      if (active) {
        const sr = document.createElement('span');
        sr.className = 'sr-only';
        sr.textContent = `, ${dc.stepDone}`;
        cell.append(sr);
      }
    });
    for (const key of ['phrases', 'quiz', 'shift']) {
      const done = Boolean(summary.steps[key]);
      const row = document.querySelector(`[data-daily-step="${key}"]`);
      if (row) row.classList.toggle('is-done', done);
      const status = document.querySelector(`[data-daily-status="${key}"]`);
      if (status) status.textContent = done ? dc.stepDone : dc.stepTodo;
    }
    const shiftLink = document.getElementById('link-daily-shift');
    if (shiftLink) shiftLink.setAttribute('href', cardLinks(lang, boothCfg)[summary.workplace] || '/path/vr/');
    for (const id of ['btn-save-daily', 'btn-share-daily']) {
      const btn = document.getElementById(id);
      if (btn && !btn.dataset.busy) btn.disabled = !summary.canSave;
    }
    return summary;
  }

  function openDailyPractice(mode) {
    const summary = renderDaily();
    if (recordingId) recorder.stop();
    stopAudio();
    activeFilter = summary.workplace;
    if (mode === 'quiz') {
      phraseMode = 'quiz';
      startQuizRound({ nextSeed: true });
    } else {
      phraseMode = 'browse';
      playbackSpeed = 0.8;
      quizRound = [];
      quizIdx = 0;
      quizPickedId = null;
      quizHits = 0;
      quizAnswered = 0;
      quizDone = false;
    }
    renderPhrasebook();
    const target = document.getElementById(mode === 'quiz' ? 'phrase-quiz-panel' : 'phrase-list') || document.getElementById('phrasebook');
    if (target) {
      try { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch {}
    }
    const focusEl = mode === 'quiz'
      ? document.getElementById('btn-quiz-play')
      : document.querySelector('#phrase-list .phrase-play');
    if (focusEl) {
      try { focusEl.focus({ preventScroll: true }); } catch { focusEl.focus(); }
    }
  }

  function currentDailyModel() {
    const summary = renderDaily();
    return buildDailyCardModel({ summary, lang, date: new Date() });
  }

  function renderClassModal() {
    const cc = CLASSROOM_COPY[lang];
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('btn-open-class', cc.openBtn);
    setText('link-partners', cc.partnersBtn);
    setText('class-title', cc.modalTitle);
    setText('class-sub', cc.modalSub);
    setText('class-week-label', cc.weekPickLabel);
    setText('class-lang-label', cc.langPickLabel);
    setText('class-week-title', cc.weekTitles[classWeek]);
    setText('class-flow', cc.weekFlow);
    setText('class-preview-head', cc.previewHead);
    setText('btn-class-present', cc.presentBtn);
    setText('btn-class-worksheet', cc.worksheetBtn);
    setText('link-class-partners', cc.partnersLink);
    const href = partnersHref(lang);
    for (const id of ['link-partners', 'link-class-partners']) {
      const a = document.getElementById(id);
      if (a) a.setAttribute('href', href);
    }
    const closeBtn = document.getElementById('btn-close-class');
    if (closeBtn) closeBtn.setAttribute('aria-label', cc.closeBtn);
    document.querySelectorAll('#class-week-group [data-class-week]').forEach((btn) => {
      const week = pickWeek(btn.dataset.classWeek);
      btn.textContent = cc.weekLabel.replace('{n}', String(week.weekNo));
      btn.setAttribute('aria-pressed', week.id === classWeek ? 'true' : 'false');
    });
    document.querySelectorAll('#class-lang-group [data-class-lang]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.classLang === classLang ? 'true' : 'false');
    });
    const list = document.getElementById('class-preview');
    if (list) {
      list.textContent = '';
      for (const slide of buildPresentSlides({ weekId: classWeek, lang: classLang })) {
        const li = document.createElement('li');
        li.className = 'class-preview-item';
        const job = document.createElement('span');
        job.className = 'class-preview-job';
        job.lang = langAttr(classLang);
        job.textContent = slide.jobName;
        const ko = document.createElement('span');
        ko.className = 'class-preview-ko';
        ko.lang = 'ko';
        ko.textContent = slide.ko;
        const tr = document.createElement('span');
        tr.className = 'class-preview-tr';
        tr.lang = langAttr(classLang);
        tr.textContent = slide.translation;
        li.append(job, ko, tr);
        list.append(li);
      }
    }
  }

  function openClassModal(trigger = null) {
    const modal = document.getElementById('class-modal');
    if (!modal) return;
    closeQrModal({ restoreFocus: false });
    closeKitModal({ restoreFocus: false });
    lastTriggerEl = trigger || document.activeElement;
    classLang = lang;
    renderClassModal();
    stopAudio();
    if (recordingId || recorder.isBusy()) recorder.stop();
    modal.hidden = false;
    setBackgroundInert(true);
    const closeBtn = document.getElementById('btn-close-class');
    if (closeBtn) closeBtn.focus();
  }

  function closeClassModal({ restoreFocus = true } = {}) {
    const modal = document.getElementById('class-modal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (!hasAnyOpenOverlay()) setBackgroundInert(false);
    if (restoreFocus && lastTriggerEl && typeof lastTriggerEl.focus === 'function') lastTriggerEl.focus();
  }

  function renderPresent() {
    const cc = CLASSROOM_COPY[lang];
    const slide = presentSlides[presentIdx];
    if (!slide) return;
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    const modal = document.getElementById('class-present-modal');
    if (modal) modal.setAttribute('aria-label', cc.presentLabel);
    setText('present-week', cc.weekTitles[classWeek]);
    setText('present-step', cc.slideStep.replace('{i}', String(presentIdx + 1)).replace('{n}', String(presentSlides.length)));
    setText('btn-present-exit', cc.slideExitBtn);
    setText('present-job', slide.jobName);
    setText('present-speaker', slide.speaker);
    for (const id of ['present-job', 'present-speaker']) {
      const el = document.getElementById(id);
      if (el) el.lang = langAttr(classLang);
    }
    setText('present-ko', slide.ko);
    const tr = document.getElementById('present-tr');
    if (tr) {
      tr.textContent = slide.translation;
      tr.lang = langAttr(classLang);
      tr.hidden = !presentShowTr;
    }
    // The button that is playing shows the stop wording and reads as pressed; the other one does not.
    const isPlaying = activePlayKind === 'present' && activePhraseId === slide.id;
    const playingSlow = isPlaying && presentSpeed === 0.8;
    const playingNormal = isPlaying && !playingSlow;
    const setToggle = (id, on, text) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = on ? PHRASEBOOK_COPY[lang].stop : text;
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    };
    setToggle('btn-present-play', playingNormal, cc.slidePlayBtn);
    setToggle('btn-present-slow', playingSlow, cc.slideSlowBtn);
    const trBtn = document.getElementById('btn-present-tr');
    if (trBtn) {
      trBtn.textContent = presentShowTr ? cc.slideHideTrBtn : cc.slideToggleTrBtn;
      trBtn.setAttribute('aria-pressed', presentShowTr ? 'true' : 'false');
    }
    setText('btn-present-prev', cc.slidePrevBtn);
    setText('btn-present-next', cc.slideNextBtn);
    const prev = document.getElementById('btn-present-prev');
    const next = document.getElementById('btn-present-next');
    const focused = document.activeElement;
    if (prev) prev.disabled = presentIdx === 0;
    if (next) next.disabled = presentIdx >= presentSlides.length - 1;
    // Reaching the first or last slide disables the focused button; keep focus inside the modal.
    if (focused && (focused === prev || focused === next) && focused.disabled) {
      const other = focused === prev ? next : prev;
      const target = other && !other.disabled ? other : document.getElementById('btn-present-play');
      if (target && typeof target.focus === 'function') target.focus();
    }
    setText('present-keys', cc.slideKeysHint);
    setText('present-qr-hint', cc.slideQrHint);
    setText('present-qr-url', slide.qrUrl);
    const qrWrap = document.getElementById('present-qr-svg');
    if (qrWrap) qrWrap.innerHTML = renderQrSvg(slide.qrUrl, { margin: 2, dark: '#110e0b', light: '#ffffff', label: cc.slideQrHint });
  }

  function playPresentAudio(speed = 1) {
    const slide = presentSlides[presentIdx];
    const toastEl = document.getElementById('class-toast');
    if (!slide?.audio) return;
    if (activePlayKind === 'present' && activePhraseId === slide.id && normalizeSpeed(speed) === presentSpeed) {
      stopAudio();
      renderPresent();
      return;
    }
    stopAudio();
    try {
      const audio = new Audio(slide.audio);
      presentSpeed = normalizeSpeed(speed);
      audio.playbackRate = presentSpeed;
      activeAudio = audio;
      activePhraseId = slide.id;
      activePlayKind = 'present';
      const done = () => {
        if (activeAudio === audio) stopAudio();
        renderPresent();
      };
      audio.addEventListener('ended', done);
      audio.addEventListener('error', () => {
        done();
        showToast(toastEl, PHRASEBOOK_COPY[lang].audioError);
      });
      const p = audio.play();
      if (p && typeof p.catch === 'function') p.catch(done);
    } catch {
      stopAudio();
    }
    renderPresent();
  }

  function goPresent(delta) {
    const next = Math.min(presentSlides.length - 1, Math.max(0, presentIdx + delta));
    if (next === presentIdx) return;
    stopAudio();
    presentIdx = next;
    renderPresent();
  }

  function openPresent() {
    const modal = document.getElementById('class-present-modal');
    if (!modal) return;
    presentSlides = buildPresentSlides({ weekId: classWeek, lang: classLang });
    presentIdx = 0;
    presentShowTr = false;
    const classModal = document.getElementById('class-modal');
    if (classModal) classModal.hidden = true;
    stopAudio();
    if (recordingId || recorder.isBusy()) recorder.stop();
    modal.hidden = false;
    setBackgroundInert(true);
    renderPresent();
    const playBtn = document.getElementById('btn-present-play');
    if (playBtn) playBtn.focus();
  }

  function closePresent() {
    const modal = document.getElementById('class-present-modal');
    if (!modal || modal.hidden) return;
    stopAudio();
    modal.hidden = true;
    const classModal = document.getElementById('class-modal');
    if (classModal) {
      classModal.hidden = false;
      renderClassModal();
      const back = document.getElementById('btn-class-present');
      if (back) back.focus();
    } else if (!hasAnyOpenOverlay()) setBackgroundInert(false);
  }

  function closeClassOverlays() {
    const present = document.getElementById('class-present-modal');
    if (present && !present.hidden) {
      // The class modal is already hidden while presenting, so close both here and release the background.
      stopAudio();
      present.hidden = true;
      const classModal = document.getElementById('class-modal');
      if (classModal) classModal.hidden = true;
      if (!hasAnyOpenOverlay()) setBackgroundInert(false);
      return;
    }
    closeClassModal({ restoreFocus: false });
  }

  function hasAnyOpenOverlay() {
    const ids = ['qr-modal', 'kit-modal', 'class-modal', 'class-present-modal', 'booth-attract'];
    return ids.some((id) => {
      const el = document.getElementById(id);
      return Boolean(el && !el.hidden);
    });
  }

  function openQrModal(trigger = null) {
    const modal = document.getElementById('qr-modal');
    if (!modal) return;
    closeKitModal({ restoreFocus: false });
    closeClassOverlays();
    lastTriggerEl = trigger || document.activeElement;
    renderQrModal(document, lang);
    stopAudio();
    if (recordingId || recorder.isBusy()) recorder.stop();
    modal.hidden = false;
    setBackgroundInert(true);
    const closeBtn = document.getElementById('btn-close-qr');
    if (closeBtn) closeBtn.focus();
  }

  function closeQrModal({ restoreFocus = true } = {}) {
    const modal = document.getElementById('qr-modal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (!hasAnyOpenOverlay()) setBackgroundInert(false);
    if (restoreFocus && lastTriggerEl && typeof lastTriggerEl.focus === 'function') lastTriggerEl.focus();
  }

  function openKitModal(trigger = null) {
    const modal = document.getElementById('kit-modal');
    if (!modal) return;
    closeQrModal({ restoreFocus: false });
    closeClassOverlays();
    lastTriggerEl = trigger || document.activeElement;
    kitLang = lang;
    renderKitModal();
    stopAudio();
    if (recordingId || recorder.isBusy()) recorder.stop();
    modal.hidden = false;
    setBackgroundInert(true);
    const closeBtn = document.getElementById('btn-close-kit');
    if (closeBtn) closeBtn.focus();
  }

  function closeKitModal({ restoreFocus = true } = {}) {
    const modal = document.getElementById('kit-modal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (!hasAnyOpenOverlay()) setBackgroundInert(false);
    if (restoreFocus && lastTriggerEl && typeof lastTriggerEl.focus === 'function') lastTriggerEl.focus();
  }

  function resetForNextVisitor({ showNotice = true } = {}) {
    stopAudio();
    if (recordingId) recorder.stop();
    recorder.clearAll();
    if (boothCfg.enabled) resetBoothStorage(storage);
    explorerAnswers = {};
    activeFilter = 'all';
    phraseMode = 'browse';
    quizRound = [];
    quizIdx = 0;
    quizPickedId = null;
    quizHits = 0;
    quizAnswered = 0;
    quizDone = false;
    playbackSpeed = 1;
    closeQrModal({ restoreFocus: false });
    closeKitModal({ restoreFocus: false });
    closeClassOverlays();
    if (boothCfg?.enabled && boothCfg.baseLang) {
      // The next visitor starts in the kiosk's own language, not the one the last visitor picked.
      lang = pickLang(boothCfg.baseLang);
      applyLang(document, lang);
      try { history.replaceState(null, '', `${location.pathname}${lobbySearch(location.search, lang)}${location.hash}`); } catch {}
    } else {
      renderPassport(document, lang, storage);
      renderDaily();
      renderExplorer();
      renderPhrasebook();
    }
    if (showNotice) showToast(document.getElementById('passport-toast'), BOOTH_COPY[lang].resetToast);
    try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch {}
  }

  function isVisitorActiveMedia() {
    const present = document.getElementById('class-present-modal');
    const presenting = Boolean(present && !present.hidden);
    return Boolean(presenting || recordingId || activeAudio || compareTimer || autoPlayActive || autoPlayTimer || recorder.isBusy());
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
      closeQrModal({ restoreFocus: false });
      closeKitModal({ restoreFocus: false });
      closeClassOverlays();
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
    doc.documentElement.lang = t.htmlLang || langAttr(nextLang);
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
    renderPassport(doc, nextLang, storage);
    renderDaily();
    renderExplorer();
    renderPhrasebook();
    renderQrModal(doc, nextLang);
    renderKitModal();
    renderClassModal();
    const present = doc.getElementById('class-present-modal');
    if (present && !present.hidden) renderPresent();
    renderBoothUi();
  }

  applyLang(document, lang);

  document.querySelectorAll('#lang-switch [data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = pickLang(btn.dataset.lang);
      if (next === lang) return;
      lang = next;
      if (boothCfg.enabled) {
        try { for (const key of HINT_LANG_STORAGE_KEYS) storage.setItem(key, lang); } catch {}
      }
      applyLang(document, lang);
      const url = `${location.pathname}${lobbySearch(location.search, lang)}${location.hash}`;
      try { history.replaceState(null, '', url); } catch {}
    });
  });

  // Phrasebook mode toggle, commute auto-play, and speed toggle
  document.querySelectorAll('#phrase-mode-group [data-phrase-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.phraseMode === 'quiz' ? 'quiz' : 'browse';
      if (next === phraseMode) return;
      stopAudio();
      if (recordingId) recorder.stop();
      phraseMode = next;
      if (phraseMode === 'quiz' && !quizRound.length) startQuizRound();
      renderPhrasebook();
    });
  });

  const autoPlayBtn = document.getElementById('btn-phrase-autoplay');
  if (autoPlayBtn) autoPlayBtn.addEventListener('click', toggleAutoPlay);

  document.querySelectorAll('#phrase-speed-group [data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = normalizeSpeed(btn.dataset.speed);
      if (next === playbackSpeed) return;
      playbackSpeed = next;
      syncSpeedButtons();
      syncAutoPlayControls();
      if (activeAudio && (activePlayKind === 'scene' || activePlayKind === 'compare' || activePlayKind === 'autoplay')) {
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
      const stamps = readStamps(storage);
      if (!passportSummary(stamps).canSave) return;
      const model = buildPassportCardModel({ stamps, lang, date: new Date() });
      const res = await downloadPassportCard(model);
      if (res.ok) showToast(passportToast, COPY[lang].passport.savedToast);
    });
  }
  const sharePassportBtn = document.getElementById('btn-share-passport');
  if (sharePassportBtn) {
    sharePassportBtn.addEventListener('click', async () => {
      const stamps = readStamps(storage);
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
        sharePassportBtn.disabled = !passportSummary(readStamps(storage)).canSave;
      }
    });
  }

  // Phrasebook save & share
  const phraseToast = document.getElementById('phrase-toast');
  const savePhrasesBtn = document.getElementById('btn-save-phrases');
  if (savePhrasesBtn) {
    savePhrasesBtn.addEventListener('click', async () => {
      const practiced = readPracticed(ALL_PHRASE_IDS, storage);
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
        const practiced = readPracticed(ALL_PHRASE_IDS, storage);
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

  // Expo Print Kit & Kiosk Launcher modal events
  const openKitBtn = document.getElementById('btn-open-kit');
  if (openKitBtn) openKitBtn.addEventListener('click', () => openKitModal(openKitBtn));
  const closeKitBtn = document.getElementById('btn-close-kit');
  if (closeKitBtn) closeKitBtn.addEventListener('click', () => closeKitModal());
  document.querySelectorAll('[data-kit-close]').forEach((el) => el.addEventListener('click', () => closeKitModal()));

  document.querySelectorAll('#kit-lang-group [data-kit-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      kitLang = pickLang(btn.dataset.kitLang);
      renderKitModal();
    });
  });
  document.querySelectorAll('#kit-idle-group [data-kit-idle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sec = Number(btn.dataset.kitIdle);
      if (KIT_IDLE_PRESETS.includes(sec)) {
        kitIdleSec = sec;
        renderKitModal();
      }
    });
  });
  const kitAttractCb = document.getElementById('kit-attract-toggle');
  if (kitAttractCb) {
    kitAttractCb.addEventListener('change', () => {
      kitStartAttract = Boolean(kitAttractCb.checked);
      renderKitModal();
    });
  }
  const kitToast = document.getElementById('kit-toast');
  const kitCopyBtn = document.getElementById('btn-kit-copy');
  if (kitCopyBtn) {
    kitCopyBtn.addEventListener('click', async () => {
      const urlEl = document.getElementById('kit-kiosk-url');
      const ok = await copyTextSafe(urlEl ? urlEl.textContent : '');
      const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
      showToast(kitToast, ok ? KIT_COPY[lang].copiedToast : sl.shareError);
    });
  }
  const kitA4Btn = document.getElementById('btn-kit-a4');
  if (kitA4Btn) {
    kitA4Btn.addEventListener('click', async () => {
      if (kitA4Btn.disabled) return;
      kitA4Btn.disabled = true;
      try {
        const model = buildA4PosterModel({ lang: kitLang, date: new Date() });
        const blob = await renderA4PosterBlob(model);
        const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
        if (blob && triggerBlobDownload(blob, model.filename)) showToast(kitToast, KIT_COPY[lang].a4SavedToast);
        else showToast(kitToast, sl.shareError);
      } finally {
        kitA4Btn.disabled = false;
      }
    });
  }
  const kitMiniBtn = document.getElementById('btn-kit-mini');
  if (kitMiniBtn) {
    kitMiniBtn.addEventListener('click', async () => {
      if (kitMiniBtn.disabled) return;
      kitMiniBtn.disabled = true;
      try {
        const model = buildMiniCardModel({ lang: kitLang, date: new Date() });
        const blob = await renderMiniCardBlob(model);
        const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
        if (blob && triggerBlobDownload(blob, model.filename)) showToast(kitToast, KIT_COPY[lang].miniSavedToast);
        else showToast(kitToast, sl.shareError);
      } finally {
        kitMiniBtn.disabled = false;
      }
    });
  }

  // Today's 5-minute shift mission
  const dailyToast = document.getElementById('daily-toast');
  const dailyPhrasesBtn = document.getElementById('btn-daily-phrases');
  if (dailyPhrasesBtn) dailyPhrasesBtn.addEventListener('click', () => openDailyPractice('browse'));
  const dailyQuizBtn = document.getElementById('btn-daily-quiz');
  if (dailyQuizBtn) dailyQuizBtn.addEventListener('click', () => openDailyPractice('quiz'));
  const saveDailyBtn = document.getElementById('btn-save-daily');
  if (saveDailyBtn) {
    saveDailyBtn.addEventListener('click', async () => {
      const model = currentDailyModel();
      if (!model.canSave || saveDailyBtn.dataset.busy) return;
      saveDailyBtn.dataset.busy = '1';
      saveDailyBtn.disabled = true;
      try {
        const blob = await renderDailyCardBlob(model);
        const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
        if (blob && triggerBlobDownload(blob, model.filename)) showToast(dailyToast, DAILY_COPY[lang].savedToast);
        else showToast(dailyToast, sl.shareError);
      } finally {
        delete saveDailyBtn.dataset.busy;
        renderDaily();
      }
    });
  }
  const shareDailyBtn = document.getElementById('btn-share-daily');
  if (shareDailyBtn) {
    shareDailyBtn.addEventListener('click', async () => {
      const model = currentDailyModel();
      if (!model.canSave || shareDailyBtn.dataset.busy) return;
      shareDailyBtn.dataset.busy = '1';
      shareDailyBtn.disabled = true;
      try {
        const blob = await renderDailyCardBlob(model);
        const res = await sharePngOrLink({
          blob,
          filename: model.filename,
          title: model.title,
          text: model.streakLine,
          url: dailyLobbyUrl(lang),
        });
        const dc = DAILY_COPY[lang];
        const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
        if (res.mode === 'file-share') showToast(dailyToast, dc.sharedToast);
        else if (res.mode === 'download-and-copy') showToast(dailyToast, dc.savedCopiedToast);
        else if (res.mode === 'download-only') showToast(dailyToast, dc.savedToast);
        else if (res.mode === 'link-copied') showToast(dailyToast, sl.linkCopied);
        else if (res.mode === 'error') showToast(dailyToast, sl.shareError);
      } finally {
        delete shareDailyBtn.dataset.busy;
        renderDaily();
      }
    });
  }

  // Classroom pack and big-screen presentation
  const openClassBtn = document.getElementById('btn-open-class');
  if (openClassBtn) openClassBtn.addEventListener('click', () => openClassModal(openClassBtn));
  const closeClassBtn = document.getElementById('btn-close-class');
  if (closeClassBtn) closeClassBtn.addEventListener('click', () => closeClassModal());
  document.querySelectorAll('[data-class-close]').forEach((el) => el.addEventListener('click', () => closeClassModal()));
  document.querySelectorAll('#class-week-group [data-class-week]').forEach((btn) => {
    btn.addEventListener('click', () => {
      classWeek = pickWeek(btn.dataset.classWeek).id;
      renderClassModal();
    });
  });
  document.querySelectorAll('#class-lang-group [data-class-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      classLang = pickLang(btn.dataset.classLang);
      renderClassModal();
    });
  });
  const classToast = document.getElementById('class-toast');
  const classPresentBtn = document.getElementById('btn-class-present');
  if (classPresentBtn) classPresentBtn.addEventListener('click', openPresent);
  const classWorksheetBtn = document.getElementById('btn-class-worksheet');
  if (classWorksheetBtn) {
    classWorksheetBtn.addEventListener('click', async () => {
      if (classWorksheetBtn.disabled) return;
      classWorksheetBtn.disabled = true;
      try {
        const model = buildWeekWorksheetModel({ weekId: classWeek, lang: classLang, date: new Date() });
        const blob = await renderWeekWorksheetBlob(model);
        const sl = SHARE_LABELS[lang] || SHARE_LABELS.ko;
        if (blob && triggerBlobDownload(blob, model.filename)) {
          showToast(classToast, CLASSROOM_COPY[lang].worksheetSavedToast.replace('{n}', String(model.weekNo)));
        } else {
          showToast(classToast, sl.shareError);
        }
      } finally {
        classWorksheetBtn.disabled = false;
      }
    });
  }
  const presentPlayBtn = document.getElementById('btn-present-play');
  if (presentPlayBtn) presentPlayBtn.addEventListener('click', () => playPresentAudio(1));
  const presentSlowBtn = document.getElementById('btn-present-slow');
  if (presentSlowBtn) presentSlowBtn.addEventListener('click', () => playPresentAudio(0.8));
  const presentTrBtn = document.getElementById('btn-present-tr');
  if (presentTrBtn) {
    presentTrBtn.addEventListener('click', () => {
      presentShowTr = !presentShowTr;
      renderPresent();
    });
  }
  const presentPrevBtn = document.getElementById('btn-present-prev');
  if (presentPrevBtn) presentPrevBtn.addEventListener('click', () => goPresent(-1));
  const presentNextBtn = document.getElementById('btn-present-next');
  if (presentNextBtn) presentNextBtn.addEventListener('click', () => goPresent(1));
  const presentExitBtn = document.getElementById('btn-present-exit');
  if (presentExitBtn) presentExitBtn.addEventListener('click', closePresent);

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
    const presentModal = document.getElementById('class-present-modal');
    const presentOpen = Boolean(presentModal && !presentModal.hidden);
    if (presentOpen) {
      const onControl = e.target && typeof e.target.closest === 'function' && e.target.closest('button, a');
      if (e.key === 'Escape') {
        e.preventDefault();
        closePresent();
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        goPresent(1);
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goPresent(-1);
        return;
      }
      if ((e.key === ' ' || e.code === 'Space') && !onControl) {
        e.preventDefault();
        playPresentAudio(1);
        return;
      }
    }
    const qrModal = document.getElementById('qr-modal');
    const kitModal = document.getElementById('kit-modal');
    const classModal = document.getElementById('class-modal');
    const activeModal = presentOpen ? presentModal
      : (kitModal && !kitModal.hidden) ? kitModal
        : (classModal && !classModal.hidden) ? classModal
          : ((qrModal && !qrModal.hidden) ? qrModal : null);
    if (!activeModal) return;
    if (e.key === 'Escape') {
      if (activeModal === kitModal) closeKitModal();
      else if (activeModal === classModal) closeClassModal();
      else closeQrModal();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = [...activeModal.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || !activeModal.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !activeModal.contains(document.activeElement))) {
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

  const bootParams = new URLSearchParams(location.search);
  if (bootParams.get('qr') === '1' && !boothCfg.startAttract) {
    openQrModal();
  } else if ((bootParams.get('class') === '1' || location.hash === '#classroom') && !boothCfg.startAttract) {
    openClassModal();
  }

  window.addEventListener('storage', () => {
    renderPassport(document, lang, storage);
    renderDaily();
    syncPhraseStates();
  });
  window.addEventListener('pageshow', () => {
    renderPassport(document, lang, storage);
    renderDaily();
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
