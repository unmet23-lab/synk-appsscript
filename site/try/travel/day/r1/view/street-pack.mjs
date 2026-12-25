/* 골목 지도의 자와 묶는 법. 만드는 스크립트와 화면이 함께 쓴다.
   원자료의 좌표가 소수 다섯 자리라 십만분의 일 도를 한 눈금으로 삼으면 더 잃는 것이 없다.
   서울에서 한 눈금은 동서 0.88m, 남북 1.11m이다. 서북쪽 모서리가 0이고 동쪽과 남쪽으로 커진다 */
export const WEST = 126.84, NORTH = 37.665, MX = .882, MY = 1.1098;
/* 조각 하나의 크기. 눈금으로 1200과 900, 미터로는 1058과 999이다 */
export const COL = 1200, ROW = 900;
/* 멀리 볼 때 쓰는 한 장은 네 눈금을 하나로 센다 */
export const FAR = 4;

export const meters = (lon, lat) => [(lon - WEST) * 1e5 * MX, (NORTH - lat) * 1e5 * MY];
export const lonlat = (x, y) => [WEST + x / MX / 1e5, NORTH - y / MY / 1e5];
/* 만든 지도의 동쪽 끝과 남쪽 끝(m) */
export const [EAST, SOUTH] = meters(127.165, 37.455);

/* 숫자 목록을 글로 바꾼다. 작은 차이는 한 글자로 끝나고 큰 수만 두세 글자가 된다.
   JSON에서 피해야 하는 따옴표와 역슬래시는 쓰지 않는다 */
const BASE = 45, FIRST = 35, SKIP = 56;
const char = n => String.fromCharCode(FIRST + n + (n > SKIP));

export function pack(numbers) {
  let text = '';
  for (const v of numbers) {
    let n = v < 0 ? -2 * v - 1 : 2 * v;
    while (n >= BASE) { text += char(BASE + n % BASE); n = Math.floor(n / BASE); }
    text += char(n);
  }
  return text;
}

export function unpack(text) {
  const out = [];
  let sum = 0, unit = 1;
  for (let i = 0; i < text.length; i += 1) {
    let n = text.charCodeAt(i) - FIRST;
    if (n > SKIP) n -= 1;
    if (n >= BASE) { sum += (n - BASE) * unit; unit *= BASE; continue; }
    sum += n * unit;
    out.push(sum % 2 ? -(sum + 1) / 2 : sum / 2);
    sum = 0; unit = 1;
  }
  return out;
}

/* 모양 여럿을 [점의 수, 첫 점까지의 차이, 다음 점까지의 차이 …]로 이어 적는다.
   집의 절반은 마주 보는 변이 나란한 네모라, 그런 모양은 점의 수를 1로 적고 넷째 점을 뺀다 */
const square = p => p.length === 4 && [0, 1].every(o => p[0][o] + p[2][o] === p[1][o] + p[3][o]);
export function packShapes(shapes) {
  const out = [];
  let ox = 0, oy = 0;
  for (const points of shapes) {
    let [x, y] = points[0];
    const plain = square(points), last = plain ? 3 : points.length;
    out.push(plain ? 1 : last, x - ox, y - oy);
    ox = x; oy = y;
    for (let i = 1; i < last; i += 1) {
      out.push(points[i][0] - x, points[i][1] - y);
      [x, y] = points[i];
    }
  }
  return pack(out);
}

/* 모양마다 부르며 점을 [x, y, x, y …]로 넘긴다. 화면이 그대로 선을 그을 수 있게 새 배열을 만들지 않는다 */
export function eachShape(text, visit) {
  const list = unpack(text);
  let i = 0, ox = 0, oy = 0;
  while (i < list.length) {
    const plain = list[i] === 1, n = plain ? 4 : list[i], last = plain ? 3 : n, points = new Array(n * 2);
    let x = ox += list[i + 1], y = oy += list[i + 2];
    points[0] = x; points[1] = y; i += 3;
    for (let k = 1; k < last; k += 1, i += 2) {
      points[k * 2] = x += list[i];
      points[k * 2 + 1] = y += list[i + 1];
    }
    if (plain) { points[6] = ox + x - points[2]; points[7] = oy + y - points[3]; }
    visit(points);
  }
}
