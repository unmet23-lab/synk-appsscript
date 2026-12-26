var requestOrder = 0, lastAppliedOrder = 0, lastSnapshotSequence = 0;
function applyIncomingData(raw, order) {
  if (order === undefined) order = ++requestOrder;
  if (Number.isSafeInteger(raw.snapshotSequence) && raw.snapshotSequence > 0) {
    if (raw.snapshotSequence <= lastSnapshotSequence) return;
    lastSnapshotSequence = raw.snapshotSequence;
  } else if (lastSnapshotSequence || order < lastAppliedOrder) return;
  lastAppliedOrder = Math.max(lastAppliedOrder, order);
  var opening = !state.loaded;
  state.data = normalizeData(raw);
  state.loaded = true;
  // 다시 이은 메일함이 이어졌다. 연결 폼에 남은 그 주소와 비밀번호를 비운다
  if (state.connectForm.again && !againBox()) {
    state.connectForm.again = '';
    state.connectForm.address = '';
    state.connectForm.password = '';
  }
  // 끊긴 메일함이 있으면 창을 열 때 그 메일함부터 보인다. 다시 잇기 전에는 새 문의가 들어오지 않는다
  var cut = opening && !isDemoMode() ? state.data.boxes.find(boxCut) : null;
  if (cut) {
    state.activeTab = 'connections';
    state.selectedBoxId = cut.id;
    syncTabVisibility();
  }
  syncOriginalContext();
  renderDataRegions();
}

function syncTabVisibility() {
  if (state.activeTab === 'order' && !hasOrderTab) state.activeTab = 'mail';
  refs.shell.className = 'app' + (isDemoMode() ? ' demo' : '') + (state.sheet ? ' sheet' : '');
  if (!state.sheet) refs.toast.style.bottom = '';
  refs.mailView.hidden = state.activeTab !== 'mail';
  refs.quoteView.hidden = state.activeTab !== 'quote';
  refs.handoffView.hidden = state.activeTab !== 'handoff';
  refs.orderView.hidden = state.activeTab !== 'order';
  refs.connectionsView.hidden = state.activeTab !== 'connections';
  placeConnect();
  if (refs.orderFallback) refs.orderFallback.hidden = Boolean(document.getElementById('scx-tool'));
}

function isEmptyLive() {
  return !isDemoMode() && state.loaded && (state.data.boxes || []).length === 0;
}

// 메일함 연결 칸 하나를, 처음 쓰는 날에는 메일 자세히에, 평소에는 메일 연결 자세히에 둔다.
function placeConnect() {
  var wrap = refs.boxConnectWrapper;
  var inMail = state.activeTab === 'mail' && isEmptyLive();
  var inConn = state.activeTab === 'connections' && !state.selectedBoxId;
  var host = inMail ? refs.mailDetail : (inConn ? refs.connDetail : null);
  if (host && wrap.parentNode !== host) host.appendChild(wrap);
  wrap.hidden = !host;
}

function syncInteractiveLocks() {
  var actionBusy = state.busyCount > 0;
  if (refs.connectSubmitBtn) {
    var cap = state.data.capabilities;
    var providerReady = cap.readyProviders.indexOf(state.connectForm.provider) !== -1;
    refs.connectSubmitBtn.disabled = isDemoMode() || !cap.connect || !providerReady || actionBusy;
  }
  if (refs.jobSubmitBtn) {
    refs.jobSubmitBtn.disabled = actionBusy;
  }
  if (refs.quoteSubmitBtn) {
    var qf = state.quoteThreadId ? state.quoteForms[state.quoteThreadId] : null;
    var liveQuoteThread = state.quoteThreadId ? findThread(state.quoteThreadId) : null;
    var hasValidQuoteEvidence = Boolean(
      liveQuoteThread &&
      typeof liveQuoteThread.evidenceId === "string" &&
      liveQuoteThread.evidenceId.trim() &&
      !liveQuoteThread.awaitingEvidence
    );
    refs.quoteSubmitBtn.disabled = Boolean(actionBusy) || Boolean(qf && qf.stale) || !hasValidQuoteEvidence;
    // 지금 메일로 저장한 견적이 있으면 다음 할 일은 답장 복사다. 노란 단추는 그쪽으로 넘기고 저장은 고칠 때 쓰는 단추가 된다.
    var leadQuote = state.quoteThreadId ? getQuotesForThread(state.quoteThreadId).find(hasCurrentEvidence) : null;
    var copyLeads = Boolean(leadQuote && leadQuote.replyDraft);
    refs.quoteSubmitBtn.classList.toggle('go', !copyLeads);
    refs.quoteSubmitBtn.classList.toggle('primary', copyLeads);
    refs.quoteSubmitBtn.textContent = copyLeads ? '고친 내용으로 다시 저장' : '견적 초안 저장';
    if (refs.quoteHelp) {
      var helpSpan = refs.quoteHelp.querySelector('span');
      if (helpSpan && helpSpan.lastChild) helpSpan.lastChild.nodeValue = refs.quoteSubmitBtn.textContent;
    }
  }
  if (refs.handoffSubmitBtn) {
    refs.handoffSubmitBtn.disabled = actionBusy || !isHandoffExcerptConfirmed(state.handoffThreadId);
  }
}

function renderLive() {
  if (recoverOrphanQuoteThread()) renderQuoteJobs();
  renderTopRegion();
  renderBoxesList();
  renderThreadsList();
  renderMailDetail();
  renderQuoteThreads();
  renderQuoteFormHeader();
  renderQuotesList();
  renderHandoffList();
  renderHandoffPicker();
  renderHandoffFormHeader();
  renderHandoffDetail();
  syncInteractiveLocks();
}

function runAction(name, payload, successMessage, isScan, opts) {
  var order = ++requestOrder;
  function markSubmittedFormStale() {
    if (!payload || (name !== 'quote' && name !== 'handoff')) return;
    var forms = name === 'quote' ? state.quoteForms : state.handoffForms;
    var form = forms[payload.threadId];
    if (!form || !payload.evidenceId || form.loadedEvidenceId !== String(payload.evidenceId)) return;
    form.stale = true;
    if (name === 'handoff') {
      form.confirmedEvidenceKey = null;
      form.confirmedEvidenceId = null;
    }
  }
  var button = ({ connect: refs.connectSubmitBtn, job: refs.jobSubmitBtn, quote: refs.quoteSubmitBtn, handoff: refs.handoffSubmitBtn })[name];
  if (button && button.parentNode) button.parentNode.querySelector('.action-error')?.remove();
  if (isScan && isScanRunning()) {
    return Promise.resolve(false);
  }
  if (!isScan && state.busyCount > 0) {
    return Promise.resolve(false);
  }

  if (isScan) {
    state.pendingScan = true;
  } else {
    state.busyCount += 1;
  }
  renderLive();

  return Promise.resolve()
    .then(function () {
      return api.action(name, payload || {});
    })
    .then(function (res) {
      if (res && res.ok) {
        state.noticeText = '';
        state.noticeError = false;
        if (successMessage) {
          showToast(successMessage, opts && opts.undo);
        }
        if (res.data) {
          applyIncomingData(res.data, order);
          return true;
        }
        return loadSnapshotQuietly().then(function () {
          return true;
        });
      }
      var isStale = Boolean(
        res && (
          String(res.code || '').toUpperCase() === 'STALE' ||
          String(res.error || '').toUpperCase() === 'STALE' ||
          /stale/i.test(String(res.message || ''))
        )
      );
      if (isStale) {
        markSubmittedFormStale();
        var staleNotice = (res && res.message && /[가-힣]/.test(String(res.message)))
          ? String(res.message)
          : '작성 중 새 메일이 도착했습니다. 최신 메일 내용을 확인한 뒤 다시 시도해 주세요.';
        if (res && res.data) {
          applyIncomingData(res.data, order);
        } else {
          loadSnapshotQuietly();
        }
        setNotice(staleNotice, true, button);
        return false;
      }
      if (res && res.data) {
        applyIncomingData(res.data, order);
      } else if (res && res.connectionNote) {
        state.data.capabilities.connectionNote = String(res.connectionNote).trim();
        renderBoxConnectHeaderAndButtons();
      }
      var errMsg = (res && (res.message || res.connectionNote)) ? String(res.message || res.connectionNote) : '요청을 처리하지 못했습니다.';
      setNotice(errMsg, true, button);
      return false;
    })
    .catch(function (err) {
      var rawErr = err && err.message ? String(err.message) : '';
      if (/stale/i.test(rawErr)) {
        markSubmittedFormStale();
        loadSnapshotQuietly();
        setNotice('작성 중 새 메일이 도착했습니다. 최신 메일 내용을 확인해 주세요.', true, button);
        return false;
      }
      var fallbackMsg = rawErr || '작업 중 오류가 발생했습니다.';
      setNotice(fallbackMsg, true, button);
      return false;
    })
    .finally(function () {
      if (isScan) {
        state.pendingScan = false;
      } else {
        state.busyCount = Math.max(0, state.busyCount - 1);
      }
      renderLive();
    });
}

function closeConnectCapabilities(note) {
  var firstLoad = !state.loaded;
  state.loaded = true;
  state.data.capabilities.connect = false;
  state.data.capabilities.readyProviders = [];
  if (note) state.data.capabilities.connectionNote = String(note).trim();
  renderBoxConnectHeaderAndButtons();
  if (!refs.boxConnectBody.firstChild || state.renderedConnectKey !== getConnectRenderKey()) {
    renderBoxConnectBody();
  }
  if (firstLoad) {
    renderLive();
    placeConnect();
  } else {
    syncInteractiveLocks();
  }
}

function loadSnapshotQuietly() {
  var order = ++requestOrder;
  return Promise.resolve()
    .then(function () {
      return isDemoMode()
        ? api.snapshot()
        : api.snapshot(
            [state.quoteThreadId, state.handoffThreadId]
              .map(function (id) { return typeof id === 'string' ? id.trim() : ''; })
              .filter(function (id, index, list) { return Boolean(id) && list.indexOf(id) === index; })
          );
    })
    .then(function (res) {
      if (res && res.ok && res.data) {
        applyIncomingData(res.data, order);
      } else {
        if (order < lastAppliedOrder) return;
        if (res && res.data) {
          applyIncomingData(res.data, order);
        }
        closeConnectCapabilities(res && res.connectionNote);
        if (res && !res.ok && (res.message || res.connectionNote)) {
          setNotice(String(res.message || res.connectionNote), true);
        }
      }
    })
    .catch(function (err) {
      if (order < lastAppliedOrder) return;
      closeConnectCapabilities();
      setNotice(err && err.message ? String(err.message) : '데이터를 불러오지 못했습니다.', true);
    });
}

function openQuoteForThread(thread, opts) {
  if (!thread || !thread.id) return;
  opts = opts || {};
  var prevId = state.quoteThreadId;
  state.quoteThreadId = thread.id;
  state.quoteView = 'thread';
  if (state.quoteThreadId !== prevId && !isDemoMode()) {
    loadSnapshotQuietly();
  }
  state.quoteThreadCache[thread.id] = thread;
  ensureQuoteForm(thread.id, thread);
  if (state.activeTab !== 'quote') state.sheet = false;
  state.activeTab = 'quote';
  closeCtx();
  syncTabVisibility();
  renderTopRegion();
  renderQuoteThreads();
  renderQuoteJobs();
  renderQuoteFormHeader();
  renderQuotesList();
  if (prevId !== thread.id || !refs.quoteFormFields.firstChild) {
    renderQuoteFormFields();
  }
  syncInteractiveLocks();
  afterSelect('quote', !opts.noSheet);
}

function openQuoteFromHandoff(item) {
  if (!item) return;
  var thread = findThread(item.threadId);
  if (!thread || !item.evidenceId || item.evidenceId !== thread.evidenceId) {
    setNotice('메일 목록에서 최신 문의를 확인한 뒤 견적을 작성해 주세요.', true);
    return;
  }
  openQuoteForThread(thread);
}

function openSavedQuote(threadId, opts) {
  opts = opts || {};
  state.openSaved = true;
  var live = findThread(threadId);
  if (live) {
    openQuoteForThread(live, opts);
    return;
  }
  if (!getQuotesForThread(threadId).length) return;
  state.quoteView = 'orphan';
  state.quoteOrphanId = threadId;
  if (state.activeTab !== 'quote') state.sheet = false;
  state.activeTab = 'quote';
  closeCtx();
  syncTabVisibility();
  renderTopRegion();
  renderQuoteThreads();
  renderQuoteFormHeader();
  renderQuotesList();
  syncInteractiveLocks();
  afterSelect('quote', !opts.noSheet);
}

function openHandoffForThread(thread, opts) {
  if (!thread || !thread.id) return;
  opts = opts || {};
  var prevId = state.handoffThreadId;
  state.handoffThreadId = thread.id;
  state.handoffMode = 'editor';
  if (state.handoffThreadId !== prevId && !isDemoMode()) {
    loadSnapshotQuietly();
  }
  state.handoffThreadCache[thread.id] = thread;
  ensureHandoffForm(thread.id, thread);
  if (state.activeTab !== 'handoff') state.sheet = false;
  state.activeTab = 'handoff';
  closeCtx();
  syncTabVisibility();
  renderTopRegion();
  renderHandoffList();
  renderHandoffPicker();
  renderHandoffFormHeader();
  if (prevId !== thread.id || !refs.handoffFormFields.firstChild) {
    renderHandoffFormFields();
  }
  renderHandoffDetail();
  syncInteractiveLocks();
  afterSelect('handoff', !opts.noSheet);
}

function switchTab(tab, focusMode) {
  if (tab === 'order' && !hasOrderTab) tab = 'mail';
  if (!refs.tabButtons[tab]) tab = 'mail';
  closeOriginalDialog(false);
  closeCtx();
  var changed = state.activeTab !== tab;
  state.activeTab = tab;
  if (changed) state.sheet = false;
  syncTabVisibility();
  renderTopRegion();
  if (tab === 'quote') {
    var autoPick = null;
    if (changed && state.quoteView === 'thread' && !state.quoteThreadId) {
      var list = quoteThreadList();
      autoPick = list.find(function (t) { return t.sentQuoteReply !== true && !currentThreadQuote(t); }) || list[0] || null;
    }
    if (autoPick) openQuoteForThread(autoPick, { noSheet: true });
    else renderQuoteFormHeader();
  }
  if (tab === 'handoff') renderHandoffDetail();
  updateSheetNav();
  if (focusMode === 'connections') {
    var provBtn = refs.boxConnectProviderRow.querySelector('button.selected') || refs.boxConnectProviderRow.querySelector('button');
    if (provBtn) provBtn.focus();
  } else if (focusMode === 'tab') {
    var activeTabBtn = refs.tabButtons[tab];
    if (activeTabBtn) activeTabBtn.focus();
  } else if (focusMode === 'list') {
    focusList();
  }
}

function openConnect() {
  if (isEmptyLive()) {
    switchTab('mail');
    setSheet(true);
  } else {
    state.selectedBoxId = null;
    state.confirmDisconnectBoxId = null;
    leaveAgain();
    switchTab('connections');
    renderBoxesList();
    setSheet(true);
  }
  var provBtn = refs.boxConnectProviderRow.querySelector('button.selected') || refs.boxConnectProviderRow.querySelector('button');
  if (provBtn) provBtn.focus();
}

function tabCounts() {
  var mail = 0;
  var quote = 0;
  (state.data.threads || []).forEach(function (t) {
    var b = getThreadBucket(t);
    if (b === 'action') mail += 1;
    if (t.kind === 'quote' && (b === 'action' || b === 'review') && t.sentQuoteReply !== true && !currentThreadQuote(t)) quote += 1;
  });
  var handoff = (state.data.handoffs || []).filter(function (h) {
    return !isHandoffFinished(h) && hasCurrentEvidence(h);
  }).length;
  return { mail: mail, quote: quote, handoff: handoff };
}

function renderTopRegion() {
  var counts = tabCounts();
  Object.keys(refs.tabButtons).forEach(function (tab) {
    var b = refs.tabButtons[tab];
    if (state.activeTab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
    var n = counts[tab] || 0;
    var dot = b.querySelector('.dot');
    dot.hidden = !n;
    dot.textContent = n ? String(n) : '';
    b.setAttribute('aria-label', TAB_INFO[tab].l + (n ? ', ' + n + '건' : ''));
  });
  renderFoot();
}

function runScan() {
  runAction('scan', {}, '메일함을 다시 확인했습니다.', true);
}

function canScan() {
  return !(isScanRunning() || state.busyCount > 0 || (!isDemoMode() && state.data.boxes.length === 0));
}

function renderFoot() {
  var foot = refs.footRegion;
  keepFocus(foot, function () {
    clearNode(foot);
    var left;
    if (state.noticeError && state.noticeText) {
      left = el('div', 'f-err');
      left.setAttribute('role', 'alert');
      left.appendChild(el('i'));
      var errText = el('span', '', state.noticeText);
      errText.title = state.noticeText;
      left.appendChild(errText);
      var dismiss = el('button', 'x', '닫기');
      dismiss.type = 'button';
      dismiss.setAttribute('aria-label', '오류 알림 닫기');
      dismiss.addEventListener('click', function () {
        state.noticeText = '';
        state.noticeError = false;
        renderFoot();
      });
      left.appendChild(dismiss);
    } else if (isScanRunning()) {
      left = el('div', 'f-run');
      var bar = el('span', 'bar');
      bar.appendChild(el('i'));
      left.appendChild(bar);
      left.appendChild(el('span', '', '메일함을 확인하는 중입니다'));
    } else {
      left = el('div', 'f-left');
      var boxes = state.data.boxes || [];
      if (isDemoMode()) {
        left.appendChild(el('span', 'on', '예시 메일함'));
        left.appendChild(el('span', '', '실제 메일을 읽거나 보내지 않습니다'));
      } else if (!state.loaded) {
        left.appendChild(el('span', '', '메일함 정보를 불러오는 중입니다'));
      } else if (!boxes.length) {
        left.appendChild(el('span', '', '연결된 메일함이 없습니다'));
      } else {
        left.appendChild(el('span', 'on', '메일함 ' + boxes.length + '곳 연결'));
        var last = 0;
        boxes.forEach(function (b) { var ms = toMs(b.completedAt); if (ms > last) last = ms; });
        left.appendChild(el('span', '', last ? '마지막 확인 ' + fmtWhen(last) : '아직 전체 확인 전'));
        var bad = boxes.filter(boxBad).length;
        if (bad) left.appendChild(el('span', 'late', '점검 필요 ' + bad + '곳'));
      }
    }
    foot.appendChild(left);
    var right = el('div', 'f-right');
    var scanBtn = el('button', '', '다시 확인');
    scanBtn.type = 'button';
    scanBtn.setAttribute('data-fk', 'scan');
    scanBtn.disabled = !canScan();
    scanBtn.addEventListener('click', runScan);
    right.appendChild(scanBtn);
    foot.appendChild(right);
  });
}
