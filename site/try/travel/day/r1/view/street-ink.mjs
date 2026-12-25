/* 골목 지도의 바탕 위에 놓이는 것을 한 장에 그린다. 하루의 길, 계단, 노선 이름, 길 이름, 곳의 점과 이름표의 줄기다.
   s는 street.mjs가 넘기는 지금의 모습 { eye, D, tone, font, legs, length, grown, lead, spots, names, lit, plaques }이다 */
import { clamp } from './spring.mjs';
import { along, cut, measure } from './street-route.mjs';
import { SIZE, write } from './street-names.mjs';

/* 걷는 길의 굵기. 길에는 땅과 갈라지게 바탕색을 두른다. pad는 그것까지 더한 반 너비다 */
const CASE = 2.5, SUBWAY = 2, BUS = 2.4, thick = k => clamp(3.3, 6.4, 3 + k * 3.1);
export const pad = k => thick(k) / 2 + CASE;
export const nameFont = font => `500 ${SIZE}px ${font}`, plaqueFont = font => `600 ${SIZE}px ${font}`;

const trace = (g, pts) => {
  g.beginPath();
  pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.stroke();
};
const dot = (g, [x, y], r, ink) => {
  g.fillStyle = ink;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
};

/* 지금 볼 길인가. 길 하나를 볼 때 나머지 길은 옅다 */
const strong = ({ lead, legs }, part) => lead < 0 || legs[lead].includes(part);

export function draw(g, s) {
  const { eye, D } = s;
  g.setTransform(D, 0, 0, D, 0, 0);
  g.clearRect(0, 0, eye.W, eye.H);
  g.font = nameFont(s.font);
  g.globalAlpha = clamp(0, 1, s.lit);
  write(g, s.names, eye, s.tone);
  g.globalAlpha = 1;
  route(g, s);
  if (s.grown === 1) plaques(g, s);
  stops(g, s);
}

/* ---------- 길 ---------- */
function route(g, s) {
  const { eye, tone, legs, length, grown } = s, { k } = eye.view, w = thick(k), shown = [];
  /* 하루의 길이 처음부터 그려지는 동안에는 아직 닿지 않은 데를 자른다 */
  let left = length * grown;
  for (const p of legs.flat()) {
    const to = grown === 1 ? p.line.len : Math.min(p.line.len, left);
    left -= p.line.len;
    if (to <= 0) break;
    const pts = to < p.line.len ? cut(p.line, 0, to) : p.line.pts, wide = p.kind === 'walk' ? w : p.kind === 'subway' ? SUBWAY : BUS;
    shown.push({ p, to, wide, now: strong(s, p), pts: pts.map(q => eye.screen(q)) });
  }
  /* 옅은 길을 먼저, 지금 갈 길을 맨 위에 놓는다 */
  shown.sort((a, b) => a.now - b.now);
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = tone.case;
  for (const { pts, wide } of shown) { g.lineWidth = wide + CASE * 2; trace(g, pts); }
  for (const { p, pts, now, to, wide } of shown) {
    const walk = p.kind === 'walk', broken = p.kind === 'bus' || p.rough;
    g.strokeStyle = now ? tone.ink : tone.dim;
    g.lineWidth = wide;
    g.lineCap = broken ? 'butt' : 'round';
    g.setLineDash(!broken ? [] : walk ? [w * 1.6, w * 1.2] : [8, 6]);
    trace(g, pts);
    g.setLineDash([]);
    for (const [a, b] of flights(p, k)) if (b <= to) stairs(g, cut(p.line, a, b).map(q => eye.screen(q)), w, tone.case);
  }
}
/* 짧은 계단도 눈에 띄게 가로금 셋이 들어갈 만큼 늘린다. 모퉁이에 걸치면 어지러우므로 곧은 쪽으로 늘리고, 맞닿는 것은 하나로 잇는다.
   멀리서는 점만 한 계단까지 늘려 그리면 길이 계단투성이로 보이므로 긴 것만 알린다 */
function flights({ line, stairs = [] }, k) {
  const out = [];
  for (const [a, b] of stairs) {
    if (k < 1 && (b - a) * k < 5) continue;
    const more = Math.max(0, 14 / k - (b - a)), last = out.at(-1), ways = [.5, .25, .75, 0, 1].map(f => {
      const from = Math.max(0, a - more * f), to = Math.min(line.len, b + more * (1 - f)), [p, q] = [along(line, from), along(line, to)];
      return { from, to, straight: Math.hypot(q[0] - p[0], q[1] - p[1]) };
    });
    const { from, to } = ways.reduce((x, y) => y.straight > x.straight + .1 ? y : x);
    if (last && from < last[1] + 3 / k) last[1] = to; else out.push([from, to]);
  }
  return out;
}
/* 계단은 길을 끊고 놓은 가로금이다 */
function stairs(g, pts, w, under) {
  const ink = g.strokeStyle, run = measure(pts), n = Math.max(2, Math.round(run.len / 4.6)), half = w / 2 + 2.2;
  g.lineCap = 'butt';
  g.strokeStyle = under;
  g.lineWidth = w + 1;
  trace(g, pts);
  g.strokeStyle = ink;
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i < n; i += 1) {
    /* 계단 앞뒤의 길은 잔 꺾임이 많아, 조금 넓게 본 방향으로 금을 놓는다 */
    const d = (i + .5) / n * run.len, [x, y] = along(run, d), a = along(run, Math.max(0, d - 7)), b = along(run, Math.min(run.len, d + 7));
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / long * half, uy = (b[1] - a[1]) / long * half;
    g.moveTo(x - uy, y + ux);
    g.lineTo(x + uy, y - ux);
  }
  g.stroke();
}

/* 타는 줄에 끼운 노선 이름과, 타고 내리는 곳의 이름. at은 가리키는 땅의 자리, dx와 dy는 거기서 비켜난 픽셀이다 */
function plaques(g, s) {
  const { eye, tone } = s;
  g.font = plaqueFont(s.font);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 4;
  for (const { text, at, dx, dy, half, line, part } of s.plaques) {
    const [x, y] = eye.screen(at).map((v, i) => v + [dx, dy][i]);
    if (line) {
      g.fillStyle = tone.case;
      g.fillRect(x - half, y - 10, half * 2, 20);
    } else {
      g.strokeStyle = tone.case;
      g.strokeText(text, x, y + 1);
    }
    g.fillStyle = line && strong(s, part) ? tone.ink : tone.name;
    g.fillText(text, x, y + 1);
  }
}

/* ---------- 곳 ---------- */
/* spots는 [{ at, on, rest, stem }]. stem은 점에서 이름표까지 잇는 줄기의 끝 [dx, dy]이다 */
function stops(g, s) {
  const { eye, tone } = s, r = thick(eye.view.k) / 2 + 3.2;
  /* 타고 내리는 곳은 작은 점이다. 두 길이 함께 쓰는 역에서는 지금 갈 길의 것이 위에 온다 */
  const halts = s.grown === 1 ? s.legs.flat().flatMap(part => part.halts.map(({ at }) => ({ p: eye.screen(at), now: strong(s, part) }))) : [];
  for (const { p, now } of halts.sort((a, b) => a.now - b.now)) {
    dot(g, p, 6, tone.case);
    dot(g, p, 4, now ? tone.ink : tone.dim);
  }
  const shown = s.spots.filter(s => s.on).map(s => ({ ...s, p: eye.screen(s.at) }));
  g.lineCap = 'butt';
  for (const { p, rest, stem } of shown) if (stem) for (const [ink, wide] of [[tone.case, 3.4], [rest ? tone.dim : tone.ink, 1.2]]) {
    g.strokeStyle = ink;
    g.lineWidth = wide;
    trace(g, [p, [p[0] + stem[0], p[1] + stem[1]]]);
  }
  for (const { p, rest } of shown) {
    dot(g, p, r + 2.2, tone.case);
    dot(g, p, r, rest ? tone.dim : tone.ink);
  }
}
