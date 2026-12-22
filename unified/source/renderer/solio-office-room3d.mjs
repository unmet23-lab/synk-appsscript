/* 솔리오 「사무실」의 3D 보기(2026-12-19, 시안 docs/디자인/솔리오_3D사무실_20261219).
   바탕은 블렌더로 구운 방 그림 한 장이고, 친구는 자기 자리만 되풀이하는 짧은 영상이다. 봇의 상태가 바뀌면 몸짓도 바뀐다.
   장면은 solio-office-model.mjs의 officeScene 하나만 받는다. 그리지 않은 상태를 지어내지 않는다: 일하는 중이면 일하고, 확인할 것이 생기면 손을 들고, 쉬면 존다.
   그림과 영상은 이 보기를 처음 열 때 불러온다(desktop/assets/office3d). 자리가 가려지거나 창이 숨으면 영상을 멈춘다.
   단추는 사무실 뷰의 btn이 만들고 누름도 사무실 뷰가 보낸다. 이 모듈은 어느 친구를 눌렀는지만 알린다(onPick, onTray) */
import { PAL, BOTS, BOT_ORDER, OFFICE_TEXT as T, roomSrc, dozing } from './solio-office-model.mjs';

/* 블렌더에서 구울 때 잰 자리(office.py meta). 방 그림의 너비와 높이에 대한 비율이고, crop만 그림의 픽셀이다. nap은 엎드려 잘 때의 머리 위,
   label은 이름표가 놓일 바닥이다. 여섯이 저마다 제 세로줄에 앉아 이름표는 늘 제 친구 바로 아래에 선다 */
export const ROOM = Object.freeze({
  size: [3200, 1720],
  friends: {
    mongle: { crop: [360, 312, 1288, 960], top: [0.2264, 0.3045], nap: [0.2264, 0.336], foot: [0.234, 0.4891], left: 0.1748, right: 0.2880, label: [0.1724, 0.5389] },
    yuzu: { crop: [1104, 264, 1864, 1048], top: [0.4569, 0.2427], foot: [0.4585, 0.4825], left: 0.4099, right: 0.5065, label: [0.4425, 0.5888] },
    moru: { crop: [1584, 224, 2720, 1024], top: [0.6138, 0.2145], foot: [0.6092, 0.4864], left: 0.5422, right: 0.6794, label: [0.5889, 0.5566] },
    noya: { crop: [2288, 288, 3200, 1072], top: [0.822, 0.2821], nap: [0.785, 0.437], foot: [0.8092, 0.5483], left: 0.7599, right: 0.8659, label: [0.8114, 0.6039] },
    bito: { crop: [344, 720, 1600, 1600], top: [0.2646, 0.5421], foot: [0.2732, 0.7775], left: 0.2232, right: 0.3178, label: [0.2387, 0.908] },
    solio: { crop: [1752, 744, 3000, 1672], top: [0.6864, 0.5518], foot: [0.678, 0.8392], left: 0.6174, right: 0.7440, label: [0.6789, 0.9445] },
  },
  /* 누르는 자리. 앞에 선 친구부터 잡는다 */
  hit: [['solio', [0.582, 0.55, 0.782, 0.921]], ['bito', [0.156, 0.525, 0.345, 0.884]], ['noya', [0.75, 0.275, 0.888, 0.588]], ['yuzu', [0.375, 0.21, 0.523, 0.582]], ['moru', [0.537, 0.19, 0.722, 0.577]], ['mongle', [0.172, 0.285, 0.382, 0.53]]],
  tray: { crop: [1208, 1240, 1760, 1616], label: [0.4584, 0.9236], hit: [0.39, 0.79, 0.542, 0.915] },
  card: { w: 0.1369, x: 0.4668, y: 0.8426, step: 0.0034 },
});
const [PW, PH] = ROOM.size;
export const CHARS = Object.freeze(['mongle', 'yuzu', 'moru', 'noya', 'bito', 'solio']);
/* 친구마다 구운 몸짓 */
export const CLIPS = Object.freeze(['idle', 'alert', 'joy', 'work', 'sleep']);
export const TRAY_MAX = 6;

const CARD_MS = 880;
const NEAR = 1.55;
/* 바탕의 오른쪽 바로 옆을 이어 구운 방(edge.webp)까지 더한 폭. CSS의 or-world::after와 같은 값이다 */
const WIDE = 1.25;
/* 뒤 친구의 몸이나 소품 바로 앞에 있는 앞줄 친구. 다가가면 흐림 위로 올려, 저는 뛰어도 또렷하고 뒤는 고르게 흐리다(묶기.py의 LIFT) */
const LIFT = new Set(['bito', 'solio']);
/* 방을 자리에 가득 채운다. 넓은 창에서는 제목이 얹힌 벽 위쪽부터 접되, 뒷줄 친구의 머리와 잎(위에서 0.21)은 한 줄 제목(아래 끝 64px) 밑에 남긴다 */
export const roomHeight = (w, h) => Math.max(h, Math.min(w * PH / PW, h * 1.13, (h - 68) / 0.79));
/* 두 줄로 선 제목(위 73px, 글자 25~36px)이 유주의 머리와 잎, 모루의 머리에 닿는 낮은 창인지. 그때 제목은 보기 단추 옆 한 줄로 간다 */
const HEADS = [[0.41, 0.24], [0.455, 0.205], [0.542, 0.2]];
export function lowRoom(w, h, vw = w) {
  const H = roomHeight(w, h), W = H * PW / PH, x = Math.min(0, (w - W) * 0.55), y = h - H, size = Math.max(25, Math.min(36, vw * 0.023));
  const right = Math.max(20, Math.min(168, vw * 0.095)) + 18.2 * size, bottom = 79 + 1.16 * size;
  return HEADS.some(([hx, hy]) => x + hx * W < right && y + hy * H < bottom);
}
/* 친구 하나가 봇 하나를 맡는다 */
export const botOf = c => BOT_ORDER.find(b => PAL[b].c === c);
/* 상태 점을 칠하지 않고 소식으로도 말하지 않는 상태. 자는지는 모델의 dozing이 정한다(디자인 봇은 쉬어도 깨어 있다) */
const quiet = s => s === 'rest' || s === 'off';

/* 봇의 상태가 친구의 되풀이하는 모습이 된다 */
export const poseOf = (b, state) => (state === 'work' ? 'work' : dozing(b, state) ? 'sleep' : 'idle');
/* 상태가 바뀐 순간에만 나오는 몸짓: 볼 일이 생기면 손을 들고, 끝냈으면 뛴다 */
export const gestureOf = state => (state === 'check' || state === 'miss' ? 'alert' : state === 'done' ? 'joy' : null);

export function createOfficeRoom(doc, { btn, reduced = () => false, onPick = () => {}, onTray = () => {}, onFar = null, icon = null, aside = () => 0, title = () => [], onLow = () => {} } = {}) {
  const win = doc.defaultView;
  const mk = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const pct = (v, w) => `${(v / w) * 100}%`;
  const place = (el, [x0, y0, x1, y1]) => Object.assign(el.style, { left: pct(x0, PW), top: pct(y0, PH), width: pct(x1 - x0, PW), height: pct(y1 - y0, PH) });
  const still = () => reduced() === true;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); t?.unref?.(); return t; };
  const frame = fn => (typeof win?.requestAnimationFrame === 'function' ? win.requestAnimationFrame(fn) : 0);

  const el = mk('div', 'or-stage');
  const world = mk('div', 'or-world');
  const shade = mk('div', 'or-shade');   // 벽 위쪽의 그늘. 사무실의 제목과 날짜가 그 위에 얹힌다
  const ov = mk('div', 'or-ov');
  el.append(world, shade, ov);

  let rows = {}, sel = BOT_ORDER[0], flat = false, zoomed = false, drawn = false, seen = null;
  const V = { w: 1, h: 1, x: 0, y: 0, s: 1, tx: 0, ty: 0 };

  /* ── 친구: 자리마다 영상 한 겹. 다음 몸짓은 앞의 것 위에 겹쳐 스며들고, 다 덮이면 앞의 것을 내린다 ── */
  const ACT = {};
  for (const c of CHARS) {
    const box = mk('div', 'or-who');
    box.dataset.c = c;
    place(box, ROOM.friends[c].crop);
    world.append(box);
    ACT[c] = { box, clips: {}, cur: null, next: null, base: 'idle', want: 0, fade: null, after: null };
  }
  const trayPic = mk('div', 'or-tray-pic');
  place(trayPic, ROOM.tray.crop);
  world.append(trayPic);
  /* 첫 그리기에 한 번 건다. 3D 보기를 열지 않은 앱은 그림을 하나도 읽지 않는다 */
  function dress() {
    if (drawn) return;
    drawn = true;
    world.style.setProperty('--or-plate', `url("${roomSrc('plate.webp')}")`);
    world.style.setProperty('--or-edge', `url("${roomSrc('edge.webp')}")`);
    world.style.setProperty('--or-wall', `url("${roomSrc('wall.webp')}")`);
    for (const c of CHARS) ACT[c].box.style.setProperty('--or-mask', `url("${roomSrc(`${c}_mask.webp`)}")`);
  }
  const awake = () => !doc.hidden && !still() && el.isConnected && (el.clientWidth || 0) > 0;
  /* 한 번이라도 불러온 영상. 되감는 동안 준비 상태(readyState)는 잠깐 1로 내려가지만 loadeddata는 다시 오지 않으니, 준비됐는지는 여기서 본다 */
  const loaded = new WeakSet();
  const play = v => { try { v.play?.()?.catch?.(() => {}); } catch { /* 영상을 못 열어도 첫 장 그림이 남는다 */ } };
  function clip(c, name) {
    const A = ACT[c];
    if (A.clips[name]) return A.clips[name];
    const v = doc.createElement('video');
    v.muted = true; v.playsInline = true; v.loop = true; v.preload = 'auto'; v.disablePictureInPicture = true; v.tabIndex = -1;
    v.setAttribute('aria-hidden', 'true');
    v.dataset.clip = name;
    v.addEventListener('loadeddata', () => loaded.add(v), { once: true });
    v.poster = roomSrc(`${c}_${name}.webp`);
    v.src = roomSrc(`${c}_${name}.webm`);
    // 창이 잠깐 가려지면 브라우저가 소리 없는 영상을 전기를 아끼려고 멈춘다. 다시 보이는데 멈춰 있으면 이어서 튼다
    v.addEventListener('pause', () => later(() => { if (ACT[c].cur === v && v.paused && !v.ended && awake()) play(v); }, 400));
    return (A.clips[name] = v);
  }
  /* 쓰지 않는 영상은 놓아 준다. 이 PC 안의 파일이라 다시 열어도 바로 선다 */
  function letGo(c) {
    const A = ACT[c];
    for (const [k, v] of Object.entries(A.clips)) {
      if (v === A.cur || v === A.next) continue;
      v.onended = null;
      v.pause?.();
      v.remove();
      v.removeAttribute('src');
      v.load?.();
      delete A.clips[k];
    }
  }
  function show(c, name, times = 0) {
    const A = ACT[c];
    if (times && still()) { name = A.base; times = 0; }
    const v = clip(c, name);
    if (A.cur === v && !times) {
      if (A.next) { A.want++; A.next = null; }
      if (v.ended) v.currentTime = 0;   // 되풀이를 켜면 ended가 꺼지므로 먼저 본다
      v.loop = true;
      if (v.paused && awake()) play(v);
      return;
    }
    const ticket = ++A.want;
    let left = times;
    A.next = v;
    v.loop = !times;
    v.onended = times ? () => { if (ticket !== A.want) return; if (--left > 0) { v.currentTime = 0; play(v); } else show(c, A.base); } : null;
    const start = () => {
      if (ticket !== A.want) return;
      if (times && still()) { A.next = null; show(c, A.base); return; }
      if (A.fade) { A.after = start; return; }   // 반쯤 스며든 위에 또 스며들면 친구가 비친다. 다 덮인 뒤에 이어서 바꾼다
      const before = A.cur;
      A.cur = v;
      A.next = null;
      if (before !== v) {
        const soft = !!before && awake();
        v.classList.toggle('in', soft);
        A.box.append(v);
        // 다 덮인 뒤에 앞의 영상을 내린다. 장이 밀리는 PC에서 친구가 잠깐 비치지 않게 시간이 아니라 스며들기의 끝을 본다
        const mark = {}, done = () => { if (A.fade !== mark) return; A.fade = null; letGo(c); const go = A.after; A.after = null; go?.(); };
        A.fade = mark;
        // 끝 신호가 오지 않는 때(움직임 줄이기로 바뀜, 방이 잠깐 떼어짐)에는 정말 다 덮였는지 보고 내린다
        const look = () => { if (A.fade === mark) { if (el.isConnected && +win?.getComputedStyle?.(v).opacity < 1) later(look, 300); else done(); } };
        if (soft) { frame(() => frame(() => v.classList.remove('in'))); v.addEventListener('transitionend', done, { once: true }); later(look, 600); }
        else done();
        if (seen) tags();   // 엎드리거나 일어서면 말풍선도 머리를 따라간다
      }
      if (awake()) play(v);
      // 영상을 못 읽어도 첫 장 그림은 보이고, 제자리로 돌아온다
      if (v.error && times) later(() => { if (ticket === A.want) show(c, A.base); }, 1600);
    };
    // 솔리오는 일하며 이리저리 구른다. 한가운데서 바꾸면 공이 둘로 겹쳐 보이니, 돌던 바퀴를 마치고 제자리에 왔을 때 바꾼다
    const turn = () => {
      const was = A.cur;
      if (ticket !== A.want) return;
      if (c !== 'solio' || !was || was === v || was.dataset.clip !== 'work' || was.paused || was.ended || was.error) { start(); return; }
      was.loop = false;
      was.onended = start;
    };
    const had = loaded.has(v) || v.readyState >= 2 || !!v.error;   // 아래에서 되감기 전에 본다
    // 처음 들어섰을 때 여섯이 한 박자로 움직이지 않게 되풀이의 다른 자리에서 시작한다
    if (!times && !A.cur && !(v.readyState >= 1)) v.addEventListener('loadedmetadata', () => { if (!still() && v.duration > 0) v.currentTime = Math.random() * v.duration * 0.8; }, { once: true });
    else if (v.readyState) v.currentTime = 0;
    if (had || !A.cur) turn();
    else { v.addEventListener('loadeddata', turn, { once: true }); v.addEventListener('error', turn, { once: true }); }
  }
  function runAll() {
    const up = awake();
    for (const c of CHARS) {
      const v = ACT[c].cur;
      if (v && up) { play(v); continue; }
      for (const x of Object.values(ACT[c].clips)) x.pause?.();   // 스며들며 내려가던 앞의 영상까지 함께 멈춘다
      if (v && still() && v.readyState) v.currentTime = 0;
    }
  }
  const near = () => (zoomed && !flat ? sel : null);
  function pose(news = true) {
    for (const c of CHARS) {
      const A = ACT[c], b = botOf(c);
      A.base = poseOf(b, rows[b]?.state);
      const act = news && fresh(b) ? gestureOf(rows[b].state) : null;
      if (act) show(c, act, 2);
      else if (A.next && !A.next.loop) continue;   // 한 번 하고 돌아올 몸짓을 불러오는 중이다. 끝나면 지금 모습으로 돌아온다
      else if (!A.cur || A.cur.loop || A.next || rows[b]?.state === 'work') show(c, A.base);   // 다음 모습을 기다리는 중이어도 지금 상태로 다시 맞춘다
    }
  }
  const keyOf = r => `${r.state}|${r.n}`;
  /* 소식은 상태가 바뀌었거나 올린 일이 늘었을 때만이다. 사장님이 하나를 처리해 줄어든 것은 조용히 수만 바꾼다 */
  const fresh = b => !!seen?.[b] && (seen[b].state !== rows[b].state || rows[b].n > seen[b].n);
  /* 누르거나 강도를 바꾸면 한 번 반긴다. 일하는 중인 친구는 하던 일을 한다 */
  function hop(b) {
    const c = PAL[b].c;
    if (still() || rows[b]?.state === 'work') return;
    show(c, 'joy', 1);
  }

  /* ── 여는 장면: 사무실을 처음 열면 오늘 목록에 올린 일이 있는 친구들이 그 일을 하던 모습을 한 번 보이고, 카드를 쟁반에 올린다.
     오늘 실제로 올린 일만 다룬다. 이름표와 쟁반의 수는 처음부터 지금 값이다 ── */
  let opening = false;
  function open() {
    opening = true;
    later(() => {
      const busy = CHARS.filter(c => rows[botOf(c)]?.n > 0), all = () => BOT_ORDER.flatMap(b => Array(Math.min(99, rows[b]?.n || 0)).fill(PAL[b].c));
      const land = () => {
        opening = false;
        const n = listed;
        setCards(n, all(), TRAY_MAX);
        const b = rows[sel]?.n ? sel : BOT_ORDER.find(x => rows[x]?.n);
        if (b && n && awake()) later(() => { if (!opening && seen) { tell(b); tags(); } }, Math.min(n, TRAY_MAX) * 260 + CARD_MS - 200);
      };
      if (!busy.length || !awake()) { land(); return; }
      for (const c of busy) if (rows[botOf(c)].state !== 'work') show(c, 'work', 1);
      later(land, 2300);
    }, awake() ? 1100 : 0);
  }

  /* 오늘 일한 친구와 아직 맡은 일이 없는 모루는 자리에서 틈틈이 자기 일을 만진다. 한 번에 한 친구, 이름표의 상태와 말풍선은 그대로다. 쉬는 친구는 깨우지 않는다 */
  let tinker = null;
  const canTinker = b => { const s = rows[b]?.state; return s === 'check' || s === 'done' || (s === 'off' && !dozing(b, s)); };
  function pass() {
    later(() => {
      if (seen && !opening && awake()) {
        const free = CHARS.filter(c => ACT[c].cur?.loop && !ACT[c].next && canTinker(botOf(c)));
        // 같은 친구가 잇달아 하지 않게 하되, 첫날처럼 깨어 있는 친구가 모루뿐이면 모루가 이어서 그린다
        const turn = free.length > 1 ? free.filter(c => c !== tinker) : free;
        if (turn.length) { tinker = turn[Math.floor(Math.random() * turn.length)]; show(tinker, 'work', 2); }
      }
      pass();
    }, 7000 + Math.random() * 6000);
  }

  /* ── 오늘 목록 쟁반: 봇이 올린 일이 카드가 되어 날아와 쌓인다 ── */
  let cards = [], laid = 0, trip = 0, listed = 0;
  function drawTray() {
    const n = Math.min(TRAY_MAX, laid), src = n ? roomSrc(`tray_${n}_${cards[laid - 1]}.webp`) : '';
    if (trayPic.dataset.src === src) return;
    trayPic.dataset.src = src;
    const old = [...trayPic.children];
    if (!src) { for (const o of old) o.remove(); return; }
    const im = doc.createElement('img');
    im.alt = ''; im.draggable = false; im.decoding = 'async'; im.src = src;
    const put = () => { if (trayPic.dataset.src !== src) return; trayPic.append(im); for (const o of old) o.remove(); };
    if (old.length && typeof im.decode === 'function') im.decode().then(put, put); else put();
  }
  function fly(c, at) {
    const W = world.offsetWidth || 0, H = world.offsetHeight || 0, F = ROOM.friends[c], K = ROOM.card;
    const im = doc.createElement('img');
    if (!W || typeof im.animate !== 'function') return Promise.resolve();
    im.alt = ''; im.className = 'or-fly'; im.src = roomSrc(`card_${c}.webp`);
    im.style.width = `${K.w * W}px`;
    const a = [((F.left + F.right) / 2) * W, (F.top[1] * 0.35 + F.foot[1] * 0.65) * H], z = [K.x * W, (K.y - Math.min(TRAY_MAX - 1, at) * K.step) * H];
    const top = Math.min(a[1], z[1]) - 0.13 * H, mid = top * 2 - (a[1] + z[1]) / 2, key = [], N = 22;
    for (let i = 0; i <= N; i++) {
      const u = i / N, e = u * u * (3 - 2 * u), q = 1 - e;
      const x = q * q * a[0] + q * e * (a[0] + z[0]) + e * e * z[0], y = q * q * a[1] + q * e * mid + q * e * ((a[1] + z[1]) / 2) + e * e * z[1];
      key.push({ transform: `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${(a[0] < z[0] ? -1 : 1) * Math.sin(Math.PI * u) * 9}deg) scale(${0.45 + 0.55 * Math.min(1, u * 2.4)})`, opacity: Math.min(1, u * 7), offset: u });
    }
    world.append(im);
    const run = () => im.animate(key, { duration: CARD_MS, easing: 'linear', fill: 'forwards' }).finished;
    return (typeof im.decode === 'function' ? im.decode().catch(() => {}) : Promise.resolve()).then(run).catch(() => {}).then(() => { later(() => im.remove(), 130); });
  }
  /* 쟁반의 카드 수는 늘 지금 오늘 목록에 있는 봇의 일 수다. 늘면 올린 친구에게서 날아오고(한 번에 셋까지), 줄면 바로 걷힌다 */
  function setCards(total, from, burst = 3) {
    const n = Math.max(0, Math.min(99, total));
    if (n === cards.length) return;
    if (n < cards.length) { cards.length = n; laid = n; trip++; for (const x of world.querySelectorAll('.or-fly')) x.remove(); drawTray(); return; }
    const rest = [...from];
    while (cards.length < n) cards.push(rest.length > 1 ? rest.shift() : rest[0] || cards.at(-1) || 'solio');
    if (!awake() || !seen) { laid = n; drawTray(); return; }
    const mine = trip, first = Math.max(laid, n - burst);
    laid = first;
    drawTray();
    for (let i = first; i < n; i++) later(() => { if (mine !== trip) return; void fly(cards[i], i).then(() => { if (mine === trip && laid < i + 1) { laid = i + 1; drawTray(); } }); }, (i - first) * 260);
  }

  /* ── 시점: 방은 자리를 가득 채운다. 친구를 누르면 그 자리로 다가간다 ── */
  function fit() {
    const w = el.clientWidth || 1, h = el.clientHeight || 1, k = PW / PH;
    V.h = roomHeight(w, h);
    V.w = V.h * k;
    V.x = Math.min(0, (w - V.w) * 0.55);   // 좁으면 양옆의 창과 서랍장부터 접힌다. 오른쪽 끝에는 노야의 팻말이 있다
    V.y = h - V.h;
    ov.style.setProperty('--k', Math.max(0.9, Math.min(1.16, V.h / 822)).toFixed(3));
    ov.classList.toggle('tight', V.w < 1000);
    onLow(lowRoom(w, h, win?.innerWidth || w));
    Object.assign(world.style, { width: `${V.w}px`, height: `${V.h}px` });
  }
  /* 다가간 동안 오른쪽에 뜨는 자세히 판이 가리는 폭. 친구는 남은 자리의 한가운데에 선다 */
  const room = () => Math.max(1, (el.clientWidth || 0) - (near() ? Math.min(aside(), (el.clientWidth || 0) * 0.5) : 0));
  function aim(instant) {
    const b = near(), w = room(), h = el.clientHeight || 1;
    if (!b) { V.s = 1; V.tx = V.x; V.ty = V.y; } else {
      const F = ROOM.friends[PAL[b].c], cx = (F.crop[0] + F.crop[2]) / 2 / PW, cy = (F.top[1] + Math.min(F.label[1], F.foot[1] + 0.05)) / 2;
      V.s = NEAR;
      V.tx = Math.min(0, Math.max(el.clientWidth - V.w * WIDE * V.s, w / 2 - cx * V.w * V.s));
      V.ty = Math.min(0, Math.max(h - V.h * V.s, h * 0.54 - cy * V.h * V.s));
    }
    el.classList.toggle('still', !!instant || still());
    el.classList.toggle('close', !!b);
    farBtn.hidden = !b;
    world.style.transform = `translate(${V.tx}px, ${V.ty}px) scale(${V.s})`;
    blur(b ? PAL[b].c : null);
    tags();
  }
  const at = (x, y) => [V.tx + x * V.w * V.s, V.ty + y * V.h * V.s];

  /* 다가가면 그 친구와 같은 깊이만 또렷하고 앞뒤는 멀어진 만큼 흐려진다. 흐릴 자리는 구울 때 잰 깊이로 만든 그림(near_친구.webp)에 있다. 방 안에 두어 다가가는 동안에도 방과 함께 움직인다. 그래픽 카드가 약한 PC에서 장이 밀리면 흐림만 저절로 꺼진다 */
  const dof = mk('div', 'or-dof');
  world.append(dof);
  let dofOff = false;
  function watch() {
    let n = 0, sum = 0, last = 0;
    const step = t => {
      const d = last ? t - last : 0;
      last = t;
      if (!zoomed || dofOff || d > 400) return;
      sum += d;
      if (++n < 46) { frame(step); return; }
      if (sum / 45 > 40) { dofOff = true; dof.classList.remove('on'); }
    };
    later(() => frame(step), 900);
  }
  function blur(c) {
    const on = !!c && !dofOff, was = dof.classList.contains('on');
    dof.classList.toggle('on', on);
    if (!on) return;
    if (!was) watch();
    world.dataset.lift = LIFT.has(c) ? c : '';   // 물러날 때는 그대로 둔다. 흐림이 걷히는 동안 올라온 친구가 함께 흐려지지 않는다
    dof.style.setProperty('--or-far', `url("${roomSrc(`near_${c}.webp`)}")`);
  }

  /* ── 이름표와 말풍선. 이름표는 바닥에 바로 적힌 글이고, 검은 판은 고른 봇 하나, 흰 판은 말풍선과 쟁반에만 쓴다 ── */
  const SEAT = {}, TAG = {};
  for (const c of CHARS) {
    const seat = mk('div', 'or-seat'), bub = mk('div', 'or-bubble');
    seat.dataset.c = c;
    bub.setAttribute('aria-hidden', 'true');
    // 이름표는 두 줄이다: 이름과 봇, 그 아래에 지금 상태. 폭이 좁아 저마다 제 친구 바로 아래에 선다
    const b = botOf(c), t1 = mk('span', 't1'), t2 = mk('span', 't2'), dot = mk('i', 'or-st'), word = mk('span');
    t1.append(mk('span', 'nk', PAL[b].nick), mk('small', '', BOTS[b].name));
    t2.append(dot, word);
    const p = btn(`bot:${b}`, 'or-plate', x => x.append(t1, t2));
    seat.append(p);
    TAG[b] = { el: p, dot, word };
    ov.append(bub, seat);
    SEAT[c] = { seat, bub };
  }
  const trayN = mk('span', 'of-nm');
  const trayTag = btn('today', 'or-tray', x => { x.append(mk('span', '', T.put), trayN); if (icon) x.append(icon('right')); });
  ov.append(trayTag);
  // 다가간 동안에만 서는 길: 처음 쓰는 분도 자판 없이 방 전체로 돌아온다
  const farBtn = btn('far', 'or-far', x => { if (icon) x.append(icon('back')); x.append(mk('span', '', T.far)); });
  farBtn.hidden = true;
  ov.append(farBtn);

  /* 말풍선은 한 번에 하나. 사장님이 누른 일의 대답이 봇이 스스로 한 일의 소식보다 먼저다 */
  const talk = { b: null, until: 0, user: false };
  const clock = () => (typeof win?.performance?.now === 'function' ? win.performance.now() : Date.now());
  function tell(b, ms = 4800, user = false) {
    if (!user && talk.user && clock() < talk.until) return;
    Object.assign(talk, { b, until: clock() + ms, user });
    later(tags, ms + 20);
  }
  const halfOf = c => (SEAT[c].seat.offsetWidth || 0) / 2 + 4;
  /* 방 위에 얹힌 제목과 보기 단추가 차지한 자리의 오른쪽 끝과 아래 끝. 제목은 글자까지만 잰다 */
  function heading() {
    const s = el.getBoundingClientRect?.();
    let right = 0, bottom = 0;
    for (const n of s ? title() : []) {
      const g = doc.createRange?.();
      g?.selectNodeContents(n);
      const r = g?.getBoundingClientRect?.();
      if (r?.width) { right = Math.max(right, r.right - s.left); bottom = Math.max(bottom, r.bottom - s.top); }
    }
    return right ? { right: right + 12, bottom: bottom + 8 } : null;
  }
  function tags() {
    const w = room(), h = el.clientHeight || 0, b0 = near();
    const live = talk.b && clock() < talk.until ? talk.b : null;
    const says = b0 || live;   // 다가간 동안은 고른 봇만 말한다
    const top = says && !b0 ? heading() : null;
    for (const c of CHARS) {
      const { seat, bub } = SEAT[c], F = ROOM.friends[c];
      const half = halfOf(c), [x, ly] = at(...F.label);
      seat.style.transform = `translate(${Math.max(half, Math.min(w - half, x))}px, ${Math.min(h - (seat.offsetHeight || 0) - (b0 ? 12 : 8), ly)}px) translate(-50%, 0)`;
      const far = !!b0 && PAL[b0].c !== c;
      seat.classList.toggle('dim', far);
      TAG[botOf(c)].el.tabIndex = far ? -1 : 0;
      const on = !!says && PAL[says].c === c, text = on ? rows[says]?.say || '' : '';
      if (on && bub.textContent !== text) bub.textContent = text;
      const bw = (bub.offsetWidth || 0) / 2 + 12, roof = (bub.offsetHeight || 0) + (b0 ? 62 : 14);   // 다가간 동안 왼쪽 위는 「전체 보기」의 자리다
      const [sx, sy] = at(F.left, (F.top[1] + F.foot[1]) / 2), side = c === 'solio' && sx - 4 >= bw * 2;
      bub.classList.toggle('side', side);
      if (side) {   // 솔리오의 머리 위는 모루의 이젤 자리라 왼쪽에서 말한다. 왼쪽이 좁으면 제 눈을 가리지 않게 머리 위로 간다
        bub.style.translate = `${sx - 4 - bw}px ${sy + (bub.offsetHeight || 0) / 2}px`;
      } else {
        const [bx, by] = at(...(F.nap && ACT[c].cur?.dataset.clip === 'sleep' ? F.nap : F.top)), bh = bub.offsetHeight || 0;
        let px = Math.max(bw, Math.min(w - bw, bx)), py = Math.max(px - bw < 150 ? roof : bh + 14, by - 14);
        // 낮거나 넓은 창에서는 키 큰 친구의 머리가 제목 높이까지 올라온다. 말풍선은 제목 오른쪽으로 비키고, 그럴 자리가 없으면 제목 아래로 내려온다
        if (top && py - bh < top.bottom && px - bw + 12 < top.right) {
          const from = Math.min(bx - 28, top.right + 44), beside = from + bw - 12;   // 제목에 이어진 글로 읽히지 않게 꼬리가 닿는 데까지 떼어 놓는다
          if (from >= top.right + 14 && beside <= w - bw) px = beside; else py = top.bottom + bh;
        }
        bub.style.setProperty('--tail', `${bx - px}px`);
        bub.style.translate = `${px}px ${py}px`;
      }
      bub.classList.toggle('on', on && !!text);
    }
    const [tx, ty] = at(...ROOM.tray.label);
    trayTag.style.transform = `translate(${tx}px, ${Math.min(h - (trayTag.offsetHeight || 0) - 2, ty)}px) translate(-50%, 0)`;
    trayTag.classList.toggle('dim', !!b0);
    trayTag.tabIndex = b0 ? -1 : 0;
  }

  /* ── 누르기: 친구를 누르면 고르고 다가간다. 빈 자리를 누르면 물러난다 ── */
  function hitAt(e) {
    const r = world.getBoundingClientRect?.();
    if (!r || !r.width) return null;
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, inn = ([x0, y0, x1, y1]) => x > x0 && x < x1 && y > y0 && y < y1;
    if (!near() && inn(ROOM.tray.hit)) return 'tray';
    const h = ROOM.hit.find(([, box]) => inn(box));
    return h ? botOf(h[0]) : null;
  }
  const onMove = e => {
    const b = hitAt(e), c = b && b !== 'tray' ? PAL[b].c : null;
    world.classList.toggle('can', !!b);
    for (const k of CHARS) SEAT[k].seat.classList.toggle('near', k === c);
  };
  const onLeave = () => { for (const k of CHARS) SEAT[k].seat.classList.remove('near'); };
  const onWorld = e => {
    const b = hitAt(e);
    if (b === 'tray') onTray(); else if (b) onPick(b); else if (onFar) onFar(); else leave();
  };
  const onHide = () => runAll();
  world.addEventListener('pointermove', onMove);
  world.addEventListener('pointerleave', onLeave);
  world.addEventListener('click', onWorld);
  doc.addEventListener('visibilitychange', onHide);
  let ro = null;
  if (typeof win?.ResizeObserver === 'function') { ro = new win.ResizeObserver(() => { if (seen && el.clientWidth) { fit(); aim(true); } runAll(); }); ro.observe(el); }

  function leave() {
    if (!zoomed) return false;
    zoomed = false;
    talk.b = null; talk.user = false;
    aim(false);
    return true;
  }
  return {
    el,
    /* flat: 칸이 좁아 방 전체를 위에 작게 두는 꼴. 이름표와 다가가기를 쓰지 않고, 아래 봇 여섯 줄이 이름표를 대신한다 */
    render(sc, { flat: nowFlat = false } = {}) {
      const first = !seen, wasSel = sel, wasFlat = flat;
      rows = Object.fromEntries(sc.rows.map(r => [r.bot, r]));
      sel = sc.sel;
      flat = nowFlat;
      ov.hidden = flat;
      if (flat) zoomed = false;
      dress();
      for (const b of BOT_ORDER) {
        const r = rows[b], k = TAG[b];
        if (!r) continue;
        k.el.classList.toggle('sel', r.sel);
        if (r.sel) k.el.setAttribute('aria-current', 'true'); else k.el.removeAttribute('aria-current');
        k.dot.className = `or-st${quiet(r.state) ? '' : ` ${r.state}`}`;
        if (k.word.textContent !== r.word) k.word.textContent = r.word;
        k.el.setAttribute('aria-label', `${r.nick} ${r.name}, ${r.word}`);
      }
      const n = sc.listed || 0;
      listed = n;
      if (trayN.textContent !== String(n)) { trayN.textContent = String(n); trayTag.setAttribute('aria-label', `${T.put} ${n}가지, ${T.toList}`); }
      pose(!opening);
      // 여는 장면이 끝나기 전에 들어온 자료(점검 결과를 읽는 동안)는 소식이 아니라 지금 모습이다
      if (!first && !opening) setCards(n, BOT_ORDER.flatMap(b => Array(Math.max(0, Math.min(99, (rows[b]?.n || 0) - (seen[b]?.n || 0)))).fill(PAL[b].c)));
      if (!first) {
        // 봇이 스스로 낸 소식은 한 번에 하나만 말한다. 업무 강도를 바꾼 대답은 그 앞에 선다
        const news = BOT_ORDER.find(b => fresh(b) && !quiet(rows[b].state));
        const lv = BOT_ORDER.find(b => seen[b] && seen[b].lv !== rows[b].lv && b === sel && seen[b].key === keyOf(rows[b]));
        if (lv) { tell(lv, 6000, true); hop(lv); } else if (news && !opening) tell(news);
        if (wasSel !== sel) hop(sel);
      }
      seen = Object.fromEntries(BOT_ORDER.map(b => [b, { key: keyOf(rows[b]), state: rows[b].state, n: rows[b].n, lv: rows[b].lv }]));
      if (first || wasFlat !== flat) { fit(); aim(true); } else if (zoomed && wasSel !== sel) aim(false); else tags();
      if (first) { open(); pass(); runAll(); }
    },
    /* 고른 봇의 자리로 다가간다 */
    near() { if (flat || !seen) return false; zoomed = true; aim(false); return true; },
    far: leave,
    /* 키로 고른 봇이 바뀌면 그 친구가 한마디 한다 */
    say(b) { tell(b, 3600, true); tags(); },
    hit(e) { const b = hitAt(e); return b === 'tray' ? null : b; },
    get zoomed() { return zoomed; },
    /* 보기를 바꾸거나 방을 떠나면 멈춘다. 돌아오면 이어서 돈다 */
    run() { if (seen && el.clientWidth) { fit(); aim(true); } runAll(); },
    /* 계정이 바뀌면 앞 계정의 한마디, 수, 쌓인 카드를 지운다 */
    clear() {
      for (const t of timers) clearTimeout(t);
      timers.clear();
      for (const c of CHARS) { const A = ACT[c]; A.want++; A.cur = null; A.next = null; A.fade = null; A.after = null; letGo(c); A.box.replaceChildren(); SEAT[c].bub.textContent = ''; SEAT[c].bub.classList.remove('on'); }
      for (const b of BOT_ORDER) { TAG[b].word.textContent = ''; TAG[b].el.removeAttribute('aria-label'); TAG[b].el.removeAttribute('aria-current'); TAG[b].el.classList.remove('sel'); }
      for (const x of world.querySelectorAll('.or-fly')) x.remove();
      trayN.textContent = ''; trayTag.removeAttribute('aria-label');
      trayPic.replaceChildren(); delete trayPic.dataset.src;
      cards = []; laid = 0; trip++; listed = 0; opening = false; tinker = null;
      rows = {}; sel = BOT_ORDER[0]; seen = null; zoomed = false;
      Object.assign(talk, { b: null, until: 0, user: false });
      dof.classList.remove('on');
      el.classList.remove('close');
      farBtn.hidden = true;
    },
    dispose() {
      this.clear();
      ro?.disconnect();
      doc.removeEventListener('visibilitychange', onHide);
      el.remove();
    },
  };
}
