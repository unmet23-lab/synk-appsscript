// SYNK Think 화면
// 모든 사용자 입력은 textContent와 value로만 그린다(HTML 문자열 주입 0줄).
// 카드와 브리프는 이 탭 메모리에만 있다. 저장은 주간 숫자와, 사용자가 고른 임시 저장 한 장뿐이다.

import {
  COPY, formatWeekly,
  createSessionEngine, STATES, DUMP_LIMIT_MS,
  createVoiceCapture,
  runSocratic,
  buildCard,
  privacyState,
  stateFromDetection,
  SENSITIVE_FLAG,
  createThinkStorage,
  createRingModel,
  MICROCOPY,
  fallbackReasonLabel,
  CARD_SIZE,
  CARD_FONTS,
  paintThinkCard,
  cardToMarkdown,
  exportFileName,
} from './core/index.mjs';

// ------------------------------------------------------------------ 작은 도구
function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'spellcheck') {
      // spellcheck는 false도 실제로 꺼야 하므로 건너뛰지 않는다.
      node.spellcheck = Boolean(v);
      node.setAttribute('spellcheck', v ? 'true' : 'false');
      continue;
    }
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) node.addEventListener(ev, fn);
    else if (k in node && typeof v !== 'string') node[k] = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of [].concat(children)) if (c) node.append(c);
  return node;
}

function safeLocalStorage() {
  try { return window.localStorage; } catch (_) { return null; }
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) { /* 아래 방법으로 */ }
  const ta = el('textarea', { 'aria-hidden': 'true', readonly: true });
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  ta.style.left = '0';
  ta.style.top = '0';
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
  ta.remove();
  return ok;
}

// 완료 표시: 움직임(.is-done)과 함께, 움직임을 줄인 환경에서도 보이는 테두리(data-done)와 상태 줄 알림을 같이 준다.
const doneTimers = new WeakMap();
function flash(btn, statusLine, message) {
  btn.classList.remove('is-done');
  void btn.offsetWidth;
  btn.classList.add('is-done');
  btn.dataset.done = 'true';
  clearTimeout(doneTimers.get(btn));
  doneTimers.set(btn, setTimeout(() => { delete btn.dataset.done; }, 2400));
  if (statusLine && message) announce(statusLine, message);
}

function announce(statusLine, message) {
  // 같은 문구를 다시 알려도 낭독되도록 한 번 비운 뒤 채운다.
  statusLine.textContent = '';
  requestAnimationFrame(() => { statusLine.textContent = message; });
}

// 복사에 실패하면 브리프 글을 통째로 골라 두어 바로 직접 복사할 수 있게 한다.
function selectForManualCopy(node) {
  try {
    const range = document.createRange();
    range.selectNodeContents(node);
    const sel = window.getSelection();
    if (sel) { sel.removeAllRanges(); sel.addRange(range); }
  } catch (_) { /* 고르기를 못 해도 안내 문구는 남는다 */ }
  node.focus({ preventScroll: false });
}

// 내려받기: 숨은 링크를 한 번 눌러 이 기기에 저장한다(서버로 보내지 않는다).
function saveLink(href, name) {
  const a = el('a', { href, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
}

// 카드 이미지가 쓰는 글꼴과 로고를 한 번만 불러 둔다. 로고를 못 풀었으면 이번 카드는 로고 없이 그리고 다음 저장 때 다시 불러온다.
let cardAssets = null;
function loadCardAssets() {
  if (!cardAssets) {
    const loading = (async () => {
      if (document.fonts && typeof document.fonts.load === 'function') {
        await Promise.all(CARD_FONTS.map((f) => document.fonts.load(f, '가A1').catch(() => null)));
      }
      const logo = new Image();
      logo.src = './assets/brand/synk-master-white.svg';
      try {
        await logo.decode();
        return { logo };
      } catch (_) {
        return { logo: null };
      }
    })();
    cardAssets = loading;
    loading.then((a) => { if (!a.logo && cardAssets === loading) cardAssets = null; });
  }
  return cardAssets;
}

async function downloadCardImage(card) {
  const { logo } = await loadCardAssets();
  const now = new Date();
  const canvas = el('canvas', { width: CARD_SIZE.width, height: CARD_SIZE.height });
  const ctx = canvas.getContext('2d');
  if (!ctx || !paintThinkCard(ctx, card, { logo, date: now })) throw new Error('paint');
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('encode');
  const url = URL.createObjectURL(blob);
  saveLink(url, exportFileName('png', now));
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function downloadMarkdown(card) {
  const now = new Date();
  const md = cardToMarkdown(card, { date: now });
  if (!md) throw new Error('empty');
  saveLink(`data:text/markdown;charset=utf-8,${encodeURIComponent(md)}`, exportFileName('md', now));
}

// ------------------------------------------------------------------ 상태
const storage = createThinkStorage({ storage: safeLocalStorage(), now: () => new Date() });
const ring = createRingModel({ limitMs: DUMP_LIMIT_MS });

const mem = {
  socratic: null,
  answers: {},
  card: null,
  privacy: privacyState(''),
  restored: false,
};

let rerenderOnChange = true;
const engine = createSessionEngine({
  onChange: ({ event }) => {
    if (!rerenderOnChange) return;
    if (event === 'preset' || event === 'voice_expired' || event === 'listening') return;
    render();
  },
});

const voice = createVoiceCapture({
  env: window,
  onPulse: ({ kind }) => ring.pulse(kind, performance.now()),
  // 인식기가 실제로 듣기 시작한 순간부터 90초를 센다.
  onListeningStart: () => { if (engine.markListeningStart()) ring.reset(); },
  onTranscript: ({ finalText, interim }) => updateLive(finalText, interim),
  onFinish: ({ text, fallbackReason }) => {
    if (engine.state !== STATES.DUMPING_VOICE) return;
    // 마이크를 쓸 수 없거나 인식이 끊기면 모인 전사를 들고 글로 짧게 적기로 넘어간다(90초를 새로 잰다).
    // 사용자가 말하기를 마친 뒤 마무리 중에 끊긴 것이면 글 적기로 되돌리지 않고 확인 칸으로 보낸다.
    if (fallbackReason && !voiceStopRequested) engine.switchToText(text, { fallbackReason });
    else engine.finishVoice(text, { fallbackReason });
  },
});
// 「말하기 마치기」를 누른 뒤인지(음성을 시작할 때마다 되돌린다)
let voiceStopRequested = false;

// 주 단추 단축키: Ctrl+Enter(맥은 Cmd+Enter). 글자 조합 중에는 받지 않는다.
const IS_MAC = /Mac|iPhone|iPad/.test(
  (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '',
);
function primaryShortcut(btn) {
  btn.dataset.shortcut = 'primary';
  btn.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter');
  return btn;
}
// 마우스와 키보드가 있는 화면에서만 보이는 단축키 표시(낭독은 aria-keyshortcuts가 맡는다)
function shortcutHint() {
  return el('span', { class: 'kbd-hint', 'aria-hidden': 'true' }, [
    el('kbd', { text: IS_MAC ? '⌘' : 'Ctrl' }),
    el('kbd', { text: 'Enter' }),
  ]);
}
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
  if (e.isComposing || e.keyCode === 229 || e.repeat) return;
  const btn = main.querySelector('[data-shortcut="primary"]');
  if (!btn || btn.disabled) return;
  e.preventDefault();
  btn.click();
});

// ------------------------------------------------------------------ 뼈대
const root = document.getElementById('app');
const shell = el('div', { class: 'shell' });
// 머리: 정본 블레이드 패싯 로고 + 1px 세로선 + 제품 이름(SYNK Latin)
const top = el('header', { class: 'top dk' }, [
  el('div', { class: 'wrap' }, [
    el('div', { class: 'brand' }, [
      el('img', { class: 'brand-logo', src: './assets/brand/synk-master-white.svg', alt: 'SYNK', height: '24' }),
      el('span', { class: 'brand-rule', 'aria-hidden': 'true' }),
      el('span', { class: 'brand-sub', text: 'Think' }),
    ]),
    el('span', { class: 'top-mark', text: 'SYNK SHIFT' }),
  ]),
]);
const main = el('main', { class: 'main' });
const weekly = el('p', { class: 'weekly', 'aria-live': 'polite' });
const clearBtn = el('button', { class: 'btn-text', type: 'button', text: COPY.buttons.clearAll, on: { click: clearEverything } });
// 꼬리: 순흑 바탕에 주간 기록, 기록 지우기, 초대형 synk 워드마크(꾸밈이라 낭독하지 않는다)
const foot = el('footer', { class: 'foot dk' }, [
  el('div', { class: 'wrap foot-row' }, [weekly, clearBtn]),
  el('div', { class: 'word', 'aria-hidden': 'true', text: 'synk' }),
]);
// 시각 링은 aria-hidden이라, 남은 시간은 화면 전환에도 사라지지 않는 이 줄로만 화면 낭독기에 알린다.
const timeLive = el('p', { class: 'sr-only', 'aria-live': 'polite', 'data-live': 'time' });
shell.append(top, main, foot, timeLive);
root.append(shell);

let ringCanvas = null;
let ringSec = null;
let liveFinal = null;
let liveInterim = null;

function refreshWeekly() {
  weekly.textContent = formatWeekly(storage.displayWeekly());
}

// ------------------------------------------------------------------ 링 그리기
function makeRing(small = false) {
  const wrap = el('div', { class: `ring-wrap${small ? ' is-small' : ''}`, 'aria-hidden': 'true' });
  ringCanvas = el('canvas');
  ringSec = el('div', { class: 'ring-sec' });
  wrap.append(ringCanvas, ringSec);
  return wrap;
}

const motionQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const reducedMotion = () => Boolean(motionQuery && motionQuery.matches);

function drawRing(t) {
  if (!ringCanvas || !ringCanvas.isConnected) return;
  const rect = ringCanvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (ringCanvas.width !== w || ringCanvas.height !== h) { ringCanvas.width = w; ringCanvas.height = h; }
  const ctx = ringCanvas.getContext('2d');
  if (!ctx) return;
  const dumping = engine.state === STATES.DUMPING_TEXT || engine.state === STATES.DUMPING_VOICE;
  const remaining = dumping ? engine.remainingMs() : DUMP_LIMIT_MS;
  const s = ring.sample(t, remaining);
  // 움직임을 줄인 환경에서는 숨결과 박동을 0으로 두고 남은 시간 호만 그린다.
  const still = reducedMotion();
  const idleBreath = dumping || still ? 0 : (Math.sin(t / 1400) + 1) * 0.5 * 0.35;
  const energy = still ? 0 : Math.max(s.energy, idleBreath);
  const cx = w / 2;
  const cy = h / 2;
  const base = Math.min(w, h) * 0.38;
  const r = base * (1 + energy * 0.06);
  ctx.clearRect(0, 0, w, h);

  // 숨결 빛(순흑 무대 위 절제된 흰 빛)
  const glow = ctx.createRadialGradient(cx, cy, base * 0.6, cx, cy, base * 1.32);
  glow.addColorStop(0, 'rgba(255,255,255,0)');
  glow.addColorStop(0.7, `rgba(255,255,255,${0.03 + energy * 0.1})`);
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, base * 1.32, 0, Math.PI * 2);
  ctx.fill();

  // 바탕 고리
  ctx.lineWidth = Math.max(2, 3 * dpr);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  // 남은 시간 호: 적거나 말하는 동안은 솔리오 골드, 기다리는 동안은 흰색
  ctx.strokeStyle = dumping ? '#FED027' : '#FFFFFF';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(3, (4 + energy * 3) * dpr);
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * s.progress);
  ctx.stroke();

  if (ringSec) {
    const label = dumping ? String(s.seconds) : '90';
    if (ringSec.textContent !== label) ringSec.textContent = label;
  }
}

// 상시 rAF 박동은 움직임을 줄이지 않은 환경에서만 돈다.
let rafId = 0;
function frame(t) {
  rafId = 0;
  drawRing(t);
  if (!reducedMotion()) rafId = requestAnimationFrame(frame);
}
function startLoop() {
  if (!rafId && !reducedMotion()) rafId = requestAnimationFrame(frame);
}
function drawStill() {
  requestAnimationFrame((t) => drawRing(t));
}
startLoop();
if (motionQuery) {
  const onMotionChange = () => { if (reducedMotion()) drawStill(); else startLoop(); };
  if (typeof motionQuery.addEventListener === 'function') motionQuery.addEventListener('change', onMotionChange);
  else if (typeof motionQuery.addListener === 'function') motionQuery.addListener(onMotionChange);
}

// 남은 시간 알림: 적거나 말하는 동안 30초, 10초에 한 번씩, 90초가 끝나 확인 화면으로 옮긴 뒤 한 번 알린다.
const timeAlert = { left30: false, left10: false, expiredPending: false };
function resetTimeAlerts() {
  timeAlert.left30 = false;
  timeAlert.left10 = false;
  timeAlert.expiredPending = false;
}

setInterval(() => {
  const r = engine.tick();
  // 글 모드는 tick() 안에서 이미 확인 화면으로 옮겨 그렸으니 바로 알리고, 음성 모드는 전사를 받아 옮긴 뒤 render()에서 알린다.
  if (r.expired && engine.state === STATES.REVIEW_TEXT) announce(timeLive, COPY.timeAlerts.expired);
  else if (r.expired) timeAlert.expiredPending = true;
  if (r.expired && r.mode === 'voice') voice.finish();
  if (!r.expired && (engine.state === STATES.DUMPING_TEXT || engine.state === STATES.DUMPING_VOICE)) {
    if (r.remainingMs <= 10_000 && !timeAlert.left10) {
      timeAlert.left10 = true;
      timeAlert.left30 = true;
      announce(timeLive, COPY.timeAlerts.left10);
    } else if (r.remainingMs <= 30_000 && !timeAlert.left30) {
      timeAlert.left30 = true;
      announce(timeLive, COPY.timeAlerts.left30);
    }
  }
  // 움직임을 줄인 환경: 타이머가 도는 동안 남은 초와 호만 조용히 갱신한다.
  if (reducedMotion() && (engine.state === STATES.DUMPING_TEXT || engine.state === STATES.DUMPING_VOICE)) drawRing(performance.now());
}, 250);

// ------------------------------------------------------------------ 밴드 도구
// 확정 제목을 첫 쉼표에서 가는 줄과 굵은 줄로 나눈다. 두 줄 사이 공백 한 칸을 남겨 textContent가 원문과 같다.
function titleLines(text) {
  const cut = text.indexOf(', ');
  if (cut < 0) return [el('span', { class: 'l2', text })];
  return [el('span', { class: 'l1', text: text.slice(0, cut + 1) }), ' ', el('span', { class: 'l2', text: text.slice(cut + 2) })];
}

// 순흑 무대(선언문, 링)
function darkBand(kind, children) {
  return el('div', { class: `${kind} dk` }, [el('div', { class: 'wrap' }, children)]);
}

// 순백 작업 무대
function stageBand(children, narrow = false) {
  return el('div', { class: 'stage wh' }, [el('div', { class: `wrap${narrow ? ' is-narrow' : ''}` }, children)]);
}

// 적기, 말하기 화면의 순흑 링 무대
function ringBand(meta, live = false) {
  return darkBand('stage-dk', [makeRing(), el('span', { class: `stage-meta${live ? ' is-live' : ''}`, 'aria-hidden': 'true', text: meta })]);
}

// ------------------------------------------------------------------ 화면별
function viewIdle() {
  const presetIds = COPY.presets.map((p) => p.id);
  const jelly = el('div', { class: 'jelly is-presets has-value', role: 'group', 'aria-label': COPY.presets.map((p) => p.label).join(', ') });
  jelly.style.setProperty('--n', String(presetIds.length));
  jelly.style.setProperty('--idx', String(presetIds.indexOf(engine.preset)));
  jelly.append(el('span', { class: 'jelly-thumb' }));
  for (const p of COPY.presets) {
    const b = el('button', {
      class: 'jelly-btn',
      type: 'button',
      text: p.label,
      'aria-pressed': String(engine.preset === p.id),
      on: {
        click: () => {
          const from = presetIds.indexOf(engine.preset);
          const to = presetIds.indexOf(p.id);
          engine.setPreset(p.id);
          jelly.dataset.dir = to >= from ? 'fwd' : 'back';
          jelly.style.setProperty('--idx', String(to));
          for (const btn of jelly.querySelectorAll('.jelly-btn')) btn.setAttribute('aria-pressed', String(btn === b));
        },
      },
    });
    jelly.append(b);
  }

  const startText = el('button', {
    class: 'btn btn-ivory',
    type: 'button',
    text: COPY.buttons.writeText,
    on: { click: () => engine.startText() },
  });
  const startVoice = el('button', {
    class: 'btn btn-glass',
    type: 'button',
    text: COPY.buttons.speakVoice,
    'aria-describedby': VOICE_NOTICE_ID,
    on: { click: beginVoice },
  });
  // 외부 전송 고지는 음성 단추보다 앞에 둔다(390px 첫 화면과 화면 낭독 순서 모두 단추보다 먼저 읽힌다).
  const voiceNotice = el('div', { class: 'panel voice-notice', id: VOICE_NOTICE_ID }, [
    el('p', { class: 'note is-strong', text: COPY.notices.voiceExternal }),
    el('p', { class: 'note', text: COPY.notices.noRawAudio }),
  ]);
  const title = el('h1', { class: 'title', tabindex: '-1' }, titleLines(COPY.title));

  const view = el('section', { class: 'view' }, [
    darkBand('hero', el('div', { class: 'hero-grid' }, [
      el('div', { class: 'hero-copy' }, [
        el('span', { class: 'kick', 'aria-hidden': 'true', text: 'SYNK SHIFT' }),
        title,
        el('p', { class: 'subtitle', text: COPY.subtitle }),
      ]),
      makeRing(true),
    ])),
    stageBand([
      jelly,
      voiceNotice,
      el('div', { class: 'actions' }, [startText, startVoice]),
      el('p', { class: 'note', text: COPY.notices.quietPlace }),
    ]),
  ]);
  return {
    view,
    after: ({ initial }) => {
      if (voiceNotice.isConnected && voiceNotice.offsetParent !== null) voice.markNoticeShown();
      // 첫 로드에는 포커스를 옮기지 않고, 새 생각으로 돌아왔을 때만 제목으로 옮긴다.
      if (!initial) title.focus({ preventScroll: false });
    },
  };
}

const VOICE_NOTICE_ID = 'think-voice-notice';

function beginVoice() {
  if (!voice.noticeShown) return;
  voiceStopRequested = false;
  engine.startVoice();
  ring.reset();
  voice.start().catch(() => {
    if (engine.state === STATES.DUMPING_VOICE) engine.switchToText(voice.transcript, { fallbackReason: 'start-exception' });
  });
}

// 말하는 중 조용한 자리로 옮기는 등 사용자가 직접 글로 바꿀 때: 모인 전사를 그대로 들고 간다.
function switchVoiceToText() {
  if (engine.state !== STATES.DUMPING_VOICE) return;
  const text = voice.transcript;
  voice.cancel();
  engine.switchToText(text);
}

// 음성에서 글로 넘어온 까닭 표지 + 확정 폴백 안내
function fallbackCallout(code) {
  const tag = fallbackReasonLabel(code);
  return el('div', { class: 'callout is-fallback', id: 'fallback-note', role: 'status', 'data-fallback': code }, [
    tag ? el('span', { class: 'callout-tag', text: tag }) : null,
    el('p', { text: COPY.notices.voiceFallback }),
  ]);
}

function viewDumpingText() {
  const ta = el('textarea', { class: 'dump', 'aria-label': COPY.buttons.writeText, spellcheck: false });
  ta.value = engine.text;
  ta.addEventListener('input', () => {
    engine.updateText(ta.value);
    ring.pulse('key', performance.now());
    next.disabled = !ta.value.trim();
  });
  const next = primaryShortcut(el('button', {
    class: 'btn btn-ivory',
    type: 'button',
    text: COPY.buttons.getQuestions,
    disabled: !engine.text.trim(),
    on: {
      click: () => {
        rerenderOnChange = false;
        try {
          engine.submitText(ta.value);
          engine.requestQuestions(ta.value);
        } finally {
          rerenderOnChange = true;
        }
        render();
      },
    },
  }));
  resetTimeAlerts();
  // 음성에서 넘어왔으면 까닭과 안내를 글 칸 위에 두고, 커서를 전사 끝에 놓아 바로 이어 적게 한다.
  const parts = [];
  if (engine.fallback) {
    parts.push(fallbackCallout(engine.fallback));
    // 포커스가 곧장 글 칸으로 가도 화면 낭독기가 넘어온 까닭과 안내를 함께 읽게 잇는다
    ta.setAttribute('aria-describedby', 'fallback-note');
  }
  parts.push(ta,el('div', { class: 'actions' }, [next, shortcutHint(), newThoughtButton()]));
  const view = el('section', { class: 'view' }, [
    ringBand(`${Math.round(DUMP_LIMIT_MS / 1000)}초 글 정리`, true),
    stageBand(parts, true),
  ]);
  return {
    view,
    after: () => {
      ta.focus();
      const end = ta.value.length;
      ta.setSelectionRange(end, end);
    },
  };
}

function viewDumpingVoice() {
  liveFinal = el('span');
  liveInterim = el('span', { class: 'interim' });
  const live = el('p', { class: 'live', 'aria-live': 'polite' }, [liveFinal, liveInterim]);
  const done = primaryShortcut(el('button', {
    class: 'btn btn-ivory',
    type: 'button',
    text: COPY.buttons.finishSpeaking,
    on: { click: () => { done.disabled = true; voiceStopRequested = true; voice.finish(); } },
  }));
  // 마이크를 쓰기 어려운 자리면 말하던 내용을 들고 바로 글로 바꾼다.
  const toText = el('button', { class: 'btn btn-glass', type: 'button', text: COPY.buttons.writeText, on: { click: switchVoiceToText } });
  resetTimeAlerts();
  const view = el('section', { class: 'view' }, [
    ringBand('음성으로 듣는 중', true),
    stageBand([
      el('div', { class: 'panel' }, [live]),
      el('div', { class: 'actions' }, [done, shortcutHint(), toText, newThoughtButton()]),
      el('p', { class: 'note', text: COPY.notices.noRawAudio }),
    ], true),
  ]);
  return { view, after: () => done.focus() };
}

function updateLive(finalText, interim) {
  if (!liveFinal || !liveFinal.isConnected) return;
  liveFinal.textContent = finalText ? `${finalText} ` : '';
  liveInterim.textContent = interim || '';
}

function viewReview() {
  const ta = el('textarea', { class: 'dump', 'aria-label': COPY.buttons.writeText, spellcheck: false });
  ta.value = engine.text;
  const next = primaryShortcut(el('button', {
    class: 'btn btn-ivory',
    type: 'button',
    text: COPY.buttons.getQuestions,
    disabled: !engine.text.trim(),
    on: { click: () => engine.requestQuestions(ta.value) },
  }));
  ta.addEventListener('input', () => {
    engine.updateText(ta.value);
    next.disabled = !ta.value.trim();
  });
  const parts = [];
  if (engine.fallback) {
    parts.push(fallbackCallout(engine.fallback));
    // 포커스가 곧장 글 칸으로 가도 화면 낭독기가 넘어온 까닭과 안내를 함께 읽게 잇는다
    ta.setAttribute('aria-describedby', 'fallback-note');
  }
  parts.push(ta,el('div', { class: 'actions' }, [next, shortcutHint(), newThoughtButton()]));
  return { view: el('section', { class: 'view' }, [stageBand(parts, true)]), after: () => ta.focus() };
}

function viewForking() {
  if (!mem.socratic) {
    mem.socratic = runSocratic(engine.text, engine.preset);
    mem.answers = {};
  }
  const { propositions, forks } = mem.socratic;
  const makeBtn = primaryShortcut(el('button', { class: 'btn btn-ivory', type: 'button', text: COPY.buttons.makeCard, disabled: true, on: { click: finishCard } }));

  const refresh = () => {
    makeBtn.disabled = !forks.every((f) => {
      const a = mem.answers[f.id];
      return a && (a.choice === 'A' || a.choice === 'B' || (a.choice === 'custom' && String(a.custom || '').trim()));
    });
  };

  let firstFocus = null;
  const forkPanels = forks.map((fork) => {
    const legend = el('dl', { class: 'fork-legend' });
    for (const o of fork.options) {
      if (o.id === 'custom' || !o.detail) continue;
      legend.append(el('dt', { text: o.label }), el('dd', { text: o.detail }));
    }
    const custom = el('input', { class: 'fork-custom', type: 'text', 'aria-label': COPY.forkOptions.custom, maxlength: '200', hidden: true });
    custom.addEventListener('input', () => {
      mem.answers[fork.id] = { choice: 'custom', custom: custom.value };
      refresh();
    });
    const ids = fork.options.map((o) => o.id);
    const jelly = el('div', { class: 'jelly is-fork', role: 'group', 'aria-label': fork.question });
    jelly.style.setProperty('--n', String(ids.length));
    jelly.append(el('span', { class: 'jelly-thumb' }));
    for (const o of fork.options) {
      const b = el('button', {
        class: 'jelly-btn',
        type: 'button',
        text: o.label,
        'aria-pressed': 'false',
        on: {
          click: () => {
            const prev = mem.answers[fork.id];
            const from = prev ? ids.indexOf(prev.choice) : 0;
            const to = ids.indexOf(o.id);
            jelly.dataset.dir = to >= from ? 'fwd' : 'back';
            jelly.classList.add('has-value');
            jelly.style.setProperty('--idx', String(to));
            for (const btn of jelly.querySelectorAll('.jelly-btn')) btn.setAttribute('aria-pressed', String(btn === b));
            if (o.id === 'custom') {
              custom.hidden = false;
              mem.answers[fork.id] = { choice: 'custom', custom: custom.value };
              custom.focus();
            } else {
              custom.hidden = true;
              mem.answers[fork.id] = { choice: o.id };
            }
            refresh();
          },
        },
      });
      jelly.append(b);
    }
    const q = el('p', { class: 'fork-q', text: fork.question, tabindex: '-1' });
    if (!firstFocus) firstFocus = q;
    return el('div', { class: 'fork' }, [q, legend, jelly, custom]);
  });

  // 명제가 없으면 빈 상자를 그리지 않는다.
  const propPanel = propositions.length
    ? el('ol', { class: 'props' }, propositions.map((p) => el('li', { text: p })))
    : null;
  const editBtn = el('button', { class: 'btn btn-glass', type: 'button', text: COPY.actions.editThought, on: { click: () => engine.backToReview() } });
  const view = el('section', { class: 'view' }, [stageBand([
    el('p', { class: 'notice-line', text: COPY.notices.antiSpoiler }),
    propPanel,
    ...forkPanels,
    el('div', { class: 'actions' }, [makeBtn, shortcutHint(), editBtn, newThoughtButton()]),
  ].filter(Boolean), true)]);
  return { view, after: () => { if (firstFocus) firstFocus.focus(); } };
}

function finishCard() {
  const { propositions, forks, cleaned } = mem.socratic;
  let card;
  try {
    card = buildCard({ text: cleaned, raw: engine.text, propositions, forks, answers: mem.answers });
  } catch (_) {
    return;
  }
  mem.card = card;
  mem.privacy = privacyState(engine.text, card);
  storage.setSensitive(mem.privacy.flag);
  storage.recordSession({ forks: card.chosenTradeoffs.length });
  refreshWeekly();
  engine.completeCard();
}

function viewCard() {
  const card = mem.card;
  const p = mem.privacy;
  const cell = (titleKey, body, cls = '') => el('article', { class: `card-cell${cls ? ` ${cls}` : ''}` }, [el('h2', { text: COPY.cardTitles[titleKey] }), body]);

  // 브리프와 같은 구분 라벨(고른 기준, 포기한 것)을 붙여 둘을 헷갈리지 않게 한다.
  const tradeList = el('ul', {}, card.chosenTradeoffs.map((t) => el('li', {}, [
    el('p', { class: 'sub', text: t.question }),
    el('p', { text: `고른 기준: ${t.chosen}` }),
    el('p', { class: 'sub', text: `포기한 것: ${t.gaveUp || '직접 적은 기준 밖의 나머지'}` }),
  ])));
  const assumeList = el('ul', {}, card.openAssumptions.map((a) => el('li', { text: a })));
  const brief = el('pre', { class: 'brief', text: card.aiPromptBrief, tabindex: '-1' });
  const statusLine = el('p', { class: 'status-line', role: 'status', 'aria-live': 'polite' });

  const copyBtn = el('button', {
    class: 'btn btn-ivory',
    type: 'button',
    text: COPY.buttons.copyBrief,
    on: {
      click: async () => {
        if (await copyText(card.aiPromptBrief)) {
          flash(copyBtn, statusLine, COPY.status.copied);
        } else {
          selectForManualCopy(brief);
          announce(statusLine, COPY.status.copyFailed);
        }
      },
    },
  });
  const saveBtn = el('button', {
    class: 'btn btn-glass',
    type: 'button',
    text: COPY.buttons.saveTemp,
    disabled: p.saveLocked,
    'aria-disabled': String(p.saveLocked),
    on: {
      click: () => {
        if (p.saveLocked) return;
        const res = storage.saveTemporary(card);
        if (res.ok) flash(saveBtn, statusLine, COPY.status.saved);
        else if (res.code === 'SENSITIVE_RAW_BLOCKED') {
          mem.privacy = stateFromDetection({ sensitive: true, flag: SENSITIVE_FLAG, categories: ['recheck'] });
          render();
        }
      },
    },
  });
  const newBtn = el('button', { class: 'btn btn-glass', type: 'button', text: COPY.buttons.newThought, on: { click: newThought } });

  // 구조도 내려받기: 이 브라우저 안에서 PNG와 .md를 만들어 이 기기에만 저장한다.
  // 민감 내용(sensitive_raw)이 감지된 카드는 저장 전에 한 번 더 확인을 받는다.
  const imageBtn = el('button', { class: 'btn btn-glass', type: 'button', 'data-export': 'png', text: MICROCOPY.exportImage, on: { click: () => requestExport('png') } });
  const mdBtn = el('button', { class: 'btn btn-glass', type: 'button', 'data-export': 'md', text: MICROCOPY.exportMarkdown, on: { click: () => requestExport('md') } });
  const exportBtn = (kind) => (kind === 'png' ? imageBtn : mdBtn);
  let pendingExport = null;
  const closeGuard = (focusKind) => {
    pendingExport = null;
    guard.hidden = true;
    if (focusKind) exportBtn(focusKind).focus();
  };
  const guardOk = el('button', {
    class: 'btn btn-ivory',
    type: 'button',
    text: MICROCOPY.guardConfirm,
    on: { click: () => { const kind = pendingExport; closeGuard(null); if (kind) runExport(kind); } },
  });
  const guardCancel = el('button', { class: 'btn btn-glass', type: 'button', text: MICROCOPY.guardCancel, on: { click: () => closeGuard(pendingExport) } });
  const guard = el('div', {
    class: 'save-guard',
    role: 'group',
    'aria-labelledby': 'think-guard-title',
    'aria-describedby': 'think-guard-body',
    hidden: true,
    on: { keydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); closeGuard(pendingExport); } } },
  }, [
    el('p', { class: 'save-guard-title', id: 'think-guard-title', text: MICROCOPY.guardTitle }),
    el('p', { class: 'note', id: 'think-guard-body', text: MICROCOPY.guardBody }),
    el('div', { class: 'actions is-inline' }, [guardOk, guardCancel]),
  ]);
  function requestExport(kind) {
    if (p.flag === SENSITIVE_FLAG) {
      pendingExport = kind;
      guard.hidden = false;
      guardOk.focus();
      return;
    }
    runExport(kind);
  }
  async function runExport(kind) {
    const btn = exportBtn(kind);
    btn.disabled = true;
    try {
      if (kind === 'md') {
        downloadMarkdown(card);
        flash(btn, statusLine, MICROCOPY.exportMarkdownDone);
      } else {
        await downloadCardImage(card);
        flash(btn, statusLine, MICROCOPY.exportImageDone);
      }
    } catch (_) {
      announce(statusLine, MICROCOPY.exportFailed);
    } finally {
      btn.disabled = false;
      if (btn.isConnected) btn.focus();
    }
  }

  const firstCell = cell('coreJudgment', el('p', { text: card.coreJudgment }), 'card-core');
  const firstHeading = firstCell.querySelector('h2');
  firstHeading.setAttribute('tabindex', '-1');
  // 위: 순백 에디토리얼(큰 핵심 판단, 아래 2열 기준과 가정)
  const parts = [
    el('div', { class: 'card-sheet' }, [
      firstCell,
      el('div', { class: 'card-grid' }, [
        cell('chosenTradeoffs', tradeList),
        cell('openAssumptions', assumeList),
      ]),
    ]),
    el('p', { class: 'note', text: COPY.notices.antiSpoiler }),
  ];
  // 민감 배너는 반드시 복사 단추보다 앞(위)에 둔다.
  if (p.showExternalBanner) parts.push(el('p', { class: 'callout is-warn', role: 'alert', 'data-banner': 'external', text: COPY.notices.sensitiveBanner }));
  // 아래: 실행 브리프는 순흑 반전 블록, 복사 단추는 블록 머리에 둔다.
  const briefCell = el('article', { class: 'card-cell brief-block' }, [
    el('div', { class: 'brief-head' }, [el('h2', { text: COPY.cardTitles.aiPromptBrief }), copyBtn]),
    brief,
  ]);
  parts.push(briefCell);
  parts.push(el('div', { class: 'sub-actions' }, [imageBtn, mdBtn, saveBtn, newBtn, statusLine]));
  parts.push(guard);
  if (p.saveLocked) parts.push(el('p', { class: 'note', 'data-lock': 'storage', text: COPY.notices.sensitiveLock }));
  return {
    view: el('section', { class: 'view' }, [stageBand(parts)]),
    // 저장해 둔 카드로 처음 열릴 때는 포커스를 옮기지 않는다.
    after: ({ initial }) => { if (!initial) firstHeading.focus(); },
  };
}

// ------------------------------------------------------------------ 흐름
function wipeMemory() {
  mem.socratic = null;
  mem.answers = {};
  mem.card = null;
  mem.privacy = privacyState('');
  mem.restored = false;
  storage.setSensitive(null);
  ring.reset();
}

// 적기, 말하기, 확인, 갈림길 화면 어디서든 저장한 기록은 그대로 두고 첫 화면으로 돌아가는 보조 단추
function newThoughtButton() {
  return el('button', { class: 'btn btn-glass', type: 'button', text: COPY.buttons.newThought, on: { click: newThought } });
}

function newThought() {
  voice.cancel();
  wipeMemory();
  engine.reset();
}

function clearEverything() {
  voice.cancel();
  wipeMemory();
  storage.clearAll();
  rerenderOnChange = false;
  engine.reset();
  rerenderOnChange = true;
  refreshWeekly();
  render();
}

let rendered = false;
function render() {
  if (engine.state === STATES.REVIEW_TEXT) mem.socratic = null;
  const views = {
    [STATES.IDLE]: viewIdle,
    [STATES.DUMPING_TEXT]: viewDumpingText,
    [STATES.DUMPING_VOICE]: viewDumpingVoice,
    [STATES.REVIEW_TEXT]: viewReview,
    [STATES.FORKING]: viewForking,
    [STATES.CARD]: viewCard,
  };
  ringCanvas = null;
  ringSec = null;
  liveFinal = null;
  liveInterim = null;
  const { view, after } = views[engine.state]();
  main.replaceChildren(view);
  main.dataset.state = engine.state;
  const initial = !rendered;
  rendered = true;
  if (after) after({ initial });
  if (reducedMotion()) drawStill();
  if (engine.state === STATES.REVIEW_TEXT && timeAlert.expiredPending) {
    timeAlert.expiredPending = false;
    announce(timeLive, COPY.timeAlerts.expired);
  } else if (engine.state !== STATES.DUMPING_VOICE) {
    timeAlert.expiredPending = false;
  }
}

// 저장해 둔 임시 카드가 있으면 그 카드부터 보여 준다.
(function boot() {
  refreshWeekly();
  const saved = storage.loadTemporary();
  if (saved.ok && saved.value) {
    mem.card = saved.value;
    mem.privacy = privacyState(saved.value);
    mem.restored = true;
    rerenderOnChange = false;
    engine.restoreCard();
    rerenderOnChange = true;
  }
  render();
}());
