function threadBuckets() {
  var out = { action: [], review: [], waiting_done: [], excluded: [] };
  (state.data.threads || []).forEach(function (t) { out[getThreadBucket(t)].push(t); });
  return out;
}

function listedThread(id) {
  if (!id) return null;
  var list = state.data.threads || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i];
  }
  return null;
}

function workOrder() {
  var bk = threadBuckets();
  return bk.action.concat(bk.review).map(function (t) { return t.id; });
}

var lastWorkOrder = [];
// 고른 메일이 목록에서 빠지면 바로 옆 메일로 넘어간다. 처음에는 맨 위 답장할 메일을 고른다.
function ensureMailSelection() {
  var order = workOrder();
  var id = state.selectedThreadId;
  if (id && listedThread(id)) {
    lastWorkOrder = order;
    return;
  }
  var next = null;
  var at = id ? lastWorkOrder.indexOf(id) : -1;
  if (at !== -1) {
    for (var i = at + 1; i < lastWorkOrder.length && !next; i++) {
      if (order.indexOf(lastWorkOrder[i]) !== -1) next = lastWorkOrder[i];
    }
    for (var j = at - 1; j >= 0 && !next; j--) {
      if (order.indexOf(lastWorkOrder[j]) !== -1) next = lastWorkOrder[j];
    }
  }
  state.selectedThreadId = next || order[0] || null;
  revealThreadBucket(state.selectedThreadId);
  lastWorkOrder = order;
}

function revealThreadBucket(id) {
  var t = id ? findThread(id) : null;
  if (!t) return;
  var bucket = getThreadBucket(t);
  if (bucket !== 'action') state.openBuckets[bucket] = true;
}

function neighbourId(id) {
  var order = workOrder();
  var at = order.indexOf(id);
  if (at === -1) return state.selectedThreadId;
  return order[at + 1] || order[at - 1] || null;
}

// 목록 줄과 자세히 머리의 첫 이름. 아직 견적이 없는 견적 문의는 다음 할 일인 「견적 필요」로 부른다(견적 탭과 같은 말)
function rowStatusLabel(t) {
  if (t && t.kind === 'quote' && t.sentQuoteReply !== true && normalizeThreadStatus(t) === 'reply' && getThreadBucket(t) === 'action' && !currentThreadQuote(t)) return '견적 필요';
  return threadStatusLabel(t);
}

function mailRow(t) {
  var bucket = getThreadBucket(t);
  var work = bucket === 'action' || bucket === 'review';
  var li = el('li', 't-item' + (work ? '' : ' dim'));
  var b = el('button', 't-row');
  b.type = 'button';
  b.setAttribute('data-row-key', 't:' + t.id);
  b.setAttribute('data-fk', 'row:t:' + t.id);
  b.setAttribute('data-thread-id', String(t.id));
  if (state.selectedThreadId === t.id) b.setAttribute('aria-current', 'true');
  var main = el('span', 't-main');
  main.appendChild(el('span', 't-t', t.subject || '(제목 없음)'));
  var d = el('span', 't-d');
  d.appendChild(el('em', '', rowStatusLabel(t)));
  d.appendChild(document.createTextNode((work ? t.request : t.reason) || t.reason || ''));
  main.appendChild(d);
  b.appendChild(main);
  b.appendChild(el('span', 't-meta', shortTime(t.lastAt)));
  b.addEventListener('click', function () { selectThread(t.id, { open: true }); });
  b.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    var at = menuPoint(e, b);
    selectThread(t.id);
    openCtx(at.x, at.y, mailMenu(t.id), 'row:t:' + t.id);
  });
  li.appendChild(b);
  return li;
}

function renderThreadsList() {
  ensureMailSelection();
  var pane = refs.mailList;
  var top = pane.scrollTop;
  keepFocus(refs.threadsRegion, function () {
    clearNode(refs.threadsRegion);
    buildMailList(refs.threadsRegion);
  });
  pane.scrollTop = top;
  updateSheetNav();
}

function buildMailList(R) {
  if (isEmptyLive()) {
    buildFirstRun(R);
    return;
  }
  var boxes = state.data.boxes || [];
  var threads = state.data.threads || [];
  var bk = threadBuckets();
  var kicker = isDemoMode()
    ? '예시 메일함 ' + boxes.length + '곳'
    : (boxes.length === 1 ? (boxes[0].label || '메일함 1곳') : (boxes.length ? '메일함 ' + boxes.length + '곳' : '답장할 메일'));
  R.appendChild(el('p', 't-k', kicker));
  if (!state.loaded) {
    sayLines(R, '메일함을', '불러오고 있습니다.');
    ghostRows(R, 4);
    return;
  }
  if (!threads.length) {
    if (isScanRunning()) {
      sayLines(R, '메일함을 읽고 있습니다.', '곧 목록이 채워집니다.');
      ghostRows(R, 4);
    } else {
      sayLines(R, '아직 읽은 메일이 없습니다.', '새 메일을 기다립니다.');
      R.appendChild(el('p', 't-tail', '아래 상태줄의 다시 확인을 누르면 메일함을 새로 읽습니다.'));
    }
    if (state.data.hasMore) appendMore(R);
    return;
  }
  sayLines(R, '메일 ' + threads.length + '통을 살폈습니다.', bk.action.length ? bk.action.length + '통에 답장하면 됩니다.' : '지금 답장할 메일은 없습니다.');
  if (bk.review.length) R.appendChild(el('p', 't-tail', '직접 확인이 필요한 ' + bk.review.length + '통은 아래에 따로 모았습니다.'));
  if (bk.action.length) {
    var ul = el('ul', 't-list');
    bk.action.forEach(function (t) { ul.appendChild(mailRow(t)); });
    R.appendChild(ul);
  } else {
    R.appendChild(el('p', 't-quiet', '새 메일이 오면 여기에 먼저 올라옵니다.'));
  }
  var aux = el('div', 't-aux');
  [['review', '직접 확인할 메일'], ['waiting_done', '회신 대기와 처리한 메일'], ['excluded', '자동 안내']].forEach(function (g) {
    var items = bk[g[0]];
    if (!items.length) return;
    var open = Boolean(state.openBuckets[g[0]]);
    var btn = el('button', 't-more');
    btn.type = 'button';
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('data-fk', 'grp:' + g[0]);
    var label = el('span', '', g[1]);
    label.appendChild(el('b', '', String(items.length)));
    btn.appendChild(label);
    btn.appendChild(icon('down'));
    btn.addEventListener('click', function () {
      state.openBuckets[g[0]] = !open;
      renderThreadsList();
    });
    aux.appendChild(btn);
    if (open) {
      var sub = el('ul', 't-list t-sub');
      items.forEach(function (t) { sub.appendChild(mailRow(t)); });
      aux.appendChild(sub);
    }
  });
  if (aux.firstChild) R.appendChild(aux);
  if (state.data.hasMore) appendMore(R);
}

function appendMore(R) {
  var wrap = el('div', 't-load');
  var more = el('button', 'btn s', '메일 더 불러오기');
  more.type = 'button';
  more.disabled = isLocked();
  more.setAttribute('data-fk', 'more');
  more.addEventListener('click', function () {
    if (!isLocked()) runAction('more', {}, '', false);
  });
  wrap.appendChild(more);
  R.appendChild(wrap);
}

function buildFirstRun(R) {
  R.appendChild(el('p', 't-k', '처음 쓰는 날'));
  sayLines(R, '아직 연결된 메일함이 없습니다.', '메일함 하나만 연결하면 됩니다.');
  R.appendChild(el('p', 't-tail', '연결하면 솔리오가 답장할 메일과 견적 문의를 먼저 골라 답장까지 써 둡니다. 받은 메일은 바꾸거나 지우지 않습니다.'));
  var narrowRow = el('div', 't-tools only-narrow');
  var narrowBtn = el('button', 'primary', '메일함 연결하기');
  narrowBtn.type = 'button';
  narrowBtn.addEventListener('click', function () { openConnect(); });
  narrowRow.appendChild(narrowBtn);
  R.appendChild(narrowRow);
  var steps = el('ol', 't-steps');
  [
    ['01', '메일함 연결', '쓰고 있는 메일함 하나를 고릅니다.'],
    ['02', '솔리오가 읽기', '답장할 메일과 견적 문의를 먼저 골라 둡니다.'],
    ['03', '답장과 견적', '써 둔 답장을 솔리오의 「오늘」에서 보냅니다.']
  ].forEach(function (s) {
    var li = el('li');
    li.appendChild(el('small', 'n', s[0]));
    var body = el('div');
    body.appendChild(el('b', '', s[1]));
    body.appendChild(el('span', '', s[2]));
    li.appendChild(body);
    steps.appendChild(li);
  });
  R.appendChild(steps);
  if (hasOrderTab) {
    var alt = el('div', 't-alt');
    alt.appendChild(el('span', '', '메일 없이 카톡과 인스타 주문만 정리할 수도 있습니다.'));
    var orderBtn = el('button', 'btn s', '메신저 주문 열기');
    orderBtn.type = 'button';
    orderBtn.addEventListener('click', function () { switchTab('order', 'tab'); });
    alt.appendChild(orderBtn);
    R.appendChild(alt);
  }
}

var lastMailDetailId = null;
function renderMailDetail() {
  ensureMailSelection();
  var pane = refs.mailDetail;
  var t = isEmptyLive() ? null : listedThread(state.selectedThreadId);
  var same = Boolean(t) && lastMailDetailId === t.id;
  var top = pane.scrollTop;
  keepFocus(refs.mailDetailRegion, function () {
    clearNode(refs.mailDetailRegion);
    if (isEmptyLive()) return;
    refs.mailDetailRegion.appendChild(t ? buildMailDetail(t, !same) : mailEmpty());
  });
  if (same) pane.scrollTop = top;
  else if (lastMailDetailId !== (t ? t.id : null)) pane.scrollTop = 0;
  lastMailDetailId = t ? t.id : null;
  placeConnect();
  updateSheetNav();
}

function mailEmpty() {
  var w = el('div', 'd-wrap d-empty');
  var h = el('h2', 'd-h');
  if (!state.loaded) {
    h.appendChild(document.createTextNode('메일함을'));
    h.appendChild(el('b', '', '불러오고 있습니다.'));
    w.appendChild(h);
    return w;
  }
  if ((state.data.threads || []).length) {
    h.appendChild(document.createTextNode('지금 답장할'));
    h.appendChild(el('b', '', '메일이 없습니다.'));
    w.appendChild(h);
    w.appendChild(el('p', 'd-lead', '회신을 기다리는 메일과 처리한 메일은 왼쪽 아래 묶음에서 다시 볼 수 있습니다.'));
  } else {
    h.appendChild(document.createTextNode('새 메일이 오면'));
    h.appendChild(el('b', '', '여기서 바로 답장합니다.'));
    w.appendChild(h);
    w.appendChild(el('p', 'd-lead', '솔리오가 답장할 메일을 먼저 골라 초안까지 써 둡니다.'));
  }
  return w;
}

// 이 창에 보이는 답장 글. 솔리오에서는 견적을 셈해 저장했을 때만 여기 서고, 그 밖의 답장은 「오늘」이 써 둔다
function draftFor(t) {
  if (!t || t.sentQuoteReply === true) return '';
  var b = getThreadBucket(t);
  if (b !== 'action' && b !== 'review') return '';
  var q = currentThreadQuote(t);
  return String((q && q.replyDraft) || (isDemoMode() ? t.replyDraft : '') || '');
}

// 「오늘」을 열어 이 문의의 답장을 펼친다. 셈하던 견적을 아직 저장하지 않았으면 그 견적부터 저장하시게 한다
function todayButton(threadId, cls) {
  var btn = el('button', cls, '오늘에서 보내기');
  btn.type = 'button';
  btn.setAttribute('data-fk', 'today');
  btn.addEventListener('click', function () {
    var form = state.quoteForms[threadId], open = quoteUnsaved(form);
    if (open) {
      openQuoteForThread(findThread(threadId));
      setNotice('적으신 견적을 먼저 저장해 주세요. 저장한 견적이 답장에 들어갑니다.', false);
      return;
    }
    // 다른 문의에 적던 칸이 있으면 창을 닫지 않고 감춰 둔다
    var keep = Object.keys(state.quoteForms).some(function (id) { return quoteUnsaved(state.quoteForms[id]); }) ||
      Object.keys(state.handoffForms).some(function (id) { return hasHandoffUserEdits(state.handoffForms[id]); });
    api.action('today', { threadId: threadId, keep: keep }).then(function (res) {
      if (!res || res.ok === false) setNotice((res && res.message) || '「오늘」을 열지 못했습니다. 솔리오 창에서 열어 주세요.', true, btn);
    }, function () { setNotice('「오늘」을 열지 못했습니다. 솔리오 창에서 열어 주세요.', true, btn); });
  });
  return btn;
}

function buildMailDetail(t, entering) {
  var bucket = getThreadBucket(t);
  var isAction = bucket === 'action';
  var isReview = bucket === 'review';
  var work = isAction || isReview;
  var busy = state.busyCount > 0;
  var w = el('div', 'd-wrap' + (entering ? ' enter' : ''));

  var k = el('p', 'd-k');
  var stepLabel = rowStatusLabel(t);
  k.appendChild(el('span', isAction ? 'on' : '', stepLabel));
  if (t.kind === 'quote' && stepLabel !== '견적 필요') k.appendChild(el('span', '', '견적 문의'));
  if (t.boxLabel) k.appendChild(el('span', '', t.boxLabel));
  var when = fmtWhen(t.lastAt);
  if (when) k.appendChild(el('span', 'n', when));
  w.appendChild(k);
  w.appendChild(el('h2', 'd-h', t.subject || '(제목 없음)'));
  if (t.reason) w.appendChild(el('p', 'd-lead', t.reason));

  if (work && t.request) {
    var reqSec = el('section', 'd-sec');
    reqSec.appendChild(secHead(isReview ? '확인할 내용' : requestHeading(t)));
    reqSec.appendChild(el('blockquote', 'd-quote', t.request));
    w.appendChild(reqSec);
    var facts = t.quoteRequest;
    if (facts && t.kind === 'quote') {
      var asked = t.asked || [];
      // 초안이 묻는 조건만 찾지 못했다고 적는다. 나머지는 메일이나 첨부에 적혀 있을 수 있고, 납품 범위는 제목에라도 적혀 있어 원문을 보게 한다.
      var condition = function (name, key, value, cls) {
        if (value) return [name, value, cls];
        return [name, key !== 'scope' && asked.indexOf(key) >= 0 ? '찾지 못했습니다' : '원문에서 확인', 'muted'];
      };
      var revisions = Number.isInteger(facts.revisions) ? facts.revisions + '회' : '';
      // 조건이 모두 빠졌거나, 읽은 값도 빠진 조건도 없으면 줄마다 같은 말이 되풀이되므로 제목 옆 한 줄로 줄인다.
      var known = facts.scope || facts.quantity || revisions || facts.deadline;
      var rows = asked.length < (t.withoutDrafts ? 3 : 4) && (known || asked.length) ? [
        condition('납품 범위', 'scope', facts.scope),
        condition('수량', 'quantity', facts.quantity ? String(facts.quantity) + (facts.unit || '') : '', 'n'),
        revisions || !t.withoutDrafts ? condition('수정', 'revisions', revisions, 'n') : null,
        condition('납기', 'deadline', facts.deadline ? (facts.deadlineIsLimit === true ? facts.deadline + '까지 납품' : '희망 ' + facts.deadline) : '')
      ].filter(Boolean) : [];
      var caution = Boolean(facts.review || !facts.scope || !facts.quantity);
      if (rows.length || caution) {
        var factSec = el('section', 'd-sec');
        factSec.appendChild(secHead('솔리오가 읽은 조건', rows.length ? '' : asked.length ? '메일에서 조건을 찾지 못했습니다' : '정확한 값을 읽지 못했습니다'));
        if (rows.length) factSec.appendChild(tabRows(rows));
        if (caution) factSec.appendChild(el('p', 'd-note warn', '금액은 원문에서 조건을 한 번 더 확인한 뒤 정합니다.'));
        w.appendChild(factSec);
      }
    }
  }

  var shownDraft = draftFor(t);
  var latestQuote = work ? currentThreadQuote(t) : null;
  if ((isAction || (isReview && shownDraft)) && t.sentQuoteReply !== true) {
    var draftSec = el('section', 'd-sec');
    draftSec.appendChild(secHead(shownDraft ? '답장 초안' : '답장', latestQuote && latestQuote.replyDraft ? '저장한 견적 기준' : ''));
    var box = el('div', 'd-draft');
    box.appendChild(el('div', shownDraft ? 'd-txt' : 'd-txt muted', shownDraft || (isDemoMode() ? '아직 준비된 답장 초안이 없습니다.' : '답장은 솔리오의 「오늘」에서 읽어 보고 보냅니다.')));
    var bar = el('div', 'd-bar');
    var sends = isAction && !isDemoMode();
    bar.appendChild(el('span', 'd-hint', shownDraft && sends ? '보내기는 솔리오의 「오늘」에서 합니다.' : ''));
    if (shownDraft) {
      var copyBtn = el('button', 'btn s');
      copyBtn.type = 'button';
      copyBtn.setAttribute('data-fk', 'copy');
      copyBtn.appendChild(document.createTextNode('초안 복사'));
      copyBtn.addEventListener('click', function () { copyText(shownDraft, copyBtn, '초안을 복사했습니다.'); });
      bar.appendChild(copyBtn);
    }
    if (sends) bar.appendChild(todayButton(t.id, 'btn s'));
    box.appendChild(bar);
    draftSec.appendChild(box);
    w.appendChild(draftSec);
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
  var canQuote = t.kind === 'quote' && t.sentQuoteReply !== true;
  if (isAction) {
    if (canQuote) {
      addBtn('견적 작성', 'go', 'quote', function () { openQuoteForThread(t); }, true);
      addBtn('완료 표시', '', 'mark', function () { markThread(t); });
    } else {
      addBtn('완료 표시', 'go', 'mark', function () { markThread(t); }, true);
    }
    addBtn('직원에게 넘기기', '', 'handoff', function () { openHandoffForThread(t); });
  } else if (isReview) {
    addBtn('다시 열기', 'primary', 'reopen', function () { reopenThread(t); }, true);
    addBtn('완료 표시', '', 'mark', function () { markThread(t); });
    if (canQuote) addBtn('견적 작성', '', 'quote', function () { openQuoteForThread(t); });
    addBtn('직원에게 넘기기', '', 'handoff', function () { openHandoffForThread(t); });
  } else {
    addBtn('다시 열기', 'primary', 'reopen', function () { reopenThread(t); }, true);
  }
  w.appendChild(act);
  var orig = el('div', 'd-btns d-orig actions');
  var choicePanel = appendOriginalControls(orig, t, 'mail');
  if (orig.firstChild) w.appendChild(orig);
  if (choicePanel) w.appendChild(choicePanel);
  w.appendChild(helpLine([
    primaryLabel ? [['Ctrl', 'Enter'], primaryLabel] : null,
    work ? [['E'], '완료 표시'] : null,
    shownDraft ? [['C'], '초안 복사'] : null,
    [['J', 'K'], '다음과 이전 메일']
  ]));

  var det = el('details', '');
  det.open = Boolean(state.openEvidence[t.id]);
  det.addEventListener('toggle', function () { state.openEvidence[t.id] = det.open; });
  det.appendChild(el('summary', '', '검토 근거 보기'));
  if (t.boxLabel) det.appendChild(el('p', 'muted', '메일함: ' + t.boxLabel));
  if (t.reason) det.appendChild(el('p', 'muted', '이렇게 분류한 까닭: ' + t.reason));
  if (t.reading && !t.reading.complete) {
    det.appendChild(el('p', 'muted', t.reading.source === 'snippet'
      ? '메일 미리보기만 확인했습니다. 견적을 작성하기 전에 원문을 열어 주세요.'
      : t.reading.reason || '견적을 작성하기 전에 메일 원문을 확인해 주세요.'));
  }
  if (getThreadExcerpt(t)) det.appendChild(el('p', '', '검토 근거: ' + getThreadExcerpt(t)));
  if (latestQuote) {
    det.appendChild(el('p', 'muted', '최근 견적: ' + latestQuote.title + ', 합계 ' + formatTotal(latestQuote.total)));
  }
  w.appendChild(det);
  return w;
}

function markThread(t) {
  if (!t || isLocked()) return;
  var id = t.id;
  var next = neighbourId(id);
  var wasSelected = state.selectedThreadId === id;
  var before = normalizeThreadStatus(t);
  var review = before === 'review';
  runAction('mark', { threadId: id, evidenceId: t.evidenceId }, review ? '완료로 표시했습니다. 처리한 메일에서 다시 열 수 있습니다.' : '완료로 표시했습니다.', false, review ? null : {
    undo: function () { undoMark(id, before); }
  }).then(function (ok) {
    if (ok && wasSelected && state.selectedThreadId === id && next !== id) {
      state.selectedThreadId = next;
      revealThreadBucket(next);
      renderThreadsList();
      renderMailDetail();
    }
  });
}

function undoMark(id, before) {
  var t = findThread(id);
  if (!t || isLocked()) return;
  runAction('reopen', { threadId: id, evidenceId: t.evidenceId }, before === 'reply' ? '되돌렸습니다. 답장할 메일로 돌아왔습니다.' : '답장할 메일로 다시 열었습니다.', false).then(function (ok) {
    if (ok) selectThread(id);
  });
}

function reopenThread(t) {
  if (!t || isLocked()) return;
  runAction('reopen', { threadId: t.id, evidenceId: t.evidenceId }, '답장할 메일로 다시 열었습니다.', false);
}

function selectThread(id, opts) {
  opts = opts || {};
  var t = listedThread(id);
  if (!t) return;
  var bucket = getThreadBucket(t);
  if (bucket !== 'action') state.openBuckets[bucket] = true;
  if (state.activeTab !== 'mail') {
    state.activeTab = 'mail';
    state.sheet = false;
    closeCtx();
    syncTabVisibility();
    renderTopRegion();
  }
  var changed = state.selectedThreadId !== id;
  state.selectedThreadId = id;
  renderThreadsList();
  if (changed || !refs.mailDetailRegion.firstChild) renderMailDetail();
  revealCurrent('mail');
  if (opts.open) setSheet(true);
  updateSheetNav();
}

function mailMenu(id) {
  var t = listedThread(id);
  if (!t) return [];
  var bucket = getThreadBucket(t);
  var work = bucket === 'action' || bucket === 'review';
  var busy = isLocked();
  var items = [{ label: '열기', run: function () { selectThread(id, { open: true }); } }];
  if (work && t.kind === 'quote' && t.sentQuoteReply !== true) {
    items.push({ label: '견적 작성', disabled: busy, run: function () { var cur = findThread(id); if (cur) openQuoteForThread(cur); } });
  }
  if (work) items.push({ label: '완료 표시', key: 'E', disabled: busy, run: function () { markThread(findThread(id)); } });
  if (bucket !== 'action') items.push({ label: '다시 열기', disabled: busy, run: function () { reopenThread(findThread(id)); } });
  if (work) items.push({ label: '직원에게 넘기기', disabled: busy, run: function () { var cur = findThread(id); if (cur) openHandoffForThread(cur); } });
  var draft = draftFor(t);
  if (draft) {
    items.push({ sep: true });
    items.push({ label: '초안 복사', key: 'C', run: function () { copyText(draftFor(findThread(id)) || draft, null, '초안을 복사했습니다.'); } });
  }
  return items;
}
