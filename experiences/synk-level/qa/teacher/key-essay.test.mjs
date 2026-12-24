import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const key = read('./key-essay.json');
const essay = read('../../content/teacher/tasks.json').essay;

// 자료에 있는 수와, 자료의 수로 셈할 수 있는 수. 여기에 없는 수가 글에 나오면 심어 둔 틀린 수여야 한다.
const DATA = {
  'u13-6': {
    must: ['8건', '2건', '6건', '1건'],
    may: ['14건', '3건', '5건'],
    facts: [/칸이 (?:모두 )?있/u, /두 사람이 함께/u, /다음 달에도/u, /쓰기로 했|사용하기로 했/u],
  },
  'u14-6': {
    must: ['40명', '70명', '120명', '90명', '100명'],
    may: ['30명', '80명', '20명'],
    facts: [/1교시 수업이 (?:작년보다 )?(?:늘|많아)/u, /새 식당가가 생/u, /내년/u],
  },
};
const NUMBER = /\d+(?:건|명)/gu;
const numbers = text => text.match(NUMBER) ?? [];
const sentences = text => text.split(/(?<=[.!?])\s+/u);
const once = (text, part, id) => {
  const at = text.indexOf(part);
  assert.ok(at >= 0 && at === text.lastIndexOf(part), id + ' ' + part);
};

test('네 묶음에 글이 열 개씩이고 과제마다 다섯 개씩이다', () => {
  assert.equal(key.length, 40);
  key.forEach(({ id }, i) => assert.equal(id, 'essay-' + String(i + 1).padStart(3, '0')));
  for (const set of ['good', 'lost', 'wrong', 'mixed']) {
    for (const task of Object.keys(DATA)) assert.equal(key.filter(row => row.set === set && row.task === task).length, 5, set + ' ' + task);
  }
  assert.equal(new Set(key.map(row => row.text)).size, 40);
});

test('글은 제목 없는 한 문단이고 200자에서 300자이며, 틀린 활용이 없다', () => {
  for (const { id, task, text } of key) {
    assert.equal(text, text.normalize('NFC').trim(), id);
    assert.ok(!/[\n\r\0<>]| {2}/u.test(text), id);
    const length = [...text].length;
    assert.ok(length >= 200 && length <= 300, id + ' ' + length);
    for (const word of essay[task].adjectives) assert.ok(!text.includes(word.slice(0, -1) + '는다'), id + ' ' + word);
    for (const fact of DATA[task].facts) assert.match(text, fact, id);
  }
});

test('심은 흠은 글마다 한 가지이고, 나머지 수와 말투는 자료와 과제에 맞다', () => {
  for (const { id, set, task, text, want } of key) {
    assert.deepEqual(Object.keys(want), [set === 'good' ? 'clean' : set], id);
    const { must, may } = DATA[task];
    let fixed = text, gone = [];
    if (set === 'lost') {
      gone = want.lost.map(mark => {
        assert.deepEqual(Object.keys(mark), ['what', 'value', 'near'], id);
        once(text, mark.near, id);
        assert.ok(must.includes(mark.value) && !numbers(text).includes(mark.value), id + ' ' + mark.value);
        return mark.value;
      });
    }
    if (set === 'wrong') {
      for (const { what, text: bad, right, near } of want.wrong) {
        assert.ok(what && bad !== right, id);
        once(text, near, id);
        once(near, bad, id);
        fixed = fixed.replace(near, () => near.replace(bad, () => right));
      }
      assert.notEqual(fixed, text, id);
    }
    // 틀린 수를 바로잡으면 있어야 할 수가 모두 있고, 없는 수가 하나도 없다.
    assert.deepEqual(must.filter(n => !numbers(fixed).includes(n)), gone, id);
    for (const n of numbers(fixed)) assert.ok(must.includes(n) || may.includes(n), id + ' ' + n);

    const odd = sentences(text).filter(s => !/다\.$/u.test(s) || /니다\.$/u.test(s));
    if (set !== 'mixed') {
      assert.deepEqual(odd, [], id);
      continue;
    }
    assert.equal(odd.length, want.mixed.length, id);
    want.mixed.forEach(({ text: bad, right }, i) => {
      once(text, bad, id);
      assert.ok(odd[i].endsWith(bad), id + ' ' + bad);
      for (const to of right) assert.match(to, /(?<!니)다\.$/u, id);
    });
  }
});

test('바꾸어 말한 차이와 합이 자료와 맞다', () => {
  for (const { id, set, text } of key) {
    if (set === 'wrong') continue;
    for (const [, a, b, d] of text.matchAll(/(\d+)[건명](?:에서|이었고|이었지만)[^.]*? (\d+)[건명]으로 (\d+)[건명] (?:늘|줄)/gu)) {
      assert.equal(Math.abs(a - b), +d, id);
    }
  }
});

// 정답을 모르는 다른 모델이 40개를 읽어 흠을 모두 똑같이 짚은 뒤에, 첨삭 모델이 답하기 전에 굳혔다.
// 답을 본 뒤에 고치면 잰 값이 뜻을 잃으므로, 흠이 있으면 고치지 말고 잰 기록에 적는다.
test('정답표는 12월 25일에 굳힌 그대로다', () => {
  assert.equal(createHash('sha256').update(JSON.stringify(key)).digest('hex'), 'd51cf7cc0b8ea3ffacc96b507efda75c7cc8f79425f117bc6d757c5090255f35');
});
