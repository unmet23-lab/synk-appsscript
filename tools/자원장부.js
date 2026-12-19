#!/usr/bin/env node
'use strict';
/**
 * 0토큰 통합 자원 장부(Wave 2C) — AI를 한 번도 부르지 않고 이 PC의 상태 파일 · 임대 DB · 구독 보드 · 설정 파일만 읽기 전용으로 모은다.
 *
 *   node tools/자원장부.js [--json] [--감속판정] [--구독폴더 <경로>] [--임대DB <파일>] [--상태폴더 <경로>] [--목록 <목록.json>] [--예약상태 <경로>] [--기본로그인 <경로>]
 *
 *   --json      JSON으로 낸다(없으면 사람이 읽는 몇 줄).
 *   --감속판정  감속(backpressure) 판정 객체만 낸다 — 클로드예약 실행기의 사전 점검이 쓴다.
 *
 * 읽는 것(모두 옵션 · 환경변수로 바꿀 수 있다 — 시험은 실제 사용자 파일을 읽지 않는다):
 * - claude: 솔리오 구독 보드(<구독 폴더>/board.json · SYNK_CLAUDE_SUBS_DIR)의 Claude 자동 계정 줄과 임대 DB(SYNK_OPUS_WORKER_STATE 또는
 *   <구독 폴더>/opus-worker-active.sqlite)의 account_leases. 이메일 · 토큰 · 계정 폴더 경로는 내지 않고 별칭(이메일 @ 앞)만 낸다.
 *   후보는 tools/lib/클로드구독계정.js의 실제 조회와 같다: 기본 로그인(CLAUDE_CONFIG_DIR 또는 ~/.claude에 .credentials.json이 있을 때) +
 *   보드의 Claude 자동 계정 줄(accounts/<폴더>가 있는 것) + 보드에 없는 accounts/claude-* 폴더.
 *   Fable 주간 몫은 보드 줄의 live.weeklyFable(쓴 비율)이다 — 빌릴 수 있는 계정 가운데 가장 덜 쓴 계정을 대표값으로 본다.
 *   build_pause는 모든 실제 후보가 6시간 안에 갱신된 board.json에서 100% 이상이고 미래 resetsAt까지 확인될 때만 참(verified)이다.
 *   보드가 없거나 낡았거나, 보드에 근거가 없는 후보(기본 로그인 · 보드 밖 폴더)가 있거나, 100%인데 미래 resetsAt이 없으면 거짓 · 미확인이다(fail-open).
 *   임대 중인 계정과 origin-build 그룹 만석은 build_pause가 아니다(실행기가 계정 여유 · 그룹 슬롯을 따로 기다린다) — 까닭의 참고로만 남긴다.
 * - gpt: <상태 폴더>/gpt-usage.json(수집 서버 · 굽기 도구가 남긴 bake1~3 주간 사용률 캐시)과 보드의 GPT 줄. 못 읽으면 미확인.
 *   무료 OpenAI API 만료는 <상태 폴더>/설정.json의 openaiFree(없으면 기본값 q121235 2026-12-15 · lalamerrose 2026-12-25)로 센다.
 * - media: <상태 폴더>/flow-shots.json(그날 Flow 4계정 샷 소모)과 기본 상한 48샷, Dreamina 월 23,500크레딧 기준선(<상태 폴더>/dreamina.json이 있으면 잔액).
 * - schedules: tools/클로드예약/목록.json의 동시 실행 그룹 정원과, 예약 상태 폴더가 있으면 그룹 슬롯 잠금이 몇 개 잡혔는지.
 *
 * 상태 폴더: --상태폴더 > SYNK_RESOURCE_STATE_DIR > Windows %LOCALAPPDATA%\synk\자원장부 > ~/.local/share/synk/자원장부(node --test 안에서는 주지 않으면 없음).
 * 기본 로그인 자리: --기본로그인 > SYNK_RESOURCE_DEFAULT_LOGIN_DIR > CLAUDE_CONFIG_DIR > ~/.claude(node --test 안에서는 주지 않으면 없음).
 * 출력에는 어떤 경로로도 @가 든 전체 이메일이 나가지 않는다(별칭화 · 마지막 출력 세척).
 * 종료 코드: 0(장부는 권고라 판정과 상관없이 0), 인자 오류 2.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 계정임대 = require('./lib/계정임대.cjs');

const 하루ms = 24 * 3600 * 1000;
const 기본 = {
  flow일상한: 48,
  flow멈춤잔여: 12,
  dreamina월크레딧: 23500,
  gpt감속문턱: 70,
  fable상한: 90,
  fable주초문턱: 60,
  fable주초일: 3,
  만료경보일: 7,
  보드신선ms: 6 * 3600 * 1000,
  gpt캐시유효ms: 7 * 하루ms,
  openaiFree: [{ 이름: 'q121235', 만료: '2026-12-15' }, { 이름: 'lalamerrose', 만료: '2026-12-25' }],
  gpt계정: ['bake1', 'bake2', 'bake3'],
};

class 인자오류 extends Error { constructor(m) { super(m); this.종료 = 2; } }

// ── 작은 도구 ─────────────────────────────────────────────────────────
const 수 = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const 때ms = v => {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && Number.isFinite(v)) return v < 1e12 ? v * 1000 : v;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
};
/** 창({ usedPercent, resetsAt }) 하나의 실효 사용률 — 초기화가 지났으면 0, 모르면 null. */
function 창사용률(창, now) {
  if (!창 || typeof 창 !== 'object') return null;
  const 초기화 = 때ms(창.resetsAt);
  if (초기화 != null && 초기화 <= now) return 0;
  return 수(창.usedPercent);
}
const 앞별칭 = email => {
  const s = typeof email === 'string' ? email.trim() : '';
  const i = s.indexOf('@');
  return i > 0 ? 별칭화(s.slice(0, i)) : '';
};
/**
 * 표시용 계정 식별자 — 이메일 꼴이면 @ 앞부분만, 제어문자는 지우고 공백은 하나로 줄인다. @는 어떤 경우에도 남기지 않는다(P1-3).
 * 비면 대체(없으면 빈 글)를 준다.
 */
function 별칭화(raw, 대체 = '') {
  let s = typeof raw === 'string' ? raw : raw == null ? '' : String(raw);
  s = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]/g, '').trim();
  const i = s.indexOf('@');
  if (i >= 0) s = s.slice(0, i);
  s = s.replace(/@/g, '').replace(/\s+/g, ' ').trim();
  return s || (대체 === '' ? '' : 별칭화(대체));
}
/** 마지막 출력 세척 — 혹시 남은 이메일 꼴(로컬@도메인.최상위)을 @ 앞부분만 남긴다. */
const 이메일세척 = 글 => String(글).replace(/([A-Za-z0-9._%+-]+)@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g, '$1');
/** KST 날짜(YYYY-MM-DD). */
const KST날 = ms => new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
const JSON읽기 = 파일 => {
  if (!파일) return { 됨: false, 까닭: '자리를 모른다' };
  try { return { 됨: true, 값: JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, '')) }; } catch (e) {
    return { 됨: false, 까닭: e?.code === 'ENOENT' ? '파일 없음' : '읽기 실패' };
  }
};
const 반올림 = v => (v == null ? null : Math.round(v * 10) / 10);

// ── 자리 ──────────────────────────────────────────────────────────────
function 구독폴더자리(옵션, env) {
  if (옵션.구독폴더) return path.resolve(옵션.구독폴더);
  return require('./lib/클로드구독계정.js').기본구독폴더(env) || null;
}
/** 기본 로그인 설정 폴더 — 클로드구독계정조회의 맨 앞 후보(CLAUDE_CONFIG_DIR 또는 ~/.claude)와 같다. 시험 안에서 주지 않으면 null. */
function 기본로그인자리(옵션, env) {
  if (옵션.기본로그인) return path.resolve(옵션.기본로그인);
  if (env.SYNK_RESOURCE_DEFAULT_LOGIN_DIR) return path.resolve(env.SYNK_RESOURCE_DEFAULT_LOGIN_DIR);
  if (env.NODE_TEST_CONTEXT || process.env.NODE_TEST_CONTEXT) return null; // 시험은 실제 사용자 로그인을 읽지 않는다
  return env.CLAUDE_CONFIG_DIR ? path.resolve(env.CLAUDE_CONFIG_DIR) : path.join(os.homedir(), '.claude');
}
function 임대DB자리(옵션, env, 구독폴더) {
  if (옵션.임대DB) return 계정임대.임대DB파일(path.resolve(옵션.임대DB));
  if (env.SYNK_OPUS_WORKER_STATE) return 계정임대.임대DB파일(path.resolve(env.SYNK_OPUS_WORKER_STATE));
  return 구독폴더 ? 계정임대.임대DB파일(path.join(구독폴더, 'opus-worker-active.sqlite')) : null;
}
function 상태폴더자리(옵션, env, platform = process.platform) {
  if (옵션.상태폴더) return path.resolve(옵션.상태폴더);
  if (env.SYNK_RESOURCE_STATE_DIR) return path.resolve(env.SYNK_RESOURCE_STATE_DIR);
  if (env.NODE_TEST_CONTEXT) return null; // 시험은 실제 사용자 상태를 읽지 않는다
  if (platform === 'win32') return path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', '자원장부');
  return path.join(os.homedir(), '.local', 'share', 'synk', '자원장부');
}
function 예약상태자리(옵션, env) {
  if (옵션.예약상태) return path.resolve(옵션.예약상태);
  if (env.SYNK_CLAUDE_SCHED_DIR) return path.resolve(env.SYNK_CLAUDE_SCHED_DIR);
  if (env.NODE_TEST_CONTEXT) return null;
  return require('./클로드예약/lib/공통.js').defaultStateDir(env);
}

// ── Claude ───────────────────────────────────────────────────────────
const 줄들꺼내기 = 보드값 => (Array.isArray(보드값) ? 보드값 : Array.isArray(보드값?.rows) ? 보드값.rows : null);
/**
 * 보드의 Claude 자동 계정 줄 — 계정 모으기(tools/lib/클로드구독계정.js)와 같은 거르기: claude · auto · 폴더 이름만 · needs-login이나 로그인 만료 제외.
 */
function 클로드줄들(보드값, now) {
  const 줄들 = 줄들꺼내기(보드값);
  if (!줄들) return null;
  return 줄들.filter(r => r && r.service === 'claude' && r.source === 'auto' && typeof r.folder === 'string' && r.folder && !/[\\/]/.test(r.folder)
    && r.state !== 'needs-login' && !(r.loginUntil && 때ms(r.loginUntil) != null && 때ms(r.loginUntil) <= now));
}

/**
 * 보드 줄 하나의 소진 판정 — 주간 · 5시간 창 가운데 하나라도 100% 이상이고 미래 resetsAt이 확인되면 소진.
 * 100% 이상인데 resetsAt이 없으면 고착(영구로 막힐 위험이라 소진 근거로 쓰지 않는다). resetsAt이 지났으면 풀린 것이다.
 */
function 소진판정(r, now) {
  let 소진 = false, 고착 = false;
  for (const 창 of [r?.live?.weekly, r?.live?.session]) {
    const u = 수(창?.usedPercent);
    if (u == null || u < 100) continue;
    const 때 = 때ms(창.resetsAt);
    if (때 == null) 고착 = true;
    else if (때 > now) 소진 = true;
  }
  return { 소진, 고착: !소진 && 고착 };
}

const 폴더인가 = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const 파일인가 = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };

/** 기본 로그인의 email — <설정 폴더>/.claude.json 또는 (~/.claude면) ~/.claude.json의 oauthAccount.emailAddress. 출력에는 내지 않는다(보드 줄을 찾는 데만 쓴다). */
function 기본로그인email(dir) {
  for (const f of [path.join(dir, '.claude.json'), path.join(path.dirname(dir), '.claude.json')]) {
    const r = JSON읽기(f);
    const e = r.됨 ? r.값?.oauthAccount?.emailAddress : null;
    if (typeof e === 'string' && e.includes('@')) return e.trim().toLowerCase();
  }
  return null;
}

/**
 * 그 설정 폴더에 지금 로그인된 실계정 — { email, orgId } (소문자). <폴더>/.claude.json(기본 로그인은 옆의 ~/.claude.json도)의 oauthAccount를 읽는다.
 * 못 읽으면 null(판정에 쓰지 않는다). 출력에는 내지 않는다.
 */
function 로그인신원(dir, { 옆도 = false } = {}) {
  if (!dir) return null;
  for (const f of [path.join(dir, '.claude.json'), ...(옆도 ? [path.join(path.dirname(dir), '.claude.json')] : [])]) {
    const r = JSON읽기(f);
    const o = r.됨 ? r.값?.oauthAccount : null;
    const e = typeof o?.emailAddress === 'string' && o.emailAddress.includes('@') ? o.emailAddress.trim().toLowerCase() : null;
    if (!e) continue;
    const org = typeof o.organizationUuid === 'string' && o.organizationUuid.trim() ? o.organizationUuid.trim().toLowerCase() : null;
    return { email: e, orgId: org };
  }
  return null;
}
/** 보드 줄의 조직 칸(있을 때만) — 소문자. */
const 줄조직 = r => {
  const v = r?.orgId ?? r?.organizationUuid ?? r?.org?.id ?? null;
  return typeof v === 'string' && v.trim() ? v.trim().toLowerCase() : null;
};
/** 그 폴더의 로그인 파일(.claude.json · .credentials.json, 기본 로그인은 옆의 ~/.claude.json도) 가운데 가장 새 mtimeMs. 못 읽으면 null. */
function 로그인파일ms(dir, { 옆도 = false } = {}) {
  if (!dir) return null;
  let 최신 = null;
  for (const f of [path.join(dir, '.claude.json'), path.join(dir, '.credentials.json'), ...(옆도 ? [path.join(path.dirname(dir), '.claude.json')] : [])]) {
    try { const m = fs.statSync(f).mtimeMs; if (최신 == null || m > 최신) 최신 = m; } catch { /* 없음 */ }
  }
  return 최신;
}
/**
 * 보드 줄이 지금 그 폴더의 로그인과 같은 실계정인가(r2 P1-11 · r3 P1-11) — 로그인을 못 읽으면 판정하지 않는다(true).
 *   1. email이 다르면 false.
 *   2. 로그인에 조직(organizationUuid)이 있는데 보드 줄에 orgId · organizationUuid가 없거나 다르면 false — 실제 Solio board.json은 조직을 적지 않으므로
 *      같은 email의 조직 전환 재로그인을 보드가 증명할 수 없다(조직 미확인 · fail-open).
 *   3. 로그인 파일(.claude.json · .credentials.json)이 이 줄의 관측 시각(live.readAt → live.checkedAt → 없으면 board.json mtime, r4 P1-11)보다 새로우면
 *      재로그인 뒤 이 줄이 아직 갱신되지 않은 것이라 false(다른 계정이 board.json을 덮어써 파일 mtime만 최신이어도 이 줄은 재로그인 전 관측이다).
 */
function 줄로그인일치(r, 신원, { 보드파일ms = null, 로그인파일ms: 로그인ms = null } = {}) {
  if (!r) return true;
  // 행별 관측 시각(검수 r4 P1-11): board.json 파일 mtime은 다른 계정 줄이 갱신돼도 최신이 되므로, 이 줄의 실제 관측 시각(live.readAt → live.checkedAt)을 먼저 본다.
  // 검수 r5 P1-5: 신원(.claude.json)을 못 읽어도(.credentials.json만 있음) 로그인 파일이 이 줄보다 새로우면 재로그인 뒤 미갱신 줄이다.
  const 행관측ms = [때ms(r.live?.readAt), 때ms(r.live?.checkedAt), Number.isFinite(보드파일ms) ? 보드파일ms : null].find((x) => Number.isFinite(x)) ?? null;
  if (Number.isFinite(로그인ms) && Number.isFinite(행관측ms) && 로그인ms > 행관측ms) return false;
  if (!신원) return true;
  const 줄email = typeof r.email === 'string' ? r.email.trim().toLowerCase() : '';
  if (줄email && 줄email !== 신원.email) return false;
  const org = 줄조직(r);
  if (신원.orgId && (!org || org !== 신원.orgId)) return false;
  return true;
}
/** 실계정 열쇠 — 오푸스워커.중복열쇠와 같은 기준(email과 조직을 둘 다 알 때만 email|id:org). 모르면 null(합치지 않는다). */
const 실계정열쇠 = 신원 => (신원?.email && 신원.orgId ? `${신원.email}|id:${신원.orgId}` : null);

/** Fable 가드 — 대표 계정의 쓴 비율과 그 주가 풀린 때로 가른다. */
function fable가드(사용률, 초기화ms, now, 문턱 = 기본) {
  if (사용률 == null) return '미확인';
  if (사용률 > 문턱.fable상한) return '90초과';
  if (초기화ms != null) {
    const 주시작 = 초기화ms - 7 * 하루ms;
    if (now - 주시작 < 문턱.fable주초일 * 하루ms && 사용률 > 문턱.fable주초문턱) return '주초60초과';
  }
  return '정상';
}

function 클로드모으기({ 구독폴더, 임대DB, now, 기본로그인 = null, 임대목록 = 계정임대.임대목록 }) {
  const 보드파일 = 구독폴더 ? path.join(구독폴더, 'board.json') : null;
  const 보드 = 보드파일 ? JSON읽기(보드파일) : { 됨: false, 까닭: '구독 폴더를 모른다' };
  const 줄들 = 보드.됨 ? 클로드줄들(보드.값, now) : null;
  // 보드 신선도 — 솔리오가 board.json을 6시간 넘게 갱신하지 않았으면 그 숫자로 막지 않는다.
  let 보드나이ms = null;
  let 보드파일ms = null;
  if (보드.됨 && 보드파일) { try { 보드파일ms = fs.statSync(보드파일).mtimeMs; 보드나이ms = Math.max(0, now - 보드파일ms); } catch { 보드나이ms = null; } }
  const 보드신선 = 보드나이ms != null && 보드나이ms <= 기본.보드신선ms;
  let 임대들 = [];
  let 임대읽음 = false;
  if (임대DB) {
    try { 임대들 = 임대목록(임대DB, { 지금: new Date(now) }); 임대읽음 = true; } catch { 임대들 = []; }
  }
  const 산임대 = 임대들.filter(x => x.살아있음);
  const 임대중열쇠 = new Set();
  // 임대 행의 account_key는 계정 설정 폴더의 정규 경로다 — 후보와 같은 방식으로 만들어 견준다(경로는 밖으로 내지 않는다).
  const 임대행 = 임대DB && 임대읽음 ? (() => { try { return 계정임대.임대행읽기(임대DB); } catch { return []; } })() : [];
  const 살아있는작업 = new Set(산임대.map(x => `${x.작업}\0${x.별칭}`));
  for (const r of 임대행) if (살아있는작업.has(`${r.job_id}\0${r.alias}`)) 임대중열쇠.add(계정임대.행열쇠(r.account_key));
  // 활성 격리(UNCONFIRMED_CHILD_EXIT 등) 계정 — 부모 임대 행이 회수됐어도 실제 임대 함수가 거절하므로 빌릴 수 있는 계정에서 뺀다(검수 r3 P1-D).
  let 격리중열쇠 = new Set();
  if (임대DB && 임대읽음) { try { 격리중열쇠 = 계정임대.활성격리열쇠들(임대DB, { 지금: new Date(now) }); } catch { 격리중열쇠 = new Set(); } }

  // ── 후보(클로드구독계정조회와 같은 범위) ──
  const { 구독정보, 끝난정보인가 } = require('./lib/클로드구독계정.js');
  const 계정폴더 = 구독폴더 ? path.join(구독폴더, 'accounts') : null;
  const 본자리 = new Set();
  const 후보들 = [];
  // 기본 로그인 — .credentials.json이 있을 때만 실제 후보다. 계정 폴더와 같은 자리(정션)면 두 번 세지 않는다.
  let 기본후보 = null;
  if (기본로그인 && 폴더인가(기본로그인) && 파일인가(path.join(기본로그인, '.credentials.json'))) {
    const 열쇠 = 계정임대.경로정규화(기본로그인);
    본자리.add(열쇠);
    const email = 기본로그인email(기본로그인);
    const 신원 = 로그인신원(기본로그인, { 옆도: true });
    const 줄 = email ? (줄들꺼내기(보드.값) || []).find(r => r && r.service === 'claude' && typeof r.email === 'string' && r.email.trim().toLowerCase() === email && r.state !== 'needs-login') : null;
    const 기본시각 = { 보드파일ms, 로그인파일ms: 로그인파일ms(기본로그인, { 옆도: true }) };
    const 불일치 = Boolean(줄) && !줄로그인일치(줄, 신원, 기본시각);
    기본후보 = { 줄: 불일치 ? null : 줄 || null, 별칭: '기본', 열쇠, 근거: Boolean(줄) && !불일치, 기본: true, 신원, 구독: 구독정보([path.join(기본로그인, '.claude.json'), path.join(path.dirname(기본로그인), '.claude.json')], 신원), 재로그인불일치: 불일치, 시각: 기본시각 };
  }
  const 보드계정 = [];
  for (const r of 줄들 || []) {
    const dir = 계정폴더 ? path.join(계정폴더, r.folder) : null;
    if (!dir || !폴더인가(dir)) continue; // 계정 모으기처럼 폴더가 실제로 있는 줄만 후보다
    const 열쇠 = 계정임대.경로정규화(dir);
    if (본자리.has(열쇠)) {
      // 기본 로그인과 같은 자리(정션) — 이 줄이 기본 로그인의 근거다.
      if (기본후보 && 기본후보.열쇠 === 열쇠 && !기본후보.줄 && !기본후보.재로그인불일치 && 줄로그인일치(r, 기본후보.신원, 기본후보.시각)) Object.assign(기본후보, { 줄: r, 근거: true });
      continue;
    }
    본자리.add(열쇠);
    // 그 폴더의 지금 로그인이 보드 줄과 다른 실계정이면(재로그인) 그 줄의 소진 숫자는 이 폴더의 근거가 아니다 — 미확인(재로그인 불일치 · fail-open).
    const 신원 = 로그인신원(dir);
    const 불일치 = !줄로그인일치(r, 신원, { 보드파일ms, 로그인파일ms: 로그인파일ms(dir) });
    보드계정.push({ 줄: 불일치 ? null : r, 별칭: 별칭화(앞별칭(r.email), r.folder) || 별칭화(r.folder), 열쇠, 근거: !불일치, 신원: 신원 || { email: typeof r.email === 'string' ? r.email.trim().toLowerCase() : null, orgId: 줄조직(r) }, 구독: 구독정보([path.join(dir, '.claude.json')]), 재로그인불일치: 불일치 });
  }
  // 보드에 어떤 줄로든 올라간 폴더는 「보드에 없는 폴더」로 다시 줍지 않는다(계정 모으기와 같다).
  const 보드폴더 = new Set((줄들꺼내기(보드.값) || []).filter(r => r && typeof r.folder === 'string').map(r => r.folder.toLowerCase()));
  let 폴더이름들 = [];
  if (계정폴더) { try { 폴더이름들 = fs.readdirSync(계정폴더); } catch { 폴더이름들 = []; } }
  for (const n of 폴더이름들.sort()) {
    if (!/^claude-[a-z0-9_-]+$/i.test(n) || 보드폴더.has(n.toLowerCase())) continue;
    const dir = path.join(계정폴더, n);
    if (!폴더인가(dir)) continue;
    const 열쇠 = 계정임대.경로정규화(dir);
    if (본자리.has(열쇠)) continue;
    본자리.add(열쇠);
    보드계정.push({ 줄: null, 별칭: 별칭화(n), 열쇠, 근거: false, 신원: 로그인신원(dir), 구독: 구독정보([path.join(dir, '.claude.json')]) });
  }
  if (기본후보) 후보들.push(기본후보);
  후보들.push(...보드계정);
  // 같은 실계정(email · 조직)의 여러 폴더는 하나로 센다(r2 P1-12 · 오푸스워커 중복 제거와 같은 기준) — 어느 한 폴더가 임대 중이면 그 실계정 전체가 임대 중이다.
  const 묶음 = new Map();
  for (const c of 후보들) {
    const k = 실계정열쇠(c.신원);
    if (!k) continue;
    if (!묶음.has(k)) 묶음.set(k, []);
    묶음.get(k).push(c);
  }
  let 중복제외수 = 0;
  for (const 무리 of 묶음.values()) {
    if (무리.length < 2) continue;
    const 대표 = 무리.find(c => c.근거) || 무리[0];
    대표.같은열쇠들 = 무리.map(c => c.열쇠);
    대표.구독 = 무리.map(c => c.구독).filter(Boolean).sort((a, b) => b.때 - a.때)[0] || null; // 어느 폴더든 가장 새로 적힌 구독 정보로 본다
    for (const c of 무리) if (c !== 대표) { c.중복 = true; 중복제외수 += 1; }
  }
  // 구독이 끝난 계정은 검수 목록(클로드구독계정조회)과 같게 세지 않는다 — 옛 100%가 초기화 시각을 지나 「여유 0%」로 읽히던 것을 막는다(12-19)
  const 실후보들 = 후보들.filter(c => !c.중복 && !끝난정보인가(c.구독, now));

  const 계정들 = 실후보들.map(c => {
    const r = c.줄;
    const 판 = r ? 소진판정(r, now) : { 소진: false, 고착: false };
    const 임대중 = (c.같은열쇠들 || [c.열쇠]).some(k => 임대중열쇠.has(k));
    const 격리중 = (c.같은열쇠들 || [c.열쇠]).some(k => 격리중열쇠.has(k));
    return { 별칭: c.별칭, 기본: Boolean(c.기본), 보드근거: c.근거, ...(c.재로그인불일치 ? { 재로그인불일치: true, 상태: '미확인(재로그인 불일치)' } : {}),
      주간사용률: r ? 창사용률(r.live?.weekly, now) : null, 세션사용률: r ? 창사용률(r.live?.session, now) : null, fable사용률: r ? 창사용률(r.live?.weeklyFable, now) : null,
      fable초기화: r ? 때ms(r.live?.weeklyFable?.resetsAt) : null, 소진: 판.소진, 고착: 판.고착, 임대중, ...(격리중 ? { 격리중: true } : {}) };
  });
  const 가용 = 계정들.filter(a => !a.소진);
  const 빌릴수있음 = 가용.filter(a => !a.임대중 && !a.격리중);
  const fable후보 = 가용.filter(a => a.fable사용률 != null).sort((a, b) => a.fable사용률 - b.fable사용률);
  const 대표 = fable후보[0] || null;
  return {
    // 낡은 보드(6시간 넘음)의 숫자는 확인된 값이 아니다(검수 Astra P1): 가용 0개로 후발 예약을 멈추지 않게 미확인으로 낸다.
    확인됨: Boolean(줄들) && 보드신선,
    까닭: !줄들 ? (보드.됨 ? 'board.json 꼴이 아니다' : `board.json을 읽지 못했다(${보드.까닭})`)
      : !보드신선 ? `board.json이 ${보드나이ms == null ? '?' : Math.round(보드나이ms / 60000)}분 전에 갱신돼 낡았다(6시간 넘음 · 미확인)` : null,
    보드: { 신선: 보드신선, 나이분: 보드나이ms == null ? null : Math.round(보드나이ms / 60000), 상태: !보드.됨 ? '미확인' : 보드신선 ? '신선' : '낡음' },
    등록계정수: 줄들 ? 계정들.length : null,
    가용계정수: 줄들 ? 가용.length : null,
    빌릴수있는계정수: 줄들 ? 빌릴수있음.length : null,
    중복제외수,
    계정들: 계정들.map(({ fable초기화, ...a }) => a),
    임대: {
      확인됨: Boolean(임대DB) && 임대읽음,
      활성: 산임대.map(x => ({ 별칭: 별칭화(x.별칭, '?'), 작업: x.작업, 슬롯: x.슬롯, 종류: 계정임대.임대종류(x) })),
      회수대기: 임대들.filter(x => !x.살아있음).map(x => ({ 별칭: 별칭화(x.별칭, '?'), 종류: 계정임대.임대종류(x) })),
    },
    fable: {
      대표사용률: 대표 ? 대표.fable사용률 : null,
      대표계정: 대표 ? 대표.별칭 : null,
      가드: fable가드(대표 ? 대표.fable사용률 : null, 대표 ? 대표.fable초기화 : null, now),
    },
  };
}

/**
 * Claude 계정 소진으로 빌드를 쉬는가 — { 쉼, 확인, 까닭 }. 쉼은 모든 실제 후보가 신선한 보드에서 소진(100% 이상 · 미래 resetsAt)일 때만 참이다.
 * 확실히 쓸 수 있는 후보가 있으면 쉼 거짓 · 확인 참. 그 밖에 하나라도 모르면(보드 없음 · 낡음 · 근거 없는 후보 · 고착) 쉼 거짓 · 확인 거짓(fail-open).
 */
function 클로드쉼판정(claude) {
  if (claude.보드 && claude.보드.상태 === '낡음') return { 쉼: false, 확인: false, 까닭: `board.json이 ${claude.보드.나이분 ?? '?'}분 전에 갱신돼 낡았다(6시간 넘음 · 미확인)` };
  if (!claude.확인됨) return { 쉼: false, 확인: false, 까닭: claude.까닭 };
  const 확실가용 = claude.계정들.filter(a => a.보드근거 && !a.소진 && !a.고착);
  if (!claude.보드.신선) return { 쉼: false, 확인: false, 까닭: `board.json이 ${claude.보드.나이분 ?? '?'}분 전에 갱신돼 낡았다(6시간 넘음 · 미확인)` };
  if (확실가용.length) return { 쉼: false, 확인: true, 까닭: null };
  if (!claude.계정들.length) return { 쉼: false, 확인: false, 까닭: '실제 후보 계정을 찾지 못했다(미확인)' };
  const 불일치 = claude.계정들.filter(a => a.재로그인불일치);
  if (불일치.length) return { 쉼: false, 확인: false, 까닭: `보드 줄과 지금 로그인된 계정이 다른 후보가 있다(${불일치.map(a => a.별칭).join(', ')} · 미확인(재로그인 불일치))` };
  const 근거없음 = claude.계정들.filter(a => !a.보드근거);
  if (근거없음.length) return { 쉼: false, 확인: false, 까닭: `보드에 소진 근거가 없는 후보가 있다(${근거없음.map(a => a.별칭).join(', ')} · 미확인)` };
  const 고착 = claude.계정들.filter(a => a.고착);
  if (고착.length) return { 쉼: false, 확인: false, 까닭: `100%인데 미래 초기화 시각이 없는 후보가 있다(${고착.map(a => a.별칭).join(', ')} · 고착 위험이라 막지 않는다)` };
  return { 쉼: true, 확인: true, 까닭: `모든 Claude 후보 계정(${claude.계정들.length}개)이 한도 100%이고 초기화 전이다` };
}

// ── GPT ──────────────────────────────────────────────────────────────
/** gpt-usage.json — { updatedAt, accounts: { bake1: { weekly: { usedPercent, resetsAt } } | { usedPercent } | 숫자 } }. */
function gpt캐시읽기(파일, now) {
  const r = JSON읽기(파일);
  if (!r.됨) return { 확인됨: false, 까닭: r.까닭, 계정: {} };
  const 갱신 = 때ms(r.값?.updatedAt);
  if (갱신 != null && now - 갱신 > 기본.gpt캐시유효ms) return { 확인됨: false, 까닭: '캐시가 7일 넘게 낡았다', 계정: {} };
  const 계정 = {};
  for (const [이름, v] of Object.entries(r.값?.accounts || {})) {
    const u = typeof v === 'number' ? 수(v) : 창사용률(v?.weekly || v, now);
    if (u != null) 계정[이름] = u;
  }
  return { 확인됨: Object.keys(계정).length > 0, 까닭: Object.keys(계정).length ? null : '사용률 칸이 없다', 계정, 갱신: 갱신 ? new Date(갱신).toISOString() : null };
}

function gpt모으기({ 상태폴더, 구독폴더, now, 설정 }) {
  const 캐시 = gpt캐시읽기(상태폴더 ? path.join(상태폴더, 'gpt-usage.json') : null, now);
  const 계정이름 = Array.isArray(설정?.gptAccounts) && 설정.gptAccounts.length ? 설정.gptAccounts : 기본.gpt계정;
  const 보드 = 구독폴더 ? JSON읽기(path.join(구독폴더, 'board.json')) : { 됨: false };
  const 보드줄들 = 보드.됨 ? (Array.isArray(보드.값) ? 보드.값 : 보드.값?.rows || []) : [];
  const 계정들 = 계정이름.map(이름 => {
    let u = 캐시.계정[이름] ?? null;
    let 출처 = u != null ? '캐시' : null;
    if (u == null) {
      const 줄 = 보드줄들.find(r => r && /^(codex|chatgpt|gpt|openai)$/i.test(String(r.service || ''))
        && [r.label, r.folder, r.alias, 앞별칭(r.email)].some(v => typeof v === 'string' && v.toLowerCase() === 이름.toLowerCase()));
      const w = 줄 ? 창사용률(줄.live?.weekly, now) : null;
      if (w != null) { u = w; 출처 = '보드'; }
    }
    return { 이름: 별칭화(이름, '?'), 주간사용률: u, 출처: 출처 || '미확인' };
  });
  const 아는 = 계정들.filter(a => a.주간사용률 != null);
  const 평균 = 아는.length ? 아는.reduce((s, a) => s + a.주간사용률, 0) / 아는.length : null;
  const 가용 = 아는.filter(a => a.주간사용률 < 100);
  const 가용최고 = 가용.length ? Math.max(...가용.map(a => a.주간사용률)) : null;
  const 만료목록 = (Array.isArray(설정?.openaiFree) ? 설정.openaiFree : 기본.openaiFree).map(x => {
    const 이름 = 별칭화(x?.이름 ?? x?.name ?? '', '?');
    const 만료 = String(x.만료 ?? x.expires ?? '');
    const 끝 = /^\d{4}-\d{2}-\d{2}$/.test(만료) ? Date.parse(`${만료}T00:00:00+09:00`) : NaN;
    const 오늘 = Date.parse(`${KST날(now)}T00:00:00+09:00`);
    const 남은일 = Number.isFinite(끝) ? Math.round((끝 - 오늘) / 하루ms) : null;
    const 상태 = 남은일 == null ? '미확인' : 남은일 < 0 ? '만료' : 남은일 <= 기본.만료경보일 ? 'D-7 경보' : '정상';
    return { 이름, 만료, 남은일, 상태 };
  });
  return {
    확인됨: 아는.length > 0,
    상태: 아는.length ? (아는.length === 계정들.length ? '확인' : '일부 미확인') : '미확인',
    계정들,
    평균사용률: 반올림(평균),
    가용최고사용률: 가용최고,
    무료API: 만료목록,
    만료경보: 만료목록.filter(x => x.상태 !== '정상' && x.상태 !== '미확인').map(x => `${x.이름} ${x.상태}(${x.남은일}일)`),
  };
}

// ── 미디어 ────────────────────────────────────────────────────────────
/** flow-shots.json — { date, accounts: { <이름>: 샷 } } 또는 { days: { <YYYY-MM-DD>: { <이름>: 샷 } } }, 선택 { cap }. 날짜는 KST. */
function flow모으기({ 상태폴더, now, 설정 }) {
  const 상한 = Number.isInteger(설정?.flowDailyCap) && 설정.flowDailyCap > 0 ? 설정.flowDailyCap : 기본.flow일상한;
  const 오늘 = KST날(now);
  const r = JSON읽기(상태폴더 ? path.join(상태폴더, 'flow-shots.json') : null);
  let 오늘값 = null;
  if (r.됨) {
    if (r.값?.days && typeof r.값.days === 'object') 오늘값 = r.값.days[오늘] || {};
    else if (r.값?.date === 오늘) 오늘값 = r.값.accounts || {};
    else if (r.값?.date) 오늘값 = {}; // 다른 날 기록 — 오늘은 아직 쓴 것이 없다
  }
  if (!오늘값 || typeof 오늘값 !== 'object') {
    return { 확인됨: false, 까닭: r.됨 ? '꼴이 맞지 않는다' : r.까닭, 날: 오늘, 상한, 소모: null, 잔여: null, 계정: {} };
  }
  const 계정 = {};
  for (const [k, v] of Object.entries(오늘값)) {
    if (수(v) == null || v < 0) continue;
    const 이름 = 별칭화(k, '?');
    계정[이름] = (계정[이름] || 0) + v;
  }
  const 소모 = Object.values(계정).reduce((s, v) => s + v, 0);
  return { 확인됨: true, 날: 오늘, 상한, 소모, 잔여: Math.max(0, 상한 - 소모), 계정 };
}

function dreamina모으기({ 상태폴더 }) {
  const r = JSON읽기(상태폴더 ? path.join(상태폴더, 'dreamina.json') : null);
  const 잔액 = r.됨 ? 수(r.값?.availableCredits) : null;
  return { 월기준선: 기본.dreamina월크레딧, 잔액, 잔액확인: 잔액 != null, 갱신: r.됨 && r.값?.updatedAt ? String(r.값.updatedAt) : null };
}

// ── 예약 ──────────────────────────────────────────────────────────────
/** 잠금 파일이 있으면 그 자리를 잠가 보고 곧바로 놓는다(없으면 비었다) — 잡힌 수를 센다. */
function 그룹사용중(예약상태, 그룹, 정원, { 잠금 = require('./lib/OS잠금.js').OS잠금 } = {}) {
  if (!예약상태 || !fs.existsSync(예약상태)) return null;
  let n = 0;
  for (let i = 0; i < 정원; i += 1) {
    const 파일 = path.join(예약상태, 'locks', `group-${그룹}-slot-${i}.lock.sqlite`);
    if (!fs.existsSync(파일)) continue;
    let h = null;
    try { h = 잠금(파일, { 기다림ms: 0 }); } catch { return null; }
    if (h.busy) n += 1; else h.풀기();
  }
  return n;
}

function 예약모으기({ 목록파일, 예약상태 }) {
  const r = JSON읽기(목록파일);
  const 그룹 = r.됨 && r.값?.concurrencyGroups && typeof r.값.concurrencyGroups === 'object' ? r.값.concurrencyGroups : null;
  if (!그룹) return { 확인됨: false, 까닭: r.됨 ? 'concurrencyGroups 없음' : r.까닭, 그룹: {} };
  const 결과 = {};
  for (const [g, 정원] of Object.entries(그룹)) {
    const 사용중 = 그룹사용중(예약상태, g, 정원);
    결과[g] = { 정원, 사용중, 만석: 사용중 == null ? null : 사용중 >= 정원 };
  }
  const 트랙 = (r.값.tasks || []).filter(t => t && t.concurrencyGroup === 'origin-build').map(t => ({ id: t.id, track: t.track || null, remoteSlotRange: t.remoteSlotRange || null, times: t.schedule?.times || [] }));
  return { 확인됨: true, 그룹: 결과, originBuild트랙: 트랙 };
}

// ── 감속 판정 ─────────────────────────────────────────────────────────
function 감속판정({ claude, gpt, media, schedules }) {
  const ob = schedules.그룹?.['origin-build'];
  const 쉼 = 클로드쉼판정(claude);
  const 그룹만석 = ob?.만석 === true;
  const gpt감속 = gpt.확인됨 && ((gpt.평균사용률 != null && gpt.평균사용률 > 기본.gpt감속문턱) || (gpt.가용최고사용률 != null && gpt.가용최고사용률 > 기본.gpt감속문턱));
  const fable대체 = claude.fable.가드 === '90초과' || claude.fable.가드 === '주초60초과';
  const flow멈춤 = media.flow.확인됨 && media.flow.잔여 < 기본.flow멈춤잔여;
  const 까닭 = {};
  if (gpt감속) 까닭.gpt_benchmark_throttle = `GPT 주간 평균 ${gpt.평균사용률}% · 가용 최고 ${gpt.가용최고사용률}%가 ${기본.gpt감속문턱}%를 넘었다`;
  if (fable대체) 까닭.fable_use_opus_fallback = `Fable 대표 사용률 ${claude.fable.대표사용률}% (${claude.fable.가드})`;
  if (쉼.쉼) 까닭.build_pause = 쉼.까닭;
  if (flow멈춤) 까닭.flow_pause = `Flow 오늘 잔여 ${media.flow.잔여}샷이 ${기본.flow멈춤잔여}샷보다 적다`;
  // 참고(막지 않는다) — 판정이 미확인인 까닭, 지금 모두 임대 중, origin-build 그룹 만석은 실행기가 계정 여유 · 그룹 슬롯을 따로 기다린다.
  const 참고 = {};
  if (!쉼.확인 && 쉼.까닭) 참고.build_pause_unverified = 쉼.까닭;
  if (claude.확인됨 && claude.빌릴수있는계정수 === 0 && !쉼.쉼) 참고.claude_all_leased = `지금 빌릴 수 있는 Claude 계정이 없다(후보 ${claude.등록계정수} · 100% 미만 ${claude.가용계정수} · 활성 임대 ${claude.임대.활성.length}) — 임대는 곧 풀리므로 막지 않는다`;
  if (그룹만석) 참고.origin_build_group_full = `origin-build 그룹이 만석이다(${ob.사용중}/${ob.정원}) — 실행기가 그룹 슬롯을 기다린다`;
  return {
    gpt_benchmark_throttle: Boolean(gpt감속),
    fable_use_opus_fallback: Boolean(fable대체),
    build_pause: Boolean(쉼.쉼),
    flow_pause: Boolean(flow멈춤),
    // 판정에 쓴 자료를 실제로 읽었는가 — 실행기는 verified.build_pause가 참일 때만 build_pause로 막는다(못 읽었으면 경고만).
    verified: {
      gpt_benchmark_throttle: gpt.확인됨,
      fable_use_opus_fallback: claude.fable.가드 !== '미확인',
      build_pause: Boolean(쉼.확인),
      flow_pause: media.flow.확인됨,
    },
    까닭,
    참고,
  };
}

/** 장부 전체를 모은다 — 옵션: { 구독폴더, 임대DB, 상태폴더, 목록, 예약상태, now, env, platform }. */
function 장부모으기(옵션 = {}) {
  const env = 옵션.env || process.env;
  const now = 옵션.now != null ? Number(옵션.now) : Date.now();
  const 구독폴더 = 구독폴더자리(옵션, env);
  const 임대DB = 임대DB자리(옵션, env, 구독폴더);
  const 상태폴더 = 상태폴더자리(옵션, env, 옵션.platform);
  const 설정 = 상태폴더 ? (JSON읽기(path.join(상태폴더, '설정.json')).값 || {}) : {};
  const 목록파일 = 옵션.목록 ? path.resolve(옵션.목록) : path.join(__dirname, '클로드예약', '목록.json');
  const claude = 클로드모으기({ 구독폴더, 임대DB, now, 기본로그인: 기본로그인자리(옵션, env) });
  const gpt = gpt모으기({ 상태폴더, 구독폴더, now, 설정 });
  const media = { flow: flow모으기({ 상태폴더, now, 설정 }), dreamina: dreamina모으기({ 상태폴더 }) };
  const schedules = 예약모으기({ 목록파일, 예약상태: 예약상태자리(옵션, env) });
  const backpressure = 감속판정({ claude, gpt, media, schedules });
  return { 만든때: new Date(now).toISOString(), aiCalls: 0, claude, gpt, media, schedules, backpressure };
}

// ── 글 ───────────────────────────────────────────────────────────────
const 퍼센트 = v => (v == null ? '미확인' : `${v}%`);
function 사람글(장부, { 판정만 = false } = {}) {
  const b = 장부.backpressure;
  const 판정줄 = [
    `감속 판정: GPT 벤치마킹 감속 ${b.gpt_benchmark_throttle ? '권고' : '아님'} · Fable 대신 Opus ${b.fable_use_opus_fallback ? '권고' : '아님'} · 빌드 쉼 ${b.build_pause ? '권고' : '아님'} · Flow 쉼 ${b.flow_pause ? '권고' : '아님'}`,
    ...Object.values(b.까닭).map(x => `  - ${x}`),
    ...Object.values(b.참고 || {}).map(x => `  · 참고: ${x}`),
  ];
  if (판정만) return `${판정줄.join('\n')}\n`;
  const c = 장부.claude, g = 장부.gpt, f = 장부.media.flow;
  return [
    `Claude: ${c.확인됨 ? `후보 ${c.등록계정수} · 100% 미만 ${c.가용계정수} · 빌릴 수 있음 ${c.빌릴수있는계정수} · 보드 ${c.보드.상태}` : `미확인(${c.까닭})`}`,
    `  활성 임대: ${c.임대.활성.length ? c.임대.활성.map(x => `${x.별칭}(${x.종류}${x.슬롯 ? ` 슬롯 ${x.슬롯}` : ''})`).join(', ') : '없음'}`,
    `  Fable: ${퍼센트(c.fable.대표사용률)} · ${c.fable.가드}`,
    `GPT: ${g.계정들.map(a => `${a.이름} ${퍼센트(a.주간사용률)}`).join(' · ')} (평균 ${퍼센트(g.평균사용률)})`,
    `  무료 OpenAI API: ${g.무료API.map(x => `${x.이름} ${x.만료} 남은 ${x.남은일 ?? '?'}일 ${x.상태}`).join(' · ')}`,
    `Flow: ${f.확인됨 ? `오늘 ${f.소모}/${f.상한}샷 · 잔여 ${f.잔여}` : `미확인(${f.까닭})`} · Dreamina 월 ${장부.media.dreamina.월기준선.toLocaleString('en-US')}크레딧 기준${장부.media.dreamina.잔액확인 ? ` · 잔액 ${장부.media.dreamina.잔액}` : ''}`,
    `예약 그룹: ${Object.entries(장부.schedules.그룹).map(([k, v]) => `${k} ${v.사용중 ?? '?'}/${v.정원}`).join(' · ')}`,
    ...판정줄,
  ].join('\n') + '\n';
}

const 값인자 = { '--구독폴더': '구독폴더', '--임대DB': '임대DB', '--상태폴더': '상태폴더', '--목록': '목록', '--예약상태': '예약상태', '--기본로그인': '기본로그인' };
function 인자읽기(argv) {
  const 옵션 = { json: false, 판정만: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') 옵션.json = true;
    else if (a === '--감속판정') 옵션.판정만 = true;
    else if (Object.hasOwn(값인자, a)) {
      if (i + 1 >= argv.length) throw new 인자오류(`${a} 뒤에 값이 없다`);
      옵션[값인자[a]] = argv[++i];
    } else throw new 인자오류(`모르는 인자: ${a}`);
  }
  return 옵션;
}

function 실행(argv = process.argv.slice(2), { env = process.env, 쓰기 = s => process.stdout.write(s), 오류쓰기 = s => process.stderr.write(s), now } = {}) {
  let 옵션;
  try { 옵션 = 인자읽기(argv); } catch (e) { 오류쓰기(`[자원장부] ${e.message}\n`); return e.종료 || 2; }
  const 장부 = 장부모으기({ ...옵션, env, now });
  // 마지막 세척 — 어떤 경로로도 @가 든 전체 이메일이 stdout에 나가지 않는다(P1-3).
  if (옵션.json) 쓰기(이메일세척(`${JSON.stringify(옵션.판정만 ? 장부.backpressure : 장부, null, 2)}\n`));
  else 쓰기(이메일세척(사람글(장부, { 판정만: 옵션.판정만 })));
  return 0;
}

module.exports = { 장부모으기, 감속판정, 클로드모으기, 클로드쉼판정, 소진판정, gpt모으기, flow모으기, 예약모으기, fable가드, 줄로그인일치, 별칭화, 이메일세척, 인자읽기, 실행, 기본 };

if (require.main === module) process.exitCode = 실행();
