import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const key = read('./key-talk-3.json'), before = [...read('./key-talk.json'), ...read('./key-talk-2.json')];
const { scenes, recall } = read('../../content/teacher/asks.json');
const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// 앞의 서른 편은 맞장구의 말머리를 고칠 때 봤다. 마지막으로 한 번만 물을 새 스무 편이다.
// 첫 스무 편처럼 잊은 말이 없는 것 여덟, 하나인 것 여섯, 둘인 것 여섯이고, 답의 절반쯤에 틀린 곳을 하나씩 심었다.
test('스무 편이고, 앞의 서른 편과 답이 겹치지 않으며, 무엇을 물어도 답이 있다', () => {
  assert.deepEqual(key.map(talk => talk.id), Array.from({ length: 20 }, (_, i) => 'talk-' + (31 + i)));
  assert.deepEqual([0, 1, 2].map(n => key.filter(talk => talk.recall.length === n).length), [8, 6, 6]);
  assert.deepEqual(scenes.map(scene => key.filter(talk => talk.scene === scene.id).length), [5, 5, 5, 5]);
  const old = new Set(before.flatMap(talk => Object.values(talk.answers).map(x => x.text))), seen = new Set();
  let faults = 0;
  for (const { id, scene: at, recall: words, answers } of key) {
    const scene = scenes.find(x => x.id === at), asked = words.map(item => {
      const [unit, word] = item.split('/');
      return item + '-' + (recall[unit][word].findIndex(ask => !ask.skip?.includes(at)) + 1);
    });
    assert.deepEqual(Object.keys(answers), [...scene.asks.map(ask => ask.id), ...asked], id);
    for (const [ask, { text, wrong, right }] of Object.entries(answers)) {
      const name = id + ' ' + ask, mended = wrong ? text.replace(wrong, () => right[0]) : text;
      assert.ok(!old.has(text) && !seen.has(text) && text === text.normalize('NFC').trim() && /^[가-힣0-9 ,.?]+$/u.test(text) && !text.includes('  '), name);
      seen.add(text);
      if (wrong) { faults++; assert.equal(text.split(wrong).length, 2, name); assert.notEqual(mended, text, name); }
      const polite = ask.includes('/') ? /(?:요|다)[.?]$/u : scene.about.includes('-습니다') ? /(?:니다\.|니까\?|시오\.)$/u : /요[.?]$/u;
      for (const sentence of mended.split(/(?<=[.?])\s+/u)) assert.match(sentence, polite, name);
    }
  }
  assert.equal(faults, 100);
});

test('선생님이 답하기 전에 굳힌 그대로다', () => {
  assert.equal(sha(key), '552354461e08d6192a8c23fc4837527f39770e2e565b3bd4ba2b1ecea1c50b7f');
});
