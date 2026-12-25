import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const key = read('./key-talk-2.json'), before = read('./key-talk.json');
const { scenes, recall } = read('../../content/teacher/asks.json');

// 맞장구와 되살리기 물음을 고친 뒤에 볼 새 이야기다. 앞의 스무 편(key-talk.json)에서 드러난 흠을 고쳤으니, 고칠 때 보지 않은 글로 한 번 더 본다.
// 학생이 되묻거나, 모른다고 하거나, 장면과 다르게 말하거나, 마음을 말하거나, 수를 여럿 말하는 답을 일부러 섞었다.
test('열 편이고, 앞의 스무 편과 답도 되살리는 말도 겹치지 않으며, 무엇을 물어도 답이 있다', () => {
  assert.deepEqual(key.map(talk => talk.id), Array.from({ length: 10 }, (_, i) => 'talk-' + (21 + i)));
  const old = new Set(before.flatMap(talk => Object.values(talk.answers).map(x => x.text))), items = key.flatMap(talk => talk.recall);
  assert.equal(new Set([...items, ...before.flatMap(talk => talk.recall)]).size, items.length + before.flatMap(talk => talk.recall).length);
  for (const { id, scene: at, recall: words, answers } of key) {
    const scene = scenes.find(x => x.id === at), asked = words.map(item => {
      const [unit, word] = item.split('/');
      return item + '-' + (recall[unit][word].findIndex(ask => !ask.skip?.includes(at)) + 1);
    });
    assert.deepEqual(Object.keys(answers), [...scene.asks.map(ask => ask.id), ...asked], id);
    for (const [ask, { text, wrong, right }] of Object.entries(answers)) {
      const name = id + ' ' + ask, mended = wrong ? text.replace(wrong, () => right[0]) : text;
      assert.ok(!old.has(text) && text === text.normalize('NFC').trim() && /^[가-힣0-9 ,.?]+$/u.test(text) && !text.includes('  '), name);
      if (wrong) assert.equal(text.split(wrong).length, 2, name);
      const polite = ask.includes('/') ? /(?:요|다)[.?]$/u : scene.about.includes('-습니다') ? /(?:니다\.|니까\?|시오\.)$/u : /요[.?]$/u;
      for (const sentence of mended.split(/(?<=[.?])\s+/u)) if (sentence !== '네, 선배.') assert.match(sentence, polite, name);
    }
  }
});

test('선생님이 답하기 전에 굳힌 그대로다', () => {
  assert.equal(createHash('sha256').update(JSON.stringify(key)).digest('hex'), 'c41a88f6bae5ecb159ad5a69029e6e6cb218451b09c15727f4b45db09522c894');
});
