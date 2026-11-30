'use strict';

const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {currencyDigits, normalizeAmounts} = require('../../desktop/src/card-currency.cjs');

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
