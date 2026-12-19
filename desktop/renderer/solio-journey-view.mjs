import { mountFacts } from './solio-offer-view.mjs';
import { mountOfferTools } from './solio-offer-tools.mjs';

const ONE_TRILLION = 1000000000000;
const TWO_TRILLION = 2000000000000;
const ID_RE = /^[A-Za-z][A-Za-z0-9-]{1,17}$/;
const INT_RE = /^(0|[1-9][0-9]*)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const MARK_LABELS = {
  used: '원안 그대로',
  edited: '직접 수정',
  reused: '재사용',
  held: '보류',
  help: '지원 필요'
};

const ERROR_MESSAGES = {
  STALE: '화면의 기록 버전이 바뀌었습니다. 최신 기록 다시 읽기로 저장 상태를 먼저 확인해 주세요.',
  VERSION_CONFLICT: '다른 화면이나 기기에서 먼저 바뀐 내용이 있습니다. 최신 기록을 다시 조회해 저장 여부를 확인해 주세요.',
  DUPLICATE: '같은 고객 별칭과 거래 코드가 이미 있습니다. 목록을 다시 조회해 기존 거래를 확인하거나 새 거래 코드를 적어 주세요.',
  MISSING: '대상 거래를 찾을 수 없거나 필수 입력칸이 비어 있습니다. 최신 기록을 다시 읽고 입력값을 확인해 주세요.',
  CONSENT: '진행 전에 확인 동의 항목을 먼저 선택해 주세요.',
  CORRUPT: '저장된 기록을 읽을 수 없습니다. 덮어쓰지 말고 본인 계정 상태를 다시 조회하거나 상담 원문 없이 거래 코드로 지원을 요청해 주세요.',
  FULL: '저장 한도에 도달했습니다. 남은 일정이 없는 완료 거래를 정리한 뒤 다시 시도해 주세요.',
  VALUE: '별칭, 거래 코드, 금액 또는 날짜 형식이 맞지 않습니다. 영문과 숫자 형식 및 허용 정수 범위를 확인해 주세요.',
  NOT_READY: '아직 실행할 준비가 되지 않았습니다. 위쪽 상품 기준 입력과 미리보기를 먼저 마쳐 주세요.',
  BALANCE: '할인액이나 선입금이 상품 금액과 옵션 합계를 넘어 잔액이 맞지 않습니다. 금액을 다시 확인해 주세요.',
  ACCOUNT_CHANGED: '로그인 계정이 바뀌어 이전 화면 내용을 모두 비웠습니다. 현재 계정 기록을 다시 불러와 주세요.',
  BACKUP: '백업 자료나 복구 코드가 맞지 않거나 같은 계정과 같은 구매 건이 아닙니다. 새 기기의 상품 설정과 복구 입력값을 확인해 주세요.'
};

const FALLBACK_GUIDE = '연결이 불안정해 결과를 확인하지 못했습니다. 중복 저장을 막기 위해 먼저 최신 기록 다시 읽기로 저장 여부를 확인해 주세요. 기기를 옮긴 경우 본인 계정으로 로그인한 뒤 기기 이사 복구를 이용하고, 지원이 필요할 때는 상담 원문이나 연락처 없이 거래 코드만 알려주세요.';

function mk(doc, tag, cls, journey, text) {
  const el = doc.createElement(tag);
  if (cls) {
    el.setAttribute('class', cls);
    try { el.className = cls; } catch (_) {}
  }
  if (journey) el.setAttribute('data-journey', journey);
  if (tag === 'button') {
    el.setAttribute('type', 'button');
    try { el.type = 'button'; } catch (_) {}
  }
  if (text !== undefined && text !== null) el.textContent = String(text);
  return el;
}

function clearNode(el) {
  if (!el) return;
  if (typeof el.removeChild === 'function' && 'firstChild' in el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }
  if (Array.isArray(el.children) && el.children.length > 0) {
    if (typeof el.removeChild === 'function') {
      while (el.children.length > 0) {
        const before = el.children.length;
        el.removeChild(el.children[0]);
        if (el.children.length >= before) {
          el.children.length = 0;
          break;
        }
      }
    } else {
      for (let i = 0; i < el.children.length; i += 1) {
        if (el.children[i]) el.children[i].parentNode = null;
      }
      el.children.length = 0;
    }
  }
}

function mkInputField(doc, labelText, tag, type, journey, placeholder) {
  const wrap = mk(doc, 'label', 'sst-field');
  const title = mk(doc, 'span', '', '', labelText);
  const input = mk(doc, tag, tag === 'select' ? 'sdz-select' : 'sdz-input', journey);
  if (tag === 'input' && type) {
    input.setAttribute('type', type);
    try { input.type = type; } catch (_) {}
  }
  if (tag === 'textarea') {
    const key = `${labelText || ''} ${journey || ''}`;
    const isPreview = /미리\s*보기|초안|preview|draft/i.test(key);
    const isField = !isPreview && /메모|비고|문의|요청|범위|조건|사항|내용|내역|항목|memo|note|inquiry|request|scope|item|detail/i.test(key);
    const rows = Number(type) > 0
      ? Number(type)
      : !isField && /답장|회신|reply|response/i.test(key)
        ? 6
        : !isField && /견적|quote|estimate/i.test(key)
          ? 11
          : isPreview
            ? 6
            : /문의|원문|상담|요청|범위|내용|상세|내역|항목|inquiry|request|scope|detail|item/i.test(key)
              ? 4
              : 3;
    input.setAttribute('rows', String(rows));
    try { input.rows = rows; } catch (_) {}
  }
  if (placeholder) input.setAttribute('placeholder', placeholder);
  input.setAttribute('aria-label', labelText);
  wrap.appendChild(title);
  wrap.appendChild(input);
  return { wrap, input };
}

function fmtWon(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '미확인';
  return (n === 0 ? 0 : n).toLocaleString('ko-KR') + '원';
}

function parseStrictInt(raw, allowEmptyNull, maxVal) {
  const s = typeof raw === 'string' ? raw.trim() : String(raw ?? '').trim();
  if (s === '') return allowEmptyNull ? { ok: true, value: null } : { ok: false };
  if (!INT_RE.test(s)) return { ok: false };
  const n = Number(s);
  if (!Number.isSafeInteger(n) || n < 0 || n > maxVal) return { ok: false };
  return { ok: true, value: n };
}

function buildIntroText(fields) {
  if (!fields || typeof fields !== 'object') return '';
  const lines = [];
  const brand = typeof fields.brand === 'string' ? fields.brand.trim() : '';
  const industry = typeof fields.industry === 'string' ? fields.industry.trim() : '';
  const product = typeof fields.product === 'string' ? fields.product.trim() : '';
  const unit = typeof fields.unit === 'string' ? fields.unit.trim() : '';
  if (brand) lines.push('상호: ' + brand);
  if (industry) lines.push('업종: ' + industry);
  if (product) lines.push('상품: ' + product);
  if (typeof fields.price === 'number' && Number.isFinite(fields.price) && fields.price >= 0) {
    lines.push('단가: ' + fmtWon(fields.price));
  }
  if (unit) lines.push('단위: ' + unit);
  return lines.join('\n');
}

function fieldsIntroSig(fields) {
  if (!fields || typeof fields !== 'object') return 'none';
  return [fields.brand ?? '', fields.industry ?? '', fields.product ?? '', fields.price ?? '', fields.unit ?? ''].join('|');
}

async function copyFromBox(doc, isLive, box, notify, label) {
  if (!isLive()) return;
  const text = box && typeof box.value === 'string' ? box.value : (box ? box.textContent || '' : '');
  if (!text) {
    notify(label + ' 내용이 비어 있습니다.');
    return;
  }
  const selectOnly = () => {
    try {
      if (box && typeof box.focus === 'function') box.focus();
      if (box && typeof box.select === 'function') box.select();
      if (box && typeof box.setSelectionRange === 'function') box.setSelectionRange(0, text.length);
    } catch (_) {}
  };
  const win = doc && doc.defaultView;
  const clip = win && win.navigator && win.navigator.clipboard;
  if (clip && typeof clip.writeText === 'function') {
    try {
      await clip.writeText(text);
      if (!isLive()) return;
      notify(label + ' 내용을 복사했습니다.');
      return;
    } catch (_) {
      if (!isLive()) return;
      selectOnly();
      notify('클립보드 복사가 제한되어 ' + label + ' 상자를 선택했습니다. 직접 복사해 주세요.');
      return;
    }
  }
  selectOnly();
  notify('클립보드 복사를 지원하지 않아 ' + label + ' 상자를 선택했습니다. 직접 복사해 주세요.');
}

function appendMultiline(doc, host, text) {
  const raw = typeof text === 'string' ? text : '';
  const lines = raw.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    host.appendChild(mk(doc, 'p', 'sdz-note', '', lines[i]));
  }
}

export function mountExamples(ctx) {
  if (!ctx || !ctx.doc || !ctx.host) return { update() {}, reset() {} };
  const doc = ctx.doc;
  const isLive = () => (typeof ctx.live === 'function' ? Boolean(ctx.live()) : true);
  const readFields = () => (typeof ctx.fields === 'function' ? ctx.fields() : null);
  const sources = Array.isArray(ctx.sources) ? ctx.sources : [];

  let reqSeq = 0;
  let busy = false;
  let lastSig = '';

  const root = mk(doc, 'section', 'sst-box', 'examples-root');
  const header = mk(doc, 'div', 'sdz-actions', 'examples-header');
  const summary = mk(doc, 'p', 'sdz-note', 'examples-summary', '위 상품으로 문의 세 건의 답장 초안과 소개 문구를 한 번에 봅니다.');
  const toggleBtn = mk(doc, 'button', 'sdz-btn', 'examples-toggle', '예시 세 건 점검 열기');
  toggleBtn.setAttribute('aria-expanded', 'false');
  header.appendChild(summary);
  header.appendChild(toggleBtn);

  const body = mk(doc, 'div', 'sdz-grid', 'examples-body');
  if (body.style) {
    body.style.gridTemplateColumns = 'minmax(0, 1fr)';
    body.style.width = '100%';
    body.style.boxSizing = 'border-box';
  }
  body.setAttribute('style', 'grid-template-columns: minmax(0, 1fr); width: 100%; box-sizing: border-box;');
  body.hidden = true;
  const guide = mk(doc, 'p', 'sdz-note', 'examples-guide', '위쪽 상호, 업종, 품목, 단가, 단위를 그대로 사용합니다. 실명이나 연락처는 빼고 각 1200자 이내로 적어 주세요. 결과는 검토용 초안이며 실제 발송이나 금액 확정이 아닙니다.');
  const statusBox = mk(doc, 'p', 'sdz-note', 'examples-status', '');
  statusBox.setAttribute('role', 'status');
  statusBox.setAttribute('aria-live', 'polite');
  statusBox.setAttribute('aria-atomic', 'true');

  const inputGrid = mk(doc, 'div', 'sdz-grid', 'examples-inputs');
  const labels = ['문의 1 (새 견적 확인)', '문의 2 (수량 또는 일정 변경)', '문의 3 (취소 또는 환불 기준)'];
  const inputs = [];
  for (let i = 0; i < 3; i += 1) {
    const f = mkInputField(doc, labels[i], 'textarea', '', 'example-input-' + i, '실명과 연락처를 뺀 실제 문의 내용을 적어 주세요.');
    f.input.setAttribute('maxlength', '1200');
    inputs.push(f.input);
    inputGrid.appendChild(f.wrap);
  }

  const actionRow = mk(doc, 'div', 'sdz-actions', 'examples-actions');
  const fillBtn = mk(doc, 'button', 'sdz-btn', 'examples-fill', '예시 문의 자동 채우기');
  const runBtn = mk(doc, 'button', 'sdz-btn sdz-main', 'examples-run', '세 건 한 번에 확인');
  actionRow.appendChild(fillBtn);
  actionRow.appendChild(runBtn);

  const resultsBox = mk(doc, 'div', 'sdz-grid', 'examples-results');
  resultsBox.hidden = true;

  const introWrap = mk(doc, 'div', 'sst-box', 'examples-intro-box');
  const introGuide = mk(doc, 'p', 'sdz-note', 'examples-intro-guide', '초기설정에 옮길 사업 기준 요약입니다. 문의 원문과 연락처는 저장하지 않으며, 안내 문구는 초기설정 화면에서 고객 안내에 맞게 직접 보태 주세요. 단위는 참고용이며 초기설정 가져오기에서 단위 줄은 자동 반영되지 않으니 설정 뒤 첫 견적에서 직접 확인해 주세요.');
  const introField = mkInputField(doc, '초기설정용 소개 기준 (읽기 전용)', 'textarea', '', 'examples-intro', '위쪽 상호, 업종, 품목, 단가를 입력하면 자동으로 정리됩니다.');
  introField.input.readOnly = true;
  introField.input.setAttribute('readonly', 'readonly');
  const introActions = mk(doc, 'div', 'sdz-actions');
  const introCopyBtn = mk(doc, 'button', 'sdz-btn', 'examples-intro-copy', '소개 기준 복사');
  introActions.appendChild(introCopyBtn);
  introWrap.appendChild(introGuide);
  introWrap.appendChild(introField.wrap);
  introWrap.appendChild(introActions);

  body.appendChild(guide);
  body.appendChild(statusBox);
  body.appendChild(inputGrid);
  body.appendChild(actionRow);
  body.appendChild(resultsBox);
  body.appendChild(introWrap);
  root.appendChild(header);
  root.appendChild(body);
  ctx.host.appendChild(root);

  function notify(msg) {
    if (!isLive()) return;
    statusBox.textContent = msg;
  }

  function setBusy(flag) {
    busy = flag;
    runBtn.disabled = flag;
    fillBtn.disabled = flag;
  }

  function refreshIntro(fields) {
    introField.input.value = buildIntroText(fields);
  }

  function invalidatePending(clearMsg) {
    reqSeq += 1;
    if (busy) setBusy(false);
    clearNode(resultsBox);
    resultsBox.hidden = true;
    if (clearMsg) statusBox.textContent = '';
  }

  async function askQuoteOnce(cmd, token) {
    if (!isLive() || token !== reqSeq) return { aborted: true };
    if (typeof ctx.ask !== 'function') return { ok: false, code: 'NOT_READY', transient: false };
    let res;
    try {
      res = await ctx.ask(cmd);
    } catch (_) {
      res = { ok: false, code: 'NETWORK', transient: false };
    }
    if (!isLive() || token !== reqSeq) return { aborted: true };
    if (res && !res.ok && res.transient) {
      try {
        res = await ctx.ask(cmd);
      } catch (_) {
        res = { ok: false, code: 'NETWORK', transient: false };
      }
      if (!isLive() || token !== reqSeq) return { aborted: true };
    }
    return res || { ok: false, code: 'NETWORK', transient: false };
  }

  function renderResults(items) {
    clearNode(resultsBox);
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i] || {};
      const card = mk(doc, 'div', 'sst-box', 'example-result-' + i);
      const titleText = (item.label || item.kind || ('문의 ' + (i + 1))) + (item.ready ? ' (안내 가능)' : ' (보류 또는 추가 확인 필요)');
      card.appendChild(mk(doc, 'strong', 'sdz-note', 'example-label-' + i, titleText));
      const amtParts = [];
      if (typeof item.total === 'number' && Number.isFinite(item.total)) {
        amtParts.push('예상 금액 ' + fmtWon(item.total));
      } else {
        amtParts.push('예상 금액 미확정');
      }
      if (typeof item.qty === 'number' && Number.isFinite(item.qty)) {
        amtParts.push('산출 수량 ' + item.qty + (item.unit ? String(item.unit) : ''));
      }
      card.appendChild(mk(doc, 'p', 'sdz-note', 'example-amount-' + i, amtParts.join(', ') + ' (실제 청구 확정이 아닌 초안 기준)'));
      if (item.quote) {
        const qBox = mk(doc, 'div', 'sdz-note', 'example-quote-' + i);
        appendMultiline(doc, qBox, item.quote);
        card.appendChild(qBox);
      }
      const flags = Array.isArray(item.flags) ? item.flags : [];
      if (!item.ready || flags.length > 0) {
        const flagText = flags.length > 0 ? '보류 및 제한 안내: ' + flags.join(', ') : '보류 안내: 조건을 추가로 확인한 뒤 답장해 주세요.';
        card.appendChild(mk(doc, 'p', 'sdz-note', 'example-flags-' + i, flagText));
      }
      const questions = Array.isArray(item.questions) ? item.questions : [];
      if (questions.length > 0) {
        card.appendChild(mk(doc, 'p', 'sdz-note', 'example-questions-' + i, '미확인 정보 안내: ' + questions.join(', ')));
      }
      const replyField = mkInputField(doc, '답장 초안 (발송 전 직접 확인)', 'textarea', '', 'example-reply-' + i, '');
      replyField.input.readOnly = true;
      replyField.input.setAttribute('readonly', 'readonly');
      replyField.input.value = typeof item.reply === 'string' ? item.reply : '';
      const copyRow = mk(doc, 'div', 'sdz-actions');
      const copyBtn = mk(doc, 'button', 'sdz-btn', 'example-copy-' + i, '답장 초안 복사');
      copyBtn.addEventListener('click', () => {
        copyFromBox(doc, isLive, replyField.input, notify, '문의 ' + (i + 1) + ' 답장 초안');
      });
      copyRow.appendChild(copyBtn);
      card.appendChild(replyField.wrap);
      card.appendChild(copyRow);
      resultsBox.appendChild(card);
    }
    resultsBox.hidden = false;
  }

  toggleBtn.addEventListener('click', () => {
    if (!isLive()) return;
    const nextOpen = body.hidden;
    body.hidden = !nextOpen;
    toggleBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    toggleBtn.textContent = nextOpen ? '예시 세 건 점검 접기' : '예시 세 건 점검 열기';
    if (nextOpen) refreshIntro(readFields());
  });

  fillBtn.addEventListener('click', () => {
    if (!isLive() || busy) return;
    const f = readFields() || {};
    const ind = typeof f.industry === 'string' && f.industry.trim() ? f.industry.trim() + ' ' : '';
    const prod = typeof f.product === 'string' && f.product.trim() ? f.product.trim() : '기본 품목';
    const unit = typeof f.unit === 'string' && f.unit.trim() ? f.unit.trim() : '건';
    invalidatePending(false);
    inputs[0].value = ind + prod + ' 2' + unit + ' 진행을 알아보는데 예상 금액과 준비 기간이 궁금합니다.';
    inputs[1].value = '전에 문의드린 ' + prod + ' 구성을 3' + unit + ' 기준으로 바꾸고 희망 일정을 다음 주로 조정할 수 있을까요?';
    inputs[2].value = '개인 사정으로 ' + prod + ' 요청을 취소하려고 합니다. 환불 기준과 절차를 알려주세요.';
    refreshIntro(f);
    notify('업종과 품목 기준에 맞춘 예시 문의 세 건을 채웠습니다. 세 건 한 번에 확인을 눌러 주세요.');
  });

  runBtn.addEventListener('click', async () => {
    if (!isLive() || busy) return;
    const fields = readFields();
    if (!fields || typeof fields !== 'object') {
      notify('위쪽 견적 입력칸의 품목과 단가 정보를 먼저 바르게 채워 주세요.');
      return;
    }
    const inquiries = [];
    for (let i = 0; i < 3; i += 1) {
      const raw = typeof inputs[i].value === 'string' ? inputs[i].value.trim() : '';
      if (!raw) {
        notify('문의 세 건을 모두 입력하거나 예시 문의 자동 채우기를 이용해 주세요.');
        return;
      }
      if (raw.length > 1200) {
        notify('문의 ' + (i + 1) + ' 분량을 1200자 이내로 줄여 주세요.');
        return;
      }
      inquiries.push(raw);
    }
    invalidatePending(false);
    refreshIntro(fields);
    const token = ++reqSeq;
    setBusy(true);
    notify('문의 세 건의 초안을 순서대로 확인하고 있습니다.');
    const collected = [];
    for (let i = 0; i < 3; i += 1) {
      const cmd = { op: 'quote', ...fields, qty: null, inquiry: inquiries[i] };
      const res = await askQuoteOnce(cmd, token);
      if (res.aborted) return;
      if (!res.ok) {
        setBusy(false);
        if (res.code === 'ACCOUNT_CHANGED') {
          reset();
          notify(ERROR_MESSAGES.ACCOUNT_CHANGED);
          return;
        }
        notify(ERROR_MESSAGES[res.code] || '문의 확인 중 문제가 생겼습니다. 입력값을 살펴본 뒤 다시 시도해 주세요.');
        return;
      }
      collected.push(res.desk || res);
    }
    setBusy(false);
    renderResults(collected);
    notify('문의 세 건의 답장 초안과 확인 사항을 정리했습니다. 실제 발송 전 내용을 직접 검토해 주세요.');
  });

  introCopyBtn.addEventListener('click', () => {
    copyFromBox(doc, isLive, introField.input, notify, '초기설정용 소개 기준');
  });

  for (let i = 0; i < inputs.length; i += 1) {
    inputs[i].addEventListener('input', () => {
      if (!isLive()) return;
      invalidatePending(true);
    });
  }

  const onSourceChange = () => {
    if (!isLive()) return;
    invalidatePending(true);
    const f = readFields();
    lastSig = fieldsIntroSig(f);
    refreshIntro(f);
  };
  for (let i = 0; i < sources.length; i += 1) {
    if (sources[i] && typeof sources[i].addEventListener === 'function') {
      sources[i].addEventListener('input', onSourceChange);
      sources[i].addEventListener('change', onSourceChange);
    }
  }

  function update() {
    if (!isLive()) return;
    const f = readFields();
    const sig = fieldsIntroSig(f);
    if (sig === lastSig) return;
    lastSig = sig;
    refreshIntro(f);
  }

  function reset() {
    reqSeq += 1;
    setBusy(false);
    lastSig = '';
    for (let i = 0; i < inputs.length; i += 1) inputs[i].value = '';
    introField.input.value = '';
    statusBox.textContent = '';
    clearNode(resultsBox);
    resultsBox.hidden = true;
    body.hidden = true;
    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.textContent = '예시 세 건 점검 열기';
  }

  if (isLive()) update();
  return { update, reset };
}

function stateSig(st) {
  if (!st || typeof st !== 'object') return 'loading';
  const book = Array.isArray(st.book) ? st.book : [];
  const bSig = book.map((r) => [
    r.alias ?? '', r.code ?? '', r.product ?? '', r.price ?? '', r.unit ?? '',
    r.qty ?? '', r.fee ?? '', r.discount ?? '', r.paid ?? '', r.due ?? '',
    r.total ?? '', r.left ?? '', r.taskId ?? '', r.mark ?? '', r.undo ? '1' : '0'
  ].join(':')).join('|');
  const tasksLen = Array.isArray(st.tasks) ? st.tasks.length : 0;
  const statKey = (s) => (s && typeof s === 'object'
    ? [s.used, s.edited, s.held, s.help, s.reused, s.done, s.samples, s.minutes].join(',')
    : '');
  return [st.rev ?? '', st.today ?? '', tasksLen, bSig, statKey(st.week), statKey(st.month30)].join('#');
}

export function mountJourney(ctx) {
  if (!ctx || !ctx.doc || !ctx.host) return { update() {}, reset() {} };
  const doc = ctx.doc;
  const isLive = () => (typeof ctx.live === 'function' ? Boolean(ctx.live()) : true);
  const readFields = () => (typeof ctx.fields === 'function' ? ctx.fields() : null);
  const readState = () => (typeof ctx.state === 'function' ? ctx.state() : null);
  const sources = Array.isArray(ctx.sources) ? ctx.sources : [];

  let reqSeq = 0;
  let planSeq = 0;
  let planBusy = false;
  let planRev = null;
  let writeBusy = false;
  let activeWriteReq = 0;
  let caseSelectBtns = [];
  let priorityReopenBtns = [];
  const isBusy = () => planBusy || writeBusy;
  let lastStateSig = '';
  let mode = 'new';
  let selectedRecord = null;
  let preview = null;
  let lastPlanCmd = null;
  let consented = false;
  let pendingConfirm = '';
  let factsCtl = null;
  let toolsCtl = null;
  let suggestBar = null;
  let suggestCodesBtn = null;

  const root = mk(doc, 'section', 'sst-box', 'journey-root');
  const header = mk(doc, 'div', 'sdz-grid', 'journey-header');
  const introNote = mk(doc, 'p', 'sdz-note', 'journey-intro', '위쪽 상품과 문의 초안을 이어받아 금액을 비교하고 내부 확인일을 정리합니다. 실제 결제나 배송, 고객 발송은 이뤄지지 않습니다.');
  const summaryLine = mk(doc, 'p', 'sdz-note', 'journey-summary', '기록 상태를 확인하고 있습니다.');
  const topActions = mk(doc, 'div', 'sdz-actions', 'journey-top-actions');
  const openWorkBtn = mk(doc, 'button', 'sdz-btn sdz-main', 'open-workspace', '금액 확인과 첫 업무');
  const openLookupBtn = mk(doc, 'button', 'sdz-btn', 'open-lookup', '거래 다시 찾기');
  const toggleStatsBtn = mk(doc, 'button', 'sdz-btn', 'toggle-stats', '사용 기록 요약');
  const toggleBackupBtn = mk(doc, 'button', 'sdz-btn', 'toggle-backup', '기기 이사와 복구');
  const reloadBtn = mk(doc, 'button', 'sdz-btn', 'reload-state', '최신 기록 다시 읽기');
  openWorkBtn.setAttribute('aria-expanded', 'false');
  openLookupBtn.setAttribute('aria-expanded', 'false');
  toggleStatsBtn.setAttribute('aria-expanded', 'false');
  toggleBackupBtn.setAttribute('aria-expanded', 'false');
  topActions.appendChild(openWorkBtn);
  topActions.appendChild(openLookupBtn);
  topActions.appendChild(toggleStatsBtn);
  topActions.appendChild(toggleBackupBtn);
  topActions.appendChild(reloadBtn);

  const statusBox = mk(doc, 'p', 'sdz-note', 'journey-status', '');
  statusBox.setAttribute('role', 'status');
  statusBox.setAttribute('aria-live', 'polite');
  statusBox.setAttribute('aria-atomic', 'true');
  header.appendChild(introNote);
  header.appendChild(summaryLine);
  header.appendChild(topActions);
  header.appendChild(statusBox);

  const priorityBox = mk(doc, 'div', 'sst-box', 'priority-exceptions');
  priorityBox.hidden = true;

  const lookupPanel = mk(doc, 'div', 'sst-box', 'lookup-panel');
  lookupPanel.hidden = true;
  const lookupGuide = mk(doc, 'p', 'sdz-note', 'lookup-guide', '고객 별칭과 거래 코드는 영문, 숫자, 하이픈(-) 코드만 사용하며 실명이나 연락처는 쓰지 마세요. 목록에서 거래를 직접 눌러야 선택됩니다.');
  const searchField = mkInputField(doc, '고객 별칭 또는 거래 코드 검색', 'input', 'text', 'search-case', '영문, 숫자, 하이픈(-) 코드로 검색');
  // 「새 건으로 돌아가기」는 거래를 고르거나 저장한 뒤 사람이 머무는 작업 칸 머리에 둔다.
  // 접힌 「거래 다시 찾기」 안에만 있으면 저장 직후에는 손이 닿지 않았다(12-17 Electron 점검).
  const selectionBar = mk(doc, 'div', 'sdz-actions', 'selection-bar');
  selectionBar.hidden = true;
  const selectionNote = mk(doc, 'p', 'sdz-note', 'selection-note', '');
  const backNewBtn = mk(doc, 'button', 'sdz-btn', 'back-to-new', '새 건으로 돌아가기');
  selectionBar.appendChild(selectionNote);
  selectionBar.appendChild(backNewBtn);
  const caseList = mk(doc, 'div', 'sdz-grid', 'case-list');

  const selectedBox = mk(doc, 'div', 'sst-box', 'selected-detail');
  selectedBox.hidden = true;
  const selectedSummary = mk(doc, 'div', 'sdz-grid', 'selected-summary');
  const selectedActions = mk(doc, 'div', 'sdz-actions', 'selected-actions');
  const loadFormBtn = mk(doc, 'button', 'sdz-btn', 'load-to-form', '위쪽 견적칸으로 이전 조건 불러오기');
  const markBtns = {};
  const markOrder = ['used', 'edited', 'reused', 'held', 'help'];
  for (let i = 0; i < markOrder.length; i += 1) {
    const mkKey = markOrder[i];
    markBtns[mkKey] = mk(doc, 'button', 'sdz-btn', 'mark-' + mkKey, MARK_LABELS[mkKey]);
  }
  const undoOpenBtn = mk(doc, 'button', 'sdz-btn', 'undo-open', '직전 금액과 내부 확인일 되돌리기');
  const deleteOpenBtn = mk(doc, 'button', 'sdz-btn', 'delete-open', '완료 기록 단건 삭제');
  selectedActions.appendChild(loadFormBtn);
  for (let i = 0; i < markOrder.length; i += 1) selectedActions.appendChild(markBtns[markOrder[i]]);
  selectedActions.appendChild(undoOpenBtn);
  selectedActions.appendChild(deleteOpenBtn);

  const confirmBox = mk(doc, 'div', 'sst-box', 'action-confirm-box');
  confirmBox.hidden = true;
  const confirmText = mk(doc, 'p', 'sdz-note', 'action-confirm-text', '');
  const confirmBtns = mk(doc, 'div', 'sdz-actions');
  const undoConfirmBtn = mk(doc, 'button', 'sdz-btn sdz-main', 'undo-confirm', '되돌리기 확정');
  const deleteConfirmBtn = mk(doc, 'button', 'sdz-btn sdz-main', 'delete-confirm', '단건 삭제 확정');
  const confirmCancelBtn = mk(doc, 'button', 'sdz-btn', 'action-cancel', '취소');
  confirmBtns.appendChild(undoConfirmBtn);
  confirmBtns.appendChild(deleteConfirmBtn);
  confirmBtns.appendChild(confirmCancelBtn);
  confirmBox.appendChild(confirmText);
  confirmBox.appendChild(confirmBtns);

  selectedBox.appendChild(selectedSummary);
  selectedBox.appendChild(selectedActions);
  selectedBox.appendChild(confirmBox);
  lookupPanel.appendChild(lookupGuide);
  lookupPanel.appendChild(searchField.wrap);
  lookupPanel.appendChild(caseList);
  lookupPanel.appendChild(selectedBox);

  const workPanel = mk(doc, 'div', 'sst-box', 'workspace-panel');
  workPanel.hidden = true;
  const modeTabList = mk(doc, 'div', 'sdz-actions', 'mode-tabs');
  modeTabList.setAttribute('role', 'tablist');
  modeTabList.setAttribute('aria-label', '거래 계산 방식 선택');
  const tabDefs = [
    { key: 'new', label: '새 거래 등록' },
    { key: 'read', label: '이전 거래 답장' },
    { key: 'edit', label: '조건 변경 견적' }
  ];
  const tabBtns = {};
  for (let i = 0; i < tabDefs.length; i += 1) {
    const d = tabDefs[i];
    const b = mk(doc, 'button', d.key === 'new' ? 'sdz-btn sdz-main' : 'sdz-btn', 'mode-' + d.key, d.label);
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', d.key === 'new' ? 'true' : 'false');
    b.setAttribute('tabindex', d.key === 'new' ? '0' : '-1');
    tabBtns[d.key] = b;
    modeTabList.appendChild(b);
  }
  const modeGuide = mk(doc, 'p', 'sdz-note', 'mode-guide', '');
  const editDiffBox = mk(doc, 'div', 'sst-box', 'edit-diff');
  editDiffBox.hidden = true;

  const formGrid = mk(doc, 'div', 'sdz-grid', 'journey-inputs');
  const aliasField = mkInputField(doc, '고객 별칭 (영문 시작 2~18자 코드, 실명과 연락처 금지)', 'input', 'text', 'input-alias', '예: guest01');
  const codeField = mkInputField(doc, '거래 코드 (영문 시작 2~18자 코드, 같은 손님도 건별 구분)', 'input', 'text', 'input-code', '예: case2026a');
  const feeField = mkInputField(doc, '옵션 추가금 (정수 원, 최대 1조)', 'input', 'text', 'input-fee', '0');
  const discountField = mkInputField(doc, '할인액 (정수 원, 상품과 옵션 합계 이내)', 'input', 'text', 'input-discount', '0');
  const paidField = mkInputField(doc, '확인된 선입금 (공란이면 미확인, 할인 후 최대 2조)', 'input', 'text', 'input-paid', '공란이면 미확인');
  const dueField = mkInputField(doc, '내부 확인일 (내가 다시 볼 날짜, 손님과 한 약속 아님)', 'input', 'date', 'input-due', '');
  feeField.input.setAttribute('inputmode', 'numeric');
  discountField.input.setAttribute('inputmode', 'numeric');
  paidField.input.setAttribute('inputmode', 'numeric');
  feeField.input.value = '0';
  discountField.input.value = '0';
  formGrid.appendChild(aliasField.wrap);
  formGrid.appendChild(codeField.wrap);
  formGrid.appendChild(feeField.wrap);
  formGrid.appendChild(discountField.wrap);
  formGrid.appendChild(paidField.wrap);
  formGrid.appendChild(dueField.wrap);

  const planBar = mk(doc, 'div', 'sdz-actions');
  const planBtn = mk(doc, 'button', 'sdz-btn sdz-main', 'plan-case', '금액과 답장 미리보기');
  planBar.appendChild(planBtn);

  const previewPanel = mk(doc, 'div', 'sst-box', 'preview-panel');
  previewPanel.hidden = true;
  const previewLabel = mk(doc, 'strong', 'sdz-note', 'preview-label', '');
  const previewQuoteWrap = mkInputField(doc, '견적 및 잔금 요약 (확정 청구 아님)', 'textarea', '', 'preview-quote', '');
  previewQuoteWrap.input.readOnly = true;
  previewQuoteWrap.input.setAttribute('readonly', 'readonly');
  const copyQuoteBtn = mk(doc, 'button', 'sdz-btn', 'copy-quote', '견적 요약 복사');
  const previewQuoteBar = mk(doc, 'div', 'sdz-actions');
  previewQuoteBar.appendChild(copyQuoteBtn);
  const previewCompare = mk(doc, 'div', 'sst-box', 'preview-compare');
  const previewFlags = mk(doc, 'div', 'sst-box', 'preview-flags');
  const previewReplyWrap = mkInputField(doc, '고객 답장 초안 (자동 발송되지 않으므로 직접 복사해 전달)', 'textarea', '', 'preview-reply', '');
  previewReplyWrap.input.readOnly = true;
  previewReplyWrap.input.setAttribute('readonly', 'readonly');
  const copyReplyBtn = mk(doc, 'button', 'sdz-btn', 'copy-reply', '답장 초안 복사');
  const previewReplyBar = mk(doc, 'div', 'sdz-actions');
  previewReplyBar.appendChild(copyReplyBtn);

  const savePanel = mk(doc, 'div', 'sst-box', 'save-panel');
  savePanel.hidden = true;
  const consentWrap = mk(doc, 'label', 'sdz-note', 'save-consent-label');
  const consentBox = mk(doc, 'input', '', 'save-consent');
  consentBox.setAttribute('type', 'checkbox');
  try { consentBox.type = 'checkbox'; } catch (_) {}
  consentBox.setAttribute('aria-label', '실명 없이 거래 기준과 내부 확인일만 저장하는 것에 동의');
  const consentText = mk(doc, 'span', '', '', ' 실명과 연락처가 없음을 확인했으며 거래 기준과 내부 확인일만 저장하는 것에 동의합니다. (결제 처리나 고객 발송 아님)');
  consentWrap.appendChild(consentBox);
  consentWrap.appendChild(consentText);
  const saveBar = mk(doc, 'div', 'sdz-actions');
  const saveBtn = mk(doc, 'button', 'sdz-btn sdz-main', 'save-case', '동의 후 거래와 내부 확인일 저장');
  saveBar.appendChild(saveBtn);
  savePanel.appendChild(consentWrap);
  savePanel.appendChild(saveBar);
  const noSaveNote = mk(doc, 'p', 'sdz-note', 'preview-nosave-note', '');

  previewPanel.appendChild(previewLabel);
  previewPanel.appendChild(previewQuoteWrap.wrap);
  previewPanel.appendChild(previewQuoteBar);
  previewPanel.appendChild(previewCompare);
  previewPanel.appendChild(previewFlags);
  previewPanel.appendChild(previewReplyWrap.wrap);
  previewPanel.appendChild(previewReplyBar);
  previewPanel.appendChild(noSaveNote);
  previewPanel.appendChild(savePanel);

  workPanel.appendChild(modeTabList);
  workPanel.appendChild(selectionBar);
  workPanel.appendChild(modeGuide);
  workPanel.appendChild(editDiffBox);
  workPanel.appendChild(formGrid);
  workPanel.appendChild(planBar);
  workPanel.appendChild(previewPanel);

  const statsPanel = mk(doc, 'div', 'sst-box', 'stats-panel');
  statsPanel.hidden = true;
  const statsGrid = mk(doc, 'div', 'sdz-grid', 'stats-grid');
  const statsWeekBox = mk(doc, 'div', 'sst-box', 'stats-week');
  const statsMonthBox = mk(doc, 'div', 'sst-box', 'stats-month30');
  statsGrid.appendChild(statsWeekBox);
  statsGrid.appendChild(statsMonthBox);
  statsPanel.appendChild(statsGrid);

  const backupPanel = mk(doc, 'div', 'sst-box', 'backup-panel');
  backupPanel.hidden = true;
  const backupGuide = mk(doc, 'p', 'sdz-note', 'backup-guide', '새 기기에서는 본인 계정으로 로그인하고 위쪽 상품 초기설정을 먼저 마쳐 주세요. 같은 계정과 같은 구매 건에서만 거래 1건의 약속을 복원하며, 내부 확인일은 복구할 때 새로 고릅니다. 입금 확인이나 거래 상태, 사용 통계, 상담 원문은 옮기지 않습니다. 백업 자료와 복구 코드는 반드시 서로 다른 안전한 곳에 따로 보관하고, 지원 문의 시 상담 원문은 보내지 마세요.');
  const exportSection = mk(doc, 'div', 'sdz-grid', 'export-section');
  const exportTargetNote = mk(doc, 'p', 'sdz-note', 'export-target', '백업할 거래를 목록에서 먼저 선택해 주세요.');
  const exportBar = mk(doc, 'div', 'sdz-actions');
  const exportBtn = mk(doc, 'button', 'sdz-btn', 'export-case', '선택한 거래 백업 만들기');
  exportBar.appendChild(exportBtn);
  const exportPacketField = mkInputField(doc, '백업 자료 보관함 (복구 코드와 다른 곳에 따로 보관)', 'textarea', '', 'export-packet', '');
  exportPacketField.input.readOnly = true;
  exportPacketField.input.setAttribute('readonly', 'readonly');
  const copyPacketBtn = mk(doc, 'button', 'sdz-btn', 'copy-packet', '백업 자료 복사');
  const exportKeyField = mkInputField(doc, '복구 코드 보관함 (백업 자료와 분리해 따로 보관)', 'textarea', '', 'export-key', '');
  exportKeyField.input.readOnly = true;
  exportKeyField.input.setAttribute('readonly', 'readonly');
  const copyKeyBtn = mk(doc, 'button', 'sdz-btn', 'copy-key', '복구 코드 복사');
  const exportCopyBar = mk(doc, 'div', 'sdz-actions');
  exportCopyBar.appendChild(copyPacketBtn);
  exportCopyBar.appendChild(copyKeyBtn);
  exportSection.appendChild(exportTargetNote);
  exportSection.appendChild(exportBar);
  exportSection.appendChild(exportPacketField.wrap);
  exportSection.appendChild(exportKeyField.wrap);
  exportSection.appendChild(exportCopyBar);

  const restoreSection = mk(doc, 'div', 'sdz-grid', 'restore-section');
  const restoreKeyField = mkInputField(doc, '복구 코드 입력', 'input', 'text', 'restore-key', '보관해 둔 복구 코드');
  const restorePacketField = mkInputField(doc, '백업 자료 입력', 'textarea', '', 'restore-packet', '보관해 둔 백업 자료');
  const restoreDueField = mkInputField(doc, '내부 확인일 (복구한 거래를 다시 볼 날짜)', 'input', 'date', 'restore-due', '');
  const restoreBar = mk(doc, 'div', 'sdz-actions');
  const restoreBtn = mk(doc, 'button', 'sdz-btn sdz-main', 'restore-case', '거래 1건 약속 복원');
  restoreBar.appendChild(restoreBtn);
  restoreSection.appendChild(restoreKeyField.wrap);
  restoreSection.appendChild(restorePacketField.wrap);
  restoreSection.appendChild(restoreDueField.wrap);
  restoreSection.appendChild(restoreBar);
  backupPanel.appendChild(backupGuide);
  backupPanel.appendChild(exportSection);
  backupPanel.appendChild(restoreSection);

  function containsChild(box, target) {
    if (!box || !target) return false;
    if (box === target) return true;
    if (!Array.isArray(box.children)) return false;
    for (let i = 0; i < box.children.length; i += 1) {
      if (containsChild(box.children[i], target)) return true;
    }
    return false;
  }

  function findDirectChild(parent, target) {
    if (!parent || !target) return null;
    let cur = target;
    while (cur && cur.parentNode && cur.parentNode !== parent) cur = cur.parentNode;
    if (cur && cur.parentNode === parent) return cur;
    if (Array.isArray(parent.children)) {
      for (let i = 0; i < parent.children.length; i += 1) {
        if (containsChild(parent.children[i], target)) return parent.children[i];
      }
    }
    return null;
  }

  function placeBefore(parent, node, target) {
    if (!parent || !node) return;
    const anchor = findDirectChild(parent, target);
    if (anchor && typeof parent.insertBefore === 'function') {
      parent.insertBefore(node, anchor);
      return;
    }
    parent.appendChild(node);
    if (anchor && Array.isArray(parent.children)) {
      const from = parent.children.lastIndexOf(node);
      const to = parent.children.indexOf(anchor);
      if (from >= 0 && to >= 0 && from !== to) {
        parent.children.splice(from, 1);
        parent.children.splice(to, 0, node);
      }
    }
  }

  const toolsHost = mk(doc, 'div', '', 'offer-tools-host');
  const factsHost = mk(doc, 'div', '', 'offer-facts-host');
  suggestBar = mk(doc, 'div', 'sdz-actions', '');
  suggestCodesBtn = mk(doc, 'button', 'sdz-btn', 'suggest-codes', '별칭과 거래 코드 추천');
  suggestBar.appendChild(suggestCodesBtn);
  // 두 칸 격자에서 한 줄 전체를 써서 아래 「옵션 추가금」과 「할인액」 짝이 밀리지 않게 한다(12-17 재개 화면 검수 A3)
  suggestBar.style.gridColumn = '1 / -1';
  placeBefore((codeField && codeField.wrap && codeField.wrap.parentNode) || workPanel, suggestBar, feeField && feeField.wrap);
  placeBefore(workPanel, factsHost, planBtn);

  root.appendChild(header);
  root.appendChild(priorityBox);
  root.appendChild(toolsHost);
  root.appendChild(lookupPanel);
  root.appendChild(workPanel);
  root.appendChild(statsPanel);
  root.appendChild(backupPanel);
  ctx.host.appendChild(root);

  function notify(msg) {
    if (!isLive()) return;
    statusBox.textContent = msg;
  }

  let exportSeq = 0;
  let activeExportReq = 0;
  let exportRev = null;
  let exportSig = '';
  let exportDoneRev = null;

  function invalidateExport() {
    exportSeq += 1;
    exportDoneRev = null;
    exportRev = null;
    exportSig = '';
    exportPacketField.input.value = '';
    exportKeyField.input.value = '';
    if (activeExportReq) {
      if (activeWriteReq === activeExportReq) {
        activeWriteReq = 0;
        writeBusy = false;
      }
      activeExportReq = 0;
      if (isLive()) syncButtonsDisabled();
    }
  }

  function clearBackupBoxes() {
    invalidateExport();
    restoreKeyField.input.value = '';
    restorePacketField.input.value = '';
  }

  function syncButtonsDisabled() {
    const locked = isBusy();
    planBtn.disabled = locked;
    saveBtn.disabled = locked || !preview || !preview.canSave || !preview.ticket;
    reloadBtn.disabled = locked;
    exportBtn.disabled = locked || !selectedRecord;
    restoreBtn.disabled = locked;
    backNewBtn.disabled = locked;
    loadFormBtn.disabled = locked || !selectedRecord;
    undoOpenBtn.disabled = locked || !selectedRecord || !selectedRecord.undo;
    deleteOpenBtn.disabled = locked || !selectedRecord || Boolean(selectedRecord.taskId);
    undoConfirmBtn.disabled = locked;
    deleteConfirmBtn.disabled = locked;
    confirmCancelBtn.disabled = locked;
    for (let i = 0; i < markOrder.length; i += 1) {
      const mkKey = markOrder[i];
      markBtns[mkKey].disabled = locked || !selectedRecord || (mkKey !== 'reused' && selectedRecord.mark === mkKey);
    }
    for (let i = 0; i < tabDefs.length; i += 1) {
      tabBtns[tabDefs[i].key].disabled = locked;
    }
    for (let i = 0; i < caseSelectBtns.length; i += 1) {
      caseSelectBtns[i].disabled = locked;
    }
    for (let i = 0; i < priorityReopenBtns.length; i += 1) {
      priorityReopenBtns[i].disabled = locked;
    }
    if (suggestBar) suggestBar.hidden = mode !== 'new';
    if (suggestCodesBtn) suggestCodesBtn.disabled = locked || mode !== 'new';
    if (factsCtl && typeof factsCtl.refresh === 'function') {
      factsCtl.refresh(selectedRecord, mode, locked);
    }
    if (toolsCtl && typeof toolsCtl.refresh === 'function') {
      toolsCtl.refresh(readState(), selectedRecord, mode);
    }
  }

  function invalidatePreview() {
    planSeq += 1;
    planBusy = false;
    planRev = null;
    preview = null;
    lastPlanCmd = null;
    consented = false;
    consentBox.checked = false;
    previewPanel.hidden = true;
    savePanel.hidden = true;
    previewLabel.textContent = '';
    previewQuoteWrap.input.value = '';
    previewReplyWrap.input.value = '';
    noSaveNote.textContent = '';
    clearNode(previewCompare);
    clearNode(previewFlags);
    syncButtonsDisabled();
  }

  function renderModeUI() {
    const lockedNow = isBusy();
    if (suggestBar) suggestBar.hidden = mode !== 'new';
    if (suggestCodesBtn) suggestCodesBtn.disabled = lockedNow || mode !== 'new';
    if (factsCtl && typeof factsCtl.refresh === 'function') {
      factsCtl.refresh(selectedRecord, mode, lockedNow);
    }
    if (toolsCtl && typeof toolsCtl.refresh === 'function') {
      toolsCtl.refresh(readState(), selectedRecord, mode);
    }
    for (let i = 0; i < tabDefs.length; i += 1) {
      const k = tabDefs[i].key;
      const active = k === mode;
      const b = tabBtns[k];
      b.setAttribute('class', active ? 'sdz-btn sdz-main' : 'sdz-btn');
      try { b.className = active ? 'sdz-btn sdz-main' : 'sdz-btn'; } catch (_) {}
      b.setAttribute('aria-selected', active ? 'true' : 'false');
      b.setAttribute('tabindex', active ? '0' : '-1');
    }
    if (mode === 'read' && selectedRecord) {
      syncRecordFields(selectedRecord, readState());
    }
    const showSelection = mode !== 'new' && Boolean(selectedRecord);
    selectionBar.hidden = !showSelection;
    selectionNote.textContent = showSelection
      ? '지금 ' + selectedRecord.alias + ' (' + selectedRecord.code + ') 거래를 보고 있습니다. 다른 손님의 새 거래는 여기서 시작합니다.'
      : '';
    const lockIds = mode !== 'new' && Boolean(selectedRecord);
    const lockRead = mode === 'read';
    aliasField.input.readOnly = lockIds;
    codeField.input.readOnly = lockIds;
    feeField.input.readOnly = lockRead;
    discountField.input.readOnly = lockRead;
    paidField.input.readOnly = lockRead;
    dueField.input.readOnly = lockRead;
    if (mode === 'new') {
      modeGuide.textContent = '새 거래의 금액을 계산하고 내부 확인일을 정합니다. 같은 손님의 다른 주문이라도 새 거래 코드를 구분해 입력해 주세요.';
    } else if (mode === 'read') {
      modeGuide.textContent = '선택한 이전 거래 원본과 위쪽 문의 본문만 활용해 잔금이나 진행 상태를 안내합니다. 단가와 수량을 바꾸려면 조건 변경 견적을 선택하세요.';
    } else {
      modeGuide.textContent = '위쪽 견적 입력칸의 새 품목, 단가, 수량, 단위를 읽어 변경 견적을 계산합니다. 새 수량과 단가, 단위를 모두 직접 확인해 주세요.';
    }
    renderEditDiff();
  }

  function renderEditDiff() {
    clearNode(editDiffBox);
    if (mode !== 'edit') {
      editDiffBox.hidden = true;
      return;
    }
    editDiffBox.hidden = false;
    editDiffBox.appendChild(mk(doc, 'strong', 'sdz-note', 'edit-diff-title', '조건 변경안 요약 및 이전 거래와 차이'));
    const q = readFields();
    if (!selectedRecord) {
      editDiffBox.appendChild(mk(doc, 'p', 'sdz-note', '', '이전 거래 목록에서 변경할 거래를 먼저 직접 선택해 주세요.'));
      return;
    }
    if (!q) {
      editDiffBox.appendChild(mk(doc, 'p', 'sdz-note', '', '위쪽 견적 입력칸의 품목, 단가, 수량, 단위를 바르게 입력해 주세요.'));
      return;
    }
    const prevBase = typeof selectedRecord.price === 'number' && typeof selectedRecord.qty === 'number'
      ? selectedRecord.price * selectedRecord.qty : null;
    const nextBase = typeof q.price === 'number' && typeof q.qty === 'number'
      ? q.price * q.qty : null;
    editDiffBox.appendChild(mk(doc, 'p', 'sdz-note', '', '품목: 이전 ' + (selectedRecord.product || '미입력') + ', 새 입력 ' + (q.product || '미입력')));
    editDiffBox.appendChild(mk(doc, 'p', 'sdz-note', '', '단가와 단위: 이전 ' + fmtWon(selectedRecord.price) + ' (' + (selectedRecord.unit || '단위 없음') + '), 새 입력 ' + fmtWon(q.price) + ' (' + (q.unit || '단위 미입력') + ')'));
    editDiffBox.appendChild(mk(doc, 'p', 'sdz-note', '', '수량: 이전 ' + (selectedRecord.qty ?? '미입력') + ', 새 입력 ' + (q.qty ?? '수량 필수 입력 필요')));
    const prevTerms = String(selectedRecord.terms || '').trim();
    const nextTerms = String(q.terms || '').trim();
    editDiffBox.appendChild(mk(doc, 'p', 'sdz-note', '', '거래 조건: 이전 ' + (prevTerms || '별도 조건 없음') + ', 새 입력 ' + (nextTerms || '별도 조건 없음') + ' (' + (prevTerms === nextTerms ? '차이 없음' : '변경됨') + ')'));
    if (prevBase !== null && nextBase !== null) {
      const diff = nextBase - prevBase;
      const diffLabel = diff === 0 ? '차이 없음' : (diff > 0 ? '+' + fmtWon(diff) : fmtWon(diff));
      editDiffBox.appendChild(mk(doc, 'p', 'sdz-note', '', '상품 금액 비교: 이전 ' + fmtWon(prevBase) + ', 새 입력 ' + fmtWon(nextBase) + ' (' + diffLabel + ')'));
    }
  }

  function renderSelectedDetail() {
    pendingConfirm = '';
    confirmBox.hidden = true;
    confirmText.textContent = '';
    clearNode(selectedSummary);
    if (!selectedRecord) {
      selectedBox.hidden = true;
      exportTargetNote.textContent = '백업할 거래를 목록에서 먼저 선택해 주세요.';
      syncButtonsDisabled();
      return;
    }
    const r = selectedRecord;
    selectedBox.hidden = false;
    exportTargetNote.textContent = '선택된 백업 대상: 고객 별칭 ' + r.alias + ', 거래 코드 ' + r.code;
    selectedSummary.appendChild(mk(doc, 'strong', 'sdz-note', '', '선택한 이전 거래 요약 (' + r.alias + ' / ' + r.code + ')'));
    selectedSummary.appendChild(mk(doc, 'p', 'sdz-note', '', '품목과 수량: ' + (r.product || '') + ' ' + (r.qty ?? '') + (r.unit || '') + ', 단가 ' + fmtWon(r.price)));
    selectedSummary.appendChild(mk(doc, 'p', 'sdz-note', '', '조건: ' + (r.terms || '별도 조건 없음') + ', 옵션 ' + fmtWon(r.fee) + ', 할인 ' + fmtWon(r.discount)));
    selectedSummary.appendChild(mk(doc, 'p', 'sdz-note', '', '총액 ' + fmtWon(r.total) + ', 선입금 ' + fmtWon(r.paid) + ', 잔금 ' + fmtWon(r.left) + ', 내부 확인일 ' + (r.due || '미지정')));
    const markName = r.mark ? (MARK_LABELS[r.mark] || r.mark) : '미기록';
    const scheduleNote = r.taskId ? '예정 일정 있음' : '남은 일정 없는 완료 건';
    selectedSummary.appendChild(mk(doc, 'p', 'sdz-note', '', '사용 기록: ' + markName + ', 일정 상태: ' + scheduleNote));
    const factsSummary = factsCtl && typeof factsCtl.describe === 'function' ? factsCtl.describe(r.facts) : '';
    if (factsSummary) {
      selectedSummary.appendChild(mk(doc, 'p', 'sdz-note', '', String(factsSummary)));
    }
    undoOpenBtn.hidden = !r.undo;
    deleteOpenBtn.hidden = Boolean(r.taskId);
    syncButtonsDisabled();
  }

  function syncRecordFields(rec, st) {
    aliasField.input.value = rec.alias || '';
    codeField.input.value = rec.code || '';
    feeField.input.value = String(typeof rec.fee === 'number' ? rec.fee : 0);
    discountField.input.value = String(typeof rec.discount === 'number' ? rec.discount : 0);
    paidField.input.value = rec.paid === null || rec.paid === undefined ? '' : String(rec.paid);
    dueField.input.value = rec.due || (st && st.today ? st.today : '');
  }

  /* 조건 변경 견적에서 나오며 빌린 칸을 돌려준 사실. 문의 본문은 그사이 글이 달라져 실제로 되돌린 때만 말한다 */
  function returnedNote(back) {
    if (!back || !back.fields) return '';
    return (back.inquiry ? '위쪽 견적칸과 문의 본문은' : '위쪽 견적칸은') + ' 조건 변경 견적을 열기 전 내용으로 되돌렸습니다.';
  }
  const withReturned = (msg, back) => [msg, returnedNote(back)].filter(Boolean).join(' ');

  function selectRecord(rec, targetMode) {
    if (!rec) return null;
    reqSeq += 1;
    if (activeWriteReq) {
      activeWriteReq = 0;
      writeBusy = false;
    }
    clearBackupBoxes();
    invalidatePreview();
    selectedRecord = rec;
    syncRecordFields(rec, readState());
    const nextMode = targetMode || 'read';
    // 조건 변경 견적에서 다른 거래나 답장 화면으로 옮기면 빌려 쓴 위쪽 견적칸을 그 전에 적던 값으로 돌려준다(12-17 재개 화면 검수 A1)
    const back = nextMode !== 'edit' && typeof ctx.release === 'function' ? ctx.release() : null;
    mode = nextMode;
    renderModeUI();
    renderSelectedDetail();
    return back;
  }

  function backToNew() {
    reqSeq += 1;
    if (activeWriteReq) {
      activeWriteReq = 0;
      writeBusy = false;
    }
    clearBackupBoxes();
    invalidatePreview();
    selectedRecord = null;
    mode = 'new';
    aliasField.input.value = '';
    codeField.input.value = '';
    feeField.input.value = '0';
    discountField.input.value = '0';
    paidField.input.value = '';
    const st = readState();
    dueField.input.value = st && st.today ? st.today : '';
    if (factsCtl && typeof factsCtl.reset === 'function') factsCtl.reset();
    // 조건 변경 견적이 빌려 간 위쪽 견적칸을 돌려받는다(앞 거래의 품목과 단가, 단위가 다음 손님 거래에 남지 않게)
    const back = typeof ctx.release === 'function' ? ctx.release() : null;
    renderModeUI();
    renderSelectedDetail();
    return back;
  }

  function backToNewWithNotice() {
    const back = backToNew();
    workPanel.hidden = false;
    openWorkBtn.setAttribute('aria-expanded', 'true');
    if (back && back.loaded) {
      notify('새 거래 등록으로 돌아갔습니다. '
        + (back.inquiry ? '문의 본문은 조건 변경 견적을 열기 전 내용으로 되돌렸습니다. ' : '')
        + '위쪽 견적칸에는 직접 불러온 이전 거래 조건이 그대로 있으니 새 손님에 맞게 확인해 주세요.');
    } else if (back && back.fields) {
      notify(withReturned('새 거래 등록으로 돌아갔습니다.', back));
    } else {
      notify('이전 거래 선택을 해제하고 새 거래 등록 상태로 돌아갔습니다.');
    }
  }

  function renderBookList(keepMode) {
    clearNode(caseList);
    caseSelectBtns = [];
    const st = readState();
    const book = st && Array.isArray(st.book) ? st.book : [];
    if (!keepMode) {
      const stillThere = selectedRecord
        ? book.find((r) => r && r.alias === selectedRecord.alias && r.code === selectedRecord.code) || null
        : null;
      if (stillThere) {
        selectedRecord = stillThere;
        if (mode === 'read') syncRecordFields(stillThere, st);
      } else if (selectedRecord || mode !== 'new') {
        clearBackupBoxes();
        invalidatePreview();
        selectedRecord = null;
        mode = 'new';
        aliasField.input.value = '';
        codeField.input.value = '';
        feeField.input.value = '0';
        discountField.input.value = '0';
        paidField.input.value = '';
        dueField.input.value = st && st.today ? st.today : '';
        // 고른 거래가 목록에서 사라져 새 거래로 돌아갈 때도 그 거래의 약속과 빌린 견적칸을 남기지 않는다
        if (factsCtl && typeof factsCtl.reset === 'function') factsCtl.reset();
        if (typeof ctx.release === 'function') ctx.release();
        renderModeUI();
        renderSelectedDetail();
      }
    }
    const q = (searchField.input.value || '').trim().toLowerCase();
    const sorted = book.slice().sort((a, b) => {
      const ap = a && (a.mark === 'held' || a.mark === 'help') ? 0 : 1;
      const bp = b && (b.mark === 'held' || b.mark === 'help') ? 0 : 1;
      return ap - bp;
    });
    const matched = sorted.filter((r) => {
      if (!r) return false;
      if (!q) return true;
      return String(r.alias || '').toLowerCase().includes(q) || String(r.code || '').toLowerCase().includes(q);
    });
    if (matched.length === 0) {
      caseList.appendChild(mk(doc, 'p', 'sdz-note', 'case-empty', book.length === 0 ? '저장된 이전 거래가 없습니다. 새 거래 등록으로 첫 업무를 시작해 보세요.' : '검색어와 일치하는 거래가 없습니다.'));
      return;
    }
    for (let i = 0; i < matched.length; i += 1) {
      const r = matched[i];
      const item = mk(doc, 'div', 'sst-box', 'case-item');
      const badge = r.mark ? ' [' + (MARK_LABELS[r.mark] || r.mark) + ']' : '';
      item.appendChild(mk(doc, 'p', 'sdz-note', '', '별칭 ' + r.alias + ', 코드 ' + r.code + badge + ', 품목 ' + (r.product || '') + ', 총액 ' + fmtWon(r.total) + ', 잔금 ' + fmtWon(r.left) + ', 내부 확인일 ' + (r.due || '미지정')));
      const row = mk(doc, 'div', 'sdz-actions');
      const selBtn = mk(doc, 'button', 'sdz-btn', 'select-case', '이 거래 선택');
      selBtn.disabled = isBusy();
      caseSelectBtns.push(selBtn);
      selBtn.addEventListener('click', () => {
        if (!isLive() || isBusy()) return;
        const back = selectRecord(r);
        workPanel.hidden = false;
        openWorkBtn.setAttribute('aria-expanded', 'true');
        notify(withReturned('고객 별칭 ' + r.alias + ', 거래 코드 ' + r.code + ' 건을 선택했습니다.', back));
      });
      row.appendChild(selBtn);
      item.appendChild(row);
      caseList.appendChild(item);
    }
  }

  function renderPriority(book) {
    clearNode(priorityBox);
    priorityReopenBtns = [];
    const urgent = book.filter((r) => r && (r.mark === 'held' || r.mark === 'help'));
    if (urgent.length === 0) {
      priorityBox.hidden = true;
      return;
    }
    priorityBox.hidden = false;
    priorityBox.appendChild(mk(doc, 'strong', 'sdz-note', '', '우선 확인할 보류 및 지원 필요 거래 (' + urgent.length + '건)'));
    for (let i = 0; i < urgent.length; i += 1) {
      const r = urgent[i];
      const row = mk(doc, 'div', 'sdz-actions');
      row.appendChild(mk(doc, 'span', 'sdz-note', '', '[' + (MARK_LABELS[r.mark] || r.mark) + '] ' + r.alias + ' / ' + r.code + ' (' + (r.product || '') + ', 내부 확인일 ' + (r.due || '미지정') + ')'));
      const reopenBtn = mk(doc, 'button', 'sdz-btn', 'reopen-case', '다시 열기');
      reopenBtn.disabled = isBusy();
      priorityReopenBtns.push(reopenBtn);
      reopenBtn.addEventListener('click', () => {
        if (!isLive() || isBusy()) return;
        lookupPanel.hidden = false;
        workPanel.hidden = false;
        openLookupBtn.setAttribute('aria-expanded', 'true');
        openWorkBtn.setAttribute('aria-expanded', 'true');
        const back = selectRecord(r, 'read');
        notify(withReturned('예외로 표시된 ' + r.alias + ' / ' + r.code + ' 거래를 다시 열었습니다.', back));
      });
      row.appendChild(reopenBtn);
      priorityBox.appendChild(row);
    }
  }

  function renderStatBox(host, title, stat) {
    clearNode(host);
    host.appendChild(mk(doc, 'strong', 'sdz-note', '', title));
    if (!stat || typeof stat !== 'object') {
      host.appendChild(mk(doc, 'p', 'sdz-note', '', '아직 집계된 기록이 없습니다.'));
      return;
    }
    const used = Number(stat.used || 0);
    const edited = Number(stat.edited || 0);
    const held = Number(stat.held || 0);
    const help = Number(stat.help || 0);
    const reused = Number(stat.reused || 0);
    const done = Number(stat.done || 0);
    const samples = Number(stat.samples || 0);
    const minutes = Number(stat.minutes || 0);
    const totalCount = used + edited + held + help + reused + done + samples;
    host.appendChild(mk(doc, 'p', 'sdz-note', '', '원안 그대로 ' + used + '건, 직접 수정 ' + edited + '건, 재사용 ' + reused + '건'));
    host.appendChild(mk(doc, 'p', 'sdz-note', '', '보류 ' + held + '건, 지원 필요 ' + help + '건, 완료 ' + done + '건'));
    if (totalCount === 0) {
      host.appendChild(mk(doc, 'p', 'sdz-note', '', '기록된 작업이 없습니다. 실제 작업 전에는 절약 시간이나 성과를 추정하지 않습니다.'));
    } else if (samples === 0) {
      host.appendChild(mk(doc, 'p', 'sdz-note', '', '시간 표본 0건 (시간 표본이 없어 절약 시간을 추정하지 않습니다)'));
    } else {
      const timeSummary = minutes > 0
        ? '절약 시간 ' + minutes + '분'
        : minutes < 0
          ? '더 걸린 시간 ' + Math.abs(minutes) + '분'
          : '시간 차이 없음';
      host.appendChild(mk(doc, 'p', 'sdz-note', '', '시간 표본 ' + samples + '건, ' + timeSummary));
    }
  }

  function renderState(st) {
    if (!st || typeof st !== 'object') {
      summaryLine.textContent = '저장 기록을 불러오는 중입니다. 지연되면 최신 기록 다시 읽기를 눌러 주세요.';
      priorityBox.hidden = true;
      clearNode(caseList);
      renderStatBox(statsWeekBox, '최근 7일 사용 기록', null);
      renderStatBox(statsMonthBox, '최근 30일 사용 기록', null);
      syncButtonsDisabled();
      return;
    }
    const book = Array.isArray(st.book) ? st.book : [];
    const tasks = Array.isArray(st.tasks) ? st.tasks : [];
    const urgentCount = book.filter((r) => r && (r.mark === 'held' || r.mark === 'help')).length;
    summaryLine.textContent = '기준일 ' + (st.today || '미지정') + ', 저장 거래 ' + book.length + '건, 예정 일정 ' + tasks.length + '건, 우선 확인 예외 ' + urgentCount + '건';
    if (!selectedRecord && !dueField.input.value && st.today) dueField.input.value = st.today;
    if (!restoreDueField.input.value && st.today) restoreDueField.input.value = st.today;
    if ((exportDoneRev !== null && exportDoneRev !== st.rev) || (activeExportReq && exportRev !== st.rev)) {
      invalidateExport();
    }
    if (selectedRecord) {
      const refreshed = book.find((r) => r && r.alias === selectedRecord.alias && r.code === selectedRecord.code) || null;
      if (refreshed) {
        const prev = selectedRecord;
        const sameTerms =
          (prev.product || '') === (refreshed.product || '') &&
          (prev.price ?? null) === (refreshed.price ?? null) &&
          (prev.qty ?? null) === (refreshed.qty ?? null) &&
          (prev.unit || '') === (refreshed.unit || '') &&
          (prev.terms || '') === (refreshed.terms || '') &&
          (typeof prev.fee === 'number' ? prev.fee : 0) === (typeof refreshed.fee === 'number' ? refreshed.fee : 0) &&
          (typeof prev.discount === 'number' ? prev.discount : 0) === (typeof refreshed.discount === 'number' ? refreshed.discount : 0) &&
          (prev.paid ?? null) === (refreshed.paid ?? null) &&
          (prev.total ?? null) === (refreshed.total ?? null) &&
          (prev.left ?? null) === (refreshed.left ?? null) &&
          (prev.due || '') === (refreshed.due || '') &&
          (prev.industry || '') === (refreshed.industry || '') &&
          (prev.tone || '') === (refreshed.tone || '') &&
          (prev.brand || '') === (refreshed.brand || '') &&
          ((prev.facts && prev.facts.wish) || '') === ((refreshed.facts && refreshed.facts.wish) || '') &&
          ((prev.facts && prev.facts.requested) ?? null) === ((refreshed.facts && refreshed.facts.requested) ?? null) &&
          ((prev.facts && prev.facts.promised) || '') === ((refreshed.facts && refreshed.facts.promised) || '') &&
          ((prev.facts && prev.facts.revisions) ?? null) === ((refreshed.facts && refreshed.facts.revisions) ?? null) &&
          ((prev.facts && prev.facts.payBy) || '') === ((refreshed.facts && refreshed.facts.payBy) || '') &&
          ((prev.facts && prev.facts.stage) || '') === ((refreshed.facts && refreshed.facts.stage) || '');
        const preserveEdit = mode === 'edit' && sameTerms;
        invalidatePreview();
        selectedRecord = refreshed;
        if (preserveEdit) {
          aliasField.input.value = refreshed.alias || '';
          codeField.input.value = refreshed.code || '';
        } else {
          syncRecordFields(refreshed, st);
        }
        renderSelectedDetail();
        renderModeUI();
        if (mode === 'edit' && !sameTerms) {
          notify('선택한 거래의 원본 조건이 바뀌어 입력칸을 최신 기록으로 동기화했습니다.');
        }
      } else {
        // 다른 창에서 지워 고른 거래가 사라졌다. 적던 자리가 바뀐 까닭과 돌려준 칸을 말한다
        const gone = selectedRecord;
        const back = backToNew();
        notify(withReturned('선택한 거래(' + gone.alias + ' / ' + gone.code + ')가 저장 목록에 없어 새 거래 등록으로 돌아갔습니다.', back));
      }
    } else {
      exportTargetNote.textContent = '백업할 거래를 목록에서 먼저 선택해 주세요.';
    }
    renderPriority(book);
    renderBookList();
    renderStatBox(statsWeekBox, '최근 7일 사용 기록', st.week);
    renderStatBox(statsMonthBox, '최근 30일 사용 기록', st.month30);
  }

  let reloadSeq = 0;
  async function safeReload(receipt) {
    if (!isLive()) return false;
    const myReload = ++reloadSeq;
    const startReq = reqSeq;
    if (typeof ctx.reload === 'function') {
      let reloadRes;
      try {
        reloadRes = await ctx.reload(receipt);
      } catch (_) {
        if (isLive() && myReload === reloadSeq && startReq === reqSeq) notify(FALLBACK_GUIDE);
        return false;
      }
      if (!isLive() || myReload !== reloadSeq || startReq !== reqSeq) return false;
      if (reloadRes === false || (reloadRes && typeof reloadRes === 'object' && reloadRes.ok === false)) {
        update();
        notify(FALLBACK_GUIDE);
        return false;
      }
    }
    if (!isLive()) return false;
    update();
    const st = readState();
    if (!st || typeof st !== 'object') {
      notify(FALLBACK_GUIDE);
      return false;
    }
    return true;
  }

  async function handleFailure(res, checkAlias, checkCode, dupMsg) {
    if (!isLive()) return;
    const code = res && res.code ? res.code : 'NETWORK';
    if (code === 'ACCOUNT_CHANGED') {
      reset();
      notify(ERROR_MESSAGES.ACCOUNT_CHANGED);
      return;
    }
    if (checkAlias && checkCode && (code === 'DUPLICATE' || code === 'STALE' || code === 'VERSION_CONFLICT' || code === 'NETWORK' || Boolean(res && res.transient))) {
      const startReq = reqSeq;
      const reloaded = await safeReload();
      if (!isLive() || startReq !== reqSeq) return;
      if (reloaded) {
        const st = readState();
        const book = st && Array.isArray(st.book) ? st.book : [];
        const found = book.find((r) => r && r.alias === checkAlias && r.code === checkCode);
        if (found) {
          invalidatePreview();
          const back = selectRecord(found, 'read');
          notify(withReturned('최신 기록을 다시 조회한 결과 같은 고객 별칭과 거래 코드(' + checkAlias + ' / ' + checkCode + ')가 이미 저장되어 있습니다. 중복 저장하지 않도록 내용을 확인해 주세요.', back));
          return;
        }
      }
    }
    notify(code === 'DUPLICATE' && dupMsg ? dupMsg : (ERROR_MESSAGES[code] || FALLBACK_GUIDE));
  }

  function renderPreview(desk, cmd) {
    preview = desk;
    lastPlanCmd = cmd;
    consented = false;
    consentBox.checked = false;
    previewPanel.hidden = false;
    previewLabel.textContent = (desk.label || '미리보기 결과') + (desk.ready ? ' (검토 가능)' : ' (보류 또는 추가 확인)');
    const prev = desk.previous || selectedRecord;
    const shownDue = cmd.mode === 'read' && prev ? (prev.due || '미지정') : cmd.due;
    const qLines = [];
    if (desk.quote) qLines.push(String(desk.quote));
    // 금액이 나온 요약에는 합계, 남은 금액, 내부 확인일이 이미 있다. 금액을 내지 못한 때만 지금 아는 만큼을 덧붙인다
    if (!desk.quote || typeof desk.total !== 'number') {
      qLines.push('총액: ' + fmtWon(desk.total) + ', 잔금: ' + fmtWon(desk.left) + ', 내부 확인일: ' + shownDue);
    }
    previewQuoteWrap.input.value = qLines.join('\n');

    clearNode(previewCompare);
    previewCompare.appendChild(mk(doc, 'strong', 'sdz-note', '', '기존 거래 내역 및 금액 비교'));
    if (prev) {
      previewCompare.appendChild(mk(doc, 'p', 'sdz-note', '', '기존 거래: ' + (prev.product || '') + ' ' + (prev.qty ?? '') + (prev.unit || '') + ', 단가 ' + fmtWon(prev.price) + ', 옵션 ' + fmtWon(prev.fee) + ', 할인 ' + fmtWon(prev.discount)));
      previewCompare.appendChild(mk(doc, 'p', 'sdz-note', '', '기존 금액: 총액 ' + fmtWon(prev.total) + ', 잔금 ' + fmtWon(prev.left) + ', 내부 확인일 ' + (prev.due || '미지정')));
      const diffText = typeof desk.total === 'number' && typeof prev.total === 'number'
        ? (desk.total - prev.total >= 0 ? '+' + fmtWon(desk.total - prev.total) : fmtWon(desk.total - prev.total))
        : '비교 불가';
      previewCompare.appendChild(mk(doc, 'p', 'sdz-note', '', '이번 계산 결과: 총액 ' + fmtWon(desk.total) + ' (차이 ' + diffText + '), 잔금 ' + fmtWon(desk.left) + ', 내부 확인일 ' + shownDue));
      const prevFactsNote = factsCtl && typeof factsCtl.describe === 'function' ? factsCtl.describe(prev.facts) : '';
      if (prevFactsNote) {
        previewCompare.appendChild(mk(doc, 'p', 'sdz-note', '', '기존 거래 약속: ' + String(prevFactsNote)));
      }
    } else {
      previewCompare.appendChild(mk(doc, 'p', 'sdz-note', '', '이전 거래가 없는 새 등록 건입니다. 옵션 ' + fmtWon(cmd.fee) + ', 할인 ' + fmtWon(cmd.discount) + ', 총액 ' + fmtWon(desk.total) + ', 잔금 ' + fmtWon(desk.left)));
    }

    clearNode(previewFlags);
    const flags = Array.isArray(desk.flags) ? desk.flags : [];
    previewFlags.appendChild(mk(doc, 'strong', 'sdz-note', '', '주의 및 확인 사항'));
    if (flags.length === 0) {
      previewFlags.appendChild(mk(doc, 'p', 'sdz-note', '', '추가 주의사항이 없습니다. 실제 전달 전 답장 문구를 직접 확인해 주세요.'));
    } else {
      for (let i = 0; i < flags.length; i += 1) {
        previewFlags.appendChild(mk(doc, 'p', 'sdz-note', '', String(flags[i])));
      }
    }
    previewReplyWrap.input.value = typeof desk.reply === 'string' ? desk.reply : '';
    if (desk.canSave && desk.ticket) {
      savePanel.hidden = false;
      noSaveNote.textContent = '아래 동의 항목을 선택한 뒤 저장하면 거래 기준과 내부 확인일만 기록됩니다.';
    } else {
      savePanel.hidden = true;
      noSaveNote.textContent = '단순 금액 확인이거나 보류 상태여서 새로 저장하지 않습니다. 답장 초안만 검토해 활용해 주세요.';
    }
    syncButtonsDisabled();
  }

  openWorkBtn.addEventListener('click', () => {
    if (!isLive()) return;
    clearBackupBoxes();
    const next = workPanel.hidden;
    workPanel.hidden = !next;
    openWorkBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
    renderModeUI();
  });

  openLookupBtn.addEventListener('click', () => {
    if (!isLive()) return;
    clearBackupBoxes();
    const next = lookupPanel.hidden;
    lookupPanel.hidden = !next;
    openLookupBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
  });

  toggleStatsBtn.addEventListener('click', () => {
    if (!isLive()) return;
    clearBackupBoxes();
    const next = statsPanel.hidden;
    statsPanel.hidden = !next;
    toggleStatsBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
  });

  toggleBackupBtn.addEventListener('click', () => {
    if (!isLive()) return;
    clearBackupBoxes();
    const next = backupPanel.hidden;
    backupPanel.hidden = !next;
    toggleBackupBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
  });

  reloadBtn.addEventListener('click', async () => {
    if (!isLive() || writeBusy) return;
    const startReq = reqSeq;
    notify('최신 저장 기록을 다시 불러오고 있습니다.');
    const reloaded = await safeReload();
    if (reloaded && isLive() && startReq === reqSeq) notify('최신 저장 기록을 확인했습니다.');
  });

  searchField.input.addEventListener('input', () => {
    if (!isLive()) return;
    renderBookList(true);
  });

  backNewBtn.addEventListener('click', () => {
    if (!isLive() || isBusy()) return;
    backToNewWithNotice();
  });

  for (let i = 0; i < tabDefs.length; i += 1) {
    const k = tabDefs[i].key;
    tabBtns[k].addEventListener('click', () => {
      if (!isLive() || isBusy()) return;
      if (k === 'new' && selectedRecord) {
        backToNewWithNotice();
        return;
      }
      if (k === mode) return;
      clearBackupBoxes();
      invalidatePreview();
      // 조건 변경 견적에서 답장 화면으로 옮기면 빌려 쓴 위쪽 견적칸을 돌려준다(12-17 재개 화면 검수 A1)
      const back = mode === 'edit' && k !== 'edit' && typeof ctx.release === 'function' ? ctx.release() : null;
      const enteringEdit = k === 'edit' && Boolean(selectedRecord);
      if (enteringEdit && typeof ctx.load === 'function') {
        ctx.load(selectedRecord, { borrow: true });
      }
      mode = k;
      renderModeUI();
      const returned = returnedNote(back);
      if (returned) notify(returned);
      if (enteringEdit) {
        notify('선택한 거래(' + selectedRecord.alias + ' / ' + selectedRecord.code + ')의 이전 조건을 위쪽 품목, 단가, 수량, 단위, 조건 칸에 다시 불러왔습니다. 문의 본문은 그대로 유지됩니다. 조건 변경 견적에서 나가면 위쪽 견적칸과 문의 본문은 열기 전 내용으로 돌아갑니다.');
      }
    });
    tabBtns[k].addEventListener('keydown', (ev) => {
      if (!isLive() || isBusy() || !ev) return;
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      const dir = ev.key === 'ArrowRight' ? 1 : -1;
      const nextIdx = (i + dir + tabDefs.length) % tabDefs.length;
      const nextBtn = tabBtns[tabDefs[nextIdx].key];
      nextBtn.click && nextBtn.click();
      if (typeof nextBtn.focus === 'function') nextBtn.focus();
    });
  }

  const watchedInputs = [aliasField.input, codeField.input, feeField.input, discountField.input, paidField.input, dueField.input];
  for (let i = 0; i < watchedInputs.length; i += 1) {
    const onEdit = () => {
      if (!isLive()) return;
      invalidatePreview();
      renderEditDiff();
    };
    watchedInputs[i].addEventListener('input', onEdit);
    watchedInputs[i].addEventListener('change', onEdit);
  }

  const onSourceInput = () => {
    if (!isLive()) return;
    invalidatePreview();
    renderEditDiff();
  };
  for (let i = 0; i < sources.length; i += 1) {
    if (sources[i] && typeof sources[i].addEventListener === 'function') {
      sources[i].addEventListener('input', onSourceInput);
      sources[i].addEventListener('change', onSourceInput);
    }
  }

  consentBox.addEventListener('click', () => {
    if (!isLive()) return;
    const domVal = Boolean(consentBox.checked);
    consented = domVal !== consented ? domVal : !consented;
    consentBox.checked = consented;
  });
  consentBox.addEventListener('change', () => {
    if (!isLive()) return;
    consented = Boolean(consentBox.checked);
  });

  planBtn.addEventListener('click', async () => {
    if (!isLive() || planBusy || writeBusy) return;
    const st = readState();
    if (!st || st.rev === undefined || st.rev === null) {
      notify('저장 기록이 아직 준비되지 않았습니다. 최신 기록 다시 읽기를 먼저 눌러 주세요.');
      return;
    }
    if (mode !== 'new') {
      const book = Array.isArray(st.book) ? st.book : null;
      const orig = selectedRecord && book
        ? book.find((r) => r && r.alias === selectedRecord.alias && r.code === selectedRecord.code) || null
        : selectedRecord;
      if (!orig) {
        if (selectedRecord) backToNew();
        notify('이전 거래 목록에서 대상 거래를 먼저 직접 선택해 주세요.');
        return;
      }
      selectedRecord = orig;
      aliasField.input.value = orig.alias || '';
      codeField.input.value = orig.code || '';
    }
    const alias = (mode !== 'new' ? selectedRecord.alias || '' : aliasField.input.value || '').trim();
    const code = (mode !== 'new' ? selectedRecord.code || '' : codeField.input.value || '').trim();
    if (!ID_RE.test(alias) || !ID_RE.test(code)) {
      notify('고객 별칭과 거래 코드는 영문으로 시작하는 2~18자 영문, 숫자, 하이픈 코드만 입력해 주세요.');
      return;
    }
    const useReadQuote = mode === 'read' && typeof ctx.readQuote === 'function';
    const quote = useReadQuote ? ctx.readQuote(selectedRecord) : readFields();
    if (!quote || typeof quote !== 'object') {
      notify(useReadQuote
        ? '위쪽 문의 입력칸에 빠지거나 잘못된 내용이 있습니다. 먼저 확인해 주세요.'
        : '위쪽 견적 입력칸에 빠지거나 잘못된 값이 있습니다. 먼저 확인해 주세요.');
      return;
    }
    if (quote.price !== null && (!Number.isSafeInteger(quote.price) || quote.price < 1 || quote.price > 1000000000)) {
      notify('위쪽 단가는 1원부터 10억 원 이하의 정수만 사용할 수 있습니다.');
      return;
    }
    if (quote.qty !== null && (!Number.isSafeInteger(quote.qty) || quote.qty < 1 || quote.qty > 1000)) {
      notify('위쪽 수량은 1부터 1000 이하의 정수만 사용할 수 있습니다.');
      return;
    }
    if (mode === 'edit' && (quote.price === null || quote.qty === null || !String(quote.unit || '').trim())) {
      notify('조건 변경 견적에서는 위쪽 단가, 수량, 단위를 모두 입력해 직접 확인해야 합니다.');
      return;
    }
    let feeRes;
    let discRes;
    let paidRes;
    let due;
    if (mode === 'read') {
      syncRecordFields(selectedRecord, st);
      feeRes = { ok: true, value: typeof selectedRecord.fee === 'number' ? selectedRecord.fee : 0 };
      discRes = { ok: true, value: typeof selectedRecord.discount === 'number' ? selectedRecord.discount : 0 };
      paidRes = { ok: true, value: typeof selectedRecord.paid === 'number' ? selectedRecord.paid : null };
      const rawDue = String(selectedRecord.due || '').trim();
      due = DATE_RE.test(rawDue) ? rawDue : String(st.today || rawDue).trim();
    } else {
      feeRes = parseStrictInt(feeField.input.value, false, ONE_TRILLION);
      if (!feeRes.ok) {
        notify('옵션 추가금은 쉼표나 소수점 없이 0원부터 1조 원 이하 정수로 적어 주세요.');
        return;
      }
      const baseAmount = typeof quote.price === 'number' && typeof quote.qty === 'number' ? quote.price * quote.qty : null;
      const maxDisc = baseAmount !== null ? baseAmount + feeRes.value : TWO_TRILLION;
      discRes = parseStrictInt(discountField.input.value, false, maxDisc);
      if (!discRes.ok) {
        notify('할인액은 쉼표나 음수 없이 상품 금액과 옵션 추가금 합계 이내의 정수로 적어 주세요.');
        return;
      }
      const maxPaid = baseAmount !== null ? Math.min(TWO_TRILLION, maxDisc - discRes.value) : TWO_TRILLION;
      paidRes = parseStrictInt(paidField.input.value, true, maxPaid);
      if (!paidRes.ok) {
        notify('확인된 선입금은 공란으로 두거나 할인 후 금액 이내(최대 2조 원)의 정수로 적어 주세요.');
        return;
      }
      due = (dueField.input.value || '').trim();
      if (!DATE_RE.test(due)) {
        notify('내부 확인일을 연도 네 자리와 월, 일 형식으로 선택해 주세요.');
        return;
      }
      if (mode === 'edit' && st && st.today && due < st.today) {
        const [y, m, d] = due.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d));
        if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
          notify(selectedRecord && selectedRecord.due && selectedRecord.due < st.today
            ? '내부 확인일이 지난 거래입니다. 조건을 바꾸려면 내부 확인일을 오늘이나 그 뒤 날짜로 직접 바꿔 주세요.'
            : '조건을 바꿀 때 내부 확인일은 오늘이나 그 뒤 날짜로 직접 골라 주세요.');
          return;
        }
      }
    }

    let facts = null;
    if (mode !== 'read' && factsCtl && typeof factsCtl.value === 'function') {
      const rawFacts = factsCtl.value();
      if (!rawFacts || typeof rawFacts !== 'object') {
        invalidatePreview();
        notify('확정 납기, 포함 수정 횟수, 잔금일 또는 진행 단계 형식이 맞지 않습니다. 실제 달력 날짜(YYYY-MM-DD)와 0~100 사이 정수 횟수를 확인해 주세요.');
        return;
      }
      facts = { ...rawFacts };
    }

    invalidatePreview();
    const myReq = ++reqSeq;
    const myPlan = ++planSeq;
    planBusy = true;
    planRev = st.rev;
    syncButtonsDisabled();
    notify('금액과 답장 미리보기를 계산하고 있습니다.');

    const cmd = {
      op: 'planCase',
      rev: st.rev,
      mode,
      alias,
      code,
      quote,
      fee: feeRes.value,
      discount: discRes.value,
      paid: paidRes.value,
      due
    };
    if (mode !== 'read' && facts) {
      cmd.facts = facts;
    }
    if (typeof ctx.ask !== 'function') {
      planBusy = false;
      planRev = null;
      syncButtonsDisabled();
      notify(ERROR_MESSAGES.NOT_READY);
      return;
    }
    let res;
    try {
      res = await ctx.ask(cmd);
    } catch (_) {
      res = { ok: false, code: 'NETWORK', transient: false };
    }
    if (!isLive() || myReq !== reqSeq || myPlan !== planSeq) {
      if (myPlan === planSeq) {
        planBusy = false;
        planRev = null;
        if (isLive()) syncButtonsDisabled();
      }
      return;
    }
    if (res && !res.ok && res.transient) {
      try {
        res = await ctx.ask(cmd);
      } catch (_) {
        res = { ok: false, code: 'NETWORK', transient: false };
      }
      if (!isLive() || myReq !== reqSeq || myPlan !== planSeq) {
        if (myPlan === planSeq) {
          planBusy = false;
          planRev = null;
          if (isLive()) syncButtonsDisabled();
        }
        return;
      }
    }
    planBusy = false;
    planRev = null;
    syncButtonsDisabled();
    if (!res || !res.ok || !res.desk) {
      await handleFailure(res, '', '');
      return;
    }
    renderPreview(res.desk, cmd);
    notify('미리보기가 준비되었습니다. 금액 비교와 주의사항을 확인해 주세요.');
  });

  saveBtn.addEventListener('click', async () => {
    if (!isLive() || isBusy() || !preview || !preview.canSave || !preview.ticket || !lastPlanCmd) return;
    if (!consented || !consentBox.checked) {
      notify(ERROR_MESSAGES.CONSENT);
      return;
    }
    if (typeof ctx.ask !== 'function') {
      notify(ERROR_MESSAGES.NOT_READY);
      return;
    }
    const myReq = ++reqSeq;
    activeWriteReq = myReq;
    writeBusy = true;
    syncButtonsDisabled();
    const saveCmd = { ...lastPlanCmd, op: 'saveCase', ticket: preview.ticket, consent: true };
    const targetAlias = saveCmd.alias;
    const targetCode = saveCmd.code;
    notify('거래 기준과 내부 확인일을 저장하고 있습니다.');
    let res;
    try {
      res = await ctx.ask(saveCmd);
    } catch (_) {
      res = { ok: false, code: 'NETWORK', transient: false };
    }
    if (activeWriteReq === myReq) {
      activeWriteReq = 0;
      writeBusy = false;
    }
    if (!isLive() || myReq !== reqSeq) {
      if (isLive()) syncButtonsDisabled();
      return;
    }
    if (!res || !res.ok) {
      syncButtonsDisabled();
      const checkNewDup = saveCmd.mode === 'new';
      await handleFailure(res, checkNewDup ? targetAlias : '', checkNewDup ? targetCode : '');
      return;
    }
    invalidatePreview();
    const reloaded = await safeReload(res);
    if (!reloaded || !isLive() || myReq !== reqSeq) return;
    if (myReq !== reqSeq) return;
    const st = readState();
    const saved = st && Array.isArray(st.book)
      ? st.book.find((r) => r && r.alias === targetAlias && r.code === targetCode)
      : null;
    const back = saved ? selectRecord(saved, 'read') : backToNew();
    notify(withReturned('거래 기준과 내부 확인일을 저장했습니다. 외부 발송이나 결제는 되지 않으니 답장은 직접 전달해 주세요.', back));
  });

  loadFormBtn.addEventListener('click', () => {
    if (!isLive() || isBusy() || !selectedRecord) return;
    invalidatePreview();
    // 변경 견적 중에 다시 불러오면 빌린 칸을 그대로 쓰고, 이전 거래 답장 중에 불러오면 사람이 새 거래에 쓰려고 고른 것으로 본다
    if (typeof ctx.load === 'function') ctx.load(selectedRecord, { borrow: mode === 'edit' });
    renderEditDiff();
    notify('위쪽 품목, 단가, 수량, 단위, 조건 칸에 이전 거래 기준을 불러왔습니다. 문의 본문은 그대로 유지됩니다.');
  });

  async function runWriteOp(cmd, okMsg, clearSelectionOnOk) {
    if (!isLive() || isBusy()) return;
    if (typeof ctx.ask !== 'function') {
      notify(ERROR_MESSAGES.NOT_READY);
      return;
    }
    const hadTarget = Boolean(selectedRecord);
    const targetAlias = selectedRecord ? selectedRecord.alias : '';
    const targetCode = selectedRecord ? selectedRecord.code : '';
    const myReq = ++reqSeq;
    activeWriteReq = myReq;
    writeBusy = true;
    syncButtonsDisabled();
    let res;
    try {
      res = await ctx.ask(cmd);
    } catch (_) {
      res = { ok: false, code: 'NETWORK', transient: false };
    }
    if (activeWriteReq === myReq) {
      activeWriteReq = 0;
      writeBusy = false;
    }
    if (!isLive() || myReq !== reqSeq) {
      if (isLive()) syncButtonsDisabled();
      return;
    }
    syncButtonsDisabled();
    if (!res || !res.ok) {
      await handleFailure(res, '', '', cmd && cmd.op === 'markCase' ? '이미 표시된 사용 기록입니다. 최신 기록 다시 읽기로 현재 상태를 확인해 주세요.' : '');
      return;
    }
    const targetKept = hadTarget
      ? Boolean(selectedRecord && selectedRecord.alias === targetAlias && selectedRecord.code === targetCode)
      : !selectedRecord;
    if (!targetKept) {
      await safeReload();
      return;
    }
    const back = clearSelectionOnOk ? backToNew() : null;
    const postReq = reqSeq;
    const reloaded = await safeReload(res);
    const validAfter = clearSelectionOnOk
      ? !selectedRecord
      : (hadTarget
          ? Boolean(selectedRecord && selectedRecord.alias === targetAlias && selectedRecord.code === targetCode)
          : !selectedRecord);
    if (reloaded && isLive() && postReq === reqSeq && validAfter) notify(withReturned(okMsg, back));
  }

  for (let i = 0; i < markOrder.length; i += 1) {
    const mkKey = markOrder[i];
    markBtns[mkKey].addEventListener('click', () => {
      if (!isLive() || isBusy() || !selectedRecord || (mkKey !== 'reused' && selectedRecord.mark === mkKey)) return;
      const st = readState();
      if (!st || st.rev === undefined) {
        notify('최신 기록 다시 읽기를 먼저 실행해 주세요.');
        return;
      }
      runWriteOp(
        { op: 'markCase', rev: st.rev, alias: selectedRecord.alias, code: selectedRecord.code, mark: mkKey },
        '거래 사용 결과를 ' + MARK_LABELS[mkKey] + ' 상태로 기록했습니다.',
        false
      );
    });
  }

  undoOpenBtn.addEventListener('click', () => {
    if (!isLive() || isBusy() || !selectedRecord || !selectedRecord.undo) return;
    pendingConfirm = 'undo';
    confirmText.textContent = selectedRecord.alias + ' / ' + selectedRecord.code + ' 거래를 직전 금액과 내부 확인일로 되돌립니다. 계속할까요?';
    undoConfirmBtn.hidden = false;
    deleteConfirmBtn.hidden = true;
    confirmBox.hidden = false;
  });

  deleteOpenBtn.addEventListener('click', () => {
    if (!isLive() || isBusy() || !selectedRecord || selectedRecord.taskId) return;
    pendingConfirm = 'delete';
    confirmText.textContent = '남은 일정이 없는 완료 거래(' + selectedRecord.alias + ' / ' + selectedRecord.code + ') 1건을 삭제합니다. 계속할까요?';
    undoConfirmBtn.hidden = true;
    deleteConfirmBtn.hidden = false;
    confirmBox.hidden = false;
  });

  confirmCancelBtn.addEventListener('click', () => {
    if (!isLive() || isBusy()) return;
    pendingConfirm = '';
    confirmBox.hidden = true;
    confirmText.textContent = '';
  });

  undoConfirmBtn.addEventListener('click', () => {
    if (!isLive() || isBusy() || pendingConfirm !== 'undo' || !selectedRecord || !selectedRecord.undo) return;
    const st = readState();
    if (!st || st.rev === undefined) return;
    pendingConfirm = '';
    confirmBox.hidden = true;
    confirmText.textContent = '';
    invalidatePreview();
    runWriteOp(
      { op: 'undoCase', rev: st.rev, alias: selectedRecord.alias, code: selectedRecord.code, confirm: true },
      '선택한 거래를 직전 금액과 내부 확인일로 되돌렸습니다.',
      false
    );
  });

  deleteConfirmBtn.addEventListener('click', () => {
    if (!isLive() || isBusy() || pendingConfirm !== 'delete' || !selectedRecord || selectedRecord.taskId) return;
    const st = readState();
    if (!st || st.rev === undefined) return;
    pendingConfirm = '';
    confirmBox.hidden = true;
    confirmText.textContent = '';
    runWriteOp(
      { op: 'deleteCase', rev: st.rev, alias: selectedRecord.alias, code: selectedRecord.code, confirm: true },
      '완료된 거래 기록 1건을 삭제하고 목록을 갱신했습니다.',
      true
    );
  });

  exportBtn.addEventListener('click', async () => {
    if (!isLive() || isBusy()) return;
    if (!selectedRecord) {
      notify('백업할 거래를 목록에서 먼저 선택해 주세요.');
      return;
    }
    const st = readState();
    if (!st || st.rev === undefined || st.rev === null) {
      notify('저장 기록을 먼저 불러와 주세요.');
      return;
    }
    if (typeof ctx.ask !== 'function') {
      notify(ERROR_MESSAGES.NOT_READY);
      return;
    }
    const targetAlias = selectedRecord.alias;
    const targetCode = selectedRecord.code;
    const reqRev = st.rev;
    const reqSig = stateSig(st);
    exportPacketField.input.value = '';
    exportKeyField.input.value = '';
    exportDoneRev = null;
    const myReq = ++reqSeq;
    const myExport = ++exportSeq;
    activeWriteReq = myReq;
    activeExportReq = myReq;
    exportRev = reqRev;
    exportSig = reqSig;
    writeBusy = true;
    syncButtonsDisabled();
    let res;
    try {
      res = await ctx.ask({ op: 'exportCase', rev: reqRev, alias: targetAlias, code: targetCode, confirm: true });
    } catch (_) {
      res = { ok: false, code: 'NETWORK', transient: false };
    }
    if (activeExportReq === myReq) {
      activeExportReq = 0;
      exportRev = null;
      exportSig = '';
    }
    if (activeWriteReq === myReq) {
      activeWriteReq = 0;
      writeBusy = false;
    }
    if (!isLive()) return;
    syncButtonsDisabled();
    if (myReq !== reqSeq) return;
    if (res && res.code === 'ACCOUNT_CHANGED') {
      await handleFailure(res, '', '');
      return;
    }
    if (myExport !== exportSeq) {
      if (res && (res.code === 'STALE' || res.code === 'VERSION_CONFLICT')) {
        await handleFailure(res, '', '');
      }
      return;
    }
    if (!selectedRecord || selectedRecord.alias !== targetAlias || selectedRecord.code !== targetCode) return;
    if (!res || !res.ok || !res.desk) {
      await handleFailure(res, '', '');
      return;
    }
    const latestSt = readState();
    if (!latestSt || latestSt.rev !== reqRev || stateSig(latestSt) !== reqSig) return;
    exportPacketField.input.value = typeof res.desk.packet === 'string' ? res.desk.packet : '';
    exportKeyField.input.value = typeof res.desk.key === 'string' ? res.desk.key : '';
    exportDoneRev = reqRev;
    notify('백업 자료와 복구 코드를 서로 다른 상자에 준비했습니다. 반드시 분리해 안전한 곳에 따로 보관해 주세요.');
  });

  restoreBtn.addEventListener('click', async () => {
    if (!isLive() || isBusy()) return;
    const st = readState();
    if (!st || st.rev === undefined || st.rev === null) {
      notify('현재 계정의 기록 상태를 먼저 불러온 뒤 복구를 진행해 주세요.');
      return;
    }
    const key = (restoreKeyField.input.value || '').trim();
    const packet = (restorePacketField.input.value || '').trim();
    const due = (restoreDueField.input.value || '').trim();
    if (!key || !packet) {
      notify('복구 코드와 백업 자료를 모두 입력해 주세요.');
      return;
    }
    if (!DATE_RE.test(due)) {
      notify('복구한 거래를 다시 볼 내부 확인일을 선택해 주세요.');
      return;
    }
    if (typeof ctx.ask !== 'function') {
      notify(ERROR_MESSAGES.NOT_READY);
      return;
    }
    const myReq = ++reqSeq;
    activeWriteReq = myReq;
    writeBusy = true;
    syncButtonsDisabled();
    let res;
    try {
      res = await ctx.ask({ op: 'restoreCase', rev: st.rev, key, packet, due, confirm: true });
    } catch (_) {
      res = { ok: false, code: 'NETWORK', transient: false };
    }
    if (activeWriteReq === myReq) {
      activeWriteReq = 0;
      writeBusy = false;
    }
    if (!isLive() || myReq !== reqSeq) {
      if (isLive()) syncButtonsDisabled();
      return;
    }
    syncButtonsDisabled();
    if (!res || !res.ok) {
      await handleFailure(res, '', '', '이미 이 거래가 있습니다. 최신 기록 다시 읽기로 기존 거래를 확인해 주세요.');
      return;
    }
    clearBackupBoxes();
    const reloaded = await safeReload(res);
    if (reloaded && isLive() && myReq === reqSeq) notify('거래 1건의 약속 조건을 복원하고 내부 확인일을 고른 날짜로 정했습니다.');
  });

  copyQuoteBtn.addEventListener('click', () => copyFromBox(doc, isLive, previewQuoteWrap.input, notify, '견적 요약'));
  copyReplyBtn.addEventListener('click', () => copyFromBox(doc, isLive, previewReplyWrap.input, notify, '답장 초안'));
  copyPacketBtn.addEventListener('click', () => copyFromBox(doc, isLive, exportPacketField.input, notify, '백업 자료'));
  copyKeyBtn.addEventListener('click', () => copyFromBox(doc, isLive, exportKeyField.input, notify, '복구 코드'));

  async function copy(text) {
    if (!isLive()) return false;
    const vClip = doc && doc.defaultView && doc.defaultView.navigator && doc.defaultView.navigator.clipboard;
    const gClip = typeof globalThis !== 'undefined' && globalThis.navigator && globalThis.navigator.clipboard;
    const clip = vClip && typeof vClip.writeText === 'function'
      ? vClip
      : (gClip && typeof gClip.writeText === 'function' ? gClip : null);
    if (!clip) return false;
    try {
      await clip.writeText(String(text ?? ''));
      return Boolean(isLive());
    } catch (_) {
      return false;
    }
  }

  function fireInput(el) {
    if (!el || typeof el.dispatchEvent !== 'function') return;
    const Ev = doc && doc.defaultView && typeof doc.defaultView.Event === 'function'
      ? doc.defaultView.Event
      : (typeof Event === 'function' ? Event : null);
    let ev = null;
    if (Ev) {
      try { ev = new Ev('input', { bubbles: true }); } catch (_) { ev = null; }
    }
    if (!ev) ev = { type: 'input', bubbles: true };
    try { el.dispatchEvent(ev); } catch (_) {}
  }

  function adopt(rate) {
    if (!isLive() || !rate || typeof rate !== 'object') return false;
    if (writeBusy) {
      notify('저장이 진행 중입니다. 저장 상태를 먼저 확인한 뒤 다시 적용해 주세요.');
      return false;
    }
    if (mode !== 'new') {
      notify('가격표 항목 적용은 새 거래 등록에서만 가능합니다. 새 거래 등록으로 전환한 뒤 적용해 주세요.');
      return false;
    }
    reqSeq += 1;
    invalidateExport();
    invalidatePreview();
    const nextProduct = rate.product === undefined || rate.product === null ? '' : String(rate.product);
    const nextPrice = rate.price === undefined || rate.price === null ? '' : String(rate.price);
    const nextUnit = rate.unit === undefined || rate.unit === null ? '' : String(rate.unit);
    const prevProduct = sources[1] && sources[1].value !== undefined && sources[1].value !== null ? String(sources[1].value) : '';
    const prevUnit = sources[4] && sources[4].value !== undefined && sources[4].value !== null ? String(sources[4].value) : '';
    const clearQtyAndTerms = prevProduct.trim() !== nextProduct.trim() || prevUnit.trim() !== nextUnit.trim();
    if (sources[1]) { sources[1].value = nextProduct; fireInput(sources[1]); }
    if (sources[2]) { sources[2].value = nextPrice; fireInput(sources[2]); }
    if (clearQtyAndTerms && sources[3]) { sources[3].value = ''; fireInput(sources[3]); }
    if (sources[4]) { sources[4].value = nextUnit; fireInput(sources[4]); }
    if (clearQtyAndTerms && sources[7]) { sources[7].value = ''; fireInput(sources[7]); }
    reqSeq += 1;
    invalidatePreview();
    // 수량과 조건을 비운 사실을 덮어쓰지 않도록 이 안내 하나로 끝낸다(12-16 F6)
    notify(clearQtyAndTerms
      ? '「' + nextProduct + '」 품목과 단가를 새 거래 입력칸에 넣고, 이전 품목에 맞춰 적어 둔 수량과 조건 칸은 비웠습니다. 수량과 조건을 다시 적은 뒤 미리보기를 실행해 주세요.'
      : '「' + nextProduct + '」 단가를 새 거래 입력칸에 넣었습니다. 수량과 조건을 확인한 뒤 미리보기를 실행해 주세요.');
    return true;
  }

  function openRecordFromTools(rec) {
    if (!isLive() || !rec) return;
    if (writeBusy) {
      notify('저장이 진행 중입니다. 완료 후 다시 선택해 주세요.');
      return;
    }
    const st = readState();
    const book = st && Array.isArray(st.book) ? st.book : null;
    const target = (book && rec.alias && rec.code
      ? book.find((r) => r && r.alias === rec.alias && r.code === rec.code)
      : null) || rec;
    workPanel.hidden = false;
    openWorkBtn.setAttribute('aria-expanded', 'true');
    const returned = returnedNote(selectRecord(target, 'read'));
    if (returned) notify(returned);
  }

  function suggestCodes() {
    if (!isLive() || isBusy()) return;
    if (mode !== 'new') {
      notify('별칭과 거래 코드 추천은 새 거래 등록에서만 사용할 수 있습니다.');
      return;
    }
    const rawAlias = String(aliasField.input.value || '').trim();
    if (rawAlias && !ID_RE.test(rawAlias)) {
      notify('고객 별칭은 영문으로 시작하는 2~18자 영문, 숫자, 하이픈만 사용할 수 있습니다. 비워 두면 새 별칭을 추천합니다.');
      return;
    }
    const st = readState();
    const book = st && Array.isArray(st.book) ? st.book : [];
    let nextAlias = rawAlias;
    if (!nextAlias) {
      const usedAliases = new Set();
      for (let i = 0; i < book.length; i += 1) {
        const a = book[i] && book[i].alias ? String(book[i].alias).trim() : '';
        if (a) {
          usedAliases.add(a);
          usedAliases.add(a.toUpperCase());
        }
      }
      let n = 1;
      while (true) {
        const cand = 'C' + String(n).padStart(3, '0');
        if (!usedAliases.has(cand) && ID_RE.test(cand)) {
          nextAlias = cand;
          break;
        }
        n += 1;
      }
    }
    const usedCodes = new Set();
    for (let i = 0; i < book.length; i += 1) {
      const r = book[i];
      if (r && r.code && (r.alias === nextAlias || String(r.alias || '').toUpperCase() === nextAlias.toUpperCase())) {
        const c = String(r.code).trim();
        usedCodes.add(c);
        usedCodes.add(c.toUpperCase());
      }
    }
    let m = 1;
    let nextCode = 'D001';
    while (true) {
      const cand = 'D' + String(m).padStart(3, '0');
      if (!usedCodes.has(cand) && ID_RE.test(cand)) {
        nextCode = cand;
        break;
      }
      m += 1;
    }
    invalidatePreview();
    aliasField.input.value = nextAlias;
    codeField.input.value = nextCode;
    notify('추천 후보(' + nextAlias + ' / ' + nextCode + ')를 입력칸에 채웠습니다. 아직 저장되지 않았으니 미리보기 후 저장해 주세요.');
  }

  function offerStateSig(st) {
    if (!st || typeof st !== 'object') return '';
    const rates = Array.isArray(st.rates)
      ? st.rates.map((r) => (r ? [r.product || '', r.price ?? '', r.unit || ''].join(':') : '')).join(';')
      : '';
    const att = Array.isArray(st.attention)
      ? st.attention.map((a) => (a ? [a.alias || '', a.code || '', a.due || '', Array.isArray(a.reasons) ? a.reasons.join(',') : ''].join(':') : '')).join(';')
      : '';
    const facts = Array.isArray(st.book)
      ? st.book.map((b) => {
          const f = b && b.facts;
          return f ? [f.wish || '', f.requested ?? '', f.promised || '', f.revisions ?? '', f.payBy || '', f.stage || ''].join(':') : '';
        }).join(';')
      : '';
    return rates + '#' + att + '#' + facts;
  }

  function update() {
    if (!isLive()) return;
    const st = readState();
    const sig = stateSig(st);
    if ((exportDoneRev !== null && (!st || exportDoneRev !== st.rev)) || (activeExportReq && (!st || exportRev !== st.rev || sig !== exportSig))) {
      invalidateExport();
    }
    const viewSig = sig + '|' + offerStateSig(st);
    if (viewSig === lastStateSig) return;
    lastStateSig = viewSig;
    if (st && ((lastPlanCmd && lastPlanCmd.rev !== st.rev) || (planBusy && planRev !== st.rev))) invalidatePreview();
    renderState(st);
    syncButtonsDisabled();
  }

  function reset() {
    reqSeq += 1;
    planSeq += 1;
    planBusy = false;
    planRev = null;
    writeBusy = false;
    activeWriteReq = 0;
    caseSelectBtns = [];
    priorityReopenBtns = [];
    lastStateSig = '';
    mode = 'new';
    selectedRecord = null;
    pendingConfirm = '';
    exportTargetNote.textContent = '백업할 거래를 목록에서 먼저 선택해 주세요.';
    confirmText.textContent = '';
    statusBox.textContent = '';
    summaryLine.textContent = '기록이 초기화되었습니다.';
    clearNode(priorityBox);
    clearNode(caseList);
    clearNode(selectedSummary);
    clearNode(statsWeekBox);
    clearNode(statsMonthBox);
    clearNode(editDiffBox);
    clearBackupBoxes();
    invalidatePreview();
    searchField.input.value = '';
    aliasField.input.value = '';
    codeField.input.value = '';
    aliasField.input.readOnly = false;
    codeField.input.readOnly = false;
    feeField.input.value = '0';
    discountField.input.value = '0';
    paidField.input.value = '';
    dueField.input.value = '';
    restoreDueField.input.value = '';
    undoOpenBtn.hidden = false;
    deleteOpenBtn.hidden = false;
    priorityBox.hidden = true;
    selectedBox.hidden = true;
    confirmBox.hidden = true;
    lookupPanel.hidden = true;
    workPanel.hidden = true;
    statsPanel.hidden = true;
    backupPanel.hidden = true;
    editDiffBox.hidden = true;
    openWorkBtn.setAttribute('aria-expanded', 'false');
    openLookupBtn.setAttribute('aria-expanded', 'false');
    toggleStatsBtn.setAttribute('aria-expanded', 'false');
    toggleBackupBtn.setAttribute('aria-expanded', 'false');
    renderModeUI();
    syncButtonsDisabled();
    if (factsCtl && typeof factsCtl.reset === 'function') factsCtl.reset();
    if (toolsCtl && typeof toolsCtl.reset === 'function') toolsCtl.reset();
  }

  suggestCodesBtn.addEventListener('click', suggestCodes);
  factsCtl = mountFacts({
    doc,
    host: factsHost,
    onChange: invalidatePreview
  });
  toolsCtl = mountOfferTools({
    doc,
    host: toolsHost,
    ctx,
    notify,
    open: openRecordFromTools,
    live: isLive,
    invalidate: invalidatePreview,
    adopt,
    busy: isBusy,
    copy
  });

  renderModeUI();
  syncButtonsDisabled();
  if (isLive()) update();
  return { update, reset };
}
