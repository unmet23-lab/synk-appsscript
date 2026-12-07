'use strict';
/**
 * 워크스페이스 「AI 연료통과 서버 조종석」 PC 동기화(2026-12-07, 설계 docs/설계_워크스페이스_5대생산성_20261207.md 5절).
 *
 * PC가 AI 구독 잔여 한도(솔리오 AiSubscriptions/board.json), 만료 임박 무료 API 크레딧(오푸스워커크레딧.js), synk-auto-1 · synk-worker-1
 * 상태를 익명 별칭만 남긴 텔레메트리로 만들어 회사 서버 POST /api/ops-cockpit/sync에 올리고, 응답의 pendingCommands(닫힌 7종)를
 * 정적 명령 표로만 실행한 뒤 commandUpdates로 두 번째 sync에서 돌려준다(2단계 확정).
 *
 *   연료통수집({ env, boardFile, creditFn, clock }) → { providers: [...], expiringCredits: [...] } — 이메일 · 계정 폴더 · 키 이름은 버린다
 *   await 서버상태수집({ env, probeAuto, probeWorker, timeoutMs = 8000 }) → [{ id, label, state, message, checkedAt, slotsBusy?, slotsTotal? }] (서버 SERVER_KEYS 꼴)
 *   await 안전명령실행(command, { handlers, env, repoRoot, 원격실행, 도구실행, signal, 남은ms, onBeforeExecute })
 *     → { id, action, status: 'done'|'failed', resultSummary, errorSummary, started, aborted?, … }
 *     onBeforeExecute는 실제 원격 · 도구 프로세스(또는 주입 처리기)를 띄우기 직전에 한 번만 불린다. 그 전에 중단되면 부르지 않는다(GD7 · 카본 D3)
 *   await 동기화실행({ env, repoRoot, connect, dryRun = true, … }) · await 비차단동기화(옵션)(10초 마감)
 *
 * 안전: 시험 자리(NODE_TEST_CONTEXT)에서는 connect · probe · handlers · 원격실행을 주입하지 않으면 네트워크 · SSH · ~/SYNK_보안 · AppData 0회다.
 *       올리는 모든 글은 마스킹글 뒤에 회사 서버의 SYNK_COCKPIT_SECRET_BLOCKED 검사(@ · sk- · ya29. · AIza · ghp_ · 절대 경로)를
 *       한 번 더 걷어 낸다(조종석글). 원격 명령은 정적 인자 배열과 고정 스크립트만 쓰고 사용자 글을 넣지 않는다(shell 없음).
 *       worker-stop은 일꾼서버.js와 같은 SSH 일반 사용자로 한 세션 안에서 작업 잠금 9개를 flock -n으로 모두 잡은 뒤에만 끄고,
 *       sudo -n poweroff가 성공한 뒤에만 POWEROFF_ISSUED를 찍고 잠금을 쥔 채 기다린다(GA11 · GD3 · GD6 · 카본 D8).
 *       원격 · 도구 실행은 비동기 spawn이라 이벤트 루프를 막지 않고, signal · timeoutMs가 오면 자식을 정리한다(GD2 · 카본 D2).
 * 시험: node --test tests/워크스페이스5대동기.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const { 마스킹글, 시험자리인가 } = require('./워크스페이스승인동기.js');

const 뿌리 = path.resolve(__dirname, '..', '..');
const 경로들 = Object.freeze({ sync: '/api/ops-cockpit/sync', logout: '/api/logout' });
const 한도 = Object.freeze({ summary: 300, note: 160, credits: 12, updates: 50, bytes: 256 * 1024 });
const 기본시간ms = 8000;

// 닫힌 원격 명령 7종. 실행은 아래 기본처리기 표(정적 명령)만 부른다
const 명령들 = Object.freeze({
  'auto-check-health': '24시간 서버 상태 점검',
  'auto-run-collect': '24시간 서버 수집 1회 실행',
  'auto-restart-timers': '24시간 서버 타이머 재시작',
  'worker-check-health': '32코어 서버 상태 점검',
  'worker-wake': '32코어 서버 켜기',
  'worker-stop': '유휴 32코어 서버 끄기',
  'refresh-fuel': '연료통 새로고침',
});
const 허용안됨글 = '허용되지 않은 제어 명령이에요.';
const 바쁨글 = '실행 중인 작업 슬롯이 있어 서버를 끄지 않았어요.';
const 시험막음글 = '시험 자리에서는 실제 서버 명령을 실행하지 않아요.';

// 자동화 서버에 보내는 원격 명령(고정 글 — 사용자 글이 들어가지 않는다)
const 자동화원격 = Object.freeze({
  'auto-check-health': "systemctl is-system-running 2>/dev/null; echo failed=$(systemctl --failed --no-legend --plain 'synk-auto-*' 2>/dev/null | wc -l); uptime -p",
  'auto-run-collect': 'sudo -n systemctl start --no-block synk-auto-tip-sync.service && echo started',
  'auto-restart-timers': "sudo -n systemctl restart 'synk-auto-*.timer' && echo timers=$(systemctl list-timers --no-legend --plain 'synk-auto-*' 2>/dev/null | wc -l)",
});

// 일꾼 서버 작업 잠금(일꾼서버.js의 클로드잠금뿌리 · 클로드슬롯잠금뿌리와 같은 자리)
const 일꾼잠금들 = Object.freeze([
  '/opt/synk-worker/claude-lock/coding.lock',
  ...Array.from({ length: 8 }, (_, i) => `/opt/synk-worker/claude-slots-lock/slot-${i + 1}/coding.lock`),
]);
/**
 * worker-stop 원격 스크립트(GA11 · GD3 · GD6 · 카본 D8). 일꾼서버.js와 같은 SSH 일반 사용자(runner)의 `bash -s` 표준 입력으로 보낸다 —
 * root로 돌리면 없는 잠금 파일이 root:root로 생겨 다음 작업이 잠금을 열지 못한다.
 * 잠금 9개를 비차단 배타로 하나씩 잡아 fd를 열어 둔 채 모두 잡았을 때만 끈다. 하나라도 사용 중이면 BUSY_SLOTS로 곧바로 끝난다.
 * sudo -n poweroff가 성공한 뒤에만 POWEROFF_ISSUED를 찍고(실행 전 SSH 끊김을 끈 것으로 오판하지 않게), sleep 60으로 커널이 내려갈 때까지
 * 잠금 fd를 쥔 채 기다린다 — 끄는 도중 새 작업이 슬롯 잠금을 잡는 틈이 없다. 끄기가 실패하면 POWEROFF_FAILED로 끝난다(잠금은 풀린다).
 * 슬롯 폴더가 아예 없는 자리(그 슬롯을 만들지 않은 서버)는 그 슬롯에 일이 있을 수 없어 건너뛴다.
 */
const 일꾼정지스크립트 = [
  'set -u',
  `for f in ${일꾼잠금들.join(' ')}; do`,
  '  d=$(dirname "$f")',
  '  [ -d "$d" ] || continue',
  '  exec {fd}>>"$f" || { echo LOCK_OPEN_FAILED; exit 3; }',
  '  flock -n "$fd" || { echo BUSY_SLOTS; exit 75; }',
  'done',
  'echo LOCKS_HELD',
  'if sudo -n poweroff; then echo POWEROFF_ISSUED; sleep 60; else echo POWEROFF_FAILED; exit 1; fi',
  '',
].join('\n');
const 일꾼정지원격 = 'bash -s';

// ── 마스킹(GA1 · CA4) ─────────────────────────────────────────────────────

/** 마스킹글 뒤에 서버 방어선(SYNK_COCKPIT_SECRET_BLOCKED)이 거부하는 꼴을 한 번 더 걷어 낸다 */
function 조종석글(s, 최대 = 한도.summary) {
  let 글 = 마스킹글(String(s ?? ''));
  글 = 글
    .replace(/\S*@\S*/g, '[가림]')
    .replace(/(?:sk-|ya29\.|AIza|ghp_)\S*/gi, '[가림]')
    .replace(/(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g, '[가림]')
    .replace(/(?<![A-Za-z0-9])[A-Za-z]:[\\/]\S*/g, '[가림]')
    .replace(/(?<![\w.~])(?:~|\$HOME|%USERPROFILE%)[\\/]?\S*/gi, '[가림]')
    .replace(/(?<![\w.:/\\-])\/[A-Za-z0-9._-]+\/\S*/g, '[가림]');
  return 글.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 최대).trim();
}

/** 올리는 판의 모든 문자열을 재귀로 조종석글에 통과시킨다(마지막 방어선) */
function 깊이가림(v, 최대 = 한도.summary) {
  if (typeof v === 'string') return 조종석글(v, 최대);
  if (Array.isArray(v)) return v.map((x) => 깊이가림(x, 최대));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, 깊이가림(x, 최대)]));
  return v;
}

// ── 연료통 ────────────────────────────────────────────────────────────────

const 제공자들 = Object.freeze([
  { id: 'claude', label: 'Claude', 별명: ['claude', 'anthropic'] },
  { id: 'gpt', label: 'GPT', 별명: ['gpt', 'openai', 'codex', 'chatgpt'] },
  { id: 'gemini', label: 'Gemini', 별명: ['gemini', 'google', 'agy', 'antigravity'] },
]);

function 기본보드파일(env) {
  if (env?.SYNK_AI_SUBS_BOARD) return env.SYNK_AI_SUBS_BOARD;
  if (env?.SYNK_CLAUDE_SUBS_DIR) return path.join(env.SYNK_CLAUDE_SUBS_DIR, 'board.json');
  if (시험자리인가(env)) return null;
  const 꼬리 = ['SYNK Desktop', 'im.synk.platform.preview', 'AiSubscriptions', 'board.json'];
  if (process.platform === 'win32') return env?.APPDATA ? path.join(env.APPDATA, ...꼬리) : null;
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', ...꼬리);
  return null;
}

function 보드줄들(파일) {
  if (!파일) return { 됨: false, 줄들: [] };
  try {
    const b = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, ''));
    const rows = Array.isArray(b) ? b : Array.isArray(b?.rows) ? b.rows : null;
    return rows ? { 됨: true, 줄들: rows.filter((r) => r && typeof r === 'object') } : { 됨: false, 줄들: [] };
  } catch { return { 됨: false, 줄들: [] }; }
}

function 제공자찾기(service) {
  const s = String(service || '').toLowerCase();
  return 제공자들.find((p) => p.별명.some((n) => s === n || s.startsWith(`${n}-`))) || null;
}

function 시각ms(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const ms = Date.parse(String(v || ''));
  return Number.isFinite(ms) ? ms : null;
}

/** 숫자 칸 읽기 — null · undefined · 빈 글은 0이 아니라 「모름」(null)이다(Number(null) === 0 버그, GD5 · 카본 D1) */
const 숫자읽기 = (v) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

/** 보드 줄 → 남은 비율(0~100) 또는 null. 주간 초기화가 지났으면 100이다 */
function 남은비율(r, 지금) {
  const w = r?.live?.weekly || r?.live?.week || null;
  const 초기화 = 시각ms(w?.resetsAt);
  if (초기화 !== null && 초기화 <= 지금) return 100;
  const u = 숫자읽기(w?.usedPercent);
  if (u !== null) return Math.max(0, Math.min(100, Math.round(100 - u)));
  const rem = 숫자읽기(r?.live?.remainingPercent ?? r?.remainingPercent);
  return rem !== null ? Math.max(0, Math.min(100, Math.round(rem))) : null;
}

function 크레딧기본(env, 지금) {
  return require('./오푸스워커크레딧.js').크레딧점검요약(env, { 지금 });
}

/**
 * 연료통을 모은다. 이메일 · 계정 폴더 · 키 이름 · 키 파일은 결과에 한 글자도 넣지 않고 셈과 별칭만 만든다.
 */
function 연료통수집({ env = process.env, boardFile, creditFn, clock = () => new Date() } = {}) {
  const 지금Date = new Date(clock());
  const 지금 = 지금Date.getTime();
  const 시험 = 시험자리인가(env);
  const 파일 = boardFile === undefined ? 기본보드파일(env) : boardFile;
  const 보드 = 보드줄들(파일);
  const providers = 제공자들.map((p) => {
    const 줄들 = 보드.줄들.filter((r) => 제공자찾기(r.service || r.provider)?.id === p.id);
    const 살아있음 = 줄들.filter((r) => r.state !== 'needs-login' && r.state !== 'expired' && r.state !== 'error'
      && !(시각ms(r.loginUntil) !== null && 시각ms(r.loginUntil) <= 지금));
    const 비율들 = 살아있음.map((r) => 남은비율(r, 지금)).filter((x) => x !== null);
    const remainingPct = 비율들.length ? Math.round(비율들.reduce((a, b) => a + b, 0) / 비율들.length) : null;
    // 서버 OPS_COCKPIT_FUEL_STATES(ok · low · empty · unknown)만 쓴다. 쓸 수 있는 구독이 하나도 없으면 empty
    let status = 'unknown';
    if (!보드.됨 || !줄들.length) status = 'unknown';
    else if (!살아있음.length) status = 'empty';
    else if (remainingPct === null) status = 'ok';
    else if (remainingPct <= 5) status = 'empty';
    else if (remainingPct <= 20) status = 'low';
    else status = 'ok';
    const 다시로그인 = 줄들.length - 살아있음.length;
    const note = !보드.됨 ? '구독 보드를 읽지 못했어요.'
      : !줄들.length ? '등록된 구독이 없어요.'
        : `구독 ${줄들.length}개 중 ${살아있음.length}개 사용 가능${다시로그인 ? `, ${다시로그인}개 다시 로그인 필요` : ''}`;
    return { alias: p.label, provider: p.id, label: p.label, id: p.id, totalAccounts: 줄들.length, activeAccounts: 살아있음.length, remainingPct, status,
      note: 조종석글(note, 한도.note) };
  });
  let 요약 = null; let creditError = null;
  if (typeof creditFn === 'function') { try { 요약 = creditFn({ env, 지금: 지금Date }); } catch (e) { creditError = 조종석글(e?.message || e, 한도.note); } }
  else if (!시험) { try { 요약 = 크레딧기본(env, 지금Date); } catch (e) { creditError = 조종석글(e?.message || e, 한도.note); } }
  // 키 이름은 별칭으로 바꾸고 버린다. 남은 날만 쓴다
  const 후보 = [...(요약?.임박 || []), ...(요약?.나머지 || [])]
    .map((k) => { const 일 = 숫자읽기(k?.남은일); return 일 === null ? null : Math.max(0, Math.ceil(일)); })
    .filter((d) => d !== null && d <= 30)
    .sort((a, b) => a - b)
    .slice(0, 한도.credits);
  const 임박일 = Number(요약?.임박일수) > 0 ? Number(요약.임박일수) : 10;
  const expiringCredits = 후보.map((daysLeft, i) => ({
    alias: `무료 크레딧 #${i + 1}`, provider: 'claude', daysLeft,
    status: daysLeft <= 3 ? 'danger' : daysLeft <= 임박일 ? 'warn' : 'ok',
    note: daysLeft <= 3 ? `Claude 무료 크레딧, ${daysLeft}일 남음(곧 만료)` : daysLeft <= 임박일 ? `Claude 무료 크레딧, ${daysLeft}일 남음` : `Claude 무료 크레딧, ${daysLeft}일 남음(여유)`,
  }));
  return { providers, expiringCredits, ...(creditError ? { creditError } : {}), collectedAt: 지금Date.toISOString() };
}

// ── 서버 상태 ─────────────────────────────────────────────────────────────

const 서버표 = Object.freeze([
  { id: 'synk-auto-1', label: '24시간 자동화 서버', 열쇠: 'auto' },
  { id: 'synk-worker-1', label: '32코어 작업 서버', 열쇠: 'worker' },
]);
/**
 * 탐지기가 내는 상태(GCE 꼴 포함)를 서버 OPS_COCKPIT_SERVER_STATES(online · idle · busy · offline · error · unknown)로 옮긴다.
 * 켜지는 중 · 꺼지는 중은 어느 쪽으로도 단정할 수 없어 unknown이다(메시지에 그 사정을 남긴다).
 */
const 서버상태바꿈 = Object.freeze({ running: 'online', online: 'online', stopped: 'offline', offline: 'offline', idle: 'idle', busy: 'busy',
  starting: 'unknown', stopping: 'unknown', error: 'error', unknown: 'unknown' });
const 서버상태옮김 = (s) => (Object.hasOwn(서버상태바꿈, String(s)) ? 서버상태바꿈[String(s)] : 'unknown');
/** 서버 SERVER_KEYS에 맞춘 한 줄(모르는 열쇠는 넣지 않는다) */
function 서버줄(기본, { state = 'unknown', message = '', checkedAt, slotsBusy, slotsTotal } = {}) {
  return { id: 기본.id, label: 기본.label, state, message: 조종석글(message, 한도.note), checkedAt,
    ...(Number.isInteger(slotsBusy) && slotsBusy >= 0 && slotsBusy <= 64 ? { slotsBusy } : {}),
    ...(Number.isInteger(slotsTotal) && slotsTotal >= 0 && slotsTotal <= 64 ? { slotsTotal } : {}) };
}

const GCE상태 = (s) => ({ RUNNING: 'running', TERMINATED: 'stopped', STOPPED: 'stopped', SUSPENDED: 'stopped', STOPPING: 'stopping', PROVISIONING: 'starting', STAGING: 'starting', REPAIRING: 'starting' }[String(s || '').toUpperCase()] || 'unknown');

async function 자동화모듈() { return import(pathToFileURL(path.join(뿌리, 'tools', '자동화서버', '노드.mjs')).href); }

async function 기본자동화탐지() {
  const 노드 = await 자동화모듈();
  const tok = await 노드.토큰();
  const s = await 노드.서버(tok);
  if (!s) return { status: 'unknown', summary: '서버를 찾지 못했어요.' };
  return { status: GCE상태(s.status), summary: `GCE ${String(s.status || '').toUpperCase() || '모름'}` };
}

async function 기본일꾼탐지({ signal } = {}) {
  const 일꾼 = require('../일꾼서버.js');
  const 주소 = await 일꾼.주소얻기({ 켜기: false, 최대기다림초: 6, ...(signal ? { signal } : {}) });
  return 주소 ? { status: 'running', summary: '켜져 있고 SSH가 응답해요.' } : { status: 'stopped', summary: '꺼져 있어요(작업이 오면 켜져요).' };
}

/** 일을 ms 안에 끝내지 못하거나(e.마감 = true) signal이 중단되면(e.중단 = true) 거절한다 */
function 마감걸기(일, ms, 글, signal) {
  let 타이머; let 중단;
  const 늦음 = new Promise((_, rej) => {
    타이머 = setTimeout(() => rej(Object.assign(new Error(글), { 마감: true })), ms); 타이머.unref?.();
    if (signal) {
      중단 = () => rej(Object.assign(new Error('중단됐어요(다음 동기화에 다시).'), { 중단: true }));
      if (signal.aborted) 중단(); else signal.addEventListener?.('abort', 중단, { once: true });
    }
  });
  return Promise.race([Promise.resolve().then(일), 늦음]).finally(() => { clearTimeout(타이머); if (중단) signal.removeEventListener?.('abort', 중단); });
}

/** 두 서버 상태를 timeoutMs 안에 모은다. 실패 · 시간 초과 · 시험 자리(probe 미주입)는 status: 'unknown'으로 안전 저하한다 */
async function 서버상태수집({ env = process.env, probeAuto, probeWorker, timeoutMs = 기본시간ms, clock = () => new Date() } = {}) {
  const 시험 = 시험자리인가(env);
  const probes = { auto: probeAuto || (시험 ? null : 기본자동화탐지), worker: probeWorker || (시험 ? null : 기본일꾼탐지) };
  return Promise.all(서버표.map(async (s) => {
    const 기본 = { id: s.id, label: s.label };
    const probe = probes[s.열쇠];
    const 지금 = () => new Date(clock()).toISOString();
    if (!probe) return 서버줄(기본, { message: '시험 자리라 서버를 보지 않았어요.', checkedAt: 지금() });
    try {
      const ac = new AbortController();
      const r = await 마감걸기(() => probe({ env, signal: ac.signal }), timeoutMs, `${Math.round(timeoutMs / 1000)}초 안에 응답이 없어요.`).catch((e) => { ac.abort(); throw e; });
      // 탐지기는 옛 꼴(status · summary · busySlots · totalSlots)도, 서버 꼴(state · message · slotsBusy · slotsTotal)도 낼 수 있다
      return 서버줄(기본, { state: 서버상태옮김(r?.state ?? r?.status), message: r?.message ?? r?.summary ?? '', checkedAt: 지금(),
        slotsBusy: r?.slotsBusy ?? r?.busySlots, slotsTotal: r?.slotsTotal ?? r?.totalSlots });
    } catch (e) {
      return 서버줄(기본, { message: `상태를 확인하지 못했어요: ${e?.message || e}`, checkedAt: 지금() });
    }
  }));
}

// ── 안전 명령 실행 ─────────────────────────────────────────────────────────

/**
 * 자식 프로세스를 비동기로 돌린다(shell 없음, 정적 인자 배열). 동기 실행과 달리 이벤트 루프를 막지 않고,
 * timeoutMs가 지나거나 signal이 중단되면 자식을 곧바로 죽이고 돌아온다(GD2 · 카본 D2).
 *   → { code, stdout, stderr, timedOut?, aborted?, spawnError? }
 */
function 프로세스실행(명령, 인자들, { input, cwd, env, timeoutMs = 120_000, signal, maxBuffer = 1024 * 1024, spawnImpl = spawn } = {}) {
  return new Promise((res) => {
    if (signal?.aborted) { res({ code: null, aborted: true, notStarted: true, stdout: '', stderr: '시작 전에 중단됐어요.' }); return; }
    let 자식; let out = ''; let err = ''; let 끝남 = false; let 타이머 = null;
    const 죽이기 = () => { try { 자식?.kill?.('SIGKILL'); } catch { /* 이미 끝남 */ } };
    const 중단 = () => { 죽이기(); 끝({ code: null, aborted: true, stdout: out, stderr: err || '중단됐어요.' }); };
    function 끝(v) {
      if (끝남) return;
      끝남 = true;
      if (타이머) clearTimeout(타이머);
      signal?.removeEventListener?.('abort', 중단);
      res(v);
    }
    try {
      자식 = spawnImpl(명령, 인자들, { cwd, env, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) { 끝({ code: null, spawnError: true, stdout: '', stderr: String(e?.message || e) }); return; }
    자식.stdout?.setEncoding?.('utf8'); 자식.stderr?.setEncoding?.('utf8');
    자식.stdout?.on?.('data', (d) => { if (out.length < maxBuffer) out += d; });
    자식.stderr?.on?.('data', (d) => { if (err.length < maxBuffer) err += d; });
    자식.on?.('error', (e) => 끝({ code: null, spawnError: true, stdout: out, stderr: err || String(e?.message || e) }));
    자식.on?.('close', (code) => 끝({ code, stdout: out, stderr: err }));
    if (Number(timeoutMs) > 0) {
      타이머 = setTimeout(() => { 죽이기(); 끝({ code: null, timedOut: true, stdout: out, stderr: err || `${Math.round(timeoutMs / 1000)}초 안에 끝나지 않아 멈췄어요.` }); }, Number(timeoutMs));
      타이머.unref?.();
    }
    signal?.addEventListener?.('abort', 중단, { once: true });
    자식.stdin?.on?.('error', () => {});
    try { 자식.stdin?.end?.(input === undefined ? undefined : input); } catch { /* 자식이 이미 끝남 */ }
  });
}

/**
 * 실제 원격 실행기: 대상('auto'|'worker')에 고정 원격 명령을 SSH로 돌린다(비동기 spawn, 정적 인자 배열만).
 *   signal · timeoutMs는 주소 조회(currentAddress · 주소얻기)와 ssh 자식 모두에 걸린다. onBeforeExecute는 주소를 얻은 뒤
 *   ssh 자식을 띄우기 바로 직전에만 부른다 — 그 전에 중단되면 명령을 「실행함」으로 기록하지 않는다(GD7 · 카본 D3)
 */
async function 기본원격실행(대상, { remote, input, timeoutMs = 120_000, signal, onBeforeExecute } = {}) {
  const 시작 = Date.now();
  const 남은 = () => Math.max(1, timeoutMs - (Date.now() - 시작));
  const sig = signal ? { signal } : {};
  const 중단 = () => ({ code: null, aborted: true, notStarted: true, stdout: '', stderr: '시작 전에 중단됐어요.' });
  let 인자들;
  if (signal?.aborted) return 중단();
  if (대상 === 'auto') {
    const 노드 = await 자동화모듈();
    const 주소 = await 마감걸기(() => 노드.currentAddress({ ...sig }), 남은(), '주소를 시간 안에 얻지 못했어요.', signal);
    인자들 = 노드.sshArgs(주소);
  } else if (대상 === 'worker') {
    const 일꾼 = require('../일꾼서버.js');
    const 주소 = await 마감걸기(() => 일꾼.주소얻기({ 켜기: false, 최대기다림초: Math.max(1, Math.min(20, Math.floor(남은() / 1000))), ...sig }), 남은(), '주소를 시간 안에 얻지 못했어요.', signal);
    if (!주소) return { code: null, offline: true, stdout: '', stderr: '' };
    인자들 = 일꾼.ssh인자(주소);
  } else throw new Error('모르는 원격 대상');
  if (signal?.aborted) return 중단();
  onBeforeExecute?.();
  return 프로세스실행('ssh', [...인자들, remote], { input, timeoutMs: 남은(), signal });
}
기본원격실행.알림직접 = true;

/** 이 저장소의 node 도구를 비동기로 돌린다(동기 실행 없음). onBeforeExecute는 자식을 띄우기 직전에 부른다 */
async function 도구실행(repoRoot, 인자들, { timeoutMs = 240_000, signal, onBeforeExecute } = {}) {
  if (signal?.aborted) return { code: null, aborted: true, notStarted: true, stdout: '', stderr: '시작 전에 중단됐어요.' };
  onBeforeExecute?.();
  return 프로세스실행(process.execPath, 인자들, { cwd: repoRoot, timeoutMs, signal, maxBuffer: 2 * 1024 * 1024 });
}
도구실행.알림직접 = true;

const 마지막줄 = (s) => String(s || '').trim().split(/\r?\n/).filter(Boolean).slice(-3).join(' / ');

/**
 * worker-stop 결과 판정 — 잠금이 하나라도 바쁘면 실패(끄지 않음).
 * POWEROFF_ISSUED(sudo -n poweroff 성공 뒤에만 찍힘)가 있고 종료 코드가 0 · 255(전원이 꺼져 SSH가 끊김) · null(끊김 · 마감)일 때만 껐다고 본다(GD6)
 */
function 정지판정(r) {
  if (r?.offline) return { ok: true, summary: '32코어 작업 서버는 이미 꺼져 있어요.' };
  const out = String(r?.stdout || '');
  if (r?.code === 75 || /\bBUSY_SLOTS\b/.test(out)) return { ok: false, busy: true, error: 바쁨글 };
  if (/\bLOCK_OPEN_FAILED\b/.test(out)) return { ok: false, error: '작업 잠금을 열지 못해 서버를 끄지 않았어요.' };
  if (/\bPOWEROFF_FAILED\b/.test(out)) return { ok: false, error: `끄기 명령이 거절돼 서버를 끄지 않았어요: ${마지막줄(r?.stderr) || `종료 코드 ${r?.code}`}` };
  if (/\bPOWEROFF_ISSUED\b/.test(out) && (r?.code === 0 || r?.code === 255 || r?.code === null)) return { ok: true, summary: '모든 작업 슬롯이 비어 있어 32코어 작업 서버를 껐어요.' };
  return { ok: false, error: `서버를 끄지 못했어요: ${마지막줄(r?.stderr || out) || `종료 코드 ${r?.code}`}` };
}

/**
 * 기본 처리기 표 — 고정 명령만 부른다. 실행기 옵션(signal · timeoutMs · onBeforeExecute)은 처리기 인자 { 실행옵션 }으로 받는다.
 *   원격실행 · 도구실행을 주입할 수 있다(시험). 주입한 실행기가 onBeforeExecute를 스스로 부르지 않으면(알림직접 없음) 부르기 직전에 대신 부른다
 */
function 기본처리기들({ env, repoRoot = 뿌리, 원격실행 = 기본원격실행, 도구실행: 도구 = 도구실행, 연료옵션 = {} } = {}) {
  const 옵션붙임 = (실행기, o = {}) => {
    if (!실행기.알림직접 && o.onBeforeExecute) { o.onBeforeExecute(); const { onBeforeExecute: _x, ...나머지 } = o; return 나머지; }
    return o;
  };
  const 원격 = (대상, 덧, o = {}) => 원격실행(대상, { ...덧, ...옵션붙임(원격실행, o) });
  const 도구부름 = (인자들, o = {}) => 도구(repoRoot, 인자들, 옵션붙임(도구, o));
  const 원격결과 = async (대상, remote, 됨글, o) => {
    const r = await 원격(대상, { remote }, o);
    if (r?.offline) return { ok: false, error: '서버가 꺼져 있어 명령을 보내지 못했어요.' };
    if (r?.notStarted) return { ok: false, notStarted: true, error: '명령을 보내기 전에 멈췄어요(다음 동기화에 다시).' };
    return r?.code === 0 ? { ok: true, summary: `${됨글} ${마지막줄(r.stdout)}`.trim() } : { ok: false, error: `${마지막줄(r?.stderr || r?.stdout) || `종료 코드 ${r?.code}`}` };
  };
  const 도구결과 = async (인자들, 됨, o) => {
    const r = await 도구부름(인자들, o);
    if (r?.notStarted) return { ok: false, notStarted: true, error: '명령을 보내기 전에 멈췄어요(다음 동기화에 다시).' };
    return r?.code === 0 ? { ok: true, summary: 됨(r) } : { ok: false, error: 마지막줄(r?.stderr || r?.stdout) || `종료 코드 ${r?.code}` };
  };
  return {
    'auto-check-health': ({ 실행옵션 } = {}) => 원격결과('auto', 자동화원격['auto-check-health'], '점검 결과:', 실행옵션),
    'auto-run-collect': ({ 실행옵션 } = {}) => 원격결과('auto', 자동화원격['auto-run-collect'], '수집을 시작했어요.', 실행옵션),
    'auto-restart-timers': ({ 실행옵션 } = {}) => 원격결과('auto', 자동화원격['auto-restart-timers'], '타이머를 다시 켰어요.', 실행옵션),
    'worker-check-health': ({ 실행옵션 } = {}) => 도구결과([path.join(repoRoot, 'tools', '일꾼서버.js')], (r) => `점검 결과: ${마지막줄(r.stdout)}`, 실행옵션),
    'worker-wake': ({ 실행옵션 } = {}) => 도구결과([path.join(repoRoot, 'tools', '일꾼서버.js'), '--켜기'], () => '32코어 작업 서버를 켰어요.', 실행옵션),
    'worker-stop': async ({ 실행옵션 } = {}) => {
      const r = await 원격('worker', { remote: 일꾼정지원격, input: 일꾼정지스크립트 }, 실행옵션);
      if (r?.notStarted) return { ok: false, notStarted: true, error: '명령을 보내기 전에 멈췄어요(다음 동기화에 다시).' };
      return 정지판정(r);
    },
    'refresh-fuel': ({ 실행옵션 } = {}) => {
      실행옵션?.onBeforeExecute?.();
      const f = 연료통수집({ env, ...연료옵션 });
      const 셈 = f.providers.filter((p) => p.status !== 'unknown').length;
      return { ok: true, summary: `연료통을 새로 읽었어요(제공자 ${셈}곳, 만료 임박 크레딧 ${f.expiringCredits.length}개).`, fuel: f };
    },
  };
}

// 실제 tools/일꾼서버.js를 띄우는 명령 — 시험 자리에서는 원격실행 주입만으로는 열어 주지 않는다(카본 D5 · GD9)
const 도구명령들 = Object.freeze(['worker-check-health', 'worker-wake']);

/**
 * 조종석 명령 하나를 실행한다. 7종 밖의 action은 실행하지 않는다. 결과 글은 모두 조종석글을 거친다.
 *   handlers[action]가 있으면 그것을, 없으면 기본처리기(원격실행 · 도구실행 주입 가능)를 쓴다.
 *   시험 자리에서는 주입이 없으면 실행하지 않는다 — 원격 명령은 handlers나 원격실행, 도구 명령(worker-check-health · worker-wake)은
 *   handlers나 도구실행 주입이 있어야 한다(원격실행만 주입해도 실제 tools/일꾼서버.js는 띄우지 않는다).
 *   signal · 남은ms: 부르는 쪽 마감. 실제 실행 전(주소 조회 등)에 멈추면 started: false · aborted: true로 돌아온다
 *   onBeforeExecute: 실제 원격 · 도구 프로세스(주입 처리기는 부르기 직전)를 띄우기 바로 전에 한 번 불린다
 */
async function 안전명령실행(command, { handlers, env = process.env, repoRoot = 뿌리, 원격실행, 도구실행: 도구, 연료옵션, clock = () => new Date(), timeoutMs = 300_000,
  signal, 남은ms, onBeforeExecute } = {}) {
  const id = typeof command?.id === 'string' ? command.id.slice(0, 80) : '';
  const action = typeof command?.action === 'string' ? command.action : '';
  const 시작 = new Date(clock()).toISOString();
  let 시작됨 = false;
  const 알림 = () => { if (시작됨) return; 시작됨 = true; try { onBeforeExecute?.(); } catch { /* 기록 실패는 실행을 막지 않는다 */ } };
  const 끝 = (status, 덧 = {}) => ({ id, action: Object.hasOwn(명령들, action) ? action : 조종석글(action, 40), status, startedAt: 시작, finishedAt: new Date(clock()).toISOString(),
    resultSummary: 조종석글(덧.resultSummary || '', 한도.summary), errorSummary: 조종석글(덧.errorSummary || '', 한도.summary), started: 시작됨,
    ...(덧.aborted ? { aborted: true } : {}), ...(덧.fuel ? { fuel: 덧.fuel } : {}) });
  if (!Object.hasOwn(명령들, action)) return 끝('failed', { errorSummary: 허용안됨글 });
  const 주입 = handlers && typeof handlers[action] === 'function' ? handlers[action] : null;
  if (!주입 && 시험자리인가(env) && action !== 'refresh-fuel') {
    const 막음 = 도구명령들.includes(action) ? typeof 도구 !== 'function' : typeof 원격실행 !== 'function';
    if (막음) return 끝('failed', { errorSummary: 시험막음글 });
  }
  const 마감ms = Math.max(1, Math.min(timeoutMs, Number(남은ms) > 0 ? Number(남은ms) : timeoutMs));
  if (signal?.aborted) return 끝('failed', { errorSummary: '명령을 보내기 전에 멈췄어요(다음 동기화에 다시).', aborted: true });
  const 실행옵션 = { timeoutMs: 마감ms, onBeforeExecute: 알림, ...(signal ? { signal } : {}) };
  const 처리 = 주입 ? (o) => { 알림(); return 주입(o); }
    : 기본처리기들({ env, repoRoot, ...(원격실행 ? { 원격실행 } : {}), ...(도구 ? { 도구실행: 도구 } : {}), 연료옵션 })[action];
  try {
    const r = await 마감걸기(() => 처리({ env, repoRoot, action, id, 실행옵션 }), 마감ms, '제어 명령이 시간 안에 끝나지 않았어요.', signal);
    if (r?.ok) return 끝('done', { resultSummary: r.summary || `${명령들[action]}을 마쳤어요.`, fuel: r.fuel });
    return 끝('failed', { errorSummary: r?.busy ? 바쁨글 : (r?.error || '명령이 실패했어요.'), aborted: Boolean(r?.notStarted && !시작됨) });
  } catch (e) {
    // 실제 실행 전(주소 조회 등)에 마감 · 중단으로 멈췄으면 aborted — 부르는 쪽이 「실행함」으로 기록하지 않고 다음 회차에 다시 받는다
    return 끝('failed', { errorSummary: e?.message || e, aborted: !시작됨 && Boolean(signal?.aborted || e?.중단 || e?.마감) });
  }
}

// ── 동기화 ────────────────────────────────────────────────────────────────

function 상태폴더(env = process.env) {
  if (env?.SYNK_OPS_STATE_DIR) return path.resolve(env.SYNK_OPS_STATE_DIR);
  if (env?.LOCALAPPDATA) return path.join(env.LOCALAPPDATA, 'synk', 'ops');
  if (시험자리인가(env)) throw new Error('TEST_NO_STATE_DIR: 시험 자리에서는 LOCALAPPDATA나 SYNK_OPS_STATE_DIR를 주어야 해요.');
  return path.join(os.homedir(), 'AppData', 'Local', 'synk', 'ops');
}

function 원자쓰기(파일, 글) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(임시, 글, 'utf8');
  fs.renameSync(임시, 파일);
}
function 상태읽기(파일) {
  try {
    const v = JSON.parse(fs.readFileSync(파일, 'utf8'));
    return { updates: Array.isArray(v?.updates) ? v.updates.filter((x) => x && typeof x.id === 'string') : [],
      done: v?.done && typeof v.done === 'object' ? v.done : {}, lastGeneratedAt: typeof v?.lastGeneratedAt === 'string' ? v.lastGeneratedAt : null };
  } catch { return { updates: [], done: {}, lastGeneratedAt: null }; }
}
function 상태쓰기(파일, 판) {
  // 실행한 명령 id는 최근 200개만 남긴다(같은 명령을 두 번 돌리지 않는 데 쓴다)
  const done = Object.fromEntries(Object.entries(판.done || {}).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).slice(0, 200));
  원자쓰기(파일, `${JSON.stringify({ version: 1, ...판, done }, null, 2)}\n`);
}

function 갱신정리(x) {
  return { id: x.id, status: ['done', 'failed', 'running'].includes(x.status) ? x.status : 'failed', startedAt: x.startedAt || null, finishedAt: x.finishedAt || null,
    resultSummary: 조종석글(x.resultSummary || '', 한도.summary), errorSummary: 조종석글(x.errorSummary || '', 한도.summary) };
}

// 회사 서버 ops-cockpit.mjs의 열쇠 표(exactKeys라 모르는 열쇠가 하나라도 있으면 sync 전체가 400이다)
const 서버열쇠 = Object.freeze({
  provider: Object.freeze(['alias', 'id', 'label', 'provider', 'plan', 'totalAccounts', 'activeAccounts', 'remainingPct', 'usedPct', 'resetAt', 'status', 'note']),
  credit: Object.freeze(['alias', 'provider', 'amount', 'unit', 'expiresAt', 'daysLeft', 'status', 'note']),
  server: Object.freeze(['id', 'label', 'state', 'checkedAt', 'message', 'uptimeSec', 'cpuPct', 'memPct', 'diskPct', 'slotsBusy', 'slotsTotal', 'timers']),
  timer: Object.freeze(['name', 'state', 'lastRunAt', 'nextRunAt']),
});
const 연료상태들 = new Set(['ok', 'warn', 'low', 'empty', 'error', 'unknown']);
const 연료상태옮김 = (s) => (연료상태들.has(s) ? s : ({ danger: 'low' }[s] || 'unknown'));
const 크레딧상태들 = new Set(['ok', 'warn', 'danger', 'unknown']);
const 서버id들 = new Set(서버표.map((s) => s.id));
const 비율 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : undefined);
const 고른것 = (o, 열쇠들) => Object.fromEntries(열쇠들.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

/** 연료통 · 서버 줄을 서버가 받는 꼴로만 옮긴다(계정 수 · 별칭 · 크레딧 상태 · 수집 시각을 그대로 전달한다) */
function 서버꼴연료(fuel) {
  const providers = (Array.isArray(fuel?.providers) ? fuel.providers : []).slice(0, 20).map((p, i) => 고른것({
    ...p,
    alias: p?.alias || p?.label || `AI 구독 #${i + 1}`,
    id: p?.id || p?.provider || undefined,
    label: p?.label || p?.alias || undefined,
    provider: p?.provider || p?.id || undefined,
    totalAccounts: Number.isInteger(p?.totalAccounts) && p.totalAccounts >= 0 ? p.totalAccounts : undefined,
    activeAccounts: Number.isInteger(p?.activeAccounts) && p.activeAccounts >= 0 ? p.activeAccounts : undefined,
    remainingPct: 비율(p?.remainingPct), usedPct: 비율(p?.usedPct),
    status: 연료상태옮김(p?.status),
  }, 서버열쇠.provider));
  const expiringCredits = (Array.isArray(fuel?.expiringCredits) ? fuel.expiringCredits : []).slice(0, 50).map((c, i) => 고른것({
    ...c,
    alias: c?.alias || `무료 크레딧 #${i + 1}`,
    daysLeft: Number.isInteger(c?.daysLeft) ? c.daysLeft : undefined,
    status: 크레딧상태들.has(c?.status) ? c.status : undefined,
  }, 서버열쇠.credit));
  return {
    providers,
    expiringCredits,
    ...(typeof fuel?.collectedAt === 'string' && fuel.collectedAt ? { collectedAt: fuel.collectedAt } : {}),
    ...(typeof fuel?.creditError === 'string' && fuel.creditError ? { creditError: fuel.creditError } : {}),
  };
}
function 서버꼴서버들(servers) {
  const 본 = new Set();
  return (Array.isArray(servers) ? servers : []).filter((s) => s && 서버id들.has(s.id) && !본.has(s.id) && 본.add(s.id)).map((s) => {
    const 줄 = 고른것({
      ...s,
      state: s.state !== undefined ? 서버상태옮김(s.state) : 서버상태옮김(s.status),
      message: s.message ?? s.summary,
      slotsBusy: s.slotsBusy ?? s.busySlots, slotsTotal: s.slotsTotal ?? s.totalSlots,
    }, 서버열쇠.server);
    if (Array.isArray(줄.timers)) 줄.timers = 줄.timers.slice(0, 30).map((x) => 고른것(x || {}, 서버열쇠.timer)).filter((x) => typeof x.name === 'string' && x.name);
    return 줄;
  });
}

/** 올릴 판을 짓는다(서버 열쇠 표로만 옮기고, 모든 문자열을 깊이가림으로 한 번 더 거른다) */
function 스냅샷짓기({ fuel, servers, commandUpdates = [], 생성ms, clock = () => new Date() } = {}) {
  const ms = Number.isFinite(생성ms) ? 생성ms : new Date(clock()).getTime();
  const snapshot = 깊이가림({
    version: 1,
    generatedAt: new Date(ms).toISOString(),
    fuel: 서버꼴연료(fuel),
    servers: 서버꼴서버들(servers),
    commandUpdates: commandUpdates.map(갱신정리).slice(0, 한도.updates),
  });
  return { snapshot, bytes: Buffer.byteLength(JSON.stringify(snapshot)) };
}

/**
 * 한 번 동기화한다. dryRun(기본)은 판만 만들고 로그인 · 네트워크 · 서버 탐지 0회(주입한 probe만 부른다).
 *   실행: 잠금 → 연료통 · 서버 상태 → 로그인 → sync(밀린 commandUpdates 포함) → pendingCommands 실행(이미 실행한 id는 다시 돌리지 않음) →
 *   결과를 상태 파일에 원자 저장 → 두 번째 sync(결과 + 새 텔레메트리) → finally 로그아웃.
 */
async function 동기화실행({ env = process.env, repoRoot = 뿌리, connect, dryRun = true, boardFile, creditFn, probeAuto, probeWorker, handlers, 원격실행, 도구실행: 도구,
  stateFile, 운영상태폴더, clock = () => new Date(), signal, 시간제한ms, timeoutMs = 기본시간ms, logout = !(env || process.env).SYNK_WORKSPACE_SESSION } = {}) {
  const 마감 = Number(시간제한ms) > 0 ? Date.now() + Number(시간제한ms) : null;
  const 중단됨 = () => Boolean(signal?.aborted || (마감 !== null && Date.now() >= 마감));
  const 연료옵션 = { ...(boardFile !== undefined ? { boardFile } : {}), ...(creditFn ? { creditFn } : {}), clock };
  const 연료 = () => 연료통수집({ env, ...연료옵션 });
  if (dryRun) {
    // 미리보기는 주입한 탐지기만 부른다 — 한쪽만 주입했으면 빠진 쪽은 실제 GCE · SSH 기본 탐지기 대신 스텁을 넣는다(GD10)
    const 미리글 = '미리보기에서는 서버를 보지 않았어요.';
    const 스텁 = async () => ({ state: 'unknown', message: 미리글 });
    const 서버들 = probeAuto || probeWorker
      ? await 서버상태수집({ env, probeAuto: probeAuto || 스텁, probeWorker: probeWorker || 스텁, timeoutMs, clock })
      : 서버표.map((s) => 서버줄(s, { message: 미리글, checkedAt: new Date(clock()).toISOString() }));
    const 판 = 스냅샷짓기({ fuel: 연료(), servers: 서버들, clock });
    return { ok: true, sent: false, bytes: 판.bytes, snapshot: 판.snapshot };
  }
  if (시험자리인가(env) && typeof connect !== 'function' && String(env?.SYNK_OPS_COCKPIT_SYNC_ALLOW_TEST || '') !== '1') {
    return { ok: false, skipped: true, reason: 'TEST_NO_CONNECT' };
  }
  // stateFile을 주지 않았으면 운영사본.js가 넘긴 운영상태폴더를 먼저 쓴다(카본 D4)
  const 상태파일 = path.resolve(stateFile || path.join(운영상태폴더 ? path.resolve(운영상태폴더) : 상태폴더(env), 'ws-cockpit-sync.json'));
  const { OS잠금 } = require('./OS잠금.js');
  fs.mkdirSync(path.dirname(상태파일), { recursive: true });
  const 잠금 = OS잠금(상태파일.replace(/\.json$/i, '') + '.lock.sqlite', { 기다림ms: 2000 });
  if (잠금.busy) return { ok: false, skipped: true, reason: 'BUSY' };
  let ws = null;
  let 직전ms = 0;
  const 다음ms = () => { const 지금 = new Date(clock()).getTime(); const ms = 직전ms && 직전ms - 지금 < 4 * 60_000 ? Math.max(지금, 직전ms + 1) : 지금; 직전ms = ms; return ms; };
  const 시간끝 = (단계) => ({ ok: false, timeout: true, sent: Boolean(ws), 단계, error: '서버 조종석 동기화 시간제한에 걸려 멈췄어요(다음 동기화에 이어서).' });
  let 연료판 = null; let 서버들 = null;
  // 끌기: false — 결과 회신 전용 두 번째 sync는 pullCommands:false로 보내 그 사이 들어온 새 명령이 실행되지 않은 채
  //   dispatchedAt으로 잠기지 않게 한다(GD4)
  const 보내기 = async (updates, { 끌기 = true } = {}) => {
    const 판 = 스냅샷짓기({ fuel: 연료판, servers: 서버들, commandUpdates: updates, 생성ms: 다음ms(), clock });
    if (판.bytes > 한도.bytes) throw new Error('조종석 판이 너무 커서 올리지 않았어요.');
    if (!끌기) 판.snapshot.pullCommands = false;
    상태쓰기(상태파일, { ...상태읽기(상태파일), lastGeneratedAt: 판.snapshot.generatedAt });
    const r = await ws.post(경로들.sync, 판.snapshot, ...(signal ? [{ signal }] : []));
    return { 판, r };
  };
  const 덜기 = (판) => {
    const s = 상태읽기(상태파일); const 보냄 = new Set(판.snapshot.commandUpdates.map((x) => x.id));
    상태쓰기(상태파일, { ...s, updates: s.updates.filter((x) => !보냄.has(x.id)) });
  };
  try {
    const 처음 = 상태읽기(상태파일);
    직전ms = Date.parse(처음.lastGeneratedAt) || 0;
    연료판 = 연료();
    서버들 = await 서버상태수집({ env, probeAuto, probeWorker, timeoutMs, clock });
    if (중단됨()) return 시간끝('로그인 전');
    const open = connect || ((o) => require('../작업실예약.js').connect({ ...(signal ? { fetchImpl: (u, i = {}) => fetch(u, { ...i, signal }) } : {}), ...o }));
    ws = await open(signal ? { signal } : {});
    if (중단됨()) return 시간끝('로그인 뒤');
    const 첫 = await 보내기(처음.updates);
    if (!첫.r || 첫.r.ok !== true) throw new Error('서버 조종석 동기화 응답을 확인하지 못했어요.');
    덜기(첫.판);
    const 명령목록 = Array.isArray(첫.r.pendingCommands) ? 첫.r.pendingCommands : [];
    const 실행결과 = [];
    for (const c of 명령목록) {
      if (중단됨()) return 시간끝('명령 실행 중');
      if (!c || typeof c.id !== 'string' || !c.id) continue;
      if (상태읽기(상태파일).done[c.id]) continue;   // 이미 실행한 명령은 다시 돌리지 않는다(결과는 updates에 남아 있거나 이미 회신됐다)
      // 실제 원격 · 도구 프로세스를 띄우기 바로 직전에만(onBeforeExecute) 「실행함」 표시와 실패 폴백 결과를 남긴다 — 실행 중 PC가 꺼져도
      // 다음 회차가 같은 명령(예: 서버 끄기)을 다시 돌리지 않고, 주소 조회 같은 사전 단계에서 마감에 걸리면 표시가 없어 다음 회차에 다시 받는다(GD7 · 카본 D3)
      let 표시함 = false;
      const onBeforeExecute = () => {
        if (표시함) return;
        표시함 = true;
        const 때 = new Date(clock()).toISOString();
        const s = 상태읽기(상태파일);
        상태쓰기(상태파일, { ...s, done: { ...s.done, [c.id]: 때 },
          updates: [...s.updates.filter((x) => x.id !== c.id), 갱신정리({ id: c.id, status: 'failed', startedAt: 때, finishedAt: 때, errorSummary: '명령을 실행하던 중 PC 동기화가 끊겨 결과를 확인하지 못했어요. 서버 상태를 다시 확인해 주세요.' })] });
      };
      const 남은ms = 마감 === null ? undefined : Math.max(1, 마감 - Date.now());
      const r = await 안전명령실행(c, { handlers, env, repoRoot, 원격실행, 도구실행: 도구, 연료옵션, clock, ...(signal ? { signal } : {}), ...(남은ms ? { 남은ms } : {}), onBeforeExecute });
      if (r.fuel) 연료판 = r.fuel;
      const { fuel: _f, started: _s, aborted: _a, ...갱신 } = r;
      // 실행하기 전에 멈춘 명령은 아무것도 남기지 않는다 — 서버가 회신 전까지 다시 내려보낸다
      if (!표시함 && r.aborted) { if (중단됨()) return 시간끝('명령 실행 전'); continue; }
      if (!표시함) { const s0 = 상태읽기(상태파일); 상태쓰기(상태파일, { ...s0, done: { ...s0.done, [c.id]: new Date(clock()).toISOString() } }); }
      실행결과.push(갱신);
      const s2 = 상태읽기(상태파일);
      상태쓰기(상태파일, { ...s2, updates: [...s2.updates.filter((x) => x.id !== 갱신.id), 갱신정리(갱신)] });
    }
    let r2 = null;
    const 남은 = 상태읽기(상태파일).updates;
    if (실행결과.length || 남은.length) {
      if (중단됨()) return 시간끝('두 번째 동기화 전');
      if (실행결과.some((x) => /^(auto|worker)-/.test(x.action))) 서버들 = await 서버상태수집({ env, probeAuto, probeWorker, timeoutMs, clock });
      try {
        const 둘 = await 보내기(남은, { 끌기: false });
        r2 = 둘.r;
        if (r2?.ok === true) 덜기(둘.판);
      } catch (e) { r2 = { ok: false, error: 조종석글(e?.message || e, 200) }; }
    }
    // 두 번째(결과 회신) sync가 실패하면 결과는 상태 파일에 남아 다음 회차에 회신되지만, 이번 회차는 실패로 알린다(GD8 · 카본 D7)
    const second = r2?.error ? r2 : 응답요약(r2);
    const 둘째실패 = Boolean(r2 && (r2.ok !== true || r2.error));
    return { ok: !둘째실패, sent: true, bytes: 첫.판.bytes, first: 응답요약(첫.r), second, executed: 실행결과,
      ...(둘째실패 ? { secondFailed: true, error: `결과 회신(두 번째 동기화)이 실패했어요: ${조종석글(r2?.error || r2?.reason || '응답을 확인하지 못했어요.', 200)} 결과는 다음 동기화에 다시 보내요.` } : {}) };
  } catch (e) {
    if (중단됨()) return 시간끝('응답 대기');
    return { ok: false, sent: Boolean(ws), error: 조종석글(e?.message || e, 300) };
  } finally {
    if (ws && logout) { try { await ws.post(경로들.logout, {}); } catch { /* 세션은 서버 기한에 끝난다 */ } }
    잠금.풀기();
  }
}
const 응답요약 = (r) => (r && typeof r === 'object' ? { ok: r.ok === true, stored: r.stored === true, reason: r.reason || '', revision: r.revision ?? null } : null);

/** 운영사본.js 앞뒤에서 부르는 동기화 — 예외를 내지 않고 시간제한ms(기본 10초) 안에 돌아온다 */
async function 비차단동기화({ env = process.env, 시간제한ms = 10_000, ...옵션 } = {}) {
  try {
    if (String(env?.SYNK_OPS_COCKPIT_SYNC || '').trim().toLowerCase() === 'off') return { ok: true, skipped: true, reason: 'OFF' };
    if (시험자리인가(env) && typeof 옵션.connect !== 'function' && String(env?.SYNK_OPS_COCKPIT_SYNC_ALLOW_TEST || '') !== '1') return { ok: false, skipped: true, reason: 'TEST_NO_CONNECT' };
    const ac = new AbortController();
    let 타이머;
    const 늦음 = new Promise((res) => {
      타이머 = setTimeout(() => { ac.abort(); res({ ok: false, timeout: true, error: `서버 조종석 동기화가 ${Math.round(시간제한ms / 1000)}초 안에 끝나지 않았어요.` }); }, 시간제한ms);
      타이머.unref?.();
    });
    try {
      return await Promise.race([동기화실행({ env, dryRun: false, ...옵션, signal: ac.signal, 시간제한ms }).catch((e) => ({ ok: false, error: 조종석글(e?.message || e, 300) })), 늦음]);
    } finally { clearTimeout(타이머); }
  } catch (e) { return { ok: false, error: 조종석글(e?.message || e, 300) }; }
}

module.exports = {
  연료통수집, 서버상태수집, 안전명령실행, 동기화실행, 비차단동기화, 스냅샷짓기, 조종석글, 깊이가림, 정지판정, 기본처리기들, 기본원격실행, 도구실행, 프로세스실행,
  숫자읽기, 남은비율, 보드줄들, 시험막음글, 도구명령들, 일꾼정지원격,
  명령들, 일꾼잠금들, 일꾼정지스크립트, 자동화원격, 경로들, 한도, 바쁨글, 허용안됨글, 서버열쇠, 서버상태옮김, 서버꼴연료, 서버꼴서버들,
};
