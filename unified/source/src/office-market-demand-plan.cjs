'use strict';

const { LIMITS, emptyProfile, normalizeText, validateProfile } = require('./bizplan-profile-schema.cjs');

// Assigned ISO 3166-1 alpha-2 codes only. Aggregates such as EU and World cannot be a country.
const COUNTRY_CODES = new Set(`
AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ
BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ
DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR
GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY
HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP
KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY
MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ
NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY
QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ
TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ
VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW
`.trim().split(/\s+/));

const ALIASES = new Map(Object.entries({
  '한국': 'KR', '대한민국': 'KR', 'south korea': 'KR', 'republic of korea': 'KR',
  '미국': 'US', usa: 'US', 'united states': 'US', 'united states of america': 'US',
  '일본': 'JP', japan: 'JP', '중국': 'CN', china: 'CN', '몽골': 'MN', mongolia: 'MN',
  '영국': 'GB', uk: 'GB', 'united kingdom': 'GB', '독일': 'DE', germany: 'DE',
  '프랑스': 'FR', france: 'FR', '캐나다': 'CA', canada: 'CA', '호주': 'AU', australia: 'AU',
  '인도': 'IN', india: 'IN', '베트남': 'VN', vietnam: 'VN',
}));

const METRICS = Object.freeze({
  marketSize: '시장 규모', growthRate: '시장 성장률', demand: '수요량',
});
const MAX_COUNTRIES = 5;
const MAX_SELECTION_ENTRIES = 64;

function fail(code, message) {
  throw Object.assign(new TypeError(message), { code });
}

function countryCode(value) {
  if (typeof value !== 'string' || value.length > 64) return null;
  const name = value.trim();
  if (/^[a-zA-Z]{2}$/.test(name) && COUNTRY_CODES.has(name.toUpperCase())) return name.toUpperCase();
  return ALIASES.get(name.toLowerCase()) || null;
}

function selectCountries(selection) {
  if (!Array.isArray(selection) || !selection.length) fail('COUNTRIES_REQUIRED', '조사할 나라를 선택하세요.');
  if (selection.length > MAX_SELECTION_ENTRIES) fail('COUNTRY_INPUT_LIMIT', '나라 선택 목록이 너무 깁니다.');
  const countries = new Set();
  for (const value of selection) {
    const code = countryCode(value);
    if (!code) fail('INVALID_COUNTRY', '선택한 나라를 확인할 수 없습니다.');
    countries.add(code);
    if (countries.size > MAX_COUNTRIES) fail('COUNTRY_LIMIT', '한 번에 다섯 나라까지 조사할 수 있습니다.');
  }
  return [...countries];
}

function profileScope(profile) {
  if (profile?.version !== 1) fail('INVALID_PROFILE', '사업계획서에서 추출한 프로필을 확인하세요.');
  // Use the extractor's fact validator on the two relevant fields. Prices, contacts and
  // source snippets from unrelated fields must never be copied into provider queries.
  const projection = emptyProfile();
  for (const key of ['industry', 'targetCustomers']) {
    const list = profile.fields?.[key];
    if (!Array.isArray(list) || !list.length || list.length > LIMITS.facts) {
      fail('INVALID_PROFILE', '사업계획서의 업종과 대상 고객 항목을 확인하세요.');
    }
    for (const fact of list) {
      if (typeof fact?.value !== 'string' || fact.value.length > LIMITS.value ||
          typeof fact.sourceSnippet !== 'string' || fact.sourceSnippet.length > LIMITS.snippet) {
        fail('INVALID_PROFILE', '사업계획서 항목의 값과 원문 근거를 확인하세요.');
      }
    }
    projection.fields[key] = list;
  }
  if (!validateProfile(projection)) fail('INVALID_PROFILE', '사업계획서 항목의 원문 근거를 확인하세요.');
  const values = key => [...new Set(projection.fields[key].filter(fact => fact.status === 'known').map(fact => fact.value))];
  const industries = values('industry');
  const targets = values('targetCustomers');
  if (!industries.length) fail('MISSING_INDUSTRY', '사업계획서에 조사할 업종을 입력하세요.');
  if (!targets.length) fail('MISSING_TARGET', '사업계획서에 대상 고객을 입력하세요.');
  return { industries, targets };
}

function queriesFor(industries, targets, countries) {
  const scope = `업종 ${industries.join(' / ')}, 대상 고객 ${targets.join(' / ')}`;
  return countries.flatMap(country => Object.entries(METRICS).map(([kind, label]) => ({
    country, kind, query: `국가 코드 ${country}, ${scope}. ${label}에 관한 기준 연도별 공개 통계를 찾는다.`,
  })));
}

function createPlan(profile, selectedCountries) {
  const countries = selectCountries(selectedCountries);
  const { industries, targets } = profileScope(profile);
  return { industries, targets, countries, queries: queriesFor(industries, targets, countries) };
}

function hasFields(object, keys) {
  return object !== null && typeof object === 'object' && !Array.isArray(object) &&
    Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));
}

function validTerms(list) {
  if (!Array.isArray(list) || !list.length || list.length > LIMITS.facts) return false;
  const seen = new Set();
  for (const term of list) {
    if (typeof term !== 'string' || !term.length || term.length > LIMITS.value || seen.has(term) ||
        normalizeText(term) !== term || !term.replaceAll('[가림]', '').trim()) return false;
    seen.add(term);
  }
  return true;
}

function isPlan(plan) {
  if (!hasFields(plan, ['industries', 'targets', 'countries', 'queries']) ||
      !validTerms(plan.industries) || !validTerms(plan.targets)) return false;
  const { countries, queries } = plan;
  if (!Array.isArray(countries) || !countries.length || countries.length > MAX_COUNTRIES ||
      new Set(countries).size !== countries.length || !Array.isArray(queries) ||
      queries.length !== countries.length * Object.keys(METRICS).length) return false;
  for (const country of countries) if (!COUNTRY_CODES.has(country)) return false;
  // A valid header cannot authorize a query for a different country or business.
  return queriesFor(plan.industries, plan.targets, countries).every((expected, index) => {
    const row = queries[index];
    return hasFields(row, ['country', 'kind', 'query']) && row.country === expected.country &&
      row.kind === expected.kind && row.query === expected.query;
  });
}

module.exports = { createPlan, isPlan };
