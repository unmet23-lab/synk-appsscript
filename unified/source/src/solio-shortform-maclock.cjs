'use strict';
/*
 * 가게 숏폼 내보내기 전용 macOS 커널 불변 잠금(solio-shortform-winlock.cjs와 같은 바깥 약속).
 * - 지원 환경은 process.platform === 'darwin'이고, 앱에 동봉한 shortform-maclock 도우미(순수 C, libSystem만 링크)의
 *   절대 경로와 서명된 runtime.json의 SHA-256 봉인값이 모두 있을 때뿐이다. 하나라도 없으면 모든 호출이
 *   { ok: false, code: 'EXPORT_LOCK_UNSUPPORTED' }다(Linux 등도 같다).
 * - 워커를 띄우기 전마다 도우미를 O_NOFOLLOW로 열어(조상 링크 · 다른 사용자 소유 · setuid · 그룹/타인 쓰기 거절) 그 열린 fd에서 SHA-256을 봉인값과 대조하고,
 *   그 fd를 {"ready":true}까지 쥔 채 띄운 직후 · 준비 직후 두 번 경로와 fd가 같은 파일(dev · ino · size · mtime · ctime · mode)인지 본다.
 *   검증과 실행 사이에 바뀌었으면 SIGKILL로 끝내고 EXPORT_LOCK_UNSUPPORTED다.
 * - 잠금을 걸 수 있는 쓰기를 보낸 핸들은 「잠겼을 수 있음」으로 기억한다. 워커가 죽거나 시간 초과로 바뀌면 그 핸들의 close는
 *   LOCK_STATE_UNKNOWN이고(풀렸다고 거짓말하지 않는다), 살아 있는 워커의 닫기 실패(LOCK_BROKEN · EIO 등)도 그대로 돌려준다.
 * - 도우미는 부모 폴더를 O_DIRECTORY | O_NOFOLLOW로 열어 두고, 그 핸들 기준 openat(O_CREAT | O_EXCL | O_NOFOLLOW)으로만 만들며,
 *   다 쓰고 F_FULLFSYNC로 내린 뒤 fchflags(UF_IMMUTABLE)로 커널 불변 플래그를 건다(닫을 때 원래대로 푼다).
 *   볼륨이 불변 플래그를 지원하지 않거나 실제로 걸리지 않으면 도우미가 EXPORT_VOLUME_UNSUPPORTED로 멈춘다(fail-closed).
 *   비 macOS · 도우미 누락 · 변조 · 비정상 조상 폴더 · 실행 실패 · dispose 뒤 호출은 EXPORT_LOCK_UNSUPPORTED로 따로 알린다.
 * - isImmutableByIdentity는 읽기 전용 재조회다. (dev, ino)가 같은 일반 파일에 불변 플래그가 남았는지만 보고 아무것도 바꾸지 않는다.
 * - 바깥 핸들은 「워커 세대:번호」다. 워커가 죽거나 바뀌면 옛 세대 핸들은 새 워커로 보내지 않고 EBADF(close는 조용히 무시)다.
 * - 크래시로 남은 불변 플래그는 clearImmutableByIdentity가 (dev, ino)와 잠근 직후 ctime(초 · 나노초)이 모두 정확히 같은
 *   일반 파일에서만 푼다. 넷 가운데 하나라도 없으면 EINVAL로 거절한다(사용자가 Finder에서 건 잠금을 풀지 않는다). 고객 파일은 지우지 않는다.
 * - 경로 · 파일명 · 바이트는 base64로만 워커에 건넨다.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawn} = require('node:child_process');
const {validLeaf} = require('./solio-shortform-winlock.cjs');

const UNSUPPORTED = Object.freeze({ok: false, code: 'EXPORT_LOCK_UNSUPPORTED'});
const EBADF = Object.freeze({ok: false, code: 'EBADF'});
const EINVAL = Object.freeze({ok: false, code: 'EINVAL'});
const HANDLE = /^(\d+):(\d+)$/;
const SHA256_RE = /^[a-f0-9]{64}$/;
const U64 = /^(?:0|[1-9]\d{0,19})$/;
/* 잠근 직후 ctime 칸(초 · 나노초): 부호 있는 십진수 문자열 */
const I64 = /^-?(?:0|[1-9]\d{0,18})$/;
const NSEC = /^(?:0|[1-9]\d{0,8})$/;
/* 도우미가 받는 writeBytes 상한(넘으면 보내지 않고 EINVAL) */
const MAX_WRITE_BYTES = 32 << 20;

const b64 = s => Buffer.from(String(s), 'utf8').toString('base64');
const unb64 = s => Buffer.from(String(s || ''), 'base64').toString('utf8');
const unsupportedError = () => Object.assign(new Error('EXPORT_LOCK_UNSUPPORTED'), {code: 'EXPORT_LOCK_UNSUPPORTED'});

/* macOS 시스템 뿌리 링크(/tmp → private/tmp 등) 자리만 조상 링크로 허용한다 */
const ROOT_LINKS = Object.freeze({'/tmp': 'private/tmp', '/var': 'private/var', '/etc': 'private/etc'});
function allowedRootLink(cur) {
  const want = ROOT_LINKS[cur];
  if (!want) return false;
  try { const to = fs.readlinkSync(cur); return to === want || to === '/' + want; } catch { return false; }
}
const myUidOf = () => (typeof process.getuid === 'function' ? process.getuid() : null);
/* 소유자가 root도 지금 사용자도 아니면 true. 폴더 · 파일 소유자는 권한이 0755든 1777이든 그 안의 이름을 바꾸거나 내용을 고칠 수 있다 */
const foreignOwner = (st, myUid) => { const uid = Number(st.uid); return uid !== 0 && uid !== myUid; };
/* 폴더 한 칸이 남이 바꿔칠 수 있는 자리인지(비-Windows).
   - 다른 사용자 소유: 권한과 무관하게 거절(소유자가 하위 폴더를 rename · unlink할 수 있다).
   - 지금 사용자 소유: 그룹 · 타인 쓰기가 있으면 sticky여도 거절(0775 · 0777 · 1777).
   - root 소유: 그룹 · 타인 쓰기가 없거나 sticky인 폴더(/private/tmp · /Users/Shared의 1777)만 허용
   - 예외 한 자리: macOS 기본 앱 설치 폴더 '/Applications'가 root:admin(gid 80) 0775이고 타인 쓰기 · setuid/setgid가 없을 때만 허용.
     그 아래 폴더나 다른 0775 폴더는 그대로 거절하고, 직계 부모는 openAndVerifyHelper가 따로 0755 이하만 받는다 */
function unsafeDirectory(st, myUid = myUidOf(), {dir = '', platform = process.platform} = {}) {
  if (foreignOwner(st, myUid)) return true;
  const mode = Number(st.mode);
  if ((mode & 0o022) === 0) return false;
  if (platform === 'darwin' && dir === '/Applications' && Number(st.uid) === 0 && Number(st.gid) === 80 && (mode & 0o6002) === 0) return false;
  return !(Number(st.uid) === 0 && (mode & 0o1000) !== 0);
}
/* 뿌리부터 파일의 직계 부모까지의 폴더 목록. 시스템 뿌리 링크(/tmp · /var · /etc)로 시작하면 실경로(/private/...)의 폴더를 모두 넣는다.
   POSIX에서 역슬래시는 폴더 이름에 쓸 수 있는 글자이므로 경로를 나누지 않는다(Windows에서만 구분자) */
function ancestorChain(file, {platform = process.platform, rootLink = allowedRootLink} = {}) {
  const win = platform === 'win32';
  const p = win ? path.win32 : path.posix;
  let resolved = p.resolve(file);
  if (!win) {
    const link = Object.keys(ROOT_LINKS).find(r => resolved === r || resolved.startsWith(r + '/'));
    if (link && rootLink(link)) resolved = '/private' + resolved;
  }
  const {root} = p.parse(resolved);
  const chain = [root];
  let cur = root;
  for (const part of resolved.slice(root.length).split(win ? /[\\/]+/ : '/').filter(Boolean).slice(0, -1)) { cur = p.join(cur, part); chain.push(cur); }
  return chain;
}
/* 도우미 경로의 모든 조상(뿌리 · 직계 부모 포함) 가운데 시스템 뿌리 링크 밖의 링크 · 정션, 폴더가 아닌 칸,
   (비-Windows) 남이 바꿔칠 수 있는 폴더가 하나라도 있으면 true. lstat · myUid · rootLink는 시험에서 바꿔 끼운다 */
function unsafeAncestor(file, {platform = process.platform, lstat = p => fs.lstatSync(p), myUid = myUidOf(), rootLink = allowedRootLink} = {}) {
  for (const dir of ancestorChain(file, {platform, rootLink})) {
    let st;
    try { st = lstat(dir); } catch { return true; }
    if (st.isSymbolicLink() || !st.isDirectory()) return true;
    if (platform !== 'win32' && unsafeDirectory(st, myUid, {dir, platform})) return true;
  }
  return false;
}
/* 열린 fd에서 처음부터 끝까지 읽어 해시한다 */
function sha256Fd(fd) {
  const hash = crypto.createHash('sha256');
  const buffer = Buffer.allocUnsafe(1 << 20);
  let position = 0, count;
  while ((count = fs.readSync(fd, buffer, 0, buffer.length, position)) > 0) { hash.update(buffer.subarray(0, count)); position += count; }
  return hash.digest('hex');
}
/**
 * 도우미를 링크를 따라가지 않고 열어, 열린 그 fd에서 일반 파일 · 소유자(root 또는 나) · 권한(setuid/setgid · 그룹/타인 쓰기 금지) · SHA-256을 확인한다.
 * Windows가 아니면 직계 부모 폴더도 소유자가 root 또는 나이고 그룹 · 타인 쓰기 권한이 없어야 하며, 뿌리까지의 모든 조상 폴더도
 * 남이 바꿔칠 수 없어야 한다(unsafeDirectory).
 * 통과하면 { fd, st }(bigint fstat)를 돌려주고, 부른 쪽이 fd를 닫는다. 하나라도 어긋나면 null(fd는 닫는다)
 */
function openAndVerifyHelper(binaryPath, expectedSha256, {platform = process.platform} = {}) {
  if (typeof binaryPath !== 'string' || !path.isAbsolute(binaryPath) || !SHA256_RE.test(expectedSha256 || '')) return null;
  let fd = null;
  try {
    if (unsafeAncestor(binaryPath, {platform})) return null;
    const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0);
    fd = fs.openSync(binaryPath, flags);
    const st = fs.fstatSync(fd, {bigint: true});
    if (!st.isFile()) throw new Error('not a regular file');
    if (platform !== 'win32' && (foreignOwner(st, myUidOf()) || (Number(st.mode) & 0o6022) !== 0)) throw new Error('unsafe owner or mode');
    // 직계 부모 폴더도 그룹 · 타인이 쓸 수 없어야 한다(쓰기 가능한 공용 폴더면 검증 뒤 도우미 자리를 바꿔칠 수 있다)
    if (platform !== 'win32') {
      const dirSt = fs.lstatSync(path.dirname(binaryPath), {bigint: true});
      if (!dirSt.isDirectory() || foreignOwner(dirSt, myUidOf()) || (Number(dirSt.mode) & 0o022) !== 0) throw new Error('unsafe parent');
    }
    // 링크 자체(O_NOFOLLOW가 없는 OS)나 경로가 이미 다른 파일이면 거절한다
    const l = fs.lstatSync(binaryPath, {bigint: true});
    if (l.isSymbolicLink() || !l.isFile() || l.dev !== st.dev || l.ino !== st.ino) throw new Error('path differs');
    if (sha256Fd(fd) !== expectedSha256) throw new Error('digest differs');
    return {fd, st};
  } catch {
    if (fd !== null) { try { fs.closeSync(fd); } catch { /* 무시 */ } }
    return null;
  }
}
/* 검증한 fd와 지금 경로가 여전히 같은 그 파일인지(검증 → 실행 사이 바꿔치기 탐지) */
function helperUnchanged(fd, st0, binaryPath) {
  try {
    const a = fs.fstatSync(fd, {bigint: true});
    if (a.nlink < 1n || a.size !== st0.size || a.mtimeNs !== st0.mtimeNs || a.ctimeNs !== st0.ctimeNs) return false;
    const l = fs.lstatSync(binaryPath, {bigint: true});
    if (l.isSymbolicLink() || !l.isFile()) return false;
    return l.dev === a.dev && l.ino === a.ino && l.size === a.size && l.mtimeNs === a.mtimeNs && l.ctimeNs === a.ctimeNs && l.mode === a.mode;
  } catch { return false; }
}
/* 하위 호환: 도우미가 링크가 아닌 일반 파일이고 봉인 SHA-256과 같은지(열어 본 fd는 닫는다) */
function verifyHelperBinary(binaryPath, expectedSha256) {
  const opened = openAndVerifyHelper(binaryPath, expectedSha256);
  if (!opened) return false;
  try { fs.closeSync(opened.fd); } catch { /* 무시 */ }
  return true;
}
const devInoOf = st => (st && typeof st === 'object' && st.dev != null && st.ino != null ? {dev: String(st.dev), ino: String(st.ino)} : null);
/* 도우미 · 저널이 준 잠근 직후 ctime이 둘 다 온전한 숫자 문자열이면 { ctimeSec, ctimeNsec }, 아니면 null */
const ctimeOf = v => (v && typeof v === 'object' && typeof v.ctimeSec === 'string' && typeof v.ctimeNsec === 'string' &&
  I64.test(v.ctimeSec) && NSEC.test(v.ctimeNsec) ? {ctimeSec: v.ctimeSec, ctimeNsec: v.ctimeNsec} : null);
/* 쓰기 · 잠금 답: 성공이면 잠근 직후 ctime(초 · 나노초)만 덧붙인다. ctime이 없거나 꼴이 틀리면 크래시 뒤 안전하게 풀 근거가 없으므로
   성공으로 넘기지 않고 EIO로 멈춘다(핸들은 열려 있으니 그대로 돌려주어 부른 쪽이 닫아 잠금을 푼다) */
const writeReply = (r, handle) => {
  if (!r || r.ok !== true) return r;
  const ct = ctimeOf(r);
  return ct ? {ok: true, ...ct} : {ok: false, code: 'EIO', reason: 'LOCK_CTIME_MISSING', handle};
};
const disposedReply = () => ({ok: false, code: 'EXPORT_LOCK_UNSUPPORTED', message: 'maclock disposed'});

function createMacLock({platform = process.platform, binaryPath = null, expectedSha256 = null, hooks = {}, timeoutMs = 15000, opTimeoutMs = 30000, disposeTimeoutMs = 2000, spawnImpl = null} = {}) {
  const supported = platform === 'darwin' && typeof binaryPath === 'string' && path.isAbsolute(binaryPath) && SHA256_RE.test(expectedSha256 || '');
  let child = null, ready = null, seq = 0;
  // 닫기(dispose)가 시작되면 다시 내려가지 않는 표시: 그 뒤의 요청은 새 워커를 띄우지 않는다
  let disposed = false;
  /* 워커 세대: 워커가 새로 뜰 때마다 1씩 오른다 */
  let workerGen = 0;
  const waiting = new Map(); // 요청 번호 -> { c, fn }
  let tail = Promise.resolve();
  let createCount = 0;
  const openHandles = new Set();
  // 불변 잠금을 걸 수 있는 쓰기를 보낸(잠겼을 수 있는) 지금 세대 핸들
  const maybeLocked = new Set();
  // 잠겼을 수 있는 채로 워커가 죽거나 바뀐 핸들: close가 LOCK_STATE_UNKNOWN으로 답한다(한 번)
  const uncertainHandles = new Set();
  const failWaiting = (c, code) => { for (const [id, w] of [...waiting]) if (w.c === c) { waiting.delete(id); w.fn({ok: false, code}); } };
  const forget = c => {
    if (!c || child !== c) return;
    child = null; ready = null;
    for (const h of maybeLocked) if (openHandles.has(h)) uncertainHandles.add(h);
    maybeLocked.clear();
    openHandles.clear();
  };

  function start() {
    if (ready) return ready;
    const p = launch();
    ready = p;
    // 띄우지 못했으면 다음 요청이 다시 띄우게 한다
    p.catch(() => { if (ready === p) ready = null; });
    return p;
  }
  async function launch() {
    // 띄우기 전마다 도우미를 열어 그 fd의 바이트를 봉인값과 대조한다(바뀌었거나 링크면 띄우지 않는다)
    const opened = openAndVerifyHelper(binaryPath, expectedSha256);
    if (!opened) throw unsupportedError();
    try {
      if (typeof hooks.beforeSpawn === 'function') await hooks.beforeSpawn({binaryPath});
      if (disposed) throw unsupportedError();
      const env = {PATH: '/usr/bin:/bin', LANG: 'C', LC_ALL: 'C'};
      const options = {env, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], cwd: path.dirname(binaryPath)};
      let c;
      try {
        c = typeof spawnImpl === 'function' ? spawnImpl(binaryPath, [], options) : spawn(binaryPath, [], options);
      } catch { throw unsupportedError(); }
      if (!c || !c.stdin || !c.stdout) throw unsupportedError();
      child = c;
      workerGen += 1;
      // 실증 · 시험용: 띄운 워커를 알려 준다(크래시 흉내로 SIGKILL을 보낼 수 있게). 실패해도 띄우기는 그대로다
      if (typeof hooks.afterSpawn === 'function') { try { hooks.afterSpawn(c); } catch { /* 무시 */ } }
      const started = attach(c);
      started.catch(() => {});
      const refuse = () => {
        try { c.kill('SIGKILL'); } catch { /* 무시 */ }
        forget(c);
        failWaiting(c, 'EIO');
        return unsupportedError();
      };
      // 띄운 직후 · 준비 신호 직후: 검증한 fd와 경로가 여전히 같은 그 파일이어야 한다
      if (!helperUnchanged(opened.fd, opened.st, binaryPath)) throw refuse();
      await started;
      if (!helperUnchanged(opened.fd, opened.st, binaryPath)) throw refuse();
    } finally {
      try { fs.closeSync(opened.fd); } catch { /* 무시 */ }
    }
  }
  function attach(c) {
    return new Promise((resolve, reject) => {
      let started = false, buf = '';
      const timer = setTimeout(() => { if (!started) { forget(c); try { c.kill(); } catch { /* 무시 */ } reject(unsupportedError()); } }, timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
      c.stdin.on('error', () => {});
      c.stdout.setEncoding('utf8');
      c.stdout.on('data', chunk => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, '');
          buf = buf.slice(i + 1);
          if (!started) { if (line.includes('"ready":true')) { started = true; clearTimeout(timer); resolve(); } continue; }
          const tab = line.indexOf('\t');
          if (tab < 0) continue;
          const id = Number(line.slice(0, tab));
          const w = waiting.get(id);
          if (!w || w.c !== c) continue;
          waiting.delete(id);
          let v;
          try { v = JSON.parse(line.slice(tab + 1)); } catch { v = {ok: false, code: 'EIO'}; }
          if (!v || typeof v !== 'object') v = {ok: false, code: 'EIO'};
          w.fn(v);
        }
      });
      c.stderr?.on('data', () => {});
      c.on('error', () => {
        clearTimeout(timer);
        forget(c);
        failWaiting(c, 'EIO');
        if (!started) reject(unsupportedError());
      });
      c.on('exit', () => {
        clearTimeout(timer);
        forget(c);
        failWaiting(c, 'EIO');
        if (!started) reject(unsupportedError());
      });
    });
  }
  function sendTo(c, opts, op, args) {
    return new Promise(resolve => {
      const id = ++seq;
      const limit = Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : opTimeoutMs;
      const prev = tail;
      let settle, timer = null;
      tail = new Promise(r => { settle = r; });
      const arm = () => setTimeout(() => {
        if (!waiting.has(id)) return;
        waiting.delete(id);
        settle();
        resolve({ok: false, code: 'ETIMEDOUT'});
        if (opts.killOnTimeout !== false) {
          // 멈춘 워커는 지금 워커 자리에서 빼 다음 요청이 새 워커(새 세대)로 가게 한다.
          // SIGTERM을 받은 도우미는 걸어 둔 불변 플래그를 풀고 끝난다
          forget(c);
          failWaiting(c, 'EIO');
          try { c.kill('SIGTERM'); } catch { /* 무시 */ }
        }
      }, limit);
      const done = v => { clearTimeout(timer); settle(); resolve(v); };
      waiting.set(id, {c, fn: done});
      // 종료용 closeAll은 대기열을 기다리지 않고 바로 잰다
      const startTimer = () => { if (!waiting.has(id) || timer) return; timer = arm(); if (typeof timer.unref === 'function') timer.unref(); };
      if (opts.immediateTimeout === true) startTimer(); else prev.then(startTimer);
      if (typeof hooks.beforeSend === 'function' && hooks.beforeSend({op}) === 'stall') return;
      try { c.stdin.write(id + '\t' + [op, ...args].join('\t') + '\n'); } catch { waiting.delete(id); done({ok: false, code: 'EIO'}); }
    });
  }
  async function call(opts, op, ...args) {
    if (!supported) return {v: UNSUPPORTED, c: null, gen: 0};
    if (disposed) return {v: disposedReply(), c: null, gen: 0};
    try { await start(); } catch { return {v: disposed ? disposedReply() : UNSUPPORTED, c: null, gen: 0}; }
    if (disposed) return {v: disposedReply(), c: null, gen: 0};
    if (!child) return {v: {ok: false, code: 'EIO'}, c: null, gen: 0};
    const c = child, gen = workerGen;
    return {v: await sendTo(c, opts, op, args), c, gen};
  }
  const send = async (op, ...args) => (await call({}, op, ...args)).v;
  const LONG_OPS = new Set(['writeFile', 'readSha']);
  async function callHandle(op, handle, ...args) {
    const m = HANDLE.exec(String(handle));
    if (!supported) return {v: UNSUPPORTED, c: null, gen: 0};
    // 닫는 중에도 이미 연 핸들의 close는 보낸다(잠금을 풀 기회를 막지 않는다)
    if (disposed && op !== 'close') return {v: disposedReply(), c: null, gen: 0};
    if (!m || !child || !ready || Number(m[1]) !== workerGen) return {v: EBADF, c: null, gen: 0};
    const c = child, gen = workerGen;
    return {v: await sendTo(c, LONG_OPS.has(op) ? {timeoutMs: 120000} : {}, op, [m[2], ...args]), c, gen};
  }
  const sendHandle = async (op, handle, ...args) => (await callHandle(op, handle, ...args)).v;

  return {
    supported,
    platform,
    workerGeneration: () => workerGen,
    async probe() { if (!supported) return UNSUPPORTED; const r = await send('ping'); return r.ok ? {ok: true} : UNSUPPORTED; },
    /* 부모 폴더 핸들. finalPath는 커널이 확정한 실제 경로(F_GETPATH), reparse는 폴더 자신이나 조상이 심볼릭 링크인지 */
    async openParent(dirPath) {
      if (!supported) return UNSUPPORTED;
      if (typeof dirPath !== 'string' || !path.isAbsolute(dirPath) || /\u0000/.test(dirPath)) return EINVAL;
      const {v: r, c, gen} = await call({}, 'openParent', b64(path.resolve(dirPath)));
      if (!r.ok) return r.code ? {ok: false, code: r.code} : {ok: false, code: 'EIO'};
      if (child !== c) return {ok: false, code: 'EIO'};
      const handle = `${gen}:${r.handle}`;
      openHandles.add(handle);
      const out = {ok: true, handle, finalPath: unb64(r.finalPath), reparse: r.reparse === true, dev: r.dev, ino: r.ino};
      if (typeof hooks.afterOpenParent === 'function') await hooks.afterOpenParent(out);
      return out;
    },
    /* hParent 안에 단일 파일명 하나를 O_CREAT | O_EXCL | O_NOFOLLOW로 만든다(이미 있으면 EEXIST, 덮어쓰지 않는다) */
    async createRelative(parentHandle, leafName) {
      if (!supported) return UNSUPPORTED;
      if (!validLeaf(leafName)) return EINVAL;
      const nth = ++createCount;
      if (typeof hooks.beforeCreate === 'function') {
        const injected = await hooks.beforeCreate({nth, leaf: leafName});
        if (typeof injected === 'string') return {ok: false, code: injected};
      }
      const {v: r, c, gen} = await callHandle('create', parentHandle, b64(leafName));
      if (r.ok && child !== c) return {ok: false, code: 'EIO'};
      const handle = r.ok ? `${gen}:${r.handle}` : null;
      if (r.ok) openHandles.add(handle);
      if (r.ok && typeof hooks.afterCreate === 'function') await hooks.afterCreate({nth, leaf: leafName, handle});
      // finalPath: 도우미가 커널에서 받은 새 파일의 실제 경로(F_GETPATH). 부모 폴더 이름이 바뀌었으면 예상 경로와 다르다
      return r.ok ? {ok: true, handle, ...(typeof r.finalPath === 'string' && r.finalPath ? {finalPath: unb64(r.finalPath)} : {})} : {ok: false, code: r.code || 'EIO'};
    },
    async fstat(handle) {
      const r = await sendHandle('fstat', handle);
      return r.ok ? {ok: true, dev: r.dev, ino: r.ino, size: Number(r.size)} : r;
    },
    /* 다 쓰고 F_FULLFSYNC 뒤 UF_IMMUTABLE까지 걸려야 ok. 볼륨이 불변 플래그를 못 걸면 EXPORT_VOLUME_UNSUPPORTED.
       보내기 직전에 그 핸들을 「잠겼을 수 있음」으로 기억한다(걸린 직후 워커가 죽거나 시간 초과여도 추적한다) */
    async writeFromFileAndSync(handle, stageFilePath) {
      if (typeof hooks.beforeWrite === 'function') { const c = await hooks.beforeWrite({handle, kind: 'file'}); if (typeof c === 'string') return {ok: false, code: c}; }
      if (typeof stageFilePath !== 'string' || !path.isAbsolute(stageFilePath) || /\u0000/.test(stageFilePath)) return EINVAL;
      if (openHandles.has(handle)) maybeLocked.add(handle);
      return writeReply(await sendHandle('writeFile', handle, b64(stageFilePath)), handle);
    },
    async writeBytesAndSync(handle, buffer) {
      if (typeof hooks.beforeWrite === 'function') { const c = await hooks.beforeWrite({handle, kind: 'bytes'}); if (typeof c === 'string') return {ok: false, code: c}; }
      const bytes = Buffer.from(buffer);
      if (bytes.length > MAX_WRITE_BYTES) return EINVAL;
      if (openHandles.has(handle)) maybeLocked.add(handle);
      return writeReply(await sendHandle('writeBytes', handle, bytes.toString('base64')), handle);
    },
    /* 잠금이 건 그대로인지(누가 풀었거나 풀었다 다시 걸었거나 바꿨으면 LOCK_BROKEN) */
    async verifyLocked(handle) {
      return sendHandle('verifyLocked', handle);
    },
    async readSha256AndSize(handle) {
      const r = await sendHandle('readSha', handle);
      return r.ok ? {ok: true, sha256: r.sha256, size: Number(r.size)} : r;
    },
    /* 크래시 복구 전용: (dev, ino)와 잠근 직후 ctime(ctimeSec · ctimeNsec)이 모두 같은 일반 파일의 불변 플래그만 푼다(지우지 않는다).
       넷 가운데 하나라도 없거나 꼴이 틀리면 도우미를 부르지 않고 EINVAL이다(사용자가 다시 건 잠금은 ctime이 달라 IDENTITY_MISMATCH).
       답: { ok: true, cleared: true | false, reason?, parentDev?, parentIno? } · 링크면 { ok: false, code: 'ELOOP' }.
       parentDev · parentIno는 ENOENT · IDENTITY_MISMATCH 때 도우미가 파일을 찾은 그 부모 폴더 핸들에서 바로 읽은 값이다(부모가 없으면 빠진다) */
    async clearImmutableByIdentity(filePath, expectedStat) {
      if (!supported) return UNSUPPORTED;
      const id = devInoOf(expectedStat);
      const ct = ctimeOf(expectedStat);
      if (typeof filePath !== 'string' || !path.isAbsolute(filePath) || /\u0000/.test(filePath) || !id || !U64.test(id.dev) || !U64.test(id.ino) || !ct) return EINVAL;
      const r = await send('clearImmutable', b64(path.resolve(filePath)), id.dev, id.ino, ct.ctimeSec, ct.ctimeNsec);
      if (!r.ok) return r.code ? {ok: false, code: r.code} : {ok: false, code: 'EIO'};
      return {ok: true, cleared: r.cleared === true, ...(typeof r.reason === 'string' ? {reason: r.reason} : {}),
        ...(U64.test(String(r.parentDev ?? '')) && U64.test(String(r.parentIno ?? '')) ? {parentDev: String(r.parentDev), parentIno: String(r.parentIno)} : {})};
    },
    /* 읽기 전용 재조회: (dev, ino)가 같은 일반 파일에 UF_IMMUTABLE이 아직 걸려 있는지 본다(ctime은 받지 않는다. 아무것도 바꾸지 않는다).
       답: { ok: true, state: 'locked' | 'unlocked' | 'missing' | 'mismatch', parentDev?, parentIno? }. 그 밖의 답 · 링크(ELOOP) · 오류는 { ok: false, code }다(fail-closed).
       parentDev · parentIno는 missing · mismatch 때 도우미가 그 부모 폴더 핸들에서 읽은 값이다(부모 폴더가 없으면 빠진다) */
    async isImmutableByIdentity(filePath, expectedStat) {
      if (!supported) return UNSUPPORTED;
      const id = devInoOf(expectedStat);
      if (typeof filePath !== 'string' || !path.isAbsolute(filePath) || /\u0000/.test(filePath) || !id || !U64.test(id.dev) || !U64.test(id.ino)) return EINVAL;
      const r = await send('isImmutable', b64(path.resolve(filePath)), id.dev, id.ino);
      if (!r || r.ok !== true || !['locked', 'unlocked', 'missing', 'mismatch'].includes(r.state)) return {ok: false, code: (r && typeof r.code === 'string' && r.code) || 'EIO'};
      return {ok: true, state: r.state,
        ...(U64.test(String(r.parentDev ?? '')) && U64.test(String(r.parentIno ?? '')) ? {parentDev: String(r.parentDev), parentIno: String(r.parentIno)} : {})};
    },
    /* 닫기(불변 플래그를 풀고 닫는다). 이미 정상 닫힌 핸들은 조용히 끝낸다.
       잠겼을 수 있는 채로 워커가 죽거나 바뀐 핸들은 LOCK_STATE_UNKNOWN(풀렸다고 거짓말하지 않는다),
       잠겼을 수 있는 핸들의 닫기 실패(LOCK_BROKEN · EIO · EROFS · EBADF 등)는 그대로 돌려준다 */
    async close(handle) {
      if (!supported) return UNSUPPORTED;
      if (uncertainHandles.delete(handle)) return {ok: false, code: 'LOCK_STATE_UNKNOWN'};
      if (!openHandles.has(handle)) return {ok: true};
      const r = await sendHandle('close', handle);
      if (uncertainHandles.delete(handle)) return {ok: false, code: 'LOCK_STATE_UNKNOWN'};
      openHandles.delete(handle);
      const wasLocked = maybeLocked.delete(handle);
      if (r.ok) return {ok: true};
      if (wasLocked) return {ok: false, code: r.code || 'EIO'};
      return r.code === 'EBADF' ? {ok: true} : r;
    },
    openCount: () => openHandles.size,
    uncertainCount: () => uncertainHandles.size,
    /* 워커를 닫는다. closeAll이 모두 풀었다고 확인하면 { ok: true }, 해제 실패 · 무응답이면 잠겼을 수 있는 핸들을
       uncertainHandles(close가 LOCK_STATE_UNKNOWN)로 옮기고 { ok: false, code, failed? }를 돌려준다(거짓 성공으로 지우지 않는다).
       지금 워커가 모두 풀었어도 앞선 세대에서 풀렸는지 모르는 핸들이 남아 있으면 LOCK_STATE_UNKNOWN이다. 부른 뒤에는 새 워커를 띄우지 않는다 */
    async dispose() {
      disposed = true;
      const failure = child ? await stopWorker(child) : null;
      if (failure) return failure;
      return uncertainHandles.size > 0 ? {ok: false, code: 'LOCK_STATE_UNKNOWN'} : {ok: true};
    },
  };
  /* 워커 하나를 끝낸다. 모두 풀었거나 이미 죽어 있으면 null(죽은 워커의 핸들은 forget이 uncertainHandles로 옮긴다), 해제 실패 · 무응답이면 그 실패 */
  async function stopWorker(c) {
    const gone = () => c.exitCode !== null || c.signalCode !== null;
    if (gone()) { forget(c); return null; }
    let closed = null;
    try { closed = await sendTo(c, {timeoutMs: disposeTimeoutMs, killOnTimeout: false, immediateTimeout: true}, 'closeAll', []); } catch { /* 무시 */ }
    let result = null;
    if (closed && closed.ok === true) { maybeLocked.clear(); openHandles.clear(); }
    else {
      // 해제 실패 · 무응답: 잠겼을 수 있는 핸들을 LOCK_STATE_UNKNOWN 쪽으로 옮긴다(forget도 같은 일을 하지만 여기서 먼저 확정한다)
      for (const h of maybeLocked) if (openHandles.has(h)) uncertainHandles.add(h);
      maybeLocked.clear(); openHandles.clear();
      result = {ok: false, code: (closed && typeof closed.code === 'string' && closed.code) || 'EIO', ...(Number.isSafeInteger(closed?.failed) ? {failed: closed.failed} : {})};
    }
    if (!gone()) {
      await new Promise(resolve => {
        let timer = null, settled = false;
        const done = () => { if (settled) return; settled = true; if (timer) { clearTimeout(timer); timer = null; } resolve(); };
        c.once('exit', done);
        timer = setTimeout(() => {
          timer = null;
          // SIGTERM을 받은 도우미도 불변 플래그를 풀고 끝난다
          try { c.kill('SIGTERM'); } catch { /* 무시 */ }
          const extra = setTimeout(done, 500);
          if (typeof extra.unref === 'function') extra.unref();
        }, disposeTimeoutMs);
        if (typeof timer.unref === 'function') timer.unref();
        try { c.stdin.end(); } catch { try { c.kill('SIGTERM'); } catch { /* 무시 */ } }
      });
    }
    forget(c);
    return result;
  }
}

module.exports = {createMacLock, verifyHelperBinary, openAndVerifyHelper, ancestorChain, unsafeDirectory, unsafeAncestor, UNSUPPORTED, MAX_WRITE_BYTES};
