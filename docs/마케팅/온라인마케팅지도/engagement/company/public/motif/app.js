// SYNK 모티프 웹 1길 (/motif/). 화면은 textContent와 createElement로만 짓는다(사용자 발화에 innerHTML 금지).
// API 계약: solio-motif-phase3.mjs 웹 8길(/api/customer/motif/*). 모든 POST에 X-CSRF-Token을 싣는다.
// 화면 문구는 docs/오리진/SYNK_모티프_3단계_확장설계.md 5-1절과 5-2절 원문 그대로다.

const API = '/api/customer/motif';

// 5-2절 확정 문구(원문 고정)
const T = Object.freeze({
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
});

// 5-1절 확정 문구(원문 고정)
const C = Object.freeze({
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

// 이 화면에서만 쓰는 보조 문구(가운뎃점과 줄표 없이)
const UI = Object.freeze({
  you: '나',
  motif: '모티프',
  loading: '모티프를 불러오는 중입니다.',
  thinking: '모티프가 답변을 정리하고 있습니다.',
  loginUnavailable: '지금은 로그인을 열 수 없습니다. 잠시 후 다시 시도해 주세요.',
  loginFailed: '로그인을 완료하지 못했습니다. 다시 시도해 주세요.',
  errNetwork: '인터넷 연결을 확인한 뒤 다시 시도해 주세요.',
  errBusy: '잠시 뒤 다시 보내 주세요.',
  micDenied: '마이크 권한이 꺼져 있습니다. 브라우저 설정에서 마이크를 허용하거나 아래 입력창을 이용해 주세요.',
  micNoSpeech: '목소리가 들리지 않았습니다. 다시 눌러 말씀해 주세요.',
  micDevice: '마이크 연결이나 인터넷 상태를 확인한 뒤 다시 시도해 주세요.',
  wipeFinalizeNow: '지금 삭제 확정',
  wipeGraceExpired: '30초 유예가 끝났습니다. 지금 삭제를 확정하거나 취소할 수 있습니다.',
  done: '반영했습니다.',
  undone: '방금 기억을 취소했습니다.',
  confirmExpired: '확인 시간이 지나 카드를 닫았습니다. 필요하시면 다시 말씀해 주세요.',
  confirmCancelled: '취소했습니다.',
  close: '닫기',
  tutorPulse: 'PULSE 튜터',
  tutorNone: '튜터 없이 공부하기',
  tutorNoneNote: '기본 말투로 함께 공부합니다.',
  reviewDone: '복습 완료',
  reviewEmpty: '이 급수에서 지금 볼 복습을 모두 마쳤습니다. 급수를 올려 다음 단계를 열어 보세요.',
  reasonWeak: '헷갈렸던 곳',
  reasonPre: '먼저 다질 곳',
  reasonFit: '급수 맞춤',
  levelStart: '처음 시작',
  sectionCompartment: '기억 칸',
  sectionTone: '말투',
  polite: '존댓말',
  casual: '반말',
  sectionAdult: '성인 맞춤',
  adultOn: '성인 맞춤 대화가 켜져 있습니다.',
  sectionModel: '답변 모델',
  sectionWipe: '기억 삭제',
  sectionAccount: '계정',
  remaining: '남은 시간',
  seconds: '초',
  minutes: '분',
  draftCount: '자',
  branchPick: '갈래 고르기',
  retryLoad: '다시 불러오기',
  retrySend: '다시 보내기',
  retrySession: '다시 확인',
  sessionCheckFailed: '로그인 상태를 확인하지 못했습니다.',
  sendFailed: '보내지 못했습니다.',
  loadFailed: '상태를 불러오지 못했습니다. 다시 시도해 주세요.',
  copyFailed: '복사하지 못했습니다. 직접 선택해 복사해 주세요.',
});

const TUTORS = Object.freeze([
  { id: 'kkamong', name: '까몽' },
  { id: 'marin', name: '마린' },
  { id: 'mongle', name: '몽글' },
]);
const NATIVE_LANGS = Object.freeze([
  { id: 'ko', label: '한국어' },
  { id: 'en', label: '영어' },
  { id: 'mn', label: '몽골어' },
  { id: 'vi', label: '베트남어' },
  { id: 'ja', label: '일본어' },
]);
const DRAFT_MAX = 4000;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;

// 서버가 준 꼬리표의 가운뎃점과 줄표는 화면에 그릴 때만 정제한다(원본은 바꾸지 않는다, A6/CA7)
const clean = value => String(value ?? '').replace(/\s*\u00B7\s*/g, ', ').replace(/\s*\u2014\s*/g, ', ');

const S = {
  csrf: '',
  user: null,
  compartment: 'personal',
  vessel: 'voice',
  state: null,
  edu: null,
  catalyst: null,
  pendingWipe: null,
  wipeDeadline: 0,
  wipeTimer: 0,
  showCategories: false,
  rec: null,
  recSession: 0,
  recOrigin: null,
  abortedRec: false,
  listening: false,
  finals: [],
  busy: false,
  drawerReturn: null,
  userEphemeralByComp: { personal: false, company: false },
  draftEdits: new Map(),
  draftInputs: new Map(),
  pickedBranches: new Map(),
  selectedDrafts: new Map(),
  noticeSig: '',
  loginFailed: false,
  loggingOut: false,
  refreshSeq: 0,
  appliedRefreshSeq: 0,
  refreshInFlight: null,
  hiddenSeq: 0,
  stateMutSeq: 0,
  switchSeq: 0,
  runSeq: 0,
  turnStatusSeq: 0,
  turnStatusActive: false,
  authEpoch: 0,
  lastWipeEpochByComp: new Map(),
  cancellingWipeSet: new Set(),
  sessionSyncAt: 0,
  sessionSyncing: false,
  sessionSyncQueued: false,
  sessionSyncNeedsRefresh: false,
  sessionSyncGen: 0,
  sessionMasked: false,
  preMaskFocus: null,
  maskHiddenPrior: new Map(),
  booting: false,
  bootPromise: null,
  bootPending: false,
  pendingTextRetryByComp: new Map(),
  eduLoadFailed: false,
  pendingFocus: null,
};

function newClientRequestId() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (window.crypto && typeof window.crypto.getRandomValues === 'function') window.crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function storeGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storeSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* 저장소 차단 무시 */ }
}

const $ = id => document.getElementById(id);
function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k in node && typeof v !== 'string') node[k] = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return node;
}
const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}
const btn = (label, onclick, cls = 'btn', extra = {}) => el('button', { type: 'button', class: cls, text: label, onclick, ...extra });

// ── 요청 ──
class MotifError extends Error {
  constructor(status, code, data) { super(code); this.status = status; this.code = code; this.data = data; }
}
async function api(path, { method = 'GET', body, timeoutMs = 35_000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const init = { method, credentials: 'same-origin', cache: 'no-store', signal: ctrl.signal, headers: { Accept: 'application/json' } };
  if (S.csrf && path !== '/session') {
    init.headers['X-CSRF-Token'] = S.csrf;
  }
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.headers['X-CSRF-Token'] = S.csrf;
    init.body = JSON.stringify(body);
  }
  try {
    let res;
    try { res = await fetch(API + path, init); } catch { throw new MotifError(0, 'NETWORK', null); }
    let data = null;
    try { data = await res.json(); } catch (err) {
      if (ctrl.signal.aborted || err?.name === 'AbortError') throw new MotifError(0, 'NETWORK', null);
      data = null;
    }
    if (!res.ok) throw new MotifError(res.status, data?.error?.code || 'TEMPORARY_UNAVAILABLE', data);
    return data;
  } finally {
    clearTimeout(timer);
  }
}
// web-r11 GA1: 서버 상태를 바꾸는 쓰기의 직전과 직후에 상태 변경 세대를 올리고, 그 전에 시작한 /state 조회를 공유하지 못하게 끊는다
function markStateMutation() {
  S.stateMutSeq += 1;
  S.refreshInFlight = null;
}
// web-r12 GA4: 화면 표시 설정처럼 대화 상태를 바꾸지 않는 저장은 bumpMut: false로 진행 중인 /state 조회를 무효화하지 않는다
async function post(path, body, { bumpMut = true, ...opts } = {}) {
  if (bumpMut) markStateMutation();
  try {
    return await api(path, { method: 'POST', body, ...opts });
  } finally {
    if (bumpMut) markStateMutation();
  }
}

function errorText(err) {
  const code = err?.code || '';
  if (err?.status === 0 || code === 'NETWORK') return UI.errNetwork;
  if (err?.status === 401 || code === 'AUTH_REQUIRED' || code === 'CSRF_REJECTED' || code === 'SESSION_USER_MISMATCH') return T.errAuth;
  if (code === 'COMPANY_ACCESS_REVOKED') return T.errCompanyRevoked;
  if (code === 'E2E_SEALED_LOCAL_ONLY') return T.errE2eSealed;
  if (code === 'MOTIF_LOCKED' || code === 'WIPE_GRACE_ACTIVE') return T.errLocked;
  if (code === 'RATE_LIMITED' || err?.status === 429) return T.errRateLimit;
  if (code === 'DRAFT_TOO_LONG') return T.errDraftTooLong;
  if (code.includes('SENSITIVE')) return T.errSensitiveT1;
  if (err?.status === 409) return T.errConflict;
  return T.errUnavailable;
}
function day1Key() {
  return `motif.day1:${S.user?.id || 'anon'}:${S.compartment}`;
}
function draftInputKey(comp = S.compartment) {
  return `${S.user?.id || 'anon'}:${comp}`;
}
function clearPanelDom() {
  for (const id of ['catalyst', 'edu', 'notices', 'categories', 'drawerBody']) {
    if ($(id)) $(id).replaceChildren();
  }
}
function resetCompartmentView() {
  abortListening();
  clearStreams();
  clearPanelDom();
  setPendingWipe(null);
  S.state = null;
  S.edu = null;
  S.eduLoadFailed = false;
  S.catalyst = null;
  S.draftEdits.clear();
  S.pickedBranches.clear();
  S.selectedDrafts.clear();
  S.noticeSig = '';
  S.refreshSeq += 1;
  S.appliedRefreshSeq = S.refreshSeq;
  S.refreshInFlight = null;
}
function resetSessionState() {
  S.authEpoch += 1;
  S.refreshSeq += 1;
  S.appliedRefreshSeq = S.refreshSeq;
  S.refreshInFlight = null;
  S.switchSeq += 1;
  S.runSeq += 1;
  S.turnStatusSeq += 1;
  S.turnStatusActive = false;
  S.busy = false;
  const statusEl = $('turnStatus');
  if (statusEl) statusEl.textContent = '';
  abortListening();
  closeDrawer();
  setPendingWipe(null);
  clearStreams();
  clearPanelDom();
  if ($('textInput')) $('textInput').value = '';
  S.state = null;
  S.edu = null;
  S.eduLoadFailed = false;
  S.catalyst = null;
  S.cancellingWipeSet.clear();
  // r5 GA3, r6 P2: CSS 없는 차폐 중 계정 초기화가 헤더 복원 기록을 지우지 않게 유지하되 이전 계정의 알림과 타이머는 확실히 정리한다
  clearTimeout(toastTimer);
  toastTimer = 0;
  const toastEl = $('toast');
  if (toastEl) {
    toastEl.hidden = true;
    toastEl.textContent = '';
    if (S.maskHiddenPrior.has(toastEl)) S.maskHiddenPrior.set(toastEl, true);
  }
  if (!S.sessionMasked) S.maskHiddenPrior.clear();
  S.pendingTextRetryByComp.clear();
  S.lastWipeEpochByComp.clear();
  S.sessionSyncAt = 0;
  if (!S.sessionSyncing && !S.booting) {
    S.sessionSyncQueued = false;
    S.sessionSyncNeedsRefresh = false;
  }
  S.compartment = 'personal';
  S.userEphemeralByComp = { personal: false, company: false };
  S.showCategories = false;
  S.draftEdits.clear();
  S.draftInputs.clear();
  S.pickedBranches.clear();
  S.selectedDrafts.clear();
  S.noticeSig = '';
  S.pendingFocus = null;
  const box = $('ephemeral');
  if (box) { box.checked = false; box.disabled = false; }
}
async function handleError(err, { inBoot = false } = {}) {
  toast(errorText(err));
  const code = err?.code || '';
  if (err?.status === 401 || code === 'AUTH_REQUIRED' || code === 'CSRF_REJECTED' || code === 'SESSION_USER_MISMATCH') {
    if (inBoot) {
      resetSessionState();
      S.user = null;
      if (!(S.bootPending || (S.sessionSyncQueued && !S.loggingOut))) {
        show('login');
        $('loginNote').textContent = T.errAuth;
        $('loginBtn').disabled = false;
      }
      return;
    }
    await boot();
    return;
  }
  if (code === 'COMPANY_ACCESS_REVOKED') {
    S.pendingTextRetryByComp.delete('company');
    S.compartment = 'personal';
    resetCompartmentView();
    if ($('textInput')) $('textInput').value = S.draftInputs.get(draftInputKey('personal')) || '';
    await refresh().catch(() => { renderAll(); });
    return;
  }
  if (err?.status === 409) await refresh(undefined, { forceFresh: true }).catch(() => {});
}
// 같은 단추를 두 번 눌러 겹치지 않게 한 번에 하나만 보낸다(A8: 비활성화 직전 포커스 키 기록, A1/GA2: 로그아웃과 칸 전환 뒤 도착한 늦은 응답 차단)
async function run(task, button = null, { checkCompartment = true, onError = null } = {}) {
  if (S.busy) { toast(UI.errBusy); return null; }
  S.busy = true;
  const myRun = ++S.runSeq;
  const epoch = S.authEpoch;
  const reqComp = S.compartment;
  let ok = false;
  if (button) {
    const key = button.dataset?.focusKey || button.id || null;
    if (key) {
      if ($('drawer') && !$('drawer').hidden && $('drawer').contains(button)) S.pendingFocus = { scope: 'drawer', key };
      else if ($('edu') && $('edu').contains(button)) S.pendingFocus = { scope: 'edu', key };
    }
    button.disabled = true;
  }
  try {
    const res = await task();
    if (epoch !== S.authEpoch || !S.user || (checkCompartment && reqComp !== S.compartment)) return null;
    ok = true;
    return res;
  } catch (err) {
    if (typeof onError === 'function') onError(err);
    if (epoch !== S.authEpoch || !S.user) return null;
    const authErr = err?.status === 401 || err?.code === 'AUTH_REQUIRED' || err?.code === 'CSRF_REJECTED';
    if (authErr || !checkCompartment || reqComp === S.compartment) await handleError(err);
    return null;
  } finally {
    if (!ok && myRun === S.runSeq) S.pendingFocus = null;
    if (myRun === S.runSeq) S.busy = false;
    if (button && button.isConnected) button.disabled = false;
  }
}

let toastTimer = 0;
function toast(message) {
  if (S.sessionMasked) return;
  const node = $('toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastTimer = 0;
    node.hidden = true;
    if (S.sessionMasked && S.maskHiddenPrior.has(node)) S.maskHiddenPrior.set(node, true);
  }, 4200);
}

// ── 바탕과 글씨 ──
function applyLook() {
  const root = document.documentElement;
  const theme = storeGet('motif.theme') === 'light' ? 'light' : 'dark';
  const large = storeGet('motif.largeText') === '1';
  root.dataset.theme = theme;
  if (large) root.dataset.largeText = '1'; else delete root.dataset.largeText;
  $('themeBtn').textContent = theme === 'light' ? T.themeToggleDark : T.themeToggleLight;
  $('largeTextBtn').setAttribute('aria-pressed', String(large));
}
// srv8 GE7: 교육 프로필, 진도, 설정 저장에 화면이 본 파기 세대와 교육 저장 세대 토큰을 함께 보내 낡은 화면의 저장을 서버가 거절하게 한다
function withEduStateGuard(body) {
  if (Number.isSafeInteger(S.state?.wipe_epoch)) body.expectedWipeEpoch = S.state.wipe_epoch;
  if (typeof S.state?.edu_state_token === 'string' && S.state.edu_state_token) body.eduStateToken = S.state.edu_state_token;
  return body;
}
function saveLook() {
  if (!S.state || S.state.locked || S.state.e2e_sealed_local_only) return;
  const settings = { theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', largeText: document.documentElement.dataset.largeText === '1' };
  post('/action', withEduStateGuard({ type: 'update_settings', compartment: S.compartment, settings }), { bumpMut: false }).catch(() => {});
}

// ── 시작 ──
function setSessionMask(on, { failed = false } = {}) {
  const next = Boolean(on);
  if (next && !S.sessionMasked) {
    S.preMaskFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  S.sessionMasked = next;
  document.body.classList.toggle('session-masked', next);
  const main = $('main');
  const bootEl = $('boot');
  for (const child of document.body.children) {
    if (child !== main) child.inert = next;
  }
  if (main) {
    for (const child of main.children) {
      if (child !== bootEl) child.inert = next;
    }
  }
  // r4 Finding 3, Q5, Q8: CSS 로드가 실패한 환경에서도 본문과 서랍을 DOM hidden으로 차폐하고 재확인 화면을 표시한다(인라인 style 미사용)
  const cssVeilActive = Boolean(bootEl && typeof window.getComputedStyle === 'function' && window.getComputedStyle(bootEl).position === 'fixed');
  if (next && !cssVeilActive) {
    const trackAndHide = node => {
      if (!S.maskHiddenPrior.has(node)) S.maskHiddenPrior.set(node, Boolean(node.hidden));
      node.hidden = true;
    };
    for (const child of document.body.children) {
      if (child !== main) trackAndHide(child);
    }
    if (main) {
      for (const child of main.children) {
        if (child !== bootEl) trackAndHide(child);
      }
    }
    if (bootEl) {
      if (!S.maskHiddenPrior.has(bootEl)) S.maskHiddenPrior.set(bootEl, Boolean(bootEl.hidden));
      bootEl.hidden = false;
    }
  } else if (!next && S.maskHiddenPrior.size > 0) {
    for (const [node, wasHidden] of S.maskHiddenPrior.entries()) {
      if (node && node.isConnected) node.hidden = wasHidden;
    }
    S.maskHiddenPrior.clear();
  }
  if (bootEl) {
    bootEl.replaceChildren(el('p', { class: 'boot-line', text: next && failed ? UI.sessionCheckFailed : UI.loading }));
    if (next && failed) {
      const retryBtn = btn(UI.retrySession, () => checkSessionSync({ force: true, mask: true }), 'btn btn-strong');
      bootEl.append(retryBtn);
      retryBtn.focus();
    }
  }
  if (!next) {
    const back = S.preMaskFocus;
    S.preMaskFocus = null;
    if (back && back.isConnected && !back.disabled && typeof back.focus === 'function') {
      try { back.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
  }
}
function isDrawerOpen() {
  const drawer = $('drawer');
  if (!drawer) return false;
  if (!drawer.hidden) return true;
  return S.sessionMasked && S.maskHiddenPrior.get(drawer) === false;
}
function show(id) {
  if (id === 'login') setSessionMask(false);
  const inApp = id === 'app';
  $('tabs').hidden = !inApp;
  $('settingsBtn').hidden = !inApp;
  // r5 GA7: CSS 없는 차폐 중에는 본문을 열지 않고 해제 시 복원될 표시 상태만 갱신한다
  if (S.sessionMasked && S.maskHiddenPrior.size > 0 && id !== 'login') {
    for (const key of ['boot', 'login', 'app']) {
      const node = $(key);
      if (node) S.maskHiddenPrior.set(node, key !== id);
    }
    $('boot').hidden = false;
    $('login').hidden = true;
    $('app').hidden = true;
    return;
  }
  for (const key of ['boot', 'login', 'app']) $(key).hidden = key !== id;
}
function boot() {
  if (S.booting && S.bootPromise) {
    S.bootPending = true;
    return S.bootPromise;
  }
  S.booting = true;
  S.bootPending = false;
  const task = (async () => {
    if (!S.sessionMasked) show('boot');
    abortListening();
    closeDrawer();
    try {
      let authRetries = 0;
      while (true) {
        S.bootPending = false;
        S.sessionSyncQueued = false;
        let session;
        try { session = await api('/session'); } catch (err) {
          if (S.bootPending || (S.sessionSyncQueued && !S.loggingOut)) continue;
          resetSessionState();
          S.user = null;
          show('login');
          $('loginNote').textContent = errorText(err);
          $('loginBtn').disabled = false;
          if (S.bootPending || (S.sessionSyncQueued && !S.loggingOut)) continue;
          return;
        }
        // CA15: 비인증 세션이어도 서버가 준 csrfToken은 보존한다
        S.csrf = typeof session?.csrfToken === 'string' ? session.csrfToken : '';
        if (!session?.authenticated) {
          // r4 Q4, r5 GA6, r6 Q6: 비인증 응답이 오던 사이 다른 탭 로그인 복귀나 새 boot 요청이 들어왔으면 횟수 제한 없이 최신 세션을 다시 확인한다
          if (S.bootPending || (S.sessionSyncQueued && !S.loggingOut)) continue;
          resetSessionState();
          S.user = null;
          show('login');
          $('loginNote').textContent = S.loginFailed
            ? UI.loginFailed
            : (session?.loginAvailable === false ? UI.loginUnavailable : T.loginNote);
          $('loginBtn').disabled = session?.loginAvailable === false;
          if (S.bootPending || (S.sessionSyncQueued && !S.loggingOut)) continue;
          return;
        }
        // r5 GA7: 인증 응답을 받은 사이 더 최근 복귀 확인이나 재기동이 예약됐으면 앱을 열기 전에 최신 세션을 먼저 다시 확인한다
        if (S.bootPending || (S.sessionSyncQueued && !S.loggingOut)) continue;
        // A2: 다른 계정으로 전환되었으면 이전 계정의 대화, 초안 DOM, 삭제 타이머를 즉시 초기화한다
        const nextUser = session.user || null;
        if (S.user && S.user.id !== nextUser?.id) resetSessionState();
        S.loginFailed = false;
        S.user = nextUser;
        S.sessionSyncAt = Date.now();
        const epoch = S.authEpoch;
        show('app');
        try {
          await refresh(undefined, { inBoot: true });
        } catch (err) {
          if ((err?.code === 'SESSION_USER_MISMATCH' || err?.code === 'CSRF_REJECTED') && authRetries < 2) {
            authRetries += 1;
            resetSessionState();
            S.user = null;
            S.bootPending = true;
            continue;
          }
          if (err?.code === 'COMPANY_ACCESS_REVOKED') {
            S.pendingTextRetryByComp.delete('company');
            S.compartment = 'personal';
            resetCompartmentView();
            toast(T.errCompanyRevoked);
            await refresh(undefined, { inBoot: true }).catch(e => handleError(e, { inBoot: true }));
          } else await handleError(err, { inBoot: true });
        }
        // web-r8 GA2, GA4: 초기 /state 실패로 세션이 비었을 때만 boot 루프로 복귀를 재조회하고, 정상 세션이 유지된 복귀 예약은 boot 종료 뒤 checkSessionSync의 600ms 재시도와 fail-closed 덮개에 맡긴다
        if (S.bootPending || ((!S.user || epoch !== S.authEpoch) && S.sessionSyncQueued && !S.loggingOut)) continue;
        // A2: 초기 조회 중 401 등으로 로그아웃, 재기동되었으면 앱 화면을 덮어쓰지 않는다
        if (epoch !== S.authEpoch || !S.user) return;
        setVessel(S.vessel, false, true);
        if (!S.bootPending && !S.sessionSyncQueued) setSessionMask(false);
        if (S.pendingWipe && !S.bootPending && !S.sessionSyncQueued) openDrawer();
        if (S.bootPending) continue;
        break;
      }
    } finally {
      S.booting = false;
      S.bootPromise = null;
    }
    if (!S.sessionSyncing && S.sessionSyncQueued && !S.loggingOut) {
      const needRefresh = S.sessionSyncNeedsRefresh;
      S.sessionSyncQueued = false;
      S.sessionSyncNeedsRefresh = false;
      if (S.user) checkSessionSync({ force: true, mask: true, refreshState: needRefresh });
    }
  })();
  S.bootPromise = task;
  return task;
}

async function login(event) {
  const button = event.currentTarget;
  S.loginFailed = false;
  button.disabled = true;
  try {
    // CA3: 직전 /session 실패나 만료로 토큰이 비었으면 세션을 먼저 다시 받아 온다
    if (!S.csrf) {
      const s = await api('/session').catch(() => null);
      if (s?.authenticated) { await boot(); return; }
      if (typeof s?.csrfToken === 'string') S.csrf = s.csrfToken;
    }
    const data = await post('/auth/start', {});
    const target = data?.authorizationUrl || data?.url;
    if (typeof target === 'string' && /^https:\/\//.test(target)) window.location.assign(target);
    else throw new MotifError(503, 'TEMPORARY_UNAVAILABLE', null);
  } catch (err) {
    toast(errorText(err));
    const s = await api('/session').catch(() => null);
    if (s?.authenticated) { await boot(); return; }
    if (typeof s?.csrfToken === 'string') S.csrf = s.csrfToken;
    button.disabled = false;
  }
}
async function logout(event) {
  if (S.loggingOut || S.sessionMasked) return;
  S.loggingOut = true;
  const button = event?.currentTarget || null;
  if (button) button.disabled = true;
  abortListening();
  S.authEpoch += 1;
  S.refreshSeq += 1;
  S.turnStatusSeq += 1;
  S.turnStatusActive = false;
  if ($('turnStatus')) $('turnStatus').textContent = '';
  try {
    await post('/auth/logout', {});
    S.sessionSyncQueued = false;
    resetSessionState();
    S.user = null;
    S.busy = false;
    await boot();
  } catch (err) {
    await handleError(err);
  } finally {
    S.loggingOut = false;
    if (button && button.isConnected) button.disabled = false;
    if ((S.sessionMasked || (document.visibilityState === 'visible' && S.sessionSyncAt === 0)) && S.user) {
      checkSessionSync({ force: true, mask: true });
    }
  }
}

// ── 상태 ──
async function refresh(vessel = S.vessel === 'education' ? 'education' : 'voice', { deferApply = false, inBoot = false, forceFresh = false, mutRetry = 0 } = {}) {
  const epoch = S.authEpoch;
  const reqComp = S.compartment;
  const expectedUserId = S.user?.id || null;
  const reqCsrf = S.csrf;
  const hiddenSnap = S.hiddenSeq;
  const mutSnap = S.stateMutSeq;
  // web-r10 GA2, web-r11 GA1: 같은 탭, 세대, 상태 변경 세대에서 이미 진행 중인 동일 조회만 공유하고 쓰기나 복귀 뒤에는 새로 조회한다
  const cur = S.refreshInFlight;
  if (!forceFresh && cur && cur.epoch === epoch && cur.comp === reqComp && cur.vessel === vessel && cur.hiddenSeq === hiddenSnap && cur.mutSeq === mutSnap) {
    const shared = await cur.promise;
    if (!shared) return null;
    if (epoch !== S.authEpoch || reqComp !== S.compartment) return null;
    if (typeof shared.data?.user_id === 'string' && expectedUserId && shared.data.user_id !== expectedUserId) {
      throw new MotifError(409, 'SESSION_USER_MISMATCH', shared.data);
    }
    if (!deferApply && (!S.sessionMasked || inBoot) && !shared.applied && shared.seq >= S.appliedRefreshSeq) {
      S.eduLoadFailed = false;
      S.appliedRefreshSeq = shared.seq;
      shared.applied = true;
      applyState(shared.data);
    }
    return deferApply ? shared : shared.data;
  }
  const seq = ++S.refreshSeq;
  const entry = { seq, epoch, comp: reqComp, vessel, hiddenSeq: hiddenSnap, mutSeq: mutSnap, promise: null, mutStale: false };
  const task = (async () => {
    try {
      const data = await api(`/state?compartment=${encodeURIComponent(reqComp)}&vessel=${vessel}`);
      // web-r10 GA1: 서버가 내려준 user_id가 현재 세션 사용자와 다르면 상태를 적용하지 않고 즉시 세션 불일치로 중단한다
      if (typeof data?.user_id === 'string' && expectedUserId && data.user_id !== expectedUserId) {
        throw new MotifError(409, 'SESSION_USER_MISMATCH', data);
      }
      // GA1, A7, web-r10 GA2: 칸 전환이나 로그아웃, 더 최신 조회가 먼저 반영됐으면 늦게 온 옛 응답은 버린다
      if (seq < S.appliedRefreshSeq || seq !== S.refreshSeq || mutSnap !== S.stateMutSeq || epoch !== S.authEpoch || reqComp !== S.compartment) {
        // web-r12 GA4: 오직 상태 변경 세대 때문에 버린 응답인지 기록해 활성 탭 조회가 최신 상태로 다시 받게 한다
        entry.mutStale = seq >= S.appliedRefreshSeq && seq === S.refreshSeq && epoch === S.authEpoch && reqComp === S.compartment && mutSnap !== S.stateMutSeq;
        return null;
      }
      const result = { data, seq, epoch, comp: reqComp, vessel, applied: false };
      if (!deferApply && (!S.sessionMasked || inBoot)) {
        S.eduLoadFailed = false;
        S.appliedRefreshSeq = seq;
        result.applied = true;
        applyState(data);
      }
      return result;
    } catch (err) {
      // web-r11 GA2: 이전 세션이나 이전 토큰으로 보낸 조회의 늦은 실패는 세션 오류든 아니든 현재 세션에 넘기지 않고 버린다
      if (epoch !== S.authEpoch || (expectedUserId && S.user?.id !== expectedUserId) || (reqCsrf && S.csrf !== reqCsrf)) return null;
      if (err?.code === 'SESSION_USER_MISMATCH' || err?.code === 'CSRF_REJECTED') throw err;
      if (seq !== S.refreshSeq || mutSnap !== S.stateMutSeq || reqComp !== S.compartment) return null;
      if (vessel === 'education') {
        S.eduLoadFailed = true;
        if (S.vessel === 'education') renderEdu();
      }
      throw err;
    } finally {
      if (S.refreshInFlight === entry) S.refreshInFlight = null;
    }
  })();
  entry.promise = task;
  S.refreshInFlight = entry;
  const out = await task;
  if (!out) {
    // web-r12 GA4: 같은 세션, 같은 칸, 같은 활성 탭의 조회가 쓰기 응답 때문에만 버려졌으면 최대 2회 최신 조회를 다시 실행해 화면에 반영한다
    if (entry.mutStale && !deferApply && !inBoot && mutRetry < 2 && epoch === S.authEpoch && reqComp === S.compartment && S.user && vessel === (S.vessel === 'education' ? 'education' : 'voice')) {
      return refresh(vessel, { forceFresh: true, mutRetry: mutRetry + 1 });
    }
    return null;
  }
  return deferApply ? out : out.data;
}
function applyState(data) {
  if (!S.user || !data || data.ok !== true) return;
  if (typeof data.user_id === 'string' && S.user?.id && data.user_id !== S.user.id) return;
  if (typeof data.compartment === 'string' && data.compartment !== S.compartment) return;
  // web-r7 GA1, web-r8 GA1: 칸별 마지막 삭제 세대와 재시도 세대를 함께 비교해 다른 탭 삭제 뒤 복귀한 이전 세대 복원 초안이 새 세대로 전송되지 않게 비운다
  const comp = S.compartment;
  const sameComp = S.state?.compartment === comp;
  const prevWipeEpoch = sameComp ? S.state?.wipe_epoch : null;
  const prevKnownCompEpoch = S.lastWipeEpochByComp.get(comp);
  const wipeEpochChanged = sameComp && typeof data.wipe_epoch === 'number' && typeof prevWipeEpoch === 'number' && data.wipe_epoch !== prevWipeEpoch;
  const compEpochAdvanced = typeof data.wipe_epoch === 'number' && typeof prevKnownCompEpoch === 'number' && data.wipe_epoch !== prevKnownCompEpoch;
  if (typeof data.wipe_epoch === 'number') S.lastWipeEpochByComp.set(comp, data.wipe_epoch);
  S.refreshSeq += 1;
  S.appliedRefreshSeq = S.refreshSeq;
  S.state = data;
  // GA2, r4 Finding 2: /action의 vessel:'voice', edu:null 응답이 학습 탭의 S.edu를 지우지 않게 하되, 보호나 격리 또는 wipe_epoch 변경 시에는 즉시 비우고 재조회한다
  const sf = data.safety_flags || {};
  const eduQuarantined = Boolean(data.e2e_sealed_local_only || sf.storage_frozen_under_14 || sf.access_quarantined || data.age_status === 'minor_under_14');
  if (eduQuarantined) {
    S.edu = null;
    S.eduLoadFailed = false;
  } else if (data.vessel === 'education' || data.edu != null) {
    S.edu = data.edu ?? null;
    S.eduLoadFailed = false;
  }
  const savedRetry = S.pendingTextRetryByComp.get(comp);
  const retryEpochStale = Boolean(savedRetry && typeof data.wipe_epoch === 'number' && Number.isSafeInteger(savedRetry.expectedWipeEpoch) && savedRetry.expectedWipeEpoch !== data.wipe_epoch);
  if (retryEpochStale || wipeEpochChanged || compEpochAdvanced) {
    const draftKey = draftInputKey(comp);
    const savedDraft = S.draftInputs.get(draftKey);
    S.pendingTextRetryByComp.delete(comp);
    if (retryEpochStale || compEpochAdvanced) S.draftInputs.delete(draftKey);
    const input = $('textInput');
    if (input) {
      const curVal = input.value;
      const matchesRetry = Boolean(savedRetry && curVal.trim() === savedRetry.text);
      const matchesDraft = typeof savedDraft === 'string' && savedDraft.length > 0 && curVal === savedDraft;
      if (matchesRetry || ((wipeEpochChanged || compEpochAdvanced) && matchesDraft)) {
        input.value = '';
      }
    }
  }
  if (wipeEpochChanged) {
    if (data.vessel !== 'education' && data.edu == null) {
      S.edu = null;
      S.eduLoadFailed = false;
    }
  }
  if (data.catalyst !== undefined) S.catalyst = data.catalyst;
  setPendingWipe(data.pending_wipe || null);
  renderAll();
  if (wipeEpochChanged && !eduQuarantined && S.vessel === 'education' && data.vessel !== 'education' && data.edu == null) {
    refresh('education').catch(() => {});
  }
}
// GA1, GA3, GA4, GA5, GA8, Fable 설계 검토: 레이아웃 보존 고정 덮개 + inert + 세대 번호 + fail-closed 자동 1회 재시도
async function checkSessionSync({ force = false, mask = false, refreshState = false } = {}) {
  if (S.loggingOut) return;
  // web-r8 GA4, web-r9 GA1, Fable 설계 검토: boot나 sync 진행 중 복귀 이벤트는 병렬 /session 대신 재확인 및 상태 재조회 요구로 통합한다
  if (S.booting || S.sessionSyncing) {
    if (force) {
      S.sessionSyncQueued = true;
      S.sessionSyncNeedsRefresh = true;
      if (mask && (!$('app').hidden || S.sessionMasked)) setSessionMask(true);
    }
    return;
  }
  if (!S.user) return;
  const now = Date.now();
  if (!force && S.sessionSyncAt > 0 && now - S.sessionSyncAt < 3000) return;
  S.sessionSyncing = true;
  S.sessionSyncAt = now;
  const wantRefresh = Boolean(refreshState || S.sessionSyncNeedsRefresh);
  S.sessionSyncNeedsRefresh = false;
  let refreshed = false;
  const gen = ++S.sessionSyncGen;
  const prevUserId = S.user.id;
  const epoch = S.authEpoch;
  if (mask && (!$('app').hidden || S.sessionMasked)) setSessionMask(true);
  try {
    let session;
    try {
      session = await api('/session', { timeoutMs: 10_000 });
    } catch (firstErr) {
      if (firstErr?.status === 401 || firstErr?.code === 'AUTH_REQUIRED') throw firstErr;
      await new Promise(r => setTimeout(r, 600));
      if (epoch !== S.authEpoch || !S.user || S.loggingOut) return;
      session = await api('/session', { timeoutMs: 10_000 });
    }
    if (epoch !== S.authEpoch) return;
    if (typeof session?.csrfToken === 'string') S.csrf = session.csrfToken;
    if (!session?.authenticated) {
      const hadQueued = S.sessionSyncQueued;
      S.sessionSyncQueued = false;
      resetSessionState();
      S.user = null;
      if (hadQueued && !S.loggingOut) {
        await boot();
        return;
      }
      show('login');
      $('loginNote').textContent = T.errAuth;
      $('loginBtn').disabled = session?.loginAvailable === false;
      return;
    }
    // Fable 설계 검토: user.id가 누락된 비정상 응답도 fail-closed로 boot 재초기화에 넘긴다
    if (!session.user?.id || session.user.id !== prevUserId) {
      await boot();
      return;
    }
    // web-r9 GA1, web-r10 GA1/GA2/GA3, Fable 설계 검토: 상태 응답을 직전 세션 사용자와 묶어 검증하고, 실제 반영 성공 뒤 가림막을 푼 다음 서랍을 연다
    if (wantRefresh && gen === S.sessionSyncGen && !S.sessionSyncQueued && S.user) {
      let fresh = false;
      try {
        // web-r12 GA6: /session 확인이 끝난 뒤의 조회와 재시도는 모두 forceFresh로 새로 받아, /session 이전에 시작된 조회를 절대 재사용하지 않는다
        // web-r11 GA4, web-r12 GA7: 회사 칸 권한 회수는 첫 조회든 재조회든 같은 확인 흐름에서 개인 칸으로 옮겨 상태를 받아 검증하고 가림막 해제까지 마친다
        const fetchFresh = async () => {
          try {
            return await refresh(undefined, { deferApply: true, forceFresh: true });
          } catch (revokeErr) {
            if (revokeErr?.code !== 'COMPANY_ACCESS_REVOKED' || epoch !== S.authEpoch || !S.user) throw revokeErr;
            toast(T.errCompanyRevoked);
            S.pendingTextRetryByComp.delete('company');
            S.compartment = 'personal';
            resetCompartmentView();
            if ($('textInput')) $('textInput').value = S.draftInputs.get(draftInputKey('personal')) || '';
            return await refresh(undefined, { deferApply: true, forceFresh: true });
          }
        };
        let fetched = await fetchFresh();
        // web-r11 GA3: 같은 세션의 정상 쓰기 응답이 순번을 밀어 복귀 조회가 버려졌으면 최신 상태를 최대 2회 새로 받아 판단한다
        const sameSync = () => epoch === S.authEpoch && S.user && !S.sessionSyncQueued && !S.loggingOut;
        for (let retry = 0; retry < 2 && !fetched && sameSync(); retry++) {
          fetched = await fetchFresh();
        }
        if (epoch !== S.authEpoch || !S.user) return;
        if (fetched?.data) {
          const boundId = typeof fetched.data.user_id === 'string' ? fetched.data.user_id : null;
          if (boundId) {
            if (boundId !== prevUserId) {
              await boot();
              return;
            }
          } else {
            const verify = await api('/session', { timeoutMs: 10_000 });
            if (epoch !== S.authEpoch || !S.user) return;
            if (typeof verify?.csrfToken === 'string') S.csrf = verify.csrfToken;
            if (!verify?.authenticated) {
              const hadQueued = S.sessionSyncQueued;
              S.sessionSyncQueued = false;
              resetSessionState();
              S.user = null;
              if (hadQueued && !S.loggingOut) {
                await boot();
                return;
              }
              show('login');
              $('loginNote').textContent = T.errAuth;
              $('loginBtn').disabled = verify?.loginAvailable === false;
              return;
            }
            if (!verify.user?.id || verify.user.id !== prevUserId) {
              await boot();
              return;
            }
          }
          if (fetched.comp === S.compartment && (fetched.applied || fetched.seq >= S.appliedRefreshSeq)) {
            if (!fetched.applied) {
              S.eduLoadFailed = false;
              S.appliedRefreshSeq = fetched.seq;
              fetched.applied = true;
              applyState(fetched.data);
            }
            fresh = true;
          }
        }
      } catch (err) {
        if (epoch !== S.authEpoch || !S.user) return;
        if (err?.code === 'SESSION_USER_MISMATCH' || err?.status === 401 || err?.code === 'AUTH_REQUIRED' || err?.code === 'CSRF_REJECTED') {
          await boot();
          return;
        }
        await handleError(err);
      }
      if (epoch !== S.authEpoch || !S.user) return;
      refreshed = fresh;
      if (!fresh) {
        if (S.sessionMasked && gen === S.sessionSyncGen && !S.sessionSyncQueued) {
          setSessionMask(true, { failed: true });
        }
        return;
      }
    }
    if (gen === S.sessionSyncGen && !S.sessionSyncQueued && S.user) {
      setSessionMask(false);
      if (wantRefresh && refreshed && S.pendingWipe && !S.sessionSyncQueued) openDrawer();
    }
  } catch (err) {
    if (epoch !== S.authEpoch || !S.user) return;
    if (err?.status === 401 || err?.code === 'AUTH_REQUIRED') {
      const hadQueued = S.sessionSyncQueued;
      S.sessionSyncQueued = false;
      resetSessionState();
      S.user = null;
      if (hadQueued && !S.loggingOut) {
        await boot();
        return;
      }
      show('login');
      $('loginNote').textContent = T.errAuth;
      $('loginBtn').disabled = false;
      return;
    }
    if (S.sessionMasked && gen === S.sessionSyncGen && !S.sessionSyncQueued) {
      // fail-closed: 계정 확인 실패 시 이전 계정 대화를 다시 열지 않고 재확인 안내를 유지한다
      setSessionMask(true, { failed: true });
    }
  } finally {
    if (wantRefresh && !refreshed && epoch === S.authEpoch && S.user && !S.loggingOut) {
      S.sessionSyncNeedsRefresh = true;
    }
    S.sessionSyncing = false;
    if (S.sessionSyncQueued && !S.loggingOut) {
      const needRefresh = S.sessionSyncNeedsRefresh;
      S.sessionSyncQueued = false;
      S.sessionSyncNeedsRefresh = false;
      if (S.user) checkSessionSync({ force: true, mask: true, refreshState: needRefresh });
      else boot();
    }
  }
}
function renderAll() {
  renderNotices();
  renderComposer();
  renderCategories();
  if (S.vessel === 'education') renderEdu();
  if (S.vessel === 'catalyst') renderCatalyst();
  if (isDrawerOpen()) renderDrawer();
}

// ── 기능 탭 ──
function setVessel(vessel, load = true, force = false) {
  // A1, A4, CA1, CA4, GA5: 교육 조회가 실패했거나 보호 잠금이 아닌데 비어 있을 때만 재조회로 복구한다
  const sf = S.state?.safety_flags || {};
  const eduLocked = Boolean(S.state && (S.state.e2e_sealed_local_only || sf.storage_frozen_under_14 || sf.access_quarantined || S.state.locked));
  const needsEduRetry = vessel === 'education' && !S.edu && (S.eduLoadFailed || !eduLocked);
  if (!force && !needsEduRetry && S.vessel === vessel && !$(`panel-${vessel}`).hidden) return;
  // A1, A2, CA1: 탭이 바뀌면 마이크를 무조건 강제 중단하고 취소 발화는 전송하지 않는다
  if ((!force && S.vessel !== vessel) || S.listening) abortListening();
  S.vessel = vessel;
  for (const tab of document.querySelectorAll('.tab')) {
    const on = tab.dataset.vessel === vessel;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
  }
  for (const key of ['voice', 'education', 'catalyst']) $(`panel-${key}`).hidden = key !== vessel;
  $('dock').hidden = vessel === 'catalyst';
  renderAll();
  if (load) {
    refresh(vessel === 'education' ? 'education' : 'voice').catch(handleError);
  }
}
function onTabKey(event) {
  const tabs = [...document.querySelectorAll('.tab')];
  const i = tabs.indexOf(event.currentTarget);
  let next = -1;
  if (event.key === 'ArrowRight') next = (i + 1) % tabs.length;
  else if (event.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = tabs.length - 1;
  if (next < 0) return;
  event.preventDefault();
  tabs[next].focus();
  setVessel(tabs[next].dataset.vessel);
}

// ── 알림 줄(첫날 고지, E2E, 잠금, 만 14세, 주간 카드, 삭제 유예) ──
function renderNotices() {
  const box = $('notices');
  const st = S.state;
  if (!st) {
    // A3: 초기 /state 실패로 상태가 비어 있을 때도 재시도 단추를 제공해 복구 가능하게 둔다
    const emptySig = `empty:${S.user?.id || ''}`;
    if (S.noticeSig === emptySig) return;
    S.noticeSig = emptySig;
    box.replaceChildren(el('div', { class: 'note note-strong' },
      el('p', { class: 'note-text', text: UI.loadFailed }),
      el('div', { class: 'btn-row' }, btn(UI.retryLoad, e => run(() => refresh(), e.currentTarget), 'btn btn-strong'))));
    return;
  }
  const expired = S.pendingWipe ? remainingSeconds() <= 0 : false;
  const card = st.weekly_card;
  const showCard = !!(card?.needed && !st.locked && S.vessel !== 'catalyst');
  const showDay1 = S.vessel === 'voice' && storeGet(day1Key()) !== 'seen' && !st.e2e_sealed_local_only;
  const wipeCancelKey = S.pendingWipe?.wipe_id ? `${S.authEpoch}:${S.compartment}:${S.pendingWipe.wipe_id}` : '';
  const cancellingWipeNow = Boolean(wipeCancelKey && S.cancellingWipeSet.has(wipeCancelKey));
  // A4, GA4, CA1: 주간 카드의 CAS 3토큰과 칸, 계정을 서명에 포함해 갱신된 토큰이 항상 단추에 반영되게 한다
  const sig = JSON.stringify([
    S.user?.id || '',
    S.compartment,
    !!st.e2e_sealed_local_only,
    S.pendingWipe?.wipe_id || '',
    cancellingWipeNow,
    expired,
    !!(st.under_14_pending || st.lock_reason === 'pending_under_14_confirm'),
    !!st.locked,
    showCard,
    showCard ? card.wipe_epoch : null,
    showCard ? card.confirm_seq : null,
    showCard ? card.card_checkpoint_id : null,
    showDay1,
  ]);
  // A12, CA9: 알림 내용이 실제로 바뀔 때만 다시 그려 스크린리더 반복 낭독을 막는다
  if (sig === S.noticeSig) return;
  S.noticeSig = sig;
  box.replaceChildren();
  if (st.e2e_sealed_local_only) box.append(el('div', { class: 'note note-strong' }, el('p', { class: 'note-text', text: st.e2e_notice || T.e2eWebNotice })));
  if (S.pendingWipe) {
    box.append(el('div', { class: 'note note-alert' },
      el('p', { class: 'note-text', 'data-wipe-notice': '1', text: expired ? UI.wipeGraceExpired : T.wipeGraceNotice }),
      el('p', { class: 'countdown', 'data-countdown': '1', 'aria-live': 'off', text: countdownText() }),
      el('div', { class: 'btn-row' }, btn(T.wipeCancelBtn, e => cancelWipe(e.currentTarget), 'btn btn-strong', { disabled: cancellingWipeNow }))));
  } else if (st.under_14_pending || st.lock_reason === 'pending_under_14_confirm') {
    box.append(el('div', { class: 'note note-strong' },
      el('p', { class: 'note-text', text: T.under14ConfirmPrompt }),
      el('div', { class: 'btn-row' },
        btn(T.under14ConfirmYes, e => ageAction('confirm_under_14', e.currentTarget), 'btn btn-strong'),
        btn(T.under14ConfirmNo, e => ageAction('dismiss_under_14', e.currentTarget), 'btn btn-strong'))));
  } else if (st.locked) {
    box.append(el('div', { class: 'note' }, el('p', { class: 'note-text', text: T.errLocked })));
  }
  if (showCard) {
    box.append(el('div', { class: 'note' },
      el('p', { class: 'note-text', text: T.weeklyDriftPrompt }),
      el('div', { class: 'btn-row' },
        btn(T.weeklyDriftKeep, e => weeklyDecision('keep', card, e.currentTarget), 'btn btn-strong'),
        btn(T.weeklyDriftRollback, e => weeklyDecision('rollback', card, e.currentTarget), 'btn btn-strong'),
        btn(T.weeklyDriftAdjust, () => openDrawer('tone'), 'btn'))));
  }
  if (showDay1) {
    box.append(el('p', { class: 'note note-quiet', text: st.day1_notice || T.day1Notice }));
  }
}
async function ageAction(type, button) {
  const data = await run(() => post('/action', { type, compartment: S.compartment }), button);
  if (data) { applyState(data); toast(UI.done); }
}
async function weeklyDecision(decision, card, button) {
  // CAS 3토큰(wipe_epoch, confirm_seq, card_checkpoint_id)을 서버가 준 그대로 돌려보낸다
  const body = { type: 'weekly_card', compartment: S.compartment, decision, wipe_epoch: card.wipe_epoch, confirm_seq: card.confirm_seq, card_checkpoint_id: card.card_checkpoint_id };
  const data = await run(() => post('/action', body), button);
  if (data) { applyState(data); toast(UI.done); }
}

// ── 원버튼 음성과 입력 ──
function renderComposer() {
  const st = S.state;
  const sealed = st?.e2e_sealed_local_only === true;
  const box = $('ephemeral');
  // A3, r6 Q8: 칸별 이번만 대화 설정을 분리 보관해 다른 칸 토글 변경이나 E2E 왕복 뒤에도 원래 칸 설정을 복원한다
  if (sealed) { box.checked = true; box.disabled = true; } else { box.disabled = false; box.checked = Boolean(S.userEphemeralByComp[S.compartment]); }
  const prompt = $('orbPrompt');
  if (!SR) {
    prompt.textContent = T.voiceUnsupported;
    prompt.classList.add('is-muted');
    $('orb').disabled = true;
  } else {
    prompt.textContent = S.listening ? T.voiceListening : T.voiceIdlePrompt;
    prompt.classList.remove('is-muted');
  }
  $('orb').setAttribute('aria-pressed', String(S.listening));
  const stream = $(`stream-${S.vessel === 'education' ? 'education' : 'voice'}`);
  $('dock').classList.toggle('is-hero', S.vessel === 'voice' && stream.childElementCount === 0);
}
function toggleListening() {
  if (!SR) { toast(T.voiceUnsupported); $('textInput').focus(); return; }
  if (S.listening) { stopListening(); return; }
  const rec = new SR();
  const session = ++S.recSession;
  const origin = { compartment: S.compartment, vessel: S.vessel };
  S.recOrigin = origin;
  S.abortedRec = false;
  rec.lang = 'ko-KR';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  S.finals = [];
  const finalsByIndex = new Map();
  rec.onresult = event => {
    if (S.abortedRec || session !== S.recSession || S.compartment !== origin.compartment || S.vessel !== origin.vessel) return;
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const r = event.results[i];
      const alt = r[0];
      if (!alt) continue;
      if (r.isFinal) finalsByIndex.set(i, { text: alt.transcript, confidence: alt.confidence });
      else interim += alt.transcript;
    }
    S.finals = [...finalsByIndex.entries()].sort((a, b) => a[0] - b[0]).map(x => x[1]);
    // web-r7 GA2: 실제 새 음성 인식이 들어와 입력창을 덮을 때만 이전 초안의 재시도 정보를 비운다
    S.pendingTextRetryByComp.delete(S.compartment);
    $('textInput').value = (S.finals.map(f => f.text).join(' ') + ' ' + interim).trim();
  };
  rec.onerror = event => {
    if (S.abortedRec || session !== S.recSession) return;
    // CA3: 권한 거부, 무음, 마이크 장치 오류를 정직하게 분리 안내한다
    const code = event?.error || '';
    if (code === 'not-allowed' || code === 'service-not-allowed') toast(UI.micDenied);
    else if (code === 'no-speech') toast(UI.micNoSpeech);
    else if (code === 'audio-capture' || code === 'network') toast(UI.micDevice);
  };
  rec.onend = () => {
    const aborted = S.abortedRec || session !== S.recSession || S.compartment !== origin.compartment || S.vessel !== origin.vessel;
    const finals = S.finals;
    if (S.rec === rec) S.rec = null;
    if (session === S.recSession) {
      S.listening = false;
      S.finals = [];
      S.abortedRec = false;
      S.recOrigin = null;
      renderComposer();
    }
    // A2: 강제 취소되었거나 칸, 탭이 바뀌었으면 발화를 절대 전송하지 않는다
    if (aborted) return;
    const text = finals.map(f => String(f.text || '').trim()).filter(Boolean).join(' ');
    if (!text) return;
    // 브라우저가 준 확신도를 그대로 보낸다. Safari처럼 0을 주면 0 그대로 보내 서버가 0.70으로 정규화한다.
    const raw = finals.map(f => f.confidence);
    let confidence = null;
    if (raw.some(c => typeof c === 'number' && Number.isFinite(c))) {
      confidence = raw.some(c => !(typeof c === 'number' && c > 0)) ? 0 : raw.reduce((a, c) => a + c, 0) / raw.length;
      confidence = Math.min(1, Math.max(0, confidence));
    }
    // A6, GA5, CA2: 요청 중이거나 실패 시 음성 발화가 유실되지 않게 입력창 복원 경로를 탄다
    sendTurn(text, { inputMode: 'voice', confidence, restoreInput: true });
  };
  try {
    rec.start();
    S.rec = rec;
    S.listening = true;
  } catch {
    S.rec = null;
    S.listening = false;
    toast(UI.micDevice);
  }
  renderComposer();
}
function stopListening() {
  if (S.rec) { try { S.rec.stop(); } catch { /* 이미 멈춤 */ } }
}
// A2, GA3: 탭, 칸 전환, 로그아웃, 재기동 시 음성 인식을 강제 취소하고 인식 중 입력창 텍스트도 정리한다
function abortListening({ clearInput = true } = {}) {
  const wasListening = S.listening || Boolean(S.rec);
  S.recSession += 1;
  S.abortedRec = true;
  S.finals = [];
  S.listening = false;
  S.recOrigin = null;
  const rec = S.rec;
  S.rec = null;
  if (rec) {
    try { if (typeof rec.abort === 'function') rec.abort(); else rec.stop(); } catch { /* 이미 멈춤 */ }
  }
  if (clearInput && wasListening && $('textInput')) $('textInput').value = '';
  if ($('orb')) renderComposer();
}

function streamOf(vessel) { return $(`stream-${vessel === 'education' ? 'education' : 'voice'}`); }
function clearStreams() { streamOf('voice').replaceChildren(); streamOf('education').replaceChildren(); }
function bubble(who, text) {
  return el('div', { class: `bubble bubble-${who}` }, el('span', { class: 'bubble-meta', text: who === 'user' ? UI.you : UI.motif }), el('span', { text }));
}
function syncDockInset() {
  const dock = $('dock');
  const h = dock && !dock.hidden ? Math.ceil(dock.getBoundingClientRect().height) : 0;
  document.documentElement.style.setProperty('--dock-h', `${Math.max(240, h + 32)}px`);
}
function scrollToEnd(node) {
  syncDockInset();
  node.lastElementChild?.scrollIntoView({ block: 'end', behavior: 'smooth' });
}

async function sendTurn(text, { inputMode = 'text', confidence = null, ephemeral = null, restoreInput = false, clientRequestId = null, expectedWipeEpoch = null } = {}) {
  const value = String(text || '').trim();
  if (!value) return;
  const epoch = S.authEpoch;
  const reqComp = S.compartment;
  const vessel = S.vessel === 'education' ? 'education' : 'voice';
  if (!S.state && !S.busy) {
    await run(() => refresh(vessel));
  }
  if (epoch !== S.authEpoch || reqComp !== S.compartment || !S.user) return;
  // A9, CA5, A6, GA5: 요청 중이거나 상태가 없으면 말풍선을 추가하지 않고 입력창 발화를 지킨다
  if (S.busy || !S.state) {
    if (restoreInput && $('textInput') && !$('textInput').value) $('textInput').value = value;
    toast(UI.errBusy);
    return;
  }
  if (restoreInput) $('textInput').value = '';
  const stream = streamOf(vessel);
  const userBubble = bubble('user', value);
  const statusSeq = ++S.turnStatusSeq;
  S.turnStatusActive = true;
  stream.append(userBubble);
  const waitBubble = el('div', { class: 'bubble bubble-motif bubble-thinking', 'aria-hidden': 'true' },
    el('span', { class: 'bubble-meta', text: UI.motif }),
    el('span', { class: 'thinking-dots' }, el('i'), el('i'), el('i')));
  stream.append(waitBubble);
  const statusEl = $('turnStatus');
  if (statusEl) statusEl.textContent = UI.thinking;
  renderComposer();
  scrollToEnd(stream);
  // GA1: 최초 전송 시점의 이번만 대화 설정을 고정해 재시도 시 토글이 바뀌어도 원래 선택을 유지한다
  const isEphemeral = typeof ephemeral === 'boolean'
    ? (ephemeral || S.state.e2e_sealed_local_only === true)
    : ($('ephemeral').checked || S.state.e2e_sealed_local_only === true);
  if (!isEphemeral) storeSet(day1Key(), 'seen');
  // r4 Q7, r5 GA2, r5 GA8, r6 P1, srv5 GD3: 칸별 멱등 키와 원래 inputMode, confidence, wipe_epoch를 함께 보존해 유실 재전송을 안전하게 잇는다
  const savedRetry = !clientRequestId ? S.pendingTextRetryByComp.get(reqComp) : null;
  const matchSaved = Boolean(savedRetry
    && savedRetry.text === value
    && savedRetry.compartment === reqComp
    && savedRetry.vessel === vessel
    && savedRetry.ephemeral === isEphemeral);
  const effectiveInputMode = matchSaved ? savedRetry.inputMode : inputMode;
  const effectiveConfidence = matchSaved ? savedRetry.confidence : confidence;
  const effectiveWipeEpoch = Number.isSafeInteger(expectedWipeEpoch)
    ? expectedWipeEpoch
    : (matchSaved && Number.isSafeInteger(savedRetry.expectedWipeEpoch)
      ? savedRetry.expectedWipeEpoch
      : (Number.isSafeInteger(S.state?.wipe_epoch) ? S.state.wipe_epoch : null));
  const reqId = (typeof clientRequestId === 'string' && clientRequestId)
    ? clientRequestId
    : (matchSaved ? savedRetry.clientRequestId : newClientRequestId());
  S.pendingTextRetryByComp.delete(reqComp);
  const body = { compartment: reqComp, text: value, inputMode: effectiveInputMode, vessel, ephemeral: isEphemeral, localHour: new Date().getHours(), clientRequestId: reqId };
  if (effectiveWipeEpoch !== null) body.expectedWipeEpoch = effectiveWipeEpoch;
  if (effectiveInputMode === 'voice' && typeof effectiveConfidence === 'number') body.confidence = effectiveConfidence;
  // GA4, GA7: 외부 모델 턴은 서버 최악 인증 4회(30초)와 모델 응답(12초)을 합쳐도 여유 있게 기다린다
  let sendErr = null;
  let data = null;
  try {
    data = await run(() => post('/turn', body, { timeoutMs: 50_000 }), null, { onError: err => { sendErr = err; } });
    if (statusSeq === S.turnStatusSeq) S.turnStatusActive = false;
  } finally {
    waitBubble.remove();
    if (statusEl && statusEl.textContent === UI.thinking) statusEl.textContent = '';
  }
  if (statusSeq !== S.turnStatusSeq && S.turnStatusActive && statusEl && !statusEl.textContent) statusEl.textContent = UI.thinking;
  if (epoch !== S.authEpoch || reqComp !== S.compartment || !S.user) {
    userBubble.remove();
    return;
  }
  if (!data) {
    // A9, CA5, GA5, GA8, r4 Q7, r5 GA2: 재시도 불가능한 4xx나 409 충돌에서는 옛 ID를 버리고, 유실 재전송은 칸별로 원래 요청 모드를 보존한다
    const nonRetryable = Boolean(sendErr && (
      sendErr.status === 400 || sendErr.status === 403 || sendErr.status === 422
      || (sendErr.status === 409 && sendErr.data?.error?.retryable === false)
    ));
    const keepReqId = !nonRetryable;
    const input = $('textInput');
    if (restoreInput && input && !input.value.trim()) {
      userBubble.remove();
      input.value = value;
      if (keepReqId) {
        S.pendingTextRetryByComp.set(reqComp, {
          text: value,
          compartment: reqComp,
          vessel,
          ephemeral: isEphemeral,
          inputMode: effectiveInputMode,
          confidence: effectiveConfidence,
          expectedWipeEpoch: effectiveWipeEpoch,
          clientRequestId: reqId,
        });
      }
    } else {
      userBubble.classList.add('bubble-failed');
      const retryRow = el('div', { class: 'failed-row' },
        el('span', { text: UI.sendFailed }),
        btn(UI.retrySend, () => {
          if (S.busy) { toast(UI.errBusy); return; }
          userBubble.remove();
          retryRow.remove();
          sendTurn(value, { inputMode: effectiveInputMode, confidence: effectiveConfidence, ephemeral: isEphemeral, restoreInput: false, clientRequestId: keepReqId ? reqId : null, expectedWipeEpoch: keepReqId ? effectiveWipeEpoch : null });
        }, 'btn'));
      userBubble.after(retryRow);
      scrollToEnd(stream);
    }
    renderComposer();
    return;
  }
  stream.append(bubble('motif', data.reply_text || ''));
  if (data.memory_receipt?.event_ids?.length) stream.append(receiptRow(data.memory_receipt));
  if (data.action === 'confirm_high_impact' && data.pending_action?.type) stream.append(confirmCard(data, value));
  if (data.suggest_category_cards && !S.state?.persona?.category_chosen) S.showCategories = true;
  scrollToEnd(stream);
  // A2: 응답 대기 중 다른 탭으로 옮겼을 수 있으므로 현재 열린 탭(S.vessel)으로 서버 정본을 다시 받는다
  if (data.stored_event_ids?.length || data.under_14_detected || data.weekly_card?.needed) {
    refresh(S.vessel === 'education' ? 'education' : 'voice', { forceFresh: true }).catch(() => {});
  } else renderAll();
}
function receiptRow(receipt) {
  const prefix = receipt.prefix || T.receiptPrefix;
  const text = el('span', { class: 'receipt-text', text: `${prefix}: ${clean(receipt.summary_line)}` });
  const row = el('div', { class: 'receipt' }, text);
  const undo = btn(receipt.undo_label || T.receiptUndoBtn, async e => {
    const epoch = S.authEpoch;
    const reqComp = S.compartment;
    const data = await run(() => post('/action', { type: 'undo_receipt', compartment: reqComp, event_ids: receipt.event_ids }), e.currentTarget);
    if (!data || epoch !== S.authEpoch || reqComp !== S.compartment || !S.user) return;
    row.classList.add('is-undone');
    text.textContent = UI.undone;
    undo.remove();
    applyState(data);
  }, 'btn');
  row.append(undo);
  return row;
}
function confirmCard(data, text) {
  const intent = data.pending_action.type;
  // srv8 GE5, GE6: 서버가 확인창마다 발급한 1회용 confirm_id를 그대로 돌려보내 다른 확인창과 섞이지 않게 한다
  const confirmId = typeof data.pending_action.confirm_id === 'string' && data.pending_action.confirm_id ? data.pending_action.confirm_id : null;
  const openedWipeEpoch = Number.isSafeInteger(S.state?.wipe_epoch) ? S.state.wipe_epoch : null;
  const promptEl = el('p', { class: 'confirm-text', text: data.confirmation_prompt || '' });
  const card = el('div', { class: 'confirm', role: 'group' }, promptEl);
  // web-r12 GA5: 확인 카드를 닫을 때는 두 단추를 즉시 없애고 안내 문구만 남긴다
  const closeCard = message => {
    for (const b of row.querySelectorAll('button')) b.disabled = true;
    row.remove();
    promptEl.textContent = message;
    card.classList.add('is-closed');
  };
  const decide = async (decision, button) => {
    const epoch = S.authEpoch;
    const reqComp = S.compartment;
    const body = { type: 'confirm_voice_action', compartment: reqComp, intent, decision };
    if (intent !== 'wipe_all' && intent !== 'switch_casual_honorific') body.text = text;
    if (decision === 'confirm' && openedWipeEpoch !== null) body.expectedWipeEpoch = openedWipeEpoch;
    if (confirmId) body.confirm_id = confirmId;
    let failure = null;
    const res = await run(() => post('/action', body), button, { onError: err => { failure = err; } });
    if (epoch !== S.authEpoch || reqComp !== S.compartment || !S.user) return;
    if (!res) {
      // web-r12 GA5: 만료된 확인 카드는 확인이든 취소든 카드를 닫아 같은 오류가 반복되지 않게 한다
      // web-r13 GA4: WIPE_PENDING 같은 409는 카드가 아직 유효하므로 닫지 않고 버튼을 남겨 기존 유예를 취소한 뒤 다시 누를 수 있게 한다
      const code = String(failure?.code || '');
      const confirmDead = code === 'STATE_CHANGED_RETRY'
        || code === 'WIPE_ID_USED'
        || code === 'WIPE_ALREADY_CANCELLED'
        || code.includes('EXPIRED')
        || code.includes('INVALID_CONFIRM');
      if (failure && confirmDead) closeCard(UI.confirmExpired);
      return;
    }
    if (decision === 'cancel') closeCard(UI.confirmCancelled);
    else row.remove();
    applyState(res);
    if (decision === 'confirm') {
      if (intent === 'wipe_all') { toast(res.notice || T.wipeGraceNotice); openDrawer('wipe'); } else toast(UI.done);
    }
  };
  const row = el('div', { class: 'btn-row' },
    btn(T.voiceConfirmYes, e => decide('confirm', e.currentTarget), 'btn btn-strong'),
    btn(T.voiceConfirmNo, e => decide('cancel', e.currentTarget), 'btn'));
  card.append(row);
  return card;
}

function renderCategories() {
  const box = $('categories');
  const st = S.state;
  const visible = S.showCategories && S.vessel === 'voice' && st && !st.persona?.category_chosen && !st.locked && !st.e2e_sealed_local_only;
  box.hidden = !visible;
  if (!visible) return;
  box.replaceChildren(...(st.categories || []).slice(0, 6).map(cat => btn(clean(cat.label), async e => {
    const data = await run(() => post('/action', { type: 'select_category', compartment: S.compartment, categoryId: cat.id }), e.currentTarget);
    if (data) { S.showCategories = false; applyState(data); toast(UI.done); }
  }, 'chip')));
}

// ── 한국어 학습 ──
function renderEdu() {
  const box = $('edu');
  const edu = S.edu;
  // A8, CA10: 재렌더 전 교육 영역 안 포커스 또는 비활성화 직전 기억한 포커스 키를 복원한다
  const active = document.activeElement;
  let focusKey = box.contains(active) ? (active?.dataset?.focusKey || active?.id || null) : null;
  if (!focusKey && S.pendingFocus?.scope === 'edu') { focusKey = S.pendingFocus.key; S.pendingFocus = null; }
  box.replaceChildren();
  if (!edu) {
    // GA5, CA4: 보호 잠금이나 E2E 봉인으로 서버가 의도적으로 교육 프로필을 숨긴 상태는 오류 재시도 대신 보호 안내를 보여 준다
    const sf = S.state?.safety_flags || {};
    const protectedEmpty = Boolean(S.state && !S.eduLoadFailed && (S.state.e2e_sealed_local_only || sf.storage_frozen_under_14 || sf.access_quarantined || S.state.locked));
    if (protectedEmpty) {
      const msg = S.state.e2e_sealed_local_only ? (S.state.e2e_notice || T.e2eWebNotice) : UI.errLocked;
      box.append(el('section', { class: 'section' }, el('p', { class: 'section-note', text: msg })));
      return;
    }
    box.append(el('section', { class: 'section' },
      el('p', { class: 'section-note', text: UI.loadFailed }),
      el('div', { class: 'btn-row' }, btn(UI.retryLoad, e => run(() => refresh('education'), e.currentTarget), 'btn btn-strong', { 'data-focus-key': 'edu-retry' }))));
    return;
  }
  const profile = edu.profile || {};
  if (edu.minor_notice || edu.scope?.minor_safe_track) {
    box.append(el('div', { class: 'note note-strong' }, el('p', { class: 'note-text', text: T.eduMinorNotice })));
  }
  const pick = patch => async e => {
    const data = await run(() => post('/action', withEduStateGuard({ type: 'update_edu_profile', compartment: S.compartment, profile: patch })), e?.currentTarget);
    if (data) applyState(data);
    // A11: 실패 시 서버 실제 프로필 값으로 드롭다운을 되돌리고 성공 시 최신 반영
    renderEdu();
  };
  const tutors = (Array.isArray(edu.tutors) && edu.tutors.length ? edu.tutors : TUTORS).map(t => {
    const on = profile.tutorId === t.id;
    return el('button', { type: 'button', class: 'tutor', 'aria-pressed': String(on), 'data-focus-key': `tutor-${t.id}`, onclick: pick({ tutorId: t.id }) },
      el('span', { class: 'tutor-name', text: clean(t.name) }), el('span', { class: 'tutor-desc', text: UI.tutorPulse }));
  });
  tutors.push(el('button', { type: 'button', class: 'tutor', 'aria-pressed': String(!profile.tutorId), 'data-focus-key': 'tutor-none', onclick: pick({ tutorId: null }) },
    el('span', { class: 'tutor-name', text: UI.tutorNone }), el('span', { class: 'tutor-desc', text: UI.tutorNoneNote })));
  box.append(el('section', { class: 'section' }, el('h2', { class: 'section-title', text: T.eduTutorHeading }), el('div', { class: 'tutors' }, tutors)));

  const level = el('select', { class: 'select', id: 'eduLevel', 'data-focus-key': 'eduLevel' });
  for (let n = 0; n <= 6; n++) level.append(el('option', { value: String(n), text: n === 0 ? UI.levelStart : `TOPIK ${n}급` }));
  level.value = String(Number.isInteger(profile.topikLevel) ? profile.topikLevel : 0);
  // A11: select 이벤트 객체를 전달해 요청 중 비활성화한다
  level.addEventListener('change', e => pick({ topikLevel: Number(level.value) })(e));
  const lang = el('select', { class: 'select', id: 'eduLang', 'data-focus-key': 'eduLang' });
  for (const l of NATIVE_LANGS) lang.append(el('option', { value: l.id, text: l.label }));
  lang.value = NATIVE_LANGS.some(l => l.id === profile.nativeLang) ? profile.nativeLang : 'ko';
  lang.addEventListener('change', e => pick({ nativeLang: lang.value, nativeAssistAvailable: lang.value !== 'ko' })(e));
  box.append(el('section', { class: 'section' }, el('div', { class: 'fields' },
    el('label', { class: 'field', for: 'eduLevel' }, el('span', { class: 'field-label', text: T.eduLevelLabel }), level),
    el('label', { class: 'field', for: 'eduLang' }, el('span', { class: 'field-label', text: T.eduNativeLangLabel }), lang))));

  const items = Array.isArray(edu.strata?.items) ? edu.strata.items.slice(0, 3) : [];
  const list = el('ul', { class: 'reviews' });
  for (const item of items) {
    // CA16: band minLevel, maxLevel 정수 검증으로 0급, undefined 표시를 원천 차단한다
    let band = '';
    if (item.band && Number.isInteger(item.band.minLevel) && Number.isInteger(item.band.maxLevel)) {
      if (item.band.minLevel < 1) band = UI.levelStart;
      else band = item.band.minLevel === item.band.maxLevel ? `TOPIK ${item.band.minLevel}급` : `TOPIK ${item.band.minLevel}~${item.band.maxLevel}급`;
    }
    const why = item.reason === 'weak' ? UI.reasonWeak : item.reason === 'prerequisite' ? UI.reasonPre : UI.reasonFit;
    list.append(el('li', { class: 'review' },
      el('div', { class: 'review-main' }, el('span', { class: 'review-label', text: clean(item.label_ko) }), el('span', { class: 'review-meta', text: [band, why].filter(Boolean).join('  ') })),
      btn(UI.reviewDone, async e => {
        const data = await run(() => post('/action', withEduStateGuard({ type: 'record_edu_progress', compartment: S.compartment, nodeId: item.node_id, result: 'mastered' })), e.currentTarget);
        if (data) { applyState(data); renderEdu(); toast(UI.done); }
      }, 'btn btn-strong', { 'data-focus-key': `review-${item.node_id}` })));
  }
  box.append(el('section', { class: 'section' }, el('h2', { class: 'section-title', text: T.eduStrataHeading }),
    items.length ? list : el('p', { class: 'section-note', text: UI.reviewEmpty })));
  if (focusKey) {
    const target = box.querySelector(`[data-focus-key="${CSS.escape ? CSS.escape(focusKey) : focusKey}"]`) || $(focusKey);
    if (target && typeof target.focus === 'function') target.focus();
  }
}

// ── 제안과 초안 ──
function catalystNotice(snap) {
  // 서버 catalystSnapshot과 같은 분기: 보호 잠금 > 주간 상한(제안 있음 / 모두 확인) > 빈 상태
  if (!snap) return null;
  const active = (snap.proposals || []).filter(p => p.status !== 'dismissed' && p.status !== 'used');
  if (snap.guarded) return C.catalystGuarded;
  if (snap.weekly_cap_reached) return active.length ? C.catalystWeeklyCap : C.catalystWeeklyCapEmpty;
  if (!(snap.proposals || []).length) return C.catalystEmpty;
  return null;
}
function renderCatalyst() {
  const box = $('catalyst');
  box.replaceChildren();
  const snap = S.catalyst;
  const sealed = S.state?.e2e_sealed_local_only === true;
  const active = (snap?.proposals || []).filter(p => p.status !== 'dismissed' && p.status !== 'used');
  const refreshBtn = btn(C.catalystRefreshBtn, e => catalystAction({ action: 'refresh' }, e.currentTarget), active.length ? 'btn btn-strong' : 'cta',
    { disabled: sealed || snap?.guarded === true });
  box.append(el('div', { class: 'cat-head' },
    el('h2', { class: 'cat-title', text: C.catalystHeading }),
    el('p', { class: 'section-note', text: C.catalystNote }),
    refreshBtn));
  if (sealed) { box.append(el('div', { class: 'note note-strong' }, el('p', { class: 'note-text', text: T.errE2eSealed }))); return; }
  const notice = catalystNotice(snap);
  if (notice) box.append(el('div', { class: 'note' }, el('p', { class: 'note-text', text: notice })));
  // 제안마다 선완성 초안은 선택한 갈래 정본 1장(없으면 가장 최근 1장)을 보인다(srv3 GD5)
  for (const p of active) {
    const allDrafts = (snap.active_drafts || []).filter(d => d.proposal_id === p.proposal_id);
    const chosenId = S.selectedDrafts.get(p.proposal_id);
    const picked = (chosenId && allDrafts.find(d => d.draft_id === chosenId)) || allDrafts[allDrafts.length - 1] || null;
    box.append(proposalCard(p, picked ? [picked] : []));
  }
}
async function catalystAction(body, button) {
  const epoch = S.authEpoch;
  const reqComp = S.compartment;
  const data = await run(() => post('/catalyst', { compartment: reqComp, ...body }), button);
  if (!data || epoch !== S.authEpoch || reqComp !== S.compartment || !S.user) return null;
  S.refreshSeq += 1;
  if (data.draft?.draft_id && body?.proposal_id) S.selectedDrafts.set(body.proposal_id, data.draft.draft_id);
  if (data.catalyst) S.catalyst = data.catalyst;
  renderCatalyst();
  return data;
}
function proposalCard(p, drafts) {
  const card = el('article', { class: 'proposal', 'aria-label': clean(p.title) });
  card.append(el('h3', { class: 'proposal-title', text: clean(p.title) }));
  const minutes = Number.isFinite(p.estimated_time_min) ? `${p.estimated_time_min}${UI.minutes}` : '';
  card.append(el('dl', { class: 'facts' },
    el('dt', { text: C.catalystReasonLabel }), el('dd', { text: clean(p.reason_line) }),
    el('dt', { text: C.catalystMetaLabel }), el('dd', { text: [minutes, clean(p.estimated_cost_note)].filter(Boolean).join(', ') }),
    el('dt', { text: C.catalystDoneLabel }), el('dd', { text: clean(p.done_criteria) })));
  card.append(el('p', { class: 'map-prompt', text: C.catalystMapPrompt }));
  const branches = (p.branches || []).slice(0, 3);
  // A4, CA6: 재렌더 시 사용자가 고른 갈래 선택(S.pickedBranches)을 유지한다
  const savedBranch = S.pickedBranches.get(p.proposal_id);
  let selected = branches.some(b => b.branch_id === savedBranch)
    ? savedBranch
    : (branches.some(b => b.branch_id === p.accepted_branch_id) ? p.accepted_branch_id : null);
  const detail = el('div', { class: 'branch-detail', 'aria-live': 'polite' });
  const accept = btn(C.catalystAcceptBtn, e => catalystAction({ action: 'accept', proposal_id: p.proposal_id, branch_id: selected }, e.currentTarget), 'btn btn-strong', { disabled: !selected });
  const map = mindmap(p, branches, selected, id => {
    selected = id;
    S.pickedBranches.set(p.proposal_id, id);
    accept.disabled = false;
    paintDetail();
  });
  function paintDetail() {
    const b = branches.find(x => x.branch_id === selected);
    detail.replaceChildren();
    if (!b) return;
    detail.append(el('p', { class: 'note-text', text: clean(b.summary) }));
    if (Array.isArray(b.steps) && b.steps.length) detail.append(el('ol', {}, b.steps.map(s => el('li', { text: clean(s) }))));
  }
  paintDetail();
  card.append(map, detail, el('div', { class: 'btn-row' }, accept,
    btn(C.catalystDismissBtn, async e => {
      const data = await catalystAction({ action: 'dismiss', proposal_id: p.proposal_id, reason: 'not_now' }, e.currentTarget);
      if (data) S.pickedBranches.delete(p.proposal_id);
    }, 'btn')));
  for (const d of drafts) card.append(draftBlock(p, d));
  return card;
}
function wrapWords(text, max, lines) {
  const words = clean(text).split(/\s+/).filter(Boolean);
  const out = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ([...(cur + ' ' + w)].length <= max) cur += ' ' + w;
    else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  // 공백 없는 긴 단어도 최대 폭 안에서 잘라 넘침을 막는다(A7, CA11)
  const clipped = out.map(line => {
    const chars = [...line];
    return chars.length > max ? chars.slice(0, Math.max(1, max - 1)).join('') + '…' : line;
  });
  if (clipped.length > lines) {
    clipped.length = lines;
    const last = [...clipped[lines - 1]];
    clipped[lines - 1] = last.slice(0, Math.max(1, max - 1)).join('') + '…';
  }
  return clipped;
}
// 3갈래 시각 마인드맵: 넓은 화면은 가운데 노드에서 오른쪽으로, 좁은 화면은 위에서 아래로 뻗는다. 큰 글씨(A7)에서도 알약 넘침이 없다.
function mindmap(p, branches, selected, onPick) {
  const wide = window.matchMedia('(min-width: 640px)').matches;
  const large = document.documentElement.dataset.largeText === '1';
  const lineH = large ? 23 : 20;
  const titleLines = wrapWords(p.title, wide ? (large ? 8 : 9) : (large ? 14 : 18), 3);
  const nodes = [];
  const links = [];
  let root;
  if (wide) {
    const h = large ? 64 : 56;
    const step = large ? 78 : 72;
    const W = 560, H = Math.max(216, 16 + branches.length * step), cw = 172, ch = Math.max(76, titleLines.length * lineH + 28), cy = H / 2;
    root = svg('svg', { class: 'mindmap', viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': UI.branchPick });
    const center = svg('g', { class: 'mm-center' });
    center.append(svg('rect', { x: 1, y: cy - ch / 2, width: cw, height: ch, rx: 14 }));
    titleLines.forEach((line, i) => { const t = svg('text', { x: 1 + cw / 2, y: cy - ((titleLines.length - 1) * lineH) / 2 + i * lineH + 6, 'text-anchor': 'middle' }); t.textContent = line; center.append(t); });
    branches.forEach((b, i) => {
      const y = 8 + i * step, x = 286;
      links.push(svg('path', { class: 'mm-link', d: `M${1 + cw} ${cy} C ${230} ${cy}, ${240} ${y + h / 2}, ${x} ${y + h / 2}` }));
      nodes.push({ b, x, y, w: W - x - 1, h });
    });
    links.forEach(l => root.append(l));
    root.append(center);
  } else {
    const h = large ? 62 : 52;
    const step = large ? 74 : 64;
    const W = 340, cw = W - 2, ch = titleLines.length * lineH + 24, top = 1;
    const H = top + ch + 20 + branches.length * step;
    root = svg('svg', { class: 'mindmap', viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': UI.branchPick });
    const center = svg('g', { class: 'mm-center' });
    center.append(svg('rect', { x: 1, y: top, width: cw, height: ch, rx: 14 }));
    titleLines.forEach((line, i) => { const t = svg('text', { x: W / 2, y: top + 12 + i * lineH + (large ? 17 : 15), 'text-anchor': 'middle' }); t.textContent = line; center.append(t); });
    branches.forEach((b, i) => {
      const y = top + ch + 20 + i * step, x = 36;
      links.push(svg('path', { class: 'mm-link', d: `M18 ${top + ch} V ${y + h / 2 - 10} Q 18 ${y + h / 2}, 28 ${y + h / 2} H ${x}` }));
      nodes.push({ b, x, y, w: W - x - 1, h });
    });
    links.forEach(l => root.append(l));
    root.append(center);
  }
  const labelMax = wide ? (large ? 11 : 14) : (large ? 12 : 16);
  const groups = nodes.map(({ b, x, y, w, h }, i) => {
    const g = svg('g', { class: 'mm-node', tabindex: 0, role: 'button', 'aria-pressed': String(b.branch_id === selected), 'aria-label': clean(b.label) });
    g.append(svg('rect', { x, y, width: w, height: h, rx: h / 2 }));
    const labelLines = wrapWords(b.label, labelMax, 2);
    const bLineH = large ? 21 : 18;
    labelLines.forEach((line, li) => {
      const t = svg('text', { x: x + 20, y: y + h / 2 - ((labelLines.length - 1) * bLineH) / 2 + li * bLineH + 6 });
      t.textContent = line;
      g.append(t);
    });
    const choose = () => {
      groups.forEach((other, j) => {
        const on = j === i;
        other.classList.toggle('is-on', on);
        other.setAttribute('aria-pressed', String(on));
        links[j].classList.toggle('is-on', on);
      });
      onPick(b.branch_id);
    };
    g.addEventListener('click', choose);
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } });
    if (b.branch_id === selected) { g.classList.add('is-on'); links[i].classList.add('is-on'); }
    root.append(g);
    return g;
  });
  return root;
}
function draftBlock(p, d) {
  const id = `draft-${String(d.draft_id).replace(/[^A-Za-z0-9_-]/g, '')}`;
  const area = el('textarea', { id, spellcheck: 'false' });
  // A4, CA6: 재렌더 시 미저장 초안 편집본(S.draftEdits)을 복원한다
  area.value = S.draftEdits.has(d.draft_id) ? S.draftEdits.get(d.draft_id) : String(d.text || '');
  const count = el('span', { class: 'draft-count' });
  const paintCount = () => {
    const n = [...area.value].length;
    count.textContent = `${n.toLocaleString('ko-KR')} / ${DRAFT_MAX.toLocaleString('ko-KR')}${UI.draftCount}`;
    count.classList.toggle('is-over', n > DRAFT_MAX);
  };
  area.addEventListener('input', () => {
    S.draftEdits.set(d.draft_id, area.value);
    paintCount();
  });
  paintCount();
  const save = btn(C.catalystSaveEditBtn, async e => {
    const sentText = area.value;
    if ([...sentText].length > DRAFT_MAX) { toast(T.errDraftTooLong); return; }
    const data = await catalystAction({ action: 'edit', proposal_id: p.proposal_id, draft_id: d.draft_id, edited_text: sentText }, e.currentTarget);
    if (data && S.draftEdits.get(d.draft_id) === sentText) {
      S.draftEdits.delete(d.draft_id);
      renderCatalyst();
    }
  }, 'btn btn-strong');
  const copy = btn(C.catalystCopyDraftBtn, async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(area.value);
      ok = true;
    } catch {
      area.select();
      try { ok = document.execCommand('copy') === true; } catch { ok = false; }
    }
    toast(ok ? C.catalystCopied : UI.copyFailed);
  }, 'btn');
  const used = btn(C.catalystMarkUsedBtn, async e => {
    const sentText = area.value;
    const button = e.currentTarget;
    area.disabled = true;
    try {
      // CA4: 반영하지 않은 수정본이 있으면 먼저 저장한 뒤 사용 완료를 기록해 수정본 유실을 막는다
      if (S.draftEdits.has(d.draft_id) && sentText !== String(d.text || '')) {
        if ([...sentText].length > DRAFT_MAX) { toast(T.errDraftTooLong); return; }
        const saved = await catalystAction({ action: 'edit', proposal_id: p.proposal_id, draft_id: d.draft_id, edited_text: sentText }, button);
        if (!saved) return;
        if (S.draftEdits.get(d.draft_id) === sentText) S.draftEdits.delete(d.draft_id);
      }
      // human_confirmed: true는 서버가 이 단추를 누른 사람 확인으로 기록한다
      const data = await catalystAction({ action: 'mark_used', proposal_id: p.proposal_id, draft_id: d.draft_id }, button);
      if (data) {
        if (!S.draftEdits.has(d.draft_id) || S.draftEdits.get(d.draft_id) === sentText) S.draftEdits.delete(d.draft_id);
        toast(data.notice || C.catalystUsedDone);
      }
    } finally {
      if (area.isConnected) area.disabled = false;
    }
  }, 'btn', { disabled: d.used === true });
  return el('section', { class: 'draft' },
    el('label', { class: 'draft-title', for: id, text: `${C.catalystDraftHeading}: ${clean(d.title || p.title)}` }),
    area, count,
    el('div', { class: 'btn-row' }, save, copy, used),
    el('p', { class: 'human-notice', text: C.catalystHumanNotice }));
}

// ── 통째 삭제(2단계 30초 유예) ──
function setPendingWipe(pw) {
  S.pendingWipe = pw && pw.wipe_id ? pw : null;
  clearInterval(S.wipeTimer);
  S.wipeTimer = 0;
  if (!S.pendingWipe) return;
  const remaining = Number.isFinite(pw.remaining_ms) ? pw.remaining_ms : Math.max(0, Date.parse(pw.grace_until) - Date.now());
  S.wipeDeadline = Date.now() + Math.max(0, remaining || 0);
  S.wipeTimer = setInterval(tickWipe, 250);
}
function remainingSeconds() { return Math.max(0, Math.ceil((S.wipeDeadline - Date.now()) / 1000)); }
function countdownText() { return `${UI.remaining} ${String(remainingSeconds()).padStart(2, '0')}${UI.seconds}`; }
function tickWipe() {
  const left = remainingSeconds();
  for (const node of document.querySelectorAll('[data-countdown]')) node.textContent = countdownText();
  // CA13: 30초 만료 시 삭제 확정 단추와 유예 안내 문구를 즉시 전환한다
  for (const node of document.querySelectorAll('[data-finalize]')) {
    node.disabled = left > 0;
    node.textContent = left > 0 ? T.wipeFinalizeBtn : UI.wipeFinalizeNow;
  }
  for (const node of document.querySelectorAll('[data-wipe-notice]')) {
    node.textContent = left > 0 ? T.wipeGraceNotice : UI.wipeGraceExpired;
  }
  if (left <= 0) { clearInterval(S.wipeTimer); S.wipeTimer = 0; }
}
async function requestWipe(button) {
  const epoch = S.authEpoch;
  const reqComp = S.compartment;
  const data = await run(() => post('/wipe', { action: 'request', compartment: reqComp }), button);
  if (!data || epoch !== S.authEpoch || reqComp !== S.compartment || !S.user) return;
  setPendingWipe(data.pending_wipe);
  // A10: 서랍을 닫아도 잠금, 보호 상태가 즉시 보이게 로컬 잠금을 반영하고 서버 상태를 재조회한다
  if (S.state) S.state.locked = true;
  if (S.catalyst) S.catalyst.guarded = true;
  toast(data.notice || T.wipeGraceNotice);
  renderAll();
  renderDrawer();
  await refresh(undefined, { forceFresh: true }).catch(() => {});
}
async function cancelWipe(button) {
  const reqComp = S.compartment;
  const wipeId = S.pendingWipe?.wipe_id;
  if (!wipeId) return;
  const epoch = S.authEpoch;
  const cancelKey = `${epoch}:${reqComp}:${wipeId}`;
  if (S.cancellingWipeSet.has(cancelKey)) return;
  // CA1, GA2, GA3, GA6, A3, CA3, r4 Finding 1, Q6: 인증 세대+칸+wipe_id 단위 독립 취소 전송 및 종료 시 양쪽 취소 단추 즉시 재동기화
  S.cancellingWipeSet.add(cancelKey);
  if (button) button.disabled = true;
  let data = null;
  try {
    data = await post('/wipe', { action: 'cancel', compartment: reqComp, wipe_id: wipeId });
  } catch (err) {
    if (epoch === S.authEpoch && S.user) {
      const authErr = err?.status === 401 || err?.code === 'AUTH_REQUIRED' || err?.code === 'CSRF_REJECTED';
      if (authErr || reqComp === S.compartment) await handleError(err);
    }
    return;
  } finally {
    S.cancellingWipeSet.delete(cancelKey);
    if (button && button.isConnected) button.disabled = false;
    if (epoch === S.authEpoch && S.user) {
      renderNotices();
      if (isDrawerOpen()) renderDrawer();
    }
  }
  if (!data || epoch !== S.authEpoch || reqComp !== S.compartment || !S.user || S.pendingWipe?.wipe_id !== wipeId) return;
  const nextPw = data.pending_wipe || null;
  setPendingWipe(nextPw);
  if (S.state) {
    S.state.pending_wipe = nextPw;
    const sf = S.state.safety_flags || {};
    const stillLocked = Boolean(
      nextPw ||
      sf.storage_frozen_under_14 || sf.access_quarantined ||
      S.state.storage_frozen_under_14 || S.state.access_quarantined ||
      S.state.under_14_pending ||
      (S.state.lock_reason && S.state.lock_reason !== 'pending_wipe')
    );
    S.state.locked = stillLocked;
    if (nextPw) S.state.lock_reason = 'pending_wipe';
    else if (!stillLocked && S.state.lock_reason === 'pending_wipe') S.state.lock_reason = null;
  }
  if (S.catalyst) S.catalyst.guarded = Boolean(S.state?.locked || S.state?.e2e_sealed_local_only);
  S.noticeSig = '';
  toast(UI.done);
  renderAll();
  renderDrawer();
  await refresh(undefined, { forceFresh: true }).catch(handleError);
}
async function finalizeWipe(button) {
  if (!S.pendingWipe || remainingSeconds() > 0) return;
  const epoch = S.authEpoch;
  const reqComp = S.compartment;
  const data = await run(() => post('/wipe', { action: 'finalize', compartment: reqComp, wipe_id: S.pendingWipe.wipe_id }), button);
  if (!data || epoch !== S.authEpoch || reqComp !== S.compartment || !S.user) return;
  S.pendingTextRetryByComp.delete(reqComp);
  resetCompartmentView();
  S.draftInputs.delete(draftInputKey());
  if ($('textInput')) $('textInput').value = '';
  toast(UI.done);
  renderAll();
  renderDrawer();
  await refresh(undefined, { forceFresh: true }).catch(handleError);
  if (epoch === S.authEpoch && S.user) renderDrawer();
}

// ── 맞춤 설정 서랍 ──
function renderDrawer() {
  const drawer = $('drawer');
  const body = $('drawerBody');
  const st = S.state;
  // A8, CA10, r5 GA4: 서랍 재렌더 전 포커스 또는 비활성화 직전 기억한 포커스 키를 복원하되 차폐 중에는 포커스를 옮기지 않는다
  const hadFocus = !S.sessionMasked && !drawer.hidden && (drawer.contains(document.activeElement) || S.pendingFocus?.scope === 'drawer');
  let focusKey = drawer.contains(document.activeElement) ? (document.activeElement?.dataset?.focusKey || document.activeElement?.id || null) : null;
  if (!focusKey && S.pendingFocus?.scope === 'drawer') { focusKey = S.pendingFocus.key; S.pendingFocus = null; }
  body.replaceChildren();
  if (!st) {
    // A3: 초기 상태 조회 실패 상태에서도 서랍에서 다시 불러오기와 로그아웃이 가능하게 둔다
    body.append(
      el('section', { class: 'section' },
        el('p', { class: 'section-note', text: UI.loadFailed }),
        el('div', { class: 'btn-row' }, btn(UI.retryLoad, e => run(() => refresh(), e.currentTarget), 'btn btn-strong', { 'data-focus-key': 'retry-load' }))),
      el('section', { class: 'section' },
        el('h3', { class: 'section-title', text: UI.sectionAccount }),
        el('div', { class: 'btn-row' }, btn(T.logoutBtn, logout, 'btn btn-strong', { 'data-focus-key': 'logout' }))));
    return;
  }
  const seg = (items, current, onPick, label, prefix) => el('div', { class: 'seg', role: 'group', 'aria-label': label },
    items.map(([value, text]) => btn(text, e => onPick(value, e.currentTarget), '', { 'aria-pressed': String(current === value), 'data-focus-key': `${prefix}-${value}` })));

  body.append(el('section', { class: 'section', id: 'drawer-compartment' },
    el('h3', { class: 'section-title', text: UI.sectionCompartment }),
    seg([['personal', T.compartmentPersonal], ['company', T.compartmentCompany]], S.compartment, switchCompartment, UI.sectionCompartment, 'comp')));

  const honorific = st.persona?.honorific === 'casual' ? 'casual' : 'polite';
  body.append(el('section', { class: 'section', id: 'drawer-tone' },
    el('h3', { class: 'section-title', text: UI.sectionTone }),
    seg([['polite', UI.polite], ['casual', UI.casual]], honorific, async (mode, button) => {
      if (mode === honorific) return;
      // 반말 전환은 이 단추를 직접 누른 명시 요청으로만 보낸다
      const data = await run(() => post('/action', { type: 'set_honorific', compartment: S.compartment, mode, explicit_user_request: true }), button);
      if (data) { applyState(data); toast(UI.done); }
    }, UI.sectionTone, 'tone')));

  const adultConsentOn = S.compartment === 'personal'
    ? (st.age_status === 'adult' && st.sensitive_derived_consent === true)
    : st.age_status === 'adult';
  const canConfirmAdult = (st.age_status === 'unknown' || (S.compartment === 'personal' && st.age_status === 'adult')) && !st.under_14_pending && !st.locked;
  if (adultConsentOn || canConfirmAdult) {
    body.append(el('section', { class: 'section' },
      el('h3', { class: 'section-title', text: UI.sectionAdult }),
      adultConsentOn ? el('p', { class: 'section-note', text: UI.adultOn })
        : el('div', { class: 'btn-row' }, btn(T.adultConfirmChip, async e => {
          const data = await run(() => post('/action', {
            type: 'confirm_adult',
            compartment: S.compartment,
            ...(S.compartment === 'personal' ? { sensitive_derived_consent: true } : {}),
          }), e.currentTarget);
          if (data) { applyState(data); toast(UI.done); }
        }, 'chip', { 'aria-pressed': 'false', 'data-focus-key': 'adult-confirm' }))));
  }

  body.append(el('section', { class: 'section' },
    el('h3', { class: 'section-title', text: UI.sectionModel }),
    el('p', { class: 'section-note', text: T.autoModelNote })));

  const wipe = el('section', { class: 'section', id: 'drawer-wipe' }, el('h3', { class: 'section-title', text: UI.sectionWipe }));
  if (S.pendingWipe) {
    const expired = remainingSeconds() <= 0;
    const fin = btn(expired ? UI.wipeFinalizeNow : T.wipeFinalizeBtn, e => finalizeWipe(e.currentTarget), 'btn danger', { 'data-finalize': '1', 'data-focus-key': 'wipe-finalize', disabled: !expired });
    const cancelKey = `${S.authEpoch}:${S.compartment}:${S.pendingWipe.wipe_id}`;
    wipe.append(el('p', { class: 'note-text', 'data-wipe-notice': '1', text: expired ? UI.wipeGraceExpired : T.wipeGraceNotice }),
      el('p', { class: 'countdown', 'data-countdown': '1', 'aria-live': 'off', text: countdownText() }),
      el('div', { class: 'btn-row' }, btn(T.wipeCancelBtn, e => cancelWipe(e.currentTarget), 'btn btn-strong', { 'data-focus-key': 'wipe-cancel', disabled: S.cancellingWipeSet.has(cancelKey) }), fin));
  } else {
    wipe.append(el('div', { class: 'btn-row' }, btn(T.wipeRequestBtn, e => requestWipe(e.currentTarget), 'btn danger', { 'data-focus-key': 'wipe-request' })));
  }
  body.append(wipe);

  body.append(el('section', { class: 'section' },
    el('h3', { class: 'section-title', text: UI.sectionAccount }),
    el('div', { class: 'btn-row' }, btn(T.logoutBtn, logout, 'btn btn-strong', { 'data-focus-key': 'logout' }))));

  if (hadFocus) {
    const target = (focusKey && (drawer.querySelector(`[data-focus-key="${CSS.escape ? CSS.escape(focusKey) : focusKey}"]`) || $(focusKey)))
      || drawer.querySelector('[data-focus-key="wipe-cancel"]')
      || $('drawerClose');
    if (target && !target.disabled && typeof target.focus === 'function') target.focus();
    else $('drawerClose').focus();
  }
}
async function switchCompartment(next, button) {
  if (next === S.compartment) return;
  abortListening({ clearInput: true });
  await run(async () => {
    // GA7, GA3, GA4, A5: 전용 순번(switchSeq)으로 탭 조회와 분리하고, 적용 직전 진행 중 음성 인식도 강제 중단하며, 401은 즉시 로그인 전환한다
    const prevComp = S.compartment;
    const requestedVessel = S.vessel === 'education' ? 'education' : 'voice';
    const sw = ++S.switchSeq;
    const epoch = S.authEpoch;
    try {
      const data = await api(`/state?compartment=${encodeURIComponent(next)}&vessel=${requestedVessel}`);
      if (sw !== S.switchSeq || epoch !== S.authEpoch || !S.user) return;
      abortListening({ clearInput: true });
      if ($('textInput')) {
        const prevVal = $('textInput').value;
        S.draftInputs.set(draftInputKey(prevComp), prevVal);
        const prevSaved = S.pendingTextRetryByComp.get(prevComp);
        if (prevSaved && prevVal.trim() !== prevSaved.text) S.pendingTextRetryByComp.delete(prevComp);
      }
      S.compartment = next;
      S.refreshSeq += 1;
      clearStreams();
      clearPanelDom();
      S.edu = null;
      S.catalyst = null;
      S.draftEdits.clear();
      S.pickedBranches.clear();
      S.noticeSig = '';
      if ($('textInput')) $('textInput').value = S.draftInputs.get(draftInputKey(next)) || '';
      applyState(data);
      if (S.vessel === 'education' && !S.edu) refresh('education').catch(handleError);
    } catch (err) {
      if (epoch !== S.authEpoch || !S.user) return;
      if (err?.status === 401 || err?.code === 'AUTH_REQUIRED' || err?.code === 'CSRF_REJECTED') {
        await handleError(err);
      } else if (err?.code === 'COMPANY_ACCESS_REVOKED') toast(T.errCompanyRevoked);
      else toast(errorText(err));
    }
  }, button, { checkCompartment: false });
  if (S.user) renderDrawer();
}
function openDrawer(focusSection = null) {
  if (!S.sessionMasked) S.drawerReturn = document.activeElement;
  renderDrawer();
  $('settingsBtn').setAttribute('aria-expanded', 'true');
  // r5 GA5, r5 GA9: 세션 차폐 중에는 서랍과 가림막을 노출하거나 포커스를 옮기지 않고 차폐 해제 시 복원 상태만 갱신한다
  if (S.sessionMasked) {
    if (S.maskHiddenPrior.size > 0) {
      S.maskHiddenPrior.set($('drawer'), false);
      S.maskHiddenPrior.set($('scrim'), false);
      $('drawer').hidden = true;
      $('scrim').hidden = true;
    } else {
      $('drawer').hidden = false;
      $('scrim').hidden = false;
    }
    return;
  }
  $('drawer').hidden = false;
  $('scrim').hidden = false;
  const target = focusSection ? $(`drawer-${focusSection}`) : null;
  if (target) {
    target.scrollIntoView({ block: 'start' });
    // A8: 지정 구역으로 스크롤한 뒤 상단 닫기 단추로 튀지 않게 구역 안 첫 조작 요소에 초점을 둔다
    const first = target.querySelector('button:not([disabled]), select, textarea, input');
    if (first && typeof first.focus === 'function') first.focus({ preventScroll: true });
    else $('drawerClose').focus();
  } else {
    $('drawerClose').focus();
  }
}
function closeDrawer() {
  if (!isDrawerOpen()) return;
  $('drawer').hidden = true;
  $('scrim').hidden = true;
  if (S.sessionMasked && S.maskHiddenPrior.has($('drawer'))) {
    S.maskHiddenPrior.set($('drawer'), true);
    S.maskHiddenPrior.set($('scrim'), true);
  }
  $('settingsBtn').setAttribute('aria-expanded', 'false');
  const back = S.drawerReturn;
  S.drawerReturn = null;
  if (!S.sessionMasked && back && back.isConnected && typeof back.focus === 'function') back.focus();
}
function trapDrawer(event) {
  if (S.sessionMasked || $('drawer').hidden) return;
  if (event.key === 'Escape') { event.preventDefault(); closeDrawer(); return; }
  if (event.key !== 'Tab') return;
  const items = [...$('drawer').querySelectorAll('button:not([disabled]), select, textarea, input, [tabindex="0"]')];
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  // A8, CA10: 초점이 서랍 바깥에 있더라도 Tab 입력을 서랍 안으로 가둔다
  if (!$('drawer').contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); return; }
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

// ── 묶기 ──
function wire() {
  applyLook();
  // GA1: /motif/?login=failed 복귀 시 로그인 실패 안내를 표시하고 주소를 정리한다
  if (new URLSearchParams(window.location.search).get('login') === 'failed') {
    S.loginFailed = true;
    try { window.history.replaceState(null, '', '/motif/'); } catch { /* ignore */ }
  }
  $('ephemeral').addEventListener('change', event => {
    if (!S.state?.e2e_sealed_local_only) S.userEphemeralByComp[S.compartment] = Boolean(event.currentTarget.checked);
  });
  $('largeTextBtn').addEventListener('click', () => {
    storeSet('motif.largeText', document.documentElement.dataset.largeText === '1' ? '0' : '1');
    applyLook();
    syncDockInset();
    if (S.vessel === 'catalyst') renderCatalyst();
    saveLook();
  });
  $('themeBtn').addEventListener('click', () => {
    storeSet('motif.theme', document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
    applyLook();
    saveLook();
  });
  window.addEventListener('pageshow', event => {
    if ($('loginBtn') && !$('login').hidden) $('loginBtn').disabled = false;
    if (S.user && (event?.persisted || S.sessionSyncAt === 0)) {
      checkSessionSync({ force: true, mask: Boolean(event?.persisted) });
    }
  });
  window.addEventListener('online', () => {
    if (S.sessionMasked && S.user && !S.loggingOut) {
      checkSessionSync({ force: true, mask: true });
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      S.sessionSyncAt = 0;
      S.hiddenSeq += 1;
      S.refreshInFlight = null;
      return;
    }
    if (document.visibilityState === 'visible') {
      // web-r11 GA1: 숨겨진 동안 시작된 조회도 복귀 뒤에는 공유하지 않는다
      S.hiddenSeq += 1;
      S.refreshInFlight = null;
      if (S.user) checkSessionSync({ force: true, mask: true, refreshState: true });
      else if (S.booting) { if (!S.loggingOut) { S.sessionSyncQueued = true; S.sessionSyncNeedsRefresh = true; } }
      else if (!S.loggingOut && !$('login').hidden) boot();
    }
  });
  if (typeof ResizeObserver === 'function' && $('dock')) {
    new ResizeObserver(() => syncDockInset()).observe($('dock'));
  }
  $('settingsBtn').addEventListener('click', () => openDrawer());
  $('settingsBtn').setAttribute('aria-expanded', 'false');
  $('drawerClose').addEventListener('click', closeDrawer);
  $('scrim').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', trapDrawer);
  $('loginBtn').addEventListener('click', login);
  for (const tab of document.querySelectorAll('.tab')) {
    tab.addEventListener('click', () => setVessel(tab.dataset.vessel));
    tab.addEventListener('keydown', onTabKey);
  }
  $('orb').addEventListener('click', toggleListening);
  $('composer').addEventListener('submit', event => {
    event.preventDefault();
    if (S.sessionMasked) return;
    const input = $('textInput');
    const text = input.value;
    // A5, GA6: 녹음 중 보내기 제출 시 음성 인식을 먼저 강제 중단해 중복 전송을 차단한다
    abortListening({ clearInput: false });
    if (!text.trim()) return;
    sendTurn(text, { inputMode: 'text', restoreInput: true });
  });
  // web-r7 GA3: 입력창 내용을 직접 수정하거나 공백 포함 새 문장으로 교체하면 이전 요청 ID를 재사용하지 않는다
  $('textInput').addEventListener('input', () => {
    S.pendingTextRetryByComp.delete(S.compartment);
  });
  $('textInput').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); $('composer').requestSubmit(); }
  });
  let wasWide = window.matchMedia('(min-width: 640px)').matches;
  window.addEventListener('resize', () => {
    const wide = window.matchMedia('(min-width: 640px)').matches;
    if (wide !== wasWide) { wasWide = wide; if (S.vessel === 'catalyst') renderCatalyst(); }
  });
  boot();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
