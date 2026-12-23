'use strict';
// 시험 전용: shortform-maclock(순수 C 도우미)와 같은 줄 약속을 흉내 내는 Node 워커.
// 실제 macOS UF_IMMUTABLE은 없으므로, 불변 플래그를 상태 파일(argv[2]/flags.json, 「dev:ino」 → 1)에 적어 워커가 죽어도 남게 한다.
// argv[3]의 모드: 'normal' · 'novolume'(openParent가 EXPORT_VOLUME_UNSUPPORTED) · 'noflag'(잠금이 실제로 걸리지 않아 EXPORT_VOLUME_UNSUPPORTED) · 'silent'(준비 신호 없음)
// C 도우미와 같게:
//  - openParent는 시스템 뿌리 링크(/tmp · /var · /etc → /private/..., 그 자리가 실제로 있는 macOS에서만)를 먼저 정규화하고,
//    뿌리부터 한 성분씩 lstat으로 내려가 중간 · 마지막 성분이 링크면 ELOOP, . · ..면 EINVAL이다.
//  - 잠근 직후 (dev, ino, size, mtime, ctime)을 기억하고, readSha 앞뒤 · verifyLocked · close 직전에 상태 파일의 플래그와 함께 대조해
//    누가 풀었거나(플래그가 빠짐) 풀었다 다시 걸었거나(ctime이 바뀜) 바꿨으면 LOCK_BROKEN이다.
//  - argv[2]/control.json의 {"closeFail": "EIO"}가 있으면 close의 불변 플래그 해제가 그 코드로 실패한다(플래그는 남는다).
//    {"clearFail": "EACCES"}가 있으면 clearImmutable이 그 코드로 실패한다(권한 · 볼륨 오류 흉내).
//    closeFail은 closeAll에도 걸린다: 잠근 핸들의 플래그를 남기고 { ok: false, code, failed: N }으로 답한다.
//  - writeFile · writeBytes는 잠근 직후의 ctime(ctimeSec · ctimeNsec)을 돌려준다. clearImmutable은 C와 같게 인자 넷
//    (경로, dev, ino, ctimeSec, ctimeNsec 가운데 경로 뒤 넷)이 모두 있어야 하고(없거나 꼴이 틀리면 EINVAL), 지금 파일의
//    (dev, ino, ctime)이 모두 같을 때만 푼다(사용자가 다시 잠금 · chmod 등으로 ctime이 바뀌면 IDENTITY_MISMATCH).
//    openParent와 같게 경로의 조상 · 자기 자신이 링크면(시스템 뿌리 링크 정규화 뒤) ELOOP으로 거절한다.
//    ENOENT · IDENTITY_MISMATCH 답에는 파일을 찾은 부모 폴더의 (dev, ino)를 parentDev · parentIno로 싣는다(부모 폴더가 없으면 빠진다).
//  - 쓰기가 끝나 잠그려는데 이미 불변 플래그가 걸려 있으면(사용자가 먼저 Finder에서 잠금) EPERM이고 도우미 잠금으로 기록하지 않는다.
//  - flags.json 갱신은 잠금 파일(flags.json.lock, O_EXCL)을 쥔 채 읽고 → 키 하나만 바꾸고 → 임시 파일 이름 바꾸기로 원자 저장한다
//    (두 워커가 동시에 서로 다른 파일을 잠가도 서로의 플래그를 덮어쓰지 않는다).
//  - create는 열린 부모 폴더 기준으로 만든다(리눅스 /proc/self/fd = F_GETPATH, 없으면 같은 (dev, ino)의 폴더를 연 자리 · 형제에서 찾는다)
//    그리고 실제로 만든 경로를 finalPath(base64)로 돌려준다. control.json {"maxHandles": N}이면 핸들 표가 찼을 때 만들기 전에 EMFILE이다.
//  - close · closeAll · 입력 끝 · 신호는 잠근 그대로인(intact) 핸들의 플래그만 푼다. 밖에서 풀었다 다시 건 잠금은 건드리지 않고
//    close는 LOCK_BROKEN, closeAll은 failed에 센다. {"closeFdFail": "EIO"}면 플래그를 푼 뒤 닫기 자체가 그 코드로 실패한다.
//  - {"lockFail": "EPERM"}이면 쓰기 뒤 잠금(fchflags)이 그 errno로 실패한다(볼륨 미지원 EXPORT_VOLUME_UNSUPPORTED와 구별).
//  - isImmutable은 C와 같게 인자 셋(경로, dev, ino)만 받는 읽기 전용 재조회다. 부모 폴더가 없으면 missing(부모 칸 없음),
//    파일이 없으면 missing, 다른 파일이면 mismatch(둘 다 부모 폴더의 parentDev · parentIno를 싣는다), 링크면 ELOOP,
//    같은 일반 파일이면 상태 파일의 플래그로 locked · unlocked다. control.json {"probeFail": "EACCES"}면 그 코드로 실패한다.
//    파일 조회 전후로 부모 폴더 (dev, ino)를 다시 대조해(1회 재시도) 그래도 바뀌었으면 EAGAIN이다(옛 부모 식별값과 새 폴더의 파일 상태를 섞지 않는다).
//  - argv[2]/ctime-bump.json({"dev:ino": "나노초"})은 그 파일의 ctime만 그만큼 늦춰 보이게 한다(mtime은 그대로: ctime 단독 대조 시험용).
//  - 잠근 직후 링크 수(nlink)도 스냅샷에 넣어 정확히 같은지 본다.
// 이 워커도 파일을 지우는 호출이 없다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const stateDir = process.argv[2];
const mode = process.argv[3] || 'normal';
const flagsFile = path.join(stateDir, 'flags.json');
const controlFile = path.join(stateDir, 'control.json');
const readControl = () => { try { return JSON.parse(fs.readFileSync(controlFile, 'utf8')); } catch { return {}; } };
const lockFile = flagsFile + '.lock';
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/* Windows에서 다른 워커가 같은 파일을 지우거나 이름을 바꾸는 순간과 겹치면 나는 오류. 잠깐 뒤 다시 한다 */
const BUSY = new Set(['EPERM', 'EBUSY', 'EACCES']);
/* 아직 없을 때(ENOENT)만 빈 표다. 손상된 JSON · 읽기 오류는 던진다: 빈 표로 보고 다시 저장하면 다른 파일의 잠금이 사라진다 */
function readFlags() {
  for (let i = 0; ; i++) {
    let text;
    try { text = fs.readFileSync(flagsFile, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') return {};
      if (i < 50 && BUSY.has(e.code)) { pause(2); continue; }
      throw e;
    }
    const flags = JSON.parse(text);
    if (!flags || typeof flags !== 'object' || Array.isArray(flags)) throw new Error('flags.json is not an object');
    return flags;
  }
}
/* flags.json을 잠금 파일을 쥔 채 읽고 → fn으로 바꾸고 → 원자 저장한다(키 단위 머지) */
function updateFlags(fn) {
  let fd = null;
  for (let i = 0; i < 2000 && fd === null; i++) {
    try { fd = fs.openSync(lockFile, 'wx'); } catch (e) {
      if (e.code !== 'EEXIST' && !BUSY.has(e.code)) throw e;
      // 죽은 워커가 남긴 오래된 잠금 파일은 넘겨받는다
      try { if (Date.now() - fs.statSync(lockFile).mtimeMs > 5000) fs.rmSync(lockFile, {force: true}); } catch { /* 무시 */ }
      pause(2);
    }
  }
  if (fd === null) throw Object.assign(new Error('flags lock timeout'), {code: 'EIO'});
  try {
    const flags = readFlags();
    const out = fn(flags);
    const tmpFile = flagsFile + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmpFile, JSON.stringify(flags));
    for (let i = 0; ; i++) {
      try { fs.renameSync(tmpFile, flagsFile); break; } catch (e) {
        if (i < 50 && BUSY.has(e.code)) { pause(2); continue; }
        throw e;
      }
    }
    return out;
  } finally { fs.closeSync(fd); fs.rmSync(lockFile, {force: true}); }
}
const keyOf = st => String(st.dev) + ':' + String(st.ino);
const readBump = () => { try { return JSON.parse(fs.readFileSync(path.join(stateDir, 'ctime-bump.json'), 'utf8')); } catch { return {}; } };
/* 상태 파일의 ctime 늦춤(시험용)을 더한 ctime 나노초 */
const ctimeNsOf = st => { const b = readBump()[keyOf(st)]; return st.ctimeNs + (typeof b === 'string' && /^\d+$/.test(b) ? BigInt(b) : 0n); };
const handles = new Map();
let next = 1;
const unb64 = s => Buffer.from(s || '', 'base64');
const err = code => ({ok: false, code});
const LEAF_BAD = /[\\/:\u0000-\u001f]/;

/* 모두 풀고 닫는다(C의 release_all). 잠근 그대로인 핸들만 풀고, 밖에서 풀었다 다시 건(깨진) 잠금은 건드리지 않고 실패로 센다.
   keepLocked면 잠근 핸들의 플래그를 남긴다(해제 실패 흉내). closeFdFail이면 닫기 실패로 센다. 실패 수를 돌려준다 */
function unlockAll({keepLocked = false, closeFdFail = null} = {}) {
  let failed = 0;
  const release = [];
  for (const h of handles.values()) {
    if (h.locked) {
      if (!intact(h)) failed += 1;
      else if (keepLocked) failed += 1;
      else release.push(h.key);
    }
  }
  if (release.length) updateFlags(flags => { for (const k of release) delete flags[k]; });
  for (const h of handles.values()) {
    try { fs.closeSync(h.fd); } catch { /* 무시 */ }
    if (closeFdFail) failed += 1;
  }
  handles.clear();
  return failed;
}
const NS = 1000000000n;
const ctimeOf = st => { const c = ctimeNsOf(st); return {ctimeSec: String(c / NS), ctimeNsec: String(c % NS)}; };
function anyLink(p) {
  let cur = p;
  while (cur && cur !== path.dirname(cur)) {
    try { if (fs.lstatSync(cur).isSymbolicLink()) return true; } catch { return true; }
    cur = path.dirname(cur);
  }
  return false;
}
/* macOS 시스템 뿌리 링크만 실경로로 바꾼다(/private 자리가 실제로 있을 때만: 다른 OS의 시험에서는 그대로) */
function normalizeRootLink(p) {
  for (const root of ['/tmp', '/var', '/etc']) {
    if ((p === root || p.startsWith(root + '/')) && fs.existsSync('/private' + root)) return '/private' + p;
  }
  return p;
}
/* 뿌리부터 한 성분씩 내려가며 링크(ELOOP) · . · ..(EINVAL) · 없음 · 폴더 아님을 가린다 */
function walkNoFollow(p) {
  const {root} = path.parse(p);
  const parts = p.slice(root.length).split(/[\\/]+/).filter(Boolean);
  let cur = root;
  for (const seg of parts) {
    if (seg === '.' || seg === '..') return 'EINVAL';
    cur = path.join(cur, seg);
    let st;
    try { st = fs.lstatSync(cur); } catch (e) { return e.code || 'EIO'; }
    if (st.isSymbolicLink()) return 'ELOOP';
    if (!st.isDirectory()) return 'ENOTDIR';
  }
  return null;
}
/* 열린 부모 폴더 핸들의 지금 실제 경로(F_GETPATH 흉내). 리눅스는 /proc/self/fd, 그 밖은 연 자리 · 그 형제 가운데 같은 (dev, ino)인 폴더 */
function parentNow(parent) {
  try {
    const p = fs.readlinkSync('/proc/self/fd/' + parent.fd);
    if (path.isAbsolute(p) && !p.endsWith(' (deleted)')) return p;
  } catch { /* /proc가 없는 OS */ }
  const same = p => { try { const st = fs.lstatSync(p, {bigint: true}); return st.isDirectory() && String(st.dev) === parent.dev && String(st.ino) === parent.ino; } catch { return false; } };
  if (same(parent.dir)) return parent.dir;
  const up = path.dirname(parent.dir);
  try { for (const name of fs.readdirSync(up)) if (same(path.join(up, name))) return path.join(up, name); } catch { /* 무시 */ }
  return null;
}
const snapOf = st => ({dev: String(st.dev), ino: String(st.ino), size: String(st.size), nlink: String(st.nlink), mtimeNs: String(st.mtimeNs), ctimeNs: String(ctimeNsOf(st))});
function intact(h) {
  if (!h.locked || !h.snap) return false;
  if (!readFlags()[h.key]) return false;
  let st;
  try { st = fs.fstatSync(h.fd, {bigint: true}); } catch { return false; }
  // 잠근 직후의 링크 수 · 크기 · mtime · ctime과 정확히 같아야 한다
  return JSON.stringify(snapOf(st)) === JSON.stringify(h.snap);
}
function lockHandle(h) {
  if (mode === 'noflag') return err('EXPORT_VOLUME_UNSUPPORTED');
  const lockFail = readControl().lockFail;
  if (typeof lockFail === 'string' && lockFail) return err(lockFail);
  if (!updateFlags(flags => { if (flags[h.key]) return false; flags[h.key] = 1; return true; })) return err('EPERM');
  h.locked = true;
  const st = fs.fstatSync(h.fd, {bigint: true});
  h.snap = snapOf(st);
  return {ok: true, ...ctimeOf(st)};
}
const handlers = {
  ping: () => ({ok: true}),
  openParent([b]) {
    const raw = unb64(b).toString('utf8');
    if (!raw.startsWith('/') && !/^[A-Za-z]:[\\/]/.test(raw)) return err('EINVAL');
    const dir = normalizeRootLink(raw);
    const walked = walkNoFollow(dir);
    if (walked) return err(walked);
    if (mode === 'novolume') return err('EXPORT_VOLUME_UNSUPPORTED');
    let st;
    try { st = fs.lstatSync(dir, {bigint: true}); } catch (e) { return err(e.code || 'EIO'); }
    if (st.isSymbolicLink()) return err('ELOOP');
    if (!st.isDirectory()) return err('ENOTDIR');
    const finalPath = fs.realpathSync(dir);
    const id = next++;
    handles.set(id, {dir: finalPath, isDir: true, fd: fs.openSync(finalPath, 'r'), dev: String(st.dev), ino: String(st.ino)});
    return {ok: true, handle: id, finalPath: Buffer.from(finalPath).toString('base64'), reparse: anyLink(dir) || finalPath !== dir, dev: String(st.dev), ino: String(st.ino)};
  },
  create([id, b]) {
    const parent = handles.get(Number(id));
    if (!parent || !parent.isDir) return err('EBADF');
    const leaf = unb64(b).toString('utf8');
    if (!leaf || leaf === '.' || leaf === '..' || LEAF_BAD.test(leaf)) return err('EINVAL');
    // C의 has_free_handle: 핸들 표가 찼으면 파일을 만들기 전에 멈춘다(0바이트 고아 파일 없음)
    const max = readControl().maxHandles;
    if (Number.isInteger(max) && handles.size >= max) return err('EMFILE');
    // 열린 부모 폴더의 지금 자리(Finder에서 이름이 바뀌었어도 따라간다)
    const dirNow = parentNow(parent);
    if (!dirNow) return err('ENOENT');
    const file = path.join(dirNow, leaf);
    let fd;
    try { fd = fs.openSync(file, 'wx+'); } catch (e) { return err(e.code === 'EEXIST' ? 'EEXIST' : e.code || 'EIO'); }
    const st = fs.fstatSync(fd, {bigint: true});
    const hid = next++;
    handles.set(hid, {fd, isDir: false, locked: false, key: keyOf(st)});
    return {ok: true, handle: hid, finalPath: Buffer.from(file).toString('base64')};
  },
  fstat([id]) {
    const h = handles.get(Number(id));
    if (!h) return err('EBADF');
    const st = fs.fstatSync(h.fd, {bigint: true});
    return {ok: true, dev: String(st.dev), ino: String(st.ino), size: String(st.size)};
  },
  writeFile([id, b]) {
    const h = handles.get(Number(id));
    if (!h || h.isDir || h.locked) return err('EBADF');
    fs.writeSync(h.fd, fs.readFileSync(unb64(b).toString('utf8')));
    fs.fsyncSync(h.fd);
    return lockHandle(h);
  },
  writeBytes([id, b]) {
    const h = handles.get(Number(id));
    if (!h || h.isDir || h.locked) return err('EBADF');
    fs.writeSync(h.fd, unb64(b));
    fs.fsyncSync(h.fd);
    return lockHandle(h);
  },
  readSha([id]) {
    const h = handles.get(Number(id));
    if (!h || h.isDir) return err('EBADF');
    if (h.locked && !intact(h)) return err('LOCK_BROKEN');
    const size = fs.fstatSync(h.fd).size, buf = Buffer.alloc(size);
    fs.readSync(h.fd, buf, 0, size, 0);
    if (h.locked && !intact(h)) return err('LOCK_BROKEN');
    return {ok: true, sha256: crypto.createHash('sha256').update(buf).digest('hex'), size: String(size)};
  },
  verifyLocked([id]) {
    const h = handles.get(Number(id));
    if (!h || h.isDir) return err('EBADF');
    return h.locked && intact(h) ? {ok: true} : err('LOCK_BROKEN');
  },
  clearImmutable([b, dev, ino, ctimeSec, ctimeNsec, ...extra]) {
    // C와 같게 인자 넷(dev · ino · ctime 초 · 나노초)이 모두 있어야 한다. (dev, ino)만으로 푸는 옛 경로는 없다
    if (extra.length || ![dev, ino].every(v => typeof v === 'string' && /^(?:0|[1-9]\d{0,19})$/.test(v))) return err('EINVAL');
    if (typeof ctimeSec !== 'string' || !/^-?(?:0|[1-9]\d{0,18})$/.test(ctimeSec) || typeof ctimeNsec !== 'string' || !/^(?:0|[1-9]\d{0,8})$/.test(ctimeNsec)) return err('EINVAL');
    const raw = unb64(b).toString('utf8');
    if (!raw.startsWith('/') && !/^[A-Za-z]:[\\/]/.test(raw)) return err('EINVAL');
    const file = normalizeRootLink(raw);
    const clearFail = readControl().clearFail;
    if (typeof clearFail === 'string' && clearFail) return err(clearFail);
    // 조상 폴더가 링크면(openParent와 같은 규칙) 따라가지 않고 ELOOP이다. 조상이 없으면 파일도 없다(ENOENT)
    const walked = walkNoFollow(path.dirname(file));
    if (walked === 'ELOOP' || walked === 'EINVAL') return err(walked);
    if (walked === 'ENOENT') return {ok: true, cleared: false, reason: 'ENOENT'};
    if (walked) return err(walked);
    // C의 parent_fd: 파일을 찾기 전에 부모 폴더를 먼저 확정하고, 그 값을 답에 싣는다
    let pst;
    try { pst = fs.lstatSync(path.dirname(file), {bigint: true}); } catch (e) { if (e.code === 'ENOENT') return {ok: true, cleared: false, reason: 'ENOENT'}; return err(e.code || 'EIO'); }
    const notCleared = reason => ({ok: true, cleared: false, reason, parentDev: String(pst.dev), parentIno: String(pst.ino)});
    let st;
    try { st = fs.lstatSync(file, {bigint: true}); } catch (e) { if (e.code === 'ENOENT') return notCleared('ENOENT'); return err(e.code || 'EIO'); }
    if (st.isSymbolicLink()) return err('ELOOP');
    if (!st.isFile() || String(st.dev) !== dev || String(st.ino) !== ino) return notCleared('IDENTITY_MISMATCH');
    const now = ctimeOf(st);
    if (now.ctimeSec !== ctimeSec || now.ctimeNsec !== ctimeNsec) return notCleared('IDENTITY_MISMATCH');
    return updateFlags(flags => {
      if (!flags[keyOf(st)]) return {ok: true, cleared: false};
      delete flags[keyOf(st)];
      return {ok: true, cleared: true};
    });
  },
  isImmutable(args) {
    if (args.length !== 3) return err('EINVAL');
    const [b, dev, ino] = args;
    if (![dev, ino].every(v => typeof v === 'string' && /^(?:0|[1-9]\d{0,19})$/.test(v))) return err('EINVAL');
    const raw = unb64(b).toString('utf8');
    if (!raw.startsWith('/') && !/^[A-Za-z]:[\\/]/.test(raw)) return err('EINVAL');
    const file = normalizeRootLink(raw);
    const leaf = path.basename(file);
    if (!leaf || leaf === '.' || leaf === '..' || LEAF_BAD.test(leaf)) return err('EINVAL');
    const probeFail = readControl().probeFail;
    if (typeof probeFail === 'string' && probeFail) return err(probeFail);
    // C는 연 부모 핸들 하나에서 fstatat으로 보므로 부모 식별값과 파일 상태가 같은 폴더의 것이다. 목은 경로로 보므로
    // 파일 조회 전후로 부모 폴더 (dev, ino)를 다시 대조해, 그 사이 폴더가 바뀌었으면 한 번 다시 보고 그래도 다르면 EAGAIN이다.
    // 다시 볼 때마다 뿌리부터 링크를 새로 가린다(두 번째 시도 직전 부모가 링크로 바뀌었어도 반드시 ELOOP)
    let pst, st, stErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const walked = walkNoFollow(path.dirname(file));
      if (walked === 'ENOENT') return {ok: true, state: 'missing'};
      if (walked) return err(walked);
      try { pst = fs.lstatSync(path.dirname(file), {bigint: true}); } catch (e) { if (e.code === 'ENOENT') return {ok: true, state: 'missing'}; return err(e.code || 'EIO'); }
      st = null; stErr = null;
      try { st = fs.lstatSync(file, {bigint: true}); } catch (e) { stErr = e; }
      let again;
      try { again = fs.lstatSync(path.dirname(file), {bigint: true}); } catch (e) { again = null; }
      if (again && again.dev === pst.dev && again.ino === pst.ino) break;
      if (attempt >= 1) return err('EAGAIN');
    }
    const withParent = state => ({ok: true, state, parentDev: String(pst.dev), parentIno: String(pst.ino)});
    if (stErr) { if (stErr.code === 'ENOENT') return withParent('missing'); return err(stErr.code || 'EIO'); }
    if (st.isSymbolicLink()) return err('ELOOP');
    if (!st.isFile() || String(st.dev) !== dev || String(st.ino) !== ino) return withParent('mismatch');
    return {ok: true, state: readFlags()[keyOf(st)] ? 'locked' : 'unlocked'};
  },
  close([id]) {
    const h = handles.get(Number(id));
    if (!h) return {ok: true};
    handles.delete(Number(id));
    const control = readControl();
    const fdFail = typeof control.closeFdFail === 'string' && control.closeFdFail ? control.closeFdFail : null;
    if (!h.locked) { try { fs.closeSync(h.fd); } catch { /* 무시 */ } return fdFail ? err(fdFail) : {ok: true}; }
    // 잠근 뒤 누가 풀었거나 풀었다 다시 걸었으면 플래그를 건드리지 않고(사용자의 새 잠금 보존) 닫기만 하고 LOCK_BROKEN이 먼저다
    if (!intact(h)) { try { fs.closeSync(h.fd); } catch { /* 무시 */ } return err('LOCK_BROKEN'); }
    const fail = control.closeFail;
    if (typeof fail === 'string' && fail) {
      // 불변 플래그 해제(fchflags)가 실패했다: 플래그는 남고 핸들은 닫는다
      try { fs.closeSync(h.fd); } catch { /* 무시 */ }
      return err(fail);
    }
    updateFlags(flags => { delete flags[h.key]; });
    try { fs.closeSync(h.fd); } catch { /* 무시 */ }
    return fdFail ? err(fdFail) : {ok: true};
  },
  closeAll() {
    const control = readControl();
    const fail = typeof control.closeFail === 'string' && control.closeFail ? control.closeFail : null;
    const fdFail = typeof control.closeFdFail === 'string' && control.closeFdFail ? control.closeFdFail : null;
    const failed = unlockAll({keepLocked: !!fail, closeFdFail: fdFail});
    return failed ? {ok: false, code: fail || fdFail || 'EIO', failed} : {ok: true, failed: 0};
  },
};

for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { unlockAll(); process.exit(0); });
if (mode !== 'silent') process.stdout.write('{"ready":true}\n');
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    const [seq, op, ...args] = line.split('\t');
    if (!/^\d+$/.test(seq)) continue;
    let reply;
    try { reply = handlers[op] ? handlers[op](args) : err('EINVAL'); } catch { reply = err('EIO'); }
    process.stdout.write(seq + '\t' + JSON.stringify(reply) + '\n');
  }
});
process.stdin.on('end', () => { unlockAll(); process.exit(0); });
