// SYNK Calm 클라이언트 v5
// - 화면 전체가 하나의 살아 있는 공간 장면이다(living-canvas.mjs v5, WebGL2 한 장).
// - 홈: 고른 장면이 무대 전체를 채우고, 아래 작은 창 4개가 같은 렌더러 안에서 함께 움직인다. 마우스를 올리면 무대가 그 장면으로 바뀌고, 누르면 바로 시작한다.
// - 회복실: 장면이 숨을 따라 움직인다. 아래 조작은 손을 떼면 스스로 숨고, 커서도 함께 숨는다.
// - 네이티브 연동: 화면 꺼짐 막기, 미디어 키, 전체 화면, 키보드, 줄인 움직임, 창 제목 표시줄 겹침(PWA).

import {
  BRAND, PROTOCOLS, LAYER_KEYS, LAYER_META, INTENSITY_IDS, INTENSITY_LEVELS,
  RATING_LABELS, BREATH_COPY, UI_COPY, UX_COPY, getProtocol,
  createSoundEngine, createCalmStorage, createSessionEngine, SESSION_STATUS,
  detectPlatformContext,
} from './core/index.mjs';
import { createLivingCanvasEngine } from './living-canvas.mjs';

const ASSETS = Object.freeze({
  plates: {
    small: PROTOCOLS.map((p) => `./assets/world-${p.id}-1440.webp`),
    large: PROTOCOLS.map((p) => `./assets/world-${p.id}-2048.webp`),
  },
  depth: './assets/world-depth.png',
});

// 새로 쓴 화면 글(확정 문구표에 없는 것): 보고에 따로 적는다.
const NEW_COPY = Object.freeze({
  more: '더보기',
  fullscreen: '전체 화면',
});

const AMBIENT_HIDE_MS = 3500;
const SHEET_CLOSE_MS = 460;

const formatClock = (sec) => {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
};
const formatMinutesLabel = (sec) => `${Math.max(1, Math.round(sec / 60))}${UI_COPY.minutesUnit}`;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function stageFriendlyLabel(protocol, breath) {
  if (protocol.id === 'reset') {
    if (breath.stageId === 'cyclic-sigh') return '1단계 두 번 들이마시기';
    if (breath.stageId === 'resonance-0.1hz') return '2단계 10초 호흡';
    return '3단계 맑게 마무리';
  }
  return protocol.shortTag;
}

const TOUCH_NOTES = { reset: 130.81, focus: 164.81, recover: 146.83, sleep: 98.0 };

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function jellyMarkup({ id, label, items, activeIdx = 0, extraClass = '' }) {
  return `
    <div class="jelly ${extraClass}" ${id ? `id="${id}"` : ''} role="group" aria-label="${escapeHtml(label)}" style="--n: ${items.length}; --idx: ${activeIdx};">
      <span class="jelly-thumb" aria-hidden="true"></span>
      ${items.map((it, i) => `
        <button type="button" class="jelly-btn" ${it.attr} aria-pressed="${i === activeIdx ? 'true' : 'false'}">${escapeHtml(it.text)}</button>
      `).join('')}
    </div>
  `;
}

// 젤리 줄: 고른 칸의 흰 알약이 가는 쪽 끝부터 먼저 닿고 뒤 끝이 따라온다.
function moveJelly(jelly, idx) {
  if (!jelly) return;
  const prev = Number(jelly.style.getPropertyValue('--idx')) || 0;
  if (prev !== idx) jelly.dataset.dir = idx > prev ? 'fwd' : 'back';
  jelly.style.setProperty('--idx', String(idx));
  jelly.classList.add('has-value');
}

export function mountSynkCalm(root) {
  const soundEngine = createSoundEngine();
  const storage = createCalmStorage(typeof window !== 'undefined' ? window.localStorage : null);
  const session = createSessionEngine({ soundEngine, storage });
  const platform = detectPlatformContext(typeof window !== 'undefined' ? window : {});
  const mq = (q) => (typeof window.matchMedia === 'function' ? window.matchMedia(q) : { matches: false, addEventListener() {} });
  const finePointer = mq('(hover: hover) and (pointer: fine)').matches;
  const reduceMotionQuery = mq('(prefers-reduced-motion: reduce)');
  const compactQuery = mq('(max-width: 720px)');

  let view = 'home'; // 'home' | 'session' | 'done'
  let openSheet = null; // null | 'sound' | 'records' | 'science'
  let menuOpen = false;
  let openMenuKey = null; // 'session' | 'home'
  let previewEnabled = false;
  let focusIdx = 0;
  let ambientTimer = null;
  let cooldownNoticeTimer = null;
  let sheetOpener = null;
  let wakeLock = null;
  let mediaProtocolId = null;
  let lastPrimaryGuide = '';
  let lastClockText = '';
  let shownAutoCooldownFlag = false;
  const sheetHideTimers = new Map();

  root.className = 'calm-app';
  root.dataset.view = view;
  if (finePointer) root.classList.add('has-fine-pointer');

  const backPlatformHtml = platform.inPlatform && platform.backHref
    ? `<a class="quiet-link platform-back" href="${escapeHtml(platform.backHref)}">← ${escapeHtml(platform.backLabel)}</a>`
    : '';

  const sliderMarkup = (key) => `
    <div class="cc-slider" role="slider" tabindex="0"
      data-well-key="${key}" data-layer-key="${key}"
      aria-label="${escapeHtml(LAYER_META[key])}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-valuetext="꺼짐"
      style="--pct: 0%;">
      <span class="cc-fill" aria-hidden="true"></span>
      <span class="cc-name">${escapeHtml(LAYER_META[key])}</span>
      <span class="cc-val" data-fader-val="${key}">꺼짐</span>
    </div>
  `;

  root.innerHTML = `
    <canvas class="stage-canvas" id="livingCanvas" aria-hidden="true"></canvas>

    <main class="layer home-layer" id="stageHome" aria-label="${escapeHtml(UX_COPY.homePrompt)}">
      <header class="titlebar home-titlebar">
        <div class="titlebar-start">
          <span class="brand-mark"><img class="brand-logo" src="./assets/brand/synk-master-white.svg" alt="SYNK" height="20" /><span class="brand-sub">Calm</span></span>
          ${backPlatformHtml}
        </div>
        <nav class="titlebar-end" aria-label="${escapeHtml(BRAND.name)}">
          <button type="button" class="quiet-btn only-fine" id="previewToggle" role="switch" aria-checked="false">${escapeHtml(UX_COPY.previewSound)}<span class="mini-switch" aria-hidden="true"><span></span></span></button>
          <button type="button" class="quiet-btn" id="homeMoreBtn" aria-haspopup="menu" aria-expanded="false" aria-controls="homeMenu">${escapeHtml(NEW_COPY.more)}</button>
        </nav>
      </header>

      <div class="more-menu home-menu" id="homeMenu" role="menu" aria-label="${escapeHtml(NEW_COPY.more)}" hidden>
        <button type="button" class="menu-item" role="menuitem" data-open-sheet="records"><span class="menu-label">${escapeHtml(UX_COPY.records)}</span></button>
        <button type="button" class="menu-item" role="menuitem" data-open-sheet="presets"><span class="menu-label">${escapeHtml(UX_COPY.presets)}</span></button>
      </div>

      <h1 class="home-question" id="homePromptText">${escapeHtml(UX_COPY.homePrompt)}</h1>

      <div class="home-caption" id="homeCaption" aria-live="polite">
        <p class="caption-title" id="captionTitle"></p>
        <p class="caption-feeling" id="captionFeeling"></p>
      </div>

      <div class="scene-row" id="sceneRow" role="group" aria-label="${escapeHtml(UX_COPY.homePrompt)}">
        ${PROTOCOLS.map((p, i) => `
          <button type="button" class="scene-tile" data-protocol-id="${p.id}" data-idx="${i}"
            aria-label="${escapeHtml(p.cardTitle)}, ${escapeHtml(formatMinutesLabel(p.defaultDurationSec))}. ${escapeHtml(p.cardFeeling)}"><span class="tile-go" aria-hidden="true"><span class="tile-go-mark"></span>${escapeHtml(formatMinutesLabel(p.defaultDurationSec))}</span></button>
        `).join('')}
      </div>
    </main>

    <section class="layer session-layer" id="stageSession" aria-label="${escapeHtml(BRAND.name)}">
      <header class="titlebar session-titlebar">
        <div class="titlebar-start">
          <button type="button" class="quiet-btn back-btn" id="backToHomeBtn"><span class="back-arrow" aria-hidden="true">←</span>${escapeHtml(UX_COPY.backToHome)}</button>
        </div>
        <p class="session-title" id="journeyMode"></p>
        <div class="titlebar-end">
          <button type="button" class="quiet-btn" id="soundBtn" data-open-sheet="sound" aria-expanded="false">${escapeHtml(UX_COPY.soundSpace)}</button>
          <button type="button" class="quiet-btn" id="moreBtn" aria-haspopup="menu" aria-expanded="false" aria-controls="moreMenu">${escapeHtml(NEW_COPY.more)}</button>
        </div>
      </header>

      <div class="more-menu" id="moreMenu" role="menu" aria-label="${escapeHtml(NEW_COPY.more)}" hidden>
        ${jellyMarkup({ id: 'durationTabs', label: '세션 시간', items: [], extraClass: 'menu-jelly' })}
        <div class="menu-sep" role="separator"></div>
        <button type="button" class="menu-item" role="menuitemcheckbox" id="touchBreathSwitch" aria-checked="false">
          <span class="menu-text">
            <span class="menu-label">${escapeHtml(UX_COPY.touchBreath)}</span>
            <span class="menu-hint">${escapeHtml(UX_COPY.touchBreathHint)}</span>
          </span>
          <span class="mini-switch" aria-hidden="true"><span></span></span>
        </button>
        <button type="button" class="menu-item" role="menuitemcheckbox" id="autoCooldownSwitch" aria-checked="false" hidden>
          <span class="menu-text"><span class="menu-label">${escapeHtml(UX_COPY.autoCooldown)}</span></span>
          <span class="mini-switch" aria-hidden="true"><span></span></span>
        </button>
        <button type="button" class="menu-item" role="menuitemcheckbox" id="nsdrSwitch" aria-checked="true" hidden>
          <span class="menu-text"><span class="menu-label">${escapeHtml(UX_COPY.nsdrGuide)}</span></span>
          <span class="mini-switch" aria-hidden="true"><span></span></span>
        </button>
        <div class="menu-sep" role="separator"></div>
        <button type="button" class="menu-item" role="menuitem" data-open-sheet="science"><span class="menu-label">${escapeHtml(UI_COPY.scienceButton)}</span></button>
        <button type="button" class="menu-item" role="menuitem" data-open-sheet="records"><span class="menu-label">${escapeHtml(UX_COPY.records)}</span></button>
        <button type="button" class="menu-item only-fullscreen" role="menuitemcheckbox" id="fullscreenBtn" aria-checked="false"><span class="menu-label">${escapeHtml(NEW_COPY.fullscreen)}</span><span class="menu-key" aria-hidden="true">F</span></button>
      </div>

      <p class="cooldown-notice" id="cooldownNotice" role="status" aria-live="polite" hidden>${escapeHtml(UX_COPY.autoCooldownNotice)}</p>

      <div class="guide" id="guideBlock">
        <p class="guide-stage" id="journeyLabel"></p>
        <h1 class="guide-primary" id="guidePrimary"><span class="breath-fill" id="guidePrimaryText">${escapeHtml(BREATH_COPY.idle)}</span></h1>
        <p class="guide-secondary" id="guideSecondary" aria-live="polite"><span class="breath-fill" id="guideSecondaryText"></span></p>
        <p class="touch-hint" id="touchHint" hidden>${escapeHtml(UX_COPY.touchBreathHint)}</p>
      </div>

      <footer class="player" id="sessionDock">
        <div class="player-time">
          <span class="player-clock" id="timerReadout">00:00</span>
          <div class="player-progress" id="journeyTrack" aria-hidden="true"></div>
        </div>
        <div class="player-main">
          <button type="button" class="btn-ivory player-primary" id="primaryActionBtn">${escapeHtml(UI_COPY.pause)}</button>
          <button type="button" class="btn-glass player-stop" id="stopBtn">${escapeHtml(UI_COPY.stop)}</button>
        </div>
      </footer>
    </section>

    <section class="layer done-layer" id="doneOverlay" role="dialog" aria-labelledby="doneHeading">
      <div class="done-col">
        <h2 class="done-heading" id="doneHeading">${escapeHtml(UX_COPY.doneHeading)}</h2>
        <p class="done-meta" id="doneMeta"></p>
        <p class="done-question" id="doneQuestion">${escapeHtml(UX_COPY.doneQuestion)}</p>
        <div class="jelly rating-jelly" id="ratingGrid" role="group" aria-labelledby="doneQuestion" style="--n: 5; --idx: 0;">
          <span class="jelly-thumb" aria-hidden="true"></span>
          ${[1, 2, 3, 4, 5].map((score) => `
            <button type="button" class="jelly-btn rating-btn" data-rating="${score}" aria-pressed="false" aria-label="${score}. ${escapeHtml(RATING_LABELS[score])}">${escapeHtml(RATING_LABELS[score])}</button>
          `).join('')}
        </div>
        <p class="done-saved-msg" id="doneSavedMsg" role="status" aria-live="polite"></p>
        <div class="done-actions">
          <button type="button" class="btn-ivory" id="doneHomeBtn">${escapeHtml(UX_COPY.backToHome)}</button>
          <button type="button" class="quiet-btn" id="doneRestartBtn">${escapeHtml(UI_COPY.restart)}</button>
        </div>
      </div>
    </section>

    <div class="scrim" id="drawerScrim" hidden></div>

    <aside class="sheet" id="soundDrawer" role="dialog" aria-modal="true" aria-labelledby="soundDrawerTitle" hidden>
      <div class="sheet-grabber" aria-hidden="true"></div>
      <header class="sheet-head">
        <h2 class="sheet-title" id="soundDrawerTitle">${escapeHtml(UX_COPY.soundSpace)}</h2>
        <button type="button" class="sheet-close" data-close-sheet aria-label="닫기">×</button>
      </header>
      <div class="sheet-body">
        <section class="sheet-section">
          <h3 class="section-heading">${escapeHtml(UX_COPY.layersLabel)}</h3>
          <div class="cc-stack">
            ${LAYER_KEYS.map(sliderMarkup).join('')}
          </div>
        </section>
        <section class="sheet-section">
          <h3 class="section-heading">${escapeHtml(UX_COPY.intensityLabel)}</h3>
          ${jellyMarkup({
            id: 'intensityJelly',
            label: UX_COPY.intensityLabel,
            items: INTENSITY_IDS.map((id) => ({ attr: `data-intensity="${id}"`, text: INTENSITY_LEVELS[id].label })),
            activeIdx: Math.max(0, INTENSITY_IDS.indexOf('balanced')),
          })}
          <p class="section-hint">${escapeHtml(UX_COPY.intensityHint)}</p>
        </section>
        <section class="sheet-section">
          <div class="switch-row">
            <div class="switch-text">
              <h3 class="section-heading">${escapeHtml(UI_COPY.binauralLabel)}</h3>
              <p class="section-hint">${escapeHtml(UI_COPY.binauralHint)}</p>
            </div>
            <button type="button" class="calm-switch" id="binauralSwitch" role="switch" aria-checked="false" aria-label="${escapeHtml(UI_COPY.binauralLabel)}">
              <span class="switch-knob" aria-hidden="true"></span>
            </button>
          </div>
        </section>
        <section class="sheet-section" id="presetsSection">
          <h3 class="section-heading">${escapeHtml(UX_COPY.presets)}</h3>
          <form class="preset-form" id="presetForm">
            <input type="text" class="preset-input" id="presetNameInput" maxlength="24" autocomplete="off" placeholder="${escapeHtml(UX_COPY.presetPlaceholder)}" aria-label="${escapeHtml(UX_COPY.presetPlaceholder)}" />
            <button type="submit" class="btn-ivory btn-small preset-save-btn">${escapeHtml(UX_COPY.presetSave)}</button>
          </form>
          <div class="preset-list" id="presetList"></div>
        </section>
      </div>
    </aside>

    <aside class="sheet" id="recordsDrawer" role="dialog" aria-modal="true" aria-labelledby="recordsDrawerTitle" hidden>
      <div class="sheet-grabber" aria-hidden="true"></div>
      <header class="sheet-head">
        <h2 class="sheet-title" id="recordsDrawerTitle">${escapeHtml(UX_COPY.records)}</h2>
        <button type="button" class="sheet-close" data-close-sheet aria-label="닫기">×</button>
      </header>
      <div class="sheet-body" id="recordsDrawerBody"></div>
    </aside>

    <aside class="sheet" id="scienceModal" role="dialog" aria-modal="true" aria-labelledby="scienceModalTitle" hidden>
      <div class="sheet-grabber" aria-hidden="true"></div>
      <header class="sheet-head">
        <h2 class="sheet-title" id="scienceModalTitle">${escapeHtml(UI_COPY.scienceButton)}</h2>
        <button type="button" class="sheet-close" data-close-sheet aria-label="닫기">×</button>
      </header>
      <div class="sheet-body" id="scienceBody"></div>
      <p class="sheet-footer">${escapeHtml(UX_COPY.scienceFooter)}</p>
    </aside>
  `;

  // ---------------------------------------------------------------- DOM 참조
  const $ = (sel) => root.querySelector(sel);
  const $$ = (sel) => Array.from(root.querySelectorAll(sel));
  const el = {
    canvas: $('#livingCanvas'),
    stageHome: $('#stageHome'),
    tiles: $$('.scene-tile'),
    captionTitle: $('#captionTitle'),
    captionFeeling: $('#captionFeeling'),
    homeCaption: $('#homeCaption'),
    previewToggle: $('#previewToggle'),
    stageSession: $('#stageSession'),
    backToHomeBtn: $('#backToHomeBtn'),
    moreBtn: $('#moreBtn'),
    homeMoreBtn: $('#homeMoreBtn'),
    homeMenu: $('#homeMenu'),
    moreMenu: $('#moreMenu'),
    fullscreenBtn: $('#fullscreenBtn'),
    cooldownNotice: $('#cooldownNotice'),
    journeyMode: $('#journeyMode'),
    journeyTrack: $('#journeyTrack'),
    journeyLabel: $('#journeyLabel'),
    guidePrimary: $('#guidePrimary'),
    guideSecondary: $('#guideSecondary'),
    guidePrimaryText: $('#guidePrimaryText'),
    guideSecondaryText: $('#guideSecondaryText'),
    timerReadout: $('#timerReadout'),
    durationTabs: $('#durationTabs'),
    primaryActionBtn: $('#primaryActionBtn'),
    stopBtn: $('#stopBtn'),
    touchHint: $('#touchHint'),
    touchBreathSwitch: $('#touchBreathSwitch'),
    autoCooldownSwitch: $('#autoCooldownSwitch'),
    nsdrSwitch: $('#nsdrSwitch'),
    doneOverlay: $('#doneOverlay'),
    doneMeta: $('#doneMeta'),
    ratingGrid: $('#ratingGrid'),
    ratingButtons: $$('.rating-btn'),
    doneSavedMsg: $('#doneSavedMsg'),
    doneRestartBtn: $('#doneRestartBtn'),
    doneHomeBtn: $('#doneHomeBtn'),
    scrim: $('#drawerScrim'),
    soundDrawer: $('#soundDrawer'),
    recordsDrawer: $('#recordsDrawer'),
    recordsDrawerBody: $('#recordsDrawerBody'),
    scienceModal: $('#scienceModal'),
    scienceBody: $('#scienceBody'),
    intensityJelly: $('#intensityJelly'),
    intensityButtons: $$('[data-intensity]'),
    sliders: $$('.cc-slider'),
    binauralSwitch: $('#binauralSwitch'),
    presetsSection: $('#presetsSection'),
    presetForm: $('#presetForm'),
    presetNameInput: $('#presetNameInput'),
    presetList: $('#presetList'),
  };
  const sheets = { sound: el.soundDrawer, records: el.recordsDrawer, science: el.scienceModal };

  // ---------------------------------------------------------------- 공간 장면 렌더러
  const living = createLivingCanvasEngine(el.canvas, ASSETS);
  living.setTileProvider(() => el.tiles.map((t) => t.getBoundingClientRect()), compactQuery.matches ? 14 : 16);
  compactQuery.addEventListener?.('change', (e) => living.setTileProvider(() => el.tiles.map((t) => t.getBoundingClientRect()), e.matches ? 14 : 16));
  living.setReducedMotion(reduceMotionQuery.matches);
  reduceMotionQuery.addEventListener?.('change', (e) => living.setReducedMotion(e.matches));

  // 글 자리: 홈은 질문, 회복실은 안내 글. 렌더러가 그 뒤의 밝은 면만 조금 눌러 글을 또렷하게 한다.
  const homeQuestionEl = $('#homePromptText');
  const guideEl = $('.guide');
  const textRange = document.createRange();
  function textBounds(node) {
    if (!node || !node.firstChild) return null;
    textRange.selectNodeContents(node);
    const r = textRange.getBoundingClientRect();
    return r.width > 1 && r.height > 1 ? r : null;
  }
  const doneColEl = $('.done-col');
  living.setTextZoneProvider(() => {
    if (view === 'home') return [textBounds(homeQuestionEl), textBounds(el.homeCaption)];
    if (view === 'done') return doneColEl ? doneColEl.getBoundingClientRect() : null;
    if (view !== 'session' || !guideEl) return null;
    const g = guideEl.getBoundingClientRect();
    const p = textBounds(el.guidePrimary);
    const half = p ? Math.max(p.width / 2, g.width * 0.2) : g.width * 0.3;
    const cx = g.left + g.width / 2;
    const guideZone = { left: cx - half, right: cx + half, top: g.top, bottom: g.bottom };
    // 판 없는 아래 글 단추 뒤도 같은 방식으로 조금 누른다. 조작이 숨으면 함께 걷힌다.
    if (root.classList.contains('is-ambient')) return [guideZone, null];
    const a = textBounds(el.primaryActionBtn);
    const b = textBounds(el.stopBtn);
    const controls = a && b ? { left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) } : null;
    return [guideZone, controls];
  });

  function protocolIndexOf(id) {
    const idx = PROTOCOLS.findIndex((p) => p.id === id);
    return idx >= 0 ? idx : 0;
  }

  // ---------------------------------------------------------------- 홈: 무대에 세울 장면
  // 장면 이름은 화면 가운데, 장면 줄 바로 위에 선다. 고른 창은 넓어진 폭과 흰 알약으로 보이므로
  // 이름이 창을 따라 옮겨 다니지 않는다(휴대폰에서 이름이 오른쪽 끝에 붙던 것을 없앤다).
  let captionTimer = null;
  function renderCaption(idx, { immediate = false } = {}) {
    const p = PROTOCOLS[idx];
    const apply = () => {
      el.captionTitle.textContent = p.cardTitle;
      el.captionFeeling.textContent = p.cardFeeling;
      el.homeCaption.classList.remove('is-swapping');
    };
    if (captionTimer) clearTimeout(captionTimer);
    if (immediate || !el.captionTitle.textContent) { apply(); return; }
    el.homeCaption.classList.add('is-swapping');
    captionTimer = setTimeout(apply, 150);
  }

  function setFocus(idx, { silent = false, immediate = false } = {}) {
    const next = ((idx % PROTOCOLS.length) + PROTOCOLS.length) % PROTOCOLS.length;
    const changed = next !== focusIdx;
    focusIdx = next;
    el.tiles.forEach((t, i) => {
      t.classList.toggle('is-focused', i === next);
      t.classList.toggle('is-hovered', i === next && t.matches(':hover'));
    });
    living.setTileFocus(next);
    living.setWorld(next, { immediate });
    root.style.setProperty('--accent', PROTOCOLS[next].coolColorHex);
    if (changed || immediate) renderCaption(next, { immediate });
    if (changed && !silent) {
      soundEngine.playSoftTouch(TOUCH_NOTES[PROTOCOLS[next].id] || 130.81);
      if (previewEnabled && view === 'home') soundEngine.previewMode(PROTOCOLS[next]);
    }
  }

  // ---------------------------------------------------------------- 자동 숨김(회복실)
  function isQuietable() {
    return view === 'session' && session.getState().status === SESSION_STATUS.RUNNING && !openSheet && !menuOpen;
  }
  function wakeAmbientControls() {
    root.classList.remove('is-ambient');
    if (ambientTimer) clearTimeout(ambientTimer);
    if (isQuietable()) {
      ambientTimer = setTimeout(() => {
        if (isQuietable() && !root.querySelector('.session-layer :focus-visible')) root.classList.add('is-ambient');
      }, AMBIENT_HIDE_MS);
    }
  }

  // ---------------------------------------------------------------- 화면 전환
  function setView(next) {
    view = next;
    root.dataset.view = view;
    el.stageHome.toggleAttribute('inert', view !== 'home');
    el.stageSession.toggleAttribute('inert', view !== 'session');
    el.doneOverlay.toggleAttribute('inert', view !== 'done');
    el.stageHome.setAttribute('aria-hidden', String(view !== 'home'));
    el.stageSession.setAttribute('aria-hidden', String(view !== 'session'));
    el.doneOverlay.setAttribute('aria-hidden', String(view !== 'done'));
    closeMenu();
    if (view === 'home') {
      root.classList.remove('is-ambient');
      if (ambientTimer) clearTimeout(ambientTimer);
    } else {
      soundEngine.stopPreview();
      wakeAmbientControls();
    }
    updateExpanded();
    syncMediaSession(session.getState());
  }

  function enterSession(protocolId, { autoStart = true, immediate = false } = {}) {
    closeMenu();
    closeSheets({ restoreFocus: false });
    soundEngine.stopPreview();
    resetDoneCheck();
    const idx = protocolIndexOf(protocolId);
    setFocus(idx, { silent: true, immediate });
    session.selectMode(protocolId);
    const proto = session.getState().protocol;
    applyProtocolVisuals(proto);
    if (!immediate) soundEngine.playTransitionSwell(proto.audioPreset.chordHz[0] || 98);
    living.setDone(false, { immediate });
    living.setSessionPresence(true, { immediate });
    setView('session');
    if (autoStart) session.start();
    renderFromState(session.getState());
    if (!immediate) requestAnimationFrame(() => el.primaryActionBtn.focus({ preventScroll: true }));
  }

  function goHome() {
    closeMenu();
    closeSheets({ restoreFocus: false });
    session.reset();
    releaseWakeLock();
    living.setDone(false);
    living.setSessionPresence(false);
    setView('home');
    requestAnimationFrame(() => el.tiles[focusIdx]?.focus({ preventScroll: true }));
    if (previewEnabled) soundEngine.previewMode(PROTOCOLS[focusIdx]);
  }

  function showDone(state) {
    const { protocol } = state;
    const sec = state.lastResult ? state.lastResult.completedSec : state.elapsedSec;
    const minsText = sec >= 60 ? `${Math.round(sec / 60)}${UI_COPY.minutesUnit}` : `${Math.max(1, Math.round(sec))}초`;
    el.doneMeta.textContent = `${protocol.cardTitle} ${minsText}`;
    living.setDone(true);
    releaseWakeLock();
    setView('done');
    requestAnimationFrame(() => el.ratingButtons[2]?.focus({ preventScroll: true }));
  }

  function resetDoneCheck() {
    el.doneSavedMsg.textContent = '';
    el.ratingButtons.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    el.ratingGrid.classList.remove('has-value');
  }

  // ---------------------------------------------------------------- 장면별 화면 맞추기
  let renderedProtocolId = null;
  function applyProtocolVisuals(protocol) {
    if (!protocol) return;
    root.dataset.protocol = protocol.id;
    root.style.setProperty('--accent', protocol.coolColorHex || protocol.accentHex);
    if (renderedProtocolId === protocol.id) return;
    renderedProtocolId = protocol.id;
    const weights = protocol.id === 'reset' ? [20, 65, 15] : [100];
    el.journeyTrack.innerHTML = weights.map((w, i) => `<span class="seg" style="--w: ${w};"><span class="seg-fill" data-seg="${i}"></span></span>`).join('');
    el.journeyMode.textContent = protocol.cardTitle;
    renderDurationTabs(protocol, session.getState().durationSec);
  }

  function renderDurationTabs(protocol, activeSec) {
    const items = protocol.durationsSec;
    const activeIdx = Math.max(0, items.indexOf(activeSec));
    el.durationTabs.style.setProperty('--n', String(items.length));
    el.durationTabs.style.setProperty('--idx', String(activeIdx));
    el.durationTabs.classList.add('has-value');
    el.durationTabs.innerHTML = `<span class="jelly-thumb" aria-hidden="true"></span>${items.map((sec, i) => `
      <button type="button" class="jelly-btn duration-tab" role="menuitemradio" data-duration-sec="${sec}" aria-checked="${i === activeIdx}" aria-pressed="${i === activeIdx}">${escapeHtml(formatMinutesLabel(sec))}</button>
    `).join('')}`;
    for (const btn of el.durationTabs.querySelectorAll('.duration-tab')) {
      btn.addEventListener('click', () => {
        session.setDuration(Number(btn.getAttribute('data-duration-sec')));
        wakeAmbientControls();
      });
    }
  }

  // ---------------------------------------------------------------- 더보기 메뉴(회복실과 첫 화면에 하나씩, 한 번에 하나만 열린다)
  // 첫 화면 위쪽은 소리 켜기와 「더보기」만 둔다. 회복 기록과 저장한 소리는 첫 화면 「더보기」 안에 있다.
  function menuPair(key) {
    return key === 'home' ? { btn: el.homeMoreBtn, menu: el.homeMenu } : { btn: el.moreBtn, menu: el.moreMenu };
  }
  function menuItems(key = openMenuKey || 'session') {
    return Array.from(menuPair(key).menu.querySelectorAll('button')).filter((b) => !b.hidden && b.offsetParent !== null);
  }
  function openMenu(key = 'session') {
    if (menuOpen && openMenuKey === key) return;
    if (menuOpen) closeMenu();
    const { btn, menu } = menuPair(key);
    menuOpen = true;
    openMenuKey = key;
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => {
      menu.classList.add('is-open');
      const first = menuItems(key)[0];
      if (first && document.activeElement === btn) first.focus({ preventScroll: true });
    });
    root.classList.remove('is-ambient');
    if (ambientTimer) clearTimeout(ambientTimer);
  }
  function closeMenu({ restoreFocus = false } = {}) {
    if (!menuOpen) return;
    const key = openMenuKey;
    const { btn, menu } = menuPair(key);
    menuOpen = false;
    openMenuKey = null;
    btn.setAttribute('aria-expanded', 'false');
    menu.classList.remove('is-open');
    setTimeout(() => { if (openMenuKey !== key) menu.hidden = true; }, 240);
    if (restoreFocus) btn.focus({ preventScroll: true });
    wakeAmbientControls();
  }

  // ---------------------------------------------------------------- 시트(오른쪽 패널, 휴대폰은 아래에서 올라오는 판)
  function updateExpanded() {
    for (const btn of root.querySelectorAll('[data-open-sheet]')) {
      const target = btn.getAttribute('data-open-sheet');
      const expanded = target === openSheet || (target === 'presets' && openSheet === 'sound');
      if (btn.hasAttribute('aria-expanded')) btn.setAttribute('aria-expanded', String(expanded));
    }
  }

  function focusablesIn(node) {
    return Array.from(node.querySelectorAll('button, [href], input, [tabindex="0"]'))
      .filter((n) => !n.disabled && !n.hidden && n.offsetParent !== null);
  }

  function openSheetPanel(kind, { focusPresets = false, opener = null } = {}) {
    const realKind = kind === 'presets' ? 'sound' : kind;
    if (openSheet === realKind && !focusPresets) { closeSheets(); return; }
    closeMenu();
    if (openSheet) closeSheets({ restoreFocus: false, keepScrim: true });
    openSheet = realKind;
    sheetOpener = opener || (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const node = sheets[realKind];
    if (sheetHideTimers.has(node)) { clearTimeout(sheetHideTimers.get(node)); sheetHideTimers.delete(node); }

    if (realKind === 'sound') { syncSoundSheet(session.getState()); renderPresetsList(); }
    else if (realKind === 'records') renderRecordsSheet();
    else if (realKind === 'science') renderScienceSheet(session.getState().protocol);

    node.style.transform = '';
    node.hidden = false;
    el.scrim.hidden = false;
    node.scrollTop = 0;
    requestAnimationFrame(() => {
      el.scrim.classList.add('is-open');
      node.classList.add('is-open');
      const body = node.querySelector('.sheet-body');
      if (focusPresets) {
        const top = el.presetsSection.offsetTop - 12;
        if (body) body.scrollTo({ top, behavior: reduceMotionQuery.matches ? 'auto' : 'smooth' });
        el.presetNameInput.focus({ preventScroll: true });
      } else {
        const first = node.querySelector('.sheet-close');
        first?.focus({ preventScroll: true });
      }
    });
    updateExpanded();
    root.classList.remove('is-ambient');
    if (ambientTimer) clearTimeout(ambientTimer);
  }

  function closeSheets({ restoreFocus = true, keepScrim = false } = {}) {
    if (!openSheet) return;
    const node = sheets[openSheet];
    openSheet = null;
    node.classList.remove('is-open');
    node.style.transform = '';
    if (!keepScrim) el.scrim.classList.remove('is-open');
    const timer = setTimeout(() => {
      sheetHideTimers.delete(node);
      if (!node.classList.contains('is-open')) node.hidden = true;
      if (!openSheet) el.scrim.hidden = true;
    }, SHEET_CLOSE_MS);
    sheetHideTimers.set(node, timer);
    updateExpanded();
    if (restoreFocus && sheetOpener && document.contains(sheetOpener) && !sheetOpener.closest('[inert]')) {
      sheetOpener.focus({ preventScroll: true });
    }
    sheetOpener = null;
    wakeAmbientControls();
  }

  // 휴대폰 판: 머리를 잡아 아래로 끌면 닫힌다(속도까지 본다).
  for (const node of Object.values(sheets)) {
    const handle = [node.querySelector('.sheet-grabber'), node.querySelector('.sheet-head')];
    let startY = 0;
    let lastY = 0;
    let lastT = 0;
    let velocity = 0;
    let dragging = false;
    const onDown = (e) => {
      if (!compactQuery.matches || e.target.closest('button')) return;
      dragging = true;
      startY = lastY = e.clientY;
      lastT = performance.now();
      velocity = 0;
      node.classList.add('is-dragging');
      e.currentTarget.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e) => {
      if (!dragging) return;
      const now = performance.now();
      const dy = Math.max(0, e.clientY - startY);
      velocity = (e.clientY - lastY) / Math.max(1, now - lastT);
      lastY = e.clientY;
      lastT = now;
      node.style.transform = `translate3d(0, ${dy}px, 0)`;
    };
    const onUp = (e) => {
      if (!dragging) return;
      dragging = false;
      node.classList.remove('is-dragging');
      const dy = Math.max(0, e.clientY - startY);
      if (dy > 120 || velocity > 0.55) closeSheets();
      else node.style.transform = '';
    };
    for (const h of handle) {
      if (!h) continue;
      h.addEventListener('pointerdown', onDown);
      h.addEventListener('pointermove', onMove);
      h.addEventListener('pointerup', onUp);
      h.addEventListener('pointercancel', onUp);
    }
    // 시트 안에서 Tab이 밖으로 새지 않게 한다.
    node.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const items = focusablesIn(node);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }

  // ---------------------------------------------------------------- 사운드 공간
  function applySliderVisual(key, pct) {
    const clean = Math.min(100, Math.max(0, Math.round(pct)));
    const node = root.querySelector(`.cc-slider[data-layer-key="${key}"]`);
    if (!node) return;
    node.style.setProperty('--pct', `${clean}%`);
    node.classList.toggle('is-on', clean > 0);
    node.setAttribute('aria-valuenow', String(clean));
    node.setAttribute('aria-valuetext', clean > 0 ? `${clean}%` : '꺼짐');
    const label = node.querySelector('.cc-val');
    if (label) label.textContent = clean > 0 ? `${clean}%` : '꺼짐';
  }

  function setLayerPct(key, pct) {
    const clean = Math.min(100, Math.max(0, Math.round(pct)));
    applySliderVisual(key, clean);
    session.setLayers({ [key]: clean / 100 });
  }

  function syncSoundSheet(state) {
    const { mix } = state;
    const idx = Math.max(0, INTENSITY_IDS.indexOf(mix.intensity));
    moveJelly(el.intensityJelly, idx);
    for (const btn of el.intensityButtons) {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-intensity') === mix.intensity));
    }
    for (const key of LAYER_KEYS) {
      const node = root.querySelector(`.cc-slider[data-layer-key="${key}"]`);
      if (node && node.classList.contains('is-dragging')) continue;
      applySliderVisual(key, (mix.layers[key] ?? 0) * 100);
    }
    el.binauralSwitch.setAttribute('aria-checked', String(Boolean(mix.binauralEnabled)));
  }

  for (const node of el.sliders) {
    const key = node.getAttribute('data-layer-key');
    const setFromX = (clientX) => {
      const r = node.getBoundingClientRect();
      setLayerPct(key, clamp01((clientX - r.left) / Math.max(1, r.width)) * 100);
    };
    node.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      node.setPointerCapture?.(e.pointerId);
      node.classList.add('is-dragging');
      setFromX(e.clientX);
    });
    node.addEventListener('pointermove', (e) => {
      if (node.hasPointerCapture?.(e.pointerId)) setFromX(e.clientX);
    });
    const end = () => node.classList.remove('is-dragging');
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
    node.addEventListener('keydown', (e) => {
      const now = Number(node.getAttribute('aria-valuenow')) || 0;
      let next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = now + 5;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = now - 5;
      else if (e.key === 'PageUp') next = now + 10;
      else if (e.key === 'PageDown') next = now - 10;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = 100;
      if (next === null) return;
      e.preventDefault();
      setLayerPct(key, next);
    });
  }

  function renderPresetsList() {
    const presets = session.getPresets();
    if (!presets.length) {
      el.presetList.innerHTML = `<p class="section-hint">${escapeHtml(UX_COPY.presetEmpty)}</p>`;
      return;
    }
    el.presetList.innerHTML = presets.map((item) => {
      const proto = getProtocol(item.protocolId) || PROTOCOLS[0];
      const intLabel = INTENSITY_LEVELS[item.intensity]?.label || INTENSITY_LEVELS.balanced.label;
      return `
        <div class="preset-item" data-preset-id="${escapeHtml(item.id)}" style="--accent: ${escapeHtml(proto.coolColorHex)};">
          <button type="button" class="preset-apply" data-apply-preset="${escapeHtml(item.id)}">
            <span class="preset-name">${escapeHtml(item.name)}</span>
            <span class="preset-sub">${escapeHtml(proto.cardTitle)} 장면, 리듬 ${escapeHtml(intLabel)}</span>
          </button>
          <button type="button" class="preset-del" data-delete-preset="${escapeHtml(item.id)}" aria-label="${escapeHtml(item.name)} 삭제">×</button>
        </div>
      `;
    }).join('');

    for (const btn of el.presetList.querySelectorAll('[data-apply-preset]')) {
      btn.addEventListener('click', () => {
        const found = session.getPresets().find((p) => p.id === btn.getAttribute('data-apply-preset'));
        if (!found) return;
        const fromHome = view !== 'session';
        if (fromHome) {
          closeSheets({ restoreFocus: false });
          enterSession(found.protocolId, { autoStart: false });
          session.applyPreset(found, { autoStart: true });
        } else {
          session.applyPreset(found, { autoStart: false });
          const st = session.getState();
          setFocus(protocolIndexOf(st.protocol.id), { silent: true });
          applyProtocolVisuals(st.protocol);
          syncSoundSheet(st);
        }
        renderFromState(session.getState());
      });
    }
    for (const btn of el.presetList.querySelectorAll('[data-delete-preset]')) {
      btn.addEventListener('click', () => {
        session.deletePreset(btn.getAttribute('data-delete-preset'));
        renderPresetsList();
        el.presetNameInput.focus({ preventScroll: true });
      });
    }
  }

  // ---------------------------------------------------------------- 회복 기록
  function renderRecordsSheet() {
    const analytics = session.getAnalytics();
    const maxMin = Math.max(10, ...analytics.last7Days.map((d) => d.minutes));

    let bestComboHtml = `<p class="section-hint">${escapeHtml(UX_COPY.bestComboEmpty)}</p>`;
    if (analytics.bestCombo) {
      const proto = getProtocol(analytics.bestCombo.protocolId) || PROTOCOLS[0];
      const layerName = LAYER_META[analytics.bestCombo.dominantLayer] || LAYER_META.brown;
      bestComboHtml = `<p class="best-combo-text">${escapeHtml(proto.cardTitle)} 공간과 ${escapeHtml(layerName)} 조합에서 평균 ${analytics.bestCombo.avgRating}점의 안정감을 기록했습니다.</p>`;
    }

    const recentHtml = analytics.recent.length
      ? analytics.recent.map((item) => {
          const proto = getProtocol(item.protocolId) || PROTOCOLS[0];
          const sec = item.completedSec || 60;
          // 1분이 안 되는 세션은 끝난 화면처럼 초로 적는다(목록의 「1분」과 이번 주 합계 0분이 어긋나던 것)
          const lengthText = sec >= 60 ? `${Math.round(sec / 60)}${UI_COPY.minutesUnit}` : `${Math.max(1, Math.round(sec))}초`;
          const ratingText = item.rating ? `${item.rating}점 ${RATING_LABELS[item.rating] || ''}` : '체감 미기록';
          return `
            <div class="history-row" style="--accent: ${escapeHtml(proto.coolColorHex)};">
              <div class="history-main">
                <span class="history-title">${escapeHtml(proto.cardTitle)}</span>
                <span class="history-sub">${escapeHtml(item.date || '')} / ${escapeHtml(lengthText)}</span>
              </div>
              <span class="history-rating">${escapeHtml(ratingText)}</span>
            </div>
          `;
        }).join('')
      : `<p class="section-hint">아직 마친 회복 세션이 없습니다.</p>`;

    el.recordsDrawerBody.innerHTML = `
      <section class="sheet-section">
        <div class="metrics-row">
          <div class="metric-cell">
            <span class="metric-label">${escapeHtml(UX_COPY.weeklyMinutesLabel)}</span>
            <span class="metric-value">${analytics.weeklyMinutes}<span class="metric-unit">${escapeHtml(UI_COPY.minutesUnit)}</span></span>
          </div>
          <div class="metric-cell">
            <span class="metric-label">${escapeHtml(UX_COPY.avgCalmLabel)}</span>
            <span class="metric-value">${analytics.avgRating !== null ? `${analytics.avgRating}<span class="metric-unit">/ 5</span>` : '<span class="metric-unit is-alone">기록 대기</span>'}</span>
          </div>
        </div>
      </section>
      <section class="sheet-section">
        <h3 class="section-heading">${escapeHtml(UX_COPY.bestComboLabel)}</h3>
        ${bestComboHtml}
      </section>
      <section class="sheet-section">
        <h3 class="section-heading">${escapeHtml(UX_COPY.recent7DaysLabel)}</h3>
        <div class="bar-chart" role="img" aria-label="${escapeHtml(UX_COPY.recent7DaysLabel)}">
          ${analytics.last7Days.map((d, idx) => {
            const pct = d.minutes > 0 ? Math.max(8, Math.round((d.minutes / maxMin) * 100)) : 0;
            const isToday = idx === analytics.last7Days.length - 1;
            return `
              <div class="bar-col ${isToday ? 'is-today' : ''}">
                <span class="bar-val">${d.minutes > 0 ? `${d.minutes}` : ''}</span>
                <div class="bar-track"><div class="bar-rect" style="height: ${pct}%;"></div></div>
                <span class="bar-day">${escapeHtml(d.label)}</span>
              </div>
            `;
          }).join('')}
        </div>
      </section>
      <section class="sheet-section">
        <h3 class="section-heading">${escapeHtml(UX_COPY.recentHistoryLabel)}</h3>
        <div class="history-list">${recentHtml}</div>
      </section>
    `;
  }

  // ---------------------------------------------------------------- 작동 원리와 논문 근거
  function renderScienceSheet(protocol) {
    if (!protocol) return;
    el.scienceBody.innerHTML = `
      <section class="sheet-section">
        <p class="science-scene" style="--accent: ${escapeHtml(protocol.coolColorHex)};">${escapeHtml(protocol.cardTitle)}</p>
        <p class="science-spec">${escapeHtml(protocol.scienceLine)}</p>
        <p class="science-mech">${escapeHtml(protocol.mechanism)}</p>
      </section>
      <section class="sheet-section citation-list">
        ${protocol.citations.map((c) => `
          <article class="citation-item">
            <span class="citation-ref">${escapeHtml(c.authors)} (${c.year}), ${escapeHtml(c.journal)}</span>
            <p class="citation-summary">${escapeHtml(c.summary)}</p>
          </article>
        `).join('')}
      </section>
    `;
  }

  // ---------------------------------------------------------------- 세션 상태 → 화면과 장면
  let guideTimer = null;
  function updateGuide(primaryText, secondaryText) {
    if (primaryText !== lastPrimaryGuide) {
      lastPrimaryGuide = primaryText;
      if (guideTimer) clearTimeout(guideTimer);
      if (!el.guidePrimaryText.textContent || reduceMotionQuery.matches) {
        el.guidePrimaryText.textContent = primaryText;
        guideTimer = null;
      } else {
        el.guidePrimary.classList.add('is-switching');
        guideTimer = setTimeout(() => {
          guideTimer = null;
          el.guidePrimaryText.textContent = primaryText;
          el.guidePrimary.classList.remove('is-switching');
        }, 260);
      }
    }
    if (el.guideSecondaryText.textContent !== secondaryText) el.guideSecondaryText.textContent = secondaryText;
  }

  // 숨 글 차오름: 숨 안내 글이 그 숨의 길이만큼 흐린 색에서 밝은 색으로 차오른다.
  // 보고 알게 되는 것: 지금 숨을 얼마나 더 이어 가면 되는지. 다른 글은 늘 다 찬 채로 둔다.
  let lastFill = { p: -1, s: -1 };
  function setFill(node, key, value) {
    const v = Math.round(clamp01(value) * 1000) / 1000;
    if (lastFill[key] === v) return;
    lastFill[key] = v;
    node.style.setProperty('--fill', String(v));
  }
  function renderBreathFill(state) {
    const { breath, status } = state;
    if (status === SESSION_STATUS.PAUSED) return;
    let fill = 1;
    if (status === SESSION_STATUS.RUNNING) {
      if (breath.stageId === 'steady-focus') fill = 1;
      else if (breath.isManualTouch) fill = breath.phaseName === 'inhale' ? breath.breathValue : 1 - breath.breathValue;
      else fill = breath.phaseProgress;
    }
    const onSecondary = Boolean(state.nsdrGuide) && status !== SESSION_STATUS.IDLE;
    // 바뀌는 중인 큰 글은 다 찬 채로 물러난다 (새 숨의 0이 옛 글에 먼저 닿지 않게)
    setFill(el.guidePrimaryText, 'p', onSecondary || guideTimer ? 1 : fill);
    setFill(el.guideSecondaryText, 's', onSecondary ? fill : 1);
  }

  function setSwitch(node, on) {
    node.setAttribute('aria-checked', String(Boolean(on)));
  }

  let lastRenderedStatus = null;
  function renderFromState(state) {
    const { protocol, breath, status } = state;
    applyProtocolVisuals(protocol);
    if (status !== lastRenderedStatus) {
      lastRenderedStatus = status;
      if (view === 'session') wakeAmbientControls();
    }

    const fills = el.journeyTrack.querySelectorAll('.seg-fill');
    let nowSeg = 0;
    if (protocol.id === 'reset' && fills.length === 3) {
      fills[0].style.transform = `scaleX(${clamp01(state.progress / 0.20)})`;
      fills[1].style.transform = `scaleX(${clamp01((state.progress - 0.20) / 0.65)})`;
      fills[2].style.transform = `scaleX(${clamp01((state.progress - 0.85) / 0.15)})`;
      nowSeg = state.progress < 0.20 ? 0 : state.progress < 0.85 ? 1 : 2;
    } else if (fills[0]) {
      fills[0].style.transform = `scaleX(${clamp01(state.progress)})`;
    }
    // 지금 지나는 구간의 길을 조금 밝혀, 처음에도 어디쯤인지 보이게 한다
    fills.forEach((f, i) => {
      const seg = f.parentElement;
      if (seg && seg.classList.contains('is-now') !== (i === nowSeg)) seg.classList.toggle('is-now', i === nowSeg);
    });

    const stageText = stageFriendlyLabel(protocol, breath);
    if (el.journeyLabel.textContent !== stageText) el.journeyLabel.textContent = stageText;
    if (el.journeyMode.textContent !== protocol.cardTitle) el.journeyMode.textContent = protocol.cardTitle;

    if (status === SESSION_STATUS.IDLE) updateGuide(BREATH_COPY.idle, '');
    else if (state.nsdrGuide) updateGuide(state.nsdrGuide, breath.phaseLabel);
    else updateGuide(breath.phaseLabel, '');
    renderBreathFill(state);

    if (state.autoCooldownTransition && !shownAutoCooldownFlag) {
      shownAutoCooldownFlag = true;
      el.cooldownNotice.hidden = false;
      requestAnimationFrame(() => el.cooldownNotice.classList.add('is-visible'));
      if (cooldownNoticeTimer) clearTimeout(cooldownNoticeTimer);
      cooldownNoticeTimer = setTimeout(() => {
        el.cooldownNotice.classList.remove('is-visible');
        setTimeout(() => { el.cooldownNotice.hidden = true; }, 450);
      }, 6000);
    } else if (!state.autoCooldownTransition) {
      shownAutoCooldownFlag = false;
    }

    const clockText = formatClock(state.remainingSec);
    if (clockText !== lastClockText) {
      lastClockText = clockText;
      el.timerReadout.textContent = clockText;
    }
    const activeIdx = Math.max(0, protocol.durationsSec.indexOf(state.durationSec));
    const tabs = el.durationTabs.querySelectorAll('.duration-tab');
    tabs.forEach((tab, i) => {
      const on = i === activeIdx;
      if (tab.getAttribute('aria-pressed') !== String(on)) {
        tab.setAttribute('aria-pressed', String(on));
        tab.setAttribute('aria-checked', String(on));
      }
    });
    if (Number(el.durationTabs.style.getPropertyValue('--idx')) !== activeIdx) moveJelly(el.durationTabs, activeIdx);

    const primaryText = status === SESSION_STATUS.RUNNING ? UI_COPY.pause
      : status === SESSION_STATUS.PAUSED ? UI_COPY.resume : UI_COPY.start;
    if (el.primaryActionBtn.textContent !== primaryText) el.primaryActionBtn.textContent = primaryText;
    root.classList.toggle('is-paused', status === SESSION_STATUS.PAUSED);
    // 숨 쉬는 동안에는 아래 단추를 글 단추로 낮추고, 멈췄을 때만 다시 시작을 흰 알약으로 올린다
    // 마치기는 언제나 한 단계 낮은 글 단추라 두 행동의 위계가 갈린다
    el.primaryActionBtn.classList.toggle('is-quiet', status === SESSION_STATUS.RUNNING);
    el.stopBtn.classList.toggle('is-plain', status === SESSION_STATUS.RUNNING || status === SESSION_STATUS.PAUSED);

    setSwitch(el.touchBreathSwitch, state.touchBreathEnabled);
    el.touchHint.hidden = !state.touchBreathEnabled;
    el.stageSession.classList.toggle('is-touch-breath', state.touchBreathEnabled);
    el.autoCooldownSwitch.hidden = protocol.id !== 'focus';
    setSwitch(el.autoCooldownSwitch, state.autoCooldown);
    el.nsdrSwitch.hidden = protocol.id !== 'recover';
    setSwitch(el.nsdrSwitch, state.nsdrEnabled);

    const tel = soundEngine.getTelemetry();
    living.updateSession({
      breathValue: breath.breathValue,
      progress: state.progress,
      lowEnergy: tel.lowEnergy,
      fadeGain: (breath.fadeGain ?? 1) * (status === SESSION_STATUS.PAUSED ? 0.8 : 1),
    });

    if (openSheet === 'sound') syncSoundSheet(state);

    if (status === SESSION_STATUS.RUNNING) acquireWakeLock();
    else releaseWakeLock();
    syncMediaSession(state);

    if (status === SESSION_STATUS.COMPLETED && view === 'session') showDone(state);
  }

  // ---------------------------------------------------------------- 네이티브 연동
  async function acquireWakeLock() {
    if (wakeLock || document.hidden || !('wakeLock' in navigator)) return;
    try {
      wakeLock = 'pending';
      const lock = await navigator.wakeLock.request('screen');
      if (view !== 'session' || session.getState().status !== SESSION_STATUS.RUNNING) {
        lock.release().catch(() => {});
        wakeLock = null;
        return;
      }
      wakeLock = lock;
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    } catch (_) {
      wakeLock = null;
    }
  }
  function releaseWakeLock() {
    if (wakeLock && wakeLock !== 'pending') wakeLock.release().catch(() => {});
    wakeLock = null;
  }

  let lastPlaybackState = '';
  function syncMediaSession(state) {
    if (!('mediaSession' in navigator)) return;
    try {
      const ms = navigator.mediaSession;
      const playback = view === 'home' || !state || !state.protocol ? 'none'
        : state.status === SESSION_STATUS.RUNNING ? 'playing'
          : state.status === SESSION_STATUS.PAUSED ? 'paused' : 'none';
      if (playback === lastPlaybackState && mediaProtocolId === state?.protocol?.id) return;
      lastPlaybackState = playback;
      if (view === 'home' || !state || !state.protocol) {
        ms.playbackState = 'none';
        return;
      }
      if (mediaProtocolId !== state.protocol.id && typeof window.MediaMetadata === 'function') {
        mediaProtocolId = state.protocol.id;
        ms.metadata = new window.MediaMetadata({
          title: state.protocol.cardTitle,
          artist: BRAND.name,
          artwork: [
            { src: './assets/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: './assets/icon-512.png', sizes: '512x512', type: 'image/png' },
          ],
        });
      }
      ms.playbackState = playback;
    } catch (_) { /* 미디어 키를 못 쓰는 환경 */ }
  }
  if ('mediaSession' in navigator) {
    const handlers = {
      play: () => { if (view === 'session' && session.getState().status === SESSION_STATUS.PAUSED) session.resume(); },
      pause: () => { if (view === 'session' && session.getState().status === SESSION_STATUS.RUNNING) session.pause(); },
      stop: () => { if (view === 'session') session.stop(); },
    };
    for (const [action, fn] of Object.entries(handlers)) {
      try { navigator.mediaSession.setActionHandler(action, fn); } catch (_) { /* 지원하지 않는 동작 */ }
    }
  }

  const fullscreenSupported = Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen);
  root.classList.toggle('can-fullscreen', fullscreenSupported);
  function toggleFullscreen() {
    if (!fullscreenSupported) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  }
  document.addEventListener('fullscreenchange', () => {
    setSwitch(el.fullscreenBtn, Boolean(document.fullscreenElement));
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && view === 'session' && session.getState().status === SESSION_STATUS.RUNNING) acquireWakeLock();
  });

  // ---------------------------------------------------------------- 홈 조작
  window.addEventListener('pointermove', (e) => {
    living.setPointer(e.clientX / Math.max(1, window.innerWidth), e.clientY / Math.max(1, window.innerHeight));
    if (view === 'session' && e.pointerType !== 'touch') wakeAmbientControls();
  }, { passive: true });

  el.tiles.forEach((tile, idx) => {
    const id = tile.getAttribute('data-protocol-id');
    tile.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch' || view !== 'home') return;
      tile.classList.add('is-hovered');
      setFocus(idx);
    });
    tile.addEventListener('pointerleave', () => tile.classList.remove('is-hovered'));
    tile.addEventListener('focus', () => {
      if (view === 'home' && tile.matches(':focus-visible')) setFocus(idx);
    });
    tile.addEventListener('click', () => {
      if (view !== 'home') return;
      enterSession(id, { autoStart: true });
    });
  });

  // 휴대폰: 무대를 옆으로 밀면 장면이 바뀐다.
  let swipe = null;
  el.stageHome.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, a')) return;
    swipe = { x: e.clientX, y: e.clientY, id: e.pointerId, done: false };
  });
  el.stageHome.addEventListener('pointermove', (e) => {
    if (!swipe || swipe.done || e.pointerId !== swipe.id) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      swipe.done = true;
      setFocus(focusIdx + (dx < 0 ? 1 : -1));
    }
  });
  const endSwipe = () => { swipe = null; };
  el.stageHome.addEventListener('pointerup', endSwipe);
  el.stageHome.addEventListener('pointercancel', endSwipe);

  el.previewToggle.addEventListener('click', () => {
    previewEnabled = !previewEnabled;
    el.previewToggle.setAttribute('aria-checked', String(previewEnabled));
    if (previewEnabled && view === 'home') soundEngine.previewMode(PROTOCOLS[focusIdx]);
    else soundEngine.stopPreview();
  });

  // ---------------------------------------------------------------- 회복실 조작
  el.backToHomeBtn.addEventListener('click', goHome);

  for (const key of ['session', 'home']) {
    const { btn, menu } = menuPair(key);
    btn.addEventListener('click', () => {
      if (menuOpen && openMenuKey === key) closeMenu();
      else openMenu(key);
    });
    menu.addEventListener('keydown', (e) => {
      const items = menuItems(key);
      const at = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); items[(at + 1) % items.length]?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(at - 1 + items.length) % items.length]?.focus(); }
      else if (e.key === 'Tab') closeMenu();
    });
  }
  document.addEventListener('pointerdown', (e) => {
    if (menuOpen && !e.target.closest('.more-menu, #moreBtn, #homeMoreBtn')) closeMenu();
  }, true);

  for (const btn of root.querySelectorAll('[data-open-sheet]')) {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-open-sheet');
      const host = btn.closest('.more-menu');
      const opener = host ? (host === el.homeMenu ? el.homeMoreBtn : el.moreBtn) : btn;
      if (target === 'presets') openSheetPanel('sound', { focusPresets: true, opener });
      else openSheetPanel(target, { opener });
    });
  }

  el.primaryActionBtn.addEventListener('click', () => {
    const st = session.getState();
    if (st.status === SESSION_STATUS.IDLE) session.start();
    else session.togglePause();
    wakeAmbientControls();
  });

  el.stopBtn.addEventListener('click', () => session.stop());

  el.touchBreathSwitch.addEventListener('click', () => {
    const next = !session.getState().touchBreathEnabled;
    session.setTouchBreathEnabled(next);
    if (!next) living.setTouchGlow(false);
    renderFromState(session.getState());
  });
  el.autoCooldownSwitch.addEventListener('click', () => {
    session.setAutoCooldown(!session.getState().autoCooldown);
    renderFromState(session.getState());
  });
  el.nsdrSwitch.addEventListener('click', () => {
    session.setNsdrEnabled(!session.getState().nsdrEnabled);
    renderFromState(session.getState());
  });
  el.fullscreenBtn.addEventListener('click', () => {
    toggleFullscreen();
    closeMenu();
  });

  // 직접 호흡 맞추기: 장면을 누르는 동안 들이마시고, 떼면 내쉰다.
  let activeTouchPointerId = null;
  el.stageSession.addEventListener('pointerdown', (e) => {
    wakeAmbientControls();
    if (session.getState().status === SESSION_STATUS.RUNNING && soundEngine.getTelemetry().contextState === 'suspended') {
      soundEngine.resume();
    }
    if (!session.getState().touchBreathEnabled) return;
    if (e.target.closest('button, input, a, .player, .titlebar, .more-menu')) return;
    activeTouchPointerId = e.pointerId;
    session.setTouchHolding(true);
    living.setTouchGlow(true, e.clientX, e.clientY);
  });
  el.stageSession.addEventListener('pointermove', (e) => {
    if (activeTouchPointerId !== null && e.pointerId === activeTouchPointerId) living.setTouchGlow(true, e.clientX, e.clientY);
  });
  function releaseTouchHold() {
    if (activeTouchPointerId === null) return;
    activeTouchPointerId = null;
    session.setTouchHolding(false);
    living.setTouchGlow(false);
  }
  window.addEventListener('pointerup', releaseTouchHold);
  window.addEventListener('pointercancel', releaseTouchHold);
  window.addEventListener('blur', releaseTouchHold);

  // ---------------------------------------------------------------- 완료 화면
  for (const btn of el.ratingButtons) {
    btn.addEventListener('click', () => {
      const score = Number(btn.getAttribute('data-rating'));
      el.ratingButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      moveJelly(el.ratingGrid, score - 1);
      session.rateLastSession(score);
      el.doneSavedMsg.textContent = `${RATING_LABELS[score]} 상태를 회복 기록에 저장했습니다.`;
      if (openSheet === 'records') renderRecordsSheet();
    });
  }
  el.doneRestartBtn.addEventListener('click', () => {
    resetDoneCheck();
    living.setDone(false);
    setView('session');
    session.restart();
    renderFromState(session.getState());
  });
  el.doneHomeBtn.addEventListener('click', goHome);

  // ---------------------------------------------------------------- 사운드 공간 조작
  for (const btn of el.intensityButtons) {
    btn.addEventListener('click', () => {
      session.setIntensity(btn.getAttribute('data-intensity'));
      syncSoundSheet(session.getState());
    });
  }
  el.binauralSwitch.addEventListener('click', () => {
    session.setMix({ binauralEnabled: !session.getState().mix.binauralEnabled });
    syncSoundSheet(session.getState());
  });
  el.presetForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = el.presetNameInput.value.trim();
    if (!name) return;
    session.saveCurrentPreset(name);
    el.presetNameInput.value = '';
    renderPresetsList();
  });

  el.scrim.addEventListener('click', () => closeSheets());
  for (const btn of root.querySelectorAll('[data-close-sheet]')) btn.addEventListener('click', () => closeSheets());

  // ---------------------------------------------------------------- 키보드
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    const active = document.activeElement;
    const typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
    if (e.key === 'Escape') {
      if (menuOpen) { closeMenu({ restoreFocus: true }); return; }
      if (openSheet) { closeSheets(); return; }
      return;
    }
    if (typing || openSheet || e.metaKey || e.ctrlKey || e.altKey) return;

    if ((e.key === 'f' || e.key === 'F') && view !== 'home') {
      e.preventDefault();
      toggleFullscreen();
      return;
    }

    if (view === 'home') {
      if (menuOpen) return; // 첫 화면 「더보기」가 열려 있으면 장면 넘기기 키는 쉬게 둔다
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        setFocus(focusIdx + (e.key === 'ArrowRight' ? 1 : -1));
        el.tiles[focusIdx].focus({ preventScroll: true });
      } else if (/^[1-4]$/.test(e.key)) {
        setFocus(Number(e.key) - 1);
        el.tiles[focusIdx].focus({ preventScroll: true });
      } else if (e.key === 'Enter' && (!active || active === document.body)) {
        enterSession(PROTOCOLS[focusIdx].id, { autoStart: true });
      }
      return;
    }

    if (view === 'session' && e.code === 'Space' && !menuOpen) {
      if (active && active !== document.body && active.closest('button, [role="slider"], a')) return;
      e.preventDefault();
      if (session.getState().touchBreathEnabled) {
        if (!e.repeat) {
          session.setTouchHolding(true);
          living.setTouchGlow(true, window.innerWidth * 0.5, window.innerHeight * 0.5);
        }
      } else {
        session.togglePause();
      }
      wakeAmbientControls();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && view === 'session' && session.getState().touchBreathEnabled) {
      session.setTouchHolding(false);
      living.setTouchGlow(false);
    }
  });
  window.addEventListener('keydown', () => { if (view === 'session') wakeAmbientControls(); }, true);

  session.subscribe((st) => {
    if (view !== 'home') renderFromState(st);
  });

  // ---------------------------------------------------------------- 처음 화면(주소 쿼리 지원)
  const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const qMode = params.get('mode');
  const qView = params.get('view');
  const qDrawer = params.get('drawer');
  const qTouch = params.get('touch');

  let startIdx = 0;
  if (qMode && getProtocol(qMode)) {
    session.selectMode(qMode);
    startIdx = protocolIndexOf(qMode);
  } else {
    const hour = new Date().getHours();
    if (hour >= 22 || hour < 5) startIdx = protocolIndexOf('sleep');
  }
  focusIdx = -1;
  setFocus(startIdx, { silent: true, immediate: true });

  if (qView === 'session') {
    enterSession(PROTOCOLS[startIdx].id, { autoStart: true, immediate: true });
    if (qTouch === '1') {
      session.setTouchBreathEnabled(true);
      renderFromState(session.getState());
    }
  } else if (qView === 'done') {
    session.selectMode(PROTOCOLS[startIdx].id);
    const proto = session.getState().protocol;
    applyProtocolVisuals(proto);
    living.setSessionPresence(true, { immediate: true });
    living.setDone(true, { immediate: true });
    el.doneMeta.textContent = `${proto.cardTitle} ${formatMinutesLabel(proto.defaultDurationSec)}`;
    setView('done');
  } else {
    setView('home');
  }

  if (qDrawer === 'sound') openSheetPanel('sound');
  else if (qDrawer === 'presets') openSheetPanel('sound', { focusPresets: true });
  else if (qDrawer === 'records') openSheetPanel('records');
  else if (qDrawer === 'science') openSheetPanel('science');

  if (typeof window !== 'undefined') {
    window.__synkCalmDebug = {
      getView: () => view,
      getOpenDrawer: () => openSheet,
      isMenuOpen: () => menuOpen,
      getFocus: () => focusIdx,
      getState: () => session.getState(),
      getTelemetry: () => soundEngine.getTelemetry(),
      getAnalytics: () => session.getAnalytics(),
      getPresets: () => session.getPresets(),
      isWebGL: () => living.isWebGL(),
      getLoadedTextures: () => living.getLoadedCount(),
      isDepthLoaded: () => living.isDepthLoaded(),
      getFrameCount: () => living.getFrameCount(),
      getTransition: () => living.getTransition(),
      getWorld: () => living.getWorld(),
      session,
      soundEngine,
      storage,
      living,
    };
  }

  return {
    destroy() {
      if (ambientTimer) clearTimeout(ambientTimer);
      if (cooldownNoticeTimer) clearTimeout(cooldownNoticeTimer);
      releaseWakeLock();
      living.destroy();
      session.destroy();
      soundEngine.destroy();
    },
  };
}

if (typeof document !== 'undefined') {
  const mountRoot = document.getElementById('app');
  if (mountRoot) mountSynkCalm(mountRoot);
}
