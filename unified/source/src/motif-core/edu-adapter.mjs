// SYNK 모티프 3단계 Pillar 2 — 엔터 교육 그릇 연동 어댑터(외부 패키지 무의존 순수 ESM).
// - PULSE IP 튜터(까몽 · 마린 · 몽글) Character Envelope 7축 고정 대역과 최종 클램핑
// - TOPIK 0~6급 · 모국어 보조 · 미성년 안전 트랙(ageStatus 미확정 포함 fail-closed)
// - TOPIK 0~2급 외국어 학습자의 짧은 학습 단답을 암묵 거부 · 성격 불만으로 오판하지 않는 언어 장벽 보정
// - Strata 학습 전용 지식 지도(교육 그릇 한정): 실제 strata/maps 정본 24노드 + recommended_before 간선 내장
// 설계 정본: docs/오리진/SYNK_모티프_3단계_확장설계.md 3절

import { PERSONA_AXES, clampRange } from './constants.mjs';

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
export const PULSE_TUTOR_ENVELOPES = Object.freeze({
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

export const EDU_SUPPORTED_TUTORS = Object.freeze(['kkamong', 'marin', 'mongle']);

/**
 * 7축 실효 좌표를 튜터 대역으로 최종 클램핑한다. 튜터 미지정(null · 미지원 ID)이면 입력을 그대로 복사해 돌려준다.
 */
export function clampPersonaToTutorEnvelope(vector, tutorId) {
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
export function resolveEduSafetyAndScope({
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

export function isNeutralLearnerShortReply(userText) {
  const norm = normalizeShort(userText);
  if (!norm || [...norm].length > 12) return false;
  return NEUTRAL_SET.has(norm);
}

/**
 * TOPIK 0~2급 외국어 학습자의 짧은 학습 단답을 암묵 거부(Topic Delta) · 성격 불만(Tone Delta)으로 오판하지 않도록 억제한다.
 * 명시 거부(explicitRejected === true)는 급수와 무관하게 언제나 그대로 존중한다.
 */
export function adjustRejectionForLanguageBarrier({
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

export const DEFAULT_STRATA_TOPIK_SEED = Object.freeze({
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
export function resolveStrataNodeBand(node) {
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
export function selectStrataRecommendations({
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

