/* 견주기. 답을 하나 바꾸면 하루가 얼마나 달라지는지 보고, 무엇을 물을지와 어떤 다른 하루를 보일지 정한다 */
import { PLACE } from './places.mjs';
import { DO, FOOD, SUB, WHO, AREA, chosen, top, sheet } from './names.mjs';
import { board, card, total } from './score.mjs';
import { survey, replay } from './search.mjs';
import { plan } from './plan.mjs';

/* 두 하루에서 달라진 곳의 수 */
export function moved(a, b) {
  const has = new Set(b.stops.map(s => s.id));
  return a.stops.filter(s => !has.has(s.id)).length;
}

/* ---------- 무엇을 물을까 ---------- */
const one = g => (t, k) => ({ ...t, [g]: { [k]: 1 } });
/* first는 처음 세 번 동안 앞세우는 만큼이다 */
const ASKS = {
  area: { open: t => !chosen(t.area).length && !t.must.length, options: () => Object.keys(AREA), answer: one('area'), first: 9 },
  do: { open: t => !chosen(t.do).length, options: () => Object.keys(DO), answer: one('do'), first: 6 },
  /* 밥 한 끼 들 시간이 없으면 음식을 묻지 않는다 */
  food: { open: t => !chosen(t.food).length && t.to - t.from >= 90, options: () => Object.keys(FOOD), answer: one('food'), first: 4 },
  sub: { open: t => chosen(t.food).length > 0 && !chosen(t.sub).length, options: t => Object.keys(SUB[top(t.food)] || {}), answer: one('sub'), first: 0 },
  mood: { open: t => t.mood === null, options: () => [.1, .9], answer: (t, mood) => ({ ...t, mood }), first: 0 },
  who: { open: t => !t.who, options: () => Object.keys(WHO), answer: (t, who) => ({ ...t, who }), first: 0 },
};
/* 지금 하루가 새 답에도 맞는 만큼. 새 답에는 어긋나는 하루면 아주 낮은 값을 준다 */
function worth(t, day) {
  const b = board(t);
  survey(b);
  const st = replay(b, day.stops.map(s => [card(b, PLACE[s.id]), s.stay]));
  return st ? total(b, st) : -Infinity;
}
/* 답마다 가볍게 짜 보고, 하루가 크게 달라지는 물음부터 준다. 지금 하루가 새 답에도 그만하면 달라지지 않는 것으로 친다 */
export function nextAsk(raw, asked = [], day = plan(raw, { fix: false })) {
  const t = sheet(raw);
  return Object.entries(ASKS).filter(([id, q]) => !asked.includes(id) && q.open(t)).map(([id, q]) => {
    const list = q.options(t).map(k => {
      const u = q.answer(t, k), other = plan(u, { quick: true });
      return other.score > worth(u, day) + .3 ? moved(day, other) : 0;
    });
    let change = list.reduce((n, v) => n + v, 0) / Math.max(1, list.length);
    if (asked.length < 3) change += q.first;
    /* 음식을 고른 바로 뒤에는 자세한 음식을 묻는 것이 자연스럽다 */
    if (id === 'sub' && asked.at(-1) === 'food') change += 2;
    return { id, change };
  }).sort((a, b) => b.change - a.change);
}

/* ---------- 답 하나만 바꾸면 ---------- */
const MOODS = ['조용함', '북적임'];
/* 고른 것 하나를 다른 것으로. 나머지 고른 것은 그대로 둔다 */
const trade = (t, g, from, to) => {
  const o = { ...t[g], [to]: t[g][from] };
  delete o[from];
  return { ...t, [g]: o };
};
function swaps(t, stops) {
  const list = [], put = (ask, say, u) => list.push({ ask, say, t: u }), many = k => stops.filter(s => PLACE[s.id].area === k).length;
  /* 늘 피하신다는 것은 권하지 않는다 */
  const open = table => Object.keys(table).filter(k => !t.hide?.[k]);
  const area = chosen(t.area).sort((a, b) => many(b) - many(a))[0], act = top(t.do), food = top(t.food);
  if (area) for (const k of Object.keys(AREA)) if (!t.area[k]) put('area', [AREA[area], AREA[k]], trade(t, 'area', area, k));
  if (act) for (const k of open(DO)) if (!t.do[k]) put('do', [DO[act], DO[k]], trade(t, 'do', act, k));
  if (food) {
    /* 갈래를 바꾸면 그 갈래의 자세한 음식도 함께 내려놓는다 */
    const sub = Object.fromEntries(Object.entries(t.sub).filter(([k]) => !(k in SUB[food])));
    for (const k of open(FOOD)) if (!t.food[k]) put('food', [FOOD[food], FOOD[k]], { ...trade(t, 'food', food, k), sub });
  }
  if (typeof t.mood === 'number') put('mood', t.mood < .5 ? MOODS : [...MOODS].reverse(), { ...t, mood: t.mood < .5 ? .85 : .15 });
  if (t.who) for (const k of Object.keys(WHO)) if (k !== t.who) put('who', [WHO[t.who], WHO[k]], { ...t, who: k });
  if (!list.length) for (const k of open(DO)) put('do', ['상관없음', DO[k]], { ...t, do: { [k]: 1 } });
  return list;
}
/* 답 하나만 바꾼 다른 하루 셋까지. 물음마다 하루가 가장 뚜렷이 달라지는 답을 하나씩 먼저 고르고, 모자라면 그다음 것으로 채운다.
   손으로 정한 곳은 그 자리와 시간을 지킨다. 바꾸는 것이 동네일 때, 내려놓는 동네에 있는 곳만 놓아준다 */
export function versus(raw, stops = plan(raw, { fix: false }).stops) {
  const t = sheet(raw), now = { stops }, mine = stops.filter(s => s.mine);
  const rows = swaps(t, stops).map(r => {
    const gone = r.ask === 'area' ? chosen(t.area).find(k => !r.t.area[k]) : null;
    const hold = new Map(mine.filter(s => PLACE[s.id].area !== gone).map(s => [s.id, s.stay])), day = plan(r.t, { quick: true, hold });
    return { ...r, hold, value: moved(now, day) - 2 * day.missing.length + (day.stops.length >= stops.length - 1 ? .5 : -1) };
  }).sort((a, b) => b.value - a.value);
  const first = rows.filter((r, i) => rows.findIndex(x => x.ask === r.ask) === i), order = [...first, ...rows.filter(r => !first.includes(r))], out = [];
  for (const { ask, say, t: u, hold } of order) {
    if (out.length === 3) break;
    const day = plan(u, { fix: false, hold });
    if (day.stops.length && moved(now, day)) out.push({ ask, say, t: u, stops: day.stops, missing: day.missing });
  }
  return out;
}
