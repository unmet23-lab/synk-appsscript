'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeDiff, analyzeNewFile } = require('../tools/lib/시험약화점검.js');

const header = 'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@\n';
const cases = [
  ['문맥에 있는 다음 시험으로 skip 이동', "-test('a', { skip: true }, fn)\n+test('a', fn)\n test(\n   'b',\n+  { skip: true },\n   fn)", ["skip_added"]],
  ['표식 없는 문맥 시험', "-test('a', { skip: true }, fn)\n+test('a', fn)\n test('b', fn)\n it.only('c', fn)", []],
  ['닫는 백틱 뒤 단언 삭제', "-done`);\n-  assert.equal(a, 1);\n-  assert.equal(b, 2);\n+done2`);", ["assert_decreased"]],
  ['문맥의 백틱 뒤 only', "  done`);\n+it.only('x', () => {})", ["only_added"]],
  ['변경된 백틱 뒤 skip', "+done`);\n+it.skip('x', fn)", ["skip_added"]],
  ['겉보기에는 짝이 맞는 백틱', "  done`;\n+it.skip('x', fn);\n const next = `text", ["skip_added"]],
  ['줄 끝 역슬래시 뒤 단언 삭제', " 'text\\\n-assert.equal(a, 1)", ["assert_decreased"]],
  ['JSDoc 계속 줄과 짝 없는 끝', "+ * 예: it.skip('x')\n+ 예: it.only('y') */\n+/* explicit\n+it.skip('z')\n+*/", []],
  ['주석 끝 뒤 코드', "+ * 예: it.skip('x') */ it.only('y', fn)", ["only_added"]],
];

for (const [name, body, kinds] of cases) {
  test(name, () => {
    const rows = analyzeDiff(header + body);
    assert.deepEqual(rows.map(r => r.kind), kinds);
    if (name === '닫는 백틱 뒤 단언 삭제') assert.match(rows[0].detail, /순감소 2/);
  });
}

test('새 파일의 여러 줄 템플릿과 블록 주석은 표식에서 제외한다', () => {
  const text = "const s = `text\nit.skip('x')\n`;\n/*\nit.only('y')\n*/\nit.skip('real', fn)";
  assert.deepEqual(analyzeNewFile('a.ts', text), [{ file: 'a.ts', kind: 'skip_added', detail: "it.skip('real', fn)" }]);
});
