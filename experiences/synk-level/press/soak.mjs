// 색이 스미는 셈. 어디부터 물드는지, 얼마나 물드는지, 먹만 묻은 색과 제 색이 무엇인지만 셈하고 화면은 모른다. 그리는 일은 plate.mjs가 한다
const COLS = 132;                                                       // 결을 셈하는 칸의 수
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
/** 하루의 칸 all 가운데 done을 마쳤을 때 색이 밴 몫. 마지막 칸 앞까지는 밑자락만 물들고 마지막 칸에서 다 찬다 */
export const litOf = (done, all) => (done >= all ? 1 : .38 * done / all);

/** 자리마다 색이 닿는 차례(0 먼저, 1 나중). dir는 색이 들어오는 쪽이다: [0, 1]이면 아래에서 */
export function orderOf(w, hgt, [dx, dy], seed = 1) {
  const cols = COLS, rows = Math.max(20, Math.round(cols * hgt / w)), out = new Float32Array(cols * rows), long = Math.hypot(dx * w, dy * hgt), rough = Math.min(1, 235 / long); // 큰 사진에서도 번지는 앞이 얼룩지지 않고 한 줄로 온다
  const hash = (x, y, n) => { const s = Math.sin(x * 127.1 + y * 311.7 + n * 74.7 + seed * 19.3) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y, n) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return mix(mix(hash(i, j, n), hash(i + 1, j, n), u), mix(hash(i, j + 1, n), hash(i + 1, j + 1, n), u), v); };
  let lo = 9, hi = -9; for (let j = 0; j < rows; j += 1) for (let i = 0; i < cols; i += 1) { const x = i / (cols - 1), y = j / (rows - 1), px = x * w / 46, py = y * hgt / 46, v = 1 - (x * dx * w + y * dy * hgt) / long * (long / (dx * w + dy * hgt)) + rough * .20 * (noise(px * .42, py * .42, 1) - .5) + rough * .09 * (noise(px * 1.3, py * 1.3, 2) - .5) + rough * .05 * (noise(px * 4.1, py * 4.1, 3) - .5); out[j * cols + i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (let i = 0; i < out.length; i += 1) out[i] = (out[i] - lo) / (hi - lo); return { cols, rows, at: out };
}
/** 사진 한 점의 두 색: 먹만 묻은 색과 제 색. 제 색은 벽의 누런 기운을 덜어 흰 종이에 맞춘다 */
export function tonesOf(r, g, b) {
  const v = .2126 * r + .7152 * g + .0722 * b, mono = clamp(((v / 255 - .5) * 1.12 + .5) * 1.08) * 255, pale = clamp((v - 120) / 100), cool = [1 - .035 * pale, 1 - .004 * pale, 1 + .075 * pale];
  const own = [r * cool[0], g * cool[1], b * cool[2]].map((c) => { const lively = v + (c - v) * (1.10 - .22 * pale); return clamp(((lively / 255 - .5) * 1.06 + .5) * 1.06) * 255; }); return [mono, own];
}
