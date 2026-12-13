'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const crate = path.join(__dirname, '..', 'windows-helper');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

// Worktrees may check out CRLF or LF. Cargo compiles the same text in either case.
function sourceDigest() {
  const hash = createHash('sha256');
  const modules = fs.readdirSync(path.join(crate, 'src')).filter(name => name.endsWith('.rs')).sort();
  for (const name of ['../Cargo.toml', '../Cargo.lock', 'Cargo.toml', ...modules.map(name => 'src/' + name)]) {
    hash.update(name + '\0');
    hash.update(fs.readFileSync(path.join(crate, name), 'utf8').replace(/\r\n/g, '\n'));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function installation() {
  if (process.platform !== 'win32' || !path.win32.isAbsolute(process.env.LOCALAPPDATA || '')) {
    throw new Error('Windows 사용자 설치 경로를 찾지 못했습니다.');
  }
  const pin = JSON.parse(fs.readFileSync(path.join(crate, 'release.json'), 'utf8'));
  if (!/^[0-9a-f]{64}$/.test(pin.exeSha256) || pin.sourceSha256 !== sourceDigest()) {
    throw new Error('실행 파일에 대응하는 원천 해시가 다릅니다.');
  }
  const folder = path.join(process.env.LOCALAPPDATA, 'SYNK', 'windows-helper');
  return { file: path.join(folder, pin.exeSha256 + '.exe'), digest: pin.exeSha256 };
}

function verifiedHelper() {
  const { file, digest } = installation();
  if (sha256(fs.readFileSync(file)) !== digest) throw new Error('설치한 도우미의 SHA-256이 다릅니다.');
  return file;
}

function runWindowsHelper(command, input, { timeout = 60_000, maxBuffer = 16 * 1024 * 1024 } = {}) {
  const output = execFileSync(verifiedHelper(), [command], {
    input: JSON.stringify(input), encoding: 'utf8', windowsHide: true,
    timeout, maxBuffer, stdio: ['pipe', 'pipe', 'pipe'],
  });
  return JSON.parse(output);
}

module.exports = { runWindowsHelper, verifiedHelper, installation, sourceDigest, sha256 };
