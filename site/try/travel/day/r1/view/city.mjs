/* 종이 서울. 하늘빛은 구워 둔 한 장이고 해는 그 자리에서 비춘다. 고른 날의 해 쪽으로 높이 지도를 따라가며 그림자를 놓는다.
   전체는 가로 36킬로미터, 다가가면 동네마다 9킬로미터짜리 한 벌이 덧대어진다. 지도처럼 평행 투영이라 자리가 어긋나지 않는다.
   여기에는 자리와 시각과 움직임만 있다. 비추는 일은 light.mjs, 그림이 다 오기 전과 그래픽 카드를 못 쓸 때는 plain.mjs가 맡는다 */
import { PLACE } from '../core/places.mjs';
import { sun, sunAt } from '../core/sun.mjs';
import { Light, ease, lightAt, mix, unit } from './light.mjs';
import { PAPER, Plain } from './plain.mjs';
import { COS, SIN } from './shader.mjs';

/* 구운 그림이 있는 곳 */
const PICTURES = new URL('../../model/', import.meta.url);

/* ---------- 자리 ---------- */
/* 모형의 남서쪽 귀퉁이와 경도, 위도 한 도의 킬로미터. 구운 그림과 맞물려 있어 바꾸면 어긋난다 */
const WEST = 126.84, SOUTH = 37.455, PER_LON = 88.2, PER_LAT = 110.98, WIDE = 28.665, DEEP = 23.3058;
export const km = (lon, lat) => [(lon - WEST) * PER_LON, (lat - SOUTH) * PER_LAT];
const ALL = { x: WIDE / 2, y: DEEP / 2 + .55, span: 36, ratio: 4 / 3 };
const tile = (lon, lat) => {
  const [x, y] = km(lon, lat);
  return { x, y, span: 9, ratio: 1.25 };
};
const NEAR = {
  jongno: tile(126.9835, 37.5735), seochon: tile(126.9700, 37.5770), euljiro: tile(126.9930, 37.5620),
  seongsu: tile(127.0480, 37.5420), hongdae: tile(126.9130, 37.5560), hannam: tile(126.9900, 37.5320),
  gangnam: tile(127.0440, 37.5180), jamsil: tile(127.1080, 37.5150), yeouido: tile(126.9260, 37.5260),
};
/* 동네 불이 놓인 자리 */
export const LAMP = {
  jongno: [126.9830, 37.5775], seochon: [126.9665, 37.5800], euljiro: [126.9900, 37.5630],
  seongsu: [127.0500, 37.5440], hongdae: [126.9170, 37.5570], hannam: [126.9930, 37.5345],
  gangnam: [127.0480, 37.5140], jamsil: [127.1080, 37.5145], yeouido: [126.9290, 37.5260],
};
const AREAS = Object.keys(LAMP);
const zeros = () => Object.fromEntries(AREAS.map(a => [a, 0]));

/* 킬로미터와 높이를 화면으로. view는 화면의 크기, 카메라, 카메라가 놓일 화면 자리(0에서 1) */
const project = ({ w, h, cam, at }, x, y, z = 0) => [
  w * at[0] + (x - cam.x) * cam.k,
  h * at[1] - ((y - cam.y) * SIN + z * COS) * cam.k,
];
/* 이 자리들이 모두 보이는 카메라. pad는 [위, 오른쪽, 아래, 왼쪽] 픽셀, max는 가장 크게 볼 때 1킬로미터의 픽셀 */
function enclose(pts, [t, r, b, l], max, w, h) {
  const xs = pts.map(p => p[0]), ys = pts.map(([, y, z = 0]) => y * SIN + z * COS);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min(max, (w - l - r) / Math.max(.6, x1 - x0), (h - t - b) / Math.max(.5, y1 - y0));
  const at = [(l + (w - l - r) / 2) / (w || 1), (t + (h - t - b) / 2) / (h || 1)];
  return { cam: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 / SIN, k: Math.max(1, k) }, at };
}

/* ---------- 불러오기 ---------- */
const wait = ms => new Promise(ok => { setTimeout(ok, ms); });
/* 대답이 없으면 10초, 받다가 멈추면 1분 뒤에 끊는다. 느린 통신일 수도 있으니 다시 부를 때마다 그만큼 더 기다린다 */
const ANSWER = 10000, WHOLE = 60000;
/* 통신이 다시 이어졌다는 소식을 기다리는 것들 */
const ears = new Set();
addEventListener('online', () => { for (const hear of [...ears]) hear(); });
/* 못 부르면 간격을 두고 다시 부른다. 쓸 데가 없어지면(alive가 거짓) 그만둔다. read는 받은 것을 풀어 읽는 일 */
async function bring(path, read, alive = () => true) {
  for (let n = 0; alive(); n += 1) {
    const stop = new AbortController(), within = ms => setTimeout(() => stop.abort(), ms * (n + 1));
    let clock = within(ANSWER), skip = null;
    /* 끊겼다 이어지면 걸려 있던 부름과 남은 기다림을 모두 버리고 처음처럼 곧바로 다시 부른다 */
    const hear = () => {
      n = -1;
      stop.abort();
      skip?.();
    };
    ears.add(hear);
    try {
      const r = await fetch(new URL(path, PICTURES), { signal: stop.signal });
      if (!r.ok) throw Error(path);
      clearTimeout(clock);
      clock = within(WHOLE);
      return await read(r);
    } catch {
      if (n >= 0) await Promise.race([wait(Math.min(20000, 500 * 2 ** n)), new Promise(ok => { skip = ok; })]);
    } finally {
      clearTimeout(clock);
      ears.delete(hear);
    }
  }
  return null;
}
const json = r => r.json();
async function decode(body) {
  try {
    return await createImageBitmap(body, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  } catch { return createImageBitmap(body); }
}
const picture = async r => decode(await r.blob());
/* 흐린 날 모형과 해 비추는 모형이 함께 쓰는 그림. 앞의 것은 언제나 지니고, 뒤의 것은 둘이 함께 서 있는 동안만 나눠 쓴다 */
const BASE = 'all-s', BOTH = /-s$|night|^lamp/;
/* 그림은 셰이더가 다 지어진 뒤에 올린다. 못 지었으면 alive가 거짓이 되어 버려진다 */
const settled = gpu => gpu.ready.catch(() => {});
/* 한 벌에 든 그림. 하늘빛, 높이, 높이 지도, 면이 보는 쪽 셋, 되비친 빛 */
const KINDS = ['s', 'z', 'h', 'n', 'x', 'y', 'b'];

/* 움직이는 동안의 등급. 처음에는 제 크기로 그리고, 느리면 아래로 내려간다. turns는 한 장에 한 벌씩 번갈아 비추는지 */
const GRADE = [{ rays: 4, half: 0 }, { rays: 4, half: 1 }, { rays: 2, half: 1 }, { rays: 2, half: 1, turns: true }];
const FINE = { rays: 6, half: 0, wide: .25 };
/* 동네 불의 색, 다 저문 밤의 책상 색 */
const WARM = [1, 1.001, .994], NIGHT = [30, 30, 31];
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

export class City {
  constructor(canvas, { calm = false, phone = false } = {}) {
    Object.assign(this, {
      canvas, calm, phone, ctx: canvas.getContext('2d'), folder: phone ? 'm' : 'l', w: 0, h: 0, d: 1,
      minute: 600, minuteTo: 600, shown: 600, pace: 9, date: today(), dateFrom: null, turn: 1,
      cloud: 0, cloudTo: 0, wet: 0, wetTo: 0, night: 0, nightTo: null, lamp: zeros(), lampTo: zeros(),
      cam: { x: 14.6, y: 11.2, k: 40 }, camTo: null, at: [.5, .5], atTo: [.5, .5], brow: 0, browTo: 0,
      over: null, rested: false, sets: [], near: {}, grade: 0, frames: 0, load: 0, shelf: {}, hue: null, fresh: 1,
    });
    this.measure();
    /* 흐린 날 모형은 그림 한 장이면 선다. 그것으로 먼저 열고, 해 비추는 모형의 그림이 다 오면 넘겨준다 */
    this.goPlain();
    this.layUnder();
    new ResizeObserver(() => this.size()).observe(canvas.parentElement);
  }
  /* 해를 그릴 판을 하나 밑에 깐다. 위의 판에는 길과 이름이 온다 */
  layUnder() {
    this.under = document.createElement('canvas');
    this.under.setAttribute('aria-hidden', 'true');
    /* 첫 그림이 놓이기 전의 판은 검어서 감춰 둔다 */
    this.under.style.visibility = 'hidden';
    this.canvas.before(this.under);
    this.under.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      Object.assign(this, { gpu: null, all: null, near: {}, lamps: null, nightAll: null });
      this.goPlain();
      this.go();
    });
    this.under.addEventListener('webglcontextrestored', () => {
      this.wake();
      this.supply();
      this.go();
    });
    this.wake();
  }
  wake() {
    try {
      const gpu = this.gpu = new Light(this.under, this.phone);
      gpu.ready.catch(e => { if (this.gpu === gpu) this.giveUp(e); });
    } catch (e) { this.giveUp(e); }
  }
  giveUp(e) {
    this.gpu = null;
    this.why = String(e.message || e);
    this.goPlain();
    this.supply();
    this.go();
  }
  /* cover는 흐린 날 모형이 해 비추는 모형을 덮은 정도. leaving은 걷히는 중인지 */
  goPlain() {
    this.plain ||= this.spare();
    Object.assign(this, { cover: 1, leaving: false });
  }
  spare() { return new Plain((name, alive) => this.picture(name, alive), () => this.go()); }

  /* 볼 것이 화면에 처음 놓이면 풀린다. 하늘빛 한 장이면 되고, 나머지는 안 와도 연다 */
  async open(minute) {
    Object.assign(this, { minute, minuteTo: minute, shown: minute, night: this.nightTo ?? this.dusk(minute) });
    const sky = this.plain.day('all').ready, info = bring('sets.json', json).then(v => { this.info = v; });
    const places = [bring('spots.json', json).then(v => { this.spots = v; }), this.loadLand(info)];
    info.then(() => this.supply());
    this.go();
    await sky;
    /* 곳의 자리와 땅 높이는 조금만 기다린다. 없으면 경도와 위도로 놓는다 */
    await Promise.race([Promise.all(places), wait(1000)]);
    /* 통신이 빠르면 해 비추는 모형도 곧 온다. 잠깐 더 기다려 처음부터 해가 비치게 연다 */
    const near = () => this.gpu && !this.stocked(this.needNight());
    for (let n = 0; n < 20 && this.quick && near(); n += 1) await wait(30);
    this.takeBack(0);
    this.hue = this.paper;
    this.fresh = this.calm ? 1 : 0;
    this.opened = true;
    this.paint();
    this.go();
  }

  /* ---------- 땅 ---------- */
  async loadLand(info) {
    const [p] = await Promise.all([bring('ground.webp', picture), info]), c = document.createElement('canvas');
    const { w, h, step } = this.info.ground;
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(p, 0, 0);
    p.close?.();
    const { data } = ctx.getImageData(0, 0, w, h);
    this.land = Uint8Array.from({ length: w * h }, (_, i) => Math.round(data[i * 4] / step));
  }
  /* 킬로미터 자리의 땅 높이. 강가의 자리가 물에 걸리면 110미터 안에서 가장 가까운 땅을 쓴다 */
  top(x, y) {
    if (!this.land) return 0;
    const { w, h, x1, y1, z } = this.info.ground, cell = (v, n) => Math.max(0, Math.min(n - 1, Math.floor(v * n)));
    const i = cell(x / x1, w), j = cell((y1 - y) / y1, h), at = (a, b) => (a < 0 || b < 0 || a >= w || b >= h ? 0 : this.land[b * w + a]);
    if (at(i, j)) return z[at(i, j)] ?? 0;
    let best = 17, found = 0;
    for (let b = -4; b <= 4; b += 1) for (let a = -4; a <= 4; a += 1) {
      const d = a * a + b * b, v = d < best && at(i + a, j + b);
      if (v) [best, found] = [d, v];
    }
    return z[found] ?? 0;
  }
  /* 지도 위의 자리를 모형의 자리로. up은 땅에서 띄우는 높이 */
  at3(lon, lat, up = 0) {
    const [x, y] = km(lon, lat);
    return [x, y, this.top(x, y) + up];
  }
  /* 장소의 자리. 다듬은 자리가 아직 안 왔으면 경도와 위도로 놓는다. 강가의 몇 곳 말고는 1미터도 다르지 않다 */
  spot(id) {
    const known = this.spots?.[id], p = PLACE[id];
    if (known) return [...known];
    return p ? this.at3(p.lon, p.lat) : [ALL.x, ALL.y, 0];
  }

  /* ---------- 그림 부르기 ---------- */
  /* 두 모형이 함께 쓰는 그림은 한 번만 받아 나눠 준다. 바탕이 되는 하늘빛은 받은 채로 지녀, 그래픽을 잃어도 통신 없이 바로 선다 */
  async picture(name, alive) {
    const { shelf } = this, path = `${this.folder}/${name}.webp`;
    if (name !== BASE && !(shelf[name] || (this.plain && this.gpu && BOTH.test(name)))) return bring(path, picture, alive);
    const one = shelf[name] ||= { who: [], asked: performance.now() };
    one.who.push(alive);
    one.came ||= bring(path, async r => {
      const body = await r.blob();
      return { body, pic: await decode(body) };
    }, () => one.who.some(f => f()));
    const got = await one.came;
    if (!got) {
      if (shelf[name] === one) delete shelf[name];
      return alive() ? this.picture(name, alive) : null;
    }
    if (name === BASE) this.quick ??= performance.now() - one.asked < 350;
    const { pic } = got;
    got.pic = null;
    return pic || decode(got.body);
  }
  /* 둘이 함께 서 있지 않으면 나눠 쓸 일이 없다 */
  tidy() { this.shelf = this.shelf[BASE] ? { [BASE]: this.shelf[BASE] } : {}; }
  /* 부르는 동안 그래픽을 잃었거나 동네를 떠났으면 온 그림을 버린다 */
  async fetchSet(name, alive) {
    const { gpu, folder } = this, pics = {}, get = async k => { pics[k] = await this.picture(`${name}-${k}`, alive); };
    /* 첫 화면은 하늘빛 한 장이 먼저다. 느린 통신에서 일곱 장이 길을 나눠 쓰면 그 한 장도 함께 늦는다 */
    const sky = get('s');
    if (name === 'all') await this.shelf[BASE].came;
    await Promise.all([sky, ...KINDS.slice(1).map(get)]);
    await settled(gpu);
    const set = alive() && KINDS.every(k => pics[k]) ? gpu.build(this.info.sets[name][folder], pics) : null;
    for (const k of KINDS) pics[k]?.close?.();
    return set;
  }
  async fetchOne(name, alive, use) {
    const { gpu } = this, p = await this.picture(name, alive);
    await settled(gpu);
    if (p && alive()) {
      use(p);
      this.go();
    }
    p?.close?.();
  }
  supply() {
    if (!this.info) return;
    if (this.gpu && !this.all) this.fetchAll();
    for (const a of this.sets) this.fetchNear(a);
    if (this.needNight()) this.fetchNight();
  }
  async fetchAll() {
    const { gpu } = this, set = await this.fetchSet('all', () => this.gpu === gpu);
    if (!set) return;
    this.all = set;
    set.f = 1;
    this.go();
  }
  async fetchNear(a) {
    const { gpu } = this;
    if (!gpu || !this.info || this.near[a]) return;
    const n = this.near[a] = { f: 0 };
    n.set = await this.fetchSet(a, () => this.gpu === gpu && this.near[a] === n);
    if (n.set) this.go();
  }
  /* 밤 그림은 밤에 닿을 때만 부른다 */
  needNight() { return this.night > .004 || (this.nightTo ?? this.dusk(this.minuteTo)) > .004 || this.lateSoon; }
  fetchNight() {
    const { gpu } = this, alive = () => this.gpu === gpu;
    if (!gpu || !this.info) return;
    if (!this.nightAll) {
      const n = this.nightAll = { f: 0 };
      this.fetchOne('night', alive, p => { n.t = gpu.texture(p.width, p.height, gpu.gl.R8, p); });
    }
    if (!this.lamps) {
      const lamps = this.lamps = { maps: [null, null, null], left: AREAS.length };
      AREAS.forEach((a, i) => this.fetchOne(`lamp-${a}`, alive, p => {
        gpu.lamp(lamps.maps, i, p);
        lamps.left -= 1;
      }));
    }
    for (const a of this.sets) {
      const n = this.near[a];
      if (!n || n.dark) continue;
      n.dark = { f: 0 };
      this.fetchOne(`${a}-night`, () => alive() && this.near[a] === n, p => { n.dark.t = gpu.duo(p); });
    }
  }
  /* 지금 장면을 그리는 데 드는 그림이 다 왔는지. dark는 밤까지 드는지 */
  stocked(dark) {
    const towns = this.sets.map(a => this.near[a]);
    if (!this.all || !towns.every(n => n?.set)) return false;
    return !dark || Boolean(this.nightAll?.t && this.lamps?.left === 0 && towns.every(n => n.dark?.t));
  }
  /* 흐린 날 모형에서 해 비추는 모형으로. 쓸 그림이 모두 왔을 때 넘어가고, 그 전까지는 흐린 날 모형을 걸어 둔다.
     먼저 밑에 한 장을 그려 두고 다음 장부터 0.5초에 걸쳐 걷는다. 걷는 동안에는 참을 돌려준다 */
  takeBack(dt) {
    if (!this.plain || !this.gpu) return false;
    const slowly = this.opened && !this.calm;
    if (!this.leaving) {
      if (!this.stocked(this.needNight())) return false;
      this.leaving = true;
      for (const o of [this.nightAll, ...Object.values(this.near).flatMap(n => [n, n.dark])]) if (o) o.f = 1;
      if (slowly) return true;
    }
    this.cover = slowly ? Math.max(0, this.cover - dt / .5) : 0;
    if (this.cover) return true;
    this.plain.close();
    Object.assign(this, { plain: null, leaving: false });
    this.tidy();
    return true;
  }
  /* 다가갈 동네의 한 벌을 미리 부르고, 떠난 동네의 것은 내려놓는다. to는 그날의 마지막 시각 */
  prepare(areas, from = 480, to = 1380) {
    this.sets = areas.filter(a => NEAR[a]);
    for (const a of Object.keys(this.near)) {
      if (this.sets.includes(a)) continue;
      const n = this.near[a];
      delete this.near[a];
      this.gpu?.drop(n.set);
      this.gpu?.free(n.dark?.t);
    }
    for (const a of this.sets) this.fetchNear(a);
    this.lateSoon = this.sets.length > 0 && this.dusk(to) > .004;
    if (this.needNight()) this.fetchNight();
  }
  /* 갈 시각이 정해지면 그때 쓸 밤 그림을 먼저 부른다 */
  ahead(m) {
    if (this.dusk(m) <= .004) return;
    this.lateSoon = true;
    this.fetchNight();
  }

  /* ---------- 카메라 ---------- */
  measure() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    if (r.width) Object.assign(this, { w: r.width, h: r.height, d: Math.min(2, devicePixelRatio || 1) });
    return r.width > 0;
  }
  size() {
    if (!this.measure()) return;
    this.canvas.width = Math.round(this.w * this.d);
    this.canvas.height = Math.round(this.h * this.d);
    this.onsize?.();
    this.paint();
  }
  put(x, y, z = 0, cam = this.cam, at = this.at) { return project({ w: this.w, h: this.h, cam, at }, x, y, z); }
  /* 모형이 오기 전에는 볼 사람이 없으니 모두 곧바로 옮긴다 */
  atOnce(now) { return now || this.calm || !this.opened; }
  look(x, y, k, at = this.atTo, now = false) {
    this.camTo = { x, y, k };
    this.atTo = at;
    if (this.atOnce(now)) {
      this.cam = { ...this.camTo };
      this.at = [...at];
    }
    this.go();
  }
  /* 이 자리들이 모두 보이게 */
  fit(pts, pad, max, now) {
    const { cam, at } = enclose(pts, pad, max, this.w, this.h);
    this.look(cam.x, cam.y, cam.k, at, now);
  }

  /* ---------- 시각과 날씨 ---------- */
  /* pace가 클수록 빨리 따라간다 */
  time(m, now = false, pace = 9) {
    this.minuteTo = m;
    this.pace = pace;
    if (this.atOnce(now)) this.minute = this.shown = m;
    this.go();
  }
  /* 날짜는 2027-03-20 꼴. 해가 옛 자리에서 새 자리로 옮겨 간다 */
  day(date, now = false) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || date === this.date) return;
    this.dateFrom = this.date;
    this.date = date;
    this.turn = this.atOnce(now) ? 1 : 0;
    this.go();
  }
  /* cloud는 구름의 양, wet은 비의 양. 모두 0에서 1 */
  sky({ cloud = this.cloudTo, wet = this.wetTo } = {}, now = false) {
    this.cloudTo = unit(cloud);
    this.wetTo = unit(wet);
    if (this.atOnce(now)) Object.assign(this, { cloud: this.cloudTo, wet: this.wetTo });
    this.go();
  }
  /* 밤을 손으로 정한다. null이면 시각을 따른다 */
  dark(v, now = false) {
    this.nightTo = v;
    if (now || !this.opened) this.night = v ?? this.dusk(this.minuteTo);
    if (this.needNight()) this.fetchNight();
    this.go();
  }
  light(levels) {
    for (const a of AREAS) this.lampTo[a] = levels[a] ?? 0;
    if (!this.opened) this.lamp = { ...this.lampTo };
    this.go();
  }
  /* 그 시각의 해. 날짜가 바뀌는 동안에는 두 날의 해 사이에 있다 */
  sun(m = this.minute) {
    const to = sunAt(this.date, m);
    if (this.turn >= 1 || !this.dateFrom) return to;
    const from = sunAt(this.dateFrom, m), f = ease(0, 1, this.turn);
    return { alt: mix(from.alt, to.alt, f), az: mix(from.az, to.az, f) };
  }
  /* 해가 지평선 아래로 내려간 만큼 밤이 온다. 저녁은 해가 진 바로 뒤부터, 아침은 해가 뜬 바로 뒤까지 */
  dusk(m, { alt } = this.sun(m)) {
    return m > sun(this.date).noon ? 1 - ease(-9.54, -.97, alt) : 1 - ease(-6.99, 1.42, alt);
  }
  lit(m) { return lightAt(this.sun(m), this.cloud); }
  /* 낮과 밤을 오가는 책상의 색. dull은 흐린 날의 색이 섞인 정도 */
  desk(light = this.lit(this.minute), night = this.night, dull = this.dull()) {
    return light.paper.map((v, i) => Math.round(mix(mix(v, PAPER[i], dull), NIGHT[i], night)));
  }
  dull() { return this.opened && this.plain ? ease(0, 1, this.cover) : 0; }

  /* ---------- 움직임 ---------- */
  go() {
    if (this.on || this.rested) return;
    this.on = true;
    let last = performance.now();
    const step = now => {
      /* 종이가 덮으면 그 자리에서 멈추고, 걷힌 뒤 go가 이어 간다 */
      if (this.rested) {
        this.on = false;
        return;
      }
      const gap = now - last, more = this.move(Math.min(.05, gap / 1000));
      last = now;
      this.pacing(gap);
      this.on = more;
      this.paint(more || this.held);
      if (more) requestAnimationFrame(step);
      else this.rest(this.grade ? 140 : 40);
    };
    requestAnimationFrame(step);
  }
  /* 모든 값을 갈 데로 조금씩 옮긴다. 아직 갈 데가 남았으면 참 */
  move(dt) {
    let more = this.takeBack(dt);
    if (this.tick?.(dt)) more = true;
    const near = (o, k, to, rate, close) => {
      const d = to - o[k];
      if (Math.abs(d) < close) o[k] = to;
      else {
        o[k] += d * (1 - Math.exp(-dt * rate));
        more = true;
      }
    };
    /* 늦게 온 그림이 스며든다 */
    const rise = (o, came, time) => {
      if (!came || o.f >= 1) return;
      o.f = this.calm ? 1 : Math.min(1, o.f + dt / time);
      more = true;
    };
    near(this, 'minute', this.minuteTo, this.pace, .05);
    this.shown = this.minute;
    near(this, 'brow', this.browTo, 4, .5);
    near(this, 'cloud', this.cloudTo, 2.4, .003);
    near(this, 'wet', this.wetTo, 2.4, .003);
    if (this.turn < 1) {
      this.turn = Math.min(1, this.turn + dt / .9);
      more = true;
    }
    near(this, 'night', this.nightTo ?? this.dusk(this.minute), this.nightTo === null ? 5 : 3, .003);
    for (const a of AREAS) near(this.lamp, a, this.lampTo[a], 7, .004);
    if (this.needNight()) this.fetchNight();
    if (this.fresh < 1) {
      this.fresh = Math.min(1, this.fresh + dt / .5);
      more = true;
    }
    rise(this.nightAll, this.nightAll?.t, .5);
    for (const n of Object.values(this.near)) {
      rise(n, n.set, .45);
      rise(n.dark, n.dark?.t, .45);
    }
    if (this.camTo) this.glide(near);
    return more;
  }
  /* 카메라. 크기는 곱으로 옮겨야 다가갈 때와 물러날 때의 빠르기가 같아 보인다 */
  glide(near) {
    const rate = this.fly || 3.2, size = { log: Math.log(this.cam.k) };
    near(this.cam, 'x', this.camTo.x, rate, .002);
    near(this.cam, 'y', this.camTo.y, rate, .002);
    near(size, 'log', Math.log(this.camTo.k), rate, .0008);
    this.cam.k = Math.exp(size.log);
    near(this.at, 0, this.atTo[0], rate, .0004);
    near(this.at, 1, this.atTo[1], rate, .0004);
  }
  /* 느린 기기에서는 움직이는 동안 그리는 크기와 살피는 해의 갈래를 줄인다. 다시 올려 보는 것은 한 번뿐이다.
     0.4초가 넘는 장은 한 번이면 다른 탓으로 보고 넘기고, 이어지면 느린 것으로 친다.
     가장 낮춰도 3초 넘게 1초에 여섯 장을 못 그리면 해 비추기를 그만두고 흐린 날 모형으로 이어 간다 */
  pacing(gap) {
    if (!this.gpu || this.plain || !this.lately || document.hidden) return;
    this.stuck = gap > 400 ? (this.stuck || 0) + 1 : 0;
    const last = this.grade === GRADE.length - 1;
    if (this.stuck > (last ? 3 : 1) || (last && this.frames > 20 && this.load > 160)) {
      if (last) this.tooSlow();
      else this.grade += 1;
      this.stuck = this.frames = this.load = 0;
      return;
    }
    if (this.stuck) return;
    this.load = mix(this.load || gap, gap, .12);
    this.frames += 1;
    const slow = this.frames > 14 && this.load > 27 && !last;
    const easy = this.frames > 240 && this.load < 17.5 && this.grade > 0 && !this.tried;
    if (!slow && !easy) return;
    this.grade += slow ? 1 : -1;
    if (easy) this.tried = true;
    this.frames = this.load = 0;
  }
  /* 해 비추기를 그만둔다. 흐린 날 모형에 쓸 그림이 다 오면 먼저 그려 덮고, 그 장이 화면에 오른 뒤에 그래픽을 놓는다.
     순서를 바꾸면 느린 기기에서 모형이 잠깐 통째로 빈다 */
  async tooSlow() {
    if (this.why === 'slow') return;
    this.why = 'slow';
    const { gpu } = this, next = this.spare();
    const here = ({ w, h, d, cam, at, night, lamp }) => this.scene({ w, h, d, cam, at, night, lamp, paper: PAPER });
    for (let n = 0; n < 160 && !next.ready(here(this)); n += 1) await wait(50);
    if (this.gpu !== gpu) return void next.close();
    Object.assign(this, { plain: next, cover: 1, gpu: null, all: null, near: {}, lamps: null, nightAll: null });
    this.paint();
    this.go();
    await wait(400);
    gpu.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  /* 멈추면 제 크기로 또렷하게 한 번 더 그리고, 그 뒤로는 아무것도 그리지 않는다 */
  rest(ms) {
    clearTimeout(this.sharp);
    this.sharp = setTimeout(() => { if (!this.on && !this.rested) this.paint(); }, ms);
  }

  /* ---------- 그리기 ---------- */
  paint(moving = false) {
    if (!this.w) return;
    const { ctx, d, w, h, cam, at, night, lamp, wet, plain, hue, fresh } = this, light = this.lit(this.minute), color = this.desk(light);
    const view = { w, h, d, cam, at, night, lamp, wet, light, paper: this.desk(light, night, 0) };
    /* 쪽의 바탕색. 모형이 처음 놓일 때는 그때까지의 색에서 천천히 옮겨 온다 */
    const paper = this.paper = hue && fresh < 1 ? color.map((v, i) => Math.round(mix(hue[i], v, fresh))) : color;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (!plain || this.leaving) {
      if (!plain) ctx.clearRect(0, 0, w, h);
      this.glow(view, { moving });
      this.under.style.visibility = '';
    }
    if (plain) {
      plain.draw(ctx, this.scene({ ...view, paper: this.desk(light, night, 1) }));
      if (this.leaving) this.thin(this.dull());
    }
    this.crown(paper);
    this.over?.(ctx, this);
  }
  /* 위의 판에 그린 것을 옅게 해 밑의 판이 비쳐 보이게 한다 */
  thin(a) {
    const { ctx, w, h } = this;
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = `rgba(0,0,0,${a})`;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  /* 휴대폰에서 모형 위에 바로 놓이는 머리줄의 띠. 글자가 지도 선이나 밝은 동네와 겹쳐 읽히지 않는 일이 없게 */
  crown([r, g, b]) {
    if (this.brow < 2) return;
    const { ctx, w, brow } = this, fade = ctx.createLinearGradient(0, 0, 0, brow);
    for (const [at, a] of [[0, .97], [.52, .86], [1, 0]]) fade.addColorStop(at, `rgba(${r},${g},${b},${a})`);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w, brow);
  }
  /* 동네의 가까운 그림이 덧대어진 정도 */
  closeness({ cam, d }) { return this.sets.length ? ease(62, 104, cam.k * d) : 0; }
  /* 불이 여럿 켜지면 눈이 부시지 않게 노출을 낮춘다 */
  exposure(lamp) {
    const sum = Object.values(lamp).reduce((a, b) => a + b, 0);
    return sum > 1.5 ? 1.5 / sum * (1 + (sum - 1.5) * .06) : 1;
  }
  /* 그래픽 카드를 못 쓸 때 plain에 건네는 장면 */
  scene(view) {
    const { w, h, cam, night, lamp, paper } = view, towns = this.sets.map(a => ({ name: a, tile: NEAR[a] }));
    const put = (x, y) => project(view, x, y);
    return { w, h, scale: cam.k, put, paper, all: ALL, towns, close: this.closeness(view), night, lamp, open: this.exposure(lamp) };
  }
  /* 그림에서 지금 보이는 네모(0에서 1). cover의 동네들이 빈틈없이 덮는 쪽은 잘라 낸다 */
  part(t, view, cover = []) {
    const W = t.span * view.cam.k, H = W / t.ratio, [x, y] = project(view, t.x, t.y);
    const p = [(W / 2 - x) / W, (H / 2 - y) / H, (view.w - x + W / 2) / W, (view.h - y + H / 2) / H].map(unit);
    const trim = ({ x: ox, y: oy, span, ratio }) => {
      const a = .445 * span / t.span, b = a * t.ratio / ratio, u = (ox - t.x) / t.span + .5, v = (t.y - oy) * SIN * t.ratio / t.span + .5;
      const c = [u - a, v - b, u + a, v + b];
      for (const [i, j] of [[0, 1], [1, 0]]) {
        if (c[j] > p[j] || c[j + 2] < p[j + 2]) continue;
        if (c[i] <= p[i]) p[i] = Math.max(p[i], c[i + 2]);
        if (c[i + 2] >= p[i + 2]) p[i + 2] = Math.min(p[i + 2], c[i]);
      }
    };
    /* 하나를 잘라 내면 다른 하나가 마저 덮기도 해서 두 번 본다 */
    for (const o of [...cover, ...cover]) trim(o);
    return p[2] - p[0] > .001 && p[3] - p[1] > .001 ? p : null;
  }
  /* 해를 비추고 화면에 놓는다. into가 있으면 화면 대신 그 2D 캔버스에 또렷하게 그리고, 못 그렸으면 거짓을 돌려준다 */
  glow(view, { moving = false, into = null } = {}) {
    const { gpu, under, all } = this, W = Math.round(view.w * view.d), H = Math.round(view.h * view.d);
    const close = this.closeness(view), came = o => (into ? 1 : o.f), dark = this.nightAll?.t ? came(this.nightAll) : 0;
    const towns = this.sets.slice(0, 3).map(a => {
      const n = this.near[a], t = NEAR[a];
      return { n, tile: t, seen: Boolean(close && this.part(t, view)), full: close === 1 && n?.set && came(n) === 1 };
    });
    /* 다 저문 밤에는 해를 비추지 않는다 */
    const day = view.night * dark < .996, jobs = [], cover = i => towns.slice(i).filter(t => t.full).map(t => t.tile);
    const add = (set, t, i) => {
      const part = set && this.part(t, view, cover(i));
      if (part) jobs.push([set, part]);
    };
    if (day) add(all, ALL, 0);
    if (day && close) towns.forEach((t, i) => add(t.n?.set, t.tile, i + 1));
    this.shineAll(jobs, view, into ? 'still' : moving ? 'moving' : 'rest');

    const box = t => [t.x, t.y, t.span, t.span / t.ratio], far = [1e6, 1e6, 1, 1], three = f => [0, 1, 2].map(i => f(towns[i]));
    const [K0, K1, K2] = three(t => t?.n?.set?.lit?.t), [M0, M1, M2] = three(t => t?.n?.dark?.t), [L0, L1, L2] = this.lamps?.maps || [];
    const bright = this.exposure(view.lamp) * view.night, { cam, at, d } = view;
    const values = {
      A: all?.lit?.t, N: this.nightAll?.t, L0, L1, L2, K0, K1, K2, M0, M1, M2,
      view: [W, H], cam: [cam.x, cam.y, cam.k * d, view.w * at[0] * d], aty: view.h * at[1] * d,
      boxA: box(ALL), box: three(t => (t ? box(t.tile) : far)).flat(),
      desk: view.paper.map(v => v / 255), warm: WARM, night: view.night, hasN: dark, fade: all?.lit ? came(all) : 0,
      lamp: AREAS.map(a => view.lamp[a] * bright),
      near: three(t => (day && t?.seen && t.n?.set?.lit ? close * came(t.n) : 0)),
      nearN: three(t => (t?.seen && t.n?.dark?.t ? close * view.night * came(t.n.dark) : 0)),
    };
    if (into) return gpu.copyTo(into, W, H, values);
    if (under.width !== W || under.height !== H) Object.assign(under, { width: W, height: H });
    gpu.draw('put', null, W, H, values);
    return true;
  }
  /* 보이는 벌마다 해를 비춘다 */
  shineAll(jobs, { light, wet }, how) {
    const { gpu, all } = this, q = how === 'moving' ? GRADE[this.grade] : { ...FINE, wide: this.grade ? .5 : FINE.wide };
    const key = [...light.dir, light.sky[0], light.sky[2], light.soft, light.white, wet].map(v => v.toFixed(4)).join();
    const shine = ([set, part]) => gpu.shine(set, all, light, part, { ...q, key, wet });
    if (how === 'still') return jobs.forEach(shine);
    this.lately = false;
    /* 느린 기기에서는 멈춘 뒤의 또렷한 그림도 한 벌씩 나눠 그려 손이 멈추지 않게 한다 */
    if (how === 'rest' && this.grade) {
      if (jobs.some(shine)) this.rest(30);
      return undefined;
    }
    if (q.turns && jobs.length > 1 && jobs.every(([set]) => set.lit)) {
      this.beat = ((this.beat || 0) + 1) % jobs.length;
      this.lately = shine(jobs[this.beat]);
      return undefined;
    }
    for (const j of jobs) this.lately = shine(j) || this.lately;
    return undefined;
  }

  /* ---------- 사진 한 장 ---------- */
  /* 그 시각의 모형을 pts가 모두 보이게 맞춰 w×h 픽셀로 그린다. put은 그 그림 안의 픽셀 자리를 돌려준다.
     화면의 카메라와 시각은 건드리지 않는다 */
  async still({ w, h, pts, pad = [0, 0, 0, 0], max = 150, minute = this.minuteTo }) {
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    canvas.width = w;
    canvas.height = h;
    const sky = sunAt(this.date, minute), light = lightAt(sky, this.cloudTo), night = this.dusk(minute, sky);
    const base = { w, h, d: 1, ...enclose(pts, pad, max, w, h), night, lamp: this.lampTo, wet: this.wetTo, light };
    const until = async (ready, tries = 160) => { for (let n = 0; n < tries && !ready(); n += 1) await wait(50); };
    const sunny = () => this.stocked(night > .004);
    this.ahead(minute);
    /* 해 비추는 모형의 그림이 오는 중이면 1초까지 기다려 보고, 안 오면 흐린 날 모형으로 그린다 */
    await until(() => !this.gpu || sunny(), this.plain ? 20 : 160);
    /* 기다리는 사이에 그래픽을 잃거나 되찾으면 그쪽 그림으로 다시 맞춘다 */
    for (let n = 0, broken = false; n < 3; n += 1) {
      const { plain } = this, bright = !broken && (!plain || sunny());
      if (bright) {
        if (this.glow({ ...base, paper: this.desk(light, night, 0) }, { into: ctx })) break;
        broken = true;
        this.goPlain();
        continue;
      }
      const scene = this.scene({ ...base, paper: this.desk(light, night, 1) });
      await until(() => plain !== this.plain || plain.ready(scene));
      if (plain !== this.plain) continue;
      plain.draw(ctx, scene);
      break;
    }
    const { cam, at } = base;
    return { canvas, put: (x, y, z = 0) => project({ w, h, cam, at }, x, y, z) };
  }
}
