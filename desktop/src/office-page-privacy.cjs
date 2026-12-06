'use strict';

const {SECRET_RULES, hasCommunitySecret} = require('./solio-community-scanner.cjs');
const {hasSecret} = require('./solio-member-file.cjs');

// Public product/board IDs are useful evidence. Credential parameters have no place in a public read.
const credentialParam = /[?&#](?:token|(?:access|id|refresh)[_-]?token|api[_-]?key|secret|client[_-]?secret|password|passwd|pwd|authorization|signature|sessionid|x-amz-(?:signature|credential))=[^&#\s"'<>]/i;
const ambiguousParam = /[?&#](?:code|key|sig|sid|auth|session)=([^&#\s"<>]+)/gi;
function cookieHasValue(text) {
  for (const [, header, body] of text.matchAll(/\b(set-cookie|cookie):[ \t]*([^\r\n]+)/gi)) {
    const parts = body.split(';');
    // Set-Cookie describes one cookie followed by attributes. Cookie carries a list of cookies.
    const pairs = header.toLowerCase() === 'set-cookie' ? parts.slice(0, 1) : parts;
    if (pairs.some(pair => /^\s*[^\s;=]+\s*=\s*(?:"[^"\r\n]+"|[^\s;"]+)/.test(pair))) return true;
  }
  return false;
}

function oauthResponse(text) {
  if (!/[?&#]code=/i.test(text)) return false;
  return text.split(/[\s"'<>]+/).some(address =>
    /[?&#]code=[^&#]/i.test(address) &&
    (/[?&#]state=[^&#]/i.test(address) || /\/(?:oauth2?|authorize|callback)(?:[/?#]|$)/i.test(address)));
}
function privateText(text) {
  if (typeof text !== 'string') return false;
  // Decode URL escapes without losing the rest of a paragraph if it contains a literal percent sign.
  const decoded = text.replace(/%([0-7][\da-f])/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  return hasSecret(decoded) || credentialParam.test(decoded) || /https?:\/\/[^/\s?#"<>]+@/i.test(decoded) ||
    cookieHasValue(decoded) ||
    SECRET_RULES.some(([, , rule]) => decoded.search(rule) !== -1) ||
    oauthResponse(decoded) ||
    [...decoded.matchAll(ambiguousParam)].some(([, value]) => /^[\da-f]{24,}$/i.test(value) || hasCommunitySecret(value));
}

function privateEvidence(value) {
  if (value === null || typeof value !== 'object') return privateText(value);
  return Object.values(value).some(privateEvidence);
}

module.exports = {privateText, privateEvidence};
