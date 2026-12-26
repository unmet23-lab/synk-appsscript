// 사운드 공간. 방의 소리와 그 곁에 까는 소리 다섯을 가는 선 막대로 섞는다. 고른 만큼 선이 굵어진다.
import { LAYER_KEYS, LAYER_META, PROTOCOLS, UI_COPY, UX_COPY, getProtocol } from '../core/index.mjs';
import { ICON, NEW_COPY, esc, put } from '../ui/dom.mjs';

const BESIDE = LAYER_KEYS.filter((key) => key !== 'breathWave');
const fader = (key) => `
  <label class="fader">
    <span class="fader-name">${esc(LAYER_META[key])}</span>
    <input type="range" class="line" min="0" max="100" step="1" value="0" data-layer-key="${key}" aria-label="${esc(LAYER_META[key])}" />
    <output class="fader-val num" aria-hidden="true"></output>
  </label>`;

export const soundBody = () => `
  <section class="part is-first">${fader('breathWave')}</section>
  <section class="part">
    <h3 class="part-title">${esc(UX_COPY.layersLabel)}</h3>
    ${BESIDE.map(fader).join('')}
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
      <button type="submit" class="key solid" id="presetSaveBtn"><span data-label="${esc(UX_COPY.presetSave)}">${esc(UX_COPY.presetSave)}</span></button>
    </form>
    <div class="preset-list" id="presetList"></div>
  </section>
  <p class="part part-hint">${esc(UX_COPY.soundCredit)}</p>`;

export function mountSound(app) {
  const { root, session } = app;
  const $ = (s) => root.querySelector(s);
  const sliders = [...root.querySelectorAll('#soundDrawer [data-layer-key]')];
  const binaural = $('#binauralSwitch');
  const list = $('#presetList');
  const name = $('#presetNameInput');

  function paint(node, pct) {
    const v = Math.round(pct);
    const text = v > 0 ? String(v) : NEW_COPY.off;
    if (Number(node.value) !== v) node.value = String(v);
    node.style.setProperty('--at', String(v / 100));
    node.setAttribute('aria-valuetext', v > 0 ? `${v}%` : NEW_COPY.off);
    node.closest('.fader').classList.toggle('is-on', v > 0);
    put(node.nextElementSibling, text);
  }

  function sync({ mix }) {
    for (const node of sliders) paint(node, (mix.layers[node.dataset.layerKey] ?? 0) * 100);
    binaural.setAttribute('aria-checked', String(Boolean(mix.binauralEnabled)));
  }

  for (const node of sliders) {
    node.addEventListener('input', () => {
      app.listen(); // 고르는 화면에서도 섞는 소리가 바로 들린다
      session.setMix({ layers: { [node.dataset.layerKey]: Number(node.value) / 100 } });
      sync(session.getState());
    });
  }
  binaural.addEventListener('click', () => {
    app.listen();
    session.setMix({ binauralEnabled: !session.getState().mix.binauralEnabled });
    sync(session.getState());
  });

  // ---------------------------------------------------------------- 저장한 소리
  function renderPresets(note = '') {
    const presets = session.getPresets();
    const rows = presets.map((p) => `
      <div class="preset">
        <button type="button" class="preset-go" data-apply-preset="${esc(p.id)}"><span class="preset-name">${esc(p.name)}</span><span class="part-hint">${esc((getProtocol(p.protocolId) || PROTOCOLS[0]).cardTitle)}</span></button>
        <button type="button" class="icon-btn preset-del" data-delete-preset="${esc(p.id)}" aria-label="${esc(p.name)} 삭제">${ICON.close}</button>
      </div>`);
    if (note || !rows.length) rows.unshift(`<p class="part-hint" role="status">${esc(note || UX_COPY.presetEmpty)}</p>`);
    list.innerHTML = rows.join('');
  }
  let gone = -Infinity; // 방금 지운 때
  list.addEventListener('click', (e) => {
    const go = e.target.closest('[data-apply-preset]');
    const del = e.target.closest('[data-delete-preset]');
    if (del) {
      // 지우면 아랫줄이 그 자리로 올라온다. 버릇처럼 두 번 누른 손이 그것까지 지우지 않는다
      if (e.detail > 1 || (e.detail && e.pointerType !== 'mouse' && e.timeStamp - gone < 450)) return;
      gone = e.timeStamp;
      const at = [...list.querySelectorAll('.preset')].indexOf(del.closest('.preset'));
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
    if (!text) { name.focus(); return; }
    const saved = session.saveCurrentPreset(text);
    if (saved) name.value = '';
    renderPresets(saved ? '' : UX_COPY.presetFailed);
  });

  return {
    sync,
    open() { renderPresets(); sync(session.getState()); },
    toPresets() {
      const part = $('#presetsSection');
      part.closest('.sheet-body').scrollTo({ top: part.offsetTop - 12, behavior: app.still ? 'auto' : 'smooth' });
      (list.querySelector('.preset-go') || part.closest('.sheet').querySelector('.sheet-close')).focus({ preventScroll: true }); // 이름 칸에 바로 서면 휴대폰에서는 자판이 목록을 가린다
    },
  };
}
