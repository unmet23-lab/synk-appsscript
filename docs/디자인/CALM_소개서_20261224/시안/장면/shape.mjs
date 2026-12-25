// 젤리 덩이의 생김새. 블렌더에서 굽는 몸과 화면에서 말랑하게 휘는 몸이 같은 식을 쓴다.
// 길이는 모두 단위로 적는다. 1단위의 길이(px)는 화면 크기마다 stage.mjs의 place()가 정한다. 옆에서 20도 내려다보고, 원근은 없다.
// blender/bake_jelly.py가 아래 표식 사이의 표를 그대로 읽으므로 숫자는 여기에서만 고친다.
//   span = 숨 하나의 길이, left와 right = 그 앞뒤로 남는 어깨, amp = 숨이 다 찼을 때 솟는 높이, run = 세션에서 구운 1초의 길이
//   ball과 seat = 시작 구슬의 반지름과 자리, soft = 윤곽을 둥글리는 폭(초)
//   belly = 가장 통통한 허리가 놓이는 높이(가장 높을 때, 키에 대한 비율)와 그 아래가 바닥으로 말려 드는 정도
export const SHAPE = /*표*/{
  "elevation": 20, "depth": 2.6, "round": 2.7, "belly": [0.36, 0.22, 1.5], "base": 1.6, "cap": 1.4, "capRound": 2.2,
  "span": 5.5, "left": 1.85, "right": 0.95, "amp": 2.4, "run": 0.88, "soft": 0.38, "ball": 0.92, "seat": -0.72, "pixels": 1536,
  "frame": { "bottom": -0.5, "top": 4.1, "side": 0.9, "floorTop": -0.1, "floorBottom": -2.1, "rows": 448, "gap": 8, "floorRows": 56 },
  "slope": { "from": 1.2, "to": 5.8, "low": 0.03, "rise": 0.78, "skirt": 0.12, "end": 7.5, "soft": 0.4 },
  "bar": { "length": 8, "height": 1.0, "depth": 1.8, "cap": 1.0, "capRound": 2.4, "side": 0.6, "pixels": 640 },
  "cycles": { "sigh": [[2, 0, 0.74], [1, 0.74, 1], [6, 1, 0]], "even": [[5, 0, 1], [5, 1, 0]], "focus": [[5, 0, 1], [7, 1, 0]], "sleep": [[4, 0, 1], [7, 1, 0]] },
  "scenes": { "reset": "sigh", "focus": "focus", "recover": "even", "sleep": "sleep" }
}/*끝*/;

const E = (SHAPE.elevation * Math.PI) / 180;
export const COS_E = Math.cos(E);
export const SIN_E = Math.sin(E);
const P = SHAPE.round;
const Q = P / (P - 1);
const [WAIST, HIP, CURL] = SHAPE.belly;
const FOOT = (1 - (1 / CURL) ** P) ** (1 / P); // 바닥에 닿는 앞선의 자리
const LIFT = 0.004; // 구울 때 바닥에서 띄운 만큼

/** 옆에서 본 윤곽. h = 그 자리의 높이, k = 끝에서 오므라든 정도(1이면 온몸), depth = 앞뒤 두께.
 * out.top과 out.bottom은 바닥에 닿은 선에서 위로 잰 길이(단위)다 */
export function outline(h, k, depth, out) {
  const tall = Math.max(0, h * k);
  const belly = Math.min(WAIST, HIP * tall);
  const a = (depth / 2) * Math.max(0, k) * SIN_E;
  out.top = (belly + LIFT) * COS_E + (a ** Q + ((tall - belly) * COS_E) ** Q) ** (1 / Q);
  out.bottom = LIFT * COS_E - a * FOOT;
  return out;
}

/** 끝에서 안쪽으로 d만큼 들어온 자리의 오므라든 정도 */
export function taper(d, cap = SHAPE.cap, round = SHAPE.capRound) {
  if (d >= cap) return 1;
  const s = 1 - Math.max(0, d) / cap;
  return Math.max(0, 1 - s ** round) ** (1 / round);
}

/** 한 덩이의 너비(단위). 숨이 길든 짧든 같다 */
export const WIDTH = SHAPE.left + SHAPE.span + SHAPE.right;
/** 한 덩이에서 1초의 길이(단위) */
export const secondOf = (cycle) => SHAPE.span / cycle;

/** 끝 화면 덩이의 높이. from에서 to까지 천천히 오르고 그 뒤로 오른쪽 어깨까지 내려온다. 꼭대기가 모나지 않게 앞뒤로 soft만큼 둥글린다 */
function climb(x) {
  const { from, to, low, rise, skirt, end } = SHAPE.slope;
  const c = Math.min(1, Math.max(0, x < to ? (x - from) / (to - from) : (end - x) / (end - to)));
  const floor = x < to ? low : skirt;
  return floor + (low + rise - floor) * c * c * (3 - 2 * c);
}
const STEPS = 332;
const SLOPE = Float32Array.from({ length: STEPS + 1 }, (_, i) => {
  let sum = 0;
  let all = 0;
  for (let k = -8; k <= 8; k += 1) { const w = Math.exp(-0.5 * (k / 3) ** 2); sum += w * climb((i / STEPS) * WIDTH + (k / 3) * SHAPE.slope.soft); all += w; }
  return sum / all;
});
/** 둥글린 뒤에 가장 높은 자리(단위). 다섯째 눈금이 여기다 */
export const SUMMIT = (SLOPE.indexOf(Math.max(...SLOPE)) / STEPS) * WIDTH;
export function slopeValue(x) {
  const t = Math.min(1, Math.max(0, x / WIDTH)) * STEPS;
  const i = Math.min(STEPS - 1, Math.floor(t));
  return SLOPE[i] + (SLOPE[i + 1] - SLOPE[i]) * (t - i);
}

const { frame } = SHAPE;
export const SHEET_ROWS = frame.rows + frame.gap + frame.floorRows;
/** 그림 속의 세로 자리(0..1). up = 바닥에 닿은 선에서 위로 잰 길이 */
export const rowOf = (up) => (((frame.top - up) / (frame.top - frame.bottom)) * frame.rows) / SHEET_ROWS;
/** 바닥에 고인 빛이 담긴 띠의 위와 아래(0..1) */
export const FLOOR_ROWS = [(frame.rows + frame.gap + 0.5) / SHEET_ROWS, (SHEET_ROWS - 0.5) / SHEET_ROWS];
