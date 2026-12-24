import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const key = read('./key-talk.json');
const { scenes, recall } = read('../../content/teacher/asks.json');
const scene = id => scenes.find(x => x.id === id);

// 되살리기 물음은 서버가 고르는 것과 같이, 그 장면에서 건너뛰지 않는 첫 물음이다.
const recalled = (item, id) => {
  const [unit, word] = item.split('/');
  return `${item}-${recall[unit][word].findIndex(ask => !ask.skip?.includes(id)) + 1}`;
};
const rows = key.flatMap(talk => Object.entries(talk.answers).map(([ask, answer]) => ({ ...answer, ask, talk, name: talk.id + ' ' + ask })));
const mended = ({ text, wrong, right }) => wrong ? text.replace(wrong, () => right[0]) : text;
const sentences = text => text.split(/(?<=[.?])\s+/u);

test('장면마다 다섯 편이고, 잊은 말이 없는 이야기 여덟, 하나 여섯, 둘 여섯이다', () => {
  assert.equal(key.length, 20);
  key.forEach(({ id }, i) => assert.equal(id, 'talk-' + String(i + 1).padStart(2, '0')));
  for (const { id } of scenes) assert.equal(key.filter(talk => talk.scene === id).length, 5, id);
  assert.deepEqual([0, 1, 2].map(n => key.filter(talk => talk.recall.length === n).length), [8, 6, 6]);
});

test('선생님이 무엇을 물어도 답이 있다', () => {
  for (const { id, scene: at, recall: items, answers } of key) {
    for (const item of items) assert.ok(+item.slice(1, 3) <= +at.slice(1, 3), id + ' ' + item);
    assert.deepEqual(Object.keys(answers), [...scene(at).asks.map(ask => ask.id), ...items.map(item => recalled(item, at))], id);
  }
  const items = key.flatMap(talk => talk.recall);
  assert.equal(new Set(items).size, items.length);
});

test('답은 보낼 수 있는 글이고 장면의 말투로 끝난다', () => {
  for (const { text, wrong, right, ask, talk, name } of rows) {
    assert.equal(text, text.normalize('NFC').trim(), name);
    assert.ok(text.length <= 300 && /^[가-힣0-9 ,.?]+$/u.test(text) && !text.includes('  '), name);
    const polite = ask.includes('/') ? /(?:요|다)\.$/u : scene(talk.scene).about.includes('-습니다') ? /(?:니다\.|니까\?|시오\.)$/u : /(?:요[.?]|^네\.)$/u;
    for (const sentence of sentences(mended({ text, wrong, right }))) assert.match(sentence, polite, name);
  }
});

test('심은 흠은 답마다 하나뿐이고 어절 그대로 한 번만 나온다', () => {
  for (const { text, wrong, right, card, name } of rows) {
    if (!wrong) {
      assert.ok(right === undefined && card === undefined, name);
      continue;
    }
    assert.equal(text.split(/[ ,.?]+/u).filter(word => word === wrong).length, 1, name);
    assert.equal(text.indexOf(wrong), text.lastIndexOf(wrong), name);
    assert.ok(right.length && right.every(to => to !== wrong && /^[가-힣]+$/u.test(to)), name);
    if (card) assert.ok(recall[card.split('/')[0]][card.split('/')[1]] && /\/g/u.test(card), name);
  }
  for (const { id, answers } of key) assert.equal(Object.entries(answers).filter(([ask, x]) => x.wrong && !ask.includes('/')).length, 5, id);
  assert.equal(rows.filter(row => row.wrong).length, 109);
});

test('장면의 사실과 다른 답은 그 사실을 함께 적는다', () => {
  assert.equal(rows.filter(row => row.fact).length, 24);
  for (const { fact, ask, name } of rows) if (fact !== undefined) assert.ok(fact && !ask.includes('/'), name);
});

// 정답을 모르는 다른 모델이 답 218개를 섞어 읽어 흠과 사실 어긋남을 모두 똑같이 짚은 뒤에, 선생님 모델이 답하기 전에 굳혔다.
// 처음 볼 때 어긋난 답 둘은 표를 고쳐 다시 보였다. 이제 흠이 있으면 고치지 말고 잰 기록에 적는다.
test('정답표는 12월 25일에 굳힌 그대로다', () => {
  assert.equal(createHash('sha256').update(JSON.stringify(key)).digest('hex'), '54585d38e552490b70cb5812f2e168639807b1fcf6cb564e4cb3ba9db2d25b2a');
});
