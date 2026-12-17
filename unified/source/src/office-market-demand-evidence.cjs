'use strict';

const { isDeepStrictEqual } = require('node:util');
const { publicAddress } = require('./bizplan-profile-schema.cjs');

const currencies = new Set(['KRW', 'USD', 'EUR', 'JPY', 'GBP', 'CNY', 'CAD', 'AUD', 'INR', 'MNT', 'VND']);
const counts = new Set(['people', 'households', 'businesses', 'units', 'requests']);
const kinds = new Set(['marketSize', 'growthRate', 'demand', 'exchangeRate']);
const heldReasons = new Set([
  'invalid_kind', 'missing_source', 'missing_year', 'invalid_unit', 'invalid_value',
  'missing_calculation', 'invalid_calculation', 'invalid_operand', 'incompatible_units',
  'incompatible_years', 'incompatible_series', 'incompatible_source', 'invalid_result', 'result_mismatch',
  'scaled_value',
]);
const blockedAccess = new Set(['paywall', 'login', 'unknown']);
const rowKeys = ['status', 'kind', 'access', 'sourceUrl', 'year', 'value', 'unit', 'label', 'reason', 'calculation'];
const maxAmount = Number.MAX_SAFE_INTEGER;
// The series key shared by every year of one population and definition.
const metricKey = id => typeof id === 'string' && id.length > 0 && id.length <= 48 && !/[^a-z0-9_-]/.test(id);

function record(value) {
  return value !== null && typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function publicAccess(raw) {
  if (raw.paywalled === true || raw.paywall === true || raw.httpStatus === 402 || raw.access === 'paywall') return 'paywall';
  if (raw.loginRequired === true || raw.httpStatus === 401 || raw.httpStatus === 403 || raw.access === 'login') return 'login';
  if (raw.access !== 'public' || raw.bodyAvailable === false || raw.httpStatus === 204 || raw.httpStatus === 205) return 'unknown';
  for (const key of ['paywalled', 'paywall', 'loginRequired', 'bodyAvailable']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') return 'unknown';
  }
  if (raw.httpStatus != null && !(Number.isInteger(raw.httpStatus) && raw.httpStatus >= 200 && raw.httpStatus < 300)) return 'unknown';
  return 'public';
}

// A citation is the page a reader opens: a public report or statistics page,
// never the request address an adapter called. It goes into the snapshot, the
// composer prompt and a Word footnote, so it must open for anyone and carry no
// secret. IP ranges follow the business-plan URL check. `.example` (RFC 2606)
// names no real network and stays usable for documented fixtures.
const internalHost = /(?:^|\.)(?:localhost|localdomain|local|lan|home|internal|intranet|corp|private|test|invalid|onion|alt|arpa)$/i;
const hostLabel = /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/;
// Request endpoints rather than reading pages: api.e-stat.go.jp, apis.data.go.kr,
// openapi.naver.com, ecos.bok.or.kr/api/…, kosis.kr/openapi/…, …/rest/3.0/….
// Whole names only, so data.go.kr's human page …/openapi.do stays citable.
const apiHost = /^(?:api|apis|openapi|open-api|graphql)(?:-?v?\d+)?$/;
const apiSegment = /^(?:api|apis|openapi|open-?api|open_api|rest|rest-?api|graphql|gql)(?:[-_]?v?\d+(?:\.\d+)*)?$/i;
const secretWords = new Set(['key', 'keys', 'apikey', 'servicekey', 'token', 'tokens', 'secret', 'secrets',
  'auth', 'authorization', 'password', 'passwd', 'pwd', 'passcode', 'signature', 'sig', 'session', 'sessionid',
  'sessid', 'credential', 'credentials', 'jwt', 'bearer', 'otp', 'cookie']);
const secretSuffix = /(?:key|token|secret|signature|password|passwd|credentials?|sessid|sessionid|auth|(?:app|application|client|consumer)id)$/;
const encoded = /%[\da-f]{2}/i;

function publicHostname(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '');
  const address = publicAddress(host);
  if (address !== null) return address;
  return host.length <= 253 && host.includes('.') && !internalHost.test(host) &&
    host.split('.').every(part => hostLabel.test(part));
}

// Undo percent-encoding layer by layer (KOSIS links carry path=%252F…). Text
// that is still encoded after a few layers hides what it says and fails closed.
function decoded(text) {
  for (let layer = 0; layer < 4 && encoded.test(text); layer++) text = decodeURIComponent(text);
  return encoded.test(text) ? null : text;
}

// serviceKey, api_key, X-Amz-Signature, access_token, PHPSESSID, e-Stat appId:
// split the name into words and also test the joined spelling. A numeric or
// version tail (apiKey2, authkey_v2, token_2) does not change what it holds.
function secretName(name) {
  const text = decoded(name);
  if (text === null) return true;
  const words = text.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z\d]+/)
    .map(word => word.replace(/\d+$/, '')).filter(word => word && !/^(?:v|ver|version|rev)$/.test(word));
  return words.some(word => secretWords.has(word)) || secretSuffix.test(words.join(''));
}

// A long run of letters and digits that keeps switching between the two reads
// as a key (ECOS puts a 20-character key in the path), not as a report slug
// such as StatisticsByTheme2025 or a table code such as DT_1B040A3.
function opaqueToken(text) {
  return text.split(/[^A-Za-z\d+]+/).some(piece => piece.length >= 16 &&
    (piece.match(/[a-z](?=\d)|\d(?=[a-z])/gi) ?? []).length >= 3);
}

// Query and fragment pairs split on both `&` and `;` (?a=1;apiKey=…).
function pairs(text) {
  return text.split(/[&;]/).filter(Boolean).map(pair => {
    const at = pair.indexOf('=');
    return at < 0 ? [pair, ''] : [pair.slice(0, at), pair.slice(at + 1)];
  });
}

// A value may hide a key under an innocent name, or wrap a whole address
// whose own query names a key. A wrapped address must itself be citable.
function secretValue(value) {
  const text = decoded(value);
  if (text === null || opaqueToken(text)) return true;
  if (text.includes('://') && sourceUrl(text) === null) return true;
  return [...text.matchAll(/([^\s=&;?#/]+)=/g)].some(match => secretName(match[1]));
}

function apiEndpoint(url) {
  if (url.hostname.split('.').slice(0, -1).some(label => apiHost.test(label))) return true;
  return url.pathname.split('/').some(segment => {
    const text = decoded(segment.split(';', 1)[0]);
    return text === null || apiSegment.test(text);
  });
}

function carriesSecret(url) {
  const found = [];
  const add = text => found.push(...pairs(text));
  add(url.search.slice(1));
  if (url.hash.includes('=')) add(url.hash.slice(1));
  else found.push(['', url.hash.slice(1)]);
  for (const segment of url.pathname.split('/')) {
    // Matrix parameters such as ;jsessionid= ride in the path itself, and a
    // segment may be a name=value pair of its own.
    const [base, ...matrix] = segment.split(';');
    matrix.forEach(add);
    if (base.includes('=')) add(base);
    else found.push(['', base]);
  }
  return found.some(([name, value]) => secretName(name) || secretValue(name) || secretValue(value));
}

function sourceUrl(value) {
  if (typeof value !== 'string' || value.length > 2048 || !/^https?:\/\/[^/?#]/i.test(value) ||
      /[\s\p{Cc}\p{Cf}\\<>"`]/u.test(value)) return null;
  try {
    const url = new URL(value);
    const authority = value.slice(value.indexOf('//') + 2).split(/[/?#]/, 1)[0];
    if (!url.hostname || authority.includes('@') || url.username || url.password || url.port ||
        !publicHostname(url.hostname) || apiEndpoint(url) || carriesSecret(url) || url.href.length > 2048) return null;
    return url.href;
  } catch {
    return null;
  }
}

function baseYear(value) {
  if (typeof value === 'string' && value.length === 4 && /^[0-9]{4}$/.test(value)) value = Number(value);
  return Number.isInteger(value) && value >= 1900 && value <= 2100 ? value : null;
}

function finiteAmount(value) {
  return Number.isFinite(value) && Math.abs(value) <= maxAmount;
}

// The provider supplies the unit separately. Consume the complete decimal token;
// a numeric prefix or a misplaced thousands separator cannot stand for a value.
function amount(value) {
  if (typeof value === 'number') return finiteAmount(value) ? value || 0 : null;
  if (typeof value !== 'string' || !value.length || value.length > 48) return null;
  const firstDigit = value[0] === '-' ? 1 : 0;
  if (value[firstDigit] === '0' && value.length > firstDigit + 1 && value[firstDigit + 1] !== '.') return null;
  let digits = 0, group = 0, commas = false, decimal = false;
  for (let at = firstDigit; at < value.length; at++) {
    const c = value.charCodeAt(at);
    if (c >= 48 && c <= 57) {
      digits++;
      group++;
    } else if (c === 44 && !decimal && group >= 1 && group <= 3 && (!commas || group === 3)) {
      commas = true;
      group = 0;
    } else if (c === 46 && !decimal && group > 0 && (!commas || group === 3)) {
      decimal = true;
      group = 0;
    } else return null;
  }
  if (!digits || !group || (!decimal && commas && group !== 3)) return null;
  const clean = value.replaceAll(',', '');
  const parsed = Number(clean);
  // A long fraction can round to a different quoted number in binary64.
  if (decimal && /[1-9]/.test(clean.slice(clean.indexOf('.') + 1)) &&
      clean.replace(/[-.]/g, '').replace(/^0+/, '').replace(/0+$/, '').length > 15) return null;
  return finiteAmount(parsed) ? parsed || 0 : null;
}

function compatible(kind, unit) {
  if (kind === 'marketSize') return currencies.has(unit);
  if (kind === 'growthRate') return unit === '%';
  if (kind === 'exchangeRate') return currencyPair(unit) !== null;
  return kind === 'demand' && counts.has(unit);
}

function currencyPair(unit) {
  if (typeof unit !== 'string' || unit.length !== 7 || unit[3] !== '/') return null;
  const to = unit.slice(0, 3), from = unit.slice(4);
  return currencies.has(to) && currencies.has(from) && to !== from ? { to, from } : null;
}

function inRange(kind, value) {
  return finiteAmount(value) && (kind === 'exchangeRate' ? value > 0 : value >= (kind === 'growthRate' ? -100 : 0));
}

// Recover the JSON decimal spelling, including scientific notation used by
// Number#toString. All callers already bounded the amount to a finite number.
function decimalParts(value) {
  const [mantissa, exponent = '0'] = String(value).split('e');
  const [integer, fraction = ''] = mantissa.split('.');
  return { digits: BigInt(integer + fraction), exponent: Number(exponent) - fraction.length };
}

function sumParts(values) {
  const parts = values.map(decimalParts);
  const exponent = Math.min(...parts.map(p => p.exponent));
  const digits = parts.reduce((sum, p) => sum + p.digits * 10n ** BigInt(p.exponent - exponent), 0n);
  return { digits, exponent };
}

// Exact rational arithmetic until the one rounding step. Safe integers retain
// every digit. Fractional results use 15 significant decimal digits, with ties
// rounded away from zero. Out-of-range and nonzero underflows have no result.
function decimalResult(digits, exponent, divisor = 1n) {
  if (digits === 0n) return 0;
  const sign = digits < 0n ? -1n : 1n;
  let numerator = digits * sign, denominator = divisor;
  if (exponent >= 0) numerator *= 10n ** BigInt(exponent);
  else denominator *= 10n ** BigInt(-exponent);
  if (numerator > BigInt(maxAmount) * denominator) return null;
  if (numerator % denominator === 0n) return Number(sign * (numerator / denominator));

  let order = numerator.toString().length - denominator.toString().length;
  const belowPower = order >= 0 ? numerator < denominator * 10n ** BigInt(order) :
    numerator * 10n ** BigInt(-order) < denominator;
  if (belowPower) order--;
  const places = 14 - order;
  if (places >= 0) numerator *= 10n ** BigInt(places);
  else denominator *= 10n ** BigInt(-places);
  const rounded = (numerator * 2n + denominator) / (denominator * 2n);
  const value = Number(String(sign * rounded) + 'e' + String(-places));
  return finiteAmount(value) && value !== 0 ? value : null;
}

function decimalDifference(now, before) {
  if (!finiteAmount(now) || !finiteAmount(before)) return null;
  const { digits, exponent } = sumParts([now, -before]);
  return decimalResult(digits, exponent);
}

// Quantize the stored decimal directly. The binary approximation used by
// Math.round(value * 10 ** places) can turn a decimal tie into a smaller value.
function roundForCitation(value, decimals) {
  if (!finiteAmount(value) || !Number.isInteger(decimals) || decimals < 0 || decimals > 12) return null;
  const { digits, exponent } = decimalParts(value);
  const discarded = -exponent - decimals;
  if (discarded <= 0) return value || 0;
  const sign = digits < 0n ? -1n : 1n;
  const divisor = 10n ** BigInt(discarded);
  const magnitude = (2n * digits * sign + divisor) / (2n * divisor);
  const rounded = Number(String(sign * magnitude) + 'e' + String(-decimals));
  return finiteAmount(rounded) ? rounded : null;
}

function held(base, reason) {
  return { ...base, status: 'held', reason };
}

function unverified(base, access, operand = false) {
  return { ...base, status: 'unverified', reason: (operand ? 'operand_' : '') + access };
}

function accepted(base, value, unit, calculation = null) {
  return { ...base, status: 'accepted', value, unit, calculation, label: calculation ? '추정' : '원문' };
}

function calculate(base, raw) {
  const calc = raw.calculation;
  if (!record(calc)) return held(base, 'invalid_calculation');
  const { operation, operands: inputs } = calc;
  if (!['sum', 'growth', 'convert'].includes(operation) || !Array.isArray(inputs) ||
      inputs.length < 2 || inputs.length > (operation === 'sum' ? 16 : 2)) return held(base, 'invalid_calculation');

  // Never read a value from a restricted operand, even to report a bad number.
  for (const input of inputs) {
    if (!record(input)) return held(base, 'invalid_operand');
    const access = publicAccess(input);
    if (access !== 'public') return unverified(base, access, true);
  }
  const operands = [];
  for (const input of inputs) {
    const operand = { access: 'public', sourceUrl: sourceUrl(input.sourceUrl), year: baseYear(input.year),
      value: amount(input.value), unit: input.unit };
    if (operand.sourceUrl === null || operand.year === null || operand.value === null ||
        typeof operand.unit !== 'string' || operand.unit.length > 12 || input.calculation != null ||
        input.label === '추정' || input.estimated === true) return held(base, 'invalid_operand');
    if (input.scale !== undefined && input.scale !== 1) return held(base, 'scaled_value');
    if (operation === 'growth') {
      // Both ends of a period name their series so the rate cannot join two populations.
      if (input.metricId != null && !metricKey(input.metricId)) return held(base, 'invalid_operand');
      operand.metricId = input.metricId ?? null;
    }
    operands.push(operand);
  }
  if (!operands.some(o => o.year === base.year && o.sourceUrl === base.sourceUrl)) return held(base, 'incompatible_source');

  const [a, b] = operands;
  let value, unit, formula;
  const term = o => o.value + ' ' + o.unit;
  if (operation === 'growth') {
    if (base.kind !== 'growthRate' || a.unit !== b.unit || !(currencies.has(a.unit) || counts.has(a.unit))) {
      return held(base, 'incompatible_units');
    }
    if (a.metricId === null || a.metricId !== b.metricId) return held(base, 'incompatible_series');
    if (a.year >= b.year || b.year !== base.year) return held(base, 'incompatible_years');
    if (a.value <= 0 || b.value < 0) return held(base, 'invalid_operand');
    const difference = sumParts([b.value, -a.value]);
    const earlier = decimalParts(a.value);
    value = decimalResult(difference.digits, difference.exponent - earlier.exponent + 2, earlier.digits);
    unit = '%';
    formula = '(' + term(b) + ' − ' + term(a) + ') / ' + term(a) + ' × 100';
  } else {
    if (operands.some(o => o.year !== base.year)) return held(base, 'incompatible_years');
    if (operation === 'convert') {
      const pair = currencyPair(b.unit);
      if (base.kind !== 'marketSize' || !pair || pair.from !== a.unit) return held(base, 'incompatible_units');
      if (a.value < 0 || b.value <= 0) return held(base, 'invalid_operand');
      const principal = decimalParts(a.value), rate = decimalParts(b.value);
      value = decimalResult(principal.digits * rate.digits, principal.exponent + rate.exponent);
      unit = pair.to;
      formula = term(a) + ' × ' + term(b);
    } else {
      if (!['marketSize', 'demand'].includes(base.kind) || operands.some(o => o.unit !== a.unit || !compatible(base.kind, o.unit))) {
        return held(base, 'incompatible_units');
      }
      if (operands.some(o => o.value < 0)) return held(base, 'invalid_operand');
      const total = sumParts(operands.map(o => o.value));
      value = decimalResult(total.digits, total.exponent);
      unit = a.unit;
      formula = operands.map(term).join(' + ');
    }
  }
  if (!inRange(base.kind, value)) return held(base, 'invalid_result');
  if ((raw.unit != null && raw.unit !== unit) || (raw.value != null && amount(raw.value) !== value)) {
    return held(base, 'result_mismatch');
  }
  return accepted(base, value, unit, { operation, operands, formula: formula + ' = ' + value + ' ' + unit });
}

function normalizeEvidence(input) {
  const raw = record(input) ? input : {};
  const base = { status: 'held', kind: kinds.has(raw.kind) ? raw.kind : null, access: publicAccess(raw),
    sourceUrl: sourceUrl(raw.sourceUrl), year: baseYear(raw.year), value: null, unit: null,
    label: null, reason: null, calculation: null };
  if (base.access !== 'public') return unverified(base, base.access);
  if (!base.kind) return held(base, 'invalid_kind');
  if (!base.sourceUrl) return held(base, 'missing_source');
  if (!base.year) return held(base, 'missing_year');
  if (raw.scale !== undefined && raw.scale !== 1) return held(base, 'scaled_value');
  if (raw.calculation != null) return calculate(base, raw);
  if (raw.label === '추정' || raw.estimated === true) return held(base, 'missing_calculation');
  if (!compatible(base.kind, raw.unit)) return held(base, 'invalid_unit');
  const value = amount(raw.value);
  return value === null || !inRange(base.kind, value) ? held(base, 'invalid_value') : accepted(base, value, raw.unit);
}

// Storage rechecks the computed result, operands, and human-readable formula.
// Held rows intentionally keep no candidate value, snippet, or arbitrary fields.
function isEvidenceRow(row) {
  if (!record(row) || !rowKeys.every(k => Object.hasOwn(row, k)) || Object.keys(row).length !== rowKeys.length) return false;
  if (row.status === 'accepted') return isDeepStrictEqual(normalizeEvidence(row), row);
  if ((row.kind !== null && !kinds.has(row.kind)) || sourceUrl(row.sourceUrl) !== row.sourceUrl ||
      baseYear(row.year) !== row.year || row.value !== null || row.unit !== null ||
      row.label !== null || row.calculation !== null) return false;
  if (row.status === 'held') {
    if (row.access !== 'public' || !heldReasons.has(row.reason)) return false;
    if (row.kind === null) return row.reason === 'invalid_kind';
    if (row.sourceUrl === null) return row.reason === 'missing_source';
    if (row.year === null) return row.reason === 'missing_year';
    return !['invalid_kind', 'missing_source', 'missing_year'].includes(row.reason);
  }
  if (row.status !== 'unverified') return false;
  if (row.access === 'public') return row.kind !== null && row.sourceUrl !== null && row.year !== null &&
    ['operand_paywall', 'operand_login', 'operand_unknown'].includes(row.reason);
  return blockedAccess.has(row.access) && row.reason === row.access;
}

module.exports = { normalizeEvidence, isEvidenceRow, decimalDifference, publicAccess, roundForCitation };
