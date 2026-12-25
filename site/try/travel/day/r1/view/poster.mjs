/* 하루를 한 장의 사진으로. 위에는 모형과 길, 가운데는 시간만큼 넓은 사진 칸, 아래에는 하루의 이름 */
import { city, make, letters } from '../stage.mjs';
import { Road } from './road.mjs';
import { clamp } from './spring.mjs';
import { picture } from './pictures.mjs';
import { pictureIn } from './album.mjs';
import { PLACE } from '../core/places.mjs';
import * as W from '../core/words.mjs';

const w = 1080, h = 1920, SANS = '"Inter Tight", "SYNK Sans", sans-serif';
/* 글자마다 사이를 좁힌다. 폭을 잴 때도 같은 값이 든다 */
const type = (g, weight, size, space = -.05) => { g.font = `${weight} ${size}px ${SANS}`; g.letterSpacing = `${size * space}px`; };

/* 들르는 차례를 적은 검은 점. 가까운 곳끼리는 겹치지 않게 조금씩 밀어 둔다 */
const DOT = 21;
function spread(pts, W0, H0) {
  const out = pts.map(p => [...p]);
  for (let n = 0; n < 60; n += 1) {
    for (let i = 0; i < out.length; i += 1) for (let j = i + 1; j < out.length; j += 1) {
      const dx = out[j][0] - out[i][0], dy = out[j][1] - out[i][1], far = Math.hypot(dx, dy), push = (DOT * 2 + 4 - far) / 2;
      if (push <= 0) continue;
      const [ux, uy] = far > .5 ? [dx / far, dy / far] : [Math.cos(i + j), Math.sin(i + j)];
      out[i] = [out[i][0] - ux * push, out[i][1] - uy * push];
      out[j] = [out[j][0] + ux * push, out[j][1] + uy * push];
    }
  }
  return out.map(([x, y]) => [clamp(DOT + 6, W0 - DOT - 6, x), clamp(DOT + 6, H0 - DOT - 6, y)]);
}
/* 그날 오후의 해로 비춘 모형에 길을 놓는다. 저녁에 나서는 하루면 한가운데 시각의 밤 모형이 된다 */
async function model(g, stops, y, W0, H0) {
  const road = new Road(city, stops), [a, z] = [stops[0].arrive, stops.at(-1).leave];
  const minute = a > 930 ? (a + z) / 2 : Math.min(z, 930), night = city.dusk(minute) > .5;
  const { canvas, put } = await city.still({ w: W0, h: H0, pts: road.extent, pad: [84, 96, 72, 96], max: 190, minute });
  g.save();
  g.translate(0, y);
  g.drawImage(canvas, 0, 0);
  for (let i = 1; i < stops.length; i += 1) road.draw(g, put, i, 0, 1, 4.5, night);
  const real = road.pts.map(p => put(...p)), [ink, paper] = night ? ['#fff', '#0a0a0a'] : ['#0a0a0a', '#fff'];
  g.textAlign = 'center';
  type(g, 700, 25, 0);
  spread(real, W0, H0).forEach(([x, z], i) => {
    g.strokeStyle = ink;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(...real[i]);
    g.lineTo(x, z);
    g.stroke();
    g.fillStyle = ink;
    g.beginPath();
    g.arc(x, z, DOT, 0, 7);
    g.fill();
    g.fillStyle = paper;
    g.fillText(String(i + 1), x, z + 9);
  });
  g.restore();
}
export async function poster(t, stops, title = W.title(t, stops)) {
  const c = make('canvas'), g = c.getContext('2d'), top = 176, mid = 760, low = 1390;
  c.width = w;
  c.height = h;
  await letters();
  const pics = stops.map(s => picture(pictureIn(stops, s.id)));
  await Promise.race([Promise.all(pics.map(p => p.done)), new Promise(ok => { setTimeout(ok, 4000); })]);
  g.fillStyle = '#0a0a0a';
  g.fillRect(0, 0, w, h);
  await model(g, stops, top, w, mid - top);

  /* 사진 칸. 이름은 세로로 */
  const sum = stops.reduce((n, s) => n + s.stay, 0), H = low - mid;
  let x = 0;
  stops.forEach((s, i) => {
    const v = (.42 / stops.length + .58 * s.stay / sum) * w, p = pics[i], name = [...PLACE[s.id].name.replace(/\s/g, '')];
    if (p.ready) {
      const k = Math.max(H / p.h, v / p.w), sw = v / k, sh = H / k;
      g.drawImage(p.img, Math.max(0, Math.min(p.w - sw, p.w * p.fx - sw / 2)), Math.max(0, Math.min(p.h - sh, p.h * p.fy - sh / 2)), sw, sh, x, mid, v, H);
    }
    const shade = g.createLinearGradient(0, mid + H * .4, 0, low);
    shade.addColorStop(0, 'rgba(10,10,10,0)');
    shade.addColorStop(1, 'rgba(10,10,10,.68)');
    g.fillStyle = shade;
    g.fillRect(x, mid, v, H);
    const head = g.createLinearGradient(0, mid, 0, mid + 140);
    head.addColorStop(0, 'rgba(10,10,10,.5)');
    head.addColorStop(1, 'rgba(10,10,10,0)');
    g.fillStyle = head;
    g.fillRect(x, mid, v, 140);
    g.fillStyle = '#fff';
    const size = Math.min(38, (H - 160) / name.length / 1.12), at = x + Math.min(v / 2, 52);
    g.textAlign = 'center';
    type(g, 700, size, 0);
    name.forEach((ch, n) => g.fillText(ch, at, low - 34 - (name.length - 1 - n) * size * 1.12));
    type(g, 700, 27, -.02);
    g.fillText(String(i + 1), x + v / 2, mid + 46);
    type(g, 400, 25, -.02);
    g.fillText(W.clock(s.arrive), x + v / 2, mid + 82);
    if (i) g.fillRect(x - 1, mid, 2, H);
    x += v;
  });

  g.textAlign = 'left';
  type(g, 500, 34, -.03);
  g.fillText(W.dayFull(t.date), 56, 108);
  g.textAlign = 'right';
  g.fillText(`${W.clock(stops[0].arrive)}부터 ${W.clock(stops.at(-1).leave)}까지`, w - 56, 108);
  g.textAlign = 'left';
  /* 긴 이름은 한 줄에 들 때까지 글자를 줄인다 */
  const fit = (weight, text, y) => {
    let size = 92;
    do {
      type(g, weight, size);
      size -= 2;
    } while (g.measureText(text).width > w - 112 && size > 40);
    g.fillText(text, 56, y);
  };
  fit(700, title[0], low + 142);
  fit(300, title[1], low + 250);
  type(g, 400, 34, -.03);
  g.fillStyle = 'rgba(255,255,255,.72)';
  g.fillText(`${W.count(stops.length)} 곳, ${W.legs(stops).replace(/입니다\.$/, '')}`, 56, low + 330);
  const logo = new Image();
  logo.src = new URL('../../img/synk-master-white.svg', import.meta.url).href;
  try { await logo.decode(); g.drawImage(logo, 56, h - 108, 44 * logo.naturalWidth / logo.naturalHeight, 44); } catch { /* 로고를 못 불러도 사진은 만든다 */ }
  type(g, 400, 30, -.02);
  g.textAlign = 'right';
  g.fillText('synk.im 서울 하루', w - 56, h - 74);
  return new Promise((ok, no) => { c.toBlob(b => b ? ok(b) : no(Error('사진을 만들지 못했습니다')), 'image/jpeg', .92); });
}
