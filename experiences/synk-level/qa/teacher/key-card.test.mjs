import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';

const raw = readFileSync(new URL('./key-card.json', import.meta.url), 'utf8').replaceAll('\r\n', '\n'), key = JSON.parse(raw);
const RULES = ['u13/g01', 'u13/g02', 'u13/g03', 'u13/g04', 'u14/g01', 'u14/g02', 'u14/g03', 'u14/g04'];

// 풀이 카드가 고친 까닭과 맞는지 볼 문장이다. 여는 기준은 카드 100개를 보라고 하는데, 짧은 글 257개에서는 카드가 스물다섯 개만 붙었다.
// 문형 여덟 가지에서 자주 틀리는 꼴 아흔한 개와, 문형은 맞고 다른 말이 틀린 열일곱 개다. 뒤의 것에는 카드가 붙으면 안 된다.
test('글 서른여섯 편에 문장이 셋씩이고, 틀린 말은 한 번씩만 나온다', () => {
  assert.equal(key.length, 36);
  const all = key.flatMap(({ id, set, task, texts, want }, i) => {
    assert.deepEqual([id, set, texts.length], ['card-' + String(i + 1).padStart(2, '0'), 'card', 1]);
    assert.ok(['u13-4', 'u14-4'].includes(task), id);
    const sentences = texts[0].split(/(?<=[.!?]) /u);
    assert.deepEqual([sentences.length, want.sentences.length], [3, 3], id);
    return want.sentences.map((s, k) => {
      assert.equal(sentences[k].split(s.wrong).length, 2, id + ' ' + s.wrong);
      assert.ok(s.right !== s.wrong && (s.rule === null || RULES.includes(s.rule)), id);
      return { ...s, text: sentences[k] };
    });
  });
  assert.equal(new Set(all.map((s) => s.text)).size, 108);
  assert.equal(all.filter((s) => s.rule === null).length, 17);
  for (const rule of RULES) assert.ok(all.filter((s) => s.rule === rule).length >= 10, rule);
});

test('선생님이 답하기 전에 굳힌 그대로다', () => {
  assert.equal(createHash('sha256').update(raw).digest('hex'), 'dd55b87407f697f74d602e0b302f7f09280959ba99f3666e2a6c82e5991235ab');
});
