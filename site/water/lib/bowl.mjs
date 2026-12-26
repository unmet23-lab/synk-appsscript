// 그릇의 꼴. 두 손에 드는 넓고 얕은 수반이다. 짧은 쪽 물가는 화면 바로 밖에 있어서, 기울이면 안 보이던 바닥이 화면 안으로 들어온다.
// 길이의 단위는 화면의 짧은 변이다(휴대폰은 너비, 눕힌 화면은 높이). 가만히 있는 물낯의 높이가 0이고 바닥은 음수다.
// water-gl.mjs의 셰이더도 같은 식으로 바닥을 그린다(BED). 한쪽을 고치면 다른 쪽도 고친다.
export const DEPTH = 0.105;   // 가장 깊은 데의 물 깊이
export const FULL = 2.45;     // 물가의 꼴. 2면 타원, 클수록 네모에 가깝다. 손으로 빚은 그릇이라 그 사이다
export const EVEN = 0.0062;   // 손으로 빚어 고르지 않은 정도

/** 화면의 크기를 그릇으로 바꾼다. sx, sy는 가만히 있을 때 물가까지의 거리, dx, dy는 셈할 넓이의 반이다 */
export function size(w, h) {
  const short = Math.min(w, h), hx = w / short / 2, hy = h / short / 2;
  const tall = hy >= hx;
  const near = 0.5 + 0.125, far = Math.max(0.5, Math.max(hx, hy) - (tall ? 0.105 : 0.035)), up = tall ? 0.062 : 0;   // 큰 그릇의 한가운데를 들여다보는 셈이라 물가는 위아래의 둥근 끝만 보인다
  return { hx, hy, up, sx: tall ? near : far, sy: tall ? far : near, dx: tall ? near + 0.07 : hx + 0.05, dy: tall ? hy + 0.09 : near + 0.07 };
}

export function bed(x, y, s) {
  const r = Math.pow(Math.pow(Math.abs(x / s.sx), FULL) + Math.pow(Math.abs((y - s.up) / s.sy), FULL), 2 / FULL);   // 아래쪽 벽을 조금 더 보여 손에 든 그릇으로 읽히게 한다
  const hand = Math.sin(5.1 * x + 2.3 * y + 0.6) * Math.sin(3.7 * y - 1.9 * x + 1.4) + 0.5 * Math.sin(8.3 * y + 3.1 * x + 2.2);
  return DEPTH * (r - 1) + EVEN * hand;
}

export const BED = `
float bed(vec2 p) {
  vec2 a = abs((p - vec2(0.0, uShore.z)) / uShore.xy);
  float r = pow(pow(a.x, ${FULL}) + pow(a.y, ${FULL}), ${(2 / FULL).toFixed(6)});
  float hand = sin(5.1 * p.x + 2.3 * p.y + 0.6) * sin(3.7 * p.y - 1.9 * p.x + 1.4) + 0.5 * sin(8.3 * p.y + 3.1 * p.x + 2.2);
  return ${DEPTH} * (r - 1.0) + ${EVEN} * hand;
}`;
