'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const helper = require('../lib/windows-helper.cjs');
const { sha256, installation } = helper;
const { withLockedExecutable } = require('./locked-executable.cjs');

const protocolVersion = 2;
const maxRequestBytes = 16 * 1024 * 1024;

function sourceFiles() {
  return ['go.mod', ...fs.readdirSync(__dirname).filter(name => name.endsWith('.go') && !name.endsWith('_test.go')).sort()];
}

function sourceDigest() {
  const hash = createHash('sha256');
  for (const name of sourceFiles()) {
    hash.update(name + '\0');
    hash.update(fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n'));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function legacyInstallation() {
  const local = process.env.LOCALAPPDATA;
  if (process.platform !== 'win32' || process.arch !== 'x64' || !local || !path.win32.isAbsolute(local)) {
    throw new Error('Windows x64 사용자 설치 경로를 찾지 못했습니다.');
  }
  const pin = JSON.parse(fs.readFileSync(path.join(__dirname, 'release.json'), 'utf8'));
  if (pin.version !== protocolVersion || pin.sourceSha256 !== sourceDigest() || !/^[0-9a-f]{64}$/.test(pin.exeSha256)) {
    throw new Error('스캐너 원천과 배포 해시를 확인할 수 없습니다.');
  }
  return { file: path.join(local, 'SYNK', 'tmp-scan-go', pin.exeSha256 + '.exe'), digest: pin.exeSha256 };
}

function verifiedHelper({ file, digest } = installation()) {
  if (sha256(fs.readFileSync(file)) !== digest) throw new Error('설치한 스캐너의 SHA-256이 다릅니다.');
  return file;
}

function decodeResults(reply, paths, expected) {
  if (reply?.version !== protocolVersion || !Array.isArray(reply.results) || reply.results.length !== paths.length) return null;
  const rows = [];
  for (let i = 0; i < paths.length; i++) {
    const entry = reply.results[i];
    const row = entry?.scan;
    if (entry?.path !== paths[i] || row === null || typeof row !== 'object') return null;
    const missing = Object.hasOwn(row, '없음');
    if (Object.keys(row).length !== (missing ? 4 : 3) || !Number.isFinite(row.최신) ||
        row.최신 < 0 || row.최신 > 0x100000000 * 1000 ||
        !Number.isSafeInteger(row.크기) || row.크기 < 0 || !Number.isSafeInteger(row.파일) || row.파일 < 0 ||
        (row.파일 === 0 && row.크기 !== 0)) return null;
    if (missing && (row.없음 !== true || row.최신 !== 0 || row.파일 !== 0)) return null;
    if (!missing && (typeof entry.identity?.dev !== 'string' || typeof entry.identity.ino !== 'string' ||
        !/^\d{1,20}$/.test(entry.identity.dev) || !/^[1-9]\d{0,19}$/.test(entry.identity.ino))) return null;
    const first = expected[i];
    const same = !missing && first && String(first.dev) === entry.identity.dev && String(first.ino) === entry.identity.ino;
    rows.push(same ? { 최신: row.최신, 크기: row.크기, 파일: row.파일 } : { 최신: 0, 크기: 0, 파일: 0, 없음: true });
  }
  return rows;
}

function scanBatch(paths, expected, stagedFile, { requireRust = false } = {}) {
  if (!Array.isArray(paths) || !paths.every(root => typeof root === 'string' && root.length && !root.includes('\0'))) return null;
  if (!paths.length) return [];
  try {
    if (expected === undefined) expected = paths.map(root => fs.lstatSync(root, { bigint: true, throwIfNoEntry: false }));
    if (!Array.isArray(expected) || expected.length !== paths.length) return null;
    const input = JSON.stringify({ version: protocolVersion, paths });
    if (Buffer.byteLength(input) > maxRequestBytes) return null;
    let target = installation();
    let command = '--tmp-scan-batch-stdin';
    // Keep already deployed v2 binaries usable while old worktrees migrate.
    if (!requireRust && stagedFile === undefined && !fs.existsSync(target.file)) {
      target = legacyInstallation();
      command = '--batch-stdin';
    }
    if (stagedFile !== undefined) {
      if (path.dirname(stagedFile) !== path.dirname(target.file) || !stagedFile.startsWith(target.file + '.') ||
          !stagedFile.endsWith('.stage.exe')) return null;
      target.file = stagedFile;
    }
    const output = withLockedExecutable(target.file, () => execFileSync(command === '--tmp-scan-batch-stdin' && !stagedFile ? helper.verifiedHelper() : verifiedHelper(target), [command], {
      input, encoding: 'utf8', windowsHide: true, timeout: 5 * 60_000, maxBuffer: 32 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'],
    }));
    return decodeResults(JSON.parse(output), paths, expected);
  } catch {
    return null;
  }
}

function scanInstalledRust(paths) {
  const rows = scanBatch(paths, undefined, undefined, { requireRust: true });
  if (!Array.isArray(rows) || !rows.length) throw new Error('설치된 Rust windows-helper 실행 결과가 없습니다.');
  return rows;
}

module.exports = { scanInstalledRust, scanBatch, decodeResults, verifiedHelper, installation, sourceDigest, sourceFiles };
