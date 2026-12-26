(function () {
  'use strict';

  var OPEN_DATE = '2027-02-01';
  var ENTRY_TYPE_VALUE = 'SHIFT · 학교·기업·기관 AI 강의';
  var CONSENT_VALUE = '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.';

  var form = document.getElementById('apply');
  var gate = document.getElementById('apply-gate');
  var preopenBox = document.getElementById('preopen-box');
  var openStatus = document.getElementById('open-status'), jumpApply = document.getElementById('jump-apply'), seeCustom = document.getElementById('see-custom');

  var pickCustom = document.getElementById('pick-custom'), customOpenNote = document.getElementById('custom-open-note');
  var activeTitle = document.getElementById('active-title');

  var dayInput = document.getElementById('day');
  var peopleInput = document.getElementById('people');
  var modeSelect = document.getElementById('mode');
  var areaWrap = document.getElementById('area-wrap');
  var areaInput = document.getElementById('area');

  var taskSelect = document.getElementById('task');
  var taskCustom = document.getElementById('task-custom');
  var taskLabel = document.getElementById('task-label');
  var topicsSection = document.getElementById('topics');
  var topicsSummary = document.getElementById('topics-summary');
  var topicsBefore = document.getElementById('topics-before');
  var topicsApplyBtn = document.getElementById('topics-apply');
  var formTopicsList = document.getElementById('form-topics-list');
  var formTopicsStatus = document.getElementById('form-topics-status');
  var topicPrimaryWrap = document.getElementById('topic-primary-wrap');
  var topicPrimarySelect = document.getElementById('topic-primary');

  var emailInput = document.getElementById('email');
  var consentCheck = document.getElementById('consent');
  var entryType = document.getElementById('entry-type');
  var entryBody = document.getElementById('entry-body');
  var errorBox = document.getElementById('form-error');
  var submitBtn = document.getElementById('submit-btn');

  if (!form || !gate || !activeTitle || !submitBtn) {
    return;
  }

  var lastToday = '';
  var isSubmitting = false, submitTimer = null;
  var topicCatalog = [];
  var topicByKey = Object.create(null);
  var selectedOrder = [];
  var primaryKey = '';
  var taskDirectAuto = false, pageReady = false;

  function endCopula(word) {
    return word ? word + '입니다' : '';
  }

  function syncTaskRequirementUI() {
    taskCustom.setAttribute('aria-required', taskSelect.value === 'direct' && !taskDirectAuto ? 'true' : 'false');
    if (taskLabel) taskLabel.textContent = selectedOrder.length > 0 ? '실습 과제 (선택)' : '실습 과제 (배울 일을 고르지 않으면 필수)';
  }

  function syncTopicUI(isOpen) {
    var count = selectedOrder.length;
    if (count === 0) {
      primaryKey = '';
    } else if (count === 1) {
      primaryKey = selectedOrder[0];
    } else if (primaryKey && selectedOrder.indexOf(primaryKey) === -1) {
      primaryKey = '';
    }

    for (var i = 0; i < topicCatalog.length; i++) {
      var item = topicCatalog[i];
      var isSelected = selectedOrder.indexOf(item.key) !== -1;
      item.guideInput.checked = isSelected;
      item.guideInput.disabled = isSubmitting;
      if (item.guideItem) {
        item.guideItem.classList.toggle('is-selected', isSelected);
        item.guideItem.classList.toggle('is-disabled', isSubmitting);
      }
      if (item.formInput) {
        var formDisabled = !isOpen || isSubmitting;
        item.formInput.checked = isSelected;
        item.formInput.disabled = formDisabled;
        if (item.formCell) {
          item.formCell.classList.toggle('is-selected', isSelected);
          item.formCell.classList.toggle('is-disabled', formDisabled);
        }
      }
    }

    if (topicPrimarySelect && topicPrimaryWrap) {
      var emptyOpt = topicPrimarySelect.options[0];
      if (emptyOpt && !emptyOpt.value) {
        emptyOpt.textContent = (count >= 2 && !primaryKey) ? '가장 먼저 배울 일을 다시 골라 주세요' : '먼저 배울 일을 골라 주세요';
        emptyOpt.disabled = count > 0;
        emptyOpt.hidden = count > 0;
      }
      for (var j = 0; j < topicCatalog.length; j++) {
        var pOpt = topicCatalog[j].primaryOption;
        if (!pOpt) continue;
        var optSelected = selectedOrder.indexOf(topicCatalog[j].key) !== -1;
        pOpt.disabled = !optSelected;
        pOpt.hidden = !optSelected;
      }
      topicPrimarySelect.value = primaryKey || '';
      var canPickPrimary = count >= 2;
      topicPrimaryWrap.hidden = !canPickPrimary;
      topicPrimarySelect.disabled = !isOpen || isSubmitting || !canPickPrimary;
    }

    var primaryName = primaryKey && topicByKey[primaryKey] ? topicByKey[primaryKey].name : '';
    var restCount = count > 1 ? count - 1 : 0;

    if (topicsSummary) {
      if (!isOpen) {
        if (count === 0) {
          topicsSummary.textContent = '아직 고른 일이 없습니다. 미리 골라 두시면 신청서가 열릴 때 그대로 담깁니다.';
        } else if (count === 1) {
          topicsSummary.textContent = '1개를 고르셨습니다. 가장 먼저 배울 일은 ' + endCopula(primaryName) + '. 신청서가 열리면 그대로 담깁니다.';
        } else if (!primaryName) {
          topicsSummary.textContent = count + '개를 고르셨습니다. 신청서가 열리면 가장 먼저 배울 일 하나를 다시 골라 주세요.';
        } else {
          topicsSummary.textContent = count + '개를 고르셨습니다. 가장 먼저 배울 일은 ' + endCopula(primaryName) + '. 나머지 ' + restCount + '개와 함께 신청서에 담깁니다.';
        }
      } else {
        if (count === 0) {
          topicsSummary.textContent = '아직 고른 일이 없습니다. 목록이나 신청서에서 배우고 싶은 일을 골라 주세요.';
        } else if (count === 1) {
          topicsSummary.textContent = '1개를 고르셨습니다. 가장 먼저 배울 일은 ' + endCopula(primaryName) + '. 신청서에 바로 담았습니다.';
        } else if (!primaryName) {
          topicsSummary.textContent = count + '개를 고르셨습니다. 신청서에서 가장 먼저 배울 일 하나를 다시 골라 주세요.';
        } else {
          topicsSummary.textContent = count + '개를 고르셨습니다. 가장 먼저 배울 일은 ' + endCopula(primaryName) + '. 나머지 ' + restCount + '개도 신청서에 담았습니다.';
        }
      }
    }

    if (formTopicsStatus) {
      if (count === 0) {
        formTopicsStatus.textContent = '아직 고른 일이 없습니다. 아래 실습 과제만 적어도 신청하실 수 있습니다.';
      } else if (count === 1) {
        formTopicsStatus.textContent = '1개 고름. 가장 먼저 배울 일은 ' + endCopula(primaryName) + '.';
      } else if (!primaryName) {
        formTopicsStatus.textContent = count + '개 고름. 가장 먼저 배울 일 하나를 다시 골라 주세요.';
      } else {
        formTopicsStatus.textContent = count + '개 고름. 가장 먼저 배울 일은 ' + endCopula(primaryName) + '. 나머지 ' + restCount + '개는 희망 사항으로 함께 보냅니다.';
      }
    }

    if (topicsBefore) {
      topicsBefore.hidden = isOpen;
    }
    if (topicsApplyBtn) {
      topicsApplyBtn.hidden = !isOpen;
      topicsApplyBtn.disabled = !isOpen || isSubmitting;
    }

    syncTaskRequirementUI();
  }

  function toggleTopic(key, checked) {
    if (!topicByKey[key] || isSubmitting) return;
    pageReady = true;
    var idx = selectedOrder.indexOf(key);
    if (checked) {
      if (idx === -1) {
        selectedOrder.push(key);
      }
      if (selectedOrder.length === 1) {
        primaryKey = selectedOrder[0];
      }
    } else {
      var wasPrimary = primaryKey === key;
      if (idx !== -1) {
        selectedOrder.splice(idx, 1);
      }
      if (selectedOrder.length === 0) {
        primaryKey = '';
      } else if (selectedOrder.length === 1 || wasPrimary) {
        primaryKey = selectedOrder[0];
      }
    }
    if (selectedOrder.length > 0 && taskSelect.value === 'direct' && taskDirectAuto && !taskCustom.value.length) {
      taskSelect.value = '';
      taskDirectAuto = false;
    }
    if ((selectedOrder.length > 0 && errorTarget === taskSelect) || (selectedOrder.length < 2 && errorTarget === topicPrimarySelect)) {
      clearError();
    }
    syncTopicUI(getKstToday() >= OPEN_DATE);
  }

  var TOPIC_HISTORY_KEY = '__customTopics';
  var TOPIC_HISTORY_TTL_MS = 10 * 60 * 1000;

  function isPlainStateObject(val) {
    return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
  }

  function clearTopicHistoryState() {
    if (!window.history || typeof window.history.replaceState !== 'function') return;
    try {
      var st = window.history.state;
      if (!isPlainStateObject(st) || !Object.prototype.hasOwnProperty.call(st, TOPIC_HISTORY_KEY)) return;
      var next = {};
      var hasOther = false;
      for (var k in st) {
        if (Object.prototype.hasOwnProperty.call(st, k) && k !== TOPIC_HISTORY_KEY) {
          next[k] = st[k];
          hasOther = true;
        }
      }
      window.history.replaceState(hasOther ? next : null, '');
    } catch (err) {}
  }

  function validateTopicHistorySnapshot(raw, now) {
    if (!isPlainStateObject(raw)) return null;
    for (var prop in raw) {
      if (Object.prototype.hasOwnProperty.call(raw, prop) && prop !== 'keys' && prop !== 'primary' && prop !== 'exp') {
        return null;
      }
    }
    var exp = raw.exp;
    if (typeof exp !== 'number' || !isFinite(exp) || now > exp || exp > now + TOPIC_HISTORY_TTL_MS + 1000) return null;
    var keys = raw.keys;
    var primary = raw.primary;
    if (!Array.isArray(keys) || keys.length < 1 || keys.length > topicCatalog.length) return null;
    if (typeof primary !== 'string') return null;
    var seen = Object.create(null);
    var validKeys = [];
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (typeof key !== 'string' || !key || !topicByKey[key] || seen[key]) return null;
      seen[key] = true;
      validKeys.push(key);
    }
    if (validKeys.length === 1) {
      if (primary !== '' && primary !== validKeys[0]) return null;
      return { keys: validKeys, primary: validKeys[0] };
    }
    if (!primary || !seen[primary]) return null;
    return { keys: validKeys, primary: primary };
  }

  function saveTopicHistoryState() {
    if (!window.history || typeof window.history.replaceState !== 'function') return;
    if (selectedOrder.length < 1 || selectedOrder.length > topicCatalog.length) {
      clearTopicHistoryState();
      return;
    }
    var seen = Object.create(null);
    var keys = [];
    for (var i = 0; i < selectedOrder.length; i++) {
      var key = selectedOrder[i];
      if (typeof key !== 'string' || !key || !topicByKey[key] || seen[key]) {
        clearTopicHistoryState();
        return;
      }
      seen[key] = true;
      keys.push(key);
    }
    var primary = '';
    if (keys.length === 1) {
      primary = keys[0];
    } else if (typeof primaryKey === 'string' && primaryKey && seen[primaryKey]) {
      primary = primaryKey;
    } else if (topicPrimarySelect && typeof topicPrimarySelect.value === 'string' && topicPrimarySelect.value && seen[topicPrimarySelect.value]) {
      primary = topicPrimarySelect.value;
    } else {
      clearTopicHistoryState();
      return;
    }
    try {
      var st = window.history.state;
      var next = {};
      if (isPlainStateObject(st)) {
        for (var k in st) {
          if (Object.prototype.hasOwnProperty.call(st, k) && k !== TOPIC_HISTORY_KEY) {
            next[k] = st[k];
          }
        }
      }
      next[TOPIC_HISTORY_KEY] = {
        keys: keys,
        primary: primary,
        exp: Date.now() + TOPIC_HISTORY_TTL_MS
      };
      window.history.replaceState(next, '');
    } catch (err) {}
  }

  function isBackForwardPageshow(e) {
    if (e && e.persisted) return true;
    try {
      if (window.navigation && window.navigation.activation && window.navigation.activation.navigationType === 'traverse') {
        return true;
      }
    } catch (err) {}
    try {
      if (window.performance && typeof window.performance.getEntriesByType === 'function') {
        var navEntries = window.performance.getEntriesByType('navigation');
        if (navEntries && navEntries.length > 0 && navEntries[0]) {
          return navEntries[0].type === 'back_forward';
        }
      }
      if (window.performance && window.performance.navigation) {
        return window.performance.navigation.type === 2;
      }
    } catch (err) {}
    return false;
  }

  function restoreTopicsFromHistoryState() {
    var snap = null;
    try {
      var st = window.history ? window.history.state : null;
      if (isPlainStateObject(st) && Object.prototype.hasOwnProperty.call(st, TOPIC_HISTORY_KEY)) {
        snap = validateTopicHistorySnapshot(st[TOPIC_HISTORY_KEY], Date.now());
      }
    } catch (err) {
      snap = null;
    }
    clearTopicHistoryState();
    if (!snap) return false;
    if (selectedOrder.length > 0) {
      if (selectedOrder.length < 2 || primaryKey || snap.keys.length !== selectedOrder.length || !snap.primary || selectedOrder.indexOf(snap.primary) === -1) return false;
      for (var j = 0; j < snap.keys.length; j++) {
        if (snap.keys.indexOf(snap.keys[j]) !== j || selectedOrder.indexOf(snap.keys[j]) === -1) return false;
      }
      primaryKey = snap.primary;
      return true;
    }
    selectedOrder.length = 0;
    for (var i = 0; i < snap.keys.length; i++) {
      selectedOrder.push(snap.keys[i]);
    }
    primaryKey = snap.primary;
    return true;
  }

  function isTopicControl(el) {
    if (!el) return false;
    if (el === topicPrimarySelect) return true;
    for (var i = 0; i < topicCatalog.length; i++) {
      if (topicCatalog[i].guideInput === el || topicCatalog[i].formInput === el) return true;
    }
    return false;
  }

  function restoreTopicsFromDom() {
    var restoredPrimary = topicPrimarySelect ? topicPrimarySelect.value : '';
    if (selectedOrder.length === 0) {
      for (var i = 0; i < topicCatalog.length; i++) {
        var item = topicCatalog[i];
        if ((item.guideInput && item.guideInput.checked) || (item.formInput && item.formInput.checked)) {
          selectedOrder.push(item.key);
        }
      }
    }
    if (selectedOrder.length === 1) {
      primaryKey = selectedOrder[0];
    } else if (selectedOrder.length >= 2 && (!primaryKey || selectedOrder.indexOf(primaryKey) === -1)) {
      primaryKey = (restoredPrimary && selectedOrder.indexOf(restoredPrimary) !== -1) ? restoredPrimary : '';
    }
  }

  function initTopics() {
    if (!topicsSection) return;
    if (formTopicsList) {
      while (formTopicsList.firstChild) {
        formTopicsList.removeChild(formTopicsList.firstChild);
      }
    }
    var guideChecks = topicsSection.querySelectorAll('input[type="checkbox"][data-topic]');
    for (var i = 0; i < guideChecks.length; i++) {
      (function (gInput) {
        var key = (gInput.getAttribute('data-topic') || '').trim();
        if (!key || topicByKey[key]) return;
        gInput.removeAttribute('name');
        var guideItem = typeof gInput.closest === 'function' ? gInput.closest('.topic-item') : gInput.parentNode;
        var nameNode = guideItem ? guideItem.querySelector('.topic-name') : null;
        var name = nameNode ? nameNode.textContent.trim() : key;
        var fInput = null;
        var formCell = null;
        if (formTopicsList) {
          formCell = document.createElement('label');
          formCell.className = 'form-topic-cell';
          fInput = document.createElement('input');
          fInput.type = 'checkbox';
          fInput.id = 'topic-form-' + key;
          fInput.setAttribute('data-topic', key);
          fInput.disabled = true;
          formCell.setAttribute('for', fInput.id);
          var fName = document.createElement('span');
          fName.className = 'form-topic-name';
          fName.textContent = name;
          formCell.appendChild(fInput);
          formCell.appendChild(fName);
          formTopicsList.appendChild(formCell);
          fInput.addEventListener('change', function () {
            toggleTopic(key, fInput.checked);
          });
        }
        var record = {
          key: key,
          name: name,
          guideInput: gInput,
          guideItem: guideItem,
          formInput: fInput,
          formCell: formCell
        };
        topicCatalog.push(record);
        topicByKey[key] = record;
        gInput.addEventListener('change', function () {
          toggleTopic(key, gInput.checked);
        });
      })(guideChecks[i]);
    }
    if (topicPrimarySelect) {
      var prevVal = topicPrimarySelect.value;
      topicPrimarySelect.removeAttribute('name');
      while (topicPrimarySelect.firstChild) {
        topicPrimarySelect.removeChild(topicPrimarySelect.firstChild);
      }
      var emptyOpt = document.createElement('option');
      emptyOpt.value = '';
      emptyOpt.textContent = '먼저 배울 일을 골라 주세요';
      topicPrimarySelect.appendChild(emptyOpt);
      for (var j = 0; j < topicCatalog.length; j++) {
        var pOpt = document.createElement('option');
        pOpt.value = topicCatalog[j].key;
        pOpt.textContent = topicCatalog[j].name;
        pOpt.disabled = true;
        pOpt.hidden = true;
        topicCatalog[j].primaryOption = pOpt;
        topicPrimarySelect.appendChild(pOpt);
      }
      if (prevVal && topicByKey[prevVal]) {
        topicPrimarySelect.value = prevVal;
      }
      topicPrimarySelect.addEventListener('change', function () {
        var val = topicPrimarySelect.value;
        if (val && selectedOrder.indexOf(val) !== -1) {
          pageReady = true;
          primaryKey = val;
        }
        syncTopicUI(getKstToday() >= OPEN_DATE);
      });
    }
    restoreTopicsFromDom();
    if (topicsApplyBtn) {
      topicsApplyBtn.addEventListener('click', openForm);
    }
  }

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
    // 뒤로 돌아왔을 때 브라우저가 적던 지역을 되살리도록, 화면이 다 뜨기 전에는 지역 칸을 잠그거나 비우지 않는다
    var isOpen = getKstToday() >= OPEN_DATE;
    areaInput.disabled = pageReady ? !(isVisit && isOpen) : !isOpen;
    if (!isVisit && pageReady) {
      areaInput.value = '';
      areaInput.removeAttribute('aria-invalid');
    }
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
    submitBtn.textContent = '맞춤 출강 신청 보내기';
    submitBtn.disabled = false;
  }

  function syncFormUI(isOpen) {
    dayInput.disabled = !isOpen;
    peopleInput.disabled = !isOpen;
    modeSelect.disabled = !isOpen;
    syncModeArea();
    taskSelect.disabled = !isOpen;
    taskCustom.disabled = !isOpen;
    emailInput.disabled = !isOpen;
    consentCheck.disabled = !isOpen;
    if (pickCustom) { pickCustom.hidden = !isOpen; pickCustom.disabled = !isOpen || isSubmitting; }

    syncTopicUI(isOpen);
    updateSubmitButtonState();
  }

  function openForm() {
    if (syncTimeState(false) < OPEN_DATE || isSubmitting) return;
    form.scrollIntoView({ block: 'start' });
    activeTitle.focus({ preventScroll: true });
  }

  function syncTimeState(force) {
    if (!pageReady) restoreTopicsFromDom();
    var today = getKstToday();
    if (!force && today === lastToday) {
      return today;
    }
    lastToday = today;

    var isOpen = today >= OPEN_DATE;
    var tomorrow = getTomorrow(today);
    dayInput.min = tomorrow;
    dayInput.removeAttribute('max');

    if (!isOpen) {
      preopenBox.hidden = false;
      form.hidden = true;
      gate.disabled = true;
      submitBtn.disabled = true;
      openStatus.textContent = '한국 시간 2027년 2월 1일 0시부터 맞춤 출강을 신청할 수 있습니다.';
    } else {
      preopenBox.hidden = true;
      form.hidden = false;
      gate.disabled = false;
      openStatus.textContent = '지금 신청을 받고 있습니다. 담당자 회신으로 확정됩니다.';
    }

    var applySection = form.closest('section[aria-labelledby]') || form.closest('section');
    if (applySection) {
      applySection.setAttribute('aria-labelledby', isOpen ? 'active-title' : 'form-title');
    }
    if (customOpenNote) customOpenNote.textContent = isOpen ? '마감 없이 언제든 신청하실 수 있습니다.' : '2027년 2월 1일 0시부터 언제든 신청할 수 있습니다. 그 전에는 메일로 상의하실 수 있습니다.';
    if (jumpApply) jumpApply.hidden = !isOpen;
    if (seeCustom) seeCustom.classList.toggle('btn-solid', !isOpen);
    syncFormUI(isOpen);
    return today;
  }

  function resolveTask() {
    var selected = taskSelect.value;
    var customRaw = taskCustom.value;
    var customText = customRaw.trim();
    var hasTopics = selectedOrder.length > 0;
    if (selected === 'direct' && taskDirectAuto && !customRaw && hasTopics) {
      selected = '';
    }
    if (selected && selected !== 'direct') {
      if (customRaw.length > 0 && !customText) {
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
      if (customRaw.length > 0 && !customText) {
        return { error: '공백만 입력할 수 없습니다. 반복할 일을 구체적으로 적어 주세요.', target: taskCustom };
      }
      if (!customText) {
        return { error: '직접 입력란에 원하시는 실습 내용을 적어 주세요.', target: taskCustom };
      }
      if (customText.length > 80) {
        return { error: '직접 입력 과제는 80자 이내로 적어 주세요.', target: taskCustom };
      }
      return { value: customText };
    }

    if (customRaw.length > 0 && !customText) {
      return { error: '공백만 입력할 수 없습니다. 반복할 일을 구체적으로 적어 주세요.', target: taskCustom };
    }

    if (customText) {
      if (customText.length > 80) {
        return { error: '직접 입력 과제는 80자 이내로 적어 주세요.', target: taskCustom };
      }
      return { value: customText };
    }

    if (hasTopics) {
      return { value: '' };
    }

    return { error: '배우고 싶은 일이나 실습 과제를 하나 이상 고르거나, 원하시는 내용을 직접 적어 주세요.', target: taskSelect };
  }

  if (pickCustom) pickCustom.addEventListener('click', openForm);
  if (jumpApply) jumpApply.addEventListener('click', function () { window.setTimeout(function () { activeTitle.focus({ preventScroll: true }); }, 0); });

  modeSelect.addEventListener('change', function () {
    clearError();
    syncModeArea();
  });

  taskSelect.addEventListener('change', function () {
    clearError();
    taskDirectAuto = false;
    if (!taskCustom.value.trim() && taskSelect.value && taskSelect.value !== 'direct') {
      taskCustom.value = '';
    } else if (taskSelect.value === 'direct') {
      taskCustom.focus();
    }
    syncTaskRequirementUI();
  });

  taskCustom.addEventListener('input', function () {
    if (errorTarget === taskSelect && taskCustom.value.trim().length > 0) {
      clearError();
    }
    if (taskCustom.value.trim().length > 0 && !taskSelect.value) {
      if (selectedOrder.length === 0) {
        taskSelect.value = 'direct';
        taskDirectAuto = true;
      }
    } else if (!taskCustom.value.length && taskSelect.value === 'direct' && taskDirectAuto) {
      taskSelect.value = '';
      taskDirectAuto = false;
    }
    syncTaskRequirementUI();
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

    if (selectedOrder.length >= 2 && (!primaryKey || selectedOrder.indexOf(primaryKey) === -1)) {
      e.preventDefault();
      showError('가장 먼저 배우고 싶은 한 가지를 다시 선택해 주세요.', topicPrimarySelect);
      return;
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
    if (selectedOrder.length > 0) {
      var resolvedPrimary = selectedOrder.length === 1 ? selectedOrder[0] : primaryKey;
      var primaryMeta = topicByKey[resolvedPrimary];
      if (primaryMeta) {
        lines.push('먼저 배울 기능 ' + primaryMeta.name);
      }
      var restTopicNames = [];
      for (var r = 0; r < selectedOrder.length; r++) {
        if (selectedOrder[r] !== resolvedPrimary && topicByKey[selectedOrder[r]]) {
          restTopicNames.push(topicByKey[selectedOrder[r]].name);
        }
      }
      if (restTopicNames.length > 0) {
        lines.push('함께 배우고 싶은 기능 ' + restTopicNames.join(', '));
      }
    }
    if (customTask.value) {
      lines.push('실습 과제 ' + customTask.value);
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

    if (selectedOrder.length > 0) {
      saveTopicHistoryState();
    } else {
      clearTopicHistoryState();
    }

    isSubmitting = true;
    submitBtn.setAttribute('aria-busy', 'true');
    if (pickCustom) pickCustom.disabled = true;
    syncTopicUI(today >= OPEN_DATE);
    submitBtn.textContent = 'Google 접수 결과 화면으로 이동 중입니다…';
    window.setTimeout(function () {
      if (isSubmitting) submitBtn.disabled = true;
    }, 0); if (submitTimer) window.clearTimeout(submitTimer); submitTimer = window.setTimeout(function () { submitTimer = null; if (!isSubmitting) return; isSubmitting = false; clearTopicHistoryState(); submitBtn.removeAttribute('aria-busy'); syncTimeState(true); showError('15초가 지나도 결과 화면으로 이동하지 않아 전송 여부를 확인할 수 없습니다. 입력과 버튼을 복구했으니 다시 시도할 때 중복 제출에 주의해 주세요.'); if (!submitBtn.disabled) submitBtn.focus(); }, 15000);
  }); var onErrorTargetEdit = function (e) { if (!errorTarget || !e.target) return; if (e.target === errorTarget || (errorTarget.contains && errorTarget.contains(e.target))) clearError(); }; form.addEventListener('input', onErrorTargetEdit, true); form.addEventListener('change', onErrorTargetEdit, true);

  document.addEventListener('change', function (e) {
    if (pageReady && !isSubmitting && e && isTopicControl(e.target)) {
      clearTopicHistoryState();
    }
  }, true);

  window.addEventListener('pageshow', function (e) {
    if (submitTimer) { window.clearTimeout(submitTimer); submitTimer = null; } isSubmitting = false;
    restoreTopicsFromDom();
    if (isBackForwardPageshow(e) && getKstToday() >= OPEN_DATE && (selectedOrder.length === 0 || (selectedOrder.length > 1 && !primaryKey))) {
      restoreTopicsFromHistoryState();
    } else {
      clearTopicHistoryState();
    }
    pageReady = true;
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

  initTopics();
  syncTimeState(true);
})();
