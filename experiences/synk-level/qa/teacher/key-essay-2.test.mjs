import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const key = read('./key-essay-2.json');

// 첨삭 지시문은 앞의 40편(key-essay.json)을 보고 고쳤다. 그 40편만 맞춘 것이 아닌지 보려고 따로 지은 스무 편이다.
// 맞게 쓴 열 편은 합과 차, 견줌을 셈해 넣거나 까닭을 앞에 두었다. 앞의 40편에서 첨삭이 잘못 짚던 모양이다.
const MUST = { 'u13-6': ['8건', '2건', '6건', '1건'], 'u14-6': ['40명', '70명', '120명', '90명', '100명'] };
const numbers = text => text.match(/\d+(?:건|명)/gu) ?? [];
const once = (text, part, id) => {
  const at = text.indexOf(part);
  assert.ok(at >= 0 && at === text.lastIndexOf(part), id + ' ' + part);
};

test('맞는 글 열 편과 흠을 한 가지씩 심은 글 열 편이고, 앞의 40편과 겹치지 않는다', () => {
  key.forEach(({ id }, i) => assert.equal(id, 'essay-' + String(i + 41).padStart(3, '0')));
  assert.deepEqual(['good', 'lost', 'wrong', 'mixed'].map(set => key.filter(row => row.set === set).length), [10, 3, 3, 4]);
  for (const task of Object.keys(MUST)) assert.equal(key.filter(row => row.set === 'good' && row.task === task).length, 5, task);
  const texts = new Set([...read('./key-essay.json'), ...key].map(row => row.text));
  assert.equal(texts.size, 60);
});

test('글은 제목 없는 200자에서 300자이고, 심은 흠 말고는 수와 말투가 자료와 과제에 맞다', () => {
  for (const { id, set, task, text, want } of key) {
    assert.ok(text === text.normalize('NFC').trim() && !/[\n\r\0<>]| {2}/u.test(text), id);
    const length = [...text].length;
    assert.ok(length >= 200 && length <= 300, id + ' ' + length);
    assert.deepEqual(Object.keys(want), [set === 'good' ? 'clean' : set], id);
    let fixed = text;
    for (const { near, text: bad, right } of want.wrong ?? []) {
      once(text, near, id);
      once(near, bad, id);
      fixed = fixed.replace(near, () => near.replace(bad, () => right));
    }
    for (const { near } of want.lost ?? []) once(text, near, id);
    assert.deepEqual(MUST[task].filter(n => !numbers(fixed).includes(n)), (want.lost ?? []).map(mark => mark.value), id);
    const odd = text.split(/(?<=[.!?])\s+/u).filter(s => !/다\.$/u.test(s) || /니다\.$/u.test(s));
    assert.equal(odd.length, want.mixed?.length ?? 0, id);
    (want.mixed ?? []).forEach((mark, i) => assert.ok(odd[i].endsWith(mark.text), id + ' ' + mark.text));
  }
});

// 정답을 모르는 다른 모델이 스무 편을 읽어 모두 똑같이 본 뒤에, 고친 지시문으로 재기 전에 굳혔다.
test('정답표는 12월 25일에 굳힌 그대로다', () => {
  assert.equal(createHash('sha256').update(JSON.stringify(key)).digest('hex'), 'a124dc7f8cc20c344c4a5572a8860615a51e08bb2d3bd55ebb714c48ff09c907');
});
