// 무대를 그린다. 구운 조명 그림을 더해 공연장을 켜고, 종이에 잉크를 찍고, 길 위에 젤리를 놓는다. 무엇이 일어났는지는 모르고 시키는 대로만 그린다.
import { fit, project, ROAD } from './camera.mjs';
import { grab } from './grab.mjs';
import { FULL_VERT, PACK_FRAG, STAGE_FRAG, PAD_VERT, PAD_FRAG, FLY_VERT, FLY_FRAG } from './shader.mjs';

/** 첫 그림에 드는 그림의 이름 */
export const pictures = (tall) => [...PLATES.map((n) => `${tall ? 'tall' : 'wide'}-${n}.webp`), 'jelly.webp', 'grain.webp'];
const PLATES = ['amb', 'key', 'slit', 'up1', 'up2', 'up3', 'up4', 'box', 'sky1', 'sky2', 'fog1', 'fog2', 'mask'], FONT = '"SUIT","Pretendard",sans-serif', EM = 108, CELL = 136, PAGE = [4096, 3264];
const ANGLES = [36, 31, 27, 23], clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/** 귀가 둥근 칸 하나. 오래된 브라우저에도 있는 그리기만 쓴다 */
const chip = (x, l, t, r, b, c) => { x.beginPath(); x.moveTo(l + c, t); x.arcTo(r, t, r, b, c); x.arcTo(r, b, l, b, c); x.arcTo(l, b, l, t, c); x.arcTo(l, t, r, t, c); x.fill(); };

/** 줄 한 줄을 종이에 앉힌다. 줄마다 너비를 꽉 채워 활자 포스터처럼 짜고, 높이가 모자라 너비가 남으면 뜻과 같은 왼쪽 선에서 시작한다. rows: [[글자 번호, …], …] */
export function setType(rows, chars, words, W, H, { pad = .05, lead = .055, most = 1.0 } = {}) {
  const box = { x: W * pad, y: H * pad * 1.1, w: W * (1 - pad * 2), h: H * (1 - pad * 2.6) }, adv = .905, gapw = .30;
  const len = rows.map((r) => r.reduce((a, i, k) => a + adv + (k && words[i] !== words[r[k - 1]] ? gapw : 0), 0)), n = rows.length;
  let size = len.map((l) => box.w / l); const cap = Math.min(...size) * 1.75; size = size.map((s) => Math.min(s, cap, box.h * most));
  const tall = size.reduce((a, s) => a + s * .93, 0) + box.h * lead * (n - 1), k = Math.min(1, box.h / tall); size = size.map((s) => s * k);
  let y = box.y + (box.h - Math.min(box.h, tall * k)) * .5; const out = [];
  rows.forEach((r, j) => { const s = size[j]; let x = box.x; r.forEach((i, m) => { if (m && words[i] !== words[r[m - 1]]) x += gapw * s; out.push({ i, ch: chars[i], x, y, w: adv * s, h: s * .93, size: s }); x += adv * s; }); y += s * .93 + box.h * lead * k; });
  return out;
}

export async function createStage(canvas, { art, info, calm = false }) {
  const gl = canvas.getContext('webgl2', { alpha: true /* 투명도 칸을 젤리와 종이의 자리로 쓰고, 다 그린 뒤 1로 되돌린다 */, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }); if (!gl) return null;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const program = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); } gl.bindAttribLocation(p, 0, 'aAt'); gl.linkProgram(p); return p; };
  const parts = { pack: program(FULL_VERT, PACK_FRAG), stage: program(FULL_VERT, STAGE_FRAG), pad: program(PAD_VERT, PAD_FRAG), fly: program(FLY_VERT, FLY_FRAG) }, at = {};
  for (const [k, p] of Object.entries(parts)) { if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const log = gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p); throw new Error(`${k} 셰이더: ${log}`); } at[k] = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i += 1) { const u = gl.getActiveUniform(p, i).name; at[k][u.replace('[0]', '')] = gl.getUniformLocation(p, u); } }
  const quad = gl.createVertexArray(); gl.bindVertexArray(quad); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const strip = gl.createVertexArray(); gl.bindVertexArray(strip); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: 16 }, (_, j) => [-1, j, 1, j]).flat()), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(quad);
  const draw = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4), sampler = (target, min, wrap = gl.CLAMP_TO_EDGE) => { gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, min === gl.NEAREST ? gl.NEAREST : gl.LINEAR); gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap); };
  const picture = (name) => grab(new URL(name, art), async (r) => createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  const gray = (bmp, mip = false, wrap) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, bmp); if (mip) gl.generateMipmap(gl.TEXTURE_2D); sampler(gl.TEXTURE_2D, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, wrap); return t; };

  // ── 구운 그림 ──
  const views = {}, coming = {}; let view = null, sizing = 0, frame = null, size = [0, 0], dpr = 1, plain = 1;
  async function loadView(name) {
    const bmps = await Promise.all(PLATES.map((n) => picture(`${name}-${n}.webp`))), w = bmps[0].width, h = bmps[0].height, src = bmps.map((b) => { const t = gray(b); b.close(); return t; }), fbo = gl.createFramebuffer(), blank = src[12], packs = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 12, 10], [11, 11, 11, 11]].map((set) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); sampler(gl.TEXTURE_2D, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.useProgram(parts.pack); set.forEach((s, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, src[s] ?? blank); gl.uniform1i(at.pack[`u${i}`], i); }); gl.uniform2f(at.pack.uSize, w, h); gl.bindVertexArray(quad); draw(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); sampler(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR); return t;
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fbo); src.forEach((t) => gl.deleteTexture(t)); views[name] = { packs, peak: PLATES.slice(0, 12).map((n) => info[name][n]) }; return views[name];
  }
  const jellyBmp = await picture('jelly.webp'), J = info.jelly, jelly = gl.createTexture(); {
    // 회색으로 줄지어 담은 네 갈래(위의 빛, 뒤의 빛, 가림, 밑빛)를 한 장의 네 색으로 모은다
    const c = document.createElement('canvas'); c.width = J.w; c.height = J.h; const x = c.getContext('2d', { willReadFrequently: true }), all = new Uint8Array(J.w * J.h * 4 * J.rows);
    for (let r = 0; r < J.rows; r += 1) for (let k = 0; k < 4; k += 1) { x.drawImage(jellyBmp, k * J.w, r * J.h, J.w, J.h, 0, 0, J.w, J.h); const d = x.getImageData(0, 0, J.w, J.h).data, o = r * J.w * J.h * 4; for (let i = 0; i < J.w * J.h; i += 1) all[o + i * 4 + k] = d[i * 4]; }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, jelly); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, J.w, J.h, J.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, all); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); sampler(gl.TEXTURE_2D_ARRAY, gl.LINEAR_MIPMAP_LINEAR); jellyBmp.close();
  }
  const grain = gray(await picture('grain.webp'), true, gl.REPEAT);

  // ── 글자판: 젤리 속의 글자 ──
  const labels = new Map(), labelTex = gl.createTexture(), page = document.createElement('canvas'); page.width = PAGE[0]; page.height = PAGE[1]; const pen = page.getContext('2d'); let px = 0, py = 0; pen.fillStyle = '#000'; pen.fillRect(0, 0, ...PAGE);
  gl.bindTexture(gl.TEXTURE_2D, labelTex); gl.texStorage2D(gl.TEXTURE_2D, 5, gl.R8, ...PAGE); sampler(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR);
  function write(texts) {
    let fresh = false;
    for (const s of new Set(texts)) {
      // 네 글자가 넘는 낱말은 두 줄로 쌓는다(글 안의 줄바꿈). 한 칸에 절반 크기로 두 줄을 넣는다
      if (!s || labels.has(s)) continue; const gap = s === '▭' /* 말이 들어올 빈칸 */, rows = gap ? [[['', 2.3]]] : s.split('\n').map((r) => [...r].map((ch) => [ch, (ch === ' ' ? .30 : .905) / (s.includes('\n') ? 2 : 1)])), size = rows.length > 1 ? EM / 2 : EM, longs = rows.map((r) => r.reduce((a, b) => a + b[1], 0)), long = Math.max(...longs), w = Math.ceil(EM * long + CELL - EM * .905); if (px + w > PAGE[0]) { px = 0; py += CELL; } if (py + CELL > PAGE[1]) { console.warn('글자판이 찼다', s); break; }
      pen.fillStyle = '#fff'; pen.font = `800 ${size}px ${FONT}`; pen.textAlign = 'center'; pen.textBaseline = 'alphabetic'; const m = pen.measureText('한'), mid = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      rows.forEach((r, j) => { let x = px + (w - EM * longs[j]) / 2; for (const [ch, a] of r) { pen.fillText(ch, x + EM * a / 2, py + CELL / 2 + mid + (j - (rows.length - 1) / 2) * size * 1.02); x += EM * a; } });
      if (gap) chip(pen, px + (w - EM * 2.3) / 2, py + CELL / 2 - EM * .37, px + (w + EM * 2.3) / 2, py + CELL / 2 + EM * .37, EM * .28);
      labels.set(s, { uv: [px / PAGE[0], py / PAGE[1], (px + w) / PAGE[0], (py + CELL) / PAGE[1]], w: w / EM, long, rows: rows.length }); px += w; fresh = true;
    }
    if (fresh) { gl.bindTexture(gl.TEXTURE_2D, labelTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RED, gl.UNSIGNED_BYTE, page); gl.generateMipmap(gl.TEXTURE_2D); }
  }

  // ── 종이: 가사 한 줄이 한 장. 세 장을 돌려 쓴다 ──
  const SHEETS = 3, GLYPHS = 64, LETTERS = GLYPHS - 3 /* 뒤의 세 칸은 아래의 작은 글이 쓴다 */, sheetTex = gl.createTexture(), glyphTex = gl.createTexture(), glyph = new Float32Array(GLYPHS * SHEETS * 4), slots = [null, null, null], type = document.createElement('canvas'), ink = type.getContext('2d', { willReadFrequently: true }) /* GPU에 둔 캔버스를 올리면 되읽어 오느라 손을 0.06초 붙잡는다 */, band = document.createElement('canvas'), slice = band.getContext('2d', { willReadFrequently: true }), bench = gl.createTexture(), lift = gl.createFramebuffer(); let sheetSize = null, meanFont = '', job = null;
  gl.bindTexture(gl.TEXTURE_2D, glyphTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, GLYPHS, SHEETS); sampler(gl.TEXTURE_2D, gl.NEAREST);
  function paperSize(name) {
    const want = name === 'tall' ? [1152, 1104, 92] : [2304, 676, 52] /* 너비, 높이, 한 번에 올릴 띠의 높이 */; if (sheetSize && want[0] === sheetSize[0]) return; sheetSize = want; type.width = band.width = want[0]; type.height = want[1]; band.height = want[2]; slots.fill(null); job = null;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, sheetTex); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RG8, want[0], want[1], SHEETS, 0, gl.RG, gl.UNSIGNED_BYTE, null); sampler(gl.TEXTURE_2D_ARRAY, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.bindTexture(gl.TEXTURE_2D, bench); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, want[0], want[1], 0, gl.RG, gl.UNSIGNED_BYTE, null); sampler(gl.TEXTURE_2D, gl.NEAREST);
  }
  /** 종이 한 장을 짠다. page: { key, rows, chars, words, small(아래에 작게 적을 뜻), ask(그 위에 적을, 빈칸이 든 문장. 빈칸은 null), beside(그 아래에 적을 다음 줄의 뜻), spare(다음 종이의 아랫단이 미리 드러날 때 보일 줄 수) }. 답: 몇째 장인지 */
  function setPage(p) {
    const had = slots.findIndex((s) => s?.key === p.key); if (had >= 0) return had;
    const { free, steps } = job?.key === p.key ? job : lay(p); job = null; while (!steps.next().done) { /* 남은 일을 한 번에 마친다 */ } return free;
  }
  /** 다음에 쓸 종이를 조금씩 짜 두기 시작한다. 한 장을 한 번에 짜면 느린 휴대폰에서 손이 박 위에서 멈칫한다(2026-12-25에 재니 0.1초까지 붙잡았다). work를 부를 때마다 나아간다 */
  const knows = (key) => job?.key === key || slots.some((s) => s?.key === key), prepare = (p) => { if (!knows(p.key)) job = { key: p.key, ...lay(p) }; };
  /** 짜던 종이를 ms만큼 더 짠다. 다 되면 참 */
  function work(ms) { if (!job) return false; const until = performance.now() + ms; do { if (job.steps.next().done) { job = null; return true; } } while (performance.now() < until); return false; }
  const lay = (p) => { const free = slots.findIndex((s, i) => i !== roll.a && i !== roll.b); slots[free] = null; return { free, steps: typeset(p, free) }; };
  /** 종이 아래의 작은 글에 내어 주는 몫(종이의 높이가 1). 작은 글을 크게 키우는 낮은 화면에서는 두 줄의 몫을 조금 더 준다. 그대로 두면 걷히는 아랫단이 큰 글의 밑을 자른다 */
  const low = (p) => { const m = meaning(); return [0, .115, .16 + .028 * clamp((m - 1) / .4)][Math.max((p.small ? 1 : 0) + (p.ask || p.beside ? 1 : 0), p.spare ?? 0)] * m; };
  function* typeset(p, free) {
    const [W, H] = sheetSize; ink.globalCompositeOperation = 'source-over'; ink.fillStyle = '#000'; ink.fillRect(0, 0, W, H);
    const foot = low(p), top = p.top ?? 0, set = setType(p.rows, p.chars, p.words, W, H * (1 - foot - top), p.type).slice(0, LETTERS).map((g) => ({ ...g, y: g.y + H * top })), marks = new Map(); ink.textBaseline = 'alphabetic'; ink.textAlign = 'center';
    // 글자마다 제 칸을 칠해 둔다. 넉넉한 칸을 먼저 깔고 제 칸을 나중에 덮어, 옆 글자나 윗줄의 획이 묻어나지 않게 한다
    ink.globalCompositeOperation = 'source-over'; for (const m of [1, 0]) set.forEach((g, k) => { const x = Math.round(g.x - g.size * .03 * m), y = Math.round(g.y - g.size * .05 * m); ink.fillStyle = `rgb(0,${k + 1},0)`; ink.fillRect(x, y, Math.round(g.x + g.w + g.size * .03 * m) - x, Math.round(g.y + g.h + g.size * .05 * m) - y); marks.set(g.i, k); });
    yield; for (const g of set) { ink.globalCompositeOperation = 'lighter'; ink.fillStyle = '#f00'; ink.textAlign = 'center'; ink.font = `800 ${g.size}px ${FONT}`; const m = ink.measureText('한'), mid = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2; ink.fillText(g.ch, g.x + g.w / 2, g.y + g.h / 2 + mid); yield; }
    // 아래의 작은 글. 맨 아랫줄이 마지막 칸, 그 윗줄이 그 앞 칸, 문장의 빈칸이 또 그 앞 칸이라 저마다 따로 드러나고 감춰진다
    const m_ = meaning(), s = Math.round(H * .054 * m_), under = [p.beside && { text: p.beside, size: .86 }, p.small && { text: p.small, mean: true }, p.ask && { ask: p.ask }].filter(Boolean), cells = { lift: 0, seat: null }; let floor = H, wide = 0;
    for (const [j, row] of under.entries()) {
      const k = GLYPHS - 1 - j, base = H * (1 - .0598 * m_) + s * .1 - j * 1.34 * s, face = (z) => { ink.font = row.ask ? `800 ${z}px ${FONT}` : `600 ${z}px ${meanFont || '"Inter Tight"'},${FONT}`; }, max = W * .9; let z = s * (row.size ?? 1); face(z); ink.textAlign = 'left';
      const bits = row.ask ? row.ask.flatMap((w, i) => { const out = []; w.forEach((ch, n) => { const gap = ch === null, last = out.at(-1); if (last && n && last.gap === gap) { last.n += 1; last.text += ch ?? ''; } else out.push({ gap, n: 1, text: ch ?? '', lead: i && !n ? .30 : 0 }); }); return out; }) : [{ text: row.text, lead: 0 }], wideOf = (q) => (q.gap ? q.n * .92 * z : ink.measureText(q.text).width), long = () => bits.reduce((a, q) => a + q.lead * z + wideOf(q), 0);
      if (long() > max) { z *= max / long(); face(z); } const y0 = Math.floor(base - s * 1.1); ink.globalCompositeOperation = 'source-over'; ink.fillStyle = `rgb(0,${k + 1},0)`; ink.fillRect(0, y0, W, floor - y0); floor = y0; let x = W * .05;
      for (const q of bits) { x += q.lead * z; const w = wideOf(q); if (!q.gap) { ink.globalCompositeOperation = 'lighter'; ink.fillStyle = '#f00'; ink.fillText(q.text, x, base); } else { const l = x + .03 * z, t = base - .84 * z, r = x + w - .03 * z, b = base + .11 * z, c = .30 * z; ink.globalCompositeOperation = 'source-over'; ink.fillStyle = `rgb(0,${LETTERS + 1},0)`; ink.fillRect(l - 3, t - 3, r - l + 6, b - t + 6); ink.globalCompositeOperation = 'lighter'; ink.fillStyle = '#f00'; chip(ink, l, t, r, b, c); } x += w; }
      wide = Math.max(wide, x - W * .05); glyph.set([row.mean && p.late ? 0 : .82, 1, 0, 0], (free * GLYPHS + k) * 4); if (row.mean) cells.mean = k; if (row.ask) { cells.ask = k; cells.dent = p.tone ? 1 : 1.9; /* 작은 빈칸은 흰 종이에서 더 깊이 눌러야 보인다. 노랑에서 깊이 누르면 갈색이 된다 */ glyph.set([0, 0, cells.dent, 0], (free * GLYPHS + LETTERS) * 4); cells.lift = 1 - (base - 1.14 * s) / H; cells.seat = { u: .05 + wide / W / 2, v: cells.lift * .5, half: wide / W / 2 * frame.c.paper[0] }; } yield;
    }
    for (let k = 0; k < set.length; k += 1) glyph.set([0, 0, 1, 0], (free * GLYPHS + k) * 4);
    // 띠로 나눠 따로 둔 그림에 올리고, 다 모이면 GPU 안에서 제자리로 옮긴다. 화면이 쓰고 있는 그림에 나눠 올리면 휴대폰은 그때마다 통째로 베낀다
    for (let y = 0; y < H; y += sheetSize[2]) { slice.drawImage(type, 0, -y); gl.bindTexture(gl.TEXTURE_2D, bench); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, gl.RG, gl.UNSIGNED_BYTE, band); yield; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, lift); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bench, 0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, sheetTex); gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, free, 0, 0, W, H); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); slots[free] = { key: p.key, set, marks, ...cells }; tones[free] = p.tone ?? 0;
  }
  const roll = { a: 0, b: 1, up: 0, peek: 0 /* 앞 종이의 아랫단이 미리 걷힌 높이 */ }, tones = [0, 0, 0];
  /** 종이가 노랑으로 차오른 높이(0에서 1) */
  const dye = (slot, v) => { if (slot >= 0) tones[slot] = clamp(v); };
  /** 종이 위 글자의 화면 자리(css px)와 크기 */
  function spot(slot, i) { const s = slots[slot], k = s?.marks.get(i); if (k === undefined) return null; const g = s.set[k], [W, H] = sheetSize, C = frame.c, u = (g.x + g.w / 2) / W, v = 1 - (g.y + g.h / 2) / H + (slot === roll.a ? roll.up : 0) /* 당겨 올라가는 종이로 가던 글자는 그 종이를 따라간다 */, V = hv(), p = project(C, (u - .5) * C.paper[0], C.far, .52 + v * V); return { x: frame.cx + p[0] * frame.s, y: frame.cy + p[1] * frame.s, size: g.size / W * C.paper[0] * p[2] * frame.s }; }
  /** 글자가 종이의 어디에 앉았는지. u, v는 종이에서 0에서 1, half는 반 너비(단위) */
  const seat = (slot, i) => { const s = slots[slot], k = s?.marks.get(i); if (k === undefined) return null; const g = s.set[k], [W, H] = sheetSize; return { u: (g.x + g.w / 2) / W, v: 1 - (g.y + g.h / 2) / H, half: g.w / 2 / W * frame.c.paper[0] }; };
  /** 틀리게 고른 글자로 바꿔 찍는다. 종이의 그 칸만 다시 그린다 */
  function swap(slot, i, ch) {
    const s = slots[slot], k = s?.marks.get(i); if (k === undefined) return; const g = s.set[k], x = Math.round(g.x), y = Math.round(g.y), w = Math.round(g.x + g.w) - x, h = Math.round(g.y + g.h) - y, c = document.createElement('canvas'); c.width = w; c.height = h; const q = c.getContext('2d', { willReadFrequently: true });
    q.fillStyle = `rgb(0,${k + 1},0)`; q.fillRect(0, 0, w, h); q.globalCompositeOperation = 'lighter'; q.fillStyle = '#f00'; q.textAlign = 'center'; q.textBaseline = 'alphabetic'; q.font = `800 ${g.size}px ${FONT}`; const m = q.measureText('한'); q.fillText(ch, g.x + g.w / 2 - x, g.y + g.h / 2 - y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, sheetTex); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, x, y, slot, w, h, 1, gl.RG, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }
  const hv = () => frame.c.paper[0] * sheetSize[1] / sheetSize[0];
  /** 화면 위에서 px만큼 내려온 자리가 종이의 위에서 몇 할 자리인지. 그 위는 화면 밖이라 비워 둔다 */
  function above(px) { const C = frame.c, V = hv(), y = (v) => frame.cy + project(C, 0, C.far, .52 + v * V)[1] * frame.s; if (y(1) >= px) return 0; let lo = 0, hi = 1; for (let i = 0; i < 24; i += 1) { const m = (lo + hi) / 2; if (y(m) > px) lo = m; else hi = m; } return 1 - lo; }
  /** 뜻을 적는 자리(css px): 오른쪽 끝, 글의 가운데 높이, 글자 크기 */
  /** 종이가 작게 보이는 화면에서 뜻풀이를 얼마나 키울지. 어디서나 13px 아래로 줄지 않게 한다 */
  const meaning = () => { const C = frame.c, V = hv(); return Math.min(1.7, Math.max(1, 13 / (.054 * V * project(C, 0, C.far, .52 + .072 * V)[2] * frame.s))); };
  const foot = () => { const C = frame.c, V = hv(), m = meaning(), p = project(C, .45 * C.paper[0], C.far, .52 + .072 * m * V), top = 44, q = project(C, -.45 * C.paper[0], C.far, .52 + (1 - above(top)) * V), r = project(C, .45 * C.paper[0], C.far, .52 + (1 - above(top)) * V); return { x: frame.cx + p[0] * frame.s, y: frame.cy + p[1] * frame.s, size: .054 * m * V * p[2] * frame.s, left: frame.cx + q[0] * frame.s, right: frame.cx + r[0] * frame.s, top }; };
  /** 노래가 바뀌면 젤리 속 글자판을 비운다. 세 노래의 낱말을 한 판에 다 담지는 못한다 */
  function wipe() { labels.clear(); px = py = 0; pen.fillStyle = '#000'; pen.fillRect(0, 0, ...PAGE); }
  /** 아래에 적은 뜻을 드러내거나 감춘다(0에서 1) */
  const tell = (slot, v) => { const k = slots[slot]?.mean; if (k !== undefined) glyph[(slot * GLYPHS + k) * 4] = .82 * v; };
  /** 빈칸이 든 문장을 드러내거나 감춘다(0에서 1). 종이가 다 넘어오면 큰 글이 그 일을 하니 물러난다 */
  const hint = (slot, v) => { const k = slots[slot]?.ask; if (k !== undefined) { glyph[(slot * GLYPHS + k) * 4] = .82 * v; glyph[(slot * GLYPHS + LETTERS) * 4 + 2] = slots[slot].dent * v; } };
  /** 미리 보일 아랫단의 높이(lift)와 그 글이 앉은 자리(seat) */
  const footing = (slot) => slots[slot] ?? null;
  const mark = (slot, i, density, wet, dent, wrong = 0) => { const k = slots[slot]?.marks.get(i); if (k !== undefined) glyph.set([density, wet, dent, wrong], (slot * GLYPHS + k) * 4); };

  /** 길게 부르는 글자에 잉크를 아래에서 level(0에서 1)만큼 채운다 */
  const pour = (slot, i, level, dent) => { const s = slots[slot], k = s?.marks.get(i); if (k === undefined) return; const g = s.set[k]; glyph.set([(g.y + g.h * (1.0 - .98 * level)) / sheetSize[1], 1, dent, 3], (slot * GLYPHS + k) * 4); };

  // ── 바닥에 눕혀 적는 이어치기 숫자 ──
  const combo = document.createElement('canvas'), cp = combo.getContext('2d'), comboTex = gl.createTexture(); combo.width = 384; combo.height = 256; let comboText = null;
  gl.bindTexture(gl.TEXTURE_2D, comboTex); gl.texStorage2D(gl.TEXTURE_2D, 5, gl.R8, 384, 256); sampler(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR);
  function count(text) { if (text === comboText) return; comboText = text; cp.fillStyle = '#000'; cp.fillRect(0, 0, 384, 256); cp.fillStyle = '#fff'; cp.textAlign = 'center'; cp.textBaseline = 'middle'; cp.font = '700 176px "Inter Tight","SUIT",sans-serif'; cp.fillText(text, 192, 138, 372); gl.bindTexture(gl.TEXTURE_2D, comboTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RED, gl.UNSIGNED_BYTE, combo); gl.generateMipmap(gl.TEXTURE_2D); }

  // ── 화면 크기 ──
  let quality = 1;
  /** 새 크기로 맞춘다. 가로와 세로가 바뀌면 그쪽 그림이 다 온 뒤에 한꺼번에 갈아 끼운다. 그림을 못 받으면 보던 화면을 그대로 둔 채 던진다 */
  async function resize(w, h, ratio = globalThis.devicePixelRatio || 1) {
    const next = fit(w, h), name = next.tall ? 'tall' : 'wide', mine = sizing += 1, got = views[name] ?? await (coming[name] ??= loadView(name).finally(() => { delete coming[name]; })); if (mine !== sizing) return frame;
    frame = next; plain = frame.s; dpr = Math.min(ratio, 2.25) * quality; const cap = Math.sqrt(3.4e6 / (w * h)); dpr = Math.min(dpr, Math.max(1, cap)); canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); size = [w, h]; paperSize(name); view = got; return frame;
  }
  const S = {}; // 이번 장에 그릴 것
  const uni = (k, n, ...v) => { const l = at[k][n]; if (l) gl[`uniform${v.length}f`](l, ...v); }, bind = (k, n, i, target, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(target, t); const l = at[k][n]; if (l) gl.uniform1i(l, i); };
  const common = (k) => { const f = frame.c.frame; uni(k, 'uScreen', size[0], size[1], canvas.width / size[0], S.t ?? 0); uni(k, 'uFit', frame.cx, frame.cy, frame.s, calm ? 1 : 0); uni(k, 'uFrame', f[0], f[2], f[1] - f[0], f[3] - f[2]); };
  /** 한 장을 그린다. s: { t, light:[12], drift:[안개 두 장이 흘러간 만큼], spot:[x, y, 반지름, 세기], lanes, flash:[7], line, strings:[[x, 깊이, 초, 온 줄]], combo:[글, 밝기, 튄 정도, 크기, 떨어진 만큼], wing: 이어친 수가 가운데에서 왼쪽으로 물러난 css px(0이면 제자리), bars:[], dim, pads:[], flies:[] } */
  function paint(s) {
    if (!view || gl.isContextLost()) return; Object.assign(S, s); const C = frame.c, peak = view.peak, g = s.light.map((x, i) => x * peak[i]); count(s.combo?.[0] ?? '');
    gl.bindTexture(gl.TEXTURE_2D, glyphTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GLYPHS, SHEETS, gl.RGBA, gl.FLOAT, glyph);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.disable(gl.BLEND); gl.bindVertexArray(quad); gl.useProgram(parts.stage); common('stage');
    uni('stage', 'uCam', C.h, C.back, C.sin, C.cos); uni('stage', 'uCam2', C.f, C.far, C.paper[0], hv()); uni('stage', 'uGainA', g[0], g[1], g[2], g[3]); uni('stage', 'uGainB', g[4], g[5], g[6], g[7]); uni('stage', 'uGainC', g[8], g[9], g[10], g[11]); uni('stage', 'uDrift', ...(s.drift ?? [0, 0])); uni('stage', 'uSpot', ...(s.spot ?? [.5, .5, 1, 0])); uni('stage', 'uDim', s.dim ?? 1, s.under ?? -1.6); { const c = s.wing ? [0, -1.0, 1.50, 1.37] : frame.tall ? [0, -2.05, 1.55, 1.30] : [-3.15, -1.0, 1.75, 1.60], z = (s.combo?.[3] ?? 1) * (1 + .16 * (s.combo?.[2] ?? 0)), deep = (c[1] + .7 + C.back) * C.cos + C.h * C.sin; uni('stage', 'uCount', s.wing ? -s.wing / C.f / frame.s : c[0] / deep, c[1] - c[3] * (z - 1) / 2 - (s.combo?.[4] ?? 0), c[2] * z / deep, c[3] * z); } uni('stage', 'uTone', ...tones);
    uni('stage', 'uRoll', roll.a, roll.b, roll.up, s.sway ?? 0); uni('stage', 'uPeek', roll.peek); uni('stage', 'uRoad', s.lanes, ROAD / 2, s.line ?? 1, s.combo?.[1] ?? 0); gl.uniform1fv(at.stage.uLane, s.flash); const str = new Float32Array(16); (s.strings ?? []).slice(-4).forEach((q, i) => str.set(q, i * 4)); gl.uniform4fv(at.stage.uString, str); const shot = new Float32Array(14).fill(0); (s.shots ?? []).forEach((q, i) => { shot[i * 2] = q[0]; shot[i * 2 + 1] = q[1]; }); gl.uniform2fv(at.stage.uShot, shot); const tail = new Float32Array(32), burn = new Float32Array(32); (s.ribbons ?? []).slice(0, 8).forEach((r, i) => { tail.set([r.x, r.half, r.from, r.to], i * 4); burn.set([r.white, r.burn, r.x1 ?? r.x, r.cut ?? -99], i * 4); }); gl.uniform4fv(at.stage.uTail, tail); gl.uniform4fv(at.stage.uBurn, burn); const bars = new Float32Array(6).fill(-99); (s.bars ?? []).slice(0, 6).forEach((b, i) => { bars[i] = b; }); gl.uniform1fv(at.stage.uBars, bars);
    bind('stage', 'uPlateA', 0, gl.TEXTURE_2D, view.packs[0]); bind('stage', 'uPlateB', 1, gl.TEXTURE_2D, view.packs[1]); bind('stage', 'uPlateC', 2, gl.TEXTURE_2D, view.packs[2]); bind('stage', 'uPlateD', 7, gl.TEXTURE_2D, view.packs[3]); bind('stage', 'uGrain', 3, gl.TEXTURE_2D, grain); bind('stage', 'uCombo', 4, gl.TEXTURE_2D, comboTex); bind('stage', 'uSheet', 5, gl.TEXTURE_2D_ARRAY, sheetTex); bind('stage', 'uGlyph', 6, gl.TEXTURE_2D, glyphTex); draw();
    const letters = (list) => { if (!list.length) return; gl.useProgram(parts.fly); common('fly'); bind('fly', 'uLabel', 0, gl.TEXTURE_2D, labelTex); for (const f of list) { const l = labels.get(f.text); if (!l) continue; uni('fly', 'uAt', f.x, f.y, l.w * f.size * .5, CELL / EM * f.size * .5); uni('fly', 'uTilt', Math.cos(f.turn ?? 0), Math.sin(f.turn ?? 0), f.long ?? 1, 0); uni('fly', 'uWord', ...l.uv); uni('fly', 'uTint', ...f.tint); uni('fly', 'uBlur', f.blur ?? 0); uni('fly', 'uHollow', f.hollow ?? 0); uni('fly', 'uFlat', f.flat ? 1 : 0); draw(); } };
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); letters(s.flies.filter((f) => f.flat)); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(parts.pad); common('pad'); bind('pad', 'uJelly', 0, gl.TEXTURE_2D_ARRAY, jelly); bind('pad', 'uLabel', 1, gl.TEXTURE_2D, labelTex); bind('pad', 'uPlateC', 2, gl.TEXTURE_2D, view.packs[2]); uni('pad', 'uCam', C.h, C.back, C.sin, C.cos); uni('pad', 'uFocal', C.f); for (const p of s.pads) pad(p);
    // 종이로 날아가는 글자는 맨 앞을 지난다. 젤리 뒤로 보내면 조각나 보인다. 검은 길에서는 켜져 있고, 젤리와 종이 위에서는 잉크라 어디를 지나도 글자로 읽힌다
    gl.blendFuncSeparate(gl.ONE_MINUS_DST_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); letters(s.flies.filter((f) => !f.flat)); gl.colorMask(false, false, false, true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.colorMask(true, true, true, true);
  }
  /** 젤리 하나. p: { x, y(무대) 또는 at(화면 자리 x, y와 한 단위의 css px), wide(단위), press 0..1, glow, top, back, text, ink, show, lift, thin(줄인 정도), to(긴 젤리의 뒤 끝), far: [뒤 끝의 위, 뒤, 노란 빛], row: [{ x, text, big }](한 덩이에 나란히 앉는 낱말 넷까지. x는 몸의 한가운데에서 잰 단위), neck: [낱말 사이마다 허리가 잘록한 정도], pitch(옆 낱말까지의 거리. 이보다 멀면 그만큼 가는 다리로 잇는다), room(낱말 하나에 내어 주는 너비), even(모두 같은 크기로) } */
  const seats = new Float32Array(16), spots = new Float32Array(12), waists = new Float32Array(12);
  function pad(p) {
    const C = frame.c, q = p.at ? null : project(C, p.x, p.y), [X, Y, k] = p.at ?? [frame.cx + q[0] * frame.s, frame.cy + q[1] * frame.s, q[2] * frame.s], z = p.thin ?? 1, down = C.h, el = Math.atan2(down, p.y + C.back) * 180 / Math.PI; let a = 0, b = 0, f = 0;
    if (p.press > .001) { const s = clamp(p.press) * 2; a = s < 1 ? 0 : 4; b = s < 1 ? 4 : 5; f = s < 1 ? s : s - 1; } else { const i = ANGLES.findIndex((v) => el >= v); if (i === 0) a = b = 0; else if (i < 0) a = b = 3; else { a = i - 1; b = i; f = (ANGLES[a] - el) / (ANGLES[a] - ANGLES[b]); } }
    const wide = p.wide / z, two = wide > 1.3, l = labels.get(p.text), words = (p.row ?? [{ x: 0, text: p.text, big: p.big }]).map((w) => ({ ...w, l: labels.get(w.text) })); if (X < -k * wide || X > size[0] + k * wide) return;
    const long = p.to !== undefined && p.to > p.y + .02; uni('pad', 'uAt', X, Y, k, p.lift ?? 0); uni('pad', 'uBody', wide, z, p.sx ?? 1, long ? -(p.thick ?? 1) : p.sy ?? 1); uni('pad', 'uLean', long ? 0 : p.lean ?? 0); if (two) { a += 6; b += 6; } const ea = J.edge[a], eb = J.edge[b], now = ea.map((q, i) => q + (eb[i] - q) * f), rest = p.press > .001 ? J.edge[two ? 6 : 0] : now, tall = rest[2] - rest[1], squat = (now[2] - now[1]) / tall, em = words.map((w) => !w.l ? Infinity : Math.min(tall * (w.l.rows > 1 ? .85 : .83) * (w.big ?? 1), (p.room === undefined ? wide - .20 : p.room / z) / w.l.long)), least = Math.min(...em) /* 글자는 몸의 한가운데에 앉고 위아래로 몸의 열에 하나쯤을 비운다. 낮게 볼수록 몸이 납작해지니 구울 때 잰 테두리를 따른다 */, fit = (n, e) => { const s = (e[2] - e[1]) / (now[2] - now[1]); uni('pad', n, e[0] - now[0], s, e[1] - s * now[1]); }; fit('uEdgeA', ea); fit('uEdgeB', eb); uni('pad', 'uFull', two ? 2.4 : 1.4); uni('pad', 'uPick', a, b, f, (long ? p.to : p.y) > C.far - .30 ? 1 : 0); uni('pad', 'uBack', ...(p.far ?? [p.top, p.back, p.glow ?? 0])); if (long) uni('pad', 'uLong', p.x, p.y, p.to, now[1] + (now[2] - now[1]) * .58);      /* 긴 젤리는 앞 어깨와 뒤쪽 창의 윤기 사이에서 늘인다. 윤기를 늘이면 흰 딱지가 된다 */ uni('pad', 'uLight', p.top, p.back, p.glow ?? 0, p.show ?? 1); uni('pad', 'uPeak', J.peak[0], J.peak[1], J.peak[2], p.lit ?? 0);
    if (p.face && l) uni('pad', 'uFace', p.face.at, l.w * p.face.size * .5 * (p.face.wide ?? 1), CELL / EM * p.face.size * p.face.deep * .5, p.face.run ?? -9); else if (long && p.run !== undefined) uni('pad', 'uFace', 0, 1, 1, p.run); else uni('pad', 'uFace', 0, 0, 0, 0);
    spots.fill(1e-6); waists.fill(0); words.forEach((w, i) => { if (!w.l) return; const s = p.even ? least : em[i]; seats.set(w.l.uv, i * 4); spots.set([w.x / z, w.l.w * s * .5, CELL / EM * s * .5 * squat], i * 3); }); (p.neck ?? []).forEach((n, i) => { const [a_, b_] = [p.row[i].x / z, p.row[i + 1].x / z], far_ = (b_ - a_) / 2, half = Math.min(far_, (p.pitch ?? Infinity) / z / 2); waists.set([(a_ + b_) / 2, n, 5 + 7 / half / half, far_ - half], i * 4); });
    uni('pad', 'uInk', (now[1] + now[2]) / 2, words.some((w) => w.l) ? p.ink ?? 1 : 0); gl.uniform4fv(at.pad.uWord, seats); gl.uniform3fv(at.pad.uWordAt, spots); gl.uniform4fv(at.pad.uWaist, waists);
    if (long) { gl.bindVertexArray(strip); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 32); gl.bindVertexArray(quad); } else draw();
  }
  const screen = (x, y, z = 0) => { const p = project(frame.c, x, y, z); return [frame.cx + p[0] * frame.s, frame.cy + p[1] * frame.s, p[2] * frame.s]; };
  return {
    gl, resize, write, wipe, foot, low, meaning, setPage, knows, prepare, work, roll, spot, seat, above, mark, pour, tell, hint, footing, dye, swap, paint, screen, labels, get frame() { return frame; }, get far() { return frame.c.far; }, slotOf: (key) => slots.findIndex((s) => s?.key === key), set meanFont(v) { meanFont = v; }, /** 화면을 조금 당긴다(0이면 제자리) */ set push(v) { frame.s = plain * (1 + v); }, set quality(v) { quality = v; }, get quality() { return quality; }, reset() { slots.fill(null); job = null; tones.fill(0); roll.a = 0; roll.b = 1; roll.up = roll.peek = 0; },
    /** 한 장을 그리는 데 걸리는 시간(밀리초). 한 점을 읽어 다 그려질 때까지 기다린다 */
    cost() { if (!view || !S.light /* 가려진 채 앉아 아직 한 장도 안 그렸다 */ || gl.isContextLost()) return 0; const a = performance.now(); paint(S); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return performance.now() - a; },
    /** 지금 그림에 멈춘다. 받고 있던 다른 쪽 그림이 와도 갈아 끼우지 않는다 */
    still() { sizing += 1; },
    close() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
