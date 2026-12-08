// SYNK PATH export desk shift: team lead orientation, then three live-action cases (the 3 pm
// shipping paper typo, an overseas buyer's shortage claim, a regular buyer's order terms) and the
// team lead's closing words. The film leads; pressure is felt (a hairline, a pulse), not counted.
import { createTradeState } from './trade_state.mjs';
import { createTradeStage } from './trade_stage.mjs';
import { createVoiceMic } from './voice_mic.mjs';
import { createVrSfx } from './sfx_vr.mjs';
import {
  PULSE_AT,
  VOICE_STUCK,
  captionText,
  caseToast,
  currentPropAction,
  debriefView,
  erpTitle,
  hintText,
  orderLabel,
  progressChips,
  shortcutProp,
  shouldRingRushPhone,
  shouldTriggerImpatience,
  tensionLevel,
  voiceStatusText,
  xrPanelSpec
} from './trade_ui.mjs';
import {
  LANGS,
  captionLines,
  common,
  langFromSearch,
  normalizeLang,
  personName,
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
  const pilot = await (await fetch('data/trade_pilot.json', { cache: 'no-cache' })).json();
  const state = createTradeState(pilot);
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
    rushPhoneRung: {},
    lang: langFromSearch(location.search),
    saveTimer: 0,
    recordView: null,
    xrPresenting: false
  };
  const T = (ko) => tr(ui.lang, ko);

  let stage = null;
  stage = createTradeStage({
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
    document.body.className = `phase-${snap.phase.replace(/_/g, '-')}${ui.voiceListening ? ' voice-on' : ''}${snap.voiceOn ? ' dock-on' : ''}${snap.docsOpen || snap.erpOpen ? ' panel-open' : ''}${ui.lang !== 'ko' ? ' lang-hint' : ''}`;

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

    const erp = $('erp-panel');
    const erpWasHidden = erp.classList.contains('hidden');
    erp.classList.toggle('hidden', !snap.erpOpen);
    if (snap.erpOpen) {
      renderOrders(snap);
      if (erpWasHidden) requestAnimationFrame(() => placeNear(erp, 'erp', 'right'));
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
      recordCompletionStamp('trade', { mode: snap.mode });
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
    btn.textContent = action ? T(action.label) : '';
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
    const label = T(view.label);
    if (sr.textContent !== label) sr.textContent = label;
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
    card.classList.toggle('hidden', !snap.docsOpen);
    if (!snap.docsOpen || card.dataset.case === snap.caseId) return;
    card.dataset.case = snap.caseId;
    const doc = snap.docCard;
    $('doc-tag').textContent = doc.tag;
    $('doc-title').textContent = T(doc.title);
    $('btn-docs-ok').textContent = T(doc.confirm || '서류 확인');
    const rows = $('doc-rows');
    rows.textContent = '';
    for (const [k, v] of doc.rows) {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = k;
      dd.textContent = v;
      if (k === '문서 번호' || k === '수하인' || k === '바이어') dd.className = 'mono';
      row.append(dt, dd);
      rows.append(row);
    }
  }

  // Buttons are made once per case and then only updated, so keyboard focus survives a wrong pick.
  function renderOrders(snap) {
    const box = $('erp-orders');
    if (box.dataset.case !== snap.caseId) {
      box.replaceChildren();
      $('erp-perks').replaceChildren();
      box.dataset.case = snap.caseId;
      const title = T(erpTitle(snap.caseId));
      $('erp-title').textContent = title;
      $('erp-panel').setAttribute('aria-label', title);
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
      b.querySelector('.order-status').textContent = T(o.status);
      b.querySelector('.order-note').textContent = T(o.note);
      b.setAttribute('aria-label', ui.lang === 'ko' ? orderLabel(o) : [o.no, T(o.status), T(o.note)].filter(Boolean).join(' '));
      if (snap.orderHint?.no === o.no) b.setAttribute('aria-describedby', 'erp-hint');
      else b.removeAttribute('aria-describedby');
    }
    // Yuna's two required terms: both chips must be on before EX-1402 can be approved.
    const perks = $('erp-perks');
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
    $('erp-hint').textContent = T(snap.orderHint?.text || '');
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
    orb.title = label;
    orb.disabled = Boolean(ui.voiceBusy);
    $('voice-label').textContent = label;
    $('voice-status').textContent = T(voiceStatusText(ui.voiceCode, snap));
    $('btn-voice-skip').classList.toggle('emphasis', VOICE_STUCK.includes(ui.voiceCode));
  }

  // Speaking helper for mn, en and vi: what to do in the student's language and a Korean line to say.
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
      name.textContent = personName(ui.lang, c.id, c.name);
      const reaction = document.createElement('span');
      reaction.className = 'case-reaction';
      reaction.textContent = T(c.reaction);
      head.append(name, reaction);
      const meta = document.createElement('div');
      meta.className = 'case-meta';
      const perks = ui.lang === 'ko' ? c.perks : (debrief.cases.find((x) => x.id === c.id)?.perks || []).map(T).join(', ');
      for (const part of [T(c.order), perks, T(c.time), T(c.method)]) {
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
      tip.lang = 'ko';
      card.append(tip);
      const tipTr = tipTranslation(ui.lang, c.id);
      if (tipTr) {
        const p = document.createElement('p');
        p.className = 'case-tip-tr';
        p.lang = htmlLang(ui.lang);
        p.textContent = tipTr;
        card.append(p);
      }
      box.append(card);
    }
    const altBtn = $('btn-replay-rush');
    altBtn.textContent = T(view.altModeLabel);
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
    // Minjae and Ian press once on film when the wait runs out; never while the microphone records.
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
    else if (res.sound === 'stamp') sfx.playStamp();
    else if (res.opened === 'docs') sfx.playPaper();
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

  function confirmDocs() {
    const res = state.confirmDocs();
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
    // Load the speech model quietly while the team lead speaks.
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
    $('erp-orders').dataset.case = '';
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
    else if (id === 'docs-ok') confirmDocs();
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
    btn.title = T(ui.captions ? '자막 끄기' : '자막 켜기');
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

  // ---------- language hint mode ----------
  const LINKS = [...document.querySelectorAll('nav.job-switch a.job-tab'), $('btn-switch-hotel'), $('btn-other-jobs')];
  LINKS.forEach((a) => { a.dataset.href = a.getAttribute('href'); });
  const JOB_TAB_KEY = { hub: 'hubTab', hotel: 'hotelTab', trade: 'tradeTab', medical: 'medicalTab', kbeauty: 'kbeautyTab', cafe: 'cafeTab', startup: 'startupTab', airport: 'airportTab' };
  const CHIP_NAMES = [...document.querySelectorAll('#progress-chips .chip-name')].map((el) => el.textContent);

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
    $('btn-reserve-path').setAttribute('href', `/reserve/path/?from=path-trade-vr&lang=${L}`);
    document.querySelector('.title-copy h1').textContent = common(L, 'tradeTab');
    document.querySelector('.title-copy p').textContent = T('서울 강남 수출 회사, 세 건의 실전 무역 업무');
    document.querySelector('.mode-toggle').setAttribute('aria-label', T('근무 방식'));
    document.querySelectorAll('.mode-opt').forEach((b) => { b.textContent = T(b.dataset.mode === 'rush' ? '선적 마감 러시' : '기본 근무'); });
    $('btn-start').textContent = T('출근하기');
    document.querySelectorAll('.notice').forEach((el) => { el.textContent = common(L, 'notice'); });
    document.querySelectorAll('#progress-chips .chip-name').forEach((el, i) => { el.textContent = T(CHIP_NAMES[i]); });
    $('btn-cc').textContent = common(L, 'cc');
    $('btn-cc').setAttribute('aria-label', common(L, 'cc'));
    $('btn-sound').textContent = common(L, 'sound');
    $('btn-sound').setAttribute('aria-label', common(L, 'mute'));
    $('erp-perks').setAttribute('aria-label', T('필수 조건'));
    $('done-badges').setAttribute('aria-label', T('획득 배지'));
    $('btn-replay').textContent = common(L, 'replay');
    $('btn-save-record').textContent = common(L, 'saveRecord');
    if ($('btn-share-record')) $('btn-share-record').textContent = common(L, 'shareRecord');
    $('btn-reserve-path').textContent = common(L, 'reserve');
    $('btn-switch-hotel').textContent = T('호텔 프런트 실사 VR 체험하기');
    $('btn-other-jobs').textContent = common(L, 'otherJobsLink');
    // A student who picked their own language gets captions, unless they already chose for themselves.
    if (L !== 'ko' && !ui.captions && !ui.captionsChosen) setCaptions(true, { auto: true });
    else setCaptions(ui.captions, { auto: true });
    setMuted(ui.muted);
    $('doc-card').dataset.case = '';
    $('erp-orders').dataset.case = '';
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
      const model = buildRecordCardModel({ job: 'trade', debriefView: ui.recordView, lang: ui.lang, dateText: formatCardDate(new Date()) });
      const shareUrl = 'https://synk.im/path/trade/' + (ui.lang !== 'ko' ? '?lang=' + ui.lang : '');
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
    const model = buildRecordCardModel({ job: 'trade', debriefView: ui.recordView, lang: ui.lang, dateText: formatCardDate(new Date()) });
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
  $('btn-docs-ok').addEventListener('click', confirmDocs);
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
    if (!$('erp-panel').classList.contains('hidden')) placeNear($('erp-panel'), 'erp', 'right');
  });

  applyLang(ui.lang);

  // Debug handle for automated browser checks.
  window.__SYNK_TRADE_VR__ = {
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
    confirmDocs,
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
    setLang: (lang) => { applyLang(lang, { push: true }); return ui.lang; },
    lang: () => ui.lang,
    langs: LANGS,
    recordModel: () => (ui.recordView ? buildRecordCardModel({ job: 'trade', debriefView: ui.recordView, lang: ui.lang, dateText: formatCardDate(new Date()) }) : null),
    saveRecord,
    propScreen: (id) => stage.propScreen(id)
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
