// 첫 화면. 장면을 고르면 그 장면의 숨이 젤리의 모양이 된다. 큰 구슬이 시작 단추이고, 그 아래 줄이 몇 초를 들이쉬고 내쉬는지 짚는다.
import { BRAND, BREATH_CYCLES, PROTOCOLS, UI_COPY, UX_COPY } from '../core/index.mjs';
import { ICON, NEW_COPY, brandMarkup, esc, minutesOf, onDot, put, twoLines } from '../ui/dom.mjs';
import { createJelly, jellyMarkup } from '../ui/jelly.mjs';
import { firstStage } from '../stage/breath.mjs';

export const homeMarkup = ({ platform, previewOn }) => {
  const back = platform.inPlatform && platform.backHref ? `<a class="quiet-link" href="${esc(platform.backHref)}" aria-label="← ${esc(platform.backLabel)}">${ICON.back}<span>${esc(platform.backLabel)}</span></a>` : '';
  return `
  <main class="view home" id="stageHome" aria-label="${esc(BRAND.name)}">
    <header class="top">
      <div class="top-start">${brandMarkup}${back}</div>
      <nav class="top-end" aria-label="${esc(BRAND.name)}">
        <button type="button" class="icon-btn" id="previewToggle" role="switch" aria-checked="${previewOn}" aria-label="${esc(UX_COPY.previewSound)}">${ICON.sound}</button>
        <button type="button" class="text-btn" id="homeMoreBtn" aria-haspopup="menu" aria-expanded="false" aria-controls="homeMenu"><span data-label="${esc(NEW_COPY.more)}">${esc(NEW_COPY.more)}</span></button>
      </nav>
    </header>
    <div class="menu" id="homeMenu" role="menu" aria-label="${esc(NEW_COPY.more)}" hidden>
      <button type="button" class="menu-item" role="menuitem" data-open-sheet="records"><span class="menu-label">${esc(UX_COPY.records)}</span></button>
      <button type="button" class="menu-item" role="menuitem" data-open-sheet="presets"><span class="menu-label">${esc(UX_COPY.presets)}</span></button>
    </div>
    <div class="head">
      <h1 class="title" id="sceneName" aria-live="polite"><span class="swap" id="sceneNameText"></span></h1>
      <p class="feel"><span class="swap" id="sceneFeel"></span></p>
    </div>
    <div class="dims" id="scoreDims"></div>
    <div class="dock">
      ${jellyMarkup({
        id: 'sceneRow', label: NEW_COPY.scenes, role: 'radiogroup', itemRole: 'radio', className: 'scenes',
        items: PROTOCOLS.map((p, i) => ({
          text: p.cardTitle,
          attr: `data-protocol-id="${p.id}" data-idx="${i}" aria-checked="false" tabindex="-1" aria-label="${esc(p.cardTitle)}, ${esc(minutesOf(p.defaultDurationSec))}. ${esc(p.cardFeeling)}"`,
        })),
      })}
    </div>
    <button type="button" class="ball" id="playBtn"><span class="ball-label" data-label="${esc(UI_COPY.start)}">${esc(UI_COPY.start)}</span><span class="ball-min swap" id="playMinutes"></span></button>
  </main>`;
};

/** 숨 한 주기를 들숨과 날숨으로 묶는다. 두 번 들이쉬는 구간은 하나로 적는다(「두 번 들숨 3초」) */
function parts(protocol) {
  const segs = BREATH_CYCLES[firstStage(protocol)];
  const out = [];
  let t = 0;
  for (const s of segs) {
    const prev = out[out.length - 1];
    if (s.name === 'inhale2' && prev) { prev.dur += s.dur; prev.word = NEW_COPY.inhaleTwice; } else out.push({ t, dur: s.dur, word: s.name === 'exhale' ? NEW_COPY.exhaleShort : NEW_COPY.inhaleShort });
    t += s.dur;
  }
  return out;
}

export function mountHome(app) {
  const $ = (s) => app.root.querySelector(s);
  const node = $('#stageHome');
  const name = $('#sceneNameText');
  const feel = $('#sceneFeel');
  const dims = $('#scoreDims');
  const minutes = $('#playMinutes');
  const play = $('#playBtn');
  const tiles = Array.from(node.querySelectorAll('.scenes .jelly-btn'));
  const jelly = createJelly($('#sceneRow'));
  let timer = 0;
  let shown = -1;
  let away = 0; // 떠난 뒤에 그린 장면 수
  const word = { x: 0, y: 0, left: NaN, top: NaN }; // 구슬에 얹힌 글: 앞 장면의 자리, 서 있는 자리

  function write(idx) {
    const p = PROTOCOLS[idx];
    const [a, b] = twoLines(p.cardTitle);
    name.replaceChildren(Object.assign(document.createElement('span'), { textContent: a }), ' ', Object.assign(document.createElement('b'), { textContent: b }));
    put(feel, p.cardFeeling);
    put(minutes, minutesOf(p.defaultDurationSec));
    dims.replaceChildren(...parts(p).map((s) => {
      const n = document.createElement('p');
      n.className = s.word === NEW_COPY.exhaleShort ? 'dim is-out' : 'dim';
      Object.assign(n.dataset, { from: s.t, sec: s.dur });
      n.innerHTML = `<span class="dim-sec">${s.dur}<small>${esc(NEW_COPY.seconds)}</small></span><span class="dim-word">${esc(s.word)}</span>`;
      return n;
    }));
    placeDims();
  }

  /** 젤리 아래에서 구간마다 처음과 끝을 짚는 가는 줄 하나. 1초의 길이는 젤리와 같다. 들숨은 굵고 날숨은 가늘다(세션의 숫자와 같은 약속) */
  function placeDims() {
    const { stage } = app;
    if (!stage) return;
    const { spot } = stage;
    const sec = stage.secondOf(PROTOCOLS[Math.max(0, shown)]);
    for (const n of dims.children) {
      const from = Number(n.dataset.from);
      const [a, b] = [from, from + Number(n.dataset.sec)].map((t) => onDot(spot.x0 + t * sec));
      n.style.width = `${b - a}px`;
      n.style.transform = `translate3d(${a}px, ${onDot(spot.floor) + onDot(spot.row)}px, 0)`;
    }
  }

  function show(idx, { immediate = false } = {}) {
    tiles.forEach((t, i) => { t.setAttribute('aria-checked', String(i === idx)); t.tabIndex = i === idx ? 0 : -1; });
    jelly.set(idx, { immediate });
    if (shown === idx) return;
    shown = idx;
    clearTimeout(timer);
    if (immediate) { write(idx); node.classList.remove('is-swapping'); return; }
    node.classList.add('is-swapping');
    timer = setTimeout(() => { write(idx); node.classList.remove('is-swapping'); }, 180);
  }

  tiles.forEach((tile, idx) => {
    tile.addEventListener('focus', () => { if (app.view === 'home' && tile.matches(':focus-visible')) app.focusScene(idx); });
    tile.addEventListener('click', () => { if (app.view === 'home') app.focusScene(idx); });
  });
  // 구슬을 누르면 젤리에 꾹 들어가고, 떼면 튀어 오르며 숨이 시작된다. 커서가 닿으면 살짝 한 번 튄다
  const hold = (on) => app.stage?.hold(on);
  play.addEventListener('pointerdown', (e) => { if (!e.button) hold(true); });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) play.addEventListener(type, () => hold(false));
  play.addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat) hold(true); });
  play.addEventListener('keyup', () => hold(false));
  play.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') app.stage?.hop(1.5); });
  play.addEventListener('click', () => { app.buzz(); app.startFocused(); });

  return {
    node, tiles, play, show, placeDims,
    /** 구슬이 튀고 눌리면 얹힌 글도 함께 움직인다. 쉬는 동안의 작은 오르내림은 따르지 않고 점에 맞춰 서 있어 늘 또렷하다. 떠날 때는 글이 스러질 때까지 따라간다 */
    follow() {
      away = app.view === 'home' ? 0 : away + 1;
      if (away > 20 || !app.stage) return;
      const { bead, spot } = app.stage;
      const k = bead.r / (spot.ball * spot.ppu);
      const [x, y, sx, sy] = [bead.x, bead.y + bead.puff, bead.sx * k, bead.sy * k];
      const still = Math.abs(x - word.x) + Math.abs(y - word.y) < 0.08 && Math.abs(sx - 1) + Math.abs(sy - 1) < 0.006;
      word.x = x; word.y = y;
      if (!still) { word.left = NaN; play.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`; return; }
      if (Math.abs(x - word.left) < 0.9 && Math.abs(y - word.top) < 0.9) return;
      word.left = onDot(x); word.top = onDot(y);
      play.style.transform = `translate3d(${word.left}px, ${word.top}px, 0)`;
    },
    refresh() { jelly.refresh(); placeDims(); },
  };
}
