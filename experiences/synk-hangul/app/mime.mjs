// 짝을 만나지 않는 진짜 말이 한 번 노는 법. 제 그림이 있는 말(박, 강, 궁 …)은 그 물건이 제 뜻대로 놀고, 없는 말은 덩이가 몸으로 보인다.
// 셈하는 말은 눈앞의 물건을 센다. 곁에 곰이 있으면 「둘」은 곰 둘, 「반」은 곰 반쪽, 「만」은 곰 비가 된다. 끝난 모습은 말이 바뀔 때까지 남는다.
import { STAGE } from './layout.mjs';
import { SCENES } from './words.mjs';
import { clamp, mix, TAU } from './motion.mjs';

const BLUSH = [0.98, 0.36, 0.34], CONFETTI = [[0.96, 0.44, 0.38], [0.98, 0.80, 0.26], [0.38, 0.78, 0.52], [0.32, 0.62, 0.96]], RUST = [0.52, 0.20, 0.07], NEEDLE = [0.13, 0.62, 0.24], SLIM = [0.22, 1.55], PINS = Array.from({ length: 19 }, (_, i) => { const a = Math.PI * (1.28 - 1.56 * i / 18), x = Math.cos(a), y = Math.sin(a); return y > -0.2 ? { at: [0.21 * x, 0.40 + 0.22 * y], turn: a - Math.PI / 2 } : { at: [0.22 * Math.sign(x), 0.44 + 0.42 * y], turn: -1.35 * Math.sign(x) }; }), GOLD = [6, 4.2, 1.2], DAWN = [6, 4.4, 1.6], SPARK = [[7, 1.5, 0.9], [1.1, 4.4, 6.6], [6.4, 4.4, 0.8], [1.4, 5.6, 1.9], [5.4, 1.3, 6.0]];
const ease = (k) => k * k * (3 - 2 * k), arch = (k) => Math.sin(Math.PI * k);

/** unit(벌, 크기)는 그 벌의 작은 그림을, near()는 지금 셀 물건의 벌을 준다. free()가 거짓이면 손님이 와 있어 몽글을 부르지 않는다. shape(물건)은 그 몸을 지금 틀에 놓인 글자에 맞춘다 */
export function createMime({ stage, sound, clock, lump, letters, unit, near, free = () => true, shape = () => {} }) {
  const { M, bag, I } = stage, snd = (n, o) => sound.play(n, o); let mine = false, run = 0;
  /** s초 동안 fn(0→1)을 부른다. 하던 일이 끊기면(quiet) 그 자리에서 멎는다. 계속 돌면 바로 선 몽글을 도로 기울여 놓는다 */
  const over = (s, fn, live) => { const t0 = clock.t, me = run; return live(clock.until(() => { if (me !== run) return true; const k = clamp((clock.t - t0) / s); fn(ease(k), k); return k >= 1; })); };
  const wash = (T, c, k, s, live) => { const a = T.paint?.[3] ?? 0; return over(s, (q) => { T.paint = [...c, mix(a, k, q)]; }, live); };
  const at = (T, x, y) => T.spot(STAGE + x, y), shine = (T, n = 12) => { const q = at(T, 0, 0.36); stage.sparks(q[0], q[1], n, { up: 0.9, wide: 0.5, life: 0.8, col: GOLD, r: 0.008 }); };
  /** 그림이 하나씩 통통 돋으며 소리가 한 계단씩 올라간다 */
  const line = async (T, d, spots, live, gap = 0.24, o = () => ({})) => { for (const [i, q] of spots.entries()) { T.wear({ kind: `n${i}`, ...d, at: q, back: false, ...o(i) }); sound.tone(523.25 * 2 ** ([0, 2, 4, 5, 7, 9, 11, 12, 14][i] / 12), { gain: 0.10, long: 0.4 }); snd('pop', { rate: 1.1 + i * 0.12, gain: 0.5 }); T.kick(-3); lump.feel('open', i % 2 ? 'o' : 'a', 0.3); await live(clock.wait(gap)); } };
  /** 눈앞의 물건을 그 수만큼 센다 */
  const count = async (T, spots, size, live, gap) => { const u = unit(near(), size); if (!u) return; await line(T, u, spots.map(([x, y]) => [STAGE + x, y]), live, gap); };
  const last = (T) => T.deco.at(-1), off = (T, ...d) => { T.deco = T.deco.filter((o) => !d.includes(o)); };
  const DO = {
    /** 손이 돋고 발이 돋아 뽐낸다 */
    async 몸(T, live) {
      T.y.to = T.home[1] + 0.13; for (const [i, d] of [[0, { set: 'bal', at: [STAGE - 0.13, -0.15], pivot: [0.30, 0], s: 0.42, back: true, face: -1 }], [1, { set: 'bal', at: [STAGE + 0.13, -0.15], pivot: [0.30, 0], s: 0.42, back: true }], [2, { set: 'son', at: [STAGE - 0.24, 0.26], pivot: [0.17, 0], s: 0.36, turn: 0.95, back: true }], [3, { set: 'son', at: [STAGE + 0.24, 0.26], pivot: [0.17, 0], s: 0.36, turn: -0.95, face: -1, back: true }]]) { T.wear({ kind: `b${i}`, ...d }); snd('pop', { rate: 0.85 + i * 0.16, gain: 0.7 }); T.kick(-5); lump.feel('wide', 'o', 0.3); await live(clock.wait(0.17)); }
      const arms = T.deco.filter((d) => /^b[23]/.test(d.kind)); lump.feel('smile', 'grin', 1.6); for (let i = 0; i < 2; i += 1) { T.hop(0.10, 0.30); T.lean.kick(i ? 2.4 : -2.4); snd('step', { gain: 1.3 }); await over(0.34, (q, k) => { for (const [j, d] of arms.entries()) d.turn = (j ? -1 : 1) * (0.95 - 1.15 * arch(k)); }, live); }
    },
    /** 눈앞의 물건을 머리에 이고 있으면 손날이 탁 쳐서 반으로 가른다. 갈라진 자리에 솜이 보인다 */
    async 반(T, live) {
      const u = unit(near(), 0.50); if (!u) return; const y = 0.49; T.wear({ kind: 'whole', ...u, at: [STAGE, y] }); snd('pop', { rate: 0.9 }); T.kick(-6); lump.feel('wide', 'o', 0.9); M.feel('look'); await live(clock.wait(0.42));
      T.wear({ kind: 'chop', set: 'i_son', at: [STAGE - 0.10, 1.42], pivot: [0.17, 0.40], s: 0.66, turn: -Math.PI / 2 }); const h = last(T); h.born.jump(1); snd('surge', { rate: 1.9, gain: 0.3 }); await over(0.20, (q) => { h.at = [STAGE - 0.10, mix(1.42, 1.22, q)]; h.turn = -Math.PI / 2 + 0.35 * q; }, live); await live(clock.wait(0.14)); await over(0.09, (q, k) => { h.at = [STAGE - 0.06, mix(1.22, y + 0.30, k * k)]; h.turn = -Math.PI / 2 + 0.35 * (1 - k); }, live);
      T.deco = T.deco.filter((d) => d.kind !== 'whole'); const two = [-1, 1].map((half) => { T.wear({ kind: `half${half}`, ...u, at: [STAGE, y], half }); const d = last(T); d.born.jump(1); return [d, half]; }); T.deco = [...T.deco.filter((d) => d !== h), h]; const q = at(T, 0, y + 0.2); snd('crunch', { rate: 0.8 }); snd('thud', { gain: 0.6 }); snd('pop', { rate: 0.7 }); stage.flash.kick(2); stage.tufts(q[0], q[1], 16, [1.6, 1.5, 1.36], false, 1.9, 0.10); T.kick(-12); T.shake = 0.18; lump.feel('shut', 'm', 0.4); M.feel('wow');
      await over(0.30, (e, k) => { for (const [d, v] of two) { d.at = [STAGE + 0.17 * v * e, y - 0.05 * e + 0.09 * arch(k)]; d.turn = -0.30 * v * e; } h.at = [STAGE - 0.06, mix(y + 0.30, 1.5, k * k)]; }, live); off(T, h); lump.feel('smile', 'grin', 1.4); snd('seat', { rate: 1.2 }); T.kick(-5); await live(clock.wait(0.35)); M.feel('joy');
    },
    /** 저마다 「나!」 하고 나선다 */
    async 나(T, live) {
      lump.talk('나', 0.4); T.hop(0.14, 0.34); T.kick(-6); await live(clock.wait(0.42)); sound.say('나', { rate: 1.5, gain: 0.9 }); M.feel('joy'); M.jump(0.16, 1, 0.34); await live(clock.wait(0.42)); sound.say('나', { rate: 0.72, gain: 0.9 }); bag.q.kick(60); await live(clock.wait(0.42)); for (const [i, r] of [1, 1.35, 0.85].entries()) sound.say('나', { rate: r, gain: 0.6, late: i * 0.07 }); T.hop(0.16, 0.36); M.jump(0.14, 1, 0.34); bag.q.kick(50); lump.talk('나', 0.4); await live(clock.wait(0.4)); lump.feel('smile', 'grin', 0.8);
    },
    /** 숨을 잔뜩 들이마셨다가 몽글에게 후 내쉰다 */
    async 숨(T, live) {
      lump.feel('wide', 'o', 0.5); snd('gasp', { rate: 0.9, gain: 0.8 }); T.grow.hz = 1.6; T.grow.to = 1.36; await live(clock.wait(0.62)); lump.feel('shut', 'm', 0.42); T.shake = 0.42; await live(clock.wait(0.42)); T.face = -1; lump.feel('shut', 'u', 1.0); snd('sizzle', { rate: 1.5, gain: 0.8 }); T.grow.hz = 1.1; T.grow.to = 0.80; const q = at(T, 0, 0.2); M.feel('cowershut'); for (let i = 0; i < 5; i += 1) { stage.steam(mix(q[0], M.x, 0.25 + i * 0.13), q[1] + 0.06, 3, { size: 0.32, spread: 0.10, rise: 0.12, life: 1.2 }); M.bend.kick(-3.2); M.shake = 0.16; bag.q.kick(-10); await live(clock.wait(0.13)); } T.face = 1; T.grow.to = 0.94; M.feel('front'); lump.feel('smile', 'rest', 0.6); await live(clock.wait(0.35));
    },
    /** 가방 속으로 쏙 들어갔다가 눈만 내민다 */
    async 안(T, live) {
      const z = T.size.x; lump.feel('wide', 'o', 0.5); await live(T.toss(bag.x + 0.01, bag.y + 0.20, { h: 0.46, s: 0.46, size: 0.12, z: bag.y - 0.02 })); T.hidden = true; bag.q.kick(-9); snd('plop', { rate: 0.9 }); for (let i = 0; i < 3; i += 1) { bag.roll = [0.12, -0.14, 0.08][i]; bag.q.kick(i % 2 ? 24 : -22); snd('seat', { rate: 0.9 + i * 0.12, gain: 0.5 }); M.feel('look'); await live(clock.wait(0.24)); }
      bag.roll = 0; T.hidden = false; bag.q.kick(46); snd('pop'); lump.feel('smile', 'grin', 1.4); M.jump(0.08); await live(T.toss(T.home[0], T.home[1], { h: 0.52, s: 0.52, size: z })); T.kick(-8); snd('step');
    },
    /** 눈앞의 물건이 비처럼 쏟아진다 */
    async 만(T, live) {
      const k = near(), u = unit(k, 0.17); if (!u) return; lump.feel('wide', 'a', 1.8); const [x] = at(T, 0, 0), coin = k === 'don'; M.feel('up'); for (let i = 0; i < 13; i += 1) { stage.props(x + (i * 7 % 13 / 6 - 1) * 0.42, 1.55, [u.set, u.set, u.set], { size: 0.17, up: 0.1, wide: 0.5, floor: -0.16, life: 2.6 }); snd(coin ? 'coin' : 'pop', { rate: 0.8 + (i * 7 % 10) * 0.07, gain: 0.45 }); if (i % 3 === 0) { T.kick(-6); if (i) { M.feel('wow'); M.jump(0.06, 1, 0.24); } } await live(clock.wait(0.10)); }
      M.feel('joy'); lump.feel('smile', 'grin', 1); T.wear({ kind: 'top', ...unit(k, 0.34), at: [STAGE, 0.50] }); snd('plop'); T.kick(-9); M.jump(0.10, 2); await live(clock.wait(0.4));
    },
    async 사(T, live) { await count(T, [-0.33, -0.11, 0.11, 0.33].map((x) => [x, 0.52 + 0.05 * Math.cos(x * 5)]), 0.26, live); lump.feel('smile', 'grin', 0.8); T.hop(0.10, 0.32); },
    async 수(T, live) { await count(T, [-0.34, -0.17, 0, 0.17, 0.34].map((x) => [x, 0.52 + 0.07 * Math.cos(x * 5)]), 0.22, live); lump.feel('smile', 'grin', 0.8); T.hop(0.10, 0.32); },
    async 둘(T, live) { await count(T, [[-0.21, 0.46], [0.21, 0.46]], 0.42, live, 0.34); lump.feel('smile', 'grin', 1); T.hop(0.10, 0.32); },
    async 삼(T, live) { await count(T, [[-0.29, 0.40], [0.29, 0.40], [0, 0.52]], 0.36, live, 0.30); lump.feel('smile', 'grin', 1); T.hop(0.10, 0.32); },
    /** 머리 위에 손이 쑥 나오고 손가락 다섯 끝에 방울이 하나씩 맺힌다 */
    async 오(T, live) {
      T.wear({ kind: 'top', set: 'son', at: [STAGE, 0.47], pivot: [0.17, 0], s: 0.66 }); snd('pop', { rate: 0.85 }); T.kick(-6); await live(clock.wait(0.34)); const TIPS = [[-0.215, 0.53], [-0.105, 0.70], [-0.010, 0.78], [0.085, 0.76], [0.175, 0.67]], g = T.grow.to, w = mix(1, g, 0.8) * (1 + 0.17 * T.fat.to);      // 손은 덩이가 홀쭉해져도 제 크기라, 손끝의 자리를 그만큼 되돌려 잡는다
      await line(T, { set: 'puff', s: 0.16, pivot: [0, 0] }, TIPS.map(([x, y]) => [STAGE + x * 0.66 / w, 0.47 + y * 0.66 / g]), live, 0.22, (i) => ({ wash: [...CONFETTI[i % 4], 0.92] })); lump.feel('smile', 'grin', 1); T.hop(0.10, 0.32);
    },
    /** 아홉이 머리 위에 무지개처럼 걸린다 */
    async 구(T, live) { await count(T, Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (1 - i / 8); return [0.44 * Math.cos(a), 0.28 + 0.46 * Math.sin(a)]; }), 0.20, live, 0.15); lump.feel('wide', 'o', 0.6); await live(clock.wait(0.25)); snd('shimmer', { gain: 0.6 }); lump.feel('smile', 'grin', 1); T.hop(0.10, 0.32); M.jump(0.08); },
    /** 목이 쑥 늘어나 지붕 너머를 두리번거린다 */
    async 목(T, live) {
      lump.feel('wide', 'o', 0.7); snd('stretch', { rate: 0.75 }); T.grow.hz = 2.2; T.grow.to = 1.72; T.fat.to = -3; M.feel('up'); await live(clock.wait(0.62)); for (const s of [1, -1]) { T.lean.to = 0.15 * s; lump.feel('open', 'o', 0.42); snd('seat', { rate: 1.3 }); await live(clock.wait(0.46)); } T.lean.to = 0; await live(clock.wait(0.20)); snd('stretch', { rate: 1.6, gain: 0.6 }); snd('pop', { late: 0.12 }); T.grow.to = 1.05; T.fat.to = -1.5; lump.feel('smile', 'grin', 1); M.feel('joy'); M.jump(0.08); await live(clock.wait(0.35));
    },
    /** 볼을 빵빵하게 부풀려 발그레해진다. 손이 콕 찌르니 푸 하고 바람이 빠진다 */
    async 볼(T, live) {
      lump.feel('shut', 'm', 1.7); snd('gasp', { rate: 1.1, gain: 0.6 }); T.fat.to = 2.6; for (const s of [-1, 1]) T.wear({ kind: `c${s}`, set: 'puff', at: [STAGE + 0.165 * s, 0.185], s: 0.25, wash: [...BLUSH, 1] }); await live(clock.wait(0.62));
      const far = (q) => [STAGE + 0.19 + 0.78 * q, 0.24 + 0.63 * q]; T.wear({ kind: 'poke', set: 'i_son', at: far(0.55), pivot: [0.17, 0.78], s: 0.56, turn: 2.25 }); const d = T.deco.at(-1); await live(clock.wait(0.22)); await over(0.15, (q) => { d.at = far(0.55 * (1 - q)); }, live); snd('pop', { rate: 1.3 }); T.kick(-10); T.shake = 0.2; await live(clock.wait(0.22));
      T.fat.to = 0; snd('sizzle', { rate: 1.6, gain: 0.5 }); lump.feel('wide', 'u', 0.6); const q = at(T, -0.05, 0.16); for (let i = 0; i < 3; i += 1) { stage.steam(q[0] - 0.14 * (i + 1), q[1], 2, { size: 0.20, spread: 0.04, rise: 0.12, life: 0.9 }); await live(clock.wait(0.10)); } await over(0.20, (k) => { d.at = far(0.9 * k); }, live); T.deco = T.deco.filter((o) => o !== d); M.feel('joy'); lump.feel('smile', 'grin', 1);
    },
    /** 몽글이 뻥 찬 공이 그물을 출렁 흔든다. 골! */
    async 골(T, live) {
      M.feel('look'); const lx = (x) => STAGE + (x - T.x.x) / T.size.x; T.wear({ kind: 'ball', set: 'i_ball', at: [lx(M.x + 0.26), 0.05], pivot: [0.22, 0.26], s: 0.40 }); const d = last(T), x0 = d.at[0]; snd('pop', { gain: 0.5 }); await live(clock.wait(0.40)); if (free()) M.jump(0.10, 1, 0.28, 0.10); await live(clock.wait(0.20)); snd('bounce', { rate: 0.85 }); snd('thud', { gain: 0.6 }); snd('surge', { rate: 1.8, gain: 0.35 });
      await over(0.40, (q, k) => { d.at = [mix(x0, 0.28, k), mix(0.05, 0.40, k) + 0.34 * arch(k)]; d.turn = -TAU * 1.5 * k; d.s = mix(0.40, 0.26, k); }, live); T.show('gol', 1); T.kick(-11); T.lean.kick(-2.4); snd('stretch', { rate: 0.8 }); snd('thud', { rate: 1.2 }); stage.flash.kick(4);
      sound.say('골', { rate: 1.12 }); snd('shimmer'); snd('coin', { late: 0.08 }); M.feel('joy'); if (free()) { M.walk(-0.615); M.jump(0.18, 3); } bag.q.kick(40); const q = at(T, 0.05, 0.62); for (const c of CONFETTI) stage.tufts(q[0], q[1], 8, c, false, 3.0, 0.16); await live(clock.wait(0.30)); T.show('gol', 0); T.kick(5); await over(0.34, (e, k) => { d.at = [mix(0.28, 0.34, k), mix(0.40, 0.09, k * k)]; d.turn += 0.05; }, live); snd('bounce', { gain: 0.6 }); await over(0.24, (e, k) => { d.at = [mix(0.34, 0.38, k), 0.09 + 0.08 * arch(k)]; }, live); await live(clock.wait(0.35));
    },
    /** 국을 후루룩 마시고 눈이 번쩍 뜨인다 */
    async 맛(T, live) {
      T.wear({ kind: 'dish', set: 'i_guk', at: [STAGE, -0.10], pivot: [0.22, 0], s: 0.52 }); const d = T.deco.at(-1); snd('dish', { gain: 0.6 }); lump.feel('open', 'o', 0.4); await live(clock.wait(0.34)); for (let i = 0; i < 2; i += 1) { lump.feel('shut', 'o', 0.36); await over(0.16, (q) => { d.at = [STAGE, mix(-0.10, 0.02, q)]; d.turn = 0.14 * q; }, live); snd('gulp', { rate: 0.95 + i * 0.12 }); T.kick(-5); await over(0.20, (q) => { d.at = [STAGE, mix(0.02, -0.10, q)]; d.turn = 0.14 * (1 - q); }, live); }
      lump.feel('wide', 'm', 0.5); await live(clock.wait(0.42)); T.deco = T.deco.filter((o) => o !== d); snd('shimmer'); shine(T, 18); T.hop(0.18, 0.40); lump.feel('smile', 'grin', 1.4); M.feel('joy'); M.jump(0.10); await live(clock.wait(0.4));
    },
    /** 가라는 말에 몽글이 저만치 간다. 혼자 남으니 심심해서 두리번거리고, 몽글이 슬그머니 돌아온다 */
    async 가(T, live) {
      lump.talk('가', 0.4); sound.say('가', { rate: 1.14 }); T.kick(-9); T.lean.kick(-3); if (!free()) { for (const dx of [0.13, -0.13, 0]) { T.x.to = T.home[0] + dx; T.hop(0.10, 0.26); snd('step', { gain: 1.3 }); await live(clock.wait(0.28)); } lump.feel('smile', 'grin', 1); return; } M.feel('wow'); await live(clock.wait(0.40)); M.walk(-1.32, 0.07); await live(clock.wait(1.25)); lump.feel('open', 'o', 0.9); for (const s of [1, -1]) { T.lean.to = 0.09 * s; snd('tick', { rate: 0.8 }); await live(clock.wait(0.34)); } T.lean.to = 0; M.feel('look'); const s = M.walk(-0.615, 0.05); await live(clock.wait(s * 0.7)); lump.feel('smile', 'grin', 1); T.hop(0.10, 0.32); await live(clock.wait(s * 0.3)); M.feel('joy');
    },
    /** 어둡던 골목이 환하게 밝는다 */
    async 날(T, live) {
      stage.dark.to = 1.15; stage.dark.kick(4); lump.feel('shut', 'm', 0.8); M.feel('cowershut'); await live(clock.wait(0.75)); stage.dark.to = -0.5; stage.flash.kick(5); snd('shimmer'); snd('lamp', { late: 0.05 }); snd('chick', { late: 0.30, gain: 0.7 }); for (const k of ['win', 'hill1', 'hill2', 'lamp', 'moon']) I[k].kick(4); const q = at(T, 0, 0.4); stage.sparks(q[0], q[1], 22, { up: 1.4, wide: 0.9, col: DAWN }); T.grow.to = 1.10; lump.feel('smile', 'a', 1.2); M.feel('joy'); M.jump(0.12, 1, 0.4); await live(clock.wait(1.1)); T.grow.to = 0.94;
    },
    /** 물고기가 굽이진 강을 거슬러 뛰어오른다. 물은 말이 바뀔 때까지 흐른다 */
    async 강(T, live) {
      snd('surge', { gain: 0.5 }); M.feel('look'); const way = [[0.40, 0.03], [0.07, 0.24], [0.33, 0.47]];
      for (let i = 0; i < 2; i += 1) { const a = way[i], b = way[i + 1], dir = Math.sign(b[0] - a[0]), wet = (p, n) => { const q = T.spot(...p); snd('splash', { rate: 1.2 + i * 0.15, gain: 0.8 }); stage.drops(q[0], q[1], n, { up: 0.9, wide: 0.5, size: 0.7 }); }; wet(a, 8); T.wear({ kind: 'fish', set: 'i_fish', at: [...a], pivot: [0.31, 0.2], s: 0.36 - i * 0.05, face: -dir }); const d = last(T); d.born.jump(1); if (i) M.feel('wow'); await over(0.66, (e, k) => { d.at = [mix(a[0], b[0], k), mix(a[1], b[1], k) + 0.44 * arch(k)]; d.turn = mix(0.8, -0.8, k) * dir; }, live); off(T, d); wet(b, 10); T.kick(-4); await live(clock.wait(0.16)); }
      M.feel('joy'); M.jump(0.08); await live(clock.wait(0.3));
    },
    /** 한 곡 부른다 */
    async 곡(T, live) { M.feel('joy'); await lump.sing(T, '곡', live); },
    /** 곰곰이 생각하다가 번쩍 떠오른다 */
    async 답(T, live) {
      lump.feel('shut', 'm', 1.0); for (const s of [1, -1, 1]) { T.lean.to = 0.10 * s; snd('tick', { rate: 0.8, gain: 0.8 }); M.feel('look'); await live(clock.wait(0.30)); } T.lean.to = 0; snd('lamp', { rate: 1.3 }); snd('shimmer', { late: 0.05 }); stage.flash.kick(6); shine(T, 20); lump.feel('wide', 'a', 0.9); T.hop(0.20, 0.40); T.kick(-9); M.feel('wow'); M.jump(0.12); await live(clock.wait(0.55)); lump.feel('smile', 'grin', 0.8);
    },
    /** 몽글이 넙죽 세배를 하면 복주머니에서 돈과 꽃이 쏟아진다 */
    async 복(T, live) {
      if (free()) { M.feel('cowershut'); mine = true; snd('seat', { rate: 0.8 }); await over(0.30, (q) => { M.lean = -0.62 * q; }, live); M.flat.to = 0.80; snd('step'); await live(clock.wait(0.42)); M.flat.to = 1; await over(0.24, (q) => { M.lean = -0.62 * (1 - q); }, live); mine = false; M.feel('look'); }
      T.shake = 0.3; snd('stretch', { rate: 1.2 }); await live(clock.wait(0.30)); snd('pop', { rate: 0.8 }); snd('shimmer'); T.hop(0.12, 0.34); for (let i = 0; i < 6; i += 1) { const q = at(T, 0.01, 0.62); stage.props(q[0], q[1], [i % 2 ? 'i_bom' : 'i_don', 'i_don', 'i_don'], { size: 0.15, up: 1.9, wide: 0.85, floor: -0.16, life: 2.4 }); snd('coin', { rate: 1 + i * 0.07, gain: 0.55 }); T.kick(i % 2 ? 7 : -8); if (i === 1) { M.feel('joy'); M.jump(0.12, 3); } shine(T, 5); await live(clock.wait(0.14)); } await live(clock.wait(0.5));
    },
    /** 세 번 들썩이다가 쩍 갈라지고, 속에서 돈이 터져 나온다 */
    async 박(T, live) {
      M.feel('look'); for (let i = 0; i < 3; i += 1) { T.shake = 0.20; T.kick(-5 - i * 3); snd('crunch', { rate: 0.7 + i * 0.12, gain: 0.6 }); snd('plank', { rate: 0.9 + i * 0.12, gain: 0.4 }); await live(clock.wait(0.34 - i * 0.05)); }
      T.show('bak', 1); snd('pop', { rate: 0.6 }); snd('thud', { gain: 0.7 }); snd('shimmer', { late: 0.05 }); for (let i = 0; i < 5; i += 1) snd('coin', { late: 0.09 * i, rate: 0.9 + i * 0.09, gain: 0.6 }); stage.flash.kick(5); T.kick(-13); bag.q.kick(24); const q = at(T, 0, 0.26); stage.props(q[0], q[1], Array(12).fill('i_don'), { size: 0.14, up: 1.9, wide: 1.1, floor: -0.16, life: 2.4 }); shine(T, 26); M.feel('wow'); M.jump(0.18); await live(clock.wait(0.60)); M.feel('joy'); M.jump(0.12, 2); await live(clock.wait(0.5));
    },
    /** 몽글이 담 뒤로 쏙 숨었다가 까꿍. 손님이 와 있으면 공이 담 너머에서 튀어 오른다 */
    async 담(T, live) {
      if (!free()) { for (let i = 0; i < 2; i += 1) { T.wear({ kind: 'ball', set: 'i_ball', at: [STAGE + 0.1 - 0.2 * i, 0.2], pivot: [0.22, 0.26], s: 0.40, back: true }); const d = last(T); snd('bounce', { rate: 0.9 + i * 0.1 }); await over(0.62, (q, k) => { d.at[1] = 0.2 + 0.68 * arch(k); d.turn = TAU * k; }, live); off(T, d); } return; }
      mine = true; M.feel('look'); M.z = T.depth() + 0.05; const x = T.x.x - 0.02, y = M.y0 = 0.07; await live(clock.wait(M.walk(x, 0.05))); M.stand(x); M.flat.to = 0.56; M.feel('front'); snd('seat', { rate: 0.8 }); await live(clock.wait(0.60));
      for (const [i, dx] of [-0.17, 0.17].entries()) { M.flat.to = 1.06; M.feel(i ? 'joyfront' : 'wow'); snd('pop', { rate: 1.1 + i * 0.2 }); T.kick(-4); sound.say(i ? 'm-haha' : 'm-huh', { from: 'say', late: 0.05 }); await over(0.80, (e, k) => { const q = Math.min(1, arch(k) * 1.35); M.x = x + dx * q; M.y = y + 0.44 * q; if (k > 0.78) M.flat.to = 0.56; }, live); M.stand(x); M.q.kick(-6); snd('step'); await live(clock.wait(0.32)); }
      M.flat.to = 1; M.feel('joy'); await live(clock.wait(M.walk(-0.615, 0.07))); M.z = null; M.y0 = 0.012; M.stand(-0.615); mine = false;
    },
    /** 솔잎이 우수수 날아와 몽글에게 콕콕 꽂힌다. 고슴도치가 된 몽글이 부르르 털면 다 떨어진다 */
    async 솔(T, live) {
      M.feel('up'); for (let i = 0; i < 4; i += 1) { T.lean.kick(i % 2 ? -2.2 : 2.4); snd('brush', { rate: 1.2 + i * 0.1, gain: 0.6 }); for (const [x, y] of [[-0.16, 0.52], [0.10, 0.80], [0.40, 0.60]]) { const q = T.spot(STAGE + x - 0.12, y); stage.tufts(q[0], q[1], 6, NEEDLE, false, 1.7, 0.12, SLIM); } await live(clock.wait(0.20)); } if (!free()) return;
      stage.stream(T.spot(0.1, 0.6), [M.x, 0.40], { n: 40, s: 0.55, fly: 0.36, tint: NEEDLE, size: 1.1, slim: SLIM }); await live(clock.wait(0.32)); mine = true; M.feel('wow'); for (const [i, d] of PINS.entries()) { M.put({ ...d, kind: `pin${i}`, pin: true, set: 'wisp', i: 1 + i % 4, s: 0.62, slim: SLIM, tint: NEEDLE }); if (i % 2) { snd('peg', { rate: 1.1 + i * 0.05, gain: 0.5 }); M.q.kick(-2.5); } await live(clock.wait(0.04)); }
      M.feel('front'); snd('pop', { rate: 0.8 }); M.fat.kick(4); await live(clock.wait(0.95)); snd('brush', { rate: 1.5 }); const pins = M.deco.filter((d) => d.pin); await over(0.75, (e, k) => { M.roll = Math.sin(k * TAU * 4.5) * 0.18 * (1 - 0.4 * k); while (pins.length > PINS.length * (1 - e)) { const d = pins.splice(Math.floor(stage.rnd() * pins.length), 1)[0]; M.deco = M.deco.filter((o) => o !== d); stage.tufts(M.x + d.at[0], M.y + d.at[1], 3, NEEDLE, false, 2.6, 0.03, SLIM); } }, live);
      M.roll = 0; M.deco = M.deco.filter((d) => !d.pin); mine = false; M.feel('joy'); sound.say('m-haha', { from: 'say' }); M.jump(0.10); await live(clock.wait(0.35));
    },
    /** 벌겋게 녹이 슬어 삐걱거리고, 가루가 떨어진다 */
    async 녹(T, live) {
      snd('sizzle', { rate: 0.7, gain: 0.5 }); wash(T, RUST, 0.80, 0.7, live); lump.feel('wide', 'k', 0.8); await live(clock.wait(0.7)); for (const s of [1, -1, 1]) { T.turn = 0.10 * s; T.mid = [STAGE, 0]; snd('shut', { rate: 0.6, gain: 0.8 }); snd('stretch', { rate: 0.6, gain: 0.5 }); const q = at(T, 0.16 * s, 0.35); stage.tufts(q[0], q[1], 7, [0.62, 0.26, 0.10], false, 0.9); lump.feel('shut', 'k', 0.3); await live(clock.wait(0.34)); } T.turn = 0; lump.feel('open', 'k', 0.6);
    },
    /** 상 모서리에 쿵 부딪친다 */
    async 각(T, live) {
      T.wear({ kind: 'desk', set: 'sang', at: [STAGE + 0.36, 0], pivot: [0.22, 0], s: 0.62 }); snd('plank', { gain: 0.7 }); T.x.to = T.home[0] - 0.12; lump.feel('open', 'grin', 0.5); await live(clock.wait(0.45)); const d = T.deco.find((o) => o.kind === 'desk'), x0 = d?.at[0] ?? 0; T.lean.kick(3); T.x.to = T.home[0] - 0.02; await over(0.16, (q) => { if (d) d.at[0] = x0 - 0.10 * q; }, live); snd('thud'); snd('drum', { rate: 1.3 }); stage.flash.kick(3); T.kick(-12); T.hop(0.12, 0.34); lump.feel('shut', 'a', 1.0); M.feel('wow'); stage.spin(() => [T.x.x, T.y.x + 0.60 * T.size.x, 0.17], 1.3); await live(clock.wait(0.9));
    },
    /** 지붕 위로 불꽃놀이가 터진다 */
    async 궁(T, live) {
      stage.dark.to = 0.7; M.feel('up'); snd('shimmer', { gain: 0.6 }); await live(clock.wait(0.25)); const sky = [[-0.30, 1.16], [0.34, 1.26], [0.02, 1.48], [-0.42, 1.52], [0.46, 1.58]];
      for (const [i, [x, y]] of sky.entries()) { const c = SPARK[i], a = at(T, x * 0.4, 0.80), b = [T.x.x + x, y]; snd('surge', { gain: 0.30, rate: 2.0 }); await live(stage.ember(a, b, 0.30, c, 0.05)); snd('drum', { rate: 0.85 + i * 0.08, gain: 0.8 }); snd('pop', { rate: 0.7 }); stage.burst(...b, c, { n: 26 }); stage.flash.kick(2.6); T.kick(-3); if (i === 1) M.feel('wow'); if (i === 3) M.feel('joy'); if (i % 2) M.jump(0.08); await live(clock.wait(i > 1 ? 0.05 : 0.16)); } stage.dark.to = 0; await live(clock.wait(0.6));
    },
    /** 탱글탱글. 떨림이 몽글과 가방에게까지 옮는다 */
    async 묵(T, live) {
      M.feel('look'); for (let i = 0; i < 5; i += 1) { const k = 1 - i * 0.16, v = i % 2 ? -1 : 1; T.lean.kick(9 * v * k); T.fat.kick(10 * k * v); T.kick(-13 * k); snd('bounce', { rate: 0.62 + i * 0.06, gain: 0.7 * k }); snd('plop', { rate: 0.8 + i * 0.08, gain: 0.5 * k }); if (i) { M.bend.kick(4.5 * v * k); M.q.kick(-9 * k); } if (i > 1) bag.q.kick(26 * k * v); if (i === 2) M.feel('wow'); await live(clock.wait(0.23)); } M.feel('joy'); sound.say('m-haha', { from: 'say' }); await live(clock.wait(0.5));
    },
    /** 큰 ㄱ이 떨어져 낫에 꼭 맞게 포개진다. 똑같이 생겼다! 볏단 위로 폴짝 올라앉아 셋(낫, ㄱ, 줄에 걸린 ㄱ)이 함께 뛴다 */
    async 낫(T, live) {
      M.feel('look'); const wave = (k) => { const l = letters.list.find((o) => o.ch === 'ㄱ' && o.state === 'line'); if (l) { l.glow = 0.9; l.s.kick(5); l.swingV += 3 * k; } }; await live(clock.wait(0.25)); M.feel('up'); snd('surge', { rate: 1.7, gain: 0.3 });
      T.wear({ kind: 'g', set: 'l_g', at: [0.075, 1.5], pivot: [0, 0], s: 1.30 }); const d = last(T); d.born.jump(1); await over(0.30, (e, k) => { d.at = [0.075, mix(1.5, 0.485, k * k)]; }, live); snd('seat'); snd('peg', { gain: 1.4 }); snd('shimmer', { gain: 0.7 }); T.kick(-10); stage.flash.kick(2.4); wave(1); const q = T.spot(0.075, 0.64); stage.sparks(q[0], q[1] - 0.08, 18, { up: 0.5, wide: 1.1, life: 0.7, col: [5, 5.2, 5.6], r: 0.009 }); M.feel('wow'); await live(clock.wait(0.85));
      snd('stretch', { rate: 1.5, gain: 0.5 }); await over(0.42, (e, k) => { d.at = [mix(0.075, 0.61, e), mix(0.485, 0.70, e) + 0.26 * arch(k)]; d.s = mix(1.30, 0.98, e); d.turn = -TAU * e; }, live); d.turn = 0; snd('step', { gain: 1.4 }); T.kick(-7); M.feel('joy'); for (let i = 0; i < 3; i += 1) { T.hop(0.10, 0.34); wave(i % 2 ? -1 : 1); if (i === 1) M.jump(0.10); snd('step', { gain: 1.2, rate: 1 + 0.1 * i }); await live(clock.wait(0.38)); }
    },
    /** 이리저리 뛰다가 바로 그 자리에 쿵 선다 */
    async 곳(T, live) {
      for (const dx of [-0.16, 0.14, 0]) { T.x.to = T.home[0] + dx; T.hop(dx ? 0.14 : 0.34, dx ? 0.28 : 0.44); await live(clock.wait(dx ? 0.30 : 0.45)); snd(dx ? 'step' : 'thud', { gain: dx ? 1.3 : 1 }); } T.kick(-12); M.jump(0.06); bag.q.kick(-16); const q = at(T, 0, 0); for (const s of [-1, 1]) stage.steam(q[0] + 0.25 * s, q[1] + 0.04, 4, { size: 0.24, spread: 0.06, rise: 0.10, life: 0.8 }); lump.feel('smile', 'grin', 1); await live(clock.wait(0.3));
    },
  };
  DO.속 = DO.안;
  /** 할 줄 아는 말이면 몸으로 보이고 참을 돌려준다. 끝나면 놓인 글자에 맞는 몸매로, 지금 화면의 제자리로 돌아온다 */
  const play = async (T, ch, live) => { const f = DO[ch]; if (!f) return false; T.deco = []; await f(T, live); T.x.to = T.home[0]; T.y.to = T.home[1]; shape(T, false); return true; };
  /** 제 그림으로 선 처음 모습. 강은 물이 흐른다 */
  const stand = (T) => { const [set, , mid] = SCENES[T.pic]; T.mid = [...mid]; if (T.pic !== '강') T.show(set, 0); else if (T.set !== set || !T.seq) T.play(set, { loop: true, rate: 0.36 }); };
  /** 하던 몸짓을 멎게 하고, 걸친 것과 물든 것을 거두고 제 크기와 제 몸매로 돌아온다. 머리에 인 물건은 그대로 둔다. 몽글을 불러 쓰다 끊겼으면 몽글도 제 모습으로 돌린다 */
  const quiet = (T) => {
    run += 1; if (mine) { mine = false; M.lean = M.roll = 0; M.flat.to = M.fat.to = 1; M.z = null; M.y0 = 0.012; M.deco = M.deco.filter((d) => !d.pin); if (M.mood === 'cowershut') M.feel('look'); } if (T.set !== 'dung' && !T.pic) return; if (T.path) { T.path.done?.(false); T.path = null; T.y.jump(T.y.x + T.lift); T.lift = 0; }
    T.deco = T.deco.filter((d) => d.kind === 'load'); T.paint = null; T.face = 1; T.turn = 0; T.z = null; T.hidden = false; T.lean.to = 0; T.shake = 0; T.x.to = T.home[0]; T.y.to = T.home[1]; bag.roll = 0; M.shake = 0; if (T.pic) { T.fat.to = 0; T.grow.to = 1; stand(T); } shape(T);
  };
  return { play, quiet, stand, words: Object.keys(DO) };
}
