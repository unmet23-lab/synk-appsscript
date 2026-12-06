// SYNK PATH hotel front cinema pilot: see, listen and speak. Text stays minimal; the film leads.
import { createCinemaState } from './cinema_state.mjs';
import { createCinemaStage } from './cinema_stage.mjs';
import { createVoiceMic } from './voice_mic.mjs';
import { createVrSfx } from './sfx_vr.mjs';
import {
  VOICE_STATUS,
  VOICE_STUCK,
  captionText,
  currentPropAction,
  roomLabel,
  shortcutProp,
  xrPanelSpec
} from './cinema_ui.mjs';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const FAST = params.get('fast') === '1';
const NO_VIDEO = FAST || params.get('novideo') === '1';

async function boot() {
  const pilot = await (await fetch('data/cinema_pilot.json', { cache: 'no-cache' })).json();
  const state = createCinemaState(pilot);
  const sfx = createVrSfx();

  const ui = {
    captions: false,
    captionsChosen: false, // the visitor pressed the caption button themselves
    videoFallback: false,
    muted: false,
    playingClip: null,
    lastPhase: null,
    activeProp: null,
    hintTimer: 0,
    voiceListening: false,
    voiceBusy: '',
    voiceCode: null
  };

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
    }
  });

  const voice = createVoiceMic({
    onLevel: (lvl) => $('voice-dock').style.setProperty('--lvl', lvl.toFixed(3)),
    onPartial: (text) => {
      $('voice-live').textContent = text;
      if (stage) syncXrPanel(state.snapshot());
    },
    onModel: (status) => {
      // A recording that waited for the model is now being recognised.
      if (status === 'ready' && ui.voiceCode === 'model-loading') ui.voiceCode = null;
      if (state.snapshot().phase === 'guest_voice') {
        renderVoice();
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

  function syncCaption(snap = state.snapshot()) {
    const text = captionText(snap, ui.captions, pilot);
    const el = $('caption');
    el.textContent = text;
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
    const phaseChanged = snap.phase !== ui.lastPhase;
    document.body.className = `phase-${snap.phase.replace(/_/g, '-')}${ui.voiceListening ? ' voice-on' : ''}`;

    // Film: play only when the phase asks for a different clip.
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

    $('title-bar').classList.toggle('hidden', snap.phase !== 'title');
    $('passport-slip').classList.toggle('hidden', !(snap.phase === 'guest_passport' && snap.passportOpen));

    const pms = $('pms-panel');
    const pmsWasHidden = pms.classList.contains('hidden');
    pms.classList.toggle('hidden', !snap.pmsOpen);
    if (snap.pmsOpen) {
      renderRooms(snap);
      if (pmsWasHidden) requestAnimationFrame(() => placeNear(pms, 'pms', 'right'));
    }

    const voiceOn = snap.phase === 'guest_voice';
    $('voice-dock').classList.toggle('hidden', !voiceOn);
    if (voiceOn && phaseChanged) {
      $('voice-live').textContent = '';
      ui.voiceCode = null;
    }
    if (voiceOn) renderVoice();
    if (!voiceOn && ui.voiceListening) {
      ui.voiceListening = false;
      void voice.cancel();
    }

    const done = snap.phase === 'complete';
    $('complete-card').classList.toggle('hidden', !done);
    if (done) {
      $('done-room').textContent = `${snap.assignedRoom || '802'}호`;
      $('done-method').textContent = snap.method === 'voice' ? pilot.complete.methodVoice : pilot.complete.methodKey;
      $('done-quote').textContent = snap.voiceText ? `“${snap.voiceText}”` : '';
      $('done-quote-row').classList.toggle('hidden', !snap.voiceText);
    }

    if (phaseChanged && snap.phase === 'guest_happy') sfx.playSuccess();
    ui.lastPhase = snap.phase;
    syncXrPanel(snap);
  }

  function renderPropAction(snap) {
    const btn = $('btn-prop-action');
    const action = currentPropAction(snap);
    btn.classList.toggle('hidden', !action);
    btn.textContent = action ? action.label : '';
    btn.dataset.prop = action ? action.id : '';
  }

  // Buttons are made once and then only updated, so keyboard focus survives a wrong pick.
  function renderRooms(snap) {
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
      b.className = `room-btn${r.selectable ? '' : ' is-busy'}${snap.roomHint?.no === r.no ? ' is-wrong' : ''}`;
      b.querySelector('.room-no').textContent = r.no;
      b.querySelector('.room-state').textContent = [r.status, r.note].filter(Boolean).join(' ');
      b.setAttribute('aria-label', roomLabel(r));
      if (snap.roomHint?.no === r.no) b.setAttribute('aria-describedby', 'pms-hint');
      else b.removeAttribute('aria-describedby');
    }
    $('pms-hint').textContent = snap.roomHint?.text || '';
  }

  function renderVoice() {
    $('voice-prompt').textContent = pilot.voice.prompt;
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
    orb.disabled = Boolean(ui.voiceBusy);
    $('voice-label').textContent = label;
    const code = ui.voiceCode;
    $('voice-status').textContent = code ? VOICE_STATUS[code] || '' : '';
    $('btn-voice-skip').classList.toggle('emphasis', VOICE_STUCK.includes(code));
  }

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
    const res = state.triggerProp(id);
    if (res.sound === 'bell') sfx.playBell();
    else if (res.sound === 'encode') sfx.playEncode();
    else if (res.opened === 'passport') sfx.playPassport();
    else if (res.ok) sfx.playTap();
    if (res.hint === 'passport') hint('여권을 먼저 확인해 주세요');
    if (res.ok || res.sound) render(res.snapshot);
  }

  function pickRoom(no) {
    const res = state.selectRoom(no);
    if (res.ok) sfx.playTap();
    else if (res.hint) sfx.playWarn();
    render(res.snapshot);
  }

  function confirmPassport() {
    const res = state.confirmPassport();
    if (res.ok) sfx.playTap();
    render(res.snapshot);
  }

  // ---------- voice ----------
  async function toggleVoice() {
    if (state.snapshot().phase !== 'guest_voice' || ui.voiceBusy) return;
    if (ui.voiceListening) {
      ui.voiceBusy = 'processing';
      renderVoice();
      await voice.stop('user');
      return;
    }
    ui.voiceBusy = 'starting';
    ui.voiceCode = null;
    $('voice-live').textContent = '';
    renderVoice();
    const res = await voice.start();
    ui.voiceBusy = '';
    if (state.snapshot().phase !== 'guest_voice') {
      if (res.ok) void voice.cancel();
      return;
    }
    if (!res.ok) {
      ui.voiceCode = res.code === 'cancelled' ? null : res.code;
      ui.voiceListening = false;
    } else {
      ui.voiceListening = true;
      ui.voiceCode = res.recognizing ? null : res.code;
    }
    render();
  }

  function handleVoiceFinal(result) {
    ui.voiceListening = false;
    ui.voiceBusy = '';
    if (state.snapshot().phase !== 'guest_voice') return;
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
    if (ui.voiceListening) void voice.cancel();
    ui.voiceListening = false;
    ui.voiceBusy = '';
    sfx.playTap();
    render(state.skipVoice().snapshot);
  }

  // ---------- start / replay ----------
  function start() {
    sfx.playTap();
    sfx.startAmbience();
    const res = state.start();
    render(res.snapshot);
    // Load the speech model quietly while the manager speaks.
    setTimeout(() => { void voice.warmup(); }, 600);
  }

  function replay() {
    if (ui.voiceListening) void voice.cancel();
    ui.voiceListening = false;
    ui.voiceBusy = '';
    ui.voiceCode = null;
    ui.playingClip = null;
    stage.stopVideo();
    stage.lookYaw(0);
    state.reset();
    start();
  }

  // ---------- VR panel ----------
  function syncXrPanel(snap) {
    stage.setXrPanel(xrPanelSpec(snap, {
      pilot,
      voiceListening: ui.voiceListening,
      voiceLive: $('voice-live').textContent,
      voiceCode: ui.voiceCode
    }));
  }

  function handleXrAction(id) {
    if (id === 'start') start();
    else if (id === 'passport-ok') confirmPassport();
    else if (id.startsWith('room-')) pickRoom(id.slice(5));
    else if (id === 'voice') void toggleVoice();
    else if (id === 'voice-skip') skipVoice();
    else if (id === 'replay') replay();
  }

  // ---------- controls ----------
  function setCaptions(on, { auto = false } = {}) {
    ui.captions = Boolean(on);
    if (!auto) ui.captionsChosen = true;
    const btn = $('btn-cc');
    const label = ui.captions ? '자막 끄기' : '자막 켜기';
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
    btn.title = ui.muted ? '소리 켜기' : '소리 끄기';
  }

  const stepLook = (dir) => stage.nudgeStep(dir);

  $('btn-start').addEventListener('click', start);
  $('btn-replay').addEventListener('click', replay);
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

  const g = pilot.guest;
  $('pp-name').textContent = `${g.name}  ${g.nameLatin}`;
  $('pp-nation').textContent = g.nationality;
  $('pp-no').textContent = g.passportNo;
  $('pp-request').textContent = g.request;

  render();

  // Debug handle for automated browser checks.
  window.__SYNK_CINEMA_VR__ = {
    ready: true,
    fast: FAST,
    state: () => state.snapshot(),
    stage: () => stage.getDebugState(),
    getDebugState: () => ({ state: state.snapshot(), stage: stage.getDebugState(), ui: { ...ui, voiceModel: voice.modelStatus } }),
    start,
    replay,
    reset: replay,
    triggerProp: (id) => stage.triggerProp(id),
    lookYaw: (deg) => stage.lookYaw(deg),
    nudgeYaw: (deg) => stage.nudgeYaw(deg),
    nudgeStep: (dir) => stage.nudgeStep(dir),
    playClip: (key) => stage.playClip(key, { onEnded: handleClipEnded, onProgress: handleClipProgress }),
    endClip: (key) => handleClipEnded(key || state.snapshot().clip),
    confirmPassport,
    selectRoom: pickRoom,
    submitVoice: (text) => handleVoiceFinal({ text: String(text || ''), code: null }),
    skipVoice,
    setCaptions,
    setMuted,
    propScreen: (id) => stage.propScreen(id),
    voiceStatus: () => ({ model: voice.modelStatus, listening: ui.voiceListening, code: ui.voiceCode, recognizing: voice.recognizing })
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
