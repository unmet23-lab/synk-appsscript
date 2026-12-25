import assert from 'node:assert/strict';
import test from 'node:test';
import { deckFor, GAMES, heardOf, leadOff, metOf, noted, remain, waysOf } from '../lib/game.mjs';
import { stepsOf } from '../lib/steps.mjs';
import { blockId, BLOCKS } from '../lib/unit.mjs';
import { packUnit } from '../tools/pack-units.mjs';
import { mixed } from './rhythm.mjs';

const units = ['u13', 'u14'].map((u) => packUnit(u).data), RECALLS = ['u13', 'u14'].flatMap((u) => ['01', '05', '09', '13', '17', '21'].map((n) => `${u}-${n}`));
const ALL = ['u13', 'u14'].flatMap((u) => Array.from({ length: BLOCKS }, (_, i) => blockId(u, i + 1))), before = (id) => ALL.slice(0, ALL.indexOf(id));
const wordOf = (q) => `${q.id.slice(0, 3)}.${q.item ?? q.id}`, asked = (id) => stepsOf(units, id).map((s) => s.q);

test('게임이 묻는다고 적은 말은 모두 원고에 있고, 저마다 뜻과 빈칸과 쓰기 물음을 갖고 있다', () => {
  const words = new Map(units.flatMap((u) => u.items.map((x) => [`${u.unit}.${x.id}`, u])));
  for (const [name, { units: mine, asks }] of Object.entries(GAMES)) for (const id of asks) { const u = words.get(id); assert.ok(u, `${name} ${id}`); assert.ok(mine.includes(u.unit), `${name} ${id}`); assert.deepEqual(u.recall.filter((q) => q.item === id.slice(4)).map((q) => [q.id, q.kind]), [['1', 'mean'], ['2', 'pick'], ['3', 'type']].map(([n, kind]) => [`${id.replace('.', '-')}-${n}`, kind]), id); }
});
test('첫날의 첫 되살리기는 종이로 바로 가고, 다음 날부터 그날까지 배운 말이 나오는 놀이가 선다', () => {
  assert.deepEqual(waysOf('u13-01', units, []), { list: [], best: 'paper' });
  for (const id of RECALLS.slice(1)) {
    const done = before(id), { list, best } = waysOf(id, units, done), mine = new Set(deckFor('road', units, done).known); assert.ok(list.length > 1 && list.at(-1) === 'paper', id); assert.ok(list.includes(best), `${id} ${best}`);
    for (const g of list.slice(0, -1)) assert.ok(GAMES[g].asks.some((x) => mine.has(x)), `${id} ${g}`);
  }
  assert.ok(!waysOf('u13-09', units, before('u13-09')).list.includes('kitchen')); assert.ok(waysOf('u14-17', units, before('u14-17')).list.includes('kitchen')); assert.deepEqual(waysOf('u13-02', units, before('u13-02')).list, []);
});
test('묶음에는 배운 말과 그 게임이 묻는 말만 담기고, 배운 말은 known에, 전에 틀린 말은 weak에 적힌다', () => {
  const deck = deckFor('song', units, before('u13-09'), { u13: ['u13-w06-3', 'u13-w13-2', 'u13-f03'] }); assert.equal(deck.id, 'level-u13'); assert.ok(deck.items.every((x) => x.day < 3 || GAMES.song.asks.includes(x.id))); for (const id of GAMES.song.asks) assert.ok(deck.items.some((x) => x.id === id), id); assert.deepEqual(deck.weak, ['u13.w06']); assert.deepEqual(deck.known, deck.items.filter((x) => x.day < 3).map((x) => x.id));
  assert.equal(deckFor('kitchen', units, []).items.length, units[1].items.length); assert.deepEqual(deckFor('kitchen', units, []).known, []); // 아직 배운 말이 없으면 그 게임의 말을 모두 건넨다
});
test('다음 단원의 말은 그 단원에 들어서기 전에는 게임에 나오지 않는다', () => {
  const from = (id) => [...new Set(deckFor('road', units, before(id)).items.map((x) => x.id.slice(0, 3)))], forms = (id) => deckFor('road', units, before(id)).items.filter((x) => x.kind === 'form').length;
  for (const id of RECALLS) assert.deepEqual(from(id), id < 'u14' ? ['u13'] : ['u13', 'u14'], id); for (const id of RECALLS) assert.ok(forms(id) >= 3, `${id} ${forms(id)}`);
  assert.deepEqual(from('u13-02'), ['u13']); assert.deepEqual([...new Set(deckFor('road', units, ALL).items.map((x) => x.id.slice(0, 3)))], ['u13', 'u14']); assert.ok(deckFor('kitchen', units, before('u13-09')).items.every((x) => x.id.startsWith('u14')));
});
test('결과는 말마다 하나로 모이고, 처음 답을 틀렸으면 놓친 말이고, 도움을 받아 알아들은 말은 놓친 말도 익은 말도 아니고, 안 배운 말은 빠진다', () => {
  const heard = heardOf({ items: [{ id: 'u13.g01', right: true, first: true }, { id: 'u13.w05', right: false, first: true }, { id: 'u13.w05', right: true, first: false }, { id: 'u13.g02', right: true, first: false }, { id: 'u13.w13', right: false, first: true }] }, units, before('u13-09'));
  assert.deepEqual(heard, [{ id: 'u13.g01', right: true }, { id: 'u13.w05', right: false }, { id: 'u13.g02', right: null }]); assert.deepEqual(heardOf(null, units, []), []);
  assert.deepEqual(heardOf({ items: [{ id: 'u13.g01', right: true, first: false }, { id: 'u13.g01', right: false, first: false }] }, units, before('u13-09')), [{ id: 'u13.g01', right: false }]);
});
test('그 판에서 처음 만나 알아들은 말은 따로 모이고, 놓친 말과 이미 배운 말과 모르는 이름은 들어가지 않는다', () => {
  const result = { items: [{ id: 'u13.g01', right: true, first: true }, { id: 'u13.w13', right: true, first: false }, { id: 'u13.w13', right: true, first: true }, { id: 'u13.g04', right: false, first: true }, { id: 'u99.w01', right: true, first: true }] };
  assert.deepEqual(metOf(result, units, before('u13-09')), ['u13.w13']); assert.deepEqual(metOf(null, units, []), []);
});
test('한 판을 하면 종이의 물음이 줄고, 말은 하나도 빠지지 않고, 쓰기만 줄줄이 남지 않는다', () => {
  for (const id of RECALLS.slice(1)) {
    const qs = asked(id), left = remain(qs, []), top = new Map(); for (const q of qs) top.set(wordOf(q), Math.max(top.get(wordOf(q)) ?? 0, q.step));
    assert.ok(left.length >= 9 && left.length <= 16, `${id} ${left.length}`); assert.deepEqual(new Set(left.map(wordOf)), new Set(qs.map(wordOf)), id); for (const q of left) assert.ok(q.step === top.get(wordOf(q)) || (q.step === 2 && top.get(wordOf(q)) === 3), q.id);
    assert.ok(left.filter((q) => q.step === 3).length <= left.length * 2 / 3, `${id} 쓰기 ${left.filter((q) => q.step === 3).length}/${left.length}`); const w = wordOf(left.find((q) => q.step === 2 && top.get(wordOf(q)) === 3) ?? left[0]); assert.equal(remain(qs, [{ id: w, right: true }]).find((q) => wordOf(q) === w).step, top.get(w), `${id} ${w}`); // 게임에서 알아들은 말은 써 본다
    const kept = stepsOf(units, id, { ids: mixed(left.map((q) => ({ kind: 'ask', recall: true, q }))).map((s) => s.q.id) }); assert.equal(kept.length, left.length, id); // 저장했다가 다시 펴도 그대로다
  }
});
test('한 판 뒤의 첫 물음은 방금 그 이야기에서 잇는다. 놓친 말이 있으면 그 말이 먼저고, 물음은 하나도 빠지거나 겹치지 않는다', () => {
  for (const id of RECALLS.slice(1)) {
    const done = before(id), left = mixed(remain(asked(id), []).map((q) => ({ kind: 'ask', recall: true, q }))).map((s) => s.q), deck = deckFor('road', units, done), mine = new Set(deck.items.map((x) => x.id)), out = leadOff(left, [], deck);
    assert.ok(mine.has(wordOf(out[0])), `${id} ${out[0].id}`); assert.deepEqual([...out].map((q) => q.id).sort(), left.map((q) => q.id).sort(), id);
    const lost = left.find((q) => q.item), first = leadOff(left, [{ id: wordOf(lost), right: false }], deck)[0]; assert.equal(wordOf(first), wordOf(lost), id); assert.equal(first.id, left.find((q) => wordOf(q) === wordOf(lost)).id, id); // 같은 말의 쉬운 물음을 앞지르지 않는다
  }
  assert.deepEqual(leadOff([], [], { items: [] }), []);
});
test('놓친 말의 물음은 하나도 빼지 않고, 전에 틀린 물음도 게임에서 알아듣기 전에는 남는다', () => {
  const qs = asked('u13-13'), w = wordOf(qs.find((q) => q.item && qs.filter((x) => wordOf(x) === wordOf(q)).length > 1)), all = qs.filter((q) => wordOf(q) === w); assert.ok(all.length > 1);
  assert.equal(remain(qs, [{ id: w, right: false }]).filter((q) => wordOf(q) === w).length, all.length);
  const easy = all[0].id; assert.ok(remain(qs, [], [easy]).some((q) => q.id === easy)); assert.ok(remain(qs, [{ id: w, right: null }], [easy]).some((q) => q.id === easy)); assert.equal(remain(qs, [{ id: w, right: null }]).filter((q) => wordOf(q) === w).length, 1); assert.ok(!remain(qs, [{ id: w, right: true }], [easy]).some((q) => q.id === easy));
});
test('알아들은 말은 뜻과 빈칸의 틀린 기록이 지워지고, 놓친 말은 빈칸 물음이 적히고, 쓰기 기록은 그대로다', () => {
  const was = { u13: ['u13-w05-1', 'u13-w05-3', 'u13-w06-2'] }, now = noted(was, [{ id: 'u13.w05', right: true }, { id: 'u13.w06', right: false }, { id: 'u14.w08', right: false }, { id: 'u14.w11', right: null }]);
  assert.deepEqual(now, { u13: ['u13-w05-3', 'u13-w06-2'], u14: ['u14-w08-2'] }); assert.deepEqual(was, { u13: ['u13-w05-1', 'u13-w05-3', 'u13-w06-2'] });
});
