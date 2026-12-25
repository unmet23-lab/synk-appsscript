/* 용수철 하나. 가던 길에 갈 곳이 바뀌어도 튀지 않고 이어서 움직인다 */
export const spring = (x = 0, k = 11) => ({ x, v: 0, to: x, k });

/* 한 걸음 움직인다. 아직 움직이는 중이면 참 */
export function tick(s, dt) {
  if (s.x === s.to && !s.v) return false;
  const d = s.x - s.to, c = s.v + s.k * d, e = Math.exp(-s.k * dt);
  s.x = s.to + (d + c * dt) * e;
  s.v = (s.v - s.k * c * dt) * e;
  if (Math.abs(s.x - s.to) < 4e-4 && Math.abs(s.v) < 4e-3) { s.x = s.to; s.v = 0; }
  return true;
}

export const snap = s => { const moved = s.x !== s.to; s.x = s.to; s.v = 0; return moved; };
export const clamp = (a, b, v) => Math.max(a, Math.min(b, v));
export const mix = (a, b, f) => a + (b - a) * f;
/* 천천히 떠나 천천히 닿는다 */
export const soft = p => p < .5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
/* 처음과 끝만 부드럽고 가운데는 고르게 흐른다 */
export function even(p) {
  const e = .08, v = 1 / (1 - e);
  return p < e ? v * p * p / (2 * e) : p > 1 - e ? 1 - v * (1 - p) ** 2 / (2 * e) : v * (p - e / 2);
}
