'use strict';
// 솔리오 장부가 지켜야 하는 약속을 지어낸 가게 여럿으로 본다: 달라진 것만 이어 센 장부가 처음부터 센 것과 같고, 미리 보인 세금이 정하신 뒤와 같고, 답이 여쭙지 않은 거래로 번지지 않는다
const test = require('node:test');
const assert = require('node:assert/strict');
const {isDeepStrictEqual: eq} = require('node:util');
const {world} = require('./helpers/solio-tax-world.cjs');
const D = require('../src/solio-tax-domain.cjs');
const {asking, usesRule, worse} = require('../src/solio-tax-answers.cjs');
const {newer} = require('../src/solio-tax-book.cjs');
const {vatPack} = require('../src/solio-tax-pack.cjs');
const {readSheets} = require('../src/solio-tax-sheet.cjs');

/* 다른 거래를 가리키는 칸은 그 거래의 열쇠로 바꾸어, 두 장부의 거래를 하나씩 견준다 */
const LINKS = ['sale', 'guess', 'of'], bare = e => Object.fromEntries(Object.entries(e).filter(([k, v]) => v !== undefined && k !== 'back').map(([k, v]) => [k, LINKS.includes(k) ? v?.id ?? null : v]));
const jot = (m, s) => { const n = new Map(m), v = {...n.get(s.id)}; if (s.value === undefined) delete v[s.field]; else v[s.field] = s.value; n.set(s.id, v); return n; };
const apply = ({choices, rules}, steps) => { for (const s of steps) if (s.scope === 'entry') choices = jot(choices, s); else rules = jot(rules, s); return {choices, rules}; };
const TODAY = '2026-12-19', terms = (kinds, p) => days => D.termsOf(days, p, {kinds, today: TODAY, rate: 30, corp: false, trade: false});

/* 세금계산서를 나눠 받은 돈을 말하는 갈래의 대역. 본체(solio-tax-desktop.cjs의 book)처럼 물음을 얹기 전의 장부만 보고, 입금의 열쇠로 정해 같은 장부에는 늘 같은 답을 낸다 */
const mix = id => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7), halves = b => { const bills = b.entries.filter(e => e.io === 'in' && !e.own && e.raws[0]?.kind === 'io' && e.g > 0).map(e => e.id); return new Map(bills.length ? b.entries.filter(e => e.ask === 'in' && !e.own && mix(e.id) % 5 < 2).map(e => [e.id, [bills[mix(e.id) % bills.length]]]) : []); };
/* 가게 하나로 여섯 걸음을 걷는다. 걸음마다 답하고, 분류를 고치고, 손으로 적고, 파일을 빼고 넣는다. 뒤의 자료(later)는 답을 몇 번 하신 다음에 온다. part: 나눠 받은 돈을 여쭙는 물음까지 얹는다 */
function walk(seed, size, part = false) {
  const {rnd, one, yes, data} = world(seed, size);
  let {pays, manual, kinds} = data, raws = data.raws.filter(r => r.date < '2026-08-25'), later = data.raws.filter(r => r.date >= '2026-08-25'), said = {choices: new Map(), rules: new Map()}, was = null, held = [], bare1 = null;
  // 본체처럼 바탕을 세운 다음 물음을 얹는다. from과 top: 이어 셀 앞의 바탕과 장부
  const raise = (args, from = null, top = null) => { const first = D.open(args, from), splits = part ? halves(first) : new Map(); return {first, book: splits.size ? D.open({...args, splits}, top?.F.base === first.F.base ? top : first) : first}; };
  for (let step = 0; step < 6; step++) {
    const at = `${seed}번째 가게의 ${step}째 걸음`, args = {...data, raws, pays, manual, kinds, ...said}, {first, book: a} = raise(args, bare1, was), b = raise(args).book; bare1 = first;
    const x = a.entries.map(bare), y = b.entries.map(bare), off = x.findIndex((e, i) => !eq(e, y[i]));
    assert.ok(off < 0 && x.length === y.length, `${at}: 이어 센 장부가 처음부터 센 것과 다르다 ${off < 0 ? '' : JSON.stringify([x[off], y[off]])}`);
    assert.deepEqual(a.tally(raws.length), D.tally(b.entries, raws.length), at); assert.equal(a.tally(raws.length).lost, 0, at + ': 줄이 사라졌다');
    for (const p of [D.periodOf(TODAY, kinds), D.periodOf('2026-05-19', kinds)]) {
      const t = terms(kinds, p), asks = a.asks(p, t), now = a.due(p, t);
      assert.ok(eq(asks, b.asks(p, t)), at + ': 여쭐 것이 다르다'); assert.equal(D.vatOf(b.entries, p, t(b.days)).due, now, at + ': 날마다 더한 세금이 다르다');
      for (const q of asks.slice(0, 6)) {
        const es = a.within(p).filter(e => e.group === q.key && asking(e)), ruling = yes(60), ans = yes(50) ? q.good : worse(q);
        const real = raise({...args, ...apply(said, a.plan(q.key, es, ans, {from: p.from, ruling}))}).book, seen = a.due(p, t, a.tryOn(es, ans));
        assert.equal(seen, real.due(p, terms(kinds, p)), `${at}: ${q.title}에서 ${ans}로 미리 보인 세금이 정하신 뒤와 다르다`);
        // 같은 묶음(서로 닿는 거래)이 아닌 거래는 그대로여야 한다. 세는 매출이나 입금의 묶음이 새로 갈리는 답은 견줄 짝이 없다
        if (a.F.S.copies.size !== real.F.S.copies.size || !eq(a.F.S.list.map(r => r.io), real.F.S.list.map(r => r.io)) || !eq(a.F.rows.map(r => r.id), real.F.rows.map(r => r.id))) continue;
        const mine = new Set(es.map(e => a.F.owner.get(e.id))), after = new Map(real.entries.map(e => [e.id, e])), look = e => [e?.io, e?.own, e?.ded, e?.vat, e?.cat, e?.open, e?.pick, e?.raws.length];
        const hit = a.entries.find(e => e.calc !== 'fee' && !mine.has(a.F.owner.get(e.id)) && !eq(look(e), look(after.get(e.id))));
        assert.equal(hit?.id, undefined, `${at}: ${q.title}의 답이 여쭙지 않은 ${hit?.name}으로 번졌다`);
      }
    }
    // 한 걸음에 서너 갈래를 답한다. 그 사이의 장부로 이어 적는다
    for (let n = 0, c = a, low = first; n < 4; n++) {
      const open = c.entries.filter(asking); if (!open.length) break;
      const e = one(open), q = D.ASKS[e.ask], p = D.periodOf(e.date, kinds); said = apply(said, c.plan(e.group, c.within(p).filter(z => z.group === e.group && asking(z)), one([q.a[0], q.b[0]]), {from: p.from, ruling: yes(80)}));
      ({first: low, book: c} = raise({...args, ...said}, low, c));
    }
    if (yes(40) && a.entries.length) { const e = one(a.entries); if (!['tax', 'move'].includes(e.io) && !e.ask) said = apply(said, a.planOne(e, ...(yes(50) ? ['own', yes(70)] : ['cat', one(['지원금', '재료비', '기타'])]), {ruling: yes(70)})); }
    if (yes(25)) manual = [...manual, {id: 'mx' + step, io: one(['in', 'out']), date: '2026-10-1' + rnd(9), name: '손으로 적은 것', g: 11000 * (1 + rnd(9))}];
    if (yes(25)) pays = [...pays, {id: 'px' + step, name: '김가상', work: '', date: '2026-10-1' + rnd(9), pay: 500000, send: 483500, state: 'sent'}];
    if (yes(10)) kinds = one(['normal', 'simple']);
    // 규칙을 모두 거두신 때에는 규칙으로 정해져 있던 거래가 다시 정하지 않은 것이 된다
    if (yes(25)) said = {...said, rules: new Map()};
    if (step === 1) raws = [...raws, ...later]; else if (step === 2) { raws = [...raws]; held = raws.splice(rnd(raws.length || 1), 1 + rnd(4)); } else if (step === 4) raws = [...raws, ...held];
    was = a;
  }
}
for (const [from, count, size] of [[1, 40, 1], [500, 40, 1], [900, 6, 4]]) test(`지어낸 가게 ${count}곳(${from}번부터)에서 이어 센 장부와 미리 보인 세금이 맞고, 답이 번지지 않는다`, () => { for (let s = from; s < from + count; s++) walk(s, size); });
for (const [from, count, size] of [[2000, 40, 1], [2500, 4, 4]]) test(`지어낸 가게 ${count}곳(${from}번부터)에서 세금계산서를 나눠 받은 돈까지 여쭈어도 그대로다`, () => { for (let s = from; s < from + count; s++) walk(s, size, true); });
test('나눠 받은 돈인지 여쭌 것은 「같은 매출」이라고 하셔야 매출에서 빠지고, 물음을 거두면 앞의 장부와 똑같다', () => {
  let asked = 0, off = 0;
  for (let s = 3000; s < 3060; s++) {
    const {data} = world(s), args = {choices: new Map(), rules: new Map(), ...data}, first = D.open(args), splits = halves(first); if (!splits.size) continue;
    const a = D.open({...args, splits}, first), list = a.entries.filter(e => e.ask === 'split'), sales = b => b.entries.reduce((n, e) => n + (e.io === 'in' && !e.own ? e.g : 0), 0); asked += list.length;
    assert.deepEqual(list.map(e => e.id).sort(), [...splits.keys()].sort()); assert.ok(list.every(e => e.open && e.io === 'in' && e.bills.length)); assert.equal(sales(a), sales(first), '답하시기 전에는 그대로 센다');
    const said = apply(args, a.plan(list[0].group, list, 'same', {from: '2026-01-01', ruling: true})); assert.equal(said.rules.size, 0, '다음 입금에 쓸 규칙은 만들지 않는다');
    const base = D.open({...args, ...said}, first), told = D.open({...args, ...said, splits: halves(base)}, a); assert.ok(eq(base.entries.map(bare), first.entries.map(bare)), '답은 바탕을 바꾸지 않아 물음이 흔들리지 않는다');
    assert.equal(sales(first) - sales(told), list.reduce((n, e) => n + e.g, 0)); off += told.entries.filter(e => e.why === '세금계산서로 적은 매출').length;
    assert.ok(eq(D.open({...args, ...said}, told).entries.map(bare), first.entries.map(bare)));
  }
  assert.ok(asked > 60 && off === asked, `${asked} ${off}`);
});
test('같은 매출인지 답하셔서 카드사 입금의 짝까지 바뀌어도, 이어 센 장부가 처음부터 센 것과 같다', () => {
  let n = 0;
  for (let s = 1; s <= 200; s++) {
    const {data} = world(s), a = D.open(data), open = a.entries.filter(e => asking(e) && e.ask === 'twice');
    for (const g of new Set(open.map(e => e.group))) for (const ans of ['same', 'other']) {
      const said = apply({choices: new Map(), rules: new Map()}, a.plan(g, open.filter(e => e.group === g), ans, {from: '2026-07-01', ruling: false})), b = D.open({...data, ...said}, a); n++;
      assert.ok(eq(b.entries.map(bare), D.open({...data, ...said}).entries.map(bare)), `${s}번째 가게의 ${g}에 ${ans}`);
    }
  }
  assert.ok(n > 50, `답 ${n}번`);
});
test('토막 내어 센 장부는 한 번에 센 것과 같고, 그 사이에 창이 차례를 얻고, 그만두라고 하면 멈춘다', async () => {
  const {data} = world(31, 40), whole = D.open(data); let turns = 0, on = true;
  const beat = () => { turns++; if (on) setImmediate(beat); }; setImmediate(beat);
  // 토막마다 25ms를 쓰는 셈으로 쳐서, 빠른 컴퓨터에서도 쉬는 자리가 있는지 본다
  const slow = function* (steps) { let s; while (!(s = steps.next()).done) { const t = performance.now(); while (performance.now() - t < 25); yield; } return s.value; };
  const made = await D.soon(slow(D.raise(data))); on = false;
  assert.ok(eq(made.entries.map(bare), whole.entries.map(bare))); assert.ok(turns > 5, `창이 얻은 차례 ${turns}번`);
  let n = 0; assert.equal(await D.soon(D.raise(data), () => n++ < 1), undefined);
});
test('규칙은 여쭙지 않은 거래가 있는 날까지 거슬러 쓰지 않는다', () => {
  for (let s = 1; s < 60; s++) {
    const {data} = world(s, 2), b = D.open(data), p = D.periodOf(TODAY, data.kinds);
    for (const q of b.asks(p, terms(data.kinds, p))) {
      const es = b.within(p).filter(e => e.group === q.key && asking(e)), rule = b.plan(q.key, es, q.good, {from: p.from, ruling: true}).find(x => x.scope === 'rule' && x.value);
      if (rule) for (const e of b.entries) if (!es.includes(e) && usesRule(e, rule.id)) assert.ok(e.date < rule.value.from, `${s}번째 가게 ${q.title}`);
    }
  }
});
test('세무사님께 드리는 매출과 지출 표의 세액을 더하면 부가세 계산과 같다', () => {
  const num = x => Number(String(x || 0).replace(/,/g, '')), sum = (rows, ok) => rows.slice(1).reduce((n, r) => n + (ok(r[7] || '') ? num(r[5]) : 0), 0); let back = 0;
  for (let s = 1; s < 60; s++) {
    const {data} = world(s), list = D.open(data).entries;
    for (const d of [TODAY, '2026-03-01']) {
      const p = D.periodOf(d, data.kinds), v = D.vatOf(list, p, {rate: 15}); if (v.kind !== 'normal') continue;
      const [sold, spent] = readSheets(vatPack(list, p, {rate: 15}, [], new Date(2026, 11, 28)).files[0][1]); back += spent.filter(r => /도로 더함$/.test(r[7] || '')).length;
      assert.deepEqual([sum(sold, () => true), sum(spent, w => /^공제$|도로 더함$/.test(w))], [v.out, v.inn], `${s}번째 가게 ${p.key}`);
    }
  }
  assert.ok(back > 0, '정하시기 전에 도로 더한 취소 줄도 있었다');
});
test('날짜가 멀어도 짝이 되는 계산서와 통장은 한 묶음이라, 하나를 바꾸면 짝도 다시 센다', () => {
  const doc = (kind, date) => ({kind, src: 'd', id: 'd', date, time: '', name: '만든공방', g: 110000, vat: 10000, ap: 'b1', no: '1112233333'}), line = (dir, date) => ({kind: 'bank', src: 'b', id: 'b', date, time: '', name: '만든공방', g: 110000, dir, acct: 'a', memo: ''});
  for (const [kind, dir, days] of [['io', 'in', 100], ['io', 'in', -50], ['ii', 'out', 100], ['ii', 'out', -50]]) {
    const at = new Date(Date.UTC(2026, 7, 1 + days)).toISOString().slice(0, 10), data = {raws: [doc(kind, '2026-08-01'), line(dir, at)], choices: new Map(), rules: new Map(), kinds: 'normal'}, a = D.open(data), what = `${kind} ${days}일`;
    const e = a.entries.find(x => x.raws.some(r => r.kind === 'bank')); assert.equal(e.raws.length, 2, what + ': 짝이 된다');
    const said = {choices: new Map([['b', {own: {v: true}}]]), rules: new Map()}, b = D.open({...data, ...said}, a), full = D.open({...data, ...said}); assert.ok(eq(b.entries.map(bare), full.entries.map(bare)), what);
  }
});
/* 2026-12-23에 새로 지킨 것 */
const deal = (kind, id, date, g, more = {}) => ({kind, src: 's', id, date, time: '', name: '', ap: '', g, ...more}), openWith = (raws, choices = {}) => D.open({raws, choices: new Map(Object.entries(choices)), rules: new Map(), kinds: 'normal'});
test('이번에 고르신 거래가 하나도 남아 있지 않으면 앞서 정하신 다른 거래를 다시 고르지 않는다', () => {
  const food = (id, date) => deal('biz', id, date, 110000, {name: '만든식당' + id, no: '222222222' + id.slice(-1), vat: 10000}), data = {raws: [food('a1', '2026-10-01'), food('a2', '2026-10-02')], rules: new Map(), kinds: 'normal'}, b = D.open({...data, choices: new Map()}), es = b.entries.filter(asking); assert.equal(es.length, 2);
  const said = apply({choices: new Map(), rules: new Map()}, b.plan('food', es, 'own', {from: '2026-07-01', ruling: false})), done = D.open({...data, ...said}).entries.filter(e => e.ask); assert.deepEqual(done.map(e => [e.open, e.pick]), [[false, 'own'], [false, 'own']]);
  assert.deepEqual(D.scopeOf(done, {ids: new Set(['없는 거래']), ans: 'own'}).map(e => e.id), []); assert.deepEqual(D.scopeOf(done, {ids: new Set([done[0].id]), ans: 'own'}).map(e => e.id), [done[0].id]); assert.equal(D.scopeOf(done).length, 2);
});
test('손수 가게 돈이라고 적으신 거래는 같은 갈래의 답이 개인 돈으로 바꾸지 않는다', () => {
  const p = (id, name) => deal('bank', id, '2026-11-0' + id.slice(-1), 110000, {name, dir: 'in', acct: 'a', memo: ''}), raws = [p('b1', '박가상'), p('b2', '최가상')]; assert.deepEqual(openWith(raws).entries.filter(asking).map(e => e.id), ['b1', 'b2']); assert.deepEqual(openWith(raws, {b1: {own: false}}).entries.filter(asking).map(e => e.id), ['b2']);
});
test('다른 파일의 줄과 합쳐진 거래도 고르시기 전의 세금과 이번에 고르신 것을 그대로 안다', () => {
  const food = (id, src, time) => deal('biz', id, '2026-10-01', 110000, {src, time, name: '만든식당', no: '2222222221', vat: 10000}), sale = deal('card', 's1', '2026-10-01', 1100000, {card: '신한카드'}), p = D.periodOf(TODAY, 'normal'), t = terms('normal', p);
  const said = {f2: {ans: {v: 'staff', ask: 'food'}}}, both = [sale, food('f1', 'h', '09:00'), food('f2', 'c', '09:01')], b = openWith(both, said), [e] = b.entries.filter(x => x.ask); assert.deepEqual([e.id, e.raws.length, e.pick], ['f1', 2, 'staff']);
  assert.equal(b.due(p, t, b.tryOn([e], undefined)), openWith(both).due(p, t)); assert.ok(b.due(p, t) < openWith(both).due(p, t)); assert.equal(D.inRound(e, {ids: new Set(['f2'])}), true); assert.equal(D.inRound(e, {ids: new Set(['f9'])}), false);
});
test('손수 고르신 지출을 물린 줄은 규칙으로 정해진 것으로 적지 않는다', () => {
  const shop = (id, date, g) => deal('biz', id, date, g, {name: '쿠팡', no: '2222222229', vat: Math.round(g / 11)}), raws = [shop('q1', '2026-10-01', 110000), shop('q2', '2026-10-15', -110000)], [a] = openWith(raws).entries.filter(x => x.ask && x.g > 0);
  const c = D.open({raws, choices: new Map([['q1', {ans: {v: 'own', ask: a.ask}}]]), rules: new Map([[a.group, {ans: {v: 'biz', from: '2026-10-10'}}]]), kinds: 'normal'}).entries.find(x => x.g < 0); assert.deepEqual([c.own, (c.auto || []).includes('ans')], [true, false]);
});
/* 한 줄이 두 파일에 있을 때. 파일에서 읽히는 꼴(solio-tax-read.cjs)만 모아 두 겹, 세 겹의 모든 차례를 본다 */
test('겹친 줄의 세액은 한 파일에 적힌 것을 통째로 쓰고, 차례를 타는 것은 두 파일이 서로 다르게 적은 때뿐이다', () => {
  const SAYS = ['vat', 'supply', 'free', 'zero', 'mix', 'taxed'], says = r => JSON.stringify(SAYS.map(k => r[k] ?? null)), H2 = D.periodOf('2026-08-05', 'normal');
  const card = more => ({kind: 'card', id: 'k', date: '2026-08-05', time: '', name: '', src: 'c', card: '신한카드', ap: '5', g: 20000, ...more}), bill = more => ({kind: 'io', id: 'k', date: '2026-08-05', name: '가나상사', no: '2223344444', src: 'h', ap: 'a-1', g: 110000, ...more});
  const sets = [[{}, {vat: 1818}, {vat: 909, mix: true, taxed: 10000}, {vat: 909}, {vat: 0, free: true}, {zero: true}, {fee: 300}, {vat: 1818, fee: 0}].map(card),
    [{vat: 10000, supply: 100000}, {vat: 0, supply: 110000}, {vat: 0, supply: 110000, free: true}, {vat: 0, supply: 110000, free: true, item: '책'}, {g: 55000, vat: 5000, supply: 50000}, {g: 55000, vat: 0, supply: 55000, free: true}].map(bill)];
  const dueOf = r => { const v = D.vatOf(D.build({raws: [r]}), H2); assert.ok(Number.isSafeInteger(v.out) && Number.isSafeInteger(v.due), JSON.stringify(r)); return v.out; }, silent = r => SAYS.every(k => r[k] === undefined);
  for (const list of sets) for (const a of list) for (const b of list) {
    const x = newer({...a, file: '1'}, {...b, file: '2'}), at = JSON.stringify([a, b]);
    assert.ok([a, b].some(r => says(r) === says(x)) || (a.vat === b.vat && a.g === b.g), at + ': 어느 파일에도 없던 세액이 섰다'); assert.equal(x.g, b.g, at);
    dueOf(x); if (silent(a) || silent(b)) assert.equal(dueOf(x), dueOf(newer(b, a)), at + ': 한쪽에 칸이 없을 뿐인데 차례를 탄다');
    assert.equal(x.fee, b.fee ?? (a.g === b.g ? a.fee : undefined), at); assert.deepEqual(newer(x, {...b, file: '2'}), x, at + ': 같은 파일을 다시 넣으니 달라진다');
    for (const c of list) dueOf(newer(x, c));
    // 확인 전 파일의 칸은 하나도 섞이지 않는다
    assert.deepEqual([newer({...a, doubt: true}, b), newer(b, {...a, doubt: true})], [b, b], at);
  }
});
