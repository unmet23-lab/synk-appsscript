'use strict';

// SYNK Workspace 고객 통합함 (CRM Hub · 2026-12-07)
// 통합 고객 360도 카드, 홈페이지 문의 직접 발송/전환, 유학 정착 상담 통합, 광고 프로젝트, 다국어 방치 리마인더, 문맥형 AI 도우미를 한곳에 묶는다.
// 오프라인 학원 수강생 관리 칸은 2026-12-16에 걷어 냈다(유호님 「지금 workspace에 오프라인 학원 관련 기능이나 프론트 남아있으면 전부 없애줘야해」).

const crmHubState = {
  identity: '',
  section: 'customers',
  pathMode: 'cases',
  lastUrlSearch: '',
  customers: [],
  customersLoaded: false,
  customersLoading: false,
  customersError: '',
  customersFailedAt: 0,
  query: '',
  track: 'all',
  waitingOnly: false,
  selectedKey: '',
  detail: null,
  detailLoading: false,
  detailLoadingKey: '',
  detailError: '',
  detailFailedKey: '',
  detailFailedAt: 0,
  detailRequest: 0,
  reminders: [],
  remindersLoaded: false,
  remindersLoading: false,
  remindersError: '',
  remindersFailedAt: 0,
  remindersRequest: 0,
  reminderLangs: {},
  reminderDraftEdits: {},
  inquirySendFirst: null,
  inquirySendGiven: null,
  inquirySendEdits: [],
  inquiryMeta: {},
  inquiryMetaLoaded: false,
  inquiryMetaLoading: false,
  inquiryMetaFailedAt: 0,
  assistBusy: false,
  assistBusyKey: '',
  assistRequest: 0,
  assistResult: null,
  urgentCount: 0,
  urgentLoaded: false,
  clipTargetReq: 0,
  request: 0,
};

// 못 불러온 뒤에는 화면을 다시 그려도 30초 동안 다시 묻지 않는다. 그리기마다 묻던 탓에 서버가 실패하면 3초에 수십 번씩 되물었다(12-15).
// 「다시 불러오기」를 누르거나 캐시를 비우면 바로 다시 받는다
const CRM_RETRY_MS = 30000;
const crmRestAfterFail = at => Boolean(at) && Date.now() - at < CRM_RETRY_MS;

function crmIdentity() {
  return typeof state !== 'undefined' && state.user ? `${state.user.id}:${state.user.role || ''}` : '';
}

function crmHubReset() {
  Object.assign(crmHubState, {
    identity: '',
    section: 'customers',
    pathMode: 'cases',
    lastUrlSearch: '',
    customers: [],
    customersLoaded: false,
    customersLoading: false,
    customersError: '',
    customersFailedAt: 0,
    query: '',
    track: 'all',
    waitingOnly: false,
    selectedKey: '',
    detail: null,
    detailLoading: false,
    detailLoadingKey: '',
    detailError: '',
    detailFailedKey: '',
    detailFailedAt: 0,
    detailRequest: crmHubState.detailRequest + 1,
    reminders: [],
    remindersLoaded: false,
    remindersLoading: false,
    remindersError: '',
    remindersFailedAt: 0,
    remindersRequest: crmHubState.remindersRequest + 1,
    reminderLangs: {},
    reminderDraftEdits: {},
    inquirySendFirst: null,
    inquirySendGiven: null,
    inquirySendEdits: [],
    inquiryMeta: {},
    inquiryMetaLoaded: false,
    inquiryMetaLoading: false,
    inquiryMetaFailedAt: 0,
    assistBusy: false,
    assistBusyKey: '',
    assistRequest: crmHubState.assistRequest + 1,
    assistResult: null,
    urgentCount: 0,
    urgentLoaded: false,
    clipTargetReq: crmHubState.clipTargetReq + 1,
    request: crmHubState.request + 1,
  });
}

function crmCanAccess() {
  if (typeof state === 'undefined' || !state.user) return false;
  if (typeof isDemoMode === 'function' && isDemoMode()) return false;
  if (isAdmin()) return true;
  if (typeof pathCasesVisible === 'function' && pathCasesVisible()) return true;
  if (typeof waFeature === 'function') {
    return waFeature('clients') || waFeature('path') || waFeature('lectures');
  }
  return false;
}

function crmAvailableSections() {
  const list = [];
  if (crmCanAccess()) list.push({ id: 'customers', label: '통합 고객' });
  if (typeof isAdmin === 'function' && isAdmin()) list.push({ id: 'inquiries', label: '문의 접수' });
  const canPath = (typeof waFeature === 'function' && waFeature('path')) || (typeof pathCasesVisible === 'function' && pathCasesVisible());
  if (canPath) list.push({ id: 'path', label: '유학 정착 상담' });
  if (typeof waFeature === 'function' && waFeature('clients')) list.push({ id: 'projects', label: '광고 프로젝트' });
  if (crmCanAccess()) list.push({ id: 'reminders', label: '방치 마감 리마인더' });
  return list;
}

function crmSyncIdentity() {
  const id = crmIdentity();
  if (crmHubState.identity !== id) {
    crmHubReset();
    crmHubState.identity = id;
  }
  const allowed = crmAvailableSections().map(s => s.id);
  if (allowed.length && !allowed.includes(crmHubState.section)) {
    crmHubState.section = allowed[0];
  }
}

function crmWaitBadge(hours) {
  const h = Math.floor(Number(hours || 0));
  if (!Number.isFinite(h) || h <= 0) return '';
  if (h >= 24) {
    const days = Math.floor(h / 24);
    const rem = h % 24;
    return `<span class="crm-badge is-wait">${rem ? `${days}일 ${rem}시간 지연` : `${days}일 지연`}</span>`;
  }
  return `<span class="crm-badge is-warn">${h}시간 대기</span>`;
}

function crmTrackLabel(track) {
  return track === 'business' ? '사장님 사다리' : track === 'student' ? '학생 여정' : '일반 여정';
}

function crmRenderPreservingSearch() {
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  const searchFocus = active?.matches?.('[data-crm-search]')
    ? { start: active.selectionStart, end: active.selectionEnd }
    : null;
  render();
  if (searchFocus && typeof document !== 'undefined') {
    const next = document.querySelector('[data-crm-search]');
    if (next) {
      next.focus({ preventScroll: true });
      if (Number.isInteger(searchFocus.start)) {
        try { next.setSelectionRange(searchFocus.start, searchFocus.end); } catch { /* 무시 */ }
      }
    }
  }
}

function crmTimeLabel(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

function crmSectionBadge(sectionId) {
  if (sectionId === 'inquiries' && typeof websiteInquiriesNavCount === 'function') {
    const n = websiteInquiriesNavCount()?.value || 0;
    return n ? `<b class="crm-subtab-badge">${n}</b>` : '';
  }
  if (sectionId === 'reminders' && crmHubState.reminders.length) {
    return `<b class="crm-subtab-badge">${crmHubState.reminders.length}</b>`;
  }
  if (sectionId === 'customers') {
    const waiting = crmHubState.customers.filter(c => Boolean(c.waitingSince)).length;
    return waiting ? `<b class="crm-subtab-badge">${waiting}</b>` : '';
  }
  return '';
}

function crmNavBadgeCount() {
  crmSyncIdentity();
  if (!crmCanAccess()) return 0;
  const waiting = crmHubState.urgentLoaded
    ? crmHubState.urgentCount
    : (crmHubState.remindersLoaded ? crmHubState.reminders.length : crmHubState.urgentCount);
  return waiting > 0 ? waiting : 0;
}

function crmInvalidateCache({ urgent = true, customers = true, reminders = true } = {}) {
  if (customers) {
    crmHubState.customersLoaded = false;
    crmHubState.detail = null;
    crmHubState.customersFailedAt = 0;
    crmHubState.detailFailedAt = 0;
  }
  if (reminders) {
    crmHubState.remindersLoaded = false;
    crmHubState.remindersFailedAt = 0;
  }
  if (urgent && typeof wsLoadCrmUrgent === 'function') {
    if (typeof workspaceTurn !== 'undefined' && workspaceTurn.crm) workspaceTurn.crm.at = 0;
    void wsLoadCrmUrgent();
  }
}

async function crmLoadCustomers({ quiet = false } = {}) {
  crmSyncIdentity();
  if (!crmCanAccess()) return;
  const req = ++crmHubState.request;
  const id = crmHubState.identity;
  crmHubState.customersLoading = true;
  crmHubState.customersError = '';
  crmHubState.customersFailedAt = 0;
  if (!quiet && state.tab === 'crm') crmRenderPreservingSearch();
  try {
    const qs = new URLSearchParams();
    if (crmHubState.query.trim()) qs.set('q', crmHubState.query.trim());
    if (crmHubState.track !== 'all') qs.set('track', crmHubState.track);
    if (crmHubState.waitingOnly) qs.set('waiting', '1');
    const data = await api('/api/crm/customers' + (qs.toString() ? '?' + qs.toString() : ''));
    if (req !== crmHubState.request || crmHubState.identity !== id) return;
    crmHubState.customers = Array.isArray(data.items) ? data.items : [];
    crmHubState.customersLoaded = true;
    const urlCustomer = typeof location !== 'undefined' ? new URLSearchParams(location.search || '').get('customer') : '';
    const keepExplicitDeepLink = Boolean(
      urlCustomer
      && crmHubState.selectedKey === urlCustomer
      && !crmHubState.query.trim()
      && crmHubState.track === 'all'
      && !crmHubState.waitingOnly,
    );
    if (!crmHubState.selectedKey || (!crmHubState.customers.some(c => c.key === crmHubState.selectedKey) && !keepExplicitDeepLink)) {
      crmHubState.selectedKey = crmHubState.customers[0]?.key || '';
      crmHubState.assistResult = null;
    }
    if (crmHubState.selectedKey) void crmLoadCustomerDetail(crmHubState.selectedKey, { quiet: true });
    else crmHubState.detail = null;
  } catch (error) {
    if (error?.code === 'SESSION_CHANGED') return;
    if (req === crmHubState.request && crmHubState.identity === id) {
      crmHubState.customersError = error.message || '고객 목록을 불러오지 못했어요.';
      crmHubState.customersFailedAt = Date.now();
    }
  } finally {
    if (req === crmHubState.request && crmHubState.identity === id) {
      crmHubState.customersLoading = false;
      if (state.tab === 'crm') crmRenderPreservingSearch();
    }
  }
}

async function crmLoadCustomerDetail(key, { quiet = false } = {}) {
  if (!key || !crmCanAccess()) return;
  const id = crmHubState.identity;
  const req = ++crmHubState.detailRequest;
  crmHubState.detailLoading = true;
  crmHubState.detailLoadingKey = key;
  crmHubState.detailError = '';
  crmHubState.detailFailedKey = '';
  crmHubState.detailFailedAt = 0;
  if (crmHubState.detail && crmHubState.detail.key !== key) crmHubState.detail = null;
  if (!quiet && state.tab === 'crm') crmRenderPreservingSearch();
  try {
    const data = await api('/api/crm/customers/' + encodeURIComponent(key));
    const canonicalKey = typeof data?.customer?.key === 'string' ? data.customer.key : '';
    // GA6(R3): 응답을 기다리는 사이 주소창이 다른 고객(B)으로 바뀌었으면 늦게 온 A 응답은 선택 키 · 상세 · 주소를 건드리지 않고 버린다
    if (typeof location !== 'undefined') {
      try {
        const now = new URL(location.href);
        const inUrl = now.searchParams.get('tab') === 'crm' ? (now.searchParams.get('customer') || '') : '';
        if (inUrl && inUrl.toLowerCase() !== String(key).toLowerCase() && (!canonicalKey || inUrl.toLowerCase() !== canonicalKey.toLowerCase())) return;
      } catch { /* 주소를 읽지 못하면 아래 요청 번호 · 선택 키 검사에 맡긴다 */ }
    }
    if (req !== crmHubState.detailRequest || crmHubState.identity !== id || crmHubState.selectedKey !== key) return;
    if (canonicalKey && canonicalKey !== crmHubState.selectedKey) {
      // 구 키나 병합 전 고객 링크로 들어온 경우 선택 키와 주소창을 정규 고객 키(crm:<uuid>)로 맞춘다
      crmHubState.selectedKey = canonicalKey;
      if (typeof history !== 'undefined' && typeof location !== 'undefined') {
        const url = new URL(location.href);
        const inUrl = url.searchParams.get('customer');
        // 주소창이 아직 방금 요청한 고객을 가리킬 때만 고친다(그사이 다른 고객으로 옮긴 주소를 늦게 온 응답이 덮지 않게).
        // 기존 history.state와 #해시는 그대로 둔다.
        const sameCustomer = typeof inUrl === 'string' && (inUrl.toLowerCase() === String(key).toLowerCase() || (canonicalKey && inUrl.toLowerCase() === canonicalKey.toLowerCase()));
        if (url.searchParams.get('tab') === 'crm' && sameCustomer) {
          url.searchParams.set('customer', canonicalKey);
          history.replaceState(history.state, '', url.pathname + url.search + url.hash);
          crmHubState.lastUrlSearch = url.search;
        }
      }
    }
    crmHubState.detail = data.customer || null;
  } catch (error) {
    if (error?.code === 'SESSION_CHANGED') return;
    if (req === crmHubState.detailRequest && crmHubState.identity === id && crmHubState.selectedKey === key) {
      crmHubState.detail = null;
      crmHubState.detailError = error.message || '고객 정보를 불러오지 못했어요.';
      crmHubState.detailFailedKey = key;
      crmHubState.detailFailedAt = Date.now();
    }
  } finally {
    if (req === crmHubState.detailRequest && crmHubState.identity === id) {
      crmHubState.detailLoading = false;
      crmHubState.detailLoadingKey = '';
      if (state.tab === 'crm') crmRenderPreservingSearch();
    }
  }
}

async function crmLoadReminders({ quiet = false, force = false } = {}) {
  crmSyncIdentity();
  if (!crmCanAccess() || (crmHubState.remindersLoading && !force)) return;
  const id = crmHubState.identity;
  const req = ++crmHubState.remindersRequest;
  crmHubState.remindersLoading = true;
  crmHubState.remindersError = '';
  crmHubState.remindersFailedAt = 0;
  if (!quiet && state.tab === 'crm') crmRenderPreservingSearch();
  try {
    const data = await api('/api/crm/reminders');
    if (req !== crmHubState.remindersRequest || crmHubState.identity !== id) return;
    crmHubState.reminders = Array.isArray(data.items) ? data.items : [];
    crmHubState.remindersLoaded = true;
  } catch (error) {
    if (error?.code === 'SESSION_CHANGED') return;
    if (req === crmHubState.remindersRequest && crmHubState.identity === id) {
      crmHubState.remindersError = error.message || '리마인더를 불러오지 못했어요.';
      crmHubState.remindersFailedAt = Date.now();
    }
  } finally {
    if (req === crmHubState.remindersRequest && crmHubState.identity === id) {
      crmHubState.remindersLoading = false;
      if (state.tab === 'crm') crmRenderPreservingSearch();
    }
  }
}

async function crmLoadInquiryMeta() {
  // 받는 중에는 다시 묻지 않는다(그리기마다 새 요청이 겹쳐 나갔다). 못 받으면 문의 목록은 표시 없이 그대로 보이고 30초 뒤에 다시 묻는다
  if (!isAdmin() || crmHubState.inquiryMetaLoaded || crmHubState.inquiryMetaLoading || crmRestAfterFail(crmHubState.inquiryMetaFailedAt)) return;
  const id = crmHubState.identity;
  crmHubState.inquiryMetaLoading = true;
  try {
    const data = await api('/api/crm/inquiry-meta');
    if (crmHubState.identity !== id) return;
    crmHubState.inquiryMeta = data.byId || {};
    crmHubState.inquiryMetaLoaded = true;
    crmHubState.inquiryMetaFailedAt = 0;
    if (state.tab === 'crm' && crmHubState.section === 'inquiries') render();
  } catch {
    if (crmHubState.identity === id) crmHubState.inquiryMetaFailedAt = Date.now();
  } finally {
    if (crmHubState.identity === id) crmHubState.inquiryMetaLoading = false;
  }
}

function crmSyncUrlParams() {
  if (typeof location === 'undefined') return false;
  const search = location.search || '';
  if (crmHubState.lastUrlSearch === search) return false;
  crmHubState.lastUrlSearch = search;
  const params = new URLSearchParams(search);
  if (params.get('tab') !== 'crm') return false;
  let changed = false;
  const reqSec = params.get('section');
  const allowed = crmAvailableSections().map(s => s.id);
  if (reqSec && allowed.includes(reqSec) && crmHubState.section !== reqSec) {
    crmHubState.section = reqSec;
    changed = true;
  }
  const urlCustomer = params.get('customer');
  if (urlCustomer && crmHubState.selectedKey !== urlCustomer) {
    crmHubState.selectedKey = urlCustomer;
    changed = true;
  }
  if (params.has('workId')) {
    if (crmHubState.pathMode !== 'schedule') changed = true;
    crmHubState.pathMode = 'schedule';
  }
  if (params.has('caseId')) {
    if (crmHubState.pathMode !== 'cases') changed = true;
    crmHubState.pathMode = 'cases';
  }
  const targetProj = params.get('project');
  if (targetProj && typeof clientDesk !== 'undefined' && clientDesk.id !== targetProj) {
    clientDesk.id = targetProj;
    changed = true;
  }
  return changed;
}

function crmNormalizePathMode() {
  const canCases = typeof pathCasesVisible === 'function' && pathCasesVisible();
  const canSchedule = typeof waFeature === 'function' && waFeature('path');
  if (crmHubState.pathMode === 'cases' && !canCases && canSchedule) crmHubState.pathMode = 'schedule';
  if (crmHubState.pathMode === 'schedule' && !canSchedule && canCases) crmHubState.pathMode = 'cases';
  return crmHubState.pathMode;
}

function crmHubEnsure() {
  crmSyncIdentity();
  if (state.tab !== 'crm' || !crmCanAccess()) return;
  const urlChanged = crmSyncUrlParams();
  const sec = crmHubState.section;
  if (urlChanged) render();
  if (sec === 'customers') {
    if (!crmHubState.customersLoaded && !crmHubState.customersLoading) {
      if (!crmRestAfterFail(crmHubState.customersFailedAt)) void crmLoadCustomers();
    } else if (crmHubState.selectedKey && crmHubState.detail?.key !== crmHubState.selectedKey && (!crmHubState.detailLoading || crmHubState.detailLoadingKey !== crmHubState.selectedKey) && !(crmHubState.detailFailedKey === crmHubState.selectedKey && crmRestAfterFail(crmHubState.detailFailedAt))) {
      void crmLoadCustomerDetail(crmHubState.selectedKey);
    }
  }
  if (sec === 'reminders' && !crmHubState.remindersLoaded && !crmHubState.remindersLoading && !crmRestAfterFail(crmHubState.remindersFailedAt)) {
    void crmLoadReminders();
  }
  if (sec === 'inquiries') {
    void crmLoadInquiryMeta();
    if (typeof websiteInquiriesEnsure === 'function') websiteInquiriesEnsure();
  }
  if (sec === 'path') {
    const mode = crmNormalizePathMode();
    if (mode === 'cases' && typeof pathCasesEnsure === 'function') pathCasesEnsure();
    if (mode === 'schedule' && typeof waEnsureWork === 'function') waEnsureWork('PATH');
  }
  if (sec === 'projects') {
    if (typeof clientDeskEnsure === 'function') clientDeskEnsure();
  }
  if (!crmHubState.remindersLoaded && !crmHubState.remindersLoading && sec !== 'reminders' && !crmRestAfterFail(crmHubState.remindersFailedAt)) {
    void crmLoadReminders({ quiet: true });
  }
}

function crmOpen(section = 'customers', extraParams = {}) {
  crmSyncIdentity();
  const allowed = crmAvailableSections().map(s => s.id);
  crmHubState.section = allowed.includes(section) ? section : (allowed[0] || 'customers');
  if (extraParams.customer) crmHubState.selectedKey = extraParams.customer;
  if (extraParams.pathMode) crmHubState.pathMode = extraParams.pathMode;
  if (extraParams.workId) crmHubState.pathMode = 'schedule';
  if (extraParams.caseId) crmHubState.pathMode = 'cases';
  if (extraParams.project && typeof clientDesk !== 'undefined') clientDesk.id = extraParams.project;
  selectWorkspaceView('crm', crmHubState.section);
  if (typeof history !== 'undefined' && typeof location !== 'undefined') {
    const url = new URL('/?tab=crm&section=' + encodeURIComponent(crmHubState.section), location.origin);
    for (const [k, v] of Object.entries(extraParams)) {
      if (v && k !== 'pathMode') url.searchParams.set(k, String(v));
    }
    history.replaceState(null, '', url.pathname + url.search);
    crmHubState.lastUrlSearch = location.search || '';
  }
  render();
  crmHubEnsure();
}

function crmAssistItemKey(target) {
  if (target === 'inquiry-draft') return typeof websiteInquiryState !== 'undefined' ? String(websiteInquiryState.selected || '') : '';
  if (target === 'path-reply') return typeof pathCaseState !== 'undefined' ? String(pathCaseState.detail?.id || pathCaseState.selected || '') : '';
  if (target === 'client-reply') return typeof clientDesk !== 'undefined' ? String(clientDesk.id || '') : '';
  if (target === 'customer-summary') return String(crmHubState.selectedKey || '');
  return '';
}

// 문맥형 AI 도우미 공용 바 (문의 접수, PATH 상담함, 광고 프로젝트 대화, 고객 상세에서 재사용)
function crmAssistBarHtml({ target, lang = 'ko', showPolish = true, showTranslate = false, showSummary = true } = {}) {
  if (typeof isViewer === 'function' && isViewer()) return '';
  const busy = crmHubState.assistBusy ? ' disabled' : '';
  const busyAttr = (m, l) => (crmHubState.assistBusy && crmHubState.assistBusyKey === `${m}:${target}:${l}` ? ' aria-busy="true"' : '');
  const currentItemKey = crmAssistItemKey(target);
  const summaryHtml = crmHubState.assistResult
    && crmHubState.assistResult.target === target
    && crmHubState.assistResult.itemKey === currentItemKey
    && crmHubState.assistResult.identity === crmHubState.identity
    ? `<div class="crm-assist-box" role="status">${escape(crmHubState.assistResult.text)}${crmHubState.assistResult.note ? `<p class="crm-assist-note">${escape(crmHubState.assistResult.note)}</p>` : ''}</div>`
    : '';
  return `<div class="crm-assist-wrap"><div class="crm-assist-bar" role="group" aria-label="문맥형 AI 도우미"><span class="crm-assist-title">AI 빠른 도우미</span>`
    + (showPolish ? `<button type="button" class="crm-assist-btn" data-crm-assist="polish" data-crm-target="${escape(target)}" data-crm-lang="${escape(lang)}"${busyAttr('polish', lang)}${busy}>정중하게 다듬기</button>` : '')
    + (showTranslate ? `<button type="button" class="crm-assist-btn" data-crm-assist="translate" data-crm-target="${escape(target)}" data-crm-lang="mn"${busyAttr('translate', 'mn')}${busy}>몽골어 초안</button><button type="button" class="crm-assist-btn" data-crm-assist="translate" data-crm-target="${escape(target)}" data-crm-lang="en"${busyAttr('translate', 'en')}${busy}>영어 초안</button>` : '')
    + (showSummary ? `<button type="button" class="crm-assist-btn" data-crm-assist="summarize" data-crm-target="${escape(target)}"${busyAttr('summarize', 'ko')}${busy}>대화 3줄 요약</button>` : '')
    + `</div>${summaryHtml}</div>`;
}

function crmCustomersTabHtml() {
  const s = crmHubState;
  const rows = s.customers;
  const selected = s.detail && s.detail.key === s.selectedKey ? s.detail : rows.find(c => c.key === s.selectedKey) || null;
  const listHtml = s.customersLoading && !s.customersLoaded
    ? '<p class="crm-empty" role="status">고객 목록을 불러오고 있어요.</p>'
    : s.customersError
      ? `<div class="crm-empty" data-ws-state="error"><strong>고객 목록을 불러오지 못했어요</strong><p>${escape(s.customersError)}</p><button type="button" class="btn small" data-crm-action="reload-customers">다시 불러오기</button></div>`
      : !rows.length
        ? '<div class="crm-empty" data-ws-state="empty"><strong>조건에 맞는 고객이 없어요</strong><p>홈페이지 문의, 광고 프로젝트, 유학 상담이 들어오면 한 사람 단위로 자동 정리돼요.</p></div>'
        : `<div class="crm-list" role="listbox" aria-label="통합 고객 목록">${rows.map(row => {
          const trackLabel = crmTrackLabel(row.journey?.track);
          const counts = [
            row.counts?.inquiries ? `문의 ${row.counts.inquiries}` : '',
            row.counts?.projects ? `광고 ${row.counts.projects}` : '',
            row.counts?.pathCases ? `유학 ${row.counts.pathCases}` : '',
          ].filter(Boolean).join(', ');
          return `<button type="button" class="crm-row${s.selectedKey === row.key ? ' is-selected' : ''}" data-crm-select="${escape(row.key)}" role="option" aria-selected="${s.selectedKey === row.key}">`
            + `<div class="crm-row-top"><span class="crm-row-name">${escape(row.displayName || '이름 없음')}</span>${row.waitingSince ? crmWaitBadge(row.waitingHours) : `<span class="crm-badge">${escape(trackLabel)}</span>`}</div>`
            + (row.email ? `<div class="crm-row-sub">${escape(row.email)}</div>` : '')
            + `<div class="crm-row-meta"><span>${escape(counts || '기록 없음')}</span>${row.brandKit?.brandName ? `<span class="crm-badge is-info">${escape(row.brandKit.brandName)}</span>` : ''}</div>`
            + `</button>`;
        }).join('')}</div>`;

  const hasFullDetail = Boolean(s.detail && s.detail.key === s.selectedKey);
  let detailHtml = '<div class="crm-empty" data-ws-state="empty"><strong>목록에서 고객을 골라 주세요</strong><p>문의, 광고 프로젝트, 유학 상담, 메모, 브랜드 킷을 한 화면에서 볼 수 있어요.</p></div>';
  if (s.detailLoading && !selected) {
    detailHtml = '<p class="crm-empty" role="status">고객 상세를 불러오고 있어요…</p>';
  } else if (s.detailError && !hasFullDetail) {
    detailHtml = `<div class="crm-empty" role="alert" data-ws-state="error"><strong>고객 정보를 불러오지 못했어요</strong><p>${escape(s.detailError)}</p>${s.selectedKey ? `<button type="button" class="btn small" data-crm-action="reload-detail" data-key="${escape(s.selectedKey)}">다시 불러오기</button>` : ''}</div>`;
  } else if (selected) {
    const bk = selected.brandKit || {};
    const stages = Array.isArray(selected.journey?.stages) ? selected.journey.stages : [];
    const timeline = Array.isArray(selected.timeline) ? selected.timeline : [];
    const tags = Array.isArray(selected.tags) ? selected.tags : [];
    // GA12: 쉼표가 든 기존 태그('A, B')는 텍스트 칸에서 쪼개지지 않게 유지 체크박스 칩으로 따로 보여 준다
    const commaTags = tags.filter(t => String(t).includes(','));
    const plainTags = tags.filter(t => !String(t).includes(','));
    const colors = Array.isArray(bk.colors) ? bk.colors : [];
    const readOnly = typeof isViewer === 'function' && isViewer();
    const detailStatusNote = s.detailLoading && !hasFullDetail
      ? '<p class="crm-empty" role="status">상세 활동 타임라인을 불러오고 있어요…</p>'
      : s.detailError
        ? `<div class="crm-empty" role="alert" data-ws-state="error"><p>${escape(s.detailError)}</p></div>`
        : '';
    detailHtml = `
      <header class="crm-detail-head">
        <div>
          <h2>${escape(selected.displayName || '이름 없는 고객')}</h2>
          ${selected.email ? `<p class="crm-detail-email">${escape(selected.email)}</p>` : ''}
          <div class="crm-detail-tags">
            ${selected.waitingSince ? crmWaitBadge(selected.waitingHours) : '<span class="crm-badge is-ok">응답 대기 없음</span>'}
            <span class="crm-badge is-info">${escape(crmTrackLabel(selected.journey?.track))}</span>
            ${tags.map(tag => `<span class="crm-badge">#${escape(tag)}</span>`).join('')}
          </div>
        </div>
        <div>
          <button type="button" class="btn small" data-crm-action="reload-detail" data-key="${escape(selected.key)}">새로고침</button>
        </div>
      </header>

      <section class="crm-section">
        <div class="crm-section-head"><h3>SYNK 여정 단계</h3><small>문의부터 AI 교육, 광고, 유학 상담까지의 진행 흐름이에요.</small></div>
        <div class="crm-journey">${stages.length ? stages.map(st => {
          const stClass = st.done === true ? 'done' : (st.state || 'todo');
          return `<span class="crm-stage is-${escape(stClass)}">${escape(st.label)}</span>`;
        }).join('') : '<span class="crm-badge">초기 접점</span>'}</div>
      </section>

      <section class="crm-section">
        <div class="crm-section-head"><h3>통합 활동 타임라인 (${timeline.length}건)</h3><small>각 항목을 누르면 원본 화면으로 바로 이동해요.</small></div>
        ${crmAssistBarHtml({ target: 'customer-summary', showPolish: false, showTranslate: false, showSummary: true })}
        ${detailStatusNote || (timeline.length ? `<ul class="crm-timeline">${timeline.map(ev => `<li class="crm-tl-item"><div class="crm-tl-main"><div class="crm-tl-head"><span class="crm-badge">${escape(ev.source || '기록')}</span><span>${escape(crmTimeLabel(ev.at))}</span></div><p class="crm-tl-title">${escape(ev.title || '')}</p>${ev.summary ? `<p class="crm-tl-text">${escape(ev.summary)}</p>` : ''}</div>${ev.href ? `<a class="btn small quiet" href="${escape(ev.href)}" data-crm-jump="${escape(ev.href)}">열기</a>` : ''}</li>`).join('')}</ul>` : '<p class="crm-empty" data-ws-state="empty">아직 연결된 활동 기록이 없어요.</p>')}
      </section>

      ${readOnly ? '' : `<section class="crm-section">
        <div class="crm-section-head"><h3>직원 메모와 태그 추가</h3><small>내부 동료만 볼 수 있는 고객 맥락 메모예요.</small></div>
        <form data-crm-form="note" data-key="${escape(selected.key)}"${crmRevisionAttr(selected)}>
          <div class="crm-form-grid">
            <label class="crm-field">메모 내용<textarea name="text" rows="3" required maxlength="2000" placeholder="고객 성향, 선호 톤, 다음 제안 포인트를 남겨 주세요."></textarea></label>
            ${(() => {
              const tagsField = `<input type="text" name="tags" value="${escape(plainTags.join(', '))}" data-initial-tags="${escape(plainTags.join(', '))}" data-initial-keep-tags="${escape(JSON.stringify(commaTags))}" placeholder="단골후보, 카페, 숏폼관심"${commaTags.length ? ' aria-label="태그 (쉼표로 구분)"' : ''}>`;
              if (!commaTags.length) return `<label class="crm-field">태그 (쉼표로 구분)${tagsField}</label>`;
              // 라벨 안에 라벨을 넣지 않도록 쉼표 태그 유지 칩이 있을 때는 div로 감싼다
              return `<div class="crm-field"><span>태그 (쉼표로 구분)</span><div class="crm-tag-keeps" data-crm-keep-tags>${commaTags.map(t => `<label class="crm-tag-keep"><input type="checkbox" name="keepTag" value="${escape(t)}" checked><span>#${escape(t)}</span></label>`).join('')}</div>${tagsField}</div>`;
            })()}
          </div>
          <div class="crm-form-foot"><span class="muted tiny">작성한 메모는 시간순으로 모두 보관돼요.</span><button type="submit" class="btn primary small">메모 저장</button></div>
        </form>
      </section>`}

      <section class="crm-section">
        <div class="crm-section-head"><h3>브랜드 킷 (동의된 고객 자산)</h3><small>마케팅 제작과 시안 검토 때 참고하는 브랜드 기준이에요.</small></div>
        ${colors.length ? `<div class="crm-swatches">${colors.map(hex => `<span class="crm-swatch">${escape(hex)}</span>`).join('')}</div>` : ''}
        ${readOnly ? `<p class="muted">${bk.brandName ? escape(bk.brandName) : '등록된 브랜드 킷이 없어요.'}</p>` : `<form data-crm-form="brand-kit" data-key="${escape(selected.key)}"${crmRevisionAttr(selected)} data-brand-kit-id="${escape(bk.consented && bk.id ? bk.id : '')}">
          <label class="crm-check"><input type="checkbox" name="consented" ${bk.consented ? 'checked' : ''}><span>고객으로부터 브랜드 자료 활용 동의를 확인했어요</span></label>
          <div class="crm-form-grid">
            <label class="crm-field">브랜드 이름<input type="text" name="brandName" maxlength="100" value="${escape(bk.brandName || '')}" placeholder="예: 한옥베이커리"></label>
            <label class="crm-field">로고 주소 (https)<input type="url" name="logoUrl" maxlength="1000" value="${escape(bk.logoUrl || '')}" placeholder="https://..."></label>
            <label class="crm-field">대표 색상 (쉼표 구분 HEX)<input type="text" name="colors" value="${escape(colors.join(', '))}" placeholder="#FED027, #1C1B18"></label>
            <label class="crm-field">마스코트 참고<input type="text" name="mascotNote" maxlength="300" value="${escape(bk.mascotNote || '')}" placeholder="가게 마스코트 특징이나 주의 사항"></label>
          </div>
          <label class="crm-field">브랜드 말투와 금지 표현<textarea name="toneNote" maxlength="600" placeholder="따뜻하고 담백한 동네 빵집 어조, 과장 문구 지양">${escape(bk.toneNote || '')}</textarea></label>
          <div class="crm-form-foot"><span class="muted tiny">${bk.consentedAt ? `동의 확인: ${escape(crmTimeLabel(bk.consentedAt))}` : '동의 체크 후 저장해 주세요.'}</span><button type="submit" class="btn small">브랜드 킷 저장</button></div>
        </form>`}
      </section>`;
  }

  return `<div class="crm-split">
    <aside class="crm-panel">
      <div class="crm-filter-bar">
        <label class="crm-search-box">${typeof icon === 'function' ? icon('search') : ''}<input type="search" data-crm-search value="${escape(s.query)}" placeholder="이름, 이메일, 태그, 메모 검색" aria-label="통합 고객 검색"></label>
        <div class="crm-chips" role="group" aria-label="고객 분류 필터">
          ${[['all', '전체'], ['business', '사장님 사다리'], ['student', '학생 여정']].map(([id, label]) => `<button type="button" class="crm-chip${s.track === id ? ' is-on' : ''}" aria-pressed="${s.track === id}" data-crm-track="${id}">${label}</button>`).join('')}
          <button type="button" class="crm-chip${s.waitingOnly ? ' is-on' : ''}" aria-pressed="${s.waitingOnly}" data-crm-waiting="toggle">응답 대기만</button>
        </div>
      </div>
      ${listHtml}
    </aside>
    <section class="crm-panel" aria-label="고객 360도 상세">${detailHtml}</section>
  </div>`;
}

function crmInquiriesTabHtml() {
  const basePanel = typeof websiteInquiriesPanel === 'function' ? websiteInquiriesPanel() : '<p class="crm-empty" role="status">문의 접수 모듈을 준비하고 있어요.</p>';
  const selectedId = typeof websiteInquiryState !== 'undefined' ? websiteInquiryState.selected : null;
  const row = selectedId && websiteInquiryState.data?.items?.find(item => item.id === selectedId);
  const wrapped = `<div class="maker-tools mt" data-mt="inquiries">${basePanel}</div>`;
  if (!row || row.classification?.isTest) return wrapped;
  const isSolio = row.source === 'solio-app';
  const meta = crmHubState.inquiryMeta[row.id] || {};
  const conv = meta.convertedTo;
  const enhanceBar = `<div class="crm-enhance-bar" role="region" aria-label="문의 빠른 실행">
    <div class="crm-enhance-group">
      <span class="crm-enhance-label">빠른 처리</span>
      ${isSolio ? '<span class="crm-badge">솔리오 피드백(이메일 없음)</span>' : `<button type="button" class="btn primary small" data-crm-action="inquiry-send-modal" data-id="${escape(row.id)}">직접 메일 보내기</button>`}
      ${meta.replySentAt ? `<span class="crm-badge is-ok">메일 발송됨 ${escape(crmTimeLabel(meta.replySentAt))}</span>` : ''}
    </div>
    <div class="crm-enhance-group">
      <span class="crm-enhance-label">원클릭 전환</span>
      <button type="button" class="btn small" data-crm-convert="pulse_project" data-id="${escape(row.id)}">광고 프로젝트로</button>
      <button type="button" class="btn small" data-crm-convert="path_work" data-id="${escape(row.id)}">유학 상담으로</button>
      <button type="button" class="btn small" data-crm-convert="shift_work" data-id="${escape(row.id)}">강의 일정으로</button>
      ${conv?.href ? `<a class="btn small quiet" href="${escape(conv.href)}" data-crm-jump="${escape(conv.href)}">전환된 건 열기</a>` : ''}
    </div>
  </div>
  ${isSolio ? '' : crmAssistBarHtml({ target: 'inquiry-draft', showTranslate: true, showSummary: true })}`;
  return enhanceBar + `<div class="maker-tools mt" data-mt="inquiries">${basePanel}</div>`;
}

function crmPathTabHtml() {
  const canCases = typeof pathCasesVisible === 'function' && pathCasesVisible();
  const canSchedule = typeof waFeature === 'function' && waFeature('path');
  let mode = crmHubState.pathMode;
  if (mode === 'cases' && !canCases && canSchedule) mode = 'schedule';
  if (mode === 'schedule' && !canSchedule && canCases) mode = 'cases';
  const switcher = canCases && canSchedule
    ? `<div class="crm-path-switch" role="tablist" aria-label="유학 정착 보기 전환">
        <button type="button" role="tab" aria-selected="${mode === 'cases'}" class="crm-path-tab${mode === 'cases' ? ' is-on' : ''}" data-crm-path-mode="cases">학생 상담함</button>
        <button type="button" role="tab" aria-selected="${mode === 'schedule'}" class="crm-path-tab${mode === 'schedule' ? ' is-on' : ''}" data-crm-path-mode="schedule">정착 일정 메모</button>
      </div>`
    : '';
  if (mode === 'cases' && typeof pathCasesPanel === 'function') {
    const assist = typeof pathCaseState !== 'undefined' && pathCaseState.detail ? crmAssistBarHtml({ target: 'path-reply', lang: 'ko', showTranslate: false, showSummary: true }) : '';
    return switcher + assist + `<div class="maker-tools mt" data-mt="path-cases">${pathCasesPanel()}</div>`;
  }
  return switcher + (typeof waWorkPage === 'function' ? waWorkPage('PATH') : '');
}

function crmRemindersTabHtml() {
  const s = crmHubState;
  if (s.remindersLoading && !s.remindersLoaded) return '<div class="crm-panel"><p class="crm-empty" role="status">방치 및 마감 임박 건을 확인하고 있어요.</p></div>';
  if (s.remindersError) return `<div class="crm-panel"><div class="crm-empty" data-ws-state="error"><strong>리마인더를 불러오지 못했어요</strong><p>${escape(s.remindersError)}</p><button type="button" class="btn small" data-crm-action="reload-reminders">다시 확인</button></div></div>`;
  if (!s.reminders.length) return '<div class="crm-panel"><div class="crm-empty" data-ws-state="clear"><strong>지금 챙겨야 할 방치 건이나 마감 임박 건이 없어요</strong><p>시안 확인 72시간 경과, 문의 24시간 지연, 유학 기한 7일 전이 되면 자동으로 초안을 준비해 드려요.</p></div></div>';
  return `<div class="crm-reminder-grid">${s.reminders.map(rem => {
    const lang = s.reminderLangs[rem.id] || rem.recommendedLang || 'ko';
    const editKey = `${rem.id}:${lang}`;
    const draft = Object.hasOwn(s.reminderDraftEdits, editKey)
      ? s.reminderDraftEdits[editKey]
      : (rem.drafts?.[lang] || rem.drafts?.ko || '');
    return `<article class="crm-rem-card" data-rem-id="${escape(rem.id)}">
      <div class="crm-rem-head">
        <div>
          <h3>${escape(rem.title)}</h3>
          <p class="crm-rem-reason">${escape(rem.reason)}</p>
        </div>
        ${rem.waitingHours ? crmWaitBadge(rem.waitingHours) : ''}
      </div>
      <div class="crm-enhance-group">
        <span class="crm-badge">${escape(rem.customerName || '고객')}</span>
        ${rem.dueDate ? `<span class="crm-badge is-warn">기한 ${escape(rem.dueDate)}</span>` : ''}
        <div class="crm-lang-pills" role="group" aria-label="안부 초안 언어 선택">
          ${[['ko', '한국어'], ['mn', '몽골어'], ['en', '영어']].map(([code, label]) => `<button type="button" class="crm-lang-pill${lang === code ? ' is-on' : ''}" aria-pressed="${lang === code}" data-crm-rem-lang="${code}" data-id="${escape(rem.id)}">${label}</button>`).join('')}
        </div>
      </div>
      <textarea class="crm-rem-draft" data-rem-draft="${escape(rem.id)}" data-rem-lang="${escape(lang)}" aria-label="리마인더 초안">${escape(draft)}</textarea>
      <div class="crm-rem-actions">
        <button type="button" class="btn primary small" data-crm-rem-copy="${escape(rem.id)}">초안 복사</button>
        ${rem.href ? `<a class="btn small" href="${escape(rem.href)}" data-crm-jump="${escape(rem.href)}">원본 열기</a>` : ''}
        <button type="button" class="btn small quiet" data-crm-rem-snooze="3" data-id="${escape(rem.id)}">3일 뒤 알림</button>
        <button type="button" class="btn small quiet" data-crm-rem-snooze="7" data-id="${escape(rem.id)}">7일 뒤 알림</button>
        <button type="button" class="btn small quiet" data-crm-rem-snooze="done" data-id="${escape(rem.id)}">완료</button>
      </div>
    </article>`;
  }).join('')}</div>`;
}

function crmHubPage() {
  crmSyncIdentity();
  if (!crmCanAccess()) {
    return '<section class="crm-hub"><div class="crm-panel"><div class="crm-empty"><strong>고객 관리 권한이 없어요</strong><p>관리자에게 소속 회사나 고객 담당 업무 권한을 요청해 주세요.</p></div></div></section>';
  }
  crmSyncUrlParams();
  const sections = crmAvailableSections();
  const sec = crmHubState.section;
  let body = '';
  if (sec === 'customers') body = crmCustomersTabHtml();
  else if (sec === 'inquiries') body = crmInquiriesTabHtml();
  else if (sec === 'path') body = crmPathTabHtml();
  else if (sec === 'projects') body = typeof clientDeskPanel === 'function' ? clientDeskPanel() : '';
  else if (sec === 'reminders') body = crmRemindersTabHtml();

  return `<section class="crm-hub" aria-label="고객 통합함">
    <header class="crm-head">
      <div>
        <h1>고객</h1>
        <p>홈페이지 문의, 유학 정착 상담, 광고 프로젝트, 방치 리마인더를 한곳에서 챙겨요.</p>
      </div>
      <div class="crm-head-actions">
        <button type="button" class="btn small" data-crm-action="refresh-all">새로고침</button>
      </div>
    </header>
    <nav class="crm-subtabs" aria-label="고객 통합 메뉴">
      ${sections.map(item => `<button type="button" class="crm-subtab${sec === item.id ? ' is-active' : ''}" data-crm-section="${item.id}" aria-current="${sec === item.id ? 'page' : 'false'}"><span>${escape(item.label)}</span>${crmSectionBadge(item.id)}</button>`).join('')}
    </nav>
    <div class="crm-body">${body}</div>
  </section>`;
}

// 고객 문의 답장 메일의 기본 제목. 사무실 답장 칸 머리도 같은 함수를 쓴다
function crmInquiryReplySubject(label) {
  return `[SYNK] ${String(label || '').trim() || '문의'} 답변드립니다`;
}

// 보내기 창에서 고치던 글과 꺼 둔 「함께 답변 완료」는 창을 실수로 닫아도 이 화면에 있는 동안, 어느 처음 글에서 시작했는지와 함께 기억한다. 같은 답장을 다시 열면 이어서 쓴다.
// 처음 글이 그사이 바뀌었거나 같은 분의 다른 문의와 한 통으로 묶인 새 초안이 오면 새 글로 열고, 앞서 고치던 글은 창 안에 따로 보여 이어 쓰거나 지우게 한다.
// 다른 분이 같은 브라우저로 들어오면 앞사람이 고치던 글을 보이지 않는다
const crmSameSendFirst = (a, b) => ['id', 'who', 'subject', 'body'].every((key) => a[key] === b[key]);
// 처음 글에서 고친 것만. 제목만 고쳤거나 본문만 고쳤을 수 있다
const crmSendChanged = (edit) => Object.fromEntries(['subject', 'body'].map((key) => [key, edit[key].trim() && edit[key] !== edit.first[key] ? edit[key] : '']));
const crmInquirySendEdit = (first) => crmHubState.inquirySendEdits.find((edit) => crmSameSendFirst(edit.first, first)) || null;
function crmKeepInquirySendEdit(form) {
  const first = crmHubState.inquirySendFirst;
  if (!first || first.id !== form.dataset.id) return;
  const subject = form.querySelector('[name="subject"]')?.value ?? '', body = form.querySelector('[name="body"]')?.value ?? '';
  const alone = form.querySelector('[name="together"]')?.checked === false;
  const others = crmHubState.inquirySendEdits.filter((edit) => !crmSameSendFirst(edit.first, first));
  crmHubState.inquirySendEdits = subject === first.subject && body === first.body && !alone ? others : [...others, { first, subject, body, alone }];
}

function crmResetInquirySend(target) {
  const form = target.closest('form'), first = crmHubState.inquirySendFirst;
  if (!form || !first || first.id !== form.dataset.id) return;
  const body = form.querySelector('[name="body"]');
  form.querySelector('[name="subject"]').value = first.subject;
  body.value = first.body;
  crmKeepInquirySendEdit(form);
  target.closest('.note-box')?.remove();
  body.focus();
}

// 앞서 고치던 제목과 글로 이어 쓰거나(use) 지운다. 이어 써도 새 글은 「처음 글로 되돌리기」에 있고, 새 글도 고치던 중이었으면 두 글의 자리만 바꾼다
function crmUseOlderSendEdit(target, use) {
  const form = target.closest('form'), first = crmHubState.inquirySendFirst, box = target.closest('.crm-send-older');
  const text = box?.querySelector('.crm-send-older-text')?.textContent;
  const older = crmHubState.inquirySendEdits.find((edit) => edit.first.who === first?.who && !crmSameSendFirst(edit.first, first) && (crmSendChanged(edit).body || crmSendChanged(edit).subject) === text);
  if (!form || !older || first.id !== form.dataset.id) return;
  for (const [key, mine] of Object.entries(crmSendChanged(older))) {
    const field = form.querySelector(`[name="${key}"]`), now = field.value;
    older[key] = use && mine && now.trim() && now !== first[key] ? now : older.first[key];
    if (use && mine) field.value = mine;
  }
  if (!Object.values(crmSendChanged(older)).some(Boolean)) crmHubState.inquirySendEdits = crmHubState.inquirySendEdits.filter((edit) => edit !== older);
  box.remove();
  if (!use) return;
  crmKeepInquirySendEdit(form);
  crmOpenInquirySendModal(first.id, crmHubState.inquirySendGiven);
  requestAnimationFrame(() => document.querySelector('form[data-crm-form="send-inquiry-reply"] [name="body"]')?.focus());
}

// 직접 메일 발송 2단계 확인 모달
// 사무실 답장 칸과 운영 승인함의 「고쳐서 보내기」는 방금 새로 읽은 문의(given.row)와 본문(given.body)을 넘긴다. 확인 창과 보내기는 같다.
// 승인함에 올라온 초안이면 초안을 쓸 때 찾아 둔 확인할 것(given.checks), 그 카드(given.card), 한 통으로 함께 답하는 다른 문의들(given.together)도 넘긴다.
// 카드와 문의들은 보낼 때 서버에 그대로 돌려준다. 창을 열어 둔 사이 새 문의가 와도 여기 보인 문의만 답변 완료가 된다
function crmOpenInquirySendModal(inquiryId, given = null) {
  const row = given?.row || (typeof websiteInquiryState !== 'undefined' ? websiteInquiryState.data?.items?.find(i => i.id === inquiryId) : null);
  if (!row) return;
  const draft = typeof given?.body === 'string' ? given.body : (websiteInquiryState.draft?.replyDraft || row.replyDraft || '');
  // 사무실 답장 칸에서 열면 그 칸 머리에 보인 제목을 그대로 쓴다
  const defaultSubject = String(given?.subject || '').trim() || crmInquiryReplySubject(row.classification?.label);
  const checks = (Array.isArray(given?.checks) ? given.checks : []).filter((text) => typeof text === 'string' && text.trim());
  // 글을 고치는 사이 다른 창이나 자동 답장이 먼저 답했을 수 있다. 적던 글은 잃지 않게 창은 열되, 한 통이 더 나간다고 알린다.
  // 그때는 함께 답할 문의를 싣지 않는다. 답장 칸이 들고 있던 옛 목록을 실으면 서버가 그 문의에 답이 나갔다며 몇 번을 눌러도 막는다
  const done = row.status === 'replied' ? ['이미 답한 문의예요', '지금 보내면 이 분께 메일이 한 통 더 나가요.'] : row.status === 'closed' ? ['이미 종결한 문의예요', '지금 보내도 이 분께 메일이 나가요.'] : null;
  const together = !done && Array.isArray(given?.together) ? given.together : [];
  const first = { id: String(row.id), who: crmIdentity(), subject: defaultSubject, body: draft }, kept = crmInquirySendEdit(first);
  const edited = Boolean(kept) && (kept.subject !== first.subject || kept.body !== first.body);
  const ids = [first.id, ...together.map((r) => String(r.id))];
  const older = crmHubState.inquirySendEdits.filter((edit) => edit !== kept && edit.first.who === first.who && ids.includes(edit.first.id))
    .map(crmSendChanged).filter((mine) => Object.keys(mine).some((key) => mine[key] && mine[key] !== (kept || first)[key]));
  crmHubState.inquirySendFirst = first;
  crmHubState.inquirySendGiven = { ...given, row, body: draft };
  modal('고객에게 메일 직접 보내기', `${escape(row.email || '')} 주소로 발송해요.`, `<form class="form-stack" data-crm-form="send-inquiry-reply" data-id="${escape(row.id)}" data-revision="${escape(String(row.revision))}" data-given="${escape(JSON.stringify({ card: given?.card, together }))}">
    ${done ? `<div class="note-box"><div><strong>${done[0]}</strong><p>${done[1]}</p></div></div>` : ''}
    ${checks.length ? `<div class="note-box"><div><strong>보내기 전에 확인할 것</strong>${checks.map((text) => `<p>${escape(text)}</p>`).join('')}</div></div>` : ''}
    <label class="field">받는 이메일<input readonly value="${escape(row.email || '')}"></label>
    ${older.map(({ subject, body }) => `<div class="note-box crm-send-older"><strong>앞서 고치시던 ${body ? '글' : '제목'}</strong><p>그 뒤에 처음 글이 바뀌어 따로 남겨 두었어요.</p>${body && subject ? `<p class="crm-send-older-subject">제목: ${escape(subject)}</p>` : ''}<div class="crm-send-older-text">${escape(body || subject)}</div><div class="crm-send-older-foot"><button type="button" class="btn quiet" data-crm-action="inquiry-send-older-drop">지우기</button><button type="button" class="btn" data-crm-action="inquiry-send-older-use">이 ${body ? '글로 이어 쓰기' : '제목으로 쓰기'}</button></div></div>`).join('')}
    ${edited ? `<div class="note-box crm-send-kept"><span>고치시던 글을 이어서 열었어요.</span><button type="button" class="btn quiet" data-crm-action="inquiry-send-first">처음 글로 되돌리기</button></div>` : ''}
    <label class="field">메일 제목<input name="subject" required maxlength="150" value="${escape((kept || first).subject)}"></label>
    <label class="field">답변 본문<textarea name="body" required maxlength="4000" rows="9">${escape((kept || first).body)}</textarea></label>
    ${together.length ? `<label class="crm-check"><input type="checkbox" name="together"${kept?.alone ? '' : ' checked'}><span>이 답장으로 이 분의 다른 문의 ${together.length}건에도 답했어요. 함께 답변 완료로 바꿀게요</span></label>` : ''}
    <label class="crm-check"><input type="checkbox" name="confirmSend" required><span>받는 주소와 답변 내용을 확인했고, 실제 고객에게 메일을 ${row.status === 'replied' ? '한 통 더 ' : ''}보낼게요</span></label>
    <div class="form-error" role="alert"></div>
    <div class="modal-actions"><button type="button" class="btn" data-action="close-modal">취소</button><button type="submit" class="btn primary">메일 보내기</button></div>
  </form>`, true);
}

// 메신저 말풍선 -> 고객 메모/프로젝트 붙이기 모달
async function crmOpenMessengerClipModal(msg) {
  crmSyncIdentity();
  if (!msg || !state.user || (typeof isViewer === 'function' && isViewer()) || !crmCanAccess()) return;
  const canProject = typeof waFeature === 'function' && waFeature('clients');
  modal('고객 기록에 대화 붙이기', '메신저 내용을 광고 프로젝트 메모나 통합 고객 메모에 바로 남길 수 있어요.', `<div class="crm-clip-preview"><strong>${escape(msg.authorName || '동료')}</strong> (${escape(msg.channelName || '메신저')})\n${escape(msg.body || '')}</div>
    <form class="form-stack" data-crm-form="messenger-clip" data-channel-id="${escape(msg.channelId || '')}" data-message-id="${escape(msg.id || '')}" data-channel-name="${escape(msg.channelName || '')}" data-author-name="${escape(msg.authorName || '')}">
      <div class="form-error" role="alert"></div>
      <label class="field">어디에 붙일까요?<select name="targetType" data-crm-clip-type><option value="customer">통합 고객 메모</option>${canProject ? '<option value="project">광고 프로젝트 내부 메모</option>' : ''}</select></label>
      <label class="field">대상 고르기<select name="targetId" data-crm-clip-target required><option value="">목록을 불러오고 있어요...</option></select></label>
      <label class="field">남길 내용 (필요하면 다듬어 주세요)<textarea name="messageText" required maxlength="1200" rows="4">${escape(msg.body || '')}</textarea></label>
      <div class="modal-actions"><button type="button" class="btn" data-action="close-modal">취소</button><button type="submit" class="btn primary">고객 기록에 저장</button></div>
    </form>`, true);
  await crmPopulateClipTargets('customer');
}

async function crmPopulateClipTargets(targetType) {
  const select = document.querySelector('[data-crm-clip-target]');
  if (!select) return;
  const req = ++crmHubState.clipTargetReq;
  select.innerHTML = '<option value="">불러오는 중…</option>';
  try {
    if (targetType === 'project') {
      const data = await api('/api/client-projects');
      const liveSelect = document.querySelector('[data-crm-clip-target]');
      const liveType = document.querySelector('[data-crm-clip-type]')?.value;
      if (req !== crmHubState.clipTargetReq || !liveSelect || liveType !== targetType) return;
      const list = (data.projects || []).filter(p => p.stage !== 'archived');
      liveSelect.innerHTML = list.length
        ? list.map(p => `<option value="${escape(p.id)}">${escape(p.title)} (${escape(p.customerName || '고객')})</option>`).join('')
        : '<option value="">선택할 수 있는 광고 프로젝트가 없어요</option>';
    } else {
      const data = await api('/api/crm/customers');
      const liveSelect = document.querySelector('[data-crm-clip-target]');
      const liveType = document.querySelector('[data-crm-clip-type]')?.value;
      if (req !== crmHubState.clipTargetReq || !liveSelect || liveType !== targetType) return;
      const list = data.items || [];
      liveSelect.innerHTML = list.length
        ? list.map(c => `<option value="${escape(c.key)}">${escape(c.displayName)}${c.email ? ` (${escape(c.email)})` : ''}</option>`).join('')
        : '<option value="">등록된 통합 고객이 없어요</option>';
    }
  } catch (error) {
    const liveSelect = document.querySelector('[data-crm-clip-target]');
    const liveType = document.querySelector('[data-crm-clip-type]')?.value;
    if (req === crmHubState.clipTargetReq && liveSelect && liveType === targetType) {
      liveSelect.innerHTML = `<option value="">${escape(error.message || '목록을 불러오지 못했어요')}</option>`;
    }
  }
}

// 하루 마감 10초 요약 모달
async function crmOpenDailyWrapupModal() {
  if (!state.user) return;
  modal('오늘 하루 마감 요약', '오늘 처리한 일과 내일 먼저 이어 할 일을 10초 만에 정리해요.', '<p class="crm-empty">오늘 기록을 정리하고 있어요...</p>', true);
  const reqId = state.modalRequest;
  try {
    const data = await api('/api/workspace/daily-wrapup');
    if (reqId !== state.modalRequest) return;
    const body = document.querySelector('#overlay .modal-body');
    if (!body) return;
    // 내 차례는 상태줄과 같은 세 상태를 따른다. 읽는 중이거나 못 읽은 묶음을 0건으로 말하지 않고, 다 읽히면 그 자리 글만 고친다(workspaceStatusPaint)
    if (typeof workspaceTurnEnsure === 'function') workspaceTurnEnsure();
    const turnText = typeof workspaceTurnCountText === 'function' ? workspaceTurnCountText() : '확인 중';
    body.innerHTML = `<div class="crm-wrap-summary">
      <div class="crm-wrap-stats">
        <div class="crm-wrap-stat"><small>오늘 시스템 완료 기록</small><strong>${escape(String(data.doneCount || 0))}건</strong></div>
        <div class="crm-wrap-stat"><small>지금 남은 내 차례</small><strong data-ws-wrap-turn>${escape(turnText)}</strong></div>
        <div class="crm-wrap-stat"><small>내일 최우선 할 일</small><strong>${escape(String((data.nextPriorities || []).length))}건</strong></div>
      </div>
      <div>
        <h3>오늘 처리한 일</h3>
        ${data.doneItems?.length ? `<ul class="crm-wrap-list">${data.doneItems.slice(0, 8).map(i => `<li><strong>${escape(i.title)}</strong><small>${escape(i.detail)}</small></li>`).join('')}</ul>` : '<p class="muted">오늘 완료로 기록된 항목이 아직 없어요.</p>'}
      </div>
      <div>
        <h3>내일 먼저 이어 할 일</h3>
        ${data.nextPriorities?.length ? `<ul class="crm-wrap-list">${data.nextPriorities.map(i => `<li><strong>${escape(i.title)}</strong><small>${escape(i.detail)}</small></li>`).join('')}</ul>` : '<p class="muted">긴급하게 대기 중인 일이 없어요.</p>'}
      </div>
      <label class="crm-field">메신저 공유용 텍스트<textarea class="crm-wrap-pre" data-crm-wrapup-text>${escape(data.summaryText || '')}</textarea></label>
      <div class="modal-actions">
        <button type="button" class="btn" data-action="close-modal">닫기</button>
        <button type="button" class="btn primary" data-crm-action="copy-wrapup">요약 복사하기</button>
      </div>
    </div>`;
  } catch (error) {
    const body = document.querySelector('#overlay .modal-body');
    if (reqId === state.modalRequest && body) {
      body.innerHTML = `<div class="form-error" role="alert">${escape(error.message || '하루 요약을 불러오지 못했어요.')}</div>`;
    }
  }
}

function crmAssistTextareaSelector(target) {
  if (target === 'inquiry-draft') return '[data-wi-draft]';
  if (target === 'path-reply') return '[data-pc-reply]';
  if (target === 'client-reply') return '[data-client-form="message"] textarea[name="text"]';
  return '';
}

async function crmRunAssist(mode, target, lang = 'ko') {
  if (crmHubState.assistBusy) return;
  let payload = { mode, lang, tone: 'polite' };
  const selector = crmAssistTextareaSelector(target);
  const initialTextarea = selector ? document.querySelector(selector) : null;

  if (target === 'inquiry-draft') {
    const row = typeof websiteInquiryState !== 'undefined' ? websiteInquiryState.data?.items?.find(i => i.id === websiteInquiryState.selected) : null;
    if (mode === 'summarize') {
      payload.text = row?.message || '';
    } else {
      payload.text = initialTextarea?.value || websiteInquiryState.draft?.replyDraft || row?.replyDraft || '';
    }
  } else if (target === 'path-reply') {
    const detail = typeof pathCaseState !== 'undefined' ? pathCaseState.detail : null;
    if (mode === 'summarize') {
      payload.messages = (detail?.messages || []).map(m => ({ author: m.from === 'student' ? '고객' : '담당자', text: m.textKo || m.text }));
      if (!payload.messages.length) payload.text = detail?.wants || detail?.lastKo || detail?.last || '';
    } else {
      payload.text = initialTextarea?.value || pathCaseState.reply || '';
    }
  } else if (target === 'client-reply') {
    const proj = typeof clientDesk !== 'undefined' ? clientDesk.data?.projects?.find(p => p.id === clientDesk.id) : null;
    if (mode === 'summarize') {
      payload.messages = (proj?.messages || []).map(m => ({ author: m.author === 'customer' ? '고객' : '담당자', text: m.text }));
      if (!payload.messages.length) payload.text = proj?.summary || '';
    } else {
      payload.text = initialTextarea?.value || '';
    }
  } else if (target === 'customer-summary') {
    const c = crmHubState.detail || crmHubState.customers.find(row => row.key === crmHubState.selectedKey);
    payload.messages = (c?.timeline || []).map(t => ({ author: t.source || '기록', text: `${t.title} ${t.summary || ''}`.trim() }));
  }

  if (mode !== 'summarize' && !String(payload.text || '').trim()) {
    notify('먼저 답장 칸에 내용을 조금 적어 주세요.');
    initialTextarea?.focus?.();
    return;
  }

  const reqId = ++crmHubState.assistRequest;
  const snapIdentity = crmHubState.identity;
  const snapTab = state.tab;
  const snapSection = crmHubState.section;
  const snapItemKey = crmAssistItemKey(target);
  const snapText = String(payload.text || '');
  const currentDraftText = () => {
    const live = selector ? document.querySelector(selector) : null;
    if (live) return String(live.value || '');
    if (target === 'inquiry-draft' && typeof websiteInquiryState !== 'undefined') return String(websiteInquiryState.draft?.replyDraft || '');
    if (target === 'path-reply' && typeof pathCaseState !== 'undefined') return String(pathCaseState.reply || '');
    return snapText;
  };
  const stillSameContext = () => (
    reqId === crmHubState.assistRequest
    && crmHubState.identity === snapIdentity
    && state.tab === snapTab
    && (snapTab !== 'crm' || crmHubState.section === snapSection)
    && crmAssistItemKey(target) === snapItemKey
  );

  const busyKey = `${mode}:${target}:${mode === 'summarize' ? 'ko' : lang}`;
  crmHubState.assistBusy = true;
  crmHubState.assistBusyKey = busyKey;
  for (const btn of document.querySelectorAll('[data-crm-assist]')) {
    btn.disabled = true;
    const btnKey = `${btn.dataset?.crmAssist || ''}:${btn.dataset?.crmTarget || ''}:${btn.dataset?.crmLang || 'ko'}`;
    if (btnKey === busyKey) btn.setAttribute?.('aria-busy', 'true');
  }
  let applyResult = '';
  let applied = false;
  try {
    const res = await api('/api/crm/assist', payload);
    if (!stillSameContext()) return;
    applied = true;
    if (mode === 'summarize') {
      crmHubState.assistResult = { target, itemKey: snapItemKey, identity: snapIdentity, text: res.result || '', note: res.note || '' };
    } else if (res.result) {
      if (currentDraftText() !== snapText) {
        crmHubState.assistResult = {
          target,
          itemKey: snapItemKey,
          identity: snapIdentity,
          text: res.result,
          note: '응답을 기다리는 동안 답장 칸이 수정되어 덮어쓰지 않고 아래 제안으로 표시했어요.',
        };
        notify('작성 중인 답장을 보호하기 위해 AI 결과를 아래 제안으로 표시했어요.');
      } else {
        applyResult = res.result;
        if (target === 'inquiry-draft' && typeof websiteInquiryState !== 'undefined' && websiteInquiryState.draft) {
          websiteInquiryState.draft.replyDraft = applyResult;
        } else if (target === 'path-reply' && typeof pathCaseState !== 'undefined') {
          pathCaseState.reply = applyResult;
        }
        crmHubState.assistResult = { target, itemKey: snapItemKey, identity: snapIdentity, text: '초안을 입력 칸에 반영했어요.', note: res.note || '' };
        notify(res.note || '초안을 다듬어 넣었어요.');
      }
    }
  } catch (error) {
    if (error?.code !== 'SESSION_CHANGED' && stillSameContext()) notify(error.message || 'AI 도우미 처리에 실패했어요.');
  } finally {
    if (reqId === crmHubState.assistRequest) {
      crmHubState.assistBusy = false;
      crmHubState.assistBusyKey = '';
      if (applied && stillSameContext()) {
        render();
        if (applyResult && selector) {
          const liveTextarea = document.querySelector(selector);
          if (liveTextarea) {
            liveTextarea.value = applyResult;
            liveTextarea.dispatchEvent(new Event('input', { bubbles: true }));
            liveTextarea.focus?.({ preventScroll: true });
          }
        }
      } else {
        for (const btn of document.querySelectorAll('[data-crm-assist]')) {
          btn.disabled = false;
          btn.removeAttribute?.('aria-busy');
        }
      }
    }
  }
}

function crmNavigateHref(href) {
  if (!href || typeof href !== 'string') return;
  try {
    const url = new URL(href, location.origin);
    if (url.origin !== location.origin || url.pathname !== '/') {
      location.assign(href);
      return;
    }
    const tab = url.searchParams.get('tab') || 'home';
    const section = url.searchParams.get('section') || '';
    if (tab === 'crm') {
      const extra = {};
      for (const key of ['customer', 'inquiryId', 'caseId', 'workId', 'project']) {
        if (url.searchParams.has(key)) extra[key] = url.searchParams.get(key);
      }
      crmOpen(section || 'customers', extra);
      return;
    }
    history.replaceState(null, '', url.pathname + url.search);
    selectWorkspaceView(tab, section);
    render();
  } catch {
    location.assign(href);
  }
}

document.addEventListener('click', async event => {
  const target = event.target.closest?.('[data-crm-section],[data-crm-select],[data-crm-track],[data-crm-waiting],[data-crm-action],[data-crm-convert],[data-crm-path-mode],[data-crm-rem-lang],[data-crm-rem-copy],[data-crm-rem-snooze],[data-crm-assist],[data-crm-jump]');
  if (!target || typeof state === 'undefined' || !state.user) return;

  if (target.hasAttribute('data-crm-jump')) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    crmNavigateHref(target.dataset.crmJump);
    return;
  }
  if (target.hasAttribute('data-crm-section')) {
    crmOpen(target.dataset.crmSection);
    return;
  }
  if (target.hasAttribute('data-crm-select')) {
    const key = target.dataset.crmSelect;
    crmHubState.selectedKey = key;
    crmHubState.assistResult = null;
    if (typeof history !== 'undefined' && typeof location !== 'undefined') {
      const url = new URL(location.href);
      url.searchParams.set('tab', 'crm');
      url.searchParams.set('section', 'customers');
      url.searchParams.set('customer', key);
      history.replaceState(null, '', url.pathname + url.search);
      crmHubState.lastUrlSearch = location.search || '';
    }
    render();
    void crmLoadCustomerDetail(key);
    return;
  }
  if (target.hasAttribute('data-crm-track')) {
    crmHubState.track = target.dataset.crmTrack || 'all';
    void crmLoadCustomers();
    return;
  }
  if (target.hasAttribute('data-crm-waiting')) {
    crmHubState.waitingOnly = !crmHubState.waitingOnly;
    void crmLoadCustomers();
    return;
  }
  if (target.hasAttribute('data-crm-path-mode')) {
    crmHubState.pathMode = target.dataset.crmPathMode === 'schedule' ? 'schedule' : 'cases';
    if (typeof history !== 'undefined' && typeof location !== 'undefined') {
      const url = new URL(location.href);
      url.searchParams.set('tab', 'crm');
      url.searchParams.set('section', 'path');
      url.searchParams.delete('workId');
      url.searchParams.delete('caseId');
      history.replaceState(null, '', url.pathname + url.search);
      crmHubState.lastUrlSearch = location.search || '';
    }
    render();
    crmHubEnsure();
    return;
  }
  if (target.hasAttribute('data-crm-rem-lang')) {
    crmHubState.reminderLangs[target.dataset.id] = target.dataset.crmRemLang;
    render();
    return;
  }
  if (target.hasAttribute('data-crm-rem-copy')) {
    const id = target.dataset.crmRemCopy;
    const escId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(id) : id;
    const box = document.querySelector(`[data-rem-draft="${escId}"]`);
    const text = box?.value || '';
    if (!text) return;
    try { await navigator.clipboard.writeText(text); notify('안부 초안을 복사했어요.'); } catch { box?.select?.(); notify('초안을 선택해 두었어요. 복사해 주세요.'); }
    return;
  }
  if (target.hasAttribute('data-crm-rem-snooze')) {
    const val = target.dataset.crmRemSnooze;
    const id = target.dataset.id;
    target.disabled = true;
    try {
      await api(`/api/crm/reminders/${encodeURIComponent(id)}/dismiss`, val === 'done' ? { done: true } : { snoozeDays: Number(val) });
      crmHubState.reminders = crmHubState.reminders.filter(r => r.id !== id);
      crmInvalidateCache({ urgent: true, customers: false, reminders: false });
      notify(val === 'done' ? '리마인더를 완료 처리했어요.' : `${val}일 뒤에 다시 알려 드릴게요.`);
      render();
    } catch (error) {
      target.disabled = false;
      notify(error.message || '처리에 실패했어요.');
    }
    return;
  }
  if (target.hasAttribute('data-crm-assist')) {
    void crmRunAssist(target.dataset.crmAssist, target.dataset.crmTarget, target.dataset.crmLang || 'ko');
    return;
  }
  if (target.hasAttribute('data-crm-convert')) {
    const kind = target.dataset.crmConvert;
    const id = target.dataset.id;
    target.disabled = true;
    try {
      const res = await api(`/api/website-inquiries/${encodeURIComponent(id)}/convert`, { target: kind });
      crmHubState.inquiryMeta[id] = { ...(crmHubState.inquiryMeta[id] || { id }), convertedTo: res.convertedTo };
      crmInvalidateCache({ urgent: true, customers: true, reminders: true });
      notify(res.alreadyConverted ? '이미 전환된 항목이 있어 바로 열 수 있어요.' : '새 업무로 전환했어요.');
      if (typeof wiLoad === 'function') void wiLoad();
      render();
    } catch (error) {
      notify(error.message || '전환하지 못했어요.');
    } finally {
      target.disabled = false;
    }
    return;
  }
  const action = target.dataset.crmAction;
  if (action === 'reload-customers' || action === 'refresh-all') {
    crmHubState.customersLoaded = false;
    crmHubState.remindersLoaded = false;
    crmHubState.inquiryMetaLoaded = false;
    Object.assign(crmHubState, { customersFailedAt: 0, detailFailedAt: 0, remindersFailedAt: 0, inquiryMetaFailedAt: 0 });
    if (action === 'refresh-all' && crmHubState.section === 'reminders') void crmLoadReminders({ force: true });
    else crmHubEnsure();
    return;
  }
  if (action === 'reload-detail' && target.dataset.key) {
    void crmLoadCustomerDetail(target.dataset.key);
    return;
  }
  if (action === 'reload-reminders') {
    crmHubState.remindersLoaded = false;
    void crmLoadReminders({ force: true });
    return;
  }
  if (action === 'inquiry-send-modal') {
    crmOpenInquirySendModal(target.dataset.id);
    return;
  }
  if (action === 'inquiry-send-first') {
    crmResetInquirySend(target);
    return;
  }
  if (action === 'inquiry-send-older-use' || action === 'inquiry-send-older-drop') {
    crmUseOlderSendEdit(target, action === 'inquiry-send-older-use');
    return;
  }
  if (action === 'daily-wrapup') {
    void crmOpenDailyWrapupModal();
    return;
  }
  if (action === 'copy-wrapup') {
    const box = document.querySelector('[data-crm-wrapup-text]');
    const txt = box?.value || '';
    if (!txt) return;
    try { await navigator.clipboard.writeText(txt); notify('하루 마감 요약을 복사했어요.'); } catch { box?.select?.(); notify('요약을 선택해 두었어요. 복사해 주세요.'); }
  }
});

let crmSearchTimer = null;
document.addEventListener('input', event => {
  if (event.target.matches?.('[data-crm-search]')) {
    crmHubState.query = event.target.value;
    clearTimeout(crmSearchTimer);
    crmSearchTimer = setTimeout(() => { void crmLoadCustomers({ quiet: true }); }, 220);
    return;
  }
  if (event.target.matches?.('[data-rem-draft]')) {
    const remId = event.target.dataset.remDraft;
    const lang = event.target.dataset.remLang || crmHubState.reminderLangs[remId] || 'ko';
    if (remId) crmHubState.reminderDraftEdits[`${remId}:${lang}`] = event.target.value;
    return;
  }
  const sendForm = ['subject', 'body', 'together'].includes(event.target.name) && event.target.closest?.('form[data-crm-form="send-inquiry-reply"]');
  if (sendForm) crmKeepInquirySendEdit(sendForm);
});

document.addEventListener('change', event => {
  if (event.target.matches?.('[data-crm-clip-type]')) {
    void crmPopulateClipTargets(event.target.value);
  }
});

// 지금 열린 고객 상세(같은 고객일 때만) — 태그 원문을 양식에서 못 읽을 때의 마지막 폴백
function crmDetailFor(key) {
  const detail = crmHubState.detail;
  return detail && detail.key === key ? detail : null;
}

// GA15(R3): 양식이 그려진 시점의 revision을 양식에 직접 박아 두고, 저장 때는 그 값만 보낸다
// (그사이 crmHubState.detail이 같은 고객의 새 revision이나 다른 고객으로 바뀌어도 사용자가 본 화면 기준으로 409 판정)
function crmRevisionAttr(selected) {
  return Number.isSafeInteger(selected?.revision) ? ` data-revision="${escape(String(selected.revision))}"` : '';
}

function crmFormRevision(form) {
  const raw = form?.dataset?.revision;
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return {};
  const revision = Number(raw);
  return Number.isSafeInteger(revision) ? { revision } : {};
}

document.addEventListener('submit', async event => {
  const form = event.target.closest?.('form[data-crm-form]');
  if (!form || typeof state === 'undefined' || !state.user) return;
  event.preventDefault();
  const kind = form.dataset.crmForm;
  const submit = form.querySelector('button[type="submit"]');
  const errBox = form.querySelector('.form-error');
  if (submit) submit.disabled = true;
  if (errBox) errBox.textContent = '';
  const submitIdentity = crmHubState.identity;
  const values = Object.fromEntries(new FormData(form));
  try {
    if (kind === 'note') {
      const key = form.dataset.key;
      const detail = crmDetailFor(key);
      // GA14(R3): 태그 칸을 고치지 않았으면(그려진 원문 그대로) 태그를 보내지 않는다
      // GA12(R4): 쉼표가 든 기존 태그('A, B')는 유지 체크박스(keepTag)로 따로 받아 쪼개지 않고 그대로 보내고, 텍스트 칸의 새 태그를 더한다
      const tagsInput = form.querySelector('[name="tags"]');
      const rawTags = String(values.tags || '');
      const initialRawTags = typeof tagsInput?.dataset?.initialTags === 'string'
        ? tagsInput.dataset.initialTags
        : (typeof tagsInput?.defaultValue === 'string'
          ? tagsInput.defaultValue
          : (Array.isArray(detail?.tags) ? detail.tags.join(', ') : null));
      const keepInputs = [...(form.querySelectorAll?.('input[name="keepTag"]') || [])];
      const keptCommaTags = keepInputs.filter(el => el.checked).map(el => String(el.value || '').trim()).filter(Boolean);
      let initialKeepTags = [];
      if (typeof tagsInput?.dataset?.initialKeepTags === 'string' && tagsInput.dataset.initialKeepTags) {
        try {
          const parsed = JSON.parse(tagsInput.dataset.initialKeepTags);
          initialKeepTags = Array.isArray(parsed) ? parsed.map(t => String(t)) : [];
        } catch { initialKeepTags = []; }
      }
      const plainUnchanged = initialRawTags !== null && rawTags === initialRawTags;
      const keepUnchanged = initialKeepTags.length === keptCommaTags.length && initialKeepTags.every((t, i) => t === keptCommaTags[i]);
      const tagsUnchanged = plainUnchanged && keepUnchanged;
      const tags = [...new Set([...keptCommaTags, ...rawTags.split(',').map(s => s.trim()).filter(Boolean)])];
      await api(`/api/crm/customers/${encodeURIComponent(key)}/notes`, {
        text: values.text,
        ...(tagsUnchanged ? {} : { tags }),
        ...crmFormRevision(form),
      });
      notify('고객 메모를 저장했어요.');
      if (crmHubState.identity === submitIdentity && crmHubState.selectedKey === key) await crmLoadCustomerDetail(key);
    } else if (kind === 'brand-kit') {
      const key = form.dataset.key;
      const colors = String(values.colors || '').split(',').map(s => s.trim()).filter(Boolean);
      await api(`/api/crm/customers/${encodeURIComponent(key)}/brand-kit`, {
        consented: form.querySelector('[name="consented"]')?.checked === true,
        // GA2/GA3: 화면이 표시하던 브랜드 킷 id로 저장 · 철회 대상을 고정한다(빈 양식이면 '' — 그사이 킷이 생기면 서버가 409)
        ...(typeof form.dataset.brandKitId === 'string' ? { brandKitId: form.dataset.brandKitId } : {}),
        brandName: values.brandName || '',
        logoUrl: values.logoUrl || '',
        colors,
        mascotNote: values.mascotNote || '',
        toneNote: values.toneNote || '',
        ...crmFormRevision(form),
      });
      notify('브랜드 킷을 저장했어요.');
      if (crmHubState.identity === submitIdentity && crmHubState.selectedKey === key) await crmLoadCustomerDetail(key);
    } else if (kind === 'send-inquiry-reply') {
      const id = form.dataset.id, { card, together } = JSON.parse(form.dataset.given || '{}');
      const others = form.querySelector('[name="together"]')?.checked === true ? together : null;
      const res = await api(`/api/website-inquiries/${encodeURIComponent(id)}/send-reply`, {
        confirmSend: form.querySelector('[name="confirmSend"]')?.checked === true,
        subject: values.subject,
        body: values.body,
        revision: Number(form.dataset.revision),
        ...(card ? { card } : {}),
        ...(others ? { together: others } : {}),
      }).catch(error => {
        // 서버에 닿지 못하면 브라우저가 영어 오류를 낸다. 보내던 중 끊겼을 수도 있어 그대로 한 번 더 누르게 한다(이미 답한 문의면 서버가 돌려보낸다)
        throw error?.status || error?.code ? error : new Error('연결이 끊겨 메일이 나갔는지 확인하지 못했어요. 인터넷 연결을 확인하고 그대로 한 번 더 눌러 주세요. 이미 나간 메일은 다시 나가지 않아요.');
      });
      // 답이 비거나 잘렸으면 서버가 보냈다고 말한 것이 아니다. 창을 닫지 않고 그대로 한 번 더 누르게 한다
      if (!res.relayOff && res.ok !== true) throw new Error('메일이 나갔는지 확인하지 못했어요. 인터넷 연결을 확인하고 그대로 한 번 더 눌러 주세요. 이미 나간 메일은 다시 나가지 않아요.');
      if (res.relayOff) {
        if (!form.isConnected) throw new Error(res.message);
        const bodyEl = form.closest('.modal-body');
        if (bodyEl) {
          bodyEl.innerHTML = `<div class="note-box"><div><strong>메일 중계가 아직 켜져 있지 않아요</strong><p>${escape(res.message || '')}</p></div></div>
            <div class="modal-actions">
              <button type="button" class="btn" data-action="copy" data-value="${escape(values.body || '')}">답변 내용 복사</button>
              <a class="btn primary" href="${escape(res.mailtoUrl || '#')}">기본 메일 앱으로 열기</a>
              <button type="button" class="btn quiet" data-action="close-modal">닫기</button>
            </div>`;
        }
        return;
      }
      // 보내는 동안 창을 닫고 다른 분께 쓰고 있으면 그 창은 그대로 둔다
      if (document.querySelector('form[data-crm-form="send-inquiry-reply"]')?.dataset.id === id) closeModal();
      const answered = [id, ...(others || []).map((r) => String(r.id))];
      crmHubState.inquirySendEdits = crmHubState.inquirySendEdits.filter((edit) => !answered.includes(edit.first.id));
      crmHubState.inquiryMeta[id] = { ...(crmHubState.inquiryMeta[id] || { id }), replySentAt: res.sentAt };
      if (typeof wsOfficeReplySent === 'function') wsOfficeReplySent(id);
      if (typeof opsApprovalsReplySent === 'function') opsApprovalsReplySent();
      crmInvalidateCache({ urgent: true, customers: true, reminders: true });
      notify(res.message || '답변 메일을 보냈어요.');
      if (typeof wiLoad === 'function') void wiLoad();
    } else if (kind === 'messenger-clip') {
      const res = await api('/api/crm/messenger-clip', {
        targetType: values.targetType,
        targetId: values.targetId,
        messageText: values.messageText,
        channelName: form.dataset.channelName || '',
        authorName: form.dataset.authorName || '',
        channelId: form.dataset.channelId || '',
        messageId: form.dataset.messageId || '',
      });
      closeModal();
      crmInvalidateCache({ urgent: false, customers: true, reminders: false });
      notify('메신저 내용을 고객 기록에 붙였어요.');
      if (res.href && state.tab === 'crm') void crmLoadCustomers({ quiet: true });
    }
  } catch (error) {
    if (error?.code === 'SESSION_CHANGED') return;
    const why = error.message || '저장하지 못했어요.';
    if (errBox?.isConnected) {
      errBox.textContent = why;
      // 휴대폰에서는 까닭이 화면 밖이나 창 머리 뒤에 있을 수 있다
      errBox.scrollIntoView?.({ block: 'center' });
    }
    // 보내는 동안 창을 닫았으면 오류 칸이 화면에 없다. 누구께 보내던 답장인지와 함께 알린다
    else notify(kind === 'send-inquiry-reply' ? `${form.querySelector('input[readonly]')?.value || '고객'} 님께 보내던 답장이에요. ${why}` : why);
  } finally {
    if (submit?.isConnected) submit.disabled = false;
  }
});
