'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { defaultInstallPath } = require('./install.cjs');
const { sha256FileSync } = require('../lib/cortex-common.cjs');

function invoke(command, file, { args = [], input, env = process.env } = {}) {
  const mode = env.SYNK_CORTEX_NATIVE || 'auto';
  if (mode === 'off') return null;
  const bin = env.SYNK_MEDIA_GATE_BIN || defaultInstallPath();
  if (mode === 'auto' && !fs.existsSync(bin)) return null;
  try {
    const result = spawnSync(bin, [command, path.resolve(file), ...args], {
      windowsHide: true, env, input, encoding: 'utf8', maxBuffer: 32 << 20,
    });
    if (result.status !== 0) throw result.error || Error(result.stderr.trim() || command);
    const data = JSON.parse(result.stdout);
    if (data.engine !== 'rust') throw Error(command + ' 네이티브 응답 오류');
    return data;
  } catch (error) {
    if (mode !== 'auto') throw error;
    return null;
  }
}

function prepublish(file, { ocrDir, ffmpeg, ffprobe, audio } = {}) {
  const env = { ...process.env };
  if (ffmpeg) env.SYNK_FFMPEG_EXE = ffmpeg;
  if (ffprobe) env.SYNK_FFPROBE_EXE = ffprobe;
  const args = ocrDir ? ['--ocr-dir', path.resolve(ocrDir)] : [];
  if (typeof audio === 'boolean') args.push('--audio', audio ? '1' : '0');
  const result = invoke('prepublish-single-pass', file, { args, env });
  if (result && (!Array.isArray(result.times) || !Array.isArray(result.diffs) ||
      !Array.isArray(result.segments) || !Array.isArray(result.homage?.컷) || !/^[a-f0-9]{64}$/.test(result.sha256))) {
    throw Error('미디어 검사 결과가 불완전합니다.');
  }
  return result;
}

function hash(file) {
  const result = invoke('stream-sha256', file);
  if (result && !/^[a-f0-9]{64}$/.test(result.sha256)) throw Error('SHA-256 응답 오류');
  return result?.sha256 ?? sha256FileSync(file);
}

module.exports = { invoke, prepublish, hash };
