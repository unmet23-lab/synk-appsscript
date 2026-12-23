// 화면 조각(탭의 흰 젤리, 단추)의 탄성. 무대와 같은 용수철을 쓰고, 멎으면 스스로 쉰다.
import { createSpring, STEP } from '../stage/springs.mjs';

const live = new Set();
let raf = 0;
let last = 0;
let carry = 0;

function loop(now) {
  raf = 0;
  const gap = last ? Math.min(100, now - last) : 16;
  last = now;
  carry += gap / 1000;
  const n = Math.floor(carry / STEP);
  carry -= n * STEP;
  for (const item of Array.from(live)) {
    for (let i = 0; i < n; i += 1) item.step(STEP);
    if (!item.paint()) live.delete(item);
  }
  if (live.size) raf = requestAnimationFrame(loop);
  else { last = 0; carry = 0; }
}

/** step은 시간을 밀고, paint는 그리고 아직 움직이면 true를 돌려준다 */
export function run(item) {
  live.add(item);
  if (!raf) raf = requestAnimationFrame(loop);
}

export const reduceMotion = (() => {
  const q = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  return () => q.matches;
})();

/** 흰 단추: 커서가 오면 살짝 부풀고, 누르면 납작해지고, 떼면 통 되돌아온다 */
export function squish(node, { depth = 1 } = {}) {
  const s = createSpring(0, { hz: 5, zeta: 0.5 });
  let home = 0; // 쉬는 모양(커서가 위에 있으면 조금 부푼 모양)
  const item = {
    step: s.step,
    paint() {
      const p = s.x * depth;
      const still = s.resting(2e-3);
      node.style.transform = still && s.to === 0 && home === 0 ? '' : `translate3d(0, ${(p * 2.2).toFixed(2)}px, 0) scale(${(1 + p * 0.022).toFixed(4)}, ${(1 - p * 0.065).toFixed(4)})`;
      return !still;
    },
  };
  const down = () => {
    if (reduceMotion()) return;
    s.hz = 6; s.zeta = 0.62; s.to = 1; run(item);
  };
  const up = () => {
    if (s.to !== 1) return;
    s.hz = 3.5; s.zeta = 0.24; s.to = home; run(item);
  };
  const hover = (on) => {
    home = on && !reduceMotion() ? -0.4 : 0;
    if (s.to === 1) return;
    s.hz = 3; s.zeta = 0.34; s.to = home; run(item);
  };
  node.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hover(true); });
  node.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hover(false); });
  node.addEventListener('pointerdown', (e) => { if (!e.button) down(); });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) node.addEventListener(type, up);
  node.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) down(); });
  node.addEventListener('keyup', (e) => { if (e.key === 'Enter' || e.key === ' ') up(); });
}
