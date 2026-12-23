// 시트에 놓이는 작은 젤리 둘. 무대와 같은 붓으로 그려 재질이 같다.
// - 막대(createBars): 소리 하나가 젤리 막대 하나다. 흰 구슬을 옆으로 끌면 젤리가 그만큼 늘어나고 소리가 커진다.
// - 이레(createWeek): 젤리 한 덩이의 높낮이가 하루하루의 회복 시간이다.
import { createPainter, putRow } from './painter.mjs';
import { COS_E, SHAPE, outline, rowOf, secondOf, taper } from './shape.mjs';
import { cellOf } from './art.mjs';
import { createSkin, createSpring, STEP } from './springs.mjs';
import { loneValue, loopValue, phaseOf, beatOf } from './breath.mjs';

const { bar, frame, base, cap, depth } = SHAPE;
const FLOOR_GLOW = 0.38;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;

/** 판 하나를 맡는 틀: 크기 맞추기, 그림 받기, 움직이는 동안만 그리기 */
function createPlate(canvas, { art, balls, onFrame, layout, step, busy, draw }) {
  const painter = createPainter(canvas, { art, dents: 1, balls, onRestore: () => furnish(), onPicture: () => plate.wake() });
  if (!painter) return null;
  let wanted = [];
  let ready = false;
  let destroyed = false;
  let raf = 0;
  let last = 0;
  let carry = 0;
  const plate = {
    painter, W: 1, H: 1, dpr: 1, ppu: 1, frames: 0, background: [10, 10, 10],
    wake() { if (!raf && !destroyed) raf = requestAnimationFrame(loop); },
    async use(names, width) { wanted = names; painter.open(names, width); await furnish(); },
    paint() { if (ready && plate.W > 1) { draw(plate); plate.frames += 1; onFrame?.(); } },
    destroy() { destroyed = true; if (raf) cancelAnimationFrame(raf); observer.disconnect(); painter.destroy(); },
    resize() {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w < 2 || h < 2) return;
      const k = Math.min(2, window.devicePixelRatio || 1);
      Object.assign(plate, { W: w, H: h, dpr: painter.size(Math.round(w * k), Math.round(h * k)) / w });
      const sheet = canvas.closest('.sheet');
      const rgb = sheet && getComputedStyle(sheet).backgroundColor.match(/[\d.]+/g);
      if (rgb) plate.background = rgb.slice(0, 3).map(Number); // 넓은 화면과 휴대폰의 시트 색이 다르다
      layout(plate);
      onFrame?.(); // 그림이 오기 전에도 글은 제자리에 선다
      plate.wake();
    },
  };
  async function furnish() {
    ready = false;
    await Promise.all([painter.pearls(), ...wanted.map((n) => painter.load(n))]);
    if (destroyed) return;
    ready = true;
    plate.wake();
  }
  function loop(now) {
    raf = 0;
    if (destroyed || !ready) return;
    carry = Math.min(0.1, carry + (last && now >= last ? Math.min(100, now - last) : 16) / 1000);
    last = now;
    while (carry >= STEP) { step(STEP); carry -= STEP; }
    plate.paint();
    if (busy()) plate.wake(); else last = 0;
  }
  const observer = new ResizeObserver(() => { plate.resize(); plate.paint(); }); // 다음 장까지 기다리면 한순간 빈다
  observer.observe(canvas);
  return plate;
}

const live = { top: 0, bottom: 0 };
const NONE = { u: 0, top: 0, bottom: 0, sheet: 0 };
const BARE = 4;
const outwards = (side) => Array.from({ length: BARE }, (_, i) => side * (1 - i / BARE));
const edges = (len, n = 12) => Array.from({ length: n + 1 }, (_, i) => len * (i / n) ** 2);

/** 소리의 크기를 고르는 젤리 막대들. lanes = 막대마다 바닥선의 자리(px)를 돌려주는 함수 */
export function createBars(canvas, { count, art, reduceMotion = () => false, onFrame = null }) {
  const names = Object.keys(SHAPE.scenes).map((s) => `bar-${s}`);
  const BALL = 0.66;
  const BELOW = 18; // 마지막 막대 아래로 번지는 빛의 자리(px)
  const LEAST = 1.5; // 소리를 껐을 때의 젤리(단위)
  const SEAT = 0.62; // 구슬은 오른쪽 끝에서 이만큼 안쪽에 앉는다
  const bars = Array.from({ length: count }, () => ({
    v: createSpring(0, { hz: 2.6, zeta: 0.36 }), fat: createSpring(0, { hz: 3.4, zeta: 0.2 }), sink: createSpring(0, { hz: 4, zeta: 0.32 }), squash: createSpring(0, { hz: 4.4, zeta: 0.26 }), held: false, y: 0, x: 0, ballY: 0,
  }));
  const tint = createSpring(1, { hz: 0.95, zeta: 1 });
  let sceneA = 'recover';
  let sceneB = 'recover';
  let from = 0; // 젤리가 시작하는 자리와 가장 길 때의 길이(px)
  let room = 1;
  const steps = edges(bar.cap);
  const rim = outwards(bar.side);

  const plate = createPlate(canvas, {
    art, balls: count, onFrame,
    layout(p) {
      const lane = (p.H - BELOW) / count;
      p.ppu = clamp(lane / 2.65, 14, 22);
      from = 14; // 바닥에 번지는 빛의 자리
      room = p.W - from - 6 - LEAST * p.ppu;
      bars.forEach((b, i) => { b.y = lane * (i + 1) - 0.5 * p.ppu; });
    },
    step(dt) { tint.step(dt); for (const b of bars) for (const s of [b.v, b.fat, b.sink, b.squash]) s.step(dt); },
    busy: () => !tint.resting() || bars.some((b) => !b.v.resting(3e-4) || !b.fat.resting() || !b.sink.resting() || !b.squash.resting()),
    draw(p) {
      const { painter, ppu } = p;
      const a = { ...NONE };
      const b = { ...NONE };
      const mix = clamp(tint.x, 0, 1);
      const bodies = [];
      const beads = [];
      let n = 0;
      const span = bar.length + 2 * bar.side;
      for (const it of bars) {
        const start = n;
        const len = Math.max(LEAST, LEAST + (room / ppu) * it.v.x); // 단위
        const tall = bar.height * (1 + it.fat.x);
        const put = (x, X, k, sunk) => {
          outline(bar.height, k, bar.depth, live);
          a.sheet = painter.sheet(`bar-${sceneA}`); b.sheet = painter.sheet(`bar-${sceneB}`);
          a.u = b.u = (X + bar.side) / span; a.top = b.top = rowOf(live.top); a.bottom = b.bottom = rowOf(live.bottom);
          outline(Math.max(0.05, tall - sunk), k, bar.depth, live);
          putRow(painter.rows, n, from + x * ppu, it.y - live.top * ppu, it.y - live.bottom * ppu, 0, a, b, mix, 1);
          n += 1;
        };
        const seat = len - SEAT;
        const press = (x) => (0.1 + 0.3 * it.sink.x) * Math.exp(-(((x - seat) / 0.62) ** 2)); // 구슬이 앉은 자리는 조금 꺼진다
        const half = Math.min(bar.cap, len / 2);
        for (const d of rim) put(-d, -d, 0, 0);
        for (const d of steps) { const x = (d / bar.cap) * half; put(x, d, taper(d, bar.cap, bar.capRound), press(x)); }
        const inner = len - 2 * half;
        const m = Math.max(1, Math.min(40, Math.round((inner * ppu) / 7)));
        for (let i = 1; i < m; i += 1) { const x = half + (inner * i) / m; put(x, bar.cap + ((bar.length - 2 * bar.cap) * i) / m, 1, press(x)); }
        for (let i = steps.length - 1; i >= 0; i -= 1) { const x = len - (steps[i] / bar.cap) * half; put(x, bar.length - steps[i], taper(steps[i], bar.cap, bar.capRound), press(x)); }
        for (let i = BARE - 1; i >= 0; i -= 1) put(len + rim[i], bar.length + rim[i], 0, 0);
        const on = clamp(it.v.x * 6, 0, 1);
        bodies.push({ from: start, to: n, bare: BARE, light: 0.62 + 0.46 * on + 0.22 * clamp(it.v.x, 0, 1), floor: [it.y - frame.floorTop * ppu, it.y - frame.floorBottom * ppu], well: [it.y, 0.36 * ppu, 1.5, 0.85] });
        const q = clamp(it.squash.x, -0.2, 0.2);
        const r = BALL * ppu;
        it.x = from + seat * ppu;
        it.ballY = it.y - (tall - 0.1 - 0.3 * it.sink.x + 0.72 * BALL) * COS_E * ppu + q * r * 0.5;
        beads.push({ x: it.x, y: it.ballY, r, sx: 1 + q * 0.55, sy: 1 - q * 0.75, touch: 1 });
      }
      painter.draw({ dpr: p.dpr, count: n, bodies, floor: [0, 1], glowOn: FLOOR_GLOW, dent: [0, 0, 1, 0], glow: [0], beads, cell: [cellOf(sceneA), cellOf(sceneB), mix], background: p.background, seed: p.frames % 61 });
    },
  });
  if (!plate) return null;
  plate.use(names, bar.pixels);
  const still = () => reduceMotion();
  return {
    get frames() { return plate.frames; },
    get size() { return { w: plate.W, h: plate.H }; },
    wake: plate.wake, resize: plate.resize, destroy: plate.destroy,
    /** 막대 i의 구슬이 있는 자리(px) */
    ballOf: (i) => ({ x: bars[i].x, y: bars[i].ballY, r: BALL * plate.ppu }),
    /** 막대 i의 오른쪽 끝과 바닥선(px) */
    endOf: (i) => ({ x: bars[i].x + SEAT * plate.ppu, y: bars[i].y + 0.22 * plate.ppu }),
    /** 다 자리 잡았을 때 구슬의 가로 */
    centerOf: (i) => from + (LEAST - SEAT) * plate.ppu + room * bars[i].v.to,
    /** 가로 자리에서 값(0..1) */
    valueOf: (x) => clamp((x - from - (LEAST - SEAT) * plate.ppu) / room, 0, 1),
    setScene(id, { immediate = false } = {}) {
      if (id === sceneB) return;
      sceneA = immediate ? id : sceneB;
      sceneB = id;
      tint.jump(immediate ? 1 : 0); tint.to = 1;
      plate.wake();
    },
    set(i, v, { immediate = false } = {}) {
      const b = bars[i];
      if (immediate || still()) b.v.jump(v);
      else {
        const gap = v - b.v.to;
        b.v.to = v;
        b.v.hz = b.held ? 6 : 2.6; b.v.zeta = b.held ? 0.7 : 0.36;
        b.fat.v -= clamp(gap * 6, -1.4, 1.4); // 늘어나는 동안 가늘어지고 줄어드는 동안 통통해진다
        if (!b.held) b.squash.v += clamp(gap * 5, -1, 1);
      }
      plate.wake();
    },
    grab(i) { const b = bars[i]; b.held = true; if (!still()) { b.sink.to = 1; b.squash.v += 1.2; } plate.wake(); },
    drop(i) { const b = bars[i]; b.held = false; b.v.hz = 2.6; b.v.zeta = 0.3; b.sink.to = 0; if (!still()) { b.squash.v -= 1.6; b.fat.v += 0.9; } plate.wake(); },
    settle() { for (const b of bars) for (const s of [b.v, b.fat, b.sink, b.squash]) s.jump(s.to); tint.jump(1); plate.paint(); },
  };
}

/** 이레의 회복 시간. 한 덩이의 높낮이가 날마다의 값이다 */
export function createWeek(canvas, { count, protocol, art, inset = 32, room = 34, foot = 34, reduceMotion = () => false, onFrame = null }) {
  const c = SHAPE;
  const one = `one-${protocol.id}`;
  const runs = `run-${protocol.id === 'reset' ? 'reset-b' : protocol.id}`;
  const beat = beatOf(protocol);
  const second = secondOf(beat.cycle);
  const len1 = beat.cycle * second;
  const days = Array.from({ length: count }, () => createSpring(0, { hz: 2.3, zeta: 0.34 }));
  const skin = createSkin(65);
  const REST = 0.86; // 쉬지 않은 날의 높이(단위)
  const EDGE = 1.0; // 첫날과 마지막 날은 끝에서 이만큼 안쪽이다
  let y0 = 1;
  let amp = 1;
  const steps = edges(cap, 26);
  const rim = outwards(frame.side);
  const span = (p) => (p.W - 2 * inset) / p.ppu;
  const xOf = (p, i) => EDGE + ((span(p) - 2 * EDGE) * i) / (count - 1);
  const top = (h) => outline(h, 1, depth, live).top;

  function valueAt(p, x) {
    const f = clamp(((x - EDGE) / (span(p) - 2 * EDGE)) * (count - 1), 0, count - 1.0001);
    const i = Math.floor(f);
    const k = f - i;
    return lerp(days[i].x, days[i + 1].x, k * k * (3 - 2 * k));
  }

  const plate = createPlate(canvas, {
    art, balls: 1, onFrame,
    layout(p) { p.ppu = clamp((p.W - 2 * inset) / 9.4, 26, 52); y0 = p.H - foot - 0.32 * p.ppu; amp = clamp((y0 - room) / p.ppu / COS_E - REST - 0.12, 0.6, 2.7); },
    step(dt) { for (const d of days) d.step(dt); if (reduceMotion()) skin.still(); else if (skin.energy > 1e-7) skin.step(dt); },
    busy: () => skin.energy > 2e-5 || days.some((d) => !d.resting(4e-4)),
    draw(p) {
      const { painter, ppu } = p;
      const L = span(p);
      const a = { ...NONE };
      const b = { ...NONE };
      let n = 0;
      const see = (out, name, u, h, k) => { outline(h, k, depth, live); out.sheet = painter.sheet(name); out.u = u; out.top = rowOf(live.top); out.bottom = rowOf(live.bottom); };
      const put = (x, k) => {
        const v = Math.max(0, valueAt(p, x));
        // 골짜기 바닥에 맺힌 윤기는 높낮이가 제멋대로인 여기서 늘어나 버린다. 그림의 바닥 쪽은 보지 않는다
        const side = (out, rising) => { const at = phaseOf(protocol, 0.16 + 0.84 * v, rising); see(out, runs, at.u, base + c.amp * loopValue(at.stageId, at.sec, c.soft), 1); };
        const ease = (from, to, t) => { const q = clamp((t - from) / (to - from), 0, 1); return q * q * (3 - 2 * q); };
        const near = Math.min(x, L - x);
        const last = x > L / 2;
        let mix;
        if (near < 0.7) { // 양 끝은 한 덩이 그림의 끝을 쓴다. 왼쪽 끝은 오르는 숨으로, 오른쪽 끝은 내리는 숨으로 이어진다
          const X = last ? len1 + c.right - (L - x) : x - c.left;
          const [run, tip] = last ? [b, a] : [a, b]; // 이음매에서 보이는 그림이 옆 세로줄과 같은 칸에 있어야 금이 가지 않는다
          side(run, !last);
          see(tip, one, (X + c.left + frame.side) / (len1 + c.left + c.right + 2 * frame.side), base + c.amp * loneValue(beat.stageId, X / second, c.soft), k);
          mix = last ? ease(0.25, 0.7, near) : 1 - ease(0.25, 0.7, near);
        } else {
          side(a, true);
          side(b, false);
          const fall = ease(-0.12, 0.12, valueAt(p, x - 0.2) - valueAt(p, x + 0.2));
          mix = lerp(last ? 1 : 0, fall, ease(0.7, 1.7, near));
        }
        const h = REST + amp * v + skin.at((inset + x * ppu) / p.W) * 0.6;
        outline(h, k, depth, live);
        putRow(painter.rows, n, inset + x * ppu, y0 - live.top * ppu, y0 - live.bottom * ppu, 0, a, b, mix, 1);
        n += 1;
      };
      for (const d of rim) put(-d, 0);
      for (const d of steps) put(d, taper(d));
      const m = Math.ceil(((L - 2 * cap) * ppu) / 2);
      for (let i = 1; i < m; i += 1) put(cap + ((L - 2 * cap) * i) / m, 1);
      for (let i = steps.length - 1; i >= 0; i -= 1) put(L - steps[i], taper(steps[i]));
      for (let i = BARE - 1; i >= 0; i -= 1) put(L + rim[i], 0);
      painter.draw({ dpr: p.dpr, count: n, bodies: [{ from: 0, to: n, bare: BARE }], well: [y0, 0.8 * ppu, 1.7, 0.9], floor: [y0 - frame.floorTop * ppu, Math.min(y0 - frame.floorBottom * ppu, p.H)], glowOn: FLOOR_GLOW, dent: [0, 0, 1, 0], glow: [0], beads: [{ x: 0, y: 0, r: 0, seen: 0 }], cell: [0, 0, 0], background: p.background, seed: p.frames % 61 });
    },
  });
  if (!plate) return null;
  const loaded = plate.use([one, runs], c.pixels);
  return {
    loaded, wake: plate.wake, resize: plate.resize, destroy: plate.destroy,
    get frames() { return plate.frames; },
    /** 날 i의 가로 자리와 봉우리의 높이(px) */
    dayOf(i) { const x = xOf(plate, i); return { x: inset + x * plate.ppu, y: y0 - top(REST + amp * Math.max(0, days[i].x)) * plate.ppu }; },
    set(i, v) { if (reduceMotion()) days[i].jump(v); else { days[i].to = v; skin.kick((inset + xOf(plate, i) * plate.ppu) / plate.W, 0.1, 0.6 * v); } plate.wake(); },
    settle() { for (const d of days) d.jump(d.to); skin.still(); plate.paint(); },
  };
}
