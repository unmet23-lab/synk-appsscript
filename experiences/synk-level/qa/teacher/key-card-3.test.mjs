import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';

const text = (name) => readFileSync(new URL(name, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const raw = text('./key-card-3.json'), key = JSON.parse(raw), old = ['./key-card.json', './key-card-2.json'].flatMap(name => JSON.parse(text(name)));
const RULES = ['u13/g01', 'u13/g02', 'u13/g03', 'u13/g04', 'u14/g01', 'u14/g02', 'u14/g03', 'u14/g04'];
const split = (row) => row.texts[0].split(/(?<=[.!?]) /u);

// 앞의 카드 문장 216개는 카드를 고칠 때 봤으므로 다시 만들었다. 풀이로 까닭을 알 수 있는 고침 일흔여덟 개와,
// 풀이에 없는 규칙으로 고쳤거나(「만들은」을 「만든」으로) 문형과 상관없는 말이 틀린 서른 개다. 뒤의 것에는 카드가 붙으면 안 된다.
test('글 서른여섯 편에 문장이 셋씩이고, 앞에서 쓴 문장은 없다', () => {
  assert.equal(key.length, 36);
  const seen = new Set(old.flatMap(split));
  const all = key.flatMap(({ id, set, task, texts, want }, i) => {
    assert.deepEqual([id, set, texts.length], ['card-' + (i + 201), 'card', 1]);
    assert.ok(['u13-4', 'u14-4'].includes(task), id);
    const sentences = split({ texts });
    assert.deepEqual([sentences.length, want.sentences.length], [3, 3], id);
    return want.sentences.map((s, k) => {
      assert.equal(sentences[k].split(s.wrong).length, 2, id + ' ' + s.wrong);
      assert.ok(s.right !== s.wrong && (s.rule === null || RULES.includes(s.rule)) && !seen.has(sentences[k]), id);
      return { ...s, text: sentences[k] };
    });
  });
  assert.equal(new Set(all.map((s) => s.text)).size, 108);
  assert.equal(all.filter((s) => s.rule === null).length, 30);
  for (const rule of RULES) assert.ok(all.filter((s) => s.rule === rule).length >= 8, rule);
});

test('선생님이 답하기 전에 굳힌 그대로다', () => {
  assert.equal(createHash('sha256').update(raw).digest('hex'), '62daff28435123640632ed5bbfb64c7310c40aa11f869340248c262646af256a');
});
