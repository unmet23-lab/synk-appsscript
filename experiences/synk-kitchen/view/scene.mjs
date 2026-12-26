// 포장마차 한 자리. 무대, 냄비, 그릇, 손님, 손에 든 물건을 모두 갖고 있고, 규칙(core/night.mjs)이 알려 준 일을 눈앞에서 일어나게 한다.
import { Stream } from './stream.mjs';
import { Stage, loadBitmap } from './stage.mjs';
import { ALWAYS, grab, spoil } from '../net.mjs';
import { Pot } from './pot.mjs';
import { Models, Props, M, lathe } from './mesh.mjs';
import { Heap, growOf } from './food.mjs';
import { Guest, Spring, guestProgram, loadGuest } from './guest.mjs';
import { Air, CLEAR } from './air.mjs';

const PI = Math.PI, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, R = Math.random, rnd = (a, b) => a + (b - a) * R();
const E = { out: (t) => 1 - (1 - t) ** 3, in: (t) => t * t * t, io: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2), line: (t) => t };

/** 넓은 화면의 상판에 구워 둔 주전자 자리와 돌아간 만큼(bake/shop.py의 dress). 부을 때 이것이 그대로 날아온다 */
const HOME = [-1.90, 0.545, 0], TURN = -PI / 18, BRASS = [1.0, 0.925, 0.80];
/** 통에서 집히는 것의 생김 */
const PICK = {
  tteok: { mesh: ['tteok0', 'tteok1', 'tteok2'], z: 0.10, u: { uRough: 0.44, uSss: 0.6, uWet: 0.05 } },
  eomuk: { mesh: ['eomuk0', 'eomuk1', 'eomuk2'], z: 0.10, skin: 'eomuk', u: { uRough: 0.40, uSss: 0.3 } },
  ramyeon: { mesh: ['ramyeon'], z: 0.12, u: { uRough: 0.5, uSss: 0.4 } },
  egg: { mesh: ['shell0', 'shell1'], z: 0.13, u: { uRough: 0.42, uSss: 0.35 } },
};
/** 파 한 대의 빛깔: 0 뿌리 쪽 흰 데, 1 잎 끝 */
const LEEK = [[0, [0.93, 0.91, 0.82]], [0.16, [0.965, 0.957, 0.91]], [0.36, [0.875, 0.918, 0.733]], [0.52, [0.576, 0.749, 0.361]], [0.70, [0.306, 0.553, 0.192]], [1, [0.184, 0.427, 0.153]]];
const leekColor = (t) => { for (let i = 1; i < LEEK.length; i++) if (t <= LEEK[i][0]) { const [a, p] = LEEK[i - 1], [b, q] = LEEK[i]; return mix3(p, q, (t - a) / (b - a)); } return LEEK.at(-1)[1]; };
/** 고추장 숟갈 수 → 국물의 진하기 */
export const redOf = (n) => (n ? 0.30 + 0.25 * n : 0);
const SAUCE = (c) => { const K = [[0, [0.62, 0.30, 0.085]], [0.10, [0.72, 0.088, 0.010]], [0.35, [0.72, 0.088, 0.010]], [0.65, [0.54, 0.034, 0.0052]], [1.05, [0.385, 0.0165, 0.0034]], [1.7, [0.21, 0.0078, 0.0024]]]; for (let i = 1; i < K.length; i++) if (c <= K[i][0]) return mix3(K[i - 1][1], K[i][1], clamp((c - K[i - 1][0]) / (K[i][0] - K[i - 1][0]))); return K.at(-1)[1]; };
const PASTE = { uRough: 0.13, uWet: 1, uSss: 0.25 };
/** 쇠붙이에 비치는 바닥의 빛깔(선형): 나무 도마, 스테인리스 조리대 */
const BOARD = [0.235, 0.185, 0.135], STEEL = [0.20, 0.21, 0.23], BRINE = [0.30, 0.25, 0.165];
/** 국자의 크기 */
const FLAT = [0, 0, 0, 0], LADLE = 1.70, YAW = -1.0, LEAN = 0.35;
/** 뜰 때의 국자 크기, 국자에 담긴 건더기의 크기(냄비 속을 1로), 국자 속 받침의 깊이와 넓이 */
const DIP = 2.02, SPOON = 0.85, NEST = -0.045, NESTR = 0.200;
/** 나중에 여는 통. 처음에는 뚜껑이 덮여 있다 */
export const LATER = new Set(['egg', 'ramyeon']);
/** 먹을 때 그릇이 눈을 가리는 손님은 그릇과 손을 이만큼 낮춘다: [선반 위 높이, 화면에서의 몫] */
/** 한 입이 들어가는 자리: [앞뒤, 높이]. 입은 없으니 얼굴 가운데 조금 아래다 */
const MOUTH = { yuzu: [1.30, 0.42], bito: [1.28, 0.575], moru: [1.24, 0.465], noya: [1.30, 0.625], mongle: [1.30, 0.435], solio: [1.26, 0.475] };
/** 꼬치의 길이, 저마다 쥐는 자리(끝에서 손잡이 쪽으로) */
const PICKL = 0.54, GRIP = { yuzu: 0.67, bito: 0.76, moru: 0.80 };
const unit = (v) => { const l = Math.hypot(...v) || 1e-6; return v.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** a에서 본 b의 자리 */
const rel = (a, b) => { const o = new Float32Array(16); o[15] = 1; const k = [0, 4, 8].map((c) => 1 / (a[c] ** 2 + a[c + 1] ** 2 + a[c + 2] ** 2)), d = [b[12] - a[12], b[13] - a[13], b[14] - a[14]]; for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) { const v = c < 3 ? [b[c * 4], b[c * 4 + 1], b[c * 4 + 2]] : d; o[c * 4 + r] = (a[r * 4] * v[0] + a[r * 4 + 1] * v[1] + a[r * 4 + 2] * v[2]) * k[r]; } return o; };
const WATER = 0.046, CHOP = 0.042;
/** 파 한 대에서 나오는 조각. 한 번 누르면 칼이 두 번 닿는다 */
/** 통 뒤로 나온 잎 두 묶음: 통 가운데에서 잰 왼쪽과 오른쪽 끝, 통 끝에서 더 나간 길이, 잎 끝의 높이 */
const LEAVES = [[-0.255, 0.004, 0.045, 0.18], [0.012, 0.185, 0.010, 0.165]];
const CUTS = 24, SLOPE = 1.2, SLANT = Math.atan(SLOPE);

/** 재료의 모형과 어묵 껍질. 첫 그림이 선 뒤에 싣는다 */
export const FOOD = ['food.json', 'food.bin', 'eomuk_skin.webp'];

export class Scene {
  constructor(canvas, { calm = false, on = () => {}, base = 'assets', get = grab } = {}) { this.canvas = canvas; this.get = get; this.calm = calm; this.on = on; this.base = base; this.t = 0; this.jobs = []; this.fly = []; this.hold = new Map(); this.lit = {}; this.q = 1; this.count = 0; this.eating = false; this.ready = false; }

  /** 색을 맞추는 표(32칸의 세제곱, 세 색). 길이가 다르면 한 번 더 받고, 그래도 다르면 서지 않는다 */
  async lut(tries) { const url = `${this.base}/lut.bin`; for (let i = 0; ; i++) { const a = new Uint8Array(await this.get(url, 'arrayBuffer', tries)); if (a.length === 32 ** 3 * 3) return a; if (i) throw new Error('깨졌다: ' + url); spoil(url); } }

  /** 그림판을 놓는다. 무대를 짓다 넘어졌어도 연 것은 놓는다 */
  close() { if (this.st) this.st.G.dispose(); else if (this.opened) this.canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); }

  /** 첫 그림에 드는 것만 싣는다: 구운 판과 빛, 처음부터 놓여 있는 손님(전화기). 셰이더부터 짓기 시작해 두고 그림을 받는다 */
  async load({ key, who = [], tries = 4 } = {}) {
    this.opened = true; const b = this.base, st = this.st = new Stage(this.canvas, key[0] === 'w', this.get), { G } = st, early = who.length ? [...G.programs, guestProgram(G)] : [...G.programs]; this.full = false;
    const [l] = await Promise.all([this.lut(tries), st.load(key, b, tries), G.ready(early)]); st.post.tone(l); st.use(key); const { s } = st; this.models = new Models(G); this.skins = { eomuk: null }; this.props = new Props(G); this.air = new Air(st);
    const P = s.pan; this.pot = new Pot(G, { x: P.x, y: P.y, floor: P.floor, base: P.base, top: P.top, h: P.h }, { size: 1024 }); this.heap = new Heap(this.pot, this.models, this.skins);
    const W = s.bowl; this.bowlAt = [W.x, W.y, W.z + 0.006]; this.dish = new Pot(G, { x: W.x, y: W.y, floor: this.bowlAt[2] + W.floor, base: W.base * 1.02, top: W.top, h: W.h }, { size: 512, sim: 128, dye: 128 }); this.dishHeap = new Heap(this.dish, this.models, this.skins, R, { f: 0.80, R: W.base * 1.32 });
    this.guests = {}; await this.more(who, tries); for (const w of who) if (!this.guests[w]) throw new Error(`첫 그림에 드는 ${w} 그림을 받지 못했다`);
    this.L = { night: new Spring(0.86, 40, 12), bulbs: new Spring(0, 90, 12), flame: new Spring(0, 60, 10), fire: new Spring(0, 80, 12) }; this.bulbTo = [0, 0, 0]; this.bulbNow = [0, 0, 0]; this.lids = {}; for (const t of s.trays) { this.lids[t.name] = LATER.has(t.name) ? 0 : 1; this.lit[t.name] = { x: 0, to: 0 }; } for (const n of ['bowl', 'cup', 'knob']) this.lit[n] = { x: 0, to: 0 };
    this.turn = new Spring(0, 420, 26); this.near = new Spring(1, 22, 9.4); this.nearAt = [0, 1.5, 0.45]; this.bowl = { o: [0, 0, 0], to: [0, 0, 0], hop: new Spring(0, 260, 13), on: 1 }; this.cup = { o: [0, 0, 0], tilt: 0, fade: 1, hop: new Spring(0, 260, 13) };
    this.board = { k: new Spring(0, 210, 22), open: false, cut: 0, slices: [], knife: 1, last: -9, yaw: 0, away: 0 }; this.ladle = { on: 0, p: [1.4, -0.2, 1.0], yaw: -0.9, roll: 0, pitch: 0, sauce: 0, s: LADLE, want: null, next: 0 }; this.nest = new Heap({ geo: { base: NESTR }, level: 0, thick: 0.7, flow: { u: 0, v: 0, at: () => 0 } }, this.models, this.skins, R, { f: SPOON, R: NESTR }); this.pick = { on: 0, load: [], tip: [0, 0, 0], d: [0, 0, 1], w: 0 }; this.lumps = []; this.low = 0; this.lowTo = 0; this.melt = 0; this.bowl.clean = true; this.red = 0; this.spoons = 0; this.cook = 0; this.heat = 0; this.wind = 0; this.fireK = 0; this.dim = 1; this.flash = 0; this.reset(true); return this;
  }

  /** 첫 그림이 보인 뒤에 마저 갖춘다: 국물과 재료와 김. 다 되면 full이 참이 되고, 빈 냄비에 육수가 차오른다 */
  async fill(who = []) {
    const b = this.base, { G } = this.st, need = [...Object.values(this.pot.S), this.props.pr, ...Object.values(this.air.pr), guestProgram(G)], food = () => this.get(`${b}/${FOOD[1]}`, 'arrayBuffer', ALWAYS);
    const [head, bin, skin] = await Promise.all([this.get(`${b}/${FOOD[0]}`, 'json', ALWAYS), food(), loadBitmap(`${b}/${FOOD[2]}`, this.get, ALWAYS), G.ready(need), this.more(who)]); if (this.gone) return;
    try { this.models.fill(head, bin); } catch { spoil(`${b}/${FOOD[1]}`); const all = await food(); if (this.gone) return; this.models.fill(head, all); }          // 잘려서 온 모형은 한 번 더 받는다
    this.skins.eomuk = G.image(skin, { flip: false, mips: true }); skin.close?.(); await new Promise((ok) => setTimeout(ok)); if (this.gone) return; this.warm(); this.full = true; this.pot.fade = 0; this.tween(0.5, (t) => { this.pot.fade = t; });
  }
  /** 셰이더는 처음 그리는 순간에 마저 지어지며 화면을 붙든다. 그 순간이 놀이 도중에 오지 않게, 내보이지 않는 판에 하나씩 미리 그려 둔다 */
  warm() {
    const { st, pot, dish, air, props, models } = this, { G, cam, fit } = st, P = st.s.pan; air.start(); pot.live = dish.live = true; pot.clear(); dish.clear(); const T = models.get('tteok0'), at = M.trs([0, 0, 0.05]), k = this.skins.eomuk;
    pot.bubble(0, 0, 0.05, 1); pot.flakesTo(1); pot.spill(0, 0, 0.1, 0); pot.level = WATER; pot.update(1 / 60); pot.compose([{ mesh: T, m: at }]); st.begin(0); air.snow(1); pot.draw(cam, fit, st.light, { plate: st.panPlate(pot.bounds(cam)), plateBox: st.panBox, rim: st.rim }); props.draw([{ mesh: T, m: M.trs([P.x, P.y, 0.6]), u: {}, skin: k }], cam, fit, st.light); air.fire([0, 0, 0.1, 0.1], 0.5); air.wisp(0.5, 0.5, 0.05, 0.1); air.steam(); air.splash([P.x, P.y, 0.6], 1, [1, 1, 1], 0.1); air.drawDrops();
    air.wisps.length = 0; air.drops.length = 0; pot.bubbles.length = 0; pot.flakesTo(0); pot.compose([]); G.to(null); this.reset(true);
  }

  /** 손님의 그림을 더 받는다. 줄이 끊겼으면 돌아올 때까지 받고, 파일이 아예 없는 손님만 false로 남는다 */
  async more(who, tries = ALWAYS) { await Promise.all(who.filter((w) => !(w in this.guests)).map(async (w) => { this.guests[w] = null; this.guests[w] = await loadGuest(this.st.G, this.base, w, this.get, tries).catch((e) => { if (!this.gone) console.error(e); return false; }); })); }

  /** 통의 앞쪽 끝. 화면 아래로 잘리면 안 된다 */
  get trayEnd() { return Math.min(...this.st.s.trays.map((t) => t.y - t.d / 2)) - 0.03; }

  /** 이미 받아 둔 다른 비율의 판으로 바꾼다 */
  layout(key) { const { st } = this; if (st.key === key) return; st.use(key); if (this.guest) this.guest.key = null; }

  // ───── 때맞춰 할 일
  /** 몸짓의 시간표. 앞일에 이어 부르면 앞일이 끝났어야 할 때부터 잰다. 화면이 느린 기기에서 몸짓이 이어질수록 늦어지지 않는다 */
  get now() { return this.due ?? this.t; }
  after(t, fn) { this.jobs.push({ at: this.now + t, fn }); }
  tween(dur, fn, done) { this.jobs.push({ from: this.now, dur, run: fn, done }); }

  reset(quiet = false) { const { pot, heap } = this; this.eating = false; heap.items.length = 0; pot.clear(); pot.level = this.empty ? 0 : WATER; pot.thick = 0; pot.cook = 0; pot.resid = 0; pot.boil = 0; pot.fade = 1; pot.avg = [0, 0, 0]; pot.mix = 1; pot.update(1 / 60); this.red = 0; this.spoons = 0; this.cook = 0; this.out = 0; this.filling &&= !!this.empty; this.lumps = []; this.melt = 0; this.lowTo = 0; if (this.nest) this.nest.items.length = 0; this.dish.clear(); this.dish.level = 0; this.dish.resid = 0; this.dish.cook = 0; this.dish.avg = [0, 0, 0]; this.dishHeap.items.length = 0; if (!quiet) this.ripples(0, 0, 3); }
  /** 재료가 움직이거나 손님이 먹는 중이다. 그사이에는 담지 않고, 손님의 말도 기다린다 */
  get busy() { const b = this.board; return this.eating || this.fly.some((f) => f.mode !== 'gone' && f.mode !== 'back' && f.mode !== 'nudge') || b.slices.length > 0 || b.sweeping || (b.open && this.t - b.last < 0.9); }
  ripples(x, y, n) { for (let i = 0; i < n; i++) this.pot.ripple(x + rnd(-0.2, 0.2), y + rnd(-0.2, 0.2), rnd(0.06, 0.12), rnd(-0.02, 0.02)); }

  /** 문을 열기 전에는 빈 냄비다 */
  dry() { this.empty = true; this.kettle = null; this.filling = false; this.pot.level = this.pot.resid = 0; }
  /** 문이 열리면 양은 주전자가 와서 맑은 육수를 붓는다. 손님은 물이 얼추 찬 뒤에 온다 */
  pourIn() {
    if (!this.empty) return; this.filling = true; if (!this.full) { this.after(0.05, () => this.pourIn()); return; }
    const { pot } = this, P = this.st.s.pan, at = [P.x - 0.67, P.y + 0.19, 0.80], home = this.st.wide && this.st.s.spotS ? HOME : null, from = home ?? [at[0] - 1.2 - (this.st.out - 1) * (this.st.wide ? 2.6 : 1.3), at[1] + 0.2, at[2] + 0.4], K = this.kettle = { p: [...from], tilt: 0, yaw: home ? TURN : -0.30, home, k: home ? 0 : 1 }, seg = (t, a, b) => clamp((t - a) / (b - a)), T = home ? 2.42 : 2.05; let sent = false, beat = 1, down = false; this.empty = false; pot.clear(); pot.level = 0;
    this.tween(T, (x) => {
      const t = x * T, go = home ? E.io(seg(t, 0.03, 0.50)) : E.out(seg(t, 0, 0.44)), away = home ? E.io(seg(t, 1.60, 2.28)) : E.in(seg(t, 1.62, T)), s = go - away, up = seg(t, 1.44, 1.72); K.p = [0, 1, 2].map((i) => mix(from[i], at[i], s)); K.p[2] += 0.06 * E.io(up) * s + (home ? 0.16 * Math.sin(PI * s) : 0); K.yaw = home ? mix(TURN, -0.30, s) : -0.30; K.k = home ? Math.min(seg(t, 0, 0.07), 1 - seg(t, 2.32, T)) : 1; if (home && !down && t > 2.25) { down = true; this.on('kettle', {}); } K.tilt = 0.20 * E.io(seg(t, 0.10, 0.40)) + (0.70 + 0.08 * seg(t, 0.62, 1.44)) * E.io(seg(t, 0.38, 0.64)) - 0.80 * E.io(up); K.wob = 0.018 * Math.sin(t * 17) * seg(t, 0.5, 0.7) * (1 - up);
      if (!sent && t > 0.54) { sent = true; this.on('pour', {}); this.stream({ clear: true, dur: 0.94, r: 0.031, wide: 1.15, tint: [0.80, 0.66, 0.42], from: () => { const m = this.kettleM(), p = M.point(m, [0.424, 0, 0.351]); return { p, v: [m[0] * 0.30 + 0.16, m[1] * 0.30 - 0.05, -0.16], side: [-m[1], m[0], 0] }; }, floor: () => P.floor + 0.004 + pot.level, land: (p) => { pot.ring(p[0] - P.x, p[1] - P.y, 0.45); this.air.splash([p[0], p[1], P.floor + 0.03], 3, CLEAR, 0.5, P.floor); }, wet: (p, dt) => { const x = p[0] - P.x, y = p[1] - P.y; if (R() < dt * 46) { const a = R() * 6.283, r = 0.02 + 0.13 * R(); pot.ripple(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.9, rnd(0.032, 0.062), (beat = -beat) * rnd(0.0012, 0.0022)); } if (R() < dt * 6) { const a = R() * 6.283; pot.bubble(x + Math.cos(a) * 0.09, y + Math.sin(a) * 0.08, rnd(0.016, 0.030), rnd(0.25, 0.5)); } if (R() < dt * 5) this.air.splash([p[0], p[1], P.floor + pot.level + 0.01], 1, CLEAR, 0.42, P.floor); pot.flow.push(x, y, rnd(-0.9, 0.9), rnd(-0.9, 0.9), 0.16); } }); }
      const w = seg(t, 0.80, 1.62); if (this.filling || pot.level < WATER * 0.9) pot.level = Math.max(pot.level, WATER * Math.pow(w, 0.8)); if (t > 1.30) this.filling = false;
    }, () => { this.kettle = null; });
  }
  kettleM() { const K = this.kettle; return K ? M.mul(M.trs(K.p, [0, 0, K.yaw], 1), M.trs([0, 0, 0], [K.wob ?? 0, K.tilt, 0])) : M.id(); }

  /** 손님이 가면 냄비를 비운다: 큰 뚜껑이 옆에서 와 덮이고, 열리면 맑은 육수가 담겨 있다 */
  fresh() {
    const { pot } = this, P = this.st.s.pan; if (this.filling || (!this.heap.items.length && !this.spoons && this.cook < 0.05 && !this.out)) return; this.filling = true;
    const side = -this.ladleSide(), far = side * (this.st.wide ? 2.9 : 1.62) * this.st.out, z0 = P.floor + P.h + 0.012, L = this.cover = { p: [far, P.y, z0 + 0.4], r: [0, 0, 0] };
    this.tween(0.40, (t) => { const e = E.out(clamp(t / 0.86)), d = clamp((t - 0.58) / 0.42); L.p = [P.x + far * (1 - e), P.y, z0 + 0.30 * (1 - d * d) + 0.10 * (1 - e)]; L.r = [0, side * 0.34 * (1 - e) * (1 - d), 0]; }, () => {
      this.on('cover', {}); this.tween(0.26, (t) => { L.p = [P.x, P.y, z0]; L.r = [0.020 * Math.sin(t * 24) * (1 - t) ** 2, 0.012 * Math.sin(t * 31 + 1) * (1 - t) ** 2, 0]; }, () => {
        this.reset(true); this.filling = true; this.on('uncover', {}); const p = this.st.toPlateOf([P.x, P.y + 0.10, z0 + 0.05]), u = this.st.cam.scaleAt([P.x, P.y, z0]); this.air.puff(p[0], p[1], u * 0.30, 0.24, 3); pot.ripple(side * 0.10, 0.02, 0.30, -0.006);
        this.tween(0.46, (t) => { const up = E.out(clamp(t / 0.7)), go = E.in(clamp((t - 0.16) / 0.84)); L.p = [P.x + far * go, P.y + 0.10 * up, z0 + 0.46 * up]; L.r = [0.20 * up, side * -0.42 * up, 0]; }, () => { this.cover = null; this.filling = false; });
      });
    });
  }
  /** 뚜껑의 생김: 밤에는 스테인리스, 흰 부엌에서는 테가 검은 흰 법랑 */
  lidMesh() {
    if (this.lidM) return this.lidM; const w = this.st.white, R = this.st.s.pan.top + 0.020, a = R - 0.052, H = 0.130, dome = [], skin = w ? [0.965, 0.965, 0.955] : 1, edge = w ? 0.10 : 1; for (let i = 0; i <= 16; i++) { const r = a * (1 - i / 16) + 0.05 * (i / 16); dome.push([r, 0.020 + H * (1 - (r / a) ** 2.3), skin]); }
    const top = dome.at(-1)[1], K = [[0.050, 0], [0.036, 0.004], [0.033, 0.026], [0.050, 0.040], [0.078, 0.048], [0.086, 0.060], [0.080, 0.073], [0.054, 0.082], [0.024, 0.085], [0, 0.0855]].map(([r, z]) => [r, top + z, 0.16]);
    return this.lidM = { dome: lathe(this.st.G, 'dome', [[R - 0.036, -0.018, edge], [R - 0.012, -0.018, edge], [R - 0.002, -0.010, edge], [R, 0, edge], [R - 0.005, 0.010, edge], [R - 0.016, 0.015, edge], [R - 0.030, 0.013, edge], [R - 0.030, 0.013, skin], [R - 0.042, 0.014, skin], ...dome]), knob: lathe(this.st.G, 'knob', K, 40) };
  }

  // ───── 손님
  come(who) {
    if (this.guests[who]?.still) return this.call(who);
    const set = this.guests[who], g = this.guest = set ? new Guest(this.st, set, this.calm) : null; this.dish.fade = 1; if (g) { g.seat = -0.12 + (set.seat ?? 0); g.key = null; g.onHands = () => this.on('tap', {}); g.enter(); } if (this.bowl.on && this.bowl.clean) return;          // 첫 손님 앞에는 깨끗한 그릇이 벌써 놓여 있다
    this.bowl.o = [0, 0, 0]; this.bowl.on = 0; this.bowl.near = false; this.after(0.46, () => this.setOut());
  }
  /** 새 그릇이 옆에서 미끄러져 들어온다. 전화 주문이면 컵도 반대쪽에서 온다 */
  setOut(cup = false, quiet = false) {
    this.pick.on = 0; const { bowl: b, cup: c } = this, w = this.st.wide, more = (this.st.out - 1) * (this.st.wide ? 2.6 : 1.3), far = (w ? 2.5 : 1.05) + more, left = (w ? -2.3 : -0.75) - more; b.on = 1; b.o = [far, 0, 0]; if (cup) { c.on = 1; c.fill = 0; c.o = [left, 0, 0]; } if (!quiet) this.on('slide', {});
    this.tween(0.46, (t) => { const e = (1 - t) ** 3; b.o = [far * e, 0, 0]; if (cup) c.o = [left * e, 0, 0]; }, () => { b.o = [0, 0, 0]; if (cup) c.o = [0, 0, 0]; b.hop.kick(0.10); this.on('bowl', { empty: quiet }); });
  }
  /** 전화가 온다. 전화기는 늘 그 자리에 있고, 새 그릇과 컵이 나온다 */
  call(who) {
    let g = this.guest; if (!g) { g = this.guest = new Guest(this.st, this.guests[who], this.calm); g.seat = 0; g.key = null; g.onRing = (n) => this.on('ring', { n }); g.enter(); } g.ring(true); this.dish.fade = 1; this.dish.level = 0; this.dish.resid = 0; this.dishHeap.items.length = 0; this.cup.fill = 0; this.cup.o = [0, 0, 0]; this.cup.hop.x = 0; this.bowl.o = [0, 0, 0];
    if (!this.bowl.on) { this.cup.on = 0; this.after(0.20, () => this.setOut(true)); }
  }
  pickup() { const g = this.guest; g.ring(false); g.set('on', false); g.lift.to = 1; g.lift.kick(4); g.hop(0.35); }
  hangup() { const g = this.guest; if (!g) return; g.lift.to = 0; g.set('off', false); this.after(0.16, () => { g.squash.kick(-1.6); this.on('hangup', {}); }); }
  go() { const g = this.guest; this.near.to = 1; if (g?.still) return this.hangup(); if (g?.sad) g.nod(0.8); else if (g) { g.arms('up', 'up'); g.wave = 1; g.set('joy'); g.hop(0.8); } this.after(0.62, () => g?.leave()); if (this.bowl.on) this.after(0.30, () => { const a = [...this.bowl.o], away = (this.st.wide ? 2.4 : 1.1) + (this.st.out - 1) * (this.st.wide ? 2.6 : 1.3); this.on('slide', {}); this.tween(0.44, (t) => { this.bowl.o = [a[0] + away * E.in(t), a[1], a[2]]; }, () => { this.bowl.on = 0; this.bowl.o = [0, 0, 0]; this.dish.level = 0; this.dish.resid = 0; this.dishHeap.items.length = 0; }); }); }

  // ───── 빛
  bulb(i, k = 1) { this.bulbTo[i] = k; this.bulbNow[i] = Math.max(this.bulbNow[i], k * 1.5); }
  spot(name, k) { if (this.lit[name]) this.lit[name].to = k; }

  // ───── 손으로 짚은 자리가 무엇인가
  /** 파는 초록 잎이 통 뒤로 삐져나와 있다. 그 두 묶음을 짚었으면 파의 통을 돌려준다 */
  leafAt(x, y) {
    const { st } = this, t = st.s.trays.find((q) => q.name === 'pa'); if (!t || this.lids.pa < 0.6) return null; const Y = t.y + t.d / 2;
    return LEAVES.some(([a, b, up, z]) => { const [A, B, C, D] = [[a, 0, 0.07], [b, 0, 0.07], [a, up, z], [b, up, z]].map(([dx, dy, h]) => st.toScreen([t.x + dx, Y + dy, h])), k = (y - C[1]) / (A[1] - C[1]); return k >= 0 && k <= 1 && x > mix(C[0], A[0], k) && x < mix(D[0], B[0], k); }) ? t : null;
  }
  hit(x, y) {
    const { st, board, ladle } = this, { s } = st, near = (p, r) => { const q = st.toScreen(p); return Math.hypot(x - q[0], y - q[1]) < r * st.px(p); };
    if (board.k.x > 0.55) { const p = st.onPlane(x, y, 0.11), [bx, by] = s.board; if (Math.abs(p[0] - bx) < 0.72 && Math.abs(p[1] - by) < 0.46) return { type: 'board', p }; }
    const leaf = this.leafAt(x, y), lid = st.onPlane(x, y, 0.07), inTray = leaf || s.trays.some((t) => Math.abs(lid[0] - t.x) < t.w / 2 && Math.abs(lid[1] - t.y) < t.d / 2); if (near([s.knob[0], s.knob[1], 0.06], inTray ? 0.12 : 0.19)) return { type: 'knob' };
    // 국자에서 조금 비껴 재료를 눌렀으면 국자가 아니라 그 재료다
    const own = ladle.on > 0.5 && !near(ladle.p, 0.125) && (() => { const P = s.pan, q = st.onPlane(x, y, P.floor + this.pot.level), r = st.onPlane(x, y, P.floor + P.h); return Math.hypot(r[0] - P.x, r[1] - P.y) < P.top && this.pieceAt([q[0] - P.x, q[1] - P.y], 0.055); })();
    if (ladle.on > 0.5 && !own && (near(ladle.p, 0.24) || (this.ready && this.onHandle(x, y)))) return { type: 'ladle' };
    if (leaf) return { type: 'tray', item: 'pa', t: leaf };
    for (const t of s.trays) { const p = st.onPlane(x, y, 0.07); if (Math.abs(p[0] - t.x) < t.w / 2 + 0.012 && Math.abs(p[1] - t.y) < t.d / 2 + 0.012) return { type: 'tray', item: t.name, t }; }
    const P = s.pan, q = st.onPlane(x, y, P.floor + this.pot.level), r = st.onPlane(x, y, P.floor + P.h); if (Math.hypot(r[0] - P.x, r[1] - P.y) < P.top + 0.02) return { type: 'pot', p: [q[0] - P.x, q[1] - P.y], w: q };
    if (this.bowl.on && near([this.bowlAt[0] + this.bowl.o[0], this.bowlAt[1] + this.bowl.o[1], this.bowlAt[2] + 0.09 + this.bowl.o[2]], 0.36)) return { type: 'bowl' };
    if (near([s.cup.x, s.cup.y, s.cup.z + 0.09], 0.24)) return { type: 'cup' };
    if (this.guest?.on) { const q2 = st.toScreen([this.guest.seat ?? 0, 1.6, 0.48]), k = st.px([0, 1.6, 0.48]); if (Math.abs(x - q2[0]) < 0.48 * k && Math.abs(y - q2[1]) < 0.62 * k) return { type: 'guest' }; }
    return { type: 'air' };
  }

  // ───── 집고, 던지고, 놓는다
  /** 통에서 하나를 집어 든다. 돌려준 것을 손가락이 끌고 다닌다 */
  grab(item, x, y) {
    const { st } = this, t = st.s.trays.find((q) => q.name === item), at = st.onPlane(x, y, 0.13); at[0] = clamp(at[0], t.x - t.w * 0.34, t.x + t.w * 0.34); at[1] = clamp(at[1], t.y - t.d * 0.30, t.y + t.d * 0.34);
    const k = PICK[item], f = { item, kind: item, p: [at[0], at[1], k ? k.z : 0.09], v: [0, 0, 0], r: [rnd(-0.15, 0.15), rnd(-0.1, 0.1), rnd(-0.4, 0.4)], w: [0, 0, 0], s: 1.0, mode: 'held', t: 0, n: ++this.count, to: [at[0], at[1], 0.30], red: 0, tip: [x, y] };
    if (item === 'gochu') { f.r = [0, 0.05, -0.75]; f.load = 0; f.p[2] = 0.02; f.to[2] = 0.34; } if (item === 'tteok') f.r[2] = rnd(-0.35, 0.35); this.fly.push(f); this.on('pick', { item }); return f;
  }
  /** 손가락이 옮겨 간 자리. 냄비 쪽으로 갈수록 높이 든다 */
  drag(f, x, y) { if (f.mode !== 'held') return; f.tip = [x, y]; const { st } = this, P = st.s.pan, a = st.onPlane(x, y, 0.30), d = Math.hypot(a[0] - P.x, a[1] - P.y), z = mix(0.62, 0.30, smooth(0.55, 1.0, d)); f.to = st.onPlane(x, y, z); f.to[2] = z; }
  nudge(name) {
    if (this.board.open && name !== 'knob' && name !== 'cup' && name !== 'bowl') return;          // 도마가 통을 덮고 있다
    if (name === 'knob') { this.turn.kick(this.turn.to ? 0 : 150); return; } if (name === 'cup') { this.cup.hop.kick(0.45); return; } if (name === 'bowl') { this.bowl.hop.kick(0.45); return; }
    const t = this.st.s.trays.find((q) => q.name === name), k = PICK[name]; if (!t || this.fly.some((f) => f.mode === 'nudge' || f.item === name)) return;
    // 파는 한 대가 솟고, 고추장은 숟갈이 한 술 떠 올린다
    if (!k) { const pa = name === 'pa', at = pa ? [t.x + 0.02, t.y - 0.185, 0.050] : [t.x - 0.05, t.y + 0.01, 0.062]; this.fly.push({ item: name, kind: name, mode: 'nudge', t: 0, p: [...at], from: at, r: [0, 0, pa ? PI / 2 : -0.75], s: pa ? 0.47 : 1, leek: pa, load: 1, n: ++this.count, vi: 0 }); this.on('nudge', { item: name }); return; }
    const at = [t.x + 0.01, t.y - 0.015, k.z - 0.035];
    this.fly.push({ item: name, kind: name, mode: 'nudge', t: 0, p: [...at], from: at, r: [0, 0, 0.06], s: 1, n: ++this.count, vi: 0 }); this.on('nudge', { item: name });
  }
  /** 손끝이 냄비 위인가. 든 재료는 높이 떠서 앞으로 당겨져 있으니, 재료의 자리가 아니라 손끝이 짚은 테의 자리로 잰다 */
  over(f) { const P = this.st.s.pan, q = f.tip ? this.st.onPlane(...f.tip, P.floor + P.h) : f.p; return Math.hypot(q[0] - P.x, q[1] - P.y) < P.top + 0.02; }

  /** 톡 던진다. to가 없으면 냄비 안 알맞은 자리로 */
  toss(f, to = null, vx = 0) {
    const P = this.st.s.pan, n = f.n; if (!to) { const a = n * 2.399 + 0.6, r = 0.12 + 0.26 * Math.sqrt((n * 0.618) % 1); to = [P.x + Math.cos(a) * r + clamp(vx, -0.1, 0.1), P.y + Math.sin(a) * r * 0.9 + 0.02]; }
    f.mode = 'toss'; f.t = 0; f.from = [...f.p]; f.r0 = [...f.r]; f.s0 = f.s; f.end = [to[0], to[1], P.floor + this.pot.level + 0.03]; f.h = 0.34 + 0.10 * R(); f.dur = f.item === 'gochu' ? 0.40 : 0.40 + 0.05 * R(); f.spin = [rnd(1.4, 2.6) * (R() < 0.5 ? -1 : 1), rnd(-0.8, 0.8), rnd(-1.2, 1.2)]; if (f.item === 'gochu') { f.end[2] = P.floor + P.h + 0.15; f.h = 0.16; } if (f.item === 'egg') { f.end = [P.x + rnd(-0.08, 0.08), P.y - 0.10, P.floor + P.h + 0.26]; f.h = 0.10; }
  }
  /** 통으로 되돌린다 */
  back(f) { const t = this.st.s.trays.find((q) => q.name === f.item); f.mode = 'back'; f.t = 0; f.from = [...f.p]; f.s0 = f.s; f.end = [t.x + rnd(-0.06, 0.06), t.y + rnd(-0.04, 0.06), 0.08]; f.h = 0.16; f.dur = 0.34; }
  /** 놓은 재료가 떨어질 자리. 곧장 아래가 국물이면 그 자리이고, 앞쪽에서 놓아 테에 걸리겠으면 손끝이 짚은 국물 쪽으로 당긴다 */
  under(f) { const P = this.st.s.pan, w = f.tip ? this.st.onPlane(...f.tip, P.floor + this.pot.level) : [P.x, P.y], R0 = 0.42; for (let i = 0; i <= 20; i++) { const c = [mix(f.p[0], w[0], i / 20), mix(f.p[1], w[1], i / 20)]; if (Math.hypot(c[0] - P.x, c[1] - P.y) <= R0) return c; } const k = R0 / Math.hypot(w[0] - P.x, w[1] - P.y); return [P.x + (w[0] - P.x) * k, P.y + (w[1] - P.y) * k]; }
  /** 놓는다: 냄비 위면 그 자리로 떨어지고, 아니면 던져진 빠르기를 보고 냄비나 통으로 간다 */
  release(f, { tap = true, vx = 0, vy = 0 } = {}) {
    if (f.mode !== 'held') return; const P = this.st.s.pan; if (tap || vy < -420) return this.toss(f, null, vx * 0.00012);
    if (this.over(f)) { const out = Math.hypot(f.p[0] - P.x, f.p[1] - P.y) > P.base; this.toss(f, this.under(f)); f.dur = out ? 0.25 : f.item === 'gochu' ? 0.16 : 0.20; f.h = out ? 0.10 : 0.015; f.spin = f.spin.map((v) => v * 0.25); return; } this.back(f);
  }

  /** 냄비에 닿았다 */
  land(f) {
    const { pot, heap, air } = this, P = this.st.s.pan, x = f.end[0] - P.x, y = f.end[1] - P.y, w = [f.end[0], f.end[1], P.floor + pot.level + 0.012], col = this.splashColor();
    if (f.item === 'gochu') { f.mode = 'pour'; f.t = 0; return; } if (f.item === 'egg') { f.mode = 'crack'; f.t = 0; this.on('crack', {}); return; }
    const big = f.item === 'ramyeon', small = f.item === 'pa'; const it = heap.add(f.item, x, y, { a: f.r[2], v: f.vi, drop: 0.02, coat: 0, stain: 0, tint: f.tint }); it.vz = -0.9; it.x = x; it.y = y; if (f.b) it.wob = clamp(f.b[2], -2, 2); if (small) { it.ph = f.n; }
    const still = 1 + 0.55 * clamp(1 - this.redNow() * 6); pot.ripple(x, y, small ? 0.05 : big ? 0.16 : 0.10, (small ? -0.010 : big ? -0.040 : -0.026) * still);          // 맑은 물에서는 물결이 덜 보이니 조금 더 크게 인다
    pot.ring(x, y, small ? 0.30 : big ? 1 : 0.75); if (!small || R() < 0.5) air.splash(w, small ? 1 : big ? 7 : 4, col, small ? 0.45 : 0.85, P.floor); this.on('land', { item: f.item, x, big, hot: this.heat > 0.6 }); f.mode = 'gone';
  }
  splashColor() { const c = this.redNow(); return c < 0.03 ? CLEAR : SAUCE(c); }
  redNow() { return this.pot.avg[0] * this.pot.mixed; }

  // ───── 파 썰기
  openBoard() { const b = this.board; if (b.open) return; b.open = true; b.up = this.t; b.k.to = 1; b.away = 0; b.cut = 0; b.kx = null; b.last = this.t; this.on('board', {}); }
  closeBoard() { const b = this.board; if (!b.open) return; b.open = false; b.k.to = 0; }
  /** 칼이 한 번 닿으면 두 조각이 떨어진다. 조각은 날이 도마에 닿는 순간 갈라진다 */
  chop() {
    const b = this.board; if (!b.open || b.k.x < 0.6 || b.cut >= CUTS || b.sweeping) return false; b.k0 = b.knife ?? 1; b.chopT = 0; b.last = this.t; const n = b.cut >> 1;
    for (let j = 0; j < 2; j++) { const i = b.cut++, x = this.cutX(i), t = clamp(1 - (i + 0.6) / 27); b.slices.push({ x: x + 0.024, y: b.leekY, z: 0.147, r: [0, PI / 2, 0], a: PI / 2, vx: j ? rnd(0.10, 0.36) : rnd(0.40, 0.78), vy: rnd(-0.32, 0.18), va: rnd(1.6, 4.2), yaw: SLANT + rnd(-0.34, 0.34), s: 1 + 0.04 * R(), vi: i, tint: leekColor(t), born: -CHOP }); } this.on('chop', { n: b.slices.length, i: n }); return true;
  }
  cutX(i) { return 0.395 - i * 0.034; }
  /** 도마의 파를 냄비로 쓸어 넣는다 */
  sweep() {
    const b = this.board, [bx, by] = this.st.s.board; if (!b.slices.length || b.sweeping) return; b.sweeping = true; this.on('sweep', { n: b.slices.length }); const S = [...b.slices].sort((p, q) => q.y - p.y); b.push = 0; this.tween(0.42, (t) => { b.push = E.out(t); });
    const gap = Math.min(0.026, 0.30 / S.length); S.forEach((s, i) => this.after(0.05 + i * gap, () => { b.slices.splice(b.slices.indexOf(s), 1); const f = { item: 'pa', kind: 'pa', p: [bx + s.x, by + s.y, s.z], r: [...s.r], s: 1, n: ++this.count, tint: s.tint, vi: s.vi, mesh: 'pa' + (s.vi % 4) }; this.fly.push(f); this.toss(f); f.h = 0.26 + 0.1 * R(); f.dur = 0.36 + 0.10 * R(); }));
    this.after(0.12 + S.length * gap, () => { b.sweeping = false; b.last = this.t; this.after(0.30, () => { if (!b.slices.length && this.t - b.last > 0.25) this.closeBoard(); }); });
  }

  // ───── 국자
  /** 밤의 가로 화면에서는 손님의 말이 오른쪽에 뜬다. 긴 손잡이가 말을 가리지 않게 왼쪽에 기대 둔다 */
  ladleSide() { return this.st.wide && !this.st.white ? -1 : 1; }
  restYaw() { return this.ladleSide() > 0 ? YAW : -PI - YAW; }
  /** 국자가 쉴 자리: 손잡이 쪽 몇 군데 가운데 재료가 가장 성긴 곳. 지금 자리보다 뚜렷이 나을 때만 옮긴다 */
  restAt(fresh = false) {
    const l = this.ladle, s = this.ladleSide(), S = [[0.26 * s, -0.16], [0.32 * s, 0.03], [0.17 * s, -0.31], [0.00 * s, -0.33], [0.20 * s, 0.22], [0.09 * s, -0.06]], load = ([x, y]) => this.heap.items.reduce((a, p) => a + (p.k.light ? 0.12 : 1) * Math.max(0, 0.25 - Math.hypot(p.x - x, p.y - y)) ** 2, 0); if (!fresh && l.home && this.t < l.see) return l.home; l.see = this.t + 0.45;
    const now = !fresh && l.home ? load(l.home) : 9; let best = null, d = now * 0.55 - 0.0012; S.forEach((q, i) => { const c = load(q) + i * 0.0006; if (c < d) { d = c; best = q; } }); return l.home = best ?? l.home ?? S[0];
  }
  showLadle(on) {
    const l = this.ladle, side = this.ladleSide(), yaw = this.restYaw(), H = on ? this.restAt(true) : [0.26 * side, -0.16], REST = [this.st.s.pan.x + H[0], this.st.s.pan.y + H[1], this.potTop() + 0.030]; if (!!l.on === on) return;
    if (on) { l.on = 1; l.film = 0; l.tone = this.redNow(); l.st = null; l.rest = null; l.bye = false; l.sauce = 0; l.p = [1.35 * side * this.st.out, -0.45, 1.15]; l.yaw = yaw; l.roll = 0; l.pitch = LEAN; this.path([[0.42, [REST[0] + 0.06 * side, REST[1], REST[2] + 0.16], { yaw }], [0.26, REST, { yaw, hit: () => { this.pot.ring(H[0], H[1], 0.9); this.pot.ripple(H[0], H[1], 0.18, -0.028); this.pot.flow.push(H[0], H[1], -0.5 * side, 0.1, 0.2); this.on('dip', {}); l.sauce = 1; } }]], () => { if (this.lumps.length || (this.spoons && this.pot.mixed < 0.7)) this.swirl(); }); }
    else this.path([[0.40, [1.35 * side * this.st.out, -0.35, 1.25], { yaw }]], () => { l.on = 0; });
  }
  /** 냄비를 톡 치면 국자가 한 바퀴 젓는다 */
  swirl() { const l = this.ladle; if (!l.on || l.keys) return false; l.sw = this.t; this.on('stir', {}); this.after(rnd(0.34, 0.60), () => this.on('clink', { k: 0.55 })); return true; }
  potTop() { return this.st.s.pan.floor + this.pot.level; }
  path(keys, done) { const l = this.ladle; l.keys = keys.map(([d, p, o]) => ({ d, p, o: o ?? {} })); l.kt = 0; l.from = { p: [...l.p], roll: l.roll, pitch: l.pitch, yaw: l.yaw }; l.done = done; }

  /** 한 국자 떠서 그릇에 담는다. last면 남은 것을 모두. 잠긴 채로 훑는 동안 건더기가 하나씩 테를 넘어 들어온다 */
  scoop(last, done) {
    this.handBack(0.34); const l = this.ladle, { heap, pot, nest } = this, P = this.st.s.pan, items = heap.items, big = items.filter((p) => p.kind !== 'pa'), leaf = items.filter((p) => p.kind === 'pa'), pick = big.length ? big : leaf; this.out = (this.out ?? 0) + 1; let c = [0.05, 0]; if (pick.length) { const p = pick[Math.floor(R() * pick.length)]; c = [p.x, p.y]; }
    const by = (L, k) => [...L].sort((a, b) => Math.hypot(a.x - c[0], a.y - c[1]) - Math.hypot(b.x - c[0], b.y - c[1])).slice(0, last ? L.length : Math.ceil(L.length / Math.max(1, k))), took = by(big, this.scoops); if (took.length) c = ['x', 'y'].map((i) => took.reduce((a, p) => a + p[i], 0) / took.length); took.push(...by(leaf, this.scoops));
    const yaw = this.restYaw(), H = [Math.cos(yaw), Math.sin(yaw)], lim = (x, y, r) => { const d = Math.hypot(x, y), k = d > r ? r / d : 1; return [x * k, y * k]; }, a = lim(c[0] + H[0] * 0.20, c[1] + H[1] * 0.20, 0.37), b = lim(c[0] - H[0] * 0.04, c[1] - H[1] * 0.04, 0.32), top = this.potTop(), at = (q, z) => [P.x + q[0], P.y + q[1], top + z], B = this.bowlAt, over = [B[0] - 0.21, B[1] - 0.15, B[2] + 0.40]; nest.items.length = 0; l.dip = true; this.wind = Math.max(this.wind, 0.6);
    this.path([
      [0.16, at(a, 0.17), { pitch: LEAN + 0.28 }],
      [0.10, at(a, 0.014), { pitch: LEAN + 0.16, hit: () => { pot.ring(a[0], a[1], 0.8); pot.ripple(a[0], a[1], 0.24, -0.040); pot.flow.push(a[0], a[1], -H[0] * 0.9, -H[1] * 0.9, 0.2); this.on('scoop', {}); this.after(0.16, () => this.on('clink', { k: 1 })); l.sauce = 1; l.want = new Set(took); l.next = 0; } }],
      [0.40, at(b, 0.016), { pitch: LEAN + 0.02 }],
      [0.12, at(b, 0.062), { pitch: LEAN - 0.10, start: () => { for (const p of l.want ?? []) this.ladled(p); l.want = null; } }],
      [0.24, [P.x + b[0] * 0.8 + 0.04, P.y + b[1] * 0.7 + 0.08, top + 0.46], { pitch: LEAN - 0.10, hit: () => this.on('lift', {}) }],
      [0.18, over, { pitch: LEAN * 0.7 }], [0.22, [over[0] + 0.02, over[1], over[2] + 0.03], { roll: -1.22, pitch: LEAN * 0.7, start: () => this.pourOut(l) }], [0.26, [over[0] + 0.02, over[1], over[2] + 0.04], { roll: -1.40, pitch: LEAN * 0.7 }], [0.14, [over[0], over[1], over[2] + 0.03], { roll: 0, pitch: LEAN }],
    ], () => { l.bye = last; l.dip = false; if (last && !this.lowTo) { this.lowTo = 1; this.on('low', {}); } done?.(); });
  }
  /** 훑는 동안: 고른 건더기가 국자 쪽으로 미끄러져 오고, 닿는 대로 테를 넘는다 */
  gather(dt) {
    const l = this.ladle, P = this.st.s.pan, cx = l.p[0] - P.x, cy = l.p[1] - P.y, k = 1 - Math.exp(-dt * 12);
    for (const p of l.want) { const dx = cx - p.x, dy = cy - p.y, d = Math.hypot(dx, dy) || 1e-4, v = Math.min(2.2, 1.1 + 2.2 * d); p.vx += (dx / d * v - p.vx) * k; p.vy += (dy / d * v - p.vy) * k; if (d < 0.27 && this.t >= l.next) { l.next = this.t + (p.k.light ? 0.012 : 0.050); l.want.delete(p); this.ladled(p); } }
  }
  /** 냄비의 한 조각이 국자로 옮겨 앉는다 */
  ladled(p) {
    const l = this.ladle, { heap, nest } = this, P = this.st.s.pan, m0 = M.move(heap.matrix(p), [P.x, P.y, P.floor]), c = Math.cos(l.yaw), s = Math.sin(l.yaw), dx = P.x + p.x - l.p[0], dy = P.y + p.y - l.p[1]; heap.remove(p);
    const q = nest.make(p.kind, dx * c + dy * s, dy * c - dx * s, { a: p.a - l.yaw, v: p.v, coat: p.coat, stain: p.stain, tint: p.tint, morph: p.morph }); Object.assign(q, { roll: p.roll, soft: p.soft, bow: p.bow, ph: p.ph, born: 1, z: 0.11, vz: -0.5, m0, t0: this.t }); nest.put(q); if (!p.k.light) this.pot.ripple(p.x, p.y, 0.09, 0.016);
  }
  /** 국자 속 조각의 지금 자세 */
  nestAt(q) { const m = M.mul(this.nestM(), this.nest.matrix(q)), t = clamp((this.t - q.t0) / 0.20); if (t >= 1) return m; const o = M.blend(q.m0, m, t * t * (3 - 2 * t)); o[14] += 0.080 * Math.sin(PI * t); return o; }
  nestM() { const l = this.ladle; return M.mul(M.mul(M.trs(l.p, [0, 0, l.yaw]), M.trs([0, 0, 0], [l.roll, l.pitch, 0])), M.trs([0, 0, NEST])); }
  /** 국물만 한 국자 떠서 컵에 따로 담는다 */
  soup(done) {
    this.out = (this.out ?? 0) + 1; const l = this.ladle, { pot, cup: c } = this, P = this.st.s.pan, C = this.st.s.cup, top = this.potTop(), over = [C.x - 0.150, C.y - 0.120, C.z + 0.45];
    const pour = () => { this.after(0.08, () => { l.sauce = 0; this.on('fill', {}); this.tween(0.40, (t) => { c.fill = E.out(t); }); }); this.after(0.02, () => this.lip({ dur: 0.36, r: 0.019, floor: () => C.z + 0.05 + 0.10 * c.fill })); };
    this.path([[0.20, [P.x - 0.06, P.y - 0.10, top + 0.13], { pitch: LEAN + 0.30 }], [0.14, [P.x - 0.14, P.y - 0.06, top + 0.022], { pitch: LEAN + 0.12, hit: () => { pot.ring(-0.12, -0.06, 0.8); pot.ripple(-0.12, -0.06, 0.22, -0.036); pot.flow.push(-0.12, -0.06, -0.6, 0.3, 0.2); this.on('scoop', {}); this.after(0.12, () => this.on('clink', { k: 0.8 })); l.sauce = 1; } }], [0.14, [P.x - 0.18, P.y - 0.02, top + 0.050]], [0.26, [mix(P.x, C.x, 0.4), mix(P.y, C.y, 0.3), top + 0.44], { pitch: LEAN, hit: () => this.on('lift', {}) }], [0.26, over, { pitch: LEAN * 0.8 }], [0.24, [over[0], over[1], over[2] + 0.02], { roll: -1.20, pitch: LEAN * 0.8, start: pour }], [0.20, [over[0], over[1], over[2] + 0.03], { roll: -1.30, pitch: LEAN * 0.8 }], [0.18, over, { roll: 0, pitch: LEAN }]], () => done?.());
  }
  pourOut(l) {
    const { dish } = this, B = this.bowlAt; this.bowl.clean = false; const lv = this.cup.fill > 0.5 ? 0.012 : Math.min(0.074, dish.level + 0.030); this.after(0.10, () => { l.sauce = 0; this.on('fill', {}); dish.avg = [this.redNow(), 0, 0]; dish.mix = 1; this.after(0.3, () => { dish.mix = 0.3; }); dish.cook = this.pot.cook; dish.thick = this.pot.thick * 0.9; dish.flakesTo(this.pot.flakes.length >> 2); const from = dish.level; this.tween(0.34, (t) => { dish.level = mix(from, lv, E.out(t)); dish.resid = Math.max(dish.resid, dish.level + 0.004); dish.ripple(rnd(-0.05, 0.05), rnd(-0.05, 0.05), 0.05, -0.012); }); });
    // 국물이 한 줄기로 넘쳐 떨어진다
    this.after(0.04, () => this.lip({ dur: 0.36, r: 0.026, floor: () => B[2] + 0.006 + dish.level, land: (p) => this.air.splash([p[0], p[1], B[2] + dish.level + 0.01], 2, this.splashColor(), 0.45, B[2]), wet: (p) => { if (R() < 0.35) dish.ripple(clamp(p[0] - B[0], -0.1, 0.1), clamp(p[1] - B[1], -0.1, 0.1), 0.045, -0.010); } }));
    // 건더기는 입술에 가까운 것부터 하나씩 미끄러져 떨어진다
    const { nest, dishHeap } = this, L0 = [...nest.items].sort((a, b) => b.y - a.y), gap = Math.min(0.055, 0.34 / Math.max(1, L0.length)); L0.forEach((q, i) => this.after(0.08 + i * gap, () => {
      const m0 = this.nestAt(q); nest.remove(q); const it = dishHeap.make(q.kind, rnd(-0.07, 0.07), rnd(-0.06, 0.06), { a: q.a + l.yaw + rnd(-0.4, 0.4), v: q.v, drop: 0.015, coat: q.coat, stain: q.stain, tint: q.tint, morph: q.morph }); Object.assign(it, { roll: q.roll + rnd(-0.9, 0.9), bow: q.bow, soft: 1, born: 1, vz: -0.9 });
      this.fly.push({ item: q.kind, kind: q.kind, mode: 'drop', t: 0, dur: 0.23 + 0.04 * R(), m0, mat: m0, it, heap: dishHeap, dish: it, p: [m0[12], m0[13], m0[14]], r: [0, 0, 0], n: ++this.count });
    }));
  }
  /** 국자 입술에서 넘치는 줄기 */
  lip(o) { const a = this.ladle.yaw, side = [Math.cos(a), Math.sin(a), 0], out = [-Math.sin(a), Math.cos(a)]; this.stream({ from: () => { const p = this.ladleTip(); return { p: [p[0], p[1], p[2] + 0.004], v: [out[0] * 0.26, out[1] * 0.26, -0.30], side }; }, ...o }); }
  /** 국물 한 줄기를 흘린다 */
  stream(o) { this.streams ??= []; let s = this.streams.find((q) => !q.on); if (!s) this.streams.push(s = new Stream(this.st.G)); s.start(o); return s; }
  /** 손잡이는 국자가 커지고 작아져도 굵기가 같다 */
  handleM() { const k = 1.62 / this.ladle.s; return M.mul(this.ladleM(), M.trs([0.100 * (1 - k), 0, -0.010 * (1 - k)], [0, 0, 0], k)); }
  /** 보이는 손잡이를 짚었는가 */
  onHandle(x, y) { const { st } = this, K = this.handleM(), a = st.toScreen(M.point(K, [0.115, 0, 0.04])), b = st.toScreen(M.point(K, [0.33, 0, 1.05])), dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) < Math.max(14, 0.07 * st.px(this.ladle.p)); }
  ladleTip() { return M.point(this.ladleM(), [0, 0.11, 0.005]); }
  ladleM() { const l = this.ladle; return M.mul(M.trs(l.p, [0, 0, l.yaw]), M.trs([0, 0, 0], [l.roll, l.pitch, 0], l.s)); }

  // ───── 먹는다
  /** 먹는 동안 다가간다. 화면 위쪽 끝을 붙들고 당겨, 손님과 그릇이 가운데로 내려오고 냄비는 앞쪽 아래로 물러나 살짝 흐려진다 */
  closer(seat) { if (this.calm) return; const { st } = this, b = st.base; let lo = 1.1, hi = 7; for (let i = 0; i < 22; i++) { const z = (lo + hi) / 2, v = st.cam.project([seat, 1.6, z])[1]; if ((v * 2 - 1) * b[1] + b[3] > 1) hi = z; else lo = z; } this.near.to = st.wide ? 1.24 : 1.36; this.nearAt = [st.wide ? seat + 0.9 : seat * 0.9, 1.6, lo]; }
  /** 나무 꼬치 한 자루. 끝이 뾰족하고, 한 번 쓰고 나면 끝에 양념이 밴다 */
  pickMesh(used) {
    const L = PICKL, wood = [0.90, 0.765, 0.56], pale = [0.945, 0.83, 0.64], red = [0.80, 0.27, 0.075], at = (z) => mix3(red, wood, smooth(0.03, 0.15, z)), row = [[0, 0], [0.0022, 0.010], [0.0050, 0.040], [0.0064, 0.062], [0.0064, 0.10], [0.0064, 0.15], [0.0066, 0.24], [0.0066, L - 0.006], [0.0052, L], [0.0052, L], [0, L]];
    return (this.pickM ??= [0, 1].map((u) => lathe(this.st.G, 'pick' + u, row.map(([r, z]) => [r, z, u ? at(z) : z > L - 0.001 ? pale : wood]), 14)))[used ? 1 : 0];
  }
  /** 끝(tip)에서 손잡이(d) 쪽으로 선 꼬치의 자리표 */
  pickAt(tip, d) { const z = unit(d), x = unit(cross([0, 1, 0.2], z)), y = cross(z, x); return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...tip, 1]); }
  /** 꼬치를 옮긴다 */
  poke(dur, tip, d, { ease = E.io, arc = 0, done } = {}) { const k = this.pick, a = [...k.tip], b = [...k.d]; this.tween(dur, (t) => { const e = ease(t), q = typeof tip === 'function' ? tip() : tip; k.tip = mix3(a, q, e); k.tip[2] += arc * Math.sin(PI * t); k.d = unit(mix3(b, d, e)); }, done); }
  /** 한 입씩 나눈다. 위에 놓인 것부터, 많으면 두세 개를 한꺼번에 꿴다. 떡 위에 얹힌 파는 함께 딸려 간다 */
  portions() {
    const all = [...this.dishHeap.items].sort((a, b) => b.z - a.z), big = all.filter((p) => !p.k.light); if (!big.length) big.push(...all); const n = Math.min(4, big.length), out = [];
    for (let i = 0; i < n; i++) out.push(big.splice(0, Math.ceil(big.length / (n - i)))); return out;
  }
  dishAt(p) { const W = this.dish.geo; return [W.x + p.x, W.y + p.y, W.floor + p.z]; }
  /**
   * 꼬치로 콕 찍어 얼굴로 가져가면, 털실 속으로 두 번에 나누어 쏙쏙 들어간다.
   * 팔이 있는 친구는 제 손으로 들고, 팔이 없는 친구(몽글, 솔리오, 노야)에게는 국자처럼 꼬치가 다가가 먹여 준다
   */
  eat(dur, done) {
    const { guest: g, dish } = this, B = this.bowlAt; if (!g) return done?.(); this.eating = true; if (g.signK.to) g.sign(null); const seat = g.seat ?? 0, hand = !g.armless, near = [seat - B[0], 1.07 - B[1], 0], parts = this.portions(), n = parts.length, lv = dish.level; g.look(0.006, -0.012); if (dish.avg[0] > 0.05) for (const p of this.dishHeap.items) if (p.k.light) { const a = p.stain ?? 0; this.tween(1.2, (t) => { p.stain = mix(a, Math.max(a, 0.34), t); }); } this.on('slide', {}); this.closer(seat); this.bowl.near = true; this.slideBowl(near, 0.34);
    const end = () => { this.eating = false; this.dishHeap.items.length = 0; dish.level = 0; dish.resid = Math.max(0.016, lv * 0.92); this.pick.w = 0; if (hand) g.arms('rest', 'rest'); this.bowl.hop.x = 0.012; this.on('bowl', { empty: true }); done?.(); };
    if (!n) { this.after(0.5, () => { g.nod(); this.tween(dur - 0.9, (t) => { dish.level = lv * (1 - t); }, end); }); return; }
    const k = this.pick, D0 = unit([0.74, -0.34, 0.58]), step = (dur - 0.62) / n, again = k.on && k.lie; Object.assign(k, { on: 1, load: [], w: 0, stuck: null, lie: false, gulp: 99, turn: 0 }); const first = parts[0][0], top = this.dishAt(first), fall = 0.21; if (!again) { k.used = 0; k.d = [...D0]; k.tip = [top[0] + D0[0] * 0.7, top[1] + D0[1] * 0.7, top[2] + D0[2] * 0.7]; }
    this.poke(fall, () => this.dishAt(first), D0, { ease: again ? E.io : (t) => t * t, arc: again ? 0.16 : 0, done: () => { k.stuck = first; k.used = 1; first.wob = (first.wob ?? 0) + 0.5; this.bowl.hop.kick(0.05); this.on('stab', { i: 0 }); } });
    if (hand) this.after(0.24, () => { g.arms('rest', 'pick'); this.tween(0.17, (t) => { k.w = E.io(t); }); });
    let i = 0; const next = () => { const mine = parts[i], j = i++; this.bite(mine, { step, first: j === 0, j, left: n - j }, () => { const a = dish.level, b = lv * (1 - i / n); this.tween(step * 0.5, (t) => { dish.level = Math.max(0, mix(a, b, t)); }); if (i < n) next(); else this.rest(end); }); }; this.after(0.44, next);
  }
  /** 한 입: 찍고, 들고, 넣고, 씹는다 */
  bite(list, { step, first, j, left }, done) {
    const { guest: g, pick: k, dishHeap: heap, dish } = this, [my, mz] = MOUTH[g.s.who] ?? [1.30, 0.42], hand = !g.armless, D1 = unit([0.72, -0.38, 0.58]), DM = unit(hand ? [0.70, -0.66, 0.26] : [0.56, -0.82, 0.10]), mouth = () => [(g.seat ?? 0) + g.x.x + (hand ? 0.012 : 0), my, mz - 0.030 * g.dip.x];
    const load = (p) => {
      const W = dish.geo, m0 = M.move(heap.matrix(p), [W.x, W.y, W.floor]), mesh = this.models.get(p.k.mesh[p.v % p.k.mesh.length]), s = Math.hypot(m0[0], m0[1], m0[2]), hx = Math.max(Math.abs(mesh?.lo?.[0] ?? 0.1), Math.abs(mesh?.hi?.[0] ?? 0.1)) * s, hy = p.k.roll ? Math.max(Math.abs(mesh?.lo?.[1] ?? 0.03), Math.abs(mesh?.hi?.[1] ?? 0.03)) * s : 0.030, i = k.load.filter((q) => !q.on).length;
      const L = { q: p, m0, hx, hy, deep: hx * 0.22 + (p.k.light ? i * 0.046 : 0), off: list.length < 2 || p.k.light ? [0, 0] : [[hy * 0.92, 0], [-hy * 0.92, 0], [0, 0.052]][i % 3], on: null, look: this.look(p, heap) }, leaf = p.k.light ? [] : heap.items.filter((c) => c.k.light), near = leaf.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - a.z - Math.hypot(b.x - p.x, b.y - p.y) + b.z).slice(0, Math.ceil(leaf.length / Math.max(1, left * list.length - list.indexOf(p))));          // 파는 남은 건더기에 고르게 얹혀 간다
      heap.remove(p); k.load.push(L); k.stuck = null;
      near.forEach((c, n) => { k.load.push({ q: c, m0: M.move(heap.matrix(c), [W.x, W.y, W.floor]), on: L, at: [[-0.40, 0.06, 0.46, -0.17, 0.28, -0.60][n % 6] * hx + rnd(-0.02, 0.02), rnd(-0.010, 0.010), (p.k.roll ? hy * 0.98 + 0.011 : 0.020) + 0.012 * Math.floor(n / 3)], r: [rnd(-0.16, 0.16), rnd(-0.10, 0.10), rnd(-0.9, 0.9)], look: this.look(c, heap) }); heap.remove(c); });
      for (const o of heap.items) if (Math.hypot(o.x - p.x, o.y - p.y) < 0.16) { o.vz = (o.vz ?? 0) + 0.10; o.wob = (o.wob ?? 0) + 0.25; }
    };
    const lift = () => {
      const hx = k.load.reduce((a, q) => (q.on ? a : Math.max(a, q.deep + q.hx * 0.78)), 0), out = hx * 0.80; k.gulp = my; k.turn = 0; g.look(0.012, -0.004); const front = (x) => { const m = mouth(); return [0, 1, 2].map((a) => m[a] + DM[a] * x); };
      this.tween(0.20, (t) => { k.turn = E.io(t); }); this.poke(0.23, () => front(out + 0.045), DM, { arc: 0.045, done: () => {
        g.set('joy'); const deep = hx * 1.30, half = 0.02, chew = (x) => { g.squash.kick(x); g.fat.kick(0.55 * x); };
        this.poke(0.085, () => front(-half), DM, { ease: E.out, done: () => {
          this.on('munch', { i: j }); chew(1.5); g.dip.kick(0.42); this.after(0.075, () => this.poke(0.10, () => front(-deep), DM, { ease: E.out, done: () => {
            k.load.length = 0; k.gulp = 99; chew(1.9); g.nod(g.armless ? 0.7 : 0.45); [[0.17, 1], [0.31, -1], [0.46, 1]].forEach(([a, b], n) => this.after(a + rnd(-0.015, 0.02), () => { g.squash.kick(1.05); g.tilt.kick(0.22 * b); this.on('chew', { n }); }));
            done();
          } })); } }); } });
    };
    // 이미 꽂혀 있으면 그대로 든다. 아니면 다가가 콕 찍는다. 여러 개면 콕콕콕 잇달아 꿴다
    const jabs = Math.min(0.30, 0.095 * (list.length - 1)), hurry = list.length > 1 ? jabs / (0.095 * (list.length - 1)) : 1, go = Math.max(0.12, step - 0.52 - jabs); const jab = (i) => { const p = list[i]; if (!p) return lift(); if (first && !i) { load(p); return jab(1); } const c = this.dishAt(p); this.poke(i ? 0.055 * hurry : go * 0.66, [c[0] + D1[0] * 0.10, c[1] + D1[1] * 0.10, c[2] + D1[2] * 0.10], D1, { done: () => this.poke(i ? 0.040 * hurry : go * 0.34, () => this.dishAt(p), D1, { ease: (t) => t * t, done: () => { this.on('stab', { i: j }); load(p); this.bowl.hop.kick(0.03); jab(i + 1); } }) }); }; jab(0);
  }
  /** 다 먹은 꼬치는 그릇에 걸쳐 놓는다 */
  rest(done) { const { pick: k, dish } = this, W = () => dish.geo, D = unit([0.86, -0.20, 0.43]), at = () => { const w = W(); return [w.x - 0.055, w.y + 0.012, w.floor + 0.022]; }; this.poke(0.26, at, D, { arc: 0.05, done: () => { k.lie = true; this.on('tick', {}); this.tween(0.14, (t) => { k.w = 1 - t; }); } }); this.after(0.36, () => done?.()); }
  /** 꼬치와 거기 꿰인 것 */
  drawPick() {
    const { st, pick: k, guest: g } = this; if (!k.on || !this.bowl.on) return; if (k.stuck) k.tip = this.dishAt(k.stuck); else if (k.lie) { const W = this.dish.geo; k.tip = [W.x - 0.055, W.y + 0.012, W.floor + 0.022]; }
    const K = this.pickAt(k.tip, k.d), out = [], u = { uGulp: k.gulp ?? 99 }, z = [K[8], K[9], K[10]], eye = unit([0, st.cam.pos[1] - k.tip[1], st.cam.pos[2] - k.tip[2]]);
    for (const L of k.load) if (!L.on) {
      // 막대 아이스크림처럼 길게 꿴다. 둘이면 나란히, 셋이면 위에 하나 더. 넓은 면은 보는 쪽을 향한다
      const ax = z.map((v) => -v), sgn = L.m0[0] * ax[0] + L.m0[1] * ax[1] + L.m0[2] * ax[2] < 0 ? -1 : 1, x = ax.map((v) => v * sgn), e = eye[0] * x[0] + eye[1] * x[1] + eye[2] * x[2], n = unit(eye.map((v, i) => v - x[i] * e)), y = cross(n, x), s = [0, 4, 8].map((c) => Math.hypot(L.m0[c], L.m0[c + 1], L.m0[c + 2])), c = k.tip.map((v, i) => v + z[i] * L.deep), m1 = new Float32Array([...x.map((v) => v * s[0]), 0, ...y.map((v) => v * s[1]), 0, ...n.map((v) => v * s[2]), 0, ...c, 1]);
      const t = clamp(k.turn ?? 0), m = M.blend(L.m0, m1, t), w = cross(eye, z), q = k.tip.map((v, i) => v + (z[i] * L.deep + w[i] * L.off[0] + eye[i] * L.off[1]) * t); for (let i = 0; i < 3; i++) m[12 + i] = mix(L.m0[12 + i] + (k.tip[i] - (L.p0 ??= [...k.tip])[i]), q[i], t); L.m = m; out.push([L, m]);
    }
    for (const L of k.load) if (L.on) { const a = L.on, inv = (L.inv ??= rel(a.m0, L.m0)), s = Math.hypot(inv[0], inv[1], inv[2]); L.to ??= M.trs(L.at, L.r, s); out.push([L, M.mul(a.m, M.blend(inv, L.to, clamp(k.turn ?? 0)))]); }
    const items = out.map(([L, m]) => { const q = L.q; return { mesh: this.models.get(q.k.mesh[q.v % q.k.mesh.length]), m, u: { ...L.look, uBend: L.look.uBend.map((v, i) => (i < 3 ? v * mix(1, 0.40, clamp(k.turn ?? 0)) : v)), ...u }, skin: PICK[q.kind]?.skin && q.kind !== 'egg' ? this.skins[PICK[q.kind].skin] : null }; }).filter((q) => q.mesh);
    if (g && k.load.length && k.gulp < 9) { const d = k.gulp - k.tip[1], w = clamp(1 - Math.abs(d - 0.02) / 0.16); if (w > 0) st.shade([k.tip[0], k.gulp + 0.004, k.tip[2] - 0.012], 0.105, 0.085, 0.62 * w, { wall: true, soft: -0.1 }); }
    items.push({ mesh: this.pickMesh(k.used), m: K, skin: null, u: { uRough: 0.50, uSss: 0.28, uSpec: 0.7, ...u } }); this.props.draw(items, st.cam, st.fit, st.light, st.rim);
    if (g && !g.armless && g.armR.pose === 'pick') g.drawGrip(st.toPlateOf(M.point(K, [0, 0, PICKL * (GRIP[g.s.who] ?? 0.8)])), k.w);
  }
  /** 포장해서 보낸다: 컵이 그릇 곁으로 옮겨 앉고, 둘이 함께 오른쪽으로 나간다. 햇빛이 한 번 기울었다가 돌아온다 */
  send(done) {
    const { cup: c, bowl: b } = this, W = this.st.s.bowl, C = this.st.s.cup, side = [W.x - C.x - 0.40, W.y - C.y - 0.04, 0], away = (this.st.wide ? 2.6 : 1.25) + (this.st.out - 1) * (this.st.wide ? 2.6 : 1.3), full = c.fill > 0.05; this.on('slide', {});
    if (full) this.tween(0.42, (t) => { const e = E.io(t); c.o = [side[0] * e, side[1] * e, Math.sin(PI * t) * 0.62]; }, () => { c.o = [...side]; this.on('bowl', {}); });
    this.after(full ? 0.55 : 0.1, () => { this.on('slide', {}); this.tween(0.62, (t) => { const e = E.in(t); b.o[0] = away * e; if (full) c.o[0] = side[0] + away * e; }, () => { b.on = 0; c.on = full ? 0 : 1; this.dish.level = 0; this.dish.resid = 0; this.dishHeap.items.length = 0; this.tween(1.25, (t) => { this.sun = 1 - 0.62 * Math.sin(PI * t); }, () => { this.sun = 1; done?.(); }); }); });
  }
  /** 다가갔을 때 앞쪽 냄비가 흐려지는 정도: [가장 흐린 자리의 반지름(화면 높이에 대고), 흐려지기 시작하는 높이, 가장 흐린 높이] */
  lens() { const k = clamp((this.near.x - 1.05) / 0.28); if (k <= 0) return null; const { st } = this, P = st.s.pan, y = (d) => 1 - st.toScreen([P.x, P.y + P.top * d, P.floor + P.h])[1] / st.h; return [0.0095 * k * k * (3 - 2 * k), y(0.98), y(-0.75)]; }
  /** 모자란 것을 더 보낼 새 그릇을 꺼내 놓는다 */
  anew() { if (this.bowl.on) return; this.dish.level = 0; this.dish.resid = 0; this.dish.fade = 1; this.dishHeap.items.length = 0; this.setOut(true, true); }
  /** 더 달라고 할 때 손님이 빈 그릇을 조리대 쪽으로 밀어 놓는다. 국자는 늘 그 자리에 붓는다 */
  handBack(dur = 0.44) { const b = this.bowl; if (!b.near) return; b.near = false; this.on('slide', {}); this.slideBowl([0, 0, 0], dur, () => b.hop.kick(0.05)); }
  slideBowl(to, dur, done) { const from = [...this.bowl.o]; this.tween(dur, (t) => { this.bowl.o = mix3(from, to, E.io(t)); this.bowl.o[2] += Math.sin(PI * t) * 0.02; }, done); }

  /** 물컵을 손님에게 끼얹듯 건넨다 */
  water(done) { const c = this.cup, g = this.guest, s = this.st.s.cup, to = [(g?.seat ?? 0) - s.x - 0.30, 0.10, 0.62]; this.on('cup', {}); this.tween(0.42, (t) => { const e = E.io(t); c.o = [to[0] * e, to[1] * e, to[2] * e + Math.sin(PI * t) * 0.10]; }, () => { this.on('gulp', {}); const top = [(g?.seat ?? 0), 1.45, 1.10]; for (let i = 0; i < 14; i++) this.after(i * 0.02, () => this.air.drops.push({ p: [top[0] - 0.22 + rnd(-0.05, 0.05), top[1], top[2] + 0.12], v: [rnd(0.35, 0.8), rnd(-0.15, 0.05), rnd(0.1, 0.6)], r: rnd(0.014, 0.026), c: [0.30, 0.36, 0.42], t: 0, floor: 0.7 })); this.after(0.18, () => { this.douse(); done?.(); }); this.after(0.55, () => { const a = [...c.o]; this.tween(0.4, (t) => { c.o = mix3(a, [0, 0, 0], E.io(t)); }); }); }); }
  douse() { const g = this.guest; this.fireTo = 0; if (g) { g.red.to = 0; g.red.k = 40; g.sink.to = 0; } const p = this.st.toPlateOf([g?.seat ?? 0, 1.6, 0.92]); this.air.puff(p[0], p[1] + 0.02, 0.075, 1.1, 9, 0.15); this.on('hiss', {}); }
  /** 매워서 머리에 불이 난다 */
  /** 전화기가 새빨개지고 수화기에서 김이 샌다 */
  steamed() { const g = this.guest; if (!g) return; g.set('red', false); this.fireTo = 0.9; g.ringing = false; for (let i = 0; i < 7; i++) this.after(i * 0.30, () => { g.hop(0.55); g.leaf.kick(i % 2 ? 5 : -5); const s = i % 2 ? 1 : -1, p = this.st.toPlateOf([s * 0.29, 1.24, 0.52]); this.air.puff(p[0], p[1], 0.045, 1.0, 3, -1.1);          // 볕을 받은 김은 벽보다 희다
    if (i % 2) this.on('hiss', {}); }); this.after(2.5, () => { this.fireTo = 0; }); }
  burn(k = 1) { const g = this.guest; if (!g) return; if (g.still) return this.steamed(); g.red.k = 9; g.red.to = 1; g.set('wow'); g.arms('up', 'up'); g.wave = 1; g.leafUp = -0.5; g.sink.to = 0.050; this.after(0.75, () => { this.fireTo = clamp(0.75 + 0.12 * k, 0, 1.1); this.on('fire', { k }); g.hop(1.3); }); }

  // ───── 한 장
  update(dt) {
    this.t += dt; const { st, pot, heap, dish, dishHeap, air, L, board: b, ladle: l, guest: g } = this, P = st.s.pan;
    try { for (const j of [...this.jobs]) { const end = j.at ?? j.from + j.dur; this.due = Math.min(this.t, end); if (j.at != null) { if (this.t >= end) { this.jobs.splice(this.jobs.indexOf(j), 1); j.fn(); } } else { const t = clamp((this.t - j.from) / j.dur); j.run(t); if (t >= 1) { this.jobs.splice(this.jobs.indexOf(j), 1); j.done?.(); } } } } finally { this.due = null; }
    for (let i = 0; i < 3; i++) this.bulbNow[i] += (this.bulbTo[i] - this.bulbNow[i]) * (1 - Math.exp(-dt * 9)); const lamp = this.bulbNow.reduce((a, x) => a + x, 0) / 3; st.lights.bulbK = this.bulbNow.map((x) => (lamp > 0.001 ? x / lamp : 1));
    L.night.to = mix(0.86, 0.45, clamp(lamp)); for (const k in L) L[k].step(dt); st.lights.k.night = Math.max(0, L.night.x); st.lights.k.bulbs = Math.max(0, 1.42 * lamp * (1 + 0.05 * this.flash)); if (st.white) { st.lights.k.night = 1; st.lights.k.bulbs = this.sun ?? 1; st.lights.bulbK = [1, 1, 1]; } this.flash *= Math.exp(-dt * 2.5);
    this.low += (this.lowTo - this.low) * (1 - Math.exp(-dt * 3.2)); if (this.heatOn) this.turn.to = 90 - 42 * this.lowTo; const fl = this.heatOn ? mix(1, 0.40, this.low) : 0; L.flame.to = fl; const nz = 0.93 + 0.05 * Math.sin(this.t * 23) + 0.04 * Math.sin(this.t * 37 + 1.3); st.lights.k.flame = Math.max(0, L.flame.x) * nz; this.fireK += ((this.fireTo ?? 0) - this.fireK) * (1 - Math.exp(-dt * (this.fireTo ? 9 : 14))); st.lights.k.fire = this.fireK * (0.86 + 0.10 * Math.sin(this.t * 29) + 0.08 * Math.sin(this.t * 17 + 2));
    for (const n in this.lit) { const q = this.lit[n]; q.x += (q.to - q.x) * (1 - Math.exp(-dt * 5)); } this.turn.step(dt); this.near.step(dt); st.zoom(this.near.x, this.nearAt); this.bowl.hop.step(dt); this.cup.hop.step(dt);
    // 냄비: 끓을수록 졸아들고 되직해진다
    const boil = smooth(0.38, 1, this.heat) * mix(1, 0.30, this.low); this.melt += dt * boil; const late = smooth(0.35, 1.5, this.melt); pot.boil = boil * (this.heatOn || this.heat > 0.5 ? 1 : 0.6); if (!this.ruled) this.cook = clamp(this.cook + dt * this.heat * (this.heatOn ? 1 / 3.2 : 0)); pot.cook += (this.cook - pot.cook) * (1 - Math.exp(-dt * 2)); const c = redOf(Math.max(0, this.spoons - this.lumps.reduce((a, q) => a + q.m, 0))), solids = heap.items.length;
    const done = smooth(0.02, 0.66, this.cook), rich = clamp(c * 1.6); pot.thick += ((c > 0 ? 0.18 + 0.60 * done * clamp(c * 1.45) : 0.06 * this.cook) - pot.thick) * (1 - Math.exp(-dt * 2.6)); pot.avg = [c, 0, 0]; pot.mixed = clamp((pot.mixed ?? 0) + dt * (0.010 + (0.15 + 0.38 * late) * boil + 0.30 * this.wind + (l.dip ? 1.6 : 0)) * (c ? 1 : 0)); if (!c) pot.mixed = 0; { const l = this.ladle; l.tone = (l.tone ?? 0) + (this.redNow() - (l.tone ?? 0)) * (1 - Math.exp(-dt * 3.2)); } pot.mix = c ? clamp(dt * ((0.03 + 0.85 * late) * boil + 0.22 * this.wind * this.wind + (l.dip ? 2.2 : 0))) : 0.03; this.wind *= Math.exp(-dt * 1.6);
    if (pot.fade >= 1 && !this.filling) { const want = Math.max(0.017, WATER + Math.min(0.022, solids * 0.0016) - (0.007 + 0.019 * rich) * done - 0.0105 * (this.out ?? 0)); if (pot.level > 0.012) pot.level += (want - pot.level) * (1 - Math.exp(-dt * (this.out ? 3.2 : 2.4))); pot.resid = boil > 0.2 ? Math.max(pot.resid, pot.level + 0.010) : pot.resid; } else if (pot.fade < 1 && !this.jobs.some((j) => j.run)) pot.fade = 1;
    if (boil > 0 && R() < boil * dt * (this.calm ? 5 : 10)) this.puff();
    heap.season(c ? clamp(c * 1.1) * clamp(pot.mixed + 0.15) : 0, dt * (0.06 + 1.05 * this.heat)); for (const p of heap.items) p.soft = Math.min(1, p.soft + dt * 0.42 * this.heat); for (const p of heap.items) if (p.kind === 'ramyeon') p.morph = clamp((p.morph ?? 0) + dt * this.heat * 0.42); for (const p of heap.items) if (c) p.coat = Math.min(1, p.coat + dt * 0.5 * clamp(pot.mixed)); if (l.want) this.gather(dt); heap.step(dt, { boil, keep: l.on && l.p[2] < this.potTop() + 0.10 ? [l.p[0] - P.x, l.p[1] - P.y, 0.094 * l.s] : null, want: l.want }); l.s += ((l.dip ? DIP : LADLE) - l.s) * (1 - Math.exp(-dt * 9)); if (this.nest.items.length) this.nest.step(dt, {}); this.dissolve(dt, boil); dishHeap.step(dt, {}); pot.update(dt); if (dish.level > 0 || dishHeap.items.length) dish.update(dt);
    // 도마와 칼
    b.k.step(dt); if (b.open || b.slices.length) { b.chopT = (b.chopT ?? 9) + dt; b.knife = b.chopT < CHOP ? (b.k0 ?? 1) * (1 - (b.chopT / CHOP) ** 2) : b.chopT < 0.090 ? 0 : E.out(clamp((b.chopT - 0.090) / 0.22)) * (b.last && this.t - b.last > 0.30 ? 0.82 + 0.18 * Math.sin(this.t * 2.1) : 1); for (const s of b.slices) { if ((s.born += dt) < 0) continue; const k = Math.exp(-dt * 7); s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= k; s.vy *= k; s.a = Math.max(0.06, s.a - s.va * dt * Math.min(1, s.born * 14)); s.z = mix(0.128, 0.147, s.a / (PI / 2)); s.r = [0, s.a, s.yaw]; } }
    if (b.open && !b.sweeping) { const idle = this.t - b.last; if (b.slices.length && idle > 1.35) this.sweep(); else if (!b.slices.length && idle > 3.2) this.closeBoard(); }
    // 국자의 길
    if (l.keys) { const k = l.keys[0]; if (!k.begun) { k.begun = true; k.o.start?.(); } l.kt += dt; const t = clamp(l.kt / k.d), e = E.io(t); l.p = mix3(l.from.p, k.p, e); l.p[2] += Math.sin(PI * t) * (k.o.arc ?? 0); l.roll = mix(l.from.roll, k.o.roll ?? 0, e); l.pitch = mix(l.from.pitch, k.o.pitch ?? 0, e); l.yaw = mix(l.from.yaw, k.o.yaw ?? YAW, e); if (t >= 1) { k.o.hit?.(); l.keys.shift(); l.kt = 0; l.from = { p: [...l.p], roll: l.roll, pitch: l.pitch, yaw: l.yaw }; if (!l.keys.length) { l.keys = null; const d = l.done; l.done = null; d?.(); } } } else if (l.on) { const st = l.st && this.t - l.st.t < 0.45 ? l.st : null, sw = l.sw != null && this.t - l.sw < 0.62 ? (this.t - l.sw) / 0.62 : null, w = 1 - Math.exp(-dt * (st ? 20 : sw != null ? 16 : 7)); const H = this.restAt(), lag = 1 - Math.exp(-dt * 2.4); l.rest = l.rest && !st && sw == null ? [mix(l.rest[0], H[0], lag), mix(l.rest[1], H[1], lag)] : [...H]; let at = [P.x + l.rest[0] + 0.010 * Math.sin(this.t * 1.7), P.y + l.rest[1], this.potTop() + 0.030 + 0.005 * Math.sin(this.t * 2.3)], tip = LEAN + 0.05 * Math.sin(this.t * 2.3 + 0.6), roll = 0; if (l.bye) at = [l.p[0] + dt * 0.5, l.p[1], l.p[2] + dt * 0.3];
      if (st) { const r = Math.hypot(st.x, st.y), k = r > 0.41 ? 0.41 / r : 1; at = [P.x + st.x * k, P.y + st.y * k, this.potTop() + 0.026]; tip = LEAN + clamp(st.vx * 0.10, -0.16, 0.16); roll = clamp(st.vy * -0.10, -0.16, 0.16); } else if (sw != null) { const a = -0.6 + sw * 6.283, r = 0.27; at = [P.x + Math.cos(a) * r, P.y + Math.sin(a) * r * 0.92, this.potTop() + 0.026]; pot.flow.push(at[0] - P.x, at[1] - P.y, -Math.sin(a) * 1.5, Math.cos(a) * 1.5, 0.14); this.wind = Math.min(1, this.wind + dt * 1.6); }
      l.p = mix3(l.p, at, w); l.pitch = mix(l.pitch, tip, w); l.roll = mix(l.roll, roll, w); if (!l.bye) l.yaw = mix(l.yaw, this.restYaw(), w);
      if (!l.bye && l.sauce < 0.1 && l.p[2] < this.potTop() + 0.048) { l.sauce = 1; pot.ripple(l.p[0] - P.x, l.p[1] - P.y, 0.18, -0.024); } }          // 다시 잠긴 국자에는 국물이 찬다
    for (const q of this.streams ?? []) q.update(dt); this.moveFly(dt); this.steam(dt, boil); air.update(dt);
    if (g) { g.update(dt); if (!g.on) this.guest = null; } this.dishMove(); void P;
  }

  /** 김: 냄비에서는 넓게, 그릇에서는 가늘게 */
  steam(dt, boil) {
    const { st, air, dish } = this, { cam, s } = st, P = s.pan, q = this.calm ? 0.6 : 1, hot = smooth(0.12, 0.9, this.heat); if (hot > 0.02 && this.pot.fade > 0.5) air.rising('pot', dt, q * (1.2 + 3.6 * boil) * hot, () => { const a = R() * 6.283, r = Math.sqrt(R()) * 0.44, p = cam.project([P.x + Math.cos(a) * r, P.y + Math.sin(a) * r * 0.8 + 0.06, P.floor + P.h * 0.9]), u = cam.scaleAt([P.x, P.y, P.floor]); air.wisp(p[0], p[1], u * rnd(0.13, 0.22), rnd(0.20, 0.34) * (0.45 + 0.55 * boil), { life: rnd(1.9, 3.0), vy: u * rnd(0.26, 0.40), vx: rnd(-0.012, 0.016), grow: 1.35 }); });
    for (const [x, y, z, w] of s.steam ?? []) air.rising('pan' + x, dt, q * 1.5, () => { const p = cam.project([x + rnd(-w, w), y + rnd(-w, w) * 0.6, z]), u = cam.scaleAt([x, y, z]); air.wisp(p[0], p[1], u * rnd(0.12, 0.19), rnd(0.16, 0.26), { life: rnd(2.2, 3.4), vy: u * rnd(0.20, 0.30), vx: rnd(-0.006, 0.008), grow: 1.3 }); });
    if (dish.level > 0.02 && this.bowl.on) air.rising('dish', dt, q * 2.6, () => { const p = cam.project([dish.geo.x + rnd(-0.10, 0.10), dish.geo.y + rnd(-0.05, 0.08), dish.geo.floor + 0.12]), u = cam.scaleAt([dish.geo.x, dish.geo.y, dish.geo.floor]); air.wisp(p[0], p[1], u * rnd(0.07, 0.11), rnd(0.22, 0.34), { life: rnd(1.3, 2.0), vy: u * rnd(0.24, 0.34), vx: rnd(-0.008, 0.012), grow: 1.2 }); });
  }

  /** 쥐거나 던진 떡과 어묵은 말랑해서, 양 끝이 처지고 움직임을 뒤따라 휘청인다 */
  sway(f, dt) {
    const v = f.was ? f.p.map((x, i) => (x - f.was[i]) / dt) : [0, 0, 0], a = f.wasV ? v.map((x, i) => (x - f.wasV[i]) / dt) : [0, 0, 0]; f.was = [...f.p]; f.wasV = v; f.b ??= [0, 0, -0.4]; f.bv ??= [0, 0, 0];
    for (let n = 0; n < 3; n++) for (let i = 0; i < 3; i++) { const to = clamp((i === 2 ? -0.80 : 0) - a[i] * 0.030, -2.6, 2.6); f.bv[i] += ((to - f.b[i]) * 820 - f.bv[i] * 10) * dt / 3; f.b[i] = clamp(f.b[i] + f.bv[i] * dt / 3, -3, 3); }
  }
  swayOf(f) { const m = M.trs([0, 0, 0], f.r), b = f.b, at = (c) => (b ? b[0] * m[c] + b[1] * m[c + 1] + b[2] * m[c + 2] : 0), o = f.bend ?? FLAT; return f.kind === 'eomuk' ? [0, 0, o[2] + at(8) * 1.35, 0.75] : [0, o[1] + at(4), o[2] + at(8), 0]; }

  moveFly(dt) {
    const P = this.st.s.pan; for (const f of this.fly) {
      f.t += dt; if (f.mode === 'held') { const k = 420, c = 30, n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let j = 0; j < n; j++) for (let i = 0; i < 3; i++) { f.v[i] += ((f.to[i] - f.p[i]) * k - f.v[i] * c) * h; f.p[i] += f.v[i] * h; } f.s += (1.10 - f.s) * (1 - Math.exp(-dt * 12)); const tx = clamp(-f.v[1] * 0.14, -0.5, 0.5), ty = clamp(f.v[0] * 0.14, -0.5, 0.5); f.r[0] += (tx - f.r[0]) * (1 - Math.exp(-dt * 12)); f.r[1] += (ty + (f.item === 'gochu' ? 0.05 : 0) - f.r[1]) * (1 - Math.exp(-dt * 12)); if (f.item === 'gochu') f.load = Math.min(1, f.load + dt * 7); }
      else if (f.mode === 'toss' || f.mode === 'back') { const t = clamp(f.t / f.dur), e = f.h < 0.03 ? t * t : t; f.p = mix3(f.from, f.end, e); f.p[2] += 4 * f.h * t * (1 - t); if (f.r0) for (let i = 0; i < 3; i++) f.r[i] = f.r0[i] + (f.spin?.[i] ?? 0) * t; if (f.item === 'gochu') { f.r = [f.r0 ? mix(f.r0[0], 0, t) : 0, mix(f.r0?.[1] ?? 0, 0.05, t), mix(f.r0?.[2] ?? -0.75, -0.75, t)]; f.load = f.empty ? 0 : Math.min(1, f.load + dt * 7); } f.s = mix(f.s0, f.mode === 'back' ? 1 : f.s1 ?? growOf(f.kind), t); if (t >= 1) { if (f.mode === 'back') { f.mode = 'gone'; this.on('put', { item: f.item }); } else this.land(f); } }
      else if (f.mode === 'nudge') { const t = f.t / 0.36, q = t < 1 ? t : (t - 1) / 0.62, h = t < 1 ? 0.105 : 0.036; f.p[2] = f.from[2] + 4 * h * clamp(q) * (1 - clamp(q)); const w = Math.sin(PI * clamp(q)) * (t < 1 ? 1 : -0.4); f.r[0] = f.leek ? 0 : 0.32 * w; f.r[1] = f.leek ? -0.26 * w : 0.10 * Math.abs(w); if (t >= 1.62) f.mode = 'gone'; }
      else if (f.mode === 'drop') { const t = clamp(f.t / f.dur), G = this.dish.geo, m1 = M.move(f.heap.matrix(f.it), [G.x, G.y, G.floor]); f.mat = M.blend(f.m0, m1, t); f.mat[14] = mix(f.m0[14], m1[14], t * t) + 0.050 * Math.sin(PI * t); f.p = [f.mat[12], f.mat[13], f.mat[14]]; if (t >= 1) { f.heap.put(f.it); this.dish.ripple(f.it.x, f.it.y, 0.05, -0.012); this.on('plate', { item: f.item }); f.mode = 'gone'; } }
      else if (f.mode === 'pour') { const t = clamp(f.t / 0.42); f.r[0] = -2.2 * E.io(clamp(t / 0.45)); f.p[2] = f.end[2] + 0.03 * Math.sin(PI * t); if (!f.dropped && t > 0.42) { f.dropped = true; f.load = 0; const x = f.end[0] - P.x, y = f.end[1] - P.y, lump = { x, y, z: this.pot.level, a: 0.6, m: 1, vx: 0, vy: 0, next: 0 }; this.tween(0.15, (q) => { f.blob = [f.end[0], f.end[1], mix(f.end[2] - 0.05, P.floor + lump.z, q * q)]; }, () => { f.blob = null; this.spoons++; this.melt = 0; this.lumps.push(lump); this.pot.flakesTo(Math.min(240, 90 + 50 * this.spoons)); this.pot.spill(x, y, 0.095, 0.8); this.pot.ripple(x, y, 0.12, -0.030); this.air.splash([f.end[0], f.end[1], P.floor + this.pot.level + 0.01], 3, SAUCE(0.8), 0.6, P.floor); this.on('land', { item: 'gochu', x }); this.stirRound(x, y); f.landed = true; }); } if (t >= 1 && f.landed) { f.mode = 'back'; f.t = 0; f.r0 = [...f.r]; f.spin = [2.2, 0, 0]; f.from = [...f.p]; f.s0 = f.s; const T = this.st.s.trays.find((q) => q.name === 'gochu'); f.end = [T.x, T.y, 0.02]; f.h = 0.10; f.dur = 0.30; f.empty = true; } }
      else if (f.mode === 'crack') { const t = clamp(f.t / 0.55); f.open = E.out(clamp((t - 0.16) / 0.5)); f.p[2] = f.end[2] + 0.02 * Math.sin(PI * t); if (!f.dropped && t > 0.30) { f.dropped = true; const x = f.end[0] - P.x, y = f.end[1] - P.y; this.tween(0.16, (q) => { f.yolk = [f.end[0], f.end[1], mix(f.end[2] - 0.05, P.floor + this.pot.level, q * q)]; }, () => { f.yolk = null; f.landed = true; const it = this.heap.add('egg', x, y, { drop: 0.01 }); it.vz = -0.4; this.pot.ring(x, y, 0.8); this.pot.ripple(x, y, 0.13, -0.028); this.air.splash([f.end[0], f.end[1], P.floor + this.pot.level], 4, this.splashColor(), 0.6, P.floor); this.on('land', { item: 'egg', x }); }); } if (t >= 1) f.mode = 'gone'; f.fade = 1 - smooth(0.75, 1, t); }
      if (!f.it && dt > 0 && (f.kind === 'tteok' || f.kind === 'eomuk')) this.sway(f, dt);
    } this.fly = this.fly.filter((f) => f.mode !== 'gone');
  }
  /** 떨어진 고추장 덩이: 반쯤 잠긴 채 떠다니며 붉은 구름을 풀어 놓는다. 젓거나 끓으면 빨리 녹는다 */
  dissolve(dt, boil) {
    const { pot, heap, ladle: l } = this, P = this.st.s.pan, f = pot.flow, near = l.on && l.p[2] < this.potTop() + 0.10 ? 0.094 * l.s + 0.055 : 0; for (const q of this.lumps) { const k = Math.min(1, dt * 6); if (near) { const dx = q.x - l.p[0] + P.x, dy = q.y - l.p[1] + P.y, d = Math.hypot(dx, dy) || 1e-4; if (d < near) { const w = (near - d) * (1 - Math.exp(-dt * 22)); q.x += dx / d * w; q.y += dy / d * w; } }          // 국자가 들어오면 옆으로 밀려난다
      q.vx += (f.at(f.u, q.x, q.y) * 0.7 - q.vx) * k; q.vy += (f.at(f.v, q.x, q.y) * 0.7 - q.vy) * k; q.x += q.vx * dt; q.y += q.vy * dt; q.a += (q.vx - q.vy) * dt * 3; const r = Math.hypot(q.x, q.y); if (r > 0.44) { q.x *= 0.44 / r; q.y *= 0.44 / r; } q.m -= dt * (0.09 + 0.24 * boil + 0.30 * this.wind + (l.dip ? 2.4 : 0)); q.z += (Math.max(pot.level - 0.020, heap.support(q.x, q.y, null, heap.items.length) - 0.014) - q.z) * (1 - Math.exp(-dt * 12)); if ((q.next -= dt) <= 0) { q.next = 0.06; pot.spill(q.x + rnd(-0.035, 0.035), q.y + rnd(-0.035, 0.035), 0.060 + 0.05 * (1 - q.m), 0.15 + 0.16 * boil); if (boil > 0.04 && R() < 0.75) { const a = R() * 6.283, v = 0.25 + 0.95 * boil; f.push(q.x + Math.cos(a) * 0.12, q.y + Math.sin(a) * 0.12, Math.cos(a) * v - Math.sin(a) * 0.5 * v, Math.sin(a) * v + Math.cos(a) * 0.5 * v, 0.15); } }          // 끓는 물이 덩이에서 붉은 갈래를 실어 간다
     } this.lumps = this.lumps.filter((q) => q.m > 0.02);
  }
  /** 끓어오른다: 재료가 덮지 않은 자리에서 큰 거품 하나가 부풀고, 곁에서 작은 것이 하나둘 따라 오른다. 점이 빽빽해지지 않게 냄비에는 아홉까지만 둔다 */
  puff() { const { pot, heap } = this; let x = 0, y = 0; for (let i = 0; i < 8; i++) { const a = R() * 6.283, r = 0.05 + 0.41 * Math.sqrt(R()); x = Math.cos(a) * r; y = Math.sin(a) * r; if (heap.support(x, y, null, heap.items.length) < pot.level - 0.012) break; } const b = rnd(0.044, 0.082); pot.bubble(x, y, b, rnd(0.42, 0.85)); for (let i = Math.floor(R() * 2.4); i > 0; i--) { const a = R() * 6.283, s = b * rnd(0.40, 0.62), d = b * 0.74 + s * 0.30; this.after(rnd(0.05, 0.22), () => pot.bubble(x + Math.cos(a) * d, y + Math.sin(a) * d, s, rnd(0.26, 0.5))); } if (R() < 0.3) pot.flow.push(x, y, rnd(-0.16, 0.16), rnd(-0.16, 0.16), 0.18); }
  /** 숟갈로 두어 번 저어 푼다 */
  stirRound(x, y) { const a0 = Math.atan2(y, x), r = Math.max(0.16, Math.hypot(x, y)); this.wind = Math.max(this.wind, 0.5); for (let i = 0; i < 6; i++) this.after(i * 0.05, () => { const a = a0 + i * 0.7; this.pot.flow.push(Math.cos(a) * r, Math.sin(a) * r, -Math.sin(a) * 0.9, Math.cos(a) * 0.9, 0.15); }); }
  /** 손가락으로 젓는다 */
  stir(x, y, vx, vy) { const l = this.ladle; if (!l.on) this.showLadle(true); l.st = { x, y, vx, vy, t: this.t }; this.pot.flow.push(x, y, clamp(vx, -2.2, 2.2), clamp(vy, -2.2, 2.2), 0.13); const v = Math.hypot(vx, vy); this.wind = Math.min(1, this.wind + v * 0.03); if (v > 0.4 && R() < 0.5) this.pot.ripple(x, y, 0.07, -0.008); }
  /** 냄비에서 짚은 조각 */
  pieceAt(p, d0 = 0.13) { let best = null; for (const q of this.heap.items) { const d = Math.hypot(q.x - p[0], q.y - p[1]) - (q.k.light ? 0 : 0.05); if (d < d0) { d0 = d; best = q; } } return best; }
  /** 파는 두 조각씩 썰리니 뺄 때도 가까운 한 조각이 함께 나온다 */
  mate(q) { return this.heap.items.filter((p) => p !== q && p.kind === q.kind).sort((a, b) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y))[0]; }
  /** 냄비에서 꺼내 통으로 되돌린다 */
  pluck(q) { const P = this.st.s.pan; this.heap.remove(q); const f = { item: q.kind, kind: q.kind, p: [P.x + q.x, P.y + q.y, P.floor + q.z], r: [q.k.roll ? q.roll : 0, 0, q.a], s: q.k.g, n: ++this.count, vi: q.v, coat: q.coat * q.k.coat, stain: q.stain, tint: q.tint, bend: this.heap.bend(q) }; f.r0 = [...f.r]; f.spin = [rnd(-1, 1), rnd(-0.5, 0.5), rnd(-1, 1)]; this.fly.push(f); this.back(f); f.h = 0.30; f.dur = 0.42; this.pot.ripple(q.x, q.y, 0.09, 0.02); this.on('pluck', { item: q.kind }); }

  dishMove() { const { dish, bowl: b, bowlAt: B, st } = this, W = st.s.bowl, z = b.hop.x; dish.geo.x = B[0] + b.o[0]; dish.geo.y = B[1] + b.o[1]; dish.geo.floor = B[2] + W.floor + b.o[2] + z; }
  shiftOf(at, o) { const c = this.st.cam, p = c.project(at), q = c.project([at[0] + o[0], at[1] + o[1], at[2] + o[2]]); return [q[0] - p[0], q[1] - p[1]]; }
  M0(f) { return f.mat ?? M.trs(f.p, f.r, f.s); }
  /** 양념이 묻은 조각의 겉면 값(국자 속, 그릇으로 떨어지는 것, 입으로 가는 것) */
  look(q, heap) { const c = this.redNow(), a = { uHor: 1, uWarm: c > 0.03 || q.stain > 0.05 ? 1 : 0, uCoat: q.coat * q.k.coat, uStain: q.stain, uThick: this.pot.thick, uSauce: SAUCE(c || 0.02), uWet: 0.35, uMorph: q.morph ?? 0, uBend: heap.bend(q) }; return q.kind === 'pa' ? { ...a, uInner: 1, uTint: q.tint, uWet: 0.6 } : { ...(q.kind === 'egg' ? { uRough: 0.2, uSss: 0.6 } : PICK[q.kind]?.u), ...a, uTint: q.tint ?? q.k.tint ?? [1, 1, 1] }; }
  drawFood(add, q, heap, m) { const k = PICK[q.kind]; add(q.k.mesh[q.v % q.k.mesh.length], m, this.look(q, heap), k?.skin && q.kind !== 'egg' ? this.skins[k.skin] : null); }

  draw(dt) {
    this.lag = 1 - Math.exp(-dt * 32.7);
    const { st, pot, heap, dish, dishHeap, air, props, models: m, board: b, ladle: l, guest: g, bowl, cup } = this, { s, cam, fit } = st, P = s.pan; pot.compose(heap.list()); const full = dish.level > 0.001 || dishHeap.items.length || dish.resid > 0; if (full) dish.compose(dishHeap.list());
    const plate = st.panPlate(pot.bounds(cam)); st.begin(dt); st.drawBack(); if (!st.white) air.snow(this.calm ? 0.6 : 1); g?.drawBehind();
    st.drawFront(); if (this.kettle?.home && st.wide && s.spotS) st.sprite('spot', s.spotBox, s.spotS, { fade: this.kettle.k }); const top = this.fireK > 0.02 && g && !g.still ? g.crown() : null; if (top) { const [x, y, k] = top, w = 0.112 * k / cam.aspect; air.fire([x - w, y - 0.040 * k, x + w, y + (st.wide ? 0.195 : 0.132) * k], this.fireK, st.wide ? 1.15 : 1.55); }          // 불은 천막 앞으로 솟고, 세로 화면에서는 말 바로 밑까지만 솟는다. 머리는 뒤에 그려 불의 밑동을 가린다
    if (!st.white) for (const n in this.lit) if (this.lit[n].x > 0.01) { const box = this.boxOf(n); if (box) st.spot(box, this.lit[n].x * (0.95 + 0.38 * Math.sin(this.t * 3.4))); }
    for (const t of s.trays) { const k = this.lids[t.name]; if (k < 1 && s.lidS?.[t.name]) { const e = E.in(k), side = Math.sign(t.x - s.pan.x) || 0, dx = side * ((!st.wide ? 0.75 : 0.55) + st.over) * e, dy = !st.wide && !side ? -0.42 * e : 0.012 * Math.sin(PI * Math.min(1, k * 3)); st.sprite('lid_' + t.name, s.lidBox[t.name], s.lidS[t.name], { shift: [dx, dy] }); } }
    { const k = clamp(this.lit.knob?.x ?? 0), p = st.wide ? [s.knob[0] + 0.185, s.knob[1] - 0.005, 0.002] : [s.knob[0] + 0.062, s.knob[1] + 0.236, 0.002]; st.icon(p, st.wide ? 0.043 : 0.047, st.white ? [mix(0.42, 1.30, k), mix(0.43, 1.02, k), mix(0.45, 0.18, k), 0.95] : [mix(0.004, 1.90, k), mix(0.006, 0.62, k), mix(0.010, 0.10, k), mix(0.74, 0.95, k)]); }
    st.knob(clamp(this.turn.x, 0, 90)); st.flames(Math.max(0, st.lights.k.flame));
    // 선반 위: 물컵, 손, 그릇
    const cs = this.shiftOf([s.cup.x, s.cup.y, s.cup.z], [cup.o[0], cup.o[1], cup.o[2] + cup.hop.x]); if (g?.still) st.shade([g.seat, 1.205, s.ledge.z + 0.002], 0.33, 0.29, 0.42, { soft: 0.35 }); const cupUp = cup.on === 0, drawCup = (o) => { if (cupUp) return; st.sprite('cup', s.cupBox, s.cupS, { shift: cs, ...o }); if (cup.fill > 0.02) st.pool([s.cup.x + cup.o[0], s.cup.y + cup.o[1], s.cup.z + cup.o[2] + cup.hop.x], cup.fill, this.redNow() < 0.03 ? CLEAR : SAUCE(this.redNow())); }; if (cup.o[2] < 0.04 && !cup.o[0]) drawCup({ rim: true });
    if (g?.on && g.hands.x > 0.3) for (const [a, sd] of [[g.armL, -1], [g.armR, 1]]) if (a.pose === 'rest') st.shade([(g.seat ?? 0) + g.x.x + sd * 0.168, 1.150, s.ledge.z + 0.002], 0.135, 0.075, 0.55 * clamp(a.k.x), { soft: 0.0 }); g?.drawFront();
    if (bowl.on) { const o = [bowl.o[0], bowl.o[1], bowl.o[2] + bowl.hop.x], sh = this.shiftOf(this.bowlAt, o); st.shade([this.bowlAt[0] + o[0], this.bowlAt[1] + o[1], s.bowl.z + 0.002], 0.25, 0.20, 0.42 * (1 - clamp(o[2] * 4)), {}); st.sprite('bowl', s.bowlBox, s.bowlS, { shift: sh, rim: true }); if (full) dish.draw(cam, fit, st.light, { floorColor: [0.62, 0.60, 0.53], rim: st.rim, resY: st.fit[1] * st.h * st.dpr }); }
    this.drawPick(); g?.drawSign(); if (cup.o[2] >= 0.04 || cup.o[0]) drawCup({ rim: cup.o[2] < 0.04 });
    pot.draw(cam, fit, st.light, { plate, plateBox: st.panBox, mirror: st.wide ? [0.52, 0.42] : [1, 0.62], resY: st.fit[1] * st.h * st.dpr, spec: 1 - 0.80 * clamp((this.near.x - 1.03) / 0.20) });          // 먹는 동안 다가가면 앞쪽 국물에 맺힌 전구 빛은 잦아든다
    st.glow();
    // 김
    air.steam();
    this.drawHand(props, m, cam, fit, P); air.drawDrops(); st.end({ ev: 1 + 0.04 * this.flash, glow: st.white ? 0.03 : 0.055, vig: st.white ? 0.05 : 0.30, dim: this.dim, near: this.lens(), edge: [[this.pot, this.heap], [this.dish, this.dishHeap]].filter(([p, h]) => h.items.length || p.level > 0.002).map(([{ geo: q }]) => { const at = [q.x, q.y, q.floor + q.h * 0.6], [x, y] = st.toScreen(at), k = st.px(at) * q.top * 1.02; return [x / st.w, 1 - y / st.h, k / st.w, k * 0.80 / st.h]; }) });
  }

  boxOf(n) { const { s, cam } = this.st, pts = n === 'bowl' ? [[this.bowlAt[0] - 0.36, this.bowlAt[1] - 0.26, 0.1], [this.bowlAt[0] + 0.36, this.bowlAt[1] + 0.26, 0.1]] : n === 'cup' ? [[s.cup.x - 0.2, s.cup.y - 0.2, 0.1], [s.cup.x + 0.2, s.cup.y + 0.2, 0.26]] : n === 'knob' ? [[s.knob[0] - 0.24, s.knob[1] - 0.24, 0], [s.knob[0] + 0.24, s.knob[1] + 0.24, 0.05]] : null, t = s.trays.find((q) => q.name === n); const q = pts ?? (t && [[t.x - t.w * 0.58, t.y - t.d * 0.58, 0], [t.x + t.w * 0.58, t.y + t.d * 0.58, 0.02]]); if (!q) return null; const a = cam.project(q[0]), b = cam.project(q[1]), c = cam.project([q[0][0], q[1][1], q[1][2]]), d = cam.project([q[1][0], q[0][1], q[0][2]]); return [Math.min(a[0], c[0]), Math.min(a[1], d[1]), Math.max(b[0], d[0]), Math.max(b[1], c[1])]; }

  /** 손에 들렸거나 날아가는 것, 도마, 국자 */
  drawHand(props, m, cam, fit, P) {
    const { st, board: b, ladle: l } = this, { s } = st, out = []; let ride = null; const add = (mesh, mat, u = {}, skin = null) => { const q = m.get(mesh); if (q) out.push({ mesh: q, m: mat, u, skin, fit: ride }); };
    const ground = (f) => { const over = Math.hypot(f.p[0] - P.x, f.p[1] - P.y) < P.top, z = over ? P.floor + this.pot.level + 0.004 : f.p[1] > s.ledge.y0 ? s.ledge.z + 0.004 : 0.075, h = Math.max(0, f.p[2] - z); const k = f.wide ?? 1; if (h < 0.9) st.shade([f.p[0], f.p[1], z], (0.17 + h * 0.16) * k, (0.11 + h * 0.16) * k, 0.46 * Math.exp(-h * 4.2), { rot: f.r[2], soft: -0.15 }); };
    if (this.kettle) { const K = this.kettleM(), { p, k } = this.kettle, over = Math.hypot(p[0] + 0.30 - P.x, p[1] - P.y) < 0.9, h = clamp(p[2] / 0.8); st.shade([p[0] + mix(0.05, 0.16, h), p[1] - mix(0.02, 0.10, h), over ? P.floor + P.h : mix(0.002, 0.075, h)], mix(0.30, 0.44, h), mix(0.25, 0.36, h), mix(0.62, 0.30, h) * k, { soft: mix(0.05, 0.3, h) }); add('kettle', K, { uMetal: 1, uRough: 0.20, uBrush: 0, uBelow: STEEL, uTint: BRASS, uFade: k }); add('kettlek', K, { uRough: 0.3, uSss: 0, uFade: k }); }
    if (this.cover) { const { p, r } = this.cover, K = M.trs(p, r), { dome, knob } = this.lidMesh(), h = p[2] - P.floor - P.h, d = Math.hypot(p[0] - P.x, p[1] - P.y); if (d < 1.5) st.shade([mix(P.x, p[0], 0.9), p[1] - 0.02, P.floor + P.h * 0.9], 0.70 + 0.3 * h, 0.66 + 0.3 * h, 0.80 * Math.exp(-Math.max(0, h) * 1.6), { soft: 0.1 }); out.push({ mesh: dome, m: K, skin: null, u: st.white ? { uRough: 0.14, uSss: 0.1, uWet: 0.5 } : { uMetal: 1, uRough: 0.115, uBrush: 0, uBelow: STEEL } }, { mesh: knob, m: K, skin: null, u: { uRough: 0.24, uSss: 0 } }); }
    if (b.k.x > 0.005) {
      const [bx, by] = s.board, k = b.k.x, box = s.boardBox, at = !st.wide ? [0, (k - 1) * (box[3] + 0.06)] : [(k - 1) * (box[2] + 0.06 + st.over), 0]; if (s.boardS) st.sprite('board', box, s.boardS, { shift: at });
      { const z0 = 0.110, ox = bx, oy = by, f0 = st.fit, moved = st.fit = [f0[0], f0[1], f0[2] + 2 * at[0] * f0[0], f0[3] + 2 * at[1] * f0[1]]; ride = moved; b.leekY = 0.02; const cx = this.cutX(b.cut - (b.chopT < CHOP ? 2 : 0)) + 0.028, left = -0.595;
        if (!b.sweeping || b.cut < CUTS) { st.shade([ox + (left + cx) / 2, oy + b.leekY - 0.012, z0 + 0.001], (cx - left) / 2 + 0.03, 0.062, 0.55, { soft: 0.2 }); add('leek', M.trs([ox + left, oy + b.leekY, z0]), { uRough: 0.26, uSss: 0.5, uWet: 0.15, uClipB: cx - left, uClipK: SLOPE }); }
        for (const q of b.slices) { if (q.born < 0) continue; const push = (b.push ?? 0) * (b.sweeping ? 0.10 : 0); st.shade([ox + q.x, oy + q.y + push, z0 + 0.001], 0.050, 0.042, 0.45, { soft: 0.1 }); add('pa' + (q.vi % 4), M.mul(M.trs([ox + q.x, oy + q.y + push, q.z - 0.110 + z0], [0, q.a, q.yaw], q.s), M.trs([0, 0, 0], [0, 0, PI / 2])), { uInner: 1, uTint: q.tint, uRough: 0.3, uSss: 0.5, uWet: 0.35 }); }
        const kn = b.knife, sw = b.sweeping ? 1 : 0, kx = this.cutX(Math.min(CUTS, b.cut + (b.chopT < 0.095 ? 0 : 2))) + 0.028, S = 0.80, yaw = SLANT - PI / 2, tilt = 0.38 * kn * (1 - sw), lift = kn * 0.09, hx = Math.cos(yaw), hy = Math.sin(yaw), mid = -0.34 * S; b.kx = (b.kx ?? kx) + (kx - (b.kx ?? kx)) * (this.lag ?? 0.42); const px = ox + b.kx + hx * mid + 0.007 - 0.045 * kn * (1 - sw), py = oy + b.leekY + hy * mid + (sw ? (b.push ?? 0) * 0.22 : 0), K = M.mul(M.trs([px, py, z0 + 0.003 + sw * 0.02], [sw * -0.55, -tilt, yaw], S), M.trs([0.70, 0, 0.174])); st.shade([ox + b.kx - 0.02, oy + b.leekY - 0.05, z0 + 0.001], 0.05 + lift * 0.3, 0.30, 0.34, { rot: yaw + PI / 2, soft: 0 }); add('knife', K, { uMetal: 1, uRough: 0.17, uBelow: BOARD }); add('knifeh', K, { uRough: 0.42 }); ride = null; st.fit = f0;
      }
    }
    for (const f of this.fly) {
      if (f.mode !== 'crack') ground(f); const u = { uHor: Math.hypot(f.p[0] - P.x, f.p[1] - P.y) < 0.8 && (f.coat ?? 0) > 0 ? 1 : 0, uWarm: (f.stain ?? 0) > 0.05 ? 1 : 0, uCoat: f.coat ?? 0, uStain: f.stain ?? 0, uThick: this.pot.thick, uSauce: SAUCE(this.redNow() || 0.5), uFade: f.fade ?? 1 }; if (st.white) { const e = clamp((f.p[2] - 0.10) / 0.22); u.uTint = [mix(0.52, 1, e), mix(0.545, 1, e), mix(0.585, 1, e)]; }          // 통 언저리는 그늘이라 구운 재료와 밝기를 맞춘다
      if (f.item === 'gochu') { const K = M.trs(f.p, f.r, 1.15); add('spoon', K, { uMetal: 1, uRough: 0.13, uBelow: STEEL }); if (f.load > 0.01) add('blob', M.mul(K, M.trs([0, 0, -0.010 + 0.008 * f.load], [0, 0, 0], [1.08, 1.12, 1.45 * f.load])), PASTE); if (f.blob) add('blob', M.trs(f.blob, [0, 0, 0.6], [1.12, 1.12, 1.75]), PASTE); continue; }
      if (f.it) { this.drawFood(add, f.it, f.heap, f.mat); continue; }
      if (f.leek) { add('leek', this.M0(f), { uRough: 0.26, uSss: 0.5, uWet: 0.15 }); continue; }
      if (f.item === 'pa') { add(f.mesh ?? 'pa' + ((f.vi ?? 0) % 4), this.M0(f), { ...u, uInner: 1, uTint: f.tint ?? [0.6, 0.75, 0.4], uRough: 0.3, uSss: 0.5, uWet: 0.35 }); continue; }
      if (f.item === 'egg' && !f.dish) { const o = f.open ?? 0, q = PICK.egg.u, base = M.trs(f.p, [f.r[0] + 1.35, f.r[1], f.r[2]], 1.05); add('shell0', M.mul(base, M.trs([-0.045 * o, 0, 0.075 * o], [0, -1.0 * o, 0])), { ...q, uFade: f.fade ?? 1 }); add('shell1', M.mul(base, M.trs([-0.045 * o, 0, -0.075 * o], [0, 1.0 * o, 0])), { ...q, uFade: f.fade ?? 1 }); if (f.yolk) add('egg', M.trs(f.yolk, [0, 0, 0], [0.62, 0.62, 1.9]), { uRough: 0.12, uWet: 1, uSss: 0.6 }); continue; }
      const k = PICK[f.kind], q = f.kind === 'egg' ? { uRough: 0.2, uSss: 0.6, uWet: 0.5 } : k.u; add(f.kind === 'egg' ? 'egg' : k.mesh[(f.vi ?? f.n) % k.mesh.length], this.M0(f), { ...q, ...u, uRaw: (f.kind === 'tteok' ? 1 : f.kind === 'eomuk' ? 0.7 : 0) * clamp(1 - (f.coat ?? 0) * 1.4), uMorph: f.morph ?? 0, uBend: f.kind === 'tteok' || f.kind === 'eomuk' ? this.swayOf(f) : FLAT }, k.skin ? this.skins[k.skin] : null);
    }
    for (const q of this.lumps) { const k = Math.cbrt(q.m); add('blob', M.trs([P.x + q.x, P.y + q.y, P.floor + q.z], [0, 0, q.a], [1.36 * k, 1.36 * k, 1.60 * k]), { ...PASTE, uHor: 1, uWarm: 1, uFade: smooth(0, 0.22, q.m) }); }
    if (l.on) { const K = this.ladleM(); ground({ p: [l.p[0], l.p[1], l.p[2] - 0.06], r: [0, 0, 0], wide: 1.25 }); const under = Math.hypot(l.p[0] - P.x, l.p[1] - P.y) < P.top && this.potTop() > l.p[2] + 0.012; const c = l.tone ?? this.redNow(), broth = SAUCE(c), red = smooth(0.09, 0.30, c), dye = smooth(0.02, 0.10, c), deep = smooth(0.09, 0.22, c), wet = broth.map((x, i) => mix(BRINE[i], x, red)), held = l.sauce > 0.1,  over = Math.hypot(l.p[0] - P.x, l.p[1] - P.y) < P.top, uSink = over ? this.potTop() + 0.002 : -9, skin = st.white ? { uTint: [0.10, 0.10, 0.105], uRough: 0.10, uSss: 0, uSink, uSauce: wet } : { uMetal: 1, uRough: 0.13, uBrush: 0, uBelow: over ? broth.map((x, i) => mix(STEEL[i], x * 0.62, red)) : STEEL, uSink, uSauce: wet }; if (under || held) l.film = smooth(0.10, 0.32, c); add('ladle', K, st.white ? skin : { ...skin, uStain: l.film ?? 0, uTea: under || held ? [mix(mix(0.90, 0.94, dye), 0.80, deep), mix(mix(0.74, 0.46, dye), 0.17, deep), mix(mix(0.46, 0.10, dye), 0.030, deep)] : [1, 1, 1] }); { const H = this.handleM(); add('ladleh', H, st.white ? skin : { ...skin, uRough: 0.15, uBelow: [0, 0, 0], uGlow: over ? 0.7 : 0, uSauce: [wet[0] * 0.80, wet[1] * mix(1, 1.9, red), wet[2] * mix(1, 1.6, red)] }); add('ladleg', H, { uRough: 0.34, uSss: 0, uSpec: 1.2 }); }          // 국물 밑으로 들어간 데는 보이지 않는다
      if (held || under) { const m = M.mul(M.mul(M.trs(l.p, [0, 0, l.yaw]), M.trs([0, 0, 0], [l.roll * 0.45, l.pitch * 0.45, 0], l.s)), M.trs([0, 0, over ? clamp((this.potTop() + 0.003 - l.p[2]) / l.s, -0.016, -0.004) : -0.016]));          // 맑은 물 위로 붉은 국물이 차오른다
        if (red < 0.98) add('pool', m, { uClear: 1, uWarm: 1, uSauce: wet, uRough: 0.06, uWet: 1, uSss: 0, uRip: st.white ? 0.20 : 0.55, uTime: this.t }); const fresh = smooth(0.14, 0.42, c); if (red > 0.02) add('pool', m, { uTint: broth.map((x, i) => mix([0.80, 0.27, 0.036][i], x, fresh)).map((x, i) => Math.sqrt(st.white ? x * [0.90, 0.60, 0.60][i] * 0.86 : x)), uRough: 0.07, uWet: 1, uSss: 0, uSpec: st.white ? 0.34 : 1, uRip: st.white ? 0.30 : 0.55, uTime: this.t, uWarm: 1, uFade: red }); }
      for (const q of this.nest.items) this.drawFood(add, q, this.nest, this.nestAt(q)); }
    for (const q of this.streams ?? []) { const w = q.mesh(), c = this.redNow(); if (w) out.push({ mesh: w, m: M.id(), skin: null, front: true, u: q.clear || c < 0.03 ? { uClear: 1, uRough: 0.06, uWet: 1, uSss: 0, ...(q.tint ? { uWarm: 1, uSauce: q.tint } : {}) } : { uTint: SAUCE(c).map((x) => Math.sqrt(x)), uRough: 0.08, uWet: 1, uSss: 0.12, uWarm: 1 } }); }
    props.draw(out, cam, fit, st.light);
  }
  /** blob 모형은 고추장 빛(#8A1207)이라, 국물 빛이 되도록 곱할 값 */
  blobTint(c) { const s = SAUCE(c), b = [0.541, 0.071, 0.027]; return s.map((x, i) => Math.min(12, Math.sqrt(x) / b[i])); }

  /** 이 장의 화면을 사진 한 장으로 뜬다. dish면 손님 대신 담아 낸 그릇을 찍는다 */
  photo(size = 300, dish = false) { const { st, canvas } = this, g = this.guest, B = this.bowlAt, two = this.cup.fill > 0.05, c = dish ? st.toScreen([B[0] - (two ? 0.17 : 0), B[1], B[2] + 0.10]) : st.toScreen([g?.seat ?? 0, g?.still ? 1.2 : 1.6, g?.still ? 0.46 : 0.50]), k = st.px(dish ? B : [0, 1.6, 0.5]) * (dish ? (two ? 1.04 : 0.84) : 1.16), d = canvas.width / st.w, o = document.createElement('canvas'); o.width = o.height = size; o.getContext('2d').drawImage(canvas, (c[0] - k / 2) * d, (c[1] - k * 0.52) * d, k * d, k * d, 0, 0, size, size); return o; }
}
