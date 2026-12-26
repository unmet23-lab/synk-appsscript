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
test('갈래가 장부의 물음에 함께 답한다: 그 거래 하나만 정하고, 한 번에 되돌아온다. 여쭙지 않은 거래와 그 물음의 답이 아닌 것은 적지 않는다', async t => {
  const x = world(t); await x.act('drop', {paths: [x.put('통장.csv', bank([['2026-12-02 09:00', '김하늘', 0, 50000, 900000], ['2026-12-09 09:00', '김하늘', 0, 70000, 970000]]))]});
  const list = async () => (await x.rows()).filter(e => e.g > 1000).sort((p, q) => (p.date < q.date ? -1 : 1)).map(e => [e.g, e.pick || '', !!e.open, !!e.own]), [a, b] = (await x.rows()).sort((p, q) => (p.date < q.date ? -1 : 1)); assert.deepEqual(await list(), [[50000, '', true, false], [70000, '', true, false]]);
  const r = await x.act('demo.tell', {id: a.id, ans: 'own'}); assert.deepEqual([r.ok, r.told], [true, true]); assert.deepEqual(await list(), [[50000, 'own', false, true], [70000, '', true, false]], '같은 분의 다른 입금은 그대로 여쭌다'); assert.equal((await x.seat()).slip.length, 1);
  // 이미 답하신 것도 바꾼다. 다음 거래에 쓸 규칙은 만들지 않는다
  assert.equal((await x.act('demo.tell', {id: a.id, ans: 'biz'})).told, true); assert.deepEqual((await list())[0], [50000, 'biz', false, false]); await x.act('drop', {paths: [x.put('통장2.csv', bank([['2026-12-15 09:00', '김하늘', 0, 90000, 1060000]]))]}); assert.deepEqual((await list()).at(-1), [90000, '', true, false]);
  for (const [id, ans] of [['없는것', 'own'], [b.id, 'van'], [b.id, 'same']]) assert.equal((await x.act('demo.tell', {id, ans})).told, false, `${id} ${ans}`);
  // 뒤에서 던지면 답도 남지 않고, 되돌리면 답과 적은 것이 함께 돌아온다
  assert.equal((await x.act('demo.tell', {id: b.id, ans: 'own', fail: true})).ok, false); assert.deepEqual((await list())[1], [70000, '', true, false]);
  const again = await x.act('demo.tell', {id: b.id, ans: 'own'}); assert.equal((await list())[1][1], 'own'); await x.act('undo', {token: again.undo}); assert.deepEqual((await list())[1], [70000, '', true, false]);
});
test('이미 센 세금계산서를 나눠 받은 입금은 같은 매출인지 여쭙고, 같다고 하시면 한 번만 센다', async t => {
  const x = world(t), bill = ['2026-11-05', 'b-1', '777-88-99999', '만든회사', 500000, 50000], paid = [['2026-11-06 09:00', '만든회사', 0, 200000, 1200000], ['2026-11-20 09:00', '만든회사', 0, 350000, 1550000], ['2026-11-25 09:00', '만든회사', 0, 110000, 1600000]];
  await x.act('drop', {paths: [x.put('매출전자세금계산서목록.xls', F.xls([F.invoices('io', [bill])])), x.put('통장.csv', bank(paid))]});
  const list = async () => (await x.rows()).sort((p, q) => (p.date < q.date ? -1 : 1)), look = async () => (await list()).map(e => [e.g, e.io, e.pick || '', !!e.open]), sales = async () => (await x.tax.ledger({})).months.reduce((n, m) => n + m.sales, 0), asks = async type => { const s = await x.tax.snapshot(); return (s.filing?.asks.length ? s.filing : s.now).asks.filter(q => q.type === type); };
  assert.equal(await sales(), 1100000, '아직은 세금계산서와 입금을 따로 센다'); const [q] = await asks('in'); assert.equal(q.n, 3);
  // 앞서 「가게 매출」이라고 하신 답은 두 번 세는 답이라, 나눠 받은 돈인 줄 알게 되면 다시 여쭙는다. 몫이 입금보다 작은 것은 다른 매출이 섞여 있어 그대로 둔다
  await x.act('pick', {group: q.key, ans: 'biz', key: '2026H2'}); assert.deepEqual((await look()).slice(1).map(v => v[2]), ['biz', 'biz', 'biz']);
  const [b, ...ins] = await list(); x.demo.halves = v => v.entries.filter(e => e.ask === 'in').map(e => ({id: e.id, to: b.id, g: Math.min(e.g, e.g === 110000 ? 50000 : e.g)})); await x.act('demo.rate', {n: 1});
  assert.deepEqual(await look(), [[550000, 'in', '', false], [200000, 'in', '', true], [350000, 'in', '', true], [110000, 'in', 'biz', false]]); assert.equal(await sales(), 1100000, '답하시기 전에는 세금이 더 나오는 쪽으로 센다');
  const [s] = await asks('split'); assert.deepEqual([s.title, s.n, s.sum, s.why, s.a[1], s.b[1], s.save], ['만든회사 입금 2건', 2, 550000, '11월 5일에 끊은 세금계산서 550,000원을 나눠 받은 돈으로 보입니다. 같은 매출이면 한 번만 셉니다.', '따로 판 것', '같은 매출', 50000]);
  const page = await x.tax.ledger({}), row = page.rows.find(e => e.id === ins[0].id); assert.deepEqual([page.asks[row.say].type, page.asks[row.say].why], ['split', s.why]);
  const r = await x.act('pick', {group: s.key, ans: 'same', key: '2026H2'}); assert.equal(r.ok, true); assert.deepEqual((await look()).slice(1), [[200000, 'move', 'same', false], [350000, 'move', 'same', false], [110000, 'in', 'biz', false]]); assert.equal(await sales(), 600000); assert.equal((await list())[1].why, '세금계산서로 적은 매출');
  await x.act('pick', {group: s.key, ans: 'other', key: '2026H2'}); assert.equal(await sales(), 1100000); assert.deepEqual((await look())[1], [200000, 'in', 'other', false]);
  // 갈래가 말하지 못하면 앞서 하신 답으로 돌아간다. 개인 돈이라고 표시하신 입금은 매출로 세지 않는다
  x.demo.boom.add('splits'); await x.act('demo.rate', {n: 2}); assert.deepEqual((await look())[1], [200000, 'in', 'biz', false]); assert.deepEqual((await x.tax.snapshot()).broken, ['demo.splits']); x.demo.boom.clear(); await x.act('demo.rate', {n: 3}); assert.equal((await list())[1].pick, 'other');
  await x.act('own', {id: ins[1].id, own: true}); const own = (await list())[2]; assert.deepEqual([own.own, own.io, own.id], [true, 'in', ins[1].id]); assert.equal(await sales(), 1100000 - Math.round(350000 / 1.1));
  // 앱을 다시 켜도 그대로다
  await x.act('pick', {group: s.key, ans: 'same', key: '2026H2'}); assert.equal(await sales(), 600000); x.again(); assert.equal(await sales(), 600000); assert.deepEqual((await look()).map(v => [v[1], v[2]]), [['in', ''], ['move', 'same'], ['move', 'same'], ['in', 'biz']]);
});
test('나눠 받은 돈의 답은 견준 세금계산서가 바뀌면 다시 여쭙고, 되돌리면 함께 돌아온다', async t => {
  const x = world(t); await x.act('drop', {paths: [x.put('매출전자세금계산서목록.xls', F.xls([F.invoices('io', [['2026-11-05', 'b-1', '777-88-99999', '만든회사', 500000, 50000], ['2026-11-07', 'b-2', '777-88-99999', '만든회사', 300000, 30000]])])), x.put('통장.csv', bank([['2026-11-10 09:00', '만든회사', 0, 200000, 1200000]]))]});
  const list = async () => (await x.rows()).sort((p, q) => (p.date < q.date ? -1 : 1)), [a, b, c] = await list(), last = async () => { const page = await x.tax.ledger({}), e = page.rows.find(v => v.id === c.id); return [e.io, e.pick || '', page.asks[e.say]?.type]; }, why = async () => { const page = await x.tax.ledger({}); return page.asks[page.rows.find(v => v.id === c.id).say].why; };
  let to = [a.id]; x.demo.halves = () => to.map(id => ({id: c.id, to: id, g: 200000 / to.length})); await x.act('demo.rate', {n: 1}); assert.deepEqual(await last(), ['in', '', 'split']);
  // 개인 돈이라고 하신 입금은 나눠 받은 돈인지 여쭙지 않는다
  const own = await x.act('own', {id: c.id, own: true}); assert.deepEqual(await last(), ['in', '', 'in']); assert.equal((await list()).find(e => e.id === c.id).own, true); await x.act('undo', {token: own.undo}); assert.deepEqual(await last(), ['in', '', 'split']);
  const told = await x.act('demo.tell', {id: c.id, ans: 'same'}); assert.equal(told.told, true, '갈래도 이 물음에 답할 수 있다'); assert.deepEqual(await last(), ['move', 'same', 'split']);
  await x.act('undo', {token: told.undo}); assert.deepEqual(await last(), ['in', '', 'split']); await x.act('demo.tell', {id: c.id, ans: 'same'});
  to = [b.id, a.id]; await x.act('demo.rate', {n: 2}); assert.deepEqual(await last(), ['in', '', 'split']); assert.equal(await why(), '끊으신 세금계산서 2장 880,000원을 나눠 받은 돈으로 보입니다. 같은 매출이면 한 번만 셉니다.');
  to = [a.id]; await x.act('demo.rate', {n: 3}); assert.deepEqual(await last(), ['move', 'same', 'split'], '견준 것이 그대로면 앞의 답이다');
  // 꼴이 다른 답을 주는 갈래는 나눠 받은 돈을 말하지 않은 것으로 본다
  for (const bad of [[{id: c.id, to: a.id, g: 0}], [{id: c.id, g: 200000}], [{id: c.id, to: a.id, g: 1.5}], 'x']) { x.demo.halves = () => bad; await x.act('demo.rate', {n: 10 + Math.random() * 1e6 | 0}); assert.deepEqual(await last(), ['in', '', 'in'], JSON.stringify(bad)); }
});
test('갈래에 이미 같은 매출이라고 말씀하신 입금은 장부가 또 여쭙지 않고 한 번만 센다. 손수 고르신 답과 다른 증빙은 그대로다', async t => {
  const x = world(t); await x.act('drop', {paths: [x.put('현금영수증.csv', F.csv(F.cashes([['2026-12-04 10:00', 150000, '70000001'], ['2026-12-10 10:00', 220000, '70000002']]))), x.put('통장.csv', bank([['2026-12-02 09:00', '김하늘', 0, 150000, 900000], ['2026-12-09 09:00', '박가상', 0, 220000, 1120000]]))]});
  const list = async () => (await x.rows()).filter(e => e.raws[0].kind === 'bank').sort((p, q) => (p.date < q.date ? -1 : 1)), look = async () => (await list()).map(e => [e.io, e.pick || '', !!e.open]), sales = async () => (await x.tax.ledger({})).months.reduce((n, m) => n + m.sales, 0), [a, b] = await list(), slips = (await x.rows()).filter(e => e.raws[0].kind === 'cash').sort((p, q) => (p.date < q.date ? -1 : 1));
  assert.deepEqual(await look(), [['in', '', true], ['in', '', true]]); const all = await sales();
  // 견준 증빙이 다르거나 꼴이 다른 답은 듣지 않는다
  for (const v of [[{id: a.id, to: slips[1].id}], [{id: a.id}], [{id: '없는것', to: slips[0].id}], 'x']) { x.demo.same = () => v; await x.act('demo.rate', {n: 10 + Math.random() * 1e6 | 0}); assert.deepEqual((await look())[0], ['in', '', true], JSON.stringify(v)); }
  x.demo.same = () => [{id: a.id, to: slips[0].id}]; await x.act('demo.rate', {n: 1}); assert.deepEqual(await look(), [['move', 'same', false], ['in', '', true]]); assert.equal(await sales(), all - Math.round(150000 / 1.1)); assert.equal((await list())[0].why, '이미 적은 매출');
  // 앱을 다시 켜도 같고, 장부에서 손수 바꾸신 답이 먼저다
  x.again(); assert.deepEqual((await look())[0], ['move', 'same', false]); const e = (await list())[0], page = await x.tax.ledger({}), r = await x.act('pick', {group: e.group, ans: 'other', id: a.id}); assert.equal(r.ok, true, r.message); assert.ok(page.asks[e.say]); assert.deepEqual((await look())[0], ['in', 'other', false]); assert.equal(await sales(), all);
  x.demo.boom.add('sames'); await x.act('demo.rate', {n: 2}); assert.deepEqual((await x.tax.snapshot()).broken, ['demo.sames']); assert.deepEqual((await look())[1], ['in', '', true]);
});
test('파일이 만들어진 때를 함께 적는다. 담긴 거래보다 앞선 때는 믿지 않는다', async t => {
  const x = world(t), when = d => new Date(2026, 11, d, 9).getTime(), saved = () => Object.fromEntries(x.demo.seen.data.files.map(f => [f.name, f.saved || 0]));
  await x.act('drop', {paths: [x.put('앞.csv', bank([['2026-12-02 09:00', '김하늘', 0, 50000, 900000]]), new Date(when(10))), x.put('뒤.csv', bank([['2026-12-15 09:00', '김하늘', 0, 70000, 970000]]), new Date(when(3)))]}); await x.tax.snapshot();
  assert.deepEqual(saved(), {'앞.csv': when(10), '뒤.csv': 0});
  // 새로 받았는데 내용이 같으면 그날까지 늘어난 것이 없는 자료다. 넣은 차례는 그대로고, 더 옛날에 받은 같은 파일은 때를 되돌리지 않는다
  const first = x.demo.seen.data.files.find(f => f.name === '앞.csv').at, body = bank([['2026-12-02 09:00', '김하늘', 0, 50000, 900000]]); x.at = new Date(2026, 11, 28, 9); let r = await x.act('drop', {paths: [x.put('앞 (1).csv', body, new Date(when(27)))]}); assert.equal(r.read[0].code, 'SAME'); await x.tax.snapshot();
  assert.equal(saved()['앞.csv'], when(27)); assert.equal(x.demo.seen.data.files.find(f => f.name === '앞.csv').at, first); await x.act('drop', {paths: [x.put('앞 (2).csv', body, new Date(when(5)))]}); await x.tax.snapshot(); assert.equal(saved()['앞.csv'], when(27));
  // 칸을 여쭌 표도 넣으신 파일의 때를 잃지 않는다. 시계가 어긋나 넣으신 때보다 늦게 적힌 파일은 넣으신 때까지로 본다
  const odd = [['언제', '누구', '얼마'], ['2026-12-01', '만든회사', '33000'], ['2026-12-03', '만든회사', '44000']]; r = await x.act('drop', {paths: [x.put('모르는 표.csv', F.csv(odd), new Date(when(11))), x.put('앞날.csv', bank([['2026-12-16 09:00', '김하늘', 0, 90000, 970000]]), new Date(2027, 5, 1))]}); const u = r.snap.unknown[0]; assert.ok(u, JSON.stringify(r.read));
  assert.equal((await x.act('map', {id: u.id, kind: 'card', at: {date: 0, total: 2}})).ok, true); await x.tax.snapshot(); assert.deepEqual([saved()['모르는 표.csv'], saved()['앞날.csv']], [when(11), when(28)]);
});
test('갈래가 더한 줄은 부가세를 빼 주지 않는 까닭을 제 말로 하고, 카드 내역의 같은 결제에도 그 까닭이 선다', () => {
  const D = require('../src/solio-tax-domain.cjs'), row = (id, more) => ({id, kind: 'biz', date: '2026-12-01', time: '', name: '만든문구', no: '9948130625', g: 33000, vat: 3000, src: id, file: 'f', line: 1, ...more}), one = raws => D.build({raws}).map(e => [e.ded, e.why || '', e.raws.length]);
  assert.deepEqual(one([row('a', {deduct: 'no', part: 'demo', why: '접대'})]), [[false, '접대', 1]]); assert.deepEqual(one([row('a', {deduct: 'no'})]), [[false, '홈택스 불공제', 1]]);
  assert.deepEqual(one([row('b', {}), row('a', {deduct: 'no', part: 'demo', why: '접대'})]), [[false, '접대', 2]]);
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
  for (const wrong of [{cat: '없는 분류'}, {g: -1}, {g: 0}, {g: 0, got: 0}, {got: 0}, {name: ''}, {say: 1}]) {
    const x = place(t, {parts: [{key: 'odd', spends: () => [{id: 'a', date: '2026-12-01', name: '가', g: 1000, cat: '급여', ...wrong}]}]}), s = await x.tax.snapshot(); assert.deepEqual([s.ok, s.broken], [true, ['odd.spends']], JSON.stringify(wrong));
  }
});
test('비용이 0원인 줄은 통장의 그 출금과 한 건이 되어, 이미 다른 줄에 든 돈을 두 번 세지 않는다', async t => {
  // 급여에서 떼어 둔 국민연금만 나간 고지서다. 이 줄이 없으면 통장의 43,700원이 비용으로 한 번 더 선다
  const x = place(t, {at: new Date(2027, 0, 12, 10), parts: [{key: 'odd', spends: () => [{id: 'a', date: '2027-01-11', name: '12월 국민연금 보험료', g: 0, got: 43700, who: '국민연금공단', cat: '보험', why: '면세', say: '모두 직원 몫입니다.'}]}]}); await x.act('drop', {paths: [x.put('통장.csv', bank([['2027-01-05 09:00', '알파상사', 50000, 0, 950000], ['2027-01-11 09:00', '국민연금공단', 43700, 0, 906300]]))]});
  const s = await x.tax.snapshot(); assert.deepEqual(s.broken, []); const rows = (await x.tax.ledger({})).rows, fee = rows.filter(r => /국민연금/.test(r.name)); assert.deepEqual([rows.length, fee.length, fee[0].g, fee[0].name], [2, 1, 0, '12월 국민연금 보험료']);
});
test('나간 돈을 셀 때 갈래의 설정도 함께 받고, 설정이 바뀌면 장부도 다시 센다', async t => {
  const x = place(t, {parts: [{key: 'odd', takes: {rate: {n: T.INT}}, acts: kit => ({rate: (a, {n}) => ({undo: kit.set(a, 'rate', n)})}), spends: (things, raws, set) => [{id: 'a', date: '2026-12-01', name: '가', g: 1000 * (set.rate || 1), cat: '급여'}]}]}), cost = async () => { const s = await x.tax.snapshot(); assert.deepEqual(s.broken, []); return (await x.tax.ledger({})).rows.map(r => r.g); };
  assert.deepEqual(await cost(), [1000]); const {undo} = await x.act('odd.rate', {n: 3}); assert.deepEqual(await cost(), [3000]); await x.tax.act({do: 'undo', token: undo}); assert.deepEqual(await cost(), [1000]);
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
