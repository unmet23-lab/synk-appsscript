/* 손끝, 휠, 글쇠. 모형과 자를 밀면 시간이 흐르고, 사진은 누르면 열리고 밀면 훑는다 */
import { S, city, wall, app, sound, table, side, isBusy, free } from './stage.mjs';
import { ruler } from './view/ruler.mjs';
import { touch } from './view/panes.mjs';
import { clamp } from './view/spring.mjs';
import { time } from './scene/time.mjs';
import { ask } from './scene/ask.mjs';
import { day } from './scene/day.mjs';
import { road } from './scene/now.mjs';
import { first, last } from './scene/flow.mjs';
import { covered } from './sheet/sheet.mjs';
import * as nav from './nav.mjs';

const HERE = { ask, day, now: road }, { layer } = wall;
/* 손으로 누르고 있는지 글쇠로 다니는지. 초점 테두리는 글쇠로 다닐 때만 보인다 */
const by = how => () => { app.dataset.by = how; };
addEventListener('pointerdown', by('hand'), true);
addEventListener('keydown', by('key'), true);
const flows = () => S.scene === 'time' || (S.scene === 'day' && !S.versus && !isBusy());
const range = () => S.scene === 'time' ? [time.low(), time.high()] : [first(), last()];

/* ---------- 모형과 시각 자 ---------- */
function grab(e, exact) {
  if (e.button || !e.isPrimary || !flows()) return;
  sound.wake();
  e.currentTarget.setPointerCapture(e.pointerId);
  S.play = null;
  if (S.scene === 'day') day.hold();
  S.hold = { id: e.pointerId, x: e.clientX, m: S.m, goal: S.goal, moved: exact, exact };
  city.held = true;
  if (!exact) return;
  const r = ruler.n.getBoundingClientRect();
  S.hold.m = ruler.a + (e.clientX - r.left) / r.width * (ruler.b - ruler.a);
  slide(e);
}
function slide(e) {
  const h = S.hold;
  if (!h || h.id !== e.pointerId) return;
  const dx = e.clientX - h.x;
  if (!h.moved && Math.abs(dx) < 5) return;
  h.moved = true;
  const [lo, hi] = range(), per = h.exact ? (ruler.b - ruler.a) / ruler.w : S.scene === 'day' ? (hi - lo) / wall.W : ruler.rate();
  S.goal = clamp(lo, hi, h.m + dx * per);
  S.pace = 22;
  city.go();
}
function letGo(e, cancel) {
  const h = S.hold;
  if (!h || (h.id !== e.pointerId && !cancel)) return;
  S.hold = null;
  city.held = false;
  if (cancel) S.goal = h.goal;
  if (h.moved && S.scene === 'time') time.settle();
  if (h.moved && S.scene === 'time') time.speak();
  city.go();
}
for (const [n, exact] of [[table, false], [ruler.n, true]]) {
  n.addEventListener('pointerdown', e => { if (!e.target.closest('button')) grab(e, exact); });
  n.addEventListener('pointermove', slide);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) n.addEventListener(type, e => letGo(e, false));
}

/* ---------- 사진 ---------- */
/* 누르면 열리고, 밀면 시간이 흐르고, 칸 사이의 선을 밀면 머무는 시간이 옮겨 간다 */
let hold = null, spot = [0, 0];
/* 누르다 이만큼(픽셀)까지 미끄러진 것은 누른 것으로 본다. 손끝은 마우스보다 떨리고, 손잡이는 잡자마자 따라와야 한다 */
const slip = (e, tight) => tight ? 5 : e.pointerType === 'mouse' ? 10 : 14;
/* 칸 사이의 선을 잡는 폭. 좁은 칸에서는 칸을 누를 자리가 남게 줄인다 */
const edgeAt = (hit, reach) => {
  if (S.scene !== 'day' || S.sel >= 0 || S.versus || day.gone()) return -1;
  const some = p => (p.x1 - p.x0) * .15;
  const k = S.panes.findIndex((p, i) => i && Math.abs(p.x0 - hit.x) <= Math.min(reach, some(p), some(S.panes[i - 1])));
  return k > 0 ? k : -1;
};
const local = x => clamp(wall.left + 1, wall.sw - wall.right - 1, x - wall.box.getBoundingClientRect().left);
layer.addEventListener('pointerdown', e => {
  touch.at = performance.now();
  if (e.button || !e.isPrimary || S.versus || e.target.closest('.plus')) return;
  const hit = wall.at(e.clientX, e.clientY);
  if (!hit) return;
  sound.wake();
  const i = S.panes.indexOf(hit.row.panes[hit.i]), early = isBusy(), mouse = e.pointerType === 'mouse', edge = early ? -1 : edgeAt(hit, mouse ? 8 : 14);
  const grip = !!e.target.closest('.grip'), { mood, moved, before } = S;
  hold = {
    id: e.pointerId, i, x: e.clientX, y: e.clientY, edge, early, moved: false, grip,
    slip: slip(e, grip || (mouse && edge > 0)), was: { mood, moved, before },
  };
  layer.setPointerCapture(e.pointerId);
});
layer.addEventListener('pointermove', e => {
  if (S.versus) return;
  const x = e.clientX, y = e.clientY;
  if (!hold) return void hover(e, x, y);
  if (hold.id !== e.pointerId) return;
  const dx = x - hold.x, dy = y - hold.y;
  if (!hold.moved) {
    if (Math.hypot(dx, dy) < hold.slip) return;
    hold.moved = true;
    /* 손끝은 미끄러진 만큼을 빼고 여기서부터 민 것으로 센다. 선이 한꺼번에 뛰지 않는다 */
    hold.from = e.pointerType === 'mouse' ? hold.x : x;
    hold.up = Math.abs(dy) > Math.abs(dx) * 1.2;
  }
  if (hold.early) return;
  const at = local(x);
  if (S.scene === 'day') {
    if (hold.edge > 0) return void day.pull(hold.edge, x - hold.from);
    if (S.sel >= 0) { Object.assign(hold, { dx, dy }); return; }
    return void day.scrub(at);
  }
  if (S.scene !== 'ask') return;
  if (S.q === 'mood') {
    for (const p of S.panes) p.w.k = 30;
    return void ask.slide((at - wall.left) / wall.W);
  }
  const k = S.panes.findIndex(p => at >= p.x0 && at < p.x1);
  if (k >= 0) { hold.now = k; ask.over(k); }
});
function hover(e, x, y) {
  if (e.pointerType !== 'mouse' || isBusy() || Math.hypot(x - spot[0], y - spot[1]) < 3) return;
  spot = [x, y];
  const hit = wall.at(x, y);
  if (!hit) return;
  const edge = edgeAt(hit, 8);
  layer.style.cursor = edge > 0 ? 'ew-resize' : '';
  HERE[S.scene]?.over?.(S.panes.indexOf(hit.row.panes[hit.i]));
  if (S.scene === 'day' && S.sel < 0 && edge < 0 && !S.play) day.scrub(hit.x);
}
function up(e) {
  if (!hold || hold.id !== e.pointerId) return;
  const h = hold;
  hold = null;
  touch.at = performance.now();
  if (h.edge > 0 && h.moved) return void day.rest(h.edge);
  /* 사진이 아직 움직이는 중에 누른 것은 버리지 않고, 다 서는 대로 한다 */
  if (h.early || isBusy()) {
    const { panes, scene } = S;
    if (h.moved || h.i < 0) return;
    return void free(() => { if (S.panes === panes && S.scene === scene) HERE[scene]?.tap?.(h.i); });
  }
  if (S.scene === 'now') { if (!h.moved) road.tap(h.i); return; }
  if (S.scene === 'day') {
    if (!h.moved) return void day.tap(h.i);
    if (S.sel < 0) return;
    /* 연 사진을 위아래로 밀면 다른 곳이 올라오고, 옆으로 밀면 앞뒤 곳이 열린다 */
    if (h.up && Math.abs(h.dy || 0) > 36) day.swap(h.dy < 0 ? 1 : -1);
    if (!h.up && Math.abs(h.dx || 0) > 36) day.go(h.dx < 0 ? 1 : -1);
    return;
  }
  if (S.scene !== 'ask') return;
  if (e.pointerType !== 'mouse') S.hover = null;
  if (S.q === 'mood') {
    if (h.moved) { for (const p of S.panes) p.w.k = 11; return void sound.tok(.6); }
    return void (h.grip || ask.tap(h.i));
  }
  S.hover = h.moved ? null : S.hover;
  ask.tap(h.now ?? h.i);
}
layer.addEventListener('pointerup', up);
/* 손짓이 끊기면 그사이 바뀐 것을 제자리로 돌린다 */
function quit() {
  const h = hold;
  hold = null;
  if (!h) return;
  if (h.edge > 0 && h.moved) return void day.rest(h.edge, true);
  if (S.scene === 'ask' && S.q === 'mood' && h.moved) {
    for (const p of S.panes) p.w.k = 11;
    return void ask.settle(h.was);
  }
  S.hover = null;
  HERE[S.scene]?.lay?.();
}
layer.addEventListener('pointercancel', e => { if (hold?.id === e.pointerId) quit(); });
/* 두 번째 손가락이 닿으면 화면을 키우려는 것이다. 어디에 닿았든 하던 손짓을 그만둔다 */
addEventListener('pointerdown', e => {
  if (e.isPrimary) return;
  letGo(e, true);
  quit();
}, true);
layer.addEventListener('pointerleave', () => { if (!hold && S.hover && !isBusy() && S.q !== 'area') HERE[S.scene]?.over?.(-1); });

/* ---------- 휠과 글쇠 ---------- */
/* 하루에서는 좌우로 앞뒤 곳을, 시각을 고를 때는 위아래와 쪽 글쇠로도 옮긴다 */
const KEYS = { ArrowLeft: -1, ArrowRight: 1 }, TIME_KEYS = { ...KEYS, ArrowDown: -1, ArrowUp: 1, PageDown: -4, PageUp: 4, Home: -99, End: 99 };
let rolled = 0;
addEventListener('wheel', e => {
  if (!flows() || e.ctrlKey || S.sel >= 0 || covered()) return;
  /* 크게 확대해 키가 모자란 화면은 통째로 밀린다 */
  if (app.scrollHeight > app.clientHeight + 1) return;
  /* 눕힌 휴대폰의 글 칸은 넘치면 스스로 밀린다 */
  if (side.contains(e.target) && side.scrollHeight > side.clientHeight + 1 && getComputedStyle(side).overflowY === 'auto') return;
  e.preventDefault();
  S.play = null;
  if (S.scene === 'day') day.hold();
  const [lo, hi] = range(), step = e.deltaMode === 1 ? 32 : 1;
  S.goal = clamp(lo, hi, S.goal + (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * step * .32);
  S.pace = 10;
  city.go();
  clearTimeout(rolled);
  if (S.scene === 'time') rolled = setTimeout(() => { time.settle(); time.speak(); }, 180);
}, { passive: false });
addEventListener('keydown', e => {
  if (covered() || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'Escape') { if (S.versus || (S.scene === 'day' && S.sel >= 0)) nav.back(); return; }
  if (!flows()) return;
  const timing = S.scene === 'time', d = (timing ? TIME_KEYS : KEYS)[e.key];
  if (!d) return;
  e.preventDefault();
  if (timing) time.move(d); else day.go(d);
});
