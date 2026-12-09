'use strict';
// 가게 숏폼 제작에 동봉할 공식 LGPL FFmpeg 준비(GF1 · GF2 · GE1~GE6 · CE1~CE4, motif-node-runtime.cjs와 같은 틀).
// - 공식 BtbN FFmpeg-Builds ZIP을 한 번만 연 fd에서 8MiB씩 읽어 서명된 핀(src/shortform-ffmpeg-pins.cjs)의 SHA-256과 먼저 대조한다.
// - 같은 fd에서 끝부분 EOCD(ZIP64 포함)와 중앙 디렉터리만 읽고, bin/ffmpeg.exe · bin/ffprobe.exe · LICENSE.txt 세 항목만 꺼낸다
//   (171MB 아카이브를 통째로 메모리에 올리지 않는다. 링크 · 암호화 · 중복 · 다른 압축 방식은 거절).
// - 꺼낸 세 파일의 SHA-256도 핀과 대조한 뒤 destDir에 pin.json과 함께 둔다. 포장 도구는 pin.json을 자기 증명으로 믿지 않고
//   서명된 핀 · 외부 기대값 · 공식 아카이브 재추출 중 하나 이상과 다시 대조한다.
// 실행 파일 · 아카이브는 Git에 넣지 않는다.
//
// CLI:
//   node shortform-ffmpeg-runtime.cjs --download --out=<dir> [--archive-dir=<dir>] [--platform=win32] [--arch=x64]
//   node shortform-ffmpeg-runtime.cjs --stage --archive=<zip> --out=<dir> [--platform=win32] [--arch=x64]
//   node shortform-ffmpeg-runtime.cjs --verify --dir=<dir> [--platform=win32] [--arch=x64]

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const MANIFEST = 'pin.json';
const SHA256_RE = /^[a-f0-9]{64}$/;
const LICENSE_KINDS = new Set(['LGPL', 'GPL', 'OpenH264']);
// 압축 해제 상한(바이너리 하나 1GiB) · 중앙 디렉터리 상한(64MiB): 위조 아카이브로 메모리를 터뜨리지 못하게 한다
const MAX_ENTRY_BYTES = 1 << 30;
const MAX_DIRECTORY_BYTES = 64 << 20;
const assert = (value, message) => { if (!value) throw Error(message); };

// GE3: 개발 저장소(desktop/tools → ../src)와 통합 릴리스 동결 배치(unified/tools → ../source/src) 모두에서 핀을 찾는다
function loadShortformFfmpegPins() {
  const candidates = [path.join(__dirname, '..', 'src', 'shortform-ffmpeg-pins.cjs'), path.join(__dirname, '..', 'source', 'src', 'shortform-ffmpeg-pins.cjs')];
  const found = candidates.find(file => fs.existsSync(file));
  if (!found) throw Error('shortform-ffmpeg-pins.cjs was not found next to the release tools');
  return require(found);
}
// 호출자가 판 · 핀(예: 동결본 source/src/shortform-ffmpeg-pins.cjs)을 주면 그것만 쓰고, 없을 때만 도구 옆 핀을 읽는다
function pinDefaults(pins, version) {
  if (pins && version) return { pins, version };
  const loaded = loadShortformFfmpegPins();
  return { pins: pins || loaded.SHORTFORM_FFMPEG_ARCHIVE_PINS, version: version || loaded.SHORTFORM_FFMPEG_VERSION };
}

function isShortformFfmpegTarget({ clientId = 'platform', platform, arch } = {}) {
  return clientId === 'platform' && platform === 'win32' && arch === 'x64';
}

const targetKey = (platform, arch) => `${platform}-${arch}`;
const binaryNames = platform => (platform === 'win32' ? ['ffmpeg.exe', 'ffprobe.exe'] : ['ffmpeg', 'ffprobe']);
// GE6 · CE3: LICENSE · COPYING · NOTICE 원문(예 COPYING.LGPLv2.1)만 라이선스 파일로 본다
const licenseName = name => typeof name === 'string' && /^(?:LICENSE|COPYING|NOTICE)[A-Za-z0-9._-]*$/i.test(name);
// GE4: 공유 빌드 DLL · dylib 이름은 경로 구분자 · 상위 경로 없는 평범한 파일명만
const libName = (name, platform) => typeof name === 'string' && name.length <= 128 && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) && !name.includes('..') && (platform === 'win32' ? /\.dll$/i : /\.dylib$/i).test(name) && !licenseName(name);
const plainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const sha256Buffer = buffer => crypto.createHash('sha256').update(buffer).digest('hex');

// 큰 바이너리는 1MiB씩 읽어 해시한다. 해시 캐시는 두지 않는다(GA3)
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

function lstatOrNull(file) {
  try { return fs.lstatSync(file); } catch (error) { if (error?.code === 'ENOENT') return null; throw error; }
}
function regularFile(file, what) {
  const st = lstatOrNull(file);
  assert(st, 'Shortform FFmpeg ' + what + ' is missing');
  assert(!st.isSymbolicLink() && st.isFile(), 'Shortform FFmpeg ' + what + ' must be a regular file (not a link)');
  return st;
}
function realDirectory(dir, message) {
  const st = lstatOrNull(dir);
  assert(st && !st.isSymbolicLink() && st.isDirectory(), message);
  return st;
}
// CA1: macOS 표준 시스템 링크(/tmp -> /private/tmp, /var -> /private/var, /etc -> /private/etc)는 OS 고유 구조라
// 시스템 루트 접두어만 실경로로 정규화하고, 그 아래 사용자가 만든 링크 · 정션은 모두 거절한다.
function normalizeOsRootSymlink(resolved, hostPlatform = process.platform) {
  if (hostPlatform !== 'darwin') return resolved;
  for (const prefix of ['/tmp', '/var', '/etc']) {
    if (resolved === prefix || resolved.startsWith(prefix + '/')) return '/private' + resolved;
  }
  return resolved;
}
// GA7 · CA1: 대상 경로의 조상이 링크 · Windows 정션이 아닌 실제 폴더여야 한다.
// 신뢰 기준 폴더(base, 예: 빌드가 배타적으로 만든 out)를 주면 base 자체가 실제 폴더임을 확인하고 그 아래 성분만 검사한다.
function assertNoLinkedAncestors(targetPath, { base = null, hostPlatform = process.platform } = {}) {
  assert(typeof targetPath === 'string' && targetPath, 'Shortform FFmpeg path required');
  const resolved = normalizeOsRootSymlink(path.resolve(targetPath), hostPlatform);
  if (base !== null && base !== undefined) {
    const resolvedBase = normalizeOsRootSymlink(path.resolve(base), hostPlatform);
    const baseSt = lstatOrNull(resolvedBase);
    assert(baseSt && !baseSt.isSymbolicLink() && baseSt.isDirectory(), 'Shortform FFmpeg base directory must be a real directory: ' + resolvedBase);
    const rel = path.relative(resolvedBase, resolved);
    assert(!rel.startsWith('..') && !path.isAbsolute(rel), 'Shortform FFmpeg path escaped its base directory: ' + resolved);
    let cur = resolvedBase;
    for (const part of rel.split(path.sep).filter(Boolean)) {
      cur = path.join(cur, part);
      const st = lstatOrNull(cur);
      if (!st) return;
      assert(!st.isSymbolicLink(), 'Shortform FFmpeg path contains a link or junction: ' + cur);
      assert(st.isDirectory(), 'Shortform FFmpeg path component must be a directory: ' + cur);
    }
    return;
  }
  const { root } = path.parse(resolved);
  let cur = root;
  for (const part of ['', ...resolved.slice(root.length).split(path.sep).filter(Boolean)]) {
    cur = part ? path.join(cur, part) : cur;
    const st = lstatOrNull(cur);
    if (!st) return;
    assert(!st.isSymbolicLink(), 'Shortform FFmpeg path contains a link or junction: ' + cur);
    assert(st.isDirectory(), 'Shortform FFmpeg path component must be a directory: ' + cur);
  }
}
function validLicenses(list) {
  return Array.isArray(list) && list.length > 0 && list.every(kind => LICENSE_KINDS.has(kind)) && new Set(list).size === list.length;
}

// ── 단일 fd ZIP 읽기(중앙 디렉터리 기준, stored · deflate만, ZIP64 지원) ──
function readAt(fd, length, position) {
  assert(Number.isSafeInteger(length) && length >= 0 && Number.isSafeInteger(position) && position >= 0, 'Invalid shortform FFmpeg archive (offset)');
  const buffer = Buffer.alloc(length);
  let done = 0;
  while (done < length) {
    const count = fs.readSync(fd, buffer, done, length - done, position + done);
    assert(count > 0, 'Invalid shortform FFmpeg archive (ended early)');
    done += count;
  }
  return buffer;
}
function safeNumber(big) {
  assert(big <= BigInt(Number.MAX_SAFE_INTEGER), 'Invalid shortform FFmpeg archive (zip64 value too large)');
  return Number(big);
}
function sha256Fd(fd, size) {
  const hash = crypto.createHash('sha256');
  const buffer = Buffer.allocUnsafe(8 << 20);
  let position = 0;
  while (position < size) {
    const count = fs.readSync(fd, buffer, 0, Math.min(buffer.length, size - position), position);
    assert(count > 0, 'Invalid shortform FFmpeg archive (ended early)');
    hash.update(buffer.subarray(0, count));
    position += count;
  }
  // 해시하는 동안 파일이 늘었다면 같은 바이트를 보았다고 할 수 없다
  assert(fs.readSync(fd, Buffer.alloc(1), 0, 1, size) === 0, 'Shortform FFmpeg archive changed while hashing');
  return hash.digest('hex');
}
function findCentralDirectory(fd, size) {
  assert(size >= 22, 'Invalid shortform FFmpeg archive (zip directory missing)');
  const tailLength = Math.min(size, 22 + 0xffff);
  const tailStart = size - tailLength;
  const tail = readAt(fd, tailLength, tailStart);
  let eocd = -1;
  // 주석 길이까지 파일 끝과 정확히 맞는 EOCD만 받는다(주석 속 가짜 서명 거절)
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === 0x06054b50 && i + 22 + tail.readUInt16LE(i + 20) === tail.length) { eocd = i; break; }
  }
  assert(eocd >= 0, 'Invalid shortform FFmpeg archive (zip directory missing)');
  const eocdAt = tailStart + eocd;
  let disk = tail.readUInt16LE(eocd + 4), directoryDisk = tail.readUInt16LE(eocd + 6), diskEntries = tail.readUInt16LE(eocd + 8);
  let count = tail.readUInt16LE(eocd + 10), directorySize = tail.readUInt32LE(eocd + 12), directoryOffset = tail.readUInt32LE(eocd + 16);
  let limit = eocdAt;
  if (count === 0xffff || diskEntries === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
    const locatorAt = eocdAt - 20;
    assert(locatorAt >= 0, 'Invalid shortform FFmpeg archive (zip64 locator missing)');
    const locator = readAt(fd, 20, locatorAt);
    assert(locator.readUInt32LE(0) === 0x07064b50, 'Invalid shortform FFmpeg archive (zip64 locator missing)');
    assert(locator.readUInt32LE(4) === 0 && locator.readUInt32LE(16) === 1, 'Multi-disk shortform FFmpeg archives are not supported');
    const recordAt = safeNumber(locator.readBigUInt64LE(8));
    assert(recordAt + 56 <= locatorAt, 'Invalid shortform FFmpeg archive (zip64 record)');
    const record = readAt(fd, 56, recordAt);
    assert(record.readUInt32LE(0) === 0x06064b50, 'Invalid shortform FFmpeg archive (zip64 record)');
    disk = record.readUInt32LE(16); directoryDisk = record.readUInt32LE(20);
    diskEntries = safeNumber(record.readBigUInt64LE(24)); count = safeNumber(record.readBigUInt64LE(32));
    directorySize = safeNumber(record.readBigUInt64LE(40)); directoryOffset = safeNumber(record.readBigUInt64LE(48));
    limit = recordAt;
  }
  assert(disk === 0 && directoryDisk === 0 && diskEntries === count, 'Multi-disk shortform FFmpeg archives are not supported');
  assert(directorySize <= MAX_DIRECTORY_BYTES && count * 46 <= directorySize && directoryOffset + directorySize <= limit, 'Invalid shortform FFmpeg archive (zip directory bounds)');
  return { count, directoryOffset, directorySize };
}
function parseCentralDirectory(buf, count) {
  const entries = [];
  let offset = 0;
  for (let n = 0; n < count; n++) {
    assert(offset + 46 <= buf.length && buf.readUInt32LE(offset) === 0x02014b50, 'Invalid shortform FFmpeg archive (zip entry)');
    const versionMadeBy = buf.readUInt16LE(offset + 4);
    const flags = buf.readUInt16LE(offset + 8);
    const method = buf.readUInt16LE(offset + 10);
    const crc32 = buf.readUInt32LE(offset + 16);
    let compressedSize = buf.readUInt32LE(offset + 20);
    let size = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const externalAttrs = buf.readUInt32LE(offset + 38);
    let localOffset = buf.readUInt32LE(offset + 42);
    const end = offset + 46 + nameLen + extraLen + commentLen;
    assert(end <= buf.length, 'Invalid shortform FFmpeg archive (zip entry)');
    const name = buf.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
    if (size === 0xffffffff || compressedSize === 0xffffffff || localOffset === 0xffffffff) {
      const extra = buf.subarray(offset + 46 + nameLen, offset + 46 + nameLen + extraLen);
      let at = 0, field = null;
      while (at + 4 <= extra.length) {
        const id = extra.readUInt16LE(at), len = extra.readUInt16LE(at + 2);
        assert(at + 4 + len <= extra.length, 'Invalid shortform FFmpeg archive (zip64 field)');
        if (id === 0x0001) { field = extra.subarray(at + 4, at + 4 + len); break; }
        at += 4 + len;
      }
      assert(field, 'Invalid shortform FFmpeg archive (zip64 field missing)');
      let p = 0;
      const next = () => { assert(p + 8 <= field.length, 'Invalid shortform FFmpeg archive (zip64 field)'); const value = safeNumber(field.readBigUInt64LE(p)); p += 8; return value; };
      if (size === 0xffffffff) size = next();
      if (compressedSize === 0xffffffff) compressedSize = next();
      if (localOffset === 0xffffffff) localOffset = next();
    }
    // 외부 속성 상위 16비트의 유닉스 모드는 만든 쪽이 유닉스(versionMadeBy 상위 바이트 3)일 때만 뜻이 있다
    const unix = (versionMadeBy >> 8) === 3;
    const unixType = unix ? (externalAttrs >>> 16) & 0o170000 : 0;
    const isLink = unix && unixType === 0o120000;
    const isDir = name.endsWith('/') || (unix ? unixType === 0o040000 : (externalAttrs & 0x10) !== 0);
    entries.push({ name, method, crc32, flags, size, compressedSize, localOffset, isLink, unixType, encrypted: (flags & 1) !== 0, isFile: !isLink && !isDir && (!unix || unixType === 0 || unixType === 0o100000) });
    offset = end;
  }
  return entries;
}
function readEntry(fd, entry, fileSize) {
  assert(entry.method === 0 || entry.method === 8, 'Unsupported shortform FFmpeg archive compression');
  assert(entry.size <= MAX_ENTRY_BYTES && entry.compressedSize <= fileSize && entry.localOffset + 30 <= fileSize, 'Invalid shortform FFmpeg archive (zip entry bounds)');
  const header = readAt(fd, 30, entry.localOffset);
  assert(header.readUInt32LE(0) === 0x04034b50, 'Invalid shortform FFmpeg archive (zip local header)');
  // GA12 · GA4: 로컬 헤더의 CRC-32도 중앙 디렉터리와 같아야 한다(데이터 서술자 비트 3이 켜진 항목은 로컬 칸이 0일 수 있고, 압축 데이터 바로 뒤 데이터 서술자의 CRC · 크기가 맞아야 한다)
  const localFlags = header.readUInt16LE(6), localCrc = header.readUInt32LE(14);
  const hasDataDescriptor = (localFlags & 8) !== 0;
  assert(((entry.flags & 8) !== 0) === hasDataDescriptor, 'Invalid shortform FFmpeg archive (zip data descriptor flag mismatch)');
  assert(localCrc === entry.crc32 || (hasDataDescriptor && localCrc === 0), 'Shortform FFmpeg archive entry CRC-32 mismatch');
  const nameLen = header.readUInt16LE(26), extraLen = header.readUInt16LE(28);
  assert(entry.localOffset + 30 + nameLen <= fileSize && readAt(fd, nameLen, entry.localOffset + 30).toString('utf8') === entry.name, 'Invalid shortform FFmpeg archive (zip local name differs)');
  const start = entry.localOffset + 30 + nameLen + extraLen;
  assert(start + entry.compressedSize <= fileSize, 'Invalid shortform FFmpeg archive (zip entry bounds)');
  if (hasDataDescriptor) {
    const ddOffset = start + entry.compressedSize;
    assert(ddOffset + 12 <= fileSize, 'Invalid shortform FFmpeg archive (zip data descriptor missing)');
    const probe = readAt(fd, Math.min(24, fileSize - ddOffset), ddOffset);
    const ddStart = probe.readUInt32LE(0) === 0x08074b50 ? 4 : 0;
    assert(ddStart + 12 <= probe.length, 'Invalid shortform FFmpeg archive (zip data descriptor missing)');
    const ddCrc = probe.readUInt32LE(ddStart);
    // R3 GA3: 정상 32비트 서술자가 맞으면 즉시 끝내고, 64비트 후보는 safeNumber 예외 없이 BigInt로 직접 대조한다
    const match32 = ddCrc === entry.crc32 && probe.readUInt32LE(ddStart + 4) === entry.compressedSize && probe.readUInt32LE(ddStart + 8) === entry.size;
    const match64 = !match32 && ddStart + 20 <= probe.length && ddCrc === entry.crc32 && probe.readBigUInt64LE(ddStart + 4) === BigInt(entry.compressedSize) && probe.readBigUInt64LE(ddStart + 12) === BigInt(entry.size);
    assert(match32 || match64, 'Invalid shortform FFmpeg archive (zip data descriptor mismatch)');
  }
  const raw = readAt(fd, entry.compressedSize, start);
  let data;
  if (entry.method === 0) data = raw;
  else {
    try { data = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(entry.size, 1) }); } catch { throw Error('Shortform FFmpeg archive entry does not inflate to its recorded size'); }
  }
  assert(data.length === entry.size, 'Shortform FFmpeg archive entry size differs from its directory record');
  // GA12: 크기가 같아도 바이트가 상한 항목은 CRC-32로 거절한다(Node 내장 zlib.crc32)
  assert(zlib.crc32(data) === entry.crc32, 'Shortform FFmpeg archive entry CRC-32 mismatch');
  return data;
}

/**
 * TOCTOU 방지: 아카이브를 한 번만 열고, 같은 fd에서 전체 SHA-256 → 중앙 디렉터리 → 세 항목 추출까지 한다.
 * 꺼낸 ffmpeg · ffprobe · LICENSE의 SHA-256은 핀에 값이 있으면 반드시 같아야 한다.
 */
function readPinnedFfmpegArchiveEntries(archivePath, pin) {
  assert(plainObject(pin) && typeof pin.file === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*\.zip$/i.test(pin.file) && (pin.format === undefined || pin.format === 'zip') && SHA256_RE.test(pin.sha256 || ''), 'Shortform FFmpeg archive pin is invalid');
  const licenseFile = pin.licenseFile || 'LICENSE.txt';
  assert(licenseName(licenseFile), 'Shortform FFmpeg archive pin has an unsafe license file name');
  assert(typeof archivePath === 'string' && archivePath, 'Shortform FFmpeg archive missing');
  const st = lstatOrNull(archivePath);
  assert(st, 'Shortform FFmpeg archive missing');
  assert(!st.isSymbolicLink() && st.isFile(), 'Shortform FFmpeg archive must be a regular file (not a link)');
  assert(path.basename(archivePath) === pin.file, 'Shortform FFmpeg archive name differs from the pin');
  const fd = fs.openSync(archivePath, 'r');
  try {
    const fst = fs.fstatSync(fd);
    assert(fst.isFile(), 'Shortform FFmpeg archive must be a regular file (not a link)');
    const size = fst.size;
    const archiveSha256 = sha256Fd(fd, size);
    assert(archiveSha256 === pin.sha256, 'Shortform FFmpeg archive digest differs from the signed pin');
    const { count, directoryOffset, directorySize } = findCentralDirectory(fd, size);
    const entries = parseCentralDirectory(readAt(fd, directorySize, directoryOffset), count);
    const root = pin.file.replace(/\.zip$/i, '');
    const pick = name => {
      const found = entries.filter(entry => entry.name === name);
      assert(found.length === 1, 'Shortform FFmpeg archive must contain exactly one ' + name);
      const entry = found[0];
      assert(!entry.isLink && entry.unixType !== 0o120000, 'Shortform FFmpeg archive entry must not be a link: ' + name);
      assert(!entry.encrypted, 'Shortform FFmpeg archive entry must not be encrypted: ' + name);
      assert(entry.isFile, 'Shortform FFmpeg archive entry must be a regular file: ' + name);
      return readEntry(fd, entry, size);
    };
    const ffmpeg = pick(`${root}/bin/ffmpeg.exe`);
    const ffprobe = pick(`${root}/bin/ffprobe.exe`);
    const license = pick(`${root}/${licenseFile}`);
    const result = { archiveSha256, ffmpeg, ffprobe, license, licenseFile, ffmpegSha256: sha256Buffer(ffmpeg), ffprobeSha256: sha256Buffer(ffprobe), licenseSha256: sha256Buffer(license) };
    if (pin.ffmpegSha256 !== undefined) assert(result.ffmpegSha256 === pin.ffmpegSha256, 'Shortform FFmpeg ffmpeg digest differs from the signed pin');
    if (pin.ffprobeSha256 !== undefined) assert(result.ffprobeSha256 === pin.ffprobeSha256, 'Shortform FFmpeg ffprobe digest differs from the signed pin');
    if (pin.licenseSha256 !== undefined) assert(result.licenseSha256 === pin.licenseSha256, 'Shortform FFmpeg license digest differs from the signed pin');
    return result;
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * 검증한 공식 아카이브에서 ffmpeg · ffprobe · LICENSE만 destDir에 꺼내고 pin.json을 적는다.
 * destDir은 없거나 비어 있는 실제 폴더여야 한다. 모든 파일은 'wx'로 새로 만든다.
 */
function stageBundledShortformFfmpeg({ platform, arch, archivePath, destDir, pins, version, base = null } = {}) {
  const target = pinDefaults(pins, version);
  assert(platform === 'win32', 'Shortform FFmpeg bundling supports win32-x64 only in phase 1');
  const pin = target.pins[targetKey(platform, arch)];
  assert(pin, 'No pinned shortform FFmpeg archive for this target');
  assert(validLicenses(pin.licenses), 'Shortform FFmpeg pin licenses must be a non-empty LGPL/GPL/OpenH264 list');
  assert(typeof destDir === 'string' && destDir, 'Shortform FFmpeg stage directory required');
  const dir = path.resolve(destDir);
  // GA7 · CA1: 만들거나 쓰기 전에 준비 폴더와 그 조상에 링크 · 정션이 없는지 본다
  assertNoLinkedAncestors(path.dirname(dir), { base });
  const extracted = readPinnedFfmpegArchiveEntries(archivePath, pin);
  assertNoLinkedAncestors(path.dirname(dir), { base });
  const existing = lstatOrNull(dir);
  if (existing) {
    assert(!existing.isSymbolicLink() && existing.isDirectory(), 'Shortform FFmpeg stage directory must be a real directory (not a link)');
    assert(fs.readdirSync(dir).length === 0, 'Shortform FFmpeg stage directory must be empty');
  } else {
    fs.mkdirSync(dir, { recursive: true });
  }
  assertNoLinkedAncestors(dir, { base });
  realDirectory(dir, 'Shortform FFmpeg stage directory must be a real directory (not a link)');
  if (process.platform !== 'win32') fs.chmodSync(dir, 0o755);
  const [ffmpegName, ffprobeName] = binaryNames(platform);
  for (const [name, bytes] of [[ffmpegName, extracted.ffmpeg], [ffprobeName, extracted.ffprobe]]) {
    fs.writeFileSync(path.join(dir, name), bytes, { mode: 0o755, flag: 'wx' });
    if (process.platform !== 'win32') fs.chmodSync(path.join(dir, name), 0o755);
  }
  fs.writeFileSync(path.join(dir, extracted.licenseFile), extracted.license, { mode: 0o644, flag: 'wx' });
  const manifest = {
    schemaVersion: 1,
    version: target.version,
    platform,
    arch,
    archive: pin.file,
    archiveSha256: extracted.archiveSha256,
    ffmpeg: extracted.ffmpegSha256,
    ffprobe: extracted.ffprobeSha256,
    licenses: [...pin.licenses],
    licenseFiles: { [extracted.licenseFile]: extracted.licenseSha256 },
  };
  fs.writeFileSync(path.join(dir, MANIFEST), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  return { dir, manifest, archiveSha256: extracted.archiveSha256, ffmpegSha256: extracted.ffmpegSha256, ffprobeSha256: extracted.ffprobeSha256, licenseSha256: extracted.licenseSha256 };
}

// GE1 · CE1: pin.json 밖의 외부 고정 해시(ffmpeg · ffprobe 필수, libs · licenseFiles는 있으면 이름과 해시까지)
function sameMap(want, have) {
  const a = Object.keys(want).sort(), b = Object.keys(have).sort();
  return a.length === b.length && a.every((key, i) => key === b[i] && want[key] === have[key]);
}
function checkExpectedPins(expectedPins, manifest, libs, licenseFiles) {
  assert(plainObject(expectedPins) && SHA256_RE.test(String(expectedPins.ffmpeg || '')) && SHA256_RE.test(String(expectedPins.ffprobe || '')), 'Shortform FFmpeg expected pins need lowercase SHA-256 values for ffmpeg and ffprobe');
  assert(expectedPins.ffmpeg === manifest.ffmpeg && expectedPins.ffprobe === manifest.ffprobe, 'Shortform FFmpeg pin.json does not match the expected external pins');
  if (expectedPins.libs !== undefined) {
    assert(plainObject(expectedPins.libs), 'Shortform FFmpeg expected pins libs must be an object');
    assert(sameMap(expectedPins.libs, libs), 'Shortform FFmpeg pin.json libs do not match the expected external pins');
  }
  if (expectedPins.licenseFiles !== undefined) {
    assert(plainObject(expectedPins.licenseFiles), 'Shortform FFmpeg expected pins licenseFiles must be an object');
    assert(sameMap(expectedPins.licenseFiles, licenseFiles), 'Shortform FFmpeg license files do not match the expected external pins');
  }
}

/**
 * 포장 도구용: 준비된 shortform-ffmpeg 폴더를 찾아 전수 검증한다.
 * - 폴더에는 pin.json · ffmpeg · ffprobe · pin.json libs · 라이선스 원문만 있어야 하고(링크 · 다른 파일 거절), 실제 해시가 pin.json과 같아야 한다.
 * - pin.json은 스스로를 보증하지 못한다: 서명된 핀 해시(있으면 반드시 일치), expectedPins, archivePath(공식 아카이브 재추출)와 대조해 trust를 정한다.
 * - required(릴리스)면 폴더가 없거나 trust가 'manifest'(자기 증명뿐)일 때 예외다(우회 옵션 없음, fail-closed).
 * @returns {{ dir, platform, arch, ffmpegSha256, ffprobeSha256, licenses, licenseFiles, libs, manifest, trust: 'pin' | 'expected' | 'archive' | 'manifest', expectedPins } | null}
 */
function resolveShortformFfmpegBundle({ root, platform, arch, dir = null, required = false, pins, version, archivePath = null, expectedPins = null } = {}) {
  const target = pinDefaults(pins, version);
  const key = targetKey(platform, arch);
  let base = null;
  if (dir) base = path.resolve(dir);
  else {
    assert(typeof root === 'string' && root, 'Shortform FFmpeg root directory required');
    base = [path.join(root, 'build', 'shortform-ffmpeg'), path.join(root, '.stage', 'shortform-ffmpeg', key)].map(candidate => path.resolve(candidate)).find(candidate => lstatOrNull(candidate)) || null;
  }
  if (!base || !lstatOrNull(base)) {
    if (dir) throw Error('Shortform FFmpeg directory does not exist: ' + base);
    if (required) throw Error('Release builds must bundle the verified shortform FFmpeg (stage it with shortform-ffmpeg-runtime.cjs or pass --shortform-ffmpeg-dir).');
    return null;
  }
  realDirectory(base, 'Shortform FFmpeg directory must be a real directory');
  regularFile(path.join(base, MANIFEST), MANIFEST);
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(base, MANIFEST), 'utf8')); } catch { throw Error('Shortform FFmpeg pin.json is not valid JSON'); }
  assert(plainObject(manifest), 'Shortform FFmpeg pin.json must be an object');
  assert(manifest.schemaVersion === undefined || manifest.schemaVersion === 1, 'Shortform FFmpeg pin.json schemaVersion is unsupported');
  assert(manifest.version === undefined || manifest.version === target.version, 'Shortform FFmpeg pin.json version differs from the signed pin');
  assert(typeof manifest.ffmpeg === 'string' && SHA256_RE.test(manifest.ffmpeg) && typeof manifest.ffprobe === 'string' && SHA256_RE.test(manifest.ffprobe), 'Shortform FFmpeg pin.json needs lowercase SHA-256 values for ffmpeg and ffprobe');
  assert(validLicenses(manifest.licenses), 'Shortform FFmpeg pin.json licenses must be a non-empty LGPL/GPL/OpenH264 list');
  // GE3 · CE2: 대상 플랫폼과 아키텍처는 빠뜨릴 수 없다
  assert(typeof manifest.platform === 'string' && manifest.platform === platform, 'Shortform FFmpeg pin.json platform does not match the build target');
  assert(typeof manifest.arch === 'string' && manifest.arch === arch, 'Shortform FFmpeg pin.json arch does not match the build target');
  const [ffmpegName, ffprobeName] = binaryNames(platform);
  // GE4: 공유 빌드 DLL · dylib
  const libs = {};
  if (manifest.libs !== undefined) {
    assert(plainObject(manifest.libs), 'Shortform FFmpeg pin.json libs must be an object of file name to SHA-256');
    for (const [name, want] of Object.entries(manifest.libs).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      assert(libName(name, platform) && name !== ffmpegName && name !== ffprobeName, 'Shortform FFmpeg pin.json libs has an unsafe file name: ' + name);
      assert(typeof want === 'string' && SHA256_RE.test(want), 'Shortform FFmpeg pin.json libs needs lowercase SHA-256 for ' + name);
      libs[name] = want;
    }
  }
  // 폴더 전수: 알려진 이름 밖의 항목(다른 실행 파일 · 하위 폴더 · 링크)은 싣지 않는다
  const known = new Set([MANIFEST, ffmpegName, ffprobeName, ...Object.keys(libs)]);
  const names = fs.readdirSync(base).sort();
  for (const name of names) {
    assert(known.has(name) || licenseName(name), 'Shortform FFmpeg directory contains an unexpected file: ' + name);
    regularFile(path.join(base, name), name);
  }
  for (const [name, want] of [[ffmpegName, manifest.ffmpeg], [ffprobeName, manifest.ffprobe], ...Object.entries(libs)]) {
    regularFile(path.join(base, name), name);
    assert(sha256File(path.join(base, name)) === want, 'Shortform FFmpeg ' + name + ' does not match pin.json');
  }
  // GE6 · CE3: 라이선스 원문이 하나도 없으면 싣지 않는다. pin.json licenseFiles가 있으면 이름과 해시까지 맞아야 한다
  const licenseFiles = {};
  for (const name of names.filter(licenseName)) licenseFiles[name] = sha256File(path.join(base, name));
  assert(Object.keys(licenseFiles).length > 0, 'Shortform FFmpeg needs at least one license text file (LICENSE*, COPYING*, NOTICE*)');
  if (manifest.licenseFiles !== undefined) {
    assert(plainObject(manifest.licenseFiles), 'Shortform FFmpeg pin.json licenseFiles must be an object');
    assert(sameMap(manifest.licenseFiles, licenseFiles), 'Shortform FFmpeg license files do not match pin.json licenseFiles');
  }

  // pin.json 밖의 기준(서명된 핀 · 호출자 기대값 · 공식 아카이브 재추출)과 대조한다
  const pin = target.pins[key] || null;
  let trust = 'manifest';
  if (pin) {
    const archiveRecorded = manifest.archive !== undefined || manifest.archiveSha256 !== undefined;
    if (archiveRecorded) assert(manifest.archive === pin.file && manifest.archiveSha256 === pin.sha256, 'Shortform FFmpeg was not staged from the pinned official archive');
    if (pin.ffmpegSha256 !== undefined) assert(manifest.ffmpeg === pin.ffmpegSha256, 'Shortform FFmpeg ffmpeg differs from the signed pin');
    if (pin.ffprobeSha256 !== undefined) assert(manifest.ffprobe === pin.ffprobeSha256, 'Shortform FFmpeg ffprobe differs from the signed pin');
    if (pin.licenseSha256 !== undefined) assert(licenseFiles[pin.licenseFile || 'LICENSE.txt'] === pin.licenseSha256, 'Shortform FFmpeg license text differs from the signed pin');
    // GA1 · CA1 · A1: 서명된 핀 밖의 DLL · 라이선스 파일이 pin.json에 함께 적혀 들어와도 싣지 않는다(이름 · 해시 정확 일치)
    assert(sameMap(pin.libs || {}, libs), 'Shortform FFmpeg libs differ from the signed pin');
    if (pin.licenseSha256 !== undefined) assert(sameMap({ [pin.licenseFile || 'LICENSE.txt']: pin.licenseSha256 }, licenseFiles), 'Shortform FFmpeg license files differ from the signed pin');
    if (Array.isArray(pin.licenses)) assert(sameMap(Object.fromEntries(pin.licenses.map(kind => [kind, true])), Object.fromEntries(manifest.licenses.map(kind => [kind, true]))), 'Shortform FFmpeg pin.json licenses differ from the signed pin');
    if (archiveRecorded && pin.ffmpegSha256 !== undefined && pin.ffprobeSha256 !== undefined && pin.licenseSha256 !== undefined) trust = 'pin';
  }
  if (expectedPins != null) {
    checkExpectedPins(expectedPins, manifest, libs, licenseFiles);
    if (trust === 'manifest') trust = 'expected';
  }
  if (archivePath != null) {
    assert(pin, 'No pinned shortform FFmpeg archive for this target');
    const extracted = readPinnedFfmpegArchiveEntries(archivePath, pin);
    assert(manifest.ffmpeg === extracted.ffmpegSha256, 'Shortform FFmpeg ffmpeg differs from the pinned official archive');
    assert(manifest.ffprobe === extracted.ffprobeSha256, 'Shortform FFmpeg ffprobe differs from the pinned official archive');
    assert(licenseFiles[extracted.licenseFile] === extracted.licenseSha256, 'Shortform FFmpeg license text differs from the pinned official archive');
    // GA1 · CA1 · A1: 공식 아카이브에서 꺼내는 것은 세 파일뿐이다. 그 밖의 DLL · 라이선스 파일은 받지 않는다
    assert(sameMap(pin.libs || {}, libs), 'Shortform FFmpeg libs differ from the pinned official archive');
    assert(sameMap({ [extracted.licenseFile]: extracted.licenseSha256 }, licenseFiles), 'Shortform FFmpeg license files differ from the pinned official archive');
    if (trust !== 'pin') trust = 'archive';
  }
  if (required) assert(trust !== 'manifest', 'Release builds must verify the shortform FFmpeg against an external reference (signed pin hashes, expected pins or the pinned official archive).');
  return { dir: base, platform, arch, ffmpegSha256: manifest.ffmpeg, ffprobeSha256: manifest.ffprobe, licenses: [...manifest.licenses], licenseFiles, libs, manifest, trust, expectedPins };
}

// ── 포장 뒤 전달 · 검증(GF1 · CF2): extraResources를 쓰지 않고 afterPack에서 resources/shortform-ffmpeg/로 직접 복사한다 ──
function shortformResourcesDir(appOutDir, platform, productFilename) {
  if (platform !== 'darwin') return path.join(appOutDir, 'resources');
  let app = productFilename ? productFilename + '.app' : null;
  if (!app) {
    const apps = fs.readdirSync(appOutDir).filter(name => name.endsWith('.app'));
    assert(apps.length === 1, 'Packaged macOS app bundle not found');
    app = apps[0];
  }
  return path.join(appOutDir, app, 'Contents', 'Resources');
}
// GA5: appOutDir부터 대상까지 이미 있는 경로 성분이 하나라도 링크 · 정션이면 빌드 출력 밖을 지우지 않도록 멈춘다
function sfNoLinkedComponents(appOutDir, target) {
  const rootDir = path.resolve(appOutDir), rel = path.relative(rootDir, path.resolve(target));
  assert(rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)), 'Shortform FFmpeg target escaped the build output');
  let cur = rootDir;
  for (const part of ['', ...rel.split(path.sep).filter(Boolean)]) {
    cur = part ? path.join(cur, part) : cur;
    const st = lstatOrNull(cur);
    if (!st) return;
    assert(!st.isSymbolicLink(), 'Shortform FFmpeg delivery path contains a link: ' + cur);
    assert(st.isDirectory(), 'Shortform FFmpeg delivery path component must be a directory: ' + cur);
  }
}
function deliveredWants(platform, ffmpegSha256, ffprobeSha256, libs, licenseFiles) {
  assert(SHA256_RE.test(ffmpegSha256 || '') && SHA256_RE.test(ffprobeSha256 || ''), 'Delivered shortform FFmpeg has no pinned digest');
  const [ffmpegName, ffprobeName] = binaryNames(platform);
  const wants = { [ffmpegName]: ffmpegSha256, [ffprobeName]: ffprobeSha256 };
  for (const [name, want] of Object.entries(libs || {})) {
    assert(libName(name, platform) && SHA256_RE.test(want || ''), 'Delivered shortform FFmpeg lib pin is invalid: ' + name);
    wants[name] = want;
  }
  for (const [name, want] of Object.entries(licenseFiles || {})) {
    assert(licenseName(name) && SHA256_RE.test(want || ''), 'Delivered shortform FFmpeg license pin is invalid: ' + name);
    wants[name] = want;
  }
  return wants;
}

/**
 * 산출물 resources/shortform-ffmpeg/를 대조한다. 기대 목록(ffmpeg · ffprobe · libs · licenseFiles) 밖의 항목이 하나라도 있으면 예외.
 * licenseFiles를 주지 않으면 라이선스 이름의 파일만 더 허용하되 최소 1개는 있어야 한다.
 */
function verifyDeliveredShortformFfmpeg({ resourcesDir, platform, ffmpegSha256, ffprobeSha256, licenseFiles = null, libs = null }) {
  const wants = deliveredWants(platform, ffmpegSha256, ffprobeSha256, libs, licenseFiles);
  const target = path.join(resourcesDir, 'shortform-ffmpeg');
  const st = lstatOrNull(target);
  assert(st, 'Delivered shortform FFmpeg directory is missing');
  assert(!st.isSymbolicLink() && st.isDirectory(), 'Delivered shortform FFmpeg directory must be a real directory');
  const names = fs.readdirSync(target).sort();
  for (const name of names) assert(Object.hasOwn(wants, name) || (!licenseFiles && licenseName(name)), 'Delivered shortform FFmpeg directory contains an unexpected file: ' + name);
  assert(names.some(licenseName), 'Delivered shortform FFmpeg license text is missing');
  for (const name of licenseFiles ? [] : names.filter(licenseName)) regularFile(path.join(target, name), 'delivered ' + name);
  for (const [name, want] of Object.entries(wants)) {
    regularFile(path.join(target, name), 'delivered ' + name);
    assert(sha256File(path.join(target, name)) === want, 'Delivered shortform ' + name + ' does not match runtime.json');
  }
  return { resourcesDir, target, ffmpegSha256, ffprobeSha256 };
}

function deliverShortformFfmpeg({ appOutDir, platform, productFilename = null, source }) {
  assert(source && typeof source.dir === 'string' && source.dir, 'Verified shortform FFmpeg source directory missing');
  assert(Object.keys(source.licenseFiles || {}).length > 0, 'Verified shortform FFmpeg license files missing');
  const wants = deliveredWants(platform, source.ffmpegSha256, source.ffprobeSha256, source.libs, source.licenseFiles);
  realDirectory(source.dir, 'Shortform FFmpeg directory must be a real directory');
  // 준비 뒤 원본이 링크 · 다른 바이트로 바뀌었으면 복사하지 않는다(읽은 바이트를 대조한 뒤 그대로 쓴다)
  const payload = Object.entries(wants).map(([name, want]) => {
    const from = path.join(source.dir, name);
    regularFile(from, name);
    const bytes = fs.readFileSync(from);
    assert(sha256Buffer(bytes) === want, 'Shortform FFmpeg ' + name + ' changed after staging');
    return [name, bytes];
  });
  const resourcesDir = shortformResourcesDir(appOutDir, platform, productFilename);
  const target = path.join(resourcesDir, 'shortform-ffmpeg');
  sfNoLinkedComponents(appOutDir, target);
  const existing = lstatOrNull(target);
  if (existing) {
    assert(!existing.isSymbolicLink() && existing.isDirectory(), 'Delivered shortform FFmpeg directory must be a real directory');
    fs.rmSync(target, { recursive: true, force: true });
  }
  fs.mkdirSync(target, { recursive: true });
  sfNoLinkedComponents(appOutDir, target);
  for (const [name, bytes] of payload) {
    const file = path.join(target, name), binary = !licenseName(name);
    fs.writeFileSync(file, bytes, { mode: binary ? 0o755 : 0o644, flag: 'wx' });
    if (platform !== 'win32' && process.platform !== 'win32') fs.chmodSync(file, binary ? 0o755 : 0o644);
  }
  return verifyDeliveredShortformFfmpeg({ resourcesDir, platform, ffmpegSha256: source.ffmpegSha256, ffprobeSha256: source.ffprobeSha256, licenseFiles: source.licenseFiles, libs: source.libs });
}

// ── CLI ──
function defaultShortformFfmpegDownloader(url, file) {
  const result = cp.spawnSync(process.platform === 'win32' ? 'curl.exe' : 'curl', ['--fail', '--location', '--retry', '2', '--output', file, url], { encoding: 'utf8', windowsHide: true, maxBuffer: 16 << 20, timeout: 1800000 });
  assert(result.status === 0, 'Shortform FFmpeg download failed: ' + (result.error?.message || result.stderr || result.stdout));
}
function parseCliArgs(argv) {
  const options = { mode: null, platform: 'win32', arch: 'x64' };
  for (const arg of argv) {
    const flag = /^--(download|stage|verify)$/.exec(arg);
    if (flag) {
      assert(!options.mode, 'Choose exactly one of --download, --stage or --verify');
      options.mode = flag[1];
      continue;
    }
    const match = /^--(out|archive|archive-dir|dir|platform|arch)=(.+)$/.exec(arg);
    assert(match, 'Unsupported argument: ' + arg);
    options[match[1].replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = match[2];
  }
  assert(options.mode, 'Usage: shortform-ffmpeg-runtime.cjs --download --out=<dir> | --stage --archive=<zip> --out=<dir> | --verify --dir=<dir>');
  return options;
}
function summary(mode, bundle) {
  return { ok: true, mode, dir: bundle.dir, platform: bundle.platform, arch: bundle.arch, version: bundle.manifest.version ?? null, trust: bundle.trust, ffmpegSha256: bundle.ffmpegSha256, ffprobeSha256: bundle.ffprobeSha256, licenses: bundle.licenses, licenseFiles: bundle.licenseFiles };
}
function sameInode(a, b) {
  return !!a && !!b && a.dev === b.dev && a.ino === b.ino && a.ino !== 0n;
}
// GA5 · R3 GA4: 기존 목적지를 덮어쓰지 않고 부분 파일도 노출하지 않는 원자적 하드 링크 확정(linkSync).
// 하드 링크 미지원 파일시스템에서는 부분 파일이 노출되는 copyFileSync로 대체하지 않고 즉시 중단한다.
function commitExclusiveFile(tempPath, targetPath) {
  try {
    fs.linkSync(tempPath, targetPath);
    return true;
  } catch (error) {
    if (error?.code === 'EEXIST') return false;
    if (error?.code === 'EXDEV' || error?.code === 'ENOTSUP' || error?.code === 'ENOSYS') {
      throw Error('Shortform FFmpeg atomic file commit requires hard-link support on the target filesystem');
    }
    throw error;
  }
}
// GA1 · R3 GA1/GA5: Windows(NTFS)에서는 대상 파일을 먼저 연 핸들(fd)로 상위 폴더 · 파일 이름 바꾸기를 커널에서 잠근 뒤
// 조상 링크 · inode를 다시 확인하고 열린 상태로 unlinkSync(FILE_DISPOSITION_DELETE)한다(TOCTOU 0).
// 비-Windows에서는 경로 기반 정리의 상위 교체 경합을 피하려고 열린 핸들 잠금이 없는 삭제는 보수적으로 수행한다.
function safeUnlinkOwnedFile(filePath, expectedStat = null, { base = null } = {}) {
  let fd = null;
  try {
    assertNoLinkedAncestors(path.dirname(filePath), { base });
    const pre = fs.lstatSync(filePath, { bigint: true });
    if (pre.isSymbolicLink() || !pre.isFile()) return;
    if (expectedStat && !sameInode(pre, expectedStat)) return;
    if (process.platform === 'win32') {
      fd = fs.openSync(filePath, 'r');
      assertNoLinkedAncestors(path.dirname(filePath), { base });
      const fst = fs.fstatSync(fd, { bigint: true });
      const cur = fs.lstatSync(filePath, { bigint: true });
      if (cur.isSymbolicLink() || !cur.isFile() || !sameInode(fst, cur) || (expectedStat && !sameInode(fst, expectedStat))) return;
      fs.unlinkSync(filePath);
      return;
    }
    fs.unlinkSync(filePath);
  } catch {} finally {
    if (fd !== null) { try { fs.closeSync(fd); } catch {} }
  }
}
// GA1 · R4 GA1/GA3: 스테이징 임시 폴더 정리에서는 경로 기반 재귀 · 파일 · 폴더 삭제(rmSync · unlinkSync · rmdirSync)를 하지 않는다.
// Node fs에는 삭제 시점까지 객체 동일성을 보장하는 핸들 기반 삭제 연산이 없으므로, 내려받기 · ZIP 검증이 끝난 뒤에만 임시 폴더를 만들고
// 정상 완료 시 원자적 renameSync로 목적지로 옮긴다. 드문 동시 경합이나 빈 기존 폴더 커밋 뒤 남은 .staging 폴더는 지우지 않고 보존한다.
function commitStagedDirectory(tempDir, targetDir, { base = null } = {}) {
  const parent = path.dirname(targetDir);
  assertNoLinkedAncestors(parent, { base });
  assertNoLinkedAncestors(tempDir, { base });
  const existing = lstatOrNull(targetDir);
  if (!existing) {
    try {
      fs.renameSync(tempDir, targetDir);
      return;
    } catch (error) {
      if (error?.code === 'EEXIST' || error?.code === 'ENOTEMPTY' || error?.code === 'EPERM' || error?.code === 'EACCES') {
        throw Error('Shortform FFmpeg stage directory already exists (concurrent run)');
      }
      throw error;
    }
  }
  assert(!existing.isSymbolicLink() && existing.isDirectory(), 'Shortform FFmpeg stage directory must be a real directory (not a link)');
  assert(fs.readdirSync(targetDir).length === 0, 'Shortform FFmpeg stage directory must be empty');
  assertNoLinkedAncestors(targetDir, { base });
  const lockName = '.shortform-ffmpeg-commit.lock';
  const lockPath = path.join(targetDir, lockName);
  let lockFd;
  try {
    lockFd = fs.openSync(lockPath, 'wx');
  } catch (error) {
    if (error?.code === 'EEXIST') throw Error('Shortform FFmpeg stage directory is busy (concurrent commit)');
    throw error;
  }
  fs.closeSync(lockFd);
  const lockStat = fs.lstatSync(lockPath, { bigint: true });
  const placed = [];
  try {
    const namesNow = fs.readdirSync(targetDir);
    assert(namesNow.length === 1 && namesNow[0] === lockName, 'Shortform FFmpeg stage directory must be empty');
    const files = fs.readdirSync(tempDir).sort((a, b) => (a === MANIFEST ? 1 : b === MANIFEST ? -1 : a < b ? -1 : a > b ? 1 : 0));
    for (const name of files) {
      const dst = path.join(targetDir, name);
      assert(commitExclusiveFile(path.join(tempDir, name), dst), 'Shortform FFmpeg stage directory already contains ' + name);
      placed.push({ file: dst, stat: fs.lstatSync(dst, { bigint: true }) });
    }
    safeUnlinkOwnedFile(lockPath, lockStat, { base });
  } catch (error) {
    for (const item of placed) safeUnlinkOwnedFile(item.file, item.stat, { base });
    safeUnlinkOwnedFile(lockPath, lockStat, { base });
    throw error;
  }
}
function assertStageDestinationReady(out, { base = null } = {}) {
  const dir = path.resolve(out);
  const parent = path.dirname(dir);
  assertNoLinkedAncestors(parent, { base });
  const pre = lstatOrNull(dir);
  if (pre) {
    assert(!pre.isSymbolicLink() && pre.isDirectory(), 'Shortform FFmpeg stage directory must be a real directory (not a link)');
    assert(fs.readdirSync(dir).length === 0, 'Shortform FFmpeg stage directory must be empty');
  }
  return { dir, parent };
}
async function stageInto(out, work, { base = null } = {}) {
  const { dir, parent } = assertStageDestinationReady(out, { base });
  fs.mkdirSync(parent, { recursive: true });
  assertNoLinkedAncestors(parent, { base });
  const tempDir = path.join(parent, `.${path.basename(dir)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.staging`);
  fs.mkdirSync(tempDir);
  const afterCommit = await work(tempDir);
  commitStagedDirectory(tempDir, dir, { base });
  return typeof afterCommit === 'function' ? afterCommit(dir) : afterCommit;
}
/**
 * GA5: 서명된 핀의 공식 아카이브를 archiveDir/<pin.file>로 확보한다.
 * - 이미 있으면 링크가 아닌 일반 파일이고 SHA-256이 핀과 같을 때만 그대로 쓴다(내려받지 않는다). 다르면 덮어쓰지 않고 멈춘다.
 * - 없으면 같은 폴더의 배타적 임시 파일(.part)로 받아 일반 파일 · 핀 SHA-256을 확인한 뒤 linkSync(EEXIST)로 원자 확정한다.
 *   그사이 다른 실행이 같은 이름에 다른 파일이나 링크를 두었으면 절대 덮어쓰지 않고 멈춘다. 실패해도 자기 .part만 정리한다.
 */
function checkExistingArchive(archivePath, pin) {
  const st = lstatOrNull(archivePath);
  if (!st) return false;
  assert(!st.isSymbolicLink() && st.isFile(), 'Shortform FFmpeg archive path must be a regular file (not a link)');
  assert(sha256File(archivePath) === pin.sha256, 'Existing shortform FFmpeg archive differs from the signed pin');
  return true;
}
async function obtainPinnedShortformFfmpegArchive({ pin, archiveDir, downloader = defaultShortformFfmpegDownloader, base = null }) {
  assert(plainObject(pin) && typeof pin.file === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*\.zip$/i.test(pin.file) && SHA256_RE.test(pin.sha256 || '') && typeof pin.url === 'string' && pin.url.startsWith('https://') && pin.url.endsWith('/' + pin.file), 'No pinned official shortform FFmpeg archive for this target');
  assert(typeof archiveDir === 'string' && archiveDir, 'Shortform FFmpeg archive directory required');
  const dir = path.resolve(archiveDir);
  assertNoLinkedAncestors(dir, { base });
  fs.mkdirSync(dir, { recursive: true });
  assertNoLinkedAncestors(dir, { base });
  const archivePath = path.join(dir, pin.file);
  if (checkExistingArchive(archivePath, pin)) return { archivePath, downloaded: false };
  const tempArchive = path.join(dir, `.${pin.file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.part`);
  let tempStat = null;
  try {
    await downloader(pin.url, tempArchive);
    assertNoLinkedAncestors(dir, { base });
    assert(lstatOrNull(tempArchive), 'Shortform FFmpeg download produced no archive');
    const st = fs.lstatSync(tempArchive, { bigint: true });
    assert(!st.isSymbolicLink() && st.isFile(), 'Downloaded shortform FFmpeg archive must be a regular file (not a link)');
    tempStat = st;
    assert(sha256File(tempArchive) === pin.sha256, 'Shortform FFmpeg archive digest differs from the signed pin');
    assertNoLinkedAncestors(dir, { base });
    const committed = commitExclusiveFile(tempArchive, archivePath);
    assert(checkExistingArchive(archivePath, pin), 'Shortform FFmpeg archive missing');
    return { archivePath, downloaded: committed };
  } finally {
    safeUnlinkOwnedFile(tempArchive, tempStat, { base });
  }
}
async function runShortformFfmpegCli(argv = process.argv.slice(2), { downloader = defaultShortformFfmpegDownloader, pins, version } = {}) {
  const options = parseCliArgs(argv);
  const target = pinDefaults(pins, version);
  const { platform, arch } = options;
  if (options.mode === 'verify') {
    assert(options.dir, '--dir=<dir> required');
    return summary('verify', resolveShortformFfmpegBundle({ platform, arch, dir: options.dir, required: true, pins: target.pins, version: target.version }));
  }
  assert(options.out, '--out=<dir> required');
  const out = path.resolve(options.out);
  const pin = target.pins[targetKey(platform, arch)];
  const stageAndVerify = (archivePath, targetDir) => {
    stageBundledShortformFfmpeg({ platform, arch, archivePath, destDir: targetDir, pins: target.pins, version: target.version });
    return resolveShortformFfmpegBundle({ platform, arch, dir: targetDir, required: true, pins: target.pins, version: target.version, archivePath });
  };
  if (options.mode === 'stage') {
    assert(options.archive, '--archive=<zip> required');
    const archivePath = path.resolve(options.archive);
    assertStageDestinationReady(out);
    assert(pin, 'No pinned shortform FFmpeg archive for this target');
    // 임시 폴더를 만들기 전에 아카이브 해시 · ZIP 무결성부터 확인해 실패 시 폴더 생성 · 정리 자체를 없앤다
    readPinnedFfmpegArchiveEntries(archivePath, pin);
    const bundle = await stageInto(out, tempDir => {
      stageAndVerify(archivePath, tempDir);
      return finalDir => resolveShortformFfmpegBundle({ platform, arch, dir: finalDir, required: true, pins: target.pins, version: target.version, archivePath });
    });
    return summary('stage', bundle);
  }
  assert(isShortformFfmpegTarget({ platform, arch }) && pin && typeof pin.url === 'string' && pin.url.startsWith('https://') && pin.url.endsWith('/' + pin.file), 'No pinned official shortform FFmpeg download for this target');
  // 내려받기 전 목적지 · 조상 링크를 먼저 검증하고, 실제 임시 스테이징 폴더는 내려받기 · ZIP 검증이 끝난 뒤에만 만든다(R4 GA1 · GA2)
  assertStageDestinationReady(out);
  const ownTemp = !options.archiveDir;
  if (!ownTemp) assertNoLinkedAncestors(path.resolve(options.archiveDir));
  const archiveDir = ownTemp ? fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'shortform-ffmpeg-archive-')) : path.resolve(options.archiveDir);
  // R4 GA2/GA4: --archive-dir 생략 시 만든 임시 아카이브 폴더도 삭제 시점 객체 동일성을 보장할 수 없어 경로 기반 삭제를 하지 않는다
  const { archivePath } = await obtainPinnedShortformFfmpegArchive({ pin, archiveDir, downloader });
  readPinnedFfmpegArchiveEntries(archivePath, pin);
  const bundle = await stageInto(out, tempDir => {
    stageAndVerify(archivePath, tempDir);
    return finalDir => resolveShortformFfmpegBundle({ platform, arch, dir: finalDir, required: true, pins: target.pins, version: target.version, archivePath });
  });
  return summary('download', bundle);
}

if (require.main === module) {
  runShortformFfmpegCli().then(result => console.log(JSON.stringify(result, null, 2))).catch(error => { process.stderr.write(error.message + '\n'); process.exitCode = 1; });
}

module.exports = {
  loadShortformFfmpegPins,
  isShortformFfmpegTarget,
  readPinnedFfmpegArchiveEntries,
  stageBundledShortformFfmpeg,
  resolveShortformFfmpegBundle,
  deliverShortformFfmpeg,
  verifyDeliveredShortformFfmpeg,
  shortformResourcesDir,
  sfNoLinkedComponents,
  defaultShortformFfmpegDownloader,
  obtainPinnedShortformFfmpegArchive,
  assertNoLinkedAncestors,
  normalizeOsRootSymlink,
  commitExclusiveFile,
  stageInto,
  runShortformFfmpegCli,
  sha256File,
};
