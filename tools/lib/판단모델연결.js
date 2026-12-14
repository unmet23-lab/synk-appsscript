'use strict';
/**
 * 판단모델 공용 브리지(트랙 3A, 2026-12-12). 수집 판정 · 공모 자격 · 메일 훑기 · 팁 트리아지가 1단계 판단모델(판단모델.js)을
 * 같은 규칙으로 부르게 하는 얇은 층이다. 판단모델.js의 보안 · 예산 · 호스트 화이트리스트 · dataClass 계약은 그대로 쓰고 약하게 하지 않는다.
 *
 * 지키는 것
 *   - 보안은 닫힌 쪽(Fail-Closed): user_or_sensitive는 무료 티어(gemini-decision · 무료 프로모션 snap)로 절대 보내지 않는다.
 *     public_non_pii로 들어와도 글 안에 이메일 · 전화 · 건강 · 비밀키 꼴이 보이면 user_or_sensitive로 올려 다시 고른다.
 *   - 가용성은 열린 쪽(Fail-Open): 스위치 꺼짐 · 키 없음 · 오류 · 예산 초과면 던지지 않고 { ok: false, fallback: true, reason }을
 *     돌려 부르는 쪽이 기존 System 2 경로로 그대로 가게 한다.
 *   - 키 원문은 로그 · 오류 · 돌려주는 reason 어디에도 싣지 않는다.
 *
 * 두 서버 설치기가 의존성을 추적할 수 있도록 정적 경로로 늦게 읽는다. 모듈이 없는 이전 판은 기존 판정으로 넘긴다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PUBLIC = 'public_non_pii';
const SENSITIVE = 'user_or_sensitive';
const 기본무료만료일 = '2027-12-31';
const 키꼴 = /(?:AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_.-]{20,})/;

let 모델캐시 = null;
let 모델오류 = false;
/** 판단모델.js를 늦게 읽는다(위 머리 설명). 못 읽으면 null. */
function 판단모델() {
  if (모델캐시) return 모델캐시;
  if (모델오류) return null;
  try {
    모델캐시 = require('./판단모델.js');
    return 모델캐시;
  } catch {
    모델오류 = true;
    return null;
  }
}

function 스위치켜짐(env = process.env) {
  if (env?.SYNK_AGENT_LOOP_V1 === 'off' || env?.SYNK_DECISION_MODEL === 'off') return false;
  const m = 판단모델();
  // 판단모델.js가 없는 자리(서버 묶음 등)도 스위치 자체는 process.env로 같은 규칙을 본다.
  return m ? m.decisionModelEnabled() : process.env.SYNK_AGENT_LOOP_V1 !== 'off' && process.env.SYNK_DECISION_MODEL !== 'off';
}

/** 민감 · 개인정보 꼴인가. 판단모델.js를 못 읽으면 닫힌 쪽(참)으로 본다. */
function 민감한가(글) {
  const m = 판단모델();
  if (!m) return true;
  try { return m.containsSensitiveOrPii(글); } catch { return true; }
}

/**
 * 무료 Gemini 판단 키(r3 GB5). 무료 전용 자리를 먼저 본다.
 *   1) env.SYNK_GEMINI_FREE_API_KEY
 *   2) ~/SYNK_보안/제미나이_무료.txt(또는 env.GEMINI_KEY_PATH_FREE)의 AIza · AQ. 꼴 토큰 하나
 *   3) 일반 env.GEMINI_API_KEY는 결제가 연결된 키일 수 있으므로 env.SYNK_GEMINI_FREE_VERIFIED === '1'로 무료임을 밝힌 때만
 * 없거나 못 읽으면 null. 키 원문은 어디에도 찍지 않는다.
 */
function loadGeminiFreeKey(env = process.env) {
  env = env || {};
  const 토큰 = (v) => {
    const t = typeof v === 'string' ? v.trim() : '';
    return t && /^[\x21-\x7e]+$/.test(t) ? t : '';
  };
  const 전용 = 토큰(env.SYNK_GEMINI_FREE_API_KEY);
  if (전용) return 전용;
  const 파일 = env.GEMINI_KEY_PATH_FREE || path.join(os.homedir(), 'SYNK_보안', '제미나이_무료.txt');
  try {
    const m = 키꼴.exec(fs.readFileSync(파일, 'utf8'));
    if (m) return m[0];
  } catch { /* 파일 없음: 아래로 */ }
  const 일반 = 토큰(env.GEMINI_API_KEY);
  if (일반 && env.SYNK_GEMINI_FREE_VERIFIED === '1') return 일반;
  return null;
}

const 글값 = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');

const 기본스냅만료일 = '2026-12-13';
/** 지금의 KST 날짜(YYYY-MM-DD). */
function KST날짜(nowMs = Date.now()) {
  return new Date(nowMs + 32_400_000).toISOString().slice(0, 10);
}
/**
 * 무료 프로모션이 아직 살아 있는가(r3 B4). 판단모델.js의 assertPromotionActive와 같은 뜻으로, 만료일 당일 0시(KST)부터 끝난 것으로 본다.
 * 날짜 꼴이 아니면 닫힌 쪽(끝남)으로 본다.
 */
function 프로모션살아있나(만료일, nowMs = Date.now()) {
  return 판단모델()?.promotionActive?.(만료일, nowMs) === true;
}

function snap경로(env, { 유료만 = false, allowPaid = true, nowMs = Date.now() } = {}) {
  const 유료키 = allowPaid === false ? '' : 글값(env.SYNK_SNAP_PAID_API_KEY);
  const 무료키 = 유료만 ? '' : 글값(env.SUBQ_API_KEY);
  // 공개 자료는 무료 키를 먼저 쓴다. 유료 전환에는 별도 허용이 필요하다.
  if (무료키) {
    const 만료일 = 글값(env.SYNK_SNAP_PROMOTION_EXPIRES_KST) || 기본스냅만료일;
    if (프로모션살아있나(만료일, nowMs)) {
      return { available: true, provider: 'snap', apiKey: 무료키, providerMeta: { 무료프로모션: true, 만료일 } };
    }
  }
  if (유료키) {
    return { available: true, provider: 'snap', apiKey: 유료키,
      providerMeta: { paid: true, 비학습약관확인: env.SYNK_SNAP_NO_TRAINING_VERIFIED === '1' } };
  }
  return null;
}

function gemini경로(env, nowMs) {
  if (env.SYNK_ENABLE_GEMINI_DECISION !== '1') return null;
  const 만료일 = 글값(env.SYNK_GEMINI_FREE_EXPIRES_KST) || 기본무료만료일;
  if (!프로모션살아있나(만료일, nowMs)) return null;
  const apiKey = loadGeminiFreeKey(env);
  if (!apiKey) return null;
  return { available: true, provider: 'gemini-decision', apiKey,
    providerMeta: { 무료프로모션: true, 만료일 } };
}

/**
 * 이번 판단을 보낼 공급자를 고른다 → { available, provider?, apiKey?, providerMeta?, reason? }.
 * user_or_sensitive는 유료 · 비학습 약관을 확인한 snap만 고르고, 부르는 쪽이 그 계정 · 녹음의 공급자 국외처리 동의를
 * 확인해 consentVerified: true를 넘긴 때만 연다(아니면 sensitive_requires_explicit_consent로 닫는다).
 * 그 밖의 dataClass 값은 user_or_sensitive로 본다.
 * 유료 키는 allowPaid === true 또는 SYNK_SNAP_PAID_VERIFIED=1로 유료 사용을 명시해야 고른다.
 * allowPaid === false(구독 · 무료 전용 회차)이면 환경 설정과 무관하게 유료 키를 고르지 않는다.
 */
function resolveDecisionRoute({ dataClass = PUBLIC, consentVerified = false, provider, env = process.env, allowPaid, nowMs = Date.now() } = {}) {
  env = env || {};
  if (!스위치켜짐(env)) return { available: false, reason: 'switch_off' };
  const 유료승인 = allowPaid === true || (allowPaid === undefined && env.SYNK_SNAP_PAID_VERIFIED === '1');
  const 요청 = provider ?? (글값(env.SYNK_DECISION_PROVIDER) || undefined);
  if (dataClass !== PUBLIC) {
    // 무료 티어는 어떤 경우에도 고르지 않는다. 명시 요청이 snap이 아니면(예: gemini-decision) 그대로 막는다.
    if (요청 !== undefined && 요청 !== 'snap') return { available: false, reason: 'sensitive_requires_paid_no_training' };
    if (allowPaid === false) return { available: false, reason: 'paid_not_allowed' };
    const 유료키 = 글값(env.SYNK_SNAP_PAID_API_KEY);
    if (유료키 && env.SYNK_SNAP_NO_TRAINING_VERIFIED === '1') {
      if (consentVerified !== true) return { available: false, reason: 'sensitive_requires_explicit_consent' };
      if (!유료승인) return { available: false, reason: 'paid_not_allowed' };
      return { available: true, provider: 'snap', apiKey: 유료키, providerMeta: { paid: true, 비학습약관확인: true } };
    }
    return { available: false, reason: 'sensitive_requires_paid_no_training' };
  }
  const 길옵션 = { allowPaid: 유료승인, nowMs };
  if (요청 === 'snap') return snap경로(env, 길옵션) || { available: false, reason: 'no_provider_configured' };
  if (요청 === 'gemini-decision') return gemini경로(env, nowMs) || { available: false, reason: 'no_provider_configured' };
  if (요청 !== undefined) return { available: false, reason: 'no_provider_configured' };
  return snap경로(env, { nowMs, allowPaid: false }) || gemini경로(env, nowMs) ||
    snap경로(env, { ...길옵션, 유료만: true }) || { available: false, reason: 'no_provider_configured' };
}

/**
 * 공개 자료의 「YYYY-MM-DD」 날짜를 「YYYY년 M월 D일」로 풀어 쓴다(문자열 · 배열 · 객체를 깊이 따라간다).
 * 판단모델.js의 개인정보 감지는 숫자-숫자-숫자 꼴을 계좌번호로 보아 공고 마감일만 있어도 민감으로 올린다. 감지 규칙은 그대로 두고,
 * 공개 자료를 보내는 쪽이 실제 달력 날짜(19xx · 20xx년, 1~12월, 1~31일이면서 그 달에 있는 날)만 풀어 써서 보낸다.
 * 2026-02-31처럼 달력에 없는 날은 원문 그대로 두어 감지기가 보게 한다. 그 밖의 숫자 꼴은 건드리지 않는다.
 * 날짜 앞뒤 16자 안에 생년월일 · 출생 · 탄생 · 주민 · birth · dob가 있으면 개인 생년월일로 보고 원문 그대로 둔다(r3 GB3).
 */
const 생일문맥 = /생년월일|출생|탄생|주민|birth|dob/i;
function 날짜풀어쓰기(값) {
  if (typeof 값 === 'string') {
    return 값.replace(/(?<![\d-])((?:19|20)\d{2})-(0?[1-9]|1[0-2])-(0?[1-9]|[12]\d|3[01])(?![\d-])/g, (원문, ys, ms, ds, 자리, 전체) => {
      // r3 GB3: 앞뒤 16자 안에 생년월일 문맥이 있으면 개인 생년월일이므로 풀지 않고 감지기에 걸리게 둔다.
      const 둘레 = 전체.slice(Math.max(0, 자리 - 16), 자리) + ' ' + 전체.slice(자리 + 원문.length, 자리 + 원문.length + 16);
      if (생일문맥.test(둘레)) return 원문;
      const y = Number(ys); const m = Number(ms); const d = Number(ds);
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return 원문;
      return `${y}년 ${m}월 ${d}일`;
    });
  }
  if (Array.isArray(값)) return 값.map(날짜풀어쓰기);
  if (값 && typeof 값 === 'object') return Object.fromEntries(Object.entries(값).map(([k, v]) => [k, 날짜풀어쓰기(v)]));
  return 값;
}

// 개인정보 이중 검사에서 빼는 칸: 부르는 방식 · 경로 설정일 뿐 판단모델로 가는 글이 아니다.
const 검사밖칸 = new Set(['decisionFn', 'env', 'provider', 'apiKey', 'providerMeta', 'dataClass', 'consentVerified', 'allowPaid', 'nowMs']);
/** 판단모델로 실려 갈 수 있는 모든 글 입력(state · question · questions · choices · criteria · rubric · instructions 등)의 칸. */
function 검사칸(input) {
  const 칸 = {};
  for (const [k, v] of Object.entries(input)) if (!검사밖칸.has(k) && typeof v !== 'function') 칸[k] = v;
  return 칸;
}
/** 한 글로 이은 것(JSON). */
function 검사글(input) {
  return JSON.stringify(검사칸(input));
}
/**
 * 칸 안의 모든 원문 문자열(키 이름 포함)을 깊이 따라가며 모은다(r3 GB2). JSON.stringify는 줄바꿈을 \\n으로 바꿔
 * 「medical\nrecord」 같은 원문 꼴을 감지기가 못 보게 하므로, 문자열 하나하나도 따로 검사한다. 순환 참조는 한 번만 본다.
 */
function 원문글들(값, 모음 = [], 본 = new Set()) {
  if (typeof 값 === 'string') { 모음.push(값); return 모음; }
  if (!값 || typeof 값 !== 'object' || 본.has(값)) return 모음;
  본.add(값);
  if (Array.isArray(값)) { for (const v of 값) 원문글들(v, 모음, 본); return 모음; }
  for (const [k, v] of Object.entries(값)) { 모음.push(k); 원문글들(v, 모음, 본); }
  return 모음;
}
/** 공개라고 들어온 입력에 개인정보 · 민감 꼴이 하나라도 보이는가. 검사가 깨지면 닫힌 쪽(참). */
function 입력민감한가(input) {
  try {
    const 칸 = 검사칸(input);
    if (민감한가(JSON.stringify(칸))) return true;
    return 원문글들(칸).some((글) => 글.trim() && 민감한가(글));
  } catch { return true; }
}

const 안전코드 = (v) => (typeof v === 'string' && /^[A-Za-z0-9_:-]{1,80}$/.test(v) ? v : null);
const 물러남 = (reason, 더 = {}) => ({ ok: false, fallback: true, reason, ...더 });

async function 시도(함수이름, input = {}) {
  try {
    if (!input || typeof input !== 'object') return 물러남('invalid_input');
    const { decisionFn, env = process.env, allowPaid: _allowPaid, nowMs: _nowMs, ...나머지 } = input;
    // 주입한 판단기도 같은 민감도 검사와 만료 판정이 있어야 한다. 이전 판은 상위 판정으로 돌린다.
    if (typeof 판단모델()?.promotionActive !== 'function') return 물러남('decision_module_unavailable');
    let dataClass = input.dataClass === PUBLIC ? PUBLIC : SENSITIVE;
    // 이중 차단: 공개라고 들어와도 글에 개인정보 · 민감 꼴이 보이면 민감으로 올려 다시 고른다.
    if (dataClass === PUBLIC && 입력민감한가(input)) dataClass = SENSITIVE;
    const 경로 = resolveDecisionRoute({ dataClass, consentVerified: input.consentVerified === true, provider: input.provider, env,
      allowPaid: input.allowPaid, ...(Number.isFinite(input.nowMs) ? { nowMs: input.nowMs } : {}) });
    if (!경로.available) return 물러남(경로.reason, { dataClass });
    let 부르기 = typeof decisionFn === 'function' ? decisionFn : null;
    if (!부르기) {
      const m = 판단모델();
      if (!m) return 물러남('decision_module_unavailable', { dataClass });
      부르기 = m[함수이름];
    }
    const 답 = await 부르기({ ...나머지, dataClass, provider: 경로.provider, apiKey: 경로.apiKey,
      providerMeta: { ...경로.providerMeta } });
    if (!답 || 답.ok !== true) return 물러남(안전코드(답?.code) || 'decision_not_ok', { dataClass, provider: 경로.provider });
    return { ...답, ok: true, fallback: false, dataClass, provider: 경로.provider };
  } catch (e) {
    return 물러남(안전코드(e?.code) || 'decision_error');
  }
}

module.exports = {
  PUBLIC, SENSITIVE,
  loadGeminiFreeKey,
  resolveDecisionRoute,
  KST날짜,
  프로모션살아있나,
  검사글,
  입력민감한가,
  날짜풀어쓰기,
  tryDecideChoice: (input = {}) => 시도('decideChoice', input),
  tryDecideYesNoBatch: (input = {}) => 시도('decideYesNoBatch', input),
  tryDecideScore: (input = {}) => 시도('decideScore', input),
};
