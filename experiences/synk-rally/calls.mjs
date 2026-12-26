// 길잡이의 말. 말 한 덩이가 길 한 조각이 된다. ids는 말 묶음(deck)에서 이 말을 찾을 때 쓰는 낱말이다.
import { rng } from './road.mjs';

const T = (turn, n, extra = {}) => ({ turn, n, ...extra });
const side = { L: '왼쪽', R: '오른쪽' }, num = { 1: '하나', 2: '둘', 3: '셋' };

// 0단: 네 마디. 숫자는 말하지 않으니 커브의 크기는 길이 정한다
const base = [
  { id: 'L', ko: '왼쪽!', pieces: [T('L', 2, { sized: false, ids: ['왼쪽'] })] },
  { id: 'R', ko: '오른쪽!', pieces: [T('R', 2, { sized: false, ids: ['오른쪽'] })] },
  { id: 'slow', ko: '천천히!', pieces: [{ do: 'slow', ids: ['천천히'] }] },
  { id: 'fast', ko: '빨리, 빨리!', pieces: [{ do: 'fast', ids: ['빨리'] }] },
];
// 1단: 숫자가 붙는다. 하나는 끝까지, 셋은 조금
const sized = ['L', 'R'].flatMap((d) => [1, 2, 3].map((n) => ({ id: d + n, ko: `${side[d]} ${num[n]}.`, pieces: [T(d, n, { sized: true, ids: [side[d], num[n]] })] })));
// 2단: 두 커브를 한 숨에. 거리가 그 사이의 곧은 길이다
const pair = (a, an, gap, b, bn) => ({ id: `${a}${an}-${gap}-${b}${bn}`, ko: `${side[a]} ${num[an]}, ${gap === 100 ? '백' : '오십'}, ${side[b]} ${num[bn]}.`,
  pieces: [T(a, an, { sized: true, ids: [side[a], num[an]] }), { straight: gap }, T(b, bn, { sized: true, ids: [side[b], num[bn], gap === 100 ? '백' : '오십'] })] });
const pairs = [pair('L', 3, 50, 'R', 1), pair('R', 2, 50, 'L', 3), pair('L', 1, 100, 'L', 3), pair('R', 3, 100, 'L', 2), pair('L', 2, 50, 'R', 2), pair('R', 1, 100, 'R', 3)];
// 3단: 갈림길. 두 표지판 가운데 길잡이가 말한 곳을 읽고 든다
export const forkTo = (go, not, dir, say = `${go}으로 가요!`) => ({ id: `to-${go}`, ko: say, pieces: [{ do: 'fork', dir, signs: dir === 'L' ? [go, not] : [not, go], ids: [go] }] });
const PLACES = [['서울역', '서울역으로 가요!'], ['시청', '시청으로 가요!'], ['시장', '시장으로 가요!'], ['박물관', '박물관으로 가요!']];
export const FORKS = PLACES.map(([a, ko]) => ({ id: `to-${a}`, ko, again: `${a}이요, ${a}!` }));

export const RUNGS = [base, sized, pairs];
const SHAPE = { namsan: 8, tunnel: 2, bridge: 3, river: 6, town: 6 }, SHORT = { namsan: 7, tunnel: 2, bridge: 3, river: 5, town: 5 };          // 구역마다 말의 수. 한 숨에 두 커브를 말하는 2단은 말의 수를 줄여 한 판이 3분 안팎이 되게 한다

/** 한 바퀴의 말 차례를 짠다. rung이 올라갈수록 앞 구역부터 어려운 말이 나온다. */
export function plan({ rung = 0, seed = 1, weak = [], shape = rung > 1 ? SHORT : SHAPE, places = PLACES } = {}) {
  const r = rng(seed * 7919 + 13), pick = (a) => a[Math.floor(r() * a.length)], out = [];
  const by = (id) => base.find((c) => c.id === id);
  // 처음 네 마디는 정해진 차례로 만난다. 곧바로 다시 만나 몸에 붙인다
  const opening = ['L', 'R', 'L', 'slow', 'R', 'fast', 'L', 'slow'];
  // 갈림길에서 부를 이름. 네 곳을 판마다 섞고, 약한 이름을 앞에 두어 한 바퀴에 두 번 만나게 한다
  const q = rng(seed * 6151 + 29), shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(q() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }, frail = shuffle(places.filter(([k]) => weak.includes(k))), sound = shuffle(places.filter(([k]) => !weak.includes(k))), goes = frail.length ? [frail[0], frail[1] ?? sound[0], frail[2] ?? frail[0]] : sound;
  let last = '', run = 0; const push = (zone, call) => { const h = (call.pieces[0].turn ?? call.pieces[0].do) + ''; run = h === last ? run + 1 : 1; last = h; out.push({ zone, call }); };
  const fresh = (pool) => { for (let i = 0; i < 12; i++) { const c = pick(pool), h = (c.pieces[0].turn ?? c.pieces[0].do) + ''; if ((h !== last || run < 2) && out.at(-1)?.call.id !== c.id) return c; } return pick(pool); };
  const weigh = (pool) => { const w = pool.filter((c) => c.pieces.some((p) => p.ids?.some((i) => weak.includes(i)))); return w.length ? [...pool, ...w, ...w] : pool; };
  for (const [zone, n] of Object.entries(shape)) {
    let forks = 0;
    for (let i = 0; i < n; i++) {
      if (zone === 'namsan' && rung === 0) { push(zone, by(opening[i % opening.length])); continue; }
      if (zone === 'tunnel') { push(zone, i === n - 1 ? by('fast') : fresh([by('L'), by('R')])); continue; }          // 터널의 끝은 늘 곧은 길이다. 빨리 달려 어귀의 건널목을 먼저 지난다
      if (zone === 'bridge') { push(zone, fresh([by('L'), by('R')])); continue; }
      if (zone === 'town' && i % 2 === 0) { const [a, say] = goes[forks++ % goes.length], others = places.filter(([k]) => k !== a), [b] = others[Math.floor(r() * others.length)]; push(zone, forkTo(a, b, r() < 0.5 ? 'L' : 'R', say)); continue; }
      const level = rung + (zone === 'river' || zone === 'town' ? 1 : 0);
      const pool = level === 0 ? base : level === 1 ? [...sized, by('slow'), by('fast')] : [...pairs, ...pairs, ...sized, by('slow'), by('fast')];
      push(zone, fresh(weigh(out.length ? pool : pool.filter((c) => c.pieces[0].turn))));          // 첫마디는 늘 방향이다. 막 떠난 차에는 「빨리」를 듣고 움직일 틈이 모자란다
    }
  }
  return out;
}
