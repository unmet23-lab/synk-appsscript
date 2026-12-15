export const NOTICE_BOARD_TEXT = Object.freeze({
  transient: '저장하지 않은 공고와 점검 결과는 화면을 벗어나거나 앱을 닫으면 사라집니다. 이어서 준비하려면 목록에 저장해 두세요.',
  savedTitle: '보관한 준비 목록',
  savedCount: '{count} / {max}건',
  savedLoading: '보관한 준비 목록을 불러오는 중입니다.',
  savedEmpty: '보관한 공고가 없습니다. 공고를 확인하고 제목과 마감일을 저장하면 이어서 준비할 수 있습니다.',
  retryList: '목록 다시 읽기',
  deadlineBoth: '마감이 가까운 공고 {imminent}건, 지난 공고 {overdue}건이 있습니다. 정확한 마감 시각은 공식 원문에서 확인하세요.',
  deadlineImminent: '마감이 가까운 공고가 {imminent}건 있습니다. 정확한 마감 시각은 공식 원문에서 확인하세요.',
  deadlineOverdue: '마감일이 지난 공고가 {overdue}건 있습니다. 필요 없는 공고는 삭제할 수 있습니다.',
  deadlineNone: '마감일 미입력',
  deadlineToday: '{date} · 오늘 마감 (D-Day)',
  deadlineNear: '{date} · 마감 {days}일 전 (D-{days})',
  deadlineLeft: '{date} · 마감 {days}일 전 (D-{days})',
  deadlinePast: '{date} · 마감 지남 ({days}일 경과)',
  badgeToday: '오늘 마감',
  badgeNear: 'D-{days} 마감 임박',
  badgeLeft: 'D-{days}',
  badgePast: '마감 지남',
  badgeOpen: '열림',
  badgeVersionStale: '정본 변경 · 재검토 필요',
  remindOn: '마감 알림 켜짐',
  remindOff: '마감 알림 꺼짐',
  savedProgress: '체크 {done}개 보관',
  savedProgressActive: '{total}개 중 {done}개 준비 완료',
  savedProgressStale: '체크 {done}개 보관 (현재 정본으로 재검토 필요)',
  sourceBizinfo: '기업마당',
  openSaved: '이어 쓰기',
  recheckSaved: '현재 정본으로 재검토',
  openOfficial: '공식 원문 보기',
  openingOfficial: '원문 여는 중',
  removeSaved: '삭제',
  removeConfirmPrompt: '이 공고와 보관된 체크 진도를 이 PC의 준비 목록에서 삭제할까요?',
  removeConfirmBtn: '삭제 확인',
  removingBtn: '삭제 중',
  cancelBtn: '취소',
  recTitle: '관련 지원사업 추천',
  recSource: '기업마당 공고 기준',
  recFetchedAt: '기업마당 {time} 조회, 5분 동안 유지',
  recRefresh: '다시 찾기',
  recRefreshing: '찾는 중',
  recDisclaimer: '기업마당 최근 3쪽 최대 45건의 제목과 분야에서 업종과 상품에 맞는 공고를 접수 예정까지 포함해 찾습니다. 목록은 5분간 유지되며 자격과 마감은 공식 원문에서 확인하세요.',
  recLoading: '기업마당 최근 공고에서 관련 사업을 찾고 있습니다.',
  recNoPlan: '사업계획서에 업종이나 상품을 저장하면 기업마당에서 관련 공고를 자동으로 찾습니다.',
  recEmpty: '읽어 온 기업마당 최근 3쪽 최대 45건 안에는 맞는 공고가 없습니다. 공고 원문을 아래에 직접 붙여 넣어 주세요.',
  recSourceError: '기업마당에 연결하지 못했습니다. 인터넷을 확인해 다시 찾거나 공고 원문 직접 입력과 보관 목록을 이용해 주세요.',
  recFormatError: '기업마당 목록을 제대로 읽지 못했습니다. 잠시 후 다시 찾거나 공고 원문을 아래에 직접 붙여 넣어 주세요.',
  recConflict: '저장한 사업계획서가 바뀌었습니다. 내용을 확인한 뒤 다시 찾기를 눌러 주세요.',
  recUnavailable: '지금은 추천 공고를 불러올 수 없습니다. 공고 원문을 아래에 직접 붙여 넣어 주세요.',
  recError: '추천 공고를 불러오지 못했습니다. 잠시 후 다시 찾기를 눌러 주세요.',
  candMatched: '일치 단어 {words}',
  candPeriodFallback: '신청 기간 원문 확인',
  candNoDeadline: '마감일 미정(원문 확인)',
  candSavedBadge: '보관됨',
  pickCandidate: '대조에 가져오기',
  overwritePrompt: '편집 중이거나 아직 저장하지 않은 다른 공고 내용이 있습니다. 「{title}」 내용으로 덮어쓸까요?',
  overwriteFallbackTitle: '선택한 공고',
  overwriteConfirm: '덮어쓰기',
  saveSecTitle: '이 PC에 준비 목록 보관',
  modeUnsaved: '미저장 임시 상태',
  modeSaved: '준비 목록에 보관됨',
  modeReview: '정본 변경됨 · 재검토 필요',
  modeUnlinkedEdit: '원문 수정됨 · 새 항목으로 저장',
  reviewRequiredNotice: '보관한 뒤 사업계획서가 바뀌어 최신 내용으로 다시 비교했습니다. 준비 항목을 확인하고 저장하면 새 기준으로 반영됩니다.',
  titleLabel: '공고 제목',
  titlePlaceholder: '보관할 공고 제목 (1~100자)',
  deadlineLabel: '신청 마감일 (한국 날짜)',
  deadlinePlaceholder: 'YYYY-MM-DD',
  deadlineOptionalHint: '오늘 날짜는 {today}이며 마감일이 정해지지 않았다면 비워 두세요.',
  deadlineInvalidHint: 'YYYY-MM-DD 형식의 실제 한국 날짜로 입력해 주세요.',
  remindLabel: '마감 3일 전부터 당일까지 앱이 열려 있을 때 알림 받기',
  remindNote: '마감일을 입력해야 알림을 켤 수 있습니다. 컴퓨터 알림이 꺼져 있어도 목록에서 확인되며 정확한 마감 시각은 공식 원문에서 확인하세요.',
  sourceLinked: '연결된 공식 원문: 기업마당',
  unlinkSource: '수동 공고로 전환',
  editConflict: '다른 창에서 이 공고의 보관 내용이 먼저 변경되어 저장을 멈췄습니다. 수정 취소나 이어 쓰기로 최신 내용을 반영한 뒤 다시 저장해 주세요.',
  saveNewBtn: '준비 목록에 저장',
  saveUpdateBtn: '변경 사항 저장',
  saveReviewBtn: '재검토 결과 저장',
  saveSavedBtn: '보관됨 (체크 자동 반영)',
  savingBtn: '저장 중',
  cancelEditBtn: '수정 취소',
  saving: '준비 목록에 저장하는 중입니다.',
  saved: '이 PC의 회원 준비 목록에 저장했습니다. 이제 체크를 바꿀 때마다 자동으로 반영됩니다.',
  updated: '보관한 공고의 설정과 진도를 저장했습니다.',
  savingCheck: '체크 변경 사항을 저장하는 중입니다.',
  savedCheck: '체크 진도를 준비 목록에 반영했습니다.',
  removed: '선택한 공고를 준비 목록에서 삭제했습니다.',
  removedUnlinked: '현재 열어 둔 공고를 준비 목록에서 삭제했습니다. 다시 보관하려면 새로 저장해 주세요.',
  openedSource: '공식 공고문 페이지를 열었습니다. 실제 지원 자격과 제출 마감 시각을 원문에서 확인해 주세요.',
  openSourceFailed: '공식 공고문을 열지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.',
  invalidTitle: '공고 제목을 1자 이상 100자 이하로 입력해 주세요.',
  invalidDeadline: '신청 마감일은 YYYY-MM-DD 형식의 유효한 한국 날짜로 입력하거나 비워 두세요.',
  capacityError: '준비 목록은 회원당 최대 30건까지 보관할 수 있습니다. 필요 없는 공고를 삭제한 뒤 다시 저장해 주세요.',
  boardConflict: '다른 창에서 준비 목록이 먼저 변경되어 최신 목록을 다시 불러왔습니다. 내용을 확인한 뒤 다시 시도해 주세요.',
  versionConflict: '저장한 사업계획서 정본 버전이 바뀌었습니다. 최신 정본으로 다시 대조한 뒤 저장해 주세요.',
  corruptError: '이 PC의 준비 목록 파일이 손상되어 기존 기록을 보호하기 위해 빈 목록으로 덮어쓰지 않고 수정을 멈췄습니다.',
  secretError: '인증키나 민감한 비밀 정보로 보이는 문자열이 포함되어 저장할 수 없습니다. 해당 내용을 제거한 뒤 다시 시도해 주세요.',
  storageError: '이 PC의 준비 목록 파일을 읽거나 저장하지 못했습니다. 저장 공간을 확인한 뒤 다시 시도해 주세요.',
  noPlanSave: '저장된 사업계획서 정본의 업종이나 상품을 확인할 수 없습니다. 정본을 먼저 저장한 뒤 다시 대조해 주세요.',
  valueError: '입력한 제목, 마감일 또는 공고 원문 형식을 확인한 뒤 다시 시도해 주세요.',
  saveFailed: '준비 목록에 반영하지 못했습니다. 잠시 후 다시 시도해 주세요.',
  checkSaveFailed: '체크 상태를 저장하지 못해 직전 진도로 되돌렸습니다. 다시 시도해 주세요.',
  removeFailed: '선택한 공고를 삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.',
  listStorageError: '이 PC의 보관된 준비 목록을 읽지 못했습니다. 수동 대조는 계속 사용할 수 있습니다.',
  listUnavailable: '이 환경에서는 준비 목록 보관 기능을 사용할 수 없습니다.',
});

const MAX_SAVED_ITEMS = 30;
const MAX_TITLE_LEN = 100;
const DAY_MS = 86400000;
const KST_OFFSET_MS = 9 * 3600 * 1000;
const STAMP_RE = /^[0-9a-f]{32}$/;
const SOURCE_ID_RE = /^PBLN_[0-9]{1,24}$/;
const YMD_RE = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;
const AUTH_FAIL = new Set(['UNAUTHENTICATED', 'SIGNED_OUT', 'AUTH_CHANGED', 'FORBIDDEN', 'NO_SESSION', 'SIGN_IN_REQUIRED']);

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const validStamp = v => typeof v === 'string' && STAMP_RE.test(v);
const isAuthFail = r => isObj(r) && r.ok === false && (r.authenticated === false || AUTH_FAIL.has(r.code));

function fmt(tpl, vars) {
  return String(tpl).replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) => (Object.hasOwn(vars, k) ? String(vars[k]) : ''));
}

export function prepKeyOf(prep) {
  const kind = typeof prep?.kind === 'string' && prep.kind ? prep.kind : 'source';
  const line = Number.isInteger(prep?.line) && prep.line > 0 ? prep.line : 0;
  return `${kind}@${line}`;
}

export function checkedKeysFromResult(res) {
  if (!isObj(res) || !Array.isArray(res.preparation) || !(res.checked instanceof Set)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < res.preparation.length; i += 1) {
    if (!res.checked.has(i)) continue;
    const key = prepKeyOf(res.preparation[i]);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

export function kstTodayYmd(nowMs = Date.now()) {
  const base = Number.isFinite(nowMs) ? nowMs : Date.now();
  const d = new Date(base + KST_OFFSET_MS);
  const y = String(d.getUTCFullYear()).padStart(4, '0');
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseYmdUtc(ymd) {
  if (typeof ymd !== 'string') return null;
  const m = YMD_RE.exec(ymd);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const ms = Date.UTC(year, month - 1, day);
  const d = new Date(ms);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return ms;
}

export function isValidYmd(ymd) {
  return parseYmdUtc(ymd) !== null;
}

export function deadlineInfo(deadline, today) {
  if (!deadline) {
    return { state: 'none', days: null, label: NOTICE_BOARD_TEXT.deadlineNone, badge: '' };
  }
  const dMs = parseYmdUtc(deadline);
  const tMs = parseYmdUtc(today) ?? parseYmdUtc(kstTodayYmd());
  if (dMs === null || tMs === null) {
    return { state: 'invalid', days: null, label: String(deadline), badge: '' };
  }
  const days = Math.round((dMs - tMs) / DAY_MS);
  if (days < 0) {
    const past = Math.abs(days);
    return {
      state: 'overdue',
      days,
      label: fmt(NOTICE_BOARD_TEXT.deadlinePast, { date: deadline, days: past }),
      badge: NOTICE_BOARD_TEXT.badgePast,
    };
  }
  if (days === 0) {
    return {
      state: 'imminent',
      days: 0,
      label: fmt(NOTICE_BOARD_TEXT.deadlineToday, { date: deadline }),
      badge: NOTICE_BOARD_TEXT.badgeToday,
    };
  }
  if (days <= 3) {
    return {
      state: 'imminent',
      days,
      label: fmt(NOTICE_BOARD_TEXT.deadlineNear, { date: deadline, days }),
      badge: fmt(NOTICE_BOARD_TEXT.badgeNear, { days }),
    };
  }
  return {
    state: 'upcoming',
    days,
    label: fmt(NOTICE_BOARD_TEXT.deadlineLeft, { date: deadline, days }),
    badge: fmt(NOTICE_BOARD_TEXT.badgeLeft, { days }),
  };
}

function formatKstTime(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const d = new Date(ms + KST_OFFSET_MS);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function suggestTitleFromText(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return '';
  const lines = rawText.split(/\r\n?|\n/);
  for (const line of lines) {
    const cleaned = line.replace(/[\r\n\t]+/g, ' ').trim();
    if (cleaned) return cleaned.slice(0, MAX_TITLE_LEN);
  }
  return '';
}

function normalizeSavedItem(raw) {
  if (!isObj(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;
  const title = typeof raw.title === 'string' ? raw.title.replace(/[\r\n\t]+/g, ' ').trim().slice(0, MAX_TITLE_LEN) : '';
  const text = typeof raw.text === 'string' ? raw.text : '';
  const deadline = typeof raw.deadline === 'string' && isValidYmd(raw.deadline.trim()) ? raw.deadline.trim() : '';
  const remind = Boolean(deadline && raw.remind === true);
  const checked = Array.isArray(raw.checked)
    ? raw.checked.filter(x => typeof x === 'string' && x.includes('@'))
    : [];
  const sourceId = typeof raw.sourceId === 'string' && SOURCE_ID_RE.test(raw.sourceId.trim()) ? raw.sourceId.trim() : '';
  const planVersion = Number.isInteger(raw.planVersion) && raw.planVersion >= 0 ? raw.planVersion : null;
  const updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0;
  return {
    id,
    title: title || suggestTitleFromText(text) || id,
    text,
    deadline,
    remind,
    checked,
    sourceId,
    planVersion,
    updatedAt,
  };
}

function normalizeCandidate(raw) {
  if (!isObj(raw)) return null;
  const sourceId = typeof raw.sourceId === 'string' && SOURCE_ID_RE.test(raw.sourceId.trim()) ? raw.sourceId.trim() : '';
  const title = typeof raw.title === 'string' ? raw.title.replace(/[\r\n\t]+/g, ' ').trim() : '';
  const text = typeof raw.text === 'string' ? raw.text : '';
  if (!title && !text.trim()) return null;
  const deadline = typeof raw.deadline === 'string' && isValidYmd(raw.deadline.trim()) ? raw.deadline.trim() : '';
  const period = typeof raw.period === 'string' ? raw.period.replace(/[\r\n\t]+/g, ' ').trim() : '';
  const agency = typeof raw.agency === 'string' ? raw.agency.replace(/[\r\n\t]+/g, ' ').trim() : '';
  const matched = Array.isArray(raw.matched)
    ? raw.matched.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim())
    : [];
  return {
    sourceId,
    title: title || suggestTitleFromText(text),
    deadline,
    period,
    agency,
    matched,
    text: text || title,
  };
}

function setAttr(node, key, val) {
  const s = String(val);
  node.setAttribute(key, s);
  if (key.startsWith('data-') && node.dataset) {
    const prop = key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    try { node.dataset[prop] = s; } catch { /* 읽기 전용 가짜 DOM 대비 */ }
  }
}

function setDisabled(node, off) {
  const v = Boolean(off);
  node.disabled = v;
  if (v) node.setAttribute('disabled', '');
  else if (typeof node.removeAttribute === 'function') node.removeAttribute('disabled');
}

function setChecked(node, on) {
  const v = Boolean(on);
  node.checked = v;
  if (v) node.setAttribute('checked', '');
  else if (typeof node.removeAttribute === 'function') node.removeAttribute('checked');
}

function setHidden(node, hide) {
  const v = Boolean(hide);
  node.hidden = v;
  if (v) node.setAttribute('hidden', '');
  else if (typeof node.removeAttribute === 'function') node.removeAttribute('hidden');
}

function replaceKids(parent, ...kids) {
  const flat = kids.flat(Infinity).filter(k => k != null && k !== false && k !== '');
  if (typeof parent.replaceChildren === 'function') {
    parent.replaceChildren(...flat);
    return;
  }
  while (parent.firstChild) parent.removeChild(parent.firstChild);
  for (const kid of flat) parent.appendChild(kid);
}

function el(doc, tag, attrs = {}, ...kids) {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    const s = v === true ? '' : String(v);
    if (k === 'class') node.className = s;
    else if (k === 'text') node.textContent = s;
    else if (k === 'id') { node.id = s; node.setAttribute('id', s); }
    else if (k === 'type') { try { node.type = s; } catch { /* 읽기 전용 대비 */ } node.setAttribute('type', s); }
    else if (k === 'for') { try { node.htmlFor = s; } catch { /* 읽기 전용 대비 */ } node.setAttribute('for', s); }
    else if (k === 'placeholder') { try { node.placeholder = s; } catch { /* 읽기 전용 대비 */ } node.setAttribute('placeholder', s); }
    else if (k === 'maxlength') { try { node.maxLength = Number(s); } catch { /* 읽기 전용 대비 */ } node.setAttribute('maxlength', s); }
    else setAttr(node, k, s);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false || kid === '') continue;
    node.appendChild(typeof kid === 'object' && (kid.nodeType || kid.tagName) ? kid : doc.createTextNode(String(kid)));
  }
  return node;
}

function applyStatusNode(node, msg, tone = 'info') {
  if (!msg) {
    if (node.textContent !== '') node.textContent = '';
    setHidden(node, true);
    return;
  }
  if (node.textContent !== msg) node.textContent = msg;
  setAttr(node, 'data-tone', tone);
  setAttr(node, 'role', tone === 'info' ? 'status' : 'alert');
  setHidden(node, false);
}

export function createSolioNoticeBoard({
  doc = globalThis.document,
  noticeBoard = null,
  getPlanState = null,
  getEditorState = null,
  onLoadEntry = null,
  onSyncView = null,
  onAuthFail = null,
  onConflict = null,
} = {}) {
  let disposed = false;
  let boardEpoch = 0;
  let listSeq = 0;
  let recSeq = 0;
  let mutSeq = 0;
  let openSeq = 0;

  let listLoading = false;
  let listLoadedStamp = '';
  let listAttemptKey = '';
  let listError = '';
  let boardCorrupt = false;
  let revision = 0;
  let today = kstTodayYmd();
  let items = [];

  let recLoading = false;
  let recAutoKey = '';
  let recState = 'idle';
  let recFetchedAt = 0;
  let candidates = [];

  let linkedId = '';
  let linkedText = '';
  let linkedBase = null;
  let candBase = null;
  let hadLinkedBeforeEdit = false;
  let dayTimer = null;
  const savedBtnRefs = new Map();
  const candBtnRefs = new Map();
  let draftTitle = '';
  let draftDeadline = '';
  let draftRemind = false;
  let draftSourceId = '';
  let titleTouched = false;

  let savingItem = false;
  let savingCheck = false;
  let removingId = '';
  let confirmRemoveId = '';
  let openingSourceId = '';
  let pendingOverwrite = null;

  let boardStatus = '';
  let boardStatusTone = 'info';
  let saveStatus = '';
  let saveStatusTone = 'info';

  let titleComposing = false;
  let deadlineComposing = false;
  let renderedSavedSig = '';
  let renderedCandSig = '';

  function getPlan() {
    return typeof getPlanState === 'function' ? (getPlanState() || {}) : {};
  }

  function getEd() {
    return typeof getEditorState === 'function'
      ? (getEditorState() || { open: false, text: '', comparing: false, copying: false, activeResult: null })
      : { open: false, text: '', comparing: false, copying: false, activeResult: null };
  }

  function focusSafe(node) {
    if (!node || node.disabled) return;
    try { node.focus({ preventScroll: true }); } catch { /* 초점 미지원 대비 */ }
  }

  function restoreFocusIfLost(fallbackNode, detachedTrigger = null) {
    const target = typeof fallbackNode === 'function' ? fallbackNode() : fallbackNode;
    const active = doc?.activeElement;
    if (!active || active === doc?.body || active.isConnected === false || (detachedTrigger && active === detachedTrigger)) {
      focusSafe(target);
    }
  }

  function activeLinkedItem() {
    if (!linkedId) return null;
    const found = items.find(x => x.id === linkedId) || null;
    if (!found) return null;
    if (linkedText && found.text !== linkedText) return null;
    return found;
  }

  function sameCheckedList(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  function snapshotItem(item) {
    if (!item) return null;
    return {
      id: item.id,
      title: item.title,
      text: item.text,
      deadline: item.deadline,
      remind: Boolean(item.deadline && item.remind),
      checked: Array.isArray(item.checked) ? item.checked.slice() : [],
      sourceId: item.sourceId || '',
      planVersion: item.planVersion,
    };
  }

  function projectedCheckedKeys(prepList, rawKeys) {
    if (!Array.isArray(prepList) || !Array.isArray(rawKeys)) return [];
    const keySet = new Set(rawKeys);
    const out = [];
    const seen = new Set();
    for (let i = 0; i < prepList.length; i += 1) {
      const key = prepKeyOf(prepList[i]);
      if (keySet.has(key) && !seen.has(key)) {
        seen.add(key);
        out.push(key);
      }
    }
    return out;
  }

  function isVersionStaleItem(existing, targetVersion) {
    return Boolean(existing && existing.planVersion !== null && targetVersion !== null && existing.planVersion !== targetVersion);
  }

  function hasLinkedConflict(existing = activeLinkedItem()) {
    if (!existing || !linkedBase || linkedBase.id !== existing.id) return false;
    return existing.title !== linkedBase.title ||
      existing.text !== linkedBase.text ||
      existing.deadline !== linkedBase.deadline ||
      Boolean(existing.deadline && existing.remind) !== linkedBase.remind ||
      (existing.sourceId || '') !== linkedBase.sourceId ||
      existing.planVersion !== linkedBase.planVersion ||
      !sameCheckedList(existing.checked, linkedBase.checked);
  }

  function isReviewCheckDirty(existing = activeLinkedItem()) {
    if (!existing) return false;
    const resTarget = getEd().activeResult;
    if (!resTarget || resTarget.text !== existing.text) return false;
    if (!isVersionStaleItem(existing, resTarget.expectedVersion)) return false;
    const baseKeys = linkedBase && linkedBase.id === existing.id ? linkedBase.checked : existing.checked;
    return !sameCheckedList(projectedCheckedKeys(resTarget.preparation, baseKeys), checkedKeysFromResult(resTarget));
  }

  function isMetaDirty() {
    const existing = activeLinkedItem();
    if (!existing) return false;
    const base = linkedBase && linkedBase.id === existing.id ? linkedBase : existing;
    const cleanTitle = draftTitle.replace(/[\r\n\t]+/g, ' ').trim();
    const cleanDeadline = draftDeadline.trim();
    const cleanRemind = Boolean(cleanDeadline && isValidYmd(cleanDeadline) && draftRemind);
    const cleanSourceId = SOURCE_ID_RE.test(draftSourceId) ? draftSourceId : '';
    return cleanTitle !== base.title ||
      cleanDeadline !== base.deadline ||
      cleanRemind !== Boolean(base.deadline && base.remind) ||
      cleanSourceId !== (base.sourceId || '');
  }

  function hasUnsavedDraftChanges() {
    const ed = getEd();
    const hasChecked = Boolean(ed.activeResult && ed.activeResult.checked && ed.activeResult.checked.size > 0);
    if (candBase) {
      return ed.text !== candBase.text ||
        draftTitle !== candBase.title ||
        draftDeadline !== candBase.deadline ||
        draftRemind !== candBase.remind ||
        draftSourceId !== candBase.sourceId ||
        hasChecked;
    }
    return (typeof ed.text === 'string' && ed.text.trim() !== '') ||
      draftTitle.trim() !== '' ||
      draftDeadline.trim() !== '' ||
      draftRemind ||
      Boolean(draftSourceId) ||
      hasChecked;
  }

  function clearDayTimer() {
    if (dayTimer !== null) {
      clearTimeout(dayTimer);
      dayTimer = null;
    }
  }

  function msUntilNextKstMidnight(nowMs = Date.now()) {
    const base = Number.isFinite(nowMs) ? nowMs : Date.now();
    const elapsed = (((base + KST_OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS;
    return Math.max(50, DAY_MS - elapsed);
  }

  function isActionLocked() {
    return savingItem || savingCheck || removingId !== '';
  }

  /* ── 상단 영역: 보관한 준비 목록 + 기업마당 관련 지원사업 추천 + 덮어쓰기 확인 ── */
  const topRoot = el(doc, 'div', { class: 'sdz-nboard-top', 'data-board': 'top' });

  const savedCountEl = el(doc, 'span', { class: 'sdz-nboard-count sdz-num', 'data-board': 'saved-count', text: fmt(NOTICE_BOARD_TEXT.savedCount, { count: 0, max: MAX_SAVED_ITEMS }) });
  const retryListBtn = el(doc, 'button', {
    type: 'button',
    class: 'sdz-text sdz-nboard-retry',
    'data-board-action': 'retry-list',
    'data-k': 'notice:retry-list',
    text: NOTICE_BOARD_TEXT.retryList,
  });
  setHidden(retryListBtn, true);
  const savedHead = el(doc, 'div', { class: 'sdz-nboard-head' },
    el(doc, 'div', { class: 'sdz-nboard-head-main' },
      el(doc, 'h4', { class: 'sdz-nboard-title', text: NOTICE_BOARD_TEXT.savedTitle }),
      savedCountEl),
    retryListBtn);
  const deadlineSummaryEl = el(doc, 'p', { class: 'sdz-nboard-summary', 'data-board': 'deadline-summary', 'data-tone': 'warn', role: 'status' });
  setHidden(deadlineSummaryEl, true);
  const savedStatusEl = el(doc, 'p', { class: 'sdz-nboard-status', 'data-board': 'saved-status', 'data-tone': 'info', role: 'status', 'aria-live': 'polite' });
  setHidden(savedStatusEl, true);
  const savedBodyHost = el(doc, 'div', { class: 'sdz-nboard-body', 'data-board': 'saved-body' });
  const savedSection = el(doc, 'section', { class: 'sdz-nboard-sec', 'data-board': 'saved-section' },
    savedHead,
    deadlineSummaryEl,
    savedStatusEl,
    savedBodyHost);

  const recSourceEl = el(doc, 'span', { class: 'sdz-nboard-source', 'data-board': 'rec-source', text: NOTICE_BOARD_TEXT.recSource });
  const refreshBtn = el(doc, 'button', {
    type: 'button',
    class: 'sdz-btn sdz-nboard-refresh',
    'data-board-action': 'recommend-refresh',
    'data-k': 'notice:recommend-refresh',
    text: NOTICE_BOARD_TEXT.recRefresh,
  });
  const recHead = el(doc, 'div', { class: 'sdz-nboard-head' },
    el(doc, 'div', { class: 'sdz-nboard-head-main' },
      el(doc, 'h4', { class: 'sdz-nboard-title', text: NOTICE_BOARD_TEXT.recTitle }),
      recSourceEl),
    refreshBtn);
  const recDisclaimerEl = el(doc, 'p', { class: 'sdz-nboard-fine', 'data-board': 'rec-disclaimer', text: NOTICE_BOARD_TEXT.recDisclaimer });
  const recBodyHost = el(doc, 'div', { class: 'sdz-nboard-body', 'data-board': 'rec-body' });
  const recSection = el(doc, 'section', { class: 'sdz-nboard-sec', 'data-board': 'recommend-section', 'data-rec-state': 'idle' },
    recHead,
    recDisclaimerEl,
    recBodyHost);

  const overwriteTextEl = el(doc, 'p', { class: 'sdz-nboard-confirm-text', 'data-board': 'overwrite-text' });
  const confirmOverwriteBtn = el(doc, 'button', {
    type: 'button',
    class: 'sdz-btn sdz-nboard-confirm-btn',
    'data-board-action': 'confirm-overwrite',
    'data-k': 'notice:confirm-overwrite',
    text: NOTICE_BOARD_TEXT.overwriteConfirm,
  });
  const cancelOverwriteBtn = el(doc, 'button', {
    type: 'button',
    class: 'sdz-text sdz-nboard-cancel-btn',
    'data-board-action': 'cancel-overwrite',
    'data-k': 'notice:cancel-overwrite',
    text: NOTICE_BOARD_TEXT.cancelBtn,
  });
  const overwriteBox = el(doc, 'div', {
    class: 'sdz-nboard-confirm',
    'data-board': 'overwrite-confirm',
    role: 'group',
    'aria-label': NOTICE_BOARD_TEXT.overwriteConfirm,
  }, overwriteTextEl, el(doc, 'div', { class: 'sdz-nboard-confirm-acts' }, confirmOverwriteBtn, cancelOverwriteBtn));
  setHidden(overwriteBox, true);

  let overwriteHost = topRoot;
  replaceKids(topRoot, savedSection, recSection, overwriteBox);

  function placeOverwriteBox(nextHost) {
    const host = nextHost || topRoot;
    if (overwriteHost === host && (!('parentNode' in overwriteBox) || overwriteBox.parentNode === host)) return;
    const prev = overwriteBox.parentNode || overwriteHost;
    if (prev && prev !== host && typeof prev.removeChild === 'function') {
      try { prev.removeChild(overwriteBox); } catch { /* 분리 대비 */ }
    }
    if (host && typeof host.appendChild === 'function') {
      host.appendChild(overwriteBox);
      overwriteHost = host;
    }
  }

  function getCandRefs(key, sourceId = '') {
    if (key && candBtnRefs.has(key)) return candBtnRefs.get(key);
    if (sourceId) {
      for (const v of candBtnRefs.values()) {
        if (v.sourceId === sourceId) return v;
      }
    }
    return null;
  }

  function resolveOverwriteHost(task = pendingOverwrite) {
    if (!task) return topRoot;
    if (task.anchorKind === 'saved') return savedBtnRefs.get(task.anchorKey)?.rowEl || savedSection;
    if (task.anchorKind === 'cand') return getCandRefs(task.anchorKey, task.sourceId)?.rowEl || recSection;
    return topRoot;
  }

  function resolveOverwriteTrigger(task) {
    if (!task) return null;
    if (task.anchorKind === 'saved') return savedBtnRefs.get(task.anchorKey)?.openBtn || null;
    if (task.anchorKind === 'cand') return getCandRefs(task.anchorKey, task.sourceId)?.pickBtn || null;
    return null;
  }

  function revealOverwriteBox() {
    if (typeof overwriteBox.scrollIntoView === 'function') {
      try { overwriteBox.scrollIntoView({ block: 'nearest' }); } catch { /* 스크롤 미지원 대비 */ }
    }
    focusSafe(cancelOverwriteBtn);
  }

  /* ── 하단 영역: 대조 결과 보관 설정 폼 (고정 노드로 IME 및 초점 보존) ── */
  const saveModeEl = el(doc, 'span', { class: 'sdz-nboard-mode', 'data-board': 'save-mode', 'data-mode': 'unsaved', text: NOTICE_BOARD_TEXT.modeUnsaved });
  const saveHead = el(doc, 'div', { class: 'sdz-nboard-head' },
    el(doc, 'h4', { class: 'sdz-nboard-title', text: NOTICE_BOARD_TEXT.saveSecTitle }),
    saveModeEl);
  const reviewAlertEl = el(doc, 'p', {
    class: 'sdz-nboard-review-alert',
    'data-board': 'review-required',
    role: 'alert',
    text: NOTICE_BOARD_TEXT.reviewRequiredNotice,
  });
  setHidden(reviewAlertEl, true);

  const titleInput = el(doc, 'input', {
    id: 'sdz-nboard-title',
    type: 'text',
    class: 'sdz-input sdz-nboard-input',
    maxlength: String(MAX_TITLE_LEN),
    placeholder: NOTICE_BOARD_TEXT.titlePlaceholder,
    'data-board-field': 'title',
    'data-k': 'notice:board-title',
  });
  const titleField = el(doc, 'div', { class: 'sdz-nboard-field' },
    el(doc, 'label', { class: 'sdz-label', for: 'sdz-nboard-title', text: NOTICE_BOARD_TEXT.titleLabel }),
    titleInput);

  const deadlineInput = el(doc, 'input', {
    id: 'sdz-nboard-deadline',
    type: 'text',
    class: 'sdz-input sdz-nboard-input sdz-num',
    maxlength: '10',
    inputmode: 'numeric',
    placeholder: NOTICE_BOARD_TEXT.deadlinePlaceholder,
    'aria-describedby': 'sdz-nboard-deadline-hint',
    'data-board-field': 'deadline',
    'data-k': 'notice:board-deadline',
  });
  const deadlineHintEl = el(doc, 'p', {
    id: 'sdz-nboard-deadline-hint',
    class: 'sdz-nboard-fine',
    'data-board': 'deadline-hint',
  });
  const deadlineField = el(doc, 'div', { class: 'sdz-nboard-field' },
    el(doc, 'label', { class: 'sdz-label', for: 'sdz-nboard-deadline', text: NOTICE_BOARD_TEXT.deadlineLabel }),
    deadlineInput,
    deadlineHintEl);

  const formGrid = el(doc, 'div', { class: 'sdz-nboard-form' }, titleField, deadlineField);

  const remindInput = el(doc, 'input', {
    id: 'sdz-nboard-remind',
    type: 'checkbox',
    class: 'sdz-nboard-checkbox',
    'data-board-field': 'remind',
    'data-k': 'notice:board-remind',
  });
  const remindLabel = el(doc, 'label', { class: 'sdz-nboard-remind-label', for: 'sdz-nboard-remind' },
    remindInput,
    el(doc, 'span', { text: NOTICE_BOARD_TEXT.remindLabel }));
  const remindNoteEl = el(doc, 'p', { class: 'sdz-nboard-fine', 'data-board': 'remind-note', text: NOTICE_BOARD_TEXT.remindNote });
  const remindBox = el(doc, 'div', { class: 'sdz-nboard-remind-box' }, remindLabel, remindNoteEl);

  const sourceInfoTextEl = el(doc, 'span', { class: 'sdz-nboard-source-tag sdz-num', 'data-board': 'linked-source' });
  const openLinkedSourceBtn = el(doc, 'button', {
    type: 'button',
    class: 'sdz-text',
    'data-board-action': 'open-linked-source',
    'data-k': 'notice:open-linked-source',
    text: NOTICE_BOARD_TEXT.openOfficial,
  });
  const unlinkSourceBtn = el(doc, 'button', {
    type: 'button',
    class: 'sdz-text',
    'data-board-action': 'unlink-source',
    'data-k': 'notice:unlink-source',
    text: NOTICE_BOARD_TEXT.unlinkSource,
  });
  const sourceRow = el(doc, 'div', { class: 'sdz-nboard-source-row', 'data-board': 'source-row' },
    sourceInfoTextEl,
    openLinkedSourceBtn,
    unlinkSourceBtn);
  setHidden(sourceRow, true);

  const saveBtn = el(doc, 'button', {
    type: 'button',
    class: 'sdz-btn sdz-notice-submit sdz-nboard-save-btn',
    'data-board-action': 'save-item',
    'data-k': 'notice:board-save',
    text: NOTICE_BOARD_TEXT.saveNewBtn,
  });
  const cancelEditBtn = el(doc, 'button', {
    type: 'button',
    class: 'sdz-text sdz-nboard-cancel-edit',
    'data-board-action': 'cancel-edit',
    'data-k': 'notice:board-cancel-edit',
    text: NOTICE_BOARD_TEXT.cancelEditBtn,
  });
  setHidden(cancelEditBtn, true);
  const saveActs = el(doc, 'div', { class: 'sdz-nboard-save-acts' }, saveBtn, cancelEditBtn);

  const saveStatusEl = el(doc, 'p', {
    class: 'sdz-nboard-status',
    'data-board': 'save-status',
    'data-tone': 'info',
    role: 'status',
    'aria-live': 'polite',
  });
  setHidden(saveStatusEl, true);

  const saveRoot = el(doc, 'section', { class: 'sdz-nboard-sec sdz-nboard-save', 'data-board': 'save-section' },
    saveHead,
    reviewAlertEl,
    formGrid,
    remindBox,
    sourceRow,
    saveActs,
    saveStatusEl);
  setHidden(saveRoot, true);

  function clearDraftOnly() {
    linkedId = '';
    linkedText = '';
    linkedBase = null;
    candBase = null;
    hadLinkedBeforeEdit = false;
    draftTitle = '';
    draftDeadline = '';
    draftRemind = false;
    draftSourceId = '';
    titleTouched = false;
    pendingOverwrite = null;
    confirmRemoveId = '';
    saveStatus = '';
    saveStatusTone = 'info';
    if (titleInput.value !== '') titleInput.value = '';
    if (deadlineInput.value !== '') deadlineInput.value = '';
    setChecked(remindInput, false);
  }

  function clearAllBoardState() {
    boardEpoch += 1;
    listSeq += 1;
    recSeq += 1;
    mutSeq += 1;
    openSeq += 1;
    listLoading = false;
    listLoadedStamp = '';
    listAttemptKey = '';
    listError = '';
    boardCorrupt = false;
    revision = 0;
    today = kstTodayYmd();
    items = [];
    recLoading = false;
    recAutoKey = '';
    recState = 'idle';
    recFetchedAt = 0;
    candidates = [];
    savingItem = false;
    savingCheck = false;
    removingId = '';
    openingSourceId = '';
    boardStatus = '';
    boardStatusTone = 'info';
    renderedSavedSig = '';
    renderedCandSig = '';
    clearDayTimer();
    savedBtnRefs.clear();
    candBtnRefs.clear();
    clearDraftOnly();
    replaceKids(savedBodyHost);
    replaceKids(recBodyHost);
    setHidden(deadlineSummaryEl, true);
    setHidden(savedStatusEl, true);
    placeOverwriteBox(topRoot);
    setHidden(overwriteBox, true);
    setHidden(saveRoot, true);
  }

  function handleAuthFail(res) {
    clearAllBoardState();
    if (typeof onAuthFail === 'function') onAuthFail(res);
  }

  function applyListPayload(res, { fromOwnSave = false, fromOwnCheck = false } = {}) {
    const prevExisting = activeLinkedItem();
    const wasEditingLinked = Boolean(prevExisting && (isMetaDirty() || isReviewCheckDirty(prevExisting)));
    if (Number.isInteger(res.revision) && res.revision >= 0) revision = res.revision;
    if (typeof res.today === 'string' && isValidYmd(res.today)) today = res.today;
    items = Array.isArray(res.items) ? res.items.map(normalizeSavedItem).filter(Boolean) : [];
    if (confirmRemoveId && !items.some(x => x.id === confirmRemoveId)) confirmRemoveId = '';
    if (pendingOverwrite?.kind === 'item') {
      const latestPending = items.find(x => x.id === (pendingOverwrite.itemId || pendingOverwrite.target?.id)) || null;
      if (!latestPending) {
        pendingOverwrite = null;
      } else {
        pendingOverwrite.target = latestPending;
        pendingOverwrite.title = latestPending.title || NOTICE_BOARD_TEXT.overwriteFallbackTitle;
      }
    }
    if (linkedId) {
      const found = items.find(x => x.id === linkedId) || null;
      if (!found || (linkedText && found.text !== linkedText)) {
        linkedId = '';
        linkedText = '';
        linkedBase = null;
      } else {
        if (fromOwnSave || !wasEditingLinked) {
          draftTitle = found.title;
          draftDeadline = found.deadline;
          draftRemind = Boolean(found.deadline && found.remind);
          draftSourceId = found.sourceId;
          linkedBase = snapshotItem(found);
        } else if (fromOwnCheck && linkedBase && linkedBase.id === found.id) {
          linkedBase = {
            ...linkedBase,
            checked: found.checked.slice(),
            planVersion: found.planVersion,
          };
        } else if (!linkedBase || linkedBase.id !== found.id) {
          linkedBase = snapshotItem(prevExisting || found);
        }
        const ed = getEd();
        const versionMatches = found.planVersion === null || ed.activeResult?.expectedVersion === found.planVersion;
        if (versionMatches && ed.activeResult && ed.activeResult.text === found.text && Array.isArray(ed.activeResult.preparation)) {
          const keySet = new Set(found.checked);
          ed.activeResult.checked.clear();
          for (let i = 0; i < ed.activeResult.preparation.length; i += 1) {
            if (keySet.has(prepKeyOf(ed.activeResult.preparation[i]))) ed.activeResult.checked.add(i);
          }
        }
      }
    }
  }

  function needsOverwriteConfirm(nextText, targetId = '') {
    const ed = getEd();
    if (targetId && linkedId === targetId && !isMetaDirty() && !isReviewCheckDirty() && ed.text === nextText) return false;
    if (linkedId) return isMetaDirty() || isReviewCheckDirty();
    if (typeof ed.text === 'string' && ed.text.trim() !== '' && ed.text !== nextText) return true;
    return hasUnsavedDraftChanges();
  }

  async function applyCandidate(cand) {
    if (disposed || !cand) return;
    const myOpen = ++openSeq;
    pendingOverwrite = null;
    confirmRemoveId = '';
    linkedId = '';
    linkedText = '';
    linkedBase = null;
    hadLinkedBeforeEdit = false;
    const nextText = cand.text || '';
    draftTitle = (cand.title || '').slice(0, MAX_TITLE_LEN);
    draftDeadline = cand.deadline && isValidYmd(cand.deadline) ? cand.deadline : '';
    draftRemind = false;
    draftSourceId = SOURCE_ID_RE.test(cand.sourceId) ? cand.sourceId : '';
    candBase = {
      text: nextText,
      title: draftTitle,
      deadline: draftDeadline,
      remind: false,
      sourceId: draftSourceId,
    };
    titleTouched = Boolean(draftTitle);
    saveStatus = '';
    boardStatus = '';
    renderAll();
    if (typeof onLoadEntry === 'function' && myOpen === openSeq) {
      await onLoadEntry({ text: nextText, checkedKeys: null, autoCompare: true });
    }
  }

  async function applySavedItem(item) {
    if (disposed || !item) return;
    const current = items.find(x => x.id === item.id) || item;
    const myOpen = ++openSeq;
    pendingOverwrite = null;
    confirmRemoveId = '';
    candBase = null;
    linkedId = current.id;
    linkedText = current.text;
    linkedBase = snapshotItem(current);
    hadLinkedBeforeEdit = false;
    draftTitle = current.title;
    draftDeadline = current.deadline;
    draftRemind = Boolean(current.deadline && current.remind);
    draftSourceId = current.sourceId;
    titleTouched = true;
    saveStatus = '';
    boardStatus = '';
    renderAll();
    if (typeof onLoadEntry === 'function' && myOpen === openSeq) {
      await onLoadEntry({ text: current.text, checkedKeys: current.checked.slice(), autoCompare: true });
    }
  }

  function requestPickCandidate(cand, anchor = null) {
    if (disposed || !cand || isActionLocked() || getEd().comparing || getEd().copying) return;
    if (needsOverwriteConfirm(cand.text || '', '')) {
      confirmRemoveId = '';
      pendingOverwrite = {
        kind: 'candidate',
        target: cand,
        title: cand.title || NOTICE_BOARD_TEXT.overwriteFallbackTitle,
        anchorKind: anchor?.anchorKind || 'cand',
        anchorKey: anchor?.anchorKey || '',
        sourceId: anchor?.sourceId ?? (cand.sourceId || ''),
      };
      renderTop();
      revealOverwriteBox();
      return;
    }
    void applyCandidate(cand);
  }

  function requestOpenSavedItem(item, anchor = null) {
    if (disposed || !item || isActionLocked() || getEd().comparing || getEd().copying) return;
    const latest = items.find(x => x.id === item.id) || item;
    if (needsOverwriteConfirm(latest.text, latest.id)) {
      confirmRemoveId = '';
      pendingOverwrite = {
        kind: 'item',
        itemId: latest.id,
        target: latest,
        title: latest.title || NOTICE_BOARD_TEXT.overwriteFallbackTitle,
        anchorKind: anchor?.anchorKind || 'saved',
        anchorKey: anchor?.anchorKey || latest.id,
        sourceId: anchor?.sourceId || '',
      };
      renderTop();
      revealOverwriteBox();
      return;
    }
    void applySavedItem(latest);
  }

  async function openOfficialSource(sourceId, triggerBtn = null) {
    if (disposed || typeof noticeBoard !== 'function' || !SOURCE_ID_RE.test(sourceId) || openingSourceId) return;
    const st = getPlan();
    const ed = getEd();
    if (!ed.open || !st.active || st.snapFailed || !st.sessionStamp || st.version === null) return;

    const myEpoch = boardEpoch;
    const reqStamp = st.sessionStamp;
    const reqVersion = st.version;
    const reqMember = st.member;
    const initialTrigger = typeof triggerBtn === 'function' ? triggerBtn() : triggerBtn;

    openingSourceId = sourceId;
    boardStatus = '';
    renderAll();

    let res;
    try {
      res = await noticeBoard({
        sessionStamp: reqStamp,
        expectedVersion: reqVersion,
        op: 'open',
        sourceId,
      });
    } catch {
      res = { ok: false, code: 'SOURCE' };
    }

    if (disposed || myEpoch !== boardEpoch) return;
    openingSourceId = '';

    const after = getPlan();
    const afterEd = getEd();
    if (!afterEd.open || !after.active) return;
    if (isAuthFail(res)) {
      handleAuthFail(res);
      return;
    }
    if (!after.sessionStamp || after.sessionStamp !== reqStamp || (reqMember && after.member && after.member !== reqMember)) {
      return;
    }

    if (!isObj(res) || res.ok !== true) {
      if (isObj(res) && res.code === 'VERSION_CONFLICT' && typeof onConflict === 'function') onConflict();
      boardStatus = NOTICE_BOARD_TEXT.openSourceFailed;
      boardStatusTone = 'error';
      renderAll();
      restoreFocusIfLost(triggerBtn, initialTrigger);
      return;
    }
    if (!validStamp(res.sessionStamp) || res.sessionStamp !== reqStamp) {
      handleAuthFail({ ok: false, code: 'AUTH_CHANGED' });
      return;
    }
    boardStatus = NOTICE_BOARD_TEXT.openedSource;
    boardStatusTone = 'info';
    renderAll();
    restoreFocusIfLost(triggerBtn, initialTrigger);
  }

  async function fetchList({ preserveStatus = false } = {}) {
    if (disposed || typeof noticeBoard !== 'function' || listLoading) return;
    const st = getPlan();
    const ed = getEd();
    if (!ed.open || !st.active || st.snapFailed || !st.sessionStamp || st.version === null) return;

    const myEpoch = boardEpoch;
    const mySeq = ++listSeq;
    const reqStamp = st.sessionStamp;
    const reqVersion = st.version;
    const reqMember = st.member;

    listAttemptKey = `${reqStamp}:${reqVersion}`;
    listLoading = true;
    if (!preserveStatus) listError = '';
    renderTop();
    renderSave();

    let res;
    try {
      res = await noticeBoard({
        sessionStamp: reqStamp,
        expectedVersion: reqVersion,
        op: 'list',
      });
    } catch {
      res = { ok: false, code: 'STORAGE' };
    }

    if (disposed || myEpoch !== boardEpoch || mySeq !== listSeq) return;
    listLoading = false;

    const after = getPlan();
    const afterEd = getEd();
    if (!afterEd.open || !after.active) return;
    if (isAuthFail(res)) {
      handleAuthFail(res);
      return;
    }
    if (!after.sessionStamp || after.sessionStamp !== reqStamp || (reqMember && after.member && after.member !== reqMember) || after.snapFailed) {
      return;
    }

    if (!isObj(res) || res.ok !== true) {
      const code = isObj(res) ? res.code : 'FAILED';
      if (code === 'VERSION_CONFLICT') {
        if (typeof onConflict === 'function') onConflict();
        renderAll();
        return;
      }
      if (code === 'CORRUPT') {
        boardCorrupt = true;
        listError = 'corrupt';
        renderAll();
        return;
      }
      if (code === 'NOT_AVAILABLE' || code === 'UNAVAILABLE') {
        listError = 'unavailable';
        renderAll();
        return;
      }
      listError = 'storage';
      renderAll();
      return;
    }

    if (!validStamp(res.sessionStamp) || res.sessionStamp !== reqStamp) {
      handleAuthFail({ ok: false, code: 'AUTH_CHANGED' });
      return;
    }
    if (res.expectedVersion !== reqVersion || after.version !== reqVersion) {
      listAttemptKey = '';
      renderAll();
      if (after.version !== null && after.version !== reqVersion) void fetchList({ preserveStatus });
      return;
    }

    const prevToday = today;
    applyListPayload(res);
    listLoadedStamp = reqStamp;
    boardCorrupt = false;
    listError = '';
    if (today !== prevToday && after.hasPlan && !recLoading) {
      void fetchRecommend();
    }
    renderAll();
    if (typeof onSyncView === 'function') onSyncView();
  }

  async function fetchRecommend({ manual = false } = {}) {
    if (disposed || typeof noticeBoard !== 'function' || recLoading) return;
    const st = getPlan();
    const ed = getEd();
    if (!ed.open || !st.active || st.snapFailed || !st.sessionStamp || st.version === null) return;
    if (!st.hasPlan) {
      recState = 'no-plan';
      candidates = [];
      renderTop();
      return;
    }

    const myEpoch = boardEpoch;
    const mySeq = ++recSeq;
    const reqStamp = st.sessionStamp;
    const reqVersion = st.version;
    const reqMember = st.member;

    recAutoKey = `${reqStamp}:${reqVersion}`;
    recLoading = true;
    recState = 'loading';
    renderTop();

    let res;
    try {
      res = await noticeBoard({
        sessionStamp: reqStamp,
        expectedVersion: reqVersion,
        op: 'recommend',
      });
    } catch {
      res = { ok: false, code: 'SOURCE' };
    }

    if (disposed || myEpoch !== boardEpoch || mySeq !== recSeq) return;
    recLoading = false;

    const after = getPlan();
    const afterEd = getEd();
    if (!afterEd.open || !after.active) return;
    if (isAuthFail(res)) {
      handleAuthFail(res);
      return;
    }
    if (!after.sessionStamp || after.sessionStamp !== reqStamp || (reqMember && after.member && after.member !== reqMember) || after.snapFailed) {
      return;
    }

    if (!isObj(res) || res.ok !== true) {
      const code = isObj(res) ? res.code : 'FAILED';
      candidates = [];
      if (code === 'VERSION_CONFLICT') {
        recState = 'conflict';
        if (typeof onConflict === 'function') onConflict();
      } else if (code === 'NO_PLAN') {
        recState = 'no-plan';
      } else if (code === 'SOURCE') {
        recState = 'source-error';
      } else if (code === 'FORMAT') {
        recState = 'format-error';
      } else if (code === 'NOT_AVAILABLE' || code === 'UNAVAILABLE') {
        recState = 'unavailable';
      } else {
        recState = 'error';
      }
      renderTop();
      if (manual) restoreFocusIfLost(refreshBtn);
      return;
    }

    if (!validStamp(res.sessionStamp) || res.sessionStamp !== reqStamp) {
      handleAuthFail({ ok: false, code: 'AUTH_CHANGED' });
      return;
    }
    if (res.expectedVersion !== reqVersion || after.version !== reqVersion) {
      recAutoKey = '';
      recState = 'conflict';
      candidates = [];
      renderTop();
      if (after.hasPlan && after.version !== null && after.version !== reqVersion) void fetchRecommend();
      return;
    }

    if (typeof res.today === 'string' && isValidYmd(res.today)) today = res.today;
    recFetchedAt = Number.isFinite(res.fetchedAt) ? res.fetchedAt : 0;
    if (!Array.isArray(res.candidates)) {
      candidates = [];
      recState = 'format-error';
    } else {
      candidates = res.candidates.map(normalizeCandidate).filter(Boolean);
      recState = candidates.length > 0 ? 'ready' : 'empty';
    }
    renderTop();
    if (manual) restoreFocusIfLost(refreshBtn);
  }

  function mapMutationError(code, fallbackMsg) {
    switch (code) {
      case 'CAPACITY': return { msg: NOTICE_BOARD_TEXT.capacityError, tone: 'error' };
      case 'BOARD_CONFLICT': return { msg: NOTICE_BOARD_TEXT.boardConflict, tone: 'warn' };
      case 'VERSION_CONFLICT': return { msg: NOTICE_BOARD_TEXT.versionConflict, tone: 'warn' };
      case 'CORRUPT': return { msg: NOTICE_BOARD_TEXT.corruptError, tone: 'error' };
      case 'SECRET_DETECTED': return { msg: NOTICE_BOARD_TEXT.secretError, tone: 'error' };
      case 'STORAGE': return { msg: NOTICE_BOARD_TEXT.storageError, tone: 'error' };
      case 'NO_PLAN': return { msg: NOTICE_BOARD_TEXT.noPlanSave, tone: 'warn' };
      case 'VALUE': return { msg: NOTICE_BOARD_TEXT.valueError, tone: 'error' };
      case 'NOT_AVAILABLE':
      case 'UNAVAILABLE': return { msg: NOTICE_BOARD_TEXT.listUnavailable, tone: 'error' };
      default: return { msg: fallbackMsg, tone: 'error' };
    }
  }

  async function saveCurrentItem() {
    if (disposed || typeof noticeBoard !== 'function' || isActionLocked() || listLoading) return;
    if (boardCorrupt) {
      saveStatus = NOTICE_BOARD_TEXT.corruptError;
      saveStatusTone = 'error';
      renderSave();
      return;
    }
    const st = getPlan();
    const ed = getEd();
    const resTarget = ed.activeResult;
    if (!ed.open || !st.active || st.snapFailed || !st.sessionStamp || st.version === null || !resTarget || ed.comparing || ed.copying) {
      return;
    }
    if (st.dirty || st.busy || st.conflict || st.reloading || !st.hasPlan || st.version !== resTarget.expectedVersion || ed.text !== resTarget.text) {
      saveStatus = NOTICE_BOARD_TEXT.versionConflict;
      saveStatusTone = 'warn';
      renderSave();
      return;
    }

    const cleanTitle = draftTitle.replace(/[\r\n\t]+/g, ' ').trim();
    if (!cleanTitle || cleanTitle.length > MAX_TITLE_LEN) {
      saveStatus = NOTICE_BOARD_TEXT.invalidTitle;
      saveStatusTone = 'error';
      renderSave();
      focusSafe(titleInput);
      return;
    }
    const cleanDeadline = draftDeadline.trim();
    if (cleanDeadline !== '' && !isValidYmd(cleanDeadline)) {
      saveStatus = NOTICE_BOARD_TEXT.invalidDeadline;
      saveStatusTone = 'error';
      renderSave();
      focusSafe(deadlineInput);
      return;
    }
    const cleanRemind = Boolean(cleanDeadline && draftRemind);
    const cleanSourceId = SOURCE_ID_RE.test(draftSourceId) ? draftSourceId : '';
    const existing = activeLinkedItem();
    const canUpdateExisting = Boolean(existing && existing.text === resTarget.text && existing.sourceId === cleanSourceId);
    if (canUpdateExisting && hasLinkedConflict(existing)) {
      saveStatus = NOTICE_BOARD_TEXT.editConflict;
      saveStatusTone = 'warn';
      renderAll();
      restoreFocusIfLost(saveBtn);
      return;
    }
    const itemId = canUpdateExisting ? existing.id : '';
    const needsReview = Boolean(canUpdateExisting && isVersionStaleItem(existing, resTarget.expectedVersion));
    if (canUpdateExisting && !needsReview && !isMetaDirty()) return;

    const myEpoch = boardEpoch;
    const myMut = ++mutSeq;
    const reqStamp = resTarget.sessionStamp;
    const reqVersion = resTarget.expectedVersion;
    const reqMember = st.member;

    savingItem = true;
    saveStatus = NOTICE_BOARD_TEXT.saving;
    saveStatusTone = 'info';
    renderAll();
    if (typeof onSyncView === 'function') onSyncView();

    let res;
    try {
      res = await noticeBoard({
        sessionStamp: reqStamp,
        expectedVersion: reqVersion,
        op: 'put',
        revision,
        item: {
          id: itemId,
          title: cleanTitle,
          text: resTarget.text,
          deadline: cleanDeadline,
          remind: cleanRemind,
          checked: checkedKeysFromResult(resTarget),
          sourceId: cleanSourceId,
        },
      });
    } catch {
      res = { ok: false, code: 'STORAGE' };
    }

    if (disposed || myEpoch !== boardEpoch || myMut !== mutSeq) return;
    savingItem = false;

    const after = getPlan();
    const afterEd = getEd();
    if (!afterEd.open || !after.active) {
      if (typeof onSyncView === 'function') onSyncView();
      return;
    }
    if (isAuthFail(res)) {
      handleAuthFail(res);
      return;
    }
    if (!after.sessionStamp || after.sessionStamp !== reqStamp || (reqMember && after.member && after.member !== reqMember)) {
      if (typeof onSyncView === 'function') onSyncView();
      return;
    }

    if (!isObj(res) || res.ok !== true) {
      const code = isObj(res) ? res.code : 'FAILED';
      if (code === 'CORRUPT') {
        boardCorrupt = true;
        listError = 'corrupt';
      }
      const mapped = mapMutationError(code, NOTICE_BOARD_TEXT.saveFailed);
      saveStatus = mapped.msg;
      saveStatusTone = mapped.tone;
      renderAll();
      if (typeof onSyncView === 'function') onSyncView();
      if (code === 'VERSION_CONFLICT' && typeof onConflict === 'function') onConflict();
      if (code === 'BOARD_CONFLICT') void fetchList({ preserveStatus: true });
      restoreFocusIfLost(saveBtn);
      return;
    }

    if (!validStamp(res.sessionStamp) || res.sessionStamp !== reqStamp) {
      handleAuthFail({ ok: false, code: 'AUTH_CHANGED' });
      return;
    }
    if (res.expectedVersion !== reqVersion) {
      saveStatus = NOTICE_BOARD_TEXT.versionConflict;
      saveStatusTone = 'warn';
      renderAll();
      if (typeof onSyncView === 'function') onSyncView();
      if (typeof onConflict === 'function') onConflict();
      return;
    }

    const savedId = typeof res.savedId === 'string' && res.savedId ? res.savedId : itemId;
    linkedId = savedId;
    linkedText = resTarget.text;
    candBase = null;
    hadLinkedBeforeEdit = false;
    draftTitle = cleanTitle;
    draftDeadline = cleanDeadline;
    draftRemind = cleanRemind;
    draftSourceId = cleanSourceId;
    titleTouched = true;
    applyListPayload(res, { fromOwnSave: true });
    listLoadedStamp = reqStamp;
    saveStatus = itemId ? NOTICE_BOARD_TEXT.updated : NOTICE_BOARD_TEXT.saved;
    saveStatusTone = 'info';
    renderAll();
    if (typeof onSyncView === 'function') onSyncView();
    restoreFocusIfLost(saveBtn);
  }

  async function persistCheckChange(resTarget, prevChecked) {
    if (disposed || typeof noticeBoard !== 'function') return;
    const existing = activeLinkedItem();
    if (!existing || !resTarget || existing.text !== resTarget.text) return;
    if (isVersionStaleItem(existing, resTarget.expectedVersion)) return;

    const rollback = () => {
      if (getEd().activeResult === resTarget && prevChecked instanceof Set) {
        resTarget.checked.clear();
        for (const idx of prevChecked) resTarget.checked.add(idx);
      }
    };

    if (hasLinkedConflict(existing)) {
      rollback();
      saveStatus = NOTICE_BOARD_TEXT.editConflict;
      saveStatusTone = 'warn';
      renderAll();
      if (typeof onSyncView === 'function') onSyncView();
      return;
    }

    if (boardCorrupt) {
      rollback();
      saveStatus = NOTICE_BOARD_TEXT.corruptError;
      saveStatusTone = 'error';
      renderAll();
      if (typeof onSyncView === 'function') onSyncView();
      return;
    }

    const st = getPlan();
    const ed = getEd();
    if (!ed.open || !st.active || st.snapFailed || !st.sessionStamp || st.version === null ||
        st.dirty || st.busy || st.conflict || st.reloading || !st.hasPlan ||
        st.version !== resTarget.expectedVersion || ed.text !== resTarget.text) {
      rollback();
      renderAll();
      if (typeof onSyncView === 'function') onSyncView();
      return;
    }

    const myEpoch = boardEpoch;
    const myMut = ++mutSeq;
    const reqStamp = resTarget.sessionStamp;
    const reqVersion = resTarget.expectedVersion;
    const reqMember = st.member;

    savingCheck = true;
    saveStatus = NOTICE_BOARD_TEXT.savingCheck;
    saveStatusTone = 'info';
    renderAll();
    if (typeof onSyncView === 'function') onSyncView();

    let res;
    try {
      res = await noticeBoard({
        sessionStamp: reqStamp,
        expectedVersion: reqVersion,
        op: 'put',
        revision,
        item: {
          id: existing.id,
          title: existing.title,
          text: existing.text,
          deadline: existing.deadline,
          remind: Boolean(existing.deadline && existing.remind),
          checked: checkedKeysFromResult(resTarget),
          sourceId: existing.sourceId,
        },
      });
    } catch {
      res = { ok: false, code: 'STORAGE' };
    }

    if (disposed || myEpoch !== boardEpoch || myMut !== mutSeq) return;
    savingCheck = false;

    const after = getPlan();
    const afterEd = getEd();
    if (!afterEd.open || !after.active) {
      if (typeof onSyncView === 'function') onSyncView();
      return;
    }
    if (isAuthFail(res)) {
      handleAuthFail(res);
      return;
    }
    if (!after.sessionStamp || after.sessionStamp !== reqStamp || (reqMember && after.member && after.member !== reqMember)) {
      if (typeof onSyncView === 'function') onSyncView();
      return;
    }

    if (!isObj(res) || res.ok !== true) {
      const code = isObj(res) ? res.code : 'FAILED';
      rollback();
      if (code === 'CORRUPT') {
        boardCorrupt = true;
        listError = 'corrupt';
      }
      const mapped = mapMutationError(code, NOTICE_BOARD_TEXT.checkSaveFailed);
      saveStatus = mapped.msg;
      saveStatusTone = mapped.tone;
      renderAll();
      if (typeof onSyncView === 'function') onSyncView();
      if (code === 'VERSION_CONFLICT' && typeof onConflict === 'function') onConflict();
      if (code === 'BOARD_CONFLICT') void fetchList({ preserveStatus: true });
      return;
    }

    if (!validStamp(res.sessionStamp) || res.sessionStamp !== reqStamp) {
      handleAuthFail({ ok: false, code: 'AUTH_CHANGED' });
      return;
    }
    if (res.expectedVersion !== reqVersion) {
      rollback();
      saveStatus = NOTICE_BOARD_TEXT.versionConflict;
      saveStatusTone = 'warn';
      renderAll();
      if (typeof onSyncView === 'function') onSyncView();
      if (typeof onConflict === 'function') onConflict();
      return;
    }

    applyListPayload(res, { fromOwnCheck: true });
    listLoadedStamp = reqStamp;
    saveStatus = NOTICE_BOARD_TEXT.savedCheck;
    saveStatusTone = 'info';
    renderAll();
    if (typeof onSyncView === 'function') onSyncView();
  }

  async function confirmRemoveItem(id) {
    if (disposed || typeof noticeBoard !== 'function' || !id || isActionLocked() || listLoading) return;
    if (boardCorrupt) {
      boardStatus = NOTICE_BOARD_TEXT.corruptError;
      boardStatusTone = 'error';
      renderTop();
      return;
    }
    const st = getPlan();
    const ed = getEd();
    if (!ed.open || !st.active || st.snapFailed || !st.sessionStamp || st.version === null) return;

    const myEpoch = boardEpoch;
    const myMut = ++mutSeq;
    const reqStamp = st.sessionStamp;
    const reqVersion = st.version;
    const reqMember = st.member;

    removingId = id;
    confirmRemoveId = '';
    boardStatus = '';
    renderAll();
    if (typeof onSyncView === 'function') onSyncView();

    let res;
    try {
      res = await noticeBoard({
        sessionStamp: reqStamp,
        expectedVersion: reqVersion,
        op: 'remove',
        revision,
        id,
      });
    } catch {
      res = { ok: false, code: 'STORAGE' };
    }

    if (disposed || myEpoch !== boardEpoch || myMut !== mutSeq) return;
    removingId = '';

    const after = getPlan();
    const afterEd = getEd();
    if (!afterEd.open || !after.active) {
      if (typeof onSyncView === 'function') onSyncView();
      return;
    }
    if (isAuthFail(res)) {
      handleAuthFail(res);
      return;
    }
    if (!after.sessionStamp || after.sessionStamp !== reqStamp || (reqMember && after.member && after.member !== reqMember)) {
      if (typeof onSyncView === 'function') onSyncView();
      return;
    }

    if (!isObj(res) || res.ok !== true) {
      const code = isObj(res) ? res.code : 'FAILED';
      if (code === 'CORRUPT') {
        boardCorrupt = true;
        listError = 'corrupt';
      }
      const mapped = mapMutationError(code, NOTICE_BOARD_TEXT.removeFailed);
      boardStatus = mapped.msg;
      boardStatusTone = mapped.tone;
      renderAll();
      if (typeof onSyncView === 'function') onSyncView();
      if (code === 'VERSION_CONFLICT' && typeof onConflict === 'function') onConflict();
      if (code === 'BOARD_CONFLICT') void fetchList({ preserveStatus: true });
      return;
    }

    if (!validStamp(res.sessionStamp) || res.sessionStamp !== reqStamp) {
      handleAuthFail({ ok: false, code: 'AUTH_CHANGED' });
      return;
    }
    if (res.expectedVersion !== reqVersion) {
      boardStatus = NOTICE_BOARD_TEXT.versionConflict;
      boardStatusTone = 'warn';
      renderAll();
      if (typeof onSyncView === 'function') onSyncView();
      if (typeof onConflict === 'function') onConflict();
      return;
    }

    if (linkedId === id) {
      linkedId = '';
      linkedText = '';
      linkedBase = null;
      hadLinkedBeforeEdit = false;
      saveStatus = NOTICE_BOARD_TEXT.removedUnlinked;
      saveStatusTone = 'info';
    }
    applyListPayload(res);
    listLoadedStamp = reqStamp;
    boardStatus = NOTICE_BOARD_TEXT.removed;
    boardStatusTone = 'info';
    renderAll();
    if (typeof onSyncView === 'function') onSyncView();
  }

  /* ── 그리기 ── */
  function renderSavedSection() {
    const st = getPlan();
    const ed = getEd();
    const locked = isActionLocked() || ed.comparing || ed.copying;

    savedCountEl.textContent = fmt(NOTICE_BOARD_TEXT.savedCount, { count: items.length, max: MAX_SAVED_ITEMS });
    setHidden(retryListBtn, !listError || boardCorrupt || listError === 'unavailable');
    setDisabled(retryListBtn, listLoading || locked);

    let imminentCount = 0;
    let overdueCount = 0;
    for (const it of items) {
      const dl = deadlineInfo(it.deadline, today);
      if (dl.state === 'imminent') imminentCount += 1;
      else if (dl.state === 'overdue') overdueCount += 1;
    }
    let summaryText = '';
    if (imminentCount > 0 && overdueCount > 0) {
      summaryText = fmt(NOTICE_BOARD_TEXT.deadlineBoth, { imminent: imminentCount, overdue: overdueCount });
    } else if (imminentCount > 0) {
      summaryText = fmt(NOTICE_BOARD_TEXT.deadlineImminent, { imminent: imminentCount });
    } else if (overdueCount > 0) {
      summaryText = fmt(NOTICE_BOARD_TEXT.deadlineOverdue, { overdue: overdueCount });
    }
    if (summaryText) {
      if (deadlineSummaryEl.textContent !== summaryText) deadlineSummaryEl.textContent = summaryText;
      setHidden(deadlineSummaryEl, false);
    } else {
      if (deadlineSummaryEl.textContent !== '') deadlineSummaryEl.textContent = '';
      setHidden(deadlineSummaryEl, true);
    }

    applyStatusNode(savedStatusEl, boardStatus, boardStatusTone);

    const activePrepCount = ed.activeResult ? ed.activeResult.preparation.length : -1;
    const activeDoneCount = ed.activeResult ? ed.activeResult.checked.size : -1;
    const sig = JSON.stringify([
      listLoading,
      listError,
      boardCorrupt,
      revision,
      today,
      st.version,
      linkedId,
      confirmRemoveId,
      removingId,
      openingSourceId,
      locked,
      activePrepCount,
      activeDoneCount,
      items.map(it => [it.id, it.title, it.deadline, it.remind, it.checked.length, it.sourceId, it.planVersion, it.updatedAt]),
    ]);
    if (sig === renderedSavedSig) return;
    renderedSavedSig = sig;
    savedBtnRefs.clear();

    if (boardCorrupt || listError === 'corrupt') {
      replaceKids(savedBodyHost, el(doc, 'p', {
        class: 'sdz-nboard-alert',
        'data-board': 'corrupt-alert',
        role: 'alert',
        text: NOTICE_BOARD_TEXT.corruptError,
      }));
      return;
    }
    if (listError === 'unavailable') {
      replaceKids(savedBodyHost, el(doc, 'p', {
        class: 'sdz-nboard-empty',
        'data-board': 'saved-unavailable',
        text: NOTICE_BOARD_TEXT.listUnavailable,
      }));
      return;
    }
    if (listError === 'storage') {
      replaceKids(savedBodyHost, el(doc, 'p', {
        class: 'sdz-nboard-alert',
        'data-board': 'saved-error',
        role: 'alert',
        text: NOTICE_BOARD_TEXT.listStorageError,
      }));
      return;
    }
    if (listLoading && items.length === 0) {
      replaceKids(savedBodyHost, el(doc, 'p', {
        class: 'sdz-nboard-empty',
        'data-board': 'saved-loading',
        role: 'status',
        text: NOTICE_BOARD_TEXT.savedLoading,
      }));
      return;
    }
    if (items.length === 0) {
      replaceKids(savedBodyHost, el(doc, 'p', {
        class: 'sdz-nboard-empty',
        'data-board': 'saved-empty',
        text: NOTICE_BOARD_TEXT.savedEmpty,
      }));
      return;
    }

    const rows = items.map(item => {
      const isCurrent = linkedId === item.id;
      const versionStale = item.planVersion !== null && st.version !== null && item.planVersion !== st.version;
      const dl = deadlineInfo(item.deadline, today);

      const badges = [];
      if (isCurrent) {
        badges.push(el(doc, 'span', { class: 'sdz-nboard-tag', 'data-tone': 'good', 'data-board': 'item-open-tag', text: NOTICE_BOARD_TEXT.badgeOpen }));
      }
      if (dl.badge) {
        const dlTone = dl.state === 'imminent' || dl.state === 'overdue' ? 'warn' : 'mute';
        badges.push(el(doc, 'span', {
          class: 'sdz-nboard-tag sdz-num',
          'data-tone': dlTone,
          'data-board': 'item-deadline-badge',
          'data-state': dl.state,
          text: dl.badge,
        }));
      }
      if (versionStale) {
        badges.push(el(doc, 'span', {
          class: 'sdz-nboard-tag',
          'data-tone': 'warn',
          'data-board': 'item-stale',
          text: NOTICE_BOARD_TEXT.badgeVersionStale,
        }));
      }

      let progressText;
      if (versionStale) {
        progressText = fmt(NOTICE_BOARD_TEXT.savedProgressStale, { done: item.checked.length });
      } else if (isCurrent && ed.activeResult && ed.activeResult.text === item.text) {
        progressText = fmt(NOTICE_BOARD_TEXT.savedProgressActive, {
          total: ed.activeResult.preparation.length,
          done: ed.activeResult.checked.size,
        });
      } else {
        progressText = fmt(NOTICE_BOARD_TEXT.savedProgress, { done: item.checked.length });
      }

      const metaParts = [
        dl.label,
        item.deadline && item.remind ? NOTICE_BOARD_TEXT.remindOn : NOTICE_BOARD_TEXT.remindOff,
        progressText,
      ];
      if (item.sourceId) metaParts.push(NOTICE_BOARD_TEXT.sourceBizinfo);

      const openBtn = el(doc, 'button', {
        type: 'button',
        class: 'sdz-btn sdz-nboard-act-btn',
        'data-board-action': 'open-item',
        'data-item-id': item.id,
        'data-k': `notice:open-item:${item.id}`,
        text: versionStale ? NOTICE_BOARD_TEXT.recheckSaved : NOTICE_BOARD_TEXT.openSaved,
      });
      setDisabled(openBtn, locked);
      openBtn.addEventListener('click', () => requestOpenSavedItem(item));

      let officialBtn = null;
      if (item.sourceId) {
        const isOpeningThis = openingSourceId === item.sourceId;
        officialBtn = el(doc, 'button', {
          type: 'button',
          class: 'sdz-text',
          'data-board-action': 'open-source',
          'data-source-id': item.sourceId,
          'data-k': `notice:item-source:${item.id}`,
          text: isOpeningThis ? NOTICE_BOARD_TEXT.openingOfficial : NOTICE_BOARD_TEXT.openOfficial,
        });
        setDisabled(officialBtn, Boolean(openingSourceId));
        officialBtn.addEventListener('click', () => {
          void openOfficialSource(item.sourceId, () => savedBtnRefs.get(item.id)?.officialBtn);
        });
      }

      const isRemovingThis = removingId === item.id;
      const askRemoveBtn = el(doc, 'button', {
        type: 'button',
        class: 'sdz-text sdz-nboard-del-btn',
        'data-board-action': 'ask-remove',
        'data-item-id': item.id,
        'data-k': `notice:ask-remove:${item.id}`,
        text: isRemovingThis ? NOTICE_BOARD_TEXT.removingBtn : NOTICE_BOARD_TEXT.removeSaved,
      });
      setDisabled(askRemoveBtn, locked || boardCorrupt);

      let confirmNode = null;
      let doRemoveBtn = null;
      if (confirmRemoveId === item.id) {
        doRemoveBtn = el(doc, 'button', {
          type: 'button',
          class: 'sdz-btn sdz-nboard-confirm-btn',
          'data-board-action': 'confirm-remove',
          'data-item-id': item.id,
          'data-k': `notice:confirm-remove:${item.id}`,
          text: NOTICE_BOARD_TEXT.removeConfirmBtn,
        });
        setDisabled(doRemoveBtn, locked);
        const cancelRemoveBtn = el(doc, 'button', {
          type: 'button',
          class: 'sdz-text',
          'data-board-action': 'cancel-remove',
          'data-item-id': item.id,
          'data-k': `notice:cancel-remove:${item.id}`,
          text: NOTICE_BOARD_TEXT.cancelBtn,
        });
        doRemoveBtn.addEventListener('click', () => { void confirmRemoveItem(item.id); });
        cancelRemoveBtn.addEventListener('click', () => {
          confirmRemoveId = '';
          renderSavedSection();
          focusSafe(savedBtnRefs.get(item.id)?.askRemoveBtn);
        });
        confirmNode = el(doc, 'div', {
          class: 'sdz-nboard-confirm sdz-nboard-remove-confirm',
          'data-board': 'remove-confirm',
          role: 'group',
          'aria-label': NOTICE_BOARD_TEXT.removeConfirmBtn,
        },
        el(doc, 'p', { class: 'sdz-nboard-confirm-text', text: NOTICE_BOARD_TEXT.removeConfirmPrompt }),
        el(doc, 'div', { class: 'sdz-nboard-confirm-acts' }, doRemoveBtn, cancelRemoveBtn));
      }

      askRemoveBtn.addEventListener('click', () => {
        if (locked || boardCorrupt) return;
        if (pendingOverwrite) {
          pendingOverwrite = null;
          renderOverwriteBox();
        }
        const nextOpen = confirmRemoveId !== item.id;
        confirmRemoveId = nextOpen ? item.id : '';
        renderSavedSection();
        const refs = savedBtnRefs.get(item.id);
        focusSafe(nextOpen ? (refs?.doRemoveBtn || refs?.askRemoveBtn) : refs?.askRemoveBtn);
      });

      const rowEl = el(doc, 'li', {
        class: 'sdz-nboard-item',
        'data-board': 'saved-item',
        'data-item-id': item.id,
        'data-active': isCurrent ? 'true' : 'false',
        'data-deadline-state': dl.state,
        'data-version-stale': versionStale ? 'true' : 'false',
      },
      el(doc, 'div', { class: 'sdz-nboard-item-main' },
        el(doc, 'div', { class: 'sdz-nboard-item-top' },
          el(doc, 'strong', { class: 'sdz-nboard-item-title', 'data-board': 'item-title', text: item.title }),
          badges.length ? el(doc, 'span', { class: 'sdz-nboard-tags' }, badges) : null),
        el(doc, 'p', { class: 'sdz-nboard-meta', 'data-board': 'item-meta', text: metaParts.join(' · ') })),
      el(doc, 'div', { class: 'sdz-nboard-item-acts' }, openBtn, officialBtn, askRemoveBtn),
      confirmNode);
      savedBtnRefs.set(item.id, { rowEl, openBtn, officialBtn, askRemoveBtn, doRemoveBtn });
      return rowEl;
    });

    replaceKids(savedBodyHost, el(doc, 'ul', { class: 'sdz-nboard-list', 'data-board': 'saved-list' }, rows));
  }

  function renderRecommendSection() {
    const st = getPlan();
    const ed = getEd();
    const locked = isActionLocked() || ed.comparing || ed.copying;
    const effectiveState = !st.hasPlan && !recLoading ? 'no-plan' : recState;

    setAttr(recSection, 'data-rec-state', effectiveState);
    const fetchedClock = formatKstTime(recFetchedAt);
    recSourceEl.textContent = fetchedClock
      ? fmt(NOTICE_BOARD_TEXT.recFetchedAt, { time: fetchedClock })
      : NOTICE_BOARD_TEXT.recSource;
    refreshBtn.textContent = recLoading ? NOTICE_BOARD_TEXT.recRefreshing : NOTICE_BOARD_TEXT.recRefresh;
    setDisabled(refreshBtn, recLoading || !st.hasPlan || st.snapFailed || !st.sessionStamp || st.reloading);

    const findMatchedSaved = cand => (cand.sourceId
      ? (items.find(it => it.sourceId === cand.sourceId && it.text === cand.text) || null)
      : null);
    const savedSources = items.map(x => x.sourceId).filter(Boolean);
    const sig = JSON.stringify([
      effectiveState,
      recLoading,
      today,
      openingSourceId,
      locked,
      savedSources,
      candidates.map(c => [c.sourceId, c.title, c.deadline, c.period, c.agency, c.matched, c.text, findMatchedSaved(c)?.id || '']),
    ]);
    if (sig === renderedCandSig) return;
    renderedCandSig = sig;
    candBtnRefs.clear();

    if (effectiveState === 'loading' || recLoading) {
      replaceKids(recBodyHost, el(doc, 'p', { class: 'sdz-nboard-empty', 'data-board': 'rec-loading', role: 'status', text: NOTICE_BOARD_TEXT.recLoading }));
      return;
    }
    if (effectiveState === 'no-plan' || effectiveState === 'idle') {
      replaceKids(recBodyHost, el(doc, 'p', { class: 'sdz-nboard-empty', 'data-board': 'rec-no-plan', text: NOTICE_BOARD_TEXT.recNoPlan }));
      return;
    }
    if (effectiveState === 'empty') {
      replaceKids(recBodyHost, el(doc, 'p', { class: 'sdz-nboard-empty', 'data-board': 'rec-empty', text: NOTICE_BOARD_TEXT.recEmpty }));
      return;
    }
    if (effectiveState === 'source-error') {
      replaceKids(recBodyHost, el(doc, 'p', { class: 'sdz-nboard-alert', 'data-board': 'rec-source-error', role: 'alert', text: NOTICE_BOARD_TEXT.recSourceError }));
      return;
    }
    if (effectiveState === 'format-error') {
      replaceKids(recBodyHost, el(doc, 'p', { class: 'sdz-nboard-alert', 'data-board': 'rec-format-error', role: 'alert', text: NOTICE_BOARD_TEXT.recFormatError }));
      return;
    }
    if (effectiveState === 'conflict') {
      replaceKids(recBodyHost, el(doc, 'p', { class: 'sdz-nboard-alert', 'data-board': 'rec-conflict', role: 'alert', text: NOTICE_BOARD_TEXT.recConflict }));
      return;
    }
    if (effectiveState === 'unavailable') {
      replaceKids(recBodyHost, el(doc, 'p', { class: 'sdz-nboard-empty', 'data-board': 'rec-unavailable', text: NOTICE_BOARD_TEXT.recUnavailable }));
      return;
    }
    if (effectiveState !== 'ready') {
      replaceKids(recBodyHost, el(doc, 'p', { class: 'sdz-nboard-alert', 'data-board': 'rec-error', role: 'alert', text: NOTICE_BOARD_TEXT.recError }));
      return;
    }

    const savedSourceSet = new Set(savedSources);
    const rows = candidates.map((cand, idx) => {
      const isSaved = Boolean(cand.sourceId && savedSourceSet.has(cand.sourceId));
      const matchedSaved = isSaved ? findMatchedSaved(cand) : null;
      const dl = cand.deadline ? deadlineInfo(cand.deadline, today) : null;
      const agencyPart = cand.agency
        ? `${NOTICE_BOARD_TEXT.sourceBizinfo} · ${cand.agency}`
        : NOTICE_BOARD_TEXT.sourceBizinfo;
      const periodPart = cand.period || (dl ? dl.label : NOTICE_BOARD_TEXT.candPeriodFallback);
      const hasDeadlineInPeriod = Boolean(
        cand.period && cand.deadline && (
          cand.period.includes(cand.deadline) ||
          cand.period.includes(cand.deadline.replace(/-/g, '.')) ||
          cand.period.includes(cand.deadline.replace(/-/g, '/'))
        )
      );
      const dlLabel = dl
        ? (hasDeadlineInPeriod && dl.label.startsWith(`${cand.deadline} · `)
          ? dl.label.slice(cand.deadline.length + 3)
          : dl.label)
        : NOTICE_BOARD_TEXT.candNoDeadline;
      const deadlinePart = cand.period ? dlLabel : '';
      const metaText = [agencyPart, periodPart, deadlinePart].filter(Boolean).join(' · ');

      const badges = [];
      if (isSaved) {
        badges.push(el(doc, 'span', { class: 'sdz-nboard-tag', 'data-tone': 'good', 'data-board': 'cand-saved', text: NOTICE_BOARD_TEXT.candSavedBadge }));
      }
      if (dl && dl.badge && (dl.state === 'imminent' || dl.state === 'overdue')) {
        badges.push(el(doc, 'span', { class: 'sdz-nboard-tag sdz-num', 'data-tone': 'warn', text: dl.badge }));
      }

      const pickKey = cand.sourceId || String(idx);
      const candRefKey = `${idx}:${pickKey}`;
      const pickBtn = el(doc, 'button', {
        type: 'button',
        class: 'sdz-btn sdz-nboard-act-btn',
        'data-board-action': 'pick-candidate',
        'data-source-id': cand.sourceId || '',
        'data-k': `notice:pick-cand:${pickKey}`,
        text: matchedSaved ? NOTICE_BOARD_TEXT.openSaved : NOTICE_BOARD_TEXT.pickCandidate,
      });
      setDisabled(pickBtn, locked);
      pickBtn.addEventListener('click', () => {
        const saved = findMatchedSaved(cand);
        const anchor = { anchorKind: 'cand', anchorKey: candRefKey, sourceId: cand.sourceId || '' };
        if (saved) requestOpenSavedItem(saved, anchor);
        else requestPickCandidate(cand, anchor);
      });

      let officialBtn = null;
      if (cand.sourceId) {
        const isOpeningThis = openingSourceId === cand.sourceId;
        officialBtn = el(doc, 'button', {
          type: 'button',
          class: 'sdz-text',
          'data-board-action': 'open-source',
          'data-source-id': cand.sourceId,
          'data-k': `notice:cand-source:${cand.sourceId}`,
          text: isOpeningThis ? NOTICE_BOARD_TEXT.openingOfficial : NOTICE_BOARD_TEXT.openOfficial,
        });
        setDisabled(officialBtn, Boolean(openingSourceId));
        officialBtn.addEventListener('click', () => {
          void openOfficialSource(cand.sourceId, () => getCandRefs(candRefKey, cand.sourceId)?.officialBtn);
        });
      }

      const rowEl = el(doc, 'li', {
        class: 'sdz-nboard-cand',
        'data-board': 'candidate',
        'data-source-id': cand.sourceId || '',
      },
      el(doc, 'div', { class: 'sdz-nboard-item-main' },
        el(doc, 'div', { class: 'sdz-nboard-item-top' },
          el(doc, 'strong', { class: 'sdz-nboard-item-title', 'data-board': 'cand-title', text: cand.title }),
          badges.length ? el(doc, 'span', { class: 'sdz-nboard-tags' }, badges) : null),
        el(doc, 'p', { class: 'sdz-nboard-meta', 'data-board': 'cand-meta', text: metaText }),
        cand.matched.length > 0
          ? el(doc, 'p', {
            class: 'sdz-nboard-matched',
            'data-board': 'cand-matched',
            text: fmt(NOTICE_BOARD_TEXT.candMatched, { words: cand.matched.join(', ') }),
          })
          : null),
      el(doc, 'div', { class: 'sdz-nboard-item-acts' }, pickBtn, officialBtn));
      candBtnRefs.set(candRefKey, { rowEl, pickBtn, officialBtn, sourceId: cand.sourceId || '' });
      return rowEl;
    });

    replaceKids(recBodyHost, el(doc, 'ul', { class: 'sdz-nboard-list sdz-nboard-cands', 'data-board': 'candidates' }, rows));
  }

  function renderOverwriteBox() {
    if (!pendingOverwrite) {
      setHidden(overwriteBox, true);
      placeOverwriteBox(topRoot);
      return;
    }
    overwriteTextEl.textContent = fmt(NOTICE_BOARD_TEXT.overwritePrompt, { title: pendingOverwrite.title });
    setDisabled(confirmOverwriteBtn, isActionLocked());
    setDisabled(cancelOverwriteBtn, isActionLocked());
    placeOverwriteBox(resolveOverwriteHost(pendingOverwrite));
    setHidden(overwriteBox, false);
  }

  function renderTop() {
    if (disposed) return;
    renderSavedSection();
    renderRecommendSection();
    renderOverwriteBox();
  }

  function renderSave() {
    if (disposed) return;
    const ed = getEd();
    const resTarget = ed.activeResult;
    if (!ed.open || !resTarget) {
      setHidden(saveRoot, true);
      return;
    }
    setHidden(saveRoot, false);

    const existing = activeLinkedItem();
    const cleanSourceId = SOURCE_ID_RE.test(draftSourceId) ? draftSourceId : '';
    const canUpdateExisting = Boolean(existing && existing.text === resTarget.text && existing.sourceId === cleanSourceId);
    const needsReview = Boolean(canUpdateExisting && isVersionStaleItem(existing, resTarget.expectedVersion));
    const baseConflict = canUpdateExisting ? hasLinkedConflict(existing) : false;
    const metaDirty = canUpdateExisting ? isMetaDirty() : false;
    const formLocked = isActionLocked() || ed.comparing || ed.copying || boardCorrupt || listLoading;

    let modeKey = 'unsaved';
    let modeLabel = NOTICE_BOARD_TEXT.modeUnsaved;
    if (canUpdateExisting && needsReview) {
      modeKey = 'review';
      modeLabel = NOTICE_BOARD_TEXT.modeReview;
    } else if (canUpdateExisting) {
      modeKey = 'saved';
      modeLabel = NOTICE_BOARD_TEXT.modeSaved;
    } else if (hadLinkedBeforeEdit) {
      modeKey = 'unlinked';
      modeLabel = NOTICE_BOARD_TEXT.modeUnlinkedEdit;
    }
    saveModeEl.textContent = modeLabel;
    setAttr(saveModeEl, 'data-mode', modeKey);
    setHidden(reviewAlertEl, !needsReview);

    if (!titleComposing && titleInput.value !== draftTitle) titleInput.value = draftTitle;
    if (!deadlineComposing && deadlineInput.value !== draftDeadline) deadlineInput.value = draftDeadline;
    setDisabled(titleInput, formLocked);
    setDisabled(deadlineInput, formLocked);

    const trimmedDeadline = draftDeadline.trim();
    const deadlineValid = trimmedDeadline !== '' && isValidYmd(trimmedDeadline);
    if (trimmedDeadline === '') {
      deadlineHintEl.textContent = fmt(NOTICE_BOARD_TEXT.deadlineOptionalHint, { today });
      setAttr(deadlineInput, 'data-invalid', 'false');
    } else if (!deadlineValid) {
      deadlineHintEl.textContent = NOTICE_BOARD_TEXT.deadlineInvalidHint;
      setAttr(deadlineInput, 'data-invalid', 'true');
    } else {
      const dl = deadlineInfo(trimmedDeadline, today);
      deadlineHintEl.textContent = dl.label;
      setAttr(deadlineInput, 'data-invalid', 'false');
    }

    setChecked(remindInput, Boolean(deadlineValid && draftRemind));
    setDisabled(remindInput, formLocked || !deadlineValid);

    if (cleanSourceId) {
      sourceInfoTextEl.textContent = NOTICE_BOARD_TEXT.sourceLinked;
      openLinkedSourceBtn.textContent = openingSourceId === cleanSourceId ? NOTICE_BOARD_TEXT.openingOfficial : NOTICE_BOARD_TEXT.openOfficial;
      setDisabled(openLinkedSourceBtn, Boolean(openingSourceId));
      setHidden(unlinkSourceBtn, canUpdateExisting);
      setDisabled(unlinkSourceBtn, formLocked);
      setHidden(sourceRow, false);
    } else {
      setHidden(sourceRow, true);
    }

    let saveLabel = NOTICE_BOARD_TEXT.saveNewBtn;
    let disableSave = formLocked;
    if (savingItem) {
      saveLabel = NOTICE_BOARD_TEXT.savingBtn;
      disableSave = true;
    } else if (!canUpdateExisting) {
      saveLabel = NOTICE_BOARD_TEXT.saveNewBtn;
    } else if (needsReview) {
      saveLabel = NOTICE_BOARD_TEXT.saveReviewBtn;
    } else if (metaDirty || baseConflict) {
      saveLabel = NOTICE_BOARD_TEXT.saveUpdateBtn;
    } else {
      saveLabel = NOTICE_BOARD_TEXT.saveSavedBtn;
      disableSave = true;
    }
    if (saveBtn.textContent !== saveLabel) saveBtn.textContent = saveLabel;
    setDisabled(saveBtn, disableSave);

    setHidden(cancelEditBtn, !(canUpdateExisting && (metaDirty || baseConflict)));
    setDisabled(cancelEditBtn, formLocked);

    applyStatusNode(saveStatusEl, saveStatus, saveStatusTone);
  }

  function renderAll() {
    renderTop();
    renderSave();
  }

  function refreshBoardData({ preserveStatus = true } = {}) {
    if (disposed || typeof noticeBoard !== 'function') return;
    const st = getPlan();
    const ed = getEd();
    if (!ed.open || !st.active || st.snapFailed || !st.sessionStamp || st.version === null || st.reloading) {
      listLoadedStamp = '';
      listAttemptKey = '';
      recAutoKey = '';
      return;
    }
    if (!listLoading && !isActionLocked() && !boardCorrupt) {
      void fetchList({ preserveStatus });
    } else if (!boardCorrupt) {
      listLoadedStamp = '';
      listAttemptKey = '';
    }
    if (!st.hasPlan) {
      if (recState !== 'no-plan' && !recLoading) {
        recState = 'no-plan';
        candidates = [];
      }
    } else if (!recLoading && !isActionLocked()) {
      void fetchRecommend();
    } else {
      recAutoKey = '';
    }
  }

  function handleDayRollover() {
    dayTimer = null;
    if (disposed || !getEd().open) return;
    const nowYmd = kstTodayYmd();
    if (nowYmd !== today) {
      today = nowYmd;
      refreshBoardData({ preserveStatus: true });
      renderAll();
    }
    scheduleDayTimer();
  }

  function scheduleDayTimer() {
    if (disposed || !getEd().open) {
      clearDayTimer();
      return;
    }
    if (dayTimer !== null) return;
    dayTimer = setTimeout(handleDayRollover, msUntilNextKstMidnight());
    if (dayTimer && typeof dayTimer.unref === 'function') dayTimer.unref();
  }

  function ensureAutoLoaded() {
    if (disposed) return;
    const ed = getEd();
    if (!ed.open) {
      clearDayTimer();
      return;
    }
    scheduleDayTimer();
    const nowYmd = kstTodayYmd();
    if (nowYmd !== today) {
      today = nowYmd;
      listLoadedStamp = '';
      listAttemptKey = '';
      recAutoKey = '';
    }
    if (typeof noticeBoard !== 'function') return;
    const st = getPlan();
    if (!st.active || st.snapFailed || !st.sessionStamp || st.version === null || st.reloading) return;

    const curKey = `${st.sessionStamp}:${st.version}`;
    if (listLoadedStamp !== st.sessionStamp && listAttemptKey !== curKey && !listLoading && !boardCorrupt) {
      void fetchList();
    }
    if (!st.hasPlan) {
      if (recState !== 'no-plan' && !recLoading) {
        recState = 'no-plan';
        candidates = [];
      }
    } else if (recAutoKey !== curKey && !recLoading) {
      void fetchRecommend();
    }
  }

  /* ── 고정 노드 이벤트 ── */
  const onRetryListClick = () => { void fetchList(); };
  const onRefreshClick = () => { void fetchRecommend({ manual: true }); };
  const onConfirmOverwriteClick = () => {
    if (!pendingOverwrite || isActionLocked()) return;
    const task = pendingOverwrite;
    pendingOverwrite = null;
    if (task.kind === 'candidate') {
      void applyCandidate(task.target);
    } else if (task.kind === 'item') {
      const latest = items.find(x => x.id === (task.itemId || task.target?.id)) || null;
      if (latest) void applySavedItem(latest);
      else renderAll();
    }
  };
  const onCancelOverwriteClick = () => {
    const prev = pendingOverwrite;
    pendingOverwrite = null;
    renderOverwriteBox();
    focusSafe(resolveOverwriteTrigger(prev));
  };
  const onTitleInput = () => {
    if (disposed || titleInput.disabled) return;
    draftTitle = String(titleInput.value ?? '').slice(0, MAX_TITLE_LEN);
    titleTouched = true;
    if (saveStatusTone === 'error') saveStatus = '';
    renderSave();
  };
  const onDeadlineInput = () => {
    if (disposed || deadlineInput.disabled) return;
    draftDeadline = String(deadlineInput.value ?? '').slice(0, 10);
    if (saveStatusTone === 'error') saveStatus = '';
    renderSave();
  };
  const onRemindChange = () => {
    if (disposed || remindInput.disabled) {
      setChecked(remindInput, draftRemind);
      return;
    }
    const validDl = draftDeadline.trim() !== '' && isValidYmd(draftDeadline.trim());
    draftRemind = Boolean(validDl && remindInput.checked);
    renderSave();
  };
  const onOpenLinkedSourceClick = () => {
    if (SOURCE_ID_RE.test(draftSourceId)) void openOfficialSource(draftSourceId, openLinkedSourceBtn);
  };
  const onUnlinkSourceClick = () => {
    if (disposed || isActionLocked()) return;
    draftSourceId = '';
    linkedId = '';
    linkedText = '';
    linkedBase = null;
    renderSave();
  };
  const onSaveClick = () => { void saveCurrentItem(); };
  const onCancelEditClick = () => {
    const existing = activeLinkedItem();
    if (!existing || isActionLocked()) return;
    draftTitle = existing.title;
    draftDeadline = existing.deadline;
    draftRemind = Boolean(existing.deadline && existing.remind);
    draftSourceId = existing.sourceId;
    linkedBase = snapshotItem(existing);
    saveStatus = '';
    renderSave();
  };
  const onTitleCompStart = () => { titleComposing = true; };
  const onTitleCompEnd = () => { titleComposing = false; onTitleInput(); };
  const onDeadlineCompStart = () => { deadlineComposing = true; };
  const onDeadlineCompEnd = () => { deadlineComposing = false; onDeadlineInput(); };
  const onVisibilityChange = () => {
    if (disposed || doc?.visibilityState === 'hidden') return;
    const ed = getEd();
    if (!ed.open) return;
    clearDayTimer();
    const nowYmd = kstTodayYmd();
    if (nowYmd !== today) today = nowYmd;
    scheduleDayTimer();
    refreshBoardData({ preserveStatus: true });
    renderAll();
  };

  retryListBtn.addEventListener('click', onRetryListClick);
  refreshBtn.addEventListener('click', onRefreshClick);
  confirmOverwriteBtn.addEventListener('click', onConfirmOverwriteClick);
  cancelOverwriteBtn.addEventListener('click', onCancelOverwriteClick);
  titleInput.addEventListener('input', onTitleInput);
  titleInput.addEventListener('compositionstart', onTitleCompStart);
  titleInput.addEventListener('compositionend', onTitleCompEnd);
  deadlineInput.addEventListener('input', onDeadlineInput);
  deadlineInput.addEventListener('compositionstart', onDeadlineCompStart);
  deadlineInput.addEventListener('compositionend', onDeadlineCompEnd);
  remindInput.addEventListener('change', onRemindChange);
  openLinkedSourceBtn.addEventListener('click', onOpenLinkedSourceClick);
  unlinkSourceBtn.addEventListener('click', onUnlinkSourceClick);
  saveBtn.addEventListener('click', onSaveClick);
  cancelEditBtn.addEventListener('click', onCancelEditClick);
  if (typeof doc?.addEventListener === 'function') {
    try { doc.addEventListener('visibilitychange', onVisibilityChange); } catch { /* 이벤트 미지원 대비 */ }
  }

  return {
    topRoot,
    saveRoot,
    transientText: NOTICE_BOARD_TEXT.transient,
    isCheckLocked: (res = getEd().activeResult) => {
      if (isActionLocked()) return true;
      if (!boardCorrupt) return false;
      const existing = activeLinkedItem();
      return Boolean(existing && res && existing.text === res.text);
    },
    isActionLocked,
    isLinkedResult: res => {
      const existing = activeLinkedItem();
      return Boolean(existing && res && existing.text === res.text);
    },
    initialCheckedKeysFor(reqText) {
      const existing = activeLinkedItem();
      if (existing && existing.text === reqText) return existing.checked.slice();
      return null;
    },
    onOpen() {
      if (disposed) return;
      today = kstTodayYmd();
      listAttemptKey = '';
      listLoadedStamp = '';
      recAutoKey = '';
      boardStatus = '';
      saveStatus = '';
      scheduleDayTimer();
    },
    onClose() {
      if (disposed) return;
      boardEpoch += 1;
      listSeq += 1;
      recSeq += 1;
      mutSeq += 1;
      openSeq += 1;
      listLoading = false;
      recLoading = false;
      savingItem = false;
      savingCheck = false;
      removingId = '';
      openingSourceId = '';
      listLoadedStamp = '';
      listAttemptKey = '';
      recAutoKey = '';
      boardStatus = '';
      clearDayTimer();
      clearDraftOnly();
      placeOverwriteBox(topRoot);
      setHidden(overwriteBox, true);
      setHidden(saveRoot, true);
    },
    onTextEdited(nextText) {
      if (disposed) return;
      openSeq += 1;
      pendingOverwrite = null;
      if (savingItem || savingCheck) {
        mutSeq += 1;
        savingItem = false;
        savingCheck = false;
      }
      if (linkedId) {
        hadLinkedBeforeEdit = true;
        linkedId = '';
        linkedText = '';
      }
      if (typeof nextText === 'string' && nextText.trim() === '') {
        hadLinkedBeforeEdit = false;
      }
      linkedBase = null;
      candBase = null;
      draftSourceId = '';
      draftTitle = '';
      draftDeadline = '';
      draftRemind = false;
      titleTouched = false;
      if (!titleComposing && titleInput.value !== '') titleInput.value = '';
      if (!deadlineComposing && deadlineInput.value !== '') deadlineInput.value = '';
      setChecked(remindInput, false);
      saveStatus = '';
      renderAll();
    },
    onCleared() {
      if (disposed) return;
      openSeq += 1;
      if (savingItem || savingCheck) {
        mutSeq += 1;
        savingItem = false;
        savingCheck = false;
      }
      clearDraftOnly();
      renderAll();
    },
    onCompared(res) {
      if (disposed || !res) return;
      if (!titleTouched && !draftTitle.trim()) {
        draftTitle = suggestTitleFromText(res.text);
        if (candBase && !candBase.title && candBase.text === res.text) {
          candBase = { ...candBase, title: draftTitle };
        }
      }
      saveStatus = '';
    },
    onCheckChanged(res, prevChecked) {
      if (disposed) return;
      const existing = activeLinkedItem();
      if (!existing || !res || existing.text !== res.text) return;
      if (isVersionStaleItem(existing, res.expectedVersion)) {
        renderAll();
        return;
      }
      void persistCheckChange(res, prevChecked);
    },
    onCanonChanged() {
      if (disposed) return;
      if (savingItem || savingCheck) {
        mutSeq += 1;
        savingItem = false;
        savingCheck = false;
      }
      recAutoKey = '';
      listAttemptKey = '';
      renderAll();
    },
    onCanonLoaded({ ok = true } = {}) {
      if (disposed) return;
      if (!ok) {
        clearAllBoardState();
        return;
      }
      listAttemptKey = '';
      listLoadedStamp = '';
      recAutoKey = '';
      ensureAutoLoaded();
      renderAll();
    },
    sync() {
      if (disposed) return;
      ensureAutoLoaded();
      renderAll();
    },
    reset() {
      if (disposed) return;
      clearAllBoardState();
    },
    dispose() {
      if (disposed) return;
      clearAllBoardState();
      disposed = true;
      if (typeof retryListBtn.removeEventListener === 'function') {
        retryListBtn.removeEventListener('click', onRetryListClick);
        refreshBtn.removeEventListener('click', onRefreshClick);
        confirmOverwriteBtn.removeEventListener('click', onConfirmOverwriteClick);
        cancelOverwriteBtn.removeEventListener('click', onCancelOverwriteClick);
        titleInput.removeEventListener('input', onTitleInput);
        titleInput.removeEventListener('compositionstart', onTitleCompStart);
        titleInput.removeEventListener('compositionend', onTitleCompEnd);
        deadlineInput.removeEventListener('input', onDeadlineInput);
        deadlineInput.removeEventListener('compositionstart', onDeadlineCompStart);
        deadlineInput.removeEventListener('compositionend', onDeadlineCompEnd);
        remindInput.removeEventListener('change', onRemindChange);
        openLinkedSourceBtn.removeEventListener('click', onOpenLinkedSourceClick);
        unlinkSourceBtn.removeEventListener('click', onUnlinkSourceClick);
        saveBtn.removeEventListener('click', onSaveClick);
        cancelEditBtn.removeEventListener('click', onCancelEditClick);
      }
      if (typeof doc?.removeEventListener === 'function') {
        try { doc.removeEventListener('visibilitychange', onVisibilityChange); } catch { /* 미지원 대비 */ }
      }
      replaceKids(topRoot);
      replaceKids(saveRoot);
    },
  };
}
