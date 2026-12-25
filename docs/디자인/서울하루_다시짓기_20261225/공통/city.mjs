/* 종이 서울. 블렌더로 구운 낮 스물아홉 장, 밤 한 장, 동네 불 아홉 장을 겹쳐 시각과 불빛을 바꾼다.
   전체 그림은 가로 36킬로미터를 담고, 다가가면 동네마다 9킬로미터짜리 그림이 덧대어진다. 지도처럼 평행 투영이라 자리가 어긋나지 않는다 */
const KX = 88.2, KY = 110.98, W0 = 126.84, S0 = 37.455, FW = 28.665, FH = 23.3058, UP = 50 * Math.PI / 180, SIN = Math.sin(UP), COS = Math.cos(UP);
export const km = (lon, lat) => [(lon - W0) * KX, (lat - S0) * KY];
const ALL = { x: FW / 2, y: FH / 2 + .55, span: 36, ratio: 4 / 3 }, tile = (lon, lat) => { const [x, y] = km(lon, lat); return { x, y, span: 9, ratio: 1.25 }; };
const NEAR = { jongno: tile(126.9835, 37.5735), seochon: tile(126.9700, 37.5770), euljiro: tile(126.9930, 37.5620), seongsu: tile(127.0480, 37.5420), hongdae: tile(126.9130, 37.5560), hannam: tile(126.9900, 37.5320), gangnam: tile(127.0440, 37.5180), jamsil: tile(127.1080, 37.5150), yeouido: tile(126.9260, 37.5260) };
/* 동네 불이 놓인 자리 */
export const LAMP = { jongno: [126.9830, 37.5775], seochon: [126.9665, 37.5800], euljiro: [126.9900, 37.5630], seongsu: [127.0500, 37.5440], hongdae: [126.9170, 37.5570], hannam: [126.9930, 37.5345], gangnam: [127.0480, 37.5140], jamsil: [127.1080, 37.5145], yeouido: [126.9290, 37.5260] };
const times = (a, b, step) => Array.from({ length: Math.round((b - a) / step) + 1 }, (_, i) => a + i * step), FAR_T = times(480, 1040, 20), NEAR_T = times(480, 1040, 40);
const base = new URL('../모형/그림/', import.meta.url), mix = (a, b, f) => a + (b - a) * f, soft = (a, b, x) => { const f = Math.max(0, Math.min(1, (x - a) / (b - a))); return f * f * (3 - 2 * f); };

/* 구운 그림을 불러 두는 곳. 움직일 때 쓸 작은 것과 멈췄을 때 쓸 큰 것을 나눠 푼다 */
class Frames {
  constructor(done) { this.kept = new Map(); this.done = done; this.wait = []; this.busy = 0; }
  key(name, small) { return small ? `${name}~` : name; }
  get(name) { return this.kept.get(name)?.pic || this.kept.get(`${name}~`)?.pic || null; }
  has(name, small) { return this.kept.has(this.key(name, small)); }
  load(name, { small = 0, soon = false } = {}) { const k = this.key(name, small); if (this.kept.has(k)) return this.kept.get(k).done; const o = { pic: null }; o.done = new Promise(ok => { o.ok = ok; }); this.kept.set(k, o); const job = { name, small, o }; soon ? this.wait.unshift(job) : this.wait.push(job); this.next(); return o.done; }
  next() { while (this.busy < 4 && this.wait.length) { const { name, small, o } = this.wait.shift(); this.busy += 1; this.open(name, small).then(p => { o.pic = p; this.done(); }).catch(() => {}).finally(() => { this.busy -= 1; o.ok(); this.next(); }); } }
  async open(name, small) { const r = await fetch(new URL(`${name}.webp`, base)); if (!r.ok) throw Error(name); const b = await r.blob(); return small ? createImageBitmap(b, { resizeWidth: small, resizeQuality: 'high' }) : createImageBitmap(b); }
  drop(keep) { for (const [k, o] of this.kept) if (!keep(k)) { o.pic?.close?.(); this.kept.delete(k); } }
}

export class City {
  constructor(canvas, { calm = false, phone = false } = {}) {
    Object.assign(this, { canvas, calm, phone, ctx: canvas.getContext('2d', { alpha: false }), minute: 600, minuteTo: 600, shown: 600, pace: 9, near: NEAR_T, quick: phone ? [1000, 900] : [1500, 1300], night: 0, nightTo: null, lamp: {}, lampTo: {}, cam: { x: 14.6, y: 11.2, k: 40 }, camTo: null, at: [.5, .5], atTo: [.5, .5], tone: null, sets: [], now: [], brow: 0, browTo: 0, over: null });
    for (const a in LAMP) this.lamp[a] = this.lampTo[a] = 0; this.frames = new Frames(() => this.go()); new ResizeObserver(() => this.size()).observe(canvas.parentElement);
  }
  async open(minute) {
    const [tone, spots] = await Promise.all(['tone', 'spots'].map(n => fetch(new URL(`${n}.json`, base)).then(r => r.json()))); this.tone = tone; this.spots = spots; this.minute = this.minuteTo = this.shown = minute; this.size(); const s = this.quick[0]; await this.frames.load(`all-${this.close(FAR_T, minute)}`, { small: s, soon: true });
    [...FAR_T].sort((a, b) => Math.abs(a - minute) - Math.abs(b - minute)).forEach(t => this.frames.load(`all-${t}`, { small: s })); this.frames.load('all-night', { small: s }); for (const a in LAMP) this.frames.load(`all-${a}`, { small: s });
    this.rest();
  }
  close(list, m) { return list.reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a); }
  /* 다가갈 동네의 그림을 미리 부른다. 그날 걸리는 시각의 것만 고르고, 휴대폰은 그만큼 더 크게 푼다 */
  prepare(areas, from = 480, to = 1380) { this.sets = areas.filter(a => NEAR[a]); const few = this.near.filter(t => t >= from - 50 && t <= to + 40), use = few.length ? few : this.near, wide = this.phone && this.sets.length < 3 ? 1300 : this.quick[1]; this.frames.drop(k => k.startsWith('all-') || this.sets.some(a => k.startsWith(`${a}-`))); for (const a of this.sets) for (const n of [...use, 'night']) this.frames.load(`${a}-${n}`, { small: wide }); }
  size() { const r = this.canvas.parentElement.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (!r.width) return; this.w = r.width; this.h = r.height; this.d = d; this.canvas.width = Math.round(r.width * d); this.canvas.height = Math.round(r.height * d); this.onsize?.(); this.paint(); }

  /* 자리: 킬로미터와 높이를 화면으로 */
  put(x, y, z = 0, c = this.cam, at = this.at) { return [this.w * at[0] + (x - c.x) * c.k, this.h * at[1] - ((y - c.y) * SIN + z * COS) * c.k]; }
  spot(id) { const [x, y, z] = this.spots[id]; return [x, y, z]; }
  look(x, y, k, at = this.atTo, now = false) { this.camTo = { x, y, k }; this.atTo = at; if (now || this.calm) { this.cam = { ...this.camTo }; this.at = [...at]; } this.go(); }
  /* 이 자리들이 모두 보이게. pad는 [위, 오른쪽, 아래, 왼쪽] 픽셀 */
  fit(pts, pad, max, now) { const q = pts.map(([x, y, z]) => [x, y * SIN + z * COS]), xs = q.map(p => p[0]), ys = q.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), [t, r, b, l] = pad, k = Math.min(max, (this.w - l - r) / Math.max(.6, x1 - x0), (this.h - t - b) / Math.max(.5, y1 - y0)); this.look((x0 + x1) / 2, (y0 + y1) / 2 / SIN, k, [(l + (this.w - l - r) / 2) / this.w, (t + (this.h - t - b) / 2) / this.h], now); }
  /* 시각. pace가 클수록 빨리 따라간다 */
  time(m, now = false, pace = 9) { this.minuteTo = m; this.pace = pace; if (now || this.calm) this.minute = this.shown = m; this.go(); }
  dark(v, now = false) { this.nightTo = v; if (now) this.night = v ?? this.dusk(this.minuteTo); this.go(); }
  dusk(m) { return m > 1000 ? soft(1040, 1088, m) : 1 - soft(430, 478, m); }
  light(levels) { for (const a in LAMP) this.lampTo[a] = levels[a] ?? 0; this.go(); }

  go() { if (this.on || !this.tone) return; this.on = true; let last = performance.now(); const step = now => {
    const dt = Math.min(.05, (now - last) / 1000); last = now; let more = false; const near = (o, k, to, rate, eps) => { const d = to - o[k]; if (Math.abs(d) < eps) { o[k] = to; return; } o[k] += d * (1 - Math.exp(-dt * rate)); more = true; };
    this.tick?.(dt) && (more = true); near(this, 'minute', this.minuteTo, this.pace, .3); const still = !this.held && !more; near(this, 'shown', still ? this.close(this.sets.length && this.cam.k * this.d > 80 ? this.near : FAR_T, this.minute) : this.minute, still ? 5 : 40, .3); near(this, 'brow', this.browTo, 4, .5); near(this, 'night', this.nightTo ?? this.dusk(this.minute), this.nightTo === null ? 5 : 3, .003); for (const a in LAMP) near(this.lamp, a, this.lampTo[a], 7, .004);
    if (this.camTo) { const r = this.fly || 3.2; near(this.cam, 'x', this.camTo.x, r, .002); near(this.cam, 'y', this.camTo.y, r, .002); const g = { v: Math.log(this.cam.k) }; near(g, 'v', Math.log(this.camTo.k), r, .0008); this.cam.k = Math.exp(g.v); near(this.at, 0, this.atTo[0], r, .0004); near(this.at, 1, this.atTo[1], r, .0004); }
    this.paint(); this.on = more; if (more) requestAnimationFrame(step); else this.rest(); }; requestAnimationFrame(step); }
  /* 멈추면 그 시각의 큰 그림으로 바꿔 또렷하게 */
  big(m, night) { return [night ? 'all-night' : `all-${this.close(FAR_T, m)}`, ...this.sets.map(a => night ? `${a}-night` : `${a}-${this.close(this.near, m)}`)]; }
  rest() { clearTimeout(this.sharp); this.sharp = setTimeout(() => { if (this.on) return; const big = this.now = this.big(this.minute, this.night > .5); this.frames.drop(k => k.endsWith('~') || big.includes(k)); for (const n of big) this.frames.load(n, { soon: true }); }, 160); }
  /* 갈 시각이 정해지면 그때의 큰 그림을 먼저 푼다. 다 가서 멈추는 순간 이미 또렷하다 */
  ahead(m) { const big = this.big(m, this.dusk(m) > .5); this.frames.drop(k => k.endsWith('~') || big.includes(k) || this.now.includes(k)); for (const n of big) this.frames.load(n, { soon: true }); }

  pair(list, m, name) { if (m <= list[0]) return [[list[0], 1]]; if (m >= list.at(-1)) return [[list.at(-1), 1]]; const i = list.findIndex(t => t > m) - 1, a = list[i], b = list[i + 1], ok = t => this.frames.get(`${name}-${t}`); if (ok(a) && ok(b)) return [[a, 1], [b, (m - a) / (b - a)]]; const have = list.filter(ok); return have.length ? [[this.close(have, m), 1]] : []; }
  lay(name, t, alpha, how = 'source-over') { const p = this.frames.get(name); if (!p || alpha <= .004) return; const { ctx } = this, w = t.span * this.cam.k, h = w / t.ratio, [x, y] = this.put(t.x, t.y); if (x + w / 2 < 0 || y + h / 2 < 0 || x - w / 2 > this.w || y - h / 2 > this.h) return; ctx.globalAlpha = Math.min(1, alpha); ctx.globalCompositeOperation = how; ctx.drawImage(p, x - w / 2, y - h / 2, w, h); }
  desk(m) { const [[a, ], b] = this.pair(FAR_T, m, 'all').length > 1 ? this.pair(FAR_T, m, 'all') : [this.pair(FAR_T, m, 'all')[0] || [this.close(FAR_T, m), 1], null], A = this.tone[`all-${a}`], B = b ? this.tone[`all-${b[0]}`] : A, f = b ? b[1] : 0, N = this.tone['all-night']; return A.map((v, i) => Math.round(mix(mix(v, B[i], f), N[i], this.night))); }
  /* 책상에 길게 누운 그림자가 그림 끝에서 뚝 끊기지 않게 가장자리를 책상 색으로 풀어 준다 */
  /* 하루 장면의 위쪽 띠. 머리줄 글자가 지도 선과 겹쳐 읽히지 않는 일이 없게 */
  shade([r, g, b]) { if (this.brow < 2) return; const { ctx, w, brow } = this, q = ctx.createLinearGradient(0, 0, 0, brow); q.addColorStop(0, `rgba(${r},${g},${b},.97)`); q.addColorStop(.52, `rgba(${r},${g},${b},.86)`); q.addColorStop(1, `rgba(${r},${g},${b},0)`); ctx.fillStyle = q; ctx.fillRect(0, 0, w, brow); }
  feather([r, g, b]) { const { ctx, cam, w, h } = this, W = ALL.span * cam.k, H = W / ALL.ratio, [x, y] = this.put(ALL.x, ALL.y), L = x - W / 2, R = x + W / 2, T = y - H / 2, f = 3.4 * cam.k, ink = a => `rgba(${r},${g},${b},${a})`, band = (x0, y0, x1, y1, box) => { const q = ctx.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, ink(1)); q.addColorStop(.35, ink(.62)); q.addColorStop(1, ink(0)); ctx.fillStyle = q; ctx.fillRect(...box); }; if (L > -f) band(L, 0, L + f, 0, [L - 1, T - 1, f + 1, H + 2]); if (R < w + f) band(R, 0, R - f, 0, [R - f, T - 1, f + 1, H + 2]); if (T > -f) band(0, T, 0, T + f * .7, [L - 1, T - 1, W + 2, f * .7 + 1]); const B = y + H / 2; if (B < h + f) band(0, B, 0, B - f * .8, [L - 1, B - f * .8, W + 2, f * .8 + 1]); }
  paint() {
    if (!this.tone || !this.w) return; const { ctx, d, shown: m, night: n, cam } = this, close = this.sets.length ? soft(62, 104, cam.k * d) : 0; ctx.setTransform(d, 0, 0, d, 0, 0); ctx.imageSmoothingQuality = 'high'; ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; const c = this.desk(m); ctx.fillStyle = `rgb(${c})`; ctx.fillRect(0, 0, this.w, this.h); this.paper = c;
    if (n < .996) { for (const [t, a] of this.pair(FAR_T, m, 'all')) this.lay(`all-${t}`, ALL, a); if (close) for (const s of this.sets) for (const [t, a] of this.pair(this.near, m, s)) this.lay(`${s}-${t}`, NEAR[s], a * close); }
    /* 불이 여럿 켜지면 눈이 부시지 않게 노출을 낮춘다 */
    const sum = Object.values(this.lamp).reduce((x, y) => x + y, 0), open = sum > 1.5 ? 1.5 / sum * (1 + (sum - 1.5) * .06) : 1;
    if (n > .004) { this.lay('all-night', ALL, n); for (const a in LAMP) this.lay(`all-${a}`, ALL, this.lamp[a] * n * open, 'lighter'); /* 가까운 밤은 먼 그림을 덮는다. 동네가 여럿이면 서로 밝은 쪽을 살린다 */ if (close) { for (const s of this.sets) this.lay(`${s}-night`, NEAR[s], n * close); if (this.sets.length > 1) for (const s of this.sets) this.lay(`${s}-night`, NEAR[s], n * close, 'lighten'); } }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; this.feather(c); this.shade(c); this.over?.(ctx, this);
  }
}
