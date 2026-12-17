'use strict';

const net = require('node:net');

const FIELD_NAMES = Object.freeze([
  'title', 'overview', 'industry', 'targetCustomers', 'products', 'pricing',
  'delivery', 'terms', 'differentiators', 'tone', 'techStack', 'comparisonPoints',
]);
const LIMITS = Object.freeze({ value: 400, snippet: 600, url: 2048, facts: 24, competitors: 8 });
const MASK = '[가림]';
// Figures that belong to a rival, the market or a plan rather than to our own
// offer. The extractor and the estimate room share this one list. A store or
// chain can also be our customer ("대형 마트에 납품"), so only its price is listed.
const NOT_OUR_PRICE = /경쟁\s*(?:사|업체|업소|매장|점포|제품|상품|서비스|브랜드)|타사|다른\s*업체|기존\s*(?:업체|서비스)|(?:시장|업계)\s*(?:평균|가격|시세|단가|규모|성장)|평균\s*시세|대형\s*프랜차이즈|프랜차이즈\s*(?:평균|가격|단가|요금)|매출\s*(?:목표|전망)|지원금|예산|설문|\b(?:competitors?|rivals?|market (?:size|average|price|rate)|industry average|budget|revenue target|forecast)\b/iu;
const CONFIDENCE = ['high', 'medium', 'low'];
const FACT_KEYS = ['status', 'value', 'sourceSnippet', 'confidence', 'editable'];
const HIDDEN_HOST = /(?:^|\.)(?:localhost|localdomain|local|lan|home|internal|intranet|corp|private|test|invalid|example|onion|alt|arpa)$/i;
const LINK = /(?:[a-z][a-z\d+.-]{1,31}:\/\/|(?<![a-z\d])(?:javascript|vbscript|data|mailto|tel|file):(?=\S))(?:(?!\]\()[^\s<>"'\x60|])*/giu;
const EMAIL = /(?<![^\s@<>()\[\]{}"':;,|/\\=])[^\s@<>()\[\]{}"':;,|/\\=]+@[\p{L}\d][\p{L}\d.-]*/gu;
const PHONE = /(?<!\d)(?:(?:\+?82[-.\s()]*(?:0[-.\s()]*)?|\(?0)(?:1[016789]|2|[3-6][1-5]|70)[-.\s()]*\d{3,4}[-.\s]*\d{4}|\+\d{1,3}[-.\s()]+\d{1,4}[-.\s()]+\d{2,4}[-.\s]*\d{3,4}|\(?\d{3}\)[-.\s]*\d{3}[-.\s]*\d{4})(?!\d)/gu;
const RRN = /(?<!\d)\d{6}[-\s]*[1-8]\d{6}(?!\d)/gu;
const LABELED_ACCOUNT = /((?:계좌(?:\s*번호)?|입금처|account(?:\s*(?:no\.?|number))?|iban|(?:국민|신한|우리|하나|농협|기업|카카오|토스)은행)(?:[은는이가]|로는)?[^\p{L}\p{N}|]*)(?:(?:[A-Z]{2}\d{2}[ A-Z0-9-]{8,32})|(?:\d[\d \t.-]{4,34}\d))/giu;
const GROUPED_ID = /(?<!\d)(?:\d{2,8}(?:-|\s+)(?:\d{1,8}(?:-|\s+)){1,4}\d{2,10})(?!\d)/gu;
const LONG_ID = /(?<!\d)\d{10,}(?!\d)/gu;
// Once a local path starts, spaces may be part of a private directory or filename.
const UNIT = /(?:월|년|주|일|회|건|인|명|개|장|편|부|종|팀|대|세트|개월|시간|분|kg|month|year|week|day|hour|unit|seat)(?![\p{L}\d/])/iu;
const WON = new RegExp(String.raw`\d+(?:,\d{3})*(?=$|[\s()원~,]|[천만억]원|부터|까지|[-–](?=\d)|[.](?![\p{L}\d])|/` + UNIT.source + ')', 'iu');
const RELATIVE_FILE = /(?<![\p{L}\d_./-])[\p{L}\d_.-]+[\\/](?:[\p{L}\d_.-]+[\\/])*[\p{L}\d_.-]+\.(?:pdf|docx?|hwpx?|xlsx?|md|txt|csv|json|png|jpe?g)\b/iu;
// A single slash before a word is also a Korean separator ("/1회", "/정기 구독").
// An absolute POSIX path names a system root, continues into another
// directory, or ends its first segment with a file extension. A directory
// name may hold single spaces between words, never "(", "," or a spaced slash.
const POSIX_ROOT = /(?:Users|home|root|var|etc|tmp|opt|usr|private|Volumes|mnt|media|srv|dev|proc|sys|boot|snap|nix|bin|sbin|lib|Library|Applications|System|cygdrive)(?![\p{L}\d_.-])/iu;
const POSIX_PATH = new RegExp('(?=' + [
  POSIX_ROOT.source,
  /[\p{L}\d._-][^\s\\/|<>"\x60]*[\\/]/u.source,
  /[\p{L}\d._-](?:[\p{L}\d._-]| (?=[\p{L}\d._-])){0,63}[\\/][\p{L}\d._~-]/u.source,
  /[\p{L}\d_-][\p{L}\d_.-]*\.[a-z][a-z\d]{0,4}(?![\p{L}\d])/u.source,
].join('|') + ')', 'iu');
const PATH_STARTS = [
  /[A-Za-z]:[\\/]|\\\\|(?<![\p{L}\d:/.])\/\/(?=\S)/u.source,
  '\\\\(?!' + WON.source + ')(?=[\\p{L}\\d.?_-])',
  /(?:~|\.{1,2}|%[A-Z_]+%|\$(?:HOME|USERPROFILE)|\$\{HOME\})[\\/]/u.source,
  '(?<![\\p{L}\\d/])/(?!' + UNIT.source + '|api/)' + POSIX_PATH.source,
  RELATIVE_FILE.source,
];
const PATH = new RegExp('(?:' + PATH_STARTS.join('|') + ')[^\\n\\r|<>"\x60]*', 'giu');

function cleanCharacters(text) {
  if (typeof text !== 'string') return '';
  return text.toWellFormed().normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\p{Cf}\p{Cc}]/gu, c => c === '\n' || c === '\t' ? c : '')
    .replace(/(?<=\d)[\p{Pd}\u2212](?=\d)/gu, '-');
}

const MARKED_NUMBER = new RegExp([LABELED_ACCOUNT.source, RRN.source, PHONE.source].join('|'), 'giu');
const numberMarkup = /[*_\x60]/u;

// Keep both source lines when an identifier spans a copied line break.
const maskNumber = value => value.includes('\n') ? value.replace(/[^\n]+/gu, MASK) : MASK;

function redactFormattedNumbers(text) {
  if (!numberMarkup.test(text)) return text;
  const rendered = text.replace(/[*_\x60]/gu, '');
  let raw = 0, visible = 0, previous = 0, result = '';
  function advance(to) {
    while (visible < to) {
      if (!numberMarkup.test(text[raw])) visible++;
      raw++;
    }
    return raw;
  }
  // Project each rendered contact back onto its source. Unrelated emphasis and
  // surrounding business numbers stay exactly as written.
  for (const match of rendered.matchAll(MARKED_NUMBER)) {
    const labelLength = match[1]?.length || 0;
    advance(match.index + labelLength);
    while (numberMarkup.test(text[raw] || '')) raw++;
    const start = raw, end = advance(match.index + match[0].length);
    const value = text.slice(start, end);
    // Formatting that crosses a number's edge belongs to the neighboring
    // text as well. Keep its delimiters in place while hiding the digits.
    const styledEdge = numberMarkup.test(text[start - 1] || '') || numberMarkup.test(text[end] || '');
    const hidden = styledEdge ? value.replace(/[^*_\x60\n]+/gu, MASK) : maskNumber(value);
    result += text.slice(previous, start) + hidden;
    previous = end;
  }
  return previous ? result + text.slice(previous) : text;
}

// Adjacent paragraphs may hold independent amounts from a table. Only an
// explicit label or a recognizable phone/resident number can join those lines.
function redactContactNumbers(text) {
  return redactFormattedNumbers(text).replace(LABELED_ACCOUNT, (_, label) => label + MASK)
    .replace(/((?:입금|송금|이체|지급)(?:할|처|은|는)?\s*(?:은행)?\s*[:：]?\s*(?:국민|신한|우리|하나|농협|기업|카카오|토스)\s*[:：]?\s*)\d[\d -]{6,32}\d/gu, (_, label) => label + MASK)
    .replace(/((?<![\p{L}\d])(?:국민|신한|우리|하나|농협|기업|카카오|토스|수협|신협|우체국|케이뱅크|새마을금고|KB|NH|IBK|KDB|SH|BNK|은행)\s*[:：]?\s*)\d{2,8}-\d{5,10}(?!\d)/giu, (_, label) => label + MASK)
    .replace(RRN, maskNumber).replace(PHONE, maskNumber);
}

function redactNumbers(text) {
  // Bound email matching to each token, including intranet addresses with no public suffix.
  const withoutEmail = text.includes('@') ? text.replace(EMAIL, MASK) : text;
  if (!/\d/.test(withoutEmail)) return withoutEmail;
  return redactContactNumbers(withoutEmail).replace(GROUPED_ID, match => {
      if (/^(?:19|20)\d\d-\d\d?-\d\d?(?:\s+\d+)?$/.test(match) ||
          /^(?:(?:19|20)\d{2}\s+){2,}(?:19|20)\d{2}$/.test(match)) return match;
      return match.replace(/\D/g, '').length >= 9 ? maskNumber(match) : match;
    })
    .replace(LONG_ID, (digits, at, source) => {
      // Explicit currency retains large amounts. Labeled accounts and telephone numbers were removed first.
      const amount = /^[1-9]\d*$/.test(digits) && /^\s*(?:원|달러|KRW\b|USD\b)/iu.test(source.slice(at + digits.length));
      return amount ? digits : MASK;
    });
}

const reserved4 = new net.BlockList();
for (const [address, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) reserved4.addSubnet(address, bits, 'ipv4');
const global6 = new net.BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const special6 = new net.BlockList();
for (const [address, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) {
  special6.addSubnet(address, bits, 'ipv6');
}

// true or false for an IP literal (without brackets), null for a host name.
function publicAddress(host) {
  if (net.isIPv4(host)) return !reserved4.check(host, 'ipv4');
  if (net.isIPv6(host)) return global6.check(host, 'ipv6') && !special6.check(host, 'ipv6');
  return null;
}

function publicHost(host) {
  const address = publicAddress(host);
  if (address !== null) return address;
  return host.length <= 253 && host.includes('.') && !HIDDEN_HOST.test(host) &&
    host.split('.').every(part => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(part));
}

function catalogId(digits) {
  return /^\d{1,20}$/.test(digits) && digits.replace(PHONE, MASK).replace(RRN, MASK) === digits;
}

// This is a draft-time check. The existing reader resolves and pins addresses again on every hop.
function safeHttpsUrl(value) {
  if (typeof value !== 'string' || !value.includes(':')) return '';
  value = value.replace(/^ +| +$/g, '');
  if (value.length > LIMITS.url || !/^https:\/\//i.test(value) ||
      /[\s\p{C}\\<>"'\x60]/u.test(value) || value.includes(MASK)) return '';
  try {
    const url = new URL(value);
    const authority = value.slice(8).split(/[/?#]/, 1)[0];
    if (!authority || authority.includes('@') || url.port || url.username || url.password) return '';
    const host = url.hostname.replace(/\.$/, '').replace(/^\[|\]$/g, '');
    if (!publicHost(host)) return '';
    // Inspect decoded path and parameters as well. Escaped contact details must not survive in a URL.
    // Nested escapes can conceal parameter names or absolute paths from URLSearchParams.
    let decoded = decodeURIComponent(value);
    if (/%[\da-f]{2}/i.test(decoded) || /[\p{C}\\]/u.test(decoded)) return '';
    decoded = cleanCharacters(decoded);
    // Stores use long numeric IDs in these exact positions. Contact-shaped IDs still fail closed.
    let inspect = decoded.replace(/(\/(?:products?|items?|blog|posts?|articles?)\/|[?&](?:productId|itemId|vendorItemId|logNo|postId|goodsCode)=)(\d+)(?=[/?&#]|$)/gi,
      (all, prefix, digits) => catalogId(digits) ? prefix + 'item' : all);
    if (/^(?:m\.)?blog\.naver\.com$/i.test(host) && /^\/[\w.-]+\/\d{10,14}\/?$/.test(url.pathname)) {
      const id = url.pathname.split('/')[2];
      if (catalogId(id)) inspect = inspect.replace('/' + id, '/post');
    }
    const place = /^(?:m\.)?place\.naver\.com$/i.test(host) ? /^\/[\w-]+\/(\d+)(?:\/|$)/.exec(url.pathname) :
      host === 'place.map.kakao.com' && /^\/(\d+)\/?$/.exec(url.pathname);
    if (place && catalogId(place[1])) inspect = inspect.replace('/' + place[1], '/place');
    if (redactNumbers(inspect) !== inspect || /(?:file:|[a-z]:[\\/](?!\/))/i.test(decoded.slice(8))) return '';
    // A normal /home/pricing route differs from an encoded absolute filesystem path in a segment.
    if (/%2f|%5c/i.test(url.pathname)) return '';
    const piiParameter = /(?:^|[_-])(?:phone|tel|mobile|email|e-mail|rrn|ssn|account|iban|token|password|secret|auth|session|key|sig|signature|code)(?:$|[_-])|전화|주민|계좌|연락처/i;
    if (/[?=&]/.test(url.hash) && !/^#:~:text=/i.test(url.hash)) return '';
    for (const [key, param] of url.searchParams) {
      const words = key.replace(/([a-z])([A-Z])/g, '$1_$2');
      const compactKey = key.toLowerCase().replace(/[-_]/g, '');
      const publicKey = /^(?:(?:product|goods|item|category)code|searchkey)$/.test(compactKey);
      if (/^(?:(?:api|service|auth|secret|access)key|(?:access|refresh|auth)token|sessionid|clientsecret)$/.test(compactKey) ||
          piiParameter.test(words) && !publicKey) return '';
      if (/^(?:productid|itemid|vendoritemid|logno|postid|goodscode)$/.test(compactKey) && catalogId(param)) continue;
      if (containsPrivateParameter(param)) return '';
    }
    if (!net.isIPv6(host)) url.hostname = host;
    url.pathname = url.pathname.replace(/\/+$/, '') || '/';
    url.hash = '';
    return url.href.length <= LIMITS.url ? url.href : '';
  } catch {
    return '';
  }
}

function containsPrivateParameter(param) {
  const cleaned = cleanCharacters(param);
  return cleaned.replace(PATH, MASK) !== cleaned || redactNumbers(cleaned) !== cleaned;
}

function redactPlain(text) {
  const masked = redactNumbers(text);
  return /[\\/]/.test(masked) ? masked.replace(PATH, MASK) : masked;
}

// Preserve line boundaries for section readers. Never truncate until masking is complete.
function maskSensitive(text) {
  if (typeof text !== 'string' || !text) return '';
  if (text.length > 2_000_000) return MASK;
  text = cleanCharacters(text);
  if (!text.includes(':')) return redactPlain(text);
  let result = '', start = 0;
  for (const match of text.matchAll(LINK)) {
    result += redactPlain(text.slice(start, match.index));
    const token = match[0];
    // Markdown delimiters/sentence punctuation belong to the surrounding text.
    const core = token.replace(/(?:\*{1,3}|~{2}|[.,;:!?。。，；！？”’)}])+$/u, '');
    result += (safeHttpsUrl(core) ? core.split('#', 1)[0] : MASK) + token.slice(core.length);
    start = match.index + token.length;
  }
  return result + redactPlain(text.slice(start));
}

// Keep text.slice(0, end) without half of a mask, a surrogate pair or a link.
function cut(text, end) {
  let prefix = text.slice(0, end);
  for (let k = MASK.length - 1; k > 0; k--) {
    if (prefix.endsWith(MASK.slice(0, k)) && text.startsWith(MASK.slice(k), end)) { prefix = prefix.slice(0, -k); break; }
  }
  prefix = prefix.replace(/[\uD800-\uDBFF]$/u, '');
  // Never turn a shortened URL into a different, apparently valid page.
  const link = /\bhttps?:\/\/\S*$/iu.exec(prefix);
  if (link && end < text.length && !/^\s/u.test(text.slice(end))) prefix = prefix.slice(0, link.index);
  return prefix.trimEnd();
}

function clip(text, limit) {
  return text.length <= limit ? text : cut(text, limit);
}

function normalizeOnce(text) {
  const masked = maskSensitive(text).trim();
  const folded = masked.replace(/\s+/gu, ' ');
  // Pasting a label and its account number from different cells can create a match only after folding.
  const clean = folded === masked ? masked : maskSensitive(folded);
  return clean.includes(MASK) && /^[*_\x60\s]*$/u.test(clean.replaceAll(MASK, '')) ? MASK : clean;
}

const settled = text => normalizeOnce(text) === text;

// The result is a fixed point: normalizing it again, with this or any larger
// limit, returns it unchanged. Masking reads the words after a number ("원",
// a year list), so a clipped tail can look different on its own. Clipping only
// shortens text that was masked with its full context, and then backs off to
// the last boundary that reads the same alone. Nothing hidden is ever revealed.
function normalizeText(text, limit = LIMITS.value) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('Invalid text limit');
  let clean = normalizeOnce(text);
  for (let pass = 0; !settled(clean); pass++) {
    if (pass === 3) return clip(MASK, limit);
    clean = normalizeOnce(clean);
  }
  let result = clip(clean, limit);
  while (result !== clean && !settled(result)) {
    const again = normalizeOnce(result);
    let at = 0;
    while (at < result.length - 1 && result[at] === again[at]) at++;
    result = cut(result, at);
  }
  return result;
}

function missingFact(status = 'unknown', sourceSnippet = '') {
  if (!['unknown', 'blank'].includes(status)) throw new RangeError('Invalid missing fact status');
  return { status, value: '', sourceSnippet: normalizeText(sourceSnippet, LIMITS.snippet), confidence: 'low', editable: true };
}

function makeFact(value, sourceSnippet, confidence = 'high') {
  if (!CONFIDENCE.includes(confidence)) throw new RangeError('Invalid fact confidence');
  const isUrl = typeof value === 'string' && !!safeHttpsUrl(value.trim());
  const maximum = isUrl ? LIMITS.url + LIMITS.value : LIMITS.snippet;
  const cleaned = normalizeText(value, isUrl ? LIMITS.url : LIMITS.value);
  const source = normalizeText(sourceSnippet, 2_000_000);
  const index = evidenceIndex(source, cleaned);
  if (!cleaned || !cleaned.replaceAll(MASK, '').trim() || index < 0) return missingFact('unknown');
  // A matching value near the end of a long paragraph still gets its own contiguous citation.
  const from = source.length <= maximum ? 0 : Math.max(0, index - Math.floor((maximum - cleaned.length) / 2));
  const excerpt = source.length <= maximum ? source : normalizeText(source.slice(from), maximum);
  const snippet = excerpt.includes(cleaned) && source.includes(excerpt) ? excerpt : cleaned;
  return { status: 'known', value: cleaned, sourceSnippet: snippet, confidence, editable: true };
}

function emptyProfile() {
  return { version: 1, fields: Object.fromEntries(FIELD_NAMES.map(name => [name, [missingFact()]])), competitors: [] };
}

// A number copied out of a longer amount is not evidence for a smaller price.
function evidenceIndex(source, value) {
  if (!value) return -1;
  if (!/^\d|\d$/.test(value)) return source.indexOf(value);
  for (let at = source.indexOf(value); at >= 0; at = source.indexOf(value, at + 1)) {
    const before = source.slice(Math.max(0, at - 2), at);
    const after = source.slice(at + value.length, at + value.length + 2);
    if (/^\d/.test(value) && /\d[,.]?$/.test(before)) continue;
    if (/\d$/.test(value) && /^[,.]?\d/.test(after)) continue;
    return at;
  }
  return -1;
}

function exactObject(value, keys) {
  if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return false;
  return Reflect.ownKeys(value).length === keys.length && keys.every(key =>
    Object.hasOwn(value, key) && Object.hasOwn(Object.getOwnPropertyDescriptor(value, key), 'value'));
}

function denseList(value, min, max, predicate) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length < min || value.length > max ||
      Reflect.ownKeys(value).length !== value.length + 1) return false;
  for (let i = 0; i < value.length; i++) {
    const property = Object.getOwnPropertyDescriptor(value, i);
    if (!property || !Object.hasOwn(property, 'value') || !predicate(property.value)) return false;
  }
  return true;
}

function validFact(fact, price = false) {
  // A table can cite the item, its rate and its terms in separate cells of one row.
  const linked = price && fact != null && Object.hasOwn(fact, 'appliesTo');
  const hasTerms = linked && Object.hasOwn(fact, 'rowTerms');
  const keys = hasTerms ? [...FACT_KEYS, 'appliesTo', 'rowTerms'] : linked ? [...FACT_KEYS, 'appliesTo'] : FACT_KEYS;
  if (!exactObject(fact, keys) ||
      linked && (fact.status !== 'known' || !validFact(fact.appliesTo) || fact.appliesTo.status !== 'known') ||
      hasTerms && (!validFact(fact.rowTerms) || fact.rowTerms.status !== 'known') ||
      fact.editable !== true || !CONFIDENCE.includes(fact.confidence) ||
      typeof fact.value !== 'string' || typeof fact.sourceSnippet !== 'string') return false;
  const url = safeHttpsUrl(fact.value);
  const valueLimit = url ? LIMITS.url : LIMITS.value;
  const snippetLimit = url ? LIMITS.url + LIMITS.value : LIMITS.snippet;
  if (fact.value.length > valueLimit || fact.sourceSnippet.length > snippetLimit ||
      normalizeText(fact.value, valueLimit) !== fact.value || normalizeText(fact.sourceSnippet, snippetLimit) !== fact.sourceSnippet) return false;
  if (fact.status === 'known') return !!fact.value.replaceAll(MASK, '').trim() && evidenceIndex(fact.sourceSnippet, fact.value) >= 0;
  return ['blank', 'unknown'].includes(fact.status) && fact.value === '' && fact.confidence === 'low';
}

function validateProfile(profile) {
  if (!exactObject(profile, ['version', 'fields', 'competitors']) || profile.version !== 1 ||
      !exactObject(profile.fields, FIELD_NAMES)) return false;
  for (const name of FIELD_NAMES) {
    const list = profile.fields[name];
    if (!denseList(list, 1, LIMITS.facts, fact => validFact(fact, name === 'pricing')) ||
        (list.length > 1 && list.some(fact => fact.status !== 'known'))) return false;
  }
  return denseList(profile.competitors, 0, LIMITS.competitors, row =>
    exactObject(row, ['name', 'url', 'comparison']) && validFact(row.name) && validFact(row.url) &&
    validFact(row.comparison) && (row.name.status === 'known' || row.url.status === 'known') &&
    (row.url.status !== 'known' || !!safeHttpsUrl(row.url.value)));
}

module.exports = { FIELD_NAMES, LIMITS, NOT_OUR_PRICE, emptyProfile, makeFact, missingFact, normalizeText, maskSensitive, safeHttpsUrl, publicAddress, validateProfile, redactContactNumbers };
