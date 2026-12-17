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

// macOS 2단계: win32-x64에 더해 darwin-arm64 · darwin-x64도 공식 LGPL FFmpeg를 동봉한다(그 밖의 대상 · 클라이언트는 동봉하지 않는다)
function isShortformFfmpegTarget({ clientId = 'platform', platform, arch } = {}) {
  return clientId === 'platform' && ((platform === 'win32' && arch === 'x64') || (platform === 'darwin' && (arch === 'arm64' || arch === 'x64')));
}
// macOS 서명(ad-hoc · 개발자 ID)이 동봉한 ffmpeg · ffprobe · shortform-maclock을 다시 서명하면 바이트가 바뀌어 봉인 SHA-256이 깨진다.
// electron-builder mac.signIgnore에 넣어 재서명하지 않게 한다(동봉 바이너리는 각자 ad-hoc 서명된 채로 들어온다)
const SHORTFORM_FFMPEG_MAC_SIGN_IGNORE = '/Contents/Resources/shortform-ffmpeg/(?:ffmpeg|ffprobe|[^/]+\\.dylib)$';
const SHORTFORM_MACLOCK_MAC_SIGN_IGNORE = '/Contents/Resources/shortform-maclock/shortform-maclock$';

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
function readPinnedFfmpegArchiveEntries(archivePath, pin, { platform = 'win32' } = {}) {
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
    // 플랫폼별 실행 파일 이름(win32: ffmpeg.exe · ffprobe.exe, darwin: 확장자 없는 ffmpeg · ffprobe). 기본값 win32로 기존 2인자 호출과 같다
    const [ffmpegName, ffprobeName] = binaryNames(platform);
    const ffmpeg = pick(`${root}/bin/${ffmpegName}`);
    const ffprobe = pick(`${root}/bin/${ffprobeName}`);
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
  assert(isShortformFfmpegTarget({ clientId: 'platform', platform, arch }), 'Shortform FFmpeg bundling supports win32-x64, darwin-arm64 and darwin-x64 only');
  const pin = target.pins[targetKey(platform, arch)];
  assert(pin, 'No pinned shortform FFmpeg archive for this target');
  assert(validLicenses(pin.licenses), 'Shortform FFmpeg pin licenses must be a non-empty LGPL/GPL/OpenH264 list');
  assert(typeof destDir === 'string' && destDir, 'Shortform FFmpeg stage directory required');
  const dir = path.resolve(destDir);
  // GA7 · CA1: 만들거나 쓰기 전에 준비 폴더와 그 조상에 링크 · 정션이 없는지 본다
  assertNoLinkedAncestors(path.dirname(dir), { base });
  const extracted = readPinnedFfmpegArchiveEntries(archivePath, pin, { platform });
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
    // 대상별 판(macOS 8.1.4 등)이 핀에 있으면 그것을, 없으면(win32-x64) 공통 판을 적는다
    version: pin.version || target.version,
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
    // GF6: 대상별 준비 폴더를 공용 build/shortform-ffmpeg보다 먼저 본다(공용 폴더에 다른 대상의 준비본이 남아 있어도 올바른 준비본을 고른다)
    base = [path.join(root, '.stage', 'shortform-ffmpeg', key), path.join(root, 'build', 'shortform-ffmpeg')].map(candidate => path.resolve(candidate)).find(candidate => lstatOrNull(candidate)) || null;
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
  const pin = target.pins[key] || null;
  const expectedVersion = (pin && pin.version) || target.version;
  assert(manifest.version === undefined || manifest.version === expectedVersion, 'Shortform FFmpeg pin.json version differs from the signed pin');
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
    const extracted = readPinnedFfmpegArchiveEntries(archivePath, pin, { platform });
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
  realDirectory(resourcesDir, 'Delivered resources directory must be a real directory (not a link)');
  const target = path.join(resourcesDir, 'shortform-ffmpeg');
  const st = lstatOrNull(target);
  assert(st, 'Delivered shortform FFmpeg directory is missing');
  assert(!st.isSymbolicLink() && st.isDirectory(), 'Delivered shortform FFmpeg directory must be a real directory');
  // GB3: macOS 폴더도 정확히 0755(setuid · setgid · sticky · 그룹/타인 쓰기 없음)
  if (platform === 'darwin' && process.platform !== 'win32') assert((st.mode & 0o7777) === 0o755, 'Delivered shortform FFmpeg directory must be mode 0755');
  const names = fs.readdirSync(target).sort();
  for (const name of names) assert(Object.hasOwn(wants, name) || (!licenseFiles && licenseName(name)), 'Delivered shortform FFmpeg directory contains an unexpected file: ' + name);
  assert(names.some(licenseName), 'Delivered shortform FFmpeg license text is missing');
  // 라이선스 글은 준비본과 같은 정확히 0644
  const macMode = platform === 'darwin' && process.platform !== 'win32';
  for (const name of licenseFiles ? [] : names.filter(licenseName)) {
    const lst = regularFile(path.join(target, name), 'delivered ' + name);
    if (macMode) assert((lst.mode & 0o7777) === 0o644, 'Delivered shortform ' + name + ' must be mode 0644');
  }
  for (const [name, want] of Object.entries(wants)) {
    const st = regularFile(path.join(target, name), 'delivered ' + name);
    // macOS: 동봉 ffmpeg · ffprobe는 실행 권한이 정확히 0o755여야 한다(GB3: setuid 0o4755 · setgid 0o2755 · sticky 0o1755 거절)
    if (macMode) assert((st.mode & 0o7777) === (licenseName(name) ? 0o644 : 0o755), 'Delivered shortform ' + name + ' must be mode ' + (licenseName(name) ? '0644' : '0755'));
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
  // macOS 산출물의 ffmpeg · ffprobe는 0o755여야 한다(signIgnore로 재서명하지 않으므로 바이트 · 권한이 준비본 그대로다)
  const existing = lstatOrNull(target);
  if (existing) {
    assert(!existing.isSymbolicLink() && existing.isDirectory(), 'Delivered shortform FFmpeg directory must be a real directory');
    fs.rmSync(target, { recursive: true, force: true });
  }
  fs.mkdirSync(target, { recursive: true });
  if (platform !== 'win32' && process.platform !== 'win32') fs.chmodSync(target, 0o755);
  sfNoLinkedComponents(appOutDir, target);
  for (const [name, bytes] of payload) {
    const file = path.join(target, name), binary = !licenseName(name);
    fs.writeFileSync(file, bytes, { mode: binary ? 0o755 : 0o644, flag: 'wx' });
    if (platform !== 'win32' && process.platform !== 'win32') fs.chmodSync(file, binary ? 0o755 : 0o644);
  }
  return verifyDeliveredShortformFfmpeg({ resourcesDir, platform, ffmpegSha256: source.ffmpegSha256, ffprobeSha256: source.ffprobeSha256, licenseFiles: source.licenseFiles, libs: source.libs });
}

// ── macOS 내보내기 불변 잠금 도우미(shortform-maclock) 빌드 · 검증 · 전달 ──
// src/native/shortform-maclock.c 한 파일을 clang으로 대상 아키텍처 하나만 빌드하고, 시스템 dylib 밖 의존 0건 ·
// 서명(프리뷰는 ad-hoc, 정식 판은 Developer ID + Hardened Runtime + 보안 타임스탬프) ·
// 실제 UF_IMMUTABLE 차단(EPERM)까지 확인한 바이트만 싣는다. 결과 SHA-256은 runtime.json shortformMaclockSha256으로 봉인한다
const SHORTFORM_MACLOCK_DIR = 'shortform-maclock';
const SHORTFORM_MACLOCK_BIN = 'shortform-maclock';
const MACLOCK_WORK_PREFIX = '.maclock-build-';
const MACLOCK_ARCHS = Object.freeze({ arm64: 'arm64', x64: 'x86_64' });
function defaultMaclockCommand(exe, args, { withStderr = false } = {}) {
  const result = cp.spawnSync(exe, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 16 << 20, timeout: 600000 });
  assert(result.status === 0, 'Command failed: ' + exe + ' ' + (result.error?.message || result.stderr || result.stdout));
  // codesign -dvv는 서명 정보를 stderr로 낸다: 그 호출만 두 출력을 함께 돌려준다
  return withStderr ? (result.stdout || '') + '\n' + (result.stderr || '') : result.stdout || '';
}
// Apple TN3127의 Developer ID 요구사항: Apple 뿌리까지 이어지고, 중간 인증서가 Developer ID CA(6.2.6)이고 서명 인증서가
// Developer ID Application(6.1.13)이어야 한다. 이름만 같은 사내 자가 인증서는 통과하지 못한다
const DEVELOPER_ID_REQUIREMENT = 'anchor apple generic and certificate 1[field.1.2.840.113635.100.6.2.6] exists and certificate leaf[field.1.2.840.113635.100.6.1.13] exists';
// codesign -R의 값이 '='로 시작하면 요구사항 글 그대로, 아니면 파일 경로로 읽는다
const developerIdVerifyArgs = file => ['--verify', '--strict', '--verbose=2', '-R=' + DEVELOPER_ID_REQUIREMENT, file];
const developerIdDisplayArgs = (file, machoArch) => ['-dvv', '--architecture', machoArch, file];
/* codesign -dvv --architecture <machoArch> 출력에서 정식 배포 서명인지 본다. { ok: true } 또는 { ok: false, reason } */
function checkDeveloperIdDisplay(output, machoArch) {
  const text = String(output || '');
  if (/^Signature=adhoc\s*$/m.test(text)) return { ok: false, reason: 'ad-hoc signature' };
  const chain = [...text.matchAll(/^Authority=(.*)$/gm)].map(match => match[1].trim());
  if (!/^Developer ID Application: \S/.test(chain[0] || '')) return { ok: false, reason: 'not signed with a Developer ID Application certificate' };
  if (!chain.includes('Developer ID Certification Authority') || !chain.includes('Apple Root CA')) return { ok: false, reason: 'incomplete Apple Developer ID certificate chain' };
  const directory = /^CodeDirectory\b.*$/m.exec(text)?.[0] || '';
  const flags = /\bflags=0x[0-9a-f]+\(([^)]*)\)/.exec(directory);
  if (!flags || !flags[1].split(',').map(flag => flag.trim()).includes('runtime')) return { ok: false, reason: 'Hardened Runtime flag missing' };
  if (!/^Timestamp=\S/m.test(text)) return { ok: false, reason: 'secure timestamp missing' };
  // 서명이 Mach-O 안에 들어 있어야 한다(xattr에만 있는 서명은 복사하면 사라진다). 대상 아키텍처 단일 슬라이스여야 한다
  const location = /\blocation=(\S+)/.exec(directory);
  if (!new RegExp('^Format=Mach-O thin \\(' + machoArch + '\\)\\s*$', 'm').test(text) || (location && location[1] !== 'embedded')) return { ok: false, reason: 'not an embedded ' + machoArch + ' Mach-O signature' };
  return { ok: true };
}
function loadShortformMaclockModule(file = null) {
  const candidates = file ? [file] : [path.join(__dirname, '..', 'src', 'solio-shortform-maclock.cjs'), path.join(__dirname, '..', 'source', 'src', 'solio-shortform-maclock.cjs')];
  const found = candidates.find(candidate => fs.existsSync(candidate));
  assert(found, 'solio-shortform-maclock.cjs was not found next to the release tools');
  // 상대 경로는 이 모듈 기준이 아니라 지금 작업 폴더 기준으로 풀어 불러온다(D6)
  return require(path.resolve(found));
}
// otool -L 결과에서 시스템 라이브러리(/usr/lib/ · /System/Library/) 밖 의존을 찾는다(첫 줄은 파일 자신의 이름이다).
// - /System/Volumes/Data/... 는 사용자 데이터 볼륨이므로 시스템으로 보지 않고, ..가 섞였거나 정규화하면 달라지는 경로도 외부 의존이다.
// - libs: 함께 싣는(pin.json에 적힌) 동적 라이브러리 이름. @loader_path/<이름> · @rpath/<이름>만 허용한다.
// - 실행 파일 · dylib은 적어도 libSystem을 링크하므로, 의존을 하나도 읽지 못했으면 정상으로 보지 않고 멈춘다
function foreignDylibs(otoolOutput, { libs = [], rpaths } = {}) {
  const deps = String(otoolOutput || '').split(/\r?\n/).slice(1).map(line => line.trim().split(/\s+\(/)[0].trim()).filter(Boolean);
  assert(deps.length > 0, 'otool -L reported no linked libraries');
  const bundled = new Set(libs);
  const rpathOk = rpaths === undefined || (Array.isArray(rpaths) && rpaths.length > 0 && rpaths.every(r => /^@loader_path\/?$/.test(r)));
  return deps.filter(dep => {
    const own = /^@(?:loader_path|rpath)\/([^/]+)$/.exec(dep);
    if (own) return !bundled.has(own[1]) || (dep.startsWith('@rpath/') && !rpathOk);
    if (dep.split('/').includes('..') || path.posix.normalize(dep) !== dep) return true;
    return !dep.startsWith('/usr/lib/') && !dep.startsWith('/System/Library/');
  });
}
function parseMacRpaths(otoolLoadOutput) {
  return [...String(otoolLoadOutput || '').matchAll(/cmd LC_RPATH\s+cmdsize \d+\s+path (.+?) \(offset \d+\)/g)].map(m => m[1]);
}
function verifyMacBinaryDependencies(file, { libs = [], run = defaultMaclockCommand } = {}) {
  return foreignDylibs(run('otool', ['-L', file]), { libs, rpaths: parseMacRpaths(run('otool', ['-l', file])) });
}
/* 쓰기로 열어 본다(불변 플래그가 걸렸으면 EPERM). 모의 실증은 openForWriteImpl로 바꿔 끼운다 */
const defaultOpenForWrite = file => fs.closeSync(fs.openSync(file, 'r+'));
/**
 * 실제 볼륨에서 잠금이 걸리는지 실증한다: 만들고 → 쓰고 → 다른 열기(r+)가 EPERM으로 막히는지 → 같은 핸들 해시 →
 * 닫으면 다시 열리는지 → 잠근 파일을 밖에서 풀었다 다시 걸면(chflags nouchg → uchg, ctime이 바뀐다) verifyLocked · close가
 * LOCK_BROKEN이고 close가 사용자의 새 잠금을 벗기지 않는지 → 도우미가 잠근 채 죽으면(SIGKILL) 남은 불변 플래그를
 * (dev, ino, 잠근 직후 ctime)이 모두 같을 때만 푸는지(하나라도 다르거나 ctime이 없으면 그대로) →
 * 조상 폴더가 심볼릭 링크면 openParent가 ELOOP인지.
 * chflags는 commandImpl('/usr/bin/chflags', ...)로만 부른다(실제 macOS는 기본값, 모의 실증은 주입).
 */
async function smokeTestShortformMaclock(binaryPath, { sha256 = null, maclockModule = null, commandImpl = defaultMaclockCommand, openForWriteImpl = defaultOpenForWrite } = {}) {
  const { createMacLock } = loadShortformMaclockModule(maclockModule);
  const expectedSha256 = sha256 || sha256File(binaryPath);
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'shortform-maclock-smoke-'));
  // 띄운 워커를 모아 크래시(SIGKILL)를 실제로 흉내 낸다
  const workers = [];
  const lock = createMacLock({ platform: 'darwin', binaryPath, expectedSha256, hooks: { afterSpawn: child => workers.push(child) } });
  const file = path.join(tmp, 'smoke.bin');
  const blockedForWrite = (target = file) => {
    try { openForWriteImpl(target); return false; } catch (error) { assert(error?.code === 'EPERM', 'Shortform maclock smoke test: unexpected error ' + error?.code); return true; }
  };
  // GB5: 원본 파일의 (dev, ino, size)와 SHA-256을 기억해 두고, 식별값이 맞을 때 푼 뒤 같은 파일 · 같은 내용인지 끝까지 대조한다
  const identityOf = (target = file) => { const st = fs.lstatSync(target, { bigint: true }); return { dev: st.dev, ino: st.ino, size: st.size }; };
  const killWorker = child => new Promise(resolve => {
    if (child.exitCode !== null || child.signalCode !== null) { resolve(); return; }
    child.once('exit', () => resolve());
    child.kill('SIGKILL');
  });
  try {
    const parent = await lock.openParent(tmp);
    assert(parent.ok && parent.reparse === false, 'Shortform maclock smoke test: openParent failed ' + (parent.code || 'reparse'));
    const created = await lock.createRelative(parent.handle, 'smoke.bin');
    assert(created.ok, 'Shortform maclock smoke test: create failed ' + created.code);
    const again = await lock.createRelative(parent.handle, 'smoke.bin');
    assert(!again.ok && again.code === 'EEXIST', 'Shortform maclock smoke test: create must not overwrite');
    const st = await lock.fstat(created.handle);
    assert(st.ok, 'Shortform maclock smoke test: fstat failed');
    const bytes = crypto.randomBytes(200000);
    const written = await lock.writeBytesAndSync(created.handle, bytes);
    assert(written.ok, 'Shortform maclock smoke test: write/lock failed ' + written.code);
    assert(blockedForWrite(), 'Shortform maclock smoke test: UF_IMMUTABLE did not block another writer');
    const read = await lock.readSha256AndSize(created.handle);
    assert(read.ok && read.sha256 === sha256Buffer(bytes) && read.size === bytes.length, 'Shortform maclock smoke test: digest differs');
    // GF7: 닫기 답 자체가 성공이어야 한다(플래그는 풀렸는데 핸들 정리가 실패한 답을 놓치지 않는다)
    const closed = await lock.close(created.handle);
    assert(closed && closed.ok === true, 'Shortform maclock smoke test: close must succeed, got ' + JSON.stringify(closed));
    assert(!blockedForWrite(), 'Shortform maclock smoke test: close did not clear UF_IMMUTABLE');
    assert(sha256File(file) === sha256Buffer(bytes) && identityOf().size === BigInt(bytes.length), 'Shortform maclock smoke test: closed file differs from the written bytes');
    // 외부 해제 · 재잠금: 잠근 파일을 밖에서 풀었다(nouchg) 다시 걸면(uchg) 플래그는 같아도 ctime이 바뀌므로 LOCK_BROKEN이어야 한다.
    // 그 핸들을 닫아도(close가 LOCK_BROKEN) 사용자가 다시 건 잠금은 그대로 남아야 한다(GD4)
    const relockFile = path.join(tmp, 'relock.bin');
    const relock = await lock.createRelative(parent.handle, 'relock.bin');
    assert(relock.ok, 'Shortform maclock smoke test: relock create failed ' + relock.code);
    const relockWritten = await lock.writeBytesAndSync(relock.handle, crypto.randomBytes(4096));
    assert(relockWritten.ok, 'Shortform maclock smoke test: relock write/lock failed ' + relockWritten.code);
    const intact = await lock.verifyLocked(relock.handle);
    assert(intact.ok === true, 'Shortform maclock smoke test: fresh lock must verify ' + intact.code);
    let relockClosed = false, relockCleared = false;
    try {
      commandImpl('/usr/bin/chflags', ['nouchg', relockFile]);
      commandImpl('/usr/bin/chflags', ['uchg', relockFile]);
      assert(blockedForWrite(relockFile), 'Shortform maclock smoke test: chflags uchg did not re-lock');
      const broken = await lock.verifyLocked(relock.handle);
      assert(broken.ok === false && broken.code === 'LOCK_BROKEN', 'Shortform maclock smoke test: external unlock/relock must be LOCK_BROKEN, got ' + JSON.stringify(broken));
      const closedBroken = await lock.close(relock.handle);
      relockClosed = true;
      assert(closedBroken.ok === false && closedBroken.code === 'LOCK_BROKEN', 'Shortform maclock smoke test: close on a broken lock must be LOCK_BROKEN, got ' + JSON.stringify(closedBroken));
      assert(blockedForWrite(relockFile), 'Shortform maclock smoke test: close on LOCK_BROKEN must preserve user relock');
      commandImpl('/usr/bin/chflags', ['nouchg', relockFile]);
      relockCleared = true;
    } finally {
      if (!relockClosed) await lock.close(relock.handle);
      if (!relockCleared) { try { commandImpl('/usr/bin/chflags', ['nouchg', relockFile]); } catch { /* 이미 풀림 */ } }
    }
    assert(!blockedForWrite(relockFile), 'Shortform maclock smoke test: relock file must be unlocked after cleanup');
    // 크래시 복구: 도우미가 잠근 채 죽으면(SIGKILL) 불변 플래그가 남는다. 해제는 저널에 적는 그대로
    // (dev, ino)와 writeBytesAndSync가 돌려준 잠근 직후 ctime이 모두 같을 때만 된다
    const crashFile = path.join(tmp, 'crash.bin');
    const crash = await lock.createRelative(parent.handle, 'crash.bin');
    assert(crash.ok, 'Shortform maclock smoke test: crash create failed ' + crash.code);
    const cst = await lock.fstat(crash.handle);
    assert(cst.ok, 'Shortform maclock smoke test: crash fstat failed');
    const crashWritten = await lock.writeBytesAndSync(crash.handle, crypto.randomBytes(65536));
    assert(crashWritten.ok && typeof crashWritten.ctimeSec === 'string' && typeof crashWritten.ctimeNsec === 'string', 'Shortform maclock smoke test: write must return the locked ctime ' + JSON.stringify(crashWritten));
    const id = { dev: cst.dev, ino: cst.ino, ctimeSec: crashWritten.ctimeSec, ctimeNsec: crashWritten.ctimeNsec };
    const worker = workers[workers.length - 1];
    assert(worker, 'Shortform maclock smoke test: helper process is not tracked');
    await killWorker(worker);
    assert(blockedForWrite(crashFile), 'Shortform maclock smoke test: a crashed helper must leave UF_IMMUTABLE');
    const orig = identityOf(crashFile);
    const origSha256 = sha256File(crashFile);
    // dev만 · ino만 · ctime 초만 · 나노초만 다른 식별값과 ctime 없는 식별값으로는 풀지 않아야 한다
    const devMismatch = await lock.clearImmutableByIdentity(crashFile, { ...id, dev: String(BigInt(cst.dev) + 1n) });
    assert(devMismatch.ok && devMismatch.cleared === false && devMismatch.reason === 'IDENTITY_MISMATCH' && blockedForWrite(crashFile), 'Shortform maclock smoke test: dev mismatch must not clear');
    const inoMismatch = await lock.clearImmutableByIdentity(crashFile, { ...id, ino: String(BigInt(cst.ino) + 1n) });
    assert(inoMismatch.ok && inoMismatch.cleared === false && inoMismatch.reason === 'IDENTITY_MISMATCH' && blockedForWrite(crashFile), 'Shortform maclock smoke test: ino mismatch must not clear');
    const ctimeMismatch = await lock.clearImmutableByIdentity(crashFile, { ...id, ctimeNsec: String((BigInt(id.ctimeNsec) + 1n) % 1000000000n) });
    assert(ctimeMismatch.ok && ctimeMismatch.cleared === false && ctimeMismatch.reason === 'IDENTITY_MISMATCH' && blockedForWrite(crashFile), 'Shortform maclock smoke test: ctime mismatch must not clear');
    const ctimeSecMismatch = await lock.clearImmutableByIdentity(crashFile, { ...id, ctimeSec: String(BigInt(id.ctimeSec) + 1n) });
    assert(ctimeSecMismatch.ok && ctimeSecMismatch.cleared === false && ctimeSecMismatch.reason === 'IDENTITY_MISMATCH' && blockedForWrite(crashFile), 'Shortform maclock smoke test: ctimeSec mismatch must not clear');
    const noCtime = await lock.clearImmutableByIdentity(crashFile, { dev: cst.dev, ino: cst.ino });
    assert(noCtime.ok === false && noCtime.code === 'EINVAL' && blockedForWrite(crashFile), 'Shortform maclock smoke test: identity without ctime must be refused');
    const cleared = await lock.clearImmutableByIdentity(crashFile, id);
    assert(cleared.ok && cleared.cleared === true && !blockedForWrite(crashFile), 'Shortform maclock smoke test: identity match must clear');
    const stale = await lock.close(crash.handle);
    assert(stale.ok === false && stale.code === 'LOCK_STATE_UNKNOWN', 'Shortform maclock smoke test: a crashed handle must close as LOCK_STATE_UNKNOWN, got ' + JSON.stringify(stale));
    assert(fs.existsSync(crashFile), 'Shortform maclock smoke test: file must not be removed');
    const after = identityOf(crashFile);
    assert(after.dev === orig.dev && after.ino === orig.ino && after.size === orig.size, 'Shortform maclock smoke test: clearing must keep the same file');
    assert(sha256File(crashFile) === origSha256, 'Shortform maclock smoke test: clearing must not change the file contents');
    // 조상 심볼릭 링크: linkDir -> realDir이면 linkDir/sub를 부모로 열 수 없다(ELOOP)
    const realDir = path.join(tmp, 'realDir'), linkDir = path.join(tmp, 'linkDir');
    fs.mkdirSync(path.join(realDir, 'sub'), { recursive: true });
    fs.symlinkSync(realDir, linkDir, process.platform === 'win32' ? 'junction' : 'dir');
    const looped = await lock.openParent(path.join(linkDir, 'sub'));
    assert(looped.ok === false && looped.code === 'ELOOP', 'Shortform maclock smoke test: ancestor symlink must be ELOOP, got ' + JSON.stringify(looped));
    await lock.close(parent.handle);
    return { ok: true };
  } finally {
    await lock.dispose();
    try { commandImpl('/usr/bin/chflags', ['-R', 'nouchg', tmp]); } catch { /* 이미 풀림 */ }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
/* B1: 빌드 호스트가 그 아키텍처의 도우미를 직접 실행할 수 있는지(arm64 호스트는 Rosetta로 x64도 실행한다) */
function canExecuteMaclockArch(hostArch, arch) {
  return hostArch === arch || (hostArch === 'arm64' && arch === 'x64');
}
/**
 * shortform-maclock을 빌드 · 서명 · 실증한다.
 * - releaseMode: false(프리뷰)면 ad-hoc(-) 서명, true(정식 판)면 signIdentity(Developer ID Application)로 Hardened Runtime + 보안 타임스탬프
 *   서명하고 Apple Developer ID 요구사항까지 검증한 바이트만 봉인한다(signIgnore로 나중에 다시 서명하지 않으므로 여기서 끝나야 공증된다).
 * - 컴파일 · 검사 · 서명은 outDir 안의 이 실행만의 임시 폴더에서 끝내고, 완성본만 하드 링크로 배타 게시한다(같은 폴더를 쓰는 동시 빌드는 한쪽만 성공).
 * - base: 신뢰 기준 폴더(빌드가 배타적으로 만든 out 등). 주면 그 아래 성분만 링크 검사한다
 */
async function compileShortformMaclock({ sourceFile, outDir, arch, releaseMode = false, signIdentity = '-', base = null, commandImpl = defaultMaclockCommand, smokeImpl = smokeTestShortformMaclock, maclockModule = null, hostArch = process.arch } = {}) {
  const archName = MACLOCK_ARCHS[arch];
  assert(archName, 'Shortform maclock supports darwin arm64 and x64 only');
  const identity = typeof signIdentity === 'string' ? signIdentity.trim() : '';
  if (releaseMode === true) assert(identity && identity !== '-', 'Release shortform-maclock must be signed with a Developer ID Application identity (signIdentity)');
  assert(typeof sourceFile === 'string' && path.isAbsolute(sourceFile), 'Shortform maclock source file required');
  regularFile(sourceFile, 'maclock source');
  assert(typeof outDir === 'string' && outDir, 'Shortform maclock output directory required');
  const dir = path.resolve(outDir);
  // GF3: 만들거나 권한을 바꾸기 전에 조상 링크 · 정션부터 본다(링크를 타고 빌드 트리 밖 폴더의 권한을 바꾸지 않는다)
  assertNoLinkedAncestors(dir, { base });
  const existing = lstatOrNull(dir);
  if (existing) {
    assert(!existing.isSymbolicLink() && existing.isDirectory() && fs.readdirSync(dir).length === 0, 'Shortform maclock output directory must be a new or empty real directory');
  }
  // D3 · F2: umask 0002(0775)로 만든 폴더면 도우미가 조상 권한 검사에서 거절된다. 새로 만드는 중간 폴더까지 모두 0755로 맞춘다(있던 조상은 건드리지 않는다)
  const missing = [];
  for (let cur = dir; !lstatOrNull(cur) && path.dirname(cur) !== cur; cur = path.dirname(cur)) missing.unshift(cur);
  for (const made of missing) {
    try { fs.mkdirSync(made); } catch (error) { if (error?.code !== 'EEXIST') throw error; continue; }
    if (process.platform !== 'win32') fs.chmodSync(made, 0o755);
  }
  assertNoLinkedAncestors(dir, { base });
  realDirectory(dir, 'Shortform maclock output directory must be a new or empty real directory');
  if (existing && process.platform !== 'win32') fs.chmodSync(dir, existing.mode & 0o755);
  const binaryPath = path.join(dir, SHORTFORM_MACLOCK_BIN);
  // GF4: 이 실행만의 임시 폴더에서 컴파일 · 검사 · 서명을 끝낸다(동시에 도는 다른 아키텍처 빌드의 바이트가 끼어들지 못한다)
  const work = fs.mkdtempSync(path.join(dir, MACLOCK_WORK_PREFIX));
  try {
    const built = path.join(work, SHORTFORM_MACLOCK_BIN);
    commandImpl('clang', ['-O2', '-Wall', '-Wextra', '-Werror', '-mmacosx-version-min=12.0', '-arch', archName, '-o', built, sourceFile]);
    regularFile(built, 'maclock binary');
    if (process.platform !== 'win32') fs.chmodSync(built, 0o755);
    assert(String(commandImpl('lipo', ['-archs', built])).trim() === archName, 'Shortform maclock CPU architecture differs from the build target');
    const foreign = verifyMacBinaryDependencies(built, { run: commandImpl });
    assert(foreign.length === 0, 'Shortform maclock must link only system libraries: ' + foreign.join(', '));
    if (releaseMode === true) {
      commandImpl('codesign', ['--force', '--sign', identity, '--options', 'runtime', '--timestamp', built]);
      commandImpl('codesign', developerIdVerifyArgs(built));
      const signed = checkDeveloperIdDisplay(commandImpl('codesign', developerIdDisplayArgs(built, archName), { withStderr: true }), archName);
      assert(signed.ok, 'Release shortform-maclock must be Developer ID + Hardened Runtime signed (' + signed.reason + ')');
    } else {
      commandImpl('codesign', ['--force', '--sign', '-', built]);
      commandImpl('codesign', ['--verify', '--strict', '--verbose=2', built]);
    }
    // 완성본만 배타적으로 게시한다. 이미 있으면(동시 빌드가 먼저 게시) 덮어쓰지 않고 멈춘다
    assert(commitExclusiveFile(built, binaryPath), 'Shortform maclock was already published to this directory (concurrent build)');
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  regularFile(binaryPath, 'maclock binary');
  // 게시가 끝난 최종 자리의 바이트 해시로 실증하고, 그 사이 바이트가 바뀌지 않았는지 다시 본다
  const sha256 = sha256File(binaryPath);
  // B1: 실제 실증(기본 smokeTestShortformMaclock)은 빌드한 도우미를 이 호스트에서 실행한다. 실행할 수 없는 교차 빌드면 돌리지 않고 멈춘다
  if (smokeImpl === smokeTestShortformMaclock) {
    assert(canExecuteMaclockArch(hostArch, arch), 'Cannot execute darwin-' + arch + ' shortform-maclock smoke test on ' + hostArch + ' host; build on a native ' + arch + ' macOS host');
  }
  await smokeImpl(binaryPath, { sha256, maclockModule, commandImpl });
  regularFile(binaryPath, 'maclock binary');
  assert(sha256File(binaryPath) === sha256, 'Shortform maclock binary changed during the smoke test');
  // 같은 폴더에서 겨루다 진 동시 빌드의 임시 폴더는 그 빌드가 스스로 치운다(도우미는 파일 하나만 골라 싣는다)
  assert(fs.readdirSync(dir).filter(name => !name.startsWith(MACLOCK_WORK_PREFIX)).length === 1, 'Shortform maclock output directory must contain only the helper');
  return { dir, binaryPath, sha256 };
}
function verifyDeliveredShortformMaclock({ resourcesDir, platform, sha256 } = {}) {
  assert(platform === 'darwin', 'Shortform maclock is delivered on macOS only');
  assert(SHA256_RE.test(sha256 || ''), 'Delivered shortform maclock has no sealed digest');
  // GF5: Contents/Resources 자체가 외부 폴더를 가리키는 링크면 그 너머의 파일을 배달본으로 보지 않는다
  realDirectory(resourcesDir, 'Delivered resources directory must be a real directory (not a link)');
  const target = path.join(resourcesDir, SHORTFORM_MACLOCK_DIR);
  const st = lstatOrNull(target);
  assert(st, 'Delivered shortform maclock directory is missing');
  assert(!st.isSymbolicLink() && st.isDirectory(), 'Delivered shortform maclock directory must be a real directory');
  const names = fs.readdirSync(target).sort();
  assert(names.length === 1 && names[0] === SHORTFORM_MACLOCK_BIN, 'Delivered shortform maclock directory must contain only the helper');
  const file = path.join(target, SHORTFORM_MACLOCK_BIN);
  const fst = regularFile(file, 'delivered maclock helper');
  // GB3: 정확히 0o755(setuid · setgid · sticky · 그룹/타인 쓰기 거절). 폴더도 같다
  if (process.platform !== 'win32') {
    assert((st.mode & 0o7777) === 0o755, 'Delivered shortform maclock directory must be mode 0755');
    assert((fst.mode & 0o7777) === 0o755, 'Delivered shortform maclock must be mode 0755');
  }
  assert(sha256File(file) === sha256, 'Delivered shortform maclock does not match runtime.json');
  return { resourcesDir, target, binaryPath: file, sha256 };
}
function deliverShortformMaclock({ appOutDir, platform, productFilename = null, source } = {}) {
  assert(platform === 'darwin', 'Shortform maclock is delivered on macOS only');
  assert(source && typeof source.binaryPath === 'string' && SHA256_RE.test(source.sha256 || ''), 'Verified shortform maclock source missing');
  regularFile(source.binaryPath, 'maclock binary');
  const bytes = fs.readFileSync(source.binaryPath);
  assert(sha256Buffer(bytes) === source.sha256, 'Shortform maclock changed after it was built');
  const resourcesDir = shortformResourcesDir(appOutDir, platform, productFilename);
  const target = path.join(resourcesDir, SHORTFORM_MACLOCK_DIR);
  sfNoLinkedComponents(appOutDir, target);
  const existing = lstatOrNull(target);
  if (existing) {
    assert(!existing.isSymbolicLink() && existing.isDirectory(), 'Delivered shortform maclock directory must be a real directory');
    fs.rmSync(target, { recursive: true, force: true });
  }
  fs.mkdirSync(target, { recursive: true });
  if (process.platform !== 'win32') fs.chmodSync(target, 0o755);
  sfNoLinkedComponents(appOutDir, target);
  const file = path.join(target, SHORTFORM_MACLOCK_BIN);
  fs.writeFileSync(file, bytes, { mode: 0o755, flag: 'wx' });
  if (process.platform !== 'win32') fs.chmodSync(file, 0o755);
  return verifyDeliveredShortformMaclock({ resourcesDir, platform, sha256: source.sha256 });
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
    readPinnedFfmpegArchiveEntries(archivePath, pin, { platform });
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
  readPinnedFfmpegArchiveEntries(archivePath, pin, { platform });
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
  SHORTFORM_FFMPEG_MAC_SIGN_IGNORE,
  SHORTFORM_MACLOCK_MAC_SIGN_IGNORE,
  loadShortformFfmpegPins,
  isShortformFfmpegTarget,
  compileShortformMaclock,
  canExecuteMaclockArch,
  loadShortformMaclockModule,
  smokeTestShortformMaclock,
  deliverShortformMaclock,
  verifyDeliveredShortformMaclock,
  foreignDylibs,
  parseMacRpaths,
  verifyMacBinaryDependencies,
  DEVELOPER_ID_REQUIREMENT,
  developerIdVerifyArgs,
  developerIdDisplayArgs,
  checkDeveloperIdDisplay,
  shortformResourcesDir,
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
