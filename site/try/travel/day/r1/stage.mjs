/* 무대. 모형, 사진 병풍, 소리와 지금 상태를 한곳에 두고, 장면마다 무엇이 어디에 서는지 정한다 */
import { days } from './core/link.mjs';
import { blank } from './core/engine.mjs';
import { now, plus } from './core/calendar.mjs';
import { City } from './view/city.mjs';
import { Screen } from './view/screen.mjs';
import { Sound } from './view/sound.mjs';
import { clamp } from './view/spring.mjs';
import * as synk from './synk.mjs';

export const $ = (s, from = document) => from.querySelector(s);
export const make = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  if (tag === 'button') n.type = 'button';
  return n;
};
export const app = $('#app'), side = $('#side'), table = $('#table'), tags = $('#tags');
/* 곳 이름까지 쓰는 글꼴 묶음을 받아 둔다. 한글을 넓게 맡은 나머지 묶음은 크고 낯선 글자에만 쓰니, 그 글자가 나올 때 저절로 온다 */
export const letters = () => Promise.all([...document.fonts].filter(f => !/ac00-d7a3/i.test(f.unicodeRange)).map(f => f.load().catch(() => null)));

/* 기기에서 움직임을 줄이셨거나 다른 SYNK 앱에서 줄여 두셨으면 여기서도 줄인다 */
const still = matchMedia('(prefers-reduced-motion: reduce)'), asked = synk.still();
export const calm = () => asked || still.matches;
/* 화면의 꼴. wide 왼쪽 칸과 지금 있는 곳, flat 눕힌 휴대폰이나 크게 확대한 노트북, tall 세운 휴대폰.
   그림마다 묻는 값이라 크기가 바뀔 때만 잰다. 물을 때마다 재면 브라우저가 화면을 다시 셈하느라 움직임이 끊긴다.
   모형과 병풍도 같은 때에 크기를 다시 재므로, 이것을 그 둘보다 먼저 걸어 둔다 */
let shape = '', unit = 1;
const measure = () => {
  /* 넓은 화면인지는 글자 크기로 잰다. 브라우저의 글자를 키우셨으면 같은 화면도 그만큼 좁은 것이다 */
  const w = app.clientWidth, h = app.clientHeight, rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  unit = rem / 16;
  shape = w >= 53.75 * rem && h >= 37.5 * rem ? 'wide' : w >= 440 && w > h * 1.15 ? 'flat' : 'tall';
};
measure();
new ResizeObserver(measure).observe(app);
export const form = () => shape;
/* 글자를 보통보다 몇 배로 키우셨는지 */
export const zoom = () => unit;
export const wide = () => form() === 'wide';
export const tall = () => form() === 'tall';

export const city = new City($('canvas', table), { calm: calm(), phone: Math.min(screen.width, screen.height) < 600 });
export const wall = new Screen($('#screen'));
export const row = wall.row();
export const sound = new Sound();
const heed = () => { document.documentElement.dataset.calm = city.calm = wall.calm = calm(); };
heed();
still.addEventListener('change', heed);

/* ---------- 지금 상태 ---------- */
export const STEP = 30;
/* 저녁 여섯 시가 지났으면 내일 하루를 먼저 짠다 */
export const firstDay = () => { const { date, minute } = now(); return minute > 1080 ? plus(date, 1) : date; };
export const S = {
  scene: '', leave: null, step: 'from', q: '', t: blank(firstDay()), asked: [], past: [], day: null, id: '', seen: [],
  stops: [], pts: [], tags: [], road: null, rows: [], nth: 0, versus: false, edits: [], back: null, note: null, hushed: new Set(),
  opts: [], panes: [], on: {}, hover: null, mood: .5, moved: false, before: false, skip: false, changed: 0,
  m: 600, goal: 600, pace: 9, snap: 600, play: null, hold: null, cur: -1, row: -1, sel: -1, draw: 1, drawTo: 1,
  color: false, pulling: false, tall: '', draft: null, rush: null, leaving: false, from: null, own: [],
};
export const isToday = () => S.t.date === now().date;
/* 장면을 옮긴다. 떠나는 장면이 맡겨 둔 정리(S.leave)부터 한다 */
export function change(name, q = '') {
  S.leave?.();
  S.leave = null;
  S.scene = app.dataset.scene = name;
  S.q = app.dataset.q = q;
}

/* ---------- 움직이는 동안 ---------- */
let locked = false, waiting = null;
export const isBusy = () => locked;
export function busy(ms) {
  locked = true;
  wall.forget('busy');
  wall.after(ms, () => {
    locked = false;
    const f = waiting;
    waiting = null;
    f?.();
  }, 'busy');
}
/* 움직이는 중에 누른 것은 버리지 않는다. 장면에 남은 움직임을 서둘러 끝낼 길(rush)이 있으면 끝내고, 아니면 끝난 뒤에 한다 */
export function free(fn) {
  if (!locked) return fn();
  /* 이미 답하고 넘어가는 중이면 한 번 더 누른 것으로 보지 않는다 */
  if (S.leaving) return null;
  waiting = fn;
  return S.rush?.();
}

/* ---------- 자리: 병풍의 키와 카메라 ---------- */
export const panel = () => tall() ? 0 : side.offsetWidth;
const say = () => tall() ? side.offsetHeight : 0;
const TALL = {
  ask: { wide: h => h, flat: h => h, tall: h => (h - say()) * .57 },
  day: { wide: h => clamp(230, 380, h * .36), flat: h => clamp(120, 220, h * .44), tall: h => (h - say()) * .42 },
  many: { wide: h => clamp(330, 580, h * .6), flat: h => h * .66, tall: h => (h - say()) * (h < 700 ? .56 : .64) },
};
export function stand(kind, at) {
  S.tall = app.dataset.tall = kind;
  wall.left = panel();
  /* 지난 하루에는 곳을 넣지 않으므로 그 칸의 자리를 비우지 않는다 */
  wall.right = kind === 'day' && !S.now && days(S.t) !== 'past' ? (tall() ? 44 : 48) : 0;
  wall.foot.to = say();
  wall.tall.to = TALL[kind][form()](wall.sh);
  if (at || calm()) for (const s of [wall.tall, wall.foot]) { s.x = s.to; s.v = 0; }
  app.style.setProperty('--tall', `${wall.tall.to}px`);
  wall.go();
}
export const drop = list => {
  for (const p of list) p.el?.remove();
  row.panes = row.panes.filter(p => !list.includes(p));
};
/* 병풍이 바닥 아래로 내려간다 */
export function sink() {
  const old = row.panes;
  S.panes = [];
  S.tall = '';
  delete app.dataset.tall;
  wall.right = 0;
  wall.lid.to = 0;
  old.forEach((p, i) => { p.el?.classList.add('gone'); wall.after(i * 44, () => { p.up.to = 0; }); });
  if (!old.length) return;
  sound.slide(.34);
  wall.after(old.length * 44 + 640, () => drop(old));
}

/* 서울 전체를 보이는 자리. 시각을 고를 때와 동네를 고를 때 쓴다 */
function whole(now) {
  const { w, h } = city, time = S.scene === 'time';
  if (tall()) {
    const low = say(), room = h - low, k = time ? Math.min(w / 19.2, (h - Math.max(low, 300) - 40) / 18.9) : w / 19.2;
    const [least, most, lift] = time ? [.26, .37, .04] : [.26, .39, .03];
    return city.look(w / k > 27 ? 14.33 : 15.15, 10.9, Math.max(k, 9), [.5, clamp(least, most, room / 2 / h + lift)], now);
  }
  const left = panel() + (wide() ? 34 : 14), room = w - left, k = Math.min((room - 10) / 25.8, h * .9 / 18.9);
  city.look(Math.min(14.33, room / 2 / k), 11.9, k, [(left + room / 2) / w, time ? .47 : .5], now);
}
/* 사진이 서 있는 동안 모형은 왼쪽 위로, 휴대폰에서는 위로 비켜선다. 답할 때마다 짜인 길이 다 보이게 */
function aside(now) {
  const { w, h } = city, pts = S.draft?.to, on = TALL.ask[form()](h);
  if (tall()) {
    if (!pts?.length) return city.look(15.15, 10.4, w / 19.2, [.5, (54 + h - say() - on) / 2 / h], now);
    return city.fit(pts, [92, 64, say() + on + 34, 64], 44, now);
  }
  if (!pts?.length) return city.look(15.2, 10.4, panel() / 18.8, [panel() / 2 / w, clamp(.12, .5, (76 + h - 350) / 2 / h)], now);
  return city.fit(pts, wide() ? [128, w - panel() + 64, 392, 64] : [64, w - panel() + 40, h * .6, 40], 58, now);
}
function whole3(now) {
  if (!S.pts.length) return;
  const low = say() + TALL[S.versus ? 'many' : 'day'][form()](city.h), room = city.h - low, big = wide(), pts = S.road?.extent || S.pts;
  const top = big ? clamp(96, 168, room * .34) : tall() ? clamp(64, 112, room * .38) : 46;
  const right = wall.right + (big ? 120 : 56), left = panel() + (big ? 96 : tall() ? 56 : 44);
  city.fit(pts, [top, right, low + clamp(18, big ? 70 : 48, room * .15), left], big ? 150 : 104, now);
}
export function frame(now) {
  if (!city.w) return;
  if (S.scene === 'day' || S.scene === 'now') return whole3(now);
  if (S.scene === 'ask' && S.q !== 'area') return aside(now);
  whole(now);
}
