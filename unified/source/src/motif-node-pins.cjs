'use strict';
// 솔리오 설치판에 동봉하는 독립 Node.js 런타임의 서명된 핀(설계서 4절 · CA15 · CA20 · GA17).
// 이 파일은 서명된 app.asar 안에 들어간다. 동봉 바이너리 자체의 SHA-256은 포장 때 runtime.json(motifNodeSha256)에 적히고,
// 실행 직전에는 resources/motif-node 폴더 바깥의 그 값과만 대조한다(같은 폴더 JSON 위변조 방어).

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MOTIF_NODE_VERSION = 'v24.23.0';

// 공식 https://nodejs.org/dist/v24.23.0/SHASUMS256.txt 값
const MOTIF_NODE_ARCHIVE_PINS = Object.freeze({
  'win32-x64': Object.freeze({ file: 'node-v24.23.0-win-x64.zip', sha256: '7f8cb5585b380e593928948c25f94dedea987f5f5a8d51fbbf3b2a1511cc8772', format: 'zip' }),
  'darwin-arm64': Object.freeze({ file: 'node-v24.23.0-darwin-arm64.tar.gz', sha256: 'fceeebf57c1f4f18aa6aa92114e60e3a55fa8a31210fffac52a2886b24a957c6', format: 'tar.gz' }),
  'darwin-x64': Object.freeze({ file: 'node-v24.23.0-darwin-x64.tar.gz', sha256: 'fea7684ed898b204119a840a8283e7062eb61c5a185c1965996d2ebfc36ef666', format: 'tar.gz' }),
});

const SHA256_RE = /^[a-f0-9]{64}$/;

function nodeBinaryName(platform = process.platform) {
  return platform === 'win32' ? 'node.exe' : 'node';
}

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const buffer = Buffer.allocUnsafe(1 << 20);
  const fd = fs.openSync(file, 'r');
  try {
    let count;
    while ((count = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, count));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

// GA3: 해시 캐시를 두지 않는다. 같은 (경로, 크기, 수정 시각, inode)를 유지한 채 바이트만 바꾸는 변조를 막기 위해
// 검증할 때마다 실제 파일 바이트를 읽어 SHA-256을 다시 계산한다.

/**
 * 동봉 Node 바이너리 검증: 폴더와 바이너리 모두 심볼릭 링크 거부 + 일반 파일 + 서명된 핀 SHA-256 일치.
 * @returns {{ ok: true, path: string, sha256: string } | { ok: false, code: string }}
 */
function verifyBundledNodeBinary(dir, { platform = process.platform, expectedBinarySha256 } = {}) {
  if (typeof dir !== 'string' || !dir) return { ok: false, code: 'MOTIF_NODE_MISSING' };
  if (typeof expectedBinarySha256 !== 'string' || !SHA256_RE.test(expectedBinarySha256)) return { ok: false, code: 'MOTIF_NODE_PIN_MISSING' };
  const binary = path.join(dir, nodeBinaryName(platform));
  try {
    const dirStat = fs.lstatSync(dir);
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) return { ok: false, code: 'MOTIF_NODE_SYMLINK' };
    const st = fs.lstatSync(binary);
    if (st.isSymbolicLink()) return { ok: false, code: 'MOTIF_NODE_SYMLINK' };
    if (!st.isFile() || st.size <= 0) return { ok: false, code: 'MOTIF_NODE_MISSING' };
    const digest = sha256File(binary);
    if (digest !== expectedBinarySha256) return { ok: false, code: 'MOTIF_NODE_HASH_MISMATCH' };
    return { ok: true, path: binary, sha256: digest };
  } catch (err) {
    return { ok: false, code: err?.code === 'ENOENT' ? 'MOTIF_NODE_MISSING' : 'MOTIF_NODE_UNREADABLE' };
  }
}

module.exports = {
  MOTIF_NODE_VERSION,
  MOTIF_NODE_ARCHIVE_PINS,
  nodeBinaryName,
  sha256File,
  verifyBundledNodeBinary,
};
