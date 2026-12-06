'use strict';

const {SECRET_RULES, hasCommunitySecret} = require('./solio-community-scanner.cjs');
const {hasSecret} = require('./solio-member-file.cjs');

// Public product/board IDs are useful evidence. Credential parameters have no place in a public read.
const credentialName = /^(?:token|(?:access|auth|id|refresh)[_-]?token|api[_-]?key|secret|client[_-]?secret|password|passwd|pwd|authorization|signature|session[_-]?id|jsessionid|phpsessid|x-amz-(?:signature|credential|security-token)|x-goog-(?:signature|credential))$/i;
const callbackPath = /\/(?:oauth2?|authorize|callback|signin-oidc|(?:[\w-]+[_-])?login|reset(?:-password)?|password-reset)(?:\/|$)/i;
function cookieHasValue(text) {
  for (const [, header, body] of text.matchAll(/\b(set-cookie|cookie):[ \t]*([^\r\n]+)/gi)) {
    const parts = body.split(';');
    // Set-Cookie describes one cookie followed by attributes. Cookie carries a list of cookies.
    const pairs = header.toLowerCase() === 'set-cookie' ? parts.slice(0, 1) : parts;
    if (pairs.some(pair => /^\s*[^\s;=]+\s*=\s*(?:"[^"\r\n]+"|[^\s;"]+)/.test(pair))) return true;
  }
  return false;
}

function privateAddress(word) {
  if (!/[?#@;]/.test(word)) return false;
  let url;
  try { url = new URL(word, 'https://example.invalid'); } catch { return false; }
  if (url.username || url.password) return true;
  // A servlet may carry the session in a semicolon-delimited path parameter instead of a cookie.
  if (url.pathname.split('/').some(segment => {
    const start = segment.indexOf(';');
    if (start < 0) return false;
    const params = new URLSearchParams(segment.slice(start + 1).replaceAll(';', '&'));
    return [...params].some(([name, value]) => value && credentialName.test(name));
  })) return true;
  const fragment = url.hash.slice(1);
  const split = fragment.indexOf('?');
  const route = split < 0 ? '' : fragment.slice(0, split);
  const params = [...url.searchParams, ...new URLSearchParams(fragment.slice(split + 1))];
  const oauth = callbackPath.test(url.pathname) || callbackPath.test(route) ||
    params.some(([name,value]) => name.toLowerCase() === 'state' && value);
  return params.some(([rawName, value]) => {
    if (!value) return false;
    const name = rawName.toLowerCase();
    if (credentialName.test(name)) return true;
    if (name === 'code') return oauth;
    if (name === 'key') return hasCommunitySecret(value);
    return /^(?:sig|sid|auth|session)$/.test(name) &&
      (/^[\da-f]{24,}$/i.test(value) || hasCommunitySecret(value));
  });
}
function privateText(text) {
  if (typeof text !== 'string') return false;
  // A pasted URL can follow a label or an opening parenthesis without a space.
  for (const [address] of text.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    if (privateAddress(address)) return true;
  }
  // Decode URL escapes without losing the rest of a paragraph if it contains a literal percent sign.
  const decoded = text.replace(/%([0-7][\da-f])/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  return hasSecret(decoded) || cookieHasValue(decoded) ||
    SECRET_RULES.some(([, , rule]) => decoded.search(rule) !== -1) ||
    text.split(/[\s"'<>]+/).some(privateAddress);
}

function privateEvidence(value) {
  if (value === null || typeof value !== 'object') return privateText(value);
  return Object.values(value).some(privateEvidence);
}

module.exports = {privateText, privateEvidence};
