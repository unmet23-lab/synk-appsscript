/* 이름표와 길 이름을 놓을 자리를 고른다. 화면을 모르는 셈이라 시험에서도 그대로 부른다. 자리는 모두 화면의 픽셀이다.
   마당(field)은 { w, h, lines, pad, keep, dots }이다. lines는 우리 길 [[[x, y] …] …], pad는 그 길의 반 너비,
   keep은 비워 둘 네모 [[왼쪽, 위, 오른쪽, 아래] …], dots는 곳의 점들 [[x, y] …]이다 */

/* 점에서 물러나는 거리와 방향. 가까운 것부터 본다 */
const GAP = [11, 20, 32, 48, 68, 92, 120, 152], TURN = Array.from({ length: 32 }, (_, i) => i * Math.PI / 16);
/* 이보다 멀면 가는 선으로 잇는다 */
const STEM = 16;

/* ---------- 네모와 줄 ---------- */
const grow = ([x0, y0, x1, y1], n) => [x0 - n, y0 - n, x1 + n, y1 + n];
const has = (r, [x, y]) => x > r[0] && x < r[2] && y > r[1] && y < r[3];
const shared = (a, b, lo, hi) => Math.max(0, Math.min(a[hi], b[hi]) - Math.max(a[lo], b[lo]));
const overlap = (a, b) => shared(a, b, 0, 2) * shared(a, b, 1, 3);
/* 점에서 네모까지의 거리 */
export const away = (r, [x, y]) => Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - y, 0, y - r[3]));

/* 선분 a-b가 네모 안에 든 길이 */
export function within(r, [ax, ay], [bx, by]) {
  if (Math.max(ax, bx) <= r[0] || Math.min(ax, bx) >= r[2] || Math.max(ay, by) <= r[1] || Math.min(ay, by) >= r[3]) return 0;
  const dx = bx - ax, dy = by - ay;
  const [x0, x1] = dx ? [(r[0] - ax) / dx, (r[2] - ax) / dx] : [0, 1], [y0, y1] = dy ? [(r[1] - ay) / dy, (r[3] - ay) / dy] : [0, 1];
  const from = Math.max(0, Math.min(x0, x1), Math.min(y0, y1)), to = Math.min(1, Math.max(x0, x1), Math.max(y0, y1));
  return to > from ? (to - from) * Math.hypot(dx, dy) : 0;
}
const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const crosses = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
/* 점에서 가장 가까운 줄까지의 거리 */
export function apart(lines, [x, y]) {
  let near = Infinity;
  for (const l of lines) for (let i = 1; i < l.length; i += 1) {
    const [ax, ay] = l[i - 1], dx = l[i][0] - ax, dy = l[i][1] - ay;
    const f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    near = Math.min(near, Math.hypot(x - ax - f * dx, y - ay - f * dy));
  }
  return near;
}

/* ---------- 곳의 이름표 ---------- */
/* 길의 도막들과 저마다를 두르는 네모. 이름표마다 닿을 만한 것만 추려서 본다 */
const edges = lines => lines.flatMap(l => l.slice(1).map((b, i) => {
  const a = l[i];
  return { a, b, box: [Math.min(a[0], b[0]) - 1, Math.min(a[1], b[1]) - 1, Math.max(a[0], b[0]) + 1, Math.max(a[1], b[1]) + 1] };
}));
/* 이름표 하나가 앉을 만한 자리들과 저마다의 벌점. 화면 끝에 걸리는 자리는 안쪽으로 미끄러뜨린다 */
function seats(tag, { w, h, pad, keep, dots }, all) {
  const list = [], seen = new Set(), p = [tag.x, tag.y], wide = tag.w + GAP.at(-1) + pad, high = tag.h + GAP.at(-1) + pad;
  const area = [tag.x - wide, tag.y - high, tag.x + wide, tag.y + high], near = all.filter(e => overlap(e.box, area));
  for (const gap of GAP) for (const t of TURN) {
    const x = Math.max(6, Math.min(w - 6 - tag.w, tag.x + Math.cos(t) * (tag.w / 2 + gap) - tag.w / 2));
    const y = Math.max(6, Math.min(h - 6 - tag.h, tag.y + Math.sin(t) * (tag.h / 2 + gap) - tag.h / 2));
    const r = [x, y, x + tag.w, y + tag.h], reach = away(r, p), key = x * 1e4 + y;
    if (reach < 9 || seen.has(key)) continue;
    seen.add(key);
    /* 가까울수록 좋고, 오른쪽이 가장 읽기 쉽다. 그다음은 왼쪽, 위와 아래다 */
    let bad = reach * 1.1 + (reach > STEM ? 12 : 0) + (1 - Math.cos(t)) * 2 + Math.abs(Math.sin(t)) * 2;
    const end = [Math.max(r[0], Math.min(r[2], p[0])), Math.max(r[1], Math.min(r[3], p[1]))];
    for (const o of dots) {
      if (o[0] === tag.x && o[1] === tag.y) continue;
      const d = away(r, o);
      if (d < 8) bad += 1500;
      /* 다른 점에 더 가깝거나 줄기가 다른 점을 스치면 그 점의 이름으로 읽힌다 */
      else if (d < reach + 6) bad += 50;
      if (reach > STEM && apart([[p, end]], o) < 13) bad += 160;
    }
    const room = grow(r, pad + 1), out = Math.min(1, 10 / reach), from = [0, 1].map(i => p[i] + (end[i] - p[i]) * out);
    for (const k of keep) {
      if (overlap(r, k)) bad += 3000;
      else if (reach > STEM && within(k, from, end)) bad += 900;
    }
    let on = 0;
    if (bad < 3000) for (const { a, b, box } of near) {
      if (overlap(room, box)) on += within(room, a, b);
      if (reach > STEM && crosses(from, end, a, b)) bad += 36;
    }
    if (on) bad += 160 + Math.min(120, on) * 14;
    /* 지난번 자리에서 멀리 튀지 않게 한다 */
    if (tag.was) bad += Math.min(24, Math.hypot(x - tag.x - tag.was[0], y - tag.y - tag.was[1]) * .3);
    list.push({ r, p, end, bad, far: reach > STEM, wide: grow(r, 5), near: grow(r, 3) });
  }
  return list.sort((a, b) => a.bad - b.bad).slice(0, 44);
}
/* 이름표 둘이 함께 앉을 때의 벌점 */
function pair(a, b) {
  let bad = overlap(a.wide, b.r) ? 3000 : 0;
  if (a.far && within(b.near, a.p, a.end)) bad += 900;
  if (b.far && within(a.near, b.p, b.end)) bad += 900;
  if (a.far && b.far && crosses(a.p, a.end, b.p, b.end)) bad += 600;
  return bad;
}
/* 한 바퀴씩 돌며 저마다 가장 나은 자리로 옮긴다. 아무도 옮기지 않으면 끝이다 */
function settle(all, order) {
  const at = [], cost = (s, i, j) => order.reduce((n, k) => at[k] && k !== i && k !== j ? n + pair(s, at[k]) : n, s.bad);
  const alone = i => {
    let pick = null, least = Infinity;
    for (const s of all[i]) {
      if (s.bad >= least) break;
      const c = cost(s, i);
      if (c < least) { least = c; pick = s; }
    }
    return pick;
  };
  /* 혼자 옮겨서는 풀리지 않는 둘은 함께 옮겨 본다 */
  const both = (i, k) => {
    const [a, b] = [i, k].map(n => all[n].map(s => [cost(s, i, k), s]).sort((x, y) => x[0] - y[0]));
    let pick = null, least = cost(at[i], i, k) + cost(at[k], i, k) + pair(at[i], at[k]) - 1;
    for (const [c, s] of a) for (const [d, t] of b) {
      if (c + d >= least) break;
      const sum = c + d + pair(s, t);
      if (sum < least) { least = sum; pick = [s, t]; }
    }
    if (pick) [at[i], at[k]] = pick;
    return !!pick;
  };
  for (let turn = 0, moved = true; moved && turn < 12; turn += 1) {
    moved = false;
    for (const i of order) {
      const s = alone(i);
      if (s === at[i]) continue;
      at[i] = s;
      moved = true;
    }
    if (!moved) moved = order.some((i, n) => order.slice(n + 1).some(k => pair(at[i], at[k]) && both(i, k)));
  }
  return at;
}

/* tags는 [{ x, y, w, h, was }]. x, y는 가리키는 점, was는 지난번에 비켜난 만큼 [dx, dy]이다.
   이름표마다 { dx, dy, stem, bad }를 돌려준다. stem은 점에서 이름표 변까지 잇는 선의 끝 [dx, dy]이고 바로 곁이면 null이다.
   bad는 그 자리의 벌점이고 cost는 모두의 벌점이다 */
export function place(tags, field) {
  const way = edges(field.lines), all = tags.map(t => seats(t, field, way)), live = [...tags.keys()].filter(i => all[i].length);
  let best = null;
  const attempt = order => {
    const at = settle(all, order);
    const cost = live.reduce((sum, i, n) => live.slice(n + 1).reduce((s, k) => s + pair(at[i], at[k]), sum + at[i].bad), 0);
    if (!best || cost < best.cost) best = { cost, at };
  };
  /* 놓는 차례에 따라 막다른 데로 몰리기도 한다. 세 가지 차례로 놓아 보고, 저마다 혼자일 때보다 많이 나쁘면 첫째를 바꿔 가며 더 놓아 본다 */
  for (const order of [live, [...live].reverse(), [...live].sort((a, b) => all[b][0].bad - all[a][0].bad)]) attempt(order);
  const least = live.reduce((n, i) => n + all[i][0].bad, 40);
  for (let n = 1; n < live.length && best.cost > least; n += 1) attempt([...live.slice(n), ...live.slice(0, n)]);
  const list = tags.map((t, i) => {
    const s = best.at[i];
    if (!s) return { dx: 12, dy: -t.h / 2, stem: null, bad: Infinity };
    const bad = live.reduce((n, k) => k === i ? n : n + pair(s, best.at[k]), s.bad);
    return { dx: s.r[0] - t.x, dy: s.r[1] - t.y, stem: s.far ? [s.end[0] - t.x, s.end[1] - t.y] : null, bad };
  });
  return { list, cost: best.cost };
}

/* 네모 r이 비어 있는가. 화면 안이고, 비워 둔 자리와 길과 점에 닿지 않아야 한다 */
export function clear(r, { w, h, lines, keep, dots }) {
  const room = grow(r, 3);
  return r[0] > 4 && r[1] > 4 && r[2] < w - 4 && r[3] < h - 4 && !keep.some(k => overlap(r, k)) && !dots.some(p => away(r, p) < 9)
    && !lines.some(l => l.some((b, i) => i && within(room, l[i - 1], b)));
}

/* 움직이는 동안 점 사이가 달라져 겹치는 이름표를 가린다. 앞의 것이 남고 뒤의 것이 물러난다. 네모마다 남으면 참이다.
   모서리가 스치는 것까지 가리면 이름표가 자꾸 사라지므로 3픽셀은 봐준다 */
export function spare(boxes) {
  const kept = [];
  return boxes.map(b => !kept.some(o => overlap(o, b)) && kept.push(grow(b, -3)) > 0);
}

/* ---------- 길과 물의 이름 ---------- */
/* 앞에서부터, 서로 그리고 우리 길과 이름표를 가리지 않는 것만 남긴다.
   names는 [{ text, spots: [{ shift, dots }], r, again }]. dots는 글자가 놓일 자리들, r은 글자의 반 높이,
   again은 같은 이름을 다시 적기까지의 거리다. spots 가운데 처음 맞는 자리를 쓴다 */
export function sift(names, { w, h, lines, pad, keep }) {
  const out = [];
  for (const n of names) {
    const twin = out.filter(o => o.text === n.text), free = ({ dots }) => {
      const mid = dots[dots.length >> 1];
      if (twin.some(o => Math.hypot(o.mid[0] - mid[0], o.mid[1] - mid[1]) < n.again)) return false;
      if (dots.some(([x, y]) => x < n.r || y < n.r || x > w - n.r || y > h - n.r)) return false;
      if (dots.some(p => keep.some(k => has(grow(k, n.r + 1), p)))) return false;
      if (out.some(o => o.dots.some(a => dots.some(b => Math.hypot(a[0] - b[0], a[1] - b[1]) < o.r + n.r + 5)))) return false;
      return dots.every(p => apart(lines, p) > n.r + pad + 2);
    };
    const spot = n.spots.find(free);
    if (spot) out.push({ ...n, ...spot, mid: spot.dots[spot.dots.length >> 1] });
  }
  return out;
}
