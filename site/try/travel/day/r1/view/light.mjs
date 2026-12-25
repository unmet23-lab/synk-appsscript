/* 빛. 해와 하늘의 밝기를 셈하고, 그래픽 카드로 모형에 그 빛을 비춘다 */
import { VERT, shaders } from './shader.mjs';

const RAD = Math.PI / 180;
export const mix = (a, b, f) => a + (b - a) * f;
export const unit = v => Math.max(0, Math.min(1, v));
export const ease = (a, b, x) => {
  const f = unit((x - a) / (b - a));
  return f * f * (3 - 2 * f);
};
export const encode = x => (x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055);
const luminance = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;

/* ---------- 해와 하늘 ---------- */
/* 구운 그림에서 잰 책상의 되비침. 해를 받을 때와 하늘빛만 받을 때 */
const DESK = .7348;
export const SKY = .7415;
/* 구울 때 쓴 빛과 같은 식이다. 해의 높이와 방위에서 햇빛, 하늘빛, 책상의 색이 나온다 */
export function lightAt({ alt, az }, cloud) {
  const warm = unit((17 - alt) / 17), clear = (1 - cloud) ** 1.4;
  const high = Math.max(alt, 1.2) * RAD, turn = az * RAD;
  const strong = (1.95 + 2.3 * warm) * unit(alt / 9) / Math.max(.34, Math.sin(Math.max(alt * RAD, .12))) ** .55 / Math.PI;
  const sunny = alt > -.6 ? strong * clear : 0;
  const pale = .5 * Math.max(.018, Math.min(1, (alt + 7) / 16));
  const day = [1, 1 - .30 * warm, 1 - .58 * warm].map(v => v * sunny);
  const blue = [.86 - .10 * warm, .90 - .06 * warm, 1].map(v => v * pale), gray = luminance(blue);
  const sky = blue.map(v => mix(v, gray, cloud * .75));
  const dir = [Math.sin(turn) * Math.cos(high), Math.cos(turn) * Math.cos(high), Math.sin(high)];
  const desk = day.map((v, i) => v * dir[2] * DESK + sky[i] * SKY), base = luminance(desk);
  /* 책상이 화면에서 갖는 밝기. 모형의 밝기는 모두 책상에 견준 값이다 */
  const shown = (.62 + .325 * unit((alt + 1.2) / 15) ** .55) * (1 - .035 * cloud), white = ((shown + .055) / 1.055) ** 2.4;
  return {
    day: day.map(v => v / base),
    sky: sky.map(v => v / base),
    dir, high, turn, white, sunny,
    paper: desk.map(v => 255 * encode(white * Math.min(1, 1.004 + (v / base - 1) * .3))),
    soft: (2 + 9 * cloud) * RAD,
  };
}

/* 해의 둥근 얼굴을 세로로 갈라 갈래마다 방향, 아래 끝, 위 끝을 잰다. 아홉째 칸은 해 전체의 것이다 */
function fan(light, rays) {
  const ray = new Float32Array(36), share = new Float32Array(9);
  const cut = (i, side, tall) => {
    const a = light.turn + light.soft * side / Math.cos(light.high);
    const lo = Math.tan(Math.max(.0005, light.high - light.soft * tall));
    const hi = Math.max(lo + 1e-4, Math.tan(Math.min(1.5, light.high + light.soft * tall)));
    ray.set([Math.sin(a), -Math.cos(a), lo, hi], i * 4);
  };
  let sum = 0;
  for (let i = 0; i < rays; i += 1) {
    const side = (i + .5) / rays * 2 - 1, tall = Math.sqrt(1 - side * side);
    cut(i, side, tall);
    share[i] = tall;
    sum += tall;
  }
  for (let i = 0; i < rays; i += 1) share[i] /= sum;
  cut(8, 0, 1);
  return { ray, share };
}

/* ---------- 그래픽 카드 ---------- */
/* 그래픽 칩 없이 CPU가 대신 그리는 기기의 이름. 한 장에 1초가 넘어 해를 비추지 않고 흐린 날 모형으로 둔다 */
const SLOW = /swiftshader|llvmpipe|lavapipe|softpipe|software|basic render/i;
export class Light {
  constructor(canvas, small) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw Error('webgl2');
    const named = gl.getExtension('WEBGL_debug_renderer_info');
    if (SLOW.test(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) throw Error('software');
    const wide = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    this.gl = gl;
    this.heights = !small && wide ? gl.RG16F : gl.RG8;
    this.bytes = 0;
    gl.disable(gl.DITHER);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.fbo = gl.createFramebuffer();
    const text = shaders(this.heights === gl.RG8, small ? '110' : '150');
    this.kit = Object.fromEntries(Object.entries(text).map(([name, body]) => [name, this.program(body)]));
    this.done = false;
    this.ready = this.finish();
  }
  /* 셰이더를 짓는 데 1초가 넘기도 한다. 다 지어졌는지 틈틈이 물으며 기다려 그동안 화면이 얼지 않게 한다 */
  async finish() {
    const { gl } = this, ask = gl.getExtension('KHR_parallel_shader_compile');
    const built = p => gl.isContextLost() || gl.getProgramParameter(p.id, ask.COMPLETION_STATUS_KHR);
    await null;
    while (ask && !Object.values(this.kit).every(built)) await new Promise(ok => { setTimeout(ok, 16); });
    for (const name in this.kit) this.learn(name);
    this.none = this.texture(1, 1, gl.RGBA8);
    this.done = true;
  }
  program(text) {
    const { gl } = this, id = gl.createProgram();
    const attach = (kind, body) => {
      const s = gl.createShader(kind);
      gl.shaderSource(s, body);
      gl.compileShader(s);
      gl.attachShader(id, s);
      return s;
    };
    attach(gl.VERTEX_SHADER, VERT);
    const body = attach(gl.FRAGMENT_SHADER, text);
    gl.bindAttribLocation(id, 0, 'p');
    gl.linkProgram(id);
    return { id, body, slots: {} };
  }
  /* 셰이더가 받는 값의 이름과 자리를 적어 둔다 */
  learn(name) {
    const { gl } = this, p = this.kit[name];
    if (!gl.getProgramParameter(p.id, gl.LINK_STATUS)) throw Error(`${name}: ${gl.getShaderInfoLog(p.body) || gl.getProgramInfoLog(p.id)}`);
    const n = gl.getProgramParameter(p.id, gl.ACTIVE_UNIFORMS);
    let picture = 0;
    gl.useProgram(p.id);
    for (let i = 0; i < n; i += 1) {
      const u = gl.getActiveUniform(p.id, i), at = gl.getUniformLocation(p.id, u.name), slot = { at, type: u.type };
      if (u.type === gl.SAMPLER_2D) {
        slot.picture = picture;
        gl.uniform1i(at, picture);
        picture += 1;
      }
      p.slots[u.name.replace('[0]', '')] = slot;
    }
  }
  /* bytes에는 그림이 그래픽 카드에서 차지하는 자리를 센다 */
  texture(w, h, inside, pic, levels = 1, crisp = false) {
    const { gl } = this, t = gl.createTexture(), each = { [gl.R8]: 1, [gl.RG8]: 2, [gl.RGBA8]: 4, [gl.RG16F]: 4 }[inside];
    const smooth = crisp ? gl.NEAREST : gl.LINEAR, set = (k, v) => gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, levels, inside, w, h);
    if (pic) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, inside === gl.R8 ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, pic);
    set(gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : smooth);
    set(gl.TEXTURE_MAG_FILTER, smooth);
    set(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    Object.assign(t, { w, h, bytes: w * h * each * (levels > 1 ? 4 / 3 : 1) });
    this.bytes += t.bytes;
    return t;
  }
  free(t) {
    if (!t) return;
    this.bytes -= t.bytes;
    this.gl.deleteTexture(t);
  }
  give(slot, v) {
    const { gl } = this;
    if (slot.picture !== undefined) {
      gl.activeTexture(gl.TEXTURE0 + slot.picture);
      gl.bindTexture(gl.TEXTURE_2D, v || this.none);
    } else if (slot.type === gl.INT) gl.uniform1i(slot.at, v);
    else if (slot.type === gl.INT_VEC2) gl.uniform2iv(slot.at, v);
    else if (slot.type === gl.FLOAT) v.length ? gl.uniform1fv(slot.at, v) : gl.uniform1f(slot.at, v);
    else gl[{ [gl.FLOAT_VEC2]: 'uniform2fv', [gl.FLOAT_VEC3]: 'uniform3fv', [gl.FLOAT_VEC4]: 'uniform4fv' }[slot.type]](slot.at, v);
  }
  /* to가 없으면 화면에 그린다. cut은 그릴 네모 */
  draw(name, to, w, h, values, { level = 0, cut = null } = {}) {
    const { gl } = this, p = this.kit[name];
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? this.fbo : null);
    if (to) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to, level);
    gl.viewport(0, 0, w, h);
    if (cut) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(...cut);
    } else gl.disable(gl.SCISSOR_TEST);
    gl.useProgram(p.id);
    for (const k in values) if (p.slots[k]) this.give(p.slots[k], values[k]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /* 부른 그림 일곱 장으로 한 벌을 짓는다 */
  build(info, pics) {
    const { gl } = this, { w, h, map, peak } = info, [mw, mh] = map;
    const gray = k => this.texture(pics[k].width, pics[k].height, gl.R8, pics[k], 1, true);
    const ground = this.texture(w, h, gl.RGBA8), four = ['s', 'x', 'y', 'n'].map(gray);
    this.draw('pack', ground, w, h, { A: four[0], B: four[1], C: four[2], D: four[3] });
    four.forEach(t => this.free(t));
    const level = gray('z'), bounce = this.texture(pics.b.width, pics.b.height, gl.RGBA8, pics.b);
    const top = this.texture(mw, mh, gl.RGBA8, pics.h, 1, true);
    let levels = 1;
    while (levels < 7 && ((mw >> (levels - 1)) & 1) === 0 && ((mh >> (levels - 1)) & 1) === 0) levels += 1;
    const high = this.texture(mw, mh, this.heights, null, levels);
    this.draw('lift', high, mw, mh, { A: top, peak });
    /* 떠 있는 것의 밑면과 그 아래 바닥은 절반 크기로 충분하다 */
    const hollow = this.texture(mw >> 1, mh >> 1, this.heights, null, Math.max(1, levels - 1));
    this.draw('hollow', hollow, mw >> 1, mh >> 1, { A: top, peak });
    this.free(top);
    gl.bindTexture(gl.TEXTURE_2D, hollow);
    if (levels > 2) gl.generateMipmap(gl.TEXTURE_2D);
    /* 읽는 단계와 적는 단계가 겹치지 않게 읽을 수 있는 끝을 하나씩 올린다 */
    const upTo = l => {
      gl.bindTexture(gl.TEXTURE_2D, high);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, l);
    };
    for (let l = 1; l < levels; l += 1) {
      upTo(l - 1);
      this.draw('halve', high, mw >> l, mh >> l, { A: high, lod: l - 1, peak }, { level: l });
    }
    upTo(levels - 1);
    return { info, ground, level, bounce, high, hollow, levels, lit: null, box: [map[2], map[3], map[4], 0] };
  }
  drop(set) {
    if (!set) return;
    for (const t of [set.ground, set.level, set.bounce, set.high, set.hollow, set.lit?.t, ...(set.table || [])]) this.free(t);
  }
  /* 그늘판. 비추는 순간에만 쓰니 가장 큰 한 장을 돌려 쓴다 */
  shadeSheet(w, h) {
    const old = this.sheet;
    if (old && old.w >= w && old.h >= h) return old;
    this.free(old);
    this.sheet = this.texture(Math.max(w, old?.w || 0), Math.max(h, old?.h || 0), this.gl.RG8, null, 1, true);
    return this.sheet;
  }
  /* 가까운 밤은 회색이라 밝기와 비치는 정도, 두 칸만 담는다 */
  duo(pic) {
    const { gl } = this, { width: w, height: h } = pic, full = this.texture(w, h, gl.RGBA8, pic, 1, true), t = this.texture(w, h, gl.RG8);
    this.draw('duo', t, w, h, { A: full });
    this.free(full);
    return t;
  }
  /* 동네 불 아홉 장은 세 장에 나눠 담는다. i는 0에서 8 */
  lamp(maps, i, pic) {
    const { gl } = this, k = Math.floor(i / 3), one = this.texture(pic.width, pic.height, gl.R8, pic, 1, true);
    if (!maps[k]) {
      maps[k] = this.texture(pic.width, pic.height, gl.RGBA8);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, maps[k], 0);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.colorMask(i % 3 === 0, i % 3 === 1, i % 3 === 2, false);
    this.draw('copy', maps[k], pic.width, pic.height, { A: one });
    gl.colorMask(true, true, true, true);
    this.free(one);
  }

  /* 한 벌에 해를 비춘다. part는 보이는 네모(그림의 0에서 1), half는 느린 기기에서 그늘을 절반 크기로 재는지,
     wide는 멀리 볼 때 해의 너비에 견줘 얼마나 넓게 뭉뚱그리는지.
     이미 같은 해로 비춘 자리면 아무것도 하지 않고 거짓을 돌려준다 */
  shine(set, all, light, part, { rays, half = 0, wide = .5, key, wet }) {
    const { info, box } = set, { gl } = this, { w, h } = info, far = set === all ? 1 : 0;
    const lit = set.lit || (set.lit = { t: this.texture(w, h, gl.RGBA8) }), good = rays - half * 8, old = lit.part;
    const inside = old && part[0] >= old[0] && part[1] >= old[1] && part[2] <= old[2] && part[3] <= old[3];
    if (lit.key === key && lit.good >= good && inside) return false;
    /* 같은 해라면 화면이 옮겨 가는 중이니 넉넉히 비춰 둔다 */
    const grow = lit.key === key ? .12 : .02;
    const area = [Math.max(0, part[0] - grow), Math.max(0, part[1] - grow), Math.min(1, part[2] + grow), Math.min(1, part[3] + grow)];
    const cut = (n, m, e = 0) => {
      const x = Math.floor(area[0] * n) - e, y = Math.floor(area[1] * m) - e;
      return [x, y, Math.ceil((area[2] - area[0]) * n) + 1 + e * 2, Math.ceil((area[3] - area[1]) * m) + 1 + e * 2];
    };
    const vw = half ? w >> 1 : w, vh = half ? h >> 1 : h, V = this.shadeSheet(vw, vh);
    const point = { G: set.ground, Z: set.level, at: [info.x, info.y, info.span, 0], size: [w, h], peak: info.peak, dir: light.dir, far };
    const look = {
      ...point, ...fan(light, rays), rays,
      H0: set.high, H1: far ? null : all?.high, U0: set.hollow, U1: far ? null : all?.hollow, box0: box, box1: all?.box || box,
      peaks: [info.peak, all?.info.peak || 0], deepest: [set.levels - 1, (all?.levels || 1) - 1],
      beyond: far || !all ? 0 : 1, cone: Math.max(.007, light.soft * wide), rise: wide > .3 ? .6 : .4, slope: Math.tan(light.high),
    };
    const color = {
      ...point, B: set.bounce, T: null, W: light.white, day: light.day, sky: light.sky, wet,
      desk: light.paper.map(v => v / 255), grid: [w / vw, h / vh], last: [vw - 1, vh - 1],
    };
    if (light.sunny > 0) this.draw('veil', V, vw, vh, { ...look, stride: [w / vw, h / vh], table: 0 }, { cut: cut(vw, vh, 2) });
    if (far) color.T = this.desk(set, light, look, color);
    this.draw('shade', lit.t, w, h, { ...color, V, table: 0 }, { cut: cut(w, h) });
    Object.assign(lit, { key, part: area, good });
    return true;
  }
  /* 책상에 누운 그늘. 멀리 누워 흐리니 넷에 하나만 재고, 여덟에 하나로 모아 번지게 한다 */
  desk(set, light, look, color) {
    const { gl } = this, w = set.info.w >> 3, h = set.info.h >> 3;
    set.table ||= [this.texture(w, h, gl.RGBA8), this.texture(w, h, gl.RGBA8), this.texture(w * 2, h * 2, gl.RG8, null, 1, true)];
    const [a, b, V] = set.table;
    if (light.sunny > 0) this.draw('veil', V, w * 2, h * 2, { ...look, stride: [4, 4], table: 1 });
    this.draw('shade', a, w, h, { ...color, V, table: 1 });
    this.draw('blur', b, w, h, { A: a, go: [1, 0] });
    this.draw('blur', a, w, h, { A: b, go: [0, 1] });
    return a;
  }

  /* 화면 밖에 그려 2D 캔버스로 옮긴다. 그래픽 카드는 아래 줄부터 읽어 주니 뒤집는다 */
  copyTo(ctx, w, h, values) {
    const { gl } = this, t = this.texture(w, h, gl.RGBA8), read = new Uint8Array(w * h * 4), image = ctx.createImageData(w, h);
    this.draw('put', t, w, h, values);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, read);
    this.free(t);
    if (gl.isContextLost()) return false;
    for (let y = 0; y < h; y += 1) image.data.set(read.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    ctx.putImageData(image, 0, 0);
    return true;
  }
}
