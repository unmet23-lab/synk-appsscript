'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { runWindowsHelper } = require('./windows-helper.cjs');

function powershellOcr(dir, lang, options) {
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '글자인식.ps1'), '-Dir', dir, '-Lang', lang];
  const r = spawnSync('powershell.exe', args, { ...options, encoding: 'utf8', windowsHide: true });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(String(r.stderr || '').trim().slice(0, 300) || `종료 코드 ${r.status}`);
  const text = String(r.stdout || '').replace(/^\uFEFF/, '').trim();
  return text ? [].concat(JSON.parse(text)) : [];
}

function validWord(word) {
  return typeof word?.t === 'string' &&
    [word.x, word.y, word.w, word.h].every(n => Number.isSafeInteger(n) && n >= 0);
}

function validImage(image) {
  return typeof image?.name === 'string' && image.name.length > 0 &&
    Number.isSafeInteger(image.width) && image.width > 0 &&
    Number.isSafeInteger(image.height) && image.height > 0 &&
    Array.isArray(image.lines) && image.lines.every(line =>
      typeof line?.text === 'string' && Array.isArray(line.words) && line.words.every(validWord));
}

function ocrFolder(dir, { timeout = 600000, maxBuffer = 256 * 1024 * 1024, lang = 'ko' } = {},
  { native = runWindowsHelper, legacy = powershellOcr, now = () => performance.now() } = {}) {
  if (!Number.isSafeInteger(timeout) || timeout < 0) throw new RangeError('timeout must be a non-negative integer');
  const deadline = now() + timeout;
  function remaining() {
    if (timeout === 0) return 0; // Node uses zero only for an explicitly unlimited call.
    const ms = Math.ceil(deadline - now());
    if (ms <= 0) throw Object.assign(new Error('글자 인식 시간이 초과됐습니다.'), { code: 'ETIMEDOUT' });
    return ms;
  }
  try {
    const result = native('ocr', { dir: path.resolve(dir), lang }, { timeout: remaining(), maxBuffer });
    if (Array.isArray(result) && result.every(validImage)) {
      remaining();
      return result;
    }
  } catch {
    // The native helper is optional on scheduled jobs and machines without Rust.
  }
  const result = legacy(dir, lang, { timeout: remaining(), maxBuffer });
  remaining();
  return result;
}

module.exports = { ocrFolder, powershellOcr };
