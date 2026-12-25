// 문턱을 정하려고 돌린 가상 시험: node 재기.mjs
// 진짜 회원이 아니라 컴퓨터가 만든 사람이다. 값의 크기를 고르는 데만 쓰고, 맞았는지는 되돌리심으로 잰다.
//
// 만든 사람: 타고난 결 z가 있고, 앱마다 그 결이 조금씩 다르다. 두 앱의 닮은 정도가 rho다.
// 앱 1에서 n번 한 일을 보고 앱 2를 바꾼다. 앱 2에서 열 번에 여섯 번 넘게 그쪽이면 맞은 것,
// 네 번이 안 되면 뚜렷이 반대인 분께 바꾼 것, 그 사이는 어느 쪽이어도 괜찮은 분이다.
import { DAY, answer, bridge, empty, fit, learn, merge, note } from './엔진.mjs';
import { FLOOR, axes, bridges, kind, needs, tables } from './표.mjs';

let seed = 7;
const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const prob = (z) => 1 / (1 + Math.exp(-1.5 * z));
const T = Date.parse('2026-12-25T09:00:00+09:00'), pct = (x) => `${Math.round(x * 100)}%`;

const twin = (rho) => { const z = normal(); return [0, 0].map(() => prob(Math.sqrt(rho) * z + Math.sqrt(1 - rho) * normal())); };

// 1. 몇 번 보고 바꾸나. 확신이 문턱을 넘는 첫 횟수와, 그때 잘못 바꾸는 비율
function trial(rho, n, side = 0.7, people = 20000) {
  let moved = 0, right = 0, wrong = 0, fits = 0, reached = 0;
  for (let i = 0; i < people; i += 1) {
    const [a, b] = twin(rho);
    let y = 0; for (let k = 0; k < n; k += 1) y += rand() < a;
    const v = (1 + y) / (2 + n), on = n < 2 ? y === n : v > side;
    if (on) { moved += 1; right += b > 0.6; wrong += b < 0.4; }
    if (b > 0.7) { fits += 1; reached += on; }
  }
  return { right: right / moved, wrong: wrong / moved, reached: reached / fits };
}
const first = (need, belief, floor) => { let n = 1; while ((n / (n + need)) * belief < floor) n += 1; return n; };
export function thresholds() {
  const rows = [];
  for (const [label, n] of [['말없이 맞추는 문턱', first(3, 0.75, FLOOR.soft)], ['눈에 보이는 문턱', first(3, 0.75, FLOOR.seen)], ['더 오래 보면', 12], ['아주 오래 보면', 40]])
    rows.push({ label, n, of: [0.2, 0.5, 0.8].map((rho) => trial(rho, n)) });
  return { once: [0.2, 0.5, 0.8].map((rho) => trial(rho, 1)), rows };
}

// 2. 틀린 다리는 몇 사람 만에 닫히나. 잘못 바뀐 분의 40%가 되돌리고, 맞은 분의 절반이 그대로 쓰신다고 본다
export function closing(rho, { axis = 'hard', from = 'beat', to = 'kitchen', people = 400 } = {}) {
  let t = { bridges, kind }, closed = null;
  const need = axes.find((a) => a.id === axis).need, floor = FLOOR.seen;
  for (let i = 1; i <= people; i += 1) {
    const [a, b] = twin(rho); if (a < 0.7) continue; // 앱 1에서 뚜렷한 분께만 바꾼다
    const right = b > 0.5, r = rand(), vote = right ? (r < 0.5 ? ['good', 0.5] : null) : (r < 0.4 ? ['bad', 1] : null);
    if (vote) t = { kind, bridges: learn(t, [{ axis, from, to, side: vote[0], vote: vote[1] }]) };
    const trust = bridge(t, axis, from, to) * (12 / (12 + need));
    if (trust < floor && closed === null) closed = i;
    if (trust >= floor) closed = null;
  }
  return { closed, belief: bridge(t, axis, from, to) };
}

// 3. 1년 내내 써도 상자가 얼마나 커지나
export function year() {
  const box = empty(), other = empty(), places = ['level', 'beat', 'drive', 'kitchen', 'case', 'h365', 'town', 'drama', 'travel', 'calm', 'mock', 'world'];
  let acts = 0;
  for (let d = 0; d < 365; d += 1) for (let s = 0; s < 3; s += 1) {
    const app = places[Math.floor(rand() * places.length)], at = T + d * DAY + s * 4 * 3600000, dev = s % 2 ? 'b' : 'a', to = s % 2 ? other : box;
    note(to, tables, { at, app, act: 'open', hour: (9 + s * 4) % 24 }, dev);
    for (let k = 0; k < 25; k += 1) note(to, tables, { at: at + k * 7000, app, act: 'answer', thing: `ko.word.w${String(Math.floor(rand() * 2000)).padStart(4, '0')}`, result: rand() < 0.8 ? 'right' : 'wrong', ms: 900 + rand() * 2500, expect: 1800, help: rand() < 0.15 ? 1 : 0 }, dev);
    note(to, tables, { at: at + 400000, app, act: rand() < 0.8 ? 'done' : 'quit' }, dev); note(to, tables, { at: at + 400000, app, act: 'close', ms: 200000 + rand() * 900000 }, dev);
    acts += 28;
  }
  const all = merge(box, other), size = (x) => Buffer.byteLength(JSON.stringify(x)) / 1024, now = T + 365 * DAY;
  const t0 = performance.now(); for (let i = 0; i < 200; i += 1) fit('kitchen', tables, all, now); const ms = (performance.now() - t0) / 200;
  const bare = { ...all, words: {} };
  return { acts, words: Object.keys(all.words).length, rows: Object.keys(all.rows).length, kb: size(all), without: size(bare), ms };
}

// 4. 앱 하나를 빼면 몇 자리가 사라지나
export function without(id) {
  const reach = (list) => list.reduce((s, n) => { const ax = axes.find((a) => a.id === n.axis); return s + [...new Set(ax.from.flatMap((r) => [r.app].flat()))].filter((f) => f && f !== n.app).length; }, 0);
  const live = needs.filter((n) => !tables.apps.find((a) => a.id === n.app).into);
  const lines = reach(live), left = live.filter((n) => n.app !== id).reduce((s, n) => { const ax = axes.find((a) => a.id === n.axis); return s + [...new Set(ax.from.flatMap((r) => [r.app].flat()))].filter((f) => f && f !== n.app && f !== id).length; }, 0);
  return { lines, left };
}

if (process.argv[1]?.endsWith('재기.mjs')) {
  const { once, rows } = thresholds();
  const show = (x) => `${pct(x.right)} / ${pct(x.wrong)} / ${pct(x.reached)}`;
  console.log('두 앱의 닮은 정도 0.2, 0.5, 0.8 (맞은 분 / 뚜렷이 반대인 분 / 맞는 분께 닿는 비율)');
  console.log('한 번 보고 바로', once.map(show).join('   '));
  for (const r of rows) console.log(`${r.label}, ${r.n}번 보고`, r.of.map(show).join('   '));
  for (const rho of [0, 0.2, 0.5, 0.8]) { const c = Array.from({ length: 9 }, () => closing(rho)); console.log(`닮은 정도 ${rho}: 400명 뒤 다리의 믿음`, pct(c.map((x) => x.belief).sort((a, b) => a - b)[4]), '| 닫힌 때(명)', c.map((x) => x.closed ?? '열림').join(' ')); }
  const y = year(); console.log(`한 해 한 일 ${y.acts.toLocaleString()}번: 상자 ${y.kb.toFixed(0)}KB(말 ${y.words}개를 빼면 ${y.without.toFixed(0)}KB), 합계 ${y.rows}줄, 앱 하나를 채우는 데 ${y.ms.toFixed(1)}ms`);
  const w = without('kitchen'); console.log(`앱에서 앱으로 가는 길 ${w.lines}개, 부엌을 빼면 ${w.left}개`);
  void answer;
}
