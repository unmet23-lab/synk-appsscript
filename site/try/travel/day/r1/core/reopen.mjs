/* 적어 둔 하루를 다시 편다. 저장한 하루, 받은 하루, 하던 하루가 모두 이 길로 돌아온다 */
import { PLACE } from './places.mjs';
import { now, plus } from './calendar.mjs';
import { rest } from './hours.mjs';
import { move, rough } from './move.mjs';
import { chosen } from './names.mjs';
import { fit, five } from './score.mjs';
import { retime, ease, others, late } from './mend.mjs';

const HERE = { how: 'walk', min: 0 };

/* 오는 길만 새로 적는다. 이미 길 위에 있는 하루는 시각을 건드리지 않는다 */
export const refill = stops => stops.map((s, i) => i ? { ...s, go: move(stops[i - 1].id, s.id) } : s);

/* 적힌 시각은 손님이 보고 정한 것이라 그대로 둔다. 늦어서 미뤄 둔 시간도 그 안에 들어 있다.
   그사이 길이 길어져 그 시각에 닿지 못하거나 여는 때가 달라졌을 때만 처음부터 다시 센다.
   그렇게 센 하루에 들어가지 못하는 곳이 새로 생기면 곳과 차례는 두고 머무는 시간만 조금씩 고친다. 길을 어림으로 셀 때는 고치지 않는다 */
export function reopen(stops, t) {
  const list = again(stops, t), hurt = all => all.some(s => s.late);
  if (rough || !hurt(list) || hurt(stops)) return list;
  const eased = ease(list, t);
  return hurt(eased) ? list : eased;
}
function again(stops, t) {
  const out = [];
  for (const [i, s] of refill(stops).entries()) {
    const wait = i ? s.arrive - stops[i - 1].leave - s.go.min : 0;
    /* 한 곳씩 따로 세어 그 시각에 들어갈 수 있는지 본다 */
    const [now] = wait < 0 ? [] : retime([{ ...s, go: s.go || HERE, wait: 0 }], t);
    if (now?.arrive !== s.arrive) return retime(stops, t);
    out.push({ ...now, go: i ? s.go : null, wait });
  }
  return out;
}

/* 지난 하루를 다시 갈 가장 가까운 날. 오늘의 시작 시각이 지났으면 내일이다 */
export const soonest = (t, at = now()) => at.minute <= t.from ? at.date : plus(at.date, 1);

/* 적힌 하루를 다른 날로 옮긴다. 그날 쉬는 곳은 그 자리에 어울리는 가까운 곳으로 바꾸고(swap), 없으면 뺀다(cut).
   그래도 들어갈 수 없는 곳이 남으면 덜 맞는 곳부터 뺀다(lost). 갈 수 있는 곳이 하나도 없으면 하나는 남겨 둔다 */
export function shift(stops, t) {
  const swap = [], cut = [], lost = [], shut = s => !!rest(PLACE[s.id], t.date);
  let list = retime(stops, t);
  while (list.some(shut)) {
    const i = list.findIndex(shut), s = list[i], [to] = others(list, i, t, 1);
    if (!to && list.length === 1) break;
    if (to) {
      const p = PLACE[to.id], far = chosen(t.area).length > 0 && !t.area[p.area];
      list[i] = { ...s, id: p.id, far, stay: Math.max(30, five(p.stay * 1.1)), why: fit(p, t).why, mine: false };
      swap.push([s.id, p.id]);
    } else {
      list = list.filter(x => x !== s).map((x, k) => k ? x : { ...x, go: null, wait: 0 });
      cut.push(s.id);
    }
    list = ease(list, t);
  }
  if (list.some(s => s.late)) {
    const r = late(list, t, { now: t.from });
    if (!r.stops.some(s => s.late)) {
      list = r.stops;
      lost.push(...r.cut);
    }
  }
  return { stops: list, swap, cut, lost };
}
