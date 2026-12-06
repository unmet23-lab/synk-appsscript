'use strict';
/**
 * Claude 로컬 예약 자동 계정 순환(tools/클로드예약) 공용 도우미.
 *
 * - 목록(목록.json) 읽기와 스키마 검사, 상태 폴더 · 앱 예약 폴더 기본값, 원자적 쓰기, 상태 잠금(OS 커널 잠금),
 *   어댑터 지시문 · 정지 스텁 만들기, 오래된 로그 정리를 맡는다.
 * - 공개 저장소다. 계정 · 이메일 · 개인 경로는 여기 적지 않는다. 경로는 모두 환경변수나 홈 폴더에서 런타임에 정한다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { OS잠금 } = require('../../lib/OS잠금.js');

const SCHEMA = 'synk-claude-sched/v1';
const STATE_SCHEMA = 'synk-claude-sched-state/v1';
const STOP_MARKER = '<!-- SYNK_CLAUDE_SCHED_STOPPED -->';
const CATALOG_PATH = path.join(__dirname, '..', '목록.json');
const ID_RE = /^[a-z0-9-]+$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MODES = new Set(['local-rotate', 'server-stopped', 'app-keep']);
const WORKTREES = new Set(['light', 'full']);
const PRECHECKS = new Set(['origin-board-next']);
const DAYS = new Set(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
const MODEL_RE = /^claude-[a-z0-9-]+$/;

// 12-05 synk-daily-mail-sweep처럼 사람이 쓴 레거시 정지 글 — 이관 정지 전용 문구와 즉시 종료 문구가 함께 있어야 한다.
const LEGACY_STOP_RE = /(?:완전\s*이관되어\s*정지된\s*예약|이관\s*완료\s*\(\s*정지\s*\)|24시간\s*서버\s*이관\s*완료\s*\(\s*정지\s*\))/;
const LEGACY_EXIT_RE = /(?:즉시\s*종료|아무\s*작업도\s*하지\s*않고)/;

/**
 * 정지 스텁인지 — 1순위 우리 마커, 2순위(레거시 1건 호환) 4000바이트 이하이면서 이관 정지 전용 문구와 즉시 종료 문구가 함께 있을 때만.
 * 「비상 정지 상태면 즉시 종료한다. 그 외에는 오늘 게시분을 올린다」 같은 정상 지시문은 스텁이 아니다.
 */
function isStoppedStub(text) {
  const s = String(text ?? '');
  if (s.includes(STOP_MARKER)) return true;
  if (Buffer.byteLength(s, 'utf8') > 4000) return false;
  return LEGACY_STOP_RE.test(s) && LEGACY_EXIT_RE.test(s);
}

function catalogError(msg) {
  const e = new Error(`목록.json 검사 실패: ${msg}`);
  e.code = 'CATALOG_INVALID';
  return e;
}

/** 목록을 읽고 검사한다. 어긋나면 CATALOG_INVALID를 던진다. */
function loadCatalog(customPath) {
  const p = customPath || CATALOG_PATH;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    throw catalogError(`읽기 실패(${e.message})`);
  }
  validateCatalog(data);
  return data;
}

function validateCatalog(data) {
  if (!data || typeof data !== 'object') throw catalogError('객체가 아님');
  if (data.schema !== SCHEMA) throw catalogError(`schema가 ${SCHEMA}가 아님`);
  const groups = data.concurrencyGroups;
  if (!groups || typeof groups !== 'object') throw catalogError('concurrencyGroups 없음');
  for (const [g, n] of Object.entries(groups)) {
    if (!ID_RE.test(g)) throw catalogError(`그룹 이름 형식: ${g}`);
    if (!Number.isInteger(n) || n < 1 || n > 8) throw catalogError(`그룹 ${g} 슬롯 수는 1~8`);
  }
  if (!Array.isArray(data.tasks)) throw catalogError('tasks 배열 없음');
  const ids = new Set();
  const names = new Set();
  for (const t of data.tasks) {
    if (!t || typeof t.id !== 'string' || !ID_RE.test(t.id)) throw catalogError(`id 형식: ${t && t.id}`);
    if (ids.has(t.id)) throw catalogError(`중복 id: ${t.id}`);
    ids.add(t.id);
    if (!MODES.has(t.mode)) throw catalogError(`${t.id}: 허용되지 않은 mode ${t.mode}`);
    if (t.mode !== 'local-rotate') continue;
    if (typeof t.taskName !== 'string' || !/^SYNK 클로드예약 [a-z0-9-]+$/.test(t.taskName)) throw catalogError(`${t.id}: taskName 형식`);
    if (names.has(t.taskName)) throw catalogError(`중복 taskName: ${t.taskName}`);
    names.add(t.taskName);
    if (!WORKTREES.has(t.worktree)) throw catalogError(`${t.id}: worktree는 light · full`);
    if (!Object.prototype.hasOwnProperty.call(groups, t.concurrencyGroup)) throw catalogError(`${t.id}: 없는 concurrencyGroup ${t.concurrencyGroup}`);
    if (!Number.isInteger(t.timeoutMin) || t.timeoutMin < 5 || t.timeoutMin > 600) throw catalogError(`${t.id}: timeoutMin은 5~600`);
    if (typeof t.model !== 'string' || !MODEL_RE.test(t.model)) throw catalogError(`${t.id}: model 형식`);
    if (t.precheck !== undefined && !PRECHECKS.has(t.precheck)) throw catalogError(`${t.id}: 모르는 precheck ${t.precheck}`);
    const s = t.schedule;
    if (!s || (s.type !== 'daily' && s.type !== 'weekly')) throw catalogError(`${t.id}: schedule.type은 daily · weekly`);
    if (!Array.isArray(s.times) || !s.times.length) throw catalogError(`${t.id}: schedule.times 없음`);
    for (const tm of s.times) if (typeof tm !== 'string' || !TIME_RE.test(tm)) throw catalogError(`${t.id}: 시각 형식 ${tm}`);
    if (new Set(s.times).size !== s.times.length) throw catalogError(`${t.id}: 같은 시각 중복`);
    if (s.type === 'weekly') {
      if (!Array.isArray(s.days) || !s.days.length) throw catalogError(`${t.id}: weekly는 days 필요`);
      for (const d of s.days) if (!DAYS.has(d)) throw catalogError(`${t.id}: 요일 형식 ${d}`);
    }
  }
  return true;
}

/** id로 local-rotate 작업을 찾는다. 형식이 틀리면 INVALID_ID, 없거나 local-rotate가 아니면 UNKNOWN_ID. */
function findRotateTask(catalog, id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) return { error: 'INVALID_ID' };
  const t = catalog.tasks.find((x) => x.id === id);
  if (!t || t.mode !== 'local-rotate') return { error: 'UNKNOWN_ID' };
  return { task: t };
}

function localAppData(env) {
  return env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
}

/** 상태 폴더 — SYNK_CLAUDE_SCHED_DIR > Windows %LOCALAPPDATA%\synk\claude-sched > ~/.local/share/synk/claude-sched > tmp */
function defaultStateDir(env = process.env, platform = process.platform) {
  if (env.SYNK_CLAUDE_SCHED_DIR) return path.resolve(env.SYNK_CLAUDE_SCHED_DIR);
  if (platform === 'win32') return path.join(localAppData(env), 'synk', 'claude-sched');
  let home = '';
  try { home = os.homedir(); } catch { /* 없음 */ }
  return home ? path.join(home, '.local', 'share', 'synk', 'claude-sched') : path.join(os.tmpdir(), 'synk-claude-sched');
}

/** Claude 데스크톱 앱 예약 폴더 — SYNK_CLAUDE_APP_TASKS_DIR > ~/.claude/scheduled-tasks */
function defaultAppTasksDir(env = process.env) {
  if (env.SYNK_CLAUDE_APP_TASKS_DIR) return path.resolve(env.SYNK_CLAUDE_APP_TASKS_DIR);
  return path.join(os.homedir(), '.claude', 'scheduled-tasks');
}

/**
 * .tmp에 다 쓴 뒤 rename으로 바꿔 끼운다. 지시문 · 백업 · 정본 · 상태에 개인 운영 내용이 들어 있어 기본 권한은 파일 0o600 · 새 폴더 0o700이다.
 * Windows에서는 chmod가 읽기 전용 표시만 다루므로 권한 설정 실패를 무해하게 넘긴다.
 */
function writeFileAtomic(p, text, { mode = 0o600, dirMode = 0o700, acl, ensurePrivate = true } = {}) {
  const parent = path.dirname(p);
  // 부모 폴더는 이미 있어도 본인만 쓰는 폴더로 잠근다(POSIX 0o700, Windows icacls — 실패하면 쓰지 않는다, GB3).
  // 같은 프로세스 재호출은 캐시로 비용이 없다. 앱 예약 폴더처럼 남의 폴더는 ensurePrivate: false로 권한을 건드리지 않는다.
  if (ensurePrivate !== false && dirMode === 0o700) ensurePrivateDir(parent, acl || {});
  else if (!fs.existsSync(parent)) fs.mkdirSync(parent, { recursive: true, ...(ensurePrivate !== false ? { mode: dirMode } : {}) });
  const tmp = `${p}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, text, { mode });
    try { fs.chmodSync(tmp, mode); } catch { /* Windows 등 — 무해 */ }
    fs.renameSync(tmp, p);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* 없음 */ }
    throw e;
  }
}

// ───────── 본인 전용 폴더(GA2) — POSIX 0o700, Windows는 icacls로 상속을 끊고 본인 SID만 남긴다(fail-closed) ─────────

const protectedDirCache = new Set();
let cachedWinUser = null;

function aclFail(msg, cause) {
  const e = new Error(`본인 전용 폴더 보호 실패: ${msg}`);
  e.code = 'ACL_PROTECT_FAILED';
  if (cause) e.cause = cause;
  return e;
}

/** 시험용 — 보호를 마친 경로 캐시와 현재 사용자 캐시를 비운다. */
function clearProtectedDirCache() {
  protectedDirCache.clear();
  cachedWinUser = null;
}

function windowsSystemTool(name, env = process.env) {
  const root = env.SystemRoot || env.SYSTEMROOT || env.windir || env.WINDIR || 'C:\\Windows';
  return path.win32.join(root, 'System32', name);
}

/** `whoami /user /fo csv /nh` → { name, sid } (secret-vault.cjs currentUser와 같은 해석) */
function parseWhoamiCsv(stdout) {
  const t = String(stdout || '').trim();
  const m = /"?(S-1-\d+(?:-\d+)+)"?\s*$/m.exec(t);
  if (!m) return null;
  const n = /^\s*"([^"]+)"\s*,/m.exec(t);
  return { sid: m[1], name: n ? n[1] : null };
}

/**
 * `icacls <dir>` 출력에서 본인(sid · *sid · name) 아닌 ACE 주체 목록과 본인 ACE가 있는지를 준다.
 * 줄 꼴: `<경로> 주체:(OI)(CI)(F)` 첫 줄, 이어서 `        주체:(…)`. 맨 끝 처리 요약 줄은 꼴이 달라 건너뛴다.
 */
function icaclsPrincipals(stdout, dir, user) {
  const mine = [user.sid, `*${user.sid}`, ...(user.name ? [user.name] : [])].map((x) => ` ${x.toLowerCase()}`);
  const prefix = String(dir).toLowerCase();
  const extras = [];
  let own = false;
  const seen = new Set();
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const m = /^(.*?):((?:\([^)]*\))+)\s*$/.exec(line);
    if (!m) continue;
    let raw = m[1];
    if (raw.toLowerCase().startsWith(prefix) && /\s/.test(raw[String(dir).length] || '')) raw = raw.slice(String(dir).length);
    const acct = raw.trim();
    if (!acct) continue;
    if (mine.some((x) => ` ${acct}`.toLowerCase().endsWith(x))) { own = true; continue; }
    const key = acct.toLowerCase();
    if (!seen.has(key)) { seen.add(key); extras.push(acct); }
  }
  return { extras, own };
}

/**
 * dir을 본인만 쓰는 폴더로 만든다(없으면 만든다). 실패하면 ACL_PROTECT_FAILED를 던진다(fail-closed).
 * - POSIX: mkdir 0o700 + chmod 0o700.
 * - Windows(platform === 'win32'): whoami로 SID → icacls /inheritance:r /grant:r *SID:(OI)(CI)(F) → icacls로 다시 읽어
 *   본인 말고 남은 ACE(관리자 권한 실행 때 붙는 BUILTIN\Administrators 등)가 있으면 한 번 /remove 뒤 재검증.
 * opts: { platform, spawnSyncImpl, env, force } — spawnSyncImpl을 주면 사용자 조회를 캐시하지 않는다(시험).
 */
function ensurePrivateDir(dir, opts = {}) {
  const platform = opts.platform || process.platform;
  const abs = path.resolve(dir);
  if (platform !== 'win32') {
    try {
      fs.mkdirSync(abs, { recursive: true, mode: 0o700 });
      fs.chmodSync(abs, 0o700);
    } catch (e) {
      throw aclFail(`${abs}: ${e.message}`, e);
    }
    return abs;
  }
  const key = `win32|${abs.toLowerCase()}`;
  if (!opts.force && protectedDirCache.has(key) && fs.existsSync(abs)) return abs;
  const env = opts.env || process.env;
  const spawnImpl = opts.spawnSyncImpl || spawnSync;
  const run = (exe, args) => {
    try {
      const r = spawnImpl(exe, args, { encoding: 'utf8', windowsHide: true, shell: false, timeout: 30_000 });
      return { code: r && r.status, stdout: String((r && r.stdout) || ''), stderr: String((r && r.stderr) || ''), error: r && r.error };
    } catch (error) {
      return { code: null, stdout: '', stderr: '', error };
    }
  };
  let user = opts.spawnSyncImpl ? null : cachedWinUser;
  if (!user) {
    const w = run(windowsSystemTool('whoami.exe', env), ['/user', '/fo', 'csv', '/nh']);
    user = w.code === 0 ? parseWhoamiCsv(w.stdout) : null;
    if (!user) throw aclFail('현재 사용자(SID)를 확인하지 못했다', w.error);
    if (!opts.spawnSyncImpl) cachedWinUser = user;
  }
  try { fs.mkdirSync(abs, { recursive: true }); } catch (e) { throw aclFail(`${abs}: ${e.message}`, e); }
  const icacls = windowsSystemTool('icacls.exe', env);
  const grant = `*${user.sid}:(OI)(CI)(F)`;
  const g = run(icacls, [abs, '/inheritance:r', '/grant:r', grant]);
  if (g.code !== 0) throw aclFail(`icacls 권한 걸기 실패(종료 ${g.code})`, g.error);
  let q = run(icacls, [abs]);
  if (q.code !== 0) throw aclFail(`icacls 확인 실패(종료 ${q.code})`, q.error);
  let seen = icaclsPrincipals(q.stdout, abs, user);
  if (seen.extras.length) {
    const args = [abs, '/inheritance:r'];
    for (const a of seen.extras) args.push('/remove', /^S-1-\d+(?:-\d+)+$/i.test(a) ? `*${a}` : a);
    args.push('/grant:r', grant);
    const c = run(icacls, args);
    if (c.code !== 0) throw aclFail(`본인 말고 다른 계정 권한을 지우지 못했다(종료 ${c.code})`, c.error);
    q = run(icacls, [abs]);
    if (q.code !== 0) throw aclFail(`icacls 재확인 실패(종료 ${q.code})`, q.error);
    seen = icaclsPrincipals(q.stdout, abs, user);
  }
  if (seen.extras.length) throw aclFail(`본인 말고 다른 계정 권한이 남았다: ${seen.extras.join(', ')}`);
  if (!seen.own) throw aclFail('본인 권한 줄을 확인하지 못했다');
  protectedDirCache.add(key);
  return abs;
}

// ───────── 정본 지시문 검사 · 정지 파일(GB8 · GB4) ─────────

/**
 * 정본(<상태>/skills/<id>/SKILL.md) 유효성 — 실행.js · 이관.js가 함께 쓴다.
 * ENOENT → NOT_MIGRATED, 그 밖 읽기 오류 → READ_ERROR, 비었거나 정지 스텁이거나 frontmatter뿐 → STUB_OR_MISSING.
 */
function validateCanonicalSkill(canonPath) {
  let raw;
  try { raw = fs.readFileSync(canonPath, 'utf8'); } catch (e) {
    if (e && e.code === 'ENOENT') return { ok: false, error: 'NOT_MIGRATED' };
    return { ok: false, error: 'READ_ERROR', detail: String(e && e.message || e) };
  }
  raw = raw.replace(/^\uFEFF/, '');
  if (!raw.trim() || isStoppedStub(raw)) return { ok: false, error: 'STUB_OR_MISSING' };
  const { body } = splitFrontmatter(raw);
  if (body.trim() === '') return { ok: false, error: 'STUB_OR_MISSING' };
  return { ok: true, raw, text: body };
}

/** 사람이 --끄기 · --켜기로 다루는 정지 파일 */
function disabledFlagPath(stateDir, id) {
  return path.join(stateDir, `disabled-${id}.flag`);
}

/** 되돌리기 · 예약 사전 등록이 만드는 원복 정지 파일 — 재이관(--실행) 성공 때만 지운다. */
function restoredFlagPath(stateDir, id) {
  return path.join(stateDir, `restored-${id}.flag`);
}

/** { stopAll, manual, restored, disabled, reason } — reason은 걸린 파일 이름(전체 > 수동 > 원복 차례) */
function getDisabledState(stateDir, id) {
  const stopAll = fs.existsSync(path.join(stateDir, 'disabled.flag'));
  const manual = fs.existsSync(disabledFlagPath(stateDir, id));
  const restored = fs.existsSync(restoredFlagPath(stateDir, id));
  const reason = stopAll ? 'disabled.flag' : manual ? `disabled-${id}.flag` : restored ? `restored-${id}.flag` : null;
  return { stopAll, manual, restored, disabled: stopAll || manual || restored, reason };
}

function unsafePath(msg) {
  const e = new Error(`안전하지 않은 경로: ${msg}`);
  e.code = 'UNSAFE_PATH';
  return e;
}

/**
 * rootDir 아래 parts(예: [id, 'SKILL.md'])로 가는 경로가 심볼릭 링크 · 정션으로 밖으로 새지 않는지 본다.
 * rootDir의 실제 경로(realpath)를 기준으로, 있는 칸마다 lstat이 링크가 아니고 realpath가 그 안이어야 한다.
 * 아직 없는 칸부터는 볼 것이 없다(쓰면 그 자리에 새로 생긴다). 어긋나면 UNSAFE_PATH를 던지고, 맞으면 최종 경로를 준다.
 */
function assertSafeChildPath(rootDir, parts) {
  const root = path.resolve(rootDir);
  const segs = Array.isArray(parts) ? parts : [parts];
  for (const seg of segs) {
    if (typeof seg !== 'string' || !seg || seg === '.' || seg === '..' || /[\\/]/.test(seg)) throw unsafePath(`칸 이름 ${seg}`);
  }
  const target = path.join(root, ...segs);
  let rootReal;
  try { rootReal = fs.realpathSync(root); } catch (e) {
    if (e.code === 'ENOENT') return target;
    throw e;
  }
  let cur = root;
  for (const seg of segs) {
    cur = path.join(cur, seg);
    let st;
    try { st = fs.lstatSync(cur); } catch (e) {
      if (e.code === 'ENOENT') return target;
      throw e;
    }
    if (st.isSymbolicLink()) throw unsafePath(`링크 · 정션 ${cur}`);
    const real = fs.realpathSync(cur);
    if (!isInside(rootReal, real)) throw unsafePath(`밖으로 나감 ${cur}`);
  }
  return target;
}

/** 상태 잠금(<stateDir>/state.lock.sqlite, 최대 10초 기다림) 안에서 fn을 돈다. fn이 약속이면 끝날 때 푼다. */
function withStateLock(stateDir, fn, { 기다림ms = 10000 } = {}) {
  const lock = OS잠금(path.join(stateDir, 'state.lock.sqlite'), { 기다림ms });
  if (lock.busy) {
    const e = new Error('상태 잠금을 얻지 못했다');
    e.code = 'STATE_LOCK_BUSY';
    throw e;
  }
  let result;
  try {
    result = fn();
  } catch (e) {
    lock.풀기();
    throw e;
  }
  if (result && typeof result.then === 'function') {
    return result.finally(() => lock.풀기());
  }
  lock.풀기();
  return result;
}

function emptyState() {
  return { schema: STATE_SCHEMA, updatedAt: null, tasks: {} };
}

function stateReadError(msg, cause) {
  const e = new Error(`상태 파일을 읽지 못해 덮어쓰지 않는다: ${msg}`);
  e.code = 'STATE_UNREADABLE';
  e.cause = cause;
  return e;
}

/**
 * state.json을 읽는다. 파일이 없을 때(ENOENT)만 빈 상태다.
 * strict면(updateState) 파일이 있는데 읽기 · 권한 · JSON 오류가 나면 빈 상태로 덮지 않게 STATE_UNREADABLE을 던진다.
 */
function readState(stateDir, { strict = false } = {}) {
  let raw;
  try {
    raw = fs.readFileSync(path.join(stateDir, 'state.json'), 'utf8');
  } catch (e) {
    if (e && e.code === 'ENOENT') return emptyState();
    if (strict) throw stateReadError(e.message, e);
    return emptyState();
  }
  let v;
  try { v = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch (e) {
    if (strict) throw stateReadError(`JSON ${e.message}`, e);
    return emptyState();
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    if (strict) throw stateReadError('객체가 아님');
    return emptyState();
  }
  if (!v.tasks || typeof v.tasks !== 'object' || Array.isArray(v.tasks)) {
    if (strict && v.tasks !== undefined) throw stateReadError('tasks가 객체가 아님');
    v.tasks = {};
  }
  return v;
}

function isPlainStateObject(v) {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v) && typeof v.then !== 'function'
    && v.tasks && typeof v.tasks === 'object' && !Array.isArray(v.tasks));
}

/** 잠금 → 읽기(strict) → mutator(state) → 원자적 저장. 저장한 상태를 돌려준다. */
function updateState(stateDir, mutator, { nowIso = new Date().toISOString() } = {}) {
  return withStateLock(stateDir, () => {
    const state = readState(stateDir, { strict: true });
    const ret = mutator(state);
    let next = state;
    if (ret !== undefined) {
      // 화살표 대입식(s => s.tasks.x = 1) · 약속 · 엉뚱한 값을 상태로 쓰지 않는다(CA2).
      if (!isPlainStateObject(ret)) {
        const e = new Error('updateState mutator가 상태 객체가 아닌 값을 돌려줬다 — 기존 state.json을 바꾸지 않는다');
        e.code = 'STATE_MUTATOR_INVALID';
        throw e;
      }
      next = ret;
    }
    next.schema = STATE_SCHEMA;
    next.updatedAt = nowIso;
    writeFileAtomic(path.join(stateDir, 'state.json'), `${JSON.stringify(next, null, 2)}\n`);
    return next;
  });
}

/** SKILL.md 앞 frontmatter(--- … ---)를 나눈다. */
function splitFrontmatter(text) {
  const s = String(text ?? '').replace(/^\uFEFF/, '');
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(s);
  if (!m) return { frontmatter: '', body: s };
  return { frontmatter: m[0], body: s.slice(m[0].length) };
}

/** 앱 예약 지시문 앞에 CLI 실행 안내 머리말을 붙인다(frontmatter는 뺀다). */
function buildAdapterPrompt({ task, skillText, worktreePath, nowIso = new Date().toISOString() }) {
  const { body } = splitFrontmatter(skillText);
  const where = worktreePath || '(지정된 작업 폴더)';
  const head = [
    '[자동 계정 순환 CLI 실행 안내]',
    `- 예약 작업: ${task.id} · 시작 ${nowIso} · 모델 ${task.model}`,
    `- 이미 전용 회차 워크트리 ${where} 안에서 origin/master 기준으로 시작했고 \`node tools/예약사본.js 들기 --실행\`을 마쳤다. EnterWorktree · ExitWorktree를 호출하지 말고 이 폴더에서 바로 진행하라.`,
    '- 지금은 Claude 데스크톱 앱이 아니라 `tools/오푸스워커.js --로컬`(솔리오 12개 구독 계정 자동 순환)로 돌고 있다. `mcp__ccd_session_mgmt__archive_session`, `mcp__ccd_session_mgmt__get_usage`, `SendUserFile` 같은 데스크톱 앱 전용 도구는 호출하지 마라.',
    '- Fable 하위 에이전트가 필요하면 바로 호출하되, 한도로 실패하면 Opus 5.5로 이어서 진행한다.',
    '- 작업을 마치면 `node tools/바로올리기.js`로 커밋 · push하고 `node tools/예약사본.js 끝 --실행`까지 완료하라. 워크트리 정리는 실행기가 깨끗할 때만 한다.',
    '- 아래 본문 가운데 세션 보관 · 앱 전용 도구를 부르라는 줄은 이 안내가 우선한다.',
    '',
    '---',
    '',
  ].join('\n');
  return head + body.replace(/^\s+/, '');
}

/** 앱 예약 SKILL.md를 갈아 끼울 정지 스텁. frontmatter를 주면 앱 목록 표시를 위해 앞에 그대로 둔다. */
function makeStoppedStub({ id, title, targetDesc, migratedAt, frontmatter = '' }) {
  if (!ID_RE.test(String(id))) throw new Error(`정지 스텁 id 형식: ${id}`);
  const fm = frontmatter ? (frontmatter.endsWith('\n') ? frontmatter : `${frontmatter}\n`) : '';
  return `${fm}${STOP_MARKER}
# 정지됨: ${title || id}

이 앱 예약(${id})은 ${migratedAt}에 ${targetDesc}(으)로 옮겨 정지했다.

**아무 도구도 호출하지 말고, 「${id} 정지됨: ${targetDesc}에서 돈다」 한 줄만 남기고 즉시 종료하라.**

- 원본은 \`node tools/클로드예약/이관.js --상태\`에 나오는 백업 폴더에 있고, \`--되돌리기 <백업폴더>\`로 되살린다.
`;
}

/** logsDir 바로 아래 maxAgeDays보다 오래된 .log 파일만 지운다. 지운 이름 목록. */
function pruneOldLogs(logsDir, maxAgeDays = 14, nowMs = Date.now()) {
  const removed = [];
  let entries;
  try { entries = fs.readdirSync(logsDir, { withFileTypes: true }); } catch { return removed; }
  const limit = nowMs - maxAgeDays * 86400_000;
  for (const e of entries) {
    if (!e.isFile() || !e.name.endsWith('.log')) continue;
    const p = path.join(logsDir, e.name);
    try {
      const st = fs.lstatSync(p);
      if (!st.isFile() || st.mtimeMs >= limit) continue;
      fs.unlinkSync(p);
      removed.push(e.name);
    } catch { /* 남아도 무해 */ }
  }
  return removed;
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/** child가 parent 바로 아래 칸인지(경로 경계) */
function isDirectChild(parent, child) {
  const p = path.resolve(parent);
  const c = path.resolve(child);
  return path.dirname(c) === p && c !== p;
}

/** child가 parent 안쪽인지 */
function isInside(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function pad(n) { return String(n).padStart(2, '0'); }
function stampParts(d) {
  return {
    ymd: `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`,
    md: `${pad(d.getMonth() + 1)}${pad(d.getDate())}`,
    hm: `${pad(d.getHours())}${pad(d.getMinutes())}`,
    s: pad(d.getSeconds()),
  };
}

module.exports = {
  SCHEMA,
  STATE_SCHEMA,
  STOP_MARKER,
  CATALOG_PATH,
  ID_RE,
  TIME_RE,
  isStoppedStub,
  assertSafeChildPath,
  ensurePrivateDir,
  clearProtectedDirCache,
  parseWhoamiCsv,
  icaclsPrincipals,
  validateCanonicalSkill,
  disabledFlagPath,
  restoredFlagPath,
  getDisabledState,
  loadCatalog,
  validateCatalog,
  findRotateTask,
  defaultStateDir,
  defaultAppTasksDir,
  writeFileAtomic,
  withStateLock,
  readState,
  updateState,
  splitFrontmatter,
  buildAdapterPrompt,
  makeStoppedStub,
  pruneOldLogs,
  sha256,
  isDirectChild,
  isInside,
  stampParts,
};
