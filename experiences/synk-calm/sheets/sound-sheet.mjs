// 사운드 공간. 소리 여섯이 젤리 막대 여섯이다. 흰 구슬을 오른쪽으로 끌면 젤리가 늘어나고 그 소리가 커진다.
import { INTENSITY_IDS, INTENSITY_LEVELS, LAYER_KEYS, LAYER_META, PROTOCOLS, UI_COPY, UX_COPY, getProtocol } from '../core/index.mjs';
import { createBars } from '../stage/small.mjs';
import { ICON, NEW_COPY, clamp, esc, put } from '../ui/dom.mjs';
import { createJelly, jellyMarkup } from '../ui/jelly.mjs';
import { reduceMotion, squish } from '../ui/soft-motion.mjs';

export const soundBody = () => `
  <div class="bars" id="soundBars" role="group" aria-label="${esc(UX_COPY.layersLabel)}">
    <canvas aria-hidden="true"></canvas>
    ${LAYER_KEYS.map((key) => `
      <div class="bar" role="slider" tabindex="0" data-layer-key="${key}" aria-label="${esc(LAYER_META[key])}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-valuetext="${esc(NEW_COPY.off)}">
        <span class="bar-name" aria-hidden="true">${esc(LAYER_META[key])}</span>
        <span class="bar-val" aria-hidden="true"></span>
        <i class="bar-rest" aria-hidden="true"></i>
      </div>`).join('')}
  </div>
  <section class="part">
    <h3 class="part-title">${esc(UX_COPY.intensityLabel)}</h3>
    ${jellyMarkup({ id: 'intensityJelly', label: UX_COPY.intensityLabel, active: 1, items: INTENSITY_IDS.map((id) => ({ text: INTENSITY_LEVELS[id].label, attr: `data-intensity="${id}" aria-pressed="false"` })) })}
  </section>
  <section class="part">
    <button type="button" class="switch-row" id="binauralSwitch" role="switch" aria-checked="false">
      <span class="part-text"><span class="part-title">${esc(UI_COPY.binauralLabel)}</span><span class="part-hint">${esc(UI_COPY.binauralHint)}</span></span>
      <span class="switch" aria-hidden="true"><span></span></span>
    </button>
  </section>
  <section class="part" id="presetsSection">
    <h3 class="part-title">${esc(UX_COPY.presets)}</h3>
    <form class="preset-form" id="presetForm">
      <input type="text" class="field" id="presetNameInput" maxlength="24" autocomplete="off" placeholder="${esc(UX_COPY.presetPlaceholder)}" aria-label="${esc(UX_COPY.presetPlaceholder)}" />
      <button type="submit" class="satin small" id="presetSaveBtn"><span>${esc(UX_COPY.presetSave)}</span></button>
    </form>
    <div class="preset-list" id="presetList"></div>
  </section>`;

export function mountSound(app) {
  const { root, session } = app;
  const $ = (s) => root.querySelector(s);
  const box = $('#soundBars');
  const plate = box.querySelector('canvas');
  const sliders = Array.from(box.querySelectorAll('.bar'));
  const vals = sliders.map((n) => n.querySelector('.bar-val'));
  const jelly = createJelly($('#intensityJelly'));
  const intensity = Array.from(root.querySelectorAll('[data-intensity]'));
  const binaural = $('#binauralSwitch');
  const list = $('#presetList');
  const name = $('#presetNameInput');
  let bars = null;
  const held = new Set();

  /** 아직 채우지 않은 만큼은 바닥에 가는 줄로 보인다 */
  const rests = sliders.map((n) => n.querySelector('.bar-rest'));
  function follow() {
    const { w } = bars.size;
    rests.forEach((n, i) => { const { x } = bars.endOf(i); n.style.transform = `translate3d(${(x + 5).toFixed(1)}px, 0, 0) scaleX(${Math.max(0, w - 6 - x - 5).toFixed(1)})`; });
  }
  function ensure() {
    if (bars) return;
    bars = createBars(plate, { count: LAYER_KEYS.length, art: app.art, reduceMotion, onFrame: () => follow() });
    bars?.setScene(app.protocol().id, { immediate: true });
  }

  function paint(i, pct, { immediate = false } = {}) {
    const v = clamp(Math.round(pct), 0, 100);
    const n = sliders[i];
    const text = v > 0 ? `${v}%` : NEW_COPY.off;
    n.setAttribute('aria-valuenow', String(v));
    n.setAttribute('aria-valuetext', text);
    n.classList.toggle('is-on', v > 0);
    put(vals[i], v > 0 ? String(v) : NEW_COPY.off);
    bars?.set(i, v / 100, { immediate });
  }
  function change(i, pct) {
    const v = clamp(Math.round(pct), 0, 100);
    paint(i, v);
    session.setLayers({ [LAYER_KEYS[i]]: v / 100 });
  }

  function sync(state, { immediate = false } = {}) {
    const { mix } = state;
    const at = Math.max(0, INTENSITY_IDS.indexOf(mix.intensity));
    if (jelly.index !== at) jelly.set(at, { immediate });
    for (const b of intensity) b.setAttribute('aria-pressed', String(b.dataset.intensity === mix.intensity));
    LAYER_KEYS.forEach((key, i) => { if (!held.has(i)) { const v = (mix.layers[key] ?? 0) * 100; if (Number(sliders[i].getAttribute('aria-valuenow')) !== Math.round(v) || immediate) paint(i, v, { immediate }); } });
    binaural.setAttribute('aria-checked', String(Boolean(mix.binauralEnabled)));
    bars?.setScene(state.protocol.id);
  }

  sliders.forEach((node, i) => {
    let offset = 0;
    const xOf = (e) => e.clientX - plate.getBoundingClientRect().left;
    const from = (e) => bars.valueOf(xOf(e) - offset) * 100;
    node.addEventListener('pointerdown', (e) => {
      if (e.button || !bars || xOf(e) < -10 || xOf(e) > bars.size.w + 6) return; // 이름과 숫자를 누를 때는 값이 바뀌지 않는다
      node.setPointerCapture?.(e.pointerId);
      // 구슬을 잡으면 그 자리에서 끌리고, 다른 곳을 누르면 구슬이 거기로 온다
      const gap = xOf(e) - bars.centerOf(i);
      offset = Math.abs(gap) < 24 ? gap : 0;
      held.add(i);
      node.classList.add('is-dragging');
      bars.grab(i);
      change(i, from(e));
      app.device.buzz(5);
    });
    node.addEventListener('pointermove', (e) => { if (held.has(i)) change(i, from(e)); });
    const end = () => { if (!held.delete(i)) return; node.classList.remove('is-dragging'); bars.drop(i); };
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
    node.addEventListener('keydown', (e) => {
      const now = Number(node.getAttribute('aria-valuenow')) || 0;
      const next = { ArrowRight: now + 5, ArrowUp: now + 5, ArrowLeft: now - 5, ArrowDown: now - 5, PageUp: now + 10, PageDown: now - 10, Home: 0, End: 100 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      change(i, next);
    });
  });
  for (const b of intensity) b.addEventListener('click', () => { session.setIntensity(b.dataset.intensity); sync(session.getState()); });
  binaural.addEventListener('click', () => { session.setMix({ binauralEnabled: !session.getState().mix.binauralEnabled }); sync(session.getState()); });

  // ---------------------------------------------------------------- 저장한 소리
  function renderPresets() {
    const presets = session.getPresets();
    list.innerHTML = presets.length ? presets.map((p) => {
      const scene = getProtocol(p.protocolId) || PROTOCOLS[0];
      const level = INTENSITY_LEVELS[p.intensity]?.label || INTENSITY_LEVELS.balanced.label;
      return `
        <div class="preset">
          <button type="button" class="preset-go" data-apply-preset="${esc(p.id)}"><span class="preset-name">${esc(p.name)}</span><span class="part-hint">${esc(scene.cardTitle)} 장면, 리듬 ${esc(level)}</span></button>
          <button type="button" class="icon-btn preset-del" data-delete-preset="${esc(p.id)}" aria-label="${esc(p.name)} 삭제">${ICON.close}</button>
        </div>`;
    }).join('') : `<p class="part-hint">${esc(UX_COPY.presetEmpty)}</p>`;
  }
  list.addEventListener('click', (e) => {
    const go = e.target.closest('[data-apply-preset]');
    const del = e.target.closest('[data-delete-preset]');
    if (del) {
      const at = Array.from(list.children).indexOf(del.closest('.preset'));
      session.deletePreset(del.dataset.deletePreset);
      renderPresets();
      const left = list.querySelectorAll('.preset-go');
      (left[Math.min(at, left.length - 1)] || $('#presetSaveBtn')).focus({ preventScroll: true });
      return;
    }
    const found = go && session.getPresets().find((p) => p.id === go.dataset.applyPreset);
    if (found) app.applyPreset(found);
  });
  $('#presetForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = name.value.trim();
    if (!text) return;
    session.saveCurrentPreset(text);
    name.value = '';
    renderPresets();
  });
  squish($('#presetSaveBtn'));

  return {
    sync,
    open() {
      ensure();
      renderPresets();
      requestAnimationFrame(() => { bars?.resize(); jelly.refresh(); });
      sync(session.getState(), { immediate: true });
    },
    toPresets() {
      const part = $('#presetsSection');
      part.closest('.sheet-body').scrollTo({ top: part.offsetTop - 12, behavior: reduceMotion() ? 'auto' : 'smooth' });
      (list.querySelector('.preset-go') || part.closest('.sheet').querySelector('.sheet-close')).focus({ preventScroll: true }); // 이름 칸에 바로 서면 휴대폰에서는 자판이 목록을 가린다
    },
    get bars() { return bars; },
  };
}
