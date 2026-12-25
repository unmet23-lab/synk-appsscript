// 게임 한 판과 되살리기를 잇는 셈(순수 셈). 게임이 받는 말 묶음과 돌려주는 결과의 꼴은 experiences/synk-games/README.md에 있다.
// 게임은 배운 말을 귀로 빠르게 알아듣게 하고, 종이는 그 말을 떠올려 쓰게 한다. 그래서 한 판을 하면 종이에는 말마다 가장 어려운 물음 하나씩만 남는다.
import { apart, blockId, leftOf } from './unit.mjs';

const at = (unit, ...ids) => ids.map((x) => `${unit}.${x}`);
/** 게임마다 받는 단원과, 그 한 판에서 실제로 묻는 말. 노래나 주문이 바뀌면 여기를 고친다 */
export const GAMES = Object.freeze({
  song: { units: ['u13'], asks: at('u13', 'w05', 'w06', 'w07', 'w10', 'w13', 'g01', 'g02', 'g03', 'g04') },
  road: { units: ['u13', 'u14'], asks: [...at('u13', 'g01', 'g02', 'g03'), ...at('u14', 'g01', 'g02', 'g03', 'g04')] },
  kitchen: { units: ['u14'], asks: at('u14', 'w08', 'w11', 'g03', 'g04') },
});
/** 되살리기마다 권하는 것. 같은 놀이가 이틀 이어지지 않고, 그날까지 배운 말이 많이 나오는 놀이가 앞에 온다. 여섯째 날은 한 주를 시험하는 날이라 종이다. 첫날의 첫 되살리기에는 아직 배운 말이 없다 */
const TURN = Object.freeze({ 'u13-05': 'song', 'u13-09': 'road', 'u13-13': 'song', 'u13-17': 'road', 'u13-21': 'paper', 'u14-01': 'song', 'u14-05': 'road', 'u14-09': 'kitchen', 'u14-13': 'road', 'u14-17': 'kitchen', 'u14-21': 'paper' });

const wordOf = (q) => `${q.id.slice(0, 3)}.${q.item ?? q.id}`;
/** 단원의 말을 게임의 말로. 이름은 「u13.w05」처럼 단원을 앞에 단다 */
const wordsOf = (u) => u.items.map(({ id, kind, day, ko, mean, line, how, sound }) => ({ id: `${u.unit}.${id}`, kind, day, ko, mean, line, ...(how ? { how } : {}), ...(sound ? { sound } : {}) }));
/** 끝낸 공부로 보아 이 사람이 이미 배운 말인지. 말은 그날의 둘째 공부(새로 배우기)에서 배운다 */
const learned = (done) => { const has = new Set(done); return (x) => has.has(blockId(x.id.slice(0, 3), (x.day - 1) * 4 + 2)); };
const known = (units, done) => new Set(units.flatMap(wordsOf).filter(learned(done)).map((x) => x.id));
/** 그 게임이 받는 단원 가운데 이 사람이 들어선 단원. 아직 하나도 들어서지 않았으면 첫 단원이다. 다음 단원의 말은 그 단원에 들어선 뒤에 만난다 */
const reached = (name, units, done) => { const all = GAMES[name].units.map((id) => units.find((u) => u.unit === id)).filter(Boolean), next = leftOf(units.map((u) => u.unit), done)[0], now = next ? units.findIndex((u) => u.unit === next.slice(0, 3)) : units.length, open = all.filter((u) => units.indexOf(u) <= now); return open.length ? open : all.slice(0, 1); };

/** 게임에 건넬 묶음. 지금 배우는 단원까지에서 배운 말과 그 게임이 묻는 말을 담는다. 전에 틀린 말은 weak에, 앱에서 이미 배운 말은 known에 적는다(게임이 뜻부터 보여 주지 않고 먼저 듣고 해 보게 한다). known에 없는 말은 게임이 뜻을 바로 알려 주며 먼저 만나게 한다. 아직 배운 말이 없으면 그 게임의 단원에 든 말을 모두 건넨다 */
export function deckFor(name, units, done, missed = {}) {
  const all = reached(name, units, done), words = all.flatMap(wordsOf), had = words.filter(learned(done)), got = new Set([...had.map((x) => x.id), ...GAMES[name].asks]), items = had.length ? words.filter((x) => got.has(x.id)) : words;
  const wrong = new Set(Object.values(missed).flat().map((id) => `${id.slice(0, 3)}.${id.slice(4, 7)}`));
  return { id: `level-${GAMES[name].units[0]}`, app: 'level', grade: 4, title: all[0]?.title ?? {}, items, weak: had.filter((x) => wrong.has(x.id)).map((x) => x.id), known: had.map((x) => x.id) };
}
/** 결과를 말마다 하나로 모은다. right는 처음 답에서 스스로 알아들었으면 true, 놓쳤으면 false, 다시 듣거나 뜻을 보고 알아들었으면 null이다(놓친 말은 아니지만 아직 익은 말도 아니다). 아직 배우지 않은 말은 뺀다 */
export function heardOf(result, units, done) {
  const mine = known(units, done), seen = new Map();
  for (const x of result?.items ?? []) if (mine.has(x.id)) seen.set(x.id, [...(seen.get(x.id) ?? []), x]);
  return [...seen].map(([id, all]) => { const first = all.filter((x) => x.first); return { id, right: first.length ? first.every((x) => x.right) : all.every((x) => x.right) ? null : false }; });
}
/** 아직 배우지 않았는데 이 판에서 먼저 만나 알아들은 말. 점수로 세지 않고, 한 판 뒤에 들은 말들 곁에 함께 보여 준다 */
export function metOf(result, units, done) {
  const mine = known(units, done), all = new Set(units.flatMap(wordsOf).map((x) => x.id)); return [...new Set((result?.items ?? []).filter((x) => x.right && all.has(x.id) && !mine.has(x.id)).map((x) => x.id))];
}
/** 되살리기 하나를 앞두고 고를 수 있는 것들. 그날까지 배운 말이 하나라도 나오는 놀이만 선다. 게임으로 할 수 없는 공부면 list가 비어 있다 */
export function waysOf(id, units, done) {
  const mine = known(units, done), list = id in TURN ? Object.keys(GAMES).filter((g) => GAMES[g].asks.some((x) => mine.has(x))) : []; if (!list.length) return { list, best: 'paper' };
  return { list: [...list, 'paper'], best: TURN[id] === 'paper' || list.includes(TURN[id]) ? TURN[id] : list[0] };
}
/** 한 판 뒤에 종이에 남길 물음. 말마다 가장 어려운 물음 하나만 남긴다. 쓰기만 줄줄이 남으면 손이 지치니, 셋 중 둘을 넘으면 게임에 안 나온 말은 쓰기 대신 빈칸을 남긴다. 게임에서 놓친 말과 전에 틀린 물음은 그대로 둔다 */
export function remain(qs, heard, missed = []) {
  const got = new Map(heard.map((x) => [x.id, x.right])), wrong = new Set(missed), top = new Map();
  for (const q of qs) { const w = wordOf(q); if (!top.has(w) || q.step > top.get(w).step) top.set(w, q); }
  const heavy = () => [...top.values()].filter((q) => q.step === 3).length > top.size * 2 / 3;
  for (const [w, q] of [...top]) { if (!heavy()) break; const lighter = q.step === 3 && !got.has(w) && !wrong.has(q.id) && qs.find((x) => x.step === 2 && wordOf(x) === w); if (lighter) top.set(w, lighter); }
  return apart(qs.filter((q) => { const w = wordOf(q); return top.get(w) === q || got.get(w) === false || (wrong.has(q.id) && got.get(w) !== true); }));
}
/** 한 판 뒤의 첫 물음은 방금 그 이야기에서 잇는다. 놓친 말의 물음이 있으면 그것이, 없으면 그 묶음에 든 말의 빈칸 물음이 맨 앞으로 온다. 같은 말의 쉬운 물음을 앞지르지는 않는다 */
export function leadOff(qs, heard, deck) {
  const lost = new Set(heard.filter((x) => x.right === false).map((x) => x.id)), mine = new Set(deck.items.map((x) => x.id)), head = (i) => qs.findIndex((x) => wordOf(x) === wordOf(qs[i])) === i, by = (ok) => qs.findIndex((q, i) => ok(q) && head(i));
  const at = [by((q) => lost.has(wordOf(q))), by((q) => mine.has(wordOf(q)) && q.step === 2), by((q) => mine.has(wordOf(q)))].find((i) => i >= 0) ?? 0; return [qs[at], ...qs.slice(0, at), ...qs.slice(at + 1)].filter(Boolean);
}
/** 게임에서 알아들은 말은 뜻과 빈칸의 틀린 기록이 지워지고, 놓친 말은 빈칸 물음이 다음 되살리기에 다시 나온다. 도움을 받아 알아들은 말과 써 보는 물음의 기록은 그대로 둔다. 답: 새 missed */
export function noted(missed, heard) {
  const out = { ...missed };
  for (const { id, right } of heard) if (right !== null) { const unit = id.slice(0, 3), q = `${unit}-${id.slice(4)}`, had = out[unit] ?? []; out[unit] = right ? had.filter((x) => x !== `${q}-1` && x !== `${q}-2`) : [...had.filter((x) => x !== `${q}-2`), `${q}-2`]; }
  return out;
}
