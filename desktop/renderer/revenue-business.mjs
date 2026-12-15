const CURRENCIES = ['KRW', 'JPY', 'USD', 'EUR'];
const ID_RE = /^[가-힣a-zA-Z0-9][가-힣a-zA-Z0-9._-]{0,63}$/;
const DEC_RE = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

const RENEWAL_STATUS_MAP = {
  planned: '예정',
  scheduled: '예정',
  upcoming: '예정',
  active: '예정',
  due_soon: '갱신 임박',
  duesoon: '갱신 임박',
  paid: '결제 확인',
  matched: '결제 확인',
  confirmed: '결제 확인',
  review: '확인 필요',
  needs_review: '확인 필요',
  hold: '전망 보류',
  forecast_hold: '전망 보류',
  deferred: '전망 보류',
  stopped: '중지됨',
  inactive: '중지됨',
  canceled: '중지됨',
  cancelled: '중지됨',
};

const DEAL_STATUS_MAP = {
  imported: '가져옴',
  approved: '승인 완료',
  billed: '청구 완료',
  invoiced: '청구 완료',
  partial: '부분 입금',
  partially_paid: '부분 입금',
  partial_received: '부분 입금',
  collected: '수금 완료',
  paid: '수금 완료',
  completed: '수금 완료',
  overdue: '연체',
  review: '확인 필요',
  needs_review: '확인 필요',
  hold: '보류',
  on_hold: '보류',
  pending: '보류',
};

function isValidYmd(value) {
  if (typeof value !== 'string' || !YMD_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (y < 1900 || y > 2999 || m < 1 || m > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const max = m === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;
  return d <= max;
}

const COMMA_ERR_MSG = {
  total: '총액 입력 형식이 맞지 않아 저장하지 못했습니다. 100000이나 100,000처럼 숫자만 쓰거나 뒤에서 세 자리마다 쉼표를 넣어 주세요.',
  principal: '입금 원금 입력 형식이 맞지 않아 저장하지 못했습니다. 100000이나 100,000처럼 숫자만 쓰거나 뒤에서 세 자리마다 쉼표를 넣어 주세요.',
  fee: '수수료 입력 형식이 맞지 않아 저장하지 못했습니다. 100000이나 100,000처럼 숫자만 쓰거나 뒤에서 세 자리마다 쉼표를 넣어 주세요.',
};
const bindCommaClear = (input, msgEl, errMsg, clear) => ['input', 'change'].forEach((ev) => input.addEventListener(ev, () => {
  if (msgEl.textContent === errMsg && !cleanDecimalInput(input.value).includes(',')) clear();
}));

function cleanDecimalInput(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  if (typeof raw === 'number' && !Number.isFinite(raw)) return String(raw);
  const trimmed = String(raw).trim();
  if (!trimmed) return '';
  if (!trimmed.includes(',')) return trimmed;
  if (/^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/.test(trimmed)) {
    return trimmed.replace(/,/g, '');
  }
  return trimmed;
}

function normDec(value) {
  const s = cleanDecimalInput(value);
  if (!DEC_RE.test(s)) return '';
  const parts = s.split('.');
  const intPart = parts[0].replace(/^0+(?=\d)/, '');
  const decPart = (parts[1] || '').replace(/0+$/, '');
  return decPart ? `${intPart}.${decPart}` : intPart;
}

function isPosDec(value) {
  const s = String(value ?? '').trim();
  return DEC_RE.test(s) && /[1-9]/.test(s);
}

function isZeroOrPosDec(value) {
  return DEC_RE.test(String(value ?? '').trim());
}

function fmtNum(value) {
  const s = String(value ?? '').trim();
  const m = /^(-?\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return '0';
  const intPart = m[1].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return m[2] ? `${intPart}.${m[2]}` : intPart;
}

function fmtMoneyText(currency, amount) {
  const ccy = CURRENCIES.includes(currency) ? currency : String(currency || '').trim();
  return ccy ? `${ccy} ${fmtNum(amount)}` : fmtNum(amount);
}

function sanitizeText(raw, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  const s = raw.trim();
  if (!s || !/[가-힣]/.test(s)) return fallback;
  return s.replace(/[\u00b7\u318d\u2022]/g, ', ').replace(/[\u003a\uff1a]/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

function resolveError(src, action) {
  const raw = typeof src === 'string'
    ? src
    : (src?.error?.message || src?.error?.code || src?.error || src?.message || src?.reason || '');
  const low = String(raw || '').toLowerCase();
  if (low.includes('account') || low.includes('window') || low.includes('assistant') || low.includes('not_open')) {
    return '열린 견적 비서가 없거나 로그인 계정이 다릅니다. 창과 계정을 확인하세요.';
  }
  if (low.includes('convert') || low.includes('ineligible') || low.includes('not_latest') || low.includes('linked') || low.includes('no_total')) {
    return '확정 총액이 없거나 최신본이 아니거나 이미 연결된 견적은 가져올 수 없습니다.';
  }
  if (low.includes('stale') || low.includes('conflict') || low.includes('changed') || low.includes('state') || low.includes('hold')) {
    return '상태가 바뀌어 저장을 멈췄습니다. 최신 내역을 확인하고 앞 단계는 기존 취소로 최근 단계부터 정정하세요.';
  }
  if (low.includes('dup')) {
    return action === 'recurring'
      ? '같은 결제처, 통화, 금액의 월 고정비가 이미 있습니다.'
      : '이미 등록된 번호이거나 중복된 내역입니다. 기존 내역을 확인하세요.';
  }
  const clean = sanitizeText(String(raw || ''), '');
  if (clean) return clean;
  if (action === 'quotes') {
    return '열린 견적 비서가 없거나 로그인 계정이 다릅니다. 창과 계정을 확인하세요.';
  }
  return '요청을 처리하지 못했습니다. 입력 내용과 최신 상태를 확인한 뒤 다시 시도하세요.';
}

function mapRenewalStatus(item) {
  const raw = String(item?.status ?? '').trim();
  const mapped = RENEWAL_STATUS_MAP[raw.toLowerCase()];
  if (mapped) return mapped;
  if (/[가-힣]/.test(raw)) return sanitizeText(raw, '예정');
  if (item?.review) return '확인 필요';
  if (item?.dueSoon) return '갱신 임박';
  return '예정';
}

function mapDealStatus(deal) {
  const raw = String(deal?.status ?? '').trim();
  const mapped = DEAL_STATUS_MAP[raw.toLowerCase()];
  if (mapped) return mapped;
  if (/[가-힣]/.test(raw)) return sanitizeText(raw, '보류');
  if (deal?.review) return '확인 필요';
  return '보류';
}

function badgeTone(statusText, reviewFlag, warnFlag) {
  if (reviewFlag || statusText === '확인 필요' || statusText === '연체') return 'rev-biz-badge rev-biz-badge-danger';
  if (warnFlag || statusText === '갱신 임박' || statusText === '전망 보류' || statusText === '보류' || statusText === '부분 입금') {
    return 'rev-biz-badge rev-biz-badge-warn';
  }
  if (statusText === '결제 확인' || statusText === '수금 완료' || statusText === '승인 완료' || statusText === '청구 완료') {
    return 'rev-biz-badge rev-biz-badge-ok';
  }
  return 'rev-biz-badge';
}

export function createBusiness({ doc, uid, request } = {}) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  let seq = 0;
  const usedIds = new Set();
  const nextId = (tag) => {
    seq += 1;
    let out = typeof uid === 'function' ? String(uid(tag) || '') : '';
    if (!out || usedIds.has(out)) out = `rev-biz-${tag}-${seq}`;
    usedIds.add(out);
    return out;
  };

  const setAttr = (node, k, v) => {
    if (typeof node.setAttribute === 'function') node.setAttribute(k, String(v));
    else node[k] = String(v);
  };
  const rmAttr = (node, k) => {
    if (typeof node.removeAttribute === 'function') node.removeAttribute(k);
    else delete node[k];
  };
  const setHidden = (node, hide) => {
    const flag = Boolean(hide);
    node.hidden = flag;
    if (flag) setAttr(node, 'hidden', '');
    else rmAttr(node, 'hidden');
  };
  const clearNode = (node) => {
    if (!node) return;
    if (typeof node.replaceChildren === 'function') {
      node.replaceChildren();
      return;
    }
    while (node.firstChild) node.removeChild(node.firstChild);
    if (Array.isArray(node.children) && node.children.length > 0) {
      while (node.children.length > 0) {
        const last = node.children[node.children.length - 1];
        if (typeof node.removeChild === 'function') node.removeChild(last);
        else node.children.pop();
      }
    }
  };
  const on = (node, evt, fn) => {
    if (typeof node.addEventListener === 'function') node.addEventListener(evt, fn);
    else node[`on${evt}`] = fn;
  };
  const el = (tag, cls, text) => {
    const node = d.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = String(text);
    return node;
  };

  const buttons = new Set();
  let parentBusy = false;
  let pendingReq = false;
  let gen = 0;
  let lastSeenRes = null;
  let todayStr = '';
  let lastOptionsRes = null;
  let optionsApplySeq = 0;
  let quoteManualPick = false;
  let curReviewCtx = null;

  const initDateInput = (inp) => {
    inp.type = 'text';
    setAttr(inp, 'maxlength', '10');
    setAttr(inp, 'inputmode', 'text');
    const fmtYmd = () => {
      const v = String(inp.value ?? '').trim();
      if (/^\d{8}$/.test(v)) {
        inp.value = `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
      }
    };
    on(inp, 'input', fmtYmd);
    on(inp, 'change', fmtYmd);
    on(inp, 'blur', fmtYmd);
  };

  const isNodeInside = (rootNode, target) => {
    if (!rootNode || !target) return false;
    if (typeof rootNode.contains === 'function') return rootNode.contains(target);
    let cur = target;
    while (cur) {
      if (cur === rootNode) return true;
      cur = cur.parentNode || null;
    }
    return false;
  };

  const getChildAt = (parent, idx) => {
    if (!parent) return null;
    const kids = parent.children || parent.childNodes;
    if (kids && typeof kids.length === 'number') return kids[idx] || null;
    if ('firstChild' in parent) {
      let cur = parent.firstChild;
      let i = 0;
      while (cur && i < idx) {
        cur = cur.nextSibling;
        i += 1;
      }
      return i === idx ? cur || null : null;
    }
    return null;
  };

  const placeCard = (parent, card, idx) => {
    if (!parent || !card) return;
    const curAtIdx = getChildAt(parent, idx);
    if (curAtIdx === card) return;

    let active = null;
    let hadFocus = false;
    let selStart = null;
    let selEnd = null;
    let selDir;
    try {
      const doc = card.ownerDocument || (typeof document !== 'undefined' ? document : null);
      active = doc ? doc.activeElement : null;
      hadFocus = Boolean(active && isNodeInside(card, active));
      if (hadFocus) {
        if (typeof active.selectionStart === 'number') selStart = active.selectionStart;
        if (typeof active.selectionEnd === 'number') selEnd = active.selectionEnd;
        if (typeof active.selectionDirection === 'string') selDir = active.selectionDirection;
      }
    } catch {}

    if (curAtIdx && typeof parent.insertBefore === 'function') {
      parent.insertBefore(card, curAtIdx);
    } else if (!curAtIdx) {
      parent.appendChild(card);
    } else {
      const kids = parent.children || parent.childNodes;
      const tail = kids ? Array.from(kids).slice(idx).filter((n) => n !== card) : [];
      if (card.parentNode === parent && typeof parent.removeChild === 'function') parent.removeChild(card);
      parent.appendChild(card);
      for (const t of tail) {
        if (t.parentNode === parent && typeof parent.removeChild === 'function') parent.removeChild(t);
        parent.appendChild(t);
      }
    }

    if (hadFocus && active && typeof active.focus === 'function') {
      try {
        active.focus();
        if (selStart !== null && selEnd !== null) {
          if (typeof active.setSelectionRange === 'function') {
            if (selDir) active.setSelectionRange(selStart, selEnd, selDir);
            else active.setSelectionRange(selStart, selEnd);
          } else {
            active.selectionStart = selStart;
            active.selectionEnd = selEnd;
          }
        }
      } catch {}
    }
  };

  const syncBusy = () => {
    const locked = parentBusy || pendingReq;
    const held = syncBusy.held || (syncBusy.held = new Set());
    if (locked) {
      for (const b of buttons) {
        if (!b.disabled) {
          b.disabled = true;
          setAttr(b, 'aria-disabled', 'true');
          held.add(b);
        }
      }
      const lockTree = (n) => {
        if (!n) return;
        const tag = String(n.tagName || n.nodeName || '').toUpperCase();
        if ((tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') && !n.disabled) {
          n.disabled = true;
          held.add(n);
        }
        const kids = n.children || n.childNodes;
        if (kids) {
          for (let i = 0; i < kids.length; i += 1) lockTree(kids[i]);
        } else if (typeof n.querySelectorAll === 'function') {
          for (const c of n.querySelectorAll('input, select, textarea')) {
            if (!c.disabled) { c.disabled = true; held.add(c); }
          }
        }
      };
      try { lockTree(root); } catch (_) {}
    } else {
      for (const n of held) {
        n.disabled = false;
        if (buttons.has(n)) rmAttr(n, 'aria-disabled');
      }
      held.clear();
    }
  };

  const mkBtn = (label, modCls, handler, bucket) => {
    const b = el('button', modCls ? `rev-biz-btn ${modCls}` : 'rev-biz-btn', label);
    b.type = 'button';
    on(b, 'click', (e) => {
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
      if (parentBusy || pendingReq) return;
      handler();
    });
    buttons.add(b);
    if (bucket) bucket.push(b);
    if (parentBusy || pendingReq) {
      b.disabled = true;
      setAttr(b, 'aria-disabled', 'true');
      (syncBusy.held || (syncBusy.held = new Set())).add(b);
    }
    return b;
  };

  const mkField = (labelText, control, hintText) => {
    const wrap = el('div', 'rev-biz-field');
    const id = nextId('ctrl');
    const lbl = el('label', 'rev-biz-label', labelText);
    setAttr(lbl, 'for', id);
    setAttr(control, 'id', id);
    wrap.appendChild(lbl);
    wrap.appendChild(control);
    if (hintText) wrap.appendChild(el('p', 'rev-biz-hint', hintText));
    return wrap;
  };

  const setMoney = (target, currency, amount) => {
    clearNode(target);
    const cls = String(target.className || '');
    if (!/(?:^|\s)rev-biz-money(?:\s|$)/.test(cls)) {
      target.className = cls ? `${cls} rev-biz-money` : 'rev-biz-money';
    }
    if (currency) target.appendChild(el('span', 'rev-biz-ccy', currency));
    target.appendChild(el('span', 'rev-biz-num', fmtNum(amount)));
  };

  const mkCell = (keyText) => {
    const wrap = el('div', 'rev-biz-cell');
    const k = el('span', 'rev-biz-cell-key', keyText);
    const v = el('span', 'rev-biz-cell-val');
    wrap.appendChild(k);
    wrap.appendChild(v);
    return { wrap, v };
  };

  const setNotice = (node, text) => {
    node.textContent = text || '';
    setHidden(node, !text);
  };

  const mkConfirm = (copyText, getSig, watchControls) => {
    const wrap = el('label', 'rev-biz-check');
    const id = nextId('chk');
    setAttr(wrap, 'for', id);
    const box = el('input', 'rev-biz-checkbox');
    box.type = 'checkbox';
    box.checked = false;
    setAttr(box, 'id', id);
    wrap.appendChild(box);
    wrap.appendChild(el('span', 'rev-biz-check-text', copyText));
    let lockedSig = null;
    const reset = () => {
      box.checked = false;
      lockedSig = null;
    };
    on(box, 'change', () => {
      lockedSig = box.checked ? getSig() : null;
    });
    for (const ctrl of watchControls) {
      on(ctrl, 'input', reset);
      on(ctrl, 'change', reset);
    }
    return {
      el: wrap,
      box,
      reset,
      lockBeforeSync() {
        if (box.checked && lockedSig === null) lockedSig = getSig();
      },
      syncAfterUpdate() {
        if (box.checked && lockedSig !== null && lockedSig !== getSig()) {
          reset();
          return true;
        }
        return false;
      },
      verify() {
        if (!box.checked) return false;
        if (lockedSig !== null && lockedSig !== getSig()) {
          reset();
          return false;
        }
        return true;
      },
    };
  };

  const getActiveEl = () => {
    try {
      return d?.activeElement || null;
    } catch {
      return null;
    }
  };

  const getPathInTree = (anc, node) => {
    if (!anc || !node || typeof anc !== 'object' || typeof node !== 'object') return null;
    if (anc === node) return [anc];
    if (typeof anc.contains === 'function') {
      try {
        if (!anc.contains(node)) return null;
        const path = [];
        let cur = node;
        let guard = 0;
        while (cur && guard < 512) {
          path.push(cur);
          if (cur === anc) return path;
          cur = cur.parentNode || cur.parentElement || null;
          guard += 1;
        }
        path.push(anc);
        return path;
      } catch {}
    }
    const rootKids = anc.children || anc.childNodes;
    if (rootKids && typeof rootKids.length === 'number') {
      const stack = [[anc, [anc]]];
      while (stack.length > 0) {
        const [item, path] = stack.pop();
        const kids = item?.children || item?.childNodes;
        if (kids && typeof kids.length === 'number') {
          for (let i = 0; i < kids.length; i += 1) {
            const k = kids[i];
            if (!k) continue;
            const next = [...path, k];
            if (k === node) return next;
            stack.push([k, next]);
          }
        }
      }
      return null;
    }
    const path = [node];
    let cur = node.parentNode || node.parentElement || null;
    let guard = 0;
    while (cur && guard < 512) {
      path.push(cur);
      if (cur === anc) return path;
      cur = cur.parentNode || cur.parentElement || null;
      guard += 1;
    }
    return null;
  };

  const findDocPath = () => {
    if (d?.documentElement) {
      const p = getPathInTree(d.documentElement, root);
      if (p) return p;
    }
    if (d?.body) {
      const p = getPathInTree(d.body, root);
      if (p) return p;
    }
    return null;
  };

  const getTopAnc = (n) => {
    let cur = n;
    let guard = 0;
    while (cur && guard < 512) {
      const next = cur.parentNode || cur.parentElement || cur.host || null;
      if (!next) break;
      cur = next;
      guard += 1;
    }
    return cur;
  };

  const isInteractiveEl = (n) => {
    if (!n || typeof n !== 'object' || n === root || n === d?.body || n === d?.documentElement) return false;
    const tag = String(n.tagName || n.nodeName || '').toUpperCase();
    if (/^(BUTTON|INPUT|SELECT|TEXTAREA|A|SUMMARY)$/.test(tag)) return true;
    if (typeof n.tabIndex === 'number' && n.tabIndex >= 0) return true;
    const ti = typeof n.getAttribute === 'function' ? n.getAttribute('tabindex') : null;
    return ti !== null && ti !== '' && !Number.isNaN(Number(ti)) && Number(ti) >= 0;
  };

  const isNodeDisabled = (n) => {
    if (!n || typeof n !== 'object') return true;
    if (n.disabled === true) return true;
    if (typeof n.hasAttribute === 'function' && n.hasAttribute('disabled')) return true;
    if (typeof n.getAttribute === 'function' && n.getAttribute('disabled') !== null) return true;
    const ad = typeof n.getAttribute === 'function' ? n.getAttribute('aria-disabled') : n['aria-disabled'];
    return ad === 'true' || n.ariaDisabled === 'true';
  };

  const isNodeHidden = (n) => {
    if (!n || typeof n !== 'object') return true;
    if (n.isConnected === false) return true;
    if (n.nodeType === 11 && !n.host) return true;
    if (n.hidden === true || n.inert === true) return true;
    if (typeof n.hasAttribute === 'function') {
      if (n.hasAttribute('hidden') || n.hasAttribute('inert')) return true;
    } else if (typeof n.getAttribute === 'function') {
      if (n.getAttribute('hidden') !== null || n.getAttribute('inert') !== null) return true;
    }
    const ah = typeof n.getAttribute === 'function' ? n.getAttribute('aria-hidden') : n['aria-hidden'];
    if (ah === 'true' || n.ariaHidden === 'true') return true;
    const tag = String(n.tagName || n.nodeName || '').toUpperCase();
    if (tag === 'DIALOG') {
      const openAttr = typeof n.hasAttribute === 'function'
        ? n.hasAttribute('open')
        : (typeof n.getAttribute === 'function' && n.getAttribute('open') !== null);
      const isOpen = n.open === true || (n.open !== false && Boolean(openAttr));
      if (!isOpen) return true;
    }
    if (n.style && (n.style.display === 'none' || n.style.visibility === 'hidden' || n.style.visibility === 'collapse')) {
      return true;
    }
    const win = d?.defaultView || (
      d && typeof document !== 'undefined' && d === document && typeof getComputedStyle === 'function'
        ? { getComputedStyle }
        : null
    );
    if (win && typeof win.getComputedStyle === 'function') {
      try {
        const cs = win.getComputedStyle(n);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse')) return true;
      } catch {}
    }
    return false;
  };

  const isFocusAllowed = (target, requireFocusFn, wasInDoc, startTop) => {
    if (!target || typeof target !== 'object') return false;
    if (requireFocusFn && typeof target.focus !== 'function') return false;
    if (parentBusy || pendingReq) return false;
    if (!isInteractiveEl(target) || isNodeDisabled(target)) return false;
    if (target.isConnected === false || root.isConnected === false) return false;
    const inRootPath = getPathInTree(root, target);
    if (!inRootPath) return false;
    const inDocPath = findDocPath();
    if (wasInDoc && !inDocPath) return false;
    if (startTop && startTop !== root && !inDocPath && !getPathInTree(startTop, root)) return false;
    if (!inDocPath && !(root.parentNode || root.parentElement || root.host)) {
      const bodyKids = d?.body ? (d.body.children || d.body.childNodes) : null;
      const deKids = !d?.body && d?.documentElement ? (d.documentElement.children || d.documentElement.childNodes) : null;
      if ((bodyKids && bodyKids.length > 0) || (deKids && deKids.length > 0)) return false;
    }
    const nodes = new Set(inRootPath);
    if (inDocPath) {
      for (let i = 0; i < inDocPath.length; i += 1) nodes.add(inDocPath[i]);
    }
    if (startTop && startTop !== root && startTop !== d && startTop.nodeType !== 9) {
      const topPath = getPathInTree(startTop, root);
      if (topPath) {
        for (let i = 0; i < topPath.length; i += 1) nodes.add(topPath[i]);
      }
    }
    for (const start of [target, root]) {
      let cur = start.parentNode || start.parentElement || start.host || null;
      let guard = 0;
      while (cur && guard < 512) {
        nodes.add(cur);
        cur = cur.parentNode || cur.parentElement || cur.host || null;
        guard += 1;
      }
    }
    for (const anc of nodes) {
      if (!anc || anc === d || anc.nodeType === 9) continue;
      if (isNodeHidden(anc)) return false;
      const ancTag = String(anc.tagName || anc.nodeName || '').toUpperCase();
      if (ancTag === 'FIELDSET' && isNodeDisabled(anc)) return false;
    }
    return true;
  };

  const runAction = async (errNode, action, payload, onSuccess, nextFocus) => {
    if (parentBusy || pendingReq || typeof request !== 'function') return null;
    const myGen = gen;
    const wasInDoc = Boolean(findDocPath());
    const startTop = getTopAnc(root);
    const prevFocus = getActiveEl();
    const shouldRestore = isFocusAllowed(prevFocus, false, wasInDoc, startTop);
    let lockedFocus = null;
    const win = d?.defaultView;
    const isDocInactive = () => typeof d?.hasFocus === 'function' && !d.hasFocus();
    let winBlurred = isDocInactive();
    const onWinBlur = () => {
      winBlurred = true;
    };
    const restoreFocus = (candidates) => {
      if (!shouldRestore || winBlurred || isDocInactive() || myGen !== gen || parentBusy || pendingReq) return;
      const cur = getActiveEl();
      if (
        cur &&
        cur !== prevFocus &&
        cur !== d?.body &&
        cur !== d?.documentElement &&
        !(
          cur === lockedFocus &&
          (String(cur.tagName || cur.nodeName || '').toUpperCase() === 'DIALOG' || !isInteractiveEl(cur)) &&
          getPathInTree(cur, root)
        )
      ) {
        return;
      }
      const raw = typeof candidates === 'function' ? candidates(prevFocus) : candidates;
      const list = Array.isArray(raw) ? raw : [raw];
      for (let i = 0; i < list.length; i += 1) {
        const target = list[i];
        if (isFocusAllowed(target, true, wasInDoc, startTop)) {
          try {
            target.focus({ preventScroll: true });
          } catch {
            try {
              target.focus();
            } catch {}
          }
          try {
            target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
          } catch {}
          return;
        }
      }
    };
    setNotice(errNode, '');
    pendingReq = true;
    syncBusy();
    if (shouldRestore) lockedFocus = getActiveEl();
    let res = null;
    let failed = false;
    let caughtErr = null;
    if (typeof win?.addEventListener === 'function') win.addEventListener('blur', onWinBlur, false);
    try {
      res = await request(action, payload);
    } catch (err) {
      failed = true;
      caughtErr = err;
    } finally {
      if (typeof win?.removeEventListener === 'function') win.removeEventListener('blur', onWinBlur, false);
      if (myGen === gen) {
        pendingReq = false;
        syncBusy();
      }
    }
    if (failed) {
      if (myGen === gen) {
        setNotice(errNode, resolveError(caughtErr, action));
        restoreFocus(prevFocus);
      }
      return null;
    }
    if (myGen !== gen || res === null || res === undefined) return null;
    if (res.ok === false || (!res.ok && (res.error || res.message || res.reason))) {
      setNotice(errNode, resolveError(res, action));
      restoreFocus(prevFocus);
      return res;
    }
    if (res.ok) {
      onSuccess(res);
      if (lastSeenRes !== res && res.business) update(res);
      restoreFocus(nextFocus !== undefined ? nextFocus : prevFocus);
    } else {
      restoreFocus(prevFocus);
    }
    return res;
  };

  const root = el('div', 'rev-biz');
  setAttr(root, 'data-revenue-business', '');
  if (root.dataset && !('revenueBusiness' in root.dataset)) root.dataset.revenueBusiness = '';
  setHidden(root, true);

  // 첫 구역 월 고정비와 자동 분류
  const candidateMap = new Map();
  const renewalItemsMap = new Map();
  const renewalRowsMap = new Map();
  let autoChecks = [];

  const renSec = el('section', 'rev-biz-section');
  const renHead = el('div', 'rev-biz-head');
  const renHeadMain = el('div', 'rev-biz-head-main');
  const renTitle = el('h3', 'rev-biz-title', '월 고정비와 자동 분류');
  const renSummary = el('div', 'rev-biz-summary');
  renHeadMain.appendChild(renTitle);
  renHeadMain.appendChild(renSummary);
  const renActions = el('div', 'rev-biz-actions');
  renHead.appendChild(renHeadMain);
  renHead.appendChild(renActions);

  const renDesc = el(
    'p',
    'rev-biz-desc',
    '월 고정비의 다음 갱신일과 이번 달 결제 여부를 확인합니다. 다음 달 전망에서 사업 고정비는 예상 유출에 더하고 개인 고정비는 집계에서 제외합니다. 실적은 원장과 영수증만 집계합니다.',
  );
  const renErr = el('div', 'rev-biz-notice rev-biz-notice-danger');
  const renReason = el('div', 'rev-biz-notice rev-biz-notice-warn');
  const renRepeatNotice = el(
    'div',
    'rev-biz-notice',
    '직전 월과 조회 월에 같은 결제처, 통화, 금액 결제가 있습니다. 후보만 알리며 전망에서 미리 빼지 않습니다.',
  );
  const renDueNotice = el('div', 'rev-biz-notice rev-biz-notice-warn', '오늘 포함 7일 이내 갱신 예정입니다.');
  const renReviewNotice = el('div', 'rev-biz-notice rev-biz-notice-danger');

  const buildRenewalReviewCtx = () => {
    const todayYm = /^\d{4}-\d{2}/.test(todayStr) ? todayStr.slice(0, 7) : '';
    const todayDay = /^\d{4}-\d{2}-\d{2}$/.test(todayStr) ? Number(todayStr.slice(8, 10)) : 0;
    const rows = Array.isArray(lastSeenRes?.flow?.rows) ? lastSeenRes.flow.rows : null;
    const flowYm = String(lastSeenRes?.flow?.month || lastSeenRes?.month || '').trim();
    const byTag = new Map();
    let sawOtherYm = false;
    if (rows && todayYm) {
      for (const row of rows) {
        const rowCcy = CURRENCIES.includes(row?.currency) ? row.currency : 'KRW';
        const checks = Array.isArray(row?.checks) ? row.checks : [];
        for (const chk of checks) {
          if (!chk || chk.choice === 'refund' || chk.choice === 'cancel' || chk.choice === 'cancelled') continue;
          const d = String(chk.date ?? '').trim();
          const ym = /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : '';
          if (ym && ym !== todayYm) {
            sawOtherYm = true;
            continue;
          }
          if (ym !== todayYm) continue;
          const tag = String(chk.tag ?? '').trim();
          if (!tag) continue;
          const ccy = CURRENCIES.includes(chk.currency) ? chk.currency : rowCcy;
          const k = `${tag}|${ccy}`;
          if (!byTag.has(k)) byTag.set(k, []);
          byTag.get(k).push({
            amount: String(chk.amount ?? '').trim(),
            use: chk.use === '개인' ? '개인' : chk.use === '사업' ? '사업' : '',
            source: String(chk.source ?? ''),
          });
        }
      }
    }
    const isCurrentFlow = Boolean(rows && todayYm && (!flowYm || flowYm === todayYm) && !sawOtherYm);
    return { todayYm, todayDay, isCurrentFlow, byTag };
  };

  const getRenewalReviewNote = () => '이번 달 결제 내역과 갱신 여부를 확인하세요. 직접 지정한 용도는 유지됩니다.';
  const renForecastBox = el('div', 'rev-biz-sublist');
  const renAutoBox = el('div', 'rev-biz-sublist');
  for (const n of [renErr, renReason, renRepeatNotice, renDueNotice, renReviewNotice, renForecastBox, renAutoBox]) {
    setHidden(n, true);
  }

  // 월 고정비 등록 폼
  const recPanel = el('div', 'rev-biz-panel');
  setHidden(recPanel, true);
  const recCandSelect = el('select', 'rev-biz-select');
  const recPreview = el('div', 'rev-biz-preview');
  setHidden(recPreview, true);
  const recLabelInput = el('input', 'rev-biz-input');
  recLabelInput.type = 'text';
  setAttr(recLabelInput, 'maxlength', '40');
  const recDaySelect = el('select', 'rev-biz-select rev-biz-input-num');
  const dayEmptyOpt = el('option', '', '갱신일 선택');
  dayEmptyOpt.value = '';
  recDaySelect.appendChild(dayEmptyOpt);
  for (let i = 1; i <= 31; i += 1) {
    const opt = el('option', '', `${i}일`);
    opt.value = String(i);
    recDaySelect.appendChild(opt);
  }
  const recUseSelect = el('select', 'rev-biz-select');
  for (const u of ['미분류', '사업', '개인']) {
    const opt = el('option', '', u);
    opt.value = u;
    recUseSelect.appendChild(opt);
  }
  recUseSelect.value = '미분류';

  const recLimitHint = el('p', 'rev-biz-hint', '결제처가 없거나 취소, 환불, 미반영 결제는 등록할 수 없습니다.');
  const recRuleHint = el(
    'p',
    'rev-biz-hint',
    '거래처 실명 없이 다른 고정비와 구분되게 일정 이름을 입력하세요. 식별 가능한 결제처의 같은 통화와 금액 결제를 해당 월 안에서 갱신일 앞뒤 3일 이내 1건만 자동 분류합니다.',
  );
  const recDupNotice = el('div', 'rev-biz-notice rev-biz-notice-warn', '같은 결제처, 통화, 금액의 월 고정비가 이미 있습니다.');
  setHidden(recDupNotice, true);
  const recFormMsg = el('div', 'rev-biz-notice rev-biz-notice-danger');
  setHidden(recFormMsg, true);

  const isDuplicateCandidate = (cand) => {
    if (!cand) return false;
    for (const item of renewalItemsMap.values()) {
      if (mapRenewalStatus(item) === '중지됨') continue;
      if (item.currency !== cand.currency || normDec(item.amount) !== normDec(cand.amount)) continue;
      const itemTag = String(item.tag || item.merchant || '').trim();
      if (itemTag && itemTag === cand.tag) return true;
      if (!itemTag && String(item.label || '').trim() === cand.tag) return true;
    }
    return false;
  };

  const getRecSig = () => {
    const cand = candidateMap.get(recCandSelect.value);
    const base = cand ? `${cand.token}|${cand.tag}|${cand.currency}|${normDec(cand.amount)}|${cand.date}` : '';
    return `${base}|${recLabelInput.value.trim()}|${recDaySelect.value}|${recUseSelect.value}`;
  };

  const recConfirm = mkConfirm(
    '다음 달부터 같은 결제처, 통화, 금액 결제만 자동 분류합니다. 개별 설정과 기존 결제처 규칙이 우선합니다.',
    getRecSig,
    [recCandSelect, recLabelInput, recDaySelect, recUseSelect],
  );

  for (const ctrl of [recCandSelect, recLabelInput, recDaySelect, recUseSelect]) {
    on(ctrl, 'input', () => setNotice(recFormMsg, ''));
    on(ctrl, 'change', () => setNotice(recFormMsg, ''));
  }

  const syncRecSelectionView = (suggestDay) => {
    const cand = candidateMap.get(recCandSelect.value);
    if (suggestDay) setNotice(recFormMsg, '');
    if (!cand) {
      clearNode(recPreview);
      setHidden(recPreview, true);
      setHidden(recDupNotice, true);
      return;
    }
    if (suggestDay && isValidYmd(cand.date)) {
      recDaySelect.value = String(Number(cand.date.slice(8, 10)));
    }
    clearNode(recPreview);
    recPreview.appendChild(el('span', '', cand.tag));
    const moneyEl = el('span', 'rev-biz-money');
    setMoney(moneyEl, cand.currency, cand.amount);
    recPreview.appendChild(moneyEl);
    recPreview.appendChild(el('span', 'rev-biz-num', cand.date));
    if (cand.suggestRepeat) recPreview.appendChild(el('span', 'rev-biz-badge rev-biz-badge-warn', '반복 후보'));
    setHidden(recPreview, false);
    setHidden(recDupNotice, !isDuplicateCandidate(cand));
  };

  on(recCandSelect, 'change', () => syncRecSelectionView(true));

  const resetRecDraft = () => {
    recCandSelect.value = '';
    recLabelInput.value = '';
    recDaySelect.value = '';
    recUseSelect.value = '미분류';
    recConfirm.reset();
    clearNode(recPreview);
    setHidden(recPreview, true);
    setHidden(recDupNotice, true);
    setNotice(recFormMsg, '');
  };

  const recOpenBtn = mkBtn('월 고정비 등록', '', () => {
    const nextOpen = Boolean(recPanel.hidden);
    setHidden(recPanel, !nextOpen);
    setAttr(recOpenBtn, 'aria-expanded', nextOpen ? 'true' : 'false');
    if (nextOpen) syncRecSelectionView(false);
  });
  setAttr(recOpenBtn, 'aria-expanded', 'false');
  renActions.appendChild(recOpenBtn);

  const recSaveBtn = mkBtn('저장', 'rev-biz-btn-primary', async () => {
    const cand = candidateMap.get(recCandSelect.value);
    if (!cand) {
      setNotice(recFormMsg, '영수증 대조 후보에서 기준 결제를 선택하세요.');
      return;
    }
    if (isDuplicateCandidate(cand)) {
      setHidden(recDupNotice, false);
      setNotice(recFormMsg, '같은 결제처, 통화, 금액의 월 고정비가 이미 있습니다.');
      return;
    }
    const label = recLabelInput.value.trim();
    if (!label || label.length > 40) {
      setNotice(recFormMsg, '일정 이름을 1자에서 40자 사이로 입력하세요.');
      return;
    }
    const day = Number(recDaySelect.value);
    if (!Number.isInteger(day) || day < 1 || day > 31) {
      setNotice(recFormMsg, '매월 갱신일을 1일부터 31일 중에서 선택하세요.');
      return;
    }
    const use = recUseSelect.value;
    if (use !== '사업' && use !== '개인') {
      setNotice(recFormMsg, '자동 분류 용도는 사업 또는 개인만 선택할 수 있습니다.');
      return;
    }
    if (!recConfirm.verify()) {
      setNotice(recFormMsg, '선택한 통화, 금액, 갱신일과 자동 분류 안내를 확인하고 체크하세요.');
      return;
    }
    await runAction(renErr, 'recurring', { token: cand.token, label, day, use }, () => {
      resetRecDraft();
      setHidden(recPanel, true);
      setAttr(recOpenBtn, 'aria-expanded', 'false');
    }, () => [recOpenBtn]);
  });

  const recCancelBtn = mkBtn('취소', '', () => {
    resetRecDraft();
    setHidden(recPanel, true);
    setAttr(recOpenBtn, 'aria-expanded', 'false');
  });

  const recGrid = el('div', 'rev-biz-grid');
  recGrid.appendChild(mkField('기준 결제', recCandSelect));
  recGrid.appendChild(mkField('일정 이름', recLabelInput));
  recGrid.appendChild(
    mkField('매월 갱신일', recDaySelect, '1일부터 31일 중 선택합니다. 짧은 달은 말일로 맞추고 다음 달 원래 날짜로 돌아갑니다.'),
  );
  recGrid.appendChild(mkField('용도', recUseSelect));
  const recFoot = el('div', 'rev-biz-actions');
  recFoot.appendChild(recSaveBtn);
  recFoot.appendChild(recCancelBtn);

  recPanel.appendChild(recRuleHint);
  recPanel.appendChild(recLimitHint);
  recPanel.appendChild(recGrid);
  recPanel.appendChild(recPreview);
  recPanel.appendChild(recDupNotice);
  recPanel.appendChild(recConfirm.el);
  recPanel.appendChild(recFormMsg);
  recPanel.appendChild(recFoot);

  const renList = el('div', 'rev-biz-list');
  const renEmpty = el('p', 'rev-biz-empty', '등록된 월 고정비가 없습니다. 영수증 대조에서 반복 결제를 선택해 등록하세요.');

  renSec.appendChild(renHead);
  renSec.appendChild(renDesc);
  renSec.appendChild(renErr);
  renSec.appendChild(renReason);
  renSec.appendChild(renRepeatNotice);
  renSec.appendChild(renDueNotice);
  renSec.appendChild(renReviewNotice);
  renSec.appendChild(renForecastBox);
  renSec.appendChild(renAutoBox);
  renSec.appendChild(recPanel);
  renSec.appendChild(renEmpty);
  renSec.appendChild(renList);

  const createRenewalRow = (token) => {
    const rowBtns = [];
    const card = el('div', 'rev-biz-item');
    const head = el('div', 'rev-biz-item-head');
    const titleWrap = el('div', 'rev-biz-item-title-wrap');
    const titleEl = el('span', 'rev-biz-item-title');
    const headMoney = el('span', 'rev-biz-money');
    titleWrap.appendChild(titleEl);
    titleWrap.appendChild(headMoney);
    const badgeEl = el('span', 'rev-biz-badge');
    head.appendChild(titleWrap);
    head.appendChild(badgeEl);

    const meta = el('div', 'rev-biz-meta');
    const cTag = mkCell('결제처');
    const cMoney = mkCell('통화 및 금액');
    const cDay = mkCell('매월 갱신일');
    const cNext = mkCell('다음 갱신일');
    const cUse = mkCell('용도');
    const cMonth = mkCell('이번 달 결제');
    for (const c of [cTag, cMoney, cDay, cNext, cUse, cMonth]) meta.appendChild(c.wrap);

    const rowNote = el('div', 'rev-biz-notice');
    setHidden(rowNote, true);
    const detailNote = el('div', 'rev-biz-notice rev-biz-notice-warn');
    setHidden(detailNote, true);

    const foot = el('div', 'rev-biz-item-foot');
    const stopBox = el('div', 'rev-biz-panel rev-biz-panel-inline');
    setHidden(stopBox, true);
    const stopTarget = el('div', 'rev-biz-preview');
    const stopCopy = el(
      'p',
      'rev-biz-desc',
      '월 고정비 중지는 이 앱의 예상과 자동 분류만 멈춥니다. 결제 해지는 판매처에서 직접 해야 합니다. 자동 분류는 이번 달까지 유지되고 다음 달부터 중지되며 직접 지정한 용도는 유지됩니다.',
    );
    const stopMsg = el('div', 'rev-biz-notice rev-biz-notice-danger');
    setHidden(stopMsg, true);
    let stopSnap = '';

    const stopTriggerBtn = mkBtn('고정비 중지', '', () => {
      const item = renewalItemsMap.get(token);
      if (!item) return;
      stopSnap = `${item.token}|${item.currency}|${normDec(item.amount)}`;
      setNotice(stopMsg, '');
      setHidden(stopBox, !stopBox.hidden);
    }, rowBtns);

    const reviewBtn = mkBtn('확인 방법', '', () => {
      setNotice(detailNote, detailNote.hidden ? '조회 월을 이번 달로 바꾸고 영수증 대조에서 확인하세요.' : '');
    }, rowBtns);

    const holdBtn = mkBtn('대조 확인', '', () => {
      setNotice(detailNote, detailNote.hidden ? '예정 지출과 통화, 금액이 겹쳐 날짜와 관계없이 합산을 보류했습니다. 두 내역을 대조하세요.' : '');
      root.previousElementSibling?.scrollIntoView?.({ block: 'start' });
    }, rowBtns);

    const stopConfirmBtn = mkBtn('이 앱에서만 중지', 'rev-biz-btn-danger', async () => {
      const latest = renewalItemsMap.get(token);
      if (!latest || mapRenewalStatus(latest) === '중지됨') {
        setNotice(stopMsg, '상태가 바뀌어 저장을 멈췄습니다. 최신 내역을 확인하고 앞 단계는 기존 취소로 최근 단계부터 정정하세요.');
        return;
      }
      const curSnap = `${latest.token}|${latest.currency}|${normDec(latest.amount)}`;
      if (stopSnap && stopSnap !== curSnap) {
        stopSnap = curSnap;
        setNotice(stopMsg, '상태가 바뀌어 저장을 멈췄습니다. 최신 내역을 확인하고 앞 단계는 기존 취소로 최근 단계부터 정정하세요.');
        return;
      }
      await runAction(renErr, 'stopRecurring', { token: latest.token }, () => {
        setHidden(stopBox, true);
        setNotice(stopMsg, '');
      }, () => [stopTriggerBtn, reviewBtn, holdBtn, recOpenBtn]);
    }, rowBtns);

    const stopKeepBtn = mkBtn('유지', '', () => {
      setHidden(stopBox, true);
      setNotice(stopMsg, '');
    }, rowBtns);

    const stopActions = el('div', 'rev-biz-actions');
    stopActions.appendChild(stopConfirmBtn);
    stopActions.appendChild(stopKeepBtn);
    stopBox.appendChild(stopTarget);
    stopBox.appendChild(stopCopy);
    stopBox.appendChild(stopMsg);
    stopBox.appendChild(stopActions);

    foot.appendChild(stopTriggerBtn);
    foot.appendChild(reviewBtn);
    foot.appendChild(holdBtn);

    card.appendChild(head);
    card.appendChild(meta);
    card.appendChild(rowNote);
    card.appendChild(detailNote);
    card.appendChild(foot);
    card.appendChild(stopBox);

    return {
      card,
      dispose() {
        for (const b of rowBtns) buttons.delete(b);
      },
      sync(item) {
        const st = mapRenewalStatus(item);
        titleEl.textContent = String(item.label || '');
        setMoney(headMoney, item.currency, item.amount);
        badgeEl.textContent = st;
        badgeEl.className = badgeTone(st, item.review, item.dueSoon);

        const labelText = String(item.label || '').trim();
        const tagText = String(item.tag || '').trim();
        const baseDateText = String(item.baseDate || '').trim();
        const tagParts = [];
        if (tagText) tagParts.push(`식별코드 ${tagText}`);
        if (baseDateText) tagParts.push(`기준일 ${baseDateText}`);
        if (labelText) tagParts.push(`일정 ${labelText}`);
        cTag.v.textContent = tagParts.join(' · ') || '등록 결제처';
        setHidden(cTag.wrap, false);
        setMoney(cMoney.v, item.currency, item.amount);
        cDay.v.textContent = `매월 ${Number(item.day || 1)}일`;
        cNext.v.textContent = item.nextDate || '미정';
        cNext.v.className = 'rev-biz-cell-val rev-biz-num';
        cUse.v.textContent = item.use === '개인' ? '개인' : '사업';
        cMonth.v.textContent = st;

        const notes = [];
        if (item.dueSoon) notes.push('오늘 포함 7일 이내 갱신 예정입니다.');
        if (item.review || st === '확인 필요') {
          notes.push(getRenewalReviewNote(item, curReviewCtx || buildRenewalReviewCtx()));
        }
        if (st === '전망 보류') {
          notes.push('예정 지출과 통화, 금액이 겹쳐 날짜와 관계없이 합산을 보류했습니다. 두 내역을 대조하세요.');
        }
        rowNote.className = item.review || st === '확인 필요'
          ? 'rev-biz-notice rev-biz-notice-danger'
          : 'rev-biz-notice rev-biz-notice-warn';
        setNotice(rowNote, notes.join(' '));

        clearNode(stopTarget);
        stopTarget.appendChild(el('span', '', labelText ? `일정 ${labelText}` : '월 고정비'));
        if (tagText) stopTarget.appendChild(el('span', 'rev-biz-badge', `식별코드 ${tagText}`));
        if (baseDateText) stopTarget.appendChild(el('span', 'rev-biz-num', `기준일 ${baseDateText}`));
        const sm = el('span', 'rev-biz-money');
        setMoney(sm, item.currency, item.amount);
        stopTarget.appendChild(sm);

        const stopped = st === '중지됨';
        setHidden(stopTriggerBtn, stopped);
        if (stopped) setHidden(stopBox, true);
        setHidden(reviewBtn, !(item.review || st === '확인 필요'));
        setHidden(holdBtn, st !== '전망 보류');
      },
    };
  };

  // 둘째 구역 견적에서 수금까지
  const dealDataMap = new Map();
  const dealRowsMap = new Map();
  const quoteOptMap = new Map();
  const submittedReceipts = new Map();
  let quotesLoaded = false;

  const dealSec = el('section', 'rev-biz-section');
  const dealHead = el('div', 'rev-biz-head');
  const dealHeadMain = el('div', 'rev-biz-head-main');
  const dealTitle = el('h3', 'rev-biz-title', '견적에서 수금까지');
  const dealSummary = el('div', 'rev-biz-summary');
  dealHeadMain.appendChild(dealTitle);
  dealHeadMain.appendChild(dealSummary);
  const dealActions = el('div', 'rev-biz-actions');
  dealHead.appendChild(dealHeadMain);
  dealHead.appendChild(dealActions);

  const dealDesc = el(
    'p',
    'rev-biz-desc',
    '견적 비서를 열고 필요할 때 저장 견적을 직접 가져와 승인, 청구, 입금을 한 관리번호로 기록합니다. 고객 발송, 메일 재조회, 원문 복사는 하지 않습니다.',
  );
  const dealSubDesc = el(
    'p',
    'rev-biz-hint',
    '이미 등록한 매출을 중복 입력하지 마세요. 관리번호, 고유번호, 부서에는 거래처 실명을 쓰지 않습니다.',
  );
  const dealErr = el('div', 'rev-biz-notice rev-biz-notice-danger');
  setHidden(dealErr, true);

  // 경로 1 견적 비서에서 가져오기 승인 패널
  const impPanel = el('div', 'rev-biz-panel');
  setHidden(impPanel, true);
  const impPanelHead = el('div', 'rev-biz-panel-head');
  impPanelHead.appendChild(el('h4', 'rev-biz-panel-title', '견적 비서에서 가져오기'));
  const impStatusNotice = el('div', 'rev-biz-notice');
  setHidden(impStatusNotice, true);
  const impIneligibleNotice = el(
    'p',
    'rev-biz-hint',
    '확정 총액이 없거나 최신본이 아니거나 이미 연결된 견적은 가져올 수 없습니다.',
  );
  const impSelect = el('select', 'rev-biz-select');
  const impPreview = el('div', 'rev-biz-preview');
  setHidden(impPreview, true);
  const impRefInput = el('input', 'rev-biz-input');
  impRefInput.type = 'text';
  setAttr(impRefInput, 'maxlength', '64');
  const impDeptInput = el('input', 'rev-biz-input');
  impDeptInput.type = 'text';
  setAttr(impDeptInput, 'maxlength', '48');
  const impDateInput = el('input', 'rev-biz-input rev-biz-input-num');
  initDateInput(impDateInput);
  const impFormMsg = el('div', 'rev-biz-notice rev-biz-notice-danger');
  setHidden(impFormMsg, true);

  const getImpSig = () => {
    const opt = quoteOptMap.get(impSelect.value);
    const base = opt ? `${opt.token}|${opt.currency}|${normDec(opt.amount)}|${opt.version}` : '';
    return `${base}|${impRefInput.value.trim()}|${impDeptInput.value.trim()}|${impDateInput.value.trim()}`;
  };

  const impConfirm = mkConfirm(
    '실제 고객 승인 사실을 확인했습니다. 빈 관리번호에 계약만 기록하며 매출은 청구 때 반영됩니다. 기존 매출, 입금 중복을 확인하세요.',
    getImpSig,
    [impSelect, impRefInput, impDeptInput, impDateInput],
  );

  const syncImpPreview = () => {
    const opt = quoteOptMap.get(impSelect.value);
    if (!opt) {
      clearNode(impPreview);
      setHidden(impPreview, true);
      return;
    }
    clearNode(impPreview);
    impPreview.appendChild(el('span', '', opt.label));
    const m = el('span', 'rev-biz-money');
    setMoney(m, opt.currency, opt.amount);
    impPreview.appendChild(m);
    impPreview.appendChild(el('span', 'rev-biz-badge', `버전 ${opt.version}`));
    setHidden(impPreview, false);
  };

  on(impSelect, 'change', () => {
    if (impSelect.value) quoteManualPick = false;
    setNotice(impFormMsg, '');
    syncImpPreview();
  });

  const applyQuoteOptions = (optionsList) => {
    optionsApplySeq += 1;
    quotesLoaded = true;
    const prevToken = impSelect.value;
    const prevOpt = prevToken ? quoteOptMap.get(prevToken) : null;
    impConfirm.lockBeforeSync();
    quoteOptMap.clear();
    clearNode(impSelect);
    const placeholder = el('option', '', '견적 선택');
    placeholder.value = '';
    impSelect.appendChild(placeholder);

    const list = Array.isArray(optionsList) ? optionsList : [];
    for (const raw of list) {
      if (!raw || !raw.token || !isPosDec(raw.amount)) continue;
      const opt = {
        token: String(raw.token),
        label: String(raw.label || '저장 견적').trim(),
        amount: String(raw.amount).trim(),
        currency: CURRENCIES.includes(raw.currency) ? raw.currency : 'KRW',
        version: Number(raw.version ?? 1),
      };
      quoteOptMap.set(opt.token, opt);
      const node = el('option', '', `${opt.label} ${fmtMoneyText(opt.currency, opt.amount)} 버전 ${opt.version}`);
      node.value = opt.token;
      impSelect.appendChild(node);
    }

    if (quoteOptMap.size === 0) {
      if (prevToken) quoteManualPick = true;
      impSelect.value = '';
      impConfirm.reset();
      syncImpPreview();
      setNotice(impStatusNotice, '가져올 수 있는 최신 견적이 없습니다. 견적 비서를 열고 최종 총액을 확인하세요.');
      return;
    }

    setNotice(impStatusNotice, '');
    if (prevToken && quoteOptMap.has(prevToken)) {
      impSelect.value = prevToken;
      const cur = quoteOptMap.get(prevToken);
      if (
        prevOpt
        && (cur.version !== prevOpt.version || normDec(cur.amount) !== normDec(prevOpt.amount) || cur.currency !== prevOpt.currency)
      ) {
        impConfirm.reset();
        setNotice(impFormMsg, '원본 견적이 바뀌었습니다. 최신 금액과 버전을 다시 확인하세요.');
      }
    } else if (prevToken) {
      quoteManualPick = true;
      impSelect.value = '';
      impConfirm.reset();
      setNotice(impFormMsg, '원본 견적이 바뀌었습니다. 견적을 다시 가져와 확인하세요.');
    } else if (
      quoteOptMap.size === 1
      && !quoteManualPick
      && !impRefInput.value.trim()
      && !impDeptInput.value.trim()
    ) {
      const only = quoteOptMap.keys().next().value;
      impSelect.value = only;
    } else {
      impSelect.value = '';
    }
    impConfirm.syncAfterUpdate();
    syncImpPreview();
  };

  const fetchQuotes = async (isReload = false) => {
    if (isReload === true) quoteManualPick = true;
    setHidden(impPanel, false);
    if (!impDateInput.value && todayStr) impDateInput.value = todayStr;
    if (parentBusy || pendingReq || typeof request !== 'function') return;
    const myGen = gen;
    const seqBefore = optionsApplySeq;
    let ok = false;
    await runAction(dealErr, 'quotes', {}, (res) => {
      ok = true;
      if (optionsApplySeq === seqBefore && (!res || res !== lastOptionsRes)) {
        if (res && typeof res === 'object') lastOptionsRes = res;
        applyQuoteOptions(res?.business?.options || []);
      }
    }, (prev) => [prev, impOpenBtn, impReloadBtn, extOpenBtn]);
    if (!ok && myGen === gen && optionsApplySeq === seqBefore) {
      lastOptionsRes = null;
      quoteManualPick = true;
      impSelect.value = '';
      impConfirm.reset();
      setNotice(impFormMsg, '');
      applyQuoteOptions([]);
      quotesLoaded = false;
      syncImpPreview();
    }
  };

  const impReloadBtn = mkBtn('다시 확인', '', () => fetchQuotes(true));
  impPanelHead.appendChild(impReloadBtn);

  const resetImpDraft = () => {
    quoteManualPick = false;
    impSelect.value = '';
    impRefInput.value = '';
    impDeptInput.value = '';
    impDateInput.value = '';
    impConfirm.reset();
    clearNode(impPreview);
    setHidden(impPreview, true);
    setNotice(impFormMsg, '');
  };

  const isRefTaken = (ref) => {
    for (const deal of dealDataMap.values()) {
      if (String(deal.ref || '').trim() === ref) return true;
    }
    return false;
  };

  const impSubmitBtn = mkBtn('승인 기록', 'rev-biz-btn-primary', async () => {
    if (!quotesLoaded) {
      setNotice(impFormMsg, '먼저 견적 비서에서 최신 견적을 가져오세요.');
      return;
    }
    const opt = quoteOptMap.get(impSelect.value);
    if (!opt) {
      setNotice(impFormMsg, '승인할 견적 정보를 선택하세요.');
      return;
    }
    if (dealDataMap.has(opt.token)) {
      impConfirm.reset();
      setNotice(impFormMsg, '확정 총액이 없거나 최신본이 아니거나 이미 연결된 견적은 가져올 수 없습니다.');
      return;
    }
    const ref = impRefInput.value.trim();
    if (!ID_RE.test(ref)) {
      setNotice(impFormMsg, '관리번호는 한글, 영문, 숫자로 시작하고 마침표, 밑줄, 붙임표만 써서 64자 이내로 입력하세요.');
      return;
    }
    if (isRefTaken(ref)) {
      setNotice(impFormMsg, '이미 사용 중인 관리번호입니다. 비어 있는 신규 관리번호를 입력하세요.');
      return;
    }
    const dept = impDeptInput.value.trim();
    if (!dept || dept.length > 48) {
      setNotice(impFormMsg, '부서를 1자에서 48자 사이로 입력하세요.');
      return;
    }
    const date = impDateInput.value.trim();
    if (!isValidYmd(date)) {
      setNotice(impFormMsg, '승인일을 YYYY-MM-DD 형식의 실제 날짜로 입력하세요.');
      return;
    }
    if (!impConfirm.verify()) {
      setNotice(impFormMsg, '선택한 견적 총액과 버전, 승인일, 중복 여부를 확인하고 체크하세요.');
      return;
    }
    const usedToken = opt.token;
    await runAction(dealErr, 'approveQuote', { token: usedToken, ref, dept, date, confirmed: true }, () => {
      quoteOptMap.delete(usedToken);
      resetImpDraft();
      setHidden(impPanel, true);
    }, () => [impOpenBtn, extOpenBtn]);
  });

  const impCancelBtn = mkBtn('취소', '', () => {
    resetImpDraft();
    setHidden(impPanel, true);
  });

  const impGrid = el('div', 'rev-biz-grid');
  impGrid.appendChild(mkField('견적 정보', impSelect));
  impGrid.appendChild(mkField('관리번호', impRefInput, '신규 빈 관리번호, 거래처 실명 제외'));
  impGrid.appendChild(mkField('부서', impDeptInput, '1자에서 48자, 실명 제외'));
  impGrid.appendChild(mkField('승인일', impDateInput, 'YYYY-MM-DD'));
  const impFoot = el('div', 'rev-biz-actions');
  impFoot.appendChild(impSubmitBtn);
  impFoot.appendChild(impCancelBtn);

  impPanel.appendChild(impPanelHead);
  impPanel.appendChild(impIneligibleNotice);
  impPanel.appendChild(impStatusNotice);
  impPanel.appendChild(impGrid);
  impPanel.appendChild(impPreview);
  impPanel.appendChild(impConfirm.el);
  impPanel.appendChild(impFormMsg);
  impPanel.appendChild(impFoot);

  // 경로 2 외부 견적 등록 패널
  const extPanel = el('div', 'rev-biz-panel');
  setHidden(extPanel, true);
  const extPanelHead = el('div', 'rev-biz-panel-head');
  extPanelHead.appendChild(el('h4', 'rev-biz-panel-title', '외부 견적 등록'));

  const extIdInput = el('input', 'rev-biz-input');
  extIdInput.type = 'text';
  setAttr(extIdInput, 'maxlength', '64');
  const extRefInput = el('input', 'rev-biz-input');
  extRefInput.type = 'text';
  setAttr(extRefInput, 'maxlength', '64');
  const extDeptInput = el('input', 'rev-biz-input');
  extDeptInput.type = 'text';
  setAttr(extDeptInput, 'maxlength', '48');
  const extCcySelect = el('select', 'rev-biz-select');
  for (const c of CURRENCIES) {
    const opt = el('option', '', c);
    opt.value = c;
    extCcySelect.appendChild(opt);
  }
  extCcySelect.value = 'KRW';
  const extAmtInput = el('input', 'rev-biz-input rev-biz-input-num');
  extAmtInput.type = 'text';
  setAttr(extAmtInput, 'inputmode', 'decimal');
  const extDateInput = el('input', 'rev-biz-input rev-biz-input-num');
  initDateInput(extDateInput);
  const extFormMsg = el('div', 'rev-biz-notice rev-biz-notice-danger');
  setHidden(extFormMsg, true);
  const clearExtFormMsg = () => { setNotice(extFormMsg, ''); extFormMsg.textContent = ''; setHidden(extFormMsg, true); };
  bindCommaClear(extAmtInput, extFormMsg, COMMA_ERR_MSG.total, clearExtFormMsg);

  const getExtSig = () => [
    extIdInput.value.trim(),
    extRefInput.value.trim(),
    extDeptInput.value.trim(),
    extCcySelect.value,
    normDec(cleanDecimalInput(extAmtInput.value)),
    extDateInput.value.trim(),
  ].join('|');

  const extConfirm = mkConfirm(
    '실제 고객 승인 사실을 확인했습니다. 빈 관리번호에 계약만 기록하며 매출은 청구 때 반영됩니다. 기존 매출, 입금 중복을 확인하세요.',
    getExtSig,
    [extIdInput, extRefInput, extDeptInput, extCcySelect, extAmtInput, extDateInput],
  );

  const resetExtDraft = () => {
    extIdInput.value = '';
    extRefInput.value = '';
    extDeptInput.value = '';
    extCcySelect.value = 'KRW';
    extAmtInput.value = '';
    extDateInput.value = '';
    extConfirm.reset();
    setNotice(extFormMsg, '');
  };

  const extSubmitBtn = mkBtn('승인 기록', 'rev-biz-btn-primary', async () => {
    const quoteId = extIdInput.value.trim().normalize('NFC').toUpperCase();
    if (!ID_RE.test(quoteId)) {
      setNotice(extFormMsg, '고유번호는 한글, 영문, 숫자로 시작하고 마침표, 밑줄, 붙임표만 써서 64자 이내로 입력하세요.');
      return;
    }
    const ref = extRefInput.value.trim();
    if (!ID_RE.test(ref)) {
      setNotice(extFormMsg, '관리번호는 한글, 영문, 숫자로 시작하고 마침표, 밑줄, 붙임표만 써서 64자 이내로 입력하세요.');
      return;
    }
    if (isRefTaken(ref)) {
      setNotice(extFormMsg, '이미 사용 중인 관리번호입니다. 비어 있는 신규 관리번호를 입력하세요.');
      return;
    }
    const dept = extDeptInput.value.trim();
    if (!dept || dept.length > 48) {
      setNotice(extFormMsg, '부서를 1자에서 48자 사이로 입력하세요.');
      return;
    }
    const currency = extCcySelect.value;
    if (!CURRENCIES.includes(currency)) {
      setNotice(extFormMsg, '통화는 KRW, JPY, USD, EUR 중에서 선택하세요.');
      return;
    }
    const amount = cleanDecimalInput(extAmtInput.value);
    if (amount.includes(',')) {
      setNotice(extFormMsg, COMMA_ERR_MSG.total);
      return;
    }
    if (!isPosDec(amount)) {
      setNotice(extFormMsg, '총액을 0보다 큰 숫자로 입력하세요.');
      return;
    }
    const date = extDateInput.value.trim();
    if (!isValidYmd(date)) {
      setNotice(extFormMsg, '승인일을 YYYY-MM-DD 형식의 실제 날짜로 입력하세요.');
      return;
    }
    if (!extConfirm.verify()) {
      setNotice(extFormMsg, '고유번호, 통화, 총액, 승인일과 중복 여부를 확인하고 체크하세요.');
      return;
    }
    clearExtFormMsg();
    await runAction(
      dealErr,
      'approveExternal',
      { quoteId, ref, dept, date, amount, currency, confirmed: true },
      () => {
        resetExtDraft();
        setHidden(extPanel, true);
        setAttr(extOpenBtn, 'aria-expanded', 'false');
      },
      () => [extOpenBtn, impOpenBtn],
    );
  });

  const extCancelBtn = mkBtn('취소', '', () => {
    resetExtDraft();
    setHidden(extPanel, true);
    setAttr(extOpenBtn, 'aria-expanded', 'false');
  });

  const impOpenBtn = mkBtn('견적 비서에서 가져오기', '', fetchQuotes);
  const extOpenBtn = mkBtn('외부 견적 등록', '', () => {
    const nextOpen = Boolean(extPanel.hidden);
    setHidden(extPanel, !nextOpen);
    setAttr(extOpenBtn, 'aria-expanded', nextOpen ? 'true' : 'false');
    if (nextOpen && !extDateInput.value && todayStr) extDateInput.value = todayStr;
  });
  setAttr(extOpenBtn, 'aria-expanded', 'false');
  dealActions.appendChild(impOpenBtn);
  dealActions.appendChild(extOpenBtn);

  const extGrid = el('div', 'rev-biz-grid');
  extGrid.appendChild(mkField('고유번호', extIdInput, '수정본 번호를 쓰지 말고 수정본에 공통인 원본 견적번호를 입력하세요.'));
  extGrid.appendChild(mkField('관리번호', extRefInput, '신규 빈 관리번호, 거래처 실명 제외'));
  extGrid.appendChild(mkField('부서', extDeptInput, '1자에서 48자, 실명 제외'));
  extGrid.appendChild(mkField('통화', extCcySelect));
  extGrid.appendChild(mkField('총액', extAmtInput, '0보다 큰 숫자'));
  extGrid.appendChild(mkField('승인일', extDateInput, 'YYYY-MM-DD'));
  const extFoot = el('div', 'rev-biz-actions');
  extFoot.appendChild(extSubmitBtn);
  extFoot.appendChild(extCancelBtn);

  extPanel.appendChild(extPanelHead);
  extPanel.appendChild(extGrid);
  extPanel.appendChild(extConfirm.el);
  extPanel.appendChild(extFormMsg);
  extPanel.appendChild(extFoot);

  const dealList = el('div', 'rev-biz-list');
  const dealEmpty = el('p', 'rev-biz-empty', '연결된 견적이 없습니다. 견적 비서를 열고 직접 가져오거나 외부 견적을 등록하세요.');

  dealSec.appendChild(dealHead);
  dealSec.appendChild(dealDesc);
  dealSec.appendChild(dealSubDesc);
  dealSec.appendChild(dealErr);
  dealSec.appendChild(impPanel);
  dealSec.appendChild(extPanel);
  dealSec.appendChild(dealEmpty);
  dealSec.appendChild(dealList);

  const hasDuplicateReceipt = (deal, date, amount) => {
    const cleanAmt = normDec(cleanDecimalInput(amount));
    const key = `${date}|${cleanAmt}`;
    const set = submittedReceipts.get(deal.token);
    if (set && set.has(key)) return true;
    const serverLogs = deal.receipts || deal.collections || deal.payments;
    if (Array.isArray(serverLogs)) {
      for (const entry of serverLogs) {
        if (entry && String(entry.date || '').trim() === date && normDec(cleanDecimalInput(entry.amount)) === cleanAmt) {
          return true;
        }
      }
    }
    return false;
  };

  const recordSubmittedReceipt = (token, date, amount) => {
    let set = submittedReceipts.get(token);
    if (!set) {
      set = new Set();
      submittedReceipts.set(token, set);
    }
    set.add(`${date}|${normDec(cleanDecimalInput(amount))}`);
  };

  const createDealRow = (token) => {
    const rowBtns = [];
    const card = el('div', 'rev-biz-item');
    const head = el('div', 'rev-biz-item-head');
    const titleWrap = el('div', 'rev-biz-item-title-wrap');
    const refEl = el('span', 'rev-biz-item-title');
    const headMoney = el('span', 'rev-biz-money');
    titleWrap.appendChild(refEl);
    titleWrap.appendChild(headMoney);
    const badgeEl = el('span', 'rev-biz-badge');
    head.appendChild(titleWrap);
    head.appendChild(badgeEl);

    const meta = el('div', 'rev-biz-meta');
    const cRef = mkCell('관리번호');
    const cDept = mkCell('부서');
    const cTotal = mkCell('총액');
    const cRecv = mkCell('입금 원금');
    const cRem = mkCell('미수 잔액');
    const cDue = mkCell('입금기한');
    for (const c of [cRef, cDept, cTotal, cRecv, cRem, cDue]) meta.appendChild(c.wrap);

    const rowReviewNote = el(
      'div',
      'rev-biz-notice rev-biz-notice-danger',
      '확정하기 어려운 내역은 합계에서 빼고 보류했습니다. 영수증과 원장을 보고 처리하세요.',
    );
    setHidden(rowReviewNote, true);

    const foot = el('div', 'rev-biz-item-foot');

    // 청구 기록 인라인 폼
    const billBox = el('div', 'rev-biz-panel rev-biz-panel-inline');
    setHidden(billBox, true);
    const billPreview = el('div', 'rev-biz-preview');
    const billDateInput = el('input', 'rev-biz-input rev-biz-input-num');
    initDateInput(billDateInput);
    const billDueInput = el('input', 'rev-biz-input rev-biz-input-num');
    initDateInput(billDueInput);
    const billMsg = el('div', 'rev-biz-notice rev-biz-notice-danger');
    setHidden(billMsg, true);

    const getBillSig = () => {
      const dl = dealDataMap.get(token);
      const snap = dl ? `${dl.token}|${dl.canBill === true}|${dl.dept}|${dl.currency}|${normDec(dl.amount)}` : '';
      return `${snap}|${billDateInput.value.trim()}|${billDueInput.value.trim()}`;
    };

    const billConfirm = mkConfirm(
      '계약과 같은 부서, 통화, 총액으로 한 번만 청구합니다. 실제 청구 확인 후 입금기한을 입력하세요.',
      getBillSig,
      [billDateInput, billDueInput],
    );

    const resetBillDraft = () => {
      billDateInput.value = '';
      billDueInput.value = '';
      billConfirm.reset();
      setNotice(billMsg, '');
    };

    const billTriggerBtn = mkBtn('청구 기록', '', () => {
      const dl = dealDataMap.get(token);
      if (!dl || dl.canBill !== true) return;
      const nextOpen = Boolean(billBox.hidden);
      setHidden(billBox, !nextOpen);
      if (nextOpen && !billDateInput.value && todayStr) billDateInput.value = todayStr;
    }, rowBtns);

    const billSaveBtn = mkBtn('저장', 'rev-biz-btn-primary', async () => {
      const dl = dealDataMap.get(token);
      if (!dl || dl.canBill !== true) {
        billConfirm.reset();
        setNotice(billMsg, '상태가 바뀌어 저장을 멈췄습니다. 최신 내역을 확인하고 앞 단계는 기존 취소로 최근 단계부터 정정하세요.');
        return;
      }
      const date = billDateInput.value.trim();
      if (!isValidYmd(date)) {
        setNotice(billMsg, '청구일을 YYYY-MM-DD 형식의 실제 날짜로 입력하세요.');
        return;
      }
      const due = billDueInput.value.trim();
      if (!isValidYmd(due)) {
        setNotice(billMsg, '입금기한을 YYYY-MM-DD 형식의 실제 날짜로 입력하세요.');
        return;
      }
      if (due < date) {
        setNotice(billMsg, '입금기한은 청구일과 같거나 그 이후 날짜여야 합니다.');
        return;
      }
      if (!billConfirm.verify()) {
        setNotice(billMsg, '계약 부서, 통화, 총액과 청구일, 입금기한을 확인하고 체크하세요.');
        return;
      }
      await runAction(dealErr, 'billQuote', { token: dl.token, date, due, confirmed: true }, () => {
        resetBillDraft();
        setHidden(billBox, true);
      }, () => [colTriggerBtn, billTriggerBtn, impOpenBtn, extOpenBtn]);
    }, rowBtns);

    const billCancelBtn = mkBtn('취소', '', () => {
      resetBillDraft();
      setHidden(billBox, true);
    }, rowBtns);

    const billGrid = el('div', 'rev-biz-grid');
    billGrid.appendChild(mkField('청구일', billDateInput, 'YYYY-MM-DD'));
    billGrid.appendChild(mkField('입금기한', billDueInput, 'YYYY-MM-DD'));
    const billFoot = el('div', 'rev-biz-actions');
    billFoot.appendChild(billSaveBtn);
    billFoot.appendChild(billCancelBtn);
    billBox.appendChild(billPreview);
    billBox.appendChild(billGrid);
    billBox.appendChild(billConfirm.el);
    billBox.appendChild(billMsg);
    billBox.appendChild(billFoot);

    // 입금 기록 인라인 폼
    const colBox = el('div', 'rev-biz-panel rev-biz-panel-inline');
    setHidden(colBox, true);
    const colPreview = el('div', 'rev-biz-preview');
    const colDateInput = el('input', 'rev-biz-input rev-biz-input-num');
    initDateInput(colDateInput);
    const colAmtInput = el('input', 'rev-biz-input rev-biz-input-num');
    colAmtInput.type = 'text';
    setAttr(colAmtInput, 'inputmode', 'decimal');
    const colFeeInput = el('input', 'rev-biz-input rev-biz-input-num');
    colFeeInput.type = 'text';
    setAttr(colFeeInput, 'inputmode', 'decimal');
    const colMsg = el('div', 'rev-biz-notice rev-biz-notice-danger');
    setHidden(colMsg, true);
    const clearColMsg = () => { setNotice(colMsg, ''); colMsg.textContent = ''; setHidden(colMsg, true); };
    bindCommaClear(colAmtInput, colMsg, COMMA_ERR_MSG.principal, clearColMsg);
    bindCommaClear(colFeeInput, colMsg, COMMA_ERR_MSG.fee, clearColMsg);

    const getColSig = () => {
      const dl = dealDataMap.get(token);
      const snap = dl
        ? `${dl.token}|${dl.canReceive === true}|${dl.currency}|${normDec(dl.amount)}|${normDec(dl.remaining ?? '')}`
        : '';
      const cleanAmt = cleanDecimalInput(colAmtInput.value);
      const cleanFee = cleanDecimalInput(colFeeInput.value);
      return `${snap}|${colDateInput.value.trim()}|${normDec(cleanAmt)}|${cleanFee === '' ? '' : normDec(cleanFee)}`;
    };

    const colConfirm = mkConfirm(
      '실제 입금 확인 후 입금 원금과 수수료를 입력하세요.',
      getColSig,
      [colDateInput, colAmtInput, colFeeInput],
    );

    const resetColDraft = () => {
      colDateInput.value = '';
      colAmtInput.value = '';
      colFeeInput.value = '';
      colConfirm.reset();
      setNotice(colMsg, '');
    };

    const colTriggerBtn = mkBtn('입금 기록', '', () => {
      const dl = dealDataMap.get(token);
      if (!dl || dl.canReceive !== true) return;
      const nextOpen = Boolean(colBox.hidden);
      setHidden(colBox, !nextOpen);
      if (nextOpen && !colDateInput.value && todayStr) colDateInput.value = todayStr;
    }, rowBtns);

    const colSaveBtn = mkBtn('저장', 'rev-biz-btn-primary', async () => {
      const dl = dealDataMap.get(token);
      if (!dl || dl.canReceive !== true) {
        colConfirm.reset();
        setNotice(colMsg, '상태가 바뀌어 저장을 멈췄습니다. 최신 내역을 확인하고 앞 단계는 기존 취소로 최근 단계부터 정정하세요.');
        return;
      }
      const date = colDateInput.value.trim();
      if (!isValidYmd(date)) {
        setNotice(colMsg, '입금일을 YYYY-MM-DD 형식의 실제 날짜로 입력하세요.');
        return;
      }
      const amount = cleanDecimalInput(colAmtInput.value);
      if (amount.includes(',')) {
        setNotice(colMsg, COMMA_ERR_MSG.principal);
        return;
      }
      if (!isPosDec(amount)) {
        setNotice(colMsg, '입금 원금을 0보다 큰 숫자로 입력하세요.');
        return;
      }
      const fee = cleanDecimalInput(colFeeInput.value);
      if (fee.includes(',')) {
        setNotice(colMsg, COMMA_ERR_MSG.fee);
        return;
      }
      if (fee !== '' && !isZeroOrPosDec(fee)) {
        setNotice(colMsg, '수수료는 비워 두거나 0 이상의 숫자로 입력하세요.');
        return;
      }
      if (hasDuplicateReceipt(dl, date, amount)) {
        setNotice(colMsg, '같은 입금일과 같은 입금 원금은 중복으로 다시 입력할 수 없습니다. 같은 날 같은 원금 입금이 두 건이라면 앞 입금을 취소하고 원금과 수수료를 각각 합산해 한 번에 등록할 수 있습니다.');
        return;
      }
      if (!colConfirm.verify()) {
        setNotice(colMsg, '실제 입금일과 입금 원금, 수수료를 확인하고 체크하세요.');
        return;
      }
      clearColMsg();
      await runAction(dealErr, 'collectQuote', { token: dl.token, date, amount, fee, confirmed: true }, () => {
        recordSubmittedReceipt(dl.token, date, amount);
        resetColDraft();
        setHidden(colBox, true);
      }, () => [colTriggerBtn, billTriggerBtn, impOpenBtn, extOpenBtn]);
    }, rowBtns);

    const colCancelBtn = mkBtn('취소', '', () => {
      resetColDraft();
      setHidden(colBox, true);
    }, rowBtns);

    const colGrid = el('div', 'rev-biz-grid');
    colGrid.appendChild(mkField('입금일', colDateInput, 'YYYY-MM-DD'));
    colGrid.appendChild(mkField('입금 원금', colAmtInput, '0보다 큰 숫자, 부분 수금 가능'));
    colGrid.appendChild(mkField('수수료', colFeeInput, '공란 또는 차감 수수료'));
    const colFoot = el('div', 'rev-biz-actions');
    colFoot.appendChild(colSaveBtn);
    colFoot.appendChild(colCancelBtn);
    colBox.appendChild(colPreview);
    colBox.appendChild(colGrid);
    colBox.appendChild(colConfirm.el);
    colBox.appendChild(colMsg);
    colBox.appendChild(colFoot);

    foot.appendChild(billTriggerBtn);
    foot.appendChild(colTriggerBtn);

    card.appendChild(head);
    card.appendChild(meta);
    card.appendChild(rowReviewNote);
    card.appendChild(foot);
    card.appendChild(billBox);
    card.appendChild(colBox);

    return {
      card,
      lockBeforeSync() {
        billConfirm.lockBeforeSync();
        colConfirm.lockBeforeSync();
      },
      dispose() {
        for (const b of rowBtns) buttons.delete(b);
      },
      sync(deal) {
        const st = mapDealStatus(deal);
        refEl.textContent = String(deal.ref || '');
        setMoney(headMoney, deal.currency, deal.amount);
        badgeEl.textContent = st;
        badgeEl.className = badgeTone(st, deal.review, false);

        cRef.v.textContent = String(deal.ref || '');
        cDept.v.textContent = String(deal.dept || '');
        setMoney(cTotal.v, deal.currency, deal.amount);

        const hasRecv = deal.received !== undefined && deal.received !== null && String(deal.received).trim() !== '';
        if (hasRecv) setMoney(cRecv.v, deal.currency, deal.received);
        setHidden(cRecv.wrap, !hasRecv);

        const hasRem = deal.remaining !== undefined && deal.remaining !== null && String(deal.remaining).trim() !== '';
        if (hasRem) setMoney(cRem.v, deal.currency, deal.remaining);
        setHidden(cRem.wrap, !hasRem);

        const hasDue = Boolean(deal.due && String(deal.due).trim());
        cDue.v.textContent = hasDue ? String(deal.due).trim() : '';
        cDue.v.className = 'rev-biz-cell-val rev-biz-num';
        setHidden(cDue.wrap, !hasDue);

        setHidden(rowReviewNote, !deal.review);

        clearNode(billPreview);
        billPreview.appendChild(el('span', '', String(deal.ref || '')));
        billPreview.appendChild(el('span', '', String(deal.dept || '')));
        const bm = el('span', 'rev-biz-money');
        setMoney(bm, deal.currency, deal.amount);
        billPreview.appendChild(bm);

        clearNode(colPreview);
        colPreview.appendChild(el('span', '', String(deal.ref || '')));
        const cm = el('span', 'rev-biz-money');
        setMoney(cm, deal.currency, hasRem ? deal.remaining : deal.amount);
        colPreview.appendChild(cm);

        const allowBill = deal.canBill === true;
        const allowReceive = deal.canReceive === true;
        setHidden(billTriggerBtn, !allowBill);
        setHidden(colTriggerBtn, !allowReceive);
        setHidden(foot, !allowBill && !allowReceive);

        if (billConfirm.syncAfterUpdate()) {
          setNotice(billMsg, '상태가 바뀌어 저장을 멈췄습니다. 최신 내역을 확인하고 앞 단계는 기존 취소로 최근 단계부터 정정하세요.');
        }
        if (!allowBill && !billBox.hidden) {
          if (!billDueInput.value.trim()) setHidden(billBox, true);
          else {
            billConfirm.reset();
            setNotice(billMsg, '상태가 바뀌어 저장을 멈췄습니다. 최신 내역을 확인하고 앞 단계는 기존 취소로 최근 단계부터 정정하세요.');
          }
        }

        if (colConfirm.syncAfterUpdate()) {
          setNotice(colMsg, '상태가 바뀌어 저장을 멈췄습니다. 최신 내역을 확인하고 앞 단계는 기존 취소로 최근 단계부터 정정하세요.');
        }
        if (!allowReceive && !colBox.hidden) {
          if (!colAmtInput.value.trim() && !colFeeInput.value.trim()) setHidden(colBox, true);
          else {
            colConfirm.reset();
            setNotice(colMsg, '상태가 바뀌어 저장을 멈췄습니다. 최신 내역을 확인하고 앞 단계는 기존 취소로 최근 단계부터 정정하세요.');
          }
        }
      },
    };
  };

  root.appendChild(renSec);
  root.appendChild(dealSec);
  const overlap = makeOverlap({ doc: d, request, root: renSec, recOpenBtn, isFocusAllowed, getActiveEl, findDocPath, getStartTop: () => getTopAnc(root), getGen: () => gen });

  const syncFlowAndForecast = (res) => {
    recConfirm.lockBeforeSync();
    const prevCandToken = recCandSelect.value;
    candidateMap.clear();
    autoChecks = [];
    let hasSuggest = false;
    let suggestYm = String(res?.flow?.month || res?.month || '').trim();

    const flowRows = Array.isArray(res?.flow?.rows) ? res.flow.rows : [];
    let seqIdx = 0;
    for (const row of flowRows) {
      const rowCcy = CURRENCIES.includes(row?.currency) ? row.currency : 'KRW';
      const checks = Array.isArray(row?.checks) ? row.checks : [];
      for (const chk of checks) {
        if (!chk) continue;
        const currency = CURRENCIES.includes(chk.currency) ? chk.currency : rowCcy;
        const tag = String(chk.tag ?? '').trim();
        const amount = String(chk.amount ?? '').trim();
        const date = String(chk.date ?? '').trim();
        const token = String(chk.token ?? '').trim();

        if (chk.source === 'recurring') {
          autoChecks.push({
            token,
            tag: tag || '자동 분류 결제',
            currency,
            amount,
            date,
            use: chk.use === '개인' ? '개인' : chk.use === '사업' ? '사업' : '',
          });
        }

        if (chk.canRepeat === true) {
          const invalidChoice = chk.choice === 'refund' || chk.choice === 'cancel' || chk.choice === 'cancelled';
          if (!tag || !token || !isPosDec(amount) || invalidChoice) continue;
          seqIdx += 1;
          const suggest = chk.suggestRepeat === true;
          if (suggest) {
            hasSuggest = true;
            if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(suggestYm) && /^\d{4}-(0[1-9]|1[0-2])/.test(date)) {
              suggestYm = date.slice(0, 7);
            }
          }
          candidateMap.set(token, { seq: seqIdx, token, tag, currency, amount, date, suggestRepeat: suggest });
        }
      }
    }

    if (hasSuggest) {
      let periodText = '조회 월의 직전 월과 조회 월';
      if (/^\d{4}-(0[1-9]|1[0-2])$/.test(suggestYm)) {
        const y = Number(suggestYm.slice(0, 4));
        const m = Number(suggestYm.slice(5, 7));
        const prevText = m === 1 ? `${y - 1}년 12월` : `${y}년 ${m - 1}월`;
        periodText = `${prevText}과 ${y}년 ${m}월`;
      }
      setNotice(
        renRepeatNotice,
        `${periodText}에 같은 결제처, 통화, 금액 결제가 있습니다. 후보만 알리며 전망에서 미리 빼지 않습니다.`,
      );
    } else {
      setHidden(renRepeatNotice, true);
    }

    clearNode(recCandSelect);
    const emptyOpt = el('option', '', candidateMap.size ? '기준 결제 선택' : '등록 가능한 반복 결제 없음');
    emptyOpt.value = '';
    recCandSelect.appendChild(emptyOpt);
    for (const cand of candidateMap.values()) {
      const suffix = cand.suggestRepeat ? ' 반복 후보' : '';
      const opt = el(
        'option',
        '',
        `${cand.seq}번 ${cand.tag} ${fmtMoneyText(cand.currency, cand.amount)} ${cand.date}${suffix}`,
      );
      opt.value = cand.token;
      recCandSelect.appendChild(opt);
    }
    if (prevCandToken && candidateMap.has(prevCandToken)) {
      recCandSelect.value = prevCandToken;
    } else {
      recCandSelect.value = '';
    }
    syncRecSelectionView(false);
    if (recConfirm.syncAfterUpdate()) {
      setNotice(recFormMsg, '상태가 바뀌어 저장을 멈췄습니다. 최신 내역을 확인하고 앞 단계는 기존 취소로 최근 단계부터 정정하세요.');
    }

    // source === 'recurring' 표시
    clearNode(renAutoBox);
    if (autoChecks.length > 0) {
      for (const ac of autoChecks) {
        const line = el('div', 'rev-biz-subrow');
        const left = el('span', '', `${ac.tag} ${ac.date}`.trim());
        const rightWrap = el('span', 'rev-biz-item-title-wrap');
        const m = el('span', 'rev-biz-money');
        setMoney(m, ac.currency, ac.amount);
        const useLabel = ac.use ? `${ac.use} 월 고정비 자동 분류` : '월 고정비 자동 분류';
        rightWrap.appendChild(m);
        rightWrap.appendChild(el('span', 'rev-biz-badge', useLabel));
        line.appendChild(left);
        line.appendChild(rightWrap);
        renAutoBox.appendChild(line);
      }
      setHidden(renAutoBox, false);
    } else {
      setHidden(renAutoBox, true);
    }

    // forecast.rows 고정비 전망 및 합산 보류 표시
    clearNode(renForecastBox);
    const forecastRows = Array.isArray(res?.management?.forecast?.rows) ? res.management.forecast.rows : [];
    const renData = res?.business?.renewals;
    const renItems = Array.isArray(renData?.items) ? renData.items : [];
    const renOverlaps = Array.isArray(renData?.overlaps) ? renData.overlaps : [];
    const resolveFixedHoldReason = (ccy, rawReason) => {
      const clean = sanitizeText(rawReason, '');
      if (clean && !/(?:매출|입금|미수|수금|청구|견적|불러오지 못한 거래)/.test(clean)) return clean;
      const ovAmounts = new Set(
        renOverlaps.filter((o) => o && o.currency === ccy).map((o) => String(o.amount ?? '')),
      );
      let derived = '';
      for (const it of renItems) {
        if (!it || it.use !== '사업' || it.currency !== ccy) continue;
        const st = mapRenewalStatus(it);
        const isRev = Boolean(it.review) || st === '확인 필요';
        const isOv = ovAmounts.has(String(it.amount ?? '')) || (!ovAmounts.size && st === '전망 보류');
        if (isRev || isOv) {
          derived = isRev
            ? '고정비 결제 내역과 갱신 여부를 확인하세요.'
            : '같은 금액의 고정비와 예정 지출을 대조하세요.';
        }
      }
      if (derived) return derived;
      if (ovAmounts.size > 0) return '같은 금액의 고정비와 예정 지출을 대조하세요.';
      if (Number(renData?.review || 0) > 0) return '고정비 결제 내역과 갱신 여부를 확인하세요.';
      return '예정 지출과 통화, 금액이 겹쳐 날짜와 관계없이 합산을 보류했습니다. 두 내역을 대조하세요.';
    };
    let hasForecastInfo = false;
    for (const fr of forecastRows) {
      if (!fr) continue;
      const fCount = Number(fr.fixedCount || 0);
      if (!(fCount >= 1 || fr.fixed === null)) continue;
      hasForecastInfo = true;
      const line = el('div', 'rev-biz-subrow');
      const ccy = CURRENCIES.includes(fr.currency) ? fr.currency : String(fr.currency || 'KRW');
      line.appendChild(el('span', '', `다음 달 사업 고정비 ${fCount}건`));
      const m = el('span', 'rev-biz-money');
      const isFixedHold = fr.fixed === null || fr.fixed === undefined || String(fr.fixed).trim() === '';
      if (isFixedHold) {
        m.textContent = `${ccy} 합산 보류`;
      } else {
        setMoney(m, ccy, fr.fixed);
      }
      line.appendChild(m);
      renForecastBox.appendChild(line);
      if (isFixedHold) {
        renForecastBox.appendChild(
          el('div', 'rev-biz-notice rev-biz-notice-warn', resolveFixedHoldReason(ccy, fr.reason)),
        );
      }
    }
    setHidden(renForecastBox, !hasForecastInfo);
  };

  const syncRenewals = (renewals) => {
    const data = renewals && typeof renewals === 'object' ? renewals : {};
    const items = Array.isArray(data.items) ? data.items : [];
    const dueSoonCount = Number(data.dueSoon || 0);
    const reviewCount = Number(data.review || 0);

    clearNode(renSummary);
    setHidden(renSummary, Boolean(data.reason));
    if (!data.reason) {
      renSummary.appendChild(el('span', '', `등록 ${items.length}건`));
      if (dueSoonCount > 0) renSummary.appendChild(el('span', '', `갱신 임박 ${dueSoonCount}건`));
      if (reviewCount > 0) renSummary.appendChild(el('span', '', `확인 필요 ${reviewCount}건`));
    }

    const cleanReason = data.reason
      ? sanitizeText(
        String(data.reason),
        '확정하기 어려운 내역은 합계에서 빼고 보류했습니다. 영수증과 원장을 보고 처리하세요.',
      )
      : '';
    curReviewCtx = buildRenewalReviewCtx();
    const revMsgs = [];
    const entries = [];
    const seen = new Set();
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (!it) continue;
      const key = String(it.token || `ren-${i}`);
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push([key, it]);
      const st = mapRenewalStatus(it);
      if (st !== '중지됨' && (it.review || st === '확인 필요')) {
        const msg = getRenewalReviewNote(it, curReviewCtx);
        if (!revMsgs.includes(msg)) revMsgs.push(msg);
      }
    }
    if (reviewCount > 0 && revMsgs.length === 0) {
      revMsgs.push('직접 용도 지정, 갱신일 경과 미결제, 중복 결제·금액 변동 등으로 확인이 필요합니다. 지정한 분류는 유지되니 영수증과 결제 상태를 확인하세요.');
    }
    setNotice(renReason, cleanReason);
    setHidden(renDueNotice, dueSoonCount <= 0);
    setNotice(renReviewNotice, reviewCount > 0 || revMsgs.length > 0 ? revMsgs.join(' ') : '');

    for (const [k, rec] of renewalRowsMap.entries()) {
      if (!seen.has(k)) {
        rec.dispose();
        if (rec.card.parentNode === renList) renList.removeChild(rec.card);
        renewalRowsMap.delete(k);
      }
    }

    renewalItemsMap.clear();
    for (let idx = 0; idx < entries.length; idx += 1) {
      const [key, it] = entries[idx];
      renewalItemsMap.set(key, it);
      let rec = renewalRowsMap.get(key);
      if (!rec) {
        rec = createRenewalRow(key);
        renewalRowsMap.set(key, rec);
      }
      rec.sync(it);
      placeCard(renList, rec.card, idx);
    }

    setHidden(renEmpty, items.length > 0 || Boolean(data.reason));
    setHidden(renList, items.length === 0);
    syncRecSelectionView(false);
  };

  const syncDeals = (dealsInput) => {
    const deals = Array.isArray(dealsInput) ? dealsInput : [];
    for (const rec of dealRowsMap.values()) rec.lockBeforeSync();

    let billableCount = 0;
    let receivableCount = 0;
    let reviewCount = 0;

    const entries = [];
    const seen = new Set();
    for (let i = 0; i < deals.length; i += 1) {
      const dl = deals[i];
      if (!dl) continue;
      if (dl.canBill === true) billableCount += 1;
      if (dl.canReceive === true) receivableCount += 1;
      if (dl.review === true) reviewCount += 1;

      const refKey = String(dl.ref ?? '').trim();
      const key = refKey || String(dl.token || `deal-${i}`);
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push([key, dl]);
    }

    for (const [k, rec] of dealRowsMap.entries()) {
      if (!seen.has(k)) {
        rec.dispose();
        if (rec.card.parentNode === dealList) dealList.removeChild(rec.card);
        dealRowsMap.delete(k);
      }
    }

    dealDataMap.clear();
    for (let idx = 0; idx < entries.length; idx += 1) {
      const [key, dl] = entries[idx];
      dealDataMap.set(key, dl);
      let rec = dealRowsMap.get(key);
      if (!rec) {
        rec = createDealRow(key);
        dealRowsMap.set(key, rec);
      }
      rec.sync(dl);
      placeCard(dealList, rec.card, idx);
    }

    clearNode(dealSummary);
    dealSummary.appendChild(el('span', '', `연결 ${deals.length}건`));
    if (billableCount > 0) dealSummary.appendChild(el('span', '', `청구 가능 ${billableCount}건`));
    if (receivableCount > 0) dealSummary.appendChild(el('span', '', `입금 대기 ${receivableCount}건`));
    if (reviewCount > 0) dealSummary.appendChild(el('span', '', `확인 필요 ${reviewCount}건`));

    setHidden(dealEmpty, deals.length > 0);
    setHidden(dealList, deals.length === 0);
  };

  function update(res) {
    lastSeenRes = res;
    if (!res || typeof res !== 'object' || !res.business || typeof res.business !== 'object') {
      overlap.update(res);
      setHidden(root, true);
      return;
    }
    setHidden(root, false);
    if (typeof res.today === 'string' && isValidYmd(res.today)) {
      todayStr = res.today;
    }
    syncFlowAndForecast(res);
    if ('renewals' in res.business) {
      syncRenewals(res.business.renewals);
    }
    if ('deals' in res.business) {
      syncDeals(res.business.deals);
    }
    if (Array.isArray(res.business.options) && res !== lastOptionsRes) {
      lastOptionsRes = res;
      applyQuoteOptions(res.business.options);
    }
    overlap.update(res);
  }

  function clear() {
    gen += 1;
    pendingReq = false;
    lastOptionsRes = null;
    quoteManualPick = false;
    curReviewCtx = null;
    parentBusy = false;
    lastSeenRes = null;
    todayStr = '';
    quotesLoaded = false;

    candidateMap.clear();
    renewalItemsMap.clear();
    dealDataMap.clear();
    quoteOptMap.clear();
    submittedReceipts.clear();
    autoChecks = [];

    for (const rec of renewalRowsMap.values()) rec.dispose();
    renewalRowsMap.clear();
    clearNode(renList);

    for (const rec of dealRowsMap.values()) rec.dispose();
    dealRowsMap.clear();
    clearNode(dealList);

    clearNode(renSummary);
    clearNode(dealSummary);
    clearNode(renForecastBox);
    clearNode(renAutoBox);
    clearNode(recCandSelect);
    clearNode(impSelect);

    resetRecDraft();
    resetImpDraft();
    resetExtDraft();

    for (const n of [
      renErr,
      renReason,
      renRepeatNotice,
      renDueNotice,
      renReviewNotice,
      renForecastBox,
      renAutoBox,
      recPanel,
      dealErr,
      impPanel,
      impStatusNotice,
      extPanel,
    ]) {
      setHidden(n, true);
    }
    setAttr(recOpenBtn, 'aria-expanded', 'false');
    setAttr(extOpenBtn, 'aria-expanded', 'false');
    setHidden(renEmpty, false);
    setHidden(dealEmpty, false);
    setHidden(renList, true);
    setHidden(dealList, true);
    setHidden(root, true);
    syncBusy();
    overlap.clear();
  }

  function setBusy(flag) {
    parentBusy = Boolean(flag);
    syncBusy();
    overlap.setBusy(flag);
  }

  return { root, update, clear, setBusy };
}

function makeOverlap({ doc, request, root, recOpenBtn, isFocusAllowed, getActiveEl, findDocPath, getStartTop, getGen }) {
  const box = Object.assign(doc.createElement('div'), { className: 'rev-biz-overlap', hidden: true }), rows = new Map();
  const title = Object.assign(doc.createElement('h4'), { className: 'rev-biz-item-title', textContent: '같은 금액의 예정 지출과 고정비 비교' });
  const listBox = Object.assign(doc.createElement('div'), { className: 'rev-biz-sublist' });
  const hideBox = (flag) => { box.hidden = flag; if (flag) box.setAttribute?.('hidden', ''); else box.removeAttribute?.('hidden'); };
  hideBox(true);
  let busy = false, inflight = false, mounted = false; if (root) root.append ? root.append(box) : root.appendChild(box);
  const syncBusy = () => { for (const r of rows.values()) for (const b of r.btns) b.disabled = busy || inflight; };
  const setKids = (el, ...ns) => el.replaceChildren ? el.replaceChildren(...ns) : (el.textContent = '', ns.forEach((n) => (el.append ? el.append(n) : el.appendChild(n))));
  const mkBtn = (text, fn) => {
    const b = Object.assign(doc.createElement('button'), { type: 'button', className: 'rev-btn', disabled: busy || inflight, textContent: text });
    b.addEventListener('click', () => { if (!busy && !inflight) fn(); }); return b;
  };
  const describe = (o) => {
    const n = Number(o.amount), money = (o.currency ? `${o.currency} ` : '') + (o.amount !== '' && o.amount != null && Number.isFinite(n) ? n.toLocaleString('ko-KR') : String(o.amount ?? ''));
    return `${o.date ? `${o.date} 예정으로 등록된 ` : '등록된 '}${o.id != null && o.id !== '' ? `직접 일정번호 ${o.id}의 ` : '직접 '}지출(${money})이 고정비 ${Array.isArray(o.label) ? o.label.join(', ') : String(o.label ?? '')} 항목과 같은 금액입니다. 중복이면 직접 일정을 취소합니다. 별도 지출이면 모두 예정 지출에 포함합니다.`;
  };
  let clearSeq = 0, reqSeq = 0;
  const submit = (token, btn) => {
    if (busy || inflight) return;
    const row = rows.get(token), myClear = clearSeq, myReq = ++reqSeq, myGen = typeof getGen === 'function' ? getGen() : undefined;
    const wasInDoc = Boolean(typeof findDocPath === 'function' && findDocPath()), startTop = typeof getStartTop === 'function' ? getStartTop() : null;
    const allow = (el, reqFn) => (typeof isFocusAllowed === 'function' ? isFocusAllowed(el, reqFn, wasInDoc, startTop) : Boolean(el && (!reqFn || typeof el.focus === 'function') && !el.disabled && !el.hidden && el.isConnected !== false));
    const prevFocus = btn && (typeof getActiveEl === 'function' ? getActiveEl() === btn : false) ? btn : null;
    const shouldRestore = Boolean(prevFocus && allow(prevFocus, false));
    const win = doc?.defaultView, isDocInactive = () => { try { return typeof doc?.hasFocus === 'function' && !doc.hasFocus(); } catch { return false; } };
    let winBlurred = isDocInactive(), cleaned = false;
    const onWinBlur = () => { winBlurred = true; };
    if (typeof win?.addEventListener === 'function') { try { win.addEventListener('blur', onWinBlur); } catch {} }
    const done = () => {
      if (!cleaned) { cleaned = true; if (typeof win?.removeEventListener === 'function') { try { win.removeEventListener('blur', onWinBlur); } catch {} } }
      if (myReq === reqSeq && myClear === clearSeq) { inflight = false; syncBusy(); }
    };
    const restore = (list) => {
      if (!shouldRestore || winBlurred || isDocInactive() || myClear !== clearSeq || (typeof getGen === 'function' && myGen !== getGen()) || busy || inflight) return;
      const cur = typeof getActiveEl === 'function' ? getActiveEl() : null;
      if (cur && cur !== prevFocus && cur !== doc?.body && cur !== doc?.documentElement) return;
      for (const t of list) {
        if (allow(t, true)) {
          try { t.focus({ preventScroll: true }); } catch { try { t.focus(); } catch {} }
          try { t.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } catch {}
          return;
        }
      }
    };
    const nextBtns = () => { const out = []; for (const r of rows.values()) if (r !== row) out.push(...r.btns); if (recOpenBtn) out.push(recOpenBtn); return out; };
    row?.setErr(''); inflight = true; syncBusy();
    const fmtErr = (x) => {
      let s = '';
      if (typeof resolveError === 'function') { try { s = String(resolveError(x, 'separatePlan') || '').trim(); } catch (_) { s = ''; } }
      if (!s) s = String(typeof x === 'string' ? x : (x?.message || x?.error?.message || (typeof x?.error === 'string' ? x.error : '') || (typeof x?.reason === 'string' ? x.reason : '')) || '').trim();
      if (!s) return '별도 지출 확인을 저장하지 못했습니다. 최신 예정 지출 내역을 다시 확인해 주세요.';
      return s.includes('다시 확인') ? s : `${/[.?!]$/.test(s) ? s : `${s}.`} 최신 예정 지출 내역을 다시 확인해 주세요.`;
    };
    const fail = (e) => {
      done();
      if (myClear === clearSeq && (typeof getGen !== 'function' || myGen === getGen())) rows.get(token)?.setErr(fmtErr(e));
      if (rows.get(token) === row && row?.btns.includes(prevFocus)) restore([prevFocus]);
    };
    const ok = (res) => {
      if (res === false || (res && (res.ok === false || (!res.ok && (res.error || res.message || res.reason))))) return fail(res);
      done();
      restore(rows.get(token) !== row ? nextBtns() : (row?.btns.includes(prevFocus) ? [prevFocus] : []));
    };
    try { const p = request('separatePlan', { token, confirmed: true }); p && typeof p.then === 'function' ? p.then(ok, fail) : ok(p); } catch (e) { fail(e); }
  };
  const makeRow = (o) => {
    const el = Object.assign(doc.createElement('div'), { className: 'rev-flow-note is-warn' });
    const msg = doc.createElement('p'), err = doc.createElement('p'), act = doc.createElement('div');
    let errOn = false;
    const setErr = (t) => {
      err.textContent = t; err.hidden = !t;
      if (t && !errOn) { errOn = true; el.insertBefore ? el.insertBefore(err, act) : el.append(err); }
      else if (!t && errOn) { errOn = false; err.remove ? err.remove() : el.removeChild && el.removeChild(err); }
    };
    const row = { el, msg, setErr, btns: [], item: o };
    const showAsk = (focus) => {
      setErr('');
      row.btns = [mkBtn('별도 지출로 포함', () => showConfirm(true))];
      setKids(act, row.btns[0]); if (focus) row.btns[0].focus?.();
    };
    const showConfirm = (focus) => {
      const note = Object.assign(doc.createElement('div'), { className: 'rev-flow-note' });
      const btns = Object.assign(doc.createElement('div'), { className: 'rev-biz-actions' });
      const ok = mkBtn('별개의 지출임을 확인', () => submit(row.item.token, ok)), no = mkBtn('취소', () => showAsk(true));
      btns.append ? btns.append(ok, no) : (btns.appendChild(ok), btns.appendChild(no));
      const promptEl = Object.assign(doc.createElement('p'), { textContent: '고정비와 중복이 아닌 별개의 지출이 맞는지 확인해 주세요.' });
      note.append ? note.append(promptEl, btns) : (note.appendChild(promptEl), note.appendChild(btns));
      row.btns = [ok, no]; setKids(act, note); if (focus) ok.focus?.();
    };
    showAsk(false); el.append ? el.append(msg, act) : (el.appendChild(msg), el.appendChild(act)); return row;
  };
  const empty = () => { rows.clear(); setKids(listBox); setKids(box); mounted = false; hideBox(true); };
  const clear = () => { clearSeq += 1; inflight = false; empty(); };
  const update = (res) => {
    const raw = res?.business?.renewals?.overlaps, seen = new Set();
    const list = (Array.isArray(raw) ? raw : []).filter((o) => o?.token && !seen.has(o.token) && seen.add(o.token));
    if (!list.length) return empty();
    if (!mounted) { setKids(box, title, listBox); mounted = true; }
    hideBox(false);
    for (const [tok, r] of rows) if (!seen.has(tok)) { r.el.remove ? r.el.remove() : listBox.removeChild(r.el); rows.delete(tok); }
    list.forEach((o, i) => {
      const r = rows.get(o.token) || makeRow(o), txt = describe(o);
      rows.delete(o.token); rows.set(o.token, r);
      r.item = o; if (r.msg.textContent !== txt) { r.msg.textContent = txt; r.setErr(''); }
      if (!listBox.children || listBox.children[i] !== r.el) listBox.insertBefore && listBox.children ? listBox.insertBefore(r.el, listBox.children[i] || null) : (listBox.append ? listBox.append(r.el) : listBox.appendChild(r.el));
    });
    syncBusy();
  };
  return { update, clear, setBusy(v) { busy = Boolean(v); syncBusy(); } };
}
