function handoffRank(item) {
  if (isHandoffFinished(item)) return 2;
  return hasCurrentEvidence(item) ? 0 : 1;
}

function sortedHandoffs() {
  var list = (state.data.handoffs || []).slice();
  list.sort(function (a, b) {
    var ra = handoffRank(a);
    var rb = handoffRank(b);
    if (ra !== rb) return ra - rb;
    return toMs(b.updatedAt || b.createdAt) - toMs(a.updatedAt || a.createdAt);
  });
  return list;
}

function visibleHandoffs() {
  var f = state.handoffFilter;
  return sortedHandoffs().filter(function (item) { return f === 'all' || item.to === f; });
}

function findHandoff(id) {
  if (!id) return null;
  var list = state.data.handoffs || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i];
  }
  return null;
}

function handoffStateLabel(item) {
  if (isHandoffFinished(item)) return '완료';
  if (!hasCurrentEvidence(item)) return '이전 메일';
  return isHandoffAccepted(item) ? '진행 중' : '접수 대기';
}

function handoffSubject(item) {
  var linked = getShownHandoffThread(item.threadId);
  return item.subject || (linked && linked.subject) || '(제목 없음)';
}

function handoffDocText(item) {
  return [
    '받는 담당: ' + (item.to || '-'),
    '다음 할 일: ' + (item.next || '-'),
    '전달 조건: ' + (item.conditions || '-'),
    '기한: ' + (item.due || '-'),
    '참고 자료: ' + (item.reference || '-'),
    '확인한 발췌문: ' + (item.excerpt || '-')
  ].join('\n');
}

function renderHandoffList() {
  var pane = refs.handoffListPane;
  var top = pane.scrollTop;
  keepFocus(refs.handoffListRegion, function () {
    clearNode(refs.handoffListRegion);
    buildHandoffList(refs.handoffListRegion);
  });
  pane.scrollTop = top;
  updateSheetNav();
}

function buildHandoffList(R) {
  var all = state.data.handoffs || [];
  var open = all.filter(function (h) { return !isHandoffFinished(h) && hasCurrentEvidence(h); });
  var waiting = open.filter(function (h) { return !isHandoffAccepted(h); }).length;
  var staleOpen = all.filter(function (h) { return !isHandoffFinished(h) && !hasCurrentEvidence(h); }).length;
  R.appendChild(el('p', 't-k', '직원 인계'));
  if (!all.length) sayLines(R, '아직 넘긴 일이 없습니다.', '넘길 메일은 아래에 있습니다.');
  else if (waiting) sayLines(R, '인계 ' + all.length + '건 가운데', waiting + '건이 접수를 기다립니다.');
  else if (open.length) sayLines(R, '인계 ' + all.length + '건 가운데', open.length + '건이 진행 중입니다.');
  else if (staleOpen) sayLines(R, '인계 ' + all.length + '건 가운데', staleOpen + '건은 새 메일을 확인해야 합니다.');
  else sayLines(R, '인계 ' + all.length + '건', (all.length > 1 ? '모두 ' : '') + '마무리했습니다.');
  if (!all.length) return;

  var targets = HANDOFF_TARGETS.slice();
  all.forEach(function (h) { if (h.to && targets.indexOf(h.to) === -1) targets.push(h.to); });
  if (state.handoffFilter !== 'all' && targets.indexOf(state.handoffFilter) === -1) state.handoffFilter = 'all';
  var seg = el('div', 'seg s');
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', '받는 담당으로 거르기');
  [{ value: 'all', label: '전체' }].concat(targets.map(function (t) { return { value: t, label: t }; })).forEach(function (opt) {
    var on = state.handoffFilter === opt.value;
    var b = el('button', on ? 'selected' : '', opt.label);
    b.type = 'button';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('data-fk', 'hf:' + opt.value);
    b.addEventListener('click', function () {
      state.handoffFilter = opt.value;
      renderHandoffList();
      renderHandoffDetail();
    });
    seg.appendChild(b);
  });
  R.appendChild(seg);

  var list = visibleHandoffs();
  if (!list.length) {
    R.appendChild(el('p', 't-quiet', state.handoffFilter + '에게 넘긴 일이 없습니다.'));
    return;
  }
  var ul = el('ul', 't-list');
  list.forEach(function (item) { ul.appendChild(handoffRow(item)); });
  R.appendChild(ul);
}

function handoffRow(item) {
  var finished = isHandoffFinished(item);
  var current = hasCurrentEvidence(item);
  var li = el('li', 't-item' + (finished || !current ? ' dim' : ''));
  var b = el('button', 't-row');
  b.type = 'button';
  b.setAttribute('data-row-key', 'h:' + item.id);
  b.setAttribute('data-fk', 'row:h:' + item.id);
  if (state.handoffMode === 'item' && state.handoffItemId === item.id) b.setAttribute('aria-current', 'true');
  var main = el('span', 't-main');
  main.appendChild(el('span', 't-t', handoffSubject(item)));
  var d = el('span', 't-d');
  d.appendChild(el('em', '', handoffStateLabel(item)));
  if (item.to) d.appendChild(el('em', 'k', item.to));
  d.appendChild(document.createTextNode(item.next || item.request || ''));
  main.appendChild(d);
  b.appendChild(main);
  var meta = item.due && !finished
    ? (isExactIsoDate(item.due) ? dueShort(item.due) : item.due)
    : shortTime(item.updatedAt || item.createdAt);
  b.appendChild(el('span', 't-meta', meta));
  b.addEventListener('click', function () { selectHandoffItem(item.id, { open: true }); });
  b.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    var at = menuPoint(e, b);
    selectHandoffItem(item.id);
    openCtx(at.x, at.y, handoffMenu(item.id), 'row:h:' + item.id);
  });
  li.appendChild(b);
  return li;
}

function handoffPickList() {
  var threads = (state.data.threads || []).filter(function (t) {
    var b = getThreadBucket(t);
    return b === 'action' || b === 'review';
  });
  if (state.handoffThreadId) {
    var ensured = getShownHandoffThread(state.handoffThreadId);
    if (ensured && !threads.some(function (t) { return t.id === state.handoffThreadId; })) {
      threads.unshift(ensured);
    }
  }
  return threads;
}

function renderHandoffPicker() {
  var pane = refs.handoffListPane;
  var top = pane.scrollTop;
  keepFocus(refs.handoffPickerRegion, function () {
    clearNode(refs.handoffPickerRegion);
    var threads = handoffPickList();
    var group = el('div', 't-group');
    var gl = el('p', 't-gl');
    gl.appendChild(el('span', '', '넘길 수 있는 메일'));
    gl.appendChild(el('b', '', String(threads.length)));
    group.appendChild(gl);
    if (!threads.length) {
      group.appendChild(el('p', 't-quiet', '지금 넘길 메일이 없습니다. 답장할 메일이 오면 여기서 고릅니다.'));
      refs.handoffPickerRegion.appendChild(group);
      return;
    }
    var ul = el('ul', 't-list');
    threads.forEach(function (t) {
      var hideReq = getThreadBucket(t) === 'waiting_done' || getThreadBucket(t) === 'excluded';
      var li = el('li', 't-item');
      var b = el('button', 't-row');
      b.type = 'button';
      b.setAttribute('data-row-key', 'p:' + t.id);
      b.setAttribute('data-fk', 'row:p:' + t.id);
      if (state.handoffMode === 'editor' && state.handoffThreadId === t.id) b.setAttribute('aria-current', 'true');
      var main = el('span', 't-main');
      main.appendChild(el('span', 't-t', t.subject || '(제목 없음)'));
      var d = el('span', 't-d');
      d.appendChild(el('em', '', rowStatusLabel(t)));
      d.appendChild(document.createTextNode(hideReq ? '' : (t.request || '')));
      main.appendChild(d);
      b.appendChild(main);
      b.appendChild(el('span', 't-meta', shortTime(t.lastAt)));
      b.addEventListener('click', function () { openHandoffForThread(getShownHandoffThread(t.id) || t); });
      li.appendChild(b);
      ul.appendChild(li);
    });
    group.appendChild(ul);
    refs.handoffPickerRegion.appendChild(group);
  });
  pane.scrollTop = top;
}

function renderHandoffFormHeader() {
  var H = refs.handoffFormHeader;
  keepFocus(H, function () {
    clearNode(H);
    if (!state.handoffThreadId) return;

    var thread = getShownHandoffThread(state.handoffThreadId);
    var hf = ensureHandoffForm(state.handoffThreadId, thread);
    var excerpt = getThreadExcerpt(thread);
    var bucket = thread ? getThreadBucket(thread) : '';

    var k = el('p', 'd-k');
    k.appendChild(el('span', 'on', '인계 쓰기'));
    if (thread) {
      k.appendChild(el('span', '', threadStatusLabel(thread)));
      if (thread.boxLabel) k.appendChild(el('span', '', thread.boxLabel));
    }
    H.appendChild(k);
    H.appendChild(el('h2', 'd-h', thread && thread.subject ? thread.subject : '선택한 문의'));
    H.appendChild(el('p', 'd-lead', '받는 담당과 할 일, 기한을 적어 넘깁니다. 담당자는 아래 내용만 보고 일을 시작합니다.'));

    if (hf.stale && (!thread || thread.awaitingEvidence || !thread.evidenceId || !getThreadExcerpt(thread))) {
      H.appendChild(el('div', 'notice', '적어 둔 내용은 그대로 있습니다. 메일 원문을 다시 확인해야 인계할 수 있습니다.'));
    } else if (hf.stale) {
      var staleWarn = el('div', 'notice');
      staleWarn.appendChild(el('strong', '', '새 메일이 와서 다시 확인이 필요합니다'));
      staleWarn.appendChild(el('p', '', '적어 둔 인계 내용은 그대로 있습니다. 아래 내용을 확인한 뒤 확인란에 다시 표시해 주세요.'));
      H.appendChild(staleWarn);
    }

    var sec = el('section', 'd-sec');
    sec.appendChild(secHead('넘길 내용', thread && thread.boxLabel ? thread.boxLabel : ''));
    if (excerpt) {
      sec.appendChild(el('blockquote', 'd-quote', excerpt));
    } else {
      sec.appendChild(el('p', 'd-note warn', '넘길 수 있는 발췌문이 없어 인계할 수 없습니다.'));
    }
    if (thread && thread.request && bucket !== 'waiting_done' && bucket !== 'excluded' && thread.request !== excerpt) {
      sec.appendChild(el('p', 'd-note', requestHeading(thread) + ': ' + thread.request));
    }
    var latest = currentThreadQuote(thread);
    if (latest) {
      sec.appendChild(el('p', 'd-note', '저장한 견적: ' + latest.title + ', 합계 ' + formatTotal(latest.total)));
    }

    if (excerpt) {
      var confirmLabel = el('label', 'check');
      var confirmCheck = el('input', '');
      confirmCheck.type = 'checkbox';
      confirmCheck.name = 'excerptReviewed';
      confirmCheck.setAttribute('data-fk', 'ho-check');
      confirmCheck.checked = isHandoffExcerptConfirmed(state.handoffThreadId);
      confirmCheck.addEventListener('change', function () {
        var curTh = getShownHandoffThread(state.handoffThreadId);
        if (confirmCheck.checked && curTh && getThreadExcerpt(curTh)) {
          hf.loadedEvidenceKey = getThreadEvidenceKey(curTh);
          hf.loadedEvidenceId = curTh.evidenceId != null ? String(curTh.evidenceId) : null;
          hf.confirmedEvidenceKey = hf.loadedEvidenceKey;
          hf.confirmedEvidenceId = hf.loadedEvidenceId;
          hf.stale = false;
        } else {
          hf.confirmedEvidenceKey = null;
          hf.confirmedEvidenceId = null;
        }
        renderHandoffFormHeader();
        syncInteractiveLocks();
      });
      confirmLabel.appendChild(confirmCheck);
      confirmLabel.appendChild(el('span', '', '위 내용을 확인했고 직원에게 넘기는 데 동의합니다.'));
      sec.appendChild(confirmLabel);
    }

    if (!isHandoffExcerptConfirmed(state.handoffThreadId)) {
      sec.appendChild(el('p', 'd-note', '확인란에 표시해야 인계를 보낼 수 있습니다.'));
    }
    H.appendChild(sec);
  });
}

function renderHandoffFormFields() {
  clearNode(refs.handoffFormFields);
  dropDock(refs.handoffEditorSection);
  refs.handoffSubmitBtn = null;

  if (!state.handoffThreadId) {
    return;
  }

  var threadId = state.handoffThreadId;
  var hf = ensureHandoffForm(threadId);

  var sec = el('section', 'd-sec');
  sec.appendChild(secHead('받는 사람과 할 일'));
  var grid = el('div', 'grid');

  var toWrap = el('label', 'field');
  toWrap.appendChild(el('span', '', '받는 담당'));
  var toSelect = el('select', '');
  toSelect.name = 'to';
  for (var i = 0; i < HANDOFF_TARGETS.length; i++) {
    var opt = el('option', '', HANDOFF_TARGETS[i]);
    opt.value = HANDOFF_TARGETS[i];
    if (hf.to === HANDOFF_TARGETS[i]) {
      opt.selected = true;
    }
    toSelect.appendChild(opt);
  }
  toSelect.addEventListener('change', function () {
    hf.to = toSelect.value;
  });
  toWrap.appendChild(toSelect);
  grid.appendChild(toWrap);

  grid.appendChild(makeBoundField('다음 할 일 *', 'input', 'text', 'next', hf, 'next', '예: 인쇄 사양 확인 후 시안 착수').wrap);
  grid.appendChild(makeDateOrTextField('기한 (마감일)', 'due', hf, 'due', 'dueMode', '예: 금요일 15:00').wrap);
  grid.appendChild(makeBoundField('참고 자료', 'input', 'text', 'reference', hf, 'reference', '예: 견적 초안, 첨부 사양서').wrap);
  grid.appendChild(makeBoundField('전달 조건과 주의할 점', 'textarea', 'text', 'conditions', hf, 'conditions', '손님이 말한 조건과 주의할 점').wrap);
  sec.appendChild(grid);

  var act = el('div', 'd-btns actions');
  var submitBtn = el('button', 'go', '인계 보내기');
  submitBtn.type = 'button';
  submitBtn.setAttribute('data-primary', '');
  submitBtn.addEventListener('click', function () {
    var shownThread = getShownHandoffThread(threadId);
    if (!shownThread || hf.stale || !isHandoffExcerptConfirmed(threadId)) {
      setNotice(
        hf.stale
          ? '새 메일이 도착했습니다. 최신 메일에서 넘길 내용을 다시 확인해 주세요.'
          : '넘길 내용을 확인하고 확인란에 먼저 표시해 주세요.',
        true
      );
      return;
    }
    var dueVal = hf.dueMode === 'undecided' ? '' : String(hf.due || '').trim();
    var dueExact = hf.dueMode === 'exact' && isExactIsoDate(dueVal);
    var payload = {
      threadId: threadId,
      to: hf.to || HANDOFF_TARGETS[0],
      conditions: String(hf.conditions || '').trim(),
      next: String(hf.next || '').trim(),
      due: dueVal,
      dueMode: dueExact ? 'exact' : (dueVal ? 'text' : 'undecided'),
      dueState: dueExact ? 'exact' : (dueVal ? 'text' : 'undecided'),
      reference: String(hf.reference || '').trim()
    };
    if (shownThread.evidenceId !== undefined && shownThread.evidenceId !== null) {
      payload.evidenceId = shownThread.evidenceId;
    }
    var submittedForm = JSON.stringify(hf);
    runAction('handoff', payload, payload.to + '에게 넘겼습니다.', false).then(function (ok) {
      if (ok && state.handoffForms[threadId]?.loadedEvidenceId === payload.evidenceId &&
          JSON.stringify(state.handoffForms[threadId]) === submittedForm) {
        if (state.handoffFilter !== 'all' && state.handoffFilter !== payload.to) {
          state.handoffFilter = 'all';
        }
        state.handoffForms[threadId] = createEmptyHandoffForm(getShownHandoffThread(threadId));
        var made = (state.data.handoffs || []).filter(function (h) {
          return h.threadId === threadId && h.to === payload.to;
        }).sort(function (a, b) {
          return toMs(b.createdAt || b.updatedAt) - toMs(a.createdAt || a.updatedAt);
        })[0];
        if (made) {
          state.handoffMode = 'item';
          state.handoffItemId = made.id;
        }
        renderHandoffFormHeader();
        renderHandoffFormFields();
        renderHandoffList();
        renderHandoffPicker();
        renderHandoffDetail();
        revealCurrent('handoff');
        syncInteractiveLocks();
      }
    });
  });
  refs.handoffSubmitBtn = submitBtn;
  act.appendChild(submitBtn);
  refs.handoffFormFields.appendChild(sec);
  dock(refs.handoffEditorSection, act, false);
  dock(refs.handoffEditorSection, helpLine([[['Ctrl', 'Enter'], '인계 보내기']]), false);
  syncInteractiveLocks();
}

function ensureHandoffSelection() {
  var list = visibleHandoffs();
  if (state.handoffItemId && list.some(function (h) { return h.id === state.handoffItemId; })) return;
  state.handoffItemId = list.length ? list[0].id : null;
}

var lastHandoffDetailKey = null;
function renderHandoffDetail() {
  var editor = state.handoffMode === 'editor' && Boolean(state.handoffThreadId);
  if (!editor) {
    state.handoffMode = 'item';
    ensureHandoffSelection();
  }
  refs.handoffEditorSection.hidden = !editor;
  refs.handoffItemRegion.hidden = editor;
  var item = editor ? null : findHandoff(state.handoffItemId);
  var key = editor ? 'e:' + state.handoffThreadId : (item ? 'h:' + item.id : '');
  var same = key === lastHandoffDetailKey;
  var pane = refs.handoffDetail;
  var top = pane.scrollTop;
  keepFocus(refs.handoffItemRegion, function () {
    clearNode(refs.handoffItemRegion);
    if (!editor) refs.handoffItemRegion.appendChild(item ? buildHandoffItem(item, !same) : handoffEmpty());
  });
  if (same) {
    pane.scrollTop = top;
  } else {
    pane.scrollTop = 0;
    if (editor) {
      refs.handoffEditorSection.classList.remove('enter');
      void refs.handoffEditorSection.offsetWidth;
      refs.handoffEditorSection.classList.add('enter');
    }
  }
  lastHandoffDetailKey = key;
  updateSheetNav();
}

function handoffEmpty() {
  var w = el('div', 'd-wrap d-empty');
  var h = el('h2', 'd-h');
  h.appendChild(document.createTextNode('메일을 고르면'));
  h.appendChild(el('b', '', '인계서를 씁니다.'));
  w.appendChild(h);
  w.appendChild(el('p', 'd-lead', handoffPickList().length
    ? '왼쪽 아래 넘길 수 있는 메일에서 하나를 고르면 받는 담당과 할 일, 기한을 적어 직원에게 넘길 수 있습니다.'
    : '답장할 메일이 오면 여기서 바로 직원에게 넘길 수 있습니다.'));
  return w;
}

function buildHandoffItem(item, entering) {
  var finished = isHandoffFinished(item);
  var accepted = isHandoffAccepted(item);
  var current = hasCurrentEvidence(item);
  var busy = state.busyCount > 0;
  var w = el('div', 'd-wrap' + (entering ? ' enter' : ''));

  var k = el('p', 'd-k');
  k.appendChild(el('span', finished ? '' : (current ? 'on' : 'late'), handoffStateLabel(item)));
  if (item.to) k.appendChild(el('span', '', item.to));
  var when = fmtWhen(item.updatedAt || item.createdAt);
  if (when) k.appendChild(el('span', 'n', when));
  w.appendChild(k);
  w.appendChild(el('h2', 'd-h', handoffSubject(item)));
  w.appendChild(el('p', 'd-lead', finished
    ? '마무리한 인계입니다.'
    : (!current
      ? '이전 메일을 기준으로 넘긴 일입니다. 메일 목록에서 최신 문의를 확인한 뒤 다시 넘겨 주세요.'
      : (accepted ? '담당자가 접수했습니다. 일을 마치면 인계 완료를 눌러 주세요.' : '담당자가 아직 접수하지 않았습니다.'))));

  var sec = el('section', 'd-sec');
  sec.appendChild(secHead('맡긴 일'));
  var dueText = item.due ? (isExactIsoDate(item.due) ? formatKoreanTime(item.due) + '까지' : item.due) : '정하지 않음';
  sec.appendChild(tabRows([
    ['받는 담당', item.to || '-'],
    ['다음 할 일', item.next || '-'],
    ['기한', dueText],
    ['조건', item.conditions || '-'],
    ['참고 자료', item.reference || '-']
  ]));
  w.appendChild(sec);

  if (item.request) {
    var reqSec = el('section', 'd-sec');
    reqSec.appendChild(secHead('손님 요청'));
    reqSec.appendChild(el('blockquote', 'd-quote', item.request));
    w.appendChild(reqSec);
  }

  if (!current) {
    var oldSec = el('section', 'd-sec');
    oldSec.appendChild(secHead('그때 확인한 발췌문'));
    oldSec.appendChild(el('blockquote', 'd-quote', item.excerpt || '-'));
    w.appendChild(oldSec);
  }

  var act = el('div', 'd-btns actions');
  var primaryLabel = '';
  function addBtn(label, cls, fk, fn, primary) {
    var b = el('button', cls, label);
    b.type = 'button';
    b.disabled = busy;
    b.setAttribute('data-fk', fk);
    if (primary) {
      b.setAttribute('data-primary', '');
      primaryLabel = label;
    }
    b.addEventListener('click', fn);
    act.appendChild(b);
    return b;
  }
  if (current) {
    if (!accepted && !finished) {
      // 접수와 완료는 되돌릴 수 없어 Ctrl Enter의 대상에서 뺀다
      addBtn('인계 접수', 'go', 'ho-accept', function () {
        runAction('accept', { id: item.id }, '인계를 접수했습니다. 이제 일을 시작할 수 있습니다.', false);
      }, false);
    }
    if (item.to === '견적 담당') {
      var currentMail = findThread(item.threadId);
      if (currentMail && item.evidenceId && currentMail.evidenceId === item.evidenceId) {
        var quoteFirst = accepted && !finished;
        addBtn('이 문의로 견적 작성', quoteFirst ? 'go' : '', 'ho-quote', function () { openQuoteFromHandoff(item); }, quoteFirst);
      }
    }
    if (accepted && !finished) {
      var finishFirst = item.to !== '견적 담당';
      addBtn('인계 완료', finishFirst ? 'go' : '', 'ho-finish', function () {
        runAction('finish', { id: item.id }, '인계를 완료했습니다.', false);
      }, false);
    }
  }
  if (listedThread(item.threadId)) {
    var mailBtn = el('button', '', '답장할 메일에서 보기');
    mailBtn.type = 'button';
    mailBtn.setAttribute('data-fk', 'ho-mail');
    mailBtn.addEventListener('click', function () { selectThread(item.threadId, { open: true }); });
    act.appendChild(mailBtn);
  }
  if (act.firstChild) w.appendChild(act);
  if (current && item.to === '견적 담당') {
    var mailNow = findThread(item.threadId);
    if (!mailNow || !item.evidenceId || mailNow.evidenceId !== item.evidenceId) {
      w.appendChild(el('p', 'd-note', '메일 목록에서 최신 문의를 확인한 뒤 견적을 작성해 주세요.'));
    }
  }

  if (accepted || finished) {
    var docDetails = el('details', '');
    var docKey = String(item.id || (String(item.threadId || '') + ':' + String(item.to || '')));
    docDetails.open = Boolean(state.openHandoffDocs[docKey]);
    docDetails.addEventListener('toggle', function () {
      state.openHandoffDocs[docKey] = docDetails.open;
    });
    docDetails.appendChild(el('summary', '', '인계문 보기'));
    var docTextarea = el('textarea', '');
    docTextarea.readOnly = true;
    docTextarea.rows = 6;
    docTextarea.name = 'handoffDocument';
    docTextarea.setAttribute('aria-label', '직원에게 전달할 인계문');
    docTextarea.value = handoffDocText(item);
    docDetails.appendChild(docTextarea);
    var docAct = el('div', 'actions');
    var docCopy = el('button', 'btn s', '인계문 복사');
    docCopy.type = 'button';
    docCopy.setAttribute('data-fk', 'ho-doc-copy');
    docCopy.addEventListener('click', function () { copyText(handoffDocText(item), docCopy, '인계문을 복사했습니다.'); });
    docAct.appendChild(docCopy);
    docDetails.appendChild(docAct);
    w.appendChild(docDetails);
  }

  w.appendChild(helpLine([
    primaryLabel ? [['Ctrl', 'Enter'], primaryLabel] : null,
    [['J', 'K'], '다음과 이전 인계']
  ]));
  return w;
}

function selectHandoffItem(id, opts) {
  opts = opts || {};
  var picked = findHandoff(id);
  if (!picked) return;
  if (state.handoffFilter !== 'all' && picked.to !== state.handoffFilter) state.handoffFilter = 'all';
  state.handoffMode = 'item';
  state.handoffItemId = id;
  if (state.activeTab !== 'handoff') {
    state.activeTab = 'handoff';
    state.sheet = false;
    closeCtx();
    syncTabVisibility();
    renderTopRegion();
  }
  renderHandoffList();
  renderHandoffPicker();
  renderHandoffDetail();
  revealCurrent('handoff');
  if (opts.open) setSheet(true);
  updateSheetNav();
}

function handoffMenu(id) {
  var item = findHandoff(id);
  if (!item) return [];
  var finished = isHandoffFinished(item);
  var accepted = isHandoffAccepted(item);
  var current = hasCurrentEvidence(item);
  var busy = isLocked();
  var items = [{ label: '열기', run: function () { selectHandoffItem(id, { open: true }); } }];
  if (current && !accepted && !finished) {
    items.push({ label: '인계 접수', disabled: busy, run: function () { runAction('accept', { id: id }, '인계를 접수했습니다. 이제 일을 시작할 수 있습니다.', false); } });
  }
  if (current && accepted && !finished) {
    items.push({ label: '인계 완료', disabled: busy, run: function () { runAction('finish', { id: id }, '인계를 완료했습니다.', false); } });
  }
  if (current && item.to === '견적 담당') {
    var mail = findThread(item.threadId);
    if (mail && item.evidenceId && mail.evidenceId === item.evidenceId) {
      items.push({ label: '이 문의로 견적 작성', disabled: busy, run: function () { openQuoteFromHandoff(findHandoff(id) || item); } });
    }
  }
  if (listedThread(item.threadId)) {
    items.push({ label: '답장할 메일에서 보기', run: function () { selectThread(item.threadId, { open: true }); } });
  }
  if (accepted || finished) {
    items.push({ sep: true });
    items.push({ label: '인계문 복사', run: function () { copyText(handoffDocText(findHandoff(id) || item), null, '인계문을 복사했습니다.'); } });
  }
  return items;
}
