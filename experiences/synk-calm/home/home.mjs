// 첫 화면. 방 하나에 놓인 커튼, 가야금, 고양이가 저마다 그 방의 문이다.
// 커튼을 누르면 자락이 끝까지 드리우고, 가야금과 고양이는 둘레가 어두워지며 놓인 자리에서 다가온다. 그 사이에 진짜 방이 뒤에서 열린다.
import { ASSETS, ICON, esc } from '../ui/dom.mjs';

const GROW_MS = 900;
const EASE = 'cubic-bezier(.6,0,.1,1)';
const FALL_STEPS = 36;
// 커튼 자락의 물결. [자락을 따라간 자리(0~1), 늘어진 정도(0~1)]
const FOLDS = [[0, 0.05], [0.12, 1], [0.29, 0.08], [0.42, 0.12], [0.55, 1], [0.68, 0.08], [0.78, 1], [0.86, 0.1], [0.93, 0.95], [1, 0.15]];
const LIT_WAIT_MS = 2500; // 그림 셋이 다 오기를 기다리는 가장 긴 시간

const LIGHT = '#c2cad8'; // 첫 화면 맨 위의 커튼 빛깔
const WAYS = [
  { id: 'curtain', clip: 'cloth', sense: '눈으로', what: '커튼에 바람을 불러와요', ground: '#dfe4ec' },
  { id: 'strings', clip: 'wood', sense: '귀로', what: '가야금 열두 줄을 쓸어요', ground: '#000' },
  { id: 'noya', clip: 'cat', sense: '손으로', what: '자는 고양이를 쓰다듬어요', ground: '#000' },
];
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13.5 6.5 19 12l-5.5 5.5"/></svg>';
const video = (way) => `<video class="${way.clip}" data-clip="room-${way.id}" muted loop playsinline disablepictureinpicture tabindex="-1"></video>`;

export function homeMarkup({ platform }) {
  const mark = `<img src="${ASSETS}/brand/synk-master-dark.svg" alt="SYNK" />Calm`;
  const back = platform.inPlatform && platform.backHref;
  const [curtain, strings, noya] = WAYS;
  return `
  <section class="home" id="home" aria-label="무엇으로 숨을 고를지">
    <div class="scene" aria-hidden="true">${video(strings)}<i class="fade"></i>${video(curtain)}<i class="shade"></i>${video(noya)}</div>
    <header class="bar">
      ${back ? `<a class="mark" href="${esc(platform.backHref)}" aria-label="${esc(platform.backLabel)}으로 돌아가기">${ICON.back}${mark}</a>` : `<span class="mark">${mark}</span>`}
      <button type="button" class="key" id="recordsBtn" data-open-sheet="records" aria-expanded="false"><span data-label="기록">기록</span></button>
    </header>
    <h1><span>무엇으로 숨을</span> <span>고를까요</span></h1>
    <nav aria-label="방 고르기">${WAYS.map((w) => `<button type="button" class="way ${w.id}" data-room="${w.id}"><span><strong>${w.sense}</strong><em>${w.what}${ARROW}</em></span></button>`).join('')}</nav>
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
  cloth.animate(outer, { duration: ms, fill: 'both' });
  pic.animate(inner, { duration: ms, fill: 'both' });
}

export function mountHome(app) {
  const { root, still } = app;
  const node = root.querySelector('#home');
  const clips = [...node.querySelectorAll('.scene video')];
  const tall = window.matchMedia('(max-aspect-ratio: 4/5)');
  let cover = null;
  let from = null;

  /** 되풀이 영상은 첫 화면이 보일 때만 돈다 */
  function play(on) {
    for (const v of clips) if (on && !still && !document.hidden) v.play().catch(() => {}); else v.pause();
  }

  /** 세로인지 가로인지에 맞는 그림을 입히고 셋이 다 오면 빛을 들인다. 창이 바뀌면 옛 그림을 걷는다. 그림이 늦으면 바탕빛만 먼저 깔아 그 위의 글이 읽히게 한다 */
  function dress() {
    const file = (v) => `${ASSETS}/home/${v.dataset.clip}${tall.matches ? '' : '-w'}`;
    if (clips.every((v) => v.dataset.now === file(v))) return;
    root.classList.remove('is-lit');
    const come = clips.map((v) => {
      const f = file(v);
      v.dataset.now = f;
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
        if (still) return;
        v.src = `${f}.mp4`;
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

  /** 방의 첫 장면과 꼭 같은 그림. 창 비율에 가장 가까운 것을 골라, 넘어갈 때 두 그림이 어긋나 겹쳐 보이지 않게 한다 */
  function stillOf(id, phone = tall.matches) {
    const r = window.innerWidth / window.innerHeight;
    return `${ASSETS}/home/${id}${phone ? '' : r < 1.46 ? '-pc43' : r < 1.79 ? '-pc' : '-pc20'}.webp`;
  }

  /**
   * 방이 열리는 동안 덮을 그림. grow면 첫 화면에 놓인 바로 그 자리에서 움직이기 시작하고, 아니면 제자리에서 떠오른다(was는 그 밑에 깔 앞 방의 그림).
   * 다 덮을 때까지 방은 보이지 않는다. covered는 다 덮은 때를 알리는 약속이고, reveal은 방이 열린 뒤 걷는다
   */
  function open(id, grow, was = null) {
    cover?.node.remove();
    const way = WAYS.find((w) => w.id === id);
    const box = document.createElement('div');
    const pane = document.createElement('div');
    const pic = document.createElement('img');
    box.className = 'cover';
    pane.style.background = way.ground;
    pic.alt = '';
    pic.decoding = 'async';
    pic.src = stillOf(id);
    pane.append(pic);
    if (was) box.append(was);
    box.append(pane);
    root.append(box);
    root.classList.add('is-covering');
    const ms = still ? 1 : grow ? GROW_MS : 420;
    let along = [];
    const settle = () => { along.forEach((move) => move.cancel()); along = []; };
    if (grow && id === 'curtain') {
      const { right, bottom } = node.querySelector('.way.curtain').getBoundingClientRect();
      fall(pic, tall.matches ? bottom : right, tall.matches, ms);
    } else if (grow) {
      const [w, h] = [window.innerWidth, window.innerHeight];
      const clip = node.querySelector(`.${way.clip}`);
      const a = clip.getBoundingClientRect();
      const s = Math.max(0.2, a.width / w);
      const y = tall.matches ? a.top + (a.height - h * s) / 2 : a.bottom - h * s;
      const pace = { duration: ms, easing: EASE, fill: 'both' };
      pic.animate([{ transform: `translate(${a.left}px,${y}px) scale(${s})` }, { transform: 'none' }], pace);
      // 밑에 깔린 첫 화면의 그림도 같은 걸음으로 자란다. 제자리에 두면 떠오르는 동안 둘로 겹쳐 보인다
      along = [clip, ...(way.clip === 'cat' ? node.querySelectorAll('.shade') : [])].map((el) => {
        const b = el.getBoundingClientRect();
        const to = `translate(${(b.left - a.left) / s - b.left}px,${(b.top - y) / s - b.top}px) scale(${1 / s})`;
        return el.animate([{ transform: 'none', transformOrigin: '0 0' }, { transform: to, transformOrigin: '0 0' }], pace);
      });
    }
    (was ? pane : box).animate([{ opacity: 0 }, { opacity: 1 }], { duration: still ? 1 : 420, easing: 'ease-in-out' });
    const mine = {
      node: box,
      covered: new Promise((done) => {
        setTimeout(() => {
          settle();
          if (cover === mine) root.classList.remove('is-covering');
          if (app.view !== 'home') play(false);
          done();
        }, ms + 60);
      }),
      reveal() {
        settle();
        if (cover === mine) { cover = null; root.classList.remove('is-covering'); }
        box.classList.add('is-gone');
        setTimeout(() => box.remove(), still ? 30 : 760);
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
  tall.addEventListener('change', dress);
  document.addEventListener('visibilitychange', () => play(app.view === 'home'));

  return {
    node, dress, open, stillOf,
    /** 화면 맨 위의 빛깔. 빛이 들기 전과 가로로 넓은 화면에서는 검다 */
    get light() { return tall.matches && root.classList.contains('is-lit') ? LIGHT : '#000000'; },
    /** 방으로 자랄 그림 셋을 미리 받아 둔다. 누른 뒤에 받으면 빈 바탕부터 자란다 */
    stock() { for (const { id } of WAYS) new Image().src = stillOf(id); },
    /** 첫 화면으로 돌아왔다 */
    back() {
      cover?.reveal();
      play(true);
      from?.focus({ preventScroll: true });
    },
    get covered() { return Boolean(cover); },
  };
}
