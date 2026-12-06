'use strict';

const {SECRET_RULES, hasCommunitySecret} = require('./solio-community-scanner.cjs');
const {hasSecret} = require('./solio-member-file.cjs');

// Public product/board IDs are useful evidence. Credential parameters have no place in a public read.
const credentialName = /^(?:token|(?:access|auth|id|refresh)[_-]?token|api[_-]?key|secret|client[_-]?secret|password|passwd|pwd|authorization|signature|session[_-]?id|jsessionid|phpsessid|x-amz-(?:signature|credential|security-token)|x-goog-(?:signature|credential))$/i;
const callbackPath = /\/(?:oauth2?|authorize|callback|signin-oidc)(?:\/|$)|\/(?:[\w-]+[_-])?(?:login|reset(?:-password)?|password-reset)\/?$/i;
function cookieHasValue(text) {
  for (const [, header, body] of text.matchAll(/\b(set-cookie|cookie):[ \t]*([^\r\n]+)/gi)) {
    const parts = body.split(';');
    // Set-Cookie describes one cookie followed by attributes. Cookie carries a list of cookies.
    const pairs = header.toLowerCase() === 'set-cookie' ? parts.slice(0, 1) : parts;
    if (pairs.some(pair => /^\s*[^\s;=]+\s*=\s*(?:"[^"\r\n]+"|[^\s;"]+)/.test(pair))) return true;
  }
  return false;
}

function privateParams(params, path, nested) {
  const decodedPath = path.replace(/%([\da-f]{2})/gi, (raw, hex) => {
    const character = String.fromCharCode(parseInt(hex, 16));
    return /[\w.~-]/.test(character) ? character : raw;
  });
  const oauth = callbackPath.test(decodedPath) || params.some(([name,value]) => name.toLowerCase() === 'state' && value);
  return params.some(([rawName, value]) => {
    if (!value) return false;
    if (/^(?:https?:\/\/|[/?#]|[^\s?=&]+\?)/i.test(value) && /[?#@;]/.test(value)) nested.push(value);
    const name = rawName.toLowerCase();
    if (credentialName.test(name)) return true;
    if (name === 'code') return oauth;
    if (name === 'key') return hasCommunitySecret(value);
    return /^(?:sig|sid|auth|session)$/.test(name) &&
      (/^[\da-f]{24,}$/i.test(value) || hasCommunitySecret(value));
  });
}
function privateAddress(word) {
  if (!/[?#@;]/.test(word)) return false;
  const pending = [word], seen = new Set();
  while (pending.length) {
    const address = pending.pop();
    if (seen.has(address)) continue;
    seen.add(address);
    let url;
    try { url = new URL(address, 'https://example.invalid'); } catch { continue; }
    if (url.username || url.password || privateParams([...url.searchParams], url.pathname, pending)) return true;
    // Servlet path parameters and hash routes have their own parameter scopes.
    for (const segment of url.pathname.split('/')) {
      const start = segment.indexOf(';');
      if (start < 0) continue;
      const fields = new URLSearchParams(segment.slice(start + 1).replaceAll(';', '&'));
      if ([...fields].some(([name, value]) => value && credentialName.test(name))) return true;
    }
    const fragment = url.hash.slice(1);
    if (!fragment) continue;
    if (/^(?:!\/|\/|[^?=&]+\?)/.test(fragment)) pending.push('/' + fragment.replace(/^!?\/?/, ''));
    else if (privateParams([...new URLSearchParams(fragment)], url.pathname, pending)) return true;
  }
  return false;
}
function privateText(text) {
  if (typeof text !== 'string') return false;
  // A pasted URL can follow a label or an opening parenthesis without a space.
  for (const match of text.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    const quoted = text[match.index - 1] === "'" && match[0].endsWith("'");
    const address = quoted ? match[0].slice(0, -1) : match[0];
    if (privateAddress(address)) return true;
  }
  // Decode URL escapes without losing the rest of a paragraph if it contains a literal percent sign.
  const decoded = text.replace(/%([0-7][\da-f])/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  return hasSecret(decoded) || cookieHasValue(text) || cookieHasValue(decoded) ||
    SECRET_RULES.some(([, , rule]) => decoded.search(rule) !== -1) ||
    text.split(/[\s"'<>]+/).some(privateAddress);
}

function privateEvidence(value) {
  if (value === null || typeof value !== 'object') return privateText(value);
  return Object.values(value).some(privateEvidence);
}

module.exports = {privateText, privateEvidence};
