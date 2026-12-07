/* 솔리오 「내 모티프」 창(renderer/solio-motif-view.mjs)의 순수 화면 모델. DOM이 없다.
   화면 문구에는 가운뎃점, 줄표, 「Claude Code」, 억지 순우리말, 과잉 해요체를 쓰지 않는다. */

export const MOTIF_TABS = Object.freeze([
  Object.freeze({ key: 'persona', label: '성격과 카테고리' }),
  Object.freeze({ key: 'guide', label: '나 설명서' }),
  Object.freeze({ key: 'connect', label: 'AI 연결' }),
]);

export const MOTIF_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'work_chief', label: '사업과 업무 참모', desc: '핵심 요약과 직선적인 피드백으로 실무와 결정을 돕습니다.', companyAllowed: true }),
  Object.freeze({ id: 'routine_coach', label: '헬스 트레이너 루틴 코치', desc: '활력 있는 실행 자극으로 운동과 습관, 자기관리를 챙깁니다.', companyAllowed: false }),
  Object.freeze({ id: 'warm_companion', label: '다정한 일상 말벗', desc: '편안한 공감과 잔잔한 호흡으로 일상과 취향을 함께 나눕니다.', companyAllowed: false }),
  Object.freeze({ id: 'study_pacemaker', label: '공부와 성장 페이스메이커', desc: '차근차근한 격려와 복습 리듬으로 학습 목표를 함께 완주합니다.', companyAllowed: true }),
  Object.freeze({ id: 'creative_mate', label: '아이디어와 창작 메이트', desc: '가벼운 위트와 발상 확장으로 기획과 콘텐츠 작업을 풉니다.', companyAllowed: true }),
  Object.freeze({ id: 'neutral_default', label: '기본 파트너', desc: '치우치지 않은 담백한 기본 톤으로 바로 시작합니다.', companyAllowed: true }),
]);

export const MOTIF_DOMAINS = Object.freeze([
  Object.freeze({ id: 'work', label: '업무' }),
  Object.freeze({ id: 'routine', label: '루틴' }),
  Object.freeze({ id: 'daily_social', label: '일상' }),
  Object.freeze({ id: 'study', label: '학습' }),
  Object.freeze({ id: 'creative', label: '창작' }),
]);

export const MOTIF_AXES = Object.freeze([
  Object.freeze({ key: 'warmth', label: '다정함과 공감', low: '담백', high: '따뜻' }),
  Object.freeze({ key: 'directness_push', label: '직설과 자극', low: '부드럽게', high: '바로 짚기' }),
  Object.freeze({ key: 'energy', label: '에너지와 텐션', low: '차분', high: '활기' }),
  Object.freeze({ key: 'humor', label: '유머와 티키타카', low: '진지', high: '재치' }),
  Object.freeze({ key: 'structure_accountability', label: '구조와 실행 압박', low: '여유', high: '단계 점검' }),
  Object.freeze({ key: 'analytical_depth', label: '논리와 탐구 깊이', low: '핵심만', high: '근거까지' }),
  Object.freeze({ key: 'brevity_density', label: '말 길이와 밀도', low: '풀어서', high: '짧게 압축' }),
]);

export const MOTIF_CORE_FIELDS = Object.freeze([
  Object.freeze({ key: 'answer_length', label: '답변 길이', placeholder: '예: 결론 3줄 요약과 실행 항목 중심' }),
  Object.freeze({ key: 'answer_structure', label: '답변 구조', placeholder: '예: 번호 목록과 표 위주 정리' }),
  Object.freeze({ key: 'conclusion_order', label: '결론 배치', placeholder: '예: 결론부터 첫 문장에 제시' }),
  Object.freeze({ key: 'assertiveness', label: '단정성 수준', placeholder: '예: 근거 있는 추천안 하나를 분명히 제시' }),
  Object.freeze({ key: 'decision_style', label: '의사결정 성향', placeholder: '예: 최악의 손실 방어선부터 먼저 확인' }),
  Object.freeze({ key: 'feedback_style', label: '피드백 방식', placeholder: '예: 돌려 말하지 말고 허점부터 바로 짚기' }),
  Object.freeze({ key: 'recurring_tasks', label: '반복 과업', placeholder: '예: 고객 견적서, 제안서, SNS 공지 작성' }),
  Object.freeze({ key: 'forbid_list', label: '금지선 (외부 비노출)', placeholder: '예: 다루지 않을 주제나 피할 표현' }),
]);

export const MOTIF_GUIDE_DOMAINS = Object.freeze([
  Object.freeze({ id: 'work_finance', label: '업무와 재무', companyAllowed: true, slots: ['industry', 'customer_segment', 'decision_bottleneck', 'deliverable_style', 'priority_rule', 'recurring_work'] }),
  Object.freeze({ id: 'creative_leisure', label: '창작과 기획', companyAllowed: true, slots: ['creative_genre', 'reference_tone', 'stuck_stage', 'audience_feel', 'hook_preference', 'draft_format'] }),
  Object.freeze({ id: 'study', label: '학습', companyAllowed: true, slots: ['target_exam', 'current_level', 'weak_area', 'review_rhythm', 'explanation_style', 'study_window'] }),
  Object.freeze({ id: 'routine_life', label: '루틴과 생활', companyAllowed: false, slots: ['exercise_habit', 'routine_time_window', 'drop_trigger', 'motivation_cue', 'weekly_target', 'safe_movement_boundary'] }),
  Object.freeze({ id: 'daily_taste', label: '일상과 취향', companyAllowed: false, slots: ['daily_interest', 'preferred_chat_time', 'refresh_hobby', 'conversation_pace', 'comfort_topic', 'boundary_note'] }),
  Object.freeze({ id: 'relation_values', label: '관계와 가치관', companyAllowed: false, slots: ['conflict_pace', 'trust_priority', 'communication_boundary', 'support_style', 'value_axis', 'decision_principle'] }),
]);

export const MOTIF_INTENT_LABELS = Object.freeze({
  work_biz: '업무와 창업',
  writing_shortform: '글쓰기와 숏폼',
  study: '학습',
  routine_life: '루틴과 생활',
  relation_philosophy: '관계와 철학',
});

export const MOTIF_OVERLAY_SLOT_LABELS = Object.freeze({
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

export function motifOverlaySlotLabel(slotKey) {
  return MOTIF_OVERLAY_SLOT_LABELS[slotKey] || slotKey;
}

export function motifSlotLabel(slotKey) {
  return MOTIF_CORE_FIELDS.find(f => f.key === slotKey)?.label || MOTIF_OVERLAY_SLOT_LABELS[slotKey] || slotKey;
}

export function motifRoParticle(word) {
  const s = String(word || '').trim();
  if (!s) return '로';
  const code = s.charCodeAt(s.length - 1);
  if (code < 0xac00 || code > 0xd7a3) return '로';
  const jong = (code - 0xac00) % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
}

export const MOTIF_CODE_TEXT = Object.freeze({
  SIGNED_OUT: '로그인 후 사용할 수 있습니다.',
  SIGN_IN_REQUIRED: '로그인 후 사용할 수 있습니다.',
  AUTH_CHANGED: '계정이 바뀌어 작업을 중단했습니다. 다시 열어 주세요.',
  CATEGORY_NOT_ALLOWED: '회사 칸에서는 업무 허용 카테고리만 선택할 수 있습니다.',
  COMPARTMENT_FORBIDDEN: '회사 칸에서는 개인 생활이나 관계 항목을 사용할 수 없습니다.',
  TEXT_TOO_LONG: '직접 정하기는 120자 이하로 입력해 주세요.',
  EMPTY_INPUT: '원하는 파트너 느낌을 한 문장으로 입력해 주세요.',
  INJECTION_BLOCKED: '시스템 규칙을 변경하는 지시는 넣을 수 없습니다.',
  HIGH_RISK_ROLE_BLOCKED: '의료 처방이나 투자 지시 같은 고위험 역할은 설정할 수 없습니다.',
  MINOR_ROMANCE_BLOCKED: '성인 확인 전에는 연애나 애인 역할을 설정할 수 없습니다.',
  CAS_MISMATCH: '이미 확인되거나 변경된 기억이 있어 예전 상태로 되돌릴 수 없습니다. 지금 상태에서 바로 조절해 주세요.',
  OVERLAY_LIMIT_REACHED: '도메인별 맞춤 항목은 최대 6개까지 저장할 수 있습니다.',
  WIPE_PENDING: '통째 삭제 유예 중에는 새 기억을 저장하거나 연결할 수 없습니다.',
  NO_PENDING_WIPE: '진행 중인 통째 삭제 요청이 없습니다.',
  UNDER_14_QUARANTINED: '연령 보호 격리 상태라 기억 저장과 외부 연결이 중단되었습니다.',
  HIGH_RISK_BLOCKED: '안전을 위해 의료 처방이나 투자 지시 같은 고위험 내용은 저장할 수 없습니다.',
  ADULT_VERIFICATION_REQUIRED: '미성년 보호 재잠금 상태는 본인 인증 소명 전까지 성인으로 변경할 수 없습니다.',
  NO_PENDING_CONFIRM: '진행 중인 연령 보호 확인 요청이 없습니다.',
  SERVER_SCRIPT_MISSING: '설치판의 로컬 연결 서버 파일을 찾지 못했습니다. 브리프 카드 복사를 이용해 주세요.',
  CONCURRENT_MODIFICATION: '외부 AI 앱이 설정 파일을 동시에 수정 중입니다. 잠시 후 다시 눌러 주세요.',
  NODE_MISSING: 'Node.js 실행 파일을 찾지 못했습니다. Node.js를 설치한 뒤 다시 연결해 주세요.',
  SYMLINK_FORBIDDEN: '심볼릭 링크가 연결된 설정 파일에는 안전을 위해 쓰지 않습니다.',
  EXPLICIT_REQUEST_REQUIRED: '반말 전환은 본인의 명시적 확인이 필요합니다.',
  VALUE: '입력 값을 다시 확인해 주세요.',
  NOT_AVAILABLE: '지금 이 기능을 불러올 수 없습니다.',
});

export function motifCleanText(value) {
  return String(value ?? '')
    .replace(/Claude\s*Code/gi, 'AI')
    .replace(/\s*[·—]\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function motifCodeSay(result) {
  if (!result) return '응답을 받지 못했습니다.';
  if (typeof result.message === 'string' && result.message.trim()) return motifCleanText(result.message);
  return MOTIF_CODE_TEXT[result.code] || '요청을 처리하지 못했습니다. 다시 시도해 주세요.';
}

export function motifSettingsRow() {
  return {
    key: 'motif',
    title: '내 모티프',
    note: '성격 카테고리, 나 설명서, AI 원클릭 연결을 관리합니다.',
    action: { act: 'motif-open', label: '열기' },
  };
}

export function motifCategoryLabel(categoryId) {
  if (categoryId === 'neutral_default') return '기본 파트너';
  return MOTIF_CATEGORIES.find(c => c.id === categoryId)?.label || '기본 파트너';
}

export function buildMotifScene(uiState = {}) {
  const snap = uiState.snapshot && uiState.snapshot.ok ? uiState.snapshot : null;
  const tab = MOTIF_TABS.some(t => t.key === uiState.tab) ? uiState.tab : 'persona';
  const compartmentId = snap?.compartment_id === 'company' ? 'company' : 'personal';
  const domainId = MOTIF_DOMAINS.some(d => d.id === uiState.domainId) ? uiState.domainId : 'work';
  const guideDomain = MOTIF_GUIDE_DOMAINS.some(g => g.id === uiState.guideDomain) ? uiState.guideDomain : 'work_finance';
  const allowedIntents = Array.isArray(snap?.allowed_intents) && snap.allowed_intents.length
    ? snap.allowed_intents
    : (compartmentId === 'company' ? ['work_biz', 'writing_shortform', 'study'] : ['work_biz', 'writing_shortform', 'study', 'routine_life', 'relation_philosophy']);
  const previewIntent = allowedIntents.includes(uiState.previewIntent) ? uiState.previewIntent : allowedIntents[0];

  const categories = MOTIF_CATEGORIES.map(c => ({
    ...c,
    disabled: compartmentId === 'company' && !c.companyAllowed,
    active: snap?.active_category_id === c.id,
  }));

  const eff = snap?.effective_by_domain?.[domainId] || null;
  const axes = MOTIF_AXES.map(ax => {
    const val = eff?.p_long?.[ax.key] ?? 0.5;
    const domainLocked = snap?.locked?.[domainId]?.[ax.key] === true;
    const globalLocked = snap?.locked?.global?.[ax.key] === true;
    return {
      ...ax,
      value: Math.round(val * 100),
      rawValue: val,
      locked: domainLocked || globalLocked,
      lockScope: domainLocked ? domainId : globalLocked ? 'global' : null,
    };
  });

  const guideDomains = MOTIF_GUIDE_DOMAINS.filter(g => compartmentId !== 'company' || g.companyAllowed);
  const activeGuideDomain = guideDomains.some(g => g.id === guideDomain) ? guideDomain : guideDomains[0].id;
  const overlayEntries = Object.values(snap?.domain_overlays?.[activeGuideDomain] || {});
  const hosts = Array.isArray(snap?.hosts) ? snap.hosts : [];
  const connectedCount = hosts.filter(h => h.status === 'connected' || h.status === 'delivered').length;

  return {
    loading: !snap && !uiState.fail,
    busy: uiState.busy === true,
    fail: uiState.fail ? motifCleanText(uiState.fail) : '',
    live: uiState.live ? motifCleanText(uiState.live) : '',
    tab,
    compartmentId,
    compartmentLabel: compartmentId === 'company' ? '팀 공용 회사 칸' : '개인 단독 칸',
    title: '내 모티프',
    // GA14: 내부 기억 판 번호(vN)는 브리프 카드에만 표시하고 창 상단 부제목에서는 생략
    subtitle: snap
      ? `${motifCategoryLabel(snap.active_category_id)} 기준, 연결된 AI ${connectedCount}곳`
      : '성격 카테고리, 나 설명서, AI 원클릭 연결을 한 곳에서 관리합니다.',
    snap,
    categories,
    pendingSwitchCategory: uiState.pendingSwitchCategory || null,
    domainId,
    axes,
    guideDomains,
    activeGuideDomain,
    overlayEntries,
    allowedIntents,
    previewIntent,
    previewResult: uiState.previewResult || null,
    wipeConfirmOpen: uiState.wipeConfirmOpen === true,
    hosts,
  };
}
