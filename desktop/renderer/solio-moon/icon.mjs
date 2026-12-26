/* 머리줄의 작은 달. 큰 달과 같은 결과 같은 달 모양을 한 번만 그려 둔다. 셰이더를 하나 더 켜지 않으려고 점마다 셈한다 */
import { moonlight } from './globe.mjs';
const TILT = .30;
export function paintMoon(canvas, date, { dpr = 2 } = {}) {
  const n = Math.round(34 * Math.min(3, Math.max(1, dpr))), g = canvas.getContext?.('2d'); if (!g) return false;
  canvas.width = canvas.height = n; const img = g.createImageData(n, n), L = moonlight(date), R = n / 2 - 1, c = Math.cos(TILT), s = Math.sin(TILT), l = Math.hypot(...L);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x + .5 - n / 2) / R, v = -(y + .5 - n / 2) / R, r = Math.hypot(u, v), edge = Math.min(1, Math.max(0, (1 - r) * R + .5)); if (!edge) continue;
    const z = Math.sqrt(Math.max(0, 1 - r * r)), axis = Math.asin(Math.max(-1, Math.min(1, u * s + v * c))), groove = Math.cos(axis * 26) * .5 + .5, lit = Math.max(0, (u * L[0] + v * L[1] + z * L[2]) / l);
    /* 그믐에도 달이 있는 줄 알게 어두운 쪽을 아주 까맣게 두지 않는다 */
    const k = Math.min(1, .15 + .06 * (1 - z) + Math.pow(lit, .7) * .95) * (1 - .3 * groove * z), i = (y * n + x) * 4;
    img.data[i] = 250 * k; img.data[i + 1] = 244 * k; img.data[i + 2] = 232 * k; img.data[i + 3] = 255 * edge;
  }
  g.putImageData(img, 0, 0); return true;
}
