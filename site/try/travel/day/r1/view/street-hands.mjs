/* 골목 지도를 손끝, 휠, 자판으로 움직인다 */
import { clamp } from './spring.mjs';

/* 두 번 누르기로 치는 사이(ms). 마우스는 컴퓨터의 기본값을 따르고 손끝은 조금 짧다 */
const gap = type => type === 'mouse' ? 500 : 350;

/* 땅이 손끝을 따라 흐르던 빠르기(초에 몇 픽셀). 너무 짧게 스친 것은 재지 않는다 */
function flick(trail) {
  const a = trail[0], b = trail.at(-1), t = (b[0] - a[0]) / 1000;
  return t > .012 ? [(a[1] - b[1]) / t, (a[2] - b[2]) / t] : null;
}

/* hold는 손님이 직접 움직이기 시작했다는 알림, stir는 다음 장을 그리라는 부름, whole은 하루 전체로 돌아가기다.
   pick은 누른 이름표나 누른 자리에 곳이 있으면 그곳을 고르고 참을 돌려준다 */
export function hands(root, eye, { hold, stir, whole, pick, signal }) {
  const on = (type, run, more) => root.addEventListener(type, run, { signal, ...more });
  const spot = e => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const move = run => { hold(); run(); stir(); };

  /* ---------- 손끝 ---------- */
  /* 때는 모두 손끝이 움직인 그때(timeStamp)로 잰다. 창이 바빠 늦게 받아도 빠르기와 두 번 누르기를 놓치지 않는다 */
  const touch = new Map();
  /* took은 단추가 아니라 지도가 받은 누름이라는 뜻, tag는 누르기 시작한 이름표, moved는 끌었다는 뜻, busy는 움직이던 지도를 짚어 세웠다는
     뜻이다. tap은 앞서 누른 때와 자리이고 got은 그때 곳이나 단추를 눌렀다는 뜻, echo는 그것을 거듭 눌렀다는 뜻이다 */
  let start = null, trail = [], tap = null, tag = null, took = false, moved = false, busy = false, echo = false;
  const twice = e => {
    const [x, y] = spot(e);
    return !!tap && e.timeStamp - tap.at < gap(e.pointerType) && Math.hypot(x - tap.p[0], y - tap.p[1]) < 30;
  };
  /* 지금 닿은 손가락들의 가운데와 벌어진 거리 */
  const grip = () => {
    const [a, b = a] = touch.values();
    return { mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], wide: Math.hypot(a[0] - b[0], a[1] - b[1]) };
  };
  /* 손가락이 늘거나 줄 때마다 다시 잡는다. 그래야 땅이 튀지 않는다 */
  const seize = e => {
    start = { ...grip(), view: eye.view };
    trail = [[e.timeStamp, ...start.mid]];
  };
  on('pointerdown', e => {
    if (!touch.size) {
      took = !e.target.closest('.zoom, .whole, .credit');
      tag = e.target.closest('.tag');
      moved = echo = false;
    }
    if (e.button || touch.size > 1) return;
    /* 「하루 전체」는 누르면 사라진다. 거듭 누른 것이 그 밑의 지도에 닿아도 가던 길을 끊지 않게 적어 둔다 */
    if (!took) return void (tap = { at: e.timeStamp, p: spot(e), got: true });
    touch.set(e.pointerId, spot(e));
    busy = !eye.still;
    /* 고른 곳을 거듭 누른 것은 흘려보낸다. 가던 길을 끊지 않으려는 것이다 */
    echo = twice(e) && tap.got;
    /* 움직이던 중에 짚으면 거기서 멈춘다. 다가가던 중이었으면 돌아갈 단추를 보인다 */
    if (!echo) {
      if (eye.fly) hold();
      eye.rest();
    }
    seize(e);
  });
  on('pointermove', e => {
    if (!touch.has(e.pointerId)) return;
    if (!e.buttons) return void drop(e);
    touch.set(e.pointerId, spot(e));
    const { mid, wide } = grip(), pinch = touch.size > 1;
    if (!moved) {
      const slack = e.pointerType === 'mouse' ? 4 : 8;
      if (!pinch && Math.hypot(mid[0] - start.mid[0], mid[1] - start.mid[1]) < slack) return;
      moved = true;
      root.classList.add('grab');
      for (const id of touch.keys()) root.setPointerCapture(id);
      eye.rest();
      hold();
      seize(e);
      return;
    }
    const now = e.timeStamp;
    eye.drag(start.view, start.mid, mid, pinch && start.wide > 10 ? start.view.k * wide / start.wide : start.view.k);
    trail = [...trail.filter(t => now - t[0] < 90), [now, ...mid]];
    eye.speed = (!pinch && flick(trail)) || [0, 0];
    stir();
  });
  function drop(e) {
    if (!touch.delete(e.pointerId)) return;
    if (touch.size) return void seize(e);
    root.classList.remove('grab');
    const now = e.timeStamp, v = moved && now - trail.at(-1)[0] < 60 ? flick(trail) : null;
    eye.speed = null;
    if (v && !eye.calm && Math.hypot(...v) > 60) eye.glide = v;
    /* 곳을 누르면 그곳으로 가고, 빈 데를 두 번 누르면 그 자리로 다가간다. 움직이던 지도를 짚으면 이름표가 자리를 다시 잡느라
       손끝 밑에서 빠져나가기도 하므로, 뗄 때 밑에 있는 것이 아니라 누르기 시작한 이름표를 고른다 */
    if (!moved && !echo && e.type === 'pointerup') {
      const p = spot(e);
      if (!tag && twice(e)) { tap = null; move(() => eye.zoom(2, p)); } else tap = { at: now, p, got: (!!tag || !busy) && pick(p, tag) };
    }
    stir();
  }
  /* 지도 밖에서 손을 떼는 것까지 듣는다. 놓치면 땅이 손끝에 붙은 채 남는다 */
  for (const type of ['pointerup', 'pointercancel']) root.ownerDocument.addEventListener(type, drop, { signal, capture: true });
  /* 지도가 받은 누름은 손을 뗄 때 다 들었으므로 뒤따르는 click은 거둔다. 휴대폰에서는 그 사이에 손끝 밑에 선 단추로도 click이 와서,
     그대로 두면 곳을 고르자마자 「하루 전체」로 되돌아간다. 자판과 화면 읽기로 누른 것(detail이 0)은 늘 듣는다 */
  on('click', e => {
    const heard = took && e.detail && e.target.closest('button, a');
    took = false;
    if (!heard) return;
    e.stopPropagation();
    e.preventDefault();
  }, { capture: true });

  /* ---------- 휠과 자판 ---------- */
  on('wheel', e => {
    e.preventDefault();
    const unit = [1, 24, 240][e.deltaMode], dy = clamp(-240, 240, e.deltaY * unit);
    /* 노트북의 두 손가락 벌리기는 ctrl이 붙은 작은 휠로 온다 */
    move(() => eye.zoom(Math.exp(-dy * (e.ctrlKey ? .012 : .0022)), spot(e)));
  }, { passive: false });
  const near = () => eye.zoom(1.7), away = () => eye.zoom(1 / 1.7), step = (x, y) => () => { const d = Math.min(eye.W, eye.H) * .25; eye.push(x * d, y * d); };
  const KEY = { '+': near, '=': near, '-': away, _: away, ArrowLeft: step(-1, 0), ArrowRight: step(1, 0), ArrowUp: step(0, -1), ArrowDown: step(0, 1) };
  on('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || !(e.key === '0' || KEY[e.key])) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === '0') whole(); else move(KEY[e.key]);
  });
}
