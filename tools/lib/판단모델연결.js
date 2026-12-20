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

function gemini경로(env, nowMs, role) {
  if (!require('./판단운영.js').무료사용(env, role)) return null;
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
function resolveDecisionRoute({ dataClass = PUBLIC, consentVerified = false, provider, role, env = process.env, allowPaid, nowMs = Date.now() } = {}) {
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
  // Jev는 공개 자료만, 별도 승인된 키만 사용한다. 무료 전용·명시 공급자는 그대로 존중한다.
  const jev = () => allowPaid === true && env.SYNK_JEV_PAID_VERIFIED === '1' && 글값(env.TYPESAFE_API_KEY)
    ? { available: true, provider: 'jev', apiKey: 글값(env.TYPESAFE_API_KEY), providerMeta: { paid:true } } : null;
  if (요청 === 'jev') return jev() || {available:false,reason:'no_provider_configured'};
  const 길옵션 = { allowPaid: 유료승인, nowMs };
  if (요청 === 'snap') return snap경로(env, 길옵션) || { available: false, reason: 'no_provider_configured' };
  if (요청 === 'gemini-decision') return gemini경로(env, nowMs, role) || { available: false, reason: 'no_provider_configured' };
  if (요청 !== undefined) return { available: false, reason: 'no_provider_configured' };
  return snap경로(env, { nowMs, allowPaid: false }) || gemini경로(env, nowMs, role) || jev() ||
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
const 검사밖칸 = new Set(['decisionFn', 'env', 'provider', 'apiKey', 'providerMeta', 'dataClass', 'consentVerified', 'allowPaid', 'nowMs',
  'sovereignManifest', 'sovereignPack', 'sovereignState', 'sovereignQuestions', 'sovereignChoices', 'sovereignChoiceMap']);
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

// 증류와 실행에서 같은 칸, 구간, 선택지 순서를 쓴다. 이 모듈은 서버의 기존 판단 묶음에도 들어간다.
const sovereignEngines = Object.freeze({
  taste: 'SYNK-Taste-1', fluency: 'SYNK-Fluency-1', motif: 'SYNK-Motif-Policy-1', guard: 'SYNK-Guard-1',
});
const sovereignFamilies = Object.freeze({ taste: 'SYNK_TASTE', fluency: 'SYNK_FLUENCY', motif: 'SYNK_MOTIF_POLICY', guard: 'SYNK_GUARD' });
const 고유토큰 = v => typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(v) &&
  !/\d{7}|^[a-f\d]{16,}$|^(?:sk-|sb_secret_|sbp_|AIza|eyJ)/i.test(v) && !민감한가(v);
const 범주 = {
  lang: new Set('ko mn ru kk uk ja zh th ar my vi en es fr de id pt other unknown'.split(' ')),
  brand: new Set(['lab', 'synkbrief', 'yuhobuilds', 'pulse', 'shift', 'path', 'other', 'unknown']),
  role: new Set(['reach', 'nurture', 'authority', 'conversion', 'none', 'other']),
  platform: new Set('instagram youtube threads facebook tiktok x twitter naver blog linkedin rutube telegram vk xiaohongshu unknown other'.split(' ')),
  format: new Set('youtube-shorts youtube-video instagram-reels instagram-post facebook-reels tiktok-video rutube-video telegram-post threads-post vk-clip naver-blog-post xiaohongshu-note unknown other'.split(' ')),
  category: new Set(('refund_billing business_inquiry legal_copyright dispute_anger abuse_hate personal_sensitive ' +
    'politics_religion self_harm minor_safety content_error content_request needs_video_visual uncertain general ' +
    'design ai_tip tool frozen contest content info benchmark anyone student_only worker_only org_only paid_tool ' +
    'spam_ad ad_promo scam_crypto gambling_adult bot_spam spam safe risk review policy quality safety test none other').split(' ')),
  bucket: new Set('low medium mid high small large short long new active inactive cold warm hot unknown other'.split(' ')),
  horizon: new Set(('immediate motif_zero_edit d1_retention d3_drama_transfer d7_unassisted_transfer d14_feature_outcome ' +
    'level_audition offline_speech_success funnel_conversion ad_watch_72h automation_zero_fault 24h 72h 7d d1 d3 d7 d14').split(' ')),
  eye: new Set(['opus', 'gpt', 'gemini', 'claude', 'carbon']),
};
const 여부칸 = ['urgent', 'isChildReply', 'enforce', 'structured', 'truncated', 'passed', 'hasUnsubscribe', 'autoSubmitted', 'isBulk'];
const 수량칸 = ['defectCount', 'findingCount', 'forbiddenCount', 'totalLines', 'l0FailedCount', 'failedGateCount',
  'totalInputs', 'newSignals', 'newBottlenecks', 'newOpportunities', 'totalDecisions', 'droppedCount',
  'videoCount', 'itemCount', 'pairCount', 'repeatedWeaknessCount'];
const 밀리칸 = ['existenceMilli', 'verificationMilli', 'clarityMilli'];
const sovereignFeatureKeys = Object.freeze([...Object.keys(범주), ...여부칸, ...수량칸, ...밀리칸]);
const 고름메뉴 = [['dialogue', 'narration', 'silent'], ['illustration', 'photo'], ['caption', 'headline']];
const 고유선택지 = new Set(('pass minor_defect needs_fix ship_as_is fix_then_ship reject all_pass needs_review mixed_verdict ' +
  'all_confident mixed_route all_system2 safe_pass spam_deleted spam_suspect escalated auto_reply deterministic_name_or_date ' +
  'hold_review ignore advisory hard_block clean weakened admit_active frozen_or_rejected policy_alert mixed_batch ' +
  'admit_autonomous require_owner_approval idle_no_proposal pass_all_gates hold_failed_gate ' +
  'yes no allow deny block review hold escalate approve fail safe unsafe resolved unresolved accept skip reply ' +
  'filtered draft record archive eligible ineligible low medium high bad good poor fair excellent').split(' '));
const 수량구간 = n => n === 0 ? 0 : n === 1 ? 1 : n < 5 ? 2 : n < 10 ? 5 : n < 25 ? 10 : n < 100 ? 25 : 100;
const FINAL_CHECK_FEATURE_SCHEMA_VERSION = 2;
const 최종확인존재칸 = new Set(['defectCount', 'findingCount', 'videoCount']);
function 특징키(task, state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
  // 고르심은 원래 닫힌 메뉴만 대조한다. 편의 ID, 후보 원문, 진단 결과는 특징이 아니다.
  if (task.startsWith('taste.goreusim.')) return '{}';
  const features = {};
  for (const k of sovereignFeatureKeys) {
    // 과거 현지어 검사 원장에서도 판정값은 학습과 조회의 특징으로 쓰지 않는다.
    if (k === 'passed' && task === 'fluency.locale_prefilter.verdict') continue;
    if (!Object.hasOwn(state, k) || state[k] === undefined || state[k] === null) continue;
    const v = state[k];
    if (여부칸.includes(k)) {
      if (typeof v !== 'boolean') return null;
      features[k] = v;
    } else if (밀리칸.includes(k)) {
      if (!Number.isSafeInteger(v) || v < 0 || v > 1000) return null;
      features[k] = Math.floor(v / 100) * 100;
    } else if (수량칸.includes(k) || (k === 'bucket' && typeof v === 'number')) {
      if (!Number.isSafeInteger(v) || v < 0 || v > (k === 'bucket' ? 99 : 999999)) return null;
      if (task === 'taste.final_check.verdict' && 최종확인존재칸.has(k)) features[k] = Number(v > 0);
      else features[k] = k === 'bucket' ? v : 수량구간(v);
    } else {
      if (!고유토큰(v) || !범주[k].has(v.toLowerCase())) return null;
      features[k] = v.toLowerCase();
    }
  }
  // 72시간 진단은 형식과 게시 대상만 안다. 같은 형식에 옛 분류가 따로 붙어도 같은 키를 쓴다.
  if (task === 'marketing.post_perf.ad_watch_72h' && features.platform && features.format) delete features.category;
  return Object.keys(features).length ? JSON.stringify(features) : null;
}

function sovereignPrefixOf(task) {
  const prefix = task.split('.')[0];
  return prefix === 'marketing' && task.startsWith('marketing.post_perf.') ? 'taste' : prefix;
}

function sovereignInput(task, state, questionType, choices) {
  if (!고유토큰(task)) return null;
  const prefix = sovereignPrefixOf(task);
  if (!Object.hasOwn(sovereignEngines, prefix)) return null;
  const featureKey = 특징키(task, state);
  if (!featureKey || !Array.isArray(choices) || !['choice', 'yes_no', 'score'].includes(questionType)) return null;
  const menu = [...choices];
  if (questionType === 'yes_no') {
    // 판단모델의 noul 질문에는 별도 선택지가 없다. 원장에 명시된 같은 이진 메뉴도 한 형태로 맞춘다.
    if (menu.length && !(menu.length === 2 && menu.includes('yes') && menu.includes('no'))) return null;
    menu.length = 0;
  } else {
    if (menu.length < 2 || menu.length > 10 || new Set(menu).size !== menu.length || !menu.every(고유토큰)) return null;
    if (questionType === 'choice') menu.sort();
  }
  if (task.startsWith('taste.goreusim.')) {
    if (questionType !== 'choice' || !고름메뉴.some(m => m.length === menu.length && m.every((x, i) => x === menu[i]))) return null;
  } else if (!menu.every(v => 고유선택지.has(v))) return null;
  return { engine: sovereignEngines[prefix], task, featureKey, questionType, choices: menu };
}

const plainObject = v => v !== null && typeof v === 'object' &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

function sovereignAnswer(rules, task, state, q, choiceMap, scoreChoices) {
  const type = q?.type === 'noul' ? 'yes_no' : q?.type;
  let choices = [];
  let reverse;
  if (type === 'choice') {
    if (!plainObject(q.criteria)) return null;
    choices = Object.keys(q.criteria);
    if (choiceMap !== undefined) {
      if (!plainObject(choiceMap) || Object.keys(choiceMap).length !== choices.length ||
          !choices.every(k => Object.hasOwn(choiceMap, k))) return null;
      reverse = new Map(choices.map(k => [choiceMap[k], k]));
      if (reverse.size !== choices.length) return null;
      choices = [...reverse.keys()];
    }
  } else if (type === 'score') {
    choices = scoreChoices ?? q.criteria;
    if (!Array.isArray(q.criteria) || !Array.isArray(choices) || choices.length !== q.criteria.length) return null;
  }
  const key = sovereignInput(task, state, type, choices);
  if (!key) return null;
  const post72h = task === 'marketing.post_perf.ad_watch_72h';
  const stages = [new Set([key.featureKey])];
  if (post72h) {
    const features = JSON.parse(key.featureKey);
    if (!['72h', 'ad_watch_72h'].includes(features.horizon)) return null;
    // 원장과 조회의 시점 표기는 같은 단계에서 대조한다. 부분 조합을 추측하지 않는다.
    const keysFor = s => new Set(['72h', 'ad_watch_72h'].map(horizon => 특징키(task, { ...s, horizon })));
    stages[0] = keysFor(features);
    const { platform, format, brand, lang, role } = features;
    if (platform && format && (brand || lang || role)) stages.push(keysFor({ platform, format }));
  }
  let hit;
  for (const keys of stages) {
    for (const r of rules) {
      if (r?.outcome !== 'GRADUATED' || r.promotable !== true || r.task !== key.task || r.engine !== key.engine ||
          !keys.has(r.featureKey) || r.questionType !== type || !Array.isArray(r.choices) ||
          r.choices.length !== key.choices.length || !key.choices.every((c, i) => c === r.choices[i])) continue;
      if (hit) return null;
      hit = r;
    }
    if (hit) break;
  }
  if (!hit || ![undefined, 'deterministic', 'probabilistic'].includes(hit.ruleKind)) return null;
  const { label, confidence: c } = hit;
  const probabilistic = hit.ruleKind === 'probabilistic';
  if (probabilistic && key.engine === sovereignEngines.guard) return null;
  if (c !== undefined && (!Number.isFinite(c) || c < 0 || c > 1)) return null;
  if ((post72h || probabilistic) && (c === undefined || c < 0.70)) return null;
  const confidence = c ?? 1;
  if (type === 'choice' && key.choices.includes(label)) return { type, choice: reverse?.get(label) ?? label, confidence };
  if (type === 'yes_no' && typeof label === 'boolean') return { type: 'noul', noul: Number(label), confidence };
  if (type === 'score' && Number.isInteger(label) && label >= 0 && label < choices.length) return { type, score: label, confidence };
  return null;
}

function evaluateSovereignPack(pack, req = {}) {
  if (pack?.schema !== 'synk-sovereign-pack/v1' || pack.mode !== 'ACTIVE' || pack.promotable !== true ||
      !Array.isArray(pack.rules) || !plainObject(req.questions)) return null;
  const { state, questions, sovereignQuestions } = req;
  const entries = Object.entries(questions);
  if (!entries.length || entries.length > 256 || (sovereignQuestions != null && !plainObject(sovereignQuestions))) return null;
  if (entries.length > 1 && (!plainObject(sovereignQuestions) ||
      !entries.every(([id]) => Object.hasOwn(sovereignQuestions, id) && plainObject(sovereignQuestions[id])))) return null;
  const baseState = req.sovereignState && typeof req.sovereignState === 'object' && !Array.isArray(req.sovereignState)
    ? req.sovereignState : state;
  const task = baseState?.task;
  // 구형 팩에서 1은 정확히 한 건을 뜻한다. 존재 여부로 해석하면 안 된다.
  if (task === 'taste.final_check.verdict' && pack.featureSchemaVersion !== FINAL_CHECK_FEATURE_SCHEMA_VERSION) return null;
  const answers = [];
  for (const [id, q] of entries) {
    const local = sovereignQuestions && Object.hasOwn(sovereignQuestions, id) ? sovereignQuestions[id] : {};
    if (!plainObject(local)) return null;
    const { sovereignChoices, ...features } = local;
    const answer = sovereignAnswer(pack.rules, task, { ...baseState, ...features, task }, q,
      req.sovereignChoiceMap, sovereignChoices ?? req.sovereignChoices);
    if (!answer) return null;
    answers.push([id, answer]);
  }
  return { answers: Object.fromEntries(answers) };
}

// 한 프로세스가 읽은 마지막 두 파일만 보관한다. 같은 크기로 원자 교체해도 파일 ID가 바뀐다.
const 고유캐시 = new Map();
function 고유파일(kind, override, name) {
  const { resolveSovereignFile, sha256Hex } = require('./cortex-common.cjs');
  const file = resolveSovereignFile(override, os.homedir(), name);
  if (!file) return null;
  const { target, st } = file;
  const stamp = [st.mtimeMs, st.size, st.ctimeMs, st.dev, st.ino].join(':');
  const cached = 고유캐시.get(kind);
  if (cached?.target === target && cached.stamp === stamp) return cached;
  const bytes = fs.readFileSync(target);
  const entry = { target, stamp, value: JSON.parse(bytes), hash: sha256Hex(bytes) };
  고유캐시.set(kind, entry);
  return entry;
}

// 수집 서버 묶음에 원장 모듈을 넣지 않도록 assertSovereignModelEligible과 같은 시각 조건을 여기서 검사한다.
function 고유모델기한유효한가(model, manifest, nowMs) {
  const due = model?.effective_retrain_due_at;
  const dueMs = due === null ? Infinity : (typeof due === 'string' ? Date.parse(due) : NaN);
  const syncedMs = typeof manifest?.syncedAt === 'number' && Number.isFinite(manifest.syncedAt) ? manifest.syncedAt : NaN;
  if (!Number.isSafeInteger(nowMs) || Number.isNaN(dueMs) || dueMs <= nowMs || !Number.isSafeInteger(syncedMs) ||
      syncedMs > nowMs + 60_000 || nowMs - syncedMs > 86_400_000) return false;
  return true;
}

function 고유판정(함수이름, input, params, env) {
  const { sovereignState, sovereignQuestions, sovereignChoices, sovereignChoiceMap } = input;
  const task = (sovereignState && typeof sovereignState === 'object' ? sovereignState.task : undefined) ?? params.state?.task;
  if (typeof task !== 'string') return null;
  const prefix = sovereignPrefixOf(task);
  if (!Object.hasOwn(sovereignEngines, prefix)) return null;
  const role = sovereignEngines[prefix];
  const family = sovereignFamilies[prefix];
  if (params.role !== undefined && ![prefix, role, family].includes(params.role) &&
      !(params.role === '안전게이트' && prefix === 'motif')) return null;
  const testing = env.NODE_TEST_CONTEXT || process.env.NODE_TEST_CONTEXT;
  if (testing && (!input.sovereignManifest || !input.sovereignPack)) return null;
  const manifest = input.sovereignManifest ?? 고유파일('manifest', env.SYNK_SOVEREIGN_MANIFEST_PATH, '고유엔진_매니페스트.json')?.value;
  if (manifest?.schema !== 'synk-sovereign-manifest/v1' || !Array.isArray(manifest.models)) return null;
  const matches = manifest.models.filter(m => m?.role === role && m.engine_family === family && m.task_role === prefix);
  if (matches.length !== 1) return null;
  const [model] = matches;
  if (params.modelId !== undefined && params.modelId !== model.model_id) return null;
  // 주입 객체도 발행기가 쓰는 JSON 바이트로 대조한다. 파일은 다시 직렬화하지 않는다.
  const injected = input.sovereignPack;
  let artifact;
  if (injected == null) {
    artifact = 고유파일('pack', env.SYNK_SOVEREIGN_PACK_PATH, '고유엔진_정책팩.json');
  } else {
    const bytes = Buffer.isBuffer(injected) || typeof injected === 'string' ? injected : JSON.stringify(injected);
    artifact = { value: JSON.parse(bytes), hash: require('./cortex-common.cjs').sha256Hex(bytes) };
  }
  if (!artifact || artifact.hash !== model.artifact_sha256) return null;
  // 예약 시작 검문은 동기 API다. 파일 두 개를 이미 대조했으므로 이 한 경로만
  // 같은 유효 기간과 학습 조건을 확인하고 메모리에서 닫힌 규칙을 직접 읽는다.
  if (input.syncPreflight === true && 함수이름 === 'decideChoice' && task === 'guard.comprehension.preflight') {
    const { nowMs = Date.now() } = input;
    if (!고유모델기한유효한가(model, manifest, nowMs)) return null;
    if (model.missing_training_batch === true || typeof model.model_id !== 'string' ||
        !/^[A-Za-z0-9_.:-]{1,100}$/.test(model.model_id)) return null;
    const criteria = Object.fromEntries(input.choices.map(c => [c, c]));
    const result = evaluateSovereignPack(artifact.value, { sovereignState, questions: { decision: { type: 'choice', criteria } } });
    if (!result) return null;
    return { ok: true, provider: 'synk-sovereign', ...result, choice: result.answers.decision.choice };
  }
  return 판단모델()[함수이름]({ ...params, provider: 'synk-sovereign', role: params.role === '안전게이트' ? params.role : role,
    modelId: model.model_id, manifest, nowMs: input.nowMs,
    inProcessRunner: req => req.model.artifact_sha256 === artifact.hash && (sovereignState?.task ?? req.state?.task) === task
      ? evaluateSovereignPack(artifact.value, { ...req, sovereignState, sovereignQuestions, sovereignChoices, sovereignChoiceMap }) : null });
}

async function 시도(함수이름, input = {}) {
  try {
    if (!input || typeof input !== 'object') return 물러남('invalid_input');
    const { decisionFn, env = process.env, allowPaid: _allowPaid, nowMs: _nowMs,
      sovereignManifest: _manifest, sovereignPack: _pack, sovereignState: _state, sovereignQuestions: _questions,
      sovereignChoices: _choices, sovereignChoiceMap: _map, ...나머지 } = input;
    // 주입한 판단기도 같은 민감도 검사와 만료 판정이 있어야 한다. 이전 판은 상위 판정으로 돌린다.
    if (typeof 판단모델()?.promotionActive !== 'function') return 물러남('decision_module_unavailable');
    let dataClass = input.dataClass === PUBLIC ? PUBLIC : SENSITIVE;
    // 이중 차단: 공개라고 들어와도 글에 개인정보 · 민감 꼴이 보이면 민감으로 올려 다시 고른다.
    if (dataClass === PUBLIC && 입력민감한가(input)) dataClass = SENSITIVE;
    if (!스위치켜짐(env)) return 물러남('switch_off', { dataClass });
    const 고유전용 = input.provider === 'synk-sovereign';
    if (env?.SYNK_SOVEREIGN_ENGINE !== 'off' && (고유전용 || (input.provider == null && typeof decisionFn !== 'function'))) {
      try {
        const 답 = await 고유판정(함수이름, input, { ...나머지, dataClass }, env || {});
        if (답?.ok === true) return { ...답, ok: true, fallback: false, dataClass, provider: 'synk-sovereign' };
      } catch { /* 파일이나 판정 오류는 기존 공급자 선택과 분리한다. */ }
    }
    if (고유전용) return 물러남('SOVEREIGN_UNAVAILABLE_LOCAL_FALLBACK', { dataClass, provider: 'synk-sovereign' });
    const 경로 = resolveDecisionRoute({ dataClass, consentVerified: input.consentVerified === true, provider: input.provider, role:input.role, env,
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

const sovereignChoiceTokens = Object.freeze([...고유선택지, ...고름메뉴.flat()]);
const sovereignFeatureTokens = Object.freeze(Object.fromEntries(Object.entries(범주).map(([k, values]) => [k, Object.freeze([...values])])));
function tryDecideChoice(input = {}) {
  if (input?.provider !== 'synk-sovereign' || input.syncPreflight !== true) return 시도('decideChoice', input);
  const unavailable = 물러남('SOVEREIGN_UNAVAILABLE_LOCAL_FALLBACK');
  try {
    const env = input.env ?? process.env;
    if (input.sovereignState?.task !== 'guard.comprehension.preflight' || input.dataClass !== PUBLIC ||
        !스위치켜짐(env) || env.SYNK_SOVEREIGN_ENGINE === 'off' || process.env.SYNK_SOVEREIGN_ENGINE === 'off' ||
        입력민감한가(input)) return unavailable;
    return 고유판정('decideChoice', input, input, env) ?? unavailable;
  } catch { return unavailable; }
}
const tryDecideYesNoBatch = (input = {}) => 시도('decideYesNoBatch', input);
const tryDecideScore = (input = {}) => 시도('decideScore', input);

module.exports = {
  PUBLIC, SENSITIVE,
  sovereignEngines, sovereignFeatureKeys, sovereignPrefixOf, sovereignInput, evaluateSovereignPack, sovereignFamilies,
  sovereignChoiceTokens, sovereignFeatureTokens, FINAL_CHECK_FEATURE_SCHEMA_VERSION,
  loadGeminiFreeKey,
  resolveDecisionRoute,
  KST날짜,
  프로모션살아있나,
  검사글,
  입력민감한가,
  날짜풀어쓰기,
  tryDecideChoice, tryDecideYesNoBatch, tryDecideScore,
};
