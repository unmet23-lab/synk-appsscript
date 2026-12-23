function renderDataRegions() {
  recoverOrphanQuoteThread();
  syncTabVisibility();
  renderTopRegion();
  renderThreadsList();
  renderMailDetail();
  renderBoxesList();
  renderBoxConnectHeaderAndButtons();
  if (!refs.boxConnectBody.firstChild || state.renderedConnectKey !== getConnectRenderKey()) {
    renderBoxConnectBody();
  }
  renderQuoteThreads();
  renderQuoteJobs();
  refs.jobFormSection.hidden = !state.jobFormOpen;
  renderQuoteFormHeader();
  renderQuotesList();
  renderHandoffList();
  renderHandoffPicker();
  renderHandoffFormHeader();
  renderHandoffDetail();
  syncInteractiveLocks();
}

// 화면 부품: 목록 머리, 자세히 칸 머리, 표, 단축키 안내
function sayLines(R, first, second) {
  var h = el('h1', 't-say');
  h.appendChild(el('span', '', first));
  if (second) h.appendChild(el('span', 'l2', second));
  R.appendChild(h);
}

function ghostRows(R, n) {
  var ul = el('ul', 't-ghost');
  ul.setAttribute('aria-hidden', 'true');
  for (var i = 0; i < n; i++) {
    var li = el('li');
    li.appendChild(el('i'));
    li.appendChild(el('i'));
    ul.appendChild(li);
  }
  R.appendChild(ul);
}

function secHead(title, sub) {
  var h = el('div', 'd-s');
  h.appendChild(el('b', '', title));
  if (sub) h.appendChild(el('small', '', sub));
  return h;
}

function tabRows(rows) {
  var dl = el('dl', 'd-tab');
  (rows || []).forEach(function (r) {
    if (!r) return;
    dl.appendChild(el('dt', '', r[0]));
    dl.appendChild(el('dd', r[2] || '', r[1]));
  });
  return dl;
}

function helpLine(items) {
  var p = el('p', 'd-help');
  (items || []).forEach(function (it) {
    if (!it) return;
    var s = el('span', '');
    it[0].forEach(function (key) { s.appendChild(el('kbd', '', key)); });
    s.appendChild(document.createTextNode(it[1]));
    p.appendChild(s);
  });
  return p;
}

function findByData(rootNode, attr, value) {
  if (!rootNode) return null;
  var list = rootNode.querySelectorAll('[' + attr + ']');
  for (var i = 0; i < list.length; i++) {
    if (list[i].getAttribute(attr) === value) return list[i];
  }
  return null;
}

// 다시 그려도 누르던 단추에 초점이 남는다. 그 단추가 사라지면 그 칸에 초점을 둔다.
function keepFocus(container, fn) {
  var active = document.activeElement;
  var key = active && active !== document.body && container.contains(active) ? active.getAttribute('data-fk') : null;
  fn();
  if (!key) return;
  var target = findByData(container, 'data-fk', key);
  if (target && !target.disabled && !target.closest('[hidden]')) {
    target.focus({ preventScroll: true });
    return;
  }
  if (!document.activeElement || document.activeElement === document.body) {
    var pane = container.closest('.pane');
    if (pane) pane.focus({ preventScroll: true });
  }
}

// 시각: 목록은 짧게, 자세히는 날짜까지
function toMs(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  var s = String(v).trim();
  if (/^\d+$/.test(s)) return Number(s);
  var t = Date.parse(s);
  return isNaN(t) ? 0 : t;
}

function hm(d) {
  var h = d.getHours();
  var m = d.getMinutes();
  return (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + ':' + (m < 10 ? '0' + m : String(m));
}

function dayDiff(d) {
  var now = new Date();
  var a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  var b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((a - b) / 86400000);
}

function shortTime(v) {
  var ms = toMs(v);
  if (!ms) return '';
  var d = new Date(ms);
  var diff = dayDiff(d);
  if (diff === 0) return hm(d);
  if (diff === 1) return '어제';
  if (d.getFullYear() === new Date().getFullYear()) return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
}

function dueShort(due) {
  var p = String(due).split('-').map(Number);
  var d = new Date(p[0], p[1] - 1, p[2]);
  var diff = dayDiff(d);
  if (diff === 0) return '오늘까지';
  if (diff === -1) return '내일까지';
  if (diff === 1) return '어제까지';
  if (d.getFullYear() === new Date().getFullYear()) return (d.getMonth() + 1) + '월 ' + d.getDate() + '일까지';
  return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일까지';
}

function fmtWhen(v) {
  var ms = toMs(v);
  if (!ms) return '';
  var d = new Date(ms);
  var diff = dayDiff(d);
  if (diff === 0) return '오늘 ' + hm(d);
  if (diff === 1) return '어제 ' + hm(d);
  if (d.getFullYear() === new Date().getFullYear()) return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + hm(d);
  return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
}

// 복사: 이 창은 클립보드 권한을 닫아 두었으므로 고른 글 복사를 먼저 쓴다.
function copyText(text, btn, message) {
  var value = String(text || '');
  if (!value) return;
  var prev = document.activeElement;
  var ta = document.createElement('textarea');
  ta.value = value;
  ta.setAttribute('readonly', '');
  ta.setAttribute('aria-hidden', 'true');
  ta.style.position = 'fixed';
  ta.style.top = '-1000px';
  ta.style.left = '0';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  var ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (err) {
    ok = false;
  }
  ta.remove();
  if (prev && prev !== document.body && typeof prev.focus === 'function' && prev.isConnected) prev.focus({ preventScroll: true });
  if (ok) {
    showToast(message || '복사했습니다.');
    return;
  }
  var failed = function () {
    setNotice('복사하지 못했습니다. 글을 직접 골라 복사해 주세요.', true, btn || null);
  };
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(value).then(function () { showToast(message || '복사했습니다.'); }, failed);
      return;
    }
  } catch (err2) {
    // 아래에서 알린다.
  }
  failed();
}

// 알림: 왼쪽 아래 흰 띠. 되돌릴 수 있으면 7초, 아니면 4초 뒤 사라진다.
var toastTimer = null;
var toastUndo = null;
function showToast(message, undo, isError) {
  var t = refs.toast;
  clearTimeout(toastTimer);
  clearNode(t);
  toastUndo = typeof undo === 'function' ? undo : null;
  t.classList.toggle('err', Boolean(isError));
  if (isError) t.appendChild(el('i', 'toast-dot'));
  t.appendChild(el('span', 'toast-t', message));
  if (toastUndo) {
    var b = el('button', 'toast-b');
    b.type = 'button';
    b.appendChild(document.createTextNode('되돌리기'));
    b.appendChild(el('kbd', '', 'Ctrl Z'));
    b.addEventListener('click', runToastUndo);
    t.appendChild(b);
  }
  t.hidden = false;
  t.style.bottom = toastLift();
  t.classList.remove('enter');
  void t.offsetWidth;
  t.classList.add('enter');
  armToast(isError ? 8000 : (toastUndo ? 7000 : 4000));
}

function toastLift() {
  if (!state.sheet) return '';
  var pane = activeDetailPane();
  if (!pane || !pane.classList.contains('p-detail')) return '';
  var bars = pane.querySelectorAll('.d-btns');
  var paneBottom = pane.getBoundingClientRect().bottom;
  for (var i = 0; i < bars.length; i++) {
    if (!bars[i].querySelector(':scope > button.go')) continue;
    var r = bars[i].getBoundingClientRect();
    // 자세히가 들어오며 4px 움직이는 동안에도 붙은 줄로 알아보도록 8px까지 같은 자리로 본다
    if (r.height && Math.abs(r.bottom - paneBottom) < 8) return Math.round(r.height + 16) + 'px';
  }
  return '';
}

// 저장한 뒤 다음에 누를 노란 단추가 창 아래로 밀려 있으면, 칸 아래 흐림(56px) 위로 올라올 만큼만 내린다
function revealNextGo(pane) {
  if (!pane || !pane.isConnected) return;
  var list = pane.querySelectorAll('button.go');
  var go = null;
  for (var i = 0; i < list.length; i++) {
    if (list[i].getClientRects().length && !list[i].closest('[hidden]')) { go = list[i]; break; }
  }
  if (!go) return;
  for (var n = go.parentElement; n && n !== pane; n = n.parentElement) {
    if (window.getComputedStyle(n).position === 'sticky') return;
  }
  var over = go.getBoundingClientRect().bottom - (pane.getBoundingClientRect().bottom - 64);
  if (over <= 0) return;
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  pane.scrollBy({ top: Math.ceil(over), behavior: calm ? 'auto' : 'smooth' });
}

function armToast(ms) {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}

function hideToast() {
  clearTimeout(toastTimer);
  refs.toast.hidden = true;
  toastUndo = null;
}

function runToastUndo() {
  var fn = toastUndo;
  hideToast();
  if (fn) fn();
}

// 오른쪽 클릭 메뉴
var ctxState = null;
function menuPoint(e, node) {
  var r = node.getBoundingClientRect();
  var x = e && typeof e.clientX === 'number' ? e.clientX : -1;
  var y = e && typeof e.clientY === 'number' ? e.clientY : -1;
  var inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  return inside ? { x: x, y: y } : { x: r.left + 24, y: r.top + Math.round(r.height * 0.7) };
}

function openCtx(x, y, items, returnKey) {
  closeCtx(false);
  items = (items || []).filter(Boolean);
  if (!items.some(function (it) { return !it.sep; })) return;
  var menu = el('div', 'ctx');
  menu.setAttribute('role', 'menu');
  items.forEach(function (it) {
    if (it.sep) {
      if (menu.lastChild && !menu.lastChild.classList.contains('ctx-sep')) menu.appendChild(el('div', 'ctx-sep'));
      return;
    }
    var b = el('button', 'ctx-i');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.appendChild(el('span', '', it.label));
    if (it.key) b.appendChild(el('kbd', '', it.key));
    b.disabled = Boolean(it.disabled);
    b.addEventListener('click', function () {
      closeCtx(true);
      it.run();
    });
    menu.appendChild(b);
  });
  if (menu.lastChild && menu.lastChild.classList.contains('ctx-sep')) menu.removeChild(menu.lastChild);
  menu.style.left = '0px';
  menu.style.top = '0px';
  refs.shell.appendChild(menu);
  var r = menu.getBoundingClientRect();
  var left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8));
  var top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8));
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
  var onDown = function (e) { if (!menu.contains(e.target)) closeCtx(false); };
  var onAway = function () { closeCtx(false); };
  ctxState = { menu: menu, returnKey: returnKey, onDown: onDown, onAway: onAway };
  menu.addEventListener('keydown', ctxKeys);
  var first = menu.querySelector('.ctx-i:not(:disabled)');
  if (first) first.focus({ preventScroll: true });
  setTimeout(function () {
    if (!ctxState || ctxState.menu !== menu) return;
    document.addEventListener('mousedown', onDown, true);
    window.addEventListener('blur', onAway);
    window.addEventListener('resize', onAway);
    document.addEventListener('scroll', onAway, true);
  }, 0);
}

function closeCtx(restoreFocus) {
  if (!ctxState) return;
  var s = ctxState;
  ctxState = null;
  document.removeEventListener('mousedown', s.onDown, true);
  window.removeEventListener('blur', s.onAway);
  window.removeEventListener('resize', s.onAway);
  document.removeEventListener('scroll', s.onAway, true);
  var hadFocus = s.menu.contains(document.activeElement);
  s.menu.remove();
  if ((restoreFocus || hadFocus) && s.returnKey) {
    var back = findByData(refs.shell, 'data-fk', s.returnKey);
    if (back) back.focus({ preventScroll: true });
  }
}

function ctxKeys(e) {
  if (!ctxState) return;
  var list = Array.from(ctxState.menu.querySelectorAll('.ctx-i:not(:disabled)'));
  var at = list.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!list.length) return;
    var next = e.key === 'ArrowDown' ? (at + 1) % list.length : (at <= 0 ? list.length - 1 : at - 1);
    list[next].focus();
  } else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    if (list.length) list[e.key === 'Home' ? 0 : list.length - 1].focus();
  } else if (e.key === 'Escape' || e.key === 'Tab') {
    e.preventDefault();
    closeCtx(true);
  }
}
