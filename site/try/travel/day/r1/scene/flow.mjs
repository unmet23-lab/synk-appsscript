/* 하루는 한 시계로 흐른다. 시각과 모형 위의 자리와 사진 위의 가로 자리를 서로 바꾸는 셈 */
import { S, city, wall, sound, isBusy, wide } from '../stage.mjs';
import { Road } from '../view/road.mjs';
import { signs, link } from '../view/labels.mjs';
import { picture } from '../view/pictures.mjs';
import { pictureIn } from '../view/album.mjs';
import { clamp, mix } from '../view/spring.mjs';
import { LAMP } from '../view/city.mjs';
import { PLACE } from '../core/places.mjs';
import { days } from '../core/link.mjs';
import { since, LEAST, GRACE } from '../core/when.mjs';
import * as W from '../core/words.mjs';

export const nameAt = s => PLACE[s.id].name;
export const first = () => S.stops[0].arrive;
export const last = () => S.stops.at(-1).leave;
/* 아직 나서지 않은 하루가 지금 어디쯤인가. past 지난 날, ahead 앞날, ready 오늘이고 첫 곳에 닿기 전, late 첫 곳의 시각이 지남,
   over 오늘 남은 시간이 한 시간도 안 됨 */
export function phase() {
  const when = days(S.t), m = since(S.t.date);
  if (when !== 'today') return when;
  return m <= first() + GRACE ? 'ready' : S.t.to - m < LEAST ? 'over' : 'late';
}

/* ---------- 칸의 너비: 오래 머무는 곳일수록 넓다. 짧은 곳도 이름이 보일 만큼은 준다 ---------- */
const BASE = .42;
export const mean = stops => stops.reduce((n, s) => n + s.stay, 0) / stops.length;
export const share = (stay, avg) => BASE + (1 - BASE) * stay / avg;
/* 거꾸로, 칸의 몫에서 머무는 시간으로 */
export const stayFor = (w, avg) => (w - BASE) / (1 - BASE) * avg;

let uid = 0;
export const key = s => ({ ...s, key: s.key || `s${uid += 1}`, stay: s.stay ?? s.leave - s.arrive });
export const stopPane = (s, stops = S.stops) => ({
  key: s.key, id: s.key, pic: picture(pictureIn(stops, s.id)), label: nameAt(s), why: W.wish(s, S.t), at: W.clock(s.arrive),
  say: [W.hour(s.arrive), nameAt(s)].join(' '),
});

/* ---------- 모형 ---------- */
const areas = () => [...new Set(S.stops.map(s => PLACE[s.id].area))];
export const lamps = () => {
  const on = areas();
  return Object.fromEntries(Object.keys(LAMP).map(a => [a, on.includes(a) ? .9 : .1]));
};
/* 자리와 이름표를 지금 하루에 맞춘다. 모형이나 길 자료가 뒤늦게 오면 같은 손길(tap)로 한 번 더 놓는다 */
let hand = null;
export function build(tap = hand) {
  hand = tap;
  S.road = new Road(city, S.stops);
  S.pts = S.road.pts;
  city.prepare(areas().slice(0, 3), first(), last());
  S.tags = signs.build(S.stops, tap);
}

/* ---------- 시각과 자리 ---------- */
/* 시각 m에 어디 있는가. 머무는 곳 번호와, 옮기는 길이면 얼마나 왔는지 */
export function where(m) {
  const st = S.stops;
  for (let i = 0; i < st.length; i += 1) {
    if (i && m < st[i].arrive) {
      const from = st[i - 1].leave, to = st[i].arrive - (st[i].wait || 0);
      return { i, f: clamp(0, 1, (m - from) / Math.max(1, to - from)), going: true };
    }
    if (m <= st[i].leave || i === st.length - 1) return { i, f: 1, going: false };
  }
  return { i: 0, f: 1, going: false };
}
function spotAt(m) {
  /* 나선 뒤에 자리를 켜셨으면 셈한 자리가 아니라 지금 계신 자리다 */
  if (S.here) return city.put(...city.at3(S.here.lon, S.here.lat, .03));
  const { i, f } = where(m);
  return city.put(...(i && f < 1 ? S.road.at(i, f) : S.pts[i]));
}
function xAt(m) {
  const at = where(m), p = S.panes[at.i], s = S.stops[at.i];
  return at.going ? p.x0 : mix(p.x0, p.x1, clamp(0, 1, (m - s.arrive) / Math.max(1, s.leave - s.arrive)));
}
export function mAt(x) {
  const k = S.panes.findIndex(p => x < p.x1), i = k < 0 ? S.panes.length - 1 : k, p = S.panes[i], s = S.stops[i];
  return mix(s.arrive, s.leave, clamp(0, 1, (x - p.x0) / Math.max(1, p.x1 - p.x0)));
}

/* 있는 곳이 바뀌면 이름표를 바꾸고 알린다 */
export function follow(turned) {
  if (!S.stops.length) return;
  const at = where(S.m), now = at.going ? -1 : at.i;
  if (now === S.cur && at.i === S.row) return;
  if (now !== S.cur && now >= 0 && !isBusy() && !S.now) S.play ? sound.tick() : sound.page();
  S.cur = now;
  S.row = at.i;
  signs.mark(now);
  turned();
}
/* 지금 시각의 사진과 지금 있는 자리를 잇는 한 줄 */
export function wire() {
  const on = (S.scene === 'day' || S.scene === 'now') && !S.versus && !isBusy() && S.panes.length > 0 && S.panes.length === S.stops.length && S.draw === 1;
  if (!on) return link(false);
  const m = clamp(first(), last(), S.m), at = where(m), x = xAt(m), y = Math.min(S.panes[at.i].y0, at.going ? S.panes[at.i - 1].y0 : 1e9), [a, b] = spotAt(m);
  return link(true, x, y, a, b, S.now ? S.m : m, wall.left, wall.sw - wall.right);
}

/* ---------- 모형 위에 그리는 것 ---------- */
const SUN = '#fed027';
export function drawDay(ctx, night) {
  const big = wide(), ink = night ? '#fff' : '#0a0a0a', at = where(S.m), n = S.pts.length - 1, full = S.draw * n, put = (...p) => city.put(...p);
  for (let i = 1; i <= n; i += 1) {
    S.road.draw(ctx, put, i, 0, clamp(0, 1, full - (i - 1)), big ? 1.6 : 1.3, night);
    if (S.draw === 1) S.road.draw(ctx, put, i, 0, i < at.i ? 1 : i === at.i ? at.f : 0, big ? 4 : 3, night);
  }
  ctx.fillStyle = ink;
  S.pts.forEach((p, i) => { if (i <= full + .01) dot(ctx, city.put(...p), big ? 3.4 : 2.8); });
  if (S.draw < .02) return;
  ctx.fillStyle = SUN;
  ctx.strokeStyle = '#0a0a0a';
  ctx.lineWidth = 1.5;
  dot(ctx, spotAt(S.m), big ? 9 : 7.5);
  ctx.stroke();
}
function dot(ctx, [x, y], r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fill();
}
/* 묻는 동안 작은 모형 위에 놓이는 하얀 실 */
export function drawThread(ctx, { from, to, f }, soft) {
  const thread = (pts, a) => {
    if (a < .02 || !pts?.length) return;
    const q = pts.map(p => city.put(...p));
    ctx.globalAlpha = a;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    q.forEach(([x, y], i) => { if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(20,20,22,.5)';
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.lineWidth = 1.5;
    for (const p of q) {
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = 'rgba(20,20,22,.7)';
      dot(ctx, p, 3.4);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  if (from?.length === to.length) return thread(to.map((p, i) => p.map((v, k) => mix(from[i][k], v, soft(f)))), 1);
  thread(from, 1 - f);
  thread(to, f);
}
