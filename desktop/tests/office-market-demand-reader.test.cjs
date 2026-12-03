'use strict';
// 시장 수요 조사관의 세계은행 어댑터. 실제 인터넷은 부르지 않고 모의 fetch로 모든 길을 본다.
// 판정 기준: 인구 지표는 대상 고객의 모든 항목이 표준 어휘와 전체 일치할 때만 고른다. 표준 어휘에 없는 표현은 뜻이 지표와 같아도 고르지 않으며, 이것은 결함이 아니다. 결함은 두 가지뿐이다. 표준 어휘에 든 말이 지표의 모집단과 다른 경우, 그리고 표준 어휘가 아닌 입력에서 지표가 선택되는 경우.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createMarketDemandReader, selectIndicators, parseWorldBankResponse, normalizeCanonical, COUNTRY_CURRENCY, INDICATORS,
  INDUSTRY_RULES, TARGET_RULES } =
  require('../src/office-market-demand-reader.cjs');
const { extractProfile } = require('../src/bizplan-profile-extractor.cjs');
const feature = require('../src/office-feature-market-demand.cjs');
const { countryRows, isSnapshot } = require('../src/office-market-demand-snapshot.cjs');
const { createOfficeFeatures, createFeatureStore } = require('../src/office-features.cjs');

const SERIES = /^[a-z0-9_-]{1,48}$/;
const made = [];
test.after(() => { for (const dir of made) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });
function temp(name = 'market-reader-') {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), name));
  made.push(dir);
  return dir;
}

// 세계은행 v2 응답 꼴: [메타, 자료[]]. 자료가 없으면 null이다.
function wbBody(country, code, years) {
  const rows = Object.entries(years).sort((a, b) => b[0] - a[0]).map(([date, value]) =>
    ({ indicator: { id: code, value: code }, country: { id: country, value: country }, countryiso3code: '', date, value,
      unit: '', obs_status: '', decimal: 0 }));
  return [{ page: 1, pages: 1, per_page: 10, total: rows.length }, rows.length ? rows : null];
}
const WB_ERROR = [{ message: [{ id: '120', key: 'Invalid value', value: 'Invalid value' }] }];
const engineRequest = (selectedCountries = ['한국']) => ({ member: 'fixture_member_A', current: () => true,
  profile: extractProfile('업종: 교육 서비스\n대상 고객: 경제활동인구'), selectedCountries });
const DEFAULT_YEARS = {
  'NE.CON.PRVT.CD': { 2022: 900, 2023: 1000, 2024: 1100 },
  'NY.GDP.MKTP.CD': { 2023: 2000, 2024: 2200, 2021: null },
  'NY.GDP.MKTP.KD.ZG': { 2023: 1.4, 2024: 2.5 },
  'NV.SRV.TOTL.CD': { 2023: 1200, 2024: 1500 },
  'NV.SRV.TOTL.KD.ZG': { 2023: 2.1, 2024: 1.6 },
  'NE.CON.PRVT.KD.ZG': { 2023: -0.5, 2024: 1.2 },
  'NV.IND.MANF.CD': { 2023: 500, 2024: 520 },
  'NV.IND.MANF.KD.ZG': { 2023: 1.7, 2024: 4 },
  'NV.AGR.TOTL.KD.ZG': { 2023: -1, 2024: 0.5 },
  'NV.AGR.TOTL.CD': { 2023: 30, 2024: 31 },
  'ST.INT.RCPT.CD': { 2023: 10, 2024: 12 },
  'SP.POP.TOTL': { 2023: 51000000, 2024: 51200000 },
  'SL.TLF.TOTL.IN': { 2023: 29000000, 2024: 29100000 },
  'SP.POP.1564.TO': { 2023: 36000000, 2024: 35900000 },
  'SP.POP.0014.TO': { 2023: 5800000, 2024: 5600000 },
  'SP.POP.65UP.TO': { 2023: 9000000, 2024: 9500000 },
  'SP.URB.TOTL': { 2023: 41000000, 2024: 41100000 },
  'SP.POP.TOTL.FE.IN': { 2023: 25600000, 2024: 25700000 },
  'PA.NUS.FCRF': { 2023: 1305.4, 2024: 1364 },
};
const parseUrl = url => {
  const m = /^https:\/\/api\.worldbank\.org\/v2\/country\/([A-Z]{2})\/indicator\/([A-Z0-9_.]+)\?format=json&(per_page=\d+&mrv=\d+|date=\d{4})$/.exec(url);
  assert.ok(m, 'only fixed World Bank API addresses: ' + url);
  const single = /^date=(\d{4})$/.exec(m[3]);
  if (single) assert.equal(m[2], 'PA.NUS.FCRF', 'only a missing rate is read year by year');
  else assert.equal(m[3], m[2] === 'PA.NUS.FCRF' ? 'per_page=20&mrv=15' : 'per_page=10&mrv=5');
  return { country: m[1], code: m[2], year: single ? single[1] : null };
};
// handler(code, country, options)가 undefined면 기본 표를, 숫자면 그 상태를, 'network'면 연결 실패를, 배열이면 그 본문을,
// Response면 그대로 돌려준다. 실제 fetch처럼 응답의 url은 요청 주소다(handler가 따로 정한 때만 빼고).
function mockFetch(handler = () => undefined, table = DEFAULT_YEARS) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    const { country, code, year } = parseUrl(url);
    calls.push({ url, code, country, year, options });
    const answer = await handler(code, country, options, year);
    const years = year === null ? table[code] || {} : { [year]: table[code]?.[year] ?? null };
    if (answer === 'network') throw new TypeError('fetch failed');
    const response = answer instanceof Response ? answer :
      typeof answer === 'number' ? new Response('{"denied":true}', { status: answer }) :
        new Response(JSON.stringify(answer ?? wbBody(country, code, years)), { status: 200, headers: { 'content-type': 'application/json' } });
    if (!response.url) Object.defineProperty(response, 'url', { value: url });
    return response;
  };
  return { fetchImpl, calls };
}
const brief = (country = 'KR', industries = ['교육 서비스'], targets = ['경제활동인구']) => ({ country, industries, targets, queries: [] });
const pick = (industry, target, country = 'US') => selectIndicators({ country, industries: [industry], targets: [target] });
const pageOf = (result, code) => result.pages.find(p => p.sourceUrl.includes('/' + code + '?'));
const SERVICE = ['NV.SRV.TOTL.CD', 'NV.SRV.TOTL.KD.ZG'];
const CONSUMER = ['NE.CON.PRVT.CD', 'NE.CON.PRVT.KD.ZG'];
const MANUFACTURING = ['NV.IND.MANF.CD', 'NV.IND.MANF.KD.ZG'];
const FARMING = ['NV.AGR.TOTL.CD', 'NV.AGR.TOTL.KD.ZG'];

const TOURISM = ['ST.INT.RCPT.CD'];
const MACRO = ['NY.GDP.MKTP.CD', 'NY.GDP.MKTP.KD.ZG'];

// 첫 배포 표준 어휘(설계 검토 3.4). 소스의 표와 따로 적어 어느 한쪽만 바뀌면 걸린다.
const TARGET_WORDS = {
  'SP.POP.TOTL': ['전체 인구', '총인구', 'total population', 'entire population'],
  'SL.TLF.TOTL.IN': ['경제활동인구', '노동력', '노동력 인구', 'labor force', 'labour force', 'total labor force'],
  'SP.POP.1564.TO': ['15~64세', '15~64세 인구', '15세~64세', '생산연령인구', '생산가능인구', 'working-age population', 'ages 15-64'],
  'SP.POP.0014.TO': ['0~14세', '0~14세 인구', '14세 이하', '15세 미만', '유소년 인구', 'ages 0-14', 'under 15'],
  'SP.POP.65UP.TO': ['65세 이상', '65세 이상 인구', '만 65세 이상', '65세+', '65+', '고령인구', 'ages 65 and above', 'ages 65 and over', '65 and over'],
  'SP.URB.TOTL': ['도시 인구', '도시 거주자', '도시 거주 인구', '도시민', 'urban population', 'urban residents'],
  'SP.POP.TOTL.FE.IN': ['여성 인구', '전체 여성', '여성 전체', 'female population'],
};
const INDUSTRY_WORDS = [
  [TOURISM, ['관광', '여행', '인바운드 관광', '관광 서비스', 'tourism', 'travel', 'inbound tourism']],
  [FARMING, ['농업', '농림어업', '농림수산', '임업', '어업', '축산', '수산', 'agriculture', 'farming', 'forestry', 'fishery']],
  [MANUFACTURING, ['제조', '하드웨어', '전자제품', '전자부품', '반도체', '가전', '자동차', 'manufacturing', 'hardware', 'semiconductor']],
  [CONSUMER, ['소매', '유통', '소비재', '전자상거래', '이커머스', '리테일', '생활용품', '외식', '음식점', '배달', '식음료',
    'retail', 'ecommerce', 'e-commerce', 'consumer', 'consumer goods']],
  [SERVICE, ['서비스', '교육', '교육 서비스', '소프트웨어', 'it', 'app', 'app development', '앱', '앱 개발', '플랫폼', '의료', '헬스', '헬스케어',
    '컨설팅', '금융', '물류', 'saas', 'service', 'services', 'education', 'software', 'platform', 'consulting', 'healthcare']],
  [MACRO, ['거시경제', '국내총생산', 'gdp', '국가 경제', 'macroeconomy']],
];
const targetsOf = targets => selectIndicators({ country: 'KR', industries: ['기타'], targets });
const VARIANTS = [w => '비' + w, w => 'non-' + w, w => w + ' 중 직장인', w => w + ' 제외', w => w + '(', w => '(' + w];

test('indicators are only those of the matching industry and customer group', () => {
  assert.deepEqual(pick('교육 서비스', '경제활동인구', 'KR'), [...SERVICE, 'SL.TLF.TOTL.IN', 'PA.NUS.FCRF']);
  assert.deepEqual(pick('SaaS', 'Labor Force'), [...SERVICE, 'SL.TLF.TOTL.IN']);
  assert.deepEqual(pick('제조업', '여성 인구', 'JP'), [...MANUFACTURING, 'SP.POP.TOTL.FE.IN', 'PA.NUS.FCRF']);
  assert.deepEqual(pick('거시경제', '총인구'), [...MACRO, 'SP.POP.TOTL']);
  // 맞는 것이 없으면 아무것도 고르지 않고, 달러 금액이 없으면 환율도 없다
  assert.deepEqual(pick('기타', '누구나', 'KR'), []);
  assert.deepEqual(pick('기타', '경제활동인구', 'KR'), ['SL.TLF.TOTL.IN']);
  assert.ok(!pick('교육', 'x', 'BR').includes('PA.NUS.FCRF'));
  assert.deepEqual([COUNTRY_CURRENCY.US, COUNTRY_CURRENCY.HR, COUNTRY_CURRENCY.FR], [undefined, undefined, 'EUR']);
  for (const [code, def] of Object.entries(INDICATORS)) {
    assert.match(code, /^[A-Z0-9_.]{3,40}$/);
    if (code !== 'PA.NUS.FCRF') assert.ok(['USD', '%', 'people'].includes(def.unit));
  }
});

test('every standard customer word picks its own population, and any affix picks none', () => {
  assert.deepEqual(Object.fromEntries(TARGET_RULES.map(rule => [rule.indicator, rule.words])), TARGET_WORDS);
  for (const [code, words] of Object.entries(TARGET_WORDS)) for (const word of words) {
    assert.deepEqual(targetsOf([word]), [code], word);
    for (const variant of VARIANTS) assert.deepEqual(targetsOf([variant(word)]), [], variant(word));
  }
});

test('customer groups outside the vocabulary never pick a population (design review section 2)', () => {
  for (const target of ['비노동력인구', 'non-working-age population', '아동 보호자', '전 국민 중 1인 가구', 'ages 65 through 74', '64세 이하 시니어',
    '경제활동인구 중 직장인', '생산가능인구 중 대학생', '여성 제외', 'everyone except seniors', '대중목욕탕 이용객',
    '전체 인구' + ' '.repeat(200) + '중 1인 가구', '65세 이상(65세 미만 제외)', '65세 초과', '65세', '65세 이상 75세 미만', 'ages 65 and under',
    // 정의가 지표와 다르거나 문서로 고정되지 않아 첫 배포 어휘에서 뺀 말 (국적자≠국내 총거주인구 포함)
    '전 국민', '전체 국민', '국민 전체', '영유아', '유아', '미취학', '어린이', '아동', 'children', '시니어', 'senior', '고령자', '대중', '일반인', '일반 소비자', 'everyone',
    'all consumers', '노인', 'elderly', '여성', 'female', 'women', '노동인구', 'workforce', 'general public',
    '비경제활동인구', '신도시 인구', '10~14세', '115~64세', '직장인', '대학생', '']) assert.deepEqual(targetsOf([target]), [], target);
  assert.deepEqual(targetsOf(['65세+']), ['SP.POP.65UP.TO']);
});

test('all customer items must resolve to one and the same population', () => {
  assert.deepEqual(targetsOf(['전체 인구', '총인구']), ['SP.POP.TOTL']);
  for (const targets of [['전체 인구', '대학생'], ['대학생', '전체 인구'], ['여성', '65세 이상'], ['여성 인구', '65세 이상'], ['직장인', '여성'],
    ['전체 인구', 42], ['전체 인구', null], ['전체 인구', ''], ['전체 인구', ' '], ['전체 인구', ['총인구']], [42], [], '전체 인구', null, undefined,
    [...Array(40).fill('전체 인구'), '대학생']]) assert.deepEqual(targetsOf(targets), [], JSON.stringify(targets));
  // eslint-disable-next-line no-sparse-arrays
  assert.deepEqual(targetsOf(['전체 인구', , '총인구']), []);
});

test('long items are a mismatch, never cut', () => {
  for (const tail of ['중 1인 가구', 'x', '']) assert.deepEqual(targetsOf(['전체 인구' + ' '.repeat(250) + tail]), [], tail);
  assert.deepEqual(pick('제조' + ' '.repeat(250) + '제외', 'x'), []);
  // 한 글자가 여러 글자로 풀리는 문자도 정규화한 뒤 길이로 다시 본다
  assert.equal(normalizeCanonical('ﷺ', { raw: 5, canonical: 5 }), null);
  assert.equal(normalizeCanonical('abcdef', { raw: 5 }), null);
  assert.equal(normalizeCanonical('abcde', { raw: 5, canonical: 5 }), 'abcde');
});

test('full-width characters, range signs, spaces and case are the same word; other signs are kept', () => {
  for (const [target, code] of [['６５세＋', 'SP.POP.65UP.TO'], ['15–64세', 'SP.POP.1564.TO'], ['15-64세', 'SP.POP.1564.TO'], ['15—64세', 'SP.POP.1564.TO'],
    ['15〜64세', 'SP.POP.1564.TO'], ['15∼64세', 'SP.POP.1564.TO'], ['１５～６４세', 'SP.POP.1564.TO'], ['15 ~ 64 세', 'SP.POP.1564.TO'],
    ['15세-64세', 'SP.POP.1564.TO'], ['15세–64세', 'SP.POP.1564.TO'], ['15세 - 64세', 'SP.POP.1564.TO'],
    ['working-age  population', 'SP.POP.1564.TO'], ['  working-age   population  ', 'SP.POP.1564.TO'],
    ['AGES 15–64', 'SP.POP.1564.TO'], [' 총 인구 ', 'SP.POP.TOTL'], ['전체\t인구', 'SP.POP.TOTL']]) assert.deepEqual(targetsOf([target]), [code], target);
  assert.equal(normalizeCanonical(' A+(B), c-d·1–2 '), 'a+(b),c-d·1~2');
  for (const target of ['working age population', '65세-', '총인구.', '"총인구"', '전체·인구']) assert.deepEqual(targetsOf([target]), [], target);
});

test('every standard industry word picks its own sector, with one tail word allowed and any affix refused', () => {
  assert.deepEqual(INDUSTRY_RULES.map(rule => [rule.indicators, rule.words]), INDUSTRY_WORDS);
  for (const [sector, words] of INDUSTRY_WORDS) for (const word of words) {
    assert.deepEqual(pick(word, 'x'), sector, word);
    for (const tail of ['업', '산업', ' 산업', ' 업종', '업계', ' 분야', ' 시장', ' industry', ' sector']) assert.deepEqual(pick(word + tail, 'x'), sector, word + tail);
    for (const variant of VARIANTS) assert.deepEqual(pick(variant(word), 'x'), [], variant(word));
    assert.deepEqual(pick(word + ' 시장 분야', 'x'), [], word);
  }
});

test('industries that only contain a sector word are not that sector (design review section 5)', () => {
  for (const industry of ['비제조업', '제조업 제외', 'non-manufacturing', '반려동물 호텔', '여행 가방 제조', '항공우주 부품', '자동차 보험', '음식물 쓰레기 처리',
    '공장 자동화 소프트웨어', '농업용 드론 소프트웨어', 'make it easy', '호텔', '숙박', '항공', 'hotel', 'apparel', 'apparel digital', '게임업', '건축산업',
    '특수산업', '국가전략', '업', '산업', 'industry', '']) assert.deepEqual(pick(industry, 'x'), [], industry);
  for (const [industry, sector] of [['제조 산업', MANUFACTURING], ['수산업', FARMING], ['축산업', FARMING], ['음식점업', CONSUMER], ['소프트웨어업', SERVICE],
    ['IT', SERVICE], ['App development', SERVICE], ['관광업', TOURISM]]) assert.deepEqual(pick(industry, 'x'), sector, industry);
});

test('industries are a union: unknown items are skipped and specific sectors come first within the cap', () => {
  assert.deepEqual(selectIndicators({ country: 'KR', industries: ['기타', '교육 서비스', 42, null, '관광', '여행'], targets: ['경제활동인구'] }),
    ['ST.INT.RCPT.CD', ...SERVICE, 'SL.TLF.TOTL.IN', 'PA.NUS.FCRF']);
  const all = selectIndicators({ country: 'DE', industries: ['교육', '제조', '농업', '관광', '소매', '거시경제'], targets: ['생산가능인구'] });
  assert.deepEqual(all, ['ST.INT.RCPT.CD', 'NV.AGR.TOTL.CD', 'NV.IND.MANF.CD', 'NE.CON.PRVT.CD', 'NV.SRV.TOTL.CD', 'NY.GDP.MKTP.CD',
    'SP.POP.1564.TO', 'PA.NUS.FCRF']);
});

test('the source keeps whole-word vocabularies: no pattern or partial match in the rules or the selection', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'office-market-demand-reader.cjs'), 'utf8').replace(/\r\n/g, '\n');
  const between = (from, to) => {
    const start = source.indexOf(from), end = source.indexOf(to, start);
    assert.ok(start >= 0 && end > start, from);
    return source.slice(start, end).replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
  };
  const rules = between('const INDUSTRY_RULES', 'const fail =');
  const selection = between('function vocabulary(', 'const slugOf');
  assert.doesNotMatch(rules, /\//, 'no regular expression literal');
  assert.doesNotMatch(selection, /\//, 'no regular expression literal');
  for (const code of [rules, selection]) assert.doesNotMatch(code, /RegExp|\bincludes\b|indexOf|startsWith|\.(?:test|match|search)\(|\bnot\s*:/);
  for (const rule of [...TARGET_RULES, ...INDUSTRY_RULES]) {
    assert.deepEqual(Object.keys(rule).filter(k => !['words', 'indicator', 'indicators'].includes(k)), []);
    assert.ok(rule.words.every(word => typeof word === 'string'));
  }
});

test('no matching indicator returns an empty result without any request', async () => {
  const { fetchImpl, calls } = mockFetch();
  assert.deepEqual(await createMarketDemandReader({ fetchImpl })(brief('KR', ['기타'], ['누구나'])), { country: 'KR', pages: [] });
  assert.equal(calls.length, 0);
});

test('World Bank JSON parsing keeps finite non-null values of this country, sorted by year', () => {
  const json = wbBody('KR', 'NY.GDP.MKTP.CD', { 2020: null, 2021: 10, 2024: 30, 2023: 20, 2022: Infinity });
  json[1].push({ indicator: { id: 'NY.GDP.MKTP.CD' }, country: { id: 'JP' }, date: '2025', value: 99 });
  json[1].push({ indicator: { id: 'OTHER' }, country: { id: 'KR' }, date: '2026', value: 99 });
  json[1].push({ indicator: { id: 'NY.GDP.MKTP.CD' }, country: { id: 'KR' }, date: '2019Q1', value: 99 });
  json[1].push({ indicator: { id: 'NY.GDP.MKTP.CD' }, country: { id: 'KR' }, date: '2018', value: '5' });
  json[1].push({ indicator: { id: 'NY.GDP.MKTP.CD' }, country: { id: 'KR' }, date: '2017', value: 2 ** 60 });
  assert.deepEqual(parseWorldBankResponse(json, { country: 'KR', indicator: 'NY.GDP.MKTP.CD' }),
    [{ year: 2021, value: 10 }, { year: 2023, value: 20 }, { year: 2024, value: 30 }]);
  assert.deepEqual(parseWorldBankResponse([{ total: 0 }, null], {}), []);
  assert.deepEqual(parseWorldBankResponse(WB_ERROR, {}), []);
  assert.deepEqual(parseWorldBankResponse({ not: 'array' }, {}), []);
});

test('reader returns pages with human data.worldbank.org sources, two latest years, estimates and strict keys', async () => {
  const { fetchImpl, calls } = mockFetch();
  const result = await createMarketDemandReader({ fetchImpl })(brief());
  assert.deepEqual(Object.keys(result).sort(), ['country', 'estimates', 'pages']);
  assert.deepEqual(calls.map(c => c.code).sort(), [...SERVICE, 'PA.NUS.FCRF', 'SL.TLF.TOTL.IN'].sort());
  for (const call of calls) assert.equal(call.options.redirect, 'error');
  assert.equal(new Set(result.pages.map(p => p.sourceUrl)).size, 4, 'one page per indicator');
  for (const page of result.pages) {
    assert.deepEqual(Object.keys(page).sort(), ['access', 'country', 'httpStatus', 'observations', 'sourceUrl']);
    assert.match(page.sourceUrl, /^https:\/\/data\.worldbank\.org\/indicator\/[A-Z0-9_.]+\?locations=KR$/);
    for (const obs of page.observations) {
      assert.deepEqual(Object.keys(obs).sort(), ['kind', 'metricId', 'seriesId', 'unit', 'value', 'year']);
      assert.match(obs.seriesId, SERIES);
      assert.match(obs.metricId, SERIES);
    }
  }
  assert.deepEqual(pageOf(result, 'NV.SRV.TOTL.CD').observations, [
    { seriesId: 'nv_srv_totl_cd_prev', metricId: 'nv_srv_totl_cd', kind: 'marketSize', year: 2023, value: 1200, unit: 'USD' },
    { seriesId: 'nv_srv_totl_cd_latest', metricId: 'nv_srv_totl_cd', kind: 'marketSize', year: 2024, value: 1500, unit: 'USD' },
  ]);
  assert.deepEqual(pageOf(result, 'PA.NUS.FCRF').observations, [
    { seriesId: 'fx_for_nv_srv_totl_cd', metricId: 'fx_usd_krw', kind: 'exchangeRate', year: 2024, value: 1364, unit: 'KRW/USD' }]);
  assert.deepEqual(result.estimates, [
    { seriesId: 'nv_srv_totl_cd_yoy', kind: 'growthRate', operation: 'growth', inputs: ['nv_srv_totl_cd_prev', 'nv_srv_totl_cd_latest'] },
    { seriesId: 'sl_tlf_totl_in_yoy', kind: 'growthRate', operation: 'growth', inputs: ['sl_tlf_totl_in_prev', 'sl_tlf_totl_in_latest'] },
    { seriesId: 'nv_srv_totl_cd_local', kind: 'marketSize', operation: 'convert', inputs: ['nv_srv_totl_cd_latest', 'fx_for_nv_srv_totl_cd'] },
  ]);
  // 엔진은 모든 행을 원문 · 추정으로 받는다
  const rows = countryRows('KR', result);
  for (const row of rows) assert.equal(row.evidence.status, 'accepted', row.seriesId + ' ' + row.evidence.reason);
  assert.equal(rows.find(r => r.seriesId === 'nv_srv_totl_cd_local').evidence.value, 1500 * 1364);
  assert.equal(rows.find(r => r.seriesId === 'nv_srv_totl_cd_yoy').evidence.value, 25);
});

test('without fetchImpl the reader uses globalThis.fetch (CA4)', async () => {
  const { fetchImpl, calls } = mockFetch();
  const original = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const result = await createMarketDemandReader()(brief());
    assert.equal(calls.length, 4);
    assert.ok(result.pages.every(p => p.access === 'public'));
  } finally { globalThis.fetch = original; }
});

test('one year only gives a latest row and no growth; convert needs an exchange rate of the same year', async () => {
  const table = { ...DEFAULT_YEARS, 'NV.SRV.TOTL.CD': { 2024: 1500 }, 'PA.NUS.FCRF': { 2023: 1305.4 } };
  const result = await createMarketDemandReader({ fetchImpl: mockFetch(undefined, table).fetchImpl })(brief());
  assert.deepEqual(pageOf(result, 'NV.SRV.TOTL.CD').observations.map(o => o.seriesId), ['nv_srv_totl_cd_latest']);
  assert.deepEqual(result.estimates.map(e => e.seriesId), ['sl_tlf_totl_in_yoy']);
  assert.equal(pageOf(result, 'PA.NUS.FCRF'), undefined, 'an unused rate is not published');
});

test('late indicators convert with the rate of their own year (GA5)', async () => {
  const table = { ...DEFAULT_YEARS, 'ST.INT.RCPT.CD': { 2019: 25, 2020: 11 },
    'PA.NUS.FCRF': { 2020: 1180, 2021: 1144, 2022: 1291, 2023: 1305, 2024: 1364, 2025: 1422 } };
  const result = await createMarketDemandReader({ fetchImpl: mockFetch(undefined, table).fetchImpl })(brief('KR', ['관광', '교육 서비스']));
  assert.deepEqual(pageOf(result, 'PA.NUS.FCRF').observations.map(o => o.seriesId), ['fx_for_st_int_rcpt_cd', 'fx_for_nv_srv_totl_cd']);
  const rows = countryRows('KR', result);
  for (const row of rows) assert.equal(row.evidence.status, 'accepted');
  const local = rows.find(r => r.seriesId === 'st_int_rcpt_cd_local');
  assert.deepEqual(local.inputs, ['st_int_rcpt_cd_latest', 'fx_for_st_int_rcpt_cd']);
  assert.deepEqual([local.evidence.year, local.evidence.value], [2020, 11 * 1180]);
});

test('a rate from before the country joined the euro is never used as EUR/USD', async () => {
  const read = year => createMarketDemandReader({ fetchImpl: mockFetch(undefined, { 'ST.INT.RCPT.CD': { [year]: 100 },
    'PA.NUS.FCRF': { 2014: 2.6, 2015: 0.9 } }).fetchImpl })(brief('LT', ['관광'], ['x']));
  assert.equal((await read(2014)).estimates, undefined);
  assert.deepEqual((await read(2015)).estimates.map(e => e.inputs[1]), ['fx_for_st_int_rcpt_cd']);
});

for (const [name, next, expected] of [
  ['only the rate moves on to 2025 while the 2024 amount is corrected',
    { 'NV.SRV.TOTL.CD': { 2023: 1200, 2024: 1510 }, 'PA.NUS.FCRF': { 2023: 1300, 2024: 1364, 2025: 1422 } }, [2024, 10 * 1364]],
  ['the amount and the rate move on to 2025 together',
    { 'NV.SRV.TOTL.CD': { 2024: 1500, 2025: 1600 }, 'PA.NUS.FCRF': { 2024: 1364, 2025: 1422 } }, [2025, 1600 * 1422 - 1500 * 1364]],
]) test('the rate key names its role, so the converted amount keeps a delta: ' + name, async () => {
  let table = { ...DEFAULT_YEARS, 'PA.NUS.FCRF': { 2023: 1300, 2024: 1364 } };
  const readCountry = createMarketDemandReader({ fetchImpl: (url, opts) => mockFetch(undefined, table).fetchImpl(url, opts), cacheTtlMs: 0 });
  const api = feature.createMarketDemand({ root: temp(), readCountry, now: () => Date.UTC(2026, 11, 4) });
  const request = engineRequest();
  const first = await api.run(request);
  table = { ...table, ...next };
  const second = await api.run(request);
  const change = feature.compare(first.snapshot, second.snapshot).changes.find(c => c.seriesId === 'nv_srv_totl_cd_local');
  assert.deepEqual([change.type, change.after.year, change.delta?.value, change.delta?.unit], ['changed', ...expected, 'KRW']);
  const row = second.snapshot.rows.find(r => r.seriesId === 'nv_srv_totl_cd_local');
  assert.deepEqual(row.inputs, ['nv_srv_totl_cd_latest', 'fx_for_nv_srv_totl_cd']);
});

// 기본 조회(mrv=15)는 최근 해만, 단건 조회는 그 해만 준다
const splitRates = (recent, single) => (code, country, options, year) => code !== 'PA.NUS.FCRF' ? undefined :
  wbBody(country, code, year === null ? recent : single[year] === undefined ? {} : { [year]: single[year] });
const oldTour = { ...DEFAULT_YEARS, 'ST.INT.RCPT.CD': { 2004: 6, 2005: 5 } };

test('a base year older than mrv=15 gets its rate from one cached single-year request', async () => {
  const { fetchImpl, calls } = mockFetch(splitRates({ 2023: 1305, 2024: 1364 }, { 2005: 1024.1 }), oldTour);
  const readCountry = createMarketDemandReader({ fetchImpl });
  const result = await readCountry(brief('KR', ['관광', '교육 서비스']));
  const single = calls.filter(c => c.year !== null);
  assert.deepEqual(single.map(c => c.url), ['https://api.worldbank.org/v2/country/KR/indicator/PA.NUS.FCRF?format=json&date=2005']);
  assert.equal(single[0].options.redirect, 'error');
  assert.equal(result.pages.filter(p => p.sourceUrl.includes('PA.NUS.FCRF')).length, 1);
  const rows = countryRows('KR', result);
  for (const row of rows) assert.equal(row.evidence.status, 'accepted');
  const local = rows.find(r => r.seriesId === 'st_int_rcpt_cd_local');
  assert.deepEqual([local.evidence.year, local.evidence.value], [2005, 5 * 1024.1]);
  assert.ok(rows.some(r => r.seriesId === 'nv_srv_totl_cd_local'));
  const before = calls.length;
  assert.deepEqual(await readCountry(brief('KR', ['관광', '교육 서비스'])), result);
  assert.equal(calls.length, before, 'cached');
});

test('a single-year rate that is missing or unreadable only drops that conversion', async () => {
  for (const answer of ['empty', 'network', 503, WB_ERROR, new Response('x'.repeat(8192), { status: 200 }), new Promise(() => {})]) {
    const split = splitRates({ 2024: 1364 }, {});
    const { fetchImpl } = mockFetch((code, country, options, year) => year !== null && answer !== 'empty' ? answer : split(code, country, options, year), oldTour);
    const result = await createMarketDemandReader({ fetchImpl, timeoutMs: 200, maxBytes: 4096 })(brief('KR', ['관광', '교육 서비스']));
    assert.deepEqual(result.estimates.filter(e => e.operation === 'convert').map(e => e.seriesId), ['nv_srv_totl_cd_local']);
    const [tour, ...others] = result.pages.filter(p => p.sourceUrl.includes('PA.NUS.FCRF') && p.access !== 'public');
    assert.equal(others.length, 0);
    if (answer === 'empty') assert.equal(tour, undefined, 'no value is not a failed lookup');
    else {
      assert.equal(tour.sourceUrl, 'https://data.worldbank.org/indicator/PA.NUS.FCRF?locations=KR&end=2005&start=2005');
      assert.deepEqual([tour.access, tour.observations], ['unknown', undefined]);
      assert.equal(tour.httpStatus, answer === 'network' || answer instanceof Promise ? undefined : answer === 503 ? 503 : 200);
    }
    assert.equal(countryRows('KR', result).filter(r => r.evidence.status === 'unverified').length, answer === 'empty' ? 0 : 1);
  }
  // 쓸 환율이 하나도 없고 보충 조회도 막혔으면 읽지 못한 사실을 남긴다
  const split = splitRates({ 2024: 1364 }, {});
  const { fetchImpl } = mockFetch((code, country, options, year) => year !== null ? 403 : split(code, country, options, year), oldTour);
  const page = pageOf(await createMarketDemandReader({ fetchImpl })(brief('KR', ['관광'], ['x'])), 'PA.NUS.FCRF');
  assert.deepEqual([page.access, page.httpStatus, page.observations], ['login', 403, undefined]);
});

test('each failed single-year rate keeps its own unverified page next to the rates that were read (GA5)', async () => {
  const table = { ...DEFAULT_YEARS, 'ST.INT.RCPT.CD': { 2005: 5 }, 'NV.AGR.TOTL.CD': { 2004: 4 }, 'NV.IND.MANF.CD': { 2003: 3 } };
  const split = splitRates({ 2024: 1364 }, { 2003: 1191 });
  const { fetchImpl } = mockFetch((code, country, options, year) => year === '2005' ? 403 : year === '2004' ? 'network' : split(code, country, options, year), table);
  const readCountry = createMarketDemandReader({ fetchImpl });
  const result = await readCountry(brief('KR', ['관광', '농업', '제조', '교육']));
  assert.deepEqual(result.pages.filter(p => p.sourceUrl.includes('PA.NUS.FCRF')).map(p => [p.sourceUrl.split('?')[1], p.access, p.httpStatus]), [
    ['locations=KR', 'public', 200],
    ['locations=KR&end=2005&start=2005', 'login', 403],
    ['locations=KR&end=2004&start=2004', 'unknown', undefined],
  ]);
  assert.deepEqual(pageOf(result, 'PA.NUS.FCRF').observations.map(o => [o.seriesId, o.year]), [['fx_for_nv_ind_manf_cd', 2003], ['fx_for_nv_srv_totl_cd', 2024]]);
  const rows = countryRows('KR', result);
  assert.deepEqual(rows.filter(r => r.evidence.status === 'unverified').map(r => [r.evidence.sourceUrl.split('?')[1], r.evidence.value]),
    [['locations=KR&end=2005&start=2005', null], ['locations=KR&end=2004&start=2004', null]]);
  // 저장까지 된다
  const api = feature.createMarketDemand({ root: temp(), readCountry, now: () => Date.UTC(2026, 11, 4) });
  const { snapshot } = await api.run({ ...engineRequest(), profile: extractProfile('업종: 관광\n대상 고객: 경제활동인구') });
  assert.equal(isSnapshot(snapshot), true);
  assert.ok(snapshot.rows.some(r => r.evidence.sourceUrl.endsWith('&end=2005&start=2005') && r.evidence.access === 'login'));
});

test('a year before the euro never asks for a single-year rate', async () => {
  const { fetchImpl, calls } = mockFetch(splitRates({ 2024: 0.92 }, { 2005: 2.8, 1998: 1.8 }), oldTour);
  assert.equal((await createMarketDemandReader({ fetchImpl })(brief('LT', ['관광'], ['x']))).estimates.some(e => e.operation === 'convert'), false);
  assert.equal(calls.filter(c => c.year !== null).length, 0);
});

test('VND conversion beyond MAX_SAFE_INTEGER is not requested, so no held rows pile up', async () => {
  const table = { ...DEFAULT_YEARS, 'NV.SRV.TOTL.CD': { 2024: 476388000000 }, 'PA.NUS.FCRF': { 2024: 24164.9 } };
  const result = await createMarketDemandReader({ fetchImpl: mockFetch(undefined, table).fetchImpl })(brief('VN', ['교육', '소매']));
  assert.deepEqual(result.estimates.filter(e => e.operation === 'convert').map(e => e.seriesId), ['ne_con_prvt_cd_local']);
  const rows = countryRows('VN', result);
  assert.equal(rows.find(r => r.seriesId === 'fx_for_ne_con_prvt_cd').evidence.unit, 'VND/USD');
  for (const row of rows) assert.equal(row.evidence.status, 'accepted');
});

test('closed and failed indicators are recorded honestly without numbers', async () => {
  const statuses = { 'NV.SRV.TOTL.CD': 401, 'NV.SRV.TOTL.KD.ZG': 403, 'NE.CON.PRVT.CD': 402, 'NE.CON.PRVT.KD.ZG': 500, 'PA.NUS.FCRF': 404 };
  const { fetchImpl } = mockFetch(code => statuses[code] ?? (code === 'NV.IND.MANF.KD.ZG' ? 'network' : undefined));
  const result = await createMarketDemandReader({ fetchImpl })(brief('KR', ['교육', '소매', '제조']));
  const access = Object.keys(statuses).map(code => [pageOf(result, code).access, pageOf(result, code).httpStatus]);
  assert.deepEqual(access, [['login', 401], ['login', 403], ['paywall', 402], ['unknown', 500], ['unknown', 404]]);
  assert.equal(pageOf(result, 'NV.IND.MANF.KD.ZG').access, 'unknown');
  const rows = countryRows('KR', result);
  const unread = rows.filter(r => r.evidence.status === 'unverified');
  assert.equal(unread.length, 6);
  for (const row of unread) assert.equal(row.evidence.value, null);
  assert.ok(rows.some(r => r.seriesId === 'nv_ind_manf_cd_latest' && r.evidence.status === 'accepted'));
  // 모두 명시적으로 닫혔으면 장애가 아니라 조사 결과다
  const closed = await createMarketDemandReader({ fetchImpl: mockFetch(() => 403).fetchImpl })(brief());
  assert.deepEqual(closed.pages.map(p => p.access), ['login', 'login', 'login', 'login']);
});

test('timeouts, oversized and broken bodies and other hosts are unread pages, never numbers', async () => {
  const big = JSON.stringify(wbBody('KR', 'NV.SRV.TOTL.KD.ZG', { 2023: 1, 2024: 2 })) + ' '.repeat(4096);
  const signals = {};
  const { fetchImpl } = mockFetch((code, country, options) => {
    signals[code] = options.signal;
    if (code === 'NV.SRV.TOTL.CD') return new Promise(() => {});
    if (code === 'NV.SRV.TOTL.KD.ZG') return new Response(big, { status: 200 });
    if (code === 'NE.CON.PRVT.CD') return new Response('[{"page":1}, [', { status: 200 });
    if (code === 'NE.CON.PRVT.KD.ZG') {
      const response = new Response(JSON.stringify(wbBody(country, code, { 2024: 2 })), { status: 200 });
      Object.defineProperty(response, 'url', { value: 'https://evil.example/v2' });
      return response;
    }
    return undefined;
  });
  const result = await createMarketDemandReader({ fetchImpl, timeoutMs: 200, maxBytes: 2048 })(brief('KR', ['교육', '소매']));
  for (const code of [...SERVICE, ...CONSUMER]) {
    assert.deepEqual([pageOf(result, code).access, pageOf(result, code).observations], ['unknown', undefined], code);
  }
  assert.equal(signals['NV.SRV.TOTL.KD.ZG'].aborted, true);
  assert.equal(pageOf(result, 'SL.TLF.TOTL.IN').access, 'public');
  for (const row of countryRows('KR', result)) assert.ok(['accepted', 'unverified'].includes(row.evidence.status));
});

test('a declared oversized body is cancelled and its request aborted (GA8)', async () => {
  let cancelled = false, signal;
  const { fetchImpl } = mockFetch((code, country, options) => {
    if (code !== 'NV.SRV.TOTL.CD') return undefined;
    signal = options.signal;
    return new Response(new ReadableStream({ cancel() { cancelled = true; } }), { status: 200, headers: { 'content-length': '999999' } });
  });
  const result = await createMarketDemandReader({ fetchImpl, maxBytes: 2048 })(brief());
  assert.equal(pageOf(result, 'NV.SRV.TOTL.CD').access, 'unknown');
  assert.deepEqual([cancelled, signal.aborted], [true, true]);
});

test('a World Bank error envelope with HTTP 200 is not cached and recovers (GA7)', async () => {
  let broken = true;
  const { fetchImpl } = mockFetch(code => broken && code === 'NV.SRV.TOTL.CD' ? WB_ERROR : undefined);
  const readCountry = createMarketDemandReader({ fetchImpl });
  assert.deepEqual(pageOf(await readCountry(brief()), 'NV.SRV.TOTL.CD').access, 'unknown');
  broken = false;
  assert.equal(pageOf(await readCountry(brief()), 'NV.SRV.TOTL.CD').observations.length, 2);
});

test('indicators without data are skipped; a country without any data returns no pages (CA3)', async () => {
  const sparse = await createMarketDemandReader({ fetchImpl: mockFetch(undefined, { 'SL.TLF.TOTL.IN': { 2024: 5 } }).fetchImpl })(brief());
  assert.deepEqual(sparse.pages.map(p => p.sourceUrl), ['https://data.worldbank.org/indicator/SL.TLF.TOTL.IN?locations=KR']);
  assert.equal(sparse.estimates, undefined);
  for (const table of [{}, Object.fromEntries(Object.keys(DEFAULT_YEARS).map(code => [code, { 2023: null, 2024: null }]))]) {
    const empty = await createMarketDemandReader({ fetchImpl: mockFetch(undefined, table).fetchImpl })(brief());
    assert.deepEqual(empty, { country: 'KR', pages: [] });
    assert.deepEqual(countryRows('KR', empty), []);
  }
});

test('an outage that leaves no number raises READER_NETWORK and keeps the previous snapshot (GA2, CA1)', async () => {
  let outage = () => undefined;
  const { fetchImpl } = mockFetch(code => outage(code));
  const api = feature.createMarketDemand({ root: temp(), readCountry: createMarketDemandReader({ fetchImpl, cacheTtlMs: 0 }),
    now: () => Date.UTC(2026, 11, 4) });
  const request = engineRequest();
  const first = await api.run(request);
  for (const answer of ['network', 503, 429, WB_ERROR]) {
    outage = () => answer;
    await assert.rejects(api.run(request), { code: 'READER_NETWORK' }, String(answer));
  }
  outage = () => new Response('<html>', { status: 200 });
  await assert.rejects(api.run(request), { code: 'READER_NETWORK' });
  // 환율만 살아 있어도 남길 수치가 없다
  outage = code => code === 'PA.NUS.FCRF' ? undefined : 503;
  await assert.rejects(api.run(request), { code: 'READER_NETWORK' });
  assert.deepEqual(await api.latest(request), first.snapshot);
  const slow = createMarketDemandReader({ fetchImpl: mockFetch(() => new Promise(() => {})).fetchImpl, timeoutMs: 20 });
  await assert.rejects(slow(brief()), { code: 'READER_NETWORK' });
});

test('TTL cache answers repeats in a session and expires', async () => {
  let clock = 1000;
  const { fetchImpl, calls } = mockFetch();
  const readCountry = createMarketDemandReader({ fetchImpl, cacheTtlMs: 60000, now: () => clock });
  const first = await readCountry(brief());
  assert.equal(calls.length, 4);
  assert.deepEqual(await readCountry(brief()), first);
  assert.equal(calls.length, 4, 'cache hit');
  clock += 60000;
  await readCountry(brief());
  assert.equal(calls.length, 8, 'expired');
  // 실패는 기억하지 않는다
  const failing = mockFetch(() => 500);
  const again = createMarketDemandReader({ fetchImpl: failing.fetchImpl });
  await assert.rejects(again(brief()));
  await assert.rejects(again(brief()));
  assert.equal(failing.calls.length, 8);
  // 상한을 넘으면 오래된 것부터 버린다
  const small = mockFetch();
  const bounded = createMarketDemandReader({ fetchImpl: small.fetchImpl, maxCacheEntries: 1 });
  await bounded(brief());
  await bounded(brief());
  assert.ok(small.calls.length >= 7);
});

test('invalid country codes are refused before any request; creating a reader sends nothing', async () => {
  const { fetchImpl, calls } = mockFetch();
  const readCountry = createMarketDemandReader({ fetchImpl });
  assert.equal(calls.length, 0);
  for (const country of ['kr', 'KOR', '', 'K/', '../', null, 'KR?x=1']) {
    await assert.rejects(readCountry({ country, industries: [], targets: [] }), { code: 'INVALID_COUNTRY' });
  }
  assert.equal(calls.length, 0);
  const odd = await readCountry({ country: 'US', industries: 'not a list', targets: [42] });
  assert.equal(odd.country, 'US');
});

test('engine end to end: run, compare, sourceForGap on an original and on estimates', async () => {
  let table = DEFAULT_YEARS;
  const readCountry = createMarketDemandReader({ fetchImpl: async (url, opts) => mockFetch(undefined, table).fetchImpl(url, opts), cacheTtlMs: 0 });
  const root = temp();
  const member = 'fixture_member_A';
  const api = feature.createMarketDemand({ root, readCountry, now: () => Date.UTC(2026, 11, 4) });
  const request = engineRequest(['한국', 'US']);
  const { snapshot, diff } = await api.run(request);
  assert.equal(isSnapshot(snapshot), true);
  assert.equal(diff.status, 'first');
  assert.ok(snapshot.rows.every(r => r.evidence.status === 'accepted'));
  assert.ok(snapshot.rows.some(r => r.country === 'US') && !snapshot.rows.some(r => r.country === 'US' && r.seriesId.startsWith('fx_')));
  for (const row of snapshot.rows) {
    assert.match(row.seriesId, SERIES);
    assert.doesNotMatch(row.evidence.sourceUrl, /api\.worldbank/);
  }

  const slot = { member, revision: snapshot.revision, placeholder: '[출처]', field: 'lead', n: 1 };
  const original = feature.sourceForGap(snapshot, { ...slot, country: 'KR', seriesId: 'sl_tlf_totl_in_latest', kind: 'demand', year: 2024, value: 29100000, unit: 'people' });
  assert.ok(original);
  assert.match(original.cite.src, /^시장 조사 자료 https:\/\/data\.worldbank\.org\/indicator\/SL\.TLF\.TOTL\.IN\?locations=KR/);
  const growth = feature.sourceForGap(snapshot, { ...slot, country: 'KR', seriesId: 'nv_srv_totl_cd_yoy', kind: 'growthRate', year: 2024,
    value: 25, unit: '%', label: '추정', startYear: 2023 });
  assert.ok(growth);
  assert.match(growth.cite.src, /^시장 조사 자료로 계산한 추정치/);
  const won = feature.sourceForGap(snapshot, { ...slot, country: 'KR', seriesId: 'nv_srv_totl_cd_local', kind: 'marketSize', year: 2024,
    value: 1500 * 1364, unit: 'KRW', label: '추정' });
  assert.ok(won);
  assert.equal(won.evidence.calculation.operation, 'convert');

  // 다음 해 자료가 나오면 같은 키로 비교된다
  table = { ...DEFAULT_YEARS, 'NV.SRV.TOTL.CD': { 2023: 1200, 2024: 1620 } };
  const second = await api.run(request);
  assert.equal(second.diff.status, 'compared');
  const change = second.diff.changes.find(c => c.country === 'KR' && c.seriesId === 'nv_srv_totl_cd_latest');
  assert.equal(change.type, 'changed');
  assert.equal(change.delta.value, 120);
  const yoy = second.diff.changes.find(c => c.country === 'KR' && c.seriesId === 'nv_srv_totl_cd_yoy');
  assert.deepEqual([yoy.delta.value, yoy.delta.unit], [10, 'pp']);
  assert.deepEqual(feature.compare(snapshot, second.snapshot), second.diff);
});

// 사업계획서 기능이 남기는 꼴 그대로 심는다(solio-wiring-hosts.test.cjs의 seedPlan과 같은 꼴)
function seedPlan(userData, member, deptId, lines) {
  const dir = createFeatureStore(userData).dir(member, 'bizplan', deptId);
  const reads = path.join(dir, 'reads');
  fs.mkdirSync(reads, { recursive: true });
  const planFile = path.join(userData, 'plan-' + deptId + '.md');
  fs.writeFileSync(planFile, lines.join('\n'));
  const stat = fs.statSync(planFile);
  fs.writeFileSync(path.join(dir, 'list.json'), JSON.stringify({ plan: { path: planFile, outline: [] }, data: [], criteria: { mode: 'default', text: '' } }));
  const id = '20261204T000000Z-00000000-0000-4000-8000-000000000001';
  fs.writeFileSync(path.join(reads, id + '.json'), JSON.stringify({ id, at: 1, status: 'ok', provider: 'claude',
    plan: { name: 'plan.md', kind: 'md', path: planFile, stat: { size: stat.size, mtimeMs: Math.round(stat.mtimeMs) } }, data: [],
    paragraphs: lines.map(text => ({ text, level: null, toc: false, inTable: false })), sections: [], items: [], notes: [] }));
}

test('office host wiring: readerReady is true and run completes with the World Bank reader', async () => {
  const userData = temp('market-reader-host-');
  const account = { synk_user_id: 'owner-1234567890', display_name: '시험', sessionGeneration: 1 };
  const { fetchImpl, calls } = mockFetch();
  const office = createOfficeFeatures({ userData, departments: async () => [{ id: 'plan01', name: '기획부' }],
    tasks: { featureRows: async () => ({ ok: true, tasks: [] }) }, readCountry: createMarketDemandReader({ fetchImpl }),
    now: () => Date.UTC(2026, 11, 4) });
  seedPlan(userData, account.synk_user_id, 'plan01', ['업종: 교육 서비스', '대상 고객: 전체 인구']);
  const ask = (action, args) => office.act(account, { feature: 'market-demand', departmentId: 'plan01', action, args });
  const before = await office.snapshot(account, { feature: 'market-demand', departmentId: 'plan01' });
  assert.deepEqual([before.ok, before.readerReady, before.plan.ready], [true, true, true]);
  assert.equal(calls.length, 0, 'opening the room sends no request');
  assert.deepEqual(await ask('set-countries', { countries: ['한국'] }), { ok: true, countries: ['한국'] });
  const run = await ask('run', {});
  assert.deepEqual([run.ok, run.revision, run.status, run.rows > 0], [true, 1, 'first', true]);
  const after = await office.snapshot(account, { feature: 'market-demand', departmentId: 'plan01' });
  assert.ok(after.latest.snapshot.rows.every(r => r.evidence.status === 'accepted'));
});

test('main.cjs wires the World Bank reader into the office feature options', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  assert.match(main, /require\('\.\/office-market-demand-reader\.cjs'\)/);
  assert.match(main, /featureOptions:\{[^}]*readCountry:createMarketDemandReader\(\)[^}]*\}/);
  const runtime = fs.readFileSync(path.join(__dirname, '..', 'src', 'office-task-runtime.cjs'), 'utf8');
  assert.match(runtime, /readCountry:featureOptions\.readCountry/);
});
