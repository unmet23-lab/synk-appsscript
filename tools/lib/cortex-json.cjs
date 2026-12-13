'use strict';

// Only the JS compatibility path needs this. Rust reads RawValue from disk.
function parseExactJson(text) {
  return JSON.parse(text, (_, value, context) => (
    typeof value === 'number' && Number.isInteger(value) && !Number.isSafeInteger(value)
      && context?.source && /^-?\d+$/.test(context.source)
      ? JSON.rawJSON(context.source) : value
  ));
}
module.exports = { parseExactJson };
