'use strict';

const { createHash } = require('node:crypto');
const { validateProfile, normalizeText, safeHttpsUrl, NOT_OUR_PRICE } = require('./bizplan-profile-schema.cjs');

const OSS = ['work', 'make', 'tools'];
const ESTIMATE = ['introduction', 'products', 'pricing', 'delivery', 'terms', 'differentiators', 'tone'];
const ROW_FIELDS = ['name', 'url', 'comparison', 'enabled'];
const ROW_KEY = /^r-[0-9a-f]{24}$/;
const has = (object, key) => Object.hasOwn(object, key);
const isRecord = value => value !== null && typeof value === 'object' &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const cell = (value, origin = 'plan') => ({ value, origin });
const valuesOf = cells => Object.fromEntries(Object.entries(cells).map(([key, entry]) => [key, entry.value]));

function requireProfile(profile) {
  if (!validateProfile(profile)) throw new TypeError('Invalid business profile');
}

function joinValues(values, limit = 400) {
  const selected = [];
  let length = 0;
  for (const value of new Set(values)) {
    length += value.length + (selected.length ? 2 : 0);
    if (length > limit) break;
    selected.push(value);
  }
  // Each value is already clean, but a label at the end of one value can meet the
  // number that starts the next. A room cell is always reloadable as it was saved.
  return normalizeText(selected.join(', '), limit);
}

function joined(profile, keys) {
  return joinValues(keys.flatMap(key => profile.fields[key].filter(fact => fact.status === 'known').map(fact => fact.value)));
}

function fieldOf(room, key) {
  if (room === 'oss' && OSS.includes(key) || room === 'estimate' && ESTIMATE.includes(key)) return key;
  if (room === 'competitors') {
    const [id, field, extra] = key.split('.');
    if (extra === undefined && ROW_KEY.test(id) && ROW_FIELDS.includes(field)) return field;
  }
  throw new TypeError('Invalid room field');
}

function editValue(room, key, value) {
  if (typeof value !== 'string') throw new TypeError('Invalid edit');
  const field = fieldOf(room, key);
  if (room === 'competitors' && field === 'enabled') {
    if (!['yes', ''].includes(value)) throw new TypeError('Invalid row choice');
    return value;
  }
  if (room === 'competitors' && field === 'url') {
    if (!value) return '';
    const url = safeHttpsUrl(value);
    if (!url) throw new TypeError('Invalid competitor URL');
    return url;
  }
  if (room === 'estimate' && COMMERCIAL_FIELDS.has(field)) {
    const complete = normalizeText(value, 16000);
    if (complete.length > 400) throw new RangeError('Estimate field exceeds 400 characters');
    return complete;
  }
  return normalizeText(value, field === 'name' ? 80 : 400);
}

function requireState(state, room) {
  if (!isRecord(state) || !['oss', 'estimate', 'competitors'].includes(room) ||
      state.room !== room || !isRecord(state.cells)) throw new TypeError('Invalid room state');
  for (const [key, item] of Object.entries(state.cells)) {
    if (!isRecord(item) || !['user', 'plan', 'history'].includes(item.origin) ||
        editValue(room, key, item.value) !== item.value) throw new TypeError('Invalid room cell');
  }
  if (room === 'competitors') {
    if (!Array.isArray(state.identities)) throw new TypeError('Invalid competitor identities');
    const seen = new Set();
    for (const identity of state.identities) {
      if (!isRecord(identity) || !ROW_KEY.test(identity.key) || seen.has(identity.key) ||
          ![identity.nameHash, identity.urlHash].every(hash => typeof hash === 'string' && /^(?:[0-9a-f]{24})?$/.test(hash)) ||
          ROW_FIELDS.some(field => !has(state.cells, identity.key + '.' + field))) {
        throw new TypeError('Invalid competitor identity');
      }
      seen.add(identity.key);
    }
    if (Object.keys(state.cells).length !== seen.size * ROW_FIELDS.length) throw new TypeError('Invalid competitor cells');
  } else if ((room === 'oss' ? OSS : ESTIMATE).some(key => !has(state.cells, key))) {
    throw new TypeError('Missing room field');
  }
}

function editedFields(state, edits, changedOnly) {
  if (!isRecord(edits)) throw new TypeError('Invalid room edits');
  const changed = {};
  for (const [key, value] of Object.entries(edits)) {
    if (!has(state.cells, key)) {
      if (changedOnly) continue;
      throw new TypeError('Unknown room field');
    }
    const clean = editValue(state.room, key, value);
    if (!changedOnly || clean !== state.cells[key].value) changed[key] = clean;
  }
  return changed;
}

// For snapshot comparison, omitted flat keys are untouched. An explicitly emptied key is an edit.
function diffRoomDraft(state, current) {
  requireState(state, state?.room);
  if (state.room === 'competitors' && Array.isArray(current)) current = competitorSnapshot(state, current);
  return editedFields(state, current, true);
}

// Use on an actual edit event, even if the customer deliberately chose the same default.
function patchRoomDraft(state, edits) {
  requireState(state, state?.room);
  return withUserEdits(state, editedFields(state, edits, false));
}

function withUserEdits(state, changes) {
  const cells = { ...state.cells };
  for (const [key, value] of Object.entries(changes)) cells[key] = cell(value, 'user');
  return { ...state, cells };
}

function mergeCells(room, proposed, previous, current) {
  const cells = { ...proposed };
  if (current !== undefined && !isRecord(current)) throw new TypeError('Invalid current values');
  for (const key of Object.keys(proposed)) {
    const prior = previous?.cells[key];
    if (prior?.origin === 'user') cells[key] = cell(prior.value, 'user');
    if (!current || !has(current, key)) continue;
    const value = editValue(room, key, current[key]);
    // Without a baseline, the nonempty values in an existing room belong to its customer.
    if (prior ? value !== prior.value : value !== '') cells[key] = cell(value, 'user');
  }
  return cells;
}

function createOssDraft(profile, { current, previous } = {}) {
  requireProfile(profile);
  if (previous !== undefined) requireState(previous, 'oss');
  const description = joined(profile, ['overview']) || joined(profile, ['title']);
  const context = joined(profile, ['industry', 'targetCustomers']);
  const proposed = {
    work: cell(normalizeText([description, context].filter(Boolean).join(', '), 400)),
    make: cell(joined(profile, ['products'])),
    tools: cell(joined(profile, ['techStack'])),
  };
  const cells = mergeCells('oss', proposed, previous, current);
  return { about: valuesOf(cells), state: { room: 'oss', cells } };
}

// Only explicit reusable policies in our own complete, sent messages can seed a new room.
// Specific delivery dates, customer requests, totals and the rest of the message are never copied.
const REPLY_LABELS = new Map([
  ['회사 소개', 'introduction'], ['서비스 소개', 'introduction'], ['회사/서비스 소개', 'introduction'],
  ['주요 품목', 'products'], ['기준 단가', 'pricing'], ['기본 단가', 'pricing'], ['기준 단가/범위', 'pricing'],
  ['납기 기준', 'delivery'], ['기본 납기', 'delivery'], ['납기', 'delivery'], ['포함/제외 조건', 'terms'], ['기본 조건', 'terms'],
  ['차별점', 'differentiators'], ['기본 말투', 'tone'], ['기본 말투/안내', 'tone'],
]);
const QUOTED_MAIL = /^\s*(?:>|-{2,}.*(?:original|forward|원본|전달)|(?:from|sent|to|subject|보낸\s*사람|발신자|받는\s*사람|제목)\s*[:：]|on .+ wrote:|.+님이\s*작성\s*[:：]|_{4,})/imu;
const REUSABLE_TERM = /^(?:저희(?:의)?\s+|당사(?:의)?\s+)?(기본 단가|기준 단가|기본 납기|기본 조건)(?:는|은|가|이)\s+(.+)$/u;
const COMMERCIAL_FIELDS = new Set(['pricing', 'delivery', 'terms']);
const ORDER_CONTEXT = /(?:이번|해당|지난)\s*(?:주문|계약|거래|견적|의뢰|건)|(?:이번|다음)\s*주\s*[월화수목금토일]요일/u;
const ORDER_DATE = /(?:19|20)\d{2}\s*(?:[-./년]\s*\d{1,2}|년\s*말)|\d{1,2}\s*월\s*\d{1,2}\s*일|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2}\b/iu;
const MONTH_DAY = /(?<![\d/.])(?:0?[1-9]|1[012])[./-](?:0?[1-9]|[12]\d|3[01])(?![\d/])(?:\s*일)?(?:\s*\([월화수목금토일](?:요일)?\))?/u;
const SHORT_DEADLINE = new RegExp(MONTH_DAY.source + String.raw`\s*(?=까지|납품|배송|발송|출고|마감|도착|입금|납부)`, 'u');
const BARE_DATE = new RegExp('^' + MONTH_DAY.source + '$', 'u');
const ORDER_TOTAL = /총\s*(?:금액|액|비용|합계|견적|청구액)|합계|소계|공급가액|\b(?:sub)?total\b|총\s*(?:[₩$€£]\s*\d|\d[\d,.\s천만억]*(?:원|달러|KRW\b|USD\b))/iu;
function transactionSpecific(value, field) {
  // Annual/monthly policies can name a calendar day. An old transaction's actual date is never a lead time.
  const dates = value.replace(/(?:매년|매해|해마다)\s*\d{1,2}\s*월\s*\d{1,2}\s*일/gu, '');
  const timing = value.replace(/(?:주문|접수|결제)(?:\s*완료)?\s*(?:시|후|하(?:시)?면|할\s*경우)\s*(?:오늘|내일|모레|금일)\s*(?:배송|납품|출고)/gu, '');
  // Percentages/fractions of the total are reusable payment terms, regardless of word order.
  const amount = value.replace(/(?:총액|총\s*금액|합계|공급가액)\s*(?:의|중)?\s*\d{1,3}(?:\.\d+)?\s*(?:%|\/\d+)(?!\d)/gu, '');
  const amountInMoney = /(?:[₩$€£]\s*\d|\d[\d,.\s천만억]*(?:원|달러|KRW\b|USD\b))/iu.test(value);
  return ORDER_CONTEXT.test(value) || ORDER_DATE.test(dates) || SHORT_DEADLINE.test(dates) || field === 'delivery' && BARE_DATE.test(dates) ||
    /(?:오늘|내일|모레|금일)\s*(?:까지|납품|배송|출고)/u.test(timing) ||
    ORDER_TOTAL.test(amount) && /\d/u.test(amount) || ORDER_TOTAL.test(value) && amountInMoney;
}

// Interpret list and emphasis markup on field labels without altering the source quotation.
function unformatLabel(text) {
  return text.trim().replace(/^(?:[-*+•]|\d+[.)])\s+/u, '').replace(/^(?:\*{1,2}|_{1,2}|\x60)|(?:\*{1,2}|_{1,2}|\x60)$/gu, '').trim();
}
function policyLines(text) {
  const fields = {};
  for (const line of text.split(/\r?\n/u)) {
    const presented = line.trim().replace(/^(?:[-*+•]|\d+[.)])\s+/u, '')
      .replace(/^(\*{1,2}|_{1,2}|\x60)([^:：]{2,24})([:：]?)\1/u, '$2$3');
    const match = /^\s*([^:：]{2,24})\s*[:：]\s*(.+)$/u.exec(presented) || REUSABLE_TERM.exec(presented);
    if (!match) continue;
    const field = REPLY_LABELS.get(match[1].trim());
    if (field && !/[?？]|(?:미정|미확정|이번\s*(?:건|주문)|고객님\s*예산)/u.test(match[2])) {
      (fields[field] ??= []).push(match[2]);
    }
  }
  return fields;
}

function lastPolicyValue(field, lines) {
  // Repeated labels in one message use the last complete, eligible value.
  for (let index = lines.length - 1; index >= 0; index--) {
    const value = normalizeText(lines[index], 16000);
    if (value.length <= 400 && value.replaceAll('[가림]', '').trim() &&
        !(COMMERCIAL_FIELDS.has(field) && transactionSpecific(value, field))) return value;
  }
  return '';
}

function sentHistory(history) {
  if (!Array.isArray(history)) throw new TypeError('Invalid reply history');
  const defaults = {}, byProduct = new Map();
  for (const [index, message] of history.entries()) {
    if (message?.outgoing !== true || message.draft || message.excluded || message.uncertain ||
        message.directionUncertain || message.partialBody || message.unreadable || message.automatic ||
        message.bulk || message.generated || message.copied || message.possibleSelf || message.signals ||
        message.readingReason || typeof message.text !== 'string' || message.text.length >= 16000 ||
        QUOTED_MAIL.test(message.text.normalize('NFKC'))) continue;
    const at = Number.isFinite(message.at) ? message.at : 0;
    const fields = policyLines(message.text);
    const product = fields.products ? lastPolicyValue('products', fields.products) : '';
    for (const [field, lines] of Object.entries(fields)) {
      let target = defaults;
      if (COMMERCIAL_FIELDS.has(field)) {
        if (!byProduct.has(product)) byProduct.set(product, {});
        target = byProduct.get(product);
      }
      if (target[field] && target[field].at >= at) continue;
      const value = field === 'products' ? product : lastPolicyValue(field, lines);
      if (value) target[field] = { at, index, entry: cell(value, 'history') };
    }
  }
  return { defaults: Object.fromEntries(Object.entries(defaults).map(([field, item]) => [field, item.entry])), byProduct };
}

function historyTerm(byProduct, scope, field) {
  const general = byProduct.get('')?.[field], specific = byProduct.get(scope)?.[field];
  if (!specific) return general?.entry;
  if (!general) return specific.entry;
  if (general.at === specific.at) return general.index < specific.index ? general.entry : specific.entry;
  return general.at > specific.at ? general.entry : specific.entry;
}

function rememberedDefaults(quotes) {
  if (!Array.isArray(quotes)) throw new TypeError('Invalid quote history');
  const selected = quotes.filter(quote => quote?.repeatMethod);
  if (selected.length !== 1) return {};
  const { repeatMethod, scope, hourlyRate, replyFormat } = selected[0];
  if (typeof repeatMethod.id !== 'string' || !repeatMethod.id ||
      !['편', '개', '장', '건', '세트', '부', '종'].includes(repeatMethod.unit) ||
      !Number.isInteger(repeatMethod.includedRevisions) || repeatMethod.includedRevisions < 0 ||
      repeatMethod.includedRevisions > 1000 || typeof scope !== 'string') return {};
  const products = normalizeText(scope, 16000);
  if (products.length > 400 || !products.replaceAll('[가림]', '').trim()) return {};
  const result = { products: cell(products, 'history'), terms: cell('기본 수정 ' + repeatMethod.includedRevisions + '회', 'history') };
  if (Number.isSafeInteger(hourlyRate) && hourlyRate > 0 && hourlyRate <= 1e9) {
    result.pricing = cell('시간당 ' + hourlyRate + '원', 'history');
  }
  if (replyFormat == null || replyFormat === 'items' || replyFormat === 'paragraph') {
    result.tone = cell(replyFormat === 'items' ? '항목형' : '문단형', 'history');
  }
  return result;
}

const PRICE_LABEL = /^(?:기준\s*)?(?:단가(?:\s*(?:\/|및)?\s*범위)?|가격(?:대|\s*정책)?|요금(?:제)?|구독료|시간당 단가|pricing|price(?: range)?|unit price|hourly rate|rates?)$/iu;
const ALL_ITEMS = /^(?:(?:(?:전|전체|모든)\s*(?:품목|상품|서비스)\s*(?:에\s*)?(?:공통(?:으로\s*적용)?\s*)?|공통\s*)(?:기준\s*)?(?:단가|요금|가격)|(?:all[- ]items?|company[- ]wide)\s+(?:price|pricing|rate))$/iu;

// An unbound price can still name its own tier ("프리미엄 구독료", "Gold plan rate").
// Only inspect the cited price and its sentence prefix; another sentence may describe another plan.
function otherPlanPrice(fact, scope) {
  const start = fact.sourceSnippet.indexOf(fact.value);
  const prefix = fact.sourceSnippet.slice(0, start).split(/[.!?。](?:\s+|$)/u).at(-1);
  const price = (prefix + fact.value).toLowerCase();
  const named = price.match(/(?<![\p{L}\p{N}])([\p{L}\p{N}-]+?)\s*(?:요금제|플랜|등급|티어|\bplan\b|\btier\b)(?=\s|[:：|은는의])/u);
  const tier = price.match(/(?<![\p{L}\p{N}])(프리미엄|베이직|베이식|스탠다드|스탠더드|엔터프라이즈|프로|플러스|premium|basic|standard|enterprise|pro|plus)(?:형|급)?\s*(?=구독료|이용료|요금|가격|단가|플랜|등급|\b(?:plan|tier|subscription|rate|price|fee)\b)/u);
  const required = [named?.[1], tier?.[1]].filter(name => name && !/^(?:월|연|년|주|일|공통|기준|전체|모든)$/u.test(name));
  if (!required.length) return false;
  const words = scope.toLowerCase().split(/[^\p{L}\p{N}]+/u).map(word => word.replace(/(?:요금제|플랜|등급|티어|형|급)$/u, ''));
  return required.some(name => !words.includes(name));
}

function quotedPriceSentence({ value, sourceSnippet }) {
  if (!/[.!。]$/u.test(value) || !/(?:가격|단가|요금|구독료|이용료|판매가|값|\b(?:price|fee|rate)\b)/iu.test(value) ||
      !/(?:[₩$€£]\s*\d|\d[\d,.\s천만억]*(?:원|달러|KRW\b|USD\b))/iu.test(value) ||
      NOT_OUR_PRICE.test(value) || /목표|예시/u.test(value)) return false;
  const at = sourceSnippet.indexOf(value), end = at + value.length;
  return at >= 0 && (at === 0 || /[.!?。]\s*$/u.test(sourceSnippet.slice(0, at))) &&
    (end === sourceSnippet.length || /\s/u.test(sourceSnippet[end]));
}

// Older profiles can only establish a row's terms from a shared quotation or a sole product.
function termsOnPriceSheet(terms, rates, soleProduct) {
  if (rates.length !== 1) return '';
  if (rates[0].rowTerms) return rates[0].rowTerms.value;
  const row = rates[0].sourceSnippet;
  return joinValues(terms.filter(term => term.status === 'known' && (
    row.includes('|') && term.sourceSnippet === row ||
    soleProduct && !term.sourceSnippet.includes('|') ||
    /^(?:공통 조건|기본 조건|전 품목 공통 조건)\s*[:：]/u.test(unformatLabel(term.sourceSnippet))
  )).map(term => term.value));
}

function planPricing(profile, scope) {
  const products = profile.fields.products.filter(fact => fact.status === 'known');
  // A single field can itself enumerate several products. Its joined display name is not a billable item.
  const names = new Set(products.flatMap(fact => fact.value.split(/[,;，、\n]|\s+(?:및|and|&|\/)\s+/iu).map(name => name.trim()).filter(Boolean)));
  const oneItem = names.size === 1 && names.has(scope);
  const specific = new Set(), general = new Set(), descriptions = new Set();
  const matchedRates = [];
  let hasOtherItemRate = false;
  for (const fact of profile.fields.pricing) {
    if (fact.status !== 'known') continue;
    if (fact.appliesTo) {
      if (scope && fact.appliesTo.value === scope) {
        specific.add(fact.value);
        matchedRates.push(fact);
      } else hasOtherItemRate = true;
      continue;
    }
    const snippet = fact.sourceSnippet;
    if (otherPlanPrice(fact, scope) || NOT_OUR_PRICE.test(fact.value)) continue;
    const columns = snippet.includes('|') ? snippet.split('|').map(value => value.trim()).filter(Boolean) : [];
    const label = unformatLabel(columns.length ? columns[0] : snippet.split(/[:：]/u, 1)[0]);
    if (ALL_ITEMS.test(label) && !/제외|예외|except/iu.test(snippet)) {
      general.add(fact.value);
      continue;
    }
    if (columns.length) {
      const owners = columns.filter(value => names.has(value));
      const paired = products.some(item => item.value === scope && item.sourceSnippet === snippet);
      const itemRow = paired && owners.length === 1 && owners[0] === scope && columns.includes(fact.value);
      const unitPrice = oneItem && columns.length === 2 && PRICE_LABEL.test(label) && columns[1] === fact.value;
      if (itemRow || unitPrice) specific.add(fact.value);
    } else if (oneItem && (snippet === fact.value || PRICE_LABEL.test(label))) {
      specific.add(fact.value);
    } else if (names.has(scope) && (label === scope || label.startsWith(scope + ' ') && PRICE_LABEL.test(label.slice(scope.length).trim()))) {
      specific.add(fact.value);
    } else if (oneItem && quotedPriceSentence(fact)) {
      descriptions.add(fact.value);
    }
  }
  const values = specific.size ? specific : general;
  // The extractor keeps one bound rate per distinct item, price and set of qualifications.
  const unique = values.size === 1 && matchedRates.length <= 1;
  const terms = matchedRates.length || hasOtherItemRate
    ? termsOnPriceSheet(profile.fields.terms, matchedRates, oneItem && !hasOtherItemRate)
    : undefined;
  // A narrative rate stays in the recommendation. It is not an amount for the calculator.
  return { entry: cell(joinValues(values.size ? values : descriptions)), unique, terms };
}

function createEstimateDraft(profile, { current, previous, quotes = [], replyHistory = [] } = {}) {
  requireProfile(profile);
  if (previous !== undefined) requireState(previous, 'estimate');
  const proposed = Object.fromEntries(ESTIMATE.map(field => [
    field, cell(field === 'introduction' ? joined(profile, ['overview']) || joined(profile, ['title', 'industry']) :
      field === 'pricing' ? '' : joined(profile, [field])),
  ]));
  // The domain's explicitly remembered method outranks general defaults written in old replies.
  const remembered = rememberedDefaults(quotes);
  const history = sentHistory(replyHistory);
  const candidates = { ...proposed, ...history.defaults, ...remembered };
  const cells = mergeCells('estimate', candidates, previous, current);
  // A remembered price table or explicitly item-specific reply applies only to its item.
  let planRate;
  for (const field of COMMERCIAL_FIELDS) {
    if (cells[field].origin === 'user') continue;
    const saved = remembered.products?.value === cells.products.value ? remembered[field] : undefined;
    const prior = saved || historyTerm(history.byProduct, cells.products.value, field);
    if (prior) cells[field] = prior;
    else if (field === 'pricing') {
      planRate = planPricing(profile, cells.products.value);
      cells.pricing = planRate.entry;
    } else cells[field] = proposed[field];
  }
  if (cells.terms.origin === 'plan' && profile.fields.pricing.some(fact => fact.appliesTo)) {
    planRate ??= planPricing(profile, cells.products.value);
    if (planRate.terms !== undefined) cells.terms = cell(planRate.terms);
  }
  const defaults = valuesOf(cells);
  // A partial quoteFields input. The current inquiry supplies quantity, actual dates, costs and tax.
  const quoteInput = {};
  if (defaults.products) quoteInput.scope = defaults.products;
  if (defaults.terms) quoteInput.terms = defaults.terms;
  if (defaults.tone === '항목형' || defaults.tone === '문단형') quoteInput.replyFormat = defaults.tone === '항목형' ? 'items' : 'paragraph';
  const hourly = /^시간당\s*([1-9]\d{0,9}|[1-9]\d{0,2}(?:,\d{3}){1,3})\s*원$/u.exec(defaults.pricing);
  if (hourly && (cells.pricing.origin !== 'plan' || planRate?.unique)) {
    const rate = Number(hourly[1].replaceAll(',', ''));
    if (rate <= 1e9) quoteInput.hourlyRate = rate;
  }
  return { defaults, quoteInput, state: { room: 'estimate', cells } };
}

const hashed = value => value ? createHash('sha256').update(value).digest('hex').slice(0, 24) : '';
const nameKey = value => normalizeText(value, 80).toLowerCase();
const factValue = fact => fact.status === 'known' ? fact.value : '';

function competitorSuggestions(profile, previous) {
  const prior = previous?.identities ?? [];
  const globalComparison = joined(profile, ['comparisonPoints']);
  const rows = profile.competitors.map(source => {
    const name = normalizeText(factValue(source.name), 80), url = safeHttpsUrl(factValue(source.url));
    const comparison = normalizeText(factValue(source.comparison), 400) || globalComparison;
    return { name, url, comparison, nameHash: hashed(name.toLowerCase()), urlHash: hashed(url) };
  });
  // Reserve all exact URL matches before trying a renamed or moved page by its owner name.
  // This prevents an earlier row with a changed URL from stealing a later row's stored edits.
  const priorUrls = new Map(prior.filter(item => item.urlHash).map(item => [item.urlHash, item]));
  const claimed = new Set(), unmatchedNames = new Map(), priorNames = new Map();
  for (const row of rows) {
    const match = priorUrls.get(row.urlHash);
    if (match) claimed.add(match.key);
    else unmatchedNames.set(row.nameHash, (unmatchedNames.get(row.nameHash) || 0) + 1);
  }
  for (const item of prior) {
    if (!claimed.has(item.key)) priorNames.set(item.nameHash, priorNames.has(item.nameHash) ? null : item);
  }
  const priorKeys = new Set(prior.map(item => item.key));
  const used = new Set(), seenInputs = new Set(), cells = {}, identities = [];
  for (const row of rows) {
    const { nameHash, urlHash } = row;
    const fingerprint = row.url || row.name.toLowerCase();
    if (seenInputs.has(fingerprint)) continue;
    seenInputs.add(fingerprint);
    const byUrl = priorUrls.get(urlHash);
    const byName = nameHash && unmatchedNames.get(nameHash) === 1 && priorNames.get(nameHash);
    let key = (byUrl || byName)?.key;
    if (!key) {
      key = 'r-' + (urlHash || nameHash);
      while (used.has(key) || priorKeys.has(key)) key = 'r-' + hashed(key + '|' + fingerprint);
    }
    used.add(key);
    identities.push({ key, nameHash, urlHash });
    for (const field of ROW_FIELDS) cells[key + '.' + field] = cell(field === 'enabled' ? 'yes' : row[field]);
  }
  // Keep edited rows and deletion markers even if this version of the plan no longer mentions them.
  for (const item of prior) {
    if (used.has(item.key) || !ROW_FIELDS.some(field => previous.cells[item.key + '.' + field].origin === 'user')) continue;
    identities.push({ ...item });
    for (const field of ROW_FIELDS) {
      const key = item.key + '.' + field;
      cells[key] = { ...previous.cells[key] };
    }
  }
  return { identities, cells };
}

function competitorSnapshot(state, rows) {
  if (!state || !Array.isArray(rows)) throw new TypeError('A row snapshot requires its previous state');
  const byKey = new Map(rows.map(row => [row?.key, row]));
  if (byKey.size !== rows.length || rows.some(row => !isRecord(row) || !has(state.cells, row.key + '.enabled'))) {
    throw new TypeError('Unknown competitor row');
  }
  const current = {};
  for (const { key } of state.identities) {
    const row = byKey.get(key);
    current[key + '.enabled'] = row ? 'yes' : '';
    if (row) for (const field of ['name', 'url', 'comparison']) {
      if (has(row, field)) current[key + '.' + field] = row[field];
    }
  }
  return current;
}

// Each action can be passed verbatim to page-add. A new owner gets its UUID inside the room.
// If the plan lists several pages for it, project again with the saved list for the remaining pages.
function pageAdds(rows, list, cells) {
  if (list !== undefined && (!isRecord(list) || !Array.isArray(list.rivals) || !Array.isArray(list.own?.pages))) {
    throw new TypeError('Invalid competitor list');
  }
  const rivals = list?.rivals ?? [], own = list?.own.pages ?? [];
  const registered = new Set(own.map(page => safeHttpsUrl(page.url)));
  const owners = new Map(), ownersByUrl = new Map();
  function rememberName(name, owner) {
    const key = nameKey(name);
    if (!owners.has(key)) owners.set(key, owner);
    else if (owners.get(key) !== owner) owners.set(key, null);
  }
  let ownerCount = rivals.length, pageCount = 0;
  for (const rival of rivals) {
    if (!isRecord(rival) || typeof rival.id !== 'string' || !/^[a-z0-9_-]{1,64}$/iu.test(rival.id) ||
        ['own', '__proto__', 'constructor', 'prototype'].includes(rival.id) || !Array.isArray(rival.pages)) {
      throw new TypeError('Invalid competitor owner');
    }
    const owner = { id: rival.id, count: rival.pages.length };
    rememberName(rival.name, owner);
    pageCount += rival.pages.length;
    for (const page of rival.pages) {
      const url = safeHttpsUrl(page.url);
      registered.add(url);
      if (url) ownersByUrl.set(url, owner);
    }
  }
  for (const row of rows) {
    // An existing matched page also identifies an owner renamed directly in the room.
    if (row.name && ownersByUrl.has(row.url)) rememberName(row.name, ownersByUrl.get(row.url));
  }
  const actions = [];
  for (const row of rows) {
    if (!row.url || registered.has(row.url) || pageCount >= 10) continue;
    if (!row.name && cells[row.key + '.name'].origin === 'user') continue;
    // Shared storefront hosts do not identify a seller. Let the room allocate a new owner when unnamed.
    const key = nameKey(row.name), owner = key ? owners.get(key) : undefined;
    if (key && owners.has(key) && (!owner || owner.count >= 3)) continue;
    if (!owner && ownerCount >= 5) continue;
    const args = { url: row.url, kind: 'auto' };
    if (owner) args.owner = owner.id;
    else if (row.name) args.name = row.name;
    actions.push({ action: 'page-add', args });
    if (owner) owner.count++;
    else { if (key) owners.set(key, null); ownerCount++; }
    registered.add(row.url);
    pageCount++;
  }
  return actions;
}

function createCompetitorDraft(profile, { current, previous, existingList } = {}) {
  requireProfile(profile);
  if (previous !== undefined) requireState(previous, 'competitors');
  if (Array.isArray(current)) current = competitorSnapshot(previous, current);
  // Apply edits before resolving rows: a simultaneous source removal and customer edit keeps the edit.
  if (previous && current) previous = withUserEdits(previous, editedFields(previous, current, true));
  const suggested = competitorSuggestions(profile, previous);
  const cells = mergeCells('competitors', suggested.cells, previous, previous ? undefined : current);
  const rows = [];
  for (const { key } of suggested.identities) {
    if (!cells[key + '.enabled'].value) continue;
    rows.push({ key, name: cells[key + '.name'].value, url: cells[key + '.url'].value, comparison: cells[key + '.comparison'].value });
  }
  return { rows, actions: pageAdds(rows, existingList, cells), state: { room: 'competitors', cells, identities: suggested.identities } };
}

module.exports = { createOssDraft, createCompetitorDraft, createEstimateDraft, diffRoomDraft, patchRoomDraft };
