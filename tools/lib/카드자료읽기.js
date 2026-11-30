'use strict';

const path = require('node:path');
const { spawnSync } = require('node:child_process');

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

/** 각 입력 폴더 안의 명세와 영수증을 로컬에서만 읽는다. 원본 경로나 행을 오류에 싣지 않는다. */
function readInputs(dir, { now } = {}) {
  const roots = (Array.isArray(dir) ? dir : [dir]).map(root => path.resolve(root));
  const python = process.env.SYNK_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const result = spawnSync(python, [
    '-B', '-X', 'utf8', path.join(__dirname, '카드자료읽기.py'), now == null ? '-' : String(now / 1000), ...roots,
  ], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (result.error?.code === 'ENOENT') {
    throw Object.assign(new Error('카드 자료를 읽을 Python 3을 찾지 못했습니다.'), { code: 'CARD_PYTHON_MISSING' });
  }
  if (result.status !== 0 || result.error) throw new Error('카드 자료 폴더를 끝까지 읽지 못했습니다.');
  const parsed = JSON.parse(result.stdout);
  parsed.statements = normalizeAmounts(parsed.statements, parsed.coverage.rows);
  parsed.receipts = normalizeAmounts(parsed.receipts, parsed.coverage.rows);
  return parsed;
}

module.exports = { readInputs, currencyDigits };
