'use strict';
/*
 * 솔리오 디자인실 브랜드 팩의 QR 코드(ISO/IEC 18004, 2026-12-08). 바깥 꾸러미 없이 순수 JS로 짓는다.
 * - 바이트 모드(UTF-8), 오류 정정 M, 버전 1~10 가운데 글이 들어가는 가장 작은 판을 고른다(최대 213바이트).
 * - GF(256)(원시 다항식 0x11d) 로그와 역로그 표로 리드 솔로몬 오류 정정 낱말을 셈하고 블록을 엇갈려 싣는다.
 * - 파인더 셋과 분리대, 정렬 패턴(버전 2~10 위치표), 타이밍, 다크 모듈, 형식 정보(BCH 15비트, 0x5412),
 *   버전 정보(버전 7~10, BCH 18비트)를 놓고 여덟 마스크 가운데 벌점이 가장 낮은 것을 쓴다.
 * - SVG는 viewBox, rect, path만 쓴다(무해화기 sanitizeHomepageHtml를 그대로 지난다). 둘레 여백은 4모듈이다.
 */

const QUIET = 4;
/* 오류 정정 M의 버전별 블록 수와 블록마다 붙는 오류 정정 낱말 수(버전 1~18, 최대 560바이트) */
const ECC_M_PER_BLOCK = Object.freeze([0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26]);
const ECC_M_BLOCKS = Object.freeze([0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13]);
/* 정렬 패턴 가운데 자리(버전 2~18) */
const ALIGN_POS = Object.freeze([null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
  [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82]]);
const MAX_VERSION = 18;

/* GF(256) 표 */
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();
const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

/* 차수 degree의 생성 다항식(최고차 계수 1은 빼고 낮은 차수 쪽 계수만) */
function rsDivisor(degree) {
  const out = new Array(degree).fill(0);
  out[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < out.length; j++) {
      out[j] = gfMul(out[j], root);
      if (j + 1 < out.length) out[j] ^= out[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return out;
}
function rsRemainder(data, divisor) {
  const out = new Array(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ out.shift();
    out.push(0);
    for (let i = 0; i < divisor.length; i++) out[i] ^= gfMul(divisor[i], factor);
  }
  return out;
}

/* 버전마다 데이터와 오류 정정에 쓰는 모듈 수 */
function rawModules(ver) {
  let n = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const align = Math.floor(ver / 7) + 2;
    n -= (25 * align - 10) * align - 55;
    if (ver >= 7) n -= 36;
  }
  return n;
}
const dataCodewords = ver => Math.floor(rawModules(ver) / 8) - ECC_M_PER_BLOCK[ver] * ECC_M_BLOCKS[ver];
const countBits = ver => (ver <= 9 ? 8 : 16);
/* 바이트 모드에서 들어가는 최대 바이트 수 */
const byteCapacity = ver => Math.floor((dataCodewords(ver) * 8 - 4 - countBits(ver)) / 8);

function encodeData(bytes, ver) {
  const bits = [];
  const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(0b0100, 4);
  put(bytes.length, countBits(ver));
  for (const b of bytes) put(b, 8);
  const cap = dataCodewords(ver) * 8;
  put(0, Math.min(4, cap - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  const out = [];
  for (let i = 0; i < bits.length; i += 8) out.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; out.length < dataCodewords(ver); pad ^= 0xec ^ 0x11) out.push(pad);
  return out;
}

function interleave(data, ver) {
  const blocks = ECC_M_BLOCKS[ver];
  const eccLen = ECC_M_PER_BLOCK[ver];
  const raw = Math.floor(rawModules(ver) / 8);
  const shortBlocks = blocks - (raw % blocks);
  const shortLen = Math.floor(raw / blocks);
  const divisor = rsDivisor(eccLen);
  const list = [];
  for (let i = 0, k = 0; i < blocks; i++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < shortBlocks ? 0 : 1));
    k += dat.length;
    const ecc = rsRemainder(dat, divisor);
    if (i < shortBlocks) dat.push(0);
    list.push(dat.concat(ecc));
  }
  const out = [];
  for (let i = 0; i < list[0].length; i++) {
    for (let j = 0; j < list.length; j++) {
      // 짧은 블록의 자리 채움 칸은 싣지 않는다
      if (i !== shortLen - eccLen || j >= shortBlocks) out.push(list[j][i]);
    }
  }
  return out;
}

function makeGrid(size) {
  return {
    modules: Array.from({length: size}, () => new Array(size).fill(false)),
    fixed: Array.from({length: size}, () => new Array(size).fill(false)),
  };
}

function drawFunctionPatterns(g, ver, size) {
  const set = (x, y, dark) => { g.modules[y][x] = dark; g.fixed[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  // 파인더 7x7과 둘레 분리대
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      set(x, y, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const pos = ALIGN_POS[ver];
  const last = pos.length - 1;
  for (let i = 0; i < pos.length; i++) for (let j = 0; j < pos.length; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  drawFormatBits(g, size, 0);
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3), b = Math.floor(i / 3);
      set(a, b, dark); set(b, a, dark);
    }
  }
}

/* 형식 정보: 오류 정정 M(00)과 마스크 번호 3비트, BCH(0x537) 10비트, 0x5412로 섞는다 */
function formatBits(mask) {
  const data = (0b00 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
function drawFormatBits(g, size, mask) {
  const bits = formatBits(mask);
  const bit = i => ((bits >>> i) & 1) === 1;
  const set = (x, y, dark) => { g.modules[y][x] = dark; g.fixed[y][x] = true; };
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, true);
}

function drawCodewords(g, size, codewords) {
  let i = 0;
  const total = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!g.fixed[y][x] && i < total) {
          g.modules[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
          i++;
        }
      }
    }
  }
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];
function applyMask(g, size, mask) {
  const test = MASKS[mask];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!g.fixed[y][x] && test(x, y)) g.modules[y][x] = !g.modules[y][x];
  }
}

/* 벌점(규격 N1~N4) */
function penalty(m, size) {
  let score = 0;
  const lineScore = get => {
    for (let a = 0; a < size; a++) {
      let run = 1;
      for (let b = 1; b <= size; b++) {
        if (b < size && get(a, b) === get(a, b - 1)) { run++; continue; }
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
      // 1:1:3:1:1 파인더 닮은 꼴과 앞뒤 밝은 4칸
      for (let b = 0; b + 10 < size; b++) {
        const p = [];
        for (let k = 0; k < 11; k++) p.push(get(a, b + k) ? 1 : 0);
        const s = p.join('');
        if (s === '10111010000' || s === '00001011101') score += 40;
      }
    }
  };
  lineScore((a, b) => m[a][b]);
  lineScore((a, b) => m[b][a]);
  for (let y = 0; y + 1 < size; y++) for (let x = 0; x + 1 < size; x++) {
    const c = m[y][x];
    if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3;
  }
  let dark = 0;
  for (const row of m) for (const c of row) if (c) dark++;
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  score += Math.max(0, k) * 10;
  return score;
}

/* 글 하나를 QR 모듈 판(참이면 어두운 칸)으로 */
function encodeQrMatrix(text) {
  if (typeof text !== 'string' || !text) return {ok: false, code: 'VALUE'};
  const bytes = [...Buffer.from(text.toWellFormed(), 'utf8')];
  let ver = 0;
  for (let v = 1; v <= MAX_VERSION; v++) if (bytes.length <= byteCapacity(v)) { ver = v; break; }
  if (!ver) return {ok: false, code: 'TOO_LONG'};
  const size = ver * 4 + 17;
  const codewords = interleave(encodeData(bytes, ver), ver);
  const base = makeGrid(size);
  drawFunctionPatterns(base, ver, size);
  drawCodewords(base, size, codewords);
  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    const g = {modules: base.modules.map(r => r.slice()), fixed: base.fixed};
    applyMask(g, size, mask);
    drawFormatBits(g, size, mask);
    const s = penalty(g.modules, size);
    if (!best || s < best.score) best = {score: s, mask, modules: g.modules};
  }
  return {ok: true, version: ver, size, mask: best.mask, modules: best.modules};
}

const COLOR = /^#[0-9a-f]{6}$/i;
const escAttr = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
/* QR SVG. 어두운 칸은 가로로 이어 붙인 path 하나로 그린다 */
function renderQrSvg(text, {dark = '#111113', light = '#FFFFFF', label = 'QR Code', px = 220} = {}) {
  const res = encodeQrMatrix(text);
  if (!res.ok) return res;
  const fg = COLOR.test(dark) ? dark : '#111113';
  const bg = COLOR.test(light) ? light : '#FFFFFF';
  const n = res.size + QUIET * 2;
  const parts = [];
  res.modules.forEach((row, y) => {
    let x = 0;
    while (x < res.size) {
      if (!row[x]) { x++; continue; }
      let w = 1;
      while (x + w < res.size && row[x + w]) w++;
      parts.push(`M${x + QUIET} ${y + QUIET}h${w}v1h-${w}z`);
      x += w;
    }
  });
  const side = Number.isSafeInteger(px) && px >= 64 && px <= 1024 ? px : 220;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${side}" height="${side}" role="img" aria-label="${escAttr(String(label).slice(0, 120))}">`
    + `<rect width="${n}" height="${n}" fill="${bg}"/><path fill="${fg}" d="${parts.join('')}"/></svg>`;
  return {ok: true, version: res.version, size: res.size, svg};
}

module.exports = {encodeQrMatrix, renderQrSvg, byteCapacity, formatBits, rsDivisor, rsRemainder, ALIGN_POS, QUIET, MAX_VERSION};
