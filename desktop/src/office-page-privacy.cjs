'use strict';

const {SECRET_RULES} = require('./solio-community-scanner.cjs');
const {hasSecret} = require('./solio-member-file.cjs');

// Public product/board IDs are useful evidence. Credential parameters have no place in a public read.
const credentialParam = /[?&#](?:token|(?:access|id|refresh)[_-]?token|api[_-]?key|key|secret|client[_-]?secret|password|passwd|pwd|auth|authorization|signature|sig|session(?:id)?|sid|code|x-amz-(?:signature|credential))=[^&#\s]/i;
function privateText(text) {
  if (typeof text !== 'string') return false;
  // Decode URL escapes without losing the rest of a paragraph if it contains a literal percent sign.
  const decoded = text.replace(/(?:%[\da-f]{2})+/gi, part => {
    try { return decodeURIComponent(part); } catch { return part; }
  });
  return hasSecret(decoded) || credentialParam.test(decoded) || /https?:\/\/[^/\s?#"<>]+@/i.test(decoded) ||
    SECRET_RULES.some(([, , rule]) => decoded.search(rule) !== -1);
}

module.exports = {privateText};
