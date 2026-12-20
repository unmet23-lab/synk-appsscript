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

// Check the encoded stream without inflating every pixel a second time.
function hasPngData(out) {
  if (out.length < 57 || out.readUInt32BE(8) !== 13 || out.readUInt32BE(12) !== 0x49484452) return false;
  let data = 0;
  for (let offset=8; offset+12<=out.length;) {
    const length=out.readUInt32BE(offset), type=out.readUInt32BE(offset+4);
    const end=offset+8+length;
    if (end+4>out.length) return false;
    if (require('node:zlib').crc32(out.subarray(offset+4,end))!==out.readUInt32BE(end)) return false;
    if (type===0x49444154) data+=length; // IDAT
    if (type===0x49454e44) return data>0 && length===0 && end+4===out.length; // IEND
    offset=end+4;
  }
  return false;
}

function joinPng(parts) {
  if (process.env.SYNK_CORTEX_NATIVE === 'off' || parts.length < 2 ||
      parts.some(p => !Buffer.isBuffer(p) || p.length < 33 ||
        p.readBigUInt64BE() !== 0x89504e470d0a1a0an || p.toString('ascii',12,16) !== 'IHDR')) return null;
  const width = parts[0].readUInt32BE(16);
  const height = parts.reduce((h,p) => h + p.readUInt32BE(20), 0);
  if (width * height < 1000000 && process.env.SYNK_CORTEX_NATIVE !== 'require') return null;
  if (parts.length > 64 && process.env.SYNK_CORTEX_NATIVE === 'require') {
    const groups = [];
    for (let i = 0; i < parts.length; i += 64) {
      const group = parts.slice(i, i+64);
      groups.push(group.length === 1 ? group[0] : joinPng(group));
    }
    return joinPng(groups);
  }
  return batch('join-png', parts, out => {
    if (!out.subarray(0,8).equals(parts[0].subarray(0,8)) ||
        out.readUInt32BE(16) !== width || out.readUInt32BE(20) !== height ||
        out[24] !== 8 || out[25] !== parts[0][25] || !hasPngData(out)) {
      throw Error('incomplete PNG');
    }
    return out;
  });
}
module.exports = { captions, joinPng, hasPngData };
