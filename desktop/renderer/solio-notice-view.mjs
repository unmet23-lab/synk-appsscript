import { createSolioNoticeBoard, prepKeyOf } from './solio-notice-board.mjs';

export const NOTICE_TEXT = Object.freeze({
  title: '공고 대조',
  open: '공고 대조 열기',
  close: '공고 대조 닫기',
  help: '정본의 업종과 상품을 공고 원문과 비교해 준비 서류를 줄 번호별로 정리합니다. 줄 처음이나 일반 글머리표, 번호 뒤에 업종, 업태, 상품, 제품, 제출서류, 구비서류 표제가 먼저 나오고 콜론이 있는 형식만 자동 구분하니 그 외는 직접 확인하세요.',
  placeholder: '업종: 소프트웨어 개발\n상품: 업무 자동화 프로그램\n제출서류: 사업자등록증, 사업계획서',
  label: '공고 원문 입력',
  limits: '한 번에 공고 한 건씩 최대 2만자, 300줄까지 붙여 넣을 수 있습니다.',
  compare: '공고 대조하기',
  busy: '공고 원문을 대조하는 중입니다.',
  clear: '비우기',
  copy: '준비 목록 복사',
  copied: '준비 목록을 텍스트로 복사했습니다.',
  copyFail: '준비 목록을 복사하지 못했습니다. 다시 시도해 주세요.',
  industry: '업종',
  products: '상품',
  unknown: '확인 필요',
  sameText: '글자 일치',
  differentText: '글자 다름',
  condition: '조건 항목',
  documents: '제출 서류',
  source: '원문 위치',
  missingCondition: '공고에서 업종과 상품 조건을 자동으로 구분하지 못했습니다. 원문의 업종과 상품 줄을 직접 확인하세요.',
  missingDocuments: '표제와 같은 줄에 적힌 제출서류를 자동으로 찾지 못했습니다. 공고 원문과 첨부 파일을 직접 확인하세요.',
  result: '대조 결과',
  checklist: '준비 목록',
  review: '이 도구는 글자 일치 여부만 비교합니다. 지원 자격 판정, 첨부 파일 열람은 지원하지 않으므로 공고 원문과 첨부 파일을 직접 확인해 주세요.',
  transient: '이 도구를 닫거나 다른 곳으로 이동하거나 앱을 종료하면 공고 원문, 결과, 체크가 즉시 사라집니다. 보관하려면 미리 복사해 두세요. 저장한 정본은 다시 사용할 수 있습니다.',
  noPlan: '정본이 없거나 업종과 상품 내용을 확인할 수 없어 대조할 수 없습니다. 정본에서 업종이나 상품을 적어 저장하거나 심사한 계획서를 가져와 주세요.',
  dirty: '사업계획서 정본에 저장하지 않은 변경 사항이 있습니다. 저장한 정본을 기준으로 대조하므로 최신 내용으로 비교하려면 먼저 정본을 저장해 주세요.',
  stale: '저장한 정본이나 공고 원문이 바뀌었습니다. 최신 내용에 맞게 다시 대조해 주세요.',
  invalid: '공고 원문이 최대 2만자 또는 300줄 제한을 넘었습니다. 공고 한 건의 내용만 줄여서 다시 붙여 넣어 주세요.',
  failed: '공고 대조를 완료하지 못했습니다. 정본을 새로 읽거나 공고 원문의 특수 제어문자를 제거한 뒤 다시 시도하세요.',
  counter: '{n}자, {m}줄',
  line: '{n}번째 줄',
  progress: '{total}개 중 {done}개 준비 완료',
  planValue: '저장한 정본',
  noticeValue: '공고 원문',
  unavailable: '대조할 수 없음',
  redo: '다시 대조하기',
  empty: '대조할 공고 원문을 붙여 넣어 주세요.',
  emptyField: '입력되지 않음',
});

const MAX_CHARS = 20000;
const MAX_LINES = 300;
const STAMP_RE = /^[0-9a-f]{32}$/;
const AUTH_FAIL = new Set(['UNAUTHENTICATED', 'SIGNED_OUT', 'AUTH_CHANGED', 'FORBIDDEN', 'NO_SESSION', 'SIGN_IN_REQUIRED']);

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const validStamp = v => typeof v === 'string' && STAMP_RE.test(v);
const knownText = v => typeof v === 'string' && v !== '' && !v.includes('[확인 필요]') && !v.includes('[가림]');
const isAuthFail = r => isObj(r) && r.ok === false && (r.authenticated === false || AUTH_FAIL.has(r.code));

function fmt(tpl, vars) {
  return String(tpl).replace(/\{(\w+)\}/g, (_, k) => (Object.hasOwn(vars, k) ? String(vars[k]) : ''));
}

function splitLines(text) {
  const s = typeof text === 'string' ? text : '';
  return s.length === 0 ? [] : s.split(/\r\n?|\n/);
}

function setAttr(node, key, val) {
  const s = String(val);
  node.setAttribute(key, s);
  if (key.startsWith('data-') && node.dataset) {
    const prop = key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    try { node.dataset[prop] = s; } catch { /* 읽기 전용 가짜 DOM 대비 */ }
  }
}

function setDisabled(node, off) {
  const v = Boolean(off);
  node.disabled = v;
  if (v) node.setAttribute('disabled', '');
  else if (typeof node.removeAttribute === 'function') node.removeAttribute('disabled');
}

function setChecked(node, on) {
  const v = Boolean(on);
  node.checked = v;
  if (v) node.setAttribute('checked', '');
  else if (typeof node.removeAttribute === 'function') node.removeAttribute('checked');
}

function setHidden(node, hide) {
  const v = Boolean(hide);
  node.hidden = v;
  if (v) node.setAttribute('hidden', '');
  else if (typeof node.removeAttribute === 'function') node.removeAttribute('hidden');
}

function replaceKids(parent, ...kids) {
  if (typeof parent.replaceChildren === 'function') {
    parent.replaceChildren(...kids);
    return;
  }
  while (parent.firstChild) parent.removeChild(parent.firstChild);
  for (const kid of kids) parent.appendChild(kid);
}

function el(doc, tag, attrs = {}, ...kids) {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    const s = v === true ? '' : String(v);
    if (k === 'class') node.className = s;
    else if (k === 'text') node.textContent = s;
    else if (k === 'id') { node.id = s; node.setAttribute('id', s); }
    else if (k === 'type') { try { node.type = s; } catch { /* 읽기 전용 대비 */ } node.setAttribute('type', s); }
    else if (k === 'for') { try { node.htmlFor = s; } catch { /* 읽기 전용 대비 */ } node.setAttribute('for', s); }
    else if (k === 'placeholder') { try { node.placeholder = s; } catch { /* 읽기 전용 대비 */ } node.setAttribute('placeholder', s); }
    else if (k === 'rows') { try { node.rows = Number(s); } catch { /* 읽기 전용 대비 */ } node.setAttribute('rows', s); }
    else setAttr(node, k, s);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false || kid === '') continue;
    node.appendChild(typeof kid === 'object' && (kid.nodeType || kid.tagName) ? kid : doc.createTextNode(String(kid)));
  }
  return node;
}

function sameComparisons(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i], y = b[i];
    if (!isObj(x) || !isObj(y) || x.line !== y.line || x.field !== y.field || x.status !== y.status) return false;
  }
  return true;
}

function samePreparation(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i], y = b[i];
    if (!isObj(x) || !isObj(y) || x.line !== y.line || x.kind !== y.kind) return false;
  }
  return true;
}

function lineAt(lines, lineNum) {
  return Number.isInteger(lineNum) && lineNum >= 1 && lineNum <= lines.length ? lines[lineNum - 1] : '';
}

function displayFieldValue(raw) {
  return typeof raw === 'string' && raw.trim() ? raw : NOTICE_TEXT.emptyField;
}

function formatClipboardText(target) {
  const total = target.preparation.length;
  const done = target.checked.size;
  const rows = [
    NOTICE_TEXT.title,
    NOTICE_TEXT.review,
    '',
    NOTICE_TEXT.checklist + ' (' + fmt(NOTICE_TEXT.progress, { total, done }) + ')',
  ];
  for (let i = 0; i < total; i += 1) {
    const prep = target.preparation[i];
    const mark = target.checked.has(i) ? '[x]' : '[ ]';
    const kindLabel = NOTICE_TEXT[prep.kind] || NOTICE_TEXT.source;
    if (prep.line != null) {
      rows.push('- ' + mark + ' ' + kindLabel + ' | ' + fmt(NOTICE_TEXT.line, { n: prep.line }) + ': ' + lineAt(target.lines, prep.line));
    } else {
      const fallback = prep.kind === 'condition' ? NOTICE_TEXT.missingCondition : NOTICE_TEXT.missingDocuments;
      rows.push('- ' + mark + ' ' + kindLabel + ': ' + fallback);
    }
  }
  return rows.join('\n');
}

export function createSolioNoticeView({
  doc = globalThis.document,
  clip = () => globalThis.navigator?.clipboard || null,
  compareNotice = null,
  noticeBoard = null,
  getCanonState = null,
  onAuthFail = null,
  onConflict = null,
} = {}) {
  let disposed = false;
  let open = false;
  let panelMounted = false;
  let text = '';
  let comparing = false;
  let copying = false;
  let reloading = false;
  let readFailed = false;
  let everCompared = false;
  let staleFlag = false;
  let lastError = '';
  let copyFeedback = '';
  let copyFeedbackTone = 'info';
  let reqSeq = 0;
  let resultSeq = 0;
  let activeResult = null;
  let renderedResultId = 0;
  let checkRefs = [];
  let progressEl = null;
  let imeComposing = false;
  let lastMember = null;
  let lastStamp = null;

  const root = el(doc, 'section', { class: 'sdz-notice', 'data-notice-tool': 'canon', 'data-notice-open': 'false', 'data-notice-state': 'closed' });
  const titleEl = el(doc, 'h3', { class: 'sdz-notice-title', 'data-notice': 'title', text: NOTICE_TEXT.title });
  const toggleBtn = el(doc, 'button', {
    type: 'button',
    class: 'sdz-btn sdz-notice-toggle',
    'data-notice-action': 'toggle',
    'data-k': 'notice:toggle',
    'aria-expanded': 'false',
    'aria-controls': 'sdz-notice-panel',
    text: NOTICE_TEXT.open,
  });
  const bar = el(doc, 'div', { class: 'sdz-notice-bar' }, titleEl, toggleBtn);

  const helpEl = el(doc, 'p', { class: 'sdz-notice-help', 'data-notice': 'help', text: NOTICE_TEXT.help });
  const transientEl = el(doc, 'p', { class: 'sdz-notice-transient', 'data-notice': 'transient', text: NOTICE_TEXT.transient });
  const introEl = el(doc, 'div', { class: 'sdz-notice-intro' }, helpEl, transientEl);

  const planIndustryEl = el(doc, 'dd', { class: 'sdz-notice-plan-val', 'data-notice': 'plan-industry', text: NOTICE_TEXT.emptyField });
  const planProductsEl = el(doc, 'dd', { class: 'sdz-notice-plan-val', 'data-notice': 'plan-products', text: NOTICE_TEXT.emptyField });
  const planBox = el(doc, 'div', { class: 'sdz-notice-plan', 'data-notice': 'plan' },
    el(doc, 'span', { class: 'sdz-notice-plan-head', text: NOTICE_TEXT.planValue }),
    el(doc, 'dl', { class: 'sdz-notice-plan-list' },
      el(doc, 'div', { class: 'sdz-notice-plan-item', 'data-notice-plan-field': 'industry' }, el(doc, 'dt', { text: NOTICE_TEXT.industry }), planIndustryEl),
      el(doc, 'div', { class: 'sdz-notice-plan-item', 'data-notice-plan-field': 'products' }, el(doc, 'dt', { text: NOTICE_TEXT.products }), planProductsEl)));

  const labelEl = el(doc, 'label', { class: 'sdz-label sdz-notice-label', for: 'sdz-notice-input', 'data-notice': 'label', text: NOTICE_TEXT.label });
  const counterEl = el(doc, 'span', { class: 'sdz-notice-counter', 'data-notice': 'counter', 'data-over': 'false', 'aria-live': 'polite', text: fmt(NOTICE_TEXT.counter, { n: 0, m: 0 }) });
  const labelRow = el(doc, 'div', { class: 'sdz-notice-label-row' }, labelEl, counterEl);
  const limitsEl = el(doc, 'p', { id: 'sdz-notice-limits', class: 'sdz-notice-limits', 'data-notice': 'limits', text: NOTICE_TEXT.limits });
  const textareaEl = el(doc, 'textarea', {
    id: 'sdz-notice-input',
    class: 'sdz-input sdz-notice-textarea',
    rows: '7',
    placeholder: NOTICE_TEXT.placeholder,
    'aria-describedby': 'sdz-notice-limits',
    'data-notice': 'input',
    'data-k': 'notice:input',
  });
  const editorEl = el(doc, 'div', { class: 'sdz-notice-editor' }, labelRow, limitsEl, textareaEl);

  const compareBtn = el(doc, 'button', { type: 'button', class: 'sdz-btn sdz-notice-submit', 'data-notice-action': 'compare', 'data-k': 'notice:compare', text: NOTICE_TEXT.compare });
  const clearBtn = el(doc, 'button', { type: 'button', class: 'sdz-btn sdz-notice-clear', 'data-notice-action': 'clear', 'data-k': 'notice:clear', text: NOTICE_TEXT.clear });
  const copyBtn = el(doc, 'button', { type: 'button', class: 'sdz-btn sdz-notice-copy', 'data-notice-action': 'copy', 'data-k': 'notice:copy', text: NOTICE_TEXT.copy });
  const actionsEl = el(doc, 'div', { class: 'sdz-notice-actions' }, compareBtn, clearBtn, copyBtn);

  const statusEl = el(doc, 'p', { class: 'sdz-notice-status', 'data-notice': 'status', 'data-tone': 'info', role: 'status', 'aria-live': 'polite' });
  setHidden(statusEl, true);
  const resultHost = el(doc, 'div', { class: 'sdz-notice-output', 'data-notice': 'output' });
  setHidden(resultHost, true);

  const board = typeof noticeBoard === 'function'
    ? createSolioNoticeBoard({
      doc,
      noticeBoard,
      getPlanState: () => readPlanState(),
      getEditorState: () => ({ open, text, comparing, copying, activeResult }),
      onLoadEntry: entry => loadNoticeEntry(entry),
      onSyncView: () => sync(),
      onAuthFail: res => {
        open = false;
        clearMemory();
        sync();
        if (typeof onAuthFail === 'function') onAuthFail(res);
      },
      onConflict,
    })
    : null;
  if (board) transientEl.textContent = board.transientText;

  const panel = board
    ? el(doc, 'div', { id: 'sdz-notice-panel', class: 'sdz-notice-panel', 'data-notice': 'panel' }, introEl, planBox, board.topRoot, editorEl, actionsEl, statusEl, resultHost, board.saveRoot)
    : el(doc, 'div', { id: 'sdz-notice-panel', class: 'sdz-notice-panel', 'data-notice': 'panel' }, introEl, planBox, editorEl, actionsEl, statusEl, resultHost);
  replaceKids(root, bar);

  function readPlanState() {
    const raw = typeof getCanonState === 'function' ? (getCanonState() || {}) : {};
    const snap = isObj(raw.snap) ? raw.snap : null;
    const snapLoaded = snap !== null;
    const snapFailed = readFailed || Boolean(raw.readFailed) || (snapLoaded && snap.ok === false);
    const rawCanon = !snapFailed && isObj(snap?.canon) ? snap.canon : null;
    const version = Number.isInteger(rawCanon?.version) && rawCanon.version >= 0 ? rawCanon.version : null;
    const industry = typeof rawCanon?.identity?.industry === 'string' ? rawCanon.identity.industry : '';
    const products = typeof rawCanon?.essence?.products === 'string' ? rawCanon.essence.products : '';
    const stampCandidate = !snapFailed
      ? (typeof snap?.sessionStamp === 'string' && snap.sessionStamp
        ? snap.sessionStamp
        : (typeof raw.sessionStamp === 'string' ? raw.sessionStamp : ''))
      : '';
    const sessionStamp = validStamp(stampCandidate) ? stampCandidate : null;
    const hasPlan = Boolean(!snapFailed && rawCanon && version !== null && (knownText(industry.trim()) || knownText(products.trim())));
    const canCall = typeof compareNotice === 'function' && raw.available !== false;
    return {
      available: canCall,
      active: raw.active !== false,
      member: typeof raw.member === 'string' && raw.member ? raw.member : null,
      snapLoaded,
      snapFailed,
      reloading: reloading || Boolean(raw.reloading),
      dirty: Boolean(raw.dirty),
      busy: Boolean(raw.busy),
      conflict: Boolean(raw.conflict),
      sessionStamp,
      version,
      industry,
      products,
      hasPlan,
    };
  }

  function restoreFocusIfLost(btnNode) {
    const active = doc?.activeElement;
    if (!active || active === doc?.body) {
      try { btnNode.focus({ preventScroll: true }); } catch { /* 초점 미지원 대비 */ }
    }
  }

  function clearRenderedResult() {
    if (renderedResultId !== 0 || resultHost.firstChild) {
      replaceKids(resultHost);
      renderedResultId = 0;
      checkRefs = [];
      progressEl = null;
    }
    setHidden(resultHost, true);
  }

  function dropResult(markStale) {
    if (markStale && (activeResult || everCompared)) staleFlag = true;
    activeResult = null;
    copyFeedback = '';
  }

  function clearMemory() {
    reqSeq += 1;
    comparing = false;
    copying = false;
    text = '';
    if (textareaEl.value !== '') textareaEl.value = '';
    activeResult = null;
    everCompared = false;
    staleFlag = false;
    lastError = '';
    copyFeedback = '';
    copyFeedbackTone = 'info';
    clearRenderedResult();
  }

  function renderChecklistProgress() {
    if (!activeResult || !progressEl) return;
    const total = activeResult.preparation.length;
    const done = activeResult.checked.size;
    const lockCb = copying || Boolean(board?.isCheckLocked(activeResult));
    progressEl.textContent = fmt(NOTICE_TEXT.progress, { total, done });
    for (let i = 0; i < checkRefs.length; i += 1) {
      const ref = checkRefs[i];
      const on = activeResult.checked.has(i);
      if (ref.cb.checked !== on) setChecked(ref.cb, on);
      setDisabled(ref.cb, lockCb);
      setAttr(ref.li, 'data-checked', on ? 'true' : 'false');
    }
  }

  function mountResultDom(res) {
    const reviewEl = el(doc, 'p', { class: 'sdz-notice-review', 'data-notice': 'review', text: NOTICE_TEXT.review });
    const compHead = el(doc, 'div', { class: 'sdz-notice-sec-head' }, el(doc, 'h4', { class: 'sdz-notice-sec-title', text: NOTICE_TEXT.result }));
    let compBody;
    if (!res.comparisons.length) {
      compBody = el(doc, 'p', { class: 'sdz-notice-empty', 'data-notice': 'missing-condition', text: NOTICE_TEXT.missingCondition });
    } else {
      compBody = el(doc, 'ul', { class: 'sdz-notice-comparisons', 'data-notice': 'comparisons' },
        res.comparisons.map(comp => {
          const fieldLabel = comp.field === 'industry' ? NOTICE_TEXT.industry : NOTICE_TEXT.products;
          const statusLabel = NOTICE_TEXT[comp.status] || NOTICE_TEXT.unknown;
          const planVal = displayFieldValue(comp.field === 'industry' ? res.industry : res.products);
          const noticeVal = lineAt(res.lines, comp.line);
          return el(doc, 'li', {
            class: 'sdz-notice-comp',
            'data-notice': 'comparison',
            'data-field-kind': comp.field,
            'data-status': comp.status,
            'data-line': String(comp.line),
          },
          el(doc, 'div', { class: 'sdz-notice-comp-head' },
            el(doc, 'strong', { class: 'sdz-notice-comp-field', text: fieldLabel }),
            el(doc, 'span', { class: 'sdz-notice-comp-status', 'data-status': comp.status, text: statusLabel }),
            el(doc, 'span', { class: 'sdz-notice-comp-line', text: fmt(NOTICE_TEXT.line, { n: comp.line }) })),
          el(doc, 'dl', { class: 'sdz-notice-pair' },
            el(doc, 'div', { class: 'sdz-notice-cell' }, el(doc, 'dt', { text: NOTICE_TEXT.planValue }), el(doc, 'dd', { 'data-notice': 'comp-plan', text: planVal })),
            el(doc, 'div', { class: 'sdz-notice-cell' }, el(doc, 'dt', { text: NOTICE_TEXT.noticeValue }), el(doc, 'dd', { 'data-notice': 'comp-notice', text: noticeVal }))));
        }));
    }
    const resultSec = el(doc, 'section', { class: 'sdz-notice-section', 'data-notice': 'result-section' }, compHead, compBody);

    progressEl = el(doc, 'span', { class: 'sdz-notice-progress', 'data-notice': 'progress', 'aria-live': 'polite' });
    const checkHead = el(doc, 'div', { class: 'sdz-notice-sec-head' },
      el(doc, 'h4', { class: 'sdz-notice-sec-title', text: NOTICE_TEXT.checklist }),
      progressEl);
    checkRefs = [];
    const items = res.preparation.map((prep, idx) => {
      const cbId = 'sdz-notice-cb-' + idx;
      const cb = el(doc, 'input', {
        type: 'checkbox',
        id: cbId,
        class: 'sdz-notice-checkbox',
        'data-notice': 'checkbox',
        'data-idx': String(idx),
        'data-k': 'notice:cb:' + idx,
      });
      const isOn = res.checked.has(idx);
      setChecked(cb, isOn);
      const kindLabel = NOTICE_TEXT[prep.kind] || NOTICE_TEXT.source;
      const bodyText = prep.line != null
        ? lineAt(res.lines, prep.line)
        : (prep.kind === 'condition' ? NOTICE_TEXT.missingCondition : NOTICE_TEXT.missingDocuments);
      const meta = el(doc, 'span', { class: 'sdz-notice-item-meta' },
        el(doc, 'span', { class: 'sdz-notice-kind', 'data-kind': prep.kind, text: kindLabel }),
        prep.line != null ? el(doc, 'span', { class: 'sdz-notice-line', text: fmt(NOTICE_TEXT.line, { n: prep.line }) }) : null);
      const lbl = el(doc, 'label', { class: 'sdz-notice-check-label', for: cbId },
        cb,
        meta,
        el(doc, 'span', { class: 'sdz-notice-item-text', 'data-notice': 'prep-text', text: bodyText }));
      const li = el(doc, 'li', {
        class: 'sdz-notice-item',
        'data-notice': 'prep-item',
        'data-kind': prep.kind,
        'data-line': prep.line != null ? String(prep.line) : 'missing',
        'data-checked': isOn ? 'true' : 'false',
      }, lbl);
      cb.addEventListener('change', () => {
        if (disposed) return;
        if (!open || activeResult !== res || copying || cb.disabled || board?.isCheckLocked(res)) {
          setChecked(cb, res.checked.has(idx));
          return;
        }
        const prevChecked = new Set(res.checked);
        if (cb.checked) res.checked.add(idx);
        else res.checked.delete(idx);
        copyFeedback = '';
        copyFeedbackTone = 'info';
        renderChecklistProgress();
        syncStatusOnly();
        if (board) board.onCheckChanged(res, prevChecked);
      });
      checkRefs.push({ cb, li });
      return li;
    });
    const checkList = el(doc, 'ul', { class: 'sdz-notice-checklist', 'data-notice': 'checklist' }, items);
    const checkSec = el(doc, 'section', { class: 'sdz-notice-section', 'data-notice': 'checklist-section' }, checkHead, checkList);
    replaceKids(resultHost, reviewEl, resultSec, checkSec);
    renderedResultId = res.id;
    setHidden(resultHost, false);
    renderChecklistProgress();
  }

  function applyStatus(msg, tone) {
    if (!msg) {
      if (statusEl.textContent !== '') statusEl.textContent = '';
      setHidden(statusEl, true);
      return;
    }
    if (statusEl.textContent !== msg) statusEl.textContent = msg;
    setAttr(statusEl, 'data-tone', tone);
    setAttr(statusEl, 'role', tone === 'info' ? 'status' : 'alert');
    setHidden(statusEl, false);
  }

  function syncStatusOnly() {
    if (!open) return;
    if (activeResult && !comparing && !copying) {
      applyStatus(copyFeedback, copyFeedbackTone);
    }
  }

  function sync() {
    if (disposed) return;
    const st = readPlanState();

    if (st.member) {
      if (lastMember && lastMember !== st.member) {
        lastMember = st.member;
        lastStamp = st.sessionStamp;
        open = false;
        clearMemory();
        if (board) board.reset();
      } else {
        lastMember = st.member;
      }
    }
    if (st.sessionStamp) {
      if (lastStamp && lastStamp !== st.sessionStamp) {
        lastStamp = st.sessionStamp;
        open = false;
        clearMemory();
        if (board) board.reset();
      } else {
        lastStamp = st.sessionStamp;
      }
    } else if ((st.snapFailed || (st.snapLoaded && !st.reloading)) && (text || activeResult || lastStamp)) {
      lastStamp = null;
      clearMemory();
      if (board) board.reset();
    }

    const boardLocked = Boolean(board?.isActionLocked());
    const disableInput = boardLocked || st.snapFailed || (st.snapLoaded && !st.reloading && !st.sessionStamp);
    setDisabled(textareaEl, disableInput);

    setAttr(root, 'data-notice-open', open ? 'true' : 'false');
    toggleBtn.textContent = open ? NOTICE_TEXT.close : NOTICE_TEXT.open;
    setAttr(toggleBtn, 'aria-expanded', open ? 'true' : 'false');

    if (!open) {
      setAttr(root, 'data-notice-state', 'closed');
      if (panelMounted) {
        if (typeof root.removeChild === 'function') {
          try { root.removeChild(panel); } catch { replaceKids(root, bar); }
        } else {
          replaceKids(root, bar);
        }
        panelMounted = false;
      }
      return;
    }

    if (!panelMounted) {
      if (!root.firstChild) replaceKids(root, bar);
      if (typeof root.appendChild === 'function') root.appendChild(panel);
      else replaceKids(root, bar, panel);
      panelMounted = true;
    }

    planIndustryEl.textContent = displayFieldValue(st.industry);
    planProductsEl.textContent = displayFieldValue(st.products);
    if (!imeComposing && textareaEl.value !== text) textareaEl.value = text;

    const lines = splitLines(text);
    const charCount = text.length;
    const lineCount = lines.length;
    const overLimit = charCount > MAX_CHARS || lineCount > MAX_LINES;
    counterEl.textContent = fmt(NOTICE_TEXT.counter, { n: charCount, m: lineCount });
    setAttr(counterEl, 'data-over', overLimit ? 'true' : 'false');

    if (activeResult) {
      if (!st.available || st.snapFailed || !st.sessionStamp ||
          (activeResult.member && st.member && st.member !== activeResult.member) ||
          st.sessionStamp !== activeResult.sessionStamp) {
        dropResult(false);
      } else if (st.dirty || st.conflict || st.reloading || !st.hasPlan) {
        dropResult(st.conflict || st.reloading || st.dirty);
      } else if (st.version !== activeResult.expectedVersion ||
          st.industry !== activeResult.industry ||
          st.products !== activeResult.products ||
          text !== activeResult.text ||
          overLimit) {
        dropResult(true);
      }
    }

    const compareLabel = (activeResult || staleFlag || everCompared) ? NOTICE_TEXT.redo : NOTICE_TEXT.compare;
    if (compareBtn.textContent !== compareLabel) compareBtn.textContent = compareLabel;

    let stateName = 'ready';
    let statusMsg = '';
    let statusTone = 'info';
    let disableCompare = false;
    let disableCopy = true;
    const disableClear = !text && !activeResult && !lastError && !staleFlag && !comparing;

    if (!st.available) {
      stateName = 'unavailable';
      statusMsg = NOTICE_TEXT.unavailable;
      statusTone = 'error';
      disableCompare = true;
    } else if (comparing || copying) {
      stateName = 'busy';
      statusMsg = NOTICE_TEXT.busy;
      statusTone = 'info';
      disableCompare = true;
    } else if (st.snapFailed || (st.snapLoaded && !st.sessionStamp)) {
      stateName = 'failed';
      statusMsg = NOTICE_TEXT.failed;
      statusTone = 'error';
      disableCompare = true;
    } else if (st.conflict || st.reloading) {
      stateName = 'stale';
      statusMsg = NOTICE_TEXT.stale;
      statusTone = 'warn';
      disableCompare = true;
    } else if (st.busy) {
      stateName = st.dirty ? 'dirty' : 'busy';
      statusMsg = st.dirty ? NOTICE_TEXT.dirty : '';
      statusTone = 'warn';
      disableCompare = true;
    } else if (st.dirty) {
      stateName = 'dirty';
      statusMsg = NOTICE_TEXT.dirty;
      statusTone = 'warn';
      disableCompare = true;
    } else if (!st.hasPlan) {
      stateName = 'no-plan';
      statusMsg = NOTICE_TEXT.noPlan;
      statusTone = 'warn';
      disableCompare = true;
    } else if (overLimit) {
      stateName = 'invalid';
      statusMsg = NOTICE_TEXT.invalid;
      statusTone = 'error';
      disableCompare = true;
    } else if (lastError) {
      stateName = lastError === 'noPlan' ? 'no-plan' : lastError;
      statusMsg = NOTICE_TEXT[lastError] || NOTICE_TEXT.failed;
      statusTone = lastError === 'empty' ? 'info' : 'error';
      disableCompare = !text.trim();
    } else if (!text.trim()) {
      stateName = staleFlag ? 'stale' : 'empty';
      statusMsg = staleFlag ? NOTICE_TEXT.stale : NOTICE_TEXT.empty;
      statusTone = staleFlag ? 'warn' : 'info';
      disableCompare = true;
    } else if (activeResult) {
      stateName = 'done';
      statusMsg = copyFeedback;
      statusTone = copyFeedbackTone;
      disableCompare = false;
      disableCopy = false;
    } else if (staleFlag) {
      stateName = 'stale';
      statusMsg = NOTICE_TEXT.stale;
      statusTone = 'warn';
      disableCompare = false;
    }

    setAttr(root, 'data-notice-state', stateName);
    setDisabled(compareBtn, disableCompare || boardLocked);
    setDisabled(copyBtn, disableCopy || boardLocked);
    setDisabled(clearBtn, disableClear || boardLocked);
    applyStatus(statusMsg, statusTone);

    if (activeResult) {
      if (renderedResultId !== activeResult.id) mountResultDom(activeResult);
      else renderChecklistProgress();
    } else {
      clearRenderedResult();
    }
    if (open && board) board.sync();
  }

  async function runCompare({ initialCheckedKeys = null } = {}) {
    if (disposed || !open || comparing || copying || board?.isActionLocked()) return;
    const st = readPlanState();
    if (!st.active || !st.available) { sync(); return; }
    if (st.snapFailed || !st.sessionStamp) {
      if (st.snapLoaded && !st.sessionStamp) clearMemory();
      lastError = 'failed';
      sync();
      return;
    }
    if (st.conflict || st.reloading) { lastError = 'stale'; sync(); return; }
    if (st.busy || st.dirty) { dropResult(st.dirty); sync(); return; }
    if (!st.hasPlan) { dropResult(false); lastError = 'noPlan'; sync(); return; }

    const reqText = text;
    const reqLines = splitLines(reqText);
    if (reqText.length > MAX_CHARS || reqLines.length > MAX_LINES) {
      dropResult(false);
      lastError = 'invalid';
      sync();
      return;
    }
    if (!reqText.trim()) {
      dropResult(false);
      lastError = 'empty';
      sync();
      return;
    }

    const mySeq = ++reqSeq;
    const reqVersion = st.version;
    const reqStamp = st.sessionStamp;
    const reqMember = st.member;
    const reqIndustry = st.industry;
    const reqProducts = st.products;

    comparing = true;
    copying = false;
    lastError = '';
    copyFeedback = '';
    dropResult(false);
    sync();

    let res;
    try {
      res = await compareNotice({ text: reqText, expectedVersion: reqVersion, sessionStamp: reqStamp });
    } catch {
      res = { ok: false, code: 'FAILED' };
    }

    if (disposed || !open || mySeq !== reqSeq) return;
    comparing = false;

    if (isAuthFail(res)) {
      open = false;
      clearMemory();
      if (board) board.reset();
      sync();
      if (typeof onAuthFail === 'function') onAuthFail(res);
      return;
    }

    const after = readPlanState();
    if (!after.active) { open = false; clearMemory(); if (board) board.onClose(); sync(); return; }
    if (!after.sessionStamp || (reqMember && after.member && after.member !== reqMember) || after.sessionStamp !== reqStamp) {
      if (!after.sessionStamp) clearMemory();
      else { open = false; clearMemory(); }
      if (board) board.reset();
      lastError = 'failed';
      sync();
      return;
    }
    if (after.snapFailed) {
      dropResult(false);
      lastError = 'failed';
      sync();
      return;
    }
    if (after.dirty || after.busy || after.conflict || after.reloading || !after.hasPlan ||
        after.version !== reqVersion || after.industry !== reqIndustry || after.products !== reqProducts ||
        text !== reqText) {
      dropResult(true);
      if (after.version !== reqVersion || text !== reqText) staleFlag = true;
      sync();
      return;
    }

    if (!isObj(res) || res.ok !== true) {
      const code = isObj(res) ? res.code : 'FAILED';
      if (code === 'VERSION_CONFLICT') {
        dropResult(true);
        staleFlag = true;
        lastError = 'stale';
        sync();
        if (typeof onConflict === 'function') onConflict();
        return;
      }
      if (code === 'NO_PLAN') {
        dropResult(false);
        lastError = 'noPlan';
        sync();
        return;
      }
      if (code === 'VALUE') {
        dropResult(false);
        lastError = (reqText.length > MAX_CHARS || reqLines.length > MAX_LINES) ? 'invalid' : (!reqText.trim() ? 'empty' : 'failed');
        sync();
        return;
      }
      dropResult(false);
      lastError = 'failed';
      sync();
      restoreFocusIfLost(compareBtn);
      return;
    }

    if (!validStamp(res.sessionStamp) || res.sessionStamp !== reqStamp) {
      open = false;
      clearMemory();
      if (board) board.reset();
      sync();
      if (typeof onAuthFail === 'function') onAuthFail({ ok: false, code: 'AUTH_CHANGED' });
      return;
    }
    if (res.expectedVersion !== reqVersion) {
      dropResult(true);
      staleFlag = true;
      lastError = 'stale';
      sync();
      if (typeof onConflict === 'function') onConflict();
      return;
    }
    if (!Array.isArray(res.comparisons) || !Array.isArray(res.preparation)) {
      dropResult(false);
      lastError = 'failed';
      sync();
      return;
    }

    const prepList = res.preparation.map(p => ({ line: p.line, kind: p.kind }));
    const restoredChecked = new Set();
    const boardKeys = board ? board.initialCheckedKeysFor(reqText) : null;
    const seedKeys = Array.isArray(boardKeys)
      ? boardKeys
      : (Array.isArray(initialCheckedKeys) ? initialCheckedKeys : null);
    if (Array.isArray(seedKeys) && seedKeys.length > 0) {
      const keySet = new Set(seedKeys);
      for (let i = 0; i < prepList.length; i += 1) {
        if (keySet.has(prepKeyOf(prepList[i]))) restoredChecked.add(i);
      }
    }

    activeResult = {
      id: ++resultSeq,
      member: reqMember,
      sessionStamp: reqStamp,
      expectedVersion: reqVersion,
      industry: reqIndustry,
      products: reqProducts,
      text: reqText,
      lines: reqLines,
      comparisons: res.comparisons.map(c => ({ line: c.line, field: c.field, status: c.status })),
      preparation: prepList,
      checked: restoredChecked,
    };
    if (board) board.onCompared(activeResult);
    everCompared = true;
    staleFlag = false;
    lastError = '';
    copyFeedback = '';
    sync();
    restoreFocusIfLost(compareBtn);
  }

  async function loadNoticeEntry({ text: nextText = '', checkedKeys = null, autoCompare = true } = {}) {
    if (disposed || !open) return;
    if (comparing || copying) {
      reqSeq += 1;
      comparing = false;
      copying = false;
    }
    text = typeof nextText === 'string' ? nextText : '';
    if (!imeComposing && textareaEl.value !== text) textareaEl.value = text;
    activeResult = null;
    staleFlag = false;
    lastError = '';
    copyFeedback = '';
    copyFeedbackTone = 'info';
    clearRenderedResult();
    sync();
    if (!autoCompare || !text.trim()) return;
    const st = readPlanState();
    if (!st.active || !st.available || st.snapFailed || !st.sessionStamp || st.conflict || st.reloading || st.busy || st.dirty || !st.hasPlan) {
      return;
    }
    const lines = splitLines(text);
    if (text.length > MAX_CHARS || lines.length > MAX_LINES) return;
    await runCompare({ initialCheckedKeys: checkedKeys });
  }

  async function runCopy() {
    if (disposed || !open || comparing || copying || board?.isActionLocked() || !activeResult) return;
    const target = activeResult;
    const st = readPlanState();
    if (!st.active || !st.available) { sync(); return; }
    if (!st.sessionStamp || (target.member && st.member && st.member !== target.member) || st.sessionStamp !== target.sessionStamp) {
      if (!st.sessionStamp) clearMemory();
      else { open = false; clearMemory(); }
      sync();
      return;
    }
    if (st.snapFailed) { dropResult(false); lastError = 'failed'; sync(); return; }
    if (st.dirty || st.busy || st.conflict || st.reloading || !st.hasPlan ||
        st.version !== target.expectedVersion || st.industry !== target.industry || st.products !== target.products ||
        text !== target.text) {
      dropResult(true);
      sync();
      return;
    }

    const mySeq = ++reqSeq;
    copying = true;
    copyFeedback = '';
    sync();

    try {
      let verify;
      try {
        verify = await compareNotice({
          text: target.text,
          expectedVersion: target.expectedVersion,
          sessionStamp: target.sessionStamp,
        });
      } catch {
        verify = { ok: false, code: 'FAILED' };
      }

      if (disposed || !open || mySeq !== reqSeq) return;

      if (isAuthFail(verify)) {
        copying = false;
        open = false;
        clearMemory();
        if (board) board.reset();
        sync();
        if (typeof onAuthFail === 'function') onAuthFail(verify);
        return;
      }

      const after = readPlanState();
      if (!after.active) { copying = false; open = false; clearMemory(); if (board) board.onClose(); sync(); return; }
      if (!after.sessionStamp || (target.member && after.member && after.member !== target.member) || after.sessionStamp !== target.sessionStamp) {
        copying = false;
        if (!after.sessionStamp) clearMemory();
        else { open = false; clearMemory(); }
        if (board) board.reset();
        sync();
        return;
      }
      if (after.snapFailed) {
        copying = false;
        dropResult(false);
        lastError = 'failed';
        sync();
        return;
      }
      if (activeResult !== target || after.dirty || after.busy || after.conflict || after.reloading || !after.hasPlan ||
          after.version !== target.expectedVersion || after.industry !== target.industry || after.products !== target.products ||
          text !== target.text) {
        copying = false;
        dropResult(true);
        sync();
        return;
      }

      if (!isObj(verify) || verify.ok !== true) {
        copying = false;
        const code = isObj(verify) ? verify.code : 'FAILED';
        if (code === 'VERSION_CONFLICT') {
          dropResult(true);
          staleFlag = true;
          lastError = 'stale';
          sync();
          if (typeof onConflict === 'function') onConflict();
          return;
        }
        if (code === 'NO_PLAN') {
          dropResult(false);
          lastError = 'noPlan';
          sync();
          return;
        }
        dropResult(false);
        if (code === 'UNAVAILABLE') lastError = 'unavailable';
        else if (code === 'INVALID_NOTICE' || code === 'INVALID_INPUT' || code === 'LIMIT_EXCEEDED' || code === 'OVER_LIMIT') lastError = 'invalid';
        else if (code === 'EMPTY_NOTICE' || code === 'EMPTY') lastError = 'empty';
        else lastError = 'failed';
        sync();
        return;
      }

      if (!validStamp(verify.sessionStamp) || verify.sessionStamp !== target.sessionStamp) {
        copying = false;
        open = false;
        clearMemory();
        if (board) board.reset();
        sync();
        if (typeof onAuthFail === 'function') onAuthFail({ ok: false, code: 'AUTH_CHANGED' });
        return;
      }
      if (verify.expectedVersion !== target.expectedVersion ||
          !sameComparisons(verify.comparisons, target.comparisons) ||
          !samePreparation(verify.preparation, target.preparation)) {
        copying = false;
        dropResult(true);
        staleFlag = true;
        lastError = 'stale';
        sync();
        if (verify.expectedVersion !== target.expectedVersion && typeof onConflict === 'function') onConflict();
        return;
      }

      const payload = formatClipboardText(target);
      let wrote = false;
      try {
        const c = typeof clip === 'function' ? clip() : clip;
        if (c && typeof c.writeText === 'function' && payload) {
          await c.writeText(payload);
          wrote = true;
        }
      } catch {
        wrote = false;
      }
      if (disposed || !open || mySeq !== reqSeq) return;
      copying = false;
      if (activeResult !== target || text !== target.text) {
        sync();
        return;
      }
      const post = readPlanState();
      if (!post.active || post.dirty || post.busy || post.conflict || post.reloading || !post.hasPlan ||
          post.snapFailed || !post.sessionStamp ||
          (target.member && post.member && post.member !== target.member) ||
          post.sessionStamp !== target.sessionStamp || post.version !== target.expectedVersion ||
          post.industry !== target.industry || post.products !== target.products) {
        dropResult(true);
        sync();
        return;
      }
      copyFeedback = wrote ? NOTICE_TEXT.copied : NOTICE_TEXT.copyFail;
      copyFeedbackTone = wrote ? 'info' : 'error';
      sync();
      restoreFocusIfLost(copyBtn);
    } finally {
      if (mySeq === reqSeq && copying) {
        copying = false;
        if (!disposed) sync();
      }
    }
  }

  function handleTextChange() {
    if (disposed) return;
    if (textareaEl.disabled) {
      if (textareaEl.value !== text) textareaEl.value = text;
      return;
    }
    const next = String(textareaEl.value ?? '');
    const changed = next !== text;
    text = next;
    if (changed) {
      if (comparing || copying) {
        reqSeq += 1;
        comparing = false;
        copying = false;
      }
      lastError = '';
      copyFeedback = '';
      if (activeResult || everCompared) {
        activeResult = null;
        staleFlag = true;
      }
      if (board) board.onTextEdited(text);
    }
    sync();
  }

  const onToggleClick = () => {
    if (disposed) return;
    if (open) {
      open = false;
      clearMemory();
      if (board) board.onClose();
    } else {
      open = true;
      if (board) board.onOpen();
    }
    sync();
    try { toggleBtn.focus({ preventScroll: true }); } catch { /* 초점 미지원 대비 */ }
  };
  const onCompareClick = () => { void runCompare(); };
  const onClearClick = () => {
    if (disposed || !open || board?.isActionLocked()) return;
    clearMemory();
    if (board) board.onCleared();
    sync();
    try { textareaEl.focus({ preventScroll: true }); } catch { /* 초점 미지원 대비 */ }
  };
  const onCopyClick = () => { void runCopy(); };
  const onCompStart = () => { imeComposing = true; };
  const onCompEnd = () => { imeComposing = false; handleTextChange(); };

  toggleBtn.addEventListener('click', onToggleClick);
  compareBtn.addEventListener('click', onCompareClick);
  clearBtn.addEventListener('click', onClearClick);
  copyBtn.addEventListener('click', onCopyClick);
  textareaEl.addEventListener('input', handleTextChange);
  textareaEl.addEventListener('compositionstart', onCompStart);
  textareaEl.addEventListener('compositionend', onCompEnd);

  return {
    root,
    render() {
      sync();
      return root;
    },
    sync,
    onCanonChanged({ loading = true } = {}) {
      if (disposed) return;
      if (loading) reloading = true;
      if (comparing || copying) {
        reqSeq += 1;
        comparing = false;
        copying = false;
      }
      if (activeResult || everCompared) {
        dropResult(true);
        staleFlag = true;
      }
      if (board) board.onCanonChanged({ loading });
      sync();
    },
    onCanonLoaded({ ok = true } = {}) {
      if (disposed) return;
      reloading = false;
      readFailed = !ok;
      if (!ok) {
        lastStamp = null;
        clearMemory();
        if (board) board.onCanonLoaded({ ok: false });
      } else {
        if (lastError === 'failed' || (lastError === 'stale' && !staleFlag)) lastError = '';
        if (board) board.onCanonLoaded({ ok: true });
      }
      sync();
    },
    reset() {
      if (disposed) return;
      open = false;
      reloading = false;
      lastMember = null;
      lastStamp = null;
      clearMemory();
      if (board) board.reset();
      sync();
    },
    dispose() {
      if (disposed) return;
      open = false;
      reloading = false;
      readFailed = false;
      clearMemory();
      if (board) board.dispose();
      disposed = true;
      if (typeof toggleBtn.removeEventListener === 'function') {
        toggleBtn.removeEventListener('click', onToggleClick);
        compareBtn.removeEventListener('click', onCompareClick);
        clearBtn.removeEventListener('click', onClearClick);
        copyBtn.removeEventListener('click', onCopyClick);
        textareaEl.removeEventListener('input', handleTextChange);
        textareaEl.removeEventListener('compositionstart', onCompStart);
        textareaEl.removeEventListener('compositionend', onCompEnd);
      }
      replaceKids(root);
    },
  };
}

export const solioNoticeView = createSolioNoticeView;
export function mountSolioNotice(host, opts = {}) {
  const view = createSolioNoticeView(opts);
  if (host && typeof host.appendChild === 'function') host.appendChild(view.render());
  return view;
}
