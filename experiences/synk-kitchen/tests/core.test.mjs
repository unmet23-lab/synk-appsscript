import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ITEMS, WORDS, wordsOf } from '../core/words.mjs';
import { judge, meets, troubles } from '../core/judge.mjs';
import { ALL, EASY, LINES, NIGHTS, ORDERS, byId, linesOf, nightFor } from '../core/orders.mjs';
import { CALLS } from '../core/calls.mjs';
import { Night } from '../core/night.mjs';
import { play } from '../core/robot.mjs';
import { breaks, stack, tie } from '../view/breaks.mjs';
import { Hud } from '../view/hud.mjs';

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
  const deck = { id: 't', app: 'hangul', items: kos.map((ko) => ({ id: ko, kind: 'word', ko, mean: { mn: 'x', en: 'x' } })) }, said = [], acts = [], left = bowls.map((b) => ({ ...b })); let end = null, turn = 0;
  const n = new Night({ orders: [byId(id)], deck, hints: false, emit: (t, d) => { if (t === 'say' && !d.count) said.push(d.line); if (t === 'react') acts.push(d.kind + (d.last ? ' 끝' : '')); if (t === 'end') end = d; if (t === 'serve') turn++; } }); n.open();          // 하나, 둘 세는 말은 빼고 모은다
  for (let i = 0; i < 9000 && !n.over; i++) {
    n.tick(0.05); const g = n.g; if (!g) continue; if (g.phase === 'thirst') { n.water(); continue; } if (g.talk > 0 || g.repeat || n.busy) continue; const b = left[turn] ?? {};
    const next = g.phase === 'order' ? (g.said.at(-1)?.ask ?? []).map((k) => g.now.want[k]?.item).find((x) => b[x] > 0) : ['cook', 'fix'].includes(g.phase) ? Object.keys(b).find((x) => b[x] > 0) : null;
    if (next) { b[next]--; n.add(next); } else if (['cook', 'fix'].includes(g.phase)) { if (!n.fire) n.knob(true); else n.serve(); }
  }
  assert.ok(n.over, `${id}: 끝나지 않았다`); return { said, acts, items: Object.fromEntries(end.items.map((x) => [x.id, `${x.right ? '맞음' : '틀림'}${x.first ? '' : ' 도움'}`])) };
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
test('「아무거나」는 하나만 들어도 맞고, 「많이」가 붙으면 그만큼은 담아야 한다', () => {
  const ok = (id, bowl) => judge(byId(id), bowl).ok; assert.equal(ok('noya-1', { pa: 1 }), true); assert.equal(ok('noya-1', {}), false); assert.equal(ok('noya-1', { tteok: 2, gochu: 1 }), false); assert.equal(ok('noya-2', { egg: 1 }), true); assert.equal(ok('noya-2', { egg: 1, pa: 1 }), false);
  const { free } = byId('noya-3'), gochu = ITEMS.gochu.many; assert.equal(ok('noya-3', { tteok: free - 1, gochu }), false); assert.equal(ok('noya-3', { tteok: free - 1, egg: 1, gochu }), true);
});
test('세 번을 담아도 모자라면 더 달라고 하지 않고 시무룩하게 간다', () => {
  const r = sit('solio-1', [{ tteok: 3 }, { eomuk: 1 }, { eomuk: 1 }]); assert.deepEqual(r.acts, ['less', 'less', 'less 끝']); assert.equal(r.said.at(-1), 'bye'); assert.ok(!r.said.includes('ok') && !r.said.includes('thanks'), r.said.join(' '));
});
test('빈 냄비는 불 위에 있어도 익지 않는다', () => { const n = new Night({ orders: [ORDERS[0]] }); n.open(); n.knob(true); for (let i = 0; i < 400; i++) n.tick(0.05); assert.equal(n.heat, 1); assert.equal(n.cook, 0); });
test('통째로 빠뜨린 재료의 수는, 같은 수를 다른 재료에서 맞혔어도 맞은 것으로 적지 않는다', () => { assert.deepEqual(sit('solio-1', [{ tteok: 3 }, { eomuk: 3 }], ['세 개', '떡', '어묵']).items, { 떡: '맞음', 어묵: '틀림' }); });
test('말을 바꾼 손님에게 다시 물으면 바꾼 말까지 이어서 한다', () => {
  for (const order of ALL.filter((o) => o.say.beats.some((b) => b.drop && b.when === 'boil') && !o.phone)) {
    const said = [], n = new Night({ orders: [order], hints: false, emit: (t, d) => { if (t === 'say' && d.again) said.push(d.line); } }); n.open(); let asked = false;
    for (let i = 0; i < 9000 && !n.over && !(asked && !n.g.repeat && n.g.talk <= 0); i++) { n.tick(0.05); const g = n.g; if (!g || g.talk > 0) continue; if (g.phase === 'cook') { if (!asked && n.again()) asked = true; continue; } if (g.phase !== 'order') continue; if (!n.fire) n.knob(true); for (const k of g.said.at(-1)?.ask ?? []) { const w = g.now.want[k]; if (n.lacks(k)) n.add(w.item); } g.acted = true; }
    const beats = order.say.beats, change = beats.find((b) => b.drop), base = beats.find((b) => b.ask?.some((i) => change.drop.includes(i))); assert.ok(asked, order.id); assert.ok(said.includes(base.line) && said.indexOf(change.line) > said.indexOf(base.line), `${order.id}: ${said.join(' ')}`);
  }
});
test('줄이 바뀌어도 한 덩이로 읽히는 말은 갈라지지 않고, 어느 줄도 넘치지 않는다', () => {
  const wide = (s) => [...s].reduce((a, c) => a + (/[가-힣…]/.test(c) ? 0.862 : 0.30), 0), cut = (t, room) => { const p = t.split(' '), w = p.map((x) => wide(x) * 28), { at } = breaks(p, w, 6, room), rows = [0, ...at].map((a, i) => p.slice(a, at[i] ?? p.length)); for (const r of rows) assert.ok(r.length === 1 || wide(r.join('')) * 28 + 6 * (r.length - 1) <= room + 1e-6, t); for (const i of at) assert.ok(tie(p[i - 1], p[i]) <= 5, `${p[i - 1]} / ${p[i]}: ${t}`); return rows.map((r) => r.join(' ')); };
  assert.deepEqual(cut('그러니까 고추장은 빼 주시는 게 좋겠어요.', 306), ['그러니까 고추장은', '빼 주시는 게 좋겠어요.']); assert.deepEqual(cut('음… 계란 두 개 주세요.', 224), ['음…', '계란 두 개 주세요.']);
  for (const who of new Set(ALL.filter((o) => o.phone).map((o) => o.who))) for (const t of Object.values(LINES[who])) for (const s of t.match(/[^.?!]+[.?!]+/g)) for (const room of [306, 340, 600]) cut(s.trim(), room);
});
test('가로로 쥔 태블릿에서도 손님의 말은 창 안에서 뜻의 토막대로 꺾이고, 한 줄에 드는 말은 그대로 둔다', () => {
  const em = (s) => [...s].reduce((a, c) => a + (/[가-힣…]/.test(c) ? 0.862 : 0.30), 0), seen = new Set();
  for (const [w, h] of [[1024, 768], [1024, 698], [1040, 900], [1180, 820], [1366, 1024], [1440, 900], [1707, 930], [844, 390], [740, 360]]) {
    const s = { words: [], root: { style: { setProperty() {} }, classList: { toggle() {} } } }; Hud.prototype.size.call(s, w, h, { left: 0.60, right: 0.04, top: h * 0.185 }); const { fs, tall, box } = s, room = box[1] - box[0]; assert.ok(tall < h * 0.45);
    for (const who of new Set(ALL.filter((o) => !o.phone).map((o) => o.who))) for (const text of Object.values(LINES[who])) {
      const M = text.match(/.+?(?:[.!?]+(?: |$)|$)/g).map((t) => t.trim().split(' ')).map((p) => ({ p, w: p.map((x) => em(x) * fs), gap: 0.22 * fs })), { R, k, rows } = stack(M, { fs, room, tall, lead: 1.32, together: true }); assert.ok(rows * fs * k * 1.32 <= tall + 1, `${w}x${h} 높이 ${text}`);
      M.forEach((m, j) => { const { at } = R[j], long = m.w.reduce((a, x) => a + x, 0) + m.gap * (m.p.length - 1) > room; if (!long) { assert.equal(at.length, 0, text); return; } seen.add(who); for (const i of at) assert.ok(tie(m.p[i - 1], m.p[i]) <= 5, `${m.p[i - 1]} / ${m.p[i]}`); for (const [n, a] of [0, ...at].entries()) { const b = at[n] ?? m.p.length; assert.ok((m.w.slice(a, b).reduce((q, x) => q + x, 0) + m.gap * (b - a - 1)) * k <= room + 1e-6, `${w}x${h} 너비 ${text}`); } });
      if (M.every((m) => m.w.reduce((a, x) => a + x, 0) + m.gap * (m.p.length - 1) <= room)) assert.equal(k, 1, text);
    }
  }
  assert.ok(seen.has('yuzu') && seen.has('bito'));
  // 함께 세우는 문장이 여럿이면 줄을 모두 더해 높이를 본다
  const three = Array.from({ length: 3 }, () => ({ p: ['떡을', '더', '많이', '넣어요'], w: [90, 90, 90, 90], gap: 8 })), O = { fs: 40, room: 250, tall: 190, lead: 1.32 }, one = stack(three, O), all = stack(three, { ...O, together: true });
  assert.equal(one.rows, 2); assert.equal(one.k, 1); assert.ok(all.rows * 40 * all.k * 1.32 <= 191 && all.k < 1);
});

// ───── 검수에서 찾아 고친 흠들. 같은 흠이 다시 생기면 여기서 걸린다
const wait = (n, done, s = 100) => { for (let i = 0; i < s * 20 && !done() && !n.over; i++) n.tick(0.05); assert.ok(done(), `${n.g?.order.id ?? '밤'}: 기다리던 것이 오지 않았다`); };
const put = (n, bowl) => { for (const [k, c] of Object.entries(bowl)) for (let i = 0; i < c; i++) assert.ok(n.add(k), k); };
const deckOf = (kos, more = {}) => ({ id: 't', app: 'hangul', items: kos.map((ko) => ({ id: ko, kind: 'word', ko, mean: { mn: 'x', en: 'x' } })), ...more });
/** 손님 하나를 앉힌다. log에는 [일어난 일, 내용, 그때의 시각]이 쌓인다 */
const table = (id, o = {}) => { const log = [], n = new Night({ orders: [byId(id)], hints: false, ...o, emit: (t, d) => log.push([t, d, n.t]) }); n.open(); return { n, log, item: (ko) => n.result().items.find((x) => x.id === ko), said: (line, from = 0) => log.slice(from).some(([t, d]) => t === 'say' && d.line === line) }; };
/** 다 듣고 나서 그릇을 하나 낸다. 말과 말 사이에는 고개만 끄덕이고(acted), 불을 켜 달라면 켠다 */
const served = (id, bowl, o) => { const q = table(id, o); let beat = 0; wait(q.n, () => { const g = q.n.g; if (g?.said.at(-1)?.fire && !q.n.fire) q.n.knob(true); if (g?.phase === 'order' && g.idle > 0.5 && beat !== g.said.length) { beat = g.said.length; g.acted = true; } return g?.phase === 'cook'; }); if (!q.n.fire) q.n.knob(true); put(q.n, bowl); wait(q.n, () => q.n.ready()); q.n.serve(); return q; };
/** 비토가 먹고 나서 더 시킬 때까지. 매워하면 물을 준다 */
const insists = (q, id) => wait(q.n, () => { if (q.n.g?.phase === 'thirst') q.n.water(); return q.said(byId(id).after.line) && q.n.g.phase === 'cook' && q.n.g.talk <= 0; });

test('「아무거나, 파는 빼고요」에는 파 없는 그릇이면 무엇이든 맞다', () => { const o = byId('noya-2'), got = (b) => troubles(judge(o, b)).map((x) => x.kind); assert.deepEqual([{ tteok: 2, gochu: 1 }, { ramyeon: 2, gochu: 5 }, { egg: 1 }].map(got), [[], [], []]); assert.deepEqual(got({ tteok: 2, pa: 2 }), ['more']); });
test('매워하는 손님에게 다시 물으면 물 이야기를 하지, 주문을 다시 부르지 않는다', () => {
  for (const [id, bowl] of [['solio-1', { tteok: 3, eomuk: 3, gochu: 1 }], ['yuzu-1', { tteok: 4, eomuk: 2, pa: 14, gochu: 3 }], ['noya-1', { tteok: 2, gochu: 1 }]]) {
    const { n, log } = served(id, bowl); wait(n, () => n.g.phase === 'thirst' && n.g.talk <= 0); const from = log.length; n.again(); for (let i = 0; i < 120; i++) n.tick(0.05);
    assert.deepEqual(log.slice(from).filter(([t, d]) => t === 'say' && !['hot', 'tears'].includes(d.line)).map(([, d]) => d.line), [], id);
  }
});
test('통의 불빛과 눌러 본 뜻은 그 말만 도움으로 적고, 개수는 스스로 알아들은 것으로 둔다', () => {
  for (const [id, bowl, item, amount] of [['moru-a', { ramyeon: 2 }, '라면', '두 개'], ['mongle-a', { egg: 1, tteok: 2 }, '계란', '하나']]) for (const how of ['peek', 'hinted']) {
    const { n, item: got } = table(id, { deck: deckOf([item, amount]) }); wait(n, () => n.g?.said.length > 0); n[how](how === 'peek' ? item : 0); wait(n, () => n.g.phase === 'cook'); n.knob(true); put(n, bowl); wait(n, () => n.ready()); n.serve(); wait(n, () => n.over);
    assert.deepEqual([got(item).first, got(amount).first], [false, true], `${id} ${how}`);
  }
});
test('비토가 더 시킨 것 앞에서 머뭇거리면 그 통에 불빛이 가고, 통이 가득했어도 더 넣을 수 있다', () => {
  for (const [id, bowl, item] of [['bito-a', { eomuk: 2, egg: 5 }, 'egg'], ['bito-2', { eomuk: 4, tteok: 1, gochu: 3, ramyeon: 3 }, 'ramyeon']]) {
    const q = served(id, bowl, { hints: true }); insists(q, id); const from = q.log.length; for (let i = 0; i < 40 * 20; i++) q.n.tick(0.05); assert.ok(q.log.slice(from).some(([t, d]) => t === 'hint' && d.item === item), id); assert.ok(q.n.add(item), id);
  }
});
test('처음에 없던 고추장을 더 시킨 그릇에 넣으면 그냥 맛있다고 하지 않는다', () => {
  for (const [id, bowl, item, gochu] of [['bito-a', { eomuk: 2 }, 'egg', 1], ['bito-e', { eomuk: 4, tteok: 1 }, 'ramyeon', 3]]) {
    const q = served(id, bowl); insists(q, id); const from = q.log.length; put(q.n, { [item]: 1, gochu }); assert.ok(q.n.serve()); wait(q.n, () => q.n.over || q.n.g?.phase === 'thirst');
    assert.ok(!q.said('ok', from), id); assert.ok(q.log.slice(from).some(([t, d]) => t === 'react' && ['extra', 'hot', 'tears'].includes(d.kind)), id);
  }
});
test('고쳐 달라는 말을 한 뒤에는 머뭇거릴 틈을 주고 나서 되풀이한다', () => {
  for (const [id, bowl] of [['solio-1', { tteok: 1, eomuk: 1 }], ['noya-a', { eomuk: 1 }]]) { const { n, log } = served(id, bowl), fix = () => log.filter(([t, d]) => t === 'say' && d.fix).at(-1), again = () => log.find(([t, d, at]) => t === 'say' && d.again && fix() && at > fix()[2]); wait(n, again); assert.ok(again()[2] - fix()[2] - fix()[1].seconds > 3, id); }
});
test('다시 듣기를 첫 말에서 끊고 내면, 되풀이하지 않은 말은 도움으로 적지 않는다', () => {
  const { n, log, item } = table('bito-1', { deck: deckOf(['많이']) }), heard = () => log.filter(([t, d]) => t === 'say' && d.again).map(([, d]) => d.line); wait(n, () => n.g?.phase === 'cook'); n.knob(true); put(n, { ramyeon: 1, tteok: 2 }); wait(n, () => n.ready() && n.g.talk <= 0);
  assert.ok(n.again()); wait(n, () => heard().length > 0); put(n, { gochu: 3 }); assert.ok(n.serve()); wait(n, () => n.scores.length === 1); assert.ok(!heard().includes(2)); assert.equal(item('많이').first, true);
});
test('손님이 개수만 바꿔도, 처음에 통을 알려 준 도움은 남는다', () => {
  const { n, item } = table('mongle-2', { deck: deckOf(['떡'], { known: [] }), hints: true }); wait(n, () => n.g?.phase === 'order' && n.g.said.length === 1 && n.g.talk <= 0); n.hinted(0); put(n, { tteok: 2, pa: 14 }); wait(n, () => n.g.said.length === 2); put(n, { tteok: 2, gochu: 1 });
  wait(n, () => n.g.phase === 'cook'); n.knob(true); wait(n, () => n.ready()); n.serve(); wait(n, () => n.over); assert.equal(n.scores[0], 1); assert.equal(item('떡').first, false);
});
test('주문 전에 집었다가 돌려놓은 재료는, 나중에 뜻을 보면 도움으로 적는다', () => {
  const { n, item } = table('yuzu-a', { deck: deckOf(['라면']) }); wait(n, () => n.g?.phase === 'order' && n.g.said.length === 1); put(n, { ramyeon: 1 }); assert.ok(n.take('ramyeon')); put(n, { tteok: 1 }); wait(n, () => n.g.said.length === 2); n.peek('라면'); put(n, { ramyeon: 1 });
  n.knob(true); wait(n, () => n.ready()); n.serve(); wait(n, () => n.over); assert.equal(n.scores[0], 1); assert.equal(item('라면').first, false);
});
test('전화로 하는 사람 수와 배수 같은 말이 약하면, 그 말을 하는 손님이 앞선다', () => { for (const [ko, who] of [['사람 수', 'minjae'], ['두 배', 'minjae'], ['몫', 'minjae'], ['절반', 'harin']]) assert.equal(nightFor(deckOf([ko], { app: 'level', weak: [ko] }), null).orders[1].who, who, ko); });
