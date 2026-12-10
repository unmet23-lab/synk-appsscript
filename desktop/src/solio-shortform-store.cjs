'use strict';
/*
 * 가게 숏폼 1단계 저장소. 회원과 가게마다 물리적으로 나뉜 폴더 하나만 쓴다(1단계는 company 칸 전용).
 * - 자리: userData/SolioShortform/m-<memberHash>/company/<storeId>/ 아래 mascots/ · photos/ · audio/ · runs/<runId>/ · index.json
 *   memberHash는 회원 번호 SHA-256 앞 16자, storeId는 부서 번호 SHA-256 앞 16자라 폴더 이름에 번호가 드러나지 않는다.
 * - 쓰기는 같은 폴더의 임시 파일(O_EXCL, 링크 따라가지 않음)에 쓰고 기다림 없는 마지막 확인 뒤 이름을 바꿔 넣는다(solio-member-file.cjs 방식).
 *   폴더 · 파일이 링크 · 정션이면 STORAGE다.
 * - 지움 세대(wipeEpoch)와 활성 디스크 변이: 모든 쓰기 경로는 시작할 때 세대를 잡고(startWipeEpoch) 쓰기 직전 같은 차례(line) 안에서 다시 본다.
 *   지우기는 세대를 먼저 올리고 대상 범위의 활성 변이가 모두 끝나기를 기다린 뒤에야 같은 차례 안에서 폴더를 지운다.
 * - 고객 폴더(내보낸 파일)는 어떤 경로에서도 지우지 않는다. 중단된 내보내기의 후보는 { path, created, stat }으로만 모아 안내한다.
 */
const fs = require('./write-guard.cjs').fs;
const fsp = require('./write-guard.cjs').fsp;
const path = require('node:path');
const crypto = require('node:crypto');
const {createLine, createLogin, hasSecret, readRegular, checkRegular, sameFile, sameKey, syncOf, CREATE_FLAGS, READ_FLAGS} = require('./solio-member-file.cjs');

const ROOT_NAME = 'SolioShortform';
const COMPARTMENT = 'company';
const ID = /^[a-z0-9]{8,32}$/;
const STORE_ID = /^[a-f0-9]{16}$/;
const HASH = /^[a-f0-9]{16}$/;
const SHA = /^[a-f0-9]{64}$/;
const KINDS = Object.freeze(['mascot', 'store_photo', 'bgm']);
const KIND_DIR = Object.freeze({mascot: 'mascots', store_photo: 'photos', bgm: 'audio'});
/* 원장에서 뺐지만 디스크에서 지우지 못한 자산 파일(가게 폴더 기준 「<종류 폴더>/<자산 번호>.<확장자>」) */
const ASSET_EXTS = Object.freeze(['png', 'jpg', 'wav', 'mp3', 'm4a']);
const ORPHAN_FILE = new RegExp('^(' + Object.values(KIND_DIR).join('|') + ')/([a-z0-9]{8,32})\\.(' + ASSET_EXTS.join('|') + ')$');
const WORK_IMPORT = /^work-import-[a-z0-9]{8,32}$/;
const MAX_INDEX_BYTES = 2 * 1024 * 1024;
const MAX_JOURNAL_BYTES = 64 * 1024;
const LIMITS = Object.freeze({memberBytes: 2 * 1024 * 1024 * 1024, keepRuns: 20, mascots: 10, mascotCuts: 4, photos: 40, audio: 10,
  imageBytes: 10 * 1024 * 1024, audioBytes: 20 * 1024 * 1024, imageMin: 256, imageMax: 4096, imagePixels: 16000000, audioSeconds: 60});
const ROLLING_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;
const CONFIRM_TTL = 5 * 60 * 1000;
const TERMINAL = Object.freeze(['completed', 'failed', 'cancelled']);
const SENSITIVITY_DEFAULT = '업무·강점';

const fail = (code, extra = {}) => Object.assign(new Error(code), {code}, extra);
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const memberHashOf = id => sha256(String(id)).slice(0, 16);
const storeIdOf = departmentId => sha256(String(departmentId)).slice(0, 16);
const newId = () => crypto.randomBytes(10).toString('hex');
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const dateOf = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function shiftDays(ms, delta) { const d = new Date(ms); d.setDate(d.getDate() + delta); return dateOf(d.getTime()); }
/* 정해진 차례의 JSON(열쇠 차례 고정). 토큰 · 해시 묶음에 쓴다 */
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (isObj(value)) return '{' + Object.keys(value).sort().filter(k => value[k] !== undefined).map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  return JSON.stringify(value === undefined ? null : value);
}
/* 같은 볼륨 · 같은 파일인지: dev와 ino 64비트 전체를 본다(잘라 비교하면 다른 볼륨이 같아 보일 수 있다) */
const devKey = d => { try { const v = BigInt(String(d)); return String(v < 0n ? BigInt.asUintN(64, v) : v); } catch { return ''; } };
const sameDevIno = (a, b) => !!a && !!b && devKey(a.dev) !== '' && devKey(a.dev) === devKey(b.dev) && devKey(a.ino) !== '' && devKey(a.ino) === devKey(b.ino);

/* ── 매직 바이트 · 머리 검사(순수 함수) ── */
const be16 = (b, o) => b.readUInt16BE(o), be32 = (b, o) => b.readUInt32BE(o), le16 = (b, o) => b.readUInt16LE(o), le24 = (b, o) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16), le32 = (b, o) => b.readUInt32LE(o);
/* 이미지 머리: { format, width, height, animated, hadC2pa, hadExif } 또는 fail(SHORTFORM_FILE_TYPE) */
function inspectImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 32) throw fail('SHORTFORM_FILE_TYPE');
  let out = null;
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    if (buf.toString('latin1', 12, 16) !== 'IHDR') throw fail('SHORTFORM_FILE_TYPE');
    out = {format: 'png', width: be32(buf, 16), height: be32(buf, 20), animated: false, hadC2pa: false, hadExif: false};
    for (let o = 8; o + 8 <= buf.length;) {
      const len = be32(buf, o), type = buf.toString('latin1', o + 4, o + 8);
      if (type === 'acTL') out.animated = true;
      if (type === 'caBX') out.hadC2pa = true;
      if (type === 'eXIf') out.hadExif = true;
      if (type === 'IEND') break;
      o += 12 + len;
    }
  } else if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    out = {format: 'jpg', width: 0, height: 0, animated: false, hadC2pa: false, hadExif: false};
    for (let o = 2; o < buf.length;) {
      if (buf[o] !== 0xff) { o += 1; continue; }
      // 마커 앞 0xFF 채움 바이트는 몇 개든 건너뛴다
      while (o < buf.length && buf[o] === 0xff) o += 1;
      if (o >= buf.length) break;
      const m = buf[o];
      o -= 1; // o는 마지막 0xFF, o + 1이 마커
      if (m === 0x00) { o += 2; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { o += 2; continue; }
      if (m === 0xd9 || m === 0xda) break;
      if (o + 4 > buf.length) break;
      const len = be16(buf, o + 2);
      if (len < 2) break;
      const seg = buf.subarray(o + 4, Math.min(buf.length, o + 2 + len));
      if (m === 0xe1 && seg.toString('latin1', 0, 4) === 'Exif') out.hadExif = true;
      // APP11 JUMBF: 'JP' 공통 식별자 + 상자 머리 'jumb' + C2PA 표지
      if (m === 0xeb && seg.toString('latin1', 0, 2) === 'JP' && seg.indexOf(Buffer.from('jumb', 'latin1')) >= 0 && seg.indexOf(Buffer.from('c2pa', 'latin1')) >= 0) out.hadC2pa = true;
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m) && o + 9 <= buf.length) { out.height = be16(buf, o + 5); out.width = be16(buf, o + 7); }
      o += 2 + len;
    }
    if (!out.width || !out.height) throw fail('SHORTFORM_FILE_TYPE');
  } else if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    out = {format: 'webp', width: 0, height: 0, animated: false, hadC2pa: false, hadExif: false};
    for (let o = 12; o + 8 <= buf.length;) {
      const type = buf.toString('latin1', o, o + 4), len = le32(buf, o + 4), d = o + 8;
      if (type === 'VP8X' && d + 10 <= buf.length) { if (buf[d] & 0x02) out.animated = true; out.width = le24(buf, d + 4) + 1; out.height = le24(buf, d + 7) + 1; }
      else if (type === 'VP8 ' && !out.width && d + 10 <= buf.length) { out.width = le16(buf, d + 6) & 0x3fff; out.height = le16(buf, d + 8) & 0x3fff; }
      else if (type === 'VP8L' && !out.width && d + 5 <= buf.length) { const bits = le32(buf, d + 1); out.width = (bits & 0x3fff) + 1; out.height = ((bits >> 14) & 0x3fff) + 1; }
      else if (type === 'ANIM' || type === 'ANMF') out.animated = true;
      else if (type === 'C2PA') out.hadC2pa = true;
      else if (type === 'EXIF') out.hadExif = true;
      o = d + len + (len & 1);
    }
    if (!out.width || !out.height) throw fail('SHORTFORM_FILE_TYPE');
  } else throw fail('SHORTFORM_FILE_TYPE');
  // 일반 설명 글(tEXt 등)에 낱말이 있는 것만으로는 C2PA로 보지 않는다(PNG caBX · JPEG APP11 JUMBF · WebP C2PA 청크만)
  return out;
}
/* 이미지 크기 관문: 10MB · 256..4096 · 1,600만 화소 · 정지 이미지 */
function checkImage(buf, limits = LIMITS) {
  if (buf.length > limits.imageBytes) throw fail('SHORTFORM_IMAGE_TOO_LARGE');
  const info = inspectImage(buf);
  if (info.animated) throw fail('SHORTFORM_IMAGE_ANIMATED');
  if (info.width > limits.imageMax || info.height > limits.imageMax || info.width * info.height > limits.imagePixels) throw fail('SHORTFORM_IMAGE_TOO_LARGE');
  if (info.width < limits.imageMin || info.height < limits.imageMin) throw fail('SHORTFORM_IMAGE_TOO_SMALL');
  return info;
}
/* 음원 머리: WAV · MP3 · M4A만 */
function inspectAudio(buf, limits = LIMITS) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) throw fail('SHORTFORM_FILE_TYPE');
  if (buf.length > limits.audioBytes) throw fail('SHORTFORM_AUDIO_TOO_LARGE');
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WAVE') return {format: 'wav'};
  if (buf.toString('latin1', 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return {format: 'mp3'};
  if (buf.toString('latin1', 4, 8) === 'ftyp' && /^(M4A |mp42|isom|M4B |mp41|dash)$/.test(buf.toString('latin1', 8, 12))) return {format: 'm4a'};
  throw fail('SHORTFORM_FILE_TYPE');
}
/* 권리 · AI 선언. 'unknown'은 안전 측 'yes'로 판정에 쓰고, 모순 선언은 거절한다 */
const AI_VALUES = ['yes', 'no', 'unknown'];
const STYLES = ['stylized_character', 'real_photo', 'realistic_ai_synthetic'];
function checkDeclaration(kind, d, at) {
  if (!isObj(d)) throw fail('VALUE');
  const allowed = kind === 'bgm' ? ['rightsConfirmed', 'aiGenerated', 'mascotName'] : ['rightsConfirmed', 'aiGenerated', 'assetStyle', 'containsHumanFace', 'realistic', 'mascotName'];
  if (!Object.keys(d).every(k => allowed.includes(k))) throw fail('VALUE');
  if (d.rightsConfirmed !== true) throw fail('SHORTFORM_RIGHTS_REQUIRED');
  if (!AI_VALUES.includes(d.aiGenerated)) throw fail('VALUE');
  const out = {rightsConfirmed: true, rightsConfirmedAt: at, aiGenerated: d.aiGenerated};
  if (kind !== 'bgm') {
    if (!STYLES.includes(d.assetStyle) || typeof d.containsHumanFace !== 'boolean' || !AI_VALUES.includes(d.realistic)) throw fail('VALUE');
    if (d.assetStyle === 'realistic_ai_synthetic' && d.aiGenerated === 'no') throw fail('SHORTFORM_DECLARATION_CONFLICT');
    Object.assign(out, {assetStyle: d.assetStyle, containsHumanFace: d.containsHumanFace, realistic: d.realistic});
  }
  if (kind === 'mascot') {
    const name = typeof d.mascotName === 'string' ? d.mascotName.trim() : '';
    if (!name || [...name].length > 20 || /[\u0000-\u001f\u007f]/.test(name) || hasSecret(name)) throw fail('VALUE');
    out.mascotName = name;
  } else if (d.mascotName !== undefined) throw fail('VALUE');
  return out;
}
/* AI 판정에 쓰는 안전 측 값 */
const aiYes = a => a?.declaration?.aiGenerated !== 'no';
const realisticYes = a => a?.kind !== 'bgm' && aiYes(a) && (a.declaration?.realistic !== 'no' || a.declaration?.assetStyle === 'realistic_ai_synthetic' || a.declaration?.containsHumanFace === true);

/* 경로 a가 b 안(또는 같은 곳)인지(Windows는 대소문자를 보지 않는다) */
const insideOf = (parent, child) => {
  if (!parent || !child) return false;
  const norm = p => { const r = path.resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r; };
  const a = norm(parent), b = norm(child);
  return b === a || b.startsWith(a.endsWith(path.sep) ? a : a + path.sep);
};
/* 저장소 바깥 관리 자리를 경로 조각의 SHA-256으로만 찾는다(코드에 그 낱말을 그대로 두지 않는다) */
const MANAGED_SEGMENT_DIGESTS = Object.freeze(new Set([
  '46b42b4229cd7a39c564e780bb665a8bde4fdf722007e8473f167fe53ed4b995',
  'f9d35d43770d39092a663e665e82ae1d84a9e0da3d0d10c407acada6a40cd281',
]));
const segmentDigest = seg => sha256(String(seg).normalize('NFC').toLowerCase());
/* 저장소 목록을 읽지 못해도 늘 막는 두 관리 폴더(위 지문 두 개와 같은 이름. 지문 대조는 대소문자 변형 · 추가 지문용) */
const REPO_MANAGED = Object.freeze(['docs', 'tools'].filter(n => MANAGED_SEGMENT_DIGESTS.has(segmentDigest(n))));

function createShortformStore({userData, getAuthState = null, io = fsp, syncIo = null, now = Date.now, appRoot = null, repoRoot = null,
  limits = {}, hooks = {}, managedDigests = null} = {}) {
  if (typeof userData !== 'string' || !path.isAbsolute(userData)) throw new TypeError('userData must be absolute');
  const login = getAuthState ? createLogin(getAuthState) : null;
  const line = createLine();
  const sio = syncIo || fs;
  const lim = {...LIMITS, ...limits};
  const bootId = crypto.randomUUID();
  const root = path.join(userData, ROOT_NAME);
  let realUserData = null;
  const userDataReal = () => {
    if (realUserData) return realUserData;
    try { realUserData = sio.realpathSync.native(path.resolve(userData)); } catch { throw fail('STORAGE'); }
    return realUserData;
  };
  const checkHash = h => { if (typeof h !== 'string' || !HASH.test(h)) throw fail('VALUE'); return h; };
  const checkStore = s => { if (typeof s !== 'string' || !STORE_ID.test(s)) throw fail('VALUE'); return s; };
  const memberSegs = (hash, ...more) => [ROOT_NAME, 'm-' + checkHash(hash), ...more];
  const storeSegs = (hash, storeId, ...more) => [ROOT_NAME, 'm-' + checkHash(hash), COMPARTMENT, checkStore(storeId), ...more];

  /* ── 폴더 · 파일 ── */
  async function ensureDir(segments) {
    const base = userDataReal();
    let cur = path.resolve(userData);
    for (const seg of segments) {
      cur = path.join(cur, seg);
      let st = null;
      try { st = await io.lstat(cur); } catch (e) { if (e.code !== 'ENOENT') throw fail('STORAGE'); }
      if (!st) { try { await io.mkdir(cur, {mode: 0o700}); } catch (e) { if (e.code === 'ENOSPC') throw fail('ENOSPC'); if (e.code === 'DATA_DELETING') throw fail('SHORTFORM_WIPED'); if (e.code !== 'EEXIST') throw fail('STORAGE'); } st = await io.lstat(cur); }
      if (st.isSymbolicLink() || !st.isDirectory()) throw fail('STORAGE');
    }
    let real;
    try { real = await io.realpath(cur); } catch { throw fail('STORAGE'); }
    if (!sameKey(real, path.join(base, ...segments))) throw fail('STORAGE');
    return real;
  }
  async function existingDir(segments) {
    const base = userDataReal();
    let cur = path.resolve(userData);
    for (const seg of segments) {
      cur = path.join(cur, seg);
      let st;
      try { st = await io.lstat(cur); } catch (e) { if (e.code === 'ENOENT') return null; throw fail('STORAGE'); }
      if (st.isSymbolicLink() || !st.isDirectory()) throw fail('STORAGE');
    }
    let real;
    try { real = await io.realpath(cur); } catch { throw fail('STORAGE'); }
    if (!sameKey(real, path.join(base, ...segments))) throw fail('STORAGE');
    return real;
  }
  /* 같은 폴더 임시 파일 → 기다림 없는 마지막 확인 → 이름 바꾸기. guard()는 바꾸기 바로 앞에서 다시 부른다(세대 · 로그인) */
  async function writeAtomic(folderSegs, name, data, guard = () => {}) {
    guard();
    const dirReal = await ensureDir(folderSegs);
    let dirStat;
    try { dirStat = await io.lstat(dirReal, {bigint: true}); } catch { throw fail('STORAGE'); }
    const file = path.join(dirReal, name);
    const lstatSync = syncOf(sio, 'lstatSync');
    const target = () => {
      let st;
      try { st = lstatSync(file, {bigint: true}); } catch (e) { if (e.code === 'ENOENT') return; throw fail('STORAGE'); }
      try { checkRegular(st); } catch { throw fail('STORAGE'); }
    };
    target();
    const temp = path.join(dirReal, '.' + name + '.' + crypto.randomUUID() + '.tmp');
    let renamed = false, createdTemp = false, ours = null;
    const disk = e => (e?.code === 'ENOSPC' ? fail('ENOSPC') : e?.code === 'DATA_DELETING' ? fail('SHORTFORM_WIPED') : ['STORAGE', 'SHORTFORM_WIPED', 'AUTH_CHANGED'].includes(e?.code) ? e : fail('STORAGE'));
    try {
      let handle;
      try { handle = await io.open(temp, CREATE_FLAGS, 0o600); } catch (e) { throw disk(e); }
      try {
        // 배타 생성에 성공하고 식별값을 얻은 뒤에만 「내가 만든 임시 파일」로 본다
        try { ours = await handle.stat({bigint: true}); createdTemp = true; } catch (e) { throw disk(e); }
        guard();
        try { await handle.writeFile(data); await handle.sync(); ours = await handle.stat({bigint: true}); } catch (e) { throw disk(e); }
      } finally { await handle.close().catch(() => {}); }
      const now2 = lstatSync(dirReal, {bigint: true});
      if (now2.isSymbolicLink() || !sameFile(now2, dirStat)) throw fail('STORAGE');
      if (!sameFile(lstatSync(temp, {bigint: true}), ours)) throw fail('STORAGE');
      target();
      guard();
      try { syncOf(sio, 'renameSync')(temp, file); } catch (e) { throw disk(e); }
      renamed = true;
    } finally {
      if (createdTemp && !renamed) {
        // 그 자리의 파일이 방금 만든 것(dev · ino 같음)일 때만 지운다
        try { const now3 = lstatSync(temp, {bigint: true}); if (!now3.isSymbolicLink() && now3.isFile() && sameFile(now3, ours)) syncOf(sio, 'unlinkSync')(temp); } catch { /* 이미 없음 */ }
      }
    }
  }
  async function readBytes(folderSegs, name, maxBytes) {
    const dirReal = await existingDir(folderSegs);
    if (!dirReal) return null;
    let got;
    try { got = await readRegular(io, dirReal, path.join(dirReal, name), maxBytes); } catch (e) { throw fail(e.code === 'TOO_LARGE' ? 'BROKEN' : 'STORAGE'); }
    return got ? got.bytes : null;
  }
  async function readJson(folderSegs, name, maxBytes) {
    const bytes = await readBytes(folderSegs, name, maxBytes);
    if (!bytes) return null;
    try { const v = JSON.parse(bytes.toString('utf8')); if (!isObj(v)) throw new Error('x'); return v; } catch { throw fail('BROKEN'); }
  }
  /* 폴더 안 파일 하나를 지운다(링크 · 폴더면 건드리지 않는다) */
  async function removeFile(folderSegs, name) {
    const dirReal = await existingDir(folderSegs);
    if (!dirReal) return;
    const f = path.join(dirReal, name);
    let st;
    try { st = await io.lstat(f); } catch (e) { if (e.code === 'ENOENT') return; throw fail('STORAGE'); }
    if (st.isSymbolicLink() || !st.isFile()) return;
    try { await io.rm(f, {force: true}); } catch (e) { if (e.code !== 'ENOENT') throw fail('STORAGE'); }
  }
  async function removeTree(folderSegs) {
    const dirReal = await existingDir(folderSegs);
    if (!dirReal) return;
    try { await io.rm(dirReal, {recursive: true, force: true, maxRetries: 5, retryDelay: 60}); } catch { throw fail('STORAGE'); }
  }
  /* 폴더 크기(링크는 따라가지 않는다) */
  async function treeBytes(dir) {
    let total = 0;
    let entries;
    try { entries = await io.readdir(dir, {withFileTypes: true}); } catch (e) { if (e?.code === 'ENOENT') return 0; throw fail('STORAGE', {cause: e.code}); }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) total += await treeBytes(p);
      else if (e.isFile()) { try { total += (await io.lstat(p)).size; } catch (err) { if (err?.code !== 'ENOENT') throw fail('STORAGE', {cause: err.code}); } }
    }
    return total;
  }
  async function memberBytes(hash) {
    const dir = await existingDir(memberSegs(hash));
    return dir ? treeBytes(dir) : 0;
  }
  async function listStores(hash) {
    const dir = await existingDir(memberSegs(hash, COMPARTMENT));
    if (!dir) return [];
    return (await readNames(dir)).filter(n => STORE_ID.test(n));
  }
  /* 폴더 이름 목록. 없으면(ENOENT) 빈 목록, 그 밖의 IO 오류(EACCES · EIO 등)는 STORAGE로 던진다(비어 있다고 오판해 지우지 않게) */
  async function readNames(dir) {
    try { return await io.readdir(dir); } catch (e) { if (e?.code === 'ENOENT') return []; throw fail('STORAGE', {cause: e?.code}); }
  }
  /* 폴더 안 보통 파일 하나의 SHA-256(링크를 따라가지 않고, 연 핸들과 이름이 같은 파일일 때만). 없으면 null.
     같은 파일(dev · ino · 크기 · 고친 시각)이 그대로면 앞서 센 값을 다시 쓴다(정리 때마다 큰 영상을 다시 읽지 않게) */
  const hashCache = new Map();
  async function hashRegular(folderSegs, name) {
    const dirReal = await existingDir(folderSegs);
    if (!dirReal) return null;
    const f = path.join(dirReal, name);
    let st;
    try { st = await io.lstat(f, {bigint: true}); } catch (e) { if (e?.code === 'ENOENT') return null; throw fail('STORAGE'); }
    try { checkRegular(st); } catch { throw fail('STORAGE'); }
    const sig = [String(st.dev), String(st.ino), String(st.size), String(st.mtimeNs ?? st.mtimeMs)].join('/');
    const hit = hashCache.get(f);
    if (hit && hit.sig === sig) return hit.sha;
    let handle;
    try { handle = await io.open(f, READ_FLAGS); } catch (e) { if (e?.code === 'ENOENT') return null; throw fail('STORAGE'); }
    try {
      const opened = await handle.stat({bigint: true});
      if (!sameFile(st, opened)) throw fail('STORAGE');
      const h = crypto.createHash('sha256');
      const chunk = Buffer.allocUnsafe(1024 * 1024);
      for (;;) {
        const {bytesRead} = await handle.read(chunk, 0, chunk.length, null);
        if (!bytesRead) break;
        h.update(chunk.subarray(0, bytesRead));
      }
      const out = h.digest('hex');
      if (hashCache.size > 500) hashCache.clear();
      hashCache.set(f, {sig, sha: out});
      return out;
    } catch (e) { throw e?.code === 'STORAGE' ? e : fail('STORAGE'); } finally { await handle.close().catch(() => {}); }
  }

  /* ── index.json ── */
  const emptyIndex = () => ({v: 1, rev: 0, assets: [], runs: [], openedEvents: [], exportedEvents: [], countedRunIds: [], requests: [], unfinishedExportNotices: [], orphanFiles: []});
  /* orphanFiles는 「<종류 폴더>/<자산 번호>.<확장자>」 꼴만 남기고 겹침을 없앤다 */
  const cleanOrphanFiles = list => [...new Set((Array.isArray(list) ? list : []).filter(n => typeof n === 'string' && ORPHAN_FILE.test(n)))];
  /* 원장 파일이 없으면 null(빈 원장과 구별해야 하는 고아 회수용) */
  async function readIndexOrNull(hash, storeId) {
    const v = await readJson(storeSegs(hash, storeId), 'index.json', MAX_INDEX_BYTES);
    if (!v) return null;
    return normalizeIndex(v);
  }
  async function readIndex(hash, storeId) { return (await readIndexOrNull(hash, storeId)) || emptyIndex(); }
  function normalizeIndex(v) {
    const out = emptyIndex();
    for (const k of ['assets', 'runs', 'openedEvents', 'exportedEvents', 'countedRunIds', 'requests', 'unfinishedExportNotices', 'orphanFiles']) {
      if (v[k] !== undefined && !Array.isArray(v[k])) throw fail('BROKEN');
      if (Array.isArray(v[k])) out[k] = v[k];
    }
    if (Number.isSafeInteger(v.rev) && v.rev >= 0) out.rev = v.rev;
    out.assets = out.assets.filter(a => isObj(a) && ID.test(a.assetId || '') && KINDS.includes(a.kind) && SHA.test(a.sha256 || ''));
    out.runs = out.runs.filter(r => isObj(r) && ID.test(r.runId || ''));
    out.openedEvents = out.openedEvents.filter(e => isObj(e) && typeof e.date === 'string' && typeof e.roomSessionId === 'string');
    out.exportedEvents = out.exportedEvents.filter(e => isObj(e) && typeof e.date === 'string' && ID.test(e.runId || ''));
    // 평생 한 번 세기의 근거라 개수로 잘라 버리지 않는다(잘리면 오래된 실행이 다시 세어진다)
    out.countedRunIds = [...new Set(out.countedRunIds.filter(id => typeof id === 'string' && ID.test(id)))];
    out.orphanFiles = cleanOrphanFiles(out.orphanFiles);
    out.requests = out.requests.filter(r => isObj(r) && typeof r.key === 'string').slice(-100);
    // 보존 후보는 개수로 잘라 버리지 않는다(지우기 · 안내 확인 경로에서만 줄어든다)
    out.unfinishedExportNotices = out.unfinishedExportNotices.filter(n => isObj(n) && typeof n.path === 'string' && path.isAbsolute(n.path));
    return out;
  }
  async function writeIndex(hash, storeId, index, guard = () => {}) {
    if (typeof hooks.beforeIndexWrite === 'function') { const c = hooks.beforeIndexWrite({hash, storeId, index}); if (typeof c === 'string') throw fail(c); }
    index.orphanFiles = cleanOrphanFiles(index.orphanFiles);
    let text = JSON.stringify(index);
    while (Buffer.byteLength(text, 'utf8') > MAX_INDEX_BYTES && index.requests.length) { index.requests.splice(0, Math.ceil(index.requests.length / 4)); text = JSON.stringify(index); }
    if (Buffer.byteLength(text, 'utf8') > MAX_INDEX_BYTES) throw fail('STORAGE');
    return writeAtomic(storeSegs(hash, storeId), 'index.json', text, guard);
  }
  function rollIndex(index, at = now()) {
    const from = shiftDays(at, -(ROLLING_DAYS - 1));
    index.openedEvents = index.openedEvents.filter(e => e.date >= from);
    index.exportedEvents = index.exportedEvents.filter(e => e.date >= from);
    index.requests = index.requests.filter(r => Number.isFinite(r.at) && at - r.at < DAY).slice(-100);
    return index;
  }
  function recordOpened(index, {roomSessionId, at = now()}) {
    if (typeof roomSessionId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(roomSessionId)) return false;
    if (index.openedEvents.some(e => e.roomSessionId === roomSessionId)) return false;
    index.openedEvents.push({date: dateOf(at), at, roomSessionId});
    return true;
  }
  /* 내보냄 완료는 runId마다 평생 한 번만 센다(실행 정리 · 14일 창과 따로 countedRunIds에 남긴다) */
  function recordExported(index, {runId, at}) {
    if (!ID.test(runId || '') || !Number.isFinite(at)) return false;
    if (index.countedRunIds.includes(runId) || index.exportedEvents.some(e => e.runId === runId)) return false;
    index.exportedEvents.push({date: dateOf(at), runId});
    index.countedRunIds.push(runId);
    return true;
  }
  function rolling(index, at = now()) {
    const from = shiftDays(at, -(ROLLING_DAYS - 1)), to = dateOf(at);
    const inWin = e => e.date >= from && e.date <= to;
    return {visits14: new Set(index.openedEvents.filter(inWin).map(e => e.roomSessionId)).size,
      exported14: new Set(index.exportedEvents.filter(inWin).map(e => e.runId)).size, from, to};
  }
  const requestGet = (index, key) => index.requests.find(r => r.key === key) || null;
  const REQUEST_MAX = 16 * 1024;
  const REQUEST_CORE = ['ok', 'code', 'runId', 'assetId', 'version', 'aiCopyAdopted', 'kind', 'sourceHadC2pa', 'cancelledRuns', 'preserved', 'manualToggleState',
    'c2paAiLabelCompliant', 'exportPath', 'manifestPath', 'draftPath'];
  const sizeOf = v => Buffer.byteLength(JSON.stringify(v), 'utf8');
  /* 멱등 응답을 원장에 남긴다. 16KB를 넘으면 큰 객체(run 등)를 빼고 핵심 필드만 지킨다 */
  function requestPut(index, key, result, at = now()) {
    let kept = isObj(result) ? result : {ok: false};
    if (sizeOf(kept) > REQUEST_MAX) {
      const core = {ok: kept.ok === true};
      for (const k of REQUEST_CORE) {
        if (k === 'ok' || kept[k] === undefined) continue;
        const v = kept[k];
        if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) core[k] = v;
        else if (Array.isArray(v)) core[k] = v;
      }
      // 배열(preserved · cancelledRuns)이 그래도 크면 상한 안으로만 줄인다
      for (const k of ['preserved', 'cancelledRuns']) while (Array.isArray(core[k]) && core[k].length && sizeOf(core) > REQUEST_MAX) core[k] = core[k].slice(0, Math.floor(core[k].length / 2));
      kept = core;
    }
    index.requests = index.requests.filter(r => r.key !== key);
    index.requests.push({key, at, result: kept});
    index.requests = index.requests.slice(-100);
  }

  /* ── 지움 세대 · 활성 디스크 변이 ── */
  const epochs = new Map(); // hash -> {member, stores: Map}
  const wiping = new Map(); // hash -> Map('*' | storeId -> 진행 중인 지우기 수)
  const epochRow = hash => { let e = epochs.get(hash); if (!e) { e = {member: 0, stores: new Map()}; epochs.set(hash, e); } return e; };
  const epochValue = (hash, storeId) => { const e = epochRow(hash); return e.member + ':' + (e.stores.get(storeId) || 0); };
  const isWiping = (hash, storeId) => { const w = wiping.get(hash); return !!w && (w.has('*') || w.has(storeId)); };
  /* 작업 시작 때 세대를 잡는다. 지우기가 진행 중인 범위면 새 진입을 막는다 */
  function startWipeEpoch(hash, storeId) {
    if (isWiping(hash, storeId)) throw fail('SHORTFORM_WIPED');
    return {hash, storeId, value: epochValue(hash, storeId)};
  }
  function checkEpoch(tok) { if (!tok || isWiping(tok.hash, tok.storeId) || epochValue(tok.hash, tok.storeId) !== tok.value) throw fail('SHORTFORM_WIPED'); }
  const epochCurrent = tok => !!tok && !isWiping(tok.hash, tok.storeId) && epochValue(tok.hash, tok.storeId) === tok.value;
  /* 세대를 먼저 올리고 그 범위를 「지우는 중」으로 표시한다(끝나면 endWipe) */
  function bumpEpoch(hash, scope, storeId = null) {
    const e = epochRow(hash);
    if (scope === 'member') e.member += 1; else e.stores.set(storeId, (e.stores.get(storeId) || 0) + 1);
    let w = wiping.get(hash);
    if (!w) { w = new Map(); wiping.set(hash, w); }
    const key = scope === 'member' ? '*' : storeId;
    w.set(key, (w.get(key) || 0) + 1);
    let ended = false;
    // 겹친 지우기 가운데 먼저 끝난 쪽이 다른 지우기의 표시를 풀지 않도록 참조 횟수로 센다
    return () => {
      if (ended) return;
      ended = true;
      const m = wiping.get(hash);
      if (!m) return;
      const n = (m.get(key) || 0) - 1;
      if (n > 0) m.set(key, n); else m.delete(key);
      if (!m.size) wiping.delete(hash);
    };
  }
  const active = new Map(); // `${hash}/${storeId}` -> Map(token -> {done promise})
  /* 활성 디스크 변이를 등록한다. 돌려준 release()로 푼다 */
  function beginMutation(hash, storeId, label = '') {
    const key = hash + '/' + storeId;
    let set = active.get(key);
    if (!set) { set = new Map(); active.set(key, set); }
    let resolve;
    const done = new Promise(r => { resolve = r; });
    const token = Symbol(label);
    set.set(token, done);
    let released = false;
    return () => { if (released) return; released = true; set.delete(token); if (!set.size) active.delete(key); resolve(); };
  }
  /* 대상 범위(가게 하나 또는 회원 전체)의 활성 변이가 모두 끝날 때까지 기다린다 */
  async function drainMutations(hash, storeId = null) {
    for (;;) {
      const waits = [];
      for (const [key, set] of active) {
        const [h, s] = key.split('/');
        if (h !== hash || (storeId && s !== storeId)) continue;
        waits.push(...set.values());
      }
      if (!waits.length) return;
      await Promise.allSettled(waits);
    }
  }
  /* 모든 회원 · 가게의 활성 디스크 변이가 끝날 때까지 기다린다(앱 종료 앞). timeoutMs를 주면 그 안에 다 끝났는지(true) 아닌지(false)를 돌려준다 */
  async function drainAllMutations(arg = null) {
    const timeoutMs = isObj(arg) ? arg.timeoutMs : arg;
    const all = (async () => {
      for (;;) {
        const waits = [];
        for (const set of active.values()) waits.push(...set.values());
        if (!waits.length) return true;
        await Promise.allSettled(waits);
      }
    })();
    if (!(Number.isFinite(timeoutMs) && timeoutMs >= 0)) return all;
    let timer = null;
    const late = new Promise(resolve => { timer = setTimeout(() => resolve(false), timeoutMs); if (typeof timer.unref === 'function') timer.unref(); });
    try { return await Promise.race([all, late]); } finally { clearTimeout(timer); }
  }
  const activeCount = (hash, storeId = null) => [...active.entries()].filter(([k]) => k.startsWith(hash + '/') && (!storeId || k === hash + '/' + storeId)).reduce((n, [, s]) => n + s.size, 0);

  /* ── 확인 열쇠(단일 자산 삭제 · 통째 삭제, 서로 교차 불가) ── */
  const secret = crypto.randomBytes(32);
  const mac = b => crypto.createHmac('sha256', secret).update(canonical(b)).digest('hex');
  const pack = b => Buffer.from(JSON.stringify({...b, mac: mac(b)})).toString('base64url');
  function unpack(token) {
    let v;
    try { v = JSON.parse(Buffer.from(String(token || ''), 'base64url').toString('utf8')); } catch { return null; }
    if (!isObj(v) || typeof v.mac !== 'string') return null;
    const {mac: got, ...b} = v;
    const want = mac(b);
    const x = Buffer.from(got, 'utf8'), y = Buffer.from(want, 'utf8');
    if (x.length !== y.length || !crypto.timingSafeEqual(x, y)) return null;
    return b;
  }
  function issueDeleteToken(hash, storeId, {kind, assetId, expectedVersion}, at = now()) {
    return pack({memberHash: hash, storeId, op: 'deleteAsset', kind, assetId, expectedVersion, expiresAt: at + CONFIRM_TTL});
  }
  function verifyDeleteToken(token, {hash, storeId, kind, assetId, expectedVersion}, at = now()) {
    const b = unpack(token);
    return !!b && b.op === 'deleteAsset' && b.memberHash === hash && b.storeId === storeId && b.kind === kind && b.assetId === assetId &&
      b.expectedVersion === expectedVersion && Number.isFinite(b.expiresAt) && at <= b.expiresAt;
  }
  function issueWipeToken(hash, scope, storeId, targetVersion, at = now()) {
    return pack({memberHash: hash, op: 'wipe', scope, targetStoreId: scope === 'store' ? storeId : 'all', targetVersion, expiresAt: at + CONFIRM_TTL});
  }
  function verifyWipeToken(token, {hash, scope, storeId, targetVersion}, at = now()) {
    const b = unpack(token);
    return !!b && b.op === 'wipe' && b.memberHash === hash && b.scope === scope && b.targetStoreId === (scope === 'store' ? storeId : 'all') &&
      b.targetVersion === targetVersion && Number.isFinite(b.expiresAt) && at <= b.expiresAt;
  }
  /* 통째 삭제 대상 판본: 가게면 세대와 원장 판본, 회원이면 모든 가게의 그것 */
  async function wipeTargetVersion(hash, scope, storeId) {
    // 없는 원장(ENOENT → readIndex가 빈 원장)만 빈 판본으로 보고, 그 밖의 IO 오류는 그대로 던진다
    if (scope === 'store') { const idx = await readIndex(hash, storeId); return epochValue(hash, storeId) + '/' + idx.rev; }
    const stores = await listStores(hash);
    const parts = [];
    for (const s of stores.sort()) { const idx = await readIndex(hash, s); parts.push(s + '=' + epochValue(hash, s) + '/' + idx.rev); }
    return epochRow(hash).member + ':' + sha256(parts.join(',')).slice(0, 16);
  }

  /* ── 반입 경로 관문 ── */
  /* 고른 파일의 실제 자리가 앱 관리 자리(userData 전체 · 앱 설치 트리 · 저장소의 문서 · 도구 폴더) 안이거나 링크 · 정션이면 FORBIDDEN */
  function managedRoots() {
    const roots = [userDataReal()];
    const add = p => { let r; try { r = sio.realpathSync.native(p); } catch { r = path.resolve(p); } if (!roots.some(x => sameKey(x, r))) roots.push(r); };
    if (appRoot) add(appRoot);
    if (repoRoot) {
      // 목록을 못 읽어도(권한 · 일시 오류) 저장소의 두 관리 폴더는 늘 막는다
      for (const n of REPO_MANAGED) add(path.join(repoRoot, n));
      const digests = managedDigests || MANAGED_SEGMENT_DIGESTS;
      let names = [];
      try { names = sio.readdirSync(repoRoot); } catch { names = []; }
      for (const n of names) if (digests.has(segmentDigest(n))) add(path.join(repoRoot, n));
    }
    return roots;
  }
  function checkSourcePath(file) {
    if (typeof file !== 'string' || !path.isAbsolute(file) || /\u0000/.test(file)) throw fail('FORBIDDEN_ASSET_SOURCE');
    const resolved = path.resolve(file);
    // 뿌리부터 파일까지 경로 성분마다 lstat으로 링크 · 정션을 막는다(매핑 드라이브 · subst 뿌리는 성분이 아니라 허용된다)
    const {root: driveRoot} = path.parse(resolved);
    const parts = resolved.slice(driveRoot.length).split(path.sep).filter(Boolean);
    let cur = driveRoot, st = null, real;
    for (let i = 0; i < parts.length; i += 1) {
      cur = path.join(cur, parts[i]);
      try { st = sio.lstatSync(cur); } catch { throw fail('FORBIDDEN_ASSET_SOURCE'); }
      if (st.isSymbolicLink()) throw fail('FORBIDDEN_ASSET_SOURCE');
      if (i < parts.length - 1 && !st.isDirectory()) throw fail('FORBIDDEN_ASSET_SOURCE');
    }
    if (!st || !st.isFile()) throw fail('FORBIDDEN_ASSET_SOURCE');
    try { real = sio.realpathSync.native(resolved); } catch { throw fail('FORBIDDEN_ASSET_SOURCE'); }
    for (const r of managedRoots()) if (insideOf(r, real) || insideOf(r, resolved)) throw fail('FORBIDDEN_ASSET_SOURCE');
    return real;
  }
  /* 내보낼 목적지 폴더(커널이 확정한 최종 경로)가 관리 자리 안 · 아래면 FORBIDDEN. 관리 자리의 위쪽 폴더(예: 사용자 홈)에 파일 하나 두는 것은 허용 */
  function checkExportDir(finalDir) {
    for (const r of managedRoots()) if (insideOf(r, finalDir)) return false;
    return true;
  }

  /* ── 외부 후보 재대조(앱 자료를 지운 뒤 · 답을 돌려주기 바로 앞) ── */
  const lstatExternal = (p, o) => (typeof hooks.lstatExternal === 'function' ? hooks.lstatExternal(p, o) : io.lstat(p, o));
  const noticeKey = p => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
  const retryName = p => { const ext = path.extname(p), base = path.basename(p, ext); return base + '-다시저장' + ext; };
  async function classifyCandidates(list) {
    // 같은 경로(정규화 · win32 대소문자 무시)는 나중 항목(최신 stat)이 이기되, 있던 created:true를 나중 created:false가 덮지 못한다
    const picked = new Map(), out = [];
    for (const c of Array.isArray(list) ? list : []) {
      if (!isObj(c) || typeof c.path !== 'string' || !path.isAbsolute(c.path)) continue;
      const key = noticeKey(c.path);
      const had = picked.get(key);
      if (had && had.created === true && c.created !== true) continue;
      picked.set(key, c);
    }
    for (const c of picked.values()) {
      let st;
      try { st = await lstatExternal(c.path, {bigint: true}); } catch (e) {
        if (e?.code === 'ENOENT') continue;
        out.push({path: c.path, classification: 'ownership_unconfirmed', suggestedName: retryName(c.path)});
        continue;
      }
      const confirmed = c.created === true && isObj(c.stat) && st.isFile() && !st.isSymbolicLink() && sameDevIno({dev: String(st.dev), ino: String(st.ino)}, c.stat);
      out.push({path: c.path, classification: confirmed ? 'confirmed_incomplete_artifact' : 'ownership_unconfirmed', suggestedName: retryName(c.path)});
    }
    return out;
  }
  /* 저널 하나에서 고객 폴더 후보를 모은다(지우지 않는다) */
  function journalCandidates(j) {
    const out = [];
    if (!isObj(j)) return out;
    if (typeof j.mp4Path === 'string') out.push({path: j.mp4Path, created: j.mp4Created === true, stat: isObj(j.mp4Stat) ? {dev: String(j.mp4Stat.dev), ino: String(j.mp4Stat.ino)} : null});
    if (typeof j.manifestPath === 'string') out.push({path: j.manifestPath, created: j.manifestCreated === true, stat: isObj(j.manifestStat) ? {dev: String(j.manifestStat.dev), ino: String(j.manifestStat.ino)} : null});
    if (typeof j.draftPath === 'string') out.push({path: j.draftPath, created: j.draftCreated === true, stat: isObj(j.draftStat) ? {dev: String(j.draftStat.dev), ino: String(j.draftStat.ino)} : null});
    return out;
  }
  /* 같은 경로(win32는 대소문자 무시)는 최신 항목으로 바꾼다. 만들었는지 확인 못 한 항목(created: false)도 「소유 미확인」 안내로 남기되,
     있던 created: true 항목은 덮지 않는다. 새 created: true는 있던 created: false를 바꾼다 */
  const mergeNotices = (index, list) => {
    for (const c of Array.isArray(list) ? list : []) {
      if (!isObj(c) || typeof c.path !== 'string' || !path.isAbsolute(c.path)) continue;
      const key = noticeKey(c.path);
      const created = c.created === true;
      const row = {path: c.path, created, stat: created && isObj(c.stat) ? {dev: String(c.stat.dev), ino: String(c.stat.ino)} : null, at: now()};
      const i = index.unfinishedExportNotices.findIndex(n => noticeKey(n.path) === key);
      if (i >= 0) { if (index.unfinishedExportNotices[i].created === true && !created) continue; index.unfinishedExportNotices[i] = row; }
      else index.unfinishedExportNotices.push(row);
    }
  };

  /* ── 저널 공통 복구(차례 안에서 부른다) ── */
  const runSegs = (hash, storeId, runId) => storeSegs(hash, storeId, 'runs', runId);
  /* 없으면 null, 내용이 깨졌으면(JSON · 크기 · 모양) { broken: true }. 일시 IO 오류(EACCES · EBUSY · EPERM 등)는 그대로 던진다(정상 저널을 지우지 않게) */
  async function readJournal(hash, storeId, runId) {
    let j;
    try { j = await readJson(runSegs(hash, storeId, runId), 'export-journal.json', MAX_JOURNAL_BYTES); } catch (e) {
      if (e?.code === 'BROKEN') return {broken: true};
      throw e;
    }
    if (!j) return null;
    if (!['staging', 'committed'].includes(j.phase)) return {broken: true};
    // committed는 원장에 내보냄 완료로 반영할 근거(두 해시 · 확정 시각)가 모두 있어야 한다
    if (j.phase === 'committed' && !(typeof j.mp4Sha256 === 'string' && SHA.test(j.mp4Sha256) && typeof j.manifestSha256 === 'string' && SHA.test(j.manifestSha256) &&
      Number.isFinite(j.committedAt))) return {broken: true};
    return j;
  }
  /* committed: index.json에만 exportedEvents(runId당 1회, 처음 committedAt)와 내보냄 완료 해시 쌍을 반영한 뒤 저널 · 스테이지를 지운다.
     원장 쓰기가 실패하면 저널을 그대로 두고 EXPORT_COMMITTED_METRICS_PENDING.
     staging: 고객 파일은 지우지 않고 후보를 notices(또는 collect)로 옮긴 뒤 저널 · 스테이지를 지운다 */
  async function recoverJournalLocked(hash, storeId, runId, {index, guard = () => {}, collect = null, skipLive = null} = {}) {
    const j = await readJournal(hash, storeId, runId);
    if (!j) return {state: 'none'};
    if (skipLive && skipLive(j)) return {state: 'live'};
    if (j.broken) { guard(); await removeFile(runSegs(hash, storeId, runId), 'export-journal.json'); await removeTree([...runSegs(hash, storeId, runId), 'export-stage']); return {state: 'broken'}; }
    if (j.phase === 'committed') {
      const idx = index || await readIndex(hash, storeId);
      recordExported(idx, {runId, at: Number.isFinite(j.committedAt) ? j.committedAt : now()});
      const row = idx.runs.find(r => r.runId === runId);
      if (row && SHA.test(j.mp4Sha256 || '') && SHA.test(j.manifestSha256 || '')) { row.exportedMp4Sha256 = j.mp4Sha256; row.exportedManifestSha256 = j.manifestSha256; }
      try { await writeIndex(hash, storeId, idx, guard); } catch (e) {
        if (['SHORTFORM_WIPED', 'AUTH_CHANGED'].includes(e?.code)) throw e;
        throw fail('EXPORT_COMMITTED_METRICS_PENDING');
      }
      guard();
      await removeTree([...runSegs(hash, storeId, runId), 'export-stage']);
      await removeFile(runSegs(hash, storeId, runId), 'export-journal.json');
      return {state: 'committed', index: idx};
    }
    const cands = journalCandidates(j);
    if (collect) collect.push(...cands);
    else {
      const idx = index || await readIndex(hash, storeId);
      mergeNotices(idx, cands);
      try { await writeIndex(hash, storeId, idx, guard); } catch (e) {
        if (e?.code !== 'ENOSPC') throw e;
        // 공간 부족: 저널은 그대로 두고 앱 안 사본(export-stage)부터 지워 자리를 만든 뒤 원장 쓰기를 한 번 더 한다
        guard();
        await removeTree([...runSegs(hash, storeId, runId), 'export-stage']);
        await writeIndex(hash, storeId, idx, guard);
      }
      if (index && idx !== index) Object.assign(index, idx);
    }
    guard();
    await removeTree([...runSegs(hash, storeId, runId), 'export-stage']);
    await removeFile(runSegs(hash, storeId, runId), 'export-journal.json');
    return {state: 'staging', candidates: cands};
  }
  async function listRunDirs(hash, storeId) {
    const dir = await existingDir(storeSegs(hash, storeId, 'runs'));
    if (!dir) return [];
    return (await readNames(dir)).filter(n => ID.test(n));
  }
  /* 저널 없는 고아 스테이지를 거둔다(앱 안 사본뿐이라 안내 0건) */
  async function reclaimOrphanStages(hash, storeId, runId, guard = () => {}) {
    let j;
    try { j = await readJournal(hash, storeId, runId); } catch { return false; }
    if (j) return false;
    const stage = await existingDir([...runSegs(hash, storeId, runId), 'export-stage']);
    if (!stage) return false;
    guard();
    await removeTree([...runSegs(hash, storeId, runId), 'export-stage']);
    return true;
  }

  /* ── 고아 자료 회수(차례 안에서 부른다) ── */
  /* 원장에 없고 잠금 · 미반영 저널도 없는 runs/<runId>/ 폴더를 거둔다. 원장 파일이 없으면(모든 실행이 고아로 보이니) 건드리지 않는다 */
  async function reclaimOrphanRuns(hash, storeId, {guard = () => {}, lockedRuns = new Set(), state = null} = {}) {
    const idx = await readIndexOrNull(hash, storeId);
    if (!idx) return [];
    const known = new Set(idx.runs.map(r => r.runId));
    const removed = [];
    for (const runId of await listRunDirs(hash, storeId)) {
      if (known.has(runId) || lockedRuns.has(runId)) continue;
      let j;
      try { j = await readJournal(hash, storeId, runId); } catch { continue; } // 읽지 못한 저널은 지키고 다음에 다시 본다
      if (j) continue;
      guard();
      try { await removeTree(runSegs(hash, storeId, runId)); removed.push(runId); } catch { state?.leftover.push(runId); }
    }
    return removed;
  }
  const ASSET_NAME = /^([a-z0-9]{8,32})\.[a-z0-9]{2,5}$/;
  const TEMP_NAME = /^\..+\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.tmp$/;
  /* 가게 하나의 남은 자산 파일 정리. 호출자는 store.line 안에서 부르고, 자기 자신이 활성 변이로 등록돼 있으면 selfCount(기본 1)로 알린다.
     1) 원장 orphanFiles(원장에서 뺐지만 지우지 못한 파일)를 다시 지우고 성공한 것만 목록에서 빼 원장을 다시 쓴다
     2) 이 가게에 다른 활성 변이가 없을 때만(진행 중인 반입을 건드리지 않게) work-import-* 임시 폴더와 원장에 없는 자산 · 임시 파일을 지운다
     원장 쓰기의 공간 부족 · 저장 오류는 던지지 않고 { changed: false }. 세대 · 로그인 변경(guard)은 그대로 던진다 */
  async function sweepOrphanAssets(hash, storeId, {guard = () => {}, selfCount = 1} = {}) {
    const out = {changed: false, removed: 0};
    if (!(await existingDir(storeSegs(hash, storeId)))) return out;
    let idx = await readIndexOrNull(hash, storeId);
    if (idx && idx.orphanFiles.length) {
      const liveIds = new Set(idx.assets.map(a => a.assetId));
      const left = [];
      for (const rel of idx.orphanFiles) {
        const [, dir, assetId, ext] = ORPHAN_FILE.exec(rel);
        if (liveIds.has(assetId)) continue; // 원장에 다시 있는 자산은 지우지 않고 목록에서만 뺀다
        guard();
        try { await removeFile(storeSegs(hash, storeId, dir), assetId + '.' + ext); out.removed += 1; } catch (e) {
          if (['SHORTFORM_WIPED', 'AUTH_CHANGED'].includes(e?.code)) throw e;
          left.push(rel);
        }
      }
      if (left.length !== idx.orphanFiles.length) {
        idx.orphanFiles = left;
        guard();
        try { await writeIndex(hash, storeId, idx, guard); out.changed = true; } catch (e) {
          if (['SHORTFORM_WIPED', 'AUTH_CHANGED'].includes(e?.code)) throw e;
          idx = null; // 원장을 못 썼으면 이번에는 고아 자산 판정도 하지 않는다
        }
      }
    }
    if (activeCount(hash, storeId) > selfCount) return out;
    const storeDir = await existingDir(storeSegs(hash, storeId));
    if (!storeDir) return out;
    for (const name of (await readNames(storeDir)).filter(n => WORK_IMPORT.test(n))) {
      guard();
      try { await removeTree(storeSegs(hash, storeId, name)); out.removed += 1; } catch { /* 다음 정리에서 다시 */ }
    }
    if (!idx) return out;
    const liveIds = new Set(idx.assets.map(a => a.assetId));
    for (const dir of Object.values(KIND_DIR)) {
      let real, names;
      try { real = await existingDir(storeSegs(hash, storeId, dir)); if (!real) continue; names = await readNames(real); } catch { continue; }
      for (const name of names) {
        const m = ASSET_NAME.exec(name);
        if (!(m && !liveIds.has(m[1])) && !TEMP_NAME.test(name)) continue;
        guard();
        try { await removeFile(storeSegs(hash, storeId, dir), name); out.removed += 1; } catch { /* 다음 정리에서 다시 */ }
      }
    }
    return out;
  }

  /* ── 2GB · 최신 20건 정리(차례 안에서 부른다) ── */
  /* 지금 판본(MP4 · 사용 기록)이 그대로 내보내졌는지. 두 해시가 모두 있고 내보낸 쌍과 정확히 같아야 한다 */
  const exportedNow = r => !!r && SHA.test(r.mp4Sha256 || '') && SHA.test(r.manifestSha256 || '') &&
    r.exportedMp4Sha256 === r.mp4Sha256 && r.exportedManifestSha256 === r.manifestSha256;
  /* 디스크의 사용 기록과 영상 실제 해시까지 원장과 같은지(정리 후보 분류용) */
  async function exportedOnDisk(hash, storeId, r) {
    if (!exportedNow(r)) return false;
    try {
      const b = await readBytes(runSegs(hash, storeId, r.runId), 'shortform-manifest.json', MAX_INDEX_BYTES);
      if (!b || sha256(b) !== r.manifestSha256) return false;
      return (await hashRegular(runSegs(hash, storeId, r.runId), 'output.mp4')) === r.mp4Sha256;
    } catch { return false; }
  }
  /* 가게 하나의 저널 복구 · 고아 회수 · 정리. 원장을 먼저 저장한 뒤에만 실행 폴더를 지운다.
     recover: 저널 복구와 고아(스테이지 · 실행 폴더 · 자산) 회수를 할지, allowUnexported: 내보내지 않은 완성본도 지울 수 있는지(2패스) */
  async function trimStore(hash, storeId, {guard, lockedRuns, liveJournal, needBytes, state, recover = true, allowUnexported = true}) {
    if (!(await existingDir(storeSegs(hash, storeId)))) return;
    if (recover) {
      // 1. 저널을 먼저 복구한다(중단된 staging은 안내로, committed는 원장으로). 지금 부팅에서 잠금을 쥔 실행은 건드리지 않는다
      for (const runId of await listRunDirs(hash, storeId)) {
        if (lockedRuns.has(runId)) continue;
        try { await recoverJournalLocked(hash, storeId, runId, {guard, skipLive: liveJournal ? j => liveJournal(runId, j) : null}); } catch (e) { if (!['EXPORT_COMMITTED_METRICS_PENDING', 'STORAGE', 'ENOSPC'].includes(e?.code)) throw e; }
        await reclaimOrphanStages(hash, storeId, runId, guard);
      }
      // 원장에 없는 실행 폴더 · 남은 자산 파일 · 반입 임시 폴더
      await reclaimOrphanRuns(hash, storeId, {guard, lockedRuns, state});
      try { await sweepOrphanAssets(hash, storeId, {guard}); } catch (e) { if (!['STORAGE', 'BROKEN', 'ENOSPC'].includes(e?.code)) throw e; }
      // 1단계에서 거둔 만큼을 반영해 2단계 후보를 고른다
      state.bytes = await memberBytes(hash);
    }
    if (!needBytes() && state.countStore !== storeId) return;
    // 2. 정리 후보를 다시 센다. 아직 반영되지 않은 저널이 남은(또는 읽지 못한) 실행은 지우지 않는다
    const idx = await readIndex(hash, storeId);
    const journalLeft = new Set();
    for (const r of idx.runs) {
      try { if (await readJournal(hash, storeId, r.runId)) journalLeft.add(r.runId); } catch { journalLeft.add(r.runId); }
    }
    const onDisk = new Map();
    for (const r of idx.runs) if (r.status === 'completed') onDisk.set(r.runId, await exportedOnDisk(hash, storeId, r));
    const done = r => r.status === 'completed' && onDisk.get(r.runId) === true;
    const sorted = [...idx.runs].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const latestUnexported = [...sorted].reverse().find(r => r.status === 'completed' && !done(r));
    const keep = r => !TERMINAL.includes(r.status) || lockedRuns.has(r.runId) || journalLeft.has(r.runId) || (latestUnexported && r.runId === latestUnexported.runId);
    const rank = r => (done(r) ? 0 : r.status !== 'completed' ? 1 : 2);
    const candidates = sorted.filter(r => !keep(r) && (allowUnexported || rank(r) < 2)).sort((a, b) => rank(a) - rank(b) || (a.createdAt || 0) - (b.createdAt || 0));
    let count = idx.runs.length;
    const drop = [];
    for (const r of candidates) {
      const overCount = state.countStore === storeId && count > lim.keepRuns;
      if (!needBytes() && !overCount) break;
      const dir = await existingDir(runSegs(hash, storeId, r.runId));
      const size = dir ? await treeBytes(dir) : 0;
      drop.push(r.runId);
      state.bytes -= size; count -= 1;
    }
    if (!drop.length) return;
    idx.runs = idx.runs.filter(x => !drop.includes(x.runId));
    guard();
    await writeIndex(hash, storeId, idx, guard);
    for (const runId of drop) {
      guard();
      // 원장에서 이미 빠졌으니 폴더 삭제가 실패해도 다음 정리(고아 실행 폴더 회수)에서 다시 거둔다
      try { await removeTree(runSegs(hash, storeId, runId)); } catch { state.leftover.push(runId); }
      state.dropped.push(runId);
    }
  }
  /* 2GB(회원 전체) · 가게당 최신 20건. opts.neededBytes는 곧 더할 크기. 가게 폴더가 아직 없어도(새 가게) 회원 전체로 판정한다.
     1패스: 이 가게와 같은 회원의 다른 가게 모두에서 고아(스테이지 · 실행 폴더 · 자산)와 이미 내보낸 실행 · 실패 · 취소 실행만 거둔다.
     2패스: 그래도 모자랄 때만(또는 이 가게가 20건을 넘을 때) 내보내지 않은 완성본을 이 가게부터 거둔다(가게마다 가장 최근 것은 지킨다) */
  async function enforceLimits(hash, storeId, {guard = () => {}, lockedRuns = new Set(), liveJournal = null, neededBytes = 0} = {}) {
    const need = Number.isSafeInteger(neededBytes) && neededBytes > 0 ? neededBytes : 0;
    const state = {bytes: 0, dropped: [], leftover: [], countStore: storeId};
    state.bytes = await memberBytes(hash);
    const needBytes = () => state.bytes + need > lim.memberBytes;
    const base = {guard, lockedRuns, liveJournal, needBytes, state};
    /* 다른 가게 정리: 지우는 중인 가게는 건너뛰고, 그 가게만의 깨진 원장 · 저장 오류(BROKEN · STORAGE)도 그 가게만 건너뛴다 */
    const otherState = {...state, countStore: null, get bytes() { return state.bytes; }, set bytes(v) { state.bytes = v; }};
    async function trimOther(other, opts) {
      let tok;
      try { tok = startWipeEpoch(hash, other); } catch { return; }
      const release = beginMutation(hash, other, 'enforceLimits');
      try {
        const g = () => { guard(); checkEpoch(tok); };
        await trimStore(hash, other, {guard: g, lockedRuns, liveJournal: null, needBytes, state: otherState, ...opts});
      } catch (e) {
        // 이 작업 자체의 세대 · 로그인이 바뀌었으면 그대로 던진다
        let mine = true;
        try { guard(); } catch { mine = false; }
        if (!mine) throw e;
        if (e?.code === 'SHORTFORM_WIPED' && !epochCurrent(tok)) return;
        if (['BROKEN', 'STORAGE'].includes(e?.code)) return;
        throw e;
      } finally { release(); }
      state.bytes = await memberBytes(hash);
    }
    // 1패스
    await trimStore(hash, storeId, {...base, allowUnexported: false});
    state.bytes = await memberBytes(hash);
    const others = needBytes() ? (await listStores(hash)).filter(s => s !== storeId).sort() : [];
    const visited = [];
    for (const other of others) {
      if (!needBytes()) break;
      await trimOther(other, {recover: true, allowUnexported: false});
      visited.push(other);
    }
    // 2패스
    await trimStore(hash, storeId, {...base, recover: false, allowUnexported: true});
    state.bytes = await memberBytes(hash);
    for (const other of visited) {
      if (!needBytes()) break;
      await trimOther(other, {recover: false, allowUnexported: true});
    }
    return {bytes: state.bytes, full: needBytes(), dropped: state.dropped};
  }

  return {root, line, login, bootId, limits: lim, memberHashOf, storeIdOf, storeSegs, memberSegs, runSegs, ensureDir, existingDir, writeAtomic, readBytes, readJson,
    removeFile, removeTree, treeBytes, memberBytes, listStores, emptyIndex, readIndex, writeIndex, rollIndex, recordOpened, recordExported, rolling, requestGet, requestPut,
    startWipeEpoch, checkEpoch, epochCurrent, bumpEpoch, epochValue, isWiping, beginMutation, drainMutations, drainAllMutations, activeCount,
    issueDeleteToken, verifyDeleteToken, issueWipeToken, verifyWipeToken, wipeTargetVersion, checkSourcePath, checkExportDir, managedRoots,
    classifyCandidates, journalCandidates, mergeNotices, readJournal, recoverJournalLocked, listRunDirs, reclaimOrphanStages, reclaimOrphanRuns, sweepOrphanAssets, enforceLimits, exportedNow, hashRegular, readIndexOrNull};
}

module.exports = {createShortformStore, memberHashOf, storeIdOf, newId, canonical, sha256, inspectImage, checkImage, inspectAudio, checkDeclaration, aiYes, realisticYes,
  sameDevIno, devKey, insideOf, segmentDigest, MANAGED_SEGMENT_DIGESTS, ROOT_NAME, COMPARTMENT, ID, STORE_ID, SHA, KINDS, KIND_DIR, ASSET_EXTS, ORPHAN_FILE, WORK_IMPORT, LIMITS, TERMINAL, ROLLING_DAYS,
  SENSITIVITY_DEFAULT, CONFIRM_TTL, dateOf, shiftDays, fail};
