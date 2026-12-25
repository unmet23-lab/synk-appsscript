import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const key = read('./key-essay-3.json');

// 첨삭 지시문과 모델은 앞의 예순 편(key-essay.json, key-essay-2.json)을 여러 번 물으며 골랐다. 그 예순 편에만 맞는 것이 아닌지 보려고 따로 지은 마흔 편이다.
// 짜임은 첫 정답표와 같다. 그래서 처음 정한 기준을 그대로 댄다.
const MUST = { 'u13-6': ['8건', '2건', '6건', '1건'], 'u14-6': ['40명', '70명', '120명', '90명', '100명'] };
const numbers = text => text.match(/\d+(?:건|명)/gu) ?? [];
const once = (text, part, id) => {
  const at = text.indexOf(part);
  assert.ok(at >= 0 && at === text.lastIndexOf(part), id + ' ' + part);
};

test('맞는 글, 수를 뺀 글, 수를 틀린 글, 말투가 섞인 글이 열 편씩이고, 앞의 예순 편과 겹치지 않는다', () => {
  key.forEach(({ id }, i) => assert.equal(id, 'essay-' + String(i + 61).padStart(3, '0')));
  assert.deepEqual(['good', 'lost', 'wrong', 'mixed'].map(set => key.filter(row => row.set === set).length), [10, 10, 10, 10]);
  for (const task of Object.keys(MUST)) for (const set of ['good', 'lost', 'wrong', 'mixed']) assert.equal(key.filter(row => row.set === set && row.task === task).length, 5, set + ' ' + task);
  const texts = new Set([...read('./key-essay.json'), ...read('./key-essay-2.json'), ...key].map(row => row.text));
  assert.equal(texts.size, 100);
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

// 정답을 모르는 다른 모델이 마흔 편을 읽어 본 뒤에, 첨삭을 물어보기 전에 굳혔다.
test('정답표는 12월 25일에 굳힌 그대로다', () => {
  assert.equal(createHash('sha256').update(JSON.stringify(key)).digest('hex'), '59a6e8cf081e937a4001b06a2a2797e9908e1e06d8ba1a554911f1b3083939ac');
});
