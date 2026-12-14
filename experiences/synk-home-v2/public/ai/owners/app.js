(function () {
  'use strict';

  var OPEN_DATE = '2027-02-01';
  var FREE_SESSIONS = [
    { date: '2027-02-23', label: '2027년 2월 23일 (화) 14:00~17:00 (정원 3명)' },
    { date: '2027-03-02', label: '2027년 3월 2일 (화) 14:00~17:00 (정원 3명)' },
    { date: '2027-03-09', label: '2027년 3월 9일 (화) 14:00~17:00 (정원 3명)' },
    { date: '2027-03-16', label: '2027년 3월 16일 (화) 14:00~17:00 (정원 3명)' }
  ];
  var ENTRY_TYPE_VALUE = 'SHIFT · 학교·기업·기관 AI 강의';
  var CONSENT_VALUE = '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.';

  var form = document.getElementById('apply');
  var gate = document.getElementById('apply-gate');
  var preopenBox = document.getElementById('preopen-box');
  var openStatus = document.getElementById('open-status'), jumpApply = document.getElementById('jump-apply');

  var radioCustom = document.getElementById('custom');
  var radioFree = document.getElementById('free');
  var tabCustom = document.getElementById('tab-custom');
  var tabFree = document.getElementById('tab-free');
  var cardCustom = document.getElementById('card-custom');
  var cardFree = document.getElementById('card-free');
  var flagCustom = document.getElementById('flag-custom');
  var flagFree = document.getElementById('flag-free'), closedFree = document.getElementById('closed-free'), pickCustom = document.getElementById('pick-custom'), pickFree = document.getElementById('pick-free'), tabFreeLabel = document.getElementById('tab-free-label'), customOpenNote = document.getElementById('custom-open-note');

  var activeTitle = document.getElementById('active-title');
  var activeDesc = document.getElementById('active-desc');
  var customPanel = document.getElementById('custom-panel');
  var freePanel = document.getElementById('free-panel');

  var dayInput = document.getElementById('day');
  var peopleInput = document.getElementById('people');
  var modeSelect = document.getElementById('mode');
  var areaWrap = document.getElementById('area-wrap');
  var areaInput = document.getElementById('area');

  var sessionSelect = document.getElementById('session');
  var followCheck = document.getElementById('follow');
  var freeClosedNotice = document.getElementById('free-closed-notice');

  var taskSelect = document.getElementById('task');
  var taskCustom = document.getElementById('task-custom');
  var taskLabel = document.getElementById('task-label');

  var emailInput = document.getElementById('email');
  var consentCheck = document.getElementById('consent');
  var entryType = document.getElementById('entry-type');
  var entryBody = document.getElementById('entry-body');
  var errorBox = document.getElementById('form-error');
  var submitBtn = document.getElementById('submit-btn');

  if (!form || !gate || !radioCustom || !radioFree || !submitBtn) {
    return;
  }

  var currentCourse = radioFree.checked ? 'free' : 'custom';
  var lastToday = '';
  var isSubmitting = false, submitTimer = null;
  var allFreeExpired = false;

  function getKstToday() {
    return new Date(Date.now() + 32400000).toISOString().slice(0, 10);
  }

  function getTomorrow(ymd) {
    var ms = Date.parse(ymd + 'T00:00:00Z');
    return new Date(ms + 86400000).toISOString().slice(0, 10);
  }

  function isValidYmd(ymd) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
    var d = new Date(ymd + 'T00:00:00Z');
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === ymd;
  }

  var errorTarget = null; function clearError() {
    errorBox.hidden = true;
    errorBox.textContent = ''; var prevTarget = errorTarget; errorTarget = null; if (submitBtn && submitBtn.parentNode && errorBox.nextSibling !== submitBtn) submitBtn.parentNode.insertBefore(errorBox, submitBtn); var errId = errorBox.id || 'form-error', descs = Array.prototype.slice.call(form.querySelectorAll('[aria-describedby]')); if (prevTarget && prevTarget.getAttribute && descs.indexOf(prevTarget) === -1) descs.push(prevTarget); for (var j = 0; j < descs.length; j++) { var raw = (descs[j].getAttribute('aria-describedby') || '').trim(), parts = raw ? raw.split(/\s+/) : [], kept = []; for (var k = 0; k < parts.length; k++) { if (parts[k] !== errId) kept.push(parts[k]); } if (kept.length !== parts.length) { if (kept.length) descs[j].setAttribute('aria-describedby', kept.join(' ')); else descs[j].removeAttribute('aria-describedby'); } } if (prevTarget && prevTarget.removeAttribute) prevTarget.removeAttribute('aria-invalid');
    var invalids = form.querySelectorAll('[aria-invalid="true"]');
    for (var i = 0; i < invalids.length; i++) {
      invalids[i].removeAttribute('aria-invalid');
    }
  }

  function showError(msg, target) {
    if (errorTarget) clearError(); var anchor = (target && typeof target.closest === 'function') ? target.closest('.field, .check-row') : null; if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(errorBox, anchor.nextSibling); else if (submitBtn && submitBtn.parentNode && errorBox.nextSibling !== submitBtn) submitBtn.parentNode.insertBefore(errorBox, submitBtn); errorBox.textContent = msg;
    errorBox.hidden = false;
    if (target) {
      target.setAttribute('aria-invalid', 'true'); if (target.getAttribute && target.setAttribute) { var errId = errorBox.id || (errorBox.id = 'form-error'), prevDesc = (target.getAttribute('aria-describedby') || '').trim(), descParts = prevDesc ? prevDesc.split(/\s+/) : []; if (descParts.indexOf(errId) === -1) descParts.push(errId); target.setAttribute('aria-describedby', descParts.join(' ')); }
      if (typeof target.focus === 'function') {
        target.focus();
      } errorTarget = target;
    }
  }

  function syncModeArea() {
    var isVisit = modeSelect.value === 'visit';
    areaWrap.hidden = !isVisit;
    areaInput.disabled = !(isVisit && currentCourse === 'custom' && getKstToday() >= OPEN_DATE);
    if (!isVisit) {
      areaInput.value = '';
      areaInput.removeAttribute('aria-invalid');
    }
  }

  function resetCourseFields() {
    entryBody.value = '';
  }

  function updateSubmitButtonState() {
    var today = getKstToday();
    var isOpen = today >= OPEN_DATE;
    if (!isOpen) {
      submitBtn.disabled = true;
      return;
    }
    if (isSubmitting) {
      return;
    }
    if (currentCourse === 'free') {
      submitBtn.textContent = allFreeExpired ? '무료 실습 일정 마감' : '무료 실습 신청 보내기';
      submitBtn.disabled = allFreeExpired;
    } else {
      submitBtn.textContent = '맞춤 출강 신청 보내기';
      submitBtn.disabled = false;
    }
  }

  function syncCourseUI(isOpen) {
    var isCustom = currentCourse === 'custom';
    radioCustom.disabled = !isOpen || isSubmitting; radioCustom.checked = isCustom; radioCustom.tabIndex = (isCustom || allFreeExpired) ? 0 : -1;
    radioFree.disabled = !isOpen || allFreeExpired || isSubmitting; radioFree.checked = !isCustom; radioFree.tabIndex = (!isCustom && !allFreeExpired) ? 0 : -1;
    tabCustom.classList.toggle('is-checked', isCustom);
    tabFree.classList.toggle('is-checked', !isCustom); tabFree.classList.toggle('is-disabled', !isOpen || allFreeExpired); if (tabFreeLabel) tabFreeLabel.textContent = allFreeExpired ? '1기 무료 실습 (마감)' : '1기 무료 실습 (1회)';

    customPanel.hidden = !isCustom;
    freePanel.hidden = isCustom;

    dayInput.disabled = !isOpen || !isCustom;
    peopleInput.disabled = !isOpen || !isCustom;
    modeSelect.disabled = !isOpen || !isCustom;
    syncModeArea();

    sessionSelect.disabled = !isOpen || isCustom || allFreeExpired;
    followCheck.disabled = !isOpen || isCustom || allFreeExpired;
    var sharedTasks = document.querySelectorAll('.shared-task');
    for (var i = 0; i < sharedTasks.length; i++) {
      sharedTasks[i].hidden = !isCustom;
    }
    taskSelect.disabled = !isOpen || !isCustom;
    taskCustom.disabled = !isOpen || !isCustom; taskCustom.setAttribute('aria-required', isCustom && taskSelect.value === 'direct' ? 'true' : 'false'); emailInput.disabled = !isOpen; consentCheck.disabled = !isOpen;
    if (!isCustom) {
      taskSelect.removeAttribute('aria-invalid');
      taskCustom.removeAttribute('aria-invalid');
    }

    if (isCustom) {
      activeTitle.textContent = '맞춤 출강을 신청합니다';
      activeDesc.textContent = '포장 주문 답변, 견적 비교 등 실무 과제를 고르세요. 회신으로 일정과 비용을 협의하며 지난 날과 당일은 신청 불가입니다.';
      taskLabel.textContent = '실습 과제 (필수)';
    } else {
      activeTitle.textContent = '1기 무료 실습을 신청합니다';
      activeDesc.textContent = '주간 업무용 지원사업 공고 고르기 실습입니다. 12월 사전 신청 확정자와 대기자를 우선 배정하며 남은 자리만 개별 회신합니다.';
      taskLabel.textContent = '실습 과제 (필수)';
    }

    cardCustom.classList.remove('is-selectable'); cardCustom.removeAttribute('role'); cardCustom.removeAttribute('tabindex');
    cardFree.classList.remove('is-selectable'); cardFree.removeAttribute('role'); cardFree.removeAttribute('tabindex'); cardFree.classList.toggle('is-closed', allFreeExpired);
    cardCustom.classList.toggle('is-active', isOpen && isCustom);
    cardFree.classList.toggle('is-active', isOpen && !isCustom);
    flagCustom.hidden = !(isOpen && isCustom);
    flagFree.hidden = !(isOpen && !isCustom); if (closedFree) closedFree.hidden = !allFreeExpired;

    if (pickCustom) { pickCustom.hidden = !isOpen; pickCustom.disabled = !isOpen || isSubmitting; }
      if (pickFree) { pickFree.hidden = !isOpen || allFreeExpired; pickFree.disabled = !isOpen || allFreeExpired || isSubmitting; }

    updateSubmitButtonState();
  }

  function selectCourse(nextCourse, revealForm) {
    var today = syncTimeState(false);
    if (today < OPEN_DATE || isSubmitting) return;
    if (nextCourse !== 'custom' && nextCourse !== 'free') return; if (nextCourse === 'free' && allFreeExpired) { syncCourseUI(true); return; }
    if (currentCourse === nextCourse) {
      syncCourseUI(true);
      if (revealForm) { form.scrollIntoView({ block: 'start' }); (nextCourse === 'free' ? radioFree : radioCustom).focus({ preventScroll: true }); } return;
    }
    currentCourse = nextCourse;
    clearError();
    resetCourseFields(nextCourse);
    syncCourseUI(true); if (revealForm) { form.scrollIntoView({ block: 'start' }); (nextCourse === 'free' ? radioFree : radioCustom).focus({ preventScroll: true }); }
  }

  function syncTimeState(force) {
    var today = getKstToday();
    if (!force && today === lastToday) {
      return today;
    }
    lastToday = today;

    var isOpen = today >= OPEN_DATE;
    var tomorrow = getTomorrow(today);
    dayInput.min = tomorrow;
    dayInput.removeAttribute('max');

    var availableCount = 0;
    var prevSession = sessionSelect.value;
    var prevExpiredNow = false;

    var opts = sessionSelect.options;
    for (var i = 0; i < opts.length; i++) {
      var opt = opts[i];
      if (!opt.value) continue;
      var meta = null;
      for (var j = 0; j < FREE_SESSIONS.length; j++) {
        if (FREE_SESSIONS[j].date === opt.value) {
          meta = FREE_SESSIONS[j];
          break;
        }
      }
      var expired = opt.value <= today;
      opt.disabled = expired;
      if (meta) {
        opt.textContent = expired ? meta.label + ' (마감)' : meta.label;
      }
      if (!expired) {
        availableCount++;
      } else if (prevSession === opt.value) {
        prevExpiredNow = true;
      }
    }

    for (var k = 0; k < FREE_SESSIONS.length; k++) {
      var sDate = FREE_SESSIONS[k].date;
      var row = document.querySelector('[data-session-row="' + sDate + '"]');
      if (row) {
        var rowPast = sDate <= today;
        row.classList.toggle('is-past', rowPast);
        var note = row.querySelector('.seat-note');
        if (note) {
          note.textContent = rowPast ? '마감' : '정원 3명';
        }
      }
    }

    allFreeExpired = availableCount === 0;
    freeClosedNotice.hidden = !allFreeExpired; if (opts.length > 0 && !opts[0].value) opts[0].textContent = allFreeExpired ? '모든 실습 회차가 마감되었습니다' : '남은 실습일 중 하루를 선택해 주세요';

    if (prevExpiredNow) {
      sessionSelect.value = '';
      if (isOpen && currentCourse === 'free') {
        showError(
          allFreeExpired
            ? '선택하셨던 무료 실습 회차가 마감되어 모든 일정이 종료되었습니다. 다른 수업으로 자동 변경되지 않으니 맞춤 출강이 필요하시면 직접 선택해 주세요.'
            : '선택하셨던 실습 회차가 당일 마감되었습니다. 남은 미래 날짜를 다시 선택해 주세요.',
          allFreeExpired ? null : sessionSelect
        ); if (allFreeExpired) radioCustom.focus();
      }
    }

    if (!isOpen) {
      preopenBox.hidden = false;
      form.hidden = true;
      gate.disabled = true;
      submitBtn.disabled = true;
      openStatus.textContent = '한국 시간 2027년 2월 1일 0시부터 신청할 수 있습니다.';
    } else {
      preopenBox.hidden = true;
      form.hidden = false;
      gate.disabled = false;
      openStatus.textContent = allFreeExpired
        ? '1기 무료 실습은 마감되었고 맞춤 출강은 계속 신청 가능합니다.'
        : '현재 신청이 열려 있으며 담당자 회신으로 최종 확정됩니다.';
    }

    var applySection = form.closest('section[aria-labelledby]') || form.closest('section');
    if (applySection) {
      applySection.setAttribute('aria-labelledby', isOpen ? 'active-title' : 'form-title');
    }
    if (customOpenNote) customOpenNote.textContent = isOpen ? '기수 마감 없이 계속 신청할 수 있습니다.' : '2027년 2월 1일 0시 개방 뒤 상시 신청할 수 있습니다(개방 전에는 문의 창구와 메일로 상의 가능).'; if (jumpApply) jumpApply.hidden = !isOpen; syncCourseUI(isOpen);
    return today;
  }

  function resolveTask() {
    var selected = taskSelect.value;
    var customText = taskCustom.value.trim();
    if (currentCourse === 'free') {
      return { value: '주간 지원사업 공고 마감과 자격 선별' };
    }
    if (selected && selected !== 'direct') {
      if (taskCustom.value.length > 0 && !customText) {
        return { error: '공백만 입력할 수 없습니다. 반복할 일을 구체적으로 적어 주세요.', target: taskCustom };
      }
      if (customText) {
        if (customText.length > 80) {
          return { error: '직접 입력 과제는 80자 이내로 적어 주세요.', target: taskCustom };
        }
        return { value: selected + ' / ' + customText };
      }
      return { value: selected };
    }

    if (selected === 'direct') {
      if (!customText) {
        return { error: '직접 입력란에 원하시는 실습 내용을 적어 주세요.', target: taskCustom };
      }
      if (customText.length > 80) {
        return { error: '직접 입력 과제는 80자 이내로 적어 주세요.', target: taskCustom };
      }
      return { value: customText };
    }

    if (selected) {
      return { value: selected };
    }

    if (taskCustom.value.length > 0 && !customText) {
      return { error: '공백만 입력할 수 없습니다. 반복할 일을 구체적으로 적어 주세요.', target: taskCustom };
    }

    if (customText) {
      if (customText.length > 80) {
        return { error: '직접 입력 과제는 80자 이내로 적어 주세요.', target: taskCustom };
      }
      return { value: customText };
    }

    return { error: '실습하고 반복할 과제를 선택하거나 80자 이내로 입력해 주세요.', target: taskSelect };
  }

  radioCustom.addEventListener('change', function () {
    selectCourse('custom');
  });
  radioCustom.addEventListener('click', function () {
    selectCourse('custom');
  });
  radioFree.addEventListener('change', function () {
    selectCourse('free');
  });
  radioFree.addEventListener('click', function (e) {
    syncTimeState(false); if (allFreeExpired) { e.preventDefault(); syncCourseUI(getKstToday() >= OPEN_DATE); return; } selectCourse('free');
  }); if (tabFree) tabFree.addEventListener('click', function (e) { syncTimeState(false); if (allFreeExpired) { e.preventDefault(); syncCourseUI(getKstToday() >= OPEN_DATE); } });

  function handleRadioKey(e) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault(); var today = syncTimeState(false); if (isSubmitting || today < OPEN_DATE) return;
      if (currentCourse === 'custom') {
        if (allFreeExpired) return; selectCourse('free');
        radioFree.focus();
      } else {
        selectCourse('custom');
        radioCustom.focus();
      }
    }
  }
  radioCustom.addEventListener('keydown', handleRadioKey);
  radioFree.addEventListener('keydown', handleRadioKey);

  if (pickCustom) pickCustom.addEventListener('click', function () { selectCourse('custom', true); });
    if (pickFree) pickFree.addEventListener('click', function () { selectCourse('free', true); });
  if (jumpApply) jumpApply.addEventListener('click', function () { window.setTimeout(function () { (currentCourse === 'free' && !allFreeExpired ? radioFree : radioCustom).focus({ preventScroll: true }); }, 0); });

  modeSelect.addEventListener('change', function () {
    clearError();
    syncModeArea();
  });

  taskSelect.addEventListener('change', function () {
    clearError();
    if (!taskCustom.value.trim() && taskSelect.value && taskSelect.value !== 'direct') {
      taskCustom.value = '';
    } else if (taskSelect.value === 'direct') {
      taskCustom.focus();
    } taskCustom.setAttribute('aria-required', taskSelect.value === 'direct' ? 'true' : 'false');
  });

  taskCustom.addEventListener('input', function () {
    if (taskCustom.value.trim().length > 0 && !taskSelect.value) {
      taskSelect.value = 'direct'; taskCustom.setAttribute('aria-required', 'true');
    }
  });

  form.addEventListener('submit', function (e) {
    if (isSubmitting) {
      e.preventDefault();
      return;
    }

    clearError();
    var today = syncTimeState(true);

    if (today < OPEN_DATE) {
      e.preventDefault();
      return;
    }

    var lines = [];

    if (currentCourse === 'custom') {
      var dayVal = dayInput.value.trim();
      if (!dayVal || !isValidYmd(dayVal)) {
        e.preventDefault();
        showError('희망 수업일을 선택해 주세요.', dayInput);
        return;
      }
      if (dayVal <= today) {
        e.preventDefault();
        showError('당일과 지난 날짜는 신청할 수 없습니다. 내일 이후 날짜를 선택해 주세요.', dayInput);
        return;
      }

      var peopleRaw = peopleInput.value.trim();
      if (!/^[1-9]\d*$/.test(peopleRaw) || !peopleInput.checkValidity() || !Number.isSafeInteger(Number(peopleRaw))) {
        e.preventDefault();
        showError('인원은 유효한 범위의 양의 정수로 입력해 주세요.', peopleInput);
        return;
      }

      var modeVal = modeSelect.value;
      if (modeVal !== 'online' && modeVal !== 'visit') {
        e.preventDefault();
        showError('수업 방식을 선택해 주세요.', modeSelect);
        return;
      }

      var areaTrimmed = '';
      if (modeVal === 'visit') {
        areaTrimmed = areaInput.value.trim();
        if (!areaTrimmed) {
          e.preventDefault();
          showError('방문 출강은 찾아갈 지역을 시·군·구까지 적어 주세요.', areaInput);
          return;
        }
        areaInput.value = areaTrimmed;
      }

      var customTask = resolveTask();
      if (customTask.error) {
        e.preventDefault();
        showError(customTask.error, customTask.target);
        return;
      }

      lines.push('[사장님 출강 신청]');
      lines.push('희망일 ' + dayVal);
      lines.push('인원 ' + peopleRaw + '명');
      lines.push('방식 ' + (modeVal === 'visit' ? '방문 출강 (visit)' : '실시간 온라인 (online)'));
      if (modeVal === 'visit') {
        lines.push('방문 지역(시군구) ' + areaTrimmed);
      }
      lines.push('실습 과제 ' + customTask.value);
    } else if (currentCourse === 'free') {
      if (allFreeExpired) {
        e.preventDefault();
        showError('1기 무료 실습 4회 일정이 모두 마감되었습니다. 다른 수업으로 자동 전송되지 않으니 맞춤 출강을 원하시면 직접 선택해 주세요.', radioCustom);
        return;
      }

      var sessionVal = sessionSelect.value.trim();
      var validSession = false;
      for (var i = 0; i < FREE_SESSIONS.length; i++) {
        if (FREE_SESSIONS[i].date === sessionVal) {
          validSession = true;
          break;
        }
      }
      if (!validSession || sessionVal <= today) {
        e.preventDefault();
        showError('신청 가능한 미래 실습 회차를 선택해 주세요. 당일과 지난 회차는 신청할 수 없습니다.', sessionSelect);
        return;
      }

      if (!followCheck.checked) {
        e.preventDefault();
        showError('첫 참여 1인 사업자 요건과 준비물, 7일과 14일 뒤 회신 의사를 확인하고 표시해 주세요.', followCheck);
        return;
      }

      var freeTask = resolveTask();
      if (freeTask.error) {
        e.preventDefault();
        showError(freeTask.error, freeTask.target);
        return;
      }

      lines.push('[사장님 무료 실습 신청]');
      lines.push('희망 회차 ' + sessionVal + ' (화) 14:00~17:00 실시간 온라인');
      lines.push('실습 과제 ' + freeTask.value);
      lines.push('무료 실습 확인 첫 참여 1인 사업자, 준비물 확인, 7일과 14일 뒤 회신 동의');
    } else {
      e.preventDefault();
      return;
    }

    var emailTrimmed = emailInput.value.trim(); emailInput.value = emailTrimmed;
    if (!emailTrimmed || emailTrimmed.length > 254 || !emailInput.checkValidity() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      e.preventDefault();
      showError('이메일을 확인하세요.', emailInput);
      return;
    }
    emailInput.value = emailTrimmed;

    if (!consentCheck.checked) {
      e.preventDefault();
      showError('개인정보 안내를 확인하고 동의에 표시해 주세요.', consentCheck);
      return;
    }

    entryType.value = ENTRY_TYPE_VALUE;
    consentCheck.value = CONSENT_VALUE;
    entryBody.value = lines.join('\n');

    isSubmitting = true;
    submitBtn.setAttribute('aria-busy', 'true'); if (pickCustom) pickCustom.disabled = true; if (pickFree) pickFree.disabled = true;
    submitBtn.textContent = 'Google 접수 결과 화면으로 이동 중입니다…';
    window.setTimeout(function () {
      if (isSubmitting) { submitBtn.disabled = true; radioCustom.disabled = true; radioFree.disabled = true; }
    }, 0); if (submitTimer) window.clearTimeout(submitTimer); submitTimer = window.setTimeout(function () { submitTimer = null; if (!isSubmitting) return; isSubmitting = false; submitBtn.removeAttribute('aria-busy'); syncTimeState(true); showError('15초가 지나도 결과 화면으로 이동하지 않아 전송 여부를 확인할 수 없습니다. 입력과 버튼을 복구했으니 다시 시도할 때 중복 제출에 주의해 주세요.'); if (!submitBtn.disabled) submitBtn.focus(); }, 15000);
  }); var onErrorTargetEdit = function (e) { if (!errorTarget || !e.target) return; if (e.target === errorTarget || (errorTarget.contains && errorTarget.contains(e.target)) || (errorTarget.type === 'radio' && e.target.type === 'radio' && errorTarget.name && e.target.name === errorTarget.name)) clearError(); }; form.addEventListener('input', onErrorTargetEdit, true); form.addEventListener('change', onErrorTargetEdit, true);

  window.addEventListener('pageshow', function () {
    if (submitTimer) { window.clearTimeout(submitTimer); submitTimer = null; } isSubmitting = false; if (radioFree.checked !== radioCustom.checked) { var restoredCourse = radioFree.checked ? 'free' : 'custom'; if (restoredCourse === 'custom' || getKstToday() < '2027-03-16') currentCourse = restoredCourse; }
    submitBtn.removeAttribute('aria-busy');
    syncTimeState(true);
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      syncTimeState(true);
    }
  });

  window.addEventListener('focus', function () {
    syncTimeState(true);
  });

  window.setInterval(function () {
    syncTimeState(false);
  }, 1000);

  syncTimeState(true);
})();
