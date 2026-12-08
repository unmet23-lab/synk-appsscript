// SYNK PATH hotel front cinema shift: see, listen and speak with three live-action guests.
// Text stays minimal; the film leads. Pressure is felt (a hairline, a sigh on film), not counted.
import { createCinemaState } from './cinema_state.mjs';
import { createCinemaStage } from './cinema_stage.mjs';
import { createVoiceMic } from './voice_mic.mjs';
import { createVrSfx } from './sfx_vr.mjs';
import {
  PULSE_AT,
  VOICE_STUCK,
  captionText,
  currentPropAction,
  debriefView,
  guestToast,
  progressDots,
  roomLabel,
  shortcutProp,
  tensionLevel,
  voiceStatusText,
  xrPanelSpec
} from './cinema_ui.mjs';
import {
  LANGS,
  captionLines,
  common,
  durationText,
  langFromSearch,
  normalizeLang,
  personName,
  roomText,
  tipTranslation,
  tr,
  voiceHintView,
  withLang
} from './i18n_hints.mjs?v=5';
import { buildRecordCardModel, downloadRecordCard, shareRecordCard, formatCardDate } from './record_card.mjs?v=3';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const FAST = params.get('fast') === '1';
const NO_VIDEO = FAST || params.get('novideo') === '1';
const PATIENCE_TICK_MS = 400;
const PHONE_FIRST_MS = 4000;
const PHONE_EVERY_MS = 11000;
const STAMP_STORAGE_KEY = 'synk-path-vr-stamps';
// Simplified Chinese glyphs need the script subtag on lang attributes.
const htmlLang = (code) => (code === 'zh' ? 'zh-Hans' : code);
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

async function boot() {
  const pilot = await (await fetch('data/cinema_pilot.json', { cache: 'no-cache' })).json();
  const state = createCinemaState(pilot);
  const sfx = createVrSfx();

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
    phoneAt: 0,
    lang: langFromSearch(location.search),
    saveTimer: 0,
    recordView: null,
    xrPresenting: false
  };
  const T = (ko) => tr(ui.lang, ko);

  let stage = null;
  stage = createCinemaStage({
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
      btn.textContent = presenting ? 'VR 나가기' : 'VR 보기';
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
      // A recording that waited for the model is now being recognised.
      if (status === 'ready' && ui.voiceCode === 'model-loading') ui.voiceCode = null;
      if (state.snapshot().voiceKind) {
        renderVoice(state.snapshot());
        syncXrPanel(state.snapshot());
      }
    },
    onFinal: (result) => handleVoiceFinal(result)
  });

  // ---------- small helpers ----------
  function hint(text, ms = 2600) {
    const el = $('hint');
    el.textContent = text ? T(text) : '';
    el.classList.toggle('show', Boolean(text));
    clearTimeout(ui.hintTimer);
    if (text) ui.hintTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  function toast(text, { badge = true } = {}) {
    const el = $('badge-toast');
    el.textContent = T(text);
    el.classList.toggle('plain', !badge);
    el.classList.add('show');
    clearTimeout(ui.toastTimer);
    ui.toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
    if (badge) sfx.playBadge();
  }

  function syncCaption(snap = state.snapshot()) {
    const text = captionText(snap, ui.captions, pilot);
    const el = $('caption');
    // Two lines: the Korean line as spoken on film, then the chosen language under it.
    const lines = captionLines(snap.clip, text, ui.lang);
    const ko = document.createElement('span');
    ko.className = 'cap-ko';
    ko.lang = 'ko';
    ko.textContent = lines.ko;
    const trLine = document.createElement('span');
    trLine.className = 'cap-tr';
    trLine.lang = htmlLang(ui.lang);
    trLine.textContent = lines.tr;
    trLine.classList.toggle('hidden', !lines.tr);
    el.replaceChildren(ko, trLine);
    el.classList.toggle('hidden', !text);
    stage.setXrCaption(text);
  }

  function placeNear(el, propId, side) {
    const p = stage.propScreen(propId);
    if (!p) return;
    const r = el.getBoundingClientRect();
    const w = r.width || 240;
    const h = r.height || 220;
    let left = side === 'right' ? p.x + 24 : p.x - w / 2;
    left = Math.max(16, Math.min(left, window.innerWidth * 0.34 - 8, window.innerWidth - w - 16));
    const top = Math.max(64, Math.min(p.y - h / 2, window.innerHeight - h - 24));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  // ---------- render ----------
  function render(snap = state.snapshot()) {
    const prev = ui.lastSnap;
    const phaseChanged = snap.phase !== ui.lastPhase;
    document.body.className = `phase-${snap.phase.replace(/_/g, '-')}${ui.voiceListening ? ' voice-on' : ''}${snap.voiceKind ? ' dock-on' : ''}${ui.lang !== 'ko' ? ' lang-hint' : ''}`;

    // Film: play only when the phase (or an interruption) asks for a different clip.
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
    renderDots(snap);
    renderMode(snap);

    $('title-bar').classList.toggle('hidden', snap.phase !== 'title');
    renderIdCard(snap);

    const pms = $('pms-panel');
    const pmsWasHidden = pms.classList.contains('hidden');
    pms.classList.toggle('hidden', !snap.pmsOpen);
    if (snap.pmsOpen) {
      renderRooms(snap);
      if (pmsWasHidden) requestAnimationFrame(() => placeNear(pms, 'pms', 'right'));
    }

    const voiceOn = Boolean(snap.voiceKind);
    $('voice-dock').classList.toggle('hidden', !voiceOn);
    if (voiceOn && phaseChanged) {
      $('voice-live').textContent = '';
      ui.voiceCode = null;
    }
    if (voiceOn) renderVoice(snap);
    if (!voiceOn && (ui.voiceListening || ui.voiceBusy || ui.activeVoiceToken)) {
      ui.activeVoiceToken = 0;
      ui.voicePhase = null;
      ui.voiceListening = false;
      ui.voiceBusy = '';
      void voice.cancel();
    }

    const done = snap.phase === 'complete';
    $('complete-card').classList.toggle('hidden', !done);
    if (done && phaseChanged) {
      recordCompletionStamp('hotel', { mode: snap.mode });
      renderDebrief();
    }

    if (phaseChanged) {
      if (snap.step === 'end' && !snap.phase.endsWith('_cold')) sfx.playSuccess();
      if (snap.step !== prev?.step || snap.guestId !== prev?.guestId) stage.setTension(0);
    }
    const t = prev ? guestToast(prev, snap, pilot) : null;
    if (t) toast(t.text, { badge: t.badge });

    ui.lastPhase = snap.phase;
    ui.lastSnap = snap;
    syncXrPanel(snap);
  }

  function renderPropAction(snap) {
    const btn = $('btn-prop-action');
    const action = currentPropAction(snap);
    btn.classList.toggle('hidden', !action);
    btn.textContent = action ? T(action.label) : '';
    btn.dataset.prop = action ? action.id : '';
  }

  function renderDots(snap) {
    const box = $('shift-dots');
    const dots = progressDots(snap);
    box.classList.toggle('hidden', !dots);
    const sr = $('shift-dots-text');
    if (!dots) {
      if (sr.textContent) sr.textContent = '';
      return;
    }
    const text = T(`손님 ${dots.label}`);
    if (sr.textContent !== text) sr.textContent = text;
    box.querySelectorAll('.dot').forEach((d, i) => {
      d.classList.toggle('is-done', i < dots.done);
      d.classList.toggle('is-now', i === dots.current - 1 && i >= dots.done);
    });
  }

  function renderMode(snap) {
    document.querySelectorAll('.mode-opt').forEach((b) => b.setAttribute('aria-checked', b.dataset.mode === snap.mode ? 'true' : 'false'));
  }

  function renderIdCard(snap) {
    const slip = $('passport-slip');
    const show = snap.step === 'id' && snap.idOpen && Boolean(snap.idCard);
    slip.classList.toggle('hidden', !show);
    if (!show) return;
    const card = snap.idCard;
    if (slip.dataset.guest === snap.guestId) return;
    slip.dataset.guest = snap.guestId;
    $('slip-tag').textContent = card.tag;
    $('slip-title').textContent = T(card.title);
    slip.setAttribute('aria-label', T(card.title));
    const rows = $('slip-rows');
    rows.textContent = '';
    for (const [k, v] of card.rows) {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = k;
      dd.textContent = v;
      if (k === '여권 번호') dd.className = 'mono';
      row.append(dt, dd);
      rows.append(row);
    }
  }

  // A new guest brings a new room list; within one guest the buttons are never rebuilt.
  function clearPmsFor(guestId) {
    const box = $('pms-rooms');
    if (box.dataset.guest === guestId) return;
    box.replaceChildren();
    $('pms-perks').replaceChildren();
    box.dataset.guest = guestId;
  }

  // Buttons are made once per guest and then only updated, so keyboard focus survives a wrong pick.
  function renderRooms(snap) {
    clearPmsFor(snap.guestId);
    const box = $('pms-rooms');
    for (const r of snap.rooms) {
      let b = box.querySelector(`[data-room="${r.no}"]`);
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.dataset.room = r.no;
        const no = document.createElement('span');
        no.className = 'room-no';
        const st = document.createElement('span');
        st.className = 'room-state';
        b.append(no, st);
        b.addEventListener('click', () => pickRoom(r.no));
        box.append(b);
      }
      b.className = `room-btn${r.selectable ? '' : ' is-busy'}${snap.roomHint?.no === r.no && !snap.roomHint?.perk ? ' is-wrong' : ''}`;
      b.querySelector('.room-no').textContent = r.no;
      b.querySelector('.room-state').textContent = [r.status, r.note].filter(Boolean).map(T).join(' ');
      b.setAttribute('aria-label', ui.lang === 'ko' ? roomLabel(r) : [r.no, T(r.status), T(r.note)].filter(Boolean).join(' '));
      if (snap.roomHint?.no === r.no) b.setAttribute('aria-describedby', 'pms-hint');
      else b.removeAttribute('aria-describedby');
    }
    const perks = $('pms-perks');
    perks.classList.toggle('hidden', !snap.perkOptions.length);
    for (const p of snap.perkOptions) {
      let c = perks.querySelector(`[data-perk="${p.id}"]`);
      if (!c) {
        c = document.createElement('button');
        c.type = 'button';
        c.className = 'perk-chip';
        c.dataset.perk = p.id;
        c.addEventListener('click', () => togglePerk(p.id));
        perks.append(c);
      }
      c.textContent = T(p.label);
      c.setAttribute('aria-pressed', p.on ? 'true' : 'false');
    }
    $('pms-hint').textContent = T(snap.roomHint?.text || '');
  }

  function renderVoice(snap) {
    $('voice-prompt').textContent = T(snap.voicePrompt);
    $('btn-voice-skip').textContent = T(snap.voiceSkipLabel);
    renderVoiceHint(snap);
    const orb = $('voice-orb');
    const koLabel = ui.voiceBusy === 'starting'
      ? '마이크 여는 중'
      : ui.voiceBusy === 'processing'
        ? '인식하는 중'
        : ui.voiceListening
          ? '말하기 마침'
          : '말하기 시작';
    const label = T(koLabel);
    orb.setAttribute('aria-pressed', ui.voiceListening ? 'true' : 'false');
    orb.setAttribute('aria-label', label);
    orb.disabled = Boolean(ui.voiceBusy);
    $('voice-label').textContent = label;
    $('voice-status').textContent = T(voiceStatusText(ui.voiceCode, snap));
    $('btn-voice-skip').classList.toggle('emphasis', VOICE_STUCK.includes(ui.voiceCode));
  }

  // Speaking helper for every hint language: what to do in the student's language and a Korean line to say.
  function renderVoiceHint(snap) {
    const box = $('voice-hint-box');
    const view = voiceHintView(ui.lang, snap, pilot);
    box.classList.toggle('hidden', !view);
    if (!view) return;
    $('vh-label').textContent = view.label;
    $('vh-guide').textContent = view.guide;
    $('vh-example').textContent = view.example;
    $('vh-example-tr').textContent = view.exampleTr;
  }

  function renderDebrief() {
    const debrief = state.buildDebrief();
    const view = debriefView(debrief, pilot);
    ui.recordView = view;
    $('done-mode').textContent = T(view.modeLabel);
    $('done-title').textContent = T(view.title);
    $('done-total').textContent = view.total ? T(`근무 시간 ${view.total}`) : '';
    const badges = $('done-badges');
    badges.textContent = '';
    for (const label of view.badges) {
      const chip = document.createElement('span');
      chip.className = 'badge-chip';
      chip.textContent = T(label);
      badges.append(chip);
    }
    const list = $('done-guests');
    list.textContent = '';
    for (const [gi, g] of view.guests.entries()) {
      const raw = debrief.guests[gi] || {};
      const card = document.createElement('article');
      card.className = 'guest-card';
      const head = document.createElement('div');
      head.className = 'guest-card-head';
      const name = document.createElement('span');
      name.className = 'guest-name';
      name.textContent = personName(ui.lang, g.id, g.name);
      const reaction = document.createElement('span');
      reaction.className = 'guest-reaction';
      reaction.textContent = T(g.reaction);
      head.append(name, reaction);
      const meta = document.createElement('div');
      meta.className = 'guest-meta';
      const parts = ui.lang === 'ko'
        ? [g.room, g.perks, g.time, g.method]
        : [roomText(ui.lang, raw.room, raw.upgrade), (raw.perks || []).map(T).join(', '), durationText(ui.lang, g.time), T(g.method)];
      for (const part of parts) {
        if (!part) continue;
        const span = document.createElement('span');
        span.textContent = part;
        meta.append(span);
      }
      card.append(head, meta);
      for (const line of g.spoken) {
        const said = document.createElement('p');
        said.className = 'guest-said';
        said.textContent = `“${line}”`;
        card.append(said);
      }
      const tip = document.createElement('p');
      tip.className = 'guest-tip';
      tip.textContent = g.tip;
      tip.lang = 'ko';
      card.append(tip);
      const tipTr = tipTranslation(ui.lang, g.id);
      if (tipTr) {
        const p = document.createElement('p');
        p.className = 'case-tip-tr';
        p.lang = htmlLang(ui.lang);
        p.textContent = tipTr;
        card.append(p);
      }
      list.append(card);
    }
    const altBtn = $('btn-replay-rush');
    altBtn.textContent = T(view.altModeLabel);
    altBtn.dataset.mode = view.altMode;
    altBtn.classList.remove('hidden');
    $('complete-card').scrollTop = 0;
  }

  // ---------- patience, pressure and the lobby phone ----------
  function patienceTick() {
    const snap = state.snapshot();
    const p = state.patience();
    const level = p.waiting ? tensionLevel(p.ratio) : 0;
    const edge = $('tension-edge');
    edge.classList.toggle('on', level > 0);
    edge.style.setProperty('--tension', level.toFixed(2));
    stage.setTension(level * 0.8);
    const speakingNow = Boolean(ui.voiceListening || ui.voiceBusy);
    if (!p.waiting || speakingNow) return;
    const key = `${snap.guestId}:${snap.impatientCount}`;
    if (p.ratio >= PULSE_AT && !ui.pulsed[key]) {
      ui.pulsed[key] = true;
      sfx.playTensionPulse();
    }
    if (p.ratio >= 1) {
      const res = state.triggerImpatience();
      if (res.ok) render(res.snapshot);
    }
    const mode = pilot.modes?.[snap.mode];
    if (mode?.phone && (mode.phoneGuests || []).includes(snap.guestId)) {
      const nowMs = Date.now();
      if (!ui.phoneAt) ui.phoneAt = nowMs + PHONE_FIRST_MS;
      if (nowMs >= ui.phoneAt) {
        sfx.playPhoneSoft();
        ui.phoneAt = nowMs + PHONE_EVERY_MS;
      }
    } else {
      ui.phoneAt = 0;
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
    if (res.sound === 'bell') sfx.playBell();
    else if (res.sound === 'encode') sfx.playEncode();
    else if (res.opened === 'passport' || res.opened === 'vip') sfx.playPassport();
    else if (res.ok) sfx.playTap();
    if (res.hint === 'passport') hint('여권을 먼저 확인해 주세요');
    if (res.hint === 'vip') hint('단골 카드를 먼저 확인해 주세요');
    if (res.ok || res.sound) render(res.snapshot);
  }

  function pickRoom(no) {
    const res = state.selectRoom(no);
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

  function confirmPassport() {
    const res = state.confirmId();
    if (res.ok) sfx.playTap();
    render(res.snapshot);
  }

  // ---------- voice ----------
  async function toggleVoice() {
    if (!state.snapshot().voiceKind || ui.voiceBusy) return;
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
    if (stale || !state.snapshot().voiceKind) return;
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
    ui.phoneAt = 0;
    const res = state.start();
    render(res.snapshot);
    // Load the speech model quietly while the manager speaks.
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
    $('passport-slip').dataset.guest = '';
    stage.stopVideo();
    stage.setTension(0);
    stage.lookYaw(0);
    state.reset(typeof mode === 'string' ? mode : undefined);
    start();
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
    else if (id === 'passport-ok') confirmPassport();
    else if (id.startsWith('room-')) pickRoom(id.slice(5));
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
    const label = T(ui.captions ? '자막 끄기' : '자막 켜기');
    btn.setAttribute('aria-pressed', ui.captions ? 'true' : 'false');
    btn.setAttribute('aria-label', label);
    btn.title = label;
    syncCaption();
  }
  function setMuted(on) {
    ui.muted = Boolean(on);
    sfx.setMuted(ui.muted);
    stage.setMuted(ui.muted);
    const btn = $('btn-sound');
    btn.setAttribute('aria-pressed', ui.muted ? 'true' : 'false');
    btn.title = T(ui.muted ? '소리 켜기' : '소리 끄기');
  }

  // ---------- language hint mode ----------
  const LINKS = [...document.querySelectorAll('nav.job-switch a.job-tab'), $('btn-switch-trade'), $('btn-other-jobs')];
  LINKS.forEach((a) => { a.dataset.href = a.getAttribute('href'); });
  const JOB_TAB_KEY = { hub: 'hubTab', hotel: 'hotelTab', trade: 'tradeTab', medical: 'medicalTab', kbeauty: 'kbeautyTab', cafe: 'cafeTab', startup: 'startupTab', airport: 'airportTab' };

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

  function withBoothQuery(href) {
    if (!boothKiosk?.enabled || !href || /(?:^|[?&])booth=/.test(href)) return href;
    const extra = boothKiosk.idleSec !== 30 ? `booth=1&idle=${boothKiosk.idleSec}` : 'booth=1';
    return `${href}${href.includes('?') ? '&' : '?'}${extra}`;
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

  function applyLang(lang, { push = false } = {}) {
    ui.lang = normalizeLang(lang);
    const L = ui.lang;
    document.documentElement.lang = htmlLang(L);
    document.querySelectorAll('.lang-opt').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === L ? 'true' : 'false'));
    if (push) {
      const url = new URL(location.href);
      if (L === 'ko') url.searchParams.delete('lang');
      else url.searchParams.set('lang', L);
      history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
    }
    $('lang-switch').setAttribute('aria-label', T('언어 선택'));
    document.querySelectorAll('.job-tab[data-job]').forEach((el) => { el.textContent = common(L, JOB_TAB_KEY[el.dataset.job]); });
    document.querySelector('nav.job-switch').setAttribute('aria-label', T('직무 선택'));
    LINKS.forEach((a) => a.setAttribute('href', withBoothQuery(withLang(a.dataset.href, L))));
    $('btn-reserve-path').setAttribute('href', `/reserve/path/?from=path-workday&lang=${L}`);
    document.querySelector('.title-copy h1').textContent = common(L, 'hotelTab');
    document.querySelector('.title-copy p').textContent = T('보고 듣고 직접 말하며 손님 세 분을 맞이해 보세요');
    document.querySelector('.mode-toggle').setAttribute('aria-label', T('근무 방식'));
    document.querySelectorAll('.mode-opt').forEach((b) => { b.textContent = T(b.dataset.mode === 'rush' ? '러시아워' : '기본 근무'); });
    $('btn-start').textContent = T('근무 시작');
    document.querySelectorAll('[data-i18n="notice"]').forEach((el) => { el.textContent = common(L, 'notice'); });
    $('btn-cc').textContent = common(L, 'cc');
    $('btn-sound').querySelector('.sr-only').textContent = common(L, 'mute');
    $('btn-passport-ok').textContent = T('확인');
    $('pms-head').textContent = T('객실 배정');
    $('pms-panel').setAttribute('aria-label', T('객실 배정'));
    $('pms-perks').setAttribute('aria-label', T('함께 챙길 요청'));
    $('done-badges').setAttribute('aria-label', T('얻은 실전 감각'));
    $('btn-replay').textContent = common(L, 'replay');
    $('btn-save-record').textContent = common(L, 'saveRecord');
    if ($('btn-share-record')) $('btn-share-record').textContent = common(L, 'shareRecord');
    $('btn-reserve-path').textContent = common(L, 'reserve');
    $('btn-switch-trade').textContent = T('해외영업과 무역 실사 VR도 체험하기');
    $('btn-other-jobs').textContent = common(L, 'otherJobsLink');
    // A student who picked their own language gets captions, unless they already chose for themselves.
    if (L !== 'ko' && !ui.captions && !ui.captionsChosen) setCaptions(true, { auto: true });
    else setCaptions(ui.captions, { auto: true });
    setMuted(ui.muted);
    $('passport-slip').dataset.guest = '';
    render();
    if (state.snapshot().phase === 'complete') renderDebrief();
  }

  function showSaveToast(text) {
    const el = $('save-toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(ui.saveTimer);
    ui.saveTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  async function shareRecord() {
    if (ui.sharing || !ui.recordView) return { ok: false };
    ui.sharing = true;
    const btn = $('btn-share-record');
    if (btn) btn.disabled = true;
    try {
      const model = buildRecordCardModel({ job: 'hotel', debriefView: ui.recordView, lang: ui.lang, dateText: formatCardDate(new Date()) });
      const shareUrl = 'https://synk.im/path/workday/' + (ui.lang !== 'ko' ? '?lang=' + ui.lang : '');
      const res = await shareRecordCard(model, shareUrl);
      if (res.mode === 'file-share') { sfx.playTap(); showSaveToast(common(ui.lang, 'recordShared')); }
      else if (res.mode === 'download-and-copy') { sfx.playTap(); showSaveToast(common(ui.lang, 'recordSavedCopied')); }
      else if (res.mode === 'download-only') { sfx.playTap(); showSaveToast(common(ui.lang, 'recordSaved')); }
      return res;
    } finally {
      ui.sharing = false;
      if (btn) btn.disabled = false;
    }
  }

  async function saveRecord() {
    if (!ui.recordView) return { ok: false };
    const model = buildRecordCardModel({ job: 'hotel', debriefView: ui.recordView, lang: ui.lang, dateText: formatCardDate(new Date()) });
    const res = await downloadRecordCard(model, model.filename);
    if (res.ok) {
      sfx.playTap();
      showSaveToast(common(ui.lang, 'recordSaved'));
    }
    return res;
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
  $('btn-replay').addEventListener('click', () => replay());
  $('btn-save-record').addEventListener('click', () => { void saveRecord(); });
  if ($('btn-share-record')) $('btn-share-record').addEventListener('click', () => { void shareRecord(); });
  document.querySelectorAll('.lang-opt').forEach((b) => b.addEventListener('click', () => applyLang(b.dataset.lang, { push: true })));
  $('btn-replay-rush').addEventListener('click', () => replay($('btn-replay-rush').dataset.mode || 'rush'));
  $('btn-cc').addEventListener('click', () => setCaptions(!ui.captions));
  $('btn-sound').addEventListener('click', () => setMuted(!ui.muted));
  $('btn-vr').addEventListener('click', () => {
    if ($('btn-vr').getAttribute('aria-pressed') === 'true') void stage.exitXr();
    else void stage.enterXr();
  });
  $('look-left').addEventListener('click', () => stepLook(-1));
  $('look-right').addEventListener('click', () => stepLook(1));
  $('btn-passport-ok').addEventListener('click', confirmPassport);
  $('voice-orb').addEventListener('click', () => { void toggleVoice(); });
  $('btn-voice-skip').addEventListener('click', skipVoice);
  $('btn-prop-action').addEventListener('click', () => {
    const id = $('btn-prop-action').dataset.prop;
    if (id) stage.triggerProp(id);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { stepLook(-1); e.preventDefault(); return; }
    if (e.key === 'ArrowRight') { stepLook(1); e.preventDefault(); return; }
    const id = shortcutProp(e, state.snapshot());
    if (id) {
      e.preventDefault();
      stage.triggerProp(id);
    }
  });
  window.addEventListener('resize', () => {
    if (!$('pms-panel').classList.contains('hidden')) placeNear($('pms-panel'), 'pms', 'right');
  });

  applyLang(ui.lang);

  // Debug handle for automated browser checks.
  window.__SYNK_CINEMA_VR__ = {
    ready: true,
    fast: FAST,
    state: () => state.snapshot(),
    stage: () => stage.getDebugState(),
    getDebugState: () => ({ state: state.snapshot(), stage: stage.getDebugState(), ui: { ...ui, lastSnap: undefined, voiceModel: voice.modelStatus } }),
    start,
    replay,
    reset: replay,
    setMode,
    triggerImpatience: () => {
      const res = state.triggerImpatience();
      if (res.ok) render(res.snapshot);
      return res.ok;
    },
    toggleVipPerk: (perk) => togglePerk(perk).ok,
    patience: () => state.patience(),
    buildDebrief: () => state.buildDebrief(),
    triggerProp: (id) => stage.triggerProp(id),
    lookYaw: (deg) => stage.lookYaw(deg),
    nudgeYaw: (deg) => stage.nudgeYaw(deg),
    nudgeStep: (dir) => stage.nudgeStep(dir),
    playClip: (key) => stage.playClip(key, { onEnded: handleClipEnded, onProgress: handleClipProgress }),
    endClip: (key) => handleClipEnded(key || state.snapshot().clip),
    confirmPassport,
    selectRoom: pickRoom,
    submitVoice: (text) => handleVoiceFinal({ text: String(text || ''), code: null }, { direct: true }),
    skipVoice,
    setCaptions,
    setMuted,
    setLang: (lang) => { applyLang(lang, { push: true }); return ui.lang; },
    lang: () => ui.lang,
    langs: LANGS,
    recordModel: () => (ui.recordView ? buildRecordCardModel({ job: 'hotel', debriefView: ui.recordView, lang: ui.lang, dateText: formatCardDate(new Date()) }) : null),
    saveRecord,
    propScreen: (id) => stage.propScreen(id),
    voiceStatus: () => ({ model: voice.modelStatus, listening: ui.voiceListening, code: ui.voiceCode, recognizing: voice.recognizing })
  };
}

boot().catch((err) => {
  console.error(err);
  const el = document.getElementById('hint');
  if (el) {
    el.textContent = tr(langFromSearch(location.search), '화면을 불러오지 못했어요. 새로 고침해 주세요');
    el.classList.add('show');
  }
});
