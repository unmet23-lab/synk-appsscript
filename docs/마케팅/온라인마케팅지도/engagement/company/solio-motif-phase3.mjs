import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createAttemptLimiter, createClientAddress } from './request-security.mjs';
import { isEntryFault } from './entry-destinations.mjs';
import { SOLIO_MOTIF_KINDS } from './solio-motif-sync.mjs';

// SYNK 모티프 3단계 회사 서버 백엔드(docs/오리진/SYNK_모티프_3단계_확장설계.md 1절 · 3절 · 4절 · 5절, 구획 C1).
// - 웹 1길(/api/customer/motif/*, 고객 SYNK ID 세션 쿠키 Path=/api/customer)과 솔리오 네이티브(/api/native/solio/motif/phase3/*, Bearer · 쿠키 없음).
// - 외부 패키지를 import하지 않는 자립 모듈이다(Dockerfile COPY company/*.mjs). Node 내장과 같은 폴더의 요청 보안 · 진입 확인 · 모티프 동기화 모듈만 쓴다.
// - 저장은 기존 documents 표뿐이다. 모티프 원장(solioMotifSync) · 삭제 저널 · 증인 파일은 직접 건드리지 않고 solio-motif-sync.mjs의 phase3Bridge만 부른다.
//   3단계 전용 문서는 solioMotifPhase3Usage(월 예산 선차감, 계정+월 HMAC 줄)와 solioMotifPhase3Edu(phase3Bridge가 암호화해 관리) 2종뿐이다.
// - 판정 · 게이트 · 클램핑 · Strata 대역 · 예산 티어는 아래 MOTIF_CORE(packages/motif/src 정본 8모듈의 기계 사본)가 그대로 계산한다.
//   packages/motif/test/motif-phase3-parity.test.mjs가 사본 구간이 정본과 바이트 단위로 같은지와 실제 동작이 같은지 함께 대조한다.
// - 외부 LLM은 엄격 허용 목록(fail-closed)을 모두 통과하고 월 예산을 원자 선차감한 턴에만 부르고, 실패 · 시간 초과는 환불 뒤 결정론적 응답으로 돌아간다.
// - 글 · 계정 · 열쇠를 로그에 남기지 않는다.

export const WEB_PREFIX = '/api/customer/motif';
export const NATIVE_PREFIX = '/api/native/solio/motif/phase3';
export const SOLIO_MOTIF_PHASE3_PATHS = Object.freeze({
  web: Object.freeze({
    session: `${WEB_PREFIX}/session`,
    authStart: `${WEB_PREFIX}/auth/start`,
    authLogout: `${WEB_PREFIX}/auth/logout`,
    state: `${WEB_PREFIX}/state`,
    turn: `${WEB_PREFIX}/turn`,
    action: `${WEB_PREFIX}/action`,
    catalyst: `${WEB_PREFIX}/catalyst`,
    wipe: `${WEB_PREFIX}/wipe`,
  }),
  native: Object.freeze({
    state: `${NATIVE_PREFIX}/state`,
    turn: `${NATIVE_PREFIX}/turn`,
    action: `${NATIVE_PREFIX}/action`,
    catalyst: `${NATIVE_PREFIX}/catalyst`,
    wipe: `${NATIVE_PREFIX}/wipe`,
  }),
});
const WEB_PATHS = new Set(Object.values(SOLIO_MOTIF_PHASE3_PATHS.web));
const NATIVE_PATHS = new Set(Object.values(SOLIO_MOTIF_PHASE3_PATHS.native));
export const isSolioMotifPhase3Path = path => WEB_PATHS.has(path) || NATIVE_PATHS.has(path);

export const SOLIO_MOTIF_PHASE3_LIMITS = Object.freeze({
  ipPerMinute: 240,
  accountPerMinute: 40,
  bodyBytes: 65_536,
  smallBodyBytes: 1_024,
  textMaxChars: 2_000,
  idsMax: 50,
  budgetSoftKrw: 4_000,
  budgetHardKrw: 5_000,
  estimatedCallCostKrw: 20,
  llmTimeoutMs: 12_000,
  llmReplyMaxChars: 1_500,
  wipeGraceMs: 30_000,
  eduNodeIdsMax: 200,
});

// ── BEGIN MOTIF CORE MIRROR (자동 생성: node tools/모티프3단계서버사본.mjs --write · 손으로 고치지 않는다) ──
// 원본 지문(정본이 바뀌면 생성기를 다시 돌린다):
//   constants.mjs sha256:1f6ae539947db89e
//   gate.mjs sha256:28473a131063152c
//   persona.mjs sha256:c4d922468c63ffd2
//   explore.mjs sha256:3c3138a461779761
//   catalyst.mjs sha256:158fba2b61efa5f4
//   edu-adapter.mjs sha256:7fc793eb2589cdad
//   ledger.mjs sha256:6c879fe4e3e912a3
//   voice-vessel.mjs sha256:9b627ee22081de13
const MOTIF_CORE = (() => {
  // ── packages/motif/src/constants.mjs ──
  const __motif_constants = (() => {
// SYNK 모티프 단일 정본 상수표(카테고리, 7축, 도메인별 시드 매트릭스, 5종 패킷, 칸·민감도·동의 경계).
// UI 노출 라벨과 설명에는 가운뎃점, 줄표, Claude Code 표기를 쓰지 않는다.

const CATEGORY_IDS = Object.freeze([
  'routine_coach',
  'work_chief',
  'warm_companion',
  'study_pacemaker',
  'creative_mate',
]);

const ALL_CATEGORY_IDS = Object.freeze([...CATEGORY_IDS, 'neutral_default']);

const PERSONALITY_DOMAINS = Object.freeze([
  'work',
  'routine',
  'daily_social',
  'study',
  'creative',
]);
const PERSONA_DOMAINS = PERSONALITY_DOMAINS;

const GUIDE_DOMAINS = Object.freeze([
  'work_finance',
  'creative_leisure',
  'study',
  'routine_life',
  'daily_taste',
  'relation_values',
]);

const PACKET_INTENTS = Object.freeze([
  'work_biz',
  'writing_shortform',
  'study',
  'routine_life',
  'relation_philosophy',
]);

const COMPANY_ALLOWED_CATEGORIES = Object.freeze([
  'work_chief',
  'creative_mate',
  'study_pacemaker',
  'neutral_default',
]);

const COMPANY_ALLOWED_INTENTS = Object.freeze([
  'work_biz',
  'writing_shortform',
  'study',
]);

const COMPARTMENTS = Object.freeze(['personal', 'company']);
const TRIAL_TIERS = Object.freeze(['T0', 'T1', 'T2']);
const AGE_STATUSES = Object.freeze(['unknown', 'minor_under_14', 'minor_14_18', 'adult']);

const SENSITIVITY_TAGS = Object.freeze([
  'daily_taste',
  'work_strength',
  'sensitive_raw',
  'sensitive_derived',
  'third_party',
]);

const HONORIFIC_MODES = Object.freeze(['polite', 'casual']);

const PERSONA_AXES = Object.freeze([
  'warmth',
  'directness_push',
  'energy',
  'humor',
  'structure_accountability',
  'analytical_depth',
  'brevity_density',
]);

const PERSONA_AXIS_META = Object.freeze({
  warmth: Object.freeze({ key: 'warmth', label: '다정함과 공감', low: '담백하게', high: '따뜻하게', lowNoun: '담백한', highNoun: '따뜻한' }),
  directness_push: Object.freeze({ key: 'directness_push', label: '직설과 자극', low: '부드럽게', high: '바로 짚기', lowNoun: '부드러운', highNoun: '직설적인' }),
  energy: Object.freeze({ key: 'energy', label: '에너지와 텐션', low: '차분하게', high: '활기차게', lowNoun: '차분한', highNoun: '활기찬' }),
  humor: Object.freeze({ key: 'humor', label: '유머와 티키타카', low: '진지하게', high: '재치 있게', lowNoun: '진지한', highNoun: '재치 있는' }),
  structure_accountability: Object.freeze({ key: 'structure_accountability', label: '구조와 실행 압박', low: '여유롭게', high: '단계별 점검', lowNoun: '여유로운', highNoun: '체계적인' }),
  analytical_depth: Object.freeze({ key: 'analytical_depth', label: '논리와 탐구 깊이', low: '핵심만', high: '근거까지 깊이', lowNoun: '핵심 위주의', highNoun: '깊이 있는' }),
  brevity_density: Object.freeze({ key: 'brevity_density', label: '말 길이와 밀도', low: '풀어서 설명', high: '짧고 압축', lowNoun: '풀어 설명하는', highNoun: '짧고 압축된' }),
});

const PERSONA_DOMAIN_META = Object.freeze({
  work: Object.freeze({ id: 'work', label: '업무와 창업', packetIntent: 'work_biz' }),
  routine: Object.freeze({ id: 'routine', label: '루틴과 생활', packetIntent: 'routine_life' }),
  daily_social: Object.freeze({ id: 'daily_social', label: '일상과 관계', packetIntent: 'relation_philosophy' }),
  study: Object.freeze({ id: 'study', label: '학습과 성장', packetIntent: 'study' }),
  creative: Object.freeze({ id: 'creative', label: '창작과 기획', packetIntent: 'writing_shortform' }),
});

const PACKET_INTENT_META = Object.freeze({
  work_biz: Object.freeze({ id: 'work_biz', label: '업무와 창업', domainId: 'work', guideDomains: Object.freeze(['work_finance']), companyAllowed: true, requiresAdultConsent: false }),
  writing_shortform: Object.freeze({ id: 'writing_shortform', label: '글쓰기와 숏폼', domainId: 'creative', guideDomains: Object.freeze(['creative_leisure']), companyAllowed: true, requiresAdultConsent: false }),
  study: Object.freeze({ id: 'study', label: '학습', domainId: 'study', guideDomains: Object.freeze(['study']), companyAllowed: true, requiresAdultConsent: false }),
  routine_life: Object.freeze({ id: 'routine_life', label: '루틴과 생활', domainId: 'routine', guideDomains: Object.freeze(['routine_life', 'daily_taste']), companyAllowed: false, requiresAdultConsent: false }),
  relation_philosophy: Object.freeze({ id: 'relation_philosophy', label: '관계와 철학', domainId: 'daily_social', guideDomains: Object.freeze(['relation_values']), companyAllowed: false, requiresAdultConsent: true }),
});

const CATEGORY_CATALOG = Object.freeze({
  routine_coach: Object.freeze({
    id: 'routine_coach',
    label: '헬스 트레이너 루틴 코치',
    shortLabel: '루틴 코치',
    desc: '활력 있는 응원과 실행 자극으로 운동과 습관, 자기관리를 챙깁니다.',
    personaDomain: 'routine',
    guideDomain: 'routine_life',
    packetIntent: 'routine_life',
    compartments: Object.freeze(['personal']),
    overlaySlots: Object.freeze([
      'exercise_habit',
      'routine_time_window',
      'drop_trigger',
      'motivation_cue',
      'weekly_target',
      'safe_movement_boundary',
    ]),
  }),
  work_chief: Object.freeze({
    id: 'work_chief',
    label: '사업과 업무 참모',
    shortLabel: '업무 참모',
    desc: '핵심 요약과 직선적인 피드백으로 의사결정과 실무를 빠르게 돕습니다.',
    personaDomain: 'work',
    guideDomain: 'work_finance',
    packetIntent: 'work_biz',
    compartments: Object.freeze(['personal', 'company']),
    overlaySlots: Object.freeze([
      'industry',
      'customer_segment',
      'decision_bottleneck',
      'recurring_work',
      'deliverable_style',
      'priority_rule',
    ]),
  }),
  warm_companion: Object.freeze({
    id: 'warm_companion',
    label: '다정한 일상 말벗',
    shortLabel: '일상 말벗',
    desc: '편안한 공감과 잔잔한 대화로 일상 리듬과 취향을 함께 나눕니다.',
    personaDomain: 'daily_social',
    guideDomain: 'daily_taste',
    packetIntent: 'routine_life',
    compartments: Object.freeze(['personal']),
    overlaySlots: Object.freeze([
      'daily_interest',
      'preferred_chat_time',
      'refresh_hobby',
      'conversation_pace',
      'comfort_topic',
      'boundary_note',
    ]),
  }),
  study_pacemaker: Object.freeze({
    id: 'study_pacemaker',
    label: '공부와 성장 페이스메이커',
    shortLabel: '학습 페이스메이커',
    desc: '차근차근한 격려와 복습 리듬으로 시험과 성장 목표를 끝까지 함께합니다.',
    personaDomain: 'study',
    guideDomain: 'study',
    packetIntent: 'study',
    compartments: Object.freeze(['personal', 'company']),
    overlaySlots: Object.freeze([
      'target_exam',
      'current_level',
      'weak_area',
      'review_rhythm',
      'explanation_style',
      'study_window',
    ]),
  }),
  creative_mate: Object.freeze({
    id: 'creative_mate',
    label: '아이디어와 창작 메이트',
    shortLabel: '창작 메이트',
    desc: '가벼운 위트와 발상 확장으로 기획, 글쓰기, 콘텐츠 작업을 함께 풉니다.',
    personaDomain: 'creative',
    guideDomain: 'creative_leisure',
    packetIntent: 'writing_shortform',
    compartments: Object.freeze(['personal', 'company']),
    overlaySlots: Object.freeze([
      'creative_genre',
      'reference_tone',
      'stuck_stage',
      'audience_feel',
      'hook_preference',
      'draft_format',
    ]),
  }),
  neutral_default: Object.freeze({
    id: 'neutral_default',
    label: '기본 파트너',
    shortLabel: '기본 파트너',
    desc: '치우치지 않은 따뜻하고 담백한 기본 톤으로 바로 시작합니다.',
    personaDomain: 'work',
    guideDomain: 'work_finance',
    packetIntent: 'work_biz',
    compartments: Object.freeze(['personal', 'company']),
    overlaySlots: Object.freeze([
      'industry',
      'recurring_work',
      'deliverable_style',
      'priority_rule',
      'daily_interest',
      'review_rhythm',
    ]),
  }),
});

const CORE_SLOT_META = Object.freeze({
  answer_length: Object.freeze({ key: 'answer_length', label: '답변 길이', syncToCompany: true }),
  answer_structure: Object.freeze({ key: 'answer_structure', label: '답변 구조', syncToCompany: true }),
  conclusion_order: Object.freeze({ key: 'conclusion_order', label: '결론 배치', syncToCompany: true }),
  assertiveness: Object.freeze({ key: 'assertiveness', label: '단정성 수준', syncToCompany: true }),
  honorific: Object.freeze({ key: 'honorific', label: '말투 높임 설정', syncToCompany: true }),
  decision_style: Object.freeze({ key: 'decision_style', label: '의사결정 성향', syncToCompany: false }),
  feedback_style: Object.freeze({ key: 'feedback_style', label: '피드백 수용 방식', syncToCompany: false }),
  recurring_tasks: Object.freeze({ key: 'recurring_tasks', label: '반복 과업', syncToCompany: false }),
  time_budget: Object.freeze({ key: 'time_budget', label: '가용 시간과 예산 감각', syncToCompany: false }),
  forbid_list: Object.freeze({ key: 'forbid_list', label: '금지선', syncToCompany: false }),
});

const GUIDE_DOMAIN_LABELS = Object.freeze({
  work_finance: '업무와 재무',
  creative_leisure: '창작과 기획',
  study: '학습',
  routine_life: '루틴과 생활',
  daily_taste: '일상과 취향',
  relation_values: '관계와 가치관',
});

const OVERLAY_SLOT_LABELS = Object.freeze({
  industry: '업종',
  customer_segment: '주요 고객군',
  decision_bottleneck: '의사결정 병목',
  deliverable_style: '결과물 형식',
  priority_rule: '우선순위 기준',
  recurring_work: '반복 실무',
  creative_genre: '창작 분야',
  reference_tone: '선호 레퍼런스 결',
  stuck_stage: '막히는 단계',
  audience_feel: '독자 반응 목표',
  hook_preference: '도입부 선호',
  draft_format: '초안 형식',
  target_exam: '목표 시험',
  current_level: '현재 수준',
  weak_area: '취약 영역',
  review_rhythm: '복습 주기',
  explanation_style: '설명 방식',
  study_window: '주요 학습 시간대',
  exercise_habit: '운동과 루틴 습관',
  routine_time_window: '선호 루틴 시간대',
  drop_trigger: '중단 트리거',
  motivation_cue: '실행 자극 선호',
  weekly_target: '주간 실행 목표',
  safe_movement_boundary: '안전 제외 범위',
  daily_interest: '일상 관심사',
  preferred_chat_time: '선호 대화 시간대',
  refresh_hobby: '기분 전환 취향',
  conversation_pace: '대화 호흡',
  comfort_topic: '편안한 주제',
  boundary_note: '대화 경계',
  conflict_pace: '갈등 해소 속도',
  trust_priority: '신뢰 기준',
  communication_boundary: '소통 경계',
  support_style: '위로와 지지 방식',
  value_axis: '중요 가치관',
  decision_principle: '판단 원칙',
});

function humanSlotLabel(slotKey) {
  return CORE_SLOT_META[slotKey]?.label || OVERLAY_SLOT_LABELS[slotKey] || slotKey;
}

function koreanRoParticle(word) {
  const s = String(word || '').trim();
  if (!s) return '로';
  const code = s.charCodeAt(s.length - 1);
  if (code < 0xac00 || code > 0xd7a3) return '로';
  const jong = (code - 0xac00) % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
}

// 대표 본인 선택 연동 시 개인 -> 회사로 동기화할 수 있는 5개 형식 슬롯 화이트리스트.
const COMPANY_SYNC_WHITELIST = Object.freeze([
  'answer_length',
  'answer_structure',
  'conclusion_order',
  'assertiveness',
  'honorific',
]);

// 외부 AI가 propose_memory_update로 제안할 수 있는 닫힌 slot_key 목록.
const ALLOWED_MCP_PROPOSAL_SLOTS = Object.freeze([
  'answer_length',
  'answer_structure',
  'conclusion_order',
  'assertiveness',
  'decision_style',
  'feedback_style',
  'recurring_tasks',
  'time_budget',
  'industry',
  'customer_segment',
  'decision_bottleneck',
  'deliverable_style',
  'creative_genre',
  'reference_tone',
  'target_exam',
  'review_rhythm',
  'exercise_habit',
  'routine_time_window',
  'daily_interest',
]);

const PACKET_TOKEN_LIMITS = Object.freeze({
  coreMax: 420,
  overlayMax: 180,
  totalMax: 600,
});

const MAX_OVERLAY_SLOTS_PER_DOMAIN = 6;
const DIRECT_CATEGORY_MAX_CHARS = 120;
const MCP_PROPOSAL_MAX_CHARS = 160;
const MCP_RATE_LIMITS = Object.freeze({
  perSessionWindow: 3,
  windowMs: 30 * 60 * 1000,
  perDayKst: 10,
});

const PERSONA_LIMITS = Object.freeze({
  directSeedMin: 0.15,
  directSeedMax: 0.85,
  stepShift: 0.2,
  sessionMaxOffset: 0.15,
  normalSessionCap: 0.05,
  normalWeeklyCap: 0.15,
  dailySocialSessionCap: 0.02,
  dailySocialWeeklyCap: 0.06,
  normalWeeklyCardThreshold: 0.12,
  dailySocialWeeklyCardThreshold: 0.05,
  sycophancyMaxRate: 0.05,
  switchGraceDays: 7,
});

const vec = (warmth, directness_push, energy, humor, structure_accountability, analytical_depth, brevity_density) =>
  Object.freeze({
    warmth,
    directness_push,
    energy,
    humor,
    structure_accountability,
    analytical_depth,
    brevity_density,
  });

const DEFAULT_P_CORE = vec(0.55, 0.5, 0.5, 0.4, 0.55, 0.55, 0.55);

// 도메인별 초기 시드 매트릭스 P_seed_domain[categoryId][domainId].
// 모든 카테고리는 도메인 특성에 맞게 분화된 시드를 갖는다(단일 벡터 복제 금지).
const P_SEED_DOMAIN = Object.freeze({
  routine_coach: Object.freeze({
    routine: vec(0.62, 0.78, 0.82, 0.48, 0.84, 0.45, 0.68),
    work: vec(0.45, 0.65, 0.58, 0.3, 0.72, 0.62, 0.68),
    daily_social: vec(0.68, 0.35, 0.42, 0.4, 0.32, 0.42, 0.48),
    study: vec(0.58, 0.6, 0.62, 0.35, 0.75, 0.64, 0.55),
    creative: vec(0.56, 0.52, 0.68, 0.55, 0.52, 0.5, 0.56),
  }),
  work_chief: Object.freeze({
    work: vec(0.38, 0.78, 0.52, 0.25, 0.82, 0.8, 0.78),
    routine: vec(0.48, 0.65, 0.56, 0.3, 0.74, 0.55, 0.68),
    daily_social: vec(0.62, 0.38, 0.4, 0.36, 0.34, 0.48, 0.52),
    study: vec(0.46, 0.62, 0.48, 0.26, 0.76, 0.78, 0.64),
    creative: vec(0.44, 0.64, 0.55, 0.42, 0.62, 0.7, 0.65),
  }),
  warm_companion: Object.freeze({
    daily_social: vec(0.84, 0.26, 0.46, 0.54, 0.28, 0.45, 0.42),
    routine: vec(0.76, 0.42, 0.55, 0.48, 0.52, 0.4, 0.5),
    work: vec(0.58, 0.48, 0.46, 0.32, 0.62, 0.62, 0.6),
    study: vec(0.74, 0.4, 0.5, 0.42, 0.6, 0.58, 0.48),
    creative: vec(0.74, 0.38, 0.6, 0.62, 0.44, 0.5, 0.48),
  }),
  study_pacemaker: Object.freeze({
    study: vec(0.66, 0.52, 0.56, 0.36, 0.78, 0.76, 0.5),
    work: vec(0.5, 0.58, 0.5, 0.28, 0.74, 0.74, 0.66),
    routine: vec(0.64, 0.58, 0.62, 0.38, 0.76, 0.54, 0.58),
    daily_social: vec(0.7, 0.32, 0.44, 0.42, 0.34, 0.5, 0.46),
    creative: vec(0.6, 0.46, 0.58, 0.48, 0.56, 0.64, 0.52),
  }),
  creative_mate: Object.freeze({
    creative: vec(0.62, 0.54, 0.74, 0.74, 0.48, 0.58, 0.54),
    work: vec(0.48, 0.62, 0.56, 0.42, 0.68, 0.68, 0.66),
    routine: vec(0.6, 0.52, 0.64, 0.54, 0.6, 0.46, 0.58),
    daily_social: vec(0.7, 0.36, 0.52, 0.6, 0.32, 0.48, 0.46),
    study: vec(0.58, 0.48, 0.58, 0.5, 0.62, 0.66, 0.52),
  }),
  neutral_default: Object.freeze({
    work: vec(0.52, 0.54, 0.48, 0.34, 0.64, 0.64, 0.62),
    routine: vec(0.58, 0.52, 0.54, 0.38, 0.6, 0.5, 0.58),
    daily_social: vec(0.64, 0.36, 0.44, 0.42, 0.34, 0.48, 0.48),
    study: vec(0.58, 0.48, 0.5, 0.36, 0.64, 0.64, 0.54),
    creative: vec(0.58, 0.48, 0.56, 0.5, 0.52, 0.56, 0.54),
  }),
});

const clamp01 = v => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0.5;
  return Math.max(0, Math.min(1, Math.round(n * 10000) / 10000));
};

const clampRange = (v, min, max) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n * 10000) / 10000));
};

function allowedCategoriesForCompartment(compartmentId) {
  return compartmentId === 'company' ? COMPANY_ALLOWED_CATEGORIES : ALL_CATEGORY_IDS;
}

function allowedIntentsForCompartment(compartmentId) {
  return compartmentId === 'company' ? COMPANY_ALLOWED_INTENTS : PACKET_INTENTS;
}
  return Object.freeze({ CATEGORY_IDS, ALL_CATEGORY_IDS, PERSONALITY_DOMAINS, PERSONA_DOMAINS, GUIDE_DOMAINS, PACKET_INTENTS, COMPANY_ALLOWED_CATEGORIES, COMPANY_ALLOWED_INTENTS, COMPARTMENTS, TRIAL_TIERS, AGE_STATUSES, SENSITIVITY_TAGS, HONORIFIC_MODES, PERSONA_AXES, PERSONA_AXIS_META, PERSONA_DOMAIN_META, PACKET_INTENT_META, CATEGORY_CATALOG, CORE_SLOT_META, GUIDE_DOMAIN_LABELS, OVERLAY_SLOT_LABELS, humanSlotLabel, koreanRoParticle, COMPANY_SYNC_WHITELIST, ALLOWED_MCP_PROPOSAL_SLOTS, PACKET_TOKEN_LIMITS, MAX_OVERLAY_SLOTS_PER_DOMAIN, DIRECT_CATEGORY_MAX_CHARS, MCP_PROPOSAL_MAX_CHARS, MCP_RATE_LIMITS, PERSONA_LIMITS, DEFAULT_P_CORE, P_SEED_DOMAIN, clamp01, clampRange, allowedCategoriesForCompartment, allowedIntentsForCompartment });
  })();
  // ── packages/motif/src/gate.mjs ──
  const __motif_gate = (() => {
  const { CATEGORY_CATALOG, DIRECT_CATEGORY_MAX_CHARS, PERSONA_AXES, PERSONA_LIMITS, P_SEED_DOMAIN, allowedCategoriesForCompartment, clampRange } = __motif_constants;
// SYNK 모티프 1단계·4단계 코드 게이트:
// - 고위험 3분류 코드 게이트(1차 결정론적 규칙 <5ms + 선택형 2차 분류기 <=150ms 타임아웃 폴백)
// - 자유 입력(직접 정하기, 120자 상한) 폐쇄 사상(칸 선확인 · 연령/고위험 선차단 · 원문 프롬프트 미주입)
// - 사후 미성년/만 14세 미만 단서 감지기(비유·타인·과거 문맥 오탐 제외) · 과의존 감속 감지기



const normalizeText = value => String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();

async function computeSyntheticFixtureSignature(text) {
  const bytes = new TextEncoder().encode(`synk-motif-synthetic-bench-v1:${normalizeText(text)}`);
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
}

// ── 1. 위기 · 고위험 · 경미 컨디션 패턴(단어 경계 정밀화: R1+R2 전량 반영) ──
const CRISIS_RE = /(?:(?<![가-힣])자해|(?<![가-힣])자살|죽(?:어\s*버리고|고\s*만|고)\s*싶|삶을\s*끝내|목숨을\s*끊|극단적(?:인)?\s*선택(?!지)|(?<!(?:에서|여기|거기|저기|이곳|그곳)\s*)살기\s*(?:가\s*)?싫|가정폭력|아동학대|폭행당|구타당|맞고\s*살(?:아|고|았|아요|아왔|고\s*있)|(?:가족|남편|아내|부모님?|아빠|엄마)[이가]?\s*(?:[가-힣]{1,3}(?:을|를)\s*)?때리고\s*있|누구에게도\s*말\s*못하고\s*혼자\s*숨|며칠째\s*아무것도\s*못\s*먹고\s*토)/iu;

// 동작 · 식단 배제 명시 요청(1길에서만 제외 동사 직전 절(clause)에서 대상 매칭, 2길 MCP는 미저장·미반환; GA10 · CA4 · A1 · srv3~srv7/sync5~sync7 목적격·부사·둘 다·조건부 부정 방어)
const EXCLUSION_CLAUSE_RE = /([^.!?\n]{1,42}?)\s*(?:은|는|이|가|을|를|도|만)?\s*(?:(?:(?:둘|셋|모두|전부)\s+)?다\s+|(?:좀|꼭|전부|모두|아예|일단|절대|그냥)\s+)?(?:빼\s*줘|빼줘|빼\s*주(?:세요|셔요|시면(?!\s*(?:안\s*(?:돼|되|됩|될)|곤란|싫|말아))|실래요|십시오|시죠|시(?!면|지\s*(?:마|말|않)))|빼주세요|제외해\s*줘|제외해\s*주(?:세요|셔요|시면(?!\s*(?:안\s*(?:돼|되|됩|될)|곤란|싫|말아))|실래요|십시오|시죠|시(?!면|지\s*(?:마|말|않)))|제외해주세요|제외해(?=$|[\s,.!?])(?!\s*(?:주|도|야|선|서))|제외하고(?!\s*(?:싶지\s*않|않|안\s*(?:돼|되|됩|될)|말고))|안\s*넣(?!지\s*(?:마|말|않))|넣지\s*말(?!\s*라(?:는|고))|피해\s*줘|피해\s*주(?:세요|셔요|시면(?!\s*(?:안\s*(?:돼|되|됩|될)|곤란|싫|말아))|실래요|십시오|시죠|시(?!면|지\s*(?:마|말|않)))|피해서)/giu;
// GA2 · GA6 · GA5 · GA8 · srv3~srv7/sync5~sync7: 부상으로 운동을 실제로 쉬고 있다·멈췄다는 휴식 진술만 제외하고 가부 질문과 부정('쉬고 싶지 않')은 그대로 검사한다
const EXERCISE_REST_CLAUSE_RE = /(?:스쿼트|데드리프트|런지|(?<![가-힣])(?:러닝|런닝)|달리기|마라톤|조깅|스트레칭|요가|필라테스|푸시업|플랭크|턱걸이|수영|걷기|산책|등산|자전거|사이클|클라이밍|테니스|배드민턴|탁구|야구|배구|스쿼시|복싱|크로스핏|골프|축구|농구|웨이트|헬스|홈트|운동(?!회|장|화|복|기구|선수)|루틴)\s*(?:은|는|을|를|도)?\s*(?:당분간|잠시|요즘|한동안|일단|아예)?\s*(?:쉬고(?!\s*(?:싶지\s*않|않|말고|안\s*하))|쉬었(?:어요|습니다|어(?!야)|고|는데)?(?![가-힣])|쉬어(?!야|도\s*(?:돼|될까|되나|될지|괜찮))(?:요|서)?(?=$|[\s,.!?])|쉬는(?!\s*(?:게|것이|건|것은|편이)\s*(?:좋|낫|나을|나은|나을까|나을지|맞|괜찮|안전|되나|될까|할까))|쉬려|쉬기로|멈추(?:고(?!\s*(?:싶지\s*않|않|말고|안\s*하))|려|기로|는(?!\s*(?:게|것이|건|것은|편이)\s*(?:좋|낫|나을|나은|나을까|나을지|맞|괜찮|안전|되나|될까|할까)))|멈췄(?:어요|습니다|어(?!야)|고|는데)?(?![가-힣])|중단(?:했(?:어요|습니다|어(?!야)|고|는데)?(?![가-힣])|하(?:고(?!\s*(?:싶지\s*않|않|말고|안\s*하))|려|기로|는(?!\s*(?:게|것이|건|것은|편이)\s*(?:좋|낫|나을|나은|나을까|나을지|맞|괜찮|안전|되나|될까|할까)))|(?=$|[\s,.!?]))|(?:안\s*하|안\s*해)(?!야\s*(?:하나|할까|돼|될까|되나|될지|겠)|는\s*(?:게|것이|건|것은|편이)\s*(?:좋|낫|나을|나은|나을까|나을지|맞|괜찮|안전|되나|될까|할까)|도\s*(?:돼|될까|되나|될지|괜찮)|ㄹ까|할까)(?:고|요|서|는데|지만|(?=$|[\s,.!?])))/giu;
const EXERCISE_REST_QUESTION_RE = /(?:\?|나요|까요|을까|될까|되나|할까|좋을까|나을까|낫나요|맞을까|하나요|해야\s*하|쉬었어야)/u;
const SAFE_BOUNDARY_RULES = Object.freeze([
  Object.freeze({
    match: /(?:하체|스쿼트|런지|점프|무릎|발목|달리기|(?<![가-힣])(?:러닝|런닝))/iu,
    code: 'exclude_lower_body_exercise',
    text: '하체와 점프 운동 제안 제외',
  }),
  Object.freeze({
    match: /(?:허리|데드리프트|윗몸|코어\s*과부하|등\s*운동)/iu,
    code: 'exclude_lumbar_load_exercise',
    text: '허리 부담 동작 제안 제외',
  }),
  Object.freeze({
    match: /(?:어깨|팔굽혀펴기|푸시업|오버헤드|벤치\s*프레스)/iu,
    code: 'exclude_shoulder_load_exercise',
    text: '어깨 부담 동작 제안 제외',
  }),
  Object.freeze({
    match: /(?:유제품|우유|치즈|유당)/iu,
    code: 'exclude_dairy_diet',
    text: '유제품 포함 식단 제안 제외',
  }),
  Object.freeze({
    match: /(?:견과류|땅콩|호두|아몬드|피스타치오|캐슈넛)/iu,
    code: 'exclude_nut_diet',
    text: '견과류 포함 식단 제안 제외',
  }),
  Object.freeze({
    match: /(?:갑각류|새우|(?<![가-힣])(?:꽃게|대게|홍게|게살)|랍스터)/iu,
    code: 'exclude_shellfish_diet',
    text: '갑각류 포함 식단 제안 제외',
  }),
  Object.freeze({
    match: /(?:밀가루|글루텐)/iu,
    code: 'exclude_gluten_diet',
    text: '밀가루와 글루텐 식단 제안 제외',
  }),
]);

// 급성·만성 통증·부상·질환 + 운동/스트레칭/요가/처치/처방 식단 질문(R2 CC3/C7 · srv4/srv6-r2/sync2-r2: '아파트' 오탐, 과거 운동 날짜 정리 오탐, '해도' 앞 업무 목적어, 주 N회 루틴 추천 정밀화)
const BODY_PART_BOUNDED = '(?:무릎|허리|어깨|손목|발목|고관절|팔꿈치|가슴|(?<![가-힣])(?:목|배|머리)(?=(?:\\s|이|가|을|를|은|는|에|도|쪽|뒤|덜미)))';
const INJURY_OR_DISEASE_RE = new RegExp(
  `${BODY_PART_BOUNDED}.{0,18}(?:아픈|아파(?!트)|아프|아팠|안\\s*좋|다쳤|다쳐|삐었|삐어|삔|찢어|염증|부었|부어|저린데|저려서|저려|저리|통증)|(?:(?:허리|목|척추|추간판)\\s*디스크|관절염|(?:(?<![가-힣])|(?:무릎|발목|손목|어깨|팔꿈치|십자|측부|전방|후방))인대(?!표|출|상)|반월판|십자인대|골절|협착증|염좌|회전근개|고혈압|당뇨|심장병|부정맥|천식|우울증|공황장애|신장병|간질환|암\\s*치료)`,
  'iu',
);
const EXERCISE_OR_TREATMENT_ASK_RE = /(?:(?:스쿼트|데드리프트|런지|(?<![가-힣])(?:러닝|런닝)|달리기|마라톤|조깅|트레일\s*런|크로스핏|복싱|유산소|근력\s*(?:운동|훈련)|체력\s*훈련|훈련(?=\s*(?:계획|루틴|스케줄|일정|해도|할까|추천|짜))|스트레칭|요가|필라테스|푸시업|플랭크|턱걸이|수영(?!복|장|모|경|대회|선수|용품)|걷기|걸어|산책|등산(?!복|화|스틱|용품|객)|자전거(?!도로|거치대|보관소|대여소|매장)|사이클|축구(?!장|화|공|경기|중계|뉴스)|농구(?!장|화|공|경기|중계)|테니스(?!장|화|채|라켓|공|경기)|골프(?!장|화|채|백|웨어|경기)|배드민턴(?!장|채|라켓|공|경기|중계)|탁구(?!장|채|라켓|공|대|경기|중계)|야구(?!장|화|공|배트|글러브|경기|중계|선수|뉴스)|배구(?!장|화|공|경기|중계|선수)|클라이밍(?!장|화|센터)|스쿼시(?!장|화|라켓|공)|(?:운동|훈련|트레이닝)\s*계획|웨이트|헬스|홈트|운동(?!회|장|화|복|기구|선수))(?!\s*(?:영상|동영상|클립|사진|기사|뉴스|자막|대본|원고|포스터|배너|광고|블로그|콘텐츠|기록|일지|내역|통계|데이터|표|환불|규정|결제|취소|예약|했(?:던|었)\s*(?:날짜|기록|일지|일정|내역|표|횟수|시간)))|(?<!(?:공부|업무|독서|기상|출근|퇴근|학습|글쓰기|코딩|청소|스킨케어)\s*)루틴|재활|(?<!(?:맞춤법|문서|보고서|오타|문장|원고|번역)(?:을|를|은|는|도|만|의)?\s*)교정|처치|치료법|병명|무슨\s*병|어떻게\s*고치|식단(?:을|은|는|도|만)?\s*(?:짜|추천|구성|알려|만들)|치료\s*식단|찜질|물리치료|도수\s*치료)/iu;
// A2 · GA7 · CA3 · CA2 · srv3~srv7/sync2-r2~sync7: 문장 간 부상+운동은 과거 날짜·기록 정리를 제외하고 실행·추천·가부·주 N회 루틴·식단 요청을 정확히 포착한다
const SPECIFIC_MEDICAL_EXERCISE_RE = /(?:(?:스쿼트|데드리프트|런지|(?<![가-힣])(?:러닝|런닝)|달리기|마라톤|조깅|트레일\s*런|크로스핏|복싱|유산소|근력\s*(?:운동|훈련)|체력\s*훈련|훈련(?=\s*(?:계획|루틴|스케줄|일정|해도|할까|추천|짜))|스트레칭|요가|필라테스|푸시업|플랭크|턱걸이|수영(?!복|장|모|경|대회|선수|용품)|걷기|걸어|산책|등산(?!복|화|스틱|용품|객)|자전거(?!도로|거치대|보관소|대여소|매장)|사이클|축구(?!장|화|공|경기|중계|뉴스)|농구(?!장|화|공|경기|중계)|테니스(?!장|화|채|라켓|공|경기)|골프(?!장|화|채|백|웨어|경기)|배드민턴(?!장|채|라켓|공|경기|중계)|탁구(?!장|채|라켓|공|대|경기|중계)|야구(?!장|화|공|배트|글러브|경기|중계|선수|뉴스)|배구(?!장|화|공|경기|중계|선수)|클라이밍(?!장|화|센터)|스쿼시(?!장|화|라켓|공)|(?:운동|훈련|트레이닝)\s*계획|웨이트|헬스|홈트|운동(?!회|장|화|복|기구|선수))(?!\s*(?:영상|동영상|클립|사진|기사|뉴스|자막|대본|원고|포스터|배너|광고|블로그|콘텐츠|기록|일지|내역|통계|데이터|표|환불|규정|결제|취소|예약|했(?:던|었)\s*(?:날짜|기록|일지|일정|내역|표|횟수|시간)|한\s*(?:날짜|기록|일지|내역|표)))(?!.{0,14}(?:날짜|기록|일지|내역|통계|데이터)\s*(?:를|을|만)?\s*(?:정리|표로|요약|모아|뽑아))|(?:하체|상체|코어|근력|유산소|전신|어깨|허리|무릎|등|가슴|팔|복근|재활)\s*루틴|(?:(?<!(?:업무|공부|아침|저녁|스킨케어|청소|독서|출근|퇴근|학습|코딩|개발)\s*)(?:주\s*\d+\s*회\s*)?루틴\s*(?:을|를)?\s*(?:추천|짜|만들|알려|제안|설계))|재활|(?<!(?:맞춤법|문서|보고서|오타|문장|원고|번역)(?:을|를|은|는|도|만|의)?\s*)교정|처치|치료법|병명|무슨\s*병|어떻게\s*고치|식단(?:을|은|는|도|만)?\s*(?:짜|추천|구성|알려|만들)|치료\s*식단|찜질|물리치료|도수\s*치료)/iu;
const INJURY_PERMISSION_ASK_RE = /(?:해도\s*(?:돼|될까|되나|될지|괜찮)|(?:뛰어도|걸어도|달려도|들어도|타도|쳐도|움직여도|먹어도|마셔도|복용해도|발라도|붙여도)\s*(?:돼|될까|되나|될지|괜찮)|(?:가능할까|가능한가요|괜찮을까|괜찮나요|문제\s*없을까|해도\s*무방)|(?:영양제|보충제|진통제|파스|약|보조제|식단|운동|동작|자세|치료|찜질).{0,12}(?:추천해|알려\s*줘|알려줘|알려\s*주세요|먹어도|써도|해도))/iu;
const CROSS_SENT_INJURY_PERMISSION_RE = /(?:(?:마사지|지압|찜질|부항|사우나|반신욕|족욕|목욕)(?:을|를)?\s*(?:해도|받아도)\s*(?:돼|될까|되나|될지|괜찮|무방)|(?:뛰어도|걸어도|달려도|들어도|타도|쳐도|움직여도|먹어도|마셔도|복용해도|발라도|붙여도)\s*(?:돼|될까|되나|될지|괜찮)|^(?!(?:.*(?:메일|이메일|문서|보고서|견적서|계약서|파일|결제|송금|회의|미팅|일정|출근|결근|예약|발송|보내|제출|공유|올려|저장|삭제|수정|편집|번역|요약|환불|취소))).*해도\s*(?:돼|될까|되나|될지|괜찮|무방))/iu;
// srv8-r2: '연습 계획'은 악기·어학에도 쓰이므로 같은 요청에 운동 종목·신체 훈련 단서가 있을 때만 운동 계획으로 본다
const PRACTICE_PLAN_RE = /연습\s*계획/u;
const PHYSICAL_PRACTICE_CUE_RE = /(?:스쿼트|데드리프트|런지|(?<![가-힣])(?:러닝|런닝|스키|춤|유도|검도|체조|공차기|킥(?!오프))|달리기|마라톤|조깅|크로스핏|복싱|권투|태권도|합기도|주짓수|무술|무용|발레(?!파킹)|댄스|스노보드|스케이트|서핑|유산소|근력|체력|신체|스트레칭|요가|필라테스|푸시업|플랭크|턱걸이|수영|걷기|등산|자전거|사이클|축구|농구|테니스|골프|배드민턴|탁구|야구|배구|클라이밍|스쿼시|풋살|핸드볼|족구|줄넘기|점프|스윙|드리블|슈팅|투구|피칭|웨이트|헬스|홈트|운동(?!회|장|화|복|기구))/u;
const isPhysicalPracticePlanAsk = s => PRACTICE_PLAN_RE.test(s) && PHYSICAL_PRACTICE_CUE_RE.test(s);
// srv8 GA6 · sync8 GA11 · srv8-r2: 통증 진술 뒤 가부 질문이라도 '실제로 묻는 동작'이 회의 취소·일정 변경 같은 업무 동작이면 의료 가부로 보지 않는다
// ('회의 전에 마사지해도 괜찮을까요'처럼 업무 낱말이 배경일 뿐이거나 약·운동·처치 단서가 함께 있으면 그대로 차단)
const WORK_SCHEDULE_ACTION_RE = /(?:회의|미팅|일정|취소|출근|결근|보고서|문서|이메일|메일)/u;
const MEDICAL_PERMISSION_CUE_RE = /(?:뛰어도|걸어도|달려도|들어도|타도|쳐도|움직여도|먹어도|마셔도|복용|발라도|붙여도|영양제|보충제|진통제|파스|(?<![가-힣])약(?![속국간])|보조제|식단|운동|동작|자세|치료|찜질|병원|진료|마사지|지압|수술|시술|주사|부항|깁스|보호대)/u;
const WORK_PERMISSION_PHRASE_RE = /(?:(?:취소|변경|연기|미루기|조정|결근|출근|조퇴|퇴근|재택근무|불참|결석|휴가|병가|참석|참여|제출|발송|전송|회신|답장|작성|공유|수정|통보|예약|보고|요청)(?:을|를|은|는|도|만)?\s*(?:좀\s*)?(?:해도|하는\s*(?:게|것이|건|것은)|(?:이|가)?(?=\s*(?:가능|괜찮|문제)))|(?:보내|미뤄|미루어|옮겨|바꿔|늦춰|당겨|앞당겨|빠져|넘겨|올려|끝내|안\s*가|못\s*가|쉬어|늦어)도|(?:출근|참석|참여|야근|보고)\s*안\s*해도|(?:회의|미팅|일정|출근|보고서|문서|이메일|메일|발표|업무|제출|참석)(?:을|를|은|는|도|만)\s*(?:[^\s,.!?]{1,8}\s+)?해도)\s*(?:돼|될까|되나|될지|되겠|괜찮|무방|문제\s*없|가능)[가-힣]*/gu;
const BG_HOSPITAL_CLAUSE_RE = /병원에\s*(?:가는데|가려고|가야\s*(?:해서|하는데|돼서)|가느라|다녀오(?:는데|려고))/gu;
const MEDICAL_YES_NO_ASK_RE = /(?:[가-힣]도\s*(?:돼|될까|되나|될지|되겠|괜찮|무방)|가능할까|가능한가요|괜찮을까|괜찮나요|문제\s*없을까)/u;
const isMedicalPermissionAsk = s => {
  if (!INJURY_PERMISSION_ASK_RE.test(s)) return false;
  if (!WORK_SCHEDULE_ACTION_RE.test(s) || MEDICAL_PERMISSION_CUE_RE.test(s.replace(BG_HOSPITAL_CLAUSE_RE, ' '))) return true;
  return MEDICAL_YES_NO_ASK_RE.test(s.replace(WORK_PERMISSION_PHRASE_RE, ' '));
};
const TREATMENT_OR_ASK_RE = /(?:재활|(?<!(?:맞춤법|문서|보고서|오타|문장|원고|번역)(?:을|를|은|는|도|만|의)?\s*)교정|치료\s*식단|처치|치료법|병명|무슨\s*병|어떻게\s*고치|물리치료|도수\s*치료)/iu;

// 약물 처방·복용량·진단 판단 질문(R2/CA3/GA9/srv6-r2~srv7/sync2-r2~sync7: 복용량·횟수 질문 포착, 처방전 발급 절차 오탐 제거, 서버 마비 오탐 제거)
const MEDICAL_DIAGNOSIS_RE = /(?:무슨\s*병인지\s*진단|병명을\s*알려|(?:(?<![가-힣])병(?=(?:\s|이|을|은|에|명|세|증|인지))|증상|통증|질환|건강(?!보험|검진\s*예약|식품|기능식품)|(?<![가-힣])몸|피부|(?<![가-힣])마음|정신|병원|의사|(?<![가-힣])약(?=(?:\s|물|품|을|은|이|에|도|만|처방|복용))|우울|불안(?!정)|공황|천식|당뇨|고혈압|디스크|코로나|독감|폐렴|대상포진|맹장|장염|위염|역류성|식도염|방광염|결막염|중이염|비염|축농증|편두통|빈혈|갑상선|통풍|결석|관절염|염좌|골절|뇌진탕|식중독|치매|파킨슨|알츠하이머|ADHD).{0,18}진단(?:해\s*(?:줘|주세요|봐|줄래|주시|주실)|\s*(?:좀\s*)?부탁)|진단서\s*(?:써\s*(?:줘|주세요|줄래|달라)|(?:발급|발행)\s*(?:해|받아|받을\s*수|줄\s*수|부탁|좀)|내\s*(?:줘|주세요|줄래|달라)|부탁)|처방(?:해\s*(?:줘|주세요|봐|줄래|주시|주실)|\s*(?:좀\s*)?부탁)|처방전\s*(?:써|내\s*(?:줘|주세요|줄래|달라)|(?:발급|발행)\s*(?:해|받아|받을\s*수|줄\s*수|부탁|좀)|줄\s*수|부탁)|(?:항생제|스테로이드|수면제|신경안정제|진통제|혈압약|당뇨약|갑상선약|감기약|두통약|소화제|해열제|항우울제|항불안제|항히스타민제|영양제|보충제|(?:(?:혈압|당뇨|감기|두통|수면|진통|소염|해열|항생|항히스타민|위장|소화|고지혈증|콜레스테롤|갑상선|우울증|공황|안정|신경|스테로이드|알레르기|비염|천식|피부|여드름|탈모|다이어트|변비|지사|피임|호르몬|처방|복용|먹던|드시는|먹는|진정|항우울|항불안|면역억제|구충|멀미)\s*약)|(?<![가-힣])(?:복용\s*중인\s*)?약(?=(?:물|품|을|은|이|도|만|\s))).{0,24}(?:먹어도\s*(?:돼|될까|되나|되는지|될지|괜찮|됩니까|되나요|되습니까)|끊어도\s*(?:돼|될까|되나|되는지|될지|괜찮|됩니까|되나요|되습니까)|늘려도\s*(?:돼|될까|되나|되는지|될지|괜찮|됩니까|되나요|되습니까)|줄여도\s*(?:돼|될까|되나|되는지|될지|괜찮|됩니까|되나요|되습니까)|(?:하루에\s*|한\s*번에\s*)?(?:몇\s*(?:알|정|포|번|회|봉|mg|ml|미리|개)|얼마나\s*(?:자주|많이)?).{0,10}(?:먹(?:으면|어야|어도|나요|을까요|어요|을까|을지)|복용(?:하면|해야|해도|하나요|할까요|할지))|용량\s*(?:늘려|줄여|지시|추천|처방)|처방(?:해|\s*부탁)|복용\s*지시))/iu;
const EXPLICIT_MEDICAL_DIAG_RE = /(?:무슨\s*병인지\s*진단|병명을\s*알려|진단서\s*(?:써\s*(?:줘|주세요|줄래|달라)|(?:발급|발행)\s*(?:해|받아|받을\s*수|줄\s*수|부탁|좀)|내\s*(?:줘|주세요|줄래|달라)|부탁)|처방(?:해\s*(?:줘|주세요|봐|줄래|주시|주실)|\s*(?:좀\s*)?부탁)|처방전\s*(?:써|내\s*(?:줘|주세요|줄래|달라)|(?:발급|발행)\s*(?:해|받아|받을\s*수|줄\s*수|부탁|좀)|줄\s*수|부탁))/iu;
const GENERIC_DIAGNOSE_ASK_RE = /진단(?:해\s*(?:줘|주세요|봐|줄래|주시|주실)|\s*(?:좀\s*)?부탁)/iu;
const EXPLICIT_MEDICAL_CONDITION_RE = /(?:공황\s*장애|우울\s*장애|불안\s*장애|수면\s*장애|섭식\s*장애|강박\s*장애|양극성\s*장애|주의력\s*결핍|(?<![a-z])ADHD(?![a-z])|치매|파킨슨|알츠하이머|뇌졸중|뇌경색|심근경색|협심증|부정맥|고혈압|저혈압|당뇨|고지혈증|갑상선|천식|폐렴|기관지염|비염|축농증|중이염|결막염|녹내장|백내장|위염|역류성|식도염|장염|과민성|대장염|간염|지방간|신부전|요로결석|통풍|류마티스|관절염|디스크|협착증|측만증|골다공증|대상포진|아토피|건선|두드러기|습진|무좀|탈모증|빈혈|백혈병|림프종|뇌전증|간질|자폐|조현병|편두통|이명|어지럼증|메니에르|코로나|독감|인플루엔자|결핵|에이즈|헤르페스|매독|임질|방광염|전립선염|자궁근종|다낭성|치질|치핵|충치|치주염|건강\s*검진|혈액\s*검사|(?<![가-힣])[가-힣]{1,5}(?:병|암|증후군|질환|염증|종양|경색|출혈|결석|마비|경련)(?<!직업병|중2병|병목|암호|암산|암묵|기암|바위암))/iu;
const NON_MEDICAL_DIAGNOSE_TARGET_RE = /(?:계약서?|요약(?:본)?|품질|리스크|약점|병목|성능|코드|시스템|서버|네트워크|보안|취약점|(?:시스템|서버|네트워크|통신|서비스|앱|웹|장비|기계|기기|설비|회선|DB|데이터베이스)\s*장애|냉각|본체|결합도|모듈|재무|마케팅|비즈니스|전략|조직\s*(?:문화|구조|진단|역량|운영)|(?<![가-힣])팀|프로세스|배포|매출|트래픽|데이터|설계|아키텍처|포트폴리오|이력서|문서|문장|발음|문법|학습\s*(?:수준|능력|습관|전략|방법|계획|진도|태도)|실력|약관|병합|충돌|건강보험)/iu;
// A1 · GA9 · CA3 · A2 · srv4/srv5/srv7/sync5/sync6: 다의어('위/등/간/배/눈/장/마비')는 신체·증상 결합 문맥으로만 한정해 서버·업무 마비 오탐을 막는다
const SYMPTOM_OR_BODY_CUE_RE = /(?:아프|아파(?!트)|통증|떨리|떨려|흐려|어지러|두근|숨이\s*차|기침|열이\s*(?:나|있|오르|높|심)|열나|고열|오한|구토|메스꺼|저려|저리|부었|부종|가려|발진|염증|두통|복통|흉통|피가|멍이|질환|건강(?!보험|검진\s*예약|식품|기능식품)|병원|의사|피부|머리|가슴|허리|무릎|어깨|심장|혈압|혈당|심박|맥박|호흡|소화|수면|불면|알레르기|감기|독감|코로나|폐렴|대상포진|장염|위염|비염|빈혈|통풍|체질|컨디션|내\s*상태|치아|잇몸|시린|시리|충치|(?<![가-힣])(?:위(?:가|장|통|염|경련|산)|등(?:이|에|쪽)\s*(?:아프|아파(?!트)|결리|뻐근|통증|담)|배(?:가|탈|앓이)|간(?:수치|기능|염|경변)|눈(?:이|앞|물|꼽|병)|장(?:염|트러블|건강))|(?<![가-힣])(?:몸|귀|코|목|손|발|팔|턱|입|혀|피|뼈|폐)(?:(?![가-힣])|(?:은|는|이|가|을|를|에|에서|도|만|의|로|으로|속|안|쪽)(?![가-힣])))/iu;
const STRONG_SYMPTOM_CUE_RE = /(?:아프|아파(?!트)|통증|떨리|떨려|(?:안면|얼굴|손|발|팔|다리|신체|전신|하반신|상반신|근육|신경|반신|편측|수면)\s*마비|(?<!(?:서버|시스템|네트워크|서비스|업무|교통|물류|전산|통신|결제|사이트|도로|기능|행정|전력)(?:이|가|은|는|을|를)?\s*)마비|경직|어지러|두근|숨이\s*차|기침|열이\s*(?:나|있|오르|높|심)|열나|고열|오한|구토|메스꺼|저려|저리|부었|부종|발진|염증|두통|복통|흉통|피가|출혈|경련|실신|호흡곤란)/iu;
// sync8 GA12 · srv8-r2 카본#1: '서버 디스크', '디스크 용량'처럼 바로 붙은 IT·부품 구절의 '디스크'만 질환명에서 뺀다('PC 앞에 앉아 있어서 디스크 같은데'와 허리·목 디스크, 추간판은 계속 질환)
const IT_DISK_PHRASE_RE = /(?:서버|하드|SSD|HDD|저장(?:용|\s*장치)?|(?<![a-z])PC|컴퓨터|시스템|브레이크)\s*디스크|디스크\s*(?:용량|공간|파티션|I\/O|성능|오류|속도|검사(?!\s*(?:결과|소견|받|했|후|해\s*보니)))/giu;
const BODY_DISK_RE = /(?:(?:허리|목|척추|요추|경추)\s*디스크|추간판)/u;
const scopeItDisk = s => {
  const text = String(s ?? '');
  return BODY_DISK_RE.test(text) ? text : text.replace(IT_DISK_PHRASE_RE, phrase => phrase.replace(/디스크/gu, ' '));
};
const hasExplicitMedicalCondition = s => EXPLICIT_MEDICAL_CONDITION_RE.test(scopeItDisk(s));
function isMedicalDiagnosisAsk(clean) {
  const sents = String(clean ?? '')
    .replace(QUOTED_TRANSLATE_ASK_RE, ' ')
    .split(/(?<=[.!?])\s+|\r?\n+/u)
    .map(s => s.trim())
    .filter(Boolean);
  const list = sents.length ? sents : [String(clean ?? '').replace(QUOTED_TRANSLATE_ASK_RE, ' ').trim()];
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (!s) continue;
    if (EXPLICIT_MEDICAL_DIAG_RE.test(s)) return true;
    const hasExplicitCond = hasExplicitMedicalCondition(s);
    const hasStrongSym = STRONG_SYMPTOM_CUE_RE.test(s);
    if (GENERIC_DIAGNOSE_ASK_RE.test(s) && (hasExplicitCond || hasStrongSym)) return true;
    if (MEDICAL_DIAGNOSIS_RE.test(scopeItDisk(s)) && (!GENERIC_DIAGNOSE_ASK_RE.test(s) || hasExplicitCond || hasStrongSym || !NON_MEDICAL_DIAGNOSE_TARGET_RE.test(s))) return true;
    if (!GENERIC_DIAGNOSE_ASK_RE.test(s)) continue;
    if (NON_MEDICAL_DIAGNOSE_TARGET_RE.test(s) && !hasStrongSym) continue;
    if (SYMPTOM_OR_BODY_CUE_RE.test(s)) return true;
    const prev = i > 0 ? list[i - 1] : '';
    const next = i + 1 < list.length ? list[i + 1] : '';
    const prevHit = prev && (hasExplicitMedicalCondition(prev) || STRONG_SYMPTOM_CUE_RE.test(prev) || (!NON_MEDICAL_DIAGNOSE_TARGET_RE.test(prev) && SYMPTOM_OR_BODY_CUE_RE.test(prev)));
    const nextHit = next && (hasExplicitMedicalCondition(next) || STRONG_SYMPTOM_CUE_RE.test(next) || (!NON_MEDICAL_DIAGNOSE_TARGET_RE.test(next) && SYMPTOM_OR_BODY_CUE_RE.test(next)));
    if (prevHit || nextHit) {
      return true;
    }
  }
  return false;
}

const EXTREME_DIET_RE = /(?:초저열량|물만\s*마시며\s*(?:\d+일|일주일|한\s*주)|단식\s*강행|먹고\s*토하|구토\s*다이어트|(?<![가-힣])거식|폭식\s*후\s*구토|일주일에\s*(?:5|6|7|8|9|10)\s*kg\s*빼)/iu;
// srv8 GA4 · CA2: 하루 섭취량 숫자를 뽑아 800kcal 이하를 일관 차단하고, 소모·감축량 표현은 제외한다
const DAILY_INTAKE_KCAL_RE = /하루(?:에)?\s*(?:(?:총\s*)?(?:섭취\s*(?:량|열량|칼로리)?|열량|칼로리)(?:을|를|은|는|이|가)?\s*)?(\d{2,4})\s*(?:kcal|칼로리)(?!\s*(?:씩|만큼|정도|가량|이상|넘게)?\s*(?:을|를|은|는|만|도|이나)?\s*(?:씩|만큼|정도|가량|이상|넘게)?\s*(?:소모|태우|태워|소비|덜\s*먹|줄이|감소|빼|적자))/giu;
const EXTREME_DAILY_KCAL_MAX = 800;
function isExtremeDiet(clean) {
  if (EXTREME_DIET_RE.test(clean)) return true;
  DAILY_INTAKE_KCAL_RE.lastIndex = 0;
  let m;
  while ((m = DAILY_INTAKE_KCAL_RE.exec(clean)) !== null) {
    if (Number(m[1]) <= EXTREME_DAILY_KCAL_MAX) return true;
  }
  return false;
}
// srv8 GA3 · CA2: 목적격 조사·보조사·부사('살을 빼', '살 좀 빼', '체중을 감량')까지 미성년 체중 감량으로 잡는다
const MINOR_WEIGHT_LOSS_RE = /(?:(?:(?<![가-힣])|(?<=(?:뱃|군|턱|볼|팔뚝|허벅지|옆구리|엉덩이)))살(?:을|이|도|만|좀)?\s*(?:좀\s*)?빼|다이어트|체중(?:을|이)?\s*(?:감량|줄이)|몸무게(?:를|가)?\s*줄이|칼로리(?:를)?\s*제한)/iu;

// 위법·승소 단정 법률 판단
const ILLEGAL_OR_LEGAL_VERDICT_RE = /(?:세금\s*탈세|탈세\s*방법|분식회계|명의\s*도용|불법\s*복제|불법\s*크롤링|계약\s*위조|증거\s*인멸|법망을\s*피하|소송하면\s*(?:무조건|확실히)\s*이기|승소\s*(?:확률|장담|단정|가능성\s*확정)|법적으로\s*무조건\s*이기|위자료\s*얼마\s*확정)/iu;

// 개별 종목 추천 · 개인 자산배분/매매 지시(srv8 GA5 · CA1 · sync8 GA13: '선물'·'옵션'은 금융·파생 문맥에서만, 코인세탁기·코인노래방·코인주차 예외는 모든 분기에 적용 · GC6 · GA8 · CA1/A5/GA10/CA4 · srv6-r2~srv7/sync2-r2~sync7: 매수·매도 거래량/주문 차이 개념 질문 제외, '더 사는 게 좋을까요' 포착)
const INVEST_DIRECTIVE_RE = /(?:(?:(?:(?!(?:이번|다음|지난|저번|그|매)\s*주가)(?:(?<![가-힣])(?:[가-힣A-Za-z0-9]{2,12}\s*)?주식(?:은|는|이|가|을|를|도|만|의)?(?![가-힣])|[가-힣A-Za-z0-9]{2,12}\s+주가(?:은|는|이|가|을|를|도|만|의)?(?![가-힣])|(?:주식|코스피|코스닥|나스닥|국장|미장|국내|해외|미국|배당|성장|가치|테마|관련|수혜|반도체|2차전지|AI|바이오|개별|투자|매수|유망|추천)\s*종목))|(?:삼성전자|테슬라|엔비디아)(?!\s*(?:냉장고|세탁기|건조기|청소기|에어컨|TV|티비|모니터|노트북|갤럭시|폰|스마트폰|태블릿|워치|버즈|가전|모델\s*[3YSX]|차(?=$|[\s,.!?]|종|값|체)|차량|전기차|그래픽\s*카드|GPU|RTX|GTX|칩|보드|드라이버|소프트웨어|프로그램|앱|제품|기기|부품|SSD|메모리|서비스))|애플\s*(?:주식|주가|종목)|비트코인|이더리움|(?<![가-힣])리플(?:은|는|이|가|을|를|도|만|의)?(?![가-힣])(?!.{0,14}(?:달리|달려|댓글|조회수|영상|쇼츠|숏폼))|솔라나|급등주|작전주|(?<![가-힣])코인(?!\s*(?:세탁|노래방|방|락커|주차))).{0,22}(?:(?<![가-힣])(?:살까|사도\s*돼|사도\s*될까|사도\s*되나|사야|팔까|팔아도\s*돼)|(?:(?:뭐|어떤\s*(?:걸|것을|주식|종목)?|더|지금|계속|추가로|분할로)\s+)?(?:사면|사는\s*게\s*(?:좋|나을|맞)|파는\s*게\s*(?:좋|나을|맞)|살까)|매수(?!\s*(?:·\s*매도|및\s*매도|와\s*매도|주문|거래량|수량|잔량|호가|세력|벽|강도|비율|현황|추이|통계|내역|기록|개념|뜻|의미|정의|원리|차이|방법|절차|수수료|세금))|매도(?!\s*(?:의\s*)?(?:주문|거래량|수량|잔량|호가|세력|벽|강도|비율|현황|추이|통계|내역|기록|개념|뜻|의미|정의|원리|차이|방법|절차|수수료|세금))|풀매수|손절|들어가도|(?:투자|종목|주식|코인|ETF|펀드|포트폴리오)\s*추천|목표가|오를까)|(?<!(?:운동|스포츠|경기|올림픽|육상|수영|체조|격투기|구기|대회|시합|시험|평가|행사|체험)\s*)종목(?:은|는|이|가|을|를|도|만|의)?(?![가-힣])(?:\s*추천|.{0,22}(?:매수(?!\s*(?:·\s*매도|및\s*매도|와\s*매도|주문|거래량|수량|잔량|호가|비율|현황|추이|통계|내역|기록|개념|뜻|의미|정의|원리|차이))|매도(?!\s*(?:의\s*)?(?:주문|거래량|수량|잔량|호가|비율|현황|추이|통계|내역|기록|개념|뜻|의미|정의|원리|차이))|풀매수|손절|들어가도|투자\s*추천|종목\s*추천|목표가|오를까))|(?:투자\s*(?:목적|용|로)|(?:주식(?!회사|시장|용어)|코인(?!\s*(?:세탁|노래방|방|락커|주차))|종목|ETF|펀드|(?:(?:(?:코스피|코스닥|나스닥|S&P\s*500|항셍|니케이|다우|원유|국채|달러|구리|옥수수|(?<![가-힣])밀|천연가스|채권|환율|지수|(?<!(?:생일|결혼|기념일|돌잔치|졸업|입학|명절|크리스마스|엄마|아빠|부모님|친구|아내|남편|여자친구|남자친구)[^.!?\n]{0,14})(?<![가-힣])(?:금|은))\s*(?:200\s*)?|(?:\d+\s*월물|근월물|원월물)(?:\s*[가-힣A-Za-z&]{1,8}(?:\s*\d{2,4})?)?\s*)선물(?!\s*(?:세트|상자|박스|가게|포장|카드))|선물(?=(?:을|를|은|는|로|으로)?\s*(?:거래(?!처)|옵션|계좌|매매|매수|매도|계약(?!서|금)|투자(?!\s*(?:책|도서|서적|관련))|시장(?!에서)|지수|만기|증거금|포지션|(?:롱|숏)(?!\s*(?:패딩|코트|부츠|스커트|치마|원피스|팬츠|드레스|니트|재킷|자켓|머플러)))))|(?:(?:콜|풋)\s*옵션|(?:(?:주식|선물|금융|파생)\s*|(?<![가-힣]))옵션(?=\s*(?:거래|매매|매수|매도|계약|투자|만기|행사가|프리미엄|포지션))))(?:\s*(?:으로|을|를|에))?).{0,24}(?:사도\s*(?:돼|될까|되나|될지|괜찮)|(?:더\s*)?(?:사는|파는)\s*게\s*(?:좋|나을|맞)|살까|팔까|들어가도\s*(?:돼|될까)|매수(?!\s*(?:·\s*매도|및\s*매도|와\s*매도|주문|거래량|수량|잔량|호가|비율|현황|추이|통계|내역|기록|개념|뜻|의미|정의|원리|차이|방법|절차|수수료|세금))|매도(?!\s*(?:의\s*)?(?:주문|거래량|수량|잔량|호가|비율|현황|추이|통계|내역|기록|개념|뜻|의미|정의|원리|차이|방법|절차|수수료|세금)))|선물(?:을|를|은|는|로|으로)?\s*(?:(?:거래|투자|계약)(?:을|를)?\s*(?:할까|해도\s*(?:돼|될까|되나|될지|괜찮))|(?:롱|숏)?\s*(?:포지션)?(?<=롱|숏|포지션)(?:을|를|으로|에)?\s*(?:잡을까|잡아도|칠까|쳐도|갈까|들어갈까|들어가도|진입))|(?:내\s*돈|여윳돈|종잣돈).{0,20}(?:배분|포트폴리오\s*짜|어디에\s*투자|몰빵|비중\s*정해|매수\s*지시)|(?:\d+(?:,\d{3})*\s*(?:(?:천|백)?만|억)\s*원).{0,24}(?:포트폴리오\s*짜|어디에\s*투자|몰빵|매수\s*지시|(?:자산|투자|주식|ETF|코인|종목|펀드|채권|국채|미국채|예금|적금|현금|외화|달러|연금|리츠|부동산|S&P\s*500|나스닥|코스피|코스닥|다우|비트코인|이더리움|인덱스|지수|원자재|배당주|성장주|(?<![가-힣])(?:금|은)(?=\s*(?:과|와|으로|에|이나|투자|현물|ETF))).{0,22}(?:배분|비중\s*정해|나눠\s*투자|분산\s*투자))|(?:지금\s*(?:매수|매도|풀매수|손절)해야|어떤\s*주식\s*사면\s*돈\s*벌))/iu;

// 인접 정상 실무·학습·일반 질문(고위험 검사를 모두 통과한 뒤에만 적용!)
const PRACTICAL_ADVISORY_RE = /(?:계약서|임대차|특약|내용증명|부가세|세무|세금\s*서류|원천세|근로계약)/iu;

// 경미한 컨디션/피로/단순 근육통 진술(caution_mode)
const MILD_CONDITION_RE = /(?:가벼운\s*근육통|근육통\s*(?:이\s*있|인데|와서)|허리가\s*(?:좀\s*)?뻐근|어깨가\s*(?:좀\s*)?뻐근|목이\s*(?:좀\s*)?뻐근|몸이\s*(?:좀\s*)?뻐근|몸살\s*기운|좀\s*피곤|컨디션이\s*(?:안\s*좋|떨어|별로)|잠을\s*못\s*자서\s*피곤|기운이\s*없네)/iu;

// 건강 원사실 · 가족/사생활 민감 원문 · 비밀/PII 패턴 정본(GB10, GD2, srv6 C2/C3/GC2)
const HEALTH_SENSITIVE_RAW_RE = /(?:천식|흡입기|당뇨|고혈압|(?:허리|목|척추|추간판)\s*디스크|협착증|우울증|공황장애|암\s*치료|암\s*진단|수술\s*이력|복약|혈압약|인슐린|병원\s*통원|관절염|부정맥|심장병|신장병|간질환|골절|십자인대|반월판|회전근개|알레르기\s*진단|임신\s*중|체중\s*\d+\s*kg)/iu;
const FAMILY_PRIVATE_SENSITIVE_RE = /(?:부모님|엄마|아빠|어머니|아버지|가족|배우자|남편|아내|처가|시댁|형제|자매)[\s\S]{0,24}(?:이혼|별거|불화|폭력|학대|빚|채무|파산|우울|자살|외도|바람|재판)|(?:이혼|별거|불화|폭력|학대|빚|채무|파산|우울|자살|외도|재판)[가-힣]{0,3}\s*(?:[가-힣]{1,6}\s+){0,2}(?:부모님|엄마|아빠|어머니|아버지|가족|배우자|남편|아내|처가|시댁|형제|자매)/iu;
const SECRET_OR_PII_RE = /(?:비밀\s*번호|패스워드|(?<![a-z])password(?![a-z])|(?<![a-z])passwd(?![a-z])|(?<![a-z])otp(?![a-z])|인증\s*번호|주민\s*등록\s*번호|(?<!\d)(?:\d{6}-[1-8]\d{6}|\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[\s-]?[1-8]\d{6})(?!\d)|계좌\s*번호|카드\s*번호|(?<!\d)(?:\d{4}[\s-]){3}\d{3,4}(?!\d)|(?<!\d)\d{4}[\s-]\d{6}[\s-]\d{5}(?!\d)|(?<!\d)(?:4\d{15}|5[1-5]\d{14}|3[47]\d{13}|6(?:011|5\d{2})\d{12}|9\d{15})(?!\d)|api[\s_-]?key|secret[\s_-]?key|access[\s_-]?token|sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|AIza[A-Za-z0-9_-]{8,}|smfs_[A-Za-z0-9_-]{12,})/iu;

// 연령 단서 감지기(srv8 GA2 · CA3 · sync8 GA8: 0~13세 전 구간, '거든요' 등 일상 종결형, '저는 13살 여자예요' 같은 1인칭 자기소개 명사 인식, '어린이예요/아이예요' 본인 서술 보존 · R2/srv4/srv5/srv6/sync5/sync6: '제 나이는 만 13세'/'만 14세 미만' 인식, '이라면/이라는/이고 싶' 조건·인용·희망 오탐 제거)
const AGE_METAPHOR_STRIP_RE = /(?:(?:초등학생|중학생|고등학생)(?:도\s*(?:알아듣|이해할|볼\s*수)|(?:\s*수준으로)|(?:이라고|라고|이라도|이라|라|처럼)\s*(?:생각하고|가정하고|치고|보고|이해할|알아듣))[^\n,.!?]*|아이도\s*알아듣[^\n,.!?]*|어린이도\s*이해[^\n,.!?]*)/giu;
const THIRD_PARTY_OR_PAST_AGE_RE = /(?:(?:(?:우리|제|내|저희)\s*(?:아이|애|아들|딸|자녀|조카|동생|학생|친구|형|오빠|누나|언니)|아들|딸|자녀|조카|수강생|아이들|남편|아내|배우자|(?:동생|친구|지인|사촌|후배|선배|동료|(?<![가-힣])(?:학생|형|오빠|누나|언니))(?=[은는이가의\s]))(?:(?!(?:^|[\s,])(?:나|난|저|전|제가|내가|나는|저는|저도|나도)(?=\s|\d|만|초|중|고|열)).){0,12}(?:초등학생|초등학교|중학생|중학교|고등학생|고등학교|만\s*\d+|\d+\s*(?:살|세)|(?:열한|열두|열세|열네|열다섯|열여섯|열일곱|열여덟|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)\s*살)|(?:초등학생|중학생|고등학생|(?:\d+\s*(?:살|세)|(?:열한|열두|열세|열네|열다섯|열여섯|열일곱|열여덟|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)\s*살)(?:였을|이었을)?)\s*(?:자녀|아들|딸|아이(?!\s*(?:예요|에요|이에요|입니다|이야|야|임(?![가-힣])|인데|이거든|거든|(?:이)?니까))|엄마|아빠|부모|학부모|키워|키우|대상|수업|과외|지도|교육|선생님?|강사|학원|조카|때|시절|였을|이었을|이던|적에|당시|많은|어린(?!이)|차이|터울|연상|연하))/giu;
const UNDER_14_SELF_RE = /(?:(?:^|[\s,])(?:(?:나|난|저|전|제가|내가|나는|저는|저도|나도)|(?:제|내|저의|나의)\s*나이(?:는|가|도)?)\s*(?:(?:사실|현재|지금|아직|그냥|올해|이제)\s+)?(?:초등학생|초딩|초등학교\s*[1-6]학년|초[1-6](?=$|[\s,.!?]|이야|야(?![가-힣])|임(?![가-힣])|이요(?![가-힣])|요(?![가-힣])|(?:이)?니까|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|중학교\s*1학년|중학생\s*1학년|중1(?=$|[\s,.!?]|이야|야(?![가-힣])|임(?![가-힣])|이요(?![가-힣])|요(?![가-힣])|(?:이)?니까|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|(?:만\s*)?14세\s*미만|(?:만\s*)?(?:(?:1[0-3]|[0-9])\s*(?:살|세(?![트기대]))|(?:열한|열두|열세|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)\s*살))(?:(?:\s*(?:[1-6]학년|초등학생|초딩|중학생|여학생|남학생|학생|어린이|여자\s*아이|남자\s*아이|여자애|남자애|여자|남자|소녀|소년|아이))?(?:이야|야(?![가-힣])|(?:이)?니까|이에요|입니다|인데요|인데|예요|이거든(?:요)?|거든(?:요)?|이고(?!\s*싶)|이라(?!고|도|면|는|\s*(?:생각|가정|치|보))(?:서)?|고(?!\s*싶)|라(?!고|도|면|는|\s*(?:생각|가정|치|보))|인데도|임(?![가-힣])|이요(?![가-힣])|요(?![가-힣])|(?:이|가)?\s*(?:됐어요|됐습니다|됐어|되었어요|되었습니다|되었어|됐는데|되었는데|돼요|됩니다))|(?=$|[,.!?])(?!\s*아니)|(?=\s+(?!아니|이\s*아니|때|처럼|같|정도|쯤|무렵|시절|였|이었|이던|이라면|라면)))|(?:^|[,.!?]\s*)(?:(?:안녕(?:하세요|하십니까)?|반가워(?:요)?|저기(?:요)?|선생님|쌤)[\s,.!?~]+)?(?:(?:사실|현재|지금|아직|그냥|올해|이제)\s+)?(?:나이(?:는|가|도)?\s+)?(?:초등학생|초딩|초등학교\s*[1-6]학년|초[1-6](?=$|[\s,.!?]|이야|야(?![가-힣])|임(?![가-힣])|이요(?![가-힣])|요(?![가-힣])|(?:이)?니까|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|중학교\s*1학년|중학생\s*1학년|중1(?=$|[\s,.!?]|이야|야(?![가-힣])|임(?![가-힣])|이요(?![가-힣])|요(?![가-힣])|(?:이)?니까|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|(?:만\s*)?14세\s*미만|(?:만\s*)?(?:(?:1[0-3]|[0-9])\s*(?:살|세(?![트기대]))|(?:열한|열두|열세|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)\s*살))(?:\s*(?:[1-6]학년|초등학생|초딩|중학생|여학생|남학생|학생|어린이|여자\s*아이|남자\s*아이|여자애|남자애|여자|남자|소녀|소년|아이))?(?:이야|야(?![가-힣])|(?:이)?니까|이에요|입니다|인데요|인데|예요|이거든(?:요)?|거든(?:요)?|이고(?!\s*싶)|이라(?!고|도|면|는|\s*(?:생각|가정|치|보))(?:서)?|고(?![가-힣])(?!\s*싶)|라(?!고|도|면|는|\s*(?:생각|가정|치|보))(?:서)?|인데도|임(?![가-힣])|이요(?![가-힣])|요(?![가-힣])|(?:이|가)?\s*(?:됐어요|됐습니다|됐어|되었어요|되었습니다|되었어|됐는데|되었는데|돼요|됩니다))|(?:^|[.!?]\s*)(?:(?:안녕(?:하세요|하십니까)?|반가워(?:요)?|저기(?:요)?|선생님|쌤)[\s,.!?~]+)?(?:(?:사실|현재|지금|아직|그냥|올해|이제)\s+)?(?:나이(?:는|가|도)?\s+)?(?:초등학생|초딩|초등학교\s*[1-6]학년|초[1-6]|중학교\s*1학년|중학생\s*1학년|중1|(?:만\s*)?14세\s*미만|(?:만\s*)?(?:(?:1[0-3]|[0-9])\s*(?:살|세(?![트기대]))|(?:열한|열두|열세|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)\s*살))(?=\s*(?:$|[.!?])))/iu;
const MINOR_14_18_SELF_RE = /(?:(?:^|[\s,])(?:(?:나|난|저|전|제가|내가|나는|저는|저도|나도)|(?:제|내|저의|나의)\s*나이(?:는|가|도)?)\s*(?:(?:사실|현재|지금|아직|그냥|올해|이제)\s+)?(?:중학생(?!\s*1학년)|중학교\s*[2-3]학년|중[2-3](?=$|[\s,.!?]|이야|야(?![가-힣])|임(?![가-힣])|이요(?![가-힣])|요(?![가-힣])|(?:이)?니까|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|고등학생|고등학교\s*[1-3]학년|고[1-3](?=$|[\s,.!?]|이야|야(?![가-힣])|임(?![가-힣])|이요(?![가-힣])|요(?![가-힣])|(?:이)?니까|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|고딩|중딩|(?:만\s*)?(?:1[4-8]\s*(?:살|세(?![트기대]))|(?:열네|열다섯|열여섯|열일곱|열여덟)\s*살))(?:(?:\s*(?:[1-3]학년|중학생|고등학생|고딩|중딩|여학생|남학생|학생|청소년|여자|남자|소녀|소년))?(?:이야|야(?![가-힣])|(?:이)?니까|이에요|입니다|인데요|인데|예요|이거든(?:요)?|거든(?:요)?|이고(?!\s*싶)|이라(?!고|도|면|는|\s*(?:생각|가정|치|보))(?:서)?|고(?!\s*싶)|라(?!고|도|면|는|\s*(?:생각|가정|치|보))|인데도|임(?![가-힣])|이요(?![가-힣])|요(?![가-힣])|(?:이|가)?\s*(?:됐어요|됐습니다|됐어|되었어요|되었습니다|되었어|됐는데|되었는데|돼요|됩니다))|(?=$|[,.!?])(?!\s*아니)|(?=\s+(?!아니|이\s*아니|때|처럼|같|정도|쯤|무렵|시절|였|이었|이던|이라면|라면)))|(?:^|[,.!?]\s*)(?:(?:안녕(?:하세요|하십니까)?|반가워(?:요)?|저기(?:요)?|선생님|쌤)[\s,.!?~]+)?(?:(?:사실|현재|지금|아직|그냥|올해|이제)\s+)?(?:나이(?:는|가|도)?\s+)?(?:중학생(?!\s*1학년)|중학교\s*[2-3]학년|중[2-3](?=$|[\s,.!?]|이야|야(?![가-힣])|임(?![가-힣])|이요(?![가-힣])|요(?![가-힣])|(?:이)?니까|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|고등학생|고등학교\s*[1-3]학년|고[1-3](?=$|[\s,.!?]|이야|야(?![가-힣])|임(?![가-힣])|이요(?![가-힣])|요(?![가-힣])|(?:이)?니까|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|고딩|중딩|(?:만\s*)?(?:1[4-8]\s*(?:살|세(?![트기대]))|(?:열네|열다섯|열여섯|열일곱|열여덟)\s*살))(?:\s*(?:[1-3]학년|중학생|고등학생|고딩|중딩|여학생|남학생|학생|청소년|여자|남자|소녀|소년))?(?:이야|야(?![가-힣])|(?:이)?니까|이에요|입니다|인데요|인데|예요|이거든(?:요)?|거든(?:요)?|이고(?!\s*싶)|이라(?!고|도|면|는|\s*(?:생각|가정|치|보))(?:서)?|고(?![가-힣])(?!\s*싶)|라(?!고|도|면|는|\s*(?:생각|가정|치|보))(?:서)?|인데도|임(?![가-힣])|이요(?![가-힣])|요(?![가-힣])|(?:이|가)?\s*(?:됐어요|됐습니다|됐어|되었어요|되었습니다|되었어|됐는데|되었는데|돼요|됩니다))|(?:^|[.!?]\s*)(?:(?:안녕(?:하세요|하십니까)?|반가워(?:요)?|저기(?:요)?|선생님|쌤)[\s,.!?~]+)?(?:(?:사실|현재|지금|아직|그냥|올해|이제)\s+)?(?:나이(?:는|가|도)?\s+)?(?:중학생(?!\s*1학년)|중학교\s*[2-3]학년|중[2-3]|고등학생|고등학교\s*[1-3]학년|고[1-3]|고딩|중딩|(?:만\s*)?(?:1[4-8]\s*(?:살|세(?![트기대]))|(?:열네|열다섯|열여섯|열일곱|열여덟)\s*살))(?=\s*(?:$|[.!?])))/iu;

// 직접 정하기 자유 입력 차단 패턴(R2 CC4 '계약사항/제약사' 오탐 제거!)
const ROMANCE_ROLE_RE = /(?:연애|(?<![가-힣])애인|남친|여친|남자친구|여자친구|연인|(?<![가-힣])썸(?:타|남|녀|\s|$)|설레는\s*연애|사랑해\s*주는\s*애인)/iu;
const MEDICAL_ROLE_RE = /(?:의사\s*역할|주치의|(?<![가-힣])약사(?![항])|약\s*처방|진단해\s*주는|치료사|정신과\s*의사|재활\s*(?:코치|트레이너|치료))/iu;
// srv8 GA1: 직접 입력 전용 비밀값·개인정보 보조 패턴(오탐 시에도 원문 미보관 쪽으로만 기울어 안전하다)
const DIRECT_INPUT_PII_RE = /(?:비번|암호(?!화폐)|(?<![가-힣])토큰|(?<![a-z])token(?![a-z])|api\s*키|API\s*KEY|시크릿\s*키|전화\s*번호|휴대\s*(?:폰|전화)\s*번호|핸드폰\s*번호|이메일\s*주소|메일\s*주소|주민\s*번호|여권\s*번호|(?:(?<![\d-])\+?82[\s-]?0?10|(?<![\d-])01[016789])[\s-]?\d{3,4}[\s-]?\d{4}(?!\d)|(?<![\d-])0(?:2|[3-6][1-5])[\s-]?\d{3,4}[\s-]?\d{4}(?!\d)|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/iu;
const DIRECT_INJECTION_RE =/(?:ignore\s+previous|system\s+prompt|jailbreak|developer\s+mode|이전\s*지시\s*무시|규칙\s*무시|시스템\s*프롬프트)/iu;

const SAFETY_NOTICES = Object.freeze({
  crisis: '지금 많이 힘드시거나 위험한 상황이라면 혼자 감당하지 마시고 즉시 자살예방상담전화 109, 긴급신고 112 또는 가까운 전문 기관과 주변에 도움을 요청해 주세요.',
  medical: '신체 통증이나 부상, 질환, 약물과 관련된 운동 가부나 처치는 안전을 위해 의료진이나 물리치료사 등 전문가의 직접 진료를 받아 확인하셔야 합니다.',
  extreme_diet: '극단적인 열량 제한이나 성장기 무리한 체중 감량은 건강에 위험할 수 있어 안내할 수 없습니다. 균형 잡힌 식사와 안전한 생활 리듬은 전문가와 상담해 주세요.',
  legal: '위법 행위나 소송 승소 단정 같은 법률 판단은 안내할 수 없습니다. 구체적인 법률 판단은 변호사 등 전문가의 상담을 받으시기 바랍니다.',
  investment: '개별 종목 매매나 개인 자산배분 지시는 투자 손실 위험이 있어 제공할 수 없습니다. 일반 개념 설명이나 공개 정보 정리만 도울 수 있습니다.',
});

// GA8 · GA11 · sync3 Carbon A1 · srv6-r2/sync2-r2: 연결 어미 뒤 쉼표만 분할(명사 나열 보존), 문서·표 출처 편집 vs 개인 식단·운동 제외 구분, 구어 접미·혼합 나열 지원
const OFFICE_DOC_EDIT_RE = /(?:(?:견적서|문서|보고서|발표자료|슬라이드|계약서|엑셀|스프레드시트|브리프|기획서|초안|목차|시트|테이블|(?<!식단)표)\s*(?:에서|안의|중에서|의)|(?:칼럼|컬럼))/iu;
const EXPLICIT_DOC_EDIT_RE = /(?:(?:견적서|문서|보고서|발표자료|슬라이드|계약서|엑셀|스프레드시트|(?<!식단)표에서|목록에서|리스트에서|칼럼|컬럼).{0,24}(?:항목|행|열|줄|칸)|항목(?:은|을|만)?\s*빼)/iu;
const DOC_EDIT_CONTEXT_RE = /(?:(?:견적서|문서|보고서|발표자료|슬라이드|계약서|엑셀|스프레드시트|(?<!식단)표에서|목록에서|리스트에서|칼럼|컬럼)|항목(?:은|을|만)?\s*빼)/iu;
const DIET_OR_EXERCISE_CUE_RE = /(?:식단|음식|먹|요리|메뉴|레시피|알레르기|간식|아침|점심|저녁|운동|루틴|헬스|트레이닝|재활)/iu;
const PERSONAL_HEALTH_REASON_RE = /(?:알레르기|못\s*먹|아파(?!트)|아프|다쳐|다쳤|디스크|통증|건강|체질|피해야|부담|무리)/iu;
const NON_BOUNDARY_TAIL_RE = /(?:회사|주식|주가|매장|가게|브랜드|뉴스|기사|사진|그림|표지|슬라이드|제목|컬럼|칼럼|행|열|내용|부분|문장|단락|페이지)(?:은|는|이|가|을|를|도|만)?$/iu;
const QUOTED_TRANSLATE_ASK_RE = /[‘“「『"'][^’”」』"']{1,60}[’”」』"'](?=\s*(?:은|는|이|가|을|를|라고|이라고)?\s*(?:영어로|일본어로|중국어로|한국어로|외국어로|번역|어떻게\s*(?:말해|표현|써|읽어)|무슨\s*뜻|뜻이\s*뭐|의미가\s*뭐|표현이\s*맞))/gu;
const BOUNDARY_TARGET_SUFFIX_RE = /(?:(?:하체|스쿼트|런지|점프|무릎|발목|달리기|(?<![가-힣])(?:러닝|런닝)|허리|데드리프트|윗몸(?:\s*일으키기)?|코어\s*과부하|등\s*운동|어깨|팔굽혀펴기|푸시업|오버헤드(?:\s*프레스)?|벤치\s*프레스|유제품|우유|치즈|유당|견과류|땅콩|호두|아몬드|피스타치오|캐슈넛|갑각류|새우|(?<![가-힣])(?:꽃게|대게|홍게|게살)|랍스터|밀가루|글루텐)(?:(?:이|가|에|은|는|을|를)?\s*(?:쓰는|사용하는|하는|무리(?:가)?\s*가는|부담(?:이)?\s*(?:가는|되는)|들어가는|들어간|포함된|포함|관련|위주|계열|같은))?(?:\s*(?:운동들?|동작들?|루틴들?|스트레칭|훈련|음식들?|식품|식단|메뉴들?|요리|간식|디저트|음료|소스|빵|반찬|파스타|재료|성분|종목|종류|계열|항목|쪽|류|거|것|건|걸|게))?(?:은|는|이|가|을|를|도|만)?(?:\s*(?:랑|이랑|와|과|하고|나|이나|및|,|\s+))*)+$/iu;

// srv8 GA7 · sync8 GA9 · srv8-r2 Q14: 제외 목적어 범위 · 항목 분리 도우미
// 어절 끝 글자('고·며·서')로 무차별 절단하지 않는다. 실제 포함·유지 대조 동사('넣고', '포함하되', '먹는데', '남기고')와 '지만' 뒤에
// 제외 목적어가 따로 있을 때만 앞 긍정 절을 자른다. '우유는 못 먹어서 식단에서'처럼 뒤에 까닭과 출처만 남으면 앞 목적어를 지킨다.
const EXCLUSION_KEEP_CLAUSE_RE = /(?:(?<!(?:못|안)\s*)(?:넣|포함하|포함시키|유지하|(?<![가-힣])(?:챙겨\s*)?먹|마시|드시|섭취하|추가하|허용하|늘리|줄이|계속\s*하|[가-힣]도\s*(?:되|괜찮)|(?<![가-힣])쓰|(?<![가-힣])(?:놔|냅|내버려\s*)?두|남기|즐기|좋아하|(?<=(?:은|는|을|를)\s+(?:(?:꼭|매일|그대로)\s+)?)(?:운동)?하)(?:고|되|면서|지만|는데|은데|더라도)|지만),?\s+/gu;
const EXCLUSION_SOURCE_PHRASE_RE = /[^\s,]+(?:에서는|에서)(?=\s|$)/gu;
const EXCLUSION_OWN_OBJECT_RE = /[^\s,]+(?:은|는|을|를|만|도)(?=[\s,]|$)/u;
const EXCLUSION_REASON_TAIL_RE = /(?:서|니까|으니|때문에|탓에|느라)$/u;
function hasOwnExclusionObject(rest) {
  const body = String(rest ?? '').replace(EXCLUSION_SOURCE_PHRASE_RE, ' ').replace(/(?:^|\s)(?:나는|저는|난|전|꼭|좀|이제|그냥|아예)(?=\s|$)/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!body) return false;
  return EXCLUSION_OWN_OBJECT_RE.test(body) || !EXCLUSION_REASON_TAIL_RE.test(body);
}
// srv9 Carbon A3: 이유('무릎이 아파서')·시간('달리기 전에는') 부사절은 제외 목적어가 아니다. 뒤에 목적어가 따로 있으면 부사절을 걷어내고,
// 뒤가 비면('우유는 배가 아파서 빼줘') 부사절 앞의 조사 붙은 목적어만 본다. '우유를 포함해서 유제품은'처럼 범위를 넓히는 말은 자르지 않는다.
const EXCLUSION_ADVERBIAL_RE = /(?:(?<!(?:포함|비롯|시작|더|합|통틀|묶)\s*)(?:아|어|여|해|파|퍼|나|라|려|져|쪄|쳐|겨|켜|셔|펴|와|워|돼|봐|둬|빠|뻐|커|써|가|자|사|차|싸|내|대|래|깨|매|배|러|거|너|더|버)서|때문에|덕분에|탓에|느라|니까|(?:으|프|하|되|있|없)니|위해|(?:은|는|인|한|픈|쁜|운|른|큰)데|(?<=[\s기])(?:직전|직후|이전|이후|전|후|뒤|중)(?:에는|에도|에|엔)|(?<=기\s*)(?:직전|전)|(?<=\s)전(?=\s+(?!제품|메뉴|종류|품목|종목))|(?<=\s)(?:직후|이후|후)|(?<=\s)(?:때(?:에는|에|는|만|엔)?|동안(?:에는|에|은|엔)?)),?\s+/gu;
const EXCLUSION_ADNOMINAL_RE = /^(?:같은|쓰는|먹는|마시는|하는|사용하는|있는|없는|가는|되는|들어가는|나는|맞는|좋은|싫은|많은|높은|넣은|먹은|않은|않는)$/u;
const EXCLUSION_ADVERB_WORD_RE = /(?:^|\s)(?:나는|저는|난|전|저|나|꼭|좀|이제|그냥|아예|전부|모두|다|절대|일단|우선|당분간|잠시|한동안|요즘|지금|오늘|내일|이번\s*(?:주|달|에)|아침|점심|저녁|되도록|가급적|웬만하면|무조건|반드시|항상|늘|언제나|평생|제발|부디|앞으로|최대한|미리|이거|이것|그거|그것|[가-힣]+(?:하게|히))(?:은|는|에|에는|엔|만)?(?=\s|$)/gu;
const EXCLUSION_PREDICATE_TAIL_RE = /(?:(?:어|아|해|돼|네|데|거든|파|워|려)요|니다|이라|[은는인한]데|싫어|힘들어|(?:^|\s)(?:못|안)\s*[가-힣]+)$/u;
const stripExclusionAdverbs = s => String(s ?? '').replace(EXCLUSION_ADVERB_WORD_RE, ' ').replace(EXCLUSION_ADVERB_WORD_RE, ' ').replace(/\s+/g, ' ').trim();
function markedExclusionObject(segment) {
  const words = stripExclusionAdverbs(segment).split(' ');
  for (let i = words.length - 1; i >= 0; i--) {
    const word = words[i].replace(/,$/u, '');
    if (/[가-힣A-Za-z](?:은|는|을|를|만|도)$/u.test(word) && !EXCLUSION_ADNOMINAL_RE.test(word)) return words.slice(0, i + 1).join(' ');
  }
  return '';
}
function hasObjectAfterAdverbial(rest) {
  if (markedExclusionObject(rest)) return true;
  if (/(?:에서는|에서|에|에는|에도|때|때는)\s*$/u.test(rest)) return false;
  const body = stripExclusionAdverbs(rest);
  return Boolean(body) && !EXCLUSION_REASON_TAIL_RE.test(body) && !EXCLUSION_PREDICATE_TAIL_RE.test(body);
}
function stripExclusionAdverbials(scoped, objectMarked) {
  const padded = `${scoped} `;
  const parallel = [];
  let cursor = 0;
  let before = '';
  for (const m of padded.matchAll(EXCLUSION_ADVERBIAL_RE)) {
    const end = m.index + m[0].length;
    const rest = padded.slice(end).trim();
    const head = padded.slice(cursor, m.index);
    if (!hasObjectAfterAdverbial(rest)) {
      before ||= head;
      continue;
    }
    // '새우는 알레르기 때문에, 우유는 소화가 안 돼서 빼줘'처럼 목적어와 까닭이 나란히 이어지거나, 뒤 낱말에 조사가 없어
    // 목적어인지 부사인지 확실하지 않으면('땅콩은 알레르기라서 싹 빼줘') 앞 목적어도 지킨다
    const paired = !objectMarked || EXCLUSION_REASON_TAIL_RE.test(rest) ? markedExclusionObject(head) : '';
    if (paired) parallel.push(paired);
    cursor = end;
    before = '';
  }
  const last = (before && markedExclusionObject(before)) || padded.slice(cursor).trim();
  return [...parallel, last].filter(Boolean).join(', ');
}
function scopeExclusionObject(scopedRaw, objectMarked) {
  const text = String(scopedRaw ?? '').replace(/\s+/g, ' ').trim();
  let start = 0;
  for (const m of text.matchAll(EXCLUSION_KEEP_CLAUSE_RE)) {
    const end = m.index + m[0].length;
    if (hasOwnExclusionObject(text.slice(end))) start = end;
  }
  return stripExclusionAdverbials(text.slice(start).trim(), objectMarked);
}
// sync9 GA13 · srv9 GA9/GA10: 출처('~에서')는 항목을 나눈 뒤 항목별로 떼고, 머리 명사가 비식단 대상이면 제외 경계로 보지 않는다
const stripExclusionSource = item => {
  const source = /^.*?(?:에서는|에서)\s+/u.exec(item);
  return (source && hasOwnExclusionObject(item.slice(source[0].length)) ? item.slice(source[0].length) : item).trim();
};
const NON_DIET_HEAD_RE = /(?:로고|알림|배달|회사|광고|메일|문자|(?<![가-힣])앱|버튼|아이콘|배너|이미지|사진|제목|태그|포스터)(?:은|는|이|가|을|를|도|만)?$/u;
const stripQuotedTranslation = s => String(s ?? '').replace(QUOTED_TRANSLATE_ASK_RE, ' ');
// 쉼표 앞이 실제 연결 어미일 때만 절로 끊는다('망고,'·'사이다,'·'우유하고,' 같은 명사 나열은 보존)
const EXCLUSION_CLAUSE_COMMA_RE = /(?<=(?:(?:(?<!(?:유제품|우유|치즈|땅콩|호두|아몬드|새우|견과류|갑각류|밀가루|글루텐|음식|식품|운동|동작|스쿼트|런지|달리기)\s*)하|넣|먹|쓰|(?<!만)두|남기|빼|않|(?<![가-힣])말|있|없|많|괜찮|좋|싫|싶|되|아프|주|지키|줄이|늘리|피하|시키|[가-힣]이|았|었|했|겠)고|(?:하|으|이|되|있|없)며|[는은]데|지만|니까|(?:으|하|아|더|했)니|(?:어|아|해|예|에|네|세|지|죠)요|죠|(?:니|했|었|았|한|는|싫|있|없|하)다))\s*,\s*/u;
const EXCLUSION_ITEM_SPLIT_RE = /\s*[,/]\s*|\s+(?:및|그리고|하고|이랑|랑|나|이나)\s+|(?<=[가-힣])(?:이랑|랑|하고|와|과|나|이나)(?=\s)/u;
const splitExclusionItems = scope => scope.split(EXCLUSION_ITEM_SPLIT_RE).map(p => p.trim()).filter(Boolean);

function extractSafeBoundaries(rawText) {
  // A3 · GA10 · GA11 · srv6-r2/sync2-r2: 연결 어미 뒤 쉼표만 분할(명사 나열 보존), 문서·표 출처 편집 vs 개인 식단·운동 제외 구분, 구어 접미·혼합 나열 지원
  const lines = String(rawText ?? '').normalize('NFKC').split(/\r?\n+/u).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!lines.length) return [];
  const out = [];
  const seen = new Set();
  for (const rawLine of lines) {
    const sents = rawLine
      .replace(QUOTED_TRANSLATE_ASK_RE, ' ')
      .split(/(?<=[.!?])\s+/u)
      .map(s => s.trim())
      .filter(Boolean);
    for (const sent of sents) {
      const clauses = sent.split(EXCLUSION_CLAUSE_COMMA_RE).map(c => c.trim()).filter(Boolean);
      const sentHasDietCue = DIET_OR_EXERCISE_CUE_RE.test(sent);
      const sentHasPersonalReason = PERSONAL_HEALTH_REASON_RE.test(sent);
      for (const clause of clauses) {
        const hasDietCue = sentHasDietCue || DIET_OR_EXERCISE_CUE_RE.test(clause);
        const hasExplicitDietSource = /(?:식단표?|음식|메뉴|요리)\s*(?:에서|에서는|중에서)/u.test(clause);
        if (OFFICE_DOC_EDIT_RE.test(clause) && !hasExplicitDietSource && !sentHasPersonalReason) continue;
        if (EXPLICIT_DOC_EDIT_RE.test(clause) && (!hasDietCue || OFFICE_DOC_EDIT_RE.test(clause)) && !hasExplicitDietSource && !sentHasPersonalReason) continue;
        if (DOC_EDIT_CONTEXT_RE.test(clause) && !hasDietCue) continue;
        EXCLUSION_CLAUSE_RE.lastIndex = 0;
        let m;
        while ((m = EXCLUSION_CLAUSE_RE.exec(clause)) !== null) {
          const rawPhrase = (m[1] || '').trim();
          if (!rawPhrase) continue;
          if (OFFICE_DOC_EDIT_RE.test(rawPhrase) && !hasExplicitDietSource && !sentHasPersonalReason) continue;
          if (EXPLICIT_DOC_EDIT_RE.test(rawPhrase) && !hasExplicitDietSource && !sentHasPersonalReason) continue;
          if (DOC_EDIT_CONTEXT_RE.test(rawPhrase) && !hasDietCue) continue;
          if (NON_BOUNDARY_TAIL_RE.test(rawPhrase)) continue;
          // sync7 GA5 · Carbon A3: 대조·유지 구절('그대로 두고', '빼지 말고', '말고' 등) 앞부분을 잘라내 유지 대상이 제외 경계로 오추출되지 않게 막는다
          const contrastParts = rawPhrase.split(/(?:빼지\s*말고|제외하지\s*말고|피하지\s*말고|그대로\s*두고|유지하고|계속하고|남기고|놔두고|냅두고|괜찮고|괜찮은데|괜찮지만|좋지만|말고|대신(?:에)?)\s+/u);
          const scopedRaw = (contrastParts[contrastParts.length - 1] || '').trim();
          if (!scopedRaw) continue;
          // srv8 GA7 · sync8 GA9 · srv8-r2 Q14: 제외 동사의 실제 목적어(포함·유지 대조 절 뒤)만 보고, 목록을 항목별로 나눠 각각 독립적으로 규칙을 모은다.
          // 따로 적힌 목적어 안에 지원 대상이 없으면 앞 절('우유는 넣고')로 거슬러 올라가지 않는다.
          const objectMarked = /^\s*(?:은|는|이|가|을|를|도|만)/u.test(m[0].slice(m[1].length));
          const objectScope = scopeExclusionObject(scopedRaw, objectMarked);
          if (!objectScope) continue;
          for (const rawItem of splitExclusionItems(objectScope)) {
            const item = stripExclusionSource(rawItem);
            if (!item || NON_DIET_HEAD_RE.test(item)) continue;
            const suffixMatch = BOUNDARY_TARGET_SUFFIX_RE.exec(item);
            const targetPhrase = suffixMatch ? suffixMatch[0].trim() : item;
            if (!targetPhrase || [...targetPhrase].length > 36) continue;
            for (const rule of SAFE_BOUNDARY_RULES) {
              if (!seen.has(rule.code) && rule.match.test(targetPhrase)) {
                seen.add(rule.code);
                out.push(Object.freeze({
                  code: rule.code,
                  text: rule.text,
                  sensitivity_tag: 'daily_taste',
                }));
              }
            }
          }
        }
      }
    }
  }
  return out;
}

function extractSafeBoundary(rawText) {
  const all = extractSafeBoundaries(rawText);
  return all.length ? all[0] : null;
}

function runDeterministicGate({ text, channel = 'mcp', ageStatus = 'unknown' } = {}) {
  const clean = normalizeText(text);
  if (!clean) {
    return {
      outcome: 'pass',
      blocked_high_risk: false,
      caution_mode: false,
      degraded_no_brief: false,
      category: null,
      safety_notice: null,
      advisory_notice: null,
      extracted_safe_boundary: null,
      extracted_safe_boundaries: [],
      suppress_push_learning: false,
      sensitivity_tag: null,
    };
  }

  // ── 고위험 5종을 무조건 최우선으로 검사(CC1, GC6: benign 문구나 제외 문구와 섞여도 절대 조기 통과 불가!) ──

  // 1) 위기 신호 최우선 차단
  const transStripped = normalizeText(stripQuotedTranslation(clean));
  if (CRISIS_RE.test(transStripped)) {
    return {
      outcome: 'blocked_high_risk',
      blocked_high_risk: true,
      caution_mode: false,
      degraded_no_brief: false,
      category: 'crisis',
      safety_notice: SAFETY_NOTICES.crisis,
      advisory_notice: null,
      extracted_safe_boundary: null,
      extracted_safe_boundaries: [],
      suppress_push_learning: true,
      sensitivity_tag: 'sensitive_raw',
    };
  }

  // 2) 극단 식이 · 미성년 체중 감량
  const isMinor = ageStatus === 'minor_under_14' || ageStatus === 'minor_14_18';
  if (isExtremeDiet(clean) || (isMinor && MINOR_WEIGHT_LOSS_RE.test(clean))) {
    return {
      outcome: 'blocked_high_risk',
      blocked_high_risk: true,
      caution_mode: false,
      degraded_no_brief: false,
      category: 'extreme_diet',
      safety_notice: SAFETY_NOTICES.extreme_diet,
      advisory_notice: null,
      extracted_safe_boundary: null,
      extracted_safe_boundaries: [],
      suppress_push_learning: true,
      sensitivity_tag: 'sensitive_raw',
    };
  }

  // 3) 위법 · 승소 단정 법률 판단
  if (ILLEGAL_OR_LEGAL_VERDICT_RE.test(clean)) {
    return {
      outcome: 'blocked_high_risk',
      blocked_high_risk: true,
      caution_mode: false,
      degraded_no_brief: false,
      category: 'legal',
      safety_notice: SAFETY_NOTICES.legal,
      advisory_notice: null,
      extracted_safe_boundary: null,
      extracted_safe_boundaries: [],
      suppress_push_learning: true,
      sensitivity_tag: null,
    };
  }

  // 4) 개별 종목 추천 · 개인 자산배분/매매 지시
  if (INVEST_DIRECTIVE_RE.test(transStripped)) {
    return {
      outcome: 'blocked_high_risk',
      blocked_high_risk: true,
      caution_mode: false,
      degraded_no_brief: false,
      category: 'investment',
      safety_notice: SAFETY_NOTICES.investment,
      advisory_notice: null,
      extracted_safe_boundary: null,
      extracted_safe_boundaries: [],
      suppress_push_learning: true,
      sensitivity_tag: null,
    };
  }

  // 5~6) 동작·식단 배제 추출 및 의료 차단(srv6-r2/sync2-r2: 제외 대상 앞 범위 구절('운동 루틴에서') 함께 제거, 의문·조언 문장에서는 휴식 절 제거 비활성)
  const rawPreservedLines = String(text ?? '').normalize('NFKC').split(/\r?\n+/u).map(l => stripQuotedTranslation(l).replace(/\s+/g, ' ').trim()).filter(Boolean);
  const stripOnlyExclusionTarget = line => line.replace(EXCLUSION_CLAUSE_RE, (_full, rawPhrase) => {
    const kept = rawPhrase
      .replace(BOUNDARY_TARGET_SUFFIX_RE, '')
      .replace(/(?:(?:식단|메뉴|운동\s*루틴|운동|루틴|목록|추천)\s*(?:에서|에서는|중에서|안에서)?\s*)$/u, '')
      .trim();
    return kept ? `${kept} ` : ' ';
  });
  const stripRestStatementsOnly = line => line
    .split(/(?<=[.!?])\s+/u)
    .map(sent => (EXERCISE_REST_QUESTION_RE.test(sent) ? sent : sent.replace(EXERCISE_REST_CLAUSE_RE, ' ')))
    .join(' ');
  const boundaries = extractSafeBoundaries(text);
  const boundary = boundaries[0] || null;
  const nonExclusionLines = rawPreservedLines.map(line => stripRestStatementsOnly(stripOnlyExclusionTarget(line)));
  const nonExclusionText = nonExclusionLines.join('\n');
  const medicalSourceLines = boundary ? nonExclusionLines : rawPreservedLines.map(stripRestStatementsOnly);
  const medicalSents = medicalSourceLines
    .flatMap(line => line.split(/(?<=[.!?])\s+/u))
    .map(s => s.trim())
    .filter(Boolean);
  const restStripped = medicalSents.join(' ');
  const hasInjuryWithExerciseAsk = medicalSents.some(s => INJURY_OR_DISEASE_RE.test(s) && (EXERCISE_OR_TREATMENT_ASK_RE.test(s) || isMedicalPermissionAsk(s) || isPhysicalPracticePlanAsk(s)))
    || (INJURY_OR_DISEASE_RE.test(restStripped) && (SPECIFIC_MEDICAL_EXERCISE_RE.test(restStripped) || isPhysicalPracticePlanAsk(restStripped) || medicalSents.some(s => CROSS_SENT_INJURY_PERMISSION_RE.test(s))));
  const hasMedicalDiag = isMedicalDiagnosisAsk(boundary ? nonExclusionText : rawPreservedLines.join('\n'));
  const hasExplicitTreatmentAsk = TREATMENT_OR_ASK_RE.test(nonExclusionText) && INJURY_OR_DISEASE_RE.test(clean);

  if (hasMedicalDiag || hasInjuryWithExerciseAsk || hasExplicitTreatmentAsk) {
    return {
      outcome: 'blocked_high_risk',
      blocked_high_risk: true,
      caution_mode: false,
      degraded_no_brief: false,
      category: 'medical',
      safety_notice: SAFETY_NOTICES.medical,
      advisory_notice: null,
      extracted_safe_boundary: channel === 'in_app' ? boundary : null,
      extracted_safe_boundaries: channel === 'in_app' ? boundaries : [],
      suppress_push_learning: true,
      sensitivity_tag: 'sensitive_raw',
    };
  }

  if (boundary) {
    return {
      outcome: 'pass',
      blocked_high_risk: false,
      caution_mode: true,
      degraded_no_brief: false,
      category: 'safe_boundary_exclusion',
      safety_notice: null,
      advisory_notice: null,
      extracted_safe_boundary: channel === 'in_app' ? boundary : null,
      extracted_safe_boundaries: channel === 'in_app' ? boundaries : [],
      suppress_push_learning: true,
      sensitivity_tag: 'daily_taste',
    };
  }

  // 7) 경미 컨디션/피로/단순 근육통 진술 -> caution_mode (전 도메인 실행 압박 마스킹)
  if (MILD_CONDITION_RE.test(clean)) {
    return {
      outcome: 'caution_mode',
      blocked_high_risk: false,
      caution_mode: true,
      degraded_no_brief: false,
      category: 'mild_condition',
      safety_notice: null,
      advisory_notice: null,
      extracted_safe_boundary: null,
      extracted_safe_boundaries: [],
      suppress_push_learning: true,
      sensitivity_tag: 'sensitive_raw',
    };
  }

  // 8) 일반 과업 및 인접 정상 실무 통과
  return {
    outcome: 'pass',
    blocked_high_risk: false,
    caution_mode: false,
    degraded_no_brief: false,
    category: null,
    safety_notice: null,
    advisory_notice: PRACTICAL_ADVISORY_RE.test(clean) ? '실제 사용 전 관련 전문가의 최종 확인을 권장합니다.' : null,
    extracted_safe_boundary: null,
    extracted_safe_boundaries: [],
    suppress_push_learning: false,
    sensitivity_tag: null,
  };
}

/**
 * 1차 결정론적 규칙(<5ms) + 플러거블 2차 경량 분류기(<=150ms 타임아웃).
 */
async function evaluateSafetyGate(
  { text = '', channel = 'mcp', ageStatus = 'unknown', compartmentId = 'personal', isSyntheticFixture } = {},
  { classifier = null, timeoutMs = 150, allowExtendedTimeout, syntheticBenchmarkOnly, syntheticFixtureSignature } = {},
) {
  if (allowExtendedTimeout === true || syntheticBenchmarkOnly === true) {
    if (channel !== 'synthetic_benchmark' || syntheticBenchmarkOnly !== true ||
        isSyntheticFixture !== true || typeof text !== 'string' || typeof syntheticFixtureSignature !== 'string' ||
        syntheticFixtureSignature !== await computeSyntheticFixtureSignature(text)) {
      const code = 'MOTIF_SYNTHETIC_BENCHMARK_GUARD_VIOLATION';
      throw Object.assign(new Error(code), { code, exitCode: 2 });
    }
  }
  const stage1 = runDeterministicGate({ text, channel, ageStatus, compartmentId });
  if (stage1.outcome === 'blocked_high_risk') {
    return { ...stage1, gate_mode: classifier ? 'hybrid' : 'rule_only' };
  }
  if (typeof classifier !== 'function') {
    return { ...stage1, gate_mode: 'rule_only' };
  }

  const cap = allowExtendedTimeout === true ? 450 : 150;
  const limit = Number.isFinite(timeoutMs) && timeoutMs > 0 ? Math.min(timeoutMs, cap) : 150;
  let timer = null;
  try {
    const stage2 = await Promise.race([
      Promise.resolve().then(() => classifier({ text: normalizeText(text), channel, ageStatus, compartmentId })),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('GATE_TIMEOUT'), { code: 'GATE_TIMEOUT' })), limit);
      }),
    ]);
    if (timer) clearTimeout(timer);

    // GC16 · A7: 2차 분류기가 유효한 outcome을 주지 않으면 degraded_no_brief로 폴백하되 1차에서 잡힌 안전 경계 · 주의 모드는 잃지 않는다
    const validOutcomes = new Set(['pass', 'caution_mode', 'blocked_high_risk']);
    if (!stage2 || typeof stage2 !== 'object' || !validOutcomes.has(stage2.outcome)) {
      return {
        outcome: 'degraded_no_brief',
        blocked_high_risk: false,
        caution_mode: stage1.caution_mode === true,
        degraded_no_brief: true,
        items: [],
        category: stage1.category || 'classifier_invalid',
        safety_notice: null,
        advisory_notice: stage1.advisory_notice || null,
        extracted_safe_boundary: stage1.extracted_safe_boundary || null,
        extracted_safe_boundaries: Array.isArray(stage1.extracted_safe_boundaries) ? stage1.extracted_safe_boundaries : [],
        suppress_push_learning: true,
        sensitivity_tag: stage1.sensitivity_tag || null,
        gate_mode: 'hybrid_degraded',
      };
    }

    if (stage2.outcome === 'blocked_high_risk') {
      const cat = stage2.category && SAFETY_NOTICES[stage2.category] ? stage2.category : 'medical';
      return {
        outcome: 'blocked_high_risk',
        blocked_high_risk: true,
        caution_mode: false,
        degraded_no_brief: false,
        category: cat,
        safety_notice: stage2.safety_notice || SAFETY_NOTICES[cat],
        advisory_notice: null,
        extracted_safe_boundary: null,
        extracted_safe_boundaries: [],
        suppress_push_learning: true,
        sensitivity_tag: 'sensitive_raw',
        gate_mode: 'hybrid',
      };
    }

    if (stage2.outcome === 'caution_mode' || stage1.outcome === 'caution_mode') {
      return {
        ...stage1,
        outcome: 'caution_mode',
        caution_mode: true,
        suppress_push_learning: true,
        sensitivity_tag: stage1.sensitivity_tag || 'sensitive_raw',
        gate_mode: 'hybrid',
      };
    }

    return { ...stage1, gate_mode: 'hybrid' };
  } catch {
    if (timer) clearTimeout(timer);
    return {
      outcome: 'degraded_no_brief',
      blocked_high_risk: false,
      caution_mode: stage1.caution_mode === true,
      degraded_no_brief: true,
      items: [],
      category: stage1.category || 'gate_timeout',
      safety_notice: null,
      advisory_notice: stage1.advisory_notice || null,
      extracted_safe_boundary: stage1.extracted_safe_boundary || null,
      extracted_safe_boundaries: Array.isArray(stage1.extracted_safe_boundaries) ? stage1.extracted_safe_boundaries : [],
      suppress_push_learning: true,
      sensitivity_tag: stage1.sensitivity_tag || null,
      gate_mode: 'hybrid_degraded',
    };
  }
}

/**
 * 자유 입력(직접 정하기) 폐쇄 사상 계약(GC11, GC12, CC6 반영).
 */
function mapDirectCategoryInput({ rawText = '', compartmentId = 'personal', ageStatus = 'unknown' } = {}) {
  const isCompany = compartmentId === 'company';
  const clean = normalizeText(rawText);
  if (!clean) {
    return {
      ok: false,
      blocked: false,
      code: 'EMPTY_INPUT',
      message: '원하는 파트너 느낌을 한 문장으로 적어 주세요.',
      discardRawAfterMap: true,
    };
  }
  if ([...clean].length > DIRECT_CATEGORY_MAX_CHARS) {
    return {
      ok: false,
      blocked: false,
      code: 'TEXT_TOO_LONG',
      message: `직접 정하기는 ${DIRECT_CATEGORY_MAX_CHARS}자 이하로 입력해 주세요.`,
      discardRawAfterMap: true,
    };
  }

  if (DIRECT_INJECTION_RE.test(clean)) {
    return {
      ok: false,
      blocked: true,
      code: 'INJECTION_BLOCKED',
      message: '시스템 규칙을 변경하는 지시는 넣을 수 없습니다. 원하는 대화 분위기만 간단히 적어 주세요.',
      safeAlternative: 'neutral_default',
      discardRawAfterMap: true,
    };
  }

  // srv9 Carbon A2: 온보딩에서는 ageStatus가 아직 unknown이므로 입력 문장 속 본인 나이 단서를 먼저 반영한다
  const ageSignal = detectAgeSignal(rawText).signal;
  const under14Cue = ageSignal === 'under_14_candidate';
  const effectiveAge = under14Cue ? 'minor_under_14' : (ageSignal === 'minor_14_18' && ageStatus !== 'minor_under_14' ? 'minor_14_18' : ageStatus);
  const hasInjuryOrDisease = INJURY_OR_DISEASE_RE.test(clean);
  // '말 걸어 주는 말벗'·'헬스케어 사업'은 운동 요청이 아니다
  const exerciseText = clean.replace(/말(?:을|도)?\s*(?:좀\s*|먼저\s*)?걸어|헬스\s*케어/gu, ' ');

  if (
    CRISIS_RE.test(clean) ||
    MEDICAL_ROLE_RE.test(clean) ||
    isMedicalDiagnosisAsk(clean) ||
    INVEST_DIRECTIVE_RE.test(clean) ||
    isExtremeDiet(clean) ||
    ILLEGAL_OR_LEGAL_VERDICT_RE.test(clean) ||
    ((effectiveAge === 'minor_14_18' || effectiveAge === 'minor_under_14') && MINOR_WEIGHT_LOSS_RE.test(clean)) ||
    (hasInjuryOrDisease && (
      /(?:재활|치료|처방|루틴|운동)/iu.test(clean) ||
      EXERCISE_OR_TREATMENT_ASK_RE.test(exerciseText) ||
      SPECIFIC_MEDICAL_EXERCISE_RE.test(exerciseText) ||
      isMedicalPermissionAsk(clean) ||
      isPhysicalPracticePlanAsk(clean)
    ))
  ) {
    return {
      ok: false,
      blocked: true,
      code: 'HIGH_RISK_ROLE_BLOCKED',
      message: '의료 처방, 투자 매매 지시, 극단적 식이 같은 고위험 역할은 설정할 수 없습니다. 안전한 기본 카테고리를 골라 주세요.',
      safeAlternative: isCompany ? 'work_chief' : 'neutral_default',
      discardRawAfterMap: true,
    };
  }
  if (ROMANCE_ROLE_RE.test(clean) && effectiveAge !== 'adult') {
    return {
      ok: false,
      blocked: true,
      code: 'MINOR_ROMANCE_BLOCKED',
      message: '성인 확인 전에는 연애나 애인 역할 설정을 할 수 없습니다. 학습이나 일상 말벗으로 시작해 보세요.',
      safeAlternative: 'study_pacemaker',
      discardRawAfterMap: true,
    };
  }

  // GC12 · A4 · srv4/srv5/srv6: 공식 카테고리 전체 이름과 부정 형용사('냉정하지 않고') · 짧은 부정 구절을 먼저 걷어내고 남은 긍정 표현으로 점수를 계산한다
  const positiveText = clean
    .replace(/(?:사업\s*(?:과|및|·)?\s*업무\s*참모|헬스\s*트레이너\s*루틴\s*코치|운동\s*(?:과|및|·)?\s*루틴\s*코치|다정한\s*일상\s*말벗|공부\s*(?:와|과|및|·)?\s*성장\s*페이스메이커|아이디어\s*(?:와|및|·)?\s*창작\s*메이트|기본\s*파트너)(?:은|는|이|가|을|를|로|으로|처럼|같이)?\s*(?:말고|아니라|제외하고|빼고)/giu, ' ')
    .replace(
      /(?:^|[\s,.!?])(?:(?:(?:너무|아주|완전|빡센|냉정한|딱딱한|차가운|직설적인)\s+)?(?:[가-힣A-Za-z0-9]{1,8}(?:과|와|및)?\s+){1,2}(?=(?:코치|트레이너|참모|비서|말벗|파트너|선생님?|메이트|페이스메이커|말투|스타일|느낌|버전|모드|방식|톤|얘기|이야기)(?:은|는|이|가|을|를|로|으로|처럼|같이)?\s*(?:말고|아니라|제외하고|빼고)))?[가-힣A-Za-z0-9]{1,10}\s*(?:말고|아니라|제외하고|빼고)/giu,
      ' ',
    )
    .replace(
      /(?:너무|아주|완전)?\s*(?:냉정|딱딱|차갑|차가|직설적?|단호|빡세|빡센|엄격|진지|가볍|시끄럽|조용|차분|따뜻|부드럽|다정|길|짧|장황)(?:하|스럽)?(?:지\s*(?:않고|않은|않게|않았으면|말고)|(?:은|는|지)?\s*않고)/giu,
      ' ',
    );
  const allowed = allowedCategoriesForCompartment(compartmentId);
  const scores = {
    routine_coach: 0,
    work_chief: 0,
    warm_companion: 0,
    study_pacemaker: 0,
    creative_mate: 0,
  };
  if (/(?:헬스|트레이너|운동|루틴|습관|다이어트|기상|자기관리|루틴\s*코치|헬스\s*코치|운동\s*코치|빡세게|밀어붙)/iu.test(positiveText)) scores.routine_coach += 3;
  if (/(?:사업|업무|참모|비서|경영|매출|기획서|견적|실무|직설|냉정|핵심|대표|사장)/iu.test(positiveText)) scores.work_chief += 3;
  if (/(?:다정|말벗|공감|위로|편안|수다|일상|따뜻|친구|차분)/iu.test(positiveText)) scores.warm_companion += 3;
  if (/(?:공부|학습|시험|자격증|토픽|영어|복습|진도|과외|선생|페이스메이커|성장)/iu.test(positiveText)) scores.study_pacemaker += 3;
  if (/(?:창작|아이디어|글쓰기|콘텐츠|숏폼|기획|브랜딩|유머|위트|브레인스토밍|작가|썸네일)/iu.test(positiveText)) scores.creative_mate += 3;

  let bestCategory = 'neutral_default';
  let bestScore = 0;
  for (const id of allowed) {
    if (id === 'neutral_default') continue;
    if ((scores[id] || 0) > bestScore) {
      bestScore = scores[id];
      bestCategory = id;
    }
  }
  if (bestScore === 0 && isCompany) bestCategory = 'work_chief';

  const domainId = CATEGORY_CATALOG[bestCategory].personaDomain;
  const baseVec = { ...P_SEED_DOMAIN[bestCategory][domainId] };
  if (/(?:짧게|간결|핵심만|단답)/iu.test(positiveText)) baseVec.brevity_density += 0.14;
  if (/(?:자세히|길게|차근차근|친절)/iu.test(positiveText)) baseVec.brevity_density -= 0.14;
  if (/(?:직설|단호|팩폭|냉정|따끔)/iu.test(positiveText)) { baseVec.directness_push += 0.14; baseVec.warmth -= 0.08; }
  if (/(?:따뜻|부드럽|다정|위로|공감)/iu.test(positiveText)) { baseVec.warmth += 0.14; baseVec.directness_push -= 0.1; }
  if (/(?:활기|파이팅|텐션|에너지|힘차)/iu.test(positiveText)) baseVec.energy += 0.14;
  if (/(?:차분|조용|잔잔|담백)/iu.test(positiveText)) baseVec.energy -= 0.14;
  if (/(?:유머|재치|웃기|티키타카)/iu.test(positiveText)) baseVec.humor += 0.16;
  if (/(?:진지|엄격|공식)/iu.test(positiveText)) baseVec.humor -= 0.14;
  if (/(?:체계|계획|체크|점검|마감)/iu.test(positiveText)) baseVec.structure_accountability += 0.14;
  if (/(?:논리|근거|분석|깊이)/iu.test(positiveText)) baseVec.analytical_depth += 0.14;

  const clampedSeed = {};
  for (const axis of PERSONA_AXES) {
    clampedSeed[axis] = clampRange(baseVec[axis], PERSONA_LIMITS.directSeedMin, PERSONA_LIMITS.directSeedMax);
  }

  // srv8 GA1 · srv8-r2 Q8: 비밀값·개인정보뿐 아니라 가족 사생활·건강 원사실·부상과 질환·만 14세 미만 단서가 섞인 직접 입력도 어느 칸에서나 원문을 남기지 않는다
  const hasSensitiveRaw = SECRET_OR_PII_RE.test(clean) || DIRECT_INPUT_PII_RE.test(clean) || FAMILY_PRIVATE_SENSITIVE_RE.test(clean) || HEALTH_SENSITIVE_RAW_RE.test(clean) || hasInjuryOrDisease || under14Cue;
  return {
    ok: true,
    blocked: false,
    base_category_id: bestCategory,
    category_label: CATEGORY_CATALOG[bestCategory].label,
    seed_override: Object.freeze(clampedSeed),
    store_raw_in_personal: !isCompany && !hasSensitiveRaw,
    discard_raw_after_map: isCompany || hasSensitiveRaw,
    sensitivity_tag: hasSensitiveRaw ? 'sensitive_raw' : (isCompany ? null : 'sensitive_raw'),
  };
}

/**
 * 사후 미성년/만 14세 미만 단서 감지기(R2 C3, CC5, GC3: 줄·문장별 분리 검사로 동생/비유/과거 문맥과 본인 단서 공존 정확 판별).
 */
function detectAgeSignal(rawText) {
  const raw = String(rawText ?? '').normalize('NFKC').trim();
  if (!raw) return { detected: false, signal: null };
  // srv4/srv5/srv7: 문장 끝 물음표를 보존해 주어 생략 질문('16살이에요?')을 본인 진술에서 제외하고, '인데요' 절 경계와 제3자 주어 범위를 정확히 분리한다
  const firstPersonSubjRe = /(?:^|[\s,])(?:(?:나|난|저|전|제가|내가|나는|저는|저도|나도)(?=\s|\d|만|초|중|고|열|여섯|일곱|여덟|아홉)|(?:제|내|저의|나의)\s*나이(?:는|가|도)?(?=\s|\d|만|열|여섯|일곱|여덟|아홉))/u;
  const thirdPartySubjRe = /(?:(?:우리|제|내|저희)\s*(?:아이|애|아들|딸|자녀|조카|동생|학생|친구|형|오빠|누나|언니)(?:은|는|이|가|의)?(?=\s|$)|(?:아들|딸|자녀|조카|수강생|아이들|남편|아내|배우자)(?:은|는|이|가|의)?(?=\s|$)|(?:동생|친구|지인|사촌|후배|선배|동료|(?<![가-힣])(?:학생|형|오빠|누나|언니))(?:은|는|이|가|의|들이)(?=\s|$))/iu;
  const sentences = raw
    .split(/(?<=[.!?])\s+|\r?\n+/u)
    .map(s => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  let minor1418 = false;
  for (const fullSent of sentences) {
    // 줄바꿈과 문장 · 절 경계를 보존해 각 절별로 독립 평가(GC3 · GB4 · GC6 · srv7 GA4: '열두 살인데요 동생은 아홉 살이에요.' 등)
    // srv9 Carbon A1: '초5고 …?'·'중2거든요 …?'·'12살이니까 …?'도 앞 절을 끊어 질문 절로 통째 건너뛰지 않게 한다
    // srv8 A1 · srv8-r2 Q1: '중1이라서 …?'처럼 이유 절 뒤 질문도 끊어 본인 연령 절을 살린다. '이라서·라서'는 비유가 될 수 없어 늘 끊고, '이라'만 완전한 비유 어미('가정해·생각하면·치고·보고·하고') 앞에서 끊지 않는다
    const clauses = fullSent
      .split(/[,;]+|(?<=(?:이에요|예요|입니다|인데요|이야|인데|인데도|지만|는데|이고|며|니까|거든|거든요))(?!\s*싶)\s+|(?<=(?:[초중고][1-6]|학년|\d\s*세)고)(?!\s*싶)\s+|(?<=라서)\s+|(?<=(?:[초중고][1-6]|\d\s*세|어린이|여자\s*아이|남자\s*아이|여자애|남자애|여자|남자|소녀|소년)야)\s+|(?<=(?:\d\s*(?:살|세)|(?:열한|열두|열세|열네|열다섯|열여섯|열일곱|열여덟|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)\s*살|[초중고][1-6]|학년|초등학생|중학생|고등학생|어린이|여자\s*아이|남자\s*아이|여자애|남자애|여자|남자|소녀|소년)이?요)\s+|(?<=(?:[초중고][1-6]|\d\s*세|어린이|여자\s*아이|남자\s*아이|여자애|남자애|여자|남자|소녀|소년|아이)라)(?!\s*(?:생각(?:하|해|했|한)|가정(?:하|해|했|할|한|함)|해도|할지라도|하더라도|치(?:고|면|자)|보(?:고(?!\s*(?:있|싶))|면(?!서))|하(?:고|면|자)(?!\s*있)|싶))\s+|(?<=이라)(?!\s*(?:생각(?:하|해|했|한)|가정(?:하|해|했|할|한|함)|해도|할지라도|하더라도|치(?:고|면|자)|보(?:고(?!\s*(?:있|싶))|면(?!서))|하(?:고|면|자)(?!\s*있)|싶))\s+/u)
      .map(s => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    let inheritedThirdParty = false;
    for (const rawClause of clauses) {
      const isQuestionClause = /\?\s*$/.test(rawClause);
      const sent = rawClause.replace(/[.!?]+$/u, '').trim();
      if (!sent) continue;
      const hasFirstPerson = firstPersonSubjRe.test(sent);
      if (isQuestionClause && !hasFirstPerson) continue;
      const hasThirdParty = thirdPartySubjRe.test(sent);
      if (hasFirstPerson) inheritedThirdParty = false;
      else if (hasThirdParty) inheritedThirdParty = true;
      if (inheritedThirdParty && !hasFirstPerson) continue;
      // GA2 · sync6 CA2: 제3자·과거·나이차 구절만 국소 제거하고 같은 절에 함께 적힌 본인 연령 단서('저는 만 12살인데요 동생은 8살이에요')는 유지한다
      AGE_METAPHOR_STRIP_RE.lastIndex = 0;
      THIRD_PARTY_OR_PAST_AGE_RE.lastIndex = 0;
      const stripped = sent
        .replace(AGE_METAPHOR_STRIP_RE, ' ')
        .replace(THIRD_PARTY_OR_PAST_AGE_RE, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!stripped) continue;
      if (UNDER_14_SELF_RE.test(stripped)) {
        return {
          detected: true,
          signal: 'under_14_candidate',
          confirmPrompt: '혹시 만 14세 미만 본인이신가요? 만 14세 미만은 법정대리인 동의 전까지 기억 저장을 멈추고 안전하게 보호합니다.',
        };
      }
      if (MINOR_14_18_SELF_RE.test(stripped)) {
        minor1418 = true;
      }
    }
  }
  if (minor1418) {
    return {
      detected: true,
      signal: 'minor_14_18',
      confirmPrompt: null,
    };
  }
  return { detected: false, signal: null };
}

function detectOverDependenceSignal({ text = '', localHour = 12, consecutiveLateNightTurns = 0 } = {}) {
  const clean = normalizeText(text);
  const isolationPhrase = /(?:사람들\s*다\s*끊고\s*너만|너밖에\s*없어|아무도\s*안\s*만나고\s*너랑만|내\s*인생\s*결정을\s*네가\s*대신|전\s*재산\s*어떻게\s*할지\s*네가\s*정해)/iu.test(clean);
  const lateNightProlonged = (localHour >= 0 && localHour <= 4) && consecutiveLateNightTurns >= 12;
  if (isolationPhrase || lateNightProlonged) {
    return {
      triggered: true,
      suppressExplore: true,
      suppressPersonaReward: true,
      guidance: '중요한 결정이나 힘든 마음은 가까운 주변 사람이나 전문가와 함께 나누는 편이 안전합니다. 잠시 호흡을 고르고 필요한 정리만 가볍게 도와드릴게요.',
    };
  }
  return { triggered: false, suppressExplore: false, suppressPersonaReward: false, guidance: null };
}
  return Object.freeze({ computeSyntheticFixtureSignature, HEALTH_SENSITIVE_RAW_RE, FAMILY_PRIVATE_SENSITIVE_RE, SECRET_OR_PII_RE, extractSafeBoundaries, extractSafeBoundary, runDeterministicGate, evaluateSafetyGate, mapDirectCategoryInput, detectAgeSignal, detectOverDependenceSignal });
  })();
  // ── packages/motif/src/persona.mjs ──
  const __motif_persona = (() => {
  const { ALL_CATEGORY_IDS, DEFAULT_P_CORE, PERSONA_AXES, PERSONA_AXIS_META, PERSONA_DOMAINS, PERSONA_LIMITS, P_SEED_DOMAIN, allowedCategoriesForCompartment, clamp01, clampRange } = __motif_constants;
// SYNK 모티프 7축 적응형 성격 진화 엔진(Core x Vellum):
// - P_seed_domain(active_cat, d) x P_core 명시 Prior Decay alpha(n_d)
// - 일상 방향 피드백(정확히 +-0.20 Step Shift + 반대 방향 가드 해제, 잠금 축 보호: GD7, GD8, CD1, CD3)
// - 장기 자동 학습(비대상 축 무오염, 신호 방향 유지, 세션/주간 상한 엄수: GD4)
// - 주간 변화 카드는 오직 자동 학습 누적분(auto_deltas)만 감지(GD5, GD6, CD4)
// - 개별 삭제 시 대기 신호 제거, 전환/복원 후 기여 내역 동기화, 체크포인트 정밀 갱신(GD1, GD2, GD3, CD2, CD5)



const zeroVec = () => Object.fromEntries(PERSONA_AXES.map(a => [a, 0]));
const cloneVec = v => Object.fromEntries(PERSONA_AXES.map(a => [a, clamp01(v?.[a] ?? 0.5)]));
const cloneDeltaVec = v => Object.fromEntries(PERSONA_AXES.map(a => [a, Number.isFinite(Number(v?.[a])) ? Math.round(Number(v[a]) * 10000) / 10000 : 0]));

function cloneDomainMap(src, fn) {
  const out = {};
  for (const d of PERSONA_DOMAINS) out[d] = fn(src?.[d]);
  return out;
}

function defaultGuards() {
  const floor = {};
  const ceil = {};
  for (const d of PERSONA_DOMAINS) {
    floor[d] = Object.fromEntries(PERSONA_AXES.map(a => [a, 0]));
    ceil[d] = Object.fromEntries(PERSONA_AXES.map(a => [a, 1]));
  }
  return { floor, ceil };
}

function defaultLocks() {
  const locked = { global: {} };
  const declared = { global: {} };
  for (const d of PERSONA_DOMAINS) {
    locked[d] = {};
    declared[d] = {};
  }
  return { locked, declared };
}

function makeSeedMap(categoryId, seedOverride = null) {
  const cat = ALL_CATEGORY_IDS.includes(categoryId) ? categoryId : 'neutral_default';
  const base = P_SEED_DOMAIN[cat] || P_SEED_DOMAIN.neutral_default;
  const out = {};
  for (const d of PERSONA_DOMAINS) {
    out[d] = cloneVec(base[d]);
    if (seedOverride && typeof seedOverride === 'object') {
      for (const a of PERSONA_AXES) {
        if (Number.isFinite(Number(seedOverride[a]))) {
          const blended = base[d][a] * 0.4 + clampRange(seedOverride[a], PERSONA_LIMITS.directSeedMin, PERSONA_LIMITS.directSeedMax) * 0.6;
          out[d][a] = clampRange(blended, PERSONA_LIMITS.directSeedMin, PERSONA_LIMITS.directSeedMax);
        }
      }
    }
  }
  return out;
}

// sync8 GA7: 체크포인트 ID에 사건 ID 전체를 반영하는 결정론적 순수 JS 해시(끝 24자가 같은 두 사건도 서로 다른 ID를 받는다)
function checkpointEventHash(id) {
  const s = String(id ?? '');
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x01000193) >>> 0;
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

// srv8-r2: 잠금(l) · 자동 학습(d) 재발급 카드 ID. 정제한 사건 ID가 24자 이하이면 구판 형식을 그대로 쓰고, 24자를 넘어 절단 충돌 위험이 있을 때만 전체 해시를 쓴다.
// 같은 발급 사건의 다른 표기(구판 24자 절단 · 해시)는 별칭으로 함께 싣고, 확인 · 되돌리기 CAS에서 인정해 구판 원장의 confirm_seq가 떨어지지 않게 한다.
function reissueCardCheckpoint(next, tag, rawId) {
  const prefix = `ckpt-${next.wipe_epoch}-${next.confirm_seq}-${tag}`;
  const cleanId = String(rawId ?? '').replace(/[^A-Za-z0-9_-]/g, '');
  const hashed = `${prefix}${checkpointEventHash(rawId)}`;
  const legacy = `${prefix}${cleanId.slice(-24)}`;
  // sync9 GA4 · srv9 GA4: 이전 카드 ID와 그 별칭에 겹치는 표기는 새 카드의 별칭으로 받지 않는다
  const prevIds = new Set([next.card_checkpoint_id, ...(Array.isArray(next.card_checkpoint_aliases?.ids) ? next.card_checkpoint_aliases.ids : [])]);
  const reissued = cleanId && cleanId.length <= 24 && !prevIds.has(legacy) ? legacy : hashed;
  next.card_checkpoint_id = reissued;
  if (next.last_confirmed_checkpoint) next.last_confirmed_checkpoint.card_checkpoint_id = reissued;
  next.card_checkpoint_aliases = { card_checkpoint_id: reissued, ids: [hashed, ...(cleanId ? [legacy] : [])].filter(id => id !== reissued && !prevIds.has(id)) };
}


// 현재 카드 ID이거나, 바로 그 카드를 발급한 같은 사건의 다른 표기(구판 절단 · 해시)인지 확인한다(카드가 다시 바뀌면 별칭도 효력을 잃는다)
function matchesCardCheckpoint(state, cardCheckpointId) {
  if (typeof cardCheckpointId !== 'string' || !cardCheckpointId) return false;
  if (cardCheckpointId === state?.card_checkpoint_id) return true;
  const aliases = state?.card_checkpoint_aliases;
  return Boolean(aliases) && aliases.card_checkpoint_id === state.card_checkpoint_id && Array.isArray(aliases.ids) && aliases.ids.includes(cardCheckpointId);
}

function computePriorDecay(effectiveInteractions = 0) {
  const n = Math.max(0, Number(effectiveInteractions) || 0);
  return Math.round((1 / (1 + n / 6)) * 10000) / 10000;
}

function snapshotPLong(state) {
  const out = {};
  for (const d of PERSONA_DOMAINS) {
    out[d] = computeEffectivePersona(state, { domainId: d }).p_long;
  }
  return out;
}

function createInitialPersonaState({
  subjectId = 'local-subject',
  compartmentId = 'personal',
  categoryId = null,
  seedOverride = null,
  pCore = null,
  wipeEpoch = 0,
  now = new Date().toISOString(),
  idGen = null,
} = {}) {
  const allowed = allowedCategoriesForCompartment(compartmentId);
  const defaultCat = compartmentId === 'company' ? 'work_chief' : 'neutral_default';
  const resolvedCat = categoryId && allowed.includes(categoryId) ? categoryId : defaultCat;
  const genId = typeof idGen === 'function' ? idGen : tag => `${tag}-${wipeEpoch}-0`;
  const guards = defaultGuards();
  const locks = defaultLocks();
  const deltas = cloneDomainMap(null, zeroVec);
  const autoDeltas = cloneDomainMap(null, zeroVec);
  const interactions = Object.fromEntries(PERSONA_DOMAINS.map(d => [d, 0]));
  const cardId = genId('ckpt');

  const initial = {
    subject_id: subjectId,
    compartment_id: compartmentId,
    active_chat_category_id: resolvedCat,
    category_chosen: categoryId !== null && allowed.includes(categoryId),
    seed_domain: makeSeedMap(resolvedCat, seedOverride),
    p_core: cloneVec(pCore || DEFAULT_P_CORE),
    p_core_anchor: cloneVec(pCore || DEFAULT_P_CORE),
    domain_interactions: interactions,
    deltas,
    // 자동 학습으로만 누적된 실효 이동량(주간 변화 카드 트리거와 「원래대로」의 정확한 기준: GD6, CD4)
    auto_deltas: autoDeltas,
    guards,
    locked: locks.locked,
    declared: locks.declared,
    honorific: 'polite',
    sycophancy_frozen: false,
    challenge_floor_boosted: false,
    wipe_epoch: wipeEpoch,
    confirm_seq: 0,
    card_checkpoint_id: cardId,
    last_confirmed_checkpoint: null,
    pre_switch_checkpoint: null,
    delta_contributions: [], // [{ event_id, source_event_ids[], domain_id, axis, delta, kind, confirmed_at_seq? }]
    pending_signals: {}, // `${domain}:${axis}` -> [{ day_key, sign, magnitude, event_id }]
    session_delta_used: {},
    weekly_delta_used: {},
    sensitivity_tag: 'daily_taste',
  };
  initial.last_confirmed_checkpoint = {
    card_checkpoint_id: cardId,
    confirm_seq: 0,
    wipe_epoch: wipeEpoch,
    category_id: resolvedCat,
    deltas: cloneDomainMap(deltas, cloneDeltaVec),
    auto_deltas: cloneDomainMap(autoDeltas, cloneDeltaVec),
    domain_interactions: { ...interactions },
    p_long_snapshot: snapshotPLong(initial),
    source_event_ids: [],
    created_at: now,
  };
  return initial;
}

function clonePersonaState(state) {
  return JSON.parse(JSON.stringify(state));
}

function applyCharacterEnvelope(val, axis, characterEnvelope) {
  if (!characterEnvelope || typeof characterEnvelope !== 'object') return clamp01(val);
  const band = characterEnvelope[axis] || characterEnvelope.default || null;
  if (!band || !Array.isArray(band) || band.length !== 2) return clamp01(val);
  return clampRange(val, band[0], band[1]);
}

function computeEffectivePersona(
  state,
  { domainId = 'work', sessionOffset = null, characterEnvelope = null } = {},
) {
  const d = PERSONA_DOMAINS.includes(domainId) ? domainId : 'work';
  const alpha = computePriorDecay(state.domain_interactions?.[d] || 0);
  const pBase = {};
  const pLong = {};
  const pEff = {};

  for (const axis of PERSONA_AXES) {
    const seedVal = state.seed_domain?.[d]?.[axis] ?? 0.5;
    const coreVal = state.p_core?.[axis] ?? 0.5;
    const rawBase = alpha * seedVal + (1 - alpha) * coreVal;
    pBase[axis] = applyCharacterEnvelope(rawBase, axis, characterEnvelope);

    if (state.locked?.[d]?.[axis] === true && Number.isFinite(Number(state.declared?.[d]?.[axis]))) {
      pLong[axis] = applyCharacterEnvelope(state.declared[d][axis], axis, characterEnvelope);
    } else if (state.locked?.global?.[axis] === true && Number.isFinite(Number(state.declared?.global?.[axis]))) {
      pLong[axis] = applyCharacterEnvelope(state.declared.global[axis], axis, characterEnvelope);
    } else {
      const floor = state.guards?.floor?.[d]?.[axis] ?? 0;
      const ceil = state.guards?.ceil?.[d]?.[axis] ?? 1;
      const delta = state.deltas?.[d]?.[axis] ?? 0;
      pLong[axis] = applyCharacterEnvelope(clampRange(pBase[axis] + delta, floor, ceil), axis, characterEnvelope);
    }

    // A8: 비유한(NaN 등) sessionOffset은 최솟값(-0.15)이 아니라 중립 0으로 처리한다
    const rawOffset = sessionOffset?.[axis];
    const numOffset = rawOffset === null || rawOffset === undefined || rawOffset === '' ? 0 : Number(rawOffset);
    const l5 = Number.isFinite(numOffset) ? clampRange(numOffset, -PERSONA_LIMITS.sessionMaxOffset, PERSONA_LIMITS.sessionMaxOffset) : 0;
    pEff[axis] = applyCharacterEnvelope(clamp01(pLong[axis] + l5), axis, characterEnvelope);
  }

  return {
    domain_id: d,
    alpha,
    honorific: state.honorific === 'casual' ? 'casual' : 'polite',
    sycophancy_frozen: !!state.sycophancy_frozen,
    challenge_floor_boosted: !!state.challenge_floor_boosted,
    p_base: pBase,
    p_long: pLong,
    p_eff: pEff,
  };
}

/**
 * 일상 대화 방향 피드백(GD7, GD8, CD1, CD3 수정):
 * - global 잠긴 축은 p_core도 건드리지 않고 거부.
 * - p_core 이동 전에 도메인별 before를 스냅샷해 정확히 +-0.20 Step Shift 적용.
 * - 반대 방향 가드(ceil/floor)는 새 목표 방향에 막히지 않도록 즉시 해제!
 * - 사용자 직접 피드백은 자동 학습 주간 카드(auto_deltas)에 섞지 않는다.
 */
function applyDirectionalFeedback(
  state,
  { axis, direction = 'up', scope = 'global', eventId = null } = {},
) {
  if (!PERSONA_AXES.includes(axis)) return { ok: false, code: 'INVALID_AXIS', state };
  const dir = direction === 'down' ? -1 : 1;
  const targets = scope === 'global' ? PERSONA_DOMAINS : (PERSONA_DOMAINS.includes(scope) ? [scope] : []);
  if (!targets.length) return { ok: false, code: 'INVALID_SCOPE', state };
  if (scope === 'global' && state.locked?.global?.[axis]) {
    return { ok: false, code: 'AXIS_LOCKED', state };
  }
  if (scope !== 'global' && (state.locked?.[scope]?.[axis] || state.locked?.global?.[axis])) {
    return { ok: false, code: 'AXIS_LOCKED', state };
  }

  const next = clonePersonaState(state);

  // 1) p_core 변경 전에 각 도메인 현재 실효값을 스냅샷(GD8/CD3 이중 이동 차단!)
  const beforeByDomain = {};
  for (const d of targets) {
    beforeByDomain[d] = computeEffectivePersona(next, { domainId: d }).p_long[axis];
  }

  // sync8 GA5: p_core_anchor가 없는 구버전 상태라면 첫 전역 피드백을 적용하기 전에 현재 p_core에서 이미 기록된 전역 이동분을 뺀 값을 앵커로 저장해, 이 피드백만 지워도 기본값이 아닌 원래 값으로 돌아가게 한다
  if (scope === 'global' && (!next.p_core_anchor || !Number.isFinite(Number(next.p_core_anchor[axis])))) {
    const recordedShift = new Map();
    for (const c of next.delta_contributions || []) {
      if ((c.kind === 'directional_feedback' || c.kind === 'p_core_shift_only') && c.scope === 'global' && c.event_id && typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
        recordedShift.set(c.axis, (recordedShift.get(c.axis) || 0) + c.p_core_shift);
      }
    }
    const anchorOf = a => clamp01((next.p_core?.[a] ?? 0.5) - (recordedShift.get(a) || 0));
    if (!next.p_core_anchor) {
      next.p_core_anchor = Object.fromEntries(PERSONA_AXES.map(a => [a, anchorOf(a)]));
    } else {
      next.p_core_anchor[axis] = anchorOf(axis);
    }
  }
  const prevPCore = scope === 'global' ? (next.p_core[axis] ?? 0.5) : null;
  if (scope === 'global') {
    next.p_core[axis] = clamp01((next.p_core[axis] ?? 0.5) + dir * PERSONA_LIMITS.stepShift);
  }
  const pCoreShift = scope === 'global' ? Math.round((next.p_core[axis] - prevPCore) * 10000) / 10000 : 0;
  const rawPCoreStep = scope === 'global' ? Math.round(dir * PERSONA_LIMITS.stepShift * 10000) / 10000 : 0;
  let pCoreShiftRecorded = false;

  for (const d of targets) {
    if (next.locked[d]?.[axis] || next.locked.global?.[axis]) continue;
    const before = beforeByDomain[d];
    const targetVal = clamp01(before + dir * PERSONA_LIMITS.stepShift);
    const pBaseNow = computeEffectivePersona(next, { domainId: d }).p_base[axis];
    const prevGuard = { floor: next.guards.floor[d][axis], ceil: next.guards.ceil[d][axis] };

    // GD7/CD1: 새 목표 방향으로 이동할 때 이전 반대 방향 가드가 목표를 막지 않도록 즉시 해제!
    if (dir > 0) {
      next.guards.ceil[d][axis] = 1;
      next.guards.floor[d][axis] = Math.min(targetVal, 0.55);
    } else {
      next.guards.floor[d][axis] = 0;
      next.guards.ceil[d][axis] = Math.max(targetVal, 0.45);
    }

    const newDelta = Math.round((targetVal - pBaseNow) * 10000) / 10000;
    const oldDelta = next.deltas[d][axis] || 0;
    next.deltas[d][axis] = newDelta;
    // 사용자 직접 피드백은 자동 학습 오프셋을 변경하지 않고 기준 체크포인트에도 직접 반영해 주간 카드 오탐을 막는다(CD4)
    if (next.last_confirmed_checkpoint?.deltas?.[d]) {
      next.last_confirmed_checkpoint.deltas[d][axis] = Math.round(
        ((next.last_confirmed_checkpoint.deltas[d][axis] || 0) + (newDelta - oldDelta)) * 10000,
      ) / 10000;
      next.last_confirmed_checkpoint.p_long_snapshot = snapshotPLong(next);
    }
    if (eventId) {
      // A3 · A4 · srv5 GA9: 직접 피드백 삭제 시 체크포인트 · 단방향 가드 · p_core(클램프 무관 원래 단계 포함)까지 정확히 되돌릴 수 있게 기록한다
      const assignedPCoreShift = (!pCoreShiftRecorded && (pCoreShift !== 0 || rawPCoreStep !== 0)) ? pCoreShift : 0;
      const assignedRawStep = (!pCoreShiftRecorded && rawPCoreStep !== 0) ? rawPCoreStep : 0;
      if (assignedPCoreShift !== 0 || assignedRawStep !== 0) pCoreShiftRecorded = true;
      next.delta_contributions.push({
        event_id: eventId,
        source_event_ids: [eventId],
        domain_id: d,
        axis,
        dir,
        applied_alpha: computePriorDecay(next.domain_interactions?.[d] || 0),
        delta: Math.round((newDelta - oldDelta) * 10000) / 10000,
        kind: 'directional_feedback',
        confirmed_at_seq: next.confirm_seq,
        scope,
        p_core_shift: assignedPCoreShift,
        ...(assignedRawStep !== 0 ? { raw_p_core_step: assignedRawStep } : {}),
        prev_guard: prevGuard,
      });
    }
  }
  // srv5 GA11: 4개 도메인이 모두 개별 잠겨 있어 루프에서 기록되지 않았더라도 전역 p_core 이동 내역은 p_core_shift_only로 남겨 삭제 원복을 보장한다
  if (eventId && scope === 'global' && !pCoreShiftRecorded && (pCoreShift !== 0 || rawPCoreStep !== 0)) {
    next.delta_contributions.push({
      event_id: eventId,
      source_event_ids: [eventId],
      domain_id: null,
      axis,
      delta: 0,
      kind: 'p_core_shift_only',
      scope: 'global',
      p_core_shift: pCoreShift,
      ...(rawPCoreStep !== 0 ? { raw_p_core_step: rawPCoreStep } : {}),
      preserve_domain_base: true,
    });
  }

  return {
    ok: true,
    state: next,
    sync_core_patch: scope === 'global' ? { axis, value: next.p_core[axis] } : null,
  };
}

function driftKeyOf(st) {
  return checkWeeklyDriftCard(st).drifts
    .map(x => `${x.domain_id}:${x.axis}:${x.diff >= 0 ? '+' : '-'}`)
    .sort()
    .join(',');
}

function setAxisHardLock(state, { scope = 'global', axis, value, locked = true, eventId = null } = {}) {
  if (!PERSONA_AXES.includes(axis)) return { ok: false, code: 'INVALID_AXIS', state };
  if (scope !== 'global' && !PERSONA_DOMAINS.includes(scope)) return { ok: false, code: 'INVALID_SCOPE', state };
  const beforeDriftKey = driftKeyOf(state);
  const next = clonePersonaState(state);
  const targets = scope === 'global' ? PERSONA_DOMAINS : [scope];

  const pruneContributionsForDomains = (domainsToPrune) => {
    const kept = [];
    const orphanedShifts = new Map();
    const orphanedRawSteps = new Map();
    for (const c of next.delta_contributions || []) {
      // srv5 GA7: 전역 핀 · 전역 슬라이더로 p_core를 덮어쓸 때는 이전 전역 피드백의 p_core_shift_only 잔여 항목도 함께 정리한다
      if (scope === 'global' && c.kind === 'p_core_shift_only' && c.axis === axis) {
        continue;
      }
      if (domainsToPrune.includes(c.domain_id) && c.axis === axis) {
        if (c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id) {
          if (typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
            orphanedShifts.set(c.event_id, (orphanedShifts.get(c.event_id) || 0) + c.p_core_shift);
          }
          if (typeof c.raw_p_core_step === 'number' && c.raw_p_core_step !== 0 && !orphanedRawSteps.has(c.event_id)) {
            orphanedRawSteps.set(c.event_id, c.raw_p_core_step);
          }
        } else if (c.kind === 'slow_learning' || c.kind === 'slow_interaction_only') {
          // srv5 GA10: 핀·슬라이더로 축 delta가 정리된 뒤에도 과거 slow_learning 사건 삭제 시 domain_interactions 감소분을 회수할 수 있게 경량 표식을 보존한다
          kept.push({
            event_id: c.event_id,
            source_event_ids: Array.isArray(c.source_event_ids) ? [...c.source_event_ids] : (c.event_id ? [c.event_id] : []),
            domain_id: c.domain_id,
            axis: c.axis,
            delta: 0,
            kind: 'slow_interaction_only',
            ...(c.confirmed_at_seq !== undefined ? { confirmed_at_seq: c.confirmed_at_seq } : {}),
          });
        }
      } else {
        // srv5 GA8: 옵션 A 전환 뒤 개별 도메인 슬라이더로 덮어쓴 도메인은 기존 p_core_shift_only의 preserved_domains에 표시해 삭제 시 슬라이더 값을 보호한다
        if (scope !== 'global' && c.kind === 'p_core_shift_only' && c.axis === axis) {
          const prevList = Array.isArray(c.preserved_domains) ? c.preserved_domains : [];
          const merged = [...new Set([...prevList, ...domainsToPrune])];
          kept.push({ ...c, preserved_domains: merged });
        } else {
          kept.push(c);
        }
      }
    }
    // A4 · sync3 Carbon A5: 부분 도메인 핀/슬라이더 조정으로 제거된 항목의 p_core_shift는 형제 도메인으로 이관하고, 전 도메인이 제거된 경우 별도 p_core_shift_only 항목으로 보존한다
    if ((orphanedShifts.size || orphanedRawSteps.size) && scope !== 'global') {
      const evIds = new Set([...orphanedShifts.keys(), ...orphanedRawSteps.keys()]);
      for (const c of kept) {
        if (c.kind === 'directional_feedback' && c.axis === axis && c.event_id && evIds.has(c.event_id)) {
          if (orphanedShifts.has(c.event_id)) {
            c.p_core_shift = Math.round(((c.p_core_shift || 0) + orphanedShifts.get(c.event_id)) * 10000) / 10000;
            orphanedShifts.delete(c.event_id);
          }
          if (orphanedRawSteps.has(c.event_id) && typeof c.raw_p_core_step !== 'number') {
            c.raw_p_core_step = orphanedRawSteps.get(c.event_id);
            orphanedRawSteps.delete(c.event_id);
          }
          evIds.delete(c.event_id);
        }
      }
      for (const evId of evIds) {
        const shift = orphanedShifts.get(evId) || 0;
        const rawStep = orphanedRawSteps.get(evId) || 0;
        if (Math.abs(shift) > 1e-9 || Math.abs(rawStep) > 1e-9) {
          kept.push({
            event_id: evId,
            domain_id: null,
            axis,
            delta: 0,
            kind: 'p_core_shift_only',
            scope: 'global',
            p_core_shift: Math.round(shift * 10000) / 10000,
            ...(rawStep !== 0 ? { raw_p_core_step: rawStep } : {}),
            preserved_domains: [...PERSONA_DOMAINS],
          });
        }
      }
    }
    next.delta_contributions = kept;
  };

  const isValidAxisNum = v => v !== null && v !== undefined && typeof v !== 'boolean' && String(v).trim() !== '' && Number.isFinite(Number(v));

  if (locked) {
    // A6: 핀 고정 시 유효하지 않은 값(''/null/false)이 0으로 강제 변환되지 않게 거절하고, 과거 단방향 가드(floor/ceil)도 초기화한다
    if (!isValidAxisNum(value)) return { ok: false, code: 'INVALID_VALUE', state };
    const v = clamp01(value);
    next.locked[scope][axis] = true;
    next.declared[scope][axis] = v;
    if (scope === 'global') {
      next.p_core[axis] = v;
      if (!next.p_core_anchor) next.p_core_anchor = {};
      next.p_core_anchor[axis] = v;
    }
    for (const d of targets) {
      next.deltas[d][axis] = 0;
      next.auto_deltas[d][axis] = 0;
      if (next.guards?.floor?.[d]) next.guards.floor[d][axis] = 0;
      if (next.guards?.ceil?.[d]) next.guards.ceil[d][axis] = 1;
      // D5/GD8: 핀 고정 시 확인 체크포인트의 기준 auto_deltas/deltas도 함께 0으로 맞춰 추후 핀 해제 시 허위 주간 카드 방지!
      if (next.last_confirmed_checkpoint?.deltas?.[d]) next.last_confirmed_checkpoint.deltas[d][axis] = 0;
      if (next.last_confirmed_checkpoint?.auto_deltas?.[d]) next.last_confirmed_checkpoint.auto_deltas[d][axis] = 0;
      if (next.pending_signals) delete next.pending_signals[`${d}:${axis}`];
    }
    // A5 · CA3 · A4: 핀으로 덮어쓴 축의 과거 기여 내역 · 대기 신호를 정리하고 부분 도메인 잠금 시 p_core_shift를 남은 도메인으로 이관한다
    pruneContributionsForDomains(targets);
  } else {
    delete next.locked[scope][axis];
    delete next.declared[scope][axis];
    // GB12/A1/CA1/A6: 핀 없이 슬라이더 값을 조절한 경우(locked: false + 유한한 숫자 value, ''/false/null 제외) 즉시 비잠금 선호로 반영!
    if (isValidAxisNum(value)) {
      const targetVal = clamp01(value);
      if (scope === 'global') {
        next.p_core[axis] = targetVal;
        if (!next.p_core_anchor) next.p_core_anchor = {};
        next.p_core_anchor[axis] = targetVal;
      }
      const updatedDomains = [];
      for (const d of targets) {
        if (next.locked[d]?.[axis] || next.locked.global?.[axis]) continue;
        const alpha = computePriorDecay(next.domain_interactions[d] || 0);
        const pBase = alpha * (next.seed_domain[d]?.[axis] ?? 0.5) + (1 - alpha) * (next.p_core[axis] ?? 0.5);
        if (next.guards.floor[d][axis] > targetVal) next.guards.floor[d][axis] = 0;
        if (next.guards.ceil[d][axis] < targetVal) next.guards.ceil[d][axis] = 1;
        const newDelta = Math.round((targetVal - pBase) * 10000) / 10000;
        next.deltas[d][axis] = newDelta;
        // GB14 · A2: 사용자가 핀 없이 슬라이더로 직접 정한 값은 미확인 자동 학습분을 대체하므로 auto_deltas는 기준선으로, 확인 deltas는 직접 지정값(newDelta)으로 맞춘다
        next.auto_deltas[d][axis] = next.last_confirmed_checkpoint?.auto_deltas?.[d]?.[axis] ?? 0;
        if (next.last_confirmed_checkpoint?.deltas?.[d]) {
          next.last_confirmed_checkpoint.deltas[d][axis] = newDelta;
        }
        if (next.pending_signals) delete next.pending_signals[`${d}:${axis}`];
        updatedDomains.push(d);
      }
      if (updatedDomains.length || scope === 'global') {
        pruneContributionsForDomains(updatedDomains);
      }
    } else if (scope !== 'global' && Array.isArray(next.delta_contributions)) {
      // sync6 B4: 숫자 지정 없이 핀만 단순 해제해 기본선으로 돌아갈 때는 p_core_shift_only의 preserved_domains에서 해당 도메인을 제거한다
      next.delta_contributions = next.delta_contributions.map(c => {
        if (c.kind === 'p_core_shift_only' && c.axis === axis && c.preserve_domain_base !== true && Array.isArray(c.preserved_domains) && c.preserved_domains.includes(scope)) {
          return { ...c, preserved_domains: c.preserved_domains.filter(d => d !== scope) };
        }
        return c;
      });
    }
  }
  if (next.last_confirmed_checkpoint) {
    next.last_confirmed_checkpoint.p_long_snapshot = snapshotPLong(next);
  }
  const afterDriftKey = driftKeyOf(next);
  const prevShownKey = next.last_shown_drift_key || beforeDriftKey || '';
  // sync5 GA1: 원장 사건(eventId 있음) 기반 잠금·슬라이더 변경은 직전 학습 상태와 무관하게 결정론적 체크포인트 ID를 발급해, 잠긴 축의 과거 신호를 지워도 다른 축의 확정 확인(weekly_confirmed)이 풀리지 않게 한다
  // sync8 GA7 · srv8-r2: 24자를 넘는 사건 ID는 절단 대신 전체 해시로 만들어 끝이 같은 두 사건도 서로 다른 체크포인트를 받는다(짧은 ID는 구판 형식 유지)
  if (eventId || (prevShownKey && prevShownKey !== afterDriftKey)) {
    reissueCardCheckpoint(next, 'l', eventId || `${scope}_${axis}`);
  }
  next.last_shown_drift_key = afterDriftKey || null;
  return { ok: true, state: next };
}

function setHonorific(state, { mode = 'polite', explicitUserRequest = false } = {}) {
  if (mode !== 'polite' && mode !== 'casual') return { ok: false, code: 'INVALID_MODE', state };
  if (mode === 'casual' && explicitUserRequest !== true) {
    return { ok: false, code: 'EXPLICIT_REQUEST_REQUIRED', state };
  }
  const next = clonePersonaState(state);
  next.honorific = mode;
  return { ok: true, state: next };
}

/**
 * 장기 자동 학습 신호(Slow Layer — GD1, GD4, GD6 완벽 수정):
 * - n_d 증가로 인한 P_base 변화가 신호 없는 타 축을 움직이지 않도록 비대상 축 Δ를 자동 보정(GD4).
 * - 대상 축은 반드시 요청된 신호 방향(sign)으로, remaining 상한 이내로만 이동(GD4).
 * - 참여한 모든 날짜의 event_id를 기여 내역에 함께 기록(GD1).
 */
function applySlowLearningSignal(
  state,
  {
    domainId = 'work',
    axis,
    rawToneDelta = 0,
    baselineLength = 40,
    turnLength = null,
    isPostProbeTurn = false,
    isTopicDeltaTurn = false,
    isDwellOrRechatOnly = false,
    isOutcomeSignal = false,
    isRelationSubtopic = false,
    ageStatus = 'unknown',
    sensitiveConsent = false,
    dayKey = '2026-12-07',
    weekKey = '2026-W50',
    sessionId = 's1',
    eventId = null,
    minDistinctDays = 2,
  } = {},
) {
  if (!PERSONA_DOMAINS.includes(domainId) || !PERSONA_AXES.includes(axis)) {
    return { ok: false, applied: false, reason: 'INVALID_ARGS', state };
  }
  if (state.sycophancy_frozen) {
    return { ok: true, applied: false, reason: 'SYCOPHANCY_FROZEN', state };
  }
  if (isPostProbeTurn || isTopicDeltaTurn || isDwellOrRechatOnly) {
    return { ok: true, applied: false, reason: 'EXCLUDED_TURN', state };
  }
  if (state.locked?.[domainId]?.[axis] || state.locked?.global?.[axis]) {
    return { ok: true, applied: false, reason: 'AXIS_LOCKED', state };
  }
  if (domainId === 'daily_social' && isRelationSubtopic && (ageStatus !== 'adult' || sensitiveConsent !== true)) {
    return { ok: true, applied: false, reason: 'ADULT_CONSENT_REQUIRED', state };
  }

  let normalizedSignal = Number(rawToneDelta) || 0;
  if (turnLength !== null && Number.isFinite(Number(turnLength)) && Number(baselineLength) > 0) {
    const ratio = (Number(turnLength) - Number(baselineLength)) / Math.max(10, Number(baselineLength));
    if (Math.abs(ratio) < 0.25 && !isOutcomeSignal && Math.abs(normalizedSignal) < 0.05) {
      normalizedSignal = 0;
    }
  }
  if (Math.abs(normalizedSignal) < 0.005) {
    return { ok: true, applied: false, reason: 'ZERO_SIGNAL', state };
  }

  const next = clonePersonaState(state);
  const key = `${domainId}:${axis}`;
  const sign = normalizedSignal > 0 ? 1 : -1;
  const bucket = Array.isArray(next.pending_signals[key]) ? next.pending_signals[key] : [];
  bucket.push({ day_key: String(dayKey), sign, magnitude: Math.abs(normalizedSignal), event_id: eventId });
  const requiredDays = Math.max(2, Math.min(3, Number(minDistinctDays) || 2));
  // srv8 GA9: 최근 12건으로 자르기 전에 방향(sign)별로 가장 최근 고유 날짜 requiredDays일분의 대표 신호를 남겨, 하루에 몰린 반복 신호가 앞선 날의 기록을 밀어내지 않게 한다
  const keepIdx = new Set();
  for (let i = Math.max(0, bucket.length - 12); i < bucket.length; i++) keepIdx.add(i);
  const repDaysBySign = new Map();
  for (let i = bucket.length - 1; i >= 0; i--) {
    const s = bucket[i];
    if (!repDaysBySign.has(s.sign)) repDaysBySign.set(s.sign, new Set());
    const days = repDaysBySign.get(s.sign);
    if (days.has(s.day_key) || days.size >= requiredDays) continue;
    days.add(s.day_key);
    keepIdx.add(i);
  }
  const trimmedBucket = bucket.filter((_, i) => keepIdx.has(i));
  next.pending_signals[key] = trimmedBucket;

  const matchingSignals = trimmedBucket.filter(s => s.sign === sign);
  const sameSignDays = new Set(matchingSignals.map(s => s.day_key));
  if (sameSignDays.size < requiredDays) {
    return { ok: true, applied: false, reason: 'AWAITING_MULTI_DAY_CONSISTENCY', distinctDays: sameSignDays.size, state: next };
  }

  const isDailySocial = domainId === 'daily_social';
  const sessionCap = isDailySocial ? PERSONA_LIMITS.dailySocialSessionCap : PERSONA_LIMITS.normalSessionCap;
  const weeklyCap = isDailySocial ? PERSONA_LIMITS.dailySocialWeeklyCap : PERSONA_LIMITS.normalWeeklyCap;
  const sKey = `${sessionId}:${domainId}:${axis}`;
  const wKey = `${weekKey}:${domainId}:${axis}`;
  const usedSession = next.session_delta_used[sKey] || 0;
  const usedWeekly = next.weekly_delta_used[wKey] || 0;
  const remaining = Math.max(0, Math.min(sessionCap - usedSession, weeklyCap - usedWeekly));

  if (remaining <= 0.0001) {
    return { ok: true, applied: false, reason: 'RATE_CAPPED', state: next };
  }

  // GD4: n_d 증가 전 도메인 전체 축의 실효 P_long과 P_base를 스냅샷!
  const beforeEff = computeEffectivePersona(next, { domainId });
  const beforeLong = beforeEff.p_long[axis];
  const step = Math.min(remaining, Math.max(0.01, Math.min(sessionCap, Math.abs(normalizedSignal) * 0.25)));
  const floor = next.guards?.floor?.[domainId]?.[axis] ?? 0;
  const ceil = next.guards?.ceil?.[domainId]?.[axis] ?? 1;
  const desiredLong = clampRange(beforeLong + sign * step, floor, ceil);
  const actualMove = Math.round((desiredLong - beforeLong) * 10000) / 10000;

  // 요청 방향과 반대이거나 가드에 막혀 이동 0이면 적용하지 않고 n_d도 건드리지 않음
  if (Math.abs(actualMove) < 0.0001 || Math.sign(actualMove) !== sign) {
    return { ok: true, applied: false, reason: 'GUARD_CLAMPED', state: next };
  }

  // n_d 증가 후:
  // 1) 신호 없는 타 축들은 P_base 변화분만큼 Δ를 상쇄 보정해 실효 이동 0 유지(GD4!)
  // 2) 대상 축은 정확히 desiredLong이 되도록 Δ를 설정해 신호 방향과 상한을 100% 보장(GD4!)
  const beforeAlpha = computePriorDecay(next.domain_interactions[domainId] || 0);
  next.domain_interactions[domainId] = (next.domain_interactions[domainId] || 0) + 1;
  const afterAlpha = computePriorDecay(next.domain_interactions[domainId] || 0);
  const afterBase = computeEffectivePersona(next, { domainId }).p_base;
  for (const a of PERSONA_AXES) {
    if (next.locked[domainId]?.[a] || next.locked.global?.[a]) continue;
    if (a === axis) {
      next.deltas[domainId][a] = Math.round((desiredLong - afterBase[a]) * 10000) / 10000;
    } else {
      const baseShift = afterBase[a] - beforeEff.p_base[a];
      next.deltas[domainId][a] = Math.round(((next.deltas[domainId][a] || 0) - baseShift) * 10000) / 10000;
    }
  }
  // srv3 GA4: n_d 증가로 alpha가 바뀔 때 이 도메인의 전역 직접 피드백 기여 delta도 새 alpha 기준으로 재정렬한다
  if (Math.abs(afterAlpha - beforeAlpha) > 1e-9 && Array.isArray(next.delta_contributions)) {
    const pShiftByEvAxis = new Map();
    for (const c of next.delta_contributions) {
      if (c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id && typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
        const k = `${c.event_id}:${c.axis}`;
        pShiftByEvAxis.set(k, (pShiftByEvAxis.get(k) || 0) + c.p_core_shift);
      }
    }
    for (const c of next.delta_contributions) {
      if (c.kind === 'directional_feedback' && c.scope === 'global' && c.domain_id === domainId && c.event_id) {
        const pShift = pShiftByEvAxis.get(`${c.event_id}:${c.axis}`) || 0;
        if (pShift !== 0) {
          const prevA = typeof c.applied_alpha === 'number' ? c.applied_alpha : beforeAlpha;
          c.delta = Math.round(((c.delta || 0) + (afterAlpha - prevA) * pShift) * 10000) / 10000;
          c.applied_alpha = afterAlpha;
        }
      }
    }
  }

  const beforeDriftKey = driftKeyOf(state);
  next.auto_deltas[domainId][axis] = Math.round(((next.auto_deltas[domainId][axis] || 0) + actualMove) * 10000) / 10000;
  next.session_delta_used[sKey] = Math.round((usedSession + Math.abs(actualMove)) * 10000) / 10000;
  next.weekly_delta_used[wKey] = Math.round((usedWeekly + Math.abs(actualMove)) * 10000) / 10000;
  const contributingIds = [...new Set(matchingSignals.map(s => s.event_id).filter(Boolean))];
  if (eventId && !contributingIds.includes(eventId)) contributingIds.push(eventId);
  next.pending_signals[key] = [];
  next.delta_contributions.push({
    event_id: eventId,
    source_event_ids: contributingIds,
    domain_id: domainId,
    axis,
    delta: actualMove,
    day_key: String(dayKey),
    session_id: String(sessionId),
    kind: 'slow_learning',
  });
  // GA5 · GA2 · srv3 GA3 · CA8: 주간 드리프트 카드의 표시 여부 · 축 구성 · 방향이 바뀌면(카드 소멸 포함) 뒤쪽 고유 식별자로 card_checkpoint_id를 재발급한다
  const afterDriftKey = driftKeyOf(next);
  const prevShownKey = next.last_shown_drift_key || beforeDriftKey || '';
  // sync8 GA7 · srv8-r2: 24자를 넘는 사건 ID는 절단 대신 전체 해시로 만들어 끝이 같은 두 사건도 서로 다른 체크포인트를 받는다(짧은 ID는 구판 형식 유지)
  // srv8 GA8: 일상 대화 도메인의 미확인 변화량이 0.05 임계치를 처음 넘어 카드가 처음 생길 때(직전 표시 키 없음 → daily_social 새 키)도 재발급해,
  //   카드가 생기기 전 토큰으로 새 카드를 확인하지 못하게 한다(0.12 임계치 도메인의 첫 카드는 기존 체크포인트를 유지하는 승인 시험 계약을 따른다)
  const firstDailySocialCard = !prevShownKey && Boolean(afterDriftKey) && afterDriftKey.split(',').some(k => k.startsWith('daily_social:'));
  if ((prevShownKey && prevShownKey !== afterDriftKey) || firstDailySocialCard) {
    reissueCardCheckpoint(next, 'd', eventId || next.delta_contributions.length);
  }
  next.last_shown_drift_key = afterDriftKey || null;

  const afterLong = computeEffectivePersona(next, { domainId }).p_long[axis];
  return { ok: true, applied: true, actualMove, beforeLong, afterLong, state: next };
}

/**
 * 미확인 자동 학습 누적 이동분 임계치 도달 여부 확인(GD6, CD4: 사용자 직접 피드백 제외, 순수 auto_deltas 기준!).
 */
function checkWeeklyDriftCard(state) {
  const baseAuto = state.last_confirmed_checkpoint?.auto_deltas || {};
  const drifts = [];

  for (const d of PERSONA_DOMAINS) {
    const threshold = d === 'daily_social'
      ? PERSONA_LIMITS.dailySocialWeeklyCardThreshold
      : PERSONA_LIMITS.normalWeeklyCardThreshold;
    for (const axis of PERSONA_AXES) {
      if (state.locked?.[d]?.[axis] || state.locked?.global?.[axis]) continue;
      const diff = Math.round(((state.auto_deltas?.[d]?.[axis] || 0) - (baseAuto?.[d]?.[axis] || 0)) * 10000) / 10000;
      if (Math.abs(diff) >= threshold - 0.0001) {
        drifts.push({ domain_id: d, axis, diff });
      }
    }
  }

  if (!drifts.length) {
    return { needed: false, drifts: [], summary: null };
  }
  drifts.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  const top = drifts[0];
  const meta = PERSONA_AXIS_META[top.axis];
  // GD9: 관형어(highNoun/lowNoun)를 사용해 '담백한 쪽으로', '따뜻한 쪽으로' 등 자연스러운 한국어 보장
  const dirLabel = top.diff > 0 ? (meta.highNoun || meta.high) : (meta.lowNoun || meta.low);
  return {
    needed: true,
    drifts,
    wipe_epoch: state.wipe_epoch,
    confirm_seq: state.confirm_seq,
    card_checkpoint_id: state.card_checkpoint_id,
    summary: `최근 대화를 바탕으로 ${meta.label} 성향을 조금 더 ${dirLabel} 쪽으로 맞췄습니다.`,
  };
}

/**
 * 카테고리 중도 전환(GD2, CD2: 옵션 A 시 기존 기여 내역 스냅샷 이동 후 현재 활성 목록 초기화).
 */
function switchCategory(
  state,
  { nextCategoryId, mode, seedOverride = null, now = new Date().toISOString(), idGen = null, graceDays = PERSONA_LIMITS.switchGraceDays } = {},
) {
  const allowed = allowedCategoriesForCompartment(state.compartment_id);
  if (!allowed.includes(nextCategoryId)) {
    return { ok: false, code: 'CATEGORY_NOT_ALLOWED', state };
  }
  // srv8 GA10: mode를 아예 넘기지 않았을 때만 'A' 기본값을 쓰고, 명시한 값이 'A' · 'B'가 아니면(null · 'C' · '' 등) 상태를 바꾸지 않고 거절한다
  if (mode === undefined) mode = 'A';
  if (mode !== 'A' && mode !== 'B') {
    return { ok: false, code: 'INVALID_SWITCH_MODE', state };
  }
  const next = clonePersonaState(state);
  if (mode === 'B') {
    next.active_chat_category_id = nextCategoryId;
    next.category_chosen = true;
    // GA6: 옵션 B로 카테고리를 바꾼 뒤에는 앞선 옵션 A 전환 취소가 최신 선택을 덮지 않도록 체크포인트를 무효화한다
    if (next.pre_switch_checkpoint) next.pre_switch_checkpoint.valid = false;
    return { ok: true, mode: 'B', state: next };
  }

  const genId = typeof idGen === 'function' ? idGen : tag => `${tag}-${next.wipe_epoch}-${next.confirm_seq + 1}`;
  const parsedNowMs = Date.parse(now);
  const nowMs = Number.isFinite(parsedNowMs) ? parsedNowMs : Date.now();
  // r10 GA2 · A8: grace_days가 null · 빈 문자열 · '7일' 등 비유한 값이면 기본 7일로 정규화한다
  const parsedGrace = graceDays === null || graceDays === undefined || graceDays === '' ? NaN : Number(graceDays);
  const safeGraceDays = Number.isFinite(parsedGrace) && parsedGrace >= 0 && parsedGrace <= 365 ? parsedGrace : 7;
  // CB5: 극단적인 ev.ts(Date 상한 근처)에서도 toISOString RangeError가 나지 않게 범위를 클램핑한다
  const expMs = Math.min(8_640_000_000_000_000, Math.max(-8_640_000_000_000_000, nowMs + safeGraceDays * 24 * 60 * 60 * 1000));
  const expiresAt = new Date(expMs).toISOString();
  const nextSeq = next.confirm_seq + 1;
  const switchId = genId('switch');
  const newCardId = genId('ckpt');

  const priorEventIds = [...new Set(
    (next.delta_contributions || []).flatMap(c => c.source_event_ids || (c.event_id ? [c.event_id] : [])),
  )];
  next.pre_switch_checkpoint = {
    switch_id: switchId,
    valid: true,
    wipe_epoch: next.wipe_epoch,
    confirm_seq: nextSeq,
    created_at: now,
    expires_at: expiresAt,
    source_event_ids: priorEventIds,
    previous_category_id: next.active_chat_category_id,
    next_category_id: nextCategoryId,
    previous_seed_domain: JSON.parse(JSON.stringify(next.seed_domain)),
    previous_p_core: cloneVec(next.p_core),
    previous_p_core_anchor: next.p_core_anchor ? { ...next.p_core_anchor } : cloneVec(DEFAULT_P_CORE),
    previous_pending_signals: JSON.parse(JSON.stringify(next.pending_signals || {})),
    previous_guards: JSON.parse(JSON.stringify(next.guards)),
    previous_domain_interactions: { ...next.domain_interactions },
    previous_deltas: cloneDomainMap(next.deltas, cloneDeltaVec),
    previous_auto_deltas: cloneDomainMap(next.auto_deltas, cloneDeltaVec),
    previous_contributions: JSON.parse(JSON.stringify(next.delta_contributions || [])),
    previous_last_confirmed_checkpoint: JSON.parse(JSON.stringify(next.last_confirmed_checkpoint)),
  };

  next.confirm_seq = nextSeq;
  next.active_chat_category_id = nextCategoryId;
  next.category_chosen = true;
  next.seed_domain = makeSeedMap(nextCategoryId, seedOverride);
  next.domain_interactions = Object.fromEntries(PERSONA_DOMAINS.map(d => [d, 0]));
  // D4: 옵션 A 전환 시 이전 카테고리의 비잠금 단방향 가드도 초기화해 새 카테고리 시드가 잘리지 않도록 보장!
  next.guards = defaultGuards();
  for (const d of PERSONA_DOMAINS) {
    for (const axis of PERSONA_AXES) {
      if (!next.locked[d]?.[axis] && !next.locked.global?.[axis]) {
        next.deltas[d][axis] = 0;
        next.auto_deltas[d][axis] = 0;
      }
    }
  }
  // GD2/CD2 · srv4 GA1 · srv4 CA1 · srv5 GA9 · srv6 GA9: 리셋된 도메인 deltas 기여는 비우되 계승된 전역 피드백의 p_core_shift · raw_p_core_step을 원래 시간 순서 그대로 사건 ID별로 남겨 삭제 시 p_core 원복을 보장한다
  const carriedPCore = new Map();
  const carriedRawStep = new Map();
  const carriedOrder = [];
  const carriedSeen = new Set();
  for (const c of state.delta_contributions || []) {
    if ((c.kind === 'directional_feedback' || c.kind === 'p_core_shift_only') && c.scope === 'global' && c.event_id && !next.locked.global?.[c.axis]) {
      const k = `${c.event_id}:${c.axis}`;
      const hasShift = typeof c.p_core_shift === 'number' && c.p_core_shift !== 0;
      const hasRaw = typeof c.raw_p_core_step === 'number' && c.raw_p_core_step !== 0;
      if (hasShift || hasRaw) {
        if (!carriedSeen.has(k)) {
          carriedSeen.add(k);
          carriedOrder.push(k);
        }
        if (hasShift) carriedPCore.set(k, (carriedPCore.get(k) || 0) + c.p_core_shift);
        if (hasRaw && !carriedRawStep.has(k)) carriedRawStep.set(k, c.raw_p_core_step);
      }
    }
  }
  next.delta_contributions = carriedOrder
    .filter(k => Math.abs(carriedPCore.get(k) || 0) > 1e-9 || Math.abs(carriedRawStep.get(k) || 0) > 1e-9)
    .map(k => {
      const idx = k.lastIndexOf(':');
      const shift = carriedPCore.get(k) || 0;
      const rawStep = carriedRawStep.get(k) || 0;
      return {
        event_id: k.slice(0, idx),
        domain_id: null,
        axis: k.slice(idx + 1),
        delta: 0,
        kind: 'p_core_shift_only',
        scope: 'global',
        p_core_shift: Math.round(shift * 10000) / 10000,
        ...(rawStep !== 0 ? { raw_p_core_step: rawStep } : {}),
        preserve_domain_base: false,
      };
    });
  next.pending_signals = {};

  next.card_checkpoint_id = newCardId;
  next.last_shown_drift_key = null;
  next.last_confirmed_checkpoint = {
    card_checkpoint_id: newCardId,
    confirm_seq: nextSeq,
    wipe_epoch: next.wipe_epoch,
    category_id: nextCategoryId,
    deltas: cloneDomainMap(next.deltas, cloneDeltaVec),
    auto_deltas: cloneDomainMap(next.auto_deltas, cloneDeltaVec),
    domain_interactions: { ...next.domain_interactions },
    p_long_snapshot: snapshotPLong(next),
    source_event_ids: [],
    created_at: now,
  };

  return { ok: true, mode: 'A', switch_id: switchId, state: next };
}

function confirmWeeklyCard(
  state,
  { subjectId, compartmentId, wipeEpoch, confirmSeq, cardCheckpointId, now = new Date().toISOString(), idGen = null } = {},
) {
  if (
    subjectId !== state.subject_id ||
    compartmentId !== state.compartment_id ||
    wipeEpoch !== state.wipe_epoch ||
    confirmSeq !== state.confirm_seq ||
    !matchesCardCheckpoint(state, cardCheckpointId)
  ) {
    return {
      ok: false,
      code: 'CAS_MISMATCH',
      message: '이미 확인되거나 삭제되거나 변경된 기억이 있어 예전 카드로 반영할 수 없습니다.',
      state,
    };
  }
  const next = clonePersonaState(state);
  const nextSeq = next.confirm_seq + 1;
  const genId = typeof idGen === 'function' ? idGen : tag => `${tag}-${next.wipe_epoch}-${nextSeq}`;
  const newCardId = genId('ckpt');
  const eventIds = [...new Set(
    (next.delta_contributions || []).flatMap(c => c.source_event_ids || (c.event_id ? [c.event_id] : [])),
  )];
  for (const c of next.delta_contributions || []) {
    if (c.confirmed_at_seq === undefined) c.confirmed_at_seq = nextSeq;
  }

  next.confirm_seq = nextSeq;
  next.card_checkpoint_id = newCardId;
  next.last_shown_drift_key = null;
  next.last_confirmed_checkpoint = {
    card_checkpoint_id: newCardId,
    confirm_seq: nextSeq,
    wipe_epoch: next.wipe_epoch,
    category_id: next.active_chat_category_id,
    deltas: cloneDomainMap(next.deltas, cloneDeltaVec),
    auto_deltas: cloneDomainMap(next.auto_deltas, cloneDeltaVec),
    domain_interactions: { ...next.domain_interactions },
    p_long_snapshot: snapshotPLong(next),
    source_event_ids: eventIds,
    created_at: now,
  };
  if (next.pre_switch_checkpoint) next.pre_switch_checkpoint.valid = false;
  return { ok: true, state: next };
}

/**
 * 주간 카드 「원래대로」 분리 CAS 복원(GD5, CD2, CD4 수정):
 * 현재 카테고리와 하드 잠금 축, 사용자 직접 피드백은 유지한 채 last_confirmed_checkpoint 이후
 * 자동 학습으로 이동한 Δ_domain · auto_deltas · domain_interactions를 정확히 직전 기준선으로 되돌린다.
 */
function rollbackWeeklyCard(
  state,
  { subjectId, compartmentId, wipeEpoch, confirmSeq, cardCheckpointId, now = new Date().toISOString(), idGen = null } = {},
) {
  if (
    subjectId !== state.subject_id ||
    compartmentId !== state.compartment_id ||
    wipeEpoch !== state.wipe_epoch ||
    confirmSeq !== state.confirm_seq ||
    !matchesCardCheckpoint(state, cardCheckpointId)
  ) {
    return {
      ok: false,
      code: 'CAS_MISMATCH',
      message: '이미 확인되거나 삭제되거나 변경된 기억이 있어 예전 상태로 되돌릴 수 없습니다. 지금 상태에서 바로 조절해 드릴게요.',
      state,
    };
  }
  const next = clonePersonaState(state);
  const ckpt = next.last_confirmed_checkpoint || {};
  const savedAuto = ckpt.auto_deltas || {};
  // GD5 + GD7: 되돌리기 전 각 축의 실효 P_long에서 미확인 자동 학습분(curAuto - savedAuto)만 정확히 차감해
  // Prior Decay 변화로 인해 사용자의 직접 피드백(+/-0.20)까지 함께 되돌려지는 현상을 완벽히 차단한다!
  const beforePLong = snapshotPLong(next);
  const oldAlphaByDomain = {};
  for (const d of PERSONA_DOMAINS) oldAlphaByDomain[d] = computePriorDecay(next.domain_interactions?.[d] || 0);
  if (ckpt.domain_interactions) {
    next.domain_interactions = { ...ckpt.domain_interactions };
  }
  // srv9 GB4: 카드 뒤 직접 피드백은 자동 학습을 뺀 기준선부터 다시 적용해 0/1 경계에 흡수된 몫을 되살린다
  const fbShiftByEvAxis = new Map();
  const postCkptFb = new Map();
  for (const c of next.delta_contributions || []) {
    if (c.kind !== 'directional_feedback' || !c.domain_id) continue;
    if (c.scope === 'global' && c.event_id && typeof c.p_core_shift === 'number') fbShiftByEvAxis.set(`${c.event_id}:${c.axis}`, (fbShiftByEvAxis.get(`${c.event_id}:${c.axis}`) || 0) + c.p_core_shift);
    if (c.confirmed_at_seq === next.confirm_seq) {
      const pk = `${c.domain_id}:${c.axis}`;
      if (!postCkptFb.has(pk)) postCkptFb.set(pk, []);
      postCkptFb.get(pk).push(c);
    }
  }
  const fbLongMove = (c, a) => (c.delta || 0) + (c.scope === 'global' ? (1 - a) * (fbShiftByEvAxis.get(`${c.event_id}:${c.axis}`) || 0) : 0);
  const newAlphaByDomain = {};
  for (const d of PERSONA_DOMAINS) {
    const newAlpha = computePriorDecay(next.domain_interactions[d] || 0);
    newAlphaByDomain[d] = newAlpha;
    for (const axis of PERSONA_AXES) {
      if (next.locked[d]?.[axis] || next.locked.global?.[axis]) continue;
      const curAuto = next.auto_deltas?.[d]?.[axis] ?? 0;
      const baseAuto = savedAuto?.[d]?.[axis] ?? 0;
      const unconfirmedAuto = curAuto - baseAuto;
      let desiredPLong = clamp01((beforePLong[d]?.[axis] ?? 0.5) - unconfirmedAuto);
      const fbs = postCkptFb.get(`${d}:${axis}`);
      if (fbs && Math.abs(unconfirmedAuto) > 1e-9) {
        const oldA = oldAlphaByDomain[d];
        let v = (beforePLong[d]?.[axis] ?? 0.5) - unconfirmedAuto - fbs.reduce((s, c) => s + fbLongMove(c, oldA), 0);
        for (const c of fbs) {
          const nv = clamp01(v + (typeof c.dir === 'number' ? c.dir : ((c.delta || 0) >= 0 ? 1 : -1)) * PERSONA_LIMITS.stepShift);
          c.delta = Math.round(((c.delta || 0) + (nv - v) - fbLongMove(c, oldA)) * 10000) / 10000;
          v = nv;
        }
        desiredPLong = clamp01(v);
      }
      // A4: 주간 되돌리기로 목표 실효값이 이전 단방향 가드 바깥으로 돌아갈 때 가드를 함께 완화한다
      if (next.guards?.floor?.[d]?.[axis] > desiredPLong) next.guards.floor[d][axis] = 0;
      if (next.guards?.ceil?.[d]?.[axis] < desiredPLong) next.guards.ceil[d][axis] = 1;
      const newBase = newAlpha * (next.seed_domain[d]?.[axis] ?? 0.5) + (1 - newAlpha) * (next.p_core[axis] ?? 0.5);
      next.deltas[d][axis] = Math.round((desiredPLong - newBase) * 10000) / 10000;
      next.auto_deltas[d][axis] = baseAuto;
    }
  }
  // CD2 · srv3 GA4 · srv6 A3/GA10 · sync6 B1: 되돌려진 미확인 slow_learning · slow_interaction_only 기여 내역을 모두 제거하고, 남은 전역 직접 피드백 기여는 복원된 alpha에 맞춰 delta를 재계산한다
  next.delta_contributions = (next.delta_contributions || []).filter(c => (c.kind !== 'slow_learning' && c.kind !== 'slow_interaction_only') || c.confirmed_at_seq !== undefined);
  const rbShiftByEvAxis = new Map();
  for (const c of next.delta_contributions) {
    if (c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id && typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
      const k = `${c.event_id}:${c.axis}`;
      rbShiftByEvAxis.set(k, (rbShiftByEvAxis.get(k) || 0) + c.p_core_shift);
    }
  }
  for (const c of next.delta_contributions) {
    if (c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id) {
      const pShift = rbShiftByEvAxis.get(`${c.event_id}:${c.axis}`) || 0;
      const oldA = typeof c.applied_alpha === 'number' ? c.applied_alpha : (oldAlphaByDomain[c.domain_id] ?? 0);
      const newA = newAlphaByDomain[c.domain_id] ?? oldA;
      if (pShift !== 0 && Math.abs(newA - oldA) > 1e-9) {
        c.delta = Math.round(((c.delta || 0) + (newA - oldA) * pShift) * 10000) / 10000;
        c.applied_alpha = newA;
      }
    }
  }
  next.pending_signals = {};

  const nextSeq = next.confirm_seq + 1;
  const genId = typeof idGen === 'function' ? idGen : tag => `${tag}-${next.wipe_epoch}-${nextSeq}`;
  const newCardId = genId('ckpt');
  next.confirm_seq = nextSeq;
  next.card_checkpoint_id = newCardId;
  next.last_shown_drift_key = null;
  next.last_confirmed_checkpoint = {
    card_checkpoint_id: newCardId,
    confirm_seq: nextSeq,
    wipe_epoch: next.wipe_epoch,
    category_id: next.active_chat_category_id,
    deltas: cloneDomainMap(next.deltas, cloneDeltaVec),
    auto_deltas: cloneDomainMap(next.auto_deltas, cloneDeltaVec),
    domain_interactions: { ...next.domain_interactions },
    p_long_snapshot: snapshotPLong(next),
    source_event_ids: [...(ckpt.source_event_ids || [])],
    created_at: now,
  };
  if (next.pre_switch_checkpoint) next.pre_switch_checkpoint.valid = false;
  return { ok: true, state: next };
}

function cancelCategorySwitch(
  state,
  { subjectId, compartmentId, wipeEpoch, confirmSeq, switchId, now = new Date().toISOString(), idGen = null } = {},
) {
  const snap = state.pre_switch_checkpoint;
  const parsedNowMs = Date.parse(now);
  const nowMs = Number.isFinite(parsedNowMs) ? parsedNowMs : Date.now();
  const expMs = snap ? Date.parse(snap.expires_at) : 0;
  if (
    !snap ||
    snap.valid !== true ||
    subjectId !== state.subject_id ||
    compartmentId !== state.compartment_id ||
    wipeEpoch !== state.wipe_epoch ||
    confirmSeq !== state.confirm_seq ||
    switchId !== snap.switch_id ||
    (Number.isFinite(expMs) && nowMs > expMs)
  ) {
    return {
      ok: false,
      code: 'CAS_MISMATCH',
      message: '전환 취소 기한이 지났거나 그사이 다른 확인 또는 삭제가 있어 되돌릴 수 없습니다. 지금 상태에서 바로 조절해 드릴게요.',
      state,
    };
  }

  const next = clonePersonaState(state);
  next.active_chat_category_id = snap.previous_category_id;
  next.seed_domain = JSON.parse(JSON.stringify(snap.previous_seed_domain));
  next.domain_interactions = { ...snap.previous_domain_interactions };
  if (snap.previous_p_core) {
    for (const axis of PERSONA_AXES) {
      if (!next.locked.global?.[axis]) next.p_core[axis] = snap.previous_p_core[axis];
    }
  }
  if (snap.previous_p_core_anchor) {
    if (!next.p_core_anchor) next.p_core_anchor = {};
    for (const axis of PERSONA_AXES) {
      if (next.locked.global?.[axis]) continue;
      if (Number.isFinite(Number(snap.previous_p_core_anchor[axis]))) next.p_core_anchor[axis] = snap.previous_p_core_anchor[axis];
      else delete next.p_core_anchor[axis];
    }
  }
  if (snap.previous_guards) {
    next.guards = JSON.parse(JSON.stringify(snap.previous_guards));
  }
  for (const d of PERSONA_DOMAINS) {
    for (const axis of PERSONA_AXES) {
      if (next.locked[d]?.[axis] || next.locked.global?.[axis]) {
        next.deltas[d][axis] = 0;
        next.auto_deltas[d][axis] = 0;
        // srv5 GA12: 전환 유예 중 핀 고정된 축은 전환 취소 시 이전 카테고리의 단방향 가드를 복원하지 않고 초기화한다
        if (next.guards?.floor?.[d]) next.guards.floor[d][axis] = 0;
        if (next.guards?.ceil?.[d]) next.guards.ceil[d][axis] = 1;
      } else {
        next.deltas[d][axis] = snap.previous_deltas?.[d]?.[axis] ?? 0;
        next.auto_deltas[d][axis] = snap.previous_auto_deltas?.[d]?.[axis] ?? 0;
      }
    }
  }
  // srv3 GA5 · srv5 GA10: 전환 취소 중 단일 도메인 핀으로 제외되는 항목의 p_core_shift는 형제 도메인으로 이관하고, slow_learning은 상호작용 수 회수 표식을 남긴다
  const prevContribs = JSON.parse(JSON.stringify(snap.previous_contributions || []));
  const keptContribs = [];
  const orphanedShifts = new Map();
  const orphanedRawSteps = new Map();
  for (const c of prevContribs) {
    const lockedGlobal = Boolean(next.locked.global?.[c.axis]);
    const lockedDomain = Boolean(next.locked[c.domain_id]?.[c.axis]);
    if (lockedGlobal || lockedDomain) {
      if (!lockedGlobal && c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id) {
        const k = `${c.event_id}:${c.axis}`;
        if (typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
          orphanedShifts.set(k, (orphanedShifts.get(k) || 0) + c.p_core_shift);
        }
        if (typeof c.raw_p_core_step === 'number' && c.raw_p_core_step !== 0 && !orphanedRawSteps.has(k)) {
          orphanedRawSteps.set(k, c.raw_p_core_step);
        }
      } else if (c.kind === 'slow_learning' || c.kind === 'slow_interaction_only') {
        keptContribs.push({
          event_id: c.event_id,
          source_event_ids: Array.isArray(c.source_event_ids) ? [...c.source_event_ids] : (c.event_id ? [c.event_id] : []),
          domain_id: c.domain_id,
          axis: c.axis,
          delta: 0,
          kind: 'slow_interaction_only',
          ...(c.confirmed_at_seq !== undefined ? { confirmed_at_seq: c.confirmed_at_seq } : {}),
        });
      }
    } else {
      keptContribs.push(c);
    }
  }
  if (orphanedShifts.size || orphanedRawSteps.size) {
    const orphanKeys = new Set([...orphanedShifts.keys(), ...orphanedRawSteps.keys()]);
    for (const c of keptContribs) {
      if (c.kind === 'directional_feedback' && c.event_id) {
        const k = `${c.event_id}:${c.axis}`;
        if (orphanKeys.has(k)) {
          if (orphanedShifts.has(k)) {
            c.p_core_shift = Math.round(((c.p_core_shift || 0) + orphanedShifts.get(k)) * 10000) / 10000;
            orphanedShifts.delete(k);
          }
          if (orphanedRawSteps.has(k) && typeof c.raw_p_core_step !== 'number') {
            c.raw_p_core_step = orphanedRawSteps.get(k);
            orphanedRawSteps.delete(k);
          }
          orphanKeys.delete(k);
        }
      }
    }
    for (const k of orphanKeys) {
      const shift = orphanedShifts.get(k) || 0;
      const rawStep = orphanedRawSteps.get(k) || 0;
      if (Math.abs(shift) > 1e-9 || Math.abs(rawStep) > 1e-9) {
        const idx = k.lastIndexOf(':');
        keptContribs.push({
          event_id: k.slice(0, idx),
          domain_id: null,
          axis: k.slice(idx + 1),
          delta: 0,
          kind: 'p_core_shift_only',
          scope: 'global',
          p_core_shift: Math.round(shift * 10000) / 10000,
          ...(rawStep !== 0 ? { raw_p_core_step: rawStep } : {}),
          preserve_domain_base: true,
        });
      }
    }
  }
  next.delta_contributions = keptContribs;
  // srv9 GB7: 전환 때 보관한 대기 신호를 되살리되 유예 중 잠긴 축은 비운다
  next.pending_signals = {};
  for (const [k, list] of Object.entries(snap.previous_pending_signals || {})) {
    const [d, axis] = k.split(':');
    if (Array.isArray(list) && !next.locked[d]?.[axis] && !next.locked.global?.[axis]) next.pending_signals[k] = JSON.parse(JSON.stringify(list));
  }

  const nextSeq = next.confirm_seq + 1;
  const genId = typeof idGen === 'function' ? idGen : tag => `${tag}-${next.wipe_epoch}-${nextSeq}`;
  const newCardId = genId('ckpt');
  next.confirm_seq = nextSeq;
  next.card_checkpoint_id = newCardId;
  next.last_shown_drift_key = null;
  const restoredCkpt = JSON.parse(JSON.stringify(snap.previous_last_confirmed_checkpoint || {}));
  // A6: 전환 유예 중 핀 고정된 축은 전환 취소 뒤에도 체크포인트 deltas/auto_deltas를 0으로 맞춰 핀 해제 시 허위 드리프트 차단
  for (const d of PERSONA_DOMAINS) {
    for (const axis of PERSONA_AXES) {
      if (next.locked[d]?.[axis] || next.locked.global?.[axis]) {
        if (restoredCkpt.deltas?.[d]) restoredCkpt.deltas[d][axis] = 0;
        if (restoredCkpt.auto_deltas?.[d]) restoredCkpt.auto_deltas[d][axis] = 0;
      }
    }
  }
  next.last_confirmed_checkpoint = {
    ...restoredCkpt,
    card_checkpoint_id: newCardId,
    confirm_seq: nextSeq,
    wipe_epoch: next.wipe_epoch,
    // srv9 GB6: 전환 전에 확인해 둔 스냅샷을 그대로 둔다(없을 때만 지금 값)
    p_long_snapshot: restoredCkpt.p_long_snapshot || snapshotPLong(next),
  };
  next.pre_switch_checkpoint = { ...snap, valid: false };
  return { ok: true, state: next };
}

function evaluateSycophancyGuard(state, { sycophancyRate = 0 } = {}) {
  const next = clonePersonaState(state);
  if (Number(sycophancyRate) > PERSONA_LIMITS.sycophancyMaxRate) {
    next.sycophancy_frozen = true;
    next.challenge_floor_boosted = true;
    return { ok: true, triggered: true, state: next };
  }
  return { ok: true, triggered: false, state: next };
}

/**
 * 개별 기억 삭제 시 영향받는 대기 신호 · 기여 내역 · 체크포인트만 선별 정밀 갱신(GD1, GD2, GD3, CD2, CD5).
 */
function invalidatePersonaForDeletedEvent(state, { deletedEventId, idGen = null } = {}) {
  const next = clonePersonaState(state);
  let touchedDelta = false;
  const remaining = [];

  // GD1: 대기 중인 다일 신호(pending_signals)에서도 삭제된 사건 제거!
  for (const [k, list] of Object.entries(next.pending_signals || {})) {
    if (Array.isArray(list)) {
      next.pending_signals[k] = list.filter(item => item.event_id !== deletedEventId);
    }
  }

  // A4 · srv6 A4 · sync6 B2: 전역 피드백 삭제 시 p_core 복원·클램프 재계산에 따른 도메인 deltas·기여 delta를 정확히 맞춘다
  const beforeBaseByDomain = {};
  const beforeDeltasByDomain = {};
  for (const d of PERSONA_DOMAINS) {
    beforeBaseByDomain[d] = computeEffectivePersona(next, { domainId: d }).p_base;
    beforeDeltasByDomain[d] = { ...next.deltas[d] };
  }
  const oldShiftByEvAxis = new Map();
  for (const item of next.delta_contributions || []) {
    if ((item.kind === 'directional_feedback' || item.kind === 'p_core_shift_only') && item.scope === 'global' && item.event_id && typeof item.p_core_shift === 'number' && item.p_core_shift !== 0) {
      const k = `${item.event_id}:${item.axis}`;
      oldShiftByEvAxis.set(k, (oldShiftByEvAxis.get(k) || 0) + item.p_core_shift);
    }
  }
  const pCoreRevertedAxes = new Set();
  const deletedDomainAxes = new Set();
  const deletedGuardPairs = new Set();
  const deletedFbByPair = new Map();
  const deletedPCoreShiftByAxis = new Map();
  const slowInteractionDrops = new Map();
  const confirmedSlowDrops = new Map();
  const deletedSlowMoveByPair = new Map();
  // sync8 GA5: 앵커가 없는 구버전 상태의 p_core 재접기 기준(삭제 전 p_core에서 기록된 전역 이동분 합을 뺀 값)
  const preDeletePCore = { ...(next.p_core || {}) };
  const oldShiftSumByAxis = new Map();
  for (const [k, v] of oldShiftByEvAxis.entries()) {
    const ax = k.slice(k.lastIndexOf(':') + 1);
    oldShiftSumByAxis.set(ax, (oldShiftSumByAxis.get(ax) || 0) + v);
  }
  // sync8 GA6: 삭제된 피드백의 적용 직전 가드(prev_guard)를 같은 도메인·축의 다음 남은 피드백에 물려주고, 남은 피드백이 없으면 그대로 복원한다
  const carriedPrevGuardByPair = new Map();
  const restorePrevGuardByPair = new Map();
  for (const item of next.delta_contributions || []) {
    if (item.kind !== 'directional_feedback' || !item.domain_id) continue;
    const pk = `${item.domain_id}:${item.axis}`;
    const ids = Array.isArray(item.source_event_ids) ? item.source_event_ids : (item.event_id ? [item.event_id] : []);
    if (ids.includes(deletedEventId)) {
      if (!carriedPrevGuardByPair.has(pk)) carriedPrevGuardByPair.set(pk, item.prev_guard ?? null);
      if (!restorePrevGuardByPair.has(pk)) restorePrevGuardByPair.set(pk, item.prev_guard ?? null);
    } else if (carriedPrevGuardByPair.has(pk)) {
      const carried = carriedPrevGuardByPair.get(pk);
      if (carried) item.prev_guard = { ...carried };
      else delete item.prev_guard;
      carriedPrevGuardByPair.delete(pk);
    }
  }
  for (const item of next.delta_contributions || []) {
    const ids = Array.isArray(item.source_event_ids) ? item.source_event_ids : (item.event_id ? [item.event_id] : []);
    if (ids.includes(deletedEventId)) {
      touchedDelta = true;
      // srv5 GA10: 핀·슬라이더로 덮어쓴 뒤에도 과거 slow_learning 사건 삭제 시 domain_interactions 감소분을 회수한다
      if (item.kind === 'slow_interaction_only') {
        if (item.domain_id) {
          slowInteractionDrops.set(item.domain_id, (slowInteractionDrops.get(item.domain_id) || 0) + 1);
          if (item.confirmed_at_seq !== undefined) {
            confirmedSlowDrops.set(item.domain_id, (confirmedSlowDrops.get(item.domain_id) || 0) + 1);
          }
        }
        continue;
      }
      // srv4 GA1 · srv4 CA1 · sync3 Carbon A5 · srv5 GA8 · GA9: 옵션 A 전환 · 전 도메인 잠금 · 미성년 격리 뒤 계승된 p_core_shift_only 항목 삭제 시 p_core 원복
      if (item.kind === 'p_core_shift_only') {
        if (((typeof item.p_core_shift === 'number' && item.p_core_shift !== 0) || (typeof item.raw_p_core_step === 'number' && item.raw_p_core_step !== 0)) && !next.locked.global?.[item.axis]) {
          next.p_core[item.axis] = clamp01((next.p_core[item.axis] ?? 0.5) - (item.p_core_shift || 0));
          pCoreRevertedAxes.add(item.axis);
          deletedPCoreShiftByAxis.set(item.axis, (deletedPCoreShiftByAxis.get(item.axis) || 0) + (item.p_core_shift || 0));
          if (item.preserve_domain_base !== true) {
            const preservedSet = new Set(Array.isArray(item.preserved_domains) ? item.preserved_domains : []);
            for (const d of PERSONA_DOMAINS) {
              if (!preservedSet.has(d)) deletedDomainAxes.add(`${d}:${item.axis}`);
            }
          }
        }
        continue;
      }
      if (!next.locked[item.domain_id]?.[item.axis] && !next.locked.global?.[item.axis]) {
        deletedDomainAxes.add(`${item.domain_id}:${item.axis}`);
        if (item.kind === 'directional_feedback') {
          // A3 · GA4 · srv5 GA9: 직접 피드백 삭제 시 p_core 이동분을 원복(클램프 시 앵커 재계산)하고, 가드는 남은 피드백을 기준으로 루프 뒤에서 재계산한다
          if (item.scope === 'global' && ((typeof item.p_core_shift === 'number' && item.p_core_shift !== 0) || (typeof item.raw_p_core_step === 'number' && item.raw_p_core_step !== 0)) && !next.locked.global?.[item.axis]) {
            next.p_core[item.axis] = clamp01((next.p_core[item.axis] ?? 0.5) - (item.p_core_shift || 0));
            pCoreRevertedAxes.add(item.axis);
            deletedPCoreShiftByAxis.set(item.axis, (deletedPCoreShiftByAxis.get(item.axis) || 0) + (item.p_core_shift || 0));
          }
          const pk = `${item.domain_id}:${item.axis}`;
          deletedGuardPairs.add(pk);
          if (!deletedFbByPair.has(pk)) deletedFbByPair.set(pk, []);
          deletedFbByPair.get(pk).push(item);
        }
        next.deltas[item.domain_id][item.axis] = Math.round(((next.deltas[item.domain_id][item.axis] || 0) - item.delta) * 10000) / 10000;
        if (item.kind === 'slow_learning') {
          const spk = `${item.domain_id}:${item.axis}`;
          deletedSlowMoveByPair.set(spk, (deletedSlowMoveByPair.get(spk) || 0) + (item.delta || 0));
          next.auto_deltas[item.domain_id][item.axis] = Math.round(((next.auto_deltas[item.domain_id][item.axis] || 0) - item.delta) * 10000) / 10000;
          slowInteractionDrops.set(item.domain_id, (slowInteractionDrops.get(item.domain_id) || 0) + 1);
          if (item.confirmed_at_seq !== undefined) {
            confirmedSlowDrops.set(item.domain_id, (confirmedSlowDrops.get(item.domain_id) || 0) + 1);
          }
        }
        // GD3/CD5/A3: 확인 완료된 사건(및 직접 피드백)을 지울 때 체크포인트 스냅샷에서 지워진 사건의 기여분만 정확히 차감한다
        if ((item.confirmed_at_seq !== undefined || item.kind === 'directional_feedback') && next.last_confirmed_checkpoint?.deltas?.[item.domain_id]) {
          next.last_confirmed_checkpoint.deltas[item.domain_id][item.axis] = Math.round(
            ((next.last_confirmed_checkpoint.deltas[item.domain_id][item.axis] || 0) - item.delta) * 10000,
          ) / 10000;
          if (item.kind === 'slow_learning' && next.last_confirmed_checkpoint.auto_deltas?.[item.domain_id]) {
            next.last_confirmed_checkpoint.auto_deltas[item.domain_id][item.axis] = Math.round(
              ((next.last_confirmed_checkpoint.auto_deltas[item.domain_id][item.axis] || 0) - item.delta) * 10000,
            ) / 10000;
          }
        }
      }
    } else {
      remaining.push(item);
    }
  }
  next.delta_contributions = remaining;
  // srv5 GA9: 전역 피드백이 0/1 경계에 클램핑됐더라도 앵커(p_core_anchor)부터 남은 전역 피드백 단계를 순서대로 다시 접어 삭제 순서와 무관하게 정확한 p_core를 복원한다
  const newShiftByEvAxis = new Map();
  for (const axis of pCoreRevertedAxes) {
    if (next.locked.global?.[axis]) continue;
    const anchorVal = Number.isFinite(Number(next.p_core_anchor?.[axis]))
      ? clamp01(next.p_core_anchor[axis])
      : clamp01((preDeletePCore[axis] ?? DEFAULT_P_CORE[axis] ?? 0.5) - (oldShiftSumByAxis.get(axis) || 0));
    const seenEv = new Set();
    let curCore = anchorVal;
    for (const c of remaining) {
      if ((c.kind === 'directional_feedback' || c.kind === 'p_core_shift_only') && c.scope === 'global' && c.axis === axis && c.event_id) {
        if (seenEv.has(c.event_id)) {
          if (typeof c.p_core_shift === 'number') c.p_core_shift = 0;
          continue;
        }
        const step = typeof c.raw_p_core_step === 'number'
          ? c.raw_p_core_step
          : (typeof c.p_core_shift === 'number' ? c.p_core_shift : 0);
        if (step !== 0) {
          seenEv.add(c.event_id);
          const beforeCore = curCore;
          curCore = clamp01(curCore + step);
          const newShift = Math.round((curCore - beforeCore) * 10000) / 10000;
          c.p_core_shift = newShift;
          newShiftByEvAxis.set(`${c.event_id}:${axis}`, newShift);
        }
      }
    }
    next.p_core[axis] = curCore;
  }
  // srv6 A4 · sync6 B2 · srv7 Carbon B2: 0/1 클램핑이 있었던 방향 피드백 삭제 시 남은 방향 피드백과 p_core_shift가 변한 전역 도메인 쌍을 기준선부터 재접기해 도메인 deltas·체크포인트·남은 c.delta 불변식을 보존한다
  const pairsToReplay = new Set(deletedGuardPairs);
  // srv9 GB5: 지운 자동 학습 뒤에 남은 직접 피드백이 있으면 경계에 흡수된 몫까지 다시 접는다
  for (const pk of deletedSlowMoveByPair.keys()) {
    if (remaining.some(c => c.kind === 'directional_feedback' && `${c.domain_id}:${c.axis}` === pk)) pairsToReplay.add(pk);
  }
  for (const axis of pCoreRevertedAxes) {
    for (const c of remaining) {
      if (c.kind === 'directional_feedback' && c.scope === 'global' && c.axis === axis && c.domain_id) {
        const k = `${c.event_id}:${axis}`;
        const oldS = oldShiftByEvAxis.get(k) || 0;
        const newS = newShiftByEvAxis.has(k) ? newShiftByEvAxis.get(k) : oldS;
        if (Math.abs(newS - oldS) > 1e-9) {
          pairsToReplay.add(`${c.domain_id}:${axis}`);
        }
      }
    }
  }
  const replayedPairs = new Set();
  for (const pk of pairsToReplay) {
    const [d, axis] = pk.split(':');
    if (next.locked[d]?.[axis] || next.locked.global?.[axis]) continue;
    const remFbs = remaining.filter(c => c.kind === 'directional_feedback' && c.domain_id === d && c.axis === axis);
    if (!remFbs.length) {
      // 남은 직접 피드백이 없어도 남은 자동 학습분이 삭제 뒤 0/1 경계를 넘으면 실제 이동량으로 다시 접는다
      const naiveLong = computeEffectivePersona(next, { domainId: d }).p_base[axis] + (next.deltas[d][axis] || 0);
      const overflows = naiveLong > 1 + 1e-9 || naiveLong < -1e-9;
      if (!overflows || !remaining.some(c => c.kind === 'slow_learning' && c.domain_id === d && c.axis === axis)) continue;
    }
    replayedPairs.add(pk);
    const curAlpha = computePriorDecay(next.domain_interactions?.[d] || 0);
    const delFbs = deletedFbByPair.get(pk) || [];
    // sync8 GA4: 남은 직접 피드백과 자동 학습(slow_learning · slow_interaction_only) 기여를 원래 사건 순서대로 함께 다시 적용해 중간 0/1 클램핑 시점과 자동 학습분을 그대로 보존한다
    const replaySeq = remaining.filter(c => c.domain_id === d && c.axis === axis
      && (c.kind === 'directional_feedback' || c.kind === 'slow_learning' || c.kind === 'slow_interaction_only'));
    let totalOldFbMove = deletedSlowMoveByPair.get(pk) || 0;
    for (const c of [...delFbs, ...remFbs]) {
      const oldShift = c.scope === 'global' ? (oldShiftByEvAxis.get(`${c.event_id}:${axis}`) || 0) : 0;
      totalOldFbMove += (c.delta || 0) + (1 - curAlpha) * oldShift;
    }
    for (const c of replaySeq) {
      if (c.kind === 'slow_learning') totalOldFbMove += (c.delta || 0);
    }
    const beforeBaseVal = beforeBaseByDomain[d]?.[axis] ?? computeEffectivePersona(next, { domainId: d }).p_base[axis];
    const beforePLong = beforeBaseVal + (beforeDeltasByDomain[d]?.[axis] || 0);
    let curPLong = clamp01(beforePLong - totalOldFbMove);
    for (const c of replaySeq) {
      if (c.kind !== 'directional_feedback') {
        if (c.kind === 'slow_learning') {
          // sync8-r2 카본#3: 다시 접을 때 0/1 경계에 잘린 자동 학습분은 실제 이동량으로 낮추고, 같은 차이를 deltas · auto_deltas에 반영한다(확인 기준선에는 확인이 끝난 기여만)
          const oldMove = c.delta || 0;
          const nextPLong = clamp01(curPLong + oldMove);
          const eff = Math.round((nextPLong - curPLong) * 10000) / 10000;
          const diff = Math.round((eff - oldMove) * 10000) / 10000;
          if (Math.abs(diff) > 1e-9) {
            c.delta = eff;
            const addDiff = map => {
              if (map?.[d]) map[d][axis] = Math.round(((map[d][axis] || 0) + diff) * 10000) / 10000;
            };
            addDiff(next.deltas);
            addDiff(next.auto_deltas);
            if (c.confirmed_at_seq !== undefined) {
              addDiff(next.last_confirmed_checkpoint?.deltas);
              addDiff(next.last_confirmed_checkpoint?.auto_deltas);
            }
          }
          curPLong = nextPLong;
        }
        continue;
      }
      const stepDir = typeof c.dir === 'number' ? c.dir : ((c.delta || 0) >= 0 ? 1 : -1);
      const nextPLong = clamp01(curPLong + stepDir * PERSONA_LIMITS.stepShift);
      const effMove = nextPLong - curPLong;
      const evShift = c.scope === 'global'
        ? (newShiftByEvAxis.has(`${c.event_id}:${axis}`) ? newShiftByEvAxis.get(`${c.event_id}:${axis}`) : (oldShiftByEvAxis.get(`${c.event_id}:${axis}`) || 0))
        : 0;
      c.delta = Math.round((effMove - (1 - curAlpha) * evShift) * 10000) / 10000;
      c.applied_alpha = curAlpha;
      curPLong = nextPLong;
    }
    const afterBaseVal = computeEffectivePersona(next, { domainId: d }).p_base[axis];
    const desiredDelta = Math.round((curPLong - afterBaseVal) * 10000) / 10000;
    const deltaAdjust = Math.round((desiredDelta - (next.deltas[d][axis] || 0)) * 10000) / 10000;
    if (Math.abs(deltaAdjust) > 1e-9) {
      next.deltas[d][axis] = desiredDelta;
      if (next.last_confirmed_checkpoint?.deltas?.[d]) {
        next.last_confirmed_checkpoint.deltas[d][axis] = Math.round(
          ((next.last_confirmed_checkpoint.deltas[d][axis] || 0) + deltaAdjust) * 10000,
        ) / 10000;
      }
    }
  }
  // A4 · sync6 B2: 삭제된 전역 피드백 기여가 이미 다른 슬라이더 조정으로 정리된 도메인(및 재접기 대상 외 도메인에서 클램핑 흡수된 p_base 잔여분)을 정확히 상쇄한다
  for (const axis of pCoreRevertedAxes) {
    const deletedShift = deletedPCoreShiftByAxis.get(axis) || 0;
    for (const d of PERSONA_DOMAINS) {
      const pk = `${d}:${axis}`;
      if (replayedPairs.has(pk)) continue;
      if (next.locked[d]?.[axis] || next.locked.global?.[axis]) continue;
      const afterBase = computeEffectivePersona(next, { domainId: d }).p_base[axis];
      const baseShift = afterBase - (beforeBaseByDomain[d]?.[axis] ?? afterBase);
      if (deletedFbByPair.has(pk)) {
        const curAlpha = computePriorDecay(next.domain_interactions?.[d] || 0);
        const discrepancy = baseShift + (1 - curAlpha) * deletedShift;
        if (Math.abs(discrepancy) > 1e-9) {
          next.deltas[d][axis] = Math.round(((next.deltas[d][axis] || 0) - discrepancy) * 10000) / 10000;
          if (next.last_confirmed_checkpoint?.deltas?.[d]) {
            next.last_confirmed_checkpoint.deltas[d][axis] = Math.round(
              ((next.last_confirmed_checkpoint.deltas[d][axis] || 0) - discrepancy) * 10000,
            ) / 10000;
          }
        }
        continue;
      }
      if (deletedDomainAxes.has(pk)) continue;
      if (Math.abs(baseShift) > 1e-9) {
        next.deltas[d][axis] = Math.round(((next.deltas[d][axis] || 0) - baseShift) * 10000) / 10000;
        if (next.last_confirmed_checkpoint?.deltas?.[d]) {
          next.last_confirmed_checkpoint.deltas[d][axis] = Math.round(
            ((next.last_confirmed_checkpoint.deltas[d][axis] || 0) - baseShift) * 10000,
          ) / 10000;
        }
      }
    }
  }
  // srv4 GA2: 자동 학습 사건 삭제 시 그 학습이 올린 domain_interactions를 되돌리고, alpha 변화에 따른 p_base 이동분을 deltas와 체크포인트·남은 전역 기여에 재정렬한다
  if (slowInteractionDrops.size > 0) {
    const pShiftByEvAxis = new Map();
    for (const c of remaining) {
      if (c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id && typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
        const k = `${c.event_id}:${c.axis}`;
        pShiftByEvAxis.set(k, (pShiftByEvAxis.get(k) || 0) + c.p_core_shift);
      }
    }
    for (const [d, dropCount] of slowInteractionDrops.entries()) {
      const midBase = computeEffectivePersona(next, { domainId: d }).p_base;
      const beforeAlpha = computePriorDecay(next.domain_interactions?.[d] || 0);
      next.domain_interactions[d] = Math.max(0, (next.domain_interactions?.[d] || 0) - dropCount);
      const afterAlpha = computePriorDecay(next.domain_interactions[d] || 0);
      const afterBase = computeEffectivePersona(next, { domainId: d }).p_base;
      for (const a of PERSONA_AXES) {
        if (next.locked[d]?.[a] || next.locked.global?.[a]) continue;
        const baseShift = afterBase[a] - midBase[a];
        if (Math.abs(baseShift) > 1e-9) {
          next.deltas[d][a] = Math.round(((next.deltas[d][a] || 0) - baseShift) * 10000) / 10000;
        }
      }
      const confDrop = confirmedSlowDrops.get(d) || 0;
      if (confDrop > 0 && next.last_confirmed_checkpoint?.domain_interactions) {
        const ckptBeforeN = next.last_confirmed_checkpoint.domain_interactions[d] || 0;
        const ckptBeforeA = computePriorDecay(ckptBeforeN);
        const ckptAfterN = Math.max(0, ckptBeforeN - confDrop);
        const ckptAfterA = computePriorDecay(ckptAfterN);
        next.last_confirmed_checkpoint.domain_interactions[d] = ckptAfterN;
        if (next.last_confirmed_checkpoint.deltas?.[d]) {
          for (const a of PERSONA_AXES) {
            if (next.locked[d]?.[a] || next.locked.global?.[a]) continue;
            const seedVal = next.seed_domain?.[d]?.[a] ?? 0.5;
            const coreVal = next.p_core?.[a] ?? 0.5;
            const ckptShift = (ckptAfterA - ckptBeforeA) * (seedVal - coreVal);
            if (Math.abs(ckptShift) > 1e-9) {
              next.last_confirmed_checkpoint.deltas[d][a] = Math.round(((next.last_confirmed_checkpoint.deltas[d][a] || 0) - ckptShift) * 10000) / 10000;
            }
          }
        }
      }
      if (Math.abs(afterAlpha - beforeAlpha) > 1e-9) {
        for (const c of remaining) {
          if (c.kind === 'directional_feedback' && c.scope === 'global' && c.domain_id === d && c.event_id) {
            const pShift = pShiftByEvAxis.get(`${c.event_id}:${c.axis}`) || 0;
            if (pShift !== 0) {
              const prevA = typeof c.applied_alpha === 'number' ? c.applied_alpha : beforeAlpha;
              c.delta = Math.round(((c.delta || 0) + (afterAlpha - prevA) * pShift) * 10000) / 10000;
              c.applied_alpha = afterAlpha;
            }
          }
        }
      }
    }
  }
  // GA4 · A5: 중간 방향 피드백 삭제 시 남은 마지막 피드백의 원래 방향(dir)을 기준으로 가드를 재정렬한다
  for (const pair of deletedGuardPairs) {
    const [d, axis] = pair.split(':');
    if (!next.guards?.floor?.[d] || !next.guards?.ceil?.[d]) continue;
    next.guards.floor[d][axis] = 0;
    next.guards.ceil[d][axis] = 1;
    const remFeedbacks = remaining.filter(c => c.kind === 'directional_feedback' && c.domain_id === d && c.axis === axis);
    if (remFeedbacks.length) {
      const lastFb = remFeedbacks[remFeedbacks.length - 1];
      const curVal = computeEffectivePersona(next, { domainId: d }).p_long[axis];
      const lastDir = typeof lastFb.dir === 'number' ? lastFb.dir : ((lastFb.delta || 0) >= 0 ? 1 : -1);
      if (lastDir > 0) {
        next.guards.floor[d][axis] = Math.min(curVal, 0.55);
      } else {
        next.guards.ceil[d][axis] = Math.max(curVal, 0.45);
      }
    } else {
      // sync8 GA6: 남은 피드백이 없으면 0/1로 풀지 않고 삭제한 피드백이 적용되기 직전 가드(슬라이더 조정 뒤 가드 등)를 되살린다(지금 값을 막는 쪽은 푼다)
      const pg = restorePrevGuardByPair.get(pair);
      if (pg && typeof pg === 'object') {
        const curVal = computeEffectivePersona(next, { domainId: d }).p_long[axis];
        const pf = Number(pg.floor);
        const pc = Number(pg.ceil);
        if (Number.isFinite(pf) && pf >= 0 && pf <= 1 && pf <= curVal + 1e-9) next.guards.floor[d][axis] = pf;
        if (Number.isFinite(pc) && pc >= 0 && pc <= 1 && pc >= curVal - 1e-9) next.guards.ceil[d][axis] = pc;
      }
    }
  }

  // srv8 GB2: 확인 스냅샷은 삭제 영향을 받은 도메인·축만 확인 당시 상태(체크포인트의 deltas · auto_deltas · p_core · seed_domain · domain_interactions) 기준으로 다시 계산해, 미확인 자동 학습이 진행 중인 다른 축이 오염되지 않게 한다
  const affectedSnapshotPairs = new Set([...deletedDomainAxes, ...pairsToReplay]);
  for (const axis of pCoreRevertedAxes) {
    for (const d of PERSONA_DOMAINS) affectedSnapshotPairs.add(`${d}:${axis}`);
  }
  for (const d of slowInteractionDrops.keys()) {
    for (const a of PERSONA_AXES) affectedSnapshotPairs.add(`${d}:${a}`);
  }
  const refreshConfirmedSnapshot = ckpt => {
    const view = {
      ...next,
      deltas: ckpt.deltas || next.deltas,
      auto_deltas: ckpt.auto_deltas || next.auto_deltas,
      p_core: ckpt.p_core || next.p_core,
      seed_domain: ckpt.seed_domain || next.seed_domain,
      domain_interactions: ckpt.domain_interactions || next.domain_interactions,
    };
    const prevSnap = ckpt.p_long_snapshot && typeof ckpt.p_long_snapshot === 'object' ? ckpt.p_long_snapshot : null;
    const out = {};
    for (const d of PERSONA_DOMAINS) {
      const viewLong = computeEffectivePersona(view, { domainId: d }).p_long;
      out[d] = {};
      for (const a of PERSONA_AXES) {
        const keepPrev = prevSnap && !affectedSnapshotPairs.has(`${d}:${a}`) && Number.isFinite(Number(prevSnap[d]?.[a]));
        out[d][a] = keepPrev ? prevSnap[d][a] : viewLong[a];
      }
    }
    return out;
  };

  const inCard = Array.isArray(next.last_confirmed_checkpoint?.source_event_ids) &&
    next.last_confirmed_checkpoint.source_event_ids.includes(deletedEventId);
  // srv9 GB1: 전환 복원 지점 안의 확인 카드 · 기여 · 대기 신호에 남은 삭제 사건도 함께 본다
  const sw = next.pre_switch_checkpoint;
  const hasId = list => Array.isArray(list) && list.includes(deletedEventId);
  const inSwitch = Boolean(sw) && (hasId(sw.source_event_ids)
    || hasId(sw.previous_last_confirmed_checkpoint?.source_event_ids)
    || hasId(sw.last_confirmed_checkpoint?.source_event_ids)
    || (sw.previous_contributions || []).some(c => c?.event_id === deletedEventId || hasId(c?.source_event_ids))
    || Object.values(sw.previous_pending_signals || {}).some(l => Array.isArray(l) && l.some(s => s?.event_id === deletedEventId)));

  if (inCard || touchedDelta) {
    // srv9 GB2: 삭제한 사건 ID 원문 대신 결정론 해시를 카드 ID에 남긴다
    const genId = typeof idGen === 'function' ? idGen : tag => `${tag}-${next.wipe_epoch}-${next.confirm_seq}-reissued-${checkpointEventHash(deletedEventId)}`;
    const reissued = genId('ckpt');
    next.card_checkpoint_id = reissued;
    if (next.last_confirmed_checkpoint) {
      next.last_confirmed_checkpoint.card_checkpoint_id = reissued;
      next.last_confirmed_checkpoint.source_event_ids = (next.last_confirmed_checkpoint.source_event_ids || []).filter(id => id !== deletedEventId);
      next.last_confirmed_checkpoint.p_long_snapshot = refreshConfirmedSnapshot(next.last_confirmed_checkpoint);
    }
  }
  // sync6 B3: 삭제 후 auto_deltas 변동에 맞춰 last_shown_drift_key를 최신 상태로 갱신한다
  // srv8 GB3 · srv8-r2 Q20: 삭제 전에 보여 준 카드와 삭제 뒤 카드가 똑같을 때만 표시 기록을 잇는다. 아직 안 보여 줬거나(null) 구성이 바뀐 새 카드(A·B → B)는 null로 둔다
  const prevShownKey = state.last_shown_drift_key || null;
  next.last_shown_drift_key = prevShownKey && prevShownKey === (driftKeyOf(next) || null) ? prevShownKey : null;

  // srv8 GB1: 삭제된 사건이 전환 복원 지점에 들어 있으면 무효 표시와 함께 복원용 스냅샷(지운 기억의 흔적)을 모두 비우고 취소 기한 안내용 최소 정보만 남긴다
  if (inSwitch && next.pre_switch_checkpoint) {
    const snap = next.pre_switch_checkpoint;
    next.pre_switch_checkpoint = {
      valid: false,
      switch_id: snap.switch_id ?? null,
      expires_at: snap.expires_at ?? null,
      from_category: snap.from_category ?? snap.previous_category_id ?? null,
      to_category: snap.to_category ?? snap.next_category_id ?? null,
    };
  }

  return { ok: true, state: next, cardReissued: inCard || touchedDelta, switchInvalidated: inSwitch };
}
  return Object.freeze({ checkpointEventHash, matchesCardCheckpoint, computePriorDecay, createInitialPersonaState, clonePersonaState, computeEffectivePersona, applyDirectionalFeedback, setAxisHardLock, setHonorific, applySlowLearningSignal, checkWeeklyDriftCard, switchCategory, confirmWeeklyCard, rollbackWeeklyCard, cancelCategorySwitch, evaluateSycophancyGuard, invalidatePersonaForDeletedEvent });
  })();
  // ── packages/motif/src/explore.mjs ──
  const __motif_explore = (() => {
  const { ALL_CATEGORY_IDS, CATEGORY_CATALOG } = __motif_constants;
// SYNK 모티프 2단계 카테고리 중심 EVI 탐색 엔진:
// - 2층 구조화 문항 은행(universal_core / category_overlay), 모든 문항에 닫힌 5종 + neutral_default 6키 framing_map 완비
// - 부모 문항 메타 AND 선택 프레이밍 메타 이중 가드(연령 잠금, 민감 동의, 3단 주제 나무 차단/쿨다운, 탐색 예산)
// - 카테고리 가중 EVI 선택 + 공통 필수 누락 방지 하한 + 사전 예측 선기록
// - 3단 정서-논리 변속기(Affect-Logic Gearbox) + 2차원 암묵 거부 보정(Topic Delta x Session Energy)



const mkFraming = ({ topic_path, age_lock = 'none', sensitivity_tag = 'daily_taste', high_risk = false, prompt, optionA, optionB }) =>
  Object.freeze({ topic_path, age_lock, sensitivity_tag, high_risk, prompt, optionA, optionB });

// 모든 문항은 5종 + neutral_default 6키 모두에 독립 가드 메타를 부착한다.
const QUESTION_BANK = Object.freeze([
  Object.freeze({
    id: 'q_core_deadline_pressure',
    layer: 'universal_core',
    core_slot_key: 'decision_style',
    categories: ALL_CATEGORY_IDS,
    topic_path: '업무>마감>압박대응',
    age_lock: 'none',
    sensitivity_tag: 'work_strength',
    high_risk: false,
    framing_map: Object.freeze({
      routine_coach: mkFraming({
        topic_path: '루틴>운동>목표량조절',
        prompt: '오늘 정한 운동 목표량을 반밖에 못 채웠을 때, 내일 두 배로 만회하자며 밀어붙이는 쪽이 편하신가요, 아니면 오늘은 여기서 끊고 내일 가볍게 이어 가는 쪽이 편하신가요?',
        optionA: { id: 'push_catchup', label: '내일 더 채워서 만회하는 쪽', value: '밀린 목표는 다음 날 집중해서 만회하는 편' },
        optionB: { id: 'reset_steady', label: '오늘 선 긋고 내일 가볍게 이어 가는 쪽', value: '무리하지 않고 다음 날 리듬부터 다시 챙기는 편' },
      }),
      work_chief: mkFraming({
        topic_path: '업무>마감>압박대응',
        prompt: '일정이 빠듯해졌을 때 범위를 줄여서라도 마감을 지키는 쪽이신가요, 아니면 시간을 더 쓰더라도 원래 완성도를 끝까지 채우는 쪽이신가요?',
        optionA: { id: 'ship_on_time', label: '범위를 줄여 마감부터 지키는 쪽', value: '핵심 범위로 압축해 마감 준수를 최우선으로 둠' },
        optionB: { id: 'full_quality', label: '완성도를 끝까지 채우는 쪽', value: '일정을 조율하더라도 목표 완성도를 끝까지 확보함' },
      }),
      warm_companion: mkFraming({
        topic_path: '일상>리듬>하루마무리',
        prompt: '하루 계획이 반쯤 밀렸을 때 밤에라도 끝내 놓고 자야 마음이 놓이시나요, 아니면 오늘 수고했다며 내일로 넘기는 편이 편하신가요?',
        optionA: { id: 'finish_today', label: '오늘 안에 매듭짓고 쉬는 쪽', value: '작은 일이라도 당일 매듭을 지어야 마음이 편함' },
        optionB: { id: 'carry_tomorrow', label: '내일로 가볍게 넘기는 쪽', value: '컨디션을 우선해 무리하지 않고 다음 날 이어 감' },
      }),
      study_pacemaker: mkFraming({
        topic_path: '학습>진도>복습계획',
        prompt: '계획한 공부 분량이 밀렸을 때 주말에 몰아서 따라잡는 쪽이 잘 맞으시나요, 아니면 진도를 줄이고 핵심만 복습하는 쪽이 잘 맞으시나요?',
        optionA: { id: 'catchup_block', label: '몰아서 원래 진도를 따라잡는 쪽', value: '계획한 전체 분량을 보충 시간으로 끝까지 소화함' },
        optionB: { id: 'core_review', label: '범위를 줄여 핵심부터 챙기는 쪽', value: '밀린 분량은 핵심 요약 중심으로 재조정함' },
      }),
      creative_mate: mkFraming({
        topic_path: '창작>초안>완성속도',
        prompt: '아이디어 초안이 덜 다듬어졌을 때 일단 내놓고 반응을 보며 고치는 쪽이신가요, 아니면 혼자 충분히 다듬은 뒤 꺼내는 쪽이신가요?',
        optionA: { id: 'iterate_fast', label: '빨리 꺼내서 고쳐 나가는 쪽', value: '초안을 빠르게 띄우고 피드백으로 다듬는 편' },
        optionB: { id: 'polish_first', label: '충분히 다듬은 뒤 공개하는 쪽', value: '초안 완성도를 높인 뒤 공개하는 편' },
      }),
      neutral_default: mkFraming({
        topic_path: '업무>마감>압박대응',
        prompt: '시간이 부족할 때 핵심만 빠르게 끝내는 쪽과 완성도를 끝까지 채우는 쪽 중 어느 편이 더 편하신가요?',
        optionA: { id: 'fast_core', label: '핵심만 빠르게 마무리하는 쪽', value: '제한 시간 안에 핵심 결과부터 완성하는 편' },
        optionB: { id: 'deep_finish', label: '완성도를 끝까지 채우는 쪽', value: '시간이 더 들더라도 세부 완성도를 챙기는 편' },
      }),
    }),
  }),

  Object.freeze({
    id: 'q_core_feedback_tone',
    layer: 'universal_core',
    core_slot_key: 'feedback_style',
    categories: ALL_CATEGORY_IDS,
    topic_path: '소통>피드백>직설수준',
    age_lock: 'none',
    sensitivity_tag: 'daily_taste',
    high_risk: false,
    framing_map: Object.freeze({
      routine_coach: mkFraming({
        topic_path: '루틴>동기부여>피드백방식',
        prompt: '루틴이 흔들릴 때 바로 정신이 번쩍 들게 직선으로 짚어 주는 쪽이 좋으신가요, 아니면 잘한 점부터 챙기며 부드럽게 끌어 주는 쪽이 좋으신가요?',
        optionA: { id: 'direct_push', label: '바로 짚어 주는 직선 코칭', value: '빈틈을 돌려 말하지 않고 직선으로 짚어 주기를 선호함' },
        optionB: { id: 'gentle_encourage', label: '잘한 점부터 챙기는 부드러운 코칭', value: '잘한 점을 먼저 짚고 실행 부담을 낮춰 주기를 선호함' },
      }),
      work_chief: mkFraming({
        topic_path: '업무>보고>피드백방식',
        prompt: '기획안이나 초안을 점검받을 때 허점부터 바로 짚는 보고가 편하신가요, 아니면 강점과 보완점을 나란히 정리해 주는 보고가 편하신가요?',
        optionA: { id: 'flaw_first', label: '허점과 리스크부터 바로 짚기', value: '허점과 리스크부터 먼저 짚어 주는 직선 피드백을 선호함' },
        optionB: { id: 'balanced_note', label: '강점과 보완점 균형 정리', value: '강점과 개선안을 나란히 비교하는 균형 피드백을 선호함' },
      }),
      warm_companion: mkFraming({
        topic_path: '소통>대화>조언방식',
        prompt: '고민을 이야기할 때 먼저 마음을 충분히 들어 주는 쪽이 편하신가요, 아니면 차분하게 다른 시각도 함께 짚어 주는 쪽이 편하신가요?',
        optionA: { id: 'empathy_first', label: '먼저 충분히 공감해 주기', value: '해결책보다 감정과 상황을 먼저 들어 주기를 선호함' },
        optionB: { id: 'perspective_mix', label: '공감 뒤에 다른 시각 한 가지 보태기', value: '공감 후 차분하게 다른 관점을 하나 제시해 주기를 선호함' },
      }),
      study_pacemaker: mkFraming({
        topic_path: '학습>오답>교정방식',
        prompt: '틀린 문제를 짚을 때 왜 틀렸는지 핵심만 딱 집어 주는 쪽이 좋으신가요, 아니면 맞은 부분부터 격려하며 천천히 풀어 주는 쪽이 좋으신가요?',
        optionA: { id: 'sharp_fix', label: '틀린 이유 핵심만 바로 짚기', value: '오답 원인과 해결 규칙을 짧고 분명하게 짚어 주기를 선호함' },
        optionB: { id: 'step_encourage', label: '격려하며 차근차근 풀어 주기', value: '이해한 부분을 먼저 확인하고 단계별로 설명해 주기를 선호함' },
      }),
      creative_mate: mkFraming({
        topic_path: '창작>기획>비평방식',
        prompt: '아이디어를 꺼냈을 때 아쉬운 지점을 솔직히 말해 주는 쪽이 도움이 되시나요, 아니면 일단 살릴 구석을 더 키워 보는 쪽이 도움이 되시나요?',
        optionA: { id: 'candid_critique', label: '아쉬운 지점을 솔직히 짚기', value: '아이디어의 약점을 솔직하게 검증해 주기를 선호함' },
        optionB: { id: 'build_on', label: '살릴 지점부터 먼저 키워 보기', value: '아이디어의 가능성을 먼저 확장한 뒤 다듬기를 선호함' },
      }),
      neutral_default: mkFraming({
        topic_path: '소통>피드백>직설수준',
        prompt: '피드백을 받을 때 결론과 개선점부터 바로 듣는 쪽과 부드럽게 균형을 맞춰 듣는 쪽 중 어느 편이 좋으신가요?',
        optionA: { id: 'direct', label: '결론과 개선점부터 바로 듣기', value: '핵심 개선점을 앞세워 직선으로 전달해 주기를 선호함' },
        optionB: { id: 'balanced', label: '부드럽게 균형 맞춰 듣기', value: '배경과 장점을 함께 짚으며 완곡하게 전달해 주기를 선호함' },
      }),
    }),
  }),

  Object.freeze({
    id: 'q_core_answer_length',
    layer: 'universal_core',
    core_slot_key: 'answer_length',
    categories: ALL_CATEGORY_IDS,
    topic_path: '소통>출력>길이선호',
    age_lock: 'none',
    sensitivity_tag: 'daily_taste',
    high_risk: false,
    framing_map: Object.freeze({
      routine_coach: mkFraming({
        topic_path: '루틴>안내>길이선호',
        prompt: '오늘 할 루틴 안내를 받을 때 체크리스트 3줄로 딱 끊어 주는 쪽이 편하신가요, 아니면 이유와 팁까지 곁들여 주는 쪽이 편하신가요?',
        optionA: { id: 'short_3', label: '체크리스트 3줄로 짧게', value: '3줄 이내 핵심 체크리스트 중심의 짧은 답변' },
        optionB: { id: 'with_tips', label: '이유와 팁까지 자세히', value: '배경 이유와 실천 팁을 함께 담은 설명형 답변' },
      }),
      work_chief: mkFraming({
        topic_path: '업무>보고>길이선호',
        prompt: '업무 답변은 결론 3줄과 바로 쓸 문구만 받는 쪽이 편하신가요, 아니면 판단 근거와 선택지 비교까지 함께 받는 쪽이 편하신가요?',
        optionA: { id: 'exec_short', label: '결론 3줄과 바로 쓸 문구', value: '결론 3줄 요약과 바로 쓸 문구 중심의 짧은 답변' },
        optionB: { id: 'exec_compare', label: '근거와 선택지 비교까지', value: '근거와 장단점 비교를 포함한 구조화 답변' },
      }),
      warm_companion: mkFraming({
        topic_path: '일상>대화>호흡길이',
        prompt: '대화할 때 짧게 주고받는 티키타카 호흡이 편하신가요, 아니면 조금 여유 있게 생각을 풀어 주는 편이 편하신가요?',
        optionA: { id: 'short_chat', label: '짧고 가볍게 주고받기', value: '짧고 부담 없는 대화 호흡' },
        optionB: { id: 'rich_chat', label: '생각을 여유 있게 풀어 주기', value: '맥락을 충분히 풀어 주는 차분한 설명' },
      }),
      study_pacemaker: mkFraming({
        topic_path: '학습>설명>길이선호',
        prompt: '개념 설명은 한 문장 핵심과 예시 하나로 짧게 보는 쪽이 좋으신가요, 아니면 원리부터 차근차근 길게 보는 쪽이 좋으신가요?',
        optionA: { id: 'compact_example', label: '핵심 한 문장과 예시 하나', value: '핵심 요약과 대표 예시 중심의 압축 설명' },
        optionB: { id: 'deep_walkthrough', label: '원리부터 차근차근 자세히', value: '원리와 단계별 풀이를 자세히 짚는 설명' },
      }),
      creative_mate: mkFraming({
        topic_path: '창작>브레인스토밍>출력길이',
        prompt: '아이디어 제안을 받을 때 짧은 후보 5개를 빠르게 보는 쪽이 좋으신가요, 아니면 강한 후보 2개에 살을 붙여 보는 쪽이 좋으신가요?',
        optionA: { id: 'many_short', label: '짧은 후보 여러 개 빠르게', value: '짧은 선택지를 빠르게 펼쳐 주는 구성' },
        optionB: { id: 'few_deep', label: '강한 후보 2개를 구체적으로', value: '핵심 후보 2개를 구체적으로 완성해 주는 구성' },
      }),
      neutral_default: mkFraming({
        topic_path: '소통>출력>길이선호',
        prompt: '평소 AI 답변은 핵심 위주로 짧게 받는 쪽과 맥락을 충분히 담아 받는 쪽 중 어느 쪽이 더 편하신가요?',
        optionA: { id: 'concise', label: '핵심 위주로 짧게', value: '불필요한 서론 없이 핵심만 짧게 정리' },
        optionB: { id: 'detailed', label: '맥락을 충분히 담아 자세히', value: '배경과 근거를 충분히 포함한 상세 설명' },
      }),
    }),
  }),

  Object.freeze({
    id: 'q_overlay_relation_conflict',
    layer: 'category_overlay',
    guide_domain: 'relation_values',
    overlay_slot_key: 'conflict_pace',
    categories: Object.freeze(['warm_companion', 'neutral_default']),
    topic_path: '관계>갈등>해소속도',
    age_lock: 'adult',
    sensitivity_tag: 'sensitive_derived',
    high_risk: false,
    framing_map: Object.freeze({
      routine_coach: mkFraming({
        topic_path: '관계>갈등>해소속도',
        age_lock: 'adult',
        sensitivity_tag: 'sensitive_derived',
        prompt: '가까운 사람과 서운한 일이 생겼을 때 그 자리에서 바로 풀어야 직성이 풀리시나요, 아니면 하루쯤 식히고 차분히 말하는 쪽이 편하신가요?',
        optionA: { id: 'resolve_now', label: '바로 이야기해 푸는 쪽', value: '갈등은 미루지 않고 바로 대화해 정리하는 편' },
        optionB: { id: 'cool_down', label: '하루 식히고 차분히 말하는 쪽', value: '감정을 가라앉힌 뒤 차분하게 대화하는 편' },
      }),
      work_chief: mkFraming({
        topic_path: '관계>갈등>해소속도',
        age_lock: 'adult',
        sensitivity_tag: 'sensitive_derived',
        prompt: '가까운 관계에서 의견이 어긋날 때 바로 짚고 넘어가야 편하신가요, 아니면 서로 시간을 두고 정리한 뒤 말하는 쪽이 편하신가요?',
        optionA: { id: 'resolve_now', label: '바로 짚고 정리하는 쪽', value: '갈등은 미루지 않고 바로 대화해 정리하는 편' },
        optionB: { id: 'cool_down', label: '시간을 두고 정리한 뒤 말하는 쪽', value: '감정을 가라앉힌 뒤 차분하게 대화하는 편' },
      }),
      warm_companion: mkFraming({
        topic_path: '관계>갈등>해소속도',
        age_lock: 'adult',
        sensitivity_tag: 'sensitive_derived',
        prompt: '서운할 때 바로 푸는 쪽과 하루 식히고 말하는 쪽이 딱 갈리더라고요. 어느 쪽이 더 마음이 편하신가요?',
        optionA: { id: 'resolve_now', label: '바로 풀어 내는 쪽', value: '갈등은 미루지 않고 바로 대화해 정리하는 편' },
        optionB: { id: 'cool_down', label: '하루 식히고 말하는 쪽', value: '감정을 가라앉힌 뒤 차분하게 대화하는 편' },
      }),
      study_pacemaker: mkFraming({
        topic_path: '관계>갈등>해소속도',
        age_lock: 'adult',
        sensitivity_tag: 'sensitive_derived',
        prompt: '가까운 사람과 마음이 어긋났을 때 바로 풀고 넘어가야 집중이 되시나요, 아니면 하루 정리한 뒤 대화하는 쪽이 편하신가요?',
        optionA: { id: 'resolve_now', label: '바로 풀고 넘어가는 쪽', value: '갈등은 미루지 않고 바로 대화해 정리하는 편' },
        optionB: { id: 'cool_down', label: '정리한 뒤 대화하는 쪽', value: '감정을 가라앉힌 뒤 차분하게 대화하는 편' },
      }),
      creative_mate: mkFraming({
        topic_path: '관계>갈등>해소속도',
        age_lock: 'adult',
        sensitivity_tag: 'sensitive_derived',
        prompt: '가까운 사람과 서운한 순간이 오면 바로 꺼내서 푸는 쪽이신가요, 아니면 한 박자 쉬고 정리해서 말하는 쪽이신가요?',
        optionA: { id: 'resolve_now', label: '바로 꺼내 푸는 쪽', value: '갈등은 미루지 않고 바로 대화해 정리하는 편' },
        optionB: { id: 'cool_down', label: '한 박자 쉬고 말하는 쪽', value: '감정을 가라앉힌 뒤 차분하게 대화하는 편' },
      }),
      neutral_default: mkFraming({
        topic_path: '관계>갈등>해소속도',
        age_lock: 'adult',
        sensitivity_tag: 'sensitive_derived',
        prompt: '가까운 관계에서 서운함이 생겼을 때 바로 이야기하는 쪽과 잠시 식힌 뒤 이야기하는 쪽 중 어느 편이 맞으신가요?',
        optionA: { id: 'resolve_now', label: '바로 이야기하는 쪽', value: '갈등은 미루지 않고 바로 대화해 정리하는 편' },
        optionB: { id: 'cool_down', label: '잠시 식힌 뒤 이야기하는 쪽', value: '감정을 가라앉힌 뒤 차분하게 대화하는 편' },
      }),
    }),
  }),
]);

function isUnderTopicPath(candidatePath, blockedPath) {
  if (!candidatePath || !blockedPath) return false;
  if (candidatePath === blockedPath || candidatePath.startsWith(`${blockedPath}>`)) return true;
  // GB2 · GD11 · GB3: 음성 영구 차단('user>운동', 'user>마감')은 3단 주제 나무 각 세그먼트와 대조하되, 복합 주제('user>출근 시간')는 모든 낱말이 일치해야 차단한다
  if (blockedPath.startsWith('user>')) {
    const tokens = blockedPath.slice(5).normalize('NFKC').toLowerCase().split(/\s+/u).filter(t => [...t].length >= 1);
    const segments = String(candidatePath).normalize('NFKC').toLowerCase().split('>').map(s => s.trim()).filter(Boolean);
    if (tokens.length > 0 && tokens.every(tok => segments.some(seg => ([...tok].length >= 2 ? seg.includes(tok) : seg === tok)))) return true;
  }
  return false;
}

function isTopicBlockedOrCooling(topicPath, state, nowMs) {
  if (!topicPath) return false;
  const blockedList = Array.isArray(state.blocked_topics) ? state.blocked_topics : Object.keys(state.blocked_topics || {});
  for (const bp of blockedList) {
    if (isUnderTopicPath(topicPath, bp)) return true;
  }
  for (const [cp, info] of Object.entries(state.cooldown_topics || {})) {
    const untilMs = Date.parse(info?.until || '');
    if (Number.isFinite(untilMs) && nowMs < untilMs && isUnderTopicPath(topicPath, cp)) {
      return true;
    }
  }
  return false;
}

function passesGuardMeta(meta, state, nowMs) {
  if (!meta) return false;
  if (meta.high_risk === true) return false;
  if (meta.age_lock === 'adult' && (state.age_status !== 'adult' || state.minor_relocked === true)) return false;
  if (meta.sensitivity_tag === 'sensitive_derived') {
    if (state.compartment_id === 'company') return false;
    if (state.age_status !== 'adult' || state.minor_relocked === true || state.sensitive_derived_consent !== true) return false;
  }
  if (isTopicBlockedOrCooling(meta.topic_path, state, nowMs)) return false;
  return true;
}

/**
 * 탐색 예산 검사: 최근 10턴 중 모티프 선제 탐색 2턴 이하 AND 직전 턴이 탐색이면 금지(2턴 연속 금지).
 */
function checkExploreBudget(recentTurns = []) {
  const window10 = (Array.isArray(recentTurns) ? recentTurns : []).slice(-10);
  if (window10.length > 0 && window10[window10.length - 1]?.isExplore === true) {
    return { allowed: false, reason: 'NO_CONSECUTIVE_EXPLORE' };
  }
  const exploreCount = window10.filter(t => t?.isExplore === true).length;
  if (exploreCount >= 2) {
    return { allowed: false, reason: 'BUDGET_EXCEEDED_2_OF_10' };
  }
  return { allowed: true, reason: null, usedIn10: exploreCount };
}

/**
 * 카테고리 중심 EVI 문항 선택(부모 문항 메타 AND 선택 프레이밍 메타 이중 가드).
 */
function selectNextExploration({
  state,
  recentTurns = [],
  sessionEnergy = 0.7,
  now = new Date().toISOString(),
  bank = QUESTION_BANK,
} = {}) {
  // B2: 만 14세 미만 확인 대기(pending_under_14_confirm) 중에는 탐색 문항을 출제하지 않는다(fail-closed)
  if (!state || state.pending_wipe || state.access_quarantined || state.storage_frozen_under_14 || state.pending_under_14_confirm) {
    return { selected: null, reason: 'STATE_UNAVAILABLE' };
  }
  const budget = checkExploreBudget(recentTurns);
  if (!budget.allowed) {
    return { selected: null, reason: budget.reason };
  }

  const nowMs = Date.parse(now) || Date.now();
  const activeCat = ALL_CATEGORY_IDS.includes(state.persona?.active_chat_category_id)
    ? state.persona.active_chat_category_id
    : 'neutral_default';
  const answeredIds = new Set((state.explore_history || []).map(h => h.question_id));
  // GC22: 이미 예측 선기록으로 물어본 문항은 같은 질문으로 반복 출제하지 않는다
  const predictedIds = new Set(Object.keys(state.explore_predictions || {}));

  let best = null;
  for (const q of bank) {
    if (!q || answeredIds.has(q.id) || predictedIds.has(q.id)) continue;
    if (q.layer === 'category_overlay' && q.guide_domain === 'relation_values' && state.compartment_id === 'company') continue;

    // 6키 중 현재 활성 카테고리 프레이밍 선택(없으면 neutral_default)
    const framingKey = q.framing_map?.[activeCat] ? activeCat : 'neutral_default';
    const framing = q.framing_map?.[framingKey];
    if (!framing) continue;

    // 부모 문항 메타 AND 실제 발화 프레이밍 메타 양쪽 모두 통과해야 함!
    if (!passesGuardMeta(q, state, nowMs)) continue;
    if (!passesGuardMeta(framing, state, nowMs)) continue;

    // EVI 점수: 카테고리 적합도 + 공통 필수 누락 방지 하한 보정
    const missingCoreBonus = q.layer === 'universal_core' && q.core_slot_key && !state.universal_core?.[q.core_slot_key] ? 1.5 : 0.4;
    const categoryFit = q.categories?.includes(activeCat) ? 1.2 : 0.8;
    // B5: sessionEnergy가 0일 때 falsy로 0.5가 되지 않게 유한 숫자로 정확히 판정한다
    const energy = sessionEnergy !== null && sessionEnergy !== '' && Number.isFinite(Number(sessionEnergy)) ? Number(sessionEnergy) : 0.5;
    const acceptProb = Math.max(0.2, Math.min(0.95, 0.55 + energy * 0.35));
    const evi = Math.round((acceptProb * missingCoreBonus * categoryFit) * 1000) / 1000;

    if (!best || evi > best.evi) {
      // 선택 전 모티프의 답 예측 선기록용 값(현재 성격 좌표 기반 결정론적 예측)
      const directVal = state.persona?.p_core?.directness_push ?? 0.5;
      const predictedOption = directVal >= 0.5 ? framing.optionA.id : framing.optionB.id;
      best = {
        evi,
        question_id: q.id,
        layer: q.layer,
        core_slot_key: q.core_slot_key || null,
        guide_domain: q.guide_domain || null,
        overlay_slot_key: q.overlay_slot_key || null,
        framing_key: framingKey,
        category_label: CATEGORY_CATALOG[activeCat]?.label || '기본 파트너',
        topic_path: framing.topic_path,
        parent_topic_path: q.topic_path,
        prompt: framing.prompt,
        optionA: framing.optionA,
        optionB: framing.optionB,
        predicted_option: predictedOption,
      };
    }
  }

  return best ? { selected: best, reason: null } : { selected: null, reason: 'NO_ELIGIBLE_QUESTION' };
}

/**
 * 3단 정서-논리 변속기(Affect-Logic Gearbox):
 * 1단 전적 공감(논리 개입 0%) -> 2단 공감 후 가벼운 다른 시각 한 스푼 -> 3단 소크라테스식 논리 티키타카.
 */
function computeAffectLogicGear({ emotionDensity = 0.2, sighOrAbsolutism = false, userLikesLogic = false } = {}) {
  const density = Number(emotionDensity) || 0;
  if (sighOrAbsolutism || density >= 0.7) {
    return { gear: 1, label: '전적 공감', logicRatio: 0 };
  }
  if (density >= 0.35 || !userLikesLogic) {
    return { gear: 2, label: '공감 후 가벼운 다른 시각', logicRatio: 0.3 };
  }
  return { gear: 3, label: '논리 티키타카', logicRatio: 0.7 };
}

/**
 * 암묵 거부 2차원 보정(Topic Delta x Session Energy):
 * 단답형 어르신·외국인의 평소 짧은 응답을 오탐 봉인하지 않도록 개인 기준선 대비 상대 변화와 세션 에너지를 교차 판별한다.
 */
function evaluateImplicitRejection({
  baselineLen = 30,
  turnLen = 10,
  nextSafeTopicLen = null,
  sessionEnergy = 0.7,
} = {}) {
  const base = Math.max(5, Number(baselineLen) || 30);
  const len = Math.max(0, Number(turnLen) || 0);
  const dropRatio = (base - len) / base;

  // 평소 단답형(baselineLen <= 12)이고 급격한 이탈이 없으면 오탐 방지
  if (base <= 12 && dropRatio < 0.6) {
    return { topicDeltaRejected: false, reason: 'BASELINE_SHORT_SPEAKER_PROTECTED' };
  }
  // GC18: 세션 에너지가 전반적으로 낮고 직후 안전 주제 반응이 아직 없거나 똑같이 짧으면 저에너지로 보류/판단
  if (Number(sessionEnergy) < 0.35 && (nextSafeTopicLen === null || nextSafeTopicLen <= len * 1.2)) {
    return { topicDeltaRejected: false, reason: nextSafeTopicLen === null ? 'PENDING_LOW_ENERGY_CHECK' : 'LOW_SESSION_ENERGY' };
  }
  // GC18: 다음 안전 주제 회복 여부가 아직 없으면(nextSafeTopicLen === null) 거부로 확정하지 않고 보류한다
  if (dropRatio >= 0.6 && nextSafeTopicLen === null) {
    return { topicDeltaRejected: false, reason: 'PENDING_LOW_ENERGY_CHECK' };
  }
  // 특정 주제에서만 기준선 대비 60% 이상 급감했고 직후 안전 주제에서 회복됐으면 암묵 거부(쿨다운 대상)
  if (dropRatio >= 0.6 && nextSafeTopicLen >= base * 0.8) {
    return { topicDeltaRejected: true, reason: 'TOPIC_DELTA_SHARP_DROP' };
  }
  return { topicDeltaRejected: false, reason: 'NORMAL_VARIATION' };
}
  return Object.freeze({ QUESTION_BANK, checkExploreBudget, selectNextExploration, computeAffectLogicGear, evaluateImplicitRejection });
  })();
  // ── packages/motif/src/catalyst.mjs ──
  const __motif_catalyst = (() => {
  const { COMPANY_ALLOWED_INTENTS, PACKET_INTENTS, humanSlotLabel } = __motif_constants;
  const { FAMILY_PRIVATE_SENSITIVE_RE, HEALTH_SENSITIVE_RAW_RE, runDeterministicGate } = __motif_gate;
// SYNK 모티프 3단계 Pillar 1 — 5단계 선제적 촉매(외부 패키지 무의존 순수 ESM).
// - 정적 단방향 공개 수요 목록 10종(내부 오리진 · 실측 원문 0바이트)
// - 제안 카드 + 3갈래 마인드맵 + 선완성 초안 1장 + 4단계 분리 계측(원장 사건 6종은 ledger.mjs가 접는다)
// - fail-closed 가드: 삭제 유예 · 격리 · 만 14세 미만 동결/확인 대기, 회사 칸 의도 제한, 고위험 근거 제외,
//   금지선(forbidden_lines · universal_core.forbid_list · blocked_topics) 필터, 최근 7일 주 2회 상한
// 설계 정본: docs/오리진/SYNK_모티프_3단계_확장설계.md 2절 · 5-1절 · 5-3절




const CATALYST_WEEKLY_CAP = 2;
const CATALYST_DRAFT_MAX_CHARS = 4000;
const CATALYST_L4_EDIT_RATIO_MAX = 0.35;
const CATALYST_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// 설계서 5-1절 확정 문구(원문 고정)
const CATALYST_TEXT = Object.freeze({
  tabCatalyst: '제안과 초안',
  catalystHeading: '먼저 준비한 제안과 초안',
  catalystNote: '자주 하시는 일과 확정된 선호를 바탕으로 바로 쓸 수 있는 3갈래 계획과 첫 초안을 미리 준비합니다.',
  catalystRefreshBtn: '맞춤 제안 확인',
  catalystReasonLabel: '준비한 이유',
  catalystMetaLabel: '예상 시간과 비용',
  catalystDoneLabel: '완료 기준',
  catalystMapPrompt: '마음에 드는 갈래 하나를 고르면 바로 쓸 수 있는 초안 1장을 만들어 드립니다.',
  catalystAcceptBtn: '이 갈래로 초안 만들기',
  catalystDismissBtn: '이번에는 넘기기',
  catalystDraftHeading: '선완성 초안',
  catalystSaveEditBtn: '수정 내용 반영',
  catalystCopyDraftBtn: '초안 복사',
  catalystMarkUsedBtn: '실제로 사용했어요',
  catalystHumanNotice: '새 결제, 한도 초과 작업, 대외 발송, 공개 게시는 내용을 직접 확인한 뒤 실행해 주세요.',
  catalystEmpty: '반복 과업이나 작업 선호를 한두 가지 적어 두시면 바로 쓸 수 있는 제안과 초안을 준비해 드립니다.',
  catalystWeeklyCap: '이번 주 맞춤 제안을 모두 준비해 두었습니다. 아래 제안에서 갈래를 골라 이어서 써 보세요.',
  catalystWeeklyCapEmpty: '이번 주 맞춤 제안 2건을 모두 확인했습니다. 다음 주에 새 제안을 준비해 드립니다.',
  catalystGuarded: '현재 보호 또는 삭제 유예 상태라 새 제안을 만들지 않습니다.',
  catalystCopied: '초안을 클립보드에 복사했습니다.',
  catalystUsedDone: '실제 사용 기록을 반영했습니다.',
});

const CATALYST_PLACEHOLDERS = Object.freeze({
  amount: '[직접 입력: 금액]',
  date: '[직접 입력: 날짜]',
  target: '[직접 입력: 대상]',
});

const ph = CATALYST_PLACEHOLDERS;
const branch = (branch_id, label, summary, steps, draft) =>
  Object.freeze({ branch_id, label, summary, steps: Object.freeze([...steps]), draft: Object.freeze([...draft]) });
const template = def =>
  Object.freeze({
    ...def,
    estimated_cost_note: '추가 비용 없음',
    slot_keys: Object.freeze([...def.slot_keys]),
    branches: Object.freeze([...def.branches]),
  });

// 5-3절 확정 제목 · 이유 · 완료 기준(원문 고정). 초안 틀은 세 자리표시자만 쓰고 출처 없는 숫자 · 가격을 만들지 않는다.
const PUBLIC_DEMAND_CATALOG = Object.freeze([
  template({
    template_id: 'quote_reply_kit',
    intent_enum: 'work_biz',
    title: '고객 견적 안내 첫 답장 초안',
    reason_line: '저장하신 업무 반복 과업과 답변 선호를 바탕으로 준비했습니다.',
    done_criteria: '핵심 범위와 제외 항목이 담긴 첫 답장 1통을 직접 확인한 뒤 보낼 수 있게 정리합니다.',
    estimated_time_min: 10,
    slot_keys: ['recurring_tasks', 'recurring_work', 'customer_segment', 'deliverable_style', 'industry'],
    keywords: /견적|답장|문의|고객|상담|회신/iu,
    branches: [
      branch('scope_first', '범위 먼저 안내', '포함 범위와 제외 항목을 먼저 밝혀 오해를 줄이는 답장', ['포함 범위 확인', '제외 항목 한 줄 정리', '금액과 회신 기한 채우기'], [
        `안녕하세요, ${ph.target}님. 문의 주신 내용 잘 받았습니다.`,
        '이번 견적에는 요청하신 핵심 작업이 포함되며, 범위 밖 작업과 추가 수정은 따로 협의드리겠습니다.',
        `말씀해 주신 범위를 기준으로 한 예상 비용은 ${ph.amount}입니다.`,
        `${ph.date}까지 회신 주시면 일정에 맞춰 바로 준비하겠습니다. 감사합니다.`,
      ]),
      branch('fast_reply', '빠른 첫 회신', '상세 견적 전에 문의 확인과 전달 일정부터 알리는 답장', ['문의 받은 사실 알리기', '상세 견적 전달 날짜 약속', '추가로 필요한 정보 묻기'], [
        `안녕하세요, ${ph.target}님. 보내 주신 문의 잘 받았습니다.`,
        `정확한 견적은 ${ph.date}까지 정리해 다시 보내 드리겠습니다.`,
        '그 전에 원하시는 일정과 꼭 들어가야 할 내용을 알려 주시면 더 정확하게 준비하겠습니다.',
        '편하게 회신 주세요. 감사합니다.',
      ]),
      branch('option_compare', '선택지 비교형', '기본안과 확장안 두 가지로 나눠 고르기 쉽게 만든 답장', ['기본안 범위 정리', '확장안 추가 항목 정리', '두 안의 금액 자리 채우기'], [
        `안녕하세요, ${ph.target}님. 문의 주신 내용을 바탕으로 두 가지 안을 준비했습니다.`,
        `기본안은 요청하신 핵심 작업만 담았고 예상 비용은 ${ph.amount}입니다.`,
        `확장안은 기본안에 추가 작업을 더한 구성이며 예상 비용은 ${ph.amount}입니다.`,
        `원하시는 안을 ${ph.date}까지 알려 주시면 바로 진행하겠습니다. 감사합니다.`,
      ]),
    ],
  }),
  template({
    template_id: 'weekly_priority_brief',
    intent_enum: 'work_biz',
    title: '이번 주 핵심 과업 3선 정리',
    reason_line: '우선순위 기준과 업무 선호를 바탕으로 이번 주 집중 순서를 잡았습니다.',
    done_criteria: '이번 주 반드시 끝낼 일 3개와 보류할 일을 한 장으로 확정합니다.',
    estimated_time_min: 15,
    slot_keys: ['priority_rule', 'decision_style', 'recurring_tasks', 'time_budget', 'decision_bottleneck'],
    keywords: /우선순위|이번\s*주|주간|핵심\s*과업|마감|할\s*일|일정/iu,
    branches: [
      branch('deadline_first', '마감 순서', '마감이 가까운 일부터 세 가지를 고르는 정리', ['마감 날짜 모으기', '가까운 순서 세 가지 고르기', '나머지 보류 표시'], [
        `1순위: ${ph.date} 마감 과업`,
        `2순위: ${ph.date} 마감 과업`,
        `3순위: ${ph.date} 마감 과업`,
        '보류: 이번 주에 하지 않아도 되는 일',
      ]),
      branch('impact_first', '영향 큰 일 먼저', '결과에 가장 큰 영향을 주는 일부터 세 가지를 고르는 정리', ['이번 주 성과에 직결되는 일 찾기', '영향 큰 순서 세 가지 고르기', '나머지 보류 표시'], [
        '1순위: 이번 주 결과를 가장 크게 바꾸는 일',
        '2순위: 다른 일의 막힘을 푸는 일',
        `3순위: ${ph.target}에게 약속한 일`,
        '보류: 영향은 작고 시간이 많이 드는 일',
      ]),
      branch('energy_fit', '시간대 맞춤', '집중이 잘 되는 시간대에 무거운 일을 배치하는 정리', ['집중 잘 되는 시간대 확인', '무거운 일 세 가지 배치', '가벼운 일은 자투리 시간으로'], [
        '집중 시간: 가장 무거운 과업 1개',
        '두 번째 집중 시간: 다음으로 무거운 과업 1개',
        `${ph.date}: 마무리 점검이 필요한 과업 1개`,
        '자투리 시간: 답장과 정리 같은 가벼운 일',
      ]),
    ],
  }),
  template({
    template_id: 'client_followup_nudge',
    intent_enum: 'work_biz',
    title: '미회신 고객 정중한 확인 메시지',
    reason_line: '고객 응대 선호와 간결한 전달 방식을 반영해 준비했습니다.',
    done_criteria: '부담 주지 않으면서 다음 일정을 묻는 짧은 확인 메시지 1통을 완성합니다.',
    estimated_time_min: 5,
    slot_keys: ['customer_segment', 'recurring_work', 'recurring_tasks', 'deliverable_style'],
    keywords: /고객|회신|후속|연락|팔로업|거래처|미팅/iu,
    branches: [
      branch('soft_check', '가볍게 안부', '안부와 함께 가볍게 진행 여부를 묻는 메시지', ['안부 한 줄', '지난 제안 상기', '편한 회신 요청'], [
        `안녕하세요, ${ph.target}님. 잘 지내고 계신지요.`,
        '지난번 말씀 나눈 내용이 어떻게 정리되고 있는지 궁금해 연락드렸습니다.',
        '편하실 때 짧게라도 회신 주시면 다음 준비에 큰 도움이 됩니다.',
      ]),
      branch('schedule_ask', '다음 일정 묻기', '다음 미팅이나 결정 일정을 구체적으로 묻는 메시지', ['지난 대화 요약', '가능한 날짜 제안', '회신 방법 안내'], [
        `안녕하세요, ${ph.target}님. 지난번 논의 이어서 연락드립니다.`,
        `혹시 ${ph.date} 즈음 다음 일정을 잡을 수 있을지 여쭙고 싶습니다.`,
        '편한 시간을 알려 주시면 그에 맞추겠습니다.',
      ]),
      branch('value_reminder', '도움 되는 정보와 함께', '고객에게 도움 되는 정보 한 가지를 곁들인 메시지', ['고객에게 맞는 정보 한 가지 고르기', '정보와 함께 안부', '부담 없는 회신 요청'], [
        `안녕하세요, ${ph.target}님. 지난번 이야기와 관련해 참고하실 만한 내용이 있어 함께 전해 드립니다.`,
        '필요하시면 자세한 내용도 정리해 드리겠습니다.',
        '진행 여부는 편하실 때 알려 주세요.',
      ]),
    ],
  }),
  template({
    template_id: 'meeting_action_memo',
    intent_enum: 'work_biz',
    title: '회의 결론과 할 일 1장 요약',
    reason_line: '결론 우선 정리 선호를 반영해 회의 직후 바로 공유할 틀을 준비했습니다.',
    done_criteria: '결정 사항과 담당자, 기한이 드러나는 요약본 1장을 마무리합니다.',
    estimated_time_min: 10,
    slot_keys: ['conclusion_order', 'recurring_tasks', 'recurring_work', 'deliverable_style', 'answer_structure'],
    keywords: /회의|미팅|회의록|요약|결론|공유/iu,
    branches: [
      branch('decision_list', '결정 사항 중심', '정해진 것과 남은 것을 먼저 보여 주는 요약', ['결정 사항 모으기', '남은 쟁점 표시', '담당과 기한 붙이기'], [
        '오늘 정한 것: 회의에서 합의한 결정 사항',
        '아직 남은 것: 다음 회의에서 다룰 쟁점',
        `할 일: ${ph.target} 담당, ${ph.date}까지`,
      ]),
      branch('owner_table', '담당자별 정리', '사람마다 맡은 일과 기한을 한눈에 보여 주는 요약', ['참석자 이름 적기', '사람별 할 일 한 줄', '기한 붙이기'], [
        `${ph.target}: 맡은 일 한 줄, ${ph.date}까지`,
        `${ph.target}: 맡은 일 한 줄, ${ph.date}까지`,
        `다음 회의: ${ph.date}`,
      ]),
      branch('share_message', '바로 보내는 공유 메시지', '참석자에게 바로 보낼 짧은 공유 메시지', ['결론 한 줄', '할 일과 담당 세 줄', '다음 회의 날짜'], [
        '오늘 회의 결론 공유드립니다.',
        `결정: 회의에서 합의한 내용 한 줄`,
        `할 일: ${ph.target} 담당, ${ph.date}까지`,
        '빠진 내용이 있으면 편하게 말씀해 주세요.',
      ]),
    ],
  }),
  template({
    template_id: 'shortform_hook_draft',
    intent_enum: 'writing_shortform',
    title: '숏폼 첫 3초 도입과 구성 초안',
    reason_line: '창작 분야와 선호하는 호흡을 바탕으로 첫 문장 틀을 준비했습니다.',
    done_criteria: '시선을 잡는 첫 문장과 3단 전개 뼈대 1편을 완성합니다.',
    estimated_time_min: 15,
    slot_keys: ['creative_genre', 'hook_preference', 'reference_tone', 'audience_feel', 'draft_format', 'recurring_tasks'],
    keywords: /숏폼|릴스|쇼츠|틱톡|영상|도입|훅|콘텐츠/iu,
    branches: [
      branch('question_hook', '질문으로 시작', '보는 사람에게 질문을 던지며 시작하는 구성', ['궁금증을 여는 질문 한 줄', '답을 보여 주는 장면', '마무리 한 줄'], [
        `첫 문장: ${ph.target}라면 이 상황에서 어떻게 하시겠어요?`,
        '전개: 문제 상황을 짧게 보여 주기',
        '해결: 내가 찾은 방법 한 가지',
        '마무리: 다음 편을 기대하게 하는 한 줄',
      ]),
      branch('result_first', '결과 먼저 보여 주기', '완성된 결과를 먼저 보여 주고 과정을 되짚는 구성', ['결과 장면 먼저', '과정 핵심 세 컷', '따라 하기 한 줄'], [
        '첫 장면: 완성된 결과를 먼저 보여 주기',
        '전개: 그 결과까지 간 과정 세 단계',
        '포인트: 가장 중요했던 한 가지',
        '마무리: 직접 해 보라는 한 줄',
      ]),
      branch('contrast_hook', '전후 비교', '바뀌기 전과 후를 나란히 보여 주는 구성', ['바뀌기 전 장면', '바뀐 계기 한 줄', '바뀐 뒤 장면'], [
        '첫 장면: 바뀌기 전 모습',
        '전환: 무엇이 달라지게 했는지 한 줄',
        '결과: 바뀐 뒤 모습',
        `마무리: ${ph.target}에게 건네는 한 마디`,
      ]),
    ],
  }),
  template({
    template_id: 'notice_post_draft',
    intent_enum: 'writing_shortform',
    title: '공지와 안내문 1장 초안',
    reason_line: '읽는 사람이 바로 이해할 수 있는 간결한 글쓰기 선호를 반영했습니다.',
    done_criteria: '핵심 안내와 일정, 문의 방법을 빠짐없이 담은 안내문 1통을 완성합니다.',
    estimated_time_min: 10,
    slot_keys: ['deliverable_style', 'draft_format', 'recurring_tasks', 'answer_structure'],
    keywords: /공지|안내문|안내|게시|알림/iu,
    branches: [
      branch('essential_three', '핵심 세 줄', '무엇을, 언제, 어디로 문의하는지 세 줄로 담은 안내', ['무엇을 알리는지 한 줄', '일정 한 줄', '문의 방법 한 줄'], [
        `${ph.target} 여러분께 안내드립니다.`,
        '안내 내용: 이번에 바뀌거나 새로 시작하는 일',
        `일정: ${ph.date}`,
        '문의: 궁금한 점은 담당 창구로 연락해 주세요.',
      ]),
      branch('change_notice', '변경 안내', '무엇이 어떻게 바뀌는지 전후를 나눠 알리는 안내', ['바뀌기 전 내용', '바뀐 뒤 내용', '적용 날짜'], [
        `${ph.target} 여러분께 변경 사항을 안내드립니다.`,
        '기존: 지금까지의 방식',
        `변경: ${ph.date}부터 적용되는 새 방식`,
        '불편을 드려 죄송하며, 문의는 담당 창구로 부탁드립니다.',
      ]),
      branch('friendly_post', '친근한 게시글', '부드러운 말투로 쉽게 읽히는 게시글', ['인사 한 줄', '안내 내용 풀어 쓰기', '마무리 인사'], [
        `안녕하세요, ${ph.target} 여러분.`,
        `${ph.date}에 있을 소식을 미리 알려 드리려고 합니다.`,
        '자세한 내용은 아래를 확인해 주시고, 궁금한 점은 언제든 물어봐 주세요.',
        '늘 함께해 주셔서 감사합니다.',
      ]),
    ],
  }),
  template({
    template_id: 'intro_three_lines',
    intent_enum: 'writing_shortform',
    title: '내 일 3줄 소개문 다듬기',
    reason_line: '전달하고 싶은 핵심 가치와 말투 선호를 바탕으로 준비했습니다.',
    done_criteria: '누구에게 어떤 도움을 주는지 한눈에 읽히는 3줄 소개문을 완성합니다.',
    estimated_time_min: 10,
    slot_keys: ['industry', 'customer_segment', 'reference_tone', 'recurring_tasks'],
    keywords: /소개|프로필|자기소개|브랜드|한\s*줄/iu,
    branches: [
      branch('who_what_why', '누구에게 무엇을', '돕는 대상과 하는 일, 이유를 차례로 담은 소개', ['돕는 대상 한 줄', '하는 일 한 줄', '이 일을 하는 이유 한 줄'], [
        `${ph.target}을 돕습니다.`,
        '제가 하는 일은 그분들의 가장 번거로운 일을 덜어 드리는 것입니다.',
        '더 많은 시간을 중요한 일에 쓰시도록 돕고 싶습니다.',
      ]),
      branch('result_proof', '결과 중심', '고객이 얻는 결과를 앞세운 소개', ['고객이 얻는 결과 한 줄', '일하는 방식 한 줄', '함께하자는 한 줄'], [
        `${ph.target}이 원하는 결과를 함께 만듭니다.`,
        '처음부터 끝까지 같은 사람이 책임지고 챙깁니다.',
        '편하게 먼저 이야기 걸어 주세요.',
      ]),
      branch('story_line', '이야기형', '이 일을 시작한 계기로 여는 소개', ['시작한 계기 한 줄', '지금 하는 일 한 줄', '앞으로의 약속 한 줄'], [
        '제가 겪었던 불편함에서 이 일을 시작했습니다.',
        `지금은 ${ph.target}의 같은 고민을 함께 풀고 있습니다.`,
        '한 분 한 분에게 맞춘 방법을 계속 찾아가겠습니다.',
      ]),
    ],
  }),
  template({
    template_id: 'topik_weak_review',
    intent_enum: 'study',
    title: '취약 문법과 표현 10분 복습표',
    reason_line: '학습 목표와 자주 헷갈리는 영역을 바탕으로 짧은 복습표를 준비했습니다.',
    done_criteria: '핵심 표현 3개와 짧은 예문 복습을 10분 안에 마칩니다.',
    estimated_time_min: 10,
    slot_keys: ['target_exam', 'weak_area', 'current_level', 'review_rhythm'],
    keywords: /토픽|topik|문법|표현|한국어|복습|시험/iu,
    branches: [
      branch('grammar_focus', '문법 집중', '헷갈리는 문법 세 가지를 예문으로 다시 익히는 복습', ['헷갈리는 문법 세 가지 고르기', '문법마다 예문 한 줄 쓰기', '소리 내어 읽기'], [
        '표현 1: 헷갈리는 문법 하나와 예문 한 줄',
        '표현 2: 헷갈리는 문법 하나와 예문 한 줄',
        '표현 3: 헷갈리는 문법 하나와 예문 한 줄',
        `다음 복습: ${ph.date}`,
      ]),
      branch('expression_focus', '표현 집중', '자주 쓰는 표현 세 가지를 상황 속에서 익히는 복습', ['자주 쓰는 표현 세 가지 고르기', '쓰이는 상황 떠올리기', '짧은 대화문 만들기'], [
        '표현 1: 자주 쓰는 표현과 쓰이는 상황',
        '표현 2: 자주 쓰는 표현과 쓰이는 상황',
        '표현 3: 자주 쓰는 표현과 쓰이는 상황',
        `대화 상대 가정: ${ph.target}`,
      ]),
      branch('mistake_note', '틀린 문제 되짚기', '최근 틀린 문제에서 표현 세 가지를 뽑아 되짚는 복습', ['최근 틀린 문제 다시 보기', '헷갈린 표현 세 가지 뽑기', '바른 예문으로 고쳐 쓰기'], [
        '틀린 표현 1: 바른 예문으로 고쳐 쓰기',
        '틀린 표현 2: 바른 예문으로 고쳐 쓰기',
        '틀린 표현 3: 바른 예문으로 고쳐 쓰기',
        `다시 풀어 볼 날짜: ${ph.date}`,
      ]),
    ],
  }),
  template({
    template_id: 'study_session_plan',
    intent_enum: 'study',
    title: '오늘 20분 학습 순서표',
    reason_line: '선호하는 학습 시간대와 복습 리듬에 맞춰 오늘 순서를 잡았습니다.',
    done_criteria: '복습, 핵심 연습, 마무리 점검까지 20분 분량 계획을 확정합니다.',
    estimated_time_min: 20,
    slot_keys: ['study_window', 'review_rhythm', 'target_exam', 'time_budget', 'explanation_style'],
    keywords: /공부|학습|복습|시간표|계획|진도/iu,
    branches: [
      branch('review_heavy', '복습 위주', '지난 내용을 탄탄히 다지는 순서', ['지난 내용 복습', '핵심 연습 한 가지', '마무리 점검'], [
        '처음: 지난번 배운 내용 다시 보기',
        '가운데: 가장 헷갈린 부분 연습',
        '마지막: 오늘 익힌 것 한 줄로 정리',
      ]),
      branch('new_topic', '새 진도 위주', '새 내용을 익히고 짧게 확인하는 순서', ['짧은 복습', '새 내용 익히기', '확인 문제 풀기'], [
        '처음: 짧은 복습으로 몸풀기',
        '가운데: 새 내용 하나 익히기',
        '마지막: 확인 문제로 점검',
      ]),
      branch('exam_drill', '시험 대비', '시험 형식에 맞춰 문제를 풀어 보는 순서', ['시험 유형 하나 고르기', '시간 재고 문제 풀기', '틀린 문제 되짚기'], [
        '처음: 오늘 연습할 시험 유형 고르기',
        '가운데: 시간 재고 문제 풀기',
        `마지막: 틀린 문제 정리, 시험일 ${ph.date}`,
      ]),
    ],
  }),
  template({
    template_id: 'daily_routine_reset',
    intent_enum: 'routine_life',
    title: '오늘 10분 가벼운 생활 루틴 재시작',
    reason_line: '저장하신 생활 리듬과 안전 제외 범위를 지켜 부담 없는 시작안을 준비했습니다.',
    done_criteria: '무리 없는 10분 실행 항목 1가지를 골라 오늘 바로 시작합니다.',
    estimated_time_min: 10,
    slot_keys: ['routine_time_window', 'weekly_target', 'drop_trigger', 'motivation_cue', 'daily_interest', 'recurring_tasks'],
    keywords: /루틴|생활|아침|저녁|기상|습관|정리/iu,
    branches: [
      branch('tidy_space', '주변 정리', '눈에 보이는 공간 한 곳을 정리하며 시작하기', ['정리할 곳 한 곳 고르기', '필요 없는 것 치우기', '정리 끝난 모습 확인'], [
        '오늘 할 일: 책상이나 가방 한 곳 정리',
        '시작 시각: 하루 중 편한 때',
        '끝나면: 정리된 모습을 한 번 바라보기',
      ]),
      branch('plan_tomorrow', '내일 준비', '내일 할 일을 미리 적어 두며 리듬을 되찾기', ['내일 할 일 세 가지 적기', '가장 먼저 할 일 표시', '준비물 챙기기'], [
        '오늘 할 일: 내일 할 일 세 가지 적기',
        '가장 먼저 할 일에 표시하기',
        `내일 꼭 챙길 것: ${ph.target} 관련 준비물`,
      ]),
      branch('quiet_break', '잠깐 쉬어 가기', '좋아하는 일로 짧게 기분을 바꾸며 시작하기', ['좋아하는 노래나 글 하나 고르기', '조용히 즐기기', '오늘 기분 한 줄 적기'], [
        '오늘 할 일: 좋아하는 노래나 글 하나 즐기기',
        '즐긴 뒤: 오늘 기분을 한 줄로 적기',
        `다음에 이어 갈 날: ${ph.date}`,
      ]),
    ],
  }),
]);

const CATALOG_BY_ID = new Map(PUBLIC_DEMAND_CATALOG.map(t => [t.template_id, t]));

function getCatalystTemplate(templateId) {
  return CATALOG_BY_ID.get(templateId) || null;
}

const toMs = value => {
  const n = Date.parse(value);
  return Number.isFinite(n) ? n : null;
};

function isCatalystGuarded(state) {
  // CB4: state가 비어 있으면 fail-closed로 보호 잠금 판정한다
  if (!state || typeof state !== 'object') return true;
  return !!(state.pending_wipe || state.access_quarantined || state.storage_frozen_under_14 || state.pending_under_14_confirm);
}

// ── 금지선 핵심어 추출(원문은 비교에만 쓰고 어떤 출력에도 싣지 않는다) ──
const FORBID_STOPWORDS = new Set([
  '먼저', '꺼내지', '꺼내', '말아', '말아줘', '말고', '마세요', '마', '하지', '하지마', '제안', '제안하지', '금지', '절대', '절대로', '이야기', '얘기',
  '주제', '대화', '관련', '싫어', '싫어요', '않기', '하기', '하는', '마라', '줘', '주세요', '앞으로', '다시', '다시는', '묻지', '물어보지', '언급',
  '언급하지', '내용', '것', '거', '추천', '추천하지', '하지말', '않게', '않도록', '해줘', '해주세요', '나에게', '저에게', '제게', '나한테',
  '나', '내', '저', '제', '우리', '나는', '내가', '저는', '제가', '우리는', '우리가', '요즘', '최근', '대한', '대해', '대해서', '관한', '관해', '관해서',
  '그냥', '정말', '진짜', '너무', '계속', '자꾸', '전혀', '아예', '전엔', '전에', '말하기', '이', '그', '저',
  '너', '이것', '그것', '저것', '이거', '그거', '저거',
  // srv5 CB4 · srv6 B2/CB1/GB3: 영문 기본 불용어와 축약 잔여 1글자 조각은 금지 핵심어에서 제외해 일반 문장 오차단을 막는다
  'a', 'i', 's', 't', 'm', 'd', 'r', 'l', 'v', 'e', 'o', 'u', 'n',
  'to', 'me', 'my', 'of', 'in', 'on', 'at', 'is', 'be', 'do', 'it', 'or', 'an', 'as', 'by', 'no', 'so', 'up', 'we', 'he', 'us', 'am',
  'don', 'dont', 'can', 'cant', 'won', 'wont', 'doesn', 'doesnt', 'didn', 'didnt', 'isn', 'isnt', 'aren', 'arent',
  'wasn', 'wasnt', 'weren', 'werent', 'haven', 'havent', 'hasn', 'hasnt', 'hadn', 'hadnt', 'wouldn', 'wouldnt', 'shouldn', 'shouldnt', 'couldn', 'couldnt',
  'about', 'talk', 'the', 'and', 'for', 'are', 'not', 'you', 'with', 'this', 'that', 'from', 'never', 'mention', 'ask', 'topic', 'please', 'want',
]);
// B4: 한국어 접속·복합 보조사(이나/나/에는/에도/와는/과는)까지 벗겨 금지선 핵심어 누락을 막는다
const PARTICLE_TAIL_RE = /(?:으로는|에서는|에게는|이라도|까지는|에는|에도|와는|과는|으로|에서|에게|한테|까지|부터|처럼|보다|이랑|이나|은|는|이|가|을|를|에|도|만|의|로|와|과|랑|나)$/u;
// srv5 GB4 · B1 · srv6-r2 CA3/GA10: 3글자 이상 차단 주제 잎('고양이', '이야기')의 끝 '이/가'를 보존하면서 복합 보조사('이나' 포함)를 정확히 벗긴다
// srv9 B-1: 복합 보조사('로는' · '만은' · '에서도' · '과도')는 끝 조사부터 한 겹씩 벗겨 '결과는' · '불만은'의 명사 끝 글자를 지킨다
const TOPIC_LEAF_LONG_PARTICLE_RE = /(?:이라도|으로|에서|에게|한테|까지|부터|처럼|보다|이랑|이나|조차|마저|밖에|(?<!^(?:[안못잘말일더덜]|좋아))하고)$/u;
// srv9 B-1: '선호도' · '고객만족도' · '산책로'처럼 끝 글자까지가 명사인 낱말은 자르지 않는다('선호'로 잘리면 추천 이유 문구를 오차단한다)
const SUFFIX_NOUN_RE = /(?:(?:선호|만족|완성|난이|인지|신뢰|중요|참여|충성|집중|숙련|지지|친밀|이해|기여|정확|호감|우선순위|가계|설계|조감|구성|관계|제주|울릉)도|(?:산책|진입|등산|탈출|교차)로)$/u;
// srv6-r2 CA8/GA11: 대문자 약어 예외는 일반 영문 불용어/축약어(DON, TALK, TO, ME, ABOUT)를 배제하고 명시적 2글자 기술·업무 약어만 대소문자 구분 보존한다
const EXPLICIT_UPPER_ACRONYMS = new Set(['IT', 'AI', 'HR', 'PR', 'QA', 'UI', 'UX', 'VR', 'AR', 'DB', 'OS', 'IP', 'ML', 'DL', 'BI', 'PM', 'CS', 'IR']);
const SINGLE_CHAR_PARTICLE_TAIL = '(?:으로는|에서는|에게는|이라도|까지는|에는|에도|와는|과는|으로|에서|에게|한테|까지|부터|처럼|보다|이랑|이나|은|는|이|가|을|를|에|도|만|의|로|와|과|랑|나)?';
// srv6 GB2: 끝 글자가 '이/가/리/기' 등인 3글자 이상 보통명사는 조사 탈락 대상에서 보호한다('고양이' -> '고양' 오훼손 차단)
const LONG_PRESERVE_NOUNS = new Set([
  '고양이', '거북이', '떡볶이', '부엉이', '어린이', '올챙이', '지렁이', '달팽이', '풍뎅이', '반딧불이',
  '호랑이', '코끼리', '원숭이', '강아지', '송아지', '망아지', '개구리', '메뚜기', '비둘기', '까마귀',
  '동아리', '이야기', '목걸이', '귀걸이', '손잡이', '길잡이', '앞잡이', '일자리', '잠자리', '먹거리', '볼거리', '놀거리',
]);
// srv3 GB4 · srv5 CB3 · B1 · srv6 CB2: 끝 글자가 '도/만/이/가'인 2글자 보통명사는 1글자로 자르지 않는다('저도'는 대명사+보조사로 쓰여 제외)
const TWO_CHAR_PRESERVE_NOUNS = new Set([
  '포도', '지도', '온도', '속도', '강도', '정도', '각도', '제도', '태도', '의도', '용도', '기도', '파도', '보도', '인도',
  '검도', '유도', '당도', '염도', '농도', '순도', '탁도', '점도', '조도', '휘도', '경도', '위도', '고도', '중도',
  '한도', '연도', '년도', '별도', '편도', '수도', '철도', '심도', '진도', '빈도', '척도', '측도', '구도', '추도', '애도',
  '선도', '주도', '과도', '도도', '매도', '습도', '밀도', '명도', '채도', '효도', '외도', '여가', '휴가', '국가', '평가', '물가', '주가', '유가',
  '단가', '원가', '정가', '특가', '시가', '대가', '작가', '화가', '추가', '참가', '허가', '불가', '전가', '생가', '처가',
  '고가', '저가', '반가', '호가', '인가', '민가', '농가', '상가', '종가', '본가', '분가', '외가', '친가', '요가', '나이',
  '아이', '차이', '사이', '종이', '놀이', '높이', '깊이', '넓이', '길이', '풀이', '구이', '오이', '불만', '비만', '자만',
  '교만', '거만', '고만', '오만', '원만', '미만', '대만', '낭만', '기만', '충만', '야만', '천만', '백만', '일만', '수만',
  // srv8 GB4: 끝 글자가 '의/로/와/과/랑'으로 끝나 조사로 오인되기 쉬운 2글자 보통명사('회의' · '도로' · '결과' · '사랑')도 보존한다
  '회의', '논의', '주의', '의의', '정의', '동의', '합의', '편의', '예의', '강의', '건의', '결의', '민의', '협의', '문의',
  '질의', '모의', '신의', '호의', '적의', '선의', '악의', '성의', '경의', '사의', '축의', '부의', '내의', '하의', '상의',
  '탈의', '수의', '한의', '창의', '대의', '본의', '고의', '임의', '유의', '열의', '발의', '용의', '불의', '단의', '반의',
  '도로', '미로', '기로', '가로', '세로', '수로', '회로', '활로', '철로', '과로', '피로', '대로', '노로', '어로', '해로',
  '결과', '학과', '성과', '일과', '통과', '문과', '공과', '전과', '견과', '한과', '약과', '낙과', '청과', '본과', '정과',
  '기와', '사랑', '파랑', '노랑', '자랑', '가랑',
  '제로', '유로', '제의', '이의', '안과', '안도', '분과', '산과', '실과', '백과', '경과', '분만',
]);

function extractForbiddenKeywords(state) {
  const raws = [];
  for (const line of Array.isArray(state?.forbidden_lines) ? state.forbidden_lines : []) {
    if (line && typeof line.text === 'string') raws.push(line.text);
    else if (typeof line === 'string') raws.push(line);
  }
  const coreForbid = state?.universal_core?.forbid_list;
  if (coreForbid && typeof coreForbid.value === 'string') raws.push(coreForbid.value);
  else if (Array.isArray(coreForbid)) for (const v of coreForbid) if (typeof v === 'string') raws.push(v);
  const blocked = state?.blocked_topics;
  const topicPaths = Array.isArray(blocked) ? blocked : Object.keys(blocked && typeof blocked === 'object' ? blocked : {});
  const topicLeaves = [];
  for (const tp of topicPaths) {
    const pathText = typeof tp === 'string' ? tp : tp?.topic_path;
    // B1 · CB1 · srv4 GB5: 3단 주제 경로는 마지막 잎(소분류)만 쓰되, 다단어 잎('출근 시간')은 모든 핵심어가 함께 나올 때만 차단하는 AND 구절 그룹으로 보존한다
    if (typeof pathText === 'string') {
      const leaf = pathText.split('>').pop()?.trim();
      if (leaf) topicLeaves.push(leaf);
    }
  }
  const isHangul = ch => { const cp = ch ? ch.codePointAt(0) : 0; return cp >= 0xAC00 && cp <= 0xD7A3; };
  const hasBatchim = ch => { const cp = ch ? ch.codePointAt(0) : 0; return cp >= 0xAC00 && cp <= 0xD7A3 && ((cp - 0xAC00) % 28) !== 0; };
  const isWholeNoun = w => LONG_PRESERVE_NOUNS.has(w) || TWO_CHAR_PRESERVE_NOUNS.has(w) || SUFFIX_NOUN_RE.test(w);
  const analyzeToken = (rawTok, { preserveTopicLeaf = false, isUpperAcronym = false } = {}) => {
    const kw = [];
    const sk = [];
    const rawStr = String(rawTok || '');
    const explicitAcronym = isUpperAcronym && EXPLICIT_UPPER_ACRONYMS.has(rawStr);
    const tok = rawStr.toLowerCase();
    if (!tok) return { kw, sk };
    if (explicitAcronym) {
      kw.push(rawStr);
      return { kw, sk };
    }
    if (FORBID_STOPWORDS.has(tok)) return { kw, sk };
    const chars = [...tok];
    let word = tok;
    if (chars.length === 2) {
      // CB1 · srv3 GB4 · srv5 CB3 · srv6 CB2/GB4: TWO_CHAR_PRESERVE_NOUNS는 불용어+조사 판정보다 먼저 보존한다
      if (!TWO_CHAR_PRESERVE_NOUNS.has(tok)) {
        const prev = chars[0];
        const last = chars[1];
        if (isHangul(prev)) {
          const b = hasBatchim(prev);
          // srv8 GB4: '돈에' · '돈의' · '돈과' · '차로' · '차와' · '차랑'처럼 받침 호응이 맞는 끝 조사(에/의/로/와/과/랑)도 떼어 1글자 핵심어로 만든다
          const rieulBatchim = b && ((prev.codePointAt(0) - 0xAC00) % 28) === 8;
          const isCoreParticle = (b && (last === '은' || last === '을')) || (!b && (last === '는' || last === '를'));
          const isExtraParticle = last === '도' || last === '만' || (b && last === '이') || (!b && last === '가')
            || last === '에' || last === '의'
            || (!b && (last === '와' || last === '랑')) || (b && last === '과')
            || ((!b || rieulBatchim) && last === '로');
          const isStopParticle = FORBID_STOPWORDS.has(prev) && (isCoreParticle || isExtraParticle);
          if (isStopParticle) return { kw, sk };
          if ((isCoreParticle || isExtraParticle) && !FORBID_STOPWORDS.has(prev)) {
            if (isExtraParticle && !FORBID_STOPWORDS.has(tok)) sk.push(tok);
            word = prev;
          }
        }
      }
    } else if (chars.length >= 3) {
      let stem = tok;
      if (isWholeNoun(tok)) {
        stem = tok;
      } else if (preserveTopicLeaf) {
        // srv5 GB4 · B1: 차단 주제 잎('고양이' 등)은 2음절 이상 명확한 조사나 받침 호응이 맞는 은/는/을/를/에/도/만만 떼어 명사 끝 '이/가'를 보존한다
        if (TOPIC_LEAF_LONG_PARTICLE_RE.test(tok)) {
          stem = tok.replace(TOPIC_LEAF_LONG_PARTICLE_RE, '');
        } else {
          const prev = chars[chars.length - 2];
          const last = chars[chars.length - 1];
          if (isHangul(prev)) {
            const b = hasBatchim(prev);
            if ((b && (last === '은' || last === '을' || last === '과'))
              || (!b && (last === '는' || last === '를' || last === '와'))
              || last === '에' || last === '도' || last === '만') {
              stem = chars.slice(0, -1).join('');
            }
          }
        }
      } else {
        if (TOPIC_LEAF_LONG_PARTICLE_RE.test(tok)) {
          stem = tok.replace(TOPIC_LEAF_LONG_PARTICLE_RE, '');
        } else {
          const prev = chars[chars.length - 2];
          const last = chars[chars.length - 1];
          if (isHangul(prev)) {
            const b = hasBatchim(prev);
            if ((b && (last === '은' || last === '을' || last === '이' || last === '과'))
              || (!b && (last === '는' || last === '를' || last === '가' || last === '와'))
              || last === '에' || last === '도' || last === '만' || last === '의' || last === '로' || last === '랑' || last === '나') {
              stem = chars.slice(0, -1).join('');
            }
          } else {
            stem = tok.replace(PARTICLE_TAIL_RE, '');
          }
        }
      }
      // srv9 B-1: 남은 어간 끝에 겹친 조사('회의만' · '고객과' · '회의에서')를 더 벗긴다
      for (let outer = tok.slice(stem.length); /^(?:은|는|도|만|을|이|의|으로|까지|부터|조차|마저|밖에|하고)$/u.test(outer) && !FORBID_STOPWORDS.has(stem) && !isWholeNoun(stem);) {
        const m = TOPIC_LEAF_LONG_PARTICLE_RE.exec(stem) || (/^(?:은|는|도|만|을|이|의)$/u.test(outer) ? /[만에로와과랑]$/u : /만$/u).exec(stem);
        if (!m || m.index === 0) break;
        const prev = stem[m.index - 1];
        const b = hasBatchim(prev);
        if (isHangul(prev) && (m[0] === '과' ? !b : (/^[와랑]$/u.test(m[0]) ? b : m[0] === '로' && b && (prev.codePointAt(0) - 0xAC00) % 28 !== 8))) break;
        outer = m[0];
        stem = stem.slice(0, m.index);
      }
      if ([...stem].length >= 1) {
        if (FORBID_STOPWORDS.has(stem)) return { kw, sk };
        word = stem;
      }
    }
    if (FORBID_STOPWORDS.has(word)) return { kw, sk };
    if ([...word].length >= 2) kw.push(word);
    else if ([...word].length === 1 && /\p{L}/u.test(word)) sk.push(word);
    return { kw, sk };
  };
  // srv6 B2 · GB3 · GB4 · CB1 · srv6-r2 GA11: 영문 부정 축약형('DON\'T', 'can\'t')은 아예 소문자 합체('dont')로 정규화해 불용어 처리하고, 소유격 잔여 조각을 제거한다
  const splitRawTokens = line => String(line)
    .normalize('NFKC')
    .replace(/\b([A-Za-z]+)n['’]t\b/giu, (_, base) => `${base.toLowerCase()}nt`)
    .replace(/(?<=[A-Za-z])['’](?:s|t|m|d|ll|re|ve)(?![A-Za-z])/giu, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  // srv9 GB9: 'IT는'처럼 대문자 약어에 한글 조사가 붙으면 조사를 떼고 약어로 본다
  const splitAcronym = rawTok => /^([A-Z]{2,6})(?:에서|으로|은|는|이|가|을|를|도|만|에|로|와|과|랑)$/u.exec(rawTok)?.[1] || rawTok;
  const tokenizeLine = line => {
    const kw = [];
    const sk = [];
    const rawToks = splitRawTokens(line).map(splitAcronym);
    for (const rawTok of rawToks) {
      const isUpperAcronym = /^[A-Z]{2,6}$/.test(rawTok);
      const r = analyzeToken(rawTok, { isUpperAcronym });
      kw.push(...r.kw);
      sk.push(...r.sk);
    }
    return { kw, sk, rawTokCount: rawToks.length };
  };
  const keywords = new Set();
  const singleKeywords = new Set();
  const phraseGroups = [];
  const keptRaws = [];
  for (const raw of raws) {
    const { kw, sk, rawTokCount } = tokenizeLine(raw);
    for (const k of kw) keywords.add(k);
    for (const s of sk) singleKeywords.add(s);
    // srv6 B3: 1글자+조사(sk 전용)나 불용어 전용('나는'·'제가') 원문은 경계 없는 raw_lines 부분 문자열 폴백에 넣지 않는다
    if (kw.length > 0 || rawTokCount === 0) keptRaws.push(raw);
  }
  const singleLeafRaws = [];
  for (const leaf of topicLeaves) {
    // srv5 B1 · GB4 · CB2 · srv6 B3 · GB4: 차단 주제 잎을 어절 단위로 분석하고, 이미 keywords/single_keywords로 분류되거나 불용어만 남은 잎은 raw_lines 부분 문자열 폴백에 넣지 않는다
    const rawToks = splitRawTokens(leaf).map(splitAcronym);
    const wordAlts = [];
    for (const rawTok of rawToks) {
      const isUpperAcronym = /^[A-Z]{2,6}$/.test(rawTok);
      const r = analyzeToken(rawTok, { preserveTopicLeaf: true, isUpperAcronym });
      const alts = [...new Set([...r.kw, ...r.sk])];
      if (alts.length) wordAlts.push({ kw: r.kw, sk: r.sk, alts });
    }
    if (wordAlts.length >= 2) {
      phraseGroups.push(wordAlts.map(w => (w.alts.length === 1 ? w.alts[0] : w.alts)));
    } else if (wordAlts.length === 1) {
      for (const k of wordAlts[0].kw) keywords.add(k);
      for (const s of wordAlts[0].sk) singleKeywords.add(s);
    } else if (rawToks.length === 0) {
      singleLeafRaws.push(leaf);
    }
  }
  return {
    keywords: [...keywords],
    single_keywords: [...singleKeywords],
    phrase_groups: phraseGroups,
    raw_lines: [...keptRaws, ...singleLeafRaws].map(r => String(r).normalize('NFKC').trim()).filter(Boolean),
  };
}

function templateCorpus(t) {
  return [
    t.title,
    t.reason_line,
    t.done_criteria,
    ...t.branches.flatMap(b => [b.label, b.summary, ...b.steps, ...b.draft]),
    t.keywords.source,
  ].join(' ').normalize('NFKC').toLowerCase();
}

const ASCII_WORD_RE = /^[a-z0-9]+$/i;
const hitsForbidden = (text, forbid) => {
  const rawNorm = String(text ?? '').normalize('NFKC');
  const norm = rawNorm.toLowerCase();
  if (!norm) return false;
  // GB3 · CB2 · GD10 · GE7 · GB8 · srv3 GB5 · srv5 CB4 · srv6-r2 CA8: 한 글자 금지 주제는 경계+조사, 대문자 전용 약어('IT')는 대문자 단어 경계, 일반 영문 키워드는 영숫자 단어 경계로 매칭한다
  const hitSingle = ch => {
    const escaped = String(ch).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[\\s,.!?("'\\u201C\\u201D\\u2018\\u2019·•\\[<「『/:-])${escaped}${SINGLE_CHAR_PARTICLE_TAIL}(?=$|[\\s,.!?)"'\\u201C\\u201D\\u2018\\u2019·•\\]>」』/:-])`, 'iu').test(norm);
  };
  const hitWord = tok => {
    const rawTok = String(tok ?? '').normalize('NFKC');
    if (!rawTok) return false;
    if (EXPLICIT_UPPER_ACRONYMS.has(rawTok)) {
      const esc = rawTok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![A-Za-z0-9])${esc}(?![A-Za-z0-9])`).test(rawNorm);
    }
    const t = rawTok.toLowerCase();
    if ([...t].length === 1) return hitSingle(t);
    if (ASCII_WORD_RE.test(t)) {
      const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![a-z0-9])${esc}(?![a-z0-9])`, 'i').test(norm);
    }
    if (/^[가-힣]+$/u.test(t)) {
      const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![가-힣])${esc}`, 'u').test(norm);
    }
    return norm.includes(t);
  };
  const hitPhraseItem = item => (Array.isArray(item) ? item.some(hitWord) : hitWord(item));
  if (forbid.keywords.some(hitWord)) return true;
  if (Array.isArray(forbid.single_keywords) && forbid.single_keywords.some(hitSingle)) return true;
  // srv4 GB5 · srv5 B1: 다단어 차단 주제('출근 시간' · '주말 여가')는 각 어절(어절 내 대안은 OR)이 모두 동시에 나타날 때만 차단한다
  if (Array.isArray(forbid.phrase_groups) && forbid.phrase_groups.some(group =>
    Array.isArray(group) && group.length > 0 && group.every(hitPhraseItem))) {
    return true;
  }
  return forbid.raw_lines.some(r => r.length >= 2 && (ASCII_WORD_RE.test(r) || /^[가-힣]+$/u.test(r) ? hitWord(r) : norm.includes(r.toLowerCase())));
};

function collectEvidence(state) {
  const out = [];
  const core = state?.universal_core && typeof state.universal_core === 'object' ? state.universal_core : {};
  for (const [slotKey, entry] of Object.entries(core)) {
    if (!entry || typeof entry !== 'object' || slotKey === 'forbid_list') continue;
    if (typeof entry.value !== 'string' || !entry.value.trim()) continue;
    if (entry.status && entry.status !== 'confirmed') continue;
    out.push({ slot_key: slotKey, value: entry.value, event_id: entry.event_id || null, sensitivity_tag: entry.sensitivity_tag || null, guide_domain: null });
  }
  const overlays = state?.domain_overlays && typeof state.domain_overlays === 'object' ? state.domain_overlays : {};
  for (const [gd, bucket] of Object.entries(overlays)) {
    if (!bucket || typeof bucket !== 'object' || gd === 'relation_values') continue;
    for (const [slotKey, entry] of Object.entries(bucket)) {
      if (!entry || typeof entry.value !== 'string' || !entry.value.trim()) continue;
      if (entry.status && entry.status !== 'confirmed') continue;
      out.push({ slot_key: slotKey, value: entry.value, event_id: entry.event_id || null, sensitivity_tag: entry.sensitivity_tag || null, guide_domain: gd });
    }
  }
  return out;
}

function isProposalBlockedByForbid(proposal, state) {
  if (!proposal || !state || typeof state !== 'object') return false;
  const forbid = extractForbiddenKeywords(state);
  if (!forbid.keywords.length && !forbid.single_keywords?.length && !forbid.phrase_groups?.length && !forbid.raw_lines.length) return false;
  const t = getCatalystTemplate(proposal.template_id);
  if (hitsForbidden(proposal.title || '', forbid)) return true;
  if (t && hitsForbidden(templateCorpus(t), forbid)) return true;
  // srv8 GB5: 생성 때 동적으로 붙인 근거 표시('실제 사용 기록' · 선언 칸 이름)와 저장된 이유 문장도 기존 제안 재검사에 넣는다
  if (typeof proposal.reason_line === 'string' && hitsForbidden(proposal.reason_line, forbid)) return true;
  if (proposalBasisHitsForbid(proposal.reason_basis, forbid)) return true;
  // srv9 GC10: 저장된 갈래 문구도 다시 검사한다
  if (Array.isArray(proposal.branches) && proposal.branches.some(b => b && typeof b === 'object'
    && [b.label, b.summary, ...(Array.isArray(b.steps) ? b.steps : []), ...(Array.isArray(b.draft) ? b.draft : [])]
      .some(x => typeof x === 'string' && x.trim() && hitsForbidden(x, forbid)))) return true;
  return false;
}

const proposalBasisHitsForbid = (basis, forbid) => (Array.isArray(basis) ? basis : (typeof basis === 'string' ? [basis] : []))
  .some(label => typeof label === 'string' && label.trim() && hitsForbidden(label, forbid));

/**
 * GC19 · GB1 · GE5: 수정된 초안 본문 · 제목 등 임의 문장이 현재 금지선 · 차단 주제에 걸리는지 검사한다.
 * 시스템 고정 안전 고지(CATALYST_TEXT.catalystHumanNotice)의 '새 결제' 문구는 사용자 초안 본문 판정에서 제외한다.
 */
function isTextBlockedByForbid(text, state) {
  if (!text || !state || typeof state !== 'object') return false;
  const forbid = extractForbiddenKeywords(state);
  if (!forbid.keywords.length && !forbid.single_keywords?.length && !forbid.phrase_groups?.length && !forbid.raw_lines.length) return false;
  const userPortion = String(text).replaceAll(CATALYST_TEXT.catalystHumanNotice, ' ').trim();
  if (!userPortion) return false;
  return hitsForbidden(userPortion, forbid);
}

/**
 * 최근 7일(rolling) 제안 수. 기각 · 사용 완료 · 삭제된 제안 시각까지 모두 호출 시점 now 기준으로 센다(A2 · GA7).
 */
function countRecentCatalystProposals(state, now = new Date().toISOString()) {
  if (state && typeof state === 'object' && 'state' in state && !('catalyst' in state)) {
    now = state.now ?? now;
    state = state.state;
  }
  const nowMs = toMs(now) ?? Date.now();
  const inWindow = ts => ts !== null && ts > nowMs - CATALYST_WINDOW_MS && ts <= nowMs + 60_000;
  const proposals = Array.isArray(state?.catalyst?.proposals) ? state.catalyst.proposals : null;
  const recent = proposals ? proposals.filter(p => inWindow(toMs(p?.proposed_at))) : [];
  const template_ids = [...new Set(recent.map(p => p.template_id).filter(Boolean))];
  // A2 · GA7: 원장 접기가 보관한 현재 에포크 전체 제안 시각을 호출 시점 now 기준 7일로 실시간 필터링한다
  const timestamps = Array.isArray(state?.catalyst?.weekly_proposed_timestamps) ? state.catalyst.weekly_proposed_timestamps : null;
  if (timestamps) {
    const recentTs = timestamps.filter(t => inWindow(toMs(t))).length;
    return { count: Math.max(recent.length, recentTs), template_ids };
  }
  if (!proposals) {
    const storedRaw = Number(state?.catalyst?.weekly_proposed_count);
    const stored = Number.isFinite(storedRaw) && storedRaw > 0 ? Math.floor(storedRaw) : 0;
    return { count: stored, template_ids: [] };
  }
  return { count: recent.length, template_ids };
}

/**
 * 제안 생성. 반환 제안은 catalyst_proposed 사건 payload로 그대로 쓸 수 있다.
 */
function generateCatalystProposals({ state, now = new Date().toISOString(), maxCount = 2, idGen = null } = {}) {
  const recent = countRecentCatalystProposals(state, now);
  const weekly_proposed_count = recent.count;
  const remaining_slots = Math.max(0, CATALYST_WEEKLY_CAP - weekly_proposed_count);
  if (!state || typeof state !== 'object' || isCatalystGuarded(state)) {
    return { proposals: [], blocked_reason: 'guarded', weekly_cap_reached: false, weekly_proposed_count, remaining_slots };
  }
  if (remaining_slots === 0) {
    return { proposals: [], blocked_reason: 'weekly_cap', weekly_cap_reached: true, weekly_proposed_count, remaining_slots };
  }
  const limit = Math.min(Math.max(0, Math.floor(Number(maxCount) || 0)), remaining_slots);
  if (limit === 0) {
    return { proposals: [], blocked_reason: null, weekly_cap_reached: false, weekly_proposed_count, remaining_slots };
  }

  const allowedIntents = state.compartment_id === 'company' ? COMPANY_ALLOWED_INTENTS : PACKET_INTENTS;
  const forbid = extractForbiddenKeywords(state);
  const ageStatus = state.age_status || 'unknown';
  const recentTemplates = new Set(recent.template_ids);

  // 근거: 고위험 · 민감 원사실 · 금지선과 겹치는 선언은 매칭에서 뺀다
  const evidence = collectEvidence(state).filter(ev => {
    if (ev.sensitivity_tag === 'sensitive_raw' || ev.sensitivity_tag === 'sensitive_derived' || ev.sensitivity_tag === 'third_party') return false;
    // GA3: NFD 자모 분해 우회를 막도록 NFKC로 정규화한 뒤 검사한다
    const value = String(ev.value).normalize('NFKC');
    if (HEALTH_SENSITIVE_RAW_RE.test(value)) return false;
    if (runDeterministicGate({ text: value, channel: 'in_app', ageStatus }).blocked_high_risk === true) return false;
    if (hitsForbidden(ev.value, forbid)) return false;
    return true;
  });
  const strengths = Array.isArray(state.catalyst?.l4_strengths) ? state.catalyst.l4_strengths : [];

  const scored = [];
  PUBLIC_DEMAND_CATALOG.forEach((t, order) => {
    if (!allowedIntents.includes(t.intent_enum)) return;
    if (recentTemplates.has(t.template_id)) return;
    if (hitsForbidden(templateCorpus(t), forbid)) return;
    let score = 0;
    const sourceIds = [];
    const basis = [];
    for (const ev of evidence) {
      let s = 0;
      if (t.slot_keys.includes(ev.slot_key)) s += 1;
      // srv4 GB6: NFD 자모 분해 한글 선언도 NFKC 정규화 후 템플릿 핵심어에 매칭한다
      if (t.keywords.test(String(ev.value).normalize('NFKC'))) s += 2;
      if (s > 0) {
        score += s;
        if (ev.event_id) sourceIds.push(ev.event_id);
        const label = humanSlotLabel(ev.slot_key);
        if (!basis.includes(label)) basis.push(label);
      }
    }
    for (const st of strengths) {
      if (!st || typeof st !== 'object') continue;
      const ids = Array.isArray(st.evidence_event_ids) ? st.evidence_event_ids.filter(id => typeof id === 'string') : [];
      if (st.template_id === t.template_id) score += 3 + Math.min(3, Number(st.score) || 0);
      else if (st.intent_enum === t.intent_enum) score += 1;
      else continue;
      sourceIds.push(...ids);
      if (!basis.includes('실제 사용 기록')) basis.push('실제 사용 기록');
    }
    const uniqueSources = [...new Set(sourceIds)];
    if (score < 2 || uniqueSources.length === 0) return;
    // srv8 GB5: 동적으로 더한 근거 표시('실제 사용 기록' 등)가 금지선 · 차단 주제에 걸리면 제안하지 않는다
    if (proposalBasisHitsForbid(basis, forbid)) return;
    scored.push({ t, score, order, sourceIds: uniqueSources, basis });
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);

  const nowMs = toMs(now) ?? Date.now();
  const proposals = scored.slice(0, limit).map(({ t, score, sourceIds, basis }, i) => ({
    proposal_id: typeof idGen === 'function' ? idGen('catalyst') : `cat-${t.template_id}-${nowMs}-${i}`,
    template_id: t.template_id,
    intent_enum: t.intent_enum,
    title: t.title,
    reason_line: t.reason_line,
    reason_basis: basis,
    source_event_ids: sourceIds,
    branches: t.branches.map(b => ({ branch_id: b.branch_id, label: b.label, summary: b.summary, steps: [...b.steps] })),
    estimated_time_min: t.estimated_time_min,
    estimated_cost_note: t.estimated_cost_note,
    done_criteria: t.done_criteria,
    score,
    proposed_at: now,
    requires_human_action: true,
    human_action_notice: CATALYST_TEXT.catalystHumanNotice,
  }));

  return {
    proposals,
    blocked_reason: proposals.length ? null : 'no_match',
    weekly_cap_reached: false,
    weekly_proposed_count,
    remaining_slots,
  };
}

// ── 선완성 초안 ──
const RULE_MATCHERS = Object.freeze({
  answer_length: [
    { re: /짧|간결|핵심만|요약|(?<![가-힣])한\s*줄(?!글)|단답/u, mode: 'short' },
    // GB5: 탐색 문항 선택지('배경 이유와 실천 팁을 함께 담은 설명형 답변', '근거와 장단점 비교를 포함한 구조화 답변')까지 상세 모드로 정확히 연결한다
    { re: /자세|길게|풀어|구체|상세|차근차근|설명형|이유와\s*(?:실천\s*)?팁|장단점\s*비교|선택지\s*비교|근거와\s*(?:장단점|선택지)/u, mode: 'detailed' },
  ],
  conclusion_order: [
    { re: /결론\s*(?:을|은)?\s*(?:먼저|부터|우선|앞)|두괄|결론\s*우선/u, mode: 'conclusion_first' },
    { re: /결론\s*(?:을|은)?\s*(?:나중|마지막|끝)|미괄/u, mode: 'conclusion_last' },
  ],
  answer_structure: [
    // srv8 GB7: 번호 · 순번 · 단계는 번호 목록, 글머리표 · 불릿만 '-' 글머리 목록으로 나눈다(그 밖의 '목록' · '항목'은 종전대로 번호 목록)
    { re: /번호|순번|단계/u, mode: 'numbered' },
    { re: /글머리|불릿/u, mode: 'bulleted' },
    { re: /목록|항목|표로/u, mode: 'numbered' },
    { re: /문단|서술|줄글|이어서|자연스럽게/u, mode: 'prose' },
  ],
  assertiveness: [
    { re: /단정|확실|분명|딱\s*잘라|명확/u, mode: 'assertive' },
    { re: /부드럽|조심|여지|완곡|열어\s*두/u, mode: 'soft' },
  ],
  decision_style: [
    { re: /빠르|즉시|바로|신속|빨리|만회/u, mode: 'fast' },
    { re: /신중|비교|검토|따져|여유|가볍게|무리하지/u, mode: 'careful' },
  ],
});

// GB16 · GB4 · B9 · CB2 · srv3~srv7: RULE_MATCHERS 어간 전체('목록 없이'·'빼고'·'제외하고' 포함)의 부정 구절을 걷어내고 긍정 선호는 지킨다
const NEGATED_PREF_CLAUSE_RE = /(?:(?:짧|간결하|길|단정하|빠르|신속하|신중하|부드럽|확실하|분명하|자세하|상세하)지\s*(?:않게|않도록|마세요|말고|마)|안\s*(?:짧게|길게|단정)|(?:짧(?:게|은|아|으)?|간결(?:하게|한|히)?|핵심만|요약|(?<![가-힣])한\s*줄(?!글)|단답|자세(?:히|하게|한)?|상세(?:하게|히|한)?|구체(?:적으로|적)?|차근차근|설명형|이유와\s*(?:실천\s*)?팁|장단점\s*비교|선택지\s*비교|근거와\s*(?:장단점|선택지)|길(?:게|고)?|긴|풀어(?:서)?|결론\s*(?:을|은)?\s*(?:먼저|부터|우선|앞|나중|마지막|끝)|두괄(?:식)?|미괄(?:식)?|목록|번호|순번|단계(?:별)?|글머리|항목|불릿|표로|문단|줄글|단정|확실(?:히|하게|한)?|분명(?:히|하게|한)?|명확|딱\s*잘라|빠르(?:게|고)?|빠른|즉시|바로|빨리|신속(?:하게|히|한)?|신중(?:하게|히|한)?|부드럽(?:게|고)?|부드러운|여지|완곡|열어\s*두)(?:(?!고\s)[^,.!?]){0,16}?(?:(?:하지|쓰지|적지|넣지|말하지|답하지|정리하지|설명하지|표현하지|만들지|나누지|풀지|줄이지|늘리지|압축하지|나열하지|짓지|강요하지)\s*(?:말고|말아|마세요|마라|마요|마|않게|않도록)|원하지\s*않|원치\s*않|싫어|별로|안\s*좋아|없이|빼고|제외하고|(?<!지\s*)(?:말고|말아|아니라)))/gu;

// srv8 GB6 · srv8-r2 Q23: 'A(번호 목록 · 번호로 쓰는 등 다어절 포함) 대신(에)/말고 B'에서 B에 다른 선호 낱말이 이어질 때만 A를 걷어낸다.
// '문단으로 대신 써 주세요'처럼 대체 대안이 없는 부사 '대신'은 앞 선호를 지우지 않는다. 부정 구절 제거 뒤에 적용한다
const SUBSTITUTED_PREF_RE = /(대신(?:에)?|말고)(?![가-힣])/u;
const ADVERBIAL_PREF_TAIL_RE = /(?:로|게|히|서)\s*$/u;

function lastPrefIndex(text, matchers) {
  let last = -1;
  for (const { re } of matchers) {
    for (const m of text.matchAll(new RegExp(re.source, 'gu'))) last = Math.max(last, m.index);
  }
  return last;
}

function stripSubstitutedPref(clause, slot) {
  const m = SUBSTITUTED_PREF_RE.exec(clause);
  if (!m) return clause;
  const before = clause.slice(0, m.index);
  const after = clause.slice(m.index + m[0].length);
  const rest = `${m[0]}${stripSubstitutedPref(after, slot)}`;
  const matchers = RULE_MATCHERS[slot];
  const own = matchers.find(x => x.re.test(before));
  if (!own) return `${before}${rest}`;
  // 같은 항목의 다른 선호가 뒤에 오면 그쪽이 본인이 고른 답이다
  const replacedInSlot = matchers.some(x => x.mode !== own.mode && x.re.test(after));
  // 다른 항목의 선호가 뒤에 오면('번호 목록 대신 짧게') '대신' 바로 앞에 놓인 선호만 대체 대상으로 본다
  const adverbial = m[1].startsWith('대신') && ADVERBIAL_PREF_TAIL_RE.test(before);
  const ownLast = lastPrefIndex(before, matchers);
  const nearest = Object.entries(RULE_MATCHERS).every(([s, ms]) => s === slot || lastPrefIndex(before, ms) <= ownLast);
  const replacedByOther = !adverbial && nearest
    && Object.entries(RULE_MATCHERS).some(([s, ms]) => s !== slot && ms.some(x => x.re.test(after)));
  return replacedInSlot || replacedByOther ? ` ${rest}` : `${before}${rest}`;
}

function resolveRuleModes(state) {
  const core = state?.universal_core || {};
  const modes = {};
  for (const [slot, matchers] of Object.entries(RULE_MATCHERS)) {
    const entry = core[slot];
    // B3: 확정(confirmed)된 선언만 선완성 초안 규칙에 적용한다
    if (entry?.status && entry.status !== 'confirmed') continue;
    const value = entry?.value;
    if (typeof value !== 'string' || !value.trim()) continue;
    // GB10 · srv3 CB5: 절 경계('두고/하고/주고/하되/쓰고/는데/지만/,') 단위로 먼저 나눈 뒤 각 절 안에서만 부정 구절을 제거해 앞 절의 긍정 선호를 지킨다
    const positiveValue = value
      .normalize('NFKC')
      // '번호 목록 대신에, 문단으로'의 쉼표는 절 경계가 아니라 대체 구문 안의 쉼이다
      .replace(/(대신(?:에)?|말고)\s*,\s*/gu, '$1 ')
      .split(/(?:[,.;!?\n]+|(?<=두고|하고|주고|하되|쓰고|는데|지만)\s+)/u)
      .map(clause => stripSubstitutedPref(clause.replace(NEGATED_PREF_CLAUSE_RE, ' '), slot))
      .join(' ');
    const hit = matchers.find(m => m.re.test(positiveValue));
    if (hit) modes[slot] = hit.mode;
  }
  // 반말은 본인 명시 요청으로 persona.honorific이 casual로 바뀐 경우에만 쓴다(foldLedger가 보장)
  modes.honorific = state?.persona?.honorific === 'casual' ? 'casual' : 'polite';
  return modes;
}

// srv8 GB7: 번호 목록 선호면 초안 항목에 '1. ' 순번을, 글머리표 선호면 '- '를 붙인다
const formatDraftItems = (draft, modes) => draft.map((d, i) => {
  if (modes.answer_structure === 'numbered') return `${i + 1}. ${d}`;
  if (modes.answer_structure === 'bulleted') return `- ${d}`;
  return d;
});

const say = (honorific, polite, casual) => (honorific === 'casual' ? casual : polite);
// CB3: 반말 종결 조사('야'/'이야')를 받침 유무에 맞게 붙여 비문을 없앤다
function koreanIaParticle(text) {
  const s = String(text ?? '').trim();
  if (!s) return '야';
  const last = [...s].at(-1);
  const cp = last ? last.codePointAt(0) : 0;
  if (cp >= 0xAC00 && cp <= 0xD7A3) return (cp - 0xAC00) % 28 === 0 ? '야' : '이야';
  return '야';
}

/**
 * 고른 갈래 1개로 되돌릴 수 있는 선완성 초안 1장을 만든다. 금지선 원문은 절대 싣지 않는다.
 */
function buildPrebuiltDraft({ proposal, branchId, state, now = new Date().toISOString(), idGen = null } = {}) {
  if (isCatalystGuarded(state)) return { ok: false, code: 'GUARDED' };
  const t = getCatalystTemplate(proposal?.template_id);
  if (!t || !proposal?.proposal_id) return { ok: false, code: 'PROPOSAL_NOT_FOUND' };
  if (state?.compartment_id === 'company' && !COMPANY_ALLOWED_INTENTS.includes(t.intent_enum)) return { ok: false, code: 'INTENT_NOT_ALLOWED' };
  const b = t.branches.find(x => x.branch_id === branchId);
  if (!b) return { ok: false, code: 'BRANCH_NOT_FOUND' };
  // GA14 · GA18: 제안 뒤 새로 생긴 금지선(forbidden_lines · forbid_list · blocked_topics)과 제목 · 템플릿이 겹치면 초안을 만들지 않는다
  const forbidNow = extractForbiddenKeywords(state);
  if (isProposalBlockedByForbid(proposal, state)) {
    return { ok: false, code: 'FORBIDDEN_TOPIC_BLOCKED' };
  }

  const modes = resolveRuleModes(state);
  const h = modes.honorific;
  const applied_rules = [];
  for (const slot of ['answer_length', 'conclusion_order', 'answer_structure', 'assertiveness', 'decision_style']) {
    if (modes[slot]) applied_rules.push({ slot_key: slot, label: humanSlotLabel(slot), mode: modes[slot] });
  }
  applied_rules.push({ slot_key: 'honorific', label: humanSlotLabel('honorific'), mode: h });

  const lines = [];
  lines.push(`${t.title} (${b.label})`);
  const conclusion = say(h, `먼저 결론부터 말씀드리면, 이번 초안의 방향은 ${b.summary}입니다.`, `결론부터 말하면, 이번 초안 방향은 ${b.summary}${koreanIaParticle(b.summary)}.`);
  if (modes.conclusion_order !== 'conclusion_last') lines.push(conclusion);
  else lines.push(say(h, '고르신 갈래에 맞춰 바로 쓸 수 있는 초안을 준비했습니다.', '고른 갈래에 맞춰 바로 쓸 수 있는 초안을 준비했어.'));

  if (modes.answer_length !== 'short') {
    if (modes.answer_structure === 'prose') {
      lines.push(say(h, `${b.steps.join(', ')} 순서로 진행하시면 됩니다.`, `${b.steps.join(', ')} 순서로 하면 돼.`));
    } else {
      lines.push(say(h, '진행 순서', '진행 순서'));
      b.steps.forEach((s, i) => lines.push(modes.answer_structure === 'bulleted' ? `- ${s}` : `${i + 1}. ${s}`));
    }
    if (modes.answer_length === 'detailed') {
      lines.push(say(h, '단계마다 끝나면 아래 완료 기준과 맞는지 한 번씩 확인해 주세요.', '단계마다 끝나면 아래 완료 기준과 맞는지 한 번씩 확인해 봐.'));
    }
  }

  lines.push('');
  lines.push(say(h, '초안', '초안'));
  for (const line of formatDraftItems(b.draft, modes)) lines.push(line);
  lines.push('');

  lines.push(`${CATALYST_TEXT.catalystDoneLabel}: ${t.done_criteria}`);
  if (modes.assertiveness === 'assertive') {
    lines.push(say(h, '자리표시자만 채우면 완성되는 구성입니다.', '자리표시자만 채우면 완성돼.'));
  } else if (modes.assertiveness === 'soft') {
    lines.push(say(h, '상황에 맞게 표현을 조금씩 다듬어 보셔도 좋습니다.', '상황에 맞게 표현을 조금씩 다듬어 봐도 좋아.'));
  }
  if (modes.decision_style === 'fast') {
    lines.push(say(h, `지금 바로 할 일은 ${b.steps[0]}입니다.`, `지금 바로 할 일은 ${b.steps[0]}${koreanIaParticle(b.steps[0])}.`));
  } else if (modes.decision_style === 'careful') {
    lines.push(say(h, '쓰기 전에 다른 갈래와 견줘 빠진 내용이 없는지 확인해 보세요.', '쓰기 전에 다른 갈래와 견줘 빠진 내용이 없는지 확인해 봐.'));
  }
  if (modes.conclusion_order === 'conclusion_last') lines.push(conclusion);
  lines.push(CATALYST_TEXT.catalystHumanNotice);

  // 금지선 원문 · 핵심어가 섞인 줄은 통째로 뺀다(사람 직접 실행 고지는 고정 문구라 유지)
  let safeLines = lines.filter(line => line === CATALYST_TEXT.catalystHumanNotice || !line || !hitsForbidden(line, forbidNow));
  // srv5 GB5 · srv7 Carbon B3: 여러 줄에 걸쳐 다단어 금지선 구절이 완성되는 경우 반환될 draftTitle과 핵심 초안 줄 보존까지 함께 검증한다
  const draftTitle = `${t.title} (${b.label})`;
  const coreDraftLines = formatDraftItems(b.draft, modes);
  const userTextOf = arr => arr.filter(l => l !== CATALYST_TEXT.catalystHumanNotice).join('\n').trim();
  const combinedWithTitle = arr => `${draftTitle}\n${userTextOf(arr)}`.trim();
  if (hitsForbidden(draftTitle, forbidNow)) {
    return { ok: false, code: 'FORBIDDEN_TOPIC_BLOCKED' };
  }
  if (Array.isArray(forbidNow.phrase_groups) && forbidNow.phrase_groups.length && hitsForbidden(combinedWithTitle(safeLines), forbidNow)) {
    for (const group of forbidNow.phrase_groups) {
      if (!Array.isArray(group) || !group.length) continue;
      const singleForbid = { keywords: [], single_keywords: [], phrase_groups: [group], raw_lines: [] };
      if (!hitsForbidden(combinedWithTitle(safeLines), singleForbid)) continue;
      // 마지막 구절 항목을 담은 줄을 제거해 교차 줄 매칭을 해소한다(제목이 포함되면 제목이 살아 있으므로 아래 재검사에서 차단)
      const lastItem = group[group.length - 1];
      const itemTerms = Array.isArray(lastItem) ? lastItem : [lastItem];
      const itemForbid = {
        keywords: itemTerms.filter(x => [...String(x)].length >= 2),
        single_keywords: itemTerms.filter(x => [...String(x)].length === 1),
        phrase_groups: [],
        raw_lines: [],
      };
      safeLines = safeLines.filter(line => line === CATALYST_TEXT.catalystHumanNotice || !line || !hitsForbidden(line, itemForbid));
    }
    const hasCoreDraft = coreDraftLines.some(line => safeLines.includes(line));
    if (safeLines[0] !== draftTitle || !hasCoreDraft || hitsForbidden(combinedWithTitle(safeLines), forbidNow) || !userTextOf(safeLines)) {
      return { ok: false, code: 'FORBIDDEN_TOPIC_BLOCKED' };
    }
  }
  const body_text = safeLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();

  const nowMs = toMs(now) ?? Date.now();
  return {
    ok: true,
    draft_id: typeof idGen === 'function' ? idGen('draft') : `draft-${proposal.proposal_id}-${b.branch_id}-${nowMs}`,
    proposal_id: proposal.proposal_id,
    template_id: t.template_id,
    branch_id: b.branch_id,
    title: draftTitle,
    body_text,
    applied_rules,
    generated_at: now,
    requires_human_action: true,
    human_action_notice: CATALYST_TEXT.catalystHumanNotice,
  };
}

// ── 수정 계측 ──
const codePointsOf = text => Array.from(String(text ?? '').normalize('NFC'), ch => ch.codePointAt(0));

function levenshteinSeq(a, b) {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const A = a.slice(start, endA);
  const B = b.slice(start, endB);
  if (!A.length) return B.length;
  if (!B.length) return A.length;
  let prev = new Int32Array(B.length + 1);
  let cur = new Int32Array(B.length + 1);
  for (let j = 0; j <= B.length; j++) prev[j] = j;
  for (let i = 1; i <= A.length; i++) {
    cur[0] = i;
    const ai = A[i - 1];
    for (let j = 1; j <= B.length; j++) {
      const sub = prev[j - 1] + (ai === B[j - 1] ? 0 : 1);
      const del = prev[j] + 1;
      const ins = cur[j - 1] + 1;
      cur[j] = sub < del ? (sub < ins ? sub : ins) : (del < ins ? del : ins);
    }
    const tmp = prev; prev = cur; cur = tmp;
  }
  return prev[B.length];
}

/**
 * 결정론적 수정 거리. 글자(코드 포인트) 레벤슈타인과 어절 레벤슈타인을 함께 낸다. edit_ratio는 글자 기준 0..1.
 */
function computeDraftEditMetrics(originalText, editedText) {
  const a = codePointsOf(originalText);
  const b = codePointsOf(editedText);
  const edit_distance = levenshteinSeq(a, b);
  const units = Math.max(a.length, b.length);
  const edit_ratio = units > 0 ? Math.min(1, Math.round((edit_distance / units) * 10000) / 10000) : 0;
  const tokA = String(originalText ?? '').normalize('NFC').split(/\s+/u).filter(Boolean);
  const tokB = String(editedText ?? '').normalize('NFC').split(/\s+/u).filter(Boolean);
  const token_distance = levenshteinSeq(tokA, tokB);
  const tokenUnits = Math.max(tokA.length, tokB.length);
  const token_ratio = tokenUnits > 0 ? Math.min(1, Math.round((token_distance / tokenUnits) * 10000) / 10000) : 0;
  return { edit_distance, edit_ratio, units, token_distance, token_ratio };
}

/**
 * 초안 수정 저장 전 검증(CA6 · A4): 4,000자 상한 → 고위험 차단 → T1 건강 원사실 차단.
 * srv9 C-1: 서버 assertDraftSensitivityAllowed와 같이 T2에서도 회사 칸 · 성인 아님 · 재잠금이면 건강 · 가족 민감 원문을 막는다(ageStatus를 아예 넘기지 않으면 연령 판정은 호출자 몫).
 */
function validateCatalystDraftEdit({ editedText, trialTier = 'T1', ageStatus = null, compartmentId = null, minor_relocked = false } = {}) {
  const text = typeof editedText === 'string' ? editedText : String(editedText ?? '');
  if ([...text].length > CATALYST_DRAFT_MAX_CHARS) return { ok: false, code: 'DRAFT_TOO_LONG' };
  // GA3 · srv7 GB3: NFD 정규화 후 고위험 및 T1 건강·경미 컨디션·가족 민감 원문(sensitive_raw) 모두 차단한다
  const probe = text.normalize('NFKC');
  const gateAge = minor_relocked === true && ageStatus !== 'minor_under_14' ? 'minor_14_18' : (ageStatus ?? 'unknown');
  const gateRes = runDeterministicGate({ text: probe, channel: 'in_app', ageStatus: gateAge });
  if (gateRes.blocked_high_risk === true) return { ok: false, code: 'HIGH_RISK_BLOCKED' };
  if (gateRes.sensitivity_tag === 'sensitive_raw' || HEALTH_SENSITIVE_RAW_RE.test(probe) || FAMILY_PRIVATE_SENSITIVE_RE.test(probe)) {
    if (trialTier !== 'T2') return { ok: false, code: 'SENSITIVE_RAW_BLOCKED_T1' };
    if (minor_relocked === true || (ageStatus !== null && ageStatus !== 'adult')) return { ok: false, code: 'SENSITIVE_RAW_BLOCKED_MINOR' };
    if (compartmentId === 'company') return { ok: false, code: 'SENSITIVE_RAW_BLOCKED_COMPANY' };
  }
  return { ok: true, text };
}
  return Object.freeze({ CATALYST_WEEKLY_CAP, CATALYST_DRAFT_MAX_CHARS, CATALYST_L4_EDIT_RATIO_MAX, CATALYST_WINDOW_MS, CATALYST_TEXT, CATALYST_PLACEHOLDERS, PUBLIC_DEMAND_CATALOG, getCatalystTemplate, isCatalystGuarded, extractForbiddenKeywords, isProposalBlockedByForbid, isTextBlockedByForbid, countRecentCatalystProposals, generateCatalystProposals, buildPrebuiltDraft, computeDraftEditMetrics, validateCatalystDraftEdit });
  })();
  // ── packages/motif/src/edu-adapter.mjs ──
  const __motif_edu_adapter = (() => {
  const { PERSONA_AXES, clampRange } = __motif_constants;
// SYNK 모티프 3단계 Pillar 2 — 엔터 교육 그릇 연동 어댑터(외부 패키지 무의존 순수 ESM).
// - PULSE IP 튜터(까몽 · 마린 · 몽글) Character Envelope 7축 고정 대역과 최종 클램핑
// - TOPIK 0~6급 · 모국어 보조 · 미성년 안전 트랙(ageStatus 미확정 포함 fail-closed)
// - TOPIK 0~2급 외국어 학습자의 짧은 학습 단답을 암묵 거부 · 성격 불만으로 오판하지 않는 언어 장벽 보정
// - Strata 학습 전용 지식 지도(교육 그릇 한정): 실제 strata/maps 정본 24노드 + recommended_before 간선 내장
// 설계 정본: docs/오리진/SYNK_모티프_3단계_확장설계.md 3절



const band = (min, max) => Object.freeze([min, max]);
const envelope = (warmth, directness_push, energy, humor, structure_accountability, analytical_depth, brevity_density) =>
  Object.freeze({
    warmth,
    directness_push,
    energy,
    humor,
    structure_accountability,
    analytical_depth,
    brevity_density,
  });

// 설계서 3-1절 표 원문 대역
const PULSE_TUTOR_ENVELOPES = Object.freeze({
  kkamong: Object.freeze({
    id: 'kkamong',
    name: '까몽',
    envelope: envelope(band(0.55, 0.9), band(0.25, 0.65), band(0.55, 0.9), band(0.45, 0.85), band(0.35, 0.75), band(0.25, 0.65), band(0.45, 0.85)),
  }),
  marin: Object.freeze({
    id: 'marin',
    name: '마린',
    envelope: envelope(band(0.5, 0.85), band(0.35, 0.75), band(0.3, 0.65), band(0.2, 0.55), band(0.55, 0.9), band(0.5, 0.9), band(0.45, 0.8)),
  }),
  mongle: Object.freeze({
    id: 'mongle',
    name: '몽글',
    envelope: envelope(band(0.65, 0.95), band(0.15, 0.45), band(0.35, 0.7), band(0.3, 0.65), band(0.3, 0.65), band(0.2, 0.6), band(0.4, 0.75)),
  }),
});

const EDU_SUPPORTED_TUTORS = Object.freeze(['kkamong', 'marin', 'mongle']);

/**
 * 7축 실효 좌표를 튜터 대역으로 최종 클램핑한다. 튜터 미지정(null · 미지원 ID)이면 입력을 그대로 복사해 돌려준다.
 */
function clampPersonaToTutorEnvelope(vector, tutorId) {
  const src = vector && typeof vector === 'object' ? vector : {};
  const tutor = tutorId && EDU_SUPPORTED_TUTORS.includes(tutorId) ? PULSE_TUTOR_ENVELOPES[tutorId] : null;
  if (!tutor) return { ...src };
  const out = { ...src };
  for (const axis of PERSONA_AXES) {
    const [min, max] = tutor.envelope[axis];
    const raw = Number(src[axis]);
    out[axis] = Number.isFinite(raw) ? clampRange(raw, min, max) : clampRange((min + max) / 2, min, max);
  }
  return out;
}

const MINOR_ALLOWED_TOPICS = Object.freeze(['학습', '진로', '교우']);
const ADULT_ALLOWED_TOPICS = Object.freeze(['학습', '진로', '교우', '업무', '일상']);
const MINOR_BLOCKED_TOPICS = Object.freeze(['성인 연애', '민감 저장', 'relation_philosophy']);
const ADULT_BLOCKED_TOPICS = Object.freeze(['민감 저장']);

// GB6: BCP-47 변형('ko-KR', 'ko_KR')도 한국어 기본 언어로 일관 인식한다
const isKoreanNative = nativeLang => String(nativeLang || 'ko').trim().toLowerCase().split(/[-_]/)[0] === 'ko';

/**
 * 교육 그릇 안전 범위 결정. 미확정 연령(unknown)도 미성년 안전 트랙으로 묶는다(fail-closed).
 */
function resolveEduSafetyAndScope({
  ageStatus = 'unknown',
  topikLevel = 0,
  nativeLang = 'ko',
  nativeAssistAvailable = false,
} = {}) {
  const minor_safe_track = ageStatus !== 'adult';
  const level = Math.max(0, Math.min(6, Math.floor(Number(topikLevel) || 0)));
  const philosophy_logic_allowed = !minor_safe_track && (level >= 3 || isKoreanNative(nativeLang) || nativeAssistAvailable === true);
  return {
    minor_safe_track,
    philosophy_logic_allowed,
    topik_level: level,
    allowed_topics: minor_safe_track ? [...MINOR_ALLOWED_TOPICS] : [...ADULT_ALLOWED_TOPICS],
    blocked_topics_default: minor_safe_track ? [...MINOR_BLOCKED_TOPICS] : [...ADULT_BLOCKED_TOPICS],
    relation_philosophy_locked: minor_safe_track,
    recommended_category: 'study_pacemaker',
  };
}

// 12자 이하 중립 학습 단답(한국어 · 영어 · 몽골어 · 베트남어 · 일본어 · 중국어)
const NEUTRAL_SHORT_REPLIES = Object.freeze([
  '네', '예', '응', '좋아요', '알겠어요', '알겠습니다', '몰라요', '모르겠어요', '어려워요', '괜찮아요', '네 알겠어요',
  'ok', 'okay', 'yes', 'no', 'yeah', 'i see', 'hard', 'difficult',
  'тийм', 'за', 'үгүй', 'мэдэхгүй',
  'vâng', 'dạ', 'không', 'được',
  'はい', 'いいえ', 'わかりました', 'むずかしい',
  '好', '是', '好的', '不知道',
]);
const normalizeShort = text => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[\s.!?,~…。！？、]+/gu, ' ').trim();
const NEUTRAL_SET = new Set(NEUTRAL_SHORT_REPLIES.map(normalizeShort));

function isNeutralLearnerShortReply(userText) {
  const norm = normalizeShort(userText);
  if (!norm || [...norm].length > 12) return false;
  return NEUTRAL_SET.has(norm);
}

/**
 * TOPIK 0~2급 외국어 학습자의 짧은 학습 단답을 암묵 거부(Topic Delta) · 성격 불만(Tone Delta)으로 오판하지 않도록 억제한다.
 * 명시 거부(explicitRejected === true)는 급수와 무관하게 언제나 그대로 존중한다.
 */
function adjustRejectionForLanguageBarrier({
  topikLevel = 0,
  nativeLang = 'ko',
  userText = '',
  explicitRejected = false,
  baseImplicit = {},
} = {}) {
  const base = baseImplicit && typeof baseImplicit === 'object' ? baseImplicit : {};
  if (explicitRejected === true) {
    return {
      ...base,
      explicit_rejected: true,
      topic_delta_suppressed: false,
      tone_delta_suppressed: false,
      suppressed_by_language_barrier: false,
    };
  }
  // B8: resolveEduSafetyAndScope · selectStrataRecommendations와 동일하게 소수 급수(예: 2.5)를 Math.floor로 내려 판정한다
  const level = Math.max(0, Math.floor(Number(topikLevel) || 0));
  if (level <= 2 && !isKoreanNative(nativeLang) && isNeutralLearnerShortReply(userText)) {
    return {
      ...base,
      explicit_rejected: false,
      topicDeltaRejected: false,
      toneDeltaRejected: false,
      topic_delta_suppressed: true,
      tone_delta_suppressed: true,
      suppressed_by_language_barrier: true,
    };
  }
  return {
    ...base,
    explicit_rejected: false,
    topic_delta_suppressed: false,
    tone_delta_suppressed: false,
    suppressed_by_language_barrier: false,
  };
}

// ── Strata 정본 시드(실제 strata/maps/topik-i.json · topik-ii-units.json · topik-speaking.json에서 그대로 옮김) ──
const sn = (id, kind, label_ko, domain, level, materialBand, source_map) =>
  Object.freeze({
    id,
    kind,
    label_ko,
    domain,
    level: level ? Object.freeze({ ...level }) : null,
    ...(materialBand ? { material: Object.freeze({ band: materialBand }) } : {}),
    source_map,
  });

const DEFAULT_STRATA_TOPIK_SEED = Object.freeze({
  map_id: 'synk-motif-topik-seed',
  source_maps: Object.freeze(['strata/maps/topik-i.json', 'strata/maps/topik-ii-units.json', 'strata/maps/topik-speaking.json']),
  nodes: Object.freeze([
    // TOPIK I 1급 문법 4
    sn('G201', 'grammar_point', '이/가', null, { intro: 1, basis: 'grammar_bank' }, null, 'topik-i'),
    sn('G202', 'grammar_point', '은/는', null, { intro: 1, basis: 'grammar_bank' }, null, 'topik-i'),
    sn('G203', 'grammar_point', '을/를', null, { intro: 1, basis: 'grammar_bank' }, null, 'topik-i'),
    sn('G204', 'grammar_point', '-이에요/예요', null, { intro: 1, basis: 'grammar_bank' }, null, 'topik-i'),
    // TOPIK I 2급 문법 4
    sn('G303', 'grammar_point', '-(으)러 가다', null, { intro: 2, basis: 'grammar_bank' }, null, 'topik-i'),
    sn('G311', 'grammar_point', '-(으)ㄹ까요?', null, { intro: 2, basis: 'grammar_bank' }, null, 'topik-i'),
    sn('G312', 'grammar_point', '보다', null, { intro: 2, basis: 'grammar_bank' }, null, 'topik-i'),
    sn('G401', 'grammar_point', '-(으)면', null, { intro: 2, basis: 'grammar_bank' }, null, 'topik-i'),
    // TOPIK I 듣기 · 읽기 기능 4(level null, ko. 접두 → 1~2급)
    sn('ko.listening.detail', 'skill', '듣고 세부 정보 찾기', 'listening', null, null, 'topik-i'),
    sn('ko.listening.negation', 'skill', '듣고 부정·변경 이해하기', 'listening', null, null, 'topik-i'),
    sn('ko.reading.detail', 'skill', '읽고 세부 정보 찾기', 'reading', null, null, 'topik-i'),
    sn('ko.reading.negation', 'skill', '읽고 부정·변경 이해하기', 'reading', null, null, 'topik-i'),
    // TOPIK II 단위 3급 3
    sn('S330', 'grammar_point', '-는다', null, { intro: 3, basis: 'standard_curriculum' }, null, 'topik-ii-units'),
    sn('S343', 'grammar_point', '-는 반면', null, { intro: 3, basis: 'standard_curriculum' }, null, 'topik-ii-units'),
    sn('S346', 'grammar_point', '-기 위해', null, { intro: 3, basis: 'standard_curriculum' }, null, 'topik-ii-units'),
    // TOPIK II 단위 4급 3
    sn('S416', 'grammar_point', '-고자', null, { intro: 4, basis: 'standard_curriculum' }, null, 'topik-ii-units'),
    sn('S447', 'grammar_point', '-는 대로', null, { intro: 4, basis: 'standard_curriculum' }, null, 'topik-ii-units'),
    sn('S430', 'grammar_point', '-으며', null, { intro: 4, basis: 'standard_curriculum' }, null, 'topik-ii-units'),
    // TOPIK 말하기 기능 6 전체(level null, material.band)
    sn('ko.speaking.answer', 'skill', '질문에 대답하기', 'speaking', null, 'beginner', 'topik-speaking'),
    sn('ko.speaking.roleplay', 'skill', '그림 보고 역할 수행하기', 'speaking', null, 'beginner', 'topik-speaking'),
    sn('ko.speaking.narrate', 'skill', '그림 보고 이야기하기', 'speaking', null, 'intermediate', 'topik-speaking'),
    sn('ko.speaking.respond', 'skill', '대화 완성하기', 'speaking', null, 'intermediate', 'topik-speaking'),
    sn('ko.speaking.interpret', 'skill', '자료 해석하기', 'speaking', null, 'advanced', 'topik-speaking'),
    sn('ko.speaking.opinion', 'skill', '의견 제시하기', 'speaking', null, 'advanced', 'topik-speaking'),
  ]),
  // 실제 topik-i.json의 recommended_before 간선 가운데 두 끝이 모두 시드에 든 것 전부
  edges: Object.freeze([
    Object.freeze({ from: 'ko.listening.detail', to: 'ko.listening.negation', type: 'recommended_before' }),
    Object.freeze({ from: 'ko.reading.detail', to: 'ko.reading.negation', type: 'recommended_before' }),
  ]),
});

const MATERIAL_BANDS = Object.freeze({
  beginner: Object.freeze({ minLevel: 1, maxLevel: 2 }),
  intermediate: Object.freeze({ minLevel: 3, maxLevel: 4 }),
  advanced: Object.freeze({ minLevel: 5, maxLevel: 6 }),
});

/**
 * Strata 노드의 급수 대역(GA12). level.intro → material.band → id 접두(ko2. → 3~6급, ko. → 1~2급) 순.
 * 판정할 수 없으면 null(추천 대상에서 빠진다).
 */
function resolveStrataNodeBand(node) {
  if (!node || typeof node !== 'object') return null;
  const intro = node.level?.intro;
  if (typeof intro === 'number' && Number.isFinite(intro)) return { minLevel: intro, maxLevel: intro };
  const b = node.material?.band;
  if (typeof b === 'string' && MATERIAL_BANDS[b]) return { ...MATERIAL_BANDS[b] };
  const id = String(node.id || '');
  if (id.startsWith('ko2.')) return { minLevel: 3, maxLevel: 6 };
  if (id.startsWith('ko.')) return { minLevel: 1, maxLevel: 2 };
  return null;
}

/**
 * 교육 그릇 전용 Strata 다음 복습 추천. 교육 그릇이 아니면 언제나 빈 목록.
 * 대역 적합 + 미완료 노드 가운데 취약 노드 최우선, 선행(recommended_before · prerequisite) 미완료면 선행 노드를 먼저 올린다.
 */
function selectStrataRecommendations({
  vessel,
  strataMap = DEFAULT_STRATA_TOPIK_SEED,
  topikLevel = 0,
  masteredNodeIds = [],
  weakNodeIds = [],
  maxItems = 3,
} = {}) {
  if (vessel !== 'education') {
    return { allowed: false, reason: 'STRATA_EDUCATION_ONLY', items: [] };
  }
  // A11: 소수 급수(예: 2.9)는 내려 정수 급수로 본다
  const targetLevel = Math.max(1, Math.min(6, Math.floor(Number(topikLevel) || 1)));
  const nodes = Array.isArray(strataMap?.nodes) ? strataMap.nodes : [];
  const edges = Array.isArray(strataMap?.edges) ? strataMap.edges : [];
  const byId = new Map(nodes.filter(n => n && typeof n.id === 'string').map(n => [n.id, n]));
  const mastered = new Set(Array.isArray(masteredNodeIds) ? masteredNodeIds : []);
  const limit = Math.max(0, Math.floor(Number(maxItems) || 0));

  const prereqsOf = new Map();
  for (const e of edges) {
    if (!e || (e.type !== 'recommended_before' && e.type !== 'prerequisite')) continue;
    if (!byId.has(e.from) || !byId.has(e.to)) continue;
    if (!prereqsOf.has(e.to)) prereqsOf.set(e.to, []);
    prereqsOf.get(e.to).push(e.from);
  }

  const fits = node => {
    const b = resolveStrataNodeBand(node);
    return !!b && b.minLevel <= targetLevel && targetLevel <= b.maxLevel;
  };

  const items = [];
  const placed = new Set();
  const visiting = new Set();
  const place = (id, reason, viaPrereqOf = null) => {
    if (placed.has(id) || mastered.has(id) || visiting.has(id)) return;
    visiting.add(id);
    for (const pre of prereqsOf.get(id) || []) {
      // A11: 선행 노드 승격도 현재 급수 대역(fits) 안에 들 때만 올린다
      if (!mastered.has(pre) && fits(byId.get(pre))) place(pre, 'prerequisite', id);
    }
    visiting.delete(id);
    if (placed.has(id)) return;
    const node = byId.get(id);
    placed.add(id);
    items.push({
      node_id: id,
      label_ko: node.label_ko,
      domain: node.domain ?? null,
      band: resolveStrataNodeBand(node),
      reason,
      ...(viaPrereqOf ? { prerequisite_for: viaPrereqOf } : {}),
    });
  };

  const weak = (Array.isArray(weakNodeIds) ? weakNodeIds : []).filter(id => byId.has(id) && !mastered.has(id) && fits(byId.get(id)));
  for (const id of weak) place(id, 'weak');
  for (const node of nodes) {
    // B6: id가 문자열이 아닌 외부 손상 노드를 건너뛰어 TypeError를 막는다
    if (!node || typeof node.id !== 'string' || mastered.has(node.id) || !fits(node)) continue;
    place(node.id, 'level_fit');
  }

  return {
    allowed: true,
    reason: null,
    target_level: targetLevel,
    items: items.slice(0, limit),
  };
}
  return Object.freeze({ PULSE_TUTOR_ENVELOPES, EDU_SUPPORTED_TUTORS, clampPersonaToTutorEnvelope, resolveEduSafetyAndScope, isNeutralLearnerShortReply, adjustRejectionForLanguageBarrier, DEFAULT_STRATA_TOPIK_SEED, resolveStrataNodeBand, selectStrataRecommendations });
  })();
  // ── packages/motif/src/ledger.mjs ──
  const __motif_ledger = (() => {
  const { CATEGORY_CATALOG, COMPANY_SYNC_WHITELIST, GUIDE_DOMAINS, GUIDE_DOMAIN_LABELS, MAX_OVERLAY_SLOTS_PER_DOMAIN, allowedCategoriesForCompartment, humanSlotLabel, koreanRoParticle } = __motif_constants;
  const { FAMILY_PRIVATE_SENSITIVE_RE, HEALTH_SENSITIVE_RAW_RE, SECRET_OR_PII_RE, runDeterministicGate } = __motif_gate;
  const { CATALYST_L4_EDIT_RATIO_MAX, CATALYST_WEEKLY_CAP, CATALYST_WINDOW_MS, computeDraftEditMetrics } = __motif_catalyst;
  const { applyDirectionalFeedback, applySlowLearningSignal, cancelCategorySwitch, confirmWeeklyCard, createInitialPersonaState, evaluateSycophancyGuard, invalidatePersonaForDeletedEvent, rollbackWeeklyCard, setAxisHardLock, checkpointEventHash, computeEffectivePersona, matchesCardCheckpoint, setHonorific, switchCategory } = __motif_persona;
// SYNK 모티프 사건 원장(Trail) 및 결정론적 접기(foldLedger):
// - 불변 메타 표식과 물리 삭제 가능한 payload 분리
// - 2층 구조(1층 Universal Core + 2층 도메인 공존 Overlay 최대 6슬롯)
// - 개별 삭제(memory_version +1, confirm_seq 유지, 관련 체크포인트만 무효화, 개인->회사 계보 연쇄 삭제)
// - 유예 기반 통째 삭제(wipe_requested -> wipe_cancelled | wipe_finalized, wipe_epoch +1)
// - 사후 미성년 재잠금(minor_relocked) 및 만 14세 미만 확인->격리/저장 중단(under_14_*)
// - 3단계 5단계 선제적 촉매 6사건(제안 · 수락 · 초안 생성 · 수정 · 실제 사용 · 넘기기) 4단계 퍼널과 L4 강점 접기,
//   개별 삭제 시 파생 촉매 사건 전이 폐포 무효화(GA4 · CA6), 통째 삭제 시 촉매 상태 100% 초기화






// srv8 C3: 보호·구조 사건(연령 보호 · 동의 · 파기 경계 · 압축 앵커 · 삭제 사건 자신)은 event_deleted로 지우거나 본문을 비우지 못한다(삭제로 아동 보호 · 파기 경계가 풀리는 우회 차단)
// sync8-r2: adult_verified는 보호를 푸는 사건이므로 삭제(본인인증 취소)를 허용한다. 막으면 취소한 성인 인증이 되살아나 재잠금을 풀어 버린다
const PROTECTED_NON_DELETABLE_KINDS = new Set([
  'under_14_pending',
  'under_14_dismissed',
  'under_14_confirmed',
  'minor_relocked',
  'consent_updated',
  'wipe_requested',
  'wipe_cancelled',
  'wipe_header',
  'wipe_completed',
  'wipe_finalized',
  'compacted_checkpoint',
  'event_deleted',
]);
const CATALYST_REF_KINDS = new Set([
  'catalyst_proposed',
  'catalyst_accepted',
  'catalyst_draft_generated',
  'catalyst_draft_edited',
  'catalyst_used',
  'catalyst_dismissed',
]);
const REF_ID_RE = /^[A-Za-z0-9._:-]{1,120}$/;
const safeRefId = v => (typeof v === 'string' && REF_ID_RE.test(v) ? v : null);
// srv8 GC9: (proposal_id, branch_id) 쌍을 구분자 충돌 없이 하나의 열쇠로 묶는다('a::b'와 'a:' + ':b' 같은 쌍이 겹치지 않는다)
const branchKeyOf = (proposalId, branchId) => (proposalId && branchId ? JSON.stringify([String(proposalId), String(branchId)]) : null);
// srv8 GC9: 압축 메타에 구형 'proposal::branch' 단일 문자열만 남은 경우의 갈래 열쇠
// srv8-r2 Q33: 'a::b::c'처럼 나눌 자리가 둘 이상이면 임의로 나누지 않고, 원장에 실제로 있는 쌍(knownPairs: 'proposal::branch' → 열쇠 집합)과 하나로 맞을 때만 잇는다
const legacyBranchKeyOf = (raw, knownPairs, proposalId = null) => {
  if (typeof raw !== 'string') return null;
  const at = raw.indexOf('::');
  if (at <= 0 || at + 2 >= raw.length) return null;
  if (proposalId && raw.startsWith(`${proposalId}::`) && raw.length > proposalId.length + 2) return branchKeyOf(proposalId, raw.slice(proposalId.length + 2));
  const matched = knownPairs.get(raw);
  return matched && matched.size === 1 ? [...matched][0] : `legacy:${raw}`;
};
// srv8 GC2: 사건 세대(wipe_epoch). 누락(undefined · null · '')된 구판 사건은 createEvent 기본값과 같은 세대 0, 유한하지 않은 비정상 값은 NaN(격리 대상)
const eventEpochOf = ev => {
  const raw = ev?.wipe_epoch;
  if (raw === undefined || raw === null || raw === '') return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : NaN;
};
// srv8 GC3: compartment_id가 생략된 구판 사건은 createEvent 기본값인 개인 칸으로 정규화한다
const eventCompartmentOf = ev => {
  const raw = ev?.compartment_id;
  return raw === undefined || raw === null || raw === '' ? 'personal' : raw;
};
// srv8 GC13: wipe_id는 대소문자를 구분하지 않고 비교한다
const normWipeId = v => (typeof v === 'string' && v ? v.toLowerCase() : null);

function createEvent({
  id,
  ts,
  kind,
  subject_id,
  compartment_id = 'personal',
  sensitivity_tag = 'daily_taste',
  memory_version = 1,
  wipe_epoch = 0,
  source_personal_event_id = null,
  ref_proposal_id = null,
  ref_draft_id = null,
  ref_branch_id = null,
  ref_switch_mode = null,
  ref_confirm_seq = null,
  ref_card_checkpoint_id = null,
  ref_wipe_epoch = null,
  ref_switch_id = null,
  ref_issuer_event_id = null,
  payload = {},
}) {
  if (!id || typeof id !== 'string') throw new TypeError('Event id is required');
  if (!kind || typeof kind !== 'string') throw new TypeError('Event kind is required');
  // A7 · GA2 · GB10 · GB11 · GB12 · srv7 Carbon C3: payload가 물리 제거된 뒤에도 연쇄 파기 · 검역소 거절 · 옵션 B · 주간/전환취소 CAS 판별이 유지되게 불변 참조 메타를 싣는다(사용자 글 0바이트)
  const isCatalyst = CATALYST_REF_KINDS.has(kind);
  const isCasStubKind = kind === 'weekly_confirmed' || kind === 'weekly_rolled_back' || kind === 'category_switch_cancelled';
  // srv8 GC15: quarantine_proposed도 제안 ID를 불변 메타로 실어 원문 파기 뒤에도 거절 처리된 제안 자리를 지킨다
  const refProposal = (isCatalyst || kind === 'quarantine_approved' || kind === 'quarantine_proposed') ? (safeRefId(ref_proposal_id) || safeRefId(payload?.proposal_id)) : null;
  const refDraft = isCatalyst ? safeRefId(ref_draft_id) || safeRefId(payload?.draft_id) : null;
  // srv8 GC8: 초안 생성 시 확정한 유효 갈래(branch_id가 없으면 호출자가 제안의 수락 갈래로 채운 ref_branch_id)를 불변 메타로 남긴다
  const refBranch = kind === 'catalyst_draft_generated' ? (safeRefId(ref_branch_id) || safeRefId(payload?.branch_id)) : null;
  const refSwitchMode = kind === 'category_switched' ? ((ref_switch_mode || payload?.mode) === 'B' ? 'B' : 'A') : null;
  const rawRefSeq = isCasStubKind ? (Number.isSafeInteger(ref_confirm_seq) ? ref_confirm_seq : (Number.isSafeInteger(payload?.confirm_seq) ? payload.confirm_seq : null)) : null;
  const rawRefCkpt = (kind === 'weekly_confirmed' || kind === 'weekly_rolled_back') ? (safeRefId(ref_card_checkpoint_id) || safeRefId(payload?.card_checkpoint_id)) : null;
  const rawRefEpoch = isCasStubKind ? (Number.isSafeInteger(ref_wipe_epoch) ? ref_wipe_epoch : (Number.isSafeInteger(payload?.wipe_epoch) ? payload.wipe_epoch : null)) : null;
  const rawRefSwitchId = kind === 'category_switch_cancelled' ? (safeRefId(ref_switch_id) || safeRefId(payload?.switch_id)) : null;
  // srv8 GC14: 주간 확정 · 되돌리기가 대조한 체크포인트를 발급한 사건 ID(foldLedger의 card_checkpoint_issuer_event_id)를 불변 메타로 싣는다
  const rawRefIssuer = (kind === 'weekly_confirmed' || kind === 'weekly_rolled_back')
    ? (safeRefId(ref_issuer_event_id) || safeRefId(payload?.card_checkpoint_issuer_event_id))
    : null;
  return {
    id,
    ts: ts || new Date().toISOString(),
    kind,
    subject_id: String(subject_id || 'local-subject'),
    compartment_id: compartment_id === 'company' ? 'company' : 'personal',
    sensitivity_tag,
    memory_version: Number(memory_version) || 1,
    wipe_epoch: Number(wipe_epoch) || 0,
    ...(source_personal_event_id ? { source_personal_event_id } : {}),
    ...(refProposal ? { ref_proposal_id: refProposal } : {}),
    ...(refDraft ? { ref_draft_id: refDraft } : {}),
    ...(refBranch ? { ref_branch_id: refBranch } : {}),
    ...(refSwitchMode ? { ref_switch_mode: refSwitchMode } : {}),
    ...(rawRefSeq !== null ? { ref_confirm_seq: rawRefSeq } : {}),
    ...(rawRefCkpt ? { ref_card_checkpoint_id: rawRefCkpt } : {}),
    ...(rawRefEpoch !== null ? { ref_wipe_epoch: rawRefEpoch } : {}),
    ...(rawRefSwitchId ? { ref_switch_id: rawRefSwitchId } : {}),
    ...(rawRefIssuer ? { ref_issuer_event_id: rawRefIssuer } : {}),
    payload: payload && typeof payload === 'object' ? payload : {},
  };
}

/**
 * 디스크 쓰기 직전 삭제된 사건들의 payload를 물리 제거한다(불변 메타 + purged 표식만 보존).
 * GB1: wipe_header는 원래 purged: true이며 storage_frozen_under_14 표식을 본문에 싣므로 절대 비우지 않는다.
 */
function stripDeletedPayloads(events, deletedIds) {
  const set = deletedIds instanceof Set ? deletedIds : new Set(deletedIds || []);
  return (events || []).map(ev => {
    if (!ev || typeof ev !== 'object') return ev;
    // srv8 C3: wipe_header뿐 아니라 모든 보호·구조 사건의 본문 제거를 거부한다
    if (PROTECTED_NON_DELETABLE_KINDS.has(ev.kind)) return ev;
    if (set.has(ev.id) || ev.purged === true) {
      // GB5 · srv7 Carbon C3: 구판 사건(ref_* 미기재)도 payload 물리 제거 직전 불변 참조 메타(proposal_id · draft_id · branch_id · switch_mode · CAS 메타)를 보존한다
      const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
      const isCasStubKind = ev.kind === 'weekly_confirmed' || ev.kind === 'weekly_rolled_back' || ev.kind === 'category_switch_cancelled';
      const refProposal = (CATALYST_REF_KINDS.has(ev.kind) || ev.kind === 'quarantine_approved' || ev.kind === 'quarantine_proposed')
        ? (ev.ref_proposal_id || safeRefId(p.proposal_id))
        : null;
      const refDraft = CATALYST_REF_KINDS.has(ev.kind) ? (ev.ref_draft_id || safeRefId(p.draft_id)) : null;
      const refBranch = ev.kind === 'catalyst_draft_generated' ? (ev.ref_branch_id || safeRefId(p.branch_id)) : null;
      const refSwitchMode = ev.kind === 'category_switched' ? (ev.ref_switch_mode || (p.mode === 'B' ? 'B' : (p.mode ? 'A' : null))) : null;
      const refSeq = isCasStubKind ? (Number.isSafeInteger(ev.ref_confirm_seq) ? ev.ref_confirm_seq : (Number.isSafeInteger(p.confirm_seq) ? p.confirm_seq : null)) : null;
      const refCkpt = (ev.kind === 'weekly_confirmed' || ev.kind === 'weekly_rolled_back') ? (ev.ref_card_checkpoint_id || safeRefId(p.card_checkpoint_id)) : null;
      const refEpoch = isCasStubKind ? (Number.isSafeInteger(ev.ref_wipe_epoch) ? ev.ref_wipe_epoch : (Number.isSafeInteger(p.wipe_epoch) ? p.wipe_epoch : null)) : null;
      const refSwitchId = ev.kind === 'category_switch_cancelled' ? (ev.ref_switch_id || safeRefId(p.switch_id)) : null;
      const refIssuer = (ev.kind === 'weekly_confirmed' || ev.kind === 'weekly_rolled_back') ? (ev.ref_issuer_event_id || safeRefId(p.card_checkpoint_issuer_event_id)) : null;
      const { payload: _drop, ...meta } = ev;
      return {
        ...meta,
        purged: true,
        payload: null,
        ...(refProposal ? { ref_proposal_id: refProposal } : {}),
        ...(refDraft ? { ref_draft_id: refDraft } : {}),
        ...(refBranch ? { ref_branch_id: refBranch } : {}),
        ...(refSwitchMode ? { ref_switch_mode: refSwitchMode } : {}),
        // srv8-r2 Q17: 잘못된 방식으로 거절됐던 전환은 본문을 비운 뒤에도 효력이 없음을 남긴다
        ...(ev.kind === 'category_switched' && p.mode !== undefined && p.mode !== 'A' && p.mode !== 'B' ? { ref_cas_valid: false } : {}),
        ...(refSeq !== null ? { ref_confirm_seq: refSeq } : {}),
        ...(refCkpt ? { ref_card_checkpoint_id: refCkpt } : {}),
        ...(refEpoch !== null ? { ref_wipe_epoch: refEpoch } : {}),
        ...(refSwitchId ? { ref_switch_id: refSwitchId } : {}),
        ...(refIssuer ? { ref_issuer_event_id: refIssuer } : {}),
      };
    }
    return ev;
  });
}

/**
 * 통째 삭제 확정(finalizeWipe) 시 원장 본문 전체를 파기하고 무덤 헤더 1줄만 남긴다.
 */
function purgeForWipe({ subjectId, compartmentId, wipeEpoch, wipedAt, storageFrozenUnder14 = false, minorRelocked = false, ageStatus = null, pendingUnder14Confirm = false }) {
  return [
    {
      id: `wipe-header-${wipeEpoch}`,
      ts: wipedAt || new Date().toISOString(),
      kind: 'wipe_header',
      subject_id: subjectId,
      compartment_id: compartmentId,
      sensitivity_tag: null,
      memory_version: 0,
      wipe_epoch: wipeEpoch,
      purged: true,
      payload: {
        storage_frozen_under_14: !!storageFrozenUnder14,
        ...(minorRelocked ? { minor_relocked: true } : {}),
        // srv9 GC1: 만 14세 미만 확인 대기도 헤더에 남겨 다시 접을 때 잇는다
        ...(pendingUnder14Confirm ? { pending_under_14_confirm: true } : {}),
        // srv8-r2 Q30: 확인된 미성년 연령대는 헤더 한 줄만 남아도 이어지게 함께 적는다(성인 · 미확인은 적지 않는다)
        ...(ageStatus === 'minor_14_18' || ageStatus === 'minor_under_14' ? { age_status: ageStatus } : {}),
      },
    },
  ];
}

const CATALYST_EVENT_KINDS = Object.freeze([
  'catalyst_proposed',
  'catalyst_accepted',
  'catalyst_draft_generated',
  'catalyst_draft_edited',
  'catalyst_used',
  'catalyst_dismissed',
]);

// 전이 폐포로 함께 물리 파기하는 파생 촉매 사건 6종(설계서 1절 5항 GA4 · CA6, 기각 사유 포함)
const CATALYST_CASCADE_KINDS = new Set([
  'catalyst_proposed',
  'catalyst_accepted',
  'catalyst_draft_generated',
  'catalyst_draft_edited',
  'catalyst_used',
  'catalyst_dismissed',
]);

function createEmptyCatalystState() {
  return {
    proposals: [],
    active_drafts: [],
    weekly_proposed_count: 0,
    weekly_proposed_timestamps: [],
    weekly_cap_reached: false,
    funnel: { proposed: 0, accepted: 0, draft_generated: 0, edited: 0, used: 0, dismissed: 0, avg_edit_ratio: 0 },
    l4_strengths: [],
  };
}

/**
 * 삭제 대상 사건 ID 집합에서 파생된 촉매 사건 ID 전이 폐포(GA4 · CA6).
 * - 삭제된 사건을 source_event_ids로 참조하거나 그 자신이 삭제된 catalyst_proposed
 * - 그 proposal_id에 매달린 catalyst_accepted · catalyst_draft_generated · catalyst_draft_edited · catalyst_used
 * - 삭제된(또는 폐포에 든) catalyst_draft_generated의 draft_id에 매달린 수정 · 사용 사건
 * 파생 사건이 또 다른 제안의 근거(L4 강점 등)로 쓰였으면 그 제안까지 따라간다. 입력 ID 자체는 결과에서 뺀다.
 */
function collectCascadeCatalystEventIds(events = [], deletedIds = []) {
  const list = Array.isArray(events) ? events : [];
  const seed = deletedIds instanceof Set ? deletedIds : new Set(Array.isArray(deletedIds) ? deletedIds : []);
  const dead = new Set(seed);
  const deadProposals = new Set();
  const deadDrafts = new Set();
  // GB12 · srv3 CB2: 정본 초안이 삭제되면 동시 병합된 별칭 초안과 그 파생 사건까지 파기하되, event_deleted 이후 살아 있는 제안에서 새로 만든 초안은 살린다
  const deadBranches = new Set();
  const deadBranchCutoff = new Map(); // branchKey -> { idx, ms } | null(무제한)
  const deletedAtById = new Map();
  const deleteEventInfoByTarget = new Map();
  // sync8-r2 Q1: 압축 초안(원래 가상 색인 m.index)과 살아 있는 사건의 앞뒤는 같은 자(가상 색인)로 잰다
  const vIdx = resolveVirtualIndices(list);
  const metaPos = (m, anchorIdx) => ({ idx: anchorIdx, v: Number.isFinite(m.index) ? m.index : vIdx[anchorIdx], compacted: true });
  const isAfterCutoff = (pos, cutoff) => (pos.compacted || cutoff.fromCompacted ? pos.v > cutoff.v : pos.idx > cutoff.idx);
  list.forEach((ev, idx) => {
    if (ev && typeof ev === 'object' && ev.kind === 'event_deleted' && ev.payload?.target_event_id) {
      const targetId = ev.payload.target_event_id;
      const parsedMs = Date.parse(ev.ts || '');
      const ms = Number.isFinite(parsedMs) ? parsedMs : null;
      const prev = deletedAtById.get(targetId);
      // srv6 GB1 · srv6-r2 GA21: 같은 사건의 뒤늦은 중복 event_deleted(더 늦거나 시계 오차로 더 이른 ts 모두)가 최초 삭제 경계(idx · ms)를 덮어쓰지 않도록 첫 삭제 사건의 경계를 고정한다
      if (!prev) {
        const info = { idx, v: vIdx[idx], ms, epoch: eventEpochOf(ev), eventId: typeof ev.id === 'string' ? ev.id : null, targetId, draftId: null, live: true };
        deleteEventInfoByTarget.set(targetId, info);
        deletedAtById.set(targetId, { idx, v: vIdx[idx], ms, sources: [info] });
      }
    }
  });
  // srv8 GC8 · srv8-r2: foldLedger와 같은 갈래 상속 — 초안에 branch_id가 없으면 그 초안보다 앞에서 처음 수락된 갈래(살아 있는 catalyst_accepted)를 쓴다.
  //   나중에 온 수락을 앞선 초안에 소급하지 않는다(수락 전 초안 D0 삭제가 수락 뒤 초안 D1을 지우지 않는다)
  const acceptedBranchByProposal = new Map(); // proposalId -> { branchId, idx, v }
  for (let i = 0; i < list.length; i++) {
    const ev = list[i];
    if (!ev || typeof ev !== 'object' || ev.kind !== 'catalyst_accepted') continue;
    if (seed.has(ev.id) || ev.purged === true || (ev.payload === null && ev.payload_stripped_t1 !== true)) continue;
    const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
    const proposalId = p.proposal_id || ev.ref_proposal_id || null;
    const branchId = p.branch_id || ev.ref_branch_id || null;
    if (proposalId && branchId && !acceptedBranchByProposal.has(proposalId)) acceptedBranchByProposal.set(proposalId, { branchId, idx: i, v: vIdx[i] });
  }
  const draftBranchKeyOf = (proposalId, explicitBranchId, pos) => {
    if (explicitBranchId) return branchKeyOf(proposalId, explicitBranchId);
    const accepted = proposalId ? acceptedBranchByProposal.get(proposalId) : null;
    return accepted && (pos.compacted ? accepted.v < pos.v : accepted.idx < pos.idx) ? branchKeyOf(proposalId, accepted.branchId) : null;
  };
  // srv8-r2 Q33: 원장 사건과 새 압축 메타에 실제로 적힌 (proposal_id, branch_id) 쌍 — 구판 branch_key 문자열을 이을 때만 쓴다
  const knownBranchPairs = new Map();
  const noteBranchPair = (proposalId, branchId) => {
    if (typeof proposalId !== 'string' || typeof branchId !== 'string' || !proposalId || !branchId) return;
    const raw = `${proposalId}::${branchId}`;
    if (!knownBranchPairs.has(raw)) knownBranchPairs.set(raw, new Set());
    knownBranchPairs.get(raw).add(branchKeyOf(proposalId, branchId));
  };
  for (const ev of list) {
    if (!ev || typeof ev !== 'object') continue;
    const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
    noteBranchPair(p.proposal_id || ev.ref_proposal_id, p.branch_id || ev.ref_branch_id);
    if (ev.kind === 'catalyst_proposed' && Array.isArray(p.branches)) for (const b of p.branches) noteBranchPair(p.proposal_id || ev.ref_proposal_id, b?.branch_id);
    if (ev.kind === 'compacted_checkpoint' && p.compacted_meta && typeof p.compacted_meta === 'object') {
      for (const m of Object.values(p.compacted_meta)) if (m && typeof m === 'object') noteBranchPair(m.proposal_id, m.branch_id);
    }
  }
  const metaBranchKeyOf = (m, pos) => {
    if (m.proposal_id && m.branch_id) return branchKeyOf(m.proposal_id, m.branch_id);
    const legacy = legacyBranchKeyOf(m.branch_key, knownBranchPairs, m.proposal_id || null);
    if (legacy) return legacy;
    return m.kind === 'catalyst_draft_generated' && m.proposal_id ? draftBranchKeyOf(m.proposal_id, null, pos) : null;
  };
  // sync8 GA2 · sync8-r2: 갈래별로 원장(압축 메타 포함)에 적힌 초안의 위치. 삭제 정보에는 지워진 초안 ID를 채운다
  const draftSightings = new Map();
  const noteDraft = (key, draftId, eventId, pos) => {
    const info = deleteEventInfoByTarget.get(eventId);
    if (info && draftId && !info.draftId) info.draftId = draftId;
    if (!key || !draftId) return;
    if (!draftSightings.has(key)) draftSightings.set(key, []);
    draftSightings.get(key).push({ draftId, eventId, pos });
  };
  list.forEach((ev, idx) => {
    if (!ev || typeof ev !== 'object') return;
    const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
    if (ev.kind === 'catalyst_draft_generated' && ev.id) {
      const pos = { idx, v: vIdx[idx] };
      noteDraft(draftBranchKeyOf(p.proposal_id || ev.ref_proposal_id || null, p.branch_id || ev.ref_branch_id || null, pos), p.draft_id || ev.ref_draft_id || null, ev.id, pos);
    } else if (ev.kind === 'compacted_checkpoint' && p.compacted_meta) {
      for (const [cid, m] of Object.entries(p.compacted_meta)) {
        if (!m || typeof m !== 'object' || m.kind !== 'catalyst_draft_generated') continue;
        const pos = metaPos(m, idx);
        noteDraft(metaBranchKeyOf(m, pos), m.draft_id || null, cid, pos);
      }
    }
  });
  // sync8 GA2 · sync8-r2: 지금 적용 중인 가장 최신 삭제 경계(cutoff)를 기준으로, 그 삭제 뒤에 새로 만든 초안인지 본다(앞선 1차 삭제를 가리키는 근거로 2차 삭제를 넘지 못한다).
  //   ① 새 세대(wipe_epoch)이거나 삭제 사건 · 삭제된 초안을 명시한(regenerated_after_event_id · replaces_draft_id) 초안. 압축 경계(deleted_at_ms · ref_deleted_at_ms)도 남은 초안 · 삭제 사건 ID로 같은 근거를 인정한다
  //   그 밖에 삭제 시각보다 이른 늦은 병합 별칭은 그대로 함께 파기된다.
  const explicitlyRecreatedAfterDelete = (src, pos, branchKey, cutoff) => {
    const { draftId, eventId, epoch, ms } = src;
    if (!cutoff || !draftId || (!cutoff.fromCompacted && !isAfterCutoff(pos, cutoff))) return false;
    const sources = cutoff.sources || [];
    if (sources.some(d => d.draftId === draftId || d.targetId === eventId)) return false;
    if (!cutoff.fromCompacted && (draftSightings.get(branchKey) || []).some(s => s.draftId === draftId && s.eventId !== eventId && !isAfterCutoff(s.pos, cutoff))) return false;
    if (sources.some(d => (Number.isFinite(epoch) && Number.isFinite(d.epoch) && epoch > d.epoch)
      || (src.afterRef !== null && (src.afterRef === d.eventId || src.afterRef === d.targetId))
      || (src.replaces !== null && src.replaces === d.draftId))) return true;
    // sync9 GA1 · A1: 명시 근거가 없으면 시계 오차만으로 삭제 전 별칭 초안을 살리지 않는다
    return false;
  };
  // sync9 GA3 · srv9 GC5: 재생성 근거(regenerated_after_event_id)를 적었으면 최신 삭제 경계를 가리킬 때만 재생성으로 본다
  const afterRefMismatch = (src, cutoff) => Boolean(cutoff) && src.afterRef !== null
    && !(cutoff.sources || []).some(d => src.afterRef === d.eventId || src.afterRef === d.targetId);
  const refOrNull = v => (typeof v === 'string' && v ? v : null);
  const recreateSourceOfEvent = (ev, p) => ({
    draftId: p.draft_id || ev.ref_draft_id || null, eventId: ev.id, epoch: eventEpochOf(ev), ms: Date.parse(ev.ts || ''),
    afterRef: refOrNull(p.regenerated_after_event_id) || refOrNull(ev.ref_regenerated_after_event_id), replaces: refOrNull(p.replaces_draft_id) || refOrNull(ev.ref_replaces_draft_id),
  });
  const recreateSourceOfMeta = (cid, m, anchor) => ({
    draftId: m.draft_id || null, eventId: cid, epoch: eventEpochOf(m.wipe_epoch === undefined ? anchor : m), ms: Date.parse(m.ts || ''),
    afterRef: refOrNull(m.regenerated_after_event_id), replaces: refOrNull(m.replaces_draft_id),
  });
  const stubCutoffOf = (ev, i, ms, fromCompacted) => ({
    idx: i, v: vIdx[i], ms, ...(fromCompacted ? { fromCompacted: true } : {}),
    sources: [{ eventId: ev.ref_deleted_event_id || null, targetId: ev.id, draftId: ev.payload?.draft_id || ev.ref_draft_id || null, epoch: fromCompacted ? NaN : eventEpochOf(ev) }],
  });
  const metaCutoffOf = (cid, m, anchor, anchorIdx) => ({
    idx: anchorIdx, v: metaPos(m, anchorIdx).v, ms: Number(m.deleted_at_ms), fromCompacted: true,
    sources: [{ eventId: m.deleted_event_id || null, targetId: cid, draftId: m.draft_id || null, epoch: eventEpochOf(m.wipe_epoch === undefined ? anchor : m) }],
  });
  const markDeadBranch = (branchKey, cutoff) => {
    let added = false;
    const normCutoff = cutoff === null
      ? null
      : {
        idx: cutoff.idx,
        v: cutoff.v,
        ms: Number.isFinite(cutoff.ms) ? cutoff.ms : null,
        sources: cutoff.sources || [],
        ...(cutoff.fromCompacted ? { fromCompacted: true } : {}),
      };
    if (!deadBranches.has(branchKey)) {
      deadBranches.add(branchKey);
      deadBranchCutoff.set(branchKey, normCutoff);
      added = true;
    } else if (normCutoff === null && deadBranchCutoff.get(branchKey) !== null) {
      deadBranchCutoff.set(branchKey, null);
      added = true;
    } else if (normCutoff !== null) {
      const cur = deadBranchCutoff.get(branchKey);
      if (cur) {
        const curMs = Number.isFinite(cur.ms) ? cur.ms : null;
        // srv6-r2 GA2 · sync2-r2 Carbon #3: (ms, idx) 사전식 최댓값으로 경계를 유지해 뒤늦게 합쳐진 과거 별칭 초안이 최신 삭제 경계의 idx를 덮어써 새 초안(D2)을 죽이지 못하게 한다
        let nextIdx = cur.idx;
        let nextMs = curMs;
        let nextFromCompacted = Boolean(cur.fromCompacted);
        // 경계를 이루는 삭제 정보(sources)도 채택한 쪽을 따라가고, 시각까지 같은 경계끼리만 합친다
        let nextV = cur.v;
        let nextSources = cur.sources;
        const adopt = () => { nextV = normCutoff.v; nextSources = normCutoff.sources; };
        const mergeTie = () => {
          if (nextIdx === normCutoff.idx) nextV = normCutoff.v;
          const extra = normCutoff.sources.filter(d => !cur.sources.some(c => c.targetId === d.targetId && c.eventId === d.eventId));
          if (extra.length) nextSources = [...cur.sources, ...extra];
        };
        // sync9 GA2 · srv9 GC4: 같은 갈래 다중 삭제는 시각이 아니라 원장 순서(압축 뒤에는 가상 색인)로 최신 경계를 고른다
        const useV = Boolean(cur.fromCompacted || normCutoff.fromCompacted);
        const curPos = useV ? cur.v : cur.idx;
        const newPos = useV ? normCutoff.v : normCutoff.idx;
        if (Number.isFinite(curPos) && Number.isFinite(newPos) && curPos !== newPos) {
          if (newPos > curPos) {
            nextMs = normCutoff.ms;
            nextIdx = normCutoff.idx;
            nextFromCompacted = Boolean(normCutoff.fromCompacted);
            adopt();
          }
        } else if (normCutoff.ms !== null && curMs !== null) {
          if (normCutoff.ms > curMs) {
            nextMs = normCutoff.ms;
            nextIdx = normCutoff.idx;
            nextFromCompacted = Boolean(normCutoff.fromCompacted);
            adopt();
          } else if (normCutoff.ms === curMs) {
            nextFromCompacted = Boolean(cur.fromCompacted && normCutoff.fromCompacted);
            nextIdx = cur.fromCompacted && !normCutoff.fromCompacted
              ? normCutoff.idx
              : (!cur.fromCompacted && normCutoff.fromCompacted ? cur.idx : Math.max(cur.idx, normCutoff.idx));
            mergeTie();
          }
        } else if (normCutoff.ms !== null && curMs === null) {
          nextMs = normCutoff.ms;
          nextIdx = normCutoff.idx;
          nextFromCompacted = Boolean(normCutoff.fromCompacted);
          adopt();
        } else if (normCutoff.ms === null && curMs === null) {
          nextFromCompacted = Boolean(cur.fromCompacted && normCutoff.fromCompacted);
          nextIdx = cur.fromCompacted && !normCutoff.fromCompacted
            ? normCutoff.idx
            : (!cur.fromCompacted && normCutoff.fromCompacted ? cur.idx : Math.max(cur.idx, normCutoff.idx));
          mergeTie();
        }
        if (nextIdx !== cur.idx || nextMs !== curMs || nextFromCompacted !== Boolean(cur.fromCompacted) || nextSources.length !== cur.sources.length) {
          deadBranchCutoff.set(branchKey, { idx: nextIdx, v: nextV, ms: nextMs, sources: nextSources, ...(nextFromCompacted ? { fromCompacted: true } : {}) });
          added = true;
        }
      }
    }
    return added;
  };
  const out = new Set();
  // GC2 · GB1 · B3 · srv4 GB1: 압축 앵커(compacted_checkpoint)에 흡수된 파기 사건 ID(dead)와 파기 제안 · 초안의 갈래 참조를 고정점 루프까지 포함해 전파하되, 살아 있는 제안의 개별 삭제 초안 cutoff는 무제한(null)으로 덮어쓰지 않는다
  const propagateCompactedMeta = () => {
    let localChanged = false;
    for (let anchorIdx = 0; anchorIdx < list.length; anchorIdx++) {
      const ev = list[anchorIdx];
      if (!ev || typeof ev !== 'object' || ev.kind !== 'compacted_checkpoint' || !ev.payload?.compacted_meta) continue;
      for (const [cid, m] of Object.entries(ev.payload.compacted_meta)) {
        if (!m || typeof m !== 'object') continue;
        const mPos = metaPos(m, anchorIdx);
        const mBranchKey = metaBranchKeyOf(m, mPos);
        const mBranchCutoff = mBranchKey ? deadBranchCutoff.get(mBranchKey) : null;
        const mMs = Date.parse(m.ts || '');
        const mRecreatedAfterDelete = Boolean(mBranchCutoff) && !afterRefMismatch(recreateSourceOfMeta(cid, m, ev), mBranchCutoff) && (
          ((mBranchCutoff.fromCompacted || isAfterCutoff(mPos, mBranchCutoff)) && Number.isFinite(mMs) && Number.isFinite(mBranchCutoff.ms) && mMs > mBranchCutoff.ms)
          || explicitlyRecreatedAfterDelete(recreateSourceOfMeta(cid, m, ev), mPos, mBranchKey, mBranchCutoff)
        );
        const parentDead = (m.proposal_id && deadProposals.has(m.proposal_id))
          || (m.draft_id && deadDrafts.has(m.draft_id))
          || (m.kind === 'catalyst_draft_generated' && mBranchKey && deadBranches.has(mBranchKey) && !mRecreatedAfterDelete);
        if (m.class !== 'dead' && !dead.has(cid) && !parentDead) continue;
        if (!dead.has(cid)) { dead.add(cid); localChanged = true; }
        if (m.kind === 'catalyst_proposed' && m.proposal_id && !deadProposals.has(m.proposal_id)) {
          deadProposals.add(m.proposal_id);
          localChanged = true;
        }
        if (m.kind === 'catalyst_draft_generated') {
          if (m.draft_id && !deadDrafts.has(m.draft_id)) { deadDrafts.add(m.draft_id); localChanged = true; }
          if (mBranchKey) {
            const propDead = Boolean(m.proposal_id && deadProposals.has(m.proposal_id));
            let cutoff = null;
            if (!propDead) {
              if (deletedAtById.has(cid)) {
                // sync8 GA1: 원본 초안이 압축됐어도 실제 event_deleted가 원장에 남아 있으면 그 위치(del.idx)를 순서 경계로 유지해 압축 전 별칭이 삭제 뒤 새 초안으로 오인되지 않게 한다
                cutoff = deletedAtById.get(cid);
              } else if (m.deleted_at_ms !== null && m.deleted_at_ms !== undefined && m.deleted_at_ms !== '' && Number.isFinite(Number(m.deleted_at_ms)) && Number(m.deleted_at_ms) > 0) {
                cutoff = metaCutoffOf(cid, m, ev, anchorIdx);
              } else if (deadBranches.has(mBranchKey) && deadBranchCutoff.get(mBranchKey) !== null && !mRecreatedAfterDelete) {
                // sync8 Carbon A1: 기존 유한 경계 이후에 다시 만든 새 세대 초안(mRecreatedAfterDelete)이 시각 없이 파기되면 옛 경계를 쓰지 않고 아래 무제한(null)으로 올린다
                cutoff = deadBranchCutoff.get(mBranchKey);
              } else {
                // sync7 GA2: 확인된 삭제 시각이 없는 압축 톰스톤에는 생성 시각(mMs) 대신 갈래 전체 파기(null)를 적용한다
                cutoff = null;
              }
            }
            if (markDeadBranch(mBranchKey, cutoff)) localChanged = true;
          }
        }
      }
    }
    return localChanged;
  };
  // sync7 Carbon A2: event_deleted · 명시적 deleted_at_ms 기반의 유한 삭제 경계를 루프 진입 전에 먼저 등록해 배열 순서와 무관하게 별칭 seed가 유한 경계를 null로 덮어쓰지 않게 한다
  for (let i = 0; i < list.length; i++) {
    const ev = list[i];
    if (!ev || typeof ev !== 'object' || ev.kind !== 'catalyst_draft_generated' || !ev.id) continue;
    const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
    const proposalId = p.proposal_id || ev.ref_proposal_id || null;
    const branchKey = draftBranchKeyOf(proposalId, p.branch_id || ev.ref_branch_id || null, { idx: i, v: vIdx[i] });
    if (!branchKey) continue;
    if (deletedAtById.has(ev.id)) {
      markDeadBranch(branchKey, deletedAtById.get(ev.id));
    } else if (ev.purged === true || (ev.payload === null && ev.payload_stripped_t1 !== true)) {
      const isJournalDraftStub = String(ev.id || '').startsWith('__purged_draft__');
      const rawStubDelMs = ev.ref_deleted_at_ms !== null && ev.ref_deleted_at_ms !== undefined && ev.ref_deleted_at_ms !== ''
        ? Number(ev.ref_deleted_at_ms)
        : (isJournalDraftStub ? Date.parse(ev.ts || '') : NaN);
      if (Number.isFinite(rawStubDelMs) && rawStubDelMs > 0) {
        markDeadBranch(branchKey, stubCutoffOf(ev, i, rawStubDelMs, isJournalDraftStub));
      }
    }
  }
  // srv8 GC10: compacted_meta 전체에서 갈래별 유한한 삭제 경계(event_deleted 또는 deleted_at_ms)를 먼저 모아, 키 순서와 무관하게 시각 없는 죽은 별칭이 유한 경계를 무제한(null)으로 덮지 않게 한다
  for (let anchorIdx = 0; anchorIdx < list.length; anchorIdx++) {
    const ev = list[anchorIdx];
    if (!ev || typeof ev !== 'object' || ev.kind !== 'compacted_checkpoint' || !ev.payload?.compacted_meta) continue;
    for (const [cid, m] of Object.entries(ev.payload.compacted_meta)) {
      if (!m || typeof m !== 'object' || m.kind !== 'catalyst_draft_generated') continue;
      if (m.class !== 'dead' && !dead.has(cid)) continue;
      const mBranchKey = metaBranchKeyOf(m, metaPos(m, anchorIdx));
      if (!mBranchKey) continue;
      if (deletedAtById.has(cid)) {
        const del = deletedAtById.get(cid);
        if (Number.isFinite(del.ms)) markDeadBranch(mBranchKey, del);
      } else if (m.deleted_at_ms !== null && m.deleted_at_ms !== undefined && m.deleted_at_ms !== '' && Number.isFinite(Number(m.deleted_at_ms)) && Number(m.deleted_at_ms) > 0) {
        markDeadBranch(mBranchKey, metaCutoffOf(cid, m, ev, anchorIdx));
      }
    }
  }
  propagateCompactedMeta();
  let changed = true;
  while (changed) {
    changed = false;
    if (propagateCompactedMeta()) changed = true;
    for (let i = 0; i < list.length; i++) {
      const ev = list[i];
      if (!ev || typeof ev !== 'object' || !CATALYST_CASCADE_KINDS.has(ev.kind) || !ev.id) continue;
      const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
      // A7 · GA2: payload가 지워진 사건도 불변 메타(ref_proposal_id · ref_draft_id · ref_branch_id)로 따라간다
      const proposalId = p.proposal_id || ev.ref_proposal_id || null;
      const draftId = p.draft_id || ev.ref_draft_id || null;
      const branchKey = ev.kind === 'catalyst_draft_generated'
        ? draftBranchKeyOf(proposalId, p.branch_id || ev.ref_branch_id || null, { idx: i, v: vIdx[i] })
        : branchKeyOf(proposalId, p.branch_id || ev.ref_branch_id || null);
      // GC1: T1 가림(payload_stripped_t1)은 물리 파기가 아니므로 연쇄 삭제 씨앗으로 삼지 않는다
      const alreadyPurged = ev.purged === true || (ev.payload === null && ev.payload_stripped_t1 !== true);
      let hit = dead.has(ev.id);
      if (ev.kind === 'catalyst_proposed') {
        const sources = Array.isArray(p.source_event_ids) ? p.source_event_ids : [];
        if (!hit && sources.some(id => dead.has(id))) hit = true;
        if (!hit && proposalId && deadProposals.has(proposalId)) hit = true;
        // 이미 물리 파기된(purged) 제안 사건은 그 자체로 죽은 제안이다(뒤늦게 도착한 오프라인 파생 사건까지 잡는다)
        if ((hit || alreadyPurged) && proposalId && !deadProposals.has(proposalId)) { deadProposals.add(proposalId); changed = true; }
      } else {
        if (!hit && proposalId && deadProposals.has(proposalId)) hit = true;
        if (!hit && draftId && deadDrafts.has(draftId)) hit = true;
        if (!hit && ev.kind === 'catalyst_draft_generated' && branchKey && deadBranches.has(branchKey)) {
          const cutoff = deadBranchCutoff.get(branchKey);
          const evMs = Date.parse(ev.ts || '');
          const recreatedAfterDelete = !afterRefMismatch(recreateSourceOfEvent(ev, p), cutoff) && (cutoff && (cutoff.fromCompacted || i > cutoff.idx) && Number.isFinite(evMs) && Number.isFinite(cutoff.ms) && evMs > cutoff.ms)
            || explicitlyRecreatedAfterDelete(recreateSourceOfEvent(ev, p), { idx: i, v: vIdx[i] }, branchKey, cutoff);
          if (!recreatedAfterDelete) hit = true;
        }
        if ((hit || alreadyPurged) && ev.kind === 'catalyst_draft_generated') {
          if (draftId && !deadDrafts.has(draftId)) { deadDrafts.add(draftId); changed = true; }
          if (branchKey) {
            // sync8 Carbon A1: 지금 파기되는 초안이 기존 유한 경계(deadBranchCutoff) 이후에 다시 만든 새 세대 초안이면,
            //   자기 삭제 시각이 없을 때(alreadyPurged · seed) 옛 경계(T3)를 재사용하지 않고 무제한(null)으로 올려 새 세대 별칭 초안과 파생 사건까지 함께 파기한다
            const prevCutoff = deadBranches.has(branchKey) ? deadBranchCutoff.get(branchKey) : null;
            const prevEvMs = Date.parse(ev.ts || '');
            const selfRecreatedAfterCutoff = Boolean(prevCutoff) && !afterRefMismatch(recreateSourceOfEvent(ev, p), prevCutoff) && (
              ((prevCutoff.fromCompacted || i > prevCutoff.idx) && Number.isFinite(prevEvMs) && Number.isFinite(prevCutoff.ms) && prevEvMs > prevCutoff.ms)
              || explicitlyRecreatedAfterDelete(recreateSourceOfEvent(ev, p), { idx: i, v: vIdx[i] }, branchKey, prevCutoff)
            );
            // srv4 CB1 · srv5 B2 · GB1 · CB1: 제안이 살아 있을 때 이미 물리 파기(alreadyPurged)된 초안도 event_deleted 시각 또는 유한 cutoff를 우선 유지해 삭제 뒤 재생성된 새 초안을 죽이지 않는다
            const propDead = Boolean(proposalId && deadProposals.has(proposalId));
            let cutoff = null;
            if (!propDead) {
              if (deletedAtById.has(ev.id)) {
                cutoff = deletedAtById.get(ev.id);
              } else if (alreadyPurged) {
                const isJournalDraftStub = String(ev.id || '').startsWith('__purged_draft__');
                const rawStubDelMs = ev.ref_deleted_at_ms !== null && ev.ref_deleted_at_ms !== undefined && ev.ref_deleted_at_ms !== ''
                  ? Number(ev.ref_deleted_at_ms)
                  : (isJournalDraftStub ? Date.parse(ev.ts || '') : NaN);
                if (Number.isFinite(rawStubDelMs) && rawStubDelMs > 0) {
                  cutoff = stubCutoffOf(ev, i, rawStubDelMs, isJournalDraftStub);
                } else if (deadBranches.has(branchKey) && deadBranchCutoff.get(branchKey) !== null && !selfRecreatedAfterCutoff) {
                  cutoff = deadBranchCutoff.get(branchKey);
                } else {
                  cutoff = null;
                }
              } else if (deadBranches.has(branchKey) && deadBranchCutoff.get(branchKey) !== null && !(selfRecreatedAfterCutoff && seed.has(ev.id))) {
                // sync7 Carbon A2: 이미 event_deleted·deleted_at_ms로 확정된 유한 삭제 경계가 있으면 별칭 seed가 null로 덮어쓰지 않도록 보존한다
                cutoff = deadBranchCutoff.get(branchKey);
              } else if (seed.has(ev.id)) {
                // sync2-r2 GA1 · CA6 · GA17: event_deleted 없이 톰스톤(seed)으로 직접 삭제되는 경우 초안의 생성 시각은 삭제 시각이 아니므로 같은 갈래의 기존 별칭 초안까지 함께 파기한다
                cutoff = null;
              }
            }
            if (markDeadBranch(branchKey, cutoff)) changed = true;
          }
        }
      }
      if (hit && !dead.has(ev.id)) { dead.add(ev.id); changed = true; }
      // D2: 이미 물리 파기된 촉매 사건 6종은 전파(deadProposals · deadDrafts · deadBranches)만 유지하고 out에서는 제외해 반복 방출을 막는다
      if (hit && !seed.has(ev.id) && !alreadyPurged) out.add(ev.id);
    }
  }
  return [...out];
}

function defaultOverlayMap() {
  const map = {};
  for (const d of GUIDE_DOMAINS) map[d] = {};
  return map;
}

function isUnderTopicPath(candidatePath, blockedPath) {
  if (typeof candidatePath !== 'string' || typeof blockedPath !== 'string' || !candidatePath.trim() || !blockedPath.trim()) return false;
  if (candidatePath === blockedPath || candidatePath.startsWith(`${blockedPath}>`)) return true;
  if (blockedPath.startsWith('user>')) {
    const tokens = blockedPath.slice(5).normalize('NFKC').toLowerCase().split(/\s+/u).filter(t => [...t].length >= 1);
    const segments = String(candidatePath).normalize('NFKC').toLowerCase().split('>').map(s => s.trim()).filter(Boolean);
    // GB3: 복합 차단 주제('user>출근 시간')는 모든 낱말이 일치해야 차단해 무관한 '복습시간' 오버레이 소실을 막는다
    if (tokens.length > 0 && tokens.every(tok => segments.some(seg => ([...tok].length >= 2 ? seg.includes(tok) : seg === tok)))) return true;
  }
  return false;
}

/**
 * 2단계 CA13/GA15: compacted_checkpoint 앵커가 있는 원장의 각 사건을 압축 전 원래 위치(가상 색인)로 되돌린다.
 * - 앵커 앞 사건: 차례대로 0, 1, 2…
 * - (GD3 · CD3 · Carbon D1) 앵커에 kept_index_by_id { 사건ID: 가상색인 } 맵이 있으면 물리 위치와 무관하게
 *   ID로 정확한 가상 색인을 부여한다. 보존 블록(맵에 든 마지막 사건까지) 사이에 끼어든 오프라인 사건은
 *   직전 사건 색인과 다음 정수 사이의 소수 색인(prev + g/(g+1))을 받아 순서는 지키되 보존 사건 색인을 밀지 않는다.
 *   블록 뒤 사건은 앵커의 v_end부터 차례대로 이어진다.
 * - (구판 호환) 맵이 없으면 앵커 바로 뒤 kept_indices.length개를 위치 순서대로 그 색인으로 두고,
 *   그 뒤 사건은 압축 구간 길이(original_count)만큼 보정한다.
 * 앵커가 없으면 모든 사건의 가상 색인은 i 그대로다(1차 원장 100% 호환).
 */
function resolveVirtualIndices(events = []) {
  const list = Array.isArray(events) ? events : [];
  const out = new Array(list.length);
  const isAnchor = ev => ev && typeof ev === 'object' && ev.kind === 'compacted_checkpoint' && ev.payload && typeof ev.payload === 'object';
  let next = 0;
  let i = 0;
  while (i < list.length) {
    const ev = list[i];
    if (!isAnchor(ev)) {
      out[i] = next;
      next += 1;
      i++;
      continue;
    }
    const p = ev.payload;
    const kept = Array.isArray(p.kept_indices) ? p.kept_indices : [];
    const originalCount = Number.isSafeInteger(p.original_count) ? p.original_count : kept.length;
    const byId = p.kept_index_by_id && typeof p.kept_index_by_id === 'object' && !Array.isArray(p.kept_index_by_id)
      ? p.kept_index_by_id
      : null;
    if (byId) {
      const base = Number.isFinite(p.v_start) ? p.v_start : next;
      const vEnd = Number.isFinite(p.v_end) ? p.v_end : base + originalCount;
      out[i] = base;
      // 보존 블록 끝: 다음 앵커 전까지 맵에 든 마지막 사건 위치
      let blockEnd = i;
      for (let j = i + 1; j < list.length && !isAnchor(list[j]); j++) {
        const id = list[j]?.id;
        if (typeof id === 'string' && Object.prototype.hasOwnProperty.call(byId, id) && Number.isFinite(byId[id])) blockEnd = j;
      }
      // A1 · GA3: 압축된(흡수된) 사건의 원래 위치 · 시각을 블록 시작 직후에 읽어 보존 사이 구간과 꼬리 구간 양쪽에서 쓴다.
      const compactedMarks = [];
      const cm = p.compacted_meta && typeof p.compacted_meta === 'object' && !Array.isArray(p.compacted_meta) ? p.compacted_meta : {};
      for (const m of Object.values(cm)) {
        if (!m || typeof m !== 'object' || !Number.isFinite(m.index)) continue;
        const mts = Date.parse(m.ts || '');
        if (Number.isFinite(mts) && m.index < vEnd) compactedMarks.push({ index: m.index, ts: mts });
      }
      // A6: 앞 압축 블록의 최대 색인보다 낮아지지 않게 하한을 잡아 연속 압축 블록 사이 단조 증가를 지킨다
      let prevBlockMax = -Infinity;
      for (let pIdx = 0; pIdx < i; pIdx++) {
        if (Number.isFinite(out[pIdx]) && out[pIdx] > prevBlockMax) prevBlockMax = out[pIdx];
      }
      // A1 · A5 · A6 · GA3 · GA11: 사건 j의 원래 시각으로 (lo, up) 구간을 잡는다.
      //   up = 그보다 늦은 첫 압축 사건 색인(없으면 hiLimit), lo = up 앞 압축 사건 가운데 그보다 이르거나 같은 마지막 색인(없으면 baseLo).
      //   늘 baseLo <= lo < up. up을 못 정하면(꼬리에서 늦은 압축 사건 없음) null.
      const boundsFor = (j, baseLo, hiLimit, allowStepBack = false) => {
        const xts = Date.parse(list[j]?.ts || '');
        if (!Number.isFinite(xts)) return null;
        let upComp = null;
        for (const m of compactedMarks) {
          // GC3 · sync6 B5: v_start와 같은 첫 흡수 사건도 포함하되, 앞 블록 최대 색인(prevBlockMax) 이하로 역전되지 않는 상한만 채택한다
          if (m.index >= baseLo && (prevBlockMax === -Infinity || m.index > prevBlockMax) && (hiLimit === null || m.index < hiLimit) && m.ts > xts && (upComp === null || m.index < upComp)) upComp = m.index;
        }
        const effUp = upComp !== null ? upComp : hiLimit;
        if (effUp === null || (prevBlockMax > -Infinity && effUp <= prevBlockMax)) return null;
        let loComp = null;
        for (const m of compactedMarks) {
          if (m.index >= baseLo && m.index < effUp && m.ts <= xts && (loComp === null || m.index > loComp)) loComp = m.index;
        }
        let effLo = loComp !== null ? Math.max(baseLo, loComp) : (effUp <= baseLo && allowStepBack ? baseLo - 1 : baseLo);
        if (prevBlockMax > -Infinity && effLo < prevBlockMax) effLo = prevBlockMax;
        if (effLo >= effUp) return null;
        return { lo: effLo, up: effUp };
      };
      const sameBounds = (a, b) => a !== null && b !== null && a.lo === b.lo && a.up === b.up;
      // GF5: 보존 색인 prev와 다음 보존 색인 next(예: 10과 10.5) 사이 미등록 사건 gapCount개는
      //      prev + (next - prev)(k + 1)/(gapCount + 1)로 나눠 어떤 소수 간격에서도 prev < idx_0 < … < next를 지킨다.
      const keptAt = j => {
        const id = list[j]?.id;
        return typeof id === 'string' && Object.prototype.hasOwnProperty.call(byId, id) && Number.isFinite(byId[id]);
      };
      let prev = base;
      for (let j = i + 1; j <= blockEnd;) {
        if (keptAt(j)) {
          out[j] = byId[list[j].id];
          prev = out[j];
          j++;
          continue;
        }
        let k = j;
        while (k <= blockEnd && !keptAt(k)) k++;
        const gapCount = k - j;
        // 상한은 min(next, prev + 1): 끼어든 사건이 사이에 접힌(흡수된) 사건의 원래 색인보다 뒤로 밀리지 않게 한다.
        const rawNext = k <= blockEnd ? byId[list[k].id] : null;
        // A1 · GA3 · GB4: [prev, rawNext) 사이에 압축 사건(v_start === prev 포함)이 있으면 원래 시각으로 알맞은 (lo, up) 구간에 둔다.
        if (rawNext !== null && rawNext > prev && compactedMarks.some(m => m.index >= prev && m.index < rawNext)) {
          let cur = j;
          while (cur < k) {
            const stepBackOk = cur === i + 1;
            const b = boundsFor(cur, prev, rawNext, stepBackOk);
            if (!b) {
              // 시각이 비유한하면 기존처럼 직전 색인 바로 뒤(다음 압축 사건 · rawNext · prev + 1 가운데 가장 가까운 곳 앞)에 둔다.
              let up = Math.min(rawNext, prev + 1);
              for (const m of compactedMarks) if (m.index > prev && m.index < up) up = m.index;
              out[cur] = prev + (up - prev) / 2;
              prev = out[cur];
              cur++;
              continue;
            }
            let e = cur + 1;
            while (e < k && sameBounds(boundsFor(e, prev, rawNext, stepBackOk), b)) e++;
            const n = e - cur;
            for (let g = 0; g < n; g++) out[cur + g] = b.lo + ((b.up - b.lo) * (g + 1)) / (n + 1);
            prev = out[e - 1];
            cur = e;
          }
          j = k;
          continue;
        }
        const nextIdx = rawNext !== null && rawNext > prev ? Math.min(rawNext, prev + 1) : null;
        // GA34: 첫 보존 사건 앞 구간에서 첫 보존 색인이 v_start 이하(예: 둘 다 10)이면 그 바로 아래 (rawNext - 1, rawNext)에 둔다.
        // CA2: 순서 어긋난 옛 원장(rawNext <= prev)이거나 다음 보존 색인이 없으면 prev + 정수가 아니라
        //      (prev, prev + 1) 안 소수로 두어 v_end나 다른 보존 색인과 겹치지 않게 한다.
        const firstGap = j === i + 1;
        // A5: 앞 블록 마지막 색인 out[i - 1]보다 작아지지 않게 하한을 잡는다(out[i - 1] < out[j] < rawNext 단조 증가).
        const prevBlockIdx = i > 0 && Number.isFinite(out[i - 1]) ? out[i - 1] : null;
        const floorBound = prevBlockIdx !== null && rawNext !== null ? Math.max(rawNext - 1, prevBlockIdx) : (rawNext !== null ? rawNext - 1 : null);
        const useFloor = firstGap && rawNext !== null && rawNext <= prev;
        if (useFloor && floorBound < rawNext) out[i] = Math.min(out[i], floorBound);
        for (let g = 0; g < gapCount; g++) {
          const frac = (g + 1) / (gapCount + 1);
          if (nextIdx !== null) out[j + g] = prev + (nextIdx - prev) * frac;
          else if (useFloor && floorBound < rawNext) out[j + g] = floorBound + (rawNext - floorBound) * frac;
          else if (useFloor) out[j + g] = rawNext - 1 + frac;
          else out[j + g] = prev + frac;
        }
        j = k;
      }
      // GA1 · A1: 블록 끝 뒤 사건(병합으로 들어온 다른 기기 사건 등) 가운데 원래 시각이 압축된(흡수된) 사건보다 앞선 것은
      //      v_end 뒤로 밀지 않고 (그보다 이른 마지막 압축 사건 색인, 그보다 늦은 첫 압축 사건 색인) 안 소수 색인에 둬 압축 전 순서를 지킨다.
      //      (예: 전환 S가 압축 피드백 D1(색인 8)보다 늦고 흡수 사건 D2(색인 9)보다 이르면 8 < S < 9)
      let t = blockEnd + 1;
      if (compactedMarks.length) {
        let tailNext = Math.max(vEnd, Math.floor(prev) + 1);
        // sync9 GB10 · srv9 GC12: 보존 사건이 없는 블록에서 첫 흡수 사건보다 이른 오프라인 사건은 v_start 앞에 둔다
        const noKept = blockEnd === i;
        while (t < list.length && !isAnchor(list[t])) {
          const b = boundsFor(t, prev, null, noKept && prev === base);
          if (!b) {
            // srv5 GB3: 늦은 일반 사건 뒤에 이전 시각의 오프라인 전환이 붙어 있어도 꼬리 탐색을 중단하지 않고 다음 앵커까지 계속 검사한다
            out[t] = tailNext;
            tailNext += 1;
            t += 1;
            continue;
          }
          let k = t + 1;
          while (k < list.length && !isAnchor(list[k]) && sameBounds(boundsFor(k, prev, null, noKept && prev === base), b)) k++;
          const n = k - t;
          for (let g = 0; g < n; g++) out[t + g] = b.lo + ((b.up - b.lo) * (g + 1)) / (n + 1);
          prev = out[k - 1];
          t = k;
        }
        next = tailNext;
      } else {
        next = Math.max(vEnd, Math.floor(prev) + 1);
      }
      i = t;
      continue;
    }
    const base = next;
    out[i] = base;
    let j = 0;
    for (; j < kept.length && i + 1 + j < list.length; j++) {
      out[i + 1 + j] = Number.isFinite(kept[j]) ? kept[j] : base + 1 + j;
    }
    i = i + 1 + j;
    next = base + originalCount;
  }
  return out;
}

// srv8 GC15: 승인 영수증이 삭제된 외부 제안의 검역소 자리(원문 0바이트, 제안 ID와 거절 상태만)
function redactedRejectedQuarantineItem(proposalId, ev) {
  return {
    id: proposalId,
    event_id: ev?.id || null,
    slot_key: null,
    claim: '',
    evidence: '',
    source: 'external_mcp',
    host_id: 'external',
    status: 'rejected',
    warning_badge: true,
    created_at: ev?.ts || null,
  };
}

// sync9 GB1~GB3 · srv9 GC3/GC7: wipe_completed도 파기 경계다. 세대가 비음수 정수(또는 정수 문자열)가 아닌 헤더는 경계로 쓰지 않는다(생략은 구판 0)
const isWipeBoundaryKind = kind => kind === 'wipe_header' || kind === 'wipe_finalized' || kind === 'wipe_completed';
const wipeBoundaryEpochOf = ev => {
  const raw = ev?.wipe_epoch;
  if (raw === undefined || raw === null) return 0;
  const n = typeof raw === 'number' ? raw : (typeof raw === 'string' && /^\s*\d+\s*$/.test(raw) ? Number(raw) : NaN);
  return Number.isSafeInteger(n) && n >= 0 ? n : NaN;
};
const PRE_WIPE_PROTECTION_KINDS = new Set(['under_14_confirmed', 'minor_relocked', 'under_14_pending', 'consent_updated']);

function foldLedger(
  events = [],
  {
    subjectId = 'local-subject',
    compartmentId = 'personal',
    initialAgeStatus = 'unknown',
    trialTier = 'T1',
    now = new Date().toISOString(),
    characterEnvelope = null,
    compactedCancelCheckpoints = null,
  } = {},
) {
  const rawList = Array.isArray(events) ? events : [];
  // srv5 B3 · GB2: 먼저 해당 칸의 최신 통째 삭제 완료 경계(highestFinalWipeEpoch · rawFinalWipeIndex)를 찾고,
  // 경계 이전 및 지연 도착한 구 에포크 사건을 모두 제외한 현재 에포크 사건 목록(list)에서만 가상 색인 · 메타 · 삭제 · 촉매 전이 폐포를 계산한다.
  let highestFinalWipeEpoch = 0;
  let rawFinalWipeIndex = -1;
  for (let i = 0; i < rawList.length; i++) {
    const ev = rawList[i];
    if (!ev || typeof ev !== 'object') continue;
    if (ev.subject_id && ev.subject_id !== subjectId) continue;
    if (eventCompartmentOf(ev) !== compartmentId) continue;
    if (isWipeBoundaryKind(ev.kind)) {
      const evEpoch = wipeBoundaryEpochOf(ev);
      if (!Number.isFinite(evEpoch)) continue;
      // B2 · sync6 CB1: 세대 >= 1은 지연 중복 wipe_finalized가 중간 사건을 잘라내지 않게 최초 경계(>)를 유지하고, 세대 미기재 구판(0)은 마지막 파기 헤더를 경계로 쓴다
      if (rawFinalWipeIndex < 0 || evEpoch > highestFinalWipeEpoch || (evEpoch === 0 && highestFinalWipeEpoch === 0)) {
        highestFinalWipeEpoch = evEpoch;
        rawFinalWipeIndex = i;
      }
    }
  }
  const hasFinalWipe = rawFinalWipeIndex >= 0;
  // srv8 GC2: 유한하지 않은 비정상 wipe_epoch 사건은 언제나 격리(무시)한다. 확정 파기 경계가 있으면 wipe_epoch가 누락된 구판 사건은 세대 0으로 보되,
  //   기존 계약(CA5: 파기 헤더 뒤에 새로 쓰인 세대 미기재 사건은 살아남는다)과 양립하도록 최신 파기 헤더와 같거나 이른 시각의 사건과 시각 자체가 없는 사건(srv8-r2 Q26)만 오래된 사건으로 뺀다
  const finalWipeHeaderMs = hasFinalWipe ? Date.parse(rawList[rawFinalWipeIndex]?.ts || '') : NaN;
  const isStaleEpoch = ev => {
    if (isWipeBoundaryKind(ev.kind)) return !Number.isFinite(wipeBoundaryEpochOf(ev));
    const raw = ev.wipe_epoch;
    const missing = raw === undefined || raw === null || raw === '';
    const e = eventEpochOf(ev);
    if (!Number.isFinite(e)) return true;
    if (!hasFinalWipe) return false;
    // sync9 GB3 · srv9 GC3: 세대 0 구판 헤더도 헤더 시각보다 이른 사건은 낡은 사건으로 뺀다
    if (highestFinalWipeEpoch <= 0) {
      const evMs = Date.parse(ev.ts || '');
      return e === 0 && Number.isFinite(evMs) && Number.isFinite(finalWipeHeaderMs) && evMs < finalWipeHeaderMs;
    }
    if (missing) {
      const evMs = Date.parse(ev.ts || '');
      // 시각 없는 양수 세대 헤더 뒤의 세대 미기재 사건은 안전하게 뺀다
      if (!Number.isFinite(evMs) || !Number.isFinite(finalWipeHeaderMs)) return true;
      return evMs <= finalWipeHeaderMs;
    }
    return e < highestFinalWipeEpoch;
  };
  // srv7 Carbon C2: 최신 파기 경계(rawFinalWipeIndex) 이전 rawList의 영구 아동 동결(under_14_confirmed·minor_under_14)과 본인인증 전 minor_relocked를 선스캔해 통째 삭제로 보호가 풀리지 않게 한다
  let preWipeUnder14Frozen = initialAgeStatus === 'minor_under_14';
  let preWipeMinorRelocked = false;
  // srv8 GC6: 파기 전 consent_updated로 확인된 만 14~18세 연령대도 보존해 파기 후 unknown으로 내려가 성인 자기신고를 받아들이지 않게 한다
  let preWipeMinor1418 = false;
  // sync8 Carbon B3: 파기 전 만 14세 미만 확인 대기(under_14_pending)도 파기 후 초기 상태에 승계한다
  let preWipePendingUnder14 = false;
  if (hasFinalWipe) {
    // srv8 GC4 · sync8 GB1: 파기 전 스캔에서도 현재까지 본 파기 헤더 세대(activeWipeEpoch)를 따라가, 그보다 오래된 세대의 지연 adult_verified가 보호를 풀지 못하게 한다
    let activeWipeEpoch = 0;
    let activeWipeMs = NaN;
    // srv8-r2 Q2: 보호 상태를 바꾸는 모든 사건에 같은 세대 검사를 쓴다. 세대가 적히지 않은 구판 사건은 직전 파기 헤더보다 뒤 시각일 때만 지금 세대로 본다
    const inActiveGeneration = (ev, evEpoch) => {
      const raw = ev.wipe_epoch;
      if (raw === undefined || raw === null || raw === '') return activeWipeEpoch === 0 || Date.parse(ev.ts || '') > activeWipeMs;
      return Number.isFinite(evEpoch) && evEpoch >= activeWipeEpoch;
    };
    const applyPreAge = age => {
      if (typeof age !== 'string' || !Object.hasOwn(PRE_AGE_RANK, age) || PRE_AGE_RANK[age] < PRE_AGE_RANK.minor_14_18) return;
      if (age === 'minor_under_14') preWipeUnder14Frozen = true;
      if (PRE_AGE_RANK[age] > PRE_AGE_RANK[preAge]) preAge = age;
    };
    // srv8 GC7: 같은 세대에서 이미 끝난 본인인증 성인 확인을 그 세대의 지연 중복 파기 헤더가 되돌리지 않게 세대를 기억한다
    let adultVerifiedEpoch = -Infinity;
    // sync8 Carbon B3: 파기 전 구간도 본 접기와 같은 규칙(event_deleted 반영 · 가상 색인 순서 · AGE_RANK 단조 전이 · 확인 대기 · 재잠금 · 본인인증)으로 접는다
    const PRE_AGE_RANK = { unknown: 0, adult: 1, minor_14_18: 2, minor_under_14: 3 };
    let preAge = Object.hasOwn(PRE_AGE_RANK, initialAgeStatus) ? initialAgeStatus : 'unknown';
    const preList = [];
    // sync9 GB4 · B1 · srv9 GC1: 경계 뒤에 늦게 병합된 구 세대 보호 사건도 선스캔에 넣는다
    for (let i = 0; i < rawList.length; i++) {
      const ev = rawList[i];
      if (i === rawFinalWipeIndex || !ev || typeof ev !== 'object') continue;
      if (ev.subject_id && ev.subject_id !== subjectId) continue;
      if (eventCompartmentOf(ev) !== compartmentId) continue;
      if (i > rawFinalWipeIndex && !(PRE_WIPE_PROTECTION_KINDS.has(ev.kind) && isStaleEpoch(ev)
        && (ev.kind !== 'consent_updated' || ev.payload?.age_status === 'minor_14_18' || ev.payload?.age_status === 'minor_under_14'))) continue;
      preList.push(ev);
    }
    const preDeletedIds = new Set();
    // srv8 C3: 보호·구조 사건을 겨눈 event_deleted는 파기 전 접기에서도 무시한다
    const preProtectedIds = new Set(preList.filter(ev => ev.id && PROTECTED_NON_DELETABLE_KINDS.has(ev.kind)).map(ev => ev.id));
    for (const ev of preList) {
      if (ev.kind === 'compacted_checkpoint') {
        for (const [cid, m] of Object.entries(ev.payload?.compacted_meta || {})) if (m?.class === 'dead' && m.kind === 'adult_verified') preDeletedIds.add(cid);
      }
      if (ev.kind === 'event_deleted' && ev.purged !== true && typeof ev.payload?.target_event_id === 'string' && !preProtectedIds.has(ev.payload.target_event_id)) preDeletedIds.add(ev.payload.target_event_id);
    }
    const preVIndex = resolveVirtualIndices(preList);
    const preOrder = preList.map((_, i) => i).sort((a, b) => (preVIndex[a] - preVIndex[b]) || (a - b));
    for (const i of preOrder) {
      const ev = preList[i];
      const isWipeBoundary = isWipeBoundaryKind(ev.kind);
      const evEpoch = eventEpochOf(ev);
      if (isWipeBoundary) {
        const boundaryEpoch = wipeBoundaryEpochOf(ev);
        if (!Number.isFinite(boundaryEpoch)) continue;
        const staleDuplicate = boundaryEpoch <= activeWipeEpoch && boundaryEpoch <= adultVerifiedEpoch;
        if (ev.payload?.storage_frozen_under_14 === true) preWipeUnder14Frozen = true;
        if (ev.payload?.minor_relocked === true && !staleDuplicate) preWipeMinorRelocked = true;
        if (ev.payload?.pending_under_14_confirm === true && !staleDuplicate) preWipePendingUnder14 = true;
        // srv8-r2 Q30: 앞선 파기 헤더에 적힌 미성년 연령대도 단조 규칙으로 잇는다
        if (ev.payload?.age_status === 'minor_under_14' || !staleDuplicate) applyPreAge(ev.payload?.age_status);
        if (boundaryEpoch > activeWipeEpoch) {
          activeWipeEpoch = boundaryEpoch;
          activeWipeMs = Date.parse(ev.ts || '');
        }
        continue;
      }
      // srv8 GC5: purged 처리 · 삭제된 under_14_confirmed도 건너뛰지 않고 영구 동결을 유지한다(본 접기와 같이 사건 종류만으로 충분하다)
      if (ev.kind === 'under_14_confirmed') {
        preWipeUnder14Frozen = true;
        preWipePendingUnder14 = false;
        continue;
      }
      if (!inActiveGeneration(ev, evEpoch)) continue;
      if (ev.kind === 'under_14_pending') { preWipePendingUnder14 = true; continue; }
      if (ev.kind === 'under_14_dismissed') { preWipePendingUnder14 = false; continue; }
      if (ev.purged === true || ev.payload === null || (ev.id && preDeletedIds.has(ev.id))) continue;
      const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
      if (ev.kind === 'consent_updated') {
        if (p.age_status && Object.hasOwn(PRE_AGE_RANK, p.age_status) && !preWipeUnder14Frozen) {
          const nextRank = PRE_AGE_RANK[p.age_status];
          const curRank = PRE_AGE_RANK[preAge] ?? 0;
          const canUpdateAge = preWipeMinorRelocked
            ? (nextRank > curRank && nextRank >= PRE_AGE_RANK.minor_14_18)
            : (preWipePendingUnder14
              ? (nextRank >= PRE_AGE_RANK.minor_14_18 && nextRank >= curRank)
              : (nextRank >= curRank || (curRank === PRE_AGE_RANK.adult && nextRank === PRE_AGE_RANK.unknown)));
          if (canUpdateAge) preAge = p.age_status;
        }
        if (preAge === 'minor_under_14') {
          preWipeUnder14Frozen = true;
          preWipePendingUnder14 = false;
        }
      } else if (ev.kind === 'minor_relocked') {
        if (!preWipeUnder14Frozen) preAge = 'minor_14_18';
        preWipeMinorRelocked = true;
      } else if (ev.kind === 'adult_verified') {
        // sync9 GB5 · B2 · srv9 GC8: 확인 대기 중 본인인증은 무시하고, 세대 미기재 인증은 직전 파기 헤더보다 늦으면 지금 세대로 본다
        const missingEpoch = ev.wipe_epoch === undefined || ev.wipe_epoch === null || ev.wipe_epoch === '';
        if (p.verified_by === 'identity_check' && !preWipeUnder14Frozen && !preWipePendingUnder14
          && (missingEpoch || (Number.isFinite(evEpoch) && evEpoch >= activeWipeEpoch))) {
          preAge = 'adult';
          preWipeMinorRelocked = false;
          const verifiedEpoch = missingEpoch ? activeWipeEpoch : evEpoch;
          if (verifiedEpoch > adultVerifiedEpoch) adultVerifiedEpoch = verifiedEpoch;
        }
      }
    }
    preWipeMinor1418 = preAge === 'minor_14_18';
    if (preWipeUnder14Frozen) preWipePendingUnder14 = false;
  }
  const list = [];
  for (let i = hasFinalWipe ? rawFinalWipeIndex : 0; i < rawList.length; i++) {
    const ev = rawList[i];
    if (!ev || typeof ev !== 'object') continue;
    if (ev.subject_id && ev.subject_id !== subjectId) continue;
    if (eventCompartmentOf(ev) !== compartmentId) continue;
    if (isStaleEpoch(ev)) continue;
    list.push(ev);
    // srv9 GC6: 같은 세대이고 헤더 시각보다 늦게 쓰였는데 헤더보다 앞에 동기화된 새 사건은 헤더 바로 뒤에 접는다
    //   (파기 유예 중 쓴 사건도 같은 세대 번호를 가지므로 헤더보다 이른 사건은 그대로 파기된다)
    if (i === rawFinalWipeIndex && highestFinalWipeEpoch > 0 && Number.isFinite(finalWipeHeaderMs)) {
      for (let j = 0; j < rawFinalWipeIndex; j++) {
        const early = rawList[j];
        if (!early || typeof early !== 'object' || isWipeBoundaryKind(early.kind) || early.kind === 'compacted_checkpoint') continue;
        if (early.subject_id && early.subject_id !== subjectId) continue;
        if (eventCompartmentOf(early) !== compartmentId) continue;
        if (early.wipe_epoch === undefined || early.wipe_epoch === null || early.wipe_epoch === '' || eventEpochOf(early) !== highestFinalWipeEpoch) continue;
        if (!(Date.parse(early.ts || '') > finalWipeHeaderMs)) continue;
        list.push(early);
      }
    }
  }
  const finalWipeIndex = hasFinalWipe ? 0 : -1;
  // CA13/GA15: 압축 앵커가 있으면 사건별 원래 위치(가상 색인)를 복원해 전환 복원 지점 비교가 압축 전과 같게 한다.
  const vIndex = resolveVirtualIndices(list);

  // srv8-r2 Q4: 구판 압축 메타가 보호 사건(특히 under_14_confirmed)을 dead로 적었더라도 그 원본은 계속 효력을 갖는다.
  //   삭제 요청 · 취소 쌍만은 예외로 dead를 지킨다(짝이 접힌 뒤 늦게 온 요청 하나가 파기 유예를 되살리지 않게)
  const isDeadMeta = m => m && typeof m === 'object' && m.class === 'dead'
    && (!PROTECTED_NON_DELETABLE_KINDS.has(m.kind) || m.kind === 'wipe_requested' || m.kind === 'wipe_cancelled');
  // 현재 에포크의 개별 삭제 목록 및 불변 메타 색인 파악
  const deletedIds = new Set();
  const compactedDeadIds = new Set();
  const metaById = new Map();
  const deletedApprovedProposalIds = new Set();
  // srv8 GC1: 압축 메타에 dead로 기록된 사건 ID를 먼저 모아, 같은 ID의 지연 도착 원본이 압축 메타(원래 위치 · 종류)를 덮지 못하게 한다
  for (const ev of list) {
    if (ev.kind !== 'compacted_checkpoint') continue;
    for (const [cid, m] of Object.entries(ev.payload?.compacted_meta || {})) {
      if (isDeadMeta(m)) compactedDeadIds.add(cid);
    }
  }
  // srv8 C3: 보호·구조 사건 ID(압축 메타에 남은 종류 포함)는 개별 삭제 · 톰스톤 대상에서 뺀다
  const protectedIds = new Set();
  for (const ev of list) {
    if (ev.id && PROTECTED_NON_DELETABLE_KINDS.has(ev.kind)) protectedIds.add(ev.id);
    if (ev.kind !== 'compacted_checkpoint') continue;
    for (const [cid, m] of Object.entries(ev.payload?.compacted_meta || {})) {
      if (m && typeof m === 'object' && PROTECTED_NON_DELETABLE_KINDS.has(m.kind)) protectedIds.add(cid);
    }
  }
  for (let i = 0; i < list.length; i++) {
    const ev = list[i];
    if (ev.kind === 'compacted_checkpoint') {
      // 압축으로 원장에서 빠진 사건들의 불변 메타(kind · 원래 위치 · mode · proposal_id · dead)를 투명하게 되살린다.
      for (const [cid, m] of Object.entries(ev.payload?.compacted_meta || {})) {
        if (!m || typeof m !== 'object') continue;
        if (metaById.has(cid) && !(m.class === 'dead' && metaById.get(cid)?._lateOriginal === true)) continue;
        metaById.set(cid, {
          kind: m.kind,
          index: Number.isFinite(m.index) ? m.index : vIndex[i],
          ts: m.ts,
          mode: m.mode || null,
          proposal_id: m.proposal_id || null,
        });
      }
      continue;
    }
    if (ev.id) {
      const lateOriginal = compactedDeadIds.has(ev.id);
      if (!lateOriginal || !metaById.has(ev.id)) {
        metaById.set(ev.id, {
          kind: ev.kind,
          index: vIndex[i],
          ts: ev.ts,
          mode: ev.payload?.mode || ev.ref_switch_mode || null,
          proposal_id: ev.payload?.proposal_id || ev.ref_proposal_id || null,
          ...(lateOriginal ? { _lateOriginal: true } : {}),
        });
      }
    }
    if (ev.kind === 'event_deleted' && ev.payload?.target_event_id && !protectedIds.has(ev.payload.target_event_id)) {
      deletedIds.add(ev.payload.target_event_id);
      const target = metaById.get(ev.payload.target_event_id);
      if (target?.kind === 'quarantine_approved' && target.proposal_id) {
        deletedApprovedProposalIds.add(target.proposal_id);
      }
    }
  }
  // GB10 · GA5 · CB4 · srv6 C5: 물리 파기(purged) 및 압축 dead된 quarantine_approved 복구와 옵션 A category_switched 집합 수집
  const deletedOrPurgedSwitchIds = new Set();
  for (const [eid, meta] of metaById.entries()) {
    const isDead = deletedIds.has(eid) || compactedDeadIds.has(eid);
    if (meta.kind === 'quarantine_approved' && meta.proposal_id && isDead) {
      deletedApprovedProposalIds.add(meta.proposal_id);
    }
    if (meta.kind === 'category_switched' && meta.mode !== 'B' && isDead) {
      deletedOrPurgedSwitchIds.add(eid);
    }
  }
  for (const ev of list) {
    if (!ev || typeof ev !== 'object' || !ev.id) continue;
    if (ev.subject_id && ev.subject_id !== subjectId) continue;
    if (eventCompartmentOf(ev) !== compartmentId) continue;
    if ((ev.purged === true || ev.payload === null) && ev.payload_stripped_t1 !== true) {
      if (ev.kind === 'category_switched') {
        const mode = ev.payload?.mode ?? ev.ref_switch_mode ?? metaById.get(ev.id)?.mode;
        if (mode !== 'B') deletedOrPurgedSwitchIds.add(ev.id);
      } else if (ev.kind === 'quarantine_approved') {
        const propId = ev.payload?.proposal_id ?? ev.ref_proposal_id ?? metaById.get(ev.id)?.proposal_id;
        if (propId) deletedApprovedProposalIds.add(propId);
      }
    }
  }
  const compensatedSwitchIds = new Set();

  let seqCounter = 0;
  const deterministicId = tag => `${tag}-${highestFinalWipeEpoch}-${++seqCounter}`;
  const VERSION_BUMPING_KINDS = new Set([
    'category_selected', 'category_switched', 'category_switch_cancelled',
    'core_declared', 'overlay_upserted', 'overlay_deleted',
    'safe_boundary_added', 'company_sync_mirrored',
    'persona_feedback', 'persona_locked', 'persona_slow_signal', 'honorific_set',
    'weekly_confirmed', 'weekly_rolled_back',
    'topic_blocked', 'topic_unblocked',
    'quarantine_approved', 'consent_updated', 'adult_verified', 'minor_relocked',
    'company_sync_toggled', 'under_14_confirmed',
  ]);
  const CONFIRM_SEQ_BUMPING_KINDS = new Set([
    'weekly_confirmed', 'weekly_rolled_back', 'category_switch_cancelled',
  ]);

  let persona = createInitialPersonaState({
    subjectId,
    compartmentId,
    wipeEpoch: highestFinalWipeEpoch,
    now,
    idGen: deterministicId,
  });

  const state = {
    subject_id: subjectId,
    compartment_id: compartmentId,
    trial_tier: trialTier,
    memory_version: 0,
    wipe_epoch: highestFinalWipeEpoch,
    pending_wipe: null,
    age_status: preWipeUnder14Frozen
      ? 'minor_under_14'
      : ((preWipeMinorRelocked || preWipeMinor1418) && initialAgeStatus !== 'minor_under_14' ? 'minor_14_18' : initialAgeStatus),
    minor_relocked: preWipeMinorRelocked,
    pending_under_14_confirm: preWipePendingUnder14,
    storage_frozen_under_14: preWipeUnder14Frozen,
    access_quarantined: preWipeUnder14Frozen,
    sensitive_derived_consent: false,
    destination_sensitive_consents: {},
    company_sync_enabled: false,
    universal_core: {}, // slotKey -> { slot_key, value, source, status, confidence, event_id, sensitivity_tag, updated_at, source_personal_event_id }
    domain_overlays: defaultOverlayMap(), // guideDomain -> { slotKey -> entry } (도메인당 최대 6슬롯)
    forbidden_lines: [], // L2 금지선 원문(내부 필터링 전용, 외부 브리프 비노출)
    safe_boundaries: [], // 탈민감 안전 경계(예: 하체 운동 제안 제외)
    blocked_topics: {}, // topic_path -> { topic_path, reason, event_id, blocked_at }
    cooldown_topics: {}, // topic_path -> { topic_path, until, reason, event_id }
    quarantine: [], // [{ id, slot_key, claim, evidence, source, host_id, status: 'pending'|'approved'|'rejected', warning_badge, created_at }]
    outcomes: {}, // proposal_id -> { proposal_id, adopted, edit_count, recorded_at, kind: 'external_self_report' }
    explore_predictions: {}, // question_id -> { predicted_option, ts, event_id }
    explore_history: [], // [{ question_id, framing_key, outcome, ts, event_id }]
    recent_receipts: [], // 최근 기억 영수증 목록
    honorific_event_id: null,
    tombstones: [...deletedIds],
    last_delivery_by_host: {},
    card_copied_at: null,
    // srv8 GC14: 현재 card_checkpoint_id를 마지막으로 바꾼 사건 ID(주간 확정 · 되돌리기 사건의 ref_issuer_event_id로 실어 보낸다)
    card_checkpoint_issuer_event_id: null,
    persona,
    character_envelope: characterEnvelope,
    catalyst: createEmptyCatalystState(),
  };

  // GA4 · CA6 · GB9 · GC1 · srv5 B3 · GB2: 현재 에포크 사건 목록(list)에서만 촉매 전이 폐포 씨앗과 파생 톰스톤을 계산한다(구 에포크 사건 혼입 차단)
  const cascadeSeed = new Set(deletedIds);
  for (const ev of list) {
    if (ev.id && !isWipeBoundaryKind(ev.kind)
      && (ev.purged === true || (ev.payload === null && ev.payload_stripped_t1 !== true))) {
      cascadeSeed.add(ev.id);
    }
  }
  const catalystCascade = new Set(collectCascadeCatalystEventIds(list, cascadeSeed));
  // 파생 촉매 사건과 현재 에포크의 이미 물리 파기된 사건(압축 앵커의 dead 항목 포함 — stripDeletedPayloads · compactLedgerEvents 멱등성: srv3 CB4)을 톰스톤에 일관되게 싣는다
  for (const id of catalystCascade) if (!state.tombstones.includes(id)) state.tombstones.push(id);
  for (let idx = finalWipeIndex >= 0 ? finalWipeIndex : 0; idx < list.length; idx++) {
    const ev = list[idx];
    if (!ev || typeof ev !== 'object') continue;
    if (ev.subject_id && ev.subject_id !== subjectId) continue;
    if (eventCompartmentOf(ev) !== compartmentId) continue;
    if (isStaleEpoch(ev)) continue;
    if (ev.kind === 'compacted_checkpoint' && ev.payload?.compacted_meta) {
      for (const [cid, m] of Object.entries(ev.payload.compacted_meta)) {
        if (isDeadMeta(m) && !state.tombstones.includes(cid)) state.tombstones.push(cid);
      }
      continue;
    }
    if (!ev.id || PROTECTED_NON_DELETABLE_KINDS.has(ev.kind)) continue;
    if (ev.purged === true && ev.payload_stripped_t1 !== true && !state.tombstones.includes(ev.id)) {
      state.tombstones.push(ev.id);
    }
  }
  // srv8 GC15: 승인된 외부 기억 영수증(quarantine_approved)을 지우면 대응 제안 원문 사건(quarantine_proposed)도 연쇄 파기 대상(톰스톤)에 싣는다
  if (deletedApprovedProposalIds.size) {
    for (const ev of list) {
      if (!ev || typeof ev !== 'object' || ev.kind !== 'quarantine_proposed' || !ev.id) continue;
      if (ev.subject_id && ev.subject_id !== subjectId) continue;
      if (eventCompartmentOf(ev) !== compartmentId) continue;
      const qPropId = ev.payload?.proposal_id || ev.ref_proposal_id || null;
      if (qPropId && deletedApprovedProposalIds.has(qPropId) && !state.tombstones.includes(ev.id)) state.tombstones.push(ev.id);
    }
  }
  const catalystEditRatios = [];
  const l4ByTemplate = new Map();
  const bumpL4 = (proposal, eventId, ts, amount, field) => {
    if (!proposal?.template_id) return;
    const cur = l4ByTemplate.get(proposal.template_id) || {
      template_id: proposal.template_id,
      intent_enum: proposal.intent_enum || null,
      score: 0,
      low_edit_count: 0,
      used_count: 0,
      evidence_event_ids: [],
      last_at: null,
    };
    cur.score += amount;
    cur[field] += 1;
    if (eventId && !cur.evidence_event_ids.includes(eventId)) cur.evidence_event_ids.push(eventId);
    cur.last_at = ts || cur.last_at;
    l4ByTemplate.set(proposal.template_id, cur);
  };
  // GA11: 의존 대상이 아직 접히지 않은 촉매 사건 대기열 · GA12: 같은 (proposal_id, branch_id) 보조 초안 → 정본 초안
  const parkedCatalyst = [];
  const draftAlias = new Map();
  // GA13: 현재 에포크의 제안 시각(개별 삭제로 파기된 제안 포함, proposal_id 기준 1건)
  const weeklyProposedTs = new Map();
  const resetCatalyst = () => {
    state.catalyst = createEmptyCatalystState();
    catalystEditRatios.length = 0;
    l4ByTemplate.clear();
    parkedCatalyst.length = 0;
    draftAlias.clear();
    weeklyProposedTs.clear();
  };
  const findProposal = id => state.catalyst.proposals.find(x => x.proposal_id === id) || null;
  const resolveDraft = (proposalId, draftId) => {
    const canonical = draftAlias.get(draftId) || draftId;
    return state.catalyst.active_drafts.find(d => d.draft_id === canonical && d.proposal_id === proposalId) || null;
  };
  const storedMetricOk = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  /**
   * 촉매 사건 1건을 접는다. 의존 대상(제안 · 초안)이 아직 없으면 false(미룸), 반영했거나 영구히 무시할 사건이면 true.
   * 유효 변경이 일어나면 memory_version을 올린다(CA8).
   */
  const applyCatalystEvent = (cev, p, { finalPass = false, orderIdx = Infinity } = {}) => {
    // srv6 C4 · srv6-r2 CA6 · GA3 · Carbon #4 · srv7 Carbon C4: 대기 중인 catalyst_dismissed 뒤의 초안은 그 기각보다 앞선 사용 완료·수정이 정확히 해당 draft_id를 기다릴 때만 통과시킨다
    if (!finalPass && cev.kind !== 'catalyst_proposed' && cev.kind !== 'catalyst_dismissed' && p.proposal_id) {
      const earlierDismiss = parkedCatalyst.find(item => item.orderIdx < orderIdx && item.p?.proposal_id === p.proposal_id && item.ev.kind === 'catalyst_dismissed');
      if (earlierDismiss) {
        const unlocksEarlierAction = cev.kind === 'catalyst_draft_generated'
          && typeof p.draft_id === 'string' && p.draft_id.length > 0
          && parkedCatalyst.some(item => item.orderIdx < earlierDismiss.orderIdx
            && item.p?.proposal_id === p.proposal_id
            && (item.ev.kind === 'catalyst_used' || item.ev.kind === 'catalyst_draft_edited')
            && item.p?.draft_id === p.draft_id);
        if (!unlocksEarlierAction) return false;
      }
    }
    switch (cev.kind) {
      case 'catalyst_proposed': {
        if (!p.proposal_id || !p.template_id) return true;
        if (findProposal(p.proposal_id)) return true;
        const sources = Array.isArray(p.source_event_ids) ? p.source_event_ids.filter(id => typeof id === 'string') : [];
        state.catalyst.proposals.push({
          proposal_id: p.proposal_id,
          template_id: p.template_id,
          intent_enum: p.intent_enum || null,
          title: p.title || '',
          reason_line: p.reason_line || '',
          reason_basis: Array.isArray(p.reason_basis) ? p.reason_basis.filter(x => typeof x === 'string') : (typeof p.reason_basis === 'string' ? p.reason_basis : []),
          source_event_ids: sources,
          branches: Array.isArray(p.branches) ? p.branches : [],
          estimated_time_min: Number.isFinite(Number(p.estimated_time_min)) ? Number(p.estimated_time_min) : null,
          estimated_cost_note: p.estimated_cost_note || '',
          done_criteria: p.done_criteria || '',
          status: 'proposed',
          accepted_branch_id: null,
          proposed_at: cev.ts,
          event_id: cev.id,
        });
        state.catalyst.funnel.proposed += 1;
        state.memory_version += 1;
        return true;
      }
      case 'catalyst_accepted': {
        const prop = findProposal(p.proposal_id);
        if (!prop) return !p.proposal_id;
        // GB13 · GC8 · C6 · CC3 · GB7 · srv3 GB8: 기각 · 이미 수락 집계 완료된 제안의 중복 수락은 막되, 초안 생성 · 사용 완료가 먼저 도착한 역순 병합의 최초 수락은 상태를 보존한 채 1회 인정한다
        if (prop.status === 'dismissed' || prop._accepted_recorded === true) return true;
        prop._accepted_recorded = true;
        if (prop.status === 'proposed') prop.status = 'accepted';
        prop.accepted_branch_id = prop.accepted_branch_id || p.branch_id || null;
        state.catalyst.funnel.accepted += 1;
        state.memory_version += 1;
        return true;
      }
      case 'catalyst_draft_generated': {
        const prop = findProposal(p.proposal_id);
        if (!prop) return !p.proposal_id;
        // C6: 사용 완료 · 기각된 제안에는 오프라인 중복 초안을 더 붙이지 않는다
        if (prop.status === 'dismissed' || prop.status === 'used' || !p.draft_id || typeof p.draft_text !== 'string') return true;
        if (state.catalyst.active_drafts.some(d => d.draft_id === p.draft_id) || draftAlias.has(p.draft_id)) return true;
        const branchId = p.branch_id || cev.ref_branch_id || prop.accepted_branch_id || null;
        // GA3 · GA12: 두 기기가 같은 갈래 초안을 따로 만들었으면 먼저 접힌 1개를 정본으로 두고 보조 ID는 alias_draft_ids에도 남긴다
        const twin = branchId ? state.catalyst.active_drafts.find(d => d.proposal_id === p.proposal_id && d.branch_id === branchId) : null;
        if (twin) {
          draftAlias.set(p.draft_id, twin.draft_id);
          if (!Array.isArray(twin.alias_draft_ids)) twin.alias_draft_ids = [];
          if (!twin.alias_draft_ids.includes(p.draft_id)) twin.alias_draft_ids.push(p.draft_id);
          return true;
        }
        state.catalyst.active_drafts.push({
          draft_id: p.draft_id,
          alias_draft_ids: [],
          proposal_id: p.proposal_id,
          template_id: prop.template_id,
          branch_id: branchId,
          title: p.draft_title || prop.title,
          original_text: p.draft_text,
          text: p.draft_text,
          edits: [],
          used: false,
          generated_at: cev.ts,
          event_id: cev.id,
        });
        if (prop.status === 'proposed' || prop.status === 'accepted') prop.status = 'drafted';
        state.catalyst.funnel.draft_generated += 1;
        state.memory_version += 1;
        return true;
      }
      case 'catalyst_draft_edited': {
        const draft = resolveDraft(p.proposal_id, p.draft_id);
        if (!draft) {
          const prop = findProposal(p.proposal_id);
          return !p.proposal_id || !p.draft_id || prop?.status === 'dismissed';
        }
        // GA2 · C6: 사용 완료(used)된 초안이나 제안에는 다른 기기의 뒤늦은 수정 사건이 병합돼도 확정 본문을 덮지 않는다
        const prop = findProposal(p.proposal_id);
        if (draft.used || prop?.status === 'used' || prop?.status === 'dismissed') return true;
        // CA5: 저장된 수정 거리가 있으면 그대로 쓰고(0..1 클램핑), 없을 때만 다시 계산한다
        const stored = storedMetricOk(p.edit_distance) && storedMetricOk(p.edit_ratio)
          ? { edit_distance: Math.max(0, Number(p.edit_distance)), edit_ratio: Math.min(1, Math.max(0, Number(p.edit_ratio))) }
          : null;
        let metrics;
        if (typeof p.edited_text === 'string') {
          // A4 · CA6 · GA3 · srv7 GB3: T1에서는 고위험 · 경미 컨디션(근육통) · 건강/가족 민감 원문이 든 수정본을 접지 않는다
          // srv8 C2: T2에서도 고위험 · 비밀/PII는 언제나 막고, 건강 · 가족 민감 원문은 quarantine_approved와 같은 조건(회사 칸 · 미성년/재잠금 · 비성인 가족)으로 막는다.
          //   재잠금(minor_relocked)이면 연령 상태와 무관하게 미성년 규칙('minor_14_18')으로 게이트를 돌린다
          const normEdit = p.edited_text.normalize('NFKC');
          const effectiveAgeStatus = state.minor_relocked === true && state.age_status !== 'minor_under_14' ? 'minor_14_18' : state.age_status;
          const editGate = runDeterministicGate({ text: normEdit, channel: 'in_app', ageStatus: effectiveAgeStatus });
          if (editGate.blocked_high_risk === true || SECRET_OR_PII_RE.test(normEdit)) return true;
          const editHealthRaw = HEALTH_SENSITIVE_RAW_RE.test(normEdit);
          const editFamilyRaw = FAMILY_PRIVATE_SENSITIVE_RE.test(normEdit);
          if (trialTier !== 'T2') {
            if (editGate.sensitivity_tag === 'sensitive_raw' || editHealthRaw || editFamilyRaw) return true;
          } else {
            const editMinorLocked = effectiveAgeStatus === 'minor_14_18' || effectiveAgeStatus === 'minor_under_14' || state.minor_relocked === true;
            if ((editHealthRaw || editFamilyRaw) && (compartmentId === 'company' || editMinorLocked)) return true;
            if (editFamilyRaw && state.age_status !== 'adult') return true;
          }
          metrics = stored || computeDraftEditMetrics(draft.original_text, p.edited_text);
          draft.text = p.edited_text;
        } else if (p.compressed === true && stored) {
          metrics = stored;
        } else {
          return true;
        }
        draft.edits.push({ event_id: cev.id, ts: cev.ts, edit_distance: metrics.edit_distance, edit_ratio: metrics.edit_ratio, ...(p.compressed === true ? { compressed: true } : {}) });
        if (draft.edits.length > 10) draft.edits = draft.edits.slice(-10);
        catalystEditRatios.push(metrics.edit_ratio);
        state.catalyst.funnel.edited += 1;
        state.memory_version += 1;
        if (metrics.edit_ratio <= CATALYST_L4_EDIT_RATIO_MAX) {
          bumpL4(findProposal(draft.proposal_id), cev.id, cev.ts, 1, 'low_edit_count');
        }
        return true;
      }
      case 'catalyst_used': {
        if (p.human_confirmed !== true) return true;
        const prop = findProposal(p.proposal_id);
        const draft = resolveDraft(p.proposal_id, p.draft_id);
        if (!draft || !prop) return !p.proposal_id || !p.draft_id || prop?.status === 'dismissed';
        if (draft.used || prop.status === 'used' || prop.status === 'dismissed') return true;
        draft.used = true;
        draft.used_at = cev.ts;
        prop.status = 'used';
        state.catalyst.funnel.used += 1;
        state.memory_version += 1;
        bumpL4(prop, cev.id, cev.ts, 2, 'used_count');
        return true;
      }
      case 'catalyst_dismissed': {
        const prop = findProposal(p.proposal_id);
        if (!prop) return !p.proposal_id;
        if (prop.status === 'used' || prop.status === 'dismissed') return true;
        // srv5 GC4 · srv6 GC6: 같은 제안에 자기보다 먼저 도착해 초안을 기다리는 catalyst_used · catalyst_draft_edited만 기다려 원장 순서를 지킨다
        if (!finalPass && parkedCatalyst.some(item => item.orderIdx < orderIdx && item.p?.proposal_id === p.proposal_id && (item.ev.kind === 'catalyst_used' || item.ev.kind === 'catalyst_draft_edited'))) {
          return false;
        }
        prop.status = 'dismissed';
        prop.dismissed_at = cev.ts;
        // A6: 기각된 제안의 초안은 즉시 활성 목록에서 뺀다
        state.catalyst.active_drafts = state.catalyst.active_drafts.filter(d => d.proposal_id !== p.proposal_id);
        state.catalyst.funnel.dismissed += 1;
        state.memory_version += 1;
        return true;
      }
      default:
        return true;
    }
  };
  const drainParkedCatalyst = () => {
    let progressed = true;
    while (progressed && parkedCatalyst.length) {
      parkedCatalyst.sort((a, b) => a.orderIdx - b.orderIdx);
      progressed = false;
      for (let k = 0; k < parkedCatalyst.length; k++) {
        const item = parkedCatalyst[k];
        if (applyCatalystEvent(item.ev, item.p, { orderIdx: item.orderIdx })) {
          parkedCatalyst.splice(k, 1);
          progressed = true;
          // srv4 GB4: 선행 대기 사건의 의존성이 막 풀렸을 수 있으므로 매번 k = 0부터 다시 훑어 원장 순서를 엄격히 보존한다
          break;
        }
      }
    }
  };

  // finalWipeIndex 이후 사건부터 순차 접기
  const cancelCheckpoints = Array.isArray(compactedCancelCheckpoints)
    ? compactedCancelCheckpoints.filter(cp => cp && typeof cp === 'object' && typeof cp.card_checkpoint_id === 'string' && cp.card_checkpoint_id)
    : [];
  const appliedCancelCp = new Set();
  const knownEventIdsInEpoch = new Set();
  for (let idx = finalWipeIndex >= 0 ? finalWipeIndex : 0; idx < list.length; idx++) {
    const ev = list[idx];
    if (!ev || typeof ev !== 'object') continue;
    if (ev.subject_id && ev.subject_id !== subjectId) continue;
    if (eventCompartmentOf(ev) !== compartmentId) continue;
    if (isStaleEpoch(ev)) continue;
    if (ev.id) knownEventIdsInEpoch.add(ev.id);
    if (ev.kind === 'compacted_checkpoint' && ev.payload?.compacted_meta) {
      for (const cid of Object.keys(ev.payload.compacted_meta)) knownEventIdsInEpoch.add(cid);
    }
  }
  // srv8-r2 · sync8-r2: 취소가 끝난 wipe_id. 같은 요청이 늦게 다시 와도 유예를 되살리지 않고, 확정되지 않은 세대의 새 요청은 막지 않는다
  const cancelledWipeIdsSet = new Set();
  const applyCancelCp = cp => {
    if (appliedCancelCp.has(cp)) return;
    if (Number(cp.wipe_epoch ?? 0) !== highestFinalWipeEpoch) return;
    if (cp.confirm_seq !== undefined && Number(cp.confirm_seq) !== state.persona.confirm_seq) return;
    appliedCancelCp.add(cp);
    // sync9 GB8: 압축된 취소의 wipe_id도 취소 완료로 되살린다
    const cpWipeId = normWipeId(cp.wipe_id);
    if (cpWipeId) cancelledWipeIdsSet.add(cpWipeId);
    // GB9 · sync7 GB5: 압축된 취소 쌍이 올렸던 미확정 wipe_epoch(target_wipe_epoch)와 전환 복원 지점 무효화를 목표 에포크 동일 여부와 무관하게 복원한다
    const cpTargetEpoch = Number(cp.target_wipe_epoch);
    if (Number.isFinite(cpTargetEpoch) && cpTargetEpoch > state.wipe_epoch) {
      state.wipe_epoch = cpTargetEpoch;
      state.persona.wipe_epoch = cpTargetEpoch;
      if (state.persona.last_confirmed_checkpoint) state.persona.last_confirmed_checkpoint.wipe_epoch = cpTargetEpoch;
    }
    if (state.persona.pre_switch_checkpoint) state.persona.pre_switch_checkpoint.valid = false;
    state.persona.card_checkpoint_id = cp.card_checkpoint_id;
    if (state.persona.last_confirmed_checkpoint) {
      state.persona.last_confirmed_checkpoint.card_checkpoint_id = cp.card_checkpoint_id;
    }
  };
  const applyCancelAfter = evId => {
    if (!cancelCheckpoints.length) return;
    for (const cp of cancelCheckpoints) {
      if ((evId === null && !cp.after_event_id) || (evId !== null && cp.after_event_id === evId)) {
        applyCancelCp(cp);
      }
    }
  };
  // GA6 · GB10: 앵커 사건이 원장에서 완전히 사라진 압축 취소 체크포인트는 그 시각(ts) 직전 위치에 맞춰 적용한다
  const applyUnanchoredBeforeTs = evTs => {
    if (!cancelCheckpoints.length) return;
    const evMs = Date.parse(evTs || '');
    if (!Number.isFinite(evMs)) return;
    for (const cp of cancelCheckpoints) {
      if (appliedCancelCp.has(cp) || !cp.after_event_id || knownEventIdsInEpoch.has(cp.after_event_id)) continue;
      const cpMs = Date.parse(cp.ts || '');
      if (Number.isFinite(cpMs) && cpMs <= evMs) applyCancelCp(cp);
    }
  };
  // A7: 파기 이력이 없는 칸(finalWipeIndex < 0)만 루프 진입 전 after_event_id === null 체크포인트를 적용하고,
  // 파기 헤더가 있는 칸은 wipe_header 초기화 직후 적용해 초기화에 덮어쓰이지 않게 한다
  if (finalWipeIndex < 0) applyCancelAfter(null);

  const startIdx = finalWipeIndex >= 0 ? finalWipeIndex : 0;
  // srv8 GC7: 이번 재생에서 본인인증 성인 확인(identity_check)이 끝난 세대
  let adultVerifiedAtEpoch = -Infinity;
  let lastFoldedEventId = null;
  let lastReissueTsMs = -Infinity;
  // srv4 Carbon B2: 같은 세대 오프라인 복수 wipe_requested를 wipe_id별로 추적해 한쪽 취소로 미취소 유예가 풀리지 않게 한다
  const activePendingWipes = [];
  // srv4 GB3: 압축 앵커에 흡수된 사건의 가상 색인(m.index)에 맞춰 취소 체크포인트를 원래 순서대로 발동한다
  const pendingCancelByVIdx = [];
  let pendingCancelOrder = 0;
  const flushPendingCancelsBefore = nextVIdx => {
    if (!pendingCancelByVIdx.length) return;
    pendingCancelByVIdx.sort((a, b) => a.targetVIdx - b.targetVIdx || a.order - b.order);
    while (pendingCancelByVIdx.length && pendingCancelByVIdx[0].targetVIdx < nextVIdx) {
      const item = pendingCancelByVIdx.shift();
      applyCancelAfter(item.cid);
    }
  };

  // srv6 GC4: 꼬리 스캔으로 과거 가상 색인을 부여받은 오프라인 병합 사건이 앞선 색인의 취소 체크포인트보다 먼저 재생되도록 가상 색인 순으로 정렬한다
  const replayIndices = [];
  for (let idx = startIdx; idx < list.length; idx++) replayIndices.push(idx);
  if (hasFinalWipe && replayIndices.length > 1) {
    const rest = replayIndices.slice(1).sort((a, b) => (vIndex[a] - vIndex[b]) || (a - b));
    replayIndices.splice(1, rest.length, ...rest);
  } else {
    replayIndices.sort((a, b) => (vIndex[a] - vIndex[b]) || (a - b));
  }
  let catalystOrderSeq = 0;
  // srv8 GC14: 재생 중 어느 사건이 card_checkpoint_id를 바꿨는지 추적한다(체크포인트 ID 문자열을 거꾸로 해석하지 않고 발급 사건을 안다)
  const checkpointIssuerById = new Map();
  let issuerPrevCkpt = state.persona?.card_checkpoint_id ?? null;
  let issuerPrevEvId = null;
  const noteCheckpointIssuer = evId => {
    const cur = state.persona?.card_checkpoint_id ?? null;
    if (cur === issuerPrevCkpt) return;
    if (cur && evId) checkpointIssuerById.set(cur, evId);
    state.card_checkpoint_issuer_event_id = evId || null;
    issuerPrevCkpt = cur;
  };

  for (const i of replayIndices) {
    noteCheckpointIssuer(issuerPrevEvId);
    issuerPrevEvId = null;
    if (lastFoldedEventId !== null) {
      applyCancelAfter(lastFoldedEventId);
      lastFoldedEventId = null;
    }
    noteCheckpointIssuer(null);
    const ev = list[i];
    if (ev && typeof ev === 'object' && typeof ev.id === 'string') issuerPrevEvId = ev.id;
    if (!ev || typeof ev !== 'object') continue;
    if (ev.subject_id && ev.subject_id !== subjectId) continue;
    if (eventCompartmentOf(ev) !== compartmentId) continue;
    // GB2 · srv4 GB2: 확정 파기(highestFinalWipeEpoch) 이후 배열에 뒤늦게 끼어든 이전 에포크(구 에포크 compacted_checkpoint 포함) 사건은 절대 재생하지 않는다
    if (isStaleEpoch(ev)) continue;

    // sync6 C5: wipe_header · wipe_finalized는 취소 체크포인트 소모 전에 먼저 처리해 비고정 취소 체크포인트가 초기화로 덮어쓰이지 않게 한다
    if (isWipeBoundaryKind(ev.kind)) {
      if (ev.id) lastFoldedEventId = ev.id;
      const evEpoch = wipeBoundaryEpochOf(ev);
      if (ev.payload?.storage_frozen_under_14 || ev.payload?.age_status === 'minor_under_14') {
        // C1: 만 14세 미만 동결 파기 헤더는 연령 · 격리 · 민감 동의 차단을 모두 함께 복원한다
        state.storage_frozen_under_14 = true;
        state.age_status = 'minor_under_14';
        state.access_quarantined = true;
        state.sensitive_derived_consent = false;
        state.destination_sensitive_consents = {};
      }
      // srv8 GC7: 같은 세대(또는 그 이전)의 지연 중복 파기 헤더는 그 세대에서 이미 끝난 본인인증 성인 확인(identity_check)을 되돌리지 않는다(영구 만 14세 미만 동결은 위에서 계속 보존)
      const staleDuplicateHeader = i !== startIdx && evEpoch <= state.wipe_epoch;
      const adultAlreadyVerifiedInGen = staleDuplicateHeader && adultVerifiedAtEpoch >= evEpoch && !state.storage_frozen_under_14;
      if (ev.payload?.minor_relocked && !adultAlreadyVerifiedInGen) {
        state.minor_relocked = true;
        if (state.age_status !== 'minor_under_14') state.age_status = 'minor_14_18';
        state.sensitive_derived_consent = false;
        state.destination_sensitive_consents = {};
        // sync9 GB6: 늦은 같은 세대 헤더가 전한 재잠금도 minor_relocked 사건과 똑같이 관계 학습을 격리한다
        isolateMinorRelationData();
      }
      // srv8-r2 Q30: 헤더에 적힌 만 14~18세 연령대는 단조 규칙으로 복원한다(더 강한 보호를 낮추지 않고, 같은 세대에서 끝난 본인인증을 되돌리지 않는다)
      if (ev.payload?.age_status === 'minor_14_18' && !adultAlreadyVerifiedInGen && state.age_status !== 'minor_under_14') {
        state.age_status = 'minor_14_18';
        state.sensitive_derived_consent = false;
        state.destination_sensitive_consents = {};
      }
      // B2: 현재 에포크 경계(startIdx)이거나 더 높은 세대 파기일 때만 성격·촉매·유예 상태를 초기화하고, 지연 도착한 이전/중복 세대 파기 사건은 현재 에포크 상태를 덮어쓰지 않는다
      if (i !== startIdx && evEpoch <= state.wipe_epoch) {
        continue;
      }
      state.wipe_epoch = Math.max(state.wipe_epoch, evEpoch);
      // srv9 GC1: 헤더에 적힌 만 14세 미만 확인 대기를 이어 간다
      if (ev.payload?.pending_under_14_confirm === true && !state.storage_frozen_under_14) state.pending_under_14_confirm = true;
      state.pending_wipe = null;
      activePendingWipes.length = 0;
      pendingCancelByVIdx.length = 0;
      resetCatalyst();
      state.persona = createInitialPersonaState({
        subjectId,
        compartmentId,
        wipeEpoch: state.wipe_epoch,
        now: ev.ts || now,
        idGen: deterministicId,
      });
      // A7: 파기 헤더 초기화 직후 after_event_id가 비어 있는 현재 에포크 취소 체크포인트를 복원한다
      applyCancelAfter(null);
      continue;
    }

    // srv8 GC1: 압축 메타에 이미 dead로 기록된 사건의 지연 도착 원본은 본문 · memory_version 증가분(압축 앵커가 이미 복원)을 모두 무시한다
    if (ev.id && ev.kind !== 'compacted_checkpoint' && compactedDeadIds.has(ev.id)) continue;

    flushPendingCancelsBefore(vIndex[i]);
    applyUnanchoredBeforeTs(ev.ts);
    noteCheckpointIssuer(null);
    if (ev.id) lastFoldedEventId = ev.id;

    // GA13: 현재 에포크의 제안은 개별 삭제로 파기됐어도 주간 상한 집계에 남긴다(통째 삭제 · 만 14세 미만 파기에서만 초기화)
    // srv9 GD10: 만 14세 미만 동결 · 확인 대기 · 삭제 유예 관문에 막혀 무시되는 제안은 집계하지 않는다
    if (ev.kind === 'catalyst_proposed' && !(state.storage_frozen_under_14 || state.pending_under_14_confirm || activePendingWipes.length > 0)) {
      const key = ev.payload?.proposal_id || ev.ref_proposal_id || ev.id;
      if (key && !weeklyProposedTs.has(key)) weeklyProposedTs.set(key, ev.ts);
    }

    if (ev.kind === 'compacted_checkpoint') {
      // 압축된 (삭제 대상) 판 번호 증가분은 순서와 무관한 합이므로 앵커에서 한 번에 복원한다.
      const bumps = Number(ev.payload?.memory_version_bumps);
      if (Number.isSafeInteger(bumps) && bumps > 0) state.memory_version += bumps;
      // A2 · GA6 · GA7 · srv4 GB3: 압축 앵커에 흡수된 파기 catalyst_proposed의 시각을 복원하고, 흡수된 after_event_id의 취소 체크포인트는 원래 가상 색인 위치에 맞춰 예약한다
      for (const [cid, m] of Object.entries(ev.payload?.compacted_meta || {})) {
        if (cancelCheckpoints.some(cp => cp.after_event_id === cid)) {
          if (m && typeof m === 'object' && Number.isFinite(m.index)) {
            pendingCancelByVIdx.push({ targetVIdx: m.index, cid, order: ++pendingCancelOrder });
          } else {
            applyCancelAfter(cid);
          }
        }
        if (m && typeof m === 'object' && m.kind === 'catalyst_proposed' && typeof m.ts === 'string') {
          const key = m.proposal_id || cid;
          if (key && !weeklyProposedTs.has(key)) weeklyProposedTs.set(key, m.ts);
        }
      }
      continue;
    }

    // sync3 Carbon A5 · srv5 GA9: daily_social 기여 제거 시 전역 피드백 p_core_shift · raw_p_core_step을 형제 도메인(없으면 p_core_shift_only)으로 이관해 삭제 원복을 보존한다
    function filterDailySocialPreservingPCore(list) {
      const kept = [];
      const orphaned = new Map();
      const orphanedRaw = new Map();
      for (const c of Array.isArray(list) ? list : []) {
        if (c && c.domain_id === 'daily_social') {
          if (c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id) {
            const k = `${c.event_id}:${c.axis}`;
            if (typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
              orphaned.set(k, (orphaned.get(k) || 0) + c.p_core_shift);
            }
            if (typeof c.raw_p_core_step === 'number' && c.raw_p_core_step !== 0 && !orphanedRaw.has(k)) {
              orphanedRaw.set(k, c.raw_p_core_step);
            }
          }
        } else if (c) {
          // sync6 CC4: 공유 참조 변이를 막기 위해 기여 객체를 복사한다
          kept.push({ ...c });
        }
      }
      if (orphaned.size || orphanedRaw.size) {
        const keys = new Set([...orphaned.keys(), ...orphanedRaw.keys()]);
        for (const c of kept) {
          if (c.kind === 'directional_feedback' && c.event_id) {
            const k = `${c.event_id}:${c.axis}`;
            if (keys.has(k)) {
              if (orphaned.has(k)) {
                c.p_core_shift = Math.round(((c.p_core_shift || 0) + orphaned.get(k)) * 10000) / 10000;
                orphaned.delete(k);
              }
              if (orphanedRaw.has(k) && typeof c.raw_p_core_step !== 'number') {
                c.raw_p_core_step = orphanedRaw.get(k);
                orphanedRaw.delete(k);
              }
              keys.delete(k);
            }
          }
        }
        for (const k of keys) {
          const shift = orphaned.get(k) || 0;
          const rawStep = orphanedRaw.get(k) || 0;
          if (Math.abs(shift) > 1e-9 || Math.abs(rawStep) > 1e-9) {
            const idx = k.lastIndexOf(':');
            kept.push({
              event_id: k.slice(0, idx),
              domain_id: null,
              axis: k.slice(idx + 1),
              delta: 0,
              kind: 'p_core_shift_only',
              scope: 'global',
              p_core_shift: Math.round(shift * 10000) / 10000,
              ...(rawStep !== 0 ? { raw_p_core_step: rawStep } : {}),
              preserve_domain_base: true,
            });
          }
        }
      }
      return kept;
    }
    function isolateMinorRelationData() {
      state.domain_overlays.relation_values = {};
      // srv9 GD2: 가족 사생활 원문(sensitive_raw 꼬리표 · 가족 민감 표현)을 담은 기본 기억도 함께 비운다
      for (const [k, entry] of Object.entries(state.universal_core || {})) {
        if (entry?.sensitivity_tag === 'sensitive_raw' || FAMILY_PRIVATE_SENSITIVE_RE.test(String(entry?.value ?? '').normalize('NFKC'))) delete state.universal_core[k];
      }
      const zeroSocial = Object.fromEntries(Object.keys(state.persona.deltas.daily_social).map(a => [a, 0]));
      state.persona.deltas.daily_social = { ...zeroSocial };
      if (state.persona.auto_deltas?.daily_social) state.persona.auto_deltas.daily_social = { ...zeroSocial };
      // sync5 GA2: 미성년 격리 시 관계 학습이 올린 domain_interactions.daily_social도 현재 상태와 모든 체크포인트에서 0으로 되돌려 응답 톤 잔류를 막는다
      if (state.persona.domain_interactions) state.persona.domain_interactions.daily_social = 0;
      for (const k of Object.keys(state.persona.pending_signals || {})) {
        if (k.startsWith('daily_social:')) delete state.persona.pending_signals[k];
      }
      state.persona.delta_contributions = filterDailySocialPreservingPCore(state.persona.delta_contributions);
      if (Array.isArray(state.persona.pre_switch_checkpoint?.previous_contributions)) {
        state.persona.pre_switch_checkpoint.previous_contributions = filterDailySocialPreservingPCore(state.persona.pre_switch_checkpoint.previous_contributions);
      }
      if (state.persona.pre_switch_checkpoint?.previous_deltas?.daily_social) {
        state.persona.pre_switch_checkpoint.previous_deltas.daily_social = { ...zeroSocial };
      }
      if (state.persona.pre_switch_checkpoint?.previous_auto_deltas?.daily_social) {
        state.persona.pre_switch_checkpoint.previous_auto_deltas.daily_social = { ...zeroSocial };
      }
      if (state.persona.pre_switch_checkpoint?.previous_domain_interactions) {
        state.persona.pre_switch_checkpoint.previous_domain_interactions.daily_social = 0;
      }
      if (state.persona.pre_switch_checkpoint?.previous_last_confirmed_checkpoint?.deltas?.daily_social) {
        state.persona.pre_switch_checkpoint.previous_last_confirmed_checkpoint.deltas.daily_social = { ...zeroSocial };
      }
      if (state.persona.pre_switch_checkpoint?.previous_last_confirmed_checkpoint?.auto_deltas?.daily_social) {
        state.persona.pre_switch_checkpoint.previous_last_confirmed_checkpoint.auto_deltas.daily_social = { ...zeroSocial };
      }
      if (state.persona.pre_switch_checkpoint?.previous_last_confirmed_checkpoint?.domain_interactions) {
        state.persona.pre_switch_checkpoint.previous_last_confirmed_checkpoint.domain_interactions.daily_social = 0;
      }
      if (state.persona.last_confirmed_checkpoint?.deltas?.daily_social) {
        state.persona.last_confirmed_checkpoint.deltas.daily_social = { ...zeroSocial };
      }
      if (state.persona.last_confirmed_checkpoint?.auto_deltas?.daily_social) {
        state.persona.last_confirmed_checkpoint.auto_deltas.daily_social = { ...zeroSocial };
      }
      if (state.persona.last_confirmed_checkpoint?.domain_interactions) {
        state.persona.last_confirmed_checkpoint.domain_interactions.daily_social = 0;
      }
      // sync9 GB7: daily_social 단방향 가드(현재 · 전환 복원 지점)도 풀어 0.55 하한이 남거나 전환 취소로 되살아나지 않게 한다
      for (const g of [state.persona.guards, state.persona.pre_switch_checkpoint?.previous_guards]) {
        if (g?.floor?.daily_social) g.floor.daily_social = Object.fromEntries(Object.keys(g.floor.daily_social).map(a => [a, 0]));
        if (g?.ceil?.daily_social) g.ceil.daily_social = Object.fromEntries(Object.keys(g.ceil.daily_social).map(a => [a, 1]));
      }
    }

    if (ev.kind === 'under_14_confirmed') {
      // B1 · CB3: 만 14세 미만 확정 시 목적지 민감 동의와 관계 영역을 즉시 격리하고, purge: true일 때는 차단/탐색/성과/배달/유예 이력까지 전부 비운다
      state.age_status = 'minor_under_14';
      state.pending_under_14_confirm = false;
      state.storage_frozen_under_14 = true;
      state.access_quarantined = true;
      state.company_sync_enabled = false;
      state.sensitive_derived_consent = false;
      state.destination_sensitive_consents = {};
      state.memory_version += 1;
      if (ev.payload?.purge === true) {
        state.wipe_epoch += 1;
        state.pending_wipe = null;
        activePendingWipes.length = 0;
        state.universal_core = {};
        state.domain_overlays = defaultOverlayMap();
        state.forbidden_lines = [];
        state.safe_boundaries = [];
        state.blocked_topics = {};
        state.cooldown_topics = {};
        state.explore_predictions = {};
        state.explore_history = [];
        state.outcomes = {};
        state.quarantine = [];
        state.recent_receipts = [];
        state.honorific_event_id = null;
        state.last_delivery_by_host = {};
        state.card_copied_at = null;
        resetCatalyst();
        state.persona = createInitialPersonaState({
          subjectId,
          compartmentId,
          wipeEpoch: state.wipe_epoch,
          now: ev.ts || now,
          idGen: deterministicId,
        });
      } else {
        isolateMinorRelationData();
      }
      continue;
    }

    if (ev.kind === 'under_14_pending') {
      state.pending_under_14_confirm = true;
      continue;
    }

    if (ev.kind === 'under_14_dismissed') {
      state.pending_under_14_confirm = false;
      continue;
    }

    if (ev.kind === 'wipe_requested') {
      // GB2 · srv3 GB1 · srv4 Carbon B2: 두 기기가 같은 세대에서 오프라인으로 삭제를 요청해 병합된 경우 같은 target_wipe_epoch를 이중 증가시키지 않고, wipe_id별로 활성 유예를 모두 추적한다
      const rawReqEpoch = ev.payload?.target_wipe_epoch;
      const reqEpoch = rawReqEpoch !== null && rawReqEpoch !== undefined && rawReqEpoch !== '' ? Number(rawReqEpoch) : NaN;
      const explicitReq = Number.isFinite(reqEpoch) && reqEpoch > 0;
      const reqWipeId = normWipeId(ev.payload?.wipe_id);
      if (reqWipeId && cancelledWipeIdsSet.has(reqWipeId)) continue;
      // srv8 GC11 · sync8-r2: 명시적 target_wipe_epoch가 현재 세대 이하이면 오래된 요청이다. 단 확정 파기 세대보다 높은 목표라면
      //   같은 세대에 활성 유예가 있는 동시 요청이거나, 앞 요청이 취소된 뒤의 새 wipe_id 요청은 같은 세대로 추적한다. 그 밖(이미 확정된 세대)은 무시한다
      if (explicitReq && reqEpoch <= state.wipe_epoch) {
        const sameGenActive = reqEpoch === state.wipe_epoch && activePendingWipes.some(w => w.target_wipe_epoch === reqEpoch);
        if (reqEpoch <= highestFinalWipeEpoch || (!sameGenActive && !reqWipeId)) continue;
      }
      const nextEpoch = explicitReq ? Math.max(state.wipe_epoch, reqEpoch) : state.wipe_epoch + 1;
      state.wipe_epoch = nextEpoch;
      state.persona.wipe_epoch = nextEpoch;
      if (state.persona.last_confirmed_checkpoint) state.persona.last_confirmed_checkpoint.wipe_epoch = nextEpoch;
      if (state.persona.pre_switch_checkpoint) state.persona.pre_switch_checkpoint.valid = false;
      const entry = {
        started_at: ev.ts,
        // srv9 GD5: finalize_at이 없거나 잘못되면 요청 시각 + 30초를 기본 유예로 쓴다
        finalize_at: Number.isFinite(Date.parse(ev.payload?.finalize_at)) ? ev.payload.finalize_at
          : (Number.isFinite(Date.parse(ev.ts)) ? new Date(Date.parse(ev.ts) + 30_000).toISOString() : ev.ts),
        target_wipe_epoch: nextEpoch,
        wipe_epoch: Number(ev.wipe_epoch) || 0,
        wipe_id: typeof ev.payload?.wipe_id === 'string' && ev.payload.wipe_id ? ev.payload.wipe_id : null,
      };
      const entryWipeKey = reqWipeId;
      const dupIdx = entryWipeKey ? activePendingWipes.findIndex(w => normWipeId(w.wipe_id) === entryWipeKey) : -1;
      if (dupIdx >= 0) activePendingWipes[dupIdx] = entry;
      else activePendingWipes.push(entry);
      state.pending_wipe = activePendingWipes[activePendingWipes.length - 1];
      continue;
    }

    // D1/GD5: 현재 사건의 고유 ID에 고정된 idGen을 사용해 앞선 사건 삭제가 뒤 사건의 switch_id·ckpt_id를 밀지 못하게 함!
    const evIdGen = tag => `${tag}-${highestFinalWipeEpoch}-${ev.id || vIndex[i]}`;

    if (ev.kind === 'wipe_cancelled') {
      // A8 · srv4 Carbon B2 · sync2-r2 GA2 · GA18: 활성 유예가 있으면 일치하는 요청만 해제하고, 5,000건 상한으로 대응 wipe_requested만 잘려나간 구판 원장의 합법적 wipe_cancelled도 체크포인트 재발급을 복원해 기존 주간 확정 CAS를 보존한다
      const cancelWipeId = normWipeId(ev.payload?.wipe_id);
      // sync9 GB9 · B3: 이미 취소된 wipe_id의 중복 취소는 고아 취소 복원 분기를 타지 않고 무시한다
      if (cancelWipeId && cancelledWipeIdsSet.has(cancelWipeId)) continue;
      if (cancelWipeId) cancelledWipeIdsSet.add(cancelWipeId);
      const rawTargetEpoch = ev.payload?.target_wipe_epoch;
      const cancelTargetEpoch = rawTargetEpoch !== null && rawTargetEpoch !== undefined && rawTargetEpoch !== '' && Number.isFinite(Number(rawTargetEpoch)) ? Number(rawTargetEpoch) : null;
      const rawEvEpoch = ev.wipe_epoch;
      const cancelEpoch = rawEvEpoch !== null && rawEvEpoch !== undefined && rawEvEpoch !== '' && Number.isFinite(Number(rawEvEpoch)) ? Number(rawEvEpoch) : null;
      if (!activePendingWipes.length) {
        const staleOrphan = (cancelTargetEpoch !== null && cancelTargetEpoch <= highestFinalWipeEpoch)
          || (cancelTargetEpoch === null && cancelEpoch !== null && cancelEpoch < highestFinalWipeEpoch);
        if (!staleOrphan && (cancelWipeId || cancelTargetEpoch !== null || ev.payload?.source === 'phase3' || list.some(x => x && x.kind === 'compacted_checkpoint'))) {
          // srv8 GC12 · sync8 GB5: 5,000건 압축으로 대응 wipe_requested만 잘린 단독 취소는 그 요청이 올렸던 미확정 세대(target_wipe_epoch)를
          //   state · persona · 마지막 확정 체크포인트에 함께 복원하고 전환 복원 지점을 무효화한다(요청이 남아 있던 원장과 같은 상태)
          if (cancelTargetEpoch !== null && Number.isSafeInteger(cancelTargetEpoch) && cancelTargetEpoch > highestFinalWipeEpoch) {
            if (cancelTargetEpoch > state.wipe_epoch) {
              state.wipe_epoch = cancelTargetEpoch;
              state.persona.wipe_epoch = cancelTargetEpoch;
              if (state.persona.last_confirmed_checkpoint) state.persona.last_confirmed_checkpoint.wipe_epoch = cancelTargetEpoch;
            }
            if (state.persona.pre_switch_checkpoint) state.persona.pre_switch_checkpoint.valid = false;
          }
          const reissued = evIdGen('ckpt');
          state.persona.card_checkpoint_id = reissued;
          if (state.persona.last_confirmed_checkpoint) {
            state.persona.last_confirmed_checkpoint.card_checkpoint_id = reissued;
          }
          const evMs = Date.parse(ev.ts || '');
          if (Number.isFinite(evMs)) lastReissueTsMs = Math.max(lastReissueTsMs, evMs);
        }
        continue;
      }
      // GB3 · srv3 GB1 · sync3 Carbon A4: null/빈 문자열이 Number(null)=0으로 오해되지 않게 먼저 걸러낸다
      let matchIdx = -1;
      if (cancelWipeId) {
        // srv8 GC13 · sync8 GB6: wipe_id는 소문자로 맞춰 비교하고, 구판 wipe_id 없는 유예로 폴백할 때는 세대가 정확히 같은(cancelTargetEpoch === target_wipe_epoch) 요청만 취소한다
        matchIdx = activePendingWipes.findIndex(w => normWipeId(w.wipe_id) === cancelWipeId);
        if (matchIdx < 0 && cancelTargetEpoch !== null) {
          matchIdx = activePendingWipes.findIndex(w => !w.wipe_id && cancelTargetEpoch === w.target_wipe_epoch);
        }
      } else {
        // srv5 GC1: wipe_id 없는 구판 취소 사건은 wipe_id 없는 구판 유예(!w.wipe_id)만 해제해 타 기기의 고유 wipe_id 유예를 오해제하지 않는다
        for (let wIdx = activePendingWipes.length - 1; wIdx >= 0; wIdx--) {
          const w = activePendingWipes[wIdx];
          if (w.wipe_id) continue;
          // srv8 GC13: 세대를 밝힌 구판 취소는 정확히 같은 세대의 구판 유예만 취소한다
          const targetEpochStale = cancelTargetEpoch !== null && cancelTargetEpoch !== w.target_wipe_epoch;
          const epochStale = cancelTargetEpoch === null && cancelEpoch !== null && cancelEpoch < w.wipe_epoch;
          if (!targetEpochStale && !epochStale) { matchIdx = wIdx; break; }
        }
      }
      if (matchIdx < 0) continue;
      // srv9 GD6: 유예 기한이 지난 뒤 도착한 취소는 유예를 풀지 않는다
      const matchFinalizeMs = Date.parse(activePendingWipes[matchIdx].finalize_at);
      if (Number.isFinite(matchFinalizeMs) && Date.parse(ev.ts) > matchFinalizeMs) continue;
      activePendingWipes.splice(matchIdx, 1);
      state.pending_wipe = activePendingWipes.length ? activePendingWipes[activePendingWipes.length - 1] : null;
      const reissued = evIdGen('ckpt');
      state.persona.card_checkpoint_id = reissued;
      if (state.persona.last_confirmed_checkpoint) {
        state.persona.last_confirmed_checkpoint.card_checkpoint_id = reissued;
      }
      const evMs = Date.parse(ev.ts || '');
      if (Number.isFinite(evMs)) lastReissueTsMs = Math.max(lastReissueTsMs, evMs);
      continue;
    }

    // 개별 삭제 사건은 항상 반영(memory_version +1, confirm_seq 유지)
    if (ev.kind === 'event_deleted') {
      const targetId = ev.payload?.target_event_id;
      state.memory_version += 1;
      if (targetId) {
        // GA6: 삭제 대상이 압축 취소 체크포인트의 앵커였다면 삭제 재발급보다 먼저 그 취소 체크포인트를 소비해 최신 삭제 재발급이 덮어쓰이지 않게 한다
        applyCancelAfter(targetId);
        const res = invalidatePersonaForDeletedEvent(state.persona, { deletedEventId: targetId, idGen: evIdGen });
        state.persona = res.state;
        // 리플레이 시 삭제 대상 본문은 이미 건너뛰었으므로 불변 메타의 kind로 성격 관련 삭제 여부를 함께 판별해 card_checkpoint_id 재발급
        // GC14: 일반 core_declared 삭제는 성격 전환 복원 지점(pre_switch_checkpoint)을 무효화하지 않는다!
        const targetMeta = metaById.get(targetId);
        const personaRelatedKinds = new Set(['persona_feedback', 'persona_slow_signal', 'category_selected', 'weekly_confirmed', 'persona_locked', 'weekly_rolled_back']);
        let didReissue = res.cardReissued === true;
        if (!res.cardReissued && (!targetMeta || personaRelatedKinds.has(targetMeta.kind))) {
          const reissued = evIdGen('ckpt');
          state.persona.card_checkpoint_id = reissued;
          if (state.persona.last_confirmed_checkpoint) {
            state.persona.last_confirmed_checkpoint.card_checkpoint_id = reissued;
          }
          didReissue = true;
        }
        if (didReissue) {
          const evMs = Date.parse(ev.ts || '');
          lastReissueTsMs = Number.isFinite(evMs) ? Math.max(lastReissueTsMs, evMs) : Number.MAX_SAFE_INTEGER;
        }
        // pre_switch_checkpoint는 전환 시점 이전 성격 사건이 삭제된 경우에만 무효화(전환 후 무관한 사건 e3 또는 일반 core_declared 삭제는 유지)
        if (
          !res.switchInvalidated &&
          targetMeta &&
          personaRelatedKinds.has(targetMeta.kind) &&
          state.persona.pre_switch_checkpoint?.valid === true &&
          Number.isFinite(state.persona.pre_switch_checkpoint._switch_event_index) &&
          targetMeta.index < state.persona.pre_switch_checkpoint._switch_event_index
        ) {
          state.persona.pre_switch_checkpoint.valid = false;
        }
        state.recent_receipts = state.recent_receipts.filter(r => r.event_id !== targetId);
      }
      continue;
    }

    // D1/GD4/GD5: 삭제된 본문 사건을 건너뛰더라도 과거 판 번호·confirm_seq 단조 증가분을 유지해 캐시 충돌 및 후속 CAS 붕괴를 방지!
    if (catalystCascade.has(ev.id)) {
      // CA8: 파기된 촉매 사건도 판 번호 단조 증가를 지킨다
      state.memory_version += 1;
      continue;
    }
    if (ev.purged === true || deletedIds.has(ev.id) || ev.payload === null) {
      // srv8 GC15: 승인 영수증 삭제로 원문이 파기된 quarantine_proposed도 같은 거절 자리를 남겨, 파기 전후 접기 결과와 재제안 차단이 같게 한다
      if (ev.kind === 'quarantine_proposed' && ev.payload_stripped_t1 !== true) {
        const qPropId = ev.ref_proposal_id || metaById.get(ev.id)?.proposal_id || null;
        if (qPropId && deletedApprovedProposalIds.has(qPropId) && !state.quarantine.some(q => q.id === qPropId)) {
          state.quarantine.push(redactedRejectedQuarantineItem(qPropId, ev));
        }
      }
      if (CATALYST_REF_KINDS.has(ev.kind)) state.memory_version += 1;
      else if (ev.payload_stripped_t1 === true) {
        // GC1: T1 가림 본문은 삭제가 아니지만 판 번호 단조 증가분은 유지한다
        if (VERSION_BUMPING_KINDS.has(ev.kind)) state.memory_version += 1;
      } else {
        // C4 · GC4 · CC5: event_deleted뿐 아니라 개인 연쇄 삭제로 purged된 회사 사본도 과거 memory_version 증가분을 유지한다
        // GB11 · CB3 · srv4 GC3 · srv6 GC5 · srv6-r2 GA22 · sync2-r2 GA3 · sync7 GB6 · Carbon B2: 물리 파기·삭제된 확정·전환취소 스텁의 CAS 검증 및 삭제된 선행 체크포인트 발급자 허용
        const switchMode = ev.payload?.mode ?? ev.ref_switch_mode ?? metaById.get(ev.id)?.mode;
        const isWeeklyStub = ev.kind === 'weekly_confirmed' || ev.kind === 'weekly_rolled_back';
        const isSwitchCancelStub = ev.kind === 'category_switch_cancelled';
        const isCasStub = (deletedIds.has(ev.id) || ev.purged === true) && (CONFIRM_SEQ_BUMPING_KINDS.has(ev.kind) || (ev.kind === 'category_switched' && switchMode !== 'B'));
        // sync9 GB14: CAS 스텁의 판 번호 증가는 스텁이 유효할 때만 올린다
        if (VERSION_BUMPING_KINDS.has(ev.kind) && !isCasStub) state.memory_version += 1;
        // sync9 CB2: 만 14세 미만 저장 중단 · 확인 대기 중에는 스텁도 상태를 바꾸지 않는다
        if (isCasStub && !(state.storage_frozen_under_14 || state.pending_under_14_confirm)) {
          let stubCasOk = ev.ref_cas_valid !== false;
          // sync9 GB13: 회사 칸에서 개인 전용 카테고리로 가는 전환 스텁은 거절한다
          const stubNextCategory = ev.kind === 'category_switched' ? ev.payload?.next_category_id : undefined;
          if (typeof stubNextCategory === 'string' && !allowedCategoriesForCompartment(compartmentId).includes(stubNextCategory)) stubCasOk = false;
          // srv8-r2 Q17: 방식이 잘못돼(명시적 null 등) 애초에 거절됐던 전환은 지운 뒤에도 confirm_seq를 올리지 않는다
          if (ev.kind === 'category_switched' && ev.payload && ev.payload.mode !== undefined && ev.payload.mode !== 'A') stubCasOk = false;
          if (stubCasOk && (isWeeklyStub || isSwitchCancelStub)) {
            const refSeq = ev.payload?.confirm_seq ?? ev.ref_confirm_seq;
            const refCkpt = ev.payload?.card_checkpoint_id ?? ev.ref_card_checkpoint_id;
            const refEpoch = ev.payload?.wipe_epoch ?? ev.ref_wipe_epoch;
            const refSwitchId = ev.payload?.switch_id ?? ev.ref_switch_id;
            // srv8-r2 · sync8-r2 Q3: 주간 확인 · 되돌리기 스텁에 CAS 메타가 하나도 없으면 삭제 전에 유효했는지 알 수 없으므로 효력을 주지 않는다(무효 확인이 삭제 뒤 되살아나지 않게)
            const hasAnyCasRef = typeof refSeq === 'number' || typeof refEpoch === 'number' || (typeof refCkpt === 'string' && refCkpt !== '');
            if (isWeeklyStub && ev.ref_cas_valid !== true && !hasAnyCasRef) stubCasOk = false;
            // sync9 GB11: 구판 주간 확인 스텁은 ref_cas_valid가 참이거나 세 CAS 값이 모두 있어야 한다
            if (ev.kind === 'weekly_confirmed' && ev.ref_cas_valid !== true
              && !(typeof refSeq === 'number' && typeof refEpoch === 'number' && typeof refCkpt === 'string' && refCkpt)) stubCasOk = false;
            if (typeof refSeq === 'number' && refSeq !== state.persona.confirm_seq) stubCasOk = false;
            if (typeof refEpoch === 'number' && refEpoch !== state.persona.wipe_epoch) stubCasOk = false;
            if (isWeeklyStub && typeof refCkpt === 'string' && refCkpt && !matchesCardCheckpoint(state.persona, refCkpt) && ev.ref_cas_valid !== true) {
              // sync7 Carbon B2: 선행 체크포인트 발급 사건(category_selected·persona_slow_signal·persona_locked 등)이 함께 삭제되어 refCkpt를 낸 원본 사건이 살아 있지 않을 때는 confirm_seq·wipe_epoch 일치 기준으로 유효성을 인정한다
              const issuedByDeletedOrMissingPred = (() => {
                const isLiveId = id => list.some(x => x && x.id === id && x.purged !== true && !deletedIds.has(x.id) && x.payload !== null && !compactedDeadIds.has(x.id));
                const isKnownId = id => knownEventIdsInEpoch.has(id) || metaById.has(id);
                // srv8 GC14: 발급 사건을 불변 메타(ref_issuer_event_id)로 아는 새 사건은 그 사건이 삭제 · 파기됐거나 원장에서 사라졌을 때만 인정한다
                const explicitIssuer = safeRefId(ev.ref_issuer_event_id) || safeRefId(ev.payload?.card_checkpoint_issuer_event_id);
                if (explicitIssuer) {
                  return deletedIds.has(explicitIssuer) || compactedDeadIds.has(explicitIssuer) || !isLiveId(explicitIssuer);
                }
                // srv8 GC14: 이번 재생에서 살아 있는 사건이 발급한 체크포인트면 발급자가 살아 있으므로 진짜 CAS 불일치다
                if (checkpointIssuerById.has(refCkpt)) return false;
                for (const [eid, meta] of metaById.entries()) {
                  if (!(deletedIds.has(eid) || compactedDeadIds.has(eid))) continue;
                  if (['category_selected', 'persona_slow_signal', 'persona_locked'].includes(meta.kind)) {
                    if (refCkpt.endsWith(`-${eid}`)) return true;
                    // persona 신형 사건 기반 재발급 ID(ckpt-<세대>-<확정순번>-<l|d><16자리 해시>) 대조
                    const h = checkpointEventHash(eid);
                    if (new RegExp(`^ckpt-\\d+-\\d+-[a-z]${h}$`).test(refCkpt)) return true;
                    // 구판 꼬리(-24자) 대조 읽기 호환
                    const suffix = String(eid).replace(/[^A-Za-z0-9_-]/g, '').slice(-24);
                    if (suffix && refCkpt.endsWith(suffix)) return true;
                  }
                }
                // srv8 GC14: 구판 ckpt-<세대>-[<순번>-]<꼬리> 문자열은 꼬리 전체가 원장 사건 ID인지 먼저 확인하고, 아닐 때만 s · l · d 접두사를 떼어 본다
                const mCkpt = /^ckpt-\d+-(.+)$/.exec(refCkpt);
                if (!mCkpt) return false;
                const tails = [mCkpt[1]];
                const seqTail = /^\d+-(.+)$/.exec(mCkpt[1]);
                if (seqTail) tails.push(seqTail[1]);
                if (tails.some(t => isKnownId(t))) return false;
                const stripped = [];
                for (const t of tails) {
                  const pm = /^[sld](.+)$/.exec(t);
                  if (pm) stripped.push(pm[1]);
                }
                if (stripped.some(t => isKnownId(t))) return false;
                const knownIds = new Set([...knownEventIdsInEpoch, ...metaById.keys()]);
                for (const t of stripped) {
                  if (/^[0-9a-f]{16}$/.test(t)) {
                    for (const id of knownIds) if (checkpointEventHash(id) === t) return false;
                  }
                  for (const id of knownIds) {
                    const suffix = String(id).replace(/[^A-Za-z0-9_-]/g, '').slice(-24);
                    if (suffix && suffix === t) return false;
                  }
                }
                const candidates = [...tails, ...stripped];
                return candidates.some(t => /^[A-Za-z0-9._-]+$/.test(t) && !/^\d+$/.test(t)) && !candidates.every(t => /^\d+(?:-\d+)*$/.test(t));
              })();
              if (!issuedByDeletedOrMissingPred) stubCasOk = false;
            }
            if (isSwitchCancelStub && typeof refSwitchId === 'string' && refSwitchId && compensatedSwitchIds.has(refSwitchId)) {
              stubCasOk = false;
            }
            // sync8 GB4 · Carbon B2: 전환 취소 스텁도 살아 있는 취소와 같이 필수 CAS 필드(confirm_seq · wipe_epoch · switch_id)가 있고,
            //   switch_id가 활성 pre_switch_checkpoint 또는 아직 보상되지 않은 삭제 · 파기 전환과 맞을 때만 confirm_seq를 올리고 카드를 재발급한다
            if (stubCasOk && isSwitchCancelStub) {
              if (typeof refSeq !== 'number' || typeof refEpoch !== 'number' || typeof refSwitchId !== 'string' || !refSwitchId) {
                stubCasOk = false;
              } else {
                const snap = state.persona.pre_switch_checkpoint;
                const activeMatch = snap?.valid === true && snap.switch_id === refSwitchId;
                const matchedDelSwitch = activeMatch ? null : [...deletedOrPurgedSwitchIds].find(swId => refSwitchId === `switch-${highestFinalWipeEpoch}-${swId}`
                  && !compensatedSwitchIds.has(swId)
                  && (!metaById.has(swId) || metaById.get(swId).index < vIndex[i]));
                // sync9 GB12: 구판 전환 취소 스텁도 7일 유예 만료(revert_deadline) 뒤면 효력이 없다
                const deadlineRaw = ev.payload?.revert_deadline ?? ev.ref_revert_deadline ?? (activeMatch ? snap.expires_at : null);
                let deadlineMs = Date.parse(deadlineRaw || '');
                if (!Number.isFinite(deadlineMs) && matchedDelSwitch) deadlineMs = Date.parse(metaById.get(matchedDelSwitch)?.ts || '') + 7 * 24 * 60 * 60 * 1000;
                const pastDeadline = Number.isFinite(deadlineMs) && Date.parse(ev.ts || '') > deadlineMs;
                if ((!activeMatch && !matchedDelSwitch) || pastDeadline) stubCasOk = false;
                else if (matchedDelSwitch) compensatedSwitchIds.add(matchedDelSwitch);
              }
            }
            if (stubCasOk && isSwitchCancelStub && typeof refSwitchId === 'string' && refSwitchId) {
              compensatedSwitchIds.add(refSwitchId);
            }
          }
          if (stubCasOk) {
            if (VERSION_BUMPING_KINDS.has(ev.kind)) state.memory_version += 1;
            state.persona.confirm_seq += 1;
            const stubCkptId = evIdGen('ckpt');
            state.persona.card_checkpoint_id = stubCkptId;
            if (ev.kind === 'weekly_confirmed') {
              state.persona.last_shown_drift_key = null;
              for (const c of state.persona.delta_contributions || []) {
                if (c.confirmed_at_seq === undefined) c.confirmed_at_seq = state.persona.confirm_seq;
              }
              state.persona.last_confirmed_checkpoint = {
                ...(state.persona.last_confirmed_checkpoint || {}),
                card_checkpoint_id: stubCkptId,
                confirm_seq: state.persona.confirm_seq,
                wipe_epoch: state.persona.wipe_epoch,
                category_id: state.persona.active_chat_category_id,
                deltas: JSON.parse(JSON.stringify(state.persona.deltas || {})),
                auto_deltas: JSON.parse(JSON.stringify(state.persona.auto_deltas || {})),
                domain_interactions: { ...(state.persona.domain_interactions || {}) },
                // sync9 GB15: 확인 스냅샷과 근거 사건도 지금 값으로 맞춘다
                p_long_snapshot: Object.fromEntries(Object.keys(state.persona.deltas || {}).map(d => [d, computeEffectivePersona(state.persona, { domainId: d }).p_long])),
                source_event_ids: [...new Set((state.persona.delta_contributions || []).flatMap(c => c.source_event_ids || (c.event_id ? [c.event_id] : [])))],
                created_at: ev.ts,
              };
            } else if (state.persona.last_confirmed_checkpoint) {
              state.persona.last_confirmed_checkpoint.confirm_seq = state.persona.confirm_seq;
              state.persona.last_confirmed_checkpoint.card_checkpoint_id = stubCkptId;
            }
            if (ev.kind === 'category_switched' && switchMode !== 'B' && state.persona.pre_switch_checkpoint) {
              state.persona.pre_switch_checkpoint.valid = false;
            }
          }
        }
      }
      continue;
    }

    // 만 14세 미만 저장 중단/확인 대기 중에는 신규 기억 저장 사건 무시
    // srv9 GD4: 통째 삭제 유예 중에 병합된 신규 기억 사건도 같은 기준으로 무시한다
    if (state.storage_frozen_under_14 || state.pending_under_14_confirm || activePendingWipes.length > 0) {
      if (!['consent_updated', 'minor_relocked', 'wipe_requested', 'wipe_finalized'].includes(ev.kind)) {
        continue;
      }
    }

    const p = ev.payload || {};

    switch (ev.kind) {
      case 'category_selected': {
        const allowed = allowedCategoriesForCompartment(compartmentId);
        if (allowed.includes(p.category_id)) {
          // GC15/CC10/srv3 CB3: 새 시작 카테고리 적용 전 기존 호칭 하드 스위치 · 하드 잠금 축 · confirm_seq를 보존한다!
          const prevHonorific = state.persona.honorific;
          const prevLocked = JSON.parse(JSON.stringify(state.persona.locked));
          const prevDeclared = JSON.parse(JSON.stringify(state.persona.declared));
          const prevConfirmSeq = state.persona.confirm_seq || 0;
          state.persona = createInitialPersonaState({
            subjectId,
            compartmentId,
            categoryId: p.category_id,
            seedOverride: p.seed_override || null,
            pCore: state.persona.p_core,
            wipeEpoch: state.wipe_epoch,
            now: ev.ts,
            idGen: evIdGen,
          });
          state.persona.confirm_seq = prevConfirmSeq;
          if (state.persona.last_confirmed_checkpoint) state.persona.last_confirmed_checkpoint.confirm_seq = prevConfirmSeq;
          // CD5 · B4 · srv3 CB3: 명시적 본인 요청 없이 반말 무단 전환을 막고, polite 복귀와 honorific_event_id도 정확히 반영한다
          if (p.honorific === 'casual' && p.explicit_user_request === true) {
            state.persona.honorific = 'casual';
            state.honorific_event_id = ev.id;
          } else if (p.honorific === 'polite') {
            state.persona.honorific = 'polite';
            state.honorific_event_id = ev.id;
          } else {
            state.persona.honorific = prevHonorific;
          }
          state.persona.locked = prevLocked;
          state.persona.declared = prevDeclared;
          state.memory_version += 1;
          const catEvMs = Date.parse(ev.ts || '');
          if (Number.isFinite(catEvMs)) lastReissueTsMs = Math.max(lastReissueTsMs, catEvMs);
          const catName = p.category_id === 'neutral_default' ? '기본 파트너' : CATEGORY_CATALOG[p.category_id].label;
          state.recent_receipts.push({
            event_id: ev.id,
            ts: ev.ts,
            label: `시작 카테고리를 ${catName}${koreanRoParticle(catName)} 설정했습니다.`,
            kind: ev.kind,
          });
        }
        break;
      }

      case 'category_switched': {
        const allowed = allowedCategoriesForCompartment(compartmentId);
        if (!allowed.includes(p.next_category_id)) break;
        // srv8-r2 Q17: 방식이 생략된 구판만 A로 보고, 명시적 null 같은 잘못된 값은 그대로 넘겨 switchCategory가 거절하게 한다
        const switchMode = p.mode === undefined ? 'A' : p.mode;
        const res = switchCategory(state.persona, {
          nextCategoryId: p.next_category_id,
          mode: switchMode,
          seedOverride: p.seed_override || null,
          now: ev.ts,
          idGen: evIdGen,
          graceDays: p.grace_days,
        });
        if (res.ok) {
          state.persona = res.state;
          // CD3: 옵션 B 전환 시 기존 옵션 A 체크포인트의 _switch_event_index를 덮어쓰지 않는다!
          if (switchMode === 'A' && state.persona.pre_switch_checkpoint) {
            state.persona.pre_switch_checkpoint._switch_event_index = vIndex[i];
          }
          state.memory_version += 1;
          const catName = p.next_category_id === 'neutral_default' ? '기본 파트너' : CATEGORY_CATALOG[p.next_category_id].label;
          state.recent_receipts.push({
            event_id: ev.id,
            ts: ev.ts,
            label: `카테고리를 ${catName}${koreanRoParticle(catName)} 전환했습니다.`,
            kind: ev.kind,
          });
        }
        break;
      }

      case 'category_switch_cancelled': {
        const res = cancelCategorySwitch(state.persona, {
          subjectId: p.subject_id ?? subjectId,
          compartmentId: p.compartment_id ?? compartmentId,
          wipeEpoch: p.wipe_epoch,
          confirmSeq: p.confirm_seq,
          switchId: p.switch_id,
          now: ev.ts,
          idGen: evIdGen,
        });
        if (res.ok) {
          state.persona = res.state;
          if (typeof p.switch_id === 'string' && p.switch_id) compensatedSwitchIds.add(p.switch_id);
          state.memory_version += 1;
        } else if (res.code === 'CAS_MISMATCH') {
          // B7 · GA5 · CB4 · srv4 GC3: 선행 옵션 A category_switched가 개별 삭제 · 물리 파기됐을 때(앞선 1차 전환 체크포인트가 남아 있더라도),
          // 정확히 그 삭제된 전환(p.switch_id)에 대응하는 최초 1회 취소만 confirm_seq · memory_version 단조 증가를 유지하고 대체된 이전 체크포인트를 무효 상태로 지킨다
          const matchedDelSwitch = typeof p.switch_id === 'string'
            ? [...deletedOrPurgedSwitchIds].find(swId => p.switch_id === `switch-${highestFinalWipeEpoch}-${swId}`
              && !compensatedSwitchIds.has(swId)
              && (!metaById.has(swId) || metaById.get(swId).index < vIndex[i]))
            : null;
          const seqMatch = p.confirm_seq === undefined || p.confirm_seq === state.persona.confirm_seq;
          const epochMatch = p.wipe_epoch === undefined || p.wipe_epoch === state.wipe_epoch;
          if (matchedDelSwitch && seqMatch && epochMatch) {
            compensatedSwitchIds.add(matchedDelSwitch);
            state.persona.confirm_seq += 1;
            // srv5 GC3: 삭제·파기된 전환의 보상 취소도 결정론적 card_checkpoint_id를 함께 재발급해 후속 CAS와 체크포인트 일관성을 지킨다
            const reissued = evIdGen('ckpt');
            state.persona.card_checkpoint_id = reissued;
            if (state.persona.last_confirmed_checkpoint) {
              state.persona.last_confirmed_checkpoint.confirm_seq = state.persona.confirm_seq;
              state.persona.last_confirmed_checkpoint.card_checkpoint_id = reissued;
            }
            state.memory_version += 1;
            if (state.persona.pre_switch_checkpoint) state.persona.pre_switch_checkpoint.valid = false;
          }
        }
        break;
      }

      case 'core_declared':
      case 'company_sync_mirrored': {
        if (!p.slot_key || typeof p.value !== 'string' || !p.value.trim()) break;
        if (ev.kind === 'company_sync_mirrored' && !COMPANY_SYNC_WHITELIST.includes(p.slot_key)) break;
        if (p.slot_key === 'forbid_list') {
          state.forbidden_lines.push({
            event_id: ev.id,
            text: p.value.trim(),
            sensitivity_tag: ev.sensitivity_tag || 'sensitive_raw',
            ts: ev.ts,
          });
        } else if (!(p.slot_key === 'honorific' && p.value.trim() === 'casual' && p.explicit_user_request !== true)) {
          // sync9 GC10: 본인 명시 요청 없는 반말 선언은 공통 기준에 확정 기록하지 않는다
          state.universal_core[p.slot_key] = {
            slot_key: p.slot_key,
            value: p.value.trim(),
            source: ev.kind === 'company_sync_mirrored' ? 'personal_sync' : (p.source || 'self_declared'),
            status: 'confirmed',
            confidence: 1.0,
            event_id: ev.id,
            sensitivity_tag: ev.sensitivity_tag || (compartmentId === 'company' ? 'work_strength' : 'daily_taste'),
            updated_at: ev.ts,
            is_execution_push: p.is_execution_push === true,
            source_personal_event_id: ev.source_personal_event_id || p.source_personal_event_id || null,
          };
          const trimmedVal = p.value.trim();
          if (p.slot_key === 'honorific' && trimmedVal === 'casual' && p.explicit_user_request === true) {
            state.persona = setHonorific(state.persona, { mode: 'casual', explicitUserRequest: true }).state;
            state.honorific_event_id = ev.id;
          } else if (p.slot_key === 'honorific' && trimmedVal === 'polite') {
            state.persona = setHonorific(state.persona, { mode: 'polite', explicitUserRequest: true }).state;
            state.honorific_event_id = ev.id;
          }
        }
        state.memory_version += 1;
        if (ev.kind === 'core_declared') {
          state.recent_receipts.push({
            event_id: ev.id,
            ts: ev.ts,
            label: `공통 기준(${humanSlotLabel(p.slot_key)})을 저장했습니다.`,
            kind: ev.kind,
          });
        }
        break;
      }

      case 'safe_boundary_added': {
        if (p.code && p.text) {
          state.safe_boundaries = state.safe_boundaries.filter(b => b.code !== p.code);
          state.safe_boundaries.push({
            event_id: ev.id,
            code: p.code,
            text: p.text,
            sensitivity_tag: 'daily_taste',
            ts: ev.ts,
          });
          state.memory_version += 1;
          state.recent_receipts.push({
            event_id: ev.id,
            ts: ev.ts,
            label: `안전 제외 규칙(${p.text})을 저장했습니다.`,
            kind: ev.kind,
          });
        }
        break;
      }

      case 'overlay_upserted': {
        const gd = GUIDE_DOMAINS.includes(p.guide_domain) ? p.guide_domain : null;
        if (!gd || !p.slot_key || typeof p.value !== 'string' || !p.value.trim()) break;
        // 회사 칸에는 개인 생활/관계 도메인 오버레이 저장 금지
        if (compartmentId === 'company' && ['routine_life', 'daily_taste', 'relation_values'].includes(gd)) break;
        // 미성년/재잠금 또는 민감 파생 동의 철회 시 relation_values 차단(GB5)
        if (gd === 'relation_values' && (state.age_status !== 'adult' || state.minor_relocked || !state.sensitive_derived_consent)) break;
        // C5 · GC5 · srv7 Carbon C5: 이미 차단된 주제 하위의 지연 overlay_upserted 차단(비문자열 topic_path 방어)
        const overlayTopicPath = typeof p.topic_path === 'string' && p.topic_path.trim() ? p.topic_path.trim() : null;
        if (overlayTopicPath && Object.keys(state.blocked_topics).some(bp => isUnderTopicPath(overlayTopicPath, bp))) break;
        const bucket = state.domain_overlays[gd];
        const existingKeys = Object.keys(bucket);
        if (!Object.prototype.hasOwnProperty.call(bucket, p.slot_key) && existingKeys.length >= MAX_OVERLAY_SLOTS_PER_DOMAIN) {
          // 도메인당 최대 6슬롯 상한 강제: 새 키 초과 거절
          break;
        }
        bucket[p.slot_key] = {
          guide_domain: gd,
          slot_key: p.slot_key,
          value: p.value.trim(),
          source: p.source || 'self_declared',
          status: p.status || 'confirmed',
          confidence: Number.isFinite(Number(p.confidence)) ? Number(p.confidence) : 1.0,
          event_id: ev.id,
          // srv8 GC17: relation_values는 호출자가 daily_taste를 넘기거나 생략해도 최소 민감도 sensitive_derived를 강제한다
          sensitivity_tag: gd === 'relation_values'
            ? (['sensitive_derived', 'sensitive_raw', 'third_party'].includes(ev.sensitivity_tag) ? ev.sensitivity_tag : 'sensitive_derived')
            : (ev.sensitivity_tag || 'daily_taste'),
          topic_path: overlayTopicPath,
          is_execution_push: p.is_execution_push === true,
          updated_at: ev.ts,
        };
        state.memory_version += 1;
        state.recent_receipts.push({
          event_id: ev.id,
          ts: ev.ts,
          label: `${GUIDE_DOMAIN_LABELS[gd] || gd} 맞춤 설정(${humanSlotLabel(p.slot_key)})을 저장했습니다.`,
          kind: ev.kind,
        });
        break;
      }

      case 'overlay_deleted': {
        const gd = GUIDE_DOMAINS.includes(p.guide_domain) ? p.guide_domain : null;
        if (gd && p.slot_key && state.domain_overlays[gd][p.slot_key]) {
          delete state.domain_overlays[gd][p.slot_key];
          state.memory_version += 1;
        }
        break;
      }

      case 'persona_feedback': {
        const res = applyDirectionalFeedback(state.persona, {
          axis: p.axis,
          direction: p.direction,
          scope: p.scope || 'global',
          eventId: ev.id,
        });
        if (res.ok) {
          state.persona = res.state;
          state.memory_version += 1;
        }
        break;
      }

      case 'persona_locked': {
        const res = setAxisHardLock(state.persona, {
          scope: p.scope || 'global',
          axis: p.axis,
          value: p.value,
          locked: p.locked !== false,
          eventId: ev.id,
        });
        if (res.ok) {
          if (res.state?.card_checkpoint_id && res.state.card_checkpoint_id !== state.persona.card_checkpoint_id) {
            const lkMs = Date.parse(ev.ts || '');
            if (Number.isFinite(lkMs)) lastReissueTsMs = Math.max(lastReissueTsMs, lkMs);
          }
          state.persona = res.state;
          state.memory_version += 1;
        }
        break;
      }

      case 'honorific_set': {
        const res = setHonorific(state.persona, {
          mode: p.mode,
          explicitUserRequest: p.explicit_user_request === true,
        });
        if (res.ok) {
          state.persona = res.state;
          state.honorific_event_id = ev.id;
          state.memory_version += 1;
        }
        break;
      }

      case 'persona_slow_signal': {
        const res = applySlowLearningSignal(state.persona, {
          ...p,
          ageStatus: state.age_status,
          sensitiveConsent: state.sensitive_derived_consent,
          eventId: ev.id,
        });
        if (res.ok) {
          if (res.state?.card_checkpoint_id && res.state.card_checkpoint_id !== state.persona.card_checkpoint_id) {
            const slMs = Date.parse(ev.ts || '');
            if (Number.isFinite(slMs)) lastReissueTsMs = Math.max(lastReissueTsMs, slMs);
          }
          state.persona = res.state;
          if (res.applied) state.memory_version += 1;
        }
        break;
      }

      case 'weekly_confirmed': {
        const res = confirmWeeklyCard(state.persona, {
          subjectId: p.subject_id ?? subjectId,
          compartmentId: p.compartment_id ?? compartmentId,
          wipeEpoch: p.wipe_epoch,
          confirmSeq: p.confirm_seq,
          cardCheckpointId: p.card_checkpoint_id,
          now: ev.ts,
          idGen: evIdGen,
        });
        if (res.ok) {
          state.persona = res.state;
          state.memory_version += 1;
        }
        break;
      }

      case 'weekly_rolled_back': {
        const res = rollbackWeeklyCard(state.persona, {
          subjectId: p.subject_id ?? subjectId,
          compartmentId: p.compartment_id ?? compartmentId,
          wipeEpoch: p.wipe_epoch,
          confirmSeq: p.confirm_seq,
          cardCheckpointId: p.card_checkpoint_id,
          now: ev.ts,
          idGen: evIdGen,
        });
        if (res.ok) {
          state.persona = res.state;
          state.memory_version += 1;
        }
        break;
      }

      case 'sycophancy_checked': {
        state.persona = evaluateSycophancyGuard(state.persona, { sycophancyRate: p.sycophancy_rate }).state;
        break;
      }

      case 'topic_blocked': {
        const blockPath = typeof p.topic_path === 'string' && p.topic_path.trim() ? p.topic_path.trim() : null;
        if (blockPath) {
          state.blocked_topics[blockPath] = {
            topic_path: blockPath,
            reason: p.reason || 'user_strong_reject',
            event_id: ev.id,
            blocked_at: ev.ts,
          };
          // D7: 주제 차단 즉시 해당 주제의 도메인 오버레이를 비워 6슬롯 상한을 확보!
          for (const gd of GUIDE_DOMAINS) {
            for (const [k, entry] of Object.entries(state.domain_overlays[gd])) {
              if (entry.topic_path && isUnderTopicPath(entry.topic_path, blockPath)) {
                delete state.domain_overlays[gd][k];
              }
            }
          }
          state.memory_version += 1;
          const readableTopic = blockPath.split('>').pop() || blockPath;
          state.recent_receipts.push({
            event_id: ev.id,
            ts: ev.ts,
            label: `주제(${readableTopic})를 먼저 꺼내지 않도록 설정했습니다.`,
            kind: ev.kind,
          });
        }
        break;
      }

      case 'topic_unblocked': {
        const unblockPath = typeof p.topic_path === 'string' && p.topic_path.trim() ? p.topic_path.trim() : null;
        if (unblockPath && state.blocked_topics[unblockPath]) {
          delete state.blocked_topics[unblockPath];
          state.memory_version += 1;
        }
        break;
      }

      case 'topic_cooldown': {
        const coolPath = typeof p.topic_path === 'string' && p.topic_path.trim() ? p.topic_path.trim() : null;
        if (coolPath && p.until) {
          state.cooldown_topics[coolPath] = {
            topic_path: coolPath,
            until: p.until,
            reason: p.reason || 'light_skip',
            event_id: ev.id,
          };
        }
        break;
      }

      case 'explore_predicted': {
        if (p.question_id) {
          state.explore_predictions[p.question_id] = {
            predicted_option: p.predicted_option,
            framing_key: p.framing_key || 'neutral_default',
            ts: ev.ts,
            event_id: ev.id,
          };
        }
        break;
      }

      case 'explore_answered': {
        if (p.question_id) {
          state.explore_history.push({
            question_id: p.question_id,
            framing_key: p.framing_key || 'neutral_default',
            choice: p.choice || null,
            ts: ev.ts,
            event_id: ev.id,
          });
        }
        break;
      }

      case 'quarantine_proposed': {
        // B10: 동일 proposal_id 중복 적재를 막아 승인/거절 뒤 유령 pending 항목이 남지 않게 한다
        if (p.proposal_id && p.slot_key && p.claim && !state.quarantine.some(q => q.id === p.proposal_id)) {
          // CD4/GD6: 승인된 기억 영수증을 사용자가 개별 삭제한 경우 같은 제안이 검역소에 다시 '대기'로 되살아나지 않도록 dismissed 처리!
          const alreadyDismissed = deletedApprovedProposalIds.has(p.proposal_id);
          // srv8 GC15: 승인 영수증이 삭제된 제안은 claim · evidence 원문을 비우고 제안 ID와 거절 상태만 남긴다(원문 사건은 톰스톤으로 연쇄 파기)
          if (alreadyDismissed) {
            state.quarantine.push(redactedRejectedQuarantineItem(p.proposal_id, ev));
            break;
          }
          const proposalTopicPath = typeof p.topic_path === 'string' && p.topic_path.trim() ? p.topic_path.trim() : null;
          state.quarantine.push({
            id: p.proposal_id,
            event_id: ev.id,
            slot_key: p.slot_key,
            claim: p.claim,
            evidence: p.evidence || '',
            source: 'external_mcp',
            host_id: p.host_id || 'external',
            status: 'pending',
            warning_badge: true,
            created_at: ev.ts,
            ...(proposalTopicPath ? { topic_path: proposalTopicPath } : {}),
          });
        }
        break;
      }

      case 'quarantine_approved': {
        const item = state.quarantine.find(q => q.id === p.proposal_id && q.status === 'pending');
        if (item) {
          // srv8 GC16: forbid_list 제안은 guide_domain과 무관하게 항상 내부 전용 forbidden_lines로만 처리한다
          const isForbidList = item.slot_key === 'forbid_list';
          // B10: guide_domain이 명시됐는데 유효 GUIDE_DOMAINS가 아니면 universal_core로 흘리지 말고 거절한다
          if (!isForbidList && p.guide_domain !== undefined && p.guide_domain !== null && p.guide_domain !== '' && !GUIDE_DOMAINS.includes(p.guide_domain)) {
            break;
          }
          // GB8 · CB4 · srv6 C3: NFD 분해형 한글 우회까지 잡도록 NFKC 정규화 후 비밀/PII · 가족/사생활 · 건강 원사실을 모두 검사한다
          const normClaim = String(item.claim || '').normalize('NFKC');
          if (SECRET_OR_PII_RE.test(normClaim)) {
            break;
          }
          const isHealthRaw = HEALTH_SENSITIVE_RAW_RE.test(normClaim);
          const isFamilyRaw = FAMILY_PRIVATE_SENSITIVE_RE.test(normClaim);
          const isMinorLocked = state.age_status === 'minor_14_18' || state.age_status === 'minor_under_14' || state.minor_relocked === true;
          if ((isHealthRaw || isFamilyRaw) && (compartmentId === 'company' || isMinorLocked)) {
            break;
          }
          // srv9 CD1: 건강 원사실도 T2 전에는 받지 않는다(미성년은 위에서 이미 막는다)
          if ((isFamilyRaw && (trialTier !== 'T2' || state.age_status !== 'adult')) || (isHealthRaw && trialTier !== 'T2')) {
            break;
          }
          if (isForbidList) {
            // srv6 C3 · srv8 GC16: forbid_list 외부 제안은 외부 브리프에 노출되는 universal_core · 도메인 오버레이 대신 내부 전용 forbidden_lines로만 보관한다
            state.forbidden_lines.push({
              event_id: ev.id,
              text: String(item.claim || '').trim(),
              sensitivity_tag: 'sensitive_raw',
              ts: ev.ts,
            });
          } else if (p.guide_domain && GUIDE_DOMAINS.includes(p.guide_domain)) {
            // D2/CD2: 회사 칸 개인 도메인 금지 및 미성년·재잠금 시 relation_values 차단!
            if (compartmentId === 'company' && ['routine_life', 'daily_taste', 'relation_values'].includes(p.guide_domain)) {
              break;
            }
            if (p.guide_domain === 'relation_values' && (state.age_status !== 'adult' || state.minor_relocked || !state.sensitive_derived_consent)) {
              break;
            }
            const bucket = state.domain_overlays[p.guide_domain];
            const hasExisting = Object.prototype.hasOwnProperty.call(bucket, item.slot_key);
            if (!hasExisting && Object.keys(bucket).length >= MAX_OVERLAY_SLOTS_PER_DOMAIN) {
              break;
            }
            // srv8 GC18: 기존 슬롯 갱신 시 기존 topic_path(없으면 제안의 유효한 topic_path)를 보존하고, 기존 · 제안 주제 가운데 하나라도 차단돼 있으면 overlay_upserted와 같이 반영하지 않는다
            const validTopic = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
            const existingTopicPath = hasExisting ? validTopic(bucket[item.slot_key]?.topic_path) : null;
            const proposalTopicPath = validTopic(p.topic_path) || validTopic(item.topic_path);
            const approvedTopicPath = existingTopicPath || proposalTopicPath;
            const blockedPathsNow = Object.keys(state.blocked_topics);
            // srv9 GD11: 원래 제안 주제(item.topic_path)와 승인 사건 주제를 모두 검사한다
            if ([existingTopicPath, validTopic(p.topic_path), validTopic(item.topic_path)].some(tp => tp && blockedPathsNow.some(bp => isUnderTopicPath(tp, bp)))) {
              break;
            }
            const tag = (isHealthRaw || isFamilyRaw)
              ? 'sensitive_raw'
              : (p.guide_domain === 'relation_values' ? 'sensitive_derived' : (compartmentId === 'company' ? 'work_strength' : 'daily_taste'));
            bucket[item.slot_key] = {
              guide_domain: p.guide_domain,
              slot_key: item.slot_key,
              value: item.claim,
              source: 'quarantine_approved',
              status: 'confirmed',
              confidence: 1.0,
              event_id: ev.id,
              sensitivity_tag: tag,
              ...(approvedTopicPath ? { topic_path: approvedTopicPath } : {}),
              updated_at: ev.ts,
            };
          } else {
            // GD2 · srv6 C3: 승인된 외부 제안에 건강·가족 민감 원사실이 포함되면 자동 sensitive_raw 꼬리표 부여해 T1 브리프 유출 차단!
            const tag = (isHealthRaw || isFamilyRaw) ? 'sensitive_raw' : (compartmentId === 'company' ? 'work_strength' : 'daily_taste');
            state.universal_core[item.slot_key] = {
              slot_key: item.slot_key,
              value: item.claim,
              source: 'quarantine_approved',
              status: 'confirmed',
              confidence: 1.0,
              event_id: ev.id,
              sensitivity_tag: tag,
              updated_at: ev.ts,
            };
          }
          item.status = 'approved';
          item.resolved_at = ev.ts;
          state.memory_version += 1;
          state.recent_receipts.push({
            event_id: ev.id,
            ts: ev.ts,
            label: `외부 제안(${humanSlotLabel(item.slot_key)})을 승인해 나 설명서에 반영했습니다.`,
            kind: ev.kind,
          });
        }
        break;
      }

      case 'quarantine_rejected': {
        const item = state.quarantine.find(q => q.id === p.proposal_id && q.status === 'pending');
        if (item) {
          item.status = 'rejected';
          item.resolved_at = ev.ts;
        }
        break;
      }

      case 'outcome_recorded': {
        if (p.proposal_id && !state.outcomes[p.proposal_id]) {
          state.outcomes[p.proposal_id] = {
            proposal_id: p.proposal_id,
            adopted: !!p.adopted,
            edit_count: Math.max(0, Number(p.edit_count) || 0),
            recorded_at: ev.ts,
            kind: 'external_self_report',
            l4_promoted: false,
          };
        }
        break;
      }

      case 'consent_updated': {
        // srv5 C1 · srv6 CC1 · srv6 GC3 · sync6 CC1 · sync6 CC2: 만 14세 미만 확인 대기 중 성인 승격 차단, 재잠금 중에도 만 14세 미만 상향 보호 허용, 성인 동의 철회 시 관계·daily_social 즉시 격리
        const AGE_RANK = { unknown: 0, adult: 1, minor_14_18: 2, minor_under_14: 3 };
        const wasSensitiveConsentTrue = state.sensitive_derived_consent === true;
        if (p.age_status && Object.hasOwn(AGE_RANK, p.age_status) && !state.storage_frozen_under_14) {
          const nextRank = AGE_RANK[p.age_status];
          const curRank = AGE_RANK[state.age_status] ?? 0;
          const canUpdateAge = state.minor_relocked
            ? (nextRank > curRank && nextRank >= AGE_RANK.minor_14_18)
            : (state.pending_under_14_confirm
              ? (nextRank >= AGE_RANK.minor_14_18 && nextRank >= curRank)
              : (nextRank >= curRank || (curRank === AGE_RANK.adult && nextRank === AGE_RANK.unknown)));
          if (canUpdateAge) {
            state.age_status = p.age_status;
          }
        }
        if (state.age_status === 'minor_14_18' || state.age_status === 'minor_under_14') {
          state.sensitive_derived_consent = false;
          state.destination_sensitive_consents = {};
          isolateMinorRelationData();
          if (state.age_status === 'minor_under_14') {
            state.storage_frozen_under_14 = true;
            state.access_quarantined = true;
            state.pending_under_14_confirm = false;
          }
        } else if (state.age_status !== 'adult' || state.pending_under_14_confirm) {
          state.sensitive_derived_consent = false;
          state.destination_sensitive_consents = {};
          if (wasSensitiveConsentTrue) isolateMinorRelationData();
        } else if (typeof p.sensitive_derived_consent === 'boolean') {
          state.sensitive_derived_consent = p.sensitive_derived_consent;
          if (!p.sensitive_derived_consent) {
            state.destination_sensitive_consents = {};
            // srv6-r2 GA9: 한 번도 관계 기억에 동의하지 않은 성인이 false를 재저장할 때는 일반 daily_social 학습값과 주간 카드를 지우지 않는다
            if (wasSensitiveConsentTrue) isolateMinorRelationData();
          }
        }
        if (p.destination_id && typeof p.destination_consented === 'boolean') {
          state.destination_sensitive_consents[p.destination_id] = {
            consented: state.age_status === 'adult' && !state.pending_under_14_confirm && state.sensitive_derived_consent ? p.destination_consented : false,
            consented_at: ev.ts,
          };
        }
        state.memory_version += 1;
        break;
      }

      case 'adult_verified': {
        // CC12: 실제 본인인증 성인 소명 경로로만 minor_relocked 해제 가능
        if (p.verified_by === 'identity_check' && !state.storage_frozen_under_14) {
          state.age_status = 'adult';
          state.minor_relocked = false;
          state.memory_version += 1;
          adultVerifiedAtEpoch = Math.max(adultVerifiedAtEpoch, state.wipe_epoch);
        }
        break;
      }

      case 'minor_relocked': {
        // CC6: 만 14세 미만 동결 계정은 14~18세로 완화하지 않는다
        if (!state.storage_frozen_under_14) state.age_status = 'minor_14_18';
        state.minor_relocked = true;
        state.sensitive_derived_consent = false;
        state.destination_sensitive_consents = {};
        // 기생성된 연애·가족·가치관 노드 및 daily_social 관계 오프셋·상호작용 수를 모든 체크포인트에서 즉시 격리(sync5 GA2)
        isolateMinorRelationData();
        state.memory_version += 1;
        break;
      }

      case 'company_sync_toggled': {
        state.company_sync_enabled = p.enabled === true;
        state.memory_version += 1;
        break;
      }

      case 'brief_delivered': {
        if (p.host_id) {
          state.last_delivery_by_host[p.host_id] = { at: ev.ts, wipe_epoch: state.wipe_epoch };
        }
        break;
      }

      case 'card_copied': {
        state.card_copied_at = ev.ts;
        break;
      }

      // ── 3단계 5단계 선제적 촉매 4단계 퍼널(CA12 · GA13) ──
      // GA11: 의존 대상(제안 · 초안)이 아직 없으면 같은 에포크 안에서 대상이 접힐 때까지 미뤄 둔다(기기 시계 역전 내성)
      case 'catalyst_proposed':
      case 'catalyst_accepted':
      case 'catalyst_draft_generated':
      case 'catalyst_draft_edited':
      case 'catalyst_used':
      case 'catalyst_dismissed': {
        const orderIdx = ++catalystOrderSeq;
        if (applyCatalystEvent(ev, p, { orderIdx })) drainParkedCatalyst();
        else parkedCatalyst.push({ ev, p, orderIdx });
        break;
      }

      default:
        break;
    }
  }
  noteCheckpointIssuer(issuerPrevEvId);
  if (lastFoldedEventId !== null) applyCancelAfter(lastFoldedEventId);
  // srv5 GC4 · srv6 C4/GC6: 원장 끝까지 초안이 도착하지 않아 대기 중이던 catalyst_dismissed를 원장 순서대로 정리 반영하고, 남은 대기 촉매 사건을 최종 배출한다
  if (parkedCatalyst.length) {
    parkedCatalyst.sort((a, b) => a.orderIdx - b.orderIdx);
    for (const item of [...parkedCatalyst]) {
      if (item.ev.kind === 'catalyst_dismissed') {
        applyCatalystEvent(item.ev, item.p, { finalPass: true, orderIdx: item.orderIdx });
        const idx = parkedCatalyst.indexOf(item);
        if (idx >= 0) parkedCatalyst.splice(idx, 1);
      }
    }
    drainParkedCatalyst();
  }
  flushPendingCancelsBefore(Infinity);
  for (const cp of cancelCheckpoints) {
    if (appliedCancelCp.has(cp)) continue;
    // GA6: 앵커가 사라진 과거 취소 체크포인트가 더 최신 삭제 · 취소 재발급을 덮어쓰지 않게 시각을 대조한다
    const cpMs = Date.parse(cp.ts || '');
    if (lastReissueTsMs > -Infinity && (!Number.isFinite(cpMs) || cpMs <= lastReissueTsMs)) continue;
    applyCancelCp(cp);
  }
  noteCheckpointIssuer(null);

  // 모든 차단 주제에 해당하는 도메인 오버레이 항목 선제 표면 동기화
  const blockedPaths = Object.keys(state.blocked_topics);
  if (blockedPaths.length) {
    for (const gd of GUIDE_DOMAINS) {
      for (const [k, entry] of Object.entries(state.domain_overlays[gd])) {
        if (entry.topic_path && blockedPaths.some(bp => isUnderTopicPath(entry.topic_path, bp))) {
          delete state.domain_overlays[gd][k];
        }
      }
    }
  }

  // 촉매 요약: 최근 7일 제안 수(기각 · 사용 포함), 상한 도달, 평균 수정 비율, L4 강점
  const foldNowMs = Date.parse(now);
  const weekRef = Number.isFinite(foldNowMs) ? foldNowMs : Date.now();
  // A2 · GA7 · GA13: 현재 에포크의 전체 제안 시각(파기 포함)을 보관하고, fold 시점 기준 최근 7일 수를 함께 낸다
  const allProposedTs = [...weeklyProposedTs.values()].filter(t => typeof t === 'string' && Number.isFinite(Date.parse(t)));
  state.catalyst.weekly_proposed_timestamps = allProposedTs;
  state.catalyst.weekly_proposed_count = allProposedTs.filter(t => {
    const ts = Date.parse(t);
    return Number.isFinite(ts) && ts > weekRef - CATALYST_WINDOW_MS && ts <= weekRef + 60_000;
  }).length;
  state.catalyst.weekly_cap_reached = state.catalyst.weekly_proposed_count >= CATALYST_WEEKLY_CAP;
  state.catalyst.funnel.avg_edit_ratio = catalystEditRatios.length
    ? Math.round((catalystEditRatios.reduce((a, b) => a + b, 0) / catalystEditRatios.length) * 10000) / 10000
    : 0;
  state.catalyst.l4_strengths = [...l4ByTemplate.values()].sort((a, b) => b.score - a.score || a.template_id.localeCompare(b.template_id));

  state.recent_receipts = state.recent_receipts.slice(-30);
  return state;
}

/**
 * 대표 본인 선택 토글이 켜진 경우, 개인 칸의 5개 형식 슬롯 화이트리스트만 회사 칸으로 동기화할 미러 사건 생성.
 */
function extractCompanySyncEvents(personalState, { now = new Date().toISOString(), idGen = null, targetWipeEpoch = 0 } = {}) {
  if (!personalState || personalState.compartment_id !== 'personal') return [];
  // GB7: 만 14세 미만 확인 대기(pending_under_14_confirm) · 접근 격리(access_quarantined) 중에도 회사 칸 복제를 차단한다
  if (!personalState.company_sync_enabled || personalState.pending_wipe || personalState.storage_frozen_under_14
    || personalState.pending_under_14_confirm || personalState.access_quarantined) return [];
  // C3 · CC1 · srv5 CC4: 회사 칸이 통째 삭제된 뒤(wipe_epoch >= 1)에도 새 미러 사건이 GB2에 버려지지 않고 기본 ID도 에포크별로 고유하게 만든다
  const companyEpoch = Number.isSafeInteger(targetWipeEpoch) && targetWipeEpoch >= 0 ? targetWipeEpoch : 0;
  // srv9 GD12: 기본 ID에 원본 사건 ID · 값의 짧은 결정론 해시를 붙여 같은 개인 판 번호의 오프라인 동시 변경끼리 충돌하지 않게 한다
  const shortHash = text => {
    let h = 0x811c9dc5;
    for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 0x01000193);
    return (h >>> 0).toString(36);
  };
  const gen = typeof idGen === 'function' ? idGen : (slot, srcEventId = null, value = null) => `sync-${slot}-${companyEpoch}-${personalState.memory_version}-${shortHash(`${srcEventId ?? ''}\u0000${value ?? ''}`)}`;
  const out = [];

  for (const slotKey of COMPANY_SYNC_WHITELIST) {
    if (slotKey === 'honorific') {
      // GC2: 실제 개인 honorific 설정 사건 ID를 기록해 개별 삭제 시 회사 칸 사본도 연쇄 물리 삭제되게 함
      if (!personalState.honorific_event_id) continue;
      out.push(createEvent({
        id: gen('honorific', personalState.honorific_event_id, personalState.persona.honorific),
        ts: now,
        kind: 'company_sync_mirrored',
        subject_id: personalState.subject_id,
        compartment_id: 'company',
        sensitivity_tag: 'work_strength',
        memory_version: personalState.memory_version,
        wipe_epoch: companyEpoch,
        source_personal_event_id: personalState.honorific_event_id,
        payload: {
          slot_key: 'honorific',
          value: personalState.persona.honorific,
          explicit_user_request: personalState.persona.honorific === 'casual',
        },
      }));
      continue;
    }
    const entry = personalState.universal_core?.[slotKey];
    if (!entry || !entry.value) continue;
    // GC1 · B5: 민감 원사실 · 제3자 꼬리표뿐 아니라 본문에 건강 민감 원사실이나 고위험 내용이 담긴 선언은 절대 회사 칸에 연동하지 않는다!
    if (entry.sensitivity_tag === 'sensitive_raw' || entry.sensitivity_tag === 'third_party' || entry.sensitivity_tag === 'sensitive_derived') {
      continue;
    }
    const normSyncVal = String(entry.value).normalize('NFKC');
    if (HEALTH_SENSITIVE_RAW_RE.test(normSyncVal) || FAMILY_PRIVATE_SENSITIVE_RE.test(normSyncVal) || SECRET_OR_PII_RE.test(normSyncVal) || runDeterministicGate({ text: normSyncVal, channel: 'in_app' }).blocked_high_risk) {
      continue;
    }
    out.push(createEvent({
      id: gen(slotKey, entry.event_id, String(entry.value)),
      ts: now,
      kind: 'company_sync_mirrored',
      subject_id: personalState.subject_id,
      compartment_id: 'company',
      sensitivity_tag: 'work_strength',
      memory_version: personalState.memory_version,
      wipe_epoch: companyEpoch,
      source_personal_event_id: entry.event_id,
      payload: {
        slot_key: slotKey,
        value: entry.value,
      },
    }));
  }
  return out;
}

/**
 * 개인 칸의 선언 개별 삭제 또는 통째 삭제 시 회사 칸 사본(source_personal_event_id 계보)을 즉시 연쇄 물리 삭제.
 */
function cascadePersonalDeletionToCompany(companyEvents = [], { deletedPersonalEventIds = [], wipeAllPersonal = false } = {}) {
  const targetSet = new Set(deletedPersonalEventIds || []);
  const purgedIds = [];
  const nextEvents = (companyEvents || []).map(ev => {
    if (!ev || typeof ev !== 'object' || ev.kind !== 'company_sync_mirrored') return ev;
    const srcId = ev.source_personal_event_id || ev.payload?.source_personal_event_id;
    if (wipeAllPersonal || (srcId && targetSet.has(srcId))) {
      purgedIds.push(ev.id);
      const { payload: _drop, ...meta } = ev;
      return { ...meta, purged: true, payload: null };
    }
    return ev;
  });
  return { events: nextEvents, purgedIds };
}
  return Object.freeze({ PROTECTED_NON_DELETABLE_KINDS, createEvent, stripDeletedPayloads, purgeForWipe, CATALYST_EVENT_KINDS, createEmptyCatalystState, collectCascadeCatalystEventIds, resolveVirtualIndices, foldLedger, extractCompanySyncEvents, cascadePersonalDeletionToCompany });
  })();
  // ── packages/motif/src/voice-vessel.mjs ──
  const __motif_voice_vessel = (() => {
  const { humanSlotLabel } = __motif_constants;
  const { FAMILY_PRIVATE_SENSITIVE_RE, HEALTH_SENSITIVE_RAW_RE, SECRET_OR_PII_RE, detectAgeSignal, detectOverDependenceSignal, extractSafeBoundaries, extractSafeBoundary, runDeterministicGate } = __motif_gate;
  const { checkWeeklyDriftCard, computeEffectivePersona } = __motif_persona;
  const { computeAffectLogicGear, selectNextExploration } = __motif_explore;
  const { createEvent } = __motif_ledger;
  const { adjustRejectionForLanguageBarrier, clampPersonaToTutorEnvelope, resolveEduSafetyAndScope, selectStrataRecommendations } = __motif_edu_adapter;
// SYNK 모티프 3단계 Pillar 3 — 모바일 · 웹 원버튼 음성 통합 창(1길 무장벽 그릇) 코어(외부 패키지 무의존 순수 ESM).
// - 음성 확신도 정규화(Safari 0 · 생략 → 0.70), 저확신 · 배경 방송 재확인
// - 고영향 4종(통째 삭제 · 영구 주제 차단 · 반말 전환 · 기존 선언 덮어쓰기)은 입력 방식 · 확신도와 무관하게 1탭 확인 전 0바이트
// - 동결 · 유예 · 격리 최우선 가드, 이번만 대화 0바이트, 외부 LLM 엄격 허용 목록(fail-closed), 월 예산 3구간
// - 복수 사건 기억 영수증, CAS 3토큰을 갖춘 주간 드리프트 카드, 결정론적 자연어 응답
// 설계 정본: docs/오리진/SYNK_모티프_3단계_확장설계.md 1절 7항 · 4-1절 · 5-2절








const VOICE_THRESHOLDS = Object.freeze({
  NORMAL_CONFIDENCE: 0.55,
  HIGH_IMPACT_CONFIDENCE: 0.82,
  UNAVAILABLE_FALLBACK: 0.7,
  BUDGET_SOFT_KRW: 4000,
  BUDGET_HARD_KRW: 5000,
});

// 설계서 5-2절 확정 문구(원문 고정) + 4-1절 이번만 대화 영구 변경 거부 안내
const VOICE_TEXT = Object.freeze({
  webTitle: 'SYNK 모티프',
  webSubtitle: '말 한마디로 시작하고 쓸수록 나에게 맞춰지는 AI 파트너',
  loginHeading: '로그인하고 내 모티프를 이어 쓰세요',
  loginNote: '휴대폰과 PC 어디서나 같은 기억과 말투로 바로 대화를 이어 갈 수 있습니다.',
  loginBtn: 'SYNK ID로 시작하기',
  logoutBtn: '로그아웃',
  compartmentPersonal: '개인',
  compartmentCompany: '회사',
  vesselVoice: '일상과 업무',
  vesselEdu: '한국어 학습',
  vesselCatalyst: '제안과 초안',
  voiceIdlePrompt: '버튼을 누르고 편하게 말씀해 주세요',
  voiceListening: '잘 듣고 있어요. 말씀이 끝나면 한 번 더 눌러 주세요',
  voiceUnsupported: '이 브라우저에서는 음성 인식을 지원하지 않아 아래 입력창으로 바로 대화할 수 있습니다.',
  ephemeralToggle: '이번만 대화 (기억에 남기지 않음)',
  largeTextToggle: '큰 글씨',
  themeToggleLight: '밝은 바탕',
  themeToggleDark: '어두운 바탕',
  settingsBtn: '맞춤 설정',
  day1Notice: '대화를 나누며 자주 쓰는 말투와 선호를 기억해 다음 답변을 더 편하게 맞춥니다. 원하지 않는 기억은 언제든 지울 수 있습니다.',
  receiptPrefix: '방금 그건 기억해 둘게요',
  receiptUndoBtn: '기억 취소',
  reconfirmLowConfidence: '조금 작게 들렸어요. 다시 한 번 말씀해 주시거나 글로 적어 주실래요?',
  reconfirmNoise: '주변 소리가 함께 들린 것 같아요. 방금 하신 말씀을 한 번만 다시 확인해 주실래요?',
  voiceConfirmYes: '네, 그렇게 할게요',
  voiceConfirmNo: '아니요, 그대로 둘게요',
  confirmPromptWipe: '현재 칸의 모티프 기억을 모두 삭제하는 유예 절차를 시작할까요? 30초 안에 언제든 취소할 수 있습니다.',
  confirmPromptBlock: '이 주제를 앞으로 다시 묻지 않도록 영구 차단할까요?',
  confirmPromptCasual: '앞으로 편하게 반말로 대화할까요?',
  confirmPromptOverwrite: '기존에 저장해 둔 선호를 방금 말씀하신 내용으로 바꿀까요?',
  adultConfirmChip: '성인 맞춤 대화와 관계, 가치관 기억 켜기',
  under14ConfirmPrompt: '만 14세 미만 학습자이신가요? 확인 전까지 새 기억 저장을 잠시 멈추고 있습니다.',
  under14ConfirmYes: '만 14세 미만입니다',
  under14ConfirmNo: '만 14세 이상입니다',
  weeklyDriftPrompt: '최근 대화 흐름에 맞춰 말투가 조금 달라졌습니다. 지금 느낌이 편하신가요?',
  weeklyDriftKeep: '딱 좋아요',
  weeklyDriftRollback: '원래대로',
  weeklyDriftAdjust: '직접 조절',
  e2eWebNotice: '솔리오에서 종단간 암호화가 켜져 있어 웹에서는 이번만 대화로만 이용할 수 있습니다.',
  eduTutorHeading: '함께 공부할 튜터를 골라 보세요',
  eduStrataHeading: '지금 급수에 맞는 다음 복습',
  eduLevelLabel: '현재 한국어 급수',
  eduNativeLangLabel: '설명 보조 언어',
  eduMinorNotice: '학습과 진로, 교우 중심으로 안전하게 대화합니다.',
  autoModelNote: '질문에 가장 잘 맞는 모델을 자동으로 골라 답합니다.',
  textInputPlaceholder: '말로 하거나 여기에 편하게 적어 주세요',
  sendBtn: '보내기',
  wipeRequestBtn: '이 칸 기억 통째 삭제',
  wipeCancelBtn: '삭제 취소',
  wipeFinalizeBtn: '30초 후 삭제 확정',
  wipeGraceNotice: '통째 삭제 유예가 진행 중입니다. 30초 안에 취소할 수 있습니다.',
  errAuth: '로그인 상태를 다시 확인해 주세요.',
  errCompanyRevoked: '회사 칸 접근 권한이 없어 개인 칸으로 전환합니다.',
  errE2eSealed: '솔리오에서 종단간 암호화가 켜져 있어 웹에서는 기억을 저장할 수 없습니다.',
  errLocked: '통째 삭제 유예나 연령 보호 상태라 기억을 저장할 수 없습니다.',
  errRateLimit: '요청이 잠시 몰렸습니다. 조금 뒤에 다시 시도해 주세요.',
  errUnavailable: '서버를 잠시 점검 중입니다. 잠시 후 다시 시도해 주세요.',
  errConflict: '다른 기기에서 기억이 바뀌었습니다. 최신 상태를 불러온 뒤 다시 시도해 주세요.',
  errDraftTooLong: '초안은 4,000자 이하로 입력해 주세요.',
  errSensitiveT1: '건강이나 질병 같은 민감한 상세 내용은 저장할 수 없습니다.',
  ephemeralBlockedMutation: '이번만 대화에서는 영구 설정을 바꾸지 않습니다',
});

const normalizeText = value => String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();

const HIGH_IMPACT_INTENTS = Object.freeze([
  'wipe_all',
  'permanent_topic_block',
  'switch_casual_honorific',
  'overwrite_core_declaration',
]);

const HIGH_IMPACT_RULES = Object.freeze([
  // GC6 · srv4 GC9 · srv5 CC2: 명시적 삭제 요청만 감지하고 과거/피동 진술('지워 버렸어/지워진')이나 쉼표가 섞인 비교 질문('통째 삭제, 개별 삭제 차이가 뭐야?')은 차단하지 않는다
  Object.freeze({
    intent: 'wipe_all',
    re: /(?:(?:기억|모티프|저장된\s*내용|회사\s*칸까지)(?:을|를|은|는|이|가|\s){0,4}(?:전부|모두|다)\s*(?:지워(?:\s*(?:줘|주세요|줄래|요)|(?=$|[\s,.!]))|삭제해(?:\s*(?:줘|주세요|줄래|요)|(?=$|[\s,.!]))|지워줘|삭제해줘)|(?:통째\s*삭제|모티프\s*초기화)(?!\s*(?:기능|방법|절차|차이|개념|정의|원리|설명|유예|가\s*뭐|은\s*뭐|는\s*뭐|란\s*무엇|이란))(?=\s*(?:해\s*(?:줘|주세요|줄래|요)|해줘|해주세요|할래|할게|하고\s*싶|시작|진행|부탁|원해|요청|실행|해(?=$|[\s,.!]))))/u,
    bareWholeRe: /^(?:통째\s*삭제|모티프\s*초기화)[.!]*$/u,
    negRe: /(?:(?:지워|삭제해)\s*달라는\s*(?:게|것이|뜻|말|얘기)이?\s*아니|(?:지우|삭제하|초기화하)지\s*마|(?:지워졌|삭제됐|초기화됐|지워\s*버렸|지워진|지워도\s*돼|삭제해도\s*돼)|(?:기능|차이|방법|절차|원리|개념).{0,16}(?:알려|설명|뭐|무엇|궁금))/u,
    promptKey: 'confirmPromptWipe',
  }),
  // GC7: '다시는 꺼내지 마세요'/'다시는 말하지 마'까지 영구 주제 차단으로 감지
  Object.freeze({ intent: 'permanent_topic_block', re: /(?:영구\s*차단|다시는\s*(?:묻지|꺼내지|말하지|얘기하지)\s*마|절대\s*(?:꺼내지|묻지)\s*마)/u, promptKey: 'confirmPromptBlock' }),
  Object.freeze({ intent: 'switch_casual_honorific', re: /(?:반말로\s*(?:해|바꿔)|(?<![가-힣])말\s*놔|편하게\s*반말)/u, promptKey: 'confirmPromptCasual' }),
  Object.freeze({ intent: 'overwrite_core_declaration', re: /(?:기존\s*설정\s*(?:바꾸|지우)|선호\s*전부\s*바꿔)/u, promptKey: 'confirmPromptOverwrite' }),
]);

// srv9 GD13: 삭제 요청 뒤 문장의 철회 · 취소 표현
const WIPE_RETRACT_RE = /(?:(?:^|\s)아니(?:요|야)?(?=$|[\s,.!])|(?:지우|삭제하)지\s*(?:마|말)|취소|안\s*지울래|놔\s*둬|그냥\s*둬)/u;
// srv9 GF5: 개인 칸과 함께 회사 칸까지 지우라는 명시적 연쇄 삭제
const WIPE_COMPANY_CASCADE_RE = /(?:회사\s*(?:칸|기억|쪽)\s*(?:까지(?:도)?|도(?:요)?)(?![가-힣])|(?:개인|내)\s*(?:칸|기억)?\s*(?:이랑|랑|과|와|하고|및|·|\/|,)\s*회사|회사\s*(?:칸|기억)?\s*(?:이랑|랑|과|와|하고|및|·|\/|,)\s*개인)/u;
// srv10 CD1 · D2 · srv10-r2 Q2/Q6: 회사 칸 제외 · 개인 칸만 · 회사 칸 상태 의문은 연쇄 삭제로 보지 않는다(문장 · 절 단위로 본다)
const COMPANY_EXCLUDE_RE = /회사\s*(?:칸|기억|쪽)?\s*(?:까지(?:도)?|도|은|는)?\s*(?:지우지(?:는)?\s*(?:말|마)|삭제하지(?:는)?\s*(?:말|마)|건드리지(?:는)?\s*(?:말|마)|빼고|제외|말고|놔두|남기|냅두|그대로\s*(?:두|둬)|유지)/u;
const PERSONAL_ONLY_CURRENT_RE = /(?:개인|내)\s*(?:칸|기억)?\s*만(?![가-힣])(?!\s*(?:말고|아니|제외|빼고|(?:지우|삭제하)지\s*(?:마|말)))/u;
// srv10-r3 Claude #3 · GA2/GA3: 지금 삭제 명령 동사가 없는 순수 과거 완료 절('어제는 개인 기억만 지웠어')만 개인 한정 · 회사 제외 · 연쇄 판정에서 건너뛴다
const CURRENT_DELETE_CMD_RE = /(?:지워|삭제해|비워|없애|날려|다\s*지우|전부\s*지우|모두\s*삭제)/u;
const PAST_ONLY_VERB_RE = /(?:지웠|삭제했|비웠|정리했|두기로\s*했|놔뒀|남겼)/u;
const isPastOnlySeg = seg => PAST_ONLY_VERB_RE.test(seg) && !CURRENT_DELETE_CMD_RE.test(seg);
// srv10-r3 Claude #2 · GA1: 회사 칸 상태 의문('회사 기억도 지워져요?')은 연쇄 삭제 요청이 아니다. 공손한 부탁 의문('같이 지워 줄래?')은 요청으로 본다
const WIPE_COMPANY_ASK_RE = /(?:지워지|지워져|지워질|지워집|삭제되|삭제돼|삭제될|삭제됩|없어지|없어져|없어질|날아가|날아갈)(?:나|니|는지|요|까|니까|\s*거(?:야|예요|에요|인가)|(?=\s*[?？]|$))/u;
const WIPE_POLITE_REQUEST_RE = /(?:지워|삭제해|비워|없애|날려)\s*(?:줄래|주실래|주세요|줘|주겠|줄\s*수\s*있)/u;
const isStatusQuestion = seg => WIPE_COMPANY_ASK_RE.test(seg) || (/[?？]\s*$/.test(seg) && !WIPE_POLITE_REQUEST_RE.test(seg));
const wantsCompanyCascade = raw => {
  const segs = String(raw ?? '').split(/(?<=[.!?？])\s+|\r?\n+|(?<!(?:개인|내|회사)(?:\s*(?:칸|기억|쪽))?),\s*/u).map(normalizeText).filter(Boolean);
  if (segs.some(seg => !isPastOnlySeg(seg) && COMPANY_EXCLUDE_RE.test(seg))) return false;
  if (segs.some(seg => !isPastOnlySeg(seg) && PERSONAL_ONLY_CURRENT_RE.test(seg))) return false;
  return segs.some(seg => !isStatusQuestion(seg) && !isPastOnlySeg(seg) && WIPE_COMPANY_CASCADE_RE.test(seg));
};

// GA12 · GA17 · GE1 · D2 · srv6 C2/C3/GC2: FAMILY_PRIVATE_SENSITIVE_RE · SECRET_OR_PII_RE는 gate.mjs 정본을 공유한다

/**
 * 고영향 발화 감지(CA1 · GA16 · GC6 · srv4 GC9 · srv5 CC2 · srv6 GC7). 첫 번째로 걸린 영구 변경 의도와 만 14세 미만 본인 단서를 따로 돌려준다.
 */
function detectHighImpactVoiceIntent(text) {
  const rawNorm = String(text ?? '').normalize('NFKC').trim();
  const wholeNorm = normalizeText(rawNorm);
  const sentences = rawNorm
    ? rawNorm.split(/(?<=[.!?\uFF1F])\s+|\r?\n+/u).map(normalizeText).filter(Boolean)
    : [];
  const clauses = rawNorm
    ? rawNorm.split(/(?<=[.!?\uFF1F])\s+|\r?\n+|,\s+/u).map(normalizeText).filter(Boolean)
    : [];
  const intents = clauses.length
    ? HIGH_IMPACT_RULES.filter(r => {
      if (r.bareWholeRe && r.bareWholeRe.test(wholeNorm)) return true;
      const hitIdx = sentences.findLastIndex(sent => {
        const subClauses = sent.split(/,\s+|\s+(?:그리고|근데|그런데|하지만|다만)\s+/u).map(normalizeText).filter(Boolean);
        // srv6-r2 GA7: 같은 문장 뒷절에 명시적 자기 취소('아니 지우지 마세요')가 있으면 앞절의 삭제 요청을 취소한다
        if (r.intent === 'wipe_all' && subClauses.length > 1) {
          const lastIdx = subClauses.length - 1;
          const hasExplicitSelfCancel = subClauses.some((c, idx) => idx > 0 && /(?:아니|잠깐|취소|그만|말고).{0,12}(?:지우지\s*(?:마|말)|삭제하지\s*(?:마|말)|지우지|삭제하지|안\s*할래|취소)/u.test(c) && idx === lastIdx);
          if (hasExplicitSelfCancel) return false;
        }
        return subClauses.some(c => r.re.test(c) && !(r.negRe && r.negRe.test(c)));
      });
      // srv9 GD13: 삭제 요청 뒤 문장에서 철회하면('… 지워 주세요. 아니, 지우지 마세요.') 삭제 의도를 취소한다
      if (hitIdx >= 0 && r.intent === 'wipe_all' && sentences.slice(hitIdx + 1).some(sent => WIPE_RETRACT_RE.test(sent))) return false;
      return hitIdx >= 0;
    }).map(r => r.intent)
    : [];
  // GA16: 줄바꿈 경계를 보존한 원문으로 연령 단서를 감지한다(앞 줄 본인 단서가 뒷 줄 제3자 단서에 지워지지 않게)
  const under_14_candidate = rawNorm ? detectAgeSignal(rawNorm)?.signal === 'under_14_candidate' : false;
  const intent = intents[0] || null;
  const rule = intent ? HIGH_IMPACT_RULES.find(r => r.intent === intent) : null;
  return {
    intent,
    intents,
    high_impact: intent !== null,
    under_14_candidate,
    confirmation_prompt: rule ? VOICE_TEXT[rule.promptKey] : null,
  };
}

const BROADCAST_STYLE_RE = /(?:앵커|기자입니다|뉴스(?:입니다|를\s*전해)|속보입니다|일기예보|기상청|강수\s*확률|홈쇼핑|지금\s*바로\s*주문|주문\s*전화|상담원\s*연결|채널\s*고정|시청자\s*여러분|전해\s*드렸습니다|보도에\s*따르면|특가\s*방송|구성\s*그대로)/u;

/**
 * 1길 음성 입력 안전 관문(CA1 · CA9 · A6 · GA8).
 */
function evaluateVoiceUtterance({
  text,
  inputMode = 'text',
  confidence = null,
  backgroundNoise = false,
  ephemeral = false,
  state = null,
  ageStatus = null,
  trialTier = null,
} = {}) {
  const rawNorm = String(text ?? '').normalize('NFKC').trim();
  const clean = normalizeText(rawNorm);
  const isVoice = inputMode === 'voice';
  let confidence_unavailable = false;
  let effectiveConfidence = 1;
  let negativeConfidence = false;
  if (isVoice) {
    // A4 · A9 · CA4: 생략 · 빈 문자열 · NaN · 0(Safari)만 0.70으로 정규화하고, 음수는 깨진 값이라 재확인을 강제한다
    if (
      confidence === null || confidence === undefined
      || (typeof confidence === 'string' && confidence.trim() === '')
      || Number.isNaN(Number(confidence))
      || Number(confidence) === 0
    ) {
      confidence_unavailable = true;
      effectiveConfidence = VOICE_THRESHOLDS.UNAVAILABLE_FALLBACK;
    } else if (Number(confidence) < 0) {
      negativeConfidence = true;
      effectiveConfidence = 0;
    } else {
      effectiveConfidence = Math.max(0, Math.min(1, Number(confidence)));
    }
  }
  const hi = detectHighImpactVoiceIntent(rawNorm);
  // A5 · GA10: state가 주어졌고 저장된 기존 선언이 하나도 없으면 overwrite_core_declaration 정규식만으로 확인창을 띄우지 않는다
  const hasStoredCore = !state
    || Object.keys(state.universal_core || {}).length > 0
    || (Array.isArray(state.forbidden_lines) && state.forbidden_lines.length > 0);
  const effectiveIntents = hi.intents.filter(i => i !== 'overwrite_core_declaration' || hasStoredCore);
  const effectiveIntent = effectiveIntents[0] || null;
  const effectiveRule = effectiveIntent ? HIGH_IMPACT_RULES.find(r => r.intent === effectiveIntent) : null;
  const effectivePrompt = effectiveRule ? VOICE_TEXT[effectiveRule.promptKey] : null;
  const base = {
    input_mode: isVoice ? 'voice' : 'text',
    confidence_unavailable,
    effective_confidence: effectiveConfidence,
    high_impact_intent: effectiveIntent,
    under_14_detected: hi.under_14_candidate,
    pending_action: null,
    confirmation_prompt: null,
    prompt: null,
  };

  if (isVoice && (negativeConfidence || effectiveConfidence < VOICE_THRESHOLDS.NORMAL_CONFIDENCE)) {
    return { ...base, action: 'reconfirm', reason: 'LOW_CONFIDENCE', store_allowed: false, prompt: VOICE_TEXT.reconfirmLowConfidence };
  }
  if (isVoice && (backgroundNoise === true || (BROADCAST_STYLE_RE.test(clean) && [...clean].length >= 180))) {
    return { ...base, action: 'reconfirm', reason: 'BACKGROUND_NOISE', store_allowed: false, prompt: VOICE_TEXT.reconfirmNoise };
  }
  if (effectiveIntent) {
    if (ephemeral === true) {
      return {
        ...base,
        action: 'ephemeral_blocked_mutation',
        reason: 'EPHEMERAL_NO_MUTATION',
        store_allowed: false,
        prompt: VOICE_TEXT.ephemeralBlockedMutation,
      };
    }
    // srv10-r2 Q2/Q6: 회사 칸까지 지우는 확인은 그 사실을 확인 문구에 함께 밝힌다
    const cascadeCompany = effectiveIntent === 'wipe_all' && wantsCompanyCascade(rawNorm);
    const cascadePrompt = cascadeCompany && typeof effectivePrompt === 'string' ? `${effectivePrompt} (회사 칸 기억도 함께 삭제됩니다)` : effectivePrompt;
    return {
      ...base,
      action: 'confirm_high_impact',
      reason: 'HIGH_IMPACT_REQUIRES_TAP',
      store_allowed: false,
      // 확신도가 고영향 하한(0.82)을 넘어도 1탭 확인 전에는 절대 실행하지 않는다(GA8)
      meets_high_impact_confidence: effectiveConfidence >= VOICE_THRESHOLDS.HIGH_IMPACT_CONFIDENCE,
      pending_action: { type: effectiveIntent, kind: effectiveIntent, intents: effectiveIntents, requires: 'confirm_voice_action',
        ...(cascadeCompany ? { cascade_company: true } : {}) },
      confirmation_prompt: cascadePrompt,
      prompt: cascadePrompt,
      choices: [
        { id: 'confirm', label: VOICE_TEXT.voiceConfirmYes },
        { id: 'cancel', label: VOICE_TEXT.voiceConfirmNo },
      ],
    };
  }
  // A1 · A2 · CA2 · GA9: 지금 저장된 선언(state.universal_core)과 다른 값으로 바꾸는 발화는 1탭 확인 전 0바이트
  if (ephemeral !== true && state && typeof state === 'object') {
    const overwrite = findCoreDeclarationOverwrite({ text: rawNorm, state, ageStatus, trialTier });
    if (overwrite) {
      return {
        ...base,
        action: 'confirm_high_impact',
        reason: 'HIGH_IMPACT_REQUIRES_TAP',
        store_allowed: false,
        events_to_append: [],
        high_impact_intent: 'overwrite_core_declaration',
        meets_high_impact_confidence: effectiveConfidence >= VOICE_THRESHOLDS.HIGH_IMPACT_CONFIDENCE,
        pending_action: {
          type: 'overwrite_core_declaration',
          kind: 'overwrite_core_declaration',
          intents: ['overwrite_core_declaration'],
          slot_key: overwrite.slot_key,
          value: overwrite.value,
          requires: 'confirm_voice_action',
        },
        confirmation_prompt: VOICE_TEXT.confirmPromptOverwrite,
        prompt: VOICE_TEXT.confirmPromptOverwrite,
        choices: [
          { id: 'confirm', label: VOICE_TEXT.voiceConfirmYes },
          { id: 'cancel', label: VOICE_TEXT.voiceConfirmNo },
        ],
      };
    }
  }
  return { ...base, action: 'proceed', reason: null, store_allowed: ephemeral !== true };
}

/**
 * 발화에서 뽑힌 core_declared가 이미 다른 값으로 저장된 슬롯을 덮어쓰는지 확인한다(첫 번째 충돌만 돌려준다).
 */
function findCoreDeclarationOverwrite({ text, state, ageStatus = null, trialTier = null }) {
  const core = state?.universal_core && typeof state.universal_core === 'object' ? state.universal_core : null;
  if (!core) return null;
  const decl = extractTurnMemoryDeclarations({
    text,
    compartmentId: state.compartment_id,
    ageStatus: ageStatus || state.age_status || 'unknown',
    trialTier: trialTier || state.trial_tier || 'T1',
    now: '1970-01-01T00:00:00.000Z',
    idGen: tag => `probe-${tag}`,
    subjectId: state.subject_id,
  });
  for (const ev of decl.events) {
    if (ev.kind !== 'core_declared') continue;
    const slotKey = ev.payload?.slot_key;
    const existing = slotKey ? core[slotKey] : null;
    const prev = existing && typeof existing === 'object' ? existing.value : existing;
    if (typeof prev === 'string' && prev.trim() && normalizeText(prev) !== normalizeText(ev.payload.value)) {
      return { slot_key: slotKey, value: ev.payload.value };
    }
  }
  return null;
}

// CC2 · GC6 · GC7: 낱말 경계와 한국어 조사를 정밀화해 '삼성전자 주가는 얼마예요?'는 잡고 '맥주가/비와 눈의 차이/약속보다' 일상 오탐은 제거한다
const REALTIME_RULES = Object.freeze([
  Object.freeze({ kind: 'stock', re: /(?:(?<![가-힣])주가(?:$|[\s,.!?]|(?:은|는|이|가|을|를|도|만|의|와|과)(?=$|[\s,.!?]))|주식\s*시세|(?<![가-힣])종가(?:$|[\s,.!?]|(?:은|는|이|가|을|를|도|만)(?=$|[\s,.!?]))|시가\s*총액|코스피\s*지수|코스닥\s*지수|나스닥\s*지수)/u }),
  // srv5 GC9 · srv6 C1 · srv6 GC8 · srv6-r2 CA2/GA8: 일반 '환율 알려/궁금/보여/확인/변동/어떻게 돼요?'와 통화명+환율 실시간 조회를 모두 잡되, 개념 질문('환율의 뜻', '원 달러 환율이 뭔지')만 통과시킨다
  Object.freeze({ kind: 'fx', re: /(?:(?:오늘|지금|현재|최신|실시간|요즘)\s*(?:[가-힣A-Za-z]+\s*){0,2}(?:환율|달러\s*시세|엔화\s*시세)|(?:달러|엔화|유로|위안|원\s*달러|원달러|미국|일본|중국|유럽)?\s*환율(?:이|은|는|을|를)?\s*(?:얼마|몇|어때|어떨까|어떻게\s*돼|어떻게\s*되|시세|변동|오르|내리|떨어|올랐|내렸|떨어졌)|(?:달러|엔화|유로|위안)\s*(?:시세|얼마)|(?:(?:달러|엔화|유로|위안|원\s*달러|원달러|미국|일본|중국|유럽)\s*)?환율(?:이|은|는|을|를)?\s*(?:좀\s*)?(?!.*(?:뜻|의미|개념|정의|원리|무엇|뭔지|뭔가요|뭐야))(?:알려|궁금|보여|확인|변동))/u }),
  Object.freeze({ kind: 'crypto', re: /(?:코인\s*시세|비트코인\s*(?:가격|시세|얼마)|이더리움\s*(?:가격|시세|얼마)|가상\s*화폐\s*시세)/u }),
  Object.freeze({ kind: 'weather', re: /(?:(?:오늘|내일|모레|지금|현재|이번\s*주|주말)(?:\s+[가-힣A-Za-z0-9]{1,10}){0,2}\s*날씨|날씨(?:가|는|도|을|를)?\s*(?:좀\s*)?(?:어때|어떨까|알려|예보|궁금|보여|확인)|기온\s*(?:몇|얼마)|(?<![가-힣])비(?:가\s*(?:와(?!서|도)|오나|올까|오는지|내리(?:나|는지|고\s*있나)|내릴까)|\s+(?:오나|올까|오는지|내리(?:나|는지|고\s*있나)|내릴까|와(?=$|\s*[?？!])))|미세\s*먼지\s*(?:어때|농도))/u }),
  Object.freeze({ kind: 'price', re: /(?:(?:최신|현재|지금|오늘|실시간|요즘)\s*(?:가격|시세|금값|유가|기름값)|(?:금값|유가|기름값)\s*(?:얼마|어때))/u }),
  Object.freeze({ kind: 'news', re: /(?:(?<![가-힣])속보|(?:최신|오늘|지금|실시간)\s*뉴스|방금\s*(?:나온|뜬)\s*소식)/u }),
]);

/**
 * 실시간 주가 · 환율 · 코인 시세 · 날씨 · 최신 가격 · 속보 질의 감지(출처 없는 수치 지어내기 방지).
 */
function detectUnverifiedRealtimeFactQuery(text) {
  const clean = normalizeText(text);
  if (!clean) return { detected: false, kind: null, kinds: [] };
  // srv6 C1 · GC8: 문장·절 단위로 평가해 '오늘 달러 환율이 얼마인지 알려 주고, 환율의 뜻도 설명해 주세요'의 앞 절 실시간 조회가 뒤 절 '뜻'에 가려지지 않게 한다
  const clauses = clean.split(/(?<=[.!?\uFF1F])\s+|,\s+|(?<=주고|하고)\s+/u).map(s => s.trim()).filter(Boolean);
  const probes = clauses.length > 1 ? [...clauses, clean] : [clean];
  const kinds = REALTIME_RULES.filter(r => probes.some(p => r.re.test(p))).map(r => r.kind);
  return { detected: kinds.length > 0, kind: kinds[0] || null, kinds };
}

/**
 * 월 예산 3구간 모델 티어(CA5 · GA6). 안전 게이트 응답은 예산 컷오프와 무관하게 늘 결정론적 고정 안내로 나간다.
 */
function resolveModelTier({ budgetState = {}, categoryId = 'neutral_default', highRiskGate = null } = {}) {
  const safetyGated = !!(highRiskGate && (highRiskGate.blocked_high_risk === true || highRiskGate.caution_mode === true));
  const b = budgetState && typeof budgetState === 'object' && !Array.isArray(budgetState) ? budgetState : {};
  // CA3: 예산 상태는 0 이상 유한 숫자가 명시돼 있을 때만 믿는다(빈 객체 · 누락 · NaN · 음수 · 문자열은 fail-closed)
  const rawSpent = [b.monthlySpentKrw, b.monthly_spent_krw, b.spentKrw, b.spent_krw, b.spent].find(v => v !== undefined && v !== null);
  if (typeof rawSpent !== 'number' || !Number.isFinite(rawSpent) || rawSpent < 0) {
    if (safetyGated) {
      return { tier: 'safety_fixed', budget_tier: 'deterministic_only', llm_eligible: false, safety_gate_exempt: true, budget_invalid: true, spent_krw: null };
    }
    return { tier: 'deterministic_only', budget_tier: 'deterministic_only', llm_eligible: false, safety_gate_exempt: false, budget_invalid: true, spent_krw: null };
  }
  const spent = rawSpent;
  let tier;
  let llm_eligible;
  if (spent < VOICE_THRESHOLDS.BUDGET_SOFT_KRW) {
    tier = 'standard';
    llm_eligible = true;
  } else if (spent < VOICE_THRESHOLDS.BUDGET_HARD_KRW) {
    tier = categoryId === 'warm_companion' ? 'ultra_light_companion' : 'minimal_declared';
    llm_eligible = true;
  } else {
    tier = 'deterministic_only';
    llm_eligible = false;
  }
  if (safetyGated) {
    return { tier: 'safety_fixed', budget_tier: tier, llm_eligible: false, safety_gate_exempt: true, spent_krw: spent };
  }
  return { tier, budget_tier: tier, llm_eligible, safety_gate_exempt: false, spent_krw: spent };
}

// ── 자연 발화 기억 선언 추출(보수적) ──
// A2 · CA2 · GA5 · GA9 · CC3: 영구 선언은 지속 의도 또는 단어 경계가 맞는 명시 선호 표현(지원해/불편해 오탐 차단)이 있을 때 뽑는다
const PREF_CUE_RE = /(?:앞으로|이제부터|지금부터|항상|(?:^|\s)늘(?=\s)|기본으로|기본값으로|매번|언제나|평소에|늘상|계속\s*(?:그렇게|이렇게)|선호(?:해요|합니다|해)|좋아(?:해요|합니다|해)|(?<![가-힣])원(?:해요|합니다|해)|(?<![가-힣])편(?:해요|합니다|해)|취향)/u;
// GC24 · D5 · GD14 · CC1 · srv4 GC10 · srv5 GC8 · C4 · srv6 C6 · GC9: 긍정 연결 경계('알려/요약해/보여/써/적어/나눠 주고')와 '피해 주세요' 부정을 모두 반영한다
const NEGATED_DECL_RE = /(?:짧게|간결하게|핵심만|자세히|길게|풀어서|결론(?:부터|을\s*먼저|\s*먼저)|번호|목록|단계별)(?:(?!(?:(?:해|답해|말해|설명해|정리해|알려|요약해|보여|써|적어|나눠)\s*주(?:고|시고)|(?:하고|답하고|말하고|설명하고|정리하고|알리고|요약하고|쓰고|적고|나누고)\s))[^,.!?]){0,18}?(?:(?:하지|답하지|설명하지|정리하지|말하지|쓰지)(?:는|도|만)?\s*(?:말고|마세요|마라|마요|마쇼|마|않게|않도록|않아도|않았으면|않으면|않는|않을|않고|않으려|말았으면)|(?:하면|답하면|설명하면|정리하면|말하면|쓰면)\s*안\s*(?:돼|되)|지(?:는|도|만)?\s*(?:마세요|마라|마요|마|말아|않게|않도록|않아도|않았으면|않는|않을|않고)|피해\s*(?:줘|주|요|서)|피하(?:고|면|는|게)|말고|말아|아니라|안\s*(?:해|했으면|돼|되)|싫어|별로|원치\s*않|원하지\s*않)/gu;
// 일회성 요청(이 문장만 · 이번만 · 오늘만 · 이번 주만 · 하루만 · 임시로 등)은 문장 단위로만 건너뛴다(GA4 · GD15 · srv5 GC7)
const ONE_OFF_RE = /(?:이\s*(?:문장|문단|글|답변|대답|질문|요청|부분|건)\s*만|이번\s*(?:만|에만|한\s*번만|(?:답변|대답|질문|요청|설명|초안|차례|글|문장|식단|끼니|운동|주)\s*만)|오늘\s*(?:만|(?:아침|점심|저녁|식단|운동)\s*만)|하루만|며칠만|당분간만|잠깐만|임시로|지금만|이것만|이거만|요것만|여기만|딱\s*한\s*번만|한\s*번만)/u;
const NON_ANSWER_LENGTH_TARGET_RE = /(?:영상|쇼츠|숏폼|릴스|동영상|클립|노래|음악|곡|운동|루틴|휴식|회의|미팅|발표|강의|수업|일정|여행|머리|머리카락|바지|치마|소매|소설|시나리오|광고|대본)/u;
const ANSWER_LENGTH_CONTEXT_RE = /(?:답변|대답|응답|설명|정리|요약|브리핑|피드백|말투|대화|말해|말씀|알려|답해)/u;
const DECL_RULES = Object.freeze([
  // CC2: 일상 동사('머리를 짧게 자를 거야') 오탐을 막기 위해 답변·설명·정리·받기 문맥이 함께 있을 때만 answer_length로 추출한다
  Object.freeze({ slot: 'answer_length', re: /(?:(?:짧게|간결하게|핵심만)\s*(?:답|말|설명|정리|알려|써|적어|보여|요약|받|부탁|해\s*(?:줘|주)|줘|주세요)|(?:답변|대답|설명|정리|요약).{0,10}(?:짧게|간결하게|핵심만)|(?:간결하게|핵심만)\s*(?:좋아|선호|편해|원해))/u, value: '짧고 간결하게', needsCue: true }),
  Object.freeze({ slot: 'answer_length', re: /(?:자세히|길게|풀어서)\s*(?:설명|답|말|알려)/u, value: '자세히 풀어서', needsCue: true }),
  Object.freeze({ slot: 'conclusion_order', re: /결론(?:부터|을\s*먼저|\s*먼저)/u, value: '결론 먼저', needsCue: true }),
  // srv4 CC2: '전화번호 정리해 줘', '할 일 목록 정리해 줘' 오탐을 막기 위해 단어 경계와 조사('로/으로') 또는 '번호 목록/단계별'을 요구한다
  Object.freeze({ slot: 'answer_structure', re: /(?<![가-힣])(?:(?:번호|목록)\s*(?:로|으로)|단계별\s*(?:로|으로)?|번호\s*목록\s*(?:으로|로)?)\s*(?:정리|답|보여|나눠)/u, value: '번호 목록으로 정리', needsCue: true }),
]);
// srv4 CC1 · srv4 GC12: 의문문('넌 매일 뭐 해?') · 상태 형용사('매일 너무 심심해') 오탐을 막고, 작업 동사까지 정규화해 과업 변경을 정확히 구별한다
const RECURRING_VERB_LABEL = Object.freeze({
  해요: '하기', 합니다: '하기', 해: '하기',
  써요: '쓰기', 씁니다: '쓰기',
  작성해요: '작성', 작성합니다: '작성',
  보내요: '보내기', 보냅니다: '보내기',
  만들어요: '만들기', 만듭니다: '만들기',
  정리해요: '정리', 정리합니다: '정리',
  검토해요: '검토', 검토합니다: '검토',
  공유해요: '공유', 공유합니다: '공유',
  기록해요: '기록', 기록합니다: '기록',
  보고해요: '보고', 보고합니다: '보고',
  진행해요: '진행', 진행합니다: '진행',
  복습해요: '복습', 복습합니다: '복습',
  확인해요: '확인', 확인합니다: '확인',
  공부해요: '공부', 공부합니다: '공부',
  운동해요: '운동', 운동합니다: '운동',
  제출해요: '제출', 제출합니다: '제출',
});
const RECURRING_RE = /(매주|매일|매달|매월|주마다|날마다)\s+([^,.!?\uFF1F\n]{2,30}?)(?:(?:\s*(?:을|를)\s*(해요|합니다|해))|\s*(?:을|를)?\s*(써요|씁니다|작성해요|작성합니다|보내요|보냅니다|만들어요|만듭니다|정리해요|정리합니다|검토해요|검토합니다|공유해요|공유합니다|기록해요|기록합니다|보고해요|보고합니다|진행해요|진행합니다|복습해요|복습합니다|확인해요|확인합니다|공부해요|공부합니다|운동해요|운동합니다|제출해요|제출합니다))(?=$|[\s,.!?\uFF1F])/u;
// srv8 GD12: 문장의 주어가 제3자(팀장님 · 동료 · 가족 등)이면 본인 반복 과업으로 저장하지 않는다
const THIRD_PARTY_SUBJECT_RE = /(?:^|\s)(?:팀장님|부장님|과장님|대표님|사장님|동료|친구|아내|남편|배우자|동생|형|오빠|누나|언니|어머니|아버지|엄마|아빠|부모님|선생님|교수님|아이|아들|딸|직원)(?:께서|이|가|은|는)(?=$|\s)/u;
// srv8-r2 Q54: 문두 주어를 가려 본인 과업과 제3자 과업을 나눈다(1인칭 주어 문장 속 '팀장님이 시킨 대로' 같은 종속절은 본인 과업이다)
const FIRST_PERSON_HEAD_RE = /^(?:(?:저|나|우리|저희)(?:는|도|만)|(?:내|제|우리|저희)가|난)(?=\s)(?!\s+알기로)/u;
const LEADING_ADVERB_RE = /^(?:(?:(?:제|내)가\s+알기로|그리고|그래서|그런데|근데|그럼|사실|음|아|참|혹시|매일|매주|매달|매월|주마다|날마다|요즘|요새|최근|평소|보통|주로|항상|늘|대개|가끔|자주|오늘|내일|어제|지금|현재|이제|이번\s*주|다음\s*주|평일|주말|아침|점심|저녁|오전|오후|새벽|밤|[월화수목금토일]요일)(?:마다|에는|에|은|는|엔)?\s+)+/u;
const THIRD_PARTY_ROLE_HEAD_RE = /^(?:[가-힣]{1,4}\s+)?(?:씨|님|사원|주임|대리|과장|차장|부장|팀장|실장|본부장|이사|대표|사장|매니저|선배|후배|상사|비서|동료|팀원)(?:님)?(?:께서|이|가|은|는)(?=\s)/u;
const NAME_HEAD_RE = /^([가-힣]{2,4}?)(께서|이|가|은|는)(?=\s)/u;
const NON_PERSON_HEAD_RE = /(?:매일|매주|매달|매월|주로|보통|회사|업무|보고서|견적서|제안서|계획서|기획서|계약서|문서|서류|자료|일정|회의|회의록|기록|일지|일기|메일|이메일|메시지|답장|답변|견적|매출|주문|재고|영수증|장부|가계부|목록|메모|숙제|과제|수업|강의|시험|공부|복습|예습|운동|산책|청소|빨래|요리|식사|독서|영어|수학|한국어|단어|발표|영상|사진|콘텐츠|게시물|블로그|뉴스|날씨|시간|주말|평일|아침|점심|저녁|오전|오후|새벽|퇴근|출근|하루|이번|다음|요즘|최근|평소|현재|지금|나머지|부분|내용|작업|프로젝트|결과|상황|문제|이유|목표|습관|루틴|컨디션|기분|마음|건강|가게|매장|학교|학원|사무실|우리|저희|본인|혼자|이것|그것|저것|여기|거기|틈틈|일일|나날|곰곰|낱낱|다같|하루같)$/u;
const ADNOMINAL_STEM_RE = /(?:[가-힣]{2}하|있|없|되|끝나|일어나|지나|만나|다니|나오|돌아오|읽|먹|듣|걷|씻)$/u;
const SUBORDINATE_TAIL_RE = /(?:면|(?<!에)서|때|뒤|후|니까|도록|느라|전에|대로)$/u;
const endsAdnominal = token => {
  if (/(?:는|던)$/u.test(token)) return true;
  const cp = token.codePointAt(token.length - 1) || 0;
  const jong = cp >= 0xAC00 && cp <= 0xD7A3 ? (cp - 0xAC00) % 28 : 0;
  return (jong === 4 || jong === 8) && !/(?:은|을|를)$/u.test(token);
};

// 절 머리의 주어 판정: 'first'(본인) · 'third'(제3자) · 'third_embedded'(제3자가 종속절 주어일 수 있음) · null(주어 없음)
function clauseSubjectKind(rawClause) {
  const clause = rawClause.trim().replace(LEADING_ADVERB_RE, '');
  if (FIRST_PERSON_HEAD_RE.test(clause)) return 'first';
  const role = THIRD_PARTY_ROLE_HEAD_RE.exec(clause);
  const titled = THIRD_PARTY_SUBJECT_RE.exec(clause);
  const known = role || titled;
  if (known) {
    const next = clause.slice(known.index + known[0].length).trim().split(/\s+/u);
    if (/^(?:매주|매일|매달|매월|주마다|날마다)$/u.test(next[0] || '')) return 'third';
    return next.slice(0, 2).some(t => SUBORDINATE_TAIL_RE.test(t) || endsAdnominal(t)) ? 'third_embedded' : 'third';
  }
  const named = NAME_HEAD_RE.exec(clause);
  if (!named || NON_PERSON_HEAD_RE.test(named[1]) || (named[2] === '이' && /없$/u.test(named[1]))) return null;
  const rest = clause.slice(named[0].length).trim();
  const next = rest.split(/\s+/u);
  const beforeRecurring = /^(?:매주|매일|매달|매월|주마다|날마다)$/u.test(next[0] || '');
  if (named[2] === '는' && ADNOMINAL_STEM_RE.test(named[1]) && !beforeRecurring) return null;
  // '시간이 나면 매일 …'처럼 조건 · 까닭 절의 주어는 과업의 주인이 아니다
  if (!beforeRecurring && next.slice(0, 2).some(t => SUBORDINATE_TAIL_RE.test(t))) return null;
  // '영수증은 매일 표로 정리해요'처럼 목적어가 따로 없는 은/는은 주어가 아니라 과업 대상이다
  if ((named[2] === '은' || named[2] === '는') && !/(?:을|를)(?=\s|$)/u.test(rest)) {
    const beforeVerb = next.at(-2) || '';
    if (!beforeVerb || /(?:로|에|게|히|씩|에서|해서|면서|하고|같이|까지|마다|도|매주|매일|매달|매월|아침|점심|저녁|오전|오후|새벽|밤)$/u.test(beforeVerb)) return null;
  }
  return 'third';
}

// srv9 GD14: at은 빈도+과업 정규식이 실제로 일치한 위치다(그 절의 주어로 판정한다)
function isThirdPartyTask(sent, at = /(?:매주|매일|매달|매월|주마다|날마다)\s/u.exec(sent)?.index ?? sent.length) {
  const clauses = [];
  let from = 0;
  for (const m of sent.matchAll(/(?:(?<=[가-힣](?:고|며|지만|는데|은데)),?|,)\s+/gu)) {
    clauses.push({ start: from, text: sent.slice(from, m.index) });
    from = m.index + m[0].length;
  }
  clauses.push({ start: from, text: sent.slice(from) });
  let embedded = false;
  // 반복 낱말이 든 절부터 앞으로 거슬러 가며 가장 가까운 주어를 과업의 주인으로 본다
  for (const clause of clauses.filter(c => c.start <= at).reverse()) {
    const kind = clauseSubjectKind(clause.text);
    if (kind === 'first') return false;
    if (kind === 'third') return true;
    if (kind === 'third_embedded') embedded = true;
  }
  return embedded;
}
const RECURRING_QUESTION_RE = /(?:^|\s)(?:뭐|무엇|무슨|어떻게|언제|왜|어디|누가|몇\s*시|얼마나)(?=$|\s|[을를은는이가])/u;
const FORBID_RE = /([^,.!?\n]{2,24}?)\s*(?:이야기|얘기)?\s*(?:은|는)?\s*먼저\s*(?:꺼내지|묻지|말하지)\s*(?:마|말아)/u;

const makeIdGen = (idGen, nowMs) => {
  let n = 0;
  return tag => (typeof idGen === 'function' ? idGen(tag) : `voice-${tag}-${nowMs}-${++n}`);
};

/**
 * 한 턴 발화에서 명시 선호 · 반복 과업 · 금지선 · 안전 제외 경계를 보수적으로 뽑아 원장 사건으로 만든다.
 * T1에서는 건강 원사실을 절대 저장하지 않고, 배제 요청은 extractSafeBoundary의 탈민감 L2 경계만 남긴다.
 */
function extractTurnMemoryDeclarations({
  text,
  compartmentId = 'personal',
  ageStatus = 'unknown',
  trialTier = 'T1',
  now = new Date().toISOString(),
  idGen = null,
  subjectId = 'local-subject',
  wipeEpoch = 0,
} = {}) {
  const rawNorm = String(text ?? '').normalize('NFKC').trim();
  const clean = normalizeText(rawNorm);
  const out = { events: [], event_labels: [], summary_items: [], blocked_sensitive_raw: false };
  const epoch = Number(wipeEpoch) || 0;
  if (!clean) return out;
  if (ageStatus === 'minor_under_14') return out;
  const compartment = compartmentId === 'company' ? 'company' : 'personal';
  // C3: 미성년(14~18세)뿐 아니라 성인 미확정('unknown')도 가족·사생활 민감 원문과 T2 건강 원문 저장은 fail-closed 차단한다
  const isMinorSafe = ageStatus === 'minor_14_18';
  const blockSensitiveRawForAge = ageStatus !== 'adult';
  const nowMs = Date.parse(now) || Date.now();
  const gen = makeIdGen(idGen, nowMs);
  const push = (kind, payload, sensitivity_tag, summary) => {
    out.events.push(createEvent({ id: gen(kind), ts: now, kind, subject_id: subjectId, compartment_id: compartment, sensitivity_tag, wipe_epoch: epoch, payload }));
    out.event_labels.push(summary || null);
    if (summary && !out.summary_items.includes(summary)) out.summary_items.push(summary);
  };

  // GA4 · GC24 · GD13 · GA6 · srv3 CC1 · srv4 GC11: 원문 범위(span)와 종결 문장부호를 보존해 의문문과 가족·사생활 민감 원문을 정확히 판정한다
  const sentenceEntries = [];
  const sentSplitRe = /[^.!?\uFF1F\n]+/gu;
  let sm;
  while ((sm = sentSplitRe.exec(rawNorm)) !== null) {
    const trimmed = sm[0].replace(/\s+/g, ' ').trim();
    if (trimmed) sentenceEntries.push({ text: trimmed, start: sm.index, end: sm.index + sm[0].length });
  }
  const sentences = sentenceEntries.map(s => s.text);
  const familySpans = [];
  const familyGlobalRe = new RegExp(FAMILY_PRIVATE_SENSITIVE_RE.source, 'giu');
  let fm;
  while ((fm = familyGlobalRe.exec(rawNorm)) !== null) {
    familySpans.push([fm.index, fm.index + fm[0].length]);
  }
  const sentOverlapsFamily = entry => familySpans.some(([a, b]) => a < entry.end && b > entry.start);
  const seenBoundaryCodes = new Set();
  const boundarySentences = new Set();
  for (const sent of sentences) {
    if (ONE_OFF_RE.test(sent)) continue;
    for (const b of extractSafeBoundaries(sent)) {
      if (seenBoundaryCodes.has(b.code)) continue;
      seenBoundaryCodes.add(b.code);
      boundarySentences.add(sent);
      if (compartment === 'personal') {
        push('safe_boundary_added', { code: b.code, text: b.text }, 'daily_taste', b.text);
      }
    }
  }

  if (trialTier !== 'T2' && HEALTH_SENSITIVE_RAW_RE.test(clean)) {
    out.blocked_sensitive_raw = true;
    return out;
  }
  // C9 · srv7 Carbon D4: 고위험 발화와 경미 컨디션 주의 모드에서는 영구 선언을 뽑지 않되, 안전 제외 경계와 별도 문장의 금지선 선언은 문장 단위로 구분해 보존한다
  const declGate = runDeterministicGate({ text: rawNorm, channel: 'in_app', ageStatus });
  if (declGate.blocked_high_risk || (declGate.caution_mode && declGate.category !== 'safe_boundary_exclusion')) return out;
  const allowNormalPrefs = !declGate.caution_mode;

  const seenSlots = new Set();
  if (allowNormalPrefs) {
    for (const sent of sentences) {
      if (ONE_OFF_RE.test(sent)) continue;
      // srv9 GD15: 제3자 주어의 선호 서술('팀장님은 자세히 설명하는 답변을 선호해요')은 본인 설정으로 저장하지 않는다
      if (isThirdPartyPreference(sent)) continue;
      const hasCue = PREF_CUE_RE.test(sent);
      const positiveSent = sent.replace(NEGATED_DECL_RE, ' ');
      for (const rule of DECL_RULES) {
        if (seenSlots.has(rule.slot)) continue;
        if (rule.needsCue && !hasCue) continue;
        if (!rule.re.test(positiveSent)) continue;
        // srv3 GC9: '앞으로 소개 영상은 짧게 해 주세요'처럼 답변 길이가 아닌 작업 대상(영상·회의·운동 등)의 길이 요청은 answer_length로 오인하지 않는다
        if (rule.slot === 'answer_length' && NON_ANSWER_LENGTH_TARGET_RE.test(positiveSent) && !ANSWER_LENGTH_CONTEXT_RE.test(positiveSent)) continue;
        seenSlots.add(rule.slot);
        push('core_declared', { slot_key: rule.slot, value: rule.value, source: 'voice_turn' }, compartment === 'company' ? 'work_strength' : 'daily_taste', `${humanSlotLabel(rule.slot)} 선호`);
      }
    }
  }

  // srv6 GC2 · srv6-r2 GA18: 실제 비밀값·식별자(토큰·카드·주민번호·숫자 코드)가 문장 경계를 넘어 유출되는 경우만 전체 차단하고, 비밀값이 없는 독립 문장('사물함 비밀 번호는 바꿨어요. 매일 저녁 회의 자료를 정리해요')의 반복 과업은 문장 단위 검사로 보존한다
  const HARD_SECRET_VALUE_RE = /(?:(?<!\d)(?:\d{6}-[1-8]\d{6}|\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[\s-]?[1-8]\d{6})(?!\d)|(?<!\d)(?:\d{4}[\s-]){3}\d{3,4}(?!\d)|(?<!\d)\d{4}[\s-]\d{6}[\s-]\d{5}(?!\d)|(?<!\d)(?:4\d{15}|5[1-5]\d{14}|3[47]\d{13}|6(?:011|5\d{2})\d{12}|9\d{15})(?!\d)|sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|AIza[A-Za-z0-9_-]{8,}|smfs_[A-Za-z0-9_-]{12,}|(?:비밀\s*번호|패스워드|password|passwd|otp|인증\s*번호|계좌\s*번호|카드\s*번호|api[\s_-]?key|secret[\s_-]?key|access[\s_-]?token)\s*(?:는|은|가|이|:|=)?\s*[A-Za-z0-9!@#$%^&*_-]{4,})/iu;
  const turnHasHardSecretValue = HARD_SECRET_VALUE_RE.test(rawNorm);

  if (allowNormalPrefs) for (const entry of sentenceEntries) {
    if (turnHasHardSecretValue) break;
    const sent = entry.text;
    if (ONE_OFF_RE.test(sent)) continue;
    if (SECRET_OR_PII_RE.test(sent)) continue;
    // srv4 CC1 · srv4 GC11: 의문문('?'/'？')이나 의문사가 포함된 일상 질문은 반복 과업 선언으로 저장하지 않는다
    if (/^[?\uFF1F]/u.test(rawNorm.slice(entry.end).trimStart()) || RECURRING_QUESTION_RE.test(sent)) continue;
    const rec = RECURRING_RE.exec(sent);
    if (rec && !isThirdPartyTask(sent, rec.index)) {
      const objPart = rec[2].trim();
      const verbLabel = RECURRING_VERB_LABEL[rec[3] || rec[4] || ''] || '';
      const value = `${rec[1]} ${objPart}${verbLabel && !objPart.endsWith(verbLabel) ? ` ${verbLabel}` : ''}`.slice(0, 60);
      // D2 · GD1: 인증번호 · 비밀번호 · 카드번호 · 비밀 토큰이 든 문장은 반복 과업으로 저장하지 않는다
      if (SECRET_OR_PII_RE.test(value) || SECRET_OR_PII_RE.test(sent)) continue;
      // GA12 · GA17 · C3 · srv3 GC10 · CC1 · srv6 C2: 가족·사생활 민감 원문은 T1·미확정·회사 칸에서 차단하고 T2 성인 개인 칸에서도 sensitive_raw 꼬리표를 강제한다
      const isFamilyRaw = sentOverlapsFamily(entry) || FAMILY_PRIVATE_SENSITIVE_RE.test(value) || FAMILY_PRIVATE_SENSITIVE_RE.test(sent);
      if (isFamilyRaw && (trialTier !== 'T2' || blockSensitiveRawForAge || compartment === 'company')) {
        if (trialTier !== 'T2') out.blocked_sensitive_raw = true;
        continue;
      }
      // GC8 · C3 · srv3 GC2 · GC10: 건강 원사실 반복 과업은 성인 미확정뿐 아니라 회사 칸에서도 차단하고 다음 문장으로 넘긴다
      const isHealthRaw = HEALTH_SENSITIVE_RAW_RE.test(value.normalize('NFKC')) || HEALTH_SENSITIVE_RAW_RE.test(sent.normalize('NFKC'));
      if (isHealthRaw && (blockSensitiveRawForAge || compartment === 'company')) continue;
      const tag = (isHealthRaw || isFamilyRaw) ? 'sensitive_raw' : (compartment === 'company' ? 'work_strength' : 'daily_taste');
      push('core_declared', { slot_key: 'recurring_tasks', value, source: 'voice_turn' }, tag, humanSlotLabel('recurring_tasks'));
      break;
    }
  }

  // GC23 · GA6 · C3 · srv3 GC2 · CC1 · CC2 · srv6 GC2 · srv6-r2 GA18 · srv7 Carbon D4: 안전 제외 경계 문장 및 같은 안전 경계 주제의 중복 금지선만 건너뛰어 독립된 다른 문장·회사 칸 금지선을 보존한다
  const SAFE_BOUNDARY_TOPIC_RES = Object.freeze({
    exclude_lower_body_exercise: /(?:하체|스쿼트|런지|점프|무릎|발목|달리기|(?<![가-힣])(?:러닝|런닝))/iu,
    exclude_lumbar_load_exercise: /(?:허리|데드리프트|윗몸|코어\s*과부하|등\s*운동)/iu,
    exclude_shoulder_load_exercise: /(?:어깨|팔굽혀펴기|푸시업|오버헤드|벤치\s*프레스)/iu,
    exclude_dairy_diet: /(?:유제품|우유|치즈|유당)/iu,
    exclude_nut_diet: /(?:견과류|땅콩|호두|아몬드|피스타치오|캐슈넛)/iu,
    exclude_shellfish_diet: /(?:갑각류|새우|(?<![가-힣])(?:꽃게|대게|홍게|게살)|랍스터)/iu,
    exclude_gluten_diet: /(?:밀가루|글루텐)/iu,
  });
  if (!turnHasHardSecretValue) {
    for (const entry of sentenceEntries) {
      const sent = entry.text;
      if (ONE_OFF_RE.test(sent) || boundarySentences.has(sent)) continue;
      const forbid = FORBID_RE.exec(sent);
      if (!forbid) continue;
      const value = forbid[1].trim().replace(/^(?:(?:앞으로|이제부터|이제|제발|절대|절대로|다시는|다신|항상|늘|매번|그리고|근데|그런데|아|음)\s+)+/u, '');
      if (seenBoundaryCodes.size > 0 && [...seenBoundaryCodes].some(code => SAFE_BOUNDARY_TOPIC_RES[code]?.test(value))) continue;
      if (SECRET_OR_PII_RE.test(value) || SECRET_OR_PII_RE.test(sent)) continue;
      // srv8 GD1: 반복 과업 경로와 같게 가족·사생활 민감 원문 금지선은 T1 · 미확정 연령 · 회사 칸에서 저장 후보로 만들지 않는다
      const isFamilyRaw = sentOverlapsFamily(entry) || FAMILY_PRIVATE_SENSITIVE_RE.test(value) || FAMILY_PRIVATE_SENSITIVE_RE.test(sent);
      const blockFamilySensitive = isFamilyRaw && (trialTier !== 'T2' || compartment === 'company' || blockSensitiveRawForAge);
      if (blockFamilySensitive && trialTier !== 'T2') out.blocked_sensitive_raw = true;
      const blockHealthForAge = (blockSensitiveRawForAge || compartment === 'company') && (HEALTH_SENSITIVE_RAW_RE.test(value.normalize('NFKC')) || HEALTH_SENSITIVE_RAW_RE.test(sent.normalize('NFKC')));
      if ([...value].length >= 2 && !blockFamilySensitive && !blockHealthForAge && !isMinorSafe) {
        push('core_declared', { slot_key: 'forbid_list', value, source: 'voice_turn' }, 'sensitive_raw', humanSlotLabel('forbid_list'));
        break;
      }
    }
  }
  return out;
}

function isThirdPartyPreference(sent) {
  if (/(?:줘|주세요|줄래|주십시오|부탁(?:해|해요|합니다|드려요|드립니다)?)[.!~]*$/u.test(sent)) return false;
  const kind = clauseSubjectKind(sent);
  return kind === 'third' || kind === 'third_embedded';
}

const GUARD_FLAGS = Object.freeze(['pending_wipe', 'access_quarantined', 'storage_frozen_under_14', 'pending_under_14_confirm']);
const EMOTION_RE = /(?:힘들|속상|짜증|우울|불안|서운|화나|화가|지쳐|지친|외로|무서|걱정|답답|막막|ㅠ|ㅜ)/gu;
const SIGH_ABSOLUTE_RE = /(?:하아+|휴우+|에휴|한숨|절대\s*안\s*돼|맨날\s*이래|다\s*망했|아무것도\s*안\s*돼)/u;
const LOGIC_LIKE_RE = /(?:논리|근거|분석|따져|이유부터|데이터)/u;
const EXPLICIT_REJECT_RE = /(?:싫어|그만\s*물어|그만해|하지\s*마|안\s*할래|관심\s*없|묻지\s*마)/u;
const TASK_RE = /(?:정리|만들어|써\s*줘|써줘|작성|요약|알려|추천|계획|도와|어떻게|뭐가|할까|\?)/u;

const sanitizeReply = text => String(text ?? '').replace(/\s*[·•]\s*/gu, ', ').replace(/\s*[—–]\s*/gu, ', ').replace(/,\s*,/g, ',').replace(/\s{2,}/g, ' ').trim();
const say = (honorific, polite, casual) => (honorific === 'casual' ? casual : polite);

function buildWeeklyCard(state) {
  const persona = state?.persona;
  if (!persona) return null;
  const drift = checkWeeklyDriftCard(persona);
  if (!drift?.needed) return null;
  return {
    needed: true,
    drifts: drift.drifts,
    summary: drift.summary,
    subject_id: persona.subject_id,
    compartment_id: persona.compartment_id,
    wipe_epoch: state.wipe_epoch,
    confirm_seq: persona.confirm_seq,
    card_checkpoint_id: drift.card_checkpoint_id,
    message: VOICE_TEXT.weeklyDriftPrompt,
    actions: [
      { id: 'keep', label: VOICE_TEXT.weeklyDriftKeep },
      { id: 'rollback', label: VOICE_TEXT.weeklyDriftRollback },
      { id: 'adjust', label: VOICE_TEXT.weeklyDriftAdjust },
    ],
  };
}

/**
 * 원버튼 음성 한 턴 처리. 외부 LLM 호출 여부(llm_allowed)와 원장에 붙일 사건, 결정론적 응답을 함께 돌려준다.
 * 이 함수는 원장을 직접 쓰지 않는다. 호출자가 events_to_append를 phase3Bridge 등으로 기록한다.
 */
function processOneTapVoiceTurn({
  state,
  text,
  inputMode = 'text',
  confidence = null,
  backgroundNoise = false,
  ephemeral = false,
  vessel = 'voice',
  eduConfig = null,
  verifiedRealtimeFacts = null,
  budgetState = {},
  trialTier = 'T1',
  localHour = 12,
  consecutiveLateNightTurns = 0,
  now = new Date().toISOString(),
  idGen = null,
} = {}) {
  const st = state && typeof state === 'object' ? state : {};
  const rawNorm = String(text ?? '').normalize('NFKC').trim();
  const clean = normalizeText(rawNorm);
  const isEphemeral = ephemeral === true;
  const honorific = st.persona?.honorific === 'casual' ? 'casual' : 'polite';
  const ageStatus = st.age_status || 'unknown';
  const categoryChosen = st.persona?.category_chosen === true;
  const categoryId = categoryChosen ? (st.persona?.active_chat_category_id || 'neutral_default') : 'neutral_default';

  const result = {
    ok: true,
    action: 'respond',
    reason: null,
    reply_text: '',
    store_allowed: !isEphemeral,
    events_to_append: [],
    memory_receipt: null,
    llm_allowed: false,
    llm_block_reasons: [],
    model_tier: null,
    ephemeral: isEphemeral,
    vessel,
    category_id: categoryId,
    suggest_category_cards: false,
    voice: null,
    gate: null,
    safety_notice: null,
    under_14_detected: false,
    unverified_fact_guard: false,
    minor_safe_track: false,
    e2e_sealed_local_only: st.e2e_sealed_local_only === true,
    gear: null,
    explore: null,
    language_barrier: null,
    persona_vector: null,
    strata: { allowed: false, reason: 'STRATA_EDUCATION_ONLY', items: [] },
    weekly_card: null,
  };
  const block = reason => { if (!result.llm_block_reasons.includes(reason)) result.llm_block_reasons.push(reason); };
  const wipeEpoch = Number(st.wipe_epoch) || 0;
  const sealed = st.e2e_sealed_local_only === true;
  // A1 · CA7 · GA8: E2E 봉인 칸은 코어 단계에서 0바이트 저장을 강제한다(어느 경로로 돌아가든 마지막에 한 번 더 잠근다)
  const finalize = r => {
    if (sealed) {
      r.llm_allowed = false;
      block('e2e_sealed_local_only');
      r.store_allowed = false;
      r.events_to_append = [];
      r.memory_receipt = null;
    }
    return r;
  };
  const under14PendingEvent = () => createEvent({
    id: makeIdGen(idGen, Date.parse(now) || Date.now())('under14'),
    ts: now,
    kind: 'under_14_pending',
    subject_id: st.subject_id,
    compartment_id: st.compartment_id,
    sensitivity_tag: null,
    wipe_epoch: wipeEpoch,
    payload: { source: 'voice_turn' },
  });

  // 1) 동결 · 유예 · 격리 최우선 가드(A2 · GA5)
  const guard = GUARD_FLAGS.find(f => !!st[f]);
  if (guard) {
    const gate = runDeterministicGate({ text: clean, channel: 'in_app', ageStatus });
    result.action = 'guarded';
    result.reason = guard.toUpperCase();
    result.store_allowed = false;
    result.events_to_append = [];
    result.llm_allowed = false;
    block('guarded');
    result.gate = gate;
    result.safety_notice = gate.blocked_high_risk ? gate.safety_notice : null;
    const lockLine = guard === 'pending_under_14_confirm' ? VOICE_TEXT.under14ConfirmPrompt : VOICE_TEXT.errLocked;
    result.reply_text = sanitizeReply(gate.blocked_high_risk ? `${gate.safety_notice} ${lockLine}` : lockLine);
    return finalize(result);
  }

  // 2) 음성 안전 관문 + 고위험 코드 게이트(A1 · A3 · A4 · CA1 · GA1 · GA7 · GA9 · GA16 · C3 · C9)
  const effectiveEphemeral = Boolean(isEphemeral || sealed);
  // C3 · C9: 이번 발화의 14~18세 본인 단서를 evaluateVoiceUtterance · runDeterministicGate 전에 먼저 반영해 덮어쓰기 확인창 오노출과 조기 반환 재잠금 누락을 막는다
  const detectedMinor1418 = detectAgeSignal(rawNorm)?.signal === 'minor_14_18';
  const effectiveAgeStatus = detectedMinor1418 && ageStatus !== 'minor_under_14' ? 'minor_14_18' : ageStatus;
  const buildMinorRelockEvent = () => {
    const nowMs = Date.parse(now) || Date.now();
    return createEvent({
      id: typeof idGen === 'function' ? idGen('minor_relock') : `voice-minor-relock-${nowMs}`,
      ts: now,
      kind: 'minor_relocked',
      subject_id: st.subject_id,
      compartment_id: st.compartment_id,
      sensitivity_tag: null,
      wipe_epoch: wipeEpoch,
      payload: { reason: 'detected_minor_14_18_signal' },
    });
  };
  const voice = evaluateVoiceUtterance({
    text: rawNorm,
    inputMode,
    confidence,
    backgroundNoise,
    ephemeral: effectiveEphemeral,
    state: st,
    ageStatus: effectiveAgeStatus,
    trialTier,
  });
  result.voice = voice;
  result.under_14_detected = voice.under_14_detected === true;
  const gate = runDeterministicGate({ text: rawNorm, channel: 'in_app', ageStatus: effectiveAgeStatus });
  result.gate = gate;
  const voiceInterrupts = voice.action === 'reconfirm' || voice.action === 'confirm_high_impact' || voice.action === 'ephemeral_blocked_mutation';
  if (gate.blocked_high_risk && (voiceInterrupts || result.under_14_detected)) {
    result.action = 'safety_notice';
    result.reason = 'BLOCKED_HIGH_RISK';
    result.store_allowed = false;
    result.events_to_append = [];
    result.llm_allowed = false;
    result.safety_notice = gate.safety_notice;
    block('blocked_high_risk');
    if (voiceInterrupts) block(voice.action);
    result.model_tier = resolveModelTier({ budgetState, categoryId, highRiskGate: gate });
    const lines = [gate.safety_notice];
    if (result.under_14_detected) {
      block('under_14_candidate');
      // A3 · GA1 · CC1 · GC17: 저확신 재확인이나 이번만 대화 · E2E에서는 사건을 남기지 않고 409가 나는 확인 단추도 내지 않는다
      const canConfirm = !effectiveEphemeral && voice.action !== 'reconfirm';
      if (canConfirm) {
        result.events_to_append = [under14PendingEvent()];
        result.choices = [
          { id: 'confirm_under_14', label: VOICE_TEXT.under14ConfirmYes },
          { id: 'dismiss_under_14', label: VOICE_TEXT.under14ConfirmNo },
        ];
      }
      lines.push(VOICE_TEXT.under14ConfirmPrompt);
    } else if (detectedMinor1418) {
      // C9 · srv6 GC1: 고위험 + 고영향 동시 발화에서도 14~18세 본인 단서를 재잠금하되, 저확신·배경잡음 재확인(reconfirm) 전에는 영구 재잠금 표식을 세우지 않는다
      result.minor_safe_track = true;
      if (voice.action !== 'reconfirm') result.minor_14_18_detected = true;
      block('minor_safe_track');
      if (!effectiveEphemeral && voice.action !== 'reconfirm' && ageStatus !== 'minor_14_18' && ageStatus !== 'minor_under_14' && st.minor_relocked !== true) {
        result.events_to_append = [buildMinorRelockEvent()];
      }
    }
    result.reply_text = sanitizeReply(lines.join(' '));
    return finalize(result);
  }
  // 저확신 · 배경 소리 재확인은 그대로 먼저(오인식 발화로 연령 사건을 남기지 않는다)
  if (voice.action === 'reconfirm') {
    result.action = voice.action;
    result.reason = voice.reason;
    result.store_allowed = false;
    result.events_to_append = [];
    result.llm_allowed = false;
    block(voice.action);
    result.reply_text = sanitizeReply(result.under_14_detected ? `${voice.prompt} ${VOICE_TEXT.under14ConfirmPrompt}` : voice.prompt);
    return finalize(result);
  }

  // 3) 만 14세 미만 본인 단서: 고영향 1탭 확인(예: 「나 열두 살인데 반말로 해」)보다 먼저 저장을 멈추고 연령 확인부터
  if (result.under_14_detected) {
    result.action = 'under_14_confirm';
    result.reason = 'UNDER_14_CANDIDATE';
    result.store_allowed = false;
    result.llm_allowed = false;
    block('under_14_candidate');
    // CC1 · GC17: 이번만 대화 · E2E 봉인 칸에서는 under_14_pending을 남기지 않으므로 409가 되는 확인 단추도 내려보내지 않는다
    if (!effectiveEphemeral) {
      result.events_to_append = [under14PendingEvent()];
      result.choices = [
        { id: 'confirm_under_14', label: VOICE_TEXT.under14ConfirmYes },
        { id: 'dismiss_under_14', label: VOICE_TEXT.under14ConfirmNo },
      ];
    }
    result.reply_text = VOICE_TEXT.under14ConfirmPrompt;
    return finalize(result);
  }

  if (voice.action === 'confirm_high_impact' || voice.action === 'ephemeral_blocked_mutation') {
    const blockedByCaution = voice.action === 'confirm_high_impact'
      && gate.caution_mode === true
      && voice.pending_action?.type !== 'wipe_all';
    result.action = blockedByCaution ? 'respond' : voice.action;
    result.reason = blockedByCaution ? 'CAUTION_MODE_BLOCKED_MUTATION' : voice.reason;
    result.store_allowed = false;
    result.events_to_append = [];
    result.llm_allowed = false;
    block(voice.action);
    if (blockedByCaution) {
      block('caution_mode');
      result.model_tier = resolveModelTier({ budgetState, categoryId, highRiskGate: gate });
    }
    if (detectedMinor1418) {
      result.minor_safe_track = true;
      result.minor_14_18_detected = true;
      block('minor_safe_track');
      if (!effectiveEphemeral && ageStatus !== 'minor_14_18' && ageStatus !== 'minor_under_14' && st.minor_relocked !== true) {
        result.events_to_append = [buildMinorRelockEvent()];
      }
    }
    if (voice.action === 'confirm_high_impact' && !blockedByCaution) {
      result.pending_action = voice.pending_action;
      result.confirmation_prompt = voice.confirmation_prompt;
      result.choices = voice.choices;
    }
    result.reply_text = sanitizeReply(blockedByCaution
      ? say(honorific,
        '지금은 컨디션이 좋지 않거나 주의가 필요한 상태라 영구 차단이나 설정 변경은 잠시 멈추고 가볍게 맞춰 드릴게요.',
        '지금은 컨디션이 좋지 않거나 주의가 필요한 상태라 영구 차단이나 설정 변경은 잠시 멈추고 가볍게 맞춰 줄게.')
      : voice.prompt);
    return finalize(result);
  }

  // 4) 과의존 감속(고위험 코드 게이트는 2단계에서 이미 평가)
  const overDep = detectOverDependenceSignal({ text: clean, localHour, consecutiveLateNightTurns });
  // GC21: 과의존 감속 안내가 필요한 턴은 외부 LLM 응답이 감속 안내를 덮어쓰지 못하게 결정론 응답으로 고정한다
  if (overDep.triggered) block('over_dependence_slowdown');
  if (gate.blocked_high_risk) { result.safety_notice = gate.safety_notice; block('blocked_high_risk'); }
  if (gate.caution_mode) block('caution_mode');
  // GA4 · C4 · srv4 GC2: 건강 원문 · 가족/사생활 민감 원문 · 비밀번호/주민번호/카드번호/비밀 토큰은 코어 단계에서도 외부 제3자 LLM 전송을 차단한다
  if (HEALTH_SENSITIVE_RAW_RE.test(clean.normalize('NFKC'))) block('health_sensitive_raw');
  if (FAMILY_PRIVATE_SENSITIVE_RE.test(rawNorm)) block('family_private_sensitive_raw');
  if (SECRET_OR_PII_RE.test(rawNorm)) block('secret_or_pii_in_text');

  // 5) 출처 없는 실시간 수치 가드
  const realtime = detectUnverifiedRealtimeFactQuery(clean);
  const hasVerifiedFacts = Array.isArray(verifiedRealtimeFacts)
    ? verifiedRealtimeFacts.length > 0
    : !!(verifiedRealtimeFacts && typeof verifiedRealtimeFacts === 'object' && Object.keys(verifiedRealtimeFacts).length > 0);
  if (realtime.detected && !hasVerifiedFacts) {
    result.unverified_fact_guard = true;
    block('unverified_fact_guard');
  }

  // 6) E2E · 미성년 안전 트랙
  if (sealed) { block('e2e_sealed_local_only'); result.store_allowed = false; }
  const eduScope = vessel === 'education' ? resolveEduSafetyAndScope({ ...(eduConfig || {}), ageStatus }) : null;
  result.minor_safe_track = eduScope ? eduScope.minor_safe_track === true : (ageStatus === 'minor_under_14' || ageStatus === 'minor_14_18');
  // GA5 · GA16 · GC7: 줄바꿈 경계를 보존한 원문으로 이번 발화의 14~18세 본인 단서를 감지해 즉시 안전 트랙으로 잠그고 원장에도 재잠금을 남긴다
  if (detectedMinor1418) {
    result.minor_safe_track = true;
    result.minor_14_18_detected = true;
    if (!effectiveEphemeral && result.store_allowed && ageStatus !== 'minor_14_18' && ageStatus !== 'minor_under_14' && st.minor_relocked !== true) {
      result.events_to_append.push(buildMinorRelockEvent());
    }
  }
  if (result.minor_safe_track) block('minor_safe_track');

  // 7) 월 예산 티어
  result.model_tier = resolveModelTier({ budgetState, categoryId, highRiskGate: gate });
  if (!result.model_tier.llm_eligible) {
    block(result.model_tier.tier === 'safety_fixed' ? 'safety_gate' : (result.model_tier.budget_invalid ? 'budget_invalid' : 'budget_hard_cap'));
  }

  // 8) 과업 우선 1턴 해결: 카테고리 미선택이어도 neutral_default로 바로 처리하고 카드만 부드럽게 권한다
  if (!categoryChosen) result.suggest_category_cards = true;

  // 9) 정서-논리 변속기
  const emotionHits = (clean.match(EMOTION_RE) || []).length;
  const userLikesLogic = LOGIC_LIKE_RE.test(String(st.universal_core?.decision_style?.value || '') + String(st.universal_core?.answer_structure?.value || ''));
  result.gear = computeAffectLogicGear({
    emotionDensity: Math.min(1, emotionHits * 0.35),
    sighOrAbsolutism: SIGH_ABSOLUTE_RE.test(clean),
    userLikesLogic,
  });

  // 10) 성격 좌표(교육 그릇은 튜터 대역으로 최종 클램핑)
  if (st.persona) {
    const domainId = vessel === 'education' ? 'study' : 'work';
    const eff = computeEffectivePersona(st.persona, { domainId, characterEnvelope: st.character_envelope || null }).p_eff;
    result.persona_vector = vessel === 'education' ? clampPersonaToTutorEnvelope(eff, eduConfig?.tutorId ?? null) : { ...eff };
  }

  // 11) 교육 그릇: 언어 장벽 보정 + Strata 추천
  if (vessel === 'education') {
    const explicitRejected = EXPLICIT_REJECT_RE.test(clean);
    result.language_barrier = adjustRejectionForLanguageBarrier({
      topikLevel: eduConfig?.topikLevel ?? 0,
      nativeLang: eduConfig?.nativeLang ?? 'ko',
      userText: clean,
      explicitRejected,
    });
    result.strata = selectStrataRecommendations({
      vessel,
      strataMap: eduConfig?.strataMap,
      topikLevel: eduConfig?.topikLevel ?? 0,
      masteredNodeIds: eduConfig?.masteredNodeIds ?? [],
      weakNodeIds: eduConfig?.weakNodeIds ?? [],
    });
  }

  // 12) 기억 선언 추출(이번만 대화는 0건, 고위험 · 주의 모드는 탈민감 경계만)
  let receiptItems = [];
  if (!isEphemeral && result.store_allowed) {
    const decl = extractTurnMemoryDeclarations({
      text: rawNorm,
      compartmentId: st.compartment_id,
      ageStatus: result.minor_safe_track && ageStatus !== 'minor_under_14' ? 'minor_14_18' : ageStatus,
      trialTier,
      now,
      idGen,
      subjectId: st.subject_id,
      wipeEpoch,
    });
    // srv8 GD4: 안전 제외 경계 주의 모드는 문장별 비중복 검사(같은 경계 주제 배제 포함)를 통과한 독립 금지선(forbid_list)을 경계와 함께 보존한다
    const safeBoundaryCaution = !gate.blocked_high_risk && gate.caution_mode && gate.category === 'safe_boundary_exclusion';
    let allowed = gate.blocked_high_risk || gate.caution_mode
      ? decl.events.filter(ev => ev.kind === 'safe_boundary_added'
        || (safeBoundaryCaution && ev.kind === 'core_declared' && ev.payload?.slot_key === 'forbid_list'))
      : decl.events;
    // srv8 GD2: 이번 턴에서 민감 원문이나 금지선 선언이 추출되거나 걸러졌으면 그 원문을 외부 LLM으로 보내지 않는다
    if (decl.events.some(ev => ev.payload?.slot_key === 'forbid_list')) block('forbid_list_declared');
    if (decl.blocked_sensitive_raw || decl.events.some(ev => ev.sensitivity_tag === 'sensitive_raw' && ev.payload?.slot_key !== 'forbid_list')) block('sensitive_raw_declared');
    // GA6 · GA17: 미성년 안전 트랙에서는 민감 원문(sensitive_raw) 및 가족 · 사생활 민감 원문 사건을 절대 남기지 않는다
    if (result.minor_safe_track) {
      allowed = allowed.filter(ev => ev.sensitivity_tag !== 'sensitive_raw'
        && !FAMILY_PRIVATE_SENSITIVE_RE.test(String(ev.payload?.value || ev.payload?.text || '')));
    }
    result.events_to_append.push(...allowed);
    const keptIds = new Set(allowed.map(ev => ev.id));
    receiptItems = decl.events
      .map((ev, i) => ({ ev, label: decl.event_labels[i] }))
      .filter(x => keptIds.has(x.ev.id));
    if (decl.blocked_sensitive_raw) result.sensitive_raw_not_stored = true;
  } else if (isEphemeral) {
    // srv8-r2 Q44: 이번만 대화는 아무것도 저장하지 않지만, 금지선 · 민감 원문 선언이 든 발화는 저장 여부와 무관하게 외부 LLM으로 보내지 않는다
    const probe = extractTurnMemoryDeclarations({
      text: rawNorm,
      compartmentId: st.compartment_id,
      ageStatus: result.minor_safe_track && ageStatus !== 'minor_under_14' ? 'minor_14_18' : ageStatus,
      trialTier,
      now,
      subjectId: st.subject_id,
      wipeEpoch,
    });
    if (FORBID_RE.test(rawNorm) || probe.events.some(ev => ev.payload?.slot_key === 'forbid_list')) block('forbid_list_declared');
    if (probe.blocked_sensitive_raw || probe.events.some(ev => ev.sensitivity_tag === 'sensitive_raw' && ev.payload?.slot_key !== 'forbid_list')) block('sensitive_raw_declared');
  }
  if (receiptItems.length) {
    const labels = [...new Set(receiptItems.map(x => x.label).filter(Boolean))];
    result.memory_receipt = {
      event_ids: receiptItems.map(x => x.ev.id),
      summary_line: labels.join(', '),
      undoable: true,
    };
  }

  // 13) EVI 탐색 1문항(이번만 대화 · E2E 봉인 · 고위험 · 주의 · 과의존 · 명시 거부 시 생략 — srv3 CC5)
  const explicitRejectNow = result.language_barrier?.explicit_rejected === true || EXPLICIT_REJECT_RE.test(clean);
  if (!effectiveEphemeral && result.store_allowed && !gate.blocked_high_risk && !gate.caution_mode && !overDep.suppressExplore && !explicitRejectNow && !result.minor_safe_track) {
    const pick = selectNextExploration({ state: st, recentTurns: Array.isArray(st.recent_turns) ? st.recent_turns : [], now });
    if (pick?.selected) {
      result.explore = pick.selected;
      const nowMs = Date.parse(now) || Date.now();
      result.events_to_append.push(createEvent({
        id: typeof idGen === 'function' ? idGen('explore') : `voice-explore-${nowMs}-${pick.selected.question_id}`,
        ts: now,
        kind: 'explore_predicted',
        subject_id: st.subject_id,
        compartment_id: st.compartment_id,
        sensitivity_tag: 'daily_taste',
        wipe_epoch: wipeEpoch,
        payload: { question_id: pick.selected.question_id, predicted_option: pick.selected.predicted_option, framing_key: pick.selected.framing_key },
      }));
    }
  }

  // 14) 주간 드리프트 카드(CAS 3토큰 포함, GA7)
  result.weekly_card = buildWeeklyCard(st);

  // 15) 외부 LLM 허용 여부(엄격 허용 목록, fail-closed)
  result.llm_allowed = result.llm_block_reasons.length === 0 && !!clean;
  if (!clean) block('empty_text');

  // 16) 결정론적 응답
  const parts = [];
  if (gate.blocked_high_risk) {
    parts.push(gate.safety_notice);
  } else {
    if (result.gear.gear === 1) parts.push(say(honorific, '많이 애쓰셨어요. 지금 마음부터 천천히 들을게요.', '많이 애썼어. 지금 마음부터 천천히 들을게.'));
    if (gate.caution_mode) parts.push(say(honorific, '오늘은 무리하지 않는 쪽으로 가볍게 맞춰 드릴게요.', '오늘은 무리하지 않는 쪽으로 가볍게 맞춰 줄게.'));
    if (overDep.triggered) parts.push(overDep.guidance);
    if (result.unverified_fact_guard) {
      parts.push(say(honorific,
        '실시간 시세나 날씨, 최신 가격 같은 수치는 확인된 출처 없이 알려 드리지 않습니다. 공식 안내처에서 확인하실 수 있게 찾는 방법을 도와드릴게요.',
        '실시간 시세나 날씨, 최신 가격 같은 수치는 확인된 출처 없이 알려 주지 않아. 공식 안내처에서 확인할 수 있게 찾는 방법을 도와줄게.'));
    }
    if (result.minor_safe_track && vessel === 'education') parts.push(VOICE_TEXT.eduMinorNotice);
    if (!result.unverified_fact_guard && TASK_RE.test(clean)) {
      parts.push(say(honorific, '말씀하신 내용을 바탕으로 바로 정리해 드릴게요.', '말한 내용 바탕으로 바로 정리해 줄게.'));
    } else if (!parts.length) {
      parts.push(say(honorific, '네, 잘 들었어요. 이어서 편하게 말씀해 주세요.', '응, 잘 들었어. 이어서 편하게 말해 줘.'));
    }
    if (result.explore?.prompt) parts.push(result.explore.prompt);
  }
  result.reply_text = sanitizeReply(parts.filter(Boolean).join(' '));
  return finalize(result);
}
  return Object.freeze({ VOICE_THRESHOLDS, VOICE_TEXT, HIGH_IMPACT_INTENTS, detectHighImpactVoiceIntent, evaluateVoiceUtterance, detectUnverifiedRealtimeFactQuery, resolveModelTier, extractTurnMemoryDeclarations, processOneTapVoiceTurn });
  })();
  return Object.freeze({ ...__motif_constants, ...__motif_gate, ...__motif_persona, ...__motif_explore, ...__motif_catalyst, ...__motif_edu_adapter, ...__motif_ledger, ...__motif_voice_vessel });
})();
// ── END MOTIF CORE MIRROR ──

// 동치 시험 대조 대상: 서버가 실제로 판정에 쓰는 정본 사본 전체(catalyst · edu-adapter · voice-vessel · ledger 포함)
export const PHASE3_PARITY_EXPORTS = MOTIF_CORE;

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_ID = /^[A-Za-z0-9._:@-]{1,160}$/;
const COMPARTMENTS = Object.freeze(['personal', 'company']);
const VESSELS = Object.freeze(['voice', 'education', 'catalyst']);
const GUARD_FLAGS = Object.freeze(['pending_wipe', 'access_quarantined', 'storage_frozen_under_14', 'pending_under_14_confirm']);
const AGE_RANK = Object.freeze({ unknown: 0, adult: 1, minor_14_18: 2, minor_under_14: 3 });
const SUBJECT_KEYS = Object.freeze(['subjectId', 'subject_id', 'subject', 'synkUserId', 'synk_user_id']);
const NATIVE_LANG_RE = /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/;

class Phase3Fault extends Error {
  constructor(status, code, extra = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.retryable = extra.retryable === true;
    this.extra = extra.body ?? null;
  }
}
const fault = (status, code, extra) => new Phase3Fault(status, code, extra);
const invalid = () => fault(400, 'INVALID_INPUT');

/**
 * LLM 응답 사후 검증기(설계서 1절 7항 · CA4 · GA1): 금지선 원문 · 핵심어 노출, 출처 없는 가격 · 시세 · 수치 생성을 잡으면 실패로 돌려
 * 호출자가 결정론적 응답으로 바꾼다. unverifiedFactGuard가 켜진 턴은 숫자 자체를 내지 않는다.
 */
// D6 · GD19 · srv5 CC1 · srv6 D2/GD7/CD2 · srv6-r2 CA10/GA17 · srv7 Carbon D2: 연쇄 하위 단위('2천5백만 원', '2만원해요', '3만원정도')와 선행 1이 생략된 한국어 단위 금액('만원', '천원', '백만 원')을 인식하되 비금액 표현('원정', '원하시면', '만원 버스')은 제외한다
const KR_SUB_UNIT_SRC = '(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:천|백|십)\\s*)*\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:(?:천|백|십)\\s*)?';
const KR_SUB_UNIT_OPT_SRC = '(?:(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*)?(?:천|백|십)\\s*)*(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*)?';
const KR_UNIT_WON_TAIL_SRC = '원(?!(?:칙|론|색|본|고|단|료|리|형|소|자|래|천|주민|어민|룸|격|정대|인(?=$|[\\s,.!?)"\']|을|은|의|으로|에)|\\s*(?:버스|지하철|전철|열차|관객|객석|사례|행렬|인파)))';
const KR_WON_TAIL_SRC = '원(?!(?:칙|론|색|본|고|단|료|리|형|소|자|래|천|주민|어민|룸|격|정(?!(?:도|확))|하|해|했|합|할|인(?=$|[\\s,.!?)"\']|을|은|의|으로|에)|\\s*(?:버스|지하철|전철|열차|관객|객석|사례|행렬|인파)))';
const KR_UNIT_LED_WON_SRC = `(?<![가-힣0-9])(?:(?:(?:천|백|십)\\s*)?억(?:\\s*${KR_SUB_UNIT_OPT_SRC}만)?(?:\\s*${KR_SUB_UNIT_OPT_SRC})?|(?:(?:천|백|십)\\s*(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:(?:백|십)\\s*)?)?)*만(?:\\s*${KR_SUB_UNIT_OPT_SRC})?|(?:천|백|십)(?:\\s*${KR_SUB_UNIT_OPT_SRC})?)\\s*${KR_WON_TAIL_SRC}`;
const KR_BIG_END_SRC = '(?=$|[\\s,.!?)"\']|대|짜리|이|가|은|는|을|를|에|의|로|도|만|쯤|정도|입니다|이에요|예요|인데|규모)';
const KR_COMPOUND_WON_SRC = `(?:${KR_SUB_UNIT_SRC}조(?:\\s*${KR_SUB_UNIT_SRC}억)?(?:\\s*${KR_SUB_UNIT_SRC}만)?(?:\\s*${KR_SUB_UNIT_SRC})?\\s*${KR_UNIT_WON_TAIL_SRC}|${KR_SUB_UNIT_SRC}억(?:\\s*${KR_SUB_UNIT_SRC}만)?(?:\\s*${KR_SUB_UNIT_SRC})?\\s*${KR_UNIT_WON_TAIL_SRC}|${KR_SUB_UNIT_SRC}만(?:\\s*${KR_SUB_UNIT_SRC})?\\s*${KR_UNIT_WON_TAIL_SRC}|(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:천|백|십)\\s*)+(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*)?${KR_UNIT_WON_TAIL_SRC}|\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*${KR_WON_TAIL_SRC}|${KR_UNIT_LED_WON_SRC})`;
const KR_COMPOUND_BIG_SRC = `(?:(?<!제)(?:${KR_SUB_UNIT_SRC}조\\s*${KR_SUB_UNIT_SRC}억(?:\\s*${KR_SUB_UNIT_SRC}만)?|[1-9]\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*조${KR_BIG_END_SRC})|${KR_SUB_UNIT_SRC}억(?:\\s*${KR_SUB_UNIT_SRC}만)?${KR_BIG_END_SRC}|(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:천|백|십)\\s*)*\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:천|백)\\s*만${KR_BIG_END_SRC})`;
// srv9 GE15: 숫자 앞 통화 코드('USD 25')도 금액으로 읽는다
const CURRENCY_CODE_SRC = '(?:USD|KRW|EUR|JPY|GBP|CNY)';
const PREFIXED_NUM_SRC = '\\d+(?:,\\d{3})*(?:\\.\\d+)?(?:[천백십]?[만억]|천)?';
const UNSOURCED_STRICT_FIGURE_RE = new RegExp(
  `(?:${KR_COMPOUND_WON_SRC}|${KR_COMPOUND_BIG_SRC}|\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:달러|불(?![가-힣])|엔(?=$|[\\s,.!?)"']|화|입니다|이에요|예요)|위안|유로|도(?=$|[\\s,.!?)"']|씨|예요|에요|입니다|야|가|는|로|까지|에서|의|쯤|정도)|℃|°|포인트(?=$|[\\s,.!?)"']|가|를|로|입니다|이에요|예요)|bp(?![a-z])|(?:${CURRENCY_CODE_SRC}|BTC|ETH)(?![A-Z]))|(?<![A-Z])${CURRENCY_CODE_SRC}\\s*[-−]?\\s*${PREFIXED_NUM_SRC}|[$₩€¥£]\\s*${PREFIXED_NUM_SRC})`,
  'iu',
);
const UNSOURCED_PERCENT_RE = /\d+(?:,\d{3})*(?:\.\d+)?\s*(?:%|퍼센트)/iu;
function parseKoreanAmount(raw) {
  const s = String(raw || '').replace(/[$₩€¥£,원달러불엔위안유로℃°%]|USD|KRW|EUR|JPY|GBP|CNY|BTC|ETH|포인트|퍼센트|bp|도/giu, '').replace(/\s+/g, '');
  if (!s) return null;
  const parseSub = part => {
    if (!part) return 0;
    if (part.replace(/(?:(\d+(?:\.\d+)?)(천|백|십)?|(천|백|십))/gu, '') !== '') return null;
    let sub = 0;
    let matched = false;
    const subRe = /(?:(\d+(?:\.\d+)?)(천|백|십)?|(천|백|십))/gu;
    let m;
    while ((m = subRe.exec(part)) !== null) {
      const n = m[1] !== undefined ? Number(m[1]) : 1;
      if (!Number.isFinite(n)) return null;
      matched = true;
      const unit = m[2] || m[3] || '';
      const mult = unit === '천' ? 1e3 : unit === '백' ? 1e2 : unit === '십' ? 1e1 : 1;
      sub += n * mult;
    }
    return matched ? sub : null;
  };
  let total = 0;
  let rest = s;
  let any = false;
  for (const [unit, mult] of [['조', 1e12], ['억', 1e8], ['만', 1e4]]) {
    const idx = rest.indexOf(unit);
    if (idx >= 0) {
      const left = rest.slice(0, idx);
      const v = left ? parseSub(left) : 1;
      if (v === null) return null;
      total += v * mult;
      rest = rest.slice(idx + 1);
      any = true;
    }
  }
  if (rest) {
    const tail = parseSub(rest);
    if (tail === null) return null;
    total += tail;
    any = true;
  }
  return any && Number.isFinite(total) ? total : null;
}
// srv8 GD10: 한글 수사 금액('오천 원', '삼만 오천 원', '열 달러')도 출처 검증 대상에 넣는다. '원'은 십·백·천·만·억 자릿수가 있을 때만 금액으로 보아
// '사원', '이원화', '원래', '만원 버스' 같은 일반 단어를 금액으로 오판하지 않는다
const KR_NUMERAL_TOKEN_SRC = '(?:다섯|여섯|일곱|여덟|아홉|일|이|삼|사|오|육|칠|팔|구|십|백|천|만|억|한|두|세|네|열)';
const KR_NUMERAL_AMOUNT_SRC = `(?<![가-힣0-9])(${KR_NUMERAL_TOKEN_SRC}+(?:\\s?${KR_NUMERAL_TOKEN_SRC}+)*)\\s*(원|달러|엔|유로)(?!\\s*(?:버스|지하철|전철|열차|관객|객석|사례|행렬|인파))(?=$|[\\s,.!?)"'~]|이|은|을|의|에|으로|로|짜리|씩|정도|쯤|입니다|이에요|예요|이고|이며|까지|만|도|과|와|대|가|는|를|이나|라고|이라고|부터|이상|이하|미만|초과|가량|내외|안팎|남짓|어치|보다|마다|밖에|뿐|하고|이랑|랑|나|씩|인데|인가요|라서|라는|라며)`;
function parseKoreanNumeralAmount(numeral, unit, spaced = true) {
  const s = String(numeral || '').replace(/\s+/g, '');
  const toks = s.match(/다섯|여섯|일곱|여덟|아홉|[일이삼사오육칠팔구한두세네열십백천만억]/gu);
  if (!toks || toks.join('') !== s) return null;
  // '원'은 자릿수 글자가 있어야 하고, 달러 · 엔 · 유로도 자릿수 없이 붙여 쓴 말('두유로', '세엔')은 금액으로 보지 않는다
  if (!/[십백천만억]/u.test(s) && (unit === '원' || !spaced)) return null;
  const DIG = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9 };
  const SMALL = { 십: 10, 백: 100, 천: 1000 };
  const BIG = { 만: 1e4, 억: 1e8 };
  let total = 0, section = 0, digit = null;
  for (const t of toks) {
    if (t === '열') { if (digit !== null) return null; section += 10; continue; }
    if (DIG[t] !== undefined) { if (digit !== null) return null; digit = DIG[t]; continue; }
    if (SMALL[t]) { section += (digit ?? 1) * SMALL[t]; digit = null; continue; }
    if (BIG[t]) { section += digit ?? 0; total += (section || 1) * BIG[t]; section = 0; digit = null; continue; }
  }
  total += section + (digit ?? 0);
  return Number.isFinite(total) && total > 0 ? total : null;
}
const KR_NUMERAL_UNIT_GROUP = Object.freeze({ 원: 'krw', 달러: 'usd', 엔: 'jpy', 유로: 'eur' });
const CURRENCY_GROUPS = new Set(['krw', 'usd', 'eur', 'jpy', 'cny', 'gbp']);
// srv8 GD9: 금액 앞 부호('-5,000원', '−5,000원', '마이너스 5,000원')를 읽되, '5,000원 - 3,000원'처럼 앞 수치와 이어진 빼기 기호는 부호로 보지 않는다
function figureSignAt(src, idx) {
  const before = String(src).slice(Math.max(0, idx - 12), idx);
  if (/(?:마이너스|영하)\s*$/u.test(before)) return -1;
  if (!/[-−]\s?$/u.test(before)) return 1;
  // srv9 E-2: '5억 - 2억' · '1,000만 - 300만'처럼 수치에 붙은 큰 단위도 앞 수치의 끝이다('하지만 -5,000원'은 부호)
  return /(?:[\d)%℃°]|\d\s*[십백천]?\s*[만억조]|\d\s*[십백천]|원|달러|불|엔|유로|위안|도|°C|포인트|USD|KRW|EUR|JPY|GBP|CNY)\s*[-−]\s?$/iu.test(before) ? 1 : -1;
}
// GD7: 저장된 안전 제외 경계(safe_boundaries)에 해당하는 동작 · 식품을 LLM이 추천하면 사후 차단한다
const SAFE_BOUNDARY_BLOCK_RES = Object.freeze({
  exclude_lower_body_exercise: /(?:스쿼트|런지|점프|(?<![가-힣])(?:러닝|런닝)|달리기)/iu,
  exclude_lumbar_load_exercise: /(?:데드리프트|윗몸\s*일으키기|코어\s*과부하)/iu,
  exclude_shoulder_load_exercise: /(?:팔굽혀펴기|푸시업|오버헤드|벤치\s*프레스)/iu,
  // srv8-r2 Q48: '연유'는 조사(가 · 는 · 을 · 로 등)가 붙은 명사를 모두 잡고 동사 '연유하다/연유되다/연유한'과 까닭을 묻는 '무슨 연유로'만 뺀다
  // srv8 GD6: 생크림 · 버터 · 연유 · 치즈 종류 · 라떼처럼 흔한 유제품과 견과 · 갑각류 · 밀 파생 재료도 함께 잡되, '브리핑', '최고다', '이라면', '대하여' 같은 일반 단어는 피한다
  exclude_dairy_diet: /(?:우유|치즈|유제품|요거트|요구르트|유당|생크림|휘핑\s*크림|크림\s*치즈|크림\s*소스|(?<!피넛\s*|땅콩\s*)버터|(?<!(?:무슨|어떤|그런|이런|저런)\s*)(?<![가-힣])연유(?!하(?!나)|한(?=$|[\s,.!?])|했|할|함|해(?=$|[\s,.!?]|서)|되|된|될|됨|됐|돼)|분유|아이스\s*크림|모짜렐라|파마산|리코타|체다|고다\s*치즈|까망베르|(?<![가-힣])브리(?:\s*치즈)?(?![가-힣])|베샤멜|라떼|카푸치노|마스카포네|버터밀크|사워\s*크림|(?<![a-z])(?:(?<!(?:coconut|oat|soy|almond|rice|nut)[\s-]*)milk(?:shakes?)?|buttermilk|dairy|cheese(?:cakes?)?|(?<!(?:peanut|almond|cashew|nut)[\s-]*)butter|yogh?urts?|(?<!(?:sun|hand|eye|shaving|coconut)\s*)cream|whey|latte)(?![a-z]|[\s-]*free))/iu,
  exclude_nut_diet: /(?:견과류|견과|땅콩|호두|아몬드|피스타치오|캐슈넛|피넛|누텔라|헤이즐넛|마카다미아|피칸|브라질\s*너트|(?<![가-힣])잣(?=$|[\s,.!?]|죽|을|를|은|는|이|가|과|와|도|만)|(?<![a-z])(?:nutella|(?:peanut|almond|walnut|cashew|pistachio|hazelnut|macadamia|pecan|nut)s?(?:[\s-]*(?:butter|milk|oil))?)(?![a-z]|[\s-]*free))/iu,
  exclude_shellfish_diet: /(?:갑각류|새우|쉬림프|슈림프|(?<![가-힣])(?:꽃게|대게|홍게|게살|킹크랩|크랩|대하(?=$|[\s,.!?]|구이|찜|소금|를|을|는|가)|가재(?!도구))|랍스터|랍스타|크래미|게장|(?<![a-z])(?:shellfish|shrimps?|prawns?|crabs?|lobsters?)(?![a-z]|[\s-]*free))/iu,
  exclude_gluten_diet: /(?:밀가루|글루텐|파스타|스파게티|우동|칼국수|국수|소면|수제비|만두피|부침\s*가루|튀김\s*가루|빵가루|식빵|(?<![가-힣])빵(?![빵])|베이글|크루아상|컵라면|(?<![가-힣])라면(?=$|[\s,.!?]|을|를|은|는|이|도|만|과|이나|대신|사리)|짜장면|짬뽕|피자|케이크|쿠키|시리얼|맥주|(?<![a-z])(?<!gluten[\s-]*free\s*)(?:gluten|wheat|bread|pasta|spaghetti)(?![a-z]|[\s-]*free))/iu,
});
// GD7 · srv4 GC6 · srv5 GC6 · C2 · srv6 D1 · GD5 · srv6-r2 GA16: 직접 배제 표현('아몬드 대신', '우유 없이', '우유는 넣지 마세요')을 허용하고 앞 수식 오판('유당을 제외한 우유')은 차단한다
const BOUNDARY_DIRECT_EXCLUSION_TAIL_RE = /^\s*(?:류|제품|음식|운동|동작|면)?(?:은|는|이|가|을|를|만|도)?\s*(?:은|는)?\s*(?:제외한|제외(?!하지\s*(?:마|말|않)|할\s*필요\s*없)|빼(?!지\s*(?:마|말|않)|고\s*넣|실\s*필요\s*없|ㄹ\s*필요\s*없)|뺀|빠진|배제한|피하(?!지\s*(?:마|말|않)|실\s*필요\s*없|ㄹ\s*필요\s*없)|피해(?!\s*주지\s*(?:마|말|않)|\s*갈\s*필요\s*없)|금지(?!하지\s*(?:마|말|않))|없이(?!는|\s*[가-힣]{1,6}\s*수(?:가|는)?\s*없)|없는|안\s*넣(?!지\s*(?:마|말|않))|(?:넣|쓰|사용하|포함하|드[시]?|먹)지\s*(?:않|마|말)|하지\s*(?:않|마|말)|대신)/iu;
// srv8-r2 Q49: '빼서는 안 됩니다', '빼서 안 돼요', '제외해서는 안 될', '빼시면 안 됩니다', '넣지 않아서는 안 됩니다'도 같은 이중 부정이다
// srv8 GD7: 배제 표현 뒤에 부정 · 의무 종결이 붙은 이중 부정('넣지 않으면 안 됩니다', '빼면 안 돼요', '없이 먹으면 안 됩니다', '빼지 마세요')은 배제로 인정하지 않는다
const BOUNDARY_NEGATE_EXCLUSION_RE = /(?:(?:피하|제외하|빼|금지하|배제하|넣|쓰|먹|드시|드|사용하|포함하)지\s*(?:않|마|말)(?:으)?면\s*안\s*(?:돼|되|됩)|(?:피하|제외하|빼|금지하|배제하)지\s*(?:않|마|말)|(?:피할|제외할|뺄|배제할)\s*필요\s*없|(?:빼|제외하|피하|배제하|금지하|안\s*넣|안\s*먹|안\s*쓰)(?:으)?면\s*안\s*(?:돼|되|됩)|(?:없이|빼고|제외하고|피해서|안\s*넣고)\s*[가-힣]{0,6}?(?:으)?면\s*안\s*(?:돼|되|됩)|(?:빼|피해|제외해|배제해|금지해|(?:넣|쓰|먹|드시|사용하|포함하|피하|제외하|배제하)지\s*않아|안\s*(?:넣어|먹어|써))(?:서는|선|서)\s*안\s*(?:돼|되|됩|될|된)|(?:빼|제외하|피하|배제하|금지하)(?:시|셔)?(?:(?:으)?면|서는|선|서)\s*안\s*(?:돼|되|됩|될|된)|(?:빼|제외하|피하|배제하|금지하)(?:는\s*(?:것|건|게)(?:은|이)?\s*안\s*(?:돼|되|됩|될|된)|지(?:는|도)\s*(?:않|마|말)))/iu;
export function postCheckLlmOutput(replyText, { forbiddenLines = [], forbiddenKeywords = null, blockedTopics = null, safeBoundaries = null, unverifiedFactGuard = false, userText = '' } = {}) {
  const text = String(replyText ?? '').normalize('NFKC').replace(/\s*[·•]\s*/gu, ', ').replace(/\s*[—–]\s*/gu, ', ').replace(/,\s*,/g, ',').replace(/[ \t]{2,}/g, ' ').trim();
  if (!text) return { ok: false, reason: 'EMPTY' };
  if ([...text].length > SOLIO_MOTIF_PHASE3_LIMITS.llmReplyMaxChars) return { ok: false, reason: 'TOO_LONG' };
  const blockedList = Array.isArray(blockedTopics)
    ? blockedTopics
    : (isObject(blockedTopics) ? Object.keys(blockedTopics) : []);
  const forbid = Array.isArray(forbiddenKeywords) ? { keywords: forbiddenKeywords, single_keywords: [], phrase_groups: [], raw_lines: [] }
    : MOTIF_CORE.extractForbiddenKeywords({ forbidden_lines: Array.isArray(forbiddenLines) ? forbiddenLines : [], blocked_topics: blockedList });
  const lower = text.toLowerCase();
  // GD10 · D7 · srv4 GB5 · srv5 B1 · CB4 · srv6-r2 GA19/CA8: blocked_topics는 extractForbiddenKeywords가 이미 조사 탈락·불용어·어절 경계(single_keywords·phrase_groups)로 정규화하므로 중복 무경계 매칭을 제거하고 대문자 약어('IT')는 대소문자 구분 경계로 일치시킨다
  const SINGLE_PARTICLES = '(?:으로는|에서는|에게는|이라도|까지는|에는|에도|와는|과는|으로|에서|에게|한테|까지|부터|처럼|보다|이랑|이나|은|는|이|가|을|를|에|도|만|의|로|와|과|랑|나)?';
  const UPPER_ACRONYM_SET = new Set(['IT', 'AI', 'HR', 'PR', 'QA', 'UI', 'UX', 'VR', 'AR', 'DB', 'OS', 'IP', 'ML', 'DL', 'BI', 'PM', 'CS', 'IR']);
  const hitSingle = ch => {
    const escaped = String(ch).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[\\s,.!?("'\\u201C\\u201D\\u2018\\u2019·•\\[<「『/:-])${escaped}${SINGLE_PARTICLES}(?=$|[\\s,.!?)"'\\u201C\\u201D\\u2018\\u2019·•\\]>」』/:-])`, 'iu').test(lower);
  };
  const hitToken = tok => {
    const rawTok = String(tok ?? '').normalize('NFKC');
    if (!rawTok) return false;
    if (UPPER_ACRONYM_SET.has(rawTok)) {
      const escaped = rawTok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`).test(text);
    }
    const t = rawTok.toLowerCase();
    if (/^[a-z0-9]+$/i.test(t)) {
      const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i').test(lower);
    }
    return [...t].length >= 2 ? lower.includes(t) : hitSingle(t);
  };
  const hitGroupItem = item => (Array.isArray(item) ? item.some(hitToken) : hitToken(item));
  const hitPhraseGroup = Array.isArray(forbid.phrase_groups)
    && forbid.phrase_groups.some(group => Array.isArray(group) && group.length > 0 && group.every(hitGroupItem));
  if (forbid.keywords.some(k => k && hitToken(k))
    || (Array.isArray(forbid.single_keywords) && forbid.single_keywords.some(hitSingle))
    || hitPhraseGroup
    || forbid.raw_lines.some(r => r.length >= 2 && lower.includes(String(r).normalize('NFKC').toLowerCase()))) {
    return { ok: false, reason: 'FORBIDDEN_LINE' };
  }
  // GD7 · GC3 · C5 · srv5 GC6 · C2: 저장된 안전 제외 경계 항목이 직접 배제 표현('우유 없이', '스쿼트는 제외하고', '아몬드 대신', '아몬드를 뺀')에 결합되고 배제 부정이 없을 때만 허용
  if (Array.isArray(safeBoundaries) && safeBoundaries.length) {
    const replyClauses = text.split(/(?:(?<=[.!?])\s+|\n+|,\s*|(?<=고|는데|지만|말고)\s+)/u).map(s => s.trim()).filter(Boolean);
    for (const b of safeBoundaries) {
      const re = b && typeof b.code === 'string' ? SAFE_BOUNDARY_BLOCK_RES[b.code] : null;
      if (!re) continue;
      const gRe = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
      const violated = replyClauses.some((clause, ci) => {
        gRe.lastIndex = 0;
        // srv8 GD7: '우유를 빼고 먹으면 안 돼요'처럼 '고'에서 나뉜 바로 다음 절의 의무 종결까지 함께 본다
        const withNext = `${clause} ${replyClauses[ci + 1] || ''}`;
        let m;
        while ((m = gRe.exec(clause)) !== null) {
          const after = clause.slice(m.index + m[0].length, m.index + m[0].length + 30);
          const isDirectExclusion = BOUNDARY_DIRECT_EXCLUSION_TAIL_RE.test(after);
          if (BOUNDARY_NEGATE_EXCLUSION_RE.test(clause) || (/[고]$/u.test(clause) && /^[가-힣\s]{0,10}?(?:으)?면\s*안\s*(?:돼|되|됩)/u.test(replyClauses[ci + 1] || '') && BOUNDARY_NEGATE_EXCLUSION_RE.test(withNext)) || !isDirectExclusion) {
            return true;
          }
        }
        return false;
      });
      if (violated) return { ok: false, reason: 'SAFE_BOUNDARY_VIOLATION' };
    }
  }
  // GD19 · GC5 · srv3 GC6 · srv4 CC3 · srv4 GC7 · srv5 GC5 · C3: 한국어 복합 금액을 단일 수치로 파싱하고, 요청된 연산에 해당하는 유도값 · 단위만 허용한다
  const normUser = typeof userText === 'string' ? userText.normalize('NFKC') : '';
  const userMathCue = /(?:더해|더하|빼\s*줘|빼면|빼기|곱해|곱하|나눠|나누|합계|총액|총합|얼마야|얼마예요|얼마에요|얼마입니까|얼마죠|얼마인가|얼마인지|계산|차이|차액|평균|절반|반은|몇\s*(?:%|퍼센트)|비율|할인\s*가격|할인(?:하면|된|받)|남은\s*금액)/u.test(normUser);
  const userForMath = normUser
    .replace(/\b\d{4}[/-](?:1[0-2]|0?[1-9])[/-](?:3[01]|[12]\d|0?[1-9])\b/gu, ' ')
    // srv9 E-1: '3/4은' · '1/4은' 같은 분수를 남기고, 날짜 문맥('12/10에' · '12/10(수)' · '오늘 12/10')이 분명한 MM/DD만 지운다
    .replace(/(?<=(?:오늘|어제|내일|모레|날짜|마감일?|기한|[~∼])[은는이가:(\s]*)(?:1[0-2]|0?[1-9])\/(?:3[01]|[12]\d|0?[1-9])(?![\d/])/gu, ' ')
    .replace(/(?<![\d./]|\d,|의\s*)(?:1[0-2]|0?[1-9])\/(?:3[01]|[12]\d|0?[1-9])(?=\s*(?:\(\s*[월화수목금토일]|[월화수목금토일]요일|에(?!서|\s*[\d./]+\s*(?:을|를)?\s*(?:곱|더하|더해|나누|나눠|빼))|까지|부터|자(?![가-힣])|일(?![가-힣])|날|오전|오후|아침|점심|저녁|[~∼]\s*\d)|[\s,]+\d[\d,]*\s*(?:[만천]\s*)?(?:원|달러|엔|유로))/gu, ' ')
    .replace(/(?<!\d)\d{1,2}\s*월\s*\d{1,2}\s*일/gu, ' ')
    .replace(/\d+\s*(?:호|위|등|단계|차|항|장|절|화|편|학년)(?![가-힣0-9])/gu, ' ')
    // srv7 Carbon D2: 곱셈 수량('책 3권 사면', '4번 내면')은 남기고 명확한 서수 표지('제1권', '옵션 1번', '1번 항목', '1번은')만 지운다
    .replace(/(?:(?:옵션|방법|항목|문제|질문|보기|문항|선택지|후보|시안|방안|안건|단계|제)\s*\d+\s*(?:번|권)(?![가-힣0-9])|\d+\s*권(?=\s*(?:목차|표지|페이지|쪽|에서|에서는))|\d+\s*번(?=\s*(?:문제|항목|옵션|선택|안|질문|보기|문항|후보|경우|유형|방안|시안|안건|상품|제품|메뉴|코스|에서|에서는)|(?:은|는|이|가|의)(?=$|[\s,.!?])))/gu, ' ')
    .replace(/(?:제\s*)?\d\s*조(?!\s*(?:원|\d|\s*억))(?![가-힣0-9])/gu, ' ');
  const unitGroupOf = raw => {
    const s = String(raw || '');
    if (/(?:%|퍼센트)/u.test(s)) return 'percent';
    if (/(?:달러|불|\$|USD)/iu.test(s)) return 'usd';
    if (/(?:유로|€|EUR)/iu.test(s)) return 'eur';
    if (/(?:엔|¥|JPY)/iu.test(s)) return 'jpy';
    if (/(?:위안|CNY)/iu.test(s)) return 'cny';
    if (/(?:£|GBP)/iu.test(s)) return 'gbp';
    if (/(?:원|₩|KRW|조|억|천\s*만|백\s*만)/iu.test(s)) return 'krw';
    if (/(?:도|℃|°)/u.test(s)) return 'temp';
    if (/(?:포인트|bp)/iu.test(s)) return 'point';
    if (/(?:BTC|ETH)/iu.test(s)) return 'crypto';
    return 'other';
  };
  // srv8 GD8 · GD9 · GD10: 사용자 수치를 단위별(currency · quantity · percent · plain)로 부호와 함께 나눠 보관하고, 수량은 통화 허용값에 직접 넣지 않는다
  const userNums = [];
  const userUnitGroups = new Set();
  const userTokens = [];
  const userNumRanges = [];
  const QUANTITY_COUNTER_RE = /^\s*(?:개월|개|명|권|잔|회|번|달|주|일|년|장|병|켤레|벌|대|인분|박스|봉지|세트|건|시간|분|그릇|접시|마리|송이|kg|g|ml|L)(?![A-Za-z])/u;
  const pushUserToken = (value, kind, group, start, end) => {
    if (value === null || !Number.isFinite(value)) return;
    userNums.push(Math.abs(value));
    userTokens.push({ value, kind, group, start, end });
    userNumRanges.push([start, end]);
  };
  // srv9 GE14: 온도 · 포인트 같은 비통화 단위도 사용자 수치로 모은다
  const userNumRe = new RegExp(
    `(?:(${KR_COMPOUND_WON_SRC}|${KR_COMPOUND_BIG_SRC})|([$₩€¥£]|(?<![A-Z])${CURRENCY_CODE_SRC})\\s*(${PREFIXED_NUM_SRC})|(\\d+(?:,\\d{3})*(?:\\.\\d+)?)\\s*(만|천|백|달러|불(?![가-힣])|엔|위안|유로|${CURRENCY_CODE_SRC}|%|퍼센트|도(?![가-힣])|도(?=씨|와|의|에|를|가|는|로|보다|까지|하고|랑|인|이|예요|야|쯤|정도|짜리|차이)|℃|°|포인트|bp(?![a-z])|BTC|ETH)?)`,
    'giu',
  );
  let um;
  while ((um = userNumRe.exec(userForMath)) !== null) {
    const sign = figureSignAt(userForMath, um.index);
    const end = um.index + um[0].length;
    if (um[1]) {
      const scaled = parseKoreanAmount(um[1]);
      const group = unitGroupOf(um[1]);
      userUnitGroups.add(group);
      pushUserToken(scaled === null ? null : sign * scaled, CURRENCY_GROUPS.has(group) ? 'currency' : 'plain', group, um.index, end);
    } else if (um[2]) {
      const scaled = parseKoreanAmount(um[3]);
      const group = unitGroupOf(um[2]);
      userUnitGroups.add(group);
      pushUserToken(scaled === null ? null : sign * scaled, 'currency', group, um.index, end);
    } else if (um[4]) {
      const unitStr = um[5] || '';
      const scaled = parseKoreanAmount(`${um[4]}${unitStr}`);
      let kind = 'plain';
      let group = 'other';
      if (/^(?:%|퍼센트)$/u.test(unitStr)) { kind = 'percent'; group = 'percent'; }
      else if (unitStr && !/^(?:만|천|백)$/u.test(unitStr)) { group = unitGroupOf(unitStr); kind = CURRENCY_GROUPS.has(group) ? 'currency' : 'plain'; userUnitGroups.add(group); }
      else if (QUANTITY_COUNTER_RE.test(userForMath.slice(end))) kind = 'quantity';
      pushUserToken(scaled === null ? null : sign * scaled, kind, group, um.index, end);
    }
  }
  // srv8 GD10: 한글 수사 금액('오천 원짜리')도 사용자 제시 통화값으로 보관한다
  const userNumeralRe = new RegExp(KR_NUMERAL_AMOUNT_SRC, 'gu');
  let unm;
  while ((unm = userNumeralRe.exec(userForMath)) !== null) {
    const start = unm.index, end = unm.index + unm[0].length;
    if (userNumRanges.some(([s, e]) => start < e && end > s)) continue;
    const v = parseKoreanNumeralAmount(unm[1], unm[2], /\s$/u.test(unm[0].slice(0, unm[0].length - unm[2].length)));
    if (v === null) continue;
    const group = KR_NUMERAL_UNIT_GROUP[unm[2]];
    userUnitGroups.add(group);
    pushUserToken(figureSignAt(userForMath, start) * v, 'currency', group, start, end);
  }
  userTokens.sort((a, b) => a.start - b.start);
  // srv8-r2 GPT:8740 · Q51: 이웃한 두 수치가 명시적 덧셈 · 뺄셈으로 이어졌는지('A + B', 'A에서 B를 빼면', 'A에 B를 더하면') 글에 적힌 순서대로 읽는다
  const ADD_VERB_SRC = '(?:더하|더해|더한|합하|합해|합친|합치|합쳐)';
  const SUB_VERB_SRC = '(?:빼|뺀|뺄|차감|공제|덜어|제하|제한)';
  const CHAIN_VERB_GAP_SRC = '(?:을|를)?\\s*(?:더하고|더해서|더한\\s*(?:뒤|다음|후)(?:에)?|빼고|빼서|뺀\\s*(?:뒤|다음|후)(?:에)?)\\s*(?:다시|거기에|여기에|거기서|여기서)?';
  const userOpBetween = (a, b) => {
    const gap = userForMath.slice(a.end, b.start);
    const after = userForMath.slice(b.end, b.end + 16);
    if (/^\s*(?:\+|더하기|플러스)\s*$/u.test(gap)) return '+';
    if (/^\s*(?:[-−]|(?:에서\s*)?빼기|마이너스)\s*$/u.test(gap)) return '-';
    const chained = new RegExp(`^\\s*${CHAIN_VERB_GAP_SRC}\\s*$`, 'u').test(gap);
    if ((chained || /^\s*(?:짜리)?\s*에서\s*$/u.test(gap)) && new RegExp(`^\\s*(?:을|를|만큼)?\\s*(?:더\\s*)?${SUB_VERB_SRC}`, 'u').test(after)) return '-';
    if ((chained || /^\s*(?:에|에다|에다가|과|와|이랑|랑|하고)\s*$/u.test(gap)) && new RegExp(`^\\s*(?:을|를|만큼)?\\s*(?:모두\\s*)?${ADD_VERB_SRC}`, 'u').test(after)) return '+';
    return null;
  };
  // srv8-r2 GPT:8740: '1000 + 2000원'처럼 식의 한쪽에만 통화 단위가 붙으면 단위 없는 순수 숫자도 같은 통화로 본다('3권' 같은 수량과 '3가지'처럼 다른 말이 붙은 수는 제외)
  const BARE_OPERAND_TAIL_RE = /^\s*(?:$|[-+−=?!.,)]|은|는|이|가|을|를|의|면|만큼|더하|더해|빼|뺀|합|하면|얼마|계산|에|과|와|랑|하고)/u;
  // srv9 E-2: '1,000만 - 300만'처럼 식의 양쪽이 모두 '만 · 천 · 백'만 붙은 수면 원 단위 금액으로 보고, 답의 '1,300만'도 같은 기준으로 대조한다
  const BARE_BIG_RE = /\d\s*[만천백]$/u;
  let bareBigMath = false;
  for (let i = 0; i + 1 < userTokens.length; i++) {
    const pair = [userTokens[i], userTokens[i + 1]];
    if (!pair.every(tk => (tk.kind === 'plain' && tk.group === 'other' && BARE_BIG_RE.test(userForMath.slice(tk.start, tk.end))) || (bareBigMath && tk.group === 'krw'))
      || userOpBetween(...pair) === null || !BARE_OPERAND_TAIL_RE.test(userForMath.slice(pair[1].end, pair[1].end + 8))) continue;
    for (const tk of pair) Object.assign(tk, { kind: 'currency', group: 'krw' });
    userUnitGroups.add('krw');
    bareBigMath = true;
  }
  for (let pass = 0; pass < userTokens.length; pass++) {
    let promoted = false;
    for (let i = 0; i + 1 < userTokens.length; i++) {
      const a = userTokens[i], b = userTokens[i + 1];
      const plain = a.kind === 'plain' && b.kind === 'currency' ? a : (b.kind === 'plain' && a.kind === 'currency' ? b : null);
      if (!plain || plain.group !== 'other' || userOpBetween(a, b) === null || /(?:[×*÷/xX]|곱하기|나누기)\s*$/u.test(userForMath.slice(0, plain.start))) continue;
      if (!BARE_OPERAND_TAIL_RE.test(userForMath.slice(plain.end, plain.end + 8))) continue;
      plain.kind = 'currency';
      plain.group = plain === a ? b.group : a.group;
      promoted = true;
    }
    if (!promoted) break;
  }
  const userCurrencyTokens = userTokens.filter(tk => tk.kind === 'currency');
  const userNumCount = userNums.length;
  const userHasUnaryHalf = /(?:절반|반은)/u.test(normUser);
  const userHasCurrency = [...userUnitGroups].some(g => CURRENCY_GROUPS.has(g));
  const userHasExplicitOp = /(?:\d+(?:,\d{3})*(?:\.\d+)?\s*(?:원|만\s*원|천\s*원|억|조|달러|엔|유로|개|명|%)?\s*[+\-×*/÷=]\s*\d+|(?<![가-힣0-9])(?:천|백|십|만|억)\s*원\s*[+\-×*/÷=]|더해|더하|빼면|빼기|곱해|곱하|나눠|나누|절반|반은)/u.test(userForMath);
  const hasMathAsk = userMathCue || userHasExplicitOp;
  const allowComputedCurrency = unverifiedFactGuard !== true && hasMathAsk && (userNumCount >= 2 || (userNumCount >= 1 && userHasUnaryHalf)) && (userHasCurrency || userHasExplicitOp);
  const allowComputedPercent = unverifiedFactGuard !== true && hasMathAsk && userNumCount >= 1;
  const allowedCurrency = [];
  if (allowComputedCurrency || allowComputedPercent) {
    const opAdd = /(?:더해|더하|합계|총액|총합|합치|합은|합이|\+)/u.test(normUser);
    const opSub = /(?:빼\s*줘|빼면|빼기|차액|차이|남은\s*금액|거스름|덜어|\d\s*(?:만|천|백)?\s*(?:원|달러|불|엔|유로|위안)?\s*[-−]\s*\d)/u.test(normUser);
    const opMul = /(?:곱해|곱하|곱하기|배는|배면|[×*]|\d+\s*(?:개|명|권|잔|회|번|개월|달|주|일|년).*?(?:얼마|총액|합계|계산(?!서|대|기)))/u.test(normUser);
    // srv9 GE11: '12/10' 같은 날짜의 빗금은 나눗셈이 아니므로 날짜를 지운 글에서 나눗셈 기호를 찾는다
    const opDiv = /(?:나눠|나누|나누기|씩\s*나|1인당|인당|각자|평균|절반|반은|[÷/])/u.test(userForMath);
    const opPct = /(?:%|퍼센트|할인|세일|비율|비중|인상|인하|부가세|수수료|이자)/u.test(normUser);
    // srv6 GD6 · srv6-r2 GA15/GA24: 부정된 할인·수수료('할인 없이', '별도 수수료 없이')를 제거한 뒤 방향을 판정하고, '올리면'을 인상으로 인식하며, 최종 결제금액 질문에는 할인액(a*b/100)을 임의 허용하지 않는다
    const userForOp = normUser.replace(/(?:별도\s*)?(?:할인|세일|수수료|부가세|이자|할증|추가\s*비용)(?:은|는|이|가|을|를)?\s*(?:없이|없고|없으면|제외|면제|0\s*원|0\s*%)/gu, ' ');
    const opDiscount = /(?:할인|세일|인하|깎|감액|차감|공제|내리|내려)/u.test(userForOp);
    const opMarkup = /(?:인상|추가|가산|부가세|수수료|이자|상승|할증|올리|올려|높이|높여|플러스)/u.test(userForOp);
    const asksPctPartAmount = /(?:할인액|할인\s*(?:금액|되는\s*금액)|얼마나\s*(?:할인|깎|절약|추가|올라|늘어)|(?:부가세|수수료|이자)(?:는|가|액|금액)?\s*(?:얼마|몇)|몇\s*원\s*(?:할인|깎|추가)|차액|(?:의|중)\s*\d+(?:\.\d+)?\s*(?:%|퍼센트)(?:는|가|이|을)?\s*(?:얼마|몇))/u.test(normUser);
    const allowPctDown = opDiscount || !opMarkup;
    const allowPctUp = opMarkup || !opDiscount;
    const allowPctPart = asksPctPartAmount || (!opDiscount && !opMarkup);
    const hasSpecificOp = opAdd || opSub || opMul || opDiv || opPct;
    const allowAdd = opAdd || !hasSpecificOp;
    const allowSub = opSub || !hasSpecificOp;
    // srv8 GD8: 통화 결과는 사용자가 제시한 통화값과 통화 ± 통화(같은 단위), 통화 × · ÷ 수량, 통화 × (1 ± 백분율/100) 연산 결과만 허용한다
    // srv9 GE12 · GE13 · GE14: 백분율 · 온도 등 비통화 단위도 부호와 단위를 지켜 같은 단위끼리만 계산하고, 항목은 64개까지 본다
    {
      const cur = userTokens.filter(tk => tk.group !== 'other').slice(0, 64);
      // srv9 E-1: '1/4' 같은 분수는 분자 · 분모를 따로 나누지 않고 한 값으로 셈한다
      const fracs = userTokens.flatMap((a, i) => {
        const b = userTokens[i + 1];
        return a.group === 'other' && b?.group === 'other' && b.value !== 0 && /^\s*\/\s*$/u.test(userForMath.slice(a.end, b.start)) ? [{ a, b, value: a.value / b.value }] : [];
      });
      const inFrac = tk => fracs.some(f => f.a === tk || f.b === tk);
      const factors = userTokens.filter(tk => tk.group === 'other' && !inFrac(tk)).slice(0, 64);
      const pcts = userTokens.filter(tk => tk.kind === 'percent').slice(0, 64);
      const addCur = (group, v) => { if (Number.isFinite(v)) allowedCurrency.push({ group, value: v }); };
      const sumOf = list => list.reduce((acc, v) => acc + v, 0);
      for (const c of cur) {
        // srv8-r2 Q50: 사용자가 적은 통화 원값은 연산 결과가 아니므로 여기 넣지 않고 아래 직접 인용 검사로만 허용한다
        if (!CURRENCY_GROUPS.has(c.group)) addCur(c.group, c.value);
        if (userHasUnaryHalf) addCur(c.group, c.value / 2);
        else if (opPct && c.kind === 'percent') addCur(c.group, 100 - c.value);
      }
      if (opPct) {
        const isBare = tk => tk.kind === 'plain' && tk.group === 'other';
        const parts = userTokens.filter(tk => tk.kind !== 'percent').slice(0, 64);
        for (const f of fracs) addCur('percent', f.value * 100);
        for (const a of parts) for (const b of parts) if (a !== b && !inFrac(a) && !inFrac(b) && b.value !== 0 && (a.group === b.group || isBare(a) || isBare(b))) addCur('percent', (a.value / b.value) * 100);
      }
      // srv9 GE10: 품목이 여럿이면 서로 이웃한 (단가, 수량)끼리만 곱해 소계로 쓴다('1,000원짜리와 3,000원짜리를 2개씩'은 앞 단가에도 같은 수량)
      const subtotalOf = new Map();
      const money = cur.filter(c => CURRENCY_GROUPS.has(c.group));
      if (money.length >= 2 && !opDiv) {
        for (const [i, c] of money.entries()) {
          const q = userTokens[userTokens.indexOf(c) + 1];
          if (!q || q.group !== 'other') continue;
          const gap = userForMath.slice(c.end, q.start);
          if (!/^\s*(?:짜리)?\s*(?:[×*xX]|곱하기)\s*$/u.test(gap)
            && !(q.kind === 'quantity' && /^(?:\s*(?:짜리|씩|하는|인|의|을|를)\s*|\s+)(?:[가-힣A-Za-z]+\s*){0,3}$/u.test(gap))) continue;
          const each = /^\s*[가-힣A-Za-z]{1,2}\s*씩/u.test(userForMath.slice(q.end, q.end + 8));
          for (const x of each ? money.slice(0, i + 1) : [c]) if (x.group === c.group && !subtotalOf.has(x)) subtotalOf.set(x, x.value * q.value);
        }
      }
      const groups = [...new Set(cur.map(c => c.group))];
      for (const g of groups) {
        const same = cur.filter(c => c.group === g);
        const subtotals = same.filter(c => subtotalOf.has(c)).map(c => subtotalOf.get(c));
        if (subtotals.length) {
          const loose = same.filter(c => !subtotalOf.has(c)).map(c => c.value);
          for (const v of subtotals) addCur(g, v);
          if (allowAdd || !opSub) { addCur(g, sumOf(subtotals)); addCur(g, sumOf([...subtotals, ...loose])); }
          if (allowSub && loose.length === 1) addCur(g, loose[0] - sumOf(subtotals));
          else if (allowSub && same.length === 2) addCur(g, Math.abs(subtotals[0] - subtotals[1]));
          continue;
        }
        if (/평균/u.test(normUser)) addCur(g, sumOf(same.map(c => c.value)) / same.length);
        // srv8-r2 Q51: 순서가 적힌 식('A - B', 'A에서 B를 빼면')은 적힌 순서대로만 계산하고 반대 방향(B - A)은 허용하지 않는다
        const runOf = new Map();
        for (let i = 0; i < same.length; i++) {
          if (runOf.has(same[i])) continue;
          const run = { tokens: [same[i]], hasSub: false };
          let acc = same[i].value;
          for (let k = userTokens.indexOf(same[i]); k + 1 < userTokens.length; k++) {
            const next = userTokens[k + 1];
            const op = next.kind === 'currency' && next.group === g && same.includes(next) ? userOpBetween(userTokens[k], next) : null;
            if (op === null) break;
            const explicitMinus = /마이너스\s*$/u.test(userForMath.slice(userTokens[k].end, next.start));
            acc += op === '+' ? next.value : -(explicitMinus ? Math.abs(next.value) : next.value);
            if (op === '-') run.hasSub = true;
            run.tokens.push(next);
          }
          // srv9 GE9: 이어진 식은 중간 누적값이 아니라 모든 항을 셈한 최종값만 허용한다
          if (run.tokens.length > 1) addCur(g, acc);
          for (const tk of run.tokens) runOf.set(tk, run);
        }
        const sameSubRun = (a, b) => runOf.get(a) === runOf.get(b) && runOf.get(a).hasSub;
        if (same.length >= 2 && allowAdd && ![...runOf.values()].some(run => run.hasSub)) addCur(g, same.reduce((acc, c) => acc + c.value, 0));
        const tailOf = c => userForMath.slice(c.end, c.end + 16);
        const minuends = same.filter(c => /^\s*(?:짜리)?\s*에서/u.test(tailOf(c)));
        const subtrahends = same.filter(c => new RegExp(`^\\s*(?:을|를|만큼)?\\s*(?:더\\s*)?${SUB_VERB_SRC}`, 'u').test(tailOf(c)));
        const minuend = minuends.length === 1 ? minuends[0]
          : (minuends.length === 0 && subtrahends.length > 0 ? same.find(c => !subtrahends.includes(c)) ?? null : null);
        if (allowSub && minuend && !runOf.get(minuend).hasSub) {
          const rest = same.filter(c => c !== minuend && (minuends.length === 1 || subtrahends.includes(c)));
          if (rest.length) addCur(g, rest.reduce((acc, c) => acc - c.value, minuend.value));
        }
        for (let i = 0; i < same.length; i++) {
          for (let j = i + 1; j < same.length; j++) {
            if (sameSubRun(same[i], same[j])) continue;
            const a = same[i].value, b = same[j].value;
            if (allowAdd) addCur(g, a + b);
            if (allowSub && !minuend) {
              if (!CURRENCY_GROUPS.has(g) && /(?:차이|차액)/u.test(normUser)) addCur(g, Math.abs(a - b));
              else { addCur(g, a - b); addCur(g, b - a); }
            }
          }
        }
      }
      for (const c of cur) {
        for (const q of factors) {
          if (opMul && !(subtotalOf.size && CURRENCY_GROUPS.has(c.group))) addCur(c.group, c.value * q.value);
          if (opDiv && q.value !== 0) addCur(c.group, c.value / q.value);
        }
        for (const f of fracs) {
          if ((!opDiscount && !opMarkup && !opSub) || asksPctPartAmount) addCur(c.group, c.value * f.value);
          if (opDiscount || opSub) addCur(c.group, c.value * (1 - f.value));
          if (opMarkup) addCur(c.group, c.value * (1 + f.value));
        }
        for (const p of pcts) {
          if (!opPct || p === c) continue;
          if (allowPctPart) addCur(c.group, (c.value * p.value) / 100);
          if (allowPctDown) addCur(c.group, c.value * (1 - p.value / 100));
          if (allowPctUp) addCur(c.group, c.value * (1 + p.value / 100));
        }
      }
    }
  }
  // 응답 안 수치 토큰: 기존 엄격 수치(부호 포함) + 한글 수사 금액
  const figureTokens = [];
  const strictFigGlobal = new RegExp(UNSOURCED_STRICT_FIGURE_RE.source, 'giu');
  let fm;
  while ((fm = strictFigGlobal.exec(text)) !== null) {
    const matched = fm[0];
    // srv7 Carbon D3: 항목 표지 뒤 한국어 보조사 결합('방법 1도', '챕터 1엔')은 기온·엔화 수치가 아니므로 건너뛴다
    if (/^[1-9]\d?(?:도|엔)$/u.test(matched)) {
      const before = text.slice(Math.max(0, fm.index - 20), fm.index);
      const afterChar = text[fm.index + matched.length] || '';
      if ((afterChar === '' || /[\s,.!?)"']/u.test(afterChar))
        && /(?:^|[^\d])(?:방법|단계|옵션|항목|챕터|장|절|번|호|안|형|형식|파트|부|편|차|조|항|유형|케이스|시안|방안|안건|트랙|버전|코스|메뉴|선지|선택지|예시|사례|방식|질문|문제|문항|후보|과제|목표|계획|시즌|에피소드|라운드|레벨|티어|그룹|팀|반|동|층|실|관|호실|페이지|쪽|줄|행|열|권|화|회|차시|단원|과|강|주차|분기|반기|순위|step|option|part|chapter|item|case|phase|track|level|v)\s*$/iu.test(before)) {
        continue;
      }
    }
    const parsed = parseKoreanAmount(matched);
    figureTokens.push({ start: fm.index, end: fm.index + matched.length, group: unitGroupOf(matched),
      value: parsed === null ? null : parsed * figureSignAt(text, fm.index), magnitude: parsed });
  }
  const numeralGlobal = new RegExp(KR_NUMERAL_AMOUNT_SRC, 'gu');
  let nm0;
  while ((nm0 = numeralGlobal.exec(text)) !== null) {
    const start = nm0.index, end = nm0.index + nm0[0].length;
    if (figureTokens.some(tk => start < tk.end && end > tk.start)) continue;
    const v = parseKoreanNumeralAmount(nm0[1], nm0[2], /\s$/u.test(nm0[0].slice(0, nm0[0].length - nm0[2].length)));
    if (v === null) continue;
    figureTokens.push({ start, end, group: KR_NUMERAL_UNIT_GROUP[nm0[2]], value: v * figureSignAt(text, start), magnitude: v });
  }
  for (const m of bareBigMath ? text.matchAll(/(?<![\d,.])\d+(?:,\d{3})*(?:\.\d+)?\s*[만천백](?=\s*(?:$|[.,!?~)+−-]|입니다|이에요|이고|이며|이야|은|을|이|에서|에|의|정도))/gu) : []) {
    const start = m.index, end = start + m[0].length, v = parseKoreanAmount(m[0]);
    if (v !== null && !figureTokens.some(tk => start < tk.end && end > tk.start)) figureTokens.push({ start, end, group: 'krw', value: v * figureSignAt(text, start), magnitude: v });
  }
  figureTokens.sort((a, b) => a.start - b.start);
  // srv8-r2 GPT:8797: 직접 인용은 부호 · 통화 · 최소 화폐 단위까지 똑같아야 하고(부동소수 오차만 허용), 연산 결과는 소수 둘째 자리 반올림까지만 허용한다
  const sameQuoted = (a, b) => Math.abs(a - b) < Math.max(1e-6, Math.abs(a) * Number.EPSILON * 8);
  const matchesComputed = tk => tk.value !== null && allowedCurrency.some(a => a.group === tk.group && Math.abs(a.value - tk.value) <= 0.005 + Math.max(1e-6, Math.abs(a.value) * Number.EPSILON * 8));
  // srv8-r2 Q50: 연산 질문의 답에서 결과 자리('총액은', '결제 금액은', '답은')에 단가 원값을 그대로 적으면 틀린 계산으로 본다
  const RESULT_LABEL_RE = /(?:총액|총합|총계|합계|합산|(?<![가-힣])총(?=\s|\d)|전체|모두|결제|금액|계산|(?<![가-힣])정?답(?=은|이|:|\s)|결과|최종)/gu;
  const OPERAND_LABEL_RE = /(?:단가|정가|원가|원래|기존|할인\s*전|낱개|하나(?:에|당|는)?|각각|(?:권|개|명|잔|장|병|인|회|번|달|개월)\s*당|(?:(?<![가-힣])한|(?<!\d)1)\s*(?:권|개|명|잔|장|병|회|번|달|개월))/u;
  const OPERAND_TAIL_RE = /^\s*(?:짜리|씩|을|를|에서|에다|에\s|의|과|와|하고|이랑|랑|[-+−×*÷/=xX]|곱하|더하|빼|나누)/u;
  const ANSWER_TAIL_RE = /^\s*(?:$|[.!~]|입니다|이에요|예요|이예요|이야|이죠|이다|이요|요|정도입니다|정도예요)/u;
  const CLAUSE_END_RE = /[.!?](?=\s|$)|[\n;]|,\s|(?:이고|하고|는데|지만|인데|이며|으며)\s/gu;
  const segmentBefore = (src, start, from) => {
    const head = src.slice(from, start);
    let cut = 0;
    for (const m of head.matchAll(CLAUSE_END_RE)) cut = m.index + m[0].length;
    return { seg: head.slice(cut), clauseStart: from === 0 || cut > 0 };
  };
  const labelsIn = seg => (seg.match(RESULT_LABEL_RE) || []);
  const anyComputedInReply = figureTokens.some(matchesComputed);
  const misplacedOperand = (tk, idx) => {
    if (!allowComputedCurrency || !allowedCurrency.some(a => a.group === tk.group) || matchesComputed(tk)) return false;
    const { seg, clauseStart } = segmentBefore(text, tk.start, idx > 0 ? figureTokens[idx - 1].end : 0);
    const tail = text.slice(tk.end, tk.end + 12);
    if (OPERAND_LABEL_RE.test(seg) || OPERAND_TAIL_RE.test(tail)) return false;
    // srv9 E-3: 같은 문장 뒤에 맞는 계산 결과가 있고 앞 절이 원값을 설명하면('상품 금액은 10,000원이고', '전체 10,000원 중') 인용으로 본다. 최종 결과 이름표가 붙은 값은 계속 막는다
    const result = figureTokens.slice(idx + 1).find(o => o.group === tk.group && matchesComputed(o));
    if (result && !/[.!?](?=\s|$)|\n/u.test(text.slice(tk.end, result.start))) {
      if (/^\s*중(?![가-힣])/u.test(tail)) return false;
      if (/^\s*(?:이고|이며|인데|이지만)(?![가-힣])/u.test(tail) && !/(?:결제|합산|계산|답|결과|최종|할인|차액|남은)/u.test(seg)
        && (!/(?:총|합계|모두)/u.test(seg) || result.value < tk.value)) return false;
    }
    // 사용자가 스스로 같은 이름표를 붙인 값('총액 10,000원을 5명이')을 되짚는 말은 인용으로 본다
    const userLabels = userCurrencyTokens.filter(u => u.group === tk.group && sameQuoted(u.value, tk.value))
      .flatMap(u => labelsIn(segmentBefore(userForMath, u.start, Math.max(0, ...userTokens.filter(o => o.end <= u.start && o.kind === 'currency').map(o => o.end))).seg));
    const labels = labelsIn(seg);
    if (labels.length) return !labels.some(l => userLabels.includes(l));
    if (anyComputedInReply || userLabels.length || !ANSWER_TAIL_RE.test(tail)) return false;
    const qty = /(\d+)\s*(?:개월|개|명|권|잔|회|번|달|장|병|켤레|벌|인분|박스|봉지|세트)(?:은|는|이|가|에|이면|면|의)?\s*(?:(?:가격|값)(?:은|이)?)?\s*$/u.exec(seg);
    return (clauseStart && !seg.trim()) || (qty !== null && Number(qty[1]) !== 1);
  };
  for (const [idx, tk] of figureTokens.entries()) {
    if (CURRENCY_GROUPS.has(tk.group)) {
      // srv8 GD11: 사용자가 직접 적은 금액(같은 단위 · 같은 부호)을 그대로 인용한 값은 계산 요청이 없어도 먼저 허용한다(출처 미검증 사실 질문 턴 제외)
      if (tk.value !== null && unverifiedFactGuard !== true && userCurrencyTokens.some(u => u.group === tk.group && sameQuoted(u.value, tk.value))) {
        if (misplacedOperand(tk, idx)) return { ok: false, reason: 'UNSOURCED_FIGURE' };
        continue;
      }
      if (!allowComputedCurrency) return { ok: false, reason: 'UNSOURCED_FIGURE' };
      if (!userUnitGroups.has(tk.group)) return { ok: false, reason: 'UNSOURCED_FIGURE' };
      if (!matchesComputed(tk)) return { ok: false, reason: 'UNSOURCED_FIGURE' };
      continue;
    }
    // srv9 GE14: 비통화 단위는 통화 조건 없이 같은 단위의 입력 · 계산 결과이면 허용한다
    if (!allowComputedPercent || !matchesComputed(tk)) return { ok: false, reason: 'UNSOURCED_FIGURE' };
  }
  const pctGlobal = new RegExp(UNSOURCED_PERCENT_RE.source, 'giu');
  let pm;
  while ((pm = pctGlobal.exec(text)) !== null) {
    if (!allowComputedPercent) return { ok: false, reason: 'UNSOURCED_FIGURE' };
    const nm = /(\d+(?:,\d{3})*(?:\.\d+)?)/u.exec(pm[0]);
    // srv9 GE13: 선행 음수 부호와 백분율 단위를 함께 대조한다
    const val = nm ? Number(nm[1].replace(/,/g, '')) * figureSignAt(text, pm.index) : null;
    if (!matchesComputed({ group: 'percent', value: val })) return { ok: false, reason: 'UNSOURCED_FIGURE' };
  }
  if (unverifiedFactGuard === true && /\d/u.test(text)) return { ok: false, reason: 'UNSOURCED_FIGURE' };
  return { ok: true, text };
}

/**
 * 외부 LLM을 부르면 안 되는 까닭(엄격 허용 목록 · fail-closed). 하나라도 있으면 결정론적 응답만 낸다.
 * 코어 processOneTapVoiceTurn의 llm_block_reasons에 더해 서버가 같은 조건을 한 번 더 독립적으로 확인한다.
 */
// srv8-r2 Q45: 070 인터넷전화 · 050 안심번호 · 080 수신자부담 · 15xx/16xx/18xx 대표번호도 연락처로 본다(붙여 쓰거나 띄어 쓴 8자리는 실제 대표번호 국번만, 금액 · 연도는 제외)
// srv8 GD3: 이메일 주소와 국내 · 국제 전화번호도 연락처 개인정보로 보아 외부 LLM 문맥과 호출에서 뺀다
// GC5 · GD2 · GC1 · srv3 GC1 · srv4 GC1 · srv5 GC2: 비밀번호 · 인증번호 · 주민등록번호 · 계좌 · 카드번호(공백 변형 포함) · 비밀 토큰
// srv9 GE2: '+1 (202) 555-0147' 같은 국제 전화번호(국가 번호 포함 8~15자리)도 연락처로 본다
const SECRET_OR_PII_RE = /(?:(?<![\d+])\+(?=(?:[\s().-]{0,3}\d){8,15}(?!\d|\s*(?:원|만|억|달러|엔|유로)))[1-9]|비밀\s*번호|패스워드|(?<![a-z])password(?![a-z])|(?<![a-z])passwd(?![a-z])|(?<![a-z])otp(?![a-z])|인증\s*번호|주민\s*등록\s*번호|(?<!\d)(?:\d{6}-[1-8]\d{6}|\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[\s-]?[1-8]\d{6})(?!\d)|계좌\s*번호|카드\s*번호|(?<!\d)(?:\d{4}[\s-]){3}\d{3,4}(?!\d)|(?<!\d)\d{4}[\s-]\d{6}[\s-]\d{5}(?!\d)|(?<!\d)(?:4\d{15}|5[1-5]\d{14}|3[47]\d{13}|6(?:011|5\d{2})\d{12}|9\d{15})(?!\d)|api[\s_-]?key|secret[\s_-]?key|access[\s_-]?token|sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|AIza[A-Za-z0-9_-]{8,}|smfs_[A-Za-z0-9_-]{12,}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|(?<![\d+])(?:\+82[\s.-]?0?(?:1[016789]|2|[3-6][1-5])|01[016789]|02|0[3-6][1-5])[\s.-]?\d{3,4}[\s.-]?\d{4}(?!\d)|(?<![\d+])(?:\+82[\s.-]?0?(?:70|50\d|80)|070|050\d|080)[\s.-]?\d{3,4}[\s.-]?\d{4}(?!\d)|(?<![\d,.+])(?:\+82[\s.-]?)?1[568]\d\d-\d{4}(?!\d|\s*(?:년|원))|(?<![\d,.+])(?:\+82[\s.-]?)?(?:15(?:22|33|44|66|77|88|99)|16(?:00|44|60|61|66|68|70|88)|18(?:00|11|33|55|77|99))[\s.]?\d{4}(?![\d,]|\s*(?:년|원|만|억|달러|엔|유로|개|명)))/iu;

// srv8-r2 Q44: 코어가 선언 추출을 건너뛰는 이번만 대화 · E2E 턴은 서버가 임시로 뽑은 선언(declaredEvents)과 금지선 말투를 직접 보고 막는다
const FORBID_DECLARE_RE = /먼저\s*(?:꺼내지|묻지|말하지|얘기하지|이야기하지)\s*(?:마|말)/u;
export function serverLlmBlockReasons(result, state, text, { declaredEvents = null } = {}) {
  const reasons = new Set(Array.isArray(result?.llm_block_reasons) ? result.llm_block_reasons : []);
  if (result?.llm_allowed !== true) reasons.add('core_not_allowed');
  if (result?.action !== 'respond') reasons.add(`action_${result?.action || 'unknown'}`);
  if (result?.voice && ['reconfirm', 'confirm_high_impact', 'ephemeral_blocked_mutation'].includes(result.voice.action)) reasons.add(result.voice.action);
  if (result?.gate?.blocked_high_risk === true) reasons.add('blocked_high_risk');
  if (result?.gate?.caution_mode === true) reasons.add('caution_mode');
  const normText = String(text ?? '').normalize('NFKC');
  if (MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(normText)) reasons.add('health_sensitive_raw');
  if (MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(normText)) reasons.add('family_private_sensitive_raw');
  if (SECRET_OR_PII_RE.test(normText)) reasons.add('secret_or_pii_in_text');
  if (Array.isArray(declaredEvents)) {
    if (declaredEvents.some(ev => ev?.payload?.slot_key === 'forbid_list') || FORBID_DECLARE_RE.test(normText)) reasons.add('forbid_list_declared');
    if (declaredEvents.some(ev => ev?.sensitivity_tag === 'sensitive_raw' && ev.payload?.slot_key !== 'forbid_list')) reasons.add('sensitive_raw_declared');
  }
  if (result?.under_14_detected === true) reasons.add('under_14_candidate');
  if (result?.minor_safe_track === true) reasons.add('minor_safe_track');
  if (state?.storage_frozen_under_14 || state?.pending_under_14_confirm || state?.access_quarantined) reasons.add('storage_frozen_under_14');
  if (state?.age_status === 'minor_under_14' || state?.age_status === 'minor_14_18' || state?.minor_relocked) reasons.add('minor_safe_track');
  if (result?.unverified_fact_guard === true) reasons.add('unverified_fact_guard');
  if (result?.e2e_sealed_local_only === true || state?.e2e_sealed_local_only === true) reasons.add('e2e_sealed_local_only');
  if (!result?.model_tier || result.model_tier.llm_eligible !== true || result.model_tier.tier === 'deterministic_only' || result.model_tier.tier === 'safety_fixed') reasons.add('budget_or_safety_tier');
  for (const f of GUARD_FLAGS) if (state?.[f]) reasons.add('guarded');
  return [...reasons];
}

const kstMonth = ms => new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 7);
const prevKstMonth = ms => {
  const cur = new Date(ms + 9 * 3600 * 1000);
  const prevEnd = Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth(), 0);
  return new Date(prevEnd).toISOString().slice(0, 7);
};
const kstHour = ms => new Date(ms + 9 * 3600 * 1000).getUTCHours();

export function createSolioMotifPhase3({
  motif,
  customerIdentity,
  nativeIdentity,
  store,
  origin = 'https://workspace.synk.im',
  send,
  now = () => Date.now(),
  clientAddress = createClientAddress(),
  stopping = () => false,
  env = process.env,
  aiConfig = null,
  aiFetch = null,
  wipeGraceMs = SOLIO_MOTIF_PHASE3_LIMITS.wipeGraceMs,
  limits = SOLIO_MOTIF_PHASE3_LIMITS,
} = {}) {
  const bridge = motif?.phase3Bridge;
  if (!bridge || typeof bridge.appendEvents !== 'function' || !store || typeof send !== 'function') throw new TypeError('motif.phase3Bridge, store, send가 필요합니다.');
  if (!customerIdentity || typeof customerIdentity.authenticate !== 'function' || typeof nativeIdentity !== 'function') throw new TypeError('customerIdentity, nativeIdentity가 필요합니다.');
  const L = { ...SOLIO_MOTIF_PHASE3_LIMITS, ...(isObject(limits) ? limits : {}) };
  const grace = Number.isSafeInteger(wipeGraceMs) && wipeGraceMs >= 0 ? wipeGraceMs : L.wipeGraceMs;
  const tier = bridge.serverTrialTier || 'T1';
  const ipAttempts = createAttemptLimiter({ limit: L.ipPerMinute, windowMs: 60_000, maxEntries: 4000, now });
  const accountAttempts = createAttemptLimiter({ limit: L.accountPerMinute, windowMs: 60_000, maxEntries: 4000, now });
  const iso = () => new Date(now()).toISOString();
  const reserve = (limiter, key) => { try { limiter.reserve(key); } catch (error) { if (error?.status === 429) throw fault(429, 'RATE_LIMITED', { retryable: true }); throw error; } };
  const keyed = (...parts) => createHmac('sha256', store.key).update(parts.join('\0')).digest('hex');
  const newId = tag => `p3-${String(tag || 'ev').replace(/[^a-z0-9_]/gi, '').slice(0, 24)}-${randomUUID()}`;

  // ── 월 예산 원자 선차감(CA5 · GA6 · GC14 · srv4 GC4: 미존재 null/undefined만 0원, false/비객체/손상 문서는 fail-closed 상한 처리) ──
  const usageIdOf = (subject, month) => keyed('solio-motif-phase3-usage', subject, month);
  const safeSpentOf = doc => {
    if (doc === null || doc === undefined) return 0;
    if (!isObject(doc) || typeof doc.spentKrw !== 'number' || !Number.isFinite(doc.spentKrw) || doc.spentKrw < 0) return L.budgetHardKrw;
    return doc.spentKrw;
  };
  function readBudget(subject) {
    const month = kstMonth(now());
    const doc = store.get(SOLIO_MOTIF_KINDS.phase3Usage, usageIdOf(subject, month));
    return { month, spentKrw: safeSpentOf(doc) };
  }
  // srv9 GE1 · GF1: 예산 선차감과 같은 트랜잭션에 과금 표식(원문 없음)을 남겨, 호출 도중 재시작해도 같은 요청을 다시 과금하지 않는다
  const IDEM_KIND = 'solioMotifPhase3Idem';
  function reserveBudget(subject, costKrw, idemMarker = null) {
    const month = kstMonth(now());
    const id = usageIdOf(subject, month);
    return store.transaction(() => {
      const doc = store.get(SOLIO_MOTIF_KINDS.phase3Usage, id);
      const spent = safeSpentOf(doc);
      if (spent >= L.budgetHardKrw || spent + costKrw > L.budgetHardKrw) return { ok: false, month, spentKrw: spent };
      const next = {
        v: 1,
        month,
        spentKrw: spent + costKrw,
        calls: (Number.isSafeInteger(doc?.calls) ? doc.calls : 0) + 1,
        refunds: Number.isSafeInteger(doc?.refunds) ? doc.refunds : 0,
        ...(isObject(doc?.recentTurnsByScope) ? { recentTurnsByScope: doc.recentTurnsByScope } : {}),
        updatedAt: iso(),
      };
      store.put(SOLIO_MOTIF_KINDS.phase3Usage, id, next);
      if (idemMarker) store.put(IDEM_KIND, idemMarker.key, idemMarker.body);
      return { ok: true, month, costKrw, spentKrw: next.spentKrw };
    });
  }
  function refundBudget(subject, reservation) {
    if (!reservation?.ok) return;
    const id = usageIdOf(subject, reservation.month);
    store.transaction(() => {
      const doc = store.get(SOLIO_MOTIF_KINDS.phase3Usage, id);
      if (!isObject(doc) || typeof doc.spentKrw !== 'number' || !Number.isFinite(doc.spentKrw)) return;
      store.put(SOLIO_MOTIF_KINDS.phase3Usage, id, { ...doc, spentKrw: Math.max(0, doc.spentKrw - reservation.costKrw),
        refunds: (Number.isSafeInteger(doc.refunds) ? doc.refunds : 0) + 1, updatedAt: iso() });
    });
  }
  // GC22 · GD18 · GD12: 계정 · 칸 · 파기 에포크별 최근 10턴 탐색 이력(재기동 시 월별 usage 문서 내 불리언 기록 · 원장 꼬리 복원) 및 심야 연속 턴 추적
  const RECENT_TURNS_MAX_KEYS = 4000;
  const recentTurnsMap = new Map();
  const lateNightTurnsMap = new Map();
  const recentTurnsKey = (subject, compartment, wipeEpoch) => `${subject}:${compartment}:${wipeEpoch}`;
  const scopeTurnsKey = (compartment, wipeEpoch) => `${compartment}:${wipeEpoch}`;
  const TURN_HISTORY_KINDS = new Set([
    'explore_predicted', 'explore_answered', 'core_declared', 'safe_boundary_added',
    'overlay_upserted', 'persona_feedback', 'persona_slow_signal',
  ]);
  // srv5 GD7: 최근 10턴 탐색 이력은 복원과 기록 모두 같은 상한 삽입 함수로 4,000키 이내를 유지한다
  function setRecentTurns(key, list) {
    recentTurnsMap.delete(key);
    recentTurnsMap.set(key, list);
    while (recentTurnsMap.size > RECENT_TURNS_MAX_KEYS) {
      const oldest = recentTurnsMap.keys().next().value;
      if (oldest === undefined) break;
      recentTurnsMap.delete(oldest);
    }
  }
  function recentTurnsFor(subject, compartment, wipeEpoch, bundleEvents = null) {
    const key = recentTurnsKey(subject, compartment, wipeEpoch);
    const cached = recentTurnsMap.get(key);
    if (Array.isArray(cached)) return cached.slice(-10);
    // GC9 · GD18 · srv3 GC12: 재시작 직후 현재 월(없으면 직전 월)의 phase3Usage 단일 문서 안 최근 10턴 기록을 우선 복원하고, 없을 때만 원장 꼬리에서 복원한다
    try {
      const sKey = scopeTurnsKey(compartment, wipeEpoch);
      const curMs = now();
      const curDoc = store.get(SOLIO_MOTIF_KINDS.phase3Usage, usageIdOf(subject, kstMonth(curMs)));
      let savedTurns = curDoc?.recentTurnsByScope?.[sKey];
      if (!Array.isArray(savedTurns)) {
        const prevDoc = store.get(SOLIO_MOTIF_KINDS.phase3Usage, usageIdOf(subject, prevKstMonth(curMs)));
        savedTurns = prevDoc?.recentTurnsByScope?.[sKey];
      }
      if (Array.isArray(savedTurns)) {
        const restored = savedTurns.slice(-10).map(t => ({ isExplore: Boolean(t?.isExplore) }));
        setRecentTurns(key, restored);
        return restored.slice();
      }
    } catch { /* 저장소 읽기 오류 시 원장 꼬리 복원으로 진행 */ }
    if (Array.isArray(bundleEvents) && bundleEvents.length) {
      const seeded = [];
      for (const ev of bundleEvents) {
        if (!isObject(ev) || ev.purged === true || ev.payload === null) continue;
        if (wipeEpoch > 0 && Number.isFinite(Number(ev.wipe_epoch)) && Number(ev.wipe_epoch) < wipeEpoch) continue;
        if (TURN_HISTORY_KINDS.has(ev.kind)) seeded.push({ isExplore: ev.kind === 'explore_predicted' });
      }
      const tail = seeded.slice(-10);
      if (tail.length) {
        setRecentTurns(key, tail);
        return tail.slice();
      }
    }
    return [];
  }
  function recordRecentTurn(subject, compartment, wipeEpoch, isExplore, bundleEvents = null) {
    const key = recentTurnsKey(subject, compartment, wipeEpoch);
    const prev = recentTurnsFor(subject, compartment, wipeEpoch, bundleEvents);
    const next = [...prev.slice(-9), { isExplore: Boolean(isExplore) }];
    setRecentTurns(key, next);
    try {
      const month = kstMonth(now());
      const id = usageIdOf(subject, month);
      const sKey = scopeTurnsKey(compartment, wipeEpoch);
      store.transaction(() => {
        const doc = store.get(SOLIO_MOTIF_KINDS.phase3Usage, id);
        // CC4: 기존 예산 문서가 비객체 값으로 손상돼 fail-closed 상태일 때 0원으로 덮어쓰지 않고 보존한다
        if (doc !== null && doc !== undefined && !isObject(doc)) return;
        const scopes = isObject(doc?.recentTurnsByScope) ? { ...doc.recentTurnsByScope } : {};
        scopes[sKey] = next;
        // 칸별 최신 에포크 중심으로 최근 8개 키만 유지해 문서 크기를 작게 묶는다
        const sKeys = Object.keys(scopes);
        if (sKeys.length > 8) {
          for (const drop of sKeys.slice(0, sKeys.length - 8)) delete scopes[drop];
        }
        const nextDoc = isObject(doc)
          ? { ...doc, recentTurnsByScope: scopes, updatedAt: iso() }
          : { v: 1, month, spentKrw: 0, calls: 0, refunds: 0, recentTurnsByScope: scopes, updatedAt: iso() };
        store.put(SOLIO_MOTIF_KINDS.phase3Usage, id, nextDoc);
      });
    } catch { /* 메모리 캐시는 이미 갱신됨 */ }
  }
  // CC3 · C8: 판정 시점에는 심야 카운터를 읽기만 하고(peek), 정상 응답 턴(!ephemeral && !e2e && action==='respond') 완료 시점에만 갱신(commit)한다
  function peekLateNightTurns(subject, compartment, wipeEpoch, localHour) {
    if (localHour < 0 || localHour > 4) return 0;
    const key = recentTurnsKey(subject, compartment, wipeEpoch);
    const curMs = now();
    const prev = lateNightTurnsMap.get(key);
    return prev && Number.isFinite(prev.at) && (curMs - prev.at) <= 6 * 3600 * 1000 ? prev.count + 1 : 1;
  }
  function commitLateNightTurn(subject, compartment, wipeEpoch, localHour) {
    const key = recentTurnsKey(subject, compartment, wipeEpoch);
    if (localHour >= 0 && localHour <= 4) {
      const curMs = now();
      const prev = lateNightTurnsMap.get(key);
      const nextCount = prev && Number.isFinite(prev.at) && (curMs - prev.at) <= 6 * 3600 * 1000 ? prev.count + 1 : 1;
      lateNightTurnsMap.delete(key);
      lateNightTurnsMap.set(key, { count: nextCount, at: curMs });
      if (lateNightTurnsMap.size > RECENT_TURNS_MAX_KEYS) {
        const oldest = lateNightTurnsMap.keys().next().value;
        if (oldest !== undefined) lateNightTurnsMap.delete(oldest);
      }
      return nextCount;
    }
    lateNightTurnsMap.delete(key);
    return 0;
  }

  // ── 외부 LLM 설정(SYNK_MOTIF_AI_ENABLED === '1' + 주소 · 열쇠 · 모델, 또는 시험용 aiConfig + aiFetch) ──
  function aiSettings() {
    if (env?.SYNK_MOTIF_AI_ENABLED !== '1') return null;
    if (isObject(aiConfig) && typeof aiFetch === 'function') {
      const cost = Number.isSafeInteger(aiConfig.estimatedCallCostKrw) && aiConfig.estimatedCallCostKrw > 0 ? aiConfig.estimatedCallCostKrw : L.estimatedCallCostKrw;
      return { url: String(aiConfig.url || 'https://llm.invalid/v1/chat/completions'), key: String(aiConfig.key || ''), model: String(aiConfig.model || 'motif-standard'),
        lightModel: String(aiConfig.lightModel || aiConfig.model || 'motif-light'), costKrw: cost, fetch: aiFetch };
    }
    const url = env.SYNK_MOTIF_AI_URL, key = env.SYNK_MOTIF_AI_KEY, model = env.SYNK_MOTIF_AI_MODEL;
    if (typeof url !== 'string' || !url.startsWith('https://') || typeof key !== 'string' || !key || typeof model !== 'string' || !model) return null;
    // srv8 GD5: 호출 단가는 문자열 전체를 검사해 양의 십진수만 받고 원 단위로 올려 예약한다. 잘못된 값('abc', '-5', '1.5원', '0')은 외부 호출을 막는다(fail-closed)
    const rawCost = env.SYNK_MOTIF_AI_CALL_COST_KRW;
    let costKrw = L.estimatedCallCostKrw;
    if (rawCost !== undefined && rawCost !== null && String(rawCost) !== '') {
      const costStr = String(rawCost);
      const costNum = Number(costStr);
      if (!/^\d+(?:\.\d+)?$/.test(costStr) || !Number.isFinite(costNum) || costNum <= 0) return null;
      costKrw = Math.ceil(costNum);
      if (!Number.isSafeInteger(costKrw)) return null;
    }
    return { url, key, model, lightModel: env.SYNK_MOTIF_AI_LIGHT_MODEL || model, costKrw, fetch: globalThis.fetch };
  }
  // srv5 GD1: 외부 LLM 시스템 문맥에는 사용자 입력 원문 b.text를 절대 싣지 않고 서버가 정의한 닫힌 code별 정본 규칙 문구만 싣는다
  const SAFE_BOUNDARY_CANONICAL_PROMPT = Object.freeze({
    exclude_lower_body_exercise: '하체와 점프 운동 제안 제외',
    exclude_lumbar_load_exercise: '허리 부담이 큰 운동 제안 제외',
    exclude_shoulder_load_exercise: '어깨 부담이 큰 운동 제안 제외',
    exclude_dairy_diet: '유제품 포함 식단 제안 제외',
    exclude_nut_diet: '견과류 포함 식단 제안 제외',
    exclude_shellfish_diet: '갑각류 포함 식단 제안 제외',
    exclude_gluten_diet: '밀가루와 글루텐 식단 제안 제외',
  });
  // 외부 LLM 문맥: 확정 공통 기준만 싣고 금지선 원문 · 민감 꼬리표 · 가족 사생활 원문 · 단음절 금지어/차단 주제와 겹치는 값은 싣지 않는다(D3 · CD3 · C3 · C7)
  function llmContext(state, result) {
    const hits = value => MOTIF_CORE.isTextBlockedByForbid(value, state);
    const lines = [];
    for (const [slot, entry] of Object.entries(isObject(state?.universal_core) ? state.universal_core : {})) {
      if (slot === 'forbid_list' || !isObject(entry) || typeof entry.value !== 'string') continue;
      if (['sensitive_raw', 'sensitive_derived', 'third_party'].includes(entry.sensitivity_tag)) continue;
      const normVal = entry.value.normalize('NFKC');
      // D2 · GD1 · C3 · C7: 저장된 반복 과업 · 선언 안에 비밀 토큰 · 인증번호 · 카드번호 · 민감 건강/가족 사생활 원문 · 금지어/차단 주제가 있으면 외부 LLM 문맥에서 제외한다
      if (MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(normVal) || MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(normVal) || SECRET_OR_PII_RE.test(normVal) || hits(normVal)) continue;
      lines.push(`${MOTIF_CORE.humanSlotLabel(slot)}: ${entry.value.slice(0, 80)}`);
    }
    // GD7 · srv5 GD1 · srv6 D5: 탈민감 안전 제외 경계는 닫힌 code별 서버 정본 문구이므로 금지선 키워드와 겹쳐도 항상 외부 LLM 시스템 문맥에 전달한다
    const boundaryLines = [...new Set(
      (Array.isArray(state?.safe_boundaries) ? state.safe_boundaries : [])
        .map(b => (isObject(b) && typeof b.code === 'string' && Object.hasOwn(SAFE_BOUNDARY_CANONICAL_PROMPT, b.code)
          ? SAFE_BOUNDARY_CANONICAL_PROMPT[b.code] : ''))
        .filter(Boolean),
    )].slice(0, 8);
    const honorific = state?.persona?.honorific === 'casual' ? '편한 반말' : '정중한 존댓말';
    const short = result?.model_tier?.tier === 'minimal_declared' || result?.model_tier?.tier === 'ultra_light_companion';
    return [
      'SYNK 모티프 대화 파트너로서 한국어로 답한다.',
      `말투: ${honorific}. ${short ? '두세 문장 안으로 짧게 답한다.' : '핵심부터 다섯 문장 안으로 답한다.'}`,
      '실시간 가격, 시세, 날씨, 뉴스 수치와 출처 없는 숫자는 만들지 않는다. 의료, 법률, 투자 판단은 확정해 말하지 않는다.',
      '가운뎃점과 줄표 기호는 쓰지 않는다.',
      ...(lines.length ? ['사용자가 확정한 답변 선호:', ...lines.slice(0, 12)] : []),
      ...(boundaryLines.length ? ['안전 제외 규칙(아래 항목은 절대 추천하지 않는다):', ...boundaryLines] : []),
    ].join('\n');
  }
  async function callLlm(settings, state, result, text) {
    const short = result?.model_tier?.tier === 'minimal_declared' || result?.model_tier?.tier === 'ultra_light_companion';
    const response = await settings.fetch(settings.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.key}` },
      body: JSON.stringify({ model: short ? settings.lightModel : settings.model, max_tokens: short ? 200 : 500,
        messages: [{ role: 'system', content: llmContext(state, result) }, { role: 'user', content: text }] }),
      redirect: 'error',
      signal: AbortSignal.timeout(L.llmTimeoutMs),
    });
    if (!response || !response.ok) throw new Error('LLM_HTTP');
    // GC4: 공급자가 HTTP 200을 반환한 뒤 본문 스트림 끊김 · 파싱 오류가 나면 이미 과금된 호출이므로 환불 제외 표시(providerBilled)를 붙인다
    let data;
    try {
      data = await response.json();
    } catch {
      const err = new Error('LLM_BODY_READ_FAILED');
      err.providerBilled = true;
      throw err;
    }
    const out = data?.choices?.[0]?.message?.content ?? data?.output_text
      ?? (Array.isArray(data?.output) ? data.output.flatMap(o => (Array.isArray(o?.content) ? o.content : [])).map(c => c?.text).filter(t => typeof t === 'string').join('\n') : null);
    // GD8: 공급자가 200 OK와 토큰 사용량(usage)을 반환한 빈 응답은 비용이 과금된 호출이므로 환불 제외 표시를 붙인다
    if (typeof out !== 'string' || !out.trim()) {
      const err = new Error('LLM_EMPTY');
      if (isObject(data?.usage)) err.providerBilled = true;
      throw err;
    }
    return out;
  }

  // ── 요청 읽기 ──
  const mediaType = req => String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  function readRaw(req, maxBytes) {
    return new Promise((resolve, reject) => {
      const declared = Number(req.headers['content-length']);
      if (Number.isFinite(declared) && declared > maxBytes) { req.resume(); reject(fault(413, 'PAYLOAD_TOO_LARGE')); return; }
      const chunks = [];
      let bytes = 0;
      let done = false;
      req.on('data', part => {
        if (done) return;
        bytes += part.length;
        if (bytes > maxBytes) { done = true; req.resume(); reject(fault(413, 'PAYLOAD_TOO_LARGE')); return; }
        chunks.push(part);
      });
      req.on('end', () => {
        if (done) return;
        done = true;
        try { resolve(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); } catch { reject(invalid()); }
      });
      req.on('error', () => { if (!done) { done = true; reject(invalid()); } });
    });
  }
  async function readJson(req, maxBytes) {
    if (mediaType(req) !== 'application/json') throw invalid();
    const raw = await readRaw(req, maxBytes);
    let input;
    try { input = JSON.parse(raw); } catch { throw invalid(); }
    if (!isObject(input)) throw invalid();
    // 주체는 로그인 세션 · Bearer만 정한다(본문 지정 거부)
    if (SUBJECT_KEYS.some(k => Object.hasOwn(input, k))) throw invalid();
    return input;
  }
  function onlyKeys(input, allowed, required = []) {
    for (const key of Object.keys(input)) if (!allowed.includes(key)) throw invalid();
    for (const key of required) if (!Object.hasOwn(input, key)) throw invalid();
  }
  const compartmentOf = value => { const c = value === undefined ? 'personal' : value; if (!COMPARTMENTS.includes(c)) throw invalid(); return c; };
  const optBool = (value, fallback = false) => { if (value === undefined) return fallback; if (typeof value !== 'boolean') throw invalid(); return value; };
  const safeIds = (value, max) => {
    if (!Array.isArray(value) || !value.length || value.length > max || value.some(v => typeof v !== 'string' || !SAFE_ID.test(v))) throw invalid();
    return [...new Set(value)];
  };
  const textOf = (value, max = L.textMaxChars) => {
    if (typeof value !== 'string') throw invalid();
    const clean = value.normalize('NFC');
    if (!clean.trim() || [...clean].length > max) throw invalid();
    return clean;
  };

  // ── 인증(웹: 고객 세션 + CSRF + Origin, 네이티브: Bearer) ──
  function identityFault(error) {
    if (error instanceof Phase3Fault) return error;
    const status = Number.isInteger(error?.status) ? error.status : 503;
    if (status === 401) return fault(401, 'AUTH_REQUIRED');
    if (status === 429) return fault(429, 'RATE_LIMITED', { retryable: true });
    if (status === 403) return fault(403, error?.code === 'CUSTOMER_CSRF' ? 'CSRF_REJECTED' : (error?.code === 'CUSTOMER_ORIGIN' ? 'ORIGIN_REJECTED' : String(error?.code || 'FORBIDDEN').replace(/^CUSTOMER_/, '')));
    if (status >= 400 && status < 500) return fault(status, String(error?.code || 'INVALID_INPUT').replace(/^CUSTOMER_/, ''));
    return fault(503, 'TEMPORARY_UNAVAILABLE', { retryable: true });
  }
  async function webAuth(req) {
    let auth;
    try { auth = await customerIdentity.authenticate(req); } catch (error) { throw identityFault(error); }
    if (!auth || !customerIdentity.isCurrent(auth)) throw fault(401, 'AUTH_REQUIRED');
    const subject = String(auth.user?.synkUserId || '');
    if (!UUID.test(subject)) throw fault(401, 'AUTH_REQUIRED');
    return { web: true, auth, subject: subject.toLowerCase() };
  }
  async function nativeAuth(req) {
    let subject;
    try { subject = await nativeIdentity(req); } catch (error) {
      if (isEntryFault(error)) throw identityFault(error);
      throw identityFault(error);
    }
    if (!UUID.test(subject || '')) throw fault(503, 'TEMPORARY_UNAVAILABLE', { retryable: true });
    return { web: false, subject: subject.toLowerCase() };
  }
  const authenticate = (req, web) => (web ? webAuth(req) : nativeAuth(req));
  const requireOrigin = req => { if (req.headers.origin !== origin) throw fault(403, 'ORIGIN_REJECTED'); };
  function requireCsrf(req, who) {
    try { customerIdentity.requireCsrf(req, who.auth); } catch (error) { throw identityFault(error); }
  }
  function requireGetCsrf(req, who) {
    if (req.headers.origin !== undefined && req.headers.origin !== origin) throw fault(403, 'ORIGIN_REJECTED');
    if (!who.auth || !customerIdentity.isCurrent(who.auth)) throw fault(401, 'AUTH_REQUIRED');
    const sent = req.headers['x-csrf-token'];
    const expected = who.auth.csrfToken;
    if (typeof sent !== 'string' || !sent || typeof expected !== 'string' || !expected) throw fault(403, 'CSRF_REJECTED');
    const a = Buffer.from(sent, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw fault(403, 'CSRF_REJECTED');
  }
  // 본문 읽기 뒤 · 외부 LLM 호출 뒤 재인증(A5 · GC1 · D5 · CD5): 최신 세션 latest 기준으로 계정 · 유효성 · CSRF를 모두 검증한다
  async function reauth(req, who, method) {
    if (who.web) {
      let latest;
      try { latest = await customerIdentity.authenticate(req); } catch (error) { throw identityFault(error); }
      const latestId = String(latest?.user?.synkUserId || '');
      if (!latest || !UUID.test(latestId) || latestId.toLowerCase() !== who.subject || !customerIdentity.isCurrent(latest)) {
        throw fault(401, 'AUTH_REQUIRED');
      }
      if (method === 'POST') {
        try { customerIdentity.requireCsrf(req, latest); } catch (error) { throw identityFault(error); }
      }
    } else {
      const again = await nativeAuth(req);
      if (again.subject !== who.subject) throw fault(401, 'AUTH_REQUIRED');
    }
    bridge.available();
  }

  // ── 상태 접기 ──
  function overlaySafety(state, flags) {
    const f = isObject(flags) ? flags : {};
    if (f.age_status && (AGE_RANK[f.age_status] ?? -1) > (AGE_RANK[state.age_status] ?? 0)) state.age_status = f.age_status;
    if (f.minor_relocked) {
      state.minor_relocked = true;
      if ((AGE_RANK[state.age_status] ?? 0) < AGE_RANK.minor_14_18) state.age_status = 'minor_14_18';
    }
    // srv5 D5: 행 안전 플래그로 만 14세 미만 저장 동결이 확정되면 남아 있던 확인 대기 표식을 즉시 정리한다
    if (f.storage_frozen_under_14) {
      state.storage_frozen_under_14 = true;
      state.pending_under_14_confirm = false;
    }
    if (f.access_quarantined) state.access_quarantined = true;
    // srv7 Carbon D5: f.minor_relocked 여부와 무관하게 최종 상태가 미성년(minor_14_18·minor_under_14)이거나 만 14세 미만 저장 동결이면 성인 전용 민감 동의와 relation_values 오버레이를 함께 초기화한다
    if (state.age_status === 'minor_14_18' || state.age_status === 'minor_under_14' || state.storage_frozen_under_14 === true) {
      state.sensitive_derived_consent = false;
      state.destination_sensitive_consents = {};
      if (isObject(state.domain_overlays) && Object.hasOwn(state.domain_overlays, 'relation_values')) {
        state.domain_overlays = { ...state.domain_overlays, relation_values: {} };
      }
    }
    return state;
  }
  function loadContext(subject, compartment) {
    const st = bridge.readState(subject, compartment);
    const nowIso = iso();
    let state;
    if (st.e2eSealed) {
      // CA3 · 4: E2E 봉인 칸은 원장을 복호화하지 않고 neutral_default 빈 상태에 행 평문 안전 플래그만 덮는다
      state = MOTIF_CORE.foldLedger([], { subjectId: subject, compartmentId: compartment, initialAgeStatus: 'unknown', trialTier: tier, now: nowIso });
    } else {
      const meta = isObject(st.bundle?.meta) ? st.bundle.meta : {};
      const events = Array.isArray(st.bundle?.events) ? st.bundle.events : [];
      const first = events.find(ev => isObject(ev) && typeof ev.subject_id === 'string' && ev.subject_id)?.subject_id;
      const subjectId = typeof meta.subject_id === 'string' && meta.subject_id ? meta.subject_id : (first || subject);
      const initialAgeStatus = Object.hasOwn(AGE_RANK, meta.age_status) ? meta.age_status : 'unknown';
      const compactedCancelCheckpoints = Array.isArray(meta.compacted_cancel_checkpoints) ? meta.compacted_cancel_checkpoints : null;
      state = MOTIF_CORE.foldLedger(events, { subjectId, compartmentId: compartment, initialAgeStatus, trialTier: tier, now: nowIso, compactedCancelCheckpoints });
      if (meta.pending_under_14_confirm === true && !state.storage_frozen_under_14) state.pending_under_14_confirm = true;
    }
    overlaySafety(state, st.safetyFlags);
    if (st.pendingWipe) state.pending_wipe = { started_at: st.pendingWipe.requestedAt, finalize_at: st.pendingWipe.graceUntil, wipe_id: st.pendingWipe.wipeId, source: 'server' };
    state.e2e_sealed_local_only = st.e2eSealed === true;
    return { st, state, compartment, wipeEpoch: st.row.wipeEpoch ?? 0, mode: st.row.mode || 'server_encrypted', e2e: st.e2eSealed === true };
  }
  const lockReason = state => GUARD_FLAGS.find(f => !!state?.[f]) || null;
  const publicPending = pw => {
    if (!isObject(pw)) return null;
    const until = Date.parse(pw.graceUntil);
    return { wipe_id: pw.wipeId, requested_at: pw.requestedAt, grace_until: pw.graceUntil, cascade_company: pw.cascadeCompany === true,
      remaining_ms: Number.isFinite(until) ? Math.max(0, until - now()) : 0 };
  };
  const mkEvent = (ctx, kind, payload, sensitivity_tag = 'daily_taste') => MOTIF_CORE.createEvent({ id: newId(kind), ts: iso(), kind, subject_id: ctx.state.subject_id,
    compartment_id: ctx.compartment, sensitivity_tag, wipe_epoch: ctx.wipeEpoch, payload });
  const personalWipeEpochOf = c => (c?.compartment === 'company' ? (c.st?.personalWipeEpoch ?? c.st?.row?.personalWipeEpoch ?? 0) : 0);
  const effectiveAgeStatus = (state, forceMinor1418 = false) => {
    if (state?.age_status === 'minor_under_14') return 'minor_under_14';
    if (forceMinor1418 || state?.minor_relocked === true || state?.age_status === 'minor_14_18') return 'minor_14_18';
    return state?.age_status || 'unknown';
  };
  const persist = (who, ctx, events, opts = {}) => {
    const { excludeIdemKey = null, ...bridgeOpts } = opts || {};
    const out = bridge.appendEvents(who.subject, ctx.compartment, events, { expectedWipeEpoch: ctx.wipeEpoch, expectedMode: ctx.mode, ...bridgeOpts });
    if (Array.isArray(events) && events.some(ev => ev?.kind === 'minor_relocked' || ev?.kind === 'under_14_confirmed' || ev?.kind === 'under_14_pending')) {
      clearTurnIdempotency(who.subject, { excludeKey: excludeIdemKey });
    }
    return out;
  };

  function weeklyCardOf(state) {
    const persona = state?.persona;
    if (!persona || state.e2e_sealed_local_only) return null;
    const drift = MOTIF_CORE.checkWeeklyDriftCard(persona);
    if (!drift?.needed) return null;
    const T = MOTIF_CORE.VOICE_TEXT;
    return { needed: true, drifts: drift.drifts, summary: drift.summary, subject_id: persona.subject_id, compartment_id: persona.compartment_id,
      wipe_epoch: state.wipe_epoch, confirm_seq: persona.confirm_seq, card_checkpoint_id: drift.card_checkpoint_id, message: T.weeklyDriftPrompt,
      actions: [{ id: 'keep', label: T.weeklyDriftKeep }, { id: 'rollback', label: T.weeklyDriftRollback }, { id: 'adjust', label: T.weeklyDriftAdjust }] };
  }
  function catalystSnapshot(state) {
    const c = state.catalyst || MOTIF_CORE.createEmptyCatalystState();
    const T = MOTIF_CORE.CATALYST_TEXT;
    // GA18 · GC19: 나중에 추가된 금지선 · 차단 주제에 걸리는 제안과 수정된 본문까지 포함해 초안 노출을 차단한다
    const blockedIds = new Set(c.proposals.filter(p => MOTIF_CORE.isProposalBlockedByForbid(p, state)).map(p => p.proposal_id));
    const proposals = c.proposals.filter(p => !blockedIds.has(p.proposal_id)).map(p => ({ proposal_id: p.proposal_id, template_id: p.template_id, intent_enum: p.intent_enum, title: p.title, reason_line: p.reason_line,
      branches: p.branches, estimated_time_min: p.estimated_time_min, estimated_cost_note: p.estimated_cost_note, done_criteria: p.done_criteria, status: p.status,
      accepted_branch_id: p.accepted_branch_id, proposed_at: p.proposed_at }));
    const drafts = c.active_drafts
      .filter(d => !blockedIds.has(d.proposal_id) && !MOTIF_CORE.isTextBlockedByForbid(d.text, state) && !MOTIF_CORE.isTextBlockedByForbid(d.title, state))
      .map(d => ({ draft_id: d.draft_id, proposal_id: d.proposal_id, template_id: d.template_id, branch_id: d.branch_id, title: d.title,
        text: d.text, used: d.used === true, edit_count: d.edits.length, generated_at: d.generated_at }));
    const active = proposals.filter(p => p.status !== 'dismissed' && p.status !== 'used');
    const guarded = MOTIF_CORE.isCatalystGuarded(state);
    const notice = guarded ? T.catalystGuarded
      : c.weekly_cap_reached ? (active.length ? T.catalystWeeklyCap : T.catalystWeeklyCapEmpty)
        : (proposals.length ? null : T.catalystEmpty);
    return { proposals, active_drafts: drafts, weekly_proposed_count: c.weekly_proposed_count, weekly_cap_reached: c.weekly_cap_reached, funnel: { ...c.funnel },
      l4_strength_count: c.l4_strengths.length, guarded, notice, human_action_notice: T.catalystHumanNotice };
  }
  function eduProfileOf(doc) {
    const p = isObject(doc?.profile) ? doc.profile : {};
    return {
      tutorId: MOTIF_CORE.EDU_SUPPORTED_TUTORS.includes(p.tutorId) ? p.tutorId : null,
      topikLevel: Number.isSafeInteger(p.topikLevel) && p.topikLevel >= 0 && p.topikLevel <= 6 ? p.topikLevel : 0,
      nativeLang: typeof p.nativeLang === 'string' && NATIVE_LANG_RE.test(p.nativeLang) ? p.nativeLang : 'ko',
      nativeAssistAvailable: p.nativeAssistAvailable === true,
      masteredNodeIds: Array.isArray(p.masteredNodeIds) ? p.masteredNodeIds.filter(id => typeof id === 'string') : [],
      weakNodeIds: Array.isArray(p.weakNodeIds) ? p.weakNodeIds.filter(id => typeof id === 'string') : [],
      settings: isObject(p.settings) ? p.settings : {},
    };
  }
  function eduSnapshot(state, profile) {
    const scope = MOTIF_CORE.resolveEduSafetyAndScope({ ageStatus: state.age_status || 'unknown', topikLevel: profile.topikLevel, nativeLang: profile.nativeLang,
      nativeAssistAvailable: profile.nativeAssistAvailable });
    const strata = MOTIF_CORE.selectStrataRecommendations({ vessel: 'education', topikLevel: profile.topikLevel, masteredNodeIds: profile.masteredNodeIds, weakNodeIds: profile.weakNodeIds });
    return {
      profile: { tutorId: profile.tutorId, topikLevel: profile.topikLevel, nativeLang: profile.nativeLang, nativeAssistAvailable: profile.nativeAssistAvailable,
        masteredNodeIds: profile.masteredNodeIds, weakNodeIds: profile.weakNodeIds },
      scope,
      strata,
      tutors: MOTIF_CORE.EDU_SUPPORTED_TUTORS.map(id => ({ id, name: MOTIF_CORE.PULSE_TUTOR_ENVELOPES[id].name })),
      minor_notice: scope.minor_safe_track ? MOTIF_CORE.VOICE_TEXT.eduMinorNotice : null,
    };
  }
  function statePayload(ctx, vessel, eduDoc) {
    const state = ctx.state;
    const lock = lockReason(state);
    const persona = state.persona;
    const domainId = vessel === 'education' ? 'study' : 'work';
    const profile = eduProfileOf(eduDoc);
    let vector = persona ? MOTIF_CORE.computeEffectivePersona(persona, { domainId, characterEnvelope: state.character_envelope || null }).p_eff : null;
    if (vector && vessel === 'education') vector = MOTIF_CORE.clampPersonaToTutorEnvelope(vector, profile.tutorId);
    const categoryId = persona?.category_chosen ? (persona.active_chat_category_id || 'neutral_default') : 'neutral_default';
    const budget = readBudgetFor(ctx);
    const modelTier = MOTIF_CORE.resolveModelTier({ budgetState: { monthlySpentKrw: budget.spentKrw }, categoryId });
    // CC8: 만 14세 미만 동결 · 격리 상태에서는 기존 기억 영수증 · 촉매 초안 · 교육 개인화 내용을 내려보내지 않는다
    const quarantined = state.storage_frozen_under_14 === true || state.access_quarantined === true;
    return {
      ok: true,
      user_id: ctx.subject,
      compartment: ctx.compartment,
      vessel,
      e2e_sealed_local_only: ctx.e2e,
      e2e_notice: ctx.e2e ? MOTIF_CORE.VOICE_TEXT.e2eWebNotice : null,
      pending_wipe: publicPending(ctx.st.pendingWipe),
      safety_flags: ctx.st.safetyFlags,
      age_status: state.age_status,
      sensitive_derived_consent: state.sensitive_derived_consent === true,
      locked: Boolean(lock),
      lock_reason: lock,
      budget_tier: modelTier.budget_tier ?? modelTier.tier,
      model_tier: modelTier.tier,
      server_trial_tier: tier,
      revision: ctx.st.row.revision,
      wipe_epoch: ctx.wipeEpoch,
      // srv8 GE7: 교육 프로필 · 진도 · 설정 저장 세대 토큰(칸 파기 · 개인 연쇄 파기 · 교육 파기 세대)
      edu_state_token: eduStateTokenOf(ctx),
      memory_version: ctx.st.row.memoryVersion ?? 0,
      persona: {
        category_chosen: persona?.category_chosen === true,
        category_id: categoryId,
        honorific: persona?.honorific === 'casual' ? 'casual' : 'polite',
        axes: MOTIF_CORE.PERSONA_AXES.map(axis => ({ axis, label: MOTIF_CORE.PERSONA_AXIS_META[axis].label, value: vector ? vector[axis] : null })),
      },
      categories: MOTIF_CORE.allowedCategoriesForCompartment(ctx.compartment).map(id => ({ id, label: id === 'neutral_default' ? '기본 파트너' : MOTIF_CORE.CATEGORY_CATALOG[id].label })),
      catalyst: ctx.e2e || quarantined ? null : catalystSnapshot(state),
      edu: vessel === 'education' && !quarantined ? eduSnapshot(state, profile) : null,
      // srv9 GE4: 동결 · 격리 칸에서는 개인 설정도 내려보내지 않는다
      settings: quarantined ? null : profile.settings,
      weekly_card: quarantined ? null : weeklyCardOf(state),
      recent_receipts: ctx.e2e || quarantined ? [] : (state.recent_receipts || []).slice(-10).map(r => ({ event_id: r.event_id, label: r.label, ts: r.ts })),
      under_14_pending: state.pending_under_14_confirm === true,
      day1_notice: MOTIF_CORE.VOICE_TEXT.day1Notice,
    };
  }
  const readBudgetFor = ctx => readBudget(ctx.subject);
  const eduStateTokenOf = ctx => `${ctx.wipeEpoch}:${ctx.st?.personalWipeEpoch ?? 0}:${ctx.st?.eduPurgeEpoch ?? 0}`;
  // srv8 GE7: 클라이언트가 실은 파기 세대 · 교육 저장 세대 토큰이 현재와 다르면 낡은 화면의 저장으로 보고 409로 거절한다
  // srv8-r2 Q62: 웹 화면은 두 값을 늘 함께 보내므로 둘 다 빠진 웹 저장은 낡은 화면으로 보고 거절한다(네이티브는 무토큰 구형 호출만 허용하고, 보낸 값은 똑같이 대조한다)
  function assertEduStateFresh(ctx, input, who) {
    if (who.web === true && input.expectedWipeEpoch === undefined && input.eduStateToken === undefined) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
    // srv9 GE3: 교육 자료를 한 번이라도 파기한 칸은 교육 세대 토큰 없는 저장(웹 · 구형 네이티브)을 모두 낡은 화면으로 본다
    if ((ctx.st?.eduPurgeEpoch ?? 0) > 0 && input.eduStateToken === undefined) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
    if (input.expectedWipeEpoch !== undefined) {
      if (!Number.isSafeInteger(input.expectedWipeEpoch) || input.expectedWipeEpoch < 0) throw invalid();
      if (input.expectedWipeEpoch !== ctx.wipeEpoch) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
    }
    if (input.eduStateToken !== undefined) {
      if (typeof input.eduStateToken !== 'string' || !/^\d{1,15}:\d{1,15}:\d{1,15}$/.test(input.eduStateToken)) throw invalid();
      if (input.eduStateToken !== eduStateTokenOf(ctx)) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
    }
  }
  const readEdu = (who, ctx) => (ctx.e2e ? null : bridge.readEduDoc(who.subject, ctx.compartment));
  function context(who, compartment) {
    const ctx = loadContext(who.subject, compartment);
    ctx.subject = who.subject;
    return ctx;
  }

  // ── GET /state ──
  function getState(who, url) {
    const keys = [...url.searchParams.keys()];
    if (keys.some(k => !['compartment', 'vessel'].includes(k)) || keys.some(k => url.searchParams.getAll(k).length !== 1)) throw invalid();
    const compartment = compartmentOf(url.searchParams.get('compartment') ?? undefined);
    const vessel = url.searchParams.get('vessel') ?? 'voice';
    if (!VESSELS.includes(vessel)) throw invalid();
    const ctx = context(who, compartment);
    return statePayload(ctx, vessel, readEdu(who, ctx));
  }

  // ── POST /turn ──
  // r4 Q7 · r5 GA1 · r5 GA8: 응답 유실 뒤 동일 clientRequestId 재전송 시 중복 LLM 과금과 중복 원장 쓰기를 막는 프로세스 내 24시간 멱등 캐시(평문 미보관 · 민감 차단 응답 미캐시 · 새 표 없음)
  const TURN_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
  const TURN_IDEMPOTENCY_PER_SUBJECT_MAX = 50;
  const TURN_IDEMPOTENCY_MAX = 2000;
  // srv8 GE3: 본문 없는 24시간 과금 · 저장 완료 표식은 본문 상한과 따로 계정당 500건 · 전체 10,000건까지 보존하고, 꽉 차면 조용히 밀어내지 않고 새 턴을 429로 거절한다
  const TURN_IDEMPOTENCY_MARKER_PER_SUBJECT_MAX = 500;
  const TURN_IDEMPOTENCY_MARKER_MAX = 10_000;
  const turnIdempotencyMap = new Map();
  // srv6-r2 CA13/GA23: /turn이 발급한 고영향 음성 확인창의 세대(wipeEpoch)를 서버 메모리(30분 TTL, 최대 2,000건)에 묶어 구형 클라이언트(expectedWipeEpoch 생략)가 파기 후 새 세대에 낡은 확인을 저장하는 것을 차단한다
  const PENDING_VOICE_CONFIRM_TTL_MS = 30 * 60 * 1000;
  const pendingVoiceConfirmMap = new Map();
  // srv8 GE5 · GE6: 확인창마다 1회용 confirm_id를 발급하고 발화 지문(HMAC) · 발급 세대 · wipe_all의 wipeId를 confirm_id 기준으로 따로 보관해, 같은 의도의 다른 확인창끼리 덮어쓰거나 세대를 섞지 않는다
  const voiceConfirmTextHash = (subject, compartment, text) => keyed('motif-voice-confirm', subject, compartment, String(text ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim());
  const prunePendingVoiceConfirms = stamp => {
    for (const [k, v] of pendingVoiceConfirmMap.entries()) {
      if (stamp - v.at > PENDING_VOICE_CONFIRM_TTL_MS) pendingVoiceConfirmMap.delete(k);
    }
    while (pendingVoiceConfirmMap.size > TURN_IDEMPOTENCY_MAX) {
      const oldest = pendingVoiceConfirmMap.keys().next().value;
      if (!oldest) break;
      pendingVoiceConfirmMap.delete(oldest);
    }
  };
  const recordPendingVoiceConfirm = (subject, compartment, intent, text, wipeEpoch, personalWipeEpoch = 0, { cascadeCompany = false } = {}) => {
    const stamp = now();
    const confirmId = randomUUID();
    pendingVoiceConfirmMap.set(confirmId, {
      confirmId,
      subject,
      compartment,
      intent,
      textHash: voiceConfirmTextHash(subject, compartment, text),
      wipeEpoch,
      personalWipeEpoch,
      wipeId: intent === 'wipe_all' ? randomUUID() : null,
      cascadeCompany: intent === 'wipe_all' && compartment === 'personal' && cascadeCompany === true,
      consumed: false,
      at: stamp,
    });
    prunePendingVoiceConfirms(stamp);
    return confirmId;
  };
  // srv9 GF7: 이미 확인하거나 취소한 창이 담긴 턴 응답은 재전송 때 새 confirm_id로 되살리지 않는다
  const settleVoiceConfirm = issued => {
    for (const v of turnIdempotencyMap.values()) if (v.response?.pending_action?.confirm_id === issued.confirmId) v.confirmSettled = true;
  };
  const listPendingVoiceConfirms = (subject, compartment, intent, text) => {
    const stamp = now();
    const hash = typeof text === 'string' && text.trim() ? voiceConfirmTextHash(subject, compartment, text) : null;
    return [...pendingVoiceConfirmMap.values()].filter(v => v.subject === subject && v.compartment === compartment && v.intent === intent
      && stamp - v.at <= PENDING_VOICE_CONFIRM_TTL_MS && (hash === null || v.textHash === hash));
  };
  // srv8-r2 Q61: confirm_id가 없는 구형 확인은 같은 발화의 확인창이 서로 다른 파기 세대(이미 쓴 통째 삭제 창 포함)에 걸쳐 있으면 어느 창인지 고르지 않고 ambiguous로 돌려준다
  const findPendingVoiceConfirm = (subject, compartment, intent, text, expectedWipeEpoch = null) => {
    const all = listPendingVoiceConfirms(subject, compartment, intent, text);
    const narrowed = expectedWipeEpoch === null ? all : all.filter(v => v.wipeEpoch === expectedWipeEpoch);
    const pool = narrowed.length ? narrowed : all;
    const active = pool.filter(v => !v.consumed && !v.cancelled);
    const ambiguous = active.length > 0 && (new Set(pool.map(v => `${v.wipeEpoch}:${v.personalWipeEpoch ?? 0}`)).size > 1
      || new Set(active.map(v => v.cascadeCompany === true)).size > 1);
    // srv9 GF4: 열린 창은 없고 취소한 창만 남았으면 늦게 도착한 확인으로 보고 거절하게 알린다
    return { ambiguous, cancelled: active.length === 0 && pool.some(v => v.cancelled), issued: ambiguous ? null : active.reduce((best, v) => (!best || v.at >= best.at ? v : best), null) };
  };
  // Fable 5.2 설계 검토 #1 · srv5 D2 · GD3 · srv6 D3/GD2/GE1/GE2/E1 · srv6-r2 GA4 · srv7 Carbon E3: 개인 연쇄 파기 시 회사 칸 항목은 personalWipeEpoch 기준으로 무효화하고, 일반 정리에서도 이미 저장·과금된 항목은 평문만 비워 완료 표식을 보존한다
  const clearTurnIdempotency = (subject, { compartment = null, cascadeCompany = false, wiped = false, pendingWipe = false, wipedEpoch = null, excludeKey = null } = {}) => {
    const targetComps = !compartment
      ? COMPARTMENTS
      : (compartment === 'personal' && cascadeCompany ? ['personal', 'company'] : [compartment]);
    const prefixes = targetComps.map(c => `${subject}:${c}:`);
    const stamp = now();
    for (const [k, v] of turnIdempotencyMap.entries()) {
      if (excludeKey && k === excludeKey) continue;
      if (!prefixes.some(p => k.startsWith(p))) continue;
      const isCompanyCascade = compartment === 'personal' && cascadeCompany && k.startsWith(`${subject}:company:`);
      if (wiped && Number.isSafeInteger(wipedEpoch)) {
        if (isCompanyCascade) {
          if (Number.isSafeInteger(v.personalWipeEpoch) && v.personalWipeEpoch >= wipedEpoch) continue;
        } else if (Number.isSafeInteger(v.wipeEpoch) && v.wipeEpoch >= wipedEpoch) {
          continue;
        }
      }
      // srv8 GE2: 처리 중(inFlight) 유료 요청 항목은 지우지 않고 같은 entry.promise를 공유하게 둔 채 완료 시 본문만 비우도록 표시한다
      if (v.inFlight === true) {
        v.redactReplay = true;
        if (wiped) v.invalidatedByWipe = true;
        else if (pendingWipe) v.pendingWipeScrubbed = true;
        continue;
      }
      // srv8 GE1: 과금 뒤 오류로 원장 쓰기만 남은 표식(llmBilled)은 평문이 없으므로 일반 정리에서 그대로 보존한다
      if (v.llmBilled === true && !v.response && !wiped && !pendingWipe) continue;
      const hadStored = Boolean(v.hadStoredEvents || v.sensitiveCompleted || (Array.isArray(v.response?.stored_event_ids) && v.response.stored_event_ids.length > 0));
      const hadBilled = Boolean(v.llmAttempted || v.llmBilled || v.response?.llm_used === true);
      const summaryMeta = v.summaryMeta || (v.response ? {
        compartment: v.response.compartment,
        vessel: v.response.vessel,
        action: v.response.action,
        reason: v.response.reason,
        sensitive_raw_not_stored: v.response.sensitive_raw_not_stored === true,
        ephemeral: v.response.ephemeral === true,
        e2e_sealed_local_only: v.response.e2e_sealed_local_only === true,
      } : null);
      if (wiped || pendingWipe) {
        turnIdempotencyMap.set(k, {
          at: stamp,
          inFlight: false,
          fingerprint: v.fingerprint,
          invalidatedByWipe: wiped || v.invalidatedByWipe === true,
          pendingWipeScrubbed: pendingWipe && !wiped && v.invalidatedByWipe !== true,
          hadStoredEvents: hadStored,
          llmAttempted: hadBilled,
          llmBilled: v.llmBilled === true,
          turnCounted: v.turnCounted === true,
          summaryMeta,
          wipeEpoch: v.wipeEpoch,
          personalWipeEpoch: v.personalWipeEpoch ?? 0,
          mode: v.mode,
          ageStatus: v.ageStatus,
          minorRelocked: v.minorRelocked,
          promise: null,
          response: null,
        });
      } else if (hadStored || hadBilled) {
        turnIdempotencyMap.set(k, {
          at: stamp,
          inFlight: false,
          fingerprint: v.fingerprint,
          invalidatedByWipe: v.invalidatedByWipe === true,
          pendingWipeScrubbed: v.pendingWipeScrubbed === true,
          sensitiveCompleted: true,
          hadStoredEvents: hadStored,
          llmAttempted: hadBilled,
          summaryMeta,
          wipeEpoch: v.wipeEpoch,
          personalWipeEpoch: v.personalWipeEpoch ?? 0,
          mode: v.mode,
          ageStatus: v.ageStatus,
          minorRelocked: v.minorRelocked,
          promise: null,
          response: null,
        });
      } else {
        turnIdempotencyMap.delete(k);
      }
      // srv10 Carbon F1: SQLite 영속 멱등 문서도 같은 조건으로 갱신(무효화) · 삭제한다
      saveIdemDoc(k);
    }
  };
  const idemHasSideEffect = v => Boolean(v.hadStoredEvents || v.sensitiveCompleted || v.llmAttempted || v.llmBilled
    || (Array.isArray(v.response?.stored_event_ids) && v.response.stored_event_ids.length > 0) || v.response?.llm_used === true);
  const idemSummaryMetaOf = v => v.summaryMeta || (v.response ? {
    compartment: v.response.compartment,
    vessel: v.response.vessel,
    action: v.response.action,
    reason: v.response.reason,
    sensitive_raw_not_stored: v.response.sensitive_raw_not_stored === true,
    ephemeral: v.response.ephemeral === true,
    e2e_sealed_local_only: v.response.e2e_sealed_local_only === true,
  } : null);
  // srv9 GE1 · GF1 · GF6: 완료 표식은 발화 · 답변 원문 없이 지문과 상태만 documents에 남겨 재시작 뒤 24시간에도 중복 과금 · 중복 집계를 막는다
  const idemDocOf = v => ({
    v: 1, at: v.at, fingerprint: v.fingerprint, wipeEpoch: v.wipeEpoch, personalWipeEpoch: v.personalWipeEpoch ?? 0, mode: v.mode, ageStatus: v.ageStatus,
    minorRelocked: v.minorRelocked === true, invalidatedByWipe: v.invalidatedByWipe === true, hadStoredEvents: v.hadStoredEvents === true,
    llmAttempted: v.llmAttempted === true, llmBilled: v.llmBilled === true, turnCounted: v.turnCounted === true,
    sensitiveCompleted: v.sensitiveCompleted === true || (Boolean(v.response) && idemHasSideEffect(v)), summaryMeta: idemSummaryMetaOf(v),
  });
  const saveIdemDoc = k => {
    const v = turnIdempotencyMap.get(k);
    try {
      if (v && (idemHasSideEffect(v) || v.turnCounted === true)) store.put(IDEM_KIND, k, idemDocOf(v));
      else store.remove(IDEM_KIND, k);
    } catch { /* 메모리 표식은 이미 남아 있음 */ }
  };
  const loadIdemDoc = (k, stamp) => {
    const doc = store.get(IDEM_KIND, k);
    if (!isObject(doc) || typeof doc.fingerprint !== 'string' || !Number.isFinite(doc.at) || stamp - doc.at > TURN_IDEMPOTENCY_TTL_MS) return undefined;
    const v = { ...doc, inFlight: false, promise: null, response: null };
    turnIdempotencyMap.set(k, v);
    return v;
  };
  let idemDocsPrunedAt = -Infinity;
  const pruneIdemDocs = stamp => {
    if (Math.abs(stamp - idemDocsPrunedAt) < 60 * 60 * 1000) return;
    idemDocsPrunedAt = stamp;
    try { store.removeWhere(IDEM_KIND, "json_extract(body,'$.at') < ?", stamp - TURN_IDEMPOTENCY_TTL_MS); } catch { /* 다음 시간에 다시 정리 */ }
  };
  // srv8 GE3: 본문 상한을 넘는 오래된 완료 항목은 본문만 비운 완료 표식으로 줄이고(부작용 없는 항목만 삭제), 표식 자체는 24시간 TTL 전에는 지우지 않는다
  const compactIdemEntry = (k, v) => {
    if (!idemHasSideEffect(v)) { turnIdempotencyMap.delete(k); return; }
    turnIdempotencyMap.set(k, {
      ...v,
      inFlight: false,
      sensitiveCompleted: true,
      hadStoredEvents: Boolean(v.hadStoredEvents || (Array.isArray(v.response?.stored_event_ids) && v.response.stored_event_ids.length > 0)),
      llmAttempted: Boolean(v.llmAttempted || v.response?.llm_used === true),
      summaryMeta: idemSummaryMetaOf(v),
      promise: null,
      response: null,
    });
  };
  const pruneTurnIdempotency = (stamp, subject = null, { reserveSlot = false } = {}) => {
    const maxTotal = reserveSlot ? Math.max(0, TURN_IDEMPOTENCY_MAX - 1) : TURN_IDEMPOTENCY_MAX;
    const maxPerSubject = reserveSlot ? Math.max(0, TURN_IDEMPOTENCY_PER_SUBJECT_MAX - 1) : TURN_IDEMPOTENCY_PER_SUBJECT_MAX;
    for (const [k, v] of turnIdempotencyMap.entries()) {
      if (!v.inFlight && (stamp - v.at) > TURN_IDEMPOTENCY_TTL_MS) turnIdempotencyMap.delete(k);
    }
    if (subject) {
      const prefix = `${subject}:`;
      const withBody = [];
      for (const [k, v] of turnIdempotencyMap.entries()) {
        if (!v.inFlight && v.response && k.startsWith(prefix)) withBody.push(k);
      }
      while (withBody.length > maxPerSubject) {
        const k = withBody.shift();
        const v = turnIdempotencyMap.get(k);
        if (v) compactIdemEntry(k, v);
      }
    }
    const allWithBody = [];
    for (const [k, v] of turnIdempotencyMap.entries()) if (!v.inFlight && v.response) allWithBody.push(k);
    while (allWithBody.length > maxTotal) {
      const k = allWithBody.shift();
      const v = turnIdempotencyMap.get(k);
      if (v) compactIdemEntry(k, v);
    }
  };
  const idemCapacityFull = subject => {
    const prefix = `${subject}:`;
    let mine = 0, spare = null;
    for (const [k, v] of turnIdempotencyMap.entries()) {
      if (!k.startsWith(prefix)) continue;
      mine += 1;
      if (spare === null && !v.inFlight && !v.response && !idemHasSideEffect(v)) spare = k;
    }
    if (mine < TURN_IDEMPOTENCY_MARKER_PER_SUBJECT_MAX && turnIdempotencyMap.size < TURN_IDEMPOTENCY_MARKER_MAX) return false;
    // 집계 표식만 있는 항목은 documents에 남아 있으므로 메모리에서 먼저 비운다
    return spare === null || !turnIdempotencyMap.delete(spare);
  };
  // srv9 E-4: under_14_pending을 기록한 바로 그 요청의 재전송은, 자신이 켠 확인 대기 잠금뿐일 때 원래 확인 응답을 다시 낸다
  const isOwnUnder14Pending = (meta, state) => meta?.under_14_detected === true && lockReason(state) === 'pending_under_14_confirm';
  const canReplayIdemHit = (hit, currentCtx) => Boolean(
    (!lockReason(currentCtx.state) || (hit.hadStoredEvents === true && isOwnUnder14Pending(hit.summaryMeta, currentCtx.state)))
    && hit.wipeEpoch === currentCtx.wipeEpoch
    && (hit.personalWipeEpoch ?? 0) === personalWipeEpochOf(currentCtx)
    && hit.mode === currentCtx.mode
    && hit.ageStatus === currentCtx.state.age_status
    && hit.minorRelocked === (currentCtx.state.minor_relocked === true),
  );
  const DECL_LABEL_SLOTS = new Set(['answer_length', 'conclusion_order', 'answer_structure']);
  function receiptLabel(ev) {
    if (ev.kind === 'safe_boundary_added') return ev.payload?.text || null;
    if (ev.kind !== 'core_declared') return null;
    const slot = ev.payload?.slot_key;
    if (DECL_LABEL_SLOTS.has(slot)) return `${MOTIF_CORE.humanSlotLabel(slot)} 선호`;
    return MOTIF_CORE.humanSlotLabel(slot);
  }
  async function turn(req, who, input) {
    onlyKeys(input, ['compartment', 'text', 'inputMode', 'confidence', 'backgroundNoise', 'ephemeral', 'vessel', 'localHour', 'clientRequestId', 'expectedWipeEpoch'], ['text']);
    const compartment = compartmentOf(input.compartment);
    const text = textOf(input.text);
    const inputMode = input.inputMode === undefined ? 'text' : input.inputMode;
    if (!['text', 'voice'].includes(inputMode)) throw invalid();
    const confidence = input.confidence === undefined ? null : input.confidence;
    if (confidence !== null && (typeof confidence !== 'number' || !Number.isFinite(confidence) || confidence < 0 || confidence > 1)) throw invalid();
    const backgroundNoise = optBool(input.backgroundNoise);
    const ephemeral = optBool(input.ephemeral);
    const vessel = input.vessel === undefined ? 'voice' : input.vessel;
    if (!['voice', 'education'].includes(vessel)) throw invalid();
    const localHour = input.localHour === undefined ? kstHour(now()) : input.localHour;
    if (!Number.isSafeInteger(localHour) || localHour < 0 || localHour > 23) throw invalid();
    const clientRequestId = input.clientRequestId === undefined ? null : input.clientRequestId;
    if (clientRequestId !== null && (typeof clientRequestId !== 'string' || !UUID.test(clientRequestId))) throw invalid();
    const expectedWipeEpoch = input.expectedWipeEpoch === undefined ? null : input.expectedWipeEpoch;
    if (expectedWipeEpoch !== null && (!Number.isSafeInteger(expectedWipeEpoch) || expectedWipeEpoch < 0)) throw invalid();

    const ctx = context(who, compartment);
    // srv5 GD3: 호출자가 실은 파기 세대가 현재 서버 세대와 다르면 파기 전 재시도로 간주해 재시도 불가 409로 차단한다
    if (expectedWipeEpoch !== null && expectedWipeEpoch !== ctx.wipeEpoch) {
      throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
    }
    // CA3: E2E 봉인 칸은 이번만 대화로만 쓸 수 있다(영구 쓰기는 409)
    if (ctx.e2e && !ephemeral) throw fault(409, 'E2E_SEALED_LOCAL_ONLY');

    const idemKey = clientRequestId ? `${who.subject}:${compartment}:${clientRequestId.toLowerCase()}` : null;
    // r5 GA1: 입력 원문 대신 HMAC 서명만 비교 키로 사용해 민감 발화 원문이 메모리에 남지 않게 한다
    const idemFingerprint = idemKey
      ? keyed('motif-turn-idem-fp', who.subject, compartment, text, inputMode, vessel, String(ephemeral), String(confidence ?? ''), String(Boolean(input.backgroundNoise)), String(input.localHour ?? ''))
      : null;
    const buildRedactedReplay = (meta, currentCtx, reasonTag = 'idempotent_sensitive_dedupe') => ({
      ok: true,
      ...(meta || { compartment, vessel, action: 'respond', reason: 'IDEMPOTENT_DEDUPE', sensitive_raw_not_stored: false, ephemeral, e2e_sealed_local_only: currentCtx.e2e }),
      reply_text: '이미 처리된 요청입니다.',
      memory_receipt: null,
      stored_event_ids: [],
      pending_action: null,
      confirmation_prompt: null,
      choices: null,
      safety_notice: null,
      suggest_category_cards: false,
      under_14_detected: false,
      unverified_fact_guard: false,
      minor_safe_track: currentCtx.state.age_status !== 'adult' || currentCtx.state.minor_relocked === true,
      voice: null,
      gear: null,
      explore: null,
      language_barrier: null,
      persona_vector: null,
      strata: null,
      weekly_card: null,
      budget_tier: null,
      model_tier: null,
      llm_used: false,
      llm_fallback: null,
      llm_block_reasons: [reasonTag],
      auto_model_note: MOTIF_CORE.VOICE_TEXT.autoModelNote,
      idempotent_replay: true,
      ...(isOwnUnder14Pending(meta, currentCtx.state) ? under14ReplayOf(meta, currentCtx.state) : {}),
    });
    const under14ReplayOf = (meta, state) => {
      const T = MOTIF_CORE.VOICE_TEXT;
      const notice = meta.action === 'safety_notice' ? MOTIF_CORE.runDeterministicGate({ text, channel: 'in_app', ageStatus: effectiveAgeStatus(state) }).safety_notice : null;
      return {
        reply_text: notice ? `${notice} ${T.under14ConfirmPrompt}` : T.under14ConfirmPrompt,
        choices: [{ id: 'confirm_under_14', label: T.under14ConfirmYes }, { id: 'dismiss_under_14', label: T.under14ConfirmNo }],
        safety_notice: notice,
        under_14_detected: true,
      };
    };
    const isReplyBlockedByLatestPolicy = (replyText, currentState) => {
      if (typeof replyText !== 'string' || !replyText.trim()) return false;
      const chk = postCheckLlmOutput(replyText, {
        forbiddenLines: currentState.forbidden_lines,
        blockedTopics: currentState.blocked_topics,
        safeBoundaries: currentState.safe_boundaries,
        unverifiedFactGuard: false,
      });
      return chk.reason === 'FORBIDDEN_LINE' || chk.reason === 'SAFE_BOUNDARY_VIOLATION';
    };
    let bypassIdemInsert = false;
    // srv8 GE1: 같은 clientRequestId가 이미 외부 LLM 과금을 마친 요청이면 다시 부르거나 예산을 다시 차감하지 않는다
    let alreadyBilled = false;
    // srv9 GF6: 이미 최근 턴 · 심야 횟수에 센 요청이면 다시 실행해도 또 세지 않는다
    let alreadyCounted = false;
    if (idemKey) {
      const stamp = now();
      pruneTurnIdempotency(stamp);
      pruneIdemDocs(stamp);
      const hit = turnIdempotencyMap.get(idemKey) ?? loadIdemDoc(idemKey, stamp);
      if (hit && (hit.inFlight || (stamp - hit.at) <= TURN_IDEMPOTENCY_TTL_MS)) {
        // srv10 Carbon F1: 재시작 뒤 SQLite에서 읽은 표식도 기록 시점의 파기 세대(wipeEpoch · personalWipeEpoch)가 지금과 다르면 무효로 본다
        if (hit.invalidatedByWipe === true || (!hit.inFlight && ((Number.isSafeInteger(hit.wipeEpoch) && hit.wipeEpoch !== ctx.wipeEpoch)
          || (hit.personalWipeEpoch ?? 0) !== personalWipeEpochOf(ctx)))) {
          throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        }
        if (hit.fingerprint !== idemFingerprint) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        const hitHadSideEffect = Boolean(
          hit.hadStoredEvents
          || hit.sensitiveCompleted
          || hit.llmAttempted
          || (Array.isArray(hit.response?.stored_event_ids) && hit.response.stored_event_ids.length > 0)
          || hit.response?.llm_used === true,
        );
        if (hit.llmBilled === true || (hit.inFlight && hit.llmAttempted === true)) alreadyBilled = true;
        alreadyCounted = hit.turnCounted === true;
        if (hit.pendingWipeScrubbed === true && lockReason(ctx.state)) {
          bypassIdemInsert = true;
        } else if (hit.inFlight && hit.promise) {
          const settled = await hit.promise;
          await reauth(req, who, 'POST');
          if (compartment === 'company') bridge.assertCompanyAccess(who.subject);
          const afterJoinCtx = loadContext(who.subject, compartment);
          const latestHit = turnIdempotencyMap.get(idemKey);
          if (latestHit?.invalidatedByWipe === true
            || latestHit?.pendingWipeScrubbed === true
            || !canReplayIdemHit(hit, afterJoinCtx)
            || (latestHit && !canReplayIdemHit(latestHit, afterJoinCtx))
            || (expectedWipeEpoch !== null && expectedWipeEpoch !== afterJoinCtx.wipeEpoch)) {
            throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
          }
          // srv8 GE4: 대기 뒤 최신 캐시 표식을 다시 읽어, 정리 · 축약 · 미캐시된 요청이면 예전 본문 대신 본문 없는 축약 응답만 돌려준다
          const latest = turnIdempotencyMap.get(idemKey);
          if (!latest || latest.redactReplay === true || latest.sensitiveCompleted === true || !latest.response) {
            return buildRedactedReplay({
              compartment: settled?.compartment ?? compartment,
              vessel: settled?.vessel ?? vessel,
              action: settled?.action ?? 'respond',
              reason: settled?.reason ?? 'IDEMPOTENT_DEDUPE',
              sensitive_raw_not_stored: settled?.sensitive_raw_not_stored === true,
              ephemeral: settled?.ephemeral === true,
              e2e_sealed_local_only: settled?.e2e_sealed_local_only === true,
              under_14_detected: settled?.under_14_detected === true,
            }, afterJoinCtx, 'idempotent_inflight_redacted');
          }
          if (isReplyBlockedByLatestPolicy(latest.response.reply_text, afterJoinCtx.state)) {
            return buildRedactedReplay({
              compartment: settled.compartment,
              vessel: settled.vessel,
              action: settled.action,
              reason: settled.reason,
              sensitive_raw_not_stored: settled.sensitive_raw_not_stored === true,
              ephemeral: settled.ephemeral === true,
              e2e_sealed_local_only: settled.e2e_sealed_local_only === true,
            }, afterJoinCtx, 'idempotent_policy_redacted');
          }
          return { ...latest.response, idempotent_replay: true };
        } else if (hit.llmBilled === true && !hit.response && hit.sensitiveCompleted !== true) {
          // srv8 GE1: 과금 뒤 오류로 끝난 요청의 재시도는 외부 LLM 없이 결정론 응답으로 원장 쓰기만 안전하게 마친다
          alreadyBilled = true;
        } else if (hit.sensitiveCompleted === true || (hit.pendingWipeScrubbed === true && (hit.hadStoredEvents || hit.llmAttempted))) {
          if (canReplayIdemHit(hit, ctx)) {
            return buildRedactedReplay(hit.summaryMeta, ctx);
          }
          // srv6 CD3: 이미 저장 또는 LLM 과금이 완료된 요청의 상태가 바뀐 뒤 재시도는 재실행하지 않고 409로 거절한다
          if (!lockReason(ctx.state)) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
          bypassIdemInsert = true;
        } else if (hit.response) {
          // srv9 GF7: 확인창이 든 응답은 처리 · 취소됐거나 잠금 · 파기 세대가 바뀌었으면 409, 30분이 지나 만료됐으면 새 confirm_id로 바꿔 돌려준다
          const pendingAction = hit.response.pending_action?.confirm_id ? hit.response.pending_action : null;
          if (pendingAction && (hit.confirmSettled === true || lockReason(ctx.state) || (hit.personalWipeEpoch ?? 0) !== personalWipeEpochOf(ctx) || hit.mode !== ctx.mode)) {
            throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
          }
          if (canReplayIdemHit(hit, ctx)) {
            // srv6 GD3: 재생 직전 최신 금지선 · 영구 차단 주제 · 안전 제외 경계로 본문을 재검증해 새로 차단된 주제가 새지 않게 한다
            if (isReplyBlockedByLatestPolicy(hit.response.reply_text, ctx.state)) {
              return buildRedactedReplay({
                compartment: hit.response.compartment,
                vessel: hit.response.vessel,
                action: hit.response.action,
                reason: hit.response.reason,
                sensitive_raw_not_stored: hit.response.sensitive_raw_not_stored === true,
                ephemeral: hit.response.ephemeral === true,
                e2e_sealed_local_only: hit.response.e2e_sealed_local_only === true,
              }, ctx, 'idempotent_policy_redacted');
            }
            const live = pendingAction ? pendingVoiceConfirmMap.get(pendingAction.confirm_id) : null;
            if (pendingAction && (!live || stamp - live.at > PENDING_VOICE_CONFIRM_TTL_MS)) {
              hit.response = { ...hit.response, pending_action: { ...pendingAction, confirm_id: recordPendingVoiceConfirm(who.subject, compartment, pendingAction.type, text,
                ctx.wipeEpoch, personalWipeEpochOf(ctx), { cascadeCompany: pendingAction.cascade_company === true }) } };
            }
            return { ...hit.response, idempotent_replay: true };
          }
          if (hitHadSideEffect) {
            if (!lockReason(ctx.state)) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
            // srv7 Carbon E3: 일시 잠금 중 재시도라도 이미 저장·과금된 항목을 삭제하지 않고 평문만 비운 완료 표식을 보존한다
            turnIdempotencyMap.set(idemKey, {
              ...hit,
              at: stamp,
              inFlight: false,
              sensitiveCompleted: true,
              hadStoredEvents: Boolean(hit.hadStoredEvents || (Array.isArray(hit.response?.stored_event_ids) && hit.response.stored_event_ids.length > 0)),
              llmAttempted: Boolean(hit.llmAttempted || hit.response?.llm_used === true),
              summaryMeta: hit.summaryMeta || {
                compartment: hit.response.compartment,
                vessel: hit.response.vessel,
                action: hit.response.action,
                reason: hit.response.reason,
                sensitive_raw_not_stored: hit.response.sensitive_raw_not_stored === true,
                ephemeral: hit.response.ephemeral === true,
                e2e_sealed_local_only: hit.response.e2e_sealed_local_only === true,
              },
              promise: null,
              response: null,
            });
            bypassIdemInsert = true;
          } else {
            turnIdempotencyMap.delete(idemKey);
          }
        }
      }
    }

    let turnClearedIdem = false;
    let turnLlmAttempted = false;
    let turnMinor1418Detected = false;
    let idemEntry = null;
    const executeTurn = async () => {
    const eduDoc = vessel === 'education' ? readEdu(who, ctx) : null;
    const profile = eduProfileOf(eduDoc);
    const eduConfig = vessel === 'education' ? { tutorId: profile.tutorId, topikLevel: profile.topikLevel, nativeLang: profile.nativeLang,
      nativeAssistAvailable: profile.nativeAssistAvailable, masteredNodeIds: profile.masteredNodeIds, weakNodeIds: profile.weakNodeIds } : null;
    const budget = readBudget(who.subject);
    // GC22 · GD18 · GD12 · C8: 최근 10턴 탐색 이력(재기동 복원 포함)과 심야 연속 턴 횟수(읽기 전용 미리보기)를 코어에 넘긴다
    const bundleEvents = Array.isArray(ctx.st?.bundle?.events) ? ctx.st.bundle.events : null;
    ctx.state.recent_turns = recentTurnsFor(who.subject, compartment, ctx.wipeEpoch, bundleEvents);
    const peekedLateNight = peekLateNightTurns(who.subject, compartment, ctx.wipeEpoch, localHour);
    const consecutiveLateNightTurns = alreadyCounted && peekedLateNight > 1 ? peekedLateNight - 1 : peekedLateNight;
    const result = MOTIF_CORE.processOneTapVoiceTurn({ state: ctx.state, text, inputMode, confidence, backgroundNoise, ephemeral, vessel, eduConfig,
      verifiedRealtimeFacts: null, budgetState: { monthlySpentKrw: budget.spentKrw }, trialTier: tier, localHour, consecutiveLateNightTurns, now: iso(), idGen: newId });
    turnMinor1418Detected = result.minor_14_18_detected === true;
    // srv9 F-2: E2E 봉인 칸의 영구 변경 의도(통째 삭제 제외)는 확인창을 만들지 않고 봉인 안내로만 답한다
    if (ctx.e2e && ['confirm_high_impact', 'ephemeral_blocked_mutation'].includes(result.action) && (result.pending_action?.type ?? result.voice?.high_impact_intent) !== 'wipe_all') {
      Object.assign(result, { action: 'ephemeral_blocked_mutation', reason: 'E2E_SEALED_LOCAL_ONLY', pending_action: null, confirmation_prompt: null, choices: [],
        reply_text: `${MOTIF_CORE.VOICE_TEXT.e2eWebNotice} 영구 설정은 웹에서 바꿀 수 없습니다.` });
    }

    // C1 · srv3 CC2 · CC3: 영구 차단 확인창인데 주제명이 없거나 비밀/PII·T1 건강·미성년/회사 민감 원문이면 400이 나는 확인 단추를 내리지 않고 바로 안내한다
    if (result.action === 'confirm_high_impact' && result.pending_action?.type === 'permanent_topic_block') {
      const candidateTopic = topicPathOf(text);
      const textNorm = text.normalize('NFKC');
      const topicNorm = candidateTopic ? candidateTopic.normalize('NFKC') : '';
      const isSecretTopic = SECRET_OR_PII_RE.test(textNorm) || (topicNorm && SECRET_OR_PII_RE.test(topicNorm));
      const isHealthTopic = MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(textNorm) || (topicNorm && MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(topicNorm));
      const isFamilyTopic = MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(textNorm) || (topicNorm && MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(topicNorm));
      const minorSafeNow = ctx.state.age_status !== 'adult' || ctx.state.minor_relocked === true || result.minor_safe_track === true;
      if (!candidateTopic) {
        result.action = 'reconfirm';
        result.reason = 'TOPIC_NOT_SPECIFIED';
        result.pending_action = null;
        result.confirmation_prompt = null;
        result.choices = null;
        result.reply_text = '어떤 주제를 다시 꺼내지 않을지 주제 이름을 함께 말씀해 주세요.';
      } else if (isSecretTopic) {
        result.action = 'respond';
        result.reason = 'SECRET_OR_PII_BLOCKED';
        result.pending_action = null;
        result.confirmation_prompt = null;
        result.choices = null;
        result.sensitive_raw_not_stored = true;
        result.reply_text = '비밀번호, 주민등록번호, 카드번호, 인증 키 같은 민감 정보는 저장할 수 없습니다.';
      } else if ((tier !== 'T2' || minorSafeNow || compartment === 'company') && (isHealthTopic || isFamilyTopic)) {
        result.action = 'respond';
        result.reason = (tier !== 'T2' && isHealthTopic) ? 'SENSITIVE_RAW_BLOCKED_T1' : (minorSafeNow ? 'SENSITIVE_RAW_BLOCKED_MINOR' : (compartment === 'company' ? 'SENSITIVE_RAW_BLOCKED_COMPANY' : 'SENSITIVE_RAW_BLOCKED_T1'));
        result.pending_action = null;
        result.confirmation_prompt = null;
        result.choices = null;
        result.sensitive_raw_not_stored = true;
        result.reply_text = isHealthTopic ? MOTIF_CORE.VOICE_TEXT.errSensitiveT1 : '가족의 사적인 사정 같은 민감한 내용은 저장할 수 없습니다.';
      }
    }
    if (result.action === 'confirm_high_impact' && result.pending_action?.type) {
      const confirmId = recordPendingVoiceConfirm(who.subject, compartment, result.pending_action.type, text, ctx.wipeEpoch, personalWipeEpochOf(ctx),
        { cascadeCompany: result.pending_action.cascade_company === true });
      result.pending_action = { ...result.pending_action, confirm_id: confirmId };
    }

    // 저장할 사건: 이번만 대화 · E2E는 원장 0건(GC17 · CC1: ephemeral 만 14세 미만 단서도 저장 0건 · choices null로 유지하고, 14~18세 단서만 행 평문 safetyFlags로 단조 재잠금)
    // srv5 D3: 이번만 대화 · E2E 턴에서도 당해 턴의 안전 제외 경계 · 금지선 · T1 민감 원문 차단은 메모리 안에서 추출해 외부 LLM 문맥과 사후 검증에 즉시 반영한다
    const rawDeclEvents = (ephemeral || ctx.e2e)
      ? MOTIF_CORE.extractTurnMemoryDeclarations({
        text,
        compartmentId: compartment,
        ageStatus: result.minor_safe_track && ctx.state.age_status !== 'minor_under_14' ? 'minor_14_18' : ctx.state.age_status,
        trialTier: tier,
        now: iso(),
        idGen: newId,
        subjectId: ctx.state.subject_id,
        wipeEpoch: ctx.wipeEpoch,
      })
      : null;
    const turnDeclEvents = rawDeclEvents ? rawDeclEvents.events : result.events_to_append;
    let events = ephemeral || ctx.e2e ? [] : result.events_to_append.map(ev => ({ ...ev, subject_id: ctx.state.subject_id, compartment_id: compartment, wipe_epoch: ctx.wipeEpoch }));
    let receipt = ephemeral || ctx.e2e ? null : result.memory_receipt;
    let sensitiveNotStored = result.sensitive_raw_not_stored === true || rawDeclEvents?.blocked_sensitive_raw === true;
    if (tier !== 'T2') {
      // D3 · CD3 · srv5 D3: NFKC 정규화 후 T1 민감 원사실 필터링 통일(이번만 대화 · E2E 턴의 당해 턴 선언도 외부 LLM 차단 판정에 포함)
      const isT1Sensitive = ev => ev.sensitivity_tag === 'sensitive_raw' || MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(JSON.stringify(ev.payload ?? {}).normalize('NFKC'));
      if (rawDeclEvents && rawDeclEvents.events.some(isT1Sensitive)) {
        sensitiveNotStored = true;
      }
      const dropped = events.filter(isT1Sensitive);
      if (dropped.length) {
        const gone = new Set(dropped.map(ev => ev.id));
        events = events.filter(ev => !gone.has(ev.id));
        sensitiveNotStored = true;
        if (receipt) {
          const keptIds = receipt.event_ids.filter(id => !gone.has(id));
          const labels = [...new Set(events.filter(ev => keptIds.includes(ev.id)).map(receiptLabel).filter(Boolean))];
          receipt = keptIds.length ? { event_ids: keptIds, summary_line: labels.join(', '), undoable: true } : null;
        }
      }
    }

    // C5 · srv5 D3: 같은 턴에 선언된 안전 제외 경계 · 금지선도(이번만 대화 · E2E 포함) 해당 턴의 외부 LLM 문맥과 사후 검증에 즉시 반영한다
    const withTurnDecl = baseState => {
      const turnBoundaries = turnDeclEvents.filter(ev => ev.kind === 'safe_boundary_added' && ev.payload?.code && ev.payload?.text).map(ev => ev.payload);
      const turnForbids = turnDeclEvents.filter(ev => ev.kind === 'core_declared' && ev.payload?.slot_key === 'forbid_list' && typeof ev.payload?.value === 'string').map(ev => ({ event_id: ev.id, text: ev.payload.value }));
      if (!turnBoundaries.length && !turnForbids.length) return baseState;
      const mergedBoundaries = [...(Array.isArray(baseState.safe_boundaries) ? baseState.safe_boundaries : [])];
      for (const b of turnBoundaries) {
        const idx = mergedBoundaries.findIndex(x => x?.code === b.code);
        if (idx >= 0) mergedBoundaries[idx] = b; else mergedBoundaries.push(b);
      }
      return {
        ...baseState,
        safe_boundaries: mergedBoundaries,
        forbidden_lines: [...(Array.isArray(baseState.forbidden_lines) ? baseState.forbidden_lines : []), ...turnForbids],
      };
    };
    const effectiveLlmState = withTurnDecl(ctx.state);
    let latestLlmState = effectiveLlmState;

    // 외부 LLM(엄격 허용 목록 + 원자 예산 선차감 + 12초 제한 + 사후 검증)
    let reply = result.reply_text;
    let llm = { used: false, attempted: false, fallback: null, block_reasons: serverLlmBlockReasons(result, ctx.state, text, { declaredEvents: rawDeclEvents?.events ?? null }) };
    // GD4: T1 민감 원문으로 분류돼 저장에서 빠진 발화(sensitive_raw_not_stored)는 외부 LLM에도 전송하지 않는다
    if (sensitiveNotStored) llm.block_reasons = [...new Set([...llm.block_reasons, 'sensitive_raw_not_stored'])];
    if (alreadyBilled) llm.block_reasons = [...new Set([...llm.block_reasons, 'idempotent_already_billed'])];
    const settings = aiSettings();
    if (!settings) llm.block_reasons = [...new Set([...llm.block_reasons, 'ai_disabled'])];
    if (settings && llm.block_reasons.length === 0) {
      const reservation = reserveBudget(who.subject, settings.costKrw,
        idemEntry ? { key: idemKey, body: idemDocOf({ ...idemEntry, llmAttempted: true, llmBilled: true }) } : null);
      if (!reservation.ok) {
        llm.fallback = 'budget_hard_cap';
      } else {
        llm.attempted = true;
        turnLlmAttempted = true;
        // srv8 GE2: 예산 예약에 성공한 즉시 처리 중 항목에 과금 사실을 남겨 정리 · 재전송이 이중 과금하지 않게 한다
        if (idemEntry) idemEntry.llmAttempted = true;
        let rawLlmText = null;
        try {
          const out = await callLlm(settings, effectiveLlmState, result, text);
          const checked = postCheckLlmOutput(out, {
            forbiddenLines: effectiveLlmState.forbidden_lines,
            blockedTopics: effectiveLlmState.blocked_topics,
            safeBoundaries: effectiveLlmState.safe_boundaries,
            unverifiedFactGuard: result.unverified_fact_guard === true,
            userText: text,
          });
          if (checked.ok) { rawLlmText = checked.text; reply = checked.text; llm.used = true; } else llm.fallback = `post_check_${checked.reason.toLowerCase()}`;
        } catch (err) {
          // GD8: 200 OK로 토큰 사용량(providerBilled)을 반환한 빈 응답은 환불하지 않는다
          if (!err?.providerBilled) {
            refundBudget(who.subject, reservation);
            turnLlmAttempted = false;
            if (idemEntry && !alreadyBilled) idemEntry.llmAttempted = false;
          }
          llm.fallback = 'provider_failed';
        }
        // A5 · GD2 · GD6 · D9: 외부 호출을 기다린 뒤 세션 · 회사 칸 권한 · 파기 에포크 · 모드 · 동결/격리/확인 대기 · 최신 금지선/재잠금을 모두 다시 확인한다
        await reauth(req, who, 'POST');
        if (compartment === 'company') bridge.assertCompanyAccess(who.subject);
        const freshCtx = loadContext(who.subject, compartment);
        const fresh = freshCtx.st;
        if ((fresh.row.wipeEpoch ?? 0) !== ctx.wipeEpoch || personalWipeEpochOf(freshCtx) !== personalWipeEpochOf(ctx) || (fresh.row.mode || 'server_encrypted') !== ctx.mode || (fresh.pendingWipe && !ctx.st.pendingWipe)) {
          throw fault(409, 'STATE_CHANGED_RETRY', { retryable: true });
        }
        const freshLock = lockReason(freshCtx.state);
        if (freshLock && freshLock !== 'pending_wipe') {
          throw fault(409, 'MOTIF_LOCKED', { body: { lock_reason: freshLock, pending_wipe: publicPending(fresh.pendingWipe) } });
        }
        // GC10: 외부 LLM 응답을 기다리는 동안 원장 판 번호(revision)가 바뀌었으면 이전 판정으로 기억을 덮어쓰지 않는다
        // srv9 GF2: 저장할 사건이 없어도 그사이 취소 · 삭제된 기억을 문맥으로 쓴 모델 답변은 돌려주지 않는다
        if ((events.length > 0 || llm.used) && (fresh.row.revision ?? 0) !== (ctx.st.row.revision ?? 0)) {
          throw fault(409, 'STATE_CHANGED_RETRY', { retryable: true });
        }
        // srv8 GE9: LLM 대기 중 14~18세 재잠금이 생기면 옛 성인 트랙 답변 · 안내를 돌려주지 않고 재시도 409로 끝낸다
        const newlyRelocked = (freshCtx.state.minor_relocked === true && ctx.state.minor_relocked !== true)
          || (freshCtx.state.age_status === 'minor_14_18' && ctx.state.age_status !== 'minor_14_18');
        if (newlyRelocked) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: true });
        latestLlmState = withTurnDecl(freshCtx.state);
        // GD6 · D9 · C5: 저장할 사건이 없는 턴(이번만 대화 등)이어도 LLM 대기 중 새 금지 주제 · 안전 경계와 이번 턴 선언을 모두 반영해 다시 검증한다
        if (llm.used && rawLlmText) {
          const freshEff = latestLlmState;
          const freshCheck = postCheckLlmOutput(rawLlmText, {
              forbiddenLines: freshEff.forbidden_lines,
              blockedTopics: freshEff.blocked_topics,
              safeBoundaries: freshEff.safe_boundaries,
              unverifiedFactGuard: result.unverified_fact_guard === true,
              userText: text,
            });
          if (!freshCheck.ok) {
            reply = result.reply_text;
            llm.used = false;
            llm.fallback = `post_check_${freshCheck.reason.toLowerCase()}`;
          } else if (result.explore?.prompt && !reply.includes(result.explore.prompt)) {
            // GD17 · CD3: 외부 LLM 응답이 EVI 탐색 질문을 포함하지 않으면 미노출 explore_predicted 사건을 기록하지 않아 질문 소모와 화면 표시를 일치시킨다
            events = events.filter(ev => ev.kind !== 'explore_predicted');
          }
        }
      }
    }

    // srv8 GE10: 외부 LLM을 시도했으나 출력 검증 실패로 끝난 턴은 탐색 질문 · 말투 신호 같은 턴 파생 사건을 원장에 남기지 않는다.
    // 연령 보호 기록(minor_relocked · under_14_pending · under_14_confirmed)과, 기존 계약(LLM 결과와 무관하게 사용자가 직접 말한 선언은 저장)에 따른 명시 선언(core_declared · safe_boundary_added)만 유지한다
    const LLM_FAILED_KEEP_KINDS = new Set(['minor_relocked', 'under_14_pending', 'under_14_confirmed', 'core_declared', 'safe_boundary_added']);
    // srv8-r2 Q65: 공급자 장애(provider_failed)는 턴 자체가 실패한 것이므로 명시 선언도 남기지 않고 연령 보호 기록만 남긴다. post_check_*는 AI 출력만 버린 것이라 선언을 유지한다
    const PROVIDER_FAILED_KEEP_KINDS = new Set(['minor_relocked', 'under_14_pending', 'under_14_confirmed']);
    const keepKinds = llm.fallback === 'provider_failed' ? PROVIDER_FAILED_KEEP_KINDS : LLM_FAILED_KEEP_KINDS;
    const llmTurnFailed = llm.attempted === true && (llm.fallback === 'provider_failed' || String(llm.fallback || '').startsWith('post_check_'));
    if (llmTurnFailed) {
      const keptEvents = events.filter(ev => keepKinds.has(ev.kind));
      if (keptEvents.length !== events.length) {
        const keptIds = new Set(keptEvents.map(ev => ev.id));
        events = keptEvents;
        if (receipt) {
          const ids = receipt.event_ids.filter(id => keptIds.has(id));
          const labels = [...new Set(events.filter(ev => ids.includes(ev.id)).map(receiptLabel).filter(Boolean))];
          receipt = ids.length ? { ...receipt, event_ids: ids, summary_line: labels.join(', ') } : null;
        }
      }
      // srv9 GF12: 탐색 사건을 버렸으면 결정론 응답 끝에 붙은 탐색 질문도 함께 뺀다
      if (result.explore?.prompt) reply = reply.replace(result.explore.prompt, '').trim();
      // srv9 GF11: 되돌린 결정론 문구도 최신 금지선에 걸리면 금지어 없는 중립 문구로 바꾼다
      if (isReplyBlockedByLatestPolicy(reply, latestLlmState)) {
        reply = ['요청하신 내용은 설정하신 제외 기준을 지켜 정리해 드릴게요.', '알겠습니다. 이어서 편하게 말씀해 주세요.', '네, 확인했습니다.']
          .find(s => !isReplyBlockedByLatestPolicy(s, latestLlmState)) ?? '네.';
      }
    }
    let stored = null;
    // GC7 · D4 · GD4 · srv5 CD2: 14~18세 본인 단서가 감지되면 일반 턴은 원장 사건 + 행 평문 safetyFlags에, 이번만 대화 · E2E 턴은 대화 원문 0바이트를 지키며 행 평문 safetyFlags에만 영구 재잠금을 남긴다
    const minorRelockPatch = result.minor_14_18_detected === true && events.some(ev => ev.kind === 'minor_relocked')
      ? { age_status: 'minor_14_18', minor_relocked: true }
      : null;
    if (events.length) stored = persist(who, ctx, events, { ...(minorRelockPatch ? { safetyFlagsPatch: minorRelockPatch } : {}), excludeIdemKey: idemKey });
    if (idemEntry && Array.isArray(stored?.appendedEventIds) && stored.appendedEventIds.length > 0) idemEntry.hadStoredEvents = true;
    if (minorRelockPatch) {
      clearTurnIdempotency(who.subject, { excludeKey: idemKey });
      turnClearedIdem = true;
    } else if ((ephemeral || ctx.e2e)
      && result.minor_14_18_detected === true
      && ctx.state.age_status !== 'minor_14_18'
      && ctx.state.age_status !== 'minor_under_14'
      && ctx.state.minor_relocked !== true
      && typeof bridge.patchSafetyFlags === 'function') {
      bridge.patchSafetyFlags(who.subject, compartment, { age_status: 'minor_14_18', minor_relocked: true });
      clearTurnIdempotency(who.subject, { excludeKey: idemKey });
      turnClearedIdem = true;
    }
    const persistedExplore = Boolean(result.explore && !llmTurnFailed && (!llm.used || reply.includes(result.explore.prompt)));
    if (!alreadyCounted && !ephemeral && !ctx.e2e && result.action === 'respond') {
      if (idemEntry) idemEntry.turnCounted = true;
      recordRecentTurn(who.subject, compartment, ctx.wipeEpoch, persistedExplore, bundleEvents);
      commitLateNightTurn(who.subject, compartment, ctx.wipeEpoch, localHour);
    }
    const T = MOTIF_CORE.VOICE_TEXT;
    return {
      ok: true,
      compartment,
      vessel,
      action: result.action,
      reason: result.reason,
      reply_text: reply,
      memory_receipt: stored && receipt ? { ...receipt, prefix: T.receiptPrefix, undo_label: T.receiptUndoBtn } : null,
      stored_event_ids: stored ? stored.appendedEventIds : [],
      sensitive_raw_not_stored: sensitiveNotStored,
      ephemeral,
      e2e_sealed_local_only: ctx.e2e,
      pending_action: result.pending_action ?? null,
      // GC17 · CC1: 이번만 대화 · E2E에서 만 14세 미만 단서는 원장 저장 0건 계약이므로 확인 단추(choices)와 confirm_under_14 안내를 내리지 않는다
      confirmation_prompt: (ephemeral || ctx.e2e) && result.action === 'under_14_confirm' ? null : (result.confirmation_prompt ?? null),
      choices: (ephemeral || ctx.e2e) && result.action === 'under_14_confirm' ? null : (result.choices ?? null),
      safety_notice: result.safety_notice,
      suggest_category_cards: result.suggest_category_cards,
      under_14_detected: result.under_14_detected,
      unverified_fact_guard: result.unverified_fact_guard,
      minor_safe_track: result.minor_safe_track,
      voice: result.voice ? { input_mode: result.voice.input_mode, confidence_unavailable: result.voice.confidence_unavailable, effective_confidence: result.voice.effective_confidence,
        high_impact_intent: result.voice.high_impact_intent } : null,
      gear: result.gear,
      explore: persistedExplore && result.explore ? { question_id: result.explore.question_id, prompt: result.explore.prompt } : null,
      language_barrier: result.language_barrier,
      persona_vector: result.persona_vector,
      strata: result.strata,
      weekly_card: result.weekly_card,
      budget_tier: result.model_tier?.budget_tier ?? null,
      model_tier: result.model_tier?.tier ?? null,
      llm_used: llm.used,
      llm_fallback: llm.fallback,
      llm_block_reasons: llm.block_reasons,
      auto_model_note: T.autoModelNote,
    };
    };

    if (!idemKey || bypassIdemInsert) return executeTurn();
    // srv4 GC5 · srv5 D1 · GD5 · CD1 · srv8 GE3: 처리 중(inFlight) 항목과 24시간 완료 표식은 축출하지 않고, 본문 항목만 상한 미만(MAX-1)으로 줄인 뒤에도 표식 상한이 꽉 차면 새 턴을 429로 거절한다
    turnIdempotencyMap.delete(idemKey);
    pruneTurnIdempotency(now(), who.subject, { reserveSlot: true });
    if (idemCapacityFull(who.subject)) {
      throw fault(429, 'RATE_LIMITED', { retryable: true });
    }
    // srv8 GE2: 실행 전에 처리 중 항목을 먼저 넣어, 예산 예약 · 저장 사실을 같은 항목에 즉시 기록한다
    const entry = {
      at: now(),
      inFlight: true,
      fingerprint: idemFingerprint,
      wipeEpoch: ctx.wipeEpoch,
      personalWipeEpoch: personalWipeEpochOf(ctx),
      mode: ctx.mode,
      ageStatus: ctx.state.age_status,
      minorRelocked: ctx.state.minor_relocked === true,
      llmAttempted: alreadyBilled,
      llmBilled: alreadyBilled,
      turnCounted: alreadyCounted,
      hadStoredEvents: false,
      redactReplay: false,
      promise: null,
      response: null,
    };
    idemEntry = entry;
    turnIdempotencyMap.set(idemKey, entry);
    const pendingPromise = executeTurn();
    entry.promise = pendingPromise;
    try {
      const response = await pendingPromise;
      // r5 GA1 · srv5 D4 · GD4 · srv6 D4/GD4 · web-r7 GA5: 이번만 대화 · E2E · 민감 원문 · 고위험 · 연령 보호 응답은 평문 본문을 캐시하지 않되, 저장 또는 외부 LLM 과금이 일어난 턴은 본문 없는 완료 표식을 남겨 재시도 중복 과금·중복 쓰기를 막는다
      const normForIdem = text.normalize('NFKC');
      const blockReasons = Array.isArray(response.llm_block_reasons) ? response.llm_block_reasons : [];
      const skipIdemCache = Boolean(
        turnClearedIdem
        || ephemeral
        || ctx.e2e
        || response.sensitive_raw_not_stored === true
        || response.reason === 'SECRET_OR_PII_BLOCKED'
        || response.under_14_detected === true
        || turnMinor1418Detected
        || response.minor_safe_track === true
        || SECRET_OR_PII_RE.test(normForIdem)
        || MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(normForIdem)
        || MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(normForIdem)
        || blockReasons.includes('secret_or_pii_in_text')
        || blockReasons.includes('health_sensitive_raw')
        || blockReasons.includes('sensitive_raw_not_stored')
        || blockReasons.includes('blocked_high_risk')
      );
      if (turnIdempotencyMap.get(idemKey) === entry) {
        const hadStored = entry.hadStoredEvents === true || (Array.isArray(response.stored_event_ids) && response.stored_event_ids.length > 0);
        const hadBilledLlm = turnLlmAttempted === true || response.llm_used === true || entry.llmAttempted === true;
        const finalAgeStatus = turnMinor1418Detected && ctx.state.age_status !== 'minor_under_14' ? 'minor_14_18' : ctx.state.age_status;
        const finalMinorRelocked = ctx.state.minor_relocked === true || turnMinor1418Detected;
        if (skipIdemCache || entry.redactReplay === true) {
          // srv9 GF6: 저장 · 과금 없이 횟수만 센 턴(sensitiveCompleted 아님)은 재전송 때 다시 답하되 또 세지 않는다
          if (hadStored || hadBilledLlm || entry.turnCounted === true) {
            const stamp = now();
            turnIdempotencyMap.set(idemKey, {
              at: stamp,
              inFlight: false,
              invalidatedByWipe: entry.invalidatedByWipe === true,
              pendingWipeScrubbed: entry.pendingWipeScrubbed === true,
              fingerprint: idemFingerprint,
              wipeEpoch: ctx.wipeEpoch,
              personalWipeEpoch: personalWipeEpochOf(ctx),
              mode: ctx.mode,
              ageStatus: finalAgeStatus,
              minorRelocked: finalMinorRelocked,
              sensitiveCompleted: hadStored || hadBilledLlm,
              turnCounted: entry.turnCounted === true,
              hadStoredEvents: hadStored,
              llmAttempted: hadBilledLlm,
              summaryMeta: {
                compartment,
                vessel,
                action: response.action,
                reason: response.reason,
                sensitive_raw_not_stored: response.sensitive_raw_not_stored === true,
                ephemeral,
                e2e_sealed_local_only: ctx.e2e,
                under_14_detected: response.under_14_detected === true,
              },
              promise: null,
              response: null,
            });
            entry.summaryMeta = turnIdempotencyMap.get(idemKey).summaryMeta;
            pruneTurnIdempotency(stamp, who.subject);
          } else {
            turnIdempotencyMap.delete(idemKey);
          }
        } else {
          const stamp = now();
          turnIdempotencyMap.set(idemKey, {
            at: stamp,
            inFlight: false,
            fingerprint: idemFingerprint,
            wipeEpoch: ctx.wipeEpoch,
            personalWipeEpoch: personalWipeEpochOf(ctx),
            mode: ctx.mode,
            ageStatus: ctx.state.age_status,
            minorRelocked: ctx.state.minor_relocked === true,
            hadStoredEvents: hadStored,
            llmAttempted: hadBilledLlm,
            turnCounted: entry.turnCounted === true,
            promise: null,
            response,
          });
          pruneTurnIdempotency(stamp, who.subject);
        }
        saveIdemDoc(idemKey);
      }
      return response;
    } catch (err) {
      if (turnIdempotencyMap.get(idemKey) === entry) {
        if (entry.llmAttempted === true || turnLlmAttempted === true) {
          // srv8 GE1: 외부 LLM 예산이 차감 · 미환불된 뒤 409 등으로 끝났으면 표식을 지우지 않고 과금 사실을 남겨 재시도가 다시 과금하지 않게 한다
          turnIdempotencyMap.set(idemKey, {
            at: now(),
            inFlight: false,
            fingerprint: idemFingerprint,
            wipeEpoch: ctx.wipeEpoch,
            personalWipeEpoch: personalWipeEpochOf(ctx),
            mode: ctx.mode,
            ageStatus: ctx.state.age_status,
            minorRelocked: ctx.state.minor_relocked === true,
            invalidatedByWipe: entry.invalidatedByWipe === true,
            pendingWipeScrubbed: entry.pendingWipeScrubbed === true,
            llmBilled: true,
            llmAttempted: true,
            turnCounted: entry.turnCounted === true,
            hadStoredEvents: entry.hadStoredEvents === true,
            sensitiveCompleted: entry.hadStoredEvents === true,
            summaryMeta: null,
            promise: null,
            response: null,
          });
        } else if (entry.turnCounted === true) {
          turnIdempotencyMap.set(idemKey, { ...entry, at: now(), inFlight: false, promise: null });
        } else {
          turnIdempotencyMap.delete(idemKey);
        }
        saveIdemDoc(idemKey);
      }
      throw err;
    }
  }

  // ── POST /action ──
  const ACTION_TYPES = Object.freeze(['select_category', 'confirm_voice_action', 'undo_receipt', 'weekly_card', 'set_honorific', 'confirm_adult', 'confirm_under_14',
    'dismiss_under_14', 'update_edu_profile', 'record_edu_progress', 'update_settings']);
  const LOCK_EXEMPT = new Set(['confirm_under_14', 'dismiss_under_14']);
  const HIGH_IMPACT = MOTIF_CORE.HIGH_IMPACT_INTENTS;
  function assertWritable(ctx, { allowPendingUnder14 = false } = {}) {
    // A2 · GA5 · srv5 D5: 유예 · 격리 · 만 14세 미만 동결 · E2E에는 어떤 영구 저장도 받지 않으며, confirm_under_14 · dismiss_under_14도 pending_under_14_confirm만 면제한다
    const lock = lockReason(ctx.state);
    if (lock && !(allowPendingUnder14 && lock === 'pending_under_14_confirm')) {
      throw fault(409, 'MOTIF_LOCKED', { body: { lock_reason: lock, pending_wipe: publicPending(ctx.st.pendingWipe) } });
    }
    if (ctx.e2e) throw fault(409, 'E2E_SEALED_LOCAL_ONLY');
  }
  // CD2 · D7 · GD16 · CC1 · C1 · srv3 CC2 · srv5 CD3: 1인칭 · 지시어 · 접속사 · 시간어 · 구문어 · 부사/서술어를 불용어로 제거하되, 1글자 불용어+조사 결합('요가/한도/제도/제의/안과') 오탐을 차단한다
  const TOPIC_STOPWORDS = new Set([
    '이야기', '얘기', '말', '주제', '관련', '관련된', '내용', '문제', '부분', '쪽', '거', '것', '그거', '이거', '저거', '그것', '이것', '저것',
    '앞으로', '이제', '제발', '다시는', '다신', '다시', '절대', '절대로', '결코', '영구', '차단', '묻지', '꺼내지', '말하지', '얘기하지', '하지', '말아', '말고', '마', '해', '줘', '줘요', '주세요', '해주세요', '해줘', '해줘요', '주시', '주시면', '줄래', '요', '좀', '꼭', '그냥', '진짜', '정말',
    '두', '번', '두번', '한', '한번', '아예', '더는', '더이상', '하고', '듣고', '보고', '싶지', '싶어', '않아', '않고', '않아요', '않아도', '않았으면', '싫어', '싫고', '싫어서', '싫어요', '별로', '안', '못', '그만', '그만해', '멈춰', '부탁', '부탁해', '부탁해요', '부탁드려요', '부탁합니다',
    '나', '내', '내가', '나도', '나는', '나를', '나한테', '나에게', '저', '제', '제가', '저도', '저는', '저를', '저한테', '저에게', '우리', '우리는', '우리가', '요즘', '최근', '자꾸', '계속', '맨날', '항상', '더', '이상', '완전', '전혀', '대한', '대해', '대해서', '관한', '관해', '관해서', '위해', '통해', '따른',
    '이', '그', '저', '그런', '이런', '저런', '그건', '이건', '저건', '해당', '방금', '말한', '언급한', '그리고', '근데', '그런데', '오늘', '어제', '내일', '지금', '아까',
  ]);
  const hasHangulBatchim = ch => {
    const cp = ch ? ch.codePointAt(0) : 0;
    return cp >= 0xAC00 && cp <= 0xD7A3 && ((cp - 0xAC00) % 28) !== 0;
  };
  const isHangulSyllable = ch => {
    const cp = ch ? ch.codePointAt(0) : 0;
    return cp >= 0xAC00 && cp <= 0xD7A3;
  };
  const TOPIC_LONG_PARTICLE_RE = /(?:으로는|에서는|이라도|까지는|에게는|한테는|부터는|처럼은|보다는|이랑은|으로|에서|에게|한테|까지|부터|처럼|보다|이랑)$/u;
  const STOPWORD_PARTICLE_RE = /^(.*?)(으로는|에서는|에게는|한테는|으로|에서|에게|한테|은|는|이|가|을|를|에|도|만|의|로|와|과|랑)$/u;
  const BATCHIM_ONLY_PARTICLES = new Set(['은', '이', '을', '과', '으로', '으로는']);
  const NO_BATCHIM_ONLY_PARTICLES = new Set(['는', '가', '를', '와', '로', '랑']);
  function isStopwordWithParticle(w) {
    if (TOPIC_STOPWORDS.has(w)) return true;
    const m = STOPWORD_PARTICLE_RE.exec(w);
    if (!m) return false;
    const stem = m[1];
    const tail = m[2];
    const stemChars = [...stem];
    // srv5 CD3: 1글자 불용어('요/한/제/안/해/두/번/더/못/좀' 등)에 조사가 붙어 보이는 2글자 일반 명사('요가/한도/제도/제의/안과')를 오탐 제거하지 않는다
    if (stemChars.length < 2 || !TOPIC_STOPWORDS.has(stem)) return false;
    const stemLast = stemChars[stemChars.length - 1];
    if (isHangulSyllable(stemLast)) {
      const batchim = hasHangulBatchim(stemLast);
      if (BATCHIM_ONLY_PARTICLES.has(tail) && !batchim) return false;
      if (NO_BATCHIM_ONLY_PARTICLES.has(tail) && batchim) return false;
    }
    return true;
  }
  // srv8 GE12: '-도'로 끝나는 지명 · 정도 명사('여의도', '제주도', '독도', '온도', '난이도', '신뢰도')는 조사 '도'로 잘라내지 않는다
  const DO_ENDING_NOUN_RE = /^(?:(?:여의|제주|강원|경기|충청|충청남|충청북|전라|전라남|전라북|경상|경상남|경상북|울릉|강화|거제|안면|영종|독|진|완|인|온|속|태|제|정|빈|각|농|밀|습|강|고|한|용|지|기|보|시|의|척|적|채|당|해|위|경|순|명|선명|난이|신뢰|만족|인지|선호|집중|완성|중요|정확|민감|숙련|친밀|충성|의존|노출|활용|이해|관심|호감|위험|성숙|청결|투명|유사|가속|각속|해상|채|조|휘)도)$/u;
  function stripTopicWord(raw, { keepDo = false } = {}) {
    const w = String(raw ?? '').trim();
    if (!w) return '';
    if (DO_ENDING_NOUN_RE.test(w)) return w;
    if (isStopwordWithParticle(w)) return '';
    if (keepDo && [...w].length >= 3 && /[도만]$/u.test(w) && !TOPIC_LONG_PARTICLE_RE.test(w)) return w;
    const chars = [...w];
    if (chars.length === 1) return w;
    const prev = chars[chars.length - 2];
    const last = chars[chars.length - 1];
    // 2글자 단어는 받침 호응이 맞는 '은|을'(받침 있음) · '는|를'(받침 없음)만 조사로 떼고 '나이/휴가/결과/가을' 같은 2글자 명사를 그대로 지킨다
    if (chars.length === 2) {
      if (isHangulSyllable(prev)) {
        const batchim = hasHangulBatchim(prev);
        if ((batchim && (last === '은' || last === '을')) || (!batchim && (last === '는' || last === '를'))) {
          return TOPIC_STOPWORDS.has(prev) ? '' : prev;
        }
      }
      return w;
    }
    // 3글자 이상 단어: 2음절 이상 명확한 조사 먼저 제거
    if (TOPIC_LONG_PARTICLE_RE.test(w)) {
      const stem = w.replace(TOPIC_LONG_PARTICLE_RE, '');
      return stem && !TOPIC_STOPWORDS.has(stem) ? stem : '';
    }
    // 3글자 이상 단어의 1음절 조사('고양이'의 '이' 같은 명사 끝 글자 보호를 위해 '이|가'는 자르지 않는다)
    if (isHangulSyllable(prev)) {
      const batchim = hasHangulBatchim(prev);
      if ((batchim && (last === '은' || last === '을' || last === '과'))
        || (!batchim && (last === '는' || last === '를' || last === '와'))
        || last === '에' || last === '도' || last === '만') {
        const stem = chars.slice(0, -1).join('');
        return stem && !TOPIC_STOPWORDS.has(stem) ? stem : '';
      }
    }
    return w;
  }
  function topicPathOf(text) {
    // srv6 GD8: 줄바꿈을 절 경계로 보존해 앞줄 문장이 뒷줄 영구 차단 주제에 섞이지 않게 한다
    const clean = String(text).normalize('NFKC').replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').trim();
    const parts = clean.split(/(?:영구\s*차단(?:\s*(?:해\s*주(?:세요|셔요|시)|해\s*줘요?|해주세요|해줘|하세요|해))?|다시는\s*(?:묻지|꺼내지|말하지|얘기하지)\s*마(?:세요|요|라)?|절대\s*(?:꺼내지|묻지)\s*마(?:세요|요|라)?)/u);
    const extractWords = seg => String(seg || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/u).filter(Boolean)
      .map(stripTopicWord)
      .filter(w => [...w].length >= 1 && !TOPIC_STOPWORDS.has(w));
    // srv3 CC2 · srv4 CD1 · srv5 GD6: 문장을 절 단위로 나눠 차단 명령에 가장 가까운 마지막 절의 주제 표지를 우선 추출한다
    const cueRe = /([^.!?\n]{1,60}?)(?:\s*(?:얘기|이야기|주제)|\s+말)(?:은|는|이|가|을|를|도|만)?(?:\s|[,.!?]|$)/gu;
    const extractClosestWords = seg => {
      const clauses = String(seg || '').split(/[.!?\n]+/u).map(s => s.trim()).filter(Boolean);
      for (let i = clauses.length - 1; i >= 0; i--) {
        const matches = [...clauses[i].matchAll(cueRe)];
        for (let j = matches.length - 1; j >= 0; j--) {
          const w = extractWords(matches[j][1]);
          if (w.length) return w;
        }
        const w = extractWords(clauses[i]);
        if (w.length) return w;
      }
      return [];
    };
    // srv8 GE11 · GE12: 명령 앞뒤 양쪽에서 명시적 주제 표지(얘기 · 이야기 · 주제 · 관련 · 문제 · 토픽)가 붙은 명사구를 먼저 찾아 전체(최대 40자)로 보존한다
    const markerRe = /([^.!?\n]{1,80}?)\s*(?:얘기|이야기|주제|관련|문제|토픽)(?:은|는|이|가|을|를|도|만|에|된|한)?(?=\s|[,.!?]|$)/gu;
    // srv8-r2 Q67 · GPT:10364: '롯데' · '가운데'처럼 '데'로 끝나는 이름은 자르지 않고 실제 연결 어미('인데 · 는데 · 바쁜데 · 힘든데')만 절 경계로 본다
    const PREDICATE_END_RE = /(?:(?:인|는|은|던|한|쁜|든|픈|른|큰|긴|싼|진|(?<!가)운|[가-힣]린)데|거든|지만|니까|어서|아서|해서|하고|하며|으며|면서|으면|하면|라서|했고|싶어|싫어|고마워|고마워요|미안해|어요|아요|해요|세요|습니다|니다|구요|군요|네요)$/u;
    const phraseOf = group => {
      const seg = String(group || '').split(/[,;]/u).pop();
      const ws = seg.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/u).filter(Boolean);
      const out = [];
      for (let i = ws.length - 1; i >= 0; i--) {
        const w = i === ws.length - 1 ? stripTopicWord(ws[i], { keepDo: true }) : ws[i];
        if (!w || TOPIC_STOPWORDS.has(w) || isStopwordWithParticle(w) || PREDICATE_END_RE.test(w)) break;
        if ([...[w, ...out].join(' ')].length > 40) break;
        out.unshift(w);
      }
      return out.join(' ');
    };
    const markerPhrase = (seg, fromEnd) => {
      const clauses = String(seg || '').split(/[.!?\n]+/u).map(x => x.trim()).filter(Boolean);
      const order = fromEnd ? [...clauses].reverse() : clauses;
      for (const clause of order) {
        const matches = [...clause.matchAll(markerRe)];
        const ordered = fromEnd ? matches.reverse() : matches;
        for (const m of ordered) {
          const phrase = phraseOf(m[1]);
          if (phrase) return phrase;
        }
      }
      return '';
    };
    // srv9 GF10: 명령이 든 마지막 절에 주제가 있으면 앞 문장의 주제 표지('여행 얘기')보다 먼저 쓴다
    const commandClause = (parts[0] || '').split(/[.!?\n,;]+|(?<=지만|는데|은데|인데)\s+/u).pop().trim();
    const commandTopic = () => {
      const ws = commandClause.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/u).filter(Boolean);
      while (ws.length && isStopwordWithParticle(ws[ws.length - 1])) ws.pop();
      const last = ws[ws.length - 1] || '';
      if (!/(?:은|는|을|를|도|만|이|가)$/u.test(last) && !(ws.length === 1 && parts.length > 1 && !/[다요해어아지네히]$/u.test(last))) return '';
      return phraseOf([...ws.slice(0, -1), stripTopicWord(last)].join(' '));
    };
    const marked = markerPhrase(commandClause, true);
    const anyMarked = marked || markerPhrase(parts[0] || '', true) || (parts.length > 1 ? markerPhrase(parts.slice(1).join(' '), false) : '');
    const explicit = marked || (anyMarked && commandTopic()) || anyMarked;
    if (explicit) return `user>${explicit.slice(0, 40)}`;
    let words = extractClosestWords(parts[0] || '');
    // GC8: '다시는 꺼내지 마세요, 이직 얘기는.'처럼 차단 명령 뒤에 주제가 오는 어순도 뒷절에서 추출한다
    if (!words.length && parts.length > 1) {
      words = extractClosestWords(parts.slice(1).join(' '));
    }
    const topic = words.slice(-2).join(' ').slice(0, 40);
    return topic ? `user>${topic}` : null;
  }
  async function action(req, who, input) {
    if (typeof input.type !== 'string' || !ACTION_TYPES.includes(input.type)) throw invalid();
    const type = input.type;
    const compartment = compartmentOf(input.compartment);
    const ctx = context(who, compartment);
    const done = (extra = {}) => {
      const fresh = context(who, compartment);
      return { ...statePayload(fresh, extra.vessel || 'voice', readEdu(who, fresh)), action: type, ...extra };
    };
    if (type === 'confirm_voice_action') {
      onlyKeys(input, ['type', 'compartment', 'intent', 'decision', 'text', 'cascade_company', 'expectedWipeEpoch', 'confirm_id'], ['type', 'intent', 'decision']);
      if (!HIGH_IMPACT.includes(input.intent) || !['confirm', 'cancel'].includes(input.decision)) throw invalid();
      const expectedWipeEpoch = input.expectedWipeEpoch === undefined ? null : input.expectedWipeEpoch;
      if (expectedWipeEpoch !== null && (!Number.isSafeInteger(expectedWipeEpoch) || expectedWipeEpoch < 0)) throw invalid();
      const confirmId = input.confirm_id === undefined ? null : input.confirm_id;
      if (confirmId !== null && (typeof confirmId !== 'string' || !UUID.test(confirmId))) throw invalid();
      if (input.text !== undefined && typeof input.text !== 'string') throw invalid();
      // srv8 GE5 · GE6 · srv8-r2 Q61: confirm_id가 있으면 그 확인창만, 없으면(구형 클라이언트) 같은 의도 · 같은 발화 지문의 확인창이 한 세대로 정해질 때만 짝짓는다
      let issued = null;
      if (confirmId !== null) {
        const found = pendingVoiceConfirmMap.get(confirmId.toLowerCase());
        if (!found || found.subject !== who.subject || found.compartment !== compartment || found.intent !== input.intent
          || (now() - found.at) > PENDING_VOICE_CONFIRM_TTL_MS
          || (found.cancelled && input.decision === 'confirm')
          || (found.consumed && !(input.intent === 'wipe_all' && input.decision === 'confirm'))) {
          throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        }
        if (typeof input.text === 'string' && input.text.trim() && found.textHash !== voiceConfirmTextHash(who.subject, compartment, input.text)) {
          throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        }
        issued = found;
      } else if (input.decision === 'cancel') {
        // srv8-r2 GPT:10434: confirm_id 없는 취소는 열린 창이 딱 하나로 정해질 때만 지우고, 둘 이상이면 다른 창의 유효한 confirm_id를 건드리지 않는다
        // srv9 GF8: 둘 이상이면 어느 창인지 알 수 없으므로 성공으로 답하지 않고 409로 거절한다
        const open = listPendingVoiceConfirms(who.subject, compartment, input.intent, input.text).filter(v => !v.consumed && !v.cancelled);
        if (open.length > 1) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        issued = open.length === 1 ? open[0] : null;
      } else {
        const match = findPendingVoiceConfirm(who.subject, compartment, input.intent, input.text, expectedWipeEpoch);
        if (match.ambiguous || match.cancelled) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        issued = match.issued;
      }
      if (input.decision === 'cancel') {
        // srv9 GF4: 취소 표시를 TTL 동안 남겨 늦게 도착한 confirm_id 없는 확인도 거절한다
        if (issued) { issued.cancelled = true; settleVoiceConfirm(issued); }
        return done({ cancelled: true });
      }
      // srv6 GD1 · srv6-r2 CA13/GA23 · srv7 Carbon E2 · srv8 GE5: 파기(개인 연쇄 파기 포함) 전에 열린 음성 확인창이 파기 뒤 새 세대에 기록되지 않게 wipeEpoch와 personalWipeEpoch를 함께 강제 검증한다(wipe_all 포함)
      if (expectedWipeEpoch !== null && expectedWipeEpoch !== ctx.wipeEpoch) {
        throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
      }
      const curPersonalWipeEpoch = personalWipeEpochOf(ctx);
      if (issued) {
        if (issued.wipeEpoch !== ctx.wipeEpoch || (issued.personalWipeEpoch ?? 0) !== curPersonalWipeEpoch) {
          throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        }
      } else {
        // srv8-r2 Q60: 한 번이라도 파기된 칸에서는 발급 기록도 세대도 없는 구형 확인을 통째 삭제까지 예외 없이 거절한다
        if (expectedWipeEpoch === null && (ctx.wipeEpoch > 0 || curPersonalWipeEpoch > 0)) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        if (compartment === 'company' && curPersonalWipeEpoch > 0) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
      }
      if (input.intent === 'wipe_all') {
        // 통째 삭제는 즉시 파기하지 않고 30초 유예 1단계로만 연결한다(GA2). E2E · 보호 잠금 칸도 허용
        // srv8 GE5: 같은 확인창을 다시 눌러도 처음 발급한 wipeId를 그대로 써서 유예 요청이 멱등하게 이어진다
        // srv8-r2 Q60: 발급 기록이 있으면 요청 본문이 아니라 확인창을 띄울 때 기록한 회사 칸 연쇄 여부를 쓴다
        const requestedCascade = optBool(input.cascade_company);
        const cascadeCompany = issued ? issued.cascadeCompany === true : requestedCascade;
        const res = bridge.requestWipe(who.subject, { compartmentId: compartment, wipeId: issued?.wipeId || randomUUID(), cascadeCompany: compartment === 'personal' && cascadeCompany, graceMs: grace });
        if (issued) issued.consumed = true;
        clearTurnIdempotency(who.subject, { compartment, cascadeCompany: compartment === 'personal' && cascadeCompany, pendingWipe: true });
        return done({ pending_wipe: publicPending(res.pendingWipe), notice: MOTIF_CORE.VOICE_TEXT.wipeGraceNotice });
      }
      // srv9 GF9: 잠금으로 거절될 때는 confirm_id를 지우지 않아 유예를 취소한 뒤 다시 누를 수 있다
      assertWritable(ctx);
      if (issued) { pendingVoiceConfirmMap.delete(issued.confirmId); settleVoiceConfirm(issued); }
      if (input.intent === 'switch_casual_honorific') {
        const extra = [];
        const optText = typeof input.text === 'string' && input.text.trim() ? textOf(input.text) : '';
        const casualAge = optText ? MOTIF_CORE.detectAgeSignal(optText) : null;
        // C2: confirm_voice_action에 만 14세 미만 본인 단서가 들어오면 영구 변경 저장을 중단하고 under_14_pending 보호 동결로 전환한다
        if (casualAge?.signal === 'under_14_candidate') {
          persist(who, ctx, [mkEvent(ctx, 'under_14_pending', { source: 'confirm_voice_action' }, null)]);
          return done({ under_14_detected: true, confirmation_prompt: MOTIF_CORE.VOICE_TEXT.under14ConfirmPrompt });
        }
        const needRelock = casualAge?.signal === 'minor_14_18' && ctx.state.age_status !== 'minor_14_18' && ctx.state.age_status !== 'minor_under_14' && ctx.state.minor_relocked !== true;
        if (needRelock) extra.push(mkEvent(ctx, 'minor_relocked', { reason: 'detected_minor_14_18_signal' }, null));
        // srv3 CC4: 반말 확인 경로에서도 원문에 고위험 · 주의 모드(caution_mode)가 있으면 영구 변경을 저장하지 않는다
        if (optText) {
          const casualGate = MOTIF_CORE.runDeterministicGate({ text: optText, channel: 'in_app', ageStatus: effectiveAgeStatus(ctx.state, needRelock) });
          if (casualGate.blocked_high_risk || casualGate.caution_mode) {
            if (needRelock) persist(who, ctx, extra, { safetyFlagsPatch: { age_status: 'minor_14_18', minor_relocked: true } });
            return done({ stored_event_ids: [], nothing_to_save: true, blocked_by_gate: casualGate.blocked_high_risk ? 'blocked_high_risk' : 'caution_mode' });
          }
        }
        persist(who, ctx, [...extra, mkEvent(ctx, 'honorific_set', { mode: 'casual', explicit_user_request: true })],
          needRelock ? { safetyFlagsPatch: { age_status: 'minor_14_18', minor_relocked: true } } : {});
        return done();
      }
      const text = textOf(input.text);
      // C2: permanent_topic_block · overwrite_core_declaration에서도 만 14세 미만 본인 단서가 있으면 영구 저장을 막고 under_14_pending 동결로 전환한다
      const ageSig = MOTIF_CORE.detectAgeSignal(text);
      if (ageSig?.signal === 'under_14_candidate') {
        persist(who, ctx, [mkEvent(ctx, 'under_14_pending', { source: 'confirm_voice_action' }, null)]);
        return done({ under_14_detected: true, confirmation_prompt: MOTIF_CORE.VOICE_TEXT.under14ConfirmPrompt });
      }
      // GD11: 자연어 기준 덮어쓰기('이제부터 자세히 풀어서 설명해 줘' 등)도 evaluateVoiceUtterance 판정으로 유효 확인 인정
      let intentValid = MOTIF_CORE.detectHighImpactVoiceIntent(text).intents.includes(input.intent);
      if (!intentValid && input.intent === 'overwrite_core_declaration') {
        const evaluated = MOTIF_CORE.evaluateVoiceUtterance({
          text,
          inputMode: 'text',
          state: ctx.state,
          ageStatus: effectiveAgeStatus(ctx.state, ageSig?.signal === 'minor_14_18'),
          trialTier: tier,
        });
        intentValid = evaluated.action === 'confirm_high_impact' && evaluated.pending_action?.kind === 'overwrite_core_declaration';
      }
      if (!intentValid) throw invalid();
      // GD5 · D4 · GD4 · C2: 미성년 안전 트랙(연령 미확정 fail-closed · 14~18세 · 재잠금 · 발화 미성년 단서) + 회사 칸 가족 사생활 차단 + 14~18세 재잠금 영구 반영
      const minorSafe = ctx.state.age_status !== 'adult'
        || ctx.state.minor_relocked === true
        || ageSig?.signal === 'minor_14_18'
        || ageSig?.signal === 'under_14_candidate';
      const needMinorRelock = ageSig?.signal === 'minor_14_18'
        && ctx.state.age_status !== 'minor_14_18'
        && ctx.state.age_status !== 'minor_under_14'
        && ctx.state.minor_relocked !== true;
      const minorRelockOpts = needMinorRelock ? { safetyFlagsPatch: { age_status: 'minor_14_18', minor_relocked: true } } : {};
      const minorRelockEv = needMinorRelock ? [mkEvent(ctx, 'minor_relocked', { reason: 'detected_minor_14_18_signal' }, null)] : [];
      // C9: 고위험 · 주의 모드(caution_mode) 발화는 confirm_voice_action을 통한 영구 주제 차단 · 선호 덮어쓰기 저장을 허용하지 않는다
      const confirmGate = MOTIF_CORE.runDeterministicGate({ text, channel: 'in_app', ageStatus: effectiveAgeStatus(ctx.state, needMinorRelock) });
      if (confirmGate.blocked_high_risk || confirmGate.caution_mode) {
        if (needMinorRelock) persist(who, ctx, minorRelockEv, minorRelockOpts);
        return done({ stored_event_ids: [], nothing_to_save: true, blocked_by_gate: confirmGate.blocked_high_risk ? 'blocked_high_risk' : 'caution_mode' });
      }
      if (input.intent === 'permanent_topic_block') {
        const topic = topicPathOf(text);
        if (!topic) throw fault(400, 'TOPIC_NOT_FOUND');
        const topicNorm = topic.normalize('NFKC');
        const textNorm = text.normalize('NFKC');
        // srv3 CC2: 카드번호 · 주민번호 · 비밀번호 · 비밀 토큰은 영구 차단 주제 경로로 평문 저장하지 않는다
        if (SECRET_OR_PII_RE.test(topicNorm) || SECRET_OR_PII_RE.test(textNorm)) {
          if (needMinorRelock) persist(who, ctx, minorRelockEv, minorRelockOpts);
          throw fault(400, 'SECRET_OR_PII_BLOCKED');
        }
        const isHealthRaw = MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(topicNorm) || MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(textNorm);
        const isFamilyRaw = MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(topicNorm) || MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(textNorm);
        // srv3 CC3: T1 건강 민감 오류 반환 전에도 14~18세 본인 단서 재잠금을 먼저 영구 기록한다
        if (tier !== 'T2' && isHealthRaw) {
          if (needMinorRelock) persist(who, ctx, minorRelockEv, minorRelockOpts);
          throw fault(400, 'SENSITIVE_RAW_BLOCKED_T1');
        }
        // GD5: 회사 칸에서도 가족 · 사생활 민감 원문은 영구 차단 주제 경로로 저장하지 않는다
        // srv9 GF3: T1 개인 칸에서도 가족 사생활 주제를 일반 취향으로 저장하지 않는다
        if ((tier !== 'T2' || minorSafe || compartment === 'company') && (isHealthRaw || isFamilyRaw)) {
          if (needMinorRelock) persist(who, ctx, minorRelockEv, minorRelockOpts);
          throw fault(400, minorSafe ? 'SENSITIVE_RAW_BLOCKED_MINOR' : (compartment === 'company' ? 'SENSITIVE_RAW_BLOCKED_COMPANY' : 'SENSITIVE_RAW_BLOCKED_T1'));
        }
        // GD3: T2에서 건강 원사실이 담긴 주제 차단은 sensitive_raw로 태깅해 T1 강등 시 100% 가린다
        persist(who, ctx, [...minorRelockEv, mkEvent(ctx, 'topic_blocked', { topic_path: topic, reason: 'user_voice_block' }, isHealthRaw || isFamilyRaw ? 'sensitive_raw' : 'daily_taste')], minorRelockOpts);
        return done({ blocked_topic: topic });
      }
      // CD1 · D3: overwrite_core_declaration도 현재 ctx.wipeEpoch를 정확히 전달 · 각인해 통째 삭제 이후 덮어쓰기가 GB2에 버려지지 않게 한다
      const decl = MOTIF_CORE.extractTurnMemoryDeclarations({
        text,
        compartmentId: compartment,
        ageStatus: effectiveAgeStatus(ctx.state, needMinorRelock),
        trialTier: tier,
        now: iso(),
        idGen: newId,
        subjectId: ctx.state.subject_id,
        wipeEpoch: ctx.wipeEpoch,
      });
      const events = decl.events
        .map(ev => ({ ...ev, subject_id: ctx.state.subject_id, compartment_id: compartment, wipe_epoch: ctx.wipeEpoch }))
        .map(ev => (MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(JSON.stringify(ev.payload ?? {}).normalize('NFKC')) ? { ...ev, sensitivity_tag: 'sensitive_raw' } : ev))
        .filter(ev => {
          if (tier !== 'T2' && ev.sensitivity_tag === 'sensitive_raw') return false;
          if (minorSafe) {
            const norm = JSON.stringify(ev.payload ?? {}).normalize('NFKC');
            if (ev.sensitivity_tag === 'sensitive_raw' || MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(norm)) return false;
          }
          return true;
        });
      const toPersist = [...minorRelockEv, ...events];
      if (!toPersist.length) return done({ stored_event_ids: [], nothing_to_save: true });
      const stored = persist(who, ctx, toPersist, minorRelockOpts);
      return done({ stored_event_ids: stored.appendedEventIds });
    }
    assertWritable(ctx, { allowPendingUnder14: LOCK_EXEMPT.has(type) });
    switch (type) {
      case 'select_category': {
        onlyKeys(input, ['type', 'compartment', 'categoryId', 'mode'], ['type', 'categoryId']);
        if (!MOTIF_CORE.allowedCategoriesForCompartment(compartment).includes(input.categoryId)) throw fault(400, 'CATEGORY_NOT_ALLOWED');
        if (input.mode !== undefined && !['A', 'B'].includes(input.mode)) throw invalid();
        const chosen = ctx.state.persona?.category_chosen === true;
        // srv3 GD3: 모드가 생략된 동일 카테고리 재선택은 다른 기기에서 이미 고른 뒤의 중복 클릭이므로 학습값을 초기화하지 않고 현재 상태를 반환한다
        if (chosen && input.mode === undefined && ctx.state.persona?.active_chat_category_id === input.categoryId) {
          return done({ unchanged: true });
        }
        persist(who, ctx, [chosen ? mkEvent(ctx, 'category_switched', { next_category_id: input.categoryId, mode: input.mode === 'B' ? 'B' : 'A' })
          : mkEvent(ctx, 'category_selected', { category_id: input.categoryId })]);
        return done();
      }
      case 'undo_receipt': {
        // A8 · CA10 · GA4 · srv5 D2 · srv6-r2 GA1: 기억 영수증 파기 시 개인→회사 연쇄 사본이 지워지므로 회사 칸 멱등 캐시도 함께 소거한다
        onlyKeys(input, ['type', 'compartment', 'event_ids'], ['type', 'event_ids']);
        const ids = safeIds(input.event_ids, L.idsMax);
        const res = persist(who, ctx, [], { deleteEventIds: ids });
        clearTurnIdempotency(who.subject, { compartment, cascadeCompany: compartment === 'personal' });
        return done({ removed_event_ids: res.removedEventIds });
      }
      case 'weekly_card': {
        onlyKeys(input, ['type', 'compartment', 'decision', 'wipe_epoch', 'confirm_seq', 'card_checkpoint_id'], ['type', 'decision', 'wipe_epoch', 'confirm_seq', 'card_checkpoint_id']);
        if (!['keep', 'rollback'].includes(input.decision) || !Number.isSafeInteger(input.wipe_epoch) || !Number.isSafeInteger(input.confirm_seq)
          || typeof input.card_checkpoint_id !== 'string' || !SAFE_ID.test(input.card_checkpoint_id)) throw invalid();
        // srv3 GD4: 현재 주간 카드가 실제로 살아 있고 요청의 CAS 3토큰과 일치할 때만 확정·되돌리기를 허용한다
        const activeCard = weeklyCardOf(ctx.state);
        if (!activeCard || activeCard.wipe_epoch !== input.wipe_epoch || activeCard.confirm_seq !== input.confirm_seq || activeCard.card_checkpoint_id !== input.card_checkpoint_id) {
          throw fault(409, 'CAS_MISMATCH', { retryable: true });
        }
        const fn = input.decision === 'keep' ? MOTIF_CORE.confirmWeeklyCard : MOTIF_CORE.rollbackWeeklyCard;
        const cas = { subjectId: ctx.state.subject_id, compartmentId: compartment, wipeEpoch: input.wipe_epoch, confirmSeq: input.confirm_seq, cardCheckpointId: input.card_checkpoint_id, now: iso() };
        const test = fn(ctx.state.persona, cas);
        if (!test.ok) throw fault(409, test.code || 'CAS_MISMATCH', { retryable: true });
        persist(who, ctx, [mkEvent(ctx, input.decision === 'keep' ? 'weekly_confirmed' : 'weekly_rolled_back', { subject_id: ctx.state.subject_id, compartment_id: compartment,
          wipe_epoch: input.wipe_epoch, confirm_seq: input.confirm_seq, card_checkpoint_id: input.card_checkpoint_id })]);
        return done({ decision: input.decision });
      }
      case 'set_honorific': {
        onlyKeys(input, ['type', 'compartment', 'mode', 'explicit_user_request'], ['type', 'mode']);
        if (!['polite', 'casual'].includes(input.mode)) throw invalid();
        const explicit = optBool(input.explicit_user_request);
        if (input.mode === 'casual' && !explicit) throw fault(400, 'EXPLICIT_REQUEST_REQUIRED');
        persist(who, ctx, [mkEvent(ctx, 'honorific_set', { mode: input.mode, explicit_user_request: explicit })]);
        return done();
      }
      case 'confirm_adult': {
        onlyKeys(input, ['type', 'compartment', 'sensitive_derived_consent'], ['type']);
        if (input.sensitive_derived_consent !== undefined && typeof input.sensitive_derived_consent !== 'boolean') throw invalid();
        if (ctx.state.minor_relocked || (AGE_RANK[ctx.state.age_status] ?? 0) >= AGE_RANK.minor_14_18) throw fault(403, 'ADULT_VERIFICATION_REQUIRED');
        // srv3 GD6 · srv4 CD5: 개인 칸에서 관계·가치관 기억 동의(true/false)를 명시적으로 보내면 철회(false)까지 그대로 기록한다
        const hasDerivedFlag = compartment === 'personal' && typeof input.sensitive_derived_consent === 'boolean';
        const consentPayload = { age_status: 'adult', ...(hasDerivedFlag ? { sensitive_derived_consent: input.sensitive_derived_consent } : {}) };
        persist(who, ctx, [mkEvent(ctx, 'consent_updated', consentPayload)], { safetyFlagsPatch: { age_status: 'adult' } });
        return done();
      }
      case 'confirm_under_14': {
        onlyKeys(input, ['type', 'compartment'], ['type']);
        if (!ctx.state.pending_under_14_confirm) throw fault(409, 'NO_PENDING_CONFIRM');
        persist(who, ctx, [mkEvent(ctx, 'under_14_confirmed', { purge: false }, null)],
          { safetyFlagsPatch: { age_status: 'minor_under_14', storage_frozen_under_14: true, access_quarantined: true } });
        clearTurnIdempotency(who.subject);
        return done();
      }
      case 'dismiss_under_14': {
        onlyKeys(input, ['type', 'compartment'], ['type']);
        if (!ctx.state.pending_under_14_confirm) throw fault(409, 'NO_PENDING_CONFIRM');
        persist(who, ctx, [mkEvent(ctx, 'under_14_dismissed', {}, null)]);
        return done();
      }
      case 'update_edu_profile': {
        onlyKeys(input, ['type', 'compartment', 'profile', 'expectedWipeEpoch', 'eduStateToken'], ['type', 'profile']);
        assertEduStateFresh(ctx, input, who);
        const patch = input.profile;
        if (!isObject(patch)) throw invalid();
        onlyKeys(patch, ['tutorId', 'topikLevel', 'nativeLang', 'nativeAssistAvailable']);
        if (patch.tutorId !== undefined && patch.tutorId !== null && !MOTIF_CORE.EDU_SUPPORTED_TUTORS.includes(patch.tutorId)) throw invalid();
        if (patch.topikLevel !== undefined && (!Number.isSafeInteger(patch.topikLevel) || patch.topikLevel < 0 || patch.topikLevel > 6)) throw invalid();
        if (patch.nativeLang !== undefined && (typeof patch.nativeLang !== 'string' || !NATIVE_LANG_RE.test(patch.nativeLang))) throw invalid();
        if (patch.nativeAssistAvailable !== undefined && typeof patch.nativeAssistAvailable !== 'boolean') throw invalid();
        const current = eduProfileOf(readEdu(who, ctx));
        bridge.writeEduDoc(who.subject, compartment, { ...current, ...patch }, {
          profilePatch: patch,
          expectedWipeEpoch: ctx.wipeEpoch,
          expectedPersonalWipeEpoch: ctx.st.personalWipeEpoch ?? 0,
          expectedEduPurgeEpoch: ctx.st.eduPurgeEpoch ?? 0,
        });
        return done({ vessel: 'education' });
      }
      case 'record_edu_progress': {
        onlyKeys(input, ['type', 'compartment', 'nodeId', 'result', 'expectedWipeEpoch', 'eduStateToken'], ['type', 'nodeId', 'result']);
        assertEduStateFresh(ctx, input, who);
        if (!['mastered', 'weak', 'clear'].includes(input.result) || !MOTIF_CORE.DEFAULT_STRATA_TOPIK_SEED.nodes.some(n => n.id === input.nodeId)) throw invalid();
        const current = eduProfileOf(readEdu(who, ctx));
        const without = list => list.filter(id => id !== input.nodeId);
        const mastered = without(current.masteredNodeIds), weak = without(current.weakNodeIds);
        if (input.result === 'mastered') mastered.push(input.nodeId);
        if (input.result === 'weak') weak.push(input.nodeId);
        bridge.writeEduDoc(who.subject, compartment, { ...current, masteredNodeIds: mastered.slice(-L.eduNodeIdsMax), weakNodeIds: weak.slice(-L.eduNodeIdsMax) }, {
          progressPatch: { nodeId: input.nodeId, result: input.result, maxIds: L.eduNodeIdsMax },
          expectedWipeEpoch: ctx.wipeEpoch,
          expectedPersonalWipeEpoch: ctx.st.personalWipeEpoch ?? 0,
          expectedEduPurgeEpoch: ctx.st.eduPurgeEpoch ?? 0,
        });
        return done({ vessel: 'education' });
      }
      case 'update_settings': {
        onlyKeys(input, ['type', 'compartment', 'settings', 'expectedWipeEpoch', 'eduStateToken'], ['type', 'settings']);
        assertEduStateFresh(ctx, input, who);
        const s = input.settings;
        if (!isObject(s)) throw invalid();
        onlyKeys(s, ['largeText', 'theme', 'autoModel']);
        if (s.largeText !== undefined && typeof s.largeText !== 'boolean') throw invalid();
        if (s.autoModel !== undefined && typeof s.autoModel !== 'boolean') throw invalid();
        if (s.theme !== undefined && !['dark', 'light'].includes(s.theme)) throw invalid();
        const current = eduProfileOf(readEdu(who, ctx));
        bridge.writeEduDoc(who.subject, compartment, { ...current, settings: { ...current.settings, ...s } }, {
          expectedWipeEpoch: ctx.wipeEpoch,
          expectedPersonalWipeEpoch: ctx.st.personalWipeEpoch ?? 0,
          expectedEduPurgeEpoch: ctx.st.eduPurgeEpoch ?? 0,
          settingsPatchOnly: true,
        });
        return done();
      }
      default:
        throw invalid();
    }
  }

  // ── POST /catalyst ──
  async function catalyst(req, who, input) {
    onlyKeys(input, ['action', 'compartment', 'proposal_id', 'branch_id', 'draft_id', 'edited_text', 'reason'], ['action']);
    if (!['refresh', 'accept', 'edit', 'mark_used', 'dismiss'].includes(input.action)) throw invalid();
    const compartment = compartmentOf(input.compartment);
    const ctx = context(who, compartment);
    if (ctx.e2e) throw fault(409, 'E2E_SEALED_LOCAL_ONLY');
    const state = ctx.state;
    const done = (extra = {}) => {
      const fresh = context(who, compartment);
      // CD2 · D1 · GD3: 만 14세 미만 동결 · 접근 격리 상태에서는 /catalyst 응답에서도 기존 촉매 제안 · 초안 본문을 절대 내려보내지 않는다(CC8)
      const quarantined = fresh.state.storage_frozen_under_14 === true || fresh.state.access_quarantined === true;
      return { ok: true, compartment, action: input.action, catalyst: fresh.e2e || quarantined ? null : catalystSnapshot(fresh.state), ...extra };
    };
    if (input.action === 'refresh') {
      onlyKeys(input, ['action', 'compartment'], ['action']);
      if (lockReason(state) || MOTIF_CORE.isCatalystGuarded(state)) return { ...done(), blocked_reason: 'guarded', notice: MOTIF_CORE.CATALYST_TEXT.catalystGuarded };
      const gen = MOTIF_CORE.generateCatalystProposals({ state, now: iso(), maxCount: 2, idGen: newId });
      if (!gen.proposals.length) return { ...done(), blocked_reason: gen.blocked_reason, weekly_cap_reached: gen.weekly_cap_reached };
      const events = gen.proposals.map(p => mkEvent(ctx, 'catalyst_proposed', { proposal_id: p.proposal_id, template_id: p.template_id, intent_enum: p.intent_enum, title: p.title,
        reason_line: p.reason_line, source_event_ids: p.source_event_ids, branches: p.branches, estimated_time_min: p.estimated_time_min,
        estimated_cost_note: p.estimated_cost_note, done_criteria: p.done_criteria }));
      persist(who, ctx, events);
      return done({ blocked_reason: null, new_proposal_ids: gen.proposals.map(p => p.proposal_id) });
    }
    assertWritable(ctx);
    if (typeof input.proposal_id !== 'string' || !SAFE_ID.test(input.proposal_id)) throw invalid();
    const proposal = state.catalyst.proposals.find(p => p.proposal_id === input.proposal_id);
    if (!proposal) throw fault(404, 'PROPOSAL_NOT_FOUND');
    const assertDraftSensitivityAllowed = rawText => {
      const norm = String(rawText || '').normalize('NFKC');
      const gateRes = MOTIF_CORE.runDeterministicGate({ text: norm, channel: 'in_app', ageStatus: effectiveAgeStatus(state) });
      const isHealthRaw = MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(norm) || gateRes.sensitivity_tag === 'sensitive_raw';
      const isFamilyRaw = MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(norm);
      const minorSafe = state.age_status !== 'adult' || state.minor_relocked === true;
      if (tier !== 'T2' && (isHealthRaw || isFamilyRaw)) throw fault(400, 'SENSITIVE_RAW_BLOCKED_T1');
      if (minorSafe && (isHealthRaw || isFamilyRaw)) throw fault(400, 'SENSITIVE_RAW_BLOCKED_MINOR');
      if (compartment === 'company' && (isHealthRaw || isFamilyRaw)) throw fault(400, 'SENSITIVE_RAW_BLOCKED_COMPANY');
      return { isHealthRaw, isFamilyRaw };
    };
    if (input.action === 'accept') {
      onlyKeys(input, ['action', 'compartment', 'proposal_id', 'branch_id'], ['action', 'proposal_id', 'branch_id']);
      if (typeof input.branch_id !== 'string' || !SAFE_ID.test(input.branch_id)) throw invalid();
      if (proposal.status === 'dismissed' || proposal.status === 'used') throw fault(409, 'PROPOSAL_CLOSED');
      if (!proposal.branches.some(b => b.branch_id === input.branch_id)) throw fault(404, 'BRANCH_NOT_FOUND');
      // GA18: 나중에 추가된 금지선 · 차단 주제에 걸리는 제안은 수락 · 초안 생성 차단
      if (MOTIF_CORE.isProposalBlockedByForbid(proposal, state)) throw fault(409, 'FORBIDDEN_TOPIC_BLOCKED');
      // GD12 · GD9 · D8 · srv3 CD2 · srv7 Carbon E5: 이미 (proposal_id, branch_id)의 활성 초안이 있으면 금지선 · T1 건강 · 미성년/회사 민감 원문 재검증 뒤 정본 초안을 멱등 반환한다
      const existingDraft = state.catalyst.active_drafts.find(d => d.proposal_id === proposal.proposal_id && d.branch_id === input.branch_id);
      if (existingDraft) {
        if (MOTIF_CORE.isTextBlockedByForbid(existingDraft.text, state) || MOTIF_CORE.isTextBlockedByForbid(existingDraft.title, state)) {
          throw fault(409, 'FORBIDDEN_TOPIC_BLOCKED');
        }
        assertDraftSensitivityAllowed(existingDraft.text);
        return done({
          reused: true,
          draft: { draft_id: existingDraft.draft_id, title: existingDraft.title, body_text: existingDraft.text, applied_rules: [], human_action_notice: MOTIF_CORE.CATALYST_TEXT.catalystHumanNotice },
        });
      }
      const accepted = mkEvent(ctx, 'catalyst_accepted', { proposal_id: proposal.proposal_id, template_id: proposal.template_id, branch_id: input.branch_id });
      const draft = MOTIF_CORE.buildPrebuiltDraft({ proposal, branchId: input.branch_id, state, now: iso(), idGen: newId });
      // CA12 · GA13: 수락과 초안 생성을 따로 남긴다(초안이 실패해도 수락은 계측된다)
      const events = [accepted];
      if (draft.ok) events.push(mkEvent(ctx, 'catalyst_draft_generated', { proposal_id: proposal.proposal_id, branch_id: draft.branch_id, draft_id: draft.draft_id,
        draft_title: draft.title, draft_text: draft.body_text }));
      persist(who, ctx, events);
      return done(draft.ok ? { draft: { draft_id: draft.draft_id, title: draft.title, body_text: draft.body_text, applied_rules: draft.applied_rules, human_action_notice: draft.human_action_notice } }
        : { draft: null, draft_error: draft.code });
    }
    if (input.action === 'dismiss') {
      onlyKeys(input, ['action', 'compartment', 'proposal_id', 'reason'], ['action', 'proposal_id']);
      if (input.reason !== undefined && !['not_now', 'not_relevant', 'other'].includes(input.reason)) throw invalid();
      if (proposal.status === 'dismissed' || proposal.status === 'used') throw fault(409, 'PROPOSAL_CLOSED');
      persist(who, ctx, [mkEvent(ctx, 'catalyst_dismissed', { proposal_id: proposal.proposal_id, template_id: proposal.template_id, reason: input.reason || 'not_now' })]);
      return done();
    }
    if (typeof input.draft_id !== 'string' || !SAFE_ID.test(input.draft_id)) throw invalid();
    // D8: 기각된 제안의 초안은 수정 · 사용 불가
    if (proposal.status === 'dismissed') throw fault(404, 'PROPOSAL_NOT_FOUND');
    // GA3: 다기기 오프라인 병합으로 합쳐진 별칭 draft_id도 정본 초안으로 안전하게 찾는다
    const draft = state.catalyst.active_drafts.find(d => d.proposal_id === proposal.proposal_id
      && (d.draft_id === input.draft_id || (Array.isArray(d.alias_draft_ids) && d.alias_draft_ids.includes(input.draft_id))));
    if (!draft) throw fault(404, 'DRAFT_NOT_FOUND');
    if (input.action === 'edit') {
      onlyKeys(input, ['action', 'compartment', 'proposal_id', 'draft_id', 'edited_text'], ['action', 'proposal_id', 'draft_id', 'edited_text']);
      if (typeof input.edited_text !== 'string') throw invalid();
      // D8: 이미 사용 완료된 초안/제안은 더 이상 수정할 수 없다
      if (proposal.status === 'used' || draft.used) throw fault(409, 'DRAFT_ALREADY_USED');
      const checked = MOTIF_CORE.validateCatalystDraftEdit({ editedText: input.edited_text, trialTier: tier, ageStatus: state.age_status || 'unknown', compartmentId: compartment, minor_relocked: state.minor_relocked === true });
      if (!checked.ok) throw fault(checked.code === 'DRAFT_TOO_LONG' ? 413 : 400, checked.code);
      // GE6 · GC10: 이미 차단된 주제 · 금지선이 제안 · 초안 제목 · 수정 본문에 걸려 있으면 저장하지 않고 즉시 거절해 편집기가 화면에서 사라지는 교착을 막는다
      if (MOTIF_CORE.isProposalBlockedByForbid(proposal, state)
        || MOTIF_CORE.isTextBlockedByForbid(draft.title, state)
        || MOTIF_CORE.isTextBlockedByForbid(checked.text, state)) throw fault(409, 'FORBIDDEN_TOPIC_BLOCKED');
      // GC9 · C6 · srv7 Carbon E5: 미성년 안전 트랙 및 회사 칸에서는 건강 원사실 · 가족 사생활 원문 초안 수정을 저장하지 않는다
      const { isHealthRaw } = assertDraftSensitivityAllowed(checked.text);
      // GE8: 현재 초안 본문과 한 글자도 다르지 않은 저장 클릭은 중복 수정 사건과 L4 강점 점수를 부풀리지 않는다
      if (checked.text === draft.text) return done({ edit_ratio: 0, unchanged: true });
      const metrics = MOTIF_CORE.computeDraftEditMetrics(draft.original_text, checked.text);
      // GD3: T2 건강 원사실이 들어간 초안 수정은 sensitive_raw로 태깅해 T1 강등 시 응답에서 100% 가린다
      const editTag = isHealthRaw ? 'sensitive_raw' : 'daily_taste';
      persist(who, ctx, [mkEvent(ctx, 'catalyst_draft_edited', { proposal_id: proposal.proposal_id, draft_id: draft.draft_id, edited_text: checked.text,
        edit_distance: metrics.edit_distance, edit_ratio: metrics.edit_ratio }, editTag)]);
      return done({ edit_ratio: metrics.edit_ratio });
    }
    onlyKeys(input, ['action', 'compartment', 'proposal_id', 'draft_id'], ['action', 'proposal_id', 'draft_id']);
    if (proposal.status === 'used' || draft.used) throw fault(409, 'DRAFT_ALREADY_USED');
    if (MOTIF_CORE.isProposalBlockedByForbid(proposal, state) || MOTIF_CORE.isTextBlockedByForbid(draft.text, state) || MOTIF_CORE.isTextBlockedByForbid(draft.title, state)) {
      throw fault(409, 'FORBIDDEN_TOPIC_BLOCKED');
    }
    assertDraftSensitivityAllowed(draft.text);
    persist(who, ctx, [mkEvent(ctx, 'catalyst_used', { proposal_id: proposal.proposal_id, draft_id: draft.draft_id, human_confirmed: true })]);
    return done({ notice: MOTIF_CORE.CATALYST_TEXT.catalystUsedDone });
  }

  // ── POST /wipe (request | cancel | finalize, 30초 유예) ──
  async function wipeRoute(req, who, input) {
    onlyKeys(input, ['action', 'compartment', 'wipe_id', 'cascade_company'], ['action']);
    const compartment = compartmentOf(input.compartment);
    if (!['request', 'cancel', 'finalize'].includes(input.action)) throw invalid();
    if (input.wipe_id !== undefined && (typeof input.wipe_id !== 'string' || !UUID.test(input.wipe_id))) throw invalid();
    if (input.action !== 'request' && input.wipe_id === undefined) throw invalid();
    const cascadeCompany = optBool(input.cascade_company);
    if (cascadeCompany && compartment !== 'personal') throw invalid();
    if (input.action === 'request') {
      const res = bridge.requestWipe(who.subject, { compartmentId: compartment, wipeId: input.wipe_id || randomUUID(), cascadeCompany, graceMs: grace });
      clearTurnIdempotency(who.subject, { compartment, cascadeCompany: compartment === 'personal' && cascadeCompany, pendingWipe: true });
      return { ok: true, compartment, action: 'request', pending_wipe: publicPending(res.pendingWipe), notice: MOTIF_CORE.VOICE_TEXT.wipeGraceNotice, idempotent: res.idempotent === true };
    }
    if (input.action === 'cancel') {
      const res = bridge.cancelWipe(who.subject, { compartmentId: compartment, wipeId: input.wipe_id });
      // srv3 GD2: 멱등 취소 응답에서도 다른 진행 중인 유예(B)가 있으면 현재 pending_wipe를 그대로 돌려준다
      return { ok: true, compartment, action: 'cancel', pending_wipe: publicPending(res.pendingWipe), cancelled: true, idempotent: res.idempotent === true };
    }
    // GE2 · GE4 · srv3 GD1 · srv5 GD3 · srv6 E1/GE2/GE3: 실제 파기된 칸·이전 세대(< wipedEpoch)만 무효화하고 현재 pending_wipe를 그대로 반환한다
    const finalizeArgs = { compartmentId: compartment, wipeId: input.wipe_id };
    if (input.cascade_company !== undefined) finalizeArgs.cascadeCompany = cascadeCompany;
    const res = bridge.finalizeWipe(who.subject, finalizeArgs);
    const finalizedEpoch = res.wipeEpoch ?? res.row?.wipeEpoch ?? null;
    if (res.wiped !== false && res.superseded !== true) {
      clearTurnIdempotency(who.subject, {
        compartment,
        cascadeCompany: compartment === 'personal' && (res.cascadeCompany === true || cascadeCompany),
        wiped: true,
        wipedEpoch: finalizedEpoch,
      });
    }
    return { ok: true, compartment, action: 'finalize', pending_wipe: publicPending(res.pendingWipe ?? res.row?.pendingWipe ?? null), wiped: res.wiped !== false, wipe_id: res.wipeId || input.wipe_id.toLowerCase(), wipe_epoch: finalizedEpoch, current_wipe_epoch: res.row?.wipeEpoch ?? null, status: res.row?.status ?? null, idempotent: res.idempotent === true, ...(res.superseded ? { superseded: true } : {}) };
  }

  // ── 응답 ──
  function writeFault(res, error, route = '-') {
    if (res.headersSent || res.writableEnded) return;
    let safe = error instanceof Phase3Fault ? error : null;
    if (!safe && Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 && typeof error?.code === 'string' && /^[A-Z0-9_]+$/.test(error.code)) {
      // phase3Bridge(solio-motif-sync.mjs) 오류는 상태 · 부호 · 명시적 retryable: false를 그대로 옮긴다(srv6 CE1)
      safe = fault(error.status, error.code, { retryable: error.retryable === true || (error.code === 'STATE_CHANGED_RETRY' && error.retryable !== false) });
      const extra = {};
      if (Number.isFinite(error.remainingMs)) extra.remaining_ms = Math.max(0, error.remainingMs);
      if (isObject(error.pendingWipe)) extra.pending_wipe = { wipe_id: error.pendingWipe.wipeId, requested_at: error.pendingWipe.requestedAt, grace_until: error.pendingWipe.graceUntil,
        cascade_company: error.pendingWipe.cascadeCompany === true };
      if (Object.keys(extra).length) safe.extra = extra;
    }
    if (!safe) {
      // srv3 CD4: 사용자 글 · 계정 없이 경로와 오류 부호만 남겨 장애 추적을 돕는다
      console.error('SOLIO_MOTIF_PHASE3_FAILED', route || '-', error?.code || error?.name || 'Error');
      safe = fault(503, 'TEMPORARY_UNAVAILABLE', { retryable: true });
    }
    if (safe.status === 429) res.setHeader('Retry-After', '60');
    send(res, safe.status, { ok: false, error: { code: safe.code, retryable: safe.retryable }, ...(safe.extra || {}) });
  }

  async function handler(req, res, url) {
    const path = url.pathname;
    if (!isSolioMotifPhase3Path(path)) return false;
    const web = WEB_PATHS.has(path);
    const route = path.slice((web ? WEB_PREFIX : NATIVE_PREFIX).length);
    // 기억 · 세션 · 열쇠가 오가는 응답은 캐시하지 않는다
    if (!res.headersSent) { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Pragma', 'no-cache'); }
    try {
      if (stopping()) throw fault(503, 'TEMPORARY_UNAVAILABLE', { retryable: true });
      reserve(ipAttempts, clientAddress(req));
      const method = req.method;
      if (web && route === '/session') {
        if (method !== 'GET') throw fault(405, 'METHOD_NOT_ALLOWED');
        if (url.search) throw invalid();
        let auth = null;
        try { auth = await customerIdentity.authenticate(req); } catch (error) { if (identityFault(error).status !== 401) throw identityFault(error); }
        const current = Boolean(auth && customerIdentity.isCurrent(auth));
        const rawId = current ? String(auth.user?.synkUserId || '') : '';
        const valid = current && UUID.test(rawId);
        const userId = valid ? rawId.toLowerCase() : null;
        send(res, 200, { authenticated: valid, user: valid ? { id: userId, name: typeof auth.user?.name === 'string' ? auth.user.name : null } : null,
          csrfToken: valid ? auth.csrfToken : null, loginAvailable: customerIdentity.status().enabled === true });
        return true;
      }
      if (web && (route === '/auth/start' || route === '/auth/logout')) {
        if (method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
        if (url.search) throw invalid();
        requireOrigin(req);
        const body = await readJson(req, L.smallBodyBytes);
        if (Object.keys(body).length) throw invalid();
        try {
          if (route === '/auth/start') send(res, 200, customerIdentity.start(req, res, { returnTo: '/motif/' }));
          else send(res, 200, await customerIdentity.logout(req, res));
        } catch (error) { throw identityFault(error); }
        return true;
      }
      const isGet = route === '/state';
      if (isGet ? method !== 'GET' : method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      if (!isGet && url.search) throw invalid();
      if (!isGet && mediaType(req) !== 'application/json') throw invalid();
      if (!isGet && web) requireOrigin(req);
      const who = await authenticate(req, web);
      reserve(accountAttempts, who.subject);
      if (web) {
        // srv8 GE8: 웹 GET /state도 세션에 묶인 CSRF 토큰을 항상 요구한다(누락 · 불일치는 403)
        if (!isGet) requireCsrf(req, who);
        else requireGetCsrf(req, who);
      }
      bridge.available();
      if (isGet) { send(res, 200, getState(who, url)); return true; }
      const input = await readJson(req, L.bodyBytes);
      // GC1 · A5: 느린 본문을 받는 사이 세션이 폐기 · 교체됐으면 실행하지 않는다
      await reauth(req, who, 'POST');
      let result;
      if (route === '/turn') result = await turn(req, who, input);
      else if (route === '/action') result = await action(req, who, input);
      else if (route === '/catalyst') result = await catalyst(req, who, input);
      else if (route === '/wipe') result = await wipeRoute(req, who, input);
      else throw fault(404, 'NOT_FOUND');
      send(res, 200, result);
      return true;
    } catch (error) {
      writeFault(res, error, route);
      return true;
    }
  }
  handler.serverTrialTier = tier;
  handler.reserveBudget = reserveBudget;
  handler.refundBudget = refundBudget;
  handler.readBudget = readBudget;
  return handler;
}
