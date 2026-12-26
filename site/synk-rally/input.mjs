// 손가락이 차를 몬다. 누른 자리에서 끈 만큼이 손놀림이다. 더 끌면 기준점이 따라와서, 되돌리는 순간 바로 반응한다.
// 두 엄지를 번갈아 쓰는 사람이 있어, 나중에 댄 손가락이 이어받고 그 손가락을 떼면 남은 손가락이 다시 몬다. 톡은 혼자 댄 손가락만 친다.
import { clamp } from './road.mjs';

const RIM = 26;          // 아이폰의 사파리는 화면 옆 끝에서 민 손가락을 뒤로 가기로 가져간다
export function input(el, { onTap } = {}) {
  const out = { x: 0, y: 0, down: false, used: false, live: false }, keys = new Map(), held = new Map(), has = (k) => [...keys.values()].includes(k); let f = null, idle = false; const key = { x: 0, y: 0, way: 0, t: 0, from: 0, amount: 0, cap: 1, up: 0, upT: 0 };
  const reach = () => clamp(Math.min(el.clientWidth, el.clientHeight) * 0.26, 74, 150);
  const down = (e) => { if (e.button > 0 || e.target.closest?.('button')) return; if (idle) return e.preventDefault(); const { clientX: x, clientY: y } = e; for (const q of held.values()) q.tap = false; f = { ax: x, ay: y, px: x, py: y, at: performance.now(), tap: !held.size }; held.set(e.pointerId, f); try { el.setPointerCapture(e.pointerId); } catch { /* 시험에서 만든 손가락 */ } out.down = true; e.preventDefault(); };
  const move = (e) => { const q = held.get(e.pointerId); if (!q) return; q.px = e.clientX; q.py = e.clientY; const R = reach(); if (Math.hypot(q.px - q.ax, q.py - q.ay) > 9) q.tap = false; q.ax = clamp(q.ax, q.px - R, q.px + R); q.ay = clamp(q.ay, q.py - R, q.py + R); };
  const up = (e) => { const q = held.get(e.pointerId); if (!q) return; held.delete(e.pointerId); if (f === q) f = [...held.values()].at(-1) ?? null; out.down = !!f; if (e.type === 'pointerup' && q.tap && !f && performance.now() - q.at < 320) onTap?.(e); };
  const kd = (e) => { const k = MAP[e.code]; if (!k || idle || e.altKey || e.ctrlKey || e.metaKey) return; if (!e.repeat && !keys.has(e.code)) { const more = has(k); keys.set(e.code, k); if (more) ; else if (k === 'L' || k === 'R') Object.assign(key, { way: k === 'L' ? -1 : 1, t: 0, from: 0, amount: GROW[0][1], cap: 1 }); else Object.assign(key, { up: k === 'U' ? 1 : -1, upT: 0 }); } e.preventDefault(); }, ku = (e) => { keys.delete(e.code); }, off = () => { keys.clear(); key.amount = key.up = 0; held.clear(); f = null; out.down = false; };
  /** 달리는 동안 옆 끝에서 끌기 시작한 손가락은 뒤로 가기가 아니라 손놀림이다 */
  const rim = (e) => { const x = e.changedTouches[0]?.clientX; if (!idle && out.live && e.cancelable && (x < RIM || x > innerWidth - RIM) && !e.target.closest?.('button')) e.preventDefault(); };
  const on = [[el, 'pointerdown', down], [el, 'pointermove', move], [el, 'pointerup', up], [el, 'pointercancel', up], [el, 'touchstart', rim], [window, 'keydown', kd], [window, 'keyup', ku], [window, 'blur', off]]; for (const [t, n, f] of on) t.addEventListener(n, f, { passive: false });
  return {
    out,
    /** 한 걸음마다 부른다. 자판은 누른 길이가 끈 양이다: 톡은 셋, 조금 길면 둘, 꾹 누르면 하나. 짧게 떼도 그 양으로 잠깐 머물러, 톡 한 번이 답이 된다. turn은 이미 알아들은 커브다. 그쪽으로 꾹 누르고 있어도 그 커브에 맞는 만큼만 꺾는다 */
    read(dt, turn = null) {
      const kx = (has('R') ? 1 : 0) - (has('L') ? 1 : 0), ky = (has('U') ? 1 : 0) - (has('D') ? 1 : 0), both = has('L') && has('R'); key.t += dt; key.upT += dt;
      if (kx) { const [from, amount] = GROW.findLast((q) => key.t >= q[0]); key.way = kx; key.from = from; if (turn?.dir === kx) key.cap = Math.min(key.cap, turn.need); key.amount = Math.min(amount, key.cap); } else if (both || key.t > key.from + LINGER) key.amount = 0;
      if (ky) key.up = ky; else if (key.upT > 0.3) key.up = 0;
      key.x += (key.way * key.amount - key.x) * (1 - Math.exp(-dt / 0.045)); key.y += (key.up - key.y) * (1 - Math.exp(-dt / 0.05));
      const R = reach(), fx = f ? (f.px - f.ax) / R : 0, fy = f ? (f.ay - f.py) / R : 0; out.x = clamp(fx + key.x, -1, 1); out.y = clamp(fy + key.y, -1, 1); if (Math.abs(out.x) > 0.24 || Math.abs(out.y) > 0.42) out.used = true; return out;
    },
    /** 쉬는 동안에는 글쇠도 손가락도 받지 않는다. 메뉴에서 누른 화살표나 민 손가락이 돌아온 길의 답이 되지 않게, 쉴 때와 돌아올 때 비운다 */
    rest(yes) { idle = yes; off(); key.x = key.y = 0; },
    free() { for (const [t, n, f] of on) t.removeEventListener(n, f); },
  };
}

/** 단추. 달리던 손가락을 대고 있다가 떼는 자리에 단추가 나타나 있어도 눌린 것으로 치지 않는다. 이 단추에서 누르기 시작한 손가락과 글쇠만 친다. 길게 누른 손가락이나 화면을 쓸고 난 바로 뒤의 톡을 클릭으로 치지 않는 휴대폰이 있어, 손을 뗀 뒤에도 클릭이 안 오면 대신 부른다. any가 참이면 누르기 시작한 것을 못 본 클릭도 친다 */
export function onPress(b, fn, any = () => false) {
  let at = 0, wait = 0; const fire = () => { clearTimeout(wait); at = 0; fn(); };
  b.addEventListener('pointerdown', () => { clearTimeout(wait); at = performance.now(); }); b.addEventListener('pointercancel', () => { at = 0; }); b.addEventListener('click', (e) => { if (at || !e.detail || any()) fire(); });
  b.addEventListener('pointerup', (e) => { if (at && !(e.button > 0) && b.contains(document.elementFromPoint(e.clientX, e.clientY))) wait = setTimeout(() => { if (at) fire(); }, 80); });
}
const GROW = [[0, 0.36], [0.16, 0.66], [0.38, 1]], LINGER = 0.36;          // 자판을 누른 길이(초)와 끈 양, 떼고도 머무는 때
const MAP = { ArrowLeft: 'L', KeyA: 'L', ArrowRight: 'R', KeyD: 'R', ArrowUp: 'U', KeyW: 'U', ArrowDown: 'D', KeyS: 'D' };
