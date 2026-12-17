'use strict';

const supported = new Set(Intl.supportedValuesOf('currency'));
// ISO 4217 List One의 기금 단위는 Intl의 유통 통화 목록에서 빠진다.
const digits = new Map(Object.entries({ XAD: 2, BOV: 2, CLF: 4, COU: 2, MXV: 2, CHE: 2, CHW: 2, USN: 2, UYI: 0, UYW: 4 }));

function currencyDigits(currency) {
  if (!digits.has(currency)) {
    if (!supported.has(currency)) return null;
    const format = new Intl.NumberFormat('en', { style: 'currency', currency });
    digits.set(currency, format.resolvedOptions().maximumFractionDigits);
  }
  return digits.get(currency);
}

// 문자열로 전달받아 통화의 최소 단위보다 작거나 JS에서 달라지는 금액은 보류한다.
function normalizeAmounts(rows, counts) {
  return rows.filter(row => {
    const places = currencyDigits(row.currency);
    if (places === null) {
      counts.invalid += 1;
      return false;
    }
    const [whole, fraction = ''] = row.amount.split('.');
    const cents = fraction.replace(/0+$/, '');
    const exact = whole + cents.padEnd(places, '0');
    const amount = Number(row.amount);
    const scaled = Math.round(amount * 10 ** places);
    if (cents.length > places || !Number.isSafeInteger(scaled) || scaled <= 0 ||
        BigInt(scaled) !== BigInt(exact) || scaled / 10 ** places !== amount) {
      counts.invalid += 1;
      return false;
    }
    row.amount = amount;
    return true;
  });
}

module.exports = {currencyDigits, normalizeAmounts};
