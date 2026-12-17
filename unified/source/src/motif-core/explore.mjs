// SYNK 모티프 2단계 카테고리 중심 EVI 탐색 엔진:
// - 2층 구조화 문항 은행(universal_core / category_overlay), 모든 문항에 닫힌 5종 + neutral_default 6키 framing_map 완비
// - 부모 문항 메타 AND 선택 프레이밍 메타 이중 가드(연령 잠금, 민감 동의, 3단 주제 나무 차단/쿨다운, 탐색 예산)
// - 카테고리 가중 EVI 선택 + 공통 필수 누락 방지 하한 + 사전 예측 선기록
// - 3단 정서-논리 변속기(Affect-Logic Gearbox) + 2차원 암묵 거부 보정(Topic Delta x Session Energy)

import { ALL_CATEGORY_IDS, CATEGORY_CATALOG } from './constants.mjs';

const mkFraming = ({ topic_path, age_lock = 'none', sensitivity_tag = 'daily_taste', high_risk = false, prompt, optionA, optionB }) =>
  Object.freeze({ topic_path, age_lock, sensitivity_tag, high_risk, prompt, optionA, optionB });

// 모든 문항은 5종 + neutral_default 6키 모두에 독립 가드 메타를 부착한다.
export const QUESTION_BANK = Object.freeze([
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
export function checkExploreBudget(recentTurns = []) {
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
export function selectNextExploration({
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
export function computeAffectLogicGear({ emotionDensity = 0.2, sighOrAbsolutism = false, userLikesLogic = false } = {}) {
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
export function evaluateImplicitRejection({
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
