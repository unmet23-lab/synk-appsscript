import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { check, checkResult, letters, order } from './deck.mjs';

const at = new URL('decks/', import.meta.url), decks = readdirSync(at).map((f) => JSON.parse(readFileSync(new URL(f, at), 'utf8')));
test('본보기 묶음이 모두 약속한 꼴이다', () => { assert.ok(decks.length >= 5); for (const d of decks) assert.equal(check(d).join('\n'), '', d.id); });
test('어긋난 묶음을 잡아낸다', () => {
  assert.match(check({ id: 'x', app: 'level', items: [{ id: 'a', kind: 'word', ko: '물', mean: { mn: 'ус' } }] }).join(), /뜻이 en로 없다/);
  assert.match(check({ id: 'x', app: 'level', items: [{ id: 'a', kind: 'word', ko: '물', mean: { mn: 'ус', en: 'water' }, line: { ko: '물을 마셔요.' } }] }).join(), /자리/);
  assert.match(check({ id: 'x', app: 'hangul', weak: ['b'], items: [{ id: 'a', kind: 'letter', ko: 'ㅁ' }] }).join(), /weak/);
});
test('약한 말이 먼저 오고, 씨앗이 같으면 차례가 같다', () => {
  const d = { ...decks[0], weak: decks[0].items.slice(-2).map((x) => x.id) }, a = order(d, 7).map((x) => x.id);
  assert.equal(new Set(a.slice(0, 2)).size, 2); assert.ok(a.slice(0, 2).every((id) => d.weak.includes(id)));
  assert.equal(a.join(), order(d, 7).map((x) => x.id).join()); assert.equal(new Set(a).size, d.items.length);
});
test('결과에 묶음에 없는 말이나 모르는 갈래를 적지 못한다', () => {
  const d = decks[0], id = d.items[0].id, good = { game: 'beat', deck: d.id, seconds: 90, items: [{ id, right: true, first: true, how: 'hear' }] };
  assert.equal(checkResult(good, d).length, 0); assert.match(checkResult({ ...good, items: [{ id: '없음', right: true, first: true, how: 'tap' }] }, d).join(), /묶음에 없는 말.*how가 tap/);
});
test('글자를 낱자로 푼다', () => { assert.equal(letters('물').join(''), 'ㅁㅜㄹ'); assert.equal(letters('빵이').join(''), 'ㅃㅏㅇㅇㅣ'); assert.equal(letters('A').join(''), 'A'); });
