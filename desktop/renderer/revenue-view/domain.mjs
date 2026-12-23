export const ENTRY_TYPES = Object.freeze(['계약', '매출', '입금', '환불', '반환', '감액', '비용']);
export const CURRENCIES = Object.freeze(['KRW', 'USD', 'EUR', 'JPY']);
export const PAGE_SIZE = 50;
export const AUTO_POLL_MS = 30000;

export const CURRENCY_LABEL = Object.freeze({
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

export const TYPE_GUIDE = Object.freeze({
  계약: '계약 금액을 기록합니다. 같은 관리번호에는 계약을 한 건만 등록할 수 있습니다.',
  매출: '확정되거나 청구한 매출을 기록합니다. 같은 관리번호에 한 건만 가능하며 입금기한이 필수입니다.',
  입금: '실제로 받은 돈을 수수료 차감 전 원금으로 기록합니다. 같은 관리번호에 여러 번 등록할 수 있습니다.',
  환불: '매출 취소와 실제 돈 환불이 동시에 확정된 건만 기록합니다. 매출과 받은 돈을 함께 차감합니다.',
  반환: '과입금이나 선금을 돌려준 건을 기록합니다. 매출은 유지하고 받은 돈만 차감합니다.',
  감액: '할인이나 조정으로 청구 금액을 줄인 건을 기록합니다. 받은 돈은 유지하고 매출만 차감합니다.',
  비용: '사업이나 부서 운영에 지출한 비용을 기록합니다.',
});

export const ISSUE_KIND_KO = Object.freeze({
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

export const ERROR_KO = Object.freeze({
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
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const UNSIGNED_DEC_RE = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
export const SIGNED_DEC_RE = /^([+-])?(\d+)(?:\.(\d+))?$/;

let idSeq = 0;

export function ownerKey(v) {
  if (!v) return '';
  if (typeof v === 'object') return String(v.id ?? v.userId ?? v.accountId ?? v.ownerId ?? v.email ?? '').trim();
  return String(v).trim();
}

export function sessionChanged(code) {
  return code === 'AUTH_CHANGED' || code === 'SIGN_IN_REQUIRED';
}

export function localDay(now) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

export function localMonth(now) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
  ].join('-');
}

export function shiftMonth(ym, delta) {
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

export function cleanDecimalInput(raw) {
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

/* 앱이 붙인 거래번호(적는 칸의 기본값과 오늘 목록의 「받았어요」). 사람이 정한 번호가 아니라 목록에서는 보이지 않는다. 자세히에는 그대로 선다 */
export const AUTO_ID = /^(?:R\d{8}-[0-9a-f]{8}|T[0-9a-f]{8}-[0-9a-f]{4}-)/;

export function fmtLastCheck(iso) {
  if (typeof iso !== 'string' || !iso.trim()) return '';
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

export const MONTH_FORMAT_ERROR = '조회 월을 YYYY-MM 형식으로 선택해 주세요.';
const ISSUE_AMOUNT_AFTER_RE = /(?<![0-9A-Za-z.,_₩$€¥-])(-?(?:0|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)(?:\.\d+)?)\s*(KRW|USD|EUR|JPY)(?![A-Za-z0-9_])/g;
const ISSUE_AMOUNT_BEFORE_RE = /(?<![A-Za-z0-9_])(KRW|USD|EUR|JPY)\s+(-?(?:0|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)(?:\.\d+)?)(?![0-9A-Za-z.,_-])/g;

export function formatIssueMoneyText(message) {
  if (typeof message !== 'string' || !message) return '';
  return message
    .replace(ISSUE_AMOUNT_AFTER_RE, (_, num, cur) => formatDecimalMoney(num.replace(/,/g, ''), cur))
    .replace(ISSUE_AMOUNT_BEFORE_RE, (_, cur, num) => formatDecimalMoney(num.replace(/,/g, ''), cur));
}

export function resolveErrorText(res) {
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

export function normalizeSummary(row) {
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

export function hasProvisionalState(state) {
  if (state.scan && state.scan.errors.length > 0) return true;
  return state.totals.some(row => isCurrencyProvisional(state, row));
}

export function isCurrencyProvisional(state, row) {
  if (state.scan && state.scan.errors.length > 0) return true;
  if (isSummaryRowProvisional(row)) return true;
  const cur = row.currency;
  if (state.departments.some(d => d.currency === cur && isSummaryRowProvisional(d))) return true;
  return state.issues.some(
    item => isProvisionalIssue(item) && (item.currency ? item.currency === cur : state.totals.length === 1)
  );
}

export function normalizeEntry(row) {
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

export function normalizeScan(scan) {
  if (!scan || typeof scan !== 'object') return null;
  return {
    added: typeof scan.added === 'number' && Number.isFinite(scan.added) ? scan.added : 0,
    skipped: typeof scan.skipped === 'number' && Number.isFinite(scan.skipped) ? scan.skipped : 0,
    errors: Array.isArray(scan.errors) ? scan.errors.map(x => String(x ?? '')).filter(Boolean) : [],
  };
}
