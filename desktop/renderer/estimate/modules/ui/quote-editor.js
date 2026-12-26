var repeatStates = {};
var repeatReqSeq = 0;

function renderRepeat(container, thread) {
  function parseVal(raw, bad) {
    if (bad) return { present: true, invalid: true, token: '!' };
    var s = String(raw == null ? '' : raw).trim();
    if (s === '') return { present: false, token: '' };
    var n = Number(s);
    return Number.isFinite(n) ? { present: true, value: n, token: 'n:' + n } : { present: true, value: s, token: 's:' + s };
  }

  function getCtx(threadId) {
    var live = findThread(threadId);

    // 최신 고객 요청 뒤에 답장을 보낸 문의는 반복 견적 칸을 열지 않는다. 일반 견적 작성과 답장 초안은 그대로 보인다.
    if (!live || live.awaitingEvidence || live.needsReceiptReview === true || !live.evidenceId || live.sentQuoteReply === true || live.repliedSinceRequest !== false) return null;
    if (live.kind !== 'quote' || ['reply','draft','promise'].indexOf(normalizeThreadStatus(live)) === -1) return null;
    var active = ((state.data && state.data.quotes) || []).find(function (q) { return q && q.repeatMethod; });
    var rm = active && active.repeatMethod;
    var methodId = !rm ? '' : (typeof rm === 'string' ? rm : String(rm.id || rm.methodId || active.methodId || active.id || ''));
    if (!active || !methodId || (active.threadId === live.id && live.canRepeatSameThread !== true)) return null;
    var ev = live.evidence;
    var evidenceId = live.evidenceId != null && live.evidenceId !== ''
      ? String(live.evidenceId)
      : String((ev && (ev.id || ev.evidenceId)) || live.latestEvidenceId || live.currentEvidenceId || '');
    var scope = (rm && rm.source && rm.source.scope) || (rm && rm.scope) || (active.source && active.source.scope) || active.scope || '';
    return { threadId: live.id, evidenceId: evidenceId, methodId: methodId, scope: scope, unit: rm.unit || '개', key: JSON.stringify([live.id, evidenceId, methodId, getThreadEvidenceKey(live)]) };
  }

  var ctx = container && thread && getCtx(thread.id);
  for (const key of Object.keys(repeatStates)) {
    var saved = repeatStates[key];
    var id = saved && saved.threadId;
    var current = id ? getCtx(id) : null;
    if (current) {
      if (current.key !== key) delete repeatStates[key];
    } else if (
      id &&
      state.quoteThreadCache &&
      state.quoteThreadCache[id] &&
      (state.quoteThreadCache[id].awaitingEvidence ||
        (findThread(id) && findThread(id).awaitingEvidence) ||
        (!findThread(id) &&
          state.data &&
          state.data.hasMore === true &&
          (state.data.checkedThreadIds || []).indexOf(id) === -1))
    ) {
      saved.loading = false;
      saved.reqId = ++repeatReqSeq;
      saved.valid = false;
      saved.preview = null;
      saved.confirmTitle = false;
      saved.askedTitle = false;
      saved.previewOpts = {};
    } else {
      delete repeatStates[key];
    }
  }
  if (!ctx) {
    // 기억한 방식이 있는데 보낸 답장 때문에 반복 견적이 닫힌 문의에는 까닭을 한 줄로 알린다(0.5.8 — 접수 인사만 보냈어도 닫힌다).
    var lockedLive = container && thread && findThread(thread.id);
    var hasMethod = ((state.data && state.data.quotes) || []).some(function (q) { return q && q.repeatMethod; });
    if (lockedLive && hasMethod && lockedLive.kind === 'quote' && lockedLive.repliedSinceRequest === true && lockedLive.sentQuoteReply !== true) {
      var lockedNote = el('div', 'notice');
      lockedNote.textContent = '손님 요청 뒤에 보낸 답장이 있어 이 문의에는 「지난번처럼 해줘」를 쓰지 않습니다. 보낸 답장과 맞게 아래에서 견적을 정해 주세요.';
      container.appendChild(lockedNote);
    }
    return;
  }
  var st = repeatStates[ctx.key] || (repeatStates[ctx.key] = {
    key: ctx.key, threadId: ctx.threadId, reqId: 0, loading: false, preview: null, valid:false,
    askedRev: false, askedAlloc: false, rev: '', alloc: '', revBad: false, allocBad: false,
    previewKey: '|', previewOpts: {}
  });
  var box = el('div', 'notice');
  st.box = box;
  container.appendChild(box);

  function inputKey() {
    return (st.askedRev ? parseVal(st.rev, st.revBad).token : '') + '|' + (st.askedAlloc ? parseVal(st.alloc, st.allocBad).token : '') + '|' + (st.askedTitle && st.confirmTitle ? '1' : '0');
  }

  function canSave() {
    var cur = getCtx(ctx.threadId);
    var p = st.preview;
    if (!cur || cur.key !== st.key || state.busyCount > 0 || st.loading || !st.valid || !p || !p.canSave) return false;
    if (p.threadId !== cur.threadId || String(p.evidenceId || '') !== cur.evidenceId || String(p.methodId || '') !== cur.methodId) return false;
    return inputKey() === st.previewKey;
  }

  function makeBtn(label, name, disabled, onClick) {
    var b = el('button', '', label);
    b.type = 'button';
    b.name = name;
    b.setAttribute('aria-label', label);
    b.disabled = disabled;
    b.addEventListener('click', onClick);
    return b;
  }

  function makeInput(label, name, val, onChange) {
    var id = 'repeat-' + name;
    var wrap = el('label', '', label);
    wrap.htmlFor = id;
    var inp = el('input', '');
    inp.id = id;
    inp.type = 'number';
    inp.step = 'any';
    inp.name = name;
    inp.value = val;
    inp.disabled = state.busyCount > 0 || st.loading;
    inp.addEventListener('input', function () { onChange(inp.value, Boolean(inp.validity && inp.validity.badInput)); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); requestPreview(); } });
    wrap.appendChild(inp);
    return wrap;
  }

  function requestPreview() {
    var cur = getCtx(ctx.threadId);
    if (!cur || cur.key !== st.key || state.busyCount > 0 || st.loading) return;
    var r = st.askedRev ? parseVal(st.rev, st.revBad) : { present: false, token: '' };
    var a = st.askedAlloc ? parseVal(st.alloc, st.allocBad) : { present: false, token: '' };
    if (r.invalid || a.invalid) return setNotice('숫자 형식을 확인해 주세요.', true);
    var payload = { threadId: cur.threadId, evidenceId: cur.evidenceId, methodId: cur.methodId };
    if (r.present) payload.revisionMinutes = r.value;
    if (a.present) payload.allocation = a.value;
    var c = Boolean(st.askedTitle && st.confirmTitle);
    if (c) payload.confirmedTitle = true;
    var sentKey = r.token + '|' + a.token + '|' + (c ? '1' : '0');
    if (payload.confirmedTitle === true) payload.titleConfirmationKey = st.preview && st.preview.titleConfirmationKey;
    var reqId = ++repeatReqSeq;
    st.reqId = reqId;
    st.loading = true;
    st.valid = false;
    st.redraw();
    api.action('repeatPreview', payload).then(function (res) {
      if (repeatStates[st.key] !== st || st.reqId !== reqId) return;
      st.loading = false;
      var latest = getCtx(cur.threadId);
      if (!latest || latest.key !== st.key) return;
      var p = res && res.preview;
      if (!res || !res.ok || !p) {
        setNotice((res && res.message) || '미리보기를 불러오지 못했습니다.', true);
        if (res && res.code === 'STALE') void loadSnapshotQuietly();
        return st.redraw();
      }
      if (p.threadId !== cur.threadId || String(p.evidenceId || '') !== cur.evidenceId || String(p.methodId || '') !== cur.methodId) {
        void loadSnapshotQuietly();
        return st.redraw();
      }
      if (state.noticeError) setNotice('', false);
      st.preview = p;
      st.valid = true;
      st.askedRev = Boolean(st.askedRev || p.needsRevisionMinutes);
      st.askedAlloc = Boolean(st.askedAlloc || p.needsAllocation);
      st.previewKey = sentKey;
      st.askedTitle = Boolean(st.askedTitle || p.needsTitleConfirmation);
      st.previewOpts = { revPresent: r.present, rev: r.value, allocPresent: a.present, alloc: a.value, confirmedTitle: c };
      st.redraw();
    }, function (err) {
      if (repeatStates[st.key] !== st || st.reqId !== reqId) return;
      st.loading = false;
      var latest = getCtx(cur.threadId);
      if (!latest || latest.key !== st.key) return;
      setNotice((err && err.message) || '미리보기를 불러오지 못했습니다.', true);
      st.redraw();
    });
  }

  st.redraw = function () {
    var target = st.box;
    if (!target || !target.parentNode) return;
    clearNode(target);
    var cur = getCtx(ctx.threadId);
    if (!cur || cur.key !== st.key) return target.remove();
    var busy = state.busyCount > 0 || st.loading;
    var headRow = el('div', 'row');
    if (cur.scope) headRow.appendChild(el('span', 'muted', '기준 범위: ' + cur.scope));
    headRow.appendChild(makeBtn('지난번처럼 해줘', 'repeatPreview', busy, requestPreview));
    target.appendChild(headRow);
    var p = st.preview;
    if (!p) return;
    var resultBlock = el('div', '');
    var draft = el('div', '', p.replyDraft || '');
    draft.style.whiteSpace = 'pre-line';
    resultBlock.appendChild(draft);
    if (Array.isArray(p.notes) && p.notes.length) {
      var ul = el('ul', 'muted');
      for (var i = 0; i < p.notes.length; i++) ul.appendChild(el('li', '', p.notes[i]));
      resultBlock.appendChild(ul);
    }
    target.appendChild(resultBlock);
    var pending = el('p', 'muted', st.loading ? '견적을 다시 계산하고 있습니다.' : '현재 조건으로 다시 계산하면 답장 초안을 볼 수 있습니다.');
    target.appendChild(pending);
    var saveBtn = makeBtn('이 견적 초안 저장', 'saveRepeatedQuote', !canSave(), function () {
      if (!canSave()) { saveBtn.disabled = true; return; }
      var live = getCtx(ctx.threadId);
      if (!live || live.key !== st.key) return;
      var savePayload = {
        threadId: live.threadId, evidenceId: live.evidenceId, methodId: live.methodId,
        expectedQuoteId: p.expectedQuoteId, expectedDraft: p.replyDraft, previewKey: p.previewKey
      };
      if (st.previewOpts.revPresent) savePayload.revisionMinutes = st.previewOpts.rev;
      if (st.previewOpts.allocPresent) savePayload.allocation = st.previewOpts.alloc;
      if (st.previewOpts.confirmedTitle) savePayload.confirmedTitle = true;
      if (savePayload.confirmedTitle === true) savePayload.titleConfirmationKey = p.titleConfirmationKey;
      var savedInputKey = inputKey();
      Promise.resolve(runAction('saveRepeatedQuote', savePayload, '견적 초안을 저장했습니다.', false)).then(function (ok) {
        if (ok && repeatStates[st.key] === st && inputKey() === savedInputKey) { delete repeatStates[st.key]; renderQuoteFormHeader(); }
      });
    });
    function syncPreview() {
      resultBlock.hidden = st.loading || !st.valid || inputKey() !== st.previewKey;
      pending.hidden = !resultBlock.hidden;
      saveBtn.disabled = !canSave();
    }
    syncPreview();
    if (st.askedTitle) {
      var th = findThread(cur.threadId);

      var subjEl = el('div', 'muted', '제목: ' + ((th && th.subject) || ''));
      var reqEl = el('div', 'muted', '최근 메일 발췌문: ' + ((th && getThreadExcerpt(th)) || '메일함에서 원문을 확인해 주세요.'));
      reqEl.style.whiteSpace = 'pre-line';
      var chkRow = el('div', 'row');
      var chkWrap = el('label', '', '메일함에서 최신 원문을 읽고 제목에 별도 견적 조건이 없음을 확인했습니다');
      chkWrap.htmlFor = 'repeat-repeatConfirmTitle';
      var chk = el('input', '');
      chk.id = 'repeat-repeatConfirmTitle';
      chk.type = 'checkbox';
      chk.name = 'repeatConfirmTitle';
      chk.checked = Boolean(st.confirmTitle);
      chk.disabled = busy;
      var onChk = function () { st.confirmTitle = Boolean(chk.checked); syncPreview(); };
      chk.addEventListener('change', onChk);
      chk.addEventListener('input', onChk);
      chkWrap.appendChild(chk);
      chkRow.appendChild(chkWrap);
      target.appendChild(subjEl);
      target.appendChild(reqEl);
      target.appendChild(chkRow);
    }
    if (st.askedRev || st.askedAlloc || st.askedTitle) {
      var row = el('div', 'row');
      if (st.askedRev) row.appendChild(makeInput(cur.unit + '당 수정 시간(분)', 'repeatRevisionMinutes', st.rev, function (v, bad) { st.rev = v; st.revBad = bad; syncPreview(); }));
      if (st.askedAlloc) row.appendChild(makeInput('구독료 배분액(원)', 'repeatAllocation', st.alloc, function (v, bad) { st.alloc = v; st.allocBad = bad; syncPreview(); }));
      row.appendChild(makeBtn('다시 계산', 'repeatRecalculate', busy, requestPreview));
      target.appendChild(row);
    }
    target.appendChild(saveBtn);
  };

  st.redraw();
}

// 저장한 견적만 보던 문의가 메일 목록에 다시 들어오면 견적 작성으로 돌린다.
// 문의 목록과 지난 작업이 이 상태를 읽으므로 둘을 그리기 전에 부른다.
function recoverOrphanQuoteThread() {
  if (state.quoteView !== 'orphan') return false;
  if (!state.quoteOrphanId || !getQuotesForThread(state.quoteOrphanId).length) {
    state.quoteView = 'thread';
    return false;
  }
  var back = findThread(state.quoteOrphanId);
  if (!back) return false;
  state.quoteView = 'thread';
  state.quoteThreadId = back.id;
  state.quoteThreadCache[back.id] = back;
  ensureQuoteForm(back.id, back);
  renderQuoteFormFields();
  return true;
}

var lastQuoteDetailKey = null;
function renderQuoteFormHeader() {
  recoverOrphanQuoteThread();
  syncOriginalContext();
  var H = refs.quoteFormHeader;
  var orphan = state.quoteView === 'orphan';
  refs.quoteCalc.hidden = orphan;
  Array.prototype.forEach.call(refs.quoteDetailWrap.children, function (c) {
    if (c.classList.contains('d-dock')) c.hidden = orphan;
  });
  keepFocus(H, function () {
    clearNode(H);
    if (orphan) {
      buildOrphanHeader(H);
      return;
    }
    if (!state.quoteThreadId) {
      buildQuoteEmpty(H);
      return;
    }
    buildQuoteHeader(H);
  });
  var key = orphan ? 'orphan:' + state.quoteOrphanId : 'thread:' + (state.quoteThreadId || '');
  if (key !== lastQuoteDetailKey) {
    lastQuoteDetailKey = key;
    refs.quoteDetailWrap.classList.remove('enter');
    void refs.quoteDetailWrap.offsetWidth;
    refs.quoteDetailWrap.classList.add('enter');
    refs.quoteDetail.scrollTop = 0;
  }
  updateSheetNav();
}

function buildQuoteEmpty(H) {
  var w = el('div', 'd-empty');
  var h = el('h2', 'd-h');
  h.appendChild(document.createTextNode('견적 문의를 고르면'));
  h.appendChild(el('b', '', '계산 칸이 열립니다.'));
  w.appendChild(h);
  w.appendChild(el('p', 'd-lead', '지난 작업을 고르면 개당 시간과 비용이 채워지고, 저장하면 손님에게 보낼 답장 초안도 함께 만들어집니다.'));
  H.appendChild(w);
}

function buildOrphanHeader(H) {
  var quotes = getQuotesForThread(state.quoteOrphanId);
  var latest = quotes[0] || {};
  var k = el('p', 'd-k');
  k.appendChild(el('span', 'on', '저장한 견적'));
  if ((latest.version || 1) > 1) k.appendChild(el('span', 'n', (latest.version - 1) + '번 고침'));
  var when = fmtWhen(latest.createdAt);
  if (when) k.appendChild(el('span', 'n', when));
  H.appendChild(k);
  H.appendChild(el('h2', 'd-h', latest.subject || latest.title || '저장한 견적'));
  H.appendChild(el('p', 'd-lead', '지금 메일 목록에 없는 문의의 견적입니다. 메일함을 다시 확인하면 이어서 고칠 수 있습니다.'));
}

function buildQuoteHeader(H) {
  var thread = getShownQuoteThread(state.quoteThreadId);
  var form = ensureQuoteForm(state.quoteThreadId, thread);
  var bucket = thread ? getThreadBucket(thread) : '';

  var k = el('p', 'd-k');
  k.appendChild(el('span', 'on', '견적 작성'));
  if (thread) {
    k.appendChild(el('span', '', threadStatusLabel(thread)));
    if (thread.boxLabel) k.appendChild(el('span', '', thread.boxLabel));
    var when = fmtWhen(thread.lastAt);
    if (when) k.appendChild(el('span', 'n', when));
  }
  H.appendChild(k);
  H.appendChild(el('h2', 'd-h', thread && thread.subject ? thread.subject : '선택한 문의'));
  if (thread && thread.request && bucket !== 'waiting_done' && bucket !== 'excluded') {
    H.appendChild(el('blockquote', 'd-quote', thread.request));
  }
  if (form.referenceId) {
    var jobs = state.data.jobs || [];
    var refName = '고른 지난 작업';
    for (var i = 0; i < jobs.length; i++) {
      if (jobs[i].id === form.referenceId && jobs[i].title) {
        refName = jobs[i].title;
      }
    }
    H.appendChild(el('p', 'd-note', refName + '의 시간과 비용으로 채웠습니다.'));
  }

  var quoteChoicePanel = null;
  if (thread) {
    var rightAct = el('div', 'd-btns actions');
    var handoffBtn = el('button', '', '직원에게 넘기기');
    handoffBtn.type = 'button';
    handoffBtn.disabled = state.busyCount > 0;
    handoffBtn.setAttribute('data-fk', 'q-handoff');
    handoffBtn.addEventListener('click', function () {
      openHandoffForThread(thread);
    });
    rightAct.appendChild(handoffBtn);
    if (listedThread(thread.id)) {
      var mailBtn = el('button', '', '답장할 메일에서 보기');
      mailBtn.type = 'button';
      mailBtn.setAttribute('data-fk', 'q-mail');
      mailBtn.addEventListener('click', function () { selectThread(thread.id, { open: true }); });
      rightAct.appendChild(mailBtn);
    }
    quoteChoicePanel = appendOriginalControls(rightAct, thread, 'quote');
    H.appendChild(rightAct);
  }
  if (quoteChoicePanel) H.appendChild(quoteChoicePanel);
  renderRepeat(H, thread);

  if (form.stale && (!thread || thread.awaitingEvidence || !thread.evidenceId || !getThreadExcerpt(thread))) {
    H.appendChild(el('div', 'notice', '지금은 원문을 확인할 수 없어 적어 둔 내용만 그대로 두었습니다.'));
  } else if (form.stale) {
    var staleBox = el('div', 'notice');
    staleBox.appendChild(el('strong', '', '새 메일이 와서 다시 확인이 필요합니다'));
    staleBox.appendChild(el('p', '', '적어 둔 견적은 그대로 있습니다. 아래 메일 내용이 이번 견적의 기준이 맞는지 확인해 주세요.'));
    if (thread && getThreadExcerpt(thread)) {
      staleBox.appendChild(el('p', 'muted', '새 메일 내용: ' + getThreadExcerpt(thread)));
    }
    var reconfirmActions = el('div', 'actions');
    var reconfirmBtn = el('button', 'primary', '새 메일 기준으로 이어서 쓰기');
    reconfirmBtn.type = 'button';
    reconfirmBtn.addEventListener('click', function () {
      var curThread = getShownQuoteThread(state.quoteThreadId);
      form.loadedEvidenceKey = curThread ? getThreadEvidenceKey(curThread) : null;
      form.loadedEvidenceId = curThread && curThread.evidenceId != null ? String(curThread.evidenceId) : null;
      form.stale = false;
      renderQuoteFormHeader();
      syncInteractiveLocks();
    });
    reconfirmActions.appendChild(reconfirmBtn);
    staleBox.appendChild(reconfirmActions);
    H.appendChild(staleBox);
  }

  var handoffs = state.data.handoffs || [];
  for (var h = 0; h < handoffs.length; h++) {
    var hItem = handoffs[h];
    if (thread && hItem.threadId === thread.id && hItem.evidenceId && hItem.evidenceId === thread.evidenceId &&
        hItem.to === '견적 담당' && !isHandoffFinished(hItem)) {
      var hoNote = el('div', 'notice');
      hoNote.appendChild(el('strong', '', '견적 담당에게 넘어온 내용'));
      hoNote.appendChild(el('p', '', '다음 할 일: ' + (hItem.next || '없음') + ', 기한: ' + (hItem.due || '없음')));
      if (hItem.conditions) hoNote.appendChild(el('p', 'muted', '조건: ' + hItem.conditions));
      H.appendChild(hoNote);
      break;
    }
  }

  if (thread && (getThreadExcerpt(thread) || thread.boxLabel)) {
    var det = el('details', '');
    det.open = Boolean(form.stale);
    det.appendChild(el('summary', '', '검토 근거 보기'));
    if (thread.boxLabel) det.appendChild(el('p', 'muted', '메일함: ' + thread.boxLabel));
    if (getThreadExcerpt(thread)) det.appendChild(el('p', '', '검토 근거: ' + getThreadExcerpt(thread)));
    H.appendChild(det);
  }
}

// 좁은 창에서 칸 끝에 붙는 단추 줄은 자세히 묶음(d-wrap)의 바로 아래 자식이어야 붙는 범위가 자세히 전체가 된다
function dock(wrap, node, hidden) {
  node.classList.add('d-dock');
  node.hidden = Boolean(hidden);
  wrap.appendChild(node);
}

function dropDock(wrap) {
  Array.prototype.slice.call(wrap.children).forEach(function (c) {
    if (c.classList.contains('d-dock')) wrap.removeChild(c);
  });
}

function renderQuoteFormFields() {
  clearNode(refs.quoteFormFields);
  dropDock(refs.quoteDetailWrap);
  refs.quoteSubmitBtn = null;
  refs.quoteHelp = null;

  if (!state.quoteThreadId) {
    return;
  }

  var threadId = state.quoteThreadId;
  var qf = ensureQuoteForm(threadId);

  var aboutSec = el('section', 'd-sec');
  aboutSec.appendChild(secHead('견적 내용'));
  var textGrid = el('div', 'grid');
  textGrid.appendChild(makeBoundField('작업 이름 *', 'input', 'text', 'title', qf, 'title', '예: 신제품 패키지 3종 디자인').wrap);
  textGrid.appendChild(makeBoundField('납품 범위 *', 'textarea', 'text', 'scope', qf, 'scope', '포함 작업과 결과물').wrap);
  textGrid.appendChild(makeDateOrTextField('마감일 (납기)', 'deadline', qf, 'deadline', 'deadlineMode', '예: 착수 후 7영업일').wrap);
  textGrid.appendChild(makeBoundField('진행과 결제 조건', 'textarea', 'text', 'terms', qf, 'terms', '예: 선금 50%, 수정 2회 포함').wrap);
  aboutSec.appendChild(textGrid);
  refs.quoteFormFields.appendChild(aboutSec);

  var costSec = el('section', 'd-sec');
  costSec.appendChild(secHead('시간과 비용', '시간과 생성비, 외주비는 개당 기준'));
  var workGrid = el('div', 'grid');
  workGrid.appendChild(makeBoundField('수량 *', 'input', 'number', 'quantity', qf, 'quantity', '').wrap);
  workGrid.appendChild(makeBoundField('제작 시간 (개당 분) *', 'input', 'number', 'buildMinutes', qf, 'buildMinutes', '').wrap);
  workGrid.appendChild(makeBoundField('수정 시간 (개당 분) *', 'input', 'number', 'revisionMinutes', qf, 'revisionMinutes', '').wrap);
  workGrid.appendChild(makeBoundField('목표 단가 (시간당 원) *', 'input', 'number', 'hourlyRate', qf, 'hourlyRate', '').wrap);
  costSec.appendChild(workGrid);

  var costGrid = el('div', 'grid');
  var directF = makeBoundField('직접 생성비 (개당 원) *', 'input', 'number', 'directCost', qf, 'directCost', '없으면 0');
  var subF = makeBoundField('외주비 (개당 원) *', 'input', 'number', 'subcontractCost', qf, 'subcontractCost', '없으면 0');
  var allocF = makeBoundField('구독료 배분 (일감 전체 원) *', 'input', 'number', 'allocation', qf, 'allocation', '없으면 0');
  costGrid.appendChild(directF.wrap);
  costGrid.appendChild(subF.wrap);
  costGrid.appendChild(allocF.wrap);

  var taxWrap = el('label', 'field');
  taxWrap.appendChild(el('span', '', '부가세 방식'));
  var taxSelect = el('select', '');
  taxSelect.name = 'taxMode';
  for (var t = 0; t < TAX_OPTIONS.length; t++) {
    var opt = el('option', '', TAX_OPTIONS[t].label);
    opt.value = TAX_OPTIONS[t].value;
    if (qf.taxMode === TAX_OPTIONS[t].value) {
      opt.selected = true;
    }
    taxSelect.appendChild(opt);
  }
  taxSelect.addEventListener('change', function () {
    qf.taxMode = taxSelect.value;
  });
  taxWrap.appendChild(taxSelect);
  costGrid.appendChild(taxWrap);

  if (qf.replyFormat !== 'items' && qf.replyFormat !== 'paragraph') {
    qf.replyFormat = 'paragraph';
  }
  var replyFormatWrap = el('label', 'field');
  replyFormatWrap.appendChild(el('span', '', '답장 형식'));
  var replyFormatSelect = el('select', '');
  replyFormatSelect.id = 'qf-reply-format';
  replyFormatSelect.name = 'replyFormat';
  var replyFormatOptions = [
    { value: 'paragraph', label: '문장형' },
    { value: 'items', label: '항목형' }
  ];
  for (var rf = 0; rf < replyFormatOptions.length; rf++) {
    var rfOpt = el('option', '', replyFormatOptions[rf].label);
    rfOpt.value = replyFormatOptions[rf].value;
    if (qf.replyFormat === replyFormatOptions[rf].value) {
      rfOpt.selected = true;
    }
    replyFormatSelect.appendChild(rfOpt);
  }
  replyFormatSelect.addEventListener('change', function () {
    qf.replyFormat = replyFormatSelect.value;
  });
  replyFormatWrap.appendChild(replyFormatSelect);
  costGrid.appendChild(replyFormatWrap);
  costSec.appendChild(costGrid);
  costSec.appendChild(el('p', 'd-note', '개당 제작 시간과 수정 시간을 시간으로 바꿔 목표 단가를 곱하고, 개당 생성비와 외주비를 더한 값에 수량을 곱합니다. 마지막에 일감 전체의 구독료 배분을 한 번 더합니다.'));

  var actionsRow = el('div', 'd-btns actions');
  var saveQuoteBtn = el('button', 'go', '견적 초안 저장');
  saveQuoteBtn.type = 'button';
  saveQuoteBtn.setAttribute('data-primary', '');
  saveQuoteBtn.addEventListener('click', function () {
    if (qf.stale) {
      setNotice('새 메일이 도착했습니다. 위에서 최신 내용을 확인한 뒤 저장해 주세요.', true);
      return;
    }
    var shownThread = getShownQuoteThread(threadId);
    var dlVal = qf.deadlineMode === 'undecided' ? '' : String(qf.deadline || '').trim();
    var dlExact = qf.deadlineMode === 'exact' && isExactIsoDate(dlVal);
    var intFields = [
      'quantity',
      'buildMinutes',
      'revisionMinutes',
      'hourlyRate',
      'directCost',
      'subcontractCost',
      'allocation'
    ];
    var payload = {
      threadId: threadId,
      title: String(qf.title || '').trim(),
      scope: String(qf.scope || '').trim(),
      deadline: dlVal,
      deadlineMode: dlExact ? 'exact' : (dlVal ? 'text' : 'undecided'),
      deadlineState: dlExact ? 'exact' : (dlVal ? 'text' : 'undecided'),
      terms: String(qf.terms || '').trim(),
      taxMode: qf.taxMode || 'undecided',
      replyFormat: qf.replyFormat === 'items' ? 'items' : 'paragraph'
    };
    if (shownThread && shownThread.evidenceId !== undefined && shownThread.evidenceId !== null) {
      payload.evidenceId = shownThread.evidenceId;
    }
    if (qf.referenceId) {
      payload.referenceId = qf.referenceId;
    }
    for (var k = 0; k < intFields.length; k++) {
      var fieldKey = intFields[k];
      var parsed = parseOptionalInt(qf[fieldKey]);
      if (!parsed.valid) {
        setNotice('숫자 칸에는 0 이상의 정수만 넣어 주세요.', true);
        return;
      }
      payload[fieldKey] = parsed.blank ? null : parsed.value;
    }
    var savedAs = quoteFormKey(qf);
    runAction('quote', payload, isDemoMode() ? '견적 초안을 저장했습니다. 답장 초안도 새로 만들었습니다.' : '견적을 저장했습니다. 「오늘」의 답장에도 넣어 두었습니다.', false).then(function (ok) {
      if (ok) qf.savedAs = savedAs;
      if (ok && state.quoteThreadId === threadId) {
        refs.quoteDetail.scrollTop = 0;
        revealNextGo(refs.quoteDetail);
      }
    });
  });
  refs.quoteSubmitBtn = saveQuoteBtn;
  actionsRow.appendChild(saveQuoteBtn);

  var fillZeroCostBtn = el('button', '', '빈 비용 0원으로 채우기');
  fillZeroCostBtn.type = 'button';
  fillZeroCostBtn.addEventListener('click', function () {
    if (String(qf.directCost).trim() === '') {
      qf.directCost = '0';
      directF.control.value = '0';
    }
    if (String(qf.subcontractCost).trim() === '') {
      qf.subcontractCost = '0';
      subF.control.value = '0';
    }
    if (String(qf.allocation).trim() === '') {
      qf.allocation = '0';
      allocF.control.value = '0';
    }
  });
  actionsRow.appendChild(fillZeroCostBtn);
  refs.quoteFormFields.appendChild(costSec);
  var quoteHelp = helpLine([[['Ctrl', 'Enter'], '견적 초안 저장']]);
  dock(refs.quoteDetailWrap, actionsRow, refs.quoteCalc.hidden);
  dock(refs.quoteDetailWrap, quoteHelp, refs.quoteCalc.hidden);
  refs.quoteHelp = quoteHelp;
  syncInteractiveLocks();
}
