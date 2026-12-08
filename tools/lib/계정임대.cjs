'use strict';
/**
 * 구독 계정 임대(account_leases) 공용 모듈 — 로컬 워커(tools/오푸스워커.js)와 원격 워커(tools/원격오푸스워커.js)가 함께 쓴다.
 *
 * - DB는 고정 계정 파일과 같은 SQLite(opus-worker-active.sqlite · SYNK_OPUS_WORKER_STATE)다. 예전 JSON 고정 파일이면 옆의 <실제 경로>.sqlite를 쓴다.
 * - account_leases.slot: 원격 8슬롯은 1..8, 원격 단일 슬롯은 0, 로컬 워커는 NULL(slot 칸이 비어 있으면 로컬이거나 원격이 슬롯을 잡기 전이다).
 *   job_id: 로컬 워커는 local-<ts>-<rand>, 원격은 c-<ts>-<rand>. 로컬/원격 구분은 job_id 머리로 한다(임대종류).
 * - 같은 PC의 행은 PID 생존 + proc_start(재사용 감지 · Windows/Linux)로, 다른 PC의 행은 heartbeat 24시간으로만 낡았다고 본다.
 * - 이메일 · 토큰은 쓰지 않는다. alias는 이메일 앞부분(또는 폴더 이름)이고 account_key는 계정 폴더의 실제 경로다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

/** 비교용 경로 — 실제 경로, Windows는 소문자. */
function 실제경로(p) {
  if (!p) return null;
  try { return fs.realpathSync.native(p); } catch { return path.resolve(p); }
}
function 경로정규화(p) {
  const r = 실제경로(p);
  return r && process.platform === 'win32' ? r.toLowerCase() : r;
}

/** 임대 행에 적는 별칭 — 이메일 앞부분, 없으면 폴더 이름. 전체 이메일은 적지 않는다. */
const 고정별칭 = 계정 => {
  const email = 계정?.email;
  return (email && email.includes('@') ? email.slice(0, email.indexOf('@')) : '') || (계정?.folder ? String(계정.folder) : '') || String(계정?.이름 || '').replace(/@.*$/, '') || '기본';
};

/** 실제 고정 DB — 파일이 예전 JSON이면 오푸스워커와 같이 옆의 <실제 경로>.sqlite다. */
function 고정DB파일(파일) {
  try {
    const buf = fs.readFileSync(파일);
    if (!buf.length || buf.subarray(0, 16).equals(Buffer.from('SQLite format 3\0', 'ascii'))) return 파일;
    return JSON.parse(buf.toString('utf8'))?.version === 1 ? `${실제경로(파일)}.sqlite` : 파일;
  } catch { return 파일; }
}
/** 고정 파일 경로(오푸스워커.고정파일경로가 준 값)에서 임대 DB 자리를 낸다 — 없으면 null. */
const 임대DB파일 = 고정파일 => (고정파일 ? 고정DB파일(고정파일) : null);

// ── 구독 계정 임대(account_leases) — 이 PC에서 동시에 도는 로컬 · 원격 작업들이 같은 계정의 OAuth 토큰을 함께 쓰지 않게 한다 ──
// 사용자 전역 고정 DB(오푸스워커의 고정 파일과 같은 SQLite · --100포함이어도 같은 파일)에 둔다. 디스크의 .credentials.json 한 파일이 열쇠 하나다.
// 잠금 차례는 늘 「서버 슬롯 → 계정」이다(GB3) — 계정은 슬롯을 쥔 뒤에만 빌리고, 빌릴 때 그 슬롯 번호를 한 INSERT로 함께 적는다(GB6).
const 임대표만들기 = [
  'CREATE TABLE IF NOT EXISTS account_leases (account_key TEXT PRIMARY KEY, alias TEXT NOT NULL, job_id TEXT NOT NULL, lease_id TEXT NOT NULL, pid INTEGER NOT NULL, host TEXT NOT NULL, slot INTEGER, acquired_at TEXT NOT NULL, heartbeat_at TEXT NOT NULL, proc_start TEXT, child_pids TEXT)',
  // 비정상 회수 이력은 (계정, 작업)마다 한 행이다(GA8 · CA3) — 앞 작업의 미확인 이력을 뒤 작업이 덮지 않는다.
  'CREATE TABLE IF NOT EXISTS account_dirty (account_key TEXT NOT NULL, last_job_id TEXT NOT NULL, last_slot INTEGER, marked_at TEXT NOT NULL, PRIMARY KEY (account_key, last_job_id))',
  // 자식 claude가 끝났는지 확인하지 못한 채 부모가 끝난 계정의 영속 격리(P1-5) — 로컬 · 원격 모두 그 계정을 빌리지 않는다.
  'CREATE TABLE IF NOT EXISTS account_quarantine (account_key TEXT NOT NULL, lease_id TEXT NOT NULL, child_pid INTEGER, child_start TEXT, host TEXT NOT NULL, reason TEXT NOT NULL, marked_at TEXT NOT NULL, until_at TEXT NOT NULL, PRIMARY KEY (account_key, lease_id))',
].join(';\n');
/** 자식 종료 미확인 격리의 사유와 기본 시간. */
const 자식미확인사유 = 'UNCONFIRMED_CHILD_EXIT';
const 자식미확인격리ms = 5 * 60 * 1000;
const 다른호스트임대만료ms = 24 * 3600 * 1000;
/**
 * 원격 작업이 비정상으로 끝나 회수됐는데 그 서버 슬롯의 정리를 아직 아무 원격 작업도 확인하지 못한 계정(account_dirty의 last_slot이 있는 행)은
 * 로컬 워커가 이 시간 동안 빌리지 않는다(P1-6 · 원격정리대기) — 서버의 claude는 원격 시간 한도(최대 21600초)까지 같은 토큰을 갱신할 수 있다.
 * 원격 작업이 그 슬롯의 정리를 확인하면 이력을 지우므로(이력지우기) 그 즉시 로컬도 빌린다.
 */
const 원격격리ms = (21600 + 900) * 1000;

/**
 * 기본 로그인(configDir 없음 · null · 'default')이 실제로 쓰는 설정 폴더 — env를 주고 그 안에 CLAUDE_CONFIG_DIR가 있으면 그 폴더, 아니면 <홈>/.claude.
 * (계정 모으기는 CLAUDE_CONFIG_DIR가 걸려 있으면 그 폴더를 configDir로 채우므로, configDir가 비었다는 것은 늘 홈의 .claude다.)
 */
function 기본설정폴더(env = null) {
  const 지정 = env && typeof env.CLAUDE_CONFIG_DIR === 'string' && env.CLAUDE_CONFIG_DIR.trim() ? env.CLAUDE_CONFIG_DIR : null;
  return 지정 || path.join(os.homedir(), '.claude');
}
/**
 * 계정의 임대 열쇠 — 그 계정이 쓰는 .credentials.json이 든 설정 폴더의 정규 경로(실제 경로 · Windows는 소문자).
 * 기본 로그인(configDir 없음 · null · 'default')과 CLAUDE_CONFIG_DIR=<홈>/.claude로 명시한 계정은 같은 .credentials.json이라 늘 같은 열쇠다(P1-5).
 * 예전 판이 쓴 'default' 열쇠는 행열쇠()가 같은 기본 열쇠로 읽는다.
 */
function 계정임대열쇠(계정, env = null) {
  if (계정?.크레딧) return `credit:${계정.크레딧.이름}`;
  const dir = 계정?.configDir && 계정.configDir !== 'default' ? 계정.configDir : 기본설정폴더(env);
  return 경로정규화(dir);
}
const 계정열쇠 = 계정 => 계정임대열쇠(계정);
/** 임대 · 이력 행의 account_key — 예전 판의 'default'는 지금의 기본 열쇠로 읽는다. */
const 행열쇠 = 열쇠 => (열쇠 === 'default' ? 계정임대열쇠(null) : 열쇠);

/** 같은 PC의 프로세스가 살아 있는가(권한이 없어 신호를 못 보내도 살아 있는 것이다). */
function 프로세스살아있나(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
}

/**
 * 프로세스 시작 시각 — Map(pid → 글). PID를 다른 프로세스가 다시 받았는지 가르는 데 쓴다(GB9).
 * 리눅스는 /proc/<pid>/stat의 22번째 칸(starttime)을 읽고, Windows는 PowerShell 한 번으로 모든 PID의 StartTime(UTC Ticks)을 읽는다.
 * 읽지 못한 PID는 맵에 없다(없는 프로세스이거나 권한이 없다). 그 밖의 OS는 빈 맵이다(시작 시각으로 가르지 않는다).
 */
function 프로세스시작시각조회(pids) {
  const 맵 = new Map();
  const 목록 = [...new Set((pids || []).filter(p => Number.isInteger(p) && p > 0))];
  if (!목록.length) return 맵;
  if (process.platform === 'linux') {
    for (const p of 목록) {
      try {
        const s = fs.readFileSync(`/proc/${p}/stat`, 'utf8');
        const 칸 = s.slice(s.lastIndexOf(')') + 2).split(' ');
        if (칸[19]) 맵.set(p, 칸[19]);
      } catch { /* 없다 */ }
    }
  } else if (process.platform === 'win32') {
    const 글 = `@(${목록.join(',')}) | ForEach-Object { try { "$_=$((Get-Process -Id $_ -ErrorAction Stop).StartTime.ToUniversalTime().Ticks)" } catch {} }`;
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 글], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
    for (const 줄 of String(r.stdout || '').split(/\r?\n/)) {
      const m = /^(\d+)=(\d+)$/.exec(줄.trim());
      if (m) 맵.set(Number(m[1]), m[2]);
    }
  }
  return 맵;
}
let 클럭틱캐시;
/** 리눅스 /proc의 jiffies 단위(CLK_TCK) — 처음 한 번만 읽고, 못 읽으면 100이다. */
function 클럭틱() {
  if (클럭틱캐시 === undefined) {
    const n = Number(String(spawnSync('getconf', ['CLK_TCK'], { encoding: 'utf8', timeout: 5000 }).stdout || '').trim());
    클럭틱캐시 = Number.isInteger(n) && n > 0 ? n : 100;
  }
  return 클럭틱캐시;
}
/**
 * 프로세스시작시각조회가 준 값(리눅스 jiffies · Windows UTC Ticks)을 UTC 밀리초 epoch로 바꾼다(GA11). 못 바꾸면 null.
 * Windows Ticks는 0001-01-01 기준 100ns 단위다. 리눅스는 /proc/stat의 btime(부팅 시각 초) + starttime / CLK_TCK다.
 */
function 시작시각ms(값, 플랫폼 = process.platform) {
  if (!/^\d+$/.test(String(값 ?? ''))) return null;
  if (플랫폼 === 'win32') return Number((BigInt(값) - 621355968000000000n) / 10000n);
  if (플랫폼 === 'linux') {
    try {
      const btime = Number(/^btime (\d+)$/m.exec(fs.readFileSync('/proc/stat', 'utf8'))?.[1]);
      return Number.isFinite(btime) && btime > 0 ? Math.round((btime + Number(값) / 클럭틱()) * 1000) : null;
    } catch { return null; }
  }
  return null;
}
let 내시작캐시;
/** 이 프로세스의 시작 시각(다른 프로세스가 프로세스시작시각조회로 읽는 값과 같은 꼴) — 처음 한 번만 읽는다. 못 읽으면 null. */
function 내프로세스시작시각() {
  if (내시작캐시 === undefined) 내시작캐시 = 프로세스시작시각조회([process.pid]).get(process.pid) ?? null;
  return 내시작캐시;
}

/**
 * 임대 행이 낡았는가(회수해도 되는가).
 * 다른 PC의 행: heartbeat가 24시간을 넘었을 때만. 이 PC의 행: 그 PID가 죽었거나, 다른 프로세스가 그 PID를 다시 받았을 때만(GB9 · CB4) —
 * heartbeat가 오래돼도(절전 · 긴 동기 SSH) 살아 있는 작업의 임대는 빼앗지 않는다(Fable P0 #2).
 * 내 PID와 같은 행은 시작 시각이 내 것과 다르면(앞서 죽은 프로세스의 PID를 내가 받았다) 곧바로 낡았다.
 * 산 프로세스인데 시작 시각을 읽지 못했으면(권한) 살아 있는 것으로 둔다 — 산 작업의 임대를 빼앗지 않는 쪽을 고른다.
 * proc_start가 없는 예전 행도 그 PID의 지금 시작 시각이 빌린 때(acquired_at)보다 5초 넘게 뒤면 PID를 다시 받은 것이라 곧바로 낡았다(GA11).
 */
const 재사용여유ms = 5000;
function 임대행낡음(행, { host, 지금, 살아있나, 시작맵, 내시작 }) {
  if (행.host !== host) return !(지금 - Date.parse(행.heartbeat_at) <= 다른호스트임대만료ms);
  const pid = Number(행.pid);
  if (pid === process.pid) return Boolean(내시작) && 행.proc_start !== 내시작;
  if (!살아있나(pid)) return true;
  if (!시작맵.has(pid)) return false;
  if (행.proc_start) return 시작맵.get(pid) !== 행.proc_start;
  const 시작 = 시작시각ms(시작맵.get(pid)), 빌린때 = Date.parse(행.acquired_at);
  return 시작 != null && Number.isFinite(빌린때) && 시작 > 빌린때 + 재사용여유ms;
}
/** 내 PID와 같은 같은 PC의 행이 있는가(그때만 내 시작 시각을 읽는다 — Windows는 PowerShell을 띄운다). */
const 내시작필요 = (행들, host) => 행들.some(r => r.host === host && Number(r.pid) === process.pid);
/** 같은 PC의 살아 있는 다른 PID들(시작 시각을 읽어 견줄 것) — proc_start가 없는 예전 행도 빌린 때와 견준다(GA11). */
const 견줄PID들 = (행들, host, 살아있나) => 행들.filter(r => r.host === host && Number(r.pid) !== process.pid && 살아있나(Number(r.pid))).map(r => Number(r.pid));

function 임대DB열기(db파일) {
  fs.mkdirSync(path.dirname(db파일), { recursive: true });
  const db = new DatabaseSync(db파일);
  db.exec('PRAGMA busy_timeout = 5000;');
  return db;
}
/**
 * 예전 판의 표(proc_start 열이 없다)는 같은 잠금 안에서 열을 더한다(행은 그대로 둔다).
 * 계정마다 한 행이던 예전 account_dirty(account_key PRIMARY KEY)는 같은 잠금 안에서 (account_key, last_job_id) 기본 키 표로 옮긴다(GA8 · CA3).
 */
function 임대표맞추기(db) {
  db.exec(임대표만들기);
  const 임대열 = new Set(db.prepare('PRAGMA table_info(account_leases)').all().map(c => c.name));
  if (!임대열.has('proc_start')) db.exec('ALTER TABLE account_leases ADD COLUMN proc_start TEXT');
  // 로컬 자식 claude PID들(검수 Astra P1): 부모가 SIGKILL로 끝나도 남은 자식이 있는 계정을 다음 작업이 빌리지 않게 영속 기록한다.
  if (!임대열.has('child_pids')) db.exec('ALTER TABLE account_leases ADD COLUMN child_pids TEXT');
  if (db.prepare('PRAGMA table_info(account_dirty)').all().filter(c => Number(c.pk) > 0).length === 1) {
    db.exec('ALTER TABLE account_dirty RENAME TO account_dirty_old');
    db.exec(임대표만들기);
    db.exec('INSERT OR IGNORE INTO account_dirty (account_key, last_job_id, last_slot, marked_at) SELECT account_key, last_job_id, last_slot, marked_at FROM account_dirty_old');
    db.exec('DROP TABLE account_dirty_old');
  }
}
/** 쓰기 잠금(BEGIN IMMEDIATE) 안에서 fn(db)을 돌린다. */
function 임대바꾸기(db파일, fn) {
  const db = 임대DB열기(db파일);
  try {
    db.exec('BEGIN IMMEDIATE');
    임대표맞추기(db);
    const 결과 = fn(db);
    db.exec('COMMIT');
    return 결과;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* 이미 되돌려졌다 */ }
    throw e;
  } finally { db.close(); }
}
/** 읽기만 한다 — 파일이나 표가 없으면 빈 목록. 열거나 읽지 못하면 던진다(GB2 · fail-closed). */
function 임대행읽기(db파일) {
  if (!fs.existsSync(db파일)) return [];
  const db = new DatabaseSync(db파일);
  try {
    db.exec('PRAGMA busy_timeout = 5000;');
    if (!db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'account_leases'").get()) return [];
    const 열 = new Set(db.prepare('PRAGMA table_info(account_leases)').all().map(c => c.name));
    return db.prepare(`SELECT account_key, alias, job_id, lease_id, pid, host, slot, acquired_at, heartbeat_at, ${열.has('proc_start') ? 'proc_start' : 'NULL AS proc_start'}, ${열.has('child_pids') ? 'child_pids' : 'NULL AS child_pids'} FROM account_leases ORDER BY acquired_at`).all();
  } finally { db.close(); }
}

/** 임대 행의 child_pids(JSON 배열 글) → 양의 정수 PID 배열. 깨졌거나 없으면 []. */
function 자식PID풀기(v) {
  if (v == null || v === '') return [];
  try { const a = JSON.parse(String(v)); return Array.isArray(a) ? [...new Set(a.map(Number).filter(p => Number.isInteger(p) && p > 0))] : []; } catch { return []; }
}
/** 같은 PC의 임대 행에 기록된 자식 PID 가운데 아직 살아 있는 것들(다른 PC의 행은 볼 수 없어 []). */
const 산자식PID들 = (행, host, 살아있나) => (행.host === host ? 자식PID풀기(행.child_pids).filter(p => 살아있나(p)) : []);
/** 낡은 행이지만 같은 PC의 기록된 자식이 아직 살아 있어 빈 계정으로 보면 안 되는가. */
const 자식남은낡은행 = (행, host, 살아있나) => 산자식PID들(행, host, 살아있나).length > 0;

/**
 * account_dirty에 남긴다 — (계정, 작업)마다 한 행이라 다른 작업의 미확인 이력을 덮지 않는다(GA8 · CA3).
 * 같은 작업의 이력을 다시 남기면 슬롯이 적힌 것은 그대로 두고 때만 바꾼다(GB4).
 */
const 이력남기기 = (db, 열쇠, 작업ID, 슬롯, 때) => db.prepare(
  'INSERT INTO account_dirty (account_key, last_job_id, last_slot, marked_at) VALUES (?, ?, ?, ?) ON CONFLICT(account_key, last_job_id) DO UPDATE SET '
  + 'last_slot = COALESCE(excluded.last_slot, account_dirty.last_slot), marked_at = excluded.marked_at').run(열쇠, 작업ID, 슬롯 ?? null, 때);
/** 그 계정의 미확인 비정상 회수 이력 모두(남긴 차례) — [{ last_job_id, last_slot, marked_at }]. */
const 이력조회 = (db, 열쇠) => db.prepare('SELECT last_job_id, last_slot, marked_at FROM account_dirty WHERE account_key = ? ORDER BY marked_at, last_job_id').all(열쇠).map(r => ({ ...r }));

/**
 * 원격정리가능: 원격 호출자(슬롯이 있거나 job_id가 local-이 아니다)는 회수한 원격 임대의 슬롯 정리를 스스로 확인하므로 곧바로 빌린다.
 * 로컬 호출자(local-… · 슬롯 없음)는 정리가 확인되지 않은 원격 슬롯 이력이 격리ms 안에 있으면 그 계정을 건너뛴다(원격정리대기 · P1-6).
 * 후보목록(차례 순서 · 고정 계정이 맨 앞) 가운데 아무 작업도 빌리지 않은 첫 계정을 원자적으로 빌린다 — { 계정, 열쇠, leaseId, 건너뛴점유, 비정상회수이력 }.
 * 슬롯(서버 슬롯 번호 · 0은 단일 슬롯)은 이 INSERT에서 함께 적는다(GB6). 모두 다른 살아 있는 작업이 빌려 쓰고 있으면 { 계정: null, 건너뛴점유 }.
 * 낡은 임대(임대행낡음)는 회수해 account_dirty에 남긴다(Fable P1 #3 — 그 작업의 서버 슬롯이 아직 정리 중일 수 있다).
 * 시작 시각 조회(Windows는 PowerShell)는 쓰기 잠금을 잡기 전에 한다 — 잠금을 오래 쥐지 않는다.
 * 그래서 잠금 안에서 다시 읽은 행이 그 전에 읽은 행(lease_id)에 없으면(그 사이 새로 커밋된 임대) 낡은 시작맵으로 판정하지 않고 살아 있는 것으로 둔다(GA2).
 */
function 계정임대잡기(db파일, { 후보목록, 작업ID, 슬롯 = null, host = os.hostname(), pid = process.pid, 지금 = new Date(), 살아있나 = 프로세스살아있나,
  시작시각조회 = 프로세스시작시각조회, 내시작: 준내시작 = undefined, 원격정리가능 = 슬롯 != null || !/^local-/.test(String(작업ID)), 격리ms = 원격격리ms }) {
  const 앞행 = 임대행읽기(db파일);
  const 이PC = host === os.hostname();
  const 내시작 = 준내시작 !== undefined ? 준내시작 : 내시작필요(앞행, host) || (이PC && pid === process.pid) ? 내프로세스시작시각() : null;
  const 찾을 = 견줄PID들(앞행, host, 살아있나);
  const 남의PID = 이PC && pid !== process.pid;
  const 시작맵 = 찾을.length || 남의PID ? 시작시각조회([...찾을, ...(남의PID ? [pid] : [])]) : new Map();
  const 넣을시작 = !이PC ? null : pid === process.pid ? 내시작 : (시작맵.get(pid) ?? null);
  const 사전집합 = new Set(앞행.map(r => r.lease_id));
  return 임대바꾸기(db파일, db => {
    const 때 = 지금.toISOString();
    // 이번에 회수한 원격 임대(slot이 있는 행) — 원격 호출자는 그 슬롯의 정리를 확인한다(원격슬롯정리확인). 로컬 호출자는 그 계정을 격리한다(P1-6).
    const 회수된원격슬롯 = [];
    for (const 행 of db.prepare('SELECT account_key, job_id, lease_id, pid, host, slot, acquired_at, heartbeat_at, proc_start, child_pids FROM account_leases').all()) {
      if (행.job_id === 작업ID && Number(행.pid) === pid && 행.host === host) continue; // 이 작업이 쥔 행
      if (!사전집합.has(행.lease_id)) continue; // 시작맵을 읽은 뒤 새로 커밋된 임대 — 다음에 새 시작맵으로 본다(GA2)
      if (!임대행낡음(행, { host, 지금, 살아있나, 시작맵, 내시작 })) continue;
      // 부모가 SIGKILL 등으로 끝나 종료정리를 못 했는데 같은 PC에 기록된 자식 claude가 아직 살아 있으면(검수 Astra P1),
      // 회수하기 전에 그 자식 PID로 UNCONFIRMED_CHILD_EXIT 격리를 먼저 남긴다 — 바로 뒤의 격리정리가 그 계정의 재임대를 막는다.
      const 산자식 = 산자식PID들(행, host, 살아있나);
      if (산자식.length) {
        const 자식시작 = 시작시각조회(산자식);
        const 까지 = new Date(지금.getTime() + 자식미확인격리ms).toISOString();
        const 넣기 = db.prepare('INSERT OR REPLACE INTO account_quarantine (account_key, lease_id, child_pid, child_start, host, reason, marked_at, until_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        for (const cpid of 산자식) 넣기.run(행.account_key, `${행.lease_id}#${cpid}`, cpid, 자식시작.get(cpid) ?? null, 행.host, 자식미확인사유, 때, 까지);
      }
      이력남기기(db, 행.account_key, 행.job_id, 행.slot, 때);
      db.prepare('DELETE FROM account_leases WHERE account_key = ? AND job_id = ?').run(행.account_key, 행.job_id);
      if (행.slot != null) 회수된원격슬롯.push({ 열쇠: 행열쇠(행.account_key), 작업: 행.job_id, 슬롯: Number(행.slot) });
    }
    const 쓰는중 = new Map(db.prepare('SELECT account_key, job_id FROM account_leases').all().map(r => [행열쇠(r.account_key), r.job_id]));
    const 건너뛴점유 = [];
    const 지금ms = 지금.getTime();
    const 격리들 = 격리정리(db, { host, 지금ms, 살아있나, 시작시각조회 });
    for (const 계정 of 후보목록) {
      const 열쇠 = 계정열쇠(계정);
      if (쓰는중.has(열쇠)) { 건너뛴점유.push({ 이름: 계정.이름, 작업: 쓰는중.get(열쇠) }); continue; }
      // 자식 종료를 확인하지 못한 격리가 남은 계정은 로컬 · 원격 모두 빌리지 않는다(P1-5).
      const 격 = 격리들.get(열쇠);
      if (격) { 건너뛴점유.push({ 이름: 계정.이름, 작업: 격.lease_id, 격리: 격.reason, 자식PID: 격.child_pid ?? null }); continue; }
      // 로컬 호출자: 원격 슬롯 정리가 확인되지 않은 계정은 격리 시간 동안 빌리지 않는다(원격정리대기). 원격 호출자는 빌린 뒤 그 슬롯의 정리를 확인한다.
      if (!원격정리가능) {
        const 대기 = [...이력조회(db, 열쇠), ...(열쇠 === 행열쇠('default') ? 이력조회(db, 'default') : [])].filter(x => x.last_slot != null && !(지금ms - Date.parse(x.marked_at) >= 격리ms));
        if (대기.length) { 건너뛴점유.push({ 이름: 계정.이름, 작업: 대기[0].last_job_id, 원격정리대기: true, 슬롯: Number(대기[0].last_slot) }); continue; }
      }
      const leaseId = crypto.randomUUID();
      db.prepare('INSERT INTO account_leases (account_key, alias, job_id, lease_id, pid, host, slot, acquired_at, heartbeat_at, proc_start) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(열쇠, 고정별칭(계정), 작업ID, leaseId, pid, host, 슬롯 ?? null, 때, 때, 넣을시작);
      // 예전 판이 'default'로 남긴 이력도 같은 계정의 것이다.
      const 목록 = [...이력조회(db, 열쇠), ...(열쇠 === 행열쇠('default') ? 이력조회(db, 'default') : [])];
      // 비정상회수이력은 맨 앞 이력(예전 이름) — 확인할 것은 비정상회수이력목록의 모든 행이다(GA8 · CA3).
      return { 계정, 열쇠, leaseId, 건너뛴점유, 회수된원격슬롯, 비정상회수이력목록: 목록, 비정상회수이력: 목록[0] || null };
    }
    return { 계정: null, 건너뛴점유, 회수된원격슬롯 };
  });
}

/**
 * 후보 가운데 지금 빌릴 수 있는 계정이 하나라도 있는가 — 읽기만 한다(서버를 깨우거나 슬롯을 잡기 전에 본다 · GB3).
 * 낡은 임대(임대행낡음)는 빈 것으로 센다. 장부를 열거나 읽지 못하면 던진다(GB2).
 */
function 남은사용가능계정있나(db파일, 후보목록, { host = os.hostname(), 지금 = new Date(), 살아있나 = 프로세스살아있나, 시작시각조회 = 프로세스시작시각조회, 내시작: 준내시작 = undefined } = {}) {
  const 행들 = 임대행읽기(db파일);
  const 내시작 = 준내시작 !== undefined ? 준내시작 : 내시작필요(행들, host) ? 내프로세스시작시각() : null;
  const 찾을 = 견줄PID들(행들, host, 살아있나);
  const 시작맵 = 찾을.length ? 시작시각조회(찾을) : new Map();
  // 낡은 행이라도 같은 PC에 기록된 자식이 살아 있으면 빈 계정이 아니다(다음 계정임대잡기가 격리한다).
  const 쓰는중 = new Set(행들.filter(r => !임대행낡음(r, { host, 지금, 살아있나, 시작맵, 내시작 }) || 자식남은낡은행(r, host, 살아있나)).map(r => 행열쇠(r.account_key)));
  for (const k of 격리열쇠읽기(db파일, { host, 지금ms: 지금.getTime(), 살아있나, 시작시각조회 })) 쓰는중.add(k);
  return 후보목록.some(a => !쓰는중.has(계정열쇠(a)));
}

/**
 * 후보마다 지금 그 계정을 쥔 산 임대 — [null | { 열쇠, 작업, leaseId, 슬롯 }](후보 차례). 읽기만 한다. 장부를 읽지 못하면 던진다.
 * 원격 워커가 「남은 임대가 오직 나를 부른 부모의 임대뿐」인 자기 교착을 0초에 가르는 데 쓴다(P1-18).
 */
function 후보점유조회(db파일, 후보목록, { host = os.hostname(), 지금 = new Date(), 살아있나 = 프로세스살아있나, 시작시각조회 = 프로세스시작시각조회, 내시작: 준내시작 = undefined } = {}) {
  const 행들 = 임대행읽기(db파일);
  const 내시작 = 준내시작 !== undefined ? 준내시작 : 내시작필요(행들, host) ? 내프로세스시작시각() : null;
  const 찾을 = 견줄PID들(행들, host, 살아있나);
  const 시작맵 = 찾을.length ? 시작시각조회(찾을) : new Map();
  const 산 = new Map();
  for (const r of 행들) if (!임대행낡음(r, { host, 지금, 살아있나, 시작맵, 내시작 }) || 자식남은낡은행(r, host, 살아있나)) 산.set(행열쇠(r.account_key), r);
  return 후보목록.map(a => {
    const r = 산.get(계정열쇠(a));
    return r ? { 열쇠: 행열쇠(r.account_key), 작업: r.job_id, leaseId: r.lease_id, 슬롯: r.slot ?? null } : null;
  });
}

/**
 * 자기 부모 임대 교착인가 — 후보가 하나 이상이고 모두 임대 중이며, 그 임대가 모두 부모(env.SYNK_OPUS_PARENT_LEASE_KEY · _ID)의 것일 때만 참.
 * 다른 작업이 쥔 후보가 하나라도 있으면 그 작업이 끝나면 풀리므로 거짓(기다린다).
 */
function 자기부모교착(점유들, env = process.env) {
  const 부모열쇠 = env && typeof env.SYNK_OPUS_PARENT_LEASE_KEY === 'string' ? env.SYNK_OPUS_PARENT_LEASE_KEY.trim() : '';
  if (!부모열쇠 || !Array.isArray(점유들) || !점유들.length) return false;
  const 부모ID = env.SYNK_OPUS_PARENT_LEASE_ID ? String(env.SYNK_OPUS_PARENT_LEASE_ID).trim() : '';
  const 같은열쇠 = k => (process.platform === 'win32' ? String(k).toLowerCase() === 부모열쇠.toLowerCase() : k === 부모열쇠);
  return 점유들.every(x => x && 같은열쇠(x.열쇠) && (!부모ID || x.leaseId === 부모ID));
}

/** 내 임대(같은 leaseId)가 아직 살아 있는가. 읽지 못하면 거짓(되돌려 쓰지 않는다). */
function 임대유효확인(db파일, 열쇠, leaseId) {
  let db = null;
  try {
    db = 임대DB열기(db파일);
    return Boolean(db.prepare('SELECT 1 AS x FROM account_leases WHERE account_key = ? AND lease_id = ?').get(열쇠, leaseId));
  } catch { return false; } finally { db?.close(); }
}
/** 임대 행에 서버 슬롯 번호를 적는다(0은 단일 슬롯) — 예전 흐름의 이름. 지금은 계정임대잡기가 빌릴 때 함께 적는다. */
const 임대슬롯기록 = (db파일, 열쇠, leaseId, 슬롯) => 임대바꾸기(db파일, db => Number(db.prepare('UPDATE account_leases SET slot = ? WHERE account_key = ? AND lease_id = ?').run(슬롯 ?? null, 열쇠, leaseId).changes) === 1);
/**
 * 내 임대 행에 지금 살아 있는 로컬 자식 PID들을 적는다(검수 Astra P1) — 양의 정수 PID 배열 JSON, 비었으면 NULL.
 * 부모가 SIGKILL로 끝나 종료정리를 못 해도 다음 계정임대잡기가 이 PID들로 남은 자식을 보고 그 계정을 격리한다.
 */
const 임대자식기록 = (db파일, 열쇠, leaseId, pids) => 임대바꾸기(db파일, db => {
  const 목록 = [...new Set((Array.isArray(pids) ? pids : []).map(Number).filter(p => Number.isInteger(p) && p > 0))];
  return Number(db.prepare('UPDATE account_leases SET child_pids = ? WHERE account_key = ? AND lease_id = ?').run(목록.length ? JSON.stringify(목록) : null, 열쇠, leaseId).changes) === 1;
});
/** 살아 있다는 표시(다른 PC에서 볼 때만 쓴다). */
const 임대심장 = (db파일, 열쇠, leaseId, 지금 = new Date()) => 임대바꾸기(db파일, db => Number(db.prepare('UPDATE account_leases SET heartbeat_at = ? WHERE account_key = ? AND lease_id = ?').run(지금.toISOString(), 열쇠, leaseId).changes) === 1);
/**
 * 내 임대만 놓는다. 비정상 회수 이력(account_dirty)은 기본으로 지우지 않는다(GB4 · CB3) — 이력은 그 정리를 확인했을 때 이력지우기로만 지운다.
 * 이력지움: true를 주면 그 계정의 이력을 함께 지운다.
 */
const 계정임대풀기 = (db파일, 열쇠, leaseId, { 이력지움 = false } = {}) => 임대바꾸기(db파일, db => {
  const 놓음 = Number(db.prepare('DELETE FROM account_leases WHERE account_key = ? AND lease_id = ?').run(열쇠, leaseId).changes) === 1;
  if (놓음 && 이력지움) for (const k of 이력열쇠들(열쇠)) db.prepare('DELETE FROM account_dirty WHERE account_key = ?').run(k);
  return 놓음;
});
/** 이력을 지울 때 볼 열쇠들 — 기본 로그인 열쇠이면 예전 판이 남긴 'default' 행도 같은 계정이다(P2-4). */
const 이력열쇠들 = 열쇠 => (열쇠 === 'default' || 열쇠 === 행열쇠('default') ? [...new Set([열쇠, 행열쇠('default'), 'default'])] : [열쇠]);
/** 확인한 그 이력((계정, 작업, marked_at)이 같은 행)만 지운다 — 그 사이 새로 남은 이력과 다른 작업의 이력은 그대로 둔다. 작업ID를 주지 않으면 marked_at만 본다. */
const 이력지우기 = (db파일, 열쇠, markedAt, 작업ID = null) => 임대바꾸기(db파일, db => 이력열쇠들(열쇠).reduce((합, k) => 합 + Number((작업ID == null
  ? db.prepare('DELETE FROM account_dirty WHERE account_key = ? AND marked_at = ?').run(k, markedAt)
  : db.prepare('DELETE FROM account_dirty WHERE account_key = ? AND last_job_id = ? AND marked_at = ?').run(k, 작업ID, markedAt)).changes), 0) >= 1);

/**
 * 자식 claude가 끝났는지 확인하지 못한 채 부모가 끝날 때 남긴다(P1-5) — 임대는 반납하지 않고, 격리 시간(quarantineMs)이 지나고 그 자식 PID가 죽을 때까지
 * 로컬 · 원격 모두 그 계정을 빌리지 않는다. childPid가 여럿이면 배열로 준다.
 */
function 임대격리표시(db파일, 열쇠, { leaseId, childPid = null, reason = 자식미확인사유, quarantineMs = 자식미확인격리ms, host = os.hostname(), 지금 = new Date(), 시작시각조회 = 프로세스시작시각조회 } = {}) {
  const pids = (Array.isArray(childPid) ? childPid : [childPid]).filter(p => Number.isInteger(p) && p > 0);
  const 시작맵 = pids.length && host === os.hostname() ? 시작시각조회(pids) : new Map();
  const 때 = 지금.toISOString(), 까지 = new Date(지금.getTime() + Math.max(0, Number(quarantineMs) || 0)).toISOString();
  return 임대바꾸기(db파일, db => {
    const 넣기 = db.prepare('INSERT OR REPLACE INTO account_quarantine (account_key, lease_id, child_pid, child_start, host, reason, marked_at, until_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    const 목록 = pids.length ? pids : [null];
    목록.forEach((p, i) => 넣기.run(열쇠, 목록.length > 1 ? `${leaseId || '-'}#${p}` : String(leaseId || '-'), p, p == null ? null : (시작맵.get(p) ?? null), host, String(reason), 때, 까지));
    return true;
  });
}
/** 격리 행이 아직 막는가 — 격리 시간이 남았거나(모든 PC), 이 PC의 그 자식 PID가 아직 같은 프로세스로 살아 있으면 막는다. */
function 격리유효(행, { host, 지금ms, 살아있나, 시작맵 }) {
  if (!(지금ms >= Date.parse(행.until_at))) return true;
  const pid = Number(행.child_pid);
  if (행.host !== host || !Number.isInteger(pid) || pid <= 0 || !살아있나(pid)) return false;
  return !(행.child_start && 시작맵.has(pid) && 시작맵.get(pid) !== 행.child_start);
}
const 격리PID들 = (행들, host, 살아있나) => 행들.filter(r => r.host === host && Number(r.child_pid) > 0 && 살아있나(Number(r.child_pid))).map(r => Number(r.child_pid));
/** 쓰기 잠금 안: 풀린 격리 행은 지우고, 남은 격리를 Map(열쇠 → 행)으로 낸다. */
function 격리정리(db, { host, 지금ms, 살아있나, 시작시각조회 }) {
  const 행들 = db.prepare('SELECT account_key, lease_id, child_pid, child_start, host, reason, marked_at, until_at FROM account_quarantine').all();
  const 남은 = new Map();
  if (!행들.length) return 남은;
  const 찾을 = 격리PID들(행들, host, 살아있나);
  const 시작맵 = 찾을.length ? 시작시각조회(찾을) : new Map();
  for (const 행 of 행들) {
    if (격리유효(행, { host, 지금ms, 살아있나, 시작맵 })) { if (!남은.has(행열쇠(행.account_key))) 남은.set(행열쇠(행.account_key), { ...행 }); }
    else db.prepare('DELETE FROM account_quarantine WHERE account_key = ? AND lease_id = ?').run(행.account_key, 행.lease_id);
  }
  return 남은;
}
/** 읽기만 한다 — 아직 막는 격리 열쇠들(Set). 표가 없으면 빈 집합. */
function 격리열쇠읽기(db파일, { host = os.hostname(), 지금ms = Date.now(), 살아있나 = 프로세스살아있나, 시작시각조회 = 프로세스시작시각조회 } = {}) {
  const 결과 = new Set();
  if (!db파일 || !fs.existsSync(db파일)) return 결과;
  const db = new DatabaseSync(db파일);
  try {
    db.exec('PRAGMA busy_timeout = 5000;');
    if (!db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'account_quarantine'").get()) return 결과;
    const 행들 = db.prepare('SELECT account_key, lease_id, child_pid, child_start, host, reason, marked_at, until_at FROM account_quarantine').all();
    const 찾을 = 격리PID들(행들, host, 살아있나);
    const 시작맵 = 찾을.length ? 시작시각조회(찾을) : new Map();
    for (const 행 of 행들) if (격리유효(행, { host, 지금ms, 살아있나, 시작맵 })) 결과.add(행열쇠(행.account_key));
  } finally { db.close(); }
  return 결과;
}
/**
 * 지금 활성인 격리 열쇠들(Set) — 계정임대잡기가 거절하는 것과 같은 판정(격리유효: 격리 시간이 남았거나 그 자식 PID가 살아 있음)이다(검수 r3 P1-D).
 * 부모 임대 행이 회수된 뒤에도 UNCONFIRMED_CHILD_EXIT 같은 격리가 남은 계정을 자원장부가 「빌릴 수 있음」으로 세지 않게 한다. 읽기만 한다.
 */
function 활성격리열쇠들(db파일, { 지금 = new Date(), 살아있나 = 프로세스살아있나, host = os.hostname(), 시작시각조회 = 프로세스시작시각조회 } = {}) {
  const 지금ms = 지금 instanceof Date ? 지금.getTime() : Number.isFinite(지금) ? 지금 : Date.now();
  return 격리열쇠읽기(db파일, { host, 지금ms, 살아있나, 시작시각조회 });
}
/** 이 작업이 서버의 로그인 정리를 확인하지 못한 채 임대를 놓을 때 남긴다 — 다음에 그 계정을 빌리는 작업이 그 슬롯의 정리를 먼저 확인한다. */
const 임대비정상표시 = (db파일, 열쇠, 작업ID, 슬롯) => 임대바꾸기(db파일, db => { 이력남기기(db, 열쇠, 작업ID, 슬롯, new Date().toISOString()); return true; });
/**
 * 빌려 쓰는 계정들(--점검용 · 계정 폴더와 이메일은 내지 않는다) — [{ 별칭, 작업, 슬롯, 호스트, 때, 살아있음 }].
 * 살아있음이 거짓인 행은 죽었거나 PID를 다른 프로세스가 다시 받은 것이다(다음 작업이 회수한다 · GB10).
 */
function 임대목록(db파일, { host = os.hostname(), 지금 = new Date(), 살아있나 = 프로세스살아있나, 시작시각조회 = 프로세스시작시각조회, 내시작: 준내시작 = undefined } = {}) {
  if (!db파일 || !fs.existsSync(db파일)) return [];
  try {
    const 행들 = 임대행읽기(db파일);
    const 내시작 = 준내시작 !== undefined ? 준내시작 : 내시작필요(행들, host) ? 내프로세스시작시각() : null;
    const 찾을 = 견줄PID들(행들, host, 살아있나);
    const 시작맵 = 찾을.length ? 시작시각조회(찾을) : new Map();
    return 행들.map(r => {
      const 자식남음 = 자식남은낡은행(r, host, 살아있나);
      // 부모가 죽었어도 기록된 자식이 살아 있으면 빈 계정으로 보이지 않게 살아있음으로 둔다(자식남음으로 까닭을 함께 낸다).
      return { 별칭: r.alias, 작업: r.job_id, 슬롯: r.slot ?? null, 호스트: r.host, 때: r.acquired_at,
        살아있음: !임대행낡음(r, { host, 지금, 살아있나, 시작맵, 내시작 }) || 자식남음, ...(자식남음 ? { 자식남음: true } : {}) };
    });
  } catch { return []; }
}

/** 로컬 워커 작업 ID — local-<ts>-<rand>. */
const 로컬작업ID = () => `local-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
/** 임대 행이 로컬 워커 것인가 원격 것인가 — job_id 머리로 가른다(slot이 비어 있으면 원격이 슬롯을 잡기 전일 수도 있다). */
const 임대종류 = 행 => (/^local-/.test(String(행?.job_id ?? 행?.작업 ?? '')) ? '로컬' : '원격');

// ── 명세의 이름(Wave 2C) — 위 함수들과 같다 ──
/** 표를 만들고 예전 표를 맞춘다(쓰기 잠금 안). */
const 임대표초기화 = db파일 => 임대바꾸기(db파일, () => true);
const 임대조회 = 임대목록;
const 계정빌리기 = 계정임대잡기;
const 임대하트비트 = 임대심장;
const 임대반납 = 계정임대풀기;
const 계정더러움표시 = 임대비정상표시;

module.exports = {
  실제경로, 경로정규화, 고정별칭, 고정DB파일, 임대DB파일, 다른호스트임대만료ms, 원격격리ms, 기본설정폴더, 계정임대열쇠, 행열쇠, 후보점유조회, 자기부모교착, 계정열쇠, 프로세스살아있나, 프로세스시작시각조회, 시작시각ms, 내프로세스시작시각,
  임대행낡음, 임대행읽기, 계정임대잡기, 임대자식기록, 자식PID풀기, 남은사용가능계정있나, 임대유효확인, 임대슬롯기록, 임대심장, 계정임대풀기, 이력지우기, 임대비정상표시, 임대목록,
  로컬작업ID, 임대종류, 임대격리표시, 격리열쇠읽기, 활성격리열쇠들, 자식미확인사유, 자식미확인격리ms,
  임대표초기화, 임대조회, 계정빌리기, 임대하트비트, 임대반납, 계정더러움표시,
};
