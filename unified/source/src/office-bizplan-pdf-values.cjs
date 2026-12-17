'use strict';

// A value used for layout inference must be complete. A trailing separator or
// date has digits, but neither is a standalone financial observation.
const number = String.raw`(?:\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+|\d+)(?:\.\d+)?`;
const scales = '십백천만억조';
const units = '(?:원|명|개|건|%)';
const decimalValue = new RegExp('^'+number+'(?:\\s*['+scales+'](?:\\s*'+number+')?)*\\s*'+units+'?$','u');
const digit='[일이삼사오육칠팔구]';
const group='(?:'+digit+'?천)?(?:'+digit+'?백)?(?:'+digit+'?십)?'+digit+'?';
const writtenNumber=new RegExp('^(?:[영공]|(?:'+group+'조)?(?:'+group+'억)?(?:'+group+'만)?'+group+')$','u');

function isMeasuredValue(text) {
  if (typeof text !== 'string' || text.length>96) return false;
  let value=text.normalize('NFKC').trim();
  if (!/^[\d₩$€(−+영공일이삼사오육칠팔구십백천만억조-]/u.test(value)) return false;
  if (value.startsWith('(') && value.endsWith(')')) value=value.slice(1,-1).trim();
  value=value.replace(/^(?:[₩$€]\s*[-+−]?|[-+−]\s*[₩$€]?)\s*/u,'').replace(/\s*([,.])\s*/gu,'$1');
  if (decimalValue.test(value)) return true;
  const korean=/^([영공일이삼사오육칠팔구십백천만억조][영공일이삼사오육칠팔구십백천만억조\s]*?)(\s*)(원|명|개|건)$/u.exec(value);
  if (!korean) return false;
  const count=korean[1].replace(/\s+/gu,'');
  if (!writtenNumber.test(count)) return false;
  // One unseparated syllable plus a counter can also be an ordinary Korean
  // noun. An explicit unit boundary or a compound numeral provides evidence.
  return Boolean(korean[2]) || count.length>=2 || /^[십백천만억]$/u.test(count);
}

function isRecordValue(text) {
  return isMeasuredValue(text) || (typeof text==='string' && /^\d+(?:\.\s*\d{1,2}){0,2}\.$/u.test(text.trim()));
}

// An aligned column in a borderless table can hold dates, account numbers or
// placeholders. These give evidence for row order without implying an amount.
function isTabularValue(text) {
  if (typeof text!=='string') return false;
  if (isMeasuredValue(text)) return true;
  const value=text.trim();
  return /^(?:[\s\d₩$.,%()+−–—-]+|[일이삼사오육칠팔구십백천만억]+)(?:원|명|건|개|만\s?원|억\s?원)?$/u.test(value);
}

module.exports={isMeasuredValue,isRecordValue,isTabularValue};
