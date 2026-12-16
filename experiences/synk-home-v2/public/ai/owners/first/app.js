(function () {
  "use strict";

  var DEADLINE_INSTRUCTOR = Date.parse("2026-12-27T18:00:00+09:00");
  var DEADLINE_OWNER = Date.parse("2026-12-30T18:00:00+09:00");
  var FIXED_TYPE = "SHIFT · 학교·기업·기관 AI 강의";
  var FIXED_CONSENT = "위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.";
  var ALLOWED_NAMES = {
    "emailAddress": true,
    "entry.1425474537": true,
    "entry.1000387687": true,
    "entry.1372278933": true
  };

  var COURSE_SUMMARIES = {
    owner3: "1월 19일과 26일은 필수 참석이고, 세 번째 수업 가능일을 지금 함께 고릅니다. 노트북과 본인 AI 계정이 필요합니다.",
    owner1: "2월 23일, 3월 2일, 9일, 16일 가운데 가능한 날을 모두 고르시면 하루로 배정합니다. 처음 참여하는 1인 사장님만 신청할 수 있습니다.",
    instructor: "무료 10분 시범 수업으로 4명을 선발하는 유료 과정입니다. 1월 12일 첫 수업은 필수이며, 수료 뒤 채용이나 강의 배정, 자격은 보장하지 않습니다."
  };

  var SOURCE_HINT = "접속한 링크에 따라 이미 선택된 항목도 그대로 제출됩니다. 사실과 다르면 직접 바꾸거나 '선택하지 않음'으로 변경하시면 됩니다.";
  var VIA_SOURCES = {
    ig: "인스타그램",
    yt: "유튜브",
    group: "창업 모임",
    kakao: "카카오톡",
    agency: "기관 소개",
    friend: "지인 소개"
  };
  var READINESS_STEPS = [
    "자주 반복하는 업무 한 가지를 골라 입력부터 결과 저장까지 끝까지 작동하는 예시를 하나 완성해 보십시오.",
    "예전에 만든 도구를 오늘 다시 열어 새 입력값으로 한 번 실행하고 결과가 제대로 나오는지 확인해 보십시오.",
    "일부러 빠진 항목이나 틀린 형식을 넣어 오류를 만든 뒤 안내 문구를 읽고 스스로 고치는 연습을 해 보십시오.",
    "지인이나 가족 한 분께 10분 동안 기능을 설명하고 마지막 3분은 손을 뗀 채 상대가 직접 따라 하도록 안내해 보십시오."
  ];
  var SLOT_EXPIRED = "선택하신 시범 수업 시간이 이미 지났습니다. 지난 시간의 선택을 해제한 뒤 다시 제출해 주십시오.";
  var SLOT_PAST_PICK = "이미 지난 시간은 선택할 수 없으니 다른 시간을 선택해 주십시오.";
  var SLOT_DAYS = ["22", "23", "28", "29"];
  var SLOT_TIMES = [
    ["1900", "19:00", "오후 7시"],
    ["1920", "19:20", "오후 7시 20분"],
    ["1940", "19:40", "오후 7시 40분"],
    ["2000", "20:00", "오후 8시"]
  ];
  var DEMO_SLOTS = [];
  for (var sd = 0; sd < SLOT_DAYS.length; sd++) {
    for (var st = 0; st < SLOT_TIMES.length; st++) {
      DEMO_SLOTS.push({
        id: "slot-" + SLOT_DAYS[sd] + "-" + SLOT_TIMES[st][0],
        value: SLOT_DAYS[sd] + "-" + SLOT_TIMES[st][0],
        at: Date.parse("2026-12-" + SLOT_DAYS[sd] + "T" + SLOT_TIMES[st][1] + ":00+09:00"),
        text: SLOT_TIMES[st][2]
      });
    }
  }

  var applyWrap = document.getElementById("apply-wrap");
  var allClosedBox = document.getElementById("all-closed-box");
  var deadlineNotice = document.getElementById("deadline-notice");
  var form = document.getElementById("apply");
  var entryType = document.getElementById("entry-type");
  var entryBody = document.getElementById("entry-body");
  var emailInput = document.getElementById("email");
  var waitlistInput = document.getElementById("waitlist");
  var cleanCheckInput = document.getElementById("clean-check");
  var consentInput = document.getElementById("consent");
  var recheckNotice = document.getElementById("recheck-notice");
  var submitBtn = document.getElementById("submit-btn");
  var formError = document.getElementById("form-error");
  var summaryBox = document.getElementById("course-summary");
  var labelPickInstructor = document.getElementById("pick-instructor-meta") || document.getElementById("label-pick-instructor");
  var o3AltOnly = document.getElementById("o3-alt-only");
  var delayHint = document.getElementById("delay-hint");
  var sourcePick = document.getElementById("source-pick");
  var sourceHintEl = document.getElementById("source-hint");
  var preBox = document.getElementById("readiness");
  var preBtn = document.getElementById("preflight");
  var preResult = document.getElementById("pre-result");

  var radios = {
    owner3: document.getElementById("pick-owner3"),
    owner1: document.getElementById("pick-owner1"),
    instructor: document.getElementById("pick-instructor")
  };

  var panels = {
    owner3: document.getElementById("panel-owner3"),
    owner1: document.getElementById("panel-owner1"),
    instructor: document.getElementById("panel-instructor")
  };

  var details = {
    owner3: document.getElementById("detail-owner3"),
    owner1: document.getElementById("detail-owner1"),
    instructor: document.getElementById("detail-instructor")
  };

  if (!form || !applyWrap || !allClosedBox || !submitBtn) {
    return;
  }

  var submitting = false;
  var fallbackTimer = null;
  var interacted = false;
  var currentCourse = "owner3";

  function markInteracted(e) {
    if (e && e.target && e.target.closest && e.target.closest("#readiness")) {
      return;
    }
    interacted = true;
  }

  function getSelectedCourse() {
    if (radios.instructor && radios.instructor.checked) {
      return "instructor";
    }
    if (radios.owner1 && radios.owner1.checked) {
      return "owner1";
    }
    return "owner3";
  }

  function sanitizeLine(val, maxLen) {
    var cleaned = String(val || "").replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim();
    if (maxLen && cleaned.length > maxLen) {
      cleaned = cleaned.slice(0, maxLen).trim();
    }
    return cleaned;
  }

  function matchesPhoneOnly(str) {
    if (/\+82[-. ]?(?:\(0\)|0)?(?:1[016789]|2|[3-6][1-5]|70|80|50\d?)(?:\)\s*|[-. ])?\d{3,4}[-. ]?\d{4}(?:\D|$)/.test(str)) {
      return true;
    }
    if (/(?:^|\D)01[016789](?:\)\s*|[-. ])?\d{3,4}[-. ]?\d{4}(?:\D|$)/.test(str)) {
      return true;
    }
    if (/(?:^|\D)0(?:2|[3-6][1-5]|70|80|50\d?)(?:\)\s*|[-. ])?\d{3,4}[-. ]?\d{4}(?:\D|$)/.test(str)) {
      return true;
    }
    if (/(?:^|\D)(?:15(?:22|33|44|66|77|88|99)|16(?:00|44|60|61|66|68|70|88)|18(?:00|11|33|55|77|99))[-. ]\d{4}(?:\D|$)/.test(str)) {
      return true;
    }
    return false;
  }

  function hasPhonePattern(text) {
    var raw = String(text || "");
    if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(raw)) {
      return true;
    }
    if (matchesPhoneOnly(raw)) {
      return true;
    }
    var normalized = raw
      .replace(/\(\s*\+82\s*\)/g, "+82")
      .replace(/\+[ \t\u00a0]+82(?=[ \t\u00a0().\-\u2013\u2014\u22120-9])/g, "+82")
      .replace(/\+82[ \t\u00a0.\-\u2013\u2014\u2212]*\(\s*0\s*\)[ \t\u00a0.\-\u2013\u2014\u2212]*/g, "+82 0")
      .replace(/\+82[ \t\u00a0.\-\u2013\u2014\u2212]+0[ \t\u00a0.\-\u2013\u2014\u2212]+(?=[1-8])/g, "+82 0")
      .replace(/(^|\D)\(\s*0\s*\)[ \t\u00a0.\-\u2013\u2014\u2212]*(?=[1-8])/g, function (m, p1) {
        return p1 + "0";
      })
      .replace(/[ \t\u00a0().\-\u2013\u2014\u2212]+/g, " ");
    return matchesPhoneOnly(normalized);
  }

  function isValidEmail(val, inputEl) {
    if (!val || val.length > 254 || /\s/.test(val) || val.indexOf("..") !== -1) {
      return false;
    }
    if (inputEl && inputEl.validity && (inputEl.validity.typeMismatch || inputEl.validity.valueMissing)) {
      return false;
    }
    if (inputEl && typeof inputEl.checkValidity === "function" && !inputEl.checkValidity()) {
      return false;
    }
    var parts = val.split("@");
    if (parts.length !== 2) {
      return false;
    }
    var local = parts[0];
    var domain = parts[1];
    if (!local || local.length > 64 || !domain || domain.length > 253) {
      return false;
    }
    if (local.charAt(0) === "." || local.charAt(local.length - 1) === "." || !/^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+$/.test(local)) {
      return false;
    }
    var labels = domain.split(".");
    if (labels.length < 2) {
      return false;
    }
    for (var i = 0; i < labels.length; i++) {
      var lb = labels[i];
      if (!lb || lb.length > 63 || !/^[A-Za-z0-9-]+$/.test(lb) || lb.charAt(0) === "-" || lb.charAt(lb.length - 1) === "-") {
        return false;
      }
    }
    var tld = labels[labels.length - 1];
    return /^(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{2,59})$/.test(tld);
  }

  function setFieldError(control, errId, msg) {
    var errEl = document.getElementById(errId);
    if (errEl) {
      if (msg) {
        errEl.textContent = msg;
        errEl.hidden = false;
      } else {
        errEl.textContent = "";
        errEl.hidden = true;
      }
    }
    if (control && control.tagName !== "FIELDSET") {
      if (msg) {
        control.setAttribute("aria-invalid", "true");
      } else {
        control.removeAttribute("aria-invalid");
      }
    }
  }

  function clearAllErrors() {
    formError.hidden = true;
    formError.textContent = "";
    var errs = form.querySelectorAll(".field-err");
    for (var i = 0; i < errs.length; i++) {
      errs[i].textContent = "";
      errs[i].hidden = true;
    }
    var invalids = form.querySelectorAll("[aria-invalid]");
    for (var j = 0; j < invalids.length; j++) {
      invalids[j].removeAttribute("aria-invalid");
    }
  }

  function updateO3AltNotice() {
    var d209 = document.getElementById("o3-d209").checked;
    var d210 = document.getElementById("o3-d210").checked;
    var d216 = document.getElementById("o3-d216").checked;
    if (o3AltOnly) {
      o3AltOnly.hidden = !(d210 && !d209 && !d216);
    }
  }

  function parseVia(search) {
    try {
      var list = new URLSearchParams(search || "").getAll("via");
      if (list.length === 1 && Object.prototype.hasOwnProperty.call(VIA_SOURCES, list[0])) {
        return VIA_SOURCES[list[0]];
      }
    } catch (err) {}
    return "";
  }

  function applyLinkedSource() {
    if (!sourcePick) {
      return;
    }
    var picked = parseVia(window.location.search);
    var found = false;
    if (picked) {
      for (var i = 0; i < sourcePick.options.length; i++) {
        if (sourcePick.options[i].value === picked) {
          found = true;
          break;
        }
      }
    }
    if (found) {
      sourcePick.value = picked;
    }
    if (sourceHintEl) {
      sourceHintEl.textContent = found ? SOURCE_HINT : "";
      sourceHintEl.hidden = !found;
    }
  }

  function clearPreResult() {
    if (!preResult) {
      return;
    }
    while (preResult.firstChild) {
      preResult.removeChild(preResult.firstChild);
    }
  }

  function resetReadiness() {
    for (var i = 1; i <= READINESS_STEPS.length; i++) {
      var el = document.getElementById("pre-" + i);
      if (el) {
        el.checked = false;
      }
    }
    if (preBox) {
      preBox.open = false;
    }
    clearPreResult();
  }

  function showPreResult() {
    if (!preResult) {
      return;
    }
    clearPreResult();
    var missing = [];
    for (var i = 1; i <= READINESS_STEPS.length; i++) {
      var el = document.getElementById("pre-" + i);
      if (!el || !el.checked) {
        missing.push(i);
      }
    }
    var head = document.createElement("p");
    head.textContent = missing.length === 0 ? "네 항목 모두 체크하셨습니다. 시범 수업에서도 지금 하고 계신 일을 그대로 보여 주시면 됩니다." : "아직 체크하지 않은 항목이 " + missing.length + "개 있습니다. 항목마다 해 볼 만한 연습을 적어 두었습니다.";
    preResult.appendChild(head);
    if (missing.length > 0) {
      var list = document.createElement("ul");
      for (var m = 0; m < missing.length; m++) {
        var item = document.createElement("li");
        var label = document.querySelector('label[for="pre-' + missing[m] + '"]');
        if (label) {
          var q = document.createElement("strong");
          q.textContent = label.textContent;
          item.appendChild(q);
          item.appendChild(document.createElement("br"));
        }
        item.appendChild(document.createTextNode(READINESS_STEPS[missing[m] - 1]));
        list.appendChild(item);
      }
      preResult.appendChild(list);
    }
    var note = document.createElement("p");
    note.textContent = "이 결과는 지금 보고 계신 화면에만 표시됩니다. 신청서에 담기지 않고 어디에도 전송되지 않으며 지원 자격과도 관계없습니다.";
    preResult.appendChild(note);
  }

  function findDemoSlot(id) {
    for (var i = 0; i < DEMO_SLOTS.length; i++) {
      if (DEMO_SLOTS[i].id === id) {
        return DEMO_SLOTS[i];
      }
    }
    return null;
  }

  function isPastUncheckedSlot(el) {
    var slot = el && el.id ? findDemoSlot(el.id) : null;
    return !!slot && Date.now() >= slot.at && !el.checked;
  }

  function nextFrame(fn) {
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(fn);
    } else {
      setTimeout(fn, 16);
    }
  }

  function refreshSlots(instClosed) {
    var now = Date.now();
    var active = !instClosed && getSelectedCourse() === "instructor" && !!panels.instructor && !panels.instructor.hidden;
    var expiredFirst = null;
    for (var i = 0; i < DEMO_SLOTS.length; i++) {
      var slot = DEMO_SLOTS[i];
      var el = document.getElementById(slot.id);
      if (!el) {
        continue;
      }
      var past = now >= slot.at;
      if (!active) {
        el.checked = false;
        el.disabled = true;
        el.removeAttribute("aria-invalid");
      } else if (past && el.checked) {
        el.disabled = false;
        el.setAttribute("aria-invalid", "true");
        if (!expiredFirst) {
          expiredFirst = el;
        }
      } else {
        el.removeAttribute("aria-invalid");
        el.disabled = past && el !== document.activeElement;
      }
      var label = document.querySelector('label[for="' + slot.id + '"]');
      var labelText = slot.text + (past ? " (지난 시간)" : "");
      if (label && label.textContent !== labelText) {
        label.textContent = labelText;
      }
    }
    var errEl = document.getElementById("err-slots");
    if (expiredFirst) {
      setFieldError(null, "err-slots", SLOT_EXPIRED);
    } else if (errEl && errEl.textContent === SLOT_EXPIRED) {
      setFieldError(null, "err-slots", "");
      if (formError && !formError.hidden && formError.textContent.indexOf(SLOT_EXPIRED) !== -1) {
        formError.textContent = "";
        formError.hidden = true;
      }
    }
    return expiredFirst;
  }

  function collectDemoSlots(errors) {
    var now = Date.now();
    var picked = [];
    var pastEl = null;
    for (var i = 0; i < DEMO_SLOTS.length; i++) {
      var el = document.getElementById(DEMO_SLOTS[i].id);
      if (!el || !el.checked) {
        continue;
      }
      if (now >= DEMO_SLOTS[i].at) {
        el.disabled = false;
        el.setAttribute("aria-invalid", "true");
        if (!pastEl) {
          pastEl = el;
        }
      } else {
        picked.push(DEMO_SLOTS[i].value);
      }
    }
    if (pastEl) {
      setFieldError(null, "err-slots", SLOT_EXPIRED);
      errors.push({ el: pastEl, msg: SLOT_EXPIRED });
    } else {
      setFieldError(null, "err-slots", "");
    }
    return { picked: picked };
  }

  function syncCourseUI() {
    var selected = getSelectedCourse();
    currentCourse = selected;
    var keys = ["owner3", "owner1", "instructor"];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var active = k === selected;
      if (panels[k]) {
        panels[k].hidden = !active;
        var controls = panels[k].querySelectorAll("input, select, textarea");
        for (var c = 0; c < controls.length; c++) {
          controls[c].disabled = !active || isPastUncheckedSlot(controls[c]);
        }
      }
      if (details[k]) {
        details[k].hidden = false;
      }
    }
    if (summaryBox && COURSE_SUMMARIES[selected]) {
      summaryBox.textContent = COURSE_SUMMARIES[selected];
    }
    clearAllErrors();
    checkDeadlines(false);
  }

  function resetChecksOnCourseChange() {
    if (waitlistInput) {
      waitlistInput.checked = false;
    }
    if (cleanCheckInput) {
      cleanCheckInput.checked = false;
    }
    if (consentInput) {
      consentInput.checked = false;
    }
    if (recheckNotice) {
      recheckNotice.textContent = "신청 과정을 변경하여 대기 안내, 개인정보 제외 확인, 수집·이용 동의 체크를 해제했습니다. 선택한 과정 기준으로 다시 확인해 주십시오.";
      recheckNotice.hidden = false;
    }
  }

  function resetSubmitLock() {
    submitting = false;
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    restoreRadioNames();
    submitBtn.removeAttribute("aria-busy");
    if (delayHint) {
      delayHint.hidden = true;
      delayHint.textContent = "";
    }
    submitBtn.textContent = "사전 신청서 제출하기";
  }

  // 위쪽 과정 판과 체험 맨 아래의 신청 링크도 신청서와 같은 때에 마감을 알린다. 마감한 과정의 링크는 글로 바꾼다
  function refreshBoard(instClosed, ownerClosed) {
    var links = document.querySelectorAll(".course-board a.cb-go, .trial-links a[href*='course=']");
    for (var i = 0; i < links.length; i += 1) {
      var course = parseCourse(links[i].search);
      if (course === "instructor" ? instClosed : ownerClosed) {
        var inBoard = links[i].classList.contains("cb-go");
        var ended = document.createElement(inBoard ? "p" : "span");
        ended.className = inBoard ? "cb-go is-closed" : "is-closed";
        ended.textContent = inBoard ? "모집을 마감했습니다" : { owner3: "무료 3회반 마감", owner1: "무료 1회반 마감", instructor: "강사 1기 마감" }[course];
        links[i].replaceWith(ended);
      }
    }
    if (!instClosed && !ownerClosed) {
      return;
    }
    var head1 = document.querySelector("#page-title .l1");
    var head2 = document.querySelector("#page-title .l2");
    var lead = document.querySelector(".hero .lead");
    if (head1 && head2 && lead) {
      if (instClosed && ownerClosed) {
        head1.textContent = "AI 강사 1기와 사장님 무료 실습";
        head2.textContent = "사전 모집을 마감했습니다.";
        lead.textContent = "신청하신 분께는 2027년 1월 5일에 개강 여부를 메일로 알려 드립니다.";
      } else if (instClosed) {
        head1.textContent = "가게 일을 AI로 줄이는";
        head2.textContent = "사장님 무료 실습을 모집합니다.";
      }
    }
  }

  function checkDeadlines(isSubmitAttempt) {
    var now = Date.now();
    var instClosed = now >= DEADLINE_INSTRUCTOR;
    var ownerClosed = now >= DEADLINE_OWNER;
    refreshSlots(instClosed);
    refreshBoard(instClosed, ownerClosed);

    if (instClosed && ownerClosed) {
      applyWrap.hidden = true;
      form.hidden = true;
      submitBtn.disabled = true;
      allClosedBox.hidden = false;
      return { allClosed: true, instClosed: true, ownerClosed: true };
    }

    allClosedBox.hidden = true;
    applyWrap.hidden = false;
    form.hidden = false;

    if (instClosed) {
      radios.instructor.disabled = true;
      if (labelPickInstructor) {
        labelPickInstructor.textContent = "12월 27일 오후 6시에 마감했습니다";
      }
      deadlineNotice.hidden = false;
      deadlineNotice.textContent = "강사 1기 사전 모집은 2026년 12월 27일 오후 6시(한국 시간)에 마감되었습니다. 현재 사장님 무료 3회반과 1회반만 신청하실 수 있습니다.";
    } else {
      radios.instructor.disabled = false;
      if (labelPickInstructor) {
        labelPickInstructor.textContent = "유료 132만 원, 4명, 12월 27일 일요일 오후 6시 마감";
      }
      deadlineNotice.hidden = true;
      deadlineNotice.textContent = "";
    }

    var selected = getSelectedCourse();
    var selectedClosed = (selected === "instructor" && instClosed) || (selected !== "instructor" && ownerClosed);

    if (selectedClosed) {
      submitBtn.disabled = true;
      if (isSubmitAttempt) {
        formError.textContent = "선택하신 과정은 사전 신청이 마감되었습니다. 아직 열려 있는 다른 과정을 선택해 주십시오.";
        formError.hidden = false;
        formError.focus();
      }
    } else if (!submitting) {
      submitBtn.disabled = false;
    }

    return { allClosed: false, instClosed: instClosed, ownerClosed: ownerClosed, selectedClosed: selectedClosed };
  }

  function validateText(id, errId, labelText, maxLen, errors) {
    var el = document.getElementById(id);
    var raw = String(el.value || "");
    var trimmed = sanitizeLine(raw, 0);
    if (!trimmed) {
      var msgEmpty = labelText + " 항목의 내용을 입력해 주십시오. 공백만으로는 제출할 수 없습니다.";
      setFieldError(el, errId, msgEmpty);
      errors.push({ el: el, msg: msgEmpty });
      return "";
    }
    if (trimmed.length > maxLen) {
      var msgLong = labelText + " 항목은 " + maxLen + "자 이내로 간결하게 적어 주십시오.";
      setFieldError(el, errId, msgLong);
      errors.push({ el: el, msg: msgLong });
      return "";
    }
    if (hasPhonePattern(trimmed)) {
      var msgPhone = labelText + " 항목에서 전화번호나 이메일 등 개인정보를 삭제해 주십시오.";
      setFieldError(el, errId, msgPhone);
      errors.push({ el: el, msg: msgPhone });
      return "";
    }
    setFieldError(el, errId, "");
    return trimmed;
  }

  function validateSelect(id, errId, msg, errors) {
    var el = document.getElementById(id);
    var val = sanitizeLine(el.value, 40);
    if (!val) {
      setFieldError(el, errId, msg);
      errors.push({ el: el, msg: msg });
      return "";
    }
    setFieldError(el, errId, "");
    return val;
  }

  function validateCheck(id, errId, msg, errors) {
    var el = document.getElementById(id);
    if (!el.checked) {
      setFieldError(el, errId, msg);
      errors.push({ el: el, msg: msg });
      return false;
    }
    setFieldError(el, errId, "");
    return true;
  }

  function collectCheckedDates(ids) {
    var list = [];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && el.checked) {
        list.push(el.value);
      }
    }
    return list;
  }

  function validateAndBuildBody(course) {
    var errors = [];
    var lines = [];
    var waitLine = document.getElementById("waitlist").checked ? "대기 희망" : "대기 미희망";
    var sourceVal = sanitizeLine(document.getElementById("source-pick").value, 40) || "미선택";

    if (course === "owner3") {
      var o3Biz = validateSelect("o3-biz", "err-o3-biz", "운영 중인 업종을 선택해 주십시오.", errors);
      var o3Dates = collectCheckedDates(["o3-d209", "o3-d210", "o3-d216"]);
      var o3FirstDate = document.getElementById("o3-d209");
      if (o3Dates.length === 0) {
        var msgO3D = "세 번째 수업 가능일을 하나 이상 선택해 주십시오.";
        setFieldError(null, "err-o3-dates", msgO3D);
        errors.push({ el: o3FirstDate, msg: msgO3D });
      } else {
        setFieldError(null, "err-o3-dates", "");
      }
      var o3Task = validateText("o3-task", "err-o3-task", "주마다 반복하는 업무", 160, errors);
      var o3Sched = validateSelect("o3-sched", "err-o3-sched", "AI 계정의 예약 실행 가능 여부를 선택해 주십시오.", errors);
      validateCheck("o3-reqdates", "err-o3-reqdates", "1월 19일과 1월 26일 필수 수업 참석 가능 여부를 확인해 주십시오.", errors);
      validateCheck("o3-confirm", "err-o3-confirm", "1인 사업자 자격과 준비물, 참관, 후속 회신 안내를 확인해 주십시오.", errors);

      lines.push("[사장님3회 사전 신청]");
      lines.push("가능일 " + o3Dates.join(","));
      lines.push("업종 " + o3Biz);
      lines.push(waitLine);
      lines.push("주간반복업무 " + o3Task);
      lines.push("계정예약기능 " + o3Sched);
      lines.push("신청경로 " + sourceVal);
      lines.push("필수일정확인 2027-01-19 및 2027-01-26 필수 참석 가능");
      lines.push("참여조건확인 1인 사업자 무료 실습 준비물 참관 및 7일 14일 회신 확인");
    } else if (course === "owner1") {
      var o1Biz = validateSelect("o1-biz", "err-o1-biz", "운영 중인 업종을 선택해 주십시오.", errors);
      var o1Dates = collectCheckedDates(["o1-d223", "o1-d302", "o1-d309", "o1-d316"]);
      var o1FirstDate = document.getElementById("o1-d223");
      if (o1Dates.length === 0) {
        var msgO1D = "참석 가능한 화요일을 하나 이상 선택해 주십시오.";
        setFieldError(null, "err-o1-dates", msgO1D);
        errors.push({ el: o1FirstDate, msg: msgO1D });
      } else {
        setFieldError(null, "err-o1-dates", "");
      }
      var o1Task = validateText("o1-task", "err-o1-task", "주마다 반복하는 업무", 160, errors);
      var o1Sched = validateSelect("o1-sched", "err-o1-sched", "AI 계정의 예약 실행 가능 여부를 선택해 주십시오.", errors);
      validateCheck("o1-confirm", "err-o1-confirm", "처음 참여하는 1인 사업자 자격과 준비물, 참관, 후속 회신 안내를 확인해 주십시오.", errors);

      lines.push("[사장님1회 사전 신청]");
      lines.push("가능일 " + o1Dates.join(","));
      lines.push("업종 " + o1Biz);
      lines.push(waitLine);
      lines.push("주간반복업무 " + o1Task);
      lines.push("계정예약기능 " + o1Sched);
      lines.push("신청경로 " + sourceVal);
      lines.push("참여조건확인 사장님 실습 최초 참여(처음 참여) 1인 사업자 무료 실습 준비물 참관 및 7일 14일 회신 확인");
    } else {
      var iTarget = validateText("inst-target", "err-inst-target", "가르칠 대상과 업무", 150, errors);
      var iResult = validateText("inst-result", "err-inst-result", "직접 자동화로 만든 결과", 150, errors);
      var iDates = validateText("inst-dates", "err-inst-dates", "최근 4주 두 날짜 자동 실행 내역", 180, errors);
      var iFix = validateText("inst-fix", "err-inst-fix", "자동화 오류 수정 사례", 180, errors);
      var iGuide = validateText("inst-guide", "err-inst-guide", "가상 예시와 학생 지도 및 결과물", 180, errors);
      var iFeb9 = validateSelect("inst-feb9", "err-inst-feb9", "2월 9일 참석 가능 여부를 선택해 주십시오.", errors);
      var iFeb10 = validateSelect("inst-feb10", "err-inst-feb10", "2월 10일 대체일 가능 여부를 선택해 주십시오.", errors);
      if (iFeb9 === "불가" && iFeb10 === "불가") {
        var feb9El = document.getElementById("inst-feb9");
        var feb10El = document.getElementById("inst-feb10");
        var msgFebBoth = "2월 9일과 2월 10일 대체일이 모두 불가하면 신청할 수 없습니다. 일정 조율이 필요하면 조율 필요를 선택해 주십시오.";
        if (feb9El) {
          feb9El.setAttribute("aria-invalid", "true");
        }
        setFieldError(feb10El, "err-inst-feb10", msgFebBoth);
        errors.push({ el: feb9El || feb10El, msg: msgFebBoth });
      }
      validateCheck("inst-confirm", "err-inst-confirm", "132만 원 수강료와 1월 12일 첫 수업 참석 필수, 12주 제안 일정, 채용 및 배정 미보장 조건을 확인해 주십시오.", errors);

      var demo = collectDemoSlots(errors);

      var instAvail = [];
      if (iFeb9 === "가능") {
        instAvail.push("2027-02-09");
      } else if (iFeb9 === "조율필요") {
        instAvail.push("2027-02-09(조율필요)");
      }
      if (iFeb10 === "가능") {
        instAvail.push("2027-02-10");
      } else if (iFeb10 === "조율필요") {
        instAvail.push("2027-02-10(조율필요)");
      }

      lines.push("[강사1기 사전 신청]");
      lines.push("가능일 " + instAvail.join(","));
      lines.push("업종 기타");
      lines.push(waitLine);
      lines.push("대상업무 " + iTarget);
      lines.push("직접만든결과 " + iResult);
      lines.push("최근4주자동실행 " + iDates);
      lines.push("오류수정사례 " + iFix);
      lines.push("학생지도와결과물 " + iGuide);
      lines.push("2월9일가능 " + iFeb9);
      lines.push("2월10일대체 " + iFeb10);
      if (demo.picked.length > 0) {
        lines.push("시연희망 " + demo.picked.join(","));
      }
      lines.push("신청경로 " + sourceVal);
      lines.push("필수일정확인 2027-01-12 첫 수업 참석 필수 확인");
      lines.push("과정조건확인 132만원 유료 과정 2027-01-12 첫 수업 참석 필수 및 12주 제안 일정 채용 배정 미보장 확인");
    }

    validateCheck("clean-check", "err-clean-check", "실명과 연락처, 고객 자료, 비밀값 제외 확인에 체크해 주십시오.", errors);
    lines.push("제외확인 실명 연락처 고객자료 비밀값 미기재 확인");

    var cleanEmail = sanitizeLine(emailInput.value, 0);
    emailInput.value = cleanEmail;
    if (!isValidEmail(cleanEmail, emailInput)) {
      var msgEmail = "회신받을 이메일 주소를 올바른 형식으로 입력해 주십시오.";
      setFieldError(emailInput, "err-email", msgEmail);
      errors.push({ el: emailInput, msg: msgEmail });
    } else {
      setFieldError(emailInput, "err-email", "");
    }

    validateCheck("consent", "err-consent", "개인정보 수집과 이용 안내를 읽고 동의에 직접 체크해 주십시오.", errors);

    return { errors: errors, body: lines.join("\n") };
  }

  function stripUnexpectedNames() {
    var named = form.querySelectorAll("[name]");
    for (var i = 0; i < named.length; i++) {
      var n = named[i].getAttribute("name");
      if (!ALLOWED_NAMES[n]) {
        named[i].removeAttribute("name");
      }
    }
  }

  var radioList = [radios.owner3, radios.owner1, radios.instructor];
  for (var r = 0; r < radioList.length; r++) {
    if (radioList[r]) {
      radioList[r].addEventListener("change", function () {
        var prevCourse = currentCourse;
        markInteracted();
        syncCourseUI();
        if (currentCourse !== prevCourse) {
          resetChecksOnCourseChange();
          resetReadiness();
        }
      });
    }
  }

  var o3DateIds = ["o3-d209", "o3-d210", "o3-d216"];
  for (var d = 0; d < o3DateIds.length; d++) {
    var cb = document.getElementById(o3DateIds[d]);
    if (cb) {
      cb.addEventListener("change", updateO3AltNotice);
    }
  }

  var instFeb9El = document.getElementById("inst-feb9");
  var instFeb10El = document.getElementById("inst-feb10");
  function clearFebBothErrorIfResolved() {
    if (!instFeb9El || !instFeb10El) {
      return;
    }
    if (!instFeb9El.value || !instFeb10El.value || (instFeb9El.value === "불가" && instFeb10El.value === "불가")) {
      return;
    }
    var msgFebBoth = "2월 9일과 2월 10일 대체일이 모두 불가하면 신청할 수 없습니다. 일정 조율이 필요하면 조율 필요를 선택해 주십시오.";
    var errFeb9 = document.getElementById("err-inst-feb9");
    var errFeb10 = document.getElementById("err-inst-feb10");
    var hasFebBothErr =
      (errFeb10 && errFeb10.textContent === msgFebBoth) ||
      (formError && !formError.hidden && formError.textContent.indexOf(msgFebBoth) !== -1) ||
      (instFeb9El.getAttribute("aria-invalid") === "true" && (!errFeb9 || !errFeb9.textContent));
    if (!hasFebBothErr) {
      return;
    }
    if (errFeb10 && errFeb10.textContent === msgFebBoth) {
      setFieldError(instFeb10El, "err-inst-feb10", "");
    } else if (!errFeb10 || !errFeb10.textContent) {
      instFeb10El.removeAttribute("aria-invalid");
    }
    if (!errFeb9 || !errFeb9.textContent) {
      instFeb9El.removeAttribute("aria-invalid");
    }
    if (formError && !formError.hidden && formError.textContent.indexOf(msgFebBoth) !== -1) {
      formError.textContent = "";
      formError.hidden = true;
    }
  }
  if (instFeb9El) {
    instFeb9El.addEventListener("change", clearFebBothErrorIfResolved);
  }
  if (instFeb10El) {
    instFeb10El.addEventListener("change", clearFebBothErrorIfResolved);
  }

  if (preBtn) {
    preBtn.addEventListener("click", showPreResult);
  }
  for (var pc = 1; pc <= READINESS_STEPS.length; pc++) {
    var preCheck = document.getElementById("pre-" + pc);
    if (preCheck) {
      preCheck.addEventListener("change", clearPreResult);
    }
  }

  var slotGroup = document.getElementById("demo-slots");
  if (slotGroup) {
    slotGroup.addEventListener("change", function (e) {
      var target = e.target;
      var slot = findDemoSlot(target && target.id);
      if (!slot) {
        return;
      }
      var pickedLate = target.checked && Date.now() >= slot.at;
      if (pickedLate) {
        target.checked = false;
      }
      refreshSlots(Date.now() >= DEADLINE_INSTRUCTOR);
      var errSlots = document.getElementById("err-slots");
      if (pickedLate) {
        setFieldError(null, "err-slots", SLOT_PAST_PICK);
      } else if (errSlots && errSlots.textContent === SLOT_PAST_PICK) {
        setFieldError(null, "err-slots", "");
      }
    });
    slotGroup.addEventListener("focusin", function () {
      refreshSlots(Date.now() >= DEADLINE_INSTRUCTOR);
    });
    slotGroup.addEventListener("focusout", function () {
      nextFrame(function () {
        refreshSlots(Date.now() >= DEADLINE_INSTRUCTOR);
      });
    });
  }

  applyWrap.addEventListener("input", markInteracted);
  applyWrap.addEventListener("change", markInteracted);

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) {
      checkDeadlines(false);
    }
  });

  window.addEventListener("focus", function () {
    checkDeadlines(false);
  });

  var initialRadioNames = [];
  var namedRadios = applyWrap.querySelectorAll('input[type="radio"][name]');
  for (var nr = 0; nr < namedRadios.length; nr++) {
    initialRadioNames.push({
      el: namedRadios[nr],
      name: namedRadios[nr].getAttribute("name")
    });
  }

  function restoreRadioNames() {
    if (!initialRadioNames) {
      return;
    }
    for (var i = 0; i < initialRadioNames.length; i++) {
      initialRadioNames[i].el.setAttribute("name", initialRadioNames[i].name);
    }
  }

  function clearRestoredConsents() {
    if (waitlistInput) {
      waitlistInput.checked = false;
    }
    if (cleanCheckInput) {
      cleanCheckInput.checked = false;
    }
    if (consentInput) {
      consentInput.checked = false;
      consentInput.value = FIXED_CONSENT;
    }
    if (recheckNotice) {
      recheckNotice.hidden = true;
      recheckNotice.textContent = "";
    }
  }

  function isBackForwardNavigation(evt) {
    if (evt && evt.persisted) {
      return true;
    }
    if (window.performance) {
      if (typeof window.performance.getEntriesByType === "function") {
        var navs = window.performance.getEntriesByType("navigation");
        if (navs && navs.length > 0 && navs[0].type === "back_forward") {
          return true;
        }
      }
      if (window.performance.navigation && window.performance.navigation.type === 2) {
        return true;
      }
    }
    return false;
  }

  function resetFormState() {
    resetSubmitLock();
    form.reset();
    var controls = applyWrap.querySelectorAll("input, textarea, select");
    for (var i = 0; i < controls.length; i++) {
      var el = controls[i];
      var tag = el.tagName;
      if (tag === "TEXTAREA") {
        el.value = "";
      } else if (tag === "SELECT") {
        var hasDefault = false;
        for (var o = 0; o < el.options.length; o++) {
          if (el.options[o].defaultSelected) {
            el.selectedIndex = o;
            hasDefault = true;
            break;
          }
        }
        if (!hasDefault && el.options.length > 0) {
          el.selectedIndex = 0;
        }
      } else if (tag === "INPUT") {
        var type = (el.type || "").toLowerCase();
        if (type === "checkbox" || type === "radio") {
          el.checked = false;
        } else if (type !== "hidden" && type !== "submit" && type !== "button" && type !== "reset") {
          el.value = "";
        }
      }
    }
    if (entryType) {
      entryType.value = FIXED_TYPE;
    }
    if (entryBody) {
      entryBody.value = "";
    }
    clearRestoredConsents();
    resetReadiness();
    applyLinkedSource();
    var startCourse = getLinkedCourse() || "owner3";
    setCourseChecked(startCourse);
    currentCourse = startCourse;
    interacted = false;
    clearAllErrors();
    updateO3AltNotice();
    syncCourseUI();
  }

  window.addEventListener("pagehide", function () {
    resetFormState();
  });

  window.addEventListener("pageshow", function (e) {
    if (isBackForwardNavigation(e)) {
      resetFormState();
      return;
    }
    resetSubmitLock();
    if (!interacted) {
      clearRestoredConsents();
    }
    if (entryBody) {
      entryBody.value = "";
    }
    updateO3AltNotice();
    syncCourseUI();
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    try {
      if (submitting || form.hidden || applyWrap.hidden) {
        return;
      }

      var status = checkDeadlines(true);
      if (status.allClosed || status.selectedClosed) {
        return;
      }

      if (!interacted) {
        formError.textContent = "신청 항목을 직접 입력하고 동의 여부를 확인한 뒤 제출해 주십시오.";
        formError.hidden = false;
        formError.focus();
        return;
      }

      clearAllErrors();
      if (recheckNotice) {
        recheckNotice.hidden = true;
        recheckNotice.textContent = "";
      }
      var course = getSelectedCourse();
      if (course === "instructor" && Date.now() >= DEADLINE_INSTRUCTOR) {
        checkDeadlines(true);
        return;
      }
      if (Date.now() >= DEADLINE_OWNER) {
        checkDeadlines(true);
        return;
      }

      var result = validateAndBuildBody(course);
      if (result.errors.length > 0) {
        formError.textContent = "입력 내용을 다시 확인해 주십시오. " + result.errors[0].msg;
        formError.hidden = false;
        if (result.errors[0].el && typeof result.errors[0].el.focus === "function") {
          result.errors[0].el.focus();
        } else {
          formError.focus();
        }
        return;
      }

      if (!consentInput.checked) {
        return;
      }

      stripUnexpectedNames();
      entryType.value = FIXED_TYPE;
      consentInput.value = FIXED_CONSENT;
      entryBody.value = result.body;

      submitting = true;
      submitBtn.disabled = true;
      submitBtn.setAttribute("aria-busy", "true");
      submitBtn.textContent = "구글 접수 화면으로 이동 중입니다";

      fallbackTimer = setTimeout(function () {
        fallbackTimer = null;
        var lateMsg = "구글 화면 이동이 지연되고 있습니다. 이미 접수되었을 수 있으니 중복 제출하지 마시고 메일(hello@synk.im)로 접수 여부를 확인해 주십시오.";
        formError.textContent = lateMsg;
        formError.hidden = false;
        if (delayHint) {
          delayHint.hidden = false;
          delayHint.textContent = lateMsg;
        }
      }, 9000);

      HTMLFormElement.prototype.submit.call(form);
    } catch (err) {
      resetSubmitLock();
      checkDeadlines(false);
      formError.textContent = "화면 처리 중 오류가 발생하여 전송을 중단했습니다. 새로고침 후 다시 시도하거나 마감 전 hello@synk.im으로 보내 주십시오.";
      formError.hidden = false;
    }
  });

  function parseCourse(search) {
    try {
      var list = new URLSearchParams(search || "").getAll("course");
      if (list.length === 1 && Object.prototype.hasOwnProperty.call(COURSE_SUMMARIES, list[0])) {
        return list[0];
      }
    } catch (err) {}
    return null;
  }

  function getLinkedCourse() {
    return parseCourse(window.location.search);
  }

  function setCourseChecked(course) {
    var keys = ["owner3", "owner1", "instructor"];
    for (var i = 0; i < keys.length; i++) {
      if (radios[keys[i]]) {
        radios[keys[i]].checked = keys[i] === course;
      }
    }
  }

  var trialBox = document.querySelector(".trial-practice");
  var courseBoard = document.querySelector(".course-board");
  [trialBox, courseBoard].forEach(function (box) {
    if (!box) {
      return;
    }
    box.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) {
        return;
      }
      var link = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!link || link.pathname !== window.location.pathname || applyWrap.hidden || submitting) {
        return;
      }
      var picked = parseCourse(link.search);
      if (!picked || !radios[picked]) {
        return;
      }
      e.preventDefault();
      if (getSelectedCourse() !== picked) {
        setCourseChecked(picked);
        radios[picked].dispatchEvent(new Event("change", { bubbles: true }));
      }
      updateO3AltNotice();
      syncCourseUI();
      try {
        window.history.replaceState(null, "", link.search + "#apply-start");
      } catch (err2) {}
      var heading = document.getElementById("apply-heading");
      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus();
      }
    });
  });

  window.addEventListener("beforeunload", function (e) {
    if (submitting) {
      return;
    }
    var t1 = document.getElementById("trial-first");
    var t2 = document.getElementById("trial-again");
    if ((t1 && t1.value.trim()) || (t2 && t2.value.trim())) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  var mailLinks = document.querySelectorAll("a[href^='mailto:']");
  for (var ml = 0; ml < mailLinks.length; ml++) {
    mailLinks[ml].target = "_blank";
    mailLinks[ml].rel = "noopener noreferrer";
  }

  var boundaryTimer = null;
  function armDeadlineTimer() {
    if (boundaryTimer) {
      clearTimeout(boundaryTimer);
      boundaryTimer = null;
    }
    var now = Date.now();
    var next = now < DEADLINE_INSTRUCTOR ? DEADLINE_INSTRUCTOR : (now < DEADLINE_OWNER ? DEADLINE_OWNER : 0);
    if (!next) {
      return;
    }
    boundaryTimer = setTimeout(function () {
      boundaryTimer = null;
      checkDeadlines(false);
      armDeadlineTimer();
    }, Math.min(next - now + 50, 2147483000));
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") {
      checkDeadlines(false);
      armDeadlineTimer();
    }
  });
  window.addEventListener("pageshow", armDeadlineTimer);

  if (isBackForwardNavigation(null)) {
    resetFormState();
  } else {
    applyLinkedSource();
    var linkedCourse = getLinkedCourse();
    if (linkedCourse && radios[linkedCourse]) {
      setCourseChecked(linkedCourse);
    } else if (Date.now() >= DEADLINE_INSTRUCTOR && radios.instructor && radios.instructor.checked) {
      radios.owner3.checked = true;
    } else if ((!radios.owner1 || !radios.owner1.checked) && (!radios.instructor || !radios.instructor.checked)) {
      radios.owner3.checked = true;
    }
    clearRestoredConsents();
    if (entryBody) {
      entryBody.value = "";
    }
    updateO3AltNotice();
    syncCourseUI();
  }
  armDeadlineTimer();
})();
