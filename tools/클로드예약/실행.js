#!/usr/bin/env node
'use strict';
/**
 * Windows 예약의 로컬 전용 단계와 일꾼에서 끝낼 수 있는 저장소 전용 단계를 구분한다.
 *
 *   node tools/클로드예약/실행.js <id> [--드라이런] [--지시문 <경로>] [--작업폴더 <경로>] [--무알림] [--건너뜀사전점검] [--json]
 *
 * 차례: id 화이트리스트(목록.json의 local-rotate) → 정지 파일(disabled.flag · disabled-<id>.flag 수동 · restored-<id>.flag 원복) →
 *   작업 OS 잠금(바쁘면 건너뜀) → 원본 지시문(--지시문 > <상태>/skills/<id>/SKILL.md 정본만, 공통 validateCanonicalSkill) + 앱 예약
 *   SKILL.md가 정지 스텁이거나 없는지(아니면 APP_NOT_STOPPED — 앱 예약과 이중 실행 방지) → [드라이런이면 여기서 순수 JSON — 상태 · 알림 ·
 *   폴더를 건드리지 않는다] → 0토큰 사전 점검(origin-board-next) → 동시 실행 그룹 슬롯(최대 45분, 절대 마감 안에서) →
 *   [2트랙(remoteSlotRange) 회차면 계정 여유 판정 — 짝 줄기가 돌고 빌릴 계정이 3개 미만이면 skipped_backpressure(origin_build_account_headroom),
 *    1개뿐이면 SYNK_ORIGIN_REMOTE_ENABLED=0(원격 위임 없이 직접 진행), 2개 이상이면 =1 · SYNK_REMOTE_ALLOWED_SLOT_RANGE=<범위>] →
 *   워크트리 생성 잠금(worktree-create.lock.sqlite, 생성 구간만) → 전용 워크트리(origin/master, wsched-<id>-<YYYYMMDD>-<HHmm>-<pid>,
 *   light는 --no-checkout + sparse-checkout으로 미디어를 풀지 않음, 실패하면 반쪽 폴더 · 가지 정리) + 가볍게 · 예약사본 들기 → 워커 직전 정지 파일 재확인 →
 *   오푸스워커(남은 몫이 1분 미만이면 띄우지 않음) → 예약사본 끝 → 깨끗할 때만 워크트리 지우기(fail-closed, --force 없음) → 상태 · 알림 · 로그 정리.
 * L0 편성(2026-12-10, 마스터 설계 2-2절 13~14번): 목록에 l0Runner(예: tools/단순편성실행.mjs)가 있는 작업은 드라이런 뒤 · 사전 점검과 슬롯 앞에서
 *   그 실행기를 공용 작업본에 대고 먼저 부른다(--작업 <id> --저장소 <공용 작업본> --json). 끝 코드 0 · 「완결: true」이면 워크트리도 워커도 없이
 *   l0_completed(0)로 끝낸다. 에스컬레이션(4) · 실행기 없음 · 깨진 출력은 그대로 워커 경로로 간다(Fail-Open, --건너뜀L0로 끌 수 있음).
 * 종료 코드: 성공 · 건너뜀 · 정지 0, 워커 실패는 그 코드, 전부 한도 3, 시간 초과 124, 인자 · 지시문 · 앱 미정지 문제 2.
 */
const fs = require('node:fs');
const { dropNodeModulesLink } = require('../lib/node-modules-link.cjs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { OS잠금 } = require('../lib/OS잠금.js');
const { 공용작업본 } = require('../lib/공용작업본.js');
const C = require('./lib/공통.js');
const 이해도연결 = require('../lib/이해도연결.js');
const 시험약화점검 = require('../lib/시험약화점검.js');

// remote_failed(12-12): 지휘관 워커는 0으로 끝났지만 원격 일꾼이 지시문을 받은 뒤 결과 없이 끝났다(서버 끊김 · 스팟 회수 등) — 만든 것이 없으니 실패로 센다.
const resume = require('./lib/이어올리기.js');
const FAIL_STATUSES = new Set(['failed', 'push_failed', 'all_limited', 'timeout', 'stub_or_missing', 'not_migrated', 'read_error', 'app_not_stopped', 'app_read_error', 'worktree_failed', 'remote_failed']);
const SKILL_ERROR_STATUS = { NOT_MIGRATED: 'not_migrated', STUB_OR_MISSING: 'stub_or_missing', READ_ERROR: 'read_error', APP_NOT_STOPPED: 'app_not_stopped', APP_READ_ERROR: 'app_read_error' };
const CLOSE_GRACE_MS = 5000;
const PRESERVED_KEEP = 10;
// 무시(.gitignore)된 것 가운데 지워도 잃지 않는 폴더 — 이 칸이 경로에 들면 확인하지 않는다.
const DISPOSABLE_DIRS = new Set(['.tmp', 'tmp', 'node_modules', '__pycache__', '.cache', 'dist', 'build', '.claude']);
// 지우면 잃는 결과물 꼴(영상 · 소리 · 그림 · 문서 · 묶음) — tools/예약사본.js 결과물꼴과 같다.
const RESULT_FILE_RE = /\.(mp4|mov|m4v|webm|mkv|avi|gif|wav|mp3|m4a|aac|flac|ogg|opus|png|jpe?g|webp|avif|heic|tiff?|bmp|svg|psd|pdf|pptx|docx|xlsx|hwpx?|zip)$/i;
const MARKETING_PREFIX = 'docs/마케팅/';
const ALERT_COOLDOWN_MS = 24 * 3600_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function defaultNotify(text, { silent = true } = {}) {
  const 텔레그램 = require('../lib/텔레그램보내기.js');
  return 텔레그램.보내기(텔레그램.기본대상, text, { silent });
}

/**
 * L0 실행기 stdout에서 판정 JSON을 찾는다(GF11) — 앞선 로그 줄이나 배열 원소는 집지 않는다.
 * 전체 stdout이 단일 JSON 객체이거나, 마지막 비어 있지 않은 줄 또는 끝에 닫힌 최상위 {...} 블록이 「판정」 칸을 가진 plain object일 때만 인정한다.
 */
function parseL0Verdict(stdout) {
  const text = String(stdout || '').trim();
  const asVerdict = (s) => {
    try {
      const j = JSON.parse(s);
      return j && typeof j === 'object' && !Array.isArray(j) && Object.getPrototypeOf(j) === Object.prototype && Object.prototype.hasOwnProperty.call(j, '판정') ? j : null;
    } catch { return null; }
  };
  if (!text) return null;
  const whole = asVerdict(text);
  if (whole) return whole;
  // GA8 — 끝이 '}'면 줄 머리(앞 공백 허용)의 '{'부터 끝까지가 판정 객체인 가장 바깥 블록을 찾는다(마지막 줄이 `"완결": true}`여도 된다)
  if (!text.endsWith('}')) return null;
  let startIdx = -1;
  let found = null;
  const re = /(^|\n)[ \t]*\{/g;
  for (let m; (m = re.exec(text));) {
    const at = m.index + m[0].length - 1;
    const j = asVerdict(text.slice(at));
    if (j) { startIdx = at; found = j; break; }
  }
  if (!found) return null;
  // GA74 — 앞선 로그 영역에 닫히지 않은 '[' · '{'가 남아 있으면 잘린 배열 · 객체의 원소이므로 최상위 판정이 아니다
  return unclosedContainer(text.slice(0, startIdx)) ? null : found;
}

/** 문자열(큰따옴표) 바깥 기준으로 닫히지 않은 [ · {가 남았는가. `[INFO] …` 같은 줄 안 태그는 닫히므로 걸리지 않는다. 남는 닫는 괄호는 무시한다. */
function unclosedContainer(prefix) {
  let brackets = 0;
  let braces = 0;
  for (const line of String(prefix).split(/\r?\n/)) {
    let inStr = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (inStr) {
        if (ch === '\\') i += 1;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '[') brackets += 1;
      else if (ch === ']') brackets = Math.max(0, brackets - 1);
      else if (ch === '{') braces += 1;
      else if (ch === '}') braces = Math.max(0, braces - 1);
    }
  }
  return brackets > 0 || braces > 0;
}

/**
 * L0 편성 판정 — 목록의 l0Runner를 부른다. 돌려줌: { ran, completed, verdict?, reason, diag?, base }. 실행기가 없거나(옛 작업본 · 시험) 실패하면 ran/completed 거짓.
 * workDir(--작업폴더)가 있으면 그 폴더를 기준으로 판정하고, 없으면 공용 작업본(mainRepo)이다.
 */
function runL0Gate({ task, repoRoot, mainRepo, workDir = null, nodeBin, env, spawnSyncImpl }) {
  if (!task || typeof task.l0Runner !== 'string' || !task.l0Runner) return { ran: false, completed: false, reason: 'no_l0_runner' };
  if (path.isAbsolute(task.l0Runner) || task.l0Runner.split(/[\\/]/).includes('..')) return { ran: false, completed: false, reason: 'bad_l0_runner_path' };
  const runner = path.join(repoRoot, task.l0Runner);
  if (!fs.existsSync(runner)) return { ran: false, completed: false, reason: 'l0_runner_missing' };
  const base = workDir ? path.resolve(workDir) : mainRepo;
  const r = runSync(spawnSyncImpl, nodeBin, [runner, '--작업', task.id, '--저장소', base, '--json'], { cwd: base, env, timeout: 120_000 });
  const verdict = parseL0Verdict(r.stdout);
  if (r.status === 0 && verdict && verdict.완결 === true && verdict.판정 === 'l0_completed') return { ran: true, completed: true, verdict, reason: verdict.까닭 || 'l0_completed', base };
  // 완결이 아니면 까닭과 진단 요약을 남긴다(타임아웃 · 예외 · 깨진 출력 · 에스컬레이션)
  const errText = r.error ? String(r.error.code || r.error.message || r.error) : '';
  const diag = [
    `종료 ${r.status === null ? (/ETIMEDOUT|timed out/i.test(errText) ? '타임아웃' : '없음') : r.status}`,
    errText ? `오류 ${errText.slice(0, 160)}` : null,
    !verdict ? '판정 JSON 없음' : null,
    String(r.stderr || '').trim() ? `stderr ${String(r.stderr).trim().split(/\r?\n/).slice(-3).join(' / ').slice(0, 300)}` : null,
  ].filter(Boolean).join(' · ');
  return { ran: true, completed: false, verdict, reason: verdict && verdict.까닭 ? verdict.까닭 : `l0 종료 ${r.status}`, diag, base };
}

function runSync(spawnSyncImpl, cmd, args, { cwd, env, timeout = 60_000, input } = {}) {
  try {
    const opts = { cwd, env: cmd === 'git' ? { ...env, LC_ALL: 'C' } : env, encoding: 'utf8', timeout, windowsHide: true, shell: false };
    if (input !== undefined) opts.input = input;
    const r = spawnSyncImpl(cmd, args, opts);
    return { status: r.status, stdout: String(r.stdout || ''), stderr: String(r.stderr || ''), error: r.error || null };
  } catch (error) {
    return { status: null, stdout: '', stderr: '', error };
  }
}

function killTree(child, { platform, spawnSyncImpl }) {
  if (!child || !child.pid) return () => {};
  if (platform === 'win32') {
    runSync(spawnSyncImpl, 'taskkill', ['/T', '/F', '/PID', String(child.pid)], { timeout: 30_000 });
    return () => {};
  }
  const send = (sig) => {
    try { process.kill(-child.pid, sig); } catch { try { child.kill(sig); } catch { /* 이미 끝남 */ } }
  };
  send('SIGTERM');
  const hard = setTimeout(() => send('SIGKILL'), 5000);
  const groupAlive = () => {
    try { process.kill(-child.pid, 0); return true; } catch (e) { return Boolean(e && e.code === 'EPERM'); }
  };
  // cancel(): 정상 종료 때만 부른다. 시간 초과로 끝났으면 settle()로 — 그룹이 아직 살아 있으면 5초 뒤 SIGKILL을 끝까지 보낸다.
  const cancel = () => clearTimeout(hard);
  cancel.settle = () => {
    if (groupAlive()) { if (typeof hard.ref === 'function') hard.ref(); } else clearTimeout(hard);
  };
  return cancel;
}

/** 워커를 띄워 출력은 로그로 흘리고 { code, timedOut }를 준다. */
function runWorker({ spawnImpl, spawnSyncImpl, nodeBin, args, cwd, env, timeoutMs, logStream, platform, closeGraceMs = CLOSE_GRACE_MS }) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawnImpl(nodeBin, args, {
        cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, shell: false, detached: platform !== 'win32',
      });
    } catch (e) {
      logStream.write(`[실행기] 워커를 띄우지 못함: ${e.message}\n`);
      resolve({ code: 127, timedOut: false });
      return;
    }
    let timedOut = false;
    let done = false;
    let cancelHard = () => {};
    let exitTimer = null;
    child.stdout?.on('data', (d) => logStream.write(d));
    child.stderr?.on('data', (d) => logStream.write(d));
    const timer = setTimeout(() => {
      timedOut = true;
      logStream.write(`\n[실행기] 시간 한도 ${Math.round(timeoutMs / 1000)}초 초과 — 프로세스 트리를 끈다\n`);
      cancelHard = killTree(child, { platform, spawnSyncImpl });
    }, timeoutMs);
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (exitTimer) clearTimeout(exitTimer);
      // 시간 초과로 끝났으면 손자 프로세스가 남았을 수 있어 그룹 SIGKILL을 취소하지 않는다(GA12).
      if (timedOut) { if (typeof cancelHard.settle === 'function') cancelHard.settle(); } else cancelHard();
      resolve({ code: timedOut ? 124 : code, timedOut });
    };
    child.on('error', (e) => { logStream.write(`[실행기] 워커 오류: ${e.message}\n`); finish(127); });
    child.on('close', (code) => finish(code ?? 1));
    // 워커는 끝났는데 손자 프로세스가 출력 파이프를 쥐고 있으면 close가 오지 않는다(CB8) — 5초 뒤 파이프를 끊고 확정한다.
    child.on('exit', (code) => {
      if (done) return;
      exitTimer = setTimeout(() => {
        if (done) return;
        logStream.write(`[실행기] 워커가 끝났는데 출력 파이프가 ${Math.round(closeGraceMs / 1000)}초 안에 닫히지 않아 끊는다(손자 프로세스)\n`);
        try { child.stdout?.destroy(); } catch { /* 이미 닫힘 */ }
        try { child.stderr?.destroy(); } catch { /* 이미 닫힘 */ }
        finish(code ?? 1);
      }, closeGraceMs);
    });
  });
}

/**
 * 시간 한도(GB13 · CB1) — 바깥 숨김실행.py 한도 = (timeoutMin + 60)분(예약설치.ps1, 슬롯 기다림 45분 + 정리 몫 15분).
 * 시작 시각 기준 절대 마감(hardDeadlineMs) 안에서 슬롯 기다림은 정리 몫(14분 — cleanupWorktree 명령 한도 합계 13분보다 크게)과
 * 최소 워커 몫(1분)을 남기고, 워커 한도는 timeoutMin과 「마감 - 지금 - 정리 몫」 중 작은 쪽이다. 1분도 안 남으면 0(워커를 띄우지 않는다).
 */
const OUTER_EXTRA_MIN = 60;
const CLEANUP_RESERVE_MS = 14 * 60_000;
const MIN_WORKER_MS = 60_000;
/**
 * 워커 앞뒤 단계(사본 준비, 끝난 뒤 상태 읽기와 끝맺음)의 명령 한도 — 평소 몫(baseMs)은 늘 주고, 마감까지 시간이 남으면(spareMs) 여섯 배까지 더 기다린다.
 * 붐비는 PC에서는 같은 명령이 몇 배 걸린다. 시간이 남는데 평소 몫에서 끊으면 일을 다 올린 회차도 실패로 적힌다(12-25 02:30 구현 회차, 「끝」이 5분에 끊김).
 * 정말 멈춘 명령은 여섯 배에서 끊고, 남은 시간이 정리 몫뿐이면 평소 몫 그대로라 절대 마감은 넘지 않는다.
 */
const STEP_STRETCH = 6;
function stepLimitMs(baseMs, spareMs) {
  return baseMs + Math.max(0, Math.min(baseMs * (STEP_STRETCH - 1), Math.floor(spareMs)));
}
/** 단계가 어떻게 끝났는지 한 줄 — 시한에 끊긴 것과 걸린 시간을 함께 적는다. */
const stepResult = (r, startedAt) => `종료 ${r.status}${r.error ? `(${r.error.code || r.error.message})` : ''} · ${Math.round((Date.now() - startedAt) / 1000)}초`;
function hardDeadlineOf(task, startMs, outerLimitMs) {
  return startMs + (outerLimitMs ?? (task.timeoutMin + OUTER_EXTRA_MIN) * 60_000);
}
function workerBudgetMs(task, hardDeadlineMs, nowMs) {
  const left = hardDeadlineMs - nowMs - CLEANUP_RESERVE_MS - resume.PUSH_MS;
  if (left < MIN_WORKER_MS) return 0;
  return Math.min(task.timeoutMin * 60_000, left);
}
/**
 * 계정 임대 대기(오푸스워커 SYNK_OPUS_LEASE_WAIT_SEC, 기본 300초) — 다른 회차가 계정을 쥐고 있을 때 작업 예산 안에서 더 기다린다
 * (2026-12-08 06:42 synk-sns-final-check가 예산 90분 중 5분만 기다리고 종료 1). 예산의 1/4(300~900초), 예산이 10분 미만이면 1/3.
 */
function leaseWaitSecForBudget(budgetMs) {
  const sec = Math.floor((Number(budgetMs) || 0) / 1000);
  if (!(sec > 0)) return 0;
  if (sec < 600) return Math.max(0, Math.floor(sec / 3));
  return Math.min(900, Math.max(300, Math.floor(sec / 4)));
}
/**
 * 워커에 넘길 env — 호출자가 SYNK_OPUS_LEASE_WAIT_SEC를 이미 정했거나 시험 안(NODE_TEST_CONTEXT)이면 그대로 둔다.
 * Windows 환경 변수는 대소문자를 가리지 않으므로 win32에서는 두 이름을 대소문자 무시로 찾고, 새 값을 넣을 때는
 * 대소문자만 다른 빈 키를 지워 SYNK_OPUS_LEASE_WAIT_SEC 하나만 남긴다(소문자 키가 대문자 키에 덮이지 않게).
 */
function workerEnvWithLeaseWait(env, budgetMs, { platform = process.platform } = {}) {
  const win = platform === 'win32';
  const 같은키 = (name) => Object.keys(env).filter((k) => (win ? k.toUpperCase() === name : k === name));
  const 값있음 = (v) => v !== undefined && v !== null && String(v).trim() !== '';
  if (같은키('NODE_TEST_CONTEXT').some((k) => env[k])) return env;
  const 대기키 = 같은키('SYNK_OPUS_LEASE_WAIT_SEC');
  const 값있는키 = 대기키.filter((k) => 값있음(env[k]));
  if (값있는키.length > 0) {
    if (대기키.length === 1) return env;
    // Windows 대소문자 충돌 키(예: 빈 SYNK_OPUS_LEASE_WAIT_SEC + synk_opus_lease_wait_sec=0)는 자식이 어느 쪽을 읽을지 모르니
    // 값 있는 마지막 키 하나로 정규화한다(r2 GA3).
    const 정규 = { ...env };
    for (const k of 대기키) delete 정규[k];
    정규.SYNK_OPUS_LEASE_WAIT_SEC = String(env[값있는키[값있는키.length - 1]]).trim();
    return 정규;
  }
  const 새 = { ...env };
  for (const k of 대기키) delete 새[k];
  새.SYNK_OPUS_LEASE_WAIT_SEC = String(leaseWaitSecForBudget(budgetMs));
  return 새;
}
function slotWaitBudgetMs(slotWaitMs, hardDeadlineMs, nowMs) {
  return Math.min(slotWaitMs, Math.max(0, hardDeadlineMs - nowMs - CLEANUP_RESERVE_MS - resume.PUSH_MS - MIN_WORKER_MS));
}

/**
 * 워크트리 만들기(2026-12-07 첫 실운영 장애) — 추적 파일 7만 5천여 개를 Windows NVMe + Defender에서 풀면 단독으로도 10분을 넘겼다.
 * 체크아웃 한도는 30분과 「마감 - 지금 - 정리 몫 - 최소 워커 몫」 중 작은 쪽(바닥 60초)이고, 여러 예약이 한꺼번에 풀며 디스크를
 * 다투지 않도록 worktree-create.lock.sqlite로 fetch · 이름 정하기 · worktree add(· light 체크아웃) 구간만 차례로 돈다(최대 25분 기다림).
 */
const WORKTREE_ADD_TIMEOUT_MS = 1_800_000;
const WORKTREE_LOCK_WAIT_MS = 25 * 60_000;
const WORKTREE_LOCK_POLL_MS = 1000;
// git-publish-core.cjs를 읽지 못할 때만 쓰는 기본값 — 그쪽 가볍게뺄 · 가볍게미디어와 같게 둔다.
const LIGHT_DEFAULT_EXCLUDE = ['docs/캐릭터', 'docs/홍보물', 'docs/라디오'];
const LIGHT_DEFAULT_MEDIA = { 폴더: 'docs/마케팅', 확장자: ['wav', 'png', 'jpg', 'jpeg', 'webp', 'mp3', 'm4a', 'mp4', 'mov'] };

/** light 워크트리의 non-cone sparse 무늬 — git-publish-core.cjs의 가볍게()와 같은 무늬(대소문자 무시 확장자). */
function buildLightSparsePatterns() {
  let 뺄 = LIGHT_DEFAULT_EXCLUDE;
  let 미디어 = LIGHT_DEFAULT_MEDIA;
  try {
    const core = require('../lib/git-publish-core.cjs');
    if (Array.isArray(core.가볍게뺄) && core.가볍게뺄.every((x) => typeof x === 'string' && x)) 뺄 = core.가볍게뺄;
    if (core.가볍게미디어 && typeof core.가볍게미디어.폴더 === 'string' && core.가볍게미디어.폴더
      && Array.isArray(core.가볍게미디어.확장자) && core.가볍게미디어.확장자.every((x) => typeof x === 'string' && x)) 미디어 = core.가볍게미디어;
  } catch { /* 기본값으로 간다 */ }
  return ['/*', ...뺄.map((p) => `!/${p}/`), ...미디어.확장자.map((e) => `!/${미디어.폴더}/**/*.${e.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)}`)];
}

/** 워크트리 생성 잠금을 pollMs 간격으로 잡는다(최대 waitMs). 못 잡으면 null. */
async function acquireWorktreeCreateLock({ stateDir, waitMs, pollMs = WORKTREE_LOCK_POLL_MS, nowMs }) {
  const file = path.join(stateDir, 'locks', 'worktree-create.lock.sqlite');
  const until = nowMs() + Math.max(0, waitMs);
  for (;;) {
    const lock = OS잠금(file, { 기다림ms: 0 });
    if (!lock.busy) return lock;
    if (nowMs() >= until) return null;
    await sleep(Math.max(10, Math.min(pollMs, until - nowMs())));
  }
}

/**
 * worktree_failed 때 이번 회차가 반쯤 만든 워크트리 폴더 · 가지만 거둔다(fail-closed).
 * 폴더는 이번에 처음 생긴 것(!existedBefore) · wtRoot 바로 아래 · wsched- 이름 · 링크 아님일 때만, 가지는 이번에 처음 만든
 * (!branchTakenBefore) wsched/ 가지일 때만 지운다. 명령 한도 합계 remove 180초 + unlock 30초 + prune 30초 + show-ref 30초 + branch -D 30초.
 */
function cleanupFailedWorktree({ wt, mainRepo, wtRoot, existedBefore, branchTakenBefore, env, spawnSyncImpl, say = () => {} }) {
  const out = { dirRemoved: false, branchRemoved: false, skippedDir: null, skippedBranch: null };
  const isLink = () => { try { return fs.lstatSync(wt.dir).isSymbolicLink(); } catch { return false; } };
  let dirSafe = false;
  try { dirSafe = !existedBefore && C.isDirectChild(wtRoot, wt.dir) && path.basename(wt.dir).startsWith('wsched-'); } catch { dirSafe = false; }
  if (!dirSafe) {
    out.skippedDir = existedBefore ? 'existed_before' : 'unsafe_path';
  } else if (fs.existsSync(wt.dir) && (isLink() || !dropNodeModulesLink(wt.dir))) {
    out.skippedDir = 'symlink';
  } else {
    if (fs.existsSync(wt.dir)) {
      // 끊긴 worktree add는 .git/worktrees/<이름>/locked(initializing)를 남긴다 — --force 한 번으로는 거절되고 prune도 건너뛰어 가지까지 묶인다.
      const rm = runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'worktree', 'remove', '--force', '--force', wt.dir], { env, timeout: 180_000 });
      if (rm.status !== 0) say(`반쪽 워크트리 worktree remove 실패(종료 ${rm.status}): ${rm.stderr.trim()}`);
      if (fs.existsSync(wt.dir) && !isLink()) {
        try { fs.rmSync(wt.dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch (e) { say(`반쪽 워크트리 폴더 지우기 실패: ${e.message}`); }
      }
    }
    out.dirRemoved = !fs.existsSync(wt.dir);
    // 폴더만 지우고 등록이 잠긴 채 남았으면 prune이 건너뛴다 — 이번 회차 경로의 잠금만 풀고 거둔다.
    if (out.dirRemoved) runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'worktree', 'unlock', wt.dir], { env, timeout: 30_000 });
    runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'worktree', 'prune'], { env, timeout: 30_000 });
  }
  if (branchTakenBefore) {
    out.skippedBranch = 'taken_before';
  } else if (!String(wt.branch || '').startsWith('wsched/')) {
    out.skippedBranch = 'unsafe_name';
  } else {
    const has = runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'show-ref', '--verify', '--quiet', `refs/heads/${wt.branch}`], { env, timeout: 30_000 }).status === 0;
    if (has) {
      const del = runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'branch', '-D', wt.branch], { env, timeout: 30_000 });
      out.branchRemoved = del.status === 0;
      if (del.status !== 0) say(`반쪽 가지 ${wt.branch} 지우기 실패(종료 ${del.status}): ${del.stderr.trim()}`);
    } else out.branchRemoved = true;
  }
  say(`반쪽 워크트리 정리: 폴더 ${out.dirRemoved ? '지움' : `남김(${out.skippedDir || '지우기 실패'})`} · 가지 ${out.branchRemoved ? '지움' : `남김(${out.skippedBranch || '지우기 실패'})`} → ${path.basename(wt.dir)}`);
  return out;
}

/**
 * 데워 둔 사본(2026-12-09 판본 회차 세 번 연속 worktree_failed) — 디스크를 다투는 밤 · 낮에는 추적 파일 7만 9천 개 전체 체크아웃이
 * 30분 한도를 넘겨(어젯밤 22:10 · 오늘 11:11 · 22:10, 절반쯤에서 끊김) 판본을 하나도 못 만들었다. reuseWorktree가 켜진 full 예약은
 * wsched-<id>-warm 하나를 회차 사이에 남겨 두고, 다음 회차는 origin/master로 바뀐 파일만 맞춰(checkout -B) 다시 쓴다.
 */
function warmWorktreeOf(id, wtRoot) {
  return { dir: path.join(wtRoot, `wsched-${id}-warm`), branch: `wsched/${id}-warm`, warm: true };
}

/**
 * 데운 사본을 origin/master로 맞춘다 — { ok, reason }. 하나라도 어긋나면 손대지 않고 ok: false(fail-closed, 새 사본으로 간다):
 * 자리(wtRoot 바로 아래 · wsched- 이름 · 링크 아님) · 그 폴더가 제 워크트리 · 미커밋 없음 · origin에 없는 커밋 없음 · 확인 안 된 무시 결과물 없음.
 * 앞 회차 「끝」이 docs/마케팅 git 밖 파일을 공용 작업본에 넘긴 뒤에만 남기므로 마케팅 무시 파일은 넘긴 것으로 본다(들기가 옛 판을 공용 판으로 맞춘다).
 */
function refreshWarmWorktree({ warm, mainRepo, wtRoot, env, spawnSyncImpl, checkoutTimeoutMs, say = () => {} }) {
  const no = (reason) => ({ ok: false, reason });
  try {
    if (!C.isDirectChild(wtRoot, warm.dir) || !path.basename(warm.dir).startsWith('wsched-') || fs.lstatSync(warm.dir).isSymbolicLink()) return no('unsafe_path');
  } catch { return no('unsafe_path'); }
  const top = runSync(spawnSyncImpl, 'git', ['-C', warm.dir, 'rev-parse', '--show-toplevel'], { env, timeout: 30_000 });
  const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  if (top.status !== 0 || !top.stdout.trim() || !same(top.stdout.trim(), warm.dir)) return no('not_worktree');
  const f = runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'fetch', 'origin', 'master'], { env, timeout: 120_000 });
  if (f.status !== 0) say(`git fetch 실패(종료 ${f.status}) — 로컬 origin/master로 맞춘다`);
  const st = runSync(spawnSyncImpl, 'git', ['-C', warm.dir, 'status', '--porcelain'], { env, timeout: 300_000 });
  if (st.status !== 0) return no('status_failed');
  if (st.stdout.trim() !== '') return no('dirty');
  const ahead = runSync(spawnSyncImpl, 'git', ['-C', warm.dir, 'rev-list', '--count', 'origin/master..HEAD'], { env, timeout: 30_000 });
  if (ahead.status !== 0 || ahead.stdout.trim() !== '0') return no('unpushed');
  const ign = runSync(spawnSyncImpl, 'git', ['-C', warm.dir, 'status', '--porcelain', '--ignored=matching', '-z'], { env, timeout: 300_000 });
  const unchecked = ign.status === 0 ? uncheckedIgnored(warm.dir, ign.stdout, { marketingHandled: true }) : null;
  if (!Array.isArray(unchecked)) return no('ignored_status_failed');
  if (unchecked.length) return no(`unchecked_ignored:${unchecked.slice(0, 3).join(',')}`);
  const co = runSync(spawnSyncImpl, 'git', ['-C', warm.dir, 'checkout', '-B', warm.branch, 'origin/master'], { env, timeout: checkoutTimeoutMs });
  if (co.status !== 0) return no(`checkout_failed:${co.status}${co.error ? `:${co.error.code || co.error.message}` : ''}`);
  const head = runSync(spawnSyncImpl, 'git', ['-C', warm.dir, 'rev-parse', 'HEAD'], { env, timeout: 30_000 });
  const om = runSync(spawnSyncImpl, 'git', ['-C', warm.dir, 'rev-parse', 'origin/master'], { env, timeout: 30_000 });
  if (head.status !== 0 || om.status !== 0 || head.stdout.trim() !== om.stdout.trim()) return no('head_mismatch');
  return { ok: true, reason: null };
}

/** 걸린 정지 파일 이름(전체 > 수동 > 원복) 또는 null — task에 skillFrom이 있으면 공용 원본 id(예: origin-build)의 정지 파일도 본다(P3-1). */
function readFlagState(stateDir, id, task = null) {
  return C.getDisabledState(stateDir, id, task).reason;
}

/**
 * 원본 지시문 — --지시문이 없으면 정본 <상태>/skills/<id>/SKILL.md만 읽는다(C.validateCanonicalSkill). 앱 예약 폴더의 원본은 지시문으로 쓰지 않는다.
 * 정본이 없고 앱 쪽이 아직 원본이면 NOT_MIGRATED, 그 밖에 없거나 비었거나 정지 스텁이면 STUB_OR_MISSING, 정본 읽기 오류는 READ_ERROR.
 * 정본이 멀쩡해도 앱 SKILL.md가 남아 있고 정지 스텁이 아니면 APP_NOT_STOPPED(앱 예약과 이중 실행), ENOENT 밖 읽기 오류면 APP_READ_ERROR(GB3).
 */
/** 앱 예약 SKILL.md가 정지 스텁이거나 없는지 — { appActive, appError }(ENOENT 밖 읽기 오류는 appError) */
function appSkillState(appTasksDir, id) {
  let app = null;
  let appError = null;
  try { app = fs.readFileSync(C.assertSafeChildPath(appTasksDir, [id, 'SKILL.md']), 'utf8'); } catch (e) {
    if (!e || e.code !== 'ENOENT') appError = e;
  }
  return { appError, appActive: app !== null && app.trim() !== '' && !C.isStoppedStub(app) };
}

function readSkill({ promptPath, stateDir, appTasksDir, id, skillId = id }) {
  // skillFrom(origin-build 2트랙)이면 정본은 그 id의 것을 함께 쓰고, 앱 예약은 두 id 모두 정지돼 있어야 한다(이중 실행 방지).
  const appIds = [...new Set([id, skillId])];
  const appState = () => {
    for (const x of appIds) {
      const a = appSkillState(appTasksDir, x);
      if (a.appError || a.appActive) return a;
    }
    return { appError: null, appActive: false };
  };
  if (promptPath) {
    const p = path.resolve(promptPath);
    let text;
    try { text = fs.readFileSync(p, 'utf8'); } catch { return { error: 'STUB_OR_MISSING', source: p }; }
    if (C.isStoppedStub(text) || !text.trim()) return { error: 'STUB_OR_MISSING', source: p };
    // --지시문으로 돌아도 앱 예약이 살아 있으면 이중 실행이다(GA2 · GB4 · CA6).
    const a = appState();
    if (a.appError) return { error: 'APP_READ_ERROR', source: p, detail: String(a.appError.message || a.appError) };
    if (a.appActive) return { error: 'APP_NOT_STOPPED', source: p };
    return { text, source: p };
  }
  let canon;
  try { canon = C.assertSafeChildPath(path.join(stateDir, 'skills'), [skillId, 'SKILL.md']); } catch { return { error: 'STUB_OR_MISSING', source: null }; }
  const v = C.validateCanonicalSkill(canon);
  const { appActive, appError } = appState();
  if (!v.ok) {
    if (v.error === 'NOT_MIGRATED') return { error: appActive ? 'NOT_MIGRATED' : 'STUB_OR_MISSING', source: null };
    return { error: v.error, source: canon, detail: v.detail };
  }
  if (appError) return { error: 'APP_READ_ERROR', source: canon, detail: String(appError.message || appError) };
  if (appActive) return { error: 'APP_NOT_STOPPED', source: canon };
  return { text: v.raw, source: canon };
}

/** 그룹 슬롯 중 빈 것 하나를 잡는다(5초 간격 재시도, 최대 waitMs). */
async function acquireSlot({ stateDir, group, slots, waitMs, pollMs, nowMs }) {
  const until = nowMs() + waitMs;
  for (;;) {
    for (let i = 0; i < slots; i += 1) {
      const lock = OS잠금(path.join(stateDir, 'locks', `group-${group}-slot-${i}.lock.sqlite`), { 기다림ms: 0 });
      if (!lock.busy) return { lock, slot: i };
    }
    if (nowMs() >= until) return null;
    await sleep(Math.max(10, Math.min(pollMs, until - nowMs())));
  }
}

/** 보존 워크트리 목록 — 디스크에 남은 것만, 중복 없이, 최신 10개. 다음 정상 회차가 옛 보존 경로를 지우지(잊지) 않는다. */
function mergePreserved(t, latest, existsImpl = fs.existsSync) {
  const list = [];
  const prev = Array.isArray(t.preservedWorktrees) ? t.preservedWorktrees : [];
  for (const p of [...prev, t.preservedWorktree, latest]) {
    if (typeof p !== 'string' || !p) continue;
    if (!existsImpl(p)) continue;
    const i = list.indexOf(p);
    if (i >= 0) list.splice(i, 1);
    list.push(p);
  }
  const kept = list.slice(-PRESERVED_KEEP);
  t.preservedWorktrees = kept;
  t.preservedWorktree = latest || kept[kept.length - 1] || null;
}

/**
 * 상태를 적고, 알림이 필요한지만 판정한다(쿨다운 시각은 아직 쓰지 않는다 — 발송이 성공한 뒤 maybeNotify가 쓴다).
 * 쿨다운은 「전부 한도」(lastAllLimitedAlertAt)와 「연속 실패」(lastFailAlertAt)를 따로 센다. 성공 회차는 연속 실패만 0으로 하고 쿨다운은 남긴다.
 */
function recordResult(stateDir, id, { status, exitCode, nowIso, logFile, preservedWorktree, noNotify, slotAcquired, testWeakening, remoteLost, round }) {
  let alert = null;
  updateTaskState(stateDir, id, nowIso, (t) => {
    t.lastRunAt = nowIso;
    t.lastExitCode = exitCode;
    t.lastStatus = status;
    resume.update(t, round);
    if (logFile !== undefined) t.lastLogFile = logFile;
    // 원격 결과 유실 — 마지막 원격 종료 코드와 중간 결과 자리(있으면)만 남긴다.
    if (remoteLost && typeof remoteLost === 'object') {
      t.lastRemoteLost = { at: nowIso, exitCode: Number.isInteger(remoteLost.exitCode) ? remoteLost.exitCode : null,
        checkpoint: typeof remoteLost.checkpoint === 'string' ? remoteLost.checkpoint : null, checkpointFiles: Number(remoteLost.checkpointFiles) || 0 };
    }
    if (preservedWorktree !== undefined) mergePreserved(t, preservedWorktree);
    // GA9 — 시험 약화 · 점검 잘림 이력을 상태 파일에 남긴다(요약만).
    if (testWeakening && typeof testWeakening === 'object') {
      t.lastTestWeakening = { at: nowIso, weakened: testWeakening.weakened === true, truncated: testWeakening.truncated === true, count: Number(testWeakening.count) || 0 };
    }
    if (status === 'skipped_slot_busy') t.consecutiveSlotSkips = (Number(t.consecutiveSlotSkips) || 0) + 1;
    else if (slotAcquired) t.consecutiveSlotSkips = 0;
    if ('lastAlertAt' in t) {
      // 옛 판(공용 쿨다운) — 둘로 나눈다
      if (t.lastAlertAt && !t.lastFailAlertAt) t.lastFailAlertAt = t.lastAlertAt;
      delete t.lastAlertAt;
    }
    if (status === 'ok' || status === 'timeout_pushed' || status === 'l0_completed') {
      t.lastSuccessAt = nowIso;
      t.consecutiveFailures = 0;
    } else if (FAIL_STATUSES.has(status)) {
      t.consecutiveFailures = (Number(t.consecutiveFailures) || 0) + 1;
      t.lastFailExitCode = exitCode;
      t.lastFailAt = nowIso;
      const kind = status === 'all_limited' ? 'all_limited' : 'fail';
      const due = exitCode === 3 || status === 'all_limited' || t.consecutiveFailures >= 2;
      const last = Date.parse(kind === 'all_limited' ? t.lastAllLimitedAlertAt : t.lastFailAlertAt);
      const cooled = !Number.isFinite(last) || Date.parse(nowIso) - last >= ALERT_COOLDOWN_MS;
      if (due && cooled && !noNotify) alert = { kind, consecutiveFailures: t.consecutiveFailures };
    }
  });
  return alert;
}

function updateTaskState(stateDir, id, nowIso, fn) {
  return C.updateState(stateDir, (state) => {
    const t = state.tasks[id] && typeof state.tasks[id] === 'object' ? state.tasks[id] : {};
    fn(t);
    state.tasks[id] = t;
  }, { nowIso });
}

function alertText(id, status, exitCode, n, logFile) {
  const why = status === 'all_limited'
    ? 'Claude 구독 계정이 모두 한도라 이번 회차를 돌리지 못했어요'
    : status === 'remote_failed'
      ? `원격 서버에 맡긴 일이 결과 없이 끊긴 회차가 ${n}번 이어졌어요(받아 둔 중간 결과가 있으면 로그에 자리가 있어요)`
      : `${n}번 연속으로 실패했어요(마지막 종료 코드 ${exitCode})`;
  return [
    `[SYNK 클로드 예약] ${id}`,
    why,
    logFile ? `로그: ${path.basename(logFile)}` : '',
    `잠시 끄려면 node tools/클로드예약/이관.js --끄기 ${id}`,
  ].filter(Boolean).join('\n');
}

/**
 * 원격 일꾼 보고(remote-report-*.jsonl, tools/원격오푸스워커.js의 예약보고쓰기) 판정 — 지시문을 보낸 원격 실행 가운데 마지막 것이
 * 0이 아닌 코드로 끝났으면 유실이다. 뒤에 같은 회차의 원격 실행이 성공했으면 유실이 아니다.
 * 파일이 없거나 못 읽으면 null(판정하지 않는다 — 예전처럼 워커 종료 코드만 본다). 깨진 줄은 건너뛴다.
 */
function readRemoteReport(file, readImpl = fs.readFileSync) {
  let text;
  try { text = readImpl(file, 'utf8'); } catch { return null; }
  const rows = [];
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { const v = JSON.parse(line); if (v && typeof v === 'object' && !Array.isArray(v)) rows.push(v); } catch { /* 깨진 줄 */ }
  }
  const sent = rows.filter((x) => x.dispatched === true);
  if (!sent.length) return { dispatchedCount: 0, lost: false, last: null };
  const last = sent[sent.length - 1];
  return { dispatchedCount: sent.length, lost: last.exitCode !== 0, last };
}

/** `예약사본.js 끝 --json` 출력에서 결과 객체를 꺼낸다. JSON이 없으면 null — 이때는 지우지 않는다(fail-closed). */
function parseEndJson(stdout) {
  const t = String(stdout || '').trim();
  if (!t) return null;
  const tryParse = (x) => { try { const v = JSON.parse(x); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } };
  const whole = tryParse(t);
  if (whole) return whole;
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  return a >= 0 && b > a ? tryParse(t.slice(a, b + 1)) : null;
}

/** 폴더 안(링크는 건너뜀)에 결과물 꼴 파일이 있는지 — 너무 많으면 확인 못 한 것으로 본다(fail-closed). */
function dirHasResultFile(dir, limit = 20000) {
  let seen = 0;
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    let entries;
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { return true; }
    for (const e of entries) {
      seen += 1;
      if (seen > limit) return true;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) { if (!DISPOSABLE_DIRS.has(e.name)) stack.push(path.join(cur, e.name)); continue; }
      if (RESULT_FILE_RE.test(e.name)) return true;
    }
  }
  return false;
}

/**
 * `git status --porcelain --ignored=matching -z`의 무시 항목 가운데 지우면 잃는 결과물 — 버려도 되는 폴더(.tmp · node_modules 등)와
 * 예약사본 끝이 넘겼거나 버림 처리한 docs/마케팅 파일(marketingHandled)은 뺀다.
 */
function uncheckedIgnored(wtDir, porcelainZ, { marketingHandled }) {
  const out = [];
  for (const rec of String(porcelainZ || '').split('\0')) {
    if (!rec.startsWith('!! ')) continue;
    const rel = rec.slice(3);
    const clean = rel.replace(/\/+$/, '');
    if (!clean) continue;
    if (clean.split('/').some((seg) => DISPOSABLE_DIRS.has(seg))) continue;
    if (marketingHandled && (`${clean}/`.startsWith(MARKETING_PREFIX))) continue;
    const abs = path.join(wtDir, ...clean.split('/'));
    let st;
    try { st = fs.lstatSync(abs); } catch { continue; }
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory() ? dirHasResultFile(abs) : RESULT_FILE_RE.test(clean)) out.push(rel);
  }
  return out;
}

/** docs/마케팅/ 아래 무시된 파일의 (경로 → 크기:mtime) — 무시된 폴더는 안까지 걷는다(GB1 · GA3). */
function marketingSnapshot(wtDir, porcelainZ) {
  const snap = new Map();
  for (const rec of String(porcelainZ || '').split('\0')) {
    if (!rec.startsWith('!! ')) continue;
    const top = rec.slice(3).replace(/\/+$/, '');
    if (!`${top}/`.startsWith(MARKETING_PREFIX)) continue;
    const stack = [top];
    while (stack.length) {
      const rel = stack.pop();
      let st;
      try { st = fs.lstatSync(path.join(wtDir, ...rel.split('/'))); } catch { continue; }
      if (st.isDirectory() && !st.isSymbolicLink()) {
        try { for (const n of fs.readdirSync(path.join(wtDir, ...rel.split('/')))) stack.push(`${rel}/${n}`); } catch { snap.set(rel, 'unreadable'); }
      } else snap.set(rel, `${st.size}:${st.mtimeMs}`);
    }
  }
  return snap;
}

/**
 * 직접 만든 워크트리를 끝내고, 조건이 모두 참일 때만 지운다. 아니면 경로를 남긴다.
 * 일반 사본은 최대 820초. 대여 사본은 remove 대신 detach하므로 status를 앞뒤 두 번으로 합쳐 각 110초를 준다.
 * 끝 300 + status 110 × 2 + fetch 90 + rev-parse 5 + rev-list 15 × 2 + detach 120 + update-ref 30 = 795초 < 정리 몫 14분.
 * 이 수는 평소 몫이고, 정리 몫을 뺀 뒤에도 마감까지 시간이 남으면(spareMs) 단계마다 더 기다린다(stepLimitMs).
 * 「끝」 직후 docs/마케팅/ 무시 파일 스냅샷을 떠 두고, 지우기 직전 새 파일이나 크기 · mtime이 바뀐 파일이 있으면 남긴다(GB1 · GA3).
 * 가지는 rev-list로 검증한 커밋(verifiedSha)일 때만 update-ref -d로 지운다 — 그 뒤 커밋이 쌓였으면 git이 거절한다(GB2).
 * 「끝」 JSON이 없거나(null) 「지워도 됨」 · 남은것 0건이 아니면 지우지 않는다. 지우기 직전에 status를 한 번 더 보고, `git worktree remove`는
 * --force 없이 부른다 — 그 사이 수정 · 추적 안 된 파일이 생기면 git이 거절해 파일이 남는다(TOCTOU, GB1 · GB2 · GA3 · CA4 · CB2).
 */
function cleanupWorktree({ wt, mainRepo, wtRoot, nodeBin, env, spawnSyncImpl, logStream, spareMs = () => 0 }) {
  const say = (s) => logStream.write(`[실행기] ${s}\n`);
  const limit = (baseMs) => stepLimitMs(baseMs, spareMs());
  const endAt = Date.now();
  const end = runSync(spawnSyncImpl, nodeBin, [path.join('tools', '예약사본.js'), '끝', '--실행', '--json'], { cwd: wt.dir, env, timeout: limit(300_000) });
  say(`예약사본 끝: ${stepResult(end, endAt)}`);
  if (end.stdout) logStream.write(end.stdout.length > 20000 ? `${end.stdout.slice(0, 20000)}\n…(줄임)\n` : end.stdout);
  if (end.stderr) logStream.write(end.stderr);
  const mkArgs = ['-C', wt.dir, 'status', '--porcelain', '--ignored=matching', '-z', '--', MARKETING_PREFIX];
  // 대여 사본은 한 번 읽은 같은 목록에서 미커밋, 무시 결과물, 마케팅 스냅샷을 모두 확인한다.
  // 긴 대기 중에 생긴 변경을 놓치지 않도록 fetch와 커밋 검사를 사이에 두고 마지막에 다시 읽는다.
  const poolStatus = (stage) => {
    const r = runSync(spawnSyncImpl, 'git', ['-C', wt.dir, 'status', '--porcelain=v1', '--ignored=matching', '--untracked-files=normal', '-z'], { env, timeout: limit(110_000) });
    if (r.status !== 0 || r.error || (r.stdout && !r.stdout.endsWith('\0'))) {
      say(`대여 사본 ${stage} 상태 확인 실패: ${r.error?.code || r.status || '불완전한 출력'}`);
      return { status: null, stdout: '' };
    }
    return r;
  };
  const mk0 = wt.poolLease ? poolStatus('첫') : runSync(spawnSyncImpl, 'git', mkArgs, { env, timeout: limit(10_000) });
  const mkSnap = mk0.status === 0 ? marketingSnapshot(wt.dir, mk0.stdout) : null;
  const endJson = parseEndJson(end.stdout);
  const endOk = end.status === 0 && Boolean(endJson) && typeof endJson === 'object'
    && endJson.결과 === '지워도 됨' && Array.isArray(endJson.남은것) && endJson.남은것.length === 0;
  const fetch = runSync(spawnSyncImpl, 'git', ['-C', wt.dir, 'fetch', 'origin', 'master'], { env, timeout: limit(90_000) });
  const st = wt.poolLease ? mk0 : runSync(spawnSyncImpl, 'git', ['-C', wt.dir, 'status', '--porcelain'], { env, timeout: limit(15_000) });
  const ign = wt.poolLease ? mk0 : runSync(spawnSyncImpl, 'git', ['-C', wt.dir, 'status', '--porcelain', '--ignored=matching', '-z'], { env, timeout: limit(15_000) });
  const ahead = runSync(spawnSyncImpl, 'git', ['-C', wt.dir, 'rev-list', '--count', 'origin/master..HEAD'], { env, timeout: limit(15_000) });
  const sha = runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'rev-parse', '--verify', `refs/heads/${wt.branch}`], { env, timeout: limit(5_000) });
  const verifiedSha = sha.status === 0 && /^[0-9a-f]{40,64}$/.test(sha.stdout.trim()) ? sha.stdout.trim() : null;
  const aheadBranch = verifiedSha
    ? runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'rev-list', '--count', `origin/master..${verifiedSha}`], { env, timeout: limit(15_000) })
    : { status: null, stdout: '' };
  let safePath = false;
  try {
    safePath = fs.lstatSync(wt.dir).isDirectory() && (wt.poolLease
      ? wt.dir === wt.poolLease.slotDir && fs.readFileSync(wt.poolLease.markerFile + '.preserve', 'utf8') === wt.poolLease.token
      // 대여 자리의 보존 사본은 보존 자리 바로 아래 풀 이름일 때만 지운다. 대여 자리(slot-N) 자체는 지우지 않는다.
      : wt.pool ? wt.pool === 'preserved' && resume.preservedPathOk(wt)
        : C.isDirectChild(wtRoot, wt.dir) && path.basename(wt.dir).startsWith('wsched-'));
  } catch { safePath = false; }
  const unchecked = ign.status === 0 ? uncheckedIgnored(wt.dir, ign.stdout, { marketingHandled: endOk }) : null;
  const checks = {
    endOk,
    fetched: fetch.status === 0,
    clean: st.status === 0 && (wt.poolLease ? st.stdout.split('\0').every(rec => !rec || rec.startsWith('!! ')) : st.stdout.trim() === ''),
    noUncheckedIgnored: Array.isArray(unchecked) && unchecked.length === 0,
    pushed: ahead.status === 0 && ahead.stdout.trim() === '0' && aheadBranch.status === 0 && aheadBranch.stdout.trim() === '0',
    safePath,
  };
  if (!Object.values(checks).every(Boolean)) {
    if (unchecked && unchecked.length) say(`확인 안 된 무시 결과물: ${unchecked.slice(0, 10).join(', ')}${unchecked.length > 10 ? ` 외 ${unchecked.length - 10}건` : ''}`);
    say(`워크트리를 지우지 않고 남긴다: ${JSON.stringify(checks)} → ${wt.dir}`);
    return { removed: false, preserved: wt.dir, checks, unchecked };
  }
  // 지우기 직전 재확인 — 수정 · 추적 안 된 파일이나 확인 안 된 무시 결과물이 새로 생겼으면 남긴다.
  const again = wt.poolLease ? poolStatus('마지막') : runSync(spawnSyncImpl, 'git', ['-C', wt.dir, 'status', '--porcelain=v1', '--ignored=matching', '-z'], { env, timeout: limit(15_000) });
  const againRecs = again.status === 0 ? String(again.stdout || '').split('\0').filter(Boolean) : null;
  const againDirty = againRecs === null || againRecs.some((rec) => !rec.startsWith('!! '));
  const againUnchecked = again.status === 0 ? uncheckedIgnored(wt.dir, again.stdout, { marketingHandled: endOk }) : null;
  const mk1 = wt.poolLease ? again : runSync(spawnSyncImpl, 'git', mkArgs, { env, timeout: limit(10_000) });
  const mkNow = mk1.status === 0 ? marketingSnapshot(wt.dir, mk1.stdout) : null;
  const mkSame = Boolean(mkSnap && mkNow) && [...mkNow].every(([k, v]) => mkSnap.get(k) === v);
  if (againDirty || !Array.isArray(againUnchecked) || againUnchecked.length || !mkSame) {
    const late = { ...checks, recheckClean: !againDirty, recheckNoUncheckedIgnored: Array.isArray(againUnchecked) && againUnchecked.length === 0, recheckMarketingSame: mkSame };
    say(`지우기 직전 재확인에서 새 변경을 찾아 남긴다: ${JSON.stringify(late)} → ${wt.dir}`);
    return { removed: false, preserved: wt.dir, checks: late, unchecked: againUnchecked };
  }
  // 데운 사본은 깨끗이 끝났을 때 지우지 않고 다음 회차를 위해 남긴다(링크는 「끝」이 이미 끊었고 다음 「들기」가 다시 잇는다).
  if (wt.poolLease) {
    const detach = runSync(spawnSyncImpl, 'git', ['-C', wt.dir, 'checkout', '--detach'], { env, timeout: limit(120_000) });
    if (detach.status !== 0) return { removed: false, preserved: wt.dir, checks };
    const del = runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'update-ref', '-d', 'refs/heads/' + wt.branch, verifiedSha], { env, timeout: limit(30_000) });
    if (del.status !== 0) return { removed: false, preserved: wt.dir, checks };
    return { removed: false, preserved: null, kept: wt.dir, checks };
  }
  if (wt.warm) {
    say(`데운 사본으로 남긴다(다음 회차가 바뀐 파일만 맞춰 다시 쓴다): ${path.basename(wt.dir)}`);
    return { removed: false, preserved: null, kept: wt.dir, checks };
  }
  // --force 없음: git이 수정 · 추적 안 된 파일이 있으면 거절한다(무시된 파일만 있으면 지운다).
  if (!dropNodeModulesLink(wt.dir)) return { removed: false, preserved: wt.dir, checks };
  const rm = runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'worktree', 'remove', wt.dir], { env, timeout: limit(300_000) });
  if (rm.status !== 0) {
    say(`worktree remove 실패(종료 ${rm.status}) → 남긴다: ${rm.stderr.trim()}`);
    return { removed: false, preserved: wt.dir, checks };
  }
  const del = runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'update-ref', '-d', `refs/heads/${wt.branch}`, verifiedSha], { env, timeout: limit(30_000) });
  if (del.status !== 0) say(`가지 ${wt.branch}가 검증한 커밋 ${verifiedSha.slice(0, 12)}에서 바뀌어 지우지 않고 남긴다: ${del.stderr.trim()}`);
  say(`워크트리 정리 완료: ${path.basename(wt.dir)}`);
  return { removed: true, preserved: null, checks, branchKept: del.status !== 0 };
}

function closeStream(stream) {
  return new Promise((resolve) => { if (!stream) resolve(); else stream.end(resolve); });
}

async function runScheduledTask(o = {}) {
  const baseEnv = o.env || process.env;
  const platform = o.platform || process.platform;
  const nowDate = () => (o.nowImpl ? new Date(o.nowImpl()) : new Date());
  const nowMs = () => nowDate().getTime();
  const spawnImpl = o.spawnImpl || spawn;
  const spawnSyncImpl = o.spawnSyncImpl || spawnSync;
  const notifyImpl = o.notifyImpl || defaultNotify;
  const nodeBin = o.nodeBin || process.execPath;
  const repoRoot = path.resolve(o.repoRoot || path.join(__dirname, '..', '..'));
  const mainRepo = path.resolve(o.mainRepo || 공용작업본(repoRoot));
  const defaultWtRoot = baseEnv.SYNK_CLAUDE_SCHED_WT_ROOT
    || (platform === 'win32' && fs.existsSync('D:/SYNK-worktrees/SYNK-appsscript')
      ? 'D:/SYNK-worktrees/SYNK-appsscript'
      : path.join(mainRepo, '.claude', 'worktrees'));
  const wtRoot = path.resolve(o.wtRoot || defaultWtRoot);
  const stateDir = path.resolve(o.stateDir || C.defaultStateDir(baseEnv, platform));
  const appTasksDir = path.resolve(o.appTasksDir || C.defaultAppTasksDir(baseEnv));
  const slotWaitMs = o.slotWaitMs ?? 45 * 60_000;
  const slotPollMs = o.slotPollMs ?? 5000;
  const catalog = o.catalog || C.loadCatalog(o.catalogPath);

  const found = C.findRotateTask(catalog, o.id);
  if (found.error) return { id: o.id, status: found.error.toLowerCase(), exitCode: 2 };
  const task = found.task;
  const neon = task.model === C.NEON_MODEL;
  const id = task.id;
  const startMs = nowMs();
  const startIso = new Date(startMs).toISOString();
  const hardDeadlineMs = hardDeadlineOf(task, startMs, o.outerLimitMs);
  const dryRun = Boolean(o.dryRun);
  let slotAcquired = false;
  const round = {};
  let previousAttempts = [];
  // 드라이런은 어느 분기에서도 상태 · 알림 · 폴더를 건드리지 않고 순수 JSON만 준다(GB12 · CB3).
  const finish = (status, exitCode, extra = {}) => {
    if (dryRun) return { id, status, exitCode, dryRun: true, ...extra };
    const alert = recordResult(stateDir, id, { status, exitCode, nowIso: nowDate().toISOString(), noNotify: o.noNotify, slotAcquired, round, ...extra });
    return { id, status, exitCode, alert, ...extra };
  };

  const flag = readFlagState(stateDir, id, task);
  if (flag) return finish('disabled', 0, { flag });

  // 드라이런은 잠금 파일이 이미 있을 때만 잠가 본다(새 폴더 · 파일을 만들지 않는다).
  const taskLockFile = path.join(stateDir, 'locks', `task-${id}.lock.sqlite`);
  let taskLock = null;
  if (!dryRun || fs.existsSync(taskLockFile)) {
    taskLock = OS잠금(taskLockFile, { 기다림ms: 0 });
    if (taskLock.busy) return finish('skipped_busy', 0);
  }

  let slot = null;
  let logStream = null;
  let promptFile = null;
  let remoteReport = null;
  let poolLease = null;
  let releaseWarmWorktree;
  try {
    const skill = readSkill({ promptPath: o.promptPath, stateDir, appTasksDir, id, skillId: C.skillIdOf(task) });
    if (skill.error) {
      const status = SKILL_ERROR_STATUS[skill.error] || 'stub_or_missing';
      const r = finish(status, 2);
      if (!dryRun) await maybeNotify(r, null);
      return { ...r, error: skill.error };
    }

    const group = task.concurrencyGroup;
    const slots = catalog.concurrencyGroups[group];
    if (dryRun) {
      const preview = buildAdapterPrompt(task, skill.text, o.workDir || '<wsched 워크트리>', startIso);
      return {
        id, status: 'dry_run', exitCode: 0,
        plan: {
          id, model: task.model, worktree: task.worktree, concurrencyGroup: group, groupSlots: slots,
          timeoutMin: task.timeoutMin, precheck: task.precheck || null, l0Runner: task.l0Runner || null,
          track: task.track || null, remoteSlotRange: task.remoteSlotRange || null, remoteTimeoutSec: task.remoteTimeoutSec || null, skillId: C.skillIdOf(task),
          skillSource: skill.source, skillBytes: Buffer.byteLength(skill.text), promptBytes: Buffer.byteLength(preview),
          taskLock: taskLock ? 'acquired' : 'not_checked', stateDir, workDir: o.workDir ? path.resolve(o.workDir) : null,
          outerLimitMin: Math.round((hardDeadlineMs - startMs) / 60_000),
        },
      };
    }

    if (o.workDir) {
      let ok = false;
      try { ok = fs.statSync(o.workDir).isDirectory(); } catch { ok = false; }
      if (!ok) return { id, status: 'bad_workdir', exitCode: 2 };
    }

    const d = nowDate();
    const sp = C.stampParts(d);
    const logsDir = path.join(stateDir, 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const logFile = path.join(logsDir, `${id}_${sp.ymd}_${sp.hm}.log`);
    logStream = fs.createWriteStream(logFile, { flags: 'a' });
    const say = (s) => logStream.write(`[실행기] ${s}\n`);
    // 앞 단계는 워커의 최소 몫과 올리기 · 정리 몫을, 뒤 단계는 정리 몫을 남긴 나머지를 더 기다리는 데 쓴다(stepLimitMs).
    const spareBefore = () => hardDeadlineMs - nowMs() - CLEANUP_RESERVE_MS - resume.PUSH_MS - MIN_WORKER_MS;
    const spareAfter = () => hardDeadlineMs - nowMs() - CLEANUP_RESERVE_MS;
    // 워커가 끝난 뒤의 git 읽기만 더 기다린다 — 여기서 못 읽으면 다 올린 일도 「확인 못 함」이 된다. 시작 때는 못 읽어도 그 사본을 다음으로 미룰 뿐이다.
    let workerDone = false;
    const recovery = resume.resumeTools({ id, wtRoot, mainRepo, repoRoot, nodeBin, now: nowMs, say,
      run: (cmd, args, timeout, cwd) => runSync(spawnSyncImpl, cmd, args, { cwd, timeout: workerDone && cmd === 'git' ? stepLimitMs(timeout, spareAfter()) : timeout, env: baseEnv }) });
    if (!o.workDir && !scheduledRoute(task, skill.text, { env: baseEnv }).remote) {
      const { left, first, failed, unknown } = recovery.find(C.readState(stateDir)?.tasks?.[id]);
      round.failed = failed; round.unknown = unknown;
      round.left = left.map(x => x.info);
      if (first) {
        round.before = recovery.push(first.wt, first.info, hardDeadlineMs - nowMs() - CLEANUP_RESERVE_MS - MIN_WORKER_MS);
        if (round.before.ok) {
          const old = cleanupWorktree({ wt: first.wt, mainRepo, wtRoot, nodeBin, env: baseEnv, spawnSyncImpl, logStream, spareMs: spareBefore });
          round.left = round.left.filter(x => !resume.sameCopy(x, first.wt));
          const rest = old.preserved && recovery.inspect(first.wt);
          if (rest) round.left.push(rest);
        }
      }
      const handed = new Set(resume.heldWork(round).map(x => x.dir));
      if (round.before && !round.before.ok) handed.add(first.wt.dir);
      previousAttempts = left.filter(x => handed.has(x.wt.dir)).map(x => x.wt);
    }
    const precheckNotes = [];
    // L0 편성 — 결정론 판정만으로 끝나는 회차는 슬롯 · 워크트리 · 워커를 건너뛴다(exit 124 근절). 판정이 워커를 원하면 그대로 이어 간다.
    // --작업폴더가 있으면 그 폴더 기준으로 판정한다. 워커로 넘어가면 까닭 · 진단을 실행 기록에 남긴다.
    if (task.l0Runner && !o.skipL0) {
      const 분류시작=Date.now();
      const l0 = runL0Gate({ task, repoRoot, mainRepo, workDir: o.workDir || null, nodeBin, env: baseEnv, spawnSyncImpl });
      if (l0.completed) {
        const result=finish('l0_completed', 0, { l0: { 판정: l0.verdict.판정, 까닭: l0.reason } });
        try{require('../lib/판단효율.js').기록({업무:'예약편성',대상:1,규칙:1,생략:1,판단ms:Date.now()-분류시작});}catch{}
        return result;
      }
      if (l0.ran) precheckNotes.push(`L0 편성 워커로 넘김 · ${l0.verdict && l0.verdict.판정 ? `판정 ${l0.verdict.판정} · ` : ''}까닭 ${l0.reason}${l0.diag ? ` · 진단 ${l0.diag}` : ''}`);
      else if (l0.reason && l0.reason !== 'no_l0_runner') precheckNotes.push(`L0 편성 건너뜀 · ${l0.reason}`);
    }

    let ledger = null;
    let comprehensionBrief = '';
    if (task.precheck === 'origin-board-next' && !o.skipPrecheck) {
      // 뺀 장 가운데 만드는중 · 검수중이 있으면 이어서 끝낼 일이 있어 건너뛰지 않는다. JSON이 깨졌거나 비0 종료면 그냥 돈다(GB6).
      // 줄기(track)가 있는 2트랙 회차는 그 줄기 장만 보고(--줄기 shift|enter), ALL 25% 상한을 넘는 ALL 장은 뺀다(--강제상한 · 회차 안내와 같다).
      const boardArgs = [path.join(mainRepo, 'tools', '오리진판.js'), '다음', '--수', '1', ...(task.track ? ['--줄기', task.track, '--강제상한'] : []), '--원격', '--json'];
      const r = runSync(spawnSyncImpl, nodeBin, boardArgs, { cwd: mainRepo, env: baseEnv, timeout: 30_000 });
      let j = null;
      try { j = r.status === 0 ? JSON.parse(r.stdout) : null; } catch { j = null; }
      const hasInFlight = Boolean(j && Array.isArray(j.뺀것) && j.뺀것.some((x) => x && (x.상태 === '만드는중' || x.상태 === '검수중')));
      if (j && Array.isArray(j.장) && j.장.length === 0 && Array.isArray(j.뺀것) && !hasInFlight) return finish('skipped_no_work', 0);
      // 착수 전 이해도 검문(SYNK CORTEX 트랙 1) — 첫 장이 차단 대상이면 슬롯 · 워크트리 · 워커 없이 0토큰으로 끝낸다.
      // 정형 스펙 장 · enforce는 기준 미달도 차단, 구식 장은 권고, 검문 오류 · 장 파일 문제는 Fail-Open이다(tools/lib/이해도연결.js).
      // A1 · GA1 — 뺀 장에 만드는중 · 검수중이 있어도 예외가 없다: 워커를 띄우면 막힌 첫 장을 집어 실행할 수 있다.
      // --수 1은 그대로 둔다: 워커가 판에서 장을 스스로 고르므로 실행기가 뒤 후보를 더 봐도 워커가 만들 장은 바뀌지 않는다.
      const firstCardId = j && Array.isArray(j.장) && j.장[0] && typeof j.장[0] === 'object' ? j.장[0].id : null;
      if (firstCardId) {
        const comprehension = 이해도연결.inspectBoardCard({ mainRepo, cardId: firstCardId, nodeBin, env: baseEnv, spawnSyncImpl, enforce: task.comprehensionGate === 'enforce' });
        if (comprehension.hardBlocked === true) return finish('skipped_comprehension_blocked', 0, { comprehension });
        if (comprehension.ran === true) {
          precheckNotes.push(comprehension.summaryLine);
          comprehensionBrief = 이해도연결.formatComprehensionBrief(comprehension);
        } else if (comprehension.warning) precheckNotes.push(`이해도 검문 건너뜀(Fail-Open) · ${firstCardId} · ${comprehension.warning}`);
      }
      // 0토큰 자원 장부의 build_pause — 실제로 읽고 판정한 것(verified)만 막는다. 장부를 못 읽으면 경고만 남기고 그대로 돈다(권고는 fail-open).
      const res = neon ? {} : checkResourceBackpressure({ spawnSyncImpl, nodeBin, repoRoot, env: baseEnv });
      ledger = res.ledger || null;
      if (res.pause) return finish('skipped_backpressure', 0, { backpressure: res.reason });
      if (res.warning) precheckNotes.push(res.warning);
    }

    slot = await acquireSlot({ stateDir, group, slots, waitMs: slotWaitBudgetMs(slotWaitMs, hardDeadlineMs, nowMs()), pollMs: slotPollMs, nowMs });
    if (!slot) return finish('skipped_slot_busy', 0);
    slotAcquired = true;
    // 슬롯을 기다리는 사이 정지 파일이 생겼으면 워크트리 · 예약사본 들기 전에 끝낸다(GB5).
    const slotFlag = readFlagState(stateDir, id, task);
    if (slotFlag) return finish('disabled', 0, { flag: slotFlag });

    // 2트랙 회차의 계정 여유(P1-18) — 지휘관(로컬 워커) 1 + 원격 워커 1 = 계정 2개가 필요하다. 짝 줄기가 이미 돌면 그 몫 2개를 빼앗지 않는다.
    let remoteEnabled = !neon;
    let headroomNote = null;
    if (!neon && task.remoteSlotRange) {
      // 슬롯을 얻은 지금 시점의 장부를 반드시 새로 읽는다(검수 r4 병합 P1-4): 슬롯 대기 전 precheck에서 캐시한 ledger는
      // 그사이 다른 회차가 계정을 빌렸거나 짝 줄기가 떠 실시간 가용 계정 수와 어긋날 수 있다.
      // 새로 읽은 장부의 확인된 build_pause도 곧바로 따른다(검수 r5 P1-7): 슬롯을 기다리는 사이 전 계정이 소진됐으면 워커를 띄우지 않는다.
      const postSlotRes = checkResourceBackpressure({ spawnSyncImpl, nodeBin, repoRoot, env: baseEnv });
      ledger = postSlotRes.ledger || null;
      if (postSlotRes.pause) return finish('skipped_backpressure', 0, { backpressure: postSlotRes.reason });
      if (postSlotRes.warning) precheckNotes.push(postSlotRes.warning);
      const h = decideAccountHeadroom({ ledger, activeSiblings: countActiveSiblings({ stateDir, group, slots, mySlot: slot.slot }), mySlot: slot.slot });
      if (h.skip) return finish('skipped_backpressure', 0, { backpressure: h.why, reason: 'origin_build_account_headroom' });
      remoteEnabled = h.remoteEnabled;
      headroomNote = h.why;
    }

    say(`${startIso} ${id} 시작 · 모델 ${task.model} · 그룹 ${group} 슬롯 ${slot.slot}${task.track ? ` · 줄기 ${task.track}` : ''}`);
    for (const n of precheckNotes) say(n);
    if (headroomNote) say(headroomNote);

    const env = { ...baseEnv };
    if (task.worktree === 'full') env.SYNK_LIGHT_OFF = '1';
    else delete env.SYNK_LIGHT_OFF;
    // 2트랙 회차의 줄기 · 원격 슬롯 범위 · 원격 시간 한도를 얇은 지휘관 워커(과 그 안의 원격오푸스워커)에 넘긴다. 없는 작업은 부모 값을 물려주지 않는다.
    // SYNK_REMOTE_ALLOWED_SLOT_RANGE는 원격 워커가 그 밖의 --슬롯 · --슬롯범위를 거절하는 강제 상한이다(P1-15). SYNK_ORIGIN_REMOTE_ENABLED는 계정 여유 판정(P1-18).
    for (const [k, v] of [['SYNK_ORIGIN_TRACK', task.track], ['SYNK_REMOTE_SLOT_RANGE', task.remoteSlotRange], ['SYNK_REMOTE_TIMEOUT_SEC', task.remoteTimeoutSec],
      ['SYNK_REMOTE_ALLOWED_SLOT_RANGE', task.remoteSlotRange], ['SYNK_ORIGIN_REMOTE_ENABLED', task.remoteSlotRange ? (remoteEnabled ? '1' : '0') : undefined]]) {
      if (v === undefined || v === null || v === '') delete env[k];
      else env[k] = String(v);
    }
    // 원격 보고 자리는 이 회차가 워커를 띄울 때만 새로 준다 — 부모 값을 물려주지 않는다.
    delete env.SYNK_SCHED_REMOTE_REPORT;
    delete env.SYNK_SCHED_READ_ONLY;

    let wt = null;
    let workDir = o.workDir ? path.resolve(o.workDir) : null;
    if (!workDir) {
      const budgetLeft = () => hardDeadlineMs - nowMs() - CLEANUP_RESERVE_MS - resume.PUSH_MS;
      const exhausted = async () => {
        say(`절대 마감까지 남은 몫이 정리 몫(${CLEANUP_RESERVE_MS / 60_000}분) + 1분보다 적어 워크트리를 만들지 않는다`);
        await closeStream(logStream); logStream = null;
        return finish('skipped_budget_exhausted', 0, { logFile });
      };
      if (budgetLeft() < MIN_WORKER_MS) return await exhausted();
      // 명시적으로 지정한 전용 사본 자리는 종전의 이름과 수명 규칙을 유지한다.
      const usePool = o.useWarmPool ?? (!o.wtRoot || Boolean(o.poolDir));
      const off = (env.SYNK_WARM_POOL ?? process.env.SYNK_WARM_POOL) === 'off';
      let poolExhausted = false;
      if (usePool && !off) {
        const pool = await import('../lib/따뜻한사본풀.mjs');
        releaseWarmWorktree = pool.releaseWarmWorktree;
        const gitBudget = () => Math.max(5_000, budgetLeft() - MIN_WORKER_MS);
        const fetch = runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'fetch', 'origin', 'master'], { env, timeout: Math.min(120_000, gitBudget()) });
        if (fetch.status !== 0) say('git fetch 실패로 로컬 origin/master를 쓴다');
        if (budgetLeft() < MIN_WORKER_MS) return await exhausted();
        const fallback = (why, detail) => { poolExhausted = true; say('일회성 사본으로 진행한다 (' + String(detail || why).slice(0, 300) + ')'); return null; };
        try {
          poolLease = pool.acquireWarmWorktree({
            repoRoot: mainRepo, poolDir: o.poolDir, env, targetCommit: 'origin/master', fetchRemote: null,
            timeoutMs: gitBudget(),
            holderId: 'wsched/' + id, reconnectNodeModules: false, lightSparse: task.worktree === 'light', onFallback: fallback,
          });
        } catch (e) { fallback(e.message || e.code); }
        if (budgetLeft() < MIN_WORKER_MS) return await exhausted();
        if (poolLease) {
          if (poolLease.preservedWorktree) say('이전 회차 보존 사본 ' + poolLease.preservedWorktree);
          const { slotDir: dir, token, markerFile, targetSha } = poolLease;
          const branch = 'wsched/' + id + '-' + token;
          // 비정상 종료나 미반영 결과가 남으면 다음 대여가 이 슬롯을 초기화하지 않는다.
          fs.writeFileSync(markerFile + '.preserve', token, { flag: 'wx' });
          const co = runSync(spawnSyncImpl, 'git', ['-C', dir, 'checkout', '-b', branch, targetSha], { env, timeout: Math.min(120_000, gitBudget()) });
          if (co.status === 0) {
            wt = { dir, branch, warm: true, poolLease };
            say('격리 슬롯 ' + poolLease.slot + ' 준비 ' + poolLease.elapsedMs + 'ms');
          } else {
            releaseWarmWorktree(poolLease, { reset: false, reservation: {} });
            poolLease = null;
            fallback('checkout');
          }
        }
      }
      // 데운 사본이 있으면 바뀐 파일만 맞춰 다시 쓴다. 없으면 이번 회차가 그 이름으로 만들고, 어긋나 있으면 손대지 않고 새로 푼다.
      let warmFresh = null;
      if (!wt && !poolExhausted && task.worktree === 'full' && task.reuseWorktree) {
        const warm = warmWorktreeOf(id, wtRoot);
        if (fs.existsSync(warm.dir)) {
          const warmCoMs = Math.min(WORKTREE_ADD_TIMEOUT_MS, Math.max(60_000, budgetLeft() - MIN_WORKER_MS));
          const r = refreshWarmWorktree({ warm, mainRepo, wtRoot, env, spawnSyncImpl, checkoutTimeoutMs: warmCoMs, say });
          if (r.ok) { wt = warm; say(`데운 사본을 origin/master로 맞춰 다시 쓴다: ${path.basename(warm.dir)}`); }
          else say(`데운 사본을 쓰지 않고 새로 푼다(${r.reason}) — 그 폴더는 건드리지 않는다: ${warm.dir}`);
        } else warmFresh = warm;
      }
      if (!wt) {
      // 여러 예약이 한꺼번에 체크아웃하며 디스크를 다투지 않도록 생성 구간만 차례로 돈다. 대기도 절대 마감 안에 묶는다.
      const lockWaitCap = o.worktreeLockWaitMs ?? WORKTREE_LOCK_WAIT_MS;
      const lockWaitMs = Math.min(lockWaitCap, Math.max(0, hardDeadlineMs - nowMs() - CLEANUP_RESERVE_MS - resume.PUSH_MS - MIN_WORKER_MS));
      let wtCreateLock = await acquireWorktreeCreateLock({ stateDir, waitMs: lockWaitMs, pollMs: o.worktreeLockPollMs ?? WORKTREE_LOCK_POLL_MS, nowMs });
      try {
        // 마감에 묶여 대기가 끝났으면 남은 몫이 꼭 1분일 수 있다 — 그때도 만들지 않는다(경계값에서 잠금 없이 만들지 않게).
        if (budgetLeft() < MIN_WORKER_MS || (!wtCreateLock && lockWaitMs < lockWaitCap)) return await exhausted();
        if (!wtCreateLock) say('워크트리 생성 잠금 대기 한도 초과 — 잠금 없이 진행');
        // 잠금을 기다리는 사이 정지 파일이 생겼으면 워크트리를 만들지 않는다.
        // task를 함께 넘겨 공용 정지 파일(disabled-origin-build.flag 등)도 본다(검수 r4 병합 P1-5).
        const lockFlag = readFlagState(stateDir, id, task);
        if (lockFlag) {
          wtCreateLock?.풀기(); wtCreateLock = null;
          say(`워크트리 생성 잠금 뒤 정지 파일 발견(${lockFlag}) — 워크트리를 만들지 않는다`);
          await closeStream(logStream); logStream = null;
          return finish('disabled', 0, { flag: lockFlag, logFile });
        }
        const f = usePool && !off ? { status: 0 } : runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'fetch', 'origin', 'master'], { env, timeout: 120_000 });
        if (f.status !== 0) say(`git fetch 실패(종료 ${f.status}) — 로컬 origin/master로 간다`);
        fs.mkdirSync(wtRoot, { recursive: true });
        // 남겨 둔 워크트리 · 가지와 이름이 겹치면 꼬리 번호를 붙인다. 50번 모두 겹치면 남의 것을 건드리지 않고 멈춘다(fail-closed).
        let existedBefore = false;
        let branchTakenBefore = false;
        const warmBranchTaken = warmFresh
          && runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'show-ref', '--verify', '--quiet', `refs/heads/${warmFresh.branch}`], { env }).status === 0;
        if (warmFresh && !warmBranchTaken && !fs.existsSync(warmFresh.dir)) wt = warmFresh;
        else if (warmFresh) say(`데운 사본 가지 ${warmFresh.branch}가 폴더 없이 남아 있어 이번에는 시각 이름으로 푼다`);
        if (!wt) for (let n = 1; n <= 50; n += 1) {
          const tail = n === 1 ? '' : `-${n}`;
          wt = {
            dir: path.join(wtRoot, `wsched-${id}-${sp.ymd}-${sp.hm}-${process.pid}${tail}`),
            branch: `wsched/${id}-${sp.md}-${sp.hm}-${process.pid}${tail}`,
          };
          const branchTaken = runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'show-ref', '--verify', '--quiet', `refs/heads/${wt.branch}`], { env }).status === 0;
          existedBefore = fs.existsSync(wt.dir);
          branchTakenBefore = branchTaken;
          if (!existedBefore && !branchTakenBefore) break;
        }
        const failWorktree = async (msg, { cleanup }) => {
          say(msg);
          if (cleanup) cleanupFailedWorktree({ wt, mainRepo, wtRoot, existedBefore, branchTakenBefore, env, spawnSyncImpl, say });
          wtCreateLock?.풀기(); wtCreateLock = null;
          await closeStream(logStream); logStream = null;
          const r = finish('worktree_failed', 1, { logFile });
          await maybeNotify(r, logFile);
          return r;
        };
        if (existedBefore || branchTakenBefore) {
          return await failWorktree(`워크트리 이름이 50번 모두 겹쳐 만들지 않는다(기존 폴더 · 가지는 건드리지 않음): ${wt.dir}`, { cleanup: false });
        }
        // 본 게시 회차에서 전용 사본을 새로 푸는 경우만 대용량 미디어 복사 여유를 준다.
        const checkoutCap = id === 'synk-daily-publish' && task.worktree === 'full' ? 45 * 60_000 : WORKTREE_ADD_TIMEOUT_MS;
        const checkoutTimeoutMs = o.worktreeAddTimeoutMs !== undefined
          ? o.worktreeAddTimeoutMs
          : Math.min(checkoutCap, Math.max(60_000, hardDeadlineMs - nowMs() - CLEANUP_RESERVE_MS - resume.PUSH_MS - MIN_WORKER_MS));
        const fullAddArgs = ['-C', mainRepo, 'worktree', 'add', '-b', wt.branch, wt.dir, 'origin/master'];
        const failText = (what, r) => `${what}(종료 ${r.status}${r.error ? ` · ${r.error.code || r.error.message}` : ''}): ${r.stderr.trim()}`;
        if (task.worktree === 'light') {
          // light는 미디어를 아예 풀지 않는다 — --no-checkout 뒤 이 워크트리에만(config.worktree) sparse 무늬를 걸고 체크아웃한다.
          const wcGet = () => runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'config', '--bool', '--get', 'extensions.worktreeConfig'], { env, timeout: 30_000 });
          let wcOn = wcGet().stdout.trim() === 'true';
          if (!wcOn) {
            const set = runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'config', 'extensions.worktreeConfig', 'true'], { env, timeout: 30_000 });
            wcOn = set.status === 0 && wcGet().stdout.trim() === 'true';
          }
          if (wcOn) {
            const add = runSync(spawnSyncImpl, 'git', ['-C', mainRepo, 'worktree', 'add', '--no-checkout', '-b', wt.branch, wt.dir, 'origin/master'], { env, timeout: Math.min(120_000, checkoutTimeoutMs) });
            if (add.status !== 0) return await failWorktree(failText('워크트리를 만들지 못함(--no-checkout)', add), { cleanup: true });
            const patterns = buildLightSparsePatterns();
            const sparse = runSync(spawnSyncImpl, 'git', ['-C', wt.dir, 'sparse-checkout', 'set', '--no-cone', '--stdin'], { env, timeout: 60_000, input: `${patterns.join('\n')}\n` });
            if (sparse.status !== 0) say(`${failText('sparse-checkout set 실패', sparse)} — 전체 체크아웃으로 간다`);
            else say(`sparse-checkout: 무늬 ${patterns.length}개`);
            const co = runSync(spawnSyncImpl, 'git', ['-C', wt.dir, 'checkout', 'HEAD'], { env, timeout: checkoutTimeoutMs });
            if (co.status !== 0) return await failWorktree(failText(`체크아웃 실패(한도 ${Math.round(checkoutTimeoutMs / 1000)}초)`, co), { cleanup: true });
          } else {
            say('extensions.worktreeConfig를 켤 수 없어 공유 설정을 건드리지 않고 전체 체크아웃으로 간다');
            const add = runSync(spawnSyncImpl, 'git', fullAddArgs, { env, timeout: checkoutTimeoutMs });
            if (add.status !== 0) return await failWorktree(failText(`워크트리를 만들지 못함(한도 ${Math.round(checkoutTimeoutMs / 1000)}초)`, add), { cleanup: true });
          }
        } else {
          const add = runSync(spawnSyncImpl, 'git', fullAddArgs, { env, timeout: checkoutTimeoutMs });
          if (add.status !== 0) return await failWorktree(failText(`워크트리를 만들지 못함(한도 ${Math.round(checkoutTimeoutMs / 1000)}초)`, add), { cleanup: true });
        }
      } finally {
        wtCreateLock?.풀기();
      }
      }
      workDir = wt.dir;
      if (task.worktree === 'light') {
        const lightAt = Date.now();
        const l = runSync(spawnSyncImpl, nodeBin, [path.join('tools', '바로올리기.js'), '가볍게', '--실행'], { cwd: workDir, env, timeout: stepLimitMs(90_000, spareBefore()) });
        say(`가볍게: ${stepResult(l, lightAt)}`);
      }
      const takeAt = Date.now();
      const t = runSync(spawnSyncImpl, nodeBin, [path.join('tools', '예약사본.js'), '들기', '--실행'], { cwd: workDir, env, timeout: stepLimitMs(300_000, spareBefore()) });
      say(`예약사본 들기: ${stepResult(t, takeAt)}`);
      if (t.status !== 0) logStream.write(`${t.stdout}${t.stderr}`);
    }

    const cleanup = () => {
      const result = cleanupWorktree({ wt, mainRepo, wtRoot, nodeBin, env, spawnSyncImpl, logStream, spareMs: spareAfter });
      if (!wt.poolLease) return result.preserved;
      const reservation = {
        kept: result.kept === wt.dir,
        keepResults: !result.checks.noUncheckedIgnored || result.checks.recheckNoUncheckedIgnored === false || result.checks.recheckMarketingSame === false,
      };
      try {
        const returned = releaseWarmWorktree(poolLease, { reset: false, reservation });
        if (!returned.released || returned.error) return wt.dir;
        if (returned.preserved) say('보존 사본 ' + returned.preserved);
        return returned.preserved ?? null;
      } catch (err) {
        say('슬롯 보존을 다음 대여 때 재시도한다 ' + err.message);
        return wt.dir;
      } finally { poolLease = null; }
    };
    // 슬롯 기다림 · 워크트리 준비 사이에 되돌리기(--되돌리기)나 --끄기가 정지 파일을 만들었으면 워커를 띄우지 않는다(GA1).
    const lateFlag = readFlagState(stateDir, id, task);
    if (lateFlag) {
      say(`워커 직전 정지 파일 발견(${lateFlag}) — 워커를 띄우지 않는다`);
      let preservedLate = null;
      if (wt) preservedLate = cleanup();
      await closeStream(logStream); logStream = null;
      return finish('disabled', 0, { flag: lateFlag, logFile, preservedWorktree: preservedLate });
    }

    // 절대 마감까지 정리 몫을 빼고 1분도 안 남으면 워커를 띄우지 않는다(Math.max(60초) 같은 바닥값 없음).
    const budget = o.timeoutMs ?? workerBudgetMs(task, hardDeadlineMs, nowMs());
    if (!(budget > 0)) {
      say(`절대 마감까지 남은 몫이 정리 몫(${CLEANUP_RESERVE_MS / 60_000}분) + 1분보다 적어 워커를 띄우지 않는다`);
      let preservedLate = null;
      if (wt) preservedLate = cleanup();
      await closeStream(logStream); logStream = null;
      return finish('skipped_budget_exhausted', 0, { logFile, preservedWorktree: preservedLate });
    }

    promptFile = path.join(stateDir, 'tmp', `prompt-${id}-${process.pid}-${d.getTime()}.md`);
    C.ensurePrivateDir(path.dirname(promptFile));
    const route = scheduledRoute(task, skill.text, { env, remoteEnabled, comprehensionBrief });
    // 워커가 끊기는 절대 시각(12-14) — 지시문에 실어 마감 전에 단계 경계로 올리고 스스로 마치게 한다.
    const deadlineIso = new Date(nowMs() + budget).toISOString();
    const prompt = route.remote ? route.prompt :
      resume.handoff(round) + (id === 'synk-monday-trend-scan-2' ? '공용 작업본 .tmp/수요스캔에서 해당 날짜의 기획인계.json과 기획검토.md를 읽는다. 인계가 유효하면 --인계만으로 이어 가고 원본을 재수집하지 마라. 검토 자료와 기획 확정을 구별한다.\n' : '') + buildAdapterPrompt(task, skill.text, workDir, startIso, { remoteEnabled, comprehensionBrief, deadlineIso }) + route.guide;
    C.writeFileAtomic(promptFile, prompt, { mode: 0o600 });

    // 시험 약화 점검의 비교 기준 — 워커가 push까지 마치면 origin/master가 HEAD와 같아져 diff가 비므로 워커 직전 HEAD를 잡아 둔다.
    const headBefore = runSync(spawnSyncImpl, 'git', ['-C', workDir, 'rev-parse', '--verify', 'HEAD'], { env, timeout: 10_000 });
    const workerBaseRef = headBefore.status === 0 && /^[0-9a-f]{40,64}$/.test(String(headBefore.stdout || '').trim()) ? String(headBefore.stdout).trim() : null;

    // 원격 2단 위임 회차는 원격 일꾼이 결과를 한 줄씩 적을 자리를 준다(지시문을 보낸 뒤 결과 없이 끝난 원격 실행을 「정상」으로 적지 않게).
    if (task.remoteSlotRange && remoteEnabled) remoteReport = path.join(stateDir, 'tmp', `remote-report-${id}-${process.pid}-${d.getTime()}.jsonl`);
    const leaseEnv = workerEnvWithLeaseWait(env, budget, { platform });
    if (neon) leaseEnv.SYNK_ORIGIN_REMOTE_ENABLED = '0';
    leaseEnv.SYNK_OPUS_NO_CREDIT = '1';
    leaseEnv.SYNK_OPUS_CREDIT_MODE = 'off';
    if (route.readOnly) leaseEnv.SYNK_SCHED_READ_ONLY = "1";
    const worker = await runWorker({
      spawnImpl, spawnSyncImpl, nodeBin, platform, env: remoteReport ? { ...leaseEnv, SYNK_SCHED_REMOTE_REPORT: remoteReport } : leaseEnv, logStream, cwd: workDir, closeGraceMs: o.closeGraceMs,
      timeoutMs: budget,
      args: neon
        ? [path.join(repoRoot, 'tools', '클로드예약', 'lib', '네온.js'), promptFile, String(Date.now() + budget)]
        : route.remote
        ? [path.join(repoRoot, 'tools', '원격오푸스워커.js'), '--로컬대체', '--model', task.model, '--지시문', promptFile, '--작업폴더', workDir]
        : [path.join(repoRoot, 'tools', '오푸스워커.js'), '--로컬', '--model', task.model, '--지시문', promptFile, '--작업폴더', workDir, '--로컬사유', 'scheduler'],
    });
    workerDone = true;
    say(`${neon ? '네온' : '오푸스워커'} 종료 ${worker.code}${worker.timedOut ? ' (시간 초과)' : ''}`);
    const remote = remoteReport ? readRemoteReport(remoteReport) : null;
    const remoteLost = worker.code === 0 && remote?.lost ? remote.last : null;
    if (remoteLost) {
      say(`원격 일꾼이 지시문을 받은 뒤 결과 없이 끝났다(마지막 원격 종료 ${remoteLost.exitCode}${remoteLost.checkpoint
        ? ` · 받아 둔 중간 결과 파일 ${Number(remoteLost.checkpointFiles) || 0}개: ${remoteLost.checkpoint}` : ' · 받아 둔 중간 결과 없음'}) — 이 회차를 실패(remote_failed)로 적는다`);
    }

    // 시험 약화 점검(SYNK CORTEX 트랙 1) — 워커가 성공으로 끝났을 때 워크트리를 정리하기 전에 tests/의 .skip · .only 추가와 단언 순감소를 본다.
    // 기록 · 경고만 하고 상태 · 끝 코드 · 정리는 바꾸지 않는다. 비교 기준은 워커 직전 HEAD(없으면 origin/master)이고 실패하면 Fail-Open.
    let testWeakening = null;
    if (worker.code === 0 && workDir) {
      const tw = 시험약화점검.inspectTestWeakening({ workDir, ...(workerBaseRef ? { baseRef: workerBaseRef } : {}), env, spawnSyncImpl });
      if (tw.weakened === true || tw.truncated === true) {
        const findings = Array.isArray(tw.findings) ? tw.findings : [];
        if (tw.weakened === true) say(`경고: 시험 약화 의심 ${findings.length}건 — ${findings.slice(0, 5).map((x) => `${x.file} ${x.kind}`).join(', ')}`);
        if (tw.truncated === true) say('경고: 시험 약화 점검이 일부만 봤다(diff 512KB 초과 또는 미추적 시험 파일 한도 초과로 일부 생략)');
        testWeakening = { weakened: tw.weakened === true, truncated: Boolean(tw.truncated), count: findings.length, findings: findings.slice(0, 10) };
      }
    }

    let preserved = null;
    let unverified = false;
    if (wt) {
      const info = !route.remote && recovery.inspect(wt);
      if (info?.commits) round.after = recovery.push(wt, info, hardDeadlineMs - nowMs() - CLEANUP_RESERVE_MS, { afterWorker: true });
      preserved = cleanup();
      unverified = Boolean(preserved);
      if (preserved && info) {
        const last = round.after?.ok ? recovery.inspect(wt) : info;
        unverified = last?.changes !== 0 || last.commits !== 0;
        if (last) round.left = [...(round.left || []).filter(p => !resume.sameCopy(p, last)), last];
      }
    }
    for (const previousAttempt of previousAttempts) {
      if (resume.sameCopy(previousAttempt, wt)) continue;
      // 작업자가 이전 사본을 해결했으면 회차 시작 때의 실패를 다음 아침까지 남기지 않는다.
      const fresh = recovery.inspect(previousAttempt);
      if (fresh || (!previousAttempt.pool && !fs.existsSync(previousAttempt.dir))) {
        const old = round.left.find(x => resume.sameCopy(x, previousAttempt));
        if (fresh && old?.blocked && old.head === fresh.head) fresh.blocked = old.blocked;
        round.left = round.left.filter(x => !resume.sameCopy(x, previousAttempt));
        if (fresh && (fresh.commits || fresh.changes || fresh.changes === null)) round.left.push(fresh);
      }
    }
    // 일부 커밋만 올라간 회차나 상태를 읽지 못한 보존 사본은 완료로 추정하지 않는다.
    let status = resume.outcome(worker.code, remoteLost, round.after);
    if (neon && status === 'ok' && unverified) status = 'failed';
    if (neon && status === 'timeout_pushed') status = 'timeout';
    if (round.after) say('워커 종료 후 ' + status + ' ' + round.after.commits + '개');
    await closeStream(logStream); logStream = null;
    const r = finish(status, status === 'timeout_pushed' ? 0 : status === 'push_failed' || (status === 'failed' && !worker.code) ? 1 : worker.code, { logFile, preservedWorktree: preserved, ...(testWeakening ? { testWeakening } : {}), ...(remoteLost ? { remoteLost } : {}) });
    C.pruneOldLogs(logsDir, 14, nowMs());
    await maybeNotify(r, logFile);
    return r;
  } finally {
    try {
      if (poolLease) releaseWarmWorktree(poolLease, { reset: false });
    } finally {
      if (promptFile) { try { fs.unlinkSync(promptFile); } catch { /* 없음 */ } }
      if (remoteReport) { try { fs.unlinkSync(remoteReport); } catch { /* 없음 */ } }
      if (logStream) await closeStream(logStream);
      if (slot) slot.lock.풀기();
      if (taskLock) taskLock.풀기();
    }
  }

  /** 발송 반환값이 정확히 { ok: true }일 때만 상태 잠금 안에서 그 종류의 쿨다운 시각을 쓴다(undefined · {} · { ok: false } · 예외는 실패, CA5). 실패하면 다음 회차가 다시 보낸다. */
  async function maybeNotify(r, logFile) {
    if (!r.alert) return;
    let res;
    try {
      res = await notifyImpl(alertText(id, r.status, r.exitCode, r.alert.consecutiveFailures, logFile), { silent: true });
    } catch (e) {
      r.notified = false;
      r.notifyError = String(e && e.message || e);
      return;
    }
    if (!(res && res.ok === true)) {
      r.notified = false;
      r.notifyError = String((res && (res.error || res.description)) || (res && res.ok === false ? 'ok: false' : '발송 결과에 ok: true가 없다'));
      return;
    }
    r.notified = true;
    const at = nowDate().toISOString();
    try {
      updateTaskState(stateDir, id, at, (t) => {
        if (r.alert.kind === 'all_limited') t.lastAllLimitedAlertAt = at;
        else t.lastFailAlertAt = at;
      });
    } catch (e) {
      r.notifyError = `쿨다운 기록 실패: ${e.message}`;
    }
  }
}

/** 0토큰 자원 장부(tools/자원장부.js --json)를 한 번 읽는다 — { ledger(객체 또는 null), status, missing }. */
function readResourceLedger({ spawnSyncImpl, nodeBin, repoRoot, env }) {
  const file = path.join(repoRoot, 'tools', '자원장부.js');
  if (!fs.existsSync(file)) return { ledger: null, status: null, missing: true };
  const r = runSync(spawnSyncImpl, nodeBin, [file, '--json'], { cwd: repoRoot, env, timeout: 30_000 });
  let j = null;
  try { j = r.status === 0 ? JSON.parse(r.stdout) : null; } catch { j = null; }
  return { ledger: j && typeof j === 'object' ? j : null, status: r.status, missing: false };
}

/**
 * 0토큰 자원 장부(tools/자원장부.js --json)의 build_pause를 본다 — { pause, reason, warning, ledger }.
 * build_pause가 참이고 verified.build_pause도 참일 때만 pause(fail-closed). 장부를 못 띄우거나 JSON이 깨졌으면 warning만(fail-open).
 */
function checkResourceBackpressure({ spawnSyncImpl, nodeBin, repoRoot, env }) {
  const read = readResourceLedger({ spawnSyncImpl, nodeBin, repoRoot, env });
  if (read.missing) return { pause: false, warning: '자원 장부(tools/자원장부.js)가 없어 build_pause를 보지 못했다 — 그대로 돈다' };
  const j = read.ledger;
  const b = j ? (j.backpressure && typeof j.backpressure === 'object' ? j.backpressure : j) : null;
  if (!b || typeof b.build_pause !== 'boolean') return { pause: false, ledger: j, warning: `자원 장부를 읽지 못했다(종료 ${read.status}) — build_pause를 보지 않고 그대로 돈다` };
  if (b.build_pause === true && b.verified && b.verified.build_pause === true) {
    return { pause: true, ledger: j, reason: String((b.까닭 && b.까닭.build_pause) || 'build_pause') };
  }
  if (b.build_pause === true) return { pause: false, ledger: j, warning: 'build_pause가 켜졌지만 확인되지 않은 자료라 막지 않는다' };
  return { pause: false, ledger: j };
}

/** 같은 동시 실행 그룹에서 지금 다른 회차가 쥔 슬롯 수(내 슬롯 빼고) — 잠금 파일을 잠가 보고 곧바로 놓는다. */
function countActiveSiblings({ stateDir, group, slots, mySlot }) {
  let n = 0;
  for (let i = 0; i < slots; i += 1) {
    if (i === mySlot) continue;
    const f = path.join(stateDir, 'locks', `group-${group}-slot-${i}.lock.sqlite`);
    if (!fs.existsSync(f)) continue;
    let l = null;
    try { l = OS잠금(f, { 기다림ms: 0 }); } catch { n += 1; continue; } // 잠가 보지 못하면 돌고 있는 것으로 센다(양보 쪽)
    if (l.busy) n += 1; else l.풀기();
  }
  return n;
}

/**
 * 2트랙 회차의 계정 여유 판정(P1-18) — { skip, remoteEnabled, freeCount, activeSiblings, why }.
 * freeCount는 자원 장부의 claude.빌릴수있는계정수(100% 미만 · 임대 안 됨). 모르면(장부 없음 · 미확인) 원래대로 원격 위임을 켠다(fail-open — 원격 워커가 자기 교착은 0초에 끝낸다).
 * - 짝 줄기가 돌고(activeSiblings ≥ 1) freeCount < 3: 후발 슬롯(mySlot > 0)은 짝 줄기의 원격 몫을 빼앗지 않게 양보한다(skip).
 *   0번 슬롯 주인(mySlot === 0)은 절대 양보하지 않고 원격 위임 없이(=0) 직접 진행한다(Claude r2 P2-1) — 02:30 · 14:30에 두 줄기가
 *   함께 깨어 서로를 짝 줄기로 보더라도 둘 다 양보해 0건이 되는 일이 없다(0번 슬롯은 한 회차만 쥔다).
 * - freeCount ≤ 1: 지휘관 + 원격 워커 2계정 분리가 안 되므로 원격 위임을 끄고(SYNK_ORIGIN_REMOTE_ENABLED=0) 이 회차 안에서 직접 진행한다.
 * - freeCount ≥ 2: 원격 2단 위임(=1).
 */
function decideAccountHeadroom({ ledger, activeSiblings, mySlot }) {
  const c = ledger && typeof ledger === 'object' && ledger.claude && typeof ledger.claude === 'object' ? ledger.claude : null;
  // 확인됨이고 보드가 신선할 때만 확정값으로 쓴다(검수 Astra P1 — 낡은 board.json의 가용 0개로 후발 예약을 멈추지 않게).
  const freeCount = c && c.확인됨 === true && c.보드?.신선 !== false && Number.isInteger(c.빌릴수있는계정수) ? c.빌릴수있는계정수 : null;
  if (freeCount == null) return { skip: false, remoteEnabled: true, freeCount, activeSiblings, why: `계정 여유를 확인하지 못해 원격 위임을 그대로 켠다(짝 줄기 ${activeSiblings}개 돎)` };
  if (activeSiblings >= 1 && freeCount < 3) {
    if (!(Number.isInteger(mySlot) && mySlot > 0)) {
      return { skip: false, remoteEnabled: false, freeCount, activeSiblings,
        why: `origin-build 짝 줄기가 돌고 빌릴 수 있는 Claude 계정이 ${freeCount}개(3개 미만)지만 0번 슬롯 주인이라 양보하지 않고 원격 위임 없이(SYNK_ORIGIN_REMOTE_ENABLED=0) 직접 진행한다` };
    }
    return { skip: true, remoteEnabled: false, freeCount, activeSiblings,
      why: `origin-build 짝 줄기가 돌고 있고 빌릴 수 있는 Claude 계정이 ${freeCount}개(3개 미만)라 짝 줄기의 원격 몫을 빼앗지 않게 이번 회차(슬롯 ${mySlot})는 양보한다` };
  }
  if (freeCount <= 1) return { skip: false, remoteEnabled: false, freeCount, activeSiblings, why: `빌릴 수 있는 Claude 계정이 ${freeCount}개라 원격 위임 없이(SYNK_ORIGIN_REMOTE_ENABLED=0) 이 회차 안에서 직접 진행한다` };
  return { skip: false, remoteEnabled: true, freeCount, activeSiblings, why: `빌릴 수 있는 Claude 계정 ${freeCount}개 · 짝 줄기 ${activeSiblings}개 — 원격 2단 위임(SYNK_ORIGIN_REMOTE_ENABLED=1)` };
}

// 기존 예약의 PC 전용 마감(로그인, 교차 검수, push, 예약사본 끝)은 남겨 둔다.
// 보고만 하는 순수 분석은 본문에서 범위를 명시한 경우에만 통째로 위임한다.
function scheduledRoute(task, skillText, { env = process.env, remoteEnabled = true, comprehensionBrief = '' } = {}) {
  const local = { remote: false, guide: '' };
  if (task.model === C.NEON_MODEL || !remoteEnabled || task.remoteSlotRange || env.SYNK_ORIGIN_REMOTE_ENABLED === '0' ||
    env.SYNK_OPUS_LOCAL === '1' || env.SYNK_일꾼 === '끔' || /^(?:0|false|off)$/i.test(env.SYNK_OPUS_REMOTE || '') ||
    require('../lib/ego차례.js').가드꺼짐(env)) return local;
  const body = String(skillText || '').trim();
  const report = /^(?:저장소 전용|저장소 안에서만|저장소 내)\s*(?:읽기 전용|읽기만)\s*(?:코드|문서|시험|테스트|분석)/.test(body);
  const edit = /^(?:저장소 전용|저장소 안에서만|저장소 내)\s*(?:코드|문서|시험|테스트)\s*(?:작성|수정|구현|추가)/.test(body);
  const needsPc = /[a-z]:[\\/]|%[a-z_]+%|[~$]\\?\/|\.claude|\.codex|비밀|비밀번호|토큰|개인정보|로그인|계정|인증|키\s*파일|윈도우|브라우저|발송|예약사본|검수|커밋|올리기|배포|게시|텔레그램|영상|렌더|로컬|작업\s*스케줄러|chrome|powershell|push|windows|https?:|ssh|oauth|api.?key|password|bearer|mcp|ego|sk-[a-z0-9_-]{12}/i;
  if ((report || edit) && !needsPc.test(body) && !comprehensionBrief && task.concurrencyGroup === 'general') {
    if (edit) return { remote: true, prompt: '저장소 안에서 지시받은 파일만 수정한다. 커밋하거나 배포하지 말고, 시험과 변경 결과를 보고한다.\n' + body };
    return { remote: true, readOnly: true, prompt: '격리된 저장소 안에서 읽고 분석만 한다. 파일은 변경하지 말고 보고를 최종 답변으로만 돌려준다.\n' + body };
  }
  const 준비작업 = {
    'synk-beginner-collect': '기존에 받은 공개 자료의 중복 주소와 누락 항목 대조',
    'synk-monday-trend-scan-2': '이미 받은 공개 자료의 중복 제거와 집계 검산',
    'synk-path-refresh': '공개된 학교 정보의 이전 값과 새 값 비교',
    'synk-friday-judgment': '공개 게시물별 숫자의 기간 합계 검산',
    'synk-daily-lab-versions': '공개된 판본 목록에서 언어별 누락과 중복 확인',
  }[task.id];
  const 분리 = 준비작업 ? [
    '기존 위임 중 ' + 준비작업 + '은 공개 저장소 안의 입력만으로 끝낼 수 있을 때 원격에서 읽기 전용으로 처리한다.',
    '원문을 다시 수집하거나 비공개 자료를 보내지 않는다. PC에서 입력 시점과 대상 수가 맞는지 대조한 뒤 판단과 기록을 마친다.',
  ] : [];
  return { ...local, guide: [
    '', '', '[코딩과 분석 실행 위치]',
    '저장소의 코드 작성, 문서 정리, 시험, 공개 소스 분석을 별도 워커에 맡길 때는 일꾼 서버를 우선한다. GPT워커.js는 기본값, 오푸스는 node tools/원격오푸스워커.js --로컬대체 --동기화경로 <각 작업에 필요한 경로 목록> --지시문 <파일>을 쓴다.',
    '모든 입력 경로와 결과 경로를 포함하고, 전송 뒤 실패한 일은 중복 실행하지 마라.',
    ...분리,
    '개발 중 여러 시험 파일을 직접 실행할 때는 PC에서 node tools/일꾼시험.js --자동 <시험 파일 목록>을 쓴다. 이미 지정된 시험과 검수 명령은 유지한다.',
    '제작 판단, 영상과 음향의 최종 출력, 실제 화면과 최종 품질 확인은 PC에서 진행한다. 모델과 추론 수준, 해상도, 샘플 수와 검수 범위를 낮추지 않는다.',
    'Windows 도구, 로그인, 비밀과 비공개 자료를 읽는 일과 교차 검수, 배포, 커밋은 원래의 PC 절차로 마친다. 원래 검수나 에이전트 수를 줄이거나 새로 늘리지 않는다.', '',
  ].join('\n') };
}

function buildAdapterPrompt(task, skillText, worktreePath, nowIso, { remoteEnabled = true, comprehensionBrief = '', deadlineIso = null } = {}) {
  return C.buildAdapterPrompt({ task, skillText, worktreePath, nowIso, remoteEnabled, comprehensionBrief, deadlineIso });
}

function parseArgs(argv) {
  const o = { id: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const val = () => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} 다음에 값이 필요하다`);
      i += 1;
      return v;
    };
    if (a === '--드라이런') o.dryRun = true;
    else if (a === '--지시문') o.promptPath = val();
    else if (a === '--작업폴더') o.workDir = val();
    else if (a === '--무알림') o.noNotify = true;
    else if (a === '--건너뜀사전점검') o.skipPrecheck = true;
    else if (a === '--json') o.json = true;
    else if (a === '--건너뜀L0') o.skipL0 = true;
    else if (a.startsWith('--')) throw new Error(`모르는 인자: ${a}`);
    else if (o.id === null) o.id = a;
    else throw new Error(`인자가 너무 많다: ${a}`);
  }
  if (!o.id) throw new Error('작업 id가 필요하다');
  return o;
}

async function main(argv = process.argv.slice(2)) {
  let o;
  try { o = parseArgs(argv); } catch (e) {
    console.error(`사용법: node tools/클로드예약/실행.js <id> [--드라이런] [--지시문 <경로>] [--작업폴더 <경로>] [--무알림] [--건너뜀사전점검]\n${e.message}`);
    return 2;
  }
  try {
    const r = await runScheduledTask(o);
    console.log(JSON.stringify(r, null, 2));
    return r.exitCode;
  } catch (e) {
    console.error(`클로드예약 실행 오류: ${e.message}`);
    return 1;
  }
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; });
}

module.exports = {
  scheduledRoute, runScheduledTask, parseArgs, main, stepLimitMs, workerBudgetMs, slotWaitBudgetMs, leaseWaitSecForBudget, workerEnvWithLeaseWait, hardDeadlineOf, readSkill, readFlagState, recordResult, mergePreserved,
  parseEndJson, uncheckedIgnored, marketingSnapshot, cleanupWorktree, runWorker, FAIL_STATUSES, ALERT_COOLDOWN_MS,
  OUTER_EXTRA_MIN, CLEANUP_RESERVE_MS, MIN_WORKER_MS, checkResourceBackpressure, readResourceLedger, countActiveSiblings, decideAccountHeadroom,
  WORKTREE_ADD_TIMEOUT_MS, WORKTREE_LOCK_WAIT_MS, buildLightSparsePatterns, cleanupFailedWorktree, acquireWorktreeCreateLock,
  warmWorktreeOf, refreshWarmWorktree, runL0Gate, parseL0Verdict, readRemoteReport, alertText,
};
