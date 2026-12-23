import { CURRENCY_LABEL, formatDecimalMoney } from './domain.mjs';
import { makeEl, isDisabled, rmAttr } from './dom.mjs';
import { createPlans } from './plans.mjs';
import { createReports } from './reports.mjs';
import { createReceipts } from './receipts.mjs';

export function createFlow({ doc, uid, state, session, actions, panel }) {
  const { dialog, workspace, mainPane, sidePane } = panel;
  const flowSection = makeEl(doc, 'section', 'rev-section rev-flow-section');
  flowSection.setAttribute('aria-labelledby', `${uid}-sec-flow`);
  const flowHead = makeEl(doc, 'div', 'rev-sec-head');
  const flowTitle = makeEl(doc, 'h3', 'rev-sec-title', '월별로 남은 돈');
  flowTitle.id = `${uid}-sec-flow`;
  const flowSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '수수료를 뺀 입금에서 사업 지출을 뺀 금액이라 계좌 잔액과 다를 수 있습니다. 분류하지 않은 영수증은 사업비로 잠정 포함하고 개인 결제는 뺍니다.'
  );
  flowHead.append(flowTitle, flowSub);
  const flowBody = makeEl(doc, 'div', 'rev-totals-stack');

  const toggledCheckCurrencies = new Map();
  const pendingCheckKeysByCurrency = new Map();
  const flowDetailsByCurrency = new Map();
  const flowDetailsInitialOpen = new WeakMap();
  let checkDetailsMonth = '';
  const dynamicActionBtns = new Set();
  const focusMetaMap = new WeakMap();
  let nextFocusCandidates = [];
  let pendingActionBtn = null;
  let lastRetryAction = null;
  let lastRetryLabel = '';

  const flowContentWrap = makeEl(doc, 'div', 'rev-flow-content-wrap');
  const mgmtRoot = makeEl(doc, 'div', 'rev-mgmt-root');

  const retryWrap = makeEl(doc, 'div', 'rev-retry-bar');
  retryWrap.hidden = true;

  const controls = { registerDynamicBtn, markActionBusy, registerRetry, clearRetry, renderRetryBar };
  const plans = createPlans({ doc, uid, state, session, actions, controls, retryWrap });
  const { planForm, planBlock } = plans;
  const reports = createReports({ doc, uid, state, mgmtRoot, plans, controls });
  const { reportBlock, forecastBlock, syncPlanFormState, renderManagementDom } = reports;
  const {
    syncPendingRules, buildChecks, formatPersonalSubText, formatUnknownSubText, appendFlowClassificationNotes,
  } = createReceipts({ doc, state, session, actions, controls, renderFlowSection });

  mgmtRoot.append(retryWrap, reportBlock, forecastBlock, planBlock);
  flowSection.append(flowContentWrap, mgmtRoot);
  flowSection.hidden = true;

  function syncMgmtBusyState(next) {
    if (next) {
      flowSection.setAttribute('aria-busy', 'true');
      planForm.setAttribute('aria-busy', 'true');
    } else {
      rmAttr(flowSection, 'aria-busy');
      rmAttr(planForm, 'aria-busy');
      if (pendingActionBtn) {
        rmAttr(pendingActionBtn, 'aria-busy');
        pendingActionBtn = null;
      }
    }
    const planCtrls = plans.inputs;
    for (const ctrl of planCtrls) {
      if (!ctrl) continue;
      ctrl.disabled = Boolean(next);
      if (next) ctrl.setAttribute('aria-disabled', 'true');
      else rmAttr(ctrl, 'aria-disabled');
    }
    for (const btn of dynamicActionBtns) {
      if (!btn) continue;
      if (next) btn.setAttribute('aria-disabled', 'true');
      else rmAttr(btn, 'aria-disabled');
    }
  }

  function markActionBusy(btn) {
    if (!btn) return;
    pendingActionBtn = btn;
    btn.setAttribute('aria-busy', 'true');
  }

  function clearRetry() {
    lastRetryAction = null;
    lastRetryLabel = '';
    retryWrap.replaceChildren();
    retryWrap.hidden = true;
  }

  function renderRetryBar() {
    retryWrap.replaceChildren();
    if (typeof lastRetryAction !== 'function') {
      retryWrap.hidden = true;
      return;
    }
    retryWrap.hidden = false;
    const msg = makeEl(
      doc,
      'span',
      'rev-retry-text',
      state.errorText || `${lastRetryLabel || '요청'} 처리에 실패했습니다. 다시 시도할 수 있습니다.`
    );
    const btn = makeEl(doc, 'button', 'rev-btn rev-retry-btn', '다시 시도');
    btn.type = 'button';
    btn.setAttribute('aria-label', lastRetryLabel ? `${lastRetryLabel} 다시 시도` : '실패한 작업 다시 시도');
    registerDynamicBtn(btn, { kind: 'retry', cur: '', key: '', action: 'retry', id: '' });
    btn.addEventListener('click', () => {
      if (session.disposed || session.busy || isDisabled(btn) || typeof lastRetryAction !== 'function') return;
      const fn = lastRetryAction;
      fn(btn);
    });
    retryWrap.append(msg, btn);
    return btn;
  }

  function registerRetry(label, fn) {
    lastRetryLabel = label;
    lastRetryAction = fn;
    return renderRetryBar() ?? null;
  }

  function registerDynamicBtn(btn, meta) {
    if (session.busy) btn.setAttribute('aria-disabled', 'true');
    dynamicActionBtns.add(btn);
    if (meta) {
      focusMetaMap.set(btn, meta);
      nextFocusCandidates.push({ el: btn, meta });
    }
  }

  function wipeManagementUiAndDraft() {
    plans.clearDraft();
    toggledCheckCurrencies.clear();
    pendingCheckKeysByCurrency.clear();
    flowDetailsByCurrency.clear();
    checkDetailsMonth = '';
    syncPendingRules(false);
    dynamicActionBtns.clear();
    nextFocusCandidates = [];
    if (pendingActionBtn) {
      rmAttr(pendingActionBtn, 'aria-busy');
      pendingActionBtn = null;
    }
    clearRetry();
    flowBody.replaceChildren();
    flowContentWrap.replaceChildren();
    reports.clear();
    flowSection.replaceChildren(flowContentWrap, mgmtRoot);
    flowSection.hidden = true;
  }

  function captureMgmtUiState() {
    const scrollTargets = [];
    const seen = new Set();
    const candidates = [dialog, workspace, mainPane, sidePane, flowSection, doc?.scrollingElement, doc?.documentElement];
    for (const el of candidates) {
      if (!el || seen.has(el)) continue;
      seen.add(el);
      if (typeof el.scrollTop === 'number') {
        scrollTargets.push({
          el,
          top: el.scrollTop,
          left: typeof el.scrollLeft === 'number' ? el.scrollLeft : 0,
        });
      }
    }
    const activeEl = doc?.activeElement || null;
    const focusMeta = activeEl ? focusMetaMap.get(activeEl) || null : null;
    return { scrollTargets, activeEl, focusMeta };
  }

  function matchFocusMeta(a, b) {
    if (!a || !b || a.kind !== b.kind) return false;
    return a.cur === b.cur && a.key === b.key && a.action === b.action && a.id === b.id;
  }

  function restoreMgmtUiState(saved, skipAutoFocus = false) {
    if (!skipAutoFocus && !session.disposed && flowSection.isConnected !== false && saved) {
      const persistentInputs = plans.inputs;
      if (saved.activeEl && persistentInputs.includes(saved.activeEl)) {
        if (doc?.activeElement !== saved.activeEl) {
          try { saved.activeEl.focus?.({ preventScroll: true }); } catch {}
        }
      } else if (saved.focusMeta) {
        const found = nextFocusCandidates.find(
          (entry) => matchFocusMeta(entry.meta, saved.focusMeta) && !isDisabled(entry.el)
        );
        if (found) {
          try { found.el.focus?.({ preventScroll: true }); } catch {}
        }
      }
    }
    if (saved && Array.isArray(saved.scrollTargets)) {
      for (const item of saved.scrollTargets) {
        try {
          item.el.scrollTop = item.top;
          if (typeof item.el.scrollLeft === 'number') item.el.scrollLeft = item.left;
        } catch {}
      }
    }
  }

  function syncExistingDetailsOpenState() {
    const currentMonth = String(state.month || '');
    if (checkDetailsMonth !== currentMonth) {
      toggledCheckCurrencies.clear();
      pendingCheckKeysByCurrency.clear();
      flowDetailsByCurrency.clear();
      checkDetailsMonth = currentMonth;
      return;
    }
    for (const [cur, el] of flowDetailsByCurrency.entries()) {
      if (el && Boolean(el.open) !== flowDetailsInitialOpen.get(el)) {
        toggledCheckCurrencies.set(cur, Boolean(el.open));
      }
    }
    flowDetailsByCurrency.clear();
  }

  function resolveChecksDetailsOpen(cur, hasConflict, row, hasTargetCheck) {
    const nextPending = new Set();
    if (Array.isArray(row?.checks)) {
      for (const c of row.checks) {
        if (c && c.choice === '보류' && c.key) nextPending.add(c.key);
      }
    }
    if (hasConflict && nextPending.size === 0) nextPending.add(0);
    const prevPending = pendingCheckKeysByCurrency.get(cur);
    const hasNewPending = Boolean(prevPending && Array.from(nextPending).some((k) => !prevPending.has(k)));
    pendingCheckKeysByCurrency.set(cur, nextPending);
    if (hasNewPending) toggledCheckCurrencies.delete(cur);
    if (hasTargetCheck) {
      toggledCheckCurrencies.set(cur, true);
      return true;
    }
    const hasAnyPending = hasConflict || (Array.isArray(row?.checks) && row.checks.some((c) => c.choice === '보류'));
    if (toggledCheckCurrencies.has(cur)) {
      return Boolean(toggledCheckCurrencies.get(cur));
    }
    return Boolean(hasAnyPending);
  }

  function registerChecksDetails(cur, detailsEl, summaryEl) {
    let trackedOpen = Boolean(detailsEl.open);
    flowDetailsInitialOpen.set(detailsEl, trackedOpen);
    flowDetailsByCurrency.set(cur, detailsEl);
    detailsEl.addEventListener('toggle', () => {
      if (flowDetailsByCurrency.get(cur) !== detailsEl) return;
      const nowOpen = Boolean(detailsEl.open);
      if (nowOpen === trackedOpen) return;
      trackedOpen = nowOpen;
      flowDetailsInitialOpen.set(detailsEl, nowOpen);
      toggledCheckCurrencies.set(cur, nowOpen);
    });
    if (summaryEl) {
      const meta = { kind: 'summary', cur, key: '', action: '', id: '' };
      focusMetaMap.set(summaryEl, meta);
      nextFocusCandidates.push({ el: summaryEl, meta });
    }
  }

  function ensureFlowSectionMounted(hasFlow) {
    if (mgmtRoot.parentNode && mgmtRoot.parentNode !== flowSection) {
      flowSection.replaceChildren(flowContentWrap, mgmtRoot);
    } else if (!flowSection.firstChild) {
      flowSection.replaceChildren(flowContentWrap, mgmtRoot);
    }
    if (hasFlow) {
      flowSection.setAttribute('aria-labelledby', `${uid}-sec-flow`);
      flowContentWrap.replaceChildren(flowHead, flowBody);
    } else {
      flowSection.setAttribute('aria-labelledby', `${uid}-sec-report`);
      flowContentWrap.replaceChildren();
      if (!state.management) {
        flowSection.setAttribute('aria-labelledby', `${uid}-sec-flow`);
      }
    }
    flowSection.hidden = !hasFlow && !state.management;
  }

  function renderFlowSection(focusCheckKey) {
    if (!state.management) syncPlanFormState(null);
    const savedUi = captureMgmtUiState();
    syncExistingDetailsOpenState();
    dynamicActionBtns.clear();
    nextFocusCandidates = [];
    renderManagementDom();
    const targetCheckKey = typeof focusCheckKey === 'string' ? focusCheckKey : '';
    let focusSummary = null;
    const flow = state.flow;
    if (!flow || flow.month !== state.month) {
      flowBody.replaceChildren();
      ensureFlowSectionMounted(false);
      restoreMgmtUiState(savedUi, false);
      return;
    }

    flowSection.hidden = false;
    const nodes = [];
    const isError = flow.source === 'error';
    const isMissing = flow.source === 'missing';

    if (isMissing) {
      nodes.push(
        makeEl(
          doc,
          'p',
          'rev-flow-banner',
          '결제 비서 자료가 없어 매출 관리에 직접 입력한 비용만으로 남은 돈과 차액을 계산했습니다.'
        )
      );
    } else if (isError) {
      nodes.push(
        makeEl(
          doc,
          'p',
          'rev-flow-banner is-warn',
          '결제 비서 자료를 확인하지 못해 순지출과 남은 돈 및 차액을 표시하지 않습니다. 아래 매출과 직접 비용 상세는 원래 기록 그대로입니다.' +
            (typeof flow.reason === 'string' && flow.reason.trim() ? ` ${flow.reason.trim()}` : '')
        )
      );
    }

    if (!flow.rows.length) {
      if (!isError) {
        nodes.push(
          makeEl(
            doc,
            'p',
            'rev-empty-text',
            '선택한 달에 등록한 매출, 입금, 지출이 없습니다.'
          )
        );
      }
      flowBody.replaceChildren(...nodes);
      ensureFlowSectionMounted(true);
      restoreMgmtUiState(savedUi, false);
      return;
    }

    for (const row of flow.rows) {
      const cur = row.currency;
      const hasConflict = row.conflicts > 0;
      const hideIntegrated =
        isError ||
        hasConflict ||
        row.spend === null ||
        row.cashLeft === null ||
        row.salesLeft === null;
      const pendingText = isError ? '결제 비서 확인 필요' : '중복 확인 후 표시';

      const box = makeEl(doc, 'article', 'rev-currency-box');
      const head = makeEl(doc, 'div', 'rev-currency-head');
      head.append(
        makeEl(doc, 'span', '', `${CURRENCY_LABEL[cur] || cur} 선택한 달 요약`),
        makeEl(doc, 'span', '', row.provisional ? `${flow.month} 잠정 집계` : `${flow.month} 기준`)
      );
      box.append(head);

      if (!row.hasSales) {
        box.append(
          makeEl(
            doc,
            'p',
            'rev-flow-note',
            isError
              ? '선택한 달 매출 기록이 없습니다.'
              : '선택한 달에 매출 기록이 없어 등록된 거래만으로 계산했습니다.'
          )
        );
      }

      if (hasConflict) {
        const conflictMsg = row.example
          ? `중복 확인이 필요한 내역 ${row.conflicts}건이 보류 중입니다. 겹칠 수 있는 금액 예 ${formatDecimalMoney(row.example, cur)} 항목을 아래에서 확인해 주세요. 보류 항목이 있으면 이 통화의 통합 차액을 숨깁니다.`
          : `중복 확인이 필요한 내역 ${row.conflicts}건이 보류 중입니다. 아래에서 반영 여부를 선택하면 이 통화의 남은 돈과 통합 차액을 표시합니다.`;
        box.append(makeEl(doc, 'p', 'rev-flow-note is-warn', conflictMsg));
      }

      const kpiGrid = makeEl(doc, 'div', 'rev-kpi-grid');
      const kpis = [
        {
          label: '입금 기준 남은 돈',
          val: hideIntegrated ? pendingText : formatDecimalMoney(row.cashLeft, cur),
          cls: hideIntegrated ? 'is-pending' : '',
        },
        {
          label: '매출 기준 차액',
          val: hideIntegrated ? pendingText : formatDecimalMoney(row.salesLeft, cur),
          cls: hideIntegrated ? 'is-pending' : '',
        },
        {
          label: '순입금',
          val: formatDecimalMoney(row.net, cur),
          cls: '',
        },
        {
          label: '순지출',
          val: hideIntegrated ? pendingText : formatDecimalMoney(row.spend, cur),
          cls: hideIntegrated ? 'is-pending' : '',
        },
      ];
      for (const k of kpis) {
        const cell = makeEl(doc, 'div', 'rev-kpi-cell');
        cell.append(
          makeEl(doc, 'span', 'rev-kpi-label', k.label),
          makeEl(doc, 'strong', k.cls ? `rev-kpi-val ${k.cls}` : 'rev-kpi-val', k.val)
        );
        kpiGrid.append(cell);
      }
      box.append(kpiGrid);

      const paidText =
        isError || hasConflict
          ? '확인 필요'
          : isMissing
            ? '자료 없음'
            : row.paid === null
              ? '확인 필요'
              : formatDecimalMoney(row.paid, cur);
      const refundsText =
        isError || hasConflict
          ? '확인 필요'
          : isMissing
            ? '자료 없음'
            : row.refunds === null
              ? '확인 필요'
              : formatDecimalMoney(row.refunds, cur);
      const countText =
        isError || hasConflict
          ? '확인 필요'
          : isMissing
            ? '자료 없음'
            : row.count === null
              ? '확인 필요'
              : `${row.count}건`;

      const subGrid = makeEl(doc, 'div', 'rev-sub-metrics');
      const subs = [
        ['순매출', formatDecimalMoney(row.sales, cur)],
        ['입금 수수료', formatDecimalMoney(row.fees, cur)],
        ['직접 비용', formatDecimalMoney(row.manual, cur)],
        ['결제 비서 결제', paidText],
        ['비용 환불', refundsText],
        ['결제와 환불 건수', countText],
        ['개인 순액 (사업비 제외)', formatPersonalSubText(row, cur, isError, isMissing)],
        ['미분류 (사업 잠정)', formatUnknownSubText(row, isError, isMissing)],
      ];
      for (const [label, val] of subs) {
        const item = makeEl(doc, 'div', 'rev-sub-metric');
        item.append(makeEl(doc, 'span', '', label), makeEl(doc, 'b', '', val));
        subGrid.append(item);
      }
      box.append(subGrid);

      appendFlowClassificationNotes(box, row, cur, isError, isMissing);

      if (row.checks.length > 0) {
        const hasTargetCheck = Boolean(
          targetCheckKey && row.checks.some((check) => check && check.key === targetCheckKey)
        );
        const checksDetails = makeEl(doc, 'details', 'rev-flow-checks-details');
        checksDetails.open = resolveChecksDetailsOpen(cur, hasConflict, row, hasTargetCheck);
        const checksSummary = makeEl(
          doc,
          'summary',
          'rev-flow-checks-summary',
          `영수증 ${row.checks.length}건 대조하기`
        );
        if (hasTargetCheck && !focusSummary) {
          focusSummary = checksSummary;
        }
        const checksWrap = buildChecks(flow, row, cur);
        registerChecksDetails(cur, checksDetails, checksSummary);
        checksDetails.append(checksSummary, checksWrap);
        box.append(checksDetails);
      }

      nodes.push(box);
    }

    flowBody.replaceChildren(...nodes);
    ensureFlowSectionMounted(true);
    restoreMgmtUiState(savedUi, Boolean(focusSummary));
    if (!session.disposed && focusSummary && flowSection.isConnected !== false && flowSection.parentNode !== null) {
      focusSummary.focus?.({ preventScroll: true });
    }
  }

  function clear() {
    flowBody.replaceChildren();
    flowSection.replaceChildren();
    flowSection.hidden = true;
  }

  return {
    flowSection, syncMgmtBusyState, clearRetry, renderFlowSection, wipeManagementUiAndDraft, clear,
    syncPendingRules, syncPlanDateBounds: plans.syncPlanDateBounds,
  };
}
