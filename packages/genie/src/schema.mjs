// 지니 엔진 스키마: 층, 축, 분야, 모드, 캐릭터, 사건 검증, 기각 태그 사전, 3막 딜레마.
// 정본: docs/지니/설계_v1.md v1.1 §2-1 ~ §2-4.

export const SCHEMA_VERSION = 1;

/** 6개 데이터 층(2026-12-02 확정 중요도 순). */
export const LAYERS = Object.freeze(['exemplars', 'philosophy', 'context', 'styleRules', 'collaboration', 'voice']);

export const LAYER_LABELS = Object.freeze({
  exemplars: '마음에 든 글 사례',
  philosophy: '가치관과 철학',
  context: '현재 맥락',
  styleRules: '취향과 기각 기준',
  collaboration: '협업과 의사결정',
  voice: '소통과 보고의 결',
});

/** 5개 해석 축. */
export const AXES = Object.freeze(['directness', 'warmth', 'evidence', 'boldness', 'conciseness']);

export const AXIS_LABELS = Object.freeze({
  directness: '결론 우선과 단호함',
  warmth: '사람 말투와 공감',
  evidence: '구체적인 예시와 근거',
  boldness: '눈길을 끄는 과감함',
  conciseness: '핵심 압축',
});

/** 3개 분야. */
export const DOMAINS = Object.freeze(['work', 'creative', 'growth']);
export const DOMAIN_LABELS = Object.freeze({
  work: '일과 기획',
  creative: '창작과 글쓰기',
  growth: '공부와 자기계발',
});

/** 4개 지니 모드. */
export const GENIE_MODES = Object.freeze(['teacher', 'friend', 'comforter', 'pet']);

/** 3개 캐릭터. */
export const CHARACTERS = Object.freeze(['mongle', 'kkamong', 'marine']);
export const CHARACTER_NAMES = Object.freeze({ mongle: '몽글', kkamong: '까몽', marine: '마린' });

export const ORIGINS = Object.freeze(['live', 'demo']);
export const SOURCES = Object.freeze(['declared', 'observed', 'corrected', 'retracted']);
export const SOURCE_LABELS = Object.freeze({
  declared: '직접 말함',
  observed: '선택 관찰',
  corrected: '직접 고침',
  retracted: '지움',
  /** 출처 값은 아니고(SOURCES에 없다), 빗나감 확인 질문에 이유만 답한 사례의 표기. */
  miss_explain: '이유를 알려 줌',
});

export const SKILL_LEVELS = Object.freeze({
  beginner: 'AI를 막 써 보기 시작한 단계다',
  intermediate: 'AI를 일에 가끔 쓰는 단계다',
  advanced: 'AI를 매일 일에 쓰는 단계다',
});

export const EVENT_TYPES = Object.freeze([
  'session.started',
  'domain.changed',
  'character.changed',
  'context.stated',
  'ab.presented',
  'ab.chosen',
  'dilemma.answered',
  'tension.resolved',
  'proof.judged',
  'feedback.corrected',
  'memory.retracted',
  'memory.revived',
  'memory.edited',
]);

/** 사건 종류별 기본 출처. */
export const DEFAULT_SOURCE = Object.freeze({
  'session.started': 'declared',
  'domain.changed': 'declared',
  'character.changed': 'declared',
  'context.stated': 'declared',
  'ab.presented': 'observed',
  'ab.chosen': 'observed',
  'dilemma.answered': 'declared',
  'tension.resolved': 'declared',
  'proof.judged': 'observed',
  'feedback.corrected': 'corrected',
  'memory.retracted': 'retracted',
  'memory.revived': 'declared',
  'memory.edited': 'declared',
});

export const TENSION_RESOLUTIONS = Object.freeze(['keep_observed', 'keep_declared', 'contextual']);

/** 과제 키 꼴(새 16자리 또는 옛 8자리). */
export const TASK_KEY_PATTERN = /^task:(?:[0-9a-f]{16}|[0-9a-f]{8})$/;
const isTaskKey = (v) => typeof v === 'string' && TASK_KEY_PATTERN.test(v);

/** 예측 동점 문턱. */
export const TIE_THRESHOLD = 0.05;
/** 발췌 최대 길이. */
export const EXCERPT_MAX = 160;
/** ChatGPT 맞춤 지침 칸 하나의 예산. */
export const CHATGPT_MAX_CHARS = 1400;

// ─── 윤리 경계: 나이·성별·국적 칸 거부 ───────────────────────────────

const FORBIDDEN_FIELD_KEYS = new Set(
  [
    'age', 'agegroup', 'agerange', 'birthyear', 'birthdate', 'dateofbirth', 'dob', 'birthday',
    'gender', 'sex',
    'nationality', 'citizenship', 'ethnicity', 'race',
    '나이', '연령', '연령대', '출생연도', '생년', '생년월일', '생일',
    '성별',
    '국적', '민족', '인종',
  ].map((k) => k.toLowerCase()),
);

function normalizeFieldKey(key) {
  return String(key).toLowerCase().replace(/[\s_\-.]/g, '');
}

/** 객체 안(깊이 전체)에서 금지된 칸 이름의 경로를 모두 찾는다. */
export function findForbiddenFields(value, path = '') {
  const found = [];
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      const here = path ? `${path}.${key}` : key;
      if (FORBIDDEN_FIELD_KEYS.has(normalizeFieldKey(key))) found.push(here);
      found.push(...findForbiddenFields(value[key], here));
    }
  }
  return found;
}

// ─── 기각 태그 사전: 태그 → 긍정 행동 규칙 + 짧은 꼴 ───────────────────
// ruleText는 「~ 대신 ~한다 (이유)」 꼴, shortText는 ChatGPT 예산 배분용 완결 문장.
// dimension은 모순 감지용 방향 표시(+1/-1). 함께 성립하는 성질(딱딱함과 얼버무림처럼)은 다른 차원에 둔다.

export const REJECT_TAGS = Object.freeze({
  cliche_intro: Object.freeze({
    label: '뻔한 서론',
    ruleText: '뻔한 서론 대신 첫 문장에 핵심 결론부터 쓴다 (도입이 길면 핵심을 찾기 전에 지치기 때문)',
    shortText: '뻔한 서론 없이 첫 문장에 핵심 결론부터 쓴다.',
    dimension: null,
  }),
  too_long: Object.freeze({
    label: '너무 길다',
    ruleText: '긴 설명 대신 핵심만 서너 문장으로 압축한다 (읽는 시간을 아끼고 싶기 때문)',
    shortText: '긴 설명 대신 핵심만 서너 문장으로 압축한다.',
    dimension: { name: 'length', polarity: -1 },
  }),
  too_short: Object.freeze({
    label: '너무 짧다',
    ruleText: '한 줄짜리 답 대신 이유와 예시를 붙여 충분히 설명한다 (판단 근거까지 알아야 움직일 수 있기 때문)',
    shortText: '한 줄 답 대신 이유와 예시를 붙여 충분히 설명한다.',
    dimension: { name: 'length', polarity: 1 },
  }),
  too_stiff: Object.freeze({
    label: '딱딱하다',
    ruleText: '딱딱한 문어체 대신 사람에게 말하듯 자연스럽게 쓴다 (보고서 말투는 거리감을 만들기 때문)',
    shortText: '딱딱한 문어체 대신 사람에게 말하듯 자연스럽게 쓴다.',
    dimension: { name: 'formality', polarity: -1 },
  }),
  too_cold: Object.freeze({
    label: '차갑다',
    ruleText: '건조한 통보 대신 상대 상황을 한마디 짚은 뒤 본론을 말한다 (같은 내용도 받아들이기 쉬워지기 때문)',
    shortText: '건조한 통보 대신 상대 상황을 한마디 짚고 본론을 말한다.',
    dimension: { name: 'tone', polarity: -1 },
  }),
  over_hedging: Object.freeze({
    label: '얼버무린다',
    ruleText: '여지를 남기는 말 대신 판단을 분명하게 말한다 (애매한 답은 결정을 미루게 만들기 때문)',
    shortText: '얼버무리는 말 대신 판단을 분명하게 말한다.',
    dimension: { name: 'decisiveness', polarity: 1 },
  }),
  too_vague: Object.freeze({
    label: '뜬구름 잡는다',
    ruleText: '추상적인 말 대신 구체적인 예시나 숫자를 하나 이상 든다 (바로 따라 할 수 있어야 쓸모가 있기 때문)',
    shortText: '추상적인 말 대신 구체적인 예시나 숫자를 하나 이상 든다.',
    dimension: null,
  }),
  too_flattering: Object.freeze({
    label: '칭찬이 과하다',
    ruleText: '칭찬 인사 대신 고칠 점과 판단을 바로 말한다 (듣기 좋은 말보다 개선이 필요하기 때문)',
    shortText: '칭찬 인사 대신 고칠 점과 판단을 바로 말한다.',
    dimension: { name: 'critique', polarity: 1 },
  }),
  jargon: Object.freeze({
    label: '용어가 어렵다',
    ruleText: '어려운 전문 용어 대신 누구나 아는 말로 풀어 쓴다 (설명을 다시 찾아보지 않아도 되도록)',
    shortText: '어려운 용어 대신 누구나 아는 말로 풀어 쓴다.',
    dimension: null,
  }),
  too_many_options: Object.freeze({
    label: '선택지가 너무 많다',
    ruleText: '선택지를 늘어놓는 대신 추천안 하나와 그 이유를 먼저 낸다 (고르는 부담을 덜고 싶기 때문)',
    shortText: '선택지를 늘어놓는 대신 추천안 하나와 이유를 먼저 낸다.',
    dimension: { name: 'options', polarity: 1 },
  }),
  emoji_overuse: Object.freeze({
    label: '이모지가 많다',
    ruleText: '이모지와 장식 대신 담백한 글로 쓴다 (내용에 집중하고 싶기 때문)',
    shortText: '이모지와 장식 대신 담백한 글로 쓴다.',
    dimension: null,
  }),
  list_overuse: Object.freeze({
    label: '목록만 나열한다',
    ruleText: '글머리표 나열 대신 이어지는 문장으로 흐름을 살려 쓴다 (항목 사이의 관계가 보여야 하기 때문)',
    shortText: '글머리표 나열 대신 이어지는 문장으로 흐름을 살려 쓴다.',
    dimension: null,
  }),
});

export function isKnownRejectTag(tag) {
  return hasKey(REJECT_TAGS, tag);
}

// ─── 3막 장면형 단일 축 딜레마 3개 ─────────────────────────────────────

export const DILEMMAS = Object.freeze({
  dilemma_speed_quality: Object.freeze({
    id: 'dilemma_speed_quality',
    layer: 'philosophy',
    axis: 'speed_quality',
    scene: '방금 말한 일의 초안, 80점으로 오늘 내놓고 반응 보며 고칠까, 100점 될 때까지 다듬고 내놓을까?',
    options: Object.freeze([
      Object.freeze({
        id: 'speed',
        label: '80점으로 오늘 내놓기',
        ruleText: '완벽하게 다듬느라 기다리는 대신 80점 초안을 먼저 내고 반응을 보며 고친다 (빠른 반응이 결과를 더 낫게 만든다고 보기 때문)',
        shortText: '완벽을 기다리기보다 80점 초안을 먼저 내고 반응을 보며 고친다.',
        axes: Object.freeze({}),
        dimension: { name: 'pace', polarity: 1 },
      }),
      Object.freeze({
        id: 'quality',
        label: '100점까지 다듬기',
        ruleText: '서둘러 내놓는 대신 완성도를 충분히 끌어올린 뒤 내놓는다 (처음 보여 준 결과물의 인상이 오래 남는다고 보기 때문)',
        shortText: '서둘러 내놓기보다 완성도를 충분히 끌어올린 뒤 내놓는다.',
        axes: Object.freeze({}),
        dimension: { name: 'pace', polarity: -1 },
      }),
    ]),
  }),
  dilemma_collab_mode: Object.freeze({
    id: 'dilemma_collab_mode',
    layer: 'collaboration',
    axis: 'collab_mode',
    scene: '네 아이디어에 구멍이 보일 때, 구멍부터 바로 짚어 주는 선생님이 좋아, 살릴 점부터 같이 키우는 친구가 좋아?',
    options: Object.freeze([
      Object.freeze({
        id: 'teacher',
        label: '구멍부터 짚는 선생님',
        mode: 'teacher',
        ruleText: '내 아이디어를 칭찬부터 하는 대신 약점과 구멍을 먼저 짚고 고칠 방법을 낸다 (문제를 일찍 알아야 덜 돌아가기 때문)',
        shortText: '아이디어의 약점과 구멍을 먼저 짚고 고칠 방법을 낸다.',
        axes: Object.freeze({ directness: 1 }),
        dimension: { name: 'critique', polarity: 1, label: '구멍부터 짚기' },
      }),
      Object.freeze({
        id: 'friend',
        label: '살릴 점부터 키우는 친구',
        mode: 'friend',
        ruleText: '흠부터 들추는 대신 살릴 점을 먼저 찾아 키운 뒤 보완점을 덧붙인다 (힘이 붙어야 끝까지 고칠 수 있기 때문)',
        shortText: '살릴 점을 먼저 찾아 키운 뒤 보완점을 덧붙인다.',
        axes: Object.freeze({ warmth: 1 }),
        dimension: { name: 'critique', polarity: -1, label: '살릴 점부터 키우기' },
      }),
      Object.freeze({
        id: 'comforter',
        label: '먼저 들어 주는 쪽',
        mode: 'comforter',
        ruleText: '곧장 해결책을 내미는 대신 내가 지쳐 보이면 상황을 먼저 들어 주고 그다음에 함께 정리한다 (마음이 가라앉아야 다음 걸음이 보이기 때문)',
        shortText: '지쳐 보이면 해결책보다 상황을 먼저 들어 주고 그다음에 정리한다.',
        axes: Object.freeze({ warmth: 1 }),
        dimension: { name: 'critique', polarity: -1, label: '지쳐 보이면 먼저 들어 주기' },
      }),
    ]),
  }),
  dilemma_voice_format: Object.freeze({
    id: 'dilemma_voice_format',
    layer: 'voice',
    axis: 'voice_format',
    scene: '결정이 필요할 때 추천안 하나로 딱 밀어 줄까, 두 가지 안을 나란히 비교해 줄까?',
    options: Object.freeze([
      Object.freeze({
        id: 'single',
        label: '추천안 하나',
        ruleText: '여러 안을 나열하는 대신 추천안 하나를 이유와 함께 분명히 민다 (결정을 빨리 내리고 싶기 때문)',
        shortText: '결정이 필요하면 추천안 하나를 이유와 함께 분명히 민다.',
        axes: Object.freeze({ directness: 1 }),
        dimension: { name: 'options', polarity: 1 },
      }),
      Object.freeze({
        id: 'compare',
        label: '두 안 나란히 비교',
        ruleText: '하나만 밀어붙이는 대신 두 가지 안을 장단점과 함께 나란히 비교한다 (직접 견주어 보고 고르고 싶기 때문)',
        shortText: '결정이 필요하면 두 가지 안을 장단점과 함께 나란히 비교한다.',
        axes: Object.freeze({ evidence: 1 }),
        dimension: { name: 'options', polarity: -1 },
      }),
    ]),
  }),
});

export const DILEMMA_IDS = Object.freeze(Object.keys(DILEMMAS));

/** 객체 자신의 키인지(constructor 같은 원형 키를 막는다). */
export function hasKey(obj, key) {
  return typeof key === 'string' && Object.hasOwn(obj, key);
}

export function findDilemma(dilemmaId) {
  return hasKey(DILEMMAS, dilemmaId) ? DILEMMAS[dilemmaId] : null;
}

export function findDilemmaOption(dilemmaId, choiceId) {
  const dilemma = findDilemma(dilemmaId);
  if (!dilemma) return null;
  return dilemma.options.find((o) => o.id === choiceId) ?? null;
}

/** 모순 감지용 차원 이름표. */
export const TENSION_DIMENSIONS = Object.freeze({
  length: { label: '답의 길이', positive: '이유와 예시까지 충분히', negative: '핵심만 짧게' },
  tone: { label: '첫머리 말투', positive: '결론부터 단호하게', negative: '상황을 먼저 짚는 부드러운 말투' },
  decisiveness: { label: '판단의 분명함', positive: '판단을 분명하게', negative: '여지를 남기며 조심스럽게' },
  formality: { label: '격식', positive: '격식을 갖춘 문어체', negative: '말하듯 자연스러운 말투' },
  options: { label: '선택지 꼴', positive: '추천안 하나', negative: '두 안 나란히 비교' },
  critique: { label: '피드백 순서', positive: '구멍부터 짚기', negative: '살릴 점부터 키우기' },
  pace: { label: '속도와 완성도', positive: '80점으로 먼저 내기', negative: '100점까지 다듬기' },
});

// ─── 사건 검증 ─────────────────────────────────────────────────────

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const isNonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;

function validateOption(option, name, errors) {
  if (!isObj(option)) {
    errors.push(`payload.${name}가 객체가 아니다`);
    return;
  }
  if (!isNonEmpty(option.id)) errors.push(`payload.${name}.id가 비었다`);
  if (!isStr(option.text)) errors.push(`payload.${name}.text가 문자열이 아니다`);
  if (option.excerpt !== undefined && !isStr(option.excerpt)) errors.push(`payload.${name}.excerpt가 문자열이 아니다`);
  if (!isObj(option.axes)) errors.push(`payload.${name}.axes가 객체가 아니다`);
  else {
    for (const [k, v] of Object.entries(option.axes)) {
      if (!AXES.includes(k)) errors.push(`payload.${name}.axes에 알 수 없는 축 ${k}`);
      else if (typeof v !== 'number' || !Number.isFinite(v)) errors.push(`payload.${name}.axes.${k}가 수가 아니다`);
    }
  }
}

function validatePayload(type, p, errors) {
  switch (type) {
    case 'session.started':
      if (!CHARACTERS.includes(p.character)) errors.push('payload.character가 올바르지 않다');
      if (!DOMAINS.includes(p.domain)) errors.push('payload.domain이 올바르지 않다');
      break;
    case 'domain.changed':
      if (!DOMAINS.includes(p.domain)) errors.push('payload.domain이 올바르지 않다');
      break;
    case 'character.changed':
      if (!CHARACTERS.includes(p.character)) errors.push('payload.character가 올바르지 않다');
      break;
    case 'context.stated':
      for (const k of ['topic', 'frustration', 'skillLevel', 'capturedDate']) {
        if (p[k] !== undefined && !isStr(p[k])) errors.push(`payload.${k}가 문자열이 아니다`);
      }
      if (p.inputMethod !== undefined && !['text', 'voice'].includes(p.inputMethod)) errors.push('payload.inputMethod가 올바르지 않다');
      break;
    case 'ab.presented':
      if (!isNonEmpty(p.roundId)) errors.push('payload.roundId가 비었다');
      if (!Number.isInteger(p.roundIndex) || p.roundIndex < 1) errors.push('payload.roundIndex가 1 이상의 정수가 아니다');
      validateOption(p.optionA, 'optionA', errors);
      validateOption(p.optionB, 'optionB', errors);
      if (p.displayOrder !== undefined) {
        const ok = Array.isArray(p.displayOrder) && p.displayOrder.length === 2
          && p.displayOrder.every((x) => x === 'A' || x === 'B') && p.displayOrder[0] !== p.displayOrder[1];
        if (!ok) errors.push('payload.displayOrder가 올바르지 않다');
      }
      if (p.taskKey !== undefined && !isTaskKey(p.taskKey)) errors.push('payload.taskKey가 올바르지 않다');
      if (p.predictionHidden !== undefined && typeof p.predictionHidden !== 'boolean') errors.push('payload.predictionHidden이 참거짓이 아니다');
      if (p.prediction !== undefined) {
        const pr = p.prediction;
        if (!isObj(pr) || pr.sealed !== true || !['A', 'B', 'tie'].includes(pr.pick)) errors.push('payload.prediction이 올바르지 않다');
      }
      break;
    case 'ab.chosen':
      if (!isNonEmpty(p.roundId)) errors.push('payload.roundId가 비었다');
      if (!['A', 'B'].includes(p.chosenId)) errors.push('payload.chosenId는 A 또는 B여야 한다');
      if (p.rejectTags !== undefined && !(Array.isArray(p.rejectTags) && p.rejectTags.every(isStr))) errors.push('payload.rejectTags가 문자열 배열이 아니다');
      if (p.note !== undefined && !isStr(p.note)) errors.push('payload.note가 문자열이 아니다');
      if (p.missFollowupNote !== undefined && !isStr(p.missFollowupNote)) errors.push('payload.missFollowupNote가 문자열이 아니다');
      break;
    case 'dilemma.answered':
      if (!findDilemma(p.dilemmaId)) errors.push('payload.dilemmaId가 알 수 없는 딜레마다');
      else if (!findDilemmaOption(p.dilemmaId, p.choiceId)) errors.push('payload.choiceId가 딜레마 보기에 없다');
      break;
    case 'tension.resolved':
      if (!isNonEmpty(p.tensionKey)) errors.push('payload.tensionKey가 비었다');
      if (!TENSION_RESOLUTIONS.includes(p.resolution)) errors.push('payload.resolution이 올바르지 않다');
      for (const k of ['conditionText', 'condition', 'winnerRuleId', 'loserRuleId']) {
        if (p[k] !== undefined && !isStr(p[k])) errors.push(`payload.${k}가 문자열이 아니다`);
      }
      break;
    case 'proof.judged':
      if (!isNonEmpty(p.proofId)) errors.push('payload.proofId가 비었다');
      if (!['baseline', 'genie'].includes(p.leftSource)) errors.push('payload.leftSource가 올바르지 않다');
      if (!['left', 'right'].includes(p.chosenSide)) errors.push('payload.chosenSide가 올바르지 않다');
      if (typeof p.choseGenie !== 'boolean') errors.push('payload.choseGenie가 참거짓이 아니다');
      if (p.blind !== true) errors.push('payload.blind는 true여야 한다');
      if (!ORIGINS.includes(p.pairOrigin)) errors.push('payload.pairOrigin이 올바르지 않다');
      if (!Number.isInteger(p.revisionCount) || p.revisionCount < 0) errors.push('payload.revisionCount가 0 이상의 정수가 아니다');
      if (p.taskPrompt !== undefined && !isStr(p.taskPrompt)) errors.push('payload.taskPrompt가 문자열이 아니다');
      if (p.summary !== undefined && !isStr(p.summary)) errors.push('payload.summary가 문자열이 아니다');
      if (p.taskKey !== undefined && !isTaskKey(p.taskKey)) errors.push('payload.taskKey가 올바르지 않다');
      if (['left', 'right'].includes(p.chosenSide) && ['baseline', 'genie'].includes(p.leftSource)) {
        const genieSide = p.leftSource === 'genie' ? 'left' : 'right';
        if ((p.chosenSide === genieSide) !== p.choseGenie) errors.push('payload.choseGenie가 좌우 배치와 맞지 않다');
      }
      break;
    case 'feedback.corrected':
    case 'memory.edited':
      if (!LAYERS.includes(p.targetLayer)) errors.push('payload.targetLayer가 올바르지 않다');
      if (!isNonEmpty(p.canonicalKey)) errors.push('payload.canonicalKey가 비었다');
      for (const k of ['ruleText', 'shortText', 'approvedExcerpt', 'rejectedExcerpt', 'reason', 'text', 'proofEventId']) {
        if (p[k] !== undefined && !isStr(p[k])) errors.push(`payload.${k}가 문자열이 아니다`);
      }
      if (p.taskKey !== undefined && !isTaskKey(p.taskKey)) errors.push('payload.taskKey가 올바르지 않다');
      if (p.polarity !== undefined && p.polarity !== 1 && p.polarity !== -1) errors.push('payload.polarity는 1 또는 -1이어야 한다');
      break;
    case 'memory.retracted':
    case 'memory.revived':
      if (!LAYERS.includes(p.targetLayer)) errors.push('payload.targetLayer가 올바르지 않다');
      if (!isNonEmpty(p.canonicalKey)) errors.push('payload.canonicalKey가 비었다');
      if (p.targetType !== undefined && !isStr(p.targetType)) errors.push('payload.targetType이 문자열이 아니다');
      break;
    default:
      break;
  }
}

/**
 * 사건 하나를 검증한다. 공통 필드, 출처, 금지 칸, 종류별 본문을 본다.
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateEvent(event) {
  const errors = [];
  if (!isObj(event)) return { ok: false, errors: ['사건이 객체가 아니다'] };
  if (!isNonEmpty(event.id)) errors.push('id가 비었다');
  if (!Number.isInteger(event.seq) || event.seq < 1) errors.push('seq가 1 이상의 정수가 아니다');
  if (event.schemaVersion !== SCHEMA_VERSION) errors.push(`schemaVersion은 ${SCHEMA_VERSION}이어야 한다`);
  if (!ORIGINS.includes(event.origin)) errors.push("origin은 'live' 또는 'demo'여야 한다");
  if (!isNonEmpty(event.timestamp) || Number.isNaN(Date.parse(event.timestamp))) errors.push('timestamp가 올바른 시각 문자열이 아니다');
  if (!EVENT_TYPES.includes(event.type)) errors.push(`알 수 없는 사건 종류 ${String(event.type)}`);
  if (!SOURCES.includes(event.source)) errors.push('source가 올바르지 않다');
  if (event.type === 'memory.retracted' && event.source !== 'retracted') errors.push("memory.retracted의 source는 'retracted'여야 한다");
  if (event.type !== 'memory.retracted' && event.source === 'retracted') errors.push("source 'retracted'는 memory.retracted에만 쓴다");
  if (event.redacted !== undefined && typeof event.redacted !== 'boolean') errors.push('redacted가 참거짓이 아니다');
  if (!isObj(event.payload)) errors.push('payload가 객체가 아니다');
  const forbidden = findForbiddenFields(event);
  if (forbidden.length > 0) errors.push(`나이·성별·국적 칸은 받지 않는다: ${forbidden.join(', ')}`);
  if (isObj(event.payload) && EVENT_TYPES.includes(event.type)) validatePayload(event.type, event.payload, errors);
  return { ok: errors.length === 0, errors };
}

export function assertValidEvent(event) {
  const { ok, errors } = validateEvent(event);
  if (!ok) throw new TypeError(`지니 사건 검증 실패: ${errors.join(' / ')}`);
  return event;
}

// ─── 캐릭터 말투 유출 감시 ───────────────────────────────────────────
// MASCOT_SIGNATURES는 내보낸 지침에 나오면 안 되는 캐릭터 이름과 입버릇 목록(시험용 감시 목록)이다.
// 사용자 글을 거를 때는 부분 문자열이 아니라 분명한 캐릭터 발화 꼴만 본다.
// 「마린룩 쇼핑몰」, 「몽글몽글한 문체」, 「이 몸 상태로」, submarine 같은 보통 낱말은 통과한다.

export const MASCOT_SIGNATURES = Object.freeze([
  '몽글', '까몽', '마린', 'mongle', 'kkamong', 'marine',
  '우와', '같이 해보자', '같이 해 보자', '같이 하자', '이 몸', '전설의', '임무 완수',
  '훗.', '크앙', '히익', '하. 하.', '봉투에 예측',
]);

const NAME_END = String.raw`(?=[\s.,!?~…"'」』)\]]|$)`;
const MASCOT_VOICE_PATTERNS = Object.freeze([
  // 캐릭터 이름을 사람처럼 부르는 꼴: 몽글이처럼, 마린처럼, 까몽이가, 마린 말투, 몽글아
  new RegExp(`(몽글|까몽|마린)(이)?(처럼|같이|같은|이가|가|은|는|이는|을|를|이를|의|아|야|님|씨)${NAME_END}`),
  new RegExp(`(몽글|까몽|마린)(이)? 말투`),
  // 이름이 홀로 쓰인 경우
  new RegExp(`(^|[^가-힣])(몽글|까몽|마린)(이)?${NAME_END}`),
  /\b(mongle|kkamong)\b/i,
  // 영문 Marine은 바다 낱말이기도 해서 캐릭터·말투 문맥에서만 잡는다(submarine, marine biology는 통과).
  /\bmarine\b[^.!?\n]{0,16}(말투|캐릭터|처럼|style|voice|tone|character|persona|speaks?|talks?)/i,
  /(말투|캐릭터|style|voice|tone|character|persona|like|as)\s+(of\s+)?(the\s+)?marine\b(?![\s-]*(biology|life|corps|engine|insurance|science|ecosystem|animals?|species))/i,
  // 분명한 입버릇
  /우와[!~]/,
  /같이 ?해 ?보자[!~]/,
  /(^|[^가-힣])이 몸(이|은|께서|의|이야|이다)(?=[\s.,!?~]|$)/,
  /(^|\s)훗\./,
  /크앙/,
  /히익/,
  /하\. 하\./,
  /임무 완수/,
  // 정상 한국어 「측정 불가」는 통과시키고, 캐릭터식 외침과 지니 내부 디버그 꼴만 막는다.
  /측정 불가[!~]/,
  /[[(<【]\s*측정 ?불가\s*[\])>】]/,
  /봉투에 예측/,
]);

/** 사용자나 모델이 쓴 글에 분명한 캐릭터 발화 꼴이 있는지. */
export function containsMascotVoice(text) {
  const t = String(text);
  return MASCOT_VOICE_PATTERNS.some((re) => re.test(t));
}
