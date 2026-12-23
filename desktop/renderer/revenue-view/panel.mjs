import {
  MONTH_RE, MONTH_FORMAT_ERROR, ISSUE_KIND_KO, PAGE_SIZE, shiftMonth, hasProvisionalState, fmtLastCheck, formatIssueMoneyText,
} from './domain.mjs';
import { makeEl, isDisabled } from './dom.mjs';

export function createPanel({
  doc, uid, state, session, actions, entries, entryForm,
  openPanel, closePanel, loadSnapshot,
}) {
  const { invokeRevenue, applySnapshotPayload, renderPanel, scheduleAutoRefresh } = actions;
  const { entryDetail, prevPageBtn, nextPageBtn, toggleVoidConfirmRow } = entries;
  const { formSection, regenIdBtn, submitBtn } = entryForm;

  const root = makeEl(doc, 'div', 'rev-root');
  root.setAttribute('data-revenue-root', '');
  root.hidden = true;

  // 결제 비서 위에 놓이는 매출 관리 진입 항목
  const launcher = makeEl(doc, 'section', 'rev-launcher');
  launcher.setAttribute('aria-label', '매출 관리');
  const launcherTitle = makeEl(doc, 'h3', 'rev-launcher-title', '매출 관리');
  const launcherGuide = makeEl(
    doc,
    'p',
    'rev-launcher-guide',
    '이번 달 매출과 미수, 지출을 한 화면에서 맞춥니다.'
  );
  const launcherActions = makeEl(doc, 'div', 'rev-launcher-actions');
  const openBtn = makeEl(doc, 'button', 'open-revenue-button', '매출 관리 열기');
  openBtn.type = 'button';
  openBtn.setAttribute('data-rev-act', 'open-panel');
  openBtn.setAttribute('aria-haspopup', 'dialog');
  openBtn.setAttribute('aria-expanded', 'false');
  const launcherNotice = makeEl(doc, 'p', 'billing-status');
  launcherNotice.setAttribute('role', 'status');
  launcherNotice.setAttribute('aria-live', 'polite');
  launcherActions.append(openBtn);
  launcher.append(launcherTitle, launcherGuide, launcherActions, launcherNotice);

  // 매출 관리 독립 패널
  const dialog = makeEl(doc, 'dialog', 'rev-dialog');
  dialog.setAttribute('data-revenue-panel', '');
  dialog.setAttribute('aria-labelledby', `${uid}-title`);
  dialog.hidden = true;

  // 1) 상단 헤더 및 액션 바
  const topbar = makeEl(doc, 'header', 'rev-topbar');
  const titleGroup = makeEl(doc, 'div', 'rev-title-group');
  const panelTitle = makeEl(doc, 'h2', 'rev-panel-title', '매출 관리');
  panelTitle.id = `${uid}-title`;
  panelTitle.setAttribute('tabindex', '-1');
  const metaText = makeEl(doc, 'p', 'rev-meta-text');
  titleGroup.append(panelTitle, metaText);

  const toolbar = makeEl(doc, 'div', 'rev-toolbar');
  const monthGroup = makeEl(doc, 'div', 'rev-month-group');
  const monthLabel = makeEl(doc, 'label', 'rev-month-label', '조회 월');
  monthLabel.setAttribute('for', `${uid}-month`);
  const prevMonthBtn = makeEl(doc, 'button', 'rev-btn-small', '이전 달');
  prevMonthBtn.type = 'button';
  prevMonthBtn.setAttribute('data-rev-act', 'prev-month');
  prevMonthBtn.setAttribute('aria-label', '이전 달 조회');
  const monthInput = makeEl(doc, 'input', 'rev-month-input');
  monthInput.type = 'month';
  monthInput.id = `${uid}-month`;
  monthInput.setAttribute('aria-label', '조회할 연월');
  const nextMonthBtn = makeEl(doc, 'button', 'rev-btn-small', '다음 달');
  nextMonthBtn.type = 'button';
  nextMonthBtn.setAttribute('data-rev-act', 'next-month');
  nextMonthBtn.setAttribute('aria-label', '다음 달 조회');
  monthGroup.append(monthLabel, prevMonthBtn, monthInput, nextMonthBtn);

  const refreshBtn = makeEl(doc, 'button', '', '새로고침');
  refreshBtn.type = 'button';
  refreshBtn.setAttribute('data-rev-act', 'refresh');

  const scanBtn = makeEl(doc, 'button', '', '지금 점검');
  scanBtn.type = 'button';
  scanBtn.setAttribute('data-rev-act', 'scan');

  const folderBtn = makeEl(doc, 'button', '', '입력 폴더 열기');
  folderBtn.type = 'button';
  folderBtn.setAttribute('data-rev-act', 'folder');

  const exportBtn = makeEl(doc, 'button', '', '월별 CSV 내보내기');
  exportBtn.type = 'button';
  exportBtn.setAttribute('data-rev-act', 'export');

  const closeBtn = makeEl(doc, 'button', '', '닫기');
  closeBtn.type = 'button';
  closeBtn.setAttribute('data-rev-act', 'close-panel');

  toolbar.append(monthGroup, refreshBtn, scanBtn, folderBtn, exportBtn, closeBtn);
  topbar.append(titleGroup, toolbar);

  // 2) 고정 오류, 잠정 집계, 상태 배너
  const bannersEl = makeEl(doc, 'div', 'rev-banners');
  const errorBannerEl = makeEl(doc, 'p', 'rev-banner rev-banner-error');
  errorBannerEl.setAttribute('role', 'alert');
  errorBannerEl.setAttribute('data-rev-error', '');
  errorBannerEl.hidden = true;

  const provisionalBannerEl = makeEl(
    doc,
    'p',
    'rev-banner rev-banner-provisional',
    '확인할 것이 남아 있어 지금 금액은 잠정입니다. 확인할 것부터 봐 주세요.'
  );
  provisionalBannerEl.setAttribute('role', 'status');
  provisionalBannerEl.setAttribute('data-rev-provisional', '');
  provisionalBannerEl.hidden = true;

  const statusBannerEl = makeEl(doc, 'p', 'rev-banner rev-banner-status');
  statusBannerEl.setAttribute('role', 'status');
  statusBannerEl.setAttribute('aria-live', 'polite');
  statusBannerEl.setAttribute('data-rev-status', '');
  statusBannerEl.hidden = true;

  bannersEl.append(errorBannerEl, provisionalBannerEl);

  // 3) 본문 작업 공간 (왼쪽 집계 및 목록 독립 스크롤 + 오른쪽 입력 폼 독립 스크롤)
  const workspace = makeEl(doc, 'div', 'rev-workspace');
  const mainPane = makeEl(doc, 'div', 'rev-main-pane');
  const sidePane = makeEl(doc, 'aside', 'rev-side-pane');
  sidePane.setAttribute('aria-label', '자세히와 새 거래');

  // 왼쪽 3-1: 경고 및 입금기한 + 폴더 자동 점검 설정 (최우선 배치)
  const issueSection = makeEl(doc, 'section', 'rev-section');
  issueSection.setAttribute('aria-labelledby', `${uid}-sec-issues`);
  const issueHead = makeEl(doc, 'div', 'rev-sec-head');
  const issueTitle = makeEl(doc, 'h3', 'rev-sec-title', '확인할 것');
  issueTitle.id = `${uid}-sec-issues`;
  const issueSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '전용 폴더에 매출양식.csv(UTF-8) 꼴로 넣으면 점검할 때 불러옵니다.'
  );
  issueHead.append(issueTitle, issueSub);

  const settingsBar = makeEl(doc, 'div', 'rev-settings-bar');
  const autoToggleBtn = makeEl(doc, 'button', '', '폴더 자동 점검 켜기 (현재 꺼짐)');
  autoToggleBtn.type = 'button';
  autoToggleBtn.setAttribute('data-rev-act', 'toggle-auto');
  autoToggleBtn.setAttribute('aria-pressed', 'false');

  const leadGroup = makeEl(doc, 'div', 'rev-lead-group');
  const leadLabel = makeEl(doc, 'label', '', '기한 미리 알림(0~30일)');
  leadLabel.setAttribute('for', `${uid}-lead`);
  const leadInput = makeEl(doc, 'input', 'rev-lead-input');
  leadInput.type = 'number';
  leadInput.id = `${uid}-lead`;
  leadInput.min = '0';
  leadInput.max = '30';
  leadInput.step = '1';
  leadInput.value = '7';
  const leadSaveBtn = makeEl(doc, 'button', 'rev-btn-small', '알림 일수 저장');
  leadSaveBtn.type = 'button';
  leadSaveBtn.setAttribute('data-rev-act', 'save-lead');
  leadGroup.append(leadLabel, leadInput, leadSaveBtn);

  settingsBar.append(autoToggleBtn, leadGroup);
  const issueBody = makeEl(doc, 'div', 'rev-issue-body');
  issueSection.append(issueHead, settingsBar, issueBody);

  // 왼쪽 3-5: 저장 위치 및 데이터 삭제 고지 (필수 안내)
  const privacyNote = makeEl(
    doc,
    'p',
    'rev-privacy-note',
    '매출 기록과 전용 폴더 파일은 로그인한 앱 회원별로 이 PC에 저장됩니다. 이 PC의 같은 사용자 계정을 쓰는 사람은 저장된 파일을 볼 수 있으며, 이 PC의 내 자료 지우기에서 회원 전체 「모두 지우기」를 눌러 지울 때만 매출 기록과 매출 전용 폴더에 넣은 CSV 원본, 내보낸 파일도 함께 지워집니다. 회사 칸을 개별로 지워도 매출 기록과 전용 폴더 파일은 유지됩니다.'
  );

  sidePane.append(entryDetail, issueSection, formSection);
  workspace.append(mainPane, sidePane);
  const statusBar = makeEl(doc, 'footer', 'rev-statusbar');
  statusBar.append(statusBannerEl);
  dialog.append(topbar, bannersEl, workspace, statusBar);
  root.append(launcher, dialog);

  function setBusy(next) {
    const controls = [
      prevMonthBtn,
      monthInput,
      nextMonthBtn,
      refreshBtn,
      scanBtn,
      folderBtn,
      exportBtn,
      autoToggleBtn,
      leadSaveBtn,
      prevPageBtn,
      nextPageBtn,
      regenIdBtn,
      submitBtn,
    ];
    for (const ctrl of controls) {
      if (next) ctrl.setAttribute('aria-disabled', 'true');
      else ctrl.removeAttribute('aria-disabled');
    }
    entries.setBusy(next);
    if (next) dialog.setAttribute('aria-busy', 'true');
    else dialog.removeAttribute('aria-busy');
    updatePagerButtons();
  }

  function updatePagerButtons() {
    const total = Math.max(0, state.totalEntries);
    const hasPrev = state.offset > 0;
    const hasNext = state.offset + PAGE_SIZE < total;
    prevPageBtn.disabled = session.busy || session.monthInvalid || !hasPrev;
    nextPageBtn.disabled = session.busy || session.monthInvalid || !hasNext;
    exportBtn.disabled = session.monthInvalid;
    refreshBtn.disabled = session.monthInvalid;
    if (session.busy || session.monthInvalid) {
      exportBtn.setAttribute('aria-disabled', 'true');
      refreshBtn.setAttribute('aria-disabled', 'true');
    } else {
      exportBtn.removeAttribute('aria-disabled');
      refreshBtn.removeAttribute('aria-disabled');
    }
  }

  function ensureValidMonthInput() {
    const raw = String(monthInput.value || '').trim();
    if (session.monthInvalid || !MONTH_RE.test(raw)) {
      session.monthInvalid = true;
      state.errorText = MONTH_FORMAT_ERROR;
      state.statusText = '';
      updatePagerButtons();
      renderBanners();
      return false;
    }
    return true;
  }

  function onMonthChange() {
    if (session.disposed || session.busy || !session.activeOwner) return;
    const nextMonth = String(monthInput.value || '').trim();
    if (!MONTH_RE.test(nextMonth)) {
      session.monthInvalid = true;
      state.errorText = MONTH_FORMAT_ERROR;
      state.statusText = '';
      updatePagerButtons();
      renderBanners();
      return;
    }
    const wasInvalid = session.monthInvalid;
    session.monthInvalid = false;
    updatePagerButtons();
    if (nextMonth === state.month && state.offset === 0 && state.loadedOnce) {
      if (wasInvalid) {
        state.errorText = '';
        renderBanners();
      }
      return;
    }
    void loadSnapshot({ month: nextMonth, offset: 0, preserveScan: true });
  }

  function renderBanners() {
    const errText = state.errorText || (session.monthInvalid ? MONTH_FORMAT_ERROR : '');
    const hasErr = Boolean(errText);
    errorBannerEl.textContent = errText;
    errorBannerEl.hidden = !hasErr;

    const isProvisional = state.loadedOnce && hasProvisionalState(state);
    provisionalBannerEl.hidden = !isProvisional;

    const hasStatus = Boolean(state.statusText);
    statusBannerEl.textContent = state.statusText;
    statusBannerEl.hidden = !hasStatus;
  }

  function renderHeaderAndSettings() {
    if (!session.monthInvalid && monthInput.value !== state.month) monthInput.value = state.month;
    metaText.textContent = `기준일 ${state.today} / 마지막 점검 ${fmtLastCheck(state.lastCheck)}`;

    autoToggleBtn.setAttribute('aria-pressed', String(state.auto));
    autoToggleBtn.className = state.auto ? 'rev-btn-active' : '';
    autoToggleBtn.textContent = state.auto
      ? '폴더 자동 점검 켜짐 (15분마다)'
      : '폴더 자동 점검 켜기 (현재 꺼짐)';

    if (!doc || doc.activeElement !== leadInput) {
      leadInput.value = String(state.leadDays);
    }
    entryForm.updateDateLimit();
  }

  function renderIssuesSection() {
    const scanErrors = state.scan?.errors || [];
    const issues = state.issues || [];
    if (!scanErrors.length && !issues.length) {
      const empty = makeEl(
        doc,
        'p',
        'rev-empty-text',
        state.loadedOnce
          ? '현재 확인된 파일 오류나 기한 경고가 없습니다.'
          : '매출 내역을 불러오고 있습니다.'
      );
      issueBody.replaceChildren(empty);
      return;
    }

    const list = makeEl(doc, 'ul', 'rev-issue-list');
    for (const errMsg of scanErrors) {
      const li = makeEl(doc, 'li', 'rev-issue-item');
      const tag = makeEl(doc, 'span', 'rev-issue-tag is-error', '폴더 파일 오류');
      const msg = makeEl(doc, 'span', 'rev-issue-msg', errMsg);
      li.append(tag, msg);
      list.append(li);
    }
    for (const item of issues) {
      const li = makeEl(doc, 'li', 'rev-issue-item');
      const kindLabel = ISSUE_KIND_KO[item.kind] || item.kind || '점검 필요';
      const tagText = item.ref ? `${kindLabel} (${item.ref})` : kindLabel;
      const isErrorKind =
        item.kind === 'overdue' ||
        item.kind === 'refund' ||
        item.kind === 'over_refund' ||
        item.kind === 'excess_refund' ||
        item.kind === 'error';
      const tag = makeEl(
        doc,
        'span',
        isErrorKind ? 'rev-issue-tag is-error' : 'rev-issue-tag',
        tagText
      );
      const msgText = formatIssueMoneyText(item.message) || '내역을 확인해 주세요.';
      const msg = makeEl(doc, 'span', 'rev-issue-msg', msgText);
      li.append(tag, msg);
      list.append(li);
    }
    issueBody.replaceChildren(list);
  }

  function resetSettings() {
    monthInput.value = state.month;
    leadInput.value = String(state.leadDays);
    autoToggleBtn.setAttribute('aria-pressed', 'false');
    autoToggleBtn.className = '';
    autoToggleBtn.textContent = '폴더 자동 점검 켜기 (현재 꺼짐)';
    metaText.textContent = '';
  }

  function clearBanners(authNotice) {
    errorBannerEl.textContent = '';
    errorBannerEl.hidden = true;
    provisionalBannerEl.hidden = true;
    statusBannerEl.textContent = '';
    statusBannerEl.hidden = true;
    launcherNotice.textContent = authNotice;
  }

  async function onScan() {
    if (session.disposed || session.busy || !session.activeOwner) return;
    state.statusText = '전용 폴더의 CSV 파일을 점검하고 있습니다.';
    renderBanners();
    const res = await invokeRevenue('scan');
    if (!res || res.ok !== true) return;

    applySnapshotPayload(res, { preserveScan: false });
    const scan = state.scan;
    if (scan) {
      const errCount = scan.errors.length;
      state.statusText = errCount > 0
        ? `폴더 점검 완료 (추가 ${scan.added}건, 건너뜀 ${scan.skipped}건, 오류 ${errCount}건). 오류 내역을 확인해 주세요.`
        : `폴더 점검 완료 (추가 ${scan.added}건, 건너뜀 ${scan.skipped}건).`;
    } else {
      state.statusText = '폴더 점검을 마쳤습니다.';
    }
    state.errorText = '';
    renderPanel();
    scheduleAutoRefresh();
  }

  async function onSaveSettings(nextAuto, rawLeadDays) {
    if (session.disposed || session.busy || !session.activeOwner) return;
    const trimmed = String(rawLeadDays ?? '').trim();
    const parsed = Number(trimmed);
    if (trimmed === '' || !Number.isInteger(parsed) || parsed < 0 || parsed > 30) {
      state.errorText = '기한 미리 알림 일수는 0일에서 30일 사이의 정수로 입력해 주세요.';
      renderBanners();
      try { leadInput.focus?.({ preventScroll: true }); } catch {}
      return;
    }
    state.statusText = '매출 점검 설정을 저장하고 있습니다.';
    renderBanners();
    const res = await invokeRevenue('settings', { auto: Boolean(nextAuto), leadDays: parsed });
    if (!res || res.ok !== true) return;

    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = state.auto
      ? `설정을 저장했습니다. 로그인 중 15분마다 전용 폴더를 자동 점검하며 기한 ${state.leadDays}일 전부터 알립니다.`
      : `설정을 저장했습니다. 폴더 자동 점검은 꺼져 있으며 기한 ${state.leadDays}일 전부터 알립니다.`;
    renderPanel();
    scheduleAutoRefresh();
  }

  async function onOpenFolder() {
    if (session.disposed || session.busy || !session.activeOwner) return;
    state.statusText = '매출 전용 입력 폴더를 열고 있습니다.';
    renderBanners();
    const res = await invokeRevenue('folder');
    if (!res || res.ok !== true) return;

    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = '매출 입력 폴더를 열었습니다. 폴더 안의 매출양식.csv(UTF-8) 양식에 맞춰 파일을 넣어 주세요.';
    renderPanel();
    scheduleAutoRefresh();
  }

  async function onExportCsv() {
    if (session.disposed || session.busy || !session.activeOwner) return;
    if (!ensureValidMonthInput()) return;
    const exportOwner = session.activeOwner;
    const exportMonth = state.month;
    const exportOffset = state.offset;
    state.statusText = `${exportMonth} 등록 거래 CSV를 내보내고 있습니다.`;
    renderBanners();
    const res = await invokeRevenue('export');
    if (!res) return;
    if (res.ok !== true) {
      const exportGen = session.gen;
      const savedError = state.errorText;
      const snap = await invokeRevenue(
        'snapshot',
        { month: exportMonth, offset: exportOffset },
        { isBackgroundPoll: true }
      );
      if (session.disposed || !session.panelOpen || session.suspended || session.activeOwner !== exportOwner || session.gen !== exportGen) return;
      if (snap && snap.ok === true) {
        applySnapshotPayload(snap);
        state.errorText = savedError;
        state.statusText = '';
        renderPanel();
        scheduleAutoRefresh();
      } else if (snap) {
        state.errorText = savedError;
        renderBanners();
      }
      return;
    }

    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = res.exported === false
      ? `${state.month}에 내보낼 등록 거래가 없거나 내보내기가 완료되지 않았습니다.`
      : `${state.month} 등록 거래를 CSV로 내보내고 결과 폴더를 열었습니다.`;
    renderPanel();
    scheduleAutoRefresh();
  }

  const onOpenClick = event => {
    if (session.disposed || isDisabled(openBtn)) return;
    event?.preventDefault?.();
    void openPanel();
  };
  const onCloseClick = event => {
    if (session.disposed || isDisabled(closeBtn)) return;
    event?.preventDefault?.();
    closePanel({ restoreFocus: true });
  };
  const onRefreshClick = event => {
    if (session.disposed || isDisabled(refreshBtn)) return;
    event?.preventDefault?.();
    if (!ensureValidMonthInput()) return;
    void loadSnapshot({ month: state.month, offset: state.offset, preserveScan: true });
  };
  const onPrevMonthClick = event => {
    if (session.disposed || isDisabled(prevMonthBtn)) return;
    event?.preventDefault?.();
    const prev = shiftMonth(state.month, -1);
    void loadSnapshot({ month: prev, offset: 0, preserveScan: true });
  };
  const onNextMonthClick = event => {
    if (session.disposed || isDisabled(nextMonthBtn)) return;
    event?.preventDefault?.();
    const next = shiftMonth(state.month, 1);
    void loadSnapshot({ month: next, offset: 0, preserveScan: true });
  };
  const onScanClick = event => {
    if (session.disposed || isDisabled(scanBtn)) return;
    event?.preventDefault?.();
    void onScan();
  };
  const onToggleAutoClick = event => {
    if (session.disposed || isDisabled(autoToggleBtn)) return;
    event?.preventDefault?.();
    void onSaveSettings(!state.auto, leadInput.value);
  };
  const onSaveLeadClick = event => {
    if (session.disposed || isDisabled(leadSaveBtn)) return;
    event?.preventDefault?.();
    void onSaveSettings(state.auto, leadInput.value);
  };
  const onFolderClick = event => {
    if (session.disposed || isDisabled(folderBtn)) return;
    event?.preventDefault?.();
    void onOpenFolder();
  };
  const onExportClick = event => {
    if (session.disposed || isDisabled(exportBtn)) return;
    event?.preventDefault?.();
    void onExportCsv();
  };
  const onPrevPageClick = event => {
    if (session.disposed || isDisabled(prevPageBtn) || state.offset <= 0) return;
    event?.preventDefault?.();
    if (!ensureValidMonthInput()) return;
    void loadSnapshot({ month: state.month, offset: Math.max(0, state.offset - PAGE_SIZE), preserveScan: true });
  };
  const onNextPageClick = event => {
    if (session.disposed || isDisabled(nextPageBtn) || state.offset + PAGE_SIZE >= state.totalEntries) return;
    event?.preventDefault?.();
    if (!ensureValidMonthInput()) return;
    void loadSnapshot({ month: state.month, offset: state.offset + PAGE_SIZE, preserveScan: true });
  };
  function getFocusableInDialog() {
    if (typeof dialog.querySelectorAll !== 'function') return [];
    const selector = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return [...dialog.querySelectorAll(selector)].filter(el => {
      if (!el || el.hidden || el.disabled) return false;
      let cur = el;
      while (cur && cur !== dialog) {
        if (cur.hidden) return false;
        cur = cur.parentElement;
      }
      return true;
    });
  }

  function onDialogKeyDown(event) {
    if (session.disposed || !session.panelOpen || event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault?.();
      event.stopPropagation?.();
      if (state.confirmVoidId) {
        toggleVoidConfirmRow('', { focusTarget: 'trigger', triggerEntryId: state.confirmVoidId });
        return;
      }
      closePanel({ restoreFocus: true });
      return;
    }
    if (event.key === 'Tab') {
      const items = getFocusableInDialog();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = doc?.activeElement;
      if (event.shiftKey) {
        if (active === first || (active && typeof dialog.contains === 'function' && !dialog.contains(active))) {
          event.preventDefault?.();
          event.stopPropagation?.();
          try { last.focus?.({ preventScroll: true }); } catch {}
        } else {
          event.stopPropagation?.();
        }
      } else if (active === last || (active && typeof dialog.contains === 'function' && !dialog.contains(active))) {
        event.preventDefault?.();
        event.stopPropagation?.();
        try { first.focus?.({ preventScroll: true }); } catch {}
      } else {
        event.stopPropagation?.();
      }
    }
  }

  function onDialogCancel(event) {
    event?.preventDefault?.();
    if (session.panelOpen) closePanel({ restoreFocus: true });
  }

  openBtn.addEventListener('click', onOpenClick);
  closeBtn.addEventListener('click', onCloseClick);
  refreshBtn.addEventListener('click', onRefreshClick);
  prevMonthBtn.addEventListener('click', onPrevMonthClick);
  nextMonthBtn.addEventListener('click', onNextMonthClick);
  scanBtn.addEventListener('click', onScanClick);
  autoToggleBtn.addEventListener('click', onToggleAutoClick);
  leadSaveBtn.addEventListener('click', onSaveLeadClick);
  folderBtn.addEventListener('click', onFolderClick);
  exportBtn.addEventListener('click', onExportClick);
  prevPageBtn.addEventListener('click', onPrevPageClick);
  nextPageBtn.addEventListener('click', onNextPageClick);
  monthInput.addEventListener('change', onMonthChange);
  dialog.addEventListener('keydown', onDialogKeyDown);
  dialog.addEventListener('cancel', onDialogCancel);

  return {
    root, openBtn, launcherNotice, dialog, panelTitle, workspace, mainPane, sidePane, privacyNote,
    monthInput, setBusy, updatePagerButtons,
    renderHeaderAndSettings, renderBanners, renderIssuesSection, resetSettings, clearBanners,
    clearIssues() { issueBody.replaceChildren(); },
    dispose() {
      openBtn.removeEventListener('click', onOpenClick);
      closeBtn.removeEventListener('click', onCloseClick);
      refreshBtn.removeEventListener('click', onRefreshClick);
      prevMonthBtn.removeEventListener('click', onPrevMonthClick);
      nextMonthBtn.removeEventListener('click', onNextMonthClick);
      scanBtn.removeEventListener('click', onScanClick);
      autoToggleBtn.removeEventListener('click', onToggleAutoClick);
      leadSaveBtn.removeEventListener('click', onSaveLeadClick);
      folderBtn.removeEventListener('click', onFolderClick);
      exportBtn.removeEventListener('click', onExportClick);
      prevPageBtn.removeEventListener('click', onPrevPageClick);
      nextPageBtn.removeEventListener('click', onNextPageClick);
      monthInput.removeEventListener('change', onMonthChange);
      dialog.removeEventListener('keydown', onDialogKeyDown);
      dialog.removeEventListener('cancel', onDialogCancel);
    },
  };
}
