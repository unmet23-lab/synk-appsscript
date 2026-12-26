/* 다 짠 하루의 길을 놓는 골목 지도. 바탕은 일꾼이 찍어 보낸 그림을 옮겨 보이고(street-plate.mjs),
   길과 이름만 움직일 때마다 새로 그린다(street-ink.mjs). 이름표는 진짜 단추라 자판과 화면 읽기로도 누른다.
   땅의 자리는 모두 미터다(street-pack.mjs). box는 자리(position)와 크기가 잡히는 상자이고, 아직 화면에 붙지 않았어도 된다 */
import { COL, EAST, MX, MY, ROW, eachShape, meters } from './street-pack.mjs';
import { along, climb, measure, route, walked } from './street-route.mjs';
import { apart, away, clear, place, spare } from './street-tags.mjs';
import { choose } from './street-names.mjs';
import { draw, nameFont, pad, plaqueFont } from './street-ink.mjs';
import { Eye, LEAST } from './street-eye.mjs';
import { hands } from './street-hands.mjs';
import { Plates } from './street-plate.mjs';
import { clamp, snap, spring, tick } from './spring.mjs';

/* 겉(street.css)의 색 가운데 캔버스가 쓰는 것 */
const TONE = ['far', 'ground', 'park', 'wood', 'hill', 'water', 'road', 'house', 'edge', 'case', 'ink', 'dim', 'name', 'wave'];
/* 하루 전체와 첫 곳, 길 하나를 볼 때 가장 가까이 다가가는 배율 */
const WHOLE = 1.4, FIRST = 1.1, NEAR = 2.2;
/* 이만큼(미터) 떨어져 계셔도 가는 곳과 내 자리를 한 화면에 담는다 */
const FAR = 6000;
/* 길 하나를 볼 때, 자리의 벌점이 이보다 크면 다른 곳의 이름표는 감춘다. 줄기가 길거나 길을 가리는 자리다 */
const POOR = 90;
/* 시각을 빼면 이름표들의 벌점이 이만큼 넘게 줄 때 뺀다 */
const LEAN = 400;
/* 같은 노선 이름을 다시 적기까지의 거리 */
const TWIN = 170;
/* 손끝이 점에서 이만큼 안에 닿으면 그곳을 누른 것이다. 지름이 44픽셀이 된다 */
const FINGER = 22;
/* 역과 정류장의 이름을 점 곁에 적어 볼 자리. [왼쪽이나 오른쪽, 위아래 픽셀] */
const BESIDE = [[1, 0], [-1, 0], [0, -17], [0, 18], [1, -13], [-1, -13], [1, 14], [-1, 14], [1, -24], [-1, -24], [1, 25], [-1, 25]];
const PLUS = 'M12 5v14M5 12h14', MINUS = 'M5 12h14';
const make = (tag, cls, text = '') => {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  if (tag === 'button') n.type = 'button';
  return n;
};
/* 줄에서 화면에 1.5픽셀도 표가 나지 않는 점을 뺀다. 겹침을 셈할 때 쓴다 */
function sparse(pts) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const a = out.at(-1), p = pts[i];
    if (Math.hypot(p[0] - a[0], p[1] - a[1]) > 60 || apart([[a, pts[i + 1]]], p) > 1.5) out.push(p);
  }
  return [...out, pts.at(-1)];
}

export class Street {
  constructor(box, { calm = false, dark = false, base }) {
    const root = this.root = make('div', 'street'), eye = this.eye = new Eye(calm);
    Object.assign(this, { calm, onpick: null, stops: [], at: [], legs: [], tags: [], names: [], plaques: [], aim: -1, next: -1, grown: 1 });
    /* 조각마다 온 이름과 계단, 멀리 볼 때 쓰는 이름, 이름마다 재어 둔 너비 */
    Object.assign(this, { known: new Map(), steps: [], afar: [], wide: new Map() });
    /* 길 이름의 짙기와, 이름을 고를 때의 배율 */
    Object.assign(this, { lit: spring(0, 12), scale: 0 });
    this.off = new AbortController();
    root.classList.toggle('dark', dark);
    root.classList.toggle('calm', calm);
    Object.assign(root, { tabIndex: 0, role: 'group', ariaLabel: '하루의 길 지도' });
    root.setAttribute('aria-keyshortcuts', '+ - 0 ArrowUp ArrowDown ArrowLeft ArrowRight');

    const print = make('div', 'print'), sheet = this.sheet = make('canvas', 'route');
    this.pen = sheet.getContext('2d');
    this.signs = make('div', 'tags');
    this.haze = make('i', 'haze');
    this.dot = make('i', 'dot');
    this.whole = make('button', 'whole', '하루 전체');
    this.haze.hidden = this.dot.hidden = this.whole.hidden = true;
    for (const el of [print, sheet, this.haze, this.dot]) el.ariaHidden = 'true';
    const credit = make('a', 'credit', '지도 자료 © OpenStreetMap 기여자');
    Object.assign(credit, { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' });
    root.append(print, sheet, this.haze, this.signs, this.dot, this.whole, this.#buttons(), credit);
    box.append(root);
    /* 다 그려 둔 길 하나에서 하루 전체로 돌아가면 부른 쪽의 차례도 함께 풀린다 */
    this.whole.onclick = () => { this.focus(-1); this.onpick?.(-1); };

    const { signal } = this.off, stir = () => this.#stir();
    this.plates = new Plates(print, { base, calm, stir, hear: m => this.#hear(m) });
    hands(root, eye, { hold: () => this.#hold(), whole: () => this.whole.onclick(), pick: (p, tag) => this.#pick(p, tag), stir, signal });
    this.watch = new ResizeObserver(() => this.#size());
    this.watch.observe(root);
    /* 글꼴이 늦게 오면 이름의 너비가 달라진다 */
    document.fonts?.addEventListener('loadingdone', () => { this.wide.clear(); this.#measure(); stir(); }, { signal });
  }
  #buttons() {
    const zoom = make('div', 'zoom');
    for (const [cls, name, by, path] of [['more', '확대', 1.7, PLUS], ['less', '축소', 1 / 1.7, MINUS]]) {
      const b = make('button', cls);
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
      b.ariaLabel = name;
      b.onclick = () => { this.#hold(); this.eye.zoom(by); this.#stir(); };
      zoom.append(b);
    }
    return zoom;
  }

  /* ---------- 부르는 쪽의 약속 ---------- */
  /* 멀리 보는 한 장이 오면 풀린다. 자료가 없거나 늦어도 길과 이름은 보여야 하므로 오래 기다리지 않고, 실패로 끝나지도 않는다 */
  open() {
    const ready = new Promise(ok => { this.ready = ok; }), late = new Promise(ok => { setTimeout(ok, 900, false); });
    this.plates.open();
    return Promise.race([ready, late]);
  }
  set(stops, legs = []) {
    const key = JSON.stringify([stops.map(s => [s.id, s.lon, s.lat]), legs.map(l => l?.legs?.map(x => [x.kind, x.line, x.path]))]), same = key === this.key;
    this.stops = stops;
    if (same) return void this.#label();
    const first = !this.at.length;
    this.key = key;
    this.at = stops.map(s => meters(s.lon, s.lat));
    this.legs = route(stops, legs);
    this.#climbs();
    /* 길이 어느 만큼 그려졌을 때 이 곳에 닿는가 */
    const long = this.legs.map(l => l.reduce((n, p) => n + p.line.len, 0));
    this.length = long.reduce((n, v) => n + v, 0) || 1;
    this.reach = long.map((_, i) => long.slice(0, i + 1).reduce((n, v) => n + v, 0) / this.length);
    this.signs.replaceChildren();
    this.tags = stops.map((_, i) => this.#tag(i));
    this.#label();
    this.aim = this.next = -1;
    this.grown = this.calm || stops.length < 2 ? 1 : 0;
    this.pace = 1 / (1.1 + Math.min(1.2, stops.length * .16));
    /* 바탕이 아직이면 잠깐 기다렸다가 그린다. 바탕이 먼저 놓이면 그때 바로 시작한다 */
    this.begin = performance.now() + (this.plates.shown ? 0 : 700);
    /* 처음 놓는 하루는 어디서 날아오지 않고 제자리에서 시작한다 */
    if (first) {
      this.held = false;
      if (this.eye.W) this.eye.look(this.#frame(-1));
    } else if (!this.held) this.focus(-1);
    this.#want();
    this.#mark();
  }
  focus(i) {
    this.aim = this.stops[i] ? i : -1;
    this.held = false;
    this.eye.rest();
    this.#mark();
    if (!this.eye.W || !this.stops.length) return;
    const to = this.#frame(this.aim);
    if (this.plates.shown) this.eye.go(to); else this.eye.look(to);
  }
  ride(i, f = 0) {
    this.rider = i === null || !this.stops[i] ? null : i ? walked(this.legs[i], clamp(0, 1, f)) : this.at[0];
    this.#stand();
    const next = this.rider ? i : -1;
    if (next === this.next) return;
    this.next = next;
    this.#mark();
  }
  here(spot, m = 0) {
    const first = !this.me;
    this.me = spot && { at: meters(...spot), m };
    this.#stand();
    /* 자리를 처음 찾으면 그 자리까지 담는다. 손님이 지도를 움직이셨으면 그대로 둔다 */
    if (spot && first && !this.held && this.aim >= 0) this.focus(this.aim);
  }
  light(dark) {
    this.root.classList.toggle('dark', dark);
    this.#tones();
    this.#stir();
  }
  close() {
    this.shut = true;
    this.off.abort();
    this.watch.disconnect();
    this.plates.close();
    cancelAnimationFrame(this.raf);
    clearTimeout(this.pause);
    this.root.remove();
  }

  /* ---------- 자료 ---------- */
  #hear(m) {
    if ('open' in m) {
      if (m.open) {
        this.afar = m.name.map(([rank, text, x, y, v]) => ({ rank, text, x: x * MX, y: y * MY, v }));
        this.#want();
      }
      this.ready?.(m.open);
    }
    if (!m.tile) return;
    const [c, r] = m.tile.split('-').map(Number), spot = (x, y) => [(c * COL + x) * MX, (r * ROW + y) * MY];
    this.known.set(m.tile, m.name.map(([rank, text, nx, ny, v]) => { const [x, y] = spot(nx, ny); return { rank, text, x, y, v }; }));
    if (!m.step) return;
    eachShape(m.step, a => { this.steps.push(measure(Array.from({ length: a.length / 2 }, (_, i) => spot(a[i * 2], a[i * 2 + 1])))); });
    this.#climbs();
  }
  #climbs() { for (const p of this.legs.flat()) if (p.kind === 'walk' && !p.rough) p.stairs = climb(p.line, this.steps); }
  /* 하루의 길마다 다가가 볼 자리의 조각을 미리 부르고, 하루 전체는 밑에 깔아 둔다 */
  #want() {
    const { eye } = this, { W, H } = eye;
    if (!W || !this.stops.length) return;
    const day = this.#frame(-1);
    /* 서울이 화면 너비를 채우는 데까지만 물러난다. 하루가 그보다 넓으면 하루가 다 보이는 데까지다 */
    eye.least = Math.max(LEAST, Math.min(W / EAST, day.k));
    this.plates.under(day, eye);
    const near = this.stops.map((_, i) => this.#frame(i)).filter(v => v.k > .16);
    this.plates.want(near.map(v => [v.x - W * .52 / v.k, v.y - H * .52 / v.k, v.x + W * .52 / v.k, v.y + H * .52 / v.k]));
  }

  /* ---------- 자리 ---------- */
  #size() {
    const r = this.root.getBoundingClientRect(), D = this.D = Math.max(1, devicePixelRatio || 1);
    const W = Math.round(r.width * D) / D, H = Math.round(r.height * D) / D;
    if (!W || !H) return;
    const { eye, sheet } = this, first = !eye.W;
    /* 겉의 색과 글꼴은 화면에 붙은 뒤에야 읽힌다 */
    if (first) this.#tones();
    Object.assign(eye, { W, H });
    this.small = W < 560;
    this.root.classList.toggle('small', this.small);
    sheet.width = Math.round(W * D);
    sheet.height = Math.round(H * D);
    sheet.style.cssText = `width:${W}px;height:${H}px`;
    this.plates.size(eye, D);
    this.#measure();
    if (!this.held && this.stops.length) eye.look(this.#frame(this.aim));
    this.#want();
    this.#stir();
  }
  /* i번째로 가는 길이 다 보이는 자리. -1이면 하루 전체. 위에는 닫는 단추, 아래에는 출처, 둘레에는 이름표가 놓일 데를 남긴다 */
  #frame(i) {
    const { eye, at, legs } = this, { W, H } = eye, side = Math.min(104, W * .14), way = l => l.flatMap(p => p.line.pts);
    const pts = i < 0 ? [...at, ...way(legs.flat())] : i ? [at[i - 1], at[i], ...way(legs[i])] : [at[0]], me = this.me?.at;
    /* 지금 가는 곳, 나서기 전이면 첫 곳을 볼 때는 내 자리도 함께 담는다. 엉뚱한 데 계시면 지도가 끝없이 물러나므로 가까울 때만이다 */
    if (me && i === Math.max(0, this.next) && Math.hypot(me[0] - at[i][0], me[1] - at[i][1]) < FAR) pts.push(me);
    const [left, right] = this.small ? [50, 76] : [side, side], top = Math.min(92, H * .15);
    /* 길 하나를 볼 때는 왼쪽 위에 「하루 전체」 단추가 선다 */
    return eye.frame(pts, [left, i < 0 ? top : Math.max(68, top), right, clamp(44, 76, H * .13)], i < 0 ? WHOLE : i ? NEAR : FIRST);
  }
  /* 손님이 직접 움직였다. 이제 저절로 되돌아가지 않는다 */
  #hold() {
    this.held = true;
    this.whole.hidden = false;
  }

  /* 누른 이름표의 곳이나, 누른 자리에서 가장 가까운 곳을 고른다. 이름표도 높이가 서른 남짓이라 손끝에 작으므로 둘레 10픽셀까지 그곳으로 친다 */
  #pick(p, tag) {
    const far = this.tags.map((t, i) => {
      if (t.el === tag) return -1;
      if (!t.on) return Infinity;
      const see = this.eye.screen(this.at[i]), dot = Math.hypot(p[0] - see[0], p[1] - see[1]);
      return t.gone ? dot : Math.min(dot, away(this.#box(i, see), p) + FINGER - 10);
    });
    const least = Math.min(...far);
    if (least > FINGER) return false;
    this.#press(far.indexOf(least));
    return true;
  }
  /* 곳을 눌렀다. 이미 고른 곳이면 부른 쪽은 할 일이 없으므로, 딴 데를 보던 눈은 여기서 되돌린다 */
  #press(i) {
    if (this.held && i === this.aim) this.focus(i);
    this.onpick?.(i);
  }

  /* ---------- 이름표 ---------- */
  #tag(i) {
    const el = make('button', 'tag'), time = make('time', ''), at = this.at[i];
    el.append(time, make('b', '', this.stops[i].name));
    /* 손끝과 마우스로 누른 것은 street-hands.mjs가 듣고, 여기로는 자판과 화면 읽기로 누른 것이 온다 */
    el.onclick = () => this.#press(i);
    /* 자판으로 고른 이름표가 화면 밖이면 그리로 옮겨 간다 */
    el.onfocus = () => {
      const { eye } = this;
      if (!el.matches(':focus-visible') || eye.sees(at)) return;
      this.#hold();
      eye.go({ ...eye.view, x: at[0], y: at[1] }, 1.6);
      this.#stir();
    };
    this.signs.append(el);
    return { el, time, dx: spring(0, 15), dy: spring(0, 15), stem: null, was: null, shown: false, gone: false };
  }
  #label() {
    this.stops.forEach((s, i) => {
      const { el, time } = this.tags[i];
      time.textContent = s.time || '';
      el.ariaLabel = [s.time, s.name].filter(Boolean).join(' ');
    });
    this.#measure();
    this.#stir();
  }
  #measure() {
    this.root.classList.remove('lean');
    for (const t of this.tags) {
      const [time, name] = t.el.children;
      t.w = t.el.offsetWidth;
      t.h = t.el.offsetHeight;
      /* 시각을 뺀 너비. 지금 가리키는 곳은 늘 시각까지 적는다 */
      t.slim = t.el.classList.contains('now') || !time.textContent ? t.w : t.w - name.offsetLeft + time.offsetLeft;
    }
    this.placed = false;
  }
  /* 이름표가 놓인 네모. see는 그 곳이 화면에서 있는 자리다 */
  #box(i, see) {
    const { dx, dy, w, h, slim } = this.tags[i], x = see[0] + dx.to, y = see[1] + dy.to;
    return [x, y, x + (this.root.classList.contains('lean') ? slim : w), y + h];
  }
  /* 지금 가리키는 곳과 그리로 가는 길. 다가가 본 것이 먼저고, 없으면 노란 점이 가고 있는 것이다. 첫 곳에는 가는 길이 없다 */
  get now() { return this.aim >= 0 ? this.aim : this.next; }
  get lead() { return this.now > 0 ? this.now : -1; }
  #mark() {
    const { now, lead } = this;
    this.tags.forEach((t, i) => {
      /* 길 하나를 보는 동안 그 길의 두 끝이 아닌 곳은 옅게 물러난다 */
      t.rest = lead > 0 && i !== lead && i !== lead - 1;
      t.el.classList.toggle('now', i === now);
      t.el.classList.toggle('rest', t.rest);
      t.el.ariaCurrent = i === now ? 'location' : null;
    });
    this.whole.hidden = this.aim < 0 && !this.held;
    this.#measure();
    this.#stir();
  }

  /* 멈추면 이름표를 다시 놓는다. 서로, 그리고 길과 겹치지 않는 자리를 찾아 미끄러지듯 옮긴다 */
  #arrange() {
    const { eye, small, tags } = this, { W, H } = eye, see = this.at.map(p => eye.screen(p)), live = [...see.keys()].filter(i => eye.sees(this.at[i]));
    const lines = this.legs.flat().map(p => sparse(p.line.pts.map(q => eye.screen(q))));
    /* 길이 처음 그려지는 동안에는 글꼴도 막 온다. 앞의 자리에 매이지 않고 가장 좋은 데에 바로 놓는다 */
    for (const t of tags) {
      t.gone = false;
      if (this.grown < 1) t.was = null;
    }
    /* 닫는 단추, 확대 단추, 출처, 하루 전체 단추의 자리는 비워 둔다 */
    const keep = [[W - (small ? 58 : 96), 0, W, small ? 56 : 84], [W - 62, H - 108, W, H], [0, H - 30, 216, H]];
    if (!this.whole.hidden) keep.push([0, 0, 116, 64]);
    /* 부른 쪽이 지도 위에 얹은 단추도 비킨다 */
    const { left, top } = this.root.getBoundingClientRect();
    for (const b of this.root.parentNode.querySelectorAll(':scope > button')) {
      const r = b.getBoundingClientRect();
      keep.push([r.left - left, r.top - top, r.right - left, r.bottom - top]);
    }
    const halts = this.legs.flat().flatMap(p => p.halts.map(h => eye.screen(h.at)));
    const field = this.field = { w: W, h: H, lines, pad: pad(eye.view.k), keep, dots: [...live.map(i => see[i]), ...halts] };
    this.#lines(field);
    const put = (list, wide) => place(list.map(i => ({ x: see[i][0], y: see[i][1], w: tags[i][wide], h: tags[i].h, was: tags[i].was })), field);
    const seat = (list, seats, wide) => list.forEach((i, n) => {
      const t = tags[i], { dx, dy, stem, bad } = seats[n], [x, y] = see[i];
      /* 물러난 곳은 가까이에 빈자리가 있을 때만 이름을 단다 */
      t.gone = t.rest && bad > POOR;
      if (t.gone) return;
      t.dx.to = dx;
      t.dy.to = dy;
      if (!t.was || !t.shown || this.calm) { snap(t.dx); snap(t.dy); }
      t.stem = stem;
      t.was = [dx, dy];
      keep.push([x + dx, y + dy, x + dx + t[wide], y + dy + t.h]);
      if (stem) lines.push([[x, y], [x + stem[0], y + stem[1]]]);
    });
    /* 지금 볼 곳부터 놓는다. 좁아서 이름표가 멀리 물러나거나 길을 가리면 시각을 빼고 다시 놓아 보고, 확실히 나아질 때만 그렇게 둔다 */
    const first = live.filter(i => !tags[i].rest), later = live.filter(i => tags[i].rest);
    let best = put(first, 'w'), wide = 'w';
    if (best.cost > LEAN) {
      const slim = put(first, 'slim');
      if (slim.cost < best.cost - LEAN) { best = slim; wide = 'slim'; }
    }
    this.root.classList.toggle('lean', wide === 'slim');
    seat(first, best.list, wide);
    seat(later, put(later, wide).list, wide);
    this.#halts(field);
  }
  /* 조각이 오면 그 안의 이름도 함께 온다. 그래서 새 바탕이 놓일 때마다 길 이름을 다시 고른다 */
  #name() {
    const { eye, pen: g, wide } = this, { W, H } = eye, near = W * H / eye.view.k ** 2 < 56e6 && eye.view.k > .062;
    const width = text => wide.get(text) || wide.set(text, g.measureText(text).width).get(text);
    g.font = nameFont(this.font);
    this.names = choose(near ? [...this.known.values(), this.afar].flat() : this.afar, eye, this.field, width, this.names);
    this.named = this.plates.printed;
    this.scale = eye.view.k;
  }
  /* 하루의 도막들과 화면에 놓인 저마다의 줄. 지금 볼 길의 것이 앞에 온다 */
  #parts(lines) {
    const now = new Set(this.legs[this.lead]), list = this.legs.flat().map((part, n) => ({ part, pts: lines[n], now: now.has(part) }));
    return list.sort((a, b) => b.now - a.now);
  }
  /* 타는 줄 가운데에 끼우는 노선 이름과 버스 번호. 오갈 때 같은 것을 타도 가까이에는 한 번만 적는다 */
  #lines(field) {
    const { eye, pen: g } = this, list = this.plaques = [], parts = this.#parts(field.lines);
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    g.font = plaqueFont(this.font);
    for (const { part, pts, now } of parts) {
      if (part.kind === 'walk' || !part.name) continue;
      /* 걷는 길은 끊지 않는다. 옅게 물러난 길의 이름은 지금 볼 길도 끊지 않는다 */
      const whole = parts.filter(p => p.part !== part && (p.part.kind === 'walk' || (p.now && !now))).map(p => p.pts);
      const text = /^\d+$/.test(part.name) ? `${part.name}번` : part.name, run = measure(pts), half = g.measureText(text).width / 2 + 7;
      if (run.len < half * 2 + 26) continue;
      const box = ([x, y]) => [x - half, y - 11, x + half, y + 11], twins = list.filter(o => o.text === text);
      const spot = [.5, .42, .58, .34, .66, .25, .75].map(f => along(run, run.len * f))
        .find(p => clear(box(p), { ...field, lines: whole }) && twins.every(o => far(eye.screen(o.at), p) > TWIN));
      if (!spot) continue;
      list.push({ part, text, at: eye.ground(spot), dx: 0, dy: 0, half, line: true });
      field.keep.push(box(spot));
    }
  }
  /* 타고 내리는 곳의 이름. 길 하나를 볼 때는 역의 몇 번 출구인지와 정류장의 이름도 적는다. 이름표가 다 놓인 뒤 남은 자리에 단다 */
  #halts(field) {
    const { eye, pen: g, plaques } = this;
    g.font = plaqueFont(this.font);
    for (const { part, now } of this.#parts(field.lines)) for (const { at, name, gate } of part.halts) {
      /* 갈아타는 역은 내리는 줄과 타는 줄에 함께 있다 */
      if (!name || plaques.some(o => o.name === name) || (part.kind === 'bus' && !now)) continue;
      const [x, y] = eye.screen(at), room = { ...field, dots: field.dots.filter(p => p[0] !== x || p[1] !== y) };
      for (const text of now && gate ? [`${name} ${gate}번 출구`, name] : [name]) {
        const half = g.measureText(text).width / 2 + 2, box = ([dx, dy]) => [x + dx - half, y + dy - 9, x + dx + half, y + dy + 9];
        const spot = BESIDE.map(([side, dy]) => [side * (half + 10), dy]).find(p => clear(box(p), room));
        if (!spot) continue;
        plaques.push({ part, text, name, at, dx: spot[0], dy: spot[1], half, line: false });
        field.keep.push(box(spot));
        break;
      }
    }
  }

  /* ---------- 한 장 ---------- */
  #tones() {
    const css = getComputedStyle(this.root);
    this.tone = Object.fromEntries(TONE.map(n => [n, css.getPropertyValue(`--street-${n}`).trim()]));
    this.font = css.fontFamily;
    this.plates.tint(this.tone);
  }
  /* 바뀐 것이 있을 때만 다음 장을 그린다 */
  #stir() {
    if (this.raf || this.shut) return;
    this.raf = requestAnimationFrame(now => {
      const dt = Math.min(.05, (now - (this.last || now - 16)) / 1000);
      this.raf = 0;
      this.last = now;
      if (this.eye.W) this.#beat(dt, now);
    });
  }
  #beat(dt, now) {
    const { eye, plates } = this;
    let busy = eye.tick(dt);
    if (this.grown < 1) {
      busy = true;
      if (plates.shown) this.begin = Math.min(this.begin, plates.printed + 160);
      if (now > this.begin) this.grown = Math.min(1, this.grown + dt * this.pace);
    }
    /* 다 멈춘 뒤에 이름을 다시 놓고 또렷한 그림을 맡긴다. 손끝이 잠깐 쉬는 사이에는 하지 않는다 */
    const moved = eye.view !== this.seen, still = eye.still && !moved;
    if (moved) this.placed = false;
    /* 날아가는 동안에는 닿을 곳의 자리로 미리 옮긴다. 다 가서 우르르 움직이지 않게 하려는 것이다.
       점이 모여 있을 때의 자리가 벌어졌을 때에도 대체로 맞으므로, 물러날 때는 떠나면서도 한 번 옮긴다 */
    const { fly } = eye, near = fly && (1 - fly.f) / fly.pace < .3;
    if (fly && fly.told !== near && (near || fly.to.k < eye.view.k)) {
      fly.told = near;
      eye.peek(fly.to, () => this.#arrange());
    }
    const settle = still && !this.placed;
    if (settle) {
      plates.align(eye);
      this.#arrange();
      this.placed = true;
    }
    if (settle || (still && this.named !== plates.printed)) this.#name();
    /* 하루가 놓이기 전에는 볼 데가 정해지지 않았다 */
    if (this.stops.length) plates.ask(eye, still);
    /* 물러나면 앞서 고른 길 이름들이 한데 몰린다. 흐려졌다가 멈추어 다시 고를 때 돌아온다 */
    this.lit.to = eye.view.k < this.scale * .8 ? 0 : 1;
    if (this.calm) snap(this.lit);
    const springs = [this.lit, ...this.tags.flatMap(t => [t.dx, t.dy])];
    busy = springs.map(s => tick(s, dt)).includes(true) || busy;
    plates.seat(eye);
    this.#stand();
    draw(this.pen, this.#scene());
    this.seen = eye.view;
    if (busy || (eye.still && !this.placed)) this.#stir(); else this.last = 0;
    clearTimeout(this.pause);
    if (eye.speed) this.pause = setTimeout(() => { eye.speed = null; this.#stir(); }, 140);
  }
  #scene() {
    const { eye, D, tone, font, legs, length, grown, lead, names, lit, plaques, tags } = this;
    /* 이름표가 옮겨 가는 동안 줄기도 함께 따라간다 */
    const spots = this.at.map((at, i) => {
      const { on, gone, rest, stem, dx, dy } = tags[i];
      return { at, on, rest, stem: !gone && stem && [stem[0] + dx.x - dx.to, stem[1] + dy.x - dy.to] };
    });
    return { eye, D, tone, font, legs, length, grown, lead, names, lit: lit.x, plaques, spots };
  }
  /* 움직이는 동안에는 이름표끼리 부딪히기도 한다. 덜 급한 것을 감췄다가 멈추어 자리를 다시 잡을 때 돌려놓는다 */
  #crowd(see) {
    const { tags, now } = this;
    const list = [...tags.keys()].filter(i => tags[i].on && !tags[i].gone).sort((a, b) => (b === now) - (a === now) || tags[a].rest - tags[b].rest);
    const kept = spare(list.map(i => this.#box(i, see[i])));
    list.forEach((i, n) => { tags[i].gone = !kept[n]; });
  }
  /* 이름표와 노란 점을 땅의 자리에 붙인다 */
  #stand() {
    const { eye, D, me, tags } = this, px = v => Math.round(v * D) / D;
    if (!eye.W) return;
    const see = this.at.map(p => eye.screen(p));
    /* 가리키는 점이 화면 밖이면 이름표도 거둔다. 남겨 두면 가장자리에서 잘린다 */
    tags.forEach((t, i) => { t.on = this.grown >= this.reach[i] - 1e-6 && eye.sees(this.at[i]); });
    if (!eye.still) this.#crowd(see);
    tags.forEach((t, i) => {
      const on = t.on && !t.gone;
      if (t.shown !== on) t.el.classList.toggle('on', t.shown = on);
      t.el.style.transform = `translate3d(${px(see[i][0] + t.dx.x)}px,${px(see[i][1] + t.dy.x)}px,0)`;
    });
    const at = me?.at || this.rider, r = (me?.m || 0) * eye.view.k;
    this.dot.hidden = !at;
    /* 어긋남이 점보다 넓을 때만 그 너비를 옅게 깐다 */
    this.haze.hidden = r < 16;
    if (!at) return;
    const [x, y] = eye.screen(at);
    this.dot.style.transform = `translate3d(${x}px,${y}px,0)`;
    this.haze.style.cssText = `width:${r * 2}px;height:${r * 2}px;transform:translate3d(${x - r}px,${y - r}px,0)`;
  }
}
