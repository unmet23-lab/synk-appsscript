// 오프라인 QR 코드 생성기(ISO/IEC 18004). 외부 패키지와 네트워크 없이 브라우저와 Node에서 똑같이 쓴다.
// 바이트 모드, 판 1~10 자동 선택, 오류 정정 M(넘치면 L), 리드 솔로몬 패리티, 마스크 8종 벌점 비교, 조용한 여백 4칸.

/** 판별 블록 구성: [전체 코드워드, 블록당 정정 코드워드, [블록 수, 블록당 자료 코드워드], ...] */
const BLOCKS = {
  L: [
    null,
    [26, 7, [1, 19]],
    [44, 10, [1, 34]],
    [70, 15, [1, 55]],
    [100, 20, [1, 80]],
    [134, 26, [1, 108]],
    [172, 18, [2, 68]],
    [196, 20, [2, 78]],
    [242, 24, [2, 97]],
    [292, 30, [2, 116]],
    [346, 18, [2, 68], [2, 69]],
  ],
  M: [
    null,
    [26, 10, [1, 16]],
    [44, 16, [1, 28]],
    [70, 26, [1, 44]],
    [100, 18, [2, 32]],
    [134, 24, [2, 43]],
    [172, 16, [4, 27]],
    [196, 18, [4, 31]],
    [242, 22, [2, 38], [2, 39]],
    [292, 22, [3, 36], [2, 37]],
    [346, 26, [4, 43], [1, 44]],
  ],
};
/** 정렬 패턴 중심 좌표(판 1은 없음) */
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
/** 포맷 정보에 들어가는 오류 정정 단계 비트 */
const ECL_BITS = { L: 1, M: 0 };
export const MIN_VERSION = 1;
export const MAX_VERSION = 10;

// ───── GF(256) 산술(원시 다항식 x^8 + x^4 + x^3 + x^2 + 1 = 0x11d)
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
export function gfMul(a, b) { return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]; }

/** 정정 코드워드 n개짜리 생성 다항식 계수(최고차 1은 뺀 n개) */
function rsGenerator(n) {
  let poly = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly.slice(1);
}

/** 자료 바이트에 붙일 리드 솔로몬 정정 바이트 n개 */
export function rsEncode(data, n) {
  const gen = rsGenerator(n);
  const rem = new Array(n).fill(0);
  for (const b of data) {
    const factor = b ^ rem.shift();
    rem.push(0);
    for (let i = 0; i < n; i++) rem[i] ^= gfMul(gen[i], factor);
  }
  return rem;
}

function utf8Bytes(text) {
  if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(text));
  return Array.from(unescape(encodeURIComponent(text)), (c) => c.charCodeAt(0));
}

function blockLayout(version, ecl) {
  const [total, ecPerBlock, ...groups] = BLOCKS[ecl][version];
  const blocks = [];
  for (const [count, dataLen] of groups) for (let i = 0; i < count; i++) blocks.push(dataLen);
  const dataTotal = blocks.reduce((a, b) => a + b, 0);
  return { total, ecPerBlock, blocks, dataTotal };
}

/** 판과 단계에서 바이트 모드로 담을 수 있는 최대 바이트 수 */
export function byteCapacity(version, ecl = 'M') {
  const { dataTotal } = blockLayout(version, ecl);
  const countBits = version < 10 ? 8 : 16;
  return Math.floor((dataTotal * 8 - 4 - countBits) / 8);
}

// ───── BCH 부호(포맷 정보 15,5 / 판 정보 18,6)
export function formatBits(ecl, mask) {
  const data = (ECL_BITS[ecl] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
export function versionBits(version) {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x, y) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** 자료 코드워드(패딩까지)를 만든다 */
function dataCodewords(bytes, version, ecl) {
  const { dataTotal } = blockLayout(version, ecl);
  const bits = [];
  const put = (value, len) => { for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(0b0100, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  const capacity = dataTotal * 8;
  put(0, Math.min(4, capacity - bits.length));
  while (bits.length % 8) bits.push(0);
  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    out.push(v);
  }
  for (let pad = 0xec; out.length < dataTotal; pad ^= 0xec ^ 0x11) out.push(pad);
  return out;
}

/** 블록으로 나눠 정정 바이트를 붙이고 끼워 넣기(인터리빙)한 최종 코드워드 열 */
export function interleave(data, version, ecl) {
  const { ecPerBlock, blocks } = blockLayout(version, ecl);
  const dataBlocks = [];
  const ecBlocks = [];
  let k = 0;
  for (const len of blocks) {
    const chunk = data.slice(k, k + len);
    k += len;
    dataBlocks.push(chunk);
    ecBlocks.push(rsEncode(chunk, ecPerBlock));
  }
  const out = [];
  const maxData = Math.max(...blocks);
  for (let i = 0; i < maxData; i++) for (const b of dataBlocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < ecPerBlock; i++) for (const b of ecBlocks) out.push(b[i]);
  return out;
}

/** 판 하나의 기능 패턴(파인더, 분리대, 타이밍, 정렬, 포맷과 판 정보 자리, 어두운 점)을 그린 빈 판 */
export function functionPatterns(version) {
  const size = 17 + 4 * version;
  const grid = Array.from({ length: size }, () => new Array(size).fill(false));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => { grid[y][x] = dark; reserved[y][x] = true; };

  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, d !== 2 && d !== 4);
      }
    }
  };
  finder(3, 3);
  finder(size - 4, 3);
  finder(3, size - 4);
  const pos = ALIGN[version];
  for (let i = 0; i < pos.length; i++) {
    for (let j = 0; j < pos.length; j++) {
      // 파인더와 겹치는 세 모서리는 건너뛴다
      if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) set(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }
  // 포맷 정보 자리를 먼저 잡아 둔다(값은 마스크를 고른 뒤 쓴다)
  drawFormat(grid, reserved, size, 0);
  if (version >= 7) {
    const bits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, bit);
      set(b, a, bit);
    }
  }
  return { size, grid, reserved };
}

function drawFormat(grid, reserved, size, bits) {
  const set = (x, y, dark) => { grid[y][x] = dark; reserved[y][x] = true; };
  const bit = (i) => ((bits >>> i) & 1) === 1;
  // 왼쪽 위 파인더 둘레
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6));
  set(8, 8, bit(7));
  set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  // 오른쪽 위와 왼쪽 아래 사본
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, true); // 늘 어두운 점
}

/** 지그재그 순서로 자료 모듈 좌표를 돈다 */
export function dataModuleOrder(size, reserved) {
  const order = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - v : v;
        if (!reserved[y][x]) order.push([x, y]);
      }
    }
  }
  return order;
}

function penalty(grid) {
  const size = grid.length;
  let score = 0;
  const lineScore = (get) => {
    for (let a = 0; a < size; a++) {
      let run = 1;
      for (let b = 1; b <= size; b++) {
        if (b < size && get(a, b) === get(a, b - 1)) run++;
        else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
      // 1:1:3:1:1 파인더 닮은꼴(앞이나 뒤에 밝은 4칸)
      for (let b = 0; b + 11 <= size; b++) {
        const s = [];
        for (let k = 0; k < 11; k++) s.push(get(a, b + k) ? 1 : 0);
        const t = s.join('');
        if (t === '10111010000' || t === '00001011101') score += 40;
      }
    }
  };
  lineScore((a, b) => grid[a][b]);
  lineScore((a, b) => grid[b][a]);
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const c = grid[y][x];
      if (c === grid[y][x + 1] && c === grid[y + 1][x] && c === grid[y + 1][x + 1]) score += 3;
    }
  }
  let dark = 0;
  for (const row of grid) for (const c of row) if (c) dark++;
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  score += Math.max(0, k) * 10;
  return score;
}

/** 담을 수 있는 가장 작은 판과 단계를 고른다. 너무 길면 RangeError */
export function chooseVersion(byteLength, { ecl = 'M', minVersion = MIN_VERSION } = {}) {
  const levels = ecl === 'L' ? ['L'] : ['M', 'L'];
  for (const level of levels) {
    for (let v = Math.max(MIN_VERSION, minVersion); v <= MAX_VERSION; v++) {
      if (byteLength <= byteCapacity(v, level)) return { version: v, ecl: level };
    }
  }
  throw new RangeError(`QR 코드에 담기에 너무 깁니다(${byteLength}바이트, 최대 ${byteCapacity(MAX_VERSION, 'L')}바이트)`);
}

/**
 * 글을 QR 행렬로 만든다. matrix[y][x]가 true면 어두운 칸이다(조용한 여백은 빼고 size×size).
 * @param {string} text
 * @param {{ ecl?: 'M'|'L', minVersion?: number, mask?: number }} [options]
 */
export function encodeQr(text, options = {}) {
  if (typeof text !== 'string' || text.length === 0) throw new TypeError('QR 코드로 만들 글이 비어 있습니다');
  const bytes = utf8Bytes(text);
  const { version, ecl } = chooseVersion(bytes.length, options);
  const codewords = interleave(dataCodewords(bytes, version, ecl), version, ecl);
  const { size, grid, reserved } = functionPatterns(version);
  const order = dataModuleOrder(size, reserved);
  const bitAt = (i) => (i >> 3) < codewords.length && ((codewords[i >> 3] >>> (7 - (i & 7))) & 1) === 1;
  order.forEach(([x, y], i) => { grid[y][x] = bitAt(i); });

  const candidates = Number.isInteger(options.mask) ? [options.mask] : [0, 1, 2, 3, 4, 5, 6, 7];
  let best = null;
  for (const mask of candidates) {
    const g = grid.map((row) => row.slice());
    for (const [x, y] of order) if (MASKS[mask](x, y)) g[y][x] = !g[y][x];
    drawFormat(g, reserved, size, formatBits(ecl, mask));
    const score = penalty(g);
    if (!best || score < best.score) best = { mask, score, matrix: g };
  }
  const svg = matrixToSvg(best.matrix);
  return { matrix: best.matrix, size, version, ecl, mask: best.mask, quietZone: 4, codewords, svg };
}

// XML 1.0에 쓸 수 없는 제어문자, U+FFFE와 U+FFFF, 짝 없는 서로게이트(옛 Safari도 읽게 뒤보기 정규식은 쓰지 않는다)
const XML_INVALID = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFE\uFFFF]|[\uD800-\uDBFF][\uDC00-\uDFFF]?|[\uDC00-\uDFFF]/g;
/** 이름표를 XML에 넣을 수 있는 글자만 남긴다 */
export const cleanXmlText = (s) => String(s ?? '').replace(XML_INVALID, (m) => (m.length === 2 ? m : ''));
const escXml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** 행렬을 SVG 한 장으로 그린다. 흰 바탕, 검은 칸, 둘레 4칸 여백. style 속성을 쓰지 않아 엄격한 CSP에서도 그대로 보인다. */
export function matrixToSvg(matrix, { sizePx = 0, label = '' } = {}) {
  label = cleanXmlText(label);
  const n = matrix.length;
  const full = n + 8;
  let d = '';
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (!matrix[y][x]) { x++; continue; }
      let w = 1;
      while (x + w < n && matrix[y][x + w]) w++;
      d += `M${x + 4} ${y + 4}h${w}v1h-${w}z`;
      x += w;
    }
  }
  const dims = sizePx > 0 ? ` width="${Math.round(sizePx)}" height="${Math.round(sizePx)}"` : '';
  const title = label ? `<title>${escXml(label)}</title>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}"${dims} shape-rendering="crispEdges" role="img"${label ? ` aria-label="${escXml(label)}"` : ''}>${title}`
    + `<rect width="${full}" height="${full}" fill="#ffffff"/><path d="${d}" fill="#0a0a0a"/></svg>`;
}

/**
 * 글을 바로 SVG 문자열로 만든다.
 * @param {string} text
 * @param {{ sizePx?: number, label?: string, ecl?: 'M'|'L' }} [options]
 */
export function renderQrSvg(text, { sizePx = 0, label = '', ecl } = {}) {
  const qr = encodeQr(text, ecl ? { ecl } : {});
  return matrixToSvg(qr.matrix, { sizePx, label: cleanXmlText(label) });
}
