// 솔리오 고객용 매출 관리 뷰(독립 패널). 여는 단추는 밖에 있다(내 가게의 「가게 돈」, 오늘 목록의 돈 줄, Ctrl K).
// DOM 조작은 textContent와 createElement만 사용하며 인증 변경 시 화면, 입력, 타이머, 이전 응답을 즉시 폐기한다.

import { createBusiness } from './revenue-business.mjs';
import {
  AUTO_POLL_MS, ERROR_KO, MONTH_RE, ownerKey, sessionChanged,
  localDay, localMonth, isValidIsoDate, resolveErrorText, normalizeSummary, normalizeEntry, normalizeScan,
} from './revenue-view/domain.mjs';
import { normalizeFlowPayload, normalizeManagementPayload } from './revenue-view/management-data.mjs';
import { createEntryForm } from './revenue-view/entry-form.mjs';
import { createEntries } from './revenue-view/entries.mjs';
import { createSummary } from './revenue-view/summary.mjs';
import { createPanel } from './revenue-view/panel.mjs';
import { createFlow } from './revenue-view/flow.mjs';

export {
  ENTRY_TYPES, CURRENCIES, PAGE_SIZE, AUTO_POLL_MS, isValidRevenueCode, isValidIsoDate,
  generateEntryId, isPositiveDecimal, isNonNegativeDecimal, isPositiveAmountString,
  formatDecimalMoney, validateRevenueEntry,
} from './revenue-view/domain.mjs';

function resolveRevenueCall(api) {
  if (typeof api === 'function') return api;
  if (api && typeof api.revenue === 'function') return (action, owner, input) => api.revenue(action, owner, input);
  return null;
}

let uidCounter = 0;

/* onNotice(글): 로그인이 바뀌어 창이 스스로 닫힐 때 그 까닭을 밖에 말한다.
   onClose(단추): 사람이 창을 닫았다. 연 단추를 건네, 그사이 화면이 다시 그려져 그 단추가 없어졌으면 밖에서 초점의 자리를 찾고, 창에서 적은 돈이 비치는 목록을 다시 읽게 한다 */
export function mountRevenue(host, api, { onNotice = () => {}, onClose = () => {} } = {}) {
  if (!host) {
    return {
      show() { return Promise.resolve(); },
      hideAndClear() {},
      clearForAuthChange() {},
      open() { return Promise.resolve(); },
      close() {},
      isOpen() { return false; },
      dispose() {},
    };
  }

  const doc = host.ownerDocument || globalThis.document;
  const win = doc?.defaultView || null;
  const Clock = win?.Date ?? Date;
  const uid = `rev-${++uidCounter}`;

  const session = {
    activeOwner: '',
    gen: 0,
    busy: false,
    disposed: false,
    panelOpen: false,
    suspended: false,
    monthInvalid: false,
  };
  let pendingBusinessRes = null;
  let pollGen = 0;
  let autoTimer = null;
  let pendingDayRefresh = false;
  let lastLocalDay = '';
  // 닫으면 초점은 창을 연 그 단추로 돌아간다
  let cameFrom = null;

  const makeInitialState = () => {
    const now = new Clock();
    const today = localDay(now);
    lastLocalDay = today;
    return {
      month: localMonth(now),
      today,
      offset: 0,
      auto: false,
      leadDays: 7,
      lastCheck: null,
      totals: [],
      departments: [],
      issues: [],
      entries: [],
      totalEntries: 0,
      scan: null,
      flow: null,
      management: null,
      errorText: '',
      statusText: '',
      confirmVoidId: '',
      loadedOnce: false,
    };
  };

  // 각 패널이 같은 상태를 참조하므로 회원 전환 때도 이 객체 안의 값을 초기화한다.
  const state = makeInitialState();
  const actions = {
    invokeRevenue, applySnapshotPayload, renderPanel, scheduleAutoRefresh,
    renderBanners: () => panel.renderBanners(),
  };
  const entryForm = createEntryForm({ doc, uid, Clock, state, session, actions, syncLocalToday });
  const entries = createEntries({
    doc, uid, state, session, actions, updatePagerButtons: () => panel.updatePagerButtons(),
  });
  const panel = createPanel({
    doc, uid, state, session, actions, entries, entryForm,
    closePanel, loadSnapshot,
  });
  const summary = createSummary({ doc, uid, state });
  const flow = createFlow({ doc, uid, state, session, actions, panel });
  const businessUi = createBusiness({
    doc,
    uid,
    request: (action, payload) => requestBusiness(action, payload),
  });

  const {
    root, dialog, panelTitle, mainPane, privacyNote,
    monthInput, updatePagerButtons,
    renderHeaderAndSettings, renderBanners, renderIssuesSection,
  } = panel;
  const { kpiBand, totalsSection, deptSection, renderTotalsSection, renderDepartmentsSection } = summary;
  const { updateRefDuplicateHint, resetFormInputs } = entryForm;
  const { entriesSection, renderEntriesSection } = entries;
  const { flowSection, syncMgmtBusyState, renderFlowSection, clearRetry } = flow;

  mainPane.append(kpiBand, entriesSection, flowSection, businessUi.root, totalsSection, deptSection, privacyNote);

  function hasApi() {
    return Boolean(resolveRevenueCall(api));
  }

  function clearAutoTimer() {
    if (autoTimer !== null) {
      const clearT = win?.clearTimeout ? win.clearTimeout.bind(win) : clearTimeout;
      clearT(autoTimer);
      autoTimer = null;
    }
  }

  function syncLocalToday() {
    const nowDay = localDay(new Clock());
    if (!isValidIsoDate(nowDay) || nowDay === lastLocalDay) return false;
    lastLocalDay = nowDay;
    if (nowDay === state.today) return false;
    const prevToday = state.today;
    state.today = nowDay;
    pendingDayRefresh = true;
    entryForm.syncLocalDay(nowDay, prevToday);
    renderHeaderAndSettings();
    return true;
  }

  function scheduleAutoRefresh() {
    clearAutoTimer();
    if (session.disposed || !session.panelOpen || !session.activeOwner || session.suspended || doc?.hidden) return;
    const setT = win?.setTimeout ? win.setTimeout.bind(win) : setTimeout;
    autoTimer = setT(() => {
      autoTimer = null;
      if (session.disposed || !session.panelOpen || !session.activeOwner || session.suspended || doc?.hidden) return;
      const dayChanged = syncLocalToday();
      if (dayChanged || pendingDayRefresh || state.auto) {
        void pollLatestSnapshot({ force: dayChanged || pendingDayRefresh });
      } else {
        scheduleAutoRefresh();
      }
    }, AUTO_POLL_MS);
    autoTimer?.unref?.();
  }

  function setBusy(next) {
    session.busy = next;
    syncMgmtBusyState(next);
    businessUi.setBusy(Boolean(next));
    panel.setBusy(next);
  }

  function renderPanel(focusCheckKey) {
    renderHeaderAndSettings();
    renderBanners();
    renderFlowSection(focusCheckKey);
    if (pendingBusinessRes) {
      const bizRes = pendingBusinessRes;
      pendingBusinessRes = null;
      businessUi.update(bizRes);
    }
    renderIssuesSection();
    renderTotalsSection();
    renderDepartmentsSection();
    renderEntriesSection();
    updateRefDuplicateHint();
  }

  function applySnapshotPayload(res, { preserveScan = false } = {}) {
    if (!res || typeof res !== 'object') return;
    pendingBusinessRes = res;
    const prevToday = state.today;
    if (typeof res.month === 'string' && MONTH_RE.test(res.month.trim())) {
      state.month = res.month.trim();
    }
    state.flow = normalizeFlowPayload(res.flow, state.month);
    if (typeof res.today === 'string' && isValidIsoDate(res.today.trim())) {
      state.today = res.today.trim();
    } else if (!preserveScan) {
      state.today = '';
    }
    if (!preserveScan) {
      state.errorText = '';
    }
    flow.syncPendingRules(preserveScan);
    state.management = normalizeManagementPayload(res.management, state.month, state.today);
    if (state.management && Array.isArray(res.business?.renewals?.overlaps)) {
      state.management.overlapCurrencies = res.business.renewals.overlaps.map((o) => o?.currency).filter(Boolean);
    }
    flow.syncPlanDateBounds();
    if (typeof res.auto === 'boolean') {
      state.auto = res.auto;
    }
    if (typeof res.leadDays === 'number' && Number.isFinite(res.leadDays)) {
      state.leadDays = Math.max(0, Math.min(30, Math.trunc(res.leadDays)));
    }
    if (res.lastCheck === null || typeof res.lastCheck === 'string') {
      state.lastCheck = res.lastCheck;
    }
    if (Array.isArray(res.totals)) {
      state.totals = res.totals.map(normalizeSummary);
    }
    if (Array.isArray(res.departments)) {
      state.departments = res.departments.map(normalizeSummary);
    }
    if (Array.isArray(res.issues)) {
      state.issues = res.issues.map(x => ({
        kind: String(x?.kind ?? ''),
        ref: String(x?.ref ?? ''),
        message: String(x?.message ?? ''),
        currency: typeof x?.currency === 'string' && x.currency.trim() ? x.currency.trim().toUpperCase() : '',
        dept: typeof x?.dept === 'string' && x.dept.trim() ? x.dept.trim() : '',
      }));
    }
    if (Array.isArray(res.entries)) {
      state.entries = res.entries.map(normalizeEntry);
    }
    if (typeof res.totalEntries === 'number' && Number.isFinite(res.totalEntries)) {
      state.totalEntries = Math.max(0, Math.trunc(res.totalEntries));
    } else if (Array.isArray(res.entries)) {
      state.totalEntries = state.entries.length;
    }
    if (typeof res.offset === 'number' && Number.isFinite(res.offset)) {
      state.offset = Math.max(0, Math.trunc(res.offset));
    }
    if (res.scan && typeof res.scan === 'object') {
      state.scan = normalizeScan(res.scan);
    } else if (!preserveScan) {
      state.scan = null;
    }

    if (state.confirmVoidId && !state.entries.some(e => e.id === state.confirmVoidId && !e.voided)) {
      state.confirmVoidId = '';
    }
    pendingDayRefresh = false;
    entryForm.syncDate(prevToday);
    state.loadedOnce = true;
  }

  function closeDialogElement() {
    if (!session.panelOpen && dialog.hidden) return;
    session.panelOpen = false;
    clearAutoTimer();
    try {
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
    } catch {
      // 미니멀 테스트 DOM 호환
    }
    if (typeof dialog.removeAttribute === 'function') dialog.removeAttribute('open');
    if (dialog.open) {
      try { dialog.open = false; } catch {}
    }
    dialog.hidden = true;
    session.gen += 1;
    pollGen += 1;
    pendingBusinessRes = null;
    if (session.busy) setBusy(false);
    businessUi.clear();
  }

  function wipeStateAndInputs() {
    session.gen += 1;
    pollGen += 1;
    session.monthInvalid = false;
    pendingDayRefresh = false;
    entries.resetTable();
    clearAutoTimer();
    entryForm.resetLock();
    setBusy(false);
    pendingBusinessRes = null;
    Object.assign(state, makeInitialState());
    flow.wipeManagementUiAndDraft();
    businessUi.clear();
    panel.resetSettings();
    entries.resetPager();
    updatePagerButtons();
    resetFormInputs();
    flow.clear();
    panel.clearIssues();
    summary.clear();
    entries.clear();
    panel.clearBanners();
  }

  function clearForAuthChange(codeOrRes) {
    session.suspended = true;
    let errInput;
    if (typeof codeOrRes === 'string') {
      errInput = { code: codeOrRes.trim() || 'AUTH_CHANGED' };
    } else if (codeOrRes && typeof codeOrRes === 'object') {
      const hasCode = typeof codeOrRes.code === 'string' && codeOrRes.code.trim();
      const hasMsg = typeof codeOrRes.message === 'string' && codeOrRes.message.trim();
      errInput = hasCode || hasMsg ? codeOrRes : { ...codeOrRes, code: 'AUTH_CHANGED' };
    } else {
      errInput = { code: 'AUTH_CHANGED' };
    }
    const open = session.panelOpen;
    closeDialogElement();
    wipeStateAndInputs();
    if (open) onNotice(resolveErrorText(errInput));
  }

  function hideAndClear() {
    session.activeOwner = '';
    session.suspended = false;
    closeDialogElement();
    wipeStateAndInputs();
    root.hidden = true;
    host.replaceChildren();
  }

  async function invokeRevenue(action, extraInput = {}, { isBackgroundPoll = false } = {}) {
    const call = resolveRevenueCall(api);
    if (!call || !session.activeOwner || !session.panelOpen || session.disposed) return null;

    const ownerAtCall = session.activeOwner;
    const reqGen = isBackgroundPoll ? session.gen : ++session.gen;
    const myPollGen = ++pollGen;
    if (!isBackgroundPoll) {
      setBusy(true);
      state.errorText = '';
      renderBanners();
    }

    const payload = {
      month: state.month,
      offset: state.offset,
      ...extraInput,
    };

    let res;
    try {
      res = await call(action, ownerAtCall, payload);
    } catch (err) {
      res = {
        ok: false,
        code: typeof err?.code === 'string' ? err.code : 'REQUEST_FAILED',
        message: typeof err?.message === 'string' && /[가-힣]/.test(err.message) ? err.message : '',
      };
    }

    if (session.disposed || !session.panelOpen || ownerAtCall !== session.activeOwner) return null;
    if (isBackgroundPoll) {
      if (reqGen !== session.gen || myPollGen !== pollGen || session.busy) return null;
    } else if (reqGen !== session.gen) {
      return null;
    }

    if (!isBackgroundPoll) setBusy(false);

    if (!res || res.ok !== true) {
      if (sessionChanged(res?.code)) {
        clearForAuthChange(res);
        return null;
      }
      const errCode = typeof res?.code === 'string' ? res.code.trim() : '';
      if (errCode && !ERROR_KO[errCode]) {
        try { globalThis.console?.warn?.(`[revenue] ${action} failed (${errCode})`); } catch {}
      }
      state.errorText = resolveErrorText(res);
      if (!isBackgroundPoll) state.statusText = '';
      renderBanners();
      scheduleAutoRefresh();
      return res || { ok: false };
    }

    session.suspended = false;
    return res;
  }

  async function requestBusiness(action, payload = {}) {
    if (typeof action !== 'string' || !action.trim()) return null;
    if (session.busy || session.disposed || !session.panelOpen || !session.activeOwner) return null;
    const extra = payload && typeof payload === 'object' ? payload : {};
    const res = await invokeRevenue(action.trim(), extra);
    if (!res) return null;
    if (res.ok !== true) return res;
    clearRetry();
    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = '';
    renderPanel();
    scheduleAutoRefresh();
    return res;
  }

  async function loadSnapshot({ month = state.month, offset = state.offset, notice = '', preserveScan = true } = {}) {
    const prevMonth = state.month;
    const prevOffset = state.offset;
    state.statusText = notice || '매출 내역을 불러오는 중입니다.';
    renderBanners();

    const res = await invokeRevenue('snapshot', { month, offset });
    if (!res) return;
    if (res.ok !== true) {
      renderHeaderAndSettings();
      renderFlowSection();
      updatePagerButtons();
      return;
    }

    if (month !== prevMonth || offset !== prevOffset) {
      state.confirmVoidId = '';
    }
    session.monthInvalid = false;
    state.month = month;
    state.offset = offset;
    applySnapshotPayload(res, { preserveScan });
    state.errorText = '';
    state.statusText = notice || `${state.month} 매출 내역을 불러왔습니다.`;
    renderPanel();
    scheduleAutoRefresh();
  }

  async function pollLatestSnapshot({ force = false } = {}) {
    if (session.disposed || !session.panelOpen || !session.activeOwner || session.suspended || (!state.auto && !force) || doc?.hidden || session.busy) {
      scheduleAutoRefresh();
      return;
    }
    const res = await invokeRevenue('snapshot', { month: state.month, offset: state.offset }, { isBackgroundPoll: true });
    if (!res) return;
    if (res.ok === true) {
      applySnapshotPayload(res, { preserveScan: true });
      state.errorText = '';
      renderPanel();
    }
    scheduleAutoRefresh();
  }

  async function openPanel() {
    if (session.disposed || !session.activeOwner || !hasApi()) return;
    if (session.panelOpen && session.busy) return;
    const openingFresh = !session.panelOpen;
    if (openingFresh) {
      wipeStateAndInputs();
      session.panelOpen = true;
      session.suspended = false;
      cameFrom = doc?.activeElement || null;
      dialog.hidden = false;
      try {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      } catch {
        dialog.setAttribute('open', '');
      }
      if (!dialog.open) {
        try { dialog.open = true; } catch {}
      }
      renderPanel();
      try { panelTitle.focus?.({ preventScroll: true }); } catch {}
    }
    await loadSnapshot({ month: state.month, offset: state.offset, preserveScan: !openingFresh });
  }

  function closePanel({ restoreFocus = true } = {}) {
    if (!session.panelOpen) return;
    closeDialogElement();
    wipeStateAndInputs();
    const from = cameFrom;
    cameFrom = null;
    if (restoreFocus) {
      try { from?.focus?.({ preventScroll: true }); } catch {}
    }
    onClose(from);
  }

  function onVisibilityOrFocus() {
    if (session.disposed || !session.panelOpen || !session.activeOwner || session.suspended) return;
    if (doc?.hidden) {
      clearAutoTimer();
      return;
    }
    const dayChanged = syncLocalToday();
    if ((dayChanged || pendingDayRefresh || state.auto) && !session.busy) {
      void pollLatestSnapshot({ force: dayChanged || pendingDayRefresh });
    } else {
      scheduleAutoRefresh();
    }
  }

  doc?.addEventListener?.('visibilitychange', onVisibilityOrFocus);
  win?.addEventListener?.('focus', onVisibilityOrFocus);

  monthInput.value = state.month;
  resetFormInputs();

  return {
    show(ownerOrNull) {
      if (session.disposed) return Promise.resolve();
      const key = ownerKey(ownerOrNull);
      if (!hasApi() || !key) {
        if (!root.hidden || session.activeOwner || session.panelOpen) hideAndClear();
        return Promise.resolve();
      }
      if (!root.hidden && session.activeOwner === key) {
        return Promise.resolve();
      }
      // 새 회원으로 전환하거나 처음 열 때: 이전 회원의 패널, 입력, 타이머, 미완료 응답을 모두 파기한다.
      closeDialogElement();
      wipeStateAndInputs();
      session.activeOwner = key;
      session.suspended = false;
      if (host.firstChild !== root) host.replaceChildren(root);
      root.hidden = false;
      host.hidden = false;
      return Promise.resolve();
    },
    hideAndClear,
    clearForAuthChange,
    open: openPanel,
    close: () => closePanel({ restoreFocus: true }),
    isOpen: () => session.panelOpen,
    dispose() {
      if (session.disposed) return;
      session.disposed = true;
      session.gen += 1;
      pollGen += 1;
      pendingBusinessRes = null;
      if (session.busy) setBusy(false);
      businessUi.clear();
      panel.dispose();
      entryForm.dispose();
      doc?.removeEventListener?.('visibilitychange', onVisibilityOrFocus);
      win?.removeEventListener?.('focus', onVisibilityOrFocus);
      hideAndClear();
    },
  };
}
