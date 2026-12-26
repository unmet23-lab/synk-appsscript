/* 서울 하루의 지하철 셈. 역과 선로를 그물로 엮고, 가장 나은 길을 고르고, 그 길을 다리로 푼다.
   화면은 ways.mjs만 부른다. 이 파일은 ways.mjs와 자료를 짓는 스크립트가 쓴다. 시간은 모두 초다 */

/* 서울에서 경도 1도와 위도 1도의 길이(미터) */
const LON_M = 88200;
const LAT_M = 110980;

/* [경도, 위도] 두 곳 사이의 곧은 거리(미터) */
export const metersOf = (a, b) => Math.hypot((a[0] - b[0]) * LON_M, (a[1] - b[1]) * LAT_M);

/* 노선마다 [출구에서 승강장까지, 첫 차를 기다리기]. 역 사이 시간은 자료에 있다 */
const TRAIN = {
  '1호선': [60, 150],
  '2호선': [60, 140],
  '3호선': [80, 170],
  '4호선': [70, 150],
  '5호선': [95, 180],
  '5호선 마천': [95, 300],
  '6호선': [105, 190],
  '7호선': [95, 170],
  '8호선': [85, 190],
  '9호선': [90, 190],
  '9호선 급행': [90, 240],
  '수인분당선': [90, 210],
  '신분당선': [105, 180],
  '경의중앙선': [65, 300],
  '공항철도': [150, 240],
};
export const insideSecs = line => TRAIN[line][0];
const waitSecs = line => TRAIN[line][1];

/* 노선마다 [자료의 첫 역 쪽, 끝 역 쪽] 종점. 2호선은 도는 방향이다 */
const ENDS = {
  '1호선': ['인천, 신창', '청량리, 의정부'],
  '2호선': ['외선순환', '내선순환'],
  '3호선': ['대화', '오금'],
  '4호선': ['진접', '오이도'],
  '5호선': ['방화', '하남검단산'],
  '5호선 마천': ['방화', '마천'],
  '6호선': ['응암', '신내'],
  '7호선': ['장암', '석남'],
  '8호선': ['별내', '모란'],
  '9호선': ['개화', '중앙보훈병원'],
  '9호선 급행': ['김포공항', '중앙보훈병원'],
  '수인분당선': ['왕십리', '수원, 인천'],
  '신분당선': ['신사', '광교'],
  '경의중앙선': ['문산', '용문'],
  '공항철도': ['서울역', '인천공항'],
};

/* 5호선은 가지가 갈라져 두 노선으로 셈하지만 화면에는 한 이름으로 보인다 */
const lineTitle = line => line.replace(' 마천', '');
/* 같은 승강장을 쓰는 가지와 급행은 한 식구로 본다 */
const family = line => line.replace(/ (마천|급행)$/, '');
export const stationTitle = name => `${name.replace(/역$/, '')}역`;

/* ===== 그물 엮기 ===== */

const SWAP = 150; // 갈아타며 걷는 시간이 자료에 없을 때
const SAME_PLATFORM = 30; // 가지나 급행으로 갈아탈 때
const LATER_WAIT = .5; // 갈아탈 때는 이어지는 차가 많아 첫 차의 반만 기다린다

/* 갈아타며 걷는 시간에 다음 차를 기다리는 시간을 더한 값 */
function transferSecs(name, from, to, swap) {
  const wait = Math.round(waitSecs(to) * LATER_WAIT);
  const pair = [family(from), family(to)];
  if (pair[0] === pair[1]) return SAME_PLATFORM + wait;
  const known = swap[`${name} ${pair.sort().join(' ')}`] ?? SWAP;
  /* 자료의 값은 통로 길이를 초당 1.2m로 나눈 것뿐이라 어림으로 조금 늘린다 */
  return Math.round(known * 1.1 + 20) + wait;
}

/* lines: [노선, [[역, 경도, 위도, 앞 역에서 온 초, 앞 역에서 온 선로]]], swap: {'역 노선 노선': 초}
   돌려주는 그물의 점은 「노선의 역」이고, 변은 [닿는 점, 초, 방향, 선로]다. 방향이 0이면 갈아타기다 */
export function rails(lines, swap = {}) {
  const node = [];
  const edges = [];
  const byName = new Map();
  const numbers = new Map();

  const nodeOf = (line, name, lon, lat) => {
    const key = `${line}|${name}`;
    if (numbers.has(key)) return numbers.get(key);
    const no = node.length;
    numbers.set(key, no);
    node.push({ line, name, lon, lat });
    edges.push([]);
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(no);
    return no;
  };

  for (const [line, stops] of lines) {
    let before = -1;
    for (const [name, lon, lat, secs, track] of stops) {
      const here = nodeOf(line, name, lon, lat);
      if (before >= 0) {
        edges[before].push([here, secs, 1, track]);
        edges[here].push([before, secs, -1, [...track].reverse()]);
      }
      before = here;
    }
  }

  for (const [name, list] of byName) {
    for (const a of list) {
      for (const b of list) {
        if (a !== b) edges[a].push([b, transferSecs(name, node[a].line, node[b].line, swap), 0]);
      }
    }
  }
  return { node, edges, byName, memo: new Map() };
}

const spotOf = (R, s) => [R.node[s].lon, R.node[s].lat];

/* ===== 역에서 역까지 ===== */

const HATE = 120; // 갈아타기는 2분 더 싫은 것으로 친다. 고를 때만 쓰고 시간에는 넣지 않는다

/* 한 역에서 온 노선의 역까지. cost는 고르는 값, time은 걸리는 시간, prev는 바로 앞 점이다 */
export function ride(R, start) {
  const known = R.memo.get(start);
  if (known) return known;

  const n = R.node.length;
  const cost = new Float64Array(n).fill(Infinity);
  const time = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const nearest = () => {
    let best = -1;
    for (let i = 0; i < n; i += 1) {
      if (done[i] || cost[i] === Infinity) continue;
      if (best < 0 || cost[i] < cost[best]) best = i;
    }
    return best;
  };

  cost[start] = waitSecs(R.node[start].line);
  time[start] = cost[start];
  for (let u = nearest(); u >= 0; u = nearest()) {
    done[u] = 1;
    for (const [v, secs, run] of R.edges[u]) {
      const next = cost[u] + secs + (run ? 0 : HATE);
      if (next >= cost[v] - 1e-9) continue;
      cost[v] = next;
      time[v] = time[u] + secs;
      prev[v] = u;
    }
  }

  const found = { cost, time, prev };
  R.memo.set(start, found);
  return found;
}

/* ===== 출구와 승강장 ===== */

/* 한 곳에서 선분 a b까지의 거리(미터) */
function metersToTrack([lon, lat], a, b) {
  const x = (lon - a[0]) * LON_M;
  const y = (lat - a[1]) * LAT_M;
  const dx = (b[0] - a[0]) * LON_M;
  const dy = (b[1] - a[1]) * LAT_M;
  const t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - dx * t, y - dy * t);
}

/* 출구에서 그 노선 승강장까지의 거리. 역 자리는 점 하나뿐이라 300m 안쪽의 선로를 승강장으로 본다 */
function metersToPlatform(R, s, exit) {
  const station = spotOf(R, s);
  let best = metersOf(exit, station);
  for (const [v, , run, track] of R.edges[s]) {
    if (!run) continue;
    const line = [station, ...track, spotOf(R, v)];
    for (let i = 1; i < line.length && metersOf(line[i - 1], station) < 300; i += 1) {
      best = Math.min(best, metersToTrack(exit, line[i - 1], line[i]));
    }
  }
  return best;
}

/* 출구마다 닿는 승강장과 거기까지 걸리는 시간 [[점, 초]]. 노선의 선로에서 먼 출구는 그만큼 더 걷는다 */
export function gates(R, exits) {
  return exits.map(({ name, ref, lon, lat }) => {
    const lift = /^\d/.test(ref) ? 0 : 40; // 번호가 없는 출구는 엘리베이터라 기다리는 몫을 더한다
    return (R.byName.get(name) || []).map(s => {
      const more = Math.min(240, Math.max(0, metersToPlatform(R, s, [lon, lat]) - 40) / 1.15);
      return [s, Math.round(insideSecs(R.node[s].line) + more + lift)];
    });
  });
}

export const REACH = 2700; // 역까지 걸어 볼 가장 먼 시간

/* 걸어서 닿는 승강장 [점, 승강장까지 초, 출구, 그 가운데 역 안에서 걷는 초]. 가까운 스무 곳까지다
   list: gates의 답, exitNode: 출구의 걷는 그물 점(없으면 -1), cost: 그물에서 거기까지 걸린 초 */
export function stations(list, exitNode, cost, limit = REACH) {
  const best = new Map();
  list.forEach((platforms, exit) => {
    const walk = exitNode[exit] < 0 ? Infinity : cost[exitNode[exit]];
    if (walk > limit) return;
    for (const [s, inside] of platforms) {
      const old = best.get(s);
      if (!old || walk + inside < old[1]) best.set(s, [s, walk + inside, exit, inside]);
    }
  });
  return [...best.values()].sort((a, b) => a[1] - b[1]).slice(0, 20);
}

const TIRE = 1.15; // 같은 시간이면 타는 것보다 걷는 것이 싫다

/* 떠나는 쪽과 닿는 쪽의 승강장 가운데 가장 나은 짝. 닿는 승강장이 없으면 null이다 */
export function byRail(R, starts, goals) {
  let best = null;
  for (const [from, walkIn] of starts) {
    const reach = ride(R, from);
    for (const [to, walkOut] of goals) {
      if (R.node[from].name === R.node[to].name) continue;
      const score = (walkIn + walkOut) * TIRE + reach.cost[to];
      if (best && score >= best.score) continue;
      best = { score, from, to, walkIn, walkOut, secs: walkIn + walkOut + reach.time[to] };
    }
  }
  return best;
}

/* ===== 다리로 풀기 ===== */

/* from에서 to까지 지나는 점을 차례대로 */
function stopsBetween(R, from, to) {
  const { prev } = ride(R, from);
  const list = [];
  for (let u = to; u >= 0; u = prev[u]) list.push(u);
  return list.reverse();
}

/* 한 노선을 타는 동안의 선로. start에서 이어 그려 앞 다리와 끊겨 보이지 않게 한다 */
function trackOf(R, stops, hops, start) {
  const first = spotOf(R, stops[0]);
  const line = start && metersOf(start, first) > 5 ? [[...start], first] : [first];
  hops.forEach(([v, , , track]) => line.push(...track.map(p => [...p]), spotOf(R, v)));
  return line;
}

/* 갈아타지 않고 한 노선을 타는 다리 */
function rideLeg(R, stops, { inside, wait, start }) {
  const a = R.node[stops[0]];
  const b = R.node[stops.at(-1)];
  const hops = stops.slice(1).map((v, k) => R.edges[stops[k]].find(([to, , run]) => to === v && run));
  const run = hops.reduce((sum, [, secs]) => sum + secs, 0);
  return {
    kind: 'subway',
    line: lineTitle(a.line),
    from: a.name,
    to: b.name,
    stops: hops.length,
    secs: inside + wait + run,
    wait,
    ride: run,
    inside,
    toward: ENDS[a.line][hops[0][2] > 0 ? 1 : 0],
    next: R.node[stops[1]].name,
    through: stops.map(v => R.node[v].name),
    path: trackOf(R, stops, hops, start),
  };
}

/* from 역에서 to 역까지를 노선마다의 다리로 푼다
   insideIn과 insideOut은 출구와 승강장 사이를 걷는 초, enter와 leave는 그 출구의 자리다(모르면 null) */
export function railLegs(R, { from, to, insideIn, insideOut, enter, leave }) {
  const stops = stopsBetween(R, from, to);
  const legs = [];
  let i = 0;
  while (i < stops.length) {
    const { line } = R.node[stops[i]];
    let end = i + 1;
    while (end < stops.length && R.node[stops[end]].line === line) end += 1;
    const part = stops.slice(i, end);
    const before = stops[i - 1];
    i = end;
    if (part.length === 1) continue; // 지나치며 갈아타기만 하는 노선

    let wait = waitSecs(line);
    let inside = insideIn;
    if (legs.length) {
      /* 갈아타는 변에는 다음 차를 기다리는 시간이 들어 있어 걷는 몫만 떼어 낸다 */
      const change = R.edges[before].find(([v, , run]) => v === part[0] && !run);
      wait = Math.round(wait * LATER_WAIT);
      inside = change[1] - wait;
    }
    const start = legs.length ? legs.at(-1).path.at(-1) : enter;
    legs.push(rideLeg(R, part, { inside, wait, start }));
  }

  const last = legs.at(-1);
  last.secs += insideOut;
  last.inside += insideOut;
  if (leave) last.path.push([...leave]);
  return legs;
}
