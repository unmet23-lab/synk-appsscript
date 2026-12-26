// 무대: 골목의 빛, 만든 것 둘, 몽글과 손님, 가방, 김과 불티. 움직임은 초당 열두 장으로 끊어 손으로 한 장씩 찍은 애니메이션의 결을 낸다.
import { spring, clamp, mix, smooth, dice, TAU } from './motion.mjs';
import { glyphs } from './letters.mjs';
import { STAGE, crop } from './layout.mjs';

const COL = { moon: [0.42, 0.60, 1.0], sky: [0.30, 0.42, 0.95], lamp: [1.0, 0.70, 0.36], fireA: [0.86, 0.32, 0.07], fireB: [0.86, 0.37, 0.09], fire: [1.0, 0.43, 0.12], door: [1.0, 0.74, 0.40], win: [1.0, 0.60, 0.24], hill: [1.0, 0.60, 0.24], plain: [1.0, 0.94, 0.86] };
/** 꺼진 간판 셋(국밥, 공방, 옷)의 글자 하나하나가 차지하는 네모: [왼쪽, 오른쪽, 아래, 위, 왼쪽이 이어짐, 오른쪽이 이어짐] */
export const SIGNS = { 국: [-0.097, 0.388, 1.302, 1.698, 0, 1], 밥: [0.388, 0.873, 1.302, 1.698, 1, 0], 공: [-2.420, -1.990, 1.250, 1.597, 0, 1], 방: [-1.990, -1.510, 1.250, 1.597, 1, 0], 옷: [1.689, 2.169, 1.192, 1.593, 0, 0] };
/** 이웃한 글자끼리 불빛이 섞이는 너비 */
const BLUR = 0.26;
export const HOME = { mongle: [-0.615, 0.012], bag: [-0.235, -0.018], lamp: [-0.70, 1.30], side: [0.70, -0.15] };
const BEAT = 1 / 12, WHITE = [1, 1, 1], COTTON = [1.5, 1.42, 1.3], AQUA = [0.24, 0.58, 1.0];
/** 물건마다 바닥에 드리우는 그늘의 [너비, 세기] */
const SHADOW = { fire: [0, 0], fire_in: [0, 0], water: [1.5, 0.35], door: [0, 0], stitch: [0, 0] };
/** 스스로 빛나는 그림의 빛깔. 새빨간 불꽃 끝은 필름 곡선을 지나면 분홍으로 바래서, 주황을 섞어 둔다 */
export const SELF = { fire: [1.10, 0.92, 0.36], fire_in: [1.10, 0.92, 0.36], fire_water: [0.95, 0.84, 0.50] }, FLAME = [1.0, 0.24, 0.004];

/** 빛의 묶음을 돌아간 물건의 눈으로 다시 나눈다. parts: [방향 x, 방향 y, 정면 몫, 색, 세기] */
export function lit(turn, parts, self = null) {
  const o = { front: [0, 0, 0], left: [0, 0, 0], top: [0, 0, 0], right: [0, 0, 0], bot: self ?? [0, 0, 0] }, c = Math.cos(-turn), s = Math.sin(-turn);
  const put = (a, col, k) => { a[0] += col[0] * k; a[1] += col[1] * k; a[2] += col[2] * k; };
  for (const [dx, dy, f, col, k] of parts) {
    if (k <= 0) continue; put(o.front, col, k * f); const x = dx * c - dy * s, y = dx * s + dy * c, n = x * x + y * y || 1, g = k * (1 - f) / n;
    put(x < 0 ? o.left : o.right, col, g * x * x); if (y > 0) put(o.top, col, g * y * y); else if (!self) put(o.bot, col, g * y * y);
  }
  return o;
}
/** 배의 높이와 퍼진 폭. 많이 먹으면 머리는 그대로 두고 여기만 불러 온다 */
const BELLY = { mongle: [0.20, 0.34], bito: [0.165, 0.135], yuzu: [0.15, 0.13], noya: [0.17, 0.16], solio: [0.25, 0.40], bear: [0.30, 0.20] };
const poke = (o) => { const k = clamp(o.x * 0.032, -0.28, 0.28); return { sx: 1 - k * 0.6, sy: 1 + k }; };

export function createStage(art, { sound = () => {}, calm = () => false } = {}) {
  const rnd = dice(11), near = (a, b) => a + (b - a) * rnd(), has = (set) => Boolean(set && art.sets[set]);
  const I = { moon: spring(0.42, 0.8, 1), sky: spring(0.75, 0.8, 1), lamp: spring(0, 5, 0.32), fire: spring(0, 1.7, 0.42), door: spring(0, 1.6, 0.7), win: spring(0, 2.4, 0.6), hill1: spring(0.22, 0.8, 1), hill2: spring(0, 0.8, 1) };
  const signs = Object.fromEntries(Object.keys(SIGNS).map((n) => [n, spring(0, 2.6, 0.45)]));
  const flick = [1, 1], bits = []; let beatT = 0, beats = 0;

  // ── 물건 하나 ──
  function createThing(x = STAGE, y = 0) {
    const T = { set: null, i: 0, seq: null, x: spring(x, 3.2, 0.62), y: spring(y, 3.2, 0.8), lift: 0, turn: 0, mid: [STAGE, 0.42], sq: spring(0, 6, 0.26), hopping: null, alpha: 1, glow: 1, grow: spring(1, 1.3, 0.6), size: spring(1, 3, 0.6), fat: spring(0, 3, 0.34), tint: null, paint: null, hidden: false, lean: spring(0, 4, 0.4), face: 1, on: null, path: null, deco: [], jaw: null, mouth: null, home: [x, y, 1], shake: 0, sway: 0, z: null, word: null, held: false, fx: 1, big: 1, look: null, dip: null, string: false, bites: null, flesh: null, pic: null, load: null, tale: null, over: null, slip: null, slim: null };
    /** 한 벌을 끝까지 넘긴다. from이 to보다 크면 되감는다. rate 2면 두 배 빠르게 */
    T.play = (set, { from = 0, to = null, loop = false, rate = 1, onFrame = null } = {}) => new Promise((done) => {
      T.seq?.done?.(false); T.due = T.over = null; if (!has(set)) { T.seq = null; const pack = art.where(set); if (!pack) { done(false); return; } T.due = set; art.sheet(pack).then(() => done(T.due === set ? T.play(set, { from, to, loop, rate, onFrame }) : false), () => done(false)); return; }      // 아직 받는 중인 그림은 받은 다음에 넘긴다
      const end = to ?? art.sets[set].n - 1; T.set = set; T.i = from; T.hidden = false; T.seq = { from, to: end, loop, dir: end >= from ? 1 : -1, rate, owed: 0, done, onFrame, fresh: true }; onFrame?.(from); if (loop) done(true);
    });
    T.show = (set, i = 0) => { T.seq?.done?.(false); T.seq = T.over = null; T.set = has(set) ? set : null; T.i = i; T.hidden = !has(set); T.due = null; const pack = T.hidden && art.where(set); if (pack) { T.due = set; art.sheet(pack).then(() => { if (T.due === set) T.show(set, i); }, () => {}); } };
    T.clear = () => { T.seq?.done?.(false); T.seq = null; T.set = T.due = T.pic = null; T.bare(); };
    /** 묻은 것과 걸친 것을 모두 턴다 */
    T.bare = () => { T.tint = T.paint = T.mouth = T.on = T.z = T.bites = T.load = T.over = T.slip = T.slim = null; T.deco = []; T.face = T.fx = 1; T.dip = null; T.string = false; T.sway = T.shake = T.turn = 0; T.alpha = T.glow = 1; T.lean.to = T.fat.to = 0; T.hot = T.wet = 0; T.mid = [STAGE, 0.42]; };
    /** 폴짝폴짝 옮겨 간다. n번 뛴다 */
    T.move = (to, down = T.y.to, { h = 0.07, s = 0.24, n = null, spin = 0, quiet = false } = {}) => new Promise((done) => { T.path?.done?.(false); T.unseat(); const far = Math.hypot(to - T.x.x, down - T.y.x); T.path = { a: [T.x.x, T.y.x], b: [to, down], h, s, n: n ?? Math.max(1, Math.round(far / 0.20)), t: 0, spin, quiet, done }; });
    /** 한 번에 포물선으로 날아간다. size까지 작아지거나 커진다 */
    T.toss = (to, down, { h = 0.35, s = 0.5, size = null, spin = 0, z = null, rest = 0 } = {}) => new Promise((done) => { T.path?.done?.(false); T.unseat(); const from = T.y.x + T.lift; T.path = { a: [T.x.x, from], b: [to, down], h, s, n: 1, t: 0, spin, size: size === null ? null : [T.size.x, size], air: true, z: z ?? Math.min(T.y.x, down), rest, done }; T.y.jump(from); T.lift = 0; });
    /** 제 크기 그대로 뒤쪽으로 폴짝 뛰어 가방 입에 닿으면, 가늘고 길어지며 쏙 빨려 들어간다. late만큼 뒤에 뛴다 */
    T.tuck = ([x, y], { late = 0, spin = 0 } = {}) => new Promise((done) => {
      T.path?.done?.(false); T.path = null; T.hopping?.done?.(false); T.hopping = null; T.unseat(); const f = T.frame(), z = T.size.to, up = T.y.x + T.lift, far = Math.hypot(x - T.x.x, y - up); T.y.jump(up); T.lift = 0;
      T.slip = { t: -late, a: [T.x.x, up], b: [x, y], fly: 0.28 + 0.18 * far, sink: 0.20, h: 0.24 + 0.24 * far, thin: f ? Math.min(1, 0.23 / ((f[5] - f[4]) * z)) : 1, tall: f ? f[7] * z * 1.16 : 0.5, spin, done };
    });
    /** 다른 물건 위(안)에 자리를 잡는다. at은 그 물건 그림의 좌표, front면 앞에 그린다 */
    T.sit = (b, at, { size = null, front = true } = {}) => { T.path?.done?.(false); T.path = null; T.lift = 0; T.on = { b, at, front }; if (size !== null) T.size.to = size; };
    T.unseat = () => { if (!T.on) return; T.on = null; T.y.jump(T.y.x + T.lift); T.lift = 0; };
    T.depth = () => (T.z !== null ? T.z : T.on ? T.on.b.depth() + (T.on.front ? -0.002 : 0.002) : T.path?.air ? T.path.z : T.y.x);
    T.kick = (v = -6) => T.sq.kick(v);
    /** 폴짝: 높이와 시간. 땅에 닿으면 끝난다 */
    T.hop = (h = 0.12, s = 0.42, spin = 0) => new Promise((done) => { T.hopping?.done?.(false); T.hopping = { h, s, t: 0, spin, done }; });
    T.beat = () => {
      if (T.fx !== T.face) { const q = T.face; T.fx = T.fx * q > 0 ? q : T.fx === -q ? -0.74 * q : 0.74 * q; }      // 돌아설 때는 몸을 살짝 움츠렸다가 홱 돈다. 종잇장처럼 얇아지는 장은 없다
      const q = T.seq; if (!q) return; if (q.fresh) { q.fresh = false; return; }
      for (q.owed += q.rate; q.owed >= 1 && T.seq === q; q.owed -= 1) { if (T.i === q.to) { if (q.loop) { T.i = q.from; q.onFrame?.(T.i); } else { T.seq = null; q.done(true); } } else { T.i += q.dir; q.onFrame?.(T.i); } }
    };
    T.step = (dt) => {
      for (const s of [T.x, T.y, T.sq, T.grow, T.size, T.lean, T.fat]) s.step(dt); if (T.sway) T.lean.to = Math.sin(beats * 0.42 + T.home[0] * 9) * T.sway; if (T.shake > 0) T.shake = Math.max(0, T.shake - dt);
      if (T.path) {
        const p = T.path; p.t += dt; const k = Math.min(1, p.t / (p.s * p.n)), hop = p.t / p.s, f = k >= 1 ? 0 : hop % 1; T.x.jump(mix(p.a[0], p.b[0], k)); T.y.jump(mix(p.a[1], p.b[1], k)); T.lift = p.h * 4 * f * (1 - f); if (p.size) T.size.jump(mix(p.size[0], p.size[1], k * k)); if (p.spin) T.turn = p.spin * TAU * k;
        if (f < (p.last ?? 0) && !p.air) { T.sq.kick(-4.5); if (!p.quiet) sound('step'); } p.last = f; if (k >= 1) { T.path = null; T.lift = 0; T.turn = p.rest ?? 0; if (!p.air) T.sq.kick(-4.5); p.done(true); }
      }
      if (T.slip && (T.slip.t += dt) > 0) {
        const q = T.slip, f = clamp(q.t / q.fly), d = clamp((q.t - q.fly) / q.sink), k = smooth(0.60, 1, f); T.z = 0.12; T.x.jump(mix(q.a[0], q.b[0], f)); T.y.jump(mix(q.a[1], q.b[1], f) - q.tall * d * d); T.lift = q.h * 4 * f * (1 - f); T.turn = f < 0.72 ? q.spin * TAU * f / 0.72 : 0; T.slim = [mix(1, q.thin, k), mix(1, 1.16, k)]; if (f >= 1) T.dip = q.b[1]; if (d >= 1) { T.slip = null; q.done(true); }
      }
      if (T.on) { const { b, at } = T.on, k = b.size.x * b.grow.x * (1 + clamp(b.sq.x * 0.032, -0.2, 0.2)); T.x.jump(b.x.x + (at[0] - STAGE) * b.size.x * b.face + b.lean.x * at[1]); T.y.jump(b.y.x + b.lift + at[1] * k); }
      if (T.hopping) { const h = T.hopping; h.t += dt; const k = h.t / h.s; if (k >= 1) { T.hopping = null; T.lift = 0; if (h.spin) T.turn = 0; T.sq.kick(-7 * Math.sqrt(h.h / 0.12)); h.done(true); } else { T.lift = h.h * 4 * k * (1 - k); if (h.spin) T.turn = h.spin * TAU * k; } }
    };
    T.frame = () => { const s = art.sets[T.set]; if (!s && T.set && !T.hidden) art.want(T.set); return s && !T.hidden ? s.f[clamp(T.i, 0, s.n - 1)] : null; };
    /** 가운데에서 잰 왼쪽 끝과 오른쪽 끝 */
    T.ext = () => { const f = T.frame(); if (!f) return [-0.3, 0.3]; const k = T.size.to, a = (f[4] + 0.03 - STAGE) * k, b = (f[5] - 0.03 - STAGE) * k; return T.face < 0 ? [-b, -a] : [a, b]; };
    /** 물건 안의 자리(그림의 좌표) → 골목의 자리 */
    T.spot = (lx, ly) => [T.x.x + (lx - STAGE) * T.size.x * T.face, T.y.x + T.lift + ly * T.size.x * T.grow.x];
    /** 걸친다: 모자, 저고리, 꽃, 눈 */
    T.wear = (d) => { T.deco = T.deco.filter((o) => !(d.kind && o.kind === d.kind)).concat({ s: 1, turn: 0, i: 0, born: spring(0, 3.2, 0.42), ...d }); T.deco.at(-1).born.to = 1; };
    /** 손이 닿는 네모 */
    T.box = () => { const f = T.frame(); if (!f) return null; const k = T.size.x * T.grow.x; return [T.x.x + (f[4] - STAGE) * k, T.x.x + (f[5] - STAGE) * k, T.y.x + T.lift + f[6] * k, T.y.x + T.lift + f[7] * k]; };
    return T;
  }

  // ── 사람 하나(몽글, 손님) ──
  const MOOD = { idle: ['idle', 'blink'], look: ['look', 'lookblink'], front: ['front', 'frontblink'], cold: ['cold', 'cold2'], joy: ['joy'], joyfront: ['joyfront'], wow: ['wow'], up: ['up'], down: ['down'], cower: ['cower', 'cowershut'], away: ['away'], bored: ['bored', 'bored2'], hungry: ['hungry', 'hungry2'], wobble: ['wobble', 'wobble2'], carry: ['carry', 'carry2', 'carry', 'carry3'] };
  const TURN = { cold: 1, bored: 7, hungry: 5, wobble: 2, carry: 2 };                 // 이 자세들은 깜박이지 않고 번갈아 넘어간다(몇 장마다)
  function createActor(set, x, y) {
    const A = { set, x, y0: y, y, pose: 'idle', q: spring(0, 5.5, 0.30), hop: null, goal: null, mood: 'idle', next: 2, face: 1, bend: spring(0, 3, 0.4), hidden: false, size: 1, deco: [], float: 0, lean: 0, roll: 0, paint: null, flat: spring(1, 4.4, 0.32), fat: spring(1, 3, 0.4), shake: 0 };
    const poses = () => art.sets[A.set]?.poses ?? [], pick = (m) => (MOOD[m] ?? [m]).filter((p) => poses().includes(p));
    A.feel = (name) => { if (A.mood === name) return; A.mood = name; A.pose = pick(name)[0] ?? A.pose; A.q.kick(-3.2); A.next = near(1.6, 3.2); };
    /** 폴짝폴짝. n번 뛴다. 걸어가던 중이면 남은 길을 뛰어서 마저 간다 */
    A.jump = (h = 0.10, n = 1, s = 0.34, dx = 0) => { const far = (A.goal ?? A.x) - A.x + dx; if (A.goal !== null) { A.goal = A.x + far; n = Math.max(n, Math.round(Math.abs(far) / 0.20)); } A.hop = { h, n, s, t: 0, dx: far, x0: A.x, fall: A.y - A.y0 }; A.q.kick(-4); };
    A.walk = (to, h = 0.05) => { const n = Math.max(1, Math.round(Math.abs(to - A.x) / 0.13)); A.goal = to; A.hop = { h, n, s: 0.26, t: 0, dx: to - A.x, x0: A.x, fall: A.y - A.y0 }; return n * 0.26; };      // fall은 떠 있던 높이다. 끊겨도 뚝 떨어지지 않고 내려앉으며 걷는다
    /** 하던 걸음을 멈추고 그 자리에 선다 */
    A.stand = (x = A.x) => { A.x = x; A.y = A.y0; A.hop = A.goal = null; };
    A.put = (d) => { A.deco = A.deco.filter((o) => !(d.kind && o.kind === d.kind)).concat({ s: 1, turn: 0, i: 0, born: spring(0, 3.2, 0.42), ...d }); A.deco.at(-1).born.to = 1; };
    A.beat = () => { const list = pick(A.mood); if (!list.length) return; if (TURN[A.mood]) A.pose = list[Math.floor(beats / TURN[A.mood]) % list.length]; else if (list[1]) { A.next -= BEAT; if (A.next <= 0) { A.pose = list[1]; if (A.next < -0.13) { A.pose = list[0]; A.next = near(1.8, 4.6); } } else A.pose = list[0]; } else A.pose = list[0]; };
    A.step = (dt) => {
      A.q.step(dt); A.bend.step(dt); A.flat.step(dt); A.fat.step(dt); if (A.shake > 0) A.shake = Math.max(0, A.shake - dt); for (const d of A.deco) d.born.step(dt); if (!A.hop) return;
      const h = A.hop; h.t += dt; const k = h.t / h.s, done = k >= h.n; A.x = h.x0 + h.dx * clamp(k / h.n); const f = k % 1, was = h.last ?? 0; if (f < was && !done) { A.q.kick(-5); sound('mongle-step'); } h.last = f;
      if (done) { A.hop = A.goal = null; A.y = A.y0; A.q.kick(-6); sound('mongle-step'); } else A.y = A.y0 + h.h * 4 * f * (1 - f) + (h.fall ?? 0) * Math.max(0, 1 - (h.t / 0.24) ** 2);
    };
    return A;
  }

  const thing = createThing(), M = createActor('mongle', ...HOME.mongle), guest = createActor('noya', 1.6, 0.0); guest.hidden = true; M.mood = 'none'; M.feel('cold');
  const bag = { on: true, burnt: 0, roll: 0, q: spring(0, 7, 0.28), full: spring(0, 4.5, 0.30), x: HOME.bag[0], y: HOME.bag[1] }, stitch = spring(0, 2, 1);
  const S = { I, signs, thing, things: [thing], M, guest, bag, stitch, bits, flash: spring(0, 9, 1), has, need: (set) => art.want(set), rnd, near, createThing, beats: () => beats, calm, snow: 0, stars: spring(0, 0.7, 1), fireX: STAGE, dark: spring(0, 0.8, 1), wish: { set: null, word: null, next: null, k: spring(0, 2.6, 0.5) }, createActor, people: [M, guest], extra: [], dizzy: [], flurry: null };

  // ── 김, 불티, 물방울, 솜: 김도 물방울도 양모 뭉치다. 부풀었다가 작아지며 사라진다 ──
  const puff = (o) => bits.push({ kind: 'puff', set: 'puff', turn: near(0, TAU), spin: near(-0.7, 0.7), age: 0, ...o });
  S.steam = (x, y, n = 8, { size = 0.34, spread = 0.16, rise = 0.55, tint = WHITE, life = 1.6, deep = null } = {}) => { for (let i = 0; i < n; i += 1) puff({ x: x + near(-spread, spread), y: y + near(-0.03, 0.10), vx: near(-0.14, 0.14), vy: rise * near(0.5, 1.2), s: size * near(0.40, 1), life: life * near(0.6, 1.15), age: -near(0, 0.22), tint, cloud: true, deep }); };
  S.sparks = (x, y, n = 12, { up = 1.2, wide = 0.5, life = 1.0, col = [6, 2.2, 0.5], r = 0.011 } = {}) => { for (let i = 0; i < n; i += 1) bits.push({ kind: 'spark', x: x + near(-0.09, 0.09), y: y + near(0, 0.22), vx: near(-wide, wide), vy: up * near(0.45, 1.15), r: r * near(0.6, 1.4), life: life * near(0.5, 1.2), age: -near(0, 0.12), col, sway: near(0, TAU) }); };
  S.drops = (x, y, n = 10, { up = 1.5, wide = 0.7, tint = AQUA, size = 1 } = {}) => { for (let i = 0; i < n; i += 1) puff({ ball: true, floor: y - 0.25, x: x + near(-0.12, 0.12), y: y + near(0, 0.2), vx: near(-wide, wide), vy: up * near(0.5, 1), g: -4.2, s: near(0.034, 0.070) * size, spin: near(-4, 4), life: near(0.5, 0.9), tint }); };
  /** 물줄기: 파란 털실 세 가닥이 꼬이며 s초 동안 from에서 솟아 to로 떨어진다. 꼬리까지 다 지나가면 사라진다 */
  S.jet = (from, to, { s = 0.50, fly = 0.38, tint = AQUA } = {}) => bits.push({ kind: 'jet', from, to, s, fly, age: 0, life: s + fly, x: from[0], y: from[1], tint, col: [tint.map((c) => 1.7 * c ** 1.7), tint.map((c) => 1.7 * c ** 1.2), tint.map((c) => mix(c, 1.2, 0.6) * 1.4)] });
  /** from에서 to로 가는 부스러기의 줄기. 닿을 때까지 줄지 않는다 */
  S.stream = (from, to, { n = 30, s = 0.55, fly = 0.44, tint = AQUA, size = 1, slim = null } = {}) => { for (let i = 0; i < n; i += 1) { const t = fly * near(0.94, 1.06); puff({ ...(slim ? { slim, tuft: 1 + Math.floor(rnd() * 4), fall: true } : { ball: true }), x: from[0] + near(-0.02, 0.02), y: from[1] + near(-0.02, 0.02), vx: (to[0] + near(-0.05, 0.05) - from[0]) / t, vy: (to[1] - from[1]) / t + 2.1 * t, g: -4.2, s: near(0.055, 0.095) * size, spin: near(-4, 4), life: t * 1.02, age: -s * i / n, tint, solid: true }); } };
  /** 불꽃놀이 한 송이: 한 점에서 사방으로 터져 천천히 떨어진다 */
  S.burst = (x, y, col, { n = 22, v = 0.95, r = 0.012, life = 0.95 } = {}) => { for (let i = 0; i < n; i += 1) { const a = i / n * TAU + near(-0.1, 0.1), q = v * near(0.55, 1); bits.push({ kind: 'spark', x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q + 0.12, g: -0.85, drag: 1.9, r: r * near(0.7, 1.3), life: life * near(0.75, 1.15), age: 0, col, sway: 0 }); } };
  /** 양모 부스러기 */
  S.tufts = (x, y, n = 5, tint = [0.95, 0.88, 0.76], front = true, wide = 1, ring = 0, slim = null) => { for (let i = 0; i < n; i += 1) { const a = near(0, TAU); puff({ front, slim, tuft: 1 + Math.floor(rnd() * 4), x: x + Math.cos(a) * ring, y: y + Math.sin(a) * ring * 0.8, vx: Math.cos(a) * near(0.15, 0.55) * wide, vy: Math.sin(a) * near(0.1, 0.5) * wide + 0.2, g: -1.3, s: near(0.03, 0.07) * Math.sqrt(wide), life: near(0.35, 0.7), tint }); } };
  /** 작은 물건이 쏟아져 통통 튀다가 사라진다: 돈비, 뒤집힌 가방에서 떨어지는 것 */
  S.props = (x, y, sets, { size = 0.16, up = 0.6, wide = 0.4, floor = -0.05, life = 1.8 } = {}) => { for (const set of sets) { art.want(set); bits.push({ kind: 'prop', set, x: x + near(-0.05, 0.05), y: y + near(-0.03, 0.03), vx: near(-wide, wide), vy: up * near(0.6, 1.1), s: size * near(0.88, 1.12), turn: near(0, TAU), spin: near(-6, 6), age: 0, life: life * near(0.9, 1.15), floor: floor + near(-0.03, 0.03), left: 2 }); } };
  /** 가락 하나가 살랑이며 떠오른다. 스스로 빛난다 */
  let fan = 0; S.notes = (x, y, n = 1, col = [1.0, 0.72, 0.24]) => { for (let i = 0; i < n; i += 1) { const set = fan % 2 ? 'i_note1' : 'i_note2', k = [-0.5, 0.62, -0.95, 0.12][fan++ % 4]; art.want(set); bits.push({ kind: 'note', set, x: x + 0.17 * k + near(-0.03, 0.03), y: y + near(-0.05, 0.05), vx: 0.30 * k + near(-0.05, 0.05), vy: 0.46 - 0.14 * Math.abs(k) + near(-0.03, 0.05), s: near(0.14, 0.20), turn: near(-0.2, 0.2), sway: near(0, TAU), age: -0.14 * i, life: near(1.5, 1.9), col }); } };
  /** 불티 하나가 포물선으로 날아가 닿으면 끝난다. h는 포물선의 높이 */
  S.ember = (from, to, s = 0.7, col = [9, 3.6, 0.9], h = 0.26) => new Promise((done) => { bits.push({ kind: 'fly', x: from[0], y: from[1], from, to, s, h, age: 0, life: s, done, r: 0.018, col }); });

  const flake = (x, y, floor, o = {}) => puff({ x, y, vx: near(-0.12, 0.05), vy: near(-0.75, -0.45), fall: true, tuft: 1 + Math.floor(rnd() * 4), spin: near(-1.3, 1.3), s: near(0.028, 0.066), life: 4.5, tint: [1, 1, 1], floor, ...o });      // 눈송이도 뜯어 낸 양모라 크기도 꼴도 저마다 다르다
  /** 눈이 벌써 내리고 있던 것처럼 하늘 여기저기에서 한꺼번에 시작한다 */
  S.flakes = (n = 26) => { for (let i = 0; i < n; i += 1) flake(near(-1.1, 1.2), near(0.5, 2.1), near(-0.25, 0.05)); };
  function beat() {
    const c = S.flurry; if (c && !c.hidden) { puff({ x: c.x + near(-0.17, 0.17), y: c.y0 + near(0.83, 0.90), vx: 0, vy: 0.02, s: near(0.15, 0.23), life: 1.25, tint: [0.66, 0.71, 0.84], cloud: true }); if (beats % 3 === 0) flake(c.x + near(-0.23, 0.23), c.y0 + 0.80, c.y0 + near(-0.02, 0.05), { vx: 0, vy: near(-0.52, -0.34), s: near(0.022, 0.046), life: 2.4, back: true }); }      // 추운 노야 머리 위에만 눈구름이 떠 있다
    beats += 1; flick[0] = 0.84 + 0.34 * rnd(); flick[1] = 0.80 + 0.40 * rnd(); for (const o of [...S.things, ...S.people]) o.beat();
    if (S.snow > 0) for (let i = 0; i < 2; i += 1) if (rnd() < S.snow) flake(near(-1.1, 1.2), 2.15, near(-0.25, 0.05));
  }
  S.step = (dt) => {
    for (const s of [...Object.values(I), ...Object.values(signs)]) s.step(dt); stitch.step(dt); S.flash.step(dt); S.stars.step(dt); S.dark.step(dt); S.wish.k.step(dt); bag.q.step(dt); bag.full.step(dt); for (const o of S.people) o.step(dt); for (const T of S.things) { if (!T.on) T.step(dt); for (const d of T.deco) d.born.step(dt); } for (const T of S.things) if (T.on) T.step(dt);      // 받치는 것부터 움직인다
    for (let i = S.dizzy.length - 1; i >= 0; i -= 1) if ((S.dizzy[i].t += dt) > S.dizzy[i].s) S.dizzy.splice(i, 1);
    beatT += dt; let guard = 0; while (beatT >= BEAT && guard < 6) { beatT -= BEAT; guard += 1; beat(); } if (guard === 6) beatT = 0;
    for (let i = bits.length - 1; i >= 0; i -= 1) {
      const b = bits[i]; b.age += dt; if (b.age < 0) continue;
      if (b.kind === 'fly') { const k = clamp(b.age / b.s), e = k * k * (3 - 2 * k); b.x = mix(b.from[0], b.to[0], e); b.y = mix(b.from[1], b.to[1], k) + Math.sin(k * Math.PI) * b.h; if (k >= 1) { bits.splice(i, 1); b.done?.(); } continue; }
      if (b.kind === 'jet') { if (b.age > b.life) bits.splice(i, 1); continue; }
      if (b.kind === 'prop') { b.vy -= 4.6 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.turn += b.spin * dt; if (b.y < b.floor && b.vy < 0) { b.y = b.floor; if (b.left > 0) { b.left -= 1; b.vy *= -0.42; b.vx *= 0.7; b.spin *= 0.5; } else { b.vy = b.vx = b.spin = 0; } } if (b.age > b.life) bits.splice(i, 1); continue; }
      b.x += b.vx * dt; b.y += b.vy * dt; if (b.g) { b.vy += b.g * dt; if (b.drag) { b.vx *= 1 - b.drag * dt; b.vy *= 1 - b.drag * dt; } } else if (b.fall) b.vx += Math.sin(b.age * 2.2 + b.turn) * 0.20 * dt; else { b.vy *= 1 - 0.7 * dt; b.vx += Math.sin(b.age * 3 + (b.sway ?? 0)) * 0.25 * dt; } b.turn += (b.spin ?? 0) * dt; if (b.age > b.life || (b.floor !== undefined && b.y < b.floor && b.vy < 0)) bits.splice(i, 1);
    }
  };

  // ── 그리기 ──
  const on = (name) => Math.max(0, I[name].x), flame = () => on('fire') * (flick[0] + flick[1]) / 2;
  S.light = () => {
    const f = on('fire'), L = (c, k) => [c[0] * k, c[1] * k, c[2] * k], g = S.flash.x;
    return [L(COL.moon, on('moon') * (1 - 0.35 * S.dark.x)), L(COL.sky, on('sky') * (1 - 0.62 * S.dark.x) + g * 0.2), L(COL.lamp, on('lamp')), L(COL.fireA, f * flick[0]), L(COL.fireB, f * flick[1] * 0.9), L(COL.door, on('door')), L(COL.win, on('win')), L(COL.hill, on('hill1')), L(COL.hill, on('hill2'))];
  };
  const night = (k) => [[-0.6, 0.8, 0.5, COL.moon, on('moon') * 1.05 * k * (1 - 0.3 * S.dark.x)], [0, 1, 0.86, COL.sky, on('sky') * 0.62 * k * (1 - 0.5 * S.dark.x)], [0, 1, 0.8, COL.plain, 0.05]];
  /** 틀과 글자가 받는 빛: 무대의 불빛이 위에서 내려온다 */
  S.tableLight = (turn, k = 1) => lit(turn, [...night(1.0 * k), [-0.35, 0.94, 0.55, COL.plain, 0.17 * k], [0.05, 1, 0.26, COL.fire, flame() * 0.62], [-0.55, 0.84, 0.42, COL.lamp, on('lamp') * 0.42], [0, 1, 0.42, COL.door, on('door') * 0.52]]);
  /** 골목에 선 것이 받는 빛. 불은 x 쪽에서 온다 */
  S.alleyLight = (x, turn = 0, self = null, own = false) => { const f = flame(), d = S.fireX - x, k = own ? 0 : 1.15 / (0.75 + Math.abs(d)); return lit(turn, [...night(own ? 0.02 : 0.97), [-0.70 - x, 1.30, 0.32, COL.lamp, on('lamp') * 1.1], [Math.sign(d) || 1, 0.12, 0.22, COL.fire, f * k], [Math.abs(STAGE - x) < 0.1 ? 0.2 : Math.sign(STAGE - x), 0.3, 0.3, COL.door, on('door') * (Math.abs(STAGE - x) < 0.1 ? 0.22 : 0.8)]], self); };
  const about = (q, c, a) => { if (!a) return q; const dx = q[0] - c[0], dy = q[1] - c[1], k = Math.cos(a), n = Math.sin(a); return [c[0] + dx * k - dy * n, c[1] + dx * n + dy * k]; };
  /** 몸에 붙은 작은 그림(눈, 입): 몸이 눌리고 휘고 돌면 함께 눌리고 휘고 돈다 */
  const stick = (gl, view, T, X, p, set, i, lx, ly, k, light) => gl.sprite(view, set, set.f[clamp(i, 0, set.n - 1)], { x: X.c[0], y: X.c[1], sx: X.sx * k, sy: X.sy * k, turn: T.turn, pivot: [-(lx + T.lean.x * ly * ly - p[0]) / k, -(ly - p[1]) / k] }, light);
  /** 덩이의 얼굴 */
  const drawFace = (gl, view, T, X, p, light) => { const q = T.look, { eyes, lips } = art.sets; if (!q || !eyes || !lips) { if (q) art.want('eyes'); return; } stick(gl, view, T, X, p, lips, q.lips, STAGE + q.gx * 1.15, 0.165 + q.gy * 1.1 + (q.lips === 1 ? 0.012 : 0), 1.25, light); stick(gl, view, T, X, p, eyes, q.eyes, STAGE + q.gx, 0.318 + q.gy, 1.55, light); };
  /** 걸친 것 하나: 붙은 자리(at)에 제 밑동(pivot)을 맞춰 얹는다 */
  const drawDeco = (gl, view, d, X, light) => {
    const set = art.sets[d.set]; if (!set) { art.want(d.set); d.born.x = 0; return; } const f = set.f[(d.loop ? Math.floor(beats * (d.rate ?? 1)) + (d.i ?? 0) : d.i ?? 0) % set.n], k = Math.max(0.001, d.born.x) * d.s, fire = d.set === 'fire' || d.set === 'i_fire', at = about([X.x + (d.at[0] - X.base) * X.sx, X.y + d.at[1] * X.sy], X.c, X.turn), sy = k * X.z * (d.slim?.[1] ?? 1) * (X.slim?.[1] ?? 1);
    gl.sprite(view, set, f, { x: at[0], y: at[1], sx: k * X.z * (d.slim?.[0] ?? 1) * (X.slim?.[0] ?? 1) * (d.face ?? 1) * Math.sign(X.sx || 1), sy, turn: d.turn + (X.turn ?? 0), pivot: d.pivot ?? [0, 0] }, fire ? S.alleyLight(at[0], 0, SELF.fire, true) : light, { tint: d.tint ?? WHITE, wash: fire ? [...FLAME, 0.62] : d.wash ?? null, alpha: X.alpha ?? 1, half: d.half ? [(f[4] + f[5]) / 2, d.half] : null, flesh: COTTON, dip: (X.dip ?? null) === null ? -9 : ((X.dip - at[1]) / sy + (d.pivot?.[1] ?? 0) - f[6]) / (f[7] - f[6]) + 100 });
    if (fire) gl.dot(view, at[0], at[1] + 0.12 * k, 0.30 * k + 0.1, 0.30 * k + 0.1, COL.fire, 0.10 * k, 2.2, 1);
  };
  /** 물건 하나를 그린다 */
  S.drawThing = (gl, view, T) => {
    const fr = T.frame(); if (!fr) return; const s = art.sets[T.set], sq = poke(T.sq), g = T.grow.x, z = T.size.x, fire = /^fire/.test(T.set), k = T.glow * (fire ? 0.80 + 0.30 * flick[0] : 1), c = SELF[T.set] ?? WHITE, p = T.turn ? T.mid : [STAGE, 0], jig = T.shake > 0 ? Math.sin(T.shake * 70) * 0.012 : 0;
    const X = { x: T.x.x + jig, y: T.y.x + T.lift, sx: sq.sx * mix(1, g, 0.8) * z * T.fx * (1 + (BELLY[T.set] ? 0.05 : 0.17) * T.fat.x) * (T.slim?.[0] ?? 1), sy: sq.sy * g * z * (1 + 0.03 * T.fat.x) * (T.slim?.[1] ?? 1), z, base: STAGE, alpha: T.alpha, turn: T.turn, slim: T.slim, dip: T.slip ? T.dip : null, c: [T.x.x + jig + (p[0] - STAGE) * z * T.fx, T.y.x + T.lift + p[1] * z] }, light = S.alleyLight(T.x.x, T.turn * T.face, s.self ? c.map((v) => v * k) : null, fire);
    if (T.string) gl.rope(view, [0, 1, 2, 3].map((i) => [X.x, mix(X.y + (p[1] || 0.35) * z, 2.4, i / 3)]), 0.0032, [0.8, 0.76, 0.68], S.tableLight(0), 0, 0.8);      // 공중에 뜬 것은 실에 매달려 있다
    if (T.set === 'dal' && g > 0.9 && !T.turn) for (const lx of [0.283, 0.449]) { const h = 1.675, x = X.x + (lx - STAGE + T.lean.x * h * h) * X.sx, y = X.y + h * X.sy; if (y < 2.3) gl.rope(view, [0, 1, 2, 3].map((i) => [mix(x, x + T.lean.x * 2 * h * (2.4 - y) * 0.5, i / 3), mix(y, 2.4, i / 3)]), 0.0042 * z, [0.93, 0.91, 0.82], S.tableLight(0), 0, 0.9); }      // 달을 매단 실은 지붕 위까지 이어진다
    for (const d of T.deco) if (d.back) drawDeco(gl, view, d, X, light);
    gl.sprite(view, s, fr, { x: X.c[0], y: X.c[1], sx: X.sx, sy: X.sy, turn: T.turn, pivot: p, bend: [T.lean.x, 0, 0, 0], fat: BELLY[T.set] && T.fat.x > 0.02 ? [0.30 * T.fat.x, ...BELLY[T.set]] : null }, light, { alpha: T.alpha, dip: T.dip === null ? -9 : ((T.dip - X.y) / X.sy - fr[6]) / (fr[7] - fr[6]) + (T.slip ? 100 : 0), tint: T.tint ?? WHITE, wash: fire ? [...FLAME, T.set === 'fire_water' ? 0.62 * clamp(1 - T.i / 4) : 0.62] : T.paint, flash: [S.flash.x, S.flash.x * 0.9, S.flash.x * 0.7], bites: T.bites, flesh: T.flesh ?? WHITE });
    if (T.set === 'dung') drawFace(gl, view, T, X, p, light);
    if (T.mouth !== null && T.jaw && has('mouth')) { const [lx, ly, ms, side] = T.jaw, m = art.sets[side ? 'jaw' : 'mouth']; stick(gl, view, T, X, p, m, Math.round(side ? T.mouth * 0.8 : T.mouth), lx, ly, ms, light); }      // 옆을 보는 짐승은 턱이 벌어진다
    for (const d of T.deco) if (!d.back) drawDeco(gl, view, d, X, light);
  };
  /** 물건의 한 부분만 앞에 선 것보다 앞에 그린다. 뒤에서 안아 주는 두 팔이 이렇게 친구 앞으로 감긴다 */
  const drawOver = (gl, view, T) => { const was = [T.set, T.i, T.deco]; [T.set, T.i, T.deco] = [T.over.set, T.over.i, []]; S.drawThing(gl, view, T); [T.set, T.i, T.deco] = was; };
  /** 가방은 무언가를 삼키면 볼록해졌다가 꺼진다 */
  const plump = () => { const { sx, sy } = poke(bag.q), k = clamp(bag.full.x, -0.3, 1); return { sx: sx * (1 + 0.24 * k), sy: sy * (1 + 0.12 * k) }; };
  /** 물건 하나를 가방에 넣는다. 여럿이면 하나씩 차례로 뛰어든다 */
  S.pack = async (T, spin = 0) => { await T.tuck([bag.x + 0.005, bag.y + 0.222], { late: 0.13 * S.things.filter((o) => o !== T && o.slip).length, spin }); T.hidden = true; bag.full.kick(17); bag.q.kick(-6); sound('plop', { gain: 0.6, rate: 1.1 }); S.steam(bag.x, bag.y + 0.28, 2, { size: 0.12, spread: 0.04, rise: 0.2, life: 0.7 }); };
  const drawActor = (gl, view, A) => {
    const s = art.sets[A.set]; if (A.hidden) return; if (!s) { art.want(A.set); return; } const i = Math.max(0, s.poses.indexOf(A.pose)), sq = poke(A.q), flat = Math.max(0.10, A.flat.x), jig = A.shake > 0 ? Math.sin(A.shake * 70) * 0.014 : 0, y = A.y + (A.float ? A.float + Math.sin(beats * 0.30) * 0.012 : 0), X = { x: A.x + jig, y, sx: sq.sx * A.face * A.size * (A.fat.x > 1 ? 1 + (A.fat.x - 1) * 0.22 : A.fat.x) / Math.sqrt(clamp(flat, 0.30, 2)), sy: sq.sy * A.size * flat, z: A.size, base: 0, turn: A.roll }, mid = A.roll ? 0.30 : 0, big = A.fat.x > 1 ? 1 + (A.fat.x - 1) * 0.22 : A.fat.x, light = S.alleyLight(A.x, A.roll, s.self ? WHITE : null); X.c = [X.x, y + mid * X.sy];
    gl.sprite(view, s, s.f[i], { x: X.c[0], y: X.c[1], sx: X.sx, sy: X.sy, bend: [A.bend.x, 0, 0, 0], turn: A.lean + A.roll, pivot: [0, mid], fat: A.fat.x > 1.01 ? [A.fat.x / big - 1, ...(BELLY[A.set] ?? [0.2, 0.3])] : null }, light, { tint: A.tint ?? WHITE, wash: A.paint ?? null }); for (const d of A.deco) drawDeco(gl, view, d, X, light);
  };
  /** 몽글의 머리 위에 떠오른 생각: 솜 구름 안에 찾는 물건이 있고, 그 옆에 그 물건을 부르는 글자가 줄에 걸린 것과 같은 꼴로 짜여 있다. 이제 놓을 글자는 콩콩 뛴다 */
  const PUFFS = { one: [[-0.13, 0.0, 0.26, 0.4], [0.13, 0.01, 0.26, 2.1], [0, 0.08, 0.27, 4.0], [0, -0.06, 0.26, 5.2]], two: [[-0.25, 0.0, 0.25, 0.4], [0.25, 0.01, 0.25, 2.1], [-0.10, 0.07, 0.27, 4.0], [0.10, 0.07, 0.27, 0.9], [-0.09, -0.07, 0.26, 5.2], [0.11, -0.06, 0.26, 3.3]] };
  const drawWish = (gl, view, v) => {
    const w = S.wish, k = w.k.x, s = art.sets[w.set], p = art.sets.puff, x0 = M.x + 0.02, x = w.word ? Math.max(x0 + 0.06, v.left + 0.53) : x0, y = M.y + 0.98 + Math.sin(beats * 0.22) * 0.010, soft = S.tableLight(0, 1.1), cloud = { tint: [0.50, 0.60, 0.92], alpha: 0.96 }; if (!p) return;
    for (const [dx, dy, r] of [[0.02, -0.33, 0.07], [0.0, -0.25, 0.11]]) gl.sprite(view, p, p.f[0], { x: x0 + dx, y: y + dy, sx: r / 0.25 * k, sy: r / 0.25 * k, turn: dx * 40 }, soft, cloud);
    for (const [dx, dy, r, a] of PUFFS[w.word ? 'two' : 'one']) gl.sprite(view, p, p.f[0], { x: x + dx * k, y: y + dy * k, sx: r / 0.25 * k, sy: r / 0.25 * k, turn: a }, soft, cloud);
    if (w.word) for (const g of glyphs(w.word)) {
      const low = art.sets[g.low], q = low ?? art.sets[g.name]; if (!q) continue; const hot = g.slot === w.next ? Math.abs(Math.sin(beats * 0.26)) : 0, z = 0.41 * k * (1 + 0.12 * hot), gx = x + (0.205 + g.x * 0.41) * k, gy = y + (0.005 + g.y * 0.41 + 0.018 * hot) * k, to = { x: gx, y: gy, sx: z * (low ? 1 : g.sx), sy: z * (low ? 1 : g.sy) };
      gl.sprite(view, q, q.f[0], { ...to, x: gx + 0.005, y: gy - 0.012 }, lit(0, []), { blur: 1.3, tint: [0.02, 0.03, 0.10], alpha: 0.5 }); gl.sprite(view, q, q.f[0], to, S.tableLight(0, 2.0), { tint: w.next && g.slot !== w.next ? [0.62, 0.66, 0.80] : [1.06, 1.0, 0.92], flash: hot ? [hot * 0.55, hot * 0.40, hot * 0.20] : undefined });
    }
    if (!s) return; const f = s.f[0], [bw, bh, bx] = w.word ? [0.33, 0.33, x - 0.20 * k] : [0.42, 0.36, x], z = Math.min(bw / (f[5] - f[4]), bh / (f[7] - f[6])) * k, at = { x: bx - (f[4] + f[5]) / 2 * z, y: y + 0.01 - (f[6] + f[7]) / 2 * z, sx: z, sy: z }, fire = w.set === 'i_fire';
    gl.sprite(view, s, f, { ...at, x: at.x + 0.006, y: at.y - 0.014 }, lit(0, []), { blur: 1.4, tint: [0.02, 0.03, 0.10], alpha: 0.45 }); gl.sprite(view, s, f, at, fire ? lit(0, [], SELF.fire) : S.tableLight(0, 2.1), { tint: [0.92, 0.94, 1.06], wash: fire ? [...FLAME, 0.62] : null });
  };
  /** 머리가 핑 돈다: 노란 솜 셋이 머리 위를 돌다가 사라진다 */
  const drawDizzy = (gl, view, q) => { const p = art.sets.puff, [x, y, w] = q.at(); if (!p) return; const k = clamp(q.t / 0.15) * clamp((q.s - q.t) / 0.25); for (let i = 0; i < 3; i += 1) { const a = beats * 0.62 + i * TAU / 3; gl.sprite(view, p, p.f[0], { x: x + Math.cos(a) * w, y: y + Math.sin(a) * 0.045, sx: (0.18 + 0.05 * Math.sin(a)) * -1 * k, sy: (0.18 - 0.05 * Math.sin(a)) * k, turn: a }, S.tableLight(0, 1.5), { tint: [1, 0.66, 0.10] }); } };
  S.spin = (at, s = 1.2) => { S.dizzy.push({ at, s, t: 0 }); };
  /** 떠올린다. word를 주면 그 글자까지 보이고, next는 이제 놓을 자리다. 비우면 스르르 걷힌다 */
  S.think = (set, word = null, next = null) => { const w = S.wish; if (set) { Object.assign(w, { set: `i_${set}`, word, next }); art.want(w.set); } w.k.to = set ? 1 : 0; };
  S.draw = (gl, view, v, plate) => {
    const f = flame(), sh = art.shades;
    gl.shadeBegin();
    const shade = (name, x0, x, lift, w = 1, dark = 1, mask = [1, 1, 1, 1], y = 0) => sh[name] && gl.shade(view, sh[name], { x: x - x0 + (w === 1 ? 0 : x0), y, sx: w, sy: 1, pivot: w === 1 ? [0, 0] : [x0, 0] }, mask, dark * clamp(1 - lift * 2, 0.3, 1));
    if (!M.hidden) { if (M.size === 1) shade('shade-mongle', HOME.mongle[0], M.x, M.y - M.y0); else shade('shade-mongle', HOME.mongle[0], M.x, M.y - M.y0, M.size * 0.999, 1, [1, 1, 1, 1], M.y0 - HOME.mongle[1]); } if (bag.on) shade('shade-bag', HOME.bag[0], bag.x, 0); for (const A of S.people) if (A !== M && !A.hidden) shade('shade-mongle', HOME.mongle[0], A.x, A.y - A.y0 + A.float * 0.8, 0.999 * (A.wide ?? 1));
    for (const T of S.things) { if (!T.frame() || T.on) continue; const [w, dark] = SHADOW[T.set] ?? SHADOW[T.set.split('_')[0]] ?? [1, 1], air = T.path?.air || T.slip; if (dark) shade('shade-thing', STAGE, T.x.x, T.lift + (air ? T.y.x + 0.1 : 0), w * T.size.x * (T.slim?.[0] ?? 1) * 0.999, dark * T.alpha, [1, 1, 0, 1], air ? 0 : T.y.x); }
    const lamps = Object.keys(SIGNS), to = ([a, b, c, d, l, r]) => [(a - v.left - l * BLUR / 2) / v.w, (b - v.left + r * BLUR / 2) / v.w, (c - v.top + v.h) / v.h, (d - v.top + v.h) / v.h];
    gl.plate(plate, crop(v), S.light(), lamps.some((n) => signs[n].x > 0.01) ? { box: lamps.flatMap((n) => to(SIGNS[n])), soft: lamps.flatMap((n) => SIGNS[n].slice(4).map((on) => (on ? BLUR / v.w : 0.012))), k: lamps.map((n) => Math.max(0, signs[n].x) * (0.96 + 0.04 * flick[0])) } : null, S.pane && { box: [(S.pane.box[0] - v.left) / v.w, (S.pane.box[1] - v.left) / v.w, (S.pane.box[2] - v.top + v.h) / v.h, (S.pane.box[3] - v.top + v.h) / v.h], soft: [0.16 / v.w, 0.16 / v.h], col: COL.win.map((c) => c * S.pane.k * (0.80 + 0.24 * flick[1])) });
    for (const n of lamps) if (signs[n].x > 0.01) { const [a, b, c, d] = SIGNS[n]; gl.dot(view, (a + b) / 2, (c + d) / 2, (b - a) * 1.3, (d - c) * 1.5, COL.lamp, 0.040 * signs[n].x, 2.2, 1); }
    if (S.stars.x > 0.01) for (let i = 0; i < 26; i += 1) { const a = (i * 0.618) % 1, b = (i * 0.377) % 1; gl.dot(view, -3 + a * 6, 1.78 + b * 0.36, 0.010, 0.010, [2.4, 2.6, 3.2], S.stars.x * (0.5 + 0.5 * Math.sin(beats * 0.4 + i)), 1.4, 1); }
    if (stitch.x > 0.01 && has('stitch')) { const s = art.sets.stitch, k = stitch.x * (0.72 + 0.28 * Math.sin(beats * 0.55)); gl.sprite(view, s, s.f[0], {}, lit(0, [], [k * 1.5, k * 1.25, k * 0.85]), { alpha: clamp(stitch.x) }); }
    S.under?.(gl, view);
    // 뒤에 선 것부터 그린다
    const line = [...S.things.map((T) => [T.depth(), () => S.drawThing(gl, view, T)]), ...S.things.filter((T) => T.over && !T.hidden).map((T) => [T.over.z, () => drawOver(gl, view, T)]), ...S.people.map((A) => [A.z ?? A.y0 - 0.013, () => drawActor(gl, view, A)]), [bag.y, () => { const s = art.sets.bag; if (s && bag.on) gl.sprite(view, s, s.f[bag.burnt ? 1 : 0], { x: bag.x, y: bag.y + (bag.roll ? 0.13 : 0), ...plump(), turn: bag.roll, pivot: [0, bag.roll ? 0.13 : 0] }, S.alleyLight(bag.x, bag.roll)); }]];
    for (const q of S.extra) line.push([q.z, () => q.draw(gl, view)]);
    for (const z of new Set(bits.map((b) => b.deep).filter(Boolean))) line.push([z, () => S.drawBits(gl, view, false, f, false, z)]);      // 깊이를 정해 준 김은 그 자리에 선 것들 사이에서 그린다
    S.drawBits(gl, view, false, f, true); for (const [, go] of line.sort((a, b) => b[0] - a[0])) go();
    if (S.wish.k.x > 0.02) drawWish(gl, view, v);
    for (const q of S.dizzy) drawDizzy(gl, view, q);
    S.drawBits(gl, view, false, f);
    const fx = S.fireX;
    if (f > 0.02) gl.dot(view, fx, 0.34, 0.95, 0.85, [COL.fire[0], COL.fire[1] * 0.9, COL.fire[2]], 0.050 * f, 2.2, 1);
    if (on('lamp') > 0.02) gl.dot(view, HOME.lamp[0], HOME.lamp[1], 0.34, 0.34, COL.lamp, 0.16 * on('lamp'), 2.4, 1);
    if (on('door') > 0.02) gl.dot(view, STAGE, 0.55, 0.7, 0.8, COL.door, 0.05 * on('door'), 2, 1);
  };
  /** 공중에 뜬 것이 받는 빛: 불은 아래에서, 등은 왼쪽 위에서 온다 */
  const glowing = (b) => (b.cloud ? on('door') * 1.5 * Math.exp(-(((b.x - STAGE) / 0.34) ** 2)) * smooth(0.10, 0.35, b.y) * (1 - smooth(1.0, 1.35, b.y)) : 0);
  const air = (b, f) => { const dx = STAGE - b.x, k = 1.1 / (0.6 + Math.hypot(dx, b.y - 0.2) * 1.3); return lit(b.cloud ? 0 : b.turn, [...night(0.92), [-0.6, 0.8, 0.4, COL.lamp, on('lamp') * 0.8], [dx || 0.1, 0.15 - b.y, 0.35, COL.fire, f * k], [0.3, 0.3, 0.5, COL.door, on('door') * 0.6], [0, 0.4, 1, COL.door, glowing(b)], [0, 1, 0.8, COL.plain, b.cloud ? 0.24 : 0.10]]); };
  S.drawBits = (gl, view, front, f = 0, back = false, deep = null) => {
    const s = art.sets.puff;
    for (const b of bits) {
      if (b.age < 0 || Boolean(b.front) !== front || Boolean(b.back) !== back || (b.deep ?? null) !== deep) continue; const k = b.age / b.life;
      if (b.kind === 'spark' || b.kind === 'fly') { const a = b.kind === 'fly' ? 1 : 1 - k * k; gl.dot(view, b.x, b.y, b.r * 3.2, b.r * 3.2, b.col, 0.16 * a, 2, 1); gl.dot(view, b.x, b.y, b.r, b.r, b.col, a, 0, 1); continue; }
      if (b.kind === 'jet') {
        const a = clamp((b.age - b.s) / b.fly), z = clamp(b.age / b.fly); if (z - a < 0.03) continue; const vx = (b.to[0] - b.from[0]) / b.fly, vy = (b.to[1] - b.from[1]) / b.fly + 2.1 * b.fly, light = S.alleyLight(b.x);
        const at = (u, o) => { const q = u * b.fly, dy = vy - 4.2 * q, l = Math.hypot(vx, dy) || 1, w = (o * 0.017 + 0.012 * Math.sin(u * 15 - b.age * 30 + o * 2)) * smooth(0, 0.25, u); return [b.from[0] + vx * q - dy / l * w, b.from[1] + vy * q - 2.1 * q * q + vx / l * w]; };
        for (const [i, o] of [-1, 1, 0].entries()) gl.rope(view, Array.from({ length: 26 }, (_, n) => at(mix(a, z, n / 25), o)), [0.030, 0.028, 0.019][i], b.col[i], light, 13);
        if (s) for (const u of [a, z]) for (const [i, o] of [-1, 1].entries()) { const [x, y] = at(u, o); gl.sprite(view, s, s.f[0], { x, y, sx: 0.28, sy: 0.28, turn: b.age * 9 + i }, light, { tint: b.tint }); } continue;      // 양 끝은 방울로 둥글린다
      }
      if (b.kind === 'prop') { const q = art.sets[b.set]; if (!q) continue; const e = q.f[0], z = b.s / Math.max(e[5] - e[4], e[7] - e[6]) * (1 - smooth(0.86, 1, k)), fire = b.set === 'i_fire'; gl.sprite(view, q, e, { x: b.x, y: b.y + b.s * 0.35, sx: z, sy: z, turn: b.turn, pivot: [(e[4] + e[5]) / 2, (e[6] + e[7]) / 2] }, fire ? lit(0, [], SELF.fire) : air(b, f), { wash: fire ? [...FLAME, 0.62] : null }); continue; }
      if (b.kind === 'note') { const q = art.sets[b.set]; if (!q) continue; const e = q.f[0], z = b.s / (e[7] - e[6]) * smooth(-0.02, 0.14, k), a = 1 - smooth(0.62, 1, k), g = 1.5; gl.sprite(view, q, e, { x: b.x, y: b.y, sx: z, sy: z, turn: b.turn + 0.22 * Math.sin(b.age * 3.4 + b.sway), pivot: [(e[4] + e[5]) / 2, (e[6] + e[7]) / 2] }, lit(0, [], [b.col[0] * g, b.col[1] * g, b.col[2] * g]), { alpha: a }); gl.dot(view, b.x, b.y, b.s * 1.1, b.s * 1.1, b.col, 0.10 * a, 2.2, 1); continue; }
      if (b.cloud && has('wisp')) { const w = art.sets.wisp, i = Math.min(w.n - 1, Math.floor(k * w.n)), z = b.s * (0.72 + 0.7 * k) / 0.30; gl.sprite(view, w, w.f[i], { x: b.x, y: b.y, sx: z * (b.turn > Math.PI ? -1 : 1), sy: z, turn: Math.sin(b.turn) * 0.35 + b.spin * k * 0.5 }, air(b, f), { tint: b.tint, alpha: 0.74 * smooth(0, 0.16, k) * (1 - 0.75 * smooth(0.45, 1, k)) }); continue; }
      if (b.tuft && has('wisp')) { const w = art.sets.wisp, z = b.s * (b.fall ? 1 : 1 - smooth(0.6, 1, k)) / 0.15; if (z > 0.02) gl.sprite(view, w, w.f[Math.min(b.tuft, w.n - 1)], { x: b.x, y: b.y, sx: z * (b.slim?.[0] ?? 1), sy: z * (b.slim?.[1] ?? 1), turn: b.turn }, front ? S.tableLight(b.turn) : air(b, f), { tint: b.tint }); continue; }      // 양모 부스러기는 동그랗지 않다. slim이면 솔잎처럼 가늘다
      if (!s) continue; const z = b.s * (b.cloud ? smooth(-0.05, 0.22, k) * (1 - smooth(0.45, 1, k)) * 1.35 : b.fall || b.solid ? 1 : 1 - smooth(0.6, 1, k)) / 0.25; if (z < 0.004) continue;
      gl.sprite(view, s, s.f[0], { x: b.x, y: b.y, sx: z, sy: z, turn: b.turn }, front ? S.tableLight(b.turn) : air(b, f), { tint: b.tint });
    }
  };
  return S;
}
