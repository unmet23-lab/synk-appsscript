// 그리는 고리. 부르면(wake) 돌고, 움직일 것이 없으면(busy가 거짓) 잠든다. 어디서 몇 번을 불러도 고리는 늘 하나다.
// 그리는 도중에 불러도 새 고리를 만들지 않는다. 고리가 둘이 되면 같은 때에 시간이 두 번 흘러 모든 움직임이 그만큼 빨라진다
const MOST = .05, FIRST = 1 / 60, LOST = 1000;
export function createLoop(tick, busy, { raf = (f) => requestAnimationFrame(f), drop = (id) => cancelAnimationFrame(id), clock = () => performance.now() } = {}) {
  let id = 0, asked = 0, last = 0, inside = false, again = false;
  const ask = () => { asked = clock(); id = raf(frame); };
  function frame(now) {
    const gap = last ? Math.max(0, now - last) : 0, dt = last ? Math.min(MOST, gap / 1000) : FIRST; id = 0; last = now; inside = true; again = false;
    try { tick(dt, now, gap); } finally { inside = false; }
    if (again || busy()) ask(); else last = 0;
  }
  /** 다음 장을 부른다. 부른 장이 1초가 지나도 오지 않으면(기기가 화면을 재웠다 깨울 때) 다시 부른다 */
  return { wake() { if (inside) { again = true; return; } if (id && clock() - asked < LOST) return; drop(id); last = 0; ask(); } };
}
