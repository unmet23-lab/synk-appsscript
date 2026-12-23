import { CURRENCIES, CURRENCY_LABEL, cleanDecimalInput, isPositiveDecimal } from './domain.mjs';
import {
  MGMT_MONTH_RE, nextMonthFromToday, getMonthLastDay, isValidForecastMonthDate, fmtKoMonth,
} from './management-data.mjs';
import { makeEl, isDisabled } from './dom.mjs';

export function createPlans({ doc, uid, state, session, actions, controls, retryWrap }) {
  const { invokeRevenue, applySnapshotPayload, renderBanners, renderPanel, scheduleAutoRefresh } = actions;
  const { markActionBusy, registerRetry, clearRetry } = controls;
  let planDateTouched = false;

  const planBlock = makeEl(doc, 'div', 'rev-mgmt-block rev-plan-block');
  const planHead = makeEl(doc, 'div', 'rev-sec-head');
  const planTitle = makeEl(doc, 'h3', 'rev-sec-title', '예정 사업 지출');
  planTitle.id = `${uid}-sec-plan`;
  const planSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '다음 달에 나갈 돈을 미리 적어 둡니다. 실제로 나가면 거래로 따로 적고, 일정이 취소되면 여기서도 취소해 두 번 빠지지 않게 합니다.'
  );
  const planRangeNote = makeEl(doc, 'p', 'rev-mgmt-period-note');
  planHead.append(planTitle, planSub, planRangeNote);

  const planForm = makeEl(doc, 'form', 'rev-form rev-plan-form');
  planForm.setAttribute('novalidate', 'novalidate');
  const planFormGrid = makeEl(doc, 'div', 'rev-plan-form-grid');

  const planDateField = makeEl(doc, 'div', 'rev-field');
  const planDateLabel = makeEl(doc, 'label', '', '예정 날짜');
  planDateLabel.setAttribute('for', `${uid}-plan-date`);
  const planDateInput = makeEl(doc, 'input', 'rev-input');
  planDateInput.id = `${uid}-plan-date`;
  planDateInput.type = 'date';
  planDateInput.addEventListener('input', () => { planDateTouched = true; });
  planDateInput.addEventListener('change', () => { planDateTouched = true; });
  planDateField.append(planDateLabel, planDateInput);

  const planCurField = makeEl(doc, 'div', 'rev-field');
  const planCurLabel = makeEl(doc, 'label', '', '통화');
  planCurLabel.setAttribute('for', `${uid}-plan-cur`);
  const planCurrencySelect = makeEl(doc, 'select', 'rev-select');
  planCurrencySelect.id = `${uid}-plan-cur`;
  for (const cur of CURRENCIES) {
    const opt = makeEl(doc, 'option', '', CURRENCY_LABEL[cur] || cur);
    opt.value = cur;
    planCurrencySelect.append(opt);
  }
  planCurrencySelect.value = 'KRW';
  planCurField.append(planCurLabel, planCurrencySelect);

  const planAmtField = makeEl(doc, 'div', 'rev-field');
  const planAmtLabel = makeEl(doc, 'label', '', '금액');
  planAmtLabel.setAttribute('for', `${uid}-plan-amt`);
  const planAmountInput = makeEl(doc, 'input', 'rev-input');
  planAmountInput.id = `${uid}-plan-amt`;
  planAmountInput.type = 'text';
  planAmountInput.setAttribute('inputmode', 'decimal');
  planAmountInput.setAttribute('autocomplete', 'off');
  planAmountInput.setAttribute('placeholder', '양수 금액');
  planAmtField.append(planAmtLabel, planAmountInput);

  const planIdField = makeEl(doc, 'div', 'rev-field');
  const planIdLabel = makeEl(doc, 'label', '', '일정번호');
  planIdLabel.setAttribute('for', `${uid}-plan-id`);
  const planIdInput = makeEl(doc, 'input', 'rev-input');
  planIdInput.id = `${uid}-plan-id`;
  planIdInput.type = 'text';
  planIdInput.setAttribute('autocomplete', 'off');
  planIdInput.setAttribute('placeholder', '고유 일정번호');
  planIdField.append(planIdLabel, planIdInput);

  planFormGrid.append(planDateField, planCurField, planAmtField, planIdField);

  const planFormActions = makeEl(doc, 'div', 'rev-plan-form-actions');
  const planSubmitBtn = makeEl(doc, 'button', 'rev-btn rev-plan-submit', '예정 지출 등록');
  planSubmitBtn.type = 'submit';
  planSubmitBtn.setAttribute('aria-label', '예정 지출 등록');
  planFormActions.append(planSubmitBtn);

  const planHintEl = makeEl(doc, 'p', 'rev-hint');
  planHintEl.setAttribute('role', 'status');

  planForm.append(planFormGrid, planFormActions, planHintEl);
  planForm.addEventListener('submit', (ev) => { onSubmitPlan(ev); });
  planSubmitBtn.addEventListener('click', (ev) => { onSubmitPlan(ev); });

  const planListBody = makeEl(doc, 'div', 'rev-plan-list');
  planBlock.append(planHead, planForm, planListBody);

  function getEffectiveForecastMonth() {
    const fm = state?.management?.forecast?.month;
    if (typeof fm === 'string' && MGMT_MONTH_RE.test(fm)) return fm;
    return nextMonthFromToday(state?.management?.today || state?.today || '');
  }

  function syncPlanDateBounds() {
    const fMonth = getEffectiveForecastMonth();
    if (!fMonth) return;
    const lastDay = String(getMonthLastDay(fMonth)).padStart(2, '0');
    planDateInput.setAttribute('min', `${fMonth}-01`);
    planDateInput.setAttribute('max', `${fMonth}-${lastDay}`);
    if (!planDateTouched && (!planDateInput.value || !planDateInput.value.startsWith(`${fMonth}-`))) {
      planDateInput.value = `${fMonth}-01`;
    }
  }

  function clearDraft() {
    planDateTouched = false;
    planDateInput.value = '';
    planCurrencySelect.value = 'KRW';
    planAmountInput.value = '';
    planIdInput.value = '';
    planHintEl.textContent = '';
    planHintEl.className = 'rev-hint';
  }

  function findLatestPlan(id, token) {
    const plans = state.management?.forecast?.plans;
    if (!Array.isArray(plans)) return null;
    if (token) return plans.find((p) => Boolean(p && p.token === token)) || null;
    return plans.find((p) => Boolean(id && p && p.id === id)) || null;
  }

  function setPlanFormError(msg) {
    planHintEl.textContent = msg;
    planHintEl.className = 'rev-hint is-warn';
    state.errorText = msg;
    renderBanners();
  }

  async function submitPlanPayload(payload, triggerBtn = planSubmitBtn) {
    if (session.disposed || session.busy || !session.activeOwner) return;
    if (triggerBtn && isDisabled(triggerBtn)) return;
    planHintEl.textContent = '';
    planHintEl.className = 'rev-hint';
    const getActiveEl = () => planForm.getRootNode?.()?.activeElement ?? doc.activeElement ?? null;
    const isWithin = (root, node) => {
      if (!root || !node) return false;
      if (root === node) return true;
      if (typeof root.contains === 'function') return root.contains(node);
      for (let p = node.parentNode || node.parentElement; p; p = p.parentNode || p.parentElement) {
        if (p === root) return true;
      }
      const stack = Array.isArray(root.children) ? [...root.children] : [];
      while (stack.length) {
        const item = stack.pop();
        if (item === node) return true;
        if (Array.isArray(item?.children)) stack.push(...item.children);
      }
      return false;
    };
    const prevFocus = getActiveEl();
    const shouldRestoreFocus = Boolean(
      prevFocus &&
      /^(BUTTON|INPUT|SELECT|TEXTAREA)$/i.test(prevFocus.tagName || prevFocus.nodeName || '') &&
      (prevFocus === triggerBtn || isWithin(planForm, prevFocus) || isWithin(retryWrap, prevFocus))
    );
    const restorePlanFocus = (target) => {
      const cur = getActiveEl();
      if (!shouldRestoreFocus || session.disposed || !session.panelOpen || session.suspended) return;
      if (cur && cur !== doc.body && cur !== doc.documentElement && cur !== triggerBtn && cur !== prevFocus) return;
      if (target && target.isConnected !== false && !target.hidden && !target.closest?.('[hidden]') && !isDisabled(target)) {
        target.focus?.({ preventScroll: true });
      }
    };
    state.statusText = '예정 사업 지출을 등록하고 있습니다.';
    markActionBusy(triggerBtn);
    renderBanners();

    const res = await invokeRevenue('plan', payload);
    if (!res || res.ok !== true) {
      if (res) {
        planHintEl.textContent = state.errorText || '예정 지출 등록에 실패했습니다. 다시 시도해 주세요.';
        planHintEl.className = 'rev-hint is-warn';
        const retryBtn = registerRetry('예정 지출 등록', (btn) => onSubmitPlan(null, btn));
        restorePlanFocus(retryBtn);
      }
      return;
    }

    clearRetry();
    planAmountInput.value = '';
    planIdInput.value = '';
    planDateTouched = false;
    planHintEl.textContent = '';
    planHintEl.className = 'rev-hint';
    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = '예정 사업 지출을 등록했습니다.';
    renderPanel();
    scheduleAutoRefresh();
    restorePlanFocus(planIdInput);
  }

  async function onSubmitPlan(ev, triggerBtn = planSubmitBtn) {
    ev?.preventDefault?.();
    if (session.disposed || session.busy || !session.activeOwner || (triggerBtn && isDisabled(triggerBtn))) return;
    const fMonth = getEffectiveForecastMonth();
    const date = String(planDateInput.value ?? '').trim();
    const currency = String(planCurrencySelect.value ?? 'KRW').trim().toUpperCase();
    const rawAmount = String(planAmountInput.value ?? '').trim();
    const cleanAmount = cleanDecimalInput(rawAmount.startsWith('+') ? rawAmount.slice(1) : rawAmount);
    const id = String(planIdInput.value ?? '').trim();

    if (!isValidForecastMonthDate(date, fMonth)) {
      setPlanFormError(`예정 날짜는 오늘 기준 다음 달(${fmtKoMonth(fMonth)}) 1일부터 말일까지 입력할 수 있습니다.`);
      return;
    }
    if (!CURRENCIES.includes(currency)) {
      setPlanFormError('통화를 올바르게 선택해 주세요.');
      return;
    }
    if (cleanAmount.includes(',')) {
      setPlanFormError('금액의 천 단위 쉼표 형식을 확인해 주세요.');
      return;
    }
    if (!isPositiveDecimal(cleanAmount)) {
      setPlanFormError('금액은 0보다 큰 숫자로 입력해 주세요.');
      return;
    }
    if (!id || /[\r\n\t]/.test(id)) {
      setPlanFormError('일정번호를 입력해 주세요.');
      return;
    }
    const existingPlans = state.management?.forecast?.plans || [];
    if (existingPlans.some((p) => p && p.id === id)) {
      setPlanFormError('이미 등록된 일정번호입니다. 다른 일정번호를 입력해 주세요.');
      return;
    }

    await submitPlanPayload({ id, date, currency, amount: cleanAmount }, triggerBtn);
  }

  async function onCancelPlan(plan, triggerBtn = null) {
    if (session.disposed || session.busy || !session.activeOwner) return;
    if (triggerBtn && isDisabled(triggerBtn)) return;
    if (!plan || typeof plan.token !== 'string' || !plan.token) return;

    state.statusText = '예정 사업 지출을 취소하고 있습니다.';
    markActionBusy(triggerBtn);
    renderBanners();

    const res = await invokeRevenue('unplan', { token: plan.token });
    if (!res || res.ok !== true) {
      if (res) {
        const planId = plan.id;
        const planToken = plan.token;
        registerRetry('예정 지출 취소', (retryBtn) => {
          const latest = findLatestPlan(planId, planToken);
          if (!latest || latest.token !== planToken) {
            clearRetry();
            state.statusText = '';
            state.errorText = '취소 대상 일정이 변경되어 다시 시도할 수 없습니다.';
            renderBanners();
            return;
          }
          onCancelPlan(latest, retryBtn);
        });
      }
      return;
    }

    clearRetry();
    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = '예정 사업 지출을 취소했습니다.';
    renderPanel();
    scheduleAutoRefresh();
  }

  return {
    planBlock, planHead, planForm, planRangeNote, planListBody,
    inputs: [planDateInput, planCurrencySelect, planAmountInput, planIdInput, planSubmitBtn],
    syncPlanDateBounds, getEffectiveForecastMonth, onCancelPlan, clearDraft,
  };
}
