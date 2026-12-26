// 골목의 가게 셋. 국밥집은 부엌으로, 북이 울리는 창문은 노래로, 말이 뛰어오르는 계단은 길로 이어진다.
// 말을 만들면 그 말이 가게를 연다: 국과 밥은 문을, 북은 창문을, 말은 계단의 초롱을. 한번 연 가게는 닫히지 않는다.
// 놀이에서 한 만큼 그 자리에 남는다: 장독 위에 쌓이는 빈 그릇, 창문 속에서 춤추는 친구, 불이 켜진 초롱.
import { STAGE } from './layout.mjs';
import { lit } from './stage.mjs';
import { createGifts } from './gift.mjs';
import { spring, clamp, mix } from './motion.mjs';

/** 가게를 여는 말과, 들어갈 때 다가가 볼 자리 */
export const SHOPS = { kitchen: { word: null, at: [STAGE, 0.56] }, song: { word: '북', at: [0.80, 0.80] }, road: { word: '말', at: [-0.74, 1.00] } };
/** 계단의 초롱 다섯: [가로, 세로, 크기, 뒤집어 거는가]. 아래에서 위로 */
export const LAMPS = [[-0.565, 0.700, 0.300, 1], [-0.900, 0.800, 0.262, 0], [-0.575, 0.935, 0.222, 1], [-0.845, 1.045, 0.186, 0], [-0.615, 1.140, 0.152, 1]];
/** 창문 속 친구 넷: [그림자, 크기, 창호지 안의 자리] */
export const BAND = [['s_yuzu', 0.44, 0.30], ['s_bito', 0.46, 0.73], ['s_solio', 0.40, 0.50], ['s_noya', 0.52, 0.10]];
const PANE = [0.60, 1.02, 0.545], JAR = [0.772, 0.352], GLOW = [1.0, 0.50, 0.17], NOTE = [1.0, 0.72, 0.24], HERE = [-0.615, 0.012, 1];
/** 계단을 오르는 자리: 넓은 화면은 계단의 가운데로, 좁은 화면은 왼쪽 끝이 잘리지 않게 안쪽으로 */
const STEPS = { wide: [[-0.94, 0.12, 0.80], [-0.90, 0.38, 0.66], [-0.85, 0.66, 0.52], [-0.80, 0.93, 0.38], [-0.765, 1.13, 0.27]], tall: [[-0.72, 0.16, 0.80], [-0.73, 0.42, 0.66], [-0.74, 0.68, 0.52], [-0.75, 0.94, 0.38], [-0.755, 1.13, 0.27]] };

export function createShops({ clock, stage, sound, captions, art, yard, says, P, keep, shop, arcade = null, show }) {
  const { M, I } = stage, wait = (s) => clock.wait(s), snd = (n, o) => sound.play(n, o), read = (k, or) => { try { return JSON.parse(keep.get(k)) ?? or; } catch { return or; } }, names = (k) => { const q = read(k, []); return Array.isArray(q) ? q.filter((n) => n === 'song' || n === 'road') : []; };
  const S = { now: null, look: null, open: new Set(), marks: { bowls: 0, song: 0, road: 0 }, log: [], calls: 0 }, lamps = LAMPS.map(([x, y, z, flip]) => ({ x, y, size: z, flip, on: spring(0, 3.4, 0.34), grow: spring(0, 2.6, 0.42) })), band = BAND.map(([set, size, at]) => ({ set, size, x: PANE[0] + (PANE[1] - PANE[0]) * at, up: spring(0, 2.6, 0.4), hop: spring(0, 3.2, 0.3) })), me = { set: 'mongle', size: 0.42, x: 0.885, up: spring(0, 2.6, 0.4), hop: spring(0, 3.2, 0.3) }, bowls = [];
  const gifts = S.gifts = createGifts({ clock, stage, sound, captions, art, yard, says, P, keep, show, bowl: () => stack() });
  /** 남아 있는 것에 더해 적는다. 골목을 두 창에 열어 두어도 나중에 적는 쪽이 앞의 가게와 기록을 지우지 않는다. 그릇은 이번에 는 만큼만 더한다 */
  const past = () => { const q = read('marks', {}); return { bowls: Number(q.bowls) || 0, song: Number(q.song) || 0, road: Number(q.road) || 0 }; };
  const save = (got = {}) => { const was = past(), best = (k) => Math.max(was[k], S.marks[k], got[k] ?? 0); S.marks = { bowls: Math.min(99, was.bowls + (got.bowls ?? 0)), song: best('song'), road: best('road') }; for (const n of names('shops')) S.open.add(n); keep.put('shops', JSON.stringify([...S.open])); keep.put('marks', JSON.stringify(S.marks)); };
  /** 한 만큼을 세는 법: 길은 켠 몫이 초롱의 수, 노래는 부른 몫이 친구의 수가 된다 */
  const lampsOn = () => Math.max(1, Math.ceil(S.marks.road * LAMPS.length - 0.05)), friends = () => Math.min(BAND.length, 1 + (S.marks.song > 0.05) + (S.marks.song >= 0.6) + (S.marks.song >= 0.85));

  // ── 그리기: 초롱은 계단의 깊이대로 몽글과 섞여 서고, 친구들은 창호지에 비친다 ──
  const drawLamp = (gl, view, l) => {
    const s = art.sets.i_chorong, g = l.grow.x; if (!s || g < 0.02) { if (g >= 0.02) art.want('i_chorong'); return; } const f = s.f[0], z = l.size * g, on = clamp(l.on.x, 0, 1.6), face = l.flip ? -1 : 1, cx = (f[4] + f[5]) / 2;
    gl.sprite(view, s, f, { x: l.x - cx * z * face, y: l.y - f[6] * z, sx: z * face, sy: z }, stage.alleyLight(l.x, 0, [GLOW[0] * (0.05 + 1.5 * on), GLOW[1] * (0.05 + 1.5 * on), GLOW[2] * (0.05 + 1.5 * on)]), { tint: [0.92, 0.92, 0.98] });
    if (on > 0.02) { const y = l.y + 0.36 * z; gl.dot(view, l.x, y, 0.60 * z, 0.60 * z, GLOW, 0.20 * on, 2.2, 1); gl.dot(view, l.x, l.y - 0.02, 0.95 * z, 0.30 * z, GLOW, 0.10 * on, 2, 1); }
  };
  const drawBowl = (gl, view, b, i) => { const s = art.sets.i_bowl; if (!s) return; const f = s.f[0], z = 0.36, g = clamp(b.grow.x, 0, 1.3); if (g < 0.02) return; gl.sprite(view, s, f, { x: JAR[0] + b.dx, y: JAR[1] + i * 0.044 - f[6] * z, sx: z * g, sy: z * g, turn: b.turn + b.rock.x * 0.05, pivot: [(f[4] + f[5]) / 2, f[6]] }, stage.alleyLight(JAR[0], b.turn)); };
  stage.extra = [...lamps.map((l) => ({ z: l.y + 0.01, draw: (gl, view) => drawLamp(gl, view, l) })), { z: 2.4, draw: (gl, view) => bowls.forEach((b, i) => drawBowl(gl, view, b, i)) }];
  yard.more = (gl, view) => { for (const q of [...band, me]) { const s = art.sets[q.set]; if (q.up.x < 0.02) continue; if (!s) { art.want(q.set); continue; } yard.cast(gl, view, s, s.f[0], { x: q.x, sill: PANE[2] + 0.012, size: q.size, up: 1.22 * q.up.x + 0.12 * q.hop.x, tilt: 0.09 * Math.sin(q.hop.x * 3 + q.x * 9), alpha: 0.78 * clamp(I.win.x * 1.6) }); } };

  // ── 몸짓 ──
  /** 몽글이 한 번 뛰어 그 자리로 간다. 멀어지면 작아진다. 뛰는 중에 그만두었으면(settle) 거기서 손을 뗀다 */
  let hops = 0; const leap = (live, [x, y, size], { h = 0.15, s = 0.28 } = {}) => { const a = [M.y0, M.size], t0 = clock.t, me = hops += 1; M.goal = null; M.jump(h, 1, s, x - M.x); return live(clock.until(() => { if (me !== hops) return true; const k = clamp((clock.t - t0) / s); M.y0 = mix(a[0], y, k); M.size = mix(a[1], size, k); return k >= 1; })); };
  const settle = () => { hops += 1; M.hidden = false; M.z = null; M.size = 1; M.y0 = HERE[1]; M.stand(HERE[0]); };
  const drum = (rate = 1, gain = 1) => snd('drum', { rate, gain }), dance = (k = 7) => { for (const q of [...band, me]) if (q.up.to > 0) q.hop.kick(k * (0.8 + 0.4 * stage.rnd())); };
  const notes = (n = 1, x = 0.80, y = 1.02) => stage.notes(x, y, n, NOTE);
  /** 초롱의 불빛이 아래에서 위로 한 번 달린다 */
  const run = (live = (p) => p, gap = 0.13, k = 9) => lamps.reduce((p, l, i) => p.then(() => live(wait(i ? gap : 0))).then(() => { if (l.grow.to) { l.on.kick(k); snd('lamp', { gain: 0.28, rate: 1.2 + i * 0.12 }); } }), Promise.resolve());

  // ── 가게마다: 들어가기, 기다리는 한 박, 나오기, 하다 만 것 거두기 ──
  const PLACE = {
    kitchen: () => (shop.open && shop.door && !shop.door.hidden ? { enter: (live) => shop.enter(live, true), stay: (live, n) => shop.munch(live, n), leave: (live, sad) => shop.exit(live, sad), undo: () => shop.halt() } : PLACE.none()),
    song: () => ({
      enter: async (live) => { M.feel('joy'); M.z = 0.5; await leap(live, [-0.10, 0.03, 0.98]); await leap(live, [0.42, 0.04, 0.95]); M.feel('wow'); await leap(live, [0.80, 0.56, 0.56], { h: 0.26, s: 0.38 }); M.hidden = true; snd('plop', { rate: 1.2 }); snd('window', { gain: 0.7 }); stage.steam(0.80, 0.70, 4, { size: 0.20, spread: 0.10, rise: 0.25, life: 0.8 }); I.win.kick(3); me.up.to = 1; drum(1.1); notes(2); await live(wait(0.30)); },
      stay: async (live, n) => { drum([1, 1.32, 1, 1.18][n % 4], n % 2 ? 0.6 : 0.9); dance(); I.win.kick(-1.6); if (n % 2) notes(1); await live(wait(0.34)); },
      leave: async (live, sad) => { me.up.to = 0; snd('window', { gain: 0.6 }); await live(wait(0.12)); Object.assign(M, { hidden: false, z: 0.5, size: 0.56, y0: 0.56 }); M.stand(0.80); M.feel(sad ? 'wow' : 'joy'); snd('pop'); if (!sad) notes(2); await leap(live, [0.42, 0.04, 0.95], { h: 0.20, s: 0.36 }); await leap(live, [-0.10, 0.03, 0.98]); await leap(live, HERE); M.z = null; }, undo: () => { me.up.to = 0; settle(); },
    }),
    road: () => { const way = STEPS[P.view?.side ? 'wide' : 'tall']; return {
      enter: async (live) => { M.feel('up'); M.jump(0.06, 1, 0.2); await live(wait(0.24)); M.feel('joy'); for (const [i, at] of way.entries()) { snd(i % 2 ? 'step' : 'gallop', { rate: 1 + i * 0.06, gain: 0.7 }); lamps[i].on.kick(11); await leap(live, at, { h: 0.13 * at[2], s: 0.21 }); } await leap(live, [way.at(-1)[0] + 0.03, way.at(-1)[1] + 0.05, 0.20], { h: 0.05, s: 0.18 }); M.hidden = true; },
      stay: async (live, n) => { if (n % 3 === 0) run(live, 0.11); await live(wait(0.34)); },
      leave: async (live, sad) => { const top = way.at(-1); Object.assign(M, { hidden: false, z: null, size: top[2], y0: top[1] }); M.stand(top[0]); M.feel(sad ? 'wow' : 'joy'); snd('gallop', { gain: 0.7 }); for (const [i, at] of way.slice(0, -1).reverse().entries()) { lamps[3 - i].on.kick(8); await leap(live, at, { h: 0.12 * at[2], s: 0.20 }); snd('step', { gain: 0.6 }); } await leap(live, HERE, { h: 0.12, s: 0.24 }); }, undo: settle,
    }; },
    /** 아직 안 연 가게를 장면 판에서 골랐을 때: 몽글이 제자리에서 반긴다 */
    none: () => ({ enter: async (live) => { M.feel('joy'); M.jump(0.12, 2, 0.26); await live(wait(0.55)); }, stay: (live) => live(wait(0.2)), leave: async (live, sad) => { M.feel(sad ? 'wow' : 'joy'); M.jump(0.10, 2, 0.26); await live(wait(0.4)); }, undo() {} }),
  };

  // ── 다녀오기 ──
  /**
   * 가게에 다녀온다. 몽글이 들어가는 동안 놀이를 받아 앉히고, 다 되면 놀이가 화면을 맡는다. 그동안 골목은 쉰다.
   * 오래 걸리면 글자판이 도로 올라온다. 글자를 놓으면 그만두고 하던 것을 한다. 못 열었으면 몽글이 그냥 나온다
   */
  S.visit = async (name, live) => {
    if (!arcade) return; seen(name); gifts.hold(); gifts.tape(); let plates = 0; const at = PLACE[name](), V = arcade.sit(name, { ended: (all, heard) => { const n = gifts.keep(name, heard); mark(name, all.keep, Math.max(0, n - plates)); plates = Math.max(plates, n); } }), N = S.now = { name, V, at }; let ready = null; S.log.push({ t: clock.t, visit: name }); V.ready.then((ok) => { ready = ok; }); captions?.hide(); sound.hush('say'); show.near(SHOPS[name].at);
    await live(at.enter(live)); const t0 = clock.t; for (let n = 0; ready === null; n += 1) { if (clock.t - t0 > 4) show.far(); await live(at.stay(live, n)); }
    if (ready && !V.gone) { await live(P.quiet()); if (!V.gone) { show.shoot(V); sound.rest?.(0.45); await V.show(); if (!V.gone) show.rest(V); await V.over; await show.wake(V, SHOPS[name].at); } } V.lift(); show.far(); if (V.failed) { says('m-oops', { late: 0.1 }); captions?.talk('앗!', 'Ачаалж чадсангүй. Дахиад дараарай', 'Couldn’t load it. Tap again', { key: 'm-oops', stay: 3.4 }); }
    await live(at.leave(live, V.failed)); if (S.now === N) S.now = null; if (V.result) await live(S.home(live)); M.feel('look');
  };
  /** 놀이에서 돌아온 자리에서 벌어지는 일. 글자를 놓아 끊겼으면 조용해졌을 때 남은 것을 마저 한다 */
  S.home = async (live) => { await live(grow(live)); await live(gifts.give(live)); while (bowls.length < few()) { stack(); await live(wait(0.18)); } M.feel('look'); };
  const shown = (n) => S.open.has(n) && !cut.has(n), owed = () => gifts.waiting().length > 0 || bowls.length < few() || (shown('road') && lamps.some((l, i) => !l.grow.to || (i < lampsOn() && l.on.to < 1))) || (shown('song') && band.some((q, i) => q.up.to !== Number(i < friends())));
  /** 하던 말이 바뀌면 들어가던 몽글을 꺼내 세우고, 오던 놀이는 돌려보낸다 */
  S.halt = () => { gifts.halt(); if (S.look) { S.look = null; show.far(); seat(); } const N = S.now; if (!N) return; S.now = null; N.V.quit(); N.V.lift(); show.far(); N.at.undo(); };
  /** 놀이에서 한 만큼을 적어 둔다. 골목에 보이는 것은 돌아온 다음에 자란다. 장면 판에서 바로 들어가 한 판을 했으면 그 가게도 열린다. 그릇은 여기서만 센다: 부엌에서 맞게 낸 그릇과, 돌아와서 몽글이 먹을 접시(plates) 가운데 많은 쪽이다 */
  const mark = (name, k, plates) => { if (name !== 'kitchen' && !S.open.has(name)) { S.open.add(name); P.on.shop?.(name); } save({ [name]: clamp(Number(k?.full) || 0), bowls: Math.max(plates, name === 'kitchen' ? (k?.bowls ?? []).filter((b) => b?.ok).length : 0) }); };
  /** 돌아온 뒤: 켠 만큼 초롱에 불이 들어오고, 부른 만큼 친구가 는다. 그릇은 몽글이 먹은 다음에 하나씩 쌓인다 */
  async function grow(live) {
    if (shown('road')) for (const [i, l] of lamps.entries()) if (!l.grow.to) { M.feel('up'); l.grow.to = 1; l.grow.kick(3); snd('peg', { rate: 0.9 + i * 0.08 }); await live(wait(0.10)); }
    if (shown('road')) for (const [i, l] of lamps.entries()) if (i < lampsOn() && l.on.to < 1) { M.feel('up'); await stage.ember([M.x + 0.05, 0.62], [l.x, l.y + 0.36 * l.size], 0.34); l.on.to = 1; l.on.kick(7); snd('lamp', { rate: 1 + i * 0.1, gain: 0.8 }); stage.sparks(l.x, l.y + 0.3 * l.size, 5, { up: 0.3, wide: 0.3, life: 0.5, r: 0.007 }); await live(wait(0.05)); }
    if (shown('song')) for (const [i, q] of band.entries()) if (q.up.to !== Number(i < friends())) { q.up.to = Number(i < friends()); if (q.up.to) { snd('pop', { rate: 1 + i * 0.1 }); q.hop.kick(8); notes(1, q.x); await live(wait(0.16)); } }
    await live(wait(0.15));
  }
  /** 빈 그릇 하나가 장독 위에 얹힌다. 넷이 차면 더 쌓이지 않고 달그락거린다. 더 높으면 창문 속 친구들을 가린다 */
  const few = () => Math.min(4, S.marks.bowls);
  function stack(quiet = false) { const n = bowls.length; if (n < few()) { const b = { dx: (n % 2 ? 0.012 : -0.010) * (n > 0), turn: (n % 2 ? -0.05 : 0.04) * (n > 0), grow: spring(quiet ? 1 : 0.6, 4, 0.4), rock: spring(0, 5, 0.25) }; b.grow.to = 1; bowls.push(b); } if (quiet) return; for (const b of bowls) b.rock.kick(12); snd('dish'); }

  // ── 여는 날 ──
  /** 여는 장면의 고비를 아직 못 본 가게. 도중에 글자를 놓았거나 앱을 닫았으면, 조용해졌을 때 처음부터 다시 보여 준다. 고비를 넘기거나 그 가게에 들어가면 지운다 */
  const cut = new Set(), late = () => keep.put('cut', JSON.stringify([...cut])), seen = (name) => { if (cut.delete(name)) late(); };
  const thing = (w) => [P.thing, ...P.side].find((T) => T.word === w && !T.hidden) ?? null;
  /** 북을 만들면: 북이 울릴 때마다 가락이 창으로 날아가고, 창호지에 친구가 하나씩 올라와 춤춘다 */
  const DEBUT = {
    async song(live) {
      const T = thing('북'); M.feel('up'); show.near(SHOPS.song.at, 1.5, 0); captions?.line([['음악', 'хөгжим', 'music']], { key: '*음악' }); sound.say('음악', { from: 'back', late: 0.35 });
      for (let i = 0; i < 4; i += 1) { drum([1, 1, 1.32, 0.9][i], 1.1); if (T) { P.acts.K.hit?.(T); T.kick(-8); } const [x, y] = T ? [T.x.x, T.y.x + 0.5 * T.size.x] : [M.x + 0.2, 0.5]; stage.ember([x, y], [PANE[0] + 0.21, 0.80], 0.40, [6, 4.2, 1.4], 0.22).then(() => { if (S.look !== 'song') return; I.win.kick(4); notes(1); snd('window', { gain: 0.45, rate: 1.1 + i * 0.1 }); if (band[i] && i < 3) { band[i].up.to = 1; band[i].hop.kick(8); } dance(); }); await live(wait(i === 1 ? 0.52 : 0.36)); }
      seen('song'); M.feel('joy'); M.jump(0.12, 5, 0.30); for (let i = 0; i < 6; i += 1) { drum([1.32, 1, 1.32, 1.18, 1.32, 1][i], 0.7); dance(9); notes(1); await live(wait(0.30)); } for (const [i, q] of band.entries()) q.up.to = Number(i < friends()); await live(wait(0.3));
    },
    /** 말을 만들면: 계단에 초롱이 하나씩 내려앉고, 말발굽에서 튄 불티가 아래에서 위로 켜 나간다 */
    async road(live) {
      const T = thing('말'); M.feel('up'); show.near(SHOPS.road.at, 1.5, 0); await live(wait(0.3)); for (const [i, l] of lamps.entries()) { l.grow.to = 1; l.grow.kick(3); snd('peg', { rate: 0.9 + i * 0.08 }); await live(wait(0.10)); } await live(wait(0.18)); snd('neigh', { gain: 0.9 }); captions?.line([['빨리', 'хурдан', 'quick'], ['빨리!', 'хурдан!', 'quick!']], { key: '*빨리빨리' }); sound.say('빨리빨리', { from: 'back', late: 0.62 });
      for (const [i, l] of lamps.entries()) { snd('gallop', { rate: 1 + i * 0.05 }); if (T) T.hop(0.10, 0.24); const [x, y] = T ? [T.x.x - 0.1, T.y.x + 0.06] : [M.x, 0.1]; stage.sparks(x, y, 5, { up: 0.5, wide: 0.5, life: 0.4, r: 0.007 }); stage.ember([x, y], [l.x, l.y + 0.36 * l.size], 0.38, [9, 4.4, 1.2], 0.30).then(() => { if (S.look !== 'road') return; l.on.to = 1; l.on.kick(8); snd('lamp', { rate: 1 + i * 0.1 }); stage.sparks(l.x, l.y + 0.3 * l.size, 5, { up: 0.3, wide: 0.3, life: 0.5, r: 0.007 }); }); await live(wait(0.24)); }
      seen('road'); M.feel('joy'); M.jump(0.12, 2); await live(wait(0.9)); run(live); await live(wait(0.9)); for (const [i, l] of lamps.entries()) l.on.to = Number(i < lampsOn()); await live(wait(0.2));
    },
  };
  /** 열 때가 된 가게 */
  S.due = () => (arcade && !P.asks.on ? ['song', 'road'].find((n) => !S.open.has(n) && P.made.has(SHOPS[n].word)) ?? null : null);
  /** 가게 하나를 연다. 열기 시작한 순간 적어 두어, 도중에 다른 글자를 놓아도 다시 닫히지 않는다 */
  S.debut = async (live, name) => { S.open.add(name); save(); cut.add(name); late(); arcade.warm(name); await live(Promise.all([gifts.tape(), ...['i_chorong', 's_yuzu'].map((n) => art.sheet(art.where(n)).catch(() => {}))])); P.on.shop?.(name); S.look = name; await live(DEBUT[name](live)); S.look = null; show.far(); seat(); P.asks.later(); S.beckon(name); };
  /** 연 가게는 연 모습으로 서 있다 */
  const seat = (now = false) => { const road = S.open.has('road'), song = S.open.has('song'); for (const [i, l] of lamps.entries()) { l.grow.to = Number(road); l.on.to = Number(road && i < lampsOn()); if (now) { l.grow.jump(l.grow.to); l.on.jump(l.on.to); } } for (const [i, q] of band.entries()) { q.up.to = Number(song && i < friends()); if (now) q.up.jump(q.up.to); } };

  // ── 손과 시계 ──
  /** 연 가게를 눌렀으면 들어간다. 아직이면 그 가게를 여는 말을 떠올린다. 답: 가게의 일이었는가 */
  let taps = 0; S.tap = (spot) => { const name = { room1: 'song', stairs: 'road' }[spot]; if (!name || !arcade) return false; const me = taps += 1; if (S.open.has(name)) { P.visit(name); return true; } if (P.asks.on || P.going) return false; const was = P.mark(); clock.wait(0.7).then(() => { if (me === taps && P.mark() === was && !P.off && !P.going && !P.asks.on && !S.open.has(name)) P.take(SHOPS[name].word); }); return false; };      // 그사이 다른 것을 골랐으면 나중에 고른 것이 이긴다
  /** 다가가 있는 동안 누르면 그 가게가 대답한다 */
  S.knock = (name = S.now?.name ?? S.look) => { if (name === 'kitchen') { shop.door?.kick(-4); snd('dish', { gain: 0.5 }); } else if (name === 'song') { drum(1.32, 0.6); dance(9); } else if (name === 'road') run(); };
  /** 아직 안 들어가 본 가게는 이따금 스스로 부른다. 여는 장면이 끊긴 가게도 마저 보여 줄 때까지 부른다 */
  const fresh = () => ['kitchen', 'song', 'road'].filter((n) => (n === 'kitchen' ? shop.open && shop.fed : S.open.has(n)) && (cut.has(n) || !arcade?.best(n))); let quiet = 0, nth = 0, next = null;
  /** 막 열린 가게가 먼저, 하던 일이 끝나자마자 부른다 */
  S.beckon = (name) => { next = name; nth = 0; };
  /** 손님이 무엇을 만지거나 판을 펴 놓은 동안에는 부르지 않는다 */
  S.touch = () => { quiet = next ? 4 : 0; };
  const CALL = { kitchen: () => { shop.door?.kick(-3.4); if (shop.door) shop.door.shake = 0.16; snd('dish', { gain: 0.6 }); shop.smell(4); }, song: () => { drum(1, 0.5); wait(0.24).then(() => drum(1.32, 0.45)); dance(8); notes(2); }, road: () => run((p) => p, 0.12, 10) };
  S.step = (dt) => {
    for (const l of lamps) { l.on.step(dt); l.grow.step(dt); } for (const q of [...band, me]) { q.up.step(dt); q.hop.step(dt); } for (const b of bowls) { b.grow.step(dt); b.rock.step(dt); }
    if (P.going || P.off || S.now || P.asks.on) { S.touch(); return; } quiet += dt; if (quiet >= 2 && quiet - dt < 2 && owed()) { quiet = 0; P.aside(S.home); return; } if (quiet > 5.5 + Math.min(12, nth * 2.5)) { quiet = 0; const all = fresh(); if (all.length) { const name = all.includes(next) ? next : all[nth % all.length]; next = null; if (cut.has(name)) { nth += 1; P.aside((live) => S.debut(live, name)); return; } CALL[name](); if (M.mood === 'look' || M.mood === 'front') { M.q.kick(-4); M.feel('up'); wait(0.9).then(() => { if (M.mood === 'up') M.feel('look'); }); } } nth += 1; }
  };
  S.restore = () => { S.open = new Set(names('shops')); S.marks = past(); cut.clear(); for (const n of names('cut')) if (S.open.has(n)) cut.add(n); next = [...cut][0] ?? null; bowls.length = 0; for (let i = few() - gifts.plates(); i > 0; i -= 1) stack(true); seat(true); for (const n of ['song', 'road']) if (S.open.has(n)) art.want(n === 'song' ? 's_bito' : 'i_chorong'); };      // 아직 못 먹은 접시의 그릇은 먹은 다음에 얹힌다
  S.leave = () => { S.halt(); for (const l of lamps) { l.grow.to = l.on.to = 0; l.grow.jump(0); l.on.jump(0); } for (const q of [...band, me]) { q.up.to = 0; q.up.jump(0); } bowls.length = 0; };
  Object.assign(S, { lamps, band, bowls, seat }); return S;
}
