'use strict';
// 장부에 붙는 갈래의 접점, 본체 쪽(src/solio-tax-part.cjs)과 다리(src/preload.cjs). 본보기 갈래(helpers/solio-tax-demo.cjs)를 붙여 저장부터 되돌리기, 통장과 맞추기, 계정 바뀜까지 본다. 자료는 모두 지어낸 값이다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {PARTS, createParts, takesOf} = require('../src/solio-tax-part.cjs');
const T = require('../src/solio-tax-takes.cjs');
const F = require('./helpers/solio-tax-files.cjs');
const {place, bridgeOf} = require('./helpers/solio-tax-place.cjs');
const {demoPart} = require('./helpers/solio-tax-demo.cjs');

const world = (t, more = {}) => { const demo = demoPart(), x = place(t, {parts: [demo], ...more}); return Object.assign(x, {demo, rows: async () => (await x.tax.ledger({})).rows, seat: async () => (await x.tax.snapshot()).parts.demo}); };
const buy = (more = {}) => ({way: 'buy', name: '조명 스탠드', g: 52000, date: '2026-12-01', ...more});
const bank = rows => F.csv(F.bank(rows));

test('갈래가 적은 나간 돈은 장부의 한 줄이 되고, 되돌리기와 앱을 다시 켠 뒤에도 그대로다', async t => {
  const x = world(t), r = await x.act('demo.add', buy());
  assert.equal(r.ok, true); assert.equal(r.id, 'n1'); assert.ok(r.undo); assert.deepEqual(r.snap.parts.demo.buy, [{id: 'n1', name: '조명 스탠드', g: 52000, date: '2026-12-01'}]); assert.deepEqual(r.snap.broken, []);
  const [e] = await x.rows(); assert.deepEqual([e.id, e.part, e.ref, e.io, e.cat, e.g, e.why, e.say, e.vat], ['demo:n1', 'demo', 'n1', 'out', '장비와 소품', 52000, '비품', '비품 기록에 적으신 것입니다.', 0]);
  const gone = await x.act('undo', {token: r.undo}); assert.equal(gone.ok, true); assert.deepEqual(gone.snap.parts.demo.buy, []); assert.deepEqual(await x.rows(), []);
  await x.act('demo.add', buy({id: 'k', tags: ['촬영', '조명']})); await x.act('demo.rate', {n: 7}); x.again();
  const s = await x.seat(); assert.deepEqual([s.buy.map(v => v.id), s.sum, s.rate], [['k'], 52000, 7]); assert.deepEqual((await x.rows()).map(v => v.id), ['demo:k']);
  // 같은 id로 다시 적으면 고친 것이고, 되돌리면 앞의 값이다
  const fixed = await x.act('demo.add', buy({id: 'k', g: 60000})); assert.equal((await x.rows())[0].g, 60000); await x.act('undo', {token: fixed.undo}); assert.equal((await x.rows())[0].g, 52000);
});
test('통장에서 나간 금액이 있으면 그 출금과 한 건으로 맞고, 비용은 갈래가 말한 금액으로 센다', async t => {
  const x = world(t); await x.act('drop', {paths: [x.put('통장.csv', bank([['2026-12-02 09:00', '만든문구', 50000, 0, 900000], ['2026-12-09 09:00', '알파상사', 50000, 0, 850000]]))]});
  await x.act('demo.add', buy({name: '만든문구', got: 50000})); const list = await x.rows(), e = list.find(r => r.part === 'demo');
  assert.equal(list.length, 2, '맞은 출금은 따로 서지 않는다'); assert.deepEqual([e.g, e.got, e.raws.map(r => [r.kind, r.g])], [52000, 50000, [['bank', 50000]]]); assert.equal(list.find(r => r !== e).name, '알파상사');
});
test('갈래의 줄은 파일에서 읽은 줄과 같은 거래로 합쳐지고, 어느 갈래의 무엇인지 남는다', async t => {
  const x = world(t); await x.act('drop', {paths: [x.put('통장.csv', bank([['2026-12-01 14:00', '만든문구', 33000, 0, 900000]]))]});
  const photo = x.put('영수증.JPG', 'jpg'), r = await x.act('drop', {paths: [photo]}); assert.deepEqual(r.did.map(d => [d.do, d.n]), [['demo.photo', 1]]); assert.equal('read' in r, false, '장부가 읽을 것은 없었다');
  const [e, ...rest] = await x.rows(); assert.deepEqual(rest, []); assert.deepEqual(e.raws.map(v => [v.kind, v.part || '', v.ref || '']).sort(), [['bank', '', ''], ['biz', 'demo', 'p0']]); assert.equal(e.part, undefined, '거래 자체는 장부의 것이다');
  const kept = fs.readdirSync(path.join(x.dir, 'ud'), {recursive: true}).filter(n => n.includes('비품 사진') && n.endsWith('.JPG')); assert.equal(kept.length, 1, '사진은 계정의 장부 폴더에 남는다');
  await x.act('undo', {token: r.did[0].undo}); assert.deepEqual((await x.rows()).flatMap(v => v.raws.map(w => w.kind)), ['bank']);
});
test('놓은 파일을 갈래와 장부가 나눠 맡고, 갈래가 받지 못해도 나머지는 읽는다', async t => {
  const x = world(t), csv = x.put('통장.csv', bank([['2026-12-02 09:00', '만든문구', 50000, 0, 900000]]));
  const r = await x.act('drop', {paths: [x.put('흐림.png', 'png'), csv]}); assert.equal(r.ok, true); assert.deepEqual(r.did, [{ok: false, message: '사진이 흐려 읽지 못했습니다.', do: 'demo.photo'}]); assert.deepEqual(r.read.map(f => [f.ok, f.kind]), [[true, 'bank']]);
  assert.equal((await x.seat()).slip.length, 0); assert.equal((await x.act('demo.photo', {paths: ['흐림']})).message, '사진이 흐려 읽지 못했습니다.');
});
test('여럿을 한 번에 적고 한 번에 되돌리며, 하나라도 어긋나면 아무것도 적지 않는다', async t => {
  const x = world(t), r = await x.act('demo.many', {items: [{name: '가', g: 1000}, {name: '나', g: 2000}]}); assert.deepEqual([(await x.seat()).sum, (await x.seat()).rate], [3000, 2]);
  await x.act('undo', {token: r.undo}); assert.deepEqual([(await x.seat()).sum, (await x.seat()).rate], [0, 0]);
  const bad = await x.act('demo.many', {items: [{name: '가', g: 1000}, {name: '', g: 2000}]}); assert.deepEqual([bad.ok, bad.message], [false, '이름이 없는 것이 있습니다.']); assert.deepEqual([(await x.seat()).buy, (await x.seat()).rate], [[], 0]);
});
test('빠진 칸, 꼴이 다른 값, 모르는 칸은 갈래를 부르지 않고 거절한다', async t => {
  const x = world(t), full = buy({tags: ['가']});
  for (const wrong of [{...full, g: 1.5}, {...full, g: '1000'}, {...full, date: '2026-02-30'}, {...full, way: 'nope'}, {...full, more: 1}, {...full, tags: ['가', 1]}, {...full, tags: Array(5).fill('가')}, {...full, name: undefined}]) assert.equal((await x.act('demo.add', wrong)).code, 'INVALID', JSON.stringify(wrong));
  assert.match((await x.act('demo.add', {...full, name: '가'.repeat(21)})).message, /20자 안으로/); assert.equal((await x.act('demo.nope', {})).code, 'INVALID'); assert.equal((await x.act('demo.add', {...full, g: 0})).message, '금액을 적어 주세요.');
  assert.equal((await x.act('demo.many', {items: [{name: '가', g: 1, x: 1}]})).code, 'INVALID'); assert.deepEqual((await x.seat()).buy, []); assert.equal((await x.act('demo.cut', {way: 'buy', id: '없음'})).message, '이미 지운 것입니다.');
});
test('갈래가 던지면 그 갈래의 그 자리만 빠지고 장부는 선다. 다시 되면 돌아온다', async t => {
  const x = world(t); await x.act('drop', {paths: [x.put('통장.csv', bank([['2026-12-02 09:00', '알파상사', 50000, 0, 900000]]))]}); await x.act('demo.add', buy());
  for (const [what, seat, n] of [['spends', true, 1], ['lines', true, 2], ['snap', false, 2]]) {
    x.demo.boom.add(what); await x.act('demo.rate', {n: 1}); const s = await x.tax.snapshot();
    assert.equal(s.ok, true); assert.deepEqual(s.broken, ['demo.' + what]); assert.equal(!!s.parts.demo, seat, what); assert.equal((await x.rows()).length, n, what); assert.match(x.tax.faults().get('demo.' + what).message, new RegExp(what, 'i'));
    x.demo.boom.delete(what); await x.act('demo.rate', {n: 2}); const back = await x.tax.snapshot(); assert.deepEqual(back.broken, []); assert.equal((await x.rows()).length, 2); assert.equal(back.parts.demo.rate, 2);
  }
});
test('장부가 셀 수 없는 줄을 주면 그 갈래의 줄을 모두 받지 않는다', async t => {
  for (const wrong of [{kind: 'nope'}, {date: '2026-13-01'}, {g: 0}, {g: NaN}, {id: ''}, {name: undefined}]) {
    const x = place(t, {parts: [{key: 'odd', lines: () => [{id: 'a', kind: 'biz', date: '2026-12-01', name: '가', g: 1000, ...wrong}]}]}), s = await x.tax.snapshot(); assert.deepEqual([s.ok, s.broken, s.tally.total], [true, ['odd.lines'], 0], JSON.stringify(wrong));
  }
  for (const wrong of [{cat: '없는 분류'}, {g: -1}, {got: 0}, {name: ''}, {say: 1}]) {
    const x = place(t, {parts: [{key: 'odd', spends: () => [{id: 'a', date: '2026-12-01', name: '가', g: 1000, cat: '급여', ...wrong}]}]}), s = await x.tax.snapshot(); assert.deepEqual([s.ok, s.broken], [true, ['odd.spends']], JSON.stringify(wrong));
  }
});
test('기다리는 사이에 계정이 바뀌면 아무것도 적지 않고, 앞 계정이 적은 것은 새 계정에 보이지 않는다', async t => {
  const x = world(t); await x.act('demo.add', buy()); let go; x.demo.wait = new Promise(r => { go = r; });
  const late = x.act('drop', {paths: [x.put('a.png', 'png')]}); await new Promise(r => setImmediate(r)); assert.equal((await x.seat()).reading, 1, '읽는 중인 것이 화면에 보인다');
  x.user = 'member-b'; x.tax.accountChanged(); assert.equal(x.demo.stopped, 1); go(); assert.equal((await late).code, 'AUTH_CHANGED');
  const s = await x.seat(); assert.deepEqual([s.buy, s.slip, s.reading], [[], [], 0]); x.user = 'member-a'; x.generation++; x.tax.accountChanged(); assert.deepEqual([(await x.seat()).buy.length, (await x.seat()).slip.length, (await x.seat()).reading], [1, 0, 0]);
  x.tax.close(); assert.equal(x.demo.stopped, 3);
});
test('뒤에 선 갈래는 앞 갈래가 낸 값을 읽고, 장부가 그대로면 같은 b를 받아 셈을 기억해 둘 수 있다', async t => {
  const demo = demoPart(), seen = [], after = {key: 'after', takes: {sum: {}}, snap: b => { seen.push(b); return {of: b.parts.demo?.sum ?? null}; }, acts: kit => ({sum: a => ({n: kit.book(a).parts.demo.sum})})}, x = place(t, {parts: [demo, after]});
  assert.deepEqual((await x.tax.snapshot()).parts.after, {of: 0}); await x.act('demo.add', buy()); assert.deepEqual((await x.tax.snapshot()).parts.after, {of: 52000});
  assert.equal((await x.act('after.sum')).n, 52000); const n = seen.length; await x.tax.snapshot(); assert.ok(seen.at(-1) === seen[n - 1], '같은 장부면 같은 b'); assert.throws(() => { seen.at(-1).today = 'x'; }, TypeError);
  demo.boom.add('snap'); await x.act('demo.rate', {n: 3}); assert.deepEqual((await x.tax.snapshot()).parts.after, {of: null}, '앞 갈래가 빠지면 없는 것으로 본다');
});
test('파일로 내기, 그림 받기, 파일 고르기는 장부의 손을 빌린다', async t => {
  let png = null; const x = world(t, {picture: () => png}); await x.act('demo.add', buy());
  const r = await x.act('demo.out'); assert.deepEqual([r.file, r.opened, x.shown.map(f => path.basename(f))], ['비품.txt', true, ['비품.txt']]); assert.equal(fs.readFileSync(x.shown[0], 'utf8'), '조명 스탠드');
  assert.equal((await x.act('demo.paste')).message, '복사해 두신 그림이 없습니다.'); png = Buffer.from('그림'); assert.equal((await x.act('demo.paste')).size, png.length);
});
test('화면의 다리는 갈래의 칸을 넣은 그대로 건네고, 다른 꼴이면 보내지 않는다', async () => {
  const {bridge, calls} = bridgeOf();
  for (const [what, takes] of Object.entries(takesOf([demoPart()]))) {
    if (Object.values(takes).some(v => v.paths)) continue;
    const full = {do: what, ...Object.fromEntries(Object.entries(takes).map(([k, v]) => [k, v.eg]))}; assert.equal((await bridge.act(full)).ok, true, what); assert.deepEqual(calls.at(-1), full);
  }
  await bridge.act({do: 'demo.many', items: [{name: '가', g: 1, id: undefined}]}); assert.deepEqual(calls.at(-1), {do: 'demo.many', items: [{name: '가', g: 1}]}, '비운 칸은 빼고 건넨다');
  const n = calls.length, deep = {a: {b: {c: {d: 1}}}}, bad = {do: 'demo.add'};
  for (const wrong of [{...bad, g: 1.5}, {...bad, g: NaN}, {...bad, g: null}, {...bad, name: '가'.repeat(12001)}, {...bad, f: () => 1}, {...bad, deep}, {...bad, l: Array(401).fill(1)}, {...bad, 이름: 1}, {...bad, constructor: 1}, {...bad, paths: ['가']}, {do: 'demo'}, {do: 'demo.a.b'}, {do: 'Demo.add'}, {do: 'demo.'}, {...bad, d: new Date()}]) assert.notEqual((await bridge.act(wrong))?.ok, true, Object.keys(wrong).join());
  assert.equal(calls.length, n);
});
test('이름이 겹치거나 받는 칸과 동작이 어긋난 갈래는 붙일 때 알린다', () => {
  const core = {}, make = parts => () => createParts(parts, core);
  assert.throws(make([{key: 'demo'}, {key: 'demo'}]), /PART_KEY/); assert.throws(make([{key: 'Demo'}]), /PART_KEY/); assert.throws(make([{key: 'a'}]), /PART_KEY/);
  assert.throws(make([{key: 'demo', takes: {add: {}}}]), /PART_ACTS/); assert.throws(make([{key: 'demo', acts: () => ({add: () => ({})})}]), /PART_ACTS/); assert.doesNotThrow(make([{key: 'demo', takes: {add: {id: T.KEY}}, acts: () => ({add: () => ({})})}]));
  assert.doesNotThrow(make(PARTS), '앱에 붙어 있는 갈래'); for (const p of PARTS) if (p.drops) { assert.ok(Object.hasOwn(p.takes, p.drops.act), p.key); assert.deepEqual(Object.keys(p.takes[p.drops.act]), ['paths'], p.key); }
});
