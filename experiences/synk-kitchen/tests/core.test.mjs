import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ITEMS, WORDS, wordsOf } from '../core/words.mjs';
import { judge, meets, troubles } from '../core/judge.mjs';
import { ALL, EASY, LINES, NIGHTS, ORDERS, byId, linesOf, nightFor } from '../core/orders.mjs';
import { CALLS } from '../core/calls.mjs';
import { Night } from '../core/night.mjs';
import { play } from '../core/robot.mjs';

test('들은 대로 넣으면 맞고, 어긋난 만큼 그 맛이 난다', () => {
  const o = ORDERS.find((x) => x.id === 'yuzu-1');
  assert.equal(judge(o, { tteok: 4, eomuk: 2, pa: 16, gochu: 1 }).ok, true);
  const hot = judge(o, { tteok: 3, eomuk: 2, pa: 16, gochu: 4 }); assert.equal(hot.hot, 3); assert.deepEqual(troubles(hot).map((x) => x.kind), ['hot', 'less']);
  assert.equal(meets({ item: 'pa', amt: 'none' }, 1), 'more'); assert.equal(meets({ item: 'tteok', n: 4 }, 0), 'missing');
});
test('시키지 않은 것을 넣으면 어긋난다', () => { const r = judge(ORDERS[1], { tteok: 3, eomuk: 3, egg: 1 }); assert.equal(r.ok, false); assert.equal(r.extra[0].item, 'egg'); });
test('손님의 말과 조건이 모두 있다', () => {
  assert.equal(new Set(ALL.map((o) => o.id)).size, ALL.length);
  for (const o of ALL) { const L = LINES[o.who], off = new Set(o.say.beats.flatMap((b) => b.drop ?? [])); for (const b of o.say.beats) { assert.ok(L[b.line], `${o.id} ${b.line}`); for (const i of b.ask ?? []) assert.ok(i < 0 || o.want[i], `${o.id} ask ${i}`); }
    assert.deepEqual(o.want.map((_, i) => i).filter((i) => !o.say.beats.some((b) => b.ask?.includes(i))), [], `${o.id}: 말하지 않은 조건`);
    for (const [i, w] of [...o.want, ...(o.after?.want ?? [])].entries()) { if (w.item === 'soup') { assert.ok(L[w.amt === 'apart' ? 'soup-mixed' : 'soup-apart'], o.id); continue; } assert.ok(ITEMS[w.item], w.item); for (const ko of [...wordsOf(w).item]) assert.ok(WORDS[ko], ko); if (off.has(i)) continue; if (w.amt !== 'none') assert.ok(L[`${w.item}-less`] ?? L[`${w.item}-none`], `${o.id}: ${w.item}-less`); if (w.item !== 'gochu' && (w.n != null || w.amt === 'few')) assert.ok(L[`${w.item}-more`], `${o.id}: ${w.item}-more`); if (w.amt === 'none' && w.item !== 'gochu') assert.ok(L[`${w.item}-gone`], `${o.id}: ${w.item}-gone`); } }
  for (const who in LINES) assert.ok(linesOf(who).length > 10, who);
});
test('말을 아는 로봇은 다 맞고, 모르는 로봇은 그 절반을 넘지 못한다', () => {
  for (const [name, orders] of [...EASY.map((o, i) => [`쉬운 밤 ${i + 1}`, o]), ...NIGHTS.map((o, i) => [`${i + 1}째 밤`, o]), ['전화 주문(4급)', CALLS]]) {
    const know = play(orders, { knows: true, seed: 3 }); assert.equal(know.over, true); assert.equal(know.score, 1, name + JSON.stringify(know.scores));
    let sum = 0; const N = 60; for (let i = 1; i <= N; i++) { const r = play(orders, { knows: false, seed: i * 7919 }); assert.equal(r.over, true, `${name} 씨앗 ${i}`); sum += r.score; }
    const mean = sum / N; console.log(`${name}: 아는 로봇 ${know.score.toFixed(2)} (${Math.round(know.seconds)}초), 모르는 로봇 ${mean.toFixed(3)}`); assert.ok(mean < 0.5, name + mean);
  }
});
test('한 판의 결과가 약속한 꼴이다', async () => {
  const deck = JSON.parse(readFileSync(new URL('./deck.json', import.meta.url), 'utf8')), r = play(ORDERS, { knows: true, seed: 5, deck });
  assert.equal(r.end.game, 'kitchen'); assert.ok(r.end.items.length >= 5, JSON.stringify(r.end.items)); assert.ok(r.end.items.every((x) => x.right && x.first)); assert.ok(r.end.items.some((x) => x.how === 'read'));
});
test('4급의 말: 까닭을 알아들어야 수가 나오고, 국물은 컵에 따로 담는다', () => {
  const [a, b, c] = CALLS; assert.equal(judge(a, { tteok: 4, eomuk: 2, egg: 1, gochu: 1, soup: 1 }).ok, true); assert.deepEqual(troubles(judge(a, { tteok: 4, eomuk: 2, egg: 1, gochu: 2 })).map((x) => x.kind), ['hot', 'soup']);
  assert.equal(judge(b, { tteok: 3, eomuk: 4 }).ok, true); assert.equal(troubles(judge(b, { tteok: 3, eomuk: 4, soup: 1 }))[0].how, 'apart');
  const last = { ...c, want: c.want.filter((_, i) => i !== 0 && i !== 1) }; assert.equal(judge(last, { egg: 2, tteok: 4, pa: 16, gochu: 3, soup: 1 }).ok, true); assert.equal(judge(last, { egg: 3, tteok: 6, pa: 16, gochu: 3, soup: 1 }).ok, false);
  const deck = JSON.parse(readFileSync(new URL('../../synk-games/decks/level-u14.json', import.meta.url), 'utf8')), r = play(nightFor(deck, null).orders, { knows: true, seed: 5, deck }); assert.equal(r.end.deck, 'level-u14'); assert.deepEqual(r.end.items.map((x) => x.id).sort(), ['u14.g03', 'u14.g04', 'u14.w11']);
});
test('다시 묻거나 뜻을 보면 처음에 알아들은 것이 아니다', () => {
  const deck = { id: 't', app: 'hangul', items: [{ id: 'a', kind: 'word', ko: '떡', mean: { mn: 'x', en: 'x' } }] }; let out = null, n;
  n = new Night({ orders: [ORDERS[1]], deck, hints: false, emit: (t, d) => { if (t === 'end') out = d; } }); n.open(); n.knob(true);
  let asked = false; for (let i = 0; i < 4000 && !n.over; i++) { n.tick(0.05); const g = n.g; if (!g) continue; if (g.phase === 'cook' && !asked) { asked = n.again(); continue; } if (g.phase === 'cook' && g.talk <= 0 && !g.repeat) { if ((n.pot.tteok ?? 0) < 3) n.add('tteok'); else if ((n.pot.eomuk ?? 0) < 3) n.add('eomuk'); else n.serve(); } }
  assert.equal(out.items[0].right, true); assert.equal(out.items[0].first, false);
});
test('머뭇거리면 손님이 다시 말하고, 이미 맞춘 것은 알아들은 그대로 둔다', () => {
  const W = (id, ko) => ({ id, kind: 'word', ko, mean: { mn: 'x', en: 'x' } }), deck = { id: 't', app: 'hangul', items: [W('a', '떡'), W('b', '어묵')] }, order = ORDERS.find((o) => o.id === 'yuzu-1'); let out = null, said = 0;
  const n = new Night({ orders: [order], deck, hints: false, emit: (t, d) => { if (t === 'end') out = d; if (t === 'say' && d.again) said++; } }); n.open();
  const put = [['tteok', 4], ['eomuk', 2], ['pa', 16], ['gochu', 1]];
  for (let i = 0; i < 6000 && !n.over; i++) {
    n.tick(0.05); const g = n.g; if (!g || g.talk > 0 || g.repeat) continue; const k = g.said.length - 1;
    if (g.phase === 'order' && k >= 0 && k < 4) { if (k === 1 && !said) continue; const [item, c] = put[k]; if (n.count(item) < c) n.add(item); }
    else if (!n.fire && g.said.length >= 4) n.knob(true); else if (n.ready()) n.serve();
  }
  assert.ok(said >= 1, '스스로 다시 말하지 않았다'); assert.equal(out.items.find((x) => x.id === 'a').first, true); assert.equal(out.items.find((x) => x.id === 'b').first, false);
});
test('배운 말의 통에는 불빛이 없고, 모르는 말의 통에는 곧 불빛이 간다', () => {
  const W = (id, ko) => ({ id, kind: 'word', ko, mean: { mn: 'x', en: 'x' } }), items = [W('a', '떡'), W('b', '어묵')], order = ORDERS.find((o) => o.id === 'solio-1');
  const lit = (more, sec) => { const out = new Map(), n = new Night({ orders: [order], deck: { id: 't', app: 'hangul', items, ...more }, emit: (t, d) => { if (t === 'hint' && !out.has(d.item)) out.set(d.item, d.wait); } }); n.open(); for (let i = 0; i < sec * 20; i++) n.tick(0.05); return out; };
  assert.deepEqual([...lit({ known: ['a'] }, 8)], [['eomuk', 0.9]]); assert.deepEqual([...lit({ known: ['a', 'b'] }, 8)], []);
  assert.deepEqual([...lit({}, 8)], [['tteok', 2.6], ['eomuk', 2.6]]);                    // 배운 말을 알려 주지 않는 앱에서는 떠올릴 틈을 준다
  assert.equal(lit({ known: ['a', 'b'] }, 20).size, 2);                                     // 배운 말도 오래 머뭇거리면 돕는다
});
test('약한 말을 부르는 손님이 앞서고, 첫 손님은 그대로다', () => {
  const deck = { id: 't', app: 'hangul', items: [{ id: 'r', kind: 'word', ko: '라면', mean: { mn: 'x', en: 'x' } }] }, ids = (d) => nightFor(d, null).orders.map((o) => o.id), plain = ids(deck), led = ids({ ...deck, weak: ['r'] }), asks = (id) => ALL.find((o) => o.id === id).want.some((w) => w.item === 'ramyeon');
  assert.equal(led[0], plain[0]); assert.deepEqual([...led].sort(), [...plain].sort()); const n = plain.slice(1).filter(asks).length; assert.ok(n > 0); assert.ok(led.slice(1, 1 + n).every(asks), led.join(' '));
});

/** 손님 하나를 앉혀 정한 그릇을 차례로 낸다. 첫 그릇은 주문하는 말에 맞춰 넣고, 다음 그릇부터는 고쳐 달라거나 더 시킬 때 낸다 */
function sit(id, bowls, kos = []) {
  const deck = { id: 't', app: 'hangul', items: kos.map((ko) => ({ id: ko, kind: 'word', ko, mean: { mn: 'x', en: 'x' } })) }, said = [], left = bowls.map((b) => ({ ...b })); let end = null, turn = 0;
  const n = new Night({ orders: [byId(id)], deck, hints: false, emit: (t, d) => { if (t === 'say' && !d.count) said.push(d.line); if (t === 'end') end = d; if (t === 'serve') turn++; } }); n.open();          // 하나, 둘 세는 말은 빼고 모은다
  for (let i = 0; i < 9000 && !n.over; i++) {
    n.tick(0.05); const g = n.g; if (!g) continue; if (g.phase === 'thirst') { n.water(); continue; } if (g.talk > 0 || g.repeat || n.busy) continue; const b = left[turn] ?? {};
    const next = g.phase === 'order' ? (g.said.at(-1)?.ask ?? []).map((k) => g.now.want[k]?.item).find((x) => b[x] > 0) : ['cook', 'fix'].includes(g.phase) ? Object.keys(b).find((x) => b[x] > 0) : null;
    if (next) { b[next]--; n.add(next); } else if (['cook', 'fix'].includes(g.phase)) { if (!n.fire) n.knob(true); else n.serve(); }
  }
  assert.ok(n.over, `${id}: 끝나지 않았다`); return { said, items: Object.fromEntries(end.items.map((x) => [x.id, `${x.right ? '맞음' : '틀림'}${x.first ? '' : ' 도움'}`])) };
}
test('손님이 정말로 한 말만 적고, 같은 말은 둘 다 맞아야 맞은 것이다', () => {
  const W = ['떡', '어묵', '세 개', '셋', '빼고', '말고'];
  assert.deepEqual(sit('solio-1', [{ tteok: 3, eomuk: 3 }], W).items, { 떡: '맞음', 어묵: '맞음', '세 개': '맞음', 빼고: '맞음' });
  assert.deepEqual(sit('solio-1', [{ tteok: 3, eomuk: 2 }, { eomuk: 1 }], W).items, { 떡: '맞음', 어묵: '맞음', '세 개': '틀림' });          // 「빼고」는 가만히 있어도 맞으니, 그릇이 통째로 맞을 때만 적는다
  assert.deepEqual(sit('solio-1', [{ tteok: 3, eomuk: 3, gochu: 1 }], W).items, { 떡: '맞음', 어묵: '맞음', '세 개': '맞음', 빼고: '틀림' });
});
test('시키지 않은 것이 섞인 그릇에서는 맞은 말을 적지 않는다', () => { assert.deepEqual(sit('solio-1', [{ tteok: 3, eomuk: 3, egg: 1 }], ['떡', '어묵', '세 개', '빼고']).items, {}); });
test('고쳐 주다 새로 넘치면 그 말을 하고, 이미 한 말은 되풀이하지 않는다', () => {
  assert.deepEqual(sit('solio-1', [{ tteok: 1, eomuk: 3 }, { tteok: 4 }]).said.slice(2), ['tteok-less', 'tteok-more', 'bye']);
  assert.deepEqual(sit('solio-1', [{ tteok: 5, eomuk: 1 }, { eomuk: 2 }]).said.slice(2), ['tteok-more', 'eomuk-less', 'ok', 'bye']);
});
test('먹고 나서 우기는 말도 새 쪽지로 듣고 적는다', () => {
  const W = ['라면', '떡', '계란'], good = { ramyeon: 1, tteok: 2, gochu: 3 };
  assert.deepEqual(sit('bito-1', [good, { egg: 1 }], W).items, { 라면: '맞음', 떡: '맞음', 계란: '맞음' });
  const bad = sit('bito-1', [good, { eomuk: 1 }, { egg: 1 }], W); assert.equal(bad.items.계란, '틀림'); assert.ok(bad.said.includes('egg-none'), bad.said.join(' '));
});
test('아직 안 해 본 밤으로 이어지고, 남긴 것이 이상해도 열린다', () => {
  const ids = (s) => s.map((o) => o.id), seen = (...s) => s.flatMap(ids), at = (best, deck = null) => ids(nightFor(deck, best).orders);
  assert.deepEqual(at(null), ids(NIGHTS[0])); assert.deepEqual(at({ night: 1, menu: ids(NIGHTS[0]) }), ids(NIGHTS[1])); assert.deepEqual(at({ night: 5, menu: seen(NIGHTS[0], NIGHTS[2]) }), ids(NIGHTS[1]));
  assert.deepEqual(at({ night: 1, menu: ids(EASY[0]) }, { id: 'hangul-w3', items: [] }), ids(EASY[1])); for (const night of ['둘', -3, NaN, 1e9, null]) assert.equal(at({ night }).length, 6, String(night));
});
