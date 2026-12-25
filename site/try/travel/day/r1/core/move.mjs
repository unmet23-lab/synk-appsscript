/* 장소 사이를 옮기는 시간. 길 자료(ways.mjs)를 불러 쓰고, 자료가 없거나 모르는 곳이면 직선 거리로 어림한다 */
import * as ways from './ways.mjs';
import { PLACE } from './places.mjs';

/* 길 자료 없이 어림으로 셈하고 있으면 참이다. 화면은 이때 시간 앞에 「약」을 붙인다 */
export let rough = true;
let ready = !!ways.approx;
const memo = new Map();

const km = (a, b) => Math.hypot((a.lat - b.lat) * 110.98, (a.lon - b.lon) * 88.2);

/* 길 자료의 표와 견줘 고른 값이다. 1킬로미터를 걷는 데 23분, 타면 드나들고 기다리는 24분에 1킬로미터마다 2.6분 */
function guess(a, b) {
  const far = km(a, b), walk = Math.max(1, Math.round(far * 23));
  return walk <= 26 ? { how: 'walk', min: walk } : { how: 'subway', min: Math.round(24 + far * 2.6) };
}

function measure(a, b) {
  if (ready) {
    const min = ways.minutes(a, b);
    if (min >= 0) return ways.approx ? { how: ways.how(a, b), min, rough: true } : { how: ways.how(a, b), min };
  }
  return { ...guess(PLACE[a], PLACE[b]), rough: true };
}

/* 장소 번호 둘 → { how: 'walk' | 'subway' | 'bus', min }. 어림이면 rough가 붙는다. 짜는 셈이 수만 번 부르므로 표에 담아 둔다 */
export function move(a, b) {
  let row = memo.get(a);
  if (!row) memo.set(a, row = new Map());
  let go = row.get(b);
  if (!go) row.set(b, go = measure(a, b));
  return go;
}

async function read(base, get) {
  try {
    await ways.load(base, get);
    ready = true;
    rough = !!ways.approx;
  } catch { /* 연결이 끊겨도 하루는 짜져야 한다 */ }
  memo.clear();
  return !rough;
}
/* 자료를 부른다. 못 불러도 오류를 내지 않고 어림으로 잇는다. 제대로 불렀으면 참을 돌려준다.
   화면과 셈하는 쪽이 저마다 불러도 같은 자료는 한 번만 받고, 못 받았으면 다음에 다시 받는다 */
const asked = new Map();
export function load(base, get) {
  if (!asked.has(base)) asked.set(base, read(base, get).then(ok => ok || asked.delete(base) && false));
  return asked.get(base);
}

const line = (from, to, name, go) => {
  const meters = Math.round(km(from, to) * 1300), leg = { minutes: go.min, meters, approx: true, from: from.name, to: name };
  const points = [[from.lon, from.lat], [to.lon, to.lat]];
  return { minutes: go.min, meters, approx: true, legs: [go.how === 'walk' ? { kind: 'walk', ...leg, line: points } : { kind: 'bus', ...leg, path: points }] };
};

/* 지도에 놓을 길. 자료가 없으면 두 곳을 곧게 잇는다 */
export function path(a, b) {
  return (ready && ways.path(a, b)) || line(PLACE[a], PLACE[b], PLACE[b].name, guess(PLACE[a], PLACE[b]));
}

/* 지금 선 자리 [경도, 위도]에서 b까지 */
export function near(spot, b) {
  const here = { lon: spot[0], lat: spot[1], name: '' };
  return (ready && ways.near(spot, b)) || line(here, PLACE[b], PLACE[b].name, guess(here, PLACE[b]));
}
