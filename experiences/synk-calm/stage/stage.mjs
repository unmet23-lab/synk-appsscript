// 젤리 무대. 까만 바닥에 놓인 말랑한 젤리 하나와 그 위에 앉은 흰 구슬 하나가 전부다.
// - 젤리 한 덩이가 숨 하나다. 가로는 시간, 높이는 숨의 양이고 소리를 모는 함수와 같다(breath.mjs).
// - 구슬은 지금이자 손잡이다. 첫 화면에서는 시작 단추이고, 시작하면 젤리가 옆으로 길어져 구슬 밑을 흐르며,
//   끝 화면에서는 답을 고르는 손잡이가 된다.
// - 재질과 빛은 블렌더에서 구운 그림이고 여기서는 모양만 휜다. 누르면 들어가고, 떼면 출렁이다 멎는다.
// - 첫 화면에서 쉬는 동안에는 고른 장면의 숨 빠르기로 조금 부풀었다 가라앉는다. 1분 반 동안 아무도 만지지 않으면 그리기를 멈춘다.
import { breathPlan } from '../core/index.mjs';
import { createPainter, putRow } from './painter.mjs';
import { COS_E, SHAPE, SUMMIT, WIDTH, outline, rowOf, secondOf, slopeValue, taper } from './shape.mjs';
import { SHEETS, cellOf } from './art.mjs';
import { createSkin, createSpring, STEP } from './springs.mjs';
import { createQuality } from './draw-size.mjs';
import { TAIL, beatOf, loneValue, loopValue, phaseOf, sessionBreath, touchedValue } from './breath.mjs';

const FINGERS = 4;
const DENTS = FINGERS + 1;
const PRESS = { depth: 0.5, radius: 0.92, glow: 0.14 };
const BALL_SIT = 0.7; // 구슬 가운데가 젤리에서 떠 있는 높이(반지름에 대한 비). 나머지는 젤리에 잠긴다
const GRAVITY = 10;
const CONTACT = (2 * Math.PI * 3.1) ** 2;
const CONTACT_DAMP = 2 * 0.3 * 2 * Math.PI * 3.1;
const SAG = GRAVITY / CONTACT;
const HELD = 0.2; // 구슬을 누르고 있으면 젤리 속으로 이만큼 더 들어간다(단위)
const MAX_PIXELS = 5.4e6;
const REST_RISE = 0.022; // 쉬는 젤리가 숨을 다 들이마셨을 때 부푸는 비율
const WELL = { rest: 1.2, puff: 0.55, low: 0.5, high: 3.4 }; // 빛이 차오르는 높이(단위): 쉴 때, 쉬는 숨이 더하는 만큼, 다 내쉬었을 때, 다 들이마셨을 때
const REST_SEC = 90; // 아무도 만지지 않으면 이만큼 뒤에 멈춘다
const FLOOR_GLOW = 0.62; // 바닥에 고인 빛의 세기

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

const heightOf = (h) => ({ ...outline(h, 1, SHAPE.depth, { top: 0, bottom: 0 }) });
/** 젤리의 윤곽을 바닥에 닿은 선에서 잰 것(단위): 골, 봉우리, 바닥에 닿은 앞선(아래쪽이라 음수) */
const LOW = heightOf(SHAPE.base).top;
const PEAK = heightOf(SHAPE.base + SHAPE.amp).top;
const FOOT = heightOf(SHAPE.base).bottom;

const COLUMN = 3.6; // 넓은 화면에서 글이 서는 왼쪽 칸(글의 단위)
const APART = 2.2; // 아주 넓은 화면에서 글과 젤리가 벌어지는 거리의 끝(글의 단위)
const OVER = 10; // 휴대폰에서 젤리는 글과 탭보다 양쪽으로 이만큼 더 넓다(px)
const TALL = 1.2; // 휴대폰은 세로가 남으므로 젤리가 이만큼까지 더 솟는다
const LIFTED = 0.25; // 그러고도 남는 세로에서 아래쪽에 두는 몫
/** 휴대폰에서 젤리 아래에 값과 할 일이 들어갈 높이. u = 1단위의 길이(px) */
const under = (u, H) => Math.max(clamp(H * 0.224, 186, 196), u * 2.56 + 74);
/** 휴대폰의 끝 화면이 위에서 아래까지 쓰는 높이. 위 줄, 제목, 물음, 젤리, 아래 자리 순서이고 키가 작으면 제목이 한 줄이다(views.css) */
const column = (u, H) => clamp(u * 0.96, 60, 104) + 50 + u * ((H < 541 ? 2.25 : 4.6) + PEAK - FOOT) + under(u, H);

/** 화면 크기마다 글과 젤리의 크기, 젤리가 놓일 자리를 정한다. 넓은 화면은 왼쪽에 글, 오른쪽에 젤리이고 휴대폰은 위에 글, 아래에 젤리다.
 * type = 글의 단위(px), ppu와 tall = 젤리 1단위의 가로와 세로 길이(px), notch = 기기의 모서리가 먹는 왼쪽, 오른쪽, 위쪽, 아래쪽 여백(px) */
export function place(view, W, H, notch = [0, 0, 0, 0]) {
  const wide = W >= 861 || (W > H && W >= 560);
  const low = wide && H < 560; // 눕힌 휴대폰과 키가 작은 창
  const edge = wide ? clamp(W * 0.0445, 24, 96) : clamp(W * 0.0615, 20, 48);
  const left = notch[0] + edge;
  const right = notch[1] + edge;
  const inner = W - left - right;
  const hands = { home: SHAPE.ball, session: low ? 0.46 : wide ? 0.5 : 0.68, done: wide ? 0.5 : 0.74 }; // 화면마다 구슬의 반지름(단위)
  let type; // 글의 단위
  let ppu;
  let tall;
  let floor; // 젤리가 바닥에 닿은 앞선
  let from; // 한 덩이의 왼쪽 끝
  if (wide) {
    type = low ? clamp(Math.min(H / 8.6, inner / 13.13), 28, 62) : clamp(Math.min(H / 9, inner / 13.13), 40, 170);
    // 젤리 아래에 값과 할 일이 들어갈 자리를 먼저 뗀다
    floor = low ? H - notch[3] - 108 : Math.min(H * 0.672 + notch[2] * 0.2, H - notch[3] - type * 1.62 - 88);
    // 낮은 화면에서는 숨이 다 찼을 때의 구슬까지 화면 안에 들어오게 한다
    const high = low ? (floor - notch[2] - 8) / (PEAK - FOOT + hands.session * 1.66) : (floor - notch[2] - H * 0.135) / (PEAK - FOOT);
    ppu = Math.max(20, Math.min((inner - COLUMN * type) / WIDTH, high));
    tall = ppu;
    from = Math.min(W - right - WIDTH * ppu, left + (COLUMN + APART) * type);
  } else {
    const free = H - notch[2] - notch[3];
    ppu = clamp((inner + 2 * OVER) / WIDTH, 20, 110);
    while (ppu > 20 && column(ppu, H) > free) ppu -= 0.25;
    type = ppu;
    const spare = Math.max(0, free - column(ppu, H));
    tall = Math.min(TALL * ppu, ppu + spare / (PEAK - FOOT));
    floor = H - notch[3] - under(ppu, H) - (spare - (tall - ppu) * (PEAK - FOOT)) * LIFTED;
    from = (left + W - right - WIDTH * ppu) / 2;
  }
  const y0 = floor + FOOT * tall;
  const x0 = from + SHAPE.left * ppu; // 숨이 솟기 시작하는 자리
  return {
    wide, low, type, ppu, tall, edge, left, right, from, y0, x0, floor, row: low ? 8 : type * 0.42, crest: y0 - PEAK * tall, valley: y0 - LOW * tall,
    nowX: x0 + SHAPE.seat * ppu, ball: hands[view], hands, run: wide ? 0.95 : 0.8, // run = 세션에서 1초의 길이(단위)
  };
}

export function createStage(canvas, { art, reduceMotion = () => false, background, onLayout = null, onFrame = null } = {}) {
  const painter = createPainter(canvas, { art, dents: DENTS, balls: 1, background, onRestore: () => furnish(), onPicture: () => wake() });
  if (!painter) return null;

  // ---------------------------------------------------------------- 자리
  let view = 'home';
  let W = 1;
  let H = 1;
  let dpr = 1; // 화면 1px에 그리는 점의 수
  let full = [1, 1]; // 캔버스의 크기(점)
  const quality = createQuality();
  let notch = [0, 0, 0, 0];
  let frames = 0;
  let destroyed = false;
  let spot = place(view, W, H, notch);

  // ---------------------------------------------------------------- 그림
  let polished = false; // 구슬 그림을 받았는가
  let now = null; // 지금 장면
  let was = null; // 바뀌기 전 장면
  let mode = 'lone'; // lone = 한 덩이(첫 화면), flow = 흐르는 젤리(세션), hill = 비탈(끝 화면)
  painter.open(SHEETS, SHAPE.pixels);
  const ready = () => polished && now !== null && painter.has(`one-${now.id}`);

  /** 그림을 받는다. 구슬과 지금 장면부터, 나머지는 이어서 */
  async function furnish() {
    await Promise.all([polished || painter.pearls().then(() => { polished = true; }), now && painter.load(`one-${now.id}`)]);
    if (destroyed) return;
    wake();
    for (const n of SHEETS) if (!painter.has(n)) painter.load(n, true).catch(() => {}); // 못 받은 것은 그 장면을 고를 때 다시 받는다
  }
  let waiting = 0;
  /** 이 그림들이 다 오면 바꾼다. 그 사이에 다른 것을 고르면 앞의 일은 버린다 */
  function when(names, change) {
    waiting += 1;
    const ticket = waiting;
    if (names.every((n) => painter.has(n))) { change(); return; }
    Promise.all(names.map((n) => painter.load(n))).then(() => { if (!destroyed && ticket === waiting) { change(); wake(); } });
  }

  // ---------------------------------------------------------------- 용수철
  const rise = createSpring(0, { hz: 1.7, zeta: 0.42 }); // 바닥에서 솟은 정도. 화면이 바뀔 때 가라앉았다 다시 솟는다
  const blend = createSpring(1, { hz: 1.9, zeta: 0.34 }); // 모양은 넘쳤다 돌아온다
  const tint = createSpring(1, { hz: 1.15, zeta: 1 }); // 색은 넘치지 않는다
  const long = createSpring(0, { hz: 1.75, zeta: 0.5 }); // 숨 하나의 길이(px)
  const swell = createSpring(0, { hz: 2.1, zeta: 0.16 }); // 온몸이 늘었다 줄었다 한다
  const lean = createSpring(0, { hz: 1.9, zeta: 0.15 }); // 위쪽이 옆으로 쏠린다(단위)
  const light = createSpring(1, { hz: 0.8, zeta: 1 });
  const well = createSpring(WELL.rest, { hz: 0.8, zeta: 1 }); // 밑동의 빛이 차오른 높이(단위)
  const rest = createSpring(0, { hz: 0.45, zeta: 1 }); // 쉬며 숨 쉬는 정도(첫 화면에서만 1)
  const lead = createSpring(0, { hz: 0.75, zeta: 1 }); // 시작할 때 구슬이 숨의 첫머리까지 가는 거리(px)
  const pace = createSpring(1, { hz: 0.8, zeta: 1 }); // 1초의 길이(px)
  const reach = createSpring(1e5, { hz: 0.62, zeta: 1 }); // 시작할 때 오른쪽으로 길어지는 젤리의 끝(px)
  const melt = createSpring(0, { hz: 0.9, zeta: 1 }); // 한 덩이 그림에서 흐르는 그림으로 녹아드는 정도
  const dusk = createSpring(0, { hz: 0.45, zeta: 1 }); // 세션에서는 지금이 가장 밝고 아직 오지 않은 숨은 어둡다
  const skin = createSkin();
  let restAt = 0;
  let restNow = 0;
  let restLeft = 0;
  let queued = null; // 가라앉은 뒤에 바꿀 일
  const fresh = () => frames < 2 || !ready();

  const fit = () => { dpr = painter.size(...full, quality.scale) / W; };
  function resize() {
    const r = canvas.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const before = spot;
    W = r.width;
    H = r.height;
    const css = getComputedStyle(canvas.parentElement);
    notch = [css.paddingLeft, css.paddingRight, css.paddingTop, css.paddingBottom].map((v) => parseFloat(v) || 0);
    const dense = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (W * H)));
    full = [W, H].map((v) => Math.max(1, Math.round(v * dense)));
    fit();
    spot = place(view, W, H, notch);
    if (spot.ppu !== before.ppu || spot.x0 !== before.x0) refit();
    onLayout?.(spot);
    wake();
  }

  /** 고른 장면의 한 덩이에서 1초의 길이(단위) */
  const second = (p) => secondOf(beatOf(p).cycle);

  /** 화면 크기가 바뀌면 재던 길이를 그 자리에서 새 단위로 옮긴다 */
  function refit() {
    if (now) long.jump(beatOf(now).cycle * second(now) * spot.ppu);
    pace.jump(spot.run * spot.ppu);
    lead.jump(0);
    reach.jump(1e5);
    seat(true);
  }

  // ---------------------------------------------------------------- 구슬
  const ball = { x: createSpring(0, { hz: 1.9, zeta: 0.55 }), r: createSpring(1, { hz: 1.7, zeta: 0.5 }), squash: createSpring(0, { hz: 4.2, zeta: 0.24 }), hop: -SAG, v: 0, held: false };
  let ballAt = { x: 0, y: 0, r: 1, sx: 1, sy: 1, puff: 0 }; // puff: 쉬는 숨이 구슬을 들어 올린 높이(px)
  let pinned = null; // 끝 화면에서 손잡이가 있는 자리(px)
  function seat(immediate = false) {
    ball.x.to = pinned ?? spot.nowX;
    ball.r.to = spot.ball;
    if (immediate || fresh() || reduceMotion()) { ball.x.jump(ball.x.to); ball.r.jump(ball.r.to); }
  }

  // ---------------------------------------------------------------- 몸: 세로줄마다 자리와 볼 그림을 적는다
  const clock = { elapsed: 0, total: 1, history: null, round: 0.45, slow: 1 }; // slow = 숨 차례표의 1초가 실제로 흐르는 초
  const { base, depth, cap, frame } = SHAPE;
  const xs = new Float32Array(640);
  const zs = new Float32Array(640); // 구슬이 앉는 높이(단위)
  const tops = new Float32Array(640);
  let count = 0;
  const bodies = [{ from: 0, to: 0, bare: 0, alpha: 1 }];
  const live = { top: 0, bottom: 0 };
  const a = { u: 0, top: 0, bottom: 0, sheet: 0 };
  const b = { u: 0, top: 0, bottom: 0, sheet: 0 };
  const lane = { v: 0, art: '', stageId: '', sec: 0, u: 0, pair: false, w: 0, art2: '', stageId2: '', sec2: 0, u2: 0 };

  /** 그림에서 볼 자리: 구운 몸의 윤곽 안에서 위아래를 맞춘다 */
  function look(out, name, u, h, k) {
    outline(h, k, depth, live);
    out.sheet = painter.sheet(name);
    out.u = u;
    out.top = rowOf(live.top);
    out.bottom = rowOf(live.bottom);
  }

  /** 출렁임과 눌린 자리를 얹은 높이 */
  function pushed(x, h) {
    let z = h * (1 + swell.x + REST_RISE * rest.x * restNow) + skin.at(x / W) * 0.8;
    for (const f of fingers) {
      if (f.id === null || !f.near) continue;
      const q = (x - f.x) / (f.r * spot.ppu);
      if (Math.abs(q) < 3.4) z -= f.depth.x * f.near * (Math.exp(-q * q) - 0.3 * Math.exp(-((Math.abs(q) - 1.55) ** 2) * 1.6));
    }
    const q = (x - ball.x.x) / (ball.r.x * spot.ppu);
    if (Math.abs(q) < 3) z -= 0.12 * ball.r.x * clamp(1 - (ball.hop + SAG) * 2.4, 0, 1.6) * Math.exp(-q * q * 0.8); // 구슬 무게로 조금 꺼진다
    return Math.max(0.02, z);
  }

  function add(x, h, k, mix, glow) {
    const z = k > 0 ? pushed(x, h) : 0;
    const s = k * Math.max(0, rise.x);
    outline(z, s, depth, live);
    xs[count] = x;
    zs[count] = z * s;
    tops[count] = spot.y0 - live.top * spot.tall;
    putRow(painter.rows, count, x, tops[count], spot.y0 - live.bottom * spot.tall, lean.x * spot.ppu * (zs[count] / 3) ** 1.4, a, b, mix, glow);
    count += 1;
  }

  /** 끝에서 안쪽으로 재는 자리들. 끝일수록 촘촘하다 */
  const edgeSteps = (len) => { const out = []; for (let i = 0; i <= 30; i += 1) out.push(cap * (i / 30) ** 1.8); for (let d = cap + 0.07; d < len; d += 0.07) out.push(d); return out.filter((d) => d < len - 0.03); };
  const ENDS = { left: edgeSteps(SHAPE.left), right: edgeSteps(SHAPE.right).reverse(), tip: edgeSteps(cap + 0.04), hill: edgeSteps(cap + 0.2) };
  const BARE = 4;
  const outward = Array.from({ length: BARE }, (_, i) => frame.side * (1 - i / BARE)); // 젤리 밖으로 번진 바닥 빛
  const oneAt = (X, len) => (X + SHAPE.left + frame.side) / (len + SHAPE.left + SHAPE.right + 2 * frame.side);

  function fillLone() {
    const c = SHAPE;
    const { ppu, x0 } = spot;
    const B = beatOf(now);
    const A = was && tint.x < 0.999 ? beatOf(was) : null;
    const kb = second(now);
    const ka = A ? second(was) : kb;
    const lb = B.cycle * kb;
    const la = A ? A.cycle * ka : lb;
    const mix = A ? clamp(tint.x, 0, 1) : 1;
    const m = A ? blend.x : 1;
    const nameA = `one-${(A ? was : now).id}`;
    const nameB = `one-${now.id}`;
    const { left, right } = ENDS;
    const span = long.x;
    /** X = 덩이 안의 자리(단위), len = 숨의 길이. 양 끝에서 오므라드는 정도 */
    const close = (X, len) => Math.min(taper(X + c.left), taper(len + c.right - X));
    const put = (x, Xa, Xb) => {
      const vb = loneValue(B.stageId, Xb / kb, c.soft);
      const va = A ? loneValue(A.stageId, Xa / ka, c.soft) : vb;
      look(b, nameB, oneAt(Xb, lb), base + c.amp * vb, close(Xb, lb));
      if (A) look(a, nameA, oneAt(Xa, la), base + c.amp * va, close(Xa, la)); else Object.assign(a, b);
      add(x, base + c.amp * lerp(va, vb, m), close((x - x0) / ppu, span / ppu), mix, 1);
    };
    for (const d of outward) put(x0 - (c.left + d) * ppu, -c.left - d, -c.left - d);
    for (const d of left) put(x0 + (d - c.left) * ppu, d - c.left, d - c.left);
    const n = clamp(Math.ceil(span / 6), 40, 360);
    for (let i = 0; i <= n; i += 1) put(x0 + (span * i) / n, (la * i) / n, (lb * i) / n);
    for (const d of right) put(x0 + span + (c.right - d) * ppu, la + c.right - d, lb + c.right - d);
    for (let i = BARE - 1; i >= 0; i -= 1) put(x0 + span + (c.right + outward[i]) * ppu, la + c.right + outward[i], lb + c.right + outward[i]);
    Object.assign(bodies[0], { from: 0, to: count, bare: BARE });
  }

  function fillFlow() {
    const c = SHAPE;
    const { ppu } = spot;
    const p = now;
    const beat = beatOf(p);
    const k1 = second(p);
    const l1 = beat.cycle * k1;
    const { history } = clock;
    // 여기서 재는 때는 모두 숨 차례표의 초다. 스스로 쉬는 숨에는 차례표가 없다
    const plan = breathPlan(p.breathProfile, clock.total);
    clock.slow = history ? 1 : plan.stretch;
    const elapsed = clock.elapsed / clock.slow;
    const total = clock.total / clock.slow;
    const zero = spot.nowX + lead.x - elapsed * pace.x; // 숨이 시작된 자리
    const xl = zero - c.left * ppu;
    const xr = Math.min(zero + (total + TAIL) * pace.x + c.right * ppu, reach.x);
    const one = `one-${p.id}`;
    const put = (x) => {
      const dl = (x - xl) / ppu;
      const dr = (xr - x) / ppu;
      const X = x < zero ? (x - zero) / ppu : ((x - zero) / pace.x) * k1; // 구운 한 덩이에서의 자리
      const t = X / k1;
      const k = Math.min(taper(dl), taper(dr));
      let mix = 0;
      let v;
      if (history) {
        const rel = t - elapsed;
        v = t < 0 ? 0 : touchedValue(history, elapsed, rel, clock.round);
        const up = phaseOf(p, v, true);
        look(a, `run-${up.art}`, up.u, base + c.amp * loopValue(up.stageId, up.sec, c.soft), 1);
        if (dl < 1.7) { look(b, one, oneAt(X, l1), base, taper(dl)); mix = 1 - smooth(1, 1.7, dl); } else {
          const slope = touchedValue(history, elapsed, rel + 0.12, clock.round) - touchedValue(history, elapsed, rel - 0.12, clock.round);
          const down = phaseOf(p, v, false);
          look(b, `run-${down.art}`, down.u, base + c.amp * loopValue(down.stageId, down.sec, c.soft), 1);
          mix = smooth(0.03, -0.03, slope);
        }
      } else {
        sessionBreath(p, t, plan.stages, total, c.soft, lane);
        v = lane.v;
        look(a, `run-${lane.art}`, lane.u, base + c.amp * loopValue(lane.stageId, lane.sec, c.soft), 1);
        const near = smooth(2.5, 1.2, dr) * lerp(1, 0.55, v * smooth(-0.1, 0.6, dr)); // 오른쪽 끝에 얼마나 가까운가. 높이 솟은 끝은 덜 짙게
        const far = Math.max(1 - smooth(0.3, 0.55, t / beat.cycle), melt.x * smooth(beat.cycle, beat.cycle - 1.6, t)); // 왼쪽 끝과 첫 화면의 한 덩이
        if (lane.pair) { look(b, `run-${lane.art2}`, lane.u2, base + c.amp * loopValue(lane.stageId2, lane.sec2, c.soft), 1); mix = lane.w; } else if (near + far > 0) {
          const X1 = ((l1 + c.right - dr) * near + X * far) / (near + far);
          look(b, one, oneAt(X1, l1), base + c.amp * loneValue(beat.stageId, X1 / k1, c.soft), k);
          mix = Math.min(1, near + far);
        } else Object.assign(b, a);
      }
      add(x, base + c.amp * v, k, mix, 1);
    };
    const [from, to] = [-24, W + 24];
    let bareL = 0;
    let bareR = 0;
    let at = Math.max(from, xl);
    if (xl > from - frame.side * ppu) { for (const d of outward) put(xl - d * ppu); bareL = BARE; }
    if (xl > from - cap * ppu) { for (const d of ENDS.tip) put(xl + d * ppu); at = xl + cap * ppu; }
    const stop = xr < to + cap * ppu ? xr - cap * ppu : to;
    const n = Math.max(1, Math.ceil((stop - at) / Math.max(6, W / 420)));
    if (stop > at) for (let i = bareL || at > from ? 1 : 0; i < n + (xr < to + cap * ppu ? 0 : 1); i += 1) put(at + ((stop - at) * i) / n);
    if (xr < to + cap * ppu) {
      for (const d of [...ENDS.tip].reverse()) put(xr - d * ppu);
      for (let i = BARE - 1; i >= 0; i -= 1) put(xr + outward[i] * ppu);
      bareR = BARE;
    }
    Object.assign(bodies[0], { from: 0, to: count, bare: 0, bareL, bareR });
  }

  const hillSpan = () => ({ from: spot.from + SHAPE.slope.from * spot.ppu, to: spot.from + SUMMIT * spot.ppu });
  function fillHill() {
    const { ppu, from } = spot;
    const name = `hill-${now.id}`;
    const put = (X, k) => {
      const h = base + SHAPE.amp * slopeValue(X);
      look(b, name, (X + frame.side) / (WIDTH + 2 * frame.side), h, k);
      Object.assign(a, b);
      add(from + X * ppu, h, k, 1, 1);
    };
    const { hill } = ENDS;
    const inner = hill[hill.length - 1];
    for (const d of outward) put(-d, 0);
    for (const d of hill) put(d, taper(d));
    const n = clamp(Math.ceil(((WIDTH - 2 * inner) * ppu) / 7), 24, 300);
    for (let i = 1; i < n; i += 1) put(inner + ((WIDTH - 2 * inner) * i) / n, 1);
    for (let i = hill.length - 1; i >= 0; i -= 1) put(WIDTH - hill[i], taper(hill[i]));
    for (let i = BARE - 1; i >= 0; i -= 1) put(WIDTH + outward[i], 0);
    Object.assign(bodies[0], { from: 0, to: count, bare: BARE });
  }

  function fill() {
    count = 0;
    bodies[0].bareL = bodies[0].bareR = undefined;
    if (mode === 'flow') fillFlow(); else if (mode === 'hill') fillHill(); else fillLone();
  }

  function between(list, x, outside) {
    if (count < 2 || x < xs[0] || x > xs[count - 1]) return outside;
    let lo = 0;
    let hi = count - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
    return lerp(list[lo], list[hi], clamp((x - xs[lo]) / Math.max(1e-4, xs[hi] - xs[lo]), 0, 1));
  }
  const heightAt = (x) => between(zs, x, 0);
  const topAt = (x) => between(tops, x, spot.y0);

  // ---------------------------------------------------------------- 누름
  const fingers = Array.from({ length: FINGERS }, () => ({ id: null, held: false, x: 0, y: 0, near: 0, depth: createSpring(0, { hz: 3.1, zeta: 0.24 }), glow: createSpring(0, { hz: 2.2, zeta: 1 }), r: PRESS.radius }));
  const hover = { on: false, x: createSpring(0, { hz: 1.6, zeta: 1 }), y: createSpring(0, { hz: 1.6, zeta: 1 }), depth: createSpring(0, { hz: 2.1, zeta: 0.42 }) };

  /** 화면 한 점이 젤리에 닿는 깊이: 윤곽에서 내려간 거리(단위). 음수면 몸 밖 */
  function inside(x, y) {
    if (heightAt(x) < 0.05) return -1;
    if (y > spot.floor + 6) return -1;
    return (y - topAt(x)) / spot.ppu;
  }
  const fall = (d, width) => Math.exp(-((Math.max(0, d) / width) ** 2));
  const nearness = (d) => fall(d, 0.9); // 윤곽에 가까이 누를수록 윤곽이 크게 꺼진다
  /** 끌던 손가락이 몸에 닿아 있는 정도. 몸 밖으로 나가면 나간 만큼 눌림이 풀린다 */
  const grip = (x, y) => (heightAt(x) < 0.05 ? 0 : fall(Math.max(topAt(x) - y, y - spot.floor) / spot.ppu, 0.5));

  /** 첫 화면이면 쉬는 숨을 켠다(만질 때마다 1분 반을 다시 센다) */
  function stir({ again = false } = {}) {
    const on = view === 'home' && !reduceMotion();
    if (again) { restAt = 0; restNow = 0; }
    restLeft = REST_SEC;
    rest.to = on ? 1 : 0;
    if (!on && reduceMotion()) rest.jump(0);
  }
  function kick(x, amount, width = 0.055) { if (!reduceMotion()) skin.kick(clamp(x / W, 0, 1), width, amount); }
  function wobble(up, side = 0) { if (!reduceMotion()) { swell.v += up; lean.v += side; } }

  // ---------------------------------------------------------------- 시간
  let raf = 0;
  let last = 0;
  let carry = 0;
  let flowing = false;
  let drawnAt = 0;
  const body = [rise, blend, tint, swell, lean, light, well, melt, dusk, ball.squash, ball.r, hover.depth];
  const far = [long, lead, pace, ball.x]; // px로 재는 것

  function advance(dt) {
    for (const s of body) s.step(dt);
    for (const s of far) s.step(dt);
    if (reach.x < 9e4) { reach.step(dt); if (reach.x > W + spot.ppu * 1.6) reach.jump(1e5); }
    hover.x.step(dt); hover.y.step(dt); rest.step(dt);
    if (queued && rise.x < 0.045) {
      const change = queued;
      queued = null;
      change();
      rise.hz = 1.7; rise.zeta = 0.42; rise.to = 1;
    }
    if (rest.x > 1e-3) {
      restAt += dt;
      restLeft -= dt;
      if (restLeft < 0) rest.to = 0;
      if (now && mode === 'lone') restNow = loopValue(beatOf(now).stageId, restAt, SHAPE.soft); else restNow *= 1 - dt * 3;
    }
    if (reduceMotion()) { swell.jump(0); lean.jump(0); skin.still(); } else if (skin.energy > 1e-7) skin.step(dt);

    // 구슬: 떠 있으면 떨어지고, 닿으면 젤리가 받쳐 되튕긴다
    const pull = (ball.hop > 0 ? -GRAVITY : -GRAVITY + CONTACT * -ball.hop - CONTACT_DAMP * ball.v) - (ball.held ? CONTACT * HELD : 0);
    const before = ball.hop;
    ball.v += pull * dt;
    ball.hop += ball.v * dt;
    if (before > 0 && ball.hop <= 0 && ball.v < -0.6) { // 내려앉는 순간
      kick(ballAt.x, ball.v * 0.3, 0.05);
      wobble(ball.v * 0.05, 0);
      ball.squash.v += -ball.v * 0.62;
    }
    for (const f of fingers) {
      f.depth.step(dt);
      f.glow.step(dt);
      if (f.held || f.id === null) continue;
      if (flowing) f.x -= (pace.x / clock.slow) * dt; // 뗀 자국은 젤리와 함께 흘러간다
      if (f.depth.resting(2e-3) && f.glow.resting(2e-3)) { f.id = null; f.depth.jump(0); f.glow.jump(0); }
    }
  }

  /** 눌리거나 출렁이거나 자리를 옮기는 중. 세션의 숨을 따라 천천히 바뀌는 밝기는 셈하지 않는다 */
  function lively() {
    if (queued || reach.x < 9e4) return true;
    if (far.some((s) => !s.resting(0.05))) return true;
    if (body.some((s) => !(flowing && (s === light || s === well || s === dusk)) && !s.resting(8e-4))) return true;
    if (hover.depth.x > 0.004 && (!hover.x.resting(0.2) || !hover.y.resting(0.2))) return true;
    if (skin.energy > 2e-5) return true;
    if (Math.abs(ball.v) > 4e-3 || Math.abs(ball.hop + SAG) > 2e-3) return true;
    return fingers.some((f) => f.id !== null && !(f.held && f.depth.resting(1e-3) && f.glow.resting(1e-3)));
  }

  /** 구슬 가운데가 지나는 높이(가로 단위로 잰다). 겉면을 굴러간 자취를 따르므로 비탈이나 좁은 골에서도 평평한 자리와 같은 만큼만 잠긴다 */
  let touchX = 0; // 구슬이 젤리에 닿은 자리(px)
  function roll(x, radius) {
    let top = -Infinity;
    for (let k = -8; k <= 8; k += 1) {
      const dx = (radius * k) / 8;
      const z = (heightAt(x + dx * spot.ppu) * spot.tall) / spot.ppu + Math.sqrt(Math.max(0, radius * radius - dx * dx));
      if (z > top) { top = z; touchX = x + dx * spot.ppu; }
    }
    return top;
  }

  const dent = new Float32Array(DENTS * 4);
  const glow = new Float32Array(DENTS);

  function draw() {
    if (!ready()) return;
    fill();
    const { ppu } = spot;
    const r = Math.max(0.1, ball.r.x);
    const br = r * ppu;
    const q = clamp(ball.squash.x, -0.2, 0.2);
    const h = roll(ball.x.x, r * BALL_SIT);
    const swollen = REST_RISE * rest.x * restNow;
    const puff = heightAt(touchX) * (swollen / (1 + swell.x + swollen)) * COS_E * spot.tall;
    ballAt = { x: ball.x.x + lean.x * ppu * (heightAt(ball.x.x) / 3) ** 1.4, y: spot.y0 - (h + ball.hop + SAG) * COS_E * ppu + q * br * 0.5, r: br, sx: 1 + q * 0.55, sy: 1 - q * 0.75, puff };
    fingers.forEach((f, i) => {
      const quiet = f.id === null;
      if (quiet && i === FINGERS - 1 && hover.depth.x > 0.002) { dent.set([hover.x.x, hover.y.x, 1.1 * ppu, hover.depth.x], i * 4); glow[i] = hover.depth.x * 0.5; return; }
      dent.set(quiet ? [0, 0, 1, 0] : [f.x, f.y, f.r * ppu, f.depth.x], i * 4);
      glow[i] = quiet ? 0 : f.glow.x;
    });
    dent.set([ballAt.x, ballAt.y, br * 2.4, 0], FINGERS * 4); // 구슬 밑은 숨이 찰수록 조금 밝다
    glow[FINGERS] = Math.max(0, light.x - 1) * 0.9 + 0.05 * rest.x * restNow;
    painter.draw({
      dpr, count, bodies, floor: [spot.y0 - frame.floorTop * spot.tall, spot.y0 - frame.floorBottom * spot.tall],
      light: light.x * (1 + 0.035 * rest.x * restNow), glowOn: FLOOR_GLOW * clamp(rise.x, 0, 1.1), dusk: [spot.nowX + ppu, Math.max(W, spot.nowX + ppu * 6), dusk.x], well: [spot.floor, spot.tall, well.x + WELL.puff * rest.x * restNow, 1],
      dent, glow, beads: [{ ...ballAt, seen: 1, touch: clamp(1 - (ball.hop + SAG) * 3.2, 0, 1) * clamp(rise.x * 1.5 - 0.4, 0, 1) }],
      cell: [cellOf((was || now).id), cellOf(now.id), was ? clamp(tint.x, 0, 1) : 1], seed: frames % 61,
    });
    frames += 1;
    onFrame?.();
  }

  function loop(time) {
    raf = 0;
    if (destroyed) return;
    if (!ready()) { last = 0; return; } // 그림이 오면 다시 깨운다
    const gap = last && time >= last ? time - last : 16;
    last = time;
    if (frames > 20 && quality.tell(gap)) fit();
    carry = Math.min(carry + Math.min(gap, 100) / 1000, 0.1);
    while (carry >= STEP) { advance(STEP); carry -= STEP; }
    const active = lively();
    const calm = rest.x > 2e-3 || rest.to > 0; // 첫 화면에서 숨만 쉬는 동안
    // 손길에는 화면이 되는 만큼 빠르게 답하고, 흐르기만 할 때는 1초에 60장, 숨만 쉴 때는 30장 안팎으로 그려 기기를 덥히지 않는다
    const wait = active ? 0 : flowing ? 13 : calm ? 30 : 0;
    if (time - drawnAt >= wait || time < drawnAt) { draw(); drawnAt = time; }
    if (active || flowing || calm) { if (!raf) raf = requestAnimationFrame(loop); } else last = 0;
  }
  function wake() { if (!raf && !destroyed) raf = requestAnimationFrame(loop); }

  /** 젤리가 바닥으로 가라앉은 사이에 모양을 바꾸고 다시 솟는다 */
  function dip(change, immediate) {
    if (immediate || fresh() || reduceMotion()) { queued = null; change(); if (!fresh() || immediate) rise.jump(1); rise.to = 1; return; }
    queued = change;
    rise.hz = 2.7; rise.zeta = 1; rise.to = 0;
  }
  const settleTint = () => { was = null; blend.jump(1); tint.jump(1); };

  // ---------------------------------------------------------------- 밖에서 부르는 것
  // 캔버스의 크기가 바뀌면 그 자리에서 다시 그린다. 다음 장까지 기다리면 창을 끄는 동안 깜빡인다
  const observer = new ResizeObserver(() => { resize(); if (frames) draw(); });
  observer.observe(canvas);

  const api = {
    get spot() { return spot; },
    get size() { return { w: W, h: H }; },
    get bead() { return ballAt; },
    /** 첫 화면에서 다 자리 잡았을 때의 구슬(px) */
    get seat() { return { x: spot.nowX, y: spot.y0 - (base * spot.tall + BALL_SIT * spot.ball * spot.ppu) * COS_E, r: spot.ball * spot.ppu }; },
    /** 끝 화면에서 구슬이 오가는 자리(px) */
    get hill() { return hillSpan(); },
    /** 그 장면의 한 덩이에서 1초의 길이(px) */
    secondOf: (p) => second(p) * spot.ppu,
    get frames() { return frames; },
    /** 지금 그려진 장면과 모양 */
    get scene() { return { id: now?.id, mode }; },
    get resolution() { return dpr; },
    wake,
    resize,
    /** 지금 그 세로줄의 윤곽이 보이는 화면 y */
    surfaceY: topAt,
    /** 끝 화면 비탈이 다 자리 잡은 뒤의 윤곽(글을 미리 놓는다) */
    hillY: (k) => spot.y0 - outline(base + SHAPE.amp * slopeValue(lerp(SHAPE.slope.from, SUMMIT, k)), 1, depth, live).top * spot.tall,

    setView(next, { immediate = false } = {}) {
      view = next;
      spot = place(view, W, H, notch);
      ball.held = false;
      if (next !== 'done') pinned = null;
      seat(immediate);
      stir();
      wake();
    },

    showScene(p, { immediate = false } = {}) {
      if (mode === 'lone' && now?.id === p.id && !queued) { waiting += 1; flowing = false; light.to = 1; well.to = WELL.rest; wake(); return; } // 앞에서 고른 장면이나 세션의 그림이 뒤늦게 와도 덮지 못하게 차례를 버린다
      const first = !now;
      if (first) now = p;
      when([`one-${p.id}`], () => {
        flowing = false;
        const span = beatOf(p).cycle * second(p) * spot.ppu;
        if (mode !== 'lone' || first || immediate || fresh()) {
          dip(() => { mode = 'lone'; now = p; settleTint(); long.jump(span); dusk.jump(0); light.to = 1; well.to = WELL.rest; stir({ again: true }); seat(); }, immediate || first);
          return;
        }
        light.to = 1; well.to = WELL.rest; // 세션의 그림이 오기 전에 되돌아왔으면 숨만큼 올려 둔 빛이 남아 있다
        if (now.id === p.id) return;
        was = now;
        now = p;
        blend.jump(0); blend.to = 1; blend.zeta = reduceMotion() ? 1 : 0.34;
        tint.jump(0); tint.to = 1;
        long.to = span;
        if (reduceMotion()) long.jump(span);
        wobble(0.55, 0.5 * Math.sign(long.to - long.x || 1));
        api.hop(2.5); // 바뀌는 젤리에 구슬이 가볍게 튄다
        stir({ again: true });
      });
      if (first) furnish();
      wake();
    },

    startSession(p, { immediate = false } = {}) {
      const carryOn = mode === 'lone' && now?.id === p.id && !queued && !immediate && !fresh(); // 첫 화면에서 보던 숨이 그대로 흐르기 시작한다
      const names = [`one-${p.id}`, ...(p.id === 'reset' ? ['run-reset-a', 'run-reset-b'] : [`run-${p.id}`])];
      if (!now) { now = p; furnish(); }
      when(names, () => {
        if (carryOn) {
          settleTint();
          mode = 'flow';
          lead.jump(-SHAPE.seat * spot.ppu); lead.to = 0;
          pace.jump(second(p) * spot.ppu); pace.to = spot.run * spot.ppu;
          reach.jump(spot.x0 + long.x + SHAPE.right * spot.ppu); reach.to = W + spot.ppu * 3;
          melt.jump(1); melt.to = 0;
          dusk.to = 1;
          if (reduceMotion()) { for (const s of [lead, pace, melt, dusk]) s.jump(s.to); reach.jump(1e5); }
          wobble(0.3, 0.75);
          api.hop(2.6); // 구슬이 튀어 오르며 젤리가 길어지고 숨이 흐르기 시작한다
        } else {
          dip(() => {
            mode = 'flow'; now = p; settleTint();
            lead.jump(0); pace.jump(spot.run * spot.ppu); melt.jump(0); dusk.jump(1); reach.jump(1e5);
            seat();
          }, immediate);
        }
      });
      seat(immediate);
      wake();
    },

    updateSession({ elapsedSec, durationSec, running, breath, gain = 1, history = null }) {
      if (flowing !== running && mode === 'flow') wobble(0, running ? -0.35 : 0.8); // 멈추면 앞으로 쏠렸다 돌아온다
      clock.elapsed = elapsedSec;
      clock.total = durationSec;
      clock.history = history;
      clock.round = clamp(22 / Math.max(1, pace.x), 0.3, 0.9); // 둥글리는 폭(초). 1초가 좁게 그려지는 화면일수록 넓게
      flowing = running;
      if (history) for (const f of fingers) if (f.held) f.glow.to = PRESS.glow * (0.4 + 1.2 * breath); // 누르고 들이마시는 만큼 손끝이 밝아진다
      light.to = 0.66 + 0.3 * gain + 0.12 * breath * gain;
      well.to = lerp(WELL.low, WELL.high, breath * gain);
      wake();
    },

    /** 끝 화면의 비탈. 구슬이 손잡이가 된다 */
    showSlope(p, { immediate = false } = {}) {
      flowing = false;
      if (mode === 'hill' && now?.id === p.id && !queued) { waiting += 1; wake(); return; }
      if (!now) { now = p; furnish(); }
      when([`hill-${p.id}`], () => dip(() => { mode = 'hill'; now = p; settleTint(); dusk.jump(0); seat(); }, immediate));
      wake();
    },
    pinBead(x, { immediate = false } = {}) { pinned = x; seat(immediate); wake(); },
    /** 끝 화면에서 고른 답만큼 밝아진다. k = 0(묵직함)..1(맑음) */
    setLight(k) { light.to = 0.84 + 0.26 * k; well.to = lerp(WELL.low + 0.3, WELL.high, k); wake(); },

    overBead: (x, y) => ready() && (x - ballAt.x) ** 2 + (y - ballAt.y) ** 2 < (ballAt.r * 1.3) ** 2,
    /** 누른 자리가 들어간다. 몸 밖이면 false */
    press(id, x, y, { depth: deep = PRESS.depth, radius = PRESS.radius, glow: lit = PRESS.glow } = {}) {
      if (!ready()) return false;
      const d = inside(x, y);
      if (d < -0.12) return false;
      const f = fingers.find((k) => k.id === id) || fingers.find((k) => k.id === null) || fingers.find((k) => !k.held) || fingers[0];
      if (f.id !== id) { f.depth.jump(Math.max(0, f.depth.x) * 0.3); f.glow.jump(0); }
      Object.assign(f, { id, held: true, x, y, r: radius * (spot.wide ? 1 : 1.15), near: nearness(d), deep, lit });
      f.depth.hz = 4.2; f.depth.zeta = reduceMotion() ? 1 : 0.5; f.depth.to = deep;
      f.glow.to = lit;
      stir();
      kick(x, -2 * deep * (0.25 + 0.75 * f.near), 0.07);
      wobble(-0.35 * deep, 0);
      wake();
      return true;
    },
    drag(id, x, y) {
      const f = fingers.find((k) => k.id === id && k.held);
      if (!f) return;
      const dx = x - f.x;
      const k = grip(x, y);
      f.x = x; f.y = y; f.near = nearness((y - topAt(x)) / spot.ppu);
      f.depth.to = f.deep * k; f.glow.to = f.lit * k;
      if (Math.abs(dx) > 1) { kick(x, -0.02 * k * Math.min(40, Math.abs(dx)), 0.05); wobble(0, k * clamp(dx / spot.ppu, -0.3, 0.3)); }
      wake();
    },
    release(id) {
      const f = fingers.find((k) => k.id === id && k.held);
      if (!f) return;
      const touching = f.depth.to > 0.1 * f.deep;
      f.held = false;
      f.depth.hz = 2.9; f.depth.zeta = reduceMotion() ? 1 : 0.15; f.depth.to = 0;
      f.glow.to = 0;
      kick(f.x, 4.6 * f.depth.x * (0.3 + 0.7 * f.near), 0.07);
      wobble(1.0 * f.depth.x, 0);
      const gap = Math.abs(f.x - ballAt.x) / spot.ppu;
      if (touching && gap < 2.4 && f.near > 0.2) api.hop(2.1 * (1 - gap / 2.4)); // 구슬 곁을 누르면 구슬도 튄다
      wake();
    },
    /** 구슬을 누르고 있는 동안 젤리 속으로 밀어 넣는다. 놓으면 젤리가 튕겨 올린다 */
    hold(on) {
      if (ball.held === on || (on && reduceMotion())) return;
      ball.held = on;
      ball.squash.v += on ? 1.6 : -1.2;
      kick(ballAt.x, on ? -1.1 : 1.3, 0.09);
      wobble(on ? -0.16 : 0.3, 0);
      stir();
      wake();
    },
    /** 구슬이 한 번 튄다 */
    hop(speed = 3.6) {
      if (reduceMotion() || ball.hop > 0.06) return;
      ball.v = Math.max(ball.v, speed);
      if (ball.hop > -0.06) ball.hop = Math.max(ball.hop, 1e-3); // 깊이 눌려 있으면 젤리가 밀어 올리게 둔다
      ball.squash.v -= speed * 0.4;
      kick(ballAt.x, speed * 0.34, 0.05);
      wake();
    },
    hover(x, y) {
      if (x === null) { hover.depth.to = 0; hover.on = false; wake(); return; }
      if (!now) return;
      if (!hover.on) { hover.x.jump(x); hover.y.jump(y); hover.on = true; }
      hover.x.to = x; hover.y.to = y;
      hover.depth.to = inside(x, y) > 0 && !reduceMotion() ? 0.12 : 0; // 커서가 지나는 자리가 살짝 눌린다
      stir();
      wake();
    },
    /** 시험용: 흐르는 시간 없이 지금 값으로 한 장만 그린다 */
    settle() {
      if (queued) { const change = queued; queued = null; change(); rise.to = 1; }
      for (const s of [...body, ...far]) s.jump(s.to);
      reach.jump(1e5);
      ball.hop = -SAG; ball.v = 0; skin.still(); draw();
    },
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
      painter.destroy();
    },
  };
  resize();
  return api;
}
