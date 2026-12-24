'use strict';
// 솔리오 회원별 설정 파일의 공통 도우미(12-04 신규 4기능): 보고 스타일 · 워크플로우 지도 · 직원 규칙이 함께 쓴다.
// - 로그인 묶음(held)은 getAuthState()에서만 읽는다. 화면이 넘긴 계정 번호는 쓰지 않는다.
// - 파일 자리는 회원 번호의 SHA-256이라 폴더 이름에 회원 번호가 드러나지 않고, 다른 회원의 파일과 섞이지 않는다.
// - 쓰기는 같은 폴더의 임시 파일에 쓰고 rename으로 바꿔 넣는다. 로그인 묶음 확인과 이름 바꾸기 사이에 기다림이 없고, 실패하면 임시 파일을 지운다.
// - 폴더와 파일이 심볼릭 링크 · 정션 · 하드 링크면 읽지도 쓰지도 않는다.
const fs = require('./write-guard.cjs').fs;
const fsp = require('./write-guard.cjs').fsp;
const path = require('node:path');
const crypto = require('node:crypto');

const fail = (code, cause) => Object.assign(new Error(code, cause && {cause}), {code}); // cause: 운영체제가 준 원래 까닭(잠김, 권한). 화면이나 기록에는 저절로 나가지 않는다
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
/* 제어 글자(줄바꿈 · 탭 포함)와 폭 없는 글자 · 방향 바꿈 글자 */
const CONTROL = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/;
/* 비밀값 꼴: 공급자 API 키, GitHub 토큰, AWS 열쇠, Slack 토큰, 개인 키 덩이 */
const SECRET = /(?:^|[^A-Za-z0-9])(?:sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,})|-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/;
const hasSecret = text => typeof text === 'string' && SECRET.test(text);

/* getAuthState()의 지금 로그인 묶음. 로그인하지 않았으면 null */
function loginOf(getAuthState) {
  let auth = null;
  try { auth = getAuthState(); } catch { auth = null; }
  const id = auth?.signedIn === true ? auth.account?.synk_user_id : null;
  return typeof id === 'string' && id && id.length <= 200 ? {id, generation: auth.sessionGeneration} : null;
}
function createLogin(getAuthState) {
  if (typeof getAuthState !== 'function') throw new TypeError('getAuthState is required');
  const login = () => loginOf(getAuthState);
  const same = held => { const live = login(); return !!held && !!live && live.id === held.id && live.generation === held.generation; };
  /* 본체가 넘긴 계정 묶음(officeCall의 {synk_user_id, sessionGeneration})이 있으면 지금 로그인과 같아야 한다 */
  const matches = (held, account) => account == null || (typeof account === 'object' && account.synk_user_id === held.id &&
    (account.sessionGeneration === undefined || account.sessionGeneration === held.generation));
  return {login, same, matches};
}

/* 뒷이름(tail)은 한 폴더에 기능마다 파일을 따로 둘 때만 쓴다(솔리오 표준의 「.기능.json」). 바탕(base)에 tail을 실으면 아래의 읽기와 바꿔 넣기도 그 이름을 쓴다 */
const memberFile = (root, id, tail = '.json') => path.join(root, 'm-' + sha256(String(id)) + tail);

/* ── 링크에 속지 않는 파일 읽기 · 바꿔 넣기(직원 규칙의 MD 파일도 함께 쓴다) ── */
const NOFOLLOW = fs.constants.O_NOFOLLOW || 0; // Windows에는 없다. 그 자리는 lstat과 열린 파일의 dev · ino 대조가 맡는다
const READ_FLAGS = fs.constants.O_RDONLY | NOFOLLOW;
const CREATE_FLAGS = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | NOFOLLOW;
/* 동기 함수: 시험이 주입한 것이 있으면 그것을, 없으면 node:fs의 것을 쓴다 */
const syncOf = (io, name) => (typeof io?.[name] === 'function' ? io[name] : name === 'realpathSync' ? fs.realpathSync.native : fs[name]);
const sameKey = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
/* 같은 파일인지. Windows는 경로로 읽은 dev와 열린 파일의 dev가 위쪽 비트에서 다를 수 있어 아래 32비트만 본다 */
const sameFile = (a, b) => !!a && !!b && a.ino === b.ino &&
  (process.platform === 'win32' ? BigInt.asUintN(32, BigInt(a.dev)) === BigInt.asUintN(32, BigInt(b.dev)) : a.dev === b.dev);
/* 다른 곳을 가리킬 수 없는 보통 파일인지 보고, 아니면 SYMLINK(링크) · VALUE(파일이 아님) */
function checkRegular(st) {
  if (st.isSymbolicLink()) throw fail('SYMLINK');
  if (!st.isFile()) throw fail('VALUE');
  if (Number(st.nlink) > 1) throw fail('SYMLINK');
}
/* realFolder(실제 경로) 바로 아래 파일 하나를 연 파일에서만 읽는다. 없으면 null.
   이름을 본 파일, 연 파일, 연 뒤에 다시 본 이름이 모두 같은 파일이고 그 실제 자리가 realFolder 바로 아래여야 한다 */
async function readRegular(io, realFolder, file, maxBytes) {
  let st;
  try { st = await io.lstat(file, {bigint: true}); } catch (e) { if (e.code === 'ENOENT') return null; throw fail('READ', e); }
  checkRegular(st);
  let handle;
  try { handle = await io.open(file, READ_FLAGS); } catch (e) { if (e.code === 'ENOENT') return null; throw fail(e.code === 'ELOOP' ? 'SYMLINK' : 'READ', e); }
  try {
    const opened = await handle.stat({bigint: true});
    checkRegular(opened);
    const named = await io.lstat(file, {bigint: true});
    checkRegular(named);
    if (!sameFile(st, opened) || !sameFile(named, opened)) throw fail('SYMLINK');
    if (!sameKey(path.dirname(await io.realpath(file)), realFolder)) throw fail('SYMLINK');
    if (opened.size > BigInt(maxBytes)) throw Object.assign(fail('TOO_LARGE'), {stat: opened});
    const bytes = await handle.readFile();
    if (bytes.length > maxBytes) throw Object.assign(fail('TOO_LARGE'), {stat: opened});
    return {bytes, stat: opened};
  } catch (e) {
    throw ['SYMLINK', 'VALUE', 'TOO_LARGE'].includes(e.code) ? e : fail('READ', e);
  } finally { await handle.close().catch(() => {}); }
}
/* readRegular의 동기판. 바꿔 넣기 바로 앞의 마지막 대조에만 쓴다(기다림이 없어 계정 전환이 끼어들지 못한다) */
function readRegularSync(io, file, maxBytes) {
  const lstat = syncOf(io, 'lstatSync'), close = syncOf(io, 'closeSync');
  let st;
  try { st = lstat(file, {bigint: true}); } catch (e) { if (e.code === 'ENOENT') return null; throw fail('READ'); }
  checkRegular(st);
  let fd;
  try { fd = syncOf(io, 'openSync')(file, READ_FLAGS); } catch (e) { if (e.code === 'ENOENT') return null; throw fail(e.code === 'ELOOP' ? 'SYMLINK' : 'READ'); }
  try {
    const opened = syncOf(io, 'fstatSync')(fd, {bigint: true});
    checkRegular(opened);
    if (!sameFile(st, opened)) throw fail('SYMLINK');
    if (opened.size > BigInt(maxBytes)) throw fail('TOO_LARGE');
    const bytes = syncOf(io, 'readFileSync')(fd);
    // 크기를 본 뒤 읽기 전에 파일이 커졌어도 상한을 넘는 글은 넘기지 않는다
    if (bytes.length > maxBytes) throw fail('TOO_LARGE');
    return {bytes, stat: opened};
  } finally { close(fd); }
}

/* 서비스를 만들 때 정하는 기준 자리. userData의 실제 자리를 그때 한 번만 정하고, 서비스 폴더는 늘 그 바로 아래여야 한다.
   그때 userData가 아직 없으면 처음 보이는 때에 정한다 */
function memberBase(io, userData, subName) {
  const dir = path.resolve(userData);
  let held = null;
  const look = () => { try { return syncOf(io, 'realpathSync')(dir); } catch { return null; } };
  held = look();
  return {
    root: path.join(userData, subName),
    /* 서비스 폴더가 있어야 할 실제 자리. userData 자신이 다른 곳을 가리키게 바뀌었으면 STORAGE */
    expected() {
      const now = look();
      held ??= now;
      if (!held || !now || !sameKey(now, held)) throw fail('STORAGE');
      return path.join(held, subName);
    },
  };
}
/* 서비스 폴더의 실제 자리가 기준 자리와 같은지(기다림 없이). 다르면 STORAGE */
function rootInPlace(io, base) {
  const want = base.expected();
  let real;
  try { real = syncOf(io, 'realpathSync')(base.root); } catch { throw fail('STORAGE'); }
  if (!sameKey(real, want)) throw fail('STORAGE');
}
/* 서비스 폴더(SolioPrefs 등)의 실제 자리. 없으면 null, 링크 · 정션이거나 폴더가 아니거나 기준 자리가 아니면 STORAGE */
async function memberRoot(io, base) {
  const root = base.root;
  let st;
  try { st = await io.lstat(root, {bigint: true}); } catch (e) { if (e.code === 'ENOENT') return null; throw fail('STORAGE'); }
  if (st.isSymbolicLink() || !st.isDirectory()) throw fail('STORAGE');
  let real;
  try { real = await io.realpath(root); } catch { throw fail('STORAGE'); }
  if (!sameKey(real, base.expected())) throw fail('STORAGE');
  return {real, stat: st};
}
/* 회원 파일 하나를 읽는다. 없으면 null, 너무 크거나 JSON이 아니면 BROKEN, 링크면 STORAGE */
async function readMemberJson(io, base, id, maxBytes = 64 * 1024) {
  const file = memberFile(base.root, id, base.tail);
  const root = await memberRoot(io, base);
  if (!root) return null;
  let got;
  try { got = await readRegular(io, root.real, file, maxBytes); } catch (e) { throw fail(e.code === 'TOO_LARGE' ? 'BROKEN' : 'STORAGE', e); }
  if (!got) return null;
  let value = null;
  try { value = JSON.parse(got.bytes.toString('utf8')); } catch { value = null; }
  if (value === null) throw fail('BROKEN'); // 「null」 한 낱말만 남은 파일도 깨진 것이다. 파일 없음(null)과 섞지 않는다
  return value;
}

// Windows에서 방금 쓴 파일이나 폴더가 잠시 잠기면, 매번 원본과 권한을 다시 확인한 직후에만 바꾼다.
async function renameChecked(validate, rename, retryLocks = false) {
  const waits = [30, 90, 240];
  for (let i = 0; ; i++) {
    validate();
    try { rename(); return; }
    catch (e) {
      if (!retryLocks || i >= waits.length || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      await new Promise(resolve => setTimeout(resolve, waits[i]));
    }
  }
}

/* 같은 폴더의 임시 파일에 쓰고 이름을 바꿔 넣는다. 마지막 확인(폴더 · 대상 파일 · guard)과 이름 바꾸기는 기다림 없이 한 번에 한다.
   guard()가 참이 아니면 아무것도 바꾸지 않고 AUTH_CHANGED다. beforeCommit은 임시 파일을 다 쓴 뒤 마지막 확인 앞에서 한 번 기다린다.
   돌려주는 것은 바꿔 넣은 파일의 stat이다(이름을 바꾼 바로 그 자리에서 기다림 없이 본다) */
async function writeAtomic(io, base, id, text, guard = () => true, beforeCommit = null, retryLocks = false) {
  const dir = base.root, file = memberFile(dir, id, base.tail);
  if (!guard()) throw fail('AUTH_CHANGED');
  try { base.expected(); } catch (e) { if (await io.lstat(path.dirname(dir)).catch(() => null)) throw e; } // userData가 아직 없으면 아래에서 만든다
  await io.mkdir(dir, {recursive: true, mode: 0o700});
  const root = await memberRoot(io, base);
  if (!root) throw fail('STORAGE');
  if (!guard()) throw fail('AUTH_CHANGED');
  const lstatSync = syncOf(io, 'lstatSync');
  const target = () => {
    let st;
    try { st = lstatSync(file, {bigint: true}); } catch (e) { if (e.code === 'ENOENT') return; throw fail('STORAGE'); }
    try { checkRegular(st); } catch { throw fail('STORAGE'); }
    return st;
  };
  const initial = target();
  const temp = path.join(root.real, '.' + path.basename(file) + '.' + crypto.randomUUID() + '.tmp');
  let renamed = false, opened = false, ours, landed = null;
  rootInPlace(io, base);
  try {
    const handle = await io.open(temp, CREATE_FLAGS, 0o600);
    opened = true; // 이름이 무작위이고 새로 만들 때만 열리므로, 열렸으면 우리가 만든 것이다
    try {
      ours = await handle.stat({bigint: true});
      await handle.writeFile(text, 'utf8');
      await handle.sync();
    } finally { await handle.close(); }
    if (beforeCommit) await beforeCommit();
    const unchanged = (a,b) => sameFile(a,b) && a.size === b.size && a.mtimeNs === b.mtimeNs && a.birthtimeNs === b.birthtimeNs;
    let staged;
    await renameChecked(() => {
      rootInPlace(io, base);
      const now = lstatSync(dir, {bigint: true});
      if (now.isSymbolicLink() || !sameFile(now, root.stat) || !sameKey(syncOf(io, 'realpathSync')(dir), root.real)) throw fail('STORAGE');
      const tmp = lstatSync(temp, {bigint: true});
      checkRegular(tmp);
      if (!sameFile(tmp, ours)) throw fail('STORAGE');
      if (staged && !unchanged(staged,tmp)) throw fail('STORAGE');
      staged = tmp;
      const current = target();
      if (retryLocks && (initial || current) && !unchanged(initial,current)) throw fail('STORAGE');
      if (!guard()) throw fail('AUTH_CHANGED');
    }, () => {
      syncOf(io, 'renameSync')(temp, path.join(root.real, path.basename(file)));
      renamed = true;
      try { landed = lstatSync(file, {bigint: true}); } catch { /* 바꿔 넣기는 끝났다 */ }
    }, retryLocks);
    return landed;
  } finally {
    if (!renamed) try {
      if (opened && (!ours || sameFile(lstatSync(temp, {bigint: true}), ours))) syncOf(io, 'unlinkSync')(temp);
    } catch { /* 만들지 못한 임시 파일 */ }
  }
}

/* 회원마다 한 줄 차례 */
function createLine() {
  const chains = new Map();
  return (key, work) => {
    const prev = chains.get(key) || Promise.resolve();
    const next = prev.catch(() => {}).then(work);
    const tail = next.catch(() => {});
    chains.set(key, tail);
    tail.then(() => { if (chains.get(key) === tail) chains.delete(key); });
    return next;
  };
}

module.exports = {fail, sha256, CONTROL, SECRET, hasSecret, loginOf, createLogin, memberFile, memberBase, readMemberJson, writeAtomic, createLine, fsp,
  CREATE_FLAGS, READ_FLAGS, syncOf, sameKey, sameFile, checkRegular, readRegular, readRegularSync, renameChecked};
