'use strict';

const {
  EXIT, LOOP_DIR, LoopExit, isSafeRel, normalizeRel, within, isSanctuaryPath, sanctuaryMatch,
  newRunId, RUN_ID_RE, checkStop, defaultStopFile, assertNoLinkedAncestors, samePath, sha256File,
  applyGitIsolation, wireWriteGuard, posixWrapArgv, splitShellWords, posixReadonlyHelper,
  repoWriteGuard, installRepoWriteGuard, CJS_RESOLVER, ESM_RESOLVER, diskRel,
} = require('./sanctuary.cjs');
const {
  targetStateMap, sanctuaryStateMap, repoDirtyMap, diffStateMaps, diffTrees, RUNNABLE_TEST,
  isTestFile, isRunnableTest, listFiles, copyWithBaseHashes, snapshot, freezeSnapshot,
  planFrozenChanges, copyInto, startMissingWatcher, enforceScope, enforcePatchLimits,
} = require('./diff-scope.cjs');
const {
  labelLowIntegrity, win32Isolate, DEFAULT_BRIDGE_ROOT, lowIntegrityHelper, walDirFor,
  acquireWalLock, releaseWalLock, writeJsonSync, protectRunDir, commitWithWal, prepareSingleCommit, SimulatedCrash,
} = require('./wal-bridge.cjs');

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { StringDecoder } = require('node:string_decoder');

/** 인프로세스 콜백을 감시 문맥 안에서 돌린다. 콜백이 막힌 쓰기를 삼켜도 위반은 남는다. */
async function runGuarded(ctx, stage, round, fn) {
  installRepoWriteGuard();
  const envAllow = ctx.allowKeys || [];
  const store = { root: ctx.repoRoot, allow: ctx.workDir, protect: [ctx.bridgeRoot], lowil: ctx.lowil, posix: ctx.posix, wrapPosix: posixWrapArgv, nodeOptions: trustedNodeOptions(), // GA3: 호출자 플래그는 빼고 루프의 리졸버 + 쓰기 감시만
    envAllow, safeEnv: pickEnv({}, envAllow), filterEnv: (e) => filterChildEnv({}, e, ENV_POLICY, envAllow), loopEnv: ctx.loopEnv || {}, violation: null };
  let out; let thrown = null;
  try { out = await repoWriteGuard.run(store, fn); } catch (e) { thrown = e; }
  if (store.violation) throw new LoopExit(EXIT.SCOPE, 'original_repo_modified', { stage, round, path: store.violation.path, op: store.violation.op });
  if (thrown) throw thrown;
  return out;
}

const SECRET_ENV = /(?:API_?KEY|SECRET|TOKEN|PASSWORD|PASSWD|_PWD$|PRIVATE_KEY|CREDENTIAL|SERVICE_ROLE_KEY|DATABASE_UR[LI]|DB_UR[LI]|POSTGRES_URL|REDIS_URL|MONGODB_URI|MYSQL_URL|DIRECT_URL|_AUTH$|CONN(?:ECTION)?_STR)/i;
const CRED_URL = /:\/\/[^/\s:@]+:[^/\s@]+@/;
const LOOP_ENV_KEYS = new Set(['SYNK_LOOP_WORKTREE_ROOT', 'SYNK_LOOP_READONLY_NM', 'SYNK_LOOP_PROTECT_ROOT', 'SYNK_LOOP_ALLOW_WRITE', 'SYNK_LOOP_PROTECT_BRIDGE', 'SYNK_LOOP_LOWIL_HELPER', 'SYNK_LOOP_POSIX_HELPER', 'SYNK_LOOP_ENV_ALLOW', 'SYNK_LOOP_RUN_ID']);
const SAFE_ENV_KEYS = new Set(['PATH', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'windir', 'WINDIR', 'COMSPEC', 'ComSpec', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH',
  'APPDATA', 'LOCALAPPDATA', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432', 'ProgramData', 'CommonProgramFiles', 'CommonProgramFiles(x86)', 'CommonProgramW6432', 'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE', 'OS', 'USERNAME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ', 'TERM', 'COLORTERM', 'FORCE_COLOR', 'NO_COLOR', 'CI', 'NODE_ENV', 'NODE_PATH',
  'NODE_EXTRA_CA_CERTS', 'UV_THREADPOOL_SIZE', 'GIT_EXEC_PATH', 'GIT_TEMPLATE_DIR', 'SYSTEMDRIVE', 'SystemDrive']);
const ENV_POLICY = Object.freeze({ safe: [...SAFE_ENV_KEYS], loop: [...LOOP_ENV_KEYS], secret: [SECRET_ENV.source, SECRET_ENV.flags], cred: [CRED_URL.source, CRED_URL.flags] });
/**
 * 자식 환경 선별(바깥 이름을 참조하지 않는다 — 자식 프리로드에 문자열로 넣는다). base에서는 안전 키·허가 키만, extra에서는 루프 키와
 * 인증 URL 값이 아닌 안전 키·허가 키만 받는다. GA19: Windows는 키를 대소문자 없이 대조하고 같은 키는 하나만 남긴다(뒤 값이 이긴다).
 */
function filterChildEnv(base, extra, policy, allowKeys = [], win = process.platform === 'win32') {
  const norm = (k) => (win ? String(k).toUpperCase() : String(k));
  const [safe, allow, loop] = [policy.safe, allowKeys, policy.loop].map((xs) => new Set(xs.map(norm)));
  const secret = new RegExp(...policy.secret); const cred = new RegExp(...policy.cred);
  const out = {}; const keyOf = new Map();
  const put = (k, v) => { const n = norm(k); if (keyOf.has(n)) delete out[keyOf.get(n)]; keyOf.set(n, k); out[k] = v; };
  for (const [k, v] of Object.entries(base || {})) if (v !== undefined && (safe.has(norm(k)) || allow.has(norm(k)))) put(k, v);
  // GA5: 명시 env({ ...process.env } 포함)도 안전 키 · 수신자별 허가 키(인증 URL 값은 거절) · 루프 내부 키만 받는다 — 이름만 보고 통과시키는 폴백은 없다
  for (const [k, v] of Object.entries(extra || {})) if (v !== undefined && (loop.has(norm(k)) || ((safe.has(norm(k)) || allow.has(norm(k))) && !cred.test(String(v))))) put(k, v);
  return out;
}
function pickEnv(extra = {}, allowKeys = []) {
  return filterChildEnv(process.env, extra === process.env ? {} : extra, ENV_POLICY, allowKeys);
}

/** 자식 Node 프리로드(GF2) — 파일로 두면 워커가 고칠 수 있어 data: URL로 NODE_OPTIONS에 박는다. 환경변수가 없으면 아무것도 하지 않는다. */
const GUARD_IMPORT = `--import "data:text/javascript;base64,${Buffer.from(`const { SYNK_LOOP_PROTECT_ROOT: root, SYNK_LOOP_ALLOW_WRITE: allow, SYNK_LOOP_PROTECT_BRIDGE: bridge, SYNK_LOOP_LOWIL_HELPER: lowil, SYNK_LOOP_POSIX_HELPER: posix, SYNK_LOOP_ENV_ALLOW: envAllowRaw, NODE_OPTIONS: nodeOptions } = process.env;
const envAllow = String(envAllowRaw || '').split(',').filter(Boolean); const policy = ${JSON.stringify(ENV_POLICY)}; const filterEnv = (e) => (${filterChildEnv.toString()})({}, e, policy, envAllow);
const loopEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^SYNK_LOOP_/i.test(k)));
let readonly = []; try { readonly = JSON.parse(process.env.SYNK_LOOP_READONLY_RELS || '[]'); } catch { readonly = []; }
if (root && allow) (${wireWriteGuard.toString()})(() => ({ root, allow, readonly, protect: [bridge], lowil, posix, wrapPosix: ${posixWrapArgv.toString()}, nodeOptions, envAllow, safeEnv: process.env, filterEnv, loopEnv }), () => {}, ${splitShellWords.toString()});`).toString('base64')}"`;
/** GA3: 루프가 직접 만드는 신뢰 NODE_OPTIONS(CJS·ESM 읽기 전용 리졸버 + 쓰기 감시 GUARD_IMPORT) — 호출자가 덧붙인 바깥 플래그는 넣지 않는다. */
function trustedNodeOptions() {
  try { return require(CJS_RESOLVER).buildSafeNodeOptions({ existingNodeOptions: GUARD_IMPORT, cjsResolverPath: CJS_RESOLVER, esmResolverPath: ESM_RESOLVER }); } catch { return GUARD_IMPORT; }
}
function childEnv(extra = {}, treeRoot, allowKeys = []) {
  const env = pickEnv(extra, allowKeys);
  delete env.NODE_TEST_CONTEXT; // 상위 node --test 의 자식 프로토콜이 새지 않게
  delete env.NODE_TEST_WORKER_ID;
  if (treeRoot) {
    env.SYNK_LOOP_WORKTREE_ROOT = treeRoot;
    if (env.SYNK_LOOP_PROTECT_ROOT) env.SYNK_LOOP_ALLOW_WRITE = path.resolve(treeRoot);
    env.NODE_OPTIONS = GUARD_IMPORT;
    applyGitIsolation(env, treeRoot);
    try {
      const { buildSafeNodeOptions } = require(CJS_RESOLVER);
      env.NODE_OPTIONS = buildSafeNodeOptions({ existingNodeOptions: GUARD_IMPORT, cjsResolverPath: CJS_RESOLVER, esmResolverPath: ESM_RESOLVER });
    } catch { /* 리졸버 없이도 시험은 돈다 */ }
  }
  return env;
}

function runNodeTest(dir, files, { pattern, env, timeoutMs = 120000 } = {}) {
  const args = ['--test', '--test-reporter=tap'];
  if (pattern) args.push(`--test-name-pattern=${pattern}`);
  args.push(...files);
  const r = spawnSync(process.execPath, args, { cwd: dir, env, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 1 << 26 });
  return { status: r.status, signal: r.signal ?? null, output: `${r.stdout || ''}\n${r.stderr || ''}`, error: r.error };
}

/**
 * GC22: 작업 사본을 독립 git 저장소 경계로 만든다 — 워커가 rev-parse --show-toplevel을 불러도 원본 저장소를 얻지 못한다.
 * GF1: 받은 파일을 모두 첫 커밋으로 남겨, 기존 파일의 수정이 검수의 git diff에 그대로 보이게 한다.
 */
function sealGitBoundary(workDir) {
  const env = applyGitIsolation({ ...process.env, GIT_TERMINAL_PROMPT: '0' }, workDir);
  // 첫 커밋 직후 .git을 복사할 때 백그라운드 정리가 objects를 바꾸지 않게 한다.
  for (const args of [['init', '-q', '--template=', workDir], ['config', 'gc.auto', '0'], ['config', 'maintenance.auto', 'false'],
    ['config', 'core.autocrlf', 'false'], ['add', '-A', '-f'],
    ['-c', 'user.name=synk-loop', '-c', 'user.email=loop@synk.local', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=.git/no-hooks', 'commit', '-q', '--allow-empty', '-m', 'base']]) {
    const r = spawnSync('git', args, { cwd: workDir, env, encoding: 'utf8', windowsHide: true, timeout: 120_000 });
    if (r.status !== 0) throw new LoopExit(EXIT.WORKER, 'isolation_git_init_failed', { args: args[0], error: String(r.stderr || (r.error && r.error.message) || '').trim().slice(0, 400) });
  }
}

const DEFAULT_SHELL_TIMEOUT = 60 * 60 * 1000;
function killTree(child) {
  if (!child.pid) return;
  try {
    if (process.platform === 'win32') {
      const taskkill = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'taskkill.exe');
      const r = spawnSync(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 });
      if (r.status === 0) return;
      // taskkill이 WMI 조회 권한을 얻지 못하는 계정에서도 이 명령의 하위 트리를 닫는다.
      const tree = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command',
        `[Diagnostics.Process]::GetProcessById(${child.pid}).Kill($true)`],
      { windowsHide: true, timeout: 5000 });
      if (tree.status === 0) return;
    } else {
      process.kill(-child.pid, 'SIGKILL'); // detached로 만든 이 명령의 프로세스 그룹만 종료
      return;
    }
  } catch { /* 이미 종료했거나 그룹을 만들지 못함 */ }
  try { child.kill('SIGKILL'); } catch { /* 이미 종료 */ }
}

function runShell(command, { cwd, env, input, timeoutMs, stopFilePath } = {}) {
  const limit = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_SHELL_TIMEOUT;
  return new Promise((resolve) => {
    const stdout = new StringDecoder('utf8');
    const stderr = new StringDecoder('utf8');
    let out = ''; let err = ''; let error = null;
    let timedOut = false; let stopped = false;
    // 실행 시점에 가드가 설치된 spawn을 사용한다.
    const child = require('node:child_process').spawn(command, {
      cwd, env, shell: true, windowsHide: true, detached: process.platform !== 'win32',
    });
    child.stdin.on('error', () => {}); // 자식이 stdin을 읽지 않고 끝나면 EPIPE/EOF
    child.stdout.on('data', (d) => { out += stdout.write(d); });
    child.stderr.on('data', (d) => { err += stderr.write(d); });
    child.on('error', (e) => { error = e; });
    const stop = (byFile) => {
      if (timedOut || stopped) return;
      stopped = byFile;
      timedOut = !byFile;
      killTree(child);
      child.stdin.destroy();
      child.stdout.destroy();
      child.stderr.destroy();
    };
    const timer = setTimeout(() => stop(false), Math.min(limit, 0x7fffffff));
    const poll = stopFilePath && setInterval(() => { if (fs.existsSync(stopFilePath)) stop(true); }, 100);
    child.once('close', (status, signal) => {
      clearTimeout(timer);
      clearInterval(poll);
      if ([3221225794, -1073741502].includes(status)) err += '\n0xC0000142: Low-IL DLL init failed (no shell fallback)';
      resolve({ status, signal, error, timedOut, stopped, stdout: out + stdout.end(), stderr: err + stderr.end() });
    });
    child.stdin.end(input);
  });
}


/**
 * GA1·GA29: 내가 만든 폴더만 지운다 — 파일 시스템 루트부터 dir까지 어느 조각도 링크·정션이 아니고, dir의 파일 ID가 만든 순간과 같고,
 * 소유 표식(tokenFile)의 토큰이 내 것일 때만. 삭제는 검증한 디렉터리 핸들에 묶어서만 한다(Windows: 브리지 RemoveTree — 핸들 상대 열기 + 핸들 삭제 표시,
 * GA1·GA8·GA11: POSIX는 확인한 객체에 삭제를 묶을 수 없어(이름 기준 unlinkat·rmdir) 아무것도 지우지 않고 폴더를 남긴다). 핸들에 묶을 수 없으면 경로 문자열로 지우지 않는다.
 * @returns {'removed'|'preserved'}
 */
function safeCleanupOwnedDir(dir, expected, token, tokenFile = 'run-owner.json', { bridgeCacheRoot } = {}) {
  const abs = path.resolve(dir);
  const lst = (p) => { try { return fs.lstatSync(p, { bigint: true }); } catch { return null; } };
  const same = (a, b) => !!a && !!b && a.dev === b.dev && a.ino === b.ino;
  for (let cur = abs; ; cur = path.dirname(cur)) {
    const st = lst(cur);
    if (!st || st.isSymbolicLink() || !st.isDirectory()) return 'preserved';
    if (path.dirname(cur) === cur) break;
  }
  if (!expected || !same(lst(abs), expected) || !token) return 'preserved';
  try {
    if (process.platform === 'win32') {
      const [r] = win32Isolate([{ op: 'rmtree', path: abs, expectFileId: `${expected.dev}:${expected.ino}`, tokenFile, token }], bridgeCacheRoot);
      return r && r.status === 'removed' ? 'removed' : 'preserved';
    }
    return 'preserved'; // GA1·GA8·GA11: POSIX는 실행 폴더와 내부 항목을 그대로 보존한다
  } catch { return 'preserved'; }
}

/**
 * @param {object} o
 * @param {string} o.repoRoot
 * @param {string[]} o.allowedPaths 워커가 고칠 수 있는 경로(파일·폴더)
 * @param {string[]} [o.testPaths] 시험 경로(새 [ID] 회귀 시험 허용)
 * @param {boolean} [o.useWarmPool=true] Git 저장소는 검증한 HEAD 사본에서 격리 작업본을 준비한다.
 * @param {string[]} [o.contextPaths] 격리 사본에 함께 복사할 읽기 문맥(반입 대상 아님)
 * @param {Function} o.runWorker async ({workDir, round, findings, prompt, env}) => {ok:boolean}
 * @param {Function} o.runReview async ({workDir, round}) => {findings:object[]}
 */
async function runWorkerReviewLoop(o = {}) {
  const {
    analyzeTestWeakening, verifyRedToGreenForFindings, validFinding, isCodeFinding, isOpen,
    severityOf, countOpen, countUnknownSeverity, reviewIncompleteReason,
  } = require('./ast-weakening.cjs');
  const repoRoot = path.resolve(o.repoRoot || process.cwd());
  const ctx = { repoRoot, stopFilePath: o.stopFilePath, onCheckpoint: o.onCheckpoint };
  const runId = o.runId || newRunId();
  if (!RUN_ID_RE.test(String(runId))) return { code: EXIT.ARG, reason: 'bad_run_id', runId, log: [] }; // GE10
  const log = [];
  const runDir = path.join(repoRoot, LOOP_DIR, `run-${runId}`);
  let sessionDir = null;
  const result = (code, reason, extra = {}) => ({ code, reason, runId, runDir, sessionDir, log, ...extra });
  let runLock = null;
  let preparedWal = null;
  try {
    checkStop('entry', ctx);

    const allowed = (o.allowedPaths || []).map(diskRel).map((s) => s.replace(/\/+$/, ''));
    const testPaths = (o.testPaths || []).map(diskRel).map((s) => s.replace(/\/+$/, ''));
    const contextPaths = (o.contextPaths || []).map(diskRel).map((s) => s.replace(/\/+$/, ''));
    if (!allowed.length) throw new LoopExit(EXIT.ARG, 'missing_allowed_paths');
    if (typeof o.runWorker !== 'function' || typeof o.runReview !== 'function') throw new LoopExit(EXIT.ARG, 'missing_worker_or_review');
    for (const p of [...allowed, ...testPaths, ...contextPaths]) if (!isSafeRel(p)) throw new LoopExit(EXIT.ARG, 'unsafe_path', { path: p });
    const sanct = [...allowed, ...testPaths].find(isSanctuaryPath);
    if (sanct) throw new LoopExit(EXIT.ARG, 'sanctuary_path', { path: sanct, rule: sanctuaryMatch(sanct) });

    const maxRounds = Number.isInteger(o.maxRounds) && o.maxRounds > 0 ? o.maxRounds : 3;
    const p1Threshold = Number.isInteger(o.p1Threshold) && o.p1Threshold > 0 ? o.p1Threshold : 1;
    const maxPatchLines = Number.isInteger(o.maxPatchLines) && o.maxPatchLines > 0 ? o.maxPatchLines : 600;
    const maxChangedFiles = Number.isInteger(o.maxChangedFiles) && o.maxChangedFiles > 0 ? o.maxChangedFiles : 25;

    // GA3·GA20·GA22·GA26·GA32: Win32 브리지(저무결성 도우미 포함)는 워커·검수·시험 자식이 하나도 돌기 전에 준비한다
    const bridgeRoot = o.bridgeCacheRoot || DEFAULT_BRIDGE_ROOT;
    const lowil = o.lowIntegrity === false ? null : lowIntegrityHelper(bridgeRoot);
    const posix = o.lowIntegrity === false ? null : posixReadonlyHelper();
    // GA60: 같은 runId의 WAL이 남아 있으면 사본을 건드리지 않고 멈춘다(먼저 --복구)
    if (fs.existsSync(walDirFor(repoRoot, runId))) throw new LoopExit(EXIT.CONFLICT, 'wal_exists', { walDir: walDirFor(repoRoot, runId) });
    // GA60: 살아 있는 같은 runId 실행의 작업본은 밀지 않는다
    // GF11: 폴더를 원자적으로 만들고(또는 남은 폴더를 찾고) 잠금을 잡은 하나만 남은 내용을 치운다
    // GB1: 링크·정션이거나 정본 자리 밖인 run 폴더는 지우지 않고 멈춘다
    const runRel = path.relative(repoRoot, runDir).replace(/\\/g, '/');
    const assertRunDir = () => {
      try {
        assertNoLinkedAncestors(repoRoot, `${runRel}/x`);
        const real = fs.realpathSync.native(runDir);
        if (fs.lstatSync(runDir).isSymbolicLink() || !samePath(real, path.join(fs.realpathSync.native(repoRoot), runRel))) throw new Error('moved');
      } catch (e) { if (e.code === 'ENOENT') return; throw new LoopExit(EXIT.SCOPE, 'run_dir_is_symlink', { runDir }); }
    };
    assertRunDir();
    fs.mkdirSync(path.dirname(runDir), { recursive: true });
    const OWNER = '.synk-run-owner.json'; const ownerMark = { schema: 'synk-loop-rundir/v1', repoRoot, runId: String(runId) }; let createdFresh = true;
    try { fs.mkdirSync(runDir, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; createdFresh = false; }
    assertRunDir();
    const runStat = fs.lstatSync(runDir, { bigint: true }); const runToken = crypto.randomBytes(16).toString('hex');
    const realRunDir = path.join(fs.realpathSync.native(repoRoot), runRel);
    if (!createdFresh) {
      let owner = null;
      try { if (fs.lstatSync(path.join(runDir, OWNER)).isFile()) owner = JSON.parse(fs.readFileSync(path.join(runDir, OWNER), 'utf8')); } catch { }
      if (!owner || owner.schema !== ownerMark.schema || !samePath(String(owner.repoRoot || ''), repoRoot) || owner.runId !== ownerMark.runId) throw new LoopExit(EXIT.CONFLICT, 'foreign_run_dir_exists', { runDir });
    }
    runLock = acquireWalLock(runDir, 'run.lock');
    if (!runLock) throw new LoopExit(EXIT.CONFLICT, 'run_in_progress', { runDir });
    if (createdFresh) writeJsonSync(path.join(runDir, OWNER), { ...ownerMark, ownerToken: runToken });
    const cleanupRunDir = () => (createdFresh ? safeCleanupOwnedDir(realRunDir, runStat, runToken, OWNER, { bridgeCacheRoot: bridgeRoot }) : 'preserved');
    const runDacl = protectRunDir(runDir); // GA58
    if (runDacl.status !== 'skipped') log.push({ step: 'run_dir_dacl', status: runDacl.status, sid: runDacl.sid, error: runDacl.error });
    if (runDacl.status !== 'ok' && runDacl.status !== 'skipped') {
      // GA58: 사본 폴더를 현재 사용자 단독으로 잠그지 못하면 넓은 권한으로 원본을 복사하지 않는다(Fail-Closed)
      cleanupRunDir();
      throw new LoopExit(EXIT.SCOPE, 'run_dir_dacl_failed', runDacl);
    }
    // GA1·GA29: run 폴더에 남은 항목은 지우지 않는다. 이번 실행은 그 아래 새 고유 폴더에서만 일하고, 만든 순간의 파일 ID와 소유 토큰을 메모리에 고정한다
    sessionDir = fs.mkdtempSync(path.join(realRunDir, 'exec-'));
    const sessionStat = fs.lstatSync(sessionDir, { bigint: true }); const sessionToken = crypto.randomBytes(16).toString('hex');
    if (sessionStat.isSymbolicLink() || !sessionStat.isDirectory()) throw new LoopExit(EXIT.SCOPE, 'run_dir_is_symlink', { runDir: sessionDir });
    fs.writeFileSync(path.join(sessionDir, 'run-owner.json'), JSON.stringify({ runId, ownerToken: sessionToken }), { flag: 'wx', mode: 0o600 });
    const cleanupRun = () => {
      try {
        const state = safeCleanupOwnedDir(sessionDir, sessionStat, sessionToken, 'run-owner.json', { bridgeCacheRoot: bridgeRoot });
        if (state === 'removed') {
          if (createdFresh && cleanupRunDir() !== 'removed') log.push({ step: 'cleanup_warn', path: runDir });
        } else if (process.platform === 'win32') log.push({ step: 'cleanup_warn', path: sessionDir });
      } catch (e) { log.push({ step: 'cleanup_warn', error: e.message }); }
    };
    // 격리 사본 + 기준 스냅샷 + 시작 해시(같은 바이트에서 — GC20)
    const workDir = path.join(sessionDir, 'work');
    const baseDir = path.join(sessionDir, 'base');
    const frozenDir = path.join(sessionDir, 'frozen');
    fs.mkdirSync(workDir, { recursive: true, mode: 0o700 }); // GE7
    fs.mkdirSync(baseDir, { recursive: true, mode: 0o700 });
    const targetScopes = [...new Set([...allowed, ...testPaths])];
    // GA53: 허용·시험 범위 원본 지문(rel → sha256) — 복사 직전에 찍는다
    const initialTargetHashes = targetStateMap(repoRoot, targetScopes);
    const baseModes = new Map();
    const baseIds = new Map();
    const scopes = [...new Set([...targetScopes, ...contextPaths])];
    // 원본의 파일 ID와 해시는 반드시 같은 핸들에서 잡는다. 공유 .git은 워커에게 노출하지 않는다.
    const gitRepo = fs.existsSync(path.join(repoRoot, '.git'));
    const baseStart = copyWithBaseHashes(repoRoot, gitRepo ? [baseDir] : [workDir, baseDir], scopes, baseModes, baseIds);
    if (gitRepo) {
      let useBase = true;
      if (o.useWarmPool !== false && process.env.SYNK_WARM_POOL !== 'off') {
        try {
          const { acquireWarmWorktree, releaseWarmWorktree } = await import('../lib/따뜻한사본풀.mjs');
          const lease = acquireWarmWorktree({ repoRoot, poolDir: o.poolDir, holderId: runId, targetCommit: 'HEAD',
            fetchRemote: null, reconnectNodeModules: false, lightSparse: false });
          let local;
          try {
            const modes = new Map();
            const copied = copyWithBaseHashes(lease.slotDir, [workDir], scopes, modes);
            local = diffStateMaps(baseStart, copied).length > 0 || diffStateMaps(baseModes, modes).length > 0;
          } finally {
            const result = releaseWarmWorktree(lease, { reset: false });
            if (!result.released || result.error) throw new Error(result.error || 'WARM_SLOT_LEASE_LOST');
          }
          useBase = local;
          log.push({ step: 'worktree', fallback: lease.fallback, reused: lease.reused, local, elapsedMs: lease.elapsedMs });
        } catch (e) {
          log.push({ step: 'worktree', fallback: true, reason: e.code || e.message });
        }
      }
      // snapshot은 대상을 비운 뒤 복사한다. HEAD에만 있는 삭제 파일과 복사 중단 잔여물도 제거한다.
      if (useBase) snapshot(baseDir, workDir, mode => mode & 0o777);
    }
    sealGitBoundary(workDir); // GC22
    const gitBase = path.join(sessionDir, 'git-base'); // 워커가 커밋해도 검수의 git diff가 시작 내용과 대조되게 검수 전에 되돌린다(GF1)
    fs.rmSync(gitBase, { recursive: true, force: true });
    fs.mkdirSync(path.join(workDir, '.git', 'objects'), { recursive: true });
    fs.cpSync(path.join(workDir, '.git'), gitBase, { recursive: true });
    const initialSanctuary = sanctuaryStateMap(repoRoot);
    const initialDirty = repoDirtyMap(repoRoot);
    // GA53·GB2: 단계 중 원본 변경(외부 셸 포함)은 13. 성역은 git 없이도 해시로 본다
    const checkRepoUntouched = (stage, round) => {
      const files = diffStateMaps(initialTargetHashes, targetStateMap(repoRoot, targetScopes));
      if (files.length) throw new LoopExit(EXIT.SCOPE, 'original_repo_modified', { stage, round, files: files.slice(0, 50) });
      const sanct = diffStateMaps(initialSanctuary, sanctuaryStateMap(repoRoot));
      if (sanct.length) throw new LoopExit(EXIT.SCOPE, 'sanctuary_modified_outside_guard', { stage, round, files: sanct.slice(0, 50) });
      const dirty = initialDirty && repoDirtyMap(repoRoot);
      const outside = dirty ? diffStateMaps(initialDirty, dirty) : [];
      if (outside.length) log.push({ step: 'outside_changes_notice', stage, round, files: outside.slice(0, 50) });
    };
    const allowKeys = Array.isArray(o.allowedEnvKeys) ? o.allowedEnvKeys.filter((k) => typeof k === 'string') : [];
    const guardCtx = { repoRoot, workDir, bridgeRoot, lowil, posix, allowKeys };
    labelLowIntegrity(workDir);
    // GA66: 검수자가 줄 수 있는 시험 범위 — 지정된 시험 경로, 없으면 시작 시점의 기존 시험 파일
    // GF16: --대상 아래에 (새로) 생긴 실행 시험 파일도 시험 범위이고 매 회차 돌린다
    const allowedTests = (dir) => listFiles(dir).filter((rel) => RUNNABLE_TEST.test(rel) && allowed.some((a) => within(rel, a)));
    const inScope = (rel) => targetScopes.some((a) => within(rel, a));
    const testScopes = (dir) => [...(testPaths.length ? testPaths : listFiles(baseDir).filter((rel) => isTestFile(rel) && inScope(rel))), ...allowedTests(dir)];
    // GE14: 시험 약화 기준선 — 시작 시험 + 앞 회차에서 추가되어 통과한 시험
    const testBaseDir = path.join(sessionDir, 'testbase');
    snapshot(baseDir, testBaseDir);

    const readonlyNm = path.resolve(o.readonlyNm || path.join(repoRoot, LOOP_DIR, '_nm_readonly'));
    const { buildSafeNodeOptions } = require(CJS_RESOLVER);
    const envFor = (dir) => applyGitIsolation({ ...pickEnv({
        SYNK_LOOP_WORKTREE_ROOT: dir, SYNK_LOOP_READONLY_NM: readonlyNm, SYNK_LOOP_RUN_ID: runId, SYNK_LOOP_PROTECT_ROOT: repoRoot, SYNK_LOOP_ALLOW_WRITE: dir,
        SYNK_LOOP_PROTECT_BRIDGE: bridgeRoot, ...(lowil ? { SYNK_LOOP_LOWIL_HELPER: lowil } : {}), ...(posix ? { SYNK_LOOP_POSIX_HELPER: posix } : {}), SYNK_LOOP_ENV_ALLOW: allowKeys.join(','),
      }, allowKeys), NODE_OPTIONS: buildSafeNodeOptions({ existingNodeOptions: `${process.env.NODE_OPTIONS || ''} ${GUARD_IMPORT}`.trim(), cjsResolverPath: CJS_RESOLVER, esmResolverPath: ESM_RESOLVER }) }, dir);
    const workerEnv = envFor(workDir);
    const loopKeysOf = (env) => Object.fromEntries(Object.entries(env).filter(([k]) => /^SYNK_LOOP_/i.test(k)));
    const fullSuiteOf = (dir) => [...new Set([...listFiles(dir).filter((rel) => testPaths.some((t) => within(rel, t)) && isRunnableTest(rel, testPaths)), ...allowedTests(dir)])];
    const inTargets = (rel) => [...allowed, ...testPaths, ...contextPaths].some((p) => within(rel, p));
    let frozenHashes = null; let frozenChanges = null; const hashTree = () => new Map(listFiles(frozenDir).map((rel) => [rel, sha256File(path.join(frozenDir, rel))]));
    const verifyFrozen = (stage, round) => { const bad = diffStateMaps(frozenHashes, hashTree()); if (bad.length) throw new LoopExit(EXIT.SCOPE, 'targets_modified_after_freeze', { round, stage, files: bad }); };

    let prompt = String(o.prompt || '');
    if (prompt && o.injectMemory !== false) {
      const { injectWorkerMemory } = require('../lib/워커기억주입.js');
      const inj = await injectWorkerMemory({ prompt, command: o.memoryCommand || '', files: allowed, cardsRoot: o.cardsRoot });
      prompt = inj.prompt;
      log.push({ step: 'memory', injected: inj.injected, elapsedMs: inj.elapsedMs, timedOut: !!inj.timedOut });
    }

    let openFindings = [];
    let converged = false;
    let lastCounts = null;
    for (let round = 1; round <= maxRounds; round++) {
      checkStop(round === 1 ? 'before_worker' : 'before_refix', ctx);
      const preFixSnap = path.join(sessionDir, `pre-${round}`);
      snapshot(workDir, preFixSnap);

      let wr;
      // GA6·GA53: 인프로세스 워커가 원본(runDir 밖)에 쓰려 하면 쓰기 전에 막고 범위 이탈(13)로 멈춘다
      try { wr = await runGuarded({ ...guardCtx, loopEnv: loopKeysOf(workerEnv) }, 'worker', round, () => o.runWorker({ workDir, round, findings: openFindings, prompt, env: workerEnv })); }
      catch (e) { if (e instanceof LoopExit) throw e; throw new LoopExit(EXIT.WORKER, 'worker_threw', { round, error: e.message }); }
      if (!wr || wr.ok !== true) throw new LoopExit(EXIT.WORKER, 'worker_failed', { round, detail: wr && wr.detail });
      checkRepoUntouched('worker', round);

      // 반입 후보 경계 검사
      const changed = diffTrees(baseDir, workDir, maxPatchLines);
      enforceScope(changed, targetScopes);
      const testRels = listFiles(testBaseDir).filter((rel) => isTestFile(rel) || testPaths.some((t) => within(rel, t)));
      const weakened = analyzeTestWeakening(testBaseDir, workDir, testRels);
      if (weakened.length) throw new LoopExit(EXIT.WEAKENED, 'tests_weakened', { problems: weakened });
      enforcePatchLimits(changed, maxChangedFiles, maxPatchLines);

      // GA16: 쓰기 비트만 빼고 실행 비트는 지켜 동결한다
      // GA6: 동결 지문과 반입 계획(CREATE·MODIFY·DELETE)은 동결 복사 때 한 번 읽은 바이트와 시작 지문(baseStart)에서만 만든다
      const frozenMap = freezeSnapshot(workDir, frozenDir, (m) => (m & 0o777) & ~0o222);
      frozenHashes = new Map([...frozenMap].map(([rel, v]) => [rel, v.hash]));
      frozenChanges = planFrozenChanges(baseStart, frozenMap, baseModes);
      // GA6·GA36: 시험·검수 호출마다 동결본에서 새 독립 사본을 만들고, 호출 전후 대상 파일 지문과 대상 폴더(생성 뒤 삭제까지 남는 mtime)를 대조한다
      // r6 GA1·GA4: 폴더 시각은 대상 경로 자체가 폴더일 때만(그 폴더와 하위 폴더) 찍는다 — 개별 대상 파일의 상위 폴더는 찍지 않는다.
      // 개별 대상 파일은 sig(ino·ctime·mtime·크기·해시) · 읽기 전용 · SYNK_LOOP_READONLY_RELS로, 삭제 예정 경로는 별도 감시 프로세스로 잡는다
      const dirStamps = (dir, withCtime) => {
        const out = new Map();
        const stamp = (rel) => { let st; try { st = fs.lstatSync(path.join(dir, rel), { bigint: true }); } catch { return null; } if (!st.isDirectory()) return null; out.set(`dir:${rel}`, `${st.ino}:${st.mtimeNs}${withCtime ? `:${st.ctimeNs}` : ''}`); return st; };
        const walk = (rel) => {
          if (!stamp(rel)) return;
          for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) if (e.isDirectory() && e.name !== 'node_modules' && e.name !== '.git') walk(`${rel}/${e.name}`);
        };
        for (const sc of new Set([...allowed, ...testPaths, ...contextPaths])) walk(sc); // 파일이면 stamp가 null이라 아무것도 찍지 않는다
        return out;
      };
      /** r7 GA5: 대상의 있는 상위 폴더(루트 제외)와 폴더 대상 자체의 dev:ino. rels를 주면 그 폴더들만 다시 잰다(없으면 값 없음). */
      const targetDirIds = (dir, rels) => {
        const want = rels || [...new Set([...allowed, ...testPaths, ...contextPaths].flatMap((sc) => { const out = []; for (let p = sc; p && p !== '.'; p = path.posix.dirname(p)) out.push(p); return out; }))];
        const out = new Map();
        for (const rel of want) { try { const st = fs.lstatSync(path.join(dir, rel), { bigint: true }); if (st.isDirectory()) out.set(rel, `${st.dev}:${st.ino}`); } catch { /* 없음 */ } }
        return out;
      };
      let execSeq = 0;
      // GA4: 시험(red·green·tests)도 사본 전체에 대상 밖 산출물을 쓸 수 있고, 검증 대상 범위와 삭제 예정 경로만 쓰기 감시 · 읽기 전용 · 출몰 감시로 지킨다
      const TEST_STAGES = new Set(['red', 'green', 'tests', 'red_to_green']);
      const delRels = () => frozenChanges.filter((c) => c.op === 'DELETE').map((c) => c.rel);
      const guardTargets = (env, d) => ({ ...env, SYNK_LOOP_ALLOW_WRITE: d, SYNK_LOOP_READONLY_RELS: JSON.stringify([...new Set([...allowed, ...testPaths, ...contextPaths, ...delRels()])]) });
      const openExec = (stage, from = frozenDir, ref = frozenHashes) => {
        const execDir = path.join(sessionDir, `exec-${round}-${stage}-${execSeq += 1}`);
        snapshot(from, execDir);
        if (stage === 'review') { fs.rmSync(path.join(execDir, '.git'), { recursive: true, force: true }); fs.cpSync(gitBase, path.join(execDir, '.git'), { recursive: true }); }
        const testStage = TEST_STAGES.has(stage);
        if (testStage) fs.mkdirSync(path.join(execDir, '.synk-tmp'), { recursive: true });
        labelLowIntegrity(execDir); // 이미 있는 하위 폴더 · 파일(검증 대상 포함)은 보통 무결성으로 남는다
        // GA4: 사본 루트 라벨은 하위로 번지므로, 있는 검증 대상만 보통 무결성으로 되돌린다(폴더 대상은 하위까지, 파일 대상은 그 파일만).
        // r6 GA1·GA2: 개별 파일 대상 · 삭제 예정 경로의 상위 폴더는 잠그지 않는다 — 정상 시험이 그 옆에 일회성 산출물을 쓸 수 있고, 삭제 예정 경로 출몰은 감시 프로세스가 잡는다
        if (testStage && process.platform === 'win32') for (const rel of new Set([...allowed, ...testPaths, ...contextPaths])) {
          let st; try { st = fs.lstatSync(path.join(execDir, rel)); } catch { continue; }
          labelLowIntegrity(path.join(execDir, rel), st.isDirectory() ? '(OI)(CI)M' : 'M');
        }
        if (testStage) for (const rel of listFiles(execDir).filter(inTargets)) { const p = path.join(execDir, rel); fs.chmodSync(p, fs.lstatSync(p).mode & 0o7777 & ~0o222); }
        // GA4·r7 GA6: 삭제 예정 경로(와 그 하위)가 시험 중 한 번이라도 생기면 잡는다 — 없는 상위 폴더 생성만으로는 잡지 않는다(감시 프로세스가 새 폴더에 감시를 붙여 안을 본다)
        const missing = new Set(testStage ? delRels().filter((r) => !fs.existsSync(path.join(execDir, r))) : []);
        // r7 GA5: 개별 대상 파일의 있는 상위 폴더와 폴더 대상 자체는 dev:ino를 고정한다(시각은 보지 않아 형제 산출물은 허용) — 시험 전후 대조 + 감시 프로세스의 이름 바뀜 · 삭제 사건
        const guard = testStage ? targetDirIds(execDir) : new Map();
        // r6 GA2: 동기 시험(spawnSync) 중에는 이 프로세스의 감시 콜백이 돌 수 없으므로 별도 Node 감시 프로세스가 지켜보고 사본 밖 파일에 적는다
        // r2 GA6: o.watchLog(시험용)이면 감시를 붙인 경로를 사본 밖 형제 파일 <execDir>.loop-watch-watched에 적는다 — 시험이 고정 대기 대신 부착을 확인한다
        const watch = missing.size || guard.size ? startMissingWatcher(execDir, [...missing], Object.fromEntries(guard), o.watchLog === true ? { watchedFile: `${execDir}.loop-watch-watched` } : {}) : null;
        const sig = (rel) => { const p = path.join(execDir, rel); const s = fs.lstatSync(p, { bigint: true }); return `${s.dev}:${s.ino}:${s.ctimeNs}:${s.mtimeNs}:${s.size}:${sha256File(p)}`; };
        const before = new Map(listFiles(execDir).filter(inTargets).map((rel) => [rel, sig(rel)]));
        const dirsBefore = dirStamps(execDir, testStage);
        const close = () => {
          const appeared = watch ? watch.finish() : null;
          const touched = [...before].filter(([rel, s]) => { try { return sig(rel) !== s; } catch { return true; } }).map(([rel]) => rel);
          const guardAfter = targetDirIds(execDir, [...guard.keys()]);
          const dirs = [...diffStateMaps(dirsBefore, dirStamps(execDir, testStage)).map((k) => k.replace(/^dir:/, '')), ...[...guard].filter(([rel, id]) => guardAfter.get(rel) !== id).map(([rel]) => rel)];
          const byproducts = diffTrees(from, execDir);
          const drift = [...before.keys()].filter((rel) => { try { return sha256File(path.join(execDir, rel)) !== ref.get(rel); } catch { return true; } });
          const files = [...touched, ...drift, ...byproducts.filter((c) => c.op !== 'CREATE' || inTargets(c.rel)).map((c) => c.rel), ...(appeared ? [appeared] : [])];
          // 폴더 변화는 그 아래 남은 파일로 설명되지 않을 때(생성 뒤 삭제 등)만 따로 적는다
          const tampered = [...new Set([...files, ...dirs.filter((d) => !files.some((x) => x.startsWith(`${d}/`)))])].sort().map((x) => x || '.');
          // GA7: Red 사본에서 대상이 바뀌면 그 Red 결과는 쓰지 않는다
          if (tampered.length) throw new LoopExit(EXIT.SCOPE, stage === 'red' ? 'test_mutated_targets' : 'targets_modified_after_freeze', { round, stage, files: tampered });
          if (byproducts.length) log.push({ step: 'byproducts_discarded', round, stage, files: byproducts.map((c) => `${c.op} ${c.rel}`).slice(0, 50) });
          verifyFrozen(stage, round);
          fs.rmSync(execDir, { recursive: true, force: true });
        };
        return { execDir, close, abort: () => { if (watch) watch.stop(); } };
      };
      const inExec = async (stage, fn) => { const x = openExec(stage); let out; try { out = await fn(x.execDir); } catch (e) { x.abort(); throw e; } x.close(); return out; };
      const inExecSync = (stage, fn, from, ref) => { const x = openExec(stage, from, ref); let out; try { out = fn(x.execDir); } catch (e) { x.abort(); throw e; } x.close(); return out; };
      const rebaseEnv = (env, from, to) => Object.fromEntries(Object.entries(env || {}).map(([k, v]) => [k, typeof v === 'string' ? v.split(from).join(to) : v]));

      // 직전 회차의 열린 코드 P0/P1 지적 → [ID]별 Red-to-Green
      const codeFindings = openFindings.filter((f) => isCodeFinding(f) && ['P0', 'P1'].includes(severityOf(f)));
      if (round > 1 && codeFindings.length) {
        const roundChangedTests = diffTrees(preFixSnap, frozenDir).filter((c) => c.op !== 'DELETE' && (isTestFile(c.rel) || testPaths.some((t) => within(c.rel, t)))).map((c) => c.rel);
        const preFixDir = path.join(sessionDir, `r2g-${round}`, 'pre');
        snapshot(preFixSnap, preFixDir);
        copyInto(frozenDir, preFixDir, roundChangedTests); // 새 회귀 시험을 수정 전 코드 위에 얹는다(GA6: 동결본의 바로 그 바이트)
        const preHashes = new Map(listFiles(preFixDir).map((rel) => [rel, sha256File(path.join(preFixDir, rel))]));
        const v = await inExec('red_to_green', (execDir) => verifyRedToGreenForFindings({
          findings: codeFindings, preFixDir, postFixDir: execDir, testFiles: roundChangedTests.filter((rel) => isRunnableTest(rel, testPaths)),
          fullSuiteFiles: fullSuiteOf(execDir), env: envFor(execDir), timeoutMs: o.testTimeoutMs, // GC36·C8
          allowedTestScopes: testScopes(execDir),
          // GA6·GA36·GA7: Red는 수정 전 기준본, Green·전체 시험은 동결본에서 호출마다 새 사본을 만들어 돈다(A3: 저무결성 자식은 사본의 .synk-tmp에 쓴다)
          __runTest: (dir, files, opts) => {
            const [stage, from, ref] = dir === execDir ? ['green', frozenDir, frozenHashes] : dir === preFixDir ? ['red', preFixDir, preHashes] : [null];
            if (!stage) throw new LoopExit(EXIT.SCOPE, 'unexpected_test_dir', { round, dir });
            return inExecSync(stage, (d) => runNodeTest(d, files, { ...opts, env: guardTargets(rebaseEnv(opts.env, dir, d), d) }), from, ref);
          },
        }));
        checkRepoUntouched('red_to_green', round);
        log.push({ step: 'red_to_green', round, results: v.results.map(({ output, ...r }) => r) });
        if (!v.ok) throw new LoopExit(EXIT.R2G, 'red_to_green_failed', { round, results: v.results });
      }

      // GE13·E1: 지정된 시험 경로 전체(+ 앞 회차에서 추가되어 통과한 시험)는 지적 유무와 관계없이 매 회차 돌린다
      const suiteFiles = [...new Set([...fullSuiteOf(frozenDir), ...listFiles(testBaseDir).filter((rel) => inScope(rel) && isRunnableTest(rel, testPaths) && fs.existsSync(path.join(frozenDir, rel)))])];
      if (suiteFiles.length) {
        const full = await inExec('tests', (execDir) => runNodeTest(execDir, suiteFiles, { env: guardTargets(childEnv(envFor(execDir), execDir, allowKeys), execDir), timeoutMs: o.testTimeoutMs }));
        log.push({ step: 'full_suite', round, files: suiteFiles.length, status: full.status });
        if (full.error != null || full.status !== 0 || full.signal != null) throw new LoopExit(EXIT.R2G, 'full_suite_failed', { round, error: full.error ? String(full.error.code || full.error.message) : undefined, output: full.output.slice(-2000) }); // GA65
      }
      checkRepoUntouched('tests', round);
      for (const c of frozenChanges) {
        // GA62: 새로 만든 시험뿐 아니라 고친 시험(추가한 케이스·단언)도 기준선으로 올려, 다음 회차에 도로 지우면 약화로 잡는다
        if ((c.op === 'CREATE' || c.op === 'MODIFY') && (isTestFile(c.rel) || testPaths.some((t) => within(c.rel, t)))) copyInto(frozenDir, testBaseDir, [c.rel]);
      }

      checkStop('before_review', ctx);
      let rv;
      try { rv = await inExec('review', (execDir) => runGuarded({ ...guardCtx, workDir: execDir, loopEnv: loopKeysOf(envFor(execDir)) }, 'review', round, () => o.runReview({ workDir: execDir, round, env: envFor(execDir) }))); }
      catch (e) { if (e instanceof LoopExit) throw e; throw new LoopExit(EXIT.WORKER, 'review_threw', { round, error: e.message }); }
      const findings = Array.isArray(rv && rv.findings) ? rv.findings : null;
      if (!findings) throw new LoopExit(EXIT.WORKER, 'review_failed', { round });
      const badFinding = findings.findIndex((f) => !validFinding(f));
      if (badFinding >= 0) throw new LoopExit(EXIT.WORKER, 'review_bad_finding', { round, index: badFinding }); // GE16·GA64
      // Start only the executable. No change data leaves this process until
      // all remaining review, repository and frozen-copy checks have passed.
      if (process.platform === 'win32' && frozenChanges?.length === 1 && !o.__testCrashAfter
          && !findings.some(isOpen)) preparedWal = prepareSingleCommit();
      checkRepoUntouched('review', round);
      const incomplete = reviewIncompleteReason(rv);
      if (incomplete) throw new LoopExit(EXIT.WORKER, 'review_incomplete', { round, why: incomplete, coverage: rv.coverage ?? rv.범위 ?? null });

      openFindings = findings.filter(isOpen);
      lastCounts = { P0: countOpen(openFindings, 'P0'), P1: countOpen(openFindings, 'P1') };
      const unknownSeverity = countUnknownSeverity(openFindings);
      log.push({ step: 'review', round, ...lastCounts, unknownSeverity });
      if (lastCounts.P0 === 0 && lastCounts.P1 < p1Threshold && unknownSeverity === 0) { converged = true; break; }
      if (preparedWal) {
        await preparedWal.close();
        preparedWal = null;
      }
      if (unknownSeverity) lastCounts = { ...lastCounts, unknownSeverity };
    }
    if (!converged) throw new LoopExit(EXIT.UNCONVERGED, 'not_converged', { counts: lastCounts, maxRounds, p1Threshold });

    checkStop('before_wal', ctx);
    verifyFrozen('wal');
    // 반입은 확정본(frozen)에서만 한다 — 경계 검사를 통과한 바로 그 내용
    const changed = frozenChanges || [];
    const outOfScopeFinal = changed.filter((c) => isSanctuaryPath(c.rel) || (!allowed.some((a) => within(c.rel, a)) && !testPaths.some((t) => within(c.rel, t))));
    if (outOfScopeFinal.length) throw new LoopExit(EXIT.SCOPE, 'out_of_scope', { files: outOfScopeFinal.map((c) => c.rel) });
    const entries = changed.map((c) => ({
      rel: c.rel,
      op: c.op,
      baseStartHash: c.op === 'CREATE' ? null : baseStart.get(c.rel),
      baseStartFileId: baseIds.get(c.rel),
      sourcePath: c.op === 'DELETE' ? undefined : path.join(frozenDir, c.rel),
      sourceHash: c.sourceHash,
      mode: c.mode,
    }));
    const noHash = entries.filter((e) => e.op !== 'DELETE' && !/^[0-9a-f]{64}$/.test(String(e.sourceHash || '')));
    if (noHash.length) throw new LoopExit(EXIT.SCOPE, 'targets_modified_after_freeze', { stage: 'wal', files: noHash.map((e) => e.rel) });
    const noBase = entries.filter((e) => e.op !== 'CREATE' && !e.baseStartHash);
    if (noBase.length) throw new LoopExit(EXIT.CONFLICT, 'missing_base_hash', { files: noBase.map((e) => e.rel) });
    if (!entries.length) {
      if (!o.keepRunDir) cleanupRun(); // GE7·GA1
      return result(EXIT.PASS, 'no_changes');
    }
    const input = { repoRoot, runId, entries, __testCrashAfter: o.__testCrashAfter };
    const commit = preparedWal ? await preparedWal.commit(input) : commitWithWal(input);
    log.push({ step: 'wal', code: commit.code, reason: commit.reason, retainedBackupDir: commit.retainedBackupDir });
    if (commit.code !== EXIT.PASS) return result(commit.code, commit.reason || 'wal_conflict', { recovery: commit.recovery });
    if (!o.keepRunDir) cleanupRun();
    return result(EXIT.PASS, 'imported', { imported: commit.imported });
  } catch (err) {
    if (err instanceof LoopExit) return result(err.exitCode, err.reason, { detail: err.detail });
    if (err instanceof SimulatedCrash) throw err;
    return result(EXIT.WORKER, `internal_error: ${err.message}`);
  } finally {
    // GA60: 내 실행 잠금만 놓는다(폴더째 지워졌으면 할 일 없음)
    try {
      if (preparedWal) await preparedWal.close();
    } finally {
      releaseWalLock(runLock);
    }
  }
}

module.exports = {
  childEnv, runNodeTest, runShell, runWorkerReviewLoop, safeCleanupOwnedDir,
};
