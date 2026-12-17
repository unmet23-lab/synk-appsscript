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

/* 경로 a가 b 안(또는 같은 곳)인지(Windows는 대소문자를 보지 않는다). 한글 이름은 NFD(macOS F_GETPATH · HFS+)와 NFC가 섞여 들어오므로 NFC로 맞춰 본다 */
const insideOf = (parent, child) => {
  if (!parent || !child) return false;
  const norm = p => { const r = path.resolve(p).normalize('NFC'); return process.platform === 'win32' ? r.toLowerCase() : r; };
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

/* 내보내기 저널(영상 export-journal.json · 초안 draft-export-journal.json) 이름 */
const JOURNAL_FILE = 'export-journal.json';
const DRAFT_JOURNAL_FILE = 'draft-export-journal.json';
const LOCK_KEYS = Object.freeze(['mp4Locked', 'manifestLocked', 'draftLocked']);
/* 잠근 직후 ctime(도우미가 돌려준 초 · 나노초 십진 문자열) */
const CTIME_SEC = /^-?(?:0|[1-9]\d{0,18})$/;
const CTIME_NSEC = /^(?:0|[1-9]\d{0,8})$/;
/* 부모 폴더 볼륨 번호(십진 문자열) */
const PARENT_DEV = /^(?:0|[1-9]\d{0,19})$/;
/* 잠금 해제 대조용 식별값: { dev, ino, ctimeSec, ctimeNsec } + (온전하면) { parentDev, parentIno }.
   넷(dev · ino · 잠근 직후 ctime 초 · 나노초) 가운데 하나라도 없거나 꼴이 틀리면 null이다(dev · ino만으로는 풀지 않는다:
   사용자가 Finder에서 같은 파일에 새로 건 잠금과 구별할 수 없다) */
function lockStatOf(stat) {
  const id = identityOf(stat);
  if (!id || id.ctimeSec === undefined) return null;
  return id;
}
/* 기록 보존용 식별값: dev · ino가 온전하면 { dev, ino } + 온전한 ctime · 부모 칸을 덧붙인다(해제 판단에는 lockStatOf만 쓴다) */
function identityOf(stat) {
  if (!isObj(stat) || stat.dev === undefined || stat.dev === null || stat.ino === undefined || stat.ino === null) return null;
  const dev = String(stat.dev), ino = String(stat.ino);
  if (!PARENT_DEV.test(dev) || !PARENT_DEV.test(ino)) return null;
  const out = {dev, ino};
  if (typeof stat.ctimeSec === 'string' && typeof stat.ctimeNsec === 'string' && CTIME_SEC.test(stat.ctimeSec) && CTIME_NSEC.test(stat.ctimeNsec)) {
    out.ctimeSec = stat.ctimeSec; out.ctimeNsec = stat.ctimeNsec;
  }
  if (stat.parentDev !== undefined && stat.parentDev !== null && PARENT_DEV.test(String(stat.parentDev))) out.parentDev = String(stat.parentDev);
  if (stat.parentIno !== undefined && stat.parentIno !== null && PARENT_DEV.test(String(stat.parentIno))) out.parentIno = String(stat.parentIno);
  return out;
}
/* 잠금 쓰기 답(writeFromFileAndSync · writeBytesAndSync)의 ctime을 저널 식별값에 덧붙인다(없으면 그대로) */
function withLockCtime(stat, reply) {
  if (!isObj(stat) || !isObj(reply) || typeof reply.ctimeSec !== 'string' || typeof reply.ctimeNsec !== 'string' ||
    !CTIME_SEC.test(reply.ctimeSec) || !CTIME_NSEC.test(reply.ctimeNsec)) return stat;
  return {...stat, ctimeSec: reply.ctimeSec, ctimeNsec: reply.ctimeNsec};
}
/* 도우미가 파일을 찾은 그 부모 폴더가 원래 그 볼륨의 그 폴더인지: 도우미가 열린 부모 핸들에서 바로 읽어 답에 실은
   parentDev · parentIno를 저널의 값과 대조한다(여기서 경로로 다시 조회하면 그 사이 폴더가 바뀌어 돌아온 것을 놓친다).
   저널에 parentDev가 없으면 파일의 dev(같은 볼륨)를, parentIno가 없으면 폴더 번호 대조를 건너뛴다.
   답에 두 칸이 없거나(부모 폴더가 없음) 다르면 true(확정하지 않고 보류) */
function parentMismatch(reply, stat) {
  if (reply.parentDev === undefined || reply.parentDev === null || reply.parentIno === undefined || reply.parentIno === null) return true;
  const wantDev = stat.parentDev ?? stat.dev;
  if (devKey(reply.parentDev) === '' || devKey(reply.parentDev) !== devKey(wantDev)) return true;
  return stat.parentIno !== undefined && devKey(reply.parentIno) !== devKey(stat.parentIno);
}
/* 안내 행의 바깥 번호(16자 소문자 16진수). 화면은 경로 대신 이 번호로만 안내를 닫는다(IPC로 경로를 받지 않는다).
   - 경로 문자열: 정규화한 경로(win32는 대소문자 무시)의 SHA-256 앞 16자(옛 호환).
   - 안내 행(객체): 원장에 실린 noticeId가 온전하면 그것, 없으면 경로와 그 행의 인스턴스 칸(created · completed · lockMayRemain · dev · ino · at)을 합친 SHA-256 앞 16자.
     같은 경로에 새 파일의 안내가 들어오면 번호가 달라져, 옛 화면이 옛 번호로 닫아도 새 안내는 지워지지 않는다 */
const NOTICE_ID = /^[a-f0-9]{16}$/;
const noticeKeyOf = p => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
function noticeIdOf(target) {
  if (typeof target === 'string') return sha256('shortform-notice:' + noticeKeyOf(target)).slice(0, 16);
  if (!isObj(target) || typeof target.path !== 'string') return '';
  if (typeof target.noticeId === 'string' && NOTICE_ID.test(target.noticeId)) return target.noticeId;
  const st = isObj(target.stat) ? target.stat : {};
  const parts = [noticeKeyOf(target.path), target.created === true, target.completed === true, target.lockMayRemain === true,
    st.dev == null ? null : String(st.dev), st.ino == null ? null : String(st.ino), Number.isFinite(target.at) ? target.at : null];
  return sha256('shortform-notice-row:' + JSON.stringify(parts)).slice(0, 16);
}
/* 새 안내 행의 번호: 무작위 16자 소문자 16진수(avoid와 같으면 다시 뽑는다) */
function freshNoticeId(avoid = null) {
  for (;;) { const id = crypto.randomBytes(8).toString('hex'); if (id !== avoid) return id; }
}
/**
 * 크래시 · 실패로 남았을 수 있는 macOS 불변 플래그를 (dev, ino)와 잠근 직후 ctime이 모두 같은 고객 파일에서만 풀고, 「확정 끝」인지 판정한다.
 * 사용자가 Finder에서 다시 건 잠금(ctime이 바뀜)은 풀지 않는다(IDENTITY_MISMATCH).
 * 식별값에 ctime이 없거나 손상됐으면(잠근 직후 저널을 적기 전에 멈춘 경우 등) 도우미를 부르지 않는다: 그 자리의 잠금이
 *   우리 것인지 사용자 것인지 가릴 수 없으므로 건드리지 않고 { resolved: true, skippedMissingCtime: true, lockMayRemain: true }다.
 * resolved: true  — 풀었음(cleared) · 이미 풀려 있음 · 같은 볼륨 같은 폴더 안의 다른 파일(IDENTITY_MISMATCH) · 같은 폴더에서 파일이 없음(지워짐)
 * resolved: false — 권한 · 입출력 · 시간 초과 · 도우미 불가 등 실패, 또는 ENOENT · IDENTITY_MISMATCH인데 도우미 답에 부모 폴더 값이 없거나
 *                   다른 볼륨 · 다른 폴더(같은 이름의 다른 외장 드라이브 · 같은 이름으로 새로 만든 폴더: VOLUME_MISSING):
 *                   저널 · 재시도 기록을 지키고 나중에 다시 푼다
 */
async function tryUnlockFile(unlock, file, stat) {
  const id = lockStatOf(stat);
  if (!id) return {resolved: true, skippedMissingCtime: true, lockMayRemain: true};
  let r;
  try { r = await unlock(file, id); } catch (e) { return {resolved: false, code: e?.code || 'EIO'}; }
  if (!r || r.ok !== true) return {resolved: false, code: (r && r.code) || 'EIO'};
  if (r.reason === 'ENOENT' || r.reason === 'IDENTITY_MISMATCH') {
    if (parentMismatch(r, id)) return {resolved: false, code: 'VOLUME_MISSING'};
    return {resolved: true, reason: r.reason};
  }
  return {resolved: true, cleared: r.cleared === true, ...(typeof r.reason === 'string' ? {reason: r.reason} : {})};
}
/* 저널이 가리키는 잠금 해제 대상: *Locked === true가 명시된 항목뿐이다.
   *Locked 불리언이 없는 옛 저널 · committed인데 true가 아닌 항목은 사용자가 직접 건 잠금일 수 있으니 절대 풀지 않는다 */
function lockTargetsOf(j) {
  if (!isObj(j)) return [];
  const out = [];
  for (const [file, stat, key] of [[j.mp4Path, j.mp4Stat, 'mp4Locked'], [j.manifestPath, j.manifestStat, 'manifestLocked'], [j.draftPath, j.draftStat, 'draftLocked']]) {
    if (typeof file !== 'string' || !path.isAbsolute(file) || !isObj(stat)) continue;
    if (j[key] === true) out.push({file, stat, key});
  }
  return out;
}

function createShortformStore({userData, getAuthState = null, io = fsp, syncIo = null, now = Date.now, appRoot = null, repoRoot = null,
  limits = {}, hooks = {}, managedDigests = null, clearImmutable: defaultClearImmutable = null, isImmutable: defaultIsImmutable = null} = {}) {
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
  /* 풀지 못한 잠금 기록(pendingUnlocks, 선택 필드): { path, stat: { dev, ino, ctimeSec?, ctimeNsec?, parentDev? }, since, committed }.
     committed: 확정까지 끝난 내보내기(committed 영상 · draftCommitted 초안)에서 옮긴 완성본이면 true, 미완성 저장에서 옮긴 것이면 false.
     같은 경로 · 같은 (dev, ino)는 하나로 줄이되(뒤 항목의 식별값, 앞 항목의 since, 어느 한쪽이라도 완성본이면 완성본), 개수로 잘라 버리지 않는다 */
  const pendingKey = (p, st) => noticeKey(p) + '\u0000' + devKey(st.dev) + ':' + devKey(st.ino);
  function cleanPendingUnlocks(list) {
    const picked = new Map();
    for (const it of Array.isArray(list) ? list : []) {
      if (!isObj(it) || typeof it.path !== 'string' || !path.isAbsolute(it.path)) continue;
      const st = identityOf(it.stat);
      if (!st || devKey(st.dev) === '' || devKey(st.ino) === '') continue;
      const key = pendingKey(it.path, st);
      const had = picked.get(key);
      const since = Number.isFinite(had?.since) ? had.since : Number.isFinite(it.since) ? it.since : now();
      picked.set(key, {path: it.path, stat: st, since, committed: had?.committed === true || it.committed === true});
    }
    return [...picked.values()];
  }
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
    out.unfinishedExportNotices = out.unfinishedExportNotices.filter(n => isObj(n) && typeof n.path === 'string' && path.isAbsolute(n.path))
      .map(n => (n.noticeId === undefined || (typeof n.noticeId === 'string' && NOTICE_ID.test(n.noticeId)) ? n : (({noticeId, ...rest}) => rest)(n)));
    if (v.pendingUnlocks !== undefined && !Array.isArray(v.pendingUnlocks)) throw fail('BROKEN');
    const pending = cleanPendingUnlocks(v.pendingUnlocks);
    if (pending.length) out.pendingUnlocks = pending;
    return out;
  }
  async function writeIndex(hash, storeId, index, guard = () => {}) {
    if (typeof hooks.beforeIndexWrite === 'function') { const c = hooks.beforeIndexWrite({hash, storeId, index}); if (typeof c === 'string') throw fail(c); }
    index.orphanFiles = cleanOrphanFiles(index.orphanFiles);
    if (index.pendingUnlocks !== undefined) {
      index.pendingUnlocks = cleanPendingUnlocks(index.pendingUnlocks);
      if (!index.pendingUnlocks.length) delete index.pendingUnlocks;
    }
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
    'c2paAiLabelCompliant', 'exportPath', 'manifestPath', 'draftPath', 'dismissed', 'reason'];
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
  const noticeKey = noticeKeyOf;
  const retryName = p => { const ext = path.extname(p), base = path.basename(p, ext); return base + '-다시저장' + ext; };
  /* 공지 행 · 보존 후보에 실린 「잠금이 남았을 수 있음」 표시 */
  const lockNoticeOf = c => (c?.lockMayRemain === true ? {lockMayRemain: true, unlockPendingReason: typeof c.lockCode === 'string' && c.lockCode ? c.lockCode : 'LOCK_CTIME_MISSING'} : {});
  const withLockNotice = (c, from) => ({...c, lockMayRemain: true, ...(typeof from.lockCode === 'string' ? {lockCode: from.lockCode} : {})});
  /* 앞 항목의 잠금 표시를 새 항목이 이어받아야 하는지: 같은 파일이거나 어느 쪽이 식별값을 모를 때(다른 파일로 바뀐 것이 확실할 때만 버린다) */
  const keepsLockNotice = (had, next) => had?.lockMayRemain === true && next.lockMayRemain !== true && (!isObj(had.stat) || !isObj(next.stat) || sameDevIno(had.stat, next.stat));
  /* rowStats(WeakMap)를 주면 돌려주는 행마다 그 행을 만든 원본 후보의 stat을, rowSources(WeakMap)를 주면 원본 후보 자체를 1:1로 묶어 둔다(행 객체에는 칸을 달지 않는다) */
  /* 부모 폴더 확인: 후보가 parentDev · parentIno를 둘 다 온전히 기억할 때만, 지금 그 자리의 부모가 링크가 아닌 폴더이고 (dev, ino)가 같으면 참(하나라도 모르면 거짓: fail-closed) */
  const fullParentOf = c => isObj(c?.stat) && c.stat.parentDev != null && c.stat.parentIno != null && devKey(c.stat.parentDev) !== '' && devKey(c.stat.parentIno) !== '';
  const sameExactParent = async c => {
    if (!fullParentOf(c)) return false;
    try {
      const p = await lstatExternal(path.dirname(c.path), {bigint: true});
      return !p.isSymbolicLink() && p.isDirectory() && devKey(p.dev) === devKey(c.stat.parentDev) && devKey(p.ino) === devKey(c.stat.parentIno);
    } catch { return false; }
  };
  /* 부모 확인 → 파일 재조회 → 부모 재확인 샌드위치. judge(st2 | null, code)가 참이고 앞뒤 부모가 모두 원래 폴더일 때만 참 */
  const sandwich = async (c, judge) => {
    if (!(await sameExactParent(c))) return false;
    let st2 = null, code = null;
    try { st2 = await lstatExternal(c.path, {bigint: true}); } catch (e) { code = e?.code ?? 'EIO'; }
    if (!judge(st2, code)) return false;
    return sameExactParent(c);
  };
  /* 유효 식별값: dev · ino를 둘 다 온전히 안다 */
  const validIdentity = st => isObj(st) && devKey(st.dev) !== '' && devKey(st.ino) !== '';
  /* 후보 한 건의 식별 열쇠: 정규화한 경로 + (dev:ino | no-stat) */
  const identityKeyOf = (p, st) => noticeKey(p) + '\u0000' + (validIdentity(st) ? devKey(st.dev) + ':' + devKey(st.ino) : 'no-stat');
  /* 같은 (경로, dev:ino)(또는 둘 다 식별값 없음)인 두 후보를 합친다. 만든 표시 · 완성 표시 · 잠금 표시는 어느 한쪽이라도 있으면 남기고,
     식별값 · 안내 번호 · 시각은 최신 유효 값을 따른다. classifyCandidates와 호스트의 대체 목록이 같은 이 함수 하나를 쓴다 */
  function mergeCandidatePair(had, next) {
    if (!isObj(had)) return next;
    if (!isObj(next)) return had;
    const lock = had.lockMayRemain === true || next.lockMayRemain === true;
    const lockCode = next.lockMayRemain === true && typeof next.lockCode === 'string' && next.lockCode ? next.lockCode : had.lockCode;
    const merged = {...had, ...next, path: next.path, created: had.created === true || next.created === true, stat: validIdentity(next.stat) ? next.stat : had.stat};
    if (had.completed === true || next.completed === true) merged.completed = true; else delete merged.completed;
    delete merged.lockMayRemain; delete merged.lockCode;
    if (lock) { merged.lockMayRemain = true; if (typeof lockCode === 'string' && lockCode) merged.lockCode = lockCode; }
    const nid = next.noticeId || had.noticeId;
    if (nid) merged.noticeId = nid; else delete merged.noticeId;
    const at = next.at ?? had.at;
    if (at !== undefined) merged.at = at; else delete merged.at;
    return merged;
  }
  /* 후보 목록을 식별값 단위로 묶는다(순서 무관 2단계). 서로 다른 (dev, ino) 둘은 절대 합치지 않는다.
     1단계: 식별값이 있는 항목은 (경로, dev:ino)끼리, 없는 항목은 경로끼리 합친다.
     2단계: 같은 경로에 식별값 있는 항목이 하나라도 있으면 식별값 없는 미완성 항목은 따로 남기지 않고 접어 넣는다.
     식별값 없는 완성본(completed) 안내는 다른 볼륨일 수 있으니 접지 않고 늘 따로 남기며, 그 잠금 표시도 식별 항목에 옮기지 않는다
     (잠금 표시는 아직 잠금 표시가 없는 식별 항목 모두에 보강하고, created: false가 created: true를 덮지 않는다).
     결과는 처음 나온 순서를 지킨다 */
  function groupCandidates(list) {
    const order = [], byId = new Map(), noStatInc = new Map(), noStatDone = new Map();
    for (const c of Array.isArray(list) ? list : []) {
      if (!isObj(c) || typeof c.path !== 'string' || !path.isAbsolute(c.path)) continue;
      const pk = noticeKey(c.path);
      if (validIdentity(c.stat)) {
        let m = byId.get(pk);
        if (!m) { m = new Map(); byId.set(pk, m); }
        const ik = identityKeyOf(c.path, c.stat);
        if (!m.has(ik)) order.push({pk, ik});
        m.set(ik, mergeCandidatePair(m.get(ik), c));
      } else if (c.completed === true) {
        // 식별값 없는 완성본 안내는 같은 경로의 식별 항목(다른 볼륨일 수 있다)에 접지 않고 따로 남긴다
        if (!noStatDone.has(pk)) order.push({pk, ik: 'no-stat-done'});
        noStatDone.set(pk, mergeCandidatePair(noStatDone.get(pk), c));
      } else {
        if (!noStatInc.has(pk)) order.push({pk, ik: null});
        noStatInc.set(pk, mergeCandidatePair(noStatInc.get(pk), c));
      }
    }
    const out = [];
    for (const {pk, ik} of order) {
      if (ik === 'no-stat-done') { out.push(noStatDone.get(pk)); continue; }
      const ids = byId.get(pk);
      if (ik === null) { if (!ids || !ids.size) out.push(noStatInc.get(pk)); continue; }
      let c = ids.get(ik);
      const ns = noStatInc.get(pk);
      if (ns && ns.lockMayRemain === true && c.lockMayRemain !== true) c = {...c, lockMayRemain: true, ...(typeof ns.lockCode === 'string' && ns.lockCode ? {lockCode: ns.lockCode} : {})};
      out.push(c);
    }
    return out;
  }
  async function classifyCandidates(list, {rowStats = null, rowSources = null} = {}) {
    // 식별값 단위로 묶는다(같은 경로라도 서로 다른 (dev, ino)는 따로 대조한다). 식별값 없는 항목은 같은 경로의 식별 항목에 접힌다
    const picked = groupCandidates(list), out = [];
    const srcOf = new WeakMap();
    const push = (c, row) => {
      srcOf.set(row, c);
      if (rowStats instanceof WeakMap && isObj(c.stat)) rowStats.set(row, c.stat);
      if (rowSources instanceof WeakMap) rowSources.set(row, c);
      out.push(row);
    };
    const completedRow = c => ({path: c.path, classification: 'exported_completed_lock_pending', ...lockNoticeOf({...c, lockMayRemain: true}), noticeId: noticeIdOf(c)});
    const knownId = c => isObj(c.stat) && c.stat.dev != null && c.stat.ino != null && devKey(c.stat.dev) !== '' && devKey(c.stat.ino) !== '';
    for (const c of picked) {
      let st;
      try { st = await lstatExternal(c.path, {bigint: true}); } catch (e) {
        if (c.completed === true) {
          // 완성본의 잠금 안내는 조회 오류(EACCES · EIO 등)로 잃지 않는다
          if (e?.code !== 'ENOENT') { push(c, completedRow(c)); continue; }
          // 원래 그 폴더(parentDev · parentIno)에서 사라진 것이 부모 → 파일(ENOENT) → 부모 샌드위치로 확인될 때만 숨긴다.
          // 부모 식별값이 없거나 · 드라이브 분리 · 다른 폴더 · 조회 사이 재연결이면 안내를 남긴다(fail-closed)
          if (!(await sandwich(c, (st2, code) => !st2 && code === 'ENOENT'))) push(c, completedRow(c));
          continue;
        }
        if (e?.code === 'ENOENT') continue;
        push(c, {path: c.path, classification: 'ownership_unconfirmed', suggestedName: retryName(c.path), ...lockNoticeOf(c), noticeId: noticeIdOf(c)});
        continue;
      }
      const confirmed = c.created === true && isObj(c.stat) && st.isFile() && !st.isSymbolicLink() && sameDevIno({dev: String(st.dev), ino: String(st.ino)}, c.stat);
      // 확정까지 끝난 완성본(completed)은 잠금 안내만을 위한 항목이다: 같은 파일이면 완성본으로 알리고,
      // 원래 볼륨 · 원래 폴더에서 다른 파일로 바뀐 것이 샌드위치로 확인될 때만 더 알리지 않는다(다른 볼륨 · 부모 모름 · 폴더 바뀜이면 남긴다)
      if (c.completed === true) {
        if (confirmed) { push(c, completedRow(c)); continue; }
        const replaced = knownId(c) && fullParentOf(c) && await sandwich(c, st2 => !!st2 && !st2.isSymbolicLink() && st2.isFile() &&
          devKey(st2.dev) === devKey(c.stat.dev) && devKey(st2.ino) !== devKey(c.stat.ino));
        if (!replaced) push(c, completedRow(c));
        continue;
      }
      // 우리 파일의 (dev, ino)를 아는데 원래 폴더(parentDev · parentIno) 그 자리에 같은 볼륨의 다른 파일 · 링크 · 폴더가 놓인 것이
      // 샌드위치로 확인될 때만 그 다른 파일에 건 잠금을 풀라고 안내하지 않는다(폴더 이름 변경 뒤 새로 만든 같은 이름 폴더면 원본 잠금이 남아 안내 유지)
      let replacedOther = false;
      if (!confirmed && c.created === true && isObj(c.stat)) {
        replacedOther = await sandwich(c, st2 => !!st2 &&
          !(st2.isFile() && !st2.isSymbolicLink() && sameDevIno({dev: String(st2.dev), ino: String(st2.ino)}, c.stat)) &&
          (!st2.isFile() || st2.isSymbolicLink() || devKey(st2.dev) === devKey(c.stat.dev)));
      }
      push(c, {path: c.path, classification: confirmed ? 'confirmed_incomplete_artifact' : 'ownership_unconfirmed', suggestedName: retryName(c.path), ...(replacedOther ? {} : lockNoticeOf(c)), noticeId: noticeIdOf(c)});
    }
    // 조회 뒤 정리: 같은 경로에 지금 디스크를 차지한 우리 파일(confirmed_incomplete_artifact)이 확정됐으면, 같은 경로의 다른 식별값 가운데
    // 잠금 표시도 완성본 안내도 아닌 군더더기 「소유 미확인」 행은 버린다(잠금 표시 · 완성본 안내는 다른 식별값이어도 남긴다)
    const src = row => (rowSources instanceof WeakMap ? rowSources.get(row) : null) || srcOf.get(row);
    const confirmedIds = new Map();
    for (const row of out) {
      if (row.classification !== 'confirmed_incomplete_artifact') continue;
      const pk = noticeKey(row.path);
      if (!confirmedIds.has(pk)) confirmedIds.set(pk, new Set());
      confirmedIds.get(pk).add(identityKeyOf(row.path, src(row)?.stat));
    }
    if (!confirmedIds.size) return out;
    return out.filter(row => {
      const ids = confirmedIds.get(noticeKey(row.path));
      if (!ids || row.classification !== 'ownership_unconfirmed' || row.lockMayRemain === true) return true;
      return ids.has(identityKeyOf(row.path, src(row)?.stat));
    });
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
  /* 잠금을 자동으로 풀지 못하고 넘어간 파일(lockMayRemain: [{ path, code }])의 표시를 후보에 단다 */
  function flagLockNotices(cands, lockMayRemain) {
    const codes = new Map(lockMayRemain.map(x => [noticeKey(x.path), x.code]));
    return cands.map(c => (codes.has(noticeKey(c.path)) ? {...c, lockMayRemain: true, lockCode: codes.get(noticeKey(c.path))} : c));
  }
  /* 잠금 표시가 달린 안내 후보만. completed면 확정까지 끝난 완성본이라 미완성으로 안내하지 않는다 */
  const lockNoticesOf = (cands, {completed = false} = {}) => cands.filter(c => c.lockMayRemain === true).map(c => ({...c, ...(completed ? {completed: true} : {})}));
  /* 같은 경로(win32는 대소문자 무시)는 최신 항목으로 바꾼다. 만들었는지 확인 못 한 항목(created: false)도 「소유 미확인」 안내로 남기되,
     있던 created: true 항목은 덮지 않는다. 새 created: true는 있던 created: false를 바꾼다.
     잠금을 풀지 못하고 넘어간 표시(lockMayRemain)는 같은 파일인 동안 새 항목으로 바뀌어도 남긴다 */
  /* 안내 행의 식별값: { dev, ino } + 온전한 부모 폴더 칸(parentDev · parentIno). 자동 해제가 같은 볼륨 같은 폴더에서 사라졌는지 가를 때 쓴다 */
  /* 부모 칸은 둘이 모두 온전할 때만 쌍으로 싣는다(하나만 있으면 폴더 확인을 할 수 없으니 둘 다 버린다) */
  const hasParent = st => st.parentDev != null && st.parentIno != null && PARENT_DEV.test(String(st.parentDev)) && PARENT_DEV.test(String(st.parentIno));
  const noticeStatOf = st => ({dev: String(st.dev), ino: String(st.ino), ...(hasParent(st) ? {parentDev: String(st.parentDev), parentIno: String(st.parentIno)} : {})});
  const mergeNotices = (index, list) => {
    for (const c of Array.isArray(list) ? list : []) {
      if (!isObj(c) || typeof c.path !== 'string' || !path.isAbsolute(c.path)) continue;
      const key = noticeKey(c.path);
      const created = c.created === true;
      const row = {path: c.path, created, stat: created && isObj(c.stat) ? noticeStatOf(c.stat) : null, at: now(),
        ...(c.lockMayRemain === true ? {lockMayRemain: true, ...(typeof c.lockCode === 'string' ? {lockCode: c.lockCode} : {})} : {}), ...(c.completed === true ? {completed: true} : {})};
      const i = index.unfinishedExportNotices.findIndex(n => noticeKey(n.path) === key);
      const had = i >= 0 ? index.unfinishedExportNotices[i] : null;
      // 새 행은 늘 새 번호를 받는다(옛 화면이 옛 번호로 닫아도 새 파일의 안내는 남는다)
      row.noticeId = freshNoticeId(had ? noticeIdOf(had) : null);
      if (had) {
        if (had.created === true && !created) {
          // 잠금 경고가 새로 붙으면 번호를 바꾼다(잠금 경고가 없던 옛 화면의 닫기가 새 경고를 지우지 못하게)
          if (row.lockMayRemain === true && had.lockMayRemain !== true) index.unfinishedExportNotices[i] = {...withLockNotice(had, row), noticeId: row.noticeId};
          continue;
        }
        index.unfinishedExportNotices[i] = keepsLockNotice(had, row) ? withLockNotice(row, had) : row;
      }
      else index.unfinishedExportNotices.push(row);
    }
  };

  /* ── 저널 공통 복구(차례 안에서 부른다) ── */
  const runSegs = (hash, storeId, runId) => storeSegs(hash, storeId, 'runs', runId);
  /* 없으면 null, 내용이 깨졌으면(JSON · 크기 · 모양) { broken: true }. 일시 IO 오류(EACCES · EBUSY · EPERM 등)는 그대로 던진다(정상 저널을 지우지 않게) */
  async function readJournal(hash, storeId, runId) {
    let j;
    try { j = await readJson(runSegs(hash, storeId, runId), JOURNAL_FILE, MAX_JOURNAL_BYTES); } catch (e) {
      if (e?.code === 'BROKEN') return {broken: true};
      throw e;
    }
    if (!j) return null;
    // closing(macOS): 검증은 끝났고 닫는 중이다. 닫기가 성공했는지 모르므로 복구는 staging과 같게(미완성 안내 + 남은 잠금 해제) 다룬다
    if (!['staging', 'closing', 'committed'].includes(j.phase)) return {broken: true};
    // committed는 원장에 내보냄 완료로 반영할 근거(두 해시 · 확정 시각)가 모두 있어야 한다
    if (j.phase === 'committed' && !(typeof j.mp4Sha256 === 'string' && SHA.test(j.mp4Sha256) && typeof j.manifestSha256 === 'string' && SHA.test(j.manifestSha256) &&
      Number.isFinite(j.committedAt))) return {broken: true};
    return j;
  }
  /* 성능 측정 초안 저널(draft-export-journal.json). 모양은 readJournal과 같다(phase: 'draft') */
  async function readDraftJournal(hash, storeId, runId) {
    let j;
    try { j = await readJson(runSegs(hash, storeId, runId), DRAFT_JOURNAL_FILE, MAX_JOURNAL_BYTES); } catch (e) {
      if (e?.code === 'BROKEN') return {broken: true};
      throw e;
    }
    if (!j) return null;
    if (j.phase !== 'draft' || typeof j.draftPath !== 'string' || !path.isAbsolute(j.draftPath)) return {broken: true};
    return j;
  }
  /* 저널의 잠금 대상(*Locked === true)을 풀어 본다. 확정된 것만 *Locked = false로 바꾸고, 하나라도 미확정이면 pending.
     풀기 직전마다 authorize()(비동기 · 선택: 지금 로그인과 부서 권한을 다시 읽어 없으면 던진다)와 guard()로 로그인 · 지움 세대를
     다시 본다(도중에 로그아웃 · 권한 회수 · 통째 삭제가 끼어들면 남은 파일은 건드리지 않고 멈춘다).
     풀 수단(unlock)이 없는데 해제 대상이 있으면 지우지 않고 pending으로 저널을 지킨다(대상이 없는 Windows 저널은 영향 없음).
     잠근 직후 ctime이 없어 건드리지 않은 대상(skippedMissingCtime)은 lockMayRemain 목록으로 알린다 */
  async function unlockJournalFiles(j, unlock, guard = () => {}, authorize = null) {
    let pending = false, changed = false;
    const targets = lockTargetsOf(j);
    const lockMayRemain = [];
    if (typeof unlock !== 'function') return targets.length > 0 ? {pending: true, changed: false, lockMayRemain} : {pending, changed, lockMayRemain};
    for (const t of targets) {
      if (authorize) await authorize();
      guard();
      const r = await tryUnlockFile(unlock, t.file, t.stat);
      if (r.resolved) {
        if (j[t.key] !== false) { j[t.key] = false; changed = true; }
        if (r.skippedMissingCtime) lockMayRemain.push({path: t.file, code: 'LOCK_CTIME_MISSING'});
      } else pending = true;
    }
    return {pending, changed, lockMayRemain};
  }
  const stripBroken = j => { const {broken, ...rest} = j; return rest; };
  /* committed: index.json에만 exportedEvents(runId당 1회, 처음 committedAt)와 내보냄 완료 해시 쌍을 반영한 뒤 저널 · 스테이지를 지운다.
     원장 쓰기가 실패하면 저널을 그대로 두고 EXPORT_COMMITTED_METRICS_PENDING.
     staging · closing: 고객 파일은 지우지 않고 후보를 notices(또는 collect)로 옮긴 뒤 저널 · 스테이지를 지운다.
     clearImmutable(macOS): 저널을 정리하기 전에, 저널이 잠갔다고 적은 파일(*Locked === true)의 UF_IMMUTABLE을 (dev, ino, ctimeSec, ctimeNsec)
     4항목이 정확히 같은 고객 파일에서만 푼다(지우지 않는다). ctime이 없어 건너뛴 파일은 안내 행에 lockMayRemain: true로 남긴다.
     authorize(선택, 비동기): 살아 있지 않은 저널을 찾았을 때와 파일 하나를 풀기 직전마다 불러 권한이 없으면 던지게 한다. 하나라도 풀었는지 확정하지 못하면(권한 · 볼륨 분리 등) 원장 반영 · 안내 병합만 끝내고
     그 사실(metricsRecorded · noticesMerged)과 남은 *Locked를 저널에 적어 보존한 채 { state: 'unlock_pending' }를 돌려준다.
     주지 않으면(undefined) 가게 저장소를 만들 때 받은 기본값을 쓴다 */
  async function recoverJournalLocked(hash, storeId, runId, {index, guard = () => {}, authorize = null, collect = null, skipLive = null, clearImmutable = undefined} = {}) {
    const j = await readJournal(hash, storeId, runId);
    if (!j) return {state: 'none'};
    if (skipLive && skipLive(j)) return {state: 'live'};
    if (authorize) await authorize();
    if (j.broken) { guard(); await removeFile(runSegs(hash, storeId, runId), JOURNAL_FILE); await removeTree([...runSegs(hash, storeId, runId), 'export-stage']); return {state: 'broken'}; }
    const unlock = clearImmutable === undefined ? defaultClearImmutable : clearImmutable;
    const {pending, lockMayRemain} = await unlockJournalFiles(j, unlock, guard, authorize);
    const mayRemain = lockMayRemain.length ? {lockMayRemain} : {};
    const keep = async () => {
      guard();
      await writeAtomic(runSegs(hash, storeId, runId), JOURNAL_FILE, JSON.stringify(stripBroken(j)), guard);
    };
    if (j.phase === 'committed') {
      let idx = index || null;
      if (j.metricsRecorded !== true || lockMayRemain.length) {
        idx = idx || await readIndex(hash, storeId);
        if (j.metricsRecorded !== true) {
          recordExported(idx, {runId, at: Number.isFinite(j.committedAt) ? j.committedAt : now()});
          const row = idx.runs.find(r => r.runId === runId);
          if (row && SHA.test(j.mp4Sha256 || '') && SHA.test(j.manifestSha256 || '')) { row.exportedMp4Sha256 = j.mp4Sha256; row.exportedManifestSha256 = j.manifestSha256; }
        }
        mergeNotices(idx, lockNoticesOf(flagLockNotices(journalCandidates(j), lockMayRemain), {completed: true}));
        try { await writeIndex(hash, storeId, idx, guard); } catch (e) {
          if (['SHORTFORM_WIPED', 'AUTH_CHANGED'].includes(e?.code)) throw e;
          throw fail('EXPORT_COMMITTED_METRICS_PENDING');
        }
      }
      guard();
      await removeTree([...runSegs(hash, storeId, runId), 'export-stage']);
      if (pending) {
        j.metricsRecorded = true;
        await keep();
        return {state: 'unlock_pending', phase: 'committed', committed: true, ...(idx ? {index: idx} : {}), ...mayRemain};
      }
      await removeFile(runSegs(hash, storeId, runId), JOURNAL_FILE);
      return {state: 'committed', phase: 'committed', committed: true, ...(idx ? {index: idx} : {}), ...mayRemain};
    }
    const cands = flagLockNotices(journalCandidates(j), lockMayRemain);
    let touched = null;
    // 안내를 이미 병합했어도 이번에 새로 알게 된 「잠금이 남았을 수 있음」은 원장에 더한다
    if (j.noticesMerged !== true || lockMayRemain.length) {
      if (collect) collect.push(...cands);
      else {
        const idx = touched = index || await readIndex(hash, storeId);
        mergeNotices(idx, j.noticesMerged !== true ? cands : lockNoticesOf(cands));
        try { await writeIndex(hash, storeId, idx, guard); } catch (e) {
          if (e?.code !== 'ENOSPC') throw e;
          // 공간 부족: 저널은 그대로 두고 앱 안 사본(export-stage)부터 지워 자리를 만든 뒤 원장 쓰기를 한 번 더 한다
          guard();
          await removeTree([...runSegs(hash, storeId, runId), 'export-stage']);
          await writeIndex(hash, storeId, idx, guard);
        }
        if (index && idx !== index) Object.assign(index, idx);
      }
    }
    guard();
    await removeTree([...runSegs(hash, storeId, runId), 'export-stage']);
    if (pending) {
      // collect(통째 삭제의 수집)는 원장에 병합하지 않으므로 다음 복구가 다시 안내하게 둔다
      if (!collect) j.noticesMerged = true;
      await keep();
      return {state: 'unlock_pending', phase: j.phase, candidates: cands, ...(touched ? {index: touched} : {}), ...mayRemain};
    }
    const dropJournal = () => removeFile(runSegs(hash, storeId, runId), JOURNAL_FILE);
    if (collect) return {state: 'staging', phase: j.phase, candidates: cands, ...(touched ? {index: touched} : {}), ...mayRemain, dropJournal};
    await dropJournal();
    return {state: 'staging', phase: j.phase, candidates: cands, ...(touched ? {index: touched} : {}), ...mayRemain};
  }
  /* 초안 저널 복구: 잠갔다고 적은 초안 파일(draftLocked === true)의 불변 플래그를 풀고, 미완성 초안을 안내로 남긴 뒤 저널을 지운다.
     해시 · 경로 식별값 · 잠금 확인 · 닫기까지 끝낸 초안(draftCommitted === true)은 정상 저장본이므로 미완성 안내 없이 잠금만 푼다.
     닫는 중에 멈춘 초안(draftClosing)은 닫기 결과를 모르므로 미완성으로 안내한다.
     풀었는지 확정하지 못하면 안내 병합만 끝내고(noticesMerged) 저널을 보존해 { state: 'unlock_pending' } */
  async function recoverDraftJournalLocked(hash, storeId, runId, {index, guard = () => {}, authorize = null, collect = null, skipLive = null, clearImmutable = undefined} = {}) {
    const j = await readDraftJournal(hash, storeId, runId);
    if (!j) return {state: 'none'};
    if (skipLive && skipLive(j)) return {state: 'live'};
    if (authorize) await authorize();
    if (j.broken) { guard(); await removeFile(runSegs(hash, storeId, runId), DRAFT_JOURNAL_FILE); return {state: 'broken'}; }
    const unlock = clearImmutable === undefined ? defaultClearImmutable : clearImmutable;
    const {pending, lockMayRemain} = await unlockJournalFiles(j, unlock, guard, authorize);
    const mayRemain = lockMayRemain.length ? {lockMayRemain} : {};
    const done = j.draftCommitted === true;
    const all = flagLockNotices(journalCandidates({draftPath: j.draftPath, draftCreated: j.draftCreated, draftStat: j.draftStat}), lockMayRemain);
    const cands = done ? [] : all;
    // 완성된 초안도 잠금을 자동으로 풀지 못하고 넘어갔으면 그 사실만 완성본 안내로 남긴다
    const merge = j.noticesMerged !== true && !done ? all : lockNoticesOf(all, {completed: done});
    let touched = null;
    if (merge.length) {
      if (collect) collect.push(...merge);
      else {
        const idx = touched = index || await readIndex(hash, storeId);
        mergeNotices(idx, merge);
        await writeIndex(hash, storeId, idx, guard);
        if (index && idx !== index) Object.assign(index, idx);
      }
    }
    guard();
    if (pending) {
      if (!collect) j.noticesMerged = true;
      await writeAtomic(runSegs(hash, storeId, runId), DRAFT_JOURNAL_FILE, JSON.stringify(stripBroken(j)), guard);
      return {state: 'unlock_pending', phase: 'draft', candidates: cands, ...(done ? {committed: true} : {}), ...(touched ? {index: touched} : {}), ...mayRemain};
    }
    await removeFile(runSegs(hash, storeId, runId), DRAFT_JOURNAL_FILE);
    return {state: 'draft', phase: 'draft', candidates: cands, ...(done ? {committed: true} : {}), ...(touched ? {index: touched} : {}), ...mayRemain};
  }
  /* 영상 · 초안 저널을 함께 복구한다. 어느 쪽이 있든 돌려주는 모양은 늘 같다:
     { state, phase, candidates(영상 + 초안), committed, lockMayRemain(영상 + 초안), draft(초안 쪽 결과), index(마지막으로 갱신한 원장 또는 null) }.
     state · phase · committed는 영상 저널이 있으면 영상, 없으면 초안을 따르고, 어느 한쪽이라도 잠금을 못 풀었으면 state는 'unlock_pending'이다.
     영상 복구가 갱신한 원장을 초안 복구에 이어 넘겨, 돌려주는 index가 디스크보다 낡지 않게 한다 */
  async function recoverAllJournalsLocked(hash, storeId, runId, opts = {}) {
    const {skipLive = null, skipLiveDraft = skipLive, ...rest} = opts;
    const video = await recoverJournalLocked(hash, storeId, runId, {...rest, skipLive});
    const draft = await recoverDraftJournalLocked(hash, storeId, runId, {...rest, ...(video.index ? {index: video.index} : {}), skipLive: skipLiveDraft});
    if (video.dropJournal) await video.dropJournal();
    const lead = video.state !== 'none' ? video : draft;
    return {
      state: video.state === 'unlock_pending' || draft.state === 'unlock_pending' ? 'unlock_pending' : lead.state,
      phase: lead.phase ?? null,
      candidates: [...(video.candidates || []), ...(draft.candidates || [])],
      committed: lead.committed === true,
      lockMayRemain: [...(video.lockMayRemain || []), ...(draft.lockMayRemain || [])],
      draft,
      index: draft.index || video.index || rest.index || null,
    };
  }
  /* ── 풀지 못한 잠금 기록(pendingUnlocks) ── */
  /* items([{ path, stat }])를 원장의 pendingUnlocks에 더한다(같은 경로 · 같은 (dev, ino)는 하나). 바뀌었으면 true */
  function mergePendingUnlocks(index, items) {
    const before = JSON.stringify(index.pendingUnlocks || []);
    const merged = cleanPendingUnlocks([...(index.pendingUnlocks || []), ...(Array.isArray(items) ? items : []).map(it => ({...it, since: Number.isFinite(it?.since) ? it.since : now()}))]);
    if (merged.length) index.pendingUnlocks = merged; else delete index.pendingUnlocks;
    return JSON.stringify(index.pendingUnlocks || []) !== before;
  }
  /* 차례 안에서 부른다. 원장의 pendingUnlocks마다 (dev, ino, ctimeSec, ctimeNsec)가 같은 파일의 잠금을 다시 풀어 보고, 확정된 것(resolved)만 뺀다.
     드라이브가 다시 연결되거나 권한이 돌아오면 여기서 저절로 풀린다. ctime이 없어 자동으로 풀 수 없는 기록은 빼면서
     안내 행(lockMayRemain: true)으로 옮겨 사라지지 않게 한다. 바뀌었으면 원장을 쓴다 */
  async function drainPendingUnlocks(hash, storeId, {clearImmutable = undefined, guard = () => {}, authorize = null, index = null} = {}) {
    const unlock = clearImmutable === undefined ? defaultClearImmutable : clearImmutable;
    const idx = index || await readIndexOrNull(hash, storeId);
    const list = idx?.pendingUnlocks || [];
    if (!idx || !list.length || typeof unlock !== 'function') return {resolved: 0, left: list.length, changed: false};
    const left = [];
    let resolved = 0;
    for (const it of list) {
      if (authorize) await authorize();
      guard();
      const r = await tryUnlockFile(unlock, it.path, it.stat);
      if (r.resolved) resolved += 1; else left.push(it);
      if (r.skippedMissingCtime) mergeNotices(idx, [{path: it.path, created: true, stat: it.stat, lockMayRemain: true, lockCode: 'LOCK_CTIME_MISSING', ...(it.committed === true ? {completed: true} : {})}]);
    }
    if (!resolved) return {resolved, left: left.length, changed: false};
    if (left.length) idx.pendingUnlocks = left; else delete idx.pendingUnlocks;
    guard();
    await writeIndex(hash, storeId, idx, guard);
    return {resolved, left: left.length, changed: true, index: idx};
  }
  /* 차례 안에서 부른다. 잠금이 남았을 수 있다는 안내(lockMayRemain) 행마다 macOS 불변 플래그를 읽기 전용으로 다시 본다(isImmutable).
     - 같은 파일에서 잠금이 풀렸으면(unlocked): 완성본 행은 안내를 지우고, 미완성 행은 잠금 표시만 떼고 미완성 안내는 남긴다.
     - 완성본 행의 파일이 같은 볼륨 같은 부모 폴더에서 사라졌거나 다른 파일로 바뀌었으면(missing · mismatch) 안내를 지운다.
     - 그 밖(아직 잠김 · 조회 오류 · 링크 · 부모 폴더 식별값 없음 · 다른 볼륨이나 폴더)은 그대로 둔다(fail-closed).
     바뀌었으면 원장을 쓴다. 판본(rev)은 올리지 않는다 */
  async function reconcileLockNotices(hash, storeId, {isImmutable = undefined, guard = () => {}, authorize = null, index = null} = {}) {
    const check = isImmutable === undefined ? defaultIsImmutable : isImmutable;
    if (typeof check !== 'function') return {changed: false, cleared: 0};
    const idx = index || await readIndexOrNull(hash, storeId);
    if (!idx || !Array.isArray(idx.unfinishedExportNotices) || !idx.unfinishedExportNotices.length) return {changed: false, cleared: 0};
    let changed = false, cleared = 0;
    const keep = [];
    for (const n of idx.unfinishedExportNotices) {
      if (!(n.lockMayRemain === true && isObj(n.stat) && devKey(n.stat.dev) !== '' && devKey(n.stat.ino) !== '')) { keep.push(n); continue; }
      if (authorize) await authorize();
      guard();
      let r;
      try { r = await check(n.path, n.stat); } catch { r = null; }
      if (r?.ok === true && r.state === 'unlocked') {
        changed = true; cleared += 1;
        if (n.completed === true) continue;
        delete n.lockMayRemain; delete n.lockCode;
        keep.push(n);
        continue;
      }
      // 부모 칸 둘(parentDev · parentIno)이 모두 있고 둘 다 맞을 때만 같은 볼륨 같은 폴더로 확정한다
      const sameFolder = r?.ok === true && n.stat.parentDev != null && n.stat.parentIno != null && !parentMismatch(r, n.stat);
      if (sameFolder && (r.state === 'missing' || r.state === 'mismatch') && n.completed === true) {
        changed = true; cleared += 1;
        continue;
      }
      // 미완성 행인데 같은 폴더에서 다른 파일로 바뀌었으면 잠금 표시만 뗀다(다른 파일의 잠금을 풀라고 안내하지 않는다)
      if (sameFolder && r.state === 'mismatch' && n.completed !== true) {
        changed = true; cleared += 1;
        delete n.lockMayRemain; delete n.lockCode;
        keep.push(n);
        continue;
      }
      keep.push(n);
    }
    if (!changed) return {changed: false, cleared: 0};
    idx.unfinishedExportNotices = keep;
    if (authorize) await authorize();
    guard();
    await writeIndex(hash, storeId, idx, guard);
    return {changed: true, cleared, index: idx};
  }
  /* 차례 안에서 부른다. 사용자가 닫은 안내 한 줄(noticeId)을 원장에서 뺀다. 가게 폴더가 없으면 만들지 않는다.
     잠금 해제 대기(pendingUnlocks)는 건드리지 않고(드라이브가 다시 연결되면 저절로 푼다), 판본(rev)도 올리지 않는다(지우기 확인 열쇠를 무효로 하지 않는다).
     remember(idx, res)를 주면 같은 원장 쓰기에 멱등 답을 함께 남긴다 */
  async function dismissNoticeLocked(hash, storeId, noticeId, {guard = () => {}, authorize = null, remember = null} = {}) {
    guard();
    if (authorize) await authorize();
    guard();
    if (!(await existingDir(storeSegs(hash, storeId)))) return {ok: true, dismissed: false};
    const idx = rollIndex(await readIndex(hash, storeId));
    const before = idx.unfinishedExportNotices.length;
    idx.unfinishedExportNotices = idx.unfinishedExportNotices.filter(n => noticeIdOf(n) !== noticeId);
    const removed = before - idx.unfinishedExportNotices.length;
    const res = {ok: true, dismissed: removed > 0};
    if (typeof remember === 'function') remember(idx, res);
    if (removed > 0 || typeof remember === 'function') {
      if (authorize) await authorize();
      guard();
      await writeIndex(hash, storeId, idx, guard);
    }
    return res;
  }
  /* 차례 안에서 부른다. 잠금을 아직 못 푼 채(unlock_pending) 남은 저널(영상 또는 draft: true면 초안)을 새 저장의 길에서 치운다:
     남은 *Locked 파일은 원장 pendingUnlocks로, staging · draft의 안내 후보는(아직 병합 전이면) unfinishedExportNotices로,
     committed의 내보냄 기록은(아직이면) 원장에 함께 원자 기록한 뒤에만 저널을 지운다. 원장 쓰기가 실패하면 저널을 그대로 두고 던진다 */
  async function deferPendingUnlockJournal(hash, storeId, runId, {guard = () => {}, draft = false, index = null} = {}) {
    const j = draft ? await readDraftJournal(hash, storeId, runId) : await readJournal(hash, storeId, runId);
    if (!j || j.broken) return {state: 'none', moved: 0};
    const targets = lockTargetsOf(j);
    const idx = index || await readIndex(hash, storeId);
    // 확정까지 끝난 저장(committed 영상 · draftCommitted 초안)의 파일은 완성본이다(통째 삭제가 미완성으로 안내하지 않는다)
    const committed = j.phase === 'committed' || j.draftCommitted === true;
    mergePendingUnlocks(idx, targets.map(t => ({path: t.file, stat: t.stat, committed})));
    if (j.phase === 'committed') {
      if (j.metricsRecorded !== true) {
        recordExported(idx, {runId, at: Number.isFinite(j.committedAt) ? j.committedAt : now()});
        const row = idx.runs.find(r => r.runId === runId);
        if (row && SHA.test(j.mp4Sha256 || '') && SHA.test(j.manifestSha256 || '')) { row.exportedMp4Sha256 = j.mp4Sha256; row.exportedManifestSha256 = j.manifestSha256; }
      }
    } else if (j.noticesMerged !== true && j.draftCommitted !== true) {
      mergeNotices(idx, draft ? journalCandidates({draftPath: j.draftPath, draftCreated: j.draftCreated, draftStat: j.draftStat}) : journalCandidates(j));
    }
    guard();
    await writeIndex(hash, storeId, idx, guard);
    guard();
    await removeFile(runSegs(hash, storeId, runId), draft ? DRAFT_JOURNAL_FILE : JOURNAL_FILE);
    if (!draft) await removeTree([...runSegs(hash, storeId, runId), 'export-stage']);
    return {state: 'deferred', moved: targets.length, index: idx};
  }
  /* 통째 삭제 응답: 잠금을 풀었는지 확정하지 못한 경로(unresolved: [{ path, code }])의 보존 항목에 lockMayRemain을 단다.
     드라이브가 분리돼 보존 대조에서 빠진 경로도 「확인할 수 없는 파일」로 더해 알린다 */
  /* rowSources(행 → 원본 후보, WeakMap)를 주면 식별값을 아는 잠금(u.stat)은 같은 경로 · 같은 (dev, ino)이거나 원본 식별값을 모르는 행에만 단다.
     맞는 행이 없으면(같은 경로에 다른 볼륨의 행만 있으면) 그 행에 잘못 달지 않고 새 「소유 미확인」 행으로 더한다.
     식별값 없는 잠금({ path, code })은 같은 경로의 행 중 isUnlocked(행, 원본)가 참이 아닌(방금 풀림을 확인하지 않은) 행 모두에 단다(없으면 새 행). outSources(WeakMap)를 주면 복제 행 · 새 행의 원본을 이어 적는다 */
  function markLockMayRemain(preserved, unresolved, {rowSources = null, outSources = null, isUnlocked = null} = {}) {
    const linked = rowSources instanceof WeakMap, record = outSources instanceof WeakMap;
    const origin = new Map();
    const out = (Array.isArray(preserved) ? preserved : []).map(p => {
      const copy = {...p};
      if (linked && rowSources.has(p)) { origin.set(copy, rowSources.get(p)); if (record) outSources.set(copy, rowSources.get(p)); }
      return copy;
    });
    for (const u of Array.isArray(unresolved) ? unresolved : []) {
      if (!isObj(u) || typeof u.path !== 'string' || !path.isAbsolute(u.path)) continue;
      const key = noticeKey(u.path);
      const samePath = out.filter(p => typeof p.path === 'string' && noticeKey(p.path) === key);
      const rows = validIdentity(u.stat)
        ? samePath.filter(p => { const st = origin.get(p)?.stat; return !validIdentity(st) || sameDevIno(st, u.stat); })
        : samePath.filter(p => !(typeof isUnlocked === 'function' && isUnlocked(p, origin.get(p))));
      if (!rows.length) {
        const row = {path: u.path, classification: 'ownership_unconfirmed', suggestedName: retryName(u.path)};
        out.push(row);
        origin.set(row, u);
        if (record) outSources.set(row, u);
        rows.push(row);
      }
      for (const row of rows) {
        row.lockMayRemain = true;
        if (typeof u.code === 'string' && u.code) row.unlockPendingReason = u.code;
      }
    }
    return out;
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
      let j, d;
      try { j = await readJournal(hash, storeId, runId); d = await readDraftJournal(hash, storeId, runId); } catch { continue; } // 읽지 못한 저널은 지키고 다음에 다시 본다
      if (j || d) continue;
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
  async function trimStore(hash, storeId, {guard, authorize = null, lockedRuns, liveJournal, needBytes, state, recover = true, allowUnexported = true, clearImmutable = undefined}) {
    if (!(await existingDir(storeSegs(hash, storeId)))) return;
    const other = async () => { if (authorize && state.countStore !== storeId) await authorize(); };
    if (recover) {
      // 1. 저널을 먼저 복구한다(중단된 staging은 안내로, committed는 원장으로). 지금 부팅에서 잠금을 쥔 실행은 건드리지 않는다
      for (const runId of await listRunDirs(hash, storeId)) {
        if (lockedRuns.has(runId)) continue;
        try { await recoverJournalLocked(hash, storeId, runId, {guard, authorize, clearImmutable, skipLive: liveJournal ? j => liveJournal(runId, j, storeId) : null}); } catch (e) { if (!['EXPORT_COMMITTED_METRICS_PENDING', 'STORAGE', 'ENOSPC'].includes(e?.code)) throw e; }
        try { await recoverDraftJournalLocked(hash, storeId, runId, {guard, authorize, clearImmutable, skipLive: liveJournal ? j => liveJournal(runId, j, storeId) : null}); } catch (e) { if (!['STORAGE', 'ENOSPC', 'BROKEN'].includes(e?.code)) throw e; }
        await other();
        await reclaimOrphanStages(hash, storeId, runId, guard);
      }
      // 원장에 없는 실행 폴더 · 남은 자산 파일 · 반입 임시 폴더
      await other();
      await reclaimOrphanRuns(hash, storeId, {guard, lockedRuns, state});
      await other();
      try { await sweepOrphanAssets(hash, storeId, {guard}); } catch (e) { if (!['STORAGE', 'BROKEN', 'ENOSPC'].includes(e?.code)) throw e; }
      // 1단계에서 거둔 만큼을 반영해 2단계 후보를 고른다
      state.bytes = await memberBytes(hash);
    }
    if (!needBytes() && state.countStore !== storeId) return;
    // 2. 정리 후보를 다시 센다. 아직 반영되지 않은 저널이 남은(또는 읽지 못한) 실행은 지우지 않는다
    const idx = await readIndex(hash, storeId);
    const journalLeft = new Set();
    for (const r of idx.runs) {
      try { if ((await readJournal(hash, storeId, r.runId)) || (await readDraftJournal(hash, storeId, r.runId))) journalLeft.add(r.runId); } catch { journalLeft.add(r.runId); }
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
    if (authorize) await authorize();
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
     2패스: 그래도 모자랄 때만(또는 이 가게가 20건을 넘을 때) 내보내지 않은 완성본을 이 가게부터 거둔다(가게마다 가장 최근 것은 지킨다)
     liveJournal(runId, j, storeId): 지금 저장 중인(살아 있는) 영상 · 초안 저널인지. 세 번째 인자로 가게를 받아 다른 가게를 정리할 때도
     그 가게에서 진행 중인 저장의 저널을 복구(잠금 해제 · 삭제)하지 않는다. lockedRunsOf(storeId): 그 가게에서 잠긴 실행(없으면 lockedRuns)
     canAccessStore(storeId): 지금 회원이 그 다른 가게의 부서 권한을 아직 가졌는지(동기 · 비동기). 권한이 없거나 확인이 실패한 가게는
     원장 · 저널 · 실행 폴더 · 고객 파일 잠금 어느 것도 건드리지 않고 통째로 건너뛴다. 저널을 복구하기 직전 · 파일 잠금을 풀기 직전 ·
     실행을 지우기 직전에도 다시 묻고, 그 사이 회수됐으면 그 가게의 남은 정리를 멈춘다 */
  async function enforceLimits(hash, storeId, {guard = () => {}, lockedRuns = new Set(), lockedRunsOf = null, liveJournal = null, neededBytes = 0, canAccessStore = null} = {}) {
    const need = Number.isSafeInteger(neededBytes) && neededBytes > 0 ? neededBytes : 0;
    const state = {bytes: 0, dropped: [], leftover: [], countStore: storeId};
    state.bytes = await memberBytes(hash);
    const needBytes = () => state.bytes + need > lim.memberBytes;
    const accessible = async sid => { if (typeof canAccessStore !== 'function') return true; try { return (await canAccessStore(sid)) === true; } catch { return false; } };
    const authorizeFor = sid => (typeof canAccessStore === 'function' ? async () => { if (!(await accessible(sid))) { guard(); throw fail('NOT_ALLOWED'); } } : null);
    const base = {guard, authorize: authorizeFor(storeId), lockedRuns, liveJournal, needBytes, state};
    /* 다른 가게 정리: 지우는 중인 가게는 건너뛰고, 그 가게만의 깨진 원장 · 저장 오류(BROKEN · STORAGE)도 그 가게만 건너뛴다 */
    const otherState = {...state, countStore: null, get bytes() { return state.bytes; }, set bytes(v) { state.bytes = v; }};
    async function trimOther(other, opts) {
      let tok;
      try { tok = startWipeEpoch(hash, other); } catch { return; }
      const release = beginMutation(hash, other, 'enforceLimits');
      try {
        const g = () => { guard(); checkEpoch(tok); };
        const otherLocked = typeof lockedRunsOf === 'function' ? lockedRunsOf(other) : lockedRuns;
        const otherLive = typeof liveJournal === 'function' ? (runId, j) => liveJournal(runId, j, other) : null;
        if (typeof canAccessStore !== 'function' || !(await accessible(other))) return;
        g();
        await trimStore(hash, other, {guard: g, authorize: authorizeFor(other), lockedRuns: otherLocked instanceof Set ? otherLocked : new Set(), liveJournal: otherLive, needBytes, state: otherState, ...opts});
      } catch (e) {
        // 이 작업 자체의 세대 · 로그인이 바뀌었으면 그대로 던진다
        let mine = true;
        try { guard(); } catch { mine = false; }
        if (!mine) throw e;
        if (e?.code === 'SHORTFORM_WIPED' && !epochCurrent(tok)) return;
        // 정리하는 사이 그 가게의 권한이 회수됐으면(NOT_ALLOWED) 그 가게만 멈춘다. 지우기로 세어 둔 만큼 실제로는 줄지 않았을 수 있어 크기를 다시 잰다
        if (['BROKEN', 'STORAGE', 'NOT_ALLOWED'].includes(e?.code)) { state.bytes = await memberBytes(hash).catch(() => state.bytes); return; }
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
    classifyCandidates, groupCandidates, mergeCandidatePair, journalCandidates, mergeNotices, mergePendingUnlocks, drainPendingUnlocks, reconcileLockNotices, dismissNoticeLocked, noticeIdOf, deferPendingUnlockJournal, markLockMayRemain, readJournal, recoverJournalLocked, readDraftJournal, recoverDraftJournalLocked, recoverAllJournalsLocked, listRunDirs, reclaimOrphanStages, reclaimOrphanRuns, sweepOrphanAssets, enforceLimits, exportedNow, hashRegular, readIndexOrNull};
}

module.exports = {createShortformStore, memberHashOf, storeIdOf, newId, canonical, sha256, inspectImage, checkImage, inspectAudio, checkDeclaration, aiYes, realisticYes,
  sameDevIno, devKey, noticeIdOf, insideOf, segmentDigest, tryUnlockFile, lockTargetsOf, lockStatOf, withLockCtime, JOURNAL_FILE, DRAFT_JOURNAL_FILE, MANAGED_SEGMENT_DIGESTS, ROOT_NAME, COMPARTMENT, ID, STORE_ID, SHA, KINDS, KIND_DIR, ASSET_EXTS, ORPHAN_FILE, WORK_IMPORT, LIMITS, TERMINAL, ROLLING_DAYS,
  SENSITIVITY_DEFAULT, CONFIRM_TTL, dateOf, shiftDays, fail};
