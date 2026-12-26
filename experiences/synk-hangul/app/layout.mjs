// 화면 배치: 폭과 높이를 받아 골목과 자수틀과 빨랫줄의 자리를 정한다. 단위 u는 골목의 길이다(몽글의 키가 0.6u쯤).
import { clamp } from './motion.mjs';

export const STAGE = 0.22;                    // 만든 것이 나타나는 자리(가로)
const PLATE = { portrait: [-1.12, 1.12, -2.32, 2.16], wide: [-3.08, 3.08, -2.32, 2.16] };
/** 아주 넓은 화면은 가운데만 쓴다 */
export const fit = (W, H) => [Math.min(W, Math.round(H * 1.9)), H];

export function layout(W, H, rows = 1) {
  const side = W / H > 1.12;                                                   // 넓으면 글자가 양옆, 아니면 아래
  if (side) {
    const k = Math.max(H / 3.45, W / 6.12), w = W / k, h = H / k, top = 1.97 - (3.45 - h) * 0.55, left = clamp(STAGE - w / 2, -3.08, 3.08 - w), floor = top - h;      // 옆으로 길수록 위아래가 모자라, 하늘을 조금 덜 보여 준다
    const D = clamp(-floor - 0.055 - 0.385, h * 0.28, h * 0.31), hoop = { x: STAGE, y: floor + D / 2 + 0.055, D },      // 무대에 선 것들의 발치와 틀의 나사 사이에 자막 두 줄이 놓일 띠를 남긴다
      L = Math.max(left + 0.16, STAGE - 2.62), R = Math.min(left + w - 0.16, STAGE + 2.62), y = hoop.y + 0.27;
    const fl = STAGE - D * 0.36, fr = STAGE + D * 0.36, near = D * 0.14 + 0.30, x0 = Math.min(L - 0.5, left - 0.1), left1 = (dy) => ({ from: [x0, y + 0.10 + dy], to: [fl, y + 0.02 + dy] }), long = fl - x0, spanL = [(L + 0.24 - x0) / long, 1 - near / long], spanR = [near / (R + 0.5 - fr), 1 - 0.74 / (R + 0.5 - fr)], right = { from: [fr, y + 0.02], to: [R + 0.5, y + 0.10] }, two = rows > 1;
    return { side, plate: 'wide', box: PLATE.wide, k, left, top, w, h, hoop, scale: two ? 0.62 : 0.74, words: -0.115,
      ropes: two ? [left1(0.08), right, left1(-0.28)] : [left1(0), right], span: two ? [spanL, spanR, spanL] : [spanL, spanR], lift: 0.05 };
  }
  const k = Math.max(H / 4.44, Math.min(W / 1.95, W < 560 ? H / 3.3 : Math.max(H / 4.2, Math.min(200, H / 3.3)))), w = W / k, h = H / k, tall = w <= 2.22, box = PLATE[tall ? 'portrait' : 'wide'], left = clamp(-w / 2, box[0], box[1] - w);
  const line = clamp((h - 2.9) * 0.24 + 0.17, 0.235, 0.30), low = line * 2 + clamp((h - 3.4) * 0.16 + 0.06, 0.06, 0.20), gap = 0.35;       // 아래 두 줄이 차지하는 높이
  const top = clamp(h - gap - 1.16 - low - 0.10, Math.max(1.30, h - 2.30), 2.02), floor = top - h, room = -floor - gap - low - 0.09, D = clamp(room, 0.84, 1.22);
  const y0 = -gap - D / 2 - Math.max(0, (room - D) / 2), y1 = floor + low, s = line < 0.27 ? 0.50 : rows > 1 ? 0.515 : 0.565,      // 두 줄로 여섯 자씩 걸 때는 글자 사이가 붙지 않게 조금 줄인다
     L = left - 0.16, R = left + w + 0.16, line1 = (y) => ({ from: [L, y + 0.02], to: [R, y + 0.05] }), e = (0.16 + 0.23 * D * s + 0.045) / (R - L), edge = [e, 1 - e];
  return { side, plate: tall ? 'portrait' : 'wide', box, k, left, top, w, h, hoop: { x: tall ? STAGE * 0.62 : STAGE, y: y0, D }, scale: s, words: -0.075,
    ropes: rows > 1 ? [line1(y1), line1(y1 - line)] : [line1(y1 - line * 0.42)], span: [edge, edge], lift: 0.19 };
}
/** 화면의 점 → 골목의 자리 */
export const toWorld = (v, x, y) => [v.left + x / v.k, v.top - y / v.k];
export const toScreen = (v, x, y) => [(x - v.left) * v.k, (v.top - y) * v.k];
/** 자막이 앉을 자리와 한글의 크기(화소). 작은 화면은 글자를 더 줄일 수 없으니, 뜻이 틀의 나사에 닿는 만큼 올려 앉힌다 */
export const wordSeat = (v, H, table = false) => {
  const ko = v.side ? Math.max(H < 560 ? 13 : 22, Math.round(v.k * 0.092)) : clamp(Math.round(v.k * 0.1), 18, 34), [x, y] = toScreen(v, v.side ? STAGE : v.left + v.w / 2, v.words - (table ? (v.side ? 0.02 : 0.11) : 0)), tall = 4 + 1.18 * (ko + Math.max(12, ko * 0.6)), screw = toScreen(v, 0, v.hoop.y + v.hoop.D * 0.548)[1];
  return { ko, x, y: v.side && !table ? Math.min(y, screw - tall) : y, tall, screw };
};
/** at의 자리로 k(0~1)만큼 다가간 눈. 그 자리를 화면 가운데로 데려오되, 바탕 그림의 끝에서 멎는다 */
export const closer = (v, at, k) => {
  if (at.z === 1) return v; const [x0, x1, y0, y1] = v.box, W = v.w / at.z, H = v.h / at.z, w = v.w + (W - v.w) * k, to = (a, b) => a + (b - a) * k;
  return { ...v, k: v.k * v.w / w, w, h: v.h * w / v.w, left: to(v.left, clamp(at.x - W / 2, x0, x1 - W)), top: to(v.top, clamp(at.y + H * 0.42, y0 + H, y1)) };
};
/** 그리는 판에 넘기는 네 값 */
export const glView = (v) => [2 / v.w, 2 / v.h, -1 - 2 * v.left / v.w, -1 - 2 * (v.top - v.h) / v.h];
/** 바탕 그림에서 오려 쓸 자리 */
export const crop = (v) => { const [x0, x1, y0, y1] = v.box; return [(v.left - x0) / (x1 - x0), (v.top - v.h - y0) / (y1 - y0), v.w / (x1 - x0), v.h / (y1 - y0)]; };
