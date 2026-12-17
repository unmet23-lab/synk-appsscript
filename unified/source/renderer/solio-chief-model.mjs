/* 솔리오 치프 방의 순수 모델(DOM 없음). 본체 답(snapshot · 각 진입점)을 화면 장면 하나로 바꾼다.
   화면 글은 이 파일의 고정 문구만 쓴다. 본체가 돌려준 오류 코드도 여기서 고정 문장으로 바꾼다(코드 글자는 화면에 내지 않는다).
   금지: 가운뎃점, 줄표, 「Claude Code」, 그리고 CHIEF_BANNED의 낱말들 */

export const CHIEF_BANNED = /[·—–]|Claude\s*Code|지휘|관문|불가역|오케스트레이터|플래너|벤치마크|토큰|모티프|칸/u;

export const CHIEF_TEXT = Object.freeze({
  title: '솔리오 치프',
  lead: '목표 한 줄을 적으면 부서 실무 기능을 묶어 실행하고 결과를 한 장으로 정리합니다.',
  personal: '개인 공간',
  company: '회사 공간',
  areaLabel: '작업 영역',
  goalLabel: '목표',
  goalPlaceholder: '예: 이번 주 경쟁사 가격 변화와 새 공모전을 정리해 줘',
  quickLabel: '빠른 시작',
  makePlan: '계획 만들기',
  planTitle: '실행 계획',
  planLead: '아래 단계로 진행합니다. 되돌릴 수 없는 일은 실행 직전에 한 번 더 확인합니다.',
  runPlan: '이대로 실행',
  cancel: '취소',
  newGoal: '새 목표',
  close: '닫기',
  progressTitle: '진행 중',
  stepsTitle: '진행 단계',
  approvalTitle: '실행 전 확인',
  skip: '이번엔 건너뛰기',
  positiveMail: '지금 메일 보내기',
  positiveFiles: '선택한 파일 정리하기',
  positiveDraft: '초안 만들기',
  mailTo: '받는 사람',
  mailFrom: '보내는 주소',
  mailSubject: '제목',
  mailBody: '본문',
  filesFolder: '폴더',
  filesList: '정리할 파일',
  draftPlace: '만들 곳',
  draftNote: '초안만 만들고 보내거나 정리하지 않습니다.',
  waiting: '기능에 맡겼습니다',
  waitingLead: '맡긴 일은 각 기능의 방에서 이어서 진행됩니다. 결과는 그 방에서 확인해 주세요.',
  handedOff: '기능에 맡김',
  interrupted: '중단됨',
  interruptedLead: '앱이 다시 시작되었거나 로그인이 바뀌어 진행을 멈췄습니다. 새 목표로 다시 시작할 수 있습니다.',
  unknownTitle: '보냈는지 확인하지 못했습니다',
  unknownLead: '보낸편지함에서 직접 확인해 주세요.',
  unknownFilesTitle: '정리했는지 확인하지 못했습니다',
  unknownFilesLead: '대상 폴더에서 직접 확인해 주세요.',
  unknownAnyTitle: '실행 결과를 확인하지 못했습니다',
  unknownAnyLead: '해당 서비스에서 직접 확인해 주세요.',
  dispatchingMail: '보내는 중',
  dispatchingFiles: '정리하는 중',
  dispatchingDraft: '초안 만드는 중',
  acknowledge: '결과 확인 완료',
  completedTitle: '결과 한 장',
  conclusion: '핵심 결론',
  artifacts: '결과물 열기',
  checklist: '다음 할 일',
  adopt: '그대로 쓰기',
  edited: '수정 후 사용',
  adopted: '그대로 쓰는 것으로 기록했습니다.',
  editedDone: '고쳐서 쓰는 것으로 기록했습니다.',
  exportLabel: '성능 측정 초안 저장',
  exported: '성능 측정 초안을 저장했습니다.',
  failedTitle: '일부 단계를 마치지 못했습니다',
  failedLead: '마친 단계의 결과는 그대로 남아 있습니다.',
  cancelledTitle: '취소했습니다',
  acknowledgedTitle: '확인을 마쳤습니다',
  partialArtifacts: '마친 단계의 결과물',
  authTitle: '로그인이 바뀌었습니다',
  authLead: '다른 계정의 기록은 보여 드리지 않습니다. 잠시 뒤 새 계정 기준으로 다시 엽니다.',
  sensitivityDaily: '일상과 취향',
  sensitivityWork: '업무와 강점',
  sensitivityPrivate: '민감 자료',
  thirdParty: '다른 사람의 글 포함',
  caution: '주의 모드로 진행합니다',
  aggregates: '최근 14일',
  wipeOpen: '기록 지우기',
  wipeClose: '접기',
  wipeArea: '이 공간의 기록 지우기',
  wipeAll: '모든 공간의 기록 지우기',
  wipeLead: '솔리오 치프의 실행 기록과 확인 기록만 지웁니다. 원본 업무 파일과 각 부서 기능의 결과물은 지우지 않으니 필요하면 해당 기능 방에서 직접 지워 주세요.',
  wiped: '기록을 지웠습니다.',
  loading: '불러오는 중',
  choiceTitle: '맡을 부서 고르기',
  choiceLead: '이 일을 맡을 수 있는 부서가 여럿입니다. 기능마다 맡길 부서를 고르면 바로 계획을 만듭니다.',
  choiceGroup: '맡길 부서',
});

export const CHIEF_COMPARTMENTS = Object.freeze([
  Object.freeze({ id: 'personal', label: CHIEF_TEXT.personal }),
  Object.freeze({ id: 'company', label: CHIEF_TEXT.company }),
]);
export const CHIEF_QUICK_STARTS = Object.freeze([
  Object.freeze({ id: 'ch-morning-triage', label: '아침 점검' }),
  Object.freeze({ id: 'ch-inquiry-draft', label: '문의 답장 초안' }),
  Object.freeze({ id: 'ch-research-brief', label: '경쟁사와 공모전 조사' }),
  Object.freeze({ id: 'ch-brand-homepage', label: '브랜딩과 홈페이지 초안' }),
  Object.freeze({ id: 'ch-mail-brief', label: '메일 비서' }),
]);
export const CHIEF_SENSITIVITY_LABEL = Object.freeze({ '일상·취향': CHIEF_TEXT.sensitivityDaily, '업무·강점': CHIEF_TEXT.sensitivityWork, '민감': CHIEF_TEXT.sensitivityPrivate });
export const sensitivityLabel = s => CHIEF_SENSITIVITY_LABEL[s] || CHIEF_TEXT.sensitivityPrivate;
export const CHIEF_POSITIVE = Object.freeze({ mail: CHIEF_TEXT.positiveMail, files: CHIEF_TEXT.positiveFiles, draft: CHIEF_TEXT.positiveDraft });
export const positiveLabel = kind => CHIEF_POSITIVE[kind] || CHIEF_TEXT.positiveDraft;

export const CHIEF_STEP_STATUS = Object.freeze({
  planning: '대기', running: '진행 중', dispatching: CHIEF_TEXT.dispatchingMail, awaiting_approval: '확인 필요', submitted: CHIEF_TEXT.handedOff, completed: '완료',
  failed: '실패', skipped: '건너뜀', blocked_dependency: '앞 단계 때문에 멈춤', interrupted: CHIEF_TEXT.interrupted, cancelled: '취소됨',
  outcome_unknown: '결과 미확정', outcome_acknowledged: '확인 완료',
});
export const CHIEF_FEATURE_LABEL = Object.freeze({ competitors: '경쟁사', bizplan: '사업계획서', oss: '오픈소스', 'market-demand': '시장 수요 조사', 'harness-clean': '안 쓰는 코드 정리',
  contests: '공모전 조사관', 'auto-reply': '자동 답장 비서', branding: '브랜딩 시안', homepage: '홈페이지 제작' });

/* 본체 오류 코드 → 고정 안내 문장 */
export const CHIEF_CODE_TEXT = Object.freeze({
  AUTH_CHANGED: '로그인이 바뀌었습니다. 새 계정 기준으로 다시 열어 주세요.',
  ORIGIN_BOUNDARY_VIOLATION: '허용되지 않은 폴더가 들어 있어 멈췄습니다. 부서 폴더 안의 자료만 쓸 수 있습니다.',
  SECRET_IN_GOAL: '목표에 비밀번호나 열쇠 같은 비밀값이 들어 있습니다. 지우고 다시 적어 주세요.',
  MOTIF_BLOCKED_HIGH_RISK: '개인화 설정의 보호 규칙 때문에 이 목표는 진행하지 않습니다.',
  CHIEF_BUSY: '이미 진행 중인 목표가 있습니다. 끝나거나 취소한 뒤 다시 시도해 주세요.',
  RATE_LIMIT: '계획은 1분에 3번까지 만들 수 있습니다. 잠시 뒤 다시 시도해 주세요.',
  CHIEF_GOAL_INVALID: '목표를 1자에서 1000자 사이로 적어 주세요.',
  CHIEF_GOAL_HAS_PATH: '목표에는 폴더나 파일 경로를 적지 말아 주세요. 일할 폴더는 부서에 정해 둔 폴더를 씁니다.',
  CHIEF_PLANNER_UNAVAILABLE: '목표 글로 계획을 세울 AI 도구가 연결되어 있지 않습니다. 빠른 시작을 눌러 주세요.',
  CHIEF_PLAN_INVALID: '이 목표로는 실행 계획을 만들지 못했습니다. 빠른 시작을 눌러 보거나 목표를 조금 더 구체적으로 적어 주세요.',
  NO_DEPARTMENT: '이 일을 맡을 부서가 없습니다. 사무실에서 부서를 먼저 만들어 주세요.',
  DEPARTMENT_AMBIGUOUS: '이 일을 맡을 수 있는 부서가 여럿이라 하나로 정하지 못했습니다. 목표에 맡길 부서 이름을 함께 적어 주세요.',
  MAIL_CONNECT: '메일 읽기 연결이 없습니다. 사무실에서 Gmail이나 Outlook을 먼저 연결해 주세요.',
  MAIL_RECONNECT: '메일 읽기 연결이 끊겼습니다. 사무실에서 Gmail이나 Outlook을 다시 연결해 주세요.',
  MAIL_NETWORK: '메일 서비스에 닿지 못했습니다. 인터넷 연결을 확인하고 잠시 뒤 다시 시도해 주세요.',
  DEPENDS_ON_HANDOFF: '오래 걸리는 작업의 결과를 이어 받는 단계가 들어 있어 계획을 세우지 않았습니다. 그 작업을 해당 기능 방에서 먼저 마쳐 주세요.',
  PLANNER_FAILED: '계획을 세우는 중에 문제가 생겼습니다. 잠시 뒤 다시 시도하거나 빠른 시작을 눌러 주세요.',
  CHIEF_PLAN_EMPTY_AFTER_CAUTION: '주의 모드라 실행할 수 있는 단계가 남지 않았습니다. 목표를 바꿔 다시 시도해 주세요.',
  PLAN_CYCLE_DETECTED: '단계 순서가 서로 얽혀 계획을 만들지 못했습니다.',
  CHIEF_ACTION_NOT_ALLOWED: '솔리오 치프가 대신할 수 없는 일이 들어 있습니다.',
  CHIEF_DEPARTMENT_PROHIBITED: '부서 금지 사항에 걸린 일이 들어 있어 계획에서 막았습니다.',
  CHIEF_DEPARTMENT_CHOICE: '이 일을 맡을 부서를 골라 주세요.',
  CAPABILITY_OUT_OF_SCOPE_PHASE1: '결제와 충전, SNS 게시는 솔리오 치프가 대신하지 않습니다. 해당 서비스에서 직접 진행해 주세요.',
  CHIEF_RECIPIENT_MISMATCH: '받는 사람이 원래 문의를 보낸 사람과 달라 보내지 않았습니다.',
  STALE_PLAN: '계획이 바뀌었습니다. 새 계획을 확인해 주세요.',
  APPROVAL_TOKEN_ALREADY_USED: '이미 처리한 확인입니다.',
  APPROVAL_EXPIRED: '확인 시간이 지났습니다. 새 내용으로 다시 보여 드립니다.',
  APPROVAL_STATE_STALE: '내용이 바뀌었습니다. 새 내용을 다시 확인해 주세요.',
  OUTCOME_UNKNOWN: '작업이 완료되었는지 확인하지 못했습니다. 해당 서비스에서 직접 확인해 주세요.',
  STEP_TIMEOUT: '시간이 오래 걸려 멈췄습니다.',
  CHIEF_CONFIRM_TOKEN_INVALID: '삭제 확인이 맞지 않거나 시간이 지났습니다. 다시 시도해 주세요.',
  CHIEF_WIPED: '기록을 지워 진행을 멈췄습니다.',
  VALUE: '요청을 처리하지 못했습니다. 다시 시도해 주세요.',
  SIGN_IN_REQUIRED: '로그인한 뒤 쓸 수 있습니다.',
  LAUNCHER_ONLY: '솔리오 앱에서만 쓸 수 있습니다.',
  NOT_AVAILABLE: '잠시 문제가 생겼습니다. 다시 시도해 주세요.',
});
/* 단계 오류(하위 기능이 돌려준 짧은 코드) → 고정 문장 */
export const CHIEF_STEP_ERROR = Object.freeze({
  NO_APPROVED_DRAFT: '확인함으로 둔 답장 초안이 없습니다. 자동 답장 비서 방에서 초안을 먼저 확인해 주세요.',
  CONSENT_REQUIRED: '메일 발송 연결이 없습니다. 자동 답장 비서 방에서 연결해 주세요.',
  VERIFY_FIRST: '정리 전 시험을 먼저 마쳐야 합니다. 안 쓰는 코드 정리 방에서 시험해 주세요.',
  DEPENDENCY: '앞 단계를 마치지 못해 진행하지 않았습니다.',
  SKIPPED: '앞 단계를 건너뛰어 진행하지 않았습니다.',
  CANCELLED: '취소했습니다.',
  INTERRUPTED: '진행 중에 멈췄습니다.',
  STEP_TIMEOUT: CHIEF_CODE_TEXT.STEP_TIMEOUT,
  OUTCOME_UNKNOWN: CHIEF_CODE_TEXT.OUTCOME_UNKNOWN,
  OUTCOME_UNKNOWN_FILES: '정리했는지 확인하지 못했습니다. 대상 폴더에서 직접 확인해 주세요.',
  OUTCOME_UNKNOWN_MAIL: '메일을 보냈는지 확인하지 못했습니다. 보낸편지함에서 직접 확인해 주세요.',
  CHIEF_RECIPIENT_MISMATCH: CHIEF_CODE_TEXT.CHIEF_RECIPIENT_MISMATCH,
  ORIGIN_BOUNDARY_VIOLATION: CHIEF_CODE_TEXT.ORIGIN_BOUNDARY_VIOLATION,
  CHIEF_WIPED: CHIEF_CODE_TEXT.CHIEF_WIPED,
  MOTIF_BLOCKED_HIGH_RISK: CHIEF_CODE_TEXT.MOTIF_BLOCKED_HIGH_RISK,
  ABOUT_EMPTY: '소개 내용이 비어 있습니다. 해당 방에서 기본 소개를 먼저 적어 주세요.',
  NO_REFERENCES: '고른 참고 자료가 없습니다. 홈페이지 제작 방에서 참고 자료를 먼저 골라 주세요.',
  NO_DRAFT: '다듬을 초안이 없습니다. 홈페이지 초안을 먼저 만들어 주세요.',
  CATALOG_OFFLINE: '참고 템플릿 목록을 아직 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
  NOT_ALLOWED: '권한이 없거나 맡을 부서가 없어 진행하지 않았습니다.',
});
export function chiefCodeSay(res) {
  if (!res || res.ok === true) return '';
  if (res.code === 'CHIEF_BUSY' && res.reason === 'RATE_LIMIT') return CHIEF_CODE_TEXT.RATE_LIMIT;
  if (res.code === 'CHIEF_PLAN_INVALID' && ['NO_DEPARTMENT', 'DEPARTMENT_AMBIGUOUS', 'DEPENDS_ON_HANDOFF', 'PLANNER_FAILED'].includes(res.reason)) return CHIEF_CODE_TEXT[res.reason];
  return CHIEF_CODE_TEXT[res.code] || CHIEF_CODE_TEXT.NOT_AVAILABLE;
}
export const stepErrorSay = (code, capability = null, actionKind = null) => {
  if (!code) return '';
  // 결과를 모르는 단계는 메일 발송이면 보낸편지함, 파일 정리면 폴더, 초안과 그 밖은 일반 확인 안내를 쓴다
  if (code === 'OUTCOME_UNKNOWN' && actionKind !== 'draft' && capability === 'harness-clean') return CHIEF_STEP_ERROR.OUTCOME_UNKNOWN_FILES;
  if (code === 'OUTCOME_UNKNOWN' && actionKind !== 'draft' && capability === 'auto-reply') return CHIEF_STEP_ERROR.OUTCOME_UNKNOWN_MAIL;
  return CHIEF_STEP_ERROR[code] || CHIEF_CODE_TEXT[code] || '이 단계를 마치지 못했습니다.';
};
/* 단계 상태 글. 넘기는 중은 초안이면 초안 만드는 중, 파일 정리면 정리하는 중, 메일이면 보내는 중 */
export const stepStatusSay = (status, capability = null, actionKind = null) => {
  if (status !== 'dispatching') return CHIEF_STEP_STATUS[status] || '';
  if (actionKind === 'draft') return CHIEF_TEXT.dispatchingDraft;
  return capability === 'harness-clean' ? CHIEF_TEXT.dispatchingFiles : CHIEF_TEXT.dispatchingMail;
};
/* 결과를 모르는 단계 하나에 맞는 제목과 안내. 초안 단계는 메일 발송이나 파일 정리가 아니다.
   제목이 「확인하지 못했다」를, 안내가 「어디서 확인하나」만 맡아 같은 말을 되풀이하지 않는다 */
const UNKNOWN_MAIL = Object.freeze({ title: CHIEF_TEXT.unknownTitle, lead: CHIEF_TEXT.unknownLead });
const UNKNOWN_FILES = Object.freeze({ title: CHIEF_TEXT.unknownFilesTitle, lead: CHIEF_TEXT.unknownFilesLead });
const UNKNOWN_ANY = Object.freeze({ title: CHIEF_TEXT.unknownAnyTitle, lead: CHIEF_TEXT.unknownAnyLead });
const unknownOf = s => (s.actionKind === 'draft' ? UNKNOWN_ANY : s.capability === 'auto-reply' ? UNKNOWN_MAIL : s.capability === 'harness-clean' ? UNKNOWN_FILES : UNKNOWN_ANY);
/* 결과를 모르는 단계들에 맞는 제목과 안내(메일만, 파일 정리만, 섞였거나 그 밖) */
export function unknownSay(steps = []) {
  const kinds = new Set((Array.isArray(steps) ? steps : []).filter(s => s?.status === 'outcome_unknown').map(unknownOf));
  return { ...(kinds.size === 1 ? [...kinds][0] : UNKNOWN_ANY) };
}
/* 실행 전 확인이 아직 남은 단계 상태. 이미 넘겼거나 끝난 단계에는 꼬리표를 달지 않는다 */
const APPROVAL_LEFT = Object.freeze(['planning', 'awaiting_approval']);
/* 제품 고정 안내 · 오류의 마지막 거름: 가운뎃점과 줄표는 쉼표(숫자 사이는 물결)로, 금지 낱말은 평범한 말로 바꾼다.
   반대로 AI와 부서 기능이 돌려준 고객 업무 내용(결론 · 단계 요약 · 다음 할 일)은 「토큰당 가격」「칸 국제광고제」 같은 업무 단어를 변조하지 않고 제어 문자 · 구두점만 순화한다(UI CA1) */
const PLAIN_WORDS = [[/Claude\s*Code/g, 'AI 도구'], [/벤치마크/g, '성능 측정'], [/토큰/g, '확인 값'], [/모티프/g, '개인화'], [/플래너/g, '계획'], [/오케스트레이터/g, '실행'],
  [/불가역/g, '되돌릴 수 없는'], [/관문/g, '확인'], [/지휘/g, '실행'], [/(?<![가-힣])칸/gu, '영역']];
const DYNAMIC_BANNED = /[·—–]|Claude\s*Code|지휘|관문|불가역|오케스트레이터|플래너|벤치마크|토큰|모티프|(?<![가-힣])칸/u;
export const cleanDynamicText = (v, fallback = '') => {
  const t = typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/(\d)\s*[—–]\s*(?=\d)/g, '$1~').replace(/\s*[·—–]\s*/g, ', ') : '';
  return t || fallback;
};
export const safeText = (v, fallback = '') => {
  let t = cleanDynamicText(v, '');
  for (const [re, word] of PLAIN_WORDS) t = t.replace(re, word);
  return DYNAMIC_BANNED.test(t) ? fallback || (t ? '결과를 확인했습니다.' : '') : t;
};

/* 활동 기록(밀리초 시각 목록)에서 편집 분: 이웃한 두 활동 사이가 60초 이하면 그 구간을 더한다. 소수 둘째 자리 */
export function editMinutes(stamps = []) {
  const xs = (Array.isArray(stamps) ? stamps : []).filter(Number.isFinite).sort((a, b) => a - b);
  let ms = 0;
  for (let i = 1; i < xs.length; i++) { const gap = xs[i] - xs[i - 1]; if (gap > 0 && gap <= 60000) ms += gap; }
  return Math.round((ms / 60000) * 100) / 100;
}

const STATE_OF = Object.freeze({ awaiting_approval: 'approval', running: 'progress', awaiting_feature_result: 'waiting', interrupted: 'interrupted', outcome_unknown: 'outcome_unknown',
  completed: 'completed', failed: 'failed', cancelled: 'cancelled', outcome_acknowledged: 'acknowledged' });
/* 화면 장면. st: { compartment, snapshot, run(지금 보는 실행), auth, busy, deciding, error, wipeOpen, notice } */
/* 맡을 부서 고르기 장면. st.choice = {template, choices: [{capability, name, departments: [{id, name}]}], picked: {기능: 부서 id}} */
export function chiefChoiceScene(st = {}) {
  const c = st.choice;
  if (!c || !Array.isArray(c.choices) || !c.choices.length) return null;
  const quick = CHIEF_QUICK_STARTS.find(q => q.id === c.template);
  const picked = c.picked && typeof c.picked === 'object' ? c.picked : {};
  return {
    title: CHIEF_TEXT.choiceTitle, lead: CHIEF_TEXT.choiceLead, label: quick?.label || '', template: c.template,
    rows: c.choices.map(r => ({
      capability: r.capability, name: CHIEF_FEATURE_LABEL[r.capability] || cleanDynamicText(r.name, CHIEF_TEXT.choiceGroup),
      options: (r.departments || []).map(d => ({ id: d.id, name: cleanDynamicText(d.name, CHIEF_TEXT.choiceGroup), on: picked[r.capability] === d.id })),
    })),
  };
}
export function buildChiefScene(st = {}) {
  const compartment = st.compartment === 'personal' ? 'personal' : 'company';
  const snap = st.snapshot && st.snapshot.ok ? st.snapshot : null;
  const run = st.run || null;
  let state = 'empty';
  if (st.auth) state = 'auth';
  else if (run) state = run.status === 'planning' ? (run.steps.some(s => s.status !== 'planning') || st.approved ? 'progress' : 'plan') : STATE_OF[run.status] || 'progress';
  else if (!snap && st.loading) state = 'loading';
  const unknown = state === 'outcome_unknown' ? unknownSay(run?.steps) : null;
  // 결과 미확정 화면의 단계 글: 위 안내와 같으면 비우고, 다르면(여러 종류가 섞임) 어디서 확인하는지만 적는다
  const stepError = s => {
    if (s.status === 'completed') return '';
    if (unknown && s.status === 'outcome_unknown' && s.error === 'OUTCOME_UNKNOWN') { const { lead } = unknownOf(s); return lead === unknown.lead ? '' : lead; }
    return stepErrorSay(s.error, s.capability, s.actionKind);
  };
  const steps = (run?.steps || []).map((s, i) => ({
    no: String(i + 1).padStart(2, '0'), stepId: s.stepId, title: cleanDynamicText(s.title, CHIEF_FEATURE_LABEL[s.capability] || ''),
    // 맡은 부서와 기능(「영업부 자동 답장」): 승인 전에 어느 부서의 일인지 보인다(6회차 GA2)
    place: [s.departmentName ? cleanDynamicText(s.departmentName, '') : '', CHIEF_FEATURE_LABEL[s.capability] || ''].filter(Boolean).join(' '),
    status: s.status, statusLabel: stepStatusSay(s.status, s.capability, s.actionKind), sensitivity: sensitivityLabel(s.sensitivity), thirdParty: s.thirdParty === true,
    approval: s.requiresApproval === true && APPROVAL_LEFT.includes(s.status), minutes: Number.isFinite(s.estimatedMinutes) ? s.estimatedMinutes : null,
    summary: cleanDynamicText(s.summary || ''), error: stepError(s), current: ['running', 'dispatching', 'awaiting_approval'].includes(s.status),
  }));
  const gate = run?.steps.find(s => s.status === 'awaiting_approval' && s.approval) || null;
  let card = null;
  if (state === 'approval' && gate) {
    const t = gate.approval.targetSummary || {};
    const rows = t.kind === 'mail' ? [[CHIEF_TEXT.mailTo, t.to], [CHIEF_TEXT.mailFrom, t.from], [CHIEF_TEXT.mailSubject, t.subject]]
      : t.kind === 'files' ? [[CHIEF_TEXT.filesFolder, t.folder]] : [[CHIEF_TEXT.draftPlace, t.place]];
    card = {
      stepId: gate.stepId, token: gate.approval.token, planVersion: gate.approval.planVersion, kind: t.kind || 'draft', title: cleanDynamicText(gate.title, ''),
      rows: rows.map(([k, v]) => ({ key: k, value: typeof v === 'string' ? v : '' })),
      body: t.kind === 'mail' && typeof t.body === 'string' ? t.body : '', files: t.kind === 'files' && Array.isArray(t.files) ? t.files.filter(f => typeof f === 'string') : [],
      note: t.kind === 'draft' ? CHIEF_TEXT.draftNote : '',
      positive: positiveLabel(gate.approval.positive), negative: CHIEF_TEXT.skip, sensitivity: sensitivityLabel(gate.sensitivity), thirdParty: gate.thirdParty === true,
    };
  }
  const brief = state === 'completed' && run?.brief ? {
    conclusion: cleanDynamicText(run.brief.conclusion, ''),
    artifacts: (run.brief.artifacts || []).map(a => ({ capability: a.capability, departmentId: a.departmentId, label: (CHIEF_FEATURE_LABEL[a.capability] || '') + ' 방 열기' })),
    checklist: (run.brief.checklist || []).map(c => cleanDynamicText(c, '')).filter(Boolean),
  } : null;
  const partial = ['cancelled', 'failed', 'acknowledged', 'interrupted'].includes(state) ? (run?.completedArtifacts || [])
    .map(a => ({ capability: a.capability, departmentId: a.departmentId, label: (CHIEF_FEATURE_LABEL[a.capability] || '') + ' 방 열기' })) : [];
  // 로그인이 바뀌면 이전 계정의 14일 집계와 기록 지우기를 내지 않는다
  const agg = state === 'auth' ? null : snap?.aggregates || null;
  // 고쳐 쓴 기록은 본체 값이 있으면 그것을, 아직 없으면 이 창에서 누른 기억(st.editedRuns)을 본다
  const edited = run?.metrics?.edited === true || (!!run && st.editedRuns?.has?.(run.runId) === true);
  return {
    state, compartment, title: CHIEF_TEXT.title, lead: CHIEF_TEXT.lead,
    compartments: CHIEF_COMPARTMENTS.map(c => ({ ...c, on: c.id === compartment })),
    // 메일 비서는 회사 칸에서만 노출한다
    quick: CHIEF_QUICK_STARTS.filter(q => compartment === 'company' || q.id !== 'ch-mail-brief').map(q => ({ ...q })),
    // 빠른 시작에서 맡을 부서가 여럿인 기능은 사람이 고른다(7회차 유호님 「고르는 칸 만들기」). 부서 이름은 손님이 적은 글이라 거른다.
    // 목표 상자가 보이는 빈 상태에서만 세운다(다른 창에서 실행이 서면 고르는 줄은 보이지 않는다)
    choice: state === 'empty' ? chiefChoiceScene(st) : null,
    runId: run?.runId || null, planVersion: run?.planVersion ?? null, steps, card, brief, partial,
    caution: run?.caution === true, sensitivity: run ? sensitivityLabel(run.sensitivity) : '', thirdParty: run?.thirdParty === true,
    unknownTitle: unknown?.title || '', unknownLead: unknown?.lead || '',
    canAcknowledge: run?.canAcknowledge === true, canExport: run?.canExport === true, canCancel: !!run && ['plan', 'progress', 'approval'].includes(state),
    // 끝난 단계가 하나라도 있어야 쓸 결과물이 있다(맡기기만 한 실행은 쓰기를 묻지 않는다: 6회차 GA5)
    hasResult: (run?.steps || []).some(s => s.status === 'completed'),
    recorded: edited ? CHIEF_TEXT.editedDone : run?.metrics?.adopted === true ? CHIEF_TEXT.adopted : '',
    note: safeText(run?.note || '', ''),
    busy: st.busy === true, deciding: st.deciding === true,
    error: safeText(st.error || '', CHIEF_CODE_TEXT.NOT_AVAILABLE), notice: safeText(st.notice || '', ''),
    aggregates: agg ? `${CHIEF_TEXT.aggregates} 방문 ${agg.visits14}회, 완료 ${agg.completed14}건` : '',
    wipeOpen: st.wipeOpen === true, wipePending: snap?.wipe?.pending === true,
    foot: state === 'auth' ? null : { aggregates: agg ? `${CHIEF_TEXT.aggregates} 방문 ${agg.visits14}회, 완료 ${agg.completed14}건` : '' },
  };
}

/* 장면의 모든 글(시험 · 검수용) */
export function sceneTexts(sc) {
  const out = [];
  const walk = v => { if (typeof v === 'string') out.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { if (!['token', 'runId', 'stepId', 'departmentId', 'capability', 'id', 'compartment', 'state', 'kind', 'status'].includes(k)) walk(x); }); };
  walk(sc);
  return out;
}
