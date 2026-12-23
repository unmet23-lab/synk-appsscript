function requestHeading(t) {
  return normalizeThreadStatus(t) === 'promise' ? '지킬 약속' : '손님 요청';
}

function isOpenQuoteThread(t) {
  var b = getThreadBucket(t);
  return b === 'action' || b === 'review';
}

function quoteThreadList() {
  return (state.data.threads || []).filter(function (t) {
    var b = getThreadBucket(t);
    return t.kind === 'quote' && (b === 'action' || b === 'review');
  });
}

function savedQuoteGroups(exclude) {
  var byThread = {};
  (state.data.quotes || []).forEach(function (q) {
    if (!q || !q.threadId || exclude[q.threadId]) return;
    (byThread[q.threadId] = byThread[q.threadId] || []).push(q);
  });
  return Object.keys(byThread).map(function (id) {
    var list = byThread[id].slice().sort(function (a, b) { return Number(b.version || 0) - Number(a.version || 0); });
    return { threadId: id, latest: list[0], count: list.length };
  }).sort(function (a, b) { return toMs(b.latest.createdAt) - toMs(a.latest.createdAt); });
}

function wonShort(val) {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) return '합계 보류';
  return Number(val).toLocaleString('ko-KR') + '원';
}

function renderQuoteThreads() {
  var pane = refs.quoteList;
  var top = pane.scrollTop;
  keepFocus(pane, function () {
    clearNode(refs.quoteThreadsRegion);
    clearNode(refs.quoteSavedRegion);
    buildQuoteList();
  });
  pane.scrollTop = top;
  updateSheetNav();
}

function buildQuoteList() {
  var R = refs.quoteThreadsRegion;
  var list = quoteThreadList();
  var inList = {};
  list.forEach(function (t) { inList[t.id] = true; });
  var groups = savedQuoteGroups(inList);
  var viewingThread = state.quoteView === 'thread' && state.quoteThreadId;
  if (viewingThread && !inList[state.quoteThreadId] && !groups.some(function (g) { return g.threadId === state.quoteThreadId; })) {
    var shown = getShownQuoteThread(state.quoteThreadId);
    if (shown) {
      list.unshift(shown);
      inList[shown.id] = true;
    }
  }
  var open = list.filter(isOpenQuoteThread);
  var need = open.filter(function (t) { return t.sentQuoteReply !== true && !currentThreadQuote(t); }).length;
  R.appendChild(el('p', 't-k', '견적'));
  var many = open.length > 1;
  if (!list.length) sayLines(R, '견적 문의가 아직 없습니다.', '메일이 오면 여기 모입니다.');
  else if (!open.length) sayLines(R, '견적을 기다리는', '문의가 없습니다.');
  else if (!need) sayLines(R, '견적 문의 ' + open.length + '건', (many ? '모두 ' : '') + '견적을 만들었습니다.');
  else if (need === open.length) sayLines(R, '견적 문의 ' + open.length + '건이', (many ? '모두 ' : '') + '견적을 기다립니다.');
  else sayLines(R, '견적 문의 ' + open.length + '건 가운데', need + '건이 견적을 기다립니다.');
  if (list.length) {
    var ul = el('ul', 't-list');
    list.forEach(function (t) { ul.appendChild(quoteRow(t)); });
    R.appendChild(ul);
  } else if (state.data.hasMore) {
    R.appendChild(el('p', 't-quiet', '불러온 메일에는 견적 문의가 없습니다. 메일을 더 불러오면 다시 찾습니다.'));
  }
  if (state.data.hasMore) appendMore(R);

  if (!groups.length) return;
  var S = refs.quoteSavedRegion;
  var openSaved = typeof state.openSaved === 'boolean' ? state.openSaved : groups.some(function (g) {
    return (state.quoteView === 'orphan' && state.quoteOrphanId === g.threadId) || (state.quoteView === 'thread' && state.quoteThreadId === g.threadId);
  });
  var aux = el('div', 't-aux');
  var toggle = el('button', 't-more');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', openSaved ? 'true' : 'false');
  toggle.setAttribute('data-fk', 'grp:saved');
  var label = el('span', '', '저장한 견적');
  label.appendChild(el('b', '', String(groups.length)));
  toggle.appendChild(label);
  toggle.appendChild(icon('down'));
  toggle.addEventListener('click', function () {
    state.openSaved = !openSaved;
    renderQuoteThreads();
  });
  aux.appendChild(toggle);
  if (openSaved) {
    var sub = el('ul', 't-list t-sub');
    groups.forEach(function (g) { sub.appendChild(savedRow(g)); });
    aux.appendChild(sub);
  }
  S.appendChild(aux);
}

function quoteRow(t) {
  var q = currentThreadQuote(t);
  var li = el('li', 't-item');
  var b = el('button', 't-row');
  b.type = 'button';
  b.setAttribute('data-row-key', 'q:' + t.id);
  b.setAttribute('data-fk', 'row:q:' + t.id);
  if (state.quoteView === 'thread' && state.quoteThreadId === t.id) b.setAttribute('aria-current', 'true');
  var main = el('span', 't-main');
  main.appendChild(el('span', 't-t', t.subject || '(제목 없음)'));
  var d = el('span', 't-d');
  var stillOpen = isOpenQuoteThread(t);
  d.appendChild(el('em', '', q ? '견적 저장됨' : (t.sentQuoteReply === true ? '답장 보냄' : (stillOpen ? '견적 필요' : threadStatusLabel(t)))));
  d.appendChild(document.createTextNode((stillOpen ? t.request : t.reason) || t.reason || ''));
  main.appendChild(d);
  b.appendChild(main);
  b.appendChild(el('span', 't-meta', q ? wonShort(q.total) : shortTime(t.lastAt)));
  b.addEventListener('click', function () {
    var cur = getShownQuoteThread(t.id) || t;
    openQuoteForThread(cur);
  });
  b.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    var at = menuPoint(e, b);
    openCtx(at.x, at.y, [
      { label: '열기', run: function () { openQuoteForThread(getShownQuoteThread(t.id) || t); } },
      { label: '답장할 메일에서 보기', disabled: !listedThread(t.id), run: function () { selectThread(t.id, { open: true }); } },
      { label: '직원에게 넘기기', disabled: isLocked(), run: function () { openHandoffForThread(getShownQuoteThread(t.id) || t); } }
    ], 'row:q:' + t.id);
  });
  li.appendChild(b);
  return li;
}

function savedRow(g) {
  var q = g.latest;
  var li = el('li', 't-item');
  var b = el('button', 't-row');
  b.type = 'button';
  b.setAttribute('data-row-key', 's:' + g.threadId);
  b.setAttribute('data-fk', 'row:s:' + g.threadId);
  var on = (state.quoteView === 'orphan' && state.quoteOrphanId === g.threadId) || (state.quoteView === 'thread' && state.quoteThreadId === g.threadId);
  if (on) b.setAttribute('aria-current', 'true');
  var main = el('span', 't-main');
  main.appendChild(el('span', 't-t', q.title || '견적 초안'));
  var d = el('span', 't-d');
  if ((q.version || 1) > 1) d.appendChild(el('em', '', (q.version - 1) + '번 고침'));
  d.appendChild(document.createTextNode(q.subject || ''));
  main.appendChild(d);
  b.appendChild(main);
  b.appendChild(el('span', 't-meta', wonShort(q.total)));
  b.addEventListener('click', function () { openSavedQuote(g.threadId); });
  li.appendChild(b);
  return li;
}

function applyJobToQuoteForm(job) {
  if (!state.quoteThreadId || state.quoteView !== 'thread') {
    setNotice('먼저 왼쪽에서 견적 문의를 골라 주세요.', true);
    return;
  }
  var form = ensureQuoteForm(state.quoteThreadId);
  form.referenceId = job.id;
  form.buildMinutes = job.buildMinutes !== undefined && job.buildMinutes !== null ? String(job.buildMinutes) : '';
  form.revisionMinutes = job.revisionMinutes !== undefined && job.revisionMinutes !== null ? String(job.revisionMinutes) : '';
  form.directCost = job.directCost !== undefined && job.directCost !== null ? String(job.directCost) : '';
  form.subcontractCost = job.subcontractCost !== undefined && job.subcontractCost !== null ? String(job.subcontractCost) : '';
  renderQuoteJobs();
  renderQuoteFormHeader();
  renderQuoteFormFields();
  showToast('지난 작업의 개당 시간과 비용을 채웠습니다.');
}

function jobSummary(job) {
  var parts = [];
  if (job.scope) parts.push(job.scope);
  if (job.deadline) parts.push('당시 납기 ' + job.deadline);
  if (job.terms) parts.push('당시 조건 ' + job.terms);
  if (job.quantity !== null && job.quantity !== undefined) parts.push('수량 ' + job.quantity);
  if (job.buildMinutes !== null && job.buildMinutes !== undefined) parts.push('개당 제작 ' + job.buildMinutes + '분');
  if (job.revisionMinutes !== null && job.revisionMinutes !== undefined) parts.push('개당 수정 ' + job.revisionMinutes + '분');
  if (job.directCost !== null && job.directCost !== undefined) parts.push('개당 생성비 ' + formatSubtotal(job.directCost));
  if (job.subcontractCost !== null && job.subcontractCost !== undefined) parts.push('개당 외주비 ' + formatSubtotal(job.subcontractCost));
  return parts.join(', ');
}

function renderQuoteJobs() {
  var R = refs.quoteJobsRegion;
  keepFocus(R, function () {
    clearNode(R);
    var head = secHead('지난 작업', '고르면 개당 시간과 비용을 그대로 가져옵니다');
    var headActions = el('div', 'actions');
    var toggleJobBtn = el('button', 'btn s' + (state.jobFormOpen ? ' selected' : ''), state.jobFormOpen ? '기록 입력 닫기' : '실제 작업 기록 추가');
    toggleJobBtn.type = 'button';
    toggleJobBtn.setAttribute('data-fk', 'job-toggle');
    toggleJobBtn.setAttribute('aria-expanded', state.jobFormOpen ? 'true' : 'false');
    toggleJobBtn.addEventListener('click', function () {
      state.jobFormOpen = !state.jobFormOpen;
      refs.jobFormSection.hidden = !state.jobFormOpen;
      if (state.jobFormOpen && !refs.jobFormSection.firstChild) {
        renderJobForm();
      }
      renderQuoteJobs();
      if (state.jobFormOpen) {
        var first = refs.jobFormSection.querySelector('input, select, textarea');
        if (first) first.focus();
      }
    });
    headActions.appendChild(toggleJobBtn);
    head.appendChild(headActions);
    R.appendChild(head);

    var jobs = state.data.jobs || [];
    var canFill = Boolean(state.quoteThreadId && state.quoteView === 'thread');
    var activeForm = canFill ? ensureQuoteForm(state.quoteThreadId) : null;
    var activeRefId = activeForm ? activeForm.referenceId : '';

    if (jobs.length === 0) {
      R.appendChild(el('p', 'd-note', '아직 저장한 작업 기록이 없습니다. 끝낸 작업 하나를 기록해 두면 다음 견적부터 바로 채웁니다.'));
      return;
    }
    for (var i = 0; i < jobs.length; i++) {
      (function (job) {
        var isSelected = Boolean(activeRefId && activeRefId === job.id);
        var row = el('div', 'j-row' + (isSelected ? ' on' : ''));
        var info = el('div', '');
        info.appendChild(el('b', '', job.title || '지난 작업'));
        info.appendChild(el('span', '', jobSummary(job)));
        row.appendChild(info);
        if (canFill) {
          var act = el('div', 'actions');
          if (isSelected) {
            var clearRefBtn = el('button', 'btn s', '해제');
            clearRefBtn.type = 'button';
            clearRefBtn.setAttribute('data-fk', 'job-clear:' + job.id);
            clearRefBtn.setAttribute('aria-label', (job.title || '지난 작업') + ' 선택 해제');
            clearRefBtn.addEventListener('click', function () {
              activeForm.referenceId = '';
              renderQuoteJobs();
              renderQuoteFormHeader();
            });
            act.appendChild(clearRefBtn);
          } else {
            var pickBtn = el('button', 'btn s', '채우기');
            pickBtn.type = 'button';
            pickBtn.setAttribute('data-fk', 'job-fill:' + job.id);
            pickBtn.setAttribute('aria-label', (job.title || '지난 작업') + ' 기준으로 채우기');
            pickBtn.addEventListener('click', function () {
              applyJobToQuoteForm(job);
            });
            act.appendChild(pickBtn);
          }
          row.appendChild(act);
        }
        R.appendChild(row);
      })(jobs[i]);
    }
  });
}

function makeBoundField(labelText, tagName, inputType, fieldName, holder, key, placeholder) {
  var wrap = el('label', 'field');
  wrap.appendChild(el('span', '', labelText));
  var control = el(tagName, '');
  if (tagName === 'input') {
    control.type = inputType || 'text';
    if (inputType === 'number') {
      control.min = '0';
      control.step = '1';
    }
  }
  if (tagName === 'textarea') {
    control.rows = 2;
  }
  control.name = fieldName;
  control.required = labelText.endsWith('*');
  if (fieldName === 'quantity' || fieldName === 'hourlyRate') control.min = '1';
  if (placeholder) {
    control.placeholder = placeholder;
  }
  control.value = holder[key] !== undefined && holder[key] !== null ? String(holder[key]) : '';
  control.addEventListener('input', function () {
    holder[key] = control.value;
  });
  wrap.appendChild(control);
  return { wrap: wrap, control: control };
}

function makeDateOrTextField(labelText, fieldName, holder, valueKey, modeKey, textPlaceholder) {
  var wrap = el('div', 'field');
  var topRow = el('div', 'row');
  topRow.appendChild(el('span', '', labelText));

  if (!holder[modeKey]) {
    var initVal = String(holder[valueKey] || '').trim();
    holder[modeKey] = (!initVal || isExactIsoDate(initVal)) ? 'exact' : 'text';
  }

  var modeSelect = el('select', '');
  modeSelect.name = fieldName + 'Mode';
  modeSelect.setAttribute('aria-label', labelText + ' 입력 방식');
  var modeItems = [
    { value: 'exact', label: '정확한 날짜 선택' },
    { value: 'text', label: '문구 직접 입력' },
    { value: 'undecided', label: '미정' }
  ];
  for (var i = 0; i < modeItems.length; i++) {
    var opt = el('option', '', modeItems[i].label);
    opt.value = modeItems[i].value;
    if (holder[modeKey] === modeItems[i].value) {
      opt.selected = true;
    }
    modeSelect.appendChild(opt);
  }
  topRow.appendChild(modeSelect);
  wrap.appendChild(topRow);

  var inputSlot = el('div', '');
  var stateNote = el('span', 'muted', '');
  wrap.appendChild(inputSlot);
  wrap.appendChild(stateNote);

  function syncStateNote() {
    var mode = holder[modeKey];
    var val = String(holder[valueKey] || '').trim();
    if (mode === 'undecided') {
      stateNote.textContent = '상태: 미정';
    } else if (mode === 'exact') {
      stateNote.textContent = isExactIsoDate(val)
        ? ('상태: 정확한 날짜 지정 (' + val + ')')
        : '상태: 날짜 미선택 (미정)';
    } else {
      stateNote.textContent = val ? ('상태: 조건이나 문구 (' + val + ')') : '상태: 미입력';
    }
  }

  function mountModeControl() {
    clearNode(inputSlot);
    var mode = holder[modeKey];
    if (mode === 'undecided') {
      holder[valueKey] = '';
      syncStateNote();
      return;
    }
    var input = el('input', '');
    input.name = fieldName;
    input.setAttribute('aria-label', labelText);
    if (mode === 'exact') {
      input.type = 'date';
      var curVal = String(holder[valueKey] || '').trim();
      input.value = isExactIsoDate(curVal) ? curVal : '';
    } else {
      input.type = 'text';
      if (textPlaceholder) {
        input.placeholder = textPlaceholder;
      }
      input.value = holder[valueKey] !== undefined && holder[valueKey] !== null ? String(holder[valueKey]) : '';
    }
    input.addEventListener('input', function () {
      holder[valueKey] = input.value;
      syncStateNote();
    });
    input.addEventListener('change', function () {
      holder[valueKey] = input.value;
      syncStateNote();
    });
    inputSlot.appendChild(input);
    syncStateNote();
  }

  modeSelect.addEventListener('change', function () {
    holder[modeKey] = modeSelect.value;
    if (holder[modeKey] === 'exact' && !isExactIsoDate(holder[valueKey])) {
      holder[valueKey] = '';
    } else if (holder[modeKey] === 'undecided') {
      holder[valueKey] = '';
    }
    mountModeControl();
  });

  mountModeControl();
  return { wrap: wrap };
}

function renderJobForm() {
  clearNode(refs.jobFormSection);
  refs.jobFormSection.hidden = !state.jobFormOpen;
  refs.jobSubmitBtn = null;

  refs.jobFormSection.appendChild(el('h3', '', '새 작업 기록'));
  refs.jobFormSection.appendChild(el('p', 'd-note', '시간과 비용은 개당 기준으로 적습니다. 별표가 붙은 칸을 모두 채워야 저장됩니다.'));

  var jf = state.jobForm;
  var textGrid = el('div', 'grid');
  textGrid.appendChild(makeBoundField('작업 이름 *', 'input', 'text', 'title', jf, 'title', '예: 브로슈어 8쪽 제작').wrap);
  textGrid.appendChild(makeBoundField('납품 범위 *', 'input', 'text', 'scope', jf, 'scope', '예: 시안 2종과 인쇄 데이터').wrap);
  textGrid.appendChild(makeDateOrTextField('납기 기록', 'deadline', jf, 'deadline', 'deadlineMode', '예: 5영업일 걸림').wrap);
  textGrid.appendChild(makeBoundField('작업 조건', 'input', 'text', 'terms', jf, 'terms', '예: 수정 1회 포함').wrap);
  refs.jobFormSection.appendChild(textGrid);

  var numGrid = el('div', 'grid');
  numGrid.appendChild(makeBoundField('수량 *', 'input', 'number', 'quantity', jf, 'quantity', '').wrap);
  numGrid.appendChild(makeBoundField('제작 시간 (개당 분) *', 'input', 'number', 'buildMinutes', jf, 'buildMinutes', '').wrap);
  numGrid.appendChild(makeBoundField('수정 시간 (개당 분) *', 'input', 'number', 'revisionMinutes', jf, 'revisionMinutes', '').wrap);
  var directField = makeBoundField('직접 생성비 (개당 원) *', 'input', 'number', 'directCost', jf, 'directCost', '없으면 0');
  var subField = makeBoundField('외주비 (개당 원) *', 'input', 'number', 'subcontractCost', jf, 'subcontractCost', '없으면 0');
  numGrid.appendChild(directField.wrap);
  numGrid.appendChild(subField.wrap);
  refs.jobFormSection.appendChild(numGrid);

  var act = el('div', 'd-btns actions');
  var zeroBtn = el('button', '', '빈 비용 0원으로 채우기');
  zeroBtn.type = 'button';
  zeroBtn.addEventListener('click', function () {
    if (String(jf.directCost).trim() === '') {
      jf.directCost = '0';
      directField.control.value = '0';
    }
    if (String(jf.subcontractCost).trim() === '') {
      jf.subcontractCost = '0';
      subField.control.value = '0';
    }
  });

  var saveJobBtn = el('button', 'primary', '작업 기록 저장');
  saveJobBtn.type = 'button';
  saveJobBtn.addEventListener('click', function () {
    var numericKeys = ['quantity', 'buildMinutes', 'revisionMinutes', 'directCost', 'subcontractCost'];
    var dlVal = jf.deadlineMode === 'undecided' ? '' : String(jf.deadline || '').trim();
    var dlExact = jf.deadlineMode === 'exact' && isExactIsoDate(dlVal);
    var payload = {
      title: String(jf.title || '').trim(),
      scope: String(jf.scope || '').trim(),
      deadline: dlVal,
      deadlineMode: dlExact ? 'exact' : (dlVal ? 'text' : 'undecided'),
      deadlineState: dlExact ? 'exact' : (dlVal ? 'text' : 'undecided'),
      terms: String(jf.terms || '').trim()
    };
    for (var k = 0; k < numericKeys.length; k++) {
      var key = numericKeys[k];
      var parsed = parseOptionalInt(jf[key]);
      if (!parsed.valid) {
        setNotice('숫자 칸에는 0 이상의 정수만 넣어 주세요.', true);
        return;
      }
      payload[key] = parsed.blank ? null : parsed.value;
    }
    var submittedSnapshot = JSON.stringify(jf);
    runAction('job', payload, '작업 기록을 저장했습니다.', false).then(function (ok) {
      if (ok && state.jobForm === jf && JSON.stringify(state.jobForm) === submittedSnapshot) {
        state.jobForm = createEmptyJobForm();
        renderJobForm();
      }
    });
  });
  refs.jobSubmitBtn = saveJobBtn;
  act.appendChild(saveJobBtn);
  act.appendChild(zeroBtn);

  refs.jobFormSection.appendChild(act);
  syncInteractiveLocks();
}
