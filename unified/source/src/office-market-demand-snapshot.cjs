'use strict';

const { isDeepStrictEqual } = require('node:util');
const { createHash } = require('node:crypto');
const { ID } = require('./site-visits.cjs');
const { isPlan } = require('./office-market-demand-plan.cjs');
const { normalizeEvidence, isEvidenceRow, decimalDifference, publicAccess, roundForCitation } = require('./office-market-demand-evidence.cjs');

const MAX_ROWS = 96; // per country, including rate inputs and calculated rows
const operations = ['sum', 'growth', 'convert'];
const observationFields = new Set(['seriesId', 'metricId', 'kind', 'year', 'value', 'unit', 'scale', 'estimated', 'label', 'calculation']);
// A multiplier, currency or unit qualifier at any level may change what a
// number means. Only these keys are understood; anything else stops the run.
const responseFields = new Set(['country', 'pages', 'estimates']);
const pageFields = new Set(['country', 'sourceUrl', 'access', 'paywalled', 'paywall', 'loginRequired',
  'httpStatus', 'bodyAvailable', 'observations', 'scale']);
const rowFields = ['country', 'seriesId', 'metricId', 'operation', 'inputs', 'evidence'];
const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 48 && !/[^a-z0-9_-]/.test(id);
const validMember = member => typeof member === 'string' && ID.test(member);
const keyOf = row => row.country + '/' + row.seriesId;
const fail = code => Object.assign(new Error(code), { code });
const unknownKey = (obj, known) => Object.keys(obj).some(k => !known.has(k));

function arrayWithin(values, min, max) {
  return Array.isArray(values) && values.length >= min && values.length <= max;
}

function exactKeys(obj, keys) {
  return obj !== null && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
}

// An estimate can only cite original observations from this country's response.
// References are retained even when an input was unavailable.
function derive(rows, kind, operation, inputs) {
  if (!operations.includes(operation) || !arrayWithin(inputs, 2, operation === 'sum' ? 16 : 2) ||
      new Set(inputs).size !== inputs.length) throw fail('INVALID_RECIPE');
  const operands = [];
  for (const id of inputs) {
    const row = validId(id) && rows.get(id);
    if (!row || row.operation !== null) throw fail('INVALID_RECIPE');
    operands.push({ ...row.evidence, metricId: row.metricId });
  }
  // Surface the actual blocked source, independently of the order of a sum.
  const blocked = ['paywall', 'login', 'unknown'].map(access => operands.find(o => o.access === access)).find(Boolean);
  const basis = blocked ?? operands[operation === 'growth' ? 1 : 0];
  return normalizeEvidence({ kind, access: basis.access, sourceUrl: basis.sourceUrl, year: basis.year,
    calculation: { operation, operands } });
}

function countryRows(country, result) {
  if (result?.country !== country || unknownKey(result, responseFields) || !arrayWithin(result.pages, 0, 32) ||
      !arrayWithin(result.estimates === undefined ? [] : result.estimates, 0, MAX_ROWS)) throw fail('INVALID_RESPONSE');
  const rows = new Map();
  const sources = new Set();
  function add(seriesId, evidence, operation = null, inputs = [], metricId = null) {
    if (!validId(seriesId) || rows.has(seriesId) || rows.size >= MAX_ROWS) throw fail('INVALID_SERIES');
    rows.set(seriesId, { country, seriesId, metricId, operation, inputs, evidence });
  }
  for (const [index, page] of result.pages.entries()) {
    if (page?.country !== country || unknownKey(page, pageFields)) throw fail('INVALID_PAGE');
    const access = publicAccess(page);
    const observations = access !== 'public' && page.observations === undefined ? [] : page.observations;
    if (!arrayWithin(observations, 0, MAX_ROWS - rows.size)) throw fail('INVALID_PAGE');
    const pageEvidence = normalizeEvidence({ sourceUrl: page.sourceUrl, access });
    const address = pageEvidence.sourceUrl?.split('#', 1)[0];
    if (address && sources.has(address)) throw fail('DUPLICATE_PAGE');
    if (address) sources.add(address);
    if (!observations.length && access !== 'public') {
      // A blocked report may not disclose a single metric, including its year.
      const suffix = address ? createHash('sha256').update(address).digest('hex').slice(0, 24) : String(index);
      add('unread-' + suffix, pageEvidence);
    }
    for (const obs of observations) {
      if (!obs || typeof obs !== 'object') throw fail('INVALID_SERIES');
      // The page adapter owns the access verdict and URL. A number extracted
      // from the body cannot authorize itself or substitute a different page.
      const raw = { kind: obs.kind, sourceUrl: page.sourceUrl, access };
      let metricId = null;
      if (access === 'public') {
        // An undeclared qualifier (country, currency, access, etc.) may change
        // what the number means. Require the adapter to resolve it explicitly.
        if (unknownKey(obs, observationFields)) throw fail('INVALID_SERIES');
        metricId = obs.metricId ?? null;
        if (metricId !== null && !validId(metricId)) throw fail('INVALID_SERIES');
        raw.year = obs.year;
        raw.unit = obs.unit;
        raw.scale = page.scale !== undefined && page.scale !== 1 ? page.scale : obs.scale;
        raw.value = obs.value;
        raw.estimated = (obs.estimated !== undefined && obs.estimated !== false) ||
          obs.calculation != null || (obs.label !== undefined && obs.label !== '원문');
      }
      const evidence = normalizeEvidence(raw);
      add(obs.seriesId, evidence, null, [], metricId);
    }
  }
  for (const recipe of result.estimates || []) {
    if (!exactKeys(recipe, ['seriesId','kind','operation','inputs'])) throw fail('INVALID_RECIPE');
    if (!arrayWithin(recipe.inputs, 2, 16) || !recipe.inputs.every(validId)) throw fail('INVALID_RECIPE');
    const inputs = [...recipe.inputs];
    if (recipe.operation === 'sum') inputs.sort();
    const evidence = derive(rows, recipe.kind, recipe.operation, inputs);
    add(recipe.seriesId, evidence, recipe.operation, inputs);
  }
  return [...rows.values()];
}

function isSnapshot(s) {
  if (!exactKeys(s, ['version', 'member', 'revision', 'researchedAt', 'plan', 'rows']) ||
      s.version !== 1 || !validMember(s.member) || !Number.isSafeInteger(s.revision) || s.revision < 1 ||
      typeof s.researchedAt !== 'string' || s.researchedAt.length !== 24 ||
      !Number.isFinite(Date.parse(s.researchedAt)) || new Date(s.researchedAt).toISOString() !== s.researchedAt ||
      !isPlan(s.plan) || !arrayWithin(s.rows, 0, MAX_ROWS * s.plan.countries.length)) return false;
  const byCountry = new Map(s.plan.countries.map(c => [c, new Map()]));
  const pageAccess = new Map();
  for (const row of s.rows) {
    if (!exactKeys(row, rowFields) || !validId(row.seriesId) || !isEvidenceRow(row.evidence)) return false;
    // Only an original reading from a page that was read names its series.
    if (row.metricId !== null && !(validId(row.metricId) && row.operation === null &&
        row.evidence.access === 'public')) return false;
    const group = byCountry.get(row.country);
    if (!group || group.has(row.seriesId) || group.size >= MAX_ROWS) return false;
    if (row.operation === null) {
      if (!arrayWithin(row.inputs, 0, 0) || row.evidence.calculation !== null) return false;
      if (row.evidence.sourceUrl) {
        const address = row.country + '/' + row.evidence.sourceUrl.split('#', 1)[0];
        if (pageAccess.has(address) && pageAccess.get(address) !== row.evidence.access) return false;
        pageAccess.set(address, row.evidence.access);
      }
    } else {
      try {
        if (!isDeepStrictEqual(derive(group, row.evidence.kind, row.operation, row.inputs), row.evidence)) return false;
      } catch { return false; }
    }
    group.set(row.seriesId, row);
  }
  return true;
}

function sameScope(a, b) {
  return ['industries', 'targets'].every(field =>
    isDeepStrictEqual([...a[field]].sort(), [...b[field]].sort()));
}

function deltaBetween(a, b) {
  const old = a.evidence, next = b.evidence;
  if (old.status !== 'accepted' || next.status !== 'accepted' || old.kind !== next.kind ||
      old.unit !== next.unit || a.metricId !== b.metricId || a.operation !== b.operation ||
      !isDeepStrictEqual(a.inputs, b.inputs)) return null;
  if (a.operation === 'growth') {
    const years = evidence => evidence.year - evidence.calculation.operands[0].year;
    const series = evidence => evidence.calculation.operands[0].metricId;
    if (years(old) !== years(next) || series(old) !== series(next)) return null;
  }
  const value = decimalDifference(next.value, old.value);
  if (value === null) return null;
  const unit = next.kind === 'growthRate' ? 'pp' : next.unit;
  return { label: '추정', value, unit,
    formula: next.value + ' ' + next.unit + ' − ' + old.value + ' ' + old.unit + ' = ' + value + ' ' + unit,
    operands: [next, old] };
}

function compare(previous, snapshot) {
  if (!isSnapshot(snapshot) || previous !== null && !isSnapshot(previous)) throw fail('SNAPSHOT_INVALID');
  if (previous && previous.member !== snapshot.member) throw fail('ACCOUNT');
  if (!previous) return { baseline: null, status: 'first', changes: [] };
  if (previous.revision >= snapshot.revision) throw fail('REVISION_ORDER');
  const baseline = previous.revision;
  if (!sameScope(previous.plan, snapshot.plan)) return { baseline, status: 'scope_changed', changes: [] };
  const before = new Map(previous.rows.map(r => [keyOf(r), r]));
  const after = new Map(snapshot.rows.map(r => [keyOf(r), r]));
  const changes = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(key), b = after.get(key);
    if (isDeepStrictEqual(a, b)) continue;
    const { country, seriesId } = b || a;
    const bothSelected = previous.plan.countries.includes(country) && snapshot.plan.countries.includes(country);
    const type = !bothSelected ? 'selection' : !a ? 'added' : !b ? 'missing' : 'changed';
    changes.push({ country, seriesId, type, before: a?.evidence ?? null, after: b?.evidence ?? null,
      delta: a && b ? deltaBetween(a, b) : null });
  }
  return { baseline, status: 'compared', changes };
}

const unitText = new Map(Object.entries({ KRW: '원', USD: '달러', JPY: '엔', EUR: '유로', CNY: '위안', MNT: '투그릭',
  people: '명', households: '가구', businesses: '개사',
  units: '개', requests: '건', '%': '%' }));
const kindText = { marketSize: '시장 규모', growthRate: '성장률', demand: '수요' };

function decimalText(value) {
  const text = String(value);
  if (!text.includes('e')) return text;
  const [mantissa, exponent] = text.split('e-');
  return (value < 0 ? '-' : '') + '0.' + '0'.repeat(Number(exponent) - 1) + mantissa.replace(/[-.]/g, '');
}

// The document composer assigns file numbers and validates src and quote
// against the same material. The caller supplies an unused n and the field.
function sourceForGap(snapshot, slot) {
  if (!isSnapshot(snapshot)) throw fail('SNAPSHOT_INVALID');
  if (slot?.member !== snapshot.member) throw fail('ACCOUNT');
  if (slot.placeholder !== '[출처]' || (slot.src != null && slot.src !== '') || slot.revision !== snapshot.revision ||
      !validId(slot.seriesId) || !Number.isSafeInteger(slot.n) || slot.n < 1 ||
      typeof slot.field !== 'string' || slot.field.length > 48 ||
      !/^(?:title|head|lead|end|body\.[0-3]|nums\.[01]|tables\.[01](?:\.r[0-5])?)$/.test(slot.field)) return null;
  const row = snapshot.rows.find(r => r.country === slot.country && r.seriesId === slot.seriesId);
  const e = row?.evidence;
  if (e?.status !== 'accepted' || e.kind === 'exchangeRate' || e.kind !== slot.kind ||
      e.year !== slot.year || e.unit !== slot.unit ||
      e.label !== (slot.label ?? '원문')) return null;
  // Compose's number parser does not distinguish arbitrary ISO currency codes.
  // Hand it only units it can independently match against the document claim.
  if (!unitText.has(e.unit)) return null;
  const firstYear = row.operation === 'growth' ? e.calculation.operands[0].year : null;
  if (firstYear !== null && slot.startYear !== firstYear) return null;
  const period = firstYear === null ? e.year + '년' : firstYear + '년부터 ' + e.year + '년까지';
  const exact = decimalText(e.value) + unitText.get(e.unit);
  let display = exact;
  if (slot.displayDecimals !== undefined) {
    if (e.label !== '추정') return null;
    const rounded = roundForCitation(e.value, slot.displayDecimals);
    if (rounded === null || rounded !== slot.value) return null;
    const [whole, fraction = ''] = decimalText(rounded).split('.');
    display = whole + (slot.displayDecimals ? '.' + fraction.padEnd(slot.displayDecimals, '0') : '') + unitText.get(e.unit);
  } else if (slot.value !== e.value) return null;
  let quote = period + ' ' + row.country + ' ' + kindText[e.kind] + ' ' + display;
  if (e.label === '추정') quote += display === exact ? ' (추정)' : ' (추정, 계산값 ' + exact + ')';
  if (quote.length > 160) return null;
  // The DOCX exporter deduplicates by src. Two reports on one host need
  // distinct source names; keep the complete link alongside any short name.
  // Word lists only src, so a computed figure names itself an estimate there
  // too and cannot read as a number the cited pages published.
  const urls = [...new Set([e.sourceUrl, ...(e.calculation?.operands ?? []).map(o => o.sourceUrl)])];
  const lead = e.label === '추정' ? '시장 조사 자료로 계산한 추정치 ' : '시장 조사 자료 ';
  const sourceName = lead + urls.join(', ');
  const digest = createHash('sha256').update(JSON.stringify(urls)).digest('hex').slice(0, 16);
  const src = sourceName.length <= 100 ? sourceName : lead + new URL(e.sourceUrl).hostname.slice(0, 53) + ' (' + digest + ')';
  const lines = [quote, src, ...urls];
  if (e.calculation) {
    lines.push(e.calculation.formula);
    for (const op of e.calculation.operands) lines.push(op.year + '년 ' + op.value + ' ' + op.unit + ' ' + op.sourceUrl);
  }
  return { country: row.country, seriesId: row.seriesId, evidence: structuredClone(e),
    material: { n: slot.n, name: '시장 수요 조사', lines, scale: 1 },
    cite: { field: slot.field, kind: 'data', n: slot.n, quote, src } };
}

module.exports = { countryRows, validMember, isSnapshot, compare, sourceForGap };
