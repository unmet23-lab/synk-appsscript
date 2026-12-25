/* 적어 둔 하루를 다시 편다. 저장한 하루, 받은 하루, 하던 하루가 모두 이 길로 돌아온다 */
import { retime } from './mend.mjs';
import { move } from './move.mjs';

const HERE = { how: 'walk', min: 0 };

/* 오는 길만 새로 적는다. 이미 길 위에 있는 하루는 시각을 건드리지 않는다 */
export const refill = stops => stops.map((s, i) => i ? { ...s, go: move(stops[i - 1].id, s.id) } : s);

/* 적힌 시각은 손님이 보고 정한 것이라 그대로 둔다. 늦어서 미뤄 둔 시간도 그 안에 들어 있다.
   그사이 길이 길어져 그 시각에 닿지 못하거나 여는 때가 달라졌을 때만 처음부터 다시 센다 */
export function reopen(stops, t) {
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
