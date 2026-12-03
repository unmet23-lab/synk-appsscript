'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeEvidence, isEvidenceRow, decimalDifference, roundForCitation } = require('../src/office-market-demand-evidence.cjs');

// All addresses and measurements are fixtures. No network or credentials.
const report = 'https://statistics.example/market';
const annex = 'https://statistics.example/annex';
const rate = 'https://exchange.example/annual';
const fact = { kind: 'marketSize', access: 'public', sourceUrl: report, year: 2025, value: 125, unit: 'USD' };
const primary = { access: 'public', sourceUrl: report, year: 2025, value: 100, unit: 'USD' };
const second = { ...primary, sourceUrl: annex, value: 25 };
const conversion = { ...primary, sourceUrl: rate, unit: 'KRW/USD', value: 1300 };
const before = { ...primary, sourceUrl: annex, year: 2024, value: 80 };
// Both ends of a period growth name the same series.
const series = { metricId: 'online-edu' };
const earlier = { ...before, ...series };
const later = { ...primary, ...series };

function equation(operation, operands, overrides = {}) {
  return { kind: 'marketSize', access: 'public', sourceUrl: report, year: 2025,
    calculation: { operation, operands }, ...overrides };
}

function rejected(input, status, reason) {
  const row = normalizeEvidence(input);
  assert.equal(row.status, status);
  assert.equal(row.reason, reason);
  assert.equal(row.value, null);
  assert.equal(row.unit, null);
  assert.equal(row.calculation, null);
  assert.equal(row.label, null);
  assert.ok(isEvidenceRow(row));
}

test('publicly read market size preserves canonical citation and reference year', () => {
  const row = normalizeEvidence({ ...fact, sourceUrl: 'HTTPS://STATISTICS.EXAMPLE/market', year: '2025' });
  assert.deepEqual(row, { ...fact, status: 'accepted', label: '원문', reason: null, calculation: null });
  assert.ok(isEvidenceRow(JSON.parse(JSON.stringify(row))));
});

test('strict decimal scanner accepts grouped thousands and a fraction', () => {
  const row = normalizeEvidence({ ...fact, value: '1,234,567.89' });
  assert.equal(row.value, 1234567.89);
});

test('decimal point and zeros in later thousands groups retain their meaning', () => {
  assert.equal(normalizeEvidence({ ...fact, value: '0.125' }).value, 0.125);
  assert.equal(normalizeEvidence({ ...fact, value: '1,005,001' }).value, 1005001);
});

test('zero demand is a cited observation', () => {
  const row = normalizeEvidence({ ...fact, kind: 'demand', unit: 'households', value: 0 });
  assert.equal(row.status, 'accepted');
  assert.equal(row.value, 0);
});

test('safe integer precision survives a source formatting trailing .00', () => {
  const row = normalizeEvidence({ ...fact, value: '9,007,199,254,740,991.00' });
  assert.equal(row.value, Number.MAX_SAFE_INTEGER);
});

test('directly reported negative growth retains its percentage sign in the unit', () => {
  const row = normalizeEvidence({ ...fact, kind: 'growthRate', unit: '%', value: '-12.50' });
  assert.deepEqual([row.value, row.unit, row.label], [-12.5, '%', '원문']);
});

for (const [name, fields, reason] of [
  ['missing source', { sourceUrl: undefined }, 'missing_source'],
  ['relative citation', { sourceUrl: '/market/report' }, 'missing_source'],
  ['empty URL authority', { sourceUrl: 'https:///market/report' }, 'missing_source'],
  ['file URL', { sourceUrl: 'file:///D:/plan.pdf' }, 'missing_source'],
  ['script URL', { sourceUrl: 'javascript:alert(0)' }, 'missing_source'],
  ['URL with credentials', { sourceUrl: 'https://name:key@statistics.example' }, 'missing_source'],
  ['URL with a control inside the scheme', { sourceUrl: 'https:\n//statistics.example' }, 'missing_source'],
  ['missing reference year', { year: null }, 'missing_year'],
  ['year range in place of one year', { year: '2023–2025' }, 'missing_year'],
  ['two-digit year', { year: '25' }, 'missing_year'],
  ['fractional year', { year: 2025.5 }, 'missing_year'],
  ['unknown measure type', { kind: 'market-growth-ish' }, 'invalid_kind'],
  ['currency with a scale suffix', { unit: 'USD million' }, 'invalid_unit'],
  ['currency with embedded full-width spoof', { unit: 'ＵSD' }, 'invalid_unit'],
  ['mixed currencies in one unit', { unit: 'USD/KRW' }, 'invalid_unit'],
  ['growth stated as people', { kind: 'growthRate', unit: 'people' }, 'invalid_unit'],
  ['percentage points in place of percent', { kind: 'growthRate', unit: 'pp' }, 'invalid_unit'],
  ['money supplied as a count', { kind: 'demand' }, 'invalid_unit'],
  ['negative market size', { value: -1 }, 'invalid_value'],
  ['boolean amount', { value: false }, 'invalid_value'],
  ['array amount', { value: [100] }, 'invalid_value'],
  ['infinity', { value: Infinity }, 'invalid_value'],
  ['NaN', { value: NaN }, 'invalid_value'],
  ['rounded unsafe integer', { value: '9007199254740993' }, 'invalid_value'],
  ['fraction too precise to quote', { value: '0.123456789123456789' }, 'invalid_value'],
  ['partial thousands group', { value: '12,34' }, 'invalid_value'],
  ['ambiguous decimal comma after zero', { value: '0,125' }, 'invalid_value'],
  ['noncanonical leading zero in a whole number', { value: '0123' }, 'invalid_value'],
  ['redundant leading zero before a decimal point', { kind: 'growthRate', unit: '%', value: '-00.5' }, 'invalid_value'],
  ['leading zero before a thousands group', { value: '01,234' }, 'invalid_value'],
  ['negative ambiguous decimal comma', { kind: 'growthRate', unit: '%', value: '-0,025' }, 'invalid_value'],
  ['leading zeros in a negative first group', { kind: 'growthRate', unit: '%', value: '-001,000.5' }, 'invalid_value'],
  ['excess thousands group', { value: '1234,000' }, 'invalid_value'],
  ['last thousands group before fraction', { value: '1,23.50' }, 'invalid_value'],
  ['comma in a fraction', { value: '1.5,000' }, 'invalid_value'],
  ['ambiguous numeric range', { value: '100–250' }, 'invalid_value'],
  ['inline suffix on the number', { value: '125억' }, 'invalid_value'],
  ['exponent notation as provider text', { value: '1e3' }, 'invalid_value'],
  ['request to label an undocumented estimate', { label: '추정' }, 'missing_calculation'],
  ['estimated flag without operands', { estimated: true }, 'missing_calculation'],
  ['scale in thousands on a standalone value', { scale: 1000 }, 'scaled_value'],
  ['locale string scale', { scale: '1' }, 'scaled_value'],
  ['null scale', { scale: null }, 'scaled_value'],
]) {
  test('holds ' + name, () => rejected({ ...fact, ...fields }, 'held', reason));
}

test('unit scale 1 is explicit and canonical', () => {
  assert.deepEqual(normalizeEvidence({ ...fact, scale: 1 }), normalizeEvidence(fact));
});

test('scale checks follow access and citation metadata checks', () => {
  rejected({ ...fact, scale: 1000, access: 'paywall' }, 'unverified', 'paywall');
  rejected({ ...fact, scale: 1000, sourceUrl: null }, 'held', 'missing_source');
  rejected({ ...fact, scale: 1000, year: null }, 'held', 'missing_year');
});

test('an independently supplied scaled operand cannot pass as an unscaled base', () => {
  rejected(equation('sum', [primary, { ...second, scale: 1000000 }]), 'held', 'scaled_value');
});

test('document rounding resolves positive and negative decimal ties away from zero', () => {
  assert.equal(roundForCitation(1.005, 2), 1.01);
  assert.equal(roundForCitation(-1.005, 2), -1.01);
  assert.equal(roundForCitation(2.5, 0), 3);
  assert.equal(roundForCitation(-2.5, 0), -3);
  assert.equal(roundForCitation(-0.0049, 2), 0);
});

test('document rounding supports scientific notation and both precision endpoints', () => {
  assert.equal(roundForCitation(5e-13, 12), 1e-12);
  assert.equal(roundForCitation(-4.99e-13, 12), 0);
  assert.equal(roundForCitation(Number.MAX_SAFE_INTEGER, 12), Number.MAX_SAFE_INTEGER);
  assert.equal(roundForCitation(0.125, 12), 0.125);
});

test('document rounding rejects values and display places outside the supported ranges', () => {
  for (const invalid of [-1, 13, 1.5, '2', null, undefined]) assert.equal(roundForCitation(1.25, invalid), null);
  for (const invalid of [NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1.25']) assert.equal(roundForCitation(invalid, 2), null);
});

for (const [name, fields, reason] of [
  ['paywall', { access: 'paywall' }, 'paywall'],
  ['login', { access: 'login' }, 'login'],
  ['no access decision', { access: undefined }, 'unknown'],
  ['unsupported access decision', { access: 'probably public' }, 'unknown'],
  ['paywalled flag on a public candidate', { paywalled: true }, 'paywall'],
  ['invalid paywall flag on a public candidate', { paywalled: 'true' }, 'unknown'],
  ['login flag on a public candidate', { loginRequired: true }, 'login'],
  ['payment-required response', { httpStatus: 402 }, 'paywall'],
  ['forbidden response', { httpStatus: 403 }, 'login'],
  ['unauthorized response', { httpStatus: 401 }, 'login'],
  ['redirect without a final body', { httpStatus: 302 }, 'unknown'],
  ['no-content success without a report', { httpStatus: 204 }, 'unknown'],
  ['unavailable response body', { bodyAvailable: false }, 'unknown'],
]) {
  test(name + ' disposes of the candidate number', () => {
    const candidate = { ...fact, ...fields, rawSnippet: 'undisclosed 12345678' };
    Object.defineProperty(candidate, 'value', { get() { throw new Error('restricted number read'); } });
    rejected(candidate, 'unverified', reason);
    assert.ok(!JSON.stringify(normalizeEvidence(candidate)).includes('undisclosed'));
  });
}

test('sum stores a replayable formula with provenance for each amount', () => {
  const row = normalizeEvidence(equation('sum', [primary, second]));
  assert.deepEqual([row.status, row.value, row.label], ['accepted', 125, '추정']);
  assert.deepEqual(row.calculation.operands, [primary, second]);
  assert.equal(row.calculation.formula, '100 USD + 25 USD = 125 USD');
  assert.ok(isEvidenceRow(JSON.parse(JSON.stringify(row))));
});

test('period growth uses earlier observation as denominator', () => {
  const row = normalizeEvidence(equation('growth', [earlier, later], { kind: 'growthRate' }));
  assert.deepEqual([row.value, row.unit, row.label], [25, '%', '추정']);
  assert.deepEqual(row.calculation.operands.map(o => o.metricId), ['online-edu', 'online-edu']);
  assert.match(row.calculation.formula, /× 100 = 25 %$/);
  assert.ok(isEvidenceRow(row));
});

test('calculated decimal sum and decimal provider result agree', () => {
  const row = normalizeEvidence(equation('sum', [{ ...primary, value: '0.1' }, { ...second, value: '0.2' }], { value: '0.3' }));
  assert.equal(row.value, 0.3);
  assert.equal(row.calculation.formula, '0.1 USD + 0.2 USD = 0.3 USD');
  assert.ok(isEvidenceRow(row));
});

test('a period change between close decimals uses the original decimal digits', () => {
  assert.equal(decimalDifference(0.30000001, 0.3), 0.00000001);
  assert.equal(decimalDifference(0.3, 0.30000001), -0.00000001);
});

test('difference keeps the last digit in a large safe integer', () => {
  assert.equal(decimalDifference(Number.MAX_SAFE_INTEGER, 2), 9007199254740989);
});

test('out-of-range differences with two otherwise valid numbers are withheld', () => {
  assert.equal(decimalDifference(Number.MAX_SAFE_INTEGER, -1), null);
  assert.equal(decimalDifference(Number.MAX_SAFE_INTEGER, -0.1), null);
  assert.equal(decimalDifference(NaN, 0), null);
});

test('exact half-way decimal rounds away from zero at 15 significant digits', () => {
  assert.equal(decimalDifference(1.234567890123455, 0), 1.23456789012346);
  assert.equal(decimalDifference(-1.234567890123455, 0), -1.23456789012346);
});

test('a repeating growth ratio is rounded once to 15 significant digits', () => {
  const row = normalizeEvidence(equation('growth', [{ ...earlier, value: 3 }, { ...later, value: 4 }], { kind: 'growthRate' }));
  assert.equal(row.value, 33.3333333333333);
  assert.ok(isEvidenceRow(row));
});

test('currency conversion records the direction and separate exchange source', () => {
  const row = normalizeEvidence(equation('convert', [primary, conversion]));
  assert.deepEqual([row.value, row.unit, row.label], [130000, 'KRW', '추정']);
  assert.equal(row.calculation.operands[1].sourceUrl, rate);
  assert.equal(row.calculation.formula, '100 USD × 1300 KRW/USD = 130000 KRW');
  assert.ok(isEvidenceRow(row));
});

test('a directly reported positive rate identifies its currency pair', () => {
  const row = normalizeEvidence({ ...conversion, kind: 'exchangeRate' });
  assert.deepEqual([row.status, row.unit, row.label], ['accepted', 'KRW/USD', '원문']);
  assert.ok(isEvidenceRow(row));
});

test('a zero exchange rate cannot be used as an observation', () => {
  rejected({ ...conversion, kind: 'exchangeRate', value: 0 }, 'held', 'invalid_value');
});

test('a rate pairing the same currency is ambiguous', () => {
  rejected({ ...conversion, kind: 'exchangeRate', unit: 'KRW/KRW' }, 'held', 'invalid_unit');
});

for (const [name, input, reason] of [
  ['mixing two different currencies in a sum', equation('sum', [primary, { ...second, unit: 'KRW' }]), 'incompatible_units'],
  ['mixing households and people', equation('sum', [{ ...primary, unit: 'people' }, { ...second, unit: 'households' }], { kind: 'demand' }), 'incompatible_units'],
  ['summing different years', equation('sum', [primary, before]), 'incompatible_years'],
  ['summing rates', equation('sum', [{ ...primary, unit: '%' }, { ...second, unit: '%' }], { kind: 'growthRate' }), 'incompatible_units'],
  ['growth with zero base', equation('growth', [{ ...earlier, value: 0 }, later], { kind: 'growthRate' }), 'invalid_operand'],
  ['growth years out of order', equation('growth', [later, earlier], { kind: 'growthRate' }), 'incompatible_years'],
  ['growth joining two different series', equation('growth', [{ ...earlier, metricId: 'online-edu', value: 100 },
    { ...later, metricId: 'all-edu', value: 1000 }], { kind: 'growthRate' }), 'incompatible_series'],
  ['growth whose earlier end names no series', equation('growth', [before, later], { kind: 'growthRate' }), 'incompatible_series'],
  ['growth with no series on either end', equation('growth', [before, primary], { kind: 'growthRate' }), 'incompatible_series'],
  ['growth with a malformed series key', equation('growth', [{ ...earlier, metricId: 'Online Edu' }, later], { kind: 'growthRate' }), 'invalid_operand'],
  ['sourced operands with unrelated result citation', equation('sum', [primary, second], { sourceUrl: rate }), 'incompatible_source'],
  ['exchange rate missing its source', equation('convert', [primary, { ...conversion, sourceUrl: null }]), 'invalid_operand'],
  ['exchange rate missing its year', equation('convert', [primary, { ...conversion, year: null }]), 'invalid_operand'],
  ['inverted exchange pair', equation('convert', [primary, { ...conversion, unit: 'USD/KRW' }]), 'incompatible_units'],
  ['exchange unit with extra denominator', equation('convert', [primary, { ...conversion, unit: 'KRW/USD/' }]), 'incompatible_units'],
  ['negative exchange rate', equation('convert', [primary, { ...conversion, value: -1 }]), 'invalid_operand'],
  ['exchange rate from another year', equation('convert', [primary, { ...conversion, year: 2023 }]), 'incompatible_years'],
  ['unsupported calculation expression', equation('eval', [primary, second]), 'invalid_calculation'],
  ['calculation without inputs', equation('sum', []), 'invalid_calculation'],
  ['unverified nested estimate as an operand', equation('sum', [primary, { ...second, estimated: true }]), 'invalid_operand'],
  ['overflowed conversion', equation('convert', [{ ...primary, value: Number.MAX_SAFE_INTEGER }, conversion]), 'invalid_result'],
  ['positive conversion underflowed to zero', equation('convert', [{ ...primary, value: 1e-300 }, { ...conversion, value: 1e-300 }]), 'invalid_result'],
  ['declared amount that differs from calculation', equation('sum', [primary, second], { value: 999 }), 'result_mismatch'],
  ['declared unit that differs from calculation', equation('sum', [primary, second], { unit: 'CNY' }), 'result_mismatch'],
]) {
  test('holds ' + name, () => rejected(input, 'held', reason));
}

test('a gated currency operand marks the entire result unverified', () => {
  const hiddenRate = { ...conversion, access: 'paywall' };
  Object.defineProperty(hiddenRate, 'value', { get() { throw new Error('private rate read'); } });
  rejected(equation('convert', [primary, hiddenRate]), 'unverified', 'operand_paywall');
});

test('a normalized held operand cannot turn null into zero', () => {
  const heldOperand = normalizeEvidence({ ...fact, unit: 'USD or KRW' });
  const acceptedOperand = normalizeEvidence({ ...fact, sourceUrl: annex });
  rejected(equation('sum', [heldOperand, acceptedOperand]), 'held', 'invalid_operand');
});

test('the representative access state survives derivation from normalized inputs', () => {
  const hidden = normalizeEvidence({ ...fact, access: 'paywall' });
  const open = normalizeEvidence({ ...fact, sourceUrl: annex });
  rejected(equation('sum', [hidden, open], { access: hidden.access }), 'unverified', 'paywall');
  rejected(equation('sum', [open, hidden], { sourceUrl: open.sourceUrl }), 'unverified', 'operand_paywall');
});

test('a representative held for absent URL retains that reason in a derived result', () => {
  const noSource = normalizeEvidence({ ...fact, sourceUrl: null });
  const open = normalizeEvidence({ ...fact, sourceUrl: annex });
  rejected(equation('sum', [noSource, open], { sourceUrl: noSource.sourceUrl }), 'held', 'missing_source');
});

test('stored arithmetic is recomputed and a modified formula is rejected', () => {
  const row = normalizeEvidence(equation('convert', [primary, conversion]));
  assert.equal(isEvidenceRow({ ...row, value: 9999 }), false);
  assert.equal(isEvidenceRow({ ...row, calculation: { ...row.calculation, formula: 'estimate 9999' } }), false);
  assert.equal(isEvidenceRow({ ...row, label: '원문' }), false);
});

test('stored observations with extra hidden numbers or a missing field are invalid', () => {
  const row = normalizeEvidence({ ...fact, access: 'login' });
  assert.equal(isEvidenceRow({ ...row, value: 22 }), false);
  assert.equal(isEvidenceRow({ ...row, snippet: '22 USD' }), false);
  const { year: _year, ...incomplete } = row;
  assert.equal(isEvidenceRow(incomplete), false);
});

test('a stored held reason must agree with its available citation metadata', () => {
  const noSource = normalizeEvidence({ ...fact, sourceUrl: null });
  assert.equal(isEvidenceRow({ ...noSource, reason: 'invalid_unit' }), false);
  assert.equal(isEvidenceRow({ ...noSource, sourceUrl: report }), false);
});

test('oversized hostile decimal input is rejected before scanning', () => {
  rejected({ ...fact, value: '1,'.repeat(2_000_000) + '!' }, 'held', 'invalid_value');
});

// 검수 P1-2: 국내외 통계 API는 키를 쿼리, 조각, 경로 매개변수에 붙인다. 요청 주소가
// 출처로 오면 스냅샷, 작성기 프롬프트, Word 각주로 비밀이 나가므로 출처로 받지 않는다.
// 이름 검사만 시험하도록 키는 그 자체로는 인용할 수 있는 보고서 주소에 붙인다.
const page = 'https://portal.example.org/report';
const pdf = 'https://cdn.example.org/report.pdf';

test('the report pages used for credential cases are citable on their own', () => {
  for (const url of [page, pdf]) assert.equal(normalizeEvidence({ ...fact, sourceUrl: url }).status, 'accepted', url);
});

for (const url of [
  page + '?apiKey=SECRET123',
  page + '?api_key=SECRET123',
  page + '?serviceKey=SECRET123&pageNo=1',
  page + '?ServiceKey=SECRET123',
  page + '?SERVICEKEY=SECRET123',
  page + '?method=getList&apiKey=SECRET123',
  page + '?key=SECRET123',
  page + '?access_token=SECRET123',
  page + '?token=SECRET123',
  page + '?auth=SECRET123',
  page + '?client_secret=SECRET123',
  page + '?secret=SECRET123',
  // 일본 e-Stat은 키를 appId에 싣는다. 같은 무리의 app_id, appkey, client_id도 막는다.
  page + '?appId=SECRET123&statsDataId=0003410379',
  page + '?app_id=SECRET123',
  page + '?appkey=SECRET123',
  page + '?client_id=SECRET123',
  // 숫자나 판 꼬리가 붙어도 같은 키다.
  page + '?apiKey2=SECRET123',
  page + '?authkey_v2=SECRET123',
  page + '?key1=SECRET123',
  page + '?token_2=SECRET123',
  page + '?API_KEY_V2=SECRET123',
  // 쿼리를 `;`로 나눠도 같은 쿼리다.
  page + '?a=1;apiKey=SECRET123',
  pdf + '?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=SECRET123',
  pdf + '?x-amz-signature=SECRET123',
  pdf + '?Expires=1&Signature=SECRET123',
  pdf + '?sig=SECRET123',
  page + '?session=SECRET123',
  page + '?PHPSESSID=SECRET123',
  page + '?password=SECRET123',
  page + '?api%4Bey=SECRET123',
  page + '?api%254Bey=SECRET123',
  page + '#access_token=SECRET123',
  page + ';jsessionid=SECRET123',
]) {
  test('holds a citation whose address carries a credential: ' + url.slice(page.length), () => {
    rejected({ ...fact, sourceUrl: url }, 'held', 'missing_source');
    assert.ok(!JSON.stringify(normalizeEvidence({ ...fact, sourceUrl: url })).includes('SECRET123'));
  });
}

// 검수 2차 P1: 출처는 사람이 여는 공개 원문 페이지 주소다. 어댑터가 부른 API 요청
// 끝점은 이름 없이 경로에 키를 싣기도 하므로(한국은행 ECOS) 모양만으로 받지 않는다.
const ecosKey = 'ABCD1234EFGH5678IJKL';
for (const url of [
  'https://ecos.bok.or.kr/api/StatisticSearch/' + ecosKey + '/json/kr/1/10/731Y001/A/2025/2025/0000001',
  'https://api.e-stat.go.jp/rest/3.0/app/json/getStatsData?statsDataId=0003410379',
  'https://api.example.org/stats?year=2025',
  'https://apis.data.example/stat',
  'https://openapi.example.org/stat',
  'https://dev.api.example.org/stat',
  'https://statistics.example/openapi/stat',
  'https://statistics.example/rest/3.0/data',
  'https://statistics.example/v1/graphql',
  'https://statistics.example/API/v2/series',
  'https://statistics.example/api2/series',
]) {
  test('holds an API request endpoint as a citation: ' + url, () => {
    rejected({ ...fact, sourceUrl: url }, 'held', 'missing_source');
    assert.ok(!JSON.stringify(normalizeEvidence({ ...fact, sourceUrl: url })).includes(ecosKey));
  });
}

// API 표지가 없어도 경로나 값에 든 긴 불투명 키, 경로 안의 키=값, 값 속에 감춘 주소는 받지 않는다.
for (const url of [
  'https://statistics.example/StatisticSearch/' + ecosKey + '/json/kr/1/10/731Y001',
  'https://statistics.example/v1/9f8e7d6c5b4a39281706f5e4d3c2b1a0/series',
  'https://statistics.example/report/apiKey=SECRET123/2025',
  'https://statistics.example/view?id=' + ecosKey,
  'https://statistics.example/view?next=https%3A%2F%2Fstatistics.example%2Freport%3FapiKey%3DSECRET123',
  'https://statistics.example/view?next=https%253A%252F%252Fstatistics.example%252Freport%253FapiKey%253DSECRET123',
  'https://statistics.example/view?next=https%3A%2F%2Fapi.example.org%2Fstats',
]) {
  test('holds a citation hiding a key without a key name: ' + url, () => {
    rejected({ ...fact, sourceUrl: url }, 'held', 'missing_source');
    assert.ok(!/SECRET123|ABCD1234/.test(JSON.stringify(normalizeEvidence({ ...fact, sourceUrl: url }))));
  });
}

// 검수 P2-1: 독자가 열 수 없는 내부 주소와 내부 호스트 이름은 각주에 싣지 않는다.
for (const url of [
  'http://127.0.0.1/',
  'http://localhost/report',
  'http://localhost:8080/admin',
  'http://[::1]/',
  'http://0x7f.1/',
  'http://2130706433/',
  'http://0177.0.0.1/',
  'http://[::ffff:127.0.0.1]/',
  'http://10.0.0.5/report',
  'http://192.168.0.1/report',
  'http://172.16.4.2/report',
  'http://169.254.169.254/latest/meta-data',
  'http://[fe80::1]/',
  'http://[fc00::1]/',
  'https://intranet.corp/',
  'https://stats.internal/report',
  'https://printer.local/report',
  'https://intranet/report',
  'https://statistics.example:8443/market',
  'https://@statistics.example/market',
]) {
  test('holds a private, internal or non-standard-port citation: ' + url, () => {
    rejected({ ...fact, sourceUrl: url }, 'held', 'missing_source');
  });
}

// 사람이 여는 공개 보고서·통계 페이지는 표 번호, 연도 붙은 이름, 여러 겹 인코딩한 경로 값이 있어도 받는다.
test('public statistics addresses with ordinary parameters remain citable', () => {
  for (const url of [
    'https://kosis.kr/statHtml/statHtml.do?orgId=101&tblId=DT_1B040A3',
    'https://kosis.kr/statHtml/statHtml.do?orgId=101&tblId=DT_1IN1502&vw_cd=MT_ZTITLE&list_id=A11_2015_1_10_10' +
      '&conn_path=MT_ZTITLE&path=%252FstatisticsList%252FstatisticsListIndex.do',
    'https://kosis.example/statHtml/statHtml.do?orgId=101&tblId=DT_1B040A3&vw_cd=MT_ZTITLE',
    'https://www.e-stat.go.jp/dbview?sid=0003410379',
    'https://www.data.go.kr/data/15012690/openapi.do',
    'https://data.worldbank.org/indicator/NY.GDP.MKTP.CD?locations=KR',
    'https://statistics.example/eng/StatisticsByTheme2025/report',
    'https://statistics.example/market?searchKeyword=edu&pageNo=2',
    'https://statistics.example/%ED%95%9C%EA%B8%80/report?q=%EC%98%A8%EB%9D%BC%EC%9D%B8',
    'https://statistics.example:443/market#table-3',
  ]) {
    const row = normalizeEvidence({ ...fact, sourceUrl: url });
    assert.equal(row.status, 'accepted', url);
    assert.ok(isEvidenceRow(row));
  }
});

test('a stored row whose address gained a credential is invalid on reload', () => {
  const row = normalizeEvidence(fact);
  assert.equal(isEvidenceRow({ ...row, sourceUrl: report + '?serviceKey=SECRET123' }), false);
  assert.equal(isEvidenceRow({ ...row, sourceUrl: 'https://ecos.bok.or.kr/api/StatisticSearch/' + ecosKey + '/json/kr/1/10' }), false);
  const growth = normalizeEvidence(equation('growth', [earlier, later], { kind: 'growthRate' }));
  const ops = growth.calculation.operands;
  assert.equal(isEvidenceRow({ ...growth, calculation: { ...growth.calculation,
    operands: [{ ...ops[0], sourceUrl: 'http://127.0.0.1/' }, ops[1]] } }), false);
});

// 검수 P2-2: 성장률의 두 끝은 같은 계열의 서로 다른 해여야 한다.
test('a stored growth whose ends were relabeled to different series is invalid on reload', () => {
  const growth = normalizeEvidence(equation('growth', [earlier, later], { kind: 'growthRate' }));
  assert.ok(isEvidenceRow(growth));
  const ops = growth.calculation.operands;
  assert.equal(isEvidenceRow({ ...growth, calculation: { ...growth.calculation,
    operands: [{ ...ops[0], metricId: 'all-edu' }, ops[1]] } }), false);
});

test('oversized URL is rejected before invoking the URL parser', () => {
  rejected({ ...fact, sourceUrl: 'https://host.example/' + '('.repeat(2_000_000) }, 'held', 'missing_source');
});

test('an oversized operand array is rejected before inspecting its entries', () => {
  const inputs = new Array(1_000_000);
  Object.defineProperty(inputs, '0', { get() { throw new Error('oversized array traversed'); } });
  rejected(equation('sum', inputs), 'held', 'invalid_calculation');
});
