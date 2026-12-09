// SYNK Filter 확정 문구표 (WaveC v0.6 5.1절, 네온 확정)
// - 이 파일의 문장은 설계 문구표를 한 글자도 바꾸지 않고 옮긴 것이다. 구현 워커는 고치지 않는다.
// - 자리 표시: {N} {D} {K} {a} {b} {c} {n} {M} {목표} {날짜}. fill()로만 채운다.
// - DOM · Node 의존 없음.

const deepFreeze = (o) => {
  for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v);
  return Object.freeze(o);
};

export const FILTER_COPY = deepFreeze({
  heroTitle: '오늘 안 읽어도 될 글부터 먼저 걸러 냅니다.',
  heroSub: '링크와 자료를 던져 두면, 지금 내 목표에 꼭 필요한 세 가지만 한 장 카드와 3분 브리핑으로 남깁니다.',
  resultHead: '오늘 {N}건 중 {D}건을 걸러 내고, 지금 결정에 필요한 {K}건만 남겼습니다.',
  resultHeadLead: '오늘 {N}건 중 {D}건을 걸러 내고,',
  resultHeadTail: '지금 결정에 필요한 {K}건만 남겼습니다.',
  drawerSummary: '중복이거나 이미 본 글 {a}건, 광고와 낚시성 글 {b}건, 목표와 관계가 적은 글 {c}건',
  buttons: {
    drop: '자료 던져 넣기',
    listen: '3분 브리핑 듣기',
    openDrawer: '걸러 낸 목록 보기',
    discard: '다음엔 이런 글 버리기',
    toThink: '90초 생각 정리로 넘기기',
    useful: '유용함',
    rescue: '살리기',
    addTask: '오늘 일감에 추가',
    viewBrief: '3분 브리핑 보기',
    editGoals: '목표 고치기',
    editGoalsInMotif: '내 모티프에서 목표 고치기',
    openSource: '원문 열기',
    swapThis: '이 카드와 바꾸기',
    copyTodo: '할 일 문장 복사',
    wipeAll: '기록 모두 지우기',
    more: '더 보기',
  },
  goalTitle: '지금 집중하는 목표를 세 개까지 적어 주세요.',
  goalExamples: ['솔리오 구독 전환 높이기', 'AI 영상 정책 변화 대응', '개인 투자 리스크 관리'],
  dropHint: '링크, 유튜브 주소, 단톡방에서 복사한 글을 그대로 붙여 넣으세요.',
  reading: '링크 {n}건 읽는 중',
  kinds: {
    opportunity: '바로 쓸 기회',
    risk: '미리 피할 변화',
    evidence: '고민을 풀 근거',
    none: '참고할 소식',
  },
  why: {
    opportunity: '{목표}에 바로 쓸 수 있는 소식입니다.',
    risk: '{목표}에 영향을 줄 수 있는 변화입니다.',
    evidence: '{목표} 고민에 근거가 되는 자료입니다.',
    none: '{목표}와 관련해 참고할 만한 소식입니다.',
    dateApply: '{날짜}까지 신청할 수 있습니다.',
    dateEffective: '{날짜}부터 적용됩니다.',
  },
  noFacts: {
    link: '출처 원문에서 자세한 내용을 확인해 주세요.',
    text: '직접 붙여 넣은 글입니다.',
  },
  actions: {
    decide: '쓸지 말지 오늘 정해 보세요.',
    deadline: '마감 전에 신청 조건을 확인해 보세요.',
    checkImpact: '내 일에 닿는지 오늘 확인해 보세요.',
    prepare: '적용되기 전에 바꿀 것을 정해 보세요.',
    useForThinking: '지금 고민에 쓸 수 있는지 살펴보세요.',
    openNumbers: '원문을 열어 핵심 숫자를 확인해 보세요.',
  },
  groups: {
    over_cap: '아깝게 밀린 글',
    off_goal: '지금 목표와 관계가 적은 글',
    duplicate: '중복이거나 이미 본 글',
    promo_lowq: '광고와 낚시성 글',
    user_discard: '직접 치운 글',
    unreadable: '읽지 못한 자료',
    blocked: '열지 않은 링크',
  },
  reasons: {
    over_cap_score: '오늘 남긴 글보다 점수가 조금 낮았습니다.',
    over_cap_source: '같은 출처에서 이미 두 건을 골라 밀렸습니다.',
    over_cap_diversity: '비슷한 주제의 글이 이미 골라져 밀렸습니다.',
    swapped_out: '더 중요한 새 글이 들어와 자리를 내주었습니다.',
    swapped_by_rescue: '다른 글을 살리면서 자리를 바꾸었습니다.',
    recovered: '처리 중 분류가 빠져 안전하게 여기로 옮겼습니다.',
    off_goal: '지금 적은 목표와 닿는 내용이 없습니다.',
    low_score: '목표와 닿기는 하지만 오늘 꼭 볼 만큼 급하거나 새롭지 않습니다.',
    excluded_term: '빼 달라고 적어 두신 낱말이 들어 있습니다.',
    dup_url: '이미 넣은 같은 주소의 글입니다.',
    dup_title: '같은 소식을 다룬 글 {n}건 중 하나입니다.',
    seen_before: '{n}일 전에 본 소식과 같습니다.',
    promo_disclosure: '광고 표시가 있는 글입니다.',
    promo_wire: '보도자료로 보이는 글입니다.',
    promo_affiliate: '제휴 링크로 연결되는 글입니다.',
    lowq_clickbait: '제목만 부풀린 글로 보입니다.',
    lowq_thin: '제목에 비해 내용이 거의 없습니다.',
    user_discard: '직접 치운 글입니다.',
    fetch_failed: '링크를 열지 못했습니다. 본문을 붙여 넣으면 다시 거릅니다.',
    fetch_timeout: '응답 시간이 길어 읽지 못했습니다. 본문을 붙여 넣으면 다시 거릅니다.',
    rate_limited: '읽기 한도에 닿아 지금은 읽지 못했습니다. 잠시 뒤 다시 넣거나 본문을 붙여 넣어 주세요.',
    empty_text: '본문 내용이 비어 있어 읽지 못했습니다.',
    too_large: '문서 크기가 너무 커서 읽지 못했습니다.',
    scheme_blocked: '지원하지 않는 주소 형식이라 열지 않았습니다.',
    port_blocked: '안전한 웹 포트가 아니라 열지 않았습니다.',
    private_network: '내부 네트워크 주소라 열지 않았습니다.',
    credentials_in_url: '로그인 정보가 주소에 들어 있어 열지 않았습니다.',
    nonstandard_ip: '표준 형식이 아닌 숫자 주소라 열지 않았습니다.',
    url_pii_or_token: '개인정보나 인증 토큰이 주소에 들어 있어 열지 않았습니다.',
    one_shot_action_url: '누르면 바로 실행되는 위험 주소라 열지 않았습니다.',
    redirect_blocked: '이동 경로가 안전하지 않아 중간에 멈췄습니다.',
    phishing_listed: '위험 사이트 목록에 걸려 열지 않았습니다.',
  },
  fewResult: '오늘은 남길 만한 글이 {K}건뿐입니다.',
  emptyWithDrawer: '오늘은 지금 목표에 꼭 필요한 글이 없습니다. 걸러 낸 목록에서 직접 살릴 수 있습니다.',
  emptyNothing: '읽을 수 있는 글이 없습니다. 링크를 확인하거나 본문을 붙여 넣어 주세요.',
  merged: '같은 소식을 다룬 글 {n}건을 하나로 합쳤습니다.',
  rescueChoice: {
    full: '오늘 카드는 세 장까지입니다. 바꿀 카드를 골라 주세요.',
    source: '같은 출처에서는 두 장까지 남길 수 있습니다. 바꿀 카드를 골라 주세요.',
    goal: '이 글을 어느 목표에 연결할까요?',
  },
  afterDiscard: '카드 한 장을 치웠습니다. 걸러 낸 목록에서 다른 글을 살릴 수 있습니다.',
  rewriteGoals: '요즘 남긴 글을 자주 버리셨습니다. 목표를 다시 적어 볼까요?',
  script: {
    open: '오늘 들어온 {N}건 가운데 {K}건만 골랐습니다.',
    close: '나머지 {D}건은 걸러 낸 목록에 있습니다.',
    estimate: '들으면 약 {M}분',
  },
  settings: {
    persistLocal: '이 기기에 기록 남기기(공용 PC에서는 끄기)',
    mine: '내가 직접 쓴 메모',
    metrics: '비식별 품질 지표 보내기',
    importAsk: '지금 적은 목표와 오늘 기록을 이 계정으로 가져올까요?',
    importYes: '가져오기',
    importKeep: '그대로 두고 새로 시작',
    importWipe: '익명 기록 지우고 시작',
    logoutWipe: '이 기기 기록 함께 지우기',
    wipeAsk: '저장된 목표와 오늘 기록을 모두 지울까요?',
    noLocks: '이 브라우저에서는 탭을 닫으면 기록이 지워지는 임시 모드로만 동작합니다.',
    refineLogin: '문장 다듬기는 SYNK 계정으로 로그인하면 쓸 수 있습니다.',
    copiedForThink: '정리할 내용을 복사했습니다. Think에서 바로 붙여 넣어 주세요.',
  },
  notices: {
    record: '원문 전체는 저장하지 않으며, 제목과 출처와 짧은 핵심 사실 요약만 남깁니다. 웹은 탭을 닫거나 이동하면 기록이 지워지며 원하시면 개인 기기에 남기기를 켤 수 있습니다.',
    linkWeb: '링크는 제목과 핵심 특징을 뽑는 데만 SYNK 서버를 거치고, 본문은 추출 뒤 바로 지웁니다.',
    linkPc: '링크는 이 PC에서 직접 제목과 핵심 특징만 뽑고 본문은 남기지 않습니다.',
    refine: '남긴 세 건의 제목, 출처, 카드 종류, 목표 이름, 짧은 사실 요약만 외부 AI로 다듬습니다. 민감한 목표나 다른 사람의 글은 보내지 않습니다.',
    caution: '잘 알려진 주소와 비슷하게 생긴 링크입니다. 열기 전에 주소를 확인해 주세요.',
    solioMenu: '쏟아지는 링크 가운데 지금 목표에 필요한 세 건만 남깁니다.',
  },
  errors: {
    NO_GOALS: '목표를 한 줄 이상 적으면 거르기를 시작합니다.',
    TOO_MANY_GOALS: '목표는 세 개까지 둘 수 있습니다.',
    TOO_MANY_ITEMS: '한 번에 50건까지 넣을 수 있습니다.',
    DAILY_LIMIT: '오늘은 100건까지 넣을 수 있습니다. 나머지는 내일 넣어 주세요.',
    URL_BLOCKED: '안전하지 않거나 개인정보가 든 링크라 열지 않았습니다.',
    URL_UNREADABLE: '이 링크는 읽지 못했습니다. 본문을 붙여 넣으면 다시 거릅니다.',
    FETCH_RATE_LIMIT_MINUTE: '링크를 한꺼번에 많이 읽어 잠시 뒤 자동으로 이어서 읽습니다.',
    FETCH_RATE_LIMIT_DAILY: '오늘 링크 읽기 한도에 닿았습니다. 내일 이어서 넣거나 본문을 붙여 넣어 주세요.',
    BUDGET_DAILY_LIMIT: '오늘 다듬기 한도를 다 써서 기본 문장으로 정리했습니다.',
    BUDGET_MONTHLY_LIMIT: '이번 달 다듬기 한도를 다 써서 기본 문장으로 정리했습니다.',
    BUDGET_GLOBAL_LIMIT: '오늘 서비스 전체 다듬기 한도에 닿아 기본 문장으로 정리했습니다.',
    BUDGET_AUDIO_LIMIT: '오늘 오디오 브리핑 한도에 닿아 텍스트 대본으로 보여 드립니다.',
    SENSITIVE_BLOCKED: '민감한 목표나 다른 사람의 글이 든 카드는 이 기기 안에서만 정리합니다.',
    EGRESS_BLOCKED: '개인정보나 외부 전송이 제한된 내용이라 이 기기 안에서만 처리합니다.',
    RELAY_ROUTE: '아직 연결되지 않은 작업 경로입니다. 할 일 문장을 복사해 사용해 주세요.',
    STORAGE_LOCKED: '저장된 기록을 읽지 못해 지금은 보기만 할 수 있습니다. 기록 모두 지우기로 새로 시작할 수 있습니다.',
    AUTH_CHANGED: '로그인 계정이 바뀌어 Filter 창을 닫았습니다.',
    ACCOUNT_SWITCHING: '계정을 바꾸는 중입니다. 잠시 뒤 다시 눌러 주세요.',
    RELAY_EXPIRED: '보낸 지 10분이 지나 내용이 지워졌습니다. 다시 보내 주세요.',
    VALUE: '입력 형식을 확인한 뒤 다시 시도해 주세요.',
  },
});

/** 막음 9종 사유 코드 (decision: blocked) */
export const BLOCKED_REASONS = Object.freeze(['scheme_blocked', 'port_blocked', 'private_network', 'credentials_in_url', 'nonstandard_ip', 'url_pii_or_token', 'one_shot_action_url', 'redirect_blocked', 'phishing_listed']);
/** 읽지 못함 5종 사유 코드 (decision: unreadable) */
export const UNREADABLE_REASONS = Object.freeze(['fetch_failed', 'fetch_timeout', 'rate_limited', 'empty_text', 'too_large']);
/** 서버 errorCode → reasonCode 1:1 닫힌 매핑 */
export const ERROR_TO_REASON = Object.freeze({
  URL_BLOCKED_SCHEME: 'scheme_blocked',
  URL_BLOCKED_PORT: 'port_blocked',
  URL_BLOCKED_PRIVATE: 'private_network',
  URL_BLOCKED_CREDENTIALS: 'credentials_in_url',
  URL_BLOCKED_IP: 'nonstandard_ip',
  URL_BLOCKED_PII: 'url_pii_or_token',
  URL_BLOCKED_ACTION: 'one_shot_action_url',
  URL_BLOCKED_REDIRECT: 'redirect_blocked',
  URL_BLOCKED_PHISHING: 'phishing_listed',
  FETCH_FAILED: 'fetch_failed',
  TIMEOUT: 'fetch_timeout',
  RATE_LIMIT: 'rate_limited',
  EMPTY_TEXT: 'empty_text',
  TOO_LARGE: 'too_large',
});
export const REASON_TO_ERROR = Object.freeze(Object.fromEntries(Object.entries(ERROR_TO_REASON).map(([k, v]) => [v, k])));

/** 묶음 고정 순서 (버림함 1~5, 따로 2) */
export const DRAWER_ORDER = Object.freeze(['over_cap', 'off_goal', 'duplicate', 'promo_lowq', 'user_discard', 'unreadable', 'blocked']);

/** {이름} 자리 채우기. 값은 문자열로 바꿔 넣고, 모르는 자리는 그대로 둔다. */
export function fill(template, values = {}) {
  return String(template).replace(/\{([^{}]+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(values, k) ? String(values[k]) : m));
}

/** 사유 코드 → 이유 한 줄 */
export function reasonLine(reasonCode, values = {}) {
  const t = FILTER_COPY.reasons[reasonCode];
  return t ? fill(t, values) : FILTER_COPY.errors.VALUE;
}

/** 오류 코드 → 사람 한국어 안내 */
export function errorLine(code) {
  return FILTER_COPY.errors[code] || FILTER_COPY.errors.VALUE;
}

/** 금지 기호와 AI 상투구 (문구 규칙 검사용 닫힌 목록) */
export const FORBIDDEN_MARKS = Object.freeze(['·', '—', '/', '!']);
export const AI_CLICHES = Object.freeze(['혁신적인', '획기적인', '혁명적인', '시너지', '게임 체인저', '패러다임의 전환', '새로운 지평', '여정', '살펴보겠습니다', '알아보겠습니다', '결론적으로', '요약하자면', '종합하면', '궁극적으로', '중요합니다', '할 수 있을 것으로 보입니다', '좋은 질문입니다', '다양한 ', '한 단계 더 나아가', '라고 할 수 있습니다']);

/** 문구 규칙 위반 목록(가운뎃점, 줄표, 빗금, 느낌표, AI 상투구). 빈 배열이면 통과. */
export function copyViolations(text) {
  const s = String(text ?? '');
  const out = [];
  for (const m of FORBIDDEN_MARKS) if (s.includes(m)) out.push(m);
  for (const c of AI_CLICHES) if (s.includes(c)) out.push(c);
  return out;
}
