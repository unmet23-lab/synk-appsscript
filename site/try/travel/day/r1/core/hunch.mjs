/* 고친 것에서 배운다. 같은 쪽을 가리키는 고침이 두 번 쌓이면, 그쪽으로 답을 바꿔 다시 짤지 하나만 권한다 */
import { PLACES, PLACE } from './places.mjs';
import { DO, FOOD, SUB, cuisine, chosen, sheet } from './names.mjs';
import { plan } from './plan.mjs';
import { moved } from './compare.mjs';

/* quiet가 이보다 낮으면 북적이는 곳, 높으면 조용한 곳이고, 바꾼 두 곳은 이만큼은 달라야 분위기를 바꾼 것으로 본다 */
const BUSY = .35, CALM = .65, APART = .2;
const kindOf = p => cuisine(p) || p.kind;
const tone = p => p.quiet <= BUSY ? -1 : p.quiet >= CALM ? 1 : 0;

/* 한 곳을 여러 번 고쳤으면 마지막에 남은 뜻 하나로 줄인다. 넣었다가 뺀 곳은 없던 일이고, 두 번 바꾼 자리는 처음 곳에서 나중 곳으로 바꾼 것이다 */
function settle(edits) {
  let list = [];
  for (const { how, id, to } of edits) {
    if (!PLACE[id] || how === 'swap' && !PLACE[to]) continue;
    list = list.filter(e => e.id !== id || e.how !== 'longer' && e.how !== 'shorter');
    if (how !== 'drop' && how !== 'swap') {
      list.push({ how, id });
      continue;
    }
    const was = list.find(e => e.how === 'add' ? e.id === id : e.to === id);
    list = list.filter(e => e !== was);
    const from = was ? was.how === 'swap' && was.id : id;
    if (how === 'drop') {
      if (from) list.push({ how, id: from });
    } else if (from !== to) {
      list.push(from ? { how, id: from, to } : { how: 'add', id: to });
    }
  }
  return list;
}

/* 고침 하나가 그 쪽을 가리키면 1, 반대쪽이면 -1, 상관없으면 0.
   머무는 시간은 볼거리에서만 듣는다. 밥을 오래 먹는 것은 그 음식이 더 좋다는 뜻이 아니다 */
const toward = k => ({ how, id, to }) => {
  const one = kindOf(PLACE[id]) === k;
  if (how === 'swap') return (kindOf(PLACE[to]) === k) - one;
  if (!one) return 0;
  if (how === 'add') return 1;
  if (how === 'drop') return -1;
  return PLACE[id].kind === 'eat' ? 0 : how === 'longer' ? 1 : -1;
};
const away = k => e => e.how === 'longer' ? -toward(k)(e) : e.how === 'shorter' ? 0 : -toward(k)(e);
/* side가 1이면 조용한 쪽, -1이면 북적이는 쪽. 빼거나 바꾼 것만 세고, 반대쪽 곳을 넣으셨으면 아닌 것으로 본다 */
const mood = side => ({ how, id, to }) => {
  const p = PLACE[id], from = tone(p) * side;
  if (how === 'add') return Math.min(0, from);
  if (how === 'drop') return -from;
  if (how !== 'swap' || Math.abs(PLACE[to].quiet - p.quiet) < APART) return 0;
  return from && Math.sign(PLACE[to].quiet - p.quiet) * side === -from ? -from : 0;
};

/* 고른 음식의 갈래를 내려놓으면 그 갈래의 자세한 음식도 함께 내려놓는다 */
const drop = (o, test) => Object.fromEntries(Object.entries(o).filter(([k]) => !test(k)));
const subsOf = (t, gone) => drop(t.sub, k => [...gone].some(g => k in (SUB[g] || {})));
const count = (stops, k) => stops.filter(s => kindOf(PLACE[s.id]) === k).length;
const mean = stops => stops.reduce((v, s) => v + PLACE[s.id].quiet, 0) / Math.max(1, stops.length);

/* 권할 수 있는 것들. vote는 고침을 읽는 법, t는 바꾼 답, kept는 새 하루(stops)가 지금 하루(was)보다 권한 말대로인지 */
function claims(t, edits) {
  const list = [], kinds = [...new Set(edits.flatMap(e => [e.id, e.to]).filter(Boolean).map(id => kindOf(PLACE[id])))];
  for (const k of kinds.filter(k => k in DO || k in FOOD)) {
    const g = k in FOOD ? 'food' : 'do', left = new Set(edits.filter(e => e.to && toward(k)(e) === 1).map(e => kindOf(PLACE[e.id])));
    const rest = Object.fromEntries(chosen(t[g]).filter(x => x !== k && !left.has(x)).map(x => [x, Math.min(.6, t[g][x])]));
    /* 끼니는 하루에 둘뿐이라 이미 다 바꾸셨으면 더 늘지 않는다 */
    const more = g === 'do' || k === 'cafe' ? 1 : 0;
    list.push({
      key: `more-${k}`, vote: toward(k), picked: true, say: { saw: g === 'food' && left.size ? [...left][0] : k, want: k },
      t: { ...t, [g]: { ...rest, [k]: 1 }, sub: g === 'food' ? subsOf(t, left) : t.sub },
      kept: (stops, was) => count(stops, k) >= Math.max(1, count(was, k) + more),
    });
    /* 그 음식 하나만 고르신 분이 두 집을 빼신 것은 다른 집을 찾으시는 것이다 */
    if (g === 'food' && t.food[k] && chosen(t.food).length === 1) continue;
    const skip = PLACES.filter(p => kindOf(p) === k && !t.must.includes(p.id)).map(p => p.id);
    list.push({
      key: `no-${k}`, vote: away(k), say: { saw: k, want: 'no' },
      t: { ...t, [g]: drop(t[g], x => x === k), sub: subsOf(t, [k]), skip: [...new Set([...t.skip, ...skip])] },
      kept: stops => stops.every(s => kindOf(PLACE[s.id]) !== k || t.must.includes(s.id)),
    });
  }
  for (const [want, saw, side, to] of [['quiet', 'lively', 1, .15], ['lively', 'quiet', -1, .85]]) {
    if (typeof t.mood === 'number' && (t.mood - .5) * side < -.2) continue;
    list.push({ key: want, vote: mood(side), say: { saw, want }, t: { ...t, mood: to }, kept: (stops, was) => (mean(stops) - mean(was)) * side > .03 });
  }
  return list;
}

/* 답지, 고침들, 지금 하루 → 권할 것 하나나 null. 방금 하신 고침까지 같은 쪽이고 반대로 고치신 것이 하나도 없을 때만,
   그리고 그 답으로 짠 하루가 정말로 달라지고 권한 말대로일 때만 권한다 */
export function hunch(raw, edits, stops) {
  const t = sheet(raw), list = settle(edits);
  if (list.length < 2) return null;
  const heard = claims(t, list).map(c => ({ ...c, votes: list.map(c.vote) }))
    .filter(c => c.votes.at(-1) === 1 && !c.votes.includes(-1))
    .filter(c => !c.picked || list.some((e, i) => c.votes[i] === 1 && e.how !== 'longer'))
    .map(c => ({ ...c, times: c.votes.filter(v => v === 1).length }))
    .filter(c => c.times > 1).sort((a, b) => b.times - a.times);
  if (!heard.length) return null;
  const base = plan(t, { fix: false });
  for (const { key, say, times, t: next, kept } of heard) {
    const day = plan(next, { fix: false });
    if (!day.stops.length || !moved(base, day) || !moved({ stops }, day)) continue;
    if (day.missing.length <= base.missing.length && kept(day.stops, stops)) return { key, say: { saw: say.saw, times, want: say.want }, t: next };
  }
  return null;
}
