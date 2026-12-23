// 세션. 젤리가 숨의 속도로 흐르고 구슬이 그 위에서 오르내린다. 위에는 이 숨에서 남은 초와 숨 방향만 남는다.
import { BRAND, BREATH_COPY, BREATH_CYCLES, SESSION_STATUS, UI_COPY, UX_COPY } from '../core/index.mjs';
import { ICON, NEW_COPY, clockOf, esc, minutesOf, put } from '../ui/dom.mjs';
import { createJelly, jellyMarkup } from '../ui/jelly.mjs';
import { reduceMotion, squish } from '../ui/soft-motion.mjs';
import { createSpring } from '../stage/springs.mjs';

const HISTORY_SEC = 16;
const GUIDE_SHOW_SEC = 9; // 신체 이완 안내 한 줄이 떠 있는 시간

/** 숫자마다, 굵기마다 왼쪽에 든 빈틈(em). 글꼴에서 잰 값만큼 당기면 숫자가 바뀌고 굵어져도 왼쪽 끝이 제자리에 선다 */
const BEARING = { 1: [0.047, 0.025, 0.028], 2: [0.072, 0.05, 0.037], 3: [0.072, 0.048, 0.037], 4: [0.055, 0.035, 0.032], 5: [0.069, 0.052, 0.046], 6: [0.054, 0.036, 0.034], 7: [0.042, 0.024, 0.022] };
/** 숫자의 오른쪽 끝(em). 단위가 그 곁에 붙는다 */
const REACH = { 1: [0.276, 0.308, 0.355], 2: [0.529, 0.529, 0.561], 3: [0.537, 0.561, 0.592], 4: [0.545, 0.577, 0.624], 5: [0.513, 0.537, 0.584], 6: [0.521, 0.553, 0.6], 7: [0.49, 0.505, 0.537] };
/** 남은 시간을 보이는 장면(가는 굵기, 폭이 같은 숫자)의 첫 숫자 */
const CLOCK_BEARING = { 0: 0.056, 1: 0.128, 2: 0.074, 3: 0.065, 4: 0.047, 5: 0.079, 6: 0.057 };
function between(b, weight) {
  if (!b) return 0;
  return weight < 460 ? b[0] + (b[1] - b[0]) * ((weight - 250) / 210) : b[1] + (b[2] - b[1]) * ((weight - 460) / 220);
}

const item = ({ id, label, hint = '', hidden = false, checked = false }) => `
  <button type="button" class="menu-item" role="menuitemcheckbox" id="${id}" aria-checked="${checked}" ${hidden ? 'hidden' : ''}>
    <span class="menu-text"><span class="menu-label">${esc(label)}</span>${hint ? `<span class="menu-hint">${esc(hint)}</span>` : ''}</span>
    <span class="switch" aria-hidden="true"><span></span></span>
  </button>`;

export const sessionMarkup = () => `
  <section class="view session" id="stageSession" aria-label="${esc(BRAND.name)}">
    <header class="top">
      <div class="top-start"><button type="button" class="icon-btn" id="backToHomeBtn" aria-label="${esc(UX_COPY.backToHome)}">${ICON.back}</button></div>
      <div class="top-end">
        <button type="button" class="text-btn" id="soundBtn" data-open-sheet="sound" aria-expanded="false"><span data-label="${esc(UX_COPY.soundSpace)}">${esc(UX_COPY.soundSpace)}</span></button>
        <button type="button" class="text-btn" id="moreBtn" aria-haspopup="menu" aria-expanded="false" aria-controls="moreMenu"><span data-label="${esc(NEW_COPY.more)}">${esc(NEW_COPY.more)}</span></button>
      </div>
    </header>
    <div class="menu" id="moreMenu" role="menu" aria-label="${esc(NEW_COPY.more)}" hidden>
      <div id="durationSlot"></div>
      ${item({ id: 'touchBreathSwitch', label: UX_COPY.touchBreath, hint: UX_COPY.touchBreathHint })}
      ${item({ id: 'autoCooldownSwitch', label: UX_COPY.autoCooldown, hidden: true })}
      ${item({ id: 'nsdrSwitch', label: UX_COPY.nsdrGuide, hidden: true, checked: true })}
      <div class="menu-line" role="separator"></div>
      <button type="button" class="menu-item" role="menuitem" data-open-sheet="science"><span class="menu-label">${esc(UI_COPY.scienceButton)}</span></button>
      <button type="button" class="menu-item" role="menuitem" data-open-sheet="records"><span class="menu-label">${esc(UX_COPY.records)}</span></button>
      <button type="button" class="menu-item only-fullscreen" role="menuitemcheckbox" id="fullscreenBtn" aria-checked="false"><span class="menu-label">${esc(NEW_COPY.fullscreen)}</span><span class="menu-key" aria-hidden="true">F</span></button>
    </div>
    <p class="notice" id="cooldownNotice" role="status" aria-live="polite" hidden>${esc(UX_COPY.autoCooldownNotice)}</p>
    <div class="head">
      <div class="count" id="kCount" aria-hidden="true"><span class="num" id="kNum"></span><span class="unit">${esc(NEW_COPY.seconds)}</span></div>
      <div class="words">
        <p class="phase" id="kPhase" aria-live="polite"></p>
        <p class="guide" id="guideBlock" aria-live="polite"><span id="guideLine"></span></p>
      </div>
    </div>
    <div class="dock">
      <span class="clock" id="timerReadout">00:00</span>
      <div class="actions">
        <button type="button" class="quiet stop" id="stopBtn"><span data-label="${esc(UI_COPY.stop)}">${esc(UI_COPY.stop)}</span></button>
        <button type="button" class="primary" id="primaryActionBtn"><span id="primaryLabel" data-label="${esc(UI_COPY.pause)}">${esc(UI_COPY.pause)}</span></button>
      </div>
    </div>
  </section>`;

export function mountSession(app) {
  const { root, session } = app;
  const $ = (s) => root.querySelector(s);
  const el = {
    node: $('#stageSession'), count: $('#kCount'), num: $('#kNum'), phase: $('#kPhase'), guide: $('#guideBlock'), line: $('#guideLine'),
    clock: $('#timerReadout'), primary: $('#primaryActionBtn'), label: $('#primaryLabel'), stop: $('#stopBtn'), slot: $('#durationSlot'),
    touch: $('#touchBreathSwitch'), cooldown: $('#autoCooldownSwitch'), nsdr: $('#nsdrSwitch'), notice: $('#cooldownNotice'),
  };

  // ---------------------------------------------------------------- 안내 글(둘째 줄)
  let shownText = '';
  let pendingText = null; // 바꾸려고 기다리는 글. 없으면 null(빈 글로 바꾸는 것과 가린다)
  let lineTimer = 0;
  let startedAt = 0;
  function resetWords() {
    shownText = ''; pendingText = null;
    clearTimeout(lineTimer); lineTimer = 0;
    el.line.textContent = '';
    el.guide.classList.remove('is-on', 'is-switching');
    startedAt = performance.now();
  }
  function setLine(text) {
    if (text === (pendingText ?? shownText)) return;
    pendingText = text;
    clearTimeout(lineTimer);
    if (!shownText || reduceMotion()) { shownText = text; pendingText = null; el.line.textContent = text; el.guide.classList.remove('is-switching'); return; }
    el.guide.classList.add('is-switching');
    lineTimer = setTimeout(() => { lineTimer = 0; shownText = text; pendingText = null; el.line.textContent = text; el.guide.classList.remove('is-switching'); }, 240);
  }
  function renderWords(state) {
    if (state.status === SESSION_STATUS.IDLE) { setLine(BREATH_COPY.idle); el.guide.classList.add('is-on'); return; }
    const awake = !root.classList.contains('is-ambient');
    let text = '';
    let on = false;
    if (state.touchBreathEnabled && (performance.now() - startedAt) / 1000 < 8) { text = UX_COPY.touchBreathHint; on = true; } else if (state.nsdrGuide) {
      text = state.nsdrGuide;
      on = awake || (state.elapsedSec % 40) < GUIDE_SHOW_SEC;
    }
    setLine(text);
    el.guide.classList.toggle('is-on', on);
    const lines = text ? '2' : '1'; // 안내가 없는 장면에서는 숨 방향이 숫자의 밑선에 선다
    if (root.dataset.lines !== lines) root.dataset.lines = lines;
  }

  // ---------------------------------------------------------------- 숨 계기
  let history = [];
  let countText = '';
  let countWeight = 0;
  let countMode = '';
  function renderCount(state) {
    const { breath, status } = state;
    // 초점 장면은 숨을 세지 않는다(남은 시간을 보인다). 손끝 호흡은 스스로 쉬는 숨이라 세지 않는다
    const mode = status === SESSION_STATUS.IDLE ? 'none' : breath.stageId === 'steady-focus' ? 'clock' : state.touchBreathEnabled ? 'none' : 'breath';
    if (mode !== countMode) { countMode = mode; root.dataset.count = mode; }
    let text = '';
    if (mode === 'clock') text = clockOf(state.remainingSec);
    else if (mode === 'breath') {
      const seg = (BREATH_CYCLES[breath.stageId] || []).find((x) => x.name === breath.phaseName);
      text = String(Math.max(1, Math.ceil((seg ? seg.dur * (1 - breath.phaseProgress) : 0) - 1e-6)));
    }
    const changed = text !== countText;
    if (changed) { countText = text; el.num.textContent = text; }
    put(el.phase, status === SESSION_STATUS.IDLE ? '' : breath.phaseLabel);
    // 들이마실수록 굵어지고 내쉴수록 가늘어진다(브랜드의 굵기 대비가 곧 숨의 양)
    const weight = mode === 'breath' ? Math.round((250 + 430 * breath.breathValue) / 10) * 10 : 300;
    if (weight !== countWeight || changed) {
      countWeight = weight;
      el.count.style.setProperty('--w', String(weight));
      const bear = mode === 'breath' ? between(BEARING[text], weight) : CLOCK_BEARING[text[0]] ?? 0;
      el.count.style.setProperty('--bear', (-bear).toFixed(4));
      if (mode === 'breath') el.count.style.setProperty('--reach', (between(REACH[text], weight) - bear).toFixed(4));
    }
  }

  // 손끝 호흡은 엔진 곡선과 다르게 쉬므로 실제로 쉰 숨을 기록해 그린다.
  // 누르고 떼는 순간 숨의 빠르기가 뚝 바뀌므로, 몸은 그 값을 말랑하게 따라가 봉우리와 골이 둥글다
  const soft = createSpring(0, { hz: 1.1, zeta: 1 });
  function touched(state) {
    if (!state.touchBreathEnabled) { if (history.length) history = []; return null; }
    const now = state.elapsedSec;
    const b = state.breath.breathValue;
    const value = b * b * (3 - 2 * b); // 엔진의 손끝 숨은 곧게 차오른다. 실제 숨처럼 천천히 시작해 천천히 멎게 누인다
    const lastAt = history.length ? history[history.length - 1].t : -1;
    if (now < lastAt || !history.length) { history = []; soft.jump(value); }
    if (now > lastAt) {
      const dt = history.length ? Math.min(0.5, now - lastAt) : 0;
      const n = Math.max(1, Math.round(dt * 120));
      soft.to = value;
      for (let i = 0; i < n; i += 1) soft.step(dt / n);
      history.push({ t: now, v: soft.x });
      history.slope = soft.v;
    }
    while (history.length && history[0].t < now - HISTORY_SEC) history.shift();
    return history;
  }

  // ---------------------------------------------------------------- 세션 시간
  let tabs = null;
  let tabsFor = '';
  function renderDurations(state) {
    const { protocol, durationSec } = state;
    const active = Math.max(0, protocol.durationsSec.indexOf(durationSec));
    if (tabsFor !== protocol.id) {
      tabsFor = protocol.id;
      el.slot.innerHTML = jellyMarkup({
        id: 'durationTabs', label: NEW_COPY.duration, active, itemRole: 'menuitemradio', className: 'small',
        items: protocol.durationsSec.map((sec) => ({ text: minutesOf(sec), attr: `data-duration-sec="${sec}"` })),
      });
      tabs = createJelly(el.slot.firstElementChild);
      for (const b of el.slot.querySelectorAll('.jelly-btn')) b.addEventListener('click', () => { session.setDuration(Number(b.dataset.durationSec)); app.wake(); });
    }
    if (tabs.index !== active) tabs.set(active);
    el.slot.querySelectorAll('.jelly-btn').forEach((b, i) => { if (b.getAttribute('aria-checked') !== String(i === active)) b.setAttribute('aria-checked', String(i === active)); });
  }

  // ---------------------------------------------------------------- 상태 → 화면
  let noticeShown = false;
  let noticeTimer = 0;
  function renderNotice(state) {
    if (state.autoCooldownTransition && !noticeShown) {
      noticeShown = true;
      el.notice.hidden = false;
      requestAnimationFrame(() => el.notice.classList.add('is-on'));
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => { el.notice.classList.remove('is-on'); noticeTimer = setTimeout(() => { el.notice.hidden = true; }, 450); }, 6000);
    } else if (!state.autoCooldownTransition && noticeShown) { // 뇌 식히기를 떠났으면 안내도 함께 거둔다
      noticeShown = false;
      clearTimeout(noticeTimer);
      el.notice.classList.remove('is-on');
      el.notice.hidden = true;
    }
  }

  let lastClock = '';
  function render(state) {
    const { protocol, breath, status } = state;
    if (status === SESSION_STATUS.COMPLETED) return; // 끝 화면으로 넘어가는 동안 마지막 모습 그대로 스러진다
    renderDurations(state);
    renderWords(state);
    renderNotice(state);
    renderCount(state);
    const clock = `−${clockOf(state.remainingSec)}`;
    if (clock !== lastClock) { lastClock = clock; el.clock.textContent = clock; }

    const running = status === SESSION_STATUS.RUNNING;
    const label = running ? UI_COPY.pause : status === SESSION_STATUS.PAUSED ? UI_COPY.resume : UI_COPY.start;
    if (el.label.textContent !== label) { el.label.textContent = label; el.label.dataset.label = label; el.primary.setAttribute('aria-label', label); }
    el.primary.classList.toggle('satin', !running);
    root.classList.toggle('is-paused', status === SESSION_STATUS.PAUSED);
    root.classList.toggle('is-idle', status === SESSION_STATUS.IDLE);

    el.touch.setAttribute('aria-checked', String(state.touchBreathEnabled));
    root.classList.toggle('is-touch-breath', state.touchBreathEnabled);
    el.cooldown.hidden = protocol.id !== 'focus';
    el.cooldown.setAttribute('aria-checked', String(state.autoCooldown));
    el.nsdr.hidden = protocol.id !== 'recover';
    el.nsdr.setAttribute('aria-checked', String(state.nsdrEnabled));

    if (app.view === 'session') {
      app.stage?.updateSession({
        elapsedSec: state.elapsedSec, durationSec: state.durationSec, running,
        breath: breath.breathValue, gain: (breath.fadeGain ?? 1) * (status === SESSION_STATUS.PAUSED ? 0.8 : 1), history: touched(state),
      });
    }
  }

  el.primary.addEventListener('click', () => {
    app.buzz();
    if (session.getState().status === SESSION_STATUS.IDLE) session.start(); else session.togglePause();
    app.wake();
  });
  squish(el.primary, { depth: 0.9 });
  squish(el.stop, { depth: 0.6 });
  el.stop.addEventListener('click', () => session.stop());
  $('#backToHomeBtn').addEventListener('click', () => app.goHome());
  el.touch.addEventListener('click', () => { session.setTouchBreathEnabled(!session.getState().touchBreathEnabled); startedAt = performance.now(); app.render(); });
  el.cooldown.addEventListener('click', () => { session.setAutoCooldown(!session.getState().autoCooldown); app.render(); });
  el.nsdr.addEventListener('click', () => { session.setNsdrEnabled(!session.getState().nsdrEnabled); app.render(); });

  return { node: el.node, primary: el.primary, render, resetWords, refresh() { tabs?.refresh(); }, destroy() { clearTimeout(noticeTimer); clearTimeout(lineTimer); } };
}
