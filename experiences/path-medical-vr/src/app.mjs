// SYNK PATH international clinic desk shift: the head coordinator's orientation, then three live-action
// patients (a 10 am allergy chart check, a 40 minute wait claim with no interpreter, a follow-up visit's
// two requests) and her closing words. The film leads; pressure is felt (a hairline, a pulse), not counted.
// Hint languages (Mongolian, English, Vietnamese) sit under the Korean lines for international students.
import { createMedicalState } from './medical_state.mjs';
import { createMedicalStage } from './medical_stage.mjs';
import { createVoiceMic } from './voice_mic.mjs';
import { createVrSfx } from './sfx_vr.mjs';
import { LANGS, LANG_LABELS, LANG_STORAGE_KEY, captionJoined, dockHint, hintUi, initialLang, langTag, normalizeLang } from './hint_lang.mjs?v=2';
import { recordCardSpec, saveRecordCard, shareRecordCard } from './record_card.mjs?v=4';
import {
  PULSE_AT,
  VOICE_STUCK,
  captionLines,
  caseToast,
  currentPropAction,
  debriefView,
  emrTitle,
  hintText,
  orderLabel,
  progressChips,
  shortcutProp,
  shouldRingRushPhone,
  shouldTriggerImpatience,
  tensionLevel,
  voiceStatusText,
  xrPanelSpec
} from './medical_ui.mjs?v=2';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const FAST = params.get('fast') === '1';
const NO_VIDEO = FAST || params.get('novideo') === '1';
const PATIENCE_TICK_MS = 400;
const STAMP_STORAGE_KEY = 'synk-path-vr-stamps';
const ALL_HINT_LANG_KEYS = ['synk-path-airport-hint-lang', 'synk-path-medical-hint-lang', 'synk-path-kbeauty-hint-lang', 'synk-path-cafe-hint-lang', 'synk-path-startup-hint-lang'];

function recordCompletionStamp(jobId, meta = {}) {
  try {
    const raw = localStorage.getItem(STAMP_STORAGE_KEY);
    const prev = raw ? JSON.parse(raw) : {};
    const next = prev && typeof prev === 'object' && !Array.isArray(prev) ? { ...prev } : {};
    const d = new Date();
    const doneAt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    next[jobId] = { doneAt, ...meta };
    localStorage.setItem(STAMP_STORAGE_KEY, JSON.stringify(next));
  } catch {}
}

function readStoredLang() {
  try { return localStorage.getItem(LANG_STORAGE_KEY) || ''; } catch { return ''; }
}

function storeLang(lang) {
  try { localStorage.setItem(LANG_STORAGE_KEY, lang); } catch {}
}

async function boot() {
  const pilot = await (await fetch('data/medical_pilot.json', { cache: 'no-cache' })).json();
  const state = createMedicalState(pilot);
  const sfx = createVrSfx();

  const BOOTH_SESSION_KEY = 'synk-path-vr-booth';
  const boothKiosk = (() => {
    const raw = String(params.get('booth') || '').trim().toLowerCase();
    if (raw === '0' || raw === 'false' || raw === 'off') {
      try { sessionStorage.removeItem(BOOTH_SESSION_KEY); } catch {}
      return null;
    }
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(BOOTH_SESSION_KEY) || 'null'); } catch {}
    if (raw === '1' || raw === 'true' || raw === 'on') {
      const n = Number(params.get('idle'));
      const idleSec = Number.isFinite(n) && n > 0 ? Math.min(300, Math.max(10, Math.round(n))) : 30;
      // Keep the kiosk's own language; a visitor arriving with ?lang= must not replace it.
      const baseLang = saved?.enabled && saved?.baseLang
        ? normalizeLang(saved.baseLang)
        : normalizeLang(params.get('lang') || params.get('hint') || 'ko');
      try { sessionStorage.setItem(BOOTH_SESSION_KEY, JSON.stringify({ enabled: true, idleSec, baseLang })); } catch {}
      return { enabled: true, idleSec, baseLang };
    }
    try {
      if (saved && saved.enabled) {
        const n = Number(saved.idleSec);
        return { enabled: true, idleSec: Number.isFinite(n) && n > 0 ? Math.min(300, Math.max(10, Math.round(n))) : 30, baseLang: normalizeLang(saved.baseLang || 'ko') };
      }
    } catch {}
    return null;
  })();

  let touchBoothIdle = () => {};

  const ui = {
    captions: false,
    captionsChosen: false, // the visitor pressed the caption button themselves
    videoFallback: false,
    muted: false,
    playingClip: null,
    lastPhase: null,
    lastSnap: null,
    activeProp: null,
    hintTimer: 0,
    toastTimer: 0,
    voiceListening: false,
    voiceBusy: '',
    voiceCode: null,
    voiceToken: 0,
    activeVoiceToken: 0,
    voicePhase: null,
    pulsed: {},
    rushPhoneRung: {},
    // At a kiosk the address carries the visitor's own pick (Korean has no ?lang=), so stored picks from earlier visitors are ignored.
    lang: boothKiosk?.enabled
      ? initialLang({ search: location.search, stored: 'ko' })
      : initialLang({ search: location.search, stored: readStoredLang() }),
    saving: false,
    xrPresenting: false
  };

  let stage = null;
  stage = createMedicalStage({
    canvas: $('stage'),
    pilot,
    timeScale: FAST ? 0.12 : 1,
    videoEnabled: !NO_VIDEO,
    onProp: handleProp,
    onXrAction: handleXrAction,
    onVideoFallback: handleVideoFallback,
    onXrState: ({ supported, presenting }) => {
      const btn = $('btn-vr');
      btn.classList.toggle('hidden', !supported);
      btn.setAttribute('aria-pressed', presenting ? 'true' : 'false');
      btn.title = presenting ? '헤드셋 보기 마치기' : '헤드셋으로 보기';
      if (stage) syncXrPanel(state.snapshot());
      ui.xrPresenting = Boolean(presenting);
      touchBoothIdle();
    }
  });

  const voice = createVoiceMic({
    onLevel: (lvl) => $('voice-dock').style.setProperty('--lvl', lvl.toFixed(3)),
    onPartial: (text) => {
      if (!ui.activeVoiceToken || state.snapshot().phase !== ui.voicePhase) return;
      $('voice-live').textContent = text;
      if (stage) syncXrPanel(state.snapshot());
    },
    onModel: (status) => {
      if (status === 'ready' && ui.voiceCode === 'model-loading') ui.voiceCode = null;
      else if (status === 'failed' && (ui.voiceCode === 'model-loading' || ui.voiceListening)) ui.voiceCode = 'model-failed';
      if (state.snapshot().voiceOn) {
        renderVoice(state.snapshot());
        syncXrPanel(state.snapshot());
      }
    },
    onFinal: (result) => handleVoiceFinal(result)
  });

  // ---------- small helpers ----------
  function hint(text, ms = 2600) {
    const el = $('hint');
    el.textContent = text || '';
    el.classList.toggle('show', Boolean(text));
    clearTimeout(ui.hintTimer);
    if (text) ui.hintTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  function toast(text, { badge = true } = {}) {
    const el = $('badge-toast');
    el.textContent = text;
    el.classList.toggle('plain', !badge);
    el.classList.add('show');
    clearTimeout(ui.toastTimer);
    ui.toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
    if (badge) sfx.playBadge();
  }

  // Two lines: the Korean line as filmed, and the visitor's hint language under it.
  function syncCaption(snap = state.snapshot()) {
    const pair = captionLines(snap, ui.captions, pilot, ui.lang);
    const el = $('caption');
    $('caption-ko').textContent = pair.ko;
    $('caption-native').textContent = pair.native;
    $('caption-native').lang = pair.native ? langTag(ui.lang) : '';
    el.classList.toggle('hidden', !pair.ko);
    el.classList.toggle('two-line', Boolean(pair.native));
    stage.setXrCaption(captionJoined(pair));
  }

  function placeNear(el, propId, side) {
    const p = stage.propScreen(propId);
    if (!p) return;
    const r = el.getBoundingClientRect();
    const w = r.width || 260;
    const h = r.height || 240;
    const narrow = window.innerWidth <= 720;
    const minLeft = narrow ? 16 : 64;
    let left = narrow ? (window.innerWidth - w) / 2 : (side === 'right' ? p.x + 24 : p.x - w / 2);
    left = Math.max(minLeft, Math.min(left, narrow ? window.innerWidth - w - 16 : Math.max(minLeft, window.innerWidth * 0.34 - 8), window.innerWidth - w - 16));
    const top = narrow
      ? Math.max(64, window.innerHeight - h - 24)
      : Math.max(64, Math.min(p.y - h / 2, window.innerHeight - h - 24));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  // ---------- render ----------
  function render(snap = state.snapshot()) {
    const prev = ui.lastSnap;
    const phaseChanged = snap.phase !== ui.lastPhase;
    document.body.className = `phase-${snap.phase.replace(/_/g, '-')}${ui.voiceListening ? ' voice-on' : ''}${snap.voiceOn ? ' dock-on' : ''}${snap.voiceOn && dockHint(snap, pilot, ui.lang) ? ' hint-on' : ''}${snap.chartOpen || snap.emrOpen ? ' panel-open' : ''}`;

    // Film: play only when the phase (or the warning) asks for a different clip.
    if (snap.clip !== ui.playingClip) {
      ui.playingClip = snap.clip;
      if (snap.clip) stage.playClip(snap.clip, { onEnded: handleClipEnded, onProgress: handleClipProgress });
      else stage.stopVideo();
    }
    stage.setPoster(snap.poster);
    syncCaption(snap);

    if (snap.activeProp !== ui.activeProp) {
      ui.activeProp = snap.activeProp;
      stage.setActiveProp(snap.activeProp);
    }
    stage.setInteractiveProps(snap.interactiveProps);
    renderPropAction(snap);
    renderChips(snap);
    renderMode(snap);

    $('title-bar').classList.toggle('hidden', snap.phase !== 'title');
    renderDocCard(snap);

    const emr = $('emr-panel');
    const emrWasHidden = emr.classList.contains('hidden');
    emr.classList.toggle('hidden', !snap.emrOpen);
    if (snap.emrOpen) {
      renderOrders(snap);
      if (emrWasHidden) requestAnimationFrame(() => placeNear(emr, 'emr', 'right'));
    }

    $('voice-dock').classList.toggle('hidden', !snap.voiceOn);
    if (snap.voiceOn && phaseChanged) {
      $('voice-live').textContent = '';
      ui.voiceCode = null;
    }
    if (snap.voiceOn) renderVoice(snap);
    if (!snap.voiceOn && (ui.voiceListening || ui.voiceBusy || ui.activeVoiceToken)) {
      ui.activeVoiceToken = 0;
      ui.voicePhase = null;
      ui.voiceListening = false;
      ui.voiceBusy = '';
      void voice.cancel();
    }

    const done = snap.phase === 'complete';
    $('complete-card').classList.toggle('hidden', !done);
    if (done && phaseChanged) {
      clearTimeout(ui.toastTimer);
      $('badge-toast').classList.remove('show');
      recordCompletionStamp('medical', { mode: snap.mode });
      renderDebrief();
      $('done-title')?.focus();
    }

    if (phaseChanged) {
      if (snap.step === 'end') sfx.playSuccess();
      if (snap.step !== prev?.step) stage.setTension(0);
    }
    const t = prev ? caseToast(prev, snap, pilot) : null;
    if (t && !done) toast(t.text, { badge: t.badge });

    ui.lastPhase = snap.phase;
    ui.lastSnap = snap;
    syncXrPanel(snap);
  }

  function renderPropAction(snap) {
    const btn = $('prop-exec-btn');
    const action = currentPropAction(snap);
    btn.classList.toggle('hidden', !action);
    btn.textContent = action ? action.label : '';
    btn.dataset.prop = action ? action.id : '';
  }

  function renderChips(snap) {
    const box = $('progress-chips');
    const view = progressChips(snap);
    box.classList.toggle('hidden', !view);
    const sr = $('progress-chips-text');
    if (!view) {
      if (sr.textContent) sr.textContent = '';
      return;
    }
    if (sr.textContent !== view.label) sr.textContent = view.label;
    box.querySelectorAll('.chip').forEach((el, i) => {
      el.classList.toggle('is-done', view.chips[i].done);
      el.classList.toggle('is-now', view.chips[i].now);
    });
  }

  function renderMode(snap) {
    document.querySelectorAll('.mode-opt').forEach((b) => b.setAttribute('aria-checked', b.dataset.mode === snap.mode ? 'true' : 'false'));
  }

  function renderDocCard(snap) {
    const card = $('doc-card');
    card.classList.toggle('hidden', !snap.chartOpen);
    if (!snap.chartOpen || card.dataset.case === snap.caseId) return;
    card.dataset.case = snap.caseId;
    const doc = snap.docCard;
    $('doc-tag').textContent = doc.tag;
    $('doc-title').textContent = doc.title;
    $('btn-chart-ok').textContent = doc.confirm || '접수표 확인';
    const rows = $('doc-rows');
    rows.textContent = '';
    for (const [k, v] of doc.rows) {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = k;
      dd.textContent = v;
      if (k === '예약 번호') dd.className = 'mono';
      if (k === '알레르기 주의') dd.className = 'alert';
      row.append(dt, dd);
      rows.append(row);
    }
  }

  // Buttons are made once per case and then only updated, so keyboard focus survives a wrong pick.
  function renderOrders(snap) {
    const box = $('emr-orders');
    if (box.dataset.case !== snap.caseId) {
      box.replaceChildren();
      $('emr-perks').replaceChildren();
      box.dataset.case = snap.caseId;
      const title = emrTitle(snap.caseId);
      $('emr-title').textContent = title;
      $('emr-panel').setAttribute('aria-label', title);
    }
    for (const o of snap.orders) {
      let b = box.querySelector(`[data-order="${o.no}"]`);
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.dataset.order = o.no;
        const no = document.createElement('span');
        no.className = 'order-no';
        const st = document.createElement('span');
        st.className = 'order-state';
        const status = document.createElement('span');
        status.className = 'order-status';
        const note = document.createElement('span');
        note.className = 'order-note';
        st.append(status, note);
        b.append(no, st);
        b.addEventListener('click', () => pickOrder(o.no));
        box.append(b);
      }
      b.className = `order-btn${o.selectable ? '' : ' is-locked'}${snap.orderHint?.no === o.no && !snap.orderHint?.perk ? ' is-wrong' : ''}`;
      b.querySelector('.order-no').textContent = o.no;
      b.querySelector('.order-status').textContent = o.status;
      b.querySelector('.order-note').textContent = o.note;
      b.setAttribute('aria-label', orderLabel(o));
      if (snap.orderHint?.no === o.no) b.setAttribute('aria-describedby', 'emr-hint');
      else b.removeAttribute('aria-describedby');
    }
    // Chaewon's two requests: both chips must be on before MD-2302 can be confirmed.
    const perks = $('emr-perks');
    perks.classList.toggle('hidden', !snap.perkOptions.length);
    for (const p of snap.perkOptions) {
      let c = perks.querySelector(`[data-perk="${p.id}"]`);
      if (!c) {
        c = document.createElement('button');
        c.type = 'button';
        c.className = 'perk-chip';
        c.dataset.perk = p.id;
        c.textContent = p.label;
        c.addEventListener('click', () => togglePerk(p.id));
        perks.append(c);
      }
      c.setAttribute('aria-pressed', p.on ? 'true' : 'false');
    }
    $('emr-hint').textContent = snap.orderHint?.text || '';
  }

  function renderVoice(snap) {
    $('voice-prompt').textContent = snap.voicePrompt;
    $('btn-voice-skip').textContent = snap.voiceSkipLabel;
    const orb = $('voice-orb');
    const label = ui.voiceBusy === 'starting'
      ? '마이크 여는 중'
      : ui.voiceBusy === 'processing'
        ? '인식하는 중'
        : ui.voiceListening
          ? '말하기 마침'
          : '말하기 시작';
    orb.setAttribute('aria-pressed', ui.voiceListening ? 'true' : 'false');
    orb.setAttribute('aria-label', label);
    orb.title = label;
    orb.disabled = Boolean(ui.voiceBusy);
    $('voice-label').textContent = label;
    $('voice-status').textContent = voiceStatusText(ui.voiceCode, snap);
    $('btn-voice-skip').classList.toggle('emphasis', VOICE_STUCK.includes(ui.voiceCode));
    const say = dockHint(snap, pilot, ui.lang);
    $('voice-hint').classList.toggle('hidden', !say);
    $('voice-hint-label').textContent = say ? say.label : '';
    $('voice-hint-ko').textContent = say ? say.ko : '';
    $('voice-hint-native').textContent = say ? say.native : '';
    $('voice-hint-native').lang = say ? langTag(ui.lang) : '';
  }

  function renderDebrief() {
    const view = debriefView(state.buildDebrief(), pilot, ui.lang);
    $('done-mode').textContent = view.modeLabel;
    $('done-title').textContent = view.title;
    $('done-total').textContent = view.total ? `근무 시간 ${view.total}` : '';
    const badges = $('done-badges');
    badges.textContent = '';
    for (const label of view.badges) {
      const chip = document.createElement('span');
      chip.className = 'badge-chip';
      chip.textContent = label;
      badges.append(chip);
    }
    const box = $('done-case');
    box.textContent = '';
    for (const c of view.cases) {
      const card = document.createElement('article');
      card.className = 'case-card';
      card.dataset.case = c.id;
      const head = document.createElement('div');
      head.className = 'case-card-head';
      const name = document.createElement('span');
      name.className = 'case-name';
      name.textContent = c.name;
      const reaction = document.createElement('span');
      reaction.className = 'case-reaction';
      reaction.textContent = c.reaction;
      head.append(name, reaction);
      const meta = document.createElement('div');
      meta.className = 'case-meta';
      for (const part of [c.order, c.perks, c.time, c.method]) {
        if (!part) continue;
        const span = document.createElement('span');
        span.textContent = part;
        meta.append(span);
      }
      card.append(head, meta);
      for (const line of c.spoken) {
        const said = document.createElement('p');
        said.className = 'case-said';
        said.textContent = `“${line}”`;
        card.append(said);
      }
      const tip = document.createElement('p');
      tip.className = 'case-tip';
      tip.textContent = c.tip;
      card.append(tip);
      if (c.tipNative) {
        const native = document.createElement('p');
        native.className = 'case-tip-native';
        native.lang = langTag(ui.lang);
        const label = document.createElement('span');
        label.className = 'case-tip-native-label';
        label.textContent = c.tipNative.label;
        native.append(label, document.createTextNode(c.tipNative.text));
        card.append(native);
      }
      box.append(card);
    }
    const altBtn = $('btn-replay-rush');
    altBtn.textContent = view.altModeLabel;
    altBtn.dataset.mode = view.altMode;
    $('complete-card').scrollTop = 0;
  }

  // ---------- patience, pressure and the office phone ----------
  function patienceTick() {
    const snap = state.snapshot();
    const p = state.patience();
    const level = p.waiting ? tensionLevel(p.ratio) : 0;
    const bar = $('tension-bar');
    bar.classList.toggle('on', level > 0);
    bar.style.setProperty('--tension', level.toFixed(2));
    const tint = $('tension-tint');
    tint.classList.toggle('on', level > 0);
    tint.style.setProperty('--tension', level.toFixed(2));
    stage.setTension(level * 0.8);
    const speakingNow = Boolean(ui.voiceListening || ui.voiceBusy);
    if (!p.waiting || speakingNow) return;
    const key = `${snap.caseId}:${snap.impatientCount}`;
    if (p.ratio >= PULSE_AT && !ui.pulsed[key]) {
      ui.pulsed[key] = true;
      sfx.playTensionPulse();
    }
    // Harin and Hangyeol press once on film when the wait runs out; never while the microphone records.
    if (shouldTriggerImpatience({ ratio: p.ratio, waiting: p.waiting, speaking: speakingNow })) {
      const res = state.triggerImpatience();
      if (res.ok) {
        render(res.snapshot);
        return;
      }
    }
    const mode = pilot.modes?.[snap.mode];
    if (shouldRingRushPhone({ modePhone: Boolean(mode?.phone), ratio: p.ratio, waiting: p.waiting, speaking: speakingNow, rung: Boolean(ui.rushPhoneRung[snap.caseId]), caseId: snap.caseId, phoneCases: mode?.phoneCases })) {
      ui.rushPhoneRung[snap.caseId] = true;
      sfx.playPhoneRing();
    }
  }
  setInterval(patienceTick, PATIENCE_TICK_MS);

  // ---------- events from the stage ----------
  function handleClipEnded(clip) {
    const res = state.clipEnded(clip);
    if (res.ok) render(res.snapshot);
  }

  function handleClipProgress(clip, ratio) {
    const snap = state.clipProgress(clip, ratio);
    if (snap.activeProp !== ui.activeProp) {
      ui.activeProp = snap.activeProp;
      stage.setActiveProp(snap.activeProp);
      renderPropAction(snap);
    }
  }

  // The film could not play (missing file, codec, autoplay): keep the lines readable on the poster.
  function handleVideoFallback() {
    ui.videoFallback = true;
    if (!ui.captionsChosen && !ui.captions) setCaptions(true, { auto: true });
  }

  function handleProp(id) {
    touchBoothIdle();
    const res = state.triggerProp(id);
    if (res.sound === 'phone') sfx.playPhoneClick();
    else if (res.sound === 'card') sfx.playCard();
    else if (res.opened === 'chart') sfx.playPaper();
    else if (res.ok) sfx.playTap();
    if (res.hint) hint(hintText(res.hint, res.caseId));
    if (res.ok || res.sound) render(res.snapshot);
  }

  function pickOrder(no) {
    const res = state.selectOrder(no);
    if (res.ok) sfx.playTap();
    else if (res.hint) sfx.playWarn();
    render(res.snapshot);
  }

  function togglePerk(perkId) {
    const res = state.togglePerk(perkId);
    if (res.ok) sfx.playTap();
    render(res.snapshot);
    return res;
  }

  function confirmChart() {
    const res = state.confirmChart();
    if (res.ok) sfx.playTap();
    render(res.snapshot);
  }

  // ---------- voice ----------
  async function toggleVoice() {
    if (!state.snapshot().voiceOn || ui.voiceBusy) return;
    if (ui.voiceListening) {
      ui.voiceBusy = 'processing';
      renderVoice(state.snapshot());
      await voice.stop('user');
      return;
    }
    const phase = state.snapshot().phase;
    const tok = ++ui.voiceToken;
    ui.activeVoiceToken = tok;
    ui.voicePhase = phase;
    ui.voiceBusy = 'starting';
    ui.voiceCode = null;
    $('voice-live').textContent = '';
    renderVoice(state.snapshot());
    const res = await voice.start();
    if (ui.activeVoiceToken !== tok || state.snapshot().phase !== phase) {
      if (res.ok) void voice.cancel();
      return;
    }
    ui.voiceBusy = '';
    if (!res.ok) {
      ui.activeVoiceToken = 0;
      ui.voicePhase = null;
      ui.voiceCode = res.code === 'cancelled' ? null : res.code;
      ui.voiceListening = false;
    } else {
      ui.voiceListening = true;
      ui.voiceCode = res.recognizing ? null : res.code;
    }
    render();
  }

  function handleVoiceFinal(result, { direct = false } = {}) {
    const stale = !direct && (!ui.activeVoiceToken || state.snapshot().phase !== ui.voicePhase);
    ui.voiceListening = false;
    ui.voiceBusy = '';
    ui.activeVoiceToken = 0;
    ui.voicePhase = null;
    if (stale || !state.snapshot().voiceOn) return;
    const text = result?.text || '';
    if (!text) {
      ui.voiceCode = result?.code === 'model-loading' || result?.code === 'model-failed' ? result.code : 'empty';
      render();
      return;
    }
    $('voice-live').textContent = text;
    const res = state.submitVoice(text);
    if (!res.ok) ui.voiceCode = res.match?.reason || 'noise';
    render(res.snapshot);
  }

  function skipVoice() {
    if (ui.voiceListening || ui.voiceBusy || ui.activeVoiceToken) {
      ui.activeVoiceToken = 0;
      ui.voicePhase = null;
      void voice.cancel();
    }
    ui.voiceListening = false;
    ui.voiceBusy = '';
    sfx.playTap();
    render(state.skipVoice().snapshot);
  }

  // ---------- start / replay ----------
  function setMode(mode) {
    const res = state.setMode(mode);
    if (res.ok) sfx.playTap();
    render(res.snapshot);
    return res.ok;
  }

  function start() {
    sfx.playTap();
    sfx.startAmbience();
    ui.pulsed = {};
    ui.rushPhoneRung = {};
    const res = state.start();
    render(res.snapshot);
    // Load the speech model quietly while the head coordinator speaks.
    setTimeout(() => { void voice.warmup(); }, 600);
  }

  function replay(mode) {
    if (ui.voiceListening || ui.voiceBusy || ui.activeVoiceToken) {
      ui.activeVoiceToken = 0;
      ui.voicePhase = null;
      void voice.cancel();
    }
    ui.voiceListening = false;
    ui.voiceBusy = '';
    ui.voiceCode = null;
    ui.playingClip = null;
    ui.lastSnap = null;
    clearTimeout(ui.toastTimer);
    $('badge-toast').classList.remove('show');
    $('doc-card').dataset.case = '';
    $('emr-orders').dataset.case = '';
    stage.stopVideo();
    stage.setTension(0);
    stage.lookYaw(0);
    state.reset(typeof mode === 'string' ? mode : undefined);
    start();
  }

  // ---------- record card ----------
  async function shareRecord() {
    if (ui.saving || state.snapshot().phase !== 'complete') return { ok: false };
    ui.saving = true;
    const btn = $('btn-share-record');
    if (btn) btn.disabled = true;
    sfx.playTap();
    try {
      const spec = recordCardSpec(state.buildDebrief(), { pilot, lang: ui.lang, date: new Date() });
      const shareUrl = 'https://synk.im/path/medical/' + (ui.lang !== 'ko' ? '?lang=' + ui.lang : '');
      const res = await shareRecordCard(spec, { shareUrl });
      if (res.mode === 'file-share') hint('체험 기록 카드를 공유했어요', 3200);
      else if (res.mode === 'download-and-copy') hint('카드를 저장하고 링크를 복사했어요', 3200);
      else if (res.mode === 'download-only') hint('체험 기록 이미지를 저장했어요', 3200);
      else if (res.mode !== 'cancelled') hint('카드를 공유하지 못했어요. 다시 눌러 주세요', 3200);
      return res;
    } finally {
      ui.saving = false;
      if (btn) btn.disabled = false;
    }
  }

  async function saveRecord() {
    if (ui.saving || state.snapshot().phase !== 'complete') return false;
    ui.saving = true;
    const btn = $('btn-save-record');
    btn.disabled = true;
    sfx.playTap();
    const spec = recordCardSpec(state.buildDebrief(), { pilot, lang: ui.lang, date: new Date() });
    const ok = await saveRecordCard(spec);
    ui.saving = false;
    btn.disabled = false;
    hint(ok ? '체험 기록 이미지를 저장했어요' : '이미지를 저장하지 못했어요. 한 번 더 눌러 주세요', 3200);
    return ok;
  }

  // ---------- hint language ----------
  const NAV_LINKS = [...document.querySelectorAll('nav.job-switch a.job-tab'), $('btn-back-lobby')].filter(Boolean);
  NAV_LINKS.forEach((a) => { a.dataset.href = a.getAttribute('href'); });

  function withHintLang(href, lang) {
    if (!href) return '';
    let out = lang === 'ko' ? href : `${href}${href.includes('?') ? '&' : '?'}lang=${lang}`;
    if (boothKiosk?.enabled && !/(?:^|[?&])booth=/.test(out)) {
      const extra = boothKiosk.idleSec !== 30 ? `booth=1&idle=${boothKiosk.idleSec}` : 'booth=1';
      out = `${out}${out.includes('?') ? '&' : '?'}${extra}`;
    }
    return out;
  }

  if (boothKiosk?.enabled) {
    let boothIdleTimer = null;
    let lastMoveAt = 0;
    const isMediaBusy = () => Boolean(ui.xrPresenting || ui.voiceListening || ui.voiceBusy || [...document.querySelectorAll('video')].some((v) => !v.paused && !v.ended && !v.loop));
    const scheduleBoothReturn = () => {
      clearTimeout(boothIdleTimer);
      boothIdleTimer = setTimeout(() => {
        if (isMediaBusy()) { scheduleBoothReturn(); return; }
        try {
          localStorage.removeItem(STAMP_STORAGE_KEY);
          localStorage.removeItem('synk-path-vr-practiced');
          for (const key of ALL_HINT_LANG_KEYS) localStorage.removeItem(key);
        } catch {}
        const q = new URLSearchParams({ booth: '1', attract: '1' });
        if (boothKiosk.idleSec !== 30) q.set('idle', String(boothKiosk.idleSec));
        if (boothKiosk.baseLang && boothKiosk.baseLang !== 'ko') q.set('lang', boothKiosk.baseLang);
        location.replace(`/path/vr/?${q.toString()}`);
      }, boothKiosk.idleSec * 1000);
    };
    for (const ev of ['pointerdown', 'keydown', 'touchstart', 'wheel']) window.addEventListener(ev, scheduleBoothReturn, { passive: true });
    window.addEventListener('pointermove', () => {
      const now = Date.now();
      if (now - lastMoveAt < 1000) return;
      lastMoveAt = now;
      scheduleBoothReturn();
    }, { passive: true });
    scheduleBoothReturn();
    touchBoothIdle = scheduleBoothReturn;
  }

  function setLang(next, { remember = true } = {}) {
    ui.lang = normalizeLang(next);
    if (remember && !boothKiosk?.enabled) storeLang(ui.lang);
    document.querySelectorAll('.lang-opt').forEach((b) => b.setAttribute('aria-checked', b.dataset.lang === ui.lang ? 'true' : 'false'));
    const help = hintUi(ui.lang);
    $('lang-help').textContent = help ? help.title : '';
    $('lang-help').lang = help ? langTag(ui.lang) : '';
    NAV_LINKS.forEach((a) => a.setAttribute('href', withHintLang(a.dataset.href, ui.lang)));
    const reserve = $('btn-reserve-path');
    if (reserve) reserve.setAttribute('href', `/reserve/path/?from=path-medical-vr&lang=${ui.lang === 'ko' ? 'ko' : 'en'}`);
    // Choosing a hint language is asking for the lines on screen.
    if (ui.lang !== 'ko' && !ui.captions) setCaptions(true, { auto: true });
    else syncCaption();
    const snap = state.snapshot();
    if (snap.voiceOn) render(snap);
    if (snap.phase === 'complete') renderDebrief();
    return ui.lang;
  }

  // ---------- VR panel ----------
  function syncXrPanel(snap) {
    stage.setXrPanel(xrPanelSpec(snap, {
      pilot,
      debrief: snap.phase === 'complete' ? state.buildDebrief() : null,
      voiceListening: ui.voiceListening,
      voiceLive: $('voice-live').textContent,
      voiceCode: ui.voiceCode
    }));
  }

  function handleXrAction(id) {
    touchBoothIdle();
    if (id === 'start') start();
    else if (id === 'mode-standard') setMode('standard');
    else if (id === 'mode-rush') setMode('rush');
    else if (id === 'chart-ok') confirmChart();
    else if (id.startsWith('order-')) pickOrder(id.slice(6));
    else if (id.startsWith('perk-')) togglePerk(id.slice(5));
    else if (id === 'voice') void toggleVoice();
    else if (id === 'voice-skip') skipVoice();
    else if (id === 'replay') replay();
    else if (id === 'replay-rush') replay('rush');
    else if (id === 'replay-standard') replay('standard');
  }

  // ---------- controls ----------
  function setCaptions(on, { auto = false } = {}) {
    ui.captions = Boolean(on);
    if (!auto) ui.captionsChosen = true;
    const btn = $('btn-cc');
    btn.setAttribute('aria-pressed', ui.captions ? 'true' : 'false');
    btn.title = ui.captions ? '자막 끄기' : '자막 켜기';
    syncCaption();
  }
  function setMuted(on) {
    ui.muted = Boolean(on);
    sfx.setMuted(ui.muted);
    stage.setMuted(ui.muted);
    const btn = $('btn-sound');
    btn.setAttribute('aria-pressed', ui.muted ? 'false' : 'true');
    btn.title = ui.muted ? '소리 켜기' : '소리 끄기';
  }

  const stepLook = (dir) => stage.nudgeStep(dir);

  $('btn-start').addEventListener('click', start);
  const modeBtns = [...document.querySelectorAll('.mode-opt')];
  modeBtns.forEach((b, idx) => {
    b.addEventListener('click', () => setMode(b.dataset.mode));
    b.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      e.stopPropagation();
      const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
      const next = modeBtns[(idx + step + modeBtns.length) % modeBtns.length];
      if (next) {
        setMode(next.dataset.mode);
        next.focus();
      }
    });
  });
  const langBtns = [...document.querySelectorAll('.lang-opt')];
  langBtns.forEach((b, idx) => {
    b.title = LANG_LABELS[b.dataset.lang] || '';
    b.addEventListener('click', () => { sfx.playTap(); setLang(b.dataset.lang); });
    b.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      e.stopPropagation();
      const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
      const next = langBtns[(idx + step + langBtns.length) % langBtns.length];
      if (next) {
        setLang(next.dataset.lang);
        next.focus();
      }
    });
  });
  $('btn-save-record').addEventListener('click', () => { void saveRecord(); });
  if ($('btn-share-record')) $('btn-share-record').addEventListener('click', () => { void shareRecord(); });
  $('btn-replay').addEventListener('click', () => replay());
  $('btn-replay-rush').addEventListener('click', () => replay($('btn-replay-rush').dataset.mode || 'rush'));
  $('btn-cc').addEventListener('click', () => setCaptions(!ui.captions));
  $('btn-sound').addEventListener('click', () => setMuted(!ui.muted));
  $('btn-vr').addEventListener('click', () => {
    if ($('btn-vr').getAttribute('aria-pressed') === 'true') void stage.exitXr();
    else void stage.enterXr();
  });
  $('look-left').addEventListener('click', () => stepLook(-1));
  $('look-right').addEventListener('click', () => stepLook(1));
  $('btn-chart-ok').addEventListener('click', confirmChart);
  $('voice-orb').addEventListener('click', () => { void toggleVoice(); });
  $('btn-voice-skip').addEventListener('click', skipVoice);
  $('prop-exec-btn').addEventListener('click', () => {
    const id = $('prop-exec-btn').dataset.prop;
    if (id) stage.triggerProp(id);
  });
  window.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft') { stepLook(-1); e.preventDefault(); return; }
    if (e.key === 'ArrowRight') { stepLook(1); e.preventDefault(); return; }
    const id = shortcutProp(e, state.snapshot());
    if (id) {
      e.preventDefault();
      stage.triggerProp(id);
    }
  });
  window.addEventListener('resize', () => {
    if (!$('emr-panel').classList.contains('hidden')) placeNear($('emr-panel'), 'emr', 'right');
  });

  setLang(ui.lang, { remember: false });
  render();

  // Debug handle for automated browser checks.
  window.__SYNK_MEDICAL_VR__ = {
    ready: true,
    fast: FAST,
    state: () => state.snapshot(),
    stage: () => stage.getDebugState(),
    getDebugState: () => ({ state: state.snapshot(), stage: stage.getDebugState(), ui: { ...ui, lastSnap: undefined, voiceModel: voice.modelStatus } }),
    start,
    replay,
    reset: replay,
    setMode,
    patience: () => state.patience(),
    buildDebrief: () => state.buildDebrief(),
    triggerProp: (id) => stage.triggerProp(id),
    lookYaw: (deg) => stage.lookYaw(deg),
    nudgeStep: (dir) => stage.nudgeStep(dir),
    endClip: (key) => handleClipEnded(key || state.snapshot().clip),
    confirmChart,
    selectOrder: pickOrder,
    togglePerk: (id) => togglePerk(id).ok,
    triggerImpatience: () => {
      const res = state.triggerImpatience();
      if (res.ok) render(res.snapshot);
      return res.ok;
    },
    submitVoice: (text) => handleVoiceFinal({ text: String(text || ''), code: null }, { direct: true }),
    skipVoice,
    setCaptions,
    setMuted,
    setLang,
    lang: () => ui.lang,
    langs: () => [...LANGS],
    saveRecord,
    recordSpec: () => recordCardSpec(state.buildDebrief(), { pilot, lang: ui.lang }),
    propScreen: (id) => stage.propScreen(id)
  };
}

boot().catch((err) => {
  console.error(err);
  const el = document.getElementById('hint');
  if (el) {
    el.textContent = '화면을 불러오지 못했어요. 새로 고침해 주세요';
    el.classList.add('show');
  }
});
