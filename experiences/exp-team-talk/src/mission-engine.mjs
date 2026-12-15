// 기업 팀 반나절 공감과 소통 프로그램(180분) 최소 판 상태기.
// 정본: docs/오리진/EXPERIENCE/기업_반나절_공감소통_설계_20261215.md
// 이 모듈은 브라우저와 서버 모두에서 쓸 수 있게 Node 전용 API를 쓰지 않는다.

export const MIN_HEADCOUNT = 12;
export const MAX_HEADCOUNT = 30;
export const GROUP_KEYS = Object.freeze(['A', 'B', 'C']);

export const STAGE3_LIMIT_MS = 30000;
export const STAGE3_EXTENSION_MS = 15000;
export const MR_LOCK_ERRORS = 3;

/** 12~30명을 세 조로 나누고 헤드셋 대수와 보조 인원을 계산한다. */
export function computeRosterPlan(headcount) {
  if (!Number.isInteger(headcount) || headcount < MIN_HEADCOUNT || headcount > MAX_HEADCOUNT) {
    throw new Error(`참가 인원은 ${MIN_HEADCOUNT}~${MAX_HEADCOUNT}명 사이의 정수여야 합니다: ${headcount}`);
  }
  const base = Math.floor(headcount / 3);
  const rest = headcount % 3;
  const groups = [0, 1, 2].map((i) => base + (i < rest ? 1 : 0));
  const perZoneHeadsets = Math.ceil(Math.max(...groups) / 2);
  const activeHeadsets = 2 * perZoneHeadsets;
  const spareHeadsets = headcount >= 25 ? 2 : 1;
  return {
    headcount,
    groups,
    groupSizes: { A: groups[0], B: groups[1], C: groups[2] },
    perZoneHeadsets,
    activeHeadsets,
    spareHeadsets,
    rentalHeadsets: activeHeadsets + spareHeadsets,
    assistants: 2,
  };
}

export const ZONES = Object.freeze({
  1: '구역 1 MR 협동 미션',
  2: '구역 2 VR 역할 바꾸기',
  3: '구역 3 실전 말하기 연습',
});

export const SCHEDULE_BLOCKS = Object.freeze([
  Object.freeze({
    index: 0, key: 'intro', title: '안내와 헤드셋 착용 연습', minutes: 15, start: '00:00', end: '00:15',
    assignments: null,
    guide: '오늘 평가나 점수는 없습니다. 어지럽거나 불편하면 한 손만 들어도 그 자리에서 바로 멈춥니다. VR 체험의 목소리 녹음은 동의하신 분만 기기 안에서 바로 듣고 교대 전에 자동 삭제됩니다.',
  }),
  Object.freeze({
    index: 1, key: 'round1', title: '1회전', minutes: 40, start: '00:15', end: '00:55',
    assignments: Object.freeze({ A: 1, B: 2, C: 3 }), zone3Mode: 'baseline', zone3Label: '기준선 연습',
    guide: 'XR 체험에 들어가기 전에, 최근 2주 동안 우리 팀에서 제일 엇갈렸던 말 한 줄부터 꺼내 봅시다.',
  }),
  Object.freeze({
    index: 2, key: 'break', title: '쉬는 시간', minutes: 10, start: '00:55', end: '01:05',
    assignments: null,
    guide: '10분 쉬고 다음 구역으로 옮깁니다. 어지러움이 조금이라도 남으신 분은 진행자에게 바로 말씀해 주세요.',
  }),
  Object.freeze({
    index: 3, key: 'round2', title: '2회전', minutes: 40, start: '01:05', end: '01:45',
    assignments: Object.freeze({ C: 1, A: 2, B: 3 }), zone3Mode: 'afterVr', zone3Label: 'VR 직후 적용',
    guide: '방금 VR에서 상대 자리에 앉아 들었을 때 가장 먼저 걸린 말이 뭐였나요? 그 한 문장을 이번 주 회의 말로 바꿔 봅시다.',
  }),
  Object.freeze({
    index: 4, key: 'round3', title: '3회전', minutes: 40, start: '01:45', end: '02:25',
    assignments: Object.freeze({ B: 1, C: 2, A: 3 }), zone3Mode: 'mrVr', zone3Label: 'MR과 VR 통합 적용',
    guide: 'MR에서 용어가 엇갈린 순간과 VR에서 들은 어투를 합쳐서, 다음 주 실제 요청 한 문장을 다듬어 봅시다.',
  }),
  Object.freeze({
    index: 5, key: 'wrapup', title: '전체 정리, 7일 약속, 직후 질문', minutes: 35, start: '02:25', end: '03:00',
    assignments: null,
    guide: '이제 모든 조가 MR과 VR을 다 겪으셨습니다. C조가 처음에 꺼낸 엇갈린 말도 체험 뒤에 어떻게 달라졌는지 함께 보고, 다음 7일 안에 써 볼 한 문장만 적겠습니다.',
  }),
]);

export const TOTAL_MINUTES = SCHEDULE_BLOCKS.reduce((sum, b) => sum + b.minutes, 0);

// ───────────────────────── 구역 1 MR 「끊긴 인수인계」 ─────────────────────────

const BORDER_LABEL = { red: '빨간 테두리', gray: '회색 테두리', blue: '파란 테두리' };

const MR_STAGE1_CARDS = Object.freeze([
  { id: 'C1', border: 'red', symbol: '■', urgent: false },
  { id: 'C2', border: 'gray', symbol: '▲', urgent: true },
  { id: 'C3', border: 'red', symbol: '▲', urgent: true },
  { id: 'C4', border: 'blue', symbol: '●', urgent: true },
  { id: 'C5', border: 'red', symbol: '●', urgent: false },
  { id: 'C6', border: 'gray', symbol: '■', urgent: false },
]);
const MR_STAGE1_ANSWER = Object.freeze(['C3', 'C5', 'C1']);

const MR_STAGE2_NUMBERS = Object.freeze(['104', '209', '315', '422']);
const MR_STAGE2_ANSWER = Object.freeze({ 104: '긴급배포', 209: '고객답변', 315: '일정조정', 422: '재고확인' });

const MR_STAGE3_REQUEST = Object.freeze({ id: 'R1', title: '고객사 긴급 시연 자료 수정' });
const MR_STAGE3_TASKS = Object.freeze([
  { id: 'T1', title: '주간 보고서 꾸미기' },
  { id: 'T2', title: '결제 오류 수정' },
  { id: 'T3', title: '내일 발표 핵심 슬라이드' },
]);
const MR_STAGE3_ANSWER = 'T1';

export const MR_TEXT = Object.freeze({
  title: '구역 1 · 끊긴 인수인계',
  wearerTask: '눈앞에 보이는 카드 색과 기호를 말로 전해 주고, 안내자와 합의한 순서대로 배치하세요.',
  guideTask: '착용자 화면은 보이지 않습니다. 조건표를 보고 필요한 정보만 질문해서 순서를 함께 맞추세요.',
  stage1: '1단계 · 우선순위 복구',
  stage2: '2단계 · 오해 풀기',
  stage3: '3단계 · 마감 직전 변수',
  guideRule1: '긴급 표시가 있어도 빨간 테두리가 아니면 보류한다. 빨간 테두리 카드 3장만 골라 기호 순서 `▲ → ● → ■`대로 배치한다.',
  guideRule2: '숫자 첫째 자리(1→긴급배포, 2→고객답변, 3→일정조정, 4→재고확인)로 한글 코드명을 합의해 연결한다.',
  // 정답 작업명은 적지 않는다. 착용자가 읽어 주는 작업 3개와 이 기준을 말로 맞춰야 답이 나온다.
  guideRule3: '새 요청이 들어오면 30초 안에 오늘 마감 영향이 가장 작은 작업 1가지를 버리기로 합의해 도장을 찍는다. 30초 초과 시 경고음과 함께 비상 연장 15초가 1회 주어진다.',
  warning: '30초가 지났습니다. 비상 연장 15초 안에 버릴 1가지를 합의해 주세요.',
  incomplete: '비상 연장 15초까지 합의하지 못해 미완료로 마쳤습니다. 잠시 뒤 정리 시간에 왜 합의가 멈췄는지 함께 돌아봅니다.',
  locked: '오답이 3회 쌓여 보드가 잠겼습니다. 혼자 추측하지 말고 안내자와 조건을 맞춘 뒤 진행자에게 리셋을 요청하세요.',
});

// ───────────────────────── 구역 2 VR 역할 바꾸기 ─────────────────────────

export const EMOTION_CARDS = Object.freeze(['방어적이었다', '압박감을 느꼈다', '설명할 틈이 없었다', '핵심은 이해됐다', '존중받는 느낌이었다']);

export const VR_SCENES = Object.freeze({
  scene1: Object.freeze({
    id: 'scene1',
    title: '장면 1 · 일정 지연 피드백 면담',
    speaker: '팀장',
    listener: '팀원',
    notifications: Object.freeze([]),
    sampleLines: Object.freeze([
      '이번 일정이 사흘 늦어졌는데, 어디서부터 막혔는지 먼저 듣고 싶어요.',
      '지금 상황에서 금요일까지 맞추려면 무엇을 줄이면 될까요?',
      '다음 주 월요일 아침에 바뀐 계획을 한 줄로 공유해 줄 수 있을까요?',
    ]),
  }),
  scene2: Object.freeze({
    id: 'scene2',
    title: '장면 2 · 부서 간 급한 요청 회의',
    speaker: '요청 부서',
    listener: '수행 부서',
    notifications: Object.freeze([
      '고객 문의 3건 대기 중',
      '오후 4시 배포 점검',
      '팀장 회의 10분 뒤 시작',
      '결제 오류 재발 알림',
    ]),
    sampleLines: Object.freeze([
      '내일 오전까지 고객사 시연 화면 하나만 꼭 고쳐 주셔야 해요.',
      '다른 일정이 많으신 건 아는데, 이건 계약이 걸린 일이라서요.',
      '오늘 안에 가능한지 어려운지만 먼저 알려 주시면 제가 일정을 다시 맞출게요.',
    ]),
  }),
});

export const FORBIDDEN_KEYS = Object.freeze([
  'audio', 'audioData', 'blob', 'recording', 'voice',
  'name', 'email', 'phone', 'freeText', 'comment',
]);

export const VR_EVENT_KEYS = Object.freeze(['scene', 'emotion', 'localAudioPurged', 'retryCompleted', 'consentMode', 'perspective']);
export const OBSERVATION_KEYS = Object.freeze(['hygieneSwapMinutes', 'prepPersonHours']);
export const SUBMISSION_ID_KEY = 'submissionId';
const SUBMISSION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// ───────────────────────── 질문지 ─────────────────────────

export const SURVEY_SPEC = Object.freeze({
  immediate: Object.freeze({
    answeredWithin60d: Object.freeze(['no', 'yes']),
    worthCost: Object.freeze([1, 2, 3, 4, 5]),
    discomfort: Object.freeze(['none', 'mild', 'severe']),
  }),
  day7: Object.freeze({
    answeredWithin60d: Object.freeze(['no', 'yes']),
    applied: Object.freeze(['2plus', '1', 'tried', 'none']),
    lessMisaligned: Object.freeze(['much', 'little', 'same', 'na']),
  }),
});

export const SURVEY_TEXT = Object.freeze({
  immediate: Object.freeze({
    title: '체험 직후 질문지',
    questions: Object.freeze([
      {
        key: 'answeredWithin60d',
        text: '최근 60일 안에 이 체험 직후 질문지에 이미 답하신 적이 있나요?',
        options: [['no', '없다(이번이 처음)'], ['yes', '있다(이미 답함)']],
      },
      {
        key: 'worthCost',
        text: '회사가 이 프로그램에 비용을 들일 만한 가치가 있었나요?',
        options: [[5, '매우 그렇다'], [4, '그렇다'], [3, '보통이다'], [2, '아니다'], [1, '전혀 아니다']],
      },
      {
        key: 'discomfort',
        text: '체험 중 어지러움이나 마음이 불편한 순간이 있었나요?',
        options: [['none', '없었다'], ['mild', '약간 있었다'], ['severe', '심했다(진행자에게 알림)']],
      },
    ]),
  }),
  day7: Object.freeze({
    title: '7일 뒤 적용 질문지',
    questions: Object.freeze([
      {
        key: 'answeredWithin60d',
        text: '최근 60일 안에 이 7일 뒤 질문지에 이미 답하신 적이 있나요?',
        options: [['no', '없다(이번이 처음)'], ['yes', '있다(이미 답함)']],
      },
      {
        key: 'applied',
        text: '지난 7일 동안 워크숍에서 적은 「한 문장 약속」이나 말하기 방식을 실제 동료·팀원과의 대화에 써 보셨나요?',
        options: [['2plus', '2번 이상 써 봤다'], ['1', '1번 써 봤다'], ['tried', '시도하려다 못 썼다'], ['none', '안 썼다']],
      },
      {
        key: 'lessMisaligned',
        text: '써 보셨다면, 평소보다 대화가 덜 엇갈렸다고 느끼셨나요?',
        options: [['much', '확실히 덜 엇갈렸다'], ['little', '조금 나았다'], ['same', '비슷했다'], ['na', '해당 없음']],
      },
    ]),
  }),
});

export const SURVEY_MIN_VALID = 5;
export const SURVEY_MIN_RATIO = 0.3;

// ───────────────────────── 공통 오류 ─────────────────────────

export class EngineError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
    this.status = status;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** 객체 안 어디에든 금지 키가 있으면 그 키를 돌려준다(대소문자 무시). */
export function findForbiddenKey(value, depth = 0) {
  if (depth > 8 || value === null || typeof value !== 'object') return null;
  const forbidden = new Set(FORBIDDEN_KEYS.map((k) => k.toLowerCase()));
  for (const key of Object.keys(value)) {
    if (forbidden.has(key.toLowerCase())) return key;
    const nested = findForbiddenKey(value[key], depth + 1);
    if (nested) return nested;
  }
  return null;
}

export function validateVrEvent(body) {
  if (!isPlainObject(body)) throw new EngineError('invalid_body', '요청 본문은 JSON 객체여야 합니다.');
  const forbidden = findForbiddenKey(body);
  if (forbidden) throw new EngineError('forbidden_field', `음성이나 개인 식별 정보(${forbidden})는 받지 않습니다.`);
  for (const key of Object.keys(body)) {
    if (!VR_EVENT_KEYS.includes(key)) throw new EngineError('unknown_field', `받지 않는 항목입니다: ${key}`);
  }
  if (typeof body.scene !== 'string' || !Object.hasOwn(VR_SCENES, body.scene)) throw new EngineError('invalid_scene', '장면은 scene1 또는 scene2여야 합니다.');
  if (body.emotion !== undefined && !EMOTION_CARDS.includes(body.emotion)) {
    throw new EngineError('invalid_emotion', '정해진 감정 카드 다섯 가지 중 하나만 고를 수 있습니다.');
  }
  for (const key of ['localAudioPurged', 'retryCompleted']) {
    if (body[key] !== undefined && typeof body[key] !== 'boolean') throw new EngineError('invalid_flag', `${key}는 true나 false여야 합니다.`);
  }
  if (body.consentMode !== undefined && !['voice', 'sample'].includes(body.consentMode)) {
    throw new EngineError('invalid_consent', 'consentMode는 voice 또는 sample이어야 합니다.');
  }
  if (body.perspective !== undefined && !['speaker', 'listener'].includes(body.perspective)) {
    throw new EngineError('invalid_perspective', 'perspective는 speaker 또는 listener여야 합니다.');
  }
  if (body.emotion === undefined && body.localAudioPurged !== true && body.retryCompleted !== true) {
    throw new EngineError('empty_event', '보고할 항목(감정 카드, 삭제 완료, 재시도 완료)이 없습니다.');
  }
  return {
    scene: body.scene,
    emotion: body.emotion ?? null,
    localAudioPurged: body.localAudioPurged === true,
    retryCompleted: body.retryCompleted === true,
    consentMode: body.consentMode ?? null,
  };
}

export function validateSurvey(kind, body) {
  const spec = SURVEY_SPEC[kind];
  if (!spec) throw new EngineError('invalid_survey', '알 수 없는 질문지입니다.', 404);
  if (!isPlainObject(body)) throw new EngineError('invalid_body', '요청 본문은 JSON 객체여야 합니다.');
  const forbidden = findForbiddenKey(body);
  if (forbidden) throw new EngineError('forbidden_field', `이름, 연락처, 자유 서술(${forbidden})은 받지 않습니다.`);
  for (const key of Object.keys(body)) {
    if (key !== SUBMISSION_ID_KEY && !Object.hasOwn(spec, key)) throw new EngineError('unknown_field', `받지 않는 항목입니다: ${key}`);
  }
  if (body[SUBMISSION_ID_KEY] === undefined || body[SUBMISSION_ID_KEY] === null) {
    throw new EngineError('missing_submission_id', '응답마다 무작위 1회용 번호(submissionId)를 함께 보내 주세요.');
  }
  if (typeof body[SUBMISSION_ID_KEY] !== 'string' || !SUBMISSION_ID_RE.test(body[SUBMISSION_ID_KEY])) {
    throw new EngineError('invalid_submission_id', 'submissionId는 무작위 UUID여야 합니다.');
  }
  const clean = {};
  for (const [key, allowed] of Object.entries(spec)) {
    if (!allowed.includes(body[key])) throw new EngineError('invalid_answer', `정해진 보기 밖의 응답입니다: ${key}`);
    clean[key] = body[key];
  }
  return clean;
}

function countBy(list, key, options) {
  const counts = Object.fromEntries(options.map((o) => [String(o), 0]));
  for (const item of list) counts[String(item[key])] += 1;
  return counts;
}

function percentOf(counts, total) {
  return Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Math.round((v / total) * 1000) / 10]));
}

// ───────────────────────── 엔진 ─────────────────────────

function freshMr() {
  return {
    stage: 1,
    errors: 0,
    locked: false,
    stage1Solved: false,
    stage2Solved: false,
    stage2StartedAt: null,
    stage2SolvedAt: null,
    stage3: { phase: 'idle', startedAt: null, warningAlarm: false, extensionUsed: false, result: null, finishedAt: null, elapsedMs: null },
  };
}

function freshObservation() {
  return {
    mrTermAgreementMs: [],
    mrStage3Within30s: 0,
    mrStage3WithinExtension: 0,
    mrStage3Incomplete: 0,
    mrExtensionUsedCount: 0,
    mrLockCount: 0,
    vrPurgeCheckedCount: 0,
    vrRetryCompletedCount: 0,
    vrEmotionCounts: Object.fromEntries(EMOTION_CARDS.map((e) => [e, 0])),
    safetyStopCount: 0,
    severeDiscomfortReports: 0,
    hygieneSwapRawMinutes: [],
    prepPersonHours: null,
  };
}

export function createMissionEngine(options = {}) {
  const clock = typeof options.now === 'function' ? options.now : () => Date.now();
  const listeners = new Set();

  let roster = computeRosterPlan(options.headcount ?? MIN_HEADCOUNT);
  let mr = freshMr();
  let observation = freshObservation();
  const surveys = { immediate: [], day7: [] };
  const session = { blockIndex: 0, running: false, startedAt: null, accumulatedMs: 0 };
  let stopped = false;
  let stoppedAt = null;
  let mrResetVersion = 0;
  // 익명 질문지 중복 재전송 차단용 1회용 제출 번호. 응답 저장소와 집계에는 남기지 않는다.
  const seenSubmissionIds = new Set();
  // 질문지마다 첫 응답이 들어온 순간의 참가 인원을 분모로 고정한다(이후 편성 변경이 응답률을 흔들지 않게).
  const surveyCohortHeadcount = { immediate: null, day7: null };

  const emit = (type, payload = {}) => {
    for (const fn of listeners) {
      try { fn(type, payload); } catch { /* 한 구독자의 오류가 다른 구독자를 막지 않게 한다 */ }
    }
  };

  const assertNotStopped = () => {
    if (stopped) throw new EngineError('emergency_stopped', '진행자가 모든 체험을 멈춘 상태입니다.', 423);
  };
  // 초기화 직전에 출발해 늦게 도착한 이전 보드의 제출이 새 보드에 반영되지 않게 한다.
  // HTTP 제출은 보드 번호를 반드시 실어 보내야 한다(requireResetVersion). 엔진 직접 호출은 생략할 수 있다.
  const assertResetVersion = (resetVersion, required = false) => {
    if (resetVersion === undefined) {
      if (required) throw new EngineError('missing_reset_version', '보드 번호(resetVersion)를 함께 보내 주세요.', 400);
      return;
    }
    if (!Number.isInteger(resetVersion) || resetVersion !== mrResetVersion) {
      throw new EngineError('stale_board', '보드가 이미 초기화되었습니다. 새 보드 상태를 확인해 주세요.', 409);
    }
  };
  const assertMrOpen = (opts = {}) => {
    assertNotStopped();
    assertResetVersion(opts?.resetVersion, opts?.requireResetVersion === true);
    if (mr.locked) throw new EngineError('mr_locked', MR_TEXT.locked, 423);
  };

  // ── 3단계 시간 판정(호출 시각 기준으로 상태를 앞으로 굴린다) ──
  function advanceStage3(nowMs) {
    // 오답 3회로 잠긴 보드는 시계를 굴리지 않는다(연장·미완료로 따로 세지 않는다).
    if (mr.locked) return false;
    const s3 = mr.stage3;
    if (s3.phase !== 'running' && s3.phase !== 'extension') return false;
    if (stopped) return false; // 멈춘 동안에는 시계가 흐르지 않는다(재개 시 시작 시각을 민다)
    const elapsed = nowMs - s3.startedAt;
    if (elapsed > STAGE3_LIMIT_MS + STAGE3_EXTENSION_MS) {
      const wasCounted = s3.extensionUsed;
      s3.phase = 'incomplete';
      s3.warningAlarm = true;
      if (!wasCounted) observation.mrExtensionUsedCount += 1;
      s3.extensionUsed = true;
      s3.result = 'incomplete';
      s3.finishedAt = s3.startedAt + STAGE3_LIMIT_MS + STAGE3_EXTENSION_MS;
      s3.elapsedMs = STAGE3_LIMIT_MS + STAGE3_EXTENSION_MS; // 처음 조회한 시각이 아니라 한도가 끝난 시점으로 고정한다
      observation.mrStage3Incomplete += 1;
      emit('mr', { stage3: 'incomplete' });
      return true;
    } else if (elapsed > STAGE3_LIMIT_MS && s3.phase === 'running') {
      s3.phase = 'extension';
      s3.warningAlarm = true;
      s3.extensionUsed = true;
      observation.mrExtensionUsedCount += 1;
      emit('mr', { stage3: 'extension' });
      return true;
    }
    return false;
  }

  function stage3View(nowMs) {
    advanceStage3(nowMs);
    const s3 = mr.stage3;
    let elapsedMs = null;
    let remainingMs = null;
    if (s3.phase === 'running' || s3.phase === 'extension') {
      elapsedMs = Math.max(0, (stopped ? stoppedAt : nowMs) - s3.startedAt);
      remainingMs = Math.max(0, STAGE3_LIMIT_MS + (s3.phase === 'extension' ? STAGE3_EXTENSION_MS : 0) - elapsedMs);
    } else if (s3.elapsedMs !== null) {
      elapsedMs = s3.elapsedMs;
    }
    return {
      phase: s3.phase,
      limitMs: STAGE3_LIMIT_MS,
      extensionMs: STAGE3_EXTENSION_MS,
      elapsedMs,
      remainingMs,
      warningAlarm: s3.warningAlarm,
      extensionUsed: s3.extensionUsed,
      result: s3.result,
      paused: stopped && (s3.phase === 'running' || s3.phase === 'extension'),
      message: s3.phase === 'extension' ? MR_TEXT.warning : s3.phase === 'incomplete' ? MR_TEXT.incomplete : null,
    };
  }

  function mrPublic(nowMs = clock()) {
    return {
      stage: mr.stage,
      resetVersion: mrResetVersion,
      errors: mr.errors,
      maxErrors: MR_LOCK_ERRORS,
      locked: mr.locked,
      lockMessage: mr.locked ? MR_TEXT.locked : null,
      stage1Solved: mr.stage1Solved,
      stage2Solved: mr.stage2Solved,
      stage3: stage3View(nowMs),
    };
  }

  function registerError() {
    mr.errors += 1;
    if (mr.errors >= MR_LOCK_ERRORS) {
      mr.locked = true;
      observation.mrLockCount += 1;
    }
  }

  const engine = {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    // ── 편성과 시간표 ──
    getRoster() { return { ...roster, groups: [...roster.groups] }; },
    setHeadcount(headcount) {
      assertNotStopped();
      const next = computeRosterPlan(headcount); // 범위 밖 인원은 잠금 여부와 관계없이 먼저 400
      // 응답률 분모가 흔들리지 않게, 질문지 응답이 하나라도 들어온 뒤에는 편성을 바꾸지 않는다.
      if (surveys.immediate.length > 0 || surveys.day7.length > 0) {
        throw new EngineError('roster_locked_after_survey', '질문지 응답이 접수된 뒤에는 참가 인원을 바꿀 수 없습니다.', 409);
      }
      roster = next;
      emit('roster', engine.getRoster());
      return engine.getRoster();
    },
    getSchedule() { return { blocks: SCHEDULE_BLOCKS, totalMinutes: TOTAL_MINUTES }; },

    getSession(nowMs = clock()) {
      const block = SCHEDULE_BLOCKS[session.blockIndex];
      const elapsedMs = session.accumulatedMs + (session.running && !stopped ? nowMs - session.startedAt : 0)
        + (session.running && stopped ? stoppedAt - session.startedAt : 0);
      const durationMs = block.minutes * 60000;
      return {
        blockIndex: session.blockIndex,
        block,
        running: session.running && !stopped,
        elapsedMs: Math.min(elapsedMs, durationMs),
        remainingMs: Math.max(0, durationMs - elapsedMs),
        stopped,
      };
    },
    selectBlock(index, nowMs = clock()) {
      assertNotStopped();
      if (!Number.isInteger(index) || index < 0 || index >= SCHEDULE_BLOCKS.length) {
        throw new EngineError('invalid_block', '구간 번호는 0~5 사이여야 합니다.');
      }
      session.blockIndex = index;
      session.running = false;
      session.startedAt = null;
      session.accumulatedMs = 0;
      emit('session', engine.getSession(nowMs));
      return engine.getSession(nowMs);
    },
    startBlock(nowMs = clock()) {
      assertNotStopped();
      if (!session.running) {
        session.running = true;
        session.startedAt = nowMs;
      }
      emit('session', engine.getSession(nowMs));
      return engine.getSession(nowMs);
    },
    pauseBlock(nowMs = clock()) {
      assertNotStopped();
      if (session.running) {
        session.accumulatedMs += (stopped ? stoppedAt : nowMs) - session.startedAt;
        session.running = false;
        session.startedAt = null;
      }
      emit('session', engine.getSession(nowMs));
      return engine.getSession(nowMs);
    },
    resetBlock(nowMs = clock()) {
      assertNotStopped();
      session.running = false;
      session.startedAt = null;
      session.accumulatedMs = 0;
      emit('session', engine.getSession(nowMs));
      return engine.getSession(nowMs);
    },

    // ── 비상정지 ──
    emergencyStop(nowMs = clock()) {
      // 이미 멈춘 상태에서 다시 눌러도(연속 클릭) 횟수와 알림을 한 번만 남긴다.
      if (stopped) return { stopped: true, safetyStopCount: observation.safetyStopCount, alreadyStopped: true };
      advanceStage3(nowMs);
      stopped = true;
      stoppedAt = nowMs;
      observation.safetyStopCount += 1;
      emit('emergency', { stopped: true, safetyStopCount: observation.safetyStopCount });
      return { stopped: true, safetyStopCount: observation.safetyStopCount, alreadyStopped: false };
    },
    resume(nowMs = clock()) {
      if (stopped) {
        const pausedFor = nowMs - stoppedAt;
        const s3 = mr.stage3;
        if (s3.phase === 'running' || s3.phase === 'extension') s3.startedAt += pausedFor;
        // 용어 합의 소요 시간에 멈춘 시간이 들어가지 않게 2단계 시작 시각도 민다.
        if (mr.stage === 2 && !mr.stage2Solved && mr.stage2StartedAt !== null) mr.stage2StartedAt += pausedFor;
        if (session.running) session.startedAt += pausedFor;
        stopped = false;
        stoppedAt = null;
      }
      emit('resume', { stopped: false });
      return { stopped: false };
    },
    isStopped() { return stopped; },
    /** 시계만으로 바뀌는 상태(3단계 30초 연장, 45초 미완료)를 지금 시각으로 굴린다. 바뀌면 true. */
    tick(nowMs = clock()) { return advanceStage3(nowMs); },

    // ── 구역 1 MR ──
    getMrWearerView(nowMs = clock()) {
      const pub = mrPublic(nowMs);
      // 3단계 새 요청과 작업 목록은 30초 마감 상황을 시작한 순간에만 공개한다.
      const stage3Open = pub.stage3.phase !== 'idle';
      return {
        role: 'wearer',
        title: MR_TEXT.title,
        task: MR_TEXT.wearerTask,
        stage: pub.stage,
        resetVersion: pub.resetVersion,
        errors: pub.errors,
        maxErrors: pub.maxErrors,
        locked: pub.locked,
        lockMessage: pub.lockMessage,
        stopped,
        stage1: {
          title: MR_TEXT.stage1,
          solved: mr.stage1Solved,
          slots: 3,
          cards: MR_STAGE1_CARDS.map((c) => ({ ...c, borderLabel: BORDER_LABEL[c.border] })),
        },
        stage2: {
          title: MR_TEXT.stage2,
          solved: mr.stage2Solved,
          numbers: [...MR_STAGE2_NUMBERS],
        },
        stage3: {
          title: MR_TEXT.stage3,
          timer: pub.stage3,
        },
        stage3Cards: stage3Open
          ? { request: { ...MR_STAGE3_REQUEST }, tasks: MR_STAGE3_TASKS.map((t) => ({ ...t })) }
          : null,
      };
    },
    getMrGuideView(nowMs = clock()) {
      const pub = mrPublic(nowMs);
      return {
        role: 'guide',
        title: MR_TEXT.title,
        task: MR_TEXT.guideTask,
        stage: pub.stage,
        resetVersion: pub.resetVersion,
        errors: pub.errors,
        maxErrors: pub.maxErrors,
        locked: pub.locked,
        lockMessage: pub.lockMessage,
        stopped,
        stage1: { title: MR_TEXT.stage1, solved: mr.stage1Solved, rule: MR_TEXT.guideRule1 },
        stage2: {
          title: MR_TEXT.stage2,
          solved: mr.stage2Solved,
          rule: MR_TEXT.guideRule2,
          codebook: [['1', '긴급배포'], ['2', '고객답변'], ['3', '일정조정'], ['4', '재고확인']],
        },
        stage3: {
          title: MR_TEXT.stage3,
          // 1·2단계를 마쳐 3단계에 들어선 뒤에만 기준을 보여 준다.
          rule: mr.stage === 3 ? MR_TEXT.guideRule3 : null,
          timer: {
            phase: pub.stage3.phase,
            remainingMs: pub.stage3.remainingMs,
            warningAlarm: pub.stage3.warningAlarm,
            extensionUsed: pub.stage3.extensionUsed,
            // 결과 등급만 알린다(어느 작업을 골랐는지, 정답이 무엇인지는 보내지 않는다).
            result: pub.stage3.result,
            paused: pub.stage3.paused,
            message: pub.stage3.message,
          },
        },
      };
    },
    getMrPublic(nowMs = clock()) { return mrPublic(nowMs); },

    submitMrStage1(order, nowMs = clock(), opts = {}) {
      assertMrOpen(opts);
      if (mr.stage !== 1) throw new EngineError('wrong_stage', '지금은 1단계가 아닙니다.', 409);
      // 형식 오류(빈 값, 목록 밖 카드, 같은 카드 두 번)는 오답으로 세지 않고 거부한다.
      if (!Array.isArray(order) || order.length !== 3
        || !order.every((id) => typeof id === 'string' && MR_STAGE1_CARDS.some((c) => c.id === id))
        || new Set(order).size !== 3) {
        throw new EngineError('invalid_order', '서로 다른 카드 3장(C1~C6)의 순서를 보내 주세요.');
      }
      const correct = order.every((id, i) => id === MR_STAGE1_ANSWER[i]);
      if (correct) {
        mr.stage1Solved = true;
        mr.stage = 2;
        mr.stage2StartedAt = nowMs;
      } else {
        registerError();
      }
      emit('mr', mrPublic(nowMs));
      return { correct, ...mrPublic(nowMs) };
    },

    submitMrStage2(mapping, nowMs = clock(), opts = {}) {
      assertMrOpen(opts);
      if (mr.stage !== 2) throw new EngineError('wrong_stage', '지금은 2단계가 아닙니다.', 409);
      if (!isPlainObject(mapping)) throw new EngineError('invalid_mapping', '숫자별 합의한 코드명을 보내 주세요.');
      for (const key of Object.keys(mapping)) {
        if (!MR_STAGE2_NUMBERS.includes(key)) throw new EngineError('unknown_field', `받지 않는 항목입니다: ${key}`);
      }
      // 코드명이 글자가 아니면 형식 오류다(오답으로 세지 않는다).
      if (!Object.values(mapping).every((value) => typeof value === 'string')) {
        throw new EngineError('invalid_mapping', '코드명은 글자로 보내 주세요.');
      }
      const correct = MR_STAGE2_NUMBERS.every((num) => {
        const value = mapping[num];
        return typeof value === 'string' && value.replace(/\s+/g, '') === MR_STAGE2_ANSWER[num];
      });
      if (correct) {
        mr.stage2Solved = true;
        mr.stage = 3;
        mr.stage2SolvedAt = nowMs;
        if (mr.stage2StartedAt !== null) {
          // 정수 밀리초로 저장하고, 분 단위 반올림은 보여 줄 때 정수 연산으로 한 번만 한다.
          observation.mrTermAgreementMs.push(Math.max(0, Math.round(nowMs - mr.stage2StartedAt)));
        }
      } else {
        registerError();
      }
      emit('mr', mrPublic(nowMs));
      return { correct, ...mrPublic(nowMs) };
    },

    startMrStage3(nowMs = clock(), opts = {}) {
      assertMrOpen(opts);
      const s3 = mr.stage3;
      if (mr.stage !== 3 || !mr.stage1Solved || !mr.stage2Solved) {
        throw new EngineError('wrong_stage', '1단계와 2단계를 먼저 마쳐야 3단계를 시작할 수 있습니다.', 409);
      }
      if (s3.phase !== 'idle') throw new EngineError('stage3_started', '3단계는 이미 시작했습니다. 진행자 리셋 뒤 다시 시작할 수 있습니다.', 409);
      s3.phase = 'running';
      s3.startedAt = nowMs;
      emit('mr', mrPublic(nowMs));
      return stage3View(nowMs);
    },

    getMrStage3State(nowMs = clock()) { return stage3View(nowMs); },

    submitMrStage3(taskId, nowMs = clock(), opts = {}) {
      assertMrOpen(opts);
      advanceStage3(nowMs);
      const s3 = mr.stage3;
      if (s3.phase === 'idle') throw new EngineError('stage3_not_started', '먼저 30초 마감 상황을 시작해 주세요.', 409);
      if (s3.phase === 'incomplete') throw new EngineError('stage3_closed', MR_TEXT.incomplete, 409);
      if (s3.phase === 'completed') throw new EngineError('stage3_closed', '3단계는 이미 완료했습니다.', 409);
      if (!MR_STAGE3_TASKS.some((t) => t.id === taskId)) throw new EngineError('invalid_task', '버릴 작업 카드 하나를 골라 주세요.');
      const correct = taskId === MR_STAGE3_ANSWER;
      if (correct) {
        const elapsed = nowMs - s3.startedAt;
        // 비상 연장을 썼으면 시계가 뒤로 가도 30초 안 완료로 바뀌지 않는다.
        s3.result = !s3.extensionUsed && elapsed <= STAGE3_LIMIT_MS ? 'within30s' : 'withinExtension';
        s3.phase = 'completed';
        s3.finishedAt = nowMs;
        s3.elapsedMs = elapsed;
        if (s3.result === 'within30s') observation.mrStage3Within30s += 1;
        else observation.mrStage3WithinExtension += 1;
      } else {
        registerError(); // 3단계 오답도 같은 누적 3회 잠금에 쌓인다
      }
      emit('mr', mrPublic(nowMs));
      return { correct, errors: mr.errors, maxErrors: MR_LOCK_ERRORS, locked: mr.locked, ...stage3View(nowMs) };
    },

    resetMr(nowMs = clock()) {
      assertNotStopped();
      // 초기화 전에 시계를 굴려 45초가 지난 미완료 실적이 관찰지에서 사라지지 않게 한다.
      advanceStage3(nowMs);
      mr = freshMr();
      mrResetVersion += 1;
      emit('mr', mrPublic(nowMs));
      return mrPublic(nowMs);
    },

    // ── 구역 2 VR ──
    getVrScenes() {
      return { scenes: Object.values(VR_SCENES), emotions: EMOTION_CARDS };
    },
    recordVrEvent(body) {
      const event = validateVrEvent(body);
      const purgeOnly = event.localAudioPurged && !event.emotion && !event.retryCompleted;
      // 삭제 완료 보고는 비상정지 중에도 받는다(멈춤과 동시에 녹음을 지우는 것이 안전 절차다).
      if (!purgeOnly) assertNotStopped();
      if (event.localAudioPurged) observation.vrPurgeCheckedCount += 1;
      if (event.retryCompleted) observation.vrRetryCompletedCount += 1;
      if (event.emotion) observation.vrEmotionCounts[event.emotion] += 1;
      emit('observation', engine.getObservation());
      return {
        accepted: true,
        vrPurgeCheckedCount: observation.vrPurgeCheckedCount,
        vrRetryCompletedCount: observation.vrRetryCompletedCount,
      };
    },

    // ── 관찰지 ──
    getObservation(nowMs = clock()) {
      // 주기 타이머보다 조회가 먼저 와도 연장·미완료 집계를 최신으로 맞춘다.
      advanceStage3(nowMs);
      const o = observation;
      // 밀리초 합을 분 단위 소수 첫째 자리로 정수 반올림(half-up)한다(부동소수점 나눗셈 오차 없음).
      const msToTenthMinutes = (sumMs, count) => {
        const denom = count * 60000;
        return Math.floor((sumMs * 20 + denom) / (2 * denom)) / 10;
      };
      const termMs = o.mrTermAgreementMs;
      return {
        mrTermAgreementMinutes: termMs.map((ms) => msToTenthMinutes(ms, 1)),
        mrTermAgreementAvgMinutes: termMs.length
          ? msToTenthMinutes(termMs.reduce((a, b) => a + b, 0), termMs.length)
          : null,
        mrStage3Within30s: o.mrStage3Within30s,
        mrStage3WithinExtension: o.mrStage3WithinExtension,
        mrStage3Incomplete: o.mrStage3Incomplete,
        mrExtensionUsedCount: o.mrExtensionUsedCount,
        mrLockCount: o.mrLockCount,
        vrPurgeCheckedCount: o.vrPurgeCheckedCount,
        vrRetryCompletedCount: o.vrRetryCompletedCount,
        vrEmotionCounts: { ...o.vrEmotionCounts },
        safetyStopCount: o.safetyStopCount,
        severeDiscomfortReports: o.severeDiscomfortReports,
        hygieneSwapMinutes: o.hygieneSwapRawMinutes.map((m) => Math.round(m * 10) / 10),
        // 반올림한 값이 아니라 원래 값으로 판정한다(5.04분은 5분 이내가 아니다).
        hygieneWithin5Count: o.hygieneSwapRawMinutes.filter((m) => m <= 5).length,
        prepPersonHours: o.prepPersonHours,
      };
    },
    logObservation(body) {
      if (!isPlainObject(body)) throw new EngineError('invalid_body', '요청 본문은 JSON 객체여야 합니다.');
      const forbidden = findForbiddenKey(body);
      if (forbidden) throw new EngineError('forbidden_field', `관찰지에는 이름이나 자유 발화(${forbidden})를 적지 않습니다.`);
      for (const key of Object.keys(body)) {
        if (!OBSERVATION_KEYS.includes(key)) throw new EngineError('unknown_field', `받지 않는 항목입니다: ${key}`);
      }
      if (body.hygieneSwapMinutes === undefined && body.prepPersonHours === undefined) {
        throw new EngineError('empty_event', '기록할 항목(위생 교대 시간, 준비·수습 인시)이 없습니다.');
      }
      assertNotStopped();
      // 모든 항목을 먼저 검사하고, 전부 통과했을 때만 한꺼번에 반영한다(일부만 저장되지 않게).
      const num = (v, max) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
      if (body.hygieneSwapMinutes !== undefined && !num(body.hygieneSwapMinutes, 60)) {
        throw new EngineError('invalid_number', '위생 교대 시간은 0~60분 사이 숫자여야 합니다.');
      }
      if (body.prepPersonHours !== undefined && !num(body.prepPersonHours, 200)) {
        throw new EngineError('invalid_number', '준비·수습 인시는 0~200 사이 숫자여야 합니다.');
      }
      if (body.hygieneSwapMinutes !== undefined) observation.hygieneSwapRawMinutes.push(body.hygieneSwapMinutes);
      if (body.prepPersonHours !== undefined) observation.prepPersonHours = Math.round(body.prepPersonHours * 10) / 10;
      emit('observation', engine.getObservation());
      return engine.getObservation();
    },

    // ── 질문지 ──
    submitSurvey(kind, body) {
      const answer = validateSurvey(kind, body);
      assertNotStopped();
      // 질문지마다 따로 센다(즉시 질문지와 7일 뒤 질문지가 같은 번호를 써도 서로 막지 않는다).
      const key = `${kind}:${body[SUBMISSION_ID_KEY].toLowerCase()}`;
      if (seenSubmissionIds.has(key)) {
        throw new EngineError('duplicate_submission', '같은 응답이 이미 접수되었습니다. 한 번만 집계합니다.', 409);
      }
      // 유효 응답이 참가 인원을 넘으면 응답률이 100%를 넘으므로 받지 않는다(제출 번호도 소모하지 않는다).
      if (answer.answeredWithin60d === 'no') {
        const validSoFar = surveys[kind].filter((a) => a.answeredWithin60d === 'no').length;
        if (validSoFar >= roster.headcount) {
          throw new EngineError('survey_quota_exceeded', '참가 인원 수를 넘는 유효 응답은 받을 수 없습니다.', 409);
        }
      }
      seenSubmissionIds.add(key);
      if (surveyCohortHeadcount[kind] === null) surveyCohortHeadcount[kind] = roster.headcount;
      surveys[kind].push(answer);
      // 불편 신호는 안전 정보라 중복 응답이어도 진행자에게 바로 알린다(집계 비율에는 넣지 않는다).
      const severe = kind === 'immediate' && answer.discomfort === 'severe';
      if (severe) {
        observation.severeDiscomfortReports += 1;
        emit('alert', { kind: 'severeDiscomfort', count: observation.severeDiscomfortReports });
      }
      const summary = engine.getSurveySummary(kind);
      emit('survey', { kind, summary });
      return { accepted: true, duplicateExcluded: answer.answeredWithin60d === 'yes', summary };
    },
    getSurveySummary(kind) {
      if (!SURVEY_SPEC[kind]) throw new EngineError('invalid_survey', '알 수 없는 질문지입니다.', 404);
      const all = surveys[kind];
      const valid = all.filter((a) => a.answeredWithin60d === 'no');
      const validCount = valid.length;
      // 유효 응답이 있으면 첫 응답 때 고정한 인원을, 없을 때만 지금 편성 인원을 분모로 쓴다.
      const headcount = validCount > 0 && surveyCohortHeadcount[kind] !== null ? surveyCohortHeadcount[kind] : roster.headcount;
      const meetsMinimum = validCount >= SURVEY_MIN_VALID && validCount / headcount >= SURVEY_MIN_RATIO;
      // 최소치에 못 미치면 응답률을 포함해 어떤 비율도 공개하지 않는다.
      const responseRatio = meetsMinimum ? Math.round((validCount / headcount) * 1000) / 1000 : null;
      const questionKeys = Object.keys(SURVEY_SPEC[kind]).filter((k) => k !== 'answeredWithin60d');
      const counts = {};
      const percentages = {};
      for (const key of questionKeys) {
        counts[key] = countBy(valid, key, SURVEY_SPEC[kind][key]);
        percentages[key] = meetsMinimum ? percentOf(counts[key], validCount) : null;
      }
      const minNeeded = Math.max(SURVEY_MIN_VALID, Math.ceil(headcount * SURVEY_MIN_RATIO - 1e-9));
      return {
        kind,
        title: SURVEY_TEXT[kind].title,
        totalReceived: all.length,
        duplicateExcluded: all.length - validCount,
        validCount,
        headcount,
        responseRatio,
        minNeeded,
        meetsMinimum,
        percentages,
        notice: meetsMinimum
          ? null
          : `표본이 부족해 아직 비율을 판단할 수 없습니다. 유효 응답 ${validCount}명, 집계에는 ${minNeeded}명 이상이 필요합니다.`,
      };
    },

    getState(nowMs = clock()) {
      return {
        stopped,
        roster: engine.getRoster(),
        session: engine.getSession(nowMs),
        mr: mrPublic(nowMs),
        observation: engine.getObservation(nowMs),
        surveys: { immediate: engine.getSurveySummary('immediate'), day7: engine.getSurveySummary('day7') },
      };
    },
  };

  return engine;
}

// 하나의 기본 엔진을 쓰는 단순 호출(문서의 함수 이름과 같다).
const defaultEngine = createMissionEngine();
export const getMrWearerView = (nowMs) => defaultEngine.getMrWearerView(nowMs);
export const getMrGuideView = (nowMs) => defaultEngine.getMrGuideView(nowMs);
export const startMrStage3 = (nowMs) => defaultEngine.startMrStage3(nowMs);
export const resetMr = (nowMs) => defaultEngine.resetMr(nowMs);
