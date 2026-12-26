// 서린 창에 처음부터 적혀 있는 한마디. 서체가 아니라 손끝이 지나간 길로 적어 두어, 손님이 적는 글씨와 똑같은 자국이 된다.
/** 동그라미 하나. 가운데, 가로와 세로 반지름, 시작하는 자리와 도는 바퀴 */
const ring = (cx, cy, rx, ry, from = -0.2, turns = 1.06) => Array.from({ length: 15 }, (_, i) => {
  const a = from - i / 14 * turns * Math.PI * 2;
  const k = 1 + 0.035 * Math.sin(a * 2 + 1.1);
  return [cx + Math.sin(a) * rx * k, cy - Math.cos(a) * ry * k];
});
// 글자 하나는 가로세로 100의 칸이고, 같은 점을 두 번 적으면 그 자리가 꺾인다
export const GLYPH = {
  적: [[[10, 20], [30, 16], [50, 13], [50, 13], [42, 29], [27, 45], [6, 59]], [[36, 38], [44, 47], [57, 56]], [[58, 33], [67, 32], [77, 30]], [[80, 0], [81, 30], [79, 62]], [[26, 76], [50, 73], [76, 70], [76, 70], [76, 86], [70, 108]]],
  으: [ring(51, 31, 25, 22), [[2, 80], [34, 78], [66, 75], [100, 74]]],
  면: [[[10, 16], [11, 34], [13, 55], [13, 55], [30, 54], [48, 52]], [[10, 16], [29, 13], [47, 11], [47, 11], [49, 30], [48, 53]], [[53, 23], [64, 22], [76, 20]], [[53, 42], [64, 41], [76, 39]], [[80, -2], [81, 32], [80, 66]], [[23, 74], [23, 88], [25, 102], [25, 102], [54, 102], [88, 97]]],
  걷: [[[8, 18], [28, 14], [48, 11], [48, 11], [45, 28], [32, 46], [9, 60]], [[56, 34], [66, 33], [77, 31]], [[80, 0], [81, 30], [80, 60]], [[27, 72], [52, 70], [80, 68]], [[26, 73], [25, 87], [27, 102], [27, 102], [54, 102], [88, 97]]],
  혀: [[[22, 5], [32, 5], [43, 3]], [[4, 26], [30, 23], [57, 20]], ring(31, 58, 18, 18.5), [[62, 38], [71, 37], [82, 35]], [[62, 60], [71, 59], [82, 57]], [[84, -2], [86, 48], [84, 106]]],
  요: [ring(51, 25, 23, 21), [[37, 58], [37, 70], [35, 83]], [[66, 57], [66, 69], [65, 82]], [[1, 88], [34, 86], [66, 83], [101, 82]]],
};
/** 네 점을 지나는 부드러운 곡선에서 가운데 두 점 사이의 자리 */
const between = (a, b, c, d, t) => [0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t));
const same = (p, q) => p[0] === q[0] && p[1] === q[1];

/** 줄들을 손끝이 지나간 토막(x0, y0, x1, y1, r0, r1이 되풀이된다)으로 바꾼다. x와 y는 첫 글자 칸의 왼쪽 위, size는 칸의 크기, r은 손끝의 반지름, lead는 줄 사이 */
export function trace(lines, { x, y, size, r, lead = 1.4, tilt = -0.035 }) {
  const out = [];
  let seed = 7;
  const shake = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  lines.forEach((line, row) => [...line].forEach((ch, col) => {
    const [ox, oy] = [x + col * size * 1.08 + shake() * size * 0.03, y + row * size * lead + shake() * size * 0.05];
    const turn = tilt + shake() * 0.03;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const place = ([u, v]) => {
      const [a, b] = [(u - 50) / 100 * size, (v - 50) / 100 * size];
      return [ox + size / 2 + a * c - b * s, oy + size / 2 + a * s + b * c];
    };
    for (const points of GLYPH[ch] ?? []) {
      const way = [];
      for (let i = 0; i < points.length - 1; i += 1) {
        const [a, b] = [points[i], points[i + 1]];
        if (same(a, b)) continue;
        const [before, after] = [points[i - 1], points[i + 2]];
        for (let k = 0; k < 9; k += 1) way.push(between(before && !same(before, a) ? before : a, a, b, after && !same(after, b) ? after : b, k / 9));
      }
      way.push(points.at(-1));
      const thick = (i) => r * (1.04 - 0.2 * i / way.length);
      for (let i = 1; i < way.length; i += 1) out.push(...place(way[i - 1]), ...place(way[i]), thick(i - 1), thick(i));
    }
  }));
  return out;
}

/** 획 끝에 모인 물이 한 줄기 흘러내린 자국. x와 y에서 아래로 long만큼, 끝에 물이 조금 맺힌다 */
export function drip(x, y, long, r, seed = 1) {
  const out = [];
  const n = Math.max(4, Math.round(long / 5));
  const thick = (u) => r * (1.15 - 0.55 * Math.min(1, u * 2.2) + 0.75 * Math.max(0, u - 0.86) / 0.14);
  let [px, py] = [x, y];
  for (let i = 1; i <= n; i += 1) {
    const t = i / n;
    const [qx, qy] = [x + Math.sin(t * 5.1 + seed) * 1.1 * t + Math.sin(t * 13 + seed * 2.3) * 0.35, y + long * t];
    out.push(px, py, qx, qy, thick((i - 1) / n), thick(t));
    [px, py] = [qx, qy];
  }
  return out;
}
