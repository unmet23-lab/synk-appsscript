/* 서울 하루의 길. 장소 사이를 걷고 지하철과 버스를 타는 길과 걸리는 시간을 읽는다.
   셈은 미리 해 두었고, 여기서는 표에서 분을 읽고 줄인 그물에서 길 모양만 다시 찾는다.

   await load(base) 뒤에 부른다. a와 b는 장소 번호, near의 첫 값은 [경도, 위도]다.
     minutes(a, b)  걸리는 분. 가는 길과 오는 길이 다를 수 있다
     how(a, b)      'walk' | 'subway' | 'bus'. 'bus'에는 지하철 다리가 섞일 수 있다
     path(a, b)     { minutes, meters, legs }
     near(자리, b)  장소가 아닌 자리에서 b까지의 어림 */
import { REACH, byRail, insideSecs, metersOf, railLegs, rails, gates, stationTitle, stations } from './ways-rail.mjs';

/* 자료를 짓는 스크립트가 앱과 같은 셈을 쓰도록 이 파일 하나에서 내보낸다 */
export { byRail, gates, metersOf, rails, ride, stations } from './ways-rail.mjs';

export const credit = '길 자료 © OpenStreetMap 기여자(ODbL), 서울 열린데이터광장(도보 네트워크, 버스 노선과 정류소), '
  + '서울교통공사(역 사이와 환승 시간), 역 자리 한국어 위키백과(CC BY-SA). 걸리는 시간은 미리 셈한 어림입니다.';

/* ===== 걷는 그물 ===== */

/* 값이 가장 작은 것부터 꺼내는 더미. 그물을 펼 때 수만 번 불려 값과 점을 두 배열에 나눠 둔다 */
class Heap {
  constructor() {
    this.keys = [];
    this.values = [];
  }

  get size() {
    return this.keys.length;
  }

  push(key, value) {
    const { keys, values } = this;
    let i = keys.length;
    keys.push(key);
    values.push(value);
    while (i) {
      const up = (i - 1) >> 1;
      if (keys[up] <= key) break;
      keys[i] = keys[up];
      values[i] = values[up];
      i = up;
    }
    keys[i] = key;
    values[i] = value;
  }

  pop() {
    const { keys, values } = this;
    const top = [keys[0], values[0]];
    const key = keys.pop();
    const value = values.pop();
    const n = keys.length;
    if (!n) return top;
    let i = 0;
    for (;;) {
      let down = i * 2 + 1;
      if (down >= n) break;
      if (down + 1 < n && keys[down + 1] < keys[down]) down += 1;
      if (keys[down] >= key) break;
      keys[i] = keys[down];
      values[i] = values[down];
      i = down;
    }
    keys[i] = key;
    values[i] = value;
    return top;
  }
}

/* x와 y는 점의 자리, E는 변 { a, b, secs }의 목록이다
   변 i는 두 번호를 갖는다. i * 2는 a에서 b로, i * 2 + 1은 거꾸로 가는 쪽이다 */
export function makeNet(x, y, E) {
  const n = x.length;
  const head = new Int32Array(n).fill(-1);
  const next = new Int32Array(E.length * 2);
  const to = new Int32Array(E.length * 2);
  const link = (e, from, goal) => {
    to[e] = goal;
    next[e] = head[from];
    head[from] = e;
  };
  E.forEach(({ a, b }, i) => {
    link(i * 2, a, b);
    link(i * 2 + 1, b, a);
  });
  return { n, x, y, E, head, next, to };
}

/* starts [[점, 이미 든 초]]에서 그물을 편다. cost는 점마다 걸리는 초, via는 그 점에 닿은 변이다 */
export function spread(G, starts, { limit = Infinity, goal = -1 } = {}) {
  const cost = new Float64Array(G.n).fill(Infinity);
  const via = new Int32Array(G.n).fill(-1);
  const heap = new Heap();
  const first = new Set(starts.map(([u]) => u));
  for (const [u, secs] of starts) {
    if (secs >= cost[u]) continue;
    cost[u] = secs;
    heap.push(secs, u);
  }
  while (heap.size) {
    const [secs, u] = heap.pop();
    if (secs > cost[u]) continue;
    if (u === goal || secs > limit) break;
    /* 장소, 출구, 정류소는 닿는 곳일 뿐 지름길이 아니다 */
    if (G.end && G.end[u] && !first.has(u)) continue;
    for (let e = G.head[u]; e >= 0; e = G.next[e]) {
      const v = G.to[e];
      const total = secs + G.E[e >> 1].secs;
      if (total >= cost[v]) continue;
      cost[v] = total;
      via[v] = e;
      heap.push(total, v);
    }
  }
  return { cost, via };
}

/* spread의 via를 거슬러 올라가 to까지 지난 변을 차례대로 */
export function trace(G, via, to) {
  const edges = [];
  let u = to;
  while (via[u] >= 0) {
    edges.push(via[u]);
    u = G.to[via[u] ^ 1];
  }
  return { from: u, edges: edges.reverse() };
}

/* ===== 고르기 ===== */

const EASY_WALK = 22; // 이만큼은 타는 것이 빨라도 걷는다(분)
const LONG_WALK = 40; // 이보다 길면 탈 것이 있는 한 걷지 않는다(분)
const SLACK = 5; // 이만큼까지는 더 걸려도 편한 쪽을 고른다(분)

/* 걷기(초), 지하철과 버스({ secs } 또는 null) 가운데 사람이 고를 쪽과 분 */
export function choose(walk, rail, bus) {
  const toMinutes = secs => (secs < Infinity ? Math.round(secs / 60) : Infinity);
  const onFoot = toMinutes(walk);
  const byTrain = rail ? toMinutes(rail.secs) : Infinity;
  const byBus = bus ? toMinutes(bus.secs) : Infinity;

  const nothingToRide = byTrain === Infinity && byBus === Infinity;
  const walkable = onFoot <= LONG_WALK && onFoot <= Math.min(byTrain, byBus) + SLACK;
  if (onFoot <= EASY_WALK || walkable || nothingToRide) return ['walk', Math.max(1, onFoot)];
  return byTrain <= byBus + SLACK ? ['subway', byTrain] : ['bus', byBus];
}

/* 전체 분을 다리마다의 초에 맞춰 나눈다. 따로 반올림하면 합이 어긋나서, 버린 몫이 큰 다리부터 1분씩 돌려준다 */
function split(total, secs) {
  const sum = secs.reduce((a, b) => a + b, 0) || 1;
  const exact = secs.map(s => s / sum * total);
  const minutes = exact.map(Math.floor);
  const order = exact.map((v, i) => [v - minutes[i], i]).sort((a, b) => b[0] - a[0]);
  const left = total - minutes.reduce((a, b) => a + b, 0);
  for (let k = 0; k < left; k += 1) minutes[order[k % order.length][1]] += 1;
  return minutes;
}

/* ===== 자료 읽기 ===== */

const WAY = ['walk', 'subway', 'bus'];
const BUS = ['간선', '지선', '마을', '광역', '순환'];
const GRID = 1e5; // 그물의 자리는 0.00001도를 한 칸으로 적었다
const CELL_X = .882; // 그 한 칸의 동서와 남북 길이(미터)
const CELL_Y = 1.1098;

let D = null; // 펴 놓은 자료

/* base는 table.json, net.json, bus.json이 있는 자리다. 브라우저 밖에서는 read(이름)로 파일을 읽어 준다 */
export async function load(base = new URL('./ways/', import.meta.url).href, read) {
  const get = read ? name => readWith(read, name) : name => fetchFrom(base, name);
  D = unpack(...await Promise.all(['table.json', 'net.json', 'bus.json'].map(get)));
  return { places: D.count, built: D.built };
}

async function fetchFrom(base, name) {
  const folder = new URL(base, globalThis.location?.href ?? import.meta.url);
  const answer = await fetch(new URL(name, folder));
  if (!answer.ok) throw Error(`길 자료를 부르지 못했습니다: ${name} ${answer.status}`);
  return answer.json();
}

async function readWith(read, name) {
  const got = await read(name);
  if (typeof got === 'string') return JSON.parse(got);
  return got instanceof Uint8Array ? JSON.parse(new TextDecoder().decode(got)) : got;
}

/* 표는 한 글자에 분과 가는 법을 함께 적었다(분 * 3 + 가는 법 + 40)
   table은 뒤 장소에서 앞 장소로 가는 값, back은 거꾸로 가는 값이다. back의 분은 table과의 차이에 60을 더해 적었다 */
function readTable({ ids, table, back }) {
  const n = ids.length;
  const minute = new Uint8Array(n * n);
  const way = new Uint8Array(n * n);
  let k = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < i; j += 1, k += 1) {
      const there = table.charCodeAt(k) - 40;
      const again = back.charCodeAt(k) - 40;
      const go = Math.floor(there / 3);
      minute[i * n + j] = go;
      way[i * n + j] = there % 3;
      minute[j * n + i] = go + Math.floor(again / 3) - 60;
      way[j * n + i] = again % 3;
    }
  }
  return { minute, way };
}

/* 점의 자리. 앞 점과의 차이로 적혀 있다 */
function readPoints(flat) {
  const n = flat.length / 2;
  const x = new Int32Array(n);
  const y = new Int32Array(n);
  let px = 0;
  let py = 0;
  for (let i = 0; i < n; i += 1) {
    px += flat[i * 2];
    py += flat[i * 2 + 1];
    x[i] = px;
    y[i] = py;
  }
  return { x, y };
}

/* 변마다 [앞 변의 a와의 차이, b - a, 미터, 초, 계단, 꺾인 점의 수, 꺾인 점들] */
function readEdges(flat) {
  const E = [];
  let a = 0;
  let i = 0;
  while (i < flat.length) {
    const [step, reach, meters, secs, stairs, bends] = flat.slice(i, i + 6);
    const end = i + 6 + bends * 2;
    a += step;
    E.push({ a, b: a + reach, meters, secs, stairs, mid: flat.slice(i + 6, end) });
    i = end;
  }
  return E;
}

function unpack(table, net, bus) {
  const [lon0, lat0] = net.at;
  const degrees = (x, y) => [+(lon0 + x / GRID).toFixed(5), +(lat0 + y / GRID).toFixed(5)];
  /* 앞 점과의 차이로 적은 줄을 [경도, 위도]의 줄로 */
  const lineOf = flat => {
    const { x, y } = readPoints(flat);
    return Array.from(x, (px, i) => degrees(px, y[i]));
  };

  /* 그물의 점은 장소, 출구, 정류소, 길의 점 차례로 들어 있다 */
  const count = table.ids.length;
  const { x, y } = readPoints(net.n);
  const exitNode = net.x.map((_, i) => count + i);
  const stopNode = bus.stops.map((_, i) => count + net.x.length + i);
  const firstRoad = count + net.x.length + bus.stops.length;
  const G = makeNet(x, y, readEdges(net.e));
  G.end = new Uint8Array(G.n).fill(1, 0, firstRoad);

  const R = rails(net.lines.map(([line, stops]) => [
    line,
    stops.map(([name, px, py, secs, track]) => [name, ...degrees(px, py), secs, lineOf(track)]),
  ]), net.swap);
  const platforms = gates(R, net.x.map(([name, ref], i) => {
    const [lon, lat] = degrees(x[exitNode[i]], y[exitNode[i]]);
    return { name, ref, lon, lat };
  }));

  /* 버스가 낀 짝(앞 장소 * 장소 수 + 뒤 장소)마다 타는 차례의 번호 */
  const trips = new Map();
  for (let i = 0, pair = 0; i < bus.pairs.length; i += 2) {
    pair += bus.pairs[i];
    trips.set(pair, bus.pairs[i + 1]);
  }

  return {
    count, built: table.built, ids: table.ids, names: table.names, no: new Map(table.ids.map((id, i) => [id, i])),
    ...readTable(table),
    G, firstRoad, degrees, origin: net.at,
    R, exits: net.x, exitNode, platforms,
    bus, stopNode, trips, lineOf, links: bus.links.map(() => null),
  };
}

const pointOf = v => D.degrees(D.G.x[v], D.G.y[v]);

/* ===== 표 읽기 ===== */

export const has = id => !!D && D.no.has(id);

export function minutes(a, b) {
  const i = D.no.get(a);
  const j = D.no.get(b);
  return i === undefined || j === undefined ? NaN : D.minute[i * D.count + j];
}

export function how(a, b) {
  const i = D.no.get(a);
  const j = D.no.get(b);
  if (i === undefined || j === undefined) return undefined;
  return i === j ? 'walk' : WAY[D.way[i * D.count + j]];
}

/* 장소의 [경도, 위도]. 모르는 번호면 null */
export function placeAt(id) {
  const i = D.no.get(id);
  return i === undefined ? null : pointOf(i);
}

/* ===== 걷는 다리 ===== */

const MANY_STEPS = 6; // 이보다 짧은 계단은 알리지 않는다(미터)

/* 변 하나의 점들. 변은 a에서 b로 적혀 있어 거꾸로 걸을 때는 뒤집는다 */
function edgePoints(e) {
  const { G } = D;
  const { a, b, mid } = G.E[e >> 1];
  let x = G.x[a];
  let y = G.y[a];
  const points = [[x, y]];
  for (let k = 0; k < mid.length; k += 2) {
    x += mid[k];
    y += mid[k + 1];
    points.push([x, y]);
  }
  points.push([G.x[b], G.y[b]]);
  return e & 1 ? points.reverse() : points;
}

/* 편 그물에서 to까지 걷는 줄. back이면 to에서 떠나는 쪽으로 뒤집는다 */
function walkLine(via, to, back) {
  const line = [];
  let meters = 0;
  let secs = 0;
  let steps = 0;
  for (const e of trace(D.G, via, to).edges) {
    const edge = D.G.E[e >> 1];
    meters += edge.meters;
    secs += edge.secs;
    steps += edge.stairs;
    const points = edgePoints(e);
    for (const [x, y] of line.length ? points.slice(1) : points) line.push(D.degrees(x, y));
  }
  if (back) line.reverse();
  return { meters, line, stairs: steps >= MANY_STEPS, secs };
}

/* 문은 편 그물에서 역이나 정류소로 들어가는 자리다.
   { node, inside, name, exit }. node는 그물의 점, inside는 거기서 승강장까지의 초, exit는 출구 번호다
   그물에서 먼 자리에서 역까지 곧게 어림한 문은 node 대신 secs, meters, line을 갖는다 */

const CROW_TIRE = 1.1; // 곧게 어림한 길은 그만큼 못 미덥게 본다

function busDoor(S, stop) {
  const node = D.stopNode[stop];
  return S.cost[node] < Infinity ? { node, inside: 0, name: D.bus.stops[stop][0] } : null;
}

function railDoor(S, station) {
  const found = stations(D.platforms, D.exitNode, S.cost).find(([s]) => s === station);
  const crow = S.crow?.get(station);
  if (crow && (!found || crow.secs * CROW_TIRE + crow.inside < found[1])) return crow;
  if (!found) return null;
  const [, , exit, inside] = found;
  const [name, number] = D.exits[exit];
  return { node: D.exitNode[exit], inside, name: stationTitle(name), exit: number };
}

const doorTo = (S, kind, stop) => (kind === 'bus' ? busDoor(S, stop) : railDoor(S, stop));

/* 편 그물의 한가운데와 문 사이를 걷는 다리. back이면 문에서 나오는 쪽이다. other는 문이 아닌 쪽의 이름 */
function walkLeg(S, door, other, back) {
  const names = back ? { from: door.name, to: other } : { from: other, to: door.name };
  if (door.line) {
    const { meters, line, secs } = door;
    return { kind: 'walk', meters, line: line.map(p => [...p]), stairs: false, secs, ...names };
  }
  const exit = door.exit ? { exit: door.exit } : {};
  return { kind: 'walk', ...walkLine(S.via, door.node, back), ...names, ...exit };
}

/* ===== 타는 길을 다리로 풀기 ===== */

const CHANGE = 480; // 갈아타려고 걷는 가장 먼 시간(초)

/* 자료에 적힌 타는 차례를 { kind, from, to }로 편다. from과 to는 정류소나 역의 번호다
   0 이상은 버스 타기의 번호, 음수는 지하철이고 -1 - (탄 역 * 1000 + 내린 역)이다 */
function hopsOf(trip) {
  return D.bus.trips[trip].map(code => {
    if (code >= 0) {
      const [from, to] = D.bus.rides[code];
      return { kind: 'bus', from, to, ride: code };
    }
    const pair = -1 - code;
    return { kind: 'subway', from: Math.floor(pair / 1000), to: pair % 1000 };
  });
}

function busLeg(no) {
  const [from, to, route, start, stops, ride, wait, lines] = D.bus.rides[no];
  const path = [];
  for (const link of D.bus.routes[route][1].slice(start, start + stops)) {
    D.links[link] ??= D.lineOf(D.bus.links[link]);
    const points = D.links[link];
    for (const p of path.length ? points.slice(1) : points) path.push([...p]);
  }
  const names = lines.map(line => D.bus.lines[line][0]);
  return {
    kind: 'bus',
    approx: true,
    line: names[0],
    type: BUS[D.bus.lines[lines[0]][1]],
    lines: names, // 함께 탈 수 있는 번호. 타는 시간이 짧은 차례다
    from: D.bus.stops[from][0],
    to: D.bus.stops[to][0],
    stopNo: D.bus.stops[from][1],
    stops,
    secs: ride + wait,
    wait,
    ride,
    path,
  };
}

function subwayLegs(hop, enter, leave) {
  const spot = door => (door.node === undefined ? null : pointOf(door.node));
  return railLegs(D.R, {
    from: hop.from,
    to: hop.to,
    insideIn: enter.inside,
    insideOut: leave.inside,
    enter: spot(enter),
    leave: spot(leave),
  });
}

/* 내려서 다음 것을 타러 가기. leave는 내린 문, enter는 다시 탈 문, walk는 그 사이를 걷는 다리다
   지하철끼리 갈아타는 일은 railLegs 안에서 끝나므로 둘 가운데 하나는 늘 버스다 */
function changeBetween(hop, next) {
  if (hop.kind === 'bus' && next.kind === 'bus' && hop.to === next.from) {
    const here = { inside: 0, name: D.bus.stops[hop.to][0] };
    return { leave: here, enter: here };
  }
  /* 정류소에서 그물을 펴고, 지하철에서 버스로 갈아탈 때는 거꾸로 걷는다 */
  const back = hop.kind === 'subway';
  const stop = back ? next.from : hop.to;
  const S = spread(D.G, [[D.stopNode[stop], 0]], { limit: CHANGE });
  const far = back ? railDoor(S, hop.to) : doorTo(S, next.kind, next.from);
  if (!far) return null;
  const here = { inside: 0, name: D.bus.stops[stop][0] };
  const walk = walkLeg(S, far, here.name, back);
  return back ? { leave: far, enter: here, walk } : { leave: here, enter: far, walk };
}

/* 타는 차례 하나를 다리로 푼다. A는 떠나는 곳, B는 닿는 곳에서 편 그물이고 from과 to는 그곳의 이름이다 */
function legsBy(hops, A, B, from, to) {
  const goal = hops.at(-1);
  const last = doorTo(B, goal.kind, goal.to);
  let enter = doorTo(A, hops[0].kind, hops[0].from);
  if (!enter || !last) return null;

  const legs = [walkLeg(A, enter, from)];
  for (const [k, hop] of hops.entries()) {
    const change = hop === goal ? { leave: last } : changeBetween(hop, hops[k + 1]);
    if (!change) return null;
    legs.push(...(hop.kind === 'bus' ? [busLeg(hop.ride)] : subwayLegs(hop, enter, change.leave)));
    if (change.walk) legs.push(change.walk);
    enter = change.enter;
  }
  legs.push(walkLeg(B, last, to, true));
  return legs;
}

/* 다리에 분을 나눠 적고 길 하나로 묶는다 */
function wrap(total, legs, extra) {
  const share = split(total, legs.map(leg => leg.secs));
  legs.forEach((leg, k) => {
    leg.minutes = share[k];
    for (const part of ['ride', 'wait', 'inside']) {
      if (part in leg) leg[part] = Math.round(leg[part] / 60);
    }
    delete leg.secs;
  });
  const meters = legs.reduce((sum, leg) => sum + (leg.kind === 'walk' ? leg.meters : 0), 0);
  return { minutes: total, meters: Math.round(meters), ...extra, legs };
}

/* ===== 장소에서 장소로 ===== */

const spreadFrom = i => spread(D.G, [[i, 0]], { limit: REACH });
const platformsFrom = S => stations(D.platforms, D.exitNode, S.cost);

/* 분으로 나누기 전의 다리. 자료를 확인하는 스크립트가 표와 견주는 데도 쓴다 */
export function legsOf(a, b) {
  const i = D.no.get(a);
  const j = D.no.get(b);
  const [from, to] = [D.names[i], D.names[j]];
  const way = how(a, b);
  if (way === 'walk') {
    const { via } = spread(D.G, [[i, 0]], { goal: j });
    return [{ kind: 'walk', ...walkLine(via, j), from, to }];
  }

  const A = spreadFrom(i);
  const B = spreadFrom(j);
  if (way === 'bus') return legsBy(hopsOf(D.trips.get(i * D.count + j)), A, B, from, to);
  const best = byRail(D.R, platformsFrom(A), platformsFrom(B));
  return best && legsBy([{ kind: 'subway', from: best.from, to: best.to }], A, B, from, to);
}

export function path(a, b) {
  if (!D.no.has(a) || !D.no.has(b)) return null;
  if (a === b) return { minutes: 0, meters: 0, legs: [] };
  const legs = legsOf(a, b);
  return legs && wrap(minutes(a, b), legs, how(a, b) === 'bus' ? { approx: true } : {});
}

/* ===== 지금 선 자리에서 ===== */

const HERE = '지금 자리';
const PACE = 63.5 / 60; // 어림할 때 걷는 빠르기(초당 미터)
const BEND = 1.35; // 곧은 거리에 곱해 돌아가는 몫을 어림한다
const NEAR_BEND = 1.3; // 가까운 길까지 나가는 동안은 덜 돈다
const RIDE_FROM = 900; // 이보다 가까우면 탈 것을 찾지 않는다(미터)

/* 그물이 닿지 않는 자리에서는 둘레 역까지 곧게 걷는 것으로 어림한다. 역마다의 문을 돌려준다 */
function crowDoors(here, known) {
  const doors = new Map();
  if (known.length > 5) return doors;
  const list = D.R.node.map((station, s) => {
    const spot = [station.lon, station.lat];
    return { s, station, spot, meters: metersOf(here, spot) * BEND };
  });
  list.sort((p, q) => p.meters - q.meters).forEach(({ s, station, spot, meters }, k) => {
    /* 아주 먼 자리에서도 갈 길이 하나는 나오게 가장 가까운 네 곳은 늘 넣는다 */
    if (meters >= 3400 && k >= 4) return;
    doors.set(s, {
      secs: meters / PACE,
      meters: Math.round(meters),
      inside: insideSecs(station.line),
      name: stationTitle(station.name),
      line: [here, spot],
    });
  });
  return doors;
}

/* 둘레 700m 안의 길에서 가까운 몇 곳까지 곧게 나간 것으로 보고 그물을 편다 */
function spreadAround([lon, lat], here) {
  const { G, origin } = D;
  const x = (lon - origin[0]) * GRID;
  const y = (lat - origin[1]) * GRID;
  const roads = [];
  for (let v = D.firstRoad; v < G.n; v += 1) {
    const meters = Math.hypot((G.x[v] - x) * CELL_X, (G.y[v] - y) * CELL_Y);
    if (meters < 700) roads.push([meters, v]);
  }
  roads.sort((p, q) => p[0] - q[0]);
  const starts = roads.slice(0, 12)
    .filter(([meters]) => meters <= roads[0][0] * 2 + 60)
    .map(([meters, v]) => [v, meters * NEAR_BEND / PACE]);

  const S = spread(G, starts);
  const known = platformsFrom(S);
  S.crow = crowDoors(here, known);
  return { S, known };
}

/* 그물로 닿는 승강장과 곧게 어림한 승강장을 합쳐 가까운 차례로 */
function boardFrom({ S, known }) {
  const best = new Map(known.map(platform => [platform[0], platform]));
  for (const [s, crow] of S.crow) {
    const secs = crow.secs * CROW_TIRE + crow.inside;
    if (!best.has(s) || secs < best.get(s)[1]) best.set(s, [s, secs]);
  }
  return [...best.values()].sort((p, q) => p[1] - q[1]).slice(0, 24);
}

/* 첫 다리를 지금 자리에서 시작하게 잇는다 */
function joinHere(legs, here, goal) {
  const first = legs[0];
  const gap = metersOf(here, first.line[0] ?? goal);
  if (gap < 2) return legs;
  first.line = [here, ...first.line];
  first.meters += Math.round(gap);
  first.secs += gap * NEAR_BEND / PACE;
  return legs;
}

/* 자료에는 장소 사이에 쓰이는 버스만 있어, 1.5km 안의 장소에서 b로 가는 길을 가까운 차례로 다섯까지 빌려 견준다 */
function busAround(here, j, A, B) {
  const list = [];
  for (let i = 0; i < D.count; i += 1) {
    const trip = D.trips.get(i * D.count + j);
    if (trip === undefined) continue;
    const meters = metersOf(here, pointOf(i));
    if (meters < 1500) list.push([meters, trip]);
  }
  list.sort((p, q) => p[0] - q[0]);

  let best = null;
  for (const trip of [...new Set(list.map(([, no]) => no))].slice(0, 5)) {
    const legs = legsBy(hopsOf(trip), A, B, HERE, D.names[j]);
    if (!legs) continue;
    joinHere(legs, here, pointOf(j));
    const secs = legs.reduce((sum, leg) => sum + leg.secs, 0);
    if (!best || secs < best.secs) best = { secs, legs };
  }
  return best;
}

/* 장소가 아닌 자리 [경도, 위도]에서 장소 b까지. 모두 어림이라 길과 다리에 approx를 붙인다 */
export function near(spot, b) {
  const j = D.no.get(b);
  if (j === undefined) return null;
  const here = spot.map(v => +v.toFixed(5));
  const goal = pointOf(j);
  const name = D.names[j];
  const far = metersOf(here, goal);

  const around = spreadAround(spot, here);
  const A = around.S;
  const B = spreadFrom(j);
  /* 줄인 그물에는 장소 사이에 쓰인 길만 남아 있어 아무 자리에서나 부르면 멀리 돌 수 있다. 곧은 거리의 어림을 위쪽 한계로 둔다 */
  const walk = Math.min(A.cost[j], far * 1.45 / PACE + 60);
  const rail = far > RIDE_FROM ? byRail(D.R, boardFrom(around), platformsFrom(B)) : null;
  const bus = far > RIDE_FROM ? busAround(here, j, A, B) : null;
  const [kind, total] = choose(walk, rail, bus);

  let legs;
  if (kind === 'bus') {
    legs = bus.legs;
  } else if (kind === 'subway') {
    legs = joinHere(legsBy([{ kind: 'subway', from: rail.from, to: rail.to }], A, B, HERE, name), here, goal);
  } else if (A.cost[j] > walk + 1) {
    legs = [{ kind: 'walk', meters: Math.round(far * BEND), line: [here, goal], stairs: false, secs: 1, from: HERE, to: name }];
  } else {
    legs = joinHere([{ kind: 'walk', ...walkLine(A.via, j), from: HERE, to: name }], here, goal);
  }
  const found = wrap(Math.max(1, total), legs, { how: kind, approx: true });
  for (const leg of found.legs) leg.approx = true;
  return found;
}
