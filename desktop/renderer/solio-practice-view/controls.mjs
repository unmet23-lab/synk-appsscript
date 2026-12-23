import { nextDeskId, el } from './common.mjs';

export function getApiRunner(api) {
  if (typeof api?.run === 'function') return (req) => api.run(req);
  if (typeof api?.solioStarter?.run === 'function') return (req) => api.solioStarter.run(req);
  return null;
}

export async function callDesk(api, { stamp, version, cmd }) {
  const runner = getApiRunner(api);
  if (!runner) return { ok: false, code: 'UNAVAILABLE', transient: false };
  if (!stamp) return { ok: false, code: 'ACCOUNT_CHANGED', transient: false };
  let payload = '';
  try {
    payload = JSON.stringify(cmd);
  } catch {
    return { ok: false, code: 'VALUE', transient: false };
  }
  if (!payload || payload.length > 24000) {
    return { ok: false, code: 'PAYLOAD_LIMIT', transient: false };
  }
  let res;
  try {
    res = await runner({ action: 'desk', stamp, version, payload });
  } catch {
    return { ok: false, code: 'UNAVAILABLE', transient: true };
  }
  if (!res || typeof res !== 'object') {
    return { ok: false, code: 'UNAVAILABLE', transient: true };
  }
  if (res.ok === true && res.desk && typeof res.desk === 'object' && !Array.isArray(res.desk)) {
    return { ok: true, desk: res.desk };
  }
  const code = typeof res.code === 'string' && res.code ? res.code.toUpperCase() : 'UNAVAILABLE';
  const transient = code === 'BUSY' || code === 'UNAVAILABLE' || code === 'TIMEOUT' || code === 'NET_ERR';
  return { ok: false, code, transient };
}

export function mapDeskError(code, context = '') {
  const c = String(code || '').toUpperCase();
  if (c === 'PAYLOAD_LIMIT') return '입력한 내용이 허용 길이 24000자를 넘었습니다. 문구를 줄인 뒤 다시 시도해 주세요.';
  if (c === 'VALUE') return '입력 항목의 형식이나 허용 범위를 다시 확인해 주세요.';
  if (c === 'SECRET_DETECTED') {
    return '비밀번호나 인증 정보, 민감한 개인 식별 정보로 보이는 문구가 감지되어 분석을 멈췄습니다. 민감한 내용을 지운 뒤 다시 시도해 주세요.';
  }
  if (c === 'ACCOUNT_CHANGED') return '로그인 계정 상태가 바뀌어 이전 요청을 중단했습니다. 화면을 새로 확인한 뒤 이용해 주세요.';
  if (c === 'VERSION_CONFLICT') return '사업 정보가 변경되었습니다. 재조회를 눌러 최신 사업 정보를 먼저 반영해 주세요.';
  if (c === 'NOT_READY') return '초기 설정이 완료된 유효한 결제 주문 상태에서 이용할 수 있습니다.';
  if (c === 'STALE') return '저장 순서가 바뀌어 최신 기록을 다시 불러옵니다. 목록을 확인한 뒤 다시 진행해 주세요.';
  if (c === 'CORRUPT') return '이 기기의 보조 기록 파일이 손상되어 덮어쓰기를 막았습니다. 기기 기록 초기화 또는 상태 확인 후 이용해 주세요.';
  if (c === 'BUSY') return '다른 요청을 처리하고 있습니다. 잠시 후 다시 시도해 주세요.';
  if (c === 'FULL') return '등록 가능한 할 일 300건 한도에 도달했습니다. 완료했거나 불필요한 항목을 정리한 뒤 다시 등록해 주세요.';
  if (context === 'quote') {
    return '현재 맞춤 견적 분석 응답을 받지 못해 임의 금액이나 고정 단위로 계산하지 않았습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (context === 'parse') {
    return '현재 텍스트 분석 기능을 불러오지 못했습니다. 아래 5개 입력칸에 직접 입력하거나 잠시 후 다시 시도해 주세요.';
  }
  return '기기 기록 상태를 확인하지 못했습니다. 상태 다시 조회를 눌러 확인해 주세요.';
}

export function makeTextInput(doc, { label, help, maxLen, numeric, dataAttr, deskId, initVal = '', inputType = 'text' }) {
  const id = nextDeskId('inp');
  const wrap = el(doc, 'label', 'sst-field');
  wrap.setAttribute('for', id);
  wrap.appendChild(el(doc, 'span', '', label));
  const inp = el(doc, 'input', 'sdz-input');
  inp.type = inputType;
  inp.setAttribute?.('type', inputType);
  inp.id = id;
  inp.setAttribute('id', id);
  inp.setAttribute('aria-label', label);
  if (maxLen > 0) {
    inp.maxLength = maxLen;
    inp.setAttribute('maxlength', String(maxLen));
  }
  if (numeric) {
    inp.inputMode = 'numeric';
    inp.setAttribute('inputmode', 'numeric');
  }
  if (dataAttr) inp.setAttribute(dataAttr, '');
  if (deskId) inp.setAttribute('data-desk', deskId);
  inp.value = initVal;
  wrap.appendChild(inp);
  if (help) {
    const hint = el(doc, 'span', 'sst-hint', help);
    hint.setAttribute('id', `${id}-hint`);
    inp.setAttribute('aria-describedby', `${id}-hint`);
    wrap.appendChild(hint);
  }
  return { wrap, inp };
}

export function makeTextArea(doc, { label, help, maxLen, rows = 3, deskId, placeholder = '' }) {
  const id = nextDeskId('ta');
  const wrap = el(doc, 'label', 'sst-field');
  wrap.setAttribute('for', id);
  wrap.appendChild(el(doc, 'span', '', label));
  const area = el(doc, 'textarea', 'sdz-input');
  area.id = id;
  area.setAttribute('id', id);
  area.setAttribute('aria-label', label);
  area.rows = rows;
  area.setAttribute?.('rows', String(rows));
  if (maxLen > 0) {
    area.maxLength = maxLen;
    area.setAttribute('maxlength', String(maxLen));
  }
  if (placeholder) area.placeholder = placeholder;
  if (deskId) area.setAttribute('data-desk', deskId);
  area.value = '';
  wrap.appendChild(area);
  if (help) {
    const hint = el(doc, 'span', 'sst-hint', help);
    hint.setAttribute('id', `${id}-hint`);
    area.setAttribute('aria-describedby', `${id}-hint`);
    wrap.appendChild(hint);
  }
  return { wrap, area };
}

export function makeSelect(doc, { label, deskId, options, initVal = '' }) {
  const id = nextDeskId('sel');
  const wrap = el(doc, 'label', 'sst-field');
  wrap.setAttribute('for', id);
  wrap.appendChild(el(doc, 'span', '', label));
  const sel = el(doc, 'select', 'sdz-select');
  sel.id = id;
  sel.setAttribute('id', id);
  sel.setAttribute('aria-label', label);
  if (deskId) sel.setAttribute('data-desk', deskId);
  options.forEach(([val, txt]) => {
    const opt = el(doc, 'option', '', txt);
    opt.value = val;
    opt.setAttribute('value', val);
    sel.appendChild(opt);
  });
  sel.value = initVal;
  wrap.appendChild(sel);
  return { wrap, sel };
}

export function createCopyCard(doc, { title, bodyText, btnLabel, jobCopyKind, deskKind, canCopyNow, onStale }) {
  const card = el(doc, 'div', 'sst-draft');
  if (deskKind) card.setAttribute('data-desk', `draft-${deskKind}`);
  card.appendChild(el(doc, 'strong', '', title));
  const bodyNode = el(doc, 'textarea', 'sdz-note sst-draft-body', bodyText);
  bodyNode.value = bodyText;
  bodyNode.readOnly = true;
  bodyNode.rows = 1;
  bodyNode.setAttribute?.('rows', '1');
  bodyNode.setAttribute?.('readonly', '');
  bodyNode.setAttribute?.('aria-label', title);
  bodyNode.setAttribute?.('style', 'user-select:text;-webkit-user-select:text;field-sizing:content;min-height:1.5em;resize:vertical');
  if (bodyNode.style && typeof bodyNode.style === 'object') {
    bodyNode.style.userSelect = 'text';
    bodyNode.style.webkitUserSelect = 'text';
    bodyNode.style.fieldSizing = 'content';
    bodyNode.style.minHeight = '1.5em';
    bodyNode.style.resize = 'vertical';
  }
  card.appendChild(bodyNode);

  const bRow = el(doc, 'div', 'sdz-actions');
  const cBtn = el(doc, 'button', 'sdz-btn', btnLabel);
  cBtn.type = 'button';
  cBtn.setAttribute('type', 'button');
  if (jobCopyKind) cBtn.setAttribute('data-job-copy', jobCopyKind);
  if (deskKind) cBtn.setAttribute('data-desk', `copy-${deskKind}`);

  const fb = el(doc, 'p', 'sdz-note sst-fb', '');
  fb.hidden = true;
  fb.setAttribute?.('aria-live', 'polite');

  const selectBody = () => {
    if (bodyNode.value !== bodyText) bodyNode.value = bodyText;
    try {
      bodyNode.focus?.();
    } catch {}
    let selected = false;
    try {
      if (typeof bodyNode.select === 'function') {
        bodyNode.select();
        selected = true;
      }
      if (typeof bodyNode.setSelectionRange === 'function') {
        bodyNode.setSelectionRange(0, bodyText.length);
        selected = true;
      }
    } catch {}
    if (!selected) {
      try {
        const win = doc.defaultView || globalThis;
        const sel = doc.getSelection?.() || win?.getSelection?.();
        if (sel && typeof doc.createRange === 'function' && typeof sel.removeAllRanges === 'function' && typeof sel.addRange === 'function') {
          const range = doc.createRange();
          if (typeof range.selectNodeContents === 'function') {
            range.selectNodeContents(bodyNode);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
      } catch {}
    }
  };

  cBtn.addEventListener('click', async () => {
    if (!canCopyNow()) {
      onStale?.();
      return;
    }
    selectBody();
    const hasExec = typeof doc.execCommand === 'function';
    let ok = false;
    if (hasExec) {
      try {
        ok = doc.execCommand('copy') === true;
      } catch {
        ok = false;
      }
    }
    const clip = !ok
      ? (globalThis.navigator?.clipboard?.writeText
          ? globalThis.navigator.clipboard
          : doc.defaultView?.navigator?.clipboard?.writeText
            ? doc.defaultView.navigator.clipboard
            : null)
      : null;
    if (!ok && clip) {
      try {
        await clip.writeText(bodyText);
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (!canCopyNow()) {
      onStale?.();
      return;
    }
    if (!ok) selectBody();
    fb.hidden = false;
    fb.setAttribute('data-tone', ok ? 'ok' : 'err');
    fb.textContent = ok
      ? '내용을 복사했습니다. 전달하기 전에 금액과 조건을 다시 확인해 주세요.'
      : !hasExec && !clip
        ? '클립보드 복사를 사용할 수 없습니다. 선택된 문구를 Ctrl+C 또는 Command+C로 복사해 주세요.'
        : '클립보드 복사에 실패했습니다. 선택된 문구를 Ctrl+C 또는 Command+C로 복사해 주세요.';
  });

  bRow.appendChild(cBtn);
  card.appendChild(bRow);
  card.appendChild(fb);
  return { card, btn: cBtn };
}

export function isUrlOnlyText(raw) {
  const t = String(raw || '').trim();
  if (!t || /\s/.test(t)) return false;
  return /^(?:https?:\/\/|www\.)\S+$/i.test(t);
}

export const paidReloadByApi = new Map();
const FATAL_DESK_CODES = new Set([
  'ACCOUNT_CHANGED',
  'ACCOUNT_MISMATCH',
  'ACCOUNT_LOCKED',
  'STAMP_CHANGED',
  'STAMP_MISMATCH',
  'USER_CHANGED',
  'SESSION_CHANGED',
  'SESSION_EXPIRED',
  'VERSION_MISMATCH',
  'VERSION_CHANGED',
  'PROFILE_VERSION_MISMATCH',
  'BIZ_VERSION_MISMATCH',
  'BUSINESS_VERSION_MISMATCH',
  'DESK_VERSION_MISMATCH',
  'UNAUTHENTICATED',
  'UNAUTHORIZED',
  'AUTH_REQUIRED',
  'LOGIN_REQUIRED',
  'NOT_SIGNED_IN',
  'SIGNED_OUT',
  'FORBIDDEN',
  'ACCESS_DENIED',
  'PERMISSION_DENIED',
  'NO_PERMISSION',
  'NOT_ALLOWED',
  'NOT_PERMITTED',
  'NOT_ENTITLED',
  'NO_ENTITLEMENT',
  'ENTITLEMENT_REQUIRED',
  'ENTITLEMENT_CHANGED',
  'ENTITLEMENT_MISMATCH',
  'NOT_PAID',
  'LOCKED',
  'DESK_LOCKED',
  'REFUNDED',
  'REFUND_PENDING',
  'ORDER_CHANGED',
  'ORDER_MISMATCH',
  'PHASE_MISMATCH',
  'SETUP_REQUIRED',
  'NEEDS_SETUP',
]);
export function isFatalDeskCode(code) {
  return FATAL_DESK_CODES.has(String(code || '').toUpperCase());
}
