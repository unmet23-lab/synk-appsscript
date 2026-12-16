'use strict';
/*
 * 기획부 「시장 수요 조사관」의 실데이터 어댑터(기능줄_시장수요_설계.md 「조사 응답」).
 * - 세계은행 공개 통계(World Bank Open Data API v2)를 키 없이 읽는다. 요청 주소는 api.worldbank.org/v2 로만 고정한다.
 * - 증거의 출처(sourceUrl)는 API 주소가 아니라 사람이 여는 data.worldbank.org 지표 페이지다. 지표 하나에 페이지 하나다.
 * - 숫자는 세계은행이 내려준 원문 값 그대로다. 계산값(성장률 · 환산)은 엔진이 원문 행에서 셈하도록 estimates로만 건넨다.
 * - 업종 · 목표 고객과 실제로 맞는 공식 지표만 읽는다. 맞는 지표가 없으면 요청 없이 빈 결과를 돌려준다.
 * - 닫힌 응답(401/403 로그인, 402 유료)과 읽지 못한 응답은 수치 없이 접근 사유만 남긴다. 장애 때문에 수치를 하나도
 *   얻지 못하면 READER_NETWORK로 멈춰 이전 회차를 덮어쓰지 않는다.
 * - 인구 지표의 판정 기준: 인구 지표는 대상 고객의 모든 항목이 표준 어휘와 전체 일치할 때만 고른다. 표준 어휘에 없는 표현은 뜻이 지표와 같아도 고르지 않으며, 이것은 결함이 아니다. 결함은 두 가지뿐이다. 표준 어휘에 든 말이 지표의 모집단과 다른 경우, 그리고 표준 어휘가 아닌 입력에서 지표가 선택되는 경우.
 * - 만들 때는 아무 요청도 보내지 않는다. 같은 세션의 같은 요청은 메모리 캐시(TTL)로 답한다.
 */

const API_ORIGIN = 'https://api.worldbank.org';
const PAGE_ORIGIN = 'https://data.worldbank.org';
const COUNTRY = /^[A-Z]{2}$/;
const INDICATOR = /^[A-Z0-9_.]{3,40}$/;
const SERIES = /^[a-z0-9_-]{1,48}$/;
const MAX_INDICATORS = 8;
const CONCURRENCY = 3;

// 지표 정의. unit은 항상 배수 1의 기본 단위다. 환율의 단위는 나라마다 '<현지>/USD'로 정한다.
const INDICATORS = Object.freeze({
  'NE.CON.PRVT.CD': { kind: 'marketSize', unit: 'USD', label: '가계 최종 소비 지출' },
  'NY.GDP.MKTP.CD': { kind: 'marketSize', unit: 'USD', label: 'GDP' },
  'NY.GDP.MKTP.KD.ZG': { kind: 'growthRate', unit: '%', label: 'GDP 연간 성장률' },
  'NV.SRV.TOTL.CD': { kind: 'marketSize', unit: 'USD', label: '서비스업 부가가치' },
  'NV.SRV.TOTL.KD.ZG': { kind: 'growthRate', unit: '%', label: '서비스업 연간 성장률' },
  'NE.CON.PRVT.KD.ZG': { kind: 'growthRate', unit: '%', label: '가계 소비 연간 성장률' },
  'NV.IND.MANF.CD': { kind: 'marketSize', unit: 'USD', label: '제조업 부가가치' },
  'NV.IND.MANF.KD.ZG': { kind: 'growthRate', unit: '%', label: '제조업 연간 성장률' },
  'NV.AGR.TOTL.CD': { kind: 'marketSize', unit: 'USD', label: '농림어업 부가가치' },
  'NV.AGR.TOTL.KD.ZG': { kind: 'growthRate', unit: '%', label: '농림어업 연간 성장률' },
  'ST.INT.RCPT.CD': { kind: 'marketSize', unit: 'USD', label: '국제 관광 수입' },
  'SP.POP.TOTL': { kind: 'demand', unit: 'people', label: '총인구' },
  'SL.TLF.TOTL.IN': { kind: 'demand', unit: 'people', label: '경제활동인구' },
  'SP.POP.1564.TO': { kind: 'demand', unit: 'people', label: '15~64세 인구' },
  'SP.POP.0014.TO': { kind: 'demand', unit: 'people', label: '0~14세 인구' },
  'SP.POP.65UP.TO': { kind: 'demand', unit: 'people', label: '65세 이상 인구' },
  'SP.URB.TOTL': { kind: 'demand', unit: 'people', label: '도시 인구' },
  'SP.POP.TOTL.FE.IN': { kind: 'demand', unit: 'people', label: '여성 인구' },
  'PA.NUS.FCRF': { kind: 'exchangeRate', unit: null, label: '공식 환율(현지 통화/USD)' },
});
const FX = 'PA.NUS.FCRF';

// 엔진(office-market-demand-evidence.cjs)이 받는 통화만 둔다. 미국은 이미 달러라 환율을 읽지 않는다.
// 크로아티아는 2023년에 유로로 바꿔 최근 자료에도 쿠나가 섞이므로 두지 않는다.
const EURO = ['AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK'];
const COUNTRY_CURRENCY = Object.freeze({
  KR: 'KRW', JP: 'JPY', GB: 'GBP', CN: 'CNY', CA: 'CAD', AU: 'AUD', IN: 'INR', MN: 'MNT', VN: 'VND',
  ...Object.fromEntries(EURO.map(code => [code, 'EUR'])),
});

// 세계은행은 유로 도입 전 해의 환율을 옛 통화로 준다. 그 해의 값은 EUR/USD가 아니므로 쓰지 않는다.
const EURO_SINCE = { GR: 2001, SI: 2007, CY: 2008, MT: 2008, SK: 2009, EE: 2011, LV: 2014, LT: 2015 };

// 업종 → 산업 지표. 항목 하나가 표준 어휘(끝 꼬리말 하나는 떼고도 본다)와 전체 일치할 때만 부문을 고른다. 구체적인 부문을 앞에 둔다.
// 관광 수입은 외국인 방문객이 쓴 돈이라 관광 산업 자체를 가리키는 말에만 묶는다(호텔 · 숙박 · 항공은 두지 않는다).
const INDUSTRY_RULES = [
  { indicators: ['ST.INT.RCPT.CD'],
    words: ['관광', '여행', '인바운드 관광', '관광 서비스', 'tourism', 'travel', 'inbound tourism'] },
  { indicators: ['NV.AGR.TOTL.CD', 'NV.AGR.TOTL.KD.ZG'],
    words: ['농업', '농림어업', '농림수산', '임업', '어업', '축산', '수산', 'agriculture', 'farming', 'forestry', 'fishery'] },
  { indicators: ['NV.IND.MANF.CD', 'NV.IND.MANF.KD.ZG'],
    words: ['제조', '하드웨어', '전자제품', '전자부품', '반도체', '가전', '자동차', 'manufacturing', 'hardware', 'semiconductor'] },
  { indicators: ['NE.CON.PRVT.CD', 'NE.CON.PRVT.KD.ZG'],
    words: ['소매', '유통', '소비재', '전자상거래', '이커머스', '리테일', '생활용품', '외식', '음식점', '배달', '식음료',
      'retail', 'ecommerce', 'e-commerce', 'consumer', 'consumer goods'] },
  { indicators: ['NV.SRV.TOTL.CD', 'NV.SRV.TOTL.KD.ZG'],
    words: ['서비스', '교육', '교육 서비스', '소프트웨어', 'it', 'app', 'app development', '앱', '앱 개발', '플랫폼', '의료', '헬스', '헬스케어',
      '컨설팅', '금융', '물류', 'saas', 'service', 'services', 'education', 'software', 'platform', 'consulting', 'healthcare'] },
  { indicators: ['NY.GDP.MKTP.CD', 'NY.GDP.MKTP.KD.ZG'],
    words: ['거시경제', '국내총생산', 'gdp', '국가 경제', 'macroeconomy'] },
];
const INDUSTRY_TAILS = ['업', '산업', '업종', '업계', '분야', '시장', 'industry', 'sector'];

// 판정 기준: 인구 지표는 대상 고객의 모든 항목이 표준 어휘와 전체 일치할 때만 고른다. 표준 어휘에 없는 표현은 뜻이 지표와 같아도 고르지 않으며, 이것은 결함이 아니다. 결함은 두 가지뿐이다. 표준 어휘에 든 말이 지표의 모집단과 다른 경우, 그리고 표준 어휘가 아닌 입력에서 지표가 선택되는 경우.
// 생산가능인구는 통계청 경제활동인구조사에서 한때 15세 이상 전체를 가리켰지만 지금은 15~64세로 쓰는 것이 일반적이라 남긴다.
const TARGET_RULES = [
  { indicator: 'SP.POP.TOTL',
    words: ['전체 인구', '총인구', 'total population', 'entire population'] },
  { indicator: 'SL.TLF.TOTL.IN',
    words: ['경제활동인구', '노동력', '노동력 인구', 'labor force', 'labour force', 'total labor force'] },
  { indicator: 'SP.POP.1564.TO',
    words: ['15~64세', '15~64세 인구', '15세~64세', '생산연령인구', '생산가능인구', 'working-age population', 'ages 15-64'] },
  { indicator: 'SP.POP.0014.TO',
    words: ['0~14세', '0~14세 인구', '14세 이하', '15세 미만', '유소년 인구', 'ages 0-14', 'under 15'] },
  { indicator: 'SP.POP.65UP.TO',
    words: ['65세 이상', '65세 이상 인구', '만 65세 이상', '65세+', '65+', '고령인구', 'ages 65 and above', 'ages 65 and over', '65 and over'] },
  { indicator: 'SP.URB.TOTL',
    words: ['도시 인구', '도시 거주자', '도시 거주 인구', '도시민', 'urban population', 'urban residents'] },
  { indicator: 'SP.POP.TOTL.FE.IN',
    words: ['여성 인구', '전체 여성', '여성 전체', 'female population'] },
];

const fail = (code, message = code) => Object.assign(new Error(message), { code });

// 뜻을 바꾸지 않는 표기 차이만 없앤다. 다른 기호는 지우지 않고, 길이를 넘은 글은 자르지 않고 불일치(null)로 본다.
const MAX_RAW_LENGTH = 128;
function normalizeCanonical(text, { raw = MAX_RAW_LENGTH, canonical = Infinity } = {}) {
  if (typeof text !== 'string' || text.length > raw) return null;
  const value = text.normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/(?<=\d|세)[~〜∼–—-](?=\d)/g, '~');
  return value && value.length <= canonical ? value : null;
}

// 표준 어휘 → Map<정규화 문자열, 값>. 한 낱말이 두 번 들어가면 모듈을 읽을 때 바로 멈춘다.
function vocabulary(rules, valueOf) {
  const map = new Map();
  let canonical = 0;
  for (const rule of rules) for (const word of rule.words) {
    const key = normalizeCanonical(word);
    if (key === null || map.has(key)) throw fail('INVALID_VOCABULARY', 'INVALID_VOCABULARY ' + word);
    map.set(key, valueOf(rule));
    canonical = Math.max(canonical, key.length);
  }
  return { map, limits: { raw: MAX_RAW_LENGTH, canonical } };
}
const TARGETS = vocabulary(TARGET_RULES, rule => rule.indicator);
const INDUSTRIES = vocabulary(INDUSTRY_RULES, rule => rule.indicators);
// 업종은 꼬리말만큼 길어질 수 있다
const TAIL = Math.max(...INDUSTRY_TAILS.map(tail => tail.length));
const INDUSTRY_LIMITS = { raw: MAX_RAW_LENGTH, canonical: INDUSTRIES.limits.canonical + TAIL };

// 모든 항목이 같은 지표 하나로 풀릴 때만 그 지표다
function targetIndicator(targets) {
  if (!Array.isArray(targets) || !targets.length) return null;
  let found = null;
  for (const item of targets) {
    const code = TARGETS.map.get(normalizeCanonical(item, TARGETS.limits));
    if (!code || (found && found !== code)) return null;
    found = code;
  }
  return found;
}

// 업종은 항목마다 독립이라 합집합이다. 어휘에 없는 항목은 건너뛴다.
function industrySectors(industries) {
  const found = new Set();
  for (const item of Array.isArray(industries) ? industries : []) {
    const key = normalizeCanonical(item, INDUSTRY_LIMITS);
    if (key === null) continue;
    // 원문 그대로와 꼬리말 하나를 뗀 꼴을 본다. '수산업'은 '업'을 떼야 맞으므로 걸리는 꼬리말을 하나씩 따로 시험한다.
    for (const tail of ['', ...INDUSTRY_TAILS]) {
      const sector = key.endsWith(tail) && INDUSTRIES.map.get(key.slice(0, key.length - tail.length));
      if (sector) found.add(sector);
    }
  }
  return INDUSTRY_RULES.map(rule => rule.indicators).filter(sector => found.has(sector));
}

// 업종 · 목표 고객 · 나라로 읽을 지표를 고른다(총 8개 이내). 맞은 업종마다 첫 지표부터 고르게 담아 복합 업종의 한쪽이 잘리지
// 않게 한다. 환율은 환산할 달러 금액이 있을 때만 붙인다. 맞는 지표가 없으면 빈 배열이다.
function selectIndicators({ country, industries, targets } = {}) {
  const sectors = industrySectors(industries);
  const target = targetIndicator(targets);
  const demand = target ? [target] : [];
  const fx = typeof country === 'string' && COUNTRY_CURRENCY[country] ? [FX] : [];
  const industry = [0, 1].flatMap(rank => sectors.map(indicators => indicators[rank]).filter(Boolean))
    .slice(0, MAX_INDICATORS - demand.length - fx.length);
  const amounts = industry.some(code => INDICATORS[code].kind === 'marketSize');
  return [...industry, ...demand, ...(amounts ? fx : [])];
}

const slugOf = (code, country) => code === FX ? 'fx_usd_' + COUNTRY_CURRENCY[country].toLowerCase() : code.toLowerCase().replace(/[^a-z0-9]+/g, '_');
const unitOf = (code, country) => code === FX ? COUNTRY_CURRENCY[country] + '/USD' : INDICATORS[code].unit;
const pageUrl = (code, country, year = null) => PAGE_ORIGIN + '/indicator/' + code + '?locations=' + country +
  (year !== null ? '&end=' + year + '&start=' + year : '');
// 환율은 발표가 늦은 지표(국제 관광 수입 등)의 해까지 닿도록 길게 받고, 그래도 빠진 해는 그 해만 따로 받는다.
const apiUrl = (code, country, year = null) => API_ORIGIN + '/v2/country/' + country + '/indicator/' + code + '?format=json' +
  (year !== null ? '&date=' + year : code === FX ? '&per_page=20&mrv=15' : '&per_page=10&mrv=5');

// 정상 응답은 [메타, 자료[] | null]이다. 세계은행은 오류도 HTTP 200으로 [{message:[…]}]처럼 내려준다.
const isData = json => Array.isArray(json) && json.length >= 2 && json[0] !== null && typeof json[0] === 'object' &&
  !json[0].message && (json[1] === null || Array.isArray(json[1]));

// 세계은행 응답 [메타, 자료[]]에서 이 나라 · 이 지표의 null 아닌 유한 값만 연도 오름차순으로 꺼낸다.
// 오류 꼴([{message:[…]}])이나 자료 없음(null)은 빈 배열이다. 같은 해가 둘이면 처음 것을 쓴다.
function parseWorldBankResponse(json, { country, indicator } = {}) {
  if (!isData(json) || !json[1]) return [];
  const byYear = new Map();
  for (const entry of json[1].slice(0, 1000)) {
    if (!entry || typeof entry !== 'object') continue;
    if (country && entry.country?.id !== undefined && entry.country.id !== country) continue;
    if (indicator && entry.indicator?.id !== undefined && entry.indicator.id !== indicator) continue;
    const year = typeof entry.date === 'string' && /^[0-9]{4}$/.test(entry.date) ? Number(entry.date) :
      Number.isInteger(entry.date) ? entry.date : null;
    const value = entry.value;
    if (year === null || year < 1900 || year > 2100 || typeof value !== 'number' || !Number.isFinite(value)) continue;
    if (Math.abs(value) > Number.MAX_SAFE_INTEGER || byYear.has(year)) continue;
    byYear.set(year, value);
  }
  return [...byYear.entries()].sort((a, b) => a[0] - b[0]).map(([year, value]) => ({ year, value }));
}

function discard(response) {
  try { response.body?.cancel?.()?.catch?.(() => {}); } catch { /* 이미 닫힌 본문 */ }
}

async function readBody(response, maxBytes) {
  const declared = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    discard(response);
    throw fail('TOO_LARGE');
  }
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) throw fail('TOO_LARGE');
        chunks.push(value);
      }
    } catch (error) {
      reader.cancel().catch(() => {});
      throw error;
    }
    return Buffer.concat(chunks.map(chunk => Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)), total);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > maxBytes) throw fail('TOO_LARGE');
  return buffer;
}

function accessFor(status) {
  if (status === 401 || status === 403) return 'login';
  if (status === 402) return 'paywall';
  return 'unknown';
}

function createMarketDemandReader({ fetchImpl = null, timeoutMs = 12000, maxBytes = 512 * 1024,
  cacheTtlMs = 10 * 60 * 1000, maxCacheEntries = 128, now = Date.now } = {}) {
  const cache = new Map();

  function cached(url) {
    const hit = cache.get(url);
    if (!hit) return null;
    if (now() - hit.at >= cacheTtlMs) { cache.delete(url); return null; }
    return hit.value;
  }
  function remember(url, value) {
    if (maxCacheEntries <= 0 || cacheTtlMs <= 0) return;
    cache.delete(url);
    cache.set(url, { at: now(), value });
    while (cache.size > maxCacheEntries) cache.delete(cache.keys().next().value);
  }

  // 지표 하나를 읽는다. 결과는 {network:true}(연결 실패 · 시간 초과), {status, blocked:true}(401 · 402 · 403),
  // {status, transient:true}(그 밖의 실패 · 읽지 못한 본문), {status:200, points}(정상) 중 하나다. 정상만 기억한다.
  async function fetchIndicator(code, country, year = null) {
    if (!COUNTRY.test(country) || !INDICATOR.test(code) || (year !== null && !Number.isInteger(year))) throw fail('INVALID_REQUEST');
    const url = apiUrl(code, country, year);
    const hit = cached(url);
    if (hit) return hit;
    const doFetch = fetchImpl || globalThis.fetch;
    if (typeof doFetch !== 'function') return { network: true };
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(fail('TIMEOUT')); }, timeoutMs);
    });
    let response;
    const fetchPromise = Promise.resolve().then(() => doFetch(url, { method: 'GET', redirect: 'error', signal: controller.signal,
      headers: { accept: 'application/json' } }));
    fetchPromise.catch(() => {});
    try {
      response = await Promise.race([fetchPromise, timeout]);
    } catch {
      clearTimeout(timer);
      timeout.catch(() => {});
      return { network: true };
    }
    try {
      if (!response || typeof response.status !== 'number') return { network: true };
      // 다른 출처(호스트 · 프로토콜)로 넘어간 응답은 세계은행의 수치가 아니다.
      if (typeof response.url === 'string' && response.url) {
        let origin = null;
        try { origin = new URL(response.url).origin; } catch { origin = null; }
        if (origin !== API_ORIGIN || response.redirected === true) {
          discard(response);
          return { network: true };
        }
      }
      if (response.status !== 200) {
        discard(response);
        return accessFor(response.status) === 'unknown' ? { status: response.status, transient: true } :
          { status: response.status, blocked: true };
      }
      let json;
      try {
        const bodyPromise = readBody(response, maxBytes);
        bodyPromise.catch(() => {});
        const body = await Promise.race([bodyPromise, timeout]);
        json = JSON.parse(body.toString('utf8'));
      } catch (error) {
        if (error?.code === 'TIMEOUT') return { network: true };
        if (error?.code === 'TOO_LARGE') controller.abort();
        return { status: 200, transient: true, unread: true };
      }
      if (!isData(json)) return { status: 200, transient: true, unread: true };
      const value = { status: 200, points: parseWorldBankResponse(json, { country, indicator: code }) };
      remember(url, value);
      return value;
    } finally {
      clearTimeout(timer);
      timeout.catch(() => {});
    }
  }

  async function readAll(requests, country) {
    const results = new Array(requests.length);
    let next = 0;
    async function worker() {
      while (next < requests.length) {
        const index = next++;
        results[index] = await fetchIndicator(requests[index].code, country, requests[index].year);
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, requests.length) }, worker));
    return results;
  }

  return async function readCountry({ country, industries, targets } = {}) {
    if (typeof country !== 'string' || !COUNTRY.test(country)) throw fail('INVALID_COUNTRY');
    const codes = selectIndicators({ country, industries, targets });
    if (!codes.length) return { country, pages: [] };
    const results = await readAll(codes.map(code => ({ code })), country);

    // 최신 달러 금액의 해에 환율이 빠졌으면 그 해만 보충해 받는다. 옛 통화 시절의 해와 환산할 수 없는 금액은 묻지 않는다.
    const rates = new Map(); // 연도 → 쓸 수 있는 환율
    const keepRates = list => { for (const p of list) if (p.value > 0) rates.set(p.year, p.value); };
    const ownCurrency = year => COUNTRY_CURRENCY[country] !== 'EUR' || year >= (EURO_SINCE[country] ?? 1999);
    const rateOf = year => ownCurrency(year) ? rates.get(year) ?? null : null;
    const unread = []; // 읽지 못한 보충 조회 {year, status}
    const base = codes.includes(FX) ? results[codes.indexOf(FX)].points : null;
    if (base) {
      keepRates(base);
      const missing = new Set();
      codes.forEach((code, index) => {
        const latest = INDICATORS[code].kind === 'marketSize' ? results[index].points?.at(-1) : null;
        if (latest && latest.value >= 0 && ownCurrency(latest.year) && !rates.has(latest.year)) missing.add(latest.year);
      });
      const years = [...missing];
      (await readAll(years.map(year => ({ code: FX, year })), country)).forEach((extra, index) => {
        if (extra.points) keepRates(extra.points);
        else unread.push({ year: years[index], status: extra.status });
      });
    }

    const pages = [];
    const amounts = []; // 달러 금액의 최신값 {slug, year, value}
    const estimates = [];
    codes.forEach((code, index) => {
      const result = results[index];
      const sourceUrl = pageUrl(code, country);
      if (result.network) {
        pages.push({ country, sourceUrl, access: 'unknown' });
        return;
      }
      if (!result.points) {
        pages.push({ country, sourceUrl, access: accessFor(result.status), httpStatus: result.status });
        return;
      }
      const slug = slugOf(code, country);
      const unit = unitOf(code, country);
      const { kind } = INDICATORS[code];
      if (code === FX) { // 환율은 목록의 마지막이라 환산할 금액이 이미 모여 있다
        const observations = [];
        for (const { slug: amount, year, value } of amounts) {
          const rate = rateOf(year);
          if (rate === null || value * rate > Number.MAX_SAFE_INTEGER) continue;
          // 키는 연도도 순번도 아닌 쓰임새다. 금액이나 환율의 해가 바뀌어도 환산식의 입력이 그대로라 지난 회차와 비교된다
          const seriesId = 'fx_for_' + amount;
          observations.push({ seriesId, metricId: slug, kind, year, value: rate, unit });
          estimates.push({ seriesId: amount + '_local', kind: 'marketSize', operation: 'convert', inputs: [amount + '_latest', seriesId] });
        }
        if (observations.length) pages.push({ country, sourceUrl, access: 'public', httpStatus: 200, observations });
        // 읽지 못한 해는 다른 해의 환율이 있어도 그 해의 페이지로 남긴다. 값이 없는 해(정상 응답)와 구별된다.
        for (const { year, status } of unread) {
          pages.push({ country, sourceUrl: pageUrl(code, country, year), access: accessFor(status), ...(status ? { httpStatus: status } : {}) });
        }
        return;
      }
      const points = result.points.slice(-2);
      if (!points.length) return; // 이 나라에 그 지표가 없다. 지어내지 않고 넘긴다
      const observations = [];
      const [previous, latest] = points.length === 2 ? points : [null, points[0]];
      if (previous) observations.push({ seriesId: slug + '_prev', metricId: slug, kind, year: previous.year, value: previous.value, unit });
      observations.push({ seriesId: slug + '_latest', metricId: slug, kind, year: latest.year, value: latest.value, unit });
      pages.push({ country, sourceUrl, access: 'public', httpStatus: 200, observations });
      if (kind !== 'growthRate' && previous && previous.value > 0 && latest.value >= 0) {
        estimates.push({ seriesId: slug + '_yoy', kind: 'growthRate', operation: 'growth', inputs: [slug + '_prev', slug + '_latest'] });
      }
      if (kind === 'marketSize' && latest.value >= 0) amounts.push({ slug, ...latest });
    });

    // 장애가 섞여 수치를 하나도 얻지 못한 회차는 저장하지 않는다. 명시적으로 닫힌 자료는 장애가 아니라 조사 결과다.
    if (results.some(r => r.network || r.transient) && !results.some(r => r.blocked) && !pages.some(p => p.access === 'public')) {
      throw fail('READER_NETWORK', '세계은행 공개 통계를 읽지 못했습니다.');
    }
    for (const est of estimates) if (!SERIES.test(est.seriesId)) throw fail('INVALID_SERIES');
    return estimates.length ? { country, pages, estimates } : { country, pages };
  };
}

module.exports = { createMarketDemandReader, selectIndicators, parseWorldBankResponse, normalizeCanonical, COUNTRY_CURRENCY, INDICATORS,
  INDUSTRY_RULES, TARGET_RULES, PAGE_ORIGIN };
