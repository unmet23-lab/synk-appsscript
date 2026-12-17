/* 솔리오 「내 모티프」 창(renderer/solio-motif-view.mjs)의 순수 화면 모델. DOM이 없다.
   화면 문구에는 가운뎃점, 줄표, 「Claude Code」, 억지 순우리말, 과잉 해요체를 쓰지 않는다. */

export const MOTIF_TABS = Object.freeze([
  Object.freeze({ key: 'persona', label: '성격과 카테고리' }),
  Object.freeze({ key: 'guide', label: '나 설명서' }),
  Object.freeze({ key: 'connect', label: 'AI 연결' }),
  Object.freeze({ key: 'catalyst', label: '제안과 초안' }),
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
  // 2단계 서버 동기화, 암호화, 원격 연결 오류(설계서 2-3절 CA17 오류 매핑)
  LOGIN: '로그인 후 사용할 수 있습니다.',
  ACCOUNT_CHANGED: '계정이 바뀌어 작업을 중단했습니다. 다시 열어 주세요.',
  COMPANY_ACCESS_REVOKED: '회사 칸 접근 권한이 없어져 회사 칸 동기화를 멈췄습니다.',
  WIPE_EPOCH_STALE: '다른 기기에서 기억을 통째 삭제해 이 기기 기억을 새로 맞춰야 합니다. 지금 동기화를 다시 눌러 주세요.',
  SYNC_CONFLICT: '다른 기기의 변경과 겹쳤습니다. 지금 동기화를 다시 눌러 주세요.',
  CONFIRM_SEQ_STALE: '다른 기기에서 먼저 확인한 변화가 있습니다. 최신 상태를 불러온 뒤 다시 확인해 주세요.',
  CONFIRM_SEQ_CONFLICT: '다른 기기와 확인 순서가 겹쳤습니다. 최신 상태를 불러온 뒤 다시 확인해 주세요.',
  E2E_SEALED_LOCAL_ONLY: '종단간 암호화가 켜져 있어 웹 원격 MCP를 사용할 수 없습니다.',
  E2E_MODE_LOCKED: '서버 기억이 종단간 암호화로 잠겨 있습니다. 먼저 복구 암호로 잠금을 해제하거나 종단간 암호화를 꺼 주세요.',
  E2E_PASSPHRASE_REQUIRED: '이 기기에서 종단간 암호화 기억을 이어 쓰려면 복구 암호로 잠금을 해제해 주세요.',
  E2E_PASSPHRASE_TOO_SHORT: '복구 암호 12자 이상을 입력해 주세요.',
  E2E_PASSPHRASE_TOO_LONG: '복구 암호는 512자 이하로 입력해 주세요.',
  E2E_PASSPHRASE_MISMATCH: '복구 암호가 서로 다릅니다. 다시 입력해 주세요.',
  E2E_PASSPHRASE_INVALID: '복구 암호가 맞지 않습니다. 다시 입력해 주세요.',
  E2E_NOT_ENABLED: '서버에 종단간 암호화로 잠긴 기억이 없습니다.',
  SYNC_REQUIRED: '먼저 서버 동기화를 켜고 한 번 동기화하면 원격 연결 정보를 발급할 수 있습니다.',
  SENSITIVE_RAW_BLOCKED_T1: '건강이나 질병 같은 민감한 상세 내용은 저장하거나 동기화할 수 없습니다.',
  PAYLOAD_TOO_LARGE: '동기화할 기억이 너무 커서 보내지 못했습니다. 오래된 기억을 정리한 뒤 다시 시도해 주세요.',
  SECURE_STORAGE_UNAVAILABLE: '이 기기의 보안 저장소를 쓸 수 없어 암호화 기능을 켤 수 없습니다.',
  MOTIF_LOCKED: '통째 삭제 유예나 연령 보호 상태라 원격 연결을 사용할 수 없습니다.',
  TEMPORARY_UNAVAILABLE: '서버가 잠시 점검 중입니다. 잠시 후 다시 시도해 주세요.',
  RATE_LIMITED: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
  NETWORK: '서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.',
  // 3단계 5단계 선제적 촉매(제안과 초안 탭) 오류
  DRAFT_TOO_LONG: '초안은 4,000자 이하로 입력해 주세요.',
  PROPOSAL_NOT_FOUND: '선택한 제안을 찾을 수 없습니다.',
  HUMAN_CONFIRM_REQUIRED: '직접 확인한 뒤 실제 사용을 표시해 주세요.',
  BRANCH_NOT_FOUND: '선택한 갈래를 찾을 수 없습니다. 다른 갈래를 골라 주세요.',
  DRAFT_ALREADY_USED: '이미 실제 사용을 표시한 초안입니다.',
  DRAFT_GENERATION_FAILED: '제안은 받아 두었지만 초안을 만들지 못했습니다. 잠시 후 다시 눌러 주세요.',
  INTENT_NOT_ALLOWED: '회사 칸에서는 업무와 글쓰기, 학습 제안만 쓸 수 있습니다.',
});

// 설계서 3단계 5-1절 확정 문구표(원문 고정, 한 글자도 바꾸지 않는다)
export const MOTIF_PHASE3_TEXT = Object.freeze({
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

export const MOTIF_CATALYST_DRAFT_MAX = 4000;
const CATALYST_ACTIVE_STATUSES = new Set(['proposed', 'accepted', 'drafted']);

// 촉매 동작 실패 문구: 보호 잠금은 이 탭의 확정 문구로 보이고, 나머지는 공통 오류 문구를 쓴다
export function motifCatalystSay(result) {
  if (result?.code === 'MOTIF_LOCKED' || result?.code === 'WIPE_PENDING' || result?.code === 'UNDER_14_QUARANTINED') {
    return MOTIF_PHASE3_TEXT.catalystGuarded;
  }
  return motifCodeSay(result);
}

/**
 * 「제안과 초안」 탭 순수 장면. 보호 잠금, 주간 상한 두 갈래, 빈 상태, 활성 제안, 고른 갈래, 활성 초안, 사람 직접 확인 고지를 계산한다.
 * st: { catalystBranch: { [proposalId]: branchId }, catalystEdits: { [draftId]: text }, busy }
 */
export function buildCatalystScene(snapshot, st = {}) {
  const T = MOTIF_PHASE3_TEXT;
  const snap = snapshot && typeof snapshot === 'object' && snapshot.ok !== false ? snapshot : null;
  const cat = snap?.catalyst && typeof snap.catalyst === 'object' ? snap.catalyst : null;
  const guarded = !!(snap && (snap.pending_wipe || snap.access_quarantined || snap.storage_frozen_under_14 || snap.pending_under_14_confirm));
  const rawProposals = Array.isArray(cat?.proposals) ? cat.proposals : [];
  const rawDrafts = Array.isArray(cat?.active_drafts) ? cat.active_drafts : [];
  const active = guarded
    ? []
    : rawProposals.filter(p => p && typeof p.proposal_id === 'string' && CATALYST_ACTIVE_STATUSES.has(p.status));
  const capReached = cat?.weekly_cap_reached === true;
  const weeklyCapWithItems = !guarded && capReached && active.length > 0;
  const weeklyCapEmpty = !guarded && capReached && active.length === 0;
  const empty = !guarded && !capReached && active.length === 0;
  const bannerKey = guarded ? 'catalystGuarded'
    : weeklyCapWithItems ? 'catalystWeeklyCap'
      : weeklyCapEmpty ? 'catalystWeeklyCapEmpty'
        : empty ? 'catalystEmpty'
          : null;
  const branchPick = st && typeof st.catalystBranch === 'object' && st.catalystBranch ? st.catalystBranch : {};
  const edits = st && typeof st.catalystEdits === 'object' && st.catalystEdits ? st.catalystEdits : {};
  const busy = st?.busy === true;

  const proposals = active.map(p => {
    const branches = (Array.isArray(p.branches) ? p.branches : [])
      .filter(b => b && typeof b.branch_id === 'string')
      .slice(0, 3);
    const has = id => typeof id === 'string' && branches.some(b => b.branch_id === id);
    // 같은 제안의 가장 최근 미사용 초안
    const draftRaw = [...rawDrafts].reverse().find(d => d && d.proposal_id === p.proposal_id && !d.used && typeof d.draft_id === 'string') || null;
    const selectedBranchId = has(branchPick[p.proposal_id]) ? branchPick[p.proposal_id]
      : has(draftRaw?.branch_id) ? draftRaw.branch_id
        : has(p.accepted_branch_id) ? p.accepted_branch_id
          : (branches[0]?.branch_id || null);
    const minutes = Number(p.estimated_time_min);
    const costNote = motifCleanText(p.estimated_cost_note || '');
    const metaLine = [Number.isFinite(minutes) && minutes > 0 ? `${minutes}분 안팎` : '', costNote].filter(Boolean).join(', ');
    let draft = null;
    if (draftRaw) {
      const serverText = typeof draftRaw.text === 'string' ? draftRaw.text : '';
      const text = typeof edits[draftRaw.draft_id] === 'string' ? edits[draftRaw.draft_id] : serverText;
      const charCount = [...text].length;
      const editsList = Array.isArray(draftRaw.edits) ? draftRaw.edits : [];
      const last = editsList[editsList.length - 1];
      draft = {
        draftId: draftRaw.draft_id,
        branchId: typeof draftRaw.branch_id === 'string' ? draftRaw.branch_id : null,
        title: motifCleanText(draftRaw.title || p.title || ''),
        text,
        charCount,
        maxChars: MOTIF_CATALYST_DRAFT_MAX,
        tooLong: charCount > MOTIF_CATALYST_DRAFT_MAX,
        dirty: text !== serverText,
        editCount: editsList.length,
        lastEditRatio: last && Number.isFinite(Number(last.edit_ratio)) ? Number(last.edit_ratio) : null,
        countLine: `${charCount.toLocaleString('en-US')} / 4,000자`,
        // 입력 중에는 다시 그리지 않으므로(커서 보존) 단추는 바쁨 여부로만 막고, 길이 초과는 누를 때 다시 확인한다
        canSave: !busy,
        canCopy: !busy,
        canMarkUsed: !busy,
      };
    }
    return {
      proposalId: p.proposal_id,
      templateId: p.template_id || null,
      status: p.status,
      title: motifCleanText(p.title || ''),
      reasonLine: motifCleanText(p.reason_line || ''),
      metaLine,
      doneCriteria: motifCleanText(p.done_criteria || ''),
      branches: branches.map(b => ({
        branchId: b.branch_id,
        label: motifCleanText(b.label || ''),
        summary: motifCleanText(b.summary || ''),
        steps: (Array.isArray(b.steps) ? b.steps : []).filter(x => typeof x === 'string').map(motifCleanText),
        selected: b.branch_id === selectedBranchId,
        hasDraft: !!draftRaw && draftRaw.branch_id === b.branch_id,
      })),
      selectedBranchId,
      canAccept: !busy && !!selectedBranchId && !(draftRaw && draftRaw.branch_id === selectedBranchId),
      canDismiss: !busy,
      draft,
    };
  });

  return {
    heading: T.catalystHeading,
    note: T.catalystNote,
    refreshLabel: T.catalystRefreshBtn,
    canRefresh: !!snap && !guarded && !capReached && !busy,
    guarded,
    weeklyCapReached: capReached,
    weeklyCapWithItems,
    weeklyCapEmpty,
    empty,
    bannerKey,
    bannerText: bannerKey ? T[bannerKey] : '',
    bannerWarn: guarded,
    mapPrompt: T.catalystMapPrompt,
    proposals,
    // 사람 직접 확인 고지: 초안이 하나라도 보이면 초안 아래 1줄로 고정 표시한다
    humanNotice: T.catalystHumanNotice,
    showHumanNotice: proposals.some(p => p.draft),
    labels: {
      reason: T.catalystReasonLabel,
      meta: T.catalystMetaLabel,
      done: T.catalystDoneLabel,
      accept: T.catalystAcceptBtn,
      dismiss: T.catalystDismissBtn,
      draftHeading: T.catalystDraftHeading,
      saveEdit: T.catalystSaveEditBtn,
      copyDraft: T.catalystCopyDraftBtn,
      markUsed: T.catalystMarkUsedBtn,
    },
  };
}

// 설계서 6절 네온 확정 문구표(원문 고정, 한 글자도 바꾸지 않는다)
export const MOTIF_PHASE2_TEXT = Object.freeze({
  syncHeading: '서버 동기화와 암호화',
  syncNote: '다른 기기에서도 같은 모티프를 이어 쓰고, 이 기기의 기억을 안전하게 잠급니다.',
  syncToggle: '서버 동기화 켜기',
  syncNowBtn: '지금 동기화',
  syncSynced: '동기화 완료',
  syncSyncing: '동기화 중',
  syncDirty: '동기화 대기 중',
  syncOff: '동기화 꺼짐',
  syncError: '동기화 오류',
  encOsSolo: '기기 암호화 단독 잠금',
  encOsDelegated: '기기 암호화 잠금 (연결된 로컬 AI에 복호화 열쇠 위임)',
  encE2e: '종단간 암호화 동기화',
  encBasic: '로컬 기본 보호',
  rotateKeyBtn: '암호화 키 다시 발급',
  e2eEnableBtn: '종단간 암호화 켜기',
  e2eDisableBtn: '종단간 암호화 끄기',
  e2eUnlockBtn: '복구 암호로 잠금 해제',
  e2ePlaceholder: '복구 암호 12자 이상을 입력해 주세요',
  e2eNotice: '종단간 암호화를 켜면 서버에서도 기억 내용을 읽지 못하며, 웹 원격 MCP 연결은 자동으로 꺼집니다.',
  remoteMcpHeading: '웹 AI 원격 MCP 연결',
  remoteMcpNote: 'Gemini 웹 커넥터 같은 원격 AI에 아래 주소와 OAuth 클라이언트 정보를 한 번 등록하면 바로 연결됩니다.',
  remoteDestGemini: 'Gemini 웹',
  remoteDestClaude: 'Claude 웹',
  remoteDestMobile: '모바일 웹',
  remoteDestCustom: '직접 연결',
  remoteDestConsent: '이 원격 AI에 관계와 가치관 전달 허용',
  remoteIssueBtn: '원격 연결 정보 발급',
  remoteCopyUrlBtn: '서버 주소 복사',
  remoteCopyIdBtn: '클라이언트 ID 복사',
  remoteCopySecretBtn: '시크릿 복사',
  remoteRevokeBtn: '원격 연결 끄기',
  remoteE2eOff: '종단간 암호화가 켜져 있어 웹 원격 MCP를 사용할 수 없습니다.',
  remoteNeedSync: '먼저 서버 동기화를 켜고 한 번 동기화하면 원격 연결 정보를 발급할 수 있습니다.',
  runtimeBundled: '실행 환경: 솔리오 내장 Node 런타임 사용 중',
  runtimeSystem: '실행 환경: 이 PC의 Node.js 사용 중',
  runtimeDev: '실행 환경: 개발용 Electron 런타임 사용 중',
  runtimeMissing: '실행 환경: Node.js가 없어 브리프 카드 복사를 안내합니다.',
});

export const MOTIF_REMOTE_DESTS = Object.freeze([
  Object.freeze({ id: 'gemini_web', label: MOTIF_PHASE2_TEXT.remoteDestGemini }),
  Object.freeze({ id: 'claude_web', label: MOTIF_PHASE2_TEXT.remoteDestClaude }),
  Object.freeze({ id: 'mobile_web', label: MOTIF_PHASE2_TEXT.remoteDestMobile }),
  Object.freeze({ id: 'custom', label: MOTIF_PHASE2_TEXT.remoteDestCustom }),
]);

const REMOTE_DEST_KEY_RE = /^remote_mcp:(?:gemini_web|claude_web|mobile_web|custom:[A-Za-z0-9_-]{4,64})$/;
// 복구 암호 길이(설계서 3절 5항: NFC 정규화 뒤 코드 포인트 기준 12자 이상 512자 이하).
// 본체(암호화 모듈과 preload)도 똑같은 규칙으로 다시 검사한다.
export const MOTIF_E2E_MIN_PASSPHRASE = 12;
export const MOTIF_E2E_MAX_PASSPHRASE = 512;

// 통과면 null, 아니면 오류 코드(E2E_PASSPHRASE_TOO_SHORT 또는 E2E_PASSPHRASE_TOO_LONG)
export function motifPassphraseIssue(passphrase) {
  if (typeof passphrase !== 'string') return 'E2E_PASSPHRASE_TOO_SHORT';
  const norm = passphrase.normalize('NFC');
  const cpLen = [...norm].length;
  if (cpLen < MOTIF_E2E_MIN_PASSPHRASE) return 'E2E_PASSPHRASE_TOO_SHORT';
  if (cpLen > MOTIF_E2E_MAX_PASSPHRASE) return 'E2E_PASSPHRASE_TOO_LONG';
  return null;
}

export function motifPassphraseOk(passphrase) {
  return motifPassphraseIssue(passphrase) === null;
}

export function motifRuntimeLabel(runtimeStatus) {
  const source = runtimeStatus && typeof runtimeStatus === 'object' ? runtimeStatus.source : null;
  if (source === 'bundled') return MOTIF_PHASE2_TEXT.runtimeBundled;
  if (source === 'system' || source === 'injected') return MOTIF_PHASE2_TEXT.runtimeSystem;
  if (source === 'electron_dev') return MOTIF_PHASE2_TEXT.runtimeDev;
  if (source === 'missing') return MOTIF_PHASE2_TEXT.runtimeMissing;
  return '';
}

export function buildMotifSyncView(snap, { syncing = false } = {}) {
  const s = snap?.sync_state;
  if (!s || typeof s !== 'object') return null;
  const T = MOTIF_PHASE2_TEXT;
  const enabled = s.enabled === true;
  const raw = syncing ? 'syncing' : enabled ? String(s.status || 'dirty') : 'off';
  const state = raw === 'synced' ? 'synced'
    : raw === 'syncing' ? 'syncing'
      : raw === 'off' ? 'off'
        : raw === 'error' || raw === 'e2e_passphrase_required' ? 'error'
          : 'dirty';
  const statusText = { synced: T.syncSynced, syncing: T.syncSyncing, dirty: T.syncDirty, off: T.syncOff, error: T.syncError }[state];
  const errCode = raw === 'e2e_passphrase_required' ? 'E2E_PASSPHRASE_REQUIRED' : state === 'error' ? s.last_error : null;
  const errorText = errCode
    ? (MOTIF_CODE_TEXT[errCode] || '동기화를 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.')
    : (state === 'error' ? '동기화를 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.' : '');
  const blocked = !!(snap.pending_wipe || snap.storage_frozen_under_14 || snap.access_quarantined);
  return {
    heading: T.syncHeading,
    note: T.syncNote,
    // 확정 문구(syncToggle)는 그대로 두고, 켜진 상태에서는 상태를 말하는 문구로 보인다
    toggleLabel: enabled ? '서버 동기화 켜짐' : T.syncToggle,
    nowLabel: T.syncNowBtn,
    enabled,
    state,
    statusText,
    errorText,
    canToggle: !syncing,
    canSyncNow: enabled && !syncing && !blocked && raw !== 'e2e_passphrase_required',
  };
}

export function buildMotifEncryptionView(snap) {
  const e = snap?.encryption;
  if (!e || typeof e !== 'object') return null;
  const T = MOTIF_PHASE2_TEXT;
  const status = ['os_solo', 'os_delegated', 'e2e', 'basic'].includes(e.status) ? e.status : 'basic';
  const statusText = { os_solo: T.encOsSolo, os_delegated: T.encOsDelegated, e2e: T.encE2e, basic: T.encBasic }[status];
  const e2eEnabled = e.e2e_enabled === true;
  const e2eLocked = e.e2e_locked === true || snap?.sync_state?.status === 'e2e_passphrase_required';
  const encryptionOn = status !== 'basic';
  // 기기 암호화 상태와 종단간 상태가 함께 켜져 있으면 두 줄로 모두 정직하게 보인다
  const lines = [statusText];
  if (e2eEnabled && status !== 'e2e') lines.push(T.encE2e);
  const mode = e2eLocked ? 'unlock' : e2eEnabled ? 'disable' : 'enable';
  return {
    status,
    statusText,
    lines,
    encryptionOn,
    e2eEnabled,
    e2eLocked,
    mode,
    rotateLabel: T.rotateKeyBtn,
    canRotate: encryptionOn && !snap?.pending_wipe,
    passPlaceholder: T.e2ePlaceholder,
    showPassInput: mode !== 'disable',
    actionLabel: mode === 'unlock' ? T.e2eUnlockBtn : mode === 'disable' ? T.e2eDisableBtn : T.e2eEnableBtn,
    actionKey: mode === 'unlock' ? 'e2e-unlock' : mode === 'disable' ? 'e2e-disable' : 'e2e-enable',
    canAct: encryptionOn && !snap?.pending_wipe,
    notice: mode === 'enable' ? T.e2eNotice : '',
  };
}

export function motifRemoteDestLabel(label) {
  return MOTIF_REMOTE_DESTS.find(d => d.id === label)?.label || MOTIF_PHASE2_TEXT.remoteDestCustom;
}

// CA4/GA8: 목적지별 민감 동의는 개인 칸 + 성인 + 민감 파생 동의가 모두 켜졌을 때만 고를 수 있다
export function motifCanDestConsent(snap) {
  return !!snap && snap.compartment_id !== 'company' && snap.age_status === 'adult' && !snap.minor_relocked && snap.sensitive_derived_consent === true;
}

// P2-2: 1회성 원격 시크릿의 생존 판정은 이 함수 하나로만 한다(화면 묶음과 view의 시크릿 소거가 같은 기준을 쓴다)
export function isMotifIssuedCredAlive(snap, issued) {
  if (!snap || typeof snap !== 'object' || !issued || typeof issued !== 'object') return false;
  const r = snap.remote_mcp;
  if (!r || typeof r !== 'object' || r.available !== true || !Array.isArray(r.items)) return false;
  if (snap.pending_wipe || snap.storage_frozen_under_14 || snap.access_quarantined) return false;
  const compId = snap.compartment_id === 'company' ? 'company' : 'personal';
  if (issued.compartmentId !== compId) return false;
  if (typeof issued.tokenId !== 'string' || issued.tokenId.length === 0) return false;
  return r.items.some(it => it && typeof it.tokenId === 'string' && it.tokenId === issued.tokenId);
}

export function buildMotifRemoteMcpView(snap, { dest = 'gemini_web', issued = null } = {}) {
  const r = snap?.remote_mcp;
  if (!r || typeof r !== 'object') return null;
  const T = MOTIF_PHASE2_TEXT;
  const selected = MOTIF_REMOTE_DESTS.some(d => d.id === dest) ? dest : 'gemini_web';
  const blockedReason = r.available === true
    ? null
    : (r.blocked_reason === 'e2e' ? 'e2e' : r.blocked_reason === 'locked' ? 'locked' : 'sync_required');
  const blockedText = blockedReason === 'e2e'
    ? T.remoteE2eOff
    : blockedReason === 'locked'
      ? MOTIF_CODE_TEXT.MOTIF_LOCKED
      : blockedReason === 'sync_required'
        ? T.remoteNeedSync
        : '';
  const consentAllowed = motifCanDestConsent(snap);
  const rawItems = Array.isArray(r.items) ? r.items : [];
  const items = rawItems
    .filter(it => it && typeof it.tokenId === 'string')
    .map(it => {
      const destinationKey = typeof it.destinationKey === 'string' && REMOTE_DEST_KEY_RE.test(it.destinationKey) ? it.destinationKey : null;
      return {
        tokenId: it.tokenId,
        label: motifRemoteDestLabel(it.label),
        clientId: typeof it.clientId === 'string' ? it.clientId : '',
        destinationKey,
        consented: !!destinationKey && snap?.destination_sensitive_consents?.[destinationKey]?.consented === true,
        consentEnabled: consentAllowed && !!destinationKey,
      };
    });
  const locked = !!(snap.pending_wipe || snap.storage_frozen_under_14 || snap.access_quarantined);
  const issuedAlive = isMotifIssuedCredAlive(snap, issued);
  const issuedView = issuedAlive
    ? {
      tokenId: issued.tokenId,
      label: motifRemoteDestLabel(issued.label),
      mcpUrl: typeof issued.mcpUrl === 'string' ? issued.mcpUrl : '',
      clientId: typeof issued.clientId === 'string' ? issued.clientId : '',
      hasSecret: issued.hasSecret === true,
    }
    : null;
  const canIssue = blockedReason === null && !locked && items.length < 5;
  return {
    heading: T.remoteMcpHeading,
    note: T.remoteMcpNote,
    destinations: MOTIF_REMOTE_DESTS.map(d => ({ ...d, active: d.id === selected })),
    selectedDest: selected,
    available: blockedReason === null,
    blockedText,
    canIssue,
    items,
    consentLabel: T.remoteDestConsent,
    issued: issuedView,
    // F5: 5개를 채워 발급이 막히면 이유를 한 줄로 알린다
    limitText: !canIssue && items.length >= 5 ? '원격 연결은 최대 5개까지 발급할 수 있습니다.' : '',
    labels: {
      issue: T.remoteIssueBtn,
      copyUrl: T.remoteCopyUrlBtn,
      copyId: T.remoteCopyIdBtn,
      copySecret: T.remoteCopySecretBtn,
      revoke: T.remoteRevokeBtn,
    },
  };
}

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
    connectedCount,
    rotateConfirmOpen: uiState.rotateConfirmOpen === true,
    // 2단계: 순수 파생 모델(설계서 6절 확정 문구표). 원격 시크릿과 복구 암호 평문은 장면에 넣지 않는다.
    syncView: buildMotifSyncView(snap, { syncing: uiState.syncing === true }),
    encryptionView: buildMotifEncryptionView(snap),
    runtimeLabel: motifRuntimeLabel(snap?.runtime_status),
    remoteMcpView: buildMotifRemoteMcpView(snap, { dest: uiState.remoteDest, issued: uiState.remoteIssued }),
    // 3단계: 제안과 초안 탭(설계서 5-1절 확정 문구표)
    catalystView: tab === 'catalyst' ? buildCatalystScene(snap, uiState) : null,
  };
}
