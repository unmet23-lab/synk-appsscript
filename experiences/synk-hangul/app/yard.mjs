// 아무거나 눌러도 대답한다. 한글을 처음 보는 사람은 글자보다 달과 몽글을 먼저 눌러 본다.
// 쥐는 것(물건, 사람, 가방)은 누르는 동안 말랑하게 눌려 있고, 그림에 박혀 있는 것은 빛과 소리와 그림자로 대답한다.
import { SIGNS } from './stage.mjs';
import { clamp, spring } from './motion.mjs';

/** 골목 그림 안의 자리: [왼쪽, 오른쪽, 아래, 위] */
export const SPOTS = {
  moon: [-0.84, -0.50, 1.68, 2.08], tower: [-1.01, -0.86, 1.60, 2.04], lamp: [-0.84, -0.54, 1.20, 1.52], tiles: [-0.46, 1.34, 1.72, 1.92],
  room0: [-2.32, -1.565, 0.525, 1.115], room1: [0.60, 1.02, 0.545, 1.085], room2: [1.61, 2.26, 0.435, 1.09], jar0: [0.62, 0.92, 0.04, 0.40], jar1: [0.93, 1.18, 0.08, 0.38], stitch: [-0.07, 0.51, 0.10, 1.08], stairs: [-1.24, -0.50, 0.12, 1.20],
};
/** 창문마다 사는 친구: [그림자, 크기, 창호지 안에서의 자리, 소리] */
const LIVES = { room0: ['s_yuzu', 0.98, 0.36, 'pop'], room1: ['s_bito', 0.64, 0.47, 'dish'], room2: ['s_noya', 1.0, 0.70, 'purr'] };
/** 처마 끝 수막새 열하나는 실로폰이다(다섯 음을 두 옥타브 남짓) */
const NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093], TILE = [-0.374, 0.163];
const inside = (b, x, y, pad = 0) => b && x > b[0] - pad && x < b[1] + pad && y > b[2] - pad && y < b[3] + pad;
const PINK = [0.96, 0.42, 0.36], SHADE = [0.035, 0.018, 0.010];

export function createYard({ clock, stage, sound, art, letters }) {
  const { M, guest: G, bag, I } = stage, Y = { log: [] }, shapes = [], glow = { moon: spring(0, 1.1, 0.7), tiles: NOTES.map(() => spring(0, 5, 0.6)) }; let grip = null, moons = 0, pats = 0, mine = 0, base = null, own = null;
  const wait = (s) => clock.wait(s), says = (id, late = 0.05) => sound.say(id, { from: 'say', late, gain: 0.9 });
  const actorBox = (A) => (A.hidden || !art.sets[A.set] ? null : [A.x - 0.24 * A.size, A.x + 0.24 * A.size, A.y, A.y + 0.62 * A.size]);
  /** 가방이 큰 물건 앞에 서 있으면 보이는 대로 가방이 눌린다 */
  Y.lap = (x, y) => bag.on && inside([bag.x - 0.13, bag.x + 0.13, bag.y, bag.y + 0.26], x, y) && !stage.things.some((T) => T.set && !T.hidden && T.depth() < bag.y && inside(T.box(), x, y));
  /** 손에 닿은 것: 물건, 손님, 가방, 몽글 */
  Y.who = (x, y, pad = 0.03, skip = null) => {
    if (Y.lap(x, y)) return { who: 'bag' };
    const hit = stage.things.filter((T) => T !== skip && T.set && !T.hidden && inside(T.box(), x, y, pad)).sort((a, b) => a.depth() - b.depth())[0]; if (hit) return { T: hit };
    if (inside(actorBox(G), x, y, pad)) return { who: 'guest' }; if (bag.on && inside([bag.x - 0.15, bag.x + 0.15, bag.y, bag.y + 0.30], x, y, pad)) return { who: 'bag' }; return inside(actorBox(M), x, y, pad) ? { who: 'mongle' } : null;
  };
  const body = (q) => (q.sq ? q.sq : q.T ? q.T.sq : q.who === 'bag' ? bag.q : q.who === 'guest' ? G.q : M.q);
  /** 누르는 동안 눌려 있다. 떼면 되튄다 */
  Y.press = (q) => { Y.let(); grip = body(q); grip.to = -6.4; grip.kick(-90); sound.play('seat', { gain: 0.42, rate: q.who === 'mongle' ? 1.1 : 1.3 }); };
  Y.let = () => { if (grip) { grip.to = 0; grip = null; } };
  /** 문장 장면에서도 몽글과 가방은 눌리면 대답한다: 누르는 동안 눌려 있고 떼면 제 버릇이 나온다 */
  Y.hand = (x, y) => { const q = Y.who(x, y); if (!q || q.T || q.who === 'guest') return null; Y.press(q); return { move() {}, up() { Y.let(); if (q.who === 'bag') Y.bag(); else Y.mongle(); } }; };

  /** 몽글: 추워 웅크리고 있으면 눈을 떴다가 글자 쪽을 한 번 보고 다시 웅크린다 */
  Y.mongle = () => {
    if (base === null || M.mood !== own) base = M.mood; pats += 1; const me = mine += 1, was = base;      // 이야기가 바꿔 놓은 기분이 돌아갈 자리다
    stage.tufts(M.x + 0.02, M.y + 0.46, 3, PINK, false, 0.8, 0.12); M.bend.kick(pats % 2 ? 5 : -5); Y.log.push({ t: clock.t, at: 'mongle' });
    const show = (mood) => { M.feel(mood); own = mood; }, turn = (next, s) => wait(s).then(() => { if (me !== mine || M.mood !== own) return false; show(next); if (next === was) base = own = null; return true; });
    if (/^(cold|cower|cowershut)$/.test(was)) { show('front'); says(['m-huh', 'm-cold', 'm-what'][(pats - 1) % 3]); turn('down', 0.85).then((ok) => { if (ok) turn(was, 0.95); }); return; }
    show(pats % 3 ? 'joy' : 'wow'); M.jump(0.10, 1); says(['m-haha', 'm-huh', 'm-wow'][(pats - 1) % 3]); if (was === 'joy' || was === 'wow') base = 'look'; turn(was === 'joy' || was === 'wow' ? 'look' : was, 1.0);
  };
  Y.bag = () => { bag.q.kick(60); sound.play('latch', { gain: 0.8 }); sound.play('plop', { gain: 0.4, late: 0.10 }); stage.tufts(bag.x, bag.y + 0.26, 3, [0.95, 0.60, 0.10], false, 0.7, 0.06); Y.log.push({ t: clock.t, at: 'bag' }); };
  /** 만든 것: 저마다 제 버릇으로 대답하고 이름을 말한다 */
  Y.thing = (T, word = null) => {
    const { set } = T, x = T.x.x, y = T.y.x, k = T.size.x; Y.log.push({ t: clock.t, at: set }); if (word) sound.say(word, { late: 0.05 });
    if (set === 'fire') { sound.play('flare', { gain: 0.8 }); I.fire.kick(6); stage.sparks(x, y + 0.25 * k, 14, { up: 1.5, wide: 0.6 }); } else if (set === 'fire_in') { sound.play('spark'); I.fire.kick(3); stage.sparks(x, y + 0.04, 8, { up: 0.9, wide: 0.4, life: 0.6 }); } else if (set === 'water') { sound.play('splash', { rate: 1.15 }); stage.drops(x, y + 0.45 * k, 10); }
    else if (/^door/.test(set)) { sound.play('plank', { rate: 1.5, gain: 0.55 }); sound.play('plank', { rate: 1.6, gain: 0.55, late: 0.17 }); T.shake = 0.34; } else if (/^bear/.test(set)) { sound.play('bear', { rate: 1.15 }); T.hop(0.07, 0.32); } else if (/ball$/.test(set)) { sound.play('bounce'); T.hop(0.22, 0.5); } else { sound.play('pop'); T.hop(0.07, 0.3); }
  };

  /** 창호지에 친구의 그림자가 쏙 올라왔다가 내려간다 */
  function peep(name) {
    const [set, size, at, snd] = LIVES[name], b = SPOTS[name], old = shapes.find((q) => q.name === name); sound.play('window', { gain: 0.6 }); if (I.win.to > 0.3) I.win.kick(-2.2); art.want(set); if (old) { old.t = Math.min(old.t, 0.32); old.nod = 1; sound.play(snd, { gain: 0.7, late: 0.1 }); return; }
    sound.play(snd, { gain: 0.7, late: 0.28 }); shapes.push({ name, set, size, sill: b[2] + 0.012, x: b[0] + (b[1] - b[0]) * at, t: 0, nod: 0, dark: I.win.to < 0.3 });
  }
  const star = (x, y) => { stage.sparks(x, y, 7, { up: 0.16, wide: 0.42, col: [4.6, 4.8, 6.4], r: 0.008, life: 0.8 }); };
  /** 그림에 박혀 있는 것과 빈 곳. sign은 간판을, shop은 가게의 창문이나 계단을 눌렀을 때 장면이 할 일이다. shop이 참이면 가게가 대답한 것이다 */
  Y.tap = (x, y, { sign = null, shop = null } = {}) => {
    const name = Object.keys(SIGNS).find((n) => inside(SIGNS[n], x, y)), spot = name ? null : Object.keys(SPOTS).find((n) => inside(SPOTS[n], x, y, 0.015)); Y.log.push({ t: clock.t, at: name ?? spot ?? 'air' });
    if (name) { const s = stage.signs[name]; if (s.to === 1) s.kick(-5); else { s.to = 0.75; wait(0.8).then(() => { if (s.to === 0.75) s.to = 0; }); }      // 아직 못 만든 글자는 불이 잠깐 들어왔다 꺼진다
      sound.play('lamp', { gain: 0.45, rate: 1.2 }); if (!sign?.(name)) sound.say(name, { late: 0.06 }); return; }
    if (spot === 'moon') { moons += 1; glow.moon.kick(5.2); I.moon.kick(3.4); sound.play('shimmer', { rate: 0.9 + 0.06 * (moons % 4) }); star(-0.67, 1.85); if (moons % 3 === 0) stage.ember([-0.56, 1.92], [M.x + 0.34, 0.04], 0.85, [6, 6.4, 9]).then(() => { star(M.x + 0.34, 0.06); sound.play('coin', { rate: 1.3, gain: 0.7 }); if (M.mood !== 'cold') { M.jump(0.08); says('m-wow'); } }); return; }
    if (spot === 'lamp') { const lit = I.lamp.to > 0.4; I.lamp.kick(lit ? -13 : 9); sound.play('lamp', { gain: 0.7 }); stage.sparks(-0.68, 1.33, lit ? 6 : 3, { up: 0.2, wide: 0.35, life: 0.5 }); return; }
    if (spot === 'tower') { I.hill1.kick(2.4); sound.play('tick'); sound.play('shimmer', { gain: 0.35, late: 0.08, rate: 1.4 }); star(-0.925, 1.95); return; }
    if (spot && shop?.(spot)) return; if (spot?.startsWith('room')) { peep(spot); return; }
    if (spot === 'stairs') { sound.play('step', { gain: 0.5, rate: 1.1 }); sound.play('step', { gain: 0.35, rate: 1.3, late: 0.14 }); stage.steam(clamp(x, -0.95, -0.58), y, 2, { size: 0.12, spread: 0.03, rise: 0.14, life: 0.6, tint: [0.40, 0.44, 0.58] }); return; }
    if (spot?.startsWith('jar')) { const [a, b, , top] = SPOTS[spot], cx = (a + b) / 2, small = spot === 'jar1'; sound.play('drum', { rate: small ? 1.38 : 1.06, gain: 0.9 }); stage.steam(cx, top - 0.06, 3, { size: 0.15, spread: 0.03, rise: 0.36, life: 1.0 }); return; }
    if (spot === 'tiles') { const i = clamp(Math.round((x - TILE[0]) / TILE[1]), 0, NOTES.length - 1); glow.tiles[i].kick(34); stage.sparks(TILE[0] + TILE[1] * i, 1.74, 3, { up: 0.32, wide: 0.22, life: 0.45, r: 0.008 }); sound.tone(NOTES[i]); sound.play('peg', { gain: 0.35, rate: 1.1 }); return; }
    if (spot === 'stitch') { for (let i = 0; i < 2; i += 1) sound.play('plank', { rate: 1.45 + i * 0.1, gain: 0.42, late: i * 0.17 }); stage.stitch.kick(9); return; }
    if (y > 1.92 || (y > 1.55 && x > -1.02 && x < -0.44)) { star(x, y); sound.play('shimmer', { gain: 0.3, rate: 1.5 }); return; }
    const low = y < 0.06; stage.steam(x, y - 0.02, 2, { size: 0.11, spread: 0.02, rise: 0.13, life: 0.6, tint: low ? [0.34, 0.38, 0.52] : [0.52, 0.48, 0.46] }); sound.play(low ? 'step' : 'seat', { gain: 0.32, rate: low ? 0.9 : 1.45 });
  };
  Y.over = (x, y) => Object.keys(SIGNS).some((n) => inside(SIGNS[n], x, y)) || Object.values(SPOTS).some((b) => inside(b, x, y));

  /** 창호지에 비친 그림자 하나. up 1이면 몸의 칠 할이 창턱(sill) 위로 올라온다. 창턱 아래는 보이지 않는다 */
  Y.cast = (gl, view, s, f, { x, sill, size, up, tilt = 0, alpha }) => { const tall = (f[7] - f[6]) * size, y = sill - tall + up * tall * 0.72 - f[6] * size; gl.sprite(view, s, f, { x, y, sx: size, sy: size, turn: tilt, pivot: [0, 0.1] }, stage.dim, { blur: 1.3, tint: SHADE, alpha, dip: 100 + ((sill - 0.014 - y) / size + 0.1 - f[6]) / (f[7] - f[6]) }); };
  /** 창마다 친구가 고개를 내민다 */
  Y.greet = () => { for (const [i, n] of Object.keys(LIVES).entries()) if (n !== 'room1' || !Y.more) wait(i * 0.12).then(() => peep(n)); };
  /** 꺼진 방에서는 누가 촛불을 들고 온다: 그 창문만 켜진다 */
  const candle = () => { const q = shapes.findLast((o) => o.dark); if (!q) { stage.pane = null; return; } const b = SPOTS[q.name]; stage.pane = { box: [b[0] - 0.42, b[1] + 0.42, b[2] - 0.42, b[3] + 0.42], k: 0.95 * clamp(q.t / 0.18) * clamp((1.75 - q.t) / 0.3) }; };
  Y.step = (dt) => { candle(); glow.moon.step(dt); for (const s of glow.tiles) s.step(dt); for (let i = shapes.length - 1; i >= 0; i -= 1) { const q = shapes[i]; q.t += dt; q.nod = Math.max(0, q.nod - dt * 2.4); if (q.t > 1.75) shapes.splice(i, 1); } };
  /** 물건들 뒤, 골목 그림 바로 앞에 그린다 */
  stage.under = (gl, view) => {
    if (glow.moon.x > 0.01) gl.dot(view, -0.67, 1.86, 0.20 + 0.16 * glow.moon.x, 0.20 + 0.16 * glow.moon.x, [0.62, 0.78, 1.25], 0.16 * glow.moon.x, 1.8, 1);
    glow.tiles.forEach((s, i) => { if (s.x > 0.02) gl.dot(view, TILE[0] + TILE[1] * i, 1.80, 0.11, 0.11, [1.0, 0.62, 0.26], 0.42 * s.x, 1.7, 1); });
    for (const q of shapes) {
      const s = art.sets[q.set]; if (!s) continue; const t = Math.floor(q.t * 12) / 12, up = t < 0.34 ? clamp(t / 0.25) ** 0.6 * 1.05 : t > 1.42 ? clamp(1 - (t - 1.42) / 0.22) : 1, tilt = Math.sin(t * 5.2) * 0.05 + Math.sin(q.nod * 9) * 0.10 * q.nod;
      Y.cast(gl, view, s, s.f[0], { ...q, up, tilt, alpha: q.dark ? 0.70 : 0.62 * clamp(I.win.x * 1.6) });
    }
    Y.more?.(gl, view);
  };
  stage.dim = { front: [0, 0, 0], left: [0, 0, 0], top: [0, 0, 0], right: [0, 0, 0], bot: [0, 0, 0] };
  Y.shapes = shapes; Y.letters = letters; return Y;
}
