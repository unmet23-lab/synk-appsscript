'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

test('영수증 등록과 외부 사본 감시의 재실행, 실패, 복구', () => {
  const py = process.env.SYNK_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const result = spawnSync(py, ['-B','-X','utf8',path.join(__dirname,'handsfree-operations.py')], { encoding:'utf8', windowsHide:true });
  assert.equal(result.status,0,result.stderr || String(result.error));
});
