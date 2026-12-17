// 솔리오 고객용 매출 관리 뷰(독립 패널 + 결제 비서 상단 진입 항목).
// DOM 조작은 textContent와 createElement만 사용하며 인증 변경 시 화면, 입력, 타이머, 이전 응답을 즉시 폐기한다.

import { createBusiness } from './revenue-business.mjs';

export const ENTRY_TYPES = Object.freeze(['계약', '매출', '입금', '환불', '반환', '감액', '비용']);
export const CURRENCIES = Object.freeze(['KRW', 'USD', 'EUR', 'JPY']);
export const PAGE_SIZE = 50;
export const AUTO_POLL_MS = 30000;

const CURRENCY_LABEL = Object.freeze({
  KRW: '원화 (KRW)',
  USD: '달러 (USD)',
  EUR: '유로 (EUR)',
  JPY: '엔화 (JPY)',
});

const CURRENCY_PREFIX = Object.freeze({
  KRW: '₩',
  USD: 'US$',
  EUR: '€',
  JPY: 'JP¥',
});

const TYPE_GUIDE = Object.freeze({
  계약: '계약 금액을 기록합니다. 같은 관리번호에는 계약을 한 건만 등록할 수 있습니다.',
  매출: '확정되거나 청구한 매출을 기록합니다. 같은 관리번호에 한 건만 가능하며 입금기한이 필수입니다.',
  입금: '실제로 받은 돈을 수수료 차감 전 원금으로 기록합니다. 같은 관리번호에 여러 번 등록할 수 있습니다.',
  환불: '매출 취소와 실제 돈 환불이 동시에 확정된 건만 기록합니다. 매출과 받은 돈을 함께 차감합니다.',
  반환: '과입금이나 선금을 돌려준 건을 기록합니다. 매출은 유지하고 받은 돈만 차감합니다.',
  감액: '할인이나 조정으로 청구 금액을 줄인 건을 기록합니다. 받은 돈은 유지하고 매출만 차감합니다.',
  비용: '사업이나 부서 운영에 지출한 비용을 기록합니다.',
});

const ISSUE_KIND_KO = Object.freeze({
  overdue: '연체',
  due_soon: '기한 임박',
  upcoming: '기한 임박',
  due: '입금기한',
  unmatched: '연결 확인',
  orphan: '연결 확인',
  overpaid: '과입금 확인',
  excess_payment: '과입금 확인',
  over_refund: '환불 초과',
  excess_refund: '환불 초과',
  missing_contract: '계약 확인',
  missing_sales: '매출 확인',
  duplicate: '중복 확인',
  refund: '금액 초과 보류',
  reopened: '반환 뒤 재확인',
  error: '오류 확인',
  invalid: '형식 확인',
});

const ERROR_KO = Object.freeze({
  SIGN_IN_REQUIRED: '로그인이 필요합니다. 로그인한 뒤 다시 시도해 주세요.',
  AUTH_CHANGED: '계정 상태가 변경되었습니다. 계정을 다시 확인해 주세요.',
  BUSY: '이전 매출 작업을 처리하고 있습니다. 잠시 후 다시 시도해 주세요.',
  REVENUE_BUSY: '이전 매출 작업을 처리하고 있습니다. 잠시 후 다시 시도해 주세요.',
  INVALID: '입력한 내용을 다시 확인해 주세요.',
  INVALID_INPUT: '입력한 내용을 다시 확인해 주세요.',
  VALIDATION_ERROR: '입력한 내용을 다시 확인해 주세요.',
  UNAVAILABLE: '매출 관리 기능을 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.',
  DUPLICATE_ID: '이미 사용했거나 취소된 거래번호입니다. 다른 거래번호를 입력해 주세요.',
  ID_EXISTS: '이미 사용했거나 취소된 거래번호입니다. 다른 거래번호를 입력해 주세요.',
  VOIDED_ID: '취소된 거래번호는 다시 사용할 수 없습니다. 새 거래번호를 입력해 주세요.',
  DUPLICATE_CONTRACT: '같은 관리번호에는 계약을 한 건만 등록할 수 있습니다.',
  DUPLICATE_SALES: '같은 관리번호에는 매출을 한 건만 등록할 수 있습니다.',
  EXPORT_BLOCKED: '전용 폴더에 오류가 있는 파일이 남아 있어 내보낼 수 없습니다. 오류 파일을 고친 뒤 지금 점검을 실행해 주세요.',
  SCAN_ERRORS: '전용 폴더에 오류가 있는 파일이 남아 있어 내보낼 수 없습니다. 오류 파일을 고친 뒤 지금 점검을 실행해 주세요.',
  HAS_ERRORS: '확인이 필요한 오류 파일이 남아 있어 내보낼 수 없습니다. 오류를 먼저 해결해 주세요.',
  NOT_FOUND: '대상 거래 내역을 찾지 못했습니다. 새로고침한 뒤 다시 확인해 주세요.',
  ENTRY_NOT_FOUND: '대상 거래 내역을 찾지 못했습니다. 새로고침한 뒤 다시 확인해 주세요.',
  PERMISSION_DENIED: '폴더나 파일에 접근할 권한이 없습니다. 권한을 확인한 뒤 다시 시도해 주세요.',
});

const CODE_RE = /^[A-Za-z0-9가-힣][A-Za-z0-9가-힣._-]{0,63}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const UNSIGNED_DEC_RE = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const SIGNED_DEC_RE = /^([+-])?(\d+)(?:\.(\d+))?$/;

let idSeq = 0;

function ownerKey(v) {
  if (!v) return '';
  if (typeof v === 'object') return String(v.id ?? v.userId ?? v.accountId ?? v.ownerId ?? v.email ?? '').trim();
  return String(v).trim();
}

function sessionChanged(code) {
  return code === 'AUTH_CHANGED' || code === 'SIGN_IN_REQUIRED';
}

function localDay(now) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

function localMonth(now) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
  ].join('-');
}

function shiftMonth(ym, delta) {
  if (!MONTH_RE.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  const total = y * 12 + (m - 1) + delta;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  if (ny < 1970 || ny > 9999) return ym;
  return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}`;
}

export function isValidRevenueCode(value) {
  return typeof value === 'string' && CODE_RE.test(value);
}

export function isValidIsoDate(value) {
  if (typeof value !== 'string') return false;
  const match = DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const maxDay = new Date(year, month, 0).getDate();
  return day >= 1 && day <= maxDay;
}

export function generateEntryId(todayStr = '') {
  const dayPart = /^\d{4}-\d{2}-\d{2}$/.test(todayStr) ? todayStr.replace(/-/g, '') : '00000000';
  idSeq = (idSeq + 1) % 1000000;
  let rand = '';
  try {
    const uuid = globalThis.crypto?.randomUUID?.();
    if (typeof uuid === 'string') rand = uuid.replace(/-/g, '').slice(0, 8);
  } catch {
    rand = '';
  }
  if (!rand) {
    rand = Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
  }
  const seqPart = idSeq.toString(36);
  return `R${dayPart}-${rand}${seqPart}`.slice(0, 64);
}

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

export function isPositiveDecimal(value) {
  return typeof value === 'string' && UNSIGNED_DEC_RE.test(value) && /[1-9]/.test(value);
}

export function isNonNegativeDecimal(value) {
  return typeof value === 'string' && UNSIGNED_DEC_RE.test(value);
}

export function isPositiveAmountString(value) {
  const s = String(value ?? '').trim();
  if (!s || s.startsWith('-')) return false;
  const m = SIGNED_DEC_RE.exec(s);
  if (!m) return false;
  return /[1-9]/.test(m[2] + (m[3] || ''));
}

export function formatDecimalMoney(value, currency) {
  const code = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
  const prefix = CURRENCY_PREFIX[code] || (code ? `${code} ` : '');
  const raw = String(value ?? '0').trim() || '0';
  const match = SIGNED_DEC_RE.exec(raw);
  if (!match) return prefix ? `${prefix}${raw}` : raw;
  const sign = match[1] === '-' && /[1-9]/.test(match[2] + (match[3] || '')) ? '-' : '';
  const intFormatted = match[2].replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fracPart = match[3] !== undefined ? `.${match[3]}` : '';
  return `${sign}${prefix}${intFormatted}${fracPart}`;
}

function fmtLastCheck(iso) {
  if (typeof iso !== 'string' || !iso.trim()) return '점검 기록 없음';
  const raw = iso.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw)) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${y}-${mo}-${day} ${hh}:${mm}`;
    }
  }
  return raw.slice(0, 16);
}

const MONTH_FORMAT_ERROR = '조회 월을 YYYY-MM 형식으로 선택해 주세요.';
const ISSUE_AMOUNT_AFTER_RE = /(?<![0-9A-Za-z.,_₩$€¥-])(-?(?:0|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)(?:\.\d+)?)\s*(KRW|USD|EUR|JPY)(?![A-Za-z0-9_])/g;
const ISSUE_AMOUNT_BEFORE_RE = /(?<![A-Za-z0-9_])(KRW|USD|EUR|JPY)\s+(-?(?:0|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)(?:\.\d+)?)(?![0-9A-Za-z.,_-])/g;

function formatIssueMoneyText(message) {
  if (typeof message !== 'string' || !message) return '';
  return message
    .replace(ISSUE_AMOUNT_AFTER_RE, (_, num, cur) => formatDecimalMoney(num.replace(/,/g, ''), cur))
    .replace(ISSUE_AMOUNT_BEFORE_RE, (_, cur, num) => formatDecimalMoney(num.replace(/,/g, ''), cur));
}

function resolveErrorText(res) {
  const custom = typeof res?.message === 'string' ? res.message.trim() : '';
  if (custom && /[가-힣]/.test(custom)) return custom;
  const code = typeof res?.code === 'string' ? res.code.trim() : '';
  if (code && ERROR_KO[code]) return ERROR_KO[code];
  return '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

export function validateRevenueEntry(draft, todayStr) {
  const id = String(draft?.id ?? '').trim();
  if (!id) return { ok: false, field: 'id', message: '거래번호를 입력해 주세요.' };
  if (!isValidRevenueCode(id)) {
    return {
      ok: false,
      field: 'id',
      message: '거래번호는 한글이나 영문, 숫자로 시작하고 한글, 영문, 숫자, 점(.), 밑줄(_), 하이픈(-)만 써서 64자 이내로 입력해 주세요.',
    };
  }

  const ref = String(draft?.ref ?? '').trim();
  if (!ref) return { ok: false, field: 'ref', message: '관리번호를 입력해 주세요. 같은 청구 건은 같은 관리번호로 묶습니다.' };
  if (!isValidRevenueCode(ref)) {
    return {
      ok: false,
      field: 'ref',
      message: '관리번호는 한글이나 영문, 숫자로 시작하고 한글, 영문, 숫자, 점(.), 밑줄(_), 하이픈(-)만 써서 64자 이내로 입력해 주세요.',
    };
  }

  const type = String(draft?.type ?? '').trim();
  if (!ENTRY_TYPES.includes(type)) {
    return { ok: false, field: 'type', message: '거래 종류를 올바르게 선택해 주세요.' };
  }

  const date = String(draft?.date ?? '').trim();
  if (!date || !isValidIsoDate(date)) {
    return { ok: false, field: 'date', message: '거래일을 YYYY-MM-DD 형식으로 정확히 입력해 주세요.' };
  }
  if (todayStr && isValidIsoDate(todayStr) && date > todayStr) {
    return { ok: false, field: 'date', message: `거래일은 오늘(${todayStr}) 이전이거나 오늘 날짜만 입력할 수 있습니다.` };
  }

  const deptRaw = String(draft?.dept ?? '').replace(/[\r\n\t]+/g, ' ').trim();
  const dept = deptRaw || '일반';
  if (dept.length > 48) {
    return { ok: false, field: 'dept', message: '담당 부서나 사업명은 48자 이내로 입력해 주세요.' };
  }

  const currency = String(draft?.currency ?? '').trim().toUpperCase();
  if (!CURRENCIES.includes(currency)) {
    return { ok: false, field: 'currency', message: '통화는 KRW, USD, EUR, JPY 중에서 선택해 주세요.' };
  }

  const noDecimal = currency === 'KRW' || currency === 'JPY';

  const amount = cleanDecimalInput(draft?.amount);
  if (amount.includes(',')) {
    return { ok: false, field: 'amount', message: '금액의 천 단위 쉼표 형식을 확인해 주세요.' };
  }
  if (!isPositiveDecimal(amount)) {
    return { ok: false, field: 'amount', message: '금액은 0보다 큰 숫자로 입력해 주세요.' };
  }
  const [amountInt, amountFrac] = amount.split('.');
  if (amountInt.length > 13) {
    return { ok: false, field: 'amount', message: '금액 정수부는 13자리 이내로 입력해 주세요.' };
  }
  if (noDecimal && amountFrac !== undefined) {
    return { ok: false, field: 'amount', message: '원화와 엔화는 소수점을 입력할 수 없습니다.' };
  }
  if (!noDecimal && amountFrac !== undefined && amountFrac.length > 2) {
    return { ok: false, field: 'amount', message: '달러와 유로는 소수점 둘째 자리까지 입력해 주세요.' };
  }

  let fee = '';
  if (type === '입금') {
    const hasFeeInput = draft?.fee !== undefined && draft?.fee !== null && String(draft.fee).trim() !== '';
    const rawFee = cleanDecimalInput(draft?.fee);
    if (hasFeeInput || rawFee !== '') {
      if (rawFee.includes(',')) {
        return { ok: false, field: 'fee', message: '수수료의 천 단위 쉼표 형식을 확인해 주세요.' };
      }
      if (!isNonNegativeDecimal(rawFee)) {
        return { ok: false, field: 'fee', message: '수수료는 0 이상의 숫자로 입력해 주세요.' };
      }
      const [feeInt, feeFrac] = rawFee.split('.');
      if (feeInt.length > 13) {
        return { ok: false, field: 'fee', message: '수수료 정수부는 13자리 이내로 입력해 주세요.' };
      }
      if (noDecimal && feeFrac !== undefined) {
        return { ok: false, field: 'fee', message: '원화와 엔화는 소수점을 입력할 수 없습니다.' };
      }
      if (!noDecimal && feeFrac !== undefined && feeFrac.length > 2) {
        return { ok: false, field: 'fee', message: '달러와 유로는 소수점 둘째 자리까지 입력해 주세요.' };
      }
      fee = rawFee;
    }
  }

  let due = '';
  if (type === '매출') {
    const rawDue = String(draft?.due ?? '').trim();
    if (!rawDue) {
      return { ok: false, field: 'due', message: '매출을 등록할 때는 입금기한을 반드시 입력해 주세요.' };
    }
    if (!isValidIsoDate(rawDue)) {
      return { ok: false, field: 'due', message: '입금기한을 YYYY-MM-DD 형식으로 정확히 입력해 주세요.' };
    }
    if (rawDue < date) {
      return { ok: false, field: 'due', message: '입금기한은 거래일 당일이나 이후로 입력해 주세요.' };
    }
    due = rawDue;
  }

  return {
    ok: true,
    entry: { id, ref, type, date, dept, currency, amount, fee, due },
  };
}

function normalizeSummary(row) {
  const s = row && typeof row === 'object' ? row : {};
  return {
    currency: typeof s.currency === 'string' && s.currency.trim() ? s.currency.trim().toUpperCase() : 'KRW',
    dept: typeof s.dept === 'string' && s.dept.trim() ? s.dept.trim() : '',
    contract: String(s.contract ?? '0'),
    sales: String(s.sales ?? '0'),
    received: String(s.received ?? '0'),
    refunds: String(s.refunds ?? '0'),
    returned: String(s.returned ?? '0'),
    credit: String(s.credit ?? '0'),
    fees: String(s.fees ?? '0'),
    expenses: String(s.expenses ?? '0'),
    net: String(s.net ?? '0'),
    outstanding: String(s.outstanding ?? '0'),
    overdue: String(s.overdue ?? '0'),
    balance: String(s.balance ?? '0'),
    provisional: Boolean(s.provisional),
    held: Number.isFinite(Number(s.held)) ? Math.max(0, Math.trunc(Number(s.held))) : 0,
  };
}

const PROVISIONAL_ISSUE_KINDS = new Set([
  'refund',
  'duplicate',
  'reopened',
  'overpaid',
  'unmatched',
  'orphan',
  'excess_payment',
  'over_refund',
  'excess_refund',
  'missing_contract',
  'missing_sales',
  'error',
  'invalid',
]);

function isProvisionalIssue(item) {
  return Boolean(item && PROVISIONAL_ISSUE_KINDS.has(item.kind));
}

function isSummaryRowProvisional(row) {
  return Boolean(row && (row.provisional || row.held > 0));
}

function hasProvisionalState(state) {
  if (state.scan && state.scan.errors.length > 0) return true;
  return state.totals.some(row => isCurrencyProvisional(state, row));
}

function isCurrencyProvisional(state, row) {
  if (state.scan && state.scan.errors.length > 0) return true;
  if (isSummaryRowProvisional(row)) return true;
  const cur = row.currency;
  if (state.departments.some(d => d.currency === cur && isSummaryRowProvisional(d))) return true;
  return state.issues.some(
    item => isProvisionalIssue(item) && (item.currency ? item.currency === cur : state.totals.length === 1)
  );
}

function normalizeEntry(row) {
  const e = row && typeof row === 'object' ? row : {};
  return {
    id: String(e.id ?? ''),
    ref: String(e.ref ?? ''),
    type: String(e.type ?? ''),
    date: String(e.date ?? ''),
    dept: String(e.dept ?? '일반') || '일반',
    currency: String(e.currency ?? 'KRW').toUpperCase(),
    amount: String(e.amount ?? '0'),
    fee: String(e.fee ?? ''),
    due: String(e.due ?? ''),
    voided: e.voided === true || e.status === 'void',
  };
}

function normalizeScan(scan) {
  if (!scan || typeof scan !== 'object') return null;
  return {
    added: typeof scan.added === 'number' && Number.isFinite(scan.added) ? scan.added : 0,
    skipped: typeof scan.skipped === 'number' && Number.isFinite(scan.skipped) ? scan.skipped : 0,
    errors: Array.isArray(scan.errors) ? scan.errors.map(x => String(x ?? '')).filter(Boolean) : [],
  };
}

function resolveRevenueCall(api) {
  if (typeof api === 'function') return api;
  if (api && typeof api.revenue === 'function') return (action, owner, input) => api.revenue(action, owner, input);
  return null;
}

function makeEl(doc, tag, className = '', text = undefined) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function isDisabled(btn) {
  return Boolean(btn?.disabled || btn?.getAttribute?.('aria-disabled') === 'true');
}

let uidCounter = 0;

export function mountRevenue(host, api) {
  if (!host) {
    return {
      show() { return Promise.resolve(); },
      hideAndClear() {},
      clearForAuthChange() {},
      open() { return Promise.resolve(); },
      close() {},
      isOpen() { return false; },
      dispose() {},
    };
  }

  const doc = host.ownerDocument || globalThis.document;
  const win = doc?.defaultView || null;
  const Clock = win?.Date ?? Date;
  const uid = `rev-${++uidCounter}`;

  const root = makeEl(doc, 'div', 'rev-root');
  root.setAttribute('data-revenue-root', '');
  root.hidden = true;

  // 결제 비서 위에 놓이는 매출 관리 진입 항목
  const launcher = makeEl(doc, 'section', 'rev-launcher');
  launcher.setAttribute('aria-label', '매출 관리');
  const launcherTitle = makeEl(doc, 'h3', 'rev-launcher-title', '매출 관리');
  const launcherGuide = makeEl(
    doc,
    'p',
    'rev-launcher-guide',
    '이번 달 매출과 미수, 지출을 한 화면에서 맞춥니다.'
  );
  const launcherActions = makeEl(doc, 'div', 'rev-launcher-actions');
  const openBtn = makeEl(doc, 'button', 'open-revenue-button', '매출 관리 열기');
  openBtn.type = 'button';
  openBtn.setAttribute('data-rev-act', 'open-panel');
  openBtn.setAttribute('aria-haspopup', 'dialog');
  openBtn.setAttribute('aria-expanded', 'false');
  const launcherNotice = makeEl(doc, 'p', 'billing-status');
  launcherNotice.setAttribute('role', 'status');
  launcherNotice.setAttribute('aria-live', 'polite');
  launcherActions.append(openBtn);
  launcher.append(launcherTitle, launcherGuide, launcherActions, launcherNotice);

  // 매출 관리 독립 패널
  const dialog = makeEl(doc, 'dialog', 'rev-dialog');
  dialog.setAttribute('data-revenue-panel', '');
  dialog.setAttribute('aria-labelledby', `${uid}-title`);
  dialog.hidden = true;

  // 1) 상단 헤더 및 액션 바
  const topbar = makeEl(doc, 'header', 'rev-topbar');
  const titleGroup = makeEl(doc, 'div', 'rev-title-group');
  const panelTitle = makeEl(doc, 'h2', 'rev-panel-title', '매출 관리');
  panelTitle.id = `${uid}-title`;
  panelTitle.setAttribute('tabindex', '-1');
  const metaText = makeEl(doc, 'p', 'rev-meta-text');
  titleGroup.append(panelTitle, metaText);

  const toolbar = makeEl(doc, 'div', 'rev-toolbar');
  const monthGroup = makeEl(doc, 'div', 'rev-month-group');
  const monthLabel = makeEl(doc, 'label', 'rev-month-label', '조회 월');
  monthLabel.setAttribute('for', `${uid}-month`);
  const prevMonthBtn = makeEl(doc, 'button', 'rev-btn-small', '이전 달');
  prevMonthBtn.type = 'button';
  prevMonthBtn.setAttribute('data-rev-act', 'prev-month');
  prevMonthBtn.setAttribute('aria-label', '이전 달 조회');
  const monthInput = makeEl(doc, 'input', 'rev-month-input');
  monthInput.type = 'month';
  monthInput.id = `${uid}-month`;
  monthInput.setAttribute('aria-label', '조회할 연월');
  const nextMonthBtn = makeEl(doc, 'button', 'rev-btn-small', '다음 달');
  nextMonthBtn.type = 'button';
  nextMonthBtn.setAttribute('data-rev-act', 'next-month');
  nextMonthBtn.setAttribute('aria-label', '다음 달 조회');
  monthGroup.append(monthLabel, prevMonthBtn, monthInput, nextMonthBtn);

  const refreshBtn = makeEl(doc, 'button', '', '새로고침');
  refreshBtn.type = 'button';
  refreshBtn.setAttribute('data-rev-act', 'refresh');

  const scanBtn = makeEl(doc, 'button', '', '지금 점검');
  scanBtn.type = 'button';
  scanBtn.setAttribute('data-rev-act', 'scan');

  const folderBtn = makeEl(doc, 'button', '', '입력 폴더 열기');
  folderBtn.type = 'button';
  folderBtn.setAttribute('data-rev-act', 'folder');

  const exportBtn = makeEl(doc, 'button', '', '월별 CSV 내보내기');
  exportBtn.type = 'button';
  exportBtn.setAttribute('data-rev-act', 'export');

  const closeBtn = makeEl(doc, 'button', '', '닫기');
  closeBtn.type = 'button';
  closeBtn.setAttribute('data-rev-act', 'close-panel');

  toolbar.append(monthGroup, refreshBtn, scanBtn, folderBtn, exportBtn, closeBtn);
  topbar.append(titleGroup, toolbar);

  // 2) 고정 오류, 잠정 집계, 상태 배너
  const bannersEl = makeEl(doc, 'div', 'rev-banners');
  const errorBannerEl = makeEl(doc, 'p', 'rev-banner rev-banner-error');
  errorBannerEl.setAttribute('role', 'alert');
  errorBannerEl.setAttribute('data-rev-error', '');
  errorBannerEl.hidden = true;

  const provisionalBannerEl = makeEl(
    doc,
    'p',
    'rev-banner rev-banner-provisional',
    '확인할 것이 남아 있어 지금 금액은 잠정입니다. 확인할 것부터 봐 주세요.'
  );
  provisionalBannerEl.setAttribute('role', 'status');
  provisionalBannerEl.setAttribute('data-rev-provisional', '');
  provisionalBannerEl.hidden = true;

  const statusBannerEl = makeEl(doc, 'p', 'rev-banner rev-banner-status');
  statusBannerEl.setAttribute('role', 'status');
  statusBannerEl.setAttribute('aria-live', 'polite');
  statusBannerEl.setAttribute('data-rev-status', '');
  statusBannerEl.hidden = true;

  bannersEl.append(errorBannerEl, provisionalBannerEl);

  // 3) 본문 작업 공간 (왼쪽 집계 및 목록 독립 스크롤 + 오른쪽 입력 폼 독립 스크롤)
  const workspace = makeEl(doc, 'div', 'rev-workspace');
  const mainPane = makeEl(doc, 'div', 'rev-main-pane');
  const sidePane = makeEl(doc, 'aside', 'rev-side-pane');
  sidePane.setAttribute('aria-label', '자세히와 새 거래');

  const flowSection = makeEl(doc, 'section', 'rev-section rev-flow-section');
  flowSection.setAttribute('aria-labelledby', `${uid}-sec-flow`);
  const flowHead = makeEl(doc, 'div', 'rev-sec-head');
  const flowTitle = makeEl(doc, 'h3', 'rev-sec-title', '월별로 남은 돈');
  flowTitle.id = `${uid}-sec-flow`;
  const flowSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '수수료를 뺀 입금에서 사업 지출을 뺀 금액이라 계좌 잔액과 다를 수 있습니다. 분류하지 않은 영수증은 사업비로 잠정 포함하고 개인 결제는 뺍니다.'
  );
  flowHead.append(flowTitle, flowSub);
  const flowBody = makeEl(doc, 'div', 'rev-totals-stack');

  const MGMT_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
  const MGMT_DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(\d{2})$/;
  const REPORT_METRICS = Object.freeze([
    ['sales', '순매출'],
    ['net', '순입금'],
    ['spend', '순지출'],
    ['fees', '수수료'],
    ['cashLeft', '입금 기준 차액'],
    ['salesLeft', '매출 기준 차액'],
  ]);

  function hasMgmtMoney(v) {
    return (typeof v === 'string' && v.trim() !== '') || (typeof v === 'number' && Number.isFinite(v));
  }
  function getMonthLastDay(ym) {
    if (typeof ym !== 'string' || !MGMT_MONTH_RE.test(ym)) return 31;
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m, 0).getDate();
  }
  function isValidMgmtIsoDate(s) {
    if (typeof s !== 'string') return false;
    const m = MGMT_DATE_RE.exec(s.trim());
    if (!m) return false;
    const day = Number(m[3]);
    return day >= 1 && day <= getMonthLastDay(`${m[1]}-${m[2]}`);
  }
  function shiftYearMonth(ym, deltaMonths) {
    if (typeof ym !== 'string' || !MGMT_MONTH_RE.test(ym)) return '';
    const [y, m] = ym.split('-').map(Number);
    const total = y * 12 + (m - 1) + deltaMonths;
    const ny = Math.floor(total / 12);
    const nm = (total % 12) + 1;
    return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}`;
  }
  function nextMonthFromToday(todayStr) {
    if (isValidMgmtIsoDate(todayStr)) {
      return shiftYearMonth(todayStr.trim().slice(0, 7), 1);
    }
    const now = new Date();
    return shiftYearMonth(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`, 1);
  }
  function fmtKoMonth(ym) {
    if (typeof ym !== 'string') return '';
    const s = ym.trim();
    if (!MGMT_MONTH_RE.test(s)) return s;
    const [y, m] = s.split('-');
    return `${y}년 ${Number(m)}월`;
  }
  function fmtKoDate(iso) {
    if (typeof iso !== 'string') return '';
    const s = iso.trim();
    const m = MGMT_DATE_RE.exec(s);
    if (!m) return s;
    return `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일`;
  }
  function isValidForecastMonthDate(dateStr, forecastMonth) {
    if (!isValidMgmtIsoDate(dateStr) || !MGMT_MONTH_RE.test(forecastMonth)) return false;
    return dateStr.trim().slice(0, 7) === forecastMonth;
  }

  const toggledCheckCurrencies = new Map();
  const pendingCheckKeysByCurrency = new Map();
  const flowDetailsByCurrency = new Map();
  const flowDetailsInitialOpen = new WeakMap();
  let checkDetailsMonth = '';
  const pendingRuleKeys = new Set();
  const dynamicActionBtns = new Set();
  const focusMetaMap = new WeakMap();
  let nextFocusCandidates = [];
  let pendingActionBtn = null;
  let lastRetryAction = null;
  let lastRetryLabel = '';
  let planDateTouched = false;

  const flowContentWrap = makeEl(doc, 'div', 'rev-flow-content-wrap');
  const mgmtRoot = makeEl(doc, 'div', 'rev-mgmt-root');

  const retryWrap = makeEl(doc, 'div', 'rev-retry-bar');
  retryWrap.hidden = true;

  const reportBlock = makeEl(doc, 'div', 'rev-mgmt-block rev-report-block');
  const reportHead = makeEl(doc, 'div', 'rev-sec-head');
  const reportTitle = makeEl(doc, 'h3', 'rev-sec-title', '월별 경영 보고서');
  reportTitle.id = `${uid}-sec-report`;
  const reportSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '지난달과 견줘 차액이 얼마나 바뀌었고 무엇이 가장 크게 움직였는지 봅니다. 이번 달은 오늘까지의 기록으로 견줍니다.'
  );
  const reportPeriodNote = makeEl(doc, 'p', 'rev-mgmt-period-note');
  reportHead.append(reportTitle, reportSub, reportPeriodNote);
  const reportBody = makeEl(doc, 'div', 'rev-totals-stack');
  reportBlock.append(reportHead, reportBody);

  const forecastBlock = makeEl(doc, 'div', 'rev-mgmt-block rev-forecast-block');
  const forecastHead = makeEl(doc, 'div', 'rev-sec-head');
  const forecastTitle = makeEl(doc, 'h3', 'rev-sec-title', '다음 달 전망');
  forecastTitle.id = `${uid}-sec-forecast`;
  const forecastSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '다음 달에 들어올 미수에서 예정 지출과 고정비를 뺀 예상입니다. 늦은 미수와 수수료, 세금은 넣지 않습니다.'
  );
  const forecastPeriodNote = makeEl(doc, 'p', 'rev-mgmt-period-note');
  forecastHead.append(forecastTitle, forecastSub, forecastPeriodNote);
  const forecastBody = makeEl(doc, 'div', 'rev-totals-stack');
  forecastBlock.append(forecastHead, forecastBody);

  const planBlock = makeEl(doc, 'div', 'rev-mgmt-block rev-plan-block');
  const planHead = makeEl(doc, 'div', 'rev-sec-head');
  const planTitle = makeEl(doc, 'h3', 'rev-sec-title', '예정 사업 지출');
  planTitle.id = `${uid}-sec-plan`;
  const planSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '다음 달에 나갈 돈을 미리 적어 둡니다. 실제로 나가면 거래로 따로 적고, 일정이 취소되면 여기서도 취소해 두 번 빠지지 않게 합니다.'
  );
  const planRangeNote = makeEl(doc, 'p', 'rev-mgmt-period-note');
  planHead.append(planTitle, planSub, planRangeNote);

  const planForm = makeEl(doc, 'form', 'rev-form rev-plan-form');
  planForm.setAttribute('novalidate', 'novalidate');
  const planFormGrid = makeEl(doc, 'div', 'rev-plan-form-grid');

  const planDateField = makeEl(doc, 'div', 'rev-field');
  const planDateLabel = makeEl(doc, 'label', '', '예정 날짜');
  planDateLabel.setAttribute('for', `${uid}-plan-date`);
  const planDateInput = makeEl(doc, 'input', 'rev-input');
  planDateInput.id = `${uid}-plan-date`;
  planDateInput.type = 'date';
  planDateInput.addEventListener('input', () => { planDateTouched = true; });
  planDateInput.addEventListener('change', () => { planDateTouched = true; });
  planDateField.append(planDateLabel, planDateInput);

  const planCurField = makeEl(doc, 'div', 'rev-field');
  const planCurLabel = makeEl(doc, 'label', '', '통화');
  planCurLabel.setAttribute('for', `${uid}-plan-cur`);
  const planCurrencySelect = makeEl(doc, 'select', 'rev-select');
  planCurrencySelect.id = `${uid}-plan-cur`;
  for (const cur of CURRENCIES) {
    const opt = makeEl(doc, 'option', '', CURRENCY_LABEL[cur] || cur);
    opt.value = cur;
    planCurrencySelect.append(opt);
  }
  planCurrencySelect.value = 'KRW';
  planCurField.append(planCurLabel, planCurrencySelect);

  const planAmtField = makeEl(doc, 'div', 'rev-field');
  const planAmtLabel = makeEl(doc, 'label', '', '금액');
  planAmtLabel.setAttribute('for', `${uid}-plan-amt`);
  const planAmountInput = makeEl(doc, 'input', 'rev-input');
  planAmountInput.id = `${uid}-plan-amt`;
  planAmountInput.type = 'text';
  planAmountInput.setAttribute('inputmode', 'decimal');
  planAmountInput.setAttribute('autocomplete', 'off');
  planAmountInput.setAttribute('placeholder', '양수 금액');
  planAmtField.append(planAmtLabel, planAmountInput);

  const planIdField = makeEl(doc, 'div', 'rev-field');
  const planIdLabel = makeEl(doc, 'label', '', '일정번호');
  planIdLabel.setAttribute('for', `${uid}-plan-id`);
  const planIdInput = makeEl(doc, 'input', 'rev-input');
  planIdInput.id = `${uid}-plan-id`;
  planIdInput.type = 'text';
  planIdInput.setAttribute('autocomplete', 'off');
  planIdInput.setAttribute('placeholder', '고유 일정번호');
  planIdField.append(planIdLabel, planIdInput);

  planFormGrid.append(planDateField, planCurField, planAmtField, planIdField);

  const planFormActions = makeEl(doc, 'div', 'rev-plan-form-actions');
  const planSubmitBtn = makeEl(doc, 'button', 'rev-btn rev-plan-submit', '예정 지출 등록');
  planSubmitBtn.type = 'submit';
  planSubmitBtn.setAttribute('aria-label', '예정 지출 등록');
  planFormActions.append(planSubmitBtn);

  const planHintEl = makeEl(doc, 'p', 'rev-hint');
  planHintEl.setAttribute('role', 'status');

  planForm.append(planFormGrid, planFormActions, planHintEl);
  planForm.addEventListener('submit', (ev) => { onSubmitPlan(ev); });
  planSubmitBtn.addEventListener('click', (ev) => { onSubmitPlan(ev); });

  const planListBody = makeEl(doc, 'div', 'rev-plan-list');
  planBlock.append(planHead, planForm, planListBody);

  mgmtRoot.append(retryWrap, reportBlock, forecastBlock, planBlock);
  flowSection.append(flowContentWrap, mgmtRoot);
  flowSection.hidden = true;

  // 왼쪽 3-1: 경고 및 입금기한 + 폴더 자동 점검 설정 (최우선 배치)
  const issueSection = makeEl(doc, 'section', 'rev-section');
  issueSection.setAttribute('aria-labelledby', `${uid}-sec-issues`);
  const issueHead = makeEl(doc, 'div', 'rev-sec-head');
  const issueTitle = makeEl(doc, 'h3', 'rev-sec-title', '확인할 것');
  issueTitle.id = `${uid}-sec-issues`;
  const issueSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '전용 폴더에 매출양식.csv(UTF-8) 꼴로 넣으면 점검할 때 불러옵니다.'
  );
  issueHead.append(issueTitle, issueSub);

  const settingsBar = makeEl(doc, 'div', 'rev-settings-bar');
  const autoToggleBtn = makeEl(doc, 'button', '', '폴더 자동 점검 켜기 (현재 꺼짐)');
  autoToggleBtn.type = 'button';
  autoToggleBtn.setAttribute('data-rev-act', 'toggle-auto');
  autoToggleBtn.setAttribute('aria-pressed', 'false');

  const leadGroup = makeEl(doc, 'div', 'rev-lead-group');
  const leadLabel = makeEl(doc, 'label', '', '기한 미리 알림(0~30일)');
  leadLabel.setAttribute('for', `${uid}-lead`);
  const leadInput = makeEl(doc, 'input', 'rev-lead-input');
  leadInput.type = 'number';
  leadInput.id = `${uid}-lead`;
  leadInput.min = '0';
  leadInput.max = '30';
  leadInput.step = '1';
  leadInput.value = '7';
  const leadSaveBtn = makeEl(doc, 'button', 'rev-btn-small', '알림 일수 저장');
  leadSaveBtn.type = 'button';
  leadSaveBtn.setAttribute('data-rev-act', 'save-lead');
  leadGroup.append(leadLabel, leadInput, leadSaveBtn);

  settingsBar.append(autoToggleBtn, leadGroup);
  const issueBody = makeEl(doc, 'div', 'rev-issue-body');
  issueSection.append(issueHead, settingsBar, issueBody);

  // 왼쪽 3-2: 통화별 합계
  const totalsSection = makeEl(doc, 'section', 'rev-section');
  totalsSection.setAttribute('aria-labelledby', `${uid}-sec-totals`);
  const totalsHead = makeEl(doc, 'div', 'rev-sec-head');
  const totalsTitle = makeEl(doc, 'h3', 'rev-sec-title', '통화별 합계');
  totalsTitle.id = `${uid}-sec-totals`;
  const totalsSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '매출과 입금, 비용은 고른 달, 미수와 연체는 오늘 기준입니다.'
  );
  totalsHead.append(totalsTitle, totalsSub);
  const totalsBody = makeEl(doc, 'div', 'rev-totals-stack');
  totalsSection.append(totalsHead, totalsBody);

  // 왼쪽 3-3: 담당 부서 및 사업별 합계
  const deptSection = makeEl(doc, 'section', 'rev-section');
  deptSection.setAttribute('aria-labelledby', `${uid}-sec-depts`);
  const deptHead = makeEl(doc, 'div', 'rev-sec-head');
  const deptTitle = makeEl(doc, 'h3', 'rev-sec-title', '부서와 사업별 합계');
  deptTitle.id = `${uid}-sec-depts`;
  const deptSub = makeEl(doc, 'p', 'rev-sec-sub', '부서 또는 사업과 통화별 상세 집계입니다.');
  deptHead.append(deptTitle, deptSub);
  const deptBody = makeEl(doc, 'div', 'rev-dept-body');
  deptSection.append(deptHead, deptBody);

  // 왼쪽 3-4: 월 거래 내역 (최근순 50개씩 + 페이지 이동 + 취소)
  const entriesSection = makeEl(doc, 'section', 'rev-section');
  entriesSection.setAttribute('aria-labelledby', `${uid}-sec-entries`);
  const entriesHead = makeEl(doc, 'div', 'rev-sec-head');
  const entriesTitle = makeEl(doc, 'h3', 'rev-sec-title', '거래 내역');
  entriesTitle.id = `${uid}-sec-entries`;
  const entriesSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '줄을 누르면 자세히 보입니다. 내보내기는 등록된 거래만 담습니다.'
  );
  entriesHead.append(entriesTitle, entriesSub);
  const entriesBody = makeEl(doc, 'div', 'rev-entries-body');
  const pagerBar = makeEl(doc, 'div', 'rev-pager');
  const pagerInfo = makeEl(doc, 'span', 'rev-pager-info');
  const pagerBtns = makeEl(doc, 'div', 'rev-pager-btns');
  const prevPageBtn = makeEl(doc, 'button', 'rev-btn-small', '이전 50건');
  prevPageBtn.type = 'button';
  prevPageBtn.setAttribute('data-rev-act', 'prev-page');
  const nextPageBtn = makeEl(doc, 'button', 'rev-btn-small', '다음 50건');
  nextPageBtn.type = 'button';
  nextPageBtn.setAttribute('data-rev-act', 'next-page');
  pagerBtns.append(prevPageBtn, nextPageBtn);
  pagerBar.append(pagerInfo, pagerBtns);
  entriesSection.append(entriesHead, entriesBody, pagerBar);

  // 왼쪽 3-5: 저장 위치 및 데이터 삭제 고지 (필수 안내)
  const privacyNote = makeEl(
    doc,
    'p',
    'rev-privacy-note',
    '매출 기록과 전용 폴더 파일은 로그인한 앱 회원별로 이 PC에 저장됩니다. 이 PC의 같은 사용자 계정을 쓰는 사람은 저장된 파일을 볼 수 있으며, 이 PC의 내 자료 지우기에서 회원 전체 「모두 지우기」를 눌러 지울 때만 매출 기록과 매출 전용 폴더에 넣은 CSV 원본, 내보낸 파일도 함께 지워집니다. 회사 칸을 개별로 지워도 매출 기록과 전용 폴더 파일은 유지됩니다.'
  );

  const businessUi = createBusiness({
    doc,
    uid,
    request: (action, payload) => requestBusiness(action, payload),
  });

  // 맨 위 큰 숫자 띠(이번 달 매출, 미수, 지출, 차액). 통화별 합계와 같은 자료만 보인다.
  const kpiBand = makeEl(doc, 'div', 'rev-kpi-band');
  kpiBand.setAttribute('aria-label', '이번 달 숫자');
  kpiBand.hidden = true;

  // 오른쪽 칸 맨 위: 거래 목록에서 고른 줄의 자세히
  const entryDetail = makeEl(doc, 'section', 'rev-entry-detail');
  entryDetail.setAttribute('aria-label', '고른 거래');
  entryDetail.setAttribute('aria-live', 'polite');
  entryDetail.hidden = true;
  let selectedEntryId = '';

  mainPane.append(kpiBand, entriesSection, flowSection, businessUi.root, totalsSection, deptSection, privacyNote);

  // 오른쪽 3-6: 거래 직접 추가 폼 (주기적 갱신 중에도 입력 상태 100% 보존)
  const formHead = makeEl(doc, 'div', 'rev-sec-head');
  const formTitle = makeEl(doc, 'h3', 'rev-sec-title', '새 거래');
  const formSub = makeEl(doc, 'p', 'rev-sec-sub', '같은 청구 건은 관리번호를 같게 적어 묶습니다.');
  formHead.append(formTitle, formSub);

  const form = makeEl(doc, 'form', 'rev-form');
  form.setAttribute('novalidate', '');

  // 종류 & 통화
  const rowTypeCurr = makeEl(doc, 'div', 'rev-field-row');
  const fieldType = makeEl(doc, 'div', 'rev-field');
  const labelType = makeEl(doc, 'label', '', '종류');
  labelType.setAttribute('for', `${uid}-type`);
  const selectType = makeEl(doc, 'select', '');
  selectType.id = `${uid}-type`;
  selectType.name = 'type';
  for (const t of ENTRY_TYPES) {
    const opt = makeEl(doc, 'option', '', t);
    opt.value = t;
    selectType.append(opt);
  }
  selectType.value = '매출';
  fieldType.append(labelType, selectType);

  const fieldCurrency = makeEl(doc, 'div', 'rev-field');
  const labelCurrency = makeEl(doc, 'label', '', '통화');
  labelCurrency.setAttribute('for', `${uid}-currency`);
  const selectCurrency = makeEl(doc, 'select', '');
  selectCurrency.id = `${uid}-currency`;
  selectCurrency.name = 'currency';
  for (const c of CURRENCIES) {
    const opt = makeEl(doc, 'option', '', CURRENCY_LABEL[c] || c);
    opt.value = c;
    selectCurrency.append(opt);
  }
  selectCurrency.value = 'KRW';
  fieldCurrency.append(labelCurrency, selectCurrency);
  rowTypeCurr.append(fieldType, fieldCurrency);

  const typeHintEl = makeEl(doc, 'p', 'rev-hint', TYPE_GUIDE['매출']);

  // 관리번호(ref)
  const fieldRef = makeEl(doc, 'div', 'rev-field');
  const labelRef = makeEl(doc, 'label', '', '관리번호 (동일 청구 건 묶음)');
  labelRef.setAttribute('for', `${uid}-ref`);
  const inputRef = makeEl(doc, 'input', '');
  inputRef.type = 'text';
  inputRef.id = `${uid}-ref`;
  inputRef.name = 'ref';
  inputRef.maxLength = 64;
  inputRef.placeholder = '예: 2026-고객사A-01';
  inputRef.autocomplete = 'off';
  const refHintEl = makeEl(doc, 'p', 'rev-hint');
  refHintEl.hidden = true;
  fieldRef.append(labelRef, inputRef, refHintEl);

  // 거래일(date) & 담당 부서(dept)
  const rowDateDept = makeEl(doc, 'div', 'rev-field-row');
  const fieldDate = makeEl(doc, 'div', 'rev-field');
  const labelDate = makeEl(doc, 'label', '', '거래일 (오늘 이전 또는 오늘)');
  labelDate.setAttribute('for', `${uid}-date`);
  const inputDate = makeEl(doc, 'input', '');
  inputDate.type = 'date';
  inputDate.id = `${uid}-date`;
  inputDate.name = 'date';
  fieldDate.append(labelDate, inputDate);

  const fieldDept = makeEl(doc, 'div', 'rev-field');
  const labelDept = makeEl(doc, 'label', '', '담당 부서 / 사업명');
  labelDept.setAttribute('for', `${uid}-dept`);
  const inputDept = makeEl(doc, 'input', '');
  inputDept.type = 'text';
  inputDept.id = `${uid}-dept`;
  inputDept.name = 'dept';
  inputDept.maxLength = 64;
  inputDept.value = '일반';
  inputDept.placeholder = '일반';
  fieldDept.append(labelDept, inputDept);
  rowDateDept.append(fieldDate, fieldDept);

  // 금액(amount)
  const fieldAmount = makeEl(doc, 'div', 'rev-field');
  const labelAmount = makeEl(doc, 'label', '', '금액 (실제 통화 단위)');
  labelAmount.setAttribute('for', `${uid}-amount`);
  const inputAmount = makeEl(doc, 'input', '');
  inputAmount.type = 'text';
  inputAmount.inputMode = 'decimal';
  inputAmount.id = `${uid}-amount`;
  inputAmount.name = 'amount';
  inputAmount.placeholder = '예: 1500000 또는 120.50';
  inputAmount.autocomplete = 'off';
  fieldAmount.append(labelAmount, inputAmount);

  // 입금기한(due: 매출만 필수) & 수수료(fee: 입금만 선택)
  const fieldDue = makeEl(doc, 'div', 'rev-field');
  const labelDue = makeEl(doc, 'label', '', '입금기한 (매출 필수)');
  labelDue.setAttribute('for', `${uid}-due`);
  const inputDue = makeEl(doc, 'input', '');
  inputDue.type = 'date';
  inputDue.id = `${uid}-due`;
  inputDue.name = 'due';
  fieldDue.append(labelDue, inputDue);

  const fieldFee = makeEl(doc, 'div', 'rev-field');
  const labelFee = makeEl(doc, 'label', '', '수수료 (입금만 선택 입력)');
  labelFee.setAttribute('for', `${uid}-fee`);
  const inputFee = makeEl(doc, 'input', '');
  inputFee.type = 'text';
  inputFee.inputMode = 'decimal';
  inputFee.id = `${uid}-fee`;
  inputFee.name = 'fee';
  inputFee.placeholder = '없으면 비워 두세요';
  inputFee.autocomplete = 'off';
  fieldFee.append(labelFee, inputFee);

  // 거래번호(id: 자동 고유번호 기본 생성 + 직접 변경 가능 + 재시도 시 고정)
  const fieldId = makeEl(doc, 'div', 'rev-field');
  const labelId = makeEl(doc, 'label', '', '거래번호 (자동 생성, 직접 수정 가능)');
  labelId.setAttribute('for', `${uid}-id`);
  const idLine = makeEl(doc, 'div', 'rev-id-line');
  const inputId = makeEl(doc, 'input', '');
  inputId.type = 'text';
  inputId.id = `${uid}-id`;
  inputId.name = 'id';
  inputId.maxLength = 64;
  inputId.autocomplete = 'off';
  const regenIdBtn = makeEl(doc, 'button', 'rev-btn-small', '새 번호');
  regenIdBtn.type = 'button';
  regenIdBtn.setAttribute('data-rev-act', 'regen-id');
  idLine.append(inputId, regenIdBtn);
  const idHintEl = makeEl(doc, 'p', 'rev-hint', '한글, 영문, 숫자로 시작하며 최대 64자입니다. 취소한 거래번호는 다시 쓸 수 없습니다.');
  fieldId.append(labelId, idLine, idHintEl);

  const formErrorEl = makeEl(doc, 'p', 'rev-form-error');
  formErrorEl.setAttribute('role', 'alert');
  formErrorEl.setAttribute('data-rev-form-error', '');
  formErrorEl.hidden = true;

  const submitBtn = makeEl(doc, 'button', 'rev-btn-primary', '거래 저장');
  submitBtn.type = 'button';
  submitBtn.setAttribute('data-rev-act', 'add-submit');

  form.append(
    rowTypeCurr,
    typeHintEl,
    fieldRef,
    rowDateDept,
    fieldAmount,
    fieldDue,
    fieldFee,
    fieldId,
    formErrorEl,
    submitBtn
  );
  const formSection = makeEl(doc, 'section', 'rev-section rev-form-section');
  formSection.append(formHead, form);
  sidePane.append(entryDetail, issueSection, formSection);
  workspace.append(mainPane, sidePane);
  const statusBar = makeEl(doc, 'footer', 'rev-statusbar');
  statusBar.append(statusBannerEl);
  dialog.append(topbar, bannersEl, workspace, statusBar);
  root.append(launcher, dialog);

  // 내부 상태
  let activeOwner = '';
  let pendingBusinessRes = null;
  let gen = 0;
  let pollGen = 0;
  let busy = false;
  let disposed = false;
  let panelOpen = false;
  let suspended = false;
  let autoTimer = null;
  let dateTouched = false;
  let monthInvalid = false;
  let formLocked = false;
  let formLockGen = 0;
  let pendingDayRefresh = false;
  let lastLocalDay = '';
  let entryTableCtx = null;

  const makeInitialState = () => {
    const now = new Clock();
    const today = localDay(now);
    lastLocalDay = today;
    return {
      month: localMonth(now),
      today,
      offset: 0,
      auto: false,
      leadDays: 7,
      lastCheck: null,
      totals: [],
      departments: [],
      issues: [],
      entries: [],
      totalEntries: 0,
      scan: null,
      flow: null,
      errorText: '',
      statusText: '',
      confirmVoidId: '',
      loadedOnce: false,
    };
  };

  let state = makeInitialState();

  function hasApi() {
    return Boolean(resolveRevenueCall(api));
  }

  function clearAutoTimer() {
    if (autoTimer !== null) {
      const clearT = win?.clearTimeout ? win.clearTimeout.bind(win) : clearTimeout;
      clearT(autoTimer);
      autoTimer = null;
    }
  }

  function syncLocalToday() {
    const nowDay = localDay(new Clock());
    if (!isValidIsoDate(nowDay) || nowDay === lastLocalDay) return false;
    lastLocalDay = nowDay;
    if (nowDay === state.today) return false;
    const prevToday = state.today;
    state.today = nowDay;
    pendingDayRefresh = true;
    inputDate.max = nowDay;
    if (!dateTouched && (!inputDate.value || inputDate.value === prevToday)) {
      inputDate.value = nowDay;
    }
    renderHeaderAndSettings();
    return true;
  }

  function scheduleAutoRefresh() {
    clearAutoTimer();
    if (disposed || !panelOpen || !activeOwner || suspended || doc?.hidden) return;
    const setT = win?.setTimeout ? win.setTimeout.bind(win) : setTimeout;
    autoTimer = setT(() => {
      autoTimer = null;
      if (disposed || !panelOpen || !activeOwner || suspended || doc?.hidden) return;
      const dayChanged = syncLocalToday();
      if (dayChanged || pendingDayRefresh || state.auto) {
        void pollLatestSnapshot({ force: dayChanged || pendingDayRefresh });
      } else {
        scheduleAutoRefresh();
      }
    }, AUTO_POLL_MS);
    autoTimer?.unref?.();
  }

  function syncTypeDependentFields() {
    const t = selectType.value || '매출';
    typeHintEl.textContent = TYPE_GUIDE[t] || '';
    const isSales = t === '매출';
    const isDeposit = t === '입금';
    inputDue.disabled = formLocked || !isSales;
    fieldDue.hidden = !isSales;
    inputFee.disabled = formLocked || !isDeposit;
    fieldFee.hidden = !isDeposit;
    updateRefDuplicateHint();
  }

  function updateRefDuplicateHint() {
    const ref = String(inputRef.value || '').trim();
    const t = selectType.value;
    if (!ref || (t !== '계약' && t !== '매출')) {
      refHintEl.textContent = '';
      refHintEl.hidden = true;
      return;
    }
    const dup = state.entries.some(e => !e.voided && e.ref === ref && e.type === t);
    if (dup) {
      refHintEl.className = 'rev-hint is-warn';
      refHintEl.textContent = `현재 목록에 관리번호 ${ref}의 ${t} 내역이 이미 있습니다. 같은 관리번호에는 ${t}을 한 건만 등록할 수 있습니다.`;
      refHintEl.hidden = false;
    } else {
      refHintEl.textContent = '';
      refHintEl.hidden = true;
    }
  }

  function resetFormInputs() {
    const today = state.today || localDay(new Clock());
    selectType.value = '매출';
    selectCurrency.value = 'KRW';
    inputRef.value = '';
    inputDate.value = today;
    inputDate.max = today;
    dateTouched = false;
    inputDept.value = '일반';
    inputAmount.value = '';
    inputFee.value = '';
    inputDue.value = '';
    inputId.value = generateEntryId(today);
    formErrorEl.textContent = '';
    formErrorEl.hidden = true;
    syncTypeDependentFields();
  }

  function setFormLocked(locked) {
    formLocked = locked;
    const formControls = [
      selectType,
      selectCurrency,
      inputRef,
      inputDate,
      inputDept,
      inputAmount,
      inputDue,
      inputFee,
      inputId,
      regenIdBtn,
    ];
    for (const ctrl of formControls) {
      ctrl.disabled = locked;
    }
    if (!locked) {
      syncTypeDependentFields();
    }
  }

  function setBusy(next) {
    busy = next;
    syncMgmtBusyState(next);
    businessUi.setBusy(Boolean(next));
    const controls = [
      prevMonthBtn,
      monthInput,
      nextMonthBtn,
      refreshBtn,
      scanBtn,
      folderBtn,
      exportBtn,
      autoToggleBtn,
      leadSaveBtn,
      prevPageBtn,
      nextPageBtn,
      regenIdBtn,
      submitBtn,
    ];
    for (const ctrl of controls) {
      if (next) ctrl.setAttribute('aria-disabled', 'true');
      else ctrl.removeAttribute('aria-disabled');
    }
    if (entryTableCtx) {
      for (const r of entryTableCtx.rows.values()) {
        if (!r.voidBtn) continue;
        if (next) r.voidBtn.setAttribute('aria-disabled', 'true');
        else r.voidBtn.removeAttribute('aria-disabled');
      }
      for (const btn of [entryTableCtx.confirmYes, entryTableCtx.confirmNo]) {
        if (!btn) continue;
        if (next) btn.setAttribute('aria-disabled', 'true');
        else btn.removeAttribute('aria-disabled');
      }
    }
    if (next) dialog.setAttribute('aria-busy', 'true');
    else dialog.removeAttribute('aria-busy');
    updatePagerButtons();
  }

  function updatePagerButtons() {
    const total = Math.max(0, state.totalEntries);
    const hasPrev = state.offset > 0;
    const hasNext = state.offset + PAGE_SIZE < total;
    prevPageBtn.disabled = busy || monthInvalid || !hasPrev;
    nextPageBtn.disabled = busy || monthInvalid || !hasNext;
    exportBtn.disabled = monthInvalid;
    refreshBtn.disabled = monthInvalid;
    if (busy || monthInvalid) {
      exportBtn.setAttribute('aria-disabled', 'true');
      refreshBtn.setAttribute('aria-disabled', 'true');
    } else {
      exportBtn.removeAttribute('aria-disabled');
      refreshBtn.removeAttribute('aria-disabled');
    }
  }

  function ensureValidMonthInput() {
    const raw = String(monthInput.value || '').trim();
    if (monthInvalid || !MONTH_RE.test(raw)) {
      monthInvalid = true;
      state.errorText = MONTH_FORMAT_ERROR;
      state.statusText = '';
      updatePagerButtons();
      renderBanners();
      return false;
    }
    return true;
  }

  function renderBanners() {
    const errText = state.errorText || (monthInvalid ? MONTH_FORMAT_ERROR : '');
    const hasErr = Boolean(errText);
    errorBannerEl.textContent = errText;
    errorBannerEl.hidden = !hasErr;

    const isProvisional = state.loadedOnce && hasProvisionalState(state);
    provisionalBannerEl.hidden = !isProvisional;

    const hasStatus = Boolean(state.statusText);
    statusBannerEl.textContent = state.statusText;
    statusBannerEl.hidden = !hasStatus;
  }

  function renderHeaderAndSettings() {
    if (!monthInvalid && monthInput.value !== state.month) monthInput.value = state.month;
    metaText.textContent = `기준일 ${state.today} / 마지막 점검 ${fmtLastCheck(state.lastCheck)}`;

    autoToggleBtn.setAttribute('aria-pressed', String(state.auto));
    autoToggleBtn.className = state.auto ? 'rev-btn-active' : '';
    autoToggleBtn.textContent = state.auto
      ? '폴더 자동 점검 켜짐 (15분마다)'
      : '폴더 자동 점검 켜기 (현재 꺼짐)';

    if (!doc || doc.activeElement !== leadInput) {
      leadInput.value = String(state.leadDays);
    }
    if (state.today) {
      inputDate.max = state.today;
      if (!dateTouched && !inputDate.value) {
        inputDate.value = state.today;
      }
    }
  }

  function renderIssuesSection() {
    const scanErrors = state.scan?.errors || [];
    const issues = state.issues || [];
    if (!scanErrors.length && !issues.length) {
      const empty = makeEl(
        doc,
        'p',
        'rev-empty-text',
        state.loadedOnce
          ? '현재 확인된 파일 오류나 기한 경고가 없습니다.'
          : '매출 내역을 불러오고 있습니다.'
      );
      issueBody.replaceChildren(empty);
      return;
    }

    const list = makeEl(doc, 'ul', 'rev-issue-list');
    for (const errMsg of scanErrors) {
      const li = makeEl(doc, 'li', 'rev-issue-item');
      const tag = makeEl(doc, 'span', 'rev-issue-tag is-error', '폴더 파일 오류');
      const msg = makeEl(doc, 'span', 'rev-issue-msg', errMsg);
      li.append(tag, msg);
      list.append(li);
    }
    for (const item of issues) {
      const li = makeEl(doc, 'li', 'rev-issue-item');
      const kindLabel = ISSUE_KIND_KO[item.kind] || item.kind || '점검 필요';
      const tagText = item.ref ? `${kindLabel} (${item.ref})` : kindLabel;
      const isErrorKind =
        item.kind === 'overdue' ||
        item.kind === 'refund' ||
        item.kind === 'over_refund' ||
        item.kind === 'excess_refund' ||
        item.kind === 'error';
      const tag = makeEl(
        doc,
        'span',
        isErrorKind ? 'rev-issue-tag is-error' : 'rev-issue-tag',
        tagText
      );
      const msgText = formatIssueMoneyText(item.message) || '내역을 확인해 주세요.';
      const msg = makeEl(doc, 'span', 'rev-issue-msg', msgText);
      li.append(tag, msg);
      list.append(li);
    }
    issueBody.replaceChildren(list);
  }

  const ISSUE_RED_KINDS = new Set(['overdue', 'refund', 'over_refund', 'excess_refund', 'error']);

  function issuesForRef(ref) {
    if (!ref) return [];
    return (state.issues || []).filter(item => item && item.ref === ref);
  }

  function renderKpiBand() {
    const row = state.totals.find(r => r.currency === 'KRW') || state.totals[0];
    if (!row) {
      kpiBand.replaceChildren();
      kpiBand.hidden = true;
      return;
    }
    const cur = row.currency;
    const owe = isPositiveAmountString(row.outstanding);
    const late = isPositiveAmountString(row.overdue);
    // 지출과 차액은 아래 통합 집계와 같은 값을 쓴다. 결제 비서 영수증을 아직 확인하지 못했으면 금액 대신 확인할 일을 말한다
    const flow = state.flow && state.flow.month === state.month ? state.flow : null;
    const merged = flow && Array.isArray(flow.rows) ? flow.rows.find(r => r.currency === cur) : null;
    const held = Boolean(flow) && (flow.source === 'error' || Boolean(merged && (merged.conflicts > 0 || merged.spend === null || merged.salesLeft === null)));
    const spendCells = held
      ? [
        { k: '지출', v: '확인 후 표시', held: true, note: flow.source === 'error' ? '결제 비서 확인 필요' : '영수증 중복 확인 필요' },
        { k: '차액', v: '확인 후 표시', held: true, note: `직접 적은 비용 ${formatDecimalMoney(row.expenses, cur)}` },
      ]
      : merged
        ? [
          { k: '지출', v: formatDecimalMoney(merged.spend, cur), note: flow.source === 'missing' ? '직접 적은 비용' : '직접 비용과 영수증' },
          { k: '차액', v: formatDecimalMoney(merged.salesLeft, cur), note: '지출과 수수료를 뺀 매출' },
        ]
        : flow
          ? [
            { k: '지출', v: formatDecimalMoney(row.expenses, cur), note: flow.source === 'missing' ? '직접 적은 비용' : '이 달에 적은 비용과 영수증' },
            { k: '차액', v: formatDecimalMoney(row.balance, cur), note: '지출과 수수료를 뺀 매출' },
          ]
        : [
          { k: '지출', v: formatDecimalMoney(row.expenses, cur), note: '직접 적은 비용만' },
          { k: '차액', v: formatDecimalMoney(row.balance, cur), note: '영수증은 아직 빼지 않은 매출' },
        ];
    const cells = [
      { k: '매출', v: formatDecimalMoney(row.sales, cur), note: '환불과 감액을 뺀 금액' },
      {
        k: '미수',
        v: formatDecimalMoney(row.outstanding, cur),
        dot: late ? 'is-red' : (owe ? 'is-amber' : ''),
        note: late ? `늦음 ${formatDecimalMoney(row.overdue, cur)}` : '오늘 기준 받을 돈',
        noteCls: late ? 'is-red' : '',
      },
      ...spendCells,
    ];
    const nodes = cells.map(c => {
      const cell = makeEl(doc, 'div', 'rev-band-cell');
      const key = makeEl(doc, 'span', 'rev-band-k');
      if (c.dot) key.append(makeEl(doc, 'i', `rev-dot ${c.dot}`));
      key.append(makeEl(doc, 'span', '', c.k));
      cell.append(
        key,
        makeEl(doc, 'strong', c.held ? 'rev-band-v is-held' : 'rev-band-v', c.v),
        makeEl(doc, 'span', c.noteCls ? `rev-band-note ${c.noteCls}` : 'rev-band-note', c.note)
      );
      return cell;
    });
    const head = makeEl(doc, 'div', 'rev-band-head');
    head.append(makeEl(doc, 'span', 'rev-band-month', fmtKoMonth(state.month) || state.month));
    // 용도를 정하지 않은 영수증이 섞인 통합 값이면 아래 상자처럼 잠정이라고 밝힌다
    if (isCurrencyProvisional(state, row) || (flow?.source === 'ready' && merged?.provisional)) {
      const tag = makeEl(doc, 'span', 'rev-band-flag');
      tag.append(makeEl(doc, 'i', 'rev-dot is-amber'), makeEl(doc, 'span', '', '잠정'));
      head.append(tag);
    }
    if (state.totals.length > 1) {
      head.append(makeEl(doc, 'span', 'rev-band-more', `다른 통화 ${state.totals.length - 1}개는 아래 통화별 합계에 있습니다`));
    }
    const grid = makeEl(doc, 'div', 'rev-band-grid');
    grid.append(...nodes);
    kpiBand.replaceChildren(head, grid);
    kpiBand.hidden = false;
  }

  function renderEntryDetail() {
    const entry = selectedEntryId ? state.entries.find(e => e.id === selectedEntryId) : null;
    if (!entry) {
      selectedEntryId = '';
      entryDetail.replaceChildren();
      entryDetail.hidden = true;
      return;
    }
    const head = makeEl(doc, 'div', 'rev-detail-head');
    const kindLine = makeEl(doc, 'div', 'rev-detail-kindline');
    const fold = makeEl(doc, 'button', 'rev-btn-small rev-detail-fold', '접기');
    fold.type = 'button';
    fold.setAttribute('aria-label', '고른 거래 접기');
    fold.addEventListener('click', event => {
      if (disposed) return;
      event?.preventDefault?.();
      if (entryTableCtx?.rows) selectEntry(selectedEntryId, entryTableCtx.rows);
      else {
        selectedEntryId = '';
        renderEntryDetail();
      }
    });
    kindLine.append(makeEl(doc, 'span', 'rev-detail-kind', entry.voided ? `${entry.type} 취소됨` : entry.type), fold);
    head.append(kindLine, makeEl(doc, 'strong', 'rev-detail-amt', formatDecimalMoney(entry.amount, entry.currency)));
    const dl = makeEl(doc, 'dl', 'rev-detail-list');
    const rows = [['거래일', entry.date], ['관리번호', entry.ref], ['거래번호', entry.id], ['담당 부서', entry.dept || '일반']];
    if (entry.type === '매출' && entry.due) rows.push(['입금기한', entry.due]);
    if (entry.type === '입금' && entry.fee && isPositiveAmountString(entry.fee)) {
      rows.push(['수수료', formatDecimalMoney(entry.fee, entry.currency)]);
    }
    for (const [k, v] of rows) {
      const line = makeEl(doc, 'div', 'rev-detail-row');
      line.append(makeEl(doc, 'dt', '', k), makeEl(doc, 'dd', '', v));
      dl.append(line);
    }
    const parts = [head, dl];
    const notes = issuesForRef(entry.ref);
    if (notes.length) {
      const list = makeEl(doc, 'ul', 'rev-detail-issues');
      for (const item of notes) {
        const li = makeEl(doc, 'li', '');
        li.append(
          makeEl(doc, 'i', ISSUE_RED_KINDS.has(item.kind) ? 'rev-dot is-red' : 'rev-dot is-amber'),
          makeEl(doc, 'span', '', formatIssueMoneyText(item.message) || ISSUE_KIND_KO[item.kind] || '내역을 확인해 주세요.')
        );
        list.append(li);
      }
      parts.push(list);
    }
    const sameRef = entry.ref ? state.entries.filter(e => e.ref === entry.ref && e.id !== entry.id) : [];
    if (sameRef.length) {
      const wrap = makeEl(doc, 'div', 'rev-detail-same');
      wrap.append(makeEl(doc, 'p', 'rev-detail-sub', `지금 보이는 목록의 같은 관리번호 ${sameRef.length}건`));
      const sameList = makeEl(doc, 'dl', 'rev-detail-list');
      for (const e of sameRef) {
        const line = makeEl(doc, 'div', 'rev-detail-row');
        line.append(
          makeEl(doc, 'dt', '', `${e.date} ${e.type}${e.voided ? ' 취소됨' : ''}`),
          makeEl(doc, 'dd', 'is-num', formatDecimalMoney(e.amount, e.currency))
        );
        sameList.append(line);
      }
      wrap.append(sameList);
      parts.push(wrap);
    }
    entryDetail.replaceChildren(...parts);
    entryDetail.hidden = false;
  }

  function selectEntry(id, rows) {
    selectedEntryId = selectedEntryId === id ? '' : id;
    for (const [rid, r] of rows.entries()) {
      const on = rid === selectedEntryId;
      r.tr.className = on ? 'is-selected' : '';
      r.openBtn?.setAttribute('aria-pressed', String(on));
    }
    renderEntryDetail();
  }

  function renderTotalsSection() {
    renderKpiBand();
    if (!state.totals.length) {
      const empty = makeEl(doc, 'p', 'rev-empty-text', '표시할 통화별 합계가 없습니다.');
      totalsBody.replaceChildren(empty);
      return;
    }

    const boxes = state.totals.map(row => {
      const cur = row.currency;
      const hasProvisional = isCurrencyProvisional(state, row);
      const box = makeEl(doc, 'article', 'rev-currency-box');
      const head = makeEl(doc, 'div', 'rev-currency-head');
      head.append(
        makeEl(doc, 'span', '', `${CURRENCY_LABEL[cur] || cur} 합계`),
        makeEl(doc, 'span', '', hasProvisional ? `${state.month} 잠정 집계` : `${state.month} 기준`)
      );

      const kpiGrid = makeEl(doc, 'div', 'rev-kpi-grid');
      const kpis = [
        { label: '순매출 (환불, 감액 차감)', val: formatDecimalMoney(row.sales, cur), cls: '' },
        { label: '순입금 (환불, 반환, 수수료 차감)', val: formatDecimalMoney(row.net, cur), cls: '' },
        {
          label: '전체 기간 미수 (오늘 현재)',
          val: formatDecimalMoney(row.outstanding, cur),
          cls: isPositiveAmountString(row.outstanding) ? 'is-warn' : '',
        },
        {
          label: '전체 기간 연체 (오늘 현재)',
          val: formatDecimalMoney(row.overdue, cur),
          cls: isPositiveAmountString(row.overdue) ? 'is-overdue' : '',
        },
      ];
      for (const k of kpis) {
        const cell = makeEl(doc, 'div', 'rev-kpi-cell');
        cell.append(
          makeEl(doc, 'span', 'rev-kpi-label', k.label),
          makeEl(doc, 'strong', k.cls ? `rev-kpi-val ${k.cls}` : 'rev-kpi-val', k.val)
        );
        kpiGrid.append(cell);
      }

      const subGrid = makeEl(doc, 'div', 'rev-sub-metrics');
      const subs = [
        ['계약', formatDecimalMoney(row.contract, cur)],
        ['입금 원금', formatDecimalMoney(row.received, cur)],
        ['환불', formatDecimalMoney(row.refunds, cur)],
        ['반환', formatDecimalMoney(row.returned, cur)],
        ['감액', formatDecimalMoney(row.credit, cur)],
        ['수수료', formatDecimalMoney(row.fees, cur)],
        ['비용', formatDecimalMoney(row.expenses, cur)],
        ['매출 차액 (직접 비용과 수수료 차감)', formatDecimalMoney(row.balance, cur)],
      ];
      for (const [label, val] of subs) {
        const item = makeEl(doc, 'div', 'rev-sub-metric');
        item.append(makeEl(doc, 'span', '', label), makeEl(doc, 'b', '', val));
        subGrid.append(item);
      }

      box.append(head, kpiGrid, subGrid);
      return box;
    });

    totalsBody.replaceChildren(...boxes);
  }

  function renderDepartmentsSection() {
    if (!state.departments.length) {
      const empty = makeEl(doc, 'p', 'rev-empty-text', '표시할 부서 및 사업별 합계가 없습니다.');
      deptBody.replaceChildren(empty);
      return;
    }

    // 부서별 순매출 막대: 물음은 「어느 부서가 이번 달 매출을 가장 많이 냈나」. 위 숫자 띠와 같은 통화만(원화가 있으면 원화), 큰 순서로, 값은 막대 끝에 둔다.
    const barCur = (state.departments.find(d => d.currency === 'KRW') || state.departments[0])?.currency;
    const barRows = state.departments
      .filter(d => d.currency === barCur)
      .map(d => ({ name: d.dept || '일반', value: Number(d.sales), text: formatDecimalMoney(d.sales, d.currency) }))
      .filter(r => Number.isFinite(r.value))
      .sort((a, b) => b.value - a.value);
    const barMax = Math.max(0, ...barRows.map(r => r.value));
    const bars = makeEl(doc, 'div', 'rev-dept-bars');
    bars.setAttribute('aria-hidden', 'true');
    if (barRows.length > 1 && barMax > 0) {
      barRows.forEach((r, i) => {
        const line = makeEl(doc, 'div', i === 0 ? 'rev-bar-row is-top' : 'rev-bar-row');
        const track = makeEl(doc, 'div', 'rev-bar-track');
        const fill = makeEl(doc, 'i', 'rev-bar-fill');
        const pct = r.value > 0 ? Math.max(1, Math.round((r.value / barMax) * 100)) : 0;
        if (typeof fill.style?.setProperty === 'function') fill.style.setProperty('width', `calc((100% - 120px) * ${pct / 100})`); // 120px은 막대 끝 금액 자리
        track.append(fill, makeEl(doc, 'span', 'rev-bar-val', r.text));
        line.append(makeEl(doc, 'span', 'rev-bar-name', r.name), track);
        bars.append(line);
      });
    }

    const wrap = makeEl(doc, 'div', 'rev-table-wrap');
    const table = makeEl(doc, 'table', 'rev-table');
    const thead = makeEl(doc, 'thead');
    const headTr = makeEl(doc, 'tr');
    const headers = [
      ['부서 / 사업', false],
      ['통화', false],
      ['계약', true],
      ['순매출', true],
      ['입금 원금', true],
      ['환불', true],
      ['반환', true],
      ['감액', true],
      ['수수료', true],
      ['비용', true],
      ['순입금', true],
      ['매출 차액 (직접 비용과 수수료 차감)', true],
      ['전체 미수', true],
      ['전체 연체', true],
    ];
    for (const [title, isNum] of headers) {
      const th = makeEl(doc, 'th', isNum ? 'is-num' : '', title);
      th.setAttribute('scope', 'col');
      headTr.append(th);
    }
    thead.append(headTr);

    const tbody = makeEl(doc, 'tbody');
    for (const d of state.departments) {
      const cur = d.currency;
      const tr = makeEl(doc, 'tr');
      tr.append(
        makeEl(doc, 'td', '', d.dept || '일반'),
        makeEl(doc, 'td', '', cur),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.contract, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.sales, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.received, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.refunds, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.returned, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.credit, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.fees, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.expenses, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.net, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.balance, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.outstanding, cur)),
        makeEl(
          doc,
          'td',
          isPositiveAmountString(d.overdue) ? 'is-num is-overdue' : 'is-num',
          formatDecimalMoney(d.overdue, cur)
        )
      );
      tbody.append(tr);
    }

    table.append(thead, tbody);
    wrap.append(table);
    if (bars.children?.length) deptBody.replaceChildren(bars, wrap);
    else deptBody.replaceChildren(wrap);
  }

  function buildVoidConfirmRow(entry) {
    const confirmTr = makeEl(doc, 'tr', 'rev-void-confirm-row');
    confirmTr.setAttribute('data-confirm-for', entry.id);
    const confirmTd = makeEl(doc, 'td');
    confirmTd.setAttribute('colspan', '7');
    const confirmBox = makeEl(doc, 'div', 'rev-void-confirm-box');
    const confirmMsg = makeEl(
      doc,
      'span',
      '',
      `거래번호 ${entry.id} (${entry.type} ${formatDecimalMoney(entry.amount, entry.currency)}, 관리번호 ${entry.ref}) 행을 취소할까요? 취소 기록은 보존되며 이 거래번호는 다시 사용할 수 없습니다.`
    );
    const confirmActs = makeEl(doc, 'div', 'rev-void-confirm-acts');
    const confirmYes = makeEl(doc, 'button', 'rev-btn-small rev-btn-danger', '취소 확정');
    confirmYes.type = 'button';
    confirmYes.setAttribute('data-rev-act', 'confirm-void');
    confirmYes.setAttribute('data-entry-id', entry.id);
    if (busy) confirmYes.setAttribute('aria-disabled', 'true');
    confirmYes.addEventListener('click', event => {
      if (disposed || busy || isDisabled(confirmYes)) return;
      event?.preventDefault?.();
      void onConfirmVoid(entry.id);
    });

    const confirmNo = makeEl(doc, 'button', 'rev-btn-small', '유지');
    confirmNo.type = 'button';
    confirmNo.setAttribute('data-rev-act', 'cancel-void');
    confirmNo.setAttribute('data-entry-id', entry.id);
    if (busy) confirmNo.setAttribute('aria-disabled', 'true');
    confirmNo.addEventListener('click', event => {
      if (disposed || busy || isDisabled(confirmNo)) return;
      event?.preventDefault?.();
      toggleVoidConfirmRow('', { focusTarget: 'trigger', triggerEntryId: entry.id });
    });

    confirmActs.append(confirmYes, confirmNo);
    confirmBox.append(confirmMsg, confirmActs);
    confirmTd.append(confirmBox);
    confirmTr.append(confirmTd);
    return { confirmTr, confirmYes, confirmNo };
  }

  function toggleVoidConfirmRow(nextId, { focusTarget = '', triggerEntryId = '' } = {}) {
    const prevId = state.confirmVoidId;
    state.confirmVoidId = nextId;
    if (!entryTableCtx) {
      renderEntriesSection();
      if (focusTarget === 'confirm') {
        try { entryTableCtx?.confirmYes?.focus?.({ preventScroll: true }); } catch {}
      } else if (focusTarget === 'trigger') {
        const restoreId = triggerEntryId || prevId;
        try { entryTableCtx?.rows?.get(restoreId)?.voidBtn?.focus?.({ preventScroll: true }); } catch {}
      }
      return;
    }
    const { wrap, tbody, rows } = entryTableCtx;
    const savedScrollLeft = wrap.scrollLeft;

    if (prevId && rows.has(prevId)) {
      rows.get(prevId).voidBtn?.setAttribute('aria-expanded', 'false');
    }
    if (entryTableCtx.confirmTr) {
      const oldTr = entryTableCtx.confirmTr;
      if (typeof oldTr.remove === 'function') {
        oldTr.remove();
      } else if (typeof tbody.removeChild === 'function') {
        try { tbody.removeChild(oldTr); } catch {}
      } else {
        tbody.replaceChildren(...[...rows.values()].map(r => r.tr));
      }
      entryTableCtx.confirmTr = null;
      entryTableCtx.confirmYes = null;
      entryTableCtx.confirmNo = null;
    }

    if (nextId && rows.has(nextId)) {
      const targetRow = rows.get(nextId);
      if (!targetRow.entry.voided) {
        targetRow.voidBtn?.setAttribute('aria-expanded', 'true');
        const built = buildVoidConfirmRow(targetRow.entry);
        entryTableCtx.confirmTr = built.confirmTr;
        entryTableCtx.confirmYes = built.confirmYes;
        entryTableCtx.confirmNo = built.confirmNo;
        if (typeof targetRow.tr.after === 'function') {
          targetRow.tr.after(built.confirmTr);
        } else if (typeof tbody.insertBefore === 'function') {
          tbody.insertBefore(built.confirmTr, targetRow.tr.nextSibling || null);
        } else {
          const nextChildren = [];
          for (const r of rows.values()) {
            nextChildren.push(r.tr);
            if (r.entry.id === nextId) nextChildren.push(built.confirmTr);
          }
          tbody.replaceChildren(...nextChildren);
        }
        if (focusTarget === 'confirm') {
          try { built.confirmYes.focus?.({ preventScroll: true }); } catch {}
        }
      }
    } else if (focusTarget === 'trigger') {
      const restoreId = triggerEntryId || prevId;
      const restoreBtn = restoreId ? rows.get(restoreId)?.voidBtn : null;
      try { restoreBtn?.focus?.({ preventScroll: true }); } catch {}
    }

    if (typeof savedScrollLeft === 'number' && wrap.scrollLeft !== savedScrollLeft) {
      wrap.scrollLeft = savedScrollLeft;
    }
  }

  function renderEntriesSection() {
    const prevScrollLeft = entryTableCtx?.wrap ? entryTableCtx.wrap.scrollLeft : 0;
    let prevFocus = null;
    if (entryTableCtx && doc?.activeElement) {
      const active = doc.activeElement;
      if (active === entryTableCtx.confirmYes) {
        prevFocus = { kind: 'confirmYes', id: state.confirmVoidId };
      } else if (active === entryTableCtx.confirmNo) {
        prevFocus = { kind: 'confirmNo', id: state.confirmVoidId };
      } else {
        for (const [id, r] of entryTableCtx.rows.entries()) {
          if (r.voidBtn && active === r.voidBtn) {
            prevFocus = { kind: 'voidBtn', id };
            break;
          }
          if (r.openBtn && active === r.openBtn) {
            prevFocus = { kind: 'openBtn', id };
            break;
          }
        }
      }
    }

    const total = Math.max(0, state.totalEntries);
    if (!state.entries.length) {
      entryTableCtx = null;
      const empty = makeEl(doc, 'p', 'rev-empty-text', `${state.month}에 등록된 거래 내역이 없습니다.`);
      entriesBody.replaceChildren(empty);
      renderEntryDetail();
      pagerInfo.textContent = total > 0 ? `총 ${total}건 (현재 페이지 항목 없음)` : '총 0건';
      updatePagerButtons();
      return;
    }

    const start = state.offset + 1;
    const end = state.offset + state.entries.length;
    pagerInfo.textContent = `총 ${total}건 중 ${start}~${end}건 (최근순 50건씩 표시)`;
    updatePagerButtons();

    const wrap = makeEl(doc, 'div', 'rev-table-wrap');
    const table = makeEl(doc, 'table', 'rev-table');
    const thead = makeEl(doc, 'thead');
    const headTr = makeEl(doc, 'tr');
    const cols = [
      ['거래일', false],
      ['종류', false],
      ['관리번호 / 거래번호', false],
      ['담당 부서', false],
      ['금액', true],
      ['기한 / 수수료', false],
      ['관리', false],
    ];
    for (const [label, isNum] of cols) {
      const th = makeEl(doc, 'th', isNum ? 'is-num' : '', label);
      th.setAttribute('scope', 'col');
      headTr.append(th);
    }
    thead.append(headTr);

    const tbody = makeEl(doc, 'tbody');
    const rows = new Map();
    const ctx = {
      wrap,
      tbody,
      rows,
      confirmTr: null,
      confirmYes: null,
      confirmNo: null,
    };

    for (const entry of state.entries) {
      const tr = makeEl(doc, 'tr', entry.id === selectedEntryId ? 'is-selected' : '');
      tr.setAttribute('data-entry-id', entry.id);
      tr.addEventListener('click', event => {
        if (disposed) return;
        const t = event?.target;
        if (t && t !== tr && (t.tagName === 'BUTTON' || t.closest?.('button'))) return;
        selectEntry(entry.id, rows);
      });
      const refIssues = issuesForRef(entry.ref);
      const typeCell = makeEl(doc, 'td', 'rev-type-cell');
      if (refIssues.length) {
        const red = refIssues.some(item => ISSUE_RED_KINDS.has(item.kind));
        const dot = makeEl(doc, 'i', red ? 'rev-dot is-red' : 'rev-dot is-amber');
        dot.setAttribute('aria-hidden', 'true');
        typeCell.setAttribute('title', refIssues.map(item => ISSUE_KIND_KO[item.kind] || '확인 필요').join(', '));
        typeCell.append(dot);
      }
      typeCell.append(makeEl(doc, 'span', '', entry.type));

      const refCell = makeEl(doc, 'td');
      // 키보드로도 줄을 고를 수 있게 관리번호가 단추를 맡는다(줄 어디를 눌러도 같다)
      const openBtn = makeEl(doc, 'button', 'rev-entry-open', entry.ref || '번호 없음');
      openBtn.type = 'button';
      openBtn.setAttribute('data-rev-act', 'open-entry');
      openBtn.setAttribute('aria-pressed', String(entry.id === selectedEntryId));
      openBtn.setAttribute('aria-label', `${entry.ref || '번호 없음'} ${entry.type} 자세히`);
      openBtn.addEventListener('click', event => {
        if (disposed) return;
        event?.preventDefault?.();
        selectEntry(entry.id, rows);
      });
      refCell.append(
        openBtn,
        makeEl(doc, 'small', 'rev-entry-sub', `거래번호 ${entry.id}`)
      );

      const amtCell = makeEl(doc, 'td', 'is-num', formatDecimalMoney(entry.amount, entry.currency));

      const extraParts = [];
      if (entry.type === '매출' && entry.due) {
        extraParts.push(`입금기한 ${entry.due}`);
      }
      if (entry.type === '입금' && entry.fee && isPositiveAmountString(entry.fee)) {
        extraParts.push(`수수료 ${formatDecimalMoney(entry.fee, entry.currency)}`);
      }
      const extraCell = makeEl(doc, 'td', '', extraParts.join(' / ') || '-');

      const actCell = makeEl(doc, 'td');
      let voidBtn = null;
      if (entry.voided) {
        actCell.append(makeEl(doc, 'span', 'rev-entry-sub', '취소됨'));
      } else {
        const isConfirming = Boolean(state.confirmVoidId && state.confirmVoidId === entry.id);
        voidBtn = makeEl(doc, 'button', 'rev-btn-small rev-btn-danger', '행 취소');
        voidBtn.type = 'button';
        voidBtn.setAttribute('data-rev-act', 'ask-void');
        voidBtn.setAttribute('data-entry-id', entry.id);
        voidBtn.setAttribute('aria-label', `거래번호 ${entry.id} 행 취소`);
        voidBtn.setAttribute('aria-expanded', String(isConfirming));
        if (busy) voidBtn.setAttribute('aria-disabled', 'true');
        voidBtn.addEventListener('click', event => {
          if (disposed || busy || isDisabled(voidBtn)) return;
          event?.preventDefault?.();
          const opening = state.confirmVoidId !== entry.id;
          toggleVoidConfirmRow(opening ? entry.id : '', {
            focusTarget: opening ? 'confirm' : 'trigger',
            triggerEntryId: entry.id,
          });
        });
        actCell.append(voidBtn);
      }

      tr.append(
        makeEl(doc, 'td', 'is-num rev-date-cell', entry.date),
        typeCell,
        refCell,
        makeEl(doc, 'td', '', entry.dept || '일반'),
        amtCell,
        extraCell,
        actCell
      );
      tbody.append(tr);
      rows.set(entry.id, { entry, tr, voidBtn, openBtn });

      if (state.confirmVoidId && state.confirmVoidId === entry.id && !entry.voided) {
        const built = buildVoidConfirmRow(entry);
        ctx.confirmTr = built.confirmTr;
        ctx.confirmYes = built.confirmYes;
        ctx.confirmNo = built.confirmNo;
        tbody.append(built.confirmTr);
      }
    }

    table.append(thead, tbody);
    wrap.append(table);
    entryTableCtx = ctx;
    entriesBody.replaceChildren(wrap);
    renderEntryDetail();
    if (typeof prevScrollLeft === 'number' && prevScrollLeft > 0) {
      wrap.scrollLeft = prevScrollLeft;
    }
    if (prevFocus) {
      let nextFocusEl = null;
      if (prevFocus.kind === 'confirmYes' && prevFocus.id === state.confirmVoidId) {
        nextFocusEl = ctx.confirmYes;
      } else if (prevFocus.kind === 'confirmNo' && prevFocus.id === state.confirmVoidId) {
        nextFocusEl = ctx.confirmNo;
      } else if (prevFocus.kind === 'voidBtn') {
        nextFocusEl = rows.get(prevFocus.id)?.voidBtn || null;
      } else if (prevFocus.kind === 'openBtn') {
        nextFocusEl = rows.get(prevFocus.id)?.openBtn || null;
      }
      if (nextFocusEl) {
        try { nextFocusEl.focus?.({ preventScroll: true }); } catch {}
        if (typeof prevScrollLeft === 'number' && wrap.scrollLeft !== prevScrollLeft) {
          wrap.scrollLeft = prevScrollLeft;
        }
      }
    }
  }

  function isPresentMoney(value) {
    if (value === null || value === undefined) return false;
    const raw = typeof value === 'string' ? value.trim() : String(value).trim();
    return raw !== '' && Boolean(SIGNED_DEC_RE.exec(raw));
  }

  function normalizeFlowCheck(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const key = typeof raw.key === 'string' ? raw.key.trim() : '';
    if (!key) return null;
    const kind = raw.kind === '환불' ? '환불' : '결제';
    const choice = raw.choice === '반영' || raw.choice === '제외' ? raw.choice : '보류';
    const use = raw.use === '사업' || raw.use === '개인' ? raw.use : '미분류';
    const source =
      raw.source === 'entry' || raw.source === 'rule' || raw.source === 'recurring' ? raw.source : 'none';
    const rule = raw.rule === '사업' || raw.rule === '개인' ? raw.rule : '미분류';
    const tag = typeof raw.tag === 'string' ? raw.tag.trim() : '';
    const token = typeof raw.token === 'string' ? raw.token.trim() : '';
    return {
      use,
      source,
      rule,
      tag,
      token,
      key,
      date: typeof raw.date === 'string' ? raw.date.trim() : '',
      amount: isPresentMoney(raw.amount) ? String(raw.amount).trim() : '0',
      kind,
      reason: typeof raw.reason === 'string' ? raw.reason.trim() : '',
      choice,
      canRepeat: raw.canRepeat === true,
      suggestRepeat: raw.suggestRepeat === true,
    };
  }

  function normalizeFlowRow(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const currency = typeof raw.currency === 'string' ? raw.currency.trim().toUpperCase() : '';
    if (!currency) return null;
    const checks = Array.isArray(raw.checks)
      ? raw.checks.map(normalizeFlowCheck).filter(Boolean)
      : [];
    const pendingCount = checks.filter(c => c.choice === '보류' && c.use !== '개인').length;
    const personal = isPresentMoney(raw.personal) ? String(raw.personal).trim() : null;
    const personalCount =
      typeof raw.personalCount === 'number' && Number.isFinite(raw.personalCount) && raw.personalCount >= 0
        ? Math.trunc(raw.personalCount)
        : 0;
    const unknownCount =
      typeof raw.unknownCount === 'number' && Number.isFinite(raw.unknownCount) && raw.unknownCount >= 0
        ? Math.trunc(raw.unknownCount)
        : 0;
    const rawConflicts =
      typeof raw.conflicts === 'number' && Number.isFinite(raw.conflicts) && raw.conflicts >= 0
        ? Math.trunc(raw.conflicts)
        : 0;
    const conflicts = Math.max(rawConflicts, pendingCount);
    const example =
      typeof raw.example === 'string' && raw.example.trim() !== '' ? raw.example.trim() : null;
    const count =
      typeof raw.count === 'number' && Number.isFinite(raw.count) && raw.count >= 0
        ? Math.trunc(raw.count)
        : 0;
    return {
      currency,
      sales: isPresentMoney(raw.sales) ? String(raw.sales).trim() : '0',
      net: isPresentMoney(raw.net) ? String(raw.net).trim() : '0',
      fees: isPresentMoney(raw.fees) ? String(raw.fees).trim() : '0',
      manual: isPresentMoney(raw.manual) ? String(raw.manual).trim() : '0',
      paid: isPresentMoney(raw.paid) ? String(raw.paid).trim() : null,
      refunds: isPresentMoney(raw.refunds) ? String(raw.refunds).trim() : null,
      spend: isPresentMoney(raw.spend) ? String(raw.spend).trim() : null,
      cashLeft: isPresentMoney(raw.cashLeft) ? String(raw.cashLeft).trim() : null,
      salesLeft: isPresentMoney(raw.salesLeft) ? String(raw.salesLeft).trim() : null,
      hasSales: Boolean(raw.hasSales),
      provisional: Boolean(raw.provisional),
      conflicts,
      example,
      count,
      personal,
      personalCount,
      unknownCount,
      checks,
    };
  }

  function normalizeFlowPayload(rawFlow, expectedMonth) {
    if (!rawFlow || typeof rawFlow !== 'object') return null;
    const month = typeof rawFlow.month === 'string' ? rawFlow.month.trim() : '';
    if (!month || month !== expectedMonth) return null;
    const src = rawFlow.source;
    if (src !== 'ready' && src !== 'missing' && src !== 'error') return null;
    const rows = Array.isArray(rawFlow.rows)
      ? rawFlow.rows.map(normalizeFlowRow).filter(Boolean)
      : [];
    return {
      month,
      source: src,
      reason: typeof rawFlow.reason === 'string' ? rawFlow.reason : '',
      rows,
    };
  }

  function rmAttr(el, name) {
    if (el && typeof el.removeAttribute === 'function') el.removeAttribute(name);
  }

  function syncMgmtBusyState(next) {
    if (next) {
      flowSection.setAttribute('aria-busy', 'true');
      planForm.setAttribute('aria-busy', 'true');
    } else {
      rmAttr(flowSection, 'aria-busy');
      rmAttr(planForm, 'aria-busy');
      if (pendingActionBtn) {
        rmAttr(pendingActionBtn, 'aria-busy');
        pendingActionBtn = null;
      }
    }
    const planCtrls = [planDateInput, planCurrencySelect, planAmountInput, planIdInput, planSubmitBtn];
    for (const ctrl of planCtrls) {
      if (!ctrl) continue;
      ctrl.disabled = Boolean(next);
      if (next) ctrl.setAttribute('aria-disabled', 'true');
      else rmAttr(ctrl, 'aria-disabled');
    }
    for (const btn of dynamicActionBtns) {
      if (!btn) continue;
      if (next) btn.setAttribute('aria-disabled', 'true');
      else rmAttr(btn, 'aria-disabled');
    }
  }

  function markActionBusy(btn) {
    if (!btn) return;
    pendingActionBtn = btn;
    btn.setAttribute('aria-busy', 'true');
  }

  function clearRetry() {
    lastRetryAction = null;
    lastRetryLabel = '';
    retryWrap.replaceChildren();
    retryWrap.hidden = true;
  }

  function renderRetryBar() {
    retryWrap.replaceChildren();
    if (typeof lastRetryAction !== 'function') {
      retryWrap.hidden = true;
      return;
    }
    retryWrap.hidden = false;
    const msg = makeEl(
      doc,
      'span',
      'rev-retry-text',
      state.errorText || `${lastRetryLabel || '요청'} 처리에 실패했습니다. 다시 시도할 수 있습니다.`
    );
    const btn = makeEl(doc, 'button', 'rev-btn rev-retry-btn', '다시 시도');
    btn.type = 'button';
    btn.setAttribute('aria-label', lastRetryLabel ? `${lastRetryLabel} 다시 시도` : '실패한 작업 다시 시도');
    registerDynamicBtn(btn, { kind: 'retry', cur: '', key: '', action: 'retry', id: '' });
    btn.addEventListener('click', () => {
      if (disposed || busy || isDisabled(btn) || typeof lastRetryAction !== 'function') return;
      const fn = lastRetryAction;
      fn(btn);
    });
    retryWrap.append(msg, btn);
    return btn;
  }

  function registerRetry(label, fn) {
    lastRetryLabel = label;
    lastRetryAction = fn;
    return renderRetryBar() ?? null;
  }

  function normMgmtMoneyOrNull(v) {
    return hasMgmtMoney(v) ? String(v).trim() : null;
  }

  function normalizeMgmtMetrics(raw) {
    if (!raw || typeof raw !== 'object') return null;
    return {
      sales: normMgmtMoneyOrNull(raw.sales),
      net: normMgmtMoneyOrNull(raw.net),
      fees: normMgmtMoneyOrNull(raw.fees),
      spend: normMgmtMoneyOrNull(raw.spend),
      cashLeft: normMgmtMoneyOrNull(raw.cashLeft),
      salesLeft: normMgmtMoneyOrNull(raw.salesLeft),
    };
  }

  function normalizeMgmtComparison(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const currency = typeof raw.currency === 'string' ? raw.currency.trim().toUpperCase() : '';
    if (!currency) return null;
    return {
      currency,
      current: normalizeMgmtMetrics(raw.current),
      previous: normalizeMgmtMetrics(raw.previous),
      delta: normalizeMgmtMetrics(raw.delta),
      driver: typeof raw.driver === 'string' ? raw.driver.trim() : '',
      provisional: Boolean(raw.provisional),
      reason: typeof raw.reason === 'string' ? raw.reason.trim() : '',
    };
  }

  function normalizeForecastRow(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const currency = typeof raw.currency === 'string' ? raw.currency.trim().toUpperCase() : '';
    if (!currency) return null;
    return {
      currency,
      incoming: normMgmtMoneyOrNull(raw.incoming),
      outgoing: normMgmtMoneyOrNull(raw.outgoing),
      change: normMgmtMoneyOrNull(raw.change),
      receivableCount:
        typeof raw.receivableCount === 'number' && Number.isFinite(raw.receivableCount) && raw.receivableCount >= 0
          ? Math.trunc(raw.receivableCount)
          : 0,
      planCount:
        typeof raw.planCount === 'number' && Number.isFinite(raw.planCount) && raw.planCount >= 0
          ? Math.trunc(raw.planCount)
          : 0,
      fixedCount:
        typeof raw.fixedCount === 'number' && Number.isFinite(raw.fixedCount) && raw.fixedCount >= 0
          ? Math.trunc(raw.fixedCount)
          : 0,
      fixed: normMgmtMoneyOrNull(raw.fixed),
      reason: typeof raw.reason === 'string' ? raw.reason.trim() : '',
    };
  }

  function normalizeForecastPlan(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const token = typeof raw.token === 'string' ? raw.token.trim() : '';
    if (!id && !token) return null;
    const currency = typeof raw.currency === 'string' && raw.currency.trim() ? raw.currency.trim().toUpperCase() : 'KRW';
    return {
      id,
      date: typeof raw.date === 'string' ? raw.date.trim() : '',
      currency,
      amount: hasMgmtMoney(raw.amount) ? String(raw.amount).trim() : '0',
      token,
    };
  }

  function normalizeManagementPayload(rawMgmt, expectedMonth, fallbackToday) {
    if (!rawMgmt || typeof rawMgmt !== 'object') return null;
    const rawMonth = typeof rawMgmt.month === 'string' ? rawMgmt.month.trim() : '';
    const month = rawMonth && MGMT_MONTH_RE.test(rawMonth) ? rawMonth : expectedMonth;
    const rawPrev = typeof rawMgmt.previousMonth === 'string' ? rawMgmt.previousMonth.trim() : '';
    const previousMonth = rawPrev && MGMT_MONTH_RE.test(rawPrev) ? rawPrev : shiftYearMonth(month, -1);
    const rawToday = typeof rawMgmt.today === 'string' ? rawMgmt.today.trim() : '';
    const today = isValidMgmtIsoDate(rawToday) ? rawToday : (fallbackToday || '');
    const comparisons = Array.isArray(rawMgmt.comparisons)
      ? rawMgmt.comparisons.map(normalizeMgmtComparison).filter(Boolean)
      : [];
    const rf = rawMgmt.forecast && typeof rawMgmt.forecast === 'object' ? rawMgmt.forecast : {};
    const rfMonth = typeof rf.month === 'string' ? rf.month.trim() : '';
    const forecastMonth = rfMonth && MGMT_MONTH_RE.test(rfMonth) ? rfMonth : nextMonthFromToday(today);
    const rows = Array.isArray(rf.rows) ? rf.rows.map(normalizeForecastRow).filter(Boolean) : [];
    const plans = Array.isArray(rf.plans) ? rf.plans.map(normalizeForecastPlan).filter(Boolean) : [];
    const reason = typeof rawMgmt.reason === 'string' ? rawMgmt.reason.trim() : '';
    const forecastReason = typeof rf.reason === 'string' ? rf.reason.trim() : '';
    const blocked = rawMgmt.blocked === true || rf.blocked === true;
    return {
      reason,
      blocked,
      month,
      previousMonth,
      today,
      comparisons,
      forecast: {
        month: forecastMonth,
        reason: forecastReason,
        blocked,
        rows,
        plans,
      },
    };
  }

  function getEffectiveForecastMonth() {
    const fm = state?.management?.forecast?.month;
    if (typeof fm === 'string' && MGMT_MONTH_RE.test(fm)) return fm;
    return nextMonthFromToday(state?.management?.today || state?.today || '');
  }

  function syncPlanDateBounds() {
    const fMonth = getEffectiveForecastMonth();
    if (!fMonth) return;
    const lastDay = String(getMonthLastDay(fMonth)).padStart(2, '0');
    planDateInput.setAttribute('min', `${fMonth}-01`);
    planDateInput.setAttribute('max', `${fMonth}-${lastDay}`);
    if (!planDateTouched && (!planDateInput.value || !planDateInput.value.startsWith(`${fMonth}-`))) {
      planDateInput.value = `${fMonth}-01`;
    }
  }

  function wipeManagementUiAndDraft() {
    planDateTouched = false;
    planDateInput.value = '';
    planCurrencySelect.value = 'KRW';
    planAmountInput.value = '';
    planIdInput.value = '';
    planHintEl.textContent = '';
    planHintEl.className = 'rev-hint';
    toggledCheckCurrencies.clear();
    pendingCheckKeysByCurrency.clear();
    flowDetailsByCurrency.clear();
    checkDetailsMonth = '';
    pendingRuleKeys.clear();
    dynamicActionBtns.clear();
    nextFocusCandidates = [];
    if (pendingActionBtn) {
      rmAttr(pendingActionBtn, 'aria-busy');
      pendingActionBtn = null;
    }
    clearRetry();
    flowBody.replaceChildren();
    flowContentWrap.replaceChildren();
    reportBody.replaceChildren();
    forecastBody.replaceChildren();
    planListBody.replaceChildren();
    reportPeriodNote.textContent = '';
    forecastPeriodNote.textContent = '';
    planRangeNote.textContent = '';
    flowSection.replaceChildren(flowContentWrap, mgmtRoot);
    flowSection.hidden = true;
  }

  function captureMgmtUiState() {
    const scrollTargets = [];
    const seen = new Set();
    const candidates = [dialog, workspace, mainPane, sidePane, flowSection, doc?.scrollingElement, doc?.documentElement];
    for (const el of candidates) {
      if (!el || seen.has(el)) continue;
      seen.add(el);
      if (typeof el.scrollTop === 'number') {
        scrollTargets.push({
          el,
          top: el.scrollTop,
          left: typeof el.scrollLeft === 'number' ? el.scrollLeft : 0,
        });
      }
    }
    const activeEl = doc?.activeElement || null;
    const focusMeta = activeEl ? focusMetaMap.get(activeEl) || null : null;
    return { scrollTargets, activeEl, focusMeta };
  }

  function matchFocusMeta(a, b) {
    if (!a || !b || a.kind !== b.kind) return false;
    return a.cur === b.cur && a.key === b.key && a.action === b.action && a.id === b.id;
  }

  function restoreMgmtUiState(saved, skipAutoFocus = false) {
    if (!skipAutoFocus && !disposed && flowSection.isConnected !== false && saved) {
      const persistentInputs = [planDateInput, planCurrencySelect, planAmountInput, planIdInput, planSubmitBtn];
      if (saved.activeEl && persistentInputs.includes(saved.activeEl)) {
        if (doc?.activeElement !== saved.activeEl) {
          try { saved.activeEl.focus?.({ preventScroll: true }); } catch {}
        }
      } else if (saved.focusMeta) {
        const found = nextFocusCandidates.find(
          (entry) => matchFocusMeta(entry.meta, saved.focusMeta) && !isDisabled(entry.el)
        );
        if (found) {
          try { found.el.focus?.({ preventScroll: true }); } catch {}
        }
      }
    }
    if (saved && Array.isArray(saved.scrollTargets)) {
      for (const item of saved.scrollTargets) {
        try {
          item.el.scrollTop = item.top;
          if (typeof item.el.scrollLeft === 'number') item.el.scrollLeft = item.left;
        } catch {}
      }
    }
  }

  function syncExistingDetailsOpenState() {
    const currentMonth = String(state.month || '');
    if (checkDetailsMonth !== currentMonth) {
      toggledCheckCurrencies.clear();
      pendingCheckKeysByCurrency.clear();
      flowDetailsByCurrency.clear();
      checkDetailsMonth = currentMonth;
      return;
    }
    for (const [cur, el] of flowDetailsByCurrency.entries()) {
      if (el && Boolean(el.open) !== flowDetailsInitialOpen.get(el)) {
        toggledCheckCurrencies.set(cur, Boolean(el.open));
      }
    }
    flowDetailsByCurrency.clear();
  }

  function resolveChecksDetailsOpen(cur, hasConflict, row, hasTargetCheck) {
    const nextPending = new Set();
    if (Array.isArray(row?.checks)) {
      for (const c of row.checks) {
        if (c && c.choice === '보류' && c.key) nextPending.add(c.key);
      }
    }
    if (hasConflict && nextPending.size === 0) nextPending.add(0);
    const prevPending = pendingCheckKeysByCurrency.get(cur);
    const hasNewPending = Boolean(prevPending && Array.from(nextPending).some((k) => !prevPending.has(k)));
    pendingCheckKeysByCurrency.set(cur, nextPending);
    if (hasNewPending) toggledCheckCurrencies.delete(cur);
    if (hasTargetCheck) {
      toggledCheckCurrencies.set(cur, true);
      return true;
    }
    const hasAnyPending = hasConflict || (Array.isArray(row?.checks) && row.checks.some((c) => c.choice === '보류'));
    if (toggledCheckCurrencies.has(cur)) {
      return Boolean(toggledCheckCurrencies.get(cur));
    }
    return Boolean(hasAnyPending);
  }

  function registerChecksDetails(cur, detailsEl, summaryEl) {
    let trackedOpen = Boolean(detailsEl.open);
    flowDetailsInitialOpen.set(detailsEl, trackedOpen);
    flowDetailsByCurrency.set(cur, detailsEl);
    detailsEl.addEventListener('toggle', () => {
      if (flowDetailsByCurrency.get(cur) !== detailsEl) return;
      const nowOpen = Boolean(detailsEl.open);
      if (nowOpen === trackedOpen) return;
      trackedOpen = nowOpen;
      flowDetailsInitialOpen.set(detailsEl, nowOpen);
      toggledCheckCurrencies.set(cur, nowOpen);
    });
    if (summaryEl) {
      const meta = { kind: 'summary', cur, key: '', action: '', id: '' };
      focusMetaMap.set(summaryEl, meta);
      nextFocusCandidates.push({ el: summaryEl, meta });
    }
  }

  function ensureFlowSectionMounted(hasFlow) {
    if (mgmtRoot.parentNode && mgmtRoot.parentNode !== flowSection) {
      flowSection.replaceChildren(flowContentWrap, mgmtRoot);
    } else if (!flowSection.firstChild) {
      flowSection.replaceChildren(flowContentWrap, mgmtRoot);
    }
    if (hasFlow) {
      flowSection.setAttribute('aria-labelledby', `${uid}-sec-flow`);
      flowContentWrap.replaceChildren(flowHead, flowBody);
    } else {
      flowSection.setAttribute('aria-labelledby', `${uid}-sec-report`);
      flowContentWrap.replaceChildren();
      if (!state.management) {
        flowSection.setAttribute('aria-labelledby', `${uid}-sec-flow`);
      }
    }
    flowSection.hidden = !hasFlow && !state.management;
  }

  function formatPersonalSubText(row, cur, isError, isMissing) {
    if (isError) return '확인 필요';
    if (isMissing && row.personalCount === 0) return '등록 전';
    if (row.personal === null) {
      return row.personalCount > 0 ? `중복 확인 후 표시 (${row.personalCount}건)` : '중복 확인 후 표시';
    }
    return `${formatDecimalMoney(row.personal, cur)} (${row.personalCount}건)`;
  }

  function formatUnknownSubText(row, isError, isMissing) {
    if (isError) return '확인 필요';
    if (isMissing && row.unknownCount === 0) return '등록 전';
    return `${row.unknownCount}건 (사업 잠정 포함)`;
  }

  function appendFlowClassificationNotes(box, row, cur, isError, isMissing) {
    if (isError || isMissing) return;
    if (row.unknownCount > 0) {
      box.append(
        makeEl(
          doc,
          'p',
          'rev-flow-note',
          `미분류 영수증 ${row.unknownCount}건은 기존 합계 유지를 위해 사업비에 잠정 포함했습니다.`
        )
      );
    }
    const hasPersonalPending =
      row.personal === null || row.checks.some((c) => c.use === '개인' && c.choice === '보류');
    if (hasPersonalPending && (row.personalCount > 0 || row.checks.some((c) => c.use === '개인'))) {
      box.append(
        makeEl(
          doc,
          'p',
          'rev-flow-note is-warn',
          '개인으로 분류된 내역 중 중복 확인 보류가 있어 개인 순액을 보류합니다.'
        )
      );
    } else if (row.personalCount > 0 && row.personal !== null) {
      box.append(
        makeEl(
          doc,
          'p',
          'rev-flow-note',
          `개인 거래 및 환불 ${row.personalCount}건(개인 순액 ${formatDecimalMoney(row.personal, cur)})은 사업비에서 제외했습니다.`
        )
      );
    }
  }

  function buildClassifyIntroBox() {
    const wrap = makeEl(doc, 'div', 'rev-classify-guide-box');
    const title = makeEl(doc, 'strong', 'rev-classify-guide-title', '결제처 자동분류');
    const desc = makeEl(
      doc,
      'p',
      'rev-classify-guide-text',
      '사업이나 개인 지정은 해당 한 건에만 적용되고, 결제처 코드가 있을 때 「이 결제처 전체 적용」을 눌러야 모든 달의 같은 결제처 결제와 환불에 규칙이 적용됩니다. 코드가 없으면 한 건만 지정할 수 있고 한 건 지정이 규칙보다 우선하며 해제 시 규칙을 따릅니다. 미분류는 사업비에 잠정 포함하고 개인 분류는 사업비에서 제외하며, 개인 등 용도 분류는 중복 의심 보류나 대조 결과와 별개입니다.'
    );
    wrap.append(title, desc);
    return wrap;
  }

  function renderCheckUseBadges(check) {
    const badges = [];
    if (check.use === '개인') {
      const srcTxt =
        check.source === 'entry'
          ? '한 건 지정'
          : check.source === 'rule'
            ? '결제처 규칙'
            : check.source === 'recurring'
              ? '월 고정비 자동 분류'
              : '지정';
      badges.push(
        makeEl(doc, 'span', 'rev-flow-check-badge is-personal', `개인 (${srcTxt} · 사업비 제외)`)
      );
    } else if (check.use === '사업') {
      const srcTxt =
        check.source === 'entry'
          ? '한 건 지정'
          : check.source === 'rule'
            ? '결제처 규칙'
            : check.source === 'recurring'
              ? '월 고정비 자동 분류'
              : '지정';
      badges.push(makeEl(doc, 'span', 'rev-flow-check-badge is-biz', `사업 (${srcTxt})`));
    } else {
      badges.push(
        makeEl(doc, 'span', 'rev-flow-check-badge is-unknown', check.choice === '반영' ? '미분류 (사업 잠정 포함)' : '미분류')
      );
    }
    if (check.tag) {
      badges.push(makeEl(doc, 'span', 'rev-flow-check-rule-tag', `결제처 코드 ${check.tag}`));
    }
    if (!check.tag) {
      badges.push(makeEl(doc, 'span', 'rev-flow-check-rule-tag', '결제처 미상 · 한 건만 지정'));
    } else if (check.rule === '사업' || check.rule === '개인') {
      const ruleTxt =
        check.source === 'entry' && check.use !== check.rule
          ? `결제처 규칙: ${check.rule} (한 건 우선)`
          : `결제처 규칙: ${check.rule}`;
      badges.push(makeEl(doc, 'span', 'rev-flow-check-rule-tag', ruleTxt));
    }
    return badges;
  }

  function makeCheckAccessiblePrefix(check, idx, cur) {
    const dateKo = check.date ? fmtKoDate(check.date) : '날짜 미상';
    return `${idx + 1}번 ${dateKo} ${check.kind} ${formatDecimalMoney(check.amount, cur)}`;
  }

  function registerDynamicBtn(btn, meta) {
    if (busy) btn.setAttribute('aria-disabled', 'true');
    dynamicActionBtns.add(btn);
    if (meta) {
      focusMetaMap.set(btn, meta);
      nextFocusCandidates.push({ el: btn, meta });
    }
  }

  function decorateCheckResolveBtn(btn, check, idx, cur, def) {
    const prefix = makeCheckAccessiblePrefix(check, idx, cur);
    btn.setAttribute('aria-label', `${prefix} ${def.label}`);
    registerDynamicBtn(btn, { kind: 'resolve', cur, key: check.key, action: def.choice, id: '' });
  }

  function findLatestCheckByKey(key) {
    if (!key || !state.flow || !Array.isArray(state.flow.rows)) return null;
    for (const r of state.flow.rows) {
      for (const c of r.checks) {
        if (c && c.key === key) return c;
      }
    }
    return null;
  }

  function findLatestPlan(id, token) {
    const plans = state.management?.forecast?.plans;
    if (!Array.isArray(plans)) return null;
    if (token) return plans.find((p) => Boolean(p && p.token === token)) || null;
    return plans.find((p) => Boolean(id && p && p.id === id)) || null;
  }

  async function onClassifyFlowCheck(flowAtRender, check, scope, nextUse, triggerBtn = null) {
    if (disposed || busy || !activeOwner || !state.flow || state.flow !== flowAtRender) return;
    if (triggerBtn && isDisabled(triggerBtn)) return;
    if (!check || typeof check.token !== 'string' || !check.token) return;
    if (scope !== 'entry' && scope !== 'rule') return;
    if (nextUse !== '사업' && nextUse !== '개인' && nextUse !== '미분류') return;
    if (scope === 'rule' && !check.tag) return;

    state.statusText =
      scope === 'rule'
        ? nextUse === '미분류'
          ? '결제처 규칙을 해제하고 있습니다.'
          : '결제처 전체 규칙을 적용하고 있습니다.'
        : nextUse === '미분류'
          ? '한 건 지정을 해제하고 있습니다.'
          : '용도 분류를 저장하고 있습니다.';
    markActionBusy(triggerBtn);
    renderBanners();

    const res = await invokeRevenue('classify', {
      token: check.token,
      scope,
      use: nextUse,
    });
    if (!res || res.ok !== true) {
      if (res) {
        const checkKey = check.key;
        const savedMonth = flowAtRender.month;
        const savedRow = Array.isArray(flowAtRender.rows)
          ? flowAtRender.rows.find((r) => Array.isArray(r.checks) && r.checks.includes(check))
          : null;
        const savedCurrency = savedRow ? savedRow.currency : '';
        const savedToken = check.token;
        const savedDate = check.date;
        const savedAmount = check.amount;
        const savedTag = check.tag;
        const savedUse = check.use;
        const savedSource = check.source;
        const savedRule = check.rule;
        registerRetry('용도 분류', (retryBtn) => {
          if (disposed || busy || !activeOwner) return;
          if (retryBtn && isDisabled(retryBtn)) return;
          let matched = null;
          let ambiguous = false;
          if (state.flow && state.flow.month === savedMonth && Array.isArray(state.flow.rows)) {
            for (const row of state.flow.rows) {
              if (savedCurrency && row.currency !== savedCurrency) continue;
              for (const item of row.checks) {
                if (item.token !== savedToken) continue;
                if (
                  item.date !== savedDate ||
                  item.amount !== savedAmount ||
                  item.tag !== savedTag ||
                  item.use !== savedUse ||
                  item.source !== savedSource ||
                  item.rule !== savedRule
                ) {
                  ambiguous = true;
                  break;
                }
                if (matched) {
                  ambiguous = true;
                  break;
                }
                matched = item;
              }
              if (ambiguous) break;
            }
          }
          if (!matched || ambiguous) {
            pendingRuleKeys.delete(checkKey);
            clearRetry();
            renderRetryBar();
            state.statusText = '';
            state.errorText =
              '영수증 정보가 변경되어 다시 시도할 수 없습니다. 새로고침 후 다시 선택해 주세요.';
            renderBanners();
            return;
          }
          onClassifyFlowCheck(state.flow, matched, scope, nextUse, retryBtn);
        });
      }
      return;
    }

    clearRetry();
    pendingRuleKeys.delete(check.key);
    if (scope === 'rule' && check.tag && (nextUse === '사업' || nextUse === '개인')) {
      for (const key of [...pendingRuleKeys]) {
        if (findLatestCheckByKey(key)?.tag === check.tag) pendingRuleKeys.delete(key);
      }
    }
    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText =
      scope === 'rule'
        ? nextUse === '미분류'
          ? '결제처 규칙을 해제했습니다.'
          : `결제처 전체에 ${nextUse} 규칙을 적용했습니다.`
        : nextUse === '미분류'
          ? '한 건 지정을 해제했습니다.'
          : `선택한 내역을 ${nextUse}으로 저장했습니다.`;
    renderPanel(check.key);
    scheduleAutoRefresh();
  }

  function buildCheckClassifyControls(flow, check, idx, cur) {
    const box = makeEl(doc, 'div', 'rev-check-classify');
    const prefix = makeCheckAccessiblePrefix(check, idx, cur);
    const hasToken = Boolean(check.token);
    const hasTag = Boolean(check.tag);
    const canArmCheck = hasToken && hasTag && check.use === '미분류' && check.rule !== '사업' && check.rule !== '개인';
    if (!canArmCheck && pendingRuleKeys.has(check.key)) pendingRuleKeys.delete(check.key);
    const isRuleArmed = canArmCheck && pendingRuleKeys.has(check.key);
    const ruleHintId = `rev-rule-hint-${String(cur).replace(/[^a-zA-Z0-9_-]/g, '')}-${idx}`;

    const row1 = makeEl(doc, 'div', 'rev-check-btn-row');
    const row1Label = makeEl(doc, 'span', 'rev-check-row-label', isRuleArmed ? '전체 적용 용도:' : '용도 분류:');
    row1.append(row1Label);

    for (const targetUse of ['사업', '개인']) {
      const isEntrySelected = !isRuleArmed && check.source === 'entry' && check.use === targetUse;
      const isActiveUse = check.use === targetUse;
      const btn = makeEl(doc, 'button', isActiveUse ? 'rev-btn is-active' : 'rev-btn', targetUse);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', isActiveUse ? 'true' : 'false');
      btn.setAttribute(
        'aria-label',
        isRuleArmed ? `${prefix} ${targetUse} (모든 달 결제처 규칙 적용)` : `${prefix} ${targetUse} (한 건 지정)`
      );
      if (isRuleArmed) btn.setAttribute('aria-describedby', ruleHintId);
      if (!hasToken || isEntrySelected || (isRuleArmed && check.rule === targetUse)) {
        btn.disabled = true;
      }
      registerDynamicBtn(btn, { kind: 'classify', cur, key: check.key, action: `use-${targetUse}`, id: '' });
      btn.addEventListener('click', () => {
        const targetScope = isRuleArmed ? 'rule' : 'entry';
        onClassifyFlowCheck(flow, check, targetScope, targetUse, btn);
      });
      row1.append(btn);
    }

    const clearEntryBtn = makeEl(
      doc,
      'button',
      check.use === '미분류' ? 'rev-btn is-active' : 'rev-btn',
      '미분류 (한 건 지정 해제)'
    );
    clearEntryBtn.type = 'button';
    clearEntryBtn.setAttribute('aria-pressed', check.use === '미분류' ? 'true' : 'false');
    clearEntryBtn.setAttribute('aria-label', `${prefix} 미분류 (한 건 지정 해제)`);
    if (!hasToken || check.source !== 'entry') {
      clearEntryBtn.disabled = true;
    }
    registerDynamicBtn(clearEntryBtn, { kind: 'classify', cur, key: check.key, action: 'entry-clear', id: '' });
    clearEntryBtn.addEventListener('click', () => {
      onClassifyFlowCheck(flow, check, 'entry', '미분류', clearEntryBtn);
    });
    row1.append(clearEntryBtn);

    const row2 = makeEl(doc, 'div', 'rev-check-btn-row');
    const row2Label = makeEl(doc, 'span', 'rev-check-row-label', '결제처 규칙:');
    row2.append(row2Label);

    const canDirectApplyRule = hasToken && hasTag && (check.use === '사업' || check.use === '개인') && check.rule !== check.use;
    const canArmRuleMode = canArmCheck;
    const applyRuleBtn = makeEl(
      doc,
      'button',
      isRuleArmed ? 'rev-btn is-active' : 'rev-btn',
      '이 결제처 전체 적용'
    );
    applyRuleBtn.type = 'button';
    applyRuleBtn.setAttribute('aria-label', `${prefix} 이 결제처 전체 적용`);
    if (canArmRuleMode) {
      applyRuleBtn.setAttribute('aria-pressed', isRuleArmed ? 'true' : 'false');
    }
    if (!canDirectApplyRule && !canArmRuleMode) {
      applyRuleBtn.disabled = true;
    }
    registerDynamicBtn(applyRuleBtn, { kind: 'classify', cur, key: check.key, action: 'rule-apply', id: '' });
    applyRuleBtn.addEventListener('click', () => {
      if (disposed || busy || isDisabled(applyRuleBtn)) return;
      if (canDirectApplyRule) {
        onClassifyFlowCheck(flow, check, 'rule', check.use, applyRuleBtn);
      } else if (canArmRuleMode) {
        const nextArmed = !pendingRuleKeys.has(check.key);
        pendingRuleKeys.clear();
        if (nextArmed) pendingRuleKeys.add(check.key);
        renderFlowSection();
      }
    });

    const clearRuleBtn = makeEl(doc, 'button', 'rev-btn', '결제처 규칙 해제');
    clearRuleBtn.type = 'button';
    clearRuleBtn.setAttribute('aria-label', `${prefix} 결제처 규칙 해제`);
    if (!hasToken || !hasTag || (check.rule !== '사업' && check.rule !== '개인')) {
      clearRuleBtn.disabled = true;
    }
    registerDynamicBtn(clearRuleBtn, { kind: 'classify', cur, key: check.key, action: 'rule-clear', id: '' });
    clearRuleBtn.addEventListener('click', () => {
      onClassifyFlowCheck(flow, check, 'rule', '미분류', clearRuleBtn);
    });

    row2.append(applyRuleBtn, clearRuleBtn);
    box.append(row1, row2);

    if (isRuleArmed) {
      box.append(
        makeEl(
          doc,
          'p',
          'rev-hint',
          '위에서 사업 또는 개인을 누르면 모든 달의 동일 결제처 결제와 환불에 규칙으로 적용합니다.'
        )
      );
      const hintEl =
        box.lastElementChild ||
        box.lastChild ||
        (Array.isArray(box.children) ? box.children[box.children.length - 1] : null) ||
        (Array.isArray(box.childNodes) ? box.childNodes[box.childNodes.length - 1] : null);
      if (hintEl) {
        hintEl.id = ruleHintId;
        hintEl.setAttribute?.('id', ruleHintId);
      }
    }
    return box;
  }

  function setPlanFormError(msg) {
    planHintEl.textContent = msg;
    planHintEl.className = 'rev-hint is-warn';
    state.errorText = msg;
    renderBanners();
  }

  async function submitPlanPayload(payload, triggerBtn = planSubmitBtn) {
    if (disposed || busy || !activeOwner) return;
    if (triggerBtn && isDisabled(triggerBtn)) return;
    planHintEl.textContent = '';
    planHintEl.className = 'rev-hint';
    const getActiveEl = () => planForm.getRootNode?.()?.activeElement ?? doc.activeElement ?? null;
    const isWithin = (root, node) => {
      if (!root || !node) return false;
      if (root === node) return true;
      if (typeof root.contains === 'function') return root.contains(node);
      for (let p = node.parentNode || node.parentElement; p; p = p.parentNode || p.parentElement) {
        if (p === root) return true;
      }
      const stack = Array.isArray(root.children) ? [...root.children] : [];
      while (stack.length) {
        const item = stack.pop();
        if (item === node) return true;
        if (Array.isArray(item?.children)) stack.push(...item.children);
      }
      return false;
    };
    const prevFocus = getActiveEl();
    const shouldRestoreFocus = Boolean(
      prevFocus &&
      /^(BUTTON|INPUT|SELECT|TEXTAREA)$/i.test(prevFocus.tagName || prevFocus.nodeName || '') &&
      (prevFocus === triggerBtn || isWithin(planForm, prevFocus) || isWithin(retryWrap, prevFocus))
    );
    const restorePlanFocus = (target) => {
      const cur = getActiveEl();
      if (!shouldRestoreFocus || disposed || !panelOpen || suspended) return;
      if (cur && cur !== doc.body && cur !== doc.documentElement && cur !== triggerBtn && cur !== prevFocus) return;
      if (target && target.isConnected !== false && !target.hidden && !target.closest?.('[hidden]') && !isDisabled(target)) {
        target.focus?.({ preventScroll: true });
      }
    };
    state.statusText = '예정 사업 지출을 등록하고 있습니다.';
    markActionBusy(triggerBtn);
    renderBanners();

    const res = await invokeRevenue('plan', payload);
    if (!res || res.ok !== true) {
      if (res) {
        planHintEl.textContent = state.errorText || '예정 지출 등록에 실패했습니다. 다시 시도해 주세요.';
        planHintEl.className = 'rev-hint is-warn';
        const retryBtn = registerRetry('예정 지출 등록', (btn) => onSubmitPlan(null, btn));
        restorePlanFocus(retryBtn);
      }
      return;
    }

    clearRetry();
    planAmountInput.value = '';
    planIdInput.value = '';
    planDateTouched = false;
    planHintEl.textContent = '';
    planHintEl.className = 'rev-hint';
    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = '예정 사업 지출을 등록했습니다.';
    renderPanel();
    scheduleAutoRefresh();
    restorePlanFocus(planIdInput);
  }

  async function onSubmitPlan(ev, triggerBtn = planSubmitBtn) {
    ev?.preventDefault?.();
    if (disposed || busy || !activeOwner || (triggerBtn && isDisabled(triggerBtn))) return;
    const fMonth = getEffectiveForecastMonth();
    const date = String(planDateInput.value ?? '').trim();
    const currency = String(planCurrencySelect.value ?? 'KRW').trim().toUpperCase();
    const rawAmount = String(planAmountInput.value ?? '').trim();
    const cleanAmount = cleanDecimalInput(rawAmount.startsWith('+') ? rawAmount.slice(1) : rawAmount);
    const id = String(planIdInput.value ?? '').trim();

    if (!isValidForecastMonthDate(date, fMonth)) {
      setPlanFormError(`예정 날짜는 오늘 기준 다음 달(${fmtKoMonth(fMonth)}) 1일부터 말일까지 입력할 수 있습니다.`);
      return;
    }
    if (!CURRENCIES.includes(currency)) {
      setPlanFormError('통화를 올바르게 선택해 주세요.');
      return;
    }
    if (cleanAmount.includes(',')) {
      setPlanFormError('금액의 천 단위 쉼표 형식을 확인해 주세요.');
      return;
    }
    if (!isPositiveDecimal(cleanAmount)) {
      setPlanFormError('금액은 0보다 큰 숫자로 입력해 주세요.');
      return;
    }
    if (!id || /[\r\n\t]/.test(id)) {
      setPlanFormError('일정번호를 입력해 주세요.');
      return;
    }
    const existingPlans = state.management?.forecast?.plans || [];
    if (existingPlans.some((p) => p && p.id === id)) {
      setPlanFormError('이미 등록된 일정번호입니다. 다른 일정번호를 입력해 주세요.');
      return;
    }

    await submitPlanPayload({ id, date, currency, amount: cleanAmount }, triggerBtn);
  }

  async function onCancelPlan(plan, triggerBtn = null) {
    if (disposed || busy || !activeOwner) return;
    if (triggerBtn && isDisabled(triggerBtn)) return;
    if (!plan || typeof plan.token !== 'string' || !plan.token) return;

    state.statusText = '예정 사업 지출을 취소하고 있습니다.';
    markActionBusy(triggerBtn);
    renderBanners();

    const res = await invokeRevenue('unplan', { token: plan.token });
    if (!res || res.ok !== true) {
      if (res) {
        const planId = plan.id;
        const planToken = plan.token;
        registerRetry('예정 지출 취소', (retryBtn) => {
          const latest = findLatestPlan(planId, planToken);
          if (!latest || latest.token !== planToken) {
            clearRetry();
            state.statusText = '';
            state.errorText = '취소 대상 일정이 변경되어 다시 시도할 수 없습니다.';
            renderBanners();
            return;
          }
          onCancelPlan(latest, retryBtn);
        });
      }
      return;
    }

    clearRetry();
    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = '예정 사업 지출을 취소했습니다.';
    renderPanel();
    scheduleAutoRefresh();
  }

  function formatReportCell(metrics, key, cur) {
    if (!metrics || metrics[key] === null || metrics[key] === undefined) {
      return { text: '비교 보류', cls: 'is-num is-pending' };
    }
    const raw = String(metrics[key]).trim();
    const cls = raw.startsWith('-') ? 'is-num is-neg' : 'is-num';
    return { text: formatDecimalMoney(raw, cur), cls };
  }

  function syncPlanFormState(mgmt) {
    const hasMgmt = Boolean(mgmt);
    const isBlocked = Boolean(mgmt && mgmt.blocked);
    reportBlock.hidden = !hasMgmt;
    forecastBlock.hidden = !hasMgmt;
    planBlock.hidden = !hasMgmt;
    const rootKids = mgmtRoot.children || mgmtRoot.childNodes;
    if (!rootKids || rootKids.length <= 3) {
      mgmtRoot.hidden = !hasMgmt;
    }
    const clearInputs = (node) => {
      const raw = node?.children || node?.childNodes;
      const list = Array.isArray(raw) ? raw : raw ? Array.from(raw) : [];
      for (const el of list) {
        if (!el) continue;
        const tag = typeof el.tagName === 'string' ? el.tagName.toLowerCase() : '';
        if (tag === 'input' && el.type !== 'submit' && el.type !== 'button') {
          el.value = '';
        }
        clearInputs(el);
      }
    };
    const visit = (node) => {
      const raw = node?.children || node?.childNodes;
      const list = Array.isArray(raw) ? raw : raw ? Array.from(raw) : [];
      for (const child of list) {
        if (!child || child === planHead) continue;
        const tag = typeof child.tagName === 'string' ? child.tagName.toLowerCase() : '';
        const cls = typeof child.className === 'string' ? child.className : '';
        if (tag === 'form' || cls.includes('form')) {
          child.hidden = !hasMgmt || isBlocked;
          if (!hasMgmt) clearInputs(child);
          return true;
        }
        if (visit(child)) return true;
      }
      return false;
    };
    if (!visit(planBlock)) {
      const raw = planBlock.children || planBlock.childNodes;
      const kids = Array.isArray(raw) ? raw : raw ? Array.from(raw) : [];
      if (kids.length >= 3) {
        for (let i = 1; i < kids.length - 1; i += 1) {
          if (kids[i]) {
            kids[i].hidden = !hasMgmt || isBlocked;
            if (!hasMgmt) clearInputs(kids[i]);
          }
        }
      }
    }
  }

  function renderManagementDom() {
    syncPlanFormState(state.management);
    syncPlanDateBounds();
    renderRetryBar();

    const mgmt = state.management;
    const currMonth = mgmt?.month || state.month;
    const prevMonth = mgmt?.previousMonth || shiftYearMonth(currMonth, -1);
    const todayStr = mgmt?.today || state.today || '';

    reportPeriodNote.textContent = mgmt
      ? `${fmtKoMonth(prevMonth)} 대비 ${fmtKoMonth(currMonth)} 비교` +
        (todayStr ? `, 기준일 ${fmtKoDate(todayStr)}` : '')
      : '';

    const comparisons = mgmt?.comparisons || [];
    const reportNodes = [];
    const mgmtReason = mgmt?.reason || '';
    if (mgmt && mgmtReason && comparisons.length > 0) {
      reportNodes.push(makeEl(doc, 'p', 'rev-flow-note is-warn', mgmtReason));
    }
    if (!mgmt) {
      // management 미제공 시 빈 안내 미렌더링
    } else if (!comparisons.length) {
      reportNodes.push(
        makeEl(
          doc,
          'p',
          mgmtReason ? 'rev-flow-note is-warn' : 'rev-empty-text',
          mgmtReason ||
            `${fmtKoMonth(currMonth)}과 ${fmtKoMonth(prevMonth)}을 비교할 통화별 집계 자료가 없습니다.`
        )
      );
    } else {
      for (const comp of comparisons) {
        const cur = comp.currency;
        const box = makeEl(doc, 'article', 'rev-currency-box rev-report-box');
        const head = makeEl(doc, 'div', 'rev-currency-head');
        head.append(
          makeEl(doc, 'span', '', `${CURRENCY_LABEL[cur] || cur} 월별 비교`),
          makeEl(
            doc,
            'span',
            '',
            comp.provisional ? '비교에 잠정 집계 포함' : `${fmtKoMonth(currMonth)} 기준`
          )
        );
        box.append(head);

        if (comp.driver) {
          const driverText = String(comp.driver)
            .replace(
              /(^|[^\w+-])([+-]?\d+(?:\.\d+)?)\s+([A-Z]{3})(?![A-Za-z0-9_])/g,
              (m, lead, amt, code) =>
                code === cur || CURRENCIES.includes(code)
                  ? `${lead}${formatDecimalMoney(amt, code)}`
                  : m
            )
            .replace(
              /^(.+?항목은\s+)(.+?)입니다(\.?)$/,
              (m, headTxt, bodyTxt, dot) => {
                const parsed = [];
                for (const clause of bodyTxt.split(/,\s+/)) {
                  const cm = /^(.+?)\s+변화로\s+(.+?)\s+(증가|감소)$/.exec(clause);
                  if (!cm || /변화로|증가|감소/.test(cm[1]) || /변화로|증가|감소/.test(cm[2])) return m;
                  parsed.push({ item: cm[1], amt: cm[2], dir: cm[3] });
                }
                if (parsed.length === 1) {
                  return `${headTxt}${parsed[0].item}이며, 차액에 ${parsed[0].amt} ${parsed[0].dir} 영향을 주었습니다${dot}`;
                }
                const names = parsed.map((p) => p.item).join(', ');
                const details = parsed
                  .map((p, idx) => {
                    const ch = p.item.charCodeAt(p.item.length - 1) - 0xac00;
                    const josa = ch >= 0 && ch <= 11171 && ch % 28 === 0 ? '는' : '은';
                    const obj = idx === 0 ? '차액을 ' : '';
                    const verb =
                      idx === parsed.length - 1
                        ? p.dir === '증가'
                          ? '올렸습니다'
                          : '낮췄습니다'
                        : p.dir === '증가'
                          ? '올렸고'
                          : '낮췄고';
                    return `${p.item}${josa} ${obj}${p.amt} ${verb}`;
                  })
                  .join(', ');
                return `${headTxt}${names}이며, ${details}${dot}`;
              }
            );
          box.append(
            makeEl(doc, 'p', 'rev-flow-note rev-report-driver', `주요 변동 항목: ${driverText}`)
          );
        }
        if (comp.reason) {
          box.append(makeEl(doc, 'p', 'rev-flow-note is-warn', comp.reason));
        }

        const tblWrap = makeEl(doc, 'div', 'rev-mgmt-table-wrap');
        const tbl = makeEl(doc, 'table', 'rev-mgmt-table');
        const thead = makeEl(doc, 'thead');
        const htr = makeEl(doc, 'tr');
        htr.append(
          makeEl(doc, 'th', '', '항목'),
          makeEl(doc, 'th', 'is-num', fmtKoMonth(prevMonth) || '전월'),
          makeEl(doc, 'th', 'is-num', fmtKoMonth(currMonth) || '선택 월'),
          makeEl(doc, 'th', 'is-num', '전월 대비 증감')
        );
        thead.append(htr);

        const tbody = makeEl(doc, 'tbody');
        for (const [fieldKey, label] of REPORT_METRICS) {
          const tr = makeEl(doc, 'tr');
          const th = makeEl(doc, 'th', '', fieldKey === 'cashLeft' ? '입금 기준 남은 돈' : label);
          th.setAttribute('scope', 'row');
          const prevCell = formatReportCell(comp.previous, fieldKey, cur);
          const currCell = formatReportCell(comp.current, fieldKey, cur);
          const deltaCell = formatReportCell(comp.delta, fieldKey, cur);
          tr.append(
            th,
            makeEl(doc, 'td', prevCell.cls, prevCell.text),
            makeEl(doc, 'td', currCell.cls, currCell.text),
            makeEl(doc, 'td', deltaCell.cls, deltaCell.text)
          );
          tbody.append(tr);
        }
        tbl.append(thead, tbody);
        tblWrap.append(tbl);
        box.append(tblWrap);
        reportNodes.push(box);
      }
    }
    reportBody.replaceChildren(...reportNodes);

    const fMonth = getEffectiveForecastMonth();
    const fMonthKo = fmtKoMonth(fMonth);
    forecastPeriodNote.textContent = mgmt
      ? `대상 월은 ${fMonthKo} 전체이며 조회 월을 바꾸어도 오늘 기준 다음 달을 표시합니다.`
      : '';
    planRangeNote.textContent = mgmt
      ? `등록 가능 기간은 오늘 기준 다음 달인 ${fMonthKo} 1일부터 ${getMonthLastDay(fMonth)}일까지입니다.`
      : '';

    const fRows = mgmt?.forecast?.rows || [];
    const forecastNodes = [];
    const isMgmtBlocked = Boolean(mgmt && mgmt.blocked);
    const forecastReason = mgmt?.forecast?.reason || (isMgmtBlocked ? mgmt?.reason : '') || '';
    if (mgmt && forecastReason && fRows.length > 0) {
      forecastNodes.push(makeEl(doc, 'p', 'rev-flow-note is-warn', forecastReason));
    }
    if (!mgmt) {
      // management 미제공 시 빈 안내 미렌더링
    } else if (!fRows.length) {
      forecastNodes.push(
        makeEl(
          doc,
          'p',
          forecastReason ? 'rev-flow-note is-warn' : 'rev-empty-text',
          forecastReason || `${fMonthKo}에 집계된 정상 미수액과 예정 사업 지출이 없습니다.`
        )
      );
    } else {
      for (const row of fRows) {
        const cur = row.currency;
        const isHeld = row.change === null || row.incoming === null || row.outgoing === null;
        const hasOut = row.planCount > 0 || row.fixedCount > 0;
        const isEmptyBoth = !isHeld && row.receivableCount === 0 && !hasOut;
        const box = makeEl(doc, 'article', 'rev-currency-box rev-forecast-box');
        const head = makeEl(doc, 'div', 'rev-currency-head');
        head.append(
          makeEl(doc, 'span', '', `${CURRENCY_LABEL[cur] || cur} · ${fMonthKo} 전망`),
          makeEl(doc, 'span', '', isHeld ? '추정 보류' : '오늘 기준 다음 달')
        );
        box.append(head);

        if (row.reason) {
          box.append(makeEl(doc, 'p', isHeld ? 'rev-flow-note is-warn' : 'rev-flow-note', row.reason));
        } else if (isHeld) {
          box.append(
            makeEl(
              doc,
              'p',
              'rev-flow-note is-warn',
              '중복이 의심되거나 확인이 필요한 내역이 있어 해당 통화 전망을 보류했습니다.'
            )
          );
        }
        if (isHeld && row.outgoing === null && !/정리/.test(row.reason) && mgmt?.overlapCurrencies?.includes(row.currency)) {
          box.append(
            makeEl(
              doc,
              'p',
              'rev-flow-note is-warn',
              '같은 금액의 예정 지출과 월 고정비가 겹쳐 다음 달 전망을 보류했습니다. 중복이면 예정 지출을 취소하거나, 다른 지출이면 ‘별도 지출로 포함’을 누르세요. 둘 중 하나만 선택하면 됩니다.'
            )
          );
        }
        if (row.fixedCount > 0) {
          const fixedAmountTxt = row.fixed !== null ? ` ${formatDecimalMoney(row.fixed, cur)}` : '';
          box.append(
            makeEl(
              doc,
              'p',
              'rev-flow-note',
              isHeld
                ? `매월 사업 고정비 ${row.fixedCount}건${fixedAmountTxt}도 집계에서 확인되었으며 개인 고정비는 제외됩니다.`
                : `예정 사업 지출에는 매월 사업 고정비 ${row.fixedCount}건${fixedAmountTxt}도 포함되며 개인 고정비는 제외됩니다.`
            )
          );
        }
        if (isEmptyBoth) {
          box.append(makeEl(doc, 'p', 'rev-flow-note', '자료 없음 — 등록된 정상 미수액과 예정 사업 지출이 없습니다.'));
        } else if (!isHeld && row.receivableCount > 0 && !hasOut) {
          box.append(
            makeEl(
              doc,
              'p',
              'rev-flow-note',
              '예정 사업 지출 미등록 — 등록된 다음 달 기한 정상 미수액 한정 전망입니다(계좌 잔액 아님).'
            )
          );
        } else if (!isHeld && row.receivableCount === 0 && hasOut) {
          box.append(
            makeEl(
              doc,
              'p',
              'rev-flow-note',
              '다음 달 기한 정상 미수액 미등록 — 등록된 예정 사업 지출 한정 전망입니다(계좌 잔액 아님).'
            )
          );
        }

        const grid = makeEl(doc, 'div', 'rev-kpi-grid rev-forecast-grid');
        const cells = [
          {
            label: '다음 달 예상 순증감',
            val: row.change === null ? '추정 보류' : formatDecimalMoney(row.change, cur),
            sub: `미수 ${row.receivableCount}건 · 예정 지출 ${row.planCount}건 (기초 잔액 제외)`,
            pending: row.change === null,
          },
          {
            label: '예상 유입 (기한 정상 미수액)',
            val: row.incoming === null ? '추정 보류' : formatDecimalMoney(row.incoming, cur),
            sub: `${row.receivableCount}건`,
            pending: row.incoming === null,
          },
          {
            label: '예상 유출 (예정 사업 지출과 고정비)',
            val: row.outgoing === null ? '추정 보류' : formatDecimalMoney(row.outgoing, cur),
            sub: `${row.planCount}건`,
            pending: row.outgoing === null,
          },
        ];
        for (const c of cells) {
          const cell = makeEl(doc, 'div', 'rev-kpi-cell');
          cell.append(
            makeEl(doc, 'span', 'rev-kpi-label', c.label),
            makeEl(doc, 'strong', c.pending ? 'rev-kpi-val is-pending' : 'rev-kpi-val', c.val),
            makeEl(doc, 'span', 'rev-forecast-count', c.sub)
          );
          grid.append(cell);
        }
        box.append(grid);
        forecastNodes.push(box);
      }
    }
    forecastBody.replaceChildren(...forecastNodes);

    const plans = mgmt?.forecast?.plans || [];
    const planNodes = [];
    if (mgmt && isMgmtBlocked) {
      const blockAlert = makeEl(
        doc,
        'p',
        'rev-flow-note is-warn',
        mgmt.forecast?.reason ||
          mgmt.reason ||
          '계획 원장 오류로 예정 사업 지출을 불러오거나 등록할 수 없습니다.'
      );
      blockAlert.setAttribute('role', 'alert');
      planNodes.push(blockAlert);
    }
    if (!mgmt || (isMgmtBlocked && !plans.length)) {
      // management 미제공 또는 계획 원장 오류 시 기본 빈 안내 생략
    } else if (!plans.length) {
      planNodes.push(makeEl(doc, 'p', 'rev-empty-text', '등록된 예정 사업 지출이 없습니다.'));
    } else {
      for (const plan of plans) {
        const item = makeEl(doc, 'div', 'rev-plan-item');
        const info = makeEl(doc, 'div', 'rev-plan-info');
        const dateKo = fmtKoDate(plan.date);
        const moneyTxt = formatDecimalMoney(plan.amount, plan.currency);
        info.append(
          makeEl(doc, 'span', 'rev-plan-id', plan.id),
          makeEl(doc, 'span', 'rev-plan-date', dateKo),
          makeEl(doc, 'span', 'rev-plan-cur', CURRENCY_LABEL[plan.currency] || plan.currency),
          makeEl(doc, 'strong', 'rev-plan-amt', moneyTxt)
        );
        const cancelBtn = makeEl(doc, 'button', 'rev-btn rev-plan-cancel-btn', '예정 지출 취소');
        cancelBtn.type = 'button';
        cancelBtn.setAttribute('aria-label', `일정번호 ${plan.id} ${dateKo} ${moneyTxt} 예정 지출 취소`);
        if (!plan.token) cancelBtn.disabled = true;
        registerDynamicBtn(cancelBtn, { kind: 'plan-cancel', cur: plan.currency, key: '', action: 'unplan', id: plan.id });
        cancelBtn.addEventListener('click', () => {
          onCancelPlan(plan, cancelBtn);
        });
        item.append(info, cancelBtn);
        planNodes.push(item);
      }
    }
    planListBody.replaceChildren(...planNodes);
  }

  async function onResolveFlowCheck(flowAtRender, check, nextChoice, triggerBtn = null) {
    if (disposed || busy || !activeOwner || !state.flow || state.flow !== flowAtRender) return;
    if (triggerBtn && isDisabled(triggerBtn)) return;
    if (!check || typeof check.key !== 'string' || !check.key || check.choice === nextChoice) return;
    markActionBusy(triggerBtn);
    state.statusText = '중복 확인 선택을 반영하고 있습니다.';
    renderBanners();
    const res = await invokeRevenue('resolve', { key: check.key, choice: nextChoice });
    if (!res || res.ok !== true) {
      if (res) {
        const checkKey = check.key;
        registerRetry('영수증 대조', (retryBtn) => {
          const latest = findLatestCheckByKey(checkKey) || check;
          onResolveFlowCheck(state.flow, latest, nextChoice, retryBtn);
        });
      }
      return;
    }
    clearRetry();

    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText =
      nextChoice === '반영'
        ? '선택한 내역을 반영했습니다.'
        : nextChoice === '제외'
          ? '선택한 내역을 중복으로 제외했습니다.'
          : '선택한 내역을 다시 확인하도록 보류로 되돌렸습니다.';
    renderPanel(check.key);
    scheduleAutoRefresh();
  }

  function renderFlowSection(focusCheckKey) {
    if (!state.management) syncPlanFormState(null);
    const savedUi = captureMgmtUiState();
    syncExistingDetailsOpenState();
    dynamicActionBtns.clear();
    nextFocusCandidates = [];
    renderManagementDom();
    const targetCheckKey = typeof focusCheckKey === 'string' ? focusCheckKey : '';
    let focusSummary = null;
    const flow = state.flow;
    if (!flow || flow.month !== state.month) {
      flowBody.replaceChildren();
      ensureFlowSectionMounted(false);
      restoreMgmtUiState(savedUi, false);
      return;
    }

    flowSection.hidden = false;
    const nodes = [];
    const isError = flow.source === 'error';
    const isMissing = flow.source === 'missing';

    if (isMissing) {
      nodes.push(
        makeEl(
          doc,
          'p',
          'rev-flow-banner',
          '결제 비서 자료가 없어 매출 관리에 직접 입력한 비용만으로 남은 돈과 차액을 계산했습니다.'
        )
      );
    } else if (isError) {
      nodes.push(
        makeEl(
          doc,
          'p',
          'rev-flow-banner is-warn',
          '결제 비서 자료를 확인하지 못해 순지출과 남은 돈 및 차액을 표시하지 않습니다. 아래 매출과 직접 비용 상세는 원래 기록 그대로입니다.' +
            (typeof flow.reason === 'string' && flow.reason.trim() ? ` ${flow.reason.trim()}` : '')
        )
      );
    }

    if (!flow.rows.length) {
      if (!isError) {
        nodes.push(
          makeEl(
            doc,
            'p',
            'rev-empty-text',
            '선택한 달에 등록한 매출, 입금, 지출이 없습니다.'
          )
        );
      }
      flowBody.replaceChildren(...nodes);
      ensureFlowSectionMounted(true);
      restoreMgmtUiState(savedUi, false);
      return;
    }

    for (const row of flow.rows) {
      const cur = row.currency;
      const hasConflict = row.conflicts > 0;
      const hideIntegrated =
        isError ||
        hasConflict ||
        row.spend === null ||
        row.cashLeft === null ||
        row.salesLeft === null;
      const pendingText = isError ? '결제 비서 확인 필요' : '중복 확인 후 표시';

      const box = makeEl(doc, 'article', 'rev-currency-box');
      const head = makeEl(doc, 'div', 'rev-currency-head');
      head.append(
        makeEl(doc, 'span', '', `${CURRENCY_LABEL[cur] || cur} 선택한 달 요약`),
        makeEl(doc, 'span', '', row.provisional ? `${flow.month} 잠정 집계` : `${flow.month} 기준`)
      );
      box.append(head);

      if (!row.hasSales) {
        box.append(
          makeEl(
            doc,
            'p',
            'rev-flow-note',
            isError
              ? '선택한 달 매출 기록이 없습니다.'
              : '선택한 달에 매출 기록이 없어 등록된 거래만으로 계산했습니다.'
          )
        );
      }

      if (hasConflict) {
        const conflictMsg = row.example
          ? `중복 확인이 필요한 내역 ${row.conflicts}건이 보류 중입니다. 겹칠 수 있는 금액 예 ${formatDecimalMoney(row.example, cur)} 항목을 아래에서 확인해 주세요. 보류 항목이 있으면 이 통화의 통합 차액을 숨깁니다.`
          : `중복 확인이 필요한 내역 ${row.conflicts}건이 보류 중입니다. 아래에서 반영 여부를 선택하면 이 통화의 남은 돈과 통합 차액을 표시합니다.`;
        box.append(makeEl(doc, 'p', 'rev-flow-note is-warn', conflictMsg));
      }

      const kpiGrid = makeEl(doc, 'div', 'rev-kpi-grid');
      const kpis = [
        {
          label: '입금 기준 남은 돈',
          val: hideIntegrated ? pendingText : formatDecimalMoney(row.cashLeft, cur),
          cls: hideIntegrated ? 'is-pending' : '',
        },
        {
          label: '매출 기준 차액',
          val: hideIntegrated ? pendingText : formatDecimalMoney(row.salesLeft, cur),
          cls: hideIntegrated ? 'is-pending' : '',
        },
        {
          label: '순입금',
          val: formatDecimalMoney(row.net, cur),
          cls: '',
        },
        {
          label: '순지출',
          val: hideIntegrated ? pendingText : formatDecimalMoney(row.spend, cur),
          cls: hideIntegrated ? 'is-pending' : '',
        },
      ];
      for (const k of kpis) {
        const cell = makeEl(doc, 'div', 'rev-kpi-cell');
        cell.append(
          makeEl(doc, 'span', 'rev-kpi-label', k.label),
          makeEl(doc, 'strong', k.cls ? `rev-kpi-val ${k.cls}` : 'rev-kpi-val', k.val)
        );
        kpiGrid.append(cell);
      }
      box.append(kpiGrid);

      const paidText =
        isError || hasConflict
          ? '확인 필요'
          : isMissing
            ? '자료 없음'
            : row.paid === null
              ? '확인 필요'
              : formatDecimalMoney(row.paid, cur);
      const refundsText =
        isError || hasConflict
          ? '확인 필요'
          : isMissing
            ? '자료 없음'
            : row.refunds === null
              ? '확인 필요'
              : formatDecimalMoney(row.refunds, cur);
      const countText =
        isError || hasConflict
          ? '확인 필요'
          : isMissing
            ? '자료 없음'
            : row.count === null
              ? '확인 필요'
              : `${row.count}건`;

      const subGrid = makeEl(doc, 'div', 'rev-sub-metrics');
      const subs = [
        ['순매출', formatDecimalMoney(row.sales, cur)],
        ['입금 수수료', formatDecimalMoney(row.fees, cur)],
        ['직접 비용', formatDecimalMoney(row.manual, cur)],
        ['결제 비서 결제', paidText],
        ['비용 환불', refundsText],
        ['결제와 환불 건수', countText],
        ['개인 순액 (사업비 제외)', formatPersonalSubText(row, cur, isError, isMissing)],
        ['미분류 (사업 잠정)', formatUnknownSubText(row, isError, isMissing)],
      ];
      for (const [label, val] of subs) {
        const item = makeEl(doc, 'div', 'rev-sub-metric');
        item.append(makeEl(doc, 'span', '', label), makeEl(doc, 'b', '', val));
        subGrid.append(item);
      }
      box.append(subGrid);

      appendFlowClassificationNotes(box, row, cur, isError, isMissing);

      if (row.checks.length > 0) {
        const hasTargetCheck = Boolean(
          targetCheckKey && row.checks.some((check) => check && check.key === targetCheckKey)
        );
        const checksDetails = makeEl(doc, 'details', 'rev-flow-checks-details');
        checksDetails.open = resolveChecksDetailsOpen(cur, hasConflict, row, hasTargetCheck);
        const checksSummary = makeEl(
          doc,
          'summary',
          'rev-flow-checks-summary',
          `영수증 ${row.checks.length}건 대조하기`
        );
        if (hasTargetCheck && !focusSummary) {
          focusSummary = checksSummary;
        }
        const checksWrap = makeEl(doc, 'div', 'rev-flow-checks');
        checksWrap.append(
          makeEl(
            doc,
            'p',
            'rev-flow-checks-guide',
            '이미 반영한 수수료나 비용과 겹치는 영수증만 제외하세요. 같은 환불은 한 번만 반영하세요.'
          ),
          buildClassifyIntroBox()
        );
        const actionDefs = [
          { label: '별개로 반영', choice: '반영' },
          { label: '중복으로 제외', choice: '제외' },
          { label: '다시 확인', choice: '보류' },
        ];
        row.checks.forEach((check, idx) => {
          const item = makeEl(doc, 'div', 'rev-flow-check-item');
          const info = makeEl(doc, 'div', 'rev-flow-check-info');
          const meta = makeEl(doc, 'div', 'rev-flow-check-meta');
          const stateCls =
            check.choice === '보류' ? 'rev-flow-check-state is-pending' : 'rev-flow-check-state';
          meta.append(
            makeEl(doc, 'span', 'rev-flow-check-seq', `${idx + 1}번`),
            makeEl(doc, 'span', 'rev-flow-check-date', check.date || '날짜 미상'),
            makeEl(doc, 'span', 'rev-flow-check-kind', check.kind),
            makeEl(doc, 'strong', 'rev-flow-check-amt', formatDecimalMoney(check.amount, cur)),
            makeEl(doc, 'span', stateCls, check.choice),
            ...renderCheckUseBadges(check)
          );
          const reasonEl = makeEl(
            doc,
            'p',
            'rev-flow-check-reason',
            check.reason || '같은 금액 내역이 있어 확인이 필요합니다.'
          );
          info.append(meta, reasonEl);

          const actions = makeEl(doc, 'div', 'rev-flow-check-actions');
          for (const def of actionDefs) {
            const isSelected = check.choice === def.choice;
            const btn = makeEl(doc, 'button', 'rev-btn', def.label);
            btn.type = 'button';
            if (isSelected) {
              btn.disabled = true;
            }
            decorateCheckResolveBtn(btn, check, idx, cur, def);
            btn.addEventListener('click', () => {
              onResolveFlowCheck(flow, check, def.choice, btn);
            });
            actions.append(btn);
          }

          item.append(info, actions, buildCheckClassifyControls(flow, check, idx, cur));
          checksWrap.append(item);
        });
        registerChecksDetails(cur, checksDetails, checksSummary);
        checksDetails.append(checksSummary, checksWrap);
        box.append(checksDetails);
      }

      nodes.push(box);
    }

    flowBody.replaceChildren(...nodes);
    ensureFlowSectionMounted(true);
    restoreMgmtUiState(savedUi, Boolean(focusSummary));
    if (!disposed && focusSummary && flowSection.isConnected !== false && flowSection.parentNode !== null) {
      focusSummary.focus?.({ preventScroll: true });
    }
  }

  function renderPanel(focusCheckKey) {
    renderHeaderAndSettings();
    renderBanners();
    renderFlowSection(focusCheckKey);
    if (pendingBusinessRes) {
      const bizRes = pendingBusinessRes;
      pendingBusinessRes = null;
      businessUi.update(bizRes);
    }
    renderIssuesSection();
    renderTotalsSection();
    renderDepartmentsSection();
    renderEntriesSection();
    updateRefDuplicateHint();
  }

  function applySnapshotPayload(res, { preserveScan = false } = {}) {
    if (!res || typeof res !== 'object') return;
    pendingBusinessRes = res;
    const prevToday = state.today;
    if (typeof res.month === 'string' && MONTH_RE.test(res.month.trim())) {
      state.month = res.month.trim();
    }
    state.flow = normalizeFlowPayload(res.flow, state.month);
    if (typeof res.today === 'string' && isValidIsoDate(res.today.trim())) {
      state.today = res.today.trim();
    } else if (!preserveScan) {
      state.today = '';
    }
    if (!preserveScan) {
      state.errorText = '';
      pendingRuleKeys.clear();
    } else if (pendingRuleKeys.size > 0) {
      let keptKey = '';
      for (const key of pendingRuleKeys) {
        const c = findLatestCheckByKey(key);
        if (!keptKey && c && c.token && c.tag && c.use === '미분류' && c.rule !== '사업' && c.rule !== '개인') {
          keptKey = key;
        }
      }
      pendingRuleKeys.clear();
      if (keptKey) pendingRuleKeys.add(keptKey);
    }
    state.management = normalizeManagementPayload(res.management, state.month, state.today);
    if (state.management && Array.isArray(res.business?.renewals?.overlaps)) {
      state.management.overlapCurrencies = res.business.renewals.overlaps.map((o) => o?.currency).filter(Boolean);
    }
    syncPlanDateBounds();
    if (typeof res.auto === 'boolean') {
      state.auto = res.auto;
    }
    if (typeof res.leadDays === 'number' && Number.isFinite(res.leadDays)) {
      state.leadDays = Math.max(0, Math.min(30, Math.trunc(res.leadDays)));
    }
    if (res.lastCheck === null || typeof res.lastCheck === 'string') {
      state.lastCheck = res.lastCheck;
    }
    if (Array.isArray(res.totals)) {
      state.totals = res.totals.map(normalizeSummary);
    }
    if (Array.isArray(res.departments)) {
      state.departments = res.departments.map(normalizeSummary);
    }
    if (Array.isArray(res.issues)) {
      state.issues = res.issues.map(x => ({
        kind: String(x?.kind ?? ''),
        ref: String(x?.ref ?? ''),
        message: String(x?.message ?? ''),
        currency: typeof x?.currency === 'string' && x.currency.trim() ? x.currency.trim().toUpperCase() : '',
        dept: typeof x?.dept === 'string' && x.dept.trim() ? x.dept.trim() : '',
      }));
    }
    if (Array.isArray(res.entries)) {
      state.entries = res.entries.map(normalizeEntry);
    }
    if (typeof res.totalEntries === 'number' && Number.isFinite(res.totalEntries)) {
      state.totalEntries = Math.max(0, Math.trunc(res.totalEntries));
    } else if (Array.isArray(res.entries)) {
      state.totalEntries = state.entries.length;
    }
    if (typeof res.offset === 'number' && Number.isFinite(res.offset)) {
      state.offset = Math.max(0, Math.trunc(res.offset));
    }
    if (res.scan && typeof res.scan === 'object') {
      state.scan = normalizeScan(res.scan);
    } else if (!preserveScan) {
      state.scan = null;
    }

    if (state.confirmVoidId && !state.entries.some(e => e.id === state.confirmVoidId && !e.voided)) {
      state.confirmVoidId = '';
    }
    pendingDayRefresh = false;
    if (!dateTouched && state.today && (!inputDate.value || inputDate.value === prevToday)) {
      inputDate.value = state.today;
    }
    state.loadedOnce = true;
  }

  function closeDialogElement() {
    if (!panelOpen && dialog.hidden) return;
    panelOpen = false;
    clearAutoTimer();
    openBtn.setAttribute('aria-expanded', 'false');
    try {
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
    } catch {
      // 미니멀 테스트 DOM 호환
    }
    if (typeof dialog.removeAttribute === 'function') dialog.removeAttribute('open');
    if (dialog.open) {
      try { dialog.open = false; } catch {}
    }
    dialog.hidden = true;
    gen += 1;
    pollGen += 1;
    pendingBusinessRes = null;
    if (busy) setBusy(false);
    businessUi.clear();
  }

  function wipeStateAndInputs(authNotice = '') {
    gen += 1;
    pollGen += 1;
    formLockGen += 1;
    monthInvalid = false;
    pendingDayRefresh = false;
    entryTableCtx = null;
    clearAutoTimer();
    setFormLocked(false);
    setBusy(false);
    pendingBusinessRes = null;
    state = makeInitialState();
    state.management = null;
    wipeManagementUiAndDraft();
    businessUi.clear();
    monthInput.value = state.month;
    leadInput.value = String(state.leadDays);
    autoToggleBtn.setAttribute('aria-pressed', 'false');
    autoToggleBtn.className = '';
    autoToggleBtn.textContent = '폴더 자동 점검 켜기 (현재 꺼짐)';
    metaText.textContent = '';
    pagerInfo.textContent = '';
    updatePagerButtons();
    resetFormInputs();
    flowBody.replaceChildren();
    flowSection.replaceChildren();
    flowSection.hidden = true;
    issueBody.replaceChildren();
    totalsBody.replaceChildren();
    deptBody.replaceChildren();
    entriesBody.replaceChildren();
    selectedEntryId = '';
    entryDetail.replaceChildren();
    entryDetail.hidden = true;
    kpiBand.replaceChildren();
    kpiBand.hidden = true;
    errorBannerEl.textContent = '';
    errorBannerEl.hidden = true;
    provisionalBannerEl.hidden = true;
    statusBannerEl.textContent = '';
    statusBannerEl.hidden = true;
    launcherNotice.textContent = authNotice;
  }

  function clearForAuthChange(codeOrRes) {
    suspended = true;
    let errInput;
    if (typeof codeOrRes === 'string') {
      errInput = { code: codeOrRes.trim() || 'AUTH_CHANGED' };
    } else if (codeOrRes && typeof codeOrRes === 'object') {
      const hasCode = typeof codeOrRes.code === 'string' && codeOrRes.code.trim();
      const hasMsg = typeof codeOrRes.message === 'string' && codeOrRes.message.trim();
      errInput = hasCode || hasMsg ? codeOrRes : { ...codeOrRes, code: 'AUTH_CHANGED' };
    } else {
      errInput = { code: 'AUTH_CHANGED' };
    }
    const msg = resolveErrorText(errInput);
    closeDialogElement();
    wipeStateAndInputs(msg);
  }

  function hideAndClear() {
    activeOwner = '';
    suspended = false;
    closeDialogElement();
    wipeStateAndInputs('');
    root.hidden = true;
    host.replaceChildren();
  }

  async function invokeRevenue(action, extraInput = {}, { isBackgroundPoll = false } = {}) {
    const call = resolveRevenueCall(api);
    if (!call || !activeOwner || !panelOpen || disposed) return null;

    const ownerAtCall = activeOwner;
    const reqGen = isBackgroundPoll ? gen : ++gen;
    const myPollGen = ++pollGen;
    if (!isBackgroundPoll) {
      setBusy(true);
      state.errorText = '';
      renderBanners();
    }

    const payload = {
      month: state.month,
      offset: state.offset,
      ...extraInput,
    };

    let res;
    try {
      res = await call(action, ownerAtCall, payload);
    } catch (err) {
      res = {
        ok: false,
        code: typeof err?.code === 'string' ? err.code : 'REQUEST_FAILED',
        message: typeof err?.message === 'string' && /[가-힣]/.test(err.message) ? err.message : '',
      };
    }

    if (disposed || !panelOpen || ownerAtCall !== activeOwner) return null;
    if (isBackgroundPoll) {
      if (reqGen !== gen || myPollGen !== pollGen || busy) return null;
    } else if (reqGen !== gen) {
      return null;
    }

    if (!isBackgroundPoll) setBusy(false);

    if (!res || res.ok !== true) {
      if (sessionChanged(res?.code)) {
        clearForAuthChange(res);
        return null;
      }
      const errCode = typeof res?.code === 'string' ? res.code.trim() : '';
      if (errCode && !ERROR_KO[errCode]) {
        try { globalThis.console?.warn?.(`[revenue] ${action} failed (${errCode})`); } catch {}
      }
      state.errorText = resolveErrorText(res);
      if (!isBackgroundPoll) state.statusText = '';
      renderBanners();
      scheduleAutoRefresh();
      return res || { ok: false };
    }

    suspended = false;
    launcherNotice.textContent = '';
    return res;
  }

  async function requestBusiness(action, payload = {}) {
    if (typeof action !== 'string' || !action.trim()) return null;
    if (busy || disposed || !panelOpen || !activeOwner) return null;
    const extra = payload && typeof payload === 'object' ? payload : {};
    const res = await invokeRevenue(action.trim(), extra);
    if (!res) return null;
    if (res.ok !== true) return res;
    clearRetry();
    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = '';
    renderPanel();
    scheduleAutoRefresh();
    return res;
  }

  async function loadSnapshot({ month = state.month, offset = state.offset, notice = '', preserveScan = true } = {}) {
    const prevMonth = state.month;
    const prevOffset = state.offset;
    state.statusText = notice || '매출 내역을 불러오는 중입니다.';
    renderBanners();

    const res = await invokeRevenue('snapshot', { month, offset });
    if (!res) return;
    if (res.ok !== true) {
      renderHeaderAndSettings();
      renderFlowSection();
      updatePagerButtons();
      return;
    }

    if (month !== prevMonth || offset !== prevOffset) {
      state.confirmVoidId = '';
    }
    monthInvalid = false;
    state.month = month;
    state.offset = offset;
    applySnapshotPayload(res, { preserveScan });
    state.errorText = '';
    state.statusText = notice || `${state.month} 매출 내역을 불러왔습니다.`;
    renderPanel();
    scheduleAutoRefresh();
  }

  async function pollLatestSnapshot({ force = false } = {}) {
    if (disposed || !panelOpen || !activeOwner || suspended || (!state.auto && !force) || doc?.hidden || busy) {
      scheduleAutoRefresh();
      return;
    }
    const res = await invokeRevenue('snapshot', { month: state.month, offset: state.offset }, { isBackgroundPoll: true });
    if (!res) return;
    if (res.ok === true) {
      applySnapshotPayload(res, { preserveScan: true });
      state.errorText = '';
      renderPanel();
    }
    scheduleAutoRefresh();
  }

  async function openPanel() {
    if (disposed || !activeOwner || !hasApi()) return;
    if (panelOpen && busy) return;
    const openingFresh = !panelOpen;
    if (openingFresh) {
      wipeStateAndInputs('');
      panelOpen = true;
      suspended = false;
      dialog.hidden = false;
      openBtn.setAttribute('aria-expanded', 'true');
      try {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      } catch {
        dialog.setAttribute('open', '');
      }
      if (!dialog.open) {
        try { dialog.open = true; } catch {}
      }
      renderPanel();
      try { panelTitle.focus?.({ preventScroll: true }); } catch {}
    }
    await loadSnapshot({ month: state.month, offset: state.offset, preserveScan: !openingFresh });
  }

  function closePanel({ restoreFocus = true } = {}) {
    if (!panelOpen) return;
    closeDialogElement();
    wipeStateAndInputs('');
    if (restoreFocus) {
      try { openBtn.focus?.({ preventScroll: true }); } catch {}
    }
  }

  async function onScan() {
    if (disposed || busy || !activeOwner) return;
    state.statusText = '전용 폴더의 CSV 파일을 점검하고 있습니다.';
    renderBanners();
    const res = await invokeRevenue('scan');
    if (!res || res.ok !== true) return;

    applySnapshotPayload(res, { preserveScan: false });
    const scan = state.scan;
    if (scan) {
      const errCount = scan.errors.length;
      state.statusText = errCount > 0
        ? `폴더 점검 완료 (추가 ${scan.added}건, 건너뜀 ${scan.skipped}건, 오류 ${errCount}건). 오류 내역을 확인해 주세요.`
        : `폴더 점검 완료 (추가 ${scan.added}건, 건너뜀 ${scan.skipped}건).`;
    } else {
      state.statusText = '폴더 점검을 마쳤습니다.';
    }
    state.errorText = '';
    renderPanel();
    scheduleAutoRefresh();
  }

  async function onSaveSettings(nextAuto, rawLeadDays) {
    if (disposed || busy || !activeOwner) return;
    const trimmed = String(rawLeadDays ?? '').trim();
    const parsed = Number(trimmed);
    if (trimmed === '' || !Number.isInteger(parsed) || parsed < 0 || parsed > 30) {
      state.errorText = '기한 미리 알림 일수는 0일에서 30일 사이의 정수로 입력해 주세요.';
      renderBanners();
      try { leadInput.focus?.({ preventScroll: true }); } catch {}
      return;
    }
    state.statusText = '매출 점검 설정을 저장하고 있습니다.';
    renderBanners();
    const res = await invokeRevenue('settings', { auto: Boolean(nextAuto), leadDays: parsed });
    if (!res || res.ok !== true) return;

    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = state.auto
      ? `설정을 저장했습니다. 로그인 중 15분마다 전용 폴더를 자동 점검하며 기한 ${state.leadDays}일 전부터 알립니다.`
      : `설정을 저장했습니다. 폴더 자동 점검은 꺼져 있으며 기한 ${state.leadDays}일 전부터 알립니다.`;
    renderPanel();
    scheduleAutoRefresh();
  }

  async function onOpenFolder() {
    if (disposed || busy || !activeOwner) return;
    state.statusText = '매출 전용 입력 폴더를 열고 있습니다.';
    renderBanners();
    const res = await invokeRevenue('folder');
    if (!res || res.ok !== true) return;

    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = '매출 입력 폴더를 열었습니다. 폴더 안의 매출양식.csv(UTF-8) 양식에 맞춰 파일을 넣어 주세요.';
    renderPanel();
    scheduleAutoRefresh();
  }

  async function onExportCsv() {
    if (disposed || busy || !activeOwner) return;
    if (!ensureValidMonthInput()) return;
    const exportOwner = activeOwner;
    const exportMonth = state.month;
    const exportOffset = state.offset;
    state.statusText = `${exportMonth} 등록 거래 CSV를 내보내고 있습니다.`;
    renderBanners();
    const res = await invokeRevenue('export');
    if (!res) return;
    if (res.ok !== true) {
      const exportGen = gen;
      const savedError = state.errorText;
      const snap = await invokeRevenue(
        'snapshot',
        { month: exportMonth, offset: exportOffset },
        { isBackgroundPoll: true }
      );
      if (disposed || !panelOpen || suspended || activeOwner !== exportOwner || gen !== exportGen) return;
      if (snap && snap.ok === true) {
        applySnapshotPayload(snap);
        state.errorText = savedError;
        state.statusText = '';
        renderPanel();
        scheduleAutoRefresh();
      } else if (snap) {
        state.errorText = savedError;
        renderBanners();
      }
      return;
    }

    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = res.exported === false
      ? `${state.month}에 내보낼 등록 거래가 없거나 내보내기가 완료되지 않았습니다.`
      : `${state.month} 등록 거래를 CSV로 내보내고 결과 폴더를 열었습니다.`;
    renderPanel();
    scheduleAutoRefresh();
  }

  async function onAddSubmit(event) {
    event?.preventDefault?.();
    if (disposed || busy || !activeOwner) return;

    syncLocalToday();

    // 거래번호가 비어 있을 때만 채우며, 검증 실패나 저장 실패 후 재시도할 때는 기존 거래번호를 그대로 유지한다.
    if (!String(inputId.value || '').trim()) {
      inputId.value = generateEntryId(state.today);
    }

    const check = validateRevenueEntry(
      {
        id: inputId.value,
        ref: inputRef.value,
        type: selectType.value,
        date: inputDate.value,
        dept: inputDept.value,
        currency: selectCurrency.value,
        amount: inputAmount.value,
        fee: inputFee.value,
        due: inputDue.value,
      },
      state.today
    );

    if (!check.ok) {
      formErrorEl.textContent = check.message;
      formErrorEl.hidden = false;
      const fieldMap = {
        id: inputId,
        ref: inputRef,
        type: selectType,
        date: inputDate,
        dept: inputDept,
        currency: selectCurrency,
        amount: inputAmount,
        fee: inputFee,
        due: inputDue,
      };
      try { fieldMap[check.field]?.focus?.({ preventScroll: true }); } catch {}
      return;
    }

    formErrorEl.textContent = '';
    formErrorEl.hidden = true;
    state.statusText = '거래 내역을 저장하고 있습니다.';
    renderBanners();

    const submittedEntry = check.entry;
    const rawAtSubmit = {
      id: inputId.value,
      amount: inputAmount.value,
      fee: inputFee.value,
      due: inputDue.value,
    };
    const lockToken = ++formLockGen;
    setFormLocked(true);
    let res;
    try {
      res = await invokeRevenue('add', { entry: submittedEntry });
    } finally {
      if (formLockGen === lockToken) {
        setFormLocked(false);
      }
    }
    if (!res) return;
    if (res.ok !== true) {
      formErrorEl.textContent = state.errorText;
      formErrorEl.hidden = false;
      return;
    }

    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    formErrorEl.textContent = '';
    formErrorEl.hidden = true;

    // 저장이 성공한 뒤에만 제출 시점 이후 수정되지 않은 입력값을 다음 거래용으로 초기화한다.
    if (inputId.value === rawAtSubmit.id) {
      inputId.value = generateEntryId(state.today);
    }
    if (inputAmount.value === rawAtSubmit.amount) {
      inputAmount.value = '';
    }
    if (inputFee.value === rawAtSubmit.fee) {
      inputFee.value = '';
    }
    if (inputDue.value === rawAtSubmit.due) {
      inputDue.value = '';
    }

    const entryMonth = submittedEntry.date.slice(0, 7);
    state.statusText = entryMonth !== state.month
      ? `거래번호 ${submittedEntry.id} (${submittedEntry.type}) 내역을 ${entryMonth}에 등록했습니다.`
      : `거래번호 ${submittedEntry.id} (${submittedEntry.type}) 내역을 등록했습니다.`;
    renderPanel();
    scheduleAutoRefresh();
  }

  async function onConfirmVoid(entryId) {
    if (disposed || busy || !activeOwner || !entryId) return;
    state.statusText = `거래번호 ${entryId} 행을 취소하고 있습니다.`;
    renderBanners();
    const res = await invokeRevenue('void', { id: entryId });
    if (!res || res.ok !== true) return;

    state.confirmVoidId = '';
    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = `거래번호 ${entryId} 행을 취소했습니다. 취소 기록은 보존되며 이 거래번호는 다시 사용할 수 없습니다.`;
    renderPanel();
    scheduleAutoRefresh();
  }

  function onMonthChange() {
    if (disposed || busy || !activeOwner) return;
    const nextMonth = String(monthInput.value || '').trim();
    if (!MONTH_RE.test(nextMonth)) {
      monthInvalid = true;
      state.errorText = MONTH_FORMAT_ERROR;
      state.statusText = '';
      updatePagerButtons();
      renderBanners();
      return;
    }
    const wasInvalid = monthInvalid;
    monthInvalid = false;
    updatePagerButtons();
    if (nextMonth === state.month && state.offset === 0 && state.loadedOnce) {
      if (wasInvalid) {
        state.errorText = '';
        renderBanners();
      }
      return;
    }
    void loadSnapshot({ month: nextMonth, offset: 0, preserveScan: true });
  }

  const onOpenClick = event => {
    if (disposed || isDisabled(openBtn)) return;
    event?.preventDefault?.();
    void openPanel();
  };
  const onCloseClick = event => {
    if (disposed || isDisabled(closeBtn)) return;
    event?.preventDefault?.();
    closePanel({ restoreFocus: true });
  };
  const onRefreshClick = event => {
    if (disposed || isDisabled(refreshBtn)) return;
    event?.preventDefault?.();
    if (!ensureValidMonthInput()) return;
    void loadSnapshot({ month: state.month, offset: state.offset, preserveScan: true });
  };
  const onPrevMonthClick = event => {
    if (disposed || isDisabled(prevMonthBtn)) return;
    event?.preventDefault?.();
    const prev = shiftMonth(state.month, -1);
    void loadSnapshot({ month: prev, offset: 0, preserveScan: true });
  };
  const onNextMonthClick = event => {
    if (disposed || isDisabled(nextMonthBtn)) return;
    event?.preventDefault?.();
    const next = shiftMonth(state.month, 1);
    void loadSnapshot({ month: next, offset: 0, preserveScan: true });
  };
  const onScanClick = event => {
    if (disposed || isDisabled(scanBtn)) return;
    event?.preventDefault?.();
    void onScan();
  };
  const onToggleAutoClick = event => {
    if (disposed || isDisabled(autoToggleBtn)) return;
    event?.preventDefault?.();
    void onSaveSettings(!state.auto, leadInput.value);
  };
  const onSaveLeadClick = event => {
    if (disposed || isDisabled(leadSaveBtn)) return;
    event?.preventDefault?.();
    void onSaveSettings(state.auto, leadInput.value);
  };
  const onFolderClick = event => {
    if (disposed || isDisabled(folderBtn)) return;
    event?.preventDefault?.();
    void onOpenFolder();
  };
  const onExportClick = event => {
    if (disposed || isDisabled(exportBtn)) return;
    event?.preventDefault?.();
    void onExportCsv();
  };
  const onPrevPageClick = event => {
    if (disposed || isDisabled(prevPageBtn) || state.offset <= 0) return;
    event?.preventDefault?.();
    if (!ensureValidMonthInput()) return;
    void loadSnapshot({ month: state.month, offset: Math.max(0, state.offset - PAGE_SIZE), preserveScan: true });
  };
  const onNextPageClick = event => {
    if (disposed || isDisabled(nextPageBtn) || state.offset + PAGE_SIZE >= state.totalEntries) return;
    event?.preventDefault?.();
    if (!ensureValidMonthInput()) return;
    void loadSnapshot({ month: state.month, offset: state.offset + PAGE_SIZE, preserveScan: true });
  };
  const onRegenIdClick = event => {
    if (disposed || busy || isDisabled(regenIdBtn)) return;
    event?.preventDefault?.();
    syncLocalToday();
    inputId.value = generateEntryId(state.today);
    formErrorEl.textContent = '';
    formErrorEl.hidden = true;
    try { inputId.focus?.({ preventScroll: true }); } catch {}
  };
  const onSubmitClick = event => {
    if (disposed || isDisabled(submitBtn)) return;
    event?.preventDefault?.();
    void onAddSubmit(event);
  };
  const onFormKeyDown = event => {
    if (disposed || event.isComposing || event.key !== 'Enter') return;
    const target = event.target;
    if (target === submitBtn) {
      event.preventDefault?.();
      if (!event.repeat && !isDisabled(submitBtn)) {
        void onAddSubmit(event);
      }
      return;
    }
    if (target === regenIdBtn) {
      event.preventDefault?.();
      if (!event.repeat && !isDisabled(regenIdBtn)) {
        onRegenIdClick(event);
      }
      return;
    }
    const tag = String(target?.tagName || target?.tag || '').toUpperCase();
    if (tag === 'SELECT' || tag === 'BUTTON') return;
    if (tag === 'INPUT') {
      const inputType = String(target?.type || '').toLowerCase();
      if (inputType === 'date' || inputType === 'month') return;
      event.preventDefault?.();
    }
  };

  function getFocusableInDialog() {
    if (typeof dialog.querySelectorAll !== 'function') return [];
    const selector = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return [...dialog.querySelectorAll(selector)].filter(el => {
      if (!el || el.hidden || el.disabled) return false;
      let cur = el;
      while (cur && cur !== dialog) {
        if (cur.hidden) return false;
        cur = cur.parentElement;
      }
      return true;
    });
  }

  function onDialogKeyDown(event) {
    if (disposed || !panelOpen || event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault?.();
      event.stopPropagation?.();
      if (state.confirmVoidId) {
        toggleVoidConfirmRow('', { focusTarget: 'trigger', triggerEntryId: state.confirmVoidId });
        return;
      }
      closePanel({ restoreFocus: true });
      return;
    }
    if (event.key === 'Tab') {
      const items = getFocusableInDialog();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = doc?.activeElement;
      if (event.shiftKey) {
        if (active === first || (active && typeof dialog.contains === 'function' && !dialog.contains(active))) {
          event.preventDefault?.();
          event.stopPropagation?.();
          try { last.focus?.({ preventScroll: true }); } catch {}
        } else {
          event.stopPropagation?.();
        }
      } else if (active === last || (active && typeof dialog.contains === 'function' && !dialog.contains(active))) {
        event.preventDefault?.();
        event.stopPropagation?.();
        try { first.focus?.({ preventScroll: true }); } catch {}
      } else {
        event.stopPropagation?.();
      }
    }
  }

  function onDialogCancel(event) {
    event?.preventDefault?.();
    if (panelOpen) closePanel({ restoreFocus: true });
  }

  function onTypeChange() {
    syncTypeDependentFields();
  }

  function onRefInput() {
    updateRefDuplicateHint();
  }

  function onDateInput() {
    dateTouched = true;
  }

  function onVisibilityOrFocus() {
    if (disposed || !panelOpen || !activeOwner || suspended) return;
    if (doc?.hidden) {
      clearAutoTimer();
      return;
    }
    const dayChanged = syncLocalToday();
    if ((dayChanged || pendingDayRefresh || state.auto) && !busy) {
      void pollLatestSnapshot({ force: dayChanged || pendingDayRefresh });
    } else {
      scheduleAutoRefresh();
    }
  }

  openBtn.addEventListener('click', onOpenClick);
  closeBtn.addEventListener('click', onCloseClick);
  refreshBtn.addEventListener('click', onRefreshClick);
  prevMonthBtn.addEventListener('click', onPrevMonthClick);
  nextMonthBtn.addEventListener('click', onNextMonthClick);
  scanBtn.addEventListener('click', onScanClick);
  autoToggleBtn.addEventListener('click', onToggleAutoClick);
  leadSaveBtn.addEventListener('click', onSaveLeadClick);
  folderBtn.addEventListener('click', onFolderClick);
  exportBtn.addEventListener('click', onExportClick);
  prevPageBtn.addEventListener('click', onPrevPageClick);
  nextPageBtn.addEventListener('click', onNextPageClick);
  regenIdBtn.addEventListener('click', onRegenIdClick);
  submitBtn.addEventListener('click', onSubmitClick);
  form.addEventListener('submit', onAddSubmit);
  form.addEventListener('keydown', onFormKeyDown);
  monthInput.addEventListener('change', onMonthChange);
  selectType.addEventListener('change', onTypeChange);
  inputRef.addEventListener('input', onRefInput);
  inputDate.addEventListener('input', onDateInput);
  inputDate.addEventListener('change', onDateInput);
  dialog.addEventListener('keydown', onDialogKeyDown);
  dialog.addEventListener('cancel', onDialogCancel);
  doc?.addEventListener?.('visibilitychange', onVisibilityOrFocus);
  win?.addEventListener?.('focus', onVisibilityOrFocus);

  monthInput.value = state.month;
  resetFormInputs();

  return {
    show(ownerOrNull) {
      if (disposed) return Promise.resolve();
      const key = ownerKey(ownerOrNull);
      if (!hasApi() || !key) {
        if (!root.hidden || activeOwner || panelOpen) hideAndClear();
        return Promise.resolve();
      }
      if (!root.hidden && activeOwner === key) {
        return Promise.resolve();
      }
      // 새 회원으로 전환하거나 처음 열 때: 이전 회원의 패널, 입력, 타이머, 미완료 응답을 모두 파기한다.
      closeDialogElement();
      wipeStateAndInputs('');
      activeOwner = key;
      suspended = false;
      if (host.firstChild !== root) host.replaceChildren(root);
      root.hidden = false;
      host.hidden = false;
      return Promise.resolve();
    },
    hideAndClear,
    clearForAuthChange,
    open: openPanel,
    close: () => closePanel({ restoreFocus: true }),
    isOpen: () => panelOpen,
    dispose() {
      if (disposed) return;
      disposed = true;
      gen += 1;
      pollGen += 1;
      pendingBusinessRes = null;
      if (busy) setBusy(false);
      businessUi.clear();
      openBtn.removeEventListener('click', onOpenClick);
      closeBtn.removeEventListener('click', onCloseClick);
      refreshBtn.removeEventListener('click', onRefreshClick);
      prevMonthBtn.removeEventListener('click', onPrevMonthClick);
      nextMonthBtn.removeEventListener('click', onNextMonthClick);
      scanBtn.removeEventListener('click', onScanClick);
      autoToggleBtn.removeEventListener('click', onToggleAutoClick);
      leadSaveBtn.removeEventListener('click', onSaveLeadClick);
      folderBtn.removeEventListener('click', onFolderClick);
      exportBtn.removeEventListener('click', onExportClick);
      prevPageBtn.removeEventListener('click', onPrevPageClick);
      nextPageBtn.removeEventListener('click', onNextPageClick);
      regenIdBtn.removeEventListener('click', onRegenIdClick);
      submitBtn.removeEventListener('click', onSubmitClick);
      form.removeEventListener('submit', onAddSubmit);
      form.removeEventListener('keydown', onFormKeyDown);
      monthInput.removeEventListener('change', onMonthChange);
      selectType.removeEventListener('change', onTypeChange);
      inputRef.removeEventListener('input', onRefInput);
      inputDate.removeEventListener('input', onDateInput);
      inputDate.removeEventListener('change', onDateInput);
      dialog.removeEventListener('keydown', onDialogKeyDown);
      dialog.removeEventListener('cancel', onDialogCancel);
      doc?.removeEventListener?.('visibilitychange', onVisibilityOrFocus);
      win?.removeEventListener?.('focus', onVisibilityOrFocus);
      hideAndClear();
    },
  };
}
