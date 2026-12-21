'use strict';
const {spawnSync} = require('node:child_process');
const {existsSync} = require('node:fs');
const {defaultInstallPath} = require('./install.cjs');
const frame = 540 * 960;
const maxBytes = 384 << 20;

function batch(command, parts, check) {
  const mode = process.env.SYNK_CORTEX_NATIVE || 'auto';
  const bin = process.env.SYNK_MEDIA_GATE_BIN || defaultInstallPath();
  if (mode === 'off' || (mode === 'auto' && !existsSync(bin))) return null;
  try {
    const size = parts.reduce((n, b) => n + b.length, 0);
    if (size > maxBytes || parts.length > 64) throw Error('media batch limit');
    const r = spawnSync(bin, [command, ...parts.map(b => String(b.length))], {
      input: Buffer.concat(parts, size), windowsHide: true, timeout: 60000,
      maxBuffer: command === 'join-png' ? maxBytes : 32 << 20,
    });
    if (r.error || r.status !== 0) throw r.error || Error(String(r.stderr).slice(0, 300) || command);
    return check(r.stdout);
  } catch (e) {
    if (mode !== 'auto') throw e;
    return null;
  }
}

function captions(streams, n) {
  // Under load, starting a separate process for a 10-second clip can
  // outweigh the gains. Leave these short samples in the current process.
  const mode = process.env.SYNK_CORTEX_NATIVE || 'auto';
  if (mode === 'off' || streams.length < 2 || n === 0 || (n < 24 && mode !== 'require')) return null;
  if (streams.some(s => !Buffer.isBuffer(s) || s.length < n * frame)) {
    if (mode === 'require') throw Error('missing frame data');
    return null;
  }
  const capacity = Math.floor(maxBytes / (frame * streams.length));
  if (n > capacity && streams.length <= 64) {
    const result = [];
    // The first frame in each subsequent block is context for its neighbor.
    // The very first frame uses the following frame instead.
    while (result.length < n) {
      const start = Math.max(0, result.length - 1);
      const end = Math.min(n, start + capacity);
      const block = captionBlock(streams.map(s => s.subarray(start*frame,end*frame)),end-start);
      if (!block) return null;
      result.push(...block.slice(result.length - start));
    }
    return result;
  }
  return captionBlock(streams,n);
}

function captionBlock(streams,n) {
  return batch('caption-regions', streams.map(s => s.subarray(0, n * frame)), raw => {
    const {engine, boxes} = JSON.parse(raw);
    if (engine !== 'rust' || !Array.isArray(boxes) || boxes.length !== n) throw Error('caption frame count');
    return boxes.map(row => row.map(box => {
      if (!Array.isArray(box) || box.length !== 5 || !box.every(Number.isInteger)) throw Error('caption box');
      const [x0,y0,x1,y1,px] = box;
      if (x0 < 0 || y0 < 0 || x1 > 1080 || y1 > 1920 || x1-x0 < 12 || y1-y0 < 12 ||
          (x0|y0|x1|y1)&1 || px < 60 || px > (x1-x0)*(y1-y0)/4) throw Error('caption bounds');
      return {x0,y0,x1,y1,px};
    }));
  });
}

const zlib = require('node:zlib');
function pngHeader(p) {
  return Buffer.isBuffer(p) && p.length >= 33 && p.readBigUInt64BE() === 0x89504e470d0a1a0an &&
    p.readUInt32BE(8) === 13 && p.readUInt32BE(12) === 0x49484452 &&
    p.readUInt32BE(16) > 0 && p.readUInt32BE(20) > 0 && p[24] === 8 &&
    (p[25] === 2 || p[25] === 6) && !p[26] && !p[27] && !p[28];
}

// Native output is non-interlaced RGB or RGBA. A valid chunk CRC alone
// cannot prove that the compressed stream contains every scanline.
function hasPngData(out, allowAncillary = false) {
  if (!pngHeader(out) || out.length > maxBytes) return false;
  const stride = 1 + out.readUInt32BE(16) * (out[25] === 2 ? 3 : 4);
  const expected = stride * out.readUInt32BE(20);
  if (expected > maxBytes) return false;
  let compressed = 0;
  const payload = Buffer.allocUnsafe(out.length);
  for (let offset = 8; offset + 12 <= out.length;) {
    const size = out.readUInt32BE(offset), type = out.readUInt32BE(offset + 4);
    const end = offset + 8 + size;
    if (end + 4 > out.length ||
        zlib.crc32(out.subarray(offset + 4, end)) !== out.readUInt32BE(end)) return false;
    if (type === 0x49444154) { // IDAT, including legal empty chunks
      if (size) compressed += out.copy(payload, compressed, offset + 8, end);
    }
    else if (type === 0x49454e44) { // IEND
      if (!compressed || size || end + 4 !== out.length) return false;
      try {
        const data = payload.subarray(0, compressed);
        const {buffer, engine} = zlib.inflateSync(data, {maxOutputLength: expected, info: true});
        if (buffer.length !== expected || engine.bytesWritten !== data.length) return false;
        for (let i = 0; i < expected; i += stride) if (buffer[i] > 4) return false;
        return true;
      } catch { return false; }
    } else if (offset !== 8 && !(allowAncillary && (type & 0x20000000))) return false;
    offset = end + 4;
  }
  return false;
}

function joinBlock(parts) {
  const height = parts.reduce((h,p) => h + p.readUInt32BE(20), 0);
  return batch('join-png', parts, out => {
    if (!pngHeader(out) || out.readUInt32BE(16) !== parts[0].readUInt32BE(16) ||
        out.readUInt32BE(20) !== height || out[25] !== parts[0][25] || !hasPngData(out)) {
      throw Error('incomplete PNG');
    }
    return out;
  });
}

function joinPng(parts) {
  const mode = process.env.SYNK_CORTEX_NATIVE || 'auto';
  if (mode === 'off') return null;
  let width = 0, height = 0, total = 0, raw = 0;
  for (const p of parts) {
    if (!pngHeader(p) || (width && (p.readUInt32BE(16) !== width || p[25] !== parts[0][25]))) {
      if (mode === 'require') throw Error('unsupported PNG header or incompatible dimensions');
      return null;
    }
    width = p.readUInt32BE(16);
    const rows = p.readUInt32BE(20);
    height += rows;
    total += p.length;
    raw += rows * (1 + width * (p[25] === 2 ? 3 : 4));
    if (raw > maxBytes || total > maxBytes) {
      if (mode === 'require') throw Error('media batch limit');
      return null;
    }
  }
  if (parts.length < 2) {
    // No subprocess will decode a single image. Check it here in strict mode.
    if (parts.length && mode === 'require' && !hasPngData(parts[0], true)) throw Error('incomplete PNG');
    return null;
  }
  if (width * height < 1000000 && mode !== 'require') return null;
  // Apply the area threshold only to the full image. The last group may
  // be much smaller, and no partial result should reach the caller.
  while (parts.length > 64) {
    const groups = [];
    for (let i = 0; i < parts.length; i += 64) {
      const group = parts.slice(i, i + 64);
      const joined = group.length === 1 ? group[0] : joinBlock(group);
      if (!joined) return null;
      groups.push(joined);
    }
    parts = groups;
  }
  return joinBlock(parts);
}
module.exports = { captions, joinPng, hasPngData };
