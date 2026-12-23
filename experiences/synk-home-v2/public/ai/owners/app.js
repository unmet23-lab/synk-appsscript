(function () {
  'use strict';

  var OPEN_DATE = '2027-02-01';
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

  if (!form || !gate || !radioCustom || !radioFree || !submitBtn) {
    return;
  }

  // 무료 1회반 날짜는 화면의 #session 선택지 한곳에 둔다. 선택지가 없으면 날짜 미정이고, 날짜가 모두 지난 마감과는 다르다
  var FREE_SESSIONS = Array.prototype.filter.call(sessionSelect.options, function (opt) { return !!opt.value; })
    .map(function (opt) { return { date: opt.value, label: opt.textContent }; });
  var freeUndated = FREE_SESSIONS.length === 0;
  var LAST_SESSION = freeUndated ? '' : FREE_SESSIONS[FREE_SESSIONS.length - 1].date;
  var currentCourse = radioFree.checked && !freeUndated ? 'free' : 'custom';
  var lastToday = '';
  var isSubmitting = false, submitTimer = null;
  var allFreeExpired = false, freeBlocked = freeUndated;
  var topicCatalog = [];
  var topicByKey = Object.create(null);
  var selectedOrder = [];
  var primaryKey = '';
  var taskDirectAuto = false, pageReady = false;
  var pathFirstNote = document.getElementById('path-first-note'), pathFirstGo = document.getElementById('path-first-go');
  var preFree = document.getElementById('pre-free'), preFreeNote = document.getElementById('pre-free-note'), pathFirstText = pathFirstNote ? pathFirstNote.textContent : '';
  // 1기 사전 신청 마감은 단추의 data-close 값에 둔다. 비어 있으면 NaN이라 마감으로 보지 않는다
  var FIRST_CLOSE = Date.parse(pathFirstGo && pathFirstGo.getAttribute('data-close') || '');
  function syncFirstPath() {
    var closed = Date.now() >= FIRST_CLOSE;
    if (preFree) preFree.hidden = !freeUndated || closed;
    if (preFreeNote) preFreeNote.hidden = !freeUndated || closed;
    if (!pathFirstNote || !pathFirstGo) return;
    var note = pathFirstText;
    if (closed && allFreeExpired) note = '1기 무료 수업은 모두 마감했습니다. 맞춤 출강은 아래 신청서에서 받습니다.';
    else if (closed && freeUndated) note = '1기 사전 모집은 마감했습니다.';
    else if (closed && form.hidden) note = '1기 사전 모집은 마감했습니다. 남은 무료 1회반 자리는 2027년 2월 1일부터 아래에서 받습니다.';
    else if (closed) note = '1기 사전 모집은 마감했습니다. 무료 1회반 빈자리는 아래 신청서에서 받습니다.';
    pathFirstNote.textContent = note;
    pathFirstGo.firstChild.nodeValue = closed ? '1기 안내 보기 ' : '1기 사전 신청 ';
  }

  function endCopula(word) {
    return word ? word + '입니다' : '';
  }

  function syncTaskRequirementUI() {
    var isCustom = currentCourse === 'custom';
    var explicitDirect = isCustom && taskSelect.value === 'direct' && !taskDirectAuto;
    taskCustom.setAttribute('aria-required', explicitDirect ? 'true' : 'false');
    if (taskLabel) {
      if (isCustom) {
        taskLabel.textContent = selectedOrder.length > 0 ? '실습 과제 (선택)' : '실습 과제 (배울 일을 고르지 않으면 필수)';
      } else {
        taskLabel.textContent = '실습 과제 (필수)';
      }
    }
  }

  function syncTopicUI(isOpen) {
    var isCustom = currentCourse === 'custom';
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
        var formDisabled = !isOpen || !isCustom || isSubmitting;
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
      topicPrimarySelect.disabled = !isOpen || !isCustom || isSubmitting || !canPickPrimary;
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
      } else if (!isCustom) {
        if (count === 0) {
          topicsSummary.textContent = '무료 1회반은 지원사업 공고 고르기 한 가지만 실습합니다. 고르신 일은 맞춤 출강에서 배우실 수 있고, 지금 신청서에는 담기지 않습니다.';
        } else {
          topicsSummary.textContent = (primaryName ? count + '개를 골라 두셨습니다(먼저 배울 일 ' + primaryName + '). ' : count + '개를 골라 두셨습니다. ') + '무료 1회반은 지원사업 공고 고르기 한 가지만 실습하므로 고르신 일은 지금 신청서에 담기지 않습니다.';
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
    if (currentCourse !== 'custom' || selectedOrder.length < 1 || selectedOrder.length > topicCatalog.length) {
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

  function isTopicOrCourseControl(el) {
    if (!el) return false;
    if (el === topicPrimarySelect || el === radioFree || el === radioCustom) return true;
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
      topicsApplyBtn.addEventListener('click', function () {
        selectCourse('custom', true);
      });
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
    radioCustom.disabled = !isOpen || isSubmitting; radioCustom.checked = isCustom; radioCustom.tabIndex = (isCustom || freeBlocked) ? 0 : -1;
    radioFree.disabled = !isOpen || freeBlocked || isSubmitting; radioFree.checked = !isCustom; radioFree.tabIndex = (!isCustom && !freeBlocked) ? 0 : -1;
    tabCustom.classList.toggle('is-checked', isCustom);
    tabFree.classList.toggle('is-checked', !isCustom); tabFree.classList.toggle('is-disabled', !isOpen || freeBlocked); if (tabFreeLabel) tabFreeLabel.textContent = allFreeExpired ? '1기 무료 1회반 (마감)' : freeUndated ? '1기 무료 1회반 (날짜 미정)' : '1기 무료 1회반 (1회)';

    customPanel.hidden = !isCustom;
    freePanel.hidden = isCustom;

    dayInput.disabled = !isOpen || !isCustom;
    peopleInput.disabled = !isOpen || !isCustom;
    modeSelect.disabled = !isOpen || !isCustom;
    syncModeArea();

    sessionSelect.disabled = !isOpen || isCustom || freeBlocked;
    followCheck.disabled = !isOpen || isCustom || freeBlocked;
    var sharedTasks = document.querySelectorAll('.shared-task');
    for (var i = 0; i < sharedTasks.length; i++) {
      sharedTasks[i].hidden = !isCustom;
    }
    taskSelect.disabled = !isOpen || !isCustom;
    taskCustom.disabled = !isOpen || !isCustom; taskCustom.setAttribute('aria-required', isCustom && taskSelect.value === 'direct' && !taskDirectAuto ? 'true' : 'false'); emailInput.disabled = !isOpen; consentCheck.disabled = !isOpen;
    if (!isCustom) {
      taskSelect.removeAttribute('aria-invalid');
      taskCustom.removeAttribute('aria-invalid');
    }

    if (isCustom) {
      activeTitle.textContent = '맞춤 출강을 신청합니다';
      activeDesc.textContent = '배울 일을 고르고 희망일을 적어 주세요. 범위와 비용은 회신으로 정합니다.';
      taskLabel.textContent = selectedOrder.length > 0 ? '실습 과제 (선택)' : '실습 과제 (배울 일을 고르지 않으면 필수)';
    } else {
      activeTitle.textContent = '1기 무료 1회반을 신청합니다';
      activeDesc.textContent = '지원사업 공고 고르기를 3시간 실습합니다. 사전 신청하신 분을 먼저 배정하고 남은 자리만 회신으로 안내합니다.';
      taskLabel.textContent = '실습 과제 (필수)';
    }

    cardCustom.classList.remove('is-selectable'); cardCustom.removeAttribute('role'); cardCustom.removeAttribute('tabindex');
    cardFree.classList.remove('is-selectable'); cardFree.removeAttribute('role'); cardFree.removeAttribute('tabindex'); cardFree.classList.toggle('is-closed', allFreeExpired);
    cardCustom.classList.toggle('is-active', isOpen && isCustom);
    cardFree.classList.toggle('is-active', isOpen && !isCustom);
    flagCustom.hidden = !(isOpen && isCustom);
    flagFree.hidden = !(isOpen && !isCustom); if (closedFree) closedFree.hidden = !allFreeExpired;

    if (pickCustom) { pickCustom.hidden = !isOpen; pickCustom.disabled = !isOpen || isSubmitting; }
      if (pickFree) { pickFree.hidden = !isOpen || freeBlocked; pickFree.disabled = !isOpen || freeBlocked || isSubmitting; }

    syncTopicUI(isOpen);
    updateSubmitButtonState();
  }

  function selectCourse(nextCourse, revealForm) {
    var today = syncTimeState(false);
    if (today < OPEN_DATE || isSubmitting) return;
    if (nextCourse !== 'custom' && nextCourse !== 'free') return; if (nextCourse === 'free' && freeBlocked) { syncCourseUI(true); return; }
    if (currentCourse === nextCourse) {
      syncCourseUI(true);
      if (revealForm) { form.scrollIntoView({ block: 'start' }); (nextCourse === 'free' ? radioFree : radioCustom).focus({ preventScroll: true }); } return;
    }
    currentCourse = nextCourse;
    clearError();
    resetCourseFields(nextCourse);
    clearTopicHistoryState();
    syncCourseUI(true); if (revealForm) { form.scrollIntoView({ block: 'start' }); (nextCourse === 'free' ? radioFree : radioCustom).focus({ preventScroll: true }); }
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

    allFreeExpired = !freeUndated && availableCount === 0;
    freeBlocked = freeUndated || allFreeExpired;
    freeClosedNotice.hidden = !allFreeExpired; if (!freeUndated && opts.length > 0 && !opts[0].value) opts[0].textContent = allFreeExpired ? '모든 실습 회차가 마감되었습니다' : '남은 실습일 중 하루를 선택해 주세요';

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
      openStatus.textContent = freeUndated
        ? '한국 시간 2027년 2월 1일 0시부터 맞춤 출강을 신청할 수 있습니다.'
        : '한국 시간 2027년 2월 1일 0시부터 맞춤 출강과 남은 무료 1회반 자리를 신청할 수 있습니다.';
    } else {
      preopenBox.hidden = true;
      form.hidden = false;
      gate.disabled = false;
      openStatus.textContent = allFreeExpired
        ? '1기 무료 1회반은 마감했고, 맞춤 출강은 계속 신청하실 수 있습니다.'
        : '지금 신청을 받고 있습니다. 담당자 회신으로 확정됩니다.';
    }

    var applySection = form.closest('section[aria-labelledby]') || form.closest('section');
    if (applySection) {
      applySection.setAttribute('aria-labelledby', isOpen ? 'active-title' : 'form-title');
    }
    if (customOpenNote) customOpenNote.textContent = isOpen ? '마감 없이 언제든 신청하실 수 있습니다.' : '2027년 2월 1일 0시부터 언제든 신청할 수 있습니다. 그 전에는 메일로 상의하실 수 있습니다.';
    syncFirstPath();
    if (jumpApply) jumpApply.hidden = !isOpen; syncCourseUI(isOpen);
    return today;
  }

  function resolveTask() {
    var selected = taskSelect.value;
    var customRaw = taskCustom.value;
    var customText = customRaw.trim();
    var hasTopics = selectedOrder.length > 0;
    if (currentCourse === 'free') {
      return { value: '주간 지원사업 공고 마감과 자격 선별' };
    }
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
    syncTimeState(false); if (freeBlocked) { e.preventDefault(); syncCourseUI(getKstToday() >= OPEN_DATE); return; } selectCourse('free');
  }); if (tabFree) tabFree.addEventListener('click', function (e) { syncTimeState(false); if (freeBlocked) { e.preventDefault(); syncCourseUI(getKstToday() >= OPEN_DATE); } });

  function handleRadioKey(e) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault(); var today = syncTimeState(false); if (isSubmitting || today < OPEN_DATE) return;
      if (currentCourse === 'custom') {
        if (freeBlocked) return; selectCourse('free');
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
  if (jumpApply) jumpApply.addEventListener('click', function () { window.setTimeout(function () { (currentCourse === 'free' && !freeBlocked ? radioFree : radioCustom).focus({ preventScroll: true }); }, 0); });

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
    } else if (currentCourse === 'free') {
      if (allFreeExpired) {
        e.preventDefault();
        showError('1기 무료 1회반 일정이 모두 마감되었습니다. 다른 수업으로 자동 전송되지 않으니 맞춤 출강을 원하시면 직접 선택해 주세요.', radioCustom);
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

    if (currentCourse === 'custom' && selectedOrder.length > 0) {
      saveTopicHistoryState();
    } else {
      clearTopicHistoryState();
    }

    isSubmitting = true;
    submitBtn.setAttribute('aria-busy', 'true');
    if (pickCustom) pickCustom.disabled = true;
    if (pickFree) pickFree.disabled = true;
    syncTopicUI(today >= OPEN_DATE);
    submitBtn.textContent = 'Google 접수 결과 화면으로 이동 중입니다…';
    window.setTimeout(function () {
      if (isSubmitting) { submitBtn.disabled = true; radioCustom.disabled = true; radioFree.disabled = true; }
    }, 0); if (submitTimer) window.clearTimeout(submitTimer); submitTimer = window.setTimeout(function () { submitTimer = null; if (!isSubmitting) return; isSubmitting = false; clearTopicHistoryState(); submitBtn.removeAttribute('aria-busy'); syncTimeState(true); showError('15초가 지나도 결과 화면으로 이동하지 않아 전송 여부를 확인할 수 없습니다. 입력과 버튼을 복구했으니 다시 시도할 때 중복 제출에 주의해 주세요.'); if (!submitBtn.disabled) submitBtn.focus(); }, 15000);
  }); var onErrorTargetEdit = function (e) { if (!errorTarget || !e.target) return; if (e.target === errorTarget || (errorTarget.contains && errorTarget.contains(e.target)) || (errorTarget.type === 'radio' && e.target.type === 'radio' && errorTarget.name && e.target.name === errorTarget.name)) clearError(); }; form.addEventListener('input', onErrorTargetEdit, true); form.addEventListener('change', onErrorTargetEdit, true);

  document.addEventListener('change', function (e) {
    if (pageReady && !isSubmitting && e && isTopicOrCourseControl(e.target)) {
      clearTopicHistoryState();
    }
  }, true);

  window.addEventListener('pageshow', function (e) {
    if (submitTimer) { window.clearTimeout(submitTimer); submitTimer = null; } isSubmitting = false; if (radioFree.checked !== radioCustom.checked) { var restoredCourse = radioFree.checked ? 'free' : 'custom'; if (restoredCourse === 'custom' || getKstToday() < LAST_SESSION) currentCourse = restoredCourse; }
    restoreTopicsFromDom();
    if (isBackForwardPageshow(e) && currentCourse === 'custom' && getKstToday() >= OPEN_DATE && (selectedOrder.length === 0 || (selectedOrder.length > 1 && !primaryKey))) {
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
