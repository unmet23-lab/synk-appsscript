// 방이 함께 쓰는 셈
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (x) => { const v = clamp(x); return v * v * (3 - 2 * v); };
/** 한 걸음(dt초) 동안 목표로 다가갈 몫. tau초면 3분의 2쯤 간다 */
export const near = (dt, tau) => 1 - Math.exp(-dt / tau);
export const ease = (u) => 0.5 - 0.5 * Math.cos(Math.PI * u);
