// 달리기의 셈. 그림도 소리도 모르고, 같은 손놀림을 주면 늘 같은 판이 된다. 로봇과 사람이 이 파일 하나를 쓴다.
import { BAR, HALF, JOIN, NAP, SIGHT, TURN, clamp, curve, mix } from './road.mjs';

export const TICK = 1 / 120;
// lead: 커브의 몇 초 앞에서 말하나 · near: 아무리 느려도 이만큼은 앞에서 말한다. 물고 튀어 나간 차도 3초는 듣고 움직일 수 있는 거리다 · over: 앞 커브가 끝나기 이만큼 앞부터 다음 말을 꺼낼 수 있다
export const HAND = { easy: { base: 24, top: 31, lead: 4.8, near: 122, over: 42 }, normal: { base: 28, top: 37, lead: 4.2, near: 146, over: 42 }, fast: { base: 34, top: 44, lead: 3.6, near: 166, over: 42 } };
const MOUTH = 7;          // 굴을 나오기 이만큼 앞부터 움직이기 시작한 손은 나오면서 움직인 손으로 본다
const WAVE = 88, HOLD = 0.2, DWELL = 0.28, STAY = 0.5, CRAWL = 5.5, EAR = 3.1, LAND = 7.6, EPS = 1e-9;          // EAR: 말이 나오고 그 자리에 닿기까지 적어도 이만큼은 걸린다 · LAND: 늦어도 이만큼이면 닿게 달린다 · HOLD: 이만큼 잡고 있어야 답이다 · DWELL: 크기는 이만큼 머물러야 답이다 · CRAWL: 기다려 줄 때도 서지 않고 이만큼은 굴러간다. 서면 고장 난 것처럼 보인다
const BOOST = { 1: 16, 2: 13, 3: 10 }, LEAP = { fast: 18, slow: 0 };          // 커브를 물고 빠져나올 때, 말을 알아들은 순간 튀어 나가는 힘
const EXPECT = (p) => (p.kind === 'slow' ? 'slow' : p.kind === 'fast' ? 'fast' : p.dir < 0 ? 'L' : 'R'), SIDE = { L: -1, R: 1 };

/** 차의 가운데가 갈 수 있는 왼쪽 끝과 오른쪽 끝. 「나오는 대로」의 길에서는 가림판이 굴속에서 그쪽을 막고, 나온 뒤에는 반대쪽을 막는다 */
export const sides = (p, s) => {
  const edge = HALF + 0.75; if (p?.kind !== 'after') return [-edge, edge];
  const d = s - p.gate, same = d < -9 ? mix(edge, 0.5, clamp((d + 50) / 14, 0, 1)) : edge, other = d < 78 ? mix(edge, -1.1, clamp((d - 46) / 15, 0, 1)) : edge; return p.dir < 0 ? [-same, other] : [-other, same];
};

/** 세로로 더 크게 끌었으면 빠르기, 아니면 좌우다. 작은 떨림은 아무것도 아니다. */
export function read(input) {
  const x = clamp(input.x || 0, -1, 1), y = clamp(input.y || 0, -1, 1);
  if (Math.abs(y) > 0.42 && Math.abs(y) > Math.abs(x) * 1.15) return y > 0 ? 'fast' : 'slow';
  if (Math.abs(x) > 0.24) return x < 0 ? 'L' : 'R';
  return '';
}
/** 옆으로 끈 양이 몇에 드는가. 하나가 끝까지, 셋이 조금이다. */
export const size = (x) => { const a = Math.abs(x); return a > 0.8 ? 1 : a > 0.5 ? 2 : 3; };

/** at을 주면 그 자리에서 시작한다. 지나온 길은 모두 알아들은 것으로 친다(시험과 짧은 연습에 쓴다). */
export function start(lap, { hand = 'normal', heard = () => 0.45, at = 0 } = {}) {
  const g = {
    lap, hand: HAND[hand] ?? hand, heard, t: 0, s: lap.begin ?? 0, x: 0, u: 0, v: 0, st: 0, yaw: 0, yawV: 0, load: 0, slip: 0, charge: 0, full: 0, boost: 0, streak: 0,
    lit: new Float32Array(Math.ceil(lap.length / 2) + 1), waves: [], next: 0, talk: null, ask: 0, stale: null, hold: '', held: 0, kept: false, near: 0, sized: 0, sizeHeld: 0,
    // 자리마다의 답. hit 두 번 안에 맞혔나 · met 졸던 노야나 전차를 만났나 · first 첫 답이 맞았나 · moved 그 답으로 손이 움직이기 시작한 때 · tries 답을 낸 수(크기는 size, sizeFirst, sizeMoved, sizeMs, sizes) · asked 이 자리를 묻기 시작한 때 · open 말이 들린 때 · free 앞 커브에서 손이 풀린 때 · mouth 굴 어귀에 닿았나 · past 굴을 나온 때
    result: lap.parts.map(() => ({ level: 0, answer: '', hit: false, met: false, first: null, moved: null, ms: 0, tries: 0, size: 0, sizeFirst: null, sizeMoved: null, sizeMs: 0, sizes: 0, asked: 0, open: 0, free: 0, past: 0, mouth: false })),
    mark: lap.parts.map(() => ({ in: 0, out: 0, x: [] })), zone: 0, stop: 0, drag: 0, dragV: 0, side: 0, spin: 0, wall: 0, brake: 0.28, dab: 0, wait: -1, nod: 0, until: Infinity, waited: 0, shut: 0, done: false, events: [],
  };
  g.lit.fill(1, 0, Math.floor((g.s + 20) / 2));                       // 출발하는 마당에는 처음부터 등이 켜져 있다
  if (at > g.s) {
    g.s = at; g.v = g.hand.base; for (const p of lap.parts) if (p.s0 < at + 40) { g.result[p.index].level = 1; g.ask = p.index + 1; for (let i = Math.floor(p.from / 2); i * 2 <= p.to; i++) g.lit[i] = 1; }
    while (g.next < lap.calls.length && lap.calls[g.next].parts[0].index < g.ask) g.next++;
  }
  return g;
}

/** 이 자리에 지금 불이 얼마나 들어와 있나(0..1) */
export const glow = (g, s) => { const i = clamp(s / 2, 0, g.lit.length - 1.001), a = Math.floor(i); return mix(g.lit[a], g.lit[a + 1], i - a); };
/** 이 자리가 다 정해지는 곳. 커브는 반을 넘어 돌았을 때, 「천천히」는 노야를 지났을 때, 「빨리」는 건널목을 건넜을 때, 갈림길은 한쪽으로 들고 난 뒤다 */
export const settled = (p) => (p.kind === 'turn' ? p.s0 + (p.s1 - p.s0) * 0.55 : p.kind === 'slow' ? p.s0 + NAP + 12 : p.kind === 'fast' ? p.s0 + BAR + 6 : p.s1 - (p.kind === 'fork' ? 34 : 16));
/** 다음 말이 나올 곳. 앞의 말이 맡은 자리가 다 정해진 뒤다. 못 알아들어 느려진 차에는 조금 늦춰, 놓친 말을 읽을 틈을 준다 */
export function due(g) {
  const c = g.lap.calls[g.next]; if (!c) return Infinity; const H = g.hand, p = c.parts[0], back = g.lap.parts[p.index - 1], near = (H.near ?? 96) * (back && g.result[back.index].level <= 0.3 ? 0.8 : 1);
  return Math.max(back ? Math.max(settled(back) + 1, back.s1 - (H.over ?? 4)) : 0, p.s0 - clamp(Math.max(g.v, H.base) * (H.lead - (p.kind === 'slow' ? H.ease ?? 0 : 0)), near, H.far ?? 190));
}

/** 말을 알아들은 빛이 앞으로 물결치고, 차는 그 순간 튀어 나간다. 이미 지나온 데는 뒤따라 켜진다. */
function light(g, part, level) {
  const r = g.result[part.index]; if (level <= r.level) return; const fresh = r.level <= 0.3 && level > 0.3, power = (LEAP[part.kind] ?? 12) * (level > 0.9 ? 1 : 0.65);
  r.level = level; g.waves.push({ part: part.index, from: part.from, to: part.to, a: clamp(g.s, part.from, part.to), b: clamp(g.s, part.from, part.to), level });
  g.events.push({ type: 'light', part, level }); if (fresh && part.kind === 'slow' && g.s < part.s0 - 6) g.dab = 0.5; if (fresh && power) { g.boost = Math.max(g.boost, power); g.events.push({ type: 'leap', power, part }); }
}
/** 알아들었다가 마음을 바꿔 다른 길로 들었다. 앞에 켜 둔 불을 거둔다 */
function dark(g, part) { const r = g.result[part.index]; r.level = 0; r.hit = false; g.waves = g.waves.filter((w) => w.part !== part.index); g.lit.fill(0, Math.ceil(g.s / 2), Math.floor(part.to / 2)); }
/** 첫 답이면 다 켜지고, 한 번 고친 답이면 반쯤 켜진다. 세 번째부터는 찍어서 맞힌 것이라 켜지 않는다 */
const pay = (r, half) => [1, half][r.tries + Math.max(r.sizes, 1) - 2] ?? 0;
/** 말이 들리고 손이 풀린 때부터 at까지 걸린 시간(ms) */
const lag = (r, at) => Math.max(0, Math.round((at - Math.max(r.open, r.free, r.past)) * 1000));
/** 답 하나를 적는다. soon은 아직 굴속이라는 뜻이다. 나온 뒤에 움직여야 맞다. 갈림길은 마지막에 고른 쪽이 답이라, 틀린 쪽으로 바꾸면 켜 둔 불도 거둔다 */
function reply(g, p, r, way, soon = false) {
  const ok = way === EXPECT(p) && !soon; if (r.answer === way && !(ok && r.soon)) return ok; r.soon = soon; r.answer = way; r.tries++; if (ok && r.tries < 3) r.hit = true; if (!ok && r.level && p.kind === 'fork') dark(g, p);
  if (r.first === null) { r.first = ok; r.moved = g.t - g.held; r.ms = g.kept ? 0 : lag(r, r.moved); } g.events.push({ type: ok ? 'hook' : 'wrong', part: p, answer: way }); return ok;
}

export function step(g, input, dt = TICK) {
  g.events.length = 0; if (g.done) return g; if (!g.t && g.s === (g.lap.begin ?? 0)) g.waves.push({ from: g.s, to: g.s + 76, a: g.s, b: g.s + 20, level: 1, start: true });          // 첫마디와 함께 길이 한 번 앞으로 열린다. 말이 길을 연다는 것을 눈으로 먼저 본다
  const { lap } = g, k = curve(lap, g.s), H = g.hand; g.t += dt;
  // 말: 커브 몇 초 앞에서 시작한다. 낱말이 들리는 때는 말이 시작되는 순간에 못 박는다
  const c = lap.calls[g.next];
  if (c && g.t > (H.hush ?? 0.8) && g.s >= due(g)) {
    const first = c.parts[0]; g.talk = { call: c, at: g.t, s: g.s }; g.talk.heard = c.parts.map((q) => g.t + g.heard(c, q, g)); g.talk.over = Math.max(g.t + (g.talk.long ?? 0), ...g.talk.heard); g.next++; g.events.push({ type: 'call', call: c }); if (g.ask < first.index) g.ask = first.index; g.stale = null; g.hold = ''; g.held = 0;
  }
  // 손: 말이 나온 뒤에 새로 움직인 것만 답으로 친다
  const p = lap.parts[g.ask], now = read(input), side = now in SIDE, n = size(input.x); g.near += ((input.x || 0) - g.near) * (1 - Math.exp(-dt / 0.08));
  if (p && g.talk?.call.index === p.call) {
    const r = g.result[p.index], back = lap.parts[p.index - 1], heardAt = g.talk.heard[p.index - g.talk.call.parts[0].index], right = now === EXPECT(p), was = g.stale;
    g.shut = p.kind === 'fork' ? p.s0 + 6 : p.kind === 'after' ? p.gate + 43 : p.s0 - (p === g.talk.call.parts[0] ? SIGHT + 6 : SIGHT - 16);
    if (!r.open) { r.asked = g.t; r.open = Math.max(heardAt, g.t); g.stale = now && { way: now, n }; g.hold = ''; g.held = g.sized = g.sizeHeld = 0; } if (!r.free && (back?.kind !== 'turn' || g.s >= back.s1 - 6)) r.free = g.t;
    // 말이 나올 때 이미 잡고 있던 손. 놓았거나 방향을 바꿨으면 새 답이고, 같은 쪽으로 이어지는 커브면 끄는 양만 맞게 바꿔도 새 답이다. 곧은 길에 나와 말을 듣고도 그대로 잡고 있으면 그것도 답이다
    if (was && (now !== was.way || (p.sized && right && n !== was.n))) g.stale = null;
    else if (was && p.kind !== 'after' && r.free && g.t > Math.max(g.talk.over, r.free) + STAY && !(p.sized && right && n !== p.n)) { g.stale = null; if (right) { g.hold = now; g.sized = n; g.held = g.sizeHeld = DWELL; g.kept = true; } }          // 맞게 잡고 있던 손은 이미 다 머문 손이다. 다시 세지 않는다. 말보다 먼저 움직인 손이라 반응한 때(ms)는 비워 둔다
    const inside = p.kind === 'after' && g.s < p.gate, soon = inside && g.s < p.gate - MOUTH; if (p.kind === 'after' && !soon && !r.mouth) { r.mouth = true; if (now) g.stale = { way: now, n }; } if (p.kind === 'after' && !inside) r.past ||= g.t;          // 굴 어귀에 닿는 순간 이미 잡고 있던 손은 얼마나 잡았든 놓았다가 새로 움직여야 한다. 때는 굴 밖으로 나온 순간부터 잰다
    if (!now || g.stale) { g.hold = ''; g.held = 0; }
    else if (g.s < g.shut && g.t >= g.talk.at + 0.12) {
      if (now !== g.hold) { g.hold = now; g.held = g.sizeHeld = 0; g.kept = false; } if (n !== g.sized) { g.sized = n; g.sizeHeld = 0; g.kept = false; } g.held += dt; g.sizeHeld += dt;
      if (r.free && (soon || !inside) && g.held >= (soon ? 0.4 : HOLD) - EPS && (side || p.kind !== 'fork')) {          // 앞 커브를 도는 동안의 손은 커브를 다 돌고 나서 본다. 갈림길에서는 좌우만 답이다. 굴 어귀에서 움직인 손은 잡은 채로 나와야 답이다
        const ok = reply(g, p, r, now, soon); if (soon) g.stale = { way: now, n };          // 굴속에서 미리 잡은 손은 나온 뒤에 새로 움직여야 한다
        if (ok && !p.sized) light(g, p, pay(r, 0.5));
        else if (ok && r.size !== p.n) {
          // 크기: 한자리에 머문 손만 본다. 끌고 지나가는 크기는 답이 아니다. 숫자가 들리기 전부터 잡고 있던 손에는 듣고 고칠 틈을 준다
          const since = g.t - g.sizeHeld, fit = n === p.n;
          if (g.sizeHeld >= DWELL - EPS && Math.abs(input.x - g.near) < 0.045 && g.t >= heardAt && (fit || since > heardAt + 0.1 || g.t >= heardAt + STAY)) { if (n !== r.size) { r.size = n; r.sizes++; if (r.sizeFirst === null) { r.sizeFirst = fit; r.sizeMoved = since; r.sizeMs = g.kept ? 0 : lag(r, since); } } light(g, p, fit ? Math.max(0.2, pay(r, 0.55)) : 0.2); } else light(g, p, 0.12);
        }
      }
    }
  }
  // 물음을 넘긴다: 이 자리가 다 정해졌으면 다음 자리를 기다린다
  if (p && g.s > settled(p)) {
    const r = g.result[p.index], full = r.level >= 0.999; g.streak = full ? g.streak + 1 : r.level > 0.3 ? g.streak : Math.max(0, g.streak - 3);
    g.events.push({ type: r.level > 0.3 ? 'kept' : 'missed', part: p, level: r.level }); g.ask++; g.stale = null; g.hold = ''; g.held = 0; g.waited = 0;
  }
  for (const w of g.waves) {
    const a0 = w.a, b0 = w.b; w.b = Math.min(w.to, w.b + WAVE * dt); w.a = Math.max(w.from, w.a - WAVE * dt);
    for (let i = Math.ceil(b0 / 2 - 1e-6); i * 2 <= w.b; i++) g.lit[i] = Math.max(g.lit[i], w.level);
    for (let i = Math.floor(a0 / 2); i * 2 >= w.a; i--) g.lit[i] = Math.max(g.lit[i], w.level);
    if (b0 < w.to || a0 > w.from) g.events.push({ type: 'wave', from: b0, to: w.b, level: w.level, ...(w.start ? { start: true } : {}) });
  }
  g.waves = g.waves.filter((w) => w.b < w.to || w.a > w.from);

  // 몸놀림. 손을 끈 만큼 옆으로 가려 하고, 커브는 바깥으로 민다. 미리 물고 들어가면 안쪽에서 버티고, 늦으면 앞이 밀려 크게 돈다
  const here = lap.parts.find((q) => g.s >= q.s0 - 2 && g.s < q.s1 + 2) ?? null, hr = here && g.result[here.index];
  const st = clamp(input.x || 0, -1, 1); g.st = st;
  const dir = Math.sign(k), bend = Math.abs(k) > 0.002, need = here?.kind === 'turn' ? TURN[here.n].need * (hr.level > 0.3 ? 1 : 1.5) : 0.3;          // 알아듣지 못해 불이 안 든 커브는 젖은 채로 어둡다. 눈으로 보고 꺾으면 반은 미끄러진다
  const toward = bend ? st * dir : 0; g.load += ((bend || !here ? Math.abs(st) * (bend ? Math.sign(toward || 0) : 1) : Math.abs(st)) - g.load) * (1 - Math.exp(-dt / 0.16));
  const lack = bend ? clamp(1 - Math.max(0, g.load) / need, 0, 1) : 0; g.slip += (lack - g.slip) * (1 - Math.exp(-dt / (lack > g.slip ? 0.1 : 0.42)));
  const push = -k * g.v * g.v * (0.165 + g.slip * 0.48), w = mix(6.6, 3.4, g.slip), lean = p?.kind === 'fork' && !g.side && Math.abs(st) < 0.24 ? (SIDE[g.result[p.index].answer] ?? 0) * 2.4 : 0, lane = here?.kind === 'fork' && g.side && g.s < here.s1 - JOIN ? g.side * 3.2 + st * 0.9 : null, goal = lane ?? (lean || st * HALF * 0.96);          // 갈림길에서는 고른 쪽 차로에 붙어 선다. 손을 놓아도 그 길로 들고, 든 뒤에는 두 길이 다시 만날 때까지 가름막을 넘지 않는다
  const roll = Math.min(1, g.v / 5); g.u += ((goal + push - g.x) * w * w - 2 * 0.92 * w * g.u) * dt * roll; if (roll < 1) g.u *= Math.exp(-dt * 12 * (1 - roll)); g.x += g.u * dt;          // 바퀴가 구르는 만큼만 옆으로 간다. 건널목에 선 차가 게걸음을 치지 않는다
  // 빠르기
  let want = H.base + Math.min(H.top - H.base, g.streak * 1.5) + (input.y > 0.42 ? 4 : 0), cap = Infinity;          // cap: 튀어 나가는 힘까지 더해도 넘지 않을 빠르기
  let pull = 1.5; const know = p?.kind === 'slow' && g.result[p.index].level > 0.3;
  if (g.dab > 0) { g.dab -= dt; want *= 0.62; pull = 3.4; } else if (input.y < -0.42 && !hr?.out) want *= know ? 0.96 : p?.kind === 'slow' && g.s < p.s0 - 16 ? 0.84 : 0.62;          // 알아들은 손에는 한 번 꾹 밟아 답하고, 노야 가까이까지는 제 빠르기로 간다. 길게 기어가면 지루하다
  if (bend && here?.kind === 'turn') { const n = here.n, big = Math.abs(st) - TURN[n].need; want *= n === 1 ? 0.8 : n === 2 ? 0.92 : 1; if (g.slip > 0.25) { want *= 1 - 0.36 * g.slip; pull = 2.6; } if (here.sized && big > 0.34 && toward > 0) { want *= 0.78; g.spin = Math.min(1, g.spin + dt * 2.5); } }
  g.spin = Math.max(0, g.spin - dt * 0.9);
  if (here?.kind === 'slow') {
    const ok = hr.level > 0.3, a = here.s0 + NAP - 3;
    if (ok) { if (g.s > a - 23 && g.s < a + 9) { want = Math.min(want, 13.5); pull = 4.6; } } else if (g.s > a && !hr.met) { hr.met = true; g.drag = 3.4; g.dragV = 12; g.events.push({ type: 'cat', part: here }); }
  }
  if (here?.kind === 'fast') {
    const bar = here.s0 + BAR;
    if (hr.level > 0.3) { want = Math.max(want, H.top + 9); pull = 3; }
    else if (g.s > bar - 34 && !hr.waited) { const d = bar - g.s; want = Math.min(want, Math.sqrt(Math.max(0, 2 * 16 * (d - 2)))); pull = 9; if (d < 4) { g.stop += dt; want = 0; if (g.stop > 1.7) { hr.waited = true; g.stop = 0; } } if (!hr.met && d < 30) { hr.met = true; g.events.push({ type: 'train', part: here }); } }
  }
  if (here?.kind === 'fork') {
    // 마지막에 고른 쪽으로 든다. 막 움직인 손도 여기서 본다. 이미 고른 길은 스친 손에 뒤집히지 않는다. 끝내 고르지 않았으면 차가 선 쪽으로 흘러가고, 그것은 답이 아니다
    if (!g.side && g.s >= here.s0 + 6) { if (p === here && side && !g.stale && g.held > (hr.answer ? HOLD : 0.08) && now !== hr.answer && reply(g, here, hr, now)) light(g, here, pay(hr, 0.5)); g.side = hr.side = SIDE[hr.answer] ?? (g.x < 0 ? -1 : 1); g.events.push({ type: 'side', part: here, side: g.side, ok: g.side === here.dir }); }
    if (lane !== null) g.u += ((lane - g.x) * 60 - 14 * g.u) * dt; if (g.side && g.side !== here.dir) { want = Math.min(want, 13); pull = 2.4; }
  } else g.side = 0;
  // 낯선 말이거나 머뭇거리는 손 앞에서는 답을 낼 때까지 잠깐 기다려 준다(누구를 기다릴지는 coach가 정한다)
  // until이 있으면 그때까지 답이 닫히지 않을 만큼만 고르게 늦춘다. 도움을 보고 움직인 손이 늦지 않게 한다
  // nod는 늦추기 시작할 때다. 미리 정해 두어, 화면이 끊겨도 같은 걸음에서 늦춘다
  if (p && g.wait === p.index && g.t >= g.nod && g.result[p.index].level <= 0.3) {
    const d = g.shut - g.s, left = g.until - g.t, even = left < 99, to = Math.max(CRAWL, even ? d / Math.max(left, 0.1) : Math.sqrt(Math.max(0, 18 * (d - 2)))), go = g.hold && g.held < HOLD;          // go: 막 움직이기 시작한 손. 곧 답이 되니 늦추기를 새로 걸지 않고, 늦추던 중이면 그 빠르기를 지킨다
    if (d > 0 && (even ? left > 0 : d < 46 && g.waited < 5.5) && to < want + g.boost && !(go && !g.waited)) { g.waited += dt; cap = go ? Math.max(to, g.v) : to; pull = mix(3, 7, clamp(g.waited / 0.4, 0, 1)); }          // 길이 넉넉하면 그대로 달린다. 모자라면 앞 커브에서 튀어 나온 힘까지 함께 누른다
  }
  // 말이 나온 뒤 3초 안에는 그 자리에 닿지 않는다. 빠르게 떠나 첫 말에 튀어 나간 차도, 듣고 움직일 틈은 남긴다
  const near = g.talk?.call.parts[0], rest = near ? g.talk.at + EAR - g.t : 0; if (rest > 0 && g.s < near.s0) cap = Math.min(cap, (near.s0 - g.s) / rest);
  // 말이 나오고 8초 안에는 닿는다. 기다려 주거나 밟느라 느려졌던 차가 그만큼만 조금 더 달린다. 맞지 않는 데서 밟고 있는 동안에는, 발을 떼고 되찾을 수 있을 만큼만 느려진다
  const land = near ? g.talk.at + LAND - g.t : 0; if (land > 0.3 && g.s < near.s0 && g.dab <= 0) want = Math.max(want, Math.min(H.top, (near.s0 - g.s) / land) * (input.y < -0.42 && g.result[near.index].level <= 0.3 ? 0.85 : 1));
  if (g.drag > 0) { g.drag -= dt; want = Math.min(want, g.dragV); pull = 3; if (g.drag <= 0) g.events.push({ type: 'catoff' }); }
  // 커브에서 알맞게 물고 있으면 힘이 모이고, 펴는 순간 튀어 나간다
  if (here?.kind === 'turn' && bend && toward > 0) { const fit = g.load > need * 0.72 && !(here.sized && Math.abs(st) - need > 0.34); if (fit) g.charge = Math.min(1, g.charge + (dt * g.v) / ((here.s1 - here.s0) * 0.62)); if (g.charge > 0.3) g.full = here.n; }
  if (g.charge > 0 && !bend && (!here || g.s > here.s1 - 8)) { const b = BOOST[g.full || 3] * g.charge * (hr?.level > 0.9 || !here ? 1 : 0.7); if (g.charge > 0.25) { g.boost = Math.max(g.boost, b); g.events.push({ type: 'boost', power: b, n: g.full }); } g.charge = 0; g.full = 0; }
  if (here?.kind === 'slow' && hr.level > 0.3 && g.s > here.s0 + NAP + 6 && !hr.out) { hr.out = true; g.boost = 15; g.events.push({ type: 'boost', power: 15, n: 2 }); }          // 깨우지 않고 지나가면 살며시 내닫는다
  g.brake += ((want < g.v - 1.5 || g.slip > 0.5 ? 1 : 0.28) - g.brake) * (1 - Math.exp(-dt / 0.08));
  g.boost *= Math.exp(-dt / 1.15);
  // 벽: 푹 닿아 느려지고 되밀린다
  const board = here?.kind === 'after', [left, right] = sides(here, g.s + (board ? 1.7 : 0)); g.wall = Math.max(0, g.wall - dt);
  if (g.x < left || g.x > right) { const side = g.x < left ? -1 : 1, hit = board && Math.abs(side < 0 ? left : right) < HALF ? 5 : Math.abs(g.u); g.x = side < 0 ? left : right; if (hit === 5 && g.wall <= 0) { g.drag = 1.1; g.dragV = 13; } if (hit > 2.4 && g.wall <= 0) { g.v *= 0.74; g.boost *= 0.3; g.charge = 0; g.wall = 0.5; g.events.push({ type: 'bump', side, hit, ...(hit === 5 ? { board: true } : {}) }); g.u = -side * (board ? 1.4 : 5.2); g.slip *= 0.35; } else g.u *= -0.25; g.v *= Math.exp(-dt * 0.9); }          // 한 번 통 튕겨 나와, 벽에 붙은 채 끌려가지 않는다
  g.v += (Math.min(want + g.boost, cap) - g.v) * (1 - Math.exp(-dt * pull)); if (g.v < 0.05 && want > 1) g.v = 0.05;
  g.s += g.v * dt;
  // 차가 보는 쪽: 꺾는 순간 확 돌아갔다가 자리를 잡고, 펴면 반대로 살짝 넘어갔다 돌아온다. 미끄러지는 동안은 꽁무니가 좌우로 흔들린다
  const face = (bend || Math.abs(st) > 0.24 ? st * (bend ? 0.46 : 0.24) - (lack > 0.3 ? dir * 0.12 : 0) : 0) + (g.slip > 0.12 ? Math.sin(g.t * 8.6) * 0.24 * g.slip : 0) + g.u * (bend && g.u * dir < 0 ? 0.005 : 0.016); g.yawV += ((face - g.yaw) * 112 - 8.8 * g.yawV) * dt; g.yaw += g.yawV * dt;
  for (const [i, q] of lap.parts.entries()) { if (g.s < q.from) break; const m = g.mark[i]; if (!m.in) m.in = g.t; if (g.s >= q.to && !m.out) m.out = g.t; if (g.s < q.to) { const n = Math.floor(((g.s - q.from) / (q.to - q.from)) * 12); if (m.x.length <= n) m.x.push(Math.round(g.x * 10) / 10); } }
  if (g.s >= lap.finish) { g.done = true; g.events.push({ type: 'finish' }); }
  return g;
}

/** 켜진 빛의 몫(0..1). 이 판이 남기는 값이다. */
export const share = (g) => { let a = 0, b = 0; for (const p of g.lap.parts) { const n = p.to - p.from; b += n; const v = g.result[p.index].level; a += n * (v > 0.3 ? v : 0); } return b ? a / b : 0; };
