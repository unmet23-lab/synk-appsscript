function isScanRunning() {
  if (state.pendingScan) return true;
  if (state.data && state.data.scanning) return true;
  var boxes = (state.data && state.data.boxes) || [];
  for (var i = 0; i < boxes.length; i++) {
    var p = String((boxes[i] && boxes[i].phase) || '').trim().toLowerCase();
    if (p === 'scanning' || p === 'syncing' || p === 'checking' || p === 'running' || p === 'reading' || p === 'loading') {
      return true;
    }
  }
  return false;
}

function isLocked() {
  return state.busyCount > 0;
}

function getConnectRenderKey() {
  var cap = state.data && state.data.capabilities;
  var prov = state.connectForm.provider;
  var ready = Boolean(cap && cap.readyProviders && cap.readyProviders.indexOf(prov) !== -1);
  return prov + '|' + String(Boolean(cap && cap.connect)) + '|' + String(ready) + '|' + String(isDemoMode()) + '|' + String((cap && cap.connectionNote) || '') + '|' + String(wantsWatch()) + '|' + Boolean(againBox());
}

// 다시 잇는 중인 메일함. 이어지면 저절로 풀린다
function againBox() {
  return (state.data && state.data.boxes || []).find(function (box) { return box.id === state.connectForm.again && boxCut(box); }) || null;
}

// 연결 폼의 「먼저 읽어 두기」 칸. 이 PC에서 켤 수 없으면(예시 화면, 안전 저장소 없음) null이고 칸도 서지 않는다
function wantsWatch() {
  var watch = state.data && state.data.watch;
  if (isDemoMode() || !watch || !watch.can) return null;
  if (state.connectForm.watch !== null) return state.connectForm.watch;
  return !(state.data.boxes || []).length || watch.on;
}

// 로그인이 거절되어 읽지 못하는 메일함. 다시 이을 때까지 새 문의가 들어오지 않는다
function boxCut(box) {
  return Boolean(box && box.problem === 'MAIL_AUTH');
}

function boxBad(box) {
  return boxCut(box) || /^(error|failed)$/i.test(String((box && box.phase) || '').trim());
}

function boxWord(box) {
  return boxCut(box) ? '연결 끊김' : phaseLabel(box.phase);
}

function getShownQuoteThread(threadId) {
  if (!threadId) return null;
  var live = findThread(threadId);
  if (live) return live;
  if (threadId !== state.quoteThreadId) return null;
  var cached = state.quoteThreadCache ? state.quoteThreadCache[threadId] : null;
  return cached && cached.awaitingEvidence === true ? cached : null;
}

function getShownHandoffThread(threadId) {
  if (!threadId) return null;
  var live = findThread(threadId);
  if (live) return live;
  if (threadId !== state.handoffThreadId) return null;
  var cached = state.handoffThreadCache ? state.handoffThreadCache[threadId] : null;
  return cached && cached.awaitingEvidence === true ? cached : null;
}

function hasCurrentEvidence(item) {
  if (typeof item.currentEvidence === 'boolean') return item.currentEvidence;
  var thread = findThread(item.threadId);
  return Boolean(thread && item.evidenceId && item.evidenceId === thread.evidenceId);
}

function isHandoffExcerptConfirmed(threadId) {
  if (!threadId) return false;
  var hf = state.handoffForms[threadId];
  var th = threadId ? findThread(threadId) : null;
  if (!hf || !th || hf.stale) return false;
  if (th.awaitingEvidence || typeof th.evidenceId !== "string" || !th.evidenceId.trim()) return false;
  if (!getThreadExcerpt(th)) return false;
  var curKey = getThreadEvidenceKey(th);
  if (hf.confirmedEvidenceKey !== curKey) return false;
  if (th.evidenceId != null && String(th.evidenceId) !== '' && hf.confirmedEvidenceId !== String(th.evidenceId)) {
    return false;
  }
  return true;
}

function findThread(threadId) {
  if (!threadId) return null;
  var threads = (state.data && Array.isArray(state.data.threads) ? state.data.threads : []).concat(
    state.data && Array.isArray(state.data.selectedThreads) ? state.data.selectedThreads : []
  );
  for (var i = 0; i < threads.length; i++) {
    if (threads[i].id === threadId) {
      return threads[i];
    }
  }
  return null;
}

function getQuotesForThread(threadId) {
  var quotes = (state.data && state.data.quotes) || [];
  var list = [];
  for (var i = 0; i < quotes.length; i++) {
    if (quotes[i].threadId === threadId) {
      list.push(quotes[i]);
    }
  }
  list.sort(function (a, b) {
    return Number(b.version || 0) - Number(a.version || 0);
  });
  return list;
}

function currentThreadQuote(thread) {
  if (!thread || !thread.evidenceId) return null;
  return getQuotesForThread(thread.id).find(function (quote) {
    return quote.evidenceId === thread.evidenceId;
  }) || null;
}

function ensureQuoteForm(threadId, thread) {
  var refThread = thread || getShownQuoteThread(threadId);
  if (!state.quoteForms[threadId]) {
    state.quoteForms[threadId] = createEmptyQuoteForm(refThread);
  } else if (refThread && state.quoteForms[threadId].loadedEvidenceKey === null) {
    state.quoteForms[threadId].loadedEvidenceKey = getThreadEvidenceKey(refThread);
    state.quoteForms[threadId].loadedEvidenceId = refThread.evidenceId != null ? String(refThread.evidenceId) : null;
  }
  if (!state.quoteForms[threadId].replyFormat) {
    state.quoteForms[threadId].replyFormat = 'paragraph';
  }
  return state.quoteForms[threadId];
}

function ensureHandoffForm(threadId, thread) {
  var refThread = thread || getShownHandoffThread(threadId);
  if (!state.handoffForms[threadId]) {
    state.handoffForms[threadId] = createEmptyHandoffForm(refThread);
  } else if (refThread && state.handoffForms[threadId].loadedEvidenceKey === null) {
    state.handoffForms[threadId].loadedEvidenceKey = getThreadEvidenceKey(refThread);
    state.handoffForms[threadId].loadedEvidenceId = refThread.evidenceId != null ? String(refThread.evidenceId) : null;
  }
  return state.handoffForms[threadId];
}

function setNotice(text, isError, button) {
  var besideButton = false;
  if (isError) {
    button = button || document.activeElement;
    if (button && typeof button.matches === 'function' && button.matches('button') && button.isConnected && button.parentNode) {
      var label = button.parentNode.querySelector('.action-error') || el('p', 'action-error');
      label.setAttribute('role', 'alert');
      label.textContent = text;
      button.insertAdjacentElement('afterend', label);
      besideButton = true;
    }
  }
  // 오류는 상태줄에 남기고, 알림은 잠깐 띄웠다가 사라지게 한다.
  state.noticeText = isError ? String(text || '') : '';
  state.noticeError = Boolean(isError && text);
  if (!isError && text) showToast(String(text));
  // 좁은 창은 상태줄이 숨거나(자세히 덮개) 한 줄로 잘리므로, 누른 단추 옆에 붙이지 못한 오류는 알림 띠로도 띄운다
  if (isError && text && !besideButton && isNarrow()) showToast(String(text), null, true);
  renderFoot();
}

// 도메인이 만든 글 가운데 화면에서만 다듬는 것. 저장 값은 증거 지문과 공방 주문 정리에 그대로 쓰이므로 자료가 화면에 들어올 때만 바꾼다.
// 제목과 본문 첫 줄을 잇던 줄표는 문장 이음으로, 옛 판이 저장한 「고객의 요청」 까닭은 「손님 요청」으로 보인다.
var OLD_REPLY_REASON = '고객의 요청 뒤에 보낸 답장이 없어요.';
function shownText(text) {
  if (typeof text !== 'string' || text.indexOf(' — ') === -1) return text;
  return text.replace(/ — /g, function (m, at, all) { return /[.?!…。？！]$/.test(all.slice(0, at)) ? ' ' : '. '; });
}
function shownItem(item) {
  if (!item || typeof item !== 'object') return item;
  var out = Object.assign({}, item);
  ['request', 'evidence', 'excerpt'].forEach(function (k) { if (typeof out[k] === 'string') out[k] = shownText(out[k]); });
  if (out.reason === OLD_REPLY_REASON) out.reason = '손님 요청 뒤에 보낸 답장이 없어요.';
  return out;
}

function normalizeData(raw) {
  var d = raw || {};
  var boxes = Array.isArray(d.boxes) ? d.boxes : [];
  var threads = Array.isArray(d.threads) ? d.threads.map(shownItem) : [];
  var jobs = Array.isArray(d.jobs) ? d.jobs : [];
  var selectedThreads = Array.isArray(d.selectedThreads) ? d.selectedThreads.map(shownItem) : [];
  var observedThreads = threads.concat(selectedThreads);
  var checkedIds = new Set(Array.isArray(d.checkedThreadIds) ? d.checkedThreadIds : []);
  var quotes = Array.isArray(d.quotes) ? d.quotes : [];
  var handoffs = Array.isArray(d.handoffs) ? d.handoffs.map(shownItem) : [];
  var cap = d.capabilities && typeof d.capabilities === 'object' ? d.capabilities : {};
  var providers = PROVIDERS.slice();
  if (Array.isArray(cap.providers)) {
    cap.providers.forEach(function (p) {
      var key = String(p || '').toLowerCase();
      if (key && providers.indexOf(key) === -1) providers.push(key);
    });
  }
  var readyProviders = Array.isArray(cap.readyProviders)
    ? cap.readyProviders.map(function (p) { return String(p || '').toLowerCase(); })
    : [];
  var connectAllowed = hasLiveApi && cap.connect === true;
  var connectionNote = String(cap.connectionNote || d.connectionNote || '').trim();
  var topPhase = String(d.phase || '').trim().toLowerCase();
  var topScanning = Boolean(d.scanning) || topPhase === 'scanning' || topPhase === 'syncing' || topPhase === 'checking' || topPhase === 'running';

  function purge(id) {
    delete state.quoteThreadCache?.[id];
    delete state.handoffThreadCache?.[id];
    delete state.quoteForms?.[id];
    delete state.handoffForms?.[id];
    if (state.quoteThreadId === id) {
      state.quoteThreadId = null;
      clearNode(refs.quoteFormFields); dropDock(refs.quoteDetailWrap); refs.quoteSubmitBtn = null; refs.quoteHelp = null;
    }
    if (state.handoffThreadId === id) {
      state.handoffThreadId = null;
      clearNode(refs.handoffFormFields); dropDock(refs.handoffEditorSection); refs.handoffSubmitBtn = null;
    }
  }
  var boxIds = new Set(boxes.map(function (box) { return box.id; }));
  var threadIds = new Set(observedThreads.map(function (thread) { return thread.id; }));
  var selectedIds = new Set([state.quoteThreadId, state.handoffThreadId]);
  Object.entries(Object.assign({}, state.handoffThreadCache, state.quoteThreadCache)).forEach(function (entry) {
    var id = entry[0];
    var cached = entry[1];
    if (!cached || !boxIds.has(cached.boxId)) {
      purge(id);
      return;
    }
    if (!threadIds.has(id) && (checkedIds.has(id) || selectedIds.has(id) || !d.hasMore)) {
      if (
        !selectedIds.has(id) &&
        !(state.quoteForms && state.quoteForms[id] ? hasQuoteUserEdits(state.quoteForms[id]) : false) &&
        !(state.handoffForms && state.handoffForms[id] ? hasHandoffUserEdits(state.handoffForms[id]) : false) &&
        !Object.values(repeatStates || {}).some(function (saved) {
          return (
            saved &&
            saved.threadId === id &&
            (String(saved.rev || '').trim() || String(saved.alloc || '').trim())
          );
        })
      ) {
        purge(id);
        return;
      }
      var awaiting = {
        id: id, boxId: cached.boxId, subject: cached.subject, kind: cached.kind,
        awaitingEvidence: true, evidenceId: '', evidence: '', request: '',
        status: 'review', reason: '원문 확인이 필요합니다.'
      };
      state.quoteThreadCache[id] = awaiting;
      state.handoffThreadCache[id] = awaiting;
      if (state.quoteForms && state.quoteForms[id]) {
        state.quoteForms[id].stale = true;
      }
      if (state.handoffForms && state.handoffForms[id]) {
        state.handoffForms[id].stale = true;
        state.handoffForms[id].confirmedEvidenceKey = null;
        state.handoffForms[id].confirmedEvidenceId = null;
      }
    }
  });
  if (state.selectedBoxId && !boxes.some(function (box) { return box.id === state.selectedBoxId; })) state.selectedBoxId = null;

  for (var i = 0; i < observedThreads.length; i++) {
    var th = observedThreads[i];
    if (th && th.id) {
      var nextKey = getThreadEvidenceKey(th);
      var nextEid = th.evidenceId != null ? String(th.evidenceId) : null;

      var qf = state.quoteForms[th.id];
      if (qf) {
        var qChanged = (qf.loadedEvidenceKey !== null && qf.loadedEvidenceKey !== nextKey) ||
          (qf.loadedEvidenceId !== null && nextEid !== null && qf.loadedEvidenceId !== nextEid);
        if (qChanged) {
          if (hasQuoteUserEdits(qf)) {
            qf.stale = true;
          } else {
            qf.loadedEvidenceKey = nextKey;
            qf.loadedEvidenceId = nextEid;
          }
        } else if (qf.loadedEvidenceKey === null) {
          qf.loadedEvidenceKey = nextKey;
          qf.loadedEvidenceId = nextEid;
        }
      }

      var hf = state.handoffForms[th.id];
      if (hf) {
        var hChanged = (hf.loadedEvidenceKey !== null && hf.loadedEvidenceKey !== nextKey) ||
          (hf.loadedEvidenceId !== null && nextEid !== null && hf.loadedEvidenceId !== nextEid);
        if (hChanged) {
          if (state.handoffThreadId === th.id || hasHandoffUserEdits(hf)) {
            hf.stale = true;
            hf.confirmedEvidenceKey = null;
            hf.confirmedEvidenceId = null;
          } else {
            hf.loadedEvidenceKey = nextKey;
            hf.loadedEvidenceId = nextEid;
          }
        } else if (hf.loadedEvidenceKey === null) {
          hf.loadedEvidenceKey = nextKey;
          hf.loadedEvidenceId = nextEid;
        }
      }

      state.quoteThreadCache[th.id] = th;
      state.handoffThreadCache[th.id] = th;
    }
  }

  if (isDemoMode()) {
    state.confirmDisconnectBoxId = null;
  } else if (state.confirmDisconnectBoxId) {
    var stillExists = false;
    for (var b = 0; b < boxes.length; b++) {
      if (boxes[b].id === state.confirmDisconnectBoxId) {
        stillExists = true;
      }
    }
    if (!stillExists) {
      state.confirmDisconnectBoxId = null;
    }
  }

  return {
    boxes: boxes,
    threads: threads,
    selectedThreads: selectedThreads,
    checkedThreadIds: Array.from(checkedIds),
    jobs: jobs,
    quotes: quotes,
    handoffs: handoffs,
    capabilities: {
      providers: providers,
      readyProviders: readyProviders,
      connect: connectAllowed,
      connectionNote: connectionNote
    },
    watch: d.watch && typeof d.watch === 'object' ? { on: d.watch.on === true, can: d.watch.can === true } : null,
    hasMore: Boolean(d.hasMore),
    scanning: topScanning
  };
}
