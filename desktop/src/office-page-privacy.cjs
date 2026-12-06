'use strict';

const {SECRET_RULES, hasCommunitySecret} = require('./solio-community-scanner.cjs');
const {hasSecret} = require('./solio-member-file.cjs');

// Public product/board IDs are useful evidence. Credential parameters have no place in a public read.
const credentialName = /^(?:token|(?:access|auth|id|refresh)[_-]?token|api[_-]?key|secret|client[_-]?secret|password|passwd|pwd|authorization|signature|session[_-]?id|jsessionid|phpsessid|x-amz-(?:signature|credential|security-token)|x-goog-(?:signature|credential))$/i;
const callbackPath = /\/(?:oauth2?|authorize|callback|signin-oidc|password-reset|reset-password)(?:\/|$)|\/(?:(?:[\w-]+[_-])?login|reset)\/?$/i;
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
  return callbackPath.test(decodedPath);
}

// URLSearchParams decodes names and values exactly once per enclosing address.
function privateParams(params, pending, auth, allowState) {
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
    if (/[?#@;]/.test(value) && /^(?:https?:\/\/|[/?#]|[^\s=?#;]+[?#;])/i.test(value))
      pending.push({address:value, auth:false});
  }
  return code && (auth || (allowState && state));
}
function privateAddress(word) {
  if (!/[?#@;]/.test(word)) return false;
  const pending = [{address:word, auth:false}];
  while (pending.length) {
    const {address, auth: parentAuth} = pending.pop();
    let url;
    try { url = new URL(address, 'https://example.invalid'); } catch { continue; }
    if (url.username || url.password) return true;
    const path = url.pathname;
    const matrix = path.includes(';');
    const auth = parentAuth || authPath(matrix ? path.replace(/;[^/]*/g, '') : path);
    if (url.search && privateParams(url.searchParams, pending, auth, true)) return true;
    if (matrix) {
      for (const [fields] of path.matchAll(/;[^/]+/g)) {
        const params = new URLSearchParams(fields.slice(1).replaceAll(';', '&'));
        if (privateParams(params, pending, auth, false)) return true;
      }
    }
    const fragment = url.hash.slice(1);
    if (!fragment) continue;
    const question = fragment.indexOf('?'), equals = fragment.indexOf('=');
    // A hash route inherits the document's authentication path, never the document's query state.
    if (/^!?\//.test(fragment) || (question > 0 && (equals < 0 || question < equals))) {
      pending.push({address:'/' + fragment.replace(/^!?\/?/, ''), auth});
    } else if (privateParams(new URLSearchParams(fragment), pending, auth, true)) return true;
  }
  return false;
}
const closing = new Map([["'", "'"], ['"', '"'], ['(', ')'], ['[', ']'], ['<', '>'], ['“', '”'], ['‘', '’']]);
function proseAddress(word) {
  const scheme = word.search(/https?:\/\//i);
  // In "/page?next=https://…" the relative URL owns the query. Its value is parsed by privateParams.
  const outer = scheme < 0 || /[?#;][^\s]*=/.test(word.slice(0, scheme));
  const relativeStart = outer ? word.search(/[^('"\[<“‘]/u) : -1;
  const start = outer ? Math.max(0, relativeStart) : scheme;
  const close = closing.get(word[start - 1]);
  if (close) {
    const end = word.lastIndexOf(close);
    // A closing quote can be followed by punctuation and a Korean particle, as in 'URL'를.
    if (end > start && /^[)\]}'"”’>.,!?…\p{L}\p{M}]*$/u.test(word.slice(end + 1))) return word.slice(start, end);
  }
  return word.slice(start);
}
function textAddresses(text) {
  if (!/[?#@;]/.test(text)) return false;
  if (/^https?:\/\/\S+$/i.test(text)) return privateAddress(text);
  for (const [word] of text.matchAll(/\S+/g)) {
    if (!/[?#@;]/.test(word)) continue;
    if (privateAddress(proseAddress(word))) return true;
  }
  return false;
}
function privateText(text) {
  if (typeof text !== 'string') return false;
  // Decode URL escapes without losing the rest of a paragraph if it contains a literal percent sign.
  const decoded = text.includes('%') ? text.replace(/%([0-7][\da-f])/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))) : text;
  return hasSecret(decoded) || cookieHasValue(text) || (decoded !== text && cookieHasValue(decoded)) ||
    SECRET_RULES.some(([, , rule]) => decoded.search(rule) !== -1) ||
    textAddresses(text);
}

function privateEvidence(value) {
  if (value === null || typeof value !== 'object') return privateText(value);
  return Object.values(value).some(privateEvidence);
}

module.exports = {privateText, privateEvidence};
