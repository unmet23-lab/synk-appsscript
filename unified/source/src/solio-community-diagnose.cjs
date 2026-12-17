'use strict';
// 솔리오 「커뮤니티 1차 진단」 로컬 엔진 및 공용 동의 해시(설계: docs/디자인/솔리오_추가기능_20261130/커뮤니티_진단_크레딧_설계.md §4).
// - AI 호출 전에 입력(기능 · 증상 · 시도 내역)과 최근 앱 오류 코드를 공용 검사기(solio-community-scanner.cjs)로 먼저 검사한다.
//   비밀값이 잡히면 AI를 부르지 않고 즉시 SECRET_DETECTED로 막고, 개인정보와 내 컴퓨터 사용자 이름은 ●●●로 가린 글만 프롬프트에 넣는다.
// - 1순위: 로컬 구독 CLI(claude · codex, 추가 과금 0원, 45초 타임아웃, 로그인 세대 감시).
// - 2순위: 구독 CLI가 없고 사용자가 명시적으로 useByok: true를 요청했을 때만 BYOK 실행(자동 과금 금지).
// - 3순위: 도구 미연결(fallbackReason: 'no_tool') 또는 AI 실패·시간 초과(fallbackReason: 'ai_error') 시 기능별 기본 점검 3단계로 로컬 초안 생성.
// - prepareConsent(): 서버(SYNK-talk/lib/solio-community-consent.js)와 동일한 RFC 8785 JCS 꼴 정규화 + SHA-256 64자 소문자 hex 계산.
const crypto = require('node:crypto');
const { scanCommunityText, scanPost } = require('./solio-community-scanner.cjs');
const {
  createDesignLlm,
  hasPositiveUsageOrCost,
  hasMalformedUsageOrCost,
  hasConflictingReason,
  parsePositiveNum,
  isDuplicateRequest,
  BYOK_RETRYABLE_PRE_SEND,
  USAGE_TOKEN_KEYS,
} = require('./solio-design-llm.cjs');

const DIAGNOSTIC_SOURCES = Object.freeze(['cli_claude', 'cli_codex', 'byok', 'local_fallback', 'manual']);
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const CONTROL_GLOBAL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const META_KEYS = Object.freeze(['industry', 'feature', 'department', 'before', 'after', 'ruleSource', 'fileName']);
const DIAGNOSE_TIMEOUT_MS = 45_000;
const ISCURRENT_POLL_MS = 250;
const MAX_RAW_CHARS = 200_000;
// r4 설계검토: solio-design-llm.cjs의 BYOK_RETRYABLE_PRE_SEND를 단일 정본으로 공유하고 진단기 자체 사전거절(NO_AI · VALUE)만 더한다
const PRE_SEND_UNBILLED_CODES = new Set([...BYOK_RETRYABLE_PRE_SEND, 'NO_AI', 'VALUE']);

const sharedConsentStore = new Map();
const MAX_CONSENT_BINDINGS = 1000;
function recordConsentOwner(store, consentHash, who) {
  if (!store || typeof store.set !== 'function' || typeof consentHash !== 'string' || !consentHash) return;
  if (store.has(consentHash)) store.delete(consentHash);
  store.set(consentHash, {
    id: who && typeof who.id === 'string' && who.id ? who.id : null,
    generation: who && who.generation !== undefined ? who.generation : null,
  });
  while (store.size > MAX_CONSENT_BINDINGS) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
  }
}
function verifyConsentOwner(store, consentHash, who) {
  // r2 GA6: 기록이 없거나 만료·밀려난 해시도 통과시키지 않고 fail-closed로 재동의를 강제한다
  if (!store || typeof store.get !== 'function' || typeof consentHash !== 'string' || !consentHash) return false;
  if (!store.has(consentHash)) return false;
  const bound = store.get(consentHash);
  if (!bound || !bound.id || !who || typeof who.id !== 'string' || !who.id) return false;
  return bound.id === who.id && bound.generation === who.generation;
}

const DIAGNOSE_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['symptomSummary', 'selfChecks', 'suspectedCauses', 'humanAsk'],
  properties: {
    symptomSummary: { type: 'string', minLength: 1, maxLength: 1200 },
    selfChecks: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string', minLength: 1, maxLength: 260 } },
    suspectedCauses: { type: 'array', minItems: 2, maxItems: 3, items: { type: 'string', minLength: 1, maxLength: 260 } },
    humanAsk: { type: 'string', minLength: 1, maxLength: 600 },
  },
});

// 기능별 규칙 기반 기본 점검 3단계 (도구 미연결 또는 AI 실패 시 안전한 폴백)
const FEATURE_CHECKS = Object.freeze({
  '자동 답장': [
    '메일 또는 메신저 연결 상태가 만료되지 않았는지 설정에서 다시 연결해 보세요.',
    '자동 답장 규칙에 금지어나 발송 제한 조건이 켜져 있는지 확인해 보세요.',
    '앱을 완전히 종료한 뒤 다시 열어 같은 동작을 한 번 더 시도해 보세요.',
  ],
  '사무실': [
    '해당 부서 폴더가 이동되거나 권한이 잠기지 않았는지 확인해 보세요.',
    '구독 방에서 연결된 AI 도구의 로그인 상태가 살아 있는지 확인해 보세요.',
    '부서 규칙 파일(CLAUDE.md / AGENTS.md)에 깨진 문장이 없는지 열어 확인해 보세요.',
  ],
  '사업계획서': [
    '첨부한 초안 파일이 열려 있거나 용량 한도를 넘기지 않았는지 확인해 보세요.',
    '로그인 상태가 유지되고 있는지 확인한 뒤 다시 분석을 실행해 보세요.',
    '민감한 개인정보나 계좌번호가 본문에 그대로 들어가 있지 않은지 점검해 보세요.',
  ],
  '디자인': [
    '구독 도구 또는 이미지 생성용 API 키가 연결되어 있는지 확인해 보세요.',
    '참고 자료나 브랜드 설정에 빠진 필수 항목이 없는지 확인해 보세요.',
    '네트워크 연결을 확인한 뒤 한 번 더 시안을 생성해 보세요.',
  ],
  '워크플로우': [
    '연결된 부서와 단계 순서에 빠진 담당자가 없는지 확인해 보세요.',
    '실행 대기 중인 이전 작업이 멈춰 있지 않은지 확인해 보세요.',
    '단계를 기본 프리셋으로 테스트한 뒤 다시 설정을 비교해 보세요.',
  ],
  '계정과 로그인': [
    'SYNK ID 로그인 창에서 다시 로그인해 세션 만료 여부를 확인해 보세요.',
    'PC의 날짜와 시각이 자동으로 맞춰져 있는지 확인해 보세요.',
    '방화벽이나 회사 네트워크가 로그인 주소를 막고 있지 않은지 확인해 보세요.',
  ],
  default: [
    '솔리오 앱을 완전히 닫고 다시 연 뒤 같은 문제가 반복되는지 확인해 보세요.',
    'SYNK ID 로그인과 연결된 AI 도구 상태가 정상인지 확인해 보세요.',
    '문제가 생긴 직전의 입력이나 설정 변경을 되돌려 차이가 있는지 살펴보세요.',
  ],
});

const plain = v => !!v && typeof v === 'object' && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const fault = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

function cleanText(value, min, max, { trim = true } = {}) {
  if (typeof value !== 'string' || value.length > MAX_RAW_CHARS) throw fault('VALUE');
  const norm = value.replace(/\r\n?/g, '\n');
  const out = (trim ? norm.trim() : norm).normalize('NFC');
  if (CONTROL.test(out) || [...out].length < min || [...out].length > max) throw fault('VALUE');
  return out;
}

function cleanPostMeta(raw) {
  if (raw == null) return null;
  if (!plain(raw)) throw fault('VALUE');
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!META_KEYS.includes(k) || v == null || v === '') continue;
    if (typeof v === 'boolean') { out[k] = v; continue; }
    if (typeof v === 'number') {
      if (!Number.isFinite(v) || Math.abs(v) >= 1e9) throw fault('VALUE');
      out[k] = v;
      continue;
    }
    if (Array.isArray(v)) {
      if (v.length > 20 || !v.every(x => typeof x === 'string')) throw fault('VALUE');
      out[k] = v.map(x => cleanText(x, 0, 200));
      continue;
    }
    const s = cleanText(v, 0, 200);
    if (s) out[k] = s;
  }
  if (Buffer.byteLength(JSON.stringify(out), 'utf8') > 4096) throw fault('VALUE');
  return Object.keys(out).length > 0 ? out : null;
}

function splitTriedSteps(text) {
  if (!text) return [];
  const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (!lines.length) return [];
  const chunks = [];
  for (const line of lines) {
    const cps = Array.from(line);
    for (let i = 0; i < cps.length; i += 300) {
      chunks.push(cps.slice(i, i + 300).join(''));
    }
  }
  if (chunks.length <= 10) return chunks;
  // 500자 내 11줄 이상 입력도 1글자도 잃지 않도록 마지막 10번째 항목에 묶어 보존한다
  const head = chunks.slice(0, 9);
  const tail = chunks.slice(9).join(' / ');
  if (Array.from(tail).length <= 300) return [...head, tail];
  const flat = Array.from(lines.join(' / '));
  const out = [];
  for (let i = 0; i < flat.length && out.length < 10; i += 300) out.push(flat.slice(i, i + 300).join(''));
  return out;
}

function cleanList(value, maxItems, maxItemLen, { allowEmpty = true } = {}) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > maxItems) throw fault('VALUE');
  const out = [];
  for (const item of value) {
    const s = cleanText(item, allowEmpty ? 0 : 1, maxItemLen);
    if (s) out.push(s);
  }
  return out;
}

function canonicalJson(value) {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (typeof value === 'object') {
    const keys = Object.keys(value).filter(k => value[k] !== undefined).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function sha256Hex(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

function normalizeBountyCredits(raw) {
  if (raw === undefined || raw === null || raw === 0) return 0;
  if (!Number.isInteger(raw) || raw < 10 || raw > 2000) throw fault('VALUE');
  return raw;
}

/**
 * 서버(SYNK-talk/lib/solio-community-consent.js)와 100% 동일한 진단 카드 전수 검사 및 7키 정규화.
 */
function scanAndNormalizeDiagnostic(raw, scanFn = scanCommunityText) {
  if (!plain(raw)) throw fault('VALUE');
  const allowed = ['feature', 'symptom', 'environment', 'triedSteps', 'suspectedCauses', 'humanAsk', 'selfChecks', 'diagnosticSource'];
  for (const key of Object.keys(raw)) if (!allowed.includes(key)) throw fault('VALUE');

  const source = raw.diagnosticSource ?? 'manual';
  if (typeof source !== 'string' || !DIAGNOSTIC_SOURCES.includes(source)) throw fault('VALUE');

  const envRaw = raw.environment === undefined || raw.environment === null ? {} : raw.environment;
  if (!plain(envRaw)) throw fault('VALUE');
  const envAllowed = ['appVersion', 'platform', 'arch', 'aiTool', 'recentErrorCodes'];
  for (const key of Object.keys(envRaw)) if (!envAllowed.includes(key)) throw fault('VALUE');

  const featureRaw = cleanText(raw.feature, 1, 80);
  const symptomRaw = cleanText(raw.symptom, 1, 3000);
  const humanAskRaw = raw.humanAsk === undefined || raw.humanAsk === null ? '' : cleanText(raw.humanAsk, 0, 1000);
  const triedRaw = cleanList(raw.triedSteps, 10, 300);
  const causesRaw = cleanList(raw.suspectedCauses, 10, 300);
  const checksRaw = cleanList(raw.selfChecks, 10, 300);
  const envInput = {
    aiTool: envRaw.aiTool == null ? '' : cleanText(String(envRaw.aiTool), 0, 40),
    appVersion: envRaw.appVersion == null ? '' : cleanText(String(envRaw.appVersion), 0, 40),
    arch: envRaw.arch == null ? '' : cleanText(String(envRaw.arch), 0, 40),
    platform: envRaw.platform == null ? '' : cleanText(String(envRaw.platform), 0, 40),
    recentErrorCodes: cleanList(envRaw.recentErrorCodes, 5, 120),
  };

  const secretKinds = new Set();
  const maskedKinds = new Set();
  let blocked = false, masked = false, tooLong = false;

  const inspect = (str, max) => {
    if (!str) return '';
    const r = scanFn(str);
    if (r.blocked) {
      blocked = true;
      for (const k of r.secretKinds || []) secretKinds.add(k);
      return null;
    }
    if (r.maskedKinds && r.maskedKinds.length) {
      masked = true;
      for (const k of r.maskedKinds) maskedKinds.add(k);
    }
    if (max && [...r.text].length > max) tooLong = true;
    return r.text;
  };

  const feature = inspect(featureRaw, 80);
  const symptom = inspect(symptomRaw, 3000);
  const humanAsk = inspect(humanAskRaw, 1000);
  const triedSteps = triedRaw.map(s => inspect(s, 300));
  const suspectedCauses = causesRaw.map(s => inspect(s, 300));
  const selfChecks = checksRaw.map(s => inspect(s, 300));
  const environment = {
    aiTool: inspect(envInput.aiTool, 40),
    appVersion: inspect(envInput.appVersion, 40),
    arch: inspect(envInput.arch, 40),
    platform: inspect(envInput.platform, 40),
    recentErrorCodes: envInput.recentErrorCodes.map(s => inspect(s, 120)),
  };

  if (blocked || secretKinds.size > 0) throw fault('SECRET_DETECTED', { secretKinds: [...secretKinds] });
  if (tooLong) throw fault('VALUE');

  return {
    diagnostic: {
      environment,
      feature,
      humanAsk,
      selfChecks,
      suspectedCauses,
      symptom,
      triedSteps,
    },
    diagnosticSource: source,
    masked,
    maskedKinds: [...maskedKinds],
  };
}

/**
 * 서버(SYNK-talk/lib/solio-community-consent.js)와 100% 동일한 Q&A 답변 직렬화 포매터.
 */
function formatDiagnosticReplyForQna(reply) {
  const summary = String(reply?.summary ?? '').trim();
  const steps = Array.isArray(reply?.steps) ? reply.steps.map(s => String(s ?? '').trim()).filter(Boolean) : [];
  const prevention = String(reply?.prevention ?? '').trim();
  const suggestedRule = String(reply?.suggestedRule ?? reply?.suggested_rule ?? '').trim();
  const lines = [];
  if (summary) lines.push(`핵심 원인: ${summary}`);
  if (steps.length) {
    lines.push('해결 순서:');
    steps.forEach((step, idx) => lines.push(`${idx + 1}. ${step}`));
  }
  if (prevention) lines.push(`재발 방지 팁: ${prevention}`);
  if (suggestedRule) {
    let longest = 0;
    for (const m of suggestedRule.matchAll(/`+/g)) longest = Math.max(longest, m[0].length);
    const fence = '`'.repeat(Math.max(3, longest + 1));
    lines.push(`부서 규칙 보완안:\n${fence}\n${suggestedRule}\n${fence}`);
  }
  return lines.join('\n\n').trim();
}

/**
 * 3종 경로별 건별 동의 해시(SHA-256 64자 소문자 hex).
 */
function computeDiagnosticConsentHash(payload) {
  if (!plain(payload) || typeof payload.kind !== 'string') throw fault('VALUE');
  if (payload.kind === 'public_post_diagnostic') {
    return sha256Hex(canonicalJson({
      board: 'qna',
      body: String(payload.body ?? ''),
      bountyCredits: normalizeBountyCredits(payload.bountyCredits),
      diagnostic: payload.diagnostic,
      kind: 'public_post_diagnostic',
      meta: payload.meta ?? null,
      title: String(payload.title ?? ''),
    }));
  }
  if (payload.kind === 'private_diagnostic') {
    return sha256Hex(canonicalJson({
      bountyCredits: normalizeBountyCredits(payload.bountyCredits),
      diagnostic: payload.diagnostic,
      kind: 'private_diagnostic',
      sourcePostId: payload.sourcePostId || null,
    }));
  }
  if (payload.kind === 'publish_diagnostic_to_qna') {
    const includeReply = Boolean(payload.includeReply);
    return sha256Hex(canonicalJson({
      body: String(payload.body ?? ''),
      diagnostic: payload.diagnostic,
      diagnosticId: String(payload.diagnosticId ?? '').toLowerCase(),
      includeReply,
      kind: 'publish_diagnostic_to_qna',
      replyBody: includeReply ? String(payload.replyBody ?? '') : null,
      replyId: includeReply && payload.replyId ? String(payload.replyId).toLowerCase() : null,
      title: String(payload.title ?? ''),
    }));
  }
  throw fault('VALUE');
}

/**
 * 전송 직전 최종 미리보기 마스킹 + 서버 일치 consentHash 계산.
 */
function prepareConsent(payload) {
  try {
    if (!plain(payload) || typeof payload.kind !== 'string') return { ok: false, code: 'VALUE' };
    if (payload.kind === 'public_post_diagnostic') {
      const title = cleanText(payload.title, 1, 120);
      const body = cleanText(payload.body, 1, 20000);
      const bountyCredits = normalizeBountyCredits(payload.bountyCredits);
      const meta = cleanPostMeta(payload.meta);
      const postScan = scanPost({ title, body, meta: meta || {} });
      if (postScan.blocked) return { ok: false, code: 'SECRET_DETECTED', secretKinds: postScan.secrets?.map(s => s.kind) || [] };
      // A2: 마스킹(예: 짧은 사용자명 → ●●●) 후 길이가 상한을 넘었는지 서버와 동일하게 재검사한다
      const maskedTitle = cleanText(postScan.masked.title, 1, 120);
      const maskedBody = cleanText(postScan.masked.body, 1, 20000);
      const cleanMeta = meta && Object.keys(postScan.masked.meta || {}).length > 0 ? cleanPostMeta(postScan.masked.meta) : null;
      const diagNorm = scanAndNormalizeDiagnostic(payload.diagnostic);
      const consentHash = computeDiagnosticConsentHash({
        kind: 'public_post_diagnostic',
        title: maskedTitle,
        body: maskedBody,
        meta: cleanMeta,
        bountyCredits,
        diagnostic: diagNorm.diagnostic,
      });
      return {
        ok: true,
        masked: postScan.maskTotal > 0 || diagNorm.masked,
        title: maskedTitle,
        body: maskedBody,
        meta: cleanMeta,
        bountyCredits,
        diagnostic: { ...diagNorm.diagnostic, diagnosticSource: diagNorm.diagnosticSource },
        consentHash,
      };
    }
    if (payload.kind === 'private_diagnostic') {
      const bountyCredits = normalizeBountyCredits(payload.bountyCredits);
      const sourcePostId = payload.sourcePostId == null || payload.sourcePostId === '' ? null
        : (typeof payload.sourcePostId === 'string' && UUID.test(payload.sourcePostId) ? payload.sourcePostId.toLowerCase() : (() => { throw fault('VALUE'); })());
      const diagNorm = scanAndNormalizeDiagnostic(payload.diagnostic);
      const consentHash = computeDiagnosticConsentHash({
        kind: 'private_diagnostic',
        bountyCredits,
        sourcePostId,
        diagnostic: diagNorm.diagnostic,
      });
      return {
        ok: true,
        masked: diagNorm.masked,
        bountyCredits,
        sourcePostId,
        diagnostic: { ...diagNorm.diagnostic, diagnosticSource: diagNorm.diagnosticSource },
        consentHash,
      };
    }
    if (payload.kind === 'publish_diagnostic_to_qna') {
      if (typeof payload.diagnosticId !== 'string' || !UUID.test(payload.diagnosticId)) return { ok: false, code: 'VALUE' };
      const diagnosticId = payload.diagnosticId.toLowerCase();
      const title = cleanText(payload.title, 1, 120);
      const body = cleanText(payload.body, 1, 20000);
      const includeReply = Boolean(payload.includeReply);
      const replyId = includeReply
        ? (typeof payload.replyId === 'string' && UUID.test(payload.replyId) ? payload.replyId.toLowerCase() : (() => { throw fault('VALUE'); })())
        : null;
      const postScan = scanPost({ title, body, meta: {} });
      if (postScan.blocked) return { ok: false, code: 'SECRET_DETECTED', secretKinds: postScan.secrets?.map(s => s.kind) || [] };
      const maskedTitle = cleanText(postScan.masked.title, 1, 120);
      const maskedBody = cleanText(postScan.masked.body, 1, 20000);
      const diagNorm = scanAndNormalizeDiagnostic(payload.diagnostic);
      let replyBody = null;
      let replyMasked = false;
      if (includeReply) {
        const formatted = formatDiagnosticReplyForQna(payload.reply);
        if (!formatted) return { ok: false, code: 'VALUE' };
        const rScan = scanCommunityText(formatted);
        if (rScan.blocked) return { ok: false, code: 'SECRET_DETECTED', secretKinds: rScan.secretKinds || [] };
        replyBody = rScan.text;
        replyMasked = rScan.maskedKinds.length > 0;
      }
      const consentHash = computeDiagnosticConsentHash({
        kind: 'publish_diagnostic_to_qna',
        diagnosticId,
        title: maskedTitle,
        body: maskedBody,
        diagnostic: diagNorm.diagnostic,
        includeReply,
        replyId,
        replyBody,
      });
      return {
        ok: true,
        masked: postScan.maskTotal > 0 || diagNorm.masked || replyMasked,
        diagnosticId,
        title: maskedTitle,
        body: maskedBody,
        diagnostic: { ...diagNorm.diagnostic, diagnosticSource: diagNorm.diagnosticSource },
        includeReply,
        replyId,
        replyBody,
        consentHash,
      };
    }
    return { ok: false, code: 'VALUE' };
  } catch (error) {
    if (error?.code === 'SECRET_DETECTED') return { ok: false, code: 'SECRET_DETECTED', secretKinds: error.secretKinds || [] };
    return { ok: false, code: 'VALUE' };
  }
}

function buildFallbackDraft({ feature, symptom, triedSteps, environment }) {
  const checks = Object.hasOwn(FEATURE_CHECKS, feature) ? FEATURE_CHECKS[feature] : FEATURE_CHECKS.default;
  const causes = [
    `${feature} 기능의 연결 또는 권한 설정이 만료되었거나 어긋났을 가능성`,
    environment.recentErrorCodes.length
      ? `최근 앱 오류 기록(${environment.recentErrorCodes[0]})과 관련된 상태 불일치 가능성`
      : '입력 조건이나 로컬 작업 폴더 상태가 기대와 다를 가능성',
  ];
  const humanAsk = `${feature}에서 아래 증상이 계속 반복됩니다. 우선 확인해야 할 설정이나 해결 순서를 알려 주세요.`;
  return {
    feature,
    symptom,
    environment,
    triedSteps,
    suspectedCauses: causes,
    humanAsk,
    selfChecks: [...checks],
    diagnosticSource: 'local_fallback',
  };
}

function buildPrompt({ feature, symptom, triedSteps, environment }) {
  return [
    '당신은 솔리오(Solio) 앱의 1차 문제 진단 도우미입니다.',
    '아래에 개인정보가 이미 가려진 사용자의 막힘 상황과 최소 환경 정보를 드립니다.',
    '사용자가 스스로 바로 확인해 볼 수 있는 1~3단계 점검 방법(selfChecks), 의심되는 원인 후보 2~3개(suspectedCauses),',
    '해결이 안 될 때 커뮤니티 회원이나 멘토에게 바로 전달할 간결한 증상 요약(symptomSummary)과 핵심 질문(humanAsk)을 한국어로 정리하세요.',
    '민감 정보(API 키, 비밀번호, 실명, 이메일, 전화번호)를 추정하거나 만들어 넣지 마세요.',
    '',
    `[막힌 기능] ${feature}`,
    `[증상] ${symptom}`,
    `[이미 시도한 조치] ${triedSteps.length ? triedSteps.join(' / ') : '없음'}`,
    `[앱 환경] 버전=${environment.appVersion || '미확인'}, OS=${environment.platform}/${environment.arch}, 최근 오류 코드=${environment.recentErrorCodes.join(', ') || '없음'}`,
  ].join('\n');
}

function createSolioCommunityDiagnose({
  current,
  accountStamp = null,
  subscriptions = null,
  byokApp = null,
  getByokApp = null,
  appVersion = '',
  getRecentErrorCodes = () => [],
  deps = {},
  env = process.env,
  platform = process.platform,
  arch = process.arch,
  timeoutMs = DIAGNOSE_TIMEOUT_MS,
  consentStore = sharedConsentStore,
} = {}) {
  const llm = deps.llm || createDesignLlm({ subscriptions, byokApp, getByokApp, deps, env, platform });
  const live = () => {
    try {
      const c = typeof current === 'function' ? current() : null;
      return c && typeof c.id === 'string' && c.id ? c : null;
    } catch { return null; }
  };
  const liveStamp = () => {
    if (typeof accountStamp === 'function') {
      try {
        const s = accountStamp();
        if (s && typeof s === 'object') {
          return { id: typeof s.id === 'string' && s.id ? s.id : null, generation: s.generation ?? 0, accountGeneration: typeof s.accountGeneration === 'string' ? s.accountGeneration : '' };
        }
      } catch { /* fall through */ }
    }
    const c = live();
    return { id: c?.id ?? null, generation: c?.generation ?? 0, accountGeneration: typeof c?.accountGeneration === 'string' ? c.accountGeneration : '' };
  };
  const sameStamp = (a, b) => a.id === b.id && a.generation === b.generation && a.accountGeneration === b.accountGeneration;

  function collectErrorCodes() {
    let raw = [];
    try { raw = getRecentErrorCodes() || []; } catch { raw = []; }
    if (!Array.isArray(raw)) return [];
    const safe = [];
    const secretKinds = new Set();
    let blocked = false;
    // 원본 항목 전체를 자르기 전 · 5건 제한 전에 전수 검사해 120자 뒤나 6번째 이후 항목의 비밀값도 즉시 차단한다
    for (const item of raw) {
      if (typeof item !== 'string') continue;
      const rawScan = scanCommunityText(item);
      if (rawScan.blocked) {
        blocked = true;
        for (const k of rawScan.secretKinds || []) secretKinds.add(k);
        continue;
      }
      if (safe.length >= 5) continue;
      const trimmed = rawScan.text.replace(CONTROL_GLOBAL, '').trim().slice(0, 120);
      if (!trimmed) continue;
      const cleanScan = scanCommunityText(trimmed);
      if (cleanScan.blocked) {
        blocked = true;
        for (const k of cleanScan.secretKinds || []) secretKinds.add(k);
        continue;
      }
      safe.push(cleanScan.text);
    }
    if (blocked) throw fault('SECRET_DETECTED', { secretKinds: [...secretKinds] });
    return safe;
  }

  async function diagnoseLocal(input) {
    try {
      if (!plain(input)) return { ok: false, code: 'VALUE' };
      let featureRaw, symptomRaw, triedNoteRaw;
      try {
        featureRaw = cleanText(input.feature, 1, 80);
        symptomRaw = cleanText(input.symptom, 10, 2000);
        triedNoteRaw = input.triedNote == null || input.triedNote === '' ? '' : cleanText(input.triedNote, 0, 500);
      } catch {
        return { ok: false, code: 'VALUE' };
      }
      const useByok = input.useByok === true;

      // 1. AI 호출 전 공용 검사기 선행 검사(비밀값 즉시 차단, PII ●●● 가림)
      const fScan = scanCommunityText(featureRaw);
      const sScan = scanCommunityText(symptomRaw);
      const tScan = triedNoteRaw ? scanCommunityText(triedNoteRaw) : { blocked: false, text: '', maskedKinds: [] };
      let recentErrorCodes;
      try {
        recentErrorCodes = collectErrorCodes();
      } catch (e) {
        if (e?.code === 'SECRET_DETECTED') return { ok: false, code: 'SECRET_DETECTED', secretKinds: e.secretKinds || [] };
        recentErrorCodes = [];
      }
      if (fScan.blocked || sScan.blocked || tScan.blocked) {
        const secretKinds = [...new Set([...(fScan.secretKinds || []), ...(sScan.secretKinds || []), ...(tScan.secretKinds || [])])];
        return { ok: false, code: 'SECRET_DETECTED', secretKinds };
      }
      const preMasked = fScan.maskedKinds.length > 0 || sScan.maskedKinds.length > 0 || tScan.maskedKinds.length > 0;
      const triedSteps = splitTriedSteps(tScan.text);

      // 2. 런타임 도구 감지 및 최소 환경 수집(구독 CLI가 있으면 useByok와 무관하게 무료 CLI 최우선)
      const rt = llm.runtime();
      const hasCli = Array.isArray(rt.cliProviders) && rt.cliProviders.length > 0;
      const hasByok = Array.isArray(rt.byokProviders) && rt.byokProviders.length > 0;
      const aiTool = hasCli ? `cli_${rt.cliProviders[0]}` : (hasByok ? 'byok' : 'none');
      const environment = {
        appVersion: String(appVersion || '').slice(0, 40),
        platform: String(platform || '').slice(0, 40),
        arch: String(arch || '').slice(0, 40),
        aiTool,
        recentErrorCodes,
      };

      const fallback = (reason, extra = {}) => ({
        ok: true,
        draftDiagnostic: buildFallbackDraft({ feature: fScan.text, symptom: sScan.text, triedSteps, environment }),
        diagnosticSource: 'local_fallback',
        fallbackReason: reason,
        byokAvailable: !hasCli && hasByok && !(extra.byokFailure && (extra.byokFailure.charged || extra.byokFailure.settlementPending || extra.byokFailure.chargeUncertain)),
        preMasked,
        ...extra,
      });

      // 구독 CLI 없고 명시적 BYOK 요청도 없으면 자동 과금 없이 즉시 로컬 폴백
      if (!hasCli && !(useByok && hasByok)) {
        return fallback('no_tool');
      }

      const beforeStamp = liveStamp();
      let drifted = false;
      const isCurrent = () => {
        if (drifted) return false;
        if (!sameStamp(beforeStamp, liveStamp())) { drifted = true; return false; }
        return true;
      };
      const preferred = hasCli ? rt.cliProviders[0] : 'byok';
      const lockedMode = hasCli ? 'cli' : 'byok';
      const prompt = buildPrompt({ feature: fScan.text, symptom: sScan.text, triedSteps, environment });

      const extractByokFailure = (res, { fromThrow = false, error = null } = {}) => {
        if (lockedMode !== 'byok') return null;
        const src = (res && typeof res === 'object') ? res : ((error && typeof error === 'object') ? error : null);
        if (!src) {
          return {
            code: typeof error?.code === 'string' ? error.code : 'ERROR',
            requestId: null,
            chargedMicros: null,
            settlementPending: false,
            chargeUncertain: true,
            cost: null,
            usage: null,
            charged: null,
          };
        }
        const chargedMicros = parsePositiveNum(src.chargedMicros, { integer: true });
        const settlementPending = src.settlementPending === true;
        const explicitCost = parsePositiveNum(src.cost) ?? parsePositiveNum(src.costUsd);
        const hasPositiveUsage = hasPositiveUsageOrCost(src);
        const hasMalformedUsage = hasMalformedUsageOrCost(src);
        let usageSnapshot = (src.usage && typeof src.usage === 'object' && !Array.isArray(src.usage)) ? src.usage : null;
        if (!usageSnapshot && hasPositiveUsage) {
          const topTokens = {};
          for (const k of USAGE_TOKEN_KEYS) {
            if (!Object.hasOwn(src, k)) continue;
            const tok = parsePositiveNum(src[k]);
            if (tok !== null) topTokens[k] = tok;
          }
          if (Object.keys(topTokens).length > 0) usageSnapshot = topTokens;
        }
        const reqId = typeof src.requestId === 'string' && src.requestId ? src.requestId : null;
        const errCode = typeof error?.code === 'string' ? error.code : (typeof src.code === 'string' ? src.code : (fromThrow ? 'ERROR' : null));
        // GA3 · GA9 · r2 GA2/GA7/GA8 · r3 A1/GA3: charged:false와 양수 비용/사용량 또는 하위 unbilled:false가 모순되면 정산 미확정(charged:null, chargeUncertain:true)으로 유지한다
        const contradictoryFree = src.charged === false && (chargedMicros !== null || explicitCost !== null || hasPositiveUsage || hasMalformedUsage || src.unbilled === false);
        const hasConfirmedCharge = !contradictoryFree && (
          chargedMicros !== null
          || (src.charged !== false && (src.charged === true || explicitCost !== null || hasPositiveUsage))
        );
        const isDuplicateReq = errCode === 'duplicate_request' || isDuplicateRequest(src) || isDuplicateRequest(error);
        // GA4 · A1 · A6 · r3 A1/GA3: 하위 LLM 계층이 unbilled:false로 판정한 실패는 charged:false가 함께 와도 무과금 확정으로 덮어쓰지 않는다
        const explicitUnbilled = !fromThrow && !isDuplicateReq && !hasConfirmedCharge && !settlementPending && !contradictoryFree && !hasMalformedUsage
          && src.unbilled !== false
          && (src.charged === false || src.unbilled === true
            || (src.chargedMicros === 0 && src.settlementPending === false && src.charged !== true));
        const preSendCodeUnbilled = !fromThrow && !isDuplicateReq && !hasConfirmedCharge && !settlementPending && !contradictoryFree && !hasMalformedUsage
          && reqId === null && src.unbilled !== false && !hasConflictingReason(src)
          && typeof src.code === 'string' && PRE_SEND_UNBILLED_CODES.has(src.code);
        const unbilledConfirmed = explicitUnbilled || preSendCodeUnbilled;
        const chargeUncertain = !hasConfirmedCharge && (fromThrow || isDuplicateReq || settlementPending || contradictoryFree || hasMalformedUsage || !unbilledConfirmed);
        if (!hasConfirmedCharge && !chargeUncertain && !settlementPending && reqId === null) return null;
        return {
          code: errCode,
          requestId: reqId,
          chargedMicros,
          settlementPending,
          chargeUncertain,
          cost: explicitCost ?? (chargedMicros !== null ? chargedMicros / 1_000_000 : null),
          usage: hasPositiveUsage ? usageSnapshot : null,
          charged: hasConfirmedCharge ? true : (chargeUncertain ? null : false),
        };
      };

      const ctrl = new AbortController();
      const poll = setInterval(() => { if (!isCurrent()) ctrl.abort(); }, ISCURRENT_POLL_MS);
      poll.unref?.();
      let lastRes = null;
      try {
        const isRunJson = typeof llm.runJson === 'function';
        const invoke = isRunJson ? llm.runJson.bind(llm) : (typeof llm.generate === 'function' ? llm.generate.bind(llm) : null);
        if (!invoke) return fallback('ai_error');
        // r3 GA6: 자체 마감 관리가 없는 generate 폴백 어댑터에도 계정 변경과 timeoutMs를 합친 signal을 전달한다
        const callSignal = (!isRunJson && Number.isFinite(timeoutMs) && timeoutMs > 0)
          ? AbortSignal.any([ctrl.signal, AbortSignal.timeout(timeoutMs)])
          : ctrl.signal;
        const res = await invoke({
          preferred,
          lockedMode,
          prompt,
          schema: DIAGNOSE_SCHEMA,
          isCurrent,
          maxTokens: 1500,
          timeoutMs,
          signal: callSignal,
        });
        lastRes = res && typeof res === 'object' ? res : null;
        if (!isCurrent()) return { ok: false, code: 'ACCOUNT_CHANGED' };
        if (!res || typeof res !== 'object' || res.ok === false) {
          if (res?.code === 'AUTH_CHANGED' || res?.code === 'ACCOUNT_CHANGED') return { ok: false, code: 'ACCOUNT_CHANGED' };
          const byokFailure = extractByokFailure(res);
          return byokFailure ? fallback('ai_error', { byokFailure }) : fallback('ai_error');
        }
        const val = res.value;
        if (!val || typeof val !== 'object') {
          const byokFailure = extractByokFailure(res);
          return byokFailure ? fallback('ai_error', { byokFailure }) : fallback('ai_error');
        }
        const mode = res?.mode || res?.author?.mode;
        const provider = res?.provider || res?.author?.provider;
        const source = mode === 'cli'
          ? (provider === 'codex' ? 'cli_codex' : 'cli_claude')
          : 'byok';

        // AI 출력도 다시 공용 검사기로 검사·정규화해 오염 차단 + 점검 방법 1~3개 · 원인 후보 2~3개 보장(r2 GA9)
        const normalized = scanAndNormalizeDiagnostic({
          feature: fScan.text,
          symptom: val.symptomSummary || sScan.text,
          environment: { ...environment, aiTool: source },
          triedSteps,
          suspectedCauses: Array.isArray(val.suspectedCauses) ? val.suspectedCauses : [],
          humanAsk: val.humanAsk || '',
          selfChecks: Array.isArray(val.selfChecks) ? val.selfChecks : [],
          diagnosticSource: source,
        });
        const scLen = normalized.diagnostic.selfChecks.length;
        const caLen = normalized.diagnostic.suspectedCauses.length;
        if (scLen < 1 || scLen > 3 || caLen < 2 || caLen > 3) {
          const byokFailure = extractByokFailure(res);
          return byokFailure ? fallback('ai_error', { byokFailure }) : fallback('ai_error');
        }
        return {
          ok: true,
          draftDiagnostic: { ...normalized.diagnostic, diagnosticSource: source },
          diagnosticSource: source,
          fallbackReason: null,
          byokAvailable: false,
          preMasked: preMasked || normalized.masked,
        };
      } catch (error) {
        if (error?.code === 'AUTH_CHANGED' || error?.code === 'ACCOUNT_CHANGED' || !isCurrent()) return { ok: false, code: 'ACCOUNT_CHANGED' };
        // GA10: runJson 반환 이후 텍스트 검증 등에서 예외가 나도 직전 응답(lastRes)의 requestId · chargedMicros · settlementPending을 보존한다
        const byokFailure = extractByokFailure(lastRes, { fromThrow: true, error });
        return byokFailure ? fallback('ai_error', { byokFailure }) : fallback('ai_error');
      } finally {
        clearInterval(poll);
      }
    } catch {
      return { ok: false, code: 'UNKNOWN' };
    }
  }

  function prepareConsentBound(payload) {
    const res = prepareConsent(payload);
    if (res && res.ok === true && res.consentHash && typeof current === 'function') {
      recordConsentOwner(consentStore, res.consentHash, live());
    }
    return res;
  }

  return {
    diagnoseLocal,
    prepareConsent: prepareConsentBound,
    runtime: () => llm.runtime(),
  };
}

module.exports = {
  DIAGNOSTIC_SOURCES,
  DIAGNOSE_SCHEMA,
  DIAGNOSE_TIMEOUT_MS,
  FEATURE_CHECKS,
  sharedConsentStore,
  recordConsentOwner,
  verifyConsentOwner,
  canonicalJson,
  sha256Hex,
  normalizeBountyCredits,
  scanAndNormalizeDiagnostic,
  formatDiagnosticReplyForQna,
  computeDiagnosticConsentHash,
  prepareConsent,
  createSolioCommunityDiagnose,
};
