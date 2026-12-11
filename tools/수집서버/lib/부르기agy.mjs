// agy 부르기: Antigravity CLI(`agy`, Google AI Ultra 구독 로그인)를 셸 없이 한 번 부른다(12-11 contest-gemini 직접 수집).
// 구글 Gemini 예약 실행(Scheduled Actions)의 Drive · Docs MCP 장애로 문서 태스크 수집이 멈춰, contest-gemini만 docs 줄 안에서 agy로 직접 돈다.
// 계정은 서버의 /var/lib/synk-argon-<이름> 홈이다. HOME을 그 홈으로 주면 agy가 <홈>/.gemini/antigravity-cli/antigravity-oauth-token을 읽는다.
// 설정 agy.accounts는 docs 줄 단위가 .gemini를 쓰기 여는 여섯 홈(허용계정들) 안에서만 고른다 — 홈을 늘리려면 단위 · 서버준비.sh · 허용계정들을 함께 고친다. 설정의 계정 차례대로, 5시간 창이 100% 아래이고 주간 몫이 stopPct 아래인 첫 계정을 쓴다
// (부르기muse 계정고르기와 같은 규칙). 환경은 처음부터 만든다 — GEMINI_API_KEY 같은 API 키가 있으면 agy가 유료 API로 넘어갈 수 있어
// 키 꼴 변수는 하나도 넘기지 않고, 홈의 settings.json에 useG1Credits: true나 modelProvider가 있으면 그 계정으로는 부르지 않는다.
// 계정 메일은 어디에도 적지 않는다(계정은 이름으로만 부른다).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { 실행, 명령꼴 } from './실행.mjs';
import { 마지막JSON } from './부르기grok.mjs';

/** 설정 agy.accounts로 받는 이름: docs 줄 단위(synk-collect-lane@docs.service.d/10-lane.conf)가 .gemini를 쓰기 열고 다른 단위가 막는 여섯 홈(서버준비.sh CONFIG_CHECK_JS와 같다). */
export const 허용계정들 = Object.freeze(['77yuhbs', 'unmet25', 'yuhobuilds', 'unmet23', 'unmet29', '77unmet']);
export const 기본설정 = Object.freeze({ accounts: Object.freeze(['77yuhbs', 'unmet25']), model: 'gemini-4-hydrogen-high', bin: '/opt/synk-argon-77yuhbs/bin/agy', stopPct: 95 });
export const 허용모델꼴 = /^gemini-4-(?:hydrogen|carbon|neon)-(?:low|medium|high|xhigh)$/;
const 설정칸 = Object.freeze(['accounts', 'model', 'bin', 'stopPct']);
const 이름꼴 = /^[a-z0-9-]{2,24}$/;
/** 설정 agy.bin: 관리자가 설치하는 자리의 agy만(서비스가 쓸 수 있는 /var/lib · /srv 같은 자리는 받지 않는다). */
export const 실행파일꼴 = /^\/(?:opt\/synk-argon-[a-z0-9-]{2,24}\/bin|usr\/(?:local\/)?bin)\/agy$/;
export const 기본홈뿌리 = '/var/lib';
/** 몫을 모르는 한도 오류 · 넘은 몫의 풀림을 모를 때 쉬는 시간. */
export const 모름쉼 = 60 * 60e3;
/** 막아 둔 계정 · 멈춘 줄을 로그인 파일이 그대로여도 다시 보는 사이. */
export const 다시보기 = 60 * 60e3;
/** 답(result 사건)을 낸 agy가 스스로 끝날 틈. 그 뒤에도 살아 있으면 묶음째 끈다(제미나이구독호출.js agy받기와 같은 까닭). */
export const 끝남여유ms = 5e3;
const 로그인파일이름들 = Object.freeze(['antigravity-oauth-token']);

export const agy경로 = (bin) => bin || process.env.AGY_BIN || 기본설정.bin;

/**
 * 경로 사슬 검사(POSIX) → '안전' | '없음' | '불안전'. / 부터 대상까지 모든 접두를 lstat으로 한 단계씩 내려간다(Fable 5.2 설계 검토 대안 A).
 * 심볼릭 링크는 어느 단계든 거절하고(링크를 풀지 않으니 realpath도 쓰지 않는다), 모든 단계가 root 것이며 그룹 · 다른 사용자가 쓸 수 없어야 한다.
 * 중간 단계는 폴더, 끝 단계는 끝파일이면 일반 파일 · 아니면 폴더여야 한다. 어느 단계가 ENOENT면 그 위가 모두 안전했다는 뜻이라 '없음'(미설치)이고,
 * 그 밖의 오류는 '불안전'이다 — 불안전한 부모 아래에서는 그 전 단계에서 이미 멈추므로 미설치로 위장할 수 없다. 서버준비.sh CONFIG_CHECK_JS가 같은 루프를 쓴다.
 */
export function 경로사슬안전(대상, { lstat = fs.lstatSync, 끝파일 = true } = {}) {
  if (typeof 대상 !== 'string' || !대상.startsWith('/') || 대상.split('/').includes('..')) return '불안전';
  const 조각들 = 대상.split('/').filter(Boolean);
  const 단계들 = ['/', ...조각들.map((_, i) => `/${조각들.slice(0, i + 1).join('/')}`)];
  for (let i = 0; i < 단계들.length; i += 1) {
    let st;
    try { st = lstat(단계들[i]); } catch (e) { return e?.code === 'ENOENT' ? '없음' : '불안전'; }
    const 끝 = i === 단계들.length - 1;
    if (st.isSymbolicLink() || st.uid !== 0 || (st.mode & 0o022) !== 0) return '불안전';
    if (끝 && 끝파일 ? !st.isFile() : !st.isDirectory()) return '불안전';
  }
  return '안전';
}

/**
 * 띄우기 직전의 실행 파일 검사 → { 안전: true, 상태: '안전', 실경로 } | { 안전: false, 상태: '없음' | '불안전' }.
 * 설정 꼴(실행파일꼴)이어야 하고 경로사슬안전(끝파일)이 '안전'이어야 띄운다. 링크를 받지 않으므로 실경로는 적힌 경로 그대로다.
 * '없음'(미설치)은 부르는 쪽이 띄우지 않고 NOT_INSTALLED로, '불안전'은 CONFIG_INVALID로 멈춘다. 설정 · 환경(AGY_BIN)으로는 끌 수 없고,
 * 시험이 가짜 CLI를 줄 때만 부르는 쪽이 실행파일검사안함으로 건너뛴다. Windows(시험)는 가짜 lstat을 주지 않으면 보지 않는다.
 */
export function 실행파일안전(실행파일, { 플랫폼 = process.platform, lstat } = {}) {
  if (플랫폼 === 'win32' && !lstat) return { 안전: true, 상태: '안전', 실경로: 실행파일 };
  if (typeof 실행파일 !== 'string' || !실행파일꼴.test(실행파일) || 실행파일.split('/').includes('..')) return { 안전: false, 상태: '불안전' };
  const 상태 = 경로사슬안전(실행파일, { lstat: lstat ?? fs.lstatSync, 끝파일: true });
  return 상태 === '안전' ? { 안전: true, 상태, 실경로: 실행파일 } : { 안전: false, 상태 };
}

/**
 * 설정의 agy 칸 → { 됨: true, 값 } | { 됨: false, 칸 }. 서버준비.sh의 설정 검사(CONFIG_CHECK_JS)와 같은 꼴만 받는다.
 * 칸이 없으면 기본값을 쓰고, 같은 계정이 두 번 오면 한 번만 쓴다.
 */
export function 설정풀기(설정) {
  const 값 = { ...기본설정, accounts: [...기본설정.accounts] };
  if (!설정 || typeof 설정 !== 'object' || !Object.hasOwn(설정, 'agy')) return { 됨: true, 값 };
  const m = 설정.agy;
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { 됨: false, 칸: 'agy' };
  const 모르는 = Object.keys(m).find((k) => !설정칸.includes(k));
  if (모르는 !== undefined) return { 됨: false, 칸: /^[A-Za-z0-9_.-]{1,40}$/.test(모르는) ? `agy.${모르는}` : 'agy.(모르는 칸)' };
  const 있다 = (k) => Object.hasOwn(m, k);
  const 틀림 = (k) => ({ 됨: false, 칸: `agy.${k}` });
  if (있다('accounts')) {
    if (!Array.isArray(m.accounts) || m.accounts.length < 1 || m.accounts.length > 허용계정들.length || !m.accounts.every((a) => typeof a === 'string' && 허용계정들.includes(a))) return 틀림('accounts');
    값.accounts = [...new Set(m.accounts)];
  }
  if (있다('model')) { if (typeof m.model !== 'string' || !허용모델꼴.test(m.model)) return 틀림('model'); 값.model = m.model; }
  if (있다('bin')) { if (typeof m.bin !== 'string' || !실행파일꼴.test(m.bin) || m.bin.split('/').includes('..')) return 틀림('bin'); 값.bin = m.bin; }
  if (있다('stopPct')) { if (!Number.isInteger(m.stopPct) || m.stopPct < 50 || m.stopPct > 100) return 틀림('stopPct'); 값.stopPct = m.stopPct; }
  return { 됨: true, 값 };
}

/** <홈뿌리>/synk-argon-<이름>의 실제 자리(이름 꼴이 틀리거나 없으면 null). */
export function 계정자리(홈뿌리 = 기본홈뿌리, 이름) {
  if (typeof 이름 !== 'string' || !이름꼴.test(이름)) return null;
  try { return fs.realpathSync.native(path.join(홈뿌리, `synk-argon-${이름}`)); } catch { return null; }
}
const cli자리 = (자리) => path.join(자리, '.gemini', 'antigravity-cli');
/** 그 홈의 로그인 파일 경로들(있든 없든). */
export const 로그인파일들 = (자리) => 로그인파일이름들.map((n) => path.join(cli자리(자리), n));
export const 로그인있나 = (자리) => !!자리 && 로그인파일들(자리).some((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
/** 로그인 파일을 마지막으로 바꾼 때(ms). 없으면 null — 줄은 이 값을 막은 때 · 멈춘 때와 견주어 다시 로그인했는지 본다. */
export function 로그인때(자리) {
  if (!자리) return null;
  let 늦은 = null;
  for (const f of 로그인파일들(자리)) { try { const t = fs.statSync(f).mtimeMs; 늦은 = 늦은 == null ? t : Math.max(늦은, t); } catch { /* 없음 */ } }
  return 늦은;
}

/** 그 홈의 settings.json이 구독 몫만 쓰는가 → { 안전, 까닭 }. 파일이 없으면 안전(agy는 false 기본값을 적지 않는다). */
export function 구독설정안전(자리) {
  const f = path.join(cli자리(자리), 'settings.json');
  let 글;
  try { 글 = fs.readFileSync(f, 'utf8'); } catch (e) { return e?.code === 'ENOENT' ? { 안전: true, 까닭: null } : { 안전: false, 까닭: 'settings.json을 읽지 못했다' }; }
  let j;
  try { j = JSON.parse(글); } catch { return { 안전: false, 까닭: 'settings.json이 JSON이 아니다' }; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { 안전: false, 까닭: 'settings.json 꼴이 틀렸다' };
  if (j.useG1Credits === true) return { 안전: false, 까닭: 'useG1Credits가 켜져 있다(구독 몫 소진 뒤 유료 크레딧을 쓴다)' };
  if (j.modelProvider) return { 안전: false, 까닭: 'modelProvider가 있다(구독 로그인이 아닌 API 제공자)' };
  return { 안전: true, 까닭: null };
}

/** 자식 환경은 처음부터 만든다 — API 키 · 토큰 · 다른 변수를 넘기지 않는다. 자동 업데이트 확인도 끈다. */
export function 환경(자리) {
  const env = { HOME: 자리, PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', TZ: 'Asia/Seoul', TMPDIR: os.tmpdir(), AGY_CLI_DISABLE_AUTO_UPDATE: 'true' };
  for (const k of ['SystemRoot', 'windir']) if (process.env[k]) env[k] = process.env[k]; // 시험(Windows)에서만 있다
  return env;
}

const 남은꼴 = (남은) => typeof 남은 === 'number' && Number.isFinite(남은) && 남은 >= 0 && 남은 <= 1;
const 사용률 = (남은) => (남은꼴(남은) ? Math.round((1 - 남은) * 1000) / 10 : null);
/** 몫풀기가 붙이는 원래 남은 비율(열거되지 않는 칸 — 표시 · 저장 꼴은 그대로). 막힘풀림은 이것으로 문턱을 잰다(94.96%를 95.0%로 올려 막지 않게). */
export const 남은비율 = Symbol('agy 남은 비율');
const 때ms = (v) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null; };

/**
 * `agy -p /usage --output-format json` 출력(글 또는 객체) → { windowUsedPct, windowResetsAt, weeklyUsedPct, weeklyResetsAt }(풀림은 ms).
 * Gemini Models 묶음의 gemini-5h · gemini-weekly만 본다. disabled인 5시간 창은 null이다. 사용률이 하나도 없으면 null.
 */
export function 몫풀기(usageJson) {
  let j = usageJson;
  if (typeof j === 'string') {
    const i = j.indexOf('{');
    if (i < 0) return null;
    try { j = JSON.parse(j.slice(i)); } catch { j = 마지막JSON(j); }
  }
  if (!j || typeof j !== 'object') return null;
  const 묶음들 = j.command?.data?.groups;
  if (!Array.isArray(묶음들)) return null;
  const g = 묶음들.find((x) => /Gemini/i.test(String(x?.name || '')));
  const b = (id) => (Array.isArray(g?.buckets) ? g.buckets.find((x) => x?.id === id) : null);
  const 창 = b('gemini-5h'), 주간 = b('gemini-weekly');
  const 창쓸모 = 창 && 창.disabled !== true;
  const 몫 = {
    windowUsedPct: 창쓸모 ? 사용률(창.remaining_fraction) : null, windowResetsAt: 창쓸모 ? 때ms(창.reset_time) : null,
    weeklyUsedPct: 주간 ? 사용률(주간.remaining_fraction) : null, weeklyResetsAt: 주간 ? 때ms(주간.reset_time) : null,
  };
  if (몫.windowUsedPct == null && 몫.weeklyUsedPct == null) return null;
  Object.defineProperty(몫, 남은비율, { value: Object.freeze({
    window: 창쓸모 && 남은꼴(창.remaining_fraction) ? 창.remaining_fraction : null,
    weekly: 주간 && 남은꼴(주간.remaining_fraction) ? 주간.remaining_fraction : null,
  }), enumerable: false });
  return 몫;
}

/* 문턱 비교: 남은 비율이 있으면 반올림 없이 그대로 견준다 — 0.0500000001은 0.05보다 크고 0.0000000004는 0보다 크다(GPT r2 GA7).
 * 없으면(저장된 몫 · 시험 객체) 사용률로 잰다. */
const 창바닥 = (몫, 남은) => (남은 != null ? 남은 <= 0 : 몫.windowUsedPct != null && 몫.windowUsedPct >= 100);
const 주간넘음 = (몫, 남은, stopPct) => (남은 != null ? 남은 <= (100 - stopPct) / 100 : 몫.weeklyUsedPct != null && 몫.weeklyUsedPct >= stopPct);

/** 몫이 문턱을 넘었으면 다시 쓸 수 있는 때(ms), 아니면 null(부르기muse와 같다). 풀림을 모르거나 지났으면 지금부터 1시간 뒤. */
export function 막힘풀림(몫, stopPct, 지금) {
  if (!몫) return null;
  const 때들 = [];
  const 남은 = 몫[남은비율] || {};
  if (창바닥(몫, 남은.window ?? null)) 때들.push(몫.windowResetsAt);
  if (주간넘음(몫, 남은.weekly ?? null, stopPct)) 때들.push(몫.weeklyResetsAt);
  if (!때들.length) return null;
  return Math.max(...때들.map((t) => (Number.isFinite(t) && t > 지금 ? t : 지금 + 모름쉼)));
}

/** CLI 오류 글 → QUOTA · LOGIN_EXPIRED · TIMEOUT · MODEL_UNAVAILABLE · CLI_FAILED. 모델의 답 글은 넣지 않는다(공모 글의 「429」로 계정을 막지 않게).
 * CLI 스스로의 시간 끝(print timeout reached · DEADLINE_EXCEEDED)은 계정 탓이 아니라 TIMEOUT이다. */
export function 오류가르기(글) {
  const s = String(글 || '');
  // CLI 인자 · 옵션 해석 오류는 먼저 CLI_FAILED다 — 「unknown option: --print-timeout」을 시간 끝으로 읽지 않는다(GPT r2 GA5)
  if (/unknown (?:flag|option|argument)|flag provided but not defined|unrecognized (?:flag|option|argument)|invalid (?:flag|option|argument)/i.test(s)) return 'CLI_FAILED';
  if (/RESOURCE_EXHAUSTED|\bquota\b|rate.?limit|\b429\b|usage limit/i.test(s)) return 'QUOTA';
  if (/UNAUTHENTICATED|\b401\b|not logged in|not signed in|authentication failed/i.test(s)) return 'LOGIN_EXPIRED';
  if (/DEADLINE_EXCEEDED|\btimed?\s*out\b|context deadline|print.?timeout(?:\s+(?:exceeded|reached|expired))/i.test(s)) return 'TIMEOUT';
  if (/invalid model|unknown model|model .* not found/i.test(s)) return 'MODEL_UNAVAILABLE';
  return 'CLI_FAILED';
}

/**
 * `/usage`(모델 회차 없음, 부를 때와 같은 환경)로 몫을 읽는다 → 몫 | { 로그인: false } | { 한도: true }(CLI가 한도 오류를 냈다) |
 * { 실행파일불안전: true }(띄우지 않음) | null(모름 → 그 계정을 쓴다 · 미설치면 띄우지 않고 null). 실행파일검사안함은 시험(가짜 CLI)만 준다.
 * lstat · 실행함수는 시험이 가짜 파일시스템과 띄우기 횟수를 볼 때만 준다(검사를 끄지는 못한다).
 */
export async function 몫읽기({ bin, 계정자리: 자리, 시간ms = 25e3, 실행파일검사안함 = false, lstat, 실행함수 = 실행 }) {
  const 실행파일 = agy경로(bin);
  if (!실행파일검사안함) {
    // 있든 없든 먼저 본다(GA1): 미설치면 띄우지 않고 모름, 불안전하면 띄우지 않고 알린다
    const 검사 = 실행파일안전(실행파일, { lstat });
    if (검사.상태 === '없음') return null;
    if (!검사.안전) return { 실행파일불안전: true };
  }
  const r = await 실행함수(실행파일, ['-p', '/usage', '--output-format', 'json'], { env: 환경(자리), cwd: os.tmpdir(), 시간ms, 출력한도: 256 * 1024 });
  if (r.끊김 || r.오류) return null;
  if (r.code !== 0) {
    const 꼴 = 오류가르기(`${String(r.err || '').slice(-4000)}\n${String(r.out || '').slice(-4000)}`);
    return 꼴 === 'LOGIN_EXPIRED' ? { 로그인: false } : 꼴 === 'QUOTA' ? { 한도: true } : null;
  }
  return 몫풀기(r.out);
}

/**
 * 쓸 계정을 고른다 → { 계정, 자리, 몫, 본, 로그인수, 설정불안전수, 풀림, 다시볼 }(부르기muse 계정고르기와 같은 규칙).
 * 로그인 파일이 없거나 settings.json이 유료 크레딧 · API 제공자를 켰으면 건너뛴다. 막힌 계정은 막은 때(blockedAt) 뒤에 로그인 파일이 바뀌었거나
 * 1시간이 지났으면 다시 본다(다시볼). 몫이 문턱을 넘거나 /usage가 한도 오류를 내면 본에 until을 남기고 건너뛴다. 몫을 못 읽으면 그 계정을 쓴다.
 */
export async function 계정고르기({ 계정들, stopPct, 홈뿌리 = 기본홈뿌리, bin, 지금, 막힌계정 = {}, 뺄계정 = [], 몫읽기함수 = 몫읽기, 실행파일검사안함 = false, 모델 = null }) {
  const 본 = [], 다시볼 = [];
  let 로그인수 = 0, 설정불안전수 = 0, 풀림 = null;
  const 이른 = (t) => { if (Number.isFinite(t) && t > 지금) 풀림 = 풀림 == null ? t : Math.min(풀림, t); };
  for (const 이름 of 계정들) {
    const 자리 = 계정자리(홈뿌리, 이름);
    if (!로그인있나(자리)) { 본.push({ 이름, 로그인: false }); continue; }
    if (!구독설정안전(자리).안전) { 설정불안전수 += 1; 본.push({ 이름, 막힘: 'CONFIG_INVALID' }); continue; }
    let 막힘 = 막힌계정[이름];
    if (Number.isFinite(막힘?.blockedAt) && ((로그인때(자리) ?? -Infinity) > 막힘.blockedAt || 지금 - 막힘.blockedAt >= 다시보기)) { 다시볼.push(이름); 막힘 = undefined; }
    if (막힘?.login === false) { 본.push({ 이름, 로그인: false, 막힘: 'LOGIN_EXPIRED' }); continue; }
    // 몫 막힘(until)과 모델 막힘(modelBlocked)은 칸이 다르다. 옛 상태의 modelUnavailable: true(어느 모델인지 모름)의 until은 몫 막힘으로 읽지 않는다(GPT r2 GA4).
    const 몫까지 = 막힘?.modelUnavailable ? null : 막힘?.until;
    if (몫까지 && 몫까지 > 지금) { 로그인수 += 1; 본.push({ 이름, 막힘: 'QUOTA', until: 몫까지 }); 이른(몫까지); continue; }
    // 모델 막힘은 지금 부르려는 모델과 같을 때만 지킨다 — 설정의 agy.model을 바꾸면 그 계정을 바로 다시 쓴다. 막은 뒤 다시 로그인했으면 다시 본다.
    const mb = 막힘?.modelBlocked;
    if (mb && typeof mb === 'object' && 모델 && mb.model === 모델 && Number.isFinite(mb.until) && mb.until > 지금
      && !((로그인때(자리) ?? -Infinity) > (Number.isFinite(mb.blockedAt) ? mb.blockedAt : Infinity))) {
      로그인수 += 1; 본.push({ 이름, 막힘: 'MODEL_UNAVAILABLE', until: mb.until }); 이른(mb.until); continue;
    }
    if (뺄계정.includes(이름)) { 로그인수 += 1; 본.push({ 이름, 뺌: true }); continue; }
    const 몫 = await 몫읽기함수({ bin, 계정자리: 자리, ...(실행파일검사안함 ? { 실행파일검사안함 } : {}) });
    if (몫?.실행파일불안전) { 설정불안전수 += 1; 본.push({ 이름, 막힘: 'CONFIG_INVALID', 실행파일불안전: true }); continue; }
    if (몫?.로그인 === false) { 본.push({ 이름, 로그인: false, 막힘: 'LOGIN_EXPIRED', 새로: true }); continue; }
    로그인수 += 1;
    // /usage가 한도 오류로 끝났다 — 몫을 모르니 1시간 막고 다음 계정으로(줄이 until을 적는다)
    if (몫?.한도 === true) { const until = 지금 + 모름쉼; 본.push({ 이름, 막힘: 'QUOTA', until, 새로한도: true }); 이른(until); continue; }
    const until = 막힘풀림(몫, stopPct, 지금);
    if (until != null) { 본.push({ 이름, 몫, until }); 이른(until); continue; }
    본.push({ 이름, 몫 });
    return { 계정: 이름, 자리, 몫, 본, 로그인수, 설정불안전수, 풀림, 다시볼 };
  }
  return { 계정: null, 자리: null, 몫: null, 본, 로그인수, 설정불안전수, 풀림, 다시볼 };
}

/** agy 인자(stream-json 입출력 · 샌드박스 · 빗금 명령 끔). 수준은 모델 slug가 고르므로 --effort를 주지 않는다. */
export function 인자({ 모델, 시간ms, 스키마파일 }) {
  return ['--input-format', 'stream-json', '--output-format', 'stream-json', '--model', 모델,
    '--print-timeout', `${Math.max(1, Math.ceil(시간ms / 1000))}s`, '--sandbox', '--disable-slash-commands',
    ...(스키마파일 ? ['--json-schema', 스키마파일] : [])];
}

/**
 * agy를 띄워 stdout을 줄마다 읽는다 → { init, result, 끊김, 오류, code, err }. result 사건이 오면 끝남여유ms 뒤에도 살아 있는 묶음을 끈다 —
 * 답을 내고도 끝나지 않는 agy를 기다리다 받은 답까지 버리지 않게(제미나이구독호출.js 10-19). JSON이 아닌 줄은 건너뛴다.
 */
function 받기({ 실행파일, args, env, cwd, 입력, 시간ms, 여유ms, 죽임유예ms = 5e3, 마무리ms = 1e3 }) {
  return new Promise((resolve) => {
    const [command, argv] = 명령꼴(실행파일, args);
    const 묶음 = process.platform !== 'win32';
    let init = null, result = null, 끊김 = false, 끝 = false, err = '', 버퍼 = '', child, 여유 = null, 마저 = null;
    const 끄기 = (sig) => { try { if (묶음) process.kill(-child.pid, sig); else child.kill(sig); } catch { try { child.kill(sig); } catch { /* 이미 끝남 */ } } };
    const 마침 = (값) => { if (끝) return; 끝 = true; clearTimeout(시계); clearTimeout(여유); clearTimeout(마저); resolve({ init, result, 끊김, err, ...값 }); };
    try {
      child = spawn(command, argv, { env, cwd, detached: 묶음, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) { resolve({ init, result, 끊김, err, code: -1, 오류: e.code || String(e) }); return; }
    // 바깥 시간 끝: SIGTERM → 죽임유예 뒤 SIGKILL → 마무리 뒤에도 close가 오지 않으면(묶음 밖으로 나간 손주가 파이프를 물고 있다) 파이프를 끊고 끝낸다
    const 시계 = setTimeout(() => {
      끊김 = true; 끄기('SIGTERM');
      마저 = setTimeout(() => {
        끄기('SIGKILL');
        마저 = setTimeout(() => {
          for (const st of [child.stdin, child.stdout, child.stderr]) { try { st?.destroy(); } catch { /* 이미 닫힘 */ } }
          try { child.unref(); } catch { /* 이미 끝남 */ }
          마침({ code: null, 오류: null });
        }, 마무리ms);
      }, 죽임유예ms);
    }, 시간ms);
    const 줄읽기 = (줄) => {
      const s = 줄.trim();
      if (!s.startsWith('{') || result) return;
      let e; try { e = JSON.parse(s); } catch { return; }
      if (e?.event === 'init' && e.init) init = e.init;
      if (e?.event === 'result' && e.result) {
        result = e.result;
        clearTimeout(시계);
        여유 = setTimeout(() => { 끄기('SIGKILL'); 마침({ code: null, 오류: null, 닫음: true }); }, 여유ms);
      }
    };
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      if (result) return; // 결과 뒤에도 읽어 버린다 — 파이프가 차서 agy가 끝나지 못하는 일이 없게
      버퍼 += d;
      let i;
      while ((i = 버퍼.indexOf('\n')) >= 0) { const 줄 = 버퍼.slice(0, i); 버퍼 = 버퍼.slice(i + 1); 줄읽기(줄); }
      if (버퍼.length > 32 * 1024 * 1024) 버퍼 = 버퍼.slice(-1024);
    });
    child.stderr.on('data', (d) => { err += d; if (err.length > 64 * 1024) err = err.slice(-64 * 1024); });
    child.on('error', (e) => 마침({ code: -1, 오류: e.code || String(e) }));
    child.on('close', (code) => { if (버퍼) { 줄읽기(버퍼); 버퍼 = ''; } 마침({ code, 오류: null }); });
    child.stdin.on('error', () => { /* 먼저 끝난 자식 */ });
    child.stdin.end(입력, 'utf8');
  });
}

/** result에서 답 객체를 꺼낸다: structured_output이 객체면 그것, 아니면 response 글의 JSON(울타리 안 포함). */
function 답꺼내기(result) {
  const so = result?.structured_output;
  if (so && typeof so === 'object' && !Array.isArray(so)) return { 답: so, 원문: JSON.stringify(so) };
  const 글 = typeof so === 'string' ? so : typeof result?.response === 'string' ? result.response : '';
  if (!글.trim()) return { 답: null, 원문: null };
  let o = null;
  try { o = JSON.parse(글.trim()); } catch { o = 마지막JSON(글); }
  return { 답: o && typeof o === 'object' && !Array.isArray(o) ? o : null, 원문: 글 };
}

/**
 * 한 번 부른다 → { 됨, code, 답, 원문, 토큰, 걸린ms }.
 * code: CONFIG_INVALID · NOT_INSTALLED · LOGIN_EXPIRED · QUOTA · MODEL_UNAVAILABLE · TIMEOUT · BAD_OUTPUT · CLI_FAILED.
 * 부르기 전에 그 홈의 settings.json을 다시 보고(유료 크레딧 · API 제공자면 부르지 않는다), 실행 파일이 관리자 설치 자리인지 본다(실행파일안전).
 * 회차마다 빈 임시 작업 폴더를 cwd로 쓰고 끝에 지운다.
 * 가르는 글은 CLI가 낸 것뿐이다(result.error, 결과가 없으면 표준 오류).
 */
export async function agy부르기({ bin, 계정자리: 자리, 프롬프트, 스키마파일, 모델, 시간ms, 지금 = Date.now, 여유ms = 끝남여유ms,
  실행파일검사안함 = false, 바깥여유ms = 30e3, 죽임유예ms, 마무리ms, lstat }) {
  if (!자리 || !구독설정안전(자리).안전) return { 됨: false, code: 'CONFIG_INVALID', 걸린ms: 0 };
  const 실행파일 = agy경로(bin);
  if (실행파일검사안함) {
    if (!fs.existsSync(실행파일)) return { 됨: false, code: 'NOT_INSTALLED', 걸린ms: 0 };
  } else {
    const 검사 = 실행파일안전(실행파일, { lstat });
    if (검사.상태 === '없음') return { 됨: false, code: 'NOT_INSTALLED', 걸린ms: 0 };
    if (!검사.안전) return { 됨: false, code: 'CONFIG_INVALID', 실행파일불안전: true, 걸린ms: 0 };
  }
  const 작업폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-agy-work-'));
  const 시작 = 지금();
  try {
    const 입력 = JSON.stringify({ event: 'user', message: { content: 프롬프트 } }) + '\n';
    // --print-timeout이 먼저 끝내게 바깥 한도는 30초(바깥여유ms) 더 준다
    const r = await 받기({ 실행파일, args: 인자({ 모델, 시간ms, 스키마파일 }), env: 환경(자리), cwd: 작업폴더, 입력, 시간ms: 시간ms + 바깥여유ms, 여유ms, 죽임유예ms, 마무리ms });
    const 걸린ms = 지금() - 시작;
    const 토큰 = r.result?.usage ?? null;
    if (r.오류 === 'ENOENT') return { 됨: false, code: 'NOT_INSTALLED', 걸린ms };
    // 실패 글을 가르되, 가를 글 없이 시간 한도를 다 쓰고 끝났으면 CLI 스스로의 시간 끝(--print-timeout)이다
    const 실패꼴 = (글) => { const c = 오류가르기(글); return c === 'CLI_FAILED' && 걸린ms >= 시간ms ? 'TIMEOUT' : c; };
    if (!r.result) {
      if (r.끊김) return { 됨: false, code: 'TIMEOUT', 걸린ms };
      return { 됨: false, code: 실패꼴(String(r.err || '').slice(-4000)), 걸린ms };
    }
    if (r.result.status !== 'SUCCESS') return { 됨: false, code: 실패꼴(`${r.result.error ?? ''}\n${String(r.err || '').slice(-4000)}`), 토큰, 걸린ms };
    // 요청한 모델로 돌았다고 확인되지 않으면(init 사건이 없거나 다른 모델) 받지 않는다(다른 모델로 조용히 내리지 않는다)
    if (!r.init?.model || r.init.model !== 모델) return { 됨: false, code: 'MODEL_UNAVAILABLE', 토큰, 걸린ms };
    const { 답, 원문 } = 답꺼내기(r.result);
    if (!답) return { 됨: false, code: 'BAD_OUTPUT', 원문, 토큰, 걸린ms };
    return { 됨: true, code: null, 답, 원문, 토큰, 걸린ms };
  } finally {
    try { fs.rmSync(작업폴더, { recursive: true, force: true }); } catch { /* 임시 폴더 */ }
  }
}
