// 무대의 자리. 굽는 스크립트(build/bake_stage.py)와 화면이 같은 숫자를 쓴다.
// 바닥은 z=0, 치는 선은 y=0, 길은 y가 커지는 쪽으로 L까지 뻗고 그 끝에 종이가 걸려 있다. 줄 하나의 너비가 1이다(네 줄일 때).
// 자는 「참고 화면」의 점이다. 세로는 390, 가로는 1440일 때의 CSS 점과 같다.
const rad = Math.PI / 180;
export const ROAD = 4, GAP = .52, SQUARE = 1.15 /* 너비가 높이의 이만큼이 안 되면 세로 무대다. beat.css도 같은 비율에서 갈린다 */;
export const CAMS = {
  tall: { h: 10, near: 36, pitch: 26.1, f: 1537, hit: 268, far: 10.14, paper: [5.9, 7.2], frame: [-300, 300, -470, 440], size: [1080, 1638] },
  wide: { h: 9.2, near: 33, pitch: 25.47, f: 2345, hit: 310, far: 6.26, paper: [11.6, 5.2], frame: [-930, 930, -460, 450], size: [1860, 910] },
};
for (const c of Object.values(CAMS)) { c.back = c.h / Math.tan(c.near * rad); c.sin = Math.sin(c.pitch * rad); c.cos = Math.cos(c.pitch * rad); }

/** 무대의 한 점이 참고 화면 어디에 오는지. [가로, 세로, 한 단위가 몇 점인지] */
export function project(c, x, y, z = 0) {
  const dy = y + c.back, dz = z - c.h, depth = dy * c.cos - dz * c.sin, up = dy * c.sin + dz * c.cos, k = c.f / depth;
  return [x * k, -up * k, k];
}
/** 참고 화면의 한 점에서 본 바닥 자리 */
export function floorAt(c, u, v) {
  const a = v / c.f, dy = c.cos - a * c.sin, dz = -c.sin - a * c.cos, t = -c.h / dz; return [u / c.f * t, dy * t - c.back];
}
/** 화면 크기에 맞는 카메라와 배율. 치는 선은 늘 같은 높이에 온다. 가로 화면은 그림이 너비를 채우게 하되, 아주 낮으면(폰을 눕힌 브라우저) 종이가 화면 위로 다 나가 버리니 조금 줄이고 양옆을 어둠으로 둔다.
 *  반으로 나눠 쓰는 컴퓨터 창과 세워 쥔 태블릿은 정사각형에 가깝다. 가로 그림을 높이에 맞추면 노랫말의 양끝이 잘리니, 거기까지는 세로 무대를 가운데 세우고, 그보다 조금 넓은 창은 종이의 너비(1260)에 맞춰 줄인 뒤 남는 아래를 어둠으로 둔다 */
export function fit(w, h) {
  const tall = w / h < SQUARE, c = tall ? CAMS.tall : CAMS.wide;
  const s = tall ? Math.min(w / 390, h / 760) : Math.max(Math.min(h / 900, w / 1260), Math.min(w / 1860, h / 820));
  const line = tall ? .818 * h : Math.min(h / 2, -c.frame[2] * s) + c.hit * s * Math.min(1, h / (900 * s));
  return { tall, c, s, w, h, cx: w / 2, cy: line - c.hit * s };
}
