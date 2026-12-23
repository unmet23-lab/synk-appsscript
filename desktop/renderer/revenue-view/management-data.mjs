import { SIGNED_DEC_RE } from './domain.mjs';

export const MGMT_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MGMT_DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(\d{2})$/;
export const REPORT_METRICS = Object.freeze([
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
export function getMonthLastDay(ym) {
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
export function shiftYearMonth(ym, deltaMonths) {
  if (typeof ym !== 'string' || !MGMT_MONTH_RE.test(ym)) return '';
  const [y, m] = ym.split('-').map(Number);
  const total = y * 12 + (m - 1) + deltaMonths;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}`;
}
export function nextMonthFromToday(todayStr) {
  if (isValidMgmtIsoDate(todayStr)) {
    return shiftYearMonth(todayStr.trim().slice(0, 7), 1);
  }
  const now = new Date();
  return shiftYearMonth(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`, 1);
}
export function fmtKoMonth(ym) {
  if (typeof ym !== 'string') return '';
  const s = ym.trim();
  if (!MGMT_MONTH_RE.test(s)) return s;
  const [y, m] = s.split('-');
  return `${y}년 ${Number(m)}월`;
}
export function fmtKoDate(iso) {
  if (typeof iso !== 'string') return '';
  const s = iso.trim();
  const m = MGMT_DATE_RE.exec(s);
  if (!m) return s;
  return `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일`;
}
export function isValidForecastMonthDate(dateStr, forecastMonth) {
  if (!isValidMgmtIsoDate(dateStr) || !MGMT_MONTH_RE.test(forecastMonth)) return false;
  return dateStr.trim().slice(0, 7) === forecastMonth;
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

export function normalizeFlowPayload(rawFlow, expectedMonth) {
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

export function normalizeManagementPayload(rawMgmt, expectedMonth, fallbackToday) {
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
