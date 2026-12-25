#!/usr/bin/env node
'use strict';
/**
 * 티스토리 카카오 간편로그인 세션 유지 — Aside 기본 프로필(u0)에서 하루 네 번(00:15 · 06:15 · 12:15 · 18:15) 관리 화면을 연다.
 *
 *   node tools/티스토리세션유지.js [--드라이런] [--블로그 <호스트>] [--계정 <aside계정>] [--자동기동안함] [--무알림] [--json]
 *
 * - 이미 로그인돼 있으면 관리 화면을 한 번 열어 세션을 살려 두기만 한다(already).
 * - 티스토리만 풀렸으면 tools/계정통계예약/post-lifetime.cjs의 tistoryDailyPage와 같은 안전 기준으로 카카오 간편로그인을 한 번 누른다(relogged).
 *   비밀번호 칸 · 인증번호 · 보안문자(CAPTCHA) · 「삭제하시겠습니까」 확인 창이 보이면 아무것도 누르지 않고 멈춘다(need_password).
 *   비밀번호 입력 · 2단계 인증 · CAPTCHA 우회는 하지 않는다. 누르는 곳은 카카오 단추와 이메일이 든 계정 줄 둘뿐이다.
 *   브라우저 확인 창(dialog)이 한 번이라도 뜨면 「취소」로 닫고 그 뒤로는 아무것도 누르지 않는다(need_password · dialog_dismissed).
 * - need_password면 무음 텔레그램 1통(lastPasswordAlertAt, 24시간 쿨다운). Aside 꺼짐 · 오류는 연속 3회부터(lastErrorAlertAt, 따로 24시간).
 *   발송 결과가 정확히 { ok: true }일 때만 쿨다운 시각을 쓴다. 성공 회차는 연속 실패만 0으로 하고 쿨다운 시각은 남긴다.
 * - 누르기는 클릭 직전 같은 evaluate에서 다시 검사하고 1회성 캡처 가드를 단 뒤에만 한다(stopped_click_guarded).
 * - state.json이 깨졌으면 덮어쓰지 않고 STATE_CORRUPT로 멈춘다. 시간 초과면 프로세스 트리를 끄고 3초 안에 파이프가 안 닫히면 끊는다.
 * - 차례: 정적 설정(인자 · 환경 · 설정 파일, 호스트 검사) → [--드라이런이면 여기서 순수 JSON — 상태 · 알림 · 잠금 · Aside 손대지 않음] →
 *   자체 OS 잠금 → 네이버 클립 잠금(PID 생존 확인) → Aside 준비(꺼져 있으면 띄움) → 아직 계정이 없을 때만 `aside host profiles`.
 * - 상태는 블로그 호스트마다 byHost에 따로 두고, 최상위 요약은 기본 블로그(설정의 blogHost 또는 yuhobuilds) 것이다.
 *   네이버 클립 · 자체 잠금으로 양보한 회차는 status를 덮지 않고 lastSkippedAt · lastSkipReason만 적는다.
 * - 공개 저장소다. Aside 계정(u0:<프로필 id>)은 --계정 · SYNK_TISTORY_ASIDE_ACCOUNT · ~/SYNK_보안/tistory_keepalive.json ·
 *   ~/SYNK_보안/naver_clip_accounts.json · `aside host profiles`(u0만) 차례로 런타임에 찾고, 상태 · 로그에는 u0:****로 가린다.
 * - 데몬이 답해도 프로필 연결은 자주 끊긴다. 붙을 때까지 기다린 뒤 돌리고, 누르기 전에 끊긴 회차는 세 번까지 다시 한다(12-25).
 *   실패하면 Aside가 낸 오류 글을 state.json의 recent에 남긴다.
 * - 시간 한도: 준비와 다시 하기 10분(RUN_BUDGET_MS) + 마지막 스크립트 180초 < 바깥 숨김실행.py 900초(티스토리세션예약설치.ps1).
 */
const fs = require('node:fs');
const os = require('node:os');
const { 공용임시 } = require('./lib/공용임시.js');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { OS잠금 } = require('./lib/OS잠금.js');

const STATE_SCHEMA = 'synk-tistory-keepalive/v1';
const DEFAULT_BLOG = 'yuhobuilds.tistory.com';
const HOST_RE = /^[a-z0-9-]{1,63}\.tistory\.com$/;
// Aside 기본 프로필(u0)만 — 인자 · 환경 · 설정 파일 · aside host profiles 모두 같은 검사(GB9). u1: 같은 다른 계정은 bad_account.
const ACCOUNT_RE = /^u0:[A-Za-z0-9_-]{4,128}$/;
// 표에서 계정 칸을 알아보는 용도(고르지는 않는다)
const ANY_ACCOUNT_COL_RE = /^u\d+:[A-Za-z0-9_-]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESULT_TAG = 'SYNK_TISTORY_KEEPALIVE';
const ALERT_COOLDOWN_MS = 24 * 3600_000;
const CLIP_STALE_MS = 20 * 60_000;
const CLIP_PID_MAX_MS = 120 * 60_000;
const PROFILES_TIMEOUT_MS = 15_000;
const PROFILE_RETRY_COUNT = 4; // aside host profiles가 처음 null이면 더 물을 횟수(확장 연결 지연)
const PROFILE_RETRY_DELAY_MS = 2_500;
const PROFILE_RETRY_BUDGET_MS = 25_000; // 재시도 전체 한도(조회마다 15초 시간 초과가 나도 85초씩 붙잡지 않게)
const ENSURE_WAIT_MS = 240_000; // PC를 막 켰을 때는 데몬이 뜨는 데 211초까지 걸렸다(12-23)
const PROFILE_WAIT_MS = 240_000;
const RUN_BUDGET_MS = 600_000;
const RUN_TRIES = 3;
const RECENT_KEEP = 12;
const SCRIPT_TIMEOUT_MS = 180_000; // Aside는 한 단계를 스스로 120초에 끊고 정리에 30초까지 쓴다. 먼저 끄면 까닭이 적힌 오류 글을 잃는다
const CLOSE_GRACE_MS = 3000;
const OK = new Set(['already', 'relogged']);
const SKIP = new Set(['busy', 'busy_clip']);
const ACCOUNT_STEPS = new Set(['no_account', 'bad_account']);

function maskAccount(acc) {
  const s = String(acc || '');
  const i = s.indexOf(':');
  return i >= 0 ? `${s.slice(0, i)}:****` : s;
}

function defaultStateDir(env = process.env) {
  if (env.SYNK_TISTORY_KEEPALIVE_DIR) return path.resolve(env.SYNK_TISTORY_KEEPALIVE_DIR);
  if (process.platform === 'win32') return path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'tistory-keepalive');
  return path.join(os.homedir(), '.local', 'share', 'synk', 'tistory-keepalive');
}

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
}

/** 결과 줄이 없는 회차의 까닭. Aside가 낸 오류 글로 가른다. */
function failStep(run) {
  const text = `${(run && run.stderr) || ''}\n${(run && run.stdout) || ''}`;
  if (/not connected to the daemon/i.test(text)) return 'profile_offline';
  if (/could not connect to aside/i.test(text)) return 'daemon_offline';
  return (run && run.timedOut) || /timed out|timeout/i.test(text) ? 'timeout' : 'no_result';
}

/** 기록에 남길 오류 글 한 줄. 이메일과 계정 · 프로필 id는 가린다. */
function failText(text) {
  return String(text || '').replace(/[^\s"(]+@[^\s")]+/g, '(메일)').replace(/u(\d+):[A-Za-z0-9_-]+/g, 'u$1:****')
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '(id)').replace(/\s+/g, ' ').trim().slice(0, 200);
}

function stateCorrupt(msg, cause) {
  const e = new Error(`티스토리 세션 상태 파일을 읽지 못해 덮어쓰지 않는다: ${msg}`);
  e.code = 'STATE_CORRUPT';
  if (cause) e.cause = cause;
  return e;
}

function writeFileAtomic(p, text) {
  fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 });
  const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, text, { mode: 0o600 });
    fs.renameSync(tmp, p);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* 없음 */ }
    throw e;
  }
}

/**
 * `aside host profiles` 표에서 STATUS가 connected인 기본 프로필(u0)만 고른다 — 명시된 u0:<id> 행이 먼저, 없으면 bare UUID의 첫 connected 행을
 * u0:<uuid>로. u1: · u2: 같은 다른 계정은 절대 고르지 않는다(없으면 null).
 */
function parseAsideProfiles(text) {
  let bare = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^(PROFILE|ACCOUNT)\b/i.test(trimmed)) continue;
    const cols = trimmed.split(/\s+/);
    if (!cols.some((c) => c.toLowerCase() === 'connected')) continue;
    const acc = cols.find((c) => ANY_ACCOUNT_COL_RE.test(c));
    if (acc) {
      if (ACCOUNT_RE.test(acc)) return acc;
      continue;
    }
    if (!bare && !cols.some((c) => /^u\d+$/.test(c))) {
      const uuid = cols.find((c) => UUID_RE.test(c));
      if (uuid) bare = `u0:${uuid}`;
    }
  }
  return bare;
}

/** 설정 파일의 기본 블로그 — 환경 SYNK_TISTORY_BLOG > tistory_keepalive.json의 blogHost > yuhobuilds */
function readConf(options = {}) {
  const home = options.homeDir || os.homedir();
  return readJson(path.join(home, 'SYNK_보안', 'tistory_keepalive.json')) || {};
}
function defaultBlogHost(options = {}, conf = readConf(options)) {
  const env = options.env || process.env;
  return String(env.SYNK_TISTORY_BLOG || conf.blogHost || DEFAULT_BLOG).trim().toLowerCase();
}

/**
 * 정적 설정 — 인자 · 환경 · tistory_keepalive.json · naver_clip_accounts.json만 본다(프로세스를 띄우지 않는다).
 * { blogHost, defaultHost, account|null, masked, source } 또는 { error: 'bad_host' | 'bad_account', … }.
 */
function resolveStaticAsideConfig(options = {}) {
  const env = options.env || process.env;
  const home = options.homeDir || os.homedir();
  const secure = path.join(home, 'SYNK_보안');
  const conf = readConf(options);
  const defaultHost = defaultBlogHost(options, conf);
  const blogHost = String(options.blogHost || defaultHost).trim().toLowerCase();
  if (!HOST_RE.test(blogHost)) return { error: 'bad_host', blogHost, defaultHost };

  let account = null;
  let source = null;
  const pick = (v, s) => { if (!account && v) { account = String(v).trim(); source = s; } };
  pick(options.account, 'arg');
  pick(env.SYNK_TISTORY_ASIDE_ACCOUNT, 'env');
  pick(conf.asideAccount, 'tistory_keepalive.json');
  if (!account) {
    const clip = readJson(env.SYNK_NAVER_CLIP_ACCOUNTS || path.join(secure, 'naver_clip_accounts.json'));
    const ch = clip && clip.channels && typeof clip.channels === 'object' ? Object.values(clip.channels) : [];
    pick(ch.map((c) => c && c.asideAccount).find((a) => typeof a === 'string' && /^u0(:|$)/.test(a)), 'naver_clip_accounts.json');
  }
  if (account && !ACCOUNT_RE.test(account)) return { error: 'bad_account', blogHost, defaultHost, source };
  return { blogHost, defaultHost, account, masked: account ? maskAccount(account) : null, source };
}

/** Windows에서 PATH의 aside를 찾는다 — .exe가 있으면 그것, 없으면 .cmd · .bat. 못 찾으면 null */
function findAsideOnWindows({ spawnSyncImpl = spawnSync, env = process.env } = {}) {
  try {
    const r = spawnSyncImpl('where.exe', ['aside'], { encoding: 'utf8', timeout: 5000, windowsHide: true, shell: false, env });
    if (!r || r.status !== 0) return null;
    const found = String(r.stdout || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    return found.find((x) => /\.exe$/i.test(x)) || found.find((x) => /\.(cmd|bat)$/i.test(x)) || null;
  } catch {
    return null;
  }
}

/**
 * aside를 셸 없이 띄울 명령을 만든다. Windows의 .cmd · .bat는 cmd.exe /d /s /c "<"경로" 인자…>"를 verbatim으로 넘겨
 * 공백이 든 경로(%TEMP%가 C:\Users\A B\…)도 잘리지 않게 한다. 인자에 " · % · 줄바꿈이 있으면 cmd가 다르게 읽을 수 있어 거절한다.
 */
function buildAsideSpawn(asidePath, args, { platform = process.platform, env = process.env } = {}) {
  if (platform === 'win32' && /\.(cmd|bat)$/i.test(asidePath)) {
    for (const a of [asidePath, ...args]) {
      if (/["%\r\n]/.test(String(a))) throw new Error('aside 인자에 cmd가 다르게 읽을 글자(" % 줄바꿈)가 있다');
    }
    const q = (a) => `"${a}"`;
    const line = [q(asidePath), ...args.map(q)].join(' ');
    return { command: env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', `"${line}"`], options: { shell: false, windowsVerbatimArguments: true, windowsHide: true } };
  }
  return { command: asidePath, args: [...args], options: { shell: false, windowsHide: true } };
}

/** 정적 설정에 계정이 없을 때만 — Aside를 준비한 뒤 `aside host profiles`(15초)에서 기본 프로필(u0)을 찾는다. */
function resolveCliAsideAccount(options = {}) {
  const env = options.env || process.env;
  const run = options.spawnSyncImpl || spawnSync;
  const platform = options.platform || process.platform;
  let cmd;
  let args;
  let extra = {};
  if (platform === 'win32' && !options.asideBin) {
    // 사용자 값이 섞이지 않는 고정 명령 — PATH의 aside.cmd를 cmd가 찾는다.
    cmd = env.ComSpec || 'cmd.exe';
    args = ['/d', '/s', '/c', 'aside host profiles'];
  } else {
    const b = buildAsideSpawn(options.asideBin || 'aside', ['host', 'profiles'], { platform, env });
    cmd = b.command; args = b.args; extra = b.options;
  }
  try {
    const r = run(cmd, args, { encoding: 'utf8', timeout: PROFILES_TIMEOUT_MS, windowsHide: true, shell: false, ...extra });
    if (r && r.status === 0) {
      const account = parseAsideProfiles(r.stdout);
      if (account && ACCOUNT_RE.test(account)) return { account, masked: maskAccount(account), source: 'aside host profiles' };
    }
  } catch { /* aside 없음 */ }
  return null;
}

/**
 * resolveCliAsideAccount를 기다리며 다시 묻는다. Aside를 막 띄우거나 다시 이은 직후에는 확장 WebSocket이 아직 붙지 않아
 * `aside host profiles`가 disconnected만 주므로(2026-12-08 06:15 기동 1ms 뒤 한 번 묻고 no_account), 처음 null이면
 * profileRetryCount(기본 4회)번 더 profileRetryDelayMs(기본 2.5초) 간격으로 다시 묻는다. → 계정 | null
 * 첫 조회는 늘 하되, 시작부터 profileRetryBudgetMs(기본 25초)가 지났으면 더 쉬지 않고 null을 준다(nowImpl 주입 가능).
 */
async function resolveCliAsideAccountAsync(options = {}) {
  const retries = Number.isInteger(options.profileRetryCount) && options.profileRetryCount >= 0 ? options.profileRetryCount : PROFILE_RETRY_COUNT;
  const delayMs = Number.isFinite(options.profileRetryDelayMs) && options.profileRetryDelayMs >= 0 ? options.profileRetryDelayMs : PROFILE_RETRY_DELAY_MS;
  const budgetMs = Number.isFinite(options.profileRetryBudgetMs) && options.profileRetryBudgetMs >= 0 ? options.profileRetryBudgetMs : PROFILE_RETRY_BUDGET_MS;
  const nowImpl = options.nowImpl || (() => Date.now());
  const now = () => { const v = nowImpl(); return typeof v === 'number' ? v : new Date(v).getTime(); };
  const sleep = options.sleepImpl || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const started = now();
  for (let i = 0; ; i += 1) {
    const cli = resolveCliAsideAccount(options);
    if (cli) return cli;
    // 다음 조회를 하기 전에 한도를 본다 — 쉬고 나면 한도에 닿을 때도 멈추고(r2 GA2), 쉰 뒤 타이머가 늦어 한도를 넘겼어도 멈춘다.
    const elapsed = now() - started;
    if (i >= retries || elapsed >= budgetMs || (delayMs > 0 && elapsed + delayMs >= budgetMs)) return null;
    await sleep(delayMs);
    if (now() - started >= budgetMs) return null;
  }
}

/** 정적 설정 + (useAsideCli가 false가 아니면) CLI 조회. 시험 · 예전 호출용 합본. */
function resolveAsideAccount(options = {}) {
  const st = resolveStaticAsideConfig(options);
  if (st.error) return st;
  if (!st.account && options.useAsideCli !== false) {
    const cli = resolveCliAsideAccount(options);
    if (cli) return { ...st, ...cli };
  }
  if (!st.account) return { error: 'no_account', blogHost: st.blogHost, defaultHost: st.defaultHost };
  return st;
}

function defaultPidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) {
    if (e && e.code === 'ESRCH') return false;
    return true; // EPERM 등 — 살아 있는 남의 프로세스
  }
}

/**
 * 네이버 클립 자동화 잠금이 살아 있는가.
 * 잠금 JSON에 pid가 있고 maxPidAliveMs(120분) 안이면 PID 생존으로 판단한다 — 살아 있으면 20분이 지나도 양보하고, 죽었으면(ESRCH) 20분 안이라도 낡은 잠금이다.
 * pid가 없거나 JSON이 깨졌으면 예전처럼 수정 시각이 staleMs(20분) 안인지로 본다.
 */
function isNaverClipLockAlive(lockPath = path.join(공용임시(), 'synk-naver-clip.lock'), staleMs = CLIP_STALE_MS, nowMs = Date.now(), { pidAliveImpl = defaultPidAlive, maxPidAliveMs = CLIP_PID_MAX_MS } = {}) {
  let st;
  try { st = fs.statSync(lockPath); } catch { return false; }
  const age = nowMs - st.mtimeMs;
  let pid = null;
  try {
    const v = JSON.parse(fs.readFileSync(lockPath, 'utf8').replace(/^\uFEFF/, ''));
    if (v && Number.isInteger(v.pid) && v.pid > 0) pid = v.pid;
  } catch { pid = null; }
  if (pid !== null && age <= maxPidAliveMs) {
    try { return Boolean(pidAliveImpl(pid)); } catch { return true; }
  }
  return age <= staleMs;
}

/**
 * Aside REPL로 스크립트를 셸 없이 돌린다(공백이 든 임시 경로 안전). 돌려주는 값: { code, stdout, stderr, timedOut }
 * tmpRoot · asideBin · platform · spawnImpl은 시험용이다.
 */
function runAsideScriptSafe({ accountId, scriptText, timeoutMs = SCRIPT_TIMEOUT_MS, asideBin, platform = process.platform, env = process.env, tmpRoot = os.tmpdir(), spawnImpl = spawn, spawnSyncImpl = spawnSync, closeGraceMs = CLOSE_GRACE_MS }) {
  // 진입 직전 재검증 — 기본 프로필(u0) 말고는 절대 띄우지 않는다(GB9).
  if (typeof accountId !== 'string' || !ACCOUNT_RE.test(accountId)) throw new Error('BAD_ACCOUNT_NOT_U0: runAsideScriptSafe 계정 형식');
  let bin = asideBin;
  if (!bin) bin = platform === 'win32' ? (findAsideOnWindows({ spawnSyncImpl, env }) || 'aside.cmd') : 'aside';
  const tmpDir = fs.mkdtempSync(path.join(tmpRoot, 'synk-tistory-'));
  const jsFile = path.join(tmpDir, 'run.js');
  fs.writeFileSync(jsFile, scriptText, { mode: 0o600 });
  const cleanup = () => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* 남아도 무해 */ } };
  let spec;
  try { spec = buildAsideSpawn(bin, ['repl', '--account', accountId, '--file', jsFile], { platform, env }); } catch (e) { cleanup(); throw e; }
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let finished = false;
    let child;
    let graceTimer = null;
    const finish = (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(killer);
      if (graceTimer) clearTimeout(graceTimer);
      cleanup();
      resolve({ code: timedOut ? 124 : code, stdout, stderr, timedOut });
    };
    // 프로세스 트리를 끈다 — Windows의 .cmd는 cmd.exe → node 손자가 남으므로 taskkill /T /F, POSIX는 프로세스 그룹 SIGKILL(GB14 · CB7).
    const killTree = () => {
      if (!child || !child.pid) return;
      if (platform === 'win32') {
        const root = env.SystemRoot || env.windir || 'C:\\Windows';
        try {
          spawnSyncImpl(path.win32.join(root, 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { timeout: 15_000, windowsHide: true, shell: false });
        } catch { /* 이미 끝남 */ }
        try { child.kill(); } catch { /* 이미 끝남 */ }
        return;
      }
      try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* 이미 끝남 */ } }
    };
    // exit 뒤(또는 시간 초과 뒤)에도 손자가 파이프를 쥐어 close가 안 오면 closeGraceMs 뒤 파이프를 끊고 끝낸다.
    const armGrace = (code) => {
      if (finished || graceTimer) return;
      graceTimer = setTimeout(() => {
        try { child && child.stdout && child.stdout.destroy(); } catch { /* 이미 닫힘 */ }
        try { child && child.stderr && child.stderr.destroy(); } catch { /* 이미 닫힘 */ }
        finish(code ?? 1);
      }, closeGraceMs);
    };
    const killer = setTimeout(() => { timedOut = true; killTree(); armGrace(null); }, timeoutMs);
    try {
      child = spawnImpl(spec.command, spec.args, { ...spec.options, env, stdio: ['ignore', 'pipe', 'pipe'], detached: platform !== 'win32' });
    } catch (e) {
      stderr += String(e.message);
      finish(127);
      return;
    }
    child.stdout?.on('data', (d) => { stdout += d.toString(); });
    child.stderr?.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (e) => { stderr += String(e.message); finish(127); });
    child.on('exit', (code) => armGrace(code));
    child.on('close', (code) => finish(code ?? 1));
  });
}

// ───────────── Aside REPL 안에서 도는 본체(Function.toString으로 넣는다 — import/require 없음) ─────────────
// Aside 전역: openTab(url) · closeTab(page) · sleep(ms) · console.log
async function keepaliveMain(D) {
  const t0 = Date.now();
  let p = null;
  let result = 'stopped_unknown';
  let step = '';
  // 확인 창(confirm · alert)이 한 번이라도 뜨면 「취소」로 닫고, 그 뒤로는 아무것도 누르지 않고 멈춘다.
  let dialogSeen = false;
  const wait = (ms) => (typeof sleep === 'function' ? sleep(ms) : new Promise((r) => setTimeout(r, ms)));
  try {
    p = await openTab('about:blank');
    if (typeof p.on === 'function') {
      p.on('dialog', (d) => {
        dialogSeen = true;
        Promise.resolve().then(() => d.dismiss()).catch(() => {})
          // 페이지 쪽 캡처 가드도 알게 한다(닫힌 뒤에야 돈다 — 최선).
          .then(() => p.evaluate(() => { window.__synkDialogSeen = true; })).catch(() => {});
      });
    }
    step = 'navigate';
    await p.goto(D.loginUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    step = '';
    await p.waitForFunction(() => document.readyState !== 'loading', undefined, { timeout: 15000 }).catch(() => {});
    if (dialogSeen) { result = 'need_password'; step = 'dialog_dismissed'; return; }
    const home = () => { try { const u = new URL(p.url()); return u.hostname === D.host && u.pathname.startsWith('/manage'); } catch (e) { return false; } };
    const read = (fn, arg) => p.evaluate(fn, arg).catch(() => null);
    // 한 번의 evaluate가 ① 삭제 확인 · 비밀번호 칸 · 인증번호 · 보안문자가 없고 ② 호스트와 경로가 정한 화면과 같고
    // ③ 누를 대상이 꼭 하나이고 ④ 그 가운데가 대상 안이며 단추(「간편로그인 계정 삭제」)가 아닐 때만 표시를 단다.
    const pick = (screen) => read((s) => {
      const text = document.body ? document.body.innerText : '';
      if (/삭제하시겠습니까/.test(text)) return 'relogin_delete';
      if ([...document.querySelectorAll('input[type=password]')].some((x) => x.offsetParent)) return 'relogin_password';
      if (/인증번호|verification code|보안문자|자동입력\s*방지|captcha/i.test(text)) return 'relogin_password';
      if (s.check) return 'clear';
      if (location.hostname !== s.host || location.pathname !== s.path) return 'elsewhere';
      const shown = [...document.querySelectorAll(s.selector)].filter((x) => x.offsetParent);
      if (!shown.length) return 'elsewhere';
      const found = s.email ? shown.filter((x) => /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/m.test(x.innerText) && !/새로운 계정/.test(x.innerText)) : shown;
      if (found.length !== 1) return 'count';
      const r = found[0].getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !found[0].contains(hit) || hit.closest('button')) return 'relogin_target';
      found[0].setAttribute('data-synk-relogin', s.mark);
      return 'ready';
    }, screen);
    const KAKAO_BUTTON = { host: 'www.tistory.com', path: '/auth/login', selector: 'a.btn_login.link_kakao_id', mark: 'kakao' };
    const ACCOUNT_ROW = { host: 'accounts.kakao.com', path: '/login/simple/', selector: 'a.wrap_profile', email: true, mark: 'row' };
    const danger = (r) => r === 'relogin_delete' || r === 'relogin_password';
    // 주소가 /manage여도 비밀번호 칸 · 인증번호 · 보안문자 · 삭제 확인이 보이면 성공으로 보지 않는다(GC9).
    const landed = async (ok) => {
      const c = await pick({ check: true });
      if (danger(c)) { result = 'need_password'; step = c; } else result = c === 'clear' ? ok : 'stopped_unchecked';
    };
    // 누르기(GB10 · GA7): ① 한 번의 evaluate에서 위험 화면 · 후보 유일 · 가운데 점이 후보(또는 자손)이고 삭제 · 탈퇴 단추가 아님을 다시 보고,
    // 같은 evaluate 안에서 그 요소를 잡은 1회성 캡처 가드(pointerdown · mousedown · click)를 단다 — 실제 이벤트 순간에 대상이 바뀌었거나
    // 삭제 단추 · 위험 화면 · 확인 창이 보이면 preventDefault + stopImmediatePropagation으로 막는다. ② p.click. ③ finally에서 가드를 떼고 막혔는지 본다.
    // 재검사는 원래 셀렉터 기준 유효 후보가 여전히 하나이고 그것이 표시 단 요소인지도 본다(GC10). 위험 문구는 확인 문구만, 단추는 대상 밖 · 안의 다른 단추만 막는다(CC5).
    const safeClick = async (selector, screen) => {
      if (dialogSeen) return 'halted';
      const armed = await p.evaluate(({ sel, orig, email }) => {
        const dangerous = () => {
          const t = document.body ? document.body.innerText : '';
          if (/(삭제|탈퇴)\s*하시겠습니까/.test(t)) return 'relogin_delete';
          if ([...document.querySelectorAll('input[type=password]')].some((x) => x.offsetParent)) return 'relogin_password';
          if (/인증번호|verification code|보안문자|자동입력\s*방지|captcha/i.test(t)) return 'relogin_password';
          return null;
        };
        const first = dangerous();
        if (first) return first;
        const list = [...document.querySelectorAll(sel)].filter((x) => x.offsetParent);
        if (list.length !== 1) return 'count';
        const targetEl = list[0];
        const shownAll = [...document.querySelectorAll(orig)].filter((x) => x.offsetParent);
        const valid = email ? shownAll.filter((x) => /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/m.test(x.innerText) && !/새로운 계정/.test(x.innerText)) : shownAll;
        if (valid.length !== 1 || valid[0] !== targetEl) return 'count';
        const deleteLike = (n) => {
          if (!n) return true;
          const btn = n.closest ? n.closest('button,[role=button]') : null;
          if (btn && btn !== targetEl) return true;
          const attr = (k) => (n.getAttribute ? n.getAttribute(k) || '' : '');
          const own = n === targetEl ? '' : (n.innerText || n.textContent || '');
          return /삭제|탈퇴|delete|remove/i.test(`${attr('aria-label')} ${attr('title')} ${own}`);
        };
        const r = targetEl.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!hit || !targetEl.contains(hit) || deleteLike(hit)) return 'relogin_target';
        window.__synkClickBlocked = false;
        window.__synkClickGuardReason = null;
        const guard = (ev) => {
          const d = dangerous();
          const why = window.__synkDialogSeen ? 'dialog' : d === 'relogin_password' ? 'need_password' : d ? 'delete'
            : (!targetEl.isConnected || !targetEl.contains(ev.target)) ? 'target' : deleteLike(ev.target) ? 'delete' : null;
          if (why) {
            ev.preventDefault();
            ev.stopImmediatePropagation();
            window.__synkClickBlocked = true;
            if (!window.__synkClickGuardReason || 'need_password' === why) window.__synkClickGuardReason = why;
          }
        };
        window.__synkClickGuard = guard;
        for (const k of ['pointerdown', 'mousedown', 'click']) window.addEventListener(k, guard, { capture: true });
        return 'armed';
      }, { sel: selector, orig: screen.selector, email: Boolean(screen.email) }).catch(() => null);
      if (armed !== 'armed') return armed;
      let clicked = false;
      let blocked = null;
      try {
        if (dialogSeen) return 'dialog'; // 가드를 단 사이 확인 창이 떴으면 누르지 않는다(GC11) — finally가 가드를 뗀다.
        await p.click(selector, { timeout: 3000 });
        clicked = true;
      } catch (e) {
        clicked = false;
      } finally {
        blocked = await p.evaluate(() => {
          const g = window.__synkClickGuard;
          if (g) for (const k of ['pointerdown', 'mousedown', 'click']) window.removeEventListener(k, g, { capture: true });
          window.__synkClickGuard = null;
          const b = window.__synkClickBlocked === true ? (window.__synkClickGuardReason || 'target') : false;
          window.__synkClickBlocked = false;
          window.__synkClickGuardReason = null;
          return b;
        }).catch(() => null);
      }
      // 캡처 가드가 막은 까닭(GC12) — 비밀번호 · 확인 창이면 need_password로 적어 무음 알림이 나간다.
      if ('need_password' === blocked) return 'guard_password';
      if (blocked === 'dialog') return 'dialog';
      if (blocked) return 'guarded';
      return clicked ? 'clicked' : 'failed';
    };
    // safeClick 결과를 회차 결과로 — 눌렀으면 true, 아니면 result · step을 정하고 false.
    const pressed = (r) => {
      if (r === 'clicked') return true;
      if (r === 'halted' || r === 'dialog') { result = 'need_password'; step = 'dialog_dismissed'; return false; }
      if ('guard_password' === r) { result = 'need_password'; step = 'click_guard'; return false; }
      if (danger(r)) { result = 'need_password'; step = r; return false; }
      if (r === 'guarded') { result = 'stopped_click_guarded'; return false; }
      if (r === 'relogin_target' || r === 'count') { result = 'stopped_target'; return false; }
      result = 'stopped_unchecked';
      return false;
    };
    // 확인 창을 본 뒤에는 어떤 길로도 다시 누르지 않는다 — 모든 기다림 뒤 · 누르기 직전에 본다.
    const halted = () => { if (dialogSeen) { result = 'need_password'; step = 'dialog_dismissed'; return true; } return false; };

    for (let i = 0; i < 10 && !home(); i += 1) { await wait(500); if (halted()) return; }
    if (halted()) return;
    if (home()) { await landed('already'); return; }

    step = 'check';
    const first = await pick({ check: true });
    if (halted()) return;
    if (danger(first)) { result = 'need_password'; step = first; return; }
    if (first !== 'clear') { result = 'stopped_unchecked'; return; }

    step = 'kakao_button';
    const button = await pick(KAKAO_BUTTON);
    if (halted()) return;
    if (danger(button)) { result = 'need_password'; step = button; return; }
    if (button !== 'ready') { result = button === 'relogin_target' ? 'stopped_target' : button === null ? 'stopped_unchecked' : 'stopped_button'; return; }
    if (halted()) return;
    if (!pressed(await safeClick('[data-synk-relogin=kakao]', KAKAO_BUTTON))) return;

    step = 'account_row';
    let row = null;
    for (let i = 0; i < 30; i += 1) {
      await wait(500);
      if (halted()) return;
      if (home()) { await landed('relogged'); return; }
      row = await pick(ACCOUNT_ROW);
      if (halted()) return;
      if (row === 'ready' || danger(row) || row === 'relogin_target') break;
      if (row === 'count') { result = 'stopped_rows'; return; }
    }
    if (danger(row)) { result = 'need_password'; step = row; return; }
    if (row === 'relogin_target') { result = 'stopped_target'; return; }
    if (row !== 'ready') { result = 'stopped_screen'; return; }
    if (halted()) return;
    if (!pressed(await safeClick('[data-synk-relogin=row]', ACCOUNT_ROW))) return;

    step = 'landing';
    for (let i = 0; i < 40; i += 1) {
      await wait(500);
      if (halted()) return;
      if (home()) { await landed('relogged'); return; }
      const after = await pick({ check: true });
      if (halted()) return;
      if (danger(after)) { result = 'need_password'; step = after; return; }
    }
    result = 'stopped_landed';
  } catch (e) {
    result = 'stopped_error';
    step = step || 'open';
  } finally {
    if (p) { try { await closeTab(p); } catch (e) { /* 이미 닫힘 */ } }
    console.log(D.tag + ' ' + JSON.stringify({ result, step, ms: Date.now() - t0 }));
  }
}

/** Aside REPL에 넣을 스크립트 글. 블로그 호스트만 받으며 계정 · 이메일 · 쿠키는 싣지 않는다. */
function buildKeepaliveAsideScript(blogHost) {
  const host = String(blogHost || '').toLowerCase();
  if (!HOST_RE.test(host)) throw new Error(`블로그 호스트 형식: ${blogHost}`);
  const D = {
    host,
    tag: RESULT_TAG,
    loginUrl: `https://www.tistory.com/auth/login?redirectUrl=${encodeURIComponent(`https://${host}/manage/posts`)}`,
  };
  return `const D = ${JSON.stringify(D)};\nawait (${keepaliveMain.toString()})(D);\n`;
}

function parseResult(stdout) {
  const lines = String(stdout || '').split(/\r?\n/).filter((l) => l.startsWith(`${RESULT_TAG} `));
  if (!lines.length) return null;
  try {
    const v = JSON.parse(lines[lines.length - 1].slice(RESULT_TAG.length + 1));
    const ok = typeof v.result === 'string' && /^(already|relogged|need_password|stopped_[a-z_]+)$/.test(v.result);
    return ok ? { result: v.result, step: typeof v.step === 'string' ? v.step.slice(0, 40) : '', ms: Number(v.ms) || 0 } : null;
  } catch {
    return null;
  }
}

/**
 * 상태 파일 읽기. 파일이 없을 때(ENOENT)만 새 상태다. strict면(쓰기 전) 읽기 · 권한 · JSON 오류나 객체가 아닌 값은
 * 기존 파일을 덮지 않게 STATE_CORRUPT로 던진다(GB11). strict가 아니면 예전처럼 새 상태를 준다.
 */
function readState(stateDir, { strict = false } = {}) {
  const file = path.join(stateDir, 'state.json');
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch (e) {
    if (e && e.code === 'ENOENT') return { schema: STATE_SCHEMA };
    if (strict) throw stateCorrupt(e.message, e);
    return { schema: STATE_SCHEMA };
  }
  let v;
  try { v = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch (e) {
    if (strict) throw stateCorrupt(`JSON ${e.message}`, e);
    return { schema: STATE_SCHEMA };
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    if (strict) throw stateCorrupt('객체가 아님');
    return { schema: STATE_SCHEMA };
  }
  // byHost나 그 블로그 칸이 배열이면 hostEntry가 빈 칸으로 덮게 된다(GC14).
  if (strict && v.byHost !== undefined && (Array.isArray(v.byHost) || (v.byHost && typeof v.byHost === 'object' && Object.values(v.byHost).some((h) => Array.isArray(h))))) {
    throw stateCorrupt('byHost가 배열이다');
  }
  return v;
}

async function defaultNotify(text, { silent = true } = {}) {
  const 텔레그램 = require('./lib/텔레그램보내기.js');
  return 텔레그램.보내기(텔레그램.기본대상, text, { silent });
}

function alertText(status, n, blogHost, step) {
  if (status === 'need_password') {
    return `[SYNK 티스토리] ${blogHost}\n티스토리 카카오 비밀번호 다시 로그인 필요\n간편로그인 화면에 비밀번호나 인증 칸이 떠서 아무것도 누르지 않고 멈췄어요. Aside 기본 프로필에서 한 번 직접 로그인해 주세요.`;
  }
  if (step === 'profile_offline') {
    return `[SYNK 티스토리] ${blogHost}\n세션 유지가 ${n}번 연속 실패했어요. Aside는 켜져 있는데 기본 프로필의 연결이 돌아오지 않아요. Aside를 한 번 껐다 켜면 풀려요.`;
  }
  return `[SYNK 티스토리] ${blogHost}\n세션 유지가 ${n}번 연속 실패했어요(${status}). Aside가 켜져 있는지 확인해 주세요.`;
}

const HOST_FIELDS = ['status', 'step', 'firstSeenAt', 'lastRunAt', 'lastOkAt', 'consecutiveFailures', 'consecutiveAccountFailures', 'lastPasswordAlertAt', 'lastErrorAlertAt', 'lastSkippedAt', 'lastSkipReason'];

/** 호스트별 칸 — 옛 판(최상위만 있는 상태)이면 그 블로그 칸으로 옮겨 시작한다. */
function hostEntry(s, host) {
  if (!s.byHost || typeof s.byHost !== 'object' || Array.isArray(s.byHost)) {
    s.byHost = {};
    if (typeof s.blogHost === 'string' && HOST_RE.test(s.blogHost)) {
      const old = {};
      for (const k of ['status', 'step', 'lastRunAt', 'lastOkAt', 'consecutiveFailures']) if (s[k] !== undefined) old[k] = s[k];
      if (s.lastAlertAt) old[s.status === 'need_password' ? 'lastPasswordAlertAt' : 'lastErrorAlertAt'] = s.lastAlertAt;
      s.byHost[s.blogHost] = old;
    }
  }
  delete s.lastAlertAt;
  const h = s.byHost[host] && typeof s.byHost[host] === 'object' ? s.byHost[host] : {};
  s.byHost[host] = h;
  return h;
}

/** 최상위 요약 = 기본 블로그 칸. 기본 블로그 칸이 아직 없으면 손대지 않는다. */
function syncSummary(s, defaultHost, masked) {
  const h = s.byHost && s.byHost[defaultHost];
  if (!h) return;
  for (const k of HOST_FIELDS) { if (h[k] === undefined) delete s[k]; else s[k] = h[k]; }
  s.blogHost = defaultHost;
  if (masked) s.account = masked;
}

/** 상태 파일 쓰기 잠금(자체 실행 잠금과 따로) 안에서 읽고(strict) 고쳐 쓴다. 잠금을 못 얻으면 쓰지 않고, 깨진 파일이면 STATE_CORRUPT로 던진다. */
function withStateFile(stateDir, fn, log) {
  const lock = OS잠금(path.join(stateDir, 'state.lock.sqlite'), { 기다림ms: 10_000 });
  if (lock.busy) { log('상태 잠금을 얻지 못해 상태를 적지 않았다'); return null; }
  try {
    const s = readState(stateDir, { strict: true });
    const ret = fn(s);
    s.schema = STATE_SCHEMA;
    writeFileAtomic(path.join(stateDir, 'state.json'), `${JSON.stringify(s, null, 2)}\n`);
    return ret === undefined ? s : ret;
  } finally {
    lock.풀기();
  }
}

async function runTistoryKeepalive(options = {}) {
  const started = Date.now();
  const env = options.env || process.env;
  const nowDate = () => (options.nowImpl ? new Date(options.nowImpl()) : new Date());
  const stateDir = path.resolve(options.stateDir || defaultStateDir(env));
  const notifyImpl = options.notifyImpl || defaultNotify;
  const log = options.log || ((m) => console.error(String(m).replace(/u(\d+):[A-Za-z0-9_-]+/g, 'u$1:****')));
  const clipLock = options.clipLockPath || path.join(공용임시(), 'synk-naver-clip.lock');
  const clipAlive = () => isNaverClipLockAlive(clipLock, CLIP_STALE_MS, nowDate().getTime(), { pidAliveImpl: options.pidAliveImpl });

  // ① 정적 설정(호스트 검사 포함)
  const who = resolveStaticAsideConfig(options);

  // ② 드라이런 — 상태 파일 · 잠금 · 알림 · Aside를 건드리지 않고 JSON만 준다.
  if (options.dryRun) {
    let scriptBytes = 0;
    if (!who.error) scriptBytes = Buffer.byteLength(buildKeepaliveAsideScript(who.blogHost));
    let clipBusy = false;
    try { clipBusy = clipAlive(); } catch { clipBusy = false; }
    return {
      status: 'dry_run',
      exitCode: who.error === 'bad_host' || who.error === 'bad_account' ? 2 : 0,
      error: who.error || (who.account ? null : 'no_account_static'),
      account: who.masked || null,
      accountSource: who.source || (who.error ? null : 'aside host profiles(실행 때 조회)'),
      blogHost: who.blogHost,
      defaultHost: who.defaultHost,
      clipBusy,
      scriptBytes,
      stateDir,
    };
  }
  if (who.error === 'bad_host') return { status: 'bad_host', exitCode: 2 };

  const isDefault = who.blogHost === who.defaultHost;
  let account = who.account;
  let masked = who.masked;

  const record = async (status, extra = {}) => {
    const nowIso = nowDate().toISOString();
    let alertKind = null;
    let failures = 0;
    let accountFailures = 0;
    let stepOut = extra.step || '';
    withStateFile(stateDir, (s) => {
      const h = hostEntry(s, who.blogHost);
      // 처음 본 시각 — 아침 점검의 초기 양보 유예(GA6)용. 한 번 적으면 바꾸지 않는다.
      if (!h.firstSeenAt) h.firstSeenAt = nowIso;
      if (SKIP.has(status)) {
        // 양보한 회차 — 이전 status(특히 need_password)와 연속 실패를 덮지 않는다.
        h.lastSkippedAt = nowIso;
        h.lastSkipReason = status;
      } else {
        // 이전 계정 실패 횟수는 status · step을 덮기 전에 센다. consecutiveAccountFailures가 없던 옛 state.json이
        // 이미 no_account · bad_account 오류였다면 그 한 번을 이어 센다(r2 GA1 — 업그레이드 직후 두 번째 연속 실패 경보 누락 방지).
        const prevAccountFailures = h.consecutiveAccountFailures !== undefined
          ? (Number(h.consecutiveAccountFailures) || 0)
          : (h.status === 'error' && ACCOUNT_STEPS.has(h.step) && (Number(h.consecutiveFailures) || 0) >= 1 ? 1 : 0);
        h.status = status;
        h.step = stepOut;
        h.lastRunAt = nowIso;
        h.recent = [...(Array.isArray(h.recent) ? h.recent : []),
          { at: nowIso, status, step: stepOut, ...(extra.detail ? { detail: failText(extra.detail) } : {}) }].slice(-RECENT_KEEP);
        // 계정 찾기 실패만 따로 센다 — timeout 뒤 no_account 한 번을 「계정 찾기 연속 2회」로 부풀리지 않게(GA4).
        if (status === 'error' && ACCOUNT_STEPS.has(stepOut)) {
          h.consecutiveAccountFailures = prevAccountFailures + 1;
        } else {
          h.consecutiveAccountFailures = 0;
        }
        if (OK.has(status)) {
          // 연속 실패만 0으로. 알림 쿨다운 시각은 남겨 24시간 안에 다시 실패해도 또 울리지 않게 한다(GB17).
          h.consecutiveFailures = 0;
          h.lastOkAt = nowIso;
        } else {
          h.consecutiveFailures = (Number(h.consecutiveFailures) || 0) + 1;
          const kind = status === 'need_password' ? 'password' : h.consecutiveFailures >= 3 ? 'error' : null;
          if (kind) {
            const last = Date.parse(kind === 'password' ? h.lastPasswordAlertAt : h.lastErrorAlertAt);
            const cooled = !Number.isFinite(last) || Date.parse(nowIso) - last >= ALERT_COOLDOWN_MS;
            if (cooled && !options.noNotify) alertKind = kind;
          }
        }
      }
      failures = Number(h.consecutiveFailures) || 0;
      accountFailures = Number(h.consecutiveAccountFailures) || 0;
      stepOut = SKIP.has(status) ? (h.step || '') : stepOut;
      if (isDefault) syncSummary(s, who.defaultHost, masked);
    }, log);

    let notified = false;
    if (alertKind) {
      let res;
      let ok = false;
      try {
        res = await notifyImpl(alertText(status, failures, who.blogHost, stepOut), { silent: true });
        // 정확히 { ok: true }일 때만 성공 — undefined · {} · { ok: false }는 실패(GB16 · CA5).
        ok = Boolean(res && res.ok === true);
        if (!ok) log(`알림 실패: ${(res && (res.error || res.description)) || (res && res.ok === false ? 'ok: false' : 'ok: true 없음')}`);
      } catch (e) {
        log(`알림 실패: ${e && e.message}`);
      }
      if (ok) {
        notified = true;
        const at = nowDate().toISOString();
        withStateFile(stateDir, (s) => {
          const h = hostEntry(s, who.blogHost);
          if (alertKind === 'password') h.lastPasswordAlertAt = at; else h.lastErrorAlertAt = at;
          if (isDefault) syncSummary(s, who.defaultHost, masked);
        }, log);
      }
    }
    const exitCode = OK.has(status) || SKIP.has(status) ? 0 : 1;
    return { status, exitCode, account: masked || null, blogHost: who.blogHost, step: stepOut, consecutiveFailures: failures, consecutiveAccountFailures: accountFailures, notified };
  };

  // ③ 자체 OS 잠금
  const lock = OS잠금(path.join(stateDir, 'keepalive.lock.sqlite'), { 기다림ms: 0 });
  if (lock.busy) return record('busy');
  try {
    // Aside를 띄우거나 누르기 전에 상태 파일이 멀쩡한지 먼저 본다 — 깨졌으면 바로 STATE_CORRUPT(CC4).
    readState(stateDir, { strict: true });
    if (who.error) return await record('error', { step: who.error });

    // ④ 네이버 클립 잠금
    if (clipAlive()) return await record('busy_clip');

    // ⑤ Aside 준비
    const aside = { ...require('./네이버클립/lib/설정.js'), ...(options.asideImpl || {}) };
    let alive = false;
    try { alive = await aside.isAsideAlive(); } catch { alive = false; }
    if (!alive) {
      if (options.noAutoStart) return await record('aside_offline');
      try { await aside.ensureAsideReady({ log, waitMs: ENSURE_WAIT_MS }); } catch (e) { log(`Aside 기동 실패: ${e.message}`); return await record('aside_offline'); }
    }

    // ⑥ 아직 계정이 없으면 그때 `aside host profiles`
    if (!account && options.useAsideCli !== false) {
      const cli = await resolveCliAsideAccountAsync(options);
      if (cli) { account = cli.account; masked = cli.masked; }
    }
    if (!account) return await record('error', { step: 'no_account' });

    const scriptText = buildKeepaliveAsideScript(who.blogHost);
    const runScript = (options.asideImpl && options.asideImpl.runAsideScript) || runAsideScriptSafe;
    const ensure = options.noAutoStart ? async () => {} : aside.ensureAsideReady;
    const left = () => Math.max(0, RUN_BUDGET_MS - (Date.now() - started));
    let fail;
    // 다시 하면 안전 확인도 처음부터 다시 거친다. 비밀번호 칸이나 확인 창을 본 회차는 결과가 있으므로 다시 하지 않는다.
    for (let n = 1; n <= RUN_TRIES && (n === 1 || left() > SCRIPT_TIMEOUT_MS); n += 1) {
      try {
        await aside.waitAsideProfile(account, { waitMs: Math.min(PROFILE_WAIT_MS, left()), ensure, log });
      } catch (e) {
        log(`Aside 프로필 연결: ${e.message}`);
        fail = { status: 'error', step: e.code === 'ASIDE_PROFILE_OFFLINE' ? 'profile_offline' : 'daemon_offline', detail: e.message };
        break;
      }
      // Aside 기동 · 프로필 연결을 기다리는 동안 네이버 클립이 잠금을 잡았을 수 있다 — 실행 직전에 한 번 더 양보한다(GA2).
      if (clipAlive()) return await record('busy_clip');
      let run;
      try {
        run = await runScript({ accountId: account, scriptText, timeoutMs: SCRIPT_TIMEOUT_MS, env, platform: options.platform, asideBin: options.asideBin });
      } catch (e) {
        log(`Aside 실행 오류: ${e.message}`);
        return await record('error', { step: 'aside_run', detail: e.message });
      }
      const parsed = parseResult(run && run.stdout);
      // 탭을 열거나 첫 화면을 받다가 끊긴 것(아직 아무것도 누르지 않음)만 결과가 있어도 다시 한다.
      if (parsed && !(parsed.result === 'stopped_error' && (parsed.step === 'open' || parsed.step === 'navigate'))) {
        return await record(parsed.result, { step: parsed.step });
      }
      fail = parsed ? { status: parsed.result, step: parsed.step } : { status: 'error', step: failStep(run), detail: run && run.stderr };
      log(`${n}번째 시도가 끝나지 않았다: ${fail.step} ${failText(fail.detail)}`);
    }
    return await record(fail.status, fail);
  } finally {
    lock.풀기();
  }
}

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const val = () => { const v = argv[i + 1]; if (v === undefined || v.startsWith('--')) throw new Error(`${a} 다음에 값이 필요하다`); i += 1; return v; };
    if (a === '--드라이런') o.dryRun = true;
    else if (a === '--블로그') o.blogHost = val();
    else if (a === '--계정') o.account = val();
    else if (a === '--자동기동안함') o.noAutoStart = true;
    else if (a === '--무알림') o.noNotify = true;
    else if (a === '--json') o.json = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  return o;
}

if (require.main === module) {
  (async () => {
    let o;
    try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 2; return; }
    try {
      const r = await runTistoryKeepalive(o);
      console.log(o.json ? JSON.stringify(r) : `${r.status}${r.account ? ` (${r.account} · ${r.blogHost})` : ''}`);
      process.exitCode = r.exitCode;
    } catch (e) {
      console.error(`티스토리 세션 유지 오류: ${String(e.message).replace(/u(\d+):[A-Za-z0-9_-]+/g, 'u$1:****')}`);
      process.exitCode = 1;
    }
  })();
}

module.exports = {
  runTistoryKeepalive,
  buildKeepaliveAsideScript,
  resolveAsideAccount,
  resolveStaticAsideConfig,
  resolveCliAsideAccount,
  resolveCliAsideAccountAsync,
  runAsideScriptSafe,
  buildAsideSpawn,
  findAsideOnWindows,
  keepaliveMain,
  isNaverClipLockAlive,
  parseAsideProfiles,
  parseResult,
  readState,
  maskAccount,
  ACCOUNT_RE,
  RUN_BUDGET_MS,
  SCRIPT_TIMEOUT_MS,
  defaultStateDir,
  DEFAULT_BLOG,
};
