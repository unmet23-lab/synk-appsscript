// 덩이: 아직 말이 되지 못한 글자가 나와 앉은 하얀 양모. 놓은 글자를 제 입으로 말한다.
// ㅏ는 크게 벌리고, ㅗ와 ㅜ는 오므리고, ㅁ과 ㅂ 받침은 입술을 다물고, ㄴ과 ㄹ은 혀를 올린다. 소리를 끄고 보아도 무슨 소리인지 보인다.
// 말이 안 되는 글자는 틀린 것이 아니라 노래가 된다. 누구나 아는 옛 가락(모두 저작권이 끝난 곡)을 그 글자로 부른다.
import { spring, clamp } from './motion.mjs';
import { split } from './hangul.mjs';

export const EYES = { open: 0, shut: 1, smile: 2, wide: 3 }, LIPS = { rest: 0, a: 1, o: 2, u: 3, m: 4, l: 5, k: 6, grin: 7 };
const VOWEL = { ㅏ: 'a', ㅗ: 'o', ㅜ: 'u', ㅡ: 'k', ㅣ: 'grin' }, FIRST = { ㅁ: 'm', ㅂ: 'm', ㄴ: 'l', ㄷ: 'l', ㄹ: 'l' }, LAST = { ㅁ: 'm', ㅂ: 'm', ㄴ: 'l', ㄷ: 'l', ㄹ: 'l', ㅅ: 'l', ㄱ: 'k', ㅇ: 'k' };
/** 한 글자를 말하는 입의 차례: [언제부터(0~1), 입 모양] */
export function mouths(ch) { const [a, v, b] = split(ch) ?? []; if (!v) return [[0, 'rest']]; const out = FIRST[a] ? [[0, FIRST[a]], [0.15, VOWEL[v]]] : [[0, VOWEL[v]]]; if (LAST[b]) out.push([0.58, LAST[b]]); return out; }

/** 가락: [반음, 박]의 목록과 한 박의 길이. show는 무대가 함께 벌이는 일 */
export const TUNES = [
  { name: '운명', unit: 0.22, notes: [[7, 1], [7, 1], [7, 1], [3, 4]], show: 'storm' },
  { name: '징글벨', unit: 0.23, notes: [[4, 1], [4, 1], [4, 2], [4, 1], [4, 1], [4, 2]], show: 'snow' },
  { name: '작은 별', unit: 0.27, notes: [[0, 1], [0, 1], [7, 1], [7, 1], [9, 1], [9, 1], [7, 2]], show: 'stars' },
  { name: '윌리엄 텔', unit: 0.15, notes: [[0, 1], [0, 1], [0, 2], [0, 1], [0, 1], [0, 2], [0, 1], [0, 1], [5, 2], [7, 2], [9, 2]], show: 'gallop' },
  { name: '차라투스트라', unit: 0.26, notes: [[0, 2], [7, 2], [12, 4]], show: 'dawn' },
  { name: '라 쿠카라차', unit: 0.17, notes: [[0, 1], [0, 1], [0, 1], [5, 3], [9, 2], [0, 1], [0, 1], [0, 1], [5, 3], [9, 3]], show: 'dance' },
  { name: '자크 형제', unit: 0.27, notes: [[0, 1], [2, 1], [4, 1], [0, 1], [0, 1], [2, 1], [4, 1], [0, 1]], show: 'dance' },
];
const BASE = 1.10;
/** 첫 닿소리마다 양모의 빛깔: 같은 하얀 덩이가 되풀이되지 않는다 */
export const DYE = { ㅂ: [0.96, 0.44, 0.38], ㅁ: [0.32, 0.62, 0.96], ㄴ: [0.98, 0.80, 0.26], ㄹ: [0.38, 0.78, 0.52], ㄱ: [0.97, 0.60, 0.26], ㅅ: [0.70, 0.54, 0.94], ㄷ: [0.28, 0.72, 0.74] };

export function createLump({ stage, sound, clock }) {
  const { M, I } = stage, look = { eyes: 1, lips: 0, gx: 0, gy: 0 }, gx = spring(0, 2.8, 0.62), gy = spring(0, 2.8, 0.62), songs = new Map(), L = { look, sang: 0 };
  let talk = null, mood = null, until = 0, blink = 1.4, t = 0, beg = 2.2, turn = 0;
  /** 잠깐 짓는 표정. 입을 비우면 하던 말이 그대로 보인다 */
  L.feel = (eyes, lips = null, s = 0.8) => { mood = { eyes, lips }; until = t + s; };
  /** 그 글자를 말하는 입 */
  L.talk = (ch, long = 0.4, late = 0) => { talk = { list: mouths(ch), t: -late, long: Math.max(0.16, long) }; };
  L.wake = (T) => { T.show('dung', 0); T.look = look; T.mid = [0.22, 0.27]; mood = { eyes: 'shut', lips: null }; until = t + 0.16; beg = 1.7; };
  L.chomp = (T) => { L.feel('smile', 'm', 0.10); T.kick(-7); };
  L.step = (dt, T, { hand = null, hot = [] } = {}) => {
    t += dt; if (T?.set !== 'dung') { talk = null; return; } T.look = look; let eyes = 'open', lips = 'rest', to = null; const z = T.size.x * T.grow.x, cx = T.x.x, cy = T.y.x + T.lift + 0.28 * z;
    if (hand) { to = [hand.x, hand.y]; if (hand.pull > 0.10) lips = 'a'; else if (hand.near) lips = 'o'; if (hand.pull > 0.25) eyes = 'wide'; } else if (hot.length) { const q = hot[Math.floor(t / 1.5) % hot.length]; if ((t / 1.5) % 1 < 0.72) to = q; }      // 손에 든 글자를 눈으로 좇다가 가까이 오면 입을 벌린다
    gx.to = to ? clamp((to[0] - cx) * 0.11, -0.062, 0.062) : 0; gy.to = to ? clamp((to[1] - cy) * 0.055, -0.028, 0.035) : 0; gx.step(dt); gy.step(dt);
    blink -= dt; if (blink < 0) { eyes = 'shut'; if (blink < -0.12) blink = 1.6 + (t * 7.3 % 1) * 2.4; }
    if (!hand && !talk && hot.length) { beg -= dt; if (beg < 0) { lips = 'a'; eyes = 'smile'; if (beg < -0.75) beg = 3.2; } } else beg = Math.max(beg, 1.2);      // 아~ 하고 입을 벌려 글자를 달라고 한다
    if (mood && t < until) { eyes = mood.eyes ?? eyes; lips = mood.lips ?? lips; }
    if (talk) { talk.t += dt; const k = talk.t / talk.long; if (talk.t >= 0) for (const [at, m] of talk.list) if (k >= at) lips = m; if (talk.t > talk.long + 0.16) talk = null; }
    look.eyes = EYES[eyes]; look.lips = LIPS[lips]; look.gx = gx.x; look.gy = gy.x;
  };
  /** 고개를 두 번 끄덕인다: 그림은 없어도 진짜 있는 말 */
  L.nod = async (T, live) => { for (let i = 0; i < 2; i += 1) { L.feel('smile', 'grin', 0.5); gy.kick(-1.1); T.kick(-6); T.lean.kick(i ? 1.6 : -1.6); await live(clock.wait(0.26)); } L.feel('smile', null, 0.5); };
  /** 키득거린다 */
  L.giggle = async (T, live, s = 0.55) => { sound.say('m-haha', { from: 'say', rate: 1.14, gain: 0.7 }); T.shake = s; for (let i = 0; i < Math.round(s / 0.14); i += 1) { L.feel('smile', i % 2 ? 'k' : 'grin', 0.16); T.kick(i % 2 ? 2.4 : -2.8); await live(clock.wait(0.14)); } L.feel('smile', 'rest', 0.5); };
  /** 가락에 맞춰 무대가 함께 벌이는 일 */
  const SHOW = {
    storm: { open() { stage.dark.to = 1.1; }, note(i, n) { if (i === n - 1) { stage.flash.kick(10); I.moon.kick(5); sound.play('thud'); sound.play('drum', { rate: 0.7 }); M.feel('wow'); M.jump(0.12, 1, 0.3); stage.bag.q.kick(7); } }, close() { stage.dark.to = 0; } },
    snow: { open() { stage.snow = 0.8; }, note(i) { sound.play('shimmer', { gain: 0.28, rate: 1.7 }); M.q.kick(i % 3 === 2 ? -6 : -3); }, close() { stage.snow = 0; } },
    stars: { open() { stage.dark.to = 0.9; stage.stars.to = 1; M.feel('up'); }, note(i, n, semi) { sound.tone(1046.5 * 2 ** (semi / 12), { gain: 0.07, long: 0.5 }); M.lean = i % 2 ? 0.05 : -0.05; }, close() { stage.dark.to = 0; stage.stars.to = 0; M.lean = 0; } },
    gallop: { note(i, n, semi, T) { if (i % 3 === 2 || i > 7) { turn = -turn || 1; T.x.to = T.home[0] + turn * 0.13; sound.play('step', { gain: 1.4 }); } M.q.kick(-2.4); }, close(T) { T.x.to = T.home[0]; } },
    dawn: { open() { stage.dark.to = 0.8; }, note(i, n, semi, T) { T.grow.to = 0.92 + i * 0.13; sound.play('drum', { rate: 0.62 + i * 0.14, gain: 0.7 }); if (i === n - 1) { stage.dark.to = 0; stage.flash.kick(7); for (const k of ['win', 'hill1', 'hill2', 'lamp', 'moon']) I[k].kick(4); stage.sparks(T.x.x, 0.35, 26, { up: 1.5, wide: 0.9, col: [6, 4.4, 1.6] }); M.feel('wow'); M.jump(0.14, 1, 0.42); } }, close(T) { stage.dark.to = 0; T.grow.to = 0.92; } },
    dance: { note(i, n, semi, T) { const s = i % 2 ? 1 : -1; T.x.to = T.home[0] + 0.055 * s; T.lean.kick(3.2 * s); T.fat.kick(i % 2 ? 7 : -5); sound.play(i % 2 ? 'tick' : 'seat', { gain: 0.5 }); if (i % 2 === 0) { M.feel('joy'); M.jump(0.05, 1, 0.22); } }, close(T) { T.x.to = T.home[0]; } },
  };
  L.quiet = (T) => { stage.dark.to = 0; stage.stars.to = 0; stage.snow = 0; M.lean = 0; T.face = 1; T.x.to = T.home[0]; };
  /** 글자마다 제 가락이 있다. 처음 만난 글자는 아직 안 부른 가락을 받는다 */
  L.tune = (ch) => { if (!songs.has(ch)) songs.set(ch, songs.size % TUNES.length); return TUNES[songs.get(ch)]; };
  L.sing = async (T, ch, live) => {
    const tune = L.tune(ch), show = SHOW[tune.show], n = tune.notes.length; L.sang += 1; show.open?.(T); M.feel('look');
    for (const [i, [semi, len]] of tune.notes.entries()) {
      const s = tune.unit * len, rate = BASE * 2 ** (semi / 12), long = sound.say(ch, { rate, gain: 0.95 }) || 0.3; sound.tone(523.25 * 2 ** (semi / 12), { gain: 0.085, long: Math.max(0.34, s * 1.5) }); if (i === 0 || len > 1) sound.play('drum', { gain: 0.34, rate: 0.95 }); L.talk(ch, Math.min(long, Math.max(0.12, s * 0.8))); L.feel(len > 1 ? 'smile' : 'open', null, s);
      T.hop(0.025 + 0.005 * semi + 0.03 * Math.min(1, s / 0.4), Math.max(0.10, s * 0.82)); T.lean.kick(i % 2 ? 2.2 : -2.2); show.note?.(i, n, semi, T); await live(clock.wait(s));
    }
    show.close?.(T); await L.giggle(T, live, 0.42);
  };
  return L;
}
