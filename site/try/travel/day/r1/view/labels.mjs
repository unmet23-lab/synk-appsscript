/* 모형 위의 이름표. 동네를 고를 때의 동네 이름과, 다 짠 하루에 꽂는 장소 이름 */
import { S, city, wall, tags, make, app, calm, sound, panel, wide, tall, zoom, free } from '../stage.mjs';
import { LAMP } from './city.mjs';
import { mix, clamp } from './spring.mjs';
import { known } from './known.mjs';
import { AREA } from '../core/engine.mjs';
import { PLACE } from '../core/places.mjs';
import { SHORT, clock } from '../core/words.mjs';

/* ---------- 동네 ---------- */
/* 불 자리에서 조금 비켜 선 만큼. 가로, 세로, 이름의 어느 쪽을 맞출지 */
const OFF = {
  jongno: [6, -34, 0], seochon: [-6, -22, 1], euljiro: [14, 2, 0], seongsu: [0, -36, .5], hongdae: [0, -36, .5],
  hannam: [0, 30, .5], gangnam: [0, 30, .5], jamsil: [0, 32, .5], yeouido: [0, 34, .5],
};
/* 아주 넓은 화면에는 동네를 길게 적는다. 읽어 주는 이름도 적힌 그대로다 */
export const townName = a => (city.w >= 1600 ? AREA : SHORT)[a];
export const towns = {
  list: [],
  show(tap, over) {
    if (this.list.length) return;
    this.list = Object.keys(LAMP).map(a => {
      const b = make('button', 'town', townName(a));
      b.dataset.area = a;
      b.onclick = () => tap(a);
      b.onpointerenter = e => { if (e.pointerType === 'mouse') over(a); };
      b.onpointerleave = () => over(null);
      setTimeout(() => b.classList.add('show'), calm() ? 0 : 420);
      return b;
    });
    tags.append(...this.list);
  },
  clear() { for (const b of this.list) b.remove(); this.list = []; },
  /* 고르는 중이면 크게, 다른 것을 묻는 동안에는 밝은 동네의 이름만 작게 남긴다 */
  shine(level, pick, on) {
    for (const b of this.list) {
      const a = b.dataset.area;
      b.classList.toggle('small', !pick);
      b.classList.toggle('dim', !pick && level[a] < .5);
      b.inert = !pick;
      b.setAttribute('aria-pressed', pick && !!on[a]);
    }
  },
  place(c) {
    if (!this.list.length) return;
    const f = clamp(.76, 1, c.cam.k / (tall() ? 20 : 34)), k = tall() ? .8 : f, h = 44 * f, edge = 8 * f, route = [];
    /* 다른 것을 묻는 동안 이름이 설 수 있는 네모. 머리글 아래, 사진 띠와 큰 글자 위 */
    const box = S.q === 'area' ? null : tall() ? [8, 48, city.w - 8, city.h - wall.foot.x - wall.tall.x - 4]
      : [8, 70, panel() - 8, wide() ? city.h - 372 : city.h];
    const pts = S.q !== 'area' && S.draft ? S.draft.to.map(p => c.put(...p)) : [];
    pts.forEach((p, i) => {
      const b = pts[i + 1] || p;
      for (let q = 0; q < 12; q += 1) route.push([mix(p[0], b[0], q / 12), mix(p[1], b[1], q / 12)]);
    });
    const set = this.list.map(x => {
      const a = x.dataset.area, [px, py] = c.put(...c.at3(...LAMP[a])), [dx, dy, at] = OFF[a];
      const w = (x.w ||= x.offsetWidth) * f, left = px + dx * k - w * at;
      let y = py + dy * k - h / 2;
      /* 길에 걸리면 걸린 데 위로 올라선다 */
      for (let n = 0; n < 4; n += 1) for (const [rx, ry] of route) if (rx > left && rx < left + w && ry > y + 3 && ry < y + h + 3) y = ry - h - 3;
      return { x, left, y, w };
    });
    /* 아주 작은 화면에서 이름끼리 포개지면 겹친 만큼 양옆으로 나눠 선다 */
    for (const a of set) for (const b of set) {
      const lap = a.left + a.w - b.left - 8 * f, near = clamp(0, 1, (20 * f - Math.abs(a.y - b.y)) / 6 / f);
      if (a === b || a.left > b.left || lap <= 0 || !near) continue;
      a.left -= lap * near / 2;
      b.left += lap * near / 2;
    }
    for (const { x, left, y, w } of set) {
      x.style.transform = `translate(${left}px, ${y}px) scale(${f})`;
      x.style.setProperty('--f', f.toFixed(2));
      x.classList.toggle('off', !!box && (left < box[0] || y + edge < box[1] || left + w > box[2] || y + h - edge > box[3]));
    }
  },
  size() { for (const b of this.list) b.w = 0; },
};

/* ---------- 장소 ---------- */
const locate = document.querySelector('#aids');
const hit = (r, a, b, c, e) => r[0] < c && r[2] > a && r[1] < e && r[3] > b;
export const signs = {
  list: [],
  build(stops, tap) {
    /* 길이 하나씩 놓이는 도중에 다시 지어도 이미 선 이름표는 그대로 서 있는다 */
    const up = new Set(this.list.filter(g => g.classList.contains('show')).map(g => g.key));
    this.clear();
    this.list = stops.map((s, i) => {
      const g = make('div', 'stop'), stem = make('i'), name = PLACE[s.id].name, b = make('button', '', name);
      /* 사진 띠에 같은 곳의 단추가 있다. 글쇠로는 한 번만 지나고, 화면 읽기에는 한 번만 들리게 한다 */
      b.tabIndex = -1;
      g.setAttribute('aria-hidden', 'true');
      b.onclick = () => { sound.wake(); free(() => tap(i)); };
      g.append(stem, b);
      Object.assign(g, { button: b, stem, key: s.key });
      g.classList.toggle('show', up.has(s.key));
      return g;
    });
    tags.append(...this.list);
    return this.list;
  },
  clear() { for (const g of this.list) g.remove(); this.list = []; known.clear(); },
  show() { for (const g of this.list) g.classList.add('show'); },
  /* 이름표가 서로 겹치지 않게 줄기 길이와 좌우를 고른다. 앞쪽부터 짧게 세운다 */
  arrange() {
    if (S.pts.length !== this.list.length) return;
    const c = city.camTo || city.cam, at = city.atTo, L = panel() + 12, R = city.w - 10, T = tall() ? 46 * zoom() : 18, done = [];
    const pts = S.pts.map((p, i) => ({ i, p: city.put(...p, c, at), g: this.list[i] }));
    /* 「내 자리」 단추가 선 데는 비워 둔다 */
    const own = locate.hidden ? null : [locate.offsetLeft, locate.offsetTop, locate.offsetLeft + locate.offsetWidth, locate.offsetTop + locate.offsetHeight];
    for (const o of [...pts].sort((a, b) => b.p[1] - a.p[1])) {
      const w = o.g.button.offsetWidth, h = o.g.button.offsetHeight, [x, y] = o.p;
      let best = null, cost = 1e9, alone = null, least = 1e9;
      for (const [k, stem] of [h + 12, h + 34, h + 58, h + 84, h + 112, h + 142, h + 174].entries()) for (const left of [false, true]) {
        const r = [left ? x - w : x, y - stem, left ? x : x + w, y - stem + h];
        let v = k * 1.1 + (left ? .3 : 0);
        if (r[0] < L || r[2] > R) v += 60;
        if (r[1] < T) v += 40;
        if (own && hit(r, ...own)) v += 30;
        const bare = v;
        for (const q of done) if (hit(r, q[0] - 6, q[1] - 4, q[2] + 6, q[3] + 4)) v += 30;
        for (const q of pts) if (q !== o && q.p[0] > r[0] - 3 && q.p[0] < r[2] + 3 && q.p[1] > r[1] && q.p[1] - 40 < r[3]) v += 1.6;
        if (v < cost) { cost = v; best = { r, stem, left }; }
        if (bare < least) { least = bare; alone = { r, stem, left }; }
      }
      /* 설 자리가 없는 이름표는 겹쳐 세우지 않고 점만 남긴다 */
      const lost = cost >= 30;
      if (lost) best = alone; else done.push(best.r);
      o.g.classList.toggle('lost', lost);
      /* 휴대폰에서 머리줄까지 올라간 이름표는 숨긴다. 아래 사진에 같은 이름이 있다 */
      o.g.classList.toggle('high', tall() && best.r[1] < T - 12 * zoom());
      o.g.classList.toggle('left', best.left);
      o.g.stem.style.height = `${best.stem}px`;
      o.g.button.style.cssText = `${best.left ? 'right' : 'left'}:0;bottom:${best.stem - h}px`;
      o.g.rect = best.r;
      o.g.at = o.p;
    }
    known.arrange(done);
    this.under();
  },
  /* 지금 있는 곳의 이름표를 가리는 것은 잠깐 물러난다 */
  under() {
    const { rect: n, at: d } = this.list[S.cur] || {};
    this.list.forEach((g, i) => {
      const r = g.rect, over = (a, b, c, e, gap) => hit(r, a - gap, b - gap, c + gap, e + gap);
      g.classList.toggle('under', !!n && !!r && i !== S.cur && (over(...n, 2) || over(...d, ...d, 11)));
    });
  },
  mark(now) {
    this.list.forEach((g, i) => { g.classList.toggle('now', i === now); g.style.zIndex = i === now ? 50 : ''; });
    this.under();
  },
  place(c) {
    this.list.forEach((g, i) => {
      if (!S.pts[i]) return;
      const [x, y] = c.put(...S.pts[i]);
      g.style.left = `${x}px`;
      g.style.top = `${y}px`;
    });
  },
};

/* ---------- 지금 시각의 사진과 지금 있는 자리를 한 줄로 잇는다 ---------- */
const wire = document.querySelector('#wire'), line = wire.firstElementChild, badge = document.querySelector('#clock');
export function link(on, x, y, a, b, m, left, right) {
  wire.classList.toggle('on', on);
  badge.classList.toggle('on', on);
  if (!on) return;
  line.setAttribute('x1', x);
  line.setAttribute('y1', y);
  line.setAttribute('x2', a);
  line.setAttribute('y2', b);
  const w = badge.w ||= badge.offsetWidth;
  badge.textContent = clock(m);
  badge.style.transform = `translate(${clamp(left, right - w, x - w / 2)}px, ${y}px)`;
}
export const resize = () => { badge.w = 0; towns.size(); };
/* 바탕이 밝으면 글자를 검게, 어두우면 희게. 둘 다 잘 읽히는 회색에서 바꾼다 */
let night = null, desk = '';
export function tint(paper) {
  const [r, g, b] = paper, gray = r * .2126 + g * .7152 + b * .0722, n = gray < (night ? 121 : 117), rgb = `rgb(${r}, ${g}, ${b})`;
  if (rgb === desk && n === night) return night;
  if (n !== night) { night = n; app.dataset.night = n; }
  desk = rgb;
  /* 글이 놓이는 바탕은 어중간한 회색에 머물지 않는다. 해 질 녘에도 옅은 글씨가 읽힌다 */
  const clear = night ? (30 - gray) * .57 : (241 - gray) * .65, root = document.documentElement.style;
  root.setProperty('--desk', rgb);
  root.setProperty('--page', `rgb(${paper.map(v => Math.round(Math.max(0, Math.min(255, v + clear)))).join(', ')})`);
  document.querySelector('meta[name=theme-color]').content = rgb;
  return night;
}
