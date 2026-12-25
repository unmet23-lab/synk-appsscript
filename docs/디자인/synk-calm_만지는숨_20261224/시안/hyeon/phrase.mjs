// 한 숨에 뜯는 가락. 들숨은 낮은 줄에서 올라가고 날숨은 높은 줄에서 내려온다. 숨이 갈리는 순간은 늘 맨 위의 한 음이다.
// 사람이 뜯는 것처럼 고르는 줄과 때와 세기가 숨마다 조금씩 다르고, 마지막 음은 왼손으로 줄을 눌러 떤다(농현).
const HOME = new Set([0, 1, 3, 5, 8, 10]);
export function phrase(rising, n, top = 11, rand = Math.random) {
  const low = rising ? (rand() < .7 ? 0 : 1) : rand() < .72 ? 0 : 1; const pick = Array.from({ length: n }, (_, j) => { const p = low + (top - low) * j / (n - 1); return j && j < n - 1 ? Math.round(p + (n < 9 ? (rand() - .5) * 1.1 : 0)) : Math.round(p); }).filter((k, j, a) => !j || k > a[j - 1]);
  const run = rising ? pick.slice(0, -1) : pick.slice(1).reverse(); const m = pick.length - 1; return run.map((k, j) => { const w = j / m, last = j === run.length - 1; const vel = (rising ? .80 + .30 * w : j === 0 ? 1.12 : 1.0 - .40 * w) * (.76 + .40 * rand()) * (HOME.has(k) ? 1.14 : .92); return { k, at: Math.max(0, w + (j ? (rand() - .5) * .36 / m : 0)), vel, sway: !rising && last ? 38 : n < 9 && rand() < .16 ? 24 : 0, slide: !rising && !last && rand() < (n < 9 ? .06 : 0) }; });
}
export const topOf = (n, rand = Math.random) => (n > 9 ? 11 : [11, 11, 10, 9][Math.floor(rand() * 4)]);
