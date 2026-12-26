// 첫 화면. 방 하나에 놓인 커튼, 서린 창, 가야금, 고양이가 저마다 그 방의 문이다.
// 커튼을 누르면 자락이 끝까지 드리우고, 창을 누르면 커튼과 나무가 물러나며 창이 화면 가득 넓어지고, 가야금과 고양이는 놓인 자리에서 다가온다. 그 사이에 진짜 방이 뒤에서 열린다.
import { UX_COPY } from '../core/index.mjs';
import { ASSETS, ICON, esc } from '../ui/dom.mjs';
import { WIDE, hang, readView, seatInFilm, seats } from '../rooms/seats.mjs';

const GROW_MS = 900;
const FADE_MS = 420;
const BACK_RATE = 1.4; // 되돌아갈 때는 조금 서두른다
const EASE = 'cubic-bezier(.6,0,.1,1)';
const FALL_STEPS = 36;
// 커튼 자락의 물결. [자락을 따라간 자리(0~1), 늘어진 정도(0~1)]
const FOLDS = [[0, 0.05], [0.12, 1], [0.29, 0.08], [0.42, 0.12], [0.55, 1], [0.68, 0.08], [0.78, 1], [0.86, 0.1], [0.93, 0.95], [1, 0.15]];
const LIT_WAIT_MS = 2500; // 그림 넷이 다 오기를 기다리는 가장 긴 시간

const LIGHT = '#c2cad8'; // 첫 화면 맨 위의 커튼 빛깔
const WAYS = [
  { id: 'curtain', clip: 'cloth', sense: '눈으로', what: ['커튼에 바람을', '불러와요'], ground: '#dfe4ec' },
  { id: 'window', clip: 'frost', sense: '글씨로', what: ['김 서린 창에', '말을 적어요'], ground: '#5f646d' },
  { id: 'strings', clip: 'wood', sense: '귀로', what: ['가야금 열두 줄을', '쓸어요'], ground: '#000' },
  { id: 'noya', clip: 'cat', sense: '손으로', what: ['자는 고양이를', '쓰다듬어요'], ground: '#000' },
];
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13.5 6.5 19 12l-5.5 5.5"/></svg>';
const video = (way) => `<video class="${way.clip}" data-clip="room-${way.id}" muted loop playsinline disablepictureinpicture tabindex="-1"></video>`;

export function homeMarkup({ platform }) {
  const mark = `<img src="${ASSETS}/brand/synk-master-dark.svg" alt="SYNK" />Calm`;
  const back = platform.inPlatform && platform.backHref;
  const [curtain, frost, strings, noya] = WAYS;
  return `
  <section class="home" id="home" aria-label="무엇으로 숨을 고를지">
    <div class="scene" aria-hidden="true"><div class="glass"><div class="mist">${video(frost)}</div><i class="dim"></i></div><div class="dark">${video(strings)}<i class="fade"></i></div>${video(curtain)}<i class="shade"></i>${video(noya)}</div>
    <header class="bar">
      ${back ? `<a class="mark" href="${esc(platform.backHref)}" aria-label="${esc(platform.backLabel)}으로 돌아가기">${ICON.back}${mark}</a>` : `<span class="mark">${mark}</span>`}
      <button type="button" class="key" id="recordsBtn" data-open-sheet="records" aria-expanded="false"><span data-label="${UX_COPY.records}">${UX_COPY.records}</span></button>
    </header>
    <h1><span>무엇으로 숨을</span> <span>고를까요</span></h1>
    <nav aria-label="방 고르기">${WAYS.map((w) => `<button type="button" class="way ${w.id}" data-room="${w.id}"><span><strong>${w.sense}</strong><em><span>${w.what[0]}</span> <span>${w.what[1]}${ARROW}</span></em></span></button>`).join('')}</nav>
  </section>`;
}

/**
 * 커튼이 화면 끝까지 드리운다. reach는 지금 자락이 닿은 곳(px)이고, tall이면 아래로, 아니면 오른쪽으로 내려온다.
 * 천을 늘리는 만큼 그 안의 그림을 거꾸로 줄여 transform만으로 그린다. 그래야 방을 여는 무거운 일이 화면을 붙잡아도 이 움직임은 끊기지 않는다
 */
function fall(pic, reach, tall, ms) {
  const [w, h] = [window.innerWidth, window.innerHeight];
  const [long, end, deep, thick] = tall ? [w, h, 13, 20] : [h, w, 7, 10];
  // 물결을 따라 천을 오리고, 그 끝에 두 겹으로 접어 박은 단을 댄다
  const edge = Array.from({ length: 61 }, (_, i) => {
    const u = i / 60;
    const n = Math.max(1, FOLDS.findIndex(([at]) => at >= u));
    const [[a, x], [b, y]] = [FOLDS[n - 1], FOLDS[n]];
    const t = (u - a) / (b - a);
    return [u * long, end - 4 - deep * (1 - x - (y - x) * t * t * (3 - 2 * t))];
  });
  const line = (out) => edge.map(([a, b]) => (tall ? [a, b + out] : [b + out, a]).map((v) => v.toFixed(1)));
  const cloth = document.createElement('div');
  const pane = pic.parentNode;
  pane.style.clipPath = `polygon(0 0,${line(0).map(([x, y]) => `${x}px ${y}px`).join()},${tall ? `${w}px 0` : `0 ${h}px`})`;
  pane.replaceWith(cloth);
  cloth.append(pane);
  cloth.insertAdjacentHTML('beforeend', `<svg aria-hidden="true"><path d="M${[...line(-0.5), ...line(thick).reverse()].join('L')}Z"/><path d="M${line(0).join('L')}"/></svg>`);
  const full = 1 + (thick + 8) / end; // 다 드리우면 단은 화면 밖에 있다
  const outer = [];
  const inner = [];
  for (let i = 0; i <= FALL_STEPS; i += 1) {
    const [u, v] = [i / FALL_STEPS, 1 - i / FALL_STEPS];
    const k = 3 * v * u * u + u ** 3; // EASE와 같은 빠르기
    const offset = 1.8 * v * v * u + 0.3 * v * u * u + u ** 3;
    const long = reach / end + (full - reach / end) * k;
    const [sx, sy] = tall ? [1, long] : [long, 1];
    const s = 1.05 - 0.05 * k;
    outer.push({ offset, transform: `scale(${sx},${sy})` });
    inner.push({ offset, transform: `matrix(${s / sx},0,0,${s / sy},0,${-0.02 * h * (1 - k) / sy})` });
  }
  return [cloth.animate(outer, { duration: ms, fill: 'both' }), pic.animate(inner, { duration: ms, fill: 'both' })];
}

/**
 * 커튼은 걷히고 나무와 고양이는 반대쪽으로 물러나며 그 사이의 창이 화면 가득 넓어진다. to는 방이 밤을 놓을 자리(rooms/seats.mjs의 hang), tall이면 위아래로, 아니면 양옆으로 갈라진다.
 * 창틀(.glass)은 커튼과 같은 걸음으로 걷히고, 그 안의 그림은 그만큼 거꾸로 옮겨 첫 화면의 자리에서 방의 자리까지 한 길로만 간다
 */
function part(node, to, tall, ms) {
  const [w, h] = [window.innerWidth, window.innerHeight];
  const one = (sel) => node.querySelector(sel);
  const [glass, mist, dark, cloth] = ['.glass', '.mist', '.dark', '.cloth'].map(one);
  const at = (el) => el.getBoundingClientRect();
  const [pic, sill] = [at(mist), at(dark)];
  const hem = at(one('.way.curtain'));
  const go = (x, y, s = 1) => `translate(${x}px,${y}px) scale(${s})`;
  const pace = { duration: ms, easing: EASE, fill: 'both' };
  const slide = (el, x, y, s) => el.animate([{ transform: 'none', transformOrigin: '0 0' }, { transform: go(x, y, s), transformOrigin: '0 0' }], pace);
  const [back, off] = tall ? [[0, -hem.bottom * 1.16], [0, h - sill.top]] : [[-hem.right * 1.1, 0], [w - sill.left, 0]];
  const clear = (el, end) => el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0, offset: end }, { opacity: 0 }], { duration: ms, fill: 'both' });
  return [
    slide(glass, ...back),
    slide(mist, to.left - pic.left - back[0], to.top - pic.top - back[1], to.width / pic.width),
    slide(cloth, ...back),
    ...['.dark', '.shade', '.cat'].map((sel) => slide(one(sel), ...off)),
    clear(one('.frost'), 0.45), clear(one('.dim'), 0.7),
    ...[...node.querySelectorAll('.bar, h1, .way')].map((el) => clear(el, 0.3)),
  ];
}

export function mountHome(app) {
  const { root } = app;
  const node = root.querySelector('#home');
  const clips = [...node.querySelectorAll('.scene video')];
  const wide = window.matchMedia(WIDE);
  const quiet = window.matchMedia('(prefers-reduced-motion: reduce)');
  let cover = null;
  let from = null;
  let held = []; // 받아 둔 방의 그림. 놓으면 돌아올 때 다시 받아야 한다

  /** 되풀이 영상은 첫 화면이 보일 때만 돈다. 움직임을 줄인 기기에는 영상을 받지도 않는다 */
  function play(on) {
    for (const v of clips) {
      if (on && v.dataset.film && !app.still && !document.hidden) {
        if (!v.getAttribute('src')) v.src = v.dataset.film;
        v.play().catch(() => {});
      } else v.pause();
    }
  }

  /** 세로인지 가로인지에 맞는 그림을 입히고 다 오면 빛을 들인다. 창이 바뀌면 옛 그림을 걷는다. 그림이 늦으면 바탕빛만 먼저 깔아 그 위의 글이 읽히게 한다 */
  function dress() {
    const file = (v) => `${ASSETS}/home/${v.dataset.clip}${wide.matches ? '-w' : ''}`;
    if (clips.every((v) => v.dataset.now === file(v))) return;
    root.classList.remove('is-lit');
    const come = clips.map((v) => {
      const f = file(v);
      v.dataset.now = f;
      delete v.dataset.film;
      v.removeAttribute('src');
      v.removeAttribute('poster');
      v.style.backgroundImage = '';
      v.style.backgroundColor = WAYS.find((w) => w.clip === v.className).ground;
      v.load();
      return new Promise((done) => { const i = new Image(); i.onload = () => done(true); i.onerror = () => done(false); i.src = `${f}.webp`; }).then((come) => {
        if (v.dataset.now !== f || !come) return;
        v.style.backgroundColor = '';
        v.poster = `${f}.webp`;
        v.style.backgroundImage = `url(${f}.webp)`;
        v.dataset.film = `${f}.mp4`;
        if (app.view === 'home') play(true);
      });
    });
    const mine = clips[0].dataset.now;
    Promise.race([Promise.all(come), new Promise((done) => { setTimeout(done, LIT_WAIT_MS); })]).then(() => {
      if (clips[0].dataset.now !== mine) return;
      root.classList.add('is-lit');
      app.lit?.();
    });
  }

  /** 그 방의 첫 빛으로 찍어 둔 온 그림. 거는 자리는 방과 같은 셈으로 정한다(rooms/seats.mjs) */
  const stillOf = (id) => `${ASSETS}/home/${id}${wide.matches ? '-pc' : ''}.webp`;
  /** 방으로 자랄 그림들을 미리 받아 둔다. 누른 뒤에 받으면 빈 바탕부터 자란다 */
  function stock() { held = WAYS.map(({ id }) => Object.assign(new Image(), { src: stillOf(id) })); }

  /**
   * 첫 화면과 방 사이에 거는 그림 한 장. grow면 첫 화면에 놓인 자리와 방이 그림을 놓을 자리 사이를 오가고, 아니면 제자리에서 떠오른다(was는 그 밑에 깔 앞 방의 그림).
   * back이면 다 자란 데서 떠날 그림이라 방의 밑에 깐다. 방이 물러나며 그 그림이 드러난다
   *   covered  다 덮은 때를 알리는 약속. 그때까지 방은 보이지 않는다
   *   reveal   방이 열렸다. 서서히 걷는다
   *   retrace  첫 화면으로 돌아간다. 온 길을 되짚어 제자리로 간다. 되짚을 길이 없으면 false
   *   skip     창이나 설정이 바뀌었다. 남은 움직임을 건너뛰고 지금 창에 맞춰 다시 건다
   *   clear    곧바로 치운다
   */
  function raise(id, { grow = true, was = null, back = false, step = 'pick' }) {
    cover?.clear();
    const way = WAYS.find((w) => w.id === id);
    const box = document.createElement('div');
    const pane = document.createElement('div');
    const frame = document.createElement('div'); // 자라며 움직이는 틀. 그림은 그 안에서 방이 그림을 놓을 자리에 걸려 있다
    const pic = document.createElement('img');
    /** 지금 창에 맞는 그림을, 방이 그림을 놓을 자리에 건다. 둘은 늘 함께 바뀐다 */
    const lay = () => {
      const file = stillOf(id);
      if (pic.getAttribute('src') !== file) {
        pic.src = file;
        pic.style.opacity = 0; // 옛 그림이 새 자리에 비치지 않게, 다 풀린 뒤에 보인다
        const show = () => { if (pic.getAttribute('src') === file) pic.style.opacity = 1; };
        pic.decode().then(show, show);
      }
      for (const [side, v] of Object.entries(hang(id, readView(root), step))) pic.style[side] = `${v}px`;
    };
    box.className = `cover${back ? ' is-under' : ''}`;
    pane.style.background = way.ground;
    pic.alt = '';
    pic.decoding = 'async';
    lay();
    frame.append(pic);
    pane.append(frame);
    if (was) box.append(was);
    box.append(pane);
    if (back) node.after(box); else root.append(box);
    root.classList.toggle('is-covering', !back);
    root.classList.toggle('is-leaving', app.view === 'home');
    const ms = app.still ? 1 : grow ? GROW_MS : FADE_MS;
    let moves = [];
    let along = [];
    const pace = { duration: ms, easing: EASE, fill: 'both' };
    /** 첫 화면에 놓인 자리에서 방의 자리까지 자란다 */
    const grown = (el, x, y, s) => el.animate([{ transform: `translate(${x}px,${y}px) scale(${s})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], pace);
    if (grow && id === 'curtain') {
      const { right, bottom } = node.querySelector('.way.curtain').getBoundingClientRect();
      moves = fall(frame, wide.matches ? right : bottom, !wide.matches, ms);
    } else if (grow && id === 'window') {
      const to = hang(id, readView(root), step);
      const pic0 = node.querySelector('.mist').getBoundingClientRect();
      const s = pic0.width / to.width;
      const from = [pic0.left - to.left * s, pic0.top - to.top * s, s];
      moves = [grown(frame, ...from)];
      along = part(node, to, !wide.matches, ms);
      if (back) along.push(grown(root.querySelector('.stage'), ...from));
    } else if (grow) {
      const view = readView(root);
      const clip = node.querySelector(`.${way.clip}`);
      const [x1, y1, s1] = seats[id](view, step);
      const [x0, y0, s0] = seatInFilm(id, view, clip.getBoundingClientRect());
      const s = s0 / s1;
      const [x, y] = [x0 - x1 * s, y0 - y1 * s];
      moves = [grown(frame, x, y, s)];
      // 밑에 깔린 첫 화면의 그림도 같은 걸음으로 자란다. 제자리에 두면 떠오르는 동안 둘로 겹쳐 보인다
      along = [clip, ...(way.clip === 'cat' ? node.querySelectorAll('.shade') : [])].map((el) => {
        const b = el.getBoundingClientRect();
        const to = `translate(${(b.left - x) / s - b.left}px,${(b.top - y) / s - b.top}px) scale(${1 / s})`;
        return el.animate([{ transform: 'none', transformOrigin: '0 0' }, { transform: to, transformOrigin: '0 0' }], pace);
      });
      if (back) along.push(grown(root.querySelector('.stage'), x, y, s)); // 물러나는 방의 그림도 함께 줄어든다
    }
    // 떠오르는 움직임도 자라는 움직임과 길이를 같게 짠다. 그래야 돌아갈 때 온 길을 그대로 되짚는다
    // 창은 첫 화면의 그림이 스스로 방의 자리까지 넓어지므로, 덮는 그림은 다 넓어진 끝에서야 걸린다
    const veil = grow && id === 'window' ? [{ opacity: 0 }, { opacity: 0, offset: 0.86 }, { opacity: 1 }] : [{ opacity: 0, easing: 'ease-in-out' }, { opacity: 1, offset: Math.min(1, FADE_MS / ms) }, { opacity: 1 }];
    const rise = (was ? pane : box).animate(veil, { duration: ms, fill: 'both' });
    moves.push(rise);
    if (back) for (const move of [...moves, ...along]) move.currentTime = ms;
    const settled = (list) => Promise.allSettled(list.map((move) => move.finished));
    const free = () => { if (cover === mine) { cover = null; root.classList.remove('is-covering', 'is-leaving'); } };
    let path = grow && !app.still; // 되짚을 길이 있는지
    let leaving = false;
    const mine = {
      // 방을 여는 무거운 일에 화면이 붙잡히면 움직임도 늦게 떠난다. 시계가 아니라 움직임이 끝난 때를 본다. 다른 앱에 가 있어 움직임이 서 있으면 시간으로 넘어간다
      covered: Promise.race([settled(moves), new Promise((done) => { setTimeout(done, ms + 1500); })]).then(() => {
        if (cover !== mine || leaving) return;
        root.classList.remove('is-covering', 'is-leaving');
        play(false);
      }),
      reveal() {
        if (leaving) return;
        leaving = true;
        for (const move of [rise, ...along]) move.cancel();
        free();
        box.classList.add('is-gone');
        setTimeout(() => box.remove(), app.still ? 30 : 760);
      },
      retrace() {
        if (leaving || !path) return leaving;
        leaving = true;
        if (!(moves[0].currentTime > 0)) { mine.clear(); return true; } // 아직 떠나지 않았다
        root.classList.toggle('is-covering', !back); // 되짚는 그림 뒤로 열리다 만 방이 비치지 않게 한다
        box.style.pointerEvents = 'none';
        const all = [...moves, ...along];
        for (const move of all) { move.updatePlaybackRate(-BACK_RATE); move.play(); }
        settled(all).then(mine.clear);
        return true;
      },
      skip() {
        if (leaving) { mine.clear(); return; }
        path = false;
        for (const move of [...moves, ...along]) move.cancel();
        box.querySelector('svg')?.remove(); // 커튼은 다 내려온 것으로 친다
        pane.style.clipPath = '';
        lay();
      },
      clear() {
        for (const move of [...moves, ...along]) move.cancel();
        box.remove();
        free();
      },
    };
    cover = mine;
    return mine;
  }

  node.addEventListener('click', (e) => {
    const way = e.target.closest('.way');
    if (!way || app.view !== 'home') return;
    from = way;
    app.enter(way.dataset.room, { grow: true });
  });
  wide.addEventListener('change', () => { dress(); if (held.length) stock(); });
  quiet.addEventListener('change', () => { if (app.still) cover?.skip(); play(app.view === 'home'); });
  // 자라던 길도 걸린 그림도 옛 창의 것이다. 걷히던 그림은 곧바로 치운다
  window.addEventListener('resize', () => { cover?.skip(); root.querySelectorAll('.cover.is-gone').forEach((old) => old.remove()); });
  document.addEventListener('visibilitychange', () => play(app.view === 'home'));

  return {
    node, dress, stillOf, stock,
    /** 방이 열리는 동안 덮을 그림을 건다 */
    open: (id, grow, was) => raise(id, { grow, was }),
    /** 화면 맨 위의 빛깔. 빛이 들기 전과 가로로 넓은 화면에서는 검다 */
    get light() { return !wide.matches && root.classList.contains('is-lit') ? LIGHT : '#000000'; },
    /** 첫 화면으로 돌아왔다. 열리던 그림은 온 길을 되짚고, 열려 있던 방의 그림은 첫 화면의 제자리로 줄어든다. step은 방이 있던 단계 */
    back(id, step) {
      if (!cover?.retrace()) {
        cover?.clear();
        root.querySelectorAll('.cover').forEach((old) => old.remove()); // 걷히던 그림
        const pic = Object.assign(new Image(), { src: stillOf(id) });
        if (pic.complete && pic.naturalWidth && !app.still) raise(id, { back: true, step }).retrace();
      }
      play(true);
      from?.focus({ preventScroll: true });
    },
    get covered() { return Boolean(cover); },
  };
}
