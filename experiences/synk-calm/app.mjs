// SYNK Calm 숨 곡선판(2026-12-09)
// 바탕은 core의 세션, 소리, 저장 엔진이고, 겉은 대표 홈페이지 시안의 결(순흑, 1px 선, 가는 글과 굵은 글의 대비)로 지었다.
// - 위는 장면 사진 판, 아래는 글 판이다. 두 판의 경계는 첫 화면, 세션, 끝 화면에서 움직이지 않는다.
// - 숨은 곡선으로 보인다. 소리를 모는 숨 함수를 초 단위 그대로 그린다(score.mjs). 첫 화면에서는 고른 장면의 숨 한 주기를
//   도면처럼 적고, 세션에서는 지나온 숨이 흰 먹선으로 남고 다가올 숨이 가는 회색 밑그림으로 앞서간다.
// - 세션 중에는 이 숨에서 남은 초를 크게 세고, 그 아래 숨 방향 한 줄, 맨 아래 멈춤과 남은 시간 한 줄만 둔다.
//   숫자의 굵기와 사진 판의 밝기도 같은 숨을 따른다.
// - 끝 화면은 손잡이 하나로 지금 머리가 얼마나 가벼워졌는지 받는다.
// 화면에 보이는 글은 모두 확정 문구표(core/protocols.mjs)에서 가져왔다. 새로 쓴 글은 NEW_COPY뿐이다.

import {
  BRAND, PROTOCOLS, LAYER_KEYS, LAYER_META, INTENSITY_IDS, INTENSITY_LEVELS,
  RATING_LABELS, BREATH_COPY, UI_COPY, UX_COPY, getProtocol, BREATH_CYCLES,
  createSoundEngine, createCalmStorage, createSessionEngine, SESSION_STATUS,
  detectPlatformContext,
} from './core/index.mjs';
import { createPlateEngine } from './plate.mjs';
import { createBreathScore, SCORE_WINDOW_SEC } from './score.mjs';

const ASSETS = Object.freeze({
  plates: {
    small: PROTOCOLS.map((p) => `./assets/world-${p.id}-1440.webp`),
    large: PROTOCOLS.map((p) => `./assets/world-${p.id}-2048.webp`),
  },
});

// 새로 쓴 화면 글(확정 문구표에 없는 것)
const NEW_COPY = Object.freeze({
  more: '더보기',
  fullscreen: '전체 화면',
  scenes: '장면', // 화면 낭독기용 이름
  seconds: '초',
  inhaleShort: '들숨',
  exhaleShort: '날숨',
  inhaleTwice: '두 번 들숨', // 들이마시고 한 번 더 짧게 들이마시는 구간(protocols.mjs inhale2까지) 전체의 이름
  liftUnrated: '아직 고르지 않음', // 끝 화면 손잡이를 아직 옮기지 않았을 때 화면 낭독기가 읽는 값(가운데 3점으로 읽히면 답한 것처럼 들렸다)
});

const AMBIENT_HIDE_MS = 3200;
const SHEET_CLOSE_MS = 460;
const GUIDE_SHOW_SEC = 9; // 신체 이완 안내 한 줄이 떠 있는 시간
const PREVIEW_KEY = 'synkCalm.previewSound';

const ICON = Object.freeze({
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 9.5h3l4-3.4v11.8l-4-3.4h-3z"/><path class="wave" d="M15 9.2c1.1.8 1.7 1.7 1.7 2.8s-.6 2-1.7 2.8"/><path class="wave" d="M17.6 6.6c1.9 1.5 2.9 3.3 2.9 5.4s-1 3.9-2.9 5.4"/><path class="mute" d="M15.5 9.6l4.6 4.8M20.1 9.6l-4.6 4.8"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
});

const formatClock = (sec) => {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
};
const formatMinutesLabel = (sec) => `${Math.max(1, Math.round(sec / 60))}${UI_COPY.minutesUnit}`;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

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
  // 두 칸 판(app.css의 같은 조건). 여기서는 시트가 아래가 아니라 오른쪽 글 판 자리에 열린다
  const sideSheetQuery = mq('(min-width: 861px), (orientation: landscape) and (min-width: 560px)');

  let view = 'home'; // 'home' | 'session' | 'done'
  let openSheet = null; // null | 'sound' | 'records' | 'science'
  let menuOpen = false;
  let openMenuKey = null; // 'session' | 'home'
  let previewEnabled = true;
  try { previewEnabled = window.localStorage.getItem(PREVIEW_KEY) !== '0'; } catch (_) { /* 저장소를 못 쓰는 환경 */ }
  let audioArmed = false; // 브라우저는 첫 손길 전에는 소리를 낼 수 없다
  let focusIdx = 0;
  let ambientTimer = null;
  let cooldownNoticeTimer = null;
  let sheetOpener = null;
  let wakeLock = null;
  let mediaProtocolId = null;
  let lastClockText = '';
  let shownAutoCooldownFlag = false;
  const sheetHideTimers = new Map();

  const LOGO_SRC = './assets/brand/synk-master-white.svg';
  const twoLines = (text) => {
    const at = text.indexOf(' ');
    return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 1)];
  };

  root.className = 'calm-app is-opening';
  root.dataset.view = view;
  // 겉은 숨 곡선판 하나다. CSS는 바탕 규칙 위에 이 표시를 단 규칙을 얹어 짓는다.
  // frame="horizon"은 숨 곡선을 사진 판과 글 판의 이음매에 거는 자리다(12-09 맹검에서 글 판 안 자리를 이겼다).
  root.dataset.look = 'ink';
  root.dataset.frame = 'horizon';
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

  const brandHtml = `<span class="k-brand"><img class="k-logo" src="${LOGO_SRC}" alt="SYNK" /><span class="k-calm">Calm</span></span>`;
  const [doneA, doneB] = twoLines(UX_COPY.doneHeading);

  // 사진 판과 글 판의 자리는 첫 화면, 세션, 끝 화면에서 움직이지 않는다. 바뀌는 것은 글 판 안의 내용뿐이다.
  root.innerHTML = `
    <main class="layer home-layer" id="stageHome" aria-label="${escapeHtml(BRAND.name)}">
      <header class="k-top">
        <div class="k-top-start">${brandHtml}${backPlatformHtml}</div>
        <nav class="k-top-end" aria-label="${escapeHtml(BRAND.name)}">
          <button type="button" class="k-ibtn" id="previewToggle" role="switch" aria-checked="${previewEnabled}" aria-label="${escapeHtml(UX_COPY.previewSound)}">${ICON.sound}</button>
          <button type="button" class="k-tbtn" id="homeMoreBtn" aria-haspopup="menu" aria-expanded="false" aria-controls="homeMenu">${escapeHtml(NEW_COPY.more)}</button>
        </nav>
      </header>

      <div class="more-menu home-menu" id="homeMenu" role="menu" aria-label="${escapeHtml(NEW_COPY.more)}" hidden>
        <button type="button" class="menu-item" role="menuitem" data-open-sheet="records"><span class="menu-label">${escapeHtml(UX_COPY.records)}</span></button>
        <button type="button" class="menu-item" role="menuitem" data-open-sheet="presets"><span class="menu-label">${escapeHtml(UX_COPY.presets)}</span></button>
      </div>

      <div class="k-panel" id="homeDeck">
        <h1 class="k-title" id="sceneName" aria-live="polite"><span id="sceneNameText"></span></h1>
        <p class="k-feel" id="sceneFeel"></p>
        <p class="k-spec" id="sceneSpec"></p>
        <div class="k-score">
          <canvas id="scoreHome" aria-hidden="true"></canvas>
          <div class="k-dims" id="scoreDims"></div>
        </div>
        <div class="k-tabs" id="sceneRow" role="radiogroup" aria-label="${escapeHtml(NEW_COPY.scenes)}">
          ${PROTOCOLS.map((p, i) => `
            <button type="button" class="k-tab" role="radio" data-protocol-id="${p.id}" data-idx="${i}" aria-checked="false" tabindex="-1"
              aria-label="${escapeHtml(p.cardTitle)}, ${escapeHtml(formatMinutesLabel(p.defaultDurationSec))}. ${escapeHtml(p.cardFeeling)}">
              <span class="k-tab-name" data-label="${escapeHtml(p.cardTitle)}">${escapeHtml(p.cardTitle)}</span>
            </button>
          `).join('')}
        </div>
        <button type="button" class="k-go" id="playBtn">
          <span class="k-go-label">${escapeHtml(UI_COPY.start)}</span><span class="k-go-min" id="playMinutes"></span>
        </button>
      </div>
    </main>

    <section class="layer session-layer" id="stageSession" aria-label="${escapeHtml(BRAND.name)}">
      <header class="k-top">
        <div class="k-top-start">
          <button type="button" class="k-ibtn" id="backToHomeBtn" aria-label="${escapeHtml(UX_COPY.backToHome)}">${ICON.back}</button>
        </div>
        <div class="k-top-end">
          <button type="button" class="k-tbtn" id="soundBtn" data-open-sheet="sound" aria-expanded="false">${escapeHtml(UX_COPY.soundSpace)}</button>
          <button type="button" class="k-tbtn" id="moreBtn" aria-haspopup="menu" aria-expanded="false" aria-controls="moreMenu">${escapeHtml(NEW_COPY.more)}</button>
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

      <footer class="k-panel" id="sessionDock">
        <div class="k-count" id="kCount" aria-hidden="true"><span class="k-num" id="kNum"></span><span class="k-unit">${escapeHtml(NEW_COPY.seconds)}</span></div>
        <p class="k-phase" id="kPhase" aria-live="polite"></p>
        <p class="k-guide" id="guideBlock"><span class="k-guide-text" id="guideLine"></span></p>
        <div class="k-live" aria-hidden="true"><canvas id="scoreLive"></canvas></div>
        <div class="k-foot">
          <div class="k-time">
            <span class="k-clock" id="timerReadout">00:00</span>
          </div>
          <div class="k-actions">
            <button type="button" class="k-btn" id="primaryActionBtn"><span id="primaryLabel">${escapeHtml(UI_COPY.pause)}</span></button>
            <button type="button" class="k-btn k-stop" id="stopBtn">${escapeHtml(UI_COPY.stop)}</button>
          </div>
        </div>
      </footer>
    </section>

    <section class="layer done-layer" id="doneOverlay" role="dialog" aria-labelledby="doneHeading">
      <header class="k-top">
        <div class="k-top-start">${brandHtml}</div>
        <div class="k-top-end"><button type="button" class="k-tbtn" id="doneRecordsBtn" data-open-sheet="records" aria-expanded="false">${escapeHtml(UX_COPY.records)}</button></div>
      </header>
      <div class="k-panel k-done">
        <h2 class="k-title k-done-h" id="doneHeading"><span>${escapeHtml(doneA)}</span> <b>${escapeHtml(doneB)}</b></h2>
        <p class="k-feel" id="doneMeta"></p>
        <p class="k-done-q" id="doneQuestion">${escapeHtml(UX_COPY.doneQuestion)}</p>
        <div class="k-lift" id="liftSlider" role="slider" tabindex="0" aria-labelledby="doneQuestion"
          aria-valuemin="1" aria-valuemax="5" aria-valuenow="3" aria-valuetext="${escapeHtml(NEW_COPY.liftUnrated)}" style="--v: 0.5;">
          <span class="k-lift-line" aria-hidden="true"><span class="k-lift-fill"></span></span>
          <span class="k-lift-stops" aria-hidden="true">${[0, 1, 2, 3, 4].map((i) => `<i style="--i: ${i};"></i>`).join('')}</span>
          <span class="k-lift-knob" aria-hidden="true"></span>
        </div>
        <div class="k-lift-ends" aria-hidden="true">
          <span>${escapeHtml(RATING_LABELS[1])}</span>
          <span class="k-now" id="liftNow"></span>
          <span>${escapeHtml(RATING_LABELS[5])}</span>
        </div>
        <div class="k-actions">
          <button type="button" class="k-btn is-solid" id="doneHomeBtn">${escapeHtml(UX_COPY.backToHome)}</button>
          <button type="button" class="k-btn" id="doneRestartBtn">${escapeHtml(UI_COPY.restart)}</button>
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
          <div class="cc-stack" role="group" aria-label="${escapeHtml(UX_COPY.layersLabel)}">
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
    stageHome: $('#stageHome'),
    tiles: $$('.k-tab'),
    sceneName: $('#sceneName'),
    sceneNameText: $('#sceneNameText'),
    playBtn: $('#playBtn'),
    playMinutes: $('#playMinutes'),
    previewToggle: $('#previewToggle'),
    stageSession: $('#stageSession'),
    backToHomeBtn: $('#backToHomeBtn'),
    moreBtn: $('#moreBtn'),
    homeMoreBtn: $('#homeMoreBtn'),
    homeMenu: $('#homeMenu'),
    moreMenu: $('#moreMenu'),
    fullscreenBtn: $('#fullscreenBtn'),
    cooldownNotice: $('#cooldownNotice'),
    guideBlock: $('#guideBlock'),
    guideLine: $('#guideLine'),
    timerReadout: $('#timerReadout'),
    durationTabs: $('#durationTabs'),
    primaryActionBtn: $('#primaryActionBtn'),
    stopBtn: $('#stopBtn'),
    touchBreathSwitch: $('#touchBreathSwitch'),
    autoCooldownSwitch: $('#autoCooldownSwitch'),
    nsdrSwitch: $('#nsdrSwitch'),
    doneOverlay: $('#doneOverlay'),
    doneMeta: $('#doneMeta'),
    liftSlider: $('#liftSlider'),
    liftNow: $('#liftNow'),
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
    sceneFeel: $('#sceneFeel'),
    sceneSpec: $('#sceneSpec'),
    scoreHome: $('#scoreHome'),
    scoreDims: $('#scoreDims'),
    scoreLive: $('#scoreLive'),
    kCount: $('#kCount'),
    kNum: $('#kNum'),
    primaryLabel: $('#primaryLabel'),
    kPhase: $('#kPhase'),
  };
  const sheets = { sound: el.soundDrawer, records: el.recordsDrawer, science: el.scienceModal };

  // ---------------------------------------------------------------- 사진 판과 숨 곡선
  const plate = createPlateEngine(root, ASSETS);
  const score = createBreathScore();

  function protocolIndexOf(id) {
    const idx = PROTOCOLS.findIndex((p) => p.id === id);
    return idx >= 0 ? idx : 0;
  }

  // ---------------------------------------------------------------- 첫 화면: 무대에 세울 장면
  let nameTimer = null;
  function renderSceneName(idx, { immediate = false } = {}) {
    const p = PROTOCOLS[idx];
    const apply = () => {
      // 이름은 두 줄, 첫 줄은 가늘게 둘째 줄은 굵게(확정 문구 그대로, 줄만 나눈다)
      const [a, b] = twoLines(p.cardTitle);
      el.sceneNameText.textContent = '';
      const l1 = document.createElement('span'); l1.textContent = a;
      const l2 = document.createElement('b'); l2.textContent = b;
      el.sceneNameText.append(l1, ' ', l2);
      el.sceneFeel.textContent = p.cardFeeling;
      el.sceneSpec.textContent = p.scienceLine;
      el.playMinutes.textContent = formatMinutesLabel(p.defaultDurationSec);
      el.sceneName.classList.remove('is-swapping');
      el.sceneFeel.classList.remove('is-swapping');
      drawScorePreview();
    };
    if (nameTimer) clearTimeout(nameTimer);
    if (immediate || !el.sceneNameText.textContent) { apply(); return; }
    el.sceneName.classList.add('is-swapping');
    el.sceneFeel.classList.add('is-swapping');
    nameTimer = setTimeout(apply, 170);
  }

  // 첫 화면의 숨 도면: 이 장면의 숨 한 주기를 초 단위 그대로 그리고, 구간마다 무엇을 몇 초 하는지 적는다.
  // 한 번 더 들이쉬는 구간은 들숨에 묶어 「두 번 들숨 3초, 날숨 6초」로 적고, 눈금은 들숨과 날숨의 경계에만 친다(score.mjs).
  // 곡선이 두 번에 나눠 오르는 턱을 글이 바로 풀어 준다(12-09 밤 맹검 세 판: 「들숨 3초」만 두면 그 턱이 그리다 만 실수처럼 보였다).
  // 「들숨 2초 + 1초」는 수식처럼 읽혔고, 「들숨 2초, 한 번 더 1초」는 3초 눈금을 넘쳤고, 가운데 눈금을 함께 치면
  // 2초와 1초로 갈려 「3초」가 한 번마다인지 합친 것인지 헷갈리고 도면 아래가 붐볐다. 이웃과 겹치면 옆으로 비켜 놓는다.
  // 아주 좁은 화면(320px)에서 초까지 넣으면 3초 눈금을 넘치니 그때만 「두 번 들숨」으로 줄인다.
  function scoreLabels(segs) {
    const out = [];
    let t = 0;
    for (const seg of segs) {
      const sec = `${seg.dur}${NEW_COPY.seconds}`;
      const prev = out[out.length - 1];
      if (seg.name === 'inhale2' && prev && prev.name === 'inhale') {
        prev.dur += seg.dur;
        prev.text = `${NEW_COPY.inhaleTwice} ${prev.dur}${NEW_COPY.seconds}`;
        prev.short = NEW_COPY.inhaleTwice;
      } else {
        const word = seg.name === 'exhale' ? NEW_COPY.exhaleShort : seg.name.startsWith('inhale') ? NEW_COPY.inhaleShort : '';
        out.push({ name: seg.name, t, dur: seg.dur, text: word ? `${word} ${sec}` : sec });
      }
      t += seg.dur;
    }
    return out;
  }
  function drawScorePreview() {
    if (focusIdx < 0) return;
    const p = PROTOCOLS[focusIdx];
    const info = score.drawPreview(el.scoreHome, p);
    el.scoreDims.textContent = '';
    const W = el.scoreDims.getBoundingClientRect().width || info.width;
    const GAP = 8;
    const items = scoreLabels(info.segs).map((g) => {
      const n = document.createElement('span');
      n.textContent = g.text;
      el.scoreDims.append(n);
      let w = n.getBoundingClientRect().width;
      if (g.short && w > g.dur * info.pps + 1) { n.textContent = g.short; w = n.getBoundingClientRect().width; }
      return { n, mid: (g.t + g.dur / 2) * info.pps, w };
    });
    // 가운데에 놓고, 겹치면 왼쪽부터 밀고, 오른쪽 끝을 넘으면 오른쪽부터 당긴다
    let edge = 0;
    for (const it of items) { it.x = Math.max(edge, it.mid - it.w / 2); edge = it.x + it.w + GAP; }
    let limit = W;
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const it = items[i];
      if (it.x + it.w > limit) it.x = Math.max(0, limit - it.w);
      limit = it.x - GAP;
    }
    for (const it of items) { it.n.style.left = `${it.x.toFixed(1)}px`; }
  }
  window.addEventListener('resize', drawScorePreview);
  document.fonts?.ready?.then(drawScorePreview);

  function setFocus(idx, { silent = false, immediate = false } = {}) {
    const next = ((idx % PROTOCOLS.length) + PROTOCOLS.length) % PROTOCOLS.length;
    const changed = next !== focusIdx;
    focusIdx = next;
    // 장면 넷은 하나만 고르는 묶음이다. 고른 칸 하나만 Tab에 서고, 방향키 · 숫자로 고르면 초점도 그 칸으로 옮긴다
    // (넷 다 Tab에 서면 시작 단추로 가는 길에 지나는 칸마다 장면이 바뀌어, 고른 장면 대신 마지막 장면이 시작됐다)
    const tileHadFocus = el.tiles.includes(document.activeElement);
    el.tiles.forEach((t, i) => {
      t.classList.toggle('is-focused', i === next);
      t.setAttribute('aria-checked', String(i === next));
      t.tabIndex = i === next ? 0 : -1;
    });
    if (tileHadFocus && document.activeElement !== el.tiles[next]) el.tiles[next].focus({ preventScroll: true });
    plate.setWorld(next, { immediate });
    if (changed || immediate) renderSceneName(next, { immediate });
    if (changed && !silent) {
      soundEngine.playSoftTouch(TOUCH_NOTES[PROTOCOLS[next].id] || 130.81);
      if (previewEnabled && audioArmed && view === 'home') soundEngine.previewMode(PROTOCOLS[next]);
    }
  }

  // 첫 손길이 닿으면 소리가 열린다. 그 뒤로는 장면을 넘길 때마다 그 장면의 소리가 들린다.
  function armAudio(e) {
    if (audioArmed) return;
    audioArmed = true;
    // 소리 단추와 시작 단추는 누름이 끝난 뒤 제 일을 한다. 누르는 순간 미리 듣기를 먼저 틀면, 소리를 끄려고 누른 손님에게
    // 소리가 한 번 울리고 누름이 취소되면 켜진 채 남았다
    if (e?.target?.closest?.('#previewToggle, #playBtn')) return;
    if (previewEnabled && view === 'home') soundEngine.previewMode(PROTOCOLS[focusIdx]);
  }
  window.addEventListener('pointerdown', armAudio, { capture: true, passive: true });
  window.addEventListener('keydown', armAudio, { capture: true });

  // ---------------------------------------------------------------- 자동 숨김(세션)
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
    resetLift();
    resetWords();
    const idx = protocolIndexOf(protocolId);
    setFocus(idx, { silent: true, immediate });
    session.selectMode(protocolId);
    const proto = session.getState().protocol;
    applyProtocolVisuals(proto);
    if (!immediate) soundEngine.playTransitionSwell(proto.audioPreset.chordHz[0] || 98);
    plate.setDone(false, { immediate });
    plate.setSessionPresence(true, { immediate });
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
    plate.setDone(false);
    plate.setSessionPresence(false);
    setView('home');
    requestAnimationFrame(() => el.playBtn.focus({ preventScroll: true }));
    if (previewEnabled && audioArmed) soundEngine.previewMode(PROTOCOLS[focusIdx]);
  }

  function showDone(state) {
    const { protocol } = state;
    const sec = state.lastResult ? state.lastResult.completedSec : state.elapsedSec;
    const minsText = sec >= 60 ? `${Math.round(sec / 60)}${UI_COPY.minutesUnit}` : `${Math.max(1, Math.round(sec))}초`;
    el.doneMeta.textContent = `${protocol.cardTitle} ${minsText}`;
    resetLift();
    plate.setDone(true);
    releaseWakeLock();
    setView('done');
    requestAnimationFrame(() => el.liftSlider.focus({ preventScroll: true }));
  }

  // ---------------------------------------------------------------- 장면별 화면 맞추기
  let renderedProtocolId = null;
  function applyProtocolVisuals(protocol) {
    if (!protocol || renderedProtocolId === protocol.id) return;
    renderedProtocolId = protocol.id;
    root.dataset.protocol = protocol.id;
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

  // ---------------------------------------------------------------- 더보기 메뉴(세션과 첫 화면에 하나씩, 한 번에 하나만 열린다)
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
      if (!compactQuery.matches || sideSheetQuery.matches || e.target.closest('button')) return;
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

  // ---------------------------------------------------------------- 안내 글
  // 숨 방향은 숫자 바로 아래 첫 줄(kPhase)에 늘 보인다. 둘째 줄(guideLine)에는 그 밖의 안내만 뜬다:
  // 손끝 호흡을 켠 처음 8초의 방법, 신체 이완 장면에서 40초마다 바뀌는 한 줄.
  let shownText = '';
  let pendingText = '';
  let lineTimer = null;
  let sessionStartedAt = 0;

  function resetWords() {
    shownText = '';
    pendingText = '';
    if (lineTimer) { clearTimeout(lineTimer); lineTimer = null; }
    el.guideLine.textContent = '';
    el.guideBlock.classList.remove('is-on', 'is-switching');
    sessionStartedAt = performance.now();
  }

  function setLine(text) {
    if (text === shownText || text === pendingText) return;
    pendingText = text;
    if (lineTimer) clearTimeout(lineTimer);
    if (!shownText || reduceMotionQuery.matches) {
      shownText = text;
      pendingText = '';
      el.guideLine.textContent = text;
      return;
    }
    el.guideBlock.classList.add('is-switching');
    lineTimer = setTimeout(() => {
      lineTimer = null;
      shownText = text;
      pendingText = '';
      el.guideLine.textContent = text;
      el.guideBlock.classList.remove('is-switching');
    }, 240);
  }

  function renderWords(state) {
    const { status } = state;
    if (status === SESSION_STATUS.IDLE) {
      setLine(BREATH_COPY.idle);
      el.guideBlock.classList.add('is-on');
      return;
    }
    const awake = !root.classList.contains('is-ambient');
    const sinceStart = (performance.now() - sessionStartedAt) / 1000;
    // 숨 방향은 첫 줄(kPhase)이 맡는다. 둘째 줄에 같은 말을 숨겨 두면 화면 낭독기가 두 번 읽었다
    let text = '';
    let on = false;
    if (state.touchBreathEnabled && sinceStart < 8) {
      text = UX_COPY.touchBreathHint;
      on = true;
    } else if (state.nsdrGuide) {
      // 신체 이완 안내는 내용이라 40초마다 새 줄이 뜬다. 읽을 만큼만 머물고 물러난다.
      text = state.nsdrGuide;
      on = awake || (state.elapsedSec % 40) < GUIDE_SHOW_SEC;
    }
    setLine(text);
    el.guideBlock.classList.toggle('is-on', on);
  }

  function setSwitch(node, on) {
    node.setAttribute('aria-checked', String(Boolean(on)));
  }

  // ---------------------------------------------------------------- 숨 계기: 남은 초, 숨 곡선
  // 숫자는 이 구간에서 남은 초다. 들이마실수록 굵어지고 내쉴수록 가늘어진다(브랜드의 굵기 대비가 곧 숨의 양).
  let breathHistory = [];
  let lastCountText = '';
  let lastCountWeight = 0;
  let lastCountMode = '';
  function renderInstrument(state, primaryLabel) {
    const { breath, status, protocol } = state;
    if (el.primaryLabel.textContent !== primaryLabel) el.primaryLabel.textContent = primaryLabel;
    el.primaryActionBtn.classList.toggle('is-solid', status !== SESSION_STATUS.RUNNING);

    // 초점 장면은 숨을 세지 않는다(남은 시간을 보인다). 손끝 호흡은 스스로 쉬는 숨이라 세지 않는다.
    const mode = status === SESSION_STATUS.IDLE ? 'none'
      : breath.stageId === 'steady-focus' ? 'clock'
        : state.touchBreathEnabled ? 'none' : 'breath';
    if (mode !== lastCountMode) { lastCountMode = mode; root.dataset.count = mode; }
    let text = '';
    if (mode === 'clock') text = formatClock(state.remainingSec);
    else if (mode === 'breath') {
      const seg = (BREATH_CYCLES[breath.stageId] || []).find((x) => x.name === breath.phaseName);
      const left = seg ? seg.dur * (1 - breath.phaseProgress) : 0;
      text = String(Math.max(1, Math.ceil(left - 1e-6)));
    }
    if (text !== lastCountText) { lastCountText = text; el.kNum.textContent = text; }
    const phaseText = status === SESSION_STATUS.IDLE ? '' : breath.phaseLabel;
    if (el.kPhase.textContent !== phaseText) el.kPhase.textContent = phaseText;
    const weight = mode === 'breath' ? Math.round((300 + 340 * breath.breathValue) / 20) * 20 : 300;
    if (weight !== lastCountWeight) { lastCountWeight = weight; el.kCount.style.fontWeight = String(weight); }

    // 손끝 호흡은 엔진 곡선과 다르게 쉬므로 실제로 쉰 숨을 기록해 그린다
    let history = null;
    if (state.touchBreathEnabled) {
      const lastAt = breathHistory.length ? breathHistory[breathHistory.length - 1].t : -1;
      if (state.elapsedSec < lastAt) breathHistory = [];
      if (state.elapsedSec > lastAt) breathHistory.push({ t: state.elapsedSec, v: breath.breathValue });
      while (breathHistory.length && breathHistory[0].t < state.elapsedSec - SCORE_WINDOW_SEC) breathHistory.shift();
      history = breathHistory;
    } else if (breathHistory.length) breathHistory = [];
    if (view === 'session') score.drawLive(el.scoreLive, state, history);
  }

  // ---------------------------------------------------------------- 세션 상태 → 화면과 장면
  let lastRenderedStatus = null;
  function renderFromState(state) {
    const { protocol, breath, status } = state;
    applyProtocolVisuals(protocol);
    if (status !== lastRenderedStatus) {
      lastRenderedStatus = status;
      if (view === 'session') wakeAmbientControls();
    }

    renderWords(state);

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

    // 아래 줄의 작은 시간은 남은 시간이다. 재생기처럼 빼기표를 붙여 지난 시간과 헷갈리지 않게 한다
    const clockText = `−${formatClock(state.remainingSec)}`;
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

    // 멈춤 단추: 숨 쉬는 동안은 테 없는 「잠시 멈춤」 글이고, 멈추면 흰 이어 듣기 단추와 마치기가 나란히 선다
    const primaryLabel = status === SESSION_STATUS.RUNNING ? UI_COPY.pause
      : status === SESSION_STATUS.PAUSED ? UI_COPY.resume : UI_COPY.start;
    if (el.primaryActionBtn.getAttribute('aria-label') !== primaryLabel) el.primaryActionBtn.setAttribute('aria-label', primaryLabel);
    renderInstrument(state, primaryLabel);
    root.classList.toggle('is-paused', status === SESSION_STATUS.PAUSED);
    root.classList.toggle('is-idle', status === SESSION_STATUS.IDLE);

    setSwitch(el.touchBreathSwitch, state.touchBreathEnabled);
    el.stageSession.classList.toggle('is-touch-breath', state.touchBreathEnabled);
    el.autoCooldownSwitch.hidden = protocol.id !== 'focus';
    setSwitch(el.autoCooldownSwitch, state.autoCooldown);
    el.nsdrSwitch.hidden = protocol.id !== 'recover';
    setSwitch(el.nsdrSwitch, state.nsdrEnabled);

    plate.updateSession({
      breathValue: breath.breathValue,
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

  // ---------------------------------------------------------------- 첫 화면 조작
  window.addEventListener('pointermove', (e) => {
    if (view === 'session' && e.pointerType !== 'touch') wakeAmbientControls();
  }, { passive: true });

  function startFocused() {
    if (view !== 'home') return;
    enterSession(PROTOCOLS[focusIdx].id, { autoStart: true });
  }

  el.tiles.forEach((tile, idx) => {
    tile.addEventListener('focus', () => {
      if (view === 'home' && tile.matches(':focus-visible')) setFocus(idx);
    });
    // 장면 이름은 장면을 고르기만 한다. 시작은 아래 단추 하나가 맡는다.
    tile.addEventListener('click', () => {
      if (view === 'home' && idx !== focusIdx) setFocus(idx);
    });
  });
  el.playBtn.addEventListener('click', startFocused);
  // 누른 것이 손끝으로도 느껴지게 짧게 한 번 떤다(되는 기기에서만)
  const buzz = () => { try { navigator.vibrate?.(8); } catch (_) { /* 진동이 없는 기기 */ } };
  el.playBtn.addEventListener('click', buzz);
  el.primaryActionBtn.addEventListener('click', buzz);

  // 무대를 옆으로 밀면 장면이 바뀐다.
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
    try { window.localStorage.setItem(PREVIEW_KEY, previewEnabled ? '1' : '0'); } catch (_) { /* 저장소를 못 쓰는 환경 */ }
    audioArmed = true;
    if (previewEnabled && view === 'home') soundEngine.previewMode(PROTOCOLS[focusIdx]);
    else soundEngine.stopPreview();
  });

  // ---------------------------------------------------------------- 세션 조작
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
    sessionStartedAt = performance.now();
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
    if (e.target.closest('button, input, a, .k-top, .k-foot, .more-menu')) return;
    activeTouchPointerId = e.pointerId;
    session.setTouchHolding(true);
  });
  function releaseTouchHold() {
    if (activeTouchPointerId === null) return;
    activeTouchPointerId = null;
    session.setTouchHolding(false);
  }
  window.addEventListener('pointerup', releaseTouchHold);
  window.addEventListener('pointercancel', releaseTouchHold);
  window.addEventListener('blur', releaseTouchHold);

  // ---------------------------------------------------------------- 끝 화면: 손잡이 하나
  // 끄는 대로 사진 판이 밝아진다. 보고 알게 되는 것: 오른쪽이 가볍고 맑은 쪽이라는 것. 놓으면 그 자리가 저장된다.
  let liftValue = 0.5;
  let liftRated = false;
  const ratingOf = (v) => Math.round(clamp01(v) * 4) + 1;
  function applyLift(v, { rated = liftRated } = {}) {
    liftValue = clamp01(v);
    const score = ratingOf(liftValue);
    el.liftSlider.style.setProperty('--v', String(liftValue));
    el.liftSlider.setAttribute('aria-valuenow', String(score));
    el.liftSlider.dataset.score = String(score);
    el.liftSlider.setAttribute('aria-valuetext', rated ? RATING_LABELS[score] : NEW_COPY.liftUnrated);
    el.liftSlider.classList.toggle('is-rated', rated);
    el.liftNow.textContent = rated ? RATING_LABELS[score] : '';
    plate.setLift(rated ? 0.10 + 0.90 * liftValue : 0.42);
  }
  function resetLift() {
    liftRated = false;
    applyLift(0.5, { rated: false });
  }
  function commitLift(v) {
    liftRated = true;
    const score = ratingOf(v);
    applyLift((score - 1) / 4, { rated: true });
    session.rateLastSession(score);
    if (openSheet === 'records') renderRecordsSheet();
  }
  {
    const node = el.liftSlider;
    const fromX = (clientX) => {
      const r = node.getBoundingClientRect();
      const pad = 7; // 손잡이 반지름만큼 안쪽이 실제 길이다
      return clamp01((clientX - r.left - pad) / Math.max(1, r.width - pad * 2));
    };
    node.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      node.setPointerCapture?.(e.pointerId);
      node.classList.add('is-dragging');
      liftRated = true;
      applyLift(fromX(e.clientX), { rated: true });
    });
    node.addEventListener('pointermove', (e) => {
      if (node.classList.contains('is-dragging') && node.hasPointerCapture?.(e.pointerId)) applyLift(fromX(e.clientX), { rated: true });
    });
    const end = () => {
      if (!node.classList.contains('is-dragging')) return;
      node.classList.remove('is-dragging');
      commitLift(liftValue);
    };
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
    node.addEventListener('keydown', (e) => {
      const now = ratingOf(liftValue);
      let next = null;
      // 답하기 전에도 손잡이는 가운데(3)에 보인다. 방향키는 거기서 한 칸 옮기고, Enter · 스페이스는 가운데를 답으로 둔다
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = now + 1;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = now - 1;
      else if (e.key === 'Home') next = 1;
      else if (e.key === 'End') next = 5;
      else if (/^[1-5]$/.test(e.key)) next = Number(e.key);
      else if (e.key === 'Enter' || e.key === ' ') next = now;
      if (next === null) return;
      e.preventDefault();
      commitLift((Math.min(5, Math.max(1, next)) - 1) / 4);
    });
  }
  el.doneRestartBtn.addEventListener('click', () => {
    resetLift();
    resetWords();
    plate.setDone(false);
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
      if (menuOpen) return;
      const onControl = active && active !== document.body && active.closest('button, a');
      // 장면 칸에 초점이 있으면 위아래 방향키도 장면을 옮긴다(하나 고르기 묶음의 약속)
      const onTile = el.tiles.includes(active);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || (onTile && (e.key === 'ArrowDown' || e.key === 'ArrowUp'))) {
        e.preventDefault();
        setFocus(focusIdx + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1));
      } else if (/^[1-4]$/.test(e.key)) {
        setFocus(Number(e.key) - 1);
      } else if ((e.key === 'Enter' || e.code === 'Space') && !onControl) {
        e.preventDefault();
        startFocused();
      }
      return;
    }

    if (view === 'session' && e.code === 'Space' && !menuOpen) {
      if (active && active !== document.body && active.closest('button, [role="slider"], a')) return;
      e.preventDefault();
      if (session.getState().touchBreathEnabled) {
        if (!e.repeat) session.setTouchHolding(true);
      } else {
        session.togglePause();
      }
      wakeAmbientControls();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && view === 'session' && session.getState().touchBreathEnabled) {
      session.setTouchHolding(false);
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
  resetLift();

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
    plate.setSessionPresence(true, { immediate: true });
    plate.setDone(true, { immediate: true });
    el.doneMeta.textContent = `${proto.cardTitle} ${formatMinutesLabel(proto.defaultDurationSec)}`;
    setView('done');
  } else {
    setView('home');
  }

  if (qDrawer === 'sound') openSheetPanel('sound');
  else if (qDrawer === 'presets') openSheetPanel('sound', { focusPresets: true });
  else if (qDrawer === 'records') openSheetPanel('records');
  else if (qDrawer === 'science') openSheetPanel('science');

  // 여는 순간: 검은 화면에서 장면이 한 번 숨을 들이쉬듯 밝아 온다(한 번뿐).
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('is-opening')));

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
      getLift: () => ({ value: liftValue, rated: liftRated }),
      getLoadedPlates: () => plate.getLoadedCount(),
      getFrameCount: () => plate.getFrameCount(),
      getWorld: () => plate.getWorld(),
      getShade: () => plate.getShade(),
      session,
      soundEngine,
      storage,
      plate,
    };
  }

  return {
    destroy() {
      if (ambientTimer) clearTimeout(ambientTimer);
      if (cooldownNoticeTimer) clearTimeout(cooldownNoticeTimer);
      releaseWakeLock();
      plate.destroy();
      session.destroy();
      soundEngine.destroy();
    },
  };
}

if (typeof document !== 'undefined') {
  const mountRoot = document.getElementById('app');
  if (mountRoot) mountSynkCalm(mountRoot);
}
