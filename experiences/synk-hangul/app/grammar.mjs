// 두 주 뒤의 힘(조사)과 4급의 힘(꼬리). 빨랫줄에 걸린 문장 한 줄이 곧 눈앞의 일이다: 조각을 바꿔 걸면 그 말대로 다시 벌어진다.
import { STAGE } from './layout.mjs';
import { WORDS } from './words.mjs';
import { createBoard } from './board.mjs';
import { NOUNS, VERBS, EXTRA, TAILS, SAID, sentence, means } from './cast.mjs';
import { closed } from './hangul.mjs';
import { clamp, mix, smooth, TAU } from './motion.mjs';

const ease = (k) => k * k * (3 - 2 * k), arch = (k) => Math.sin(Math.PI * clamp(k));
/** 문장의 주인공 여섯. 어떤 말이든 먹고 업을 수 있어야 하니 무와 달과 감에도 입 자리를 둔다. jaw [가로, 세로, 크기, 활짝 벌릴 때의 곱, 옆을 보는 턱인가], back 등 [가로, 세로, 앞에 보이는가], foot 발밑이 바닥에서 뜬 높이 */
const INFO = {
  곰: { ...WORDS.곰, jaw: [0.224, 0.535, 1.0, 1.45], back: [0.224, 0.60, false], foot: 0 },
  물고기: { ...EXTRA.물고기, mid: [0.26, 0.36], jaw: [-0.02, 0.33, 1.0, 2.25, true], back: [0.27, 0.565, true], foot: 0.06 },
  무: { ...WORDS.무, jaw: [0.20, 0.33, 0.84, 1.45], back: [0.20, 0.60, true], foot: 0 },
  달: { ...WORDS.달, mid: [0.18, 0.62], jaw: [0.060, 0.66, 0.60, 1.7], back: [0.27, 0.42, true], foot: 0.29 },
  소: { ...WORDS.소, mid: [0.26, 0.36], jaw: [0.03, 0.325, 0.78, 1.6], back: [0.40, 0.545, true], foot: 0.02 },
  감: { ...WORDS.감, jaw: [0.22, 0.20, 0.95, 1.45], back: [0.215, 0.405, true], foot: 0.02 },
};
export const CAST = Object.keys(INFO);

/** 두 장면이 함께 쓰는 틀: 손, 시간표, 자리 */
function frame({ clock, stage, sound, captions, art, most, B }) {
  const G = { B, on: {}, off: true, said: new Set(), idle: 0, ready: false }; let turn = 0, times = 0;
  G.next = () => { turn += 1; const me = turn; return (p) => new Promise((ok) => { Promise.resolve(p).then((v) => { if (me === turn) ok(v); }); }); };
  G.cut = () => { turn += 1; B.let(); };      // 떠난다: 하던 일을 끊고 쥔 조각을 놓는다
  /** 들어온다. 그림을 받는 사이 떠났거나 다시 들어왔으면 거짓이고, 자리가 다 잡힐 때까지는 손을 받지 않는다 */
  G.come = async (...sets) => { const mine = times += 1; G.off = false; G.ready = false; G.log = []; await need(...sets); return !G.off && mine === times; };
  G.down = (x, y, touch) => { if (G.off || !G.ready) return false; G.idle = 0; return B.down(x, y, touch) || Boolean(G.press?.(x, y, touch)); };
  G.move = (x, y) => B.move(x, y); G.up = () => { G.idle = 0; if (G.off) return; if (B.held) B.up(); else G.lift?.(); }; G.find = (x, y, pad) => B.hit(x, y, false) ?? G.over?.(x, y, pad); G.touch = () => { G.idle = 0; }; G.change = () => {};
  G.drawTable = (gl, view) => B.draw(gl, view, stage);
  B.on.pick = () => { sound.play('pick'); sound.play('peg', { late: 0.02 }); };
  B.on.drop = (t, ok) => { sound.play(ok ? 'seat' : 'peg', { gain: ok ? 1 : 0.6 }); if (ok) sound.play('peg', { late: 0.06 }); };
  const need = async (...sets) => { for (const s of sets) { const p = art.where(s); if (p) await art.sheet(p).catch(() => {}); } }; G.need = need;
  return G;
}

/** 두 주 뒤: 「곰이 물고기를 먹어요」. 조사를 맞바꾸면 물고기가 곰을 삼킨다 */
export function createParticle({ clock, stage, sound, captions, art, acts }) {
  const { M, bag, I } = stage, { K, ACT } = acts, B = createBoard({ art, most: 1.72 }), G = frame({ clock, stage, sound, captions, art, B });
  const noun = (w) => B.tile({ set: NOUNS[w], kind: 'n', word: w }), verb = (w) => B.tile({ set: w === '먹어요' ? 'v_eat' : 'v_carry', kind: 'v', word: w }), part = (role) => B.tile({ set: 'p_i', kind: 'p', role, word: '이', glue: true });
  let things = [], homes = [[0.15, 0, 0.90], [0.68, -0.13, 0.72]], busy = false, knock = 0, taught = 0, pressed = null;
  B.row = [noun('곰'), part('s'), noun('물고기'), part('o'), verb('먹어요')]; B.racks = [[noun('소'), noun('무'), noun('달'), noun('감'), verb('업어요')]];
  /** 앞말에 받침이 있는지에 맞춰 이·가, 을·를이 저절로 바뀐다 */
  B.on.fit = () => { B.row.forEach((t, i) => { if (t.kind !== 'p') return; const c = closed(B.row[i - 1].word), [set, word] = t.role === 's' ? (c ? ['p_i', '이'] : ['p_ga', '가']) : c ? ['p_eul', '을'] : ['p_reul', '를']; if (t.set !== set) { t.set = set; t.word = word; t.q.kick(7); } }); };
  B.on.fit();
  const read = () => { const [x, p, y, , v] = B.row, flip = p.role === 'o', doer = flip ? y.word : x.word, done = flip ? x.word : y.word; return { x: x.word, y: y.word, verb: v.word, flip, doer, done, text: sentence(x.word, y.word, v.word, flip) }; };
  G.read = read; Object.defineProperties(G, { things: { get: () => things }, busy: { get: () => busy } });

  // ── 물건 ──
  function make(w, slot) { const T = stage.createThing(); T.word = w; T.info = INFO[w]; T.slot = slot; T.home = [...homes[slot]]; stage.things.push(T); T.hidden = true; T.mid = INFO[w].mid ?? [STAGE, 0.42]; return T; }
  const dress = (T) => { T.show(T.info.set, 0); T.mid = T.info.mid ?? [STAGE, 0.42]; };
  const lose = (T) => { T.clear(); T.hidden = true; T.word = null; stage.things = stage.things.filter((o) => o !== T); things = things.filter((o) => o !== T); };
  /** 화면 밖으로 나가지 않게 자리를 맞춘다 */
  const fit = (T) => { const [x, y, s] = homes[T.slot], z = T.size.to; T.home = [x, y, s]; T.size.to = K.base(T); T.home[0] = K.inX(T, x); T.size.to = z; };
  const back = (T, o = {}) => { T.z = null; T.jaw = T.mouth = null; T.turn = 0; T.string = false; T.face = 1; T.grow.to = 1; T.size.hz = 3; fit(T); const far = Math.hypot(T.home[0] - T.x.x, T.home[1] - T.y.x - T.lift); if (far < 0.03 && !T.on) { T.size.to = K.base(T); return Promise.resolve(true); } return T.toss(T.home[0], T.home[1], { h: 0.14 + far * 0.24, s: 0.30 + far * 0.12, size: K.base(T), ...o }).then((ok) => { if (ok) { T.kick(-6); sound.play('step'); } return ok; }); };
  async function pull(w, slot, live) { const T = make(w, slot); things.push(T); await G.need(INFO[w].set, 'mouth', 'jaw'); if (!stage.things.includes(T)) return T; fit(T); T.x.jump(bag.x + 0.01); T.y.jump(bag.y + 0.18); T.size.jump(0.08); dress(T); bag.q.kick(7); M.jump(0.06); sound.play('pop'); await live(T.toss(T.home[0], T.home[1], { h: 0.50, s: 0.52, size: K.base(T), z: T.home[1] - 0.05 })); T.kick(-7); sound.play(INFO[w].round ? 'bounce' : 'step'); return T; }
  function stash(T) { things = things.filter((o) => o !== T); T.jaw = T.mouth = null; T.string = false; T.face = 1; T.size.to = K.base(T); T.kick(-7); stage.pack(T, T.info.round ? 1 : 0).then(() => lose(T)); }

  // ── 먹고, 뱉고, 업는다 ──
  /** 입이 몸보다 크게 벌어지고, 상대가 빨려 들어가고, 배가 부른다 */
  ACT.gobble = async (A, P) => {
    const [jx, jy, js, wide, side] = A.info.jaw, z = K.base(A), dir = P.x.x >= A.x.x ? 1 : -1; K.face(A, P.x.x); P.shake = 0.9; P.lean.to = 0.10 * dir; M.feel('look');
    const area = (T) => { const f = T.frame(); return f ? (f[5] - f[4]) * (Math.min(f[7], 1.05) - f[6]) * K.base(T) ** 2 : 0.4; }, meal = clamp(area(P) / area(A), 0.1, 1.6), big = 1.07 + 0.22 * meal;
    A.jaw = [jx, jy, js, side]; A.mouth = 0; await K.go(A, P, -0.02); A.mouth = 1; A.kick(5); await K.wait(0.07); K.snd('stretch', { rate: 1.35, gain: 0.9 }); A.size.hz = 7; A.size.to = z * 1.10; A.x.to = K.inX(A, A.x.x); M.feel('wow');
    await K.over(0.24, (k) => { A.mouth = 1 + Math.round(4 * k); A.jaw = [jx + (side ? 0.03 * k : 0), jy - (side ? 0 : 0.03 * k), js * mix(1, wide, ease(k)), side]; }); await K.wait(0.10); K.snd('surge', { rate: 1.6, gain: 0.45 }); P.lean.to = 0; const at = () => K.lip(A, -0.03);
    P.mid = P.info.mid ?? [STAGE, 0.35]; await K.live(P.toss(...at(), { h: 0.07, s: 0.36, size: 0.05, spin: -dir * 0.6, z: A.depth() - 0.003 })); P.hidden = true; P.shake = 0; A.full = P; P.x.jump(A.x.x);
    A.jaw = [jx, jy, js * 1.15, side]; A.mouth = 1; A.kick(-10); K.snd('crunch'); K.bits(at(), 3, [1, 0.86, 0.62], 0.8);
    for (let i = 0; i < 3; i += 1) { await K.wait(0.12); A.mouth = 2; A.kick(3); await K.wait(0.10); A.mouth = 1; A.kick(-4); K.snd('crunch', { gain: 0.65, rate: 1.08 }); }
    A.jaw = [jx, jy, js, side]; A.mouth = 0; await K.wait(0.10); K.snd('gulp'); A.size.hz = 4; A.size.to = z * big; A.fat.to = clamp(0.5 + 0.7 * meal, 0.5, 1.5); A.kick(-9); await K.wait(0.20); const x = K.inX(A, STAGE); await K.leap(A, x, Math.min(0, A.home[1]), { h: 0.10, s: 0.34, size: z * big }); K.snd('thud', { gain: 0.6 }); K.joy(); A.mouth = null; await K.wait(0.25);
  };
  /** 퉤: 삼킨 것이 튀어나와 제자리에 떨어지고 배가 꺼진다 */
  async function spit(A, live) {
    const P = A.full; A.full = null; const [jx, jy, js, wide, side] = A.info.jaw; A.unseat(); A.jaw = [jx, jy, js * mix(1, wide, 0.7), side]; A.mouth = 5; A.kick(9); A.size.hz = 6; A.size.to = K.base(A); A.fat.to = 0; sound.play('pop'); sound.play('surge', { gain: 0.35, rate: 1.8 }); const q = K.lip(A, -0.02); stage.drops(q[0], q[1], 7, { up: 0.6, wide: 0.7, size: 0.7 }); M.feel('wow');
    P.hidden = false; P.z = null; P.on = null; P.turn = 0; P.face = 1; P.jaw = P.mouth = null; P.x.jump(q[0]); P.y.jump(q[1]); P.lift = 0; P.size.jump(0.06); fit(P); P.mid = P.info.mid ?? [STAGE, 0.35]; const flying = back(P, { h: 0.34, s: 0.44, spin: P.home[0] > q[0] ? -1 : 1 }); clock.wait(0.16).then(() => { if (!A.full) { A.mouth = 1; } }); await live(flying); A.mouth = null;
  }
  /** 업는다: 웅크렸다가 받아 업고, 무게에 눌린 채 한 바퀴 걷는다 */
  ACT.carry = async (A, P) => {
    const [bx, by, front] = A.info.back, small = K.base(P) * 0.80; K.face(A, P.x.x); M.feel('look'); A.kick(-8); await K.wait(0.12); P.mid = P.info.mid ?? [STAGE, 0.35]; K.snd('stretch', { gain: 0.5, rate: 1.2 });
    const tall = (P.frame()?.[7] ?? 0.6) * small / K.base(A), low = !front && by + tall < 1.12, y = (low ? 0.66 : by) - P.info.foot * small / K.base(A) - (front ? 0.015 : 0); await K.mount(P, A, [low ? bx + 0.21 : bx, y], { size: small, front, h: 0.34, s: 0.46, snd: 'seat' }); K.snd('thud', { gain: 0.5 }); A.kick(-9); await K.wait(0.22); const y0 = A.y.x, [l, r] = A.ext(), left = K.edge[0] - l + 0.62, right = K.edge[1] - r;
    for (const x of [clamp(A.x.x - 0.30, left, right), clamp(A.x.x + 0.34, left, right), K.inX(A, STAGE)]) { K.face(A, x); await K.live(A.move(x, y0, { s: 0.25, h: 0.045, n: Math.max(2, Math.round(Math.abs(x - A.x.x) / 0.13)) })); await K.wait(0.06); } A.face = 1; K.joy(2); await K.wait(0.3);
  };
  /** 하던 일을 거두고 둘을 제자리에 세운다 */
  async function clear(live) { const eater = things.find((T) => T.full); const all = []; if (eater) { all.push(live(spit(eater, live))); all.push(live(back(eater))); } for (const T of things) if (T !== eater && !T.hidden && !(eater && T.path)) all.push(live(back(T))); if (all.length) await live(Promise.all(all)); }

  /** 조각 하나만 바꾸면 나올 문장들을 미리 받아 둔다. 바꿔 거는 순간 목소리가 함께 난다 */
  const near = ({ x, y, verb, flip }) => { for (const t of [sentence(x, y, verb, !flip), sentence(y, x, verb, flip), ...Object.keys(VERBS).map((v) => sentence(x, y, v, flip)), ...CAST.filter((n) => n !== x && n !== y).flatMap((n) => [sentence(n, y, verb, flip), sentence(x, n, verb, flip)])]) sound.ready?.(t); };
  /** 문장대로 한 번 벌인다 */
  async function perform(first = false) {
    const live = G.next(), s = read(), gone = things.filter((T) => ![s.x, s.y].includes(T.word)); acts.stop(null, ...(things.length > 1 ? things : [null, null])); busy = true; G.idle = 0; const fresh = !G.said.has(s.text); G.said.add(s.text); G.log?.push({ t: clock.t, say: s.text, first: fresh });
    const [mn, en] = means(s.x, s.y, s.verb, s.flip); captions.mean(s.text, mn, en, { key: s.text }); sound.speak(s.text, { late: first ? 0.1 : 0.16 }); near(s); G.on.said?.(s, fresh);
    if (!first) await clear(live); for (const T of gone) stash(T); const need = [s.x, s.y].filter((w) => !things.some((T) => T.word === w)), free = [0, 1].filter((i) => !things.some((T) => T.slot === i)); await live(Promise.all(need.map((w, i) => pull(w, free[i], live)))); if (first) await live(clock.wait(0.25));
    const A = things.find((T) => T.word === s.doer), P = things.find((T) => T.word === s.done); const ok = await live(acts.play({ act: s.verb === '먹어요' ? 'gobble' : 'carry' }, A, P)); if (!ok) return; acts.done(); busy = false; G.idle = 0; knock = 1.1; M.feel(A.full ? 'front' : 'joyfront'); G.on.done?.(s);
  }
  B.on.change = () => { taught += 1; perform(); };
  /** 톡 누른 것이 줄의 하는 말이거나 짝이 없으면 문장을 다시 벌인다 */
  B.on.tap = () => perform();
  const inside = (b, x, y, pad) => b && x > b[0] - pad && x < b[1] + pad && y > b[2] - pad && y < b[3] + pad;
  G.over = (x, y, pad = 0.03) => (y < -0.30 ? null : things.find((T) => !T.hidden && inside(T.box(), x, y, pad)) ?? null);
  G.press = (x, y, touch) => { pressed = G.over(x, y, touch ? 0.06 : 0.02); return Boolean(pressed); };
  G.lift = () => { const T = pressed; pressed = null; if (T) { sound.play('seat', { rate: 0.8 }); T.kick(-6); perform(); } };
  G.key = (code) => { if (code === 'Space' && !G.off && G.ready) { const [a, b] = B.row.filter((t) => t.kind === 'p'); sound.play('peg'); B.swap(a, b); } };

  G.place = (v) => {
    const right = v.left + v.w; homes = v.side ? [[0.24, 0, 1.0], [1.08, -0.11, 0.92]] : [[0.15, 0, 0.90], [0.68, -0.13, 0.72]]; K.edge = [v.left + 0.03, right - 0.03]; B.place(v); for (const T of things) { const was = T.home; fit(T); if (!busy && !T.on && !T.full && !T.hidden && Math.abs(T.x.x - was[0]) < 0.05) { T.x.jump(T.home[0]); T.y.jump(T.home[1]); T.size.jump(K.base(T)); } }
  };
  G.enter = async (v) => {
    const s = read(); sound.ready?.(s.text); near(s); if (!(await G.come('w_gom', 'peg'))) return; stage.thing.clear(); stage.thing.hidden = true; for (const T of [...things]) lose(T); G.place(v); bag.on = true; M.hidden = false; M.size = 1; M.stand(-0.615); M.feel('front'); stage.guest.hidden = true; stage.stitch.to = 0; I.lamp.to = 1; I.fire.to = 0; I.door.to = 0; I.moon.to = 0.42; I.win.to = 1; I.hill1.to = 0.8; I.hill2.to = 0.9; stage.dark.to = stage.stars.to = 0; stage.signs.국.to = stage.signs.밥.to = 1;
    G.ready = true; const live = G.next(); await live(clock.wait(0.35)); await perform(true);
  };
  G.leave = () => { G.off = true; G.ready = false; G.cut(); acts.stop(null, ...(things.length > 1 ? things : [null, null])); acts.done(); busy = false; captions.hide(); sound.hush('say'); for (const T of [...things]) lose(T); };
  G.step = (dt) => {
    if (G.off) return; acts.step(dt); B.step(dt); for (const T of things) if (T.info.set === 'dal' && !T.hidden) I.moon.to = 0.42 + 0.4 * T.size.x; if (!things.some((T) => T.info.set === 'dal' && !T.hidden)) I.moon.to = 0.42;
    const A = things.find((T) => T.full); if (A && !busy) { knock -= dt; if (knock < 0) { knock = 1.5 + stage.rnd() * 1.1; A.kick(stage.rnd() < 0.5 ? 5 : -5); A.lean.kick((stage.rnd() - 0.5) * 3.4); sound.play('thud', { gain: 0.20, rate: 1.5 }); if (M.mood === 'front') { M.feel('look'); clock.wait(0.7).then(() => { if (!busy && !G.off) M.feel('front'); }); } } }      // 배 속에서 꿈틀거린다
    if (!busy && !A) for (const T of things) if (['so', 'bear'].includes(T.set) && !T.seq) { T.wink = (T.wink ?? 2) - dt; if (T.wink < 0) { T.i = 1; if (T.wink < -0.14) { T.i = 0; T.wink = 2 + stage.rnd() * 3; } } }
    if (busy || B.held) G.idle = 0; else G.idle += dt; if (G.idle > (taught ? 6.5 : 2.2)) { G.idle = 0; tease(); }
  };
  /** 귀띔: 처음에는 두 조사가 서로 자리를 바꾸려 들고, 해 본 뒤에는 아직 안 걸어 본 조각이 줄로 올라오려 한다 */
  function tease() { const ps = B.row.filter((t) => t.kind === 'p'), rack = B.racks[0]; if (taught < 1) { B.tease(...ps); sound.play('peg', { gain: 0.6 }); return; } const t = rack.filter((o) => !o.tried)[0] ?? rack[Math.floor(stage.rnd() * rack.length)]; t.tried = true; B.tease(t, B.row.filter((o) => o.kind === t.kind).at(-1)); sound.play('peg', { gain: 0.5 }); }
  return G;
}

// ── 4급 ──
const G0 = 4.6, SPLIT = 1.62, TRIP = 1.78, PITCH = 0.062, NB = 5, BS = 0.52;      // 끌리는 힘, 끝이 갈리는 때, 돌에 걸리는 때, 그릇 사이, 그릇 수, 그릇 크기
/** 튀는 그릇 하나의 자리: τ초 뒤. 펠트라서 두 번 통통 튀고 멎는다 */
export function flight(b, tau) {
  let { x, y, vx, vy, turn, spin } = b, left = tau, n = 0; const { ground, rest } = b;
  for (;;) {
    const s = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * G0 * (y - ground)))) / G0; if (left < s && n < 3) return { x: x + vx * left, y: y + vy * left - G0 * left * left / 2, turn: n ? rest + (turn - rest) * Math.exp(-left * 9) * Math.cos(left * 22) : turn + (rest - turn) * clamp(left / s), hits: n };
    if (n >= 3) return { x, y: ground, turn: rest, hits: n }; left -= s; x += vx * s; y = ground; vy = 0.40 * (G0 * s - vy); vx *= 0.5; turn = rest + (n ? 0.10 : 0.26) * (b.i % 2 ? 1 : -1); n += 1; spin = 0;
  }
}

/** 4급: 「넘어졌어요」의 꼬리만 바꾸면 시간이 되감겼다가 다르게 끝난다. 모든 것이 때(t)의 함수라 손으로도 되감을 수 있다 */
export function createTail({ clock, stage, sound, captions, art, acts }) {
  const { M, I, bag } = stage, A = stage.guest, B = createBoard({ art, most: 1.76 }), G = frame({ clock, stage, sound, captions, art, B });
  const tail = (w) => B.tile({ set: TAILS[w].tile, kind: 'e', word: w });
  B.row = [B.tile({ set: 'w_bito', kind: 'n', word: '비토' }), B.tile({ set: 'p_ga', kind: 'p', word: '가', glue: true }), B.tile({ set: 'v_fall', kind: 'v', word: '넘어' }), tail('졌어요')]; B.row[3].glue = true; B.racks = [[tail('질 뻔했어요'), tail('진 척했어요')]];
  const END = { 졌어요: 7.2, '질 뻔했어요': 6.4, '진 척했어요': 8.4 }; let t = 0, end = '졌어요', dir = 1, bowls = [], stone = null, place = { from: 1.3, trip: 0.44, hit: -0.615 }, shots = [], fired = 0, scrub = null, taught = 0, wound = false, pressed = false; const seen = new Set();
  Object.defineProperties(G, { t: { get: () => t }, end: { get: () => end }, dir: { get: () => dir }, seen: { get: () => seen } });

  /** 비토의 때: 자리, 자세, 기울기. 왼쪽으로 걸어온다(face -1) */
  function who(q) {
    const { from, trip } = place; if (q < SPLIT || (end !== '진 척했어요' && q < TRIP)) { const k = clamp(q / TRIP), x = mix(from, trip, k), f = (q / 0.27) % 1; return { x, y: 0.045 * 4 * f * (1 - f), pose: ['carry', 'carry2', 'carry', 'carry3'][Math.floor(q / 0.16) % 4], lean: 0, face: -1, sway: 0.05 * Math.sin(q * 9) }; }
    if (end === '졌어요') { const k = q - TRIP; if (k < 0.34) { const e = k / 0.34; return { x: trip - 0.10 * e, y: 0.05 * arch(e), pose: 'trip', lean: 0.10 + 0.85 * e * e, face: -1 }; } if (k < 2.35) return { x: trip + 0.02, y: 0, pose: 'lie', lean: 0, face: -1, down: k - 0.34 }; const e = clamp((k - 2.35) / 0.42); return { x: trip - 0.24, y: 0.26 * arch(e), pose: e < 1 ? 'alert' : 'joy', lean: 0, face: 1, up: k - 2.35 }; }
    if (end === '질 뻔했어요') { const k = q - TRIP; if (k < 1.75) { const a = smooth(0, 0.30, k) * (1 - smooth(1.15, 1.75, k)), w = Math.sin(k * 8.4); return { x: trip - 0.05 - 0.05 * w * a, y: 0.03 * Math.abs(w) * a, pose: k < 0.10 ? 'trip' : w > 0 ? 'wobble' : 'wobble2', lean: 0.36 * a * w, face: -1, sway: -0.62 * a * Math.sin(k * 8.4 - 0.5) }; } return { x: trip - 0.05, y: 0, pose: k < 2.3 ? 'front' : 'joy', lean: 0, face: 1, sway: 0.10 * Math.exp(-(k - 1.75) * 3) * Math.sin(k * 14), hold: true }; }
    // 척: 돌을 폴짝 넘고, 그릇을 얌전히 내려놓고, 스르르 눕는다
    const k = q - SPLIT, x0 = mix(from, trip, SPLIT / TRIP), x1 = 0.08; if (k < 0.46) { const e = k / 0.46; return { x: mix(x0, x1, e), y: 0.20 * arch(e), pose: 'carry', lean: 0, face: -1, sway: 0.10 * Math.sin(e * 6) }; } if (k < 1.55) return { x: x1, y: 0, pose: k < 0.75 ? 'carry' : 'front', lean: 0, face: k < 0.75 ? -1 : 1, set: clamp((k - 0.62) / 0.55) };
    if (k < 2.05) { const e = (k - 1.55) / 0.5; return { x: x1 + 0.10 * e, y: 0, pose: 'trip', lean: 0.12 + 0.62 * ease(e), face: -1, set: 1 }; } if (k < 4.15) return { x: x1 + 0.30, y: 0, pose: (k > 3.0 && k < 3.35) || k > 3.65 ? 'peek' : 'lie', lean: 0, face: -1, down: k - 2.05, soft: true, set: 1 }; const e = clamp((k - 4.15) / 0.4); return { x: x1 + 0.06, y: 0.30 * arch(e), pose: e < 1 ? 'alert' : 'joy', lean: 0, face: 1, set: 1, up: k - 4.15 };
  }
  const headOf = (w) => [w.x + (w.face < 0 ? 0.025 : -0.005) + 0.60 * Math.sin(-w.lean), w.y + 0.595 * Math.cos(w.lean)], put = () => (end === '진 척했어요' ? [place.trip + 0.20, -0.06] : null);
  /** 그릇이 날아가기 시작하는 순간의 값. 맨 위 그릇은 몽글의 머리로 간다 */
  function throwing() {
    const w = { x: place.trip, y: 0, lean: 0, face: -1 }, [hx, hy] = headOf(w), land = place.land; return Array.from({ length: NB }, (_, i) => { const x = hx, y = hy + i * PITCH * 0.9, T = i === NB - 1 ? 0.80 : 0.52 + i * 0.05, [gx, gy] = i === NB - 1 ? [M0(), 0.485] : land[i]; return { i, x, y, vx: (gx - x) / T / (i === NB - 1 ? 1 : 1.35), vy: (gy - y) / T + G0 * T / 2, turn: Math.PI, rest: i === NB - 1 ? TAU : i % 2 ? TAU : Math.PI, spin: 0, ground: gy, T }; });
  }
  const M0 = () => place.hit; let air = [];
  /** 그릇 하나의 자리 [가로, 세로, 돌림, 앞뒤] */
  function dish(i, q, w) {
    if (end === '졌어요' && q > TRIP + 0.06) { const f = air[i], tau = q - TRIP - 0.06; if (i === NB - 1 && tau > f.T) return [M.x, M.y + 0.485, TAU + 0.05 * Math.sin(tau * 11) * Math.exp(-(tau - f.T) * 3), M.y0 - 0.02]; const p = flight(f, tau); return [p.x, p.y, p.turn, p.hits ? f.ground - 0.01 : -0.12]; }
    const [hx, hy] = headOf(w), s = w.sway ?? 0, j = i * PITCH, tx = hx + Math.sin(-w.lean - s * (0.4 + i * 0.16)) * j - s * 0.03 * i, ty = hy + Math.cos(w.lean + s * 0.5) * j; let turn = Math.PI + w.lean * 0.8 + s * (0.35 + i * 0.10), x = tx, y = ty, z = -0.05;
    if (end === '질 뻔했어요' && i === NB - 1) { const k = (q - TRIP - 0.55) / 0.62; if (k > 0 && k < 1) { y += 0.30 * arch(k); turn += TAU * ease(k); } }      // 맨 위 그릇이 한 번 튀어 올랐다가 도로 앉는다
    if (w.set !== undefined) { const [px, py] = put(), e = ease(w.set); x = mix(tx, px, e); y = mix(ty, py + j * 0.92, e) + 0.16 * arch(e); turn = Math.PI + 0.10 * arch(e) * (i - 2); z = py - 0.001 * i; }
    return [x, y, turn, z];
  }
  function show() {
    const w = who(t); A.x = w.x; A.y0 = 0; A.y = w.y; A.z = w.down !== undefined ? -0.03 : 0.002; A.face = w.face; A.lean = w.lean; if (A.mood !== w.pose) { A.mood = w.pose; A.pose = w.pose; if (dir > 0) A.q.kick(w.pose === 'lie' && !w.soft ? -9 : -3); }
    bowls.forEach((T, i) => { const [x, y, turn, z] = dish(i, t, w); T.x.jump(x); T.y.jump(y); T.turn = turn; T.z = z; T.hidden = false; }); stone.x.jump(place.trip - 0.27 - (end !== '진 척했어요' && t > TRIP ? 0.07 * smooth(0, 0.25, t - TRIP) : 0)); return w;
  }
  /** 앞으로 갈 때 때맞춰 나는 소리와 몽글의 얼굴 */
  function cues() {
    const P = (n, o) => () => sound.play(n, o), feel = (m, h = 0) => () => { M.feel(m); if (h) M.jump(h); }, steps = [0.27, 0.54, 0.81, 1.08, 1.35].map((q) => [q, P('step', { gain: 0.7 })]), says = (id) => () => { const [, ko, mn, en] = SAID[id]; sound.say(id, { from: 'say', gain: 0.95 }); captions.talk(ko, mn, en, { key: id }); }, back = () => { const { text, mn, en } = TAILS[end]; captions.mean(text, mn, en, { key: text.replace(/\.$/, '') }); };
    const list = [...steps, [0.02, feel('front')], [0.9, P('dish', { gain: 0.18, rate: 1.2 })]];
    if (end === '졌어요') { list.push([TRIP, P('thud', { gain: 0.6, rate: 1.4 })], [TRIP + 0.02, feel('wow', 0.05)], [TRIP + 0.08, P('gasp', { gain: 0.8 })], [TRIP + 0.34, () => { sound.play('thud'); stage.flash.kick(1.6); stage.steam(A.x - 0.62, 0.01, 2, { size: 0.15, spread: 0.06, rise: 0.10, life: 0.8 }); stage.steam(A.x + 0.06, 0.01, 2, { size: 0.15, spread: 0.06, rise: 0.10, life: 0.8 }); M.jump(0.05); }], [SPLIT + 3.0, feel('look')], [TRIP + 2.38, P('pop')], [TRIP + 2.72, says('b-did')], [TRIP + 2.80, feel('front')]); for (const f of air) { let q = TRIP + 0.06 + f.T; list.push([q, f.i === NB - 1 ? () => { sound.play('dish', { gain: 0.9, rate: 1.1 }); M.q.kick(-9); M.feel('cower'); } : P('dish', { gain: 0.55, rate: 0.9 + f.i * 0.08 })]); } list.push([TRIP + 1.35, feel('wow')]); }
    if (end === '질 뻔했어요') list.push([TRIP, P('thud', { gain: 0.6, rate: 1.4 })], [TRIP + 0.05, feel('wow', 0.04)], [TRIP + 0.08, P('gasp', { gain: 0.8 })], ...[0.25, 0.62, 1.0].map((q, i) => [TRIP + q, P('stretch', { gain: 0.6, rate: 1.1 - i * 0.1 })]), [TRIP + 0.55, P('dish', { gain: 0.35, rate: 1.3 })], [TRIP + 1.17, () => { sound.play('dish', { gain: 0.8 }); }], [TRIP + 1.80, feel('front')], [TRIP + 2.05, says('b-almost')], [TRIP + 2.3, () => { M.feel('joy'); M.jump(0.08, 2); }]);
    if (end === '진 척했어요') list.push([SPLIT + 0.46, P('step')], [SPLIT + 0.62, feel('look')], [SPLIT + 1.17, P('dish', { gain: 0.5, rate: 0.95 })], [SPLIT + 1.6, P('stretch', { gain: 0.4, rate: 0.8 })], [SPLIT + 2.05, () => { sound.play('plop', { gain: 0.8 }); A.q.kick(-4); }], [SPLIT + 2.2, () => { M.feel('wow'); M.walk(place.hit + 0.07, 0.06); }], [SPLIT + 3.0, P('tick')], [SPLIT + 3.1, feel('look')], [SPLIT + 3.65, P('tick')], [SPLIT + 4.15, () => { sound.play('pop'); M.feel('wow'); M.jump(0.12); }], [SPLIT + 4.45, says('b-sham')], [SPLIT + 4.7, () => { M.feel('joy'); }]);
    list.push([END[end] - 0.02, back]); shots = list.sort((a, b) => a[0] - b[0]);
  }
  /** 이 꼬리로 갈라지는 자리부터 다시 간다 */
  function play(from) { t = from; dir = 1; cues(); fired = shots.findIndex(([q]) => q > from); if (fired < 0) fired = shots.length; }
  function say(first) { const w = B.row[3].word, q = TAILS[w], text = q.text.replace(/\.$/, ''); captions.mean(text, q.mn, q.en, { key: text }); sound.speak(text, { late: first ? 0.55 : 0.12 }); G.log?.push({ t: clock.t, say: text, first: !seen.has(w) }); G.on.said?.({ text }, !seen.has(w)); seen.add(w); }
  /** 되감는다: 갈리는 자리까지 가서 새 꼬리로 다시 온다 */
  function rewind() { G.idle = 0; scrub = null; if (t > SPLIT + 0.05) { dir = -1; if (!wound) sound.play('rewind', { gain: 0.8 }); wound = true; M.stand(place.hit); M.feel('look'); } else turnTo(); }
  function turnTo() { end = B.row[3].word; wound = false; air = throwing(); play(SPLIT); show(); }
  B.on.change = () => { taught += 1; say(); rewind(); }; B.on.tap = () => { say(); rewind(); };
  G.over = (x, y, pad = 0.04) => (y > -0.2 && Math.abs(x - A.x) < 0.32 + pad && y < 1.0 ? A : null); G.press = (x, y) => { pressed = Boolean(G.over(x, y)); return pressed; }; G.lift = () => { if (pressed && dir >= 0) { say(); rewind(); } pressed = false; };
  G.key = (code) => { if (code === 'Space' && !G.off && G.ready) { sound.play('peg'); B.swap(B.racks[0][taught % 2], B.row[3]); } };
  G.place = (v) => { const right = v.left + v.w; place = v.side ? { from: Math.min(right + 0.35, 3.0), trip: 0.80, hit: -0.615, land: [[-0.10, -0.045], [0.24, -0.085], [-0.34, -0.030], [1.28, -0.050]] } : { from: right + 0.32, trip: 0.52, hit: -0.615, land: [[-0.13, -0.050], [0.16, -0.090], [-0.36, -0.030], [0.76, -0.060]] }; acts.K.edge = [v.left + 0.03, right - 0.03]; B.place(v); air = throwing(); if (!G.off && stone) show(); };
  G.enter = async (v) => {
    captions.hide(); stage.thing.clear(); stage.thing.hidden = true; for (const q of Object.values(TAILS)) sound.ready?.(q.text.replace(/\.$/, '')); if (!(await G.come('w_bito', 'peg', 'bowl', 'bito', 'dol'))) return; A.set = 'bito'; A.size = 1; A.float = 0; A.hidden = false; A.deco = []; A.tint = null; M.hidden = false; M.stand(-0.615); M.feel('front'); bag.on = false;
    I.lamp.to = 1; I.fire.to = 0; I.door.to = 0; I.moon.to = 0.5; I.win.to = 1.15; I.hill1.to = 1.1; I.hill2.to = 1.2; stage.dark.to = stage.stars.to = 0; stage.stitch.to = 0; for (const s of Object.values(stage.signs)) s.to = 1;
    const TINT = [[1, 1, 1], [1.22, 1.02, 0.80], [0.82, 0.95, 1.18], [1.26, 0.92, 0.92], [1.05, 1.08, 0.86]]; bowls = TINT.map((c) => { const T = stage.createThing(); T.show('bowl', 0); T.mid = [0.22, 0.07]; T.size.jump(BS); T.tint = c; T.word = '그릇'; stage.things.push(T); return T; }); stone = stage.createThing(); stone.show('dol', 0); stone.size.jump(0.30); stone.y.jump(-0.055); stone.word = '돌'; stage.things.push(stone);
    end = B.row[3].word; G.place(v); play(0); show(); say(true); G.ready = true;
  };
  G.leave = () => { G.off = true; G.ready = false; G.cut(); captions.hide(); sound.hush('say'); A.hidden = true; A.z = undefined; A.lean = 0; A.face = 1; A.mood = 'none'; stage.things = stage.things.filter((T) => !bowls.includes(T) && T !== stone); bowls = []; stone = null; M.stand(-0.615); bag.on = true; };
  G.step = (dt) => {
    if (G.off || !stone) return; B.step(dt); const h = B.held;
    // 꼬리 조각을 줄로 가져갈수록(또는 줄에서 떼어 낼수록) 시간이 손을 따라 되감긴다
    if (h && h.kind === 'e' && dir >= 0) { const line = B.row[3], y1 = B.row[0].y.x, y0 = B.racks[0].find((o) => o !== h)?.y.x ?? y1 - 0.5, k = B.row.includes(h) ? clamp((y1 - h.y.x) / Math.max(0.1, y1 - y0)) : clamp((h.y.x - y0) / Math.max(0.1, y1 - y0)); if (scrub === null && B.grip.far > 0.05) { scrub = Math.max(t, SPLIT); sound.play('rewind', { gain: 0.5 }); } if (scrub !== null && line) { const aim = mix(scrub, SPLIT, smooth(0.08, 0.92, k)); dir = 0; t += clamp(aim - t, -6 * dt, 6 * dt); wound = true; } }
    else if (dir === 0) { if (h) { const aim = scrub ?? t; t += clamp(aim - t, -6 * dt, 6 * dt); } else { scrub = null; wound = false; play(t); } }
    if (dir < 0) { t -= dt * 3.4; if (t <= SPLIT) { t = SPLIT; turnTo(); } } else if (dir > 0 && t < END[end]) { t = Math.min(END[end], t + dt); while (fired < shots.length && shots[fired][0] <= t) { shots[fired][1](); fired += 1; } }
    show(); if (dir > 0 && t >= END[end] && !h) G.idle += dt; else G.idle = 0; if (G.idle > (taught ? 5 : 1.0)) { G.idle = 0; const next = B.racks[0].find((o) => !seen.has(o.word)) ?? B.racks[0][Math.floor(stage.rnd() * 2)]; B.tease(next, B.row[3]); sound.play('peg', { gain: 0.6 }); }
  };
  return G;
}
