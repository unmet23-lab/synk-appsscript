(function () {
  'use strict';

  var API_URL = '/api/public/solio/cake-inbox';
  var STORAGE_PREFIX = 'solio_cake_v1:';
  var PROBE_KEY = 'solio_cake_v1:__probe__';

  var FLAVORS = ['', '딸기 케이크', '초코 케이크', '피스타치오 케이크', '생크림 케이크', '쑥 케이크'];
  var SIZES = ['', '1호', '2호', '3호'];
  var LETTERINGS = ['', 'yes', 'no'];
  var NOTICE_KEYS = ['unavailable', 'busy', 'conflict'];

  var LINK_RE = /^[A-Za-z0-9_-]{32}$/;
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var RECEIPT_RE = /^[0-9A-F]{16}$/;
  var DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
  var TIME_RE = /^([01][0-9]|2[0-3]):([0-5][0-9])(:00)?$/;
  var TIME_STRICT_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
  var INT_RE = /^[0-9]+$/;

  var COPY = {
    pending: '문의를 접수하고 있어요. 잠시만 기다려 주세요.',
    sending: '접수하고 있어요',
    copied: '접수번호를 복사했어요. 원래 문의하던 채팅에 붙여 넣어 보내 주세요.',
    copyFailed: '복사가 잘 안 되었어요. 접수번호를 직접 적어 원래 채팅으로 보내 주세요.',
    closed: '지금은 이 매장의 문의 링크가 닫혀 있어요. 원래 문의하던 채팅으로 편하게 물어봐 주세요.',
    invalid: '유효하지 않거나 만료된 매장 링크예요. 매장에서 받은 최신 링크를 다시 확인해 주세요.',
    unavailable: '지금은 문의 접수가 잠시 어려워요. 조금 뒤 다시 시도하거나 원래 채팅으로 연락해 주세요.',
    busy: '접수 요청이 몰려 잠시 지연되고 있어요. 잠시 뒤 한 번 더 눌러 주세요.',
    conflict: '같은 접수번호와 요청 조건이 다릅니다. 접수 확인은 원래 채팅에서 진행한 뒤 새 문의를 이용해 주세요.',
    checkAgain: '다시 확인',
    loading: '매장 문의 화면을 불러오고 있어요.',
    dateError: '희망 날짜는 한국 시각 기준 오늘부터 13일 뒤까지(14일간) 중에서 꼭 선택해 주세요. 그 이후 일정은 원래 문의하던 채팅으로 물어봐 주세요.',
    qtyError: '수량은 1~10 사이의 정수로 입력해 주세요.',
    timeError: '픽업 시각은 현재 이후의 올바른 날짜와 시간으로 입력해 주세요.',
    valueError: '입력한 요청 조건 전체를 다시 확인해 주세요.',
    consentError: '위 안내를 확인하고 동의 칸을 눌러 주세요.',
    storageError: '브라우저 저장 공간을 확인하지 못해 화면을 이어서 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.'
  };

  var els = {
    statePanel: document.getElementById('statePanel'),
    stateMessage: document.getElementById('stateMessage'),
    form: document.getElementById('cakeForm'),
    formNotice: document.getElementById('formNotice'),
    date: document.getElementById('date'),
    time: document.getElementById('time'),
    timeClear: document.getElementById('timeClear'),
    flavor: document.getElementById('flavor'),
    size: document.getElementById('size'),
    amount: document.getElementById('amount'),
    lettering: document.getElementById('lettering'),
    consentWrap: document.getElementById('consentWrap'),
    consent: document.getElementById('consent'),
    submitBtn: document.getElementById('submitBtn'),
    submitRow: document.querySelector('.submit-row'),
    donePanel: document.getElementById('donePanel'),
    doneLead: document.getElementById('doneLead'),
    receiptValue: document.getElementById('receiptValue'),
    copyBtn: document.getElementById('copyBtn'),
    copyFeedback: document.getElementById('copyFeedback'),
    restartBtn: document.getElementById('restartBtn')
  };
  var submitLabel = els.submitBtn.textContent;

  var state = {
    token: 0,
    link: '',
    bounds: null,
    inFlight: false,
    isClosed: false,
    isLocked: false,
    wasAmbiguous: false,
    lockedPayload: null,
    reusablePayload: null,
    receipt: ''
  };

  function getHashLink() {
    var h = window.location.hash;
    return h && h.charAt(0) === '#' ? h.slice(1) : '';
  }

  function isValidLink(v) {
    return typeof v === 'string' && LINK_RE.test(v);
  }

  function isValidUuid(v) {
    return typeof v === 'string' && UUID_RE.test(v);
  }

  function isValidReceipt(v) {
    return typeof v === 'string' && RECEIPT_RE.test(v);
  }

  function isValidExpiresAt(v) {
    return typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
  }

  function isValidDate(v) {
    if (typeof v !== 'string' || !DATE_RE.test(v)) return false;
    var parts = v.split('-');
    var y = Number(parts[0]);
    var m = Number(parts[1]);
    var d = Number(parts[2]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function normalizeTime(v) {
    if (v === '') return '';
    if (typeof v !== 'string') return null;
    var m = TIME_RE.exec(v);
    return m ? m[1] + ':' + m[2] : null;
  }

  function isValidBounds(b) {
    return Boolean(b && typeof b === 'object' && isValidDate(b.today) && isValidDate(b.last) && b.today <= b.last);
  }

  function isValidPayload(p, expectedLink) {
    return Boolean(
      p &&
      typeof p === 'object' &&
      p.action === 'submit' &&
      p.link === expectedLink &&
      isValidLink(p.link) &&
      isValidUuid(p.requestId) &&
      isValidDate(p.date) &&
      (p.time === '' || (typeof p.time === 'string' && TIME_STRICT_RE.test(p.time))) &&
      FLAVORS.indexOf(p.flavor) !== -1 &&
      SIZES.indexOf(p.size) !== -1 &&
      typeof p.amount === 'number' &&
      Number.isInteger(p.amount) &&
      p.amount >= 1 &&
      p.amount <= 10 &&
      LETTERINGS.indexOf(p.lettering) !== -1 &&
      p.consent === true
    );
  }

  function probeStorage() {
    try {
      var s = window.sessionStorage;
      if (!s) return false;
      s.setItem(PROBE_KEY, '1');
      var ok = s.getItem(PROBE_KEY) === '1';
      s.removeItem(PROBE_KEY);
      return ok;
    } catch (_e) {
      return false;
    }
  }

  function loadRecord(link) {
    if (!probeStorage()) return { ok: false, record: null };
    var key = STORAGE_PREFIX + link;
    var raw = null;
    try {
      raw = window.sessionStorage.getItem(key);
    } catch (_e) {
      return { ok: false, record: null };
    }
    if (!raw) return { ok: true, record: null };
    try {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.state === 'done' && isValidReceipt(parsed.receipt) && isValidExpiresAt(parsed.expiresAt) && isValidPayload(parsed.payload, link)) {
          return { ok: true, record: parsed };
        }
        if (parsed.state === 'locked' && isValidPayload(parsed.payload, link)) {
          return {
            ok: true,
            record: {
              state: 'locked',
              wasAmbiguous: true,
              noticeKey: NOTICE_KEYS.indexOf(parsed.noticeKey) !== -1 ? parsed.noticeKey : 'unavailable',
              bounds: isValidBounds(parsed.bounds) ? parsed.bounds : null,
              payload: parsed.payload
            }
          };
        }
      }
      window.sessionStorage.removeItem(key);
      return { ok: true, record: null };
    } catch (_e) {
      try {
        window.sessionStorage.removeItem(key);
        return { ok: true, record: null };
      } catch (_e2) {
        return { ok: false, record: null };
      }
    }
  }

  function saveRecord(link, record) {
    try {
      var s = window.sessionStorage;
      if (!s) return false;
      var key = STORAGE_PREFIX + link;
      var encoded = JSON.stringify(record);
      s.setItem(key, encoded);
      return s.getItem(key) === encoded;
    } catch (_e) {
      return false;
    }
  }

  function removeRecord(link) {
    try {
      var s = window.sessionStorage;
      if (!s) return false;
      s.removeItem(STORAGE_PREFIX + link);
      return true;
    } catch (_e) {
      return false;
    }
  }

  async function postInbox(body) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () {
      ctrl.abort();
    }, 9000);
    try {
      var res = await fetch(API_URL, {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      var data = null;
      try {
        data = await res.json();
      } catch (_e2) {
        if (ctrl.signal.aborted) {
          return { networkError: true, status: 0, data: null };
        }
      }
      return { networkError: false, status: res.status, data: data };
    } catch (_e) {
      return { networkError: true, status: 0, data: null };
    } finally {
      clearTimeout(timer);
    }
  }

  function hasBadTimeInput() {
    return Boolean(els.time.validity && els.time.validity.badInput);
  }

  function syncTimeChip() {
    var isEmpty = !hasBadTimeInput() && els.time.value === '';
    els.timeClear.setAttribute('aria-pressed', isEmpty ? 'true' : 'false');
    els.timeClear.classList.toggle('is-active', isEmpty);
  }

  function applyBounds(bounds) {
    state.bounds = bounds;
    if (bounds) {
      els.date.min = bounds.today;
      els.date.max = bounds.last;
    } else {
      els.date.removeAttribute('min');
      els.date.removeAttribute('max');
    }
  }

  function clearInvalidMarks() {
    els.date.removeAttribute('aria-invalid');
    els.time.removeAttribute('aria-invalid');
    els.amount.removeAttribute('aria-invalid');
    els.consentWrap.classList.remove('is-invalid');
  }

  function setFormLocked(locked) {
    state.isLocked = locked;
    els.date.disabled = locked;
    els.time.disabled = locked;
    els.timeClear.disabled = locked;
    els.flavor.disabled = locked;
    els.size.disabled = locked;
    els.amount.disabled = locked;
    els.lettering.disabled = locked;
    els.consent.disabled = locked;
  }

  // 안내는 손님이 보고 있는 자리에 세운다. 틀린 칸이 있으면 그 칸 바로 아래, 나머지는 접수 단추 바로 위
  function showFormNotice(message, mode, fieldEl) {
    clearNoticeLink();
    var field = fieldEl ? fieldEl.closest('.field') : null;
    if (field) {
      field.appendChild(els.formNotice);
      fieldEl.setAttribute('aria-describedby', 'formNotice');
    } else {
      els.submitRow.parentNode.insertBefore(els.formNotice, els.submitRow);
    }
    els.submitBtn.textContent = mode === 'pending' ? COPY.sending : submitLabel;
    els.submitBtn.classList.toggle('is-sending', mode === 'pending');
    els.formNotice.textContent = message;
    els.formNotice.classList.toggle('is-error', mode === 'error');
    els.formNotice.setAttribute('role', mode === 'pending' ? 'status' : 'alert');
    els.formNotice.hidden = false;
  }

  function clearNoticeLink() {
    [els.date, els.time, els.amount].forEach(function (el) { el.removeAttribute('aria-describedby'); });
  }

  function hideFormNotice() {
    clearNoticeLink();
    els.submitBtn.textContent = submitLabel;
    els.submitBtn.classList.remove('is-sending');
    els.formNotice.hidden = true;
    els.formNotice.textContent = '';
    els.formNotice.classList.remove('is-error');
  }

  var stateRetryBtn = null;
  var formRestartBtn = null;

  function setStateRetryVisible(visible) {
    if (!visible) {
      if (stateRetryBtn) stateRetryBtn.hidden = true;
      return;
    }
    if (!stateRetryBtn) {
      stateRetryBtn = document.createElement('button');
      stateRetryBtn.type = 'button';
      stateRetryBtn.className = (els.restartBtn && els.restartBtn.className ? els.restartBtn.className + ' ' : '') + 'btn-stack';
      stateRetryBtn.textContent = COPY.checkAgain;
      stateRetryBtn.addEventListener('click', function () {
        if (state.inFlight || !state.link) return;
        state.token += 1;
        loadStoreCheck(true);
      });
      els.statePanel.appendChild(stateRetryBtn);
    }
    stateRetryBtn.hidden = false;
  }

  function setFormRestartVisible(visible) {
    if (!visible) {
      if (formRestartBtn) formRestartBtn.hidden = true;
      return;
    }
    if (!formRestartBtn) {
      formRestartBtn = document.createElement('button');
      formRestartBtn.type = 'button';
      formRestartBtn.className = (els.restartBtn && els.restartBtn.className ? els.restartBtn.className + ' ' : '') + 'btn-stack';
      formRestartBtn.textContent = els.restartBtn ? els.restartBtn.textContent.trim() : '';
      formRestartBtn.addEventListener('click', onRestart);
      els.submitBtn.parentNode.insertBefore(formRestartBtn, els.submitBtn.nextSibling);
    }
    formRestartBtn.hidden = false;
  }

  function showStatusView(message, isNotice, canRetry) {
    setFormRestartVisible(false);
    els.form.hidden = true;
    els.donePanel.hidden = true;
    els.stateMessage.textContent = message;
    els.statePanel.classList.toggle('is-notice', Boolean(isNotice));
    setStateRetryVisible(Boolean(canRetry));
    els.statePanel.hidden = false;
  }

  function showFormView() {
    els.statePanel.hidden = true;
    els.donePanel.hidden = true;
    els.form.hidden = false;
  }

  function showDoneView(receipt, moveFocus) {
    state.receipt = receipt;
    els.receiptValue.value = receipt;
    els.receiptValue.textContent = receipt;
    els.copyFeedback.hidden = true;
    els.copyFeedback.textContent = '';
    els.statePanel.hidden = true;
    els.form.hidden = true;
    els.donePanel.hidden = false;
    if (moveFocus) {
      els.doneLead.focus();
    }
  }

  function applyPayloadToForm(p) {
    els.date.value = p.date;
    els.time.value = p.time;
    els.flavor.value = p.flavor;
    els.size.value = p.size;
    els.amount.value = String(p.amount);
    els.lettering.value = p.lettering;
    els.consent.checked = Boolean(p.consent);
    clearInvalidMarks();
    syncTimeChip();
  }

  function resetFormDefaults() {
    setFormRestartVisible(false);
    els.date.value = '';
    if (hasBadTimeInput()) els.time.value = '00:00';
    els.time.value = '';
    els.flavor.value = '';
    els.size.value = '';
    els.amount.value = '1';
    els.lettering.value = '';
    els.consent.checked = false;
    clearInvalidMarks();
    hideFormNotice();
    syncTimeChip();
  }

  async function refreshBoundsQuietly(token) {
    var result = await postInbox({ action: 'check', link: state.link });
    if (token !== state.token) return;
    if (!result.networkError && result.status === 200 && result.data && result.data.ok === true) {
      if (result.data.active === false) {
        removeRecord(state.link);
        showStatusView(COPY.closed, true);
        return;
      }
      var b = { today: result.data.today, last: result.data.last };
      if (result.data.active === true && isValidBounds(b)) {
        applyBounds(b);
      }
    } else if (result.data && result.data.ok === false && result.data.code === 'CLOSED') {
      removeRecord(state.link);
      showStatusView(COPY.closed, true);
    }
  }

  async function loadStoreCheck(focusFirstField) {
    var token = state.token;
    state.isClosed = false;
    showStatusView(COPY.loading, false);
    var result = await postInbox({ action: 'check', link: state.link });
    if (token !== state.token) return;

    var d = result.data;
    if (!result.networkError && result.status === 200 && d && d.ok === true) {
      if (d.active === false) {
        if (state.lockedPayload) {
          state.isClosed = true;
          applyPayloadToForm(state.lockedPayload);
          setFormLocked(true);
          els.submitBtn.disabled = false;
          showFormView();
          return;
        }
        showStatusView(COPY.closed, true);
        return;
      }
      var bounds = { today: d.today, last: d.last };
      if (d.active === true && isValidBounds(bounds)) {
        applyBounds(bounds);
        if (state.lockedPayload) {
          applyPayloadToForm(state.lockedPayload);
          setFormLocked(true);
          els.submitBtn.disabled = false;
          showFormView();
          return;
        }
        setFormLocked(false);
        els.submitBtn.disabled = false;
        showFormView();
        if (focusFirstField) {
          els.date.focus();
        }
        return;
      }
      showStatusView(COPY.unavailable, true, true);
      if (focusFirstField && stateRetryBtn) stateRetryBtn.focus();
      return;
    }

    if (d && d.ok === false) {
      if (d.code === 'CLOSED') {
        if (state.lockedPayload) {
          state.isClosed = true;
          applyPayloadToForm(state.lockedPayload);
          setFormLocked(true);
          els.submitBtn.disabled = false;
          showFormView();
          return;
        }
        showStatusView(COPY.closed, true);
        return;
      }
      if (d.code === 'VALUE') {
        showStatusView(COPY.invalid, true);
        return;
      }
      if (d.code === 'RATE') {
        if (state.lockedPayload) {
          applyPayloadToForm(state.lockedPayload);
          setFormLocked(true);
          els.submitBtn.disabled = false;
          showFormNotice(COPY.busy, 'error');
          showFormView();
        } else {
          showStatusView(COPY.busy, true, true);
          if (focusFirstField && stateRetryBtn) stateRetryBtn.focus();
        }
        return;
      }
    }

    if (!result.networkError && (result.status === 400 || result.status === 404)) {
      showStatusView(COPY.invalid, true);
      return;
    }

    if (state.lockedPayload) {
      applyPayloadToForm(state.lockedPayload);
      setFormLocked(true);
      els.submitBtn.disabled = false;
      showFormNotice(result.status === 429 ? COPY.busy : COPY.unavailable, 'error');
      showFormView();
      return;
    }

    showStatusView(result.status === 429 ? COPY.busy : COPY.unavailable, true, true);
    if (focusFirstField && stateRetryBtn) stateRetryBtn.focus();
  }

  function matchesReusable(candidate) {
    var r = state.reusablePayload;
    return Boolean(
      r &&
      isValidUuid(r.requestId) &&
      r.link === candidate.link &&
      r.date === candidate.date &&
      r.time === candidate.time &&
      r.flavor === candidate.flavor &&
      r.size === candidate.size &&
      r.amount === candidate.amount &&
      r.lettering === candidate.lettering &&
      r.consent === true
    );
  }

  function createUuid() {
    if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
      return '';
    }
    var bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    var hex = '';
    for (var i = 0; i < 16; i += 1) {
      hex += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    }
    var id = hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
    return isValidUuid(id) ? id : '';
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (state.inFlight || !state.link || (state.isLocked && !state.lockedPayload)) return;

    var payload = null;

    if (state.isLocked && state.lockedPayload) {
      if (!isValidPayload(state.lockedPayload, state.link)) {
        showStatusView(COPY.unavailable, true);
        return;
      }
      payload = state.lockedPayload;
      if (!saveRecord(state.link, {
        state: 'locked',
        wasAmbiguous: true,
        noticeKey: 'unavailable',
        bounds: state.bounds,
        payload: payload
      })) {
        showStatusView(COPY.storageError, true);
        return;
      }
    } else {
      clearInvalidMarks();
      var dateVal = els.date.value;
      var dateOk = isValidDate(dateVal) && (!state.bounds || (dateVal >= state.bounds.today && dateVal <= state.bounds.last));
      if (!dateOk) {
        els.date.setAttribute('aria-invalid', 'true');
        showFormNotice(COPY.dateError, 'error', els.date);
        els.date.focus();
        return;
      }

      var rawAmount = els.amount.value.trim();
      var badNumber = Boolean(els.amount.validity && els.amount.validity.badInput);
      var amountVal = !badNumber && INT_RE.test(rawAmount) ? Number(rawAmount) : NaN;
      if (!Number.isInteger(amountVal) || amountVal < 1 || amountVal > 10) {
        els.amount.setAttribute('aria-invalid', 'true');
        showFormNotice(COPY.qtyError, 'error', els.amount);
        els.amount.focus();
        return;
      }

      var timeVal = hasBadTimeInput() ? null : normalizeTime(els.time.value);
      var timePast = Boolean(timeVal) && !(Date.parse(dateVal + 'T' + timeVal + ':00+09:00') > Date.now());
      if (timeVal === null || timePast) {
        els.time.setAttribute('aria-invalid', 'true');
        showFormNotice(COPY.timeError, 'error', els.time);
        els.time.focus();
        return;
      }

      var flavorVal = els.flavor.value;
      var sizeVal = els.size.value;
      var letteringVal = els.lettering.value;
      if (
        FLAVORS.indexOf(flavorVal) === -1 ||
        SIZES.indexOf(sizeVal) === -1 ||
        LETTERINGS.indexOf(letteringVal) === -1
      ) {
        showFormNotice(COPY.valueError, 'error');
        els.formNotice.focus();
        return;
      }

      if (!els.consent.checked) {
        // 앱 안 브라우저는 기본 말풍선을 띄우지 않을 수 있어 까닭을 글로 세운다
        els.consentWrap.classList.add('is-invalid');
        showFormNotice(COPY.consentError, 'error');
        els.consent.focus();
        return;
      }

      var draftFields = {
        link: state.link,
        date: dateVal,
        time: timeVal,
        flavor: flavorVal,
        size: sizeVal,
        amount: amountVal,
        lettering: letteringVal
      };
      var reqId = matchesReusable(draftFields) ? state.reusablePayload.requestId : createUuid();
      if (!reqId) {
        showFormNotice(COPY.unavailable, 'error');
        return;
      }

      payload = {
        action: 'submit',
        link: state.link,
        requestId: reqId,
        date: dateVal,
        time: timeVal,
        flavor: flavorVal,
        size: sizeVal,
        amount: amountVal,
        lettering: letteringVal,
        consent: true
      };

      if (!saveRecord(state.link, {
        state: 'locked',
        wasAmbiguous: state.wasAmbiguous,
        noticeKey: 'unavailable',
        bounds: state.bounds,
        payload: payload
      })) {
        showStatusView(COPY.storageError, true);
        return;
      }
      state.lockedPayload = payload;
    }

    var token = state.token;
    state.inFlight = true;
    setFormLocked(true);
    els.submitBtn.disabled = true;
    showFormNotice(COPY.pending, 'pending');

    var res = await postInbox(payload);
    if (token !== state.token) return;
    state.inFlight = false;

    var d = res.data;
    if (!res.networkError && res.status === 200 && d && d.ok === true && isValidReceipt(d.receipt) && isValidExpiresAt(d.expiresAt)) {
      state.lockedPayload = null;
      state.reusablePayload = null;
      state.wasAmbiguous = false;
      if (Date.now() >= d.expiresAt) {
        removeRecord(state.link);
        showStatusView('접수일로부터 14일이 지나 접수번호로 확인할 수 없습니다. 기존 채팅으로 문의해 주세요.', true);
        return;
      }
      saveRecord(state.link, {
        state: 'done',
        payload: payload,
        receipt: d.receipt,
        expiresAt: d.expiresAt
      });
      showDoneView(d.receipt, true);
      return;
    }

    if (d && d.ok === false && d.code === 'CLOSED') {
      removeRecord(state.link);
      state.lockedPayload = null;
      state.reusablePayload = null;
      state.wasAmbiguous = false;
      showStatusView(COPY.closed, true);
      return;
    }

    if (d && d.ok === false && d.code === 'VALUE') {
      removeRecord(state.link);
      state.lockedPayload = null;
      state.reusablePayload = null;
      state.wasAmbiguous = false;
      if (state.isClosed) {
        showStatusView(COPY.closed, true);
        return;
      }
      setFormLocked(false);
      els.submitBtn.disabled = false;
      showFormNotice(COPY.valueError, 'error');
      els.formNotice.focus();
      refreshBoundsQuietly(token);
      return;
    }

    if (!res.networkError && res.status < 500 && d && d.ok === false && (d.code === 'RATE' || d.code === 'FULL')) {
      var rejectKey = d.code === 'RATE' ? 'busy' : 'unavailable';
      if (!state.wasAmbiguous) {
        removeRecord(state.link);
        state.reusablePayload = payload;
        state.lockedPayload = null;
        setFormLocked(false);
        els.submitBtn.disabled = false;
        showFormNotice(COPY[rejectKey], 'error');
        els.formNotice.focus();
        return;
      }
      saveRecord(state.link, {
        state: 'locked',
        wasAmbiguous: true,
        noticeKey: rejectKey,
        bounds: state.bounds,
        payload: payload
      });
      setFormLocked(true);
      els.submitBtn.disabled = false;
      showFormNotice(COPY[rejectKey], 'error');
      els.formNotice.focus();
      return;
    }

    var isConflict = (d && d.ok === false && d.code === 'CONFLICT') || (!res.networkError && res.status === 409);
    if (isConflict) {
      removeRecord(state.link);
      state.wasAmbiguous = false;
      state.lockedPayload = null;
      state.reusablePayload = null;
      setFormLocked(true);
      els.submitBtn.disabled = true;
      setFormRestartVisible(true);
      showFormNotice(COPY.conflict, 'error');
      els.formNotice.focus();
      return;
    }

    var ambigKey = !res.networkError && res.status === 429 ? 'busy' : 'unavailable';
    state.wasAmbiguous = true;
    state.lockedPayload = payload;
    state.reusablePayload = null;
    saveRecord(state.link, {
      state: 'locked',
      wasAmbiguous: true,
      noticeKey: ambigKey,
      bounds: state.bounds,
      payload: payload
    });
    setFormLocked(true);
    els.submitBtn.disabled = false;
    showFormNotice(COPY[ambigKey], 'error');
    els.formNotice.focus();
  }

  async function onCopy() {
    if (!isValidReceipt(state.receipt)) return;
    var ok = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(state.receipt);
        ok = true;
      } catch (_e) {
        ok = false;
      }
    }
    if (!ok) {
      var ta = null;
      try {
        ta = document.createElement('textarea');
        ta.value = state.receipt;
        ta.setAttribute('readonly', '');
        ta.className = 'sr-copy';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        ok = document.execCommand('copy');
      } catch (_e2) {
        ok = false;
      } finally {
        if (ta && ta.parentNode) {
          ta.parentNode.removeChild(ta);
        }
      }
    }
    els.copyFeedback.textContent = ok ? COPY.copied : COPY.copyFailed;
    els.copyFeedback.classList.toggle('is-error', !ok);
    els.copyFeedback.hidden = false;
  }

  async function onRestart() {
    if (state.inFlight || !state.link) return;
    if (
      !els.donePanel.hidden &&
      !window.confirm('새로 문의를 작성할까요? \'확인\'을 누르면 지금 화면의 접수번호가 지워져 복구할 수 없어요. 번호를 먼저 복사했는지 확인해 주세요.')
    ) {
      return;
    }
    if (!probeStorage() || !removeRecord(state.link)) {
      showStatusView(COPY.storageError, true);
      return;
    }
    state.receipt = '';
    state.lockedPayload = null;
    state.reusablePayload = null;
    state.wasAmbiguous = false;
    state.isLocked = false;
    resetFormDefaults();
    await loadStoreCheck(true);
  }

  function handleUserEdit(target) {
    if (state.isLocked || state.inFlight) return;
    state.reusablePayload = null;
    var notice = els.formNotice.textContent;
    if (target === els.date) {
      els.date.removeAttribute('aria-invalid');
      els.time.removeAttribute('aria-invalid');
      if (notice === COPY.dateError || notice === COPY.timeError || notice === COPY.valueError) {
        hideFormNotice();
      }
    } else if (target === els.amount) {
      els.amount.removeAttribute('aria-invalid');
      if (notice === COPY.qtyError || notice === COPY.valueError) {
        hideFormNotice();
      }
    } else if (target === els.time) {
      els.time.removeAttribute('aria-invalid');
      if (notice === COPY.timeError || notice === COPY.valueError) {
        hideFormNotice();
      }
      syncTimeChip();
    } else if (notice === COPY.valueError) {
      hideFormNotice();
    }
    if (target === els.consent && els.consent.checked) {
      els.consentWrap.classList.remove('is-invalid');
      if (notice === COPY.consentError) hideFormNotice();
    }
  }

  async function init() {
    state.token += 1;
    state.inFlight = false;
    state.isClosed = false;
    state.isLocked = false;
    state.wasAmbiguous = false;
    state.lockedPayload = null;
    state.reusablePayload = null;
    state.bounds = null;
    state.receipt = '';

    var link = getHashLink();
    if (!isValidLink(link)) {
      state.link = '';
      showStatusView(COPY.invalid, true);
      return;
    }
    state.link = link;

    var loaded = loadRecord(link);
    if (!loaded.ok) {
      showStatusView(COPY.storageError, true);
      return;
    }

    if (loaded.record && loaded.record.state === 'done') {
      if (Date.now() >= loaded.record.expiresAt) {
        removeRecord(link);
        showStatusView('접수일로부터 14일이 지나 접수번호로 확인할 수 없습니다. 기존 채팅으로 문의해 주세요.', true);
        return;
      }
      showDoneView(loaded.record.receipt, false);
      return;
    }

    if (loaded.record && loaded.record.state === 'locked') {
      state.lockedPayload = loaded.record.payload;
      state.wasAmbiguous = true;
      applyBounds(loaded.record.bounds);
      showFormNotice(COPY[loaded.record.noticeKey] || COPY.unavailable, 'error');
      await loadStoreCheck(false);
      return;
    }

    resetFormDefaults();
    await loadStoreCheck(false);
  }

  els.form.addEventListener('submit', onSubmit);
  els.copyBtn.addEventListener('click', onCopy);
  els.restartBtn.addEventListener('click', onRestart);
  els.timeClear.addEventListener('click', function () {
    if (state.isLocked || state.inFlight) return;
    if (hasBadTimeInput()) els.time.value = '00:00';
    els.time.value = '';
    handleUserEdit(els.time);
  });

  [els.date, els.time, els.flavor, els.size, els.amount, els.lettering, els.consent].forEach(function (input) {
    input.addEventListener('input', function () {
      handleUserEdit(input);
    });
    input.addEventListener('change', function () {
      handleUserEdit(input);
    });
  });

  window.addEventListener('hashchange', function () {
    init();
  });

  init();
})();
