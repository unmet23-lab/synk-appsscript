// SYNK 모티프 단일 정본 상수표(카테고리, 7축, 도메인별 시드 매트릭스, 5종 패킷, 칸·민감도·동의 경계).
// UI 노출 라벨과 설명에는 가운뎃점, 줄표, Claude Code 표기를 쓰지 않는다.

export const CATEGORY_IDS = Object.freeze([
  'routine_coach',
  'work_chief',
  'warm_companion',
  'study_pacemaker',
  'creative_mate',
]);

export const ALL_CATEGORY_IDS = Object.freeze([...CATEGORY_IDS, 'neutral_default']);

export const PERSONALITY_DOMAINS = Object.freeze([
  'work',
  'routine',
  'daily_social',
  'study',
  'creative',
]);
export const PERSONA_DOMAINS = PERSONALITY_DOMAINS;

export const GUIDE_DOMAINS = Object.freeze([
  'work_finance',
  'creative_leisure',
  'study',
  'routine_life',
  'daily_taste',
  'relation_values',
]);

export const PACKET_INTENTS = Object.freeze([
  'work_biz',
  'writing_shortform',
  'study',
  'routine_life',
  'relation_philosophy',
]);

export const COMPANY_ALLOWED_CATEGORIES = Object.freeze([
  'work_chief',
  'creative_mate',
  'study_pacemaker',
  'neutral_default',
]);

export const COMPANY_ALLOWED_INTENTS = Object.freeze([
  'work_biz',
  'writing_shortform',
  'study',
]);

export const COMPARTMENTS = Object.freeze(['personal', 'company']);
export const TRIAL_TIERS = Object.freeze(['T0', 'T1', 'T2']);
export const AGE_STATUSES = Object.freeze(['unknown', 'minor_under_14', 'minor_14_18', 'adult']);

export const SENSITIVITY_TAGS = Object.freeze([
  'daily_taste',
  'work_strength',
  'sensitive_raw',
  'sensitive_derived',
  'third_party',
]);

export const HONORIFIC_MODES = Object.freeze(['polite', 'casual']);

export const PERSONA_AXES = Object.freeze([
  'warmth',
  'directness_push',
  'energy',
  'humor',
  'structure_accountability',
  'analytical_depth',
  'brevity_density',
]);

export const PERSONA_AXIS_META = Object.freeze({
  warmth: Object.freeze({ key: 'warmth', label: '다정함과 공감', low: '담백하게', high: '따뜻하게', lowNoun: '담백한', highNoun: '따뜻한' }),
  directness_push: Object.freeze({ key: 'directness_push', label: '직설과 자극', low: '부드럽게', high: '바로 짚기', lowNoun: '부드러운', highNoun: '직설적인' }),
  energy: Object.freeze({ key: 'energy', label: '에너지와 텐션', low: '차분하게', high: '활기차게', lowNoun: '차분한', highNoun: '활기찬' }),
  humor: Object.freeze({ key: 'humor', label: '유머와 티키타카', low: '진지하게', high: '재치 있게', lowNoun: '진지한', highNoun: '재치 있는' }),
  structure_accountability: Object.freeze({ key: 'structure_accountability', label: '구조와 실행 압박', low: '여유롭게', high: '단계별 점검', lowNoun: '여유로운', highNoun: '체계적인' }),
  analytical_depth: Object.freeze({ key: 'analytical_depth', label: '논리와 탐구 깊이', low: '핵심만', high: '근거까지 깊이', lowNoun: '핵심 위주의', highNoun: '깊이 있는' }),
  brevity_density: Object.freeze({ key: 'brevity_density', label: '말 길이와 밀도', low: '풀어서 설명', high: '짧고 압축', lowNoun: '풀어 설명하는', highNoun: '짧고 압축된' }),
});

export const PERSONA_DOMAIN_META = Object.freeze({
  work: Object.freeze({ id: 'work', label: '업무와 창업', packetIntent: 'work_biz' }),
  routine: Object.freeze({ id: 'routine', label: '루틴과 생활', packetIntent: 'routine_life' }),
  daily_social: Object.freeze({ id: 'daily_social', label: '일상과 관계', packetIntent: 'relation_philosophy' }),
  study: Object.freeze({ id: 'study', label: '학습과 성장', packetIntent: 'study' }),
  creative: Object.freeze({ id: 'creative', label: '창작과 기획', packetIntent: 'writing_shortform' }),
});

export const PACKET_INTENT_META = Object.freeze({
  work_biz: Object.freeze({ id: 'work_biz', label: '업무와 창업', domainId: 'work', guideDomains: Object.freeze(['work_finance']), companyAllowed: true, requiresAdultConsent: false }),
  writing_shortform: Object.freeze({ id: 'writing_shortform', label: '글쓰기와 숏폼', domainId: 'creative', guideDomains: Object.freeze(['creative_leisure']), companyAllowed: true, requiresAdultConsent: false }),
  study: Object.freeze({ id: 'study', label: '학습', domainId: 'study', guideDomains: Object.freeze(['study']), companyAllowed: true, requiresAdultConsent: false }),
  routine_life: Object.freeze({ id: 'routine_life', label: '루틴과 생활', domainId: 'routine', guideDomains: Object.freeze(['routine_life', 'daily_taste']), companyAllowed: false, requiresAdultConsent: false }),
  relation_philosophy: Object.freeze({ id: 'relation_philosophy', label: '관계와 철학', domainId: 'daily_social', guideDomains: Object.freeze(['relation_values']), companyAllowed: false, requiresAdultConsent: true }),
});

export const CATEGORY_CATALOG = Object.freeze({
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

export const CORE_SLOT_META = Object.freeze({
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

export const GUIDE_DOMAIN_LABELS = Object.freeze({
  work_finance: '업무와 재무',
  creative_leisure: '창작과 기획',
  study: '학습',
  routine_life: '루틴과 생활',
  daily_taste: '일상과 취향',
  relation_values: '관계와 가치관',
});

export const OVERLAY_SLOT_LABELS = Object.freeze({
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

export function humanSlotLabel(slotKey) {
  return CORE_SLOT_META[slotKey]?.label || OVERLAY_SLOT_LABELS[slotKey] || slotKey;
}

export function koreanRoParticle(word) {
  const s = String(word || '').trim();
  if (!s) return '로';
  const code = s.charCodeAt(s.length - 1);
  if (code < 0xac00 || code > 0xd7a3) return '로';
  const jong = (code - 0xac00) % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
}

// 대표 본인 선택 연동 시 개인 -> 회사로 동기화할 수 있는 5개 형식 슬롯 화이트리스트.
export const COMPANY_SYNC_WHITELIST = Object.freeze([
  'answer_length',
  'answer_structure',
  'conclusion_order',
  'assertiveness',
  'honorific',
]);

// 외부 AI가 propose_memory_update로 제안할 수 있는 닫힌 slot_key 목록.
export const ALLOWED_MCP_PROPOSAL_SLOTS = Object.freeze([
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

export const PACKET_TOKEN_LIMITS = Object.freeze({
  coreMax: 420,
  overlayMax: 180,
  totalMax: 600,
});

export const MAX_OVERLAY_SLOTS_PER_DOMAIN = 6;
export const DIRECT_CATEGORY_MAX_CHARS = 120;
export const MCP_PROPOSAL_MAX_CHARS = 160;
export const MCP_RATE_LIMITS = Object.freeze({
  perSessionWindow: 3,
  windowMs: 30 * 60 * 1000,
  perDayKst: 10,
});

export const PERSONA_LIMITS = Object.freeze({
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

export const DEFAULT_P_CORE = vec(0.55, 0.5, 0.5, 0.4, 0.55, 0.55, 0.55);

// 도메인별 초기 시드 매트릭스 P_seed_domain[categoryId][domainId].
// 모든 카테고리는 도메인 특성에 맞게 분화된 시드를 갖는다(단일 벡터 복제 금지).
export const P_SEED_DOMAIN = Object.freeze({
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

export const clamp01 = v => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0.5;
  return Math.max(0, Math.min(1, Math.round(n * 10000) / 10000));
};

export const clampRange = (v, min, max) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n * 10000) / 10000));
};

export function allowedCategoriesForCompartment(compartmentId) {
  return compartmentId === 'company' ? COMPANY_ALLOWED_CATEGORIES : ALL_CATEGORY_IDS;
}

export function allowedIntentsForCompartment(compartmentId) {
  return compartmentId === 'company' ? COMPANY_ALLOWED_INTENTS : PACKET_INTENTS;
}
