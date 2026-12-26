export const GIFT_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/formResponse';

export const GIFT_FORM_FIELDS = Object.freeze({
  email: 'emailAddress',
  type: 'entry.1425474537',
  body: 'entry.1372278933',
  consent: 'entry.1000387687',
  fvv: 'fvv',
  pageHistory: 'pageHistory',
});

export const GIFT_FORM_TYPE_VALUE = 'LAB · 한국어 교육';
export const GIFT_FORM_CONSENT_VALUE = '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.';
export const GIFT_FORM_CURRENCIES = Object.freeze(['MNT', 'KRW', 'USD']);
export const GIFT_FORM_MARKER = '[Hangul name gift quote]';
export const GIFT_FORM_INTRO_MN = 'Төлбөртэй хангыль нэрийн постер ба дагаж бичих хуудас бүхий хоёр хуудас PDF-ийн үнэгүй үнийн санал хүсэж байгаа бөгөөд үндсэн хэсэгт нэр, холбоо барих мэдээллээ бичээгүй болно.';

export const ERROR_EMAIL_MN = 'Имэйл хаягаа дахин шалгана уу.';
const ERROR_BUDGET_MN = 'Төсвөө 1 ба түүнээс дээш бүхэл тоогоор оруулна уу.';
const ERROR_DATE_MN = 'Хүлээн авах өдрөө өнөөдөр болон түүнээс хойших өдрүүдээс сонгоно уу.';
const ERROR_CONSENT_MN = 'Үнийн саналын хүсэлт илгээхийн тулд хувийн мэдээлэл цуглуулж ашиглахыг зөвшөөрнө үү.';

function isCalendarDateISO(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    Number.isFinite(check.getTime()) &&
    check.getUTCFullYear() === year &&
    check.getUTCMonth() + 1 === month &&
    check.getUTCDate() === day
  );
}

export function localTodayISO(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeBudget(raw) {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || !Number.isInteger(raw)) {
      return '';
    }
    const text = String(raw);
    return /^[1-9]\d*$/.test(text) ? text : '';
  }
  if (typeof raw !== 'string') {
    return '';
  }
  const cleaned = raw.trim().replace(/[\s,]+/g, '');
  return /^[1-9]\d*$/.test(cleaned) ? cleaned : '';
}

export function formatBudgetPreview(raw, currency) {
  const digits = normalizeBudget(raw);
  const code = typeof currency === 'string' ? currency.trim() : '';
  if (!digits || !GIFT_FORM_CURRENCIES.includes(code)) {
    return '';
  }
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${grouped} ${code}`;
}

export function isValidEmail(raw) {
  if (typeof raw !== 'string') {
    return false;
  }
  const trimmed = raw.trim();
  const match = /^([a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64})@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})$/i.exec(trimmed);
  if (!match || trimmed.length > 254) {
    return false;
  }
  return !/^\.|\.$|\.\./.test(match[1]);
}

export function isValidDate(raw, todayISO = localTodayISO()) {
  if (typeof raw !== 'string') {
    return false;
  }
  const trimmed = raw.trim();
  if (!isCalendarDateISO(trimmed) || !isCalendarDateISO(todayISO)) {
    return false;
  }
  return trimmed >= todayISO;
}

export function validateGiftQuote(input = {}, todayISO = localTodayISO()) {
  const rawEmail = typeof input?.email === 'string' ? input.email.trim() : '';
  const normalizedBudget = normalizeBudget(input?.budget);
  const rawCurrency = typeof input?.currency === 'string' ? input.currency.trim() : '';
  const validCurrency = GIFT_FORM_CURRENCIES.includes(rawCurrency);
  const rawDate = typeof input?.date === 'string' ? input.date.trim() : '';
  const validEmail = isValidEmail(rawEmail);
  const validBudget = Boolean(normalizedBudget) && validCurrency;
  const validDate = isValidDate(rawDate, todayISO);
  const validConsent = input?.consent === true;

  const errors = {
    email: validEmail ? '' : ERROR_EMAIL_MN,
    budget: validBudget ? '' : ERROR_BUDGET_MN,
    date: validDate ? '' : ERROR_DATE_MN,
    consent: validConsent ? '' : ERROR_CONSENT_MN,
  };

  return {
    ok: validEmail && validBudget && validDate && validConsent,
    errors,
    normalized: {
      email: validEmail ? rawEmail : '',
      budget: validBudget ? normalizedBudget : '',
      currency: validCurrency ? rawCurrency : '',
      date: validDate ? rawDate : '',
    },
  };
}

export function buildGiftQuoteBody({ budget, currency, date } = {}) {
  const normalizedBudget = normalizeBudget(budget);
  const code = typeof currency === 'string' ? currency.trim() : '';
  const trimmedDate = typeof date === 'string' ? date.trim() : '';

  if (!normalizedBudget) {
    throw new Error('유효한 예산이 필요합니다.');
  }
  if (!GIFT_FORM_CURRENCIES.includes(code)) {
    throw new Error('지원하지 않는 통화입니다.');
  }
  if (!isCalendarDateISO(trimmedDate)) {
    throw new Error('유효한 날짜가 필요합니다.');
  }

  return [
    GIFT_FORM_MARKER,
    GIFT_FORM_INTRO_MN,
    `Budget (with currency): ${normalizedBudget} ${code}`,
    `Purchase timing: ${trimmedDate}`,
    'Sent from: /korean/name/ in-page',
  ].join('\n');
}

export function buildGiftQuoteParams({ email, budget, currency, date } = {}) {
  if (!isValidEmail(email)) {
    throw new Error('유효한 이메일이 필요합니다.');
  }
  const body = buildGiftQuoteBody({ budget, currency, date });
  const params = new URLSearchParams();
  params.set(GIFT_FORM_FIELDS.email, email.trim());
  params.set(GIFT_FORM_FIELDS.type, GIFT_FORM_TYPE_VALUE);
  params.set(GIFT_FORM_FIELDS.body, body);
  params.set(GIFT_FORM_FIELDS.consent, GIFT_FORM_CONSENT_VALUE);
  params.set(GIFT_FORM_FIELDS.fvv, '1');
  params.set(GIFT_FORM_FIELDS.pageHistory, '0');
  return params;
}
