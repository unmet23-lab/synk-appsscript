// 부탁을 들어주는 로봇 셋. 같은 횟수만큼 글자를 놓게 하고 부탁을 몇이나 들어주는지 견준다.
// 아는 로봇: 뜻을 알고 가장 가까운 답을 만든다 / 말만 아는 로봇: 만들 줄은 알지만 뜻을 몰라 아무 말이나 만든다 / 모르는 로봇: 아무 글자나 아무 자리에 놓는다
// 뜻을 몰라도 부탁이 풀리면 한국어를 배울 까닭이 없다. 모르는 쪽이 아는 쪽의 절반을 넘으면 부탁을 다시 짠다.
import { ASKS } from '../app/cast.mjs';
import { fits } from '../app/asks.mjs';
import { JAMO, LIST, known } from '../app/words.mjs';
import { steps } from '../app/play.mjs';
import { isVowel, join, split } from '../app/hangul.mjs';

/** 씨앗이 같으면 늘 같은 수가 나온다 */
export const dice = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const word = (p) => (p.a && p.v ? join(p.a, p.v, p.b ?? '') : null);
/** 비토는 셋을 먹어야 배가 부르다 */
export const needs = (ask) => (ask.who === 'bito' ? 3 : 1);
/** 그 말까지 손이 몇 번 가는가. 받침을 떼어야 하면 떼는 손도 센다 */
const cost = (p, w) => steps(p, w)?.length ?? steps({ ...p, b: undefined }, w).length + 1;
const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];

/** 뜻을 아는 로봇이 부탁 하나에 쓰는 손 */
export function knows(ask, p) {
  let hands = 0, q = p; const left = new Set(ask.want);
  for (let i = 0; i < needs(ask); i += 1) { const w = [...left].sort((a, b) => cost(q, a) - cost(q, b))[0]; hands += cost(q, w); left.delete(w); const [a, v, b] = split(w); q = { a, v, b: b || undefined }; }
  return { hands, p: q };
}
/** 만들 줄만 아는 로봇: 아직 안 만든 말 가운데 아무거나 만든다 */
function makes(ask, p, budget, rnd) {
  let hands = 0, got = 0, q = p; const left = [...LIST];
  while (left.length) { const w = left.splice(Math.floor(rnd() * left.length), 1)[0]; if (w === word(q)) continue; hands += cost(q, w); if (hands > budget) return { ok: false, hands: budget, p: q }; const [a, v, b] = split(w); q = { a, v, b: b || undefined }; if (fits(ask, w) && (got += 1) >= needs(ask)) return { ok: true, hands, p: q }; }
  return { ok: false, hands, p: q };
}
/** 아무것도 모르는 로봇: 아무 글자나 집어 아무 자리에 놓는다 */
function drops(ask, p, budget, rnd) {
  let got = 0; const q = { ...p };
  for (let hands = 1; hands <= budget; hands += 1) { const ch = pick(JAMO, rnd), slot = isVowel(ch) ? 'v' : rnd() < 0.5 ? 'a' : 'b', was = word(q); q[slot] = ch; const w = word(q); if (w !== was && known(w) && fits(ask, w) && (got += 1) >= needs(ask)) return { ok: true, hands, p: q }; }
  return { ok: false, hands: budget, p: q };
}

/**
 * 손님 한 사람이 다섯 부탁을 차례로 받는다. 부탁마다 아는 로봇이 쓰는 손의 slack배만큼, 또는 hands번 놓을 수 있다.
 * 돌려주는 값은 부탁마다 들어준 비율과 다섯 가운데 들어준 수다.
 */
export function race({ trials = 4000, slack = 2, hands: most = null, seed = 7 } = {}) {
  const rnd = dice(seed), sum = { 말만: ASKS.map(() => 0), 모름: ASKS.map(() => 0) }, hands = ASKS.map(() => 0);
  for (let n = 0; n < trials; n += 1) {
    const at = {}; for (const who of ['앎', '말만', '모름']) { const [a, v, b] = split(pick(LIST, rnd)); at[who] = { a, v, b: b || undefined }; }
    ASKS.forEach((ask, i) => { const k = knows(ask, at.앎), budget = most ?? Math.max(1, Math.round(k.hands * slack)); at.앎 = k.p; hands[i] += k.hands; for (const [who, robot] of [['말만', makes], ['모름', drops]]) { const r = robot(ask, at[who], budget, rnd); at[who] = r.p; if (r.ok) sum[who][i] += 1; } });
  }
  const rate = (list) => list.map((v) => v / trials), all = (list) => rate(list).reduce((a, b) => a + b, 0);
  return { slack, hands: hands.map((v) => v / trials), 앎: ASKS.length, 말만: all(sum.말만), 모름: all(sum.모름), rate: { 말만: rate(sum.말만), 모름: rate(sum.모름) } };
}

if (process.argv[1]?.endsWith('robots.mjs')) {
  const pct = (v) => `${Math.round(v * 100)}%`;
  for (const [name, o] of [['아는 로봇과 똑같이', { slack: 1 }], ['두 배로', { slack: 2 }], ['다섯 배로', { slack: 5 }], ['부탁마다 열두 번', { hands: 12 }]]) { const r = race(o); console.log(`손을 ${name} 줄 때  다섯 가운데 아는 로봇 5.0, 말만 아는 로봇 ${r.말만.toFixed(2)}, 모르는 로봇 ${r.모름.toFixed(2)}   부탁마다(${ASKS.map((a) => a.who).join(' ')}) 말만 ${r.rate.말만.map(pct).join(' ')} / 모름 ${r.rate.모름.map(pct).join(' ')}   아는 로봇의 손 ${r.hands.map((v) => v.toFixed(1)).join(' ')}`); }
}
