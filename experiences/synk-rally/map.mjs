// 끝 장면의 지도. 달린 길이 실땀 한 줄로 놓이고, 알아들은 자리마다 등이 켜지며 그 둘레의 동네가 환해진다. 놓친 자리는 어두운 채로 남는다. 두 옷이 함께 쓴다.
import { clamp, mix, smooth } from './road.mjs';
import { get } from './view/art.mjs';

export const W = 10.3, H = 13.3, OFF = 0.15;          // 구운 지도의 크기(판 단위)와 가장자리
// 길이 지나는 자리. 판의 왼쪽 위가 0,0이고 blender/map.py의 산과 다리와 집을 피해 간다
export const WAY = {
  namsan: [[4.05, 2.95], [3.0, 3.42], [2.12, 3.98], [1.78, 4.5], [2.75, 5.02], [4.05, 4.62], [5.2, 4.95], [6.7, 5.0], [7.62, 4.82], [8.02, 4.42]],
  tunnel: [[8.02, 4.52], [8.02, 3.30]],
  bridge: [[8.46, 5.0], [8.03, 7.62]],
  river: [[7.95, 7.95], [6.9, 8.28], [5.35, 8.06], [3.9, 8.22], [2.5, 8.02], [1.62, 8.3]],
  town: [[1.42, 8.8], [1.42, 9.75], [2.2, 10.05], [3.5, 10.02], [4.75, 10.32], [6.1, 10.42], [7.5, 10.36], [8.55, 10.78], [8.72, 11.5], [8.35, 12.0]],
};
/** 지도 그림 한 장. 지금 기다리는 것은 이것뿐이니 앞줄에 세운다. 끝내 못 받으면 null이고, 그 그림 없이 그린다 */
const image = (n, base) => get(`map-${n}.webp`, async (r) => createImageBitmap(await r.blob()), base, 'high').catch(() => null);

/** 점들을 지나는 매끈한 줄을 고른 걸음으로 자른다 */
export function trace(points, n) {
  const at = (i) => points[clamp(i, 0, points.length - 1)], raw = []; for (let i = 0; i < points.length - 1; i++) for (let j = 0; j < 24; j++) { const t = j / 24, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; raw.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t))); } raw.push(points.at(-1));
  const L = [0]; for (let i = 1; i < raw.length; i++) L.push(L[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1])); const out = []; let k = 0;
  for (let i = 0; i <= n; i++) { const want = (L.at(-1) * i) / n; while (k < L.length - 2 && L[k + 1] < want) k++; const t = (want - L[k]) / (L[k + 1] - L[k] || 1); out.push([mix(raw[k][0], raw[k + 1][0], t), mix(raw[k][1], raw[k + 1][1], t)]); } return Object.assign(out, { long: L.at(-1) });
}
/** 한 바퀴를 지도 위의 땀으로 옮긴다. 왼쪽으로 꺾은 말은 줄도 왼쪽으로 불룩하다. */
export function sew(lap) {
  const parts = [], dash = 0.34;
  for (const z of lap.zones) {
    const mine = lap.parts.filter((p) => p.zoneId === z.id || lap.calls[p.call].zone === z.id); if (!mine.length) continue; const line = trace(WAY[z.id], 240), per = 240 / mine.length;
    mine.forEach((p, i) => {
      const a = per * i, b = per * (i + 1), far = (line.long * per) / 240, n = Math.max(z.id === 'tunnel' ? 1 : 2, Math.round(far / dash)), pts = [], room = z.id === 'tunnel' || z.id === 'bridge' ? 0.10 : 0.17;
      const point = (t) => { const f = mix(a, b, t), j = Math.min(239, Math.floor(f)), q = f - j, A = line[j], B = line[j + 1], dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, bump = p.kind === 'turn' ? Math.sin(Math.PI * t) ** 2 * room * p.dir : p.kind === 'fork' ? Math.sin(Math.PI * t) ** 2 * room * p.dir : p.kind === 'slow' ? Math.sin(t * Math.PI * 4) * room * 0.42 : 0; return [mix(A[0], B[0], q) - (dy / l) * bump, mix(A[1], B[1], q) + (dx / l) * bump, 0]; };
      for (let k = 0; k < n; k++) { const m = point((k + 0.5) / n), u = point((k + 0.42) / n), v = point((k + 0.58) / n); m[2] = Math.atan2(v[1] - u[1], v[0] - u[0]); pts.push(m); }
      parts.push({ part: p, pts, lamp: point(z.id === 'tunnel' ? 0.5 : 0.96), fine: Array.from({ length: 13 }, (_, k) => point(k / 12)) });
    });
  }
  return parts;
}

/** 지도 한 장을 그리는 그림판. 옷마다 다른 것: 그림이 있는 자리(base), 켜진 길의 땀을 따로 두는가(gold), 빛무리의 색(halo), 등의 크기(lamp), 꺼진 땀의 진하기(faint) */
export function chart(board, { lap, g, calm = false, base, gold = false, halo = [255, 190, 110], lamp = 0.52, faint = 0.42, ready = () => {} }) {
  const cv = board.querySelector('canvas'), x = cv.getContext('2d'), rows = sew(lap), level = rows.map((r) => g.result[r.part.index].level), glow = rows.map(() => 0), pop = rows.map(() => 9), X = (v) => (v + OFF) * k, pins = document.createElement('div');
  let im = null, k = 0, dpr = 1, mask = null, lit = null, hot = -1, passed = -1, gone = false, last = null; Promise.all(['night', 'lit', 'on', 'off', 'stitch', 'car', ...(gold ? ['gold'] : [])].map((n) => image(n, base))).then((a) => { if (gone) return a.forEach((q) => q?.close()); im = a; ready(); });
  /** at: 몇 번째 자리까지 놓였나  full: 모두 켠 판에서 지도 전체가 환해지는 정도(0..1) */
  function paint(at, full = 0) {
    last = [at, full]; if (!mask) return; const [night, day, on, off, stitch, token, thread] = im, w = cv.width, h = cv.height; x.clearRect(0, 0, w, h); x.globalAlpha = 1; if (night) x.drawImage(night, 0, 0, w, h);
    // 등 둘레만 환한 지도가 드러난다
    const m = mask.getContext('2d'), s = mask.width / W; m.clearRect(0, 0, mask.width, mask.height); m.globalCompositeOperation = 'lighter'; rows.forEach((r, i) => { if (glow[i] <= 0.01) return; for (const q of [r.fine[2], r.fine[7], r.fine[11]]) { const R = 1.5 * s * (0.55 + 0.45 * glow[i]), cx = (q[0] + OFF) * s, cy = (q[1] + OFF) * s, gr = m.createRadialGradient(cx, cy, 0, cx, cy, R), a = 0.42 * glow[i]; gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.5, `rgba(255,255,255,${a * 0.5})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); m.fillStyle = gr; m.fillRect(cx - R, cy - R, R * 2, R * 2); } });
    if (full > 0) { m.globalCompositeOperation = 'lighter'; m.fillStyle = `rgba(255,255,255,${0.95 * full})`; m.fillRect(0, 0, mask.width, mask.height); }
    if (day) { const c = lit.getContext('2d'); c.globalCompositeOperation = 'copy'; c.imageSmoothingQuality = 'high'; c.drawImage(mask, 0, 0, w, h); c.globalCompositeOperation = 'source-in'; c.drawImage(day, 0, 0, w, h); x.drawImage(lit, 0, 0); }
    // 실땀과 종이등
    rows.forEach((r, i) => { const inTunnel = lap.calls[r.part.call].zone === 'tunnel'; for (const [j, [px, py, a]] of r.pts.entries()) { const run = at - i - (j + 0.5) / r.pts.length; if (run < 0) continue; const e = calm ? 1 : Math.min(1, run * 9), ok = level[i] > 0.3, thread_ = (ok && thread) || stitch; x.save(); x.translate(X(px), X(py)); x.rotate(a); x.globalAlpha = (ok ? 1 : faint) * e; const L = (inTunnel ? 0.30 : 0.34) * k, q = thread_ ? (thread_.height / thread_.width) * L : L * 0.16, y = -q / 2 - (1 - e) * 5 * dpr; if (!ok) x.filter = 'brightness(.55) saturate(.6)'; if (thread_) x.drawImage(thread_, -L / 2, y, L, q); else { x.fillStyle = '#f2dcb4'; x.fillRect(-L * 0.36, y, L * 0.72, q); } x.restore(); } });
    rows.forEach((r, i) => { const [px, py] = r.lamp, ok = glow[i], b = pop[i] < 1.2 ? 1 + Math.exp(-pop[i] * 5) * Math.sin(pop[i] * 17) * 0.42 : 1, z = lamp * k * b * (i === hot ? 1.18 : 1), im_ = ok > 0.3 ? on ?? off : off ?? on, q = im_ ? (im_.height / im_.width) * z : z; if (at < i + 0.8) return; if (ok > 0.05) { const R = 0.62 * k * (lamp / 0.52), gr = x.createRadialGradient(X(px), X(py), 0, X(px), X(py), R); gr.addColorStop(0, `rgba(${halo},${0.5 * ok})`); gr.addColorStop(1, `rgba(${halo},0)`); x.globalCompositeOperation = 'lighter'; x.fillStyle = gr; x.fillRect(X(px) - R, X(py) - R, R * 2, R * 2); x.globalCompositeOperation = 'source-over'; } if (im_) x.drawImage(im_, X(px) - z / 2, X(py) - q * 0.62, z, q); else { x.fillStyle = ok > 0.3 ? '#ffc27a' : '#566088'; x.beginPath(); x.arc(X(px), X(py) - q * 0.12, z * 0.34, 0, 7); x.fill(); } });
    if (token && at < rows.length) { const i = clamp(Math.floor(at), 0, rows.length - 1), f = (at - i) * 12, j = Math.min(11, Math.floor(f)), A = rows[i].fine[j], B = rows[i].fine[j + 1], t = f - j, z = 0.78 * k, q = (token.height / token.width) * z, flip = B[0] < A[0] ? -1 : 1; if (lap.calls[rows[i].part.call].zone !== 'tunnel') { x.save(); x.translate(X(mix(A[0], B[0], t)), X(mix(A[1], B[1], t)) - Math.abs(Math.sin(at * 9)) * 2.5 * dpr); x.scale(flip, 1); x.drawImage(token, -z / 2, -q * 0.78, z, q); x.restore(); } }
  }
  // 글쇠로도 등을 고른다. 등마다 보이지 않는 단추를 겹쳐 두고, 지도에는 Tab 한 번에 서서 화살표로 옆의 등으로 간다. 처음에는 꺼진 등 가운데 첫째에 선다
  const reach = (i) => { for (const [j, b] of [...pins.children].entries()) b.tabIndex = i === j ? 0 : -1; }; pins.inert = true; pins.setAttribute('role', 'group');
  return {
    rows, level, pins, paint, get im() { return im; }, get passed() { return passed; },
    /** 그림을 끝내 못 받으면 땀과 등만 놓는다. 뒤늦게 온 그림은 온 때 끼운다 */
    bare() { im = []; },
    /** 등마다 단추를 겹친다. name(i)는 읽어 줄 이름, ask(i)는 고르면 할 일. pin은 옷이 정한 이름표 */
    names(label, name, pin, ask) {
      pins.setAttribute('aria-label', label); board.append(pins); for (const [i, r] of rows.entries()) {
        const b = document.createElement('button'); b.type = 'button'; b.lang = 'ko'; b.className = pin; b.setAttribute('aria-label', name(i)); b.style.left = `${((r.lamp[0] + OFF) / W) * 100}%`; b.style.top = `${((r.lamp[1] + OFF - 0.07) / H) * 100}%`; pins.append(b);
        b.addEventListener('click', () => ask(i)); b.addEventListener('keydown', (e) => { const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: rows.length - 1 }[e.code]; if (to === undefined) return; e.preventDefault(); const j = clamp(to, 0, rows.length - 1); reach(j); pins.children[j].focus(); });
      }
      reach(Math.max(0, level.findIndex((v) => !(v > 0.3)))); cv.addEventListener('pointerdown', (e) => { if (!pins.inert) e.stopPropagation(); }); cv.addEventListener('click', (e) => { if (pins.inert) return; const r = cv.getBoundingClientRect(), u = ((e.clientX - r.left) / r.width) * W - OFF, v = ((e.clientY - r.top) / r.height) * H - OFF; let best = -1, near = 0.85; rows.forEach((q, i) => { const d = Math.hypot(q.lamp[0] - u, q.lamp[1] + 0.1 - v); if (d < near) { near = d; best = i; } }); if (best >= 0) ask(best); });
    },
    /** 고른 등은 조금 커진다 */
    pick(i) { hot = i; pop[i] = 0; reach(i); },
    /** 놓쳤던 등을 켠다 */
    mend(i, v = 0.6) { level[i] = Math.max(level[i], v); pop[i] = 0; },
    /** 폭을 w 화소로 맞춘다. 크기가 바뀌면 그림판이 비니, 곧바로 다시 그려 빈 지도가 나가지 않게 한다 */
    fit(w) { dpr = Math.min(2, globalThis.devicePixelRatio || 1); cv.style.width = `${w}px`; cv.style.height = `${(w * H) / W}px`; cv.width = Math.round(w * dpr); cv.height = Math.round((w * dpr * H) / W); k = cv.width / W; mask = new OffscreenCanvas(Math.round(cv.width / 4), Math.round(cv.height / 4)); lit = new OffscreenCanvas(cv.width, cv.height); if (last) paint(...last); },
    /** 땀이 at번째 자리까지 놓였다. 등이 서는 자리마다 hit(i, 알아들었나, 몇 번째 불인가)를 부른다. 아직 움직이는 것이 있으면 true */
    run(at, dt, hit) {
      for (let i = passed + 1; i < rows.length && at >= i + 0.92; i++) { passed = i; pop[i] = 0; const ok = level[i] > 0.3; hit(i, ok, ok ? rows.slice(0, i).filter((_, j) => level[j] > 0.3).length : 0); }
      let moving = at < rows.length; rows.forEach((_, i) => { const want = i <= passed && level[i] > 0.3 ? level[i] : 0; if (Math.abs(glow[i] - want) > 0.004) { glow[i] += (want - glow[i]) * (1 - Math.exp(-dt / 0.22)); moving = true; } if (pop[i] < 1.2) { pop[i] += dt; moving = true; } }); return moving;
    },
    close() { gone = true; im?.forEach((q) => q?.close()); im = last = null; },
  };
}
