// 따뜻한 사본 풀(Warm Worktree Pool, 2026-12-10) — 마스터 설계 2-3절 4번 · 7-2절 「빠름」 · 7-3절 1번.
//
// 왜: 예약 회차마다 7만 9천 파일 워크트리를 새로 풀어 18~65분을 쓰고 exit 124(워크트리 타임아웃)로 죽었다.
//   <repoRoot>/.tmp/오리진/_warm_pool/slot-1..4에 상시 데워 둔 분리(detached) 워크트리 넷을 두고, 회차는 그 가운데 빈 슬롯 하나를
//   원자 잠금으로 빌려 바뀐 파일만 맞춘다(fetch → checkout --detach --force → reset --hard → sparse 동기화 → clean -ffdx, 보통 5초 안).
//
// 계약:
//   acquireWarmSlot({ repoRoot, poolDir, slotCount = 4, targetSha, holderId, leaseTtlMs = 3시간, lightSparse = true, gitImpl, nowImpl })
//     → { slot, slotDir, lockFile, token, holderId, targetSha, tree, reused, initialized, elapsedMs, expiresAt }
//     - 슬롯 잠금은 <poolDir>/slot-N.slot.lock.json을 'wx'로 만든다. 살아 있는(만료 전) 보유자의 슬롯은 건너뛴다.
//     - 만료 잠금·빈 잠금(생성 뒤 유예 5초가 지난 0바이트/깨진 잠금) 회수와 반납·해제는 슬롯별 보조 잠금
//       <poolDir>/slot-N.reclaim.lock 안에서만 한다(GB15·GB28). 보조 잠금 안에서 잠금 파일을 다시 읽어 여전히 같은
//       만료 잠금일 때만 지우므로, 다른 회수자가 방금 새로 잡은 잠금을 덮거나 두 작업이 같은 슬롯을 동시에 잡을 수 없다.
//     - 풀 소유 표식 <poolDir>/slot-N.synk-warm-slot.json과 `git rev-parse --git-common-dir` 대조로, 풀이 만들지 않은 폴더나
//       다른 저장소의 워크트리는 지우거나 강제 체크아웃하지 않고 건너뛴다(GB16).
//     - 슬롯이 아직 워크트리가 아니면 한 번만 만든다: 표식 → worktree add --no-checkout --detach → sparse 동기화 → checkout.
//     - 이미 있으면 새로 풀지 않고 맞춘다. 강제 종료가 남긴 index.lock 같은 git 잠금은 먼저 치운다(B11).
//     - 빌릴 때마다 lightSparse에 맞춰 sparse 상태를 명시 동기화한다(true면 set, false면 disable — GB27).
//     - 이전 회차의 무시 대상 파일(.env·캐시)까지 `clean -ffdx`로 지운다. node_modules 링크·정션은 늘 떼어 낸다(GA25).
//     - 끝에 HEAD^{tree}와 <targetSha>^{tree}가 40자리 해시까지 같고 status --porcelain이 비었는지 단언한다.
//       어긋나면 잠금을 풀고 WARM_SLOT_TREE_MISMATCH · WARM_SLOT_DIRTY로 던진다(Fail-Closed).
//     - 빈 슬롯이 없으면 WARM_POOL_EXHAUSTED를 던진다.
//   releaseWarmSlot(lease, { reset = true }) → { released, reset }
//     - 먼저 보조 잠금 안에서 잠금 토큰이 내 것인지 확인한다(GB14). 남이 빌린 슬롯이면 작업 폴더에 손대지 않고 { released: false }.
//     - 내 것이면 임대를 잠시 연장한 뒤 깨끗이(reset --hard HEAD + clean -ffdx) 되돌리고 내 토큰의 잠금만 지운다.
//
// 시험: node --test tests/오리진자율_기술흡수_수집TTL.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';

const require = createRequire(import.meta.url);

export const DEFAULT_SLOT_COUNT = 4;
export const DEFAULT_LEASE_TTL_MS = 3 * 3600_000;
export const EMPTY_LOCK_GRACE_MS = 5_000;
const MUTEX_STALE_MS = 120_000;
const SHA40 = /^[0-9a-f]{40}$/;
const MARKER_KIND = 'synk-warm-slot';
const LIGHT_DEFAULT_EXCLUDE = ['docs/캐릭터', 'docs/홍보물', 'docs/라디오'];
const LIGHT_DEFAULT_MEDIA = { 폴더: 'docs/마케팅', 확장자: ['wav', 'png', 'jpg', 'jpeg', 'webp', 'mp3', 'm4a', 'mp4', 'mov'] };
/** GA25: node_modules 링크·정션은 늘 뗀다(shareWritableNodeModules는 무시). 떼지 못하면 false. */
function dropNodeModulesLink(slotDir) {
  const nm = path.join(slotDir, 'node_modules');
  let st = null;
  try { st = fs.lstatSync(nm); } catch { st = null; }
  if (!st || !st.isSymbolicLink()) return true;
  // 링크 자체만 지운다(대상 폴더 안으로 들어가지 않는다). Windows 디렉터리 정션은 rmdir로 뗀다
  try { fs.unlinkSync(nm); } catch { try { fs.rmdirSync(nm); } catch { /* 아래에서 확인 */ } }
  try { return !fs.lstatSync(nm).isSymbolicLink(); } catch { return true; }
}
// GC1: 호출 환경의 저장소 지정 변수가 -C 슬롯경로를 덮어 라이브 작업본을 정리하지 않게 지운다
const GIT_SCRUB_ENV = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR'];

export function defaultPoolDir(repoRoot) {
  return path.join(path.resolve(repoRoot), '.tmp', '오리진', '_warm_pool');
}

export function slotPaths({ repoRoot, poolDir, slotCount = DEFAULT_SLOT_COUNT }) {
  const root = path.resolve(poolDir || defaultPoolDir(repoRoot));
  if (!Number.isInteger(slotCount) || slotCount < 1 || slotCount > 16) throw poolError('WARM_POOL_BAD_SLOT_COUNT', `slotCount는 1~16: ${slotCount}`);
  return Array.from({ length: slotCount }, (_, i) => ({
    slot: i + 1,
    slotDir: path.join(root, `slot-${i + 1}`),
    lockFile: path.join(root, `slot-${i + 1}.slot.lock.json`),
    markerFile: path.join(root, `slot-${i + 1}.synk-warm-slot.json`),
  }));
}

/** light 워크트리와 같은 non-cone sparse 무늬(tools/클로드예약/실행.js buildLightSparsePatterns와 같은 규칙). */
export function lightSparsePatterns() {
  let 뺄 = LIGHT_DEFAULT_EXCLUDE;
  let 미디어 = LIGHT_DEFAULT_MEDIA;
  try {
    const core = require('./git-publish-core.cjs');
    if (Array.isArray(core.가볍게뺄) && core.가볍게뺄.every((x) => typeof x === 'string' && x)) 뺄 = core.가볍게뺄;
    if (core.가볍게미디어 && typeof core.가볍게미디어.폴더 === 'string' && Array.isArray(core.가볍게미디어.확장자)) 미디어 = core.가볍게미디어;
  } catch { /* 기본값 */ }
  return ['/*', ...뺄.map((p) => `!/${p}/`), ...미디어.확장자.map((e) => `!/${미디어.폴더}/**/*.${e.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)}`)];
}

function poolError(code, message, extra = {}) {
  const e = new Error(`${code}: ${message}`);
  e.code = code;
  Object.assign(e, extra);
  return e;
}

function defaultGit(args, { cwd, input, timeout = 600_000 } = {}) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' };
  for (const k of GIT_SCRUB_ENV) delete env[k];
  const r = spawnSync('git', args, { cwd, input, encoding: 'utf8', windowsHide: true, timeout, env });
  return { status: r.status, stdout: String(r.stdout || ''), stderr: String(r.stderr || (r.error ? r.error.message : '')) };
}

function readLock(lockFile) {
  try { return JSON.parse(fs.readFileSync(lockFile, 'utf8')); } catch { return null; }
}

/**
 * 카본 #5: 프로세스 시작 시각 지문 — Linux는 /proc/<pid>/stat 22번째 칸(부팅 뒤 클록 틱). 확인할 수 없는 OS는 null.
 * pid만으로는 Windows의 pid 재사용 때 남의 프로세스를 보유자로 오인해 슬롯이 영구 고착된다.
 */
export function procStartToken(pid) {
  if (process.platform !== 'linux') return null;
  try {
    const s = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const rest = s.slice(s.lastIndexOf(')') + 2).split(' '); // 3번째 칸(state)부터
    const v = rest[22 - 3];
    return /^\d+$/.test(v || '') ? v : null;
  } catch { return null; }
}
const MY_PROC_START = procStartToken(process.pid);

/**
 * GC3·카본 #5: 같은 호스트의 다른 프로세스 보유자 — pid가 살아 있고 기록된 시작 시각 지문이 지금 그 pid의 지문과 정확히 같을 때만
 * TTL이 지나도 살아 있다고 본다. 지문을 대조할 수 없으면(지문 없음 · 지원 안 하는 OS) maxUnverifiedAgeMs 안에서만 pid를 믿고,
 * 그 밖에는 expiresAt(자동 갱신으로 연장된다)에 맡긴다. EPERM만으로 살아 있다고 단정하지 않는다.
 */
function holderPidAlive(rec, { ageMs = Infinity, maxUnverifiedAgeMs = 0 } = {}) {
  const pid = Number(rec && rec.pid);
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
  if (rec.host && rec.host !== os.hostname()) return false;
  let exists = false;
  try { process.kill(pid, 0); exists = true; } catch (e) { exists = e.code === 'EPERM'; }
  if (!exists) return false;
  const nowStart = procStartToken(pid);
  if (rec.procStart && nowStart) return String(rec.procStart) === nowStart;
  return ageMs < maxUnverifiedAgeMs;
}

/** GA33: 이 프로세스에서 아직 반납하지 않은 acquireWarmSlot 임대(token → { lockFile, slotDir, timer }). */
const ACTIVE_LEASES = new Map();

function lockAlive(lock, now) {
  if (lock && lock.token && ACTIVE_LEASES.has(lock.token)) return true; // 같은 프로세스의 활성 임대는 TTL이 지나도 살아 있다
  const exp = Number(lock && lock.expiresAt);
  return (Number.isFinite(exp) && exp > now) || holderPidAlive(lock);
}

function stopLease(token) {
  const a = ACTIVE_LEASES.get(token);
  if (!a) return;
  clearInterval(a.timer);
  ACTIVE_LEASES.delete(token);
}

/** GA33: 반납 전까지 임대를 leaseTtlMs/3 주기로 자동 갱신한다(장기 작업 중 만료 회수 방지). 타이머는 프로세스를 붙잡지 않는다. */
function registerLease(lease, leaseTtlMs) {
  const timer = setInterval(() => {
    try {
      const r = renewWarmSlot(lease, leaseTtlMs);
      if (!r.renewed) stopLease(lease.token); // 잠금을 잃었다 — 더 갱신하지 않는다
    } catch { /* 보조 잠금이 바쁘면 다음 주기에 다시 */ }
  }, Math.max(500, Math.floor(leaseTtlMs / 3)));
  if (typeof timer.unref === 'function') timer.unref();
  ACTIVE_LEASES.set(lease.token, { lockFile: lease.lockFile, slotDir: lease.slotDir, timer });
}

function sleepMs(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

function mutexPathOf(lockFile) {
  return lockFile.replace(/\.slot\.lock\.json$/u, '') + '.reclaim.lock';
}

/**
 * 슬롯별 보조 잠금(회수·반납·해제 직렬화). 주인이 죽어 남은 보조 잠금은 MUTEX_STALE_MS 뒤에 치운다.
 * 끝나면 흔적을 남기지 않는다.
 */
function withSlotMutex(lockFile, fn, { waitMs = 30_000 } = {}) {
  const m = mutexPathOf(lockFile);
  const mine = crypto.randomBytes(8).toString('hex');
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      const fd = fs.openSync(m, 'wx');
      try { fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, host: os.hostname(), procStart: MY_PROC_START, token: mine, at: Date.now() })); } finally { fs.closeSync(fd); }
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    // GC4·GA34: 낡은 보조 잠금 회수는 회수 가드(<m>.reap)를 'wx'로 잡은 단 한 명만 한다. 가드 안에서 다시 읽어
    //   여전히 같은 토큰의 낡은 잠금일 때만 지운다 — 잠금 경로를 비워 두는 이동(rename)이 없어 ABA 경합이 없다.
    let st = null;
    try { st = fs.statSync(m); } catch { st = null; }
    if (!st) continue; // 방금 풀렸다 — 다시 잡아 본다
    const rec = readLock(m);
    const ageOf = (r, s) => Date.now() - (r && Number.isFinite(Number(r.at)) ? Number(r.at) : s.mtimeMs);
    const fresh = rec === null && Date.now() - st.mtimeMs < EMPTY_LOCK_GRACE_MS; // 막 만들어져 아직 쓰는 중
    const stale = (r, s) => { const age = ageOf(r, s); return age > MUTEX_STALE_MS && !holderPidAlive(r, { ageMs: age, maxUnverifiedAgeMs: MUTEX_STALE_MS * 10 }); };
    if (!fresh && stale(rec, st)) {
      const reap = `${m}.reap`;
      let guard = null;
      try { guard = fs.openSync(reap, 'wx'); } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        // 회수자가 비정상 종료해 남긴 가드는 충분히 낡았을 때만 치운다
        try { if (Date.now() - fs.statSync(reap).mtimeMs > MUTEX_STALE_MS * 2) fs.rmSync(reap, { force: true }); } catch { /* 이미 없다 */ }
      }
      if (guard !== null) {
        try {
          fs.closeSync(guard);
          let st2 = null;
          try { st2 = fs.statSync(m); } catch { st2 = null; }
          const rec2 = st2 ? readLock(m) : null;
          const same = rec ? !!rec2 && rec2.token === rec.token : rec2 === null && !!st2 && st2.mtimeMs === st.mtimeMs;
          if (st2 && same && stale(rec2, st2)) fs.unlinkSync(m);
        } catch { /* 남이 먼저 치웠다 */ } finally {
          fs.rmSync(reap, { force: true });
        }
        continue;
      }
    }
    if (Date.now() > deadline) throw poolError('WARM_POOL_MUTEX_TIMEOUT', `보조 잠금을 얻지 못함: ${m}`);
    sleepMs(20);
  }
  try {
    return fn();
  } finally {
    const cur = (() => { try { return JSON.parse(fs.readFileSync(m, 'utf8')); } catch { return null; } })();
    if (cur && cur.token === mine) fs.rmSync(m, { force: true });
  }
}

/** 슬롯 잠금 하나를 잡아 본다. 잡으면 { token, expiresAt }, 살아 있는 보유자가 있으면 null. */
export function tryLockSlot(lockFile, { holderId, leaseTtlMs = DEFAULT_LEASE_TTL_MS, now = Date.now() } = {}) {
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  const token = crypto.randomBytes(12).toString('hex');
  const body = () => JSON.stringify({ holderId: String(holderId || 'unknown'), pid: process.pid, host: os.hostname(), procStart: MY_PROC_START, token, acquiredAt: now, expiresAt: now + leaseTtlMs });
  const create = () => {
    const fd = fs.openSync(lockFile, 'wx');
    try { fs.writeFileSync(fd, body()); } finally { fs.closeSync(fd); }
    return { token, expiresAt: now + leaseTtlMs };
  };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try { return create(); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    // 회수는 보조 잠금 안에서 다시 읽고 판정한다(GB15·GB28)
    let res;
    try { res = withSlotMutex(lockFile, () => {
      let st;
      try { st = fs.statSync(lockFile); } catch (e) { if (e.code === 'ENOENT') return 'retry'; throw e; }
      const cur = readLock(lockFile);
      if (cur) { if (lockAlive(cur, now)) return 'alive'; }
      else if (Date.now() - st.mtimeMs < EMPTY_LOCK_GRACE_MS) return 'alive'; // 막 만들어져 아직 쓰는 중
      // GA34: 보조 잠금 안이라 다른 회수자·반납자가 없다. 잠금이 있는 동안은 누구도 'wx'로 새로 만들 수 없으므로
      //   다시 읽어 같은 잠금일 때만 바로 지우고 새로 만든다(경로를 비워 두는 이동 없음)
      const again = readLock(lockFile);
      if (cur ? !again || again.token !== cur.token : again !== null) return 'alive';
      try { fs.unlinkSync(lockFile); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      try { return create(); } catch (e) { if (e.code === 'EEXIST') return 'alive'; throw e; }
    }); } catch (e) { if (e.code === 'WARM_POOL_MUTEX_TIMEOUT') return null; throw e; } // 반납 정리 중인 슬롯은 바쁨으로 본다
    if (res && typeof res === 'object') return res;
    if (res === 'alive') return null;
  }
  return null;
}

function unlockSlot(lockFile, token) {
  return withSlotMutex(lockFile, () => {
    const cur = readLock(lockFile);
    if (!cur || cur.token !== token) return false;
    fs.rmSync(lockFile, { force: true });
    return true;
  });
}

const realOf = (p) => { try { return fs.realpathSync.native(path.resolve(p)); } catch { return null; } };
/** GA26: 볼륨·파일 ID와 실제 경로 원문이 모두 같아야 같은 폴더다. */
function samePath(a, b) {
  const [x, y] = [a, b].map((p) => (p ? realOf(p) : null));
  if (!x || x !== y) return false;
  try { const [s, t] = [x, y].map((p) => fs.statSync(p, { bigint: true })); return s.dev === t.dev && s.ino === t.ino; } catch { return false; }
}
const sameMissingPath = (a, b) => path.basename(a) === path.basename(b) && samePath(path.dirname(a), path.dirname(b));

function commonDirOf(dir, git) {
  const r = git(['-C', dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { timeout: 30_000 });
  if (r.status !== 0) return null;
  const v = r.stdout.trim();
  return v ? realOf(path.isAbsolute(v) ? v : path.join(dir, v)) : null;
}

/** 이 저장소의 풀 워크트리인가: 최상위가 슬롯 폴더 자신이고 git 공용 폴더가 원본 저장소와 같다(GB16). */
function isPoolWorktree(slotDir, repoCommon, git) {
  if (!fs.existsSync(path.join(slotDir, '.git'))) return false;
  const top = git(['-C', slotDir, 'rev-parse', '--show-toplevel'], { timeout: 30_000 });
  if (top.status !== 0) return false;
  return samePath(top.stdout.trim(), slotDir) && samePath(commonDirOf(slotDir, git), repoCommon);
}

function readMarker(markerFile) {
  try { return JSON.parse(fs.readFileSync(markerFile, 'utf8')); } catch { return null; }
}

const SLOT_ID_FILE = 'synk-warm-slot-id';
function readSlotId(gitDir) {
  try { return fs.readFileSync(path.join(gitDir, SLOT_ID_FILE), 'utf8').trim(); } catch { return ''; }
}

function slotGitDirOf(slotDir, git) {
  const r = git(['-C', slotDir, 'rev-parse', '--path-format=absolute', '--git-dir'], { timeout: 30_000 });
  const v = r.status === 0 ? r.stdout.trim() : '';
  return v ? realOf(path.isAbsolute(v) ? v : path.join(slotDir, v)) : null;
}

/**
 * GB1·GB2·GB16·GA32: 표식과 전용 git 폴더의 슬롯 id가 모두 맞을 때만 풀 소유다.
 */
function isOwnedPoolWorktree(markerFile, slotDir, repoCommon, git) {
  const m = readMarker(markerFile);
  if (!m || m.kind !== MARKER_KIND || !samePath(m.repoCommonDir, repoCommon) || !samePath(m.slotDir, slotDir)) return false;
  if (!m.slotGitDir || !m.slotInstanceId) return false;
  const gd = slotGitDirOf(slotDir, git);
  if (!samePath(gd, String(m.slotGitDir)) || !samePath(path.dirname(gd), path.join(repoCommon, 'worktrees'))) return false;
  const id = readSlotId(gd);
  if (!id || id !== String(m.slotInstanceId)) return false;
  return isPoolWorktree(slotDir, repoCommon, git);
}

function writeMarker(markerFile, slotDir, repoCommon, slotGitDir = null, dotGit = null, slotInstanceId = null) {
  fs.mkdirSync(path.dirname(markerFile), { recursive: true });
  const body = { kind: MARKER_KIND, slotDir: path.resolve(slotDir), repoCommonDir: repoCommon, at: new Date().toISOString() };
  if (slotGitDir) body.slotGitDir = slotGitDir;
  if (dotGit) body.dotGit = dotGit;
  if (slotInstanceId) body.slotInstanceId = slotInstanceId;
  fs.writeFileSync(markerFile, JSON.stringify(body, null, 2));
}

function must(r, what) {
  if (r.status !== 0) throw poolError('WARM_SLOT_GIT_FAILED', `${what}(종료 ${r.status}): ${String(r.stderr || '').trim().slice(0, 400)}`);
  return r;
}

function resolveCommit(repoRoot, target, git) {
  const r = git(['-C', repoRoot, 'rev-parse', '--verify', '--quiet', `${target}^{commit}`], { timeout: 30_000 });
  return r.status === 0 && SHA40.test(r.stdout.trim()) ? r.stdout.trim() : null;
}

/** B11: 강제 종료가 슬롯 git 폴더에 남긴 잠금(index.lock 등)을 치운다. 슬롯 임대를 쥔 쪽만 부른다. */
function clearStaleGitLocks(slotDir, git) {
  const r = git(['-C', slotDir, 'rev-parse', '--absolute-git-dir'], { timeout: 30_000 });
  if (r.status !== 0) return [];
  const gitDir = r.stdout.trim();
  const removed = [];
  for (const name of ['index.lock', 'HEAD.lock', 'shallow.lock', 'sparse-checkout.lock', 'config.worktree.lock']) {
    const p = path.join(gitDir, name === 'sparse-checkout.lock' ? path.join('info', name) : name);
    try { if (fs.statSync(p).isFile()) { fs.rmSync(p, { force: true }); removed.push(name); } } catch { /* 없음 */ }
  }
  return removed;
}

function worktreeConfigOn(root, git, enable) {
  const wc = git(['-C', root, 'config', '--bool', '--get', 'extensions.worktreeConfig'], { timeout: 30_000 });
  if (wc.stdout.trim() === 'true') return true;
  if (!enable) return false;
  return git(['-C', root, 'config', 'extensions.worktreeConfig', 'true'], { timeout: 30_000 }).status === 0;
}

function slotSparseOn(slotDir, git) {
  const r = git(['-C', slotDir, 'config', '--worktree', '--bool', '--get', 'core.sparseCheckout'], { timeout: 30_000 });
  return r.status === 0 && r.stdout.trim() === 'true';
}

/** GB27: 빌릴 때마다 sparse 상태를 요청에 맞춘다. 경량이면 무늬를 다시 쓰고, 전체 요청이면 sparse를 끈다. */
function syncSparse(root, slotDir, lightSparse, git) {
  const wcOn = worktreeConfigOn(root, git, lightSparse);
  if (lightSparse) {
    if (wcOn) must(git(['-C', slotDir, 'sparse-checkout', 'set', '--no-cone', '--stdin'], { input: `${lightSparsePatterns().join('\n')}\n`, timeout: 600_000 }), 'sparse-checkout set');
    return;
  }
  if (!wcOn) return; // 슬롯별 설정이 꺼져 있으면 sparse를 켠 적도 없다
  if (slotSparseOn(slotDir, git)) must(git(['-C', slotDir, 'sparse-checkout', 'disable'], { timeout: 1_800_000 }), 'sparse-checkout disable');
  if (slotSparseOn(slotDir, git)) throw poolError('WARM_SLOT_SPARSE_MISMATCH', `전체 작업본을 요청했지만 ${slotDir}의 sparse가 꺼지지 않았다`);
}

/** 슬롯을 빌려 targetSha에 정확히 맞춘다. */
export function acquireWarmSlot({
  repoRoot, poolDir, slotCount = DEFAULT_SLOT_COUNT, targetSha, holderId, leaseTtlMs = DEFAULT_LEASE_TTL_MS, lightSparse = true,
  gitImpl, nowImpl, fetchRemote = 'origin', shareWritableNodeModules = false,
} = {}) {
  if (!repoRoot) throw poolError('WARM_POOL_BAD_ARGS', 'repoRoot가 없다');
  if (!targetSha || typeof targetSha !== 'string') throw poolError('WARM_POOL_BAD_ARGS', 'targetSha가 없다');
  if (!holderId) throw poolError('WARM_POOL_BAD_ARGS', 'holderId가 없다');
  const git = gitImpl || defaultGit;
  const now = () => (nowImpl ? nowImpl() : Date.now());
  const root = path.resolve(repoRoot);
  const started = Date.now();
  const foreign = [];
  let repoCommon;

  for (const s of slotPaths({ repoRoot: root, poolDir, slotCount })) {
    const lock = tryLockSlot(s.lockFile, { holderId, leaseTtlMs, now: now() });
    if (!lock) continue;
    const lease = { slot: s.slot, slotDir: s.slotDir, lockFile: s.lockFile, markerFile: s.markerFile, token: lock.token, holderId: String(holderId), expiresAt: lock.expiresAt };
    registerLease(lease, leaseTtlMs);
    const hold = (what, needMs = 600_000) => {
      const lost = withSlotMutex(s.lockFile, () => ensureLease(lease, needMs, leaseTtlMs, now()));
      if (lost) throw poolError('WARM_SLOT_LEASE_LOST', `슬롯 ${s.slot} 잠금이 ${lost}(${what})`);
    };
    const git = (args, o) => { hold(args[2], o.timeout); return (gitImpl || defaultGit)(args, o); }; // GA24: 명령 직전마다 임대 확인·연장
    let skipForeign = false;
    try {
      hold('임대 직후');
      if (repoCommon === undefined) repoCommon = commonDirOf(root, git);
      if (!repoCommon) throw poolError('WARM_POOL_NOT_A_REPO', `원본 저장소의 git 공용 폴더를 찾지 못함: ${root}`);

      // GB16·GC2·GA32: 이미 있던 표식이 원본 저장소와 맞는 풀 워크트리(봉인된 슬롯 git 폴더까지 일치)만 풀 소유로 인정한다.
      //   표식 없는 워크트리·비어 있지 않은 일반 폴더는 표식을 새로 쓰거나 지우지 않고 건너뛴 뒤 다음 슬롯을 본다(빈 폴더만 새로 만든다).
      let initialized = false;
      let exists = fs.existsSync(s.slotDir);
      const prev = readMarker(s.markerFile);
      const isOurs = exists && isOwnedPoolWorktree(s.markerFile, s.slotDir, repoCommon, git);
      if (exists && !isOurs) {
        let empty = false;
        try { empty = fs.lstatSync(s.slotDir).isDirectory() && fs.readdirSync(s.slotDir).length === 0; } catch { empty = false; }
        if (!empty) {
          foreign.push(s.slotDir); // WARM_SLOT_FOREIGN — 손대지 않고 다음 빈 슬롯으로
          skipForeign = true;
        } else {
          fs.rmdirSync(s.slotDir);
          fs.rmSync(s.markerFile, { force: true });
          exists = false;
        }
      }
      if (skipForeign) { stopLease(lock.token); unlockSlot(s.lockFile, lock.token); continue; }

      // 대상 커밋 — 없으면 한 번 받아 온다(워크트리는 저장소의 객체를 함께 쓴다)
      let sha = resolveCommit(root, targetSha, git);
      if (!sha && fetchRemote) {
        hold('fetch 전');
        git(['-C', root, 'fetch', '--quiet', fetchRemote], { timeout: 600_000 });
        hold('fetch 뒤');
        sha = resolveCommit(root, targetSha, git);
      }
      if (!sha) throw poolError('WARM_SLOT_UNKNOWN_TARGET', `대상 커밋을 찾지 못함: ${targetSha}`);

      if (!isOurs) {
        const adminDir = path.join(repoCommon, 'worktrees', `slot-${s.slot}`);
        let gitdir = '';
        try { gitdir = fs.readFileSync(path.join(adminDir, 'gitdir'), 'utf8').trim(); } catch { gitdir = ''; }
        if (gitdir && !fs.existsSync(s.slotDir) && sameMissingPath(path.dirname(gitdir), s.slotDir)) {
          // GA1: 봉인된 슬롯 id까지 맞는 내 등록만 치운다. 같은 경로를 썼던 수동 워크트리의 등록·인덱스는 두고 다음 슬롯을 본다
          const mine = !!prev && prev.kind === MARKER_KIND && samePath(prev.repoCommonDir, repoCommon) && prev.slotDir === path.resolve(s.slotDir)
            && !!prev.slotInstanceId && readSlotId(adminDir) === String(prev.slotInstanceId);
          if (!mine) { foreign.push(s.slotDir); stopLease(lock.token); unlockSlot(s.lockFile, lock.token); continue; }
          fs.rmSync(adminDir, { recursive: true, force: true });
        }
        fs.mkdirSync(path.dirname(s.slotDir), { recursive: true });
        writeMarker(s.markerFile, s.slotDir, repoCommon);
        hold('worktree add 전');
        must(git(['-C', root, 'worktree', 'add', '--no-checkout', '--detach', s.slotDir, sha], { timeout: 600_000 }), 'worktree add --no-checkout --detach');
        hold('worktree add 뒤');
        const gd = slotGitDirOf(s.slotDir, git);
        if (!gd || !fs.existsSync(gd)) throw poolError('WARM_SLOT_GIT_FAILED', `슬롯 ${s.slot} 전용 git 폴더를 찾지 못함`);
        lease.slotInstanceId = crypto.randomUUID();
        fs.writeFileSync(path.join(gd, SLOT_ID_FILE), lease.slotInstanceId);
        let dotGit = null;
        try { dotGit = fs.readFileSync(path.join(s.slotDir, '.git'), 'utf8').trim(); } catch { dotGit = null; }
        writeMarker(s.markerFile, s.slotDir, repoCommon, gd, dotGit, lease.slotInstanceId);
        syncSparse(root, s.slotDir, lightSparse, git);
        hold('첫 체크아웃 전');
        must(git(['-C', s.slotDir, 'checkout', '--detach', '--force', sha], { timeout: 1_800_000 }), '첫 체크아웃');
        hold('첫 체크아웃 뒤');
        initialized = true;
      } else {
        lease.slotInstanceId = String(readMarker(s.markerFile).slotInstanceId);
        clearStaleGitLocks(s.slotDir, git);
        hold('checkout 전');
        must(git(['-C', s.slotDir, 'checkout', '--detach', '--force', sha], { timeout: 600_000 }), 'checkout --detach --force');
        must(git(['-C', s.slotDir, 'reset', '--hard', sha], { timeout: 600_000 }), 'reset --hard');
        syncSparse(root, s.slotDir, lightSparse, git);
        hold('checkout 뒤');
      }
      must(git(['-C', s.slotDir, 'reset', '--hard', sha], { timeout: 600_000 }), 'reset --hard');
      hold('clean 전');
      if (!dropNodeModulesLink(s.slotDir)) throw poolError('WARM_SLOT_NODE_MODULES_LINK', `슬롯 ${s.slot}의 node_modules 링크를 떼지 못했다`);
      must(git(['-C', s.slotDir, 'clean', '-ffdx'], { timeout: 600_000 }), 'clean -ffdx');
      hold('clean 뒤');

      const head = must(git(['-C', s.slotDir, 'rev-parse', 'HEAD^{tree}'], { timeout: 30_000 }), 'HEAD^{tree}').stdout.trim();
      const want = must(git(['-C', s.slotDir, 'rev-parse', `${sha}^{tree}`], { timeout: 30_000 }), 'target^{tree}').stdout.trim();
      if (!SHA40.test(head) || !SHA40.test(want) || head !== want) {
        throw poolError('WARM_SLOT_TREE_MISMATCH', `슬롯 ${s.slot} 트리 ${head || '?'} ≠ 대상 ${want || '?'}`);
      }
      const st = must(git(['-C', s.slotDir, 'status', '--porcelain'], { timeout: 120_000 }), 'status --porcelain');
      if (st.stdout.trim() !== '') throw poolError('WARM_SLOT_DIRTY', `슬롯 ${s.slot}이 깨끗하지 않다: ${st.stdout.trim().split(/\r?\n/).slice(0, 5).join(' | ')}`);

      Object.assign(lease, {
        targetSha: sha, tree: head, reused: !initialized, initialized, elapsedMs: Date.now() - started, lightSparse: !!lightSparse,
        repoRoot: root, repoCommon,
      });
      if (!renewWarmSlot(lease, leaseTtlMs).renewed) throw poolError('WARM_SLOT_LEASE_LOST', `슬롯 ${s.slot} 잠금을 잃었다(반환 직전)`);
      return lease;
    } catch (e) {
      stopLease(lock.token);
      unlockSlot(s.lockFile, lock.token); // Fail-Closed — 잠금을 풀고 던진다
      throw e;
    }
  }
  if (foreign.length) throw poolError('WARM_POOL_EXHAUSTED', `빈 슬롯이 없다(풀이 만들지 않은 폴더라 건너뜀: ${foreign.join(', ')})`, { foreign });
  throw poolError('WARM_POOL_EXHAUSTED', `빈 슬롯이 없다(슬롯 ${slotCount}개 모두 살아 있는 보유자)`);
}

function writeLease(lease, cur, expiresAt) {
  const tmp = `${lease.lockFile}.${lease.token}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ ...cur, pid: process.pid, host: os.hostname(), expiresAt }));
  fs.renameSync(tmp, lease.lockFile);
  lease.expiresAt = expiresAt;
}

/** GA24: 보조 잠금 안에서만 부른다. 임대를 잃었으면 까닭을 돌려준다. */
function ensureLease(lease, needMs, ttlMs, nowMs) {
  const cur = readLock(lease.lockFile);
  if (cur?.token !== lease.token) return '다른 보유자에게 넘어갔다';
  if (!(Number(cur.expiresAt) > nowMs)) return '만료됐다';
  const need = needMs + 60_000;
  if (cur.expiresAt - nowMs < need) writeLease(lease, cur, nowMs + Math.max(ttlMs, need));
  return null;
}

/** GC3: 작업이 길어지면 임대를 연장한다. 내 토큰일 때만 연장하고 { renewed, expiresAt }를 돌려준다. */
export function renewWarmSlot(lease, ttlMs = DEFAULT_LEASE_TTL_MS) {
  if (!lease || !lease.lockFile || !lease.token) throw poolError('WARM_POOL_BAD_ARGS', 'lease가 없다');
  return withSlotMutex(lease.lockFile, () => {
    const cur = readLock(lease.lockFile);
    if (!cur || cur.token !== lease.token) return { renewed: false, expiresAt: null };
    const expiresAt = Date.now() + ttlMs;
    writeLease(lease, cur, expiresAt);
    return { renewed: true, expiresAt };
  });
}

/** 작업 뒤 슬롯을 깨끗이 되돌리고 내 잠금만 반납한다. 남이 빌린 슬롯이면 작업 폴더에 손대지 않는다(GB14).
 *  GC5: 토큰 확인 → reset --hard · clean → 잠금 해제를 보조 잠금 하나 안에서 직렬화해, 같은 임대의 중복 반납이
 *  다음 대여자의 파일을 지우지 못하게 한다. */
export function releaseWarmSlot(lease, { reset = true, gitImpl } = {}) {
  if (!lease || !lease.lockFile || !lease.token) throw poolError('WARM_POOL_BAD_ARGS', 'lease가 없다');
  const git = gitImpl || defaultGit;
  stopLease(lease.token); // GA33: 반납하면 자동 갱신을 멈춘다
  return withSlotMutex(lease.lockFile, () => {
    const cur = readLock(lease.lockFile);
    if (!cur || cur.token !== lease.token) return { released: false, reset: false };
    let didReset = false;
    if (reset && lease.slotDir && fs.existsSync(lease.slotDir)) {
      const gd = slotGitDirOf(lease.slotDir, git);
      const own = !!lease.markerFile && !!lease.slotInstanceId && isOwnedPoolWorktree(lease.markerFile, lease.slotDir, lease.repoCommon, git)
        && !!gd && readSlotId(gd) === lease.slotInstanceId;
      if (!own) { fs.rmSync(lease.lockFile, { force: true }); return { released: true, reset: false, error: 'WARM_SLOT_NOT_OWNED' }; }
      const alive = () => ensureLease(lease, 600_000, 0, Date.now()) === null;
      const run = (args) => alive() && git(['-C', lease.slotDir, ...args], { timeout: 600_000 }).status === 0;
      const a = run(['reset', '--hard', 'HEAD']);
      didReset = alive() && dropNodeModulesLink(lease.slotDir) && run(['clean', '-ffdx']) && a;
      if (readLock(lease.lockFile)?.token !== lease.token) return { released: false, reset: didReset };
    }
    fs.rmSync(lease.lockFile, { force: true });
    return { released: true, reset: didReset };
  });
}

/** 풀 상태(시험 · 점검용) — 슬롯마다 워크트리 여부와 잠금 보유자. 빈·깨진 잠금은 '(빈 잠금)'으로 보인다. */
export function poolStatus({ repoRoot, poolDir, slotCount = DEFAULT_SLOT_COUNT, nowImpl } = {}) {
  const now = nowImpl ? nowImpl() : Date.now();
  return slotPaths({ repoRoot, poolDir, slotCount }).map((s) => {
    const lock = readLock(s.lockFile);
    const lockExists = fs.existsSync(s.lockFile);
    let holder = null;
    if (lock && lockAlive(lock, now)) holder = lock.holderId;
    else if (!lock && lockExists) holder = '(빈 잠금)';
    return { slot: s.slot, slotDir: s.slotDir, exists: fs.existsSync(path.join(s.slotDir, '.git')), holder, owned: !!readMarker(s.markerFile) };
  });
}
