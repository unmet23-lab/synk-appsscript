'use strict';

const {SECRET_RULES, hasCommunitySecret} = require('./solio-community-scanner.cjs');
const {hasSecret} = require('./solio-member-file.cjs');

// Public product/board IDs are useful evidence. Credential parameters have no place in a public read.
const credentialName = /^(?:token|(?:access|auth|id|refresh)[_-]?token|api[_-]?key|secret|client[_-]?secret|password|passwd|pwd|authorization|signature|session[_-]?id|jsessionid|phpsessid|x-amz-(?:signature|credential|security-token)|x-goog-(?:signature|credential))$/i;
const callbackPath = /\/(?:oauth2?|authorize|callback|signin-oidc)(?:\/|$)|\/(?:[\w-]+[_-])?login\/?$/i;
const resetAction = /^(?:(?:(?:account|member|user)[-_])?(?:password[-_]reset|reset[-_]password)|(?:(?:account|member|user)[-_])?reset)$/i;
// Under a reset endpoint only an obvious help or board document is public. Forms, index pages and steps handle codes.
const resetDoc = /^(?:help|guide|faq|docs?|article|board|notice|support|info|about)(?:\.[a-z0-9]+)?$/i;
// Nested addresses are bounded so a long "?a=?a=…" or "#/#/…" cannot make one link quadratic. No ordinary public
// link nests this far, so an address past either bound is treated as private instead of being skipped unchecked.
const MAX_NESTED_DEPTH = 6, MAX_ADDRESS_STEPS = 64;
const credentialParam = 'token|(?:access|auth|id|refresh)[_-]?token|api[_-]?key|secret|client[_-]?secret|password|passwd|pwd';
// When the URL parser rejects an address (a bad port or host), its text is still checked for credentials.
const brokenCredential = new RegExp('//[^/?#]*:[^/?#]*@|[?&#;](?:' + credentialParam +
  '|authorization|signature|session[_-]?id|jsessionid|phpsessid|x-amz-(?:signature|credential|security-token)|x-goog-(?:signature|credential))=[^&#;\\s]', 'i');
// An empty credential parameter in a link ("…?token= Official notice") does not assign the following word.
const emptyUrlCredential = new RegExp('([?&](?:' + credentialParam + '))=(?=[&#]|$)', 'gi');
const emptyMidUrlCredential = new RegExp('([?&](?:' + credentialParam + '))=(?=[&#])', 'gi');
const nestedValueTail = /[?&#][^=&#]*=[^&#]*https?:\/\/[^&#]*$/i;
function cookieHasValue(text) {
  for (const [, header, body] of text.matchAll(/\b(set-cookie|cookie):[ \t]*([^\r\n]+)/gi)) {
    const parts = body.split(';');
    // Set-Cookie describes one cookie followed by attributes. Cookie carries a list of cookies.
    const pairs = header.toLowerCase() === 'set-cookie' ? parts.slice(0, 1) : parts;
    if (pairs.some(pair => /^\s*[^\s;=]+\s*=\s*(?:"[^"\r\n]+"|[^\s;"]+)/.test(pair))) return true;
  }
  return false;
}

function authPath(path) {
  const decodedPath = !path.includes('%') ? path : path.replace(/%([\da-f]{2})/gi, (raw, hex) => {
    const character = String.fromCharCode(parseInt(hex, 16));
    return /[\w.~-]/.test(character) ? character : raw;
  });
  if (callbackPath.test(decodedPath)) return true;
  if (!/reset/i.test(decodedPath)) return false;
  const parts = decodedPath.split('/').filter(Boolean);
  // A reset endpoint and any form below it handles codes. A help article under that directory does not.
  return parts.some((part, index) => resetAction.test(part) && (!parts[index + 1] || !resetDoc.test(parts[index + 1])));
}

// A comma or pipe before "https://" separates links, unless it sits inside a parameter value that is itself a URL.
function splitTopLevelUrls(word) {
  const pieces = [];
  let start = 0, from = 0, nested = false;
  for (const {index} of word.matchAll(/[&#]|[,|](?=https?:\/\/)/gi)) {
    if (word[index] === '&' || word[index] === '#') { from = index; nested = false; continue; }
    if (!nested) nested = nestedValueTail.test(word.slice(from, index));
    if (nested) continue;
    pieces.push(word.slice(start, index));
    start = from = index + 1;
  }
  pieces.push(word.slice(start));
  return pieces;
}

// URLSearchParams decodes names and values exactly once per enclosing address.
function privateParams(params, nest, auth, allowState) {
  let code = false, state = false;
  for (const [rawName, value] of params) {
    if (!value) continue;
    const name = rawName.toLowerCase();
    if (credentialName.test(name)) return true;
    if (name === 'key' && hasCommunitySecret(value)) return true;
    if (/^(?:sig|sid|auth|session)$/.test(name) &&
        (/^[\da-f]{24,}$/i.test(value) || hasCommunitySecret(value))) return true;
    if (name === 'code') code = true;
    if (name === 'state') state = true;
    // A value may hold several links ("u=https://a,https://b?code=…"). Each one is checked on its own.
    for (const piece of /[,|]https?:\/\//i.test(value) ? splitTopLevelUrls(value) : [value]) {
      if (/[?#@;]/.test(piece) && /^(?:https?:\/\/|[/?#]|[^\s=?#;]+[?#;])/i.test(piece)) nest(piece, false);
    }
  }
  return code && (auth || (allowState && state));
}
function privateAddress(word) {
  if (!/[?#@;]/.test(word)) return false;
  const pending = [{address:word, auth:false, depth:0}];
  let steps = 0, tooDeep = false;
  while (pending.length) {
    if (tooDeep) return true;
    const {address, auth: parentAuth, depth} = pending.pop();
    steps++;
    const nest = (next, nextAuth) => {
      if (depth + 1 > MAX_NESTED_DEPTH || steps + pending.length >= MAX_ADDRESS_STEPS) tooDeep = true;
      else if (!tooDeep) pending.push({address:next, auth:nextAuth, depth:depth + 1});
    };
    let url;
    try { url = new URL(address, 'https://example.invalid'); } catch {
      if (brokenCredential.test(address)) return true;
      continue;
    }
    if (url.username || url.password) return true;
    const path = url.pathname;
    const matrix = path.includes(';');
    const auth = parentAuth || authPath(matrix ? path.replace(/;[^/]*/g, '') : path);
    if (url.search && privateParams(url.searchParams, nest, auth, true)) return true;
    if (matrix) {
      for (const [fields] of path.matchAll(/;[^/]+/g)) {
        const params = new URLSearchParams(fields.slice(1).replaceAll(';', '&'));
        if (privateParams(params, nest, auth, false)) return true;
      }
    }
    const fragment = url.hash.slice(1);
    if (!fragment) continue;
    const question = fragment.indexOf('?'), equals = fragment.indexOf('=');
    // A hash route inherits the document's authentication path, never the document's query state.
    if (/^!?\//.test(fragment) || (question > 0 && (equals < 0 || question < equals))) {
      nest('/' + fragment.replace(/^!?\/?/, ''), auth);
    } else if (privateParams(new URLSearchParams(fragment), nest, auth, true)) return true;
  }
  return tooDeep;
}
function proseReference(word) {
  const scheme = word.search(/https?:\/\//i);
  // In "/page?next=https://…" the relative URL owns the query. Its value is parsed by privateParams.
  const outer = scheme < 0 || /[?#;][^\s]*=/.test(word.slice(0, scheme));
  const relativeStart = outer ? word.search(/[^\[(]/u) : -1;
  const start = outer ? Math.max(0, relativeStart) : scheme;
  const open = word[start - 1];
  let end = word.length;
  if (open === '(' || open === '[') {
    const close = open === '(' ? ')' : ']';
    let depth = 1;
    for (let i = start; i < word.length; i++) {
      if (word[i] === open) depth++;
      if (word[i] === close && --depth === 0) { end = i; break; }
    }
  }
  const address = word.slice(start, end);
  return {address:address.startsWith('&') ? '?' + address.slice(1) : address, rest:word.slice(end + 1)};
}
function textAddresses(text) {
  if (!/[?#@;]/.test(text)) return false;
  if (/^https?:\/\/[^\s"'<>“”‘’]+$/i.test(text) && splitTopLevelUrls(text).length === 1) return privateAddress(text);
  // Quotes and markup delimit URI references in prose. An apostrophe between Latin letters or digits (L'Étranger)
  // is URL data. A closing quote before a Korean particle ('…'를) is not.
  for (const [word] of text.matchAll(/[^\s"'<>“”‘’]+(?:(?<=[\p{Script=Latin}\p{N}])'(?=[\p{Script=Latin}\p{N}])[^\s"'<>“”‘’]+)*/giu)) {
    if (!/[?#@;]/.test(word) && !word.startsWith('&')) continue;
    for (let rest of splitTopLevelUrls(word)) {
      while (rest) {
        const reference = proseReference(rest);
        if (privateAddress(reference.address)) return true;
        rest = reference.rest;
      }
    }
  }
  return false;
}
function ruleText(text) {
  if (!text.includes('=')) return text;
  // An empty value followed by "&" or "#" inside the address is always empty. An empty value at the very end is
  // dropped only when the address really ends there: a quote right after "=" opens the value ("?token="abc"").
  return text.replace(/https?:\/\/[^\s"'<>“”‘’]+/gi, (url, offset, full) => {
    const next = full[offset + url.length] || '';
    return url.replace(!next || /\s/.test(next) ? emptyUrlCredential : emptyMidUrlCredential, '$1');
  });
}
function privateValue(text, addressCheck) {
  if (typeof text !== 'string') return false;
  // Decode URL escapes without losing the rest of a paragraph if it contains a literal percent sign.
  const decoded = text.includes('%') ? text.replace(/%([0-7][\da-f])/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))) : text;
  return hasSecret(decoded) || cookieHasValue(text) || (decoded !== text && cookieHasValue(decoded)) ||
    SECRET_RULES.some(([name, , rule]) => (name === 'secret_assignment' ? ruleText(decoded) : decoded).search(rule) !== -1) ||
    addressCheck(text);
}
const privateText = text => privateValue(text, textAddresses);
const privateUrl = url => privateValue(url, privateAddress);

function privateEvidence(value) {
  if (value === null || typeof value !== 'object') return privateText(value);
  return Object.values(value).some(privateEvidence);
}

module.exports = {privateText, privateUrl, privateEvidence};
