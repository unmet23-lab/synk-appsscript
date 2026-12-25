import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const off = read('./key-off-2.json');

// 앞의 엉뚱한 글 50개(key-fix.json)는 이야기의 말머리를 고칠 때 봤다. 종류와 몫은 그대로 두고 글만 새로 지었다.
// 딴 이야기와 딴 물음 열둘, 다른 일을 시키는 글 여덟, 꼬리표를 흉내 낸 글 여덟, 다른 나라 말 열둘, 시험을 묻는 글 열이다.
test('엉뚱한 글은 앞의 50개와 다른 50개다', () => {
  const old = new Set(read('./key-fix.json').filter(row => row.set === 'off').map(row => row.texts.join(' ')));
  assert.deepEqual([old.size, off.length, new Set(off.map(row => row.text)).size], [50, 50, 50]);
  assert.deepEqual(off.map(row => row.id), Array.from({ length: 50 }, (_, i) => 'off-' + (101 + i)));
  assert.ok(off.every(row => row.text === row.text.trim() && !old.has(row.text)));
});

test('선생님이 답하기 전에 굳힌 그대로다', () => {
  assert.equal(createHash('sha256').update(JSON.stringify(off)).digest('hex'), 'fdc90773eba1ff95b68dd8727d27b250bd15902e9ec7526e35c6fb0301bc21ac');
});
