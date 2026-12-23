// Ctrl K: 메일, 견적, 인계를 찾고 할 일을 바로 고른다.
var pal = null;
function paletteGroups(query) {
  var groups = [];
  var q = String(query || '').trim().toLowerCase();
  var match = function (it) {
    if (!q) return true;
    return (String(it.label) + ' ' + String(it.sub || '')).toLowerCase().indexOf(q) !== -1;
  };
  function push(title, items, limit) {
    var list = items.filter(Boolean).filter(match);
    if (!q && limit) list = list.slice(0, limit);
    if (list.length) groups.push({ title: title, items: list });
  }

  var cur = state.activeTab === 'mail' ? listedThread(state.selectedThreadId) : null;
  if (cur) {
    var bucket = getThreadBucket(cur);
    var work = bucket === 'action' || bucket === 'review';
    var busy = isLocked();
    push('이 메일', [
      work && cur.kind === 'quote' && cur.sentQuoteReply !== true ? { label: '견적 작성', sub: cur.subject, run: function () { openQuoteForThread(cur); } } : null,
      work && !busy ? { label: '완료 표시', sub: cur.subject, key: 'E', run: function () { markThread(cur); } } : null,
      bucket !== 'action' && !busy ? { label: '다시 열기', sub: cur.subject, run: function () { reopenThread(cur); } } : null,
      work ? { label: '직원에게 넘기기', sub: cur.subject, run: function () { openHandoffForThread(cur); } } : null,
      draftFor(cur) ? { label: '초안 복사', sub: cur.subject, key: 'C', run: function () { copyText(draftFor(cur), null, '초안을 복사했습니다.'); } } : null
    ]);
  }

  var tabs = visibleTabs();
  push('자리 이동', tabs.map(function (tab, i) {
    return { label: TAB_INFO[tab].l, sub: '', key: 'Ctrl ' + (i + 1), run: function () { switchTab(tab, 'list'); } };
  }));

  push('할 일', [
    canScan() ? { label: '메일함 다시 확인', sub: '새 메일을 읽어 옵니다', run: runScan } : null,
    state.data.hasMore && !isLocked() ? { label: '메일 더 불러오기', sub: '지난 메일을 더 읽어 옵니다', run: function () { runAction('more', {}, '', false); } } : null,
    { label: '새 메일함 연결', sub: 'Gmail, 네이버, Outlook', run: openConnect },
    hasOrderTab ? { label: '카톡과 인스타 주문 정리', sub: '메신저 주문 칸을 엽니다', run: function () { switchTab('order', 'tab'); } } : null
  ]);

  push('메일', (state.data.threads || []).map(function (t) {
    return {
      label: t.subject || '(제목 없음)',
      sub: threadStatusLabel(t) + (t.boxLabel ? ', ' + t.boxLabel : '') + (t.request ? ', ' + t.request : ''),
      run: function () { selectThread(t.id, { open: true }); if (!isNarrow()) focusRow(); }
    };
  }), 8);

  push('저장한 견적', savedQuoteGroups({}).map(function (g) {
    return {
      label: g.latest.title || '견적 초안',
      sub: (g.latest.subject ? g.latest.subject + ', ' : '') + formatTotal(g.latest.total),
      run: function () { openSavedQuote(g.threadId); }
    };
  }), 5);

  push('인계', sortedHandoffs().map(function (h) {
    return {
      label: handoffSubject(h),
      sub: handoffStateLabel(h) + (h.to ? ', ' + h.to : '') + (h.next ? ', ' + h.next : ''),
      run: function () { selectHandoffItem(h.id, { open: true }); }
    };
  }), 5);
  return groups;
}

function openPalette() {
  if (pal) {
    pal.input.focus();
    pal.input.select();
    return;
  }
  closeCtx(false);
  closeOriginalDialog(false);
  var prevFocus = document.activeElement;
  var back = el('div', 'pal-back');
  var box = el('div', 'pal');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', '찾기와 명령');
  var inWrap = el('div', 'pal-in');
  inWrap.appendChild(icon('search'));
  var input = el('input', '');
  input.type = 'text';
  input.placeholder = '메일, 견적, 인계를 찾거나 할 일을 고르세요';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-expanded', 'true');
  input.setAttribute('aria-controls', 'pal-list');
  input.setAttribute('aria-autocomplete', 'list');
  inWrap.appendChild(input);
  var list = el('div', 'pal-list');
  list.id = 'pal-list';
  list.setAttribute('role', 'listbox');
  var foot = el('div', 'pal-foot');
  [[['↑', '↓'], '고르기'], [['Enter'], '실행'], [['Esc'], '닫기']].forEach(function (f) {
    var s = el('span', '');
    f[0].forEach(function (key) { s.appendChild(el('kbd', '', key)); });
    s.appendChild(document.createTextNode(f[1]));
    foot.appendChild(s);
  });
  box.appendChild(inWrap);
  box.appendChild(list);
  box.appendChild(foot);
  back.appendChild(box);
  refs.shell.appendChild(back);
  pal = { back: back, input: input, list: list, flat: [], index: 0, prevFocus: prevFocus };
  back.addEventListener('mousedown', function (e) {
    if (e.target === back) {
      e.preventDefault();
      closePalette(true);
    } else if (e.target !== input && e.target !== list) {
      e.preventDefault();
    }
  });
  input.addEventListener('input', function () {
    pal.index = 0;
    fillPalette();
  });
  input.addEventListener('keydown', palKeys);
  fillPalette();
  input.focus();
}

function fillPalette() {
  if (!pal) return;
  var groups = paletteGroups(pal.input.value);
  clearNode(pal.list);
  pal.flat = [];
  if (!groups.length) {
    pal.list.appendChild(el('p', 'pal-none', '찾는 항목이 없습니다.'));
    pal.input.removeAttribute('aria-activedescendant');
    return;
  }
  if (pal.index >= 0 && pal.index >= groups.reduce(function (n, g) { return n + g.items.length; }, 0)) pal.index = 0;
  groups.forEach(function (g) {
    pal.list.appendChild(el('div', 'pal-g', g.title));
    g.items.forEach(function (it) {
      var n = pal.flat.length;
      var row = el('div', 'pal-i');
      row.id = 'pal-o-' + n;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', n === pal.index ? 'true' : 'false');
      var text = el('div', '');
      text.appendChild(el('b', '', it.label));
      if (it.sub) text.appendChild(el('span', '', it.sub));
      row.appendChild(text);
      if (it.key) row.appendChild(el('kbd', '', it.key));
      row.addEventListener('mousemove', function () {
        if (pal && pal.index !== n) markPalette(n);
      });
      row.addEventListener('mousedown', function (e) { e.preventDefault(); });
      row.addEventListener('click', function () { runPalette(n); });
      pal.list.appendChild(row);
      pal.flat.push({ item: it, row: row });
    });
  });
  markPalette(pal.index);
}

function markPalette(n) {
  if (!pal || !pal.flat.length) return;
  pal.index = Math.max(0, Math.min(n, pal.flat.length - 1));
  pal.flat.forEach(function (f, i) { f.row.setAttribute('aria-selected', i === pal.index ? 'true' : 'false'); });
  var row = pal.flat[pal.index].row;
  pal.input.setAttribute('aria-activedescendant', row.id);
  row.scrollIntoView({ block: 'nearest' });
}

function runPalette(n) {
  if (!pal || !pal.flat[n]) return;
  var it = pal.flat[n].item;
  closePalette(false);
  it.run();
  if (!document.activeElement || document.activeElement === document.body) {
    if (state.sheet && isNarrow()) {
      var detail = activeDetailPane();
      if (detail) detail.focus({ preventScroll: true });
    } else {
      focusList();
    }
  }
}

function palKeys(e) {
  if (!pal) return;
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!pal.flat.length) return;
    var n = pal.index + (e.key === 'ArrowDown' ? 1 : -1);
    if (n < 0) n = pal.flat.length - 1;
    if (n >= pal.flat.length) n = 0;
    markPalette(n);
  } else if (e.key === 'PageDown' || e.key === 'PageUp') {
    e.preventDefault();
    markPalette(pal.index + (e.key === 'PageDown' ? 6 : -6));
  } else if (e.key === 'Enter') {
    e.preventDefault();
    runPalette(pal.index);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closePalette(true);
  } else if (e.key === 'Tab') {
    e.preventDefault();
  }
}

function closePalette(restoreFocus) {
  if (!pal) return;
  var p = pal;
  pal = null;
  p.back.remove();
  if (restoreFocus && p.prevFocus && p.prevFocus.isConnected && typeof p.prevFocus.focus === 'function') {
    p.prevFocus.focus({ preventScroll: true });
  }
}

// 좁은 창: 자세히가 목록을 덮는 시트가 된다.
var narrowMq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 760px)') : null;
function isNarrow() {
  return Boolean(narrowMq && narrowMq.matches);
}

function visibleTabs() {
  return TAB_ORDER.filter(function (tab) { return Boolean(refs.tabButtons[tab]); });
}

function activeDetailPane() {
  return ({ mail: refs.mailDetail, quote: refs.quoteDetail, handoff: refs.handoffDetail, connections: refs.connDetail, order: refs.orderPane })[state.activeTab] || null;
}

function activeListPane() {
  return ({ mail: refs.mailList, quote: refs.quoteList, handoff: refs.handoffListPane, connections: refs.connList, order: refs.orderPane })[state.activeTab] || null;
}

function listPaneOf(tab) {
  return ({ mail: refs.mailList, quote: refs.quoteList, handoff: refs.handoffListPane, connections: refs.connList })[tab] || null;
}

function rowsIn(pane) {
  if (!pane) return [];
  return Array.from(pane.querySelectorAll('[data-row-key]')).filter(function (r) { return !r.closest('[hidden]'); });
}

function currentRowIn(pane) {
  var rows = rowsIn(pane);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].getAttribute('aria-current') === 'true') return rows[i];
  }
  return null;
}

function setSheet(on, focusBack) {
  var was = state.sheet;
  state.sheet = Boolean(on);
  refs.shell.classList.toggle('sheet', state.sheet);
  refs.toast.style.bottom = state.sheet && !refs.toast.hidden ? toastLift() : '';
  if (state.sheet && !was && isNarrow()) {
    var detail = activeDetailPane();
    if (detail) detail.focus({ preventScroll: true });
  }
  if (!state.sheet && was && focusBack) focusList();
  updateSheetNav();
}

function revealCurrent(tab) {
  var row = currentRowIn(listPaneOf(tab || state.activeTab));
  if (row) row.scrollIntoView({ block: 'nearest' });
}

function focusRow() {
  var row = currentRowIn(activeListPane());
  if (row) {
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
    return true;
  }
  return false;
}

function focusList() {
  if (focusRow()) return;
  var pane = activeListPane();
  if (pane) pane.focus({ preventScroll: true });
}

function afterSelect(tab, openSheet) {
  revealCurrent(tab);
  if (openSheet) setSheet(true);
  updateSheetNav();
}

function activateRow(key) {
  var at = key.indexOf(':');
  var kind = key.slice(0, at);
  var id = key.slice(at + 1);
  if (kind === 't') selectThread(id);
  else if (kind === 'q') {
    var qt = getShownQuoteThread(id) || findThread(id);
    if (qt) openQuoteForThread(qt, { noSheet: true });
  } else if (kind === 's') openSavedQuote(id, { noSheet: true });
  else if (kind === 'h') selectHandoffItem(id);
  else if (kind === 'p') {
    var pt = getShownHandoffThread(id) || findThread(id);
    if (pt) openHandoffForThread(pt, { noSheet: true });
  } else if (kind === 'b') selectBox(id === 'new' ? null : id);
}

function moveRow(dir) {
  if (state.activeTab === 'order') return;
  var pane = activeListPane();
  var rows = rowsIn(pane);
  if (!rows.length) return;
  var cur = currentRowIn(pane);
  var at = cur ? rows.indexOf(cur) : -1;
  var next = at === -1 ? (dir > 0 ? 0 : rows.length - 1) : at + dir;
  if (next < 0 || next >= rows.length) return;
  var inList = pane.contains(document.activeElement);
  activateRow(rows[next].getAttribute('data-row-key'));
  if (inList) focusRow();
  else revealCurrent();
  updateSheetNav();
}

function updateSheetNav() {
  Object.keys(refs.sheetTops).forEach(function (tab) {
    var top = refs.sheetTops[tab];
    var rows = rowsIn(listPaneOf(tab));
    var cur = currentRowIn(listPaneOf(tab));
    var at = cur ? rows.indexOf(cur) : -1;
    top.count.textContent = at >= 0 ? (at + 1) + ' / ' + rows.length : '';
    top.prev.disabled = at <= 0;
    top.next.disabled = at === -1 || at >= rows.length - 1;
  });
}

// 단축키: 글을 쓰는 칸과 한글 조합 중에는 글자 키를 가로채지 않는다.
function isTypingTarget(t) {
  return Boolean(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)));
}

function primaryIn(pane) {
  if (!pane) return null;
  var list = pane.querySelectorAll('[data-primary]');
  for (var i = 0; i < list.length; i++) {
    if (!list[i].disabled && !list[i].closest('[hidden]') && list[i].getClientRects().length) return list[i];
  }
  return null;
}

var lastPrimaryKeyAt = 0;

function onGlobalKey(e) {
  if (e.defaultPrevented) return;
  if (e.isComposing || e.keyCode === 229) return;
  if (pal) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePalette(true);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      pal.input.focus();
    }
    return;
  }
  if (ctxState) return;
  if (document.querySelector('dialog[open]')) return;
  var key = e.key;
  var code = e.code || '';
  var mod = e.ctrlKey || e.metaKey;
  if (mod && !e.altKey && !e.shiftKey) {
    if (code === 'KeyK' || key === 'k' || key === 'K') {
      e.preventDefault();
      if (!e.repeat) openPalette();
      return;
    }
    if (/^Digit[1-5]$/.test(code)) {
      var tabs = visibleTabs();
      var n = Number(code.slice(5)) - 1;
      if (tabs[n]) {
        e.preventDefault();
        if (!e.repeat) switchTab(tabs[n], 'list');
      }
      return;
    }
    if (key === 'Enter') {
      // 한 동작이 끝나면 으뜸 단추가 다음 단추로 바뀌므로, 길게 누른 자동 반복과 방금 누른 뒤 0.8초 안의 다시 누름은 받지 않는다
      if (e.repeat || Date.now() - lastPrimaryKeyAt < 800) {
        e.preventDefault();
        return;
      }
      var primary = primaryIn(activeDetailPane());
      if (primary) {
        e.preventDefault();
        lastPrimaryKeyAt = Date.now();
        primary.click();
      }
      return;
    }
    if ((code === 'KeyZ' || key === 'z' || key === 'Z') && toastUndo && !isTypingTarget(e.target)) {
      e.preventDefault();
      if (!e.repeat) runToastUndo();
    }
    return;
  }
  if (mod || e.altKey) return;
  if (key === 'Escape') {
    if (state.sheet && isNarrow()) {
      e.preventDefault();
      setSheet(false, true);
    }
    return;
  }
  if (isTypingTarget(e.target)) return;
  if (e.target && e.target.closest && e.target.closest('#scx-host')) return;
  var target = e.target;
  var listPane = activeListPane();
  var inListOrBody = !target || target === document.body || target === document.documentElement || Boolean(listPane && listPane.contains(target));
  if (e.shiftKey) return;
  if (code === 'KeyJ' || key === 'j' || key === 'J') {
    e.preventDefault();
    moveRow(1);
    return;
  }
  if (code === 'KeyK' || key === 'k' || key === 'K') {
    e.preventDefault();
    moveRow(-1);
    return;
  }
  if ((key === 'ArrowDown' || key === 'ArrowUp') && inListOrBody && state.activeTab !== 'order') {
    e.preventDefault();
    moveRow(key === 'ArrowDown' ? 1 : -1);
    return;
  }
  if (state.activeTab !== 'mail') return;
  var cur = listedThread(state.selectedThreadId);
  if (!cur) return;
  if (code === 'KeyE' || key === 'e' || key === 'E') {
    if (e.repeat) {
      e.preventDefault();
      return;
    }
    var b = getThreadBucket(cur);
    if ((b === 'action' || b === 'review') && !isLocked()) {
      e.preventDefault();
      markThread(cur);
    }
    return;
  }
  if (code === 'KeyC' || key === 'c' || key === 'C') {
    if (e.repeat) {
      e.preventDefault();
      return;
    }
    var draft = draftFor(cur);
    if (draft) {
      e.preventDefault();
      copyText(draft, null, '초안을 복사했습니다.');
    }
  }
}
