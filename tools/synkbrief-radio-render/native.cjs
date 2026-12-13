'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const { defaultInstallPath } = require('./install.cjs');
const media = require('../media-gate-rs/install.cjs');

module.exports = function dsp(command, input, options = {}) {
  const mode = process.env.SYNK_CORTEX_NATIVE || 'auto';
  if (mode === 'off') return null;
  const bin = process.env.SYNK_RADIO_RENDER_BIN || defaultInstallPath();
  if (mode === 'auto' && !fs.existsSync(bin)) return null;
  const hashBin = process.env.SYNK_MEDIA_GATE_BIN || media.defaultInstallPath();
  try {
    const r = spawnSync(bin, [command, path.resolve(input)], {
      input: JSON.stringify({ ...options, hashBin: fs.existsSync(hashBin) ? path.resolve(hashBin) : null }),
      encoding: 'utf8', windowsHide: true, maxBuffer: 32 << 20,
    });
    if (r.status !== 0) throw r.error || Error(r.stderr || command);
    const result = JSON.parse(r.stdout);
    if (result.engine !== 'rust') throw Error(command + ' 네이티브 응답 오류');
    return result;
  } catch (error) {
    if (mode !== 'auto') throw error;
    return null;
  }
};
