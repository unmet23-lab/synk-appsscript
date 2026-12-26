/* 모형 위에 적는 아는 이름. 경복궁이나 서울역처럼 누구나 아는 자리가 있어야 하루가 서울 어디쯤인지 한눈에 들어온다.
   장소 이름표와 길을 가리지 않는 것만 적는다 */
import { S, city, wall, tall, wide, panel, calm, zoom } from '../stage.mjs';
import { PLACE } from '../core/places.mjs';

/* 모형에 검게 선 것. 이름과 경도, 위도, 그리고 가운데에서 남쪽 끝까지, 옆 끝까지, 키를 킬로미터로 적는다. 이름은 그 아래에 놓고 다른 이름은 그 위에 얹지 않는다.
   이름이 빈 것은 자리만 비운다. 차례로 성수의 공장, 연남의 집, 서촌의 집, 명동성당, 여의도의 두 빌딩, 봉은사다 */
const MARKS = [
  ['경복궁', 126.9770, 37.5788, .56, .51, .7], ['남산타워', 126.9882, 37.5512, .14, .12, 1.28], ['DDP', 127.0095, 37.5665, .24, .38, .15],
  ['리움미술관', 126.9990, 37.5384, .24, .21, .3], ['국립중앙박물관', 126.9804, 37.5239, .14, .48, .17], ['63빌딩', 126.9403, 37.5198, .2, .2, .78],
  ['국회의사당', 126.9150, 37.5318, .28, .34, .32], ['코엑스', 127.0590, 37.5110, .2, .36, .74], ['롯데월드타워', 127.1025, 37.5126, .22, .19, 1.86],
  ['월드컵경기장', 126.8970, 37.5682, .24, .26, .16], ['서울숲', 127.0395, 37.5434, .2, .55, .56],
  ['', 127.0578, 37.5425, .2, .34, .3], ['', 126.9222, 37.5610, .28, .36, .3], ['', 126.9690, 37.5790, .24, .2, .2],
  ['', 126.9873, 37.5633, .22, .08, .41], ['', 126.9291, 37.5262, .12, .2, .92], ['', 127.0579, 37.5157, .08, .12, .12],
];
/* 갈래마다의 이름과 경도, 위도. 앞에 적은 것부터 자리를 얻는다 */
const NAMES = {
  /* 강은 길어서 자리가 여럿이다. 그 가운데 화면 한가운데에 가까운 하나에만 적는다 */
  water: [
    ['한강', 126.8800, 37.5583], ['한강', 126.9160, 37.5389], ['한강', 126.9440, 37.5273], ['한강', 126.9760, 37.5107],
    ['한강', 127.0000, 37.5173], ['한강', 127.0200, 37.5350], ['한강', 127.0680, 37.5245], ['한강', 127.1000, 37.5303],
  ],
  stop: [
    ['서울역', 126.9707, 37.5547], ['시청', 126.9779, 37.5663], ['종로3가역', 126.9917, 37.5716], ['혜화역', 127.0018, 37.5822],
    ['동대문역', 127.0100, 37.5714], ['홍대입구역', 126.9244, 37.5572], ['합정역', 126.9139, 37.5495], ['공덕역', 126.9517, 37.5443],
    ['이태원역', 126.9944, 37.5345], ['용산역', 126.9648, 37.5299], ['왕십리역', 127.0374, 37.5613], ['성수역', 127.0560, 37.5446],
    ['건대입구역', 127.0699, 37.5404], ['압구정역', 127.0286, 37.5270], ['고속터미널역', 127.0049, 37.5049], ['강남역', 127.0276, 37.4979],
    ['잠실역', 127.1001, 37.5133], ['여의도역', 126.9243, 37.5216],
  ],
  hill: [['북악산', 126.9737, 37.5930], ['인왕산', 126.9583, 37.5850], ['올림픽공원', 127.1216, 37.5204]],
};
const LIST = [
  ...MARKS.filter(([name]) => name).map(([name, lon, lat, south]) => ({ name, lon, lat, south, kind: 'mark' })),
  ...Object.entries(NAMES).flatMap(([kind, list]) => list.map(([name, lon, lat]) => ({ name, lon, lat, south: 0, kind }))),
];
/* 하루에 든 곳과 이만큼(킬로미터) 가까우면 같은 자리로 본다 */
const SAME = .16;
const hit = (a, b, gap) => a[0] < b[2] + gap && a[2] > b[0] - gap && a[1] < b[3] + gap && a[3] > b[1] - gap;
const holds = (r, pts) => pts.some(([x, y]) => x > r[0] - 7 && x < r[2] + 7 && y > r[1] - 5 && y < r[3] + 5);

/* 이름 하나를 그려 둔 작은 그림. 그림마다 글자를 새로 그리면 느린 휴대폰에서 카메라가 끊긴다 */
const inks = new Map();
function ink(name, white, font) {
  const key = `${name}|${white}`;
  if (inks.has(key)) return inks.get(key);
  const c = document.createElement('canvas'), g = c.getContext('2d'), d = city.d;
  g.font = font;
  const w = Math.ceil(g.measureText(name).width) + 8, h = 24;
  c.width = w * d;
  c.height = h * d;
  g.scale(d, d);
  Object.assign(g, { font, textAlign: 'center', textBaseline: 'middle', lineJoin: 'round', lineWidth: 3 });
  g.strokeStyle = white ? 'rgba(24,24,26,.6)' : 'rgba(255,255,255,.8)';
  g.strokeText(name, w / 2, h / 2);
  g.fillStyle = white ? '#fff' : '#0a0a0a';
  g.fillText(name, w / 2, h / 2);
  const made = { c, w, h };
  inks.set(key, made);
  return made;
}

export const known = {
  list: [],
  /* 카메라가 설 자리가 정해지면 적을 이름을 고른다. taken은 장소 이름표가 선 네모들 */
  arrange(taken) {
    const { ctx } = city, cam = city.camTo || city.cam, at = city.atTo, size = wide() ? 14 : 13, line = size + 4, kept = [];
    const put = p => city.put(...p, cam, at), was = new Map(this.list.map(k => [k.name, k.f]));
    /* 아래는 지금 칸이 솟는 만큼과 그 위에 서는 시각표의 몫까지 비운다 */
    const box = [panel() + 14, tall() ? 96 : 20, city.w - wall.right - 14, city.h - wall.foot.to - wall.tall.to * 1.1 - (wide() ? 30 : 26) * zoom()];
    const road = (S.road?.legs || []).flatMap((l, i) => l ? S.road.line(i, 0, 1).map(put) : []), dots = S.pts.map(put);
    this.font = `600 ${size}px 'SYNK Sans', sans-serif`;
    ctx.font = this.font;
    inks.clear();
    const off = ({ lon, lat }) => { const [x, y] = put(city.at3(lon, lat)); return Math.hypot(x - (box[0] + box[2]) / 2, y - (box[1] + box[3]) / 2); };
    const water = LIST.filter(k => k.kind === 'water').sort((a, b) => off(a) - off(b));
    const stops = S.stops.map(s => PLACE[s.id].name), full = wide() ? 9 : 5;
    const solid = MARKS.map(([name, lon, lat, south, side, high]) => {
      const [x, y, z] = city.at3(lon, lat), at = [-side, side].flatMap(w => [put([x + w, y - south, z]), put([x + w, y + south, z + high])]);
      const [xs, ys] = [at.map(p => p[0]), at.map(p => p[1])];
      return { name, r: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    });
    for (const k of [...LIST.filter(k => k.kind === 'mark'), ...water, ...LIST.filter(k => k.kind === 'stop' || k.kind === 'hill')]) {
      if (kept.length === full) break;
      const { name, south } = k, mid = city.at3(k.lon, k.lat), p = [mid[0], mid[1] - south, mid[2]], [x, y] = put(p);
      const half = ctx.measureText(name).width / 2, down = south ? line / 2 + 2 : 0;
      const r = [x - half, y + down - line / 2, x + half, y + down + line / 2];
      const out = r[0] < box[0] || r[1] < box[1] || r[2] > box[2] || r[3] > box[3];
      /* 하루에 든 곳은 이름표가 이미 서 있다 */
      const told = kept.some(o => o.name === name) || stops.some(s => s.includes(name)) || S.pts.some(q => Math.hypot(mid[0] - q[0], mid[1] - q[1]) < SAME);
      if (out || told || solid.some(o => o.name !== name && hit(r, o.r, 2))) continue;
      if (taken.some(q => hit(r, q, 8)) || kept.some(o => hit(r, o.r, 18)) || holds(r, road) || holds(r, dots)) continue;
      kept.push({ name, p, r, down, kind: k.kind, f: calm() ? 1 : was.get(name) ?? 0 });
    }
    this.list = kept;
  },
  clear() { this.list = []; },
  /* 길이 다 놓인 뒤에 스며든다. 아직 스며드는 중이면 참 */
  move(dt) {
    if (S.draw < 1) return false;
    let more = false;
    for (const k of this.list) if (k.f < 1) { k.f = Math.min(1, k.f + dt / .5); more = true; }
    return more;
  },
  draw(ctx, night) {
    if (!this.list.length) return;
    const { d } = city, dot = v => Math.round(v * d) / d;
    for (const { name, p, down, kind, f } of this.list) {
      const [x, y] = city.put(...p), white = night || kind === 'water', { c, w, h } = ink(name, white, this.font);
      ctx.globalAlpha = f * (white ? .88 : .78);
      ctx.drawImage(c, dot(x - w / 2), dot(y + down - h / 2), w, h);
    }
    ctx.globalAlpha = 1;
  },
};
