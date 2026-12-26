'use strict';
// 증빙 끊기 갈래의 저장과 동작(2026-12-24): 거래처와 세금계산서 적기, 엑셀 만들기, 끊었어요, 현금영수증, 못 받은 돈. 진짜 장부(solio-tax-desktop.cjs)에 붙여 임시 폴더에서 돌리고 자료는 모두 지어낸 값이다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const F = require('../src/solio-bill-find.cjs');
const {takesOf} = require('../src/solio-tax-part.cjs');
const {readSheets} = require('../src/solio-tax-sheet.cjs');
const {bridgeOf} = require('./helpers/solio-tax-place.cjs');
const {H, P, ms, noOf, dash, OWNER, MOON, STAR, SILVER, WHOS, bill, io, invoices, bank, book, desk} = require('./helpers/solio-bill-book.cjs');

const NEW = {no: MOON.no, name: '(주)달빛상사', boss: '홍길동', mail: ''}, put = (more = {}) => ({date: '2026-12-10', item: '제품 촬영', g: 550000, added: true, claim: '02', ...more}), whos = {who: WHOS}, GONE = /바뀌었습니다/;
const two = {...whos, bill: [bill('1', MOON, '2026-12-03', 550000), bill('2', STAR, '2026-12-10', 330000)]}, plain = l => l.map(({id, made, ...w}) => w), LOAN = [['2026-11-12', '별빛기획(주)', 330000], ['2026-11-13', '새빛기획(주)', 220000]];

test('동작마다 받는 칸이 있고, 화면의 다리는 그 칸을 그대로 건네며, 처음에는 아무것도 말하지 않는다', async t => {
  const {bridge, calls} = bridgeOf(); for (const [what, takes] of Object.entries(takesOf([P]))) { const full = {do: what, ...Object.fromEntries(Object.entries(takes).map(([k, v]) => [k, v.eg]))}; assert.equal((await bridge.act(full)).ok, true, what); assert.deepEqual(calls.at(-1), full); }
  const s = await desk(t), v = await s.snap(); assert.deepEqual([v.wait, v.miss, v.firms, v.owed, v.unpaid, v.whos, v.names, v.file, v.simple], [[], [], [], [], [], [], [], null, null]); assert.deepEqual([v.later, v.sent, v.soon, v.blind], [[], [], {n: 0, g: 0}, {n: 0, g: 0}]);
  for (const [what, v2] of [['put', put({who: 'a', date: '2026-02-30'})], ['put', put({who: 'a', g: -5})], ['put', put({who: 'a', claim: '03'})], ['put', put({who: 'a', due: ''})], ['put', put({who: 'a', item: '가'.repeat(121)})], ['put', put({who: 'a', more: 1})], ['cash', {id: 'a', g: 1, ans: 'none'}], ['cash', {id: 'a', ans: 'done'}], ['same', {id: 'a'}], ['old', {}], ['paid', {key: 'a', mark: 'b', what: 'none'}], ['sent', {}]]) assert.equal((await s.raw(what, v2)).code, 'INVALID', JSON.stringify(v2));
});

test('거래처는 번호의 검증 숫자까지 맞아야 적히고, 고치실 때는 칸에 적힌 그대로 적으며, 모두 되돌린다', async t => {
  const s = await desk(t), r = await s.twice('who', {no: dash(MOON.no), name: ' (주)달빛상사 ', boss: '홍길동', mail: 'moon@example.com'}); assert.deepEqual(plain(await s.list('who')), [{no: MOON.no, name: '(주)달빛상사', boss: '홍길동', mail: 'moon@example.com'}]);
  const w = {id: r.id, no: dash(MOON.no), name: '(주)달빛상사', boss: '성춘향', mail: ''}; await s.twice('who', w); assert.deepEqual(plain(await s.list('who')), [{no: MOON.no, name: '(주)달빛상사', boss: '성춘향', mail: ''}], '메일을 지우실 수 있다'); await s.no('who', {...w, no: ''}, /열 자리/); await s.no('who', {...w, name: ' '}, /상호를 적어/);
  for (const [v, re] of [[{no: MOON.no.slice(0, 9) + (Number(MOON.no[9]) + 1) % 10}, /맞지 않습니다/], [{no: '12345'}, /열 자리/], [{}, /「\(주\)달빛상사」로 이미 적어 두셨습니다/], [{no: OWNER.no}, /우리 가게/], [{no: STAR.no, mail: '메일'}, /메일 주소/], [{no: STAR.no, mail: '+a@example.com'}, /메일 주소/], [{no: STAR.no, name: '가'.repeat(36)}, /상호는 한글 35자까지/], [{no: STAR.no, boss: '가'.repeat(16)}, /대표자 이름은 한글 15자까지/], [{no: STAR.no, name: '📷'}, /상호를 적어/], [{id: '없는 열쇠'}, GONE]]) await s.no('who', {...NEW, ...v}, re);
  // 대표자 이름은 나중에 적으셔도 된다. 엑셀을 만들 때 여쭌다
  await s.twice('who', {...NEW, no: STAR.no, boss: ''}); assert.equal((await s.list('who')).length, 2);
});

test('처음 끊는 거래처는 세금계산서와 함께 적고, 그다음부터는 거래처를 고르고 금액만 적는다', async t => {
  const s = await desk(t), r = await s.twice('put', put(NEW)), [w] = await s.list('who'), [x] = await s.list('bill'); assert.deepEqual([r.by, r.g, r.twin, r.again], ['2027-01-11', 550000, false, false]); assert.deepEqual([x.who, x.supply, x.vat, x.claim, x.on, x.due], [w.id, 500000, 50000, '02', '2026-12-24', '']);
  await s.twice('put', put({who: w.id, item: '', g: 300000, added: false})); const y = (await s.list('bill'))[1], v = await s.snap(); assert.deepEqual([y.item, y.supply, y.vat], ['제품 촬영', 300000, 30000], '품목을 비우시면 지난번 것을 쓴다'); assert.deepEqual(v.whos.map(q => [q.name, q.item]), [['(주)달빛상사', '제품 촬영']]); assert.equal(v.added, false, '부가세를 더하시는지 마지막에 적으신 대로');
  for (const [more, re] of [[{}, /상호를 적어/], [{who: '없는 곳'}, /거래처를 골라/], [{who: 'no:' + STAR.no}, /거래처를 골라/], [{who: w.id, date: '2026-12-25'}, /앞날/], [{who: w.id, g: 0}, /금액/], [{who: w.id, due: '2026-12-09'}, /받기로 한 날/], [{who: w.id, item: '가'.repeat(51)}, /품목은 한글 50자까지/], [{...NEW, no: STAR.no, name: '별빛', item: ''}, /품목/]]) await s.no('put', put(more), re);
  assert.equal((await s.list('who')).length, 1, '못 적으면 거래처도 남기지 않는다'); await s.twice('put', put({who: w.id, g: 110000, claim: '01', due: '2026-12-30'})); assert.equal((await s.list('bill'))[2].due, '', '받으신 돈에는 받기로 한 날이 없다');
  // 같은 거래처에 같은 날 같은 금액을 또 적으시면, 적어 두되 두 번 적으신 것은 아닌지 알려 드린다
  assert.equal((await s.act('put', put({who: w.id}))).again, true); assert.equal((await s.act('put', put({who: w.id, date: '2026-12-11'}))).again, false); const [{id}] = await s.list('bill'); assert.equal((await s.act('put', put({id, who: w.id, date: '2026-12-09'}))).again, false, '고치시는 그 장은 견주지 않는다');
});

test('홈택스 자료에서 안 거래처는 새로 적지 않아도 고르고, 같은 장이 이미 있으면 여쭌다', async t => {
  const s = await desk(t, [invoices(io(STAR, '2026-12-10', 550000, '행사 촬영'))]); assert.deepEqual((await s.snap()).names, [{no: STAR.no, name: '별빛기획(주)', item: '행사 촬영'}]);
  const r = await s.twice('put', put({who: 'no:' + STAR.no, item: ''})), [w] = await s.list('who'), v = await s.snap(), [x] = v.wait; assert.deepEqual([w.no, w.name, w.boss, r.twin, x.item], [STAR.no, '별빛기획(주)', '', true, '행사 촬영']); assert.deepEqual([x.twin.date, x.lack], ['2026-12-10', ['boss']]);
  await s.no('file', {mark: v.mark}, /「별빛기획\(주\)」의 대표자 이름을 먼저/); await s.no('same', {id: x.id, row: w.id}, GONE, '보신 줄이 아니다'); assert.equal((await s.twice('same', {id: x.id, row: x.twin.id})).date, '2026-12-10'); assert.deepEqual((await s.snap()).wait, [], '이미 끊은 그 장이다'); await s.no('same', {id: x.id, row: x.twin.id}, GONE);
  // 자료의 대표자 이름과 메일은 여기에 적을 수 있는 꼴일 때만 함께 적힌다. 그 칸 때문에 거래처를 고르지 못하시면 안 된다
  const saved = (boss, mail) => { const b = book([invoices(io(STAR, '2026-12-10', 550000))]), to = []; for (const r of b.data.read) Object.assign(r, {boss, mail}); P.acts(fake(b, {put: (k, id, v) => to.push([k, v])})).put('a', put({who: 'no:' + STAR.no, g: 330000})); const [, v] = to.find(([k]) => k === 'who'); return [v.name, v.boss, v.mail]; };
  assert.deepEqual([saved('이가상', 'star@example.com'), saved('가'.repeat(16), 'st***@example.com')], [['별빛기획(주)', '이가상', 'star@example.com'], ['별빛기획(주)', '', '']]);
});

test('세금계산서를 고치고 지운다. 끊으신 것은 고치거나 지우지 않는다', async t => {
  const s = await desk(t, [], {things: two}); await s.twice('put', put({id: '1', who: 'moon', date: '2026-12-04', item: '', g: 660000})); const x = (await s.list('bill')).find(y => y.id === '1'); assert.deepEqual([x.date, x.supply, x.item, x.made, x.on], ['2026-12-04', 600000, '제품 촬영', ms('2026-12-03'), '2026-12-03'], '처음 적은 날은 그대로 둔다');
  // 받으셨다고 고치신 날을 따로 적어 둔다. 그날까지 온 돈이 이 장의 돈이다. 뒤에 다른 것을 고치셔도 그대로고, 청구로 되돌리시면 지운다
  const paidOn = async (claim, g = 660000) => { await s.twice('put', put({id: '1', who: 'moon', date: '2026-12-04', item: '', g, claim})); const y = (await s.list('bill')).find(z => z.id === '1'); return [y.on, y.paidOn]; }; assert.equal(x.paidOn, undefined); assert.deepEqual(await paidOn('01'), ['2026-12-03', '2026-12-24']); s.move('2026-12-26'); assert.deepEqual([await paidOn('01', 770000), await paidOn('02'), await paidOn('01')], [['2026-12-03', '2026-12-24'], ['2026-12-03', undefined], ['2026-12-03', '2026-12-26']]); await paidOn('02'); s.move('2026-12-24');
  await s.twice('drop', {id: '2'}); assert.deepEqual((await s.snap()).wait.map(y => y.id), ['1']); await s.no('drop', {id: '2'}, /이미 지운/); await s.twice('sent', {mark: (await s.snap()).mark}); await s.no('drop', {id: '1'}, /수정세금계산서/); await s.no('put', put({id: '1', who: 'moon'}), /이미 끊으셨거나/);
});

test('엑셀을 만들어 폴더와 홈택스를 열고, 바뀐 것이 없으면 다시 만들지 않는다', async t => {
  const s = await desk(t, [], {things: two}), go = async () => s.act('file', {mark: (await s.snap()).mark}), r = await go(), made = s.x.shown[0], dir = path.dirname(made), files = () => fs.readdirSync(dir).sort();
  assert.deepEqual([r.file, r.files, r.n, r.again, r.opened, r.web], ['세금계산서_2026-12_2건.xlsx', 1, 2, false, true, true]); assert.deepEqual([path.basename(made), path.basename(dir), s.x.urls], [r.file, '내보내기', [P.BULK]]);
  const rows = readSheets(fs.readFileSync(made))[0]; assert.deepEqual(rows.slice(2).map(c => [c[1], c[2], c[4], c[10], c[12], c[13], c[19], c[20], c[58]]), [['20261203', OWNER.no, '만든 사진관', MOON.no, '(주)달빛상사', '홍길동', '500000', '50000', '02'], ['20261210', OWNER.no, '만든 사진관', STAR.no, '별빛기획(주)', '성춘향', '300000', '30000', '02']]);
  assert.deepEqual((await s.snap()).file, {name: r.file, n: 1, extra: 0}); const same = await go(); assert.deepEqual([same.again, same.undo, files()], [true, undefined, [r.file]]);
  // 만든 것을 되돌리시면 엑셀을 만들기 전의 화면이 된다. 이미 올리셨을 수도 있어 파일은 지우지 않는다
  await s.undo(r); assert.deepEqual([(await s.snap()).file, files()], [null, [r.file]]); const next = await go(); assert.deepEqual([next.again, next.file], [false, '세금계산서_2026-12_2건_2.xlsx'], '앞의 파일은 덮지 않는다');
  await s.act('put', put({id: '2', who: 'star', g: 440000})); assert.deepEqual([(await s.snap()).file, (await s.snap()).stale], [null, true]); const third = await go(); assert.deepEqual([third.again, (await s.snap()).stale], [false, false]); fs.rmSync(path.join(dir, third.file)); assert.equal((await go()).again, false, '지우셨으면 다시 만든다');
  // 하나를 따로 끊으셨으면 그것을 뺀 엑셀을 새로 만든다
  await s.act('sent', {mark: (await s.snap()).mark, id: '1'}); assert.equal((await s.snap()).file.extra, 1); const rest = await go(); assert.deepEqual([rest.again, rest.n, rest.file], [false, 1, '세금계산서_2026-12_1건.xlsx']); assert.equal((await s.snap()).file.extra, 0);
});

test('엑셀을 만들 수 없을 때는 까닭을 말하고 아무것도 남기지 않는다', async t => {
  const s = await desk(t, [], {things: two, owner: null}), mark = async () => (await s.snap()).mark; await s.no('file', {mark: '다른 표'}, GONE); await s.no('file', {mark: await mark()}, /우리 가게/); assert.deepEqual([s.x.shown, s.x.urls, (await s.dump()).set], [[], [], {}]);
  await s.no('me', {no: '1234567890', name: '만든 사진관', boss: '김가상'}, /맞지 않습니다/); await s.no('me', {no: OWNER.no, name: '', boss: ''}, /상호와 대표자/); await s.twice('me', {no: dash(OWNER.no), name: '만든 사진관', boss: '김가상'}); assert.deepEqual((await s.snap()).shop, OWNER);
  // 폴더를 여는 사이에 로그인이 바뀌었으면 홈택스를 열지 않는다
  const {mark: seen} = await s.snap(), kit = {...fake(s.b), same: () => false}; assert.equal(await P.acts(kit).file('a', {mark: seen}), null); assert.deepEqual(kit.did, ['save:세금계산서_2026-12_2건.xlsx', 'set:file', 'show']);
});

test('엑셀이 둘로 나뉠 때 하나를 못 적으면 앞의 것도 남기지 않는다', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-bill-')); t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const b = book([], {things: {...whos, bill: Array.from({length: 51}, (_, i) => bill('b' + i, MOON, '2026-12-03', 110000 + i * 11))}}), {mark} = F.find(b), names = [], kit = {...fake(b), folder: () => dir, save: (a, name, data) => { names.push(name); if (names.length > 1) throw Error('자리가 없다'); const p = path.join(dir, name); fs.writeFileSync(p, data); return p; }};
  await assert.rejects(P.acts(kit).file('a', {mark}), /자리가 없다/); assert.deepEqual([names.length, fs.readdirSync(dir), kit.did], [2, [], []]);
});

/* 장부의 손을 흉내 낸다. 진짜 장부에서는 일으키기 어려운 때(기다리는 사이에 로그인이 바뀜, 물음에 답하는 길이 생김)만 여기서 본다 */
function fake(b, more = {}) {
  const did = [], w = {put: (k, id, x) => did.push(`put:${k}:${x?.as || x?.who || ''}`), set: k => did.push('set:' + k), ...more};
  return {did, today: () => b.today, clock: () => new Date(ms(b.today)), bad: m => Error(m), same: () => true, book: () => b, done: () => b, folder: () => __dirname, save: (a, name) => { did.push('save:' + name); return path.join(__dirname, name); }, show: async () => { did.push('show'); return true; }, browse: async () => { did.push('browse'); return true; }, many: (a, work) => { work(w); return 'u'; }, put: (a, ...l) => { w.put(...l); return 'u'; }, set: (a, k, x) => { w.set(k, x); return 'u'; }};
}

test('면세사업자의 계산서는 엑셀 없이 옮겨 적으시고, 세액이 없다. 과세로 바뀐 뒤의 것과 섞이지 않는다', async t => {
  const free = await desk(t, [H.invoices('io', [[...io(STAR, '2026-11-20', 110000)]], {me: dash(noOf(900001)), free: true})], {things: {...whos, bill: [bill('1', MOON, '2026-12-03', 550000, {supply: 550000, vat: 0})]}}), v = await free.snap(); assert.deepEqual([v.can, v.wait[0].kind, v.wait[0].lack], ['free', 'free', []], '옮겨 적으실 것은 빈칸을 묻지 않는다');
  await free.no('file', {mark: v.mark}, /올릴 세금계산서가 없습니다/); await free.act('put', put({who: 'star', g: 330000})); const x = (await free.list('bill'))[1]; assert.deepEqual([x.supply, x.vat], [330000, 0]); assert.equal((await free.twice('sent', {mark: (await free.snap()).mark})).n, 2);
  // 면세이던 때의 계산서와 과세 세금계산서가 함께 있으면 한 번에 누르시는 것은 엑셀에 든 것뿐이다
  const b = book([], {kinds: [{from: '', kind: 'free'}, {from: '2026-12-08', kind: 'normal'}], things: two}), f = F.find(b); assert.deepEqual([f.able.map(q => q.id), f.batch.map(q => q.id), f.wait.map(q => q.kind)], [['2'], ['2'], ['free', 'tax']]);
  const all = fake(b); P.acts(all).sent('a', {mark: f.mark}); assert.equal(all.did.length, 1); const hand = fake(b); P.acts(hand).sent('a', {mark: f.mark, id: '1'}); assert.equal(hand.did.length, 1, '면세 것은 그 줄에서 하나씩 누르신다');
});

test('끊었어요: 화면에서 보신 것만 적고, 홈택스 파일이 오면 저절로 확인한다', async t => {
  const s = await desk(t, [], {things: two}), {mark} = await s.snap(), of = async () => (await s.snap()).mark, books = async () => (await s.rows()).filter(r => r.raws.some(q => q.kind === 'io')).map(r => [r.name, r.g, r.raws.map(q => q.ref || '홈택스').join('+')]);
  await s.act('put', put({who: 'silver', g: 110000})); await s.no('sent', {mark}, GONE, '보신 뒤에 하나가 늘었다'); assert.equal((await s.twice('sent', {mark: await of(), id: '1'})).n, 1); assert.equal((await s.twice('sent', {mark: await of()})).n, 2); assert.deepEqual((await s.snap()).wait, []); await s.no('sent', {mark: await of()}, GONE); assert.equal((await books()).length, 3, '끊으신 것은 장부의 매출이다');
  // 나흘 뒤 홈택스 자료가 왔다. 하나는 그대로 있고, 하나는 날짜를 바꿔 끊으셨고, 하나는 없다
  s.move('2026-12-28'); await s.give(invoices(io(MOON, '2026-12-03', 550000), io(STAR, '2026-12-11', 330000))); const {miss} = await s.snap(), star = miss.find(m => m.other), silver = miss.find(m => !m.other); assert.deepEqual([star.name, star.other.date, silver.name], ['별빛기획(주)', '2026-12-11', '은빛스튜디오']); assert.deepEqual((await books()).filter(r => r[1] === 550000), [['(주)달빛상사', 550000, '홈택스']], '홈택스의 줄이 대신해 한 번만 선다');
  await s.twice('same', {id: star.id, row: star.other.id}); assert.deepEqual((await s.snap()).miss.map(m => m.id), [silver.id]); assert.equal((await books()).filter(r => r[1] === 330000).length, 1); const ok = await s.twice('miss', {id: silver.id, ok: true}); assert.deepEqual((await s.snap()).miss, []); await s.undo(ok);
  await s.twice('miss', {id: silver.id, ok: false}); assert.deepEqual((await s.snap()).wait.map(x => x.id), [silver.id], '끊을 목록으로 돌아온다'); assert.equal((await books()).length, 2, '안 끊으셨으면 장부에서도 빠진다'); await s.no('miss', {id: silver.id, ok: true}, GONE);
  // 홈택스 자료가 오기 전에도 장부에서 아직 안 끊었다고 하실 수 있다
  await s.act('sent', {mark: await of()}); await s.act('miss', {id: silver.id, ok: false}); assert.equal((await s.snap()).wait.length, 1); s.x.again(); assert.equal((await s.snap()).wait.length, 1, '앱을 다시 켜도 그대로다');
});

test('여러 장과 견주어 따로 판 것이라고 하신 답은 모두, 그 장들이 홈택스 파일의 줄로 바뀌어도 그대로다', async t => {
  const s = await desk(t, [bank('2026-12-01', '2026-12-23', [['2026-12-08', '최보람', 550000]])], {things: {...whos, bill: [bill('1', MOON, '2026-12-03', 550000), bill('2', STAR, '2026-12-04', 550000)]}}), row = async () => { const r = (await s.rows()).find(e => e.name === '최보람'); return [r.ask, !!r.open, r.io, r.past?.length || 0]; };
  await s.act('sent', {mark: (await s.snap()).mark}); assert.deepEqual((await row()).slice(0, 2), ['dup', true]); await s.say(e => (e.ask === 'dup' ? 'other' : '')); const was = await row(); assert.deepEqual(was.slice(0, 3), ['dup', false, 'in']);
  s.move('2026-12-28'); await s.give(invoices(io(MOON, '2026-12-03', 550000), io(STAR, '2026-12-04', 550000))); assert.deepEqual(await row(), was, '같은 것을 또 여쭙지 않는다');
});

test('끊었다고 하시면 화면과 엑셀에 보인 금액과 영수나 청구로 굳힌다', async t => {
  // 면세로 알고 적으신 뒤에 과세로 바로잡혔고, 돈은 먼저 들어왔다
  const s = await desk(t, [bank('2026-11-01', '2026-12-23', [['2026-12-15', '달빛상사', 550000]])], {things: {...whos, bill: [bill('1', MOON, '2026-12-03', 550000, {supply: 550000, vat: 0})]}}), v = await s.snap(), [x] = v.wait; assert.deepEqual([x.supply, x.vat, x.claim, x.said, x.got], [500000, 50000, '01', '02', '2026-12-15']);
  await s.twice('sent', {mark: v.mark}); const [y] = await s.list('bill'); assert.deepEqual([y.supply, y.vat, y.claim, y.sent.claim, y.sent.no], [500000, 50000, '02', '01', MOON.no]);
  // 그 뒤에 손님의 돈이 아니라고 하셔도, 영수로 끊으신 것은 받은 돈이라 다시 여쭙지 않는다
  s.move('2027-01-20'); await s.give(bank('2026-12-24', '2027-01-19', [], {start: 1550002})); await s.say(e => (e.ask === 'in' ? 'own' : '')); assert.deepEqual((await s.snap()).owed, []);
});

test('회사 입금은 그 돈으로 세금계산서를 적거나 넘기신다', async t => {
  const s = await desk(t, [bank('2026-11-01', '2026-12-23', LOAN)], {things: whos}), [a, b] = (await s.snap()).firms; assert.deepEqual([a.who, a.g, a.open, b.who], ['star', 330000, true, '']);
  await s.twice('put', put({who: 'star', date: a.date, g: a.g, claim: '01', from: a.id})); const v = await s.snap(); assert.deepEqual([v.firms.map(x => x.id), v.wait[0].claim, v.wait[0].got], [[b.id], '01', a.date]); await s.no('pass', {id: b.id, g: b.g + 1}, GONE, '보신 금액이 아니다'); await s.twice('pass', {id: b.id, g: b.g}); assert.deepEqual((await s.snap()).firms, []); await s.no('pass', {id: b.id, g: b.g}, GONE); await s.no('put', put({who: 'star', from: '없는 입금'}), GONE);
  // 받으신 돈에서 적은 것을 고치셔도 그 돈과 이어져 있다
  const [x] = await s.list('bill'); await s.act('put', put({id: x.id, who: 'star', date: a.date, g: a.g, claim: '01', item: '행사 촬영'})); assert.equal((await s.list('bill'))[0].from, a.id);
});

test('현금영수증: 끊었어요와 매출이 아니에요를 적으면 다시 말하지 않고, 지난 것은 한 번에 넘긴다', async t => {
  const list = [['2026-11-02', '최모씨', 200000], ['2026-12-20', '박모씨', 150000], ['2026-12-21', '이영희', 150000]], s = await desk(t, [bank('2026-10-01', '2026-12-24', list)]), now = async () => (await s.snap()).cash.now.map(x => x.name), [a, b] = (await s.snap()).cash.now; assert.deepEqual(await now(), ['박모씨', '이영희']);
  await s.no('cash', {id: a.id, g: a.g + 1, ans: 'done'}, GONE, '보신 금액이 아니다'); assert.equal((await s.twice('cash', {id: a.id, g: a.g, ans: 'done'})).told, true, '장부의 물음에도 함께 답한다'); assert.deepEqual(await now(), ['이영희']); await s.twice('cash', {id: b.id, g: b.g, ans: 'own'}); assert.deepEqual(await now(), []); assert.deepEqual((await s.list('cash')).map(x => x.as), ['done', 'own']); await s.no('cash', {id: b.id, g: b.g, ans: 'own'}, GONE);
  const late = await desk(t, [bank('2026-10-01', '2026-12-24', list)]); await late.say(e => (e.ask === 'in' ? 'biz' : '')); assert.equal((await late.snap()).cash.old.n, 1); await late.no('old', {mark: '다른 표'}, GONE, '보신 뒤에 바뀌었다'); await late.twice('old', {mark: (await late.snap()).cash.old.mark}); assert.deepEqual([(await late.snap()).cash.old.n, (await late.snap()).cash.now.length], [0, 2], '지난 것만 넘긴다');
  await late.twice('rule', {must: 'no'}); assert.deepEqual([(await late.snap()).cash.now, (await late.snap()).cash.old.n], [[], 0]); await late.twice('rule', {must: 'yes'}); assert.deepEqual([(await late.snap()).cash.must, (await late.snap()).cash.now.length], ['yes', 2]);
});

test('장부의 물음에 함께 답하는 길이 있으면 같은 입금을 두 번 여쭙지 않게 답한다', async t => {
  const s = await desk(t, [bank('2026-11-01', '2026-12-24', [...LOAN, ['2026-12-21', '이영희', 150000]])], {things: whos}), v = await s.snap(), of = () => { const told = [], kit = fake(s.b, {answer: (id, x) => told.push([id, x])}); return {told, acts: P.acts(kit)}; }, [firm] = v.firms, [cash] = v.cash.now;
  for (const [ans, said] of [['done', 'biz'], ['own', 'own']]) { const o = of(); assert.equal(o.acts.cash('a', {id: cash.id, g: cash.g, ans}).told, true); assert.deepEqual(o.told, [[cash.id, said]]); }
  const o = of(); o.acts.put('a', put({who: 'star', date: firm.date, g: firm.g, claim: '01', from: firm.id})); assert.deepEqual(o.told, [[firm.id, 'biz']]); const p = of(); p.acts.pass('a', {id: firm.id, g: firm.g}); assert.deepEqual(p.told, [], '넘기신 것은 매출인지 아직 모른다'); assert.equal(P.acts(fake(s.b, {answer: () => false})).cash('a', {id: cash.id, g: cash.g, ans: 'own'}).told, false, '장부가 받지 않았으면 답했다고 하지 않는다');
});

test('못 받은 돈: 받았어요, 일주일 뒤에 다시, 그만 알리기. 보신 뒤에 바뀌었으면 적지 않는다', async t => {
  const rows = [io(MOON, '2026-09-07', 550000), io(MOON, '2026-10-05', 330000), io(STAR, '2026-10-06', 220000)], s = await desk(t, [invoices(...rows), bank('2026-09-01', '2026-12-23')]), of = async () => (await s.snap()).owed.map(o => [o.name, o.left]); assert.deepEqual(await of(), [['(주)달빛상사', 880000], ['별빛기획(주)', 220000]]);
  const [a, b] = (await s.snap()).owed; await s.no('paid', {key: a.key, mark: b.mark, what: 'got'}, GONE); await s.twice('paid', {key: a.key, mark: a.mark, what: 'got'}); assert.deepEqual(await of(), [['별빛기획(주)', 220000]]); assert.deepEqual((await s.snap()).unpaid.map(x => x.name), ['별빛기획(주)']); assert.equal((await s.list('skip')).length, 2, '보신 세금계산서마다 적는다');
  await s.twice('paid', {key: b.key, mark: b.mark, what: 'later'}); assert.deepEqual(await of(), []);
  // 미루신 동안에도 장부의 판에서는 받으신 것으로 적으실 수 있다
  const [w] = (await s.snap()).later; assert.deepEqual([w.name, w.until], ['별빛기획(주)', '2026-12-31']); const paid = await s.act('paid', {key: w.key, mark: w.mark, what: 'got'}); assert.deepEqual([(await s.snap()).later, await of()], [[], []]); await s.undo(paid); assert.equal((await s.snap()).later.length, 1);
  s.move('2026-12-30'); assert.deepEqual(await of(), []); s.move('2026-12-31'); assert.deepEqual(await of(), [['별빛기획(주)', 220000]], '이레 뒤에 다시'); const [c] = (await s.snap()).owed; await s.twice('paid', {key: c.key, mark: c.mark, what: 'stop'}); assert.deepEqual(await of(), []);
  // 그만 알리라고 하신 뒤에 새로 끊은 세금계산서는 알린다
  s.move('2027-01-20'); await s.give(invoices(io(STAR, '2026-12-01', 110000)), bank('2026-12-24', '2027-01-19', [], {start: 1000002})); assert.deepEqual(await of(), [['별빛기획(주)', 110000]]);
});

test('이어서 받은 통장 자료는 마지막 날이 겹쳐도 한 자료로 본다', async t => {
  const row = (at, name, g, left) => [at, name, 0, g, left], a = [row('2026-10-01 09:00', '예금이자', 1, 1000001), row('2026-12-10 09:00', '박모씨', 80000, 1080001)], table = l => H.bank(l, {no: '111-222-333444'});
  // 앞 자료를 넣으신 날의 저녁에 한 건이 더 들어왔고, 뒤 자료는 그날부터 다시 받으셨다
  for (const [later, want] of [[[a[1], row('2026-12-20 09:00', '예금이자', 1, 1080002)], 1], [[a[1], row('2026-12-10 18:00', '최모씨', 50000, 1130001), row('2026-12-20 09:00', '예금이자', 1, 1130002)], 1], [[row('2026-12-11 09:00', '예금이자', 1, 1130002), row('2026-12-20 09:00', '예금이자', 1, 1130003)], 0]]) {
    const s = await desk(t, [invoices(io(MOON, '2026-11-12', 330000)), table(a)], {today: '2026-12-10'}); s.move('2026-12-24'); await s.give(table(later)); const v = await s.snap(); assert.deepEqual([v.upto, v.owed.length], ['2026-12-19', want]);
  }
});

test('나눠 받으시던 장을 받으신 것으로 적으면, 들어와 있던 돈은 그 장에 남고 뒤에 온 돈은 다음 장의 것이다', async t => {
  const s = await desk(t, [invoices(io(MOON, '2026-09-07', 550000), io(MOON, '2026-11-02', 550000)), bank('2026-09-01', '2026-12-23', [['2026-09-20', '달빛상사', 300000]])], {today: '2026-11-20'}), of = async () => (await s.snap()).owed.map(o => [o.left, o.list.map(x => x.date)]); s.move('2026-12-01');
  const [o] = (await s.snap()).owed; assert.deepEqual([o.left, o.list.map(x => x.date)], [250000, ['2026-09-07']]); await s.twice('paid', {key: o.key, mark: o.mark, what: 'got'}); const [k] = await s.list('skip'); assert.deepEqual([k.state, k.parts.map(p => p.g)], ['got', [300000]]); assert.deepEqual(await of(), []);
  s.move('2026-12-24'); assert.deepEqual(await of(), [[550000, ['2026-11-02']]], '그 30만 원으로 11월 장을 받았다고 하지 않는다'); assert.deepEqual((await s.snap()).firms, []);
});

test('간이과세자의 지난 매출은 해마다 한 번 여쭙고, 우리 가게의 번호는 홈택스에서 안 것을 쓴다', async t => {
  const s = await desk(t, [], {kind: 'simple', things: {...whos, bill: [bill('1', MOON, '2026-12-03', 550000)]}}), v = await s.snap(); assert.deepEqual([v.asks, v.wait[0].kind, v.simple], ['2025', 'ask', {base: '2025', told: ''}]); await s.no('rule', {base: '2024', on: true}, GONE); await s.no('rule', {}, /골라/); await s.no('rule', {base: '2025'}, /골라/);
  await s.twice('rule', {base: '2025', on: false}); const no = await s.snap(); assert.deepEqual([no.asks, no.wait[0].kind, no.can], ['', 'none', 'none']); await s.no('put', put({who: 'moon'}), /간이과세자/); await s.no('sent', {mark: no.mark}, GONE); await s.no('sent', {mark: no.mark, id: '1'}, GONE, '끊을 수 없는 것은 끊었다고 적지 않는다');
  await s.twice('rule', {base: '2025', on: true}); assert.equal((await s.snap()).wait[0].kind, 'tax'); s.move('2027-07-02'); assert.equal((await s.snap()).can, 'ask', '새 기간에는 지난해의 매출을 다시 여쭌다'); assert.deepEqual((await s.dump()).set.simple, {2025: 'yes'}); await s.twice('rule', {must: 'yes', base: '2026', on: true}); assert.deepEqual([(await s.dump()).set.simple, (await s.snap()).cash.must], [{2025: 'yes', 2026: 'yes'}, 'yes']);
  // 6월의 일은 재작년의 매출로 갈린다. 여쭌 해는 답하시고, 답하신 해는 다시 바꾸신다
  const j = await desk(t, [], {kind: 'simple', things: {...whos, bill: [bill('1', MOON, '2026-06-20', 550000)]}}); assert.deepEqual([(await j.snap()).asks, (await j.snap()).years], ['2024', [{base: '2025', told: '', ask: false}, {base: '2024', told: '', ask: true}]]); await j.no('rule', {base: '2023', on: true}, GONE);
  await j.twice('rule', {base: '2024', on: false}); assert.deepEqual([(await j.snap()).asks, (await j.snap()).wait[0].kind, (await j.snap()).years[1]], ['', 'none', {base: '2024', told: 'no', ask: false}]); await j.twice('rule', {base: '2024', on: true}); assert.equal((await j.snap()).wait[0].kind, 'tax');
  const k = await desk(t, [invoices(io(STAR, '2026-12-10', 110000))]), was = await k.snap(); assert.deepEqual([was.fixed, was.shop.no], [true, OWNER.no]); await k.twice('me', {no: noOf(77), name: '새 이름', boss: '새 대표'}); assert.deepEqual((await k.snap()).shop, {no: OWNER.no, name: '새 이름', boss: '새 대표'});
});

test('홈택스 파일에 적힌 우리 번호가 검증 숫자에 맞지 않으면 그 번호로 굳히지 않고, 적으신 번호로 엑셀까지 만든다', async t => {
  const s = await desk(t, [H.invoices('io', [io(STAR, '2026-12-17', 110000)], {me: '123-45-67890'})], {owner: null, things: two}), was = await s.snap(), mine = {no: dash(OWNER.no), name: OWNER.name, boss: OWNER.boss}; assert.deepEqual([was.fixed, was.shop, was.wait.map(x => x.lack)], [false, {...OWNER, no: ''}, [['myNo'], ['myNo']]]);
  await s.no('file', {mark: was.mark}, /우리 가게의 사업자번호/); await s.no('me', {...mine, no: '123-45-67890'}, /맞지 않습니다/); await s.twice('me', mine); const now = await s.snap(); assert.deepEqual([now.fixed, now.shop, now.wait.map(x => x.lack)], [false, OWNER, [[], []]]);
  const r = await s.act('file', {mark: now.mark}); assert.equal(r.n, 2); assert.deepEqual(readSheets(fs.readFileSync(s.x.shown[0]))[0].slice(2).map(c => c[2]), [OWNER.no, OWNER.no]);
});

test('적은 것을 모두 되돌리면 처음과 같고, 앱을 다시 켜도 적은 그대로다', async t => {
  const s = await desk(t, [bank('2026-10-01', '2026-12-24', [['2026-12-21', '이영희', 150000]])], {things: {who: [SILVER]}}), was = await s.dump(), steps = [], go = async (what, v) => steps.push(await s.act(what, v));
  await go('put', put(NEW)); await go('put', put({who: 'silver', g: 110000})); await go('cash', {id: (await s.snap()).cash.now[0].id, g: 150000, ans: 'done'}); await go('rule', {must: 'yes'}); await go('me', {no: OWNER.no, name: '새 이름', boss: '새 대표'}); for (const r of steps) await s.undo(r); assert.deepEqual(await s.dump(), was);
  await s.act('put', put(NEW)); await s.act('sent', {mark: (await s.snap()).mark}); const then = await s.dump(), rows = (await s.rows()).map(r => r.id); s.x.again(); assert.deepEqual(await s.dump(), then); assert.deepEqual((await s.rows()).map(r => r.id), rows); assert.ok(rows.some(id => id.startsWith('bill:')));
});
