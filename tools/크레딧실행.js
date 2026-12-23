#!/usr/bin/env node
'use strict';
/**
 * Claude 자동 작업을 Max 월 API 크레딧 키로 돌리는 실행기(2026-10-18 유호님 요청 · 공식 `claude -p`).
 *
 *   node tools/크레딧실행.js 작업 <이름>             tools/크레딧작업/<이름>.js 를 돈다(Windows 작업 스케줄러가 부른다)
 *   node tools/크레딧실행.js 중계 -- <claude 인자…>   헤르메스 등에서: 크레딧 키를 골라 claude 를 그대로 띄운다
 *                                                    (표준입력·표준출력·종료 코드는 그대로 통과)
 *
 * 키는 tools/lib/클로드키.js 가 고르고(곧 사라질 크레딧부터 · 1토큰 확인), 값은 자식 프로세스 환경에만 넣는다.
 * ⚠ 구독에 로그인된 PC에서는 ANTHROPIC_API_KEY(·apiKeyHelper)를 줘도 `claude -p`가 구독으로 청구된다(10-18 실측:
 *   「weekly limit」). `--bare`는 키만 쓰지만 도구가 Bash·Edit·PowerShell·Read로 줄어든다. 그래서 크레딧으로 돌 때는
 *   구독 로그인이 없는 전용 설정 폴더(CLAUDE_CONFIG_DIR)를 쓴다 — 도구는 그대로, 인증은 키뿐(실측: 「Credit balance is too low」).
 *   그 폴더에는 유호님 설정의 autoMode·permissions와 텔레그램 승인 훅(tools/텔레그램승인.js)만 옮기고 다른 훅·플러그인은 옮기지 않는다.
 * 크레딧 키가 없으면 키를 지운 채 구독 로그인으로 돈다(작업이 허용할 때만) — 어느 쪽으로 돌았는지 기록에 남긴다.
 * 구독이 사용 한도(「You've hit your weekly limit · resets …」)로 끝나면 풀리는 시각을 output/크레딧작업/구독한도.json에
 * 적고, 그때까지 어느 작업도 구독으로 띄우지 않는다(크레딧 키는 그대로 쓴다). 알림은 한도마다 한 번 — 10-24~25에 15분마다
 * 같은 실패 알림이 71번 갔다.
 * 구독 로그인이 끊겨(「OAuth session expired…」) 못 돌면 output/크레딧작업/구독로그인.json에 적고 12시간에 한 번만 알린다 — 로그인하면
 * 다음 확인에서 저절로 돌도록 띄우기는 그대로 한다(인증에서 끝나 크레딧도 구독 몫도 안 쓴다).
 * 구독으로 돌 때는 이 PC의 살아 있는 구독 계정을 차례로 본다(tools/lib/클로드구독계정.js). 기본 로그인의 구독이 끝나 새 PULSE 의뢰의
 * 1차 확인이 회차마다 실패하던 것을 1월 4일 판매 리허설(12-23)에서 찾아 고쳤다.
 * 모델을 고르거나 바꾸지 않고 결과를 다시 검수하는 반복도 없다 — 공식 CLI를 한 번 띄울 뿐이다.
 * 작업이 `환경`(글 값만)을 주면 자식 환경에 더한다 — 인증 · 설정 폴더 · 무인 표시는 덮지 못한다(11-07, 서울 하루 재확인이 print 모드
 * 백그라운드 대기 상한 CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0을 준다).
 * 키 목록·상태·사용 기록은 클로드키와 같은 곳(저장소 밖 ~/SYNK_보안)이고, 실행 기록은 output/크레딧작업/<이름>/ 이다
 * (할 일 없이 끝난 확인은 마지막확인.json 하나만 덮어쓴다). 작업 스케줄러 등록은 tools/크레딧작업/install-task.ps1.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const 클로드 = require('./lib/클로드키.js');
const { 클로드구독계정들 } = require('./lib/클로드구독계정.js');

const 루트 = path.resolve(__dirname, '..');
const 헤르메스 = 'C:/Users/q1212/AppData/Local/hermes/bin/hermes.exe';
const 텔레그램대상 = 'telegram:6017495834';

// 시험이나 다른 키 묶음을 쓸 때만 환경 변수로 세 경로를 함께 준다(하나라도 없으면 클로드키 기본값).
function 키경로() {
  const { SYNK_CLAUDE_KEYS: 목록경로, SYNK_CLAUDE_KEY_STATE: 상태경로, SYNK_CLAUDE_KEY_LEDGER: 기록경로 } = process.env;
  return 목록경로 && 상태경로 && 기록경로 ? { 목록경로, 상태경로, 기록경로 } : {};
}

function claude실행파일() {
  return process.env.SYNK_CLAUDE_BIN || 'claude';
}

/** 크레딧 전용 설정 폴더 — 구독 로그인이 없어 키로만 인증된다. 유호님 설정에서 autoMode·permissions와 텔레그램 승인 훅만 옮긴다. */
function 설정폴더준비(폴더 = process.env.SYNK_CREDIT_CONFIG_DIR || path.join(process.env.LOCALAPPDATA || os.homedir(), 'synk-claude-credit'),
  사용자설정 = path.join(os.homedir(), '.claude', 'settings.json')) {
  fs.mkdirSync(폴더, { recursive: true });
  let 원본 = {};
  try { 원본 = JSON.parse(fs.readFileSync(사용자설정, 'utf8')); } catch { /* 없으면 기본값으로 돈다 */ }
  const 옮길것 = Object.fromEntries(['autoMode', 'permissions'].filter((k) => 원본[k]).map((k) => [k, 원본[k]]));
  // 자동 모드에 막힌 단계를 폰에서 잇는 훅만은 옮긴다(헤르메스가 크레딧으로 띄운 실행도 같은 알림·이어 가기를 받게).
  const 승인훅 = require('./텔레그램승인.js').승인훅만(원본.hooks);
  if (승인훅) 옮길것.hooks = 승인훅;
  // 「fable」 별칭을 5.2에 묶는 값 하나만 옮긴다(유호님 11-11 · 11-13 「Fable은 5.2로만」) — 크레딧 실행의 `--model fable` · Agent model fable도 5.2로.
  // 다른 env 값(자격 · 경로)은 옮기지 않는다.
  const 페이블 = 원본.env?.ANTHROPIC_DEFAULT_FABLE_MODEL;
  if (typeof 페이블 === 'string' && /^claude-fable-\d+(-\d+)?$/.test(페이블)) 옮길것.env = { ANTHROPIC_DEFAULT_FABLE_MODEL: 페이블 };
  const 파일 = path.join(폴더, 'settings.json');
  const 새글 = JSON.stringify(옮길것, null, 2) + '\n';
  if (!fs.existsSync(파일) || fs.readFileSync(파일, 'utf8') !== 새글) fs.writeFileSync(파일, 새글);
  return 폴더;
}

/** 자식 환경: Anthropic 자격을 모두 지우고, 크레딧 키가 있을 때만 그 키와 전용 설정 폴더를 넣는다. */
function 환경만들기(키값, 기본 = process.env, 설정폴더 = null) {
  const env = { ...기본 };
  for (const 이름 of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL']) delete env[이름];
  if (키값) {
    delete env.CLAUDE_CODE_OAUTH_TOKEN;
    // Code 탭 세션에서 띄우면 CLAUDE_CODE_ENTRYPOINT=claude-desktop을 물려받는다. 그 값이 있으면 잔액이 있는 키도
    // API가 400 「Credit balance is too low」로 거절했고, 그 키가 소진으로 잘못 표시됐다(2026-11-25, 변수 하나씩 빼며 확인).
    delete env.CLAUDE_CODE_ENTRYPOINT;
    env.ANTHROPIC_API_KEY = 키값;
    if (!설정폴더) throw new Error('크레딧으로 돌 때는 전용 설정 폴더가 있어야 한다(구독으로 새지 않게)');
    env.CLAUDE_CONFIG_DIR = 설정폴더;
  }
  return env;
}

/** `--output-format json`(한 덩어리)이나 `stream-json`(줄마다)에서 마지막 result 를 읽는다. */
function 결과읽기(stdout) {
  const 글전체 = String(stdout || '').trim();
  let 결과 = null;
  try { const j = JSON.parse(글전체); if (j && j.type === 'result') 결과 = j; } catch { /* 줄마다 읽는다 */ }
  if (!결과) {
    for (const 줄 of 글전체.split(/\r?\n/)) {
      try { const j = JSON.parse(줄); if (j && j.type === 'result') 결과 = j; } catch { /* 결과 줄만 쓴다 */ }
    }
  }
  let 인증 = null;
  for (const 줄 of 글전체.split(/\r?\n/)) {
    try { const j = JSON.parse(줄); if (j && j.type === 'system' && j.subtype === 'init') 인증 = j.apiKeySource ?? null; } catch { /* stream-json 시작 줄만 */ }
  }
  if (!결과) return { 읽음: false, 오류: true, 글: '', 비용: 0, 턴: null, 크레딧부족: false, 인증 };
  const 글 = String(결과.result ?? '');
  return {
    읽음: true, 오류: !!결과.is_error, 글, 비용: Number(결과.total_cost_usd) || 0, 턴: 결과.num_turns ?? null,
    세션: 결과.session_id ?? null, 크레딧부족: 결과.is_error === true && /credit balance is too low/i.test(글), 인증,
  };
}

const 가리기 = (글) => String(글 ?? '').replace(/sk-ant-[A-Za-z0-9_-]+/g, '[REDACTED]');

// 구독 사용 한도 문구 — 「You've hit your weekly limit · resets Oct 26, 12pm (Asia/Seoul)」·「… session limit · resets 8:20pm」,
// 옛 꼴 「Claude AI usage limit reached|<유닉스 초>」. 풀리기 전에는 다시 띄워도 1초 만에 같은 문구로 끝난다.
const 한도문구 = /hit your (?:[\w-]+ )?limit|usage limit reached/i;
const 달이름 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const 기본쉼ms = 60 * 60 * 1000; // 풀리는 시각을 못 읽으면 한 시간 뒤 다시 본다
const 한도알림간격ms = 12 * 60 * 60 * 1000; // 풀린 줄 알고 다시 띄웠는데 또 한도면, 앞 알림 뒤 12시간이 지났을 때만 다시 알린다

function 쓸시간대(이름) {
  if (!이름) return null;
  try { new Intl.DateTimeFormat('en-US', { timeZone: 이름 }); return 이름; } catch { return null; }
}

/** 그 시간대(없으면 이 PC 시간대)의 벽시계 연·월·일·시·분. */
function 벽시계(때, 시간대) {
  if (!시간대) return { 연: 때.getFullYear(), 월: 때.getMonth(), 일: 때.getDate(), 시: 때.getHours(), 분: 때.getMinutes() };
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 시간대, hourCycle: 'h23', year: 'numeric', month: 'numeric',
    day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(때).map((x) => [x.type, Number(x.value)]));
  return { 연: p.year, 월: p.month - 1, 일: p.day, 시: p.hour, 분: p.minute };
}

/** 그 시간대 벽시계 시각 → Date. 시간대 차이를 한 번 재서 뺀다(서머타임이 바뀌는 한 시간은 따지지 않는다). */
function 벽시계시각(연, 월, 일, 시, 분, 시간대) {
  if (!시간대) return new Date(연, 월, 일, 시, 분);
  const 겉 = Date.UTC(연, 월, 일, 시, 분);
  const 잰 = 벽시계(new Date(겉), 시간대);
  return new Date(겉 - (Date.UTC(잰.연, 잰.월, 잰.일, 잰.시, 잰.분) - 겉));
}

/** 오류 글이 구독 사용 한도면 { 풀림: Date|null }, 아니면 null. 날짜 없는 「resets 12pm」은 다가오는 그 시각이다. */
function 한도읽기(글, 지금 = new Date()) {
  const s = String(글 ?? '');
  if (!한도문구.test(s)) return null;
  const 옛 = s.match(/usage limit reached\|(\d{10})\b/i);
  if (옛) return { 풀림: new Date(Number(옛[1]) * 1000) };
  const m = s.match(/resets\s+(?:([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+)?(\d{1,2})(?::(\d{2}))?\s*([ap]m)\b(?:\s*\(([^)]+)\))?/i);
  if (!m) return { 풀림: null };
  const 시간대 = 쓸시간대(m[6]);
  const 시 = (Number(m[3]) % 12) + (m[5].toLowerCase() === 'pm' ? 12 : 0);
  const 분 = Number(m[4] || 0);
  const 오늘 = 벽시계(지금, 시간대);
  if (m[1]) {
    const 월 = 달이름.indexOf(m[1].toLowerCase());
    if (월 < 0) return { 풀림: null };
    const 때 = 벽시계시각(오늘.연, 월, Number(m[2]), 시, 분, 시간대);
    // 12월 끝에 받은 「resets Jan 2」는 다음 해다
    return { 풀림: +때 < +지금 - 180 * 864e5 ? 벽시계시각(오늘.연 + 1, 월, Number(m[2]), 시, 분, 시간대) : 때 };
  }
  const 때 = 벽시계시각(오늘.연, 오늘.월, 오늘.일, 시, 분, 시간대);
  return { 풀림: +때 > +지금 ? 때 : 벽시계시각(오늘.연, 오늘.월, 오늘.일 + 1, 시, 분, 시간대) };
}

// 구독 로그인이 끊겼을 때의 문구 — 11-04 실측 「Failed to authenticate: OAuth session expired and could not be refreshed」.
const 로그인끊김문구 = /failed to authenticate|oauth session expired|could not be refreshed|not logged in|please run \/login/i;
// 구독이 끝났을 때의 문구 — 12-23 실측 「Claude Code can't use your Claude subscription, usually because your plan has ended or a payment is past due」.
const 구독끝남문구 = /can't use your claude subscription|your plan has ended|payment is past due/i;

const 시각글 = (때) => `${때.getMonth() + 1}월 ${때.getDate()}일 ${String(때.getHours()).padStart(2, '0')}:${String(때.getMinutes()).padStart(2, '0')}`;

function JSON읽기(파일) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { return null; }
}

/** claude 를 한 번 띄운다. 입력이 'inherit'면 이 프로세스의 표준입력을 그대로 넘긴다. 통과면 출력도 그대로 내보낸다. */
function 띄우기({ 실행파일 = claude실행파일(), 앞인자 = [], 인자, 입력 = '', env, cwd = 루트, 시간제한 = 0, 통과 = false }) {
  return new Promise((resolve) => {
    const p = spawn(실행파일, [...앞인자, ...인자], { cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', 끝남 = false;
    const 타이머 = 시간제한 ? setTimeout(() => { if (!끝남) p.kill(); }, 시간제한) : null;
    p.stdout.on('data', (d) => { stdout += d; if (통과) process.stdout.write(d); });
    p.stderr.on('data', (d) => { stderr += d; if (통과) process.stderr.write(d); });
    p.on('error', (e) => { 끝남 = true; if (타이머) clearTimeout(타이머); resolve({ code: 127, stdout, stderr: stderr + String(e.message) }); });
    p.on('close', (code) => { 끝남 = true; if (타이머) clearTimeout(타이머); resolve({ code: code ?? 1, stdout, stderr }); });
    if (입력 === 'inherit') process.stdin.pipe(p.stdin);
    else p.stdin.end(String(입력), 'utf8');
  });
}

/** 그 pid가 없다고 확실할 때만(ESRCH) true. 권한 없음(EPERM)은 다른 사용자의 살아 있는 프로세스다. */
function 주인이없나(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false; // 주인을 모르는 잠금은 시간으로만 넘는다
  try { process.kill(pid, 0); return false; } catch (e) { return e.code === 'ESRCH'; }
}

function 잠그기(파일, 오래됨ms) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 쓰기 = (덧붙임 = {}) => fs.writeFileSync(파일, JSON.stringify({ pid: process.pid, 시각: new Date().toISOString(), ...덧붙임 }), { flag: 'wx' });
  try {
    쓰기();
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const 앞 = JSON읽기(파일);
    let 나이 = 0;
    try { 나이 = Date.now() - fs.statSync(파일).mtimeMs; } catch { /* 앞 실행이 방금 풀었다 — 아래에서 새로 잠근다 */ }
    // 재부팅·강제 종료로 죽은 실행은 finally를 못 돌아 잠금을 남긴다(11-04 재부팅 뒤 3시간 막힘).
    const 주인없음 = 주인이없나(앞?.pid);
    if (!주인없음 && 나이 < 오래됨ms) throw Object.assign(new Error(`이미 도는 중이다(잠금 ${Math.round(나이 / 60000)}분 전)`), { code: '크레딧실행_겹침' });
    fs.rmSync(파일, { force: true });
    try {
      쓰기({ 이전잠금분: Math.round(나이 / 60000), 이전잠금pid: 앞?.pid ?? null, 넘은까닭: 주인없음 ? '주인 없음' : '오래됨' });
    } catch (e2) {
      if (e2.code !== 'EEXIST') throw e2;
      throw Object.assign(new Error('이미 도는 중이다(방금 다른 실행이 잠갔다)'), { code: '크레딧실행_겹침' });
    }
  }
  // 내 잠금만 푼다 — 오래됨으로 넘어간 뒤 끝난 앞 실행이 새 실행의 잠금을 지우지 않게.
  return () => { try { if (JSON읽기(파일)?.pid === process.pid) fs.rmSync(파일, { force: true }); } catch { /* 다음 실행이 주인 없는 잠금을 넘는다 */ } };
}

/** 구독으로 띄울 때 쓰이는 이 PC Claude CLI 로그인 계정(이메일, 소문자). 못 읽으면 null.
 *  구독 한도는 그때 로그인한 계정의 것이다 — 한도 기록에 계정을 적고, CLI 로그인을 다른 계정으로 바꾸면 옛 계정의
 *  기록으로 쉬지 않는다(11-12, 팁 적용안 · PULSE 의뢰 확인이 11-16까지 쉬던 때 넣음). */
function 구독계정읽기() {
  try {
    const r = spawnSync(claude실행파일(), ['auth', 'status'], { encoding: 'utf8', windowsHide: true, timeout: 60 * 1000, env: 환경만들기(null) });
    const j = JSON.parse(String(r.stdout || '').trim());
    return j && j.loggedIn && typeof j.email === 'string' && j.email ? j.email.toLowerCase() : null;
  } catch { return null; }
}

function 명령실행(명령, 인자 = [], { cwd = 루트, 입력 } = {}) {
  const r = spawnSync(명령, 인자, { cwd, encoding: 'utf8', windowsHide: true, input: 입력, maxBuffer: 64 * 1024 * 1024, timeout: 10 * 60 * 1000 });
  return { code: r.status ?? (r.error ? 127 : 1), stdout: r.stdout || '', stderr: r.stderr || String(r.error?.message || '') };
}

function 텔레그램보내기(글, { 실행 } = {}) {
  if (process.env.SYNK_CREDIT_NO_TELEGRAM === '1') return { code: 0, 건너뜀: true };
  // 요약·오류 본문은 글로만 보낸다. 대소문자 무관 첨부 문법과 분리한다.
  const 본문 = 가리기(글).replace(/\[\[(?:as_document|audio_as_voice)\]\]/gi, ' ').replace(/MEDIA:/gi, 'MEDIA :');
  if (!실행) {
    const r = require('./lib/텔레그램보내기.js').보내기동기(텔레그램대상, 본문);
    return { code: r.ok ? 0 : 1, stdout: JSON.stringify(r), stderr: r.error || '' };
  }
  const 파일 = path.join(os.tmpdir(), `synk-credit-msg-${process.pid}-${Date.now()}.txt`);
  fs.writeFileSync(파일, 본문, 'utf8');
  try { return 실행(헤르메스, ['send', '-t', 텔레그램대상, '-f', 파일]); }
  finally { fs.rmSync(파일, { force: true }); }
}

function 실행기록(방, 내용) {
  fs.mkdirSync(방, { recursive: true });
  const 파일 = path.join(방, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(파일, 가리기(JSON.stringify(내용, null, 2)) + '\n');
  return 파일;
}

// 작업이 자식 환경에 더할 수 있는 값 — 인증·설정 폴더·사람 없는 실행 표시는 실행기만 정한다.
const 작업환경금지 = /^(ANTHROPIC_|CLAUDE_CONFIG_DIR$|CLAUDE_CODE_OAUTH|SYNK_UNATTENDED$)/i;
function 작업환경(값) {
  if (!값 || typeof 값 !== 'object') return {};
  return Object.fromEntries(Object.entries(값).filter(([k, v]) => !작업환경금지.test(k) && typeof v === 'string'));
}

/** 구독으로 돌 때 차례로 볼 계정 폴더(null은 기본 로그인). 가짜 실행 파일을 준 시험은 이 PC의 계정을 읽지 않고 기본 로그인만 본다. */
function 구독폴더모으기(실행파일) {
  if (실행파일) return [null];
  try { const 폴더들 = 클로드구독계정들().map((a) => a.configDir); return 폴더들.length ? 폴더들 : [null]; } catch { return [null]; }
}

/** 크레딧 키 → (첫 응답이 크레딧 부족이면 다음 키) → (없으면 작업이 허용할 때만 구독)으로 한 번 돈다.
 *  구독은 첫 턴에서 구독 끝남 · 로그인 끊김 · 사용 한도로 막히면 다음 계정 폴더로 넘긴다(아직 아무 도구도 돌지 않았다).
 *  지금(Date)은 키 순서·소진 표시를 셀 기준 시각이다 — 시험만 고정해 넘기고, 없으면 클로드키가 실제 시각을 쓴다.
 *  환경은 작업이 더하는 값(예: print 모드 백그라운드 대기 상한)이고, 인증 · 설정 폴더는 덮지 못한다. */
async function 크레딧으로띄우기({ 이름, 인자만들기, 입력, cwd = 루트, 시간제한, 구독대체 = false, 실행파일, 앞인자, fetch, 설정폴더, 지금, 환경, 구독폴더들 }) {
  const 시도 = [];
  let 남은구독 = null;
  const 폴더 = 설정폴더 || 설정폴더준비();
  let 고른 = await 클로드.키고르기({ ...키경로(), 용도: 이름, fetch, 지금 });
  for (;;) {
    const 크레딧 = !!고른.이름;
    if (!크레딧 && !구독대체) return { 경로: '없음', 키이름: null, 결과: null, 시도, 건너뛴키: 고른.건너뛴키 };
    if (!크레딧 && !남은구독) 남은구독 = [...(구독폴더들 || 구독폴더모으기(실행파일))];
    const 계정폴더 = 크레딧 ? null : 남은구독.shift() || null;
    // 사람 없는 실행 표시 — 자동 모드 실행이 막히면 tools/텔레그램승인.js 훅이 폰으로 알린다(dontAsk 작업에는 영향 없음).
    const env = { ...환경만들기(크레딧 ? 고른.값 : null, process.env, 폴더), ...작업환경(환경), SYNK_UNATTENDED: process.env.SYNK_UNATTENDED || `credit-job:${이름}`,
      ...(계정폴더 ? { CLAUDE_CONFIG_DIR: 계정폴더 } : {}) };
    const r = await 띄우기({ 실행파일, 앞인자, 인자: 인자만들기({ 크레딧 }), 입력, env, cwd, 시간제한 });
    const 결과 = 결과읽기(r.stdout);
    // stream-json이면 시작 줄의 인증 경로를 본다 — 크레딧으로 띄웠는데 키가 아니면 구독으로 샌 것이다.
    if (크레딧 && 결과.인증 && 결과.인증 !== 'ANTHROPIC_API_KEY') 결과.경고 = `크레딧으로 띄웠는데 인증이 ${결과.인증}`;
    시도.push({ 경로: 크레딧 ? '크레딧' : '구독', 키이름: 고른.이름, code: r.code, 오류: 결과.오류, 크레딧부족: 결과.크레딧부족, 인증: 결과.인증, stderr: 가리기(r.stderr).slice(-600) });
    // 첫 턴에서 크레딧 부족이면 아직 아무 도구도 돌지 않았다 — 같은 요청을 다음 키로 다시 보내도 겹치지 않는다.
    if (크레딧 && r.code !== 0 && 결과.오류 && 결과.크레딧부족
        && Number.isInteger(결과.턴) && 결과.턴 >= 0 && 결과.턴 <= 1) {
      클로드.소진표시(고른.이름, { ...키경로(), 지금 });
      고른 = await 클로드.키고르기({ ...키경로(), 용도: 이름, fetch, 지금 });
      continue;
    }
    if (!크레딧 && r.code !== 0 && 결과.오류 && 남은구독.length && !(결과.턴 > 1)
        && [구독끝남문구, 로그인끊김문구, 한도문구].some((꼴) => 꼴.test(결과.글))) continue;
    return { 경로: 크레딧 ? '크레딧' : '구독', 키이름: 고른.이름, 결과, code: r.code, 시도 };
  }
}

async function 작업돌리기(이름, 옵션 = {}) {
  if (!/^[\p{L}\p{N}_-]+$/u.test(String(이름))) throw new Error(`작업 이름이 이상하다: ${이름}`);
  const 작업 = 옵션.작업 || require(path.join(__dirname, '크레딧작업', `${이름}.js`));
  const 방 = 옵션.방 || path.join(루트, 'output', '크레딧작업', 이름);
  const 알림 = 옵션.알림 || 텔레그램보내기;
  const 풀기 = 잠그기(path.join(방, '잠금'), 작업.잠금시간 || 3 * 60 * 60 * 1000);
  const ctx = { 루트, 방, 실행: 옵션.실행 || 명령실행, 알림, 지금: 옵션.지금 };
  // 구독 사용 한도는 작업끼리 같이 쓰므로 작업 방들 옆에 하나만 둔다.
  const 한도파일 = path.join(path.dirname(방), '구독한도.json');
  const 로그인파일 = path.join(path.dirname(방), '구독로그인.json');
  const 지금은 = () => (옵션.지금 ? new Date(옵션.지금) : new Date());
  let directNotificationAttempted = false;
  // 모든 종료 경로가 같은 상태 한 벌을 남긴다. 감시가 쓰는 도중의 JSON을 읽지 않게 교체한다.
  const 마지막확인 = (상태, 이유, 추가 = {}) => {
    const 파일 = path.join(방, '마지막확인.json');
    const 임시 = `${파일}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(임시, JSON.stringify({ 이름, 상태, 이유, 시각: 지금은().toISOString(), directNotificationAttempted, ...추가 }, null, 2) + '\n');
      fs.renameSync(임시, 파일);
      return true;
    } catch {
      // 상태 관측 실패가 이미 끝난 사후 처리나 원래 알림·반환을 실패로 바꾸면 안 된다.
      console.error('SYNK_CREDIT_STATUS_WRITE_FAILED');
      return false;
    } finally { try { fs.rmSync(임시, { force: true }); } catch { /* 주 실행 결과를 보존한다. */ } }
  };
  let 단계 = '사전 확인';
  try {
    const 자료 = await 작업.사전확인(ctx);
    if (!자료 || 자료.할일 === false) {
      마지막확인('할일없음', 자료?.이유 ?? null);
      return { 상태: '할일없음', 이유: 자료?.이유 ?? null };
    }
    let 쉼 = JSON읽기(한도파일);
    let 쉬는중 = Date.parse(쉼?.풀림) > +지금은();
    // 지금 CLI 계정은 쉬는 기록이 있거나 한도를 새로 적을 때만 읽는다(claude auth status 한 번). 가짜 실행파일을 준 시험은
    // 진짜 CLI를 부르지 않게 옵션.구독계정이 없으면 모름(null)으로 둔다 — 모르면 기록대로 쉰다.
    const 계정알기 = 옵션.구독계정 || (옵션.실행파일 ? null : 구독계정읽기);
    let 지금계정;
    const 계정 = async () => {
      if (지금계정 === undefined) { try { 지금계정 = 계정알기 ? (await 계정알기()) || null : null; } catch { 지금계정 = null; } }
      return 지금계정;
    };
    if (쉬는중 && 작업.구독대체) {
      const 누구 = await 계정();
      if (누구 && 쉼.계정 !== 누구) { 쉼 = null; 쉬는중 = false; } // 다른 계정(또는 계정 칸 없는 옛 기록)의 한도 — 한 번 띄워 본다
    }
    단계 = '모델 실행';
    const 돈 = await 크레딧으로띄우기({
      // 작업 폴더는 사전확인이 시도마다 정할 수 있다(알림고침의 따로 사본). 인자도 그 자료를 본다.
      이름, 입력: 작업.지시문(자료, ctx), cwd: 자료.작업폴더 || 작업.작업폴더 || 루트, 시간제한: 작업.시간제한,
      구독대체: !!작업.구독대체 && !쉬는중, 인자만들기: (o) => 작업.인자({ ...o, 자료 }), 실행파일: 옵션.실행파일, 앞인자: 옵션.앞인자, fetch: 옵션.fetch, 설정폴더: 옵션.설정폴더,
      지금: 옵션.지금, 환경: 작업.환경, 구독폴더들: 옵션.구독폴더들,
    });
    if (돈.경로 === '없음' && 쉬는중 && 작업.구독대체) {
      마지막확인('한도쉼', '구독 사용 한도 대기', { 풀림: 쉼.풀림 });
      return { 상태: '한도쉼', 풀림: 쉼.풀림 };
    }
    if (돈.경로 === '없음') {
      directNotificationAttempted = true; // 전송 의도부터 남긴다. 도착 확인을 뜻하지 않는다.
      마지막확인('키없음', '사용 가능한 크레딧 키 없음');
      실행기록(방, { 이름, 상태: '키없음', 건너뛴키: 돈.건너뛴키 });
      알림(`[크레딧 실행] ${이름}: 쓸 수 있는 크레딧 키가 없어 돌지 않았어요. node tools/lib/클로드키.js --상태 로 확인해 주세요.`);
      return { 상태: '키없음' };
    }
    클로드.기록남기기({ 키이름: 돈.키이름 || '구독', 용도: 이름, 경로: 돈.경로, model: 작업.모델 || null,
      추정USD: 돈.경로 === '크레딧' ? 돈.결과.비용 : null, 오류: 돈.결과.오류 }, { ...키경로(), 지금: 옵션.지금 });
    // 구독 로그인이 끊겼으면 풀릴 때까지 15분마다 같은 실패다 — 앞 알림 뒤 12시간이 지났을 때만 기록·알림을 남긴다(10-24~25에 같은 알림 71번).
    // 쓸 수 있는 구독이 하나도 없는 것도 다시 결제할 때까지 같은 실패라 똑같이 다룬다(12-23).
    const 구독끝남 = 돈.경로 === '구독' && 돈.결과.오류 && 구독끝남문구.test(돈.결과.글);
    const 로그인끊김 = 구독끝남 || (돈.경로 === '구독' && 돈.결과.오류 && 로그인끊김문구.test(돈.결과.글));
    const 앞로그인 = 로그인끊김 ? JSON읽기(로그인파일) : null;
    const 로그인알릴까 = 로그인끊김 && !(Date.parse(앞로그인?.알림) > +지금은() - 한도알림간격ms);
    const 기록파일 = 로그인끊김 && !로그인알릴까 ? null
      : 실행기록(방, { 이름, 경로: 돈.경로, 키이름: 돈.키이름, 비용: 돈.결과.비용, 오류: 돈.결과.오류, 시도: 돈.시도, 글: 돈.결과.글 });
    if (로그인끊김) {
      const 때 = 지금은();
      fs.writeFileSync(로그인파일, JSON.stringify({ 시각: 때.toISOString(), 글: 가리기(돈.결과.글), 작업: 이름,
        알림: 로그인알릴까 ? 때.toISOString() : 앞로그인.알림 }, null, 2) + '\n');
      directNotificationAttempted = 로그인알릴까;
      const 까닭 = 구독끝남 ? '쓸 수 있는 구독 없음' : '구독 로그인 끊김';
      마지막확인('실패', 까닭, { 경로: 돈.경로 });
      if (로그인알릴까) {
        알림(구독끝남 ? `[크레딧 실행] ${이름}: 이 PC에 살아 있는 Claude 구독이 없어 돌지 못했어요. 구독을 다시 결제하시면 다음 확인에서 저절로 돌아요. 그동안 이 알림은 12시간에 한 번만 보내요.\n원문: ${가리기(돈.결과.글).slice(0, 200)}`
          : `[크레딧 실행] ${이름}: 쓸 크레딧 키가 없고 이 PC 터미널의 Claude 로그인도 끊겨 돌지 못했어요. PC 터미널에서 claude auth login 을 한 번 해 주시면 다음 확인에서 저절로 돌아요. 그동안 이 알림은 12시간에 한 번만 보내요.\n원문: ${가리기(돈.결과.글).slice(0, 200)}`);
      }
      return { 상태: '실패', 경로: 돈.경로, 이유: 까닭, 기록파일 };
    }
    const 걸린한도 = 돈.경로 === '구독' && 돈.결과.오류 ? 한도읽기(돈.결과.글, 지금은()) : null;
    if (걸린한도) {
      const 때 = 지금은();
      const 풀림 = 걸린한도.풀림 && +걸린한도.풀림 > +때 ? 걸린한도.풀림 : new Date(+때 + 기본쉼ms);
      const 알릴까 = !(Date.parse(쉼?.알림) > +때 - 한도알림간격ms);
      const 누구 = await 계정();
      fs.writeFileSync(한도파일, JSON.stringify({ 풀림: 풀림.toISOString(), 글: 가리기(돈.결과.글), 작업: 이름,
        알림: 알릴까 ? 때.toISOString() : 쉼.알림, 계정: 누구 }, null, 2) + '\n');
      directNotificationAttempted = 알릴까;
      마지막확인('한도쉼', '구독 사용 한도 대기', { 경로: 돈.경로, 풀림: 풀림.toISOString() });
      if (알릴까) {
        알림(`[크레딧 실행] ${이름}: 이 PC Claude CLI 구독${누구 ? `(${누구})` : ''}이 사용 한도에 걸려 ${시각글(풀림)}까지 쉬어요. 풀린 뒤 다음 확인에서 저절로 다시 돌고, 그동안 이 알림은 다시 보내지 않아요. PC CLI 로그인을 다른 계정으로 바꾸면 다음 확인에서 바로 다시 돌아요.\n원문: ${가리기(돈.결과.글).slice(0, 200)}`);
      }
      return { 상태: '한도쉼', 경로: 돈.경로, 풀림: 풀림.toISOString(), 기록파일 };
    }
    if (돈.경로 === '구독' && !돈.결과.오류) fs.rmSync(로그인파일, { force: true }); // 로그인이 살아났다 — 다음에 끊기면 처음처럼 알린다
    if (돈.경로 === '구독') fs.rmSync(한도파일, { force: true }); // 구독이 다시 돈다 — 다음 한도는 처음처럼 알린다
    if (!돈.결과.읽음 || 돈.결과.오류) {
      directNotificationAttempted = true;
      마지막확인('실패', 돈.결과.읽음 ? '모델 실행 오류' : '모델 결과를 읽지 못함', { 경로: 돈.경로 });
      알림(`[크레딧 실행] ${이름} 실패(${돈.경로}) — ${가리기(돈.결과.글 || 돈.시도.at(-1)?.stderr || '결과 없음').slice(0, 300)}\n기록: ${path.relative(루트, 기록파일)}`);
      return { 상태: '실패', 경로: 돈.경로, 기록파일 };
    }
    단계 = '사후 처리';
    const 사후 = await 작업.사후(돈.결과, 자료, { ...ctx, 경로: 돈.경로, 키이름: 돈.키이름 });
    마지막확인('끝', '처리 완료', { 경로: 돈.경로 });
    return { 상태: '끝', 경로: 돈.경로, 키이름: 돈.키이름, 비용: 돈.결과.비용, 사후, 기록파일 };
  } catch (오류) {
    // 예외 원문에는 요청·인증값이 섞일 수 있다. 상태에는 단계만, 호출자에는 원래 예외를 돌려준다.
    try { 마지막확인('실패', `${단계} 예외`); } catch { /* 기록 오류로 원래 예외를 덮지 않는다. */ }
    throw 오류;
  } finally {
    풀기();
  }
}

/** 헤르메스용: claude 인자를 그대로 받아 크레딧 키로(없으면 구독으로) 띄운다. 종료 코드를 돌려준다. */
async function 중계(인자들, 옵션 = {}) {
  let args = [...인자들];
  let 실행파일 = 옵션.실행파일 || claude실행파일();
  if (args.length && /(^|[\\/])claude(\.exe)?$/i.test(args[0])) 실행파일 = args.shift();
  const 고른 = await 클로드.키고르기({ ...키경로(), 용도: '중계', fetch: 옵션.fetch, 지금: 옵션.지금 });
  const 크레딧 = !!고른.이름;
  if (!크레딧) args = args.filter((a) => a !== '--bare'); // --bare 는 API 키만 읽는다 — 구독으로 돌 때는 뺀다
  const 폴더 = 크레딧 ? (옵션.설정폴더 || 설정폴더준비()) : null;
  (옵션.알림줄 || ((s) => process.stderr.write(s)))(`[크레딧실행] 경로=${크레딧 ? `크레딧(${고른.이름})` : '구독'}\n`);
  const r = await 띄우기({ 실행파일, 앞인자: 옵션.앞인자, 인자: args, 입력: 옵션.입력 ?? 'inherit', env: 환경만들기(크레딧 ? 고른.값 : null, process.env, 폴더), cwd: 옵션.cwd || process.cwd(), 통과: 옵션.통과 ?? true });
  const 결과 = 결과읽기(r.stdout);
  if (크레딧 && 결과.크레딧부족) 클로드.소진표시(고른.이름, { ...키경로(), 지금: 옵션.지금 });
  클로드.기록남기기({ 키이름: 고른.이름 || '구독', 용도: '중계', 경로: 크레딧 ? '크레딧' : '구독',
    추정USD: 크레딧 ? 결과.비용 : null, 오류: 결과.오류 }, { ...키경로(), 지금: 옵션.지금 });
  return r.code;
}

module.exports = { 환경만들기, 설정폴더준비, 결과읽기, 한도읽기, 구독계정읽기, 띄우기, 잠그기, 크레딧으로띄우기, 작업돌리기, 중계, 텔레그램보내기, 명령실행 };

if (require.main === module) {
  const argv = process.argv.slice(2);
  (async () => {
    if (argv[0] === '작업' && argv[1]) {
      const r = await 작업돌리기(argv[1]);
      console.log(JSON.stringify(r));
      process.exitCode = r.상태 === '실패' || r.상태 === '키없음' ? 2 : 0;
    } else if (argv[0] === '중계') {
      const i = argv.indexOf('--');
      process.exitCode = await 중계(i >= 0 ? argv.slice(i + 1) : argv.slice(1));
    } else {
      console.error('사용: node tools/크레딧실행.js 작업 <이름> | 중계 -- <claude 인자…>');
      process.exitCode = 1;
    }
  })().catch((e) => { console.error(가리기(e.message)); process.exitCode = e.code === '크레딧실행_겹침' ? 3 : 1; });
}
