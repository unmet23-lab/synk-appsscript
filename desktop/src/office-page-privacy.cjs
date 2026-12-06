'use strict';

const {SECRET_RULES, hasCommunitySecret} = require('./solio-community-scanner.cjs');
const {hasSecret} = require('./solio-member-file.cjs');

// Public product/board IDs are useful evidence. Credential parameters have no place in a public read.
const credentialParam = /[?&#](?:token|(?:access|id|refresh)[_-]?token|api[_-]?key|secret|client[_-]?secret|password|passwd|pwd|authorization|signature|sessionid|x-amz-(?:signature|credential))=[^&#\s"'<>]/i;
const ambiguousParam = /[?&#](?:code|key|sig|sid|auth|session)=([^&#\s"<>]+)/gi;
function privateText(text) {
  if (typeof text !== 'string') return false;
  // Decode URL escapes without losing the rest of a paragraph if it contains a literal percent sign.
  const decoded = text.replace(/%([0-7][\da-f])/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  return hasSecret(decoded) || credentialParam.test(decoded) || /https?:\/\/[^/\s?#"<>]+@/i.test(decoded) ||
    /\b(?:set-cookie|cookie):\s*[^\s;=]+=(?:"[^"\r\n]+"|[^\s;"]+)/i.test(decoded) ||
    SECRET_RULES.some(([, , rule]) => decoded.search(rule) !== -1) ||
    /\/(?:oauth2?|authorize|callback)(?:[/?#][^\s<>"']*)?[?&#]code=[^&#\s"'<>]/i.test(decoded) ||
    [...decoded.matchAll(ambiguousParam)].some(([, value]) => /^[\da-f]{24,}$/i.test(value) || hasCommunitySecret(value));
}

function privateEvidence(value) {
  if (value === null || typeof value !== 'object') return privateText(value);
  return Object.values(value).some(privateEvidence);
}

module.exports = {privateText, privateEvidence};
