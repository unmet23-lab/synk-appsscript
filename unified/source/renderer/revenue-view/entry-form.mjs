import {
  ENTRY_TYPES, CURRENCIES, CURRENCY_LABEL, TYPE_GUIDE, localDay, generateEntryId, validateRevenueEntry,
} from './domain.mjs';
import { makeEl, isDisabled } from './dom.mjs';

export function createEntryForm({ doc, uid, Clock, state, session, actions, syncLocalToday }) {
  const { invokeRevenue, applySnapshotPayload, renderBanners, renderPanel, scheduleAutoRefresh } = actions;
  let dateTouched = false;
  let formLocked = false;
  let formLockGen = 0;

  // 오른쪽 3-6: 거래 직접 추가 폼 (주기적 갱신 중에도 입력 상태 100% 보존)
  const formHead = makeEl(doc, 'div', 'rev-sec-head');
  const formTitle = makeEl(doc, 'h3', 'rev-sec-title', '새 거래');
  const formSub = makeEl(doc, 'p', 'rev-sec-sub', '같은 청구 건은 관리번호를 같게 적어 묶습니다.');
  formHead.append(formTitle, formSub);

  const form = makeEl(doc, 'form', 'rev-form');
  form.setAttribute('novalidate', '');

  // 종류 & 통화
  const rowTypeCurr = makeEl(doc, 'div', 'rev-field-row');
  const fieldType = makeEl(doc, 'div', 'rev-field');
  const labelType = makeEl(doc, 'label', '', '종류');
  labelType.setAttribute('for', `${uid}-type`);
  const selectType = makeEl(doc, 'select', '');
  selectType.id = `${uid}-type`;
  selectType.name = 'type';
  for (const t of ENTRY_TYPES) {
    const opt = makeEl(doc, 'option', '', t);
    opt.value = t;
    selectType.append(opt);
  }
  selectType.value = '매출';
  fieldType.append(labelType, selectType);

  const fieldCurrency = makeEl(doc, 'div', 'rev-field');
  const labelCurrency = makeEl(doc, 'label', '', '통화');
  labelCurrency.setAttribute('for', `${uid}-currency`);
  const selectCurrency = makeEl(doc, 'select', '');
  selectCurrency.id = `${uid}-currency`;
  selectCurrency.name = 'currency';
  for (const c of CURRENCIES) {
    const opt = makeEl(doc, 'option', '', CURRENCY_LABEL[c] || c);
    opt.value = c;
    selectCurrency.append(opt);
  }
  selectCurrency.value = 'KRW';
  fieldCurrency.append(labelCurrency, selectCurrency);
  rowTypeCurr.append(fieldType, fieldCurrency);

  const typeHintEl = makeEl(doc, 'p', 'rev-hint', TYPE_GUIDE['매출']);

  // 관리번호(ref)
  const fieldRef = makeEl(doc, 'div', 'rev-field');
  const labelRef = makeEl(doc, 'label', '', '관리번호 (동일 청구 건 묶음)');
  labelRef.setAttribute('for', `${uid}-ref`);
  const inputRef = makeEl(doc, 'input', '');
  inputRef.type = 'text';
  inputRef.id = `${uid}-ref`;
  inputRef.name = 'ref';
  inputRef.maxLength = 64;
  inputRef.placeholder = '예: 2026-고객사A-01';
  inputRef.autocomplete = 'off';
  const refHintEl = makeEl(doc, 'p', 'rev-hint');
  refHintEl.hidden = true;
  fieldRef.append(labelRef, inputRef, refHintEl);

  // 거래일(date) & 담당 부서(dept)
  const rowDateDept = makeEl(doc, 'div', 'rev-field-row');
  const fieldDate = makeEl(doc, 'div', 'rev-field');
  const labelDate = makeEl(doc, 'label', '', '거래일 (오늘 이전 또는 오늘)');
  labelDate.setAttribute('for', `${uid}-date`);
  const inputDate = makeEl(doc, 'input', '');
  inputDate.type = 'date';
  inputDate.id = `${uid}-date`;
  inputDate.name = 'date';
  fieldDate.append(labelDate, inputDate);

  const fieldDept = makeEl(doc, 'div', 'rev-field');
  const labelDept = makeEl(doc, 'label', '', '담당 부서 / 사업명');
  labelDept.setAttribute('for', `${uid}-dept`);
  const inputDept = makeEl(doc, 'input', '');
  inputDept.type = 'text';
  inputDept.id = `${uid}-dept`;
  inputDept.name = 'dept';
  inputDept.maxLength = 64;
  inputDept.value = '일반';
  inputDept.placeholder = '일반';
  fieldDept.append(labelDept, inputDept);
  rowDateDept.append(fieldDate, fieldDept);

  // 금액(amount)
  const fieldAmount = makeEl(doc, 'div', 'rev-field');
  const labelAmount = makeEl(doc, 'label', '', '금액 (실제 통화 단위)');
  labelAmount.setAttribute('for', `${uid}-amount`);
  const inputAmount = makeEl(doc, 'input', '');
  inputAmount.type = 'text';
  inputAmount.inputMode = 'decimal';
  inputAmount.id = `${uid}-amount`;
  inputAmount.name = 'amount';
  inputAmount.placeholder = '예: 1500000 또는 120.50';
  inputAmount.autocomplete = 'off';
  fieldAmount.append(labelAmount, inputAmount);

  // 입금기한(due: 매출만 필수) & 수수료(fee: 입금만 선택)
  const fieldDue = makeEl(doc, 'div', 'rev-field');
  const labelDue = makeEl(doc, 'label', '', '입금기한 (매출 필수)');
  labelDue.setAttribute('for', `${uid}-due`);
  const inputDue = makeEl(doc, 'input', '');
  inputDue.type = 'date';
  inputDue.id = `${uid}-due`;
  inputDue.name = 'due';
  fieldDue.append(labelDue, inputDue);

  const fieldFee = makeEl(doc, 'div', 'rev-field');
  const labelFee = makeEl(doc, 'label', '', '수수료 (입금만 선택 입력)');
  labelFee.setAttribute('for', `${uid}-fee`);
  const inputFee = makeEl(doc, 'input', '');
  inputFee.type = 'text';
  inputFee.inputMode = 'decimal';
  inputFee.id = `${uid}-fee`;
  inputFee.name = 'fee';
  inputFee.placeholder = '없으면 비워 두세요';
  inputFee.autocomplete = 'off';
  fieldFee.append(labelFee, inputFee);

  // 거래번호(id: 자동 고유번호 기본 생성 + 직접 변경 가능 + 재시도 시 고정)
  const fieldId = makeEl(doc, 'div', 'rev-field');
  const labelId = makeEl(doc, 'label', '', '거래번호 (자동 생성, 직접 수정 가능)');
  labelId.setAttribute('for', `${uid}-id`);
  const idLine = makeEl(doc, 'div', 'rev-id-line');
  const inputId = makeEl(doc, 'input', '');
  inputId.type = 'text';
  inputId.id = `${uid}-id`;
  inputId.name = 'id';
  inputId.maxLength = 64;
  inputId.autocomplete = 'off';
  const regenIdBtn = makeEl(doc, 'button', 'rev-btn-small', '새 번호');
  regenIdBtn.type = 'button';
  regenIdBtn.setAttribute('data-rev-act', 'regen-id');
  idLine.append(inputId, regenIdBtn);
  const idHintEl = makeEl(doc, 'p', 'rev-hint', '한글, 영문, 숫자로 시작하며 최대 64자입니다. 취소한 거래번호는 다시 쓸 수 없습니다.');
  fieldId.append(labelId, idLine, idHintEl);

  const formErrorEl = makeEl(doc, 'p', 'rev-form-error');
  formErrorEl.setAttribute('role', 'alert');
  formErrorEl.setAttribute('data-rev-form-error', '');
  formErrorEl.hidden = true;

  const submitBtn = makeEl(doc, 'button', 'rev-btn-primary', '거래 저장');
  submitBtn.type = 'button';
  submitBtn.setAttribute('data-rev-act', 'add-submit');

  form.append(
    rowTypeCurr,
    typeHintEl,
    fieldRef,
    rowDateDept,
    fieldAmount,
    fieldDue,
    fieldFee,
    fieldId,
    formErrorEl,
    submitBtn
  );
  const formSection = makeEl(doc, 'section', 'rev-section rev-form-section');
  formSection.append(formHead, form);

  function syncLocalDay(nowDay, prevToday) {
    inputDate.max = nowDay;
    if (!dateTouched && (!inputDate.value || inputDate.value === prevToday)) {
      inputDate.value = nowDay;
    }
  }

  function syncDate(prevToday) {
    if (!dateTouched && state.today && (!inputDate.value || inputDate.value === prevToday)) {
      inputDate.value = state.today;
    }
  }

  function updateDateLimit() {
    if (state.today) {
      inputDate.max = state.today;
      if (!dateTouched && !inputDate.value) {
        inputDate.value = state.today;
      }
    }
  }

  function syncTypeDependentFields() {
    const t = selectType.value || '매출';
    typeHintEl.textContent = TYPE_GUIDE[t] || '';
    const isSales = t === '매출';
    const isDeposit = t === '입금';
    inputDue.disabled = formLocked || !isSales;
    fieldDue.hidden = !isSales;
    inputFee.disabled = formLocked || !isDeposit;
    fieldFee.hidden = !isDeposit;
    updateRefDuplicateHint();
  }

  function updateRefDuplicateHint() {
    const ref = String(inputRef.value || '').trim();
    const t = selectType.value;
    if (!ref || (t !== '계약' && t !== '매출')) {
      refHintEl.textContent = '';
      refHintEl.hidden = true;
      return;
    }
    const dup = state.entries.some(e => !e.voided && e.ref === ref && e.type === t);
    if (dup) {
      refHintEl.className = 'rev-hint is-warn';
      refHintEl.textContent = `현재 목록에 관리번호 ${ref}의 ${t} 내역이 이미 있습니다. 같은 관리번호에는 ${t}을 한 건만 등록할 수 있습니다.`;
      refHintEl.hidden = false;
    } else {
      refHintEl.textContent = '';
      refHintEl.hidden = true;
    }
  }

  function resetFormInputs() {
    const today = state.today || localDay(new Clock());
    selectType.value = '매출';
    selectCurrency.value = 'KRW';
    inputRef.value = '';
    inputDate.value = today;
    inputDate.max = today;
    dateTouched = false;
    inputDept.value = '일반';
    inputAmount.value = '';
    inputFee.value = '';
    inputDue.value = '';
    inputId.value = generateEntryId(today);
    formErrorEl.textContent = '';
    formErrorEl.hidden = true;
    syncTypeDependentFields();
  }

  function setFormLocked(locked) {
    formLocked = locked;
    const formControls = [
      selectType,
      selectCurrency,
      inputRef,
      inputDate,
      inputDept,
      inputAmount,
      inputDue,
      inputFee,
      inputId,
      regenIdBtn,
    ];
    for (const ctrl of formControls) {
      ctrl.disabled = locked;
    }
    if (!locked) {
      syncTypeDependentFields();
    }
  }

  async function onAddSubmit(event) {
    event?.preventDefault?.();
    if (session.disposed || session.busy || !session.activeOwner) return;

    syncLocalToday();

    // 거래번호가 비어 있을 때만 채우며, 검증 실패나 저장 실패 후 재시도할 때는 기존 거래번호를 그대로 유지한다.
    if (!String(inputId.value || '').trim()) {
      inputId.value = generateEntryId(state.today);
    }

    const check = validateRevenueEntry(
      {
        id: inputId.value,
        ref: inputRef.value,
        type: selectType.value,
        date: inputDate.value,
        dept: inputDept.value,
        currency: selectCurrency.value,
        amount: inputAmount.value,
        fee: inputFee.value,
        due: inputDue.value,
      },
      state.today
    );

    if (!check.ok) {
      formErrorEl.textContent = check.message;
      formErrorEl.hidden = false;
      const fieldMap = {
        id: inputId,
        ref: inputRef,
        type: selectType,
        date: inputDate,
        dept: inputDept,
        currency: selectCurrency,
        amount: inputAmount,
        fee: inputFee,
        due: inputDue,
      };
      try { fieldMap[check.field]?.focus?.({ preventScroll: true }); } catch {}
      return;
    }

    formErrorEl.textContent = '';
    formErrorEl.hidden = true;
    state.statusText = '거래 내역을 저장하고 있습니다.';
    renderBanners();

    const submittedEntry = check.entry;
    const rawAtSubmit = {
      id: inputId.value,
      amount: inputAmount.value,
      fee: inputFee.value,
      due: inputDue.value,
    };
    const lockToken = ++formLockGen;
    setFormLocked(true);
    let res;
    try {
      res = await invokeRevenue('add', { entry: submittedEntry });
    } finally {
      if (formLockGen === lockToken) {
        setFormLocked(false);
      }
    }
    if (!res) return;
    if (res.ok !== true) {
      formErrorEl.textContent = state.errorText;
      formErrorEl.hidden = false;
      return;
    }

    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    formErrorEl.textContent = '';
    formErrorEl.hidden = true;

    // 저장이 성공한 뒤에만 제출 시점 이후 수정되지 않은 입력값을 다음 거래용으로 초기화한다.
    if (inputId.value === rawAtSubmit.id) {
      inputId.value = generateEntryId(state.today);
    }
    if (inputAmount.value === rawAtSubmit.amount) {
      inputAmount.value = '';
    }
    if (inputFee.value === rawAtSubmit.fee) {
      inputFee.value = '';
    }
    if (inputDue.value === rawAtSubmit.due) {
      inputDue.value = '';
    }

    const entryMonth = submittedEntry.date.slice(0, 7);
    state.statusText = entryMonth !== state.month
      ? `거래번호 ${submittedEntry.id} (${submittedEntry.type}) 내역을 ${entryMonth}에 등록했습니다.`
      : `거래번호 ${submittedEntry.id} (${submittedEntry.type}) 내역을 등록했습니다.`;
    renderPanel();
    scheduleAutoRefresh();
  }

  const onRegenIdClick = event => {
    if (session.disposed || session.busy || isDisabled(regenIdBtn)) return;
    event?.preventDefault?.();
    syncLocalToday();
    inputId.value = generateEntryId(state.today);
    formErrorEl.textContent = '';
    formErrorEl.hidden = true;
    try { inputId.focus?.({ preventScroll: true }); } catch {}
  };
  const onSubmitClick = event => {
    if (session.disposed || isDisabled(submitBtn)) return;
    event?.preventDefault?.();
    void onAddSubmit(event);
  };
  const onFormKeyDown = event => {
    if (session.disposed || event.isComposing || event.key !== 'Enter') return;
    const target = event.target;
    if (target === submitBtn) {
      event.preventDefault?.();
      if (!event.repeat && !isDisabled(submitBtn)) {
        void onAddSubmit(event);
      }
      return;
    }
    if (target === regenIdBtn) {
      event.preventDefault?.();
      if (!event.repeat && !isDisabled(regenIdBtn)) {
        onRegenIdClick(event);
      }
      return;
    }
    const tag = String(target?.tagName || target?.tag || '').toUpperCase();
    if (tag === 'SELECT' || tag === 'BUTTON') return;
    if (tag === 'INPUT') {
      const inputType = String(target?.type || '').toLowerCase();
      if (inputType === 'date' || inputType === 'month') return;
      event.preventDefault?.();
    }
  };

  function onTypeChange() {
    syncTypeDependentFields();
  }

  function onRefInput() {
    updateRefDuplicateHint();
  }

  function onDateInput() {
    dateTouched = true;
  }

  regenIdBtn.addEventListener('click', onRegenIdClick);
  submitBtn.addEventListener('click', onSubmitClick);
  form.addEventListener('submit', onAddSubmit);
  form.addEventListener('keydown', onFormKeyDown);
  selectType.addEventListener('change', onTypeChange);
  inputRef.addEventListener('input', onRefInput);
  inputDate.addEventListener('input', onDateInput);
  inputDate.addEventListener('change', onDateInput);

  return {
    formSection, regenIdBtn, submitBtn, resetFormInputs, updateRefDuplicateHint, syncLocalDay, syncDate, updateDateLimit,
    resetLock() {
      formLockGen += 1;
      setFormLocked(false);
    },
    dispose() {
      regenIdBtn.removeEventListener('click', onRegenIdClick);
      submitBtn.removeEventListener('click', onSubmitClick);
      form.removeEventListener('submit', onAddSubmit);
      form.removeEventListener('keydown', onFormKeyDown);
      selectType.removeEventListener('change', onTypeChange);
      inputRef.removeEventListener('input', onRefInput);
      inputDate.removeEventListener('input', onDateInput);
      inputDate.removeEventListener('change', onDateInput);
    },
  };
}
