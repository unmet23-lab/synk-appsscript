'use strict';
// 솔리오 설치판에 동봉할 독립 Node.js 런타임 준비(설계서 4절 · CA15 · CA20 · GA17).
// - 공식 아카이브(zip · tar.gz)의 SHA-256을 서명된 핀(src/motif-node-pins.cjs)과 먼저 대조한다.
// - 아카이브에서 단일 node(.exe) 바이너리와 LICENSE 두 파일만 꺼내 destDir에 둔다(다른 파일 · 링크 · 경로 탈출은 거절).
// - motif-node.json에 판 · 아카이브 해시 · 바이너리 해시를 적고, 포장 도구는 바이너리 해시를 runtime.json(motifNodeSha256)에 싣는다.
// 실행 파일은 Git에 넣지 않는다. 내려받기는 이 도구가 하지 않는다(--archive로 받은 파일만 쓴다).

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
// GE3: 개발 저장소(desktop/tools → ../src)와 통합 릴리스 동결 배치(unified/tools → ../source/src) 모두에서 핀을 찾는다
function loadMotifNodePins() {
  const candidates = [path.join(__dirname, '..', 'src', 'motif-node-pins.cjs'), path.join(__dirname, '..', 'source', 'src', 'motif-node-pins.cjs')];
  const found = candidates.find(file => fs.existsSync(file));
  if (!found) throw Error('motif-node-pins.cjs was not found next to the release tools');
  return require(found);
}
const { MOTIF_NODE_VERSION, MOTIF_NODE_ARCHIVE_PINS, nodeBinaryName, sha256File } = loadMotifNodePins();

// 포장 때 app.asar.unpacked로 꺼낼 모티프 파일(package.cjs · build-platform-release.cjs 공용).
// GE4: 해시 검증기 motif-node-pins.cjs는 꺼내지 않는다(서명된 app.asar 안에 봉인된 채로 둔다)
const MOTIF_ASAR_UNPACK = Object.freeze(['src/solio-motif-mcp-server.cjs', 'src/solio-motif-lock.cjs', 'src/solio-motif-crypto.cjs', 'src/motif-core/**']);

// Windows x64 플랫폼 전용 PC 점검 Rust N-API 애드온 패키징 규칙:
// - pc-audit-win-x64.sha256은 서명된 app.asar 안에 봉인 유지(GE4: asarUnpack 제외)
// - pc-audit-win-x64.node는 win32+x64 platform 빌드에서만 asarUnpack에 넣고,
//   macOS 및 non-win32-x64 타깃 스테이징에서는 제외해 공증·서명 방해와 용량 낭비를 막는다.
const PC_AUDIT_NATIVE_MODULE = 'src/native/pc-audit-win-x64.node';
const PC_AUDIT_NATIVE_SHA = 'src/native/pc-audit-win-x64.sha256';
const PC_AUDIT_NATIVE_LOADER = 'src/pc-audit-native.cjs';

function isPcAuditNativeTarget({ clientId = 'platform', platform, arch } = {}) {
  return clientId === 'platform' && platform === 'win32' && arch === 'x64';
}

function lstatOrNull(file, fsImpl = fs) {
  try {
    return fsImpl.lstatSync(file);
  } catch (err) {
    if (err?.code === 'ENOENT') return null;
    throw err;
  }
}

function verifyPcAuditNative(rootDir, { required = false, fsImpl = fs } = {}) {
  const root = path.resolve(rootDir);
  const loaderStat = lstatOrNull(path.join(root, PC_AUDIT_NATIVE_LOADER), fsImpl);
  const modPath = path.join(root, PC_AUDIT_NATIVE_MODULE);
  const shaPath = path.join(root, PC_AUDIT_NATIVE_SHA);
  const modStat = lstatOrNull(modPath, fsImpl);
  const shaStat = lstatOrNull(shaPath, fsImpl);
  if (!required && !loaderStat && !modStat && !shaStat) {
    return { verified: false, sha256: null };
  }
  assert(shaStat && shaStat.isFile() && !shaStat.isSymbolicLink(), 'pc-audit native SHA-256 pin is missing or not a regular file');
  assert(modStat && modStat.isFile() && !modStat.isSymbolicLink(), 'pc-audit native module is missing or not a regular file');
  const expected = fsImpl.readFileSync(shaPath, 'utf8').trim();
  assert(SHA256_RE.test(expected), 'pc-audit native SHA-256 pin is invalid');
  const actual = sha256Buffer(fsImpl.readFileSync(modPath));
  assert(actual === expected, 'pc-audit native module SHA-256 mismatch');
  return { verified: true, sha256: expected };
}

function pruneNonTargetPcAuditNative(stageDir, { clientId = 'platform', platform, arch, fsImpl = fs } = {}) {
  if (isPcAuditNativeTarget({ clientId, platform, arch })) return false;
  const stageRoot = path.resolve(stageDir);
  const rootStat = lstatOrNull(stageRoot, fsImpl);
  if (!rootStat) return false;
  assert(!rootStat.isSymbolicLink() && rootStat.isDirectory(), `Stage directory must be a real directory (not a link or junction): ${stageRoot}`);
  const parts = PC_AUDIT_NATIVE_MODULE.split('/');
  let cur = stageRoot;
  for (let i = 0; i < parts.length - 1; i++) {
    cur = path.join(cur, parts[i]);
    const st = lstatOrNull(cur, fsImpl);
    if (!st) return false;
    assert(!st.isSymbolicLink() && st.isDirectory(), `Stage path component must be a real directory (not a link or junction): ${cur}`);
  }
  const stagedMod = path.join(cur, parts[parts.length - 1]);
  if (lstatOrNull(stagedMod, fsImpl)) {
    fsImpl.rmSync(stagedMod, { force: true });
    return true;
  }
  return false;
}

function verifyDeliveredPcAuditNative({ resourcesDir, platform, arch, expectedSha256, asar = null, fsImpl = fs } = {}) {
  const resDir = path.resolve(resourcesDir);
  const unpackedDir = path.join(resDir, 'app.asar.unpacked');
  const unpackedMod = path.join(unpackedDir, PC_AUDIT_NATIVE_MODULE);
  const unpackedSha = path.join(unpackedDir, PC_AUDIT_NATIVE_SHA);
  assert(!lstatOrNull(unpackedSha, fsImpl), 'pc-audit native SHA-256 pin must remain sealed inside app.asar');
  if (!isPcAuditNativeTarget({ clientId: 'platform', platform, arch })) {
    assert(!lstatOrNull(unpackedMod, fsImpl), 'Non-Windows-x64 build must not ship unpacked pc-audit-win-x64.node');
    return { verified: false, sha256: null };
  }
  if (expectedSha256 === null) {
    assert(!lstatOrNull(unpackedMod, fsImpl), 'Unverified pc-audit-win-x64.node must not be unpacked without an expected SHA-256 pin');
    return { verified: false, sha256: null };
  }
  assert(typeof expectedSha256 === 'string' && SHA256_RE.test(expectedSha256), 'Delivered pc-audit native module has invalid expected SHA-256');
  const unpackedRootStat = lstatOrNull(unpackedDir, fsImpl);
  assert(unpackedRootStat && unpackedRootStat.isDirectory() && !unpackedRootStat.isSymbolicLink(), 'Delivered app.asar.unpacked directory is missing or not a real directory');
  const unpackedParts = PC_AUDIT_NATIVE_MODULE.split('/');
  let cur = unpackedDir;
  for (let i = 0; i < unpackedParts.length - 1; i++) {
    cur = path.join(cur, unpackedParts[i]);
    const dirSt = lstatOrNull(cur, fsImpl);
    assert(dirSt && dirSt.isDirectory() && !dirSt.isSymbolicLink(), `Delivered unpacked directory must be a real directory: ${cur}`);
  }
  const st = lstatOrNull(unpackedMod, fsImpl);
  assert(st && st.isFile() && !st.isSymbolicLink(), 'Delivered unpacked pc-audit-win-x64.node is missing or not a regular file');
  const actual = sha256Buffer(fsImpl.readFileSync(unpackedMod));
  assert(actual === expectedSha256, 'Delivered unpacked pc-audit-win-x64.node SHA-256 mismatch');
  const asarPath = path.join(resDir, 'app.asar');
  if (typeof fsImpl.existsSync === 'function' && fsImpl.existsSync(asarPath)) {
    let asarMod = asar;
    if (!asarMod) {
      try { asarMod = require('@electron/asar'); } catch { asarMod = null; }
    }
    if (asarMod) {
      const asarStat = lstatOrNull(asarPath, fsImpl);
      assert(asarStat && asarStat.isFile() && !asarStat.isSymbolicLink(), 'Packaged app.asar must be a regular file');
      if (typeof asarMod.uncache === 'function') asarMod.uncache(asarPath);
      let rawSealed;
      try { rawSealed = asarMod.extractFile(asarPath, path.normalize(PC_AUDIT_NATIVE_SHA)); } catch {
        throw Error('Sealed pc-audit native SHA-256 pin is missing from app.asar');
      }
      const sealedPin = Buffer.from(rawSealed).toString('utf8').trim();
      assert(SHA256_RE.test(sealedPin), 'Sealed pc-audit native SHA-256 pin in app.asar is invalid');
      assert(sealedPin === expectedSha256 && sealedPin === actual, 'Sealed app.asar pc-audit SHA-256 pin differs from unpacked module');
    }
  }
  return { verified: true, sha256: actual };
}

const MANIFEST = 'motif-node.json';
const assert = (value, message) => { if (!value) throw Error(message); };
const SHA256_RE = /^[a-f0-9]{64}$/;

function targetKey(platform, arch) {
  return `${platform}-${arch}`;
}

// ── 최소 zip 읽기(중앙 디렉터리 기준, stored · deflate만) ──
function readZipEntries(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  assert(eocd >= 0, 'Invalid Node archive (zip directory missing)');
  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let n = 0; n < count; n++) {
    assert(buf.readUInt32LE(offset) === 0x02014b50, 'Invalid Node archive (zip entry)');
    const versionMadeBy = buf.readUInt16LE(offset + 4);
    const flags = buf.readUInt16LE(offset + 8);
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const size = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const externalAttrs = buf.readUInt32LE(offset + 38);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
    // 외부 속성 상위 16비트의 유닉스 모드는 만든 쪽이 유닉스(versionMadeBy 상위 바이트 3)일 때만 뜻이 있다
    const unix = (versionMadeBy >> 8) === 3;
    const unixType = unix ? (externalAttrs >>> 16) & 0o170000 : 0;
    const isLink = unix && unixType === 0o120000;
    const isDir = name.endsWith('/') || (unix ? unixType === 0o040000 : (externalAttrs & 0x10) !== 0);
    entries.push({
      name,
      isLink,
      isFile: !isLink && !isDir && (flags & 1) === 0 && (!unix || unixType === 0 || unixType === 0o100000),
      read() {
        assert(buf.readUInt32LE(localOffset) === 0x04034b50, 'Invalid Node archive (zip local header)');
        const start = localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28);
        const raw = buf.subarray(start, start + compressedSize);
        const data = method === 0 ? Buffer.from(raw) : method === 8 ? zlib.inflateRawSync(raw) : null;
        assert(data && data.length === size, 'Unsupported Node archive compression');
        return data;
      },
    });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

// ── 최소 tar 읽기(ustar + pax path) ──
function readTarEntries(buf) {
  const entries = [];
  let offset = 0;
  let paxPath = null;
  const field = (start, len) => buf.subarray(offset + start, offset + start + len).toString('utf8').replace(/\0.*$/s, '');
  while (offset + 512 <= buf.length) {
    if (buf.subarray(offset, offset + 512).every(b => b === 0)) break;
    const size = parseInt(field(124, 12).trim() || '0', 8);
    const type = field(156, 1) || '0';
    const prefix = field(345, 155);
    let name = field(0, 100);
    if (prefix) name = `${prefix}/${name}`;
    const dataStart = offset + 512;
    const data = buf.subarray(dataStart, dataStart + size);
    if (type === 'x') {
      const m = /\d+ path=([^\n]+)\n/.exec(data.toString('utf8'));
      paxPath = m ? m[1] : null;
    } else if (type !== 'g') {
      entries.push({ name: paxPath || name, isLink: type === '1' || type === '2', isFile: type === '0' || type === '', read: () => Buffer.from(data) });
      paxPath = null;
    }
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return entries;
}

/**
 * 공식 아카이브를 검증하고 단일 바이너리 + LICENSE만 destDir에 꺼낸다.
 * @returns {{ binaryPath, binarySha256, archiveSha256, manifest }}
 */
function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

// 아카이브를 한 번만 읽어(같은 Buffer로 핀 대조 → 추출) 검사와 사용 사이에 파일이 바뀔 틈을 없앤다(GC3)
function readPinnedArchive(archivePath, pin) {
  assert(typeof archivePath === 'string' && fs.existsSync(archivePath) && fs.lstatSync(archivePath).isFile(), 'Node archive missing');
  assert(path.basename(archivePath) === pin.file, 'Node archive name differs from the pin');
  const fd = fs.openSync(archivePath, 'r');
  let raw;
  try {
    assert(fs.fstatSync(fd).isFile(), 'Node archive missing');
    raw = fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  const archiveSha256 = sha256Buffer(raw);
  assert(archiveSha256 === pin.sha256, 'Node archive digest differs from the official SHASUMS256 pin');
  return { raw, archiveSha256 };
}

// 검증된 아카이브 Buffer에서 단일 바이너리 + LICENSE만 꺼낸다(다른 파일 · 링크 · 중복 이름 거절)
function extractPinnedEntries(raw, pin, platform) {
  const root = pin.file.replace(/\.(?:zip|tar\.gz)$/, '');
  const wantBinary = platform === 'win32' ? `${root}/node.exe` : `${root}/bin/node`;
  const wantLicense = `${root}/LICENSE`;
  const entries = pin.format === 'zip' ? readZipEntries(raw) : readTarEntries(zlib.gunzipSync(raw));
  const pick = name => {
    const found = entries.filter(e => e.name === name);
    assert(found.length === 1, 'Node archive must contain exactly one ' + path.posix.basename(name));
    assert(!found[0].isLink && found[0].isFile === true, 'Node archive entry must be a regular file');
    return found[0].read();
  };
  return { binary: pick(wantBinary), license: pick(wantLicense) };
}

function stageBundledNodeRuntime({ platform, arch, archivePath, destDir, pins = MOTIF_NODE_ARCHIVE_PINS, version = MOTIF_NODE_VERSION }) {
  const pin = pins[targetKey(platform, arch)];
  assert(pin, 'No pinned Node runtime for this target');
  const { raw, archiveSha256 } = readPinnedArchive(archivePath, pin);
  const { binary, license } = extractPinnedEntries(raw, pin, platform);
  const binarySha256 = sha256Buffer(binary);
  if (pin.binarySha256 !== undefined) assert(binarySha256 === pin.binarySha256, 'Node binary digest differs from the signed pin');

  assert(!fs.existsSync(destDir) || fs.readdirSync(destDir).length === 0, 'Node runtime stage directory must be empty');
  fs.mkdirSync(destDir, { recursive: true });
  assert(!fs.lstatSync(destDir).isSymbolicLink(), 'Node runtime stage directory must not be a link');
  // CA8: umask 002 환경에서도 그룹 · 타인 쓰기 비트 없이 둔다(실행 시 MOTIF_NODE_WRITABLE 거부와 맞춤)
  if (process.platform !== 'win32') fs.chmodSync(destDir, 0o755);
  const binaryPath = path.join(destDir, nodeBinaryName(platform));
  fs.writeFileSync(binaryPath, binary, { mode: 0o755, flag: 'wx' });
  if (process.platform !== 'win32') fs.chmodSync(binaryPath, 0o755);
  fs.writeFileSync(path.join(destDir, 'LICENSE'), license, { mode: 0o644, flag: 'wx' });
  // GH3: LICENSE 해시도 적어 두고, afterPack 복사(deliverMotifNode) 때 바뀐 LICENSE를 거절한다
  const manifest = { schemaVersion: 1, version, platform, arch, archive: pin.file, archiveSha256, binary: nodeBinaryName(platform), binarySha256, licenseSha256: sha256Buffer(license) };
  fs.writeFileSync(path.join(destDir, MANIFEST), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  return { binaryPath, binarySha256, archiveSha256, manifest };
}

/**
 * 포장 도구용: 준비된 motif-node 폴더를 찾아 검증한다.
 * - 폴더가 있으면 manifest · 아카이브 핀 · 실제 바이너리 해시가 모두 맞아야 한다(하나라도 틀리면 오류).
 * - manifest의 binarySha256은 스스로를 보증하지 못한다(GC1 · CC2): 서명된 핀의 binarySha256(있으면),
 *   expectedBinarySha256(주면), archivePath(주면 핀 대조 뒤 같은 Buffer에서 다시 꺼낸 바이너리 해시)와 모두 맞아야 한다.
 *   어느 기준도 없으면 trust는 'manifest'로 돌려준다(아카이브 핀 · 바이너리 실측 해시만 대조됨).
 * - GE1 · CE1: required(릴리스)일 때는 'manifest' 자기 보증만으로 통과시키지 않는다. 핀 binarySha256 · archivePath ·
 *   expectedBinarySha256 중 하나 이상의 외부 기준이 반드시 있어야 한다.
 * - 폴더가 없으면 required(릴리스)일 때 allowMissing 없이는 오류, 아니면 null.
 * @returns {{ dir, binarySha256, manifest, trust: 'pin' | 'archive' | 'expected' | 'manifest' } | null}
 */
function resolveMotifNodeBundle({ root, platform, arch, motifNodeDir = null, required = false, allowMissing = false, pins = MOTIF_NODE_ARCHIVE_PINS, version = MOTIF_NODE_VERSION, archivePath = null, expectedBinarySha256 = null }) {
  const dir = path.resolve(motifNodeDir || path.join(root, '.stage', 'motif-node', targetKey(platform, arch)));
  if (!fs.existsSync(dir)) {
    if (motifNodeDir) throw Error('The requested motif Node runtime directory does not exist.');
    if (required && !allowMissing) throw Error('Release builds must bundle the verified motif Node runtime (stage it or pass --allow-missing-motif-node=true).');
    return null;
  }
  const dirStat = fs.lstatSync(dir);
  assert(dirStat.isDirectory() && !dirStat.isSymbolicLink(), 'The motif Node runtime directory must be a real directory');
  const names = fs.readdirSync(dir).sort();
  const binaryName = nodeBinaryName(platform);
  assert(JSON.stringify(names) === JSON.stringify([binaryName, 'LICENSE', MANIFEST].sort()), 'The motif Node runtime directory must contain only the binary, LICENSE and its manifest');
  for (const name of names) {
    const st = fs.lstatSync(path.join(dir, name));
    assert(st.isFile() && !st.isSymbolicLink(), 'The motif Node runtime files must be regular files');
  }
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), 'utf8')); } catch { throw Error('The motif Node runtime manifest is invalid.'); }
  const pin = pins[targetKey(platform, arch)];
  assert(pin && manifest?.schemaVersion === 1 && manifest.version === version && manifest.platform === platform && manifest.arch === arch && manifest.archive === pin.file && manifest.binary === binaryName
    && typeof manifest.archiveSha256 === 'string' && manifest.archiveSha256 === pin.sha256,
  'The motif Node runtime was not staged from the pinned official archive');
  assert(typeof manifest.binarySha256 === 'string' && SHA256_RE.test(manifest.binarySha256), 'The motif Node runtime manifest has no binary digest');
  // GI1: LICENSE 해시는 선택이 아니라 필수다. 없거나 형식이 틀리거나 실제 LICENSE와 다르면 싣지 않는다
  assert(typeof manifest.licenseSha256 === 'string' && SHA256_RE.test(manifest.licenseSha256), 'The motif Node runtime manifest has no LICENSE digest');
  assert(sha256File(path.join(dir, 'LICENSE')) === manifest.licenseSha256, 'The motif Node runtime LICENSE changed after staging');

  // 매니페스트 밖의 기준(서명된 핀 · 호출자 기대값 · 공식 아카이브 재추출)과 대조한다
  let trust = 'manifest';
  if (pin.binarySha256 !== undefined) {
    assert(typeof pin.binarySha256 === 'string' && SHA256_RE.test(pin.binarySha256), 'The motif Node binary pin is invalid');
    assert(manifest.binarySha256 === pin.binarySha256, 'The motif Node runtime binary differs from the signed pin');
    trust = 'pin';
  }
  if (expectedBinarySha256 != null) {
    assert(typeof expectedBinarySha256 === 'string' && SHA256_RE.test(expectedBinarySha256), 'The expected motif Node binary digest is invalid');
    assert(manifest.binarySha256 === expectedBinarySha256, 'The motif Node runtime binary differs from the expected digest');
    if (trust === 'manifest') trust = 'expected';
  }
  if (archivePath != null) {
    const { raw } = readPinnedArchive(archivePath, pin);
    // GG1: 같은 Buffer에서 바이너리와 LICENSE를 함께 꺼내 둘 다 공식 아카이브와 대조한다
    const extracted = extractPinnedEntries(raw, pin, platform);
    assert(manifest.binarySha256 === sha256Buffer(extracted.binary), 'The motif Node runtime binary differs from the pinned official archive');
    assert(manifest.licenseSha256 === sha256Buffer(extracted.license), 'The motif Node runtime LICENSE differs from the pinned official archive');
    if (trust !== 'pin') trust = 'archive';
  }
  if (required) assert(trust !== 'manifest', 'Release builds must verify the motif Node runtime against an external reference (pass --motif-node-archive=<official archive> or a signed binary pin).');
  const binarySha256 = sha256File(path.join(dir, binaryName));
  assert(binarySha256 === manifest.binarySha256, 'The motif Node runtime binary changed after staging');
  return { dir, binarySha256, licenseSha256: manifest.licenseSha256, manifest, trust };
}

// ── 포장 뒤 검증(GC2 · CC1): 서명 단계가 동봉 공식 바이너리를 바꾸지 않았는지 최종 산출물에서 대조한다 ──
function motifNodeResourcesDir(appOutDir, platform, productFilename) {
  if (platform !== 'darwin') return path.join(appOutDir, 'resources');
  let app = productFilename ? productFilename + '.app' : null;
  if (!app) {
    const apps = fs.readdirSync(appOutDir).filter(name => name.endsWith('.app'));
    assert(apps.length === 1, 'Packaged macOS app bundle not found');
    app = apps[0];
  }
  return path.join(appOutDir, app, 'Contents', 'Resources');
}

function verifyDeliveredMotifNode({ resourcesDir, platform, binarySha256, licenseSha256 }) {
  assert(typeof binarySha256 === 'string' && SHA256_RE.test(binarySha256), 'Delivered motif-node binary has no pinned digest');
  assert(typeof licenseSha256 === 'string' && SHA256_RE.test(licenseSha256), 'Delivered motif-node LICENSE has no pinned digest');
  const delivered = path.join(resourcesDir, 'motif-node', nodeBinaryName(platform));
  let st, dirStat;
  try { dirStat = fs.lstatSync(path.dirname(delivered)); st = fs.lstatSync(delivered); } catch { throw Error('Delivered motif-node binary missing'); }
  assert(dirStat.isDirectory() && !dirStat.isSymbolicLink(), 'Delivered motif-node directory must be a real directory');
  assert(st.isFile() && !st.isSymbolicLink(), 'Delivered motif-node binary must be a regular file');
  // GE5: 비-Windows 호스트에서 만든 비-Windows 산출물은 실행 비트가 있어야 한다(Windows NTFS는 POSIX 실행 비트를 저장하지 않음)
  if (platform !== 'win32' && process.platform !== 'win32') {
    assert((st.mode & 0o111) !== 0, 'Delivered motif-node binary must be executable');
    // GH2 · H1: 실행 때 MOTIF_NODE_WRITABLE로 거부되지 않도록 폴더 · 바이너리 모두 그룹 · 타인 쓰기 비트가 없어야 한다
    assert((dirStat.mode & 0o022) === 0 && (st.mode & 0o022) === 0, 'Delivered motif-node runtime must not be group or world writable');
    // GI2: /Applications 공유 설치에서 다른 사용자도 실행할 수 있게 폴더 · 바이너리 모두 모두에게 읽기 + 실행(예: 0o755)이 있어야 한다
    assert((dirStat.mode & 0o555) === 0o555 && (st.mode & 0o555) === 0o555, 'Delivered motif-node runtime must be readable and executable by every user');
  }
  assert(sha256File(delivered) === binarySha256, 'Delivered motif-node binary hash mismatch');
  // GI1: 실린 LICENSE도 링크가 아닌 일반 파일이고 준비 때 적은 해시와 같아야 한다
  const deliveredLicense = path.join(path.dirname(delivered), 'LICENSE');
  let licenseStat;
  try { licenseStat = fs.lstatSync(deliveredLicense); } catch { throw Error('Delivered motif-node LICENSE missing'); }
  assert(licenseStat.isFile() && !licenseStat.isSymbolicLink(), 'Delivered motif-node LICENSE must be a regular file');
  assert(sha256File(deliveredLicense) === licenseSha256, 'Delivered motif-node LICENSE hash mismatch');
  // G1: 실린 motif-node 폴더에는 바이너리와 LICENSE 말고 아무것도 없어야 한다
  const entries = fs.readdirSync(path.join(resourcesDir, 'motif-node')).sort();
  assert(JSON.stringify(entries) === JSON.stringify([nodeBinaryName(platform), 'LICENSE'].sort()), 'Delivered motif-node directory contains unexpected files');
  return delivered;
}

/**
 * GE2: electron-builder의 extraResources로 넘기지 않고 afterPack에서 검증된 준비 폴더의 node(.exe) · LICENSE만
 * 산출물 resources/motif-node/로 직접 복사한다. Windows는 extraResources .exe 자동 서명 대상에서 빠지고,
 * macOS는 signIgnore와 함께 Apple 공증 Node 서명을 그대로 둔다. 비-Windows는 0o755를 보장하고 곧바로 해시 · 권한을 대조한다.
 */
function deliverMotifNode({ appOutDir, platform, productFilename = null, sourceDir, binarySha256 }) {
  assert(typeof sourceDir === 'string' && sourceDir, 'Verified motif-node source directory missing');
  const srcStat = fs.lstatSync(sourceDir);
  assert(srcStat.isDirectory() && !srcStat.isSymbolicLink(), 'The motif Node runtime directory must be a real directory');
  const binaryName = nodeBinaryName(platform);
  const sourceBinary = path.join(sourceDir, binaryName);
  assert(sha256File(sourceBinary) === binarySha256, 'The motif Node runtime binary changed after staging');
  // GH3 · GI1: LICENSE도 링크가 아닌 일반 파일이어야 하고, 준비 manifest의 필수 licenseSha256과 같아야 한다
  const sourceLicense = path.join(sourceDir, 'LICENSE');
  let licenseStat;
  try { licenseStat = fs.lstatSync(sourceLicense); } catch { throw Error('The motif Node runtime LICENSE is missing'); }
  assert(!licenseStat.isSymbolicLink() && licenseStat.isFile(), 'The motif Node runtime LICENSE must be a regular file');
  const licenseBytes = fs.readFileSync(sourceLicense);
  const licenseSha256 = readStagedLicenseSha256(sourceDir);
  assert(sha256Buffer(licenseBytes) === licenseSha256, 'The motif Node runtime LICENSE changed after staging');
  const resourcesDir = motifNodeResourcesDir(appOutDir, platform, productFilename);
  const target = path.join(resourcesDir, 'motif-node');
  // GA5: appOutDir부터 resources · motif-node까지 경로 성분이 하나라도 링크 · 정션이면 빌드 출력 밖 폴더를 지우지 않도록 멈춘다
  assertNoLinkedComponents(appOutDir, target);
  if (fs.existsSync(target) || isLink(target)) {
    const st = fs.lstatSync(target);
    assert(st.isDirectory() && !st.isSymbolicLink(), 'Delivered motif-node directory must be a real directory');
    // G1: 이전 빌드 등에서 남은 바이너리 · LICENSE 밖의 항목(파일 · 폴더 · 링크)은 링크를 따라가지 않고 지운다
    for (const name of fs.readdirSync(target)) {
      if (name === binaryName || name === 'LICENSE') continue;
      fs.rmSync(path.join(target, name), { recursive: true, force: true });
    }
  } else {
    fs.mkdirSync(target, { recursive: true });
  }
  // GH2: umask(예: 002)와 무관하게 동봉 폴더에 그룹 · 타인 쓰기 비트를 남기지 않는다
  if (process.platform !== 'win32') fs.chmodSync(target, 0o755);
  for (const name of [binaryName, 'LICENSE']) {
    const dest = path.join(target, name);
    if (fs.existsSync(dest) || isLink(dest)) fs.rmSync(dest, { force: true });
    // LICENSE는 위에서 검증한 바이트를 그대로 쓴다(검사와 복사 사이 교체 틈 없음)
    if (name === 'LICENSE') fs.writeFileSync(dest, licenseBytes, { flag: 'wx' });
    else fs.copyFileSync(path.join(sourceDir, name), dest);
  }
  if (platform !== 'win32') {
    fs.chmodSync(path.join(target, binaryName), 0o755);
    fs.chmodSync(path.join(target, 'LICENSE'), 0o644);
  }
  return verifyDeliveredMotifNode({ resourcesDir, platform, binarySha256, licenseSha256 });
}

// GI1: 준비 폴더 manifest의 licenseSha256(필수 · 64-hex)을 읽는다. 없거나 틀리면 복사하지 않는다
function readStagedLicenseSha256(sourceDir) {
  const manifestFile = path.join(sourceDir, MANIFEST);
  let manifestStat;
  try { manifestStat = fs.lstatSync(manifestFile); } catch { throw Error('The motif Node runtime manifest is missing'); }
  assert(manifestStat.isFile() && !manifestStat.isSymbolicLink(), 'The motif Node runtime manifest must be a regular file');
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); } catch { throw Error('The motif Node runtime manifest is invalid.'); }
  assert(typeof manifest?.licenseSha256 === 'string' && SHA256_RE.test(manifest.licenseSha256), 'The motif Node runtime LICENSE digest is invalid');
  return manifest.licenseSha256;
}

// GA5: root부터 leaf까지(둘 다 포함) 이미 있는 경로 성분을 lstat로 보고, 링크 · 정션이 하나라도 있으면 예외를 던진다
function assertNoLinkedComponents(root, leaf) {
  const rootAbs = path.resolve(root);
  const rel = path.relative(rootAbs, path.resolve(leaf));
  assert(rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)), 'Delivered motif-node path escapes the build output');
  const parts = rel ? rel.split(path.sep) : [];
  let cur = rootAbs;
  for (let i = 0; i <= parts.length; i++) {
    if (i > 0) cur = path.join(cur, parts[i - 1]);
    let st;
    try { st = fs.lstatSync(cur); } catch (err) { if (err?.code === 'ENOENT') return; throw err; }
    assert(!st.isSymbolicLink(), `Build output path component must not be a link or junction: ${cur}`);
    assert(st.isDirectory(), `Build output path component must be a directory: ${cur}`);
  }
}

function isLink(file) {
  try { return fs.lstatSync(file).isSymbolicLink(); } catch { return false; }
}

/**
 * electron-builder 훅 묶음: afterPack(서명 전) · afterSign(서명 뒤)에서 동봉 바이너리를 대조하고,
 * 빌드가 끝난 뒤 verifyBuilt()로 남은 산출 폴더를 다시 대조한다. previous는 기존 afterPack 훅.
 */
function createDeliveredMotifNodeGuard({ platform, binarySha256, licenseSha256 = null, sourceDir = null, previousAfterPack = null, previousAfterSign = null }) {
  assert(typeof binarySha256 === 'string' && SHA256_RE.test(binarySha256), 'Delivered motif-node binary has no pinned digest');
  // GI1: 준비 폴더가 있으면 그 manifest의 LICENSE 해시를 기준으로 삼는다
  if (licenseSha256 == null && sourceDir) licenseSha256 = readStagedLicenseSha256(sourceDir);
  assert(typeof licenseSha256 === 'string' && SHA256_RE.test(licenseSha256), 'Delivered motif-node LICENSE has no pinned digest');
  const outputs = new Map();
  const check = context => {
    const resourcesDir = motifNodeResourcesDir(context.appOutDir, platform, context.packager?.appInfo?.productFilename);
    outputs.set(context.appOutDir, resourcesDir);
    return verifyDeliveredMotifNode({ resourcesDir, platform, binarySha256, licenseSha256 });
  };
  return {
    async afterPack(context) {
      if (previousAfterPack) await previousAfterPack(context);
      // GE2: sourceDir가 있으면 이 자리(서명 전)에서 동봉본을 직접 복사한다
      if (sourceDir) deliverMotifNode({ appOutDir: context.appOutDir, platform, productFilename: context.packager?.appInfo?.productFilename, sourceDir, binarySha256 });
      check(context);
    },
    async afterSign(context) { if (previousAfterSign) await previousAfterSign(context); check(context); },
    verifyBuilt() {
      assert(outputs.size > 0, 'Delivered motif-node binary was never checked');
      return [...outputs.values()].map(resourcesDir => verifyDeliveredMotifNode({ resourcesDir, platform, binarySha256, licenseSha256 }));
    },
  };
}

// macOS 서명 제외(이미 Apple 공증된 공식 Node를 다시 서명하지 않는다) · Windows 산출물 안 위치
const MOTIF_NODE_MAC_SIGN_IGNORE = '/Contents/Resources/motif-node/node$';

// ── GJ1: 플랫폼 산출물 Electron 퓨즈(4종) + 내장 ASAR 무결성 사후 검증 · Windows PE 갱신 ──
const FUSE_SENTINEL = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX', 'utf8');
const FUSE_DISABLE = 48; // '0'
const FUSE_ENABLE = 49;  // '1'
const REQUIRED_PLATFORM_FUSE_WIRE = Object.freeze([
  Object.freeze({ index: 0, name: 'RunAsNode', expected: FUSE_DISABLE }),
  Object.freeze({ index: 2, name: 'EnableNodeOptionsEnvironmentVariable', expected: FUSE_DISABLE }),
  Object.freeze({ index: 4, name: 'EnableEmbeddedAsarIntegrityValidation', expected: FUSE_ENABLE }),
  Object.freeze({ index: 5, name: 'OnlyLoadAppFromAsar', expected: FUSE_ENABLE }),
]);

function computeAsarHeaderSha256(asarPath, asarMod = null) {
  let st;
  try { st = fs.lstatSync(asarPath); } catch { throw Error('Packaged app.asar missing'); }
  assert(st.isFile() && !st.isSymbolicLink(), 'Packaged app.asar must be a regular file');
  const asar = asarMod || require('@electron/asar');
  const raw = asar.getRawHeader(asarPath);
  assert(typeof raw?.headerString === 'string' && raw.headerString.length > 0, 'Invalid ASAR header');
  return crypto.createHash('sha256').update(raw.headerString).digest('hex');
}

function resolveFuseBinaryPath(targetPath) {
  const resolved = path.resolve(targetPath);
  if (resolved.endsWith('.app')) {
    const appReal = fs.realpathSync(resolved);
    const framework = path.join(resolved, 'Contents', 'Frameworks', 'Electron Framework.framework', 'Electron Framework');
    let fwReal;
    try { fwReal = fs.realpathSync(framework); } catch { throw Error('macOS Electron Framework binary missing'); }
    assert(fwReal.startsWith(appReal + path.sep), 'macOS Electron Framework symlink escaped the app bundle');
    assert(fs.statSync(fwReal).isFile(), 'macOS Electron Framework must be a regular file');
    return fwReal;
  }
  let st;
  try { st = fs.lstatSync(resolved); } catch { throw Error('Packaged platform executable missing'); }
  assert(st.isFile() && !st.isSymbolicLink(), 'Packaged platform executable must be a regular file');
  return resolved;
}

function readAllFuseWires(targetPath) {
  const filePath = resolveFuseBinaryPath(targetPath);
  const buf = fs.readFileSync(filePath);
  const wires = [];
  let offset = 0;
  while (offset < buf.length) {
    const idx = buf.indexOf(FUSE_SENTINEL, offset);
    if (idx === -1) break;
    const pos = idx + FUSE_SENTINEL.length;
    assert(pos + 2 <= buf.length, 'Truncated Electron fuse wire header');
    const version = buf[pos];
    const length = buf[pos + 1];
    assert(version === 1, `Unsupported Electron fuse wire version: ${version}`);
    assert(length >= 6 && pos + 2 + length <= buf.length, `Invalid Electron fuse wire length: ${length}`);
    const states = {};
    for (let i = 0; i < length; i++) states[i] = buf[pos + 2 + i];
    wires.push({ offset: idx, version: String(version), length, states });
    offset = pos + 2 + length;
  }
  assert(wires.length > 0, 'Electron fuse sentinel not found in packaged platform binary');
  return wires;
}

function assertPlatformFuseWires(targetPath) {
  const wires = readAllFuseWires(targetPath);
  for (let slice = 0; slice < wires.length; slice++) {
    const wire = wires[slice];
    for (const rule of REQUIRED_PLATFORM_FUSE_WIRE) {
      assert(
        wire.states[rule.index] === rule.expected,
        `Platform fuse ${rule.name} mismatch in slice ${slice} (got ${wire.states[rule.index]}, expected ${rule.expected})`,
      );
    }
  }
  return wires;
}

function isWinAsarIntegrityEntry(entry) {
  return typeof entry?.type === 'string' && entry.type.toUpperCase() === 'INTEGRITY'
    && typeof entry?.id === 'string' && entry.id.toUpperCase() === 'ELECTRONASAR';
}

/**
 * Windows 스모크 도구용: 기존 PE INTEGRITY/ELECTRONASAR 항목을 모두 제거한 뒤(app-builder-lib 중복 push 방지)
 * 교체된 app.asar의 헤더 SHA-256으로 단일 ELECTRONASAR 리소스를 원자 교체한다.
 */
function replaceWinAsarIntegrity(executablePath, asarPath, { asar = null, resedit = null } = {}) {
  let st;
  try { st = fs.lstatSync(executablePath); } catch { throw Error('Windows executable missing for ASAR integrity update'); }
  assert(st.isFile() && !st.isSymbolicLink(), 'Windows executable must be a regular file');
  const hash = computeAsarHeaderSha256(asarPath, asar);
  const reseditMod = resedit || require('resedit');
  const raw = fs.readFileSync(executablePath);
  const exe = reseditMod.NtExecutable.from(raw, { ignoreCert: true });
  const resource = reseditMod.NtExecutableResource.from(exe);
  const existing = resource.entries.filter(isWinAsarIntegrityEntry);
  const versionInfo = reseditMod.Resource.VersionInfo.fromEntries(resource.entries);
  let lang;
  let codepage;
  if (versionInfo.length === 1) {
    const langs = versionInfo[0].getAllLanguagesForStringValues();
    if (langs.length >= 1) { lang = langs[0].lang; codepage = langs[0].codepage; }
  }
  if (lang === undefined && existing.length > 0) {
    lang = existing[0].lang;
    codepage = existing[0].codepage;
  }
  assert(lang !== undefined && codepage !== undefined, 'Failed to locate PE resource language for ASAR integrity');
  resource.entries = resource.entries.filter(e => !isWinAsarIntegrityEntry(e));
  const payload = [{ file: 'resources\\app.asar', alg: 'SHA256', value: hash }];
  resource.entries.push({
    type: 'INTEGRITY',
    id: 'ELECTRONASAR',
    bin: Buffer.from(JSON.stringify(payload)),
    lang,
    codepage,
  });
  resource.outputResource(exe);
  const updated = Buffer.from(exe.generate());
  const tmp = `${executablePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, updated, { flag: 'wx' });
    fs.renameSync(tmp, executablePath);
  } catch (error) {
    try { fs.rmSync(tmp, { force: true }); } catch {}
    throw error;
  }
  return { file: 'resources\\app.asar', algorithm: 'SHA256', hash };
}

/**
 * GJ1: 실제 빌드된 플랫폼 산출물의 4개 퓨즈 비트(모든 아키텍처 슬라이스)와
 * 내장 ASAR 무결성 해시(Windows PE ELECTRONASAR / macOS Info.plist ElectronAsarIntegrity)를 대조한다.
 */
function verifyPlatformAsarIntegrityAndFuses({ appPath, platform, productFilename = 'SYNKPlatformPreview', asar = null, resedit = null, plist = null } = {}) {
  assert(typeof appPath === 'string' && appPath, 'Packaged platform path missing');
  assert(platform === 'win32' || platform === 'darwin', `Unsupported platform for ASAR integrity verification: ${platform}`);
  if (platform === 'win32') {
    const exePath = appPath.toLowerCase().endsWith('.exe') ? path.resolve(appPath) : path.join(path.resolve(appPath), `${productFilename}.exe`);
    const rootDir = path.dirname(exePath);
    const asarPath = path.join(rootDir, 'resources', 'app.asar');
    const wires = assertPlatformFuseWires(exePath);
    const expectedHash = computeAsarHeaderSha256(asarPath, asar);
    const reseditMod = resedit || require('resedit');
    const exe = reseditMod.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
    const resource = reseditMod.NtExecutableResource.from(exe);
    const matches = resource.entries.filter(isWinAsarIntegrityEntry);
    assert(matches.length === 1, `Expected exactly 1 PE ELECTRONASAR integrity entry, found ${matches.length}`);
    let list;
    try { list = JSON.parse(Buffer.from(matches[0].bin).toString('utf8')); } catch { throw Error('PE ELECTRONASAR integrity JSON is invalid'); }
    assert(Array.isArray(list), 'PE ELECTRONASAR integrity payload must be an array');
    // GG2: 문자열인 resources\\app.asar 행만 받는다(슬래시 · 정규화로 다른 표기를 같은 행으로 보지 않는다)
    const appRows = list.filter(row => typeof row?.file === 'string' && row.file.toLowerCase() === 'resources\\app.asar');
    assert(appRows.length === 1, `Expected exactly 1 resources\\app.asar entry in PE ELECTRONASAR, found ${appRows.length}`);
    assert(appRows[0].alg === 'SHA256', `Unexpected Windows ASAR integrity algorithm: ${appRows[0].alg}`);
    assert(typeof appRows[0].value === 'string' && appRows[0].value === expectedHash, 'Windows embedded ASAR integrity hash mismatch');
    return { ok: true, platform, asarHeaderSha256: expectedHash, fuseSlices: wires.length };
  }
  const resolved = path.resolve(appPath);
  const appBundle = resolved.endsWith('.app') ? resolved : path.join(resolved, `${productFilename}.app`);
  const asarPath = path.join(appBundle, 'Contents', 'Resources', 'app.asar');
  const plistPath = path.join(appBundle, 'Contents', 'Info.plist');
  const wires = assertPlatformFuseWires(appBundle);
  const expectedHash = computeAsarHeaderSha256(asarPath, asar);
  let plistStat;
  try { plistStat = fs.lstatSync(plistPath); } catch { throw Error('macOS Info.plist missing'); }
  assert(plistStat.isFile() && !plistStat.isSymbolicLink(), 'macOS Info.plist must be a regular file');
  const plistMod = plist || require('plist');
  const parsed = plistMod.parse(fs.readFileSync(plistPath, 'utf8'));
  const entry = parsed?.ElectronAsarIntegrity?.['Resources/app.asar'];
  assert(entry && typeof entry === 'object', 'macOS Info.plist ElectronAsarIntegrity entry for Resources/app.asar missing');
  assert(entry.algorithm === 'SHA256', `Unexpected macOS ASAR integrity algorithm: ${entry.algorithm}`);
  // GG3: 소문자 64-hex 문자열 그대로만 받는다
  assert(typeof entry.hash === 'string' && entry.hash === expectedHash, 'macOS Info.plist ASAR integrity hash mismatch');
  return { ok: true, platform, asarHeaderSha256: expectedHash, fuseSlices: wires.length };
}

// GH1 · H1 · H2 · 설계 검토(Fable 5.2): 스모크가 후보 산출물을 실행 사본(native)에 얹고 조립된 최종 실행 사본까지 검증한다.
// - 검증 먼저, 복사 나중: 후보 EXE가 있으면 먼저 4개 퓨즈 · 내장 ASAR 무결성을 검증하고, 후보 motif-node가 있으면 2파일 허용 목록(node.exe · LICENSE)을 먼저 검증한다.
// - 후보 EXE가 없으면(ASAR 전용 후보) 베이스 EXE의 PE ELECTRONASAR 무결성 해시를 native/resources/app.asar에 맞춰 갱신한다.
// - 조립이 끝나면 실제로 실행할 native 사본의 무결성(후보 EXE는 전체 4개 퓨즈+ASAR, ASAR 전용 후보는 PE ELECTRONASAR 해시)을 마지막에 다시 확인한다.
// @returns {{ hasCandidateExe: boolean, candidateResources: string[] }}
const SMOKE_CANDIDATE_RESOURCE_DIRS = Object.freeze(['app.asar.unpacked', 'motif-node']);
function smokeCandidateResourceDirs(candidate) {
  return SMOKE_CANDIDATE_RESOURCE_DIRS.filter(name => fs.existsSync(path.join(candidate, 'resources', name)));
}
// A2 · GA22: 스모크가 베이스 복제에서 빼야 하는 후보 소유 리소스. 플랫폼 전체 후보(EXE 포함)는 빠뜨린 폴더도 베이스에서 채우지 않는다
function smokeCandidateOwnedDirs(candidate, { client, hasCandidateExe }) {
  return client === 'platform' && hasCandidateExe ? [...SMOKE_CANDIDATE_RESOURCE_DIRS] : smokeCandidateResourceDirs(candidate);
}
function verifyWinPeAsarIntegrityOnly({ appPath, productFilename = 'SYNKPlatformPreview', asar = null, resedit = null } = {}) {
  const exePath = appPath.toLowerCase().endsWith('.exe') ? path.resolve(appPath) : path.join(path.resolve(appPath), `${productFilename}.exe`);
  const asarPath = path.join(path.dirname(exePath), 'resources', 'app.asar');
  const expectedHash = computeAsarHeaderSha256(asarPath, asar);
  const reseditMod = resedit || require('resedit');
  const exe = reseditMod.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
  const resource = reseditMod.NtExecutableResource.from(exe);
  const matches = resource.entries.filter(isWinAsarIntegrityEntry);
  assert(matches.length === 1, `Expected exactly 1 PE ELECTRONASAR integrity entry, found ${matches.length}`);
  let list;
  try { list = JSON.parse(Buffer.from(matches[0].bin).toString('utf8')); } catch { throw Error('PE ELECTRONASAR integrity JSON is invalid'); }
  assert(Array.isArray(list), 'PE ELECTRONASAR integrity payload must be an array');
  const appRows = list.filter(row => typeof row?.file === 'string' && row.file.toLowerCase() === 'resources\\app.asar');
  assert(appRows.length === 1, `Expected exactly 1 resources\\app.asar entry in PE ELECTRONASAR, found ${appRows.length}`);
  assert(appRows[0].alg === 'SHA256', `Unexpected Windows ASAR integrity algorithm: ${appRows[0].alg}`);
  assert(typeof appRows[0].value === 'string' && appRows[0].value === expectedHash, 'Windows embedded ASAR integrity hash mismatch');
  return expectedHash;
}
function verifySmokeMotifNodeDir(motifNodeDir) {
  // GA6: 링크된 motif-node 폴더는 거부한다(링크 대상 밖 폴더 내용을 허용 목록으로 통과시키지 않는다)
  const dirSt = fs.lstatSync(motifNodeDir);
  assert(dirSt.isDirectory() && !dirSt.isSymbolicLink(), 'Smoke motif-node directory must be a real directory');
  const expected = [nodeBinaryName('win32'), 'LICENSE'].sort();
  const entries = fs.readdirSync(motifNodeDir).sort();
  assert(entries.length === expected.length && entries.every((name, i) => name === expected[i]), 'Smoke motif-node directory contains unexpected files');
  for (const name of expected) {
    const st = fs.lstatSync(path.join(motifNodeDir, name));
    assert(st.isFile() && !st.isSymbolicLink(), `Smoke motif-node ${name} must be a regular file`);
  }
}
// A2 · GA22: app.asar 안 runtime.json의 motifNodeSha256(없으면 null). runtime.json이 없는 시험 픽스처는 null이다
function readSmokeMotifNodePin(asarPath, asar = null) {
  if (!fs.existsSync(asarPath)) return null;
  const asarMod = asar || require('@electron/asar');
  let raw;
  try { raw = asarMod.extractFile(asarPath, 'runtime.json'); } catch { return null; }
  if (!raw) return null;
  let runtime;
  try { runtime = JSON.parse(Buffer.from(raw).toString('utf8')); } catch { throw Error('runtime.json in app.asar is invalid'); }
  const pin = runtime && typeof runtime === 'object' ? runtime.motifNodeSha256 : null;
  if (pin === null || pin === undefined || pin === '') return null;
  assert(typeof pin === 'string' && SHA256_RE.test(pin), 'runtime.json motifNodeSha256 must be a lowercase SHA-256');
  return pin;
}
function verifySmokeMotifNodePinned(motifNodeDir, pin) {
  assert(fs.existsSync(motifNodeDir) || isLink(motifNodeDir), 'Smoke motif-node directory is missing but runtime.json pins motifNodeSha256');
  verifySmokeMotifNodeDir(motifNodeDir);
  assert(sha256File(path.join(motifNodeDir, nodeBinaryName('win32'))) === pin, 'Smoke motif-node binary does not match runtime.json motifNodeSha256');
}
function applySmokeCandidate({ candidate, native, client, basename, asar = null, resedit = null } = {}) {
  assert(typeof candidate === 'string' && candidate && typeof native === 'string' && native, 'Smoke candidate and native directories are required');
  assert(typeof basename === 'string' && basename, 'Smoke executable basename is required');
  const candidateResources = smokeCandidateResourceDirs(candidate);
  const candidateExe = path.join(candidate, basename + '.exe');
  const hasCandidateExe = fs.existsSync(candidateExe);
  // 1) 검증 먼저: 실패 시 native에 반쯤 덮인 사본을 남기지 않는다
  if (hasCandidateExe && client === 'platform') {
    verifyPlatformAsarIntegrityAndFuses({ appPath: candidate, platform: 'win32', productFilename: basename, asar, ...(resedit ? { resedit } : {}) });
  }
  if (candidateResources.includes('motif-node')) {
    verifySmokeMotifNodeDir(path.join(candidate, 'resources', 'motif-node'));
  }
  // A2 · GA22: 플랫폼 전체 후보는 자기 app.asar.unpacked · (핀이 있으면) motif-node를 반드시 갖고 있어야 한다(베이스에서 물려받지 않는다)
  const fullPlatformCandidate = client === 'platform' && hasCandidateExe;
  if (fullPlatformCandidate) {
    const unpacked = path.join(candidate, 'resources', 'app.asar.unpacked');
    let unpackedSt = null;
    try { unpackedSt = fs.lstatSync(unpacked); } catch { /* missing */ }
    assert(unpackedSt && unpackedSt.isDirectory() && !unpackedSt.isSymbolicLink(), 'Full platform candidate must ship a real resources/app.asar.unpacked directory');
    const pin = readSmokeMotifNodePin(path.join(candidate, 'resources', 'app.asar'), asar);
    if (pin) verifySmokeMotifNodePinned(path.join(candidate, 'resources', 'motif-node'), pin);
  }
  // 2) 복사: 후보 리소스 · 후보 EXE(또는 ASAR 전용 후보는 베이스 EXE에 PE 무결성 갱신)
  for (const name of candidateResources) {
    const from = path.join(candidate, 'resources', name);
    const to = path.join(native, 'resources', name);
    fs.rmSync(to, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true });
  }
  const nativeExe = path.join(native, basename + '.exe');
  const nativeAsar = path.join(native, 'resources', 'app.asar');
  if (hasCandidateExe) {
    fs.rmSync(nativeExe, { force: true });
    fs.copyFileSync(candidateExe, nativeExe);
  } else if (client === 'platform' && fs.existsSync(nativeExe) && fs.existsSync(nativeAsar)) {
    replaceWinAsarIntegrity(nativeExe, nativeAsar, { asar, ...(resedit ? { resedit } : {}) });
  }
  // 3) 조립된 실제 실행 사본(native) 사후 검증
  if (client === 'platform' && fs.existsSync(nativeExe) && fs.existsSync(nativeAsar)) {
    if (hasCandidateExe) {
      verifyPlatformAsarIntegrityAndFuses({ appPath: native, platform: 'win32', productFilename: basename, asar, ...(resedit ? { resedit } : {}) });
    } else {
      verifyWinPeAsarIntegrityOnly({ appPath: native, productFilename: basename, asar, ...(resedit ? { resedit } : {}) });
    }
  }
  if (candidateResources.includes('motif-node')) {
    verifySmokeMotifNodeDir(path.join(native, 'resources', 'motif-node'));
  }
  // A2 · GA22: ASAR 전용 후보도 runtime.json이 동봉 Node를 고정하면, 조립된 motif-node가 그 해시와 허용 목록에 맞아야 한다(이전 판 베이스 Node 차단)
  if (client === 'platform' && !hasCandidateExe) {
    const pin = readSmokeMotifNodePin(nativeAsar, asar);
    if (pin) verifySmokeMotifNodePinned(path.join(native, 'resources', 'motif-node'), pin);
  }
  return { hasCandidateExe, candidateResources };
}

if (require.main === module) {
  try {
    const args = Object.fromEntries(process.argv.slice(2).map(arg => {
      const m = /^--(platform|arch|archive|out)=(.+)$/.exec(arg);
      assert(m, 'Use --platform=win32|darwin --arch=x64|arm64 --archive=<official archive> [--out=<dir>]');
      return [m[1], m[2]];
    }));
    assert(args.platform && args.arch && args.archive, 'Use --platform=win32|darwin --arch=x64|arm64 --archive=<official archive> [--out=<dir>]');
    const destDir = path.resolve(args.out || path.join(__dirname, '..', '.stage', 'motif-node', targetKey(args.platform, args.arch)));
    const result = stageBundledNodeRuntime({ platform: args.platform, arch: args.arch, archivePath: path.resolve(args.archive), destDir });
    process.stdout.write(JSON.stringify({ ok: true, binarySha256: result.binarySha256, archiveSha256: result.archiveSha256 }) + '\n');
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
  }
}

module.exports = {
  MANIFEST,
  MOTIF_ASAR_UNPACK,
  PC_AUDIT_NATIVE_MODULE,
  PC_AUDIT_NATIVE_SHA,
  isPcAuditNativeTarget,
  verifyPcAuditNative,
  pruneNonTargetPcAuditNative,
  verifyDeliveredPcAuditNative,
  deliverMotifNode,
  loadMotifNodePins,
  MOTIF_NODE_MAC_SIGN_IGNORE,
  stageBundledNodeRuntime,
  readPinnedArchive,
  extractPinnedEntries,
  verifyDeliveredMotifNode,
  motifNodeResourcesDir,
  createDeliveredMotifNodeGuard,
  resolveMotifNodeBundle,
  readZipEntries,
  readTarEntries,
  FUSE_SENTINEL,
  REQUIRED_PLATFORM_FUSE_WIRE,
  computeAsarHeaderSha256,
  readAllFuseWires,
  assertPlatformFuseWires,
  replaceWinAsarIntegrity,
  verifyPlatformAsarIntegrityAndFuses,
  smokeCandidateResourceDirs,
  SMOKE_CANDIDATE_RESOURCE_DIRS,
  smokeCandidateOwnedDirs,
  applySmokeCandidate,
};
