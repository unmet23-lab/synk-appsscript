#!/usr/bin/env node
'use strict';
/**
 * codex계정 — 그림 굽기용 GPT(Codex) 계정을 돌려 쓴다 (2026-10-17).
 *
 * 왜 있나: ChatGPT 구독의 주간 한도는 계정마다 따로 잡힌다. 본 계정(~/.codex)으로 그림을 굽다
 * 한도가 차면 같은 로그인을 쓰는 GPT 앱의 백엔드·헤르메스 작업까지 일주일 멈춘다(10-14).
 * 그래서 굽기는 보조 계정 폴더(CODEX_HOME)에서만 돌리고, 한도에 닿으면 다음 계정으로 바꿔 다시 부른다.
 * 본 계정과 같은 계정은 「예비」로만 넣는다 — 보조 계정이 모두 막혔을 때만 맨 마지막에 쓴다(10-17 유호님).
 * 보조 계정이 하나도 없을 때만 예전처럼 본 계정 폴더(~/.codex)로 부른다.
 *
 *   node tools/codex계정.js                        계정마다 이메일·요금제·주간 한도·막힌 시각
 *   node tools/codex계정.js --추가 [이름]           새 폴더를 만들고 로그인한다(브라우저 로그인은 유호님).
 *                                                  있는 이름을 주면 그 폴더만 다시 로그인한다.
 *   node tools/codex계정.js --예비 <이름>           로그인해 둔 폴더를 맨 마지막 예비로 넣는다(본 계정과 같아도 된다).
 *   node tools/codex계정.js --검수전용 <이름> [해제] 핵심 검수·아스트라 성역으로 격리(굽기 exec에서 절대 쓰지 않는다).
 *   node tools/codex계정.js exec <codex exec 인자…>  `codex exec` 대신 쓴다. 지시문은 표준입력으로 준다.
 *   종료 코드 3 — 쓸 수 있는 굽기 계정이 없다(모두 막힘·로그인 필요).
 *
 * 폴더·장부는 저장소 밖 ~/.codex-bake/<이름>/ 와 ~/.codex-bake/계정.json 이다. 토큰 파일은 열지 않고,
 * 이메일·한도는 Codex app-server(`account/read`·`account/rateLimits/read`)로만 읽는다.
 * 묵은 막힘(2026-12-03): 장부의 「막힘까지」는 한도 오류 문장에서 읽은 시각이라, 초기화권 등으로 한도가 일찍 풀려도 그 시각까지 계정을 쉬게 했다.
 * 같은 층(보조 → 예비)에 막히지 않은 계정이 없을 때만 막힌 계정의 실시간 한도를 다시 보고, 분명히 열려 있으면 막힘을 지우고 그 계정을 쓴다.
 * 인자 없이 보는 계정 표도 같은 판정으로 묵은 막힘을 지운다. 장부를 읽고 견주고 쓰는 일은 `계정.json.lock` 잠금 안에서 한다(2차 GA4).
 * 시험용 이음매: CODEX_BAKE_DIR(폴더 뿌리), CODEX_BIN(codex 대신 부를 파일), CODEX_CHECK_TIMEOUT_MS(다시 보기 한 번의 시간 한도, 기본 15초).
 */

const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const path = require('path');
const { spawn } = require('child_process');
/* 프로그램 찾기·Windows .cmd 감싸기·한도 창 가르기는 AI 구독 계정판과 같은 코드를 쓴다. */
const { candidatePaths, commandFor, codexWindows } = require('../desktop/src/ai-subscriptions.cjs');

/* 11-14 PC가 10시간 멈췄다(현장 노트 백업_업로드 #pc-hang-resource-timeout-20261114). ~/.codex-bake는 11-07에 D:로 옮긴 정션인데,
 * codex.exe가 정션을 거쳐 파일을 열 때 Windows가 리디렉션 신뢰 기록을 남기다 Defender 검사와 서로 잠금을 기다려 풀리지 않았다.
 * 계정 폴더(CODEX_HOME)는 정션을 풀어 실제 자리로 넘긴다. 폴더가 아직 없으면 받은 경로 그대로 쓴다. */
const 실제자리 = (p) => { try { return fs.realpathSync.native(p); } catch { return p; } };
const 뿌리 = 실제자리(process.env.CODEX_BAKE_DIR || path.join(os.homedir(), '.codex-bake'));
const 장부경로 = path.join(뿌리, '계정.json');
const 본설정 = path.join(os.homedir(), '.codex', 'config.toml');
/* 새 폴더에는 본 설정의 모델·로그인 방식만 옮긴다. 플러그인·notify·프로젝트 칸은 굽기에 필요 없다. */
const 옮길설정 = /^(model|forced_login_method|model_reasoning_effort|service_tier)\s*=/;
const 한도문구 = /(hit|reached) your usage limit|usage_limit_reached/i;
const 로그인문구 = /not logged in|please (re-?)?log ?in|401 unauthorized|refresh token|token (has )?expired/i;
const 이름꼴 = /^[a-z0-9-]{1,20}$/;
/* exec가 화면(stderr)에 내는 안내 줄의 계정 메일은 앞 두 글자만 보인다 — 굽기 출력을 편 폴더에 받아 둔 로그 38개가 메일째 공개 저장소에
 * 올라가 있었다(2026-11-11). 인자 없이 보는 계정 표는 그대로 다 보인다. */
const 메일가림 = (메일) => String(메일 || '').replace(/^(.{1,2})[^@]*(@.*)$/, '$1***$2');
const 계정없음 = 3;

/* ── 장부 ─────────────────────────────────────────────────────────────── */

function 장부() {
  if (!fs.existsSync(장부경로)) return { 계정: [] };
  try {
    const j = JSON.parse(fs.readFileSync(장부경로, 'utf8'));
    if (!j || typeof j !== 'object' || !Array.isArray(j.계정)) return { 계정: [], 손상: true };
    const 본이름 = new Set();
    for (const a of j.계정) {
      if (!a || typeof a !== 'object' || typeof a.이름 !== 'string' || !이름꼴.test(a.이름)) return { 계정: [], 손상: true };
      const k = a.이름.toLowerCase();
      if (본이름.has(k)) return { 계정: [], 손상: true };
      본이름.add(k);
    }
    return j;
  } catch {
    return { 계정: [], 손상: true };
  }
}

/** 검수전용 성역 계정의 메일(소문자) 집합 — 같은 메일로 로그인된 다른 이름의 폴더도 굽기에서 제외한다. */
function 성역메일집합(장) {
  return new Set((장.계정 || []).filter((a) => a.검수전용 && a.메일).map((a) => String(a.메일).toLowerCase()));
}
function 굽기제외인가(a, 성역메일) {
  return Boolean(a.검수전용 || (a.메일 && 성역메일.has(String(a.메일).toLowerCase())));
}

/** 장부 전체를 임시 파일에 쓴 뒤 바꿔 넣는다(반쪽 장부를 다른 굽기가 읽지 않게). 임시 파일 이름은 쓸 때마다 새로 짓고, 실패하면 지운다. */
function 장부쓰기(j) {
  fs.mkdirSync(뿌리, { recursive: true });
  const 임시 = `${장부경로}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(임시, JSON.stringify(j, null, 2) + '\n', 'utf8');
    fs.renameSync(임시, 장부경로);
  } catch (e) {
    try { fs.rmSync(임시, { force: true }); } catch { /* 정리 실패는 원래 오류를 덮지 않는다 */ }
    throw e;
  }
}

/* 장부 잠금(12-03 3차 GA1 · GA3 · GA5 — lib/오픈AI키.mjs 장부잠금과 같은 꼴) — 굽기 여럿이 같은 장부를 읽고 → 견주고 → 쓰는 사이에
 * 끼어들지 않게 `계정.json.lock`을 배타적으로 만든다. 잠금은 1ms 남짓의 로컬 JSON 쓰기만 감싸므로 남의 잠금을 임의로 지우지 않는다 —
 * 두 굽기가 묵은 잠금을 같이 지우다 새 잠금을 덮는 경합과, 깨진 잠금(null 등)에서의 무한 반복을 원천 차단한다. */
const 잠금경로 = `${장부경로}.lock`;
const 잠금기다림ms = 5000;
const 잠깐쉬기 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** 내가 만든 잠금(표 일치)만 지운다. Windows 백신 · 색인의 일시 잠금(EBUSY · EPERM)은 짧게 다시 시도한다. */
function 잠금풀기(표) {
  let 까닭 = '';
  for (let i = 0; i < 8; i++) {
    try {
      if (fs.readFileSync(잠금경로, 'utf8') !== 표) return;
      fs.rmSync(잠금경로, { force: true, maxRetries: 5, retryDelay: 20 });
      return;
    } catch (e) {
      if (e.code === 'ENOENT') return;
      까닭 = e.code || e.message;
      잠깐쉬기(20 + i * 15);
    }
  }
  process.stderr.write(`[codex계정] 장부 잠금(${path.basename(잠금경로)})을 풀지 못했다(${까닭}) — 다른 굽기가 돌고 있지 않으면 지운다\n`);
}

function 장부잠금(fn) {
  fs.mkdirSync(뿌리, { recursive: true });
  const 표 = `${process.pid}-${crypto.randomUUID()}`;
  const 끝때 = Date.now() + 잠금기다림ms;
  for (;;) {
    try {
      fs.writeFileSync(잠금경로, 표, { flag: 'wx' });
      break;
    } catch (e) {
      if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
    }
    if (Date.now() >= 끝때) {
      let 주인 = '모름';
      try { 주인 = fs.readFileSync(잠금경로, 'utf8').trim().slice(0, 80) || '비어 있음'; } catch { /* 그사이 풀림 */ }
      throw new Error(`장부 잠금(${path.basename(잠금경로)})을 ${잠금기다림ms / 1000}초 안에 잡지 못했다 — 주인 ${주인}(다른 굽기가 없으면 ${path.basename(잠금경로)}을 지운다)`);
    }
    잠깐쉬기(15 + Math.floor(Math.random() * 35));
  }
  try { return fn(); } finally { 잠금풀기(표); }
}

/** 굽기를 여럿 동시에 돌리므로 장부 잠금 안에서 다시 읽고, 그 계정 칸만 고쳐 임시 파일→교체로 쓴다. */
function 계정고치기(이름, 바꿀것) {
  장부잠금(() => {
    const j = 장부();
    if (j.손상) throw new Error('계정 장부(계정.json)가 손상되어 수정할 수 없다 — 먼저 파일을 확인한다');
    const a = j.계정.find((x) => x.이름 === 이름);
    if (a) Object.assign(a, 바꿀것);
    else j.계정.push({ 이름, ...바꿀것 });
    장부쓰기(j);
  });
}

/**
 * 묵은 막힘을 지운다 — 실시간 한도를 묻기 전에 읽어 둔 「막힘까지」 · 「막힌때」가 쓰기 직전의 장부와 그대로일 때만(12-03 GA4).
 * app-server를 기다리는 사이 다른 굽기가 그 계정의 새 한도를 적었으면 덮지 않고 false를 돌려준다 — 새 막힘을 옛 판정으로 지우지 않는다.
 * 읽기 → 견주기 → 쓰기는 장부 잠금 안에서 한다 — 견준 뒤 쓰기 전에 다른 굽기가 새 막힘을 적고 이 쓰기가 그것을 덮는 틈을 막는다(2차 GA4).
 */
function 묵은막힘지우기(이름, 앞막힘까지, 앞막힌때) {
  return 장부잠금(() => {
    const j = 장부();
    if (j.손상) return false;
    const a = j.계정.find((x) => x.이름 === 이름);
    if (!a || a.막힘까지 !== 앞막힘까지 || (a.막힌때 ?? null) !== (앞막힌때 ?? null)) return false;
    a.막힘까지 = null;
    장부쓰기(j);
    return true;
  });
}

/* ── codex 부르기 ─────────────────────────────────────────────────────── */

function codex(args) {
  const 시험 = process.env.CODEX_BIN;
  if (시험) return /\.[cm]?js$/i.test(시험) ? { command: process.execPath, argv: [시험, ...args], verbatim: false } : commandFor(시험, args, { platform: process.platform, env: process.env });
  const 파일 = candidatePaths('codex', { platform: process.platform, env: process.env, home: os.homedir() }).find((p) => fs.existsSync(p));
  if (!파일) throw new Error('codex를 찾지 못했다 — Codex CLI 설치를 확인한다');
  return commandFor(파일, args, { platform: process.platform, env: process.env });
}

/** 구독(ChatGPT 로그인)으로 부르는 codex에 넘기지 않는 API 키 변수 — 계정 폴더가 forced_login_method = "chatgpt"라 키가 섞이면
 *  로그인이 풀리거나 API 크레딧으로 새어 나갈 수 있다(2026-12-02 GPT 검수 API 크레딧 길 설계 검토). */
const 구독에서뺄키 = ['OPENAI_API_KEY', 'CODEX_API_KEY'];
/** 환경 복사본에서 위 변수를 지운다. Windows의 환경 변수는 대소문자를 가리지 않지만 복사한 객체의 키는 가린다 —
 *  `openai_api_key`처럼 적힌 것도 자식 프로세스로 넘어가므로 이름을 대문자로 맞춰 본다(12-02 카본 검수 A4). */
function 구독키지우기(env) {
  for (const k of Object.keys(env)) if (구독에서뺄키.includes(k.toUpperCase())) delete env[k];
  return env;
}

/** 이름이 없으면 본 계정(~/.codex)이다. API 키 변수는 늘 지운다. */
function 환경(이름) {
  const env = { ...process.env };
  구독키지우기(env);
  if (이름) env.CODEX_HOME = path.join(뿌리, 이름);
  else delete env.CODEX_HOME;
  return env;
}

/** Windows의 .cmd 감싸기는 cmd.exe만 죽으면 안쪽 codex가 남는다 — 나무째 끈다. */
function 끄기(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  else child.kill();
}

/** codex를 한 번 부른다. 출력은 그대로 흘려보내고 표준출력·표준오류의 끝부분만 따로 남겨 한도·로그인 문구를 본다. */
function 실행(이름, args, 입력) {
  return new Promise((resolve) => {
    const { command, argv, verbatim } = codex(args);
    const 끝 = { 출력: '', 오류: '' };
    const 담기 = (곳, d) => { 끝[곳] = (끝[곳] + d).slice(-65536); };
    const child = spawn(command, argv, {
      env: 환경(이름), windowsVerbatimArguments: verbatim, windowsHide: true,
      stdio: [입력 == null ? 'inherit' : 'pipe', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (d) => { 담기('출력', d); process.stdout.write(d); });
    child.stderr.on('data', (d) => { 담기('오류', d); process.stderr.write(d); });
    child.on('error', (e) => resolve({ code: -1, 출력: 끝.출력, 오류: `${끝.오류}\n${e}` }));
    child.on('close', (code) => resolve({ code, ...끝 }));
    if (입력 != null) {
      /* codex가 지시문을 다 읽기 전에 끝나면(시작하자마자 로그인 오류 등) 남은 쓰기가 EPIPE(Windows는 EOF)로 실패하고, 그 오류는 비동기 'error'로 온다.
       * 처리기가 없으면 이 도구가 죽어 장부에 로그인 · 한도를 적지 못하고 다음 계정으로도 못 넘어간다(12-09). 판정은 codex의 종료 코드와 오류 문장으로 하므로 삼킨다. */
      child.stdin.on('error', () => {});
      child.stdin.end(입력);
    }
  });
}

/**
 * Codex 자신이 낸 오류 문장들(차례대로). 사람용 출력은 표준오류의 `ERROR: …`(시작 전 실패는 `Error: …`) 줄,
 * `--json`이면 표준출력의 `error`·`turn.failed` 사건이다. 실패한 실행의 마지막 문장이 실패한 까닭이다
 * (0.163은 그 문장을 맨 끝에 두 번 찍는다). 모델 답과 모델이 읽은 파일 내용은 보지 않는다 —
 * 10-17 한도 문구를 인용한 현장 노트를 읽은 굽기가 성공하고도 세 계정을 모두 「막힘」으로 적었다.
 */
function 코덱스오류(r) {
  const 문장 = [];
  /* 색을 강제하면(FORCE_COLOR 등) `ERROR:` 앞뒤에 색 코드가 붙는다 — 벗기고 줄 맨 앞을 본다 */
  for (const 줄 of (r.오류 || '').replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/)) {
    const m = /^(?:ERROR|Error):\s*(.+)$/.exec(줄);
    if (m) 문장.push(m[1]);
  }
  for (const 줄 of (r.출력 || '').split(/\r?\n/)) {
    if (!줄.startsWith('{')) continue;
    let e;
    try { e = JSON.parse(줄); } catch { continue; }
    const 글 = e?.type === 'error' ? e.message : e?.type === 'turn.failed' ? e.error?.message : null;
    if (typeof 글 === 'string') 문장.push(글);
  }
  return 문장;
}

/**
 * app-server에 순서대로 묻고 결과 배열을 돌려준다(계정판 `codexSession`과 같은 주고받기). 제한ms 안에 다 못 받으면 받은 데까지만 돌려준다.
 * 마친 뒤에는 표준입력에 쓰지 않는다(12-09) — end 뒤의 write는 try/catch로 못 잡는 비동기 'error'(ERR_STREAM_WRITE_AFTER_END)로 오고,
 * 처리기가 없어 검수 도구째 죽었다(솔리오 설계 r1 아스트라 검토). 마지막 답과 같은 덩어리로 온 남은 줄도 처리하지 않는다.
 */
function 묻기(이름, 단계들, 제한ms = 60000) {
  return new Promise((resolve) => {
    const { command, argv, verbatim } = codex(['app-server']);
    const 결과 = [];
    let 버퍼 = '', 끝 = false, child = null;
    const 마침 = () => {
      if (끝) return;
      끝 = true; clearTimeout(시계);
      try { child.stdin.end(); } catch {}
      끄기(child);
      resolve(결과);
    };
    const 시계 = setTimeout(마침, 제한ms);
    const 보내기 = (m) => {
      if (끝) return;
      try { child.stdin.write(JSON.stringify(m) + '\n'); } catch {}
    };
    try {
      child = spawn(command, argv, { env: 환경(이름), windowsVerbatimArguments: verbatim, windowsHide: true });
    } catch { 마침(); return; }
    child.on('error', 마침);
    child.on('close', 마침);
    /* app-server가 먼저 끝나 파이프가 끊기면 쓰기가 EPIPE(Windows는 EOF)로, 마친 뒤 쓰기는 ERR_STREAM_WRITE_AFTER_END로 실패한다 — 받은 데까지로 마친다 */
    child.stdin.on('error', 마침);
    child.stdout.on('data', (d) => {
      if (끝) return;
      버퍼 += d;
      let 자리;
      while (!끝 && (자리 = 버퍼.indexOf('\n')) >= 0) {
        const 줄 = 버퍼.slice(0, 자리).trim();
        버퍼 = 버퍼.slice(자리 + 1);
        let m;
        try { m = JSON.parse(줄); } catch { continue; }
        if (m.id === 0) {
          보내기({ method: 'initialized' });
          if (단계들.length) 보내기({ id: 1, ...단계들[0] }); else 마침();
        } else if (m.id === 결과.length + 1) {
          결과.push(m.error ? { error: m.error } : m.result);
          if (결과.length < 단계들.length) 보내기({ id: 결과.length + 1, ...단계들[결과.length] }); else 마침();
        }
      }
    });
    보내기({ id: 0, method: 'initialize', params: { clientInfo: { name: 'synk-bake', title: 'SYNK 굽기 계정', version: '1.0.0' } } });
  });
}

const 계정읽기 = { method: 'account/read', params: {} };
const 한도읽기 = { method: 'account/rateLimits/read', params: {} };
const 창들 = (r) => codexWindows(r?.rateLimits || Object.values(r?.rateLimitsByLimitId || {})[0] || {});

/**
 * `account/rateLimits/read` 결과가 「지금 이 계정으로 부를 수 있다」를 분명히 보일 때만 true다. 오류 · 일반 사용 막힘 ·
 * 한도 도달 표시 · 지출 상한 도달 · 창 없음 · 숫자가 아닌 사용률 · 어느 창이든 100%면 false — 모르면 막힘을 그대로 둔다.
 */
function 한도판정(r) {
  if (!r || typeof r !== 'object' || r.error || r.ordinaryUsageAllowed === false) return false;
  const snap = r.rateLimits || Object.values(r.rateLimitsByLimitId || {})[0] || null;
  if (!snap || snap.rateLimitReachedType || snap.spendControlReached === true) return false;
  const 원시창 = [snap.primary, snap.secondary].filter(Boolean);
  if (원시창.length > 0 && 원시창.some((w) => typeof w.usedPercent !== 'number' || !Number.isFinite(w.usedPercent) || w.usedPercent < 0)) return false;
  const { session, weekly } = codexWindows(snap);
  const 창목록 = [weekly, session].filter(Boolean);
  return 창목록.length > 0 && 창목록.every((w) => typeof w.usedPercent === 'number' && Number.isFinite(w.usedPercent) && w.usedPercent >= 0 && w.usedPercent < 100);
}

/** 장부에 막혔다고 적힌 계정의 실시간 한도를 다시 본다(토큰 0). 시간 안에 못 읽으면 false. */
async function 한도열렸나(이름, 시간ms = Number(process.env.CODEX_CHECK_TIMEOUT_MS) || 15000) {
  const [r] = await 묻기(이름, [한도읽기], 시간ms);
  return 한도판정(r);
}

/* ── 한도가 풀리는 시각 ───────────────────────────────────────────────── */

/** "try again at Oct 21st, 2026 3:40 PM" · "try again at 3:40 PM" · "try again in 2 hours 5 minutes" */
function 풀리는시각(글, 지금 = new Date()) {
  const at = /try again at ([^\n.]+?(?:AM|PM))/i.exec(글);
  if (at) {
    const 글자 = at[1].replace(/(\d+)(st|nd|rd|th)\b/i, '$1').trim();
    const 시만 = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(글자);
    if (시만) {
      const d = new Date(지금);
      d.setHours((Number(시만[1]) % 12) + (/pm/i.test(시만[3]) ? 12 : 0), Number(시만[2]), 0, 0);
      if (d <= 지금) d.setDate(d.getDate() + 1);
      return d.getTime();
    }
    const ms = Date.parse(글자);
    if (Number.isFinite(ms)) return ms;
  }
  const inn = /try again in ([^\n.]+)/i.exec(글);
  if (inn) {
    const 단위 = { day: 864e5, hour: 36e5, minute: 6e4, second: 1e3 };
    let ms = 0;
    for (const [, n, u] of inn[1].matchAll(/(\d+)\s*(day|hour|minute|second)s?/gi)) ms += Number(n) * 단위[u.toLowerCase()];
    if (ms) return 지금.getTime() + ms;
  }
  return null;
}

/** 글에서 못 읽으면 app-server의 한도 창에서 다 쓴 창이 풀리는 시각을 쓴다. */
async function 한도에서풀림(이름) {
  const [r] = await 묻기(이름, [한도읽기]);
  const { session, weekly } = 창들(r);
  const 찬창 = [weekly, session].filter((w) => w && w.usedPercent >= 100 && w.resetsAt);
  return 찬창.length ? Math.max(...찬창.map((w) => w.resetsAt)) : null;
}

const 시각 = (ms) => {
  const d = new Date(ms), p = (n) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/* ── 명령 ─────────────────────────────────────────────────────────────── */

function 표준입력() {
  if (process.stdin.isTTY) return Promise.resolve(null);
  return new Promise((resolve) => {
    const 조각 = [];
    process.stdin.on('data', (d) => 조각.push(d));
    process.stdin.on('end', () => resolve(Buffer.concat(조각)));
    process.stdin.on('error', () => resolve(null));
  });
}

/**
 * 이번에 부를 계정. 보조 계정 층을 먼저 보고, 보조 계정을 하나도 쓸 수 없을 때만 예비 층으로 넘어간다.
 * 층마다 막히지 않은 계정이 있으면 그대로 쓴다(app-server를 부르지 않는다). 없으면 장부에 막혔다고 적힌 계정을 차례로 실시간 한도로 다시 보고,
 * 열려 있으면 묵은 막힘을 지우고 그 계정을 쓴다 — 주간 창이 초기화권 · 앞당긴 초기화로 일찍 풀리면 장부의 풀리는 시각보다 먼저 열린다.
 * 이번 굽기에서 이미 실행해 본 계정은 다시 보지 않고, 한 계정은 한 번만 다시 본다.
 * 다시 보기는 한 번에 최대 15초가 걸린다 — 그사이 먼저 본 계정의 「막힘까지」가 지나거나 다른 굽기가 장부를 고칠 수 있으므로
 * 다시 본 뒤에는 장부를 새로 읽어 열린 계정부터 다시 찾고, 한 바퀴에서 한 번이라도 다시 봤으면 보조 → 예비 층을 한 번 더 훑는다(12-03 GA5).
 * 더 다시 볼 계정이 없는 바퀴에서 끝난다 — 다시 본 계정은 재확인함에 쌓이므로 app-server를 더 부르지 않고 멈춘다.
 * 예비를 돌려주기 직전에는 장부와 시계를 새로 보고 그사이 막힘이 풀린 보조 계정이 있으면 그 보조 계정을 돌려준다 —
 * 예비의 실시간 한도를 기다리는 15초 사이 보조 계정의 「막힘까지」가 지날 수 있다(12-03 2차 GA5). 이미 지운 예비의 묵은 막힘은 그대로 둔다(맞는 상태다).
 */
function 열린보조(시도한) {
  const 지금 = Date.now();
  const 장 = 장부();
  if (장.손상) return null;
  const 성역메일 = 성역메일집합(장);
  return 장.계정.find((x) => !굽기제외인가(x, 성역메일) && !x.예비 && !시도한.has(x.이름) && !x.로그인필요 && !(x.막힘까지 > 지금)) || null;
}

async function 다음계정(시도한, 재확인함) {
  for (;;) {
    let 다시보기함 = false;
    for (const 예비여부 of [false, true]) {
      for (;;) {
        const 지금 = Date.now();
        const 장 = 장부();
        if (장.손상) return null;
        const 성역메일 = 성역메일집합(장);
        const 층 = 장.계정.filter((a) => !굽기제외인가(a, 성역메일) && !!a.예비 === 예비여부 && !시도한.has(a.이름) && !a.로그인필요);
        const 열린 = 층.find((a) => !(a.막힘까지 > 지금));
        if (열린) return (예비여부 && 열린보조(시도한)) || 열린;
        const a = 층.find((x) => !재확인함.has(x.이름) && x.막힘까지 > 지금);
        if (!a) break;
        재확인함.add(a.이름);
        다시보기함 = true;
        /* 묻기 전에 읽은 막힘 — 기다리는 사이 다른 굽기가 새 막힘을 적었으면 지우지 않는다(GA4) */
        const 앞막힘 = a.막힘까지, 앞막힌때 = a.막힌때 ?? null;
        if (!(await 한도열렸나(a.이름))) continue;
        if (!묵은막힘지우기(a.이름, 앞막힘, 앞막힌때)) continue;
        /* 재확인 대기 중 다른 프로세스가 검수전용·로그인필요로 바꿨으면 반환하지 않고 최신 장부 기준으로 다시 고른다 */
        const 최신장 = 장부();
        if (최신장.손상) return null;
        const 최신성역메일 = 성역메일집합(최신장);
        const 최신a = 최신장.계정.find((x) => x.이름 === a.이름);
        if (!최신a || 굽기제외인가(최신a, 최신성역메일) || 최신a.로그인필요) continue;
        process.stderr.write(`[codex계정] ${최신a.이름}(${메일가림(최신a.메일)}) 묵은 막힘 해제 — 실시간 한도가 열려 다시 쓴다\n`);
        const 보조 = 예비여부 ? 열린보조(시도한) : null;
        if (보조) {
          process.stderr.write(`[codex계정] 그사이 보조 ${보조.이름}(${메일가림(보조.메일)})의 막힘이 풀려 예비보다 먼저 쓴다\n`);
          return 보조;
        }
        return { ...최신a, 막힘까지: null };
      }
    }
    if (!다시보기함) return null;
  }
}

async function 굽기(args) {
  const 입력 = await 표준입력();
  const 첫장부 = 장부();
  if (첫장부.손상) {
    process.stderr.write(`[codex계정] 굽기 장부(${장부경로})를 읽지 못했다(손상) — 안전을 위해 본 계정(~/.codex)으로 넘어가지 않고 종료한다.\n`);
    return 계정없음;
  }
  if (!첫장부.계정.length) {
    process.stderr.write('[codex계정] 굽기 계정이 아직 없다 — 본 계정으로 부른다(--추가로 계정을 더한다)\n');
    return (await 실행(null, ['exec', ...args], 입력)).code ?? 1;
  }
  const 시도한 = new Set(), 재확인함 = new Set();
  for (;;) {
    const 후보 = await 다음계정(시도한, 재확인함);
    if (!후보) {
      const 지금 = Date.now();
      const 최신장 = 장부();
      const 성역메일 = 성역메일집합(최신장);
      const 전체 = [...최신장.계정].sort((a, b) => !!굽기제외인가(a, 성역메일) - !!굽기제외인가(b, 성역메일) || !!a.예비 - !!b.예비);
      const 굽기대상 = 전체.filter((a) => !굽기제외인가(a, 성역메일));
      const 줄들 = 전체.map((a) => {
        const 성역임 = 굽기제외인가(a, 성역메일);
        return `  ${a.이름} ${메일가림(a.메일)}${성역임 ? '(검수전용·제외)' : a.예비 ? '(예비)' : ''} — ${성역임 ? '핵심 검수 전용 성역(굽기 제외)' : a.로그인필요 ? '로그인 필요' : a.막힘까지 > 지금 ? `${시각(a.막힘까지)}에 풀림` : '이번에 실패'}`;
      });
      /* 부르는 쪽(lib/뜻검사GPT.js)은 「모두 한도」일 때만 API 크레딧으로 잇는다 — 로그인 필요 · 한도 밖 실패가 섞이면 그렇다고 밝힌다(12-03 GA1) */
      const 모두한도 = 굽기대상.length > 0 && 굽기대상.every((a) => !a.로그인필요 && a.막힘까지 > 지금);
      process.stderr.write(`[codex계정] 쓸 수 있는 굽기 계정이 없다(${모두한도 ? '모두 한도' : '로그인 필요·실패 포함'}). 본 계정 폴더(~/.codex)로는 넘어가지 않는다.\n${줄들.join('\n')}\n`);
      return 계정없음;
    }
    const 지금 = Date.now();
    시도한.add(후보.이름);
    if (후보.예비) process.stderr.write(`[codex계정] 보조 계정이 모두 막혀 예비 ${후보.이름}(${메일가림(후보.메일)})로 굽는다\n`);
    const r = await 실행(후보.이름, ['exec', ...args], 입력);
    /* 한도·로그인은 실패한 실행에서 Codex의 마지막 오류 문장으로만 본다. 풀리는 시각도 그 문장에서 읽는다 */
    const 오류 = r.code !== 0 ? 코덱스오류(r).pop() : undefined;
    if (오류 && 한도문구.test(오류)) {
      const 풀림 = 풀리는시각(오류) ?? (await 한도에서풀림(후보.이름)) ?? 지금 + 36e5;
      계정고치기(후보.이름, { 막힘까지: 풀림, 막힌때: 지금 });
      process.stderr.write(`\n[codex계정] ${후보.이름} 한도 — ${시각(풀림)}에 풀림. 다음 계정으로 다시 부른다\n`);
      continue;
    }
    if (오류 && 로그인문구.test(오류)) {
      계정고치기(후보.이름, { 로그인필요: true });
      process.stderr.write(`\n[codex계정] ${후보.이름} 로그인이 풀렸다(--추가 ${후보.이름}로 다시). 다음 계정으로 다시 부른다\n`);
      continue;
    }
    계정고치기(후보.이름, { 마지막사용: 지금 });
    return r.code ?? 1;
  }
}

async function 추가(이름) {
  const 기존장 = 장부();
  if (기존장.손상) throw new Error('계정 장부(계정.json)가 손상되어 추가할 수 없다 — 먼저 파일을 확인한다');
  const 있는 = 기존장.계정;
  if (!이름) {
    let n = 1;
    while (있는.some((a) => a.이름 === `bake${n}`)) n++;
    이름 = `bake${n}`;
  }
  if (!이름꼴.test(이름)) throw new Error(`이름은 영문 소문자·숫자·- 20자까지: ${이름}`);
  const 폴더 = path.join(뿌리, 이름);
  fs.mkdirSync(폴더, { recursive: true });
  const 설정 = path.join(폴더, 'config.toml');
  if (!fs.existsSync(설정)) {
    const 줄들 = [];
    for (const 줄 of (fs.existsSync(본설정) ? fs.readFileSync(본설정, 'utf8') : '').split(/\r?\n/)) {
      if (/^\s*\[/.test(줄)) break;
      if (옮길설정.test(줄)) 줄들.push(줄);
    }
    fs.writeFileSync(설정, 줄들.join('\n') + '\n', 'utf8');
  }
  // 기존 계정을 재로그인하기 전에 먼저 선택 대상에서 제외해, 로그인 도중 실패·account/read 타임아웃 시 바뀐 토큰으로 옛 메일 항목이 재사용되는 틈을 막는다.
  if (있는.some((a) => a.이름 === 이름)) {
    계정고치기(이름, { 로그인필요: true });
  }
  console.log(`[codex계정] ${이름} 로그인을 시작한다. 브라우저가 열리면 굽기에 쓸 계정으로 로그인한다.`);
  console.log('  브라우저에 이미 다른 GPT 계정이 로그인돼 있으면 그 계정으로 붙는다 — 아래 주소를 크롬 시크릿 창에 붙여 넣는 편이 안전하다.\n');
  const r = await 실행(이름, ['login'], null);
  if (r.code !== 0) throw new Error(`로그인이 끝나지 않았다(종료 ${r.code})`);
  const [계정] = await 묻기(이름, [계정읽기]);
  const 메일 = 계정?.account?.email;
  if (!메일) throw new Error('로그인 뒤 계정을 읽지 못했다 — 다시 시도한다');
  const [본] = await 묻기(null, [계정읽기]);
  const 겹침 = 본?.account?.email?.toLowerCase() === 메일.toLowerCase()
    ? '본 계정'
    : 있는.find((a) => a.이름 !== 이름 && a.메일 && a.메일.toLowerCase() === 메일.toLowerCase())?.이름;
  if (겹침) {
    const 예비안내 = 겹침 === '본 계정' ? `\n  맨 마지막 예비로 쓰려면: node tools/codex계정.js --예비 ${이름}` : '';
    console.log(`\n[codex계정] ${메일}은 ${겹침}과 같은 계정이다. 돌림에 넣지 않았다 — 시크릿 창에서 다른 계정으로: node tools/codex계정.js --추가 ${이름}${예비안내}`);
    return 1;
  }
  계정고치기(이름, { 메일, 요금제: 계정.account.planType || null, 더한때: Date.now(), 로그인필요: false, 막힘까지: null });
  console.log(`\n[codex계정] ${이름} = ${메일} (${계정.account.planType || '요금제 모름'}) 굽기 돌림에 넣었다.`);
  return 0;
}

/** 로그인해 둔 폴더를 맨 마지막 예비로 넣는다. 본 계정과 같은 계정이어도 된다 — 다른 보조 계정과 겹치면 거절한다. */
async function 예비(이름) {
  if (!이름 || !이름꼴.test(이름) || !fs.existsSync(path.join(뿌리, 이름))) throw new Error(`로그인해 둔 폴더 이름을 준다: ${이름 || '(없음)'}`);
  const [계정] = await 묻기(이름, [계정읽기]);
  const 메일 = 계정?.account?.email;
  if (!메일) throw new Error(`${이름}은 로그인돼 있지 않다 — 먼저 --추가 ${이름}`);
  const 겹침 = 장부().계정.find((a) => a.이름 !== 이름 && a.메일 === 메일);
  if (겹침) throw new Error(`${메일}은 이미 ${겹침.이름}으로 들어가 있다`);
  계정고치기(이름, { 메일, 요금제: 계정.account.planType || null, 더한때: Date.now(), 로그인필요: false, 막힘까지: null, 예비: true });
  console.log(`[codex계정] ${이름} = ${메일} (${계정.account.planType || '요금제 모름'}) 맨 마지막 예비로 넣었다.`);
  return 0;
}

/** 핵심 검수·아스트라 전용 성역으로 격리(굽기 exec에서 절대 쓰지 않는다). 둘째 인자 '해제'로 풀 수 있다. */
async function 검수전용설정(이름, 모드) {
  if (!이름 || !이름꼴.test(이름)) throw new Error(`장부에 있는 계정 이름을 준다: ${이름 || '(없음)'}`);
  const j = 장부();
  if (j.손상) throw new Error('계정 장부(계정.json)가 손상되어 읽지 못했다 — 먼저 파일을 확인한다');
  const 있음 = j.계정.find((a) => a.이름 === 이름);
  if (!있음) throw new Error(`장부에 ${이름} 계정이 없다 — 먼저 --추가 또는 --예비로 등록한다`);
  const 켜기 = 모드 !== '해제';
  계정고치기(이름, { 검수전용: 켜기 });
  console.log(`[codex계정] ${이름} (${메일가림(있음.메일) || '메일 모름'}) → ${켜기 ? '검수전용(핵심 검수·아스트라 성역 · 굽기 제외)' : '검수전용 해제'}.`);
  return 0;
}

async function 목록() {
  const j = 장부();
  if (j.손상) throw new Error('계정 장부(계정.json)가 손상되어 읽지 못했다 — 먼저 파일을 확인한다');
  const { 계정 } = j;
  if (!계정.length) {
    console.log('굽기 계정이 없다 — node tools/codex계정.js --추가');
    return 0;
  }
  for (const a of [...계정].sort((x, y) => !!x.검수전용 - !!y.검수전용 || !!x.예비 - !!y.예비)) {
    /* 묻기 전에 읽은 막힘 — 기다리는 사이 굽기가 새 막힘을 적었으면 지우지 않는다(GA4) */
    const 앞막힘 = a.막힘까지, 앞막힌때 = a.막힌때 ?? null;
    const [정보, 한도] = await 묻기(a.이름, [계정읽기, 한도읽기]);
    const 메일 = 정보?.account?.email;
    const { weekly } = 창들(한도);
    const 주간 = weekly ? `주간 ${Math.round(weekly.usedPercent)}%${weekly.resetsAt ? ` (${시각(weekly.resetsAt)} 새로)` : ''}` : '주간 한도 못 읽음';
    /* 장부에는 막혔다고 적혀 있는데 실시간 한도가 열려 있으면 묵은 막힘을 지운다(굽기의 다시 보기와 같은 판정) */
    let 해제 = '', 막힘까지 = a.막힘까지;
    if (메일 && 앞막힘 > Date.now() && 한도판정(한도)) {
      if (묵은막힘지우기(a.이름, 앞막힘, 앞막힌때)) {
        막힘까지 = null;
        해제 = ' · 묵은 막힘 해제';
      } else {
        /* 그사이 장부가 바뀌었다 — 지우지 않고 장부의 지금 값을 보인다 */
        막힘까지 = 장부().계정.find((x) => x.이름 === a.이름)?.막힘까지 ?? null;
      }
    }
    const 막힘 = 막힘까지 > Date.now() ? ` · 막힘 ${시각(막힘까지)}까지` : '';
    const 꼬리표 = a.검수전용 ? '(검수전용)' : a.예비 ? '(예비)' : '';
    console.log(`${a.이름}${꼬리표}  ${메일 || '로그인 필요'}  ${정보?.account?.planType || a.요금제 || ''}  ${메일 ? 주간 : ''}${막힘}${해제}`);
  }
  return 0;
}

async function main(argv) {
  if (argv[0] === 'exec') return 굽기(argv.slice(1));
  if (argv[0] === '--추가') return 추가(argv[1]);
  if (argv[0] === '--예비') return 예비(argv[1]);
  if (argv[0] === '--검수전용') return 검수전용설정(argv[1], argv[2]);
  if (!argv.length) return 목록();
  console.error('사용: node tools/codex계정.js [--추가 [이름] | --예비 <이름> | --검수전용 <이름> [해제] | exec <codex exec 인자…>]');
  return 2;
}

module.exports = { 풀리는시각, 코덱스오류, 한도문구, 로그인문구, 묻기, 메일가림, 구독에서뺄키, 구독키지우기, 한도판정, 한도열렸나, 장부읽기: 장부, 실제자리 };

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (e) => { console.error(`[codex계정] ${e.message}`); process.exitCode = 1; },
  );
}
