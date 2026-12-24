// 끝 화면. 물결이 잦아들어 오른쪽으로 오르는 비탈이 되고, 숨을 이끌던 구슬이 답을 고르는 손잡이가 된다.
// 왼쪽은 낮고 묵직하고 오른쪽은 높고 맑다. 끌면 구슬이 비탈을 오르고 빛이 밝아진다. 놓으면 그 자리가 저장된다.
import { RATING_LABELS, UI_COPY, UX_COPY } from '../core/index.mjs';
import { NEW_COPY, brandMarkup, clamp01, esc, lengthOf, onDot, put, twoLines } from '../ui/dom.mjs';
import { squish } from '../ui/soft-motion.mjs';

const [headA, headB] = twoLines(UX_COPY.doneHeading);
const ROOM = 9; // 눈금 밑의 두 말 사이에 두는 틈(px)

export const doneMarkup = () => `
  <section class="view done" id="doneOverlay" role="dialog" aria-labelledby="doneHeading">
    <header class="top">
      <div class="top-start">${brandMarkup}</div>
      <div class="top-end"><button type="button" class="text-btn" id="doneRecordsBtn" data-open-sheet="records" aria-expanded="false"><span data-label="${esc(UX_COPY.records)}">${esc(UX_COPY.records)}</span></button></div>
    </header>
    <div class="head">
      <h2 class="title" id="doneHeading"><span>${esc(headA)}</span> <b>${esc(headB)}</b></h2>
      <p class="feel" id="doneMeta"></p>
      <p class="ask" id="doneQuestion">${esc(UX_COPY.doneQuestion)}</p>
    </div>
    <div class="lift" id="liftSlider" role="slider" tabindex="0" aria-labelledby="doneQuestion" aria-valuemin="1" aria-valuemax="5" aria-valuenow="3" aria-valuetext="${esc(NEW_COPY.liftUnrated)}">
      <span class="lift-now" id="liftNow" aria-hidden="true"></span>
      <span class="lift-rule" id="liftRule" aria-hidden="true"></span>
      <span class="lift-end is-low" aria-hidden="true">${esc(RATING_LABELS[1])}</span>
      <span class="lift-end is-high" aria-hidden="true">${esc(RATING_LABELS[5])}</span>
    </div>
    <div class="dock">
      <button type="button" class="quiet" id="doneRestartBtn"><span data-label="${esc(UI_COPY.restart)}">${esc(UI_COPY.restart)}</span></button>
      <button type="button" class="satin wide" id="doneHomeBtn"><span data-label="${esc(UX_COPY.backToHome)}">${esc(UX_COPY.backToHome)}</span></button>
    </div>
  </section>`;

export function mountDone(app) {
  const { root, session } = app;
  const $ = (s) => root.querySelector(s);
  const el = { node: $('#doneOverlay'), slider: $('#liftSlider'), now: $('#liftNow'), meta: $('#doneMeta'), home: $('#doneHomeBtn'), again: $('#doneRestartBtn'), rule: $('#liftRule') };
  const ends = Array.from(el.slider.querySelectorAll('.lift-end'));
  let value = 0.5;
  let rated = false;
  let nowW = 0; // 고른 말의 너비
  let spans = []; // 양 끝의 말이 선 자리 [왼쪽, 오른쪽]
  let box = { from: 0, to: 1 };
  let protocol = null;
  const scoreOf = (v) => Math.round(clamp01(v) * 4) + 1;
  const xOf = (v) => box.from + (box.to - box.from) * clamp01(v);

  function apply(v, { isRated = rated, immediate = false } = {}) {
    value = clamp01(v);
    rated = isRated;
    const score = scoreOf(value);
    el.slider.setAttribute('aria-valuenow', String(score));
    el.slider.setAttribute('aria-valuetext', rated ? RATING_LABELS[score] : NEW_COPY.liftUnrated);
    el.slider.classList.toggle('is-rated', rated);
    el.slider.dataset.score = String(score);
    const word = rated ? RATING_LABELS[score] : '';
    if (el.now.textContent !== word) { el.now.textContent = word; nowW = el.now.offsetWidth; }
    if (app.view !== 'done') return;
    app.stage?.pinBead(xOf(value), { immediate });
    app.stage?.setLight(rated ? value : 0.4);
  }

  /** 비탈의 자리를 무대와 맞춘다 */
  function place({ immediate = false } = {}) {
    const { stage } = app;
    if (!stage) return;
    box = stage.hill;
    if (app.view === 'done' && protocol) {
      stage.showSlope(protocol, { immediate });
      stage.pinBead(xOf(value), { immediate });
    }
    // 젤리 아래의 자. 첫 화면에서 초를 짚던 줄이 여기서는 다섯 눈금을 짚는다
    el.rule.style.width = `${onDot(box.to) - onDot(box.from)}px`;
    el.rule.style.transform = `translate3d(${onDot(box.from)}px, 0, 0)`;
    spans = ends.map((n, i) => { const w = n.offsetWidth; const x = under(n, i ? box.to : box.from, w); return [x, x + w]; });
    nowW = el.now.offsetWidth; // 화면을 돌리면 글자 크기도 바뀐다
    follow();
  }

  /** 떠 있는 말이 옆 여백을 넘지 않게 가운데 자리를 안쪽으로 당긴다 */
  function within(x, half) {
    const { size, spot } = app.stage;
    return Math.min(size.w - spot.right - half, Math.max(spot.left + half, x));
  }

  /** 글의 가운데를 그 자리 밑에 맞추고, 선 왼쪽 자리를 돌려준다 */
  function under(node, x, width) { const at = onDot(within(x, width / 2) - width / 2); node.style.transform = `translate3d(${at}px, 0, 0)`; return at; }

  /** 고른 말은 구슬 바로 아래 눈금 밑에서 함께 움직인다. 작은 화면에서는 눈금이 짧아 끝의 말에 닿으므로 그 말이 비켜 준다 */
  function follow() {
    if (app.view !== 'done' || !app.stage) return;
    const x = under(el.now, app.stage.bead.x, nowW);
    ends.forEach((n, i) => n.classList.toggle('is-near', nowW > 0 && x < spans[i][1] + ROOM && x + nowW > spans[i][0] - ROOM));
  }

  function commit(v) {
    const score = scoreOf(v);
    apply((score - 1) / 4, { isRated: true });
    app.stage?.hop(2.3);
    session.rateLastSession(score);
    app.sheets.refreshRecords();
  }

  const fromX = (x) => clamp01((x - box.from) / Math.max(1, box.to - box.from));
  let dragging = false;
  el.slider.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    el.slider.setPointerCapture?.(e.pointerId);
    dragging = true;
    el.slider.classList.add('is-dragging');
    apply(fromX(e.clientX), { isRated: true });
  });
  el.slider.addEventListener('pointermove', (e) => { if (dragging) apply(fromX(e.clientX), { isRated: true }); });
  const end = () => { if (!dragging) return; dragging = false; el.slider.classList.remove('is-dragging'); commit(value); };
  el.slider.addEventListener('pointerup', end);
  el.slider.addEventListener('pointercancel', end);
  el.slider.addEventListener('keydown', (e) => {
    const now = scoreOf(value);
    let next = null;
    // 답하기 전에도 구슬은 가운데(3)에 있다. 방향키는 거기서 한 칸 옮기고, Enter와 스페이스는 가운데를 답으로 둔다
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = now + 1;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = now - 1;
    else if (e.key === 'Home') next = 1;
    else if (e.key === 'End') next = 5;
    else if (/^[1-5]$/.test(e.key)) next = Number(e.key);
    else if (e.key === 'Enter' || e.key === ' ') next = now;
    if (next === null) return;
    e.preventDefault();
    commit((Math.min(5, Math.max(1, next)) - 1) / 4);
  });
  el.again.addEventListener('click', () => app.restart());
  el.home.addEventListener('click', () => app.goHome());
  squish(el.again, { depth: 0.6 });
  squish(el.home);

  return {
    node: el.node, slider: el.slider, place, follow,
    get value() { return { value, rated }; },
    reset() { rated = false; apply(0.5, { isRated: false }); },
    show(state, { immediate = false } = {}) {
      protocol = state.protocol;
      const sec = state.lastResult ? state.lastResult.completedSec : state.elapsedSec;
      put(el.meta, `${state.protocol.cardTitle} ${lengthOf(sec)}`);
      rated = false;
      place({ immediate });
      apply(0.5, { isRated: false, immediate });
    },
    showSample(p, text) { protocol = p; put(el.meta, `${p.cardTitle} ${text}`); rated = false; place({ immediate: true }); apply(0.5, { isRated: false, immediate: true }); },
  };
}
