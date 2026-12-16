/* 기획부 「시장 수요 조사관」 화면의 줄 자료(기능줄_시장수요_설계.md, 화면 연결 12-03). DOM이 없다.
   본체 판(office-feature-market-demand-host.cjs snapshot): { countries, plan:{ready, industries, targets}, latest:{snapshot, diff, recovery?}|null, broken, readerReady, running }.
   숫자는 본체가 받아들인(accepted) 값만 쓴다. 읽지 못한 페이지는 「미확인」과 그 까닭을, 받아들이지 않은 값은 「보류」와 그 까닭을 그대로 보인다(거짓 숫자 0) */

import { linkOpenable } from './source-link-model.mjs';

export const MARKET_FEATURE = 'market-demand';
export const attachesMarketDemand = dept => String(dept?.name || '') === '기획부';
/* 나라 고르기(1~5개). 이름은 본체의 나라 별칭(office-market-demand-plan.cjs ALIASES)에 있는 한국어 이름이다 */
export const MARKET_COUNTRIES = Object.freeze([['한국', 'KR'], ['미국', 'US'], ['일본', 'JP'], ['중국', 'CN'], ['베트남', 'VN'], ['몽골', 'MN'],
  ['영국', 'GB'], ['독일', 'DE'], ['프랑스', 'FR'], ['캐나다', 'CA'], ['호주', 'AU'], ['인도', 'IN']]);
export const MARKET_MAX = 5;
const NAME_OF = new Map(MARKET_COUNTRIES.map(([n, c]) => [c, n]));
const CODE_OF = new Map(MARKET_COUNTRIES.map(([n, c]) => [n, c]));
export const countryName = code => NAME_OF.get(code) || String(code || '');
export const KIND_WORD = Object.freeze({ marketSize: '시장 규모', growthRate: '성장률', demand: '수요' });
const UNIT_WORD = Object.freeze({ KRW: '원', USD: '달러', JPY: '엔', EUR: '유로', CNY: '위안', MNT: '투그릭', GBP: '파운드', CAD: '캐나다 달러', AUD: '호주 달러', INR: '루피', VND: '동',
  people: '명', households: '가구', businesses: '개사', units: '개', requests: '건', '%': '%', pp: '%포인트' });
export const unitWord = u => UNIT_WORD[u] ?? String(u || '');
const ACCESS_WORD = Object.freeze({ paywall: '유료 구독 페이지라 읽지 않았습니다', login: '로그인이 필요한 페이지라 읽지 않았습니다', unknown: '열어 볼 수 있는지 확인하지 못했습니다' });
const HELD_WORD = Object.freeze({
  invalid_kind: '어떤 지표인지 알 수 없었습니다', missing_source: '원문 주소가 없었습니다', missing_year: '기준 연도가 없었습니다', invalid_unit: '단위가 맞지 않았습니다',
  invalid_value: '값을 숫자로 읽지 못했습니다', missing_calculation: '추정 값인데 산식이 없었습니다', invalid_calculation: '산식을 확인하지 못했습니다',
  invalid_operand: '산식의 값이 맞지 않았습니다', incompatible_units: '산식의 단위가 서로 달랐습니다', incompatible_years: '산식의 연도가 서로 달랐습니다',
  incompatible_series: '산식의 자료 계열이 서로 달랐습니다', incompatible_source: '산식의 원문이 맞지 않았습니다', invalid_result: '계산한 값이 범위를 벗어났습니다',
  result_mismatch: '적힌 값과 계산한 값이 달랐습니다', scaled_value: '배수가 붙은 값이라 그대로 쓰지 않았습니다',
});
/* 미확인 · 보류의 까닭 한 줄 */
export function marketReason(e) {
  if (!e) return '';
  if (e.status === 'unverified') { const r = String(e.reason || ''), op = r.startsWith('operand_'); return (op ? '산식에 쓴 페이지가 ' : '') + (ACCESS_WORD[op ? r.slice(8) : r] || '읽지 않았습니다'); }
  if (e.status === 'held') return HELD_WORD[e.reason] || '값을 확인하지 못해 쓰지 않았습니다';
  return '';
}
export const MARKET_CODE_SAY = Object.freeze({
  NOT_CONFIGURED: '숫자를 가져올 공개 통계 연결을 준비하고 있습니다. 연결되면 이 화면에서 바로 조사할 수 있습니다.',
  COUNTRIES_REQUIRED: '조사할 나라를 하나 이상 골라 주세요.', PLAN_CHANGED: '사업계획서가 바뀌었습니다. 바뀐 빈 칸으로 다시 대조해 주세요.', NO_PLAN: '사업계획서를 먼저 넣어 주세요. 업종과 목표 고객을 계획서에서 읽습니다.',
  BUSY: '이미 조사하고 있습니다.', SNAPSHOT_CORRUPT: '저장된 조사 기록이 손상되었습니다. 새로 시작하거나 손상 기록을 둔 채 다시 조사해 주세요.',
  SNAPSHOT_TOO_LARGE: '자료가 너무 많아 저장하지 못했습니다. 나라를 줄여 다시 조사해 주세요.', INVALID_COUNTRY: '고른 나라를 확인할 수 없습니다.',
  COUNTRY_LIMIT: '한 번에 다섯 나라까지 조사할 수 있습니다.', NOT_FOUND: '아직 조사한 기록이 없습니다.', AUTH_CHANGED: '계정이 바뀌어 멈췄습니다.',
  NOT_ALLOWED: '이 계정에서는 쓸 수 없습니다.', NOT_AVAILABLE: '이 판에서는 쓸 수 없습니다.', VALUE: '고른 값을 확인해 주세요.',
  // 출처 페이지 열기(본체가 세계은행 지표 페이지인지 보고 기본 브라우저로 연다)
  OFF_SOURCE: '세계은행 통계 페이지가 아니라 열지 않았습니다.', OPEN_FAILED: '출처 페이지를 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
});
/* 출처 페이지 열기에서 줄을 찾지 못한 때(그사이 다시 조사해 회차가 바뀜). 「아직 조사한 기록이 없습니다」와 나눠 말한다 */
export const MARKET_SOURCE_GONE = '그사이 다시 조사해 자료가 바뀌었습니다. 새 결과에서 다시 눌러 주세요.';
export const marketCodeSay = code => (code && Object.hasOwn(MARKET_CODE_SAY, code) ? MARKET_CODE_SAY[code] : '하지 못했습니다. 잠시 뒤 다시 해 주세요.');

/* 저장된 나라(한국어 이름)를 화면의 고르기 값(나라 코드)으로 바꾼다. 모르는 이름은 버린다 */
export function marketPicked(countries) {
  return [...new Set((Array.isArray(countries) ? countries : []).map(c => CODE_OF.get(String(c).trim()) || (NAME_OF.has(String(c).trim().toUpperCase()) ? String(c).trim().toUpperCase() : null)).filter(Boolean))].slice(0, MARKET_MAX);
}
export const marketNames = codes => codes.map(c => NAME_OF.get(c)).filter(Boolean);

/* 숫자는 천 단위 쉼표, 소수는 그대로 */
export function marketNumber(v) {
  const s = String(v ?? '');
  if (!/^-?\d+(?:\.\d+)?(?:e-?\d+)?$/i.test(s)) return s;
  if (/e/i.test(s)) return s;
  const [w, f] = s.split('.'), neg = w.startsWith('-'), d = neg ? w.slice(1) : w;
  return (neg ? '-' : '') + d.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f ? '.' + f : '');
}
/* 직전 조사 대비 변화(본체 compare의 delta). 성장률의 차이는 %포인트로 쓴다 */
export function marketDelta(delta) {
  if (!delta || !Number.isFinite(Number(delta.value))) return '';
  const v = Number(delta.value), sign = v > 0 ? '+' : v < 0 ? '−' : '±';
  return sign + marketNumber(String(Math.abs(v))) + (delta.unit === 'pp' ? '%포인트' : delta.unit === '%' ? '%' : ' ' + unitWord(delta.unit));
}

/* 화면의 단계 */
export function marketStage(snap) {
  if (!snap) return 'loading';
  if (snap.ok === false) return 'error';
  if (snap.running) return 'run';
  if (snap.broken) return 'broken';
  if (!snap.latest) return 'start';
  return 'result';
}

/* 결과 표: 나라별 묶음. 줄마다 지표 · 값 · 기준 연도 · 원문/추정 · 변화 · 미확인 사유 */
/* 출처 페이지 열기 단추를 세울 주소. 본체 open은 세계은행 지표 페이지(조사기가 실제로 읽은 곳, office-market-demand-reader.cjs PAGE_ORIGIN)를
   본체가 여는 꼴(source-link-model.mjs)일 때만 기본 브라우저로 연다. 다른 곳의 주소는 눌러도 열리지 않으니 단추를 세우지 않는다 */
export const MARKET_OPEN_HOSTS = Object.freeze(['data.worldbank.org']);
const marketOpenable = u => linkOpenable(u, MARKET_OPEN_HOSTS);
/* 출처 페이지 열기 단추의 값(줄 열쇠 「나라/지표」, 산식 원문이면 「#차례」)을 본체 open의 칸으로. 꼴이 맞지 않으면 null */
export function marketOpenArgs(arg, revision) {
  const m = /^([A-Z]{2})\/([a-z0-9_-]{1,48})(?:#(\d{1,2}))?$/.exec(String(arg || ''));
  if (!m || !Number.isSafeInteger(revision) || revision < 1) return null;
  return { revision, country: m[1], seriesId: m[2], ...(m[3] === undefined ? {} : { operand: Number(m[3]) }) };
}
export function marketGroups(snap) {
  const s = snap?.latest?.snapshot, diff = snap?.latest?.diff;
  if (!s || !Array.isArray(s.rows)) return [];
  const changes = new Map((Array.isArray(diff?.changes) ? diff.changes : []).map(c => [c.country + '/' + c.seriesId, c]));
  const order = Array.isArray(s.plan?.countries) ? s.plan.countries : [...new Set(s.rows.map(r => r.country))];
  return order.map(country => ({ country, name: countryName(country), rows: s.rows.filter(r => r.country === country).map(r => {
    const e = r.evidence || {}, c = changes.get(country + '/' + r.seriesId);
    const key = country + '/' + r.seriesId;
    // canOpen: 출처 페이지 열기 단추를 세울 https 주소인가(본체 open이 같은 줄의 주소를 다시 꺼내 연다)
    if (e.status !== 'accepted') {
      return { key, status: e.status === 'unverified' ? 'unverified' : 'held', kind: KIND_WORD[e.kind] || '자료', year: e.year || null,
        tag: e.status === 'unverified' ? '미확인' : '보류', reason: marketReason(e), url: e.sourceUrl || '', canOpen: marketOpenable(e.sourceUrl) };
    }
    const estimate = e.label === '추정';
    return { key, status: 'accepted', kind: KIND_WORD[e.kind] || '자료', value: marketNumber(String(e.value)), unit: unitWord(e.unit), year: e.year,
      tag: estimate ? '추정' : '원문', estimate, url: e.sourceUrl || '', canOpen: marketOpenable(e.sourceUrl),
      formula: estimate ? String(e.calculation?.formula || '') : '',
      operands: estimate ? (e.calculation?.operands || []).map(o => ({ year: o.year, value: marketNumber(String(o.value)), unit: unitWord(o.unit), url: o.sourceUrl || '', canOpen: marketOpenable(o.sourceUrl) })) : [],
      delta: c?.type === 'changed' ? marketDelta(c.delta) : c?.type === 'added' ? '새로 찾음' : '',
      // 계획서 출처 칸 대조에 쓸 이 줄의 실제 값. 어느 칸(field · n)에 붙일지는 계획서의 빈 칸(plan.gaps)에서 방이 고른다
      slot: { country, seriesId: r.seriesId, kind: e.kind, year: e.year, value: e.value, unit: e.unit, label: e.label,
        ...(r.operation === 'growth' && e.calculation?.operands?.[0]?.year ? { startYear: e.calculation.operands[0].year } : {}) } };
  }) }));
}
/* 직전 조사와 견준 한 줄 */
export function marketDiffLine(snap) {
  const d = snap?.latest?.diff;
  if (!d) return '';
  if (snap.latest.recovery || d.status === 'recovered') return '손상된 기록을 옆에 두고 새로 조사했습니다.';
  if (d.status === 'first') return '첫 조사입니다. 다음 조사부터 바뀐 값을 비교합니다.';
  if (d.status === 'scope_changed') return '업종이나 목표 고객이 바뀌어 지난 조사와 비교하지 않았습니다.';
  const changes = Array.isArray(d.changes) ? d.changes : [];
  const n = changes.filter(c => c.type === 'changed').length, added = changes.filter(c => c.type === 'added').length;
  if (n && added) return `지난 조사와 비교해 바뀐 값이 ${n}개, 새 지표가 ${added}건입니다.`;
  if (n) return `지난 조사와 비교해 바뀐 값이 ${n}개입니다.`;
  if (added) return `새 지표 ${added}건을 찾았습니다.`;
  return '지난 조사와 같은 값입니다.';
}
/* 계획서의 빈 [출처] 칸(본체 plan.gaps: [{field, n, text}]). 칸 꼴이 맞는 것만 남긴다 */
export function marketGaps(plan) {
  return (Array.isArray(plan?.gaps) ? plan.gaps : []).filter(g => g && typeof g.field === 'string' && /^[a-z0-9.]{1,48}$/.test(g.field) && Number.isSafeInteger(g.n) && g.n >= 1 && g.n <= 999)
    .map(g => ({ field: g.field, n: g.n, text: typeof g.text === 'string' ? g.text : '' }));
}
/* 결과 제목: 조사한 나라 수와 숫자를 확인한 나라를 섞지 않는다 */
export function marketTitle(groups) {
  const found = groups.filter(g => g.rows.some(r => r.status === 'accepted'));
  const total = found.reduce((n, g) => n + g.rows.filter(r => r.status === 'accepted').length, 0);
  if (!total) return `${groups.length}개 나라를 조사했지만 확인한 숫자는 아직 없습니다.`;
  if (found.length === groups.length) return `${groups.length}개 나라를 조사해 모두에서 숫자 ${total}개를 확인했습니다.`;
  return `${groups.length}개 나라를 조사해 ${found.map(g => g.name).join(', ')} ${found.length}곳에서 숫자 ${total}개를 확인했습니다.`;
}
/* 부서 줄의 기능 줄 */
export function marketTaskLine(task) {
  return task ? { line: '나라별 시장 수요를 조사했습니다', when: '열어 보기' } : { line: '나라별 시장 규모와 성장률, 수요를 원문과 함께 모읍니다', when: '시작' };
}
