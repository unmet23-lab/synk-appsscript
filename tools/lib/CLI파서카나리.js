'use strict';
/**
 * 일일 Claude CLI 파서 카나리(2026-12-12 설계 A3, docs/설계_솔리오_구독인증_근본보호_20261212.md).
 *
 * 고객 PC의 Claude Code가 자동 업데이트로 `/usage` 모양을 바꾸면 솔리오 사용량 파서(desktop/src/subscription-common.cjs)와
 * 공모지도-클로드 주간 패턴이 먼저 깨진다. 아침 점검에서 이 PC의 실제 CLI로 하루 한 번 읽어 보고, 정상 구독 응답인데 못 읽을 때만 알린다.
 *
 * - 1순위: 솔리오의 정상 Claude 계정 가운데 accessToken이 5분 넘게 남은 가장 여유 있는 계정 하나를 refreshToken을 비운 격리 폴더에서 읽는다(원본 무접촉).
 * - 2순위: 밤새 모든 계정의 accessToken이 끝났으면, 여유 있는 계정부터 공용 갱신 락(acquireAuthLock, canary-refresh)을 잡아 본 첫 계정의
 *   원본 폴더로 `claude -p /usage`를 한 번 돌려 갱신과 읽기를 함께 확인한다(활성 세션이 있으면 그 계정은 건너뛴다).
 * - 정상 종료 · 구독 사용량 응답 표지가 있는데 파서나 공모 주간 패턴이 실패하면 format-broken, 오프라인 · 5xx · 429 · 시간 초과는 transient다.
 * - 정상 계정이 없거나 모두 다른 작업 중이거나 CLI가 없으면 skipped이고, 연속 2일 skipped이면 아침 점검에 싣는다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const 인증락 = require('../../desktop/src/claude-auth-lock.cjs');
const { parseClaudeUsage, stripAnsi, candidatePaths, commandFor } = require('../../desktop/src/subscription-common.cjs');

const 저장소 = path.resolve(__dirname, '..', '..');
const 기본상태파일 = path.join(저장소, '.tmp', 'cli-parser-canary-state.json');
// tools/lib/공모지도-클로드.cjs의 주간 줄 패턴과 같은 글이다(그쪽이 바뀌면 같이 고친다).
const 공모주간패턴 = /^Current week \(all models\): (\d+(?:\.\d+)?)% used(?:[ \t]*[·•|-](.*))?[ \t]*$/m;
// 형식 변경 표지는 사용량 줄 머리만 본다(첫 줄 「using your subscription」만 있고 조회가 실패한 응답을 형식 변경으로 오탐하지 않는다).
const 사용량표지 = /current\s+(?:session|week)/i;
const 조회실패 = /could not load usage|failed to load usage|unable to load usage|temporarily unavailable/i;
const 로그인필요 = /not logged in|please run \/login|invalid api key|oauth token (has )?expired|authentication_error|please (log|sign) ?in|reached its time limit|sign-in may have ended/i;
const 여유 = 5 * 60_000;
const 비울환경 = ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SSE_PORT', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_OAUTH_TOKEN'];

function JSON읽기(파일) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
}
const kst날짜 = ms => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

function 기본구독폴더() {
  try { return require('./클로드구독계정.js').기본구독폴더(process.env); } catch { return null; }
}

// claude를 한 번 돌린다. 시간 초과는 code -2, 실행 실패는 -1(솔리오 runTool과 같은 약속).
// spawn · 안전망ms는 시험에서 가짜 자식과 짧은 안전망을 넣으려고 받는다.
function 기본claude실행(파일, { spawn: 띄우기 = spawn, 안전망ms = 5000 } = {}) {
  return (args, { configDir = null, timeoutMs = 60_000 } = {}) => new Promise(resolve => {
    const env = { ...process.env };
    for (const k of 비울환경) delete env[k];
    if (configDir) env.CLAUDE_CONFIG_DIR = configDir; else delete env.CLAUDE_CONFIG_DIR;
    const { command, argv, verbatim } = commandFor(파일, args, { platform: process.platform, env });
    let out = '', err = '', 끝 = false, 시간초과 = false, 시작됨 = false, 안전망 = null, 닫힘 = false, 닫힘알림 = null;
    // 종료대기: 자식이 실제로 닫히거나(close) 실행 실패(error)로 끝났음을 알리는 약속.
    const 종료약속 = new Promise(r => { 닫힘알림 = r; });
    const 닫힘확인 = () => { if (닫힘) return; 닫힘 = true; 닫힘알림(); };
    const child = 띄우기(command, argv, { cwd: os.tmpdir(), env, windowsVerbatimArguments: verbatim, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const 마침 = r => {
      if (끝) return; 끝 = true; clearTimeout(시계); clearTimeout(안전망);
      resolve({ ...r, 종료됨: 닫힘, 종료대기: 닫힘 ? Promise.resolve() : 종료약속 });
    };
    // 시간 초과면 프로세스 트리를 끊고, 자식이 실제로 닫힌 뒤에 끝낸다(Windows에서 아직 살아 있는 claude가 쓰는 동안 락을 놓거나 격리 폴더를 지우지 않게).
    // 닫힘 알림이 끝내 오지 않는 극단 상황만 5초 안전망으로 마치되, 종료됨: false와 종료대기를 실어 부른 쪽이 실제 종료까지 락 · 격리 폴더를 쥐게 한다.
    const 시계 = setTimeout(() => {
      시간초과 = true;
      if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
      else { try { child.kill('SIGKILL'); } catch { /* 이미 끝남 */ } }
      안전망 = setTimeout(() => 마침({ code: -2, out, err }), 안전망ms);
      안전망.unref?.();
    }, timeoutMs);
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', d => { out = (out + d).slice(-262144); });
    child.stderr.on('data', d => { err = (err + d).slice(-65536); });
    child.once('spawn', () => { 시작됨 = true; });
    // 실행 자체가 실패한 error(ENOENT 등, spawn 전)만 종료로 본다. 이미 떠 있는 자식의 kill 실패 error는 종료 확정이 아니므로
    // 실제 close까지 종료대기를 유지한다(시간 초과 뒤라면 안전망이 종료됨: false로 마친다).
    child.on('error', e => {
      if (시작됨 || 시간초과) return;
      닫힘확인();
      마침({ code: -1, out, err: `${err}\n${e.message}` });
    });
    child.once('close', code => { 닫힘확인(); 마침(시간초과 ? { code: -2, out, err } : { code: code ?? -1, out, err }); });
  });
}

// 한 번 읽은 결과를 나눈다. 숫자를 못 뽑았어도 정상 종료 · 구독 응답 표지가 함께 있을 때만 형식 변경이다.
// 순서: 시간 초과 → 로그인 필요 → 명시적 조회 실패 → 비정상 종료 → (정상 종료) 세션 · 주간 · 공모 주간 파서 확인 → 정상 → 그 밖.
// 부분 출력 · 일부 숫자가 있어도 앞의 실패 갈래를 먼저 가른다(세션 숫자만 있고 주간이 「Could not load」인 응답을 정상으로 보지 않는다).
function 분류(r, 지금ms) {
  if (r?.code === -2) return { status: 'transient', reason: 'timeout' };
  const 글 = stripAnsi(`${r?.out || ''}\n${r?.err || ''}`);
  if (로그인필요.test(글)) return { status: 'login', reason: 'needs-login' };
  if (조회실패.test(글)) return { status: 'transient', reason: 'usage-load-failed' };
  if (r?.code !== 0) return { status: 'transient', reason: `exit-${r?.code ?? 'unknown'}` };
  const usage = parseClaudeUsage(r.out || '', new Date(지금ms));
  const contest = 공모주간패턴.exec(stripAnsi(r.out || ''));
  const 세션줄있음 = /^[\s│┃┆║•·\-*]*Current\s+session\b/im.test(글);
  const 주간줄있음 = /^[\s│┃┆║•·\-*]*Current\s+week\b/im.test(글);
  const snippet = stripAnsi(r.out || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 6).join(' / ').slice(0, 300);
  if (세션줄있음 && !usage.session) return { status: 'format-broken', reason: 'usage-session-parser', snippet };
  if (주간줄있음 && !usage.weekly) return { status: 'format-broken', reason: 'usage-weekly-parser', snippet };
  if (!contest && 주간줄있음) return { status: 'format-broken', reason: 'contest-weekly-pattern', snippet };
  if ((usage.weekly || usage.session) && contest) return { status: 'ok', usedPercent: usage.weekly?.usedPercent ?? Number(contest[1]) };
  if (사용량표지.test(글)) return { status: 'format-broken', reason: 'usage-parser', snippet };
  return { status: 'transient', reason: 'empty-output' };
}

// 솔리오 판에서 읽을 수 있는 Claude 계정(정상 · 다른 작업 중이라 잠시 비켜 선 계정 · 형식을 못 읽어 다시 확인할 계정, 자동 · 폴더 있음)을 주간 사용률이 낮은 순으로.
function 후보계정(구독폴더) {
  const 판 = JSON읽기(path.join(구독폴더, 'board.json'));
  const rows = Array.isArray(판?.rows) ? 판.rows : [];
  const 사용률 = row => { const n = Number(row?.live?.weekly?.usedPercent); return Number.isFinite(n) ? n : 101; };
  return rows
    .filter(row => row && row.service === 'claude' && row.source === 'auto' && (row.state === 'ok' || (row.state === 'error' && (row.errorKind === 'busy' || row.errorKind === 'parse-format'))) && typeof row.folder === 'string' && /^claude-[a-z0-9]{8}$/.test(row.folder))
    .map(row => ({ folder: row.folder, dir: path.join(구독폴더, 'accounts', row.folder), 사용률: 사용률(row) }))
    .filter(x => { try { return fs.statSync(x.dir).isDirectory(); } catch { return false; } })
    .sort((a, b) => a.사용률 - b.사용률);
}

// 시간 초과로 끊었지만 자식의 실제 종료를 아직 확인하지 못한 결과. 이때는 락과 격리 폴더를 종료 확인까지 쥐고 있는다.
const 아직살아있음 = r => r?.종료됨 === false && !!r?.종료대기;
function 종료뒤(r, 정리) {
  const 한번 = () => { try { return Promise.resolve(정리()).catch(() => {}); } catch { return undefined; } };
  if (아직살아있음(r)) Promise.resolve(r.종료대기).then(한번, 한번);
  else 한번();
}

async function 읽어보기(구독폴더, { claude실행, 지금ms, dbPath, ephemeralRoot, dryRun = false }) {
  const 후보 = 후보계정(구독폴더);
  if (!후보.length) return { status: 'skipped', reason: 'no-healthy-account' };
  const 판정 = (r, 계정, mode) => ({ ...분류(r, 지금ms), account: 계정.folder, mode });

  // 1순위: 격리 폴더(refreshToken 없음). 유효한 accessToken을 가진 계정을 여유 있는 순서대로 본다.
  // 격리 폴더를 못 만들었거나 조기 철회(login)로 끝나면 다음 신선한 계정을 먼저 격리로 시도하고, 모두 안 될 때만 아래로 내려간다.
  const 신선들 = 후보.filter(x => {
    const c = 인증락.readClaudeCredentials(x.dir);
    return c.hasFile && c.accessToken && Number.isFinite(c.expiresAt) && c.expiresAt > 지금ms + 여유;
  });
  for (const 신선 of 신선들) {
    const eph = 인증락.createEphemeralClaudeDir(신선.dir, { now: () => 지금ms, ...(ephemeralRoot ? { ephemeralRoot } : {}) });
    if (!eph.ok) continue;
    let r;
    try { r = await claude실행(['-p', '/usage'], { configDir: eph.dir, timeoutMs: 60_000 }); } finally { 종료뒤(r, () => eph.cleanup()); }
    const 결과 = 판정(r, 신선, 'ephemeral');
    if (결과.status !== 'login') return 결과;
  }

  // 마른실행은 원본 폴더를 갱신하지 않는다(refreshToken을 보내는 일은 실제 점검에서만).
  if (dryRun) return { status: 'skipped', reason: 'dry-run-expired' };

  // 2순위: 공용 갱신 락을 잡은 첫 계정의 원본 폴더로 한 번 갱신 겸 읽기. 활성 세션 · 다른 갱신 중인 계정은 건너뛴다.
  let 바쁨 = 0, 풀림 = 0;
  for (const 계정 of 후보) {
    const lock = await 인증락.acquireAuthLock(계정.dir, { purpose: 'canary-refresh', waitForSessions: false, timeoutMs: 2000, ...(dbPath ? { dbPath } : {}) });
    if (!lock.ok) { 바쁨++; continue; }
    let r;
    try { r = await claude실행(['-p', '/usage'], { configDir: 계정.dir, timeoutMs: 60_000 }); } finally {
      if (아직살아있음(r)) 종료뒤(r, () => lock.release());
      else await lock.release();
    }
    const 결과 = 판정(r, 계정, 'locked-refresh');
    if (결과.status === 'login') { 풀림++; continue; }
    return 결과;
  }
  return { status: 'skipped', reason: 바쁨 && !풀림 ? 'all-busy' : 풀림 && !바쁨 ? 'all-logged-out' : 'busy-or-logged-out' };
}

async function 실행({ 구독폴더, 상태파일 = 기본상태파일, claude실행 = null, 지금 = new Date(), dryRun = false, dbPath, ephemeralRoot, claude경로, claude경로찾기 = null } = {}) {
  const 지금ms = new Date(지금).getTime();
  let 결과, cliVersion = null;
  try {
    const 폴더 = 구독폴더 === undefined ? 기본구독폴더() : 구독폴더;
    let 부르기 = claude실행;
    if (!부르기) {
      const 찾기 = claude경로찾기 || (() => candidatePaths('claude', { platform: process.platform, env: process.env, home: os.homedir() }).find(p => fs.existsSync(p)));
      const 파일 = claude경로 || 찾기();
      부르기 = 파일 ? 기본claude실행(파일) : null;
    }
    if (!부르기) 결과 = { status: 'skipped', reason: 'cli-missing' };
    else if (!폴더 || !fs.existsSync(path.join(폴더, 'board.json'))) 결과 = { status: 'skipped', reason: 'no-subscriptions' };
    else {
      const v = await 부르기(['--version'], { timeoutMs: 20_000 });
      cliVersion = v?.code === 0 ? stripAnsi(v.out || '').split(/\r?\n/)[0].trim().slice(0, 60) || null : null;
      결과 = await 읽어보기(폴더, { claude실행: 부르기, 지금ms, dbPath, ephemeralRoot, dryRun });
    }
  } catch (e) {
    결과 = { status: 'transient', reason: `error:${String(e?.code || e?.message || e).slice(0, 60)}` };
  }
  if (결과.status === 'login') 결과 = { status: 'skipped', reason: 'all-logged-out' };

  // 연속 skipped 날 수(KST 날짜). 같은 날은 한 번만 세고, 바로 전날(KST 어제)에 건너뛴 기록이 있을 때만 이어 센다.
  // 하루라도 비었거나 그 사이 transient · ok · format-broken이 끼면 1부터 다시 센다. skipped가 아닌 날은 0으로 되돌린다.
  const 이전 = JSON읽기(상태파일) || {};
  const 오늘 = kst날짜(지금ms), 어제 = kst날짜(지금ms - 86400_000);
  const 이전연속 = Number.isInteger(이전.consecutiveSkippedDays) && 이전.consecutiveSkippedDays > 0 ? 이전.consecutiveSkippedDays : 0;
  const 이전날 = typeof 이전.lastSkippedDay === 'string' ? 이전.lastSkippedDay : null;
  let 연속 = 0, 마지막건너뜀 = null;
  if (결과.status === 'skipped') {
    if (이전날 === 오늘) 연속 = 이전연속 || 1;
    else if (이전날 === 어제) 연속 = (이전연속 || 1) + 1;
    else 연속 = 1;
    마지막건너뜀 = 오늘;
  }
  const 최종 = { ...결과, cliVersion, ...(결과.status === 'skipped' ? { consecutiveSkipped: 연속, alertSkipped: 연속 >= 2 } : {}) };
  if (!dryRun) {
    try {
      fs.mkdirSync(path.dirname(상태파일), { recursive: true });
      const 임시 = `${상태파일}.${process.pid}.tmp`;
      fs.writeFileSync(임시, JSON.stringify({
        schemaVersion: 1, lastRunAt: new Date(지금ms).toISOString(), lastStatus: 결과.status, lastReason: 결과.reason || null,
        cliVersion, consecutiveSkippedDays: 연속, lastSkippedDay: 마지막건너뜀,
      }, null, 2));
      fs.renameSync(임시, 상태파일);
    } catch { /* 상태를 못 써도 점검 결과는 돌려준다 */ }
  }
  return 최종;
}

// 아침 점검에 실을 한 줄. 알릴 일이 없으면 null.
function 아침점검이벤트(결과) {
  if (!결과 || typeof 결과 !== 'object') return null;
  if (결과.status === 'format-broken') {
    return {
      id: 'cli-parser-canary',
      kind: 'cli_parser_canary',
      needs_attention: true,
      notify: true,
      title: 'Claude CLI /usage 출력 형식 변경 감지',
      detail: `CLI ${결과.cliVersion || '버전 모름'}에서 ${결과.reason === 'contest-weekly-pattern' ? '공모지도 주간 줄' : '솔리오 사용량 파서'}가 정상 응답을 읽지 못했어요. 고객 PC에 퍼지기 전에 파서를 고쳐 주세요${결과.snippet ? ` · 출력: ${String(결과.snippet).slice(0, 160)}` : ''}`,
    };
  }
  if (결과.status === 'skipped' && 결과.alertSkipped) {
    const 일수 = 결과.consecutiveSkipped || 2;
    return {
      id: 'cli-parser-canary-skipped',
      kind: 'cli_parser_canary',
      needs_attention: true,
      notify: true,
      title: `Claude CLI 파서 카나리 연속 ${일수}일 건너뜀`,
      detail: `${일수}일째 확인하지 못했어요(${결과.reason || '까닭 모름'}). 솔리오 Claude 계정 로그인과 CLI 설치를 확인해 주세요.`,
    };
  }
  return null;
}

module.exports = { 실행, 아침점검이벤트, 분류, 공모주간패턴, 기본상태파일, 기본claude실행 };
