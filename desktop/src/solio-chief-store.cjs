'use strict';
/*
 * 솔리오 치프 1단계 저장소. 회원과 칸마다 물리적으로 나뉜 폴더 하나만 쓴다.
 * - 자리: userData/SolioChief/m-<memberHash>/<compartment>/ 아래 index.json 과 runs/<runId>.json.
 *   memberHash는 회원 번호 SHA-256의 앞 16자라 폴더 이름에 회원 번호가 드러나지 않는다.
 * - 실행 파일 하나(runs/<runId>.json)에 단계 상태와 승인 확인 상태를 함께 담아 한 번의 원자 쓰기로 확정한다.
 * - 쓰기는 solio-member-file.cjs와 같은 방식이다: 같은 폴더의 임시 파일(O_EXCL, 링크 따라가지 않음)에 쓰고,
 *   기다림 없는 마지막 확인(폴더 실제 자리 · 대상 파일 · guard) 뒤에 이름을 바꿔 넣는다. 폴더 · 파일이 링크 · 정션이면 STORAGE.
 * - 경계 가드(assertCustomerBoundary): 경로 인자는 이미 있으면 그 자체를, 없으면 가장 가까운 있는 조상을 realpath로 푼 뒤
 *   지금 칸의 폴더와 손님이 허용한 작업 폴더만 받는다. 금지 자리는 경로 조각의 SHA-256 상수로만 대조한다(글자 그대로 두지 않는다).
 */
const fs = require('./write-guard.cjs').fs;
const fsp = require('./write-guard.cjs').fsp;
const path = require('node:path');
const crypto = require('node:crypto');
const {createLine, createLogin, hasSecret, readRegular, checkRegular, sameFile, sameKey, syncOf, CREATE_FLAGS, fail} = require('./solio-member-file.cjs');

const ROOT_NAME = 'SolioChief';
const COMPARTMENTS = Object.freeze(['personal', 'company']);
const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_RUN_BYTES = 512 * 1024;
const MAX_INDEX_BYTES = 1024 * 1024;
const KEEP_RUNS = 30;
const ROLLING_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;
const CONFIRM_TTL = 5 * 60 * 1000;
const TERMINAL = Object.freeze(['completed', 'failed', 'cancelled', 'interrupted', 'outcome_acknowledged']);
const HELD = Object.freeze(['planning', 'running', 'awaiting_approval', 'outcome_unknown', 'awaiting_feature_result']);

const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const memberHashOf = id => sha256(String(id)).slice(0, 16);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
/* 손님 PC의 달력 날짜(로컬 시각). 14일 창과 방문 날짜는 손님이 보는 날짜를 따른다 */
const dateOf = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/* 로컬 달력으로 delta일 옮긴 날짜(서머타임 23 · 25시간 날에도 날짜 수가 정확하다) */
function shiftDays(ms, delta) { const d = new Date(ms); d.setDate(d.getDate() + delta); return dateOf(d.getTime()); }
const TMP_RUN = new RegExp(`^tmp-run-${'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'}$`);
const MAX_WIPE_BYTES = 128 * 1024;
const MAX_WIPE_REQUESTS = 50;
const UUID_RE = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/* 치프가 만든 파일 이름(지우기는 이 이름만 지운다) */
const RUN_FILE = n => typeof n === 'string' && n.endsWith('.json') && RUN_ID.test(n.slice(0, -5));
const RUN_TEMP = new RegExp(`^\\.(?:${UUID_RE}\\.json|run-[A-Za-z0-9_-]{1,80})\\.${UUID_RE}\\.tmp$`);
const INDEX_TEMP = new RegExp(`^\\.index\\.json\\.${UUID_RE}\\.tmp$`);
const ownedRunName = n => RUN_FILE(n) || RUN_TEMP.test(n);
const ownedCompName = n => n === 'index.json' || INDEX_TEMP.test(n) || require('./solio-agenda-store.cjs').owned(n);
const MAX_REQUEST_RESULT_BYTES = 4096;
const MAX_COUNTED = 5000;
const MAX_TERMINAL_ROWS = 500;

/* 정해진 차례의 JSON(열쇠 차례를 고정한다). 해시 묶음에 쓴다 */
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (isObj(value)) return '{' + Object.keys(value).sort().filter(k => value[k] !== undefined).map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  return JSON.stringify(value === undefined ? null : value);
}
const digestOf = value => sha256(canonical(value));

/* ── 경계 가드 ── */
/* 금지 경로 조각의 SHA-256(소문자 · NFC로 맞춘 조각 하나). 가드 코드에 금지 글자를 그대로 두지 않는다 */
const FORBIDDEN_SEGMENT_DIGESTS = Object.freeze(new Set([
  '2e947a03ee7473ed47efbbb8389b7312a9eeb9086d88c04f5f8920722037181c',
  'ee03415b9b636edc18ae4120724e1b5b2ce55c73722a5919e5dcdabb65ddba65',
  '45a42855e49880d47350ee1760323c1e9f03ba29cfed409bd4f5bb35df292389',
]));
const segmentDigest = seg => sha256(String(seg).normalize('NFC').toLowerCase());
/* 하위 실행기 · 로컬 다리에 건넬 환경변수. 이 목록 밖은 하나도 옮기지 않는다 */
const ENV_ALLOW = Object.freeze(['PATH', 'Path', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE',
  'SystemRoot', 'SYSTEMROOT', 'WINDIR', 'ComSpec', 'COMSPEC', 'PATHEXT', 'SHELL', 'USER', 'USERNAME', 'LOGNAME', 'TERM', 'TZ']);
function buildWhitelistedEnv(sourceEnv = {}) {
  const out = {};
  if (!sourceEnv || typeof sourceEnv !== 'object') return out;
  const allowSet = new Set(ENV_ALLOW);
  for (const [key, v] of Object.entries(sourceEnv)) {
    if (!allowSet.has(key)) continue;
    if (typeof v === 'string' && v.length <= 32768 && !hasSecret(v) && !/[\u0000]/.test(v)) out[key] = v;
  }
  return out;
}
/* parent 안의 경로인가. unsure: 글자로는 갈리고 폴더를 확인하지 못했을 때의 답. 허용을 정하는 자리는 false, 막는 자리는 true로 부른다(둘 다 닫힌 쪽) */
const inside = (parent, child, unsure = false, io = fs) => {
  if (!parent || !child) return false;
  const a = process.platform === 'win32' ? parent.toLowerCase() : parent, b = process.platform === 'win32' ? child.toLowerCase() : child;
  if (!(b === a || b.startsWith(a.endsWith(path.sep) ? a : a + path.sep))) return false;
  // Windows 대소문자 구분 폴더: 글자로는 같아도 실제 조상이 parent와 다른 폴더일 수 있다
  if (process.platform === 'win32' && child.slice(0, parent.length) !== parent) {
    const look = p => { try { return syncOf(io, 'lstatSync')(p, {bigint: true}); } catch (e) { return e?.code === 'ENOENT' ? null : undefined; } };
    const x = look(parent), y = look(child.slice(0, parent.length));
    // 한쪽만 없으면 대소문자를 가리는 폴더의 다른 이름이다. 둘 다 없거나 읽지 못했으면 같은 폴더라고 볼 근거가 없다(GC5)
    if (x && y) return sameFile(x, y);
    return (x === null && y) || (x && y === null) ? false : unsure;
  }
  return true;
};
/* 경로 하나의 실제 자리. 루트에서부터 조각마다 lstat으로 본다.
 * - 링크 · 정션이면 readlink로 대상을 읽어(대상이 아직 없는 끊어진 링크도) 끝까지 따라가 본다. 순환이나 40번 넘는 따라가기는 경계 위반이다.
 * - Windows 링크의 대상이 네트워크 공유면 따라가기 전에 shareOk로 묻는다. 허용하지 않은 공유는 조회하지 않고 멈춘다(GC6).
 * - 링크가 아니고 있으면 realpath(native)로 8.3 짧은 이름과 대소문자를 맞춘다.
 * - POSIX의 ..는 앞 조각의 링크를 푼 실제 폴더에서 한 칸 올라간다(link/..를 글자로 접지 않는다: GC4). Windows는 여는 쪽이 글자로 접으므로 똑같이 접는다.
 * - ENOENT · ENOTDIR이면 남은 조각을 그대로 붙인다(.. 이동은 받지 않는다). 그 밖의 lstat 오류는 경계 위반이다 */
const MAX_LINK_HOPS = 40;
const boundary = () => fail('ORIGIN_BOUNDARY_VIOLATION');
/* Windows 긴 경로 접두어(\\?\)는 슬래시를 역슬래시로 맞춘 뒤 \\?\<드라이브>:\ 와 \\?\UNC\<서버>\<공유> 두 꼴만 벗긴다(E1) */
const stripLongPrefix = p => {
  const raw = String(p), q = raw.replace(/\//g, '\\');
  if (/^\\\\[?.]\\UNC\\/i.test(q)) return '\\\\' + q.slice(8);
  if (/^\\\\\?\\[A-Za-z]:\\/.test(q)) return q.slice(4);
  return raw;
};
/* 그 밖의 장치 경로(\\?\Volume{..} · \\?\GLOBALROOT · \\.\C: · \??\)와 드라이브 없는 루트 상대 경로(\Work)는 받지 않는다(E1) */
const winDevicePath = p => {
  const q = String(p).replace(/\//g, '\\');
  if (/^\\\\[?.]\\UNC\\/i.test(q) || /^\\\\\?\\[A-Za-z]:\\/.test(q)) return false;
  return /^\\\\[?.](?:\\|$)/.test(q) || /^\\\?\?\\/.test(q) || /^\\(?!\\)/.test(q);
};
/* 네트워크 공유(\\server\share) 이름. 공유가 아니면 null */
const shareOf = (p, platform = process.platform) => { const q = stripLongPrefix(p), m = (platform === 'win32' || q.startsWith('\\\\')) && /^[\\/]{2}([^\\/?]+)[\\/]+([^\\/]+)/.exec(q); return m ? (m[1] + '\\' + m[2]).toLowerCase() : null; };
const nativeRealOf = io => (typeof io?.realpathSync?.native === 'function' ? io.realpathSync.native : syncOf(io, 'realpathSync'));
function realOf(target, io = fs, hops = null, {platform = process.platform, shareOk = null} = {}) {
  const win = platform === 'win32', px = win ? path.win32 : path.posix, rp = nativeRealOf(io);
  // POSIX에서 있는 경로는 커널과 같은 차례로 푸는 realpath를 그대로 쓴다. Windows는 링크가 공유를 가리킬 수 있어 먼저 조각을 따라간다
  if (!win && !hops) { try { return rp(String(target)); } catch (e) { if (e?.code !== 'ENOENT' && e?.code !== 'ENOTDIR') throw boundary(); } }
  const walk = hops || {n: 0, seen: new Set()};
  if (win && winDevicePath(target)) throw boundary();
  const abs = win ? px.resolve(stripLongPrefix(String(target))) : String(target);
  if (!win && !abs.startsWith('/')) throw boundary();
  const lstat = syncOf(io, 'lstatSync'), readlink = syncOf(io, 'readlinkSync');
  const {root} = px.parse(abs);
  const parts = abs.slice(root.length).split(win ? /[\\/]+/ : /\/+/).filter(seg => seg && seg !== '.');
  let cur = root;
  if (win) { try { cur = rp(root); } catch { cur = root; } }
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === '..') { cur = px.dirname(cur); continue; } // Windows는 위에서 이미 접었다
    const next = px.join(cur, parts[i]);
    let st;
    try { st = lstat(next); } catch (e) {
      if (e?.code !== 'ENOENT' && e?.code !== 'ENOTDIR') throw boundary();
      const rest = parts.slice(i);
      if (rest.includes('..')) throw boundary();
      return px.join(cur, ...rest);
    }
    if (st.isSymbolicLink()) {
      walk.n += 1;
      // 같은 링크라도 남은 조각이 다르면 정상 중첩이다. 링크와 남은 조각이 함께 같을 때만 순환이다
      const rest = parts.slice(i + 1), raw = next + '|' + rest.join('/');
      const key = win ? raw.toLowerCase() : raw;
      if (walk.n > MAX_LINK_HOPS || walk.seen.has(key)) throw boundary();
      walk.seen.add(key);
      let to;
      try { to = readlink(next); } catch { throw boundary(); }
      if (typeof to !== 'string' || !to) throw boundary();
      // 드라이브 글자 없이 붙인 로컬 볼륨(마운트 지점)은 글자로 풀 수 없어 실제 자리를 그대로 묻는다
      if (win && /^\\\\\?\\Volume\{/i.test(to)) { try { cur = rp(next); } catch { throw boundary(); } continue; }
      if (!win) return realOf([to.startsWith('/') ? to : cur + '/' + to, ...rest].join('/'), io, walk, {platform, shareOk});
      if (winDevicePath(to)) throw boundary();
      const dest = px.resolve(px.dirname(next), stripLongPrefix(to));
      const share = shareOf(dest, platform);
      if (share && shareOk && !shareOk(share)) throw boundary();
      return realOf(px.join(dest, ...rest), io, walk, {platform, shareOk});
    }
    try { cur = rp(next); } catch { throw boundary(); }
  }
  return cur;
}

function createChiefStore({userData, getAuthState = null, io = fsp, syncIo = null, now = Date.now, appRoot = null} = {}) {
  if (typeof userData !== 'string' || !path.isAbsolute(userData)) throw new TypeError('userData must be absolute');
  const login = getAuthState ? createLogin(getAuthState) : null;
  const line = createLine();
  const sio = syncIo || fs;
  const epochs = new Map(); // memberHash -> {personal, company, pending}
  const root = path.join(userData, ROOT_NAME);
  let realUserData = null;
  const userDataReal = () => {
    if (realUserData) return realUserData;
    try { realUserData = nativeRealOf(sio)(path.resolve(userData)); } catch { throw fail('STORAGE'); }
    return realUserData;
  };
  const memberDir = hash => path.join(root, 'm-' + hash);
  const compDir = (hash, comp) => path.join(memberDir(hash), comp);
  const checkComp = comp => { if (!COMPARTMENTS.includes(comp)) throw fail('VALUE'); return comp; };
  const checkHash = hash => { if (typeof hash !== 'string' || !/^[0-9a-f]{16}$/.test(hash)) throw fail('VALUE'); return hash; };

  /* 조각마다 링크 · 정션이 아닌 폴더인지 보며 만든다. 마지막에 실제 자리가 userData의 실제 자리 아래 같은 이름인지 본다 */
  async function ensureDir(segments) {
    const base = userDataReal();
    let cur = path.resolve(userData);
    for (const seg of segments) {
      cur = path.join(cur, seg);
      let st = null;
      try { st = await io.lstat(cur); } catch (e) { if (e.code !== 'ENOENT') throw fail('STORAGE'); }
      if (!st) { try { await io.mkdir(cur, {mode: 0o700}); } catch (e) { if (e.code !== 'EEXIST') throw fail('STORAGE'); } st = await io.lstat(cur); }
      if (st.isSymbolicLink() || !st.isDirectory()) throw fail('STORAGE');
    }
    const want = path.join(base, ...segments);
    let real;
    try { real = await io.realpath(cur); } catch { throw fail('STORAGE'); }
    if (!sameKey(real, want)) throw fail('STORAGE');
    return real;
  }
  /* 있는 폴더의 실제 자리(없으면 null). 링크 · 정션이면 STORAGE */
  async function existingDir(segments) {
    const base = userDataReal();
    let cur = path.resolve(userData);
    for (const seg of segments) {
      cur = path.join(cur, seg);
      let st;
      try { st = await io.lstat(cur); } catch (e) { if (e.code === 'ENOENT') return null; throw fail('STORAGE'); }
      if (st.isSymbolicLink() || !st.isDirectory()) throw fail('STORAGE');
    }
    const real = await io.realpath(cur).catch(() => { throw fail('STORAGE'); });
    if (!sameKey(real, path.join(base, ...segments))) throw fail('STORAGE');
    return real;
  }
  /* 칸 아래 자리. 칸은 반드시 있어야 한다(빈 값이면 VALUE) */
  const segs = (hash, comp, ...more) => [ROOT_NAME, 'm-' + checkHash(hash), checkComp(comp), ...more];
  /* 회원 자리(wipe.json 전용) */
  const memberSegs = (hash, ...more) => [ROOT_NAME, 'm-' + checkHash(hash), ...more];

  /* 같은 폴더 임시 파일 → 기다림 없는 마지막 확인 → 이름 바꾸기. guard()가 거짓이면 throw하는 쪽은 부른 이가 정한다.
     onCommit: 이름을 바꾼 바로 그 순간(기다림 없이) 메모리 쪽 표시를 맞춘다 */
  async function writeAtomic(folderSegs, name, text, guard = () => {}, onCommit = () => {}) {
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
    let renamed = false, ours;
    // 파일 체계 오류(EIO · ENOSPC · EACCES 등)는 STORAGE로 올린다. guard()가 던진 코드는 그대로 둔다
    const disk = fn => { try { return fn(); } catch (e) { throw e?.code === 'STORAGE' ? e : fail('STORAGE'); } };
    const diskAsync = async fn => { try { return await fn(); } catch (e) { throw e?.code === 'STORAGE' ? e : fail('STORAGE'); } };
    try {
      const handle = await diskAsync(() => io.open(temp, CREATE_FLAGS, 0o600));
      try {
        guard();
        await diskAsync(async () => { await handle.writeFile(text, 'utf8'); await handle.sync(); ours = await handle.stat({bigint: true}); });
      } finally { await handle.close().catch(() => {}); }
      // 여기부터 이름 바꾸기까지 기다림이 없다
      const now2 = disk(() => lstatSync(dirReal, {bigint: true}));
      if (now2.isSymbolicLink() || !sameFile(now2, dirStat) || !sameKey(disk(() => syncOf(sio, 'realpathSync')(dirReal)), dirReal)) throw fail('STORAGE');
      if (!sameFile(disk(() => lstatSync(temp, {bigint: true})), ours)) throw fail('STORAGE');
      target();
      guard();
      disk(() => syncOf(sio, 'renameSync')(temp, file));
      renamed = true;
      onCommit();
    } finally {
      if (!renamed) try { syncOf(sio, 'unlinkSync')(temp); } catch { /* 만들지 못한 임시 파일 */ }
    }
    // POSIX: 이름 바꾸기가 이미 디스크에 확정된 뒤의 폴더 fsync 실패는 예외로 던져 메모리·디스크 불일치를 만들지 않는다
    if (process.platform !== 'win32') {
      let fd;
      try { fd = syncOf(sio, 'openSync')(dirReal, fs.constants.O_RDONLY); syncOf(sio, 'fsyncSync')(fd); }
      catch { /* renameSync는 이미 완료 */ }
      finally { if (fd !== undefined) try { syncOf(sio, 'closeSync')(fd); } catch { /* 닫기 실패 무시 */ } }
    }
  }
  async function readJson(folderSegs, name, maxBytes) {
    const dirReal = await existingDir(folderSegs);
    if (!dirReal) return null;
    let got;
    try { got = await readRegular(io, dirReal, path.join(dirReal, name), maxBytes); } catch (e) { throw fail(e.code === 'TOO_LARGE' ? 'BROKEN' : 'STORAGE'); }
    if (!got) return null;
    try { const v = JSON.parse(got.bytes.toString('utf8')); if (!isObj(v)) throw fail('BROKEN'); return v; } catch { throw fail('BROKEN'); }
  }

  /* ── 실행 파일 ── */
  const readRun = async (hash, comp, runId) => { if (!RUN_ID.test(runId || '')) throw fail('VALUE'); return readJson(segs(hash, comp, 'runs'), runId + '.json', MAX_RUN_BYTES); };
  const writeRun = async (hash, comp, run, guard) => {
    if (!RUN_ID.test(run?.runId || '')) throw fail('VALUE');
    const text = JSON.stringify(run);
    // 읽을 때의 한도를 넘는 파일은 쓰지 않는다(쓰고 나서 BROKEN이 되지 않게)
    if (Buffer.byteLength(text, 'utf8') > MAX_RUN_BYTES) throw fail('STORAGE');
    return writeAtomic(segs(hash, comp, 'runs'), run.runId + '.json', text, guard);
  };
  async function listRunIds(hash, comp) {
    const dirReal = await existingDir(segs(hash, comp, 'runs'));
    if (!dirReal) return [];
    let names;
    try { names = await io.readdir(dirReal); } catch (e) { if (e?.code === 'ENOENT') return []; throw fail('STORAGE'); }
    return names.filter(n => n.endsWith('.json') && RUN_ID.test(n.slice(0, -5))).map(n => n.slice(0, -5));
  }
  async function removeRun(hash, comp, runId) {
    if (!RUN_ID.test(runId || '')) return;
    const dirReal = await existingDir(segs(hash, comp, 'runs'));
    if (!dirReal) return;
    const file = path.join(dirReal, runId + '.json');
    let st;
    try { st = await io.lstat(file); } catch (e) { if (e?.code === 'ENOENT') return; throw fail('STORAGE'); }
    if (st.isSymbolicLink() || !st.isFile()) return;
    try { await io.rm(file, {force: true}); } catch (e) { if (e?.code !== 'ENOENT') throw fail('STORAGE'); }
  }

  /* ── index.json ── */
  const emptyIndex = () => ({version: 1, rev: 0, runs: [], openedEvents: [], completedEvents: [], requests: [], countedRunIds: []});
  /* 원장 읽기. 파일이 없을 때만 빈 원장이다. 깨진 원장(BROKEN)은 그대로 올려 빈 원장으로 덮어쓰지 않는다 */
  async function readIndex(hash, comp) {
    const v = await readJson(segs(hash, comp), 'index.json', MAX_INDEX_BYTES);
    const out = emptyIndex();
    if (!v) return out;
    // 칸의 자료형이 틀린 원장은 빈 목록으로 덮지 않고 깨진 원장으로 올린다
    if (['runs', 'openedEvents', 'completedEvents', 'requests', 'countedRunIds'].some(k => v[k] !== undefined && !Array.isArray(v[k]))) throw fail('BROKEN');
    if (Number.isSafeInteger(v.rev) && v.rev >= 0) out.rev = v.rev;
    if (Array.isArray(v.runs)) {
      const rows = v.runs.filter(r => isObj(r) && RUN_ID.test(r.runId || ''));
      // 끝나지 않은 실행은 하나도 버리지 않는다. 끝난 실행만 최신 순으로 한도 안에 둔다
      const terminal = rows.filter(r => TERMINAL.includes(r.status)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, MAX_TERMINAL_ROWS);
      const keep = new Set(terminal.map(r => r.runId));
      out.runs = rows.filter(r => !TERMINAL.includes(r.status) || keep.has(r.runId));
    }
    if (Array.isArray(v.openedEvents)) out.openedEvents = v.openedEvents.filter(e => isObj(e) && typeof e.date === 'string' && typeof e.roomSessionId === 'string');
    if (Array.isArray(v.completedEvents)) out.completedEvents = v.completedEvents.filter(e => isObj(e) && typeof e.date === 'string' && RUN_ID.test(e.runId || ''));
    if (Array.isArray(v.requests)) out.requests = v.requests.filter(r => isObj(r) && typeof r.key === 'string').slice(-100);
    if (Array.isArray(v.countedRunIds)) out.countedRunIds = [...new Set(v.countedRunIds.filter(id => RUN_ID.test(id || '')))].slice(-MAX_COUNTED);
    return out;
  }
  /* 원장 쓰기. 한도를 넘으면 오래된 요청 기억부터 덜고, 그래도 넘으면 STORAGE로 멈춘다(읽을 수 없는 원장을 만들지 않는다) */
  /* 새 실행이 원장에 확정된 횟수. 지우기가 확인 열쇠를 본 뒤 지움 세대를 올리는 순간까지 새 실행이 끼지 않았는지 기다림 없이 본다(GC2) */
  const commits = new Map(); // 칸 -> {rev, n}
  const revStamp = (hash, comp) => commits.get(hash + '/' + comp)?.n ?? 0;
  const noteRev = (hash, comp, rev) => { const k = hash + '/' + comp, c = commits.get(k); if (!c || c.rev !== rev) commits.set(k, {rev, n: (c?.n ?? 0) + 1}); };
  /* 칸을 비우거나 세대를 올리면 원장 판본이 처음부터 다시 세어진다. 같은 rev가 다시 나와도 횟수는 반드시 오르게 기준을 놓는다(E2) */
  const forgetRev = (hash, comp) => { const k = hash + '/' + comp, c = commits.get(k); commits.set(k, {rev: null, n: (c?.n ?? 0) + 1}); };
  async function writeIndex(hash, comp, index, guard) {
    let text = JSON.stringify(index);
    while (Buffer.byteLength(text, 'utf8') > MAX_INDEX_BYTES && Array.isArray(index.requests) && index.requests.length) {
      index.requests.splice(0, Math.max(1, Math.ceil(index.requests.length / 4)));
      text = JSON.stringify(index);
    }
    if (Buffer.byteLength(text, 'utf8') > MAX_INDEX_BYTES) throw fail('STORAGE');
    const rev = index.rev;
    return writeAtomic(segs(hash, comp), 'index.json', text, guard, () => noteRev(hash, comp, rev));
  }
  /* 14일 창 밖 행을 거둔다. 실행 30건 정리와 따로 돈다 */
  function rollIndex(index, at = now()) {
    const from = shiftDays(at, -(ROLLING_DAYS - 1));
    index.openedEvents = index.openedEvents.filter(e => e.date >= from);
    index.completedEvents = index.completedEvents.filter(e => e.date >= from);
    index.requests = index.requests.filter(r => Number.isFinite(r.at) && at - r.at < DAY).slice(-100);
    return index;
  }
  /* 실제 방 진입만 roomSessionId마다 한 번 */
  function recordOpened(index, {roomSessionId, at = now()}) {
    if (typeof roomSessionId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(roomSessionId)) return false;
    if (index.openedEvents.some(e => e.roomSessionId === roomSessionId)) return false;
    index.openedEvents.push({date: dateOf(at), at, roomSessionId});
    return true;
  }
  /* 완료는 runId마다 평생 한 번만 센다. 14일 창이 지나 completedEvents에서 거둬도 countedRunIds는 남는다 */
  function recordCompleted(index, {runId, at = now()}) {
    if (!RUN_ID.test(runId || '')) return false;
    if (!Array.isArray(index.countedRunIds)) index.countedRunIds = [];
    if (index.countedRunIds.includes(runId) || index.completedEvents.some(e => e.runId === runId)) return false;
    index.completedEvents.push({date: dateOf(at), runId});
    index.countedRunIds.push(runId);
    if (index.countedRunIds.length > MAX_COUNTED) index.countedRunIds = index.countedRunIds.slice(-MAX_COUNTED);
    return true;
  }
  function rolling(index, at = now()) {
    const from = shiftDays(at, -(ROLLING_DAYS - 1)), to = dateOf(at);
    const inWin = e => e.date >= from && e.date <= to;
    return {visits: new Set(index.openedEvents.filter(inWin).map(e => e.roomSessionId)).size,
      completed: new Set(index.completedEvents.filter(inWin).map(e => e.runId)).size, from, to};
  }
  /* 실행 목록을 고친다. 종료 상태만 최신 30건 밖을 지운다(돌려준 runId 목록의 파일은 부른 이가 지운다) */
  function upsertRun(index, row) {
    const i = index.runs.findIndex(r => r.runId === row.runId);
    // 판본(rev): 실행이 새로 생기면 올린다(지우기 확인 열쇠가 발급 뒤 새로 생긴 실행까지 지우지 않게)
    if (i >= 0) index.runs[i] = {...index.runs[i], ...row}; else { index.runs.push(row); index.rev = (Number.isSafeInteger(index.rev) ? index.rev : 0) + 1; }
    index.runs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const terminal = index.runs.filter(r => TERMINAL.includes(r.status));
    const drop = terminal.slice(KEEP_RUNS).map(r => r.runId);
    index.runs = index.runs.filter(r => !drop.includes(r.runId));
    return drop;
  }
  const requestGet = (index, key) => index.requests.find(r => r.key === key) || null;
  function requestPut(index, key, result, at = now()) {
    let kept = isObj(result) ? result : {ok: false};
    // 기억할 답은 작은 묶음만(원장 크기 보호). 넘치면 ok · code · runId만 남긴다
    if (Buffer.byteLength(JSON.stringify(kept), 'utf8') > MAX_REQUEST_RESULT_BYTES) {
      kept = {ok: kept.ok === true, ...(typeof kept.code === 'string' ? {code: kept.code.slice(0, 64)} : {}), ...(RUN_ID.test(kept.runId || '') ? {runId: kept.runId} : {})};
    }
    index.requests = index.requests.filter(r => r.key !== key);
    index.requests.push({key, at, result: kept});
    index.requests = index.requests.slice(-100);
  }

  /* ── 지움 세대(wipeEpoch) ── */
  /* 파일이 없을 때만 0에서 시작한다. 읽기 실패 · 깨진 파일은 그대로 올리고 기억하지 않는다(다음 호출이 다시 읽는다) */
  /* 있는 wipe.json의 세대 · 지움 대기 · 요청 칸이 틀리면 0 · []으로 덮지 않고 BROKEN이다.
     recoverBroken(지우기 전용)일 때만 읽을 수 있는 칸은 그대로, 읽을 수 없는 세대는 남은 실행의 세대로 잇는다. 손님이 지우라고 하지 않은 공간은 세대도 지움 대기도 건드리지 않는다(GC3) */
  const epochOk = x => Number.isSafeInteger(x) && x >= 0;
  /* 남은 실행 파일에 적힌 가장 큰 지움 세대(없거나 못 읽으면 0) */
  /* 실행 목록이나 실행 파일을 읽지 못하면(EIO 등) 0으로 치지 않고 STORAGE로 멈춘다. 복구 쓰기를 하지 않고 기존 기록을 그대로 둔다(GE2).
     내용이 깨진 실행 파일(BROKEN)만 세대 근거에서 뺀다 */
  async function runEpoch(hash, comp) {
    let max = 0;
    for (const id of await listRunIds(hash, comp)) {
      let r = null;
      try { r = await readRun(hash, comp, id); } catch (e) { if (e?.code !== 'BROKEN') throw fail('STORAGE'); }
      if (epochOk(r?.wipeEpoch)) max = Math.max(max, r.wipeEpoch);
    }
    return max;
  }
  const requestOk = r => isObj(r) && typeof r.key === 'string' && Number.isFinite(r.at) && isObj(r.result);
  /* 회원 삭제(cut(hash))가 메모리 세대를 비운 횟수. 비우기 전에 시작한 읽기가 끝나며 옛 세대를 다시 올리지 않게 한다(5회차 GD1) */
  const epochDrops = new Map();
  async function loadEpochs(hash, {recoverBroken = false} = {}) {
    if (epochs.has(hash)) return epochs.get(hash);
    const drop = epochDrops.get(hash) ?? 0;
    let v;
    try {
      v = await readJson(memberSegs(hash), 'wipe.json', MAX_WIPE_BYTES);
      if (v && (!epochOk(v.personal) || !epochOk(v.company) || !Array.isArray(v.pending) || !v.pending.every(c => COMPARTMENTS.includes(c))
        || (v.requests !== undefined && !Array.isArray(v.requests)))) throw fail('BROKEN');
    } catch (err) {
      if (err?.code !== 'BROKEN' || !recoverBroken) throw err;
      // 확인 토큰 검증·새 wipe.json 확정 전에는 메모리 epochs를 오염시키지 않는다(GA1 · GA37 · CA3)
      const pending = Array.isArray(v?.pending) ? COMPARTMENTS.filter(c => v.pending.includes(c)) : [];
      // 정상인 지우기 영수증은 하나씩 보고 남긴다. 손상된 항목만 뺀다(GE1)
      const requests = Array.isArray(v?.requests) ? v.requests.filter(requestOk).slice(-MAX_WIPE_REQUESTS) : [];
      return {personal: epochOk(v?.personal) ? v.personal : await runEpoch(hash, 'personal'), company: epochOk(v?.company) ? v.company : await runEpoch(hash, 'company'), pending, requests, _recovered: true};
    }
    const e = {personal: v ? v.personal : 0, company: v ? v.company : 0, pending: v ? [...v.pending] : [],
      requests: Array.isArray(v?.requests) ? v.requests.filter(requestOk).slice(-MAX_WIPE_REQUESTS) : []};
    // 읽는 사이 회원 삭제가 메모리를 비웠으면 읽은 값을 캐시에 올리지 않는다(다음 읽기가 디스크에서 새로 읽는다)
    if (!epochs.has(hash) && (epochDrops.get(hash) ?? 0) === drop) epochs.set(hash, e);
    return epochs.get(hash) ?? e;
  }
  const epochNow = (hash, comp) => epochs.get(hash)?.[comp] ?? 0;
  const epochKnown = hash => epochs.has(hash);
  /* 앱의 삭제 차례(data-wipe.cjs)가 그 칸을 비운 횟수. 디스크의 지움 세대와 달리 이 프로세스에서만 쓴다.
     wipe.json까지 함께 지우는 회원 삭제에서도, 그 전에 받은 요청과 돌던 실행이 멈추게 한다 */
  const cuts = new Map();
  const cutNow = (hash, comp) => cuts.get(hash + '/' + comp) ?? 0;
  function cut(hash, comp = null) {
    for (const c of comp ? [comp] : COMPARTMENTS) { cuts.set(hash + '/' + c, cutNow(hash, c) + 1); forgetRev(hash, c); }
    // 회원 삭제는 wipe.json도 지운다. 메모리에 옛 세대가 남으면 새 실행이 옛 세대로 적혀 앱을 다시 켠 뒤 열리지 않는다
    if (!comp) { epochs.delete(hash); epochDrops.set(hash, (epochDrops.get(hash) ?? 0) + 1); }
  }
  /* 요청을 받을 때 잡은 지움 세대와 비운 횟수가 그대로인가 */
  const sameEpoch = held => epochNow(held.memberHash, held.compartment) === held.epoch && (held.cut === undefined || cutNow(held.memberHash, held.compartment) === held.cut);
  /* 다음 세대를 디스크에 먼저 확정하고, 성공한 뒤에만 메모리에 올린다(그 순간부터 모든 쓰기와 하위 실행이 막힌다).
     디스크 기록이 실패하면 메모리는 그대로 두고 예외를 올린다(지우기가 실패로 끝나 다시 시도할 수 있다) */
  /* wipe.json 한 장: 세대 · 지움 대기 · 최근 지우기 요청의 답(requestId 멱등, 최대 50건 · 24시간) */
  /* 128KiB를 넘으면 세대 · 지움 대기는 두고 오래된 요청 답부터 던다 */
  const writeWipe = (hash, doc, guard, onCommit) => {
    const kept = {...doc, requests: Array.isArray(doc.requests) ? [...doc.requests] : []};
    let text = JSON.stringify(kept);
    while (Buffer.byteLength(text, 'utf8') > MAX_WIPE_BYTES && kept.requests.length) { kept.requests.shift(); text = JSON.stringify(kept); }
    if (Buffer.byteLength(text, 'utf8') > MAX_WIPE_BYTES) throw fail('STORAGE');
    doc.requests = kept.requests;
    return writeAtomic(memberSegs(hash), 'wipe.json', text, guard, onCommit);
  };
  const liveRequests = (e, at) => e.requests.filter(r => at - r.at < DAY && r.at <= at + DAY).slice(-MAX_WIPE_REQUESTS);
  async function bumpEpoch(hash, comps, guard = () => {}, {recoverBroken = false} = {}) {
    const e = await loadEpochs(hash, {recoverBroken});
    for (const c of comps) checkComp(c);
    const next = {personal: e.personal, company: e.company, pending: [...e.pending], requests: e.requests};
    for (const c of comps) { next[c] += 1; if (!next.pending.includes(c)) next.pending.push(c); }
    guard();
    // 디스크에 확정된 바로 그 순간 메모리 세대도 올린다(그 사이에 다른 쓰기가 옛 세대로 끼지 않게)
    await writeWipe(hash, next, guard, () => { epochs.set(hash, Object.assign(epochs.get(hash) || {}, next)); for (const c of comps) forgetRev(hash, c); });
    return {...next, pending: [...next.pending]};
  }
  /* receipt({key, result, at})가 있으면 그 지우기의 답을 같은 쓰기에 영수증으로 남긴다 */
  async function clearPending(hash, comps, guard = () => {}, receipt = null) {
    const e = await loadEpochs(hash);
    const pending = e.pending.filter(c => !comps.includes(c));
    let requests = e.requests;
    if (receipt && typeof receipt.key === 'string') {
      const at = Number.isFinite(receipt.at) ? receipt.at : now();
      let kept = isObj(receipt.result) ? receipt.result : {ok: false};
      if (Buffer.byteLength(JSON.stringify(kept), 'utf8') > MAX_REQUEST_RESULT_BYTES) kept = {ok: kept.ok === true, ...(typeof kept.scope === 'string' ? {scope: kept.scope} : {})};
      requests = [...liveRequests(e, at).filter(r => r.key !== receipt.key), {key: receipt.key, at, result: kept}].slice(-MAX_WIPE_REQUESTS);
    }
    guard();
    await writeWipe(hash, {personal: e.personal, company: e.company, pending, requests}, guard);
    e.pending = pending; e.requests = requests;
  }
  async function getWipeRequest(hash, key, at = now()) {
    const e = await loadEpochs(hash);
    return liveRequests(e, at).find(r => r.key === key) || null;
  }
  /* 칸의 원장(index.json) · 실행 파일(승인 확인 포함)과 치프의 임시 파일만 지운다. 이름이 치프 것이 아닌 파일 · 폴더는 건드리지 않는다.
     치프 파일 하나라도 못 지우면(권한 · 사용 중 등) 예외를 올려 부른 이가 지움 대기를 풀지 못하게 한다 */
  /* 지우기 직전 폴더가 처음 본 그 폴더인지(경로를 링크 · 다른 폴더로 바꿔 넣지 않았는지) 본다 */
  const sameDirOf = dirReal => {
    const lstatSync = syncOf(sio, 'lstatSync');
    let first;
    try { first = lstatSync(dirReal, {bigint: true}); } catch (e) { if (e?.code === 'ENOENT') return null; throw fail('STORAGE'); }
    return () => {
      let st;
      try { st = lstatSync(dirReal, {bigint: true}); } catch { throw fail('STORAGE'); }
      if (st.isSymbolicLink() || !sameFile(st, first)) throw fail('STORAGE');
    };
  };
  async function removeOwned(dirReal, owned, guard = () => {}) {
    const sameDir = sameDirOf(dirReal);
    if (!sameDir) return;
    let names;
    try { names = await io.readdir(dirReal); } catch (e) { if (e?.code === 'ENOENT') return; throw fail('STORAGE'); }
    for (const n of names) {
      if (!owned(n)) continue;
      const f = path.join(dirReal, n);
      let st;
      try { st = await io.lstat(f); } catch (e) { if (e?.code === 'ENOENT') continue; throw fail('STORAGE'); }
      if (st.isDirectory() && !st.isSymbolicLink()) throw fail('STORAGE');
      guard(); sameDir();
      try { await io.rm(f, {force: true}); } catch { throw fail('STORAGE'); }
    }
    let left;
    try { left = (await io.readdir(dirReal)).filter(owned); } catch (e) { if (e?.code === 'ENOENT') return; throw fail('STORAGE'); }
    if (left.length) throw fail('STORAGE');
    // 비었을 때만 폴더를 거둔다. 치프 것이 아닌 파일이 남아 비지 않은 것만 받아들인다
    try { await io.rmdir(dirReal); } catch (e) { if (!['ENOTEMPTY', 'EEXIST', 'ENOENT'].includes(e?.code)) throw fail('STORAGE'); }
  }
  async function wipeCompartment(hash, comp, guard = () => {}) {
    checkComp(comp);
    const dirReal = await existingDir(segs(hash, comp));
    if (!dirReal) return;
    const runs = await existingDir(segs(hash, comp, 'runs'));
    if (runs) await removeOwned(runs, ownedRunName, guard);
    // 치프가 만든 일회용 작업 폴더(tmp-run-<uuid>)도 거둔다. 링크 · 정션이면 건드리지 않는다
    let names = [];
    const sameDir = sameDirOf(dirReal);
    try { names = await io.readdir(dirReal); } catch (e) { if (e?.code !== 'ENOENT') throw fail('STORAGE'); }
    for (const n of names.filter(x => TMP_RUN.test(x))) {
      const f = path.join(dirReal, n);
      let st;
      try { st = await io.lstat(f); } catch (e) { if (e?.code === 'ENOENT') continue; throw fail('STORAGE'); }
      if (st.isSymbolicLink() || !st.isDirectory()) continue;
      guard(); sameDir?.();
      // Windows에서 CLI가 막 놓은 폴더의 EBUSY는 잠깐 다시 해 본다
      try { await io.rm(f, {recursive: true, force: true, maxRetries: 3, retryDelay: 50}); } catch { throw fail('STORAGE'); }
    }
    await removeOwned(dirReal, ownedCompName, guard);
    forgetRev(hash, comp);
  }
  /* 계획 · 검수 차례의 CLI가 쓸 회원 · 칸별 일회용 빈 폴더(부른 이가 끝나면 지운다) */
  async function ensureTempRunDir(hash, comp) {
    return ensureDir(segs(hash, comp, 'tmp-run-' + crypto.randomUUID()));
  }

  /* ── 지우기 확인 열쇠 ── */
  const secret = crypto.randomBytes(32);
  function confirmBinding(hash, scope, comp, targetVersion, expiresAt) {
    return {memberHash: hash, op: 'wipe', scope, targetCompartment: scope === 'compartment' ? comp : 'all', targetVersion, expiresAt};
  }
  /* 대상 판본: 지움 세대와 칸 원장의 판본(rev), 이 프로세스에서 그 칸을 비운 횟수. 비운 뒤 새로 만든 원장은 세대와 판본이 처음부터 다시 세어져 옛 열쇠와 겹칠 수 있다. rev는 칸이면 숫자, 회원이면 {personal, company}다 */
  const versionOf = (hash, scope, comp, rev) => {
    const e = epochs.get(hash) || {personal: 0, company: 0};
    const r = c => (rev == null ? '' : ':' + (scope === 'member' ? rev?.[c] ?? 0 : rev)) + '#' + cutNow(hash, c);
    return scope === 'member' ? e.personal + r('personal') + ':' + e.company + r('company') : String(e[comp] ?? 0) + r(comp);
  };
  function issueConfirmToken(hash, scope, comp, at = now(), rev = null) {
    const targetVersion = versionOf(hash, scope, comp, rev);
    const b = confirmBinding(hash, scope, comp, targetVersion, at + CONFIRM_TTL);
    const mac = crypto.createHmac('sha256', secret).update(canonical(b)).digest('hex');
    return Buffer.from(JSON.stringify({...b, mac})).toString('base64url');
  }
  function verifyConfirmToken(token, {hash, scope, comp, at = now(), rev = null}) {
    let v;
    try { v = JSON.parse(Buffer.from(String(token || ''), 'base64url').toString('utf8')); } catch { return false; }
    if (!isObj(v) || typeof v.mac !== 'string') return false;
    const {mac, ...b} = v;
    const want = crypto.createHmac('sha256', secret).update(canonical(b)).digest('hex');
    const macBuf = Buffer.from(mac, 'utf8'), wantBuf = Buffer.from(want, 'utf8');
    if (macBuf.length !== wantBuf.length || !crypto.timingSafeEqual(macBuf, wantBuf)) return false;
    if (b.op !== 'wipe' || b.memberHash !== hash || b.scope !== scope) return false;
    if (b.targetCompartment !== (scope === 'compartment' ? comp : 'all')) return false;
    if (!Number.isFinite(b.expiresAt) || at > b.expiresAt) return false;
    return b.targetVersion === versionOf(hash, scope, comp, rev);
  }

  /* ── 경계 가드 ── */
  function assertCustomerBoundary(target, {memberHash, compartment, allowedFolders = []} = {}) {
    if (typeof target !== 'string' || !target || target.length > 4096 || /\u0000/.test(target) || !path.isAbsolute(target)) throw fail('ORIGIN_BOUNDARY_VIOLATION');
    checkHash(memberHash); checkComp(compartment);
    // Windows가 같은 이름으로 여는 끝 점 · 공백 조각과 NTFS 대체 데이터 스트림(:stream / ::$DATA)은 받지 않는다
    const trailing = p => process.platform === 'win32' && p.split(/[\\/]+/).some(seg => seg && seg !== '.' && seg !== '..' && /[.\s]$/u.test(seg));
    const hasAds = p => process.platform === 'win32' && stripLongPrefix(p).split(/[\\/]+/).some((seg, idx) => seg.includes(':') && !(idx === 0 && /^[A-Za-z]:$/.test(seg)));
    if (trailing(target) || hasAds(target) || (process.platform === 'win32' && winDevicePath(target))) throw fail('ORIGIN_BOUNDARY_VIOLATION');
    // 네트워크 공유(\\server\share)는 같은 공유를 허용한 폴더가 없으면 원격 서버를 조회하기 전에 막는다. 링크가 가리키는 공유도 같다.
    // 손님이 허용한 폴더 자체가 공유로 이어진 링크면 그 공유는 허용한 것이다(직접 적은 공유로 갈리지 않을 때만 푼다)
    const folders = (Array.isArray(allowedFolders) ? allowedFolders : []).filter(f => typeof f === 'string' && path.isAbsolute(f));
    const direct = new Set(folders.map(f => shareOf(f)).filter(Boolean));
    let linked = null;
    const shareOk = share => {
      if (direct.has(share)) return true;
      if (!linked) { linked = new Set(); for (const f of folders) if (!shareOf(f)) try { realOf(f, sio, null, {shareOk: s => { linked.add(s); return true; }}); } catch { /* 풀리지 않는 폴더 */ } }
      return linked.has(share);
    };
    const share = shareOf(target);
    if (share && !shareOk(share)) throw fail('ORIGIN_BOUNDARY_VIOLATION');
    const lexical = path.resolve(target);
    const reals = [];
    // .. 이 든 경로는 링크를 푼 자리와 글자로 접은 자리를 모두 본다(하위 기능이 어느 쪽으로 열어도 허용 안이게)
    try { for (const p of target.split(/[\\/]+/).includes('..') ? [target, lexical] : [target]) reals.push(realOf(p, sio, null, {shareOk})); } catch { throw fail('ORIGIN_BOUNDARY_VIOLATION'); }
    // 금지 조각은 원본 · 정규화 · 실제 경로와 끝 점 · 공백 · 스트림 꼬리를 걷은 이름까지 함께 대조한다
    for (const p of [target, lexical, ...reals]) for (const seg of p.split(/[\\/]+/)) {
      if (!seg) continue;
      const baseSeg = seg.includes(':') && !/^[A-Za-z]:$/.test(seg) ? seg.slice(0, seg.indexOf(':')) : seg;
      // 끝 한 글자 조사가 붙은 조각(경로 뒤 「를」 「의」)도 함께 대조한다
      if ([seg, baseSeg, baseSeg.replace(/[.\s]+$/u, ''), baseSeg.replace(/(?:로|을|를|의|은|는|이|가|도|만)$/u, '')].some(x => FORBIDDEN_SEGMENT_DIGESTS.has(segmentDigest(x)))) throw fail('ORIGIN_BOUNDARY_VIOLATION');
    }
    const ud = userDataReal();
    let app = null;
    if (appRoot) { try { app = realOf(appRoot, sio); } catch { app = path.resolve(appRoot); } }
    const mine = path.join(ud, ROOT_NAME, 'm-' + memberHash, compartment);
    const checkReal = r => {
      // userData · 앱 설치 트리를 품는 위쪽 폴더도 받지 않는다(그 아래를 통째로 건넬 수 있다)
      if (inside(r, ud, true, sio) || (app && inside(r, app, true, sio))) throw fail('ORIGIN_BOUNDARY_VIOLATION');
      if (inside(mine, r, false, sio)) return r;
      if (inside(ud, r, true, sio)) throw fail('ORIGIN_BOUNDARY_VIOLATION');
      if (app && inside(app, r, true, sio)) throw fail('ORIGIN_BOUNDARY_VIOLATION');
      for (const f of folders) {
        if (trailing(f)) continue;
        let allowed;
        try { allowed = realOf(f, sio); } catch { continue; }
        // userData · 앱 트리의 안이거나 그 위인 허용 폴더는 허용으로 치지 않는다
        if (inside(ud, allowed, true, sio) || inside(allowed, ud, true, sio) || (app && (inside(app, allowed, true, sio) || inside(allowed, app, true, sio)))) continue;
        if (inside(allowed, r, false, sio)) return r;
      }
      throw fail('ORIGIN_BOUNDARY_VIOLATION');
    };
    const verified = reals.map(checkReal)[0];
    // 한글 끝 한 글자 조사(을·를 등)가 붙어 ENOENT로 보이지만 조사를 뗀 경로가 실제 링크·정션·파일로 존재하면 그 경로도 경계 검사를 통과해야 한다(Carbon R4 #3)
    if (/(?:을|를|은|는|이|가|로|의|도|만)$/u.test(target)) {
      const lstatSync = syncOf(sio, 'lstatSync');
      let targetMissing = false;
      try { lstatSync(target); } catch (e) { if (e?.code === 'ENOENT') targetMissing = true; }
      if (targetMissing) {
        const stripped = target.slice(0, -1);
        let strippedExists = false;
        try { lstatSync(stripped); strippedExists = true; } catch { /* 없음 */ }
        if (strippedExists) {
          let strippedReal;
          try { strippedReal = realOf(stripped, sio, null, {shareOk}); } catch { throw fail('ORIGIN_BOUNDARY_VIOLATION'); }
          for (const seg of strippedReal.split(/[\\/]+/)) {
            if (seg && FORBIDDEN_SEGMENT_DIGESTS.has(segmentDigest(seg))) throw fail('ORIGIN_BOUNDARY_VIOLATION');
          }
          checkReal(strippedReal);
        }
      }
    }
    return verified;
  }

  return {root, line, login, memberHashOf, readRun, writeRun, listRunIds, removeRun, readIndex, writeIndex, rollIndex, recordOpened, recordCompleted,
    rolling, upsertRun, requestGet, requestPut, loadEpochs, epochNow, epochKnown, sameEpoch, cutNow, cut, bumpEpoch, clearPending, getWipeRequest, revStamp, wipeCompartment, ensureTempRunDir,
    issueConfirmToken, verifyConfirmToken, assertCustomerBoundary, buildWhitelistedEnv, compDir, memberDir, existingDir};
}

module.exports = {createChiefStore, memberHashOf, canonical, digestOf, sha256, buildWhitelistedEnv, segmentDigest, FORBIDDEN_SEGMENT_DIGESTS, ENV_ALLOW,
  COMPARTMENTS, TERMINAL, HELD, KEEP_RUNS, ROLLING_DAYS, RUN_ID, dateOf, shiftDays, DAY, CONFIRM_TTL, realOf, inside, stripLongPrefix, winDevicePath, MAX_RUN_BYTES, MAX_INDEX_BYTES};
