var origState = { seq: 0, active: null, dialog: null, title: null, meta: null, note: null, body: null, closeBtn: null, expandedChoices: Object.create(null) };

const displayedReceiptMap = new Map();

function displayedReceiptKey(ctx) {
  const parts = [ctx?.memberKey ?? '', ctx?.boxId ?? '', ctx?.threadId ?? '', ctx?.evidenceId ?? ''];
  return parts.some(Boolean) ? JSON.stringify(parts) : '';
}

function displayedReceiptToken(ctx) {
  const token = ctx?.thread?.receiptToken || '';
  return token && displayedReceiptMap.get(displayedReceiptKey(ctx)) === token ? token : '';
}

function rememberDisplayedReceipt(ctx, token) {
  const key = displayedReceiptKey(ctx);
  if (!key || !token) return;
  displayedReceiptMap.delete(key);
  displayedReceiptMap.set(key, token);
  while (displayedReceiptMap.size > 100) {
    displayedReceiptMap.delete(displayedReceiptMap.keys().next().value);
  }
}

function isOrigAuthValid() {
  if (!state || !state.data) return false;
  if (state.authenticated === false || state.data.authenticated === false) return false;
  if (state.auth && state.auth.authenticated === false) return false;
  if (state.data.auth && state.data.auth.authenticated === false) return false;
  return true;
}

function pickOrigEntityId(obj, keys) {
  if (!obj) return '';
  if (typeof obj === 'string' || typeof obj === 'number') return String(obj).trim();
  if (typeof obj !== 'object') return '';
  for (var i = 0; i < keys.length; i++) {
    var v = obj[keys[i]];
    if (typeof v === 'string' && v.trim()) return keys[i] + '=' + v.trim();
    if (typeof v === 'number' && isFinite(v)) return keys[i] + '=' + String(v);
  }
  return '';
}

function getOrigMemberKey(box) {
  var idKeys = ['id', 'memberId', 'userId', 'accountId', 'email', 'loginId'];
  var topKeys = ['memberId', 'userId', 'accountId', 'memberEmail', 'userEmail'];
  var d = (state && state.data) || null;
  return [
    pickOrigEntityId(state, topKeys),
    pickOrigEntityId(state && state.member, idKeys),
    pickOrigEntityId(state && state.user, idKeys),
    pickOrigEntityId(state && state.account, idKeys),
    pickOrigEntityId(state && state.auth, idKeys),
    pickOrigEntityId(d, topKeys),
    pickOrigEntityId(d && d.member, idKeys),
    pickOrigEntityId(d && d.user, idKeys),
    pickOrigEntityId(d && d.account, idKeys),
    pickOrigEntityId(d && d.auth, idKeys),
    pickOrigEntityId(d && d.session, idKeys),
    box ? String(box.id || '') : '',
    box ? String(box.email || '').trim().toLowerCase() : '',
    pickOrigEntityId(box, ['memberId', 'userId', 'accountId'])
  ].join('|');
}

function getOrigConvKey() {
  if (!state) return '';
  var handoffId = state.handoffThreadId || (state.handoff && typeof state.handoff === 'object' ? state.handoff.threadId : '') || '';
  return [
    String(state.quoteThreadId || ''),
    String(handoffId || ''),
    String(state.selectedThreadId || ''),
    String(state.activeThreadId || '')
  ].join('|');
}

function normalizeOriginalChoices(rawChoices) {
  if (!Array.isArray(rawChoices) || !rawChoices.length) return [];
  var list = [];
  var seenReadIds = Object.create(null);
  var subjCounts = Object.create(null);
  for (var i = 0; i < rawChoices.length; i++) {
    var item = rawChoices[i];
    if (!item || typeof item !== 'object') continue;
    var readId = typeof item.readId === 'string'
      ? item.readId.trim()
      : (typeof item.readId === 'number' && isFinite(item.readId) ? String(item.readId) : '');
    if (!readId || seenReadIds[readId]) continue;
    seenReadIds[readId] = true;
    var label = typeof item.label === 'string' ? item.label.trim() : '';
    var subject = typeof item.subject === 'string' ? item.subject.trim() : '';
    var baseSubject = subject || '(제목 없음)';
    subjCounts[baseSubject] = (subjCounts[baseSubject] || 0) + 1;
    list.push({ readId: readId, label: label, subject: subject, baseSubject: baseSubject });
  }
  var subjSeen = Object.create(null);
  var usedSubjects = Object.create(null);
  for (var j = 0; j < list.length; j++) {
    var c = list[j];
    var total = subjCounts[c.baseSubject] || 0;
    c.displayLabel = c.label || ('후보 ' + (j + 1));
    var disp = c.baseSubject;
    if (total > 1 || usedSubjects[disp]) {
      var n = (subjSeen[c.baseSubject] || 0) + 1;
      subjSeen[c.baseSubject] = n;
      disp = c.baseSubject + ' (' + n + ')';
      while (usedSubjects[disp] || (disp !== c.baseSubject && subjCounts[disp])) {
        n++;
        subjSeen[c.baseSubject] = n;
        disp = c.baseSubject + ' (' + n + ')';
      }
    }
    usedSubjects[disp] = true;
    c.displaySubject = disp;
  }
  return list;
}

function getChoicesSig(choices) {
  if (!Array.isArray(choices)) return '';
  var out = [];
  for (var i = 0; i < choices.length; i++) {
    out.push(choices[i].readId + '\t' + choices[i].displayLabel + '\t' + choices[i].displaySubject);
  }
  return out.join('\n');
}

function findOriginalChoice(ctx, readId) {
  if (!ctx || !ctx.choiceMode || !readId || !Array.isArray(ctx.choices)) return null;
  for (var i = 0; i < ctx.choices.length; i++) {
    if (ctx.choices[i].readId === readId) return ctx.choices[i];
  }
  return null;
}

function sameOriginalTarget(cur, ref) {
  if (!cur || !ref) return false;
  if (cur.threadId !== ref.threadId || cur.boxId !== ref.boxId || cur.memberKey !== ref.memberKey) return false;
  if (Boolean(cur.choiceMode) !== Boolean(ref.choiceMode)) return false;
  if (ref.choiceMode) {
    if (ref.readId && !findOriginalChoice(cur, ref.readId)) return false;
    return Array.isArray(cur.choices) && cur.choices.length > 0;
  }
  return cur.evidenceId === ref.evidenceId;
}

function getOriginalCtx(threadOrId) {
  let thread = findThread(
    typeof threadOrId === 'string'
      ? threadOrId
      : (threadOrId && typeof threadOrId === 'object' ? threadOrId.id : null)
  );
  if (!thread || isDemoMode() || !isOrigAuthValid()) return null;
  if (!state.data || !Array.isArray(state.data.boxes)) return null;
  var box = state.data.boxes.find(function (item) { return item.id === thread.boxId; });
  if (!box) return null;
  var memberKey = getOrigMemberKey(box);
  var evId = typeof thread.evidenceId === 'string'
    ? thread.evidenceId.trim()
    : (thread.evidenceId == null ? '' : String(thread.evidenceId).trim());
  if (thread.awaitingEvidence) {
    if (evId) return null;
    var choices = normalizeOriginalChoices(thread.originalChoices);
    if (!choices.length) return null;
    return {
      thread: thread, box: box, threadId: thread.id, evidenceId: '', boxId: box.id,
      memberKey: memberKey, choiceMode: true, choices: choices,
      directOriginal: false, canReadOriginal: true, canOpenMailbox: true
    };
  }
  if (!evId) return null;
  return {
    thread: thread, box: box, threadId: thread.id, evidenceId: evId, boxId: box.id,
    memberKey: memberKey, choiceMode: false, choices: [],
    directOriginal: thread.directOriginal === true, canReadOriginal: thread.canReadOriginal === true,
    canOpenMailbox: true
  };
}

function onOrigKeydown(e) {
  if (origState.active && (e.key === 'Escape' || e.key === 'Esc')) {
    e.preventDefault();
    closeOriginalDialog(true);
  }
}

function closeOriginalDialog(restoreFocus) {
  var prev = origState.active;
  origState.active = null;
  origState.seq++;
  document.removeEventListener('keydown', onOrigKeydown, true);
  var dlg = origState.dialog;
  if (dlg) {
    origState.title.textContent = '';
    origState.meta.textContent = '';
    origState.note.textContent = '';
    origState.note.hidden = true;
    origState.body.textContent = '';
    if (typeof dlg.close === 'function' && dlg.open) {
      try { dlg.close(); } catch (_) {}
    }
    dlg.removeAttribute('open');
    if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
  }
  if (restoreFocus && prev) {
    var target = prev.opener && prev.opener.isConnected ? prev.opener : null;
    if (!target && prev.openerKey) {
      var scopeRoot = prev.inQuoteHeader && refs.quoteFormHeader ? refs.quoteFormHeader : refs.shell;
      var list = scopeRoot.querySelectorAll('button[data-orig-key]');
      for (var i = 0; i < list.length; i++) {
        if (list[i].getAttribute('data-orig-key') === prev.openerKey) { target = list[i]; break; }
      }
    }
    if (target && !target.disabled && typeof target.focus === 'function') target.focus();
  }
}

function syncOriginalContext() {
  var expKeys = Object.keys(origState.expandedChoices);
  for (var i = 0; i < expKeys.length; i++) {
    var expKey = expKeys[i];
    var exp = origState.expandedChoices[expKey];
    var expCur = exp ? getOriginalCtx(exp.threadId) : null;
    var invalidQuoteScope = exp && exp.scope === 'quote' && state.quoteThreadId !== exp.threadId;
    if (!exp || invalidQuoteScope || !expCur || !expCur.choiceMode || expCur.boxId !== exp.boxId || expCur.memberKey !== exp.memberKey) {
      if (exp && exp.panel) {
        exp.panel.textContent = '';
        exp.panel.hidden = true;
      }
      if (exp && exp.toggleBtn) {
        exp.toggleBtn.setAttribute('aria-expanded', 'false');
      }
      delete origState.expandedChoices[expKey];
    } else if (exp.panel && !exp.panel.hidden) {
      var nextSig = getChoicesSig(expCur.choices);
      if (nextSig !== exp.sig) {
        exp.sig = nextSig;
        fillOriginalChoicePanel(exp.panel, expCur);
      }
    }
  }
  var act = origState.active;
  if (!act) return;
  if (state.quoteThreadId !== act.quoteThreadId || getOrigConvKey() !== act.convKey) {
    closeOriginalDialog(false);
    return;
  }
  var cur = getOriginalCtx(act.threadId);
  if (!sameOriginalTarget(cur, act) || !cur.canReadOriginal) {
    closeOriginalDialog(false);
  }
}

function matchDoneAction(req) {
  if (!req || req.seq !== origState.seq) return null;
  if (state.quoteThreadId !== req.quoteThreadId || getOrigConvKey() !== req.convKey) return null;
  var cur = getOriginalCtx(req.threadId);
  if (!sameOriginalTarget(cur, req)) return null;
  return cur;
}

function ensureOrigDialog() {
  if (origState.dialog) return origState.dialog;
  var dlg = el('dialog', 'card');
  dlg.setAttribute('aria-modal', 'true');
  dlg.style.cssText = 'position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(680px,92vw);max-width:92vw;max-height:85vh;overflow-y:auto;overflow-x:hidden;padding:16px;';
  dlg.addEventListener('cancel', function (e) {
    e.preventDefault();
    closeOriginalDialog(true);
  });
  var head = el('div', 'row');
  var headText = el('div', '');
  var title = el('h3', '', '');
  title.id = 'solio-orig-title';
  dlg.setAttribute('aria-labelledby', title.id);
  var meta = el('p', 'muted', '');
  headText.appendChild(title);
  headText.appendChild(meta);
  var act = el('div', 'actions');
  var closeBtn = el('button', '', '닫기');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', function () { closeOriginalDialog(true); });
  act.appendChild(closeBtn);
  head.appendChild(headText);
  head.appendChild(act);
  var note = el('p', 'muted', '');
  note.hidden = true;
  var body = el('div', '', '');
  body.style.cssText = 'margin-top:12px;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;';
  dlg.appendChild(head);
  dlg.appendChild(note);
  dlg.appendChild(body);
  origState.dialog = dlg;
  origState.title = title;
  origState.meta = meta;
  origState.note = note;
  origState.body = body;
  origState.closeBtn = closeBtn;
  return dlg;
}

function runOriginalAction(kind, ctx, btn, openerKey, readId) {
  if (!api || typeof api.action !== 'function') return;
  var targetReadId = ctx && ctx.choiceMode && typeof readId === 'string' ? readId.trim() : '';
  var checkRef = ctx ? {
    threadId: ctx.threadId,
    boxId: ctx.boxId,
    memberKey: ctx.memberKey,
    choiceMode: Boolean(ctx.choiceMode),
    evidenceId: ctx.evidenceId,
    readId: targetReadId
  } : null;
  var curCtx = ctx ? getOriginalCtx(ctx.threadId) : null;
  var validKind = curCtx && (curCtx.choiceMode
    ? (Boolean(targetReadId) && (kind === 'readOriginal' || kind === 'openMailbox'))
    : (kind === 'openMailbox' ? curCtx.canOpenMailbox : (kind === 'openOriginal' ? curCtx.directOriginal : (kind === 'readOriginal' && curCtx.canReadOriginal))));
  if (!curCtx || !validKind || !sameOriginalTarget(curCtx, checkRef)) {
    closeOriginalDialog(false);
    setNotice('메일함을 다시 확인하고 현재 문의를 열어 주세요.',true,btn);
    return;
  }
  if (origState.active) closeOriginalDialog(false);
  var seq = ++origState.seq;
  var req = {
    seq: seq,
    threadId: curCtx.threadId,
    evidenceId: curCtx.evidenceId,
    readId: targetReadId,
    choiceMode: curCtx.choiceMode,
    boxId: curCtx.boxId,
    memberKey: curCtx.memberKey,
    quoteThreadId: state.quoteThreadId,
    convKey: getOrigConvKey()
  };
  if (kind === 'readOriginal' || (kind === 'openOriginal' && curCtx && curCtx.thread && curCtx.thread.needsReceiptReview === true)) {
    var curChoice = curCtx.choiceMode ? findOriginalChoice(curCtx, req.readId) : null;
    origState.active = {
      seq: seq,
      threadId: req.threadId,
      evidenceId: req.evidenceId,
      readId: req.readId,
      choiceMode: req.choiceMode,
      boxId: req.boxId,
      memberKey: req.memberKey,
      quoteThreadId: req.quoteThreadId,
      convKey: req.convKey,
      opener: btn,
      openerKey: openerKey || '',
      inQuoteHeader: Boolean(btn && refs.quoteFormHeader && refs.quoteFormHeader.contains(btn))
    };
    var dlg = ensureOrigDialog();
    var boxLabel = curCtx.box.label || curCtx.thread.boxLabel || curCtx.box.email || curCtx.box.id;
    origState.title.textContent = (curChoice ? curChoice.displaySubject : curCtx.thread.subject) || '메일 원문';
    origState.meta.textContent = '메일함: ' + boxLabel + (curChoice && curChoice.displayLabel ? ', ' + curChoice.displayLabel : '');
    origState.note.textContent = '';
    origState.note.hidden = true;
    origState.body.textContent = '원문을 불러오는 중…';
    if (!dlg.parentNode) refs.shell.appendChild(dlg);
    if (typeof dlg.showModal === 'function') {
      try { if (!dlg.open) dlg.showModal(); } catch (_) { dlg.setAttribute('open', ''); }
    } else {
      dlg.setAttribute('open', '');
    }
    document.addEventListener('keydown', onOrigKeydown, true);
    origState.closeBtn.focus();
    var readPayload = req.choiceMode
      ? { threadId: req.threadId, readId: req.readId }
      : { threadId: req.threadId, evidenceId: req.evidenceId };
    Promise.resolve().then(function () {
      return api.action(kind, readPayload);
    }).then(function (res) {
      if (!origState.active || origState.active.seq !== req.seq) return;
      var live = matchDoneAction(req);
      if (!live || !live.canReadOriginal) { closeOriginalDialog(false); return; }
      var liveChoice = req.choiceMode ? findOriginalChoice(live, req.readId) : null;
      if (req.choiceMode && !liveChoice) { closeOriginalDialog(false); return; }
      var orig = res && res.ok && res.original;
      var respIdOk = Boolean(orig && (req.choiceMode
        ? (typeof orig.readId === 'string' ? orig.readId.trim() : '') === req.readId
        : String(orig.evidenceId || '').trim() === req.evidenceId));
      if (!orig || orig.threadId !== req.threadId || !respIdOk || typeof orig.text !== 'string') {
        var mismatch = Boolean(orig && (orig.threadId !== req.threadId || !respIdOk));
        closeOriginalDialog(true);
        if (!mismatch) {
          setNotice((res && (res.error || res.message)) || '원문을 불러오지 못했습니다. 메일함에서 확인해 주세요.', true, btn);
        }
        return;
      }
      var liveBoxLabel = live.box.label || live.thread.boxLabel || live.box.email || live.box.id;
      var origSubject = typeof orig.subject === 'string' ? orig.subject.trim() : '';
      var resolvedSubject = origSubject
        ? (liveChoice && origSubject === liveChoice.subject ? liveChoice.displaySubject : origSubject)
        : ((liveChoice && liveChoice.displaySubject) || live.thread.subject || '메일 원문');
      origState.title.textContent = resolvedSubject;
      origState.meta.textContent = '메일함: ' + liveBoxLabel + (liveChoice && liveChoice.displayLabel ? ', ' + liveChoice.displayLabel : '');
      origState.note.textContent = orig.partial ? '일부 내용만 불러왔습니다.' : '';
      origState.note.hidden = !orig.partial;
      origState.body.textContent = orig.text;
      if (origState.dialog.open && !req.choiceMode && !orig.partial && orig.text.trim() && res.receiptToken) {
        rememberDisplayedReceipt(live, res.receiptToken);
        renderDataRegions();
      }
    }, function (err) {
      if (!origState.active || origState.active.seq !== req.seq) return;
      var live = matchDoneAction(req);
      closeOriginalDialog(Boolean(live));
      if (live) {
        setNotice((err && err.message) || '원문을 불러오지 못했습니다. 메일함에서 확인해 주세요.', true, btn);
      }
    });
    return;
  }
  var payload = req.choiceMode
    ? { threadId: req.threadId, readId: req.readId }
    : (kind === 'openMailbox'
      ? { boxId: req.boxId, threadId: req.threadId, evidenceId: req.evidenceId }
      : { threadId: req.threadId, evidenceId: req.evidenceId });
  Promise.resolve().then(function () {
    return api.action(kind, payload);
  }).then(function (res) {
    var live = matchDoneAction(req);
    if (!live) return;
    if (!res || res.ok === false || res.opened === false) {
      var msg = (res && (res.error || res.message)) || (kind === 'openMailbox' ? '메일함을 열지 못했습니다.' : '메일 링크를 열지 못했습니다. 메일함에서 확인해 주세요.');
      setNotice(msg, true, btn);
    }
  }, function (err) {
    var live = matchDoneAction(req);
    if (!live) return;
    var msg = (err && err.message) || (kind === 'openMailbox' ? '메일함을 열지 못했습니다.' : '메일 링크를 열지 못했습니다. 메일함에서 확인해 주세요.');
    setNotice(msg, true, btn);
  });
}

function fillOriginalChoicePanel(panel, ctx) {
  panel.textContent = '';
  panel.appendChild(el('p', 'muted', '순서를 단정할 수 없는 메일 후보입니다. 확인할 원문을 골라 주세요.'));
  for (var i = 0; i < ctx.choices.length; i++) {
    (function (choice) {
      var row = el('div', 'row');
      row.setAttribute('data-orig-choice', choice.readId);

      var badge = choice.displayLabel.charAt(0) === '[' ? choice.displayLabel : ('[' + choice.displayLabel + ']');
      var choiceTitle = badge + ' ' + choice.displaySubject;

      var readBtn = el('button', '', choiceTitle + ' 원문 보기');
      readBtn.type = 'button';
      readBtn.disabled = state.busyCount > 0;
      var readKey = ctx.threadId + ':read:' + choice.readId;
      readBtn.setAttribute('data-orig-key', readKey);
      readBtn.addEventListener('click', function () {
        runOriginalAction('readOriginal', ctx, readBtn, readKey, choice.readId);
      });
      row.appendChild(readBtn);

      var mailActions = el('div', 'actions');
      var mailBtn = el('button', '', '메일함 열기');
      mailBtn.type = 'button';
      mailBtn.disabled = state.busyCount > 0;
      var mailKey = ctx.threadId + ':mailbox:' + choice.readId;
      mailBtn.setAttribute('data-orig-key', mailKey);
      mailBtn.setAttribute('aria-label', choiceTitle + ' 메일함 열기');
      mailBtn.addEventListener('click', function () {
        runOriginalAction('openMailbox', ctx, mailBtn, mailKey, choice.readId);
      });
      mailActions.appendChild(mailBtn);
      row.appendChild(mailActions);

      panel.appendChild(row);
    })(ctx.choices[i]);
  }
}

function mailboxOpenLabel(box) {
  var name = box && PROVIDER_LABELS[box.provider];
  if (!name) return '메일함 열기';
  return (box.provider === 'naver' ? '네이버 메일' : name) + '에서 열기';
}

function appendOriginalControls(host, thread, scope) {
  if (!host) return null;
  var ctx = getOriginalCtx(thread);
  if (!ctx) return null;
  var wrap = host.classList && host.classList.contains('actions') ? host : el('div', 'actions');
  var count = 0;
  if (ctx.choiceMode) {
    var scopeName = scope || 'card';
    var scopeKey = scopeName + ':' + ctx.threadId;
    var prevExp = origState.expandedChoices[scopeKey];
    if (prevExp && (prevExp.boxId !== ctx.boxId || prevExp.memberKey !== ctx.memberKey || (scopeName === 'quote' && state.quoteThreadId !== ctx.threadId))) {
      delete origState.expandedChoices[scopeKey];
      prevExp = null;
    }
    var isExpanded = Boolean(prevExp);
    var panelId = 'orig-choices-' + scopeName + '-' + String(ctx.threadId).replace(/[^a-zA-Z0-9_-]/g, '_');

    var toggleBtn = el('button', '', '원문 후보 보기');
    toggleBtn.type = 'button';
    toggleBtn.disabled = state.busyCount > 0;
    var toggleKey = ctx.threadId + ':primary';
    toggleBtn.setAttribute('data-orig-key', toggleKey);
    toggleBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
    toggleBtn.setAttribute('aria-controls', panelId);

    var panel = el('div', 'orig-choices');
    panel.id = panelId;
    panel.hidden = !isExpanded;
    panel.setAttribute('data-orig-panel', scopeKey);
    if (isExpanded) {
      fillOriginalChoicePanel(panel, ctx);
      origState.expandedChoices[scopeKey] = {
        scope: scopeName,
        threadId: ctx.threadId,
        boxId: ctx.boxId,
        memberKey: ctx.memberKey,
        sig: getChoicesSig(ctx.choices),
        panel: panel,
        toggleBtn: toggleBtn
      };
    }

    toggleBtn.addEventListener('click', function () {
      var liveCtx = getOriginalCtx(ctx.threadId);
      if (!liveCtx || !liveCtx.choiceMode || liveCtx.boxId !== ctx.boxId || liveCtx.memberKey !== ctx.memberKey) {
        delete origState.expandedChoices[scopeKey];
        panel.textContent = '';
        panel.hidden = true;
        toggleBtn.setAttribute('aria-expanded', 'false');
        closeOriginalDialog(false);
        setNotice('메일함을 다시 확인하고 현재 문의를 열어 주세요.', true, toggleBtn);
        return;
      }
      var nextOpen = panel.hidden;
      if (origState.active && (origState.active.threadId !== liveCtx.threadId || !nextOpen)) {
        closeOriginalDialog(false);
      }
      if (nextOpen) {
        fillOriginalChoicePanel(panel, liveCtx);
        panel.hidden = false;
        toggleBtn.setAttribute('aria-expanded', 'true');
        origState.expandedChoices[scopeKey] = {
          scope: scopeName,
          threadId: liveCtx.threadId,
          boxId: liveCtx.boxId,
          memberKey: liveCtx.memberKey,
          sig: getChoicesSig(liveCtx.choices),
          panel: panel,
          toggleBtn: toggleBtn
        };
      } else {
        delete origState.expandedChoices[scopeKey];
        panel.textContent = '';
        panel.hidden = true;
        toggleBtn.setAttribute('aria-expanded', 'false');
      }
    });

    wrap.appendChild(toggleBtn);
    if (wrap !== host) host.appendChild(wrap);
    if (!scope) {
      host.appendChild(panel);
      return null;
    }
    return panel;
  }
  function addBtn(label, kind, roleKey) {
    var b = el('button', '', label);
    b.type = 'button';
    b.disabled = state.busyCount > 0;
    var key = ctx.threadId + ':' + roleKey;
    b.setAttribute('data-orig-key', key);
    b.addEventListener('click', function () { runOriginalAction(kind, ctx, b, key); });
    wrap.appendChild(b);
    count++;
  }
  if (ctx.directOriginal) {
    addBtn('원문 열기', 'openOriginal', 'primary');
    if (ctx.canReadOriginal) addBtn('솔리오에서 원문 보기', 'readOriginal', 'reader');
  } else if (ctx.canReadOriginal) {
    addBtn('원문 보기', 'readOriginal', 'primary');
  }
  if (ctx.canOpenMailbox) addBtn(mailboxOpenLabel(ctx.box), 'openMailbox', 'mailbox');
  if (ctx.thread && ctx.thread.needsReceiptReview === true) {
    var receiptToken = displayedReceiptToken(ctx);
    var receiptBtn = el('button', '', ctx.thread.needsTermsReview === true ? (ctx.thread.sentQuoteReply === true ? '이 회신은 별도 안내입니다' : '아직 견적을 보내지 않았습니다') : '수신 확인만 보냈습니다');
    receiptBtn.type = 'button';
    receiptBtn.disabled = Boolean(isLocked()) || !receiptToken;
    if (!receiptToken) {
      receiptBtn.title = '원문을 먼저 열어 확인해 주세요.';
    }
    receiptBtn.addEventListener('click', function () {
      var live = getOriginalCtx(ctx.threadId);
      var liveToken = displayedReceiptToken(live);
      if (!live || live.memberKey !== ctx.memberKey || live.boxId !== ctx.boxId || live.evidenceId !== ctx.evidenceId || !live.thread || live.thread.needsReceiptReview !== true || !liveToken || isLocked()) {
        return;
      }
      runAction('confirmReceipt', { threadId: live.threadId, evidenceId: live.evidenceId, receiptToken: live.thread.receiptToken }, live.thread.needsTermsReview === true ? '이 회신을 확인했습니다.' : '보낸 메일을 수신 확인으로 처리했습니다.', false);
    });
    wrap.appendChild(receiptBtn);
    count++;
  }
  if (count > 0 && wrap !== host) host.appendChild(wrap);
  return null;
}
