// 마음대로 노는 자리. 규칙은 하나다: 틀에 있는 말이 곧 가운데 물건이다.
// 바꿔 끼우면 그 자리에서 모습이 바뀌고, 낱자를 떼면 풀려나 옆에 서고, 둘이 나란히 서면 일이 벌어진다. 물건을 끌어 다른 물건이나 친구에게 갖다 대도 된다.
// 말이 안 되는 글자는 덩이가 그 글자로 노래하고, 틀을 뒤집으면 골목이 함께 뒤집히고, 틀을 자꾸 두드리면 물건이 부르는 만큼 커진다.
import { STAGE } from './layout.mjs';
import { SIGNS } from './stage.mjs';
import { WORDS, LIST, JAMO, HANG, LATER, REAL, SCENES, TURNS, known, born } from './words.mjs';
import { meet } from './lines.mjs';
import { doorBear } from './story.mjs';
import { createActs } from './acts.mjs';
import { createAsks } from './asks.mjs';
import { createLump, DYE } from './lump.mjs';
import { createMime } from './mime.mjs';
import { createShop } from './shop.mjs';
import { createShops } from './shops.mjs';
import { createGags } from './gags.mjs';
import { join, split, isVowel, spinWord } from './hangul.mjs';
import { tapSeat } from './letters.mjs';
import { clamp, mix, TAU } from './motion.mjs';

const LUMP = [0, 0.50, 0.78, 0.94], WIDE = { ㅏ: 1.7, ㅗ: -1.5, ㅜ: 0.6 }, TALL = { ㅗ: 1.12, ㅜ: 0.86 }, SOUND = { 불: 'ignite', 물: 'splash', 문: 'plank', 곰: 'bear', 공: 'bounce', 국: 'bubble', 밥: 'plop', 감: 'pop', 밤: 'tick', 무: 'pop', 눈: 'shimmer', 달: 'shimmer', 봄: 'shimmer', 산: 'thud', 돌: 'thud', 북: 'drum', 손: 'seat', 발: 'step', 붓: 'brush', 갓: 'seat', 옷: 'brush', 솜: 'stretch', 말: 'neigh', 소: 'moo', 알: 'plop', 방: 'window', 상: 'plank', 돈: 'coin', 굴: 'stretch', 논: 'splash' };
/** 귀띔이 먼저 권하는 말: 받침만 갈아 끼우면 되는 것부터, 볼 만한 일이 벌어지는 차례 */
export const LEAD = ['밥', '발', '밤', '방', '감', '국', '봄', '북', '눈', '말', '굴', '알', '손', '산', '솜', '소', '옷', '달', '돌', '돈'];
/** 자꾸 부르면: [크기, 목소리 높이]. 부를 때마다 커지다가 골목을 꽉 채우고, 뻥 터져 꼬마가 되었다가 다시 제 크기로 돌아온다 */
export const CALLS = [[1, 1], [1.34, 0.93], [1.80, 0.88], [2.45, 0.82], [0.48, 1.5]];
/** 톡 누르면 일이 벌어질 글자: 새 물건이 나오면 2, 만들어 본 물건이거나 몸짓이 나오는 말이거나 앞으로 말이 될 길이면 1 */
export const heatOf = (parts, letters, made = new Set()) => {
  const out = {}, n = Object.values(parts).filter(Boolean).length, now = parts.a && parts.v ? join(parts.a, parts.v, parts.b ?? '') : null, can = LIST.filter((w) => split(w).every((ch) => !ch || letters.has(ch)));
  for (const ch of letters) {
    const k = isVowel(ch) ? 'v' : tapSeat(parts, ch, known); if (parts[k] === ch) continue; const q = { ...parts, [k]: ch }, w = q.a && q.v ? join(q.a, q.v, q.b ?? '') : null;
    if (w !== now && known(w)) out[ch] = made.has(w) ? 1 : 2; else if ((w !== now && REAL[w]) || (n < 2 && !parts[k] && can.some((o) => { const [a, v, b] = split(o); return (!q.a || q.a === a) && (!q.v || q.v === v) && (!q.b || q.b === b); }))) out[ch] = 1;
  }
  return out;
};
/** 지금 틀에서 그 말까지 몇 번 놓아야 하는가. 떼어 내야만 되는 말은 null */
/** 그 말로 갈 때 다음에 놓을 글자 하나. 빈자리가 먼저고, 다 찼으면 갈아 끼운 것도 진짜 말이 되는 쪽이 먼저다: 밥에서 국까지는 박, 북을 거친다 */
export function nextStep(parts, word) {
  const s = steps(parts, word); if (!s?.length) return null; const empty = s.find(([k]) => !parts[k]); if (empty) return empty;
  const worth = ([k, ch]) => { const q = { ...parts, [k]: ch }, w = q.a && q.v ? join(q.a, q.v, q.b ?? '') : null; return known(w) ? 2 : REAL[w] ? 1 : 0; }; return s.reduce((best, q) => (worth(q) > worth(best) ? q : best));
}
export function steps(parts, word) { const [a, v, b] = split(word); if (!b && parts.b) return null; return ['a', 'v', 'b'].map((k, i) => [k, [a, v, b][i]]).filter(([k, ch]) => ch && parts[k] !== ch); }

/** 놀이가 화면을 맡는 동안 앱이 해 주는 일. 골목만 따로 시험할 때는 아무 일도 하지 않는다 */
const ALONE = { near() {}, far() {}, shoot() {}, rest() {}, wake: async () => {}, tempo() {} };

export function createPlay({ clock, stage, letters, sound, captions, art, yard, keep = { get: () => null, put() {} }, arcade = null, show = ALONE }) {
  const { I, M, bag } = stage, acts = createActs({ clock, stage, sound }), { K } = acts, P = { at: 'play', acts, log: [], on: {}, off: false }, lump = createLump({ stage, sound, clock }), gags = createGags({ clock, stage, sound, K, edge: () => K.edge, guestX: () => P.guestX }), mime = createMime({ stage, sound, clock, lump, letters, unit: (set, size) => unit(set, size), near: () => near(), free: () => !P.asks.on, shape: (T) => shape(T) });
  let voice = { ch: null, long: 0 }, calls = 0, called = -9, wave = 0, nags = 0, rolling = null, tipped = false;
  let turn = 0, seek = null, edge = [-9, 9], C = stage.thing, side = [], home = [STAGE, 0, 1], slots = [[0.72, -0.16, 0.78]], busy = null, idle = 0, held = null, goal = null, dripT = 0, next = 0, chain = 0, crew = 0, owed = 0, last = null; const pranked = new Set();
  const read = (k) => { try { const q = JSON.parse(keep.get(k) ?? '[]'); return Array.isArray(q) ? q : []; } catch { return []; } }, made = new Set(read('made').filter(known)), seen = new Set(read('seen'));
  /** 남아 있는 것에 더해 적는다. 골목을 두 창에 열어 두어도 나중에 적는 쪽이 앞의 것을 지우지 않는다 */
  const note = (k, set) => keep.put(k, JSON.stringify([...new Set([...read(k), ...set])]));
  Object.assign(P, { made, seen, bagged: [] }); Object.defineProperties(P, { aim: { get: () => aim }, thing: { get: () => C }, side: { get: () => side }, busy: { get: () => busy }, turn: { get: () => turn }, seek: { get: () => seek }, held: { get: () => held }, tall: { get: () => tall(letters.parts()) } });
  /** 말이 바뀌면 앞의 흐름은 그 자리에서 끊긴다 */
  const hold = (p, me) => new Promise((ok) => { Promise.resolve(p).then((v) => { if (me === turn) ok(v); }); });
  const base = (T) => T.home[2] * (WORDS[T.word]?.size ?? SCENES[T.pic]?.[1] ?? 1) * T.big, says = (id, o = {}) => sound.say(id, { from: 'say', gain: 0.9, ...o });
  const count = (p) => Object.values(p).filter(Boolean).length;

  /** 곧 만들 말의 그림을 미리 올린다. 글자를 쥐면 그것으로 될 말을, 두 글자가 놓이면 한 글자 남은 말을 부른다 */
  const ready = (w, from = C.word) => { if (SCENES[w]) art.want(SCENES[w][0]); if (!known(w)) return; art.want(WORDS[w].set); art.want((TURNS[`${from}${w}`] ?? born(w))[0]); };
  P.foresee = (ch) => { if (P.off) return; const p = letters.parts(); for (const k of isVowel(ch) ? ['v'] : ['a', 'b']) { const q = { ...p, [k]: ch }; if (q.a && q.v) ready(join(q.a, q.v, q.b ?? '')); } };
  const nearly = (p) => { if (count(p) !== 2) return; for (const w of LIST) if (steps(p, w)?.length === 1) ready(w, null); };

  // ── 물건 ──
  function fresh(at = home) { const T = stage.createThing(at[0], at[1]); T.home = [...at]; T.size.jump(at[2]); T.hidden = true; stage.things.push(T); return T; }
  function drop(T) { T.clear(); T.hidden = true; T.word = null; stage.things = stage.things.filter((o) => o !== T); side = side.filter((o) => o !== T); }
  function rest(T, w) { const W = WORDS[w]; T.word = w; T.half = false; T.bites = null; if (W.set === 'fire' || W.set === 'water') T.play(W.set, { loop: true }); else T.show(W.set, w === '눈' && !T.awake ? 2 : 0); T.mid = W.mid ?? [STAGE, 0.42]; T.open = false; }
  /** 제자리로 돌려보낸다. 벌어진 일의 흔적(탄 자국, 걸친 옷)은 남는다 */
  /** 옆자리에서 화면 밖으로 나가지 않게 제 너비만큼 들여놓는다 */
  const fitHome = (T) => { const i = side.indexOf(T); if (i < 0 || !T.word) return; const [x, y, s] = slots[Math.min(i, slots.length - 1)], z = T.size.to, e = (T.size.to = s * (WORDS[T.word].size ?? 1) * T.big, T.ext()); T.size.to = z; T.home = [clamp(x, K.edge[0] - e[0], K.edge[1] - e[1]), y, s]; };
  function settle(T) {
    if (T.held) return; fitHome(T); if (known(T.word) && T.grow.to < 0.75) { T.grow.hz = 1.3; T.grow.to = 1; } T.z = T.dip = null;      // 밟히거나 눌리거나 녹다가 끊긴 것은 제 키로 돌아온다
    T.string = false; T.jaw = T.mouth = null; T.turn = 0; T.face = 1; const [x, y] = T.home, far = Math.hypot(x - T.x.x, y - T.y.x - T.lift); T.size.to = base(T); if (T.word && (!T.set || T.half)) rest(T, T.word);
    if (far < 0.04 && !T.on) return; T.toss(x, y, { h: 0.12 + far * 0.22, s: 0.30 + far * 0.13, size: base(T) }).then((ok) => { if (ok) { T.kick(-5); sound.play('step'); } });
  }
  /** 줄에 걸린 글자들과, 그것만으로 만들 수 있는 말 */
  const hung = () => new Set(letters.list.map((l) => l.ch)), can = (w) => { const h = hung(); return split(w).every((ch) => !ch || h.has(ch)); };
  /** 국밥집을 열려면 아직 켜야 하는 글자. 몽글의 배가 꼬르륵거리고 간판의 그 글자가 껌벅인다 */
  const lacking = () => (shop.open ? null : ['밥', '국'].find((w) => !made.has(w)) ?? null), blinkSign = () => { const w = lacking(); if (!w || P.asks.on || stage.signs[w].to > 0) return; stage.signs[w].kick(9); clock.wait(0.22).then(() => { if (stage.signs[w].to === 0) stage.signs[w].kick(6); }); sound.play('lamp', { gain: 0.35, rate: 1.5 }); };
  const hungry = () => { const w = lacking(); if (!w) return; sound.play('bubble', { rate: 0.55, gain: 0.8 }); M.q.kick(-7); M.shake = 0.3; M.feel('up'); think(w); blinkSign(); };
  /** 몽글이 떠올린 말(aim). 처음 보는 말은 글자까지 보여 주고, 만들어 본 말은 그림만 보여 스스로 떠올리게 한다. 그 말로 가는 동안에는 걷히지 않고 다음에 놓을 글자가 콩콩 뛴다 */
  let aim = null, aimT = 0, far = 9; const onway = (p, w) => { const q = split(w), n = steps(p, w)?.length ?? 9; return n < far || ['a', 'v', 'b'].every((k, i) => !p[k] || p[k] === q[i]); };
  /** 떠올린 말의 다음 글자: 풍선에서는 그 글자가 뛰고, 틀에는 그 자리가 실땀으로 비치고, 톡 누르면 그리로 앉는다 */
  const guide = () => { const p = letters.parts(), s = aim && nextStep(p, aim); far = (aim && steps(p, aim)?.length) ?? 9; letters.want = s ? [{ slot: s[0], ch: s[1] }] : []; return s?.[0] ?? null; };
  const think = (w, spell = true) => { aim = w; aimT = 9; const next = guide(); stage.think(w && WORDS[w].set, w && spell ? w : null, next); if (w) light(); };
  /** 지금 놓으면 말이 되는 글자를 밝힌다. 몽글이 떠올린 말로 가는 글자가 있으면 그것이 가장 밝다. 받침을 빼거나 틀을 뒤집어 새 말이 되면 받침이나 틀이 까딱인다 */
  function light() { const n = count(letters.parts()), h = n && !P.off ? heatOf(letters.parts(), hung(), made) : {}, g = letters.want[0]; if (n && aim && g) h[g.ch] = 2.5; letters.heat(Object.keys(h).length ? h : null); }
  function heat() { light(); wave = nags = 0; }
  function tease() {
    blinkSign(); const p = letters.parts(), w = letters.word(); if (letters.hot) letters.ripple(); if (!known(w) || P.asks.on) return; const cut = p.b && join(p.a, p.v), turned = spinWord(w);
    if (known(turned) && !made.has(turned)) { letters.nudge(); sound.play('turn', { gain: 0.6, rate: 1.1 }); } else if (known(cut) && !made.has(cut)) { letters.loose = 'b'; clock.wait(1.2).then(() => { if (letters.loose === 'b' && !seek) letters.loose = null; }); }
  }
  /** 가운데 것을 제자리로 부른다. 어디로 날아가던 중이면 거기서 그만둔다 */
  const recall = () => { C.path?.done?.(false); C.path = null; C.unseat(); C.turn = C.lift = 0; C.x.to = C.home[0]; C.y.to = C.home[1]; };
  /** 앞 물건이 덩이로 뭉쳤다가 새 물건으로 펴진다. 까닭이 몸으로 보이는 짝은 따로 지은 변신을 쓴다 */
  async function morph(T, from, to, live) {
    const special = from && TURNS[`${from}${to}`]; T.half = true; T.big = 1; T.awake = T.cold = false; T.bites = null; T.look = null; T.size.to = T.home[2] * (WORDS[to].size ?? 1); T.mid = [STAGE, 0.42]; T.hidden = false;
    if (special) { sound.play('surge', { gain: 0.6 }); T.grow.to = 1; await live(T.play(special[0], { from: special[1], to: special[2], onFrame: special[0] === 'door_bear' ? doorBear(stage, sound, T) : null })); } else {
      if (from) { const [s, a, b] = born(from); if (art.where(s)) { sound.play('stretch', { rate: 1.3, gain: 0.5 }); await live(T.play(s, { from: b, to: a, rate: 2.6 })); } else { T.grow.hz = 5; T.grow.to = 0.3; await live(clock.wait(0.14)); T.grow.hz = 1.3; } }
      const [s, a, b] = born(to); T.grow.to = 1; T.grow.kick(1.2); sound.play('pop', { gain: 0.5, rate: 0.85 }); if (art.where(s)) await live(T.play(s, { from: a, to: b })); else { rest(T, to); T.grow.jump(0.2); T.grow.to = 1; await live(clock.wait(0.30)); }
    }
    rest(T, to); T.kick(-7);
  }
  /** 국, 밥, 공, 방, 옷을 만들면 불티가 날아가 간판의 그 글자가 켜지고, 꺼지지 않고 남는다 */
  async function shine(w) {
    const q = SIGNS[w], s = stage.signs[w]; if (!q || s.to === 1) return; const x = (q[0] + q[1]) / 2, y = (q[2] + q[3]) / 2; if (x < edge[0] || x > edge[1]) { s.to = 1; return; }
    s.to = 0.001; await clock.wait(0.25); await stage.ember([C.x.x, C.y.x + 0.45], [x, y], 0.75); s.to = 1; s.kick(5); sound.play('lamp'); stage.sparks(x, y, 9, { up: 0.3, wide: 0.45, life: 0.6 }); const both = { 국: '밥', 밥: '국', 공: '방', 방: '공' }[w]; if (!both || stage.signs[both].to === 1) {
      sound.play('shimmer', { late: 0.15, gain: 0.9 }); for (const n of [w, both].filter(Boolean)) { stage.signs[n].kick(9); const [a, b, c, d] = SIGNS[n]; stage.sparks((a + b) / 2, (c + d) / 2 - 0.1, 12, { up: 0.5, wide: 0.7, life: 0.9, col: [6, 4.2, 1.4] }); sound.play('coin', { late: 0.12, gain: 0.5, rate: 1.2 }); } I.win.kick(3); I.hill1.kick(2); if (M.mood !== 'cowershut' && !gags.busy) { M.feel('up'); M.jump(0.12, 2); }
    }
  }
  /** 물건마다 제 소리로 인사한다 */
  function greet(T, w = T.word) {
    sound.play(SOUND[w] ?? 'pop', { gain: 0.85 }); const { kin } = WORDS[w], [x, y] = [T.x.x, T.y.x];
    if (w === '불') { stage.sparks(x, y + 0.15, 14, { up: 1.5, wide: 0.5 }); stage.flash.kick(5); } if (w === '물' || w === '논') stage.drops(x, y + 0.2, 8); if (w === '달' || w === '돈') stage.sparks(x, y + 0.3, 8, { up: 0.6, wide: 0.4, col: [6, 4.4, 1.6], r: 0.008 }); if (w === '봄') K.petals(K.mid(T), 7);
    if (w === '국' || w === '밥') T.hot = 6; if (w === '눈') { stage.snow = 0.5; clock.wait(1.6).then(() => { stage.snow = 0; }); } if (kin === 'beast' || kin === 'hand') T.hop(0.09, 0.32); if (w === '공') T.hop(0.20, 0.46); if (w === '돌' || w === '산') M.jump(0.04); if (w === '북') { T.kick(-8); }
  }

  // ── 가방 ──
  /** 제 크기 그대로 폴짝 뛰어 가방 입으로 쏙 빨려 들어가고, 가방이 볼록해진다. 그동안에는 말이 없어 손에 잡히지도, 짝이 되지도 않는다 */
  function stash(T) {
    const w = T.word; side = side.filter((o) => o !== T); loosen(T); if (!w) { drop(T); return; } P.bagged = [w, ...P.bagged.filter((o) => o !== w)]; if (T.hidden || !T.set) { drop(T); return; }
    T.big = 1; T.size.to = base(T); T.word = null; T.string = false; T.z = T.dip = T.jaw = T.mouth = null; T.face = 1; T.turn = 0; T.kick(-7); sound.play('pop', { gain: 0.4, rate: 1.5 }); stage.pack(T, WORDS[w].round ? (T.x.x < bag.x ? -1 : 1) : 0).then(() => drop(T));
  }
  /** 몽글이 가방에서 하나 꺼내 던져 놓는다 */
  async function bring(w, live = (p) => p) {
    P.bagged = P.bagged.filter((o) => o !== w); makeRoom(1); const T = fresh([...slots[0]]); side.unshift(T); lineUp(T); T.x.jump(bag.x + 0.01); T.y.jump(bag.y + 0.18); T.size.jump(0.10); T.word = w; const set = WORDS[w].set, pack = art.where(set); if (pack) await art.sheet(pack).catch(() => {});
    if (!stage.things.includes(T)) return null; rest(T, w); fitHome(T); T.hidden = true; if (!gags.busy) M.feel('look'); for (let i = 0; i < 3; i += 1) { bag.q.kick(i % 2 ? 22 : -20); bag.roll = [0.13, -0.15, 0.09][i]; sound.play('seat', { rate: 1.3 + i * 0.12, gain: 0.45 }); await live(clock.wait(0.13)); } bag.roll = 0; if (!stage.things.includes(T)) return null; T.hidden = false; bag.q.kick(46); M.feel('joy'); M.jump(0.07); sound.play('pop'); stage.tufts(bag.x, bag.y + 0.26, 4, [0.95, 0.60, 0.10], false, 1.0, 0.05); await live(T.toss(T.home[0], T.home[1], { h: 0.55, s: 0.56, size: base(T), z: T.home[1] - 0.05 })); T.kick(-7); sound.play(WORDS[w].round ? 'bounce' : 'step'); return T;
  }
  const lineUp = (skip) => side.forEach((T, i) => { T.home = [...slots[Math.min(i, slots.length - 1)]]; if (T !== skip) settle(T); });
  const makeRoom = (n) => { const max = P.asks.on ? 0 : slots.length; while (side.length > Math.max(0, max - n)) stash(side.at(-1)); };

  // ── 말이 바뀔 때 ──
  function sweep() { for (const T of [...side]) if (!T.word) drop(T); }
  /** 가방에서 나오다 끊긴 것, 장난에 가려진 채 끊긴 것은 도로 가방에 넣는다 */
  const lostOnes = () => { for (const T of [...side]) if (T.word && (T.hidden || !T.set)) { P.bagged = [T.word, ...P.bagged.filter((o) => o !== T.word)]; drop(T); } };
  /** 말을 만든 값: 간판이 켜지고 새 낱자가 들어온다. 그림이 다 펴진 다음에 치르지만, 펴지는 중에 다음 글자를 놓아도 떼이지 않는다 */
  let owe = null; const pay = () => { const f = owe; owe = null; if (!P.off) f?.(); };
  /** 하던 일을 끊고 흔적을 거둔다. 글자가 바뀌어 가운데 것을 곧 새로 차릴 참이면(own) 그것은 부른 쪽에 맡긴다 */
  function halt(own = false) { pay(); pair = false; free(); shops.halt(); shop.halt(); gags.stop(); lostOnes(); lump.quiet(C); mime.quiet(C); letters.loose = null; unroll(); bag.roll = 0; if (busy) { const { m, A, B } = busy; busy = null; acts.stop(m, A, B); } acts.done(); sweep(); while (side.length > slots.length) stash(side.at(-1)); stage.dark.to = 0; stage.stars.to = 0; stage.snow = 0; if (dusk) { dusk = P.night = false; C.hidden = !C.set; C.grow.to = 1; } if (!P.asks.on) M.walk(-0.615, 0.03); if (!own) mend(); }
  /** 말이 덩이로 풀리다가 다른 손짓에 끊겼으면 마저 풀어 놓는다. 틀에 글자가 있으면 그 글자를 말하는 덩이가, 없으면 빈자리가 남는다 */
  function mend() {
    if (P.off) return; if (C.word && C.half) { recall(); C.bare(); rest(C, C.word); C.size.to = base(C); C.grow.hz = 1.6; C.grow.to = 1; C.hidden = false; C.kick(-7); return; } if (C.word || C.pic || known(letters.word())) return; if (!count(letters.parts())) { C.clear(); C.hidden = true; return; } if (C.set === 'dung') return; const { load } = C; recall(); C.bare(); C.load = load; lump.wake(C); shape(); C.hidden = false;
  }
  /** 골목을 꽉 채운 것에 밀려 몽글이 벽에 납작하게 끼인다. 풀려나면 펴진다 */
  let stuck = false;
  const squeeze = () => { stuck = true; M.walk(Math.max(-0.86, K.edge[0] + 0.13), 0.02); M.fat.to = 0.50; M.flat.to = 1.20; M.flat.kick(5); M.feel('wow'); says('m-gasp', { late: 0.10 }); for (const T of side) T.hop(0.20, 0.36); }, free = () => { if (!stuck) return; stuck = false; M.fat.to = M.flat.to = 1; M.fat.kick(5); M.walk(-0.615, 0.03); };
  /** 뻥 터진 바람에 몽글이 공중제비를 돈다 */
  const tumble = () => { M.walk(-0.615, 0.02); M.jump(0.42, 1, 0.62); const t0 = clock.t; clock.until(() => { const k = Math.min(1, (clock.t - t0) / 0.58); if (gags.busy || P.off || rolling) return true; M.roll = k < 1 ? TAU * k : 0; return k >= 1; }); };
  /** 틀에서 낱자를 떼면 만들었던 것이 풀려나 옆자리로 뛰어간다 */
  function release() { if (!C.word) return; const T = C; makeRoom(1); T.met = 0; if (P.asks.on) { stash(T); } else { side.unshift(T); lineUp(); } C = fresh(); stage.thing = C; sound.play('pop', { rate: 0.9 }); }
  /** 하던 일이 겉모습을 바꿔 놓은 물건(식은 국, 탄 옷, 물이 된 눈)은 옆에 두지 않고 가방에 넣는다 */
  const spent = (T) => T.word && (T.paint || T.tint || T.cold || !T.set);
  const swap = () => { for (const T of [...side]) if (spent(T)) { T.cold = false; stash(T); } };
  /** 먹히거나 걸쳐 없어진 것. 빈자리를 한 박자 보인 다음, 틀에 그 말이 그대로 있으면 글자들이 환해지고 거기서 날아오른 불티가 닿은 자리에 다시 돋는다. 옆에 섰던 것은 틀에 없는 말이라 가방으로 돌아간다 */
  function sprout(T) {
    const w = T.word; if (T !== C) { P.bagged = [w, ...P.bagged.filter((o) => o !== w)]; drop(T); lineUp(); return; } K.regrow(T); rest(T, w); T.hidden = true; const gone = () => P.off || T.word !== w || !T.hidden || !stage.things.includes(T);
    clock.wait(0.55).then(() => { if (gone()) return null; letters.cheer(0.8); sound.play('ember', { gain: 0.7 }); return stage.ember([letters.hoop.x, letters.hoop.y + letters.hoop.D * 0.42], [T.home[0], T.home[1] + 0.10], 0.46); }).then(() => { if (gone()) return; T.hidden = false; T.grow.jump(0.05); T.grow.hz = 2.6; T.grow.to = 1; T.kick(-5); sound.play('pop', { rate: 1.2, gain: 0.6 }); stage.sparks(T.x.x, T.y.x + 0.08, 7, { up: 0.6, wide: 0.5, life: 0.6, col: [6, 4.2, 1.4], r: 0.008 }); });
  }
  /** 장난을 마친 물건을 제자리로 돌려보낸다. gone이면 먹히거나 걸쳐 없어진 것이다 */
  const back = (T, gone) => { if (!stage.things.includes(T) || !T.word) return; T.mouth = null; if (gone) sprout(T); else settle(T); }; K.back = (T) => back(T, true);
  /** 물건을 친구에게 보내 장난을 벌인다 */
  P.prank = (T, A, gone = null) => { think(null); T.big = 1; P.log.push({ t: clock.t, prank: T.word, who: A.set }); return gags.play(T, A, gone ? (X, eaten) => { if (eaten) gone(); back(X, eaten); } : back); };
  /** 첫 닿소리마다 양모의 빛깔이 다르고, 홀소리마다 몸의 꼴이 다르다. ㅏ는 옆으로 벌어지고 ㅗ는 위로 솟고 ㅜ는 아래로 가라앉아, 말할 때의 입과 같은 쪽으로 움직인다 */
  const dye = (p) => { const c = DYE[p.a]; C.paint = c ? [...c, 0.55] : null; C.fat.to = WIDE[p.v] ?? 0; }, tall = (p) => LUMP[count(p)] * (TALL[p.v] ?? 1);
  /** 작은 그림 하나를 긴 변이 size가 되게 걸친다. 밑동이 붙은 자리에 온다 */
  const unit = (set, size) => { const k = art.sets[`i_${set}`] ? `i_${set}` : set, f = art.sets[k]?.f[0]; if (!f) { art.want(k); return null; } return { set: k, s: size / Math.max(f[5] - f[4], f[7] - f[6]), pivot: [(f[4] + f[5]) / 2, f[6] + 0.05 * (f[7] - f[6])] }; };
  /** 셈하는 말이 세는 것: 머리에 인 것, 옆에 선 것, 방금 만든 것의 차례 */
  const near = () => C.load ?? WORDS[side.find((T) => T.word && !T.hidden)?.word]?.set ?? WORDS[last]?.set ?? 'gam';
  /** 말이 안 되는 글자의 덩이는 바로 앞에 만들었던 것을 머리에 이고 있다. 무엇이 바뀌어 이렇게 되었는지 보이고, 노래하는 동안 함께 들썩인다 */
  const carry = () => { if (!C.load || C.set !== 'dung' || C.deco.some((d) => d.kind === 'load')) return; const u = unit(C.load, 0.30); if (u) C.wear({ kind: 'load', ...u, at: [STAGE, 0.50] }); };
  /** 덩이의 크기와 키와 폭과 빛깔을 지금 틀에 놓인 글자에 맞춘다. 가방에 들어가느라 작아졌거나 목이 늘어났다가 끊겨도 여기서 돌아온다 */
  const shape = (T = C, top = true) => { T.size.to = base(T); if (T.pic) return; const p = letters.parts(); dye(p); T.grow.hz = 2.8; T.grow.to = tall(p); if (top) carry(); };
  /** 말이 되기 전: 글자가 모일수록 덩이가 자라고, 놓은 글자를 제 입으로 말한다. 셋을 채웠는데 말이 아니면 그 글자로 노래한다 */
  async function grope(parts, how) {
    const n = count(parts), ch = parts.a && parts.v ? join(parts.a, parts.v, parts.b ?? '') : null, was = C.set === 'dung', had = C.word ?? C.pic, at = C.pic && /_in$/.test(C.set ?? '') ? C.i : null, load = had ? (WORDS[had]?.set ?? SCENES[had][0]) : C.load; nearly(parts); const me = turn += 1, live = (p) => hold(p, me); halt(true); C.word = C.pic = null; C.big = 1; side.forEach(settle); captions?.hide(); heat();
    if (had) { C.bare(); C.load = load; const [s, a, b] = born(had); if (art.where(s)) await live(C.play(s, { from: at ?? b, to: a, rate: 2.6 })); }
    if (!n) { lump.feel('shut', 'm', 0.4); C.grow.hz = 3; C.grow.to = 0.02; await live(clock.wait(0.2)); C.clear(); C.hidden = true; return; }
    recall(); if (!was) { const small = C.hidden || !C.set; C.bare(); lump.wake(C); if (small) C.grow.jump(0.08); } C.load = load; shape(); C.hidden = false; C.kick(n > 1 ? -9 : -5); sound.play('gulp', { gain: 0.35, rate: 1.7 - n * 0.22 });
    if (how === 'lifted') { lump.feel('wide', 'o', 0.5); return; } if (voice.ch) { lump.chomp(C); lump.talk(voice.ch, voice.long, 0.07); } if (n === 1) return; await live(clock.wait(Math.max(0.35, voice.long + 0.12)));
    if (!ch) return; const real = REAL[ch]; if (real) { captions?.line([[ch, ...real]], { key: ch }); letters.cheer(); sound.play('shimmer', { gain: 0.5 }); if (n === 2 && Object.keys(letters.hot ?? {}).length) await live(clock.wait(0.8)); M.feel('look'); P.log.push({ t: clock.t, real: ch }); if (!(await live(act(ch, live)))) await live(lump.nod(C, live)); return; }
    if (n < 3) return; P.log.push({ t: clock.t, sing: ch }); await live(lump.sing(C, ch, live)); M.feel('joy'); await live(clock.wait(0.6)); M.feel('look'); tease();
  }
  /** 짝은 없어도 진짜 있는 말: 금빛이 터지고, 제 그림이 있으면 그 모습으로 서서, 한 번 논다 */
  async function act(ch, live) { stage.sparks(C.x.x, C.y.x + 0.28, 16, { up: 1.0, wide: 0.6, life: 0.8, col: [6, 4.2, 1.2], r: 0.009 }); if (SCENES[ch] && C.pic !== ch && !(await live(unfold(C, ch, live)))) return false; return live(mime.play(C, ch, live)); }
  /** 덩이가 제 그림으로 펴진다. 옆에 서거나 들려 다니지는 않고, 글자가 바뀌면 도로 덩이가 된다 */
  async function unfold(T, ch, live) {
    const [set, , mid] = SCENES[ch], pack = art.where(set); if (!pack) return false; await live(art.sheet(pack).catch(() => {})); if (!art.sets[set]) return false;
    T.bare(); T.look = null; T.pic = ch; T.mid = [...mid]; T.size.to = base(T); T.grow.hz = 1.6; T.grow.to = 1; T.grow.kick(1.2); T.kick(-6); sound.play('pop', { gain: 0.5, rate: 0.85 }); const [s, a, b] = born(ch); await live(T.play(s, { from: a, to: b })); mime.stand(T); T.kick(-7); return true;
  }
  async function create(word) {
    const me = turn += 1, live = (p) => hold(p, me), from = C.word ?? C.pic, first = !made.has(word), late = owed; halt(true); C.bare(); C.word = last = word; C.pic = null; C.tale = new Set(); C.hidden = false; letters.cheer(); calls = 0; slept = false; heat(); swap(); for (const T of [...side]) if (T.met > 1) stash(T); side.forEach(settle); if (!P.asks.on) owed += 1; recall(); C.grow.hz = 1.6;
    P.log.push({ t: clock.t, make: word, first }); made.add(word); note('made', made); P.on.made?.(word, first); P.asks.made(); for (const T of side) hear(word, T.word); if (starved()) hear('국', '밥'); owe = () => { shine(word); if (first) P.more(); };
    if (word === '곰') art.want('bear_hug'); captions?.line([[word, WORDS[word].mn, WORDS[word].en]], { key: word }); M.feel(from ? 'wow' : 'look'); await morph(C, from, word, live);
    greet(C); pay(); if (first) { I.hill1.kick(1.6); I.hill2.kick(2.2); M.feel('joy'); M.jump(0.08, 1); } else M.feel('look');
    const mate = P.asks.on || side.length ? null : partner(word); if (mate) { art.want(WORDS[mate].set); hear(word, mate); } await live(clock.wait(first ? 0.75 : 0.5)); if (P.asks.on) { await P.asks.judge(C, live); await live(feast(live)); return; } if (await live(feast(live)) || await live(debut(live))) { await live(clock.wait(0.4)); tease(); if (P.asks.due()) P.asks.enter(); return; } if (P.asks.due(1)) { P.asks.enter(); return; }
    // 옆에 선 것이 있으면 곧바로 만난다. 혼자면 장난부터 건다. 앞말이 아무도 못 만나고 지나갔으면(빨리 노는 사람) 이번에는 바로 만나게 한다
    await live(quiet()); if (!side.length && !late && (!pranked.has(word) || letters.rnd() < 0.34)) { pranked.add(word); await live(P.prank(C, M)); await live(clock.wait(0.35)); }
    await meetNext(live, 0, mate); tease(); if (P.asks.due()) { await live(clock.wait(0.9)); P.asks.enter(); }
  }
  /** 국과 밥을 둘 다 만들었는데 몽글이 아직 한 그릇을 못 먹었는가 */
  const starved = () => !shop.fed && !P.asks.on && made.has('국') && made.has('밥');
  /** 손님이 화면을 벗어났는가 */
  const alone = () => { const G = stage.guest; return G.hidden || G.x > K.edge[1] + 0.28 || G.x < K.edge[0] - 0.28; };
  /** 국과 밥이 만나 국밥이 되고, 국밥집이 열리고, 몽글이 그 국밥을 먹는다. 빨리 노는 사람이 도중에 다음 글자를 놓았으면 새 말 뒤에 이어진다: 문이 아직이면 처음부터, 문은 열렸는데 못 먹었으면 들어가서 먹는다 */
  async function feast(live) {
    if (!starved()) return false; hear('국', '밥'); const s = stage.signs, t0 = clock.t; for (const w of ['국', '밥']) if (s[w].to === 0) shine(w); await live(clock.until(() => s.국.to === 1 && s.밥.to === 1)); await live(clock.wait(0.30)); await live(clock.until(() => alone() || clock.t - t0 > 12)); await live(quiet()); if (!starved()) return false;      // 부탁이 막 끝났으면 손님이 떠난 다음에
    if (shop.open) await live(shop.eat(live)); else { const soup = await live(mingle(live)); await live(shop.opening(live, soup)); } idle = 0; return true;
  }
  /** 간판의 그 글자가 반짝 하고 그릇 하나를 뚝 떨어뜨린다. 둘째 그릇(over)은 자리로 내려오지 않고 간판 앞에서 부풀었다가 국으로 곧장 뛰어든다 */
  async function serve(o, live, over = false) {
    const [x0, x1, y0] = SIGNS[o], x = (x0 + x1) / 2, pack = art.where(WORDS[o].set); if (pack) await live(art.sheet(pack).catch(() => {})); if (!over) makeRoom(1); const T = fresh([...slots[0]]); if (over) side.push(T); else side.unshift(T); lineUp(T); rest(T, o); fitHome(T); T.x.jump(x); T.y.jump(y0 - 0.06); T.size.jump(0.12); P.bagged = P.bagged.filter((q) => q !== o);
    stage.signs[o].kick(11); sound.play('pop', { rate: 1.2 }); stage.sparks(x, y0, 10, { up: 0.3, wide: 0.5, life: 0.6 }); M.feel('up'); if (over) { T.z = -0.3; T.size.to = base(T) * 0.62; await live(clock.wait(0.26)); return T; }
    await live(T.toss(T.home[0], T.home[1], { h: 0.05, s: 0.46, size: base(T), z: T.home[1] - 0.05 })); T.kick(-10); sound.play('dish'); await live(clock.wait(0.14)); return T;
  }
  /** 두 그릇이 함께 내려오는 동안에는 자리가 하나뿐인 화면에서도 둘이 나란히 있다 */
  let pair = false;
  /** 국과 밥이 만난다. 가운데에 선 것이 국이나 밥이면 짝만 내려오고, 다른 말이면 두 그릇이 다 내려온다. 국밥이 된 그릇을 돌려준다 */
  async function mingle(live) {
    const o = { 국: '밥', 밥: '국' }[C.word], mate = (w) => side.find((q) => q.word === w); if (o) { const T = mate(o) ?? await live(serve(o, live)); await live(quiet()); await live(encounter(C, T)); return [T, C].find((q) => q.word === '국') ?? null; }
    const soup = mate('국') ?? await live(serve('국', live)), rice = mate('밥') ?? await live(serve('밥', live, pair = true)); await live(quiet()); await live(encounter(rice, soup)); pair = false; return soup.word === '국' ? soup : null;
  }
  /** 북을 만들면 창문이, 말을 만들면 계단이 열린다. 손님이 와 있으면 떠난 다음에 */
  async function debut(live) { const name = shops.due(); if (!name) return false; await live(clock.until(alone)); await live(quiet()); if (shops.due() !== name) return false; await live(shops.debut(live, name)); idle = 0; return true; }
  /** 가게가 미뤄 둔 일을 조용한 때에 한다 */
  P.aside = (go) => { const me = turn += 1, live = (p) => hold(p, me); follow((async () => { await live(clock.until(alone)); await live(quiet()); await live(go(live)); idle = 0; })()); };
  /** 문을 누르면 부엌으로 들어간다. 놀이를 못 열 때는 전처럼 먹고 나온다 */
  P.dine = () => { if (arcade) { P.visit('kitchen'); return; } if (P.off || shop.inside) return; if (P.asks.on) { shop.door.kick(-5); sound.play('shut', { gain: 0.6 }); return; } start((live) => shop.eat(live)); };
  /** 가게에 다녀온다. 부탁하러 온 친구가 있으면 그 자리에서 기다렸다가, 돌아오면 다시 부탁한다. 그 친구가 바라던 것을 만들자마자 나갔던 것이면 돌아와서 받아 본다 */
  P.visit = (name) => { if (P.off || shops.now?.name === name || !arcade) return; start(async (live) => { P.asks.rush(); await shops.visit(name, live); if (!P.asks.here) return; if (P.asks.wants().includes(C.word)) await live(P.asks.judge(C, live)); else P.asks.repeat(); }); };
  /** 하던 것을 거두고 새 일을 시작한다. 틀로 날아가던 글자는 바로 앉혀서 말까지 바꿔 놓고 간다. 뒤늦게 앉으면 방금 시작한 일을 끊고, 줄로 돌려보내면 그 글자에 밀려난 자리가 빈다 */
  const start = (go) => { letters.land(); const me = turn += 1, live = (p) => hold(p, me); halt(); seek = goal = null; think(null); if (C.word) settle(C); side.forEach(settle); idle = 0; follow(go(live).then(() => { idle = 0; })); };
  /** 글자나 틀을 쥐고 고르는 중이거나 놓은 글자가 앉으러 가는 중이면 새 일을 벌이지 않고 기다린다. 막 시작한 문장이 다음 글자에 끊기지 않는다 */
  const flying = (l) => l.state === 'seat' && !l.land, quiet = P.quiet = () => clock.until(() => !letters.held && !letters.press && !letters.hoop.hold && !held && !letters.list.some(flying));
  /** 지금 고른 것과 틀에 놓인 것의 표. 달라졌으면 그사이 손님이 무엇을 했다 */
  P.mark = () => `${turn} ${Object.values(letters.parts()).join('')} ${Boolean(letters.held || held)}`;
  /** 혼자면 몽글이 가방에서 아직 안 만나 본 짝을 던져 놓고, 옆에 있으면 그것과 만난다 */
  async function meetNext(live, k, mate = null) {
    await live(quiet()); if (!C.word) return; const news = () => side.filter((T) => T.word && !C.tale?.has(T.word)); if (!news().length) { const w = mate ?? partner(C.word); if (!w) return; hear(C.word, w); await live(clock.wait(0.15)); await live(bring(w, live)); await live(clock.wait(0.18)); await live(quiet()); }
    const all = news(), S = all[k % all.length]; if (S?.word && C.word) await live(encounter(C, S));
  }
  const key = (a, b) => meet(a, b)?.key;
  /** 곧 만날 둘의 문장을 미리 받아 둔다. 자막과 목소리가 함께 시작한다 */
  const hear = (a, b) => { const m = a && b ? meet(a, b) : null; if (m) sound.ready?.(m.text); };
  function partner(w) { const all = [...new Set([...P.bagged, ...made])].filter((o) => o !== w && meet(w, o) && !C.tale?.has(o)), news = all.filter((o) => !seen.has(key(w, o))); let from = news.length ? news : all; const old = from.filter((o) => o !== P.bagged[0]); if (old.length) from = old; return from[Math.floor(letters.rnd() * from.length)] ?? null; }
  /** 둘이 만난다: 자막과 목소리와 움직임이 한꺼번에 시작한다 */
  async function encounter(X, Y) {
    const m = meet(X.word, Y.word); if (!m) return false; for (const T of [X, Y]) if (T.big !== 1) { T.big = 1; T.size.to = base(T); } const A = m.a === X.word ? X : Y, B = A === X ? Y : X, first = !seen.has(m.key); unroll(); busy = { m, A, B }; idle = owed = 0; Y.met = (Y.met ?? 0) + 1; for (const [T, o] of [[X, Y], [Y, X]]) (T.tale ??= new Set()).add(o.word); if (first) { seen.add(m.key); note('seen', seen); }
    P.log.push({ t: clock.t, meet: m.key, first, text: m.text }); captions?.line(m.parts, { key: m.text }); sound.speak?.(m.text, { late: 0.05 }); M.feel('look'); const ok = await acts.play(m, A, B); if (!ok) return false; busy = null; acts.done(); sweep(); P.on.met?.(m, first); idle = 0; if (C.word) M.feel('front'); return true;
  }
  /** 틀을 톡 치면 말을 다시 부른다. 부를 때마다 커져 골목을 꽉 채우다가 뻥 터져 꼬마가 된다. 먹혀 없어졌으면 다시 돋는다. 부르기를 멈추면 제 크기로 돌아와 다음 것과 만난다 */
  async function again() {
    const w = letters.word(); if (!known(w)) return; const me = turn += 1, live = (p) => hold(p, me), lost = !C.word; halt(); side.forEach(settle); idle = 0; called = clock.t; if (w === '밤' && !lost && !P.asks.on && !slept) { slept = true; await nightfall(live); return; }
    const last = CALLS.length - 1; calls = lost ? 0 : (calls + 1) % CALLS.length; const [z, rate] = CALLS[calls]; sound.say(w, { rate }); captions?.line([[w, WORDS[w].mn, WORDS[w].en]], { key: w }); P.log.push({ t: clock.t, call: w, big: z });
    if (lost) { C.word = w; C.bare(); C.big = 1; C.x.jump(C.home[0]); C.y.jump(C.home[1]); C.grow.jump(0.1); await morph(C, null, w, live); greet(C); } else {
      const [s, i] = [C.set, C.i]; C.bare(); C.show(s, i); rest(C, w); C.big = z; settle(C); C.size.to = base(C); C.size.kick(z > 1 ? 3 : -4); C.kick(z > 1 ? 9 : -9);
      if (calls === last) { sound.play('pop', { rate: 0.6 }); sound.play('thud', { rate: 0.8 }); sound.play('surge', { rate: 1.8, gain: 0.5 }); stage.steam(C.x.x, C.y.x + 0.6, 16, { size: 0.62, spread: 0.55 }); stage.tufts(C.x.x, C.y.x + 0.7, 26, [0.95, 0.88, 0.80], false, 3.4, 0.4); stage.flash.kick(4); bag.q.kick(60); M.feel('wow'); tumble(); C.hop(0.55, 0.62, 1); }
      else if (calls) { sound.play('stretch', { rate: 1.1 - calls * 0.17 }); sound.play('thud', { rate: 1.3 - calls * 0.23, gain: 0.3 + calls * 0.23, late: 0.08 }); M.feel(calls > 1 ? 'cower' : 'wow'); bag.q.kick(calls * 14); if (calls === last - 1) squeeze(); else if (calls > 1) { stuck = true; M.jump(0.05, 1, 0.24, -0.03); for (const T of side) T.hop(0.06 * calls, 0.28); } } else { greet(C); M.feel('front'); if (!C.hopping) C.hop(0.08, 0.3); }
    }
    await live(clock.wait(0.55)); if (P.asks.on) { C.big = 1; C.size.to = base(C); free(); await P.asks.judge(C, live); return; } await live(clock.wait(1.5)); await live(quiet()); free(); if (C.big !== 1) { C.big = 1; C.size.to = base(C); C.kick(-6); sound.play('stretch', { rate: 1.3, gain: 0.5 }); calls = 0; await live(clock.wait(0.5)); } next += 1; await meetNext(live, next);
  }
  /** 밤은 먹는 밤이고 깜깜한 밤이다: 밤알이 쏙 사라지고, 골목의 불이 하나씩 꺼지고, 별이 돋고, 몽글이 잔다. 날이 밝으면 밤알이 돌아온다 */
  let slept = false, dusk = false;
  async function nightfall(live) {
    sound.say('밤', { rate: 0.94 }); captions?.line([['밤', 'шөнө', 'night']], { key: '밤' }); P.log.push({ t: clock.t, night: true }); C.big = 1; C.size.to = base(C); C.grow.hz = 3.4; C.grow.to = 0.02; sound.play('pop', { rate: 1.2, gain: 0.6 }); stage.tufts(C.x.x, C.y.x + 0.2, 6, [0.42, 0.26, 0.18], false, 1.4); M.feel('up');
    P.night = dusk = true; stage.dark.to = 1.5; stage.dark.kick(5); stage.stars.to = 1; stage.stars.kick(4); for (let i = 0; i < 4; i += 1) sound.play('lamp', { late: 0.16 * i, gain: 0.6, rate: 1.1 - i * 0.12 }); sound.play('shimmer', { late: 0.5, gain: 0.8 }); await live(clock.wait(1.3)); C.hidden = true;
    M.feel('cowershut'); for (let i = 0; i < 3; i += 1) { M.q.kick(-3); sound.play('purr', { gain: 0.8, rate: 0.9 }); stage.steam(M.x + 0.12, M.y + 0.46, 1, { size: 0.15, spread: 0.01, rise: 0.34, life: 1.7 }); await live(clock.wait(0.72)); }
    P.night = false; stage.dark.to = 0; stage.stars.to = 0; sound.play('lamp'); sound.play('lamp', { late: 0.15, rate: 1.2 }); M.feel('front'); await live(clock.wait(0.45)); captions?.line([['밤', WORDS.밤.mn, WORDS.밤.en]], { key: '밤' }); sound.say('밤'); dusk = false; C.hidden = false; C.grow.hz = 1.6; C.grow.to = 1; C.grow.kick(3); greet(C); C.kick(-8); M.feel('joy'); await live(clock.wait(0.9)); next += 1; await meetNext(live, next);
  }

  /** 지금 벌어지는 일이 이어지는 중인가(끝까지 보는 로봇과 영상 도구가 기다린다). 한 차례에 여럿이 함께 가면 모두 끝나야 끝난 것이다 */
  const follow = (p) => { if (chain !== turn) { chain = turn; crew = 0; } const id = chain; crew += 1; Promise.resolve(p).finally(() => { if (chain === id && (crew -= 1) === 0) chain = 0; }); return p; }; Object.defineProperty(P, 'going', { get: () => (chain !== 0 && chain === turn) || Boolean(rolling && !letters.hoop.nudge) });
  /** 쥐고 있던 것이 다른 것으로 바뀌거나 가방으로 가면 손에서 빠져나온다 */
  const loosen = (T) => { if (held?.T !== T) return; T.held = false; T.z = null; T.lean.to = 0; held = null; yard.let(); };
  let told = null;
  P.change = (word, parts, how) => { if (P.off) return; idle = 0; told = how === 'lifted' ? null : word; loosen(C); if (seek && word === seek && how !== 'lifted') seek = null; if (aim && word !== aim && (seek || onway(parts, aim))) { aimT = 9; stage.wish.next = guide(); } else think(null); goal = seek ?? aim; letters.loose = null; if (how === 'lifted') { if (C.word) { turn += 1; halt(); release(); } grope(parts, how); return; } follow(known(word) ? (word !== C.word ? create(word) : again()) : grope(parts, how)); voice = { ch: null, long: 0 }; };
  /** 방금 놓은 글자의 소리와 그 길이: 덩이의 입이 여기에 맞춰 움직인다 */
  P.said = (ch, long) => { voice = { ch, long: long || 0.4 }; };
  /** 떼어 낸 받침이 줄로 돌아갔는데 남은 것만으로 말이 되면(물에서 ㄹ을 떼면 무, 삼에서 ㅁ을 떼면 사) 그 말이 된다 */
  let landing = 0; P.homed = () => { landing = 0.16; };      // 말은 늘 걸음(P.step) 안에서 바뀐다. 약속 뒤에서 바꾸면 막 이어지려던 앞 흐름과 한순간에 엇갈린다
  function left(dt) { if (landing <= 0) return; landing -= dt; if (landing > 0) return; const w = letters.word(); if (letters.held || w === told || w === C.word || !(known(w) || REAL[w])) return; if (known(w)) sound.say(w); else voice = { ch: w, long: sound.say(w) || 0.4 }; P.change(w, letters.parts(), 'home'); }
  P.tap = () => { if (!P.off) follow(known(letters.word()) ? again() : hum()); };
  /** 덩이를 누르거나 틀을 톡 치면 그 글자를 다시 부른다 */
  async function hum() {
    const p = letters.parts(), n = count(p); if (!n || C.word) return; const me = turn += 1, live = (q) => hold(q, me), ch = p.a && p.v ? join(p.a, p.v, p.b ?? '') : join(p.a ?? 'ㅇ', p.v ?? 'ㅡ', p.b ?? ''); halt(); side.forEach(settle); recall(); idle = 0; C.kick(-13); sound.play('stretch', { rate: 1.5, gain: 0.5 });
    if (n === 3 && !REAL[ch]) { await live(clock.wait(0.12)); await live(lump.sing(C, ch, live)); return; } const long = sound.say(ch, { rate: 1.16, late: 0.05 }) || 0.4; lump.talk(ch, long, 0.05); if (REAL[ch]) captions?.line([[ch, ...REAL[ch]]], { key: ch }); await live(clock.wait(long + 0.1)); if (REAL[ch] && await live(act(ch, live))) return; if (letters.rnd() < 0.5) await live(lump.giggle(C, live, 0.4)); tease();
  }

  // ── 뒤집기: 틀을 돌리면 골목에 선 것이 모두 함께 구른다 ──
  const rollers = () => [M, stage.guest].filter((A) => !A.hidden && !gags.busy);
  function unroll() { if (!rolling) return; rolling = null; for (const A of [M, stage.guest]) A.roll = 0; bag.roll = 0; for (const T of stage.things) T.turn = 0; }
  P.roll = (a) => {
    if (P.off || (Math.abs(a) < 0.02 && !rolling)) return; if (!rolling) { if (busy && Math.abs(a) < 0.6) return; if (busy || gags.busy || C.path) { turn += 1; halt(); side.forEach(settle); if (C.word) settle(C); } rolling = { tip: false, t: clock.t }; } a *= clamp((clock.t - rolling.t) / 0.12);      // 만나는 중에 까딱인 것은 못 본 체하고, 크게 돌리면 하던 일을 멈추고 함께 구른다
    for (const T of stage.things) if (T.set && !T.on && !T.path && !T.shop) { T.turn = a; if (T.set === 'dung') { T.mid = [STAGE, 0.27]; lump.feel(Math.abs(a) > 1 ? 'wide' : 'open', Math.abs(a) > 1 ? 'o' : null, 0.2); } } for (const A of rollers()) A.roll = a; bag.roll = a; const up = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > 2.2;
    if (up && !rolling.tip) { rolling.tip = true; if (rollers().length) { M.feel('wow'); says('m-gasp'); } const all = [...made].filter((w) => w !== '불').sort(() => letters.rnd() - 0.5).slice(0, 7).map((w) => `i_${WORDS[w].set}`); all.forEach((n, i) => clock.wait(i * 0.07).then(() => { stage.props(bag.x, bag.y + 0.30, [n], { size: 0.17, up: 0.5, wide: 0.9, floor: -0.10 }); sound.play('plop', { rate: 0.9 + i * 0.09, gain: 0.45 }); })); }
    if (Math.abs(a) < 0.03 && !letters.hoop.hold && Math.abs(letters.hoop.turn.v) < 0.6) land();
  };
  /** 굴러 돌아온 다음: 털썩 앉아 머리가 핑 돈다 */
  function land() { const tip = rolling?.tip; unroll(); if (!tip) return; idle = 0; sound.play('thud', { gain: 0.8 }); bag.q.kick(-30); for (const T of stage.things) if (T.set) T.kick(-9); for (const A of rollers()) { A.q.kick(-9); A.feel('front'); stage.spin(() => [A.x + 0.02, A.y + 0.60 * A.size + 0.03, 0.17], 1.3); } if (C.set === 'dung') { lump.feel('shut', 'l', 0.9); stage.spin(() => [C.x.x, C.y.x + 0.50 * C.grow.x, 0.17], 1.2); } clock.wait(0.9).then(() => { if (!gags.busy && !busy && !P.off) says('m-again'); }); }
  /** 뒤집힌 채 새 말이 되었다: 거꾸로 선 것들이 한 바퀴를 마저 굴러 바로 선다 */
  P.flipped = () => { if (!rolling) return; const from = Math.sign(M.roll) || 1; rolling = null; bag.roll = 0; bag.q.kick(-30); for (const T of side) { T.turn = 0; T.hop(0.16, 0.36, from * 0.5); } for (const A of rollers()) { A.jump(0.20, 1, 0.42); const t0 = clock.t; clock.until(() => { const k = Math.min(1, (clock.t - t0) / 0.42); if (gags.busy) return true; A.roll = from * Math.PI * (1 + k); if (k >= 1) { A.roll = 0; A.q.kick(-8); } return k >= 1; }); } };
  P.touch = () => { idle = 0; shops.touch(); };

  /** 가방에서 고른 것: 만들어 본 것은 몽글이 꺼내 옆에 놓고, 아직 못 만든 것(이나 부탁을 받는 동안)은 소리를 들려주고 글자가 길을 보인다 */
  P.take = async (w) => {
    if (P.off || !known(w)) return; const me = turn += 1, live = (p) => hold(p, me); idle = 0; halt(); if (C.word) settle(C); side.forEach(settle); sound.say(w, { late: 0.12 }); if (made.has(w)) captions?.line([[w, WORDS[w].mn, WORDS[w].en]], { key: w }); P.log.push({ t: clock.t, take: w, has: made.has(w) });
    if (P.asks.on || !made.has(w)) { if (letters.word() === w) return; P.more(split(w).filter(Boolean)); seek = goal = w; think(w); M.feel('up'); sound.play('pop', { late: 0.05, gain: 0.5 }); await live(clock.wait(0.9)); if (M.mood === 'up') M.feel('look'); await live(clock.wait(0.4)); idle = 0; hint(); return; }
    const near = C.word === w ? C : side.find((T) => T.word === w); if (near) { poke(near); return; } hear(C.word, w); const T = await live(bring(w, live)); await live(clock.wait(0.30)); await live(quiet()); if (T?.word && C.word) { if (C.tale?.has(w)) greet(T); else await live(encounter(C, T)); } idle = 0;
  };

  /** 새 글자가 도르래를 타고 들어온다: 새 말 넷이면 ㅅ, 여덟이면 ㄷ */
  P.more = (ask = null) => { const n = [...made].filter((w) => !'불물문곰공'.includes(w)).length, now_ = LATER.filter(([, k]) => n >= k).map(([ch]) => ch); for (const ch of new Set([...now_, ...(ask ?? [])])) if (JAMO.includes(ch) && !P.have.has(ch)) { P.have.add(ch); clock.wait(0.5).then(() => { if (!P.off && P.view) { P.hang(P.view); clock.wait(0.8).then(() => { heat(); }); } }); } };
  // ── 물건을 손으로 ──
  const inside = (b, x, y, pad) => b && x > b[0] - pad && x < b[1] + pad && y > b[2] - pad && y < b[3] + pad;
  const actorBox = (A) => (A.hidden ? null : [A.x - 0.23, A.x + 0.23, A.y, A.y + 0.62 * A.size]);
  function find(x, y, pad, skip = null) {
    if (!skip && yard.lap(x, y)) return { who: 'bag' };
    const hit = stage.things.filter((T) => T !== skip && (T.word || (T === C && (T.pic || T.set === 'dung'))) && !T.hidden && inside(T.box(), x, y, pad)).sort((a, b) => a.depth() - b.depth())[0]; if (hit) return { T: hit };
    if (inside(actorBox(stage.guest), x, y, pad)) return { who: 'guest' }; if (inside([bag.x - 0.15, bag.x + 0.15, bag.y, bag.y + 0.30], x, y, pad)) return { who: 'bag' }; if (inside(actorBox(M), x, y, pad)) return { who: 'mongle' }; return shop.hit(x, y) ? { who: 'door', sq: shop.door.sq } : null;
  }
  P.find = find;
  P.down = (x, y, touch) => { if (P.off || y < -0.32) return false; const q = find(x, y, touch ? 0.07 : 0.03); if (!q) return false; held = { ...q, x0: x, y0: y, x, y, t: 0, far: 0 }; yard.press(q); return true; };
  /** 간판을 누르면 그 글자를 읽어 주고, 만들어 본 것이면 꺼내 주고, 아니면 글자를 찾아 준다 */
  /** 물건이 설 빈자리를 누르면 다음에 놓을 글자가 바로 뛰어 길을 보인다 */
  P.nudge = (x, y) => { if (!P.off && !C.word && Math.abs(x - STAGE) < 0.36 && y < 0.75) idle = 9; };
  P.sign = (w) => { if (P.off || !known(w)) return false; P.take(w); return true; };
  /** 창문이나 계단을 눌렀다 */
  P.shopping = (spot) => !P.off && shops.tap(spot);
  P.move = (x, y) => { if (!held) return; held.x = x; held.y = y; held.far = Math.max(held.far, Math.hypot(x - held.x0, y - held.y0)); const { T } = held; if (T && !T.word && T === C) T.lean.to = clamp((x - held.x0) * 0.55, -0.22, 0.22); if (T && T.word && !T.held && held.far > 0.05) { yard.let(); turn += 1; T.big = 1; halt(); if (!T.word) { held = null; return; } T.path = null; T.unseat(); T.held = true; T.turn = 0; T.z = -0.9; T.string = false; T.dip = null; T.size.to = base(T); held.dx = T.x.x - held.x0; held.dy = T.y.x + T.lift - held.y0; T.y.jump(T.y.x + T.lift); T.lift = 0; sound.play('pick'); for (const o of [C, ...side]) if (o !== T) hear(T.word, o.word); for (const o of side) if (o !== T) settle(o); if (C !== T && C.word) settle(C); } };
  P.up = () => {
    const q = held; if (!q) return; yard.let(); held = null; idle = 0; const { T } = q; if (T?.held) { T.held = false; T.z = null; T.lean.to = 0; const on = find(q.x, q.y, 0.04, T); if (on?.T) { give(T, on.T); return; } if (on?.who === 'bag') { const was = T === C; stash(T); if (was) { turn += 1; C = fresh(); stage.thing = C; } return; } if (on?.who === 'guest' && !P.asks.on) { settle(T); stage.guest.jump(0.08); sound.play('pop', { gain: 0.6, rate: 1.2 }); return; } if (on?.who === 'mongle' && P.asks.on?.who !== 'mongle') { play1(T, M); return; } if ((on?.who === 'guest' || on?.who === 'mongle') && P.asks.on) { const me = turn += 1, live = (p) => hold(p, me); P.asks.judge(T, live); return; } settle(T); return; }
    if (T && !T.word) { T.lean.to = 0; if (q.far > 0.08) { T.kick(-7); sound.play('stretch', { rate: 1.5, gain: 0.5 }); } } if (q.far > 0.08) return; if (T && !T.word) hum(); else if (T) poke(T); else if (q.who === 'mongle') yard.mongle(); else if (q.who === 'bag') { yard.bag(); P.on.bag?.(); } else if (q.who === 'guest') P.asks.repeat(); else if (q.who === 'door') P.dine();
  };
  /** 끌어다 친구에게 안긴 것: 그 자리에서 장난이 시작된다 */
  async function play1(T, A) { const me = turn += 1; idle = 0; sound.say(T.word); captions?.line([[T.word, WORDS[T.word].mn, WORDS[T.word].en]], { key: T.word }); await hold(P.prank(T, A), me); idle = 0; await hold(clock.wait(0.5), me); if (A === M) M.feel('look'); tease(); }
  async function give(X, Y) { const me = turn += 1; idle = 0; X.y.to = X.y.x; await hold(encounter(X, Y), me); await hold(clock.wait(0.6), me); if (P.asks.on === null) { if (X.word) settle(X); if (Y.word) settle(Y); } }
  /** 톡 누르면 제 이름을 말하고 한 번 논다 */
  function poke(T) {
    if (busy && (busy.A === T || busy.B === T)) return; const w = T.word; if (w === '눈' && T.set === 'nun') { T.awake = !T.awake; T.show('nun', T.awake ? 0 : 2); T.kick(-8); sound.say(w); sound.play('pop', { rate: 1.3 }); if (T.awake) { captions?.line([['눈', 'нүд', 'eye']], { key: w }); if (!T.hopping) T.hop(0.06, 0.3); return; } } else sound.say(w); captions?.line([[w, WORDS[w].mn, WORDS[w].en]], { key: w }); P.log.push({ t: clock.t, poke: w });
    if (w === '문' && !T.on) { T.open = !T.open; sound.play(T.open ? 'open' : 'shut'); T.play('door_open', T.open ? {} : { from: 6, to: 0 }).then((ok) => { if (ok && !T.open && T.word === '문') T.show('door'); }); return; } if (w === '밤') { T.show('bam', T.i ? 0 : 1); sound.play(T.i ? 'crunch' : 'pop'); T.kick(-6); return; } if (w === '북') { K.hit(T); T.show('buk', 1); clock.wait(0.09).then(() => { if (T.set === 'buk') T.show('buk', 0); }); return; } greet(T); if (!T.hopping) T.hop(0.08, 0.3);
  }

  // ── 귀띔: 가만히 있으면 말이 되게 할 글자가 스스로 틀로 다녀온다 ──
  function hint() {
    const parts = letters.parts(); if (seek && steps(parts, seek) === null) { letters.loose = 'b'; clock.wait(2.2).then(() => { if (letters.loose === 'b') letters.loose = null; }); sound.play('peg', { gain: 0.5 }); return; }      // 받침을 떼어야 되는 말이면 받침이 들썩인다
    const sign = !P.asks.on && !seek ? lacking() : null; if (sign && steps(parts, sign)?.length) goal = sign;
    const pool = (P.asks.on ? P.asks.wants() : [...LEAD.filter((w) => !made.has(w)), ...LIST.filter((w) => !made.has(w) && !LEAD.includes(w)), ...LIST.filter((w) => made.has(w))]).filter(can); let best = goal && steps(parts, goal)?.length ? goal : null;
    if (!best) { let low = 9; for (const [i, w] of pool.entries()) { const s = steps(parts, w); if (!s?.length) continue; const c = s.length + (count(parts) ? 0 : i * 0.2) + i * 0.012; if (c < low) { low = c; best = w; } } } if (!best) return; goal = best; ready(best);
    const order = nextStep(parts, best); if (!P.asks.on || seek) think(best, !made.has(best) || aim === best); else letters.want = [{ slot: order[0], ch: order[1] }]; if (letters.beckon(order[1])) sound.play('peg', { gain: 0.6 });
  }

  // ── 빛: 불인 것, 달인 것, 열린 문의 자리와 크기를 매 순간 다시 센다 ──
  function lights() {
    let heat = 0, hx = 0, moon = 0, door = 0, wet = 0; const warm = (k, x) => { heat += k; hx += k * x; };
    for (const T of stage.things) {
      if (T.hidden || !T.set) continue; const k = T.size.x * clamp(T.grow.x, 0, 2), near = 1 / (1 + 2.6 * Math.abs(T.x.x - STAGE)); if (T.set === 'fire') warm(k, T.x.x); else if (T.set === 'fire_in') warm(k * T.i / 6, T.x.x); else if (T.set === 'fire_water') warm(k * clamp(1 - T.i / 4), T.x.x); for (const d of T.deco) if (d.set === 'fire' || d.set === 'i_fire') warm(0.62 * d.s * d.born.x * T.size.x, T.x.x);
      if (T.word === '달' && !/_in$/.test(T.set)) moon = Math.max(moon, 0.55 * T.size.x * T.glow); if (T.open) door = Math.max(door, T.shop ? 0.55 : near); if (/^(bang|gung)$/.test(T.set) || (/^(bang|gung)_in$/.test(T.set) && T.i >= 5)) door = Math.max(door, 0.45 * near * T.glow); if (T.set === 'water') wet = 0.5; else if (T.set === 'gang') wet = Math.max(wet, 0.35);
    }
    I.fire.to = clamp(heat, 0, 1.45); stage.fireX = heat > 0.03 ? mix(stage.fireX, hx / heat, 0.2) : stage.fireX; I.moon.to = 0.42 + moon + (P.night ? 0.42 : 0); I.door.to = door; const dim = stage.dark.x; I.lamp.to = Math.max(0, 1 - 0.78 * dim); I.win.to = Math.max(0, 1 - 0.72 * dim); if (P.night) I.hill1.to = I.hill2.to = 0; else if (I.hill1.to === 0) { I.hill1.to = 0.8; I.hill2.to = 0.9 + 0.12 * P.asks.done.length; } const f = heat > 0.15 ? clamp(heat, 0.35, 1) : 0; if (f !== P.f) { sound.loop('fire', f, 0.5); P.f = f; } if (wet !== P.wet) { sound.loop('water', wet, 0.7); P.wet = wet; }
  }
  P.step = (dt) => {
    if (P.off) return; left(dt); acts.step(dt); P.asks.step(dt); shop.step(dt); shops.step(dt); lights();
    const l = letters.held; if (rolling && !letters.hoop.hold && Math.abs(letters.hoop.turn.v) < 0.6 && Math.abs(letters.hoop.turn.x - letters.hoop.base) < 0.03) land(); lump.step(dt, C, { hand: l ? { x: l.at[0], y: l.at[1], pull: l.pull ?? 0, near: Math.hypot(l.at[0] - letters.hoop.x, l.at[1] - letters.hoop.y) < letters.hoop.D * 0.9 } : null, hot: letters.hot ? letters.list.filter((o) => o.state === 'line' && letters.hot[o.ch] >= 2).slice(0, 5).map((o) => o.at) : [] });
    if (P.going || busy || gags.busy || held || l || letters.hoop.hold) wave = 0; else { wave += dt; if (wave > 3.6 * Math.min(4, 1 + nags * 0.6)) { wave = 0; nags += 1; tease(); } }      // 같은 귀띔은 되풀이할수록 뜸해진다
    if (held?.T?.held) { const { T } = held, e = 1 - Math.exp(-dt * 20), tx = held.x + held.dx, ty = Math.max(-0.2, held.y + held.dy), x0 = T.x.x; T.x.jump(mix(T.x.x, tx, e)); T.y.jump(mix(T.y.x, ty, e)); T.lean.to = clamp((x0 - T.x.x) / Math.max(dt, 0.004) * 0.10, -0.25, 0.25); }
    if (P.going || busy || gags.busy || shop.inside || P.asks.judging || held || letters.held || letters.hoop.hold) P.touch(); else idle += dt; if (idle > 2.2 && !seek && (starved() || shops.due())) { idle = 0; const me = turn += 1, live = (p) => hold(p, me); follow(starved() ? feast(live) : debut(live)); } if (idle > 2.2 && C.word && !seek && P.asks.due()) { idle = 0; P.asks.enter(); } if (idle > (seek ? 2.0 : C.word ? (P.asks.on ? 3.6 : shop.open ? 4.2 : 2.8) : 2.6)) { idle = 0; hint(); } if (aim && !seek && (aimT -= dt) <= 0) think(null);
    dripT += dt; if (dripT > 0.34) { dripT = 0; for (const T of stage.things) { if (T.hidden || !T.word) continue; if (T.hot > 0) { T.hot -= 0.34; const q = K.top(T); stage.steam(q[0], q[1] + 0.02, 1, { size: 0.18, spread: 0.06, rise: 0.42 }); } if (T.wet > 0) { T.wet -= 0.34; const q = K.mid(T); stage.drops(q[0] + (letters.rnd() - 0.5) * 0.24, q[1], 1, { up: 0.05, wide: 0.1 }); } } }
    // 눈이 있는 물건은 이따금 깜박인다
    if (!busy) for (const T of stage.things) if (T.word && ['mal', 'so', 'nun', 'bear'].includes(T.set) && !T.seq && (T.set !== 'nun' || T.awake)) { T.wink = (T.wink ?? 2) - dt; if (T.wink < 0) { T.i = 1; if (T.wink < -0.14) { T.i = 0; T.wink = 1.8 + letters.rnd() * 3; } } }
  };

  // ── 자리와 시작 ──
  /** 화면이 바뀌면 물건의 자리도 다시 잡는다 */
  P.place = (v) => {
    P.view = v;    const right = v.left + v.w; edge = [v.left + 0.1, right - 0.1]; home = v.side ? [STAGE, 0, 1] : [0.15, 0, 0.92]; slots = v.side ? [[1.04, -0.11, 0.94], [1.78, -0.05, 0.88], [2.44, -0.11, 0.84]].filter(([x]) => x < right - 0.30) : [[Math.min(0.72, right - 0.27), -0.16, 0.76]]; K.edge = [v.left + 0.03, right - 0.03]; C.home = [...home]; C.x.to = home[0]; C.y.to = home[1]; C.size.to = base(C);
    P.guestX = v.side ? 1.02 : Math.min(0.72, right - 0.31); const room = slots.length + (pair ? 1 : 0); if (side.length > room && busy) { turn += 1; halt(); } while (side.length > room) stash(side.at(-1)); lineUp(); P.asks.place(v);
  };
  /** 낱자를 줄에 건다. 이미 걸린 것은 줄만 옮긴다. 처음에는 아홉이고 ㅅ과 ㄷ은 나중에 들어온다 */
  P.have = new Set(JAMO.filter((ch) => !LATER.some(([c]) => c === ch))); P.more();
  P.hang = (v, now = false) => {
    P.view = v; const rows = v.side ? HANG.side : HANG.tall, where = (ch) => { const i = rows.findIndex((r) => r.includes(ch)); return [i, rows[i].indexOf(ch)]; }; for (const l of letters.list) { const [i, k] = where(l.ch); l.want = l.line = i; l.order = k; } letters.refill = true; letters.spread(now); const missing = JAMO.filter((ch) => P.have.has(ch) && !letters.list.some((l) => l.ch === ch && (l.state === 'line' || l.state === 'home')));
    missing.forEach((ch, n) => { const [i, k] = where(ch), put = () => { if (P.off || letters.list.some((l) => l.ch === ch && (l.state === 'line' || l.state === 'home'))) return; letters.add(ch, { line: i, order: k, from: now ? null : (v.side ? i === 1 : n % 2) ? 'right' : 'left' }); if (!now) sound.play('pulley', { gain: 0.5, rate: 0.95 + n * 0.02 }); }; if (now) put(); else clock.wait(0.10 * n).then(put); });
    if (now) letters.spread(true);
  };
  /** 첫 1분에서 이어 오면 몽글이 공을 뻥 차 옆자리로 보내고, 바로 열면 공이 옆에 놓여 있다 */
  P.begin = async (v, { fresh: cold = false, bare = false } = {}) => {
    P.off = false; idle = 0; for (const w of ['불', '물', '문', '곰', '공']) made.add(w); note('made', made); letters.hoop.free = true; letters.locked = false; letters.want = []; letters.loose = null; bag.on = true; for (const w of Object.keys(SIGNS)) if (made.has(w) && (cold || w !== '공')) stage.signs[w].to = 1; else { stage.signs[w].to = 0; if (made.has(w)) clock.wait(1.6).then(() => shine(w)); } I.lamp.to = 1; I.hill1.to = 0.8; I.hill2.to = 0.9; I.win.to = 1; stage.stitch.to = 0; M.hidden = false;
    shop.restore(); shops.restore(); C = stage.thing; C.bare(); C.home = [...home]; P.place(v); const me = turn += 1, live = (p) => hold(p, me);
    if (cold) { for (const s of ['a', 'v', 'b']) if (letters.slots[s]) letters.remove(letters.slots[s]); C.word = '공'; rest(C, '공'); C.grow.jump(1); side = [C]; C.home = [...slots[0]]; fitHome(C); C.x.jump(C.home[0]); C.y.jump(C.home[1]); C.size.jump(base(C)); C = fresh(); stage.thing = C; P.hang(v, true); M.stand(-0.615); M.feel('front'); await live(clock.wait(0.4)); } else {
      C.word = '공'; M.feel('front'); clock.wait(1.12).then(() => { if (!P.off && P.view) P.hang(P.view); });      // 기다리지 못하고 글자에 손을 대 흐름이 끊겨도 글자 아홉은 다 걸린다
      await live(clock.wait(0.1)); M.walk(-0.30, 0.10); await live(clock.wait(0.45)); M.jump(0.10, 1, 0.30, 0.12); await live(clock.wait(0.22)); sound.play('bounce', { rate: 0.85 }); C.kick(-10); const T = C; side = [T]; T.home = [...slots[0]]; C = fresh(); stage.thing = C; for (const s of ['a', 'v', 'b']) if (letters.slots[s]) letters.goHome(letters.slots[s], 'back'); T.toss(T.home[0], T.home[1], { h: 0.75, s: 0.70, size: base(T), spin: -1 }).then(() => { T.kick(-8); sound.play('bounce'); T.hop(0.14, 0.36); }); M.feel('joy'); await live(clock.wait(0.35)); M.walk(-0.615, 0.07); await live(clock.wait(0.60));
    }
    if (bare) { idle = 1.6; return; } if (cold && shops.gifts.waiting().length) await follow(live(shops.gifts.give(live)));      // 놀이에서 돌아오기 전에 앱이 닫혔으면 그때 못 준 말부터 준다
    // 두 글자가 먼저 스스로 앉는다: 덩이가 「바~」 하고 받침을 달라며 입을 벌린다
    const lack = lacking(), w = lack && can(lack) ? lack : LEAD.find((o) => !made.has(o) && can(o)) ?? '발', [a, b] = split(w), free = () => !letters.held && !letters.locked && !P.off; captions?.talk('뭐 만들까?', 'Юу хийх вэ?', 'What shall we make?', { key: 'm-what', stay: 2.6 }); says('m-what', { late: 0.05 }); goal = w; idle = -3; clock.wait(1.5).then(() => { if (!P.off && !P.asks.on && !C.word) hungry(); }); await live(clock.wait(0.7)); const on = (ch) => letters.list.some((l) => l.ch === ch && l.state === 'line' && l.born <= 0); await live(clock.until(() => on(a) && on(b))); if (!free() || count(letters.parts())) return; letters.send(a); await clock.wait(0.62); if (!free() || P.going || letters.parts().v || C.word) return; letters.send(b);
  };
  /** 자리를 떠난다: 하던 일을 멈추고 만든 것을 치운다 */
  P.leave = () => { P.off = true; owe = null; pair = false; turn += 1; shops.leave(); shop.leave(); letters.heat(null); letters.wave = null; seek = goal = null; think(null); letters.want = []; letters.loose = null; halt(); P.asks.leave(); M.deco = []; M.stand(-0.615); captions?.hide(); sound.hush('say'); for (const T of [...stage.things]) if (T !== C) drop(T); C.clear(); C.hidden = true; side = []; sound.loop('fire', 0, 0.3); sound.loop('water', 0, 0.3); P.f = P.wet = 0; I.moon.to = 0.42; letters.refill = false; };
  const shop = P.shop = createShop({ clock, stage, sound, captions, art, says, P, keep }), shops = P.shops = createShops({ clock, stage, sound, captions, art, yard, says, P, keep, shop, arcade, show });
  P.asks = createAsks({ clock, stage, letters, sound, captions, art, P, K, says }); P.think = think; P.encounter = encounter; P.gags = gags; P.lump = lump; P.heat = heat; P.stash = stash; P.fresh = fresh; P.rest = rest; P.settle = settle; P.create = create; P.drop = drop;
  /** 시험: 두 물건을 바로 세워 놓고 만나게 한다 */
  P.try = async (a, b) => { const me = turn += 1; halt(); hear(a, b); for (const T of [...side]) drop(T); C.bare(); C.pic = null; C.word = a; for (const w of [a, b]) for (const s of [WORDS[w].set, 'mouth', 'flower', 'som', 'dol', 'gat', 'ot', 'nun', 'fire']) { const p = art.where(s); if (p) await art.sheet(p); } C.hidden = false; C.grow.jump(1); C.x.jump(home[0]); C.y.jump(home[1]); rest(C, a); C.size.jump(base(C)); const S = fresh([...slots[0]]); side = [S]; rest(S, b); S.size.jump(base(S)); S.hidden = false; fitHome(S); S.x.jump(S.home[0]); return hold(encounter(C, S), me); };
  return P;
}
