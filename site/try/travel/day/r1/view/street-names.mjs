/* 길과 물, 공원의 이름. 완만한 길은 길을 따라 눕혀 적고, 가파른 길은 글자를 세운 채 아래로 적는다 */
import { clamp } from './spring.mjs';
import { apart, sift } from './street-tags.mjs';

/* 글자 크기와 세워 적을 때 글자 하나의 자리, 글자의 반 높이 */
export const SIZE = 13;
const STEP = 14.5, HALF = 7;
/* 이름의 갈래. 큰길 0, 골목 1, 물 2, 녹지 3 */
const ALLEY = 1, WATER = 2;
/* 이름을 적을 자리는 이만큼(m) 곧게 뻗은 데로 골라 두었다(build/street.mjs). 이 안에서는 길을 따라 옮겨 적어도 된다 */
export const STRAIGHT = [110, 60];

/* 배율 k에서 적을 만한 이름인가. 우리 길이 지나는 골목(on)은 더 멀리서부터, 물과 녹지는 이름이 그 안에 들어갈 때만 적는다 */
function worth({ rank, v }, k, wide, on) {
  if (rank < WATER) return k > (rank < ALLEY ? .05 : on ? .36 : .7);
  return v * k > 10 && v * k * 1.3 > wide * .5;
}
/* 글자가 놓일 자리들. 이 점들로 겹침을 본다 */
function dots(x, y, turn, long) {
  const n = Math.max(2, Math.ceil(long / 11)), gap = (long - 10) / (n - 1), from = (10 - long) / 2;
  return Array.from({ length: n }, (_, i) => [x + Math.cos(turn) * (from + i * gap), y + Math.sin(turn) * (from + i * gap)]);
}

/* pool에서 화면에 적을 이름을 고른다. was는 지금 적혀 있는 것들이고, 되도록 그대로 둔다.
   우리 길이 지나는 길의 이름이 가장 쓸모 있으므로 먼저 놓고, 우리 길에 가리지 않게 길 곁으로 비켜 적는다 */
export function choose(pool, eye, field, measure, was) {
  const { W, H } = eye, { x, y, k } = eye.view, list = [], old = new Set(was.map(n => n.id));
  for (const n of pool) {
    if (Math.abs(n.x - x) * k > W / 2 || Math.abs(n.y - y) * k > H / 2) continue;
    const wide = measure(n.text), road = n.rank < WATER, p = eye.screen([n.x, n.y]), on = road && apart(field.lines, p) < field.pad + HALF;
    if (!worth(n, k, wide, on)) continue;
    const turn = road ? n.v * Math.PI / 180 : 0, steep = road && Math.abs(n.v) > 55, long = steep ? n.text.length * STEP : wide;
    const side = field.pad + HALF + 4;
    const slide = road ? (STRAIGHT[n.rank] * k - long) / 2 : 0;
    const spots = (on ? [side, -side] : [0]).flatMap(d => (slide > 8 ? [0, slide, -slide] : [0]).map(e => {
      const shift = [Math.cos(turn) * e - Math.sin(turn) * d, Math.sin(turn) * e + Math.cos(turn) * d];
      return { shift, dots: dots(p[0] + shift[0], p[1] + shift[1], turn, long) };
    }));
    const id = `${n.rank}${n.text}${Math.round(n.x)}`;
    const score = n.rank * 1000 - (on ? 5000 : 0) - (old.has(id) ? 200 : 0) + Math.hypot(p[0] - W / 2, p[1] - H / 2) * .3;
    list.push({ id, text: n.text, rank: n.rank, at: [n.x, n.y], turn, steep, spots, r: HALF, again: road ? 340 : 620, score });
  }
  return sift(list.sort((a, b) => a.score - b.score), field).slice(0, clamp(4, 24, Math.round(W * H / 21000)));
}

/* 글자에 길의 색을 두르면 집 위에 놓여도 읽힌다 */
export function write(g, names, eye, tone) {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 4;
  for (const { text, rank, at, turn, steep, shift } of names) {
    const [x, y] = eye.screen(at), put = (s, dx, dy, a) => {
      g.save();
      g.translate(x + shift[0] + dx, y + shift[1] + dy);
      g.rotate(a);
      if (rank < WATER) { g.strokeStyle = tone.road; g.strokeText(s, 0, 1); }
      g.fillStyle = rank === WATER ? tone.wave : tone.name;
      g.fillText(s, 0, 1);
      g.restore();
    };
    if (!steep) { put(text, 0, 0, turn); continue; }
    const down = turn > 0 ? 1 : -1;
    [...text].forEach((c, i, all) => {
      const d = (i - (all.length - 1) / 2) * STEP * down;
      put(c, Math.cos(turn) * d, Math.sin(turn) * d, turn - down * Math.PI / 2);
    });
  }
}
