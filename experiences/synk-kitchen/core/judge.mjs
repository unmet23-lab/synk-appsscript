// 손님의 말과 그릇 속을 견준다. 맞고 틀림을 점수로 매기지 않고, 어긋난 만큼 어떤 맛이 나는지를 돌려준다.
import { ITEMS } from './words.mjs';

/** 조건 하나: { item, n } 또는 { item, amt: 'many' | 'few' | 'some' | 'none' }. 국물은 { item: 'soup', amt: 'apart' | 'with' } */
export function meets(want, have = 0) {
  const k = ITEMS[want.item]; if (want.item === 'soup') return (have > 0) === (want.amt === 'apart') ? 'ok' : have > 0 ? 'apart' : 'mixed';
  if (want.n != null) return have === want.n ? 'ok' : have === 0 ? 'missing' : have < want.n ? 'less' : 'more';
  if (want.amt === 'none') return have === 0 ? 'ok' : 'more';
  if (have === 0) return 'missing';
  if (want.amt === 'many') return have >= k.many ? 'ok' : 'less';
  if (want.amt === 'few') return have <= k.few ? 'ok' : 'more';
  return 'ok';
}

/** 「아무거나」로 친 건더기의 양. 파는 한 줌을 하나로 센다 */
export const heapOf = (bowl) => Object.entries(bowl).reduce((a, [item, n]) => a + (n > 0 && ITEMS[item] && item !== 'gochu' ? (item === 'pa' ? n / ITEMS.pa.few : n) : 0), 0);
/** 「아무거나」에 모자라지 않은가. free가 수면 그만큼은 담아야 「많이」고, 참이면 무엇이든 조금만 들어도 된다 */
export const plenty = (free, bowl) => { const n = heapOf(bowl); return free === true ? n > 0 : n > free - 1e-6; };

/** 매운 정도 0~4. 손님이 바란 매운맛과 견줘 넘친 만큼이 불이 된다 */
export const heatOf = (gochu) => Math.min(4, gochu);

export function judge(order, bowl) {
  const marks = order.want.map((w, i) => { const have = bowl[w.item] ?? 0, how = meets(w, have); return { i, item: w.item, want: w, have, ok: how === 'ok', how, gap: w.n != null ? w.n - have : 0 }; });
  const named = new Set(order.want.map((w) => w.item)), extra = Object.entries(bowl).filter(([item, n]) => n > 0 && !named.has(item) && !(order.free && ITEMS[item])).map(([item, n]) => ({ item, n }));
  if (order.free) { const all = heapOf(bowl), ok = plenty(order.free, bowl); marks.push({ i: -1, item: 'any', want: { item: 'any' }, have: all, ok, how: ok ? 'ok' : all ? 'less' : 'missing', gap: 0 }); }
  const g = order.want.find((w) => w.item === 'gochu'), have = bowl.gochu ?? 0, cap = !g ? (order.free ? 99 : 0) : g.amt === 'none' ? 0 : g.n ?? (g.amt === 'few' ? ITEMS.gochu.few : 99);          // 아무거나 달라는 손님은 고추장도 아무거나에 든다
  const hot = Math.max(0, have - cap), good = marks.filter((m) => m.ok).length, all = marks.length + extra.length;
  return { marks, extra, hot, tears: g?.amt === 'many' && have >= ITEMS.gochu.many, score: all ? good / all : 0, ok: good === all };
}

/** 틀렸을 때 손님에게 일어나는 일의 차례. 웃긴 것 하나 먼저, 그다음 더 달라는 말 */
export function troubles(r) {
  const out = [], bad = r.marks.filter((m) => !m.ok);
  if (r.hot) out.push({ kind: 'hot', item: 'gochu', much: r.hot });
  for (const m of bad) if (m.how === 'more' && m.item !== 'gochu') out.push({ kind: 'more', item: m.item, how: m.want.amt === 'none' ? 'gone' : 'more', much: m.have - (m.want.n ?? ITEMS[m.item]?.few ?? 0) });
  for (const m of bad) if (m.item === 'soup') out.push({ kind: 'soup', item: 'soup', how: m.how });
  for (const e of r.extra) if (e.item !== 'gochu') out.push({ kind: 'extra', item: e.item, much: e.n });
  for (const m of bad) if (m.how === 'missing' || m.how === 'less') out.push({ kind: 'less', item: m.item, how: m.how === 'missing' ? 'none' : 'less', gap: m.want.n != null ? m.gap : 0 });
  return out;
}
