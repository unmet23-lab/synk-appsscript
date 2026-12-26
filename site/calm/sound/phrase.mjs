// 한 숨에 뜯는 가락. 들숨은 낮은 줄에서 올라가고 날숨은 높은 줄에서 내려온다. 숨이 갈리는 순간은 늘 맨 위의 한 음이다.
// 사람이 뜯는 것처럼 고르는 줄과 때와 세기가 숨마다 조금씩 다르고, 마지막 음은 왼손으로 줄을 눌러 떤다(농현).
const HOME = new Set([0, 1, 3, 5, 8, 10]); // 가락이 기대는 줄

/** 뜯을 줄(k)과 자리(at은 숨이 차거나 빠진 만큼, 0~1)와 세기를 차례로 낸다 */
export function phrase(rising, n, top = 11, rand = Math.random) {
  const low = rand() < 0.7 ? 0 : 1;
  const few = n < 9;
  const pick = Array.from({ length: n }, (_, j) => {
    const p = low + (top - low) * j / (n - 1);
    return Math.round(j && j < n - 1 && few ? p + (rand() - 0.5) * 1.1 : p);
  }).filter((k, j, a) => !j || k > a[j - 1]);
  const run = rising ? pick.slice(0, -1) : pick.slice(1).reverse();
  const m = pick.length - 1;
  return run.map((k, j) => {
    const w = j / m;
    const last = j === run.length - 1;
    let level = 1 - 0.4 * w;
    if (rising) level = 0.8 + 0.3 * w;
    else if (j === 0) level = 1.12;
    let sway = few && rand() < 0.16 ? 24 : 0;
    if (!rising && last) sway = 38;
    return {
      k,
      at: Math.max(0, w + (j ? (rand() - 0.5) * 0.36 / m : 0)),
      level: level * (0.76 + 0.4 * rand()) * (HOME.has(k) ? 1.14 : 0.92),
      sway,
      slide: !rising && !last && few && rand() < 0.06,
    };
  });
}

/** 이번 숨에 오를 맨 위 줄. 음이 적을 때는 조금씩 바뀐다 */
export const topOf = (n, rand = Math.random) => (n > 9 ? 11 : [11, 11, 10, 9][Math.floor(rand() * 4)]);
