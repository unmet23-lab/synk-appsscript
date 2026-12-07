'use strict';
/**
 * 아침 점검(tools/아침점검.js)이 쓰는 두 가지 순수 점검(2026-12-06). 네트워크·AI 호출 없이 파일만 읽는다.
 *
 * - 만료임박점검: docs/_ops/만료감시.json의 기한과, OpenAI 검수조직 · Claude 무료 API 키(클로드_키목록.json 「키」)의 「결제 수단 없음 확인」(40일 유효)이
 *   (허용 파일의 확인유효일수, 7~90 정수가 아니면 40일) 만료 7일 전부터 만료 7일 뒤까지 들어오면 경보 항목을 준다.
 * - 앱계정한도점검: 지금 Claude 앱에 로그인한 계정(CLAUDE_CODE_USER_EMAIL → 앱 config.json lastKnownAccountUuid → ~/.claude.json)의 주간 사용률이 85% 이상이면, 여유 있는 다른 Claude 계정 두 개를 추천한다.
 *
 * 파일이 없거나 깨져도 예외를 던지지 않는다(아침 점검을 막지 않는다). 전체 이메일은 돌려주지 않고 @ 앞 별칭만 쓴다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { 한도키묶음읽기, 키지문계산 } = require('./오푸스워커크레딧.js');

const 하루ms = 24 * 3600_000;
const 기본감시파일 = path.join(__dirname, '..', '..', 'docs', '_ops', '만료감시.json');
const 오픈AI확인유효일수 = 40; // 허용 파일에 확인유효일수가 없거나 틀릴 때(tools/lib/오픈AI키.mjs와 같은 규칙)

/** 허용 파일의 확인유효일수 — 7~90 사이 정수면 그 값, 아니면 40(tools/lib/오픈AI키.mjs 허용 목록 읽기와 같다). */
function 확인유효일수읽기(허용) {
  const v = 허용?.확인유효일수;
  return Number.isInteger(v) && v >= 7 && v <= 90 ? v : 오픈AI확인유효일수;
}

const 짧은날 = (날짜) => 날짜.slice(5); // MM-DD

function JSON읽기(파일) {
  try {
    return JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, ''));
  } catch {
    return null;
  }
}

function kst오늘(지금) {
  return new Date(new Date(지금).getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

/** YYYY-MM-DD이고 실제 달력에 있는 날(2027-02-29 같은 없는 날은 거짓). */
const 날짜꼴 = (값) => {
  if (typeof 값 !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(값)) return false;
  const t = Date.parse(`${값}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === 값;
};

/** 출력에 쓸 별칭 — @가 들어 있으면 앞부분만 쓰고, 검수조직 허용 별칭 규칙(오픈AI키.mjs) 밖의 키·조직 ID 꼴은 가린다(r2 GA7). */
function 별칭가림(값, { 엄격 = false } = {}) {
  const s = String(값 ?? '').trim();
  const 앞 = s.includes('@') ? (앞별칭(s) || '') : s;
  if (!엄격) return 앞;
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(앞) && !/(sk-|org-|proj_)/i.test(앞) ? 앞 : '';
}

function 날더하기(날짜, 일수) {
  return new Date(Date.parse(`${날짜}T00:00:00Z`) + 일수 * 하루ms).toISOString().slice(0, 10);
}

function 남은일수(만료일, 오늘) {
  return Math.round((Date.parse(`${만료일}T00:00:00Z`) - Date.parse(`${오늘}T00:00:00Z`)) / 하루ms);
}

function 남은표시(남은일) {
  if (남은일 > 0) return `D-${남은일}`;
  if (남은일 === 0) return 'D-Day';
  return `만료 ${-남은일}일 경과`;
}

/** 워커와 같은 키 목록 — SYNK_CLAUDE_KEYS가 있으면 그 경로, 없으면 ~/SYNK_보안/클로드_키목록.json. node --test 안(env.NODE_TEST_CONTEXT)이면 null. */
function 기본클로드키목록파일(env = process.env) {
  if (env?.NODE_TEST_CONTEXT) return null; // node --test 안에서는 실제 보안 폴더를 읽지 않는다
  if (typeof env?.SYNK_CLAUDE_KEYS === 'string' && env.SYNK_CLAUDE_KEYS.trim()) return path.resolve(env.SYNK_CLAUDE_KEYS);
  return path.join(os.homedir(), 'SYNK_보안', '클로드_키목록.json');
}

function 기본오픈AI허용파일() {
  if (process.env.NODE_TEST_CONTEXT) return null; // node --test 안에서는 실제 보안 폴더를 읽지 않는다
  return path.join(os.homedir(), 'SYNK_보안', 'openai_검수몫.json');
}

/**
 * 만료 임박 항목 — [{ 종류, 별칭, 무엇, 만료일, 남은일, 표시, 조치, 글, 짧은글 }]를 만료가 가까운 차례로 준다.
 * -7 ≤ 남은일 ≤ 기준일수일 때만 싣는다(만료 8일 넘게 지난 것과 기준보다 먼 것은 뺀다).
 */
function 만료임박점검({ 지금 = new Date(), 기준일수 = 7, 감시파일 = 기본감시파일, 오픈AI허용파일, 클로드목록파일, env = process.env } = {}) {
  const 오늘 = kst오늘(지금);
  const 결과 = [];
  const 안인가 = (남은일) => 남은일 >= -7 && 남은일 <= 기준일수;

  const 감시 = 감시파일 ? JSON읽기(감시파일) : null;
  const 항목들 = Array.isArray(감시) ? 감시 : Array.isArray(감시?.항목) ? 감시.항목 : [];
  for (const x of 항목들) {
    if (!x || typeof x !== 'object' || !날짜꼴(x.만료일)) continue;
    const 남은일 = 남은일수(x.만료일, 오늘);
    if (!안인가(남은일)) continue;
    const 별칭 = 별칭가림(x.별칭) || '이름 없음';
    const 무엇 = String(x.무엇 || '').trim();
    const 조치 = String(x.조치 || '').trim();
    const 표시 = 남은표시(남은일);
    결과.push({
      종류: '감시', 별칭, 무엇, 만료일: x.만료일, 남은일, 표시, 조치,
      글: `${별칭}${무엇 ? ` ${무엇}` : ''} ${표시}(${x.만료일})${조치 ? `: ${조치}` : ''}`,
      짧은글: `${별칭}${무엇 ? ` ${무엇}` : ''} ${표시}(${짧은날(x.만료일)})`,
    });
  }

  const 허용파일 = 오픈AI허용파일 === undefined ? 기본오픈AI허용파일() : 오픈AI허용파일;
  const 허용 = 허용파일 ? JSON읽기(허용파일) : null;
  const 조직들 = Array.isArray(허용?.검수조직) ? 허용.검수조직 : [];
  const 유효일수 = 확인유효일수읽기(허용);
  for (const o of 조직들) {
    if (!o || typeof o !== 'object' || !날짜꼴(o.결제수단없음확인)) continue;
    const 만료일 = 날더하기(o.결제수단없음확인, 유효일수);
    const 남은일 = 남은일수(만료일, 오늘);
    if (!안인가(남은일)) continue;
    const 이름 = 별칭가림(o.이름, { 엄격: true }) || '비공개 조직';
    const 표시 = 남은표시(남은일);
    결과.push({
      종류: '오픈AI검수조직', 별칭: 이름, 무엇: '결제수단없음 확인', 만료일, 남은일, 표시,
      조치: '결제 화면을 다시 보고 결제수단없음확인 날짜를 고친다',
      글: `OpenAI 검수조직 ${이름} 결제수단없음 확인 만료 임박(${표시}, ${만료일})`,
      짧은글: `OpenAI ${이름} 결제수단없음 확인 ${표시}(${짧은날(만료일)})`,
    });
  }

  // 오푸스 워커의 무료 API 크레딧 키(클로드_키목록.json의 「키」) — 결제수단없음확인이 만료되면 워커가 그 키를 쓰지 않는다.
  const 클로드파일 = 클로드목록파일 === undefined ? 기본클로드키목록파일(env) : 클로드목록파일;
  const 클로드목록 = 클로드파일 ? JSON읽기(클로드파일) : null;
  // 「한도키」 꼴이 하나라도 틀렸으면(배열 · 객체 아님, 이름 · 키파일 없음, 키지문 꼴 틀림, 키지문 없이 키파일을 읽지 못함) 워커가 풀 전체를 쓰지 않는다
  // — 경보도 내지 않는다(fail-closed). 검사는 tools/lib/오푸스워커크레딧.js 한도키묶음읽기와 같은 함수다.
  // 워커가 쓰지 않는 키도 경보하지 않는다 — 한도키와 이름 · 키 파일(Windows는 대소문자 무시) · 키지문(적힌 값과 실제 한도키 파일에서 계산한 값) 겹침 · 16자리 16진수 키지문 없음.
  const 클로드폴더 = 클로드파일 ? path.dirname(path.resolve(클로드파일)) : null;
  const 한도 = 클로드목록 && 클로드폴더 ? 한도키묶음읽기(클로드목록, 클로드폴더) : { 틀림: null, 이름들: new Set(), 파일들: new Set(), 지문들: new Set() };
  const 클로드키들 = !한도.틀림 && Array.isArray(클로드목록?.키) ? 클로드목록.키 : [];
  const 클로드유효일수 = 확인유효일수읽기(클로드목록);
  const 경로열쇠 = 파일 => { const p = path.resolve(클로드폴더, 파일); return process.platform === 'win32' ? p.toLowerCase() : p; };
  const { 이름들: 클로드한도키이름, 파일들: 클로드한도키파일, 지문들: 클로드한도키지문 } = 한도;
  for (const k of 클로드키들) {
    if (!k || typeof k !== 'object' || k.한도USD != null || k.결제수단있음 === true || k.워커제외 === true || !날짜꼴(k.결제수단없음확인)) continue;
    if (클로드한도키이름.has(k.이름)) continue;
    if (typeof k.키파일 === 'string' && k.키파일 && 클로드한도키파일.has(경로열쇠(k.키파일))) continue;
    if (typeof k.키지문 !== 'string' || !/^[0-9a-f]{16}$/i.test(k.키지문)) continue;
    if (클로드한도키지문.has(k.키지문.toLowerCase())) continue;
    // 워커(무료키후보조회)와 같이 크레딧 만료일이 지났거나 꼴이 틀린 키, 키 파일이 없거나 실제 지문이 등록값과 다른 키는 쓰지 않으니 경보하지 않는다.
    if (k.만료일 != null && (!날짜꼴(k.만료일) || k.만료일 < 오늘)) continue;
    if (typeof k.키파일 !== 'string' || !k.키파일) continue;
    let 파일지문 = null;
    try {
      const 값 = fs.readFileSync(path.resolve(클로드폴더, k.키파일), 'utf8').replace(/^﻿/, '').trim();
      if (/^sk-ant-[A-Za-z0-9_-]+$/.test(값)) 파일지문 = 키지문계산(값);
    } catch { /* 키 파일 없음 — 아래에서 뺀다 */ }
    if (!파일지문 || 파일지문 !== k.키지문.toLowerCase() || 클로드한도키지문.has(파일지문)) continue;
    const 만료일 = 날더하기(k.결제수단없음확인, 클로드유효일수);
    const 남은일 = 남은일수(만료일, 오늘);
    if (!안인가(남은일)) continue;
    const 이름 = 별칭가림(k.이름, { 엄격: true }) || '비공개 키';
    const 표시 = 남은표시(남은일);
    결과.push({
      종류: '클로드무료키', 별칭: 이름, 무엇: '결제수단없음 확인', 만료일, 남은일, 표시,
      조치: 'Console 결제 화면을 다시 보고 클로드_키목록.json의 결제수단없음확인 날짜를 고친다',
      글: `Claude 무료 API 키 ${이름} 결제수단없음 확인 만료 임박(${표시}, ${만료일})`,
      짧은글: `Claude ${이름} 결제수단없음 확인 ${표시}(${짧은날(만료일)})`,
    });
  }

  return 결과.sort((a, b) => a.남은일 - b.남은일);
}

/** 글자(코드 포인트) 단위로 상한 안에 자른다. 넘치면 끝을 …로 바꾼다. */
function 상한자르기(글, 상한) {
  const 글자 = [...String(글 || '')];
  if (글자.length <= 상한) return 글자.join('');
  if (상한 <= 0) return '';
  return `${글자.slice(0, 상한 - 1).join('')}…`;
}

/**
 * 아침 점검 한 줄 설명(언제나 상한 글자 수 이하). 1건이면 긴 글 그대로, 2건 이상이면 짧은글(별칭 무엇 표시(MM-DD))을 잇고,
 * 그래도 넘치면 무엇을 빼고 「별칭 표시(MM-DD)」로 잇는다. 최대 건수를 넘으면 「외 N건」을 붙이고,
 * 그래도 넘치면(단건 원문 · 긴 별칭 포함) 마지막에 상한으로 자른다. 문자열 항목도 받는다.
 */
function 만료요약(항목들, { 상한 = 240, 최대 = 5 } = {}) {
  const 전체 = (Array.isArray(항목들) ? 항목들 : []).filter(Boolean);
  const 목록 = 전체.slice(0, 최대);
  const 남은 = 전체.length - 목록.length;
  const 꼬리 = 남은 > 0 ? ` 외 ${남은}건` : '';
  const 긴 = (x) => (typeof x === 'string' ? x : x.글 || '');
  if (목록.length <= 1) return 상한자르기(`${목록.map(긴).filter(Boolean).join('')}${꼬리}`, 상한);
  const 잇기 = (f) => 목록.map(f).filter(Boolean).join(' · ');
  const 짧게 = `${잇기((x) => (typeof x === 'string' ? x : x.짧은글 || x.글 || ''))}${꼬리}`;
  if ([...짧게].length <= 상한) return 짧게;
  const 더짧게 = `${잇기((x) => (typeof x === 'string' ? x : 날짜꼴(x.만료일) ? `${x.별칭} ${x.표시}(${짧은날(x.만료일)})` : x.짧은글 || x.글 || ''))}${꼬리}`;
  if ([...더짧게].length <= 상한) return 더짧게;
  // 꼬리(외 N건)는 남기고 앞부분을 자른다.
  return `${상한자르기(더짧게.slice(0, 더짧게.length - 꼬리.length), 상한 - [...꼬리].length)}${꼬리}`;
}

// ── Claude 앱 계정 주간 한도 ─────────────────────────────────────────

function 때값(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v) {
    const n = Date.parse(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** 창 하나(live.weekly 같은 { usedPercent, resetsAt })의 실효 사용률 — 초기화가 지났으면 0, 모르면 null. */
function 창사용률(창, now) {
  if (!창 || typeof 창 !== 'object') return null;
  const 초기화 = 때값(창.resetsAt);
  if (초기화 !== null && 초기화 <= now) return 0;
  return typeof 창.usedPercent === 'number' && Number.isFinite(창.usedPercent) ? 창.usedPercent : null;
}

/**
 * 줄의 실효 주간 사용률 — 주간 전체(live.weekly)와 모델별 주간 창(weeklyFable · weeklySonnet처럼 weekly로 시작하는 다른 칸) 중 최댓값.
 * 아무 창도 모르면 null.
 */
function 줄사용률(row, now) {
  const live = row?.live;
  if (!live || typeof live !== 'object') return null;
  const 값들 = [];
  for (const [열쇠, 창] of Object.entries(live)) {
    if (!/^weekly/i.test(열쇠)) continue;
    const u = 창사용률(창, now);
    if (u !== null) 값들.push(u);
  }
  return 값들.length ? Math.max(...값들) : null;
}

function 앞별칭(email) {
  const s = typeof email === 'string' ? email.trim() : '';
  const i = s.indexOf('@');
  return i > 0 ? s.slice(0, i) : '';
}

function 줄별칭(row) {
  return 앞별칭(row?.email) || (typeof row?.folder === 'string' ? row.folder : '') || '이름 없음';
}

function 기본클로드설정파일() {
  if (process.env.NODE_TEST_CONTEXT) return null; // node --test 안에서는 실제 로그인 정보를 읽지 않는다
  return path.join(os.homedir(), '.claude.json');
}

/** node --test 안에서는 실제 환경 변수를 읽지 않는다. */
function 기본환경() {
  return process.env.NODE_TEST_CONTEXT ? {} : process.env;
}

/**
 * Claude Desktop config.json 후보(lastKnownAccountUuid를 적는 파일). Windows 기본 자리 셋을 본다.
 * node --test 안에서는 실제 호스트 파일을 읽지 않는다(null).
 */
function 기본앱설정파일들(환경 = process.env) {
  if (process.env.NODE_TEST_CONTEXT) return null;
  const 후보 = [];
  const 폴더들 = (부모, 고름) => { try { return fs.readdirSync(부모, { withFileTypes: true }).filter((d) => d.isDirectory() && 고름(d.name)).map((d) => path.join(부모, d.name)); } catch { return []; } };
  const 로컬 = 환경.LOCALAPPDATA;
  if (로컬) {
    for (const d of 폴더들(path.join(로컬, 'Claude-Data'), () => true)) 후보.push(path.join(d, 'config.json'));
    for (const d of 폴더들(path.join(로컬, 'Packages'), (n) => /^Claude_/i.test(n))) 후보.push(path.join(d, 'LocalCache', 'Roaming', 'Claude', 'config.json'));
  }
  if (환경.APPDATA) 후보.push(path.join(환경.APPDATA, 'Claude', 'config.json'));
  return 후보;
}

/** 앱 설정 파일(들) 가운데 가장 최근에 고친 파일의 lastKnownAccountUuid. 없으면 ''. */
function 앱활성계정Uuid(앱설정파일) {
  const 목록 = (Array.isArray(앱설정파일) ? 앱설정파일 : [앱설정파일]).filter((x) => typeof x === 'string' && x);
  const 있는 = [];
  for (const 파일 of 목록) {
    try { 있는.push({ 파일, 때: fs.statSync(파일).mtimeMs }); } catch { /* 없음 */ }
  }
  있는.sort((a, b) => b.때 - a.때);
  for (const { 파일 } of 있는) {
    const v = JSON읽기(파일)?.lastKnownAccountUuid;
    if (typeof v === 'string' && v.trim()) return v.trim().toLowerCase();
  }
  return '';
}

/** 보드 줄의 계정 폴더(<구독폴더>/accounts/<folder>/.claude.json)에 적힌 oauthAccount.accountUuid. */
function 줄계정Uuid(구독폴더, row) {
  const 이름 = typeof row?.folder === 'string' ? row.folder : '';
  if (!이름 || 이름 !== path.basename(이름) || 이름 === '.' || 이름 === '..') return '';
  const v = JSON읽기(path.join(구독폴더, 'accounts', 이름, '.claude.json'))?.oauthAccount?.accountUuid;
  return typeof v === 'string' ? v.trim().toLowerCase() : '';
}

function 기본구독폴더() {
  try {
    return require('./클로드구독계정.js').기본구독폴더(process.env);
  } catch {
    return null;
  }
}

function 보드줄들(구독폴더) {
  const b = JSON읽기(path.join(구독폴더, 'board.json'));
  const rows = Array.isArray(b) ? b : Array.isArray(b?.rows) ? b.rows : [];
  return rows.filter((r) => r && typeof r === 'object' && r.service === 'claude' && r.source === 'auto');
}

/**
 * 지금 Claude 앱 계정이 주간 한도 기준퍼센트 이상인가 — { 문제: null } 또는
 * { 문제: { 제목, 세부 }, 현재: { 별칭, 사용률 }, 추천: [{ 별칭, 사용률 }] }.
 * 로그인 계정이나 보드를 모르면 조용히 { 문제: null }.
 */
function 앱계정한도점검({ 지금 = new Date(), 기준퍼센트 = 85, 환경, 앱설정파일, 클로드설정파일, 구독폴더 } = {}) {
  const 없음 = { 문제: null };
  try {
    const now = new Date(지금).getTime();
    const 폴더 = 구독폴더 === undefined ? 기본구독폴더() : 구독폴더;
    if (!폴더) return 없음;
    const 줄들 = 보드줄들(폴더);
    if (!줄들.length) return 없음;

    // 전체 메일이 같은 줄을 먼저 찾고, 없으면 @ 앞 별칭이 같은 줄을 찾는다(비교에만 쓰고 출력하지 않는다).
    const 메일로찾기 = (메일) => {
      const m = typeof 메일 === 'string' ? 메일.trim().toLowerCase() : '';
      const a = 앞별칭(m).toLowerCase();
      if (!a) return null;
      return 줄들.find((r) => typeof r.email === 'string' && r.email.trim().toLowerCase() === m)
        || 줄들.find((r) => 앞별칭(r.email).toLowerCase() === a) || null;
    };

    // 지금 앱 계정은 ① CLAUDE_CODE_USER_EMAIL(Code 탭 활성 계정, docs/AI_계정과_크레딧.md 정본)
    // ② Claude Desktop config.json의 lastKnownAccountUuid ↔ 계정 폴더 .claude.json의 accountUuid
    // ③ ~/.claude.json의 oauthAccount.emailAddress(앱 전환 뒤에도 옛 계정을 가리킬 수 있어 마지막) 차례로 찾는다.
    const 쓸환경 = 환경 === undefined ? 기본환경() : (환경 || {});
    let 현재줄 = 메일로찾기(쓸환경.CLAUDE_CODE_USER_EMAIL);
    if (!현재줄) {
      const 앱파일 = 앱설정파일 === undefined ? 기본앱설정파일들(process.env) : 앱설정파일;
      const uuid = 앱파일 ? 앱활성계정Uuid(앱파일) : '';
      if (uuid) 현재줄 = 줄들.find((r) => 줄계정Uuid(폴더, r) === uuid) || null;
    }
    if (!현재줄) {
      const 설정파일 = 클로드설정파일 === undefined ? 기본클로드설정파일() : 클로드설정파일;
      const 설정 = 설정파일 ? JSON읽기(설정파일) : null;
      현재줄 = 메일로찾기(설정?.oauthAccount?.emailAddress);
    }
    if (!현재줄) return 없음;
    const 현재메일 = typeof 현재줄.email === 'string' ? 현재줄.email.trim().toLowerCase() : '';
    const 메일같음 = (r) => Boolean(현재메일) && typeof r.email === 'string' && r.email.trim().toLowerCase() === 현재메일;
    const 현재사용률 = 줄사용률(현재줄, now);
    if (현재사용률 === null || 현재사용률 < 기준퍼센트) return 없음;

    const 추천 = 줄들
      .filter((r) => r !== 현재줄 && !메일같음(r))
      .filter((r) => r.state !== 'needs-login')
      .filter((r) => { const 끝 = 때값(r.loginUntil); return 끝 === null || 끝 > now; })
      .map((r) => ({ 별칭: 줄별칭(r), 사용률: 줄사용률(r, now) }))
      .filter((x) => x.사용률 !== null && x.사용률 < 기준퍼센트)
      .sort((a, b) => a.사용률 - b.사용률)
      .slice(0, 2);

    const 퍼센트 = (u) => `${Math.round(u)}%`;
    const 현재 = { 별칭: 줄별칭(현재줄), 사용률: 현재사용률 };
    const 세부 = `현재 ${현재.별칭}(${퍼센트(현재사용률)}) · ${추천.length
      ? `전환 추천: ${추천.map((x) => `${x.별칭}(${퍼센트(x.사용률)})`).join(', ')}`
      : `전환할 계정 없음(다른 계정이 모두 ${기준퍼센트}% 이상이거나 다시 로그인이 필요)`}`;
    return {
      문제: { 제목: `Claude 앱 계정 주간 한도 ${퍼센트(현재사용률)} — 계정 전환 필요`, 세부 },
      현재,
      추천,
    };
  } catch {
    return 없음;
  }
}

module.exports = { 만료임박점검, 만료요약, 앱계정한도점검, 남은표시, 기본감시파일, 기본클로드키목록파일 };
