var REPEAT_UNIT_OPTIONS = ['편', '개', '장', '건', '세트', '부', '종'];

function findRememberedQuote() {
  var quotes = (state.data && state.data.quotes) || [];
  for (var i = 0; i < quotes.length; i++) {
    if (quotes[i] && quotes[i].repeatMethod) {
      return quotes[i];
    }
  }
  return null;
}

function canRememberQuote(q, linkedThread) {
  if (!q || !linkedThread) return false;
  if (q.evidenceId == null || q.evidenceId === '' || linkedThread.evidenceId == null || linkedThread.evidenceId === '') {
    return false;
  }
  var targetEvidenceId = String(linkedThread.evidenceId);
  if (String(q.evidenceId) !== targetEvidenceId) return false;
  var sameEvidenceQuotes = (getQuotesForThread(q.threadId) || []).filter(function (item) {
    return item && item.evidenceId != null && item.evidenceId !== '' && String(item.evidenceId) === targetEvidenceId;
  });
  var latest = sameEvidenceQuotes[0];
  return Boolean(latest && latest.id === q.id);
}

function getQuoteTaxLabel(taxMode) {
  for (var i = 0; i < TAX_OPTIONS.length; i++) {
    if (TAX_OPTIONS[i].value === taxMode) {
      return TAX_OPTIONS[i].label;
    }
  }
  return taxMode || '미정';
}

function getReplyFormatLabel(replyFormat) {
  return replyFormat === 'items' ? '항목형' : '문장형';
}

function createRepeatControls(q) {
  var savedMethod = q.repeatMethod || null;
  var disabled = state.busyCount > 0;

  var unitId = 'repeat-unit-' + q.id;
  var unitWrap = el('div', '');
  var unitLabel = el('label', '', '수량 단위');
  unitLabel.htmlFor = unitId;
  var unitSelect = el('select', '');
  unitSelect.id = unitId;
  unitSelect.name = 'unit';
  var initialUnit = savedMethod && savedMethod.unit ? savedMethod.unit : REPEAT_UNIT_OPTIONS[0];
  for (var i = 0; i < REPEAT_UNIT_OPTIONS.length; i++) {
    var opt = el('option', '', REPEAT_UNIT_OPTIONS[i]);
    opt.value = REPEAT_UNIT_OPTIONS[i];
    if (REPEAT_UNIT_OPTIONS[i] === initialUnit) {
      opt.selected = true;
    }
    unitSelect.appendChild(opt);
  }
  unitSelect.disabled = disabled;
  unitWrap.appendChild(unitLabel);
  unitWrap.appendChild(unitSelect);

  var revId = 'repeat-revisions-' + q.id;
  var revWrap = el('div', '');
  var revLabel = el('label', '', '기준 수정 횟수');
  revLabel.htmlFor = revId;
  var revInput = el('input', '');
  revInput.id = revId;
  revInput.name = 'includedRevisions';
  revInput.type = 'number';
  revInput.min = '0';
  revInput.step = '1';
  revInput.required = true;
  revInput.value = savedMethod && savedMethod.includedRevisions !== undefined && savedMethod.includedRevisions !== null
    ? String(savedMethod.includedRevisions)
    : '';
  revInput.disabled = disabled;
  revWrap.appendChild(revLabel);
  revWrap.appendChild(revInput);

  return { unitWrap: unitWrap, unitSelect: unitSelect, revWrap: revWrap, revInput: revInput };
}

function buildRepeatMethodForm(q, linkedThread, source) {
  var form = el('form', '');
  form.noValidate = true;

  var fmtWon = function (v) {
    return v != null && v !== '' && isFinite(Number(v)) ? Number(v).toLocaleString('ko-KR') + '원' : '-';
  };
  var fmtMin = function (v) {
    return v != null && v !== '' && isFinite(Number(v)) ? String(Number(v)) + '분' : '-';
  };
  var scopeText = q.scope != null && String(q.scope).trim() !== '' ? String(q.scope).trim() : '미지정';
  var summaryText = '납품 범위 ' + scopeText
    + ', 시간당 ' + fmtWon(q.hourlyRate)
    + ', 수량 한 단위당 제작 ' + fmtMin(q.buildMinutes)
    + ', 한 단위당 수정 ' + fmtMin(q.revisionMinutes)
    + ', 수량 한 단위의 직접 생성비 ' + fmtWon(q.directCost) + ' 및 외주비 ' + fmtWon(q.subcontractCost)
    + ', 작업 전체의 구독료 배분액 ' + fmtWon(q.allocation)
    + ', 세금 ' + (getQuoteTaxLabel(q.taxMode) || '-')
    + ', 답장 형식 ' + (getReplyFormatLabel(q.replyFormat) || '-');
  form.appendChild(el('p', 'muted', summaryText + ' 기준으로 기억합니다. 손님마다 다른 납기와 조건은 매번 새 문의에서 읽습니다.'));

  var savedMethod = q.repeatMethod || null;
  if (source && source.id !== q.id) {
    form.appendChild(el('p', 'notice', '확정하면 기존(' + (source.title || '이전 견적') + ') 대신 이 견적으로 회원 가격표를 교체합니다.'));
  } else if (savedMethod) {
    var curRev = savedMethod.includedRevisions != null ? String(savedMethod.includedRevisions) : '0';
    form.appendChild(el('p', 'muted', '이미 기억한 견적입니다. 저장된 단위 ' + (savedMethod.unit || '-') + ', 기준 수정 횟수 ' + curRev + '회'));
  } else {
    form.appendChild(el('p', 'muted', '확정하면 이 단가와 답장 형식을 다음 견적에 쓸 방식으로 기억합니다.'));
  }

  var controls = createRepeatControls(q);
  form.appendChild(controls.unitWrap);
  form.appendChild(controls.revWrap);

  var errEl = el('p', 'muted', '');
  errEl.hidden = true;
  form.appendChild(errEl);
  controls.revInput.addEventListener('input', function () {
    errEl.textContent = '';
    errEl.hidden = true;
  });

  var actRow = el('div', 'actions');
  var saveBtn = el('button', '', '방식 확정 저장');
  saveBtn.type = 'submit';
  saveBtn.name = 'confirmRepeatMethod';
  saveBtn.disabled = state.busyCount > 0;
  actRow.appendChild(saveBtn);
  form.appendChild(actRow);

  form.addEventListener('submit', function (evt) {
    evt.preventDefault();
    if (state.busyCount > 0) return;
    var rawVal = String(controls.revInput.value || '').trim();
    var revNum = Number(rawVal);
    var badInput = Boolean(controls.revInput.validity && controls.revInput.validity.badInput);
    if (badInput || rawVal === '' || !isFinite(revNum) || revNum < 0 || Math.floor(revNum) !== revNum) {
      errEl.textContent = rawVal === '' && !badInput
        ? '기준 수정 횟수를 입력해 주세요.'
        : '기준 수정 횟수는 0 이상의 정수로 입력해 주세요.';
      errEl.hidden = false;
      controls.revInput.focus();
      return;
    }
    runAction('rememberQuote', {
      threadId: q.threadId,
      evidenceId: linkedThread.evidenceId,
      quoteId: q.id,
      expectedMethodId: source && source.repeatMethod ? (source.repeatMethod.id || '') : '',
      unit: controls.unitSelect.value,
      includedRevisions: revNum === 0 ? 0 : revNum
    }, '방식을 기억했습니다.', false);
  });

  return form;
}

function renderRepeatMethodControl(q, linkedThread, drafts) {
  var hasSaved = Boolean(q && q.repeatMethod);
  var eligible = canRememberQuote(q, linkedThread);
  if (!hasSaved && !eligible) {
    return null;
  }
  var wrap = el('div', '');
  if (hasSaved) {
    var savedRevText = q.repeatMethod.includedRevisions != null ? String(q.repeatMethod.includedRevisions) + '회' : '-';
    wrap.appendChild(el('p', 'muted', '기억한 방식: 수량 단위 ' + (q.repeatMethod.unit || '-') + ', 기준 수정 횟수 ' + savedRevText));
  }
  if (!eligible) {
    return wrap;
  }
  var source = findRememberedQuote();
  var details = el('details', '');
  var key = JSON.stringify([q.id, linkedThread.evidenceId, source && source.repeatMethod.id]);
  details.dataset.repeatDraft = key;
  details.appendChild(el('summary', '', '이 견적 방식 기억하기'));
  details.appendChild(buildRepeatMethodForm(q, linkedThread, source));
  var previous = drafts.get(key);
  if (previous) {
    details.open = previous.open;
    details.querySelector('[name="unit"]').value = previous.unit;
    details.querySelector('[name="includedRevisions"]').value = previous.revisions;
  }
  wrap.appendChild(details);
  return wrap;
}

var drafts = new Map();
function renderQuotesList() {
  var openHistory = new Set(Array.from(refs.quotesListRegion.querySelectorAll('details[data-quote-history][open]')).map(function (entry) { return entry.dataset.quoteHistory; }));
  var focusKey, focusName;
  refs.quotesListRegion.querySelectorAll('details[data-repeat-draft]').forEach(function (details) {
    var focused = document.activeElement;
    if (details.contains(focused) && (focused.name === 'unit' || focused.name === 'includedRevisions')) {
      focusKey = details.dataset.repeatDraft;
      focusName = focused.name;
    }
    drafts.set(details.dataset.repeatDraft, { open: details.open, unit: details.querySelector('[name="unit"]').value,
      revisions: details.querySelector('[name="includedRevisions"]').value });
  });
  var storedQuotes = (state.data && state.data.quotes) || [];
  var currentRemembered = findRememberedQuote();
  var currentRepeatMethodId = currentRemembered && currentRemembered.repeatMethod && currentRemembered.repeatMethod.id;
  var validDraftKeys = new Set();
  storedQuotes.forEach(function (q) {
    if (!q) return;
    var thread = findThread(q.threadId);
    if (thread && thread.evidenceId && thread.evidenceId !== q.evidenceId) {
      return;
    }
    validDraftKeys.add(JSON.stringify([q.id, q.evidenceId, currentRepeatMethodId]));
  });
  Array.from(drafts.keys()).forEach(function (key) {
    if (!validDraftKeys.has(key)) {
      drafts.delete(key);
    }
  });
  clearNode(refs.quotesListRegion);

  var orphan = state.quoteView === 'orphan' && state.quoteOrphanId;
  var targetId = orphan ? state.quoteOrphanId : (state.quoteView === 'thread' ? state.quoteThreadId : null);
  if (!targetId) return;
  var quotes = getQuotesForThread(targetId);
  if (!quotes.length) return;

  var sec = el('section', 'd-sec');
  var savedHead = secHead('저장한 견적', quotes.length > 1 ? '모두 ' + quotes.length + '개' : '');
  if (!orphan && state.quoteThreadId === targetId) {
    var editBtn = el('button', 'd-edit', '견적 고치기');
    editBtn.type = 'button';
    editBtn.setAttribute('data-fk', 'q-edit');
    editBtn.addEventListener('click', function () {
      var field = refs.quoteFormFields && refs.quoteFormFields.querySelector('input:not([type=hidden]):not([disabled]), textarea:not([disabled])');
      if (!field) return;
      var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      field.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
      field.focus({ preventScroll: true });
    });
    savedHead.appendChild(editBtn);
  }
  sec.appendChild(savedHead);
  var shownMain = false;
  quotes.forEach(function (q, index) {
    var linkedThread = findThread(q.threadId);
    var current = hasCurrentEvidence(q) && getQuotesForThread(q.threadId).find(hasCurrentEvidence)?.id === q.id;
    var asMain = current || (orphan && index === 0 && !shownMain);
    if (asMain) {
      shownMain = true;
      sec.appendChild(quoteCard(q, current, current ? linkedThread : null));
      return;
    }
    var old = el('details', 'd-old');
    old.dataset.quoteHistory = q.id;
    old.open = openHistory.has(q.id);
    var oldLabel = orphan || hasCurrentEvidence(q) ? '이전 견적 ' : '이전 메일 기준 견적 ';
    var oldWhen = fmtWhen(q.createdAt);
    old.appendChild(el('summary', '', oldLabel.trim() + ', ' + (oldWhen ? oldWhen + ' 저장, ' : '') + formatTotal(q.total)));
    old.appendChild(quoteCard(q, false, null));
    sec.appendChild(old);
  });
  refs.quotesListRegion.appendChild(sec);

  if (focusKey) {
    var restored = Array.from(refs.quotesListRegion.querySelectorAll('details[data-repeat-draft]')).find(function (details) {
      return details.open && details.dataset.repeatDraft === focusKey;
    });
    if (restored) restored.querySelector('[name="' + focusName + '"]').focus({preventScroll:true});
  }
}

function quoteCard(q, current, linkedThread) {
  var card = el('div', 'd-card');
  card.appendChild(el('p', 'c-t', q.title || '견적 초안'));
  var sub = [];
  var saved = fmtWhen(q.createdAt);
  if (saved) sub.push(saved + ' 저장');
  if ((q.version || 1) > 1) sub.push((q.version - 1) + '번 고침');
  if (q.referenceTitle) sub.push(q.referenceTitle + ' 작업 기준');
  card.appendChild(el('p', 'c-sub', sub.join(', ')));
  var rows = [
    ['공급가액', formatSubtotal(q.subtotal), 'n'],
    ['부가세', formatTax(q.tax), 'n'],
    ['합계', formatTotal(q.total), 'n sum']
  ];
  if (q.deadline) rows.push(['납기', isExactIsoDate(q.deadline) ? formatKoreanTime(q.deadline) + '까지' : q.deadline]);
  if (q.terms) rows.push(['조건', q.terms]);
  card.appendChild(tabRows(rows));

  if (q.replyDraft) {
    var box = el('div', 'd-draft');
    box.appendChild(el('div', 'd-txt', q.replyDraft));
    var bar = el('div', 'd-bar');
    var sends = Boolean(current && linkedThread && !isDemoMode() && getThreadBucket(linkedThread) === 'action' && linkedThread.sentQuoteReply !== true);
    bar.appendChild(el('span', 'd-hint', sends ? '견적을 담은 답장입니다. 솔리오의 「오늘」에서 보냅니다.' : current ? '견적을 담은 답장입니다.' : '그때 만든 답장 초안입니다.'));
    var copyBtn = el('button', current && !sends ? 'btn s go' : 'btn s', '답장 복사');
    copyBtn.type = 'button';
    copyBtn.setAttribute('data-fk', 'qcopy:' + q.id);
    copyBtn.addEventListener('click', function () { copyText(q.replyDraft, copyBtn, '답장 초안을 복사했습니다.'); });
    bar.appendChild(copyBtn);
    if (sends) bar.appendChild(todayButton(linkedThread.id, 'btn s go'));
    box.appendChild(bar);
    card.appendChild(box);
  }

  var repeatControl = renderRepeatMethodControl(q, current ? linkedThread : null, drafts);
  if (repeatControl) {
    card.appendChild(repeatControl);
  }

  return card;
}
