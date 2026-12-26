// 장난: 만든 것을 몽글이나 손님에게 갖다 대면, 물건마다 제 뜻대로 일을 벌인다. 발은 뻥 차고, 돌은 납작하게 누르고, 솜은 풍선처럼 부풀린다.
// 부탁에 엉뚱한 것을 주었을 때도, 처음 만든 물건이 몽글에게 인사할 때도 이 장난을 쓴다. 끊기면 stop()이 몸을 제자리로 돌려놓는다.
import { STAGE } from './layout.mjs';
import { WORDS } from './words.mjs';
import { clamp, mix, TAU } from './motion.mjs';

const WHITE = [1, 1, 1], SOOT = [0.055, 0.050, 0.055], WET = [0.50, 0.64, 0.92], MUD = [0.30, 0.165, 0.075], COAL = [0.10, 0.09, 0.10], AQUA = [0.24, 0.58, 1.0], COATS = [[0.07, 0.30, 0.88], [0.98, 0.66, 0.04], [0.10, 0.55, 0.24], [0.46, 0.16, 0.72]];
const mix3 = (a, b, k) => a.map((v, i) => mix(v, b[i], k)), arch = (k) => Math.sin(Math.PI * clamp(k));
/** 말마다 하는 장난 */
export const PRANK = { 불: 'burn', 물: 'soak', 문: 'crush', 곰: 'hug', 공: 'bounce', 국: 'feed', 밥: 'feed', 감: 'feed', 밤: 'prick', 무: 'bonk', 눈: 'snowman', 달: 'float', 봄: 'bloom', 산: 'crush', 돌: 'crush', 북: 'drum', 손: 'tickle', 발: 'kick', 붓: 'paint', 갓: 'hat', 옷: 'dress', 솜: 'balloon', 말: 'gallop', 소: 'lick', 알: 'chick', 방: 'swallow', 상: 'crush', 돈: 'rich', 굴: 'swallow', 논: 'mud' };
/** 부르르 털 때 날리는 털의 빛깔 */
const FUR = { mongle: [1, 0.60, 0.55], noya: [0.17, 0.17, 0.45], bito: [0.62, 0.86, 0.96], yuzu: [0.98, 0.86, 0.46], solio: [0.16, 0.16, 0.18] };
/** 친구마다 가진 자세가 달라, 같은 기분을 저마다의 자세로 옮긴다 */
const FACE = { noya: { wow: 'alert', joy: 'front', look: 'idle', cower: 'cold', up: 'front' }, bito: { wow: 'alert', joy: 'joy', look: 'idle', cower: 'lie', up: 'front' }, yuzu: { wow: 'clap', joy: 'joy', look: 'idle', cower: 'bored', up: 'front' }, solio: { wow: 'alert', joy: 'joy', look: 'idle', cower: 'dim', up: 'front' } };

export function createGags({ clock, stage, sound, K, edge, guestX }) {
  const S = stage, { M } = S, G = { last: null, run: 0 }; let hue = 0;
  const snd = (n, o) => sound.play(n, o), feel = (A, m) => A.feel(A === M ? m : FACE[A.set]?.[m] ?? 'front'), home = (A) => (A === M ? -0.615 : guestX()), ground = (A) => (A === M ? 0.012 : -0.10), head = (A) => [A.x + 0.02 * A.size, A.y + 0.55 * A.size], belly = (A) => [A.x, A.y + 0.26 * A.size];
  const says = (A, id) => { if (A === M) sound.say(id, { from: 'say', late: 0.03 }); };
  /** 몸을 제자리로 돌려놓는다. 걸친 것은 다 걸친 다음이면 잠깐 두고, 걸치다 끊겼으면 거둔다 */
  const tidy = (A) => { A.face = 1; A.roll = 0; A.lean = 0; A.shake = 0; A.flat.to = 1; A.fat.to = 1; A.tint = null; A.paint = null; A.z = null; A.hidden = A.away ?? false; A.y0 = ground(A); A.y = Math.max(A.y, A.y0); A.size = 1; if (Math.abs(A.x - home(A)) > 0.03 || A.y - A.y0 > 0.02) A.walk(home(A), 0.05); A.deco = A.deco.filter((d) => !d.prank || d.fading); };
  const ctx = () => {
    const me = G.run += 1, alive = () => me === G.run, live = (p) => new Promise((ok) => { Promise.resolve(p).then((v) => { if (alive()) ok(v); }); });
    return {
      alive, live, wait: (s) => live(clock.wait(s)),
      over: (s, fn) => { const t0 = clock.t; return live(clock.until(() => { if (!alive()) return true; const k = Math.min(1, (clock.t - t0) / s); fn(k); return k >= 1; })); },
      fly: (T, x, y, o = {}) => live(T.toss(x, y, { h: 0.30, s: 0.42, z: -0.35, ...o })),
    };
  };
  /** 물감, 그을음, 진흙: 털을 그 빛깔로 덮는다. k는 얼마나 짙게 */
  const coat = (g, A, c, k, s) => { const was = A.paint?.[3] ?? 0, old = A.paint ? A.paint.slice(0, 3) : c; return g.over(s, (q) => { A.paint = [...mix3(old, c ?? old, was ? q : 1), mix(was, k, q)]; if (k === 0 && q === 1) A.paint = null; }); };
  /** 잠깐 남았다가 스르르 떨어지는 것 */
  const linger = (A, kind, s = 5) => { const d = A.deco.find((o) => o.kind === kind); if (!d) return; d.fading = true; clock.wait(s).then(() => { d.born.to = 0; clock.wait(0.4).then(() => { A.deco = A.deco.filter((o) => o !== d); }); }); };
  const puffUp = (A, by) => { A.fat.to = Math.min(1.62, A.fat.to + by); A.fat.kick(2.4); };
  const dizzy = (A, s = 1.2) => S.spin(() => [A.x + 0.02, A.y + 0.60 * A.size * Math.min(1.1, A.flat.x) + 0.03, 0.17], s);
  /** 젖은 개처럼 부르르 턴다 */
  const shakeOff = async (g, A, tint, s = 0.75) => { snd('brush', { rate: 1.5, gain: 0.7 }); let n = 0; await g.over(s, (k) => { A.roll = Math.sin(k * TAU * 4.5) * 0.20 * (1 - 0.4 * k); if (Math.floor(k * 14) > n) { n += 1; const [x, y] = belly(A); S.drops(x + (n % 2 ? 0.16 : -0.16), y, 2, { up: 0.7, wide: 1.1, tint, size: 0.7 }); } }); A.roll = 0; };

  const GAG = {
    /** 엉덩이에 불이 붙었는데 저만 모른다. 알아채고는 발에 불이 나게 뛴다 */
    async burn(T, A, g, back) {
      const x0 = A.x; await g.fly(T, A.x - 0.10, ground(A) + 0.02, { size: 0.42 }); A.put({ kind: 'fire', prank: true, set: 'fire', loop: true, at: [-0.15, 0.06], pivot: [STAGE, 0.02], s: 0.34 }); snd('spark'); back(); feel(A, 'front'); S.steam(A.x - 0.15, A.y + 0.40, 2, { size: 0.14, tint: [0.30, 0.29, 0.31] }); await g.wait(0.62);
      snd('flare'); snd('gasp'); feel(A, 'wow'); says(A, 'm-gasp'); A.jump(0.24, 1, 0.36); await g.wait(0.38);
      const [l, r] = [Math.max(edge()[0] + 0.26, x0 - 0.30), Math.min(edge()[1] - 0.26, x0 + 0.42)]; let from = x0;
      for (const to of [r, l, r, x0]) { const dir = Math.sign(to - from) || 1; await g.over(0.30, (k) => { A.x = mix(from, to, k); A.y = A.y0 + 0.055 * Math.abs(Math.sin(k * TAU)); A.lean = -dir * 0.24; }); S.steam(A.x - dir * 0.1, A.y + 0.12, 2, { size: 0.20, tint: [0.28, 0.27, 0.29], life: 1.1 }); snd('step', { rate: 1.3 }); from = to; }
      A.lean = 0; A.deco = A.deco.filter((d) => d.kind !== 'fire'); snd('sizzle', { rate: 1.3 }); A.q.kick(-9); S.steam(A.x - 0.1, A.y + 0.14, 8, { size: 0.30, spread: 0.12, tint: [0.42, 0.41, 0.44] }); A.paint = [...SOOT, 0.90]; feel(A, 'front'); await g.wait(0.75); says(A, 'm-phew'); S.tufts(A.x, A.y + 0.3, 9, COAL, false, 1.6); await shakeOff(g, A, COAL, 0.6); await coat(g, A, SOOT, 0, 0.25);
    },
    /** 물은 제자리에서 물줄기를 쏜다. 물벼락을 맞고, 개처럼 털고, 털이 푸들처럼 부푼다 */
    async soak(T, A, g, back) {
      if (T.on || Math.hypot(T.x.x - T.home[0], T.y.x - T.home[1]) > 0.06) { back(); await g.live(clock.until(() => !T.path)); } feel(A, 'look'); await K.squirt(T, () => head(A), { wait: g.wait }); const [x, y] = head(A); snd('splash'); S.drops(x, y, 18, { up: 0.8, wide: 1.0, tint: AQUA }); A.tint = WET; A.flat.to = 0.80; A.q.kick(-12); feel(A, 'cower');
      for (let i = 0; i < 3; i += 1) { await g.wait(0.24); S.drops(A.x + (i % 2 ? 0.12 : -0.12), A.y + 0.2, 2, { up: 0.05, wide: 0.1, tint: AQUA, size: 0.7 }); snd('plop', { gain: 0.4, rate: 1.3 }); }
      feel(A, 'front'); A.flat.to = 1; await shakeOff(g, A, AQUA); A.tint = null; snd('pop', { rate: 0.8 }); A.fat.to = 1.42; A.fat.kick(6); A.flat.to = 1.08; S.tufts(A.x, A.y + 0.3, 6, FUR[A.set] ?? WHITE, false, 1.4); await g.wait(0.95); feel(A, 'wow'); says(A, 'm-huh'); await g.wait(0.5); A.fat.to = 1; A.flat.to = 1; feel(A, 'joy');
    },
    /** 눈사람이 된다. 맨 위 눈덩이가 눈을 깜박인다 */
    async snowman(T, A, g, back) {
      S.snow = 0.9; feel(A, 'up'); back(); for (const [i, [y, s]] of [[-0.02, 0.98], [0.22, 0.72], [0.42, 0.50]].entries()) { await g.wait(0.26); A.put({ kind: `sn${i}`, prank: true, set: 'nun', i: i === 2 ? 0 : 2, at: [0.02, y], pivot: [0.2, 0.03], s }); snd('plop', { rate: 0.9 + i * 0.18 }); A.q.kick(-5); }
      S.snow = 0; const top = A.deco.at(-1); await g.wait(0.45); for (const i of [1, 0, 1, 0]) { top.i = i; await g.wait(0.13); } await g.wait(0.25); A.shake = 0.6; snd('shiver', { gain: 0.8 }); await g.wait(0.45); A.deco = A.deco.filter((d) => !/^sn/.test(d.kind)); snd('pop', { rate: 0.75 }); S.tufts(A.x, A.y + 0.32, 22, WHITE, false, 2.6, 0.18); feel(A, 'joy'); A.jump(0.16, 1, 0.4); says(A, 'm-haha'); await g.wait(0.4);
    },
    /** 뻥 차여 화면 밖으로 날아갔다가 반대쪽에서 돌아온다 */
    async kick(T, A, g, back) {
      const dir = A === M ? -1 : 1, x0 = home(A), y0 = ground(A), [L, R] = edge(); feel(A, 'look'); await g.fly(T, A.x - dir * 0.30, y0 - 0.02, { size: 0.80, h: 0.22 }); T.kick(-5); T.mid = [0.36, 0.74]; if (dir > 0) T.face = -1; await g.wait(0.10); feel(A, 'front'); await g.over(0.30, (k) => { T.turn = dir * 0.42 * k; }); await g.wait(0.16); await g.over(0.08, (k) => { T.turn = dir * (0.42 - 1.0 * k); });
      snd('thud'); snd('bounce', { rate: 0.75 }); says(A, 'm-gasp'); S.flash.kick(3); feel(A, 'wow'); A.z = -0.5; const out = dir < 0 ? L - 0.55 : R + 0.55, inn = dir < 0 ? R + 0.55 : L - 0.55; S.tufts(A.x, A.y + 0.2, 6, [0.95, 0.88, 0.8], false, 2);
      await g.over(0.36, (k) => { A.x = mix(x0, out, k); A.y = y0 + 0.75 * k - 0.2 * k * k; A.roll = -dir * TAU * 1.1 * k; }); back(); await g.wait(0.55); snd('surge', { gain: 0.5, rate: 1.5 });
      await g.over(0.62, (k) => { A.x = mix(inn, x0, k); A.y = y0 + 0.62 * (1 - k) + 0.42 * arch(k); A.roll = -dir * TAU * 1.6 * (1 - k); }); A.roll = 0; A.x = x0; A.y = y0; A.z = null; snd('thud'); snd('stretch', { rate: 1.4, gain: 0.7 }); A.flat.jump(0.32); A.flat.to = 1; S.steam(A.x, y0 + 0.03, 5, { size: 0.18, spread: 0.2, rise: 0.16, tint: [0.6, 0.58, 0.6] }); feel(A, 'front'); dizzy(A, 1.3); await g.wait(1.0); says(A, 'm-again');
    },
    /** 쓰다듬다가 간질인다. 뒤집어지게 웃는다 */
    async tickle(T, A, g, back) {
      const [x, y] = head(A); await g.fly(T, x + 0.05, y - 0.02, { size: 0.56 }); feel(A, 'joy'); snd('purr', { gain: 0.8 }); for (let i = 0; i < 3; i += 1) { A.flat.kick(-3.4); T.kick(-3); snd('seat', { rate: 1.2, gain: 0.5 }); await g.over(0.24, (k) => { T.x.jump(x + 0.05 - 0.05 * arch(k)); }); }
      await g.fly(T, A.x + 0.12, A.y + 0.10, { size: 0.50, h: 0.08, s: 0.24 }); feel(A, 'wow'); await g.over(1.25, (k) => { T.x.jump(A.x + 0.12 + 0.05 * Math.sin(k * TAU * 7)); T.turn = 0.16 * Math.sin(k * TAU * 7); A.roll = 0.13 * Math.sin(k * TAU * 5) + 0.9 * Math.max(0, k - 0.55) * (A === M ? 1 : -1); A.y = A.y0 + 0.04 * Math.abs(Math.sin(k * TAU * 5)); if (k > 0.1 && A.mood !== 'joy') feel(A, 'joy'); }); T.turn = 0; for (let i = 0; i < 3; i += 1) { if (A === M) sound.say('m-haha', { from: 'say', rate: 1 + i * 0.05 }); A.q.kick(-5); await g.wait(0.30); } back(); const r = A.roll; await g.over(0.22, (k) => { A.roll = r * (1 - k); A.y = A.y0; }); A.q.kick(-6);
    },
    /** 위에서 떨어져 납작하게 누른다. 종이처럼 눌린 채 눈만 끔벅이다 뽁 펴진다 */
    async crush(T, A, g, back) {
      const z = T.size.x, size = Math.min(z, 0.86); feel(A, 'look'); snd('surge', { gain: 0.35, rate: 1.4 }); await g.fly(T, A.x, 1.30, { h: 0.25, s: 0.46, size }); feel(A, 'up'); T.z = -0.35; await g.wait(0.24); await g.over(0.17, (k) => { T.y.jump(mix(1.30, ground(A) + 0.05, k * k)); if (T.y.x < A.y + 0.42) A.flat.jump(clamp((T.y.x - A.y) / 0.58, 0.13, 1)); });
      A.flat.jump(0.13); A.flat.to = 0.13; snd('thud'); snd('thud', { rate: 0.7, late: 0.03 }); T.kick(-9); S.flash.kick(2.5); S.bag.q.kick(8); for (const o of S.people) if (o !== A && !o.hidden) o.jump(0.05); S.steam(A.x, ground(A) + 0.04, 7, { size: 0.20, spread: 0.26, rise: 0.16, tint: [0.6, 0.58, 0.6] }); await g.wait(0.60); snd('pop', { rate: 0.8, gain: 0.6 }); back(); await g.wait(0.45);
      feel(A, 'front'); snd('tick'); await g.wait(0.45); A.pose = A.set === 'mongle' ? 'frontblink' : A.pose; await g.wait(0.18); snd('stretch', { rate: 1.5 }); A.flat.to = 1; A.flat.kick(9); snd('pop'); S.tufts(A.x, A.y + 0.2, 5, [0.95, 0.88, 0.8], false, 1.6); feel(A, 'wow'); A.jump(0.14, 1, 0.36); says(A, 'm-phew'); await g.wait(0.5);
    },
    /** 머리 위에서 통, 통, 통. 마지막은 박치기로 돌려보낸다 */
    async bounce(T, A, g, back) {
      feel(A, 'look'); const hit = async (h, s, rate) => { const [x, y] = head(A); await g.fly(T, x, y - 0.03, { h, s, size: 0.66, spin: -1 }); A.flat.kick(-7); A.q.kick(-6); snd('bounce', { rate }); snd('seat', { rate: 0.8, gain: 0.6 }); };
      await hit(0.40, 0.42, 0.9); feel(A, 'front'); await hit(0.44, 0.50, 1.02); await hit(0.52, 0.56, 1.14); feel(A, 'up'); T.toss(head(A)[0], head(A)[1] + 0.02, { h: 0.62, s: 0.66, size: 0.66, spin: -1, z: -0.35 }); await g.wait(0.34); A.jump(0.24, 1, 0.44); await g.wait(0.18); snd('bounce', { rate: 0.8 }); says(A, 'm-ball'); feel(A, 'joy'); back(); await g.wait(0.4);
    },
    /** 꼭 껴안으니 비누처럼 쏙 빠져 하늘로 솟았다가 곰 머리 위로 떨어진다 */
    async hug(T, A, g, back) {
      const side = A === M ? 1 : -1; S.need('bear_hug'); T.z = A.y0 + 0.03; await g.live(T.move(K.inX(T, A.x + side * 0.05), A.y0 + 0.02, { h: 0.06, s: 0.22 })); feel(A, 'front'); snd('bear', { rate: 1.1 }); K.arms(T, 1); await g.wait(0.16); K.arms(T, 2); await g.wait(0.08); K.arms(T, 3); A.fat.to = 0.60; A.flat.to = 1.30; snd('stretch', { rate: 0.9 }); await g.wait(0.55); T.kick(-5); A.shake = 0.4; await g.wait(0.40); K.arms(T, 2);
      A.fat.to = 1; A.flat.to = 1; snd('pop', { rate: 1.3 }); snd('surge', { gain: 0.5, rate: 1.6 }); feel(A, 'wow'); says(A, 'm-gasp'); const [x0, y0] = [A.x, A.y0], q = T.spot(...(WORDS[T.word]?.seat ?? [STAGE, 0.8])); A.z = T.depth() - 0.01; await g.over(0.62, (k) => { A.x = mix(x0, q[0], k); A.y = mix(y0, q[1], k) + 1.05 * arch(k); A.roll = TAU * 2 * k; }); A.roll = 0; A.y0 = A.y = q[1]; snd('bounce'); K.arms(T, 0); T.kick(-12); A.q.kick(-9); await g.wait(0.45); snd('bear', { rate: 1.3 }); feel(A, 'joy'); says(A, 'm-haha'); T.kick(-4); await g.wait(0.6);
      await g.over(0.30, (k) => { A.x = mix(q[0], x0, k); A.y = mix(q[1], y0, k * k) + 0.12 * arch(k); }); A.y0 = A.y = y0; A.z = null; A.q.kick(-8); snd('step'); back(); await g.wait(0.2);
    },
    /** 말이 옆을 스치고 지나가니 팽이처럼 돈다 */
    async gallop(T, A, g, back) {
      const [L] = edge(), dir = A === M ? -1 : 1, far = dir < 0 ? L - 0.7 : edge()[1] + 0.7; snd('neigh'); T.face = dir < 0 ? 1 : -1; await g.live(T.hop(0.10, 0.26)); snd('gallop'); T.z = A.y0 - 0.03; const x0 = T.x.x, y0 = T.y.x; let hit = false;
      const spin = () => { hit = true; snd('brush', { rate: 1.4 }); feel(A, 'wow'); let n = 0; g.over(1.0, (k) => { const m = Math.floor(9 * Math.sqrt(k)); if (m !== n) { n = m; A.face *= -1; } A.y = A.y0 + 0.10 * arch(k); }).then(() => { A.face = 1; A.y = A.y0; feel(A, 'front'); dizzy(A, 1.2); }); };
      await g.over(0.62, (k) => { T.x.jump(mix(x0, far, k)); T.y.jump(mix(y0, A.y0, Math.min(1, k * 2))); T.lift = 0.06 * Math.abs(Math.sin(k * TAU * 2)); if (!hit && (dir < 0 ? T.x.x < A.x + 0.15 : T.x.x > A.x - 0.15)) spin(); }); T.lift = 0; await g.wait(0.75); T.face = 1; T.x.jump(dir < 0 ? edge()[1] + 0.6 : L - 0.6); T.face = dir < 0 ? 1 : -1; snd('gallop', { gain: 0.8 }); back(); await g.wait(0.7); says(A, 'm-haha');
    },
    /** 소가 핥으니 털이 위로 쭉 선다 */
    async lick(T, A, g, back) {
      T.z = A.y0 - 0.02; await g.live(T.move(A.x + (A === M ? 0.30 : -0.42), A.y0 - 0.02, { h: 0.05, s: 0.24 })); T.jaw = WORDS.소.jaw; T.mouth = 4; feel(A, 'front'); await g.wait(0.25); snd('gulp', { rate: 0.62 }); snd('brush', { rate: 0.8 }); T.kick(5); await g.over(0.34, (k) => { A.flat.jump(mix(1, 1.42, k)); A.fat.jump(mix(1, 0.74, k)); }); A.flat.to = 1.42; A.fat.to = 0.74; A.tint = [0.84, 0.90, 1.06]; T.mouth = null; S.drops(A.x, A.y + 0.7, 5, { up: 0.5, wide: 0.5, tint: AQUA, size: 0.7 }); feel(A, 'wow'); await g.wait(0.85); snd('moo', { rate: 1.15 }); await g.wait(0.45); snd('pop'); A.flat.to = A.fat.to = 1; A.tint = null; A.q.kick(-8); back(); says(A, 'm-haha'); feel(A, 'joy'); await g.wait(0.3);
    },
    /** 갓이 너무 커서 몸을 다 덮는다. 더듬더듬 걷다가 위로 밀어 올린다 */
    async hat(T, A, g, back) {
      await g.fly(T, A.x, A.y + 0.12, { size: 1.05, h: 0.5, s: 0.52 }); T.hidden = true; const d = { kind: 'hat', prank: true, keep: true, set: 'gat', at: [0.02, 0.06], pivot: [STAGE, 0.02], s: 1.05 }; A.put(d); const h = A.deco.at(-1); snd('seat', { rate: 0.7 }); A.flat.to = 0.72; feel(A, 'front'); await g.wait(0.45); for (const dx of [0.09, -0.12, 0.05]) { A.jump(0.02, 1, 0.24, dx); h.turn = dx * 1.2; snd('step'); await g.wait(0.30); } snd('stretch', { rate: 1.4 }); snd('pop', { late: 0.12 }); A.flat.to = 1; A.flat.kick(5); await g.over(0.2, (k) => { h.s = mix(1.05, 0.62, k); h.at = [0.02, mix(0.06, 0.50, k)]; h.turn = -0.12 * k; }); feel(A, 'joy'); says(A, 'm-haha'); back(true); linger(A, 'hat', 7); await g.wait(0.4);
    },
    async dress(T, A, g, back) { const p = A === M ? [0.0, 0.27] : [0.03, 0.235]; await g.fly(T, A.x, A.y + 0.05, { size: 0.62 }); T.hidden = true; A.put({ kind: 'dress', prank: true, keep: true, set: 'ot', i: 1, at: p, pivot: [STAGE, 0.64], s: 0.62 }); snd('brush'); A.q.kick(-7); feel(A, 'front'); await g.wait(0.4); for (let i = 0; i < 4; i += 1) { A.face *= -1; A.jump(0.05, 1, 0.22); snd('step', { rate: 1.2 }); await g.wait(0.25); } A.face = 1; feel(A, 'joy'); S.sparks(A.x, A.y + 0.4, 10, { up: 0.6, wide: 0.6, col: [6, 4.2, 1.2], r: 0.008 }); snd('shimmer', { gain: 0.7 }); back(true); linger(A, 'dress', 7); await g.wait(0.4); },
    /** 온몸이 물감투성이가 된다 */
    async paint(T, A, g, back) {
      feel(A, 'look'); const c = COATS[hue = (hue + 1) % COATS.length]; await g.fly(T, A.x - 0.10, A.y + 0.14, { size: 0.52 }); for (let i = 0; i < 3; i += 1) { snd('brush', { rate: 1 + i * 0.15 }); A.paint = [...c, A.paint?.[3] ?? 0]; const was = A.paint[3]; await g.over(0.26, (k) => { T.x.jump(A.x + (i % 2 ? 0.10 - 0.20 * k : -0.10 + 0.20 * k)); T.turn = (i % 2 ? -0.4 : 0.4) * (1 - 2 * k); A.paint = [...c, mix(was, 0.31 * (i + 1), k)]; }); S.tufts(A.x, A.y + 0.3, 4, c, false, 1.4); A.roll = i % 2 ? 0.08 : -0.08; } A.roll = 0; T.turn = 0; back();
      feel(A, 'front'); await g.wait(0.55); feel(A, 'wow'); says(A, 'm-huh'); A.jump(0.08, 1, 0.3); await g.wait(1.0); await shakeOff(g, A, c, 0.7); await coat(g, A, c, 0, 0.2); feel(A, 'joy');
    },
    /** 북 위에 올라선 채 치니 점점 높이 튄다 */
    async drum(T, A, g, back) {
      const x0 = A.x, y0 = A.y0, size = 0.60, top = 0.66 * size; T.z = y0 + 0.02; await g.live(T.toss(A.x, y0, { h: 0.12, s: 0.34, size })); A.y0 = A.y = y0 + top; A.z = T.depth() - 0.01; feel(A, 'wow'); for (let i = 0; i < 4; i += 1) { K.hit(T, 1 - i * 0.06); T.kick(-9); A.flat.kick(-5); A.jump(0.10 + 0.16 * i, 1, 0.30 + 0.09 * i); snd('bounce', { rate: 0.9 + i * 0.12, gain: 0.7 }); if (i === 1) feel(A, 'joy'); await g.wait(0.31 + 0.09 * i); }
      says(A, 'm-again'); K.hit(T, 0.7); await g.over(0.42, (k) => { A.x = x0; A.y = mix(y0 + top, y0, k) + 0.5 * arch(k); A.roll = TAU * k; if (k > 0.35 && T.path === null && T.z !== null) { T.z = null; back(); } }); A.roll = 0; A.y0 = A.y = y0; A.z = null; A.q.kick(-8); snd('step'); await g.wait(0.2);
    },
    /** 부자가 된다: 돈이 비처럼 쏟아진다 */
    async rich(T, A, g, back) { feel(A, 'up'); await g.fly(T, A.x, 1.15, { h: 0.2, s: 0.42, size: 0.5 }); T.turn = 0; for (let i = 0; i < 9; i += 1) { S.props(A.x + (i % 3 - 1) * 0.16, 1.15, ['i_don'], { size: 0.15, up: 0.2, wide: 0.35, floor: A.y0 - 0.03 }); snd('coin', { rate: 1 + (i % 4) * 0.12, gain: 0.55 }); if (i % 2) A.q.kick(-3); if (i === 2) { feel(A, 'wow'); says(A, 'm-wow'); } await g.wait(0.11); } back(); feel(A, 'joy'); A.jump(0.12, 2); await g.wait(0.7); },
    /** 머리 위에서 병아리가 깨어나 눌러앉는다 */
    async chick(T, A, g, back) { const [x, y] = head(A); await g.fly(T, x, y - 0.05, { size: 0.40, h: 0.4 }); T.hidden = true; A.put({ kind: 'chick', prank: true, keep: true, set: 'al', i: 0, at: [0.02, 0.50], pivot: [STAGE, 0.03], s: 0.40 }); const d = A.deco.at(-1); snd('seat'); A.q.kick(-6); feel(A, 'up'); await g.wait(0.45); d.i = 1; snd('crunch'); A.q.kick(-3); await g.wait(0.45); d.i = 2; snd('pop'); snd('chick', { late: 0.1 }); feel(A, 'wow'); says(A, 'm-huh'); await g.wait(0.6); for (let i = 0; i < 3; i += 1) { d.turn = i % 2 ? -0.10 : 0.10; snd('chick', { rate: 1 + i * 0.08 }); A.jump(0.04, 1, 0.24); await g.wait(0.27); } d.turn = 0; feel(A, 'joy'); back(true); linger(A, 'chick', 7); },
    /** 솜을 자꾸 넣으니 풍선처럼 떠오르고, 바람이 빠지며 이리저리 날아다닌다 */
    async balloon(T, A, g, back) {
      const x0 = A.x, y0 = A.y0, [L, R] = edge(); await g.fly(T, A.x - 0.08, A.y + 0.10, { size: 0.45 }); T.hidden = true; back(true); for (let i = 0; i < 4; i += 1) { snd('stretch', { rate: 0.9 + i * 0.16 }); A.fat.to = 1.16 + i * 0.15; A.flat.to = 1.06 + i * 0.08; A.fat.kick(3); if (i === 1) feel(A, 'wow'); await g.wait(0.24); } feel(A, 'up'); A.z = -0.4; await g.over(1.15, (k) => { A.y = y0 + 0.62 * k * k * (3 - 2 * k); A.roll = 0.10 * Math.sin(k * TAU * 1.2); }); feel(A, 'front'); snd('tick'); await g.wait(0.40);
      feel(A, 'wow'); says(A, 'm-gasp'); let n = 0; await g.over(1.25, (k) => { const m = Math.floor(k * 12); if (m > n) { n = m; snd('stretch', { rate: 2.2 - k * 1.1, gain: 0.55 }); S.tufts(A.x, A.y + 0.15, 2, WHITE, false, 1.2); } A.x = mix(x0, clamp(x0 + 0.62 * Math.sin(k * TAU * 1.6), L + 0.2, R - 0.2), arch(k)); A.y = y0 + 0.62 * (1 - k * k) + 0.42 * Math.sin(k * TAU * 1.9) * (1 - k); A.y = Math.max(y0, A.y); A.roll = k * TAU * 3; A.fat.jump(mix(1.6, 0.9, k)); A.flat.jump(mix(1.3, 0.9, k)); }); A.roll = 0; A.x = x0; A.y = y0; A.z = null; A.fat.to = 1; A.flat.to = 1; snd('plop'); A.flat.kick(-6); feel(A, 'front'); dizzy(A, 1.0); await g.wait(0.7); says(A, 'm-again');
    },
    /** 달나라처럼 천천히 떠올랐다 내려온다 */
    async float(T, A, g, back) { S.dark.to = 0.8; S.stars.to = 1; snd('shimmer'); T.toss(A.x + 0.05, 0.95, { h: 0.1, s: 0.9, size: 0.62, z: 0.3 }); feel(A, 'up'); const y0 = A.y0; await g.wait(0.3); await g.over(2.1, (k) => { A.y = y0 + 0.62 * arch(k); A.roll = 0.35 * Math.sin(k * TAU); }); A.roll = 0; A.y = y0; A.q.kick(-3); snd('step'); S.dark.to = 0; S.stars.to = 0; back(); feel(A, 'joy'); await g.wait(0.2); },
    async bloom(T, A, g, back) { feel(A, 'up'); K.petals([A.x, A.y + 0.6], 8); back(); for (const [i, at] of [[-0.05, 0.55], [0.09, 0.56], [0.02, 0.60]].entries()) { A.put({ kind: `fl${i}`, prank: true, keep: true, set: 'flower', i, at, pivot: [0, 0], s: 0.62 }); snd('pop', { rate: 1 + i * 0.12 }); A.q.kick(-4); linger(A, `fl${i}`, 7 + i * 0.2); await g.wait(0.22); } feel(A, 'joy'); A.jump(0.08, 2); await g.wait(0.4); },
    /** 앞에 받쳐 들고 위에서부터 세 입에 먹는다. 먹을 때마다 뚱뚱해지고, 셋째에는 트림을 하고 홀쭉해진다 */
    async feed(T, A, g, back) {
      if (T.word === '밥') S.need('bowl'); feel(A, 'joy'); await g.live(K.serve(T, [A.x + 0.03, A.y + 0.30], { size: 0.60 * (WORDS[T.word].size ?? 1), z: -0.35 })); feel(A, 'front'); const y0 = T.y.x;
      for (let k = 0; k < 3; k += 1) { T.y.to = y0 + 0.05; await g.wait(0.13); K.bite(T, k); T.kick(-5); T.y.to = y0; A.q.kick(-7); A.fat.kick(2); await g.wait(0.22); } if (K.dish(T)) { feel(A, 'joy'); snd('dish'); T.kick(-8); await g.wait(0.42); } T.hidden = true; back(true); snd('gulp', { rate: 0.85 }); A.meals = (A.meals ?? 0) + 1; A.ate = clock.t; puffUp(A, 0.24); A.q.kick(-8); feel(A, 'joy'); await g.wait(0.35); snd('thud', { gain: 0.5 }); A.jump(0.04, 2, 0.30); feel(A, 'front'); await g.wait(0.55);
      if (A.meals >= 3) { A.meals = 0; A.shake = 0.5; await g.wait(0.45); feel(A, 'wow'); snd('bubble', { rate: 0.55 }); snd('bear', { rate: 0.6, gain: 0.8 }); S.steam(A.x + 0.15, A.y + 0.40, 6, { size: 0.26, spread: 0.05, rise: 0.4 }); A.fat.to = 1; A.fat.kick(-8); A.jump(0.16, 1, 0.4); await g.wait(0.5); says(A, 'm-haha'); feel(A, 'joy'); } else { const fat = A.fat.to; clock.wait(9).then(() => { if (A.fat.to === fat) { A.fat.to = 1; A.meals = 0; } }); }
    },
    async mud(T, A, g, back) { const x0 = A.x, y0 = A.y0; T.z = 0.05; await g.live(T.toss(A.x, y0 - 0.02, { h: 0.12, s: 0.36, size: 0.62 })); feel(A, 'front'); A.z = T.depth() - 0.01; A.jump(0.20, 1, 0.38); await g.wait(0.38); snd('splash', { rate: 0.7 }); snd('plop', { rate: 0.7 }); S.drops(A.x, A.y + 0.05, 16, { up: 1.0, wide: 1.1, tint: MUD }); A.flat.jump(0.62); A.flat.to = 0.80; A.paint = [...MUD, 0.88]; await g.wait(0.75); feel(A, 'cower'); await g.wait(0.35); back(); A.flat.to = 1; A.z = null; await shakeOff(g, A, MUD); await coat(g, A, MUD, 0, 0.15); feel(A, 'joy'); says(A, 'm-haha'); A.x = x0; },
    /** 밤송이 위에 털썩 앉았다가 하늘까지 뛴다 */
    async prick(T, A, g, back) { feel(A, 'look'); T.z = A.y0 + 0.02; await g.live(T.toss(A.x, A.y0, { h: 0.10, s: 0.34, size: 0.42 })); feel(A, 'front'); A.jump(0.07, 1, 0.30); await g.wait(0.30); A.flat.jump(0.78); A.flat.to = 0.92; snd('seat'); await g.wait(0.50); A.flat.to = 1; snd('gasp'); says(A, 'm-gasp'); feel(A, 'wow'); const y0 = A.y0; A.z = -0.4; snd('surge', { rate: 1.7, gain: 0.5 }); await g.over(0.95, (k) => { A.y = y0 + 1.25 * arch(k); A.shake = 0.1; if (k > 0.3 && T.z !== null) { T.z = null; back(); } }); A.y = y0; A.z = null; snd('thud'); A.flat.jump(0.45); A.flat.to = 1; await g.wait(0.35); A.shake = 0.6; A.jump(0.05, 3, 0.18); await g.wait(0.6); },
    /** 무로 머리를 콩, 콩, 쾅. 머리가 어깨 속으로 들어간다 */
    async bonk(T, A, g, back) { const s = 0.52; await g.fly(T, A.x + 0.30, A.y + 0.30, { size: s }); T.mid = [STAGE, 0.05]; feel(A, 'look'); for (let i = 0; i < 3; i += 1) { const big = i === 2; await g.over(big ? 0.34 : 0.16, (k) => { T.turn = -(big ? 0.7 : 0.4) * k; }); if (big) { feel(A, 'front'); await g.wait(0.2); } await g.over(0.07, (k) => { T.turn = mix(-(big ? 0.7 : 0.4), 1.35, k); }); snd(big ? 'thud' : 'seat', { rate: big ? 1.1 : 0.9 }); if (big) { snd('plank', { rate: 1.5 }); snd('thud', { rate: 0.55, gain: 0.7, late: 0.01 }); snd('bounce', { rate: 0.7, gain: 0.35, late: 0.16 }); } A.flat.to = 1 - 0.14 * (i + 1) - (big ? 0.14 : 0); A.flat.kick(big ? -9 : -4); A.q.kick(-5); S.tufts(A.x, A.y + 0.5, 2 + i * 2, [0.95, 0.88, 0.8], false, 1.2); await g.wait(0.14); } T.turn = 0; back(); dizzy(A, 1.2); feel(A, 'cower'); await g.wait(0.8); snd('pop'); A.flat.to = 1; A.flat.kick(8); feel(A, 'wow'); says(A, 'm-huh'); await g.wait(0.3); },
    /** 꿀꺽 삼켰다가 퉤 뱉는다. 방은 이불에 재워 놓고 내쫓는다 */
    async swallow(T, A, g, back) {
      const x0 = A.x, y0 = A.y0, at = WORDS[T.word].inn ?? [STAGE, 0.05, 0.4], bed = T.word === '방', small = bed ? 0.36 : 0.12, dx = A === M ? 0.68 : -0.50; await g.live(T.toss(clamp(A.x + dx, edge()[0] + 0.45, edge()[1] - 0.45), y0 - 0.02, { h: 0.12, s: 0.36, size: 0.74 })); feel(A, 'look'); A.z = T.depth() - 0.01; const q = T.spot(at[0], at[1]); snd('surge', { rate: 0.8, gain: 0.7 }); A.shake = 0.4; await g.wait(0.35); feel(A, 'wow'); says(A, 'm-gasp'); await g.over(0.34, (k) => { A.x = mix(x0, q[0], k * k); A.y = mix(y0, q[1], k); A.size = mix(1, small, k); A.roll = -TAU * k; }); A.roll = 0; T.kick(-9); snd('gulp', { rate: 0.7 }); T.fat.kick(8);
      if (bed) { snd('brush'); A.jump(0.04, 1, 0.2); if (A === M) A.feel('cowershut'); else feel(A, 'joy'); await g.wait(0.45); snd('purr', { gain: 0.7 }); T.glow = 0.75; await g.wait(0.75); T.glow = 1; feel(A, 'wow'); } else { A.hidden = true; await g.wait(0.55); }
      for (let i = bed ? 1 : 0; i < 2; i += 1) { T.kick(-5); T.shake = 0.2; snd('bubble', { rate: 0.7, gain: 0.7 }); await g.wait(0.30); } T.kick(11); snd('pop', { rate: 0.7 }); snd('stretch', { rate: 1.6 }); A.hidden = false; A.z = -0.4; S.steam(q[0], q[1] + 0.1, 5, { size: 0.22, spread: 0.1 }); await g.over(0.55, (k) => { A.x = mix(q[0], x0, k); A.y = mix(q[1], y0, k) + 0.62 * arch(k); A.size = mix(small, 1, Math.min(1, k * 1.6)); A.roll = TAU * 2 * (1 - k); }); A.roll = 0; A.size = 1; A.x = x0; A.y = y0; A.z = null; A.flat.jump(0.5); A.flat.to = 1; snd('thud', { gain: 0.7 }); back(); feel(A, 'front'); dizzy(A, 0.9); await g.wait(0.7); says(A, 'm-again');
    },
  };

  /** 물건 T가 친구 A에게 장난을 건다. done은 물건을 제자리로 돌려보내는 일(다시 돋아야 하면 true를 넘긴다) */
  G.play = async (T, A, done = () => {}) => { const kind = PRANK[T.word]; if (!kind) return false; G.stop(); const g = ctx(); let sent = false; const back = (regrow = false) => { if (sent) return; sent = true; done(T, regrow); }; G.last = { word: T.word, kind, who: A.set }; G.on = A; T.path?.done?.(false); T.path = null; T.unseat(); A.y0 = ground(A); A.stand(home(A)); A.fat.to = Math.max(1, A.fat.to); await GAG[kind](T, A, g, back); back(); await g.live(clock.until(() => !T.hidden || !T.word)); if (!g.alive()) return false; G.on = null; A.roll = 0; A.z = null; A.y0 = ground(A); if (!A.hop && Math.abs(A.x - home(A)) > 0.03) A.walk(home(A), 0.05); return true; };      // 장난하는 사이에 창 크기가 바뀌었으면 새 자리로 걸어간다
  /** 하던 장난을 끊고 몸을 추스른다 */
  G.stop = () => { G.run += 1; if (!G.on) return; const A = G.on; G.on = null; S.snow = 0; tidy(A); };
  Object.defineProperty(G, 'busy', { get: () => Boolean(G.on) });
  G.kinds = GAG;
  return G;
}
