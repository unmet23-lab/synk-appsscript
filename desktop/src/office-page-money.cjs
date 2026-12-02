'use strict';

function fold(value) {
  return String(value ?? '').normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/gu, '')
    .replace(/&nbsp;/gi, ' ').replace(/[‘’]/gu, "'").replace(/[“”]/gu, '"').replace(/\s+/gu, ' ').trim();
}

const numeric = String.raw`(?:\d{1,3}(?:,\d{3}){1,4}|\d{1,13})`;
const amount = numeric + String.raw`(?:\s*만(?:\s*\d{1,4}(?:\s*천(?:\s*\d{1,3})?)?)?|\s*천(?:\s*\d{1,3})?)?`;
const money = new RegExp(String.raw`(?<![\d.,])(?:₩\s*(${amount})\s*원?|(${amount})\s*원)(?![\d.,]\d)`, 'gu');
const saleLabel = /(?:할인가|판매가|특가|혜택가|최종가)(?:격)?\s*[:：]?\s*$/u;
const excludedPrice = /(?:적립(?:금|액)?|포인트|쿠폰(?:값|가|금액|할인)?|배송비|택배비|당|정가|소비자가|원가)\s*[:：]?\s*$/u;

function moneyTokens(text) {
  const result = [];
  for (const match of text.matchAll(money)) {
    const raw = (match[1] || match[2]).replace(/[,\s]/gu, '');
    const parts = /^(?:(\d+)만)?(?:(\d+)천)?(\d+)?$/u.exec(raw);
    if (!parts) continue;
    const value = Number(parts[1] || 0) * 10000 + Number(parts[2] || 0) * 1000 + Number(parts[3] || 0);
    if (Number.isSafeInteger(value)) result.push({value, start: match.index, end: match.index + match[0].length});
  }
  return result;
}

function one(values) {
  const unique = new Set(values);
  if (unique.size === 1) return unique.values().next().value;
}

function markedSales(text) {
  return moneyTokens(text).filter(t => saleLabel.test(text.slice(Math.max(0, t.start - 24), t.start))).map(t => t.value);
}

function parsePrice(input) {
  const text = fold(input);
  const sale = markedSales(text);
  if (sale.length) return one(sale);
  const remaining = moneyTokens(text).filter(t => !excludedPrice.test(text.slice(Math.max(0, t.start - 24), t.start)));
  return one(remaining.map(t => t.value));
}

const special = /(?:도서\s*산간|제주|추가(?:\s*배송)?|정기\s*배송|회원\s*전용)/u;
function parseShipping(input) {
  const free = [], fees = [];
  for (let part of fold(input).split(/[/|·;\n]/u)) {
    const stop = part.search(special);
    if (stop !== -1) part = part.slice(0, stop);
    if (/(?:전\s*상품|모든\s*상품|전\s*품목|조건\s*없이)[^.!?]{0,20}무료\s*배송/u.test(part)) free.push(0);
    for (const t of moneyTokens(part)) {
      const left = part.slice(0, t.start), right = part.slice(t.end);
      if (/^\s*이상(?:\s*(?:주문|구매|결제))?(?:\s*시)?\s*(?:배송비?\s*)?무료/u.test(right) ||
          /무료\s*배송\s*[(（]\s*$/u.test(left) && /^\s*이상/u.test(right) ||
          /^\s*미만(?:\s*(?:주문|구매|결제))?(?:\s*시)?\s*(?:배송비|택배비)/u.test(right)) free.push(t.value);
      else if (/(?:배송비|택배비)(?:는|가)?\s*[:：]?\s*$/u.test(left)) fees.push(t.value);
    }
  }
  const freeOver = one(free), fee = one(fees);
  return {...(freeOver !== undefined && {freeOver}), ...(fee !== undefined && {fee})};
}

module.exports = {fold, moneyTokens, parsePrice, parseShipping, markedSales};
