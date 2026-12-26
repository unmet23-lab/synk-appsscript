// 처음 숨과 마지막 숨을 같은 시간 축에 언덕으로 겹쳐 그린다. 넓을수록 길게 쉰 숨이다.
import { ease } from './math.mjs';

const POINTS = 36;

/** b는 { inn, out }(초). 폭 w, 높이 h인 자리에 scale픽셀을 1초로 그린다 */
export function hill(b, { h, scale, top = 1, x = 1 }) {
  const floor = h - 1.5;
  let d = `M${x} ${floor}`;
  for (const [from, length, up] of [[0, b.inn, true], [b.inn, b.out, false]]) {
    for (let i = 1; i <= POINTS; i += 1) {
      const v = ease(i / POINTS);
      d += `L${(x + (from + length * i / POINTS) * scale).toFixed(1)} ${(floor - (up ? v : 1 - v) * (h - 4) * top).toFixed(1)}`;
    }
  }
  return d;
}

/** chart 안의 svg에 두 언덕을 그리고 이름을 언덕 끝에 붙인다 */
export function drawHills(chart, a, z) {
  const svg = chart.querySelector('svg');
  const [first] = chart.querySelectorAll('span');
  const w = svg.clientWidth || 320;
  const h = svg.clientHeight || 96;
  const [x, y] = [a.inn + a.out, z.inn + z.out];
  const scale = (w - 2) / Math.max(x, y);
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.innerHTML = `<path class="a" pathLength="1" d="${hill(a, { h, scale, top: 0.62 })}"/><path class="z" pathLength="1" d="${hill(z, { h, scale })}"/>`;
  first.style.left = `${(x * scale).toFixed(0)}px`;
  first.hidden = y - x < 1.6; // 길이가 비슷하면 두 이름이 겹친다
}
