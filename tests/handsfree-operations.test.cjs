'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

test('영수증 등록과 외부 사본 감시의 재실행, 실패, 복구', async (t) => {
  const py = process.env.SYNK_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const result = spawnSync(py, ['-B','-X','utf8',path.join(__dirname,'handsfree-operations.py'),'-v'], { encoding:'utf8', windowsHide:true });
  assert.equal(result.status,0,result.stderr || String(result.error));
  const invoiceTest = result.stderr.split(/\r?\n/).find(line => line.startsWith('test_pdf_currency_in_matching_invoice '));
  assert.ok(invoiceTest, '실제 PDF 판독 시험 결과가 필요합니다');
  await t.test('14쪽 발급처 PDF의 통화를 같은 청구서와 연결한다', (pdf) => {
    if (invoiceTest.includes('PDF parser missing: PyMuPDF')) return pdf.skip('PyMuPDF가 설치된 운영 PC에서 실행');
    assert.match(invoiceTest, /\.\.\. ok$/);
  });
});
