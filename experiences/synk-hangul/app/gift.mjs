// 놀이에서 돌아온 말: 그 판에서 알아들은 말이 골목에서 그대로 한 번 일어난다. 자막과 목소리가 함께 나고, 자막을 누르면 다시 들린다.
// 앱이 도중에 닫혔으면 다음에 열었을 때 준다.
import { STAGE } from './layout.mjs';
import { mix } from './motion.mjs';

/** 말의 이름표 → [한국어, 몽골어, 영어, 하는 일, 그 일에 건넬 것]. 앞에 적힌 말일수록 볼거리가 커서 먼저 돌아온다. 골목에서 그 뜻대로 일어날 수 없는 말(버스, 택시 같은)은 적지 않는다 */
export const BACK = {
  'w1.w93': ['떡', 'будааны бялуу', 'rice cake', 'dish', 'i_tteok'], 'w1.w84': ['라면', 'рамён', 'ramyeon', 'dish', 'i_ramyeon'],
  'w1.w31': ['눈', 'цас', 'snow', 'snow'], 'w1.w83': ['밤', 'шөнө', 'night', 'night'], 'w1.w125': ['음악', 'хөгжим', 'music', 'music'], 'w1.w121': ['남산타워', 'Намсан цамхаг', 'Namsan Tower', 'tower'], 'w1.w1': ['몽골', 'Монгол', 'Mongolia', 'horse'], 'w1.w47': ['한강', 'Хан мөрөн', 'Han River', 'river'], 'w1.w73': ['안녕', 'сайн уу', 'hi', 'greet'], 'w1.w130': ['알아요', 'мэднэ', 'I know', 'cheer'], 'w1.w16': ['서울', 'Сөүл', 'Seoul', 'tower'], 'w1.w19': ['손', 'гар', 'hand', 'hand'],
  'w8.w210': ['빨리', 'хурдан', 'quickly', 'fast'], 'w8.w209': ['천천히', 'аажуухан', 'slowly', 'slow'], 'w8.w158': ['왼쪽', 'зүүн гар тал', 'left', 'side', -1], 'w8.w159': ['오른쪽', 'баруун гар тал', 'right', 'side', 1], 'w8.w15': ['백', 'зуу', 'hundred', 'coins', 22], 'rally.w02': ['오십', 'тавь', 'fifty', 'coins', 11], 'w3.w13': ['셋', 'гурав', 'three', 'count', 3], 'rally.w01': ['둘', 'хоёр', 'two', 'count', 2], 'w3.w12': ['하나', 'нэг', 'one', 'count', 1],
  'w8.w137': ['서울역', 'Сөүл буудал', 'Seoul Station', 'place'], 'w8.w130': ['시청', 'хотын захиргаа', 'City Hall', 'place'], 'w8.w171': ['시장', 'зах', 'market', 'place'], 'w8.w154': ['박물관', 'музей', 'museum', 'place'],
  'w1.w129': ['떡볶이', 'токпокки', 'tteokbokki', 'yum'], 'w1.w67': ['김밥', 'кимбап', 'gimbap', 'yum'], 'w1.w70': ['치즈김밥', 'бяслагтай кимбап', 'cheese gimbap', 'yum'], 'w1.w100': ['어깨', 'мөр', 'shoulder', 'shrug'], 'w1.w61': ['네', 'тийм', 'yes', 'nod'], 'w1.w120': ['어디', 'хаана', 'where', 'look'],
};
const ORDER = Object.keys(BACK);
/** 한 번에 돌려주는 말의 수 */
const FEW = 3;
/** 돌려줄 말을 고른다. 스스로 알아들은 말이 먼저, 그다음이 도움받아 알아들은 말이다. 요사이 돌려준 말은 뒤로 미루고, 하나도 못 알아들었으면 놓친 말 하나를 들려준다. 같은 일을 하는 말은 한 번에 하나만 */
export function choose(heard, lately = []) {
  const all = ORDER.filter((id) => heard.has(id)), rank = (id) => (heard.get(id) === 2 ? 0 : 1) + (lately.includes(id) ? 2 : 0), good = all.filter((id) => heard.get(id) > 0).sort((a, b) => rank(a) - rank(b) || ORDER.indexOf(a) - ORDER.indexOf(b)), did = new Set(), out = [];
  for (const id of good) { const act = BACK[id][3]; if (act !== 'dish' && did.has(act)) continue; did.add(act); out.push(id); if (out.length === FEW) break; } return out.length ? out : all.slice(0, 1);
}

export function createGifts({ clock, stage, sound, captions, art, yard, says, P, keep, show, bowl }) {
  const { M, I, bag } = stage, G = { log: [] }, wait = (s) => clock.wait(s), snd = (n, o) => sound.play(n, o), read = (k) => { try { const q = JSON.parse(keep.get(k)); return Array.isArray(q) ? q.filter((id) => BACK[id]) : []; } catch { return []; } }; let things = [], busy = false, gazing = false;
  G.waiting = () => read('gift');
  /** 놀이에 들어갈 때 아직 못 준 말이 있으면 쥐고 있다가, 한 판이 끝날 때마다 새 말 뒤에 이어 적는다. 그사이 다른 창이 적어 둔 말도 남긴다. 답: 새 말 가운데 접시에 담겨 오는 것의 수 */
  const plates = (ids) => ids.filter((id) => BACK[id][3] === 'dish').length; let before = [], mine = []; G.hold = () => { before = G.waiting(); mine = []; }; G.plates = () => plates(G.waiting());
  G.keep = (name, heard) => { const rest = [...before, ...G.waiting().filter((id) => !mine.includes(id))]; mine = choose(heard, read('gave')); keep.put('gift', JSON.stringify([...new Set([...mine, ...rest])])); return plates(mine); };
  /** 돌아온 말의 목소리(back)는 가게를 처음 쓸 때 받는다 */
  let taped = null; G.tape = () => (taped ??= Promise.resolve(sound.load?.([['back', 24000]])).catch(() => {}));
  /** 잠깐 나왔다 들어가는 물건 */
  const prop = (set, x, y, size) => { const T = stage.createThing(x, y); T.shop = true; T.show(set, 0); T.hidden = false; T.size.jump(size); stage.things.push(T); things.push(T); return T; }, away = (T) => { stage.things = stage.things.filter((o) => o !== T); things = things.filter((o) => o !== T); };
  /** 멀리 있는 것은 눈이 그쪽을 잠깐 올려다본다 */
  const gaze = async (live, at, z, act) => { gazing = true; show.near(at, z, 0); await live(wait(0.46)); await act(); gazing = false; show.far(); await live(wait(0.34)); };
  const edge = () => { const v = P.view; return [v.left, v.left + v.w, v.top]; };
  const DO = {
    /** 가게 문에서 날아온 접시를 머리에 받아 이고, 한입에 먹고, 빈 그릇을 장독 위에 얹는다 */
    async dish(live, set) {
      await live(art.sheet(art.where(set)).catch(() => {})); const s = art.sets[set]?.f[0]; if (!s) return; const z = 0.62, cx = (s[4] + s[5]) / 2 - STAGE, T = prop(set, STAGE - cx * 0.2, 0.40, 0.2); T.z = -0.02; snd('pop'); M.feel('up'); await live(T.toss(M.x - cx * z, 0.555, { h: 0.34, s: 0.46, size: z, z: -0.02 })); T.kick(-7); M.q.kick(-8); snd('dish'); M.feel('joyfront'); stage.steam(M.x, 0.80, 5, { size: 0.20, spread: 0.12, rise: 0.36, life: 1.2 });
      await live(wait(0.95)); M.feel('joy'); await live(T.toss(M.x - cx * 0.1, 0.20, { h: 0.16, s: 0.26, size: 0.1, z: -0.02 })); away(T); M.q.kick(-9); snd('crunch'); await live(wait(0.17)); snd('gulp'); M.fat.kick(5); const B = prop('i_bowl', M.x, 0.30, 0.42); B.z = -0.02; await live(B.toss(0.770, 0.40, { h: 0.42, s: 0.42, size: 0.36, z: 2.3 })); away(B); bowl(); await live(wait(0.12));
    },
    async snow(live) { stage.snow = 1; stage.flakes(18); snd('shimmer'); M.feel('up'); await live(wait(1.7)); stage.snow = 0; },
    async night(live) { M.feel('up'); await gaze(live, [-0.72, 1.62], 1.5, async () => { stage.dark.to = 1.4; stage.stars.to = 1; stage.stars.kick(4); for (let i = 0; i < 3; i += 1) snd('lamp', { late: 0.14 * i, gain: 0.55, rate: 1.1 - i * 0.12 }); await live(wait(1.5)); stage.dark.to = 0; stage.stars.to = 0; snd('lamp', { rate: 1.2 }); }); },
    async music(live) { for (let i = 0; i < 6; i += 1) { snd('drum', { rate: [1, 1.32, 1, 1.18, 1, 1.32][i], gain: 0.8 }); stage.notes(M.x + 0.1 + 0.18 * i, 0.72, 1); M.jump(0.09, 1, 0.24); M.feel(i % 2 ? 'joy' : 'wow'); bag.q.kick(i % 2 ? 26 : -26); for (const T of stage.things) if (T.word) T.kick(i % 2 ? 4 : -5); I.win.kick(-1.4); await live(wait(0.27)); } },
    async tower(live) { M.feel('up'); await gaze(live, [-0.90, 1.70], 1.8, async () => { for (let i = 0; i < 3; i += 1) { I.hill1.kick(2.8); I.hill2.kick(2.4); stage.sparks(-0.925, 1.93, 9, { up: 0.3, wide: 0.5, life: 0.8, col: [6, 4.6, 2.2], r: 0.009 }); snd('shimmer', { gain: 0.6, rate: 1 + i * 0.16 }); await live(wait(0.42)); } }); },
    async horse(live) { const [a, b] = edge(), pack = art.where('mal'); await live(art.sheet(pack).catch(() => {})); const T = prop('mal', b + 0.5, 0.05, 0.50); T.z = 1.4; snd('gallop'); snd('neigh', { late: 0.3, gain: 0.8 }); M.feel('wow'); await live(T.move(a - 0.5, 0.05, { h: 0.08, s: 0.17, n: Math.round((b - a + 1) / 0.27) })); away(T); },
    async river(live) { await live(art.sheet(art.where('gang')).catch(() => {})); if (!art.sets.gang) return; const T = prop('gang', STAGE, 0, 0.12); T.z = 0.6; T.mid = [STAGE, 0.25]; T.play('gang', { loop: true, rate: 0.36 }); T.size.to = 0.92; snd('splash', { rate: 0.8 }); snd('bubble', { late: 0.3 }); M.feel('wow'); stage.stream([STAGE - 0.30, 0.12], [M.x + 0.05, 0.30], { n: 9, s: 0.4, fly: 0.42, size: 0.8 }); await live(wait(0.55)); M.q.kick(-8); M.feel('joy'); snd('bubble'); await live(wait(1.25)); T.size.to = 0.02; await live(wait(0.24)); away(T); snd('plop', { gain: 0.5 }); },
    async greet(live) { M.feel('front'); yard.greet?.(); for (let i = 0; i < 3; i += 1) { M.bend.kick(i % 2 ? -6 : 6); await live(wait(0.28)); } M.feel('joy'); await live(wait(0.4)); },
    async cheer(live) { M.feel('joy'); M.jump(0.20, 2, 0.40); stage.sparks(M.x, 0.55, 16, { up: 1.0, wide: 0.7, life: 0.8, col: [6, 4.2, 1.2], r: 0.009 }); snd('shimmer'); await live(wait(0.9)); },
    async hand(live) { await live(art.sheet(art.where('i_son')).catch(() => {})); const T = prop('i_son', bag.x - 0.02, bag.y + 0.16, 0.05); T.z = 0.02; T.mid = [STAGE, 0]; T.size.to = 0.42; snd('pop'); for (let i = 0; i < 4; i += 1) { T.lean.kick(i % 2 ? -4 : 4); bag.q.kick(i % 2 ? 14 : -14); if (i) snd('seat', { gain: 0.35, rate: 1.4 }); await live(wait(0.26)); } T.size.to = 0.02; await live(wait(0.22)); away(T); snd('plop', { gain: 0.5 }); },
    /** 골목의 시간이 함께 느려지고 빨라진다 */
    async slow(live) { M.feel('wow'); show.tempo(0.34); snd('stretch', { rate: 0.6 }); M.jump(0.34, 1, 0.62); stage.tufts(M.x, 0.1, 6, [0.96, 0.42, 0.36], false, 1.4); await live(wait(0.66)); show.tempo(1); },
    async fast(live) { M.feel('joy'); show.tempo(2.1); snd('gallop', { rate: 1.3 }); for (let i = 0; i < 3; i += 1) { M.jump(0.10, 2, 0.24, 0.16); await live(wait(0.50)); M.jump(0.10, 2, 0.24, -0.16); await live(wait(0.50)); } show.tempo(1); },
    async side(live, side) { const way = side * (P.view.side ? 0.24 : side < 0 ? 0.10 : 0.17); M.feel('look'); snd('step'); M.jump(0.14, 1, 0.30, way); await live(wait(0.34)); snd('seat', { gain: 0.5 }); await live(wait(0.42)); M.jump(0.12, 1, 0.30, -way); await live(wait(0.36)); },
    async count(live, n) { M.feel('up'); for (let i = 0; i < n; i += 1) { stage.props(STAGE + (i - (n - 1) / 2) * 0.26, edge()[2] - 0.2, ['i_gam'], { size: 0.22, up: 0, wide: 0.05, floor: -0.14, life: 2.2 }); snd('plop', { late: 0.50, rate: 1 + i * 0.16 }); await live(wait(0.34)); } await live(wait(0.8)); },
    async coins(live, n) { const [a, b, top] = edge(); M.feel('wow'); for (let i = 0; i < n; i += 1) { stage.props(mix(a + 0.2, b - 0.2, stage.rnd()), top + 0.1, ['i_don'], { size: 0.13, up: 0.1, wide: 0.2, floor: -0.12, life: 1.9 }); if (i % 3 === 0) snd('coin', { late: 0.55, rate: 0.95 + stage.rnd() * 0.3, gain: 0.6 }); await live(wait(0.055)); } await live(wait(0.9)); },
    /** 불티가 계단 위 언덕으로 날아가 멀리 창에 불이 켜진다 */
    async place(live) { M.feel('up'); const y = 1.34; await gaze(live, [-0.82, 1.24], 1.6, async () => { await live(stage.ember([M.x + 0.05, 0.62], [-0.86, y], 0.55, [9, 4.8, 1.6], 0.2)); I.hill1.kick(4.5); I.hill2.kick(4); snd('lamp', { rate: 1.3 }); snd('shimmer', { gain: 0.5, late: 0.06 }); stage.sparks(-0.86, y, 10, { up: 0.3, wide: 0.5, life: 0.8, col: [6, 4.2, 1.6], r: 0.008 }); await live(wait(0.8)); }); },
    async yum(live) { M.feel('joy'); M.q.kick(-7); await live(wait(0.35)); snd('gulp', { rate: 0.95 }); M.fat.kick(5); await live(wait(0.6)); },
    async shrug(live) { M.feel('joy'); for (let i = 0; i < 4; i += 1) { M.q.kick(i % 2 ? 7 : -9); M.bend.kick(i % 2 ? 3 : -3); snd('seat', { gain: 0.35, rate: 1.1 + (i % 2) * 0.2 }); await live(wait(0.24)); } },
    async nod(live) { M.feel('front'); for (let i = 0; i < 2; i += 1) { M.q.kick(-10); snd('seat', { gain: 0.4, rate: 1.2 }); await live(wait(0.34)); } M.feel('joy'); await live(wait(0.2)); },
    async look(live) { for (const [face, s] of [[-1, 0.42], [1, 0.42], [-1, 0.3]]) { M.feel('look'); M.face = face; M.q.kick(-4); snd('step', { gain: 0.3 }); await live(wait(s)); } M.face = 1; },
  };
  /** 적어 둔 말들을 하나씩 골목에 풀어 놓는다. 눈앞에서 시작한 말만 준 것으로 친다. 손님이 무엇을 쥐고 있어 기다리는 말은 아직 안 준 말이다 */
  G.give = async (live) => {
    if (!G.waiting().length) return; busy = true; await live(G.tape());
    for (let ids = G.waiting(); ids.length; ids = G.waiting()) {
      await live(P.quiet()); const [id, ...rest] = ids, [ko, mn, en, act, arg] = BACK[id]; keep.put('gift', JSON.stringify(rest)); keep.put('gave', JSON.stringify([id, ...read('gave').filter((o) => o !== id)].slice(0, 12))); G.log.push({ t: clock.t, back: ko });
      captions?.line([[ko, mn, en]], { key: `*${ko}` }); const long = sound.say(ko, { from: 'back', late: act === 'dish' ? 0.42 : 0.06 }) || 0.5, t0 = clock.t; await live(DO[act](live, arg)); await live(wait(Math.max(0.18, long + 0.35 - (clock.t - t0))));
    }
    busy = false;
  };
  /** 도중에 끊기면 나와 있던 것을 거둔다 */
  G.halt = () => { if (!busy) return; busy = false; for (const T of [...things]) away(T); M.face = 1; show.tempo(1); if (gazing) { gazing = false; show.far(); } };
  return G;
}
