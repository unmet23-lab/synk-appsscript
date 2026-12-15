'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

// 자동화 서버는 tools/만 묶는다. 순수 함수는 synk-core와 같은 동작을 양쪽에서 시험한다.
function nowMonotonicMs() {
  return globalThis.performance.now();
}

function createDeadline(timeoutMs, clock = nowMonotonicMs) {
  const budget = Math.max(0, Number(timeoutMs) || 0);
  const start = clock();
  let elapsed = 0;
  function remainingMs() {
    // 주입된 시계가 뒤로 가도 이미 쓴 시간은 돌려주지 않는다.
    elapsed = Math.max(elapsed, clock() - start);
    return Math.max(0, budget - elapsed);
  }
  return { timeoutMs: budget, remainingMs, expired: () => remainingMs() <= 0 };
}

const KST_OFFSET_MS = 9 * 3600 * 1000;

function formatKstDate(epochMs = Date.now()) {
  return new Date(epochMs + KST_OFFSET_MS).toISOString().slice(0, 10);
}

function kstDayOfWeek(epochMs = Date.now()) {
  return new Date(epochMs + KST_OFFSET_MS).getUTCDay();
}

function kstWindowStartDate(epochMs, days = 14) {
  return formatKstDate(epochMs - (days - 1) * 86400_000);
}

function stripUtf8Bom(text) {
  return text.replace(/^\uFEFF/, '');
}

function parseJsonlLines(text, { onCorrupt } = {}) {
  const items = [];
  const corrupt = [];
  const lines = stripUtf8Bom(text).split(/\r?\n/);
  for (const [index, raw] of lines.entries()) {
    if (!raw.trim()) continue;
    try {
      items.push(JSON.parse(raw));
    } catch (error) {
      const entry = { lineNumber: index + 1, raw, error };
      corrupt.push(entry);
      onCorrupt?.(entry);
    }
  }
  return { items, corrupt };
}

function createSha256() {
  return createHash('sha256');
}

function sha256Digest(input) {
  return createSha256().update(input).digest();
}

function sha256Hex(input) {
  return createSha256().update(input).digest('hex');
}

function sha256FileSync(filePath, { chunkSize = 1024 * 1024 } = {}) {
  if (!Number.isSafeInteger(chunkSize) || chunkSize <= 0) throw new RangeError('INVALID_CHUNK_SIZE');
  const hash = createSha256();
  const buffer = Buffer.allocUnsafe(chunkSize);
  const fd = fs.openSync(filePath, 'r');
  try {
    for (;;) {
      const n = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (n === 0) return hash.digest('hex');
      hash.update(buffer.subarray(0, n));
    }
  } finally {
    fs.closeSync(fd);
  }
}

function rejectLink(file) {
  throw Object.assign(new Error(`심볼릭 링크를 따라가지 않는다: ${file}`), { code: 'SYMLINK_REJECTED', path: file });
}

// 위에서 아래로 확인해야 중간 정션을 통해 루트 밖의 파일부터 읽는 일이 없다.
function assertNoSymlinkChain(rootDir, targetPath) {
  const root = path.resolve(rootDir);
  const target = path.resolve(targetPath);
  const rel = path.relative(root, target);
  if (path.isAbsolute(rel) || rel === '..' || rel.startsWith('..' + path.sep)) {
    throw Object.assign(new Error('PATH_OUTSIDE_ROOT'), { code: 'PATH_OUTSIDE_ROOT', path: target });
  }
  let current = root;
  for (const part of ['', ...rel.split(path.sep).filter(Boolean)]) {
    if (part) current = path.join(current, part);
    const st = fs.lstatSync(current, { throwIfNoEntry: false });
    if (!st) break;
    if (st.isSymbolicLink()) rejectLink(current);
    // path.relative은 Windows의 드라이브와 폴더 대소문자 차이를 무시한다.
    if (path.relative(current, target) !== '' && !st.isDirectory()) {
      throw Object.assign(new Error('ENOTDIR'), { code: 'ENOTDIR', path: current });
    }
  }
}

// 서버의 서비스 계정은 홈이 서로 다르다. 명시한 경로나 홈의 잘못된 파일을 공유본으로 덮어 해석하지 않는다.
function resolveSovereignFile(override, home, name) {
  function inspect(file) {
    const target = path.resolve(file);
    assertNoSymlinkChain(path.parse(target).root, target);
    const st = fs.lstatSync(target, { throwIfNoEntry: false });
    if (!st) return null;
    if (st.isSymbolicLink() || !st.isFile()) throw Error('INVALID_SOVEREIGN_FILE');
    return { target, st };
  }
  const local = inspect(override ?? path.join(home, 'SYNK_보안', name));
  if (local || override != null || process.platform !== 'linux') return local;
  return inspect(path.join('/srv/synk-auto/sovereign', name));
}

function readJsonSafeSync(filePath, fallback = undefined) {
  try {
    return JSON.parse(stripUtf8Bom(fs.readFileSync(filePath, 'utf8')));
  } catch (error) {
    if (fallback !== undefined && (error.code === 'ENOENT' || error instanceof SyntaxError)) return fallback;
    throw error;
  }
}

let tempSeq = 0;

// 증류팩은 중단된 .part를 청소하고, 자율 원장은 잠금 안에서 마지막 교체만 한다.
function writeFileAtomicSync(targetPath, data, { rootDir, mode = 0o600, fsync = true, tempName, commit } = {}) {
  const file = path.resolve(targetPath);
  const check = () => {
    if (rootDir !== undefined) assertNoSymlinkChain(rootDir, file);
    else if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) rejectLink(file);
  };
  check();
  if (tempName !== undefined && path.basename(tempName) !== tempName) throw new Error('INVALID_TEMP_NAME');
  const dir = path.dirname(file);
  let tmp, fd;
  for (;;) {
    tmp = path.join(dir, tempName ?? `.tmp-${process.pid}-${++tempSeq}`);
    if (tmp === file) {
      if (tempName !== undefined) throw new Error('INVALID_TEMP_NAME');
      continue;
    }
    try {
      fd = fs.openSync(tmp, 'wx', mode);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST' || tempName !== undefined) throw error;
    }
  }
  let renamed = false;
  try {
    try {
      fs.writeFileSync(fd, data);
      if (fsync) fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    const rename = () => {
      check();
      fs.renameSync(tmp, file);
      renamed = true;
    };
    if (commit) {
      commit(rename);
      if (!renamed) throw new Error('ATOMIC_RENAME_NOT_PERFORMED');
    } else rename();
  } finally {
    if (!renamed) fs.rmSync(tmp, { force: true });
  }
}

function writeJsonAtomicSync(targetPath, value, opts) {
  writeFileAtomicSync(targetPath, JSON.stringify(value, null, 2) + '\n', opts);
}

module.exports = {
  nowMonotonicMs, createDeadline, KST_OFFSET_MS, formatKstDate, kstDayOfWeek, kstWindowStartDate,
  stripUtf8Bom, parseJsonlLines, createSha256, sha256Digest, sha256Hex, sha256FileSync,
  assertNoSymlinkChain, resolveSovereignFile, readJsonSafeSync, writeFileAtomicSync, writeJsonAtomicSync,
};
