'use strict';
/* 영업시간과 쉬는 날을 한 벌로 쓰기(2026-12-24, src/solio-shop-hours.cjs).
   가게 업무에서 한 번 적은 값이 되는 시간, 메일 주문, 반복 질문의 답, 견적 비서의 시간표까지 그대로 가는지와 이미 한 약속을 흔들지 않는지를 본다 */
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const H = require('../src/solio-shop-hours.cjs');
const { ruleStore } = require('../src/estimate-chat-rules.cjs'), { chatAction } = require('../src/estimate-chat.cjs');
const orders = require('../src/solio-studio-orders.cjs'), { shopNote } = require('../src/solio-order-shop.cjs'), { cakeNote } = require('../src/solio-cake-inquiry.cjs');
const { build } = require('../src/solio-ops-shop.cjs');
const { shop, FOLDER } = require('./fixtures/solio-work-shop.cjs');

// 2026-12-22는 화요일, 12-27은 일요일, 12-28은 월요일이다
const TODAY = '2026-12-22', MINE = { open: '10:00', close: '19:00', closed: [1], holidays: ['2026-12-25'], leadHours: 2, dayLimit: 6 };
const OLD = '딸기 케이크 1호 42,000원;영업시간: 09:00~18:00;휴무일: 일요일;최소 준비시간: 4시간;하루 제작 한도: 3개';
const canon = { industry: '케이크 공방', products: '딸기 케이크', pricing: OLD };
const temp = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-hours-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
const fileOf = root => { const dir = path.join(root, 'SolioShopHours'), name = fs.readdirSync(dir).find(x => /^m-[0-9a-f]{64}\.json$/.test(x)); return path.join(dir, name); };

test('적은 값은 가지런히 담고, 말이 안 되는 값은 까닭과 함께 돌려준다', () => {
  assert.deepEqual(H.check({ ...MINE, closed: [3, 1, 3], holidays: ['2026-12-31', '2026-12-01', '2026-12-31'], more: 'x' }, TODAY), { open: '10:00', close: '19:00', closed: [1, 3], holidays: ['2026-12-31'], leadHours: 2, dayLimit: 6 });
  for (const [bad, why] of [[{ close: '10:00' }, /닫는 시각은/], [{ open: '' }, /여는 시각과/], [{ close: '24:00' }, /여는 시각과/], [{ closed: [0, 1, 2, 3, 4, 5, 6] }, /하루는 열어야/], [{ closed: [7] }, /쉬는 요일/],
    [{ holidays: ['2026-02-30'] }, /따로 쉬는 날/], [{ leadHours: -1 }, /준비에 걸리는/], [{ leadHours: 721 }, /준비에 걸리는/], [{ dayLimit: 0 }, /하루에 받을/], [{ dayLimit: 10000 }, /하루에 받을/], [{ dayLimit: undefined }, /하루에 받을/]])
    assert.throws(() => H.check({ ...MINE, ...bad }, TODAY), why, JSON.stringify(bad));
  for (const v of [null, [], 'x']) assert.throws(() => H.check(v), /영업시간을 다시/);
  assert.equal(H.lines(H.check(MINE, TODAY)), '영업시간: 10:00~19:00\n휴무일: 월요일, 2026-12-25\n최소 준비시간: 2시간\n하루 제작 한도: 6개');
  assert.equal(H.lines({ ...MINE, closed: [], holidays: [], leadHours: null }), '영업시간: 10:00~19:00\n휴무일: 없음\n하루 제작 한도: 6개');
  assert.equal(H.lines(null), '');
  assert.deepEqual(H.fromSlots(H.toSlots(MINE), 2), MINE, '견적 비서 시간표와 칸 이름만 다르다');
  assert.deepEqual(H.withLead({ leadHours: 9, freeLetters: 3 }, MINE), { leadHours: 2, freeLetters: 3 });
  assert.deepEqual(H.withLead({ leadHours: 9, freeLetters: 3 }, { ...MINE, leadHours: 0 }), { leadHours: null, freeLetters: 3 }, '바로 되는 가게');
  for (const h of [null, { unavailable: true }, { ...MINE, leadHours: null }]) assert.deepEqual(H.withLead({ leadHours: 9, freeLetters: 3 }, h), { leadHours: 9, freeLetters: 3 });
  assert.deepEqual(['2026-12-25', '2026-12-28', '2026-12-29'].map(d => H.shuts(MINE, d, '12:00')), [true, true, false]);
  assert.deepEqual(['09:59', '10:00', '18:59', '19:00'].map(at => H.shuts(MINE, '2026-12-29', at)), [true, false, false, true]);
  assert.equal(H.shuts(null, '2026-12-28', '03:00') || H.shuts({ unavailable: true }, '2026-12-28', '03:00'), false);
});

test('회원마다 따로 지니고, 읽지 못한 파일을 저장한 적 없는 것으로 넘기지 않으며, 다시 저장하면 살아난다', async t => {
  const root = temp(t), who = { id: 'owner-a', at: 1 };
  const store = H.createShopHours({ userData: root, getAuthState: () => (who.id ? { signedIn: true, account: { synk_user_id: who.id }, sessionGeneration: who.at } : { signedIn: false }) });
  assert.equal(await store.snapshot(), null);
  assert.deepEqual(await store.save(MINE, TODAY), MINE);
  assert.deepEqual(await store.snapshot(), MINE);
  who.id = 'owner-b';
  assert.equal(await store.snapshot(), null, '다른 회원에게 보이지 않는다');
  who.id = '';
  assert.deepEqual(await store.snapshot(), { unavailable: true });
  await assert.rejects(store.save(MINE, TODAY));
  who.id = 'owner-a';
  const late = store.save({ ...MINE, dayLimit: 99 }, TODAY);
  who.at = 2;
  await assert.rejects(late, '적는 사이에 로그인이 바뀌었으면 적지 않는다');
  assert.equal((await store.snapshot()).dayLimit, 6);
  for (const text of ['{', JSON.stringify({ v: 1, ...MINE, open: '25:00' }), JSON.stringify({ ...MINE }), '[]']) {
    fs.writeFileSync(fileOf(root), text);
    assert.deepEqual(await store.snapshot(), { unavailable: true }, text);
  }
  await store.save(MINE, TODAY);
  assert.deepEqual(await store.snapshot(), MINE);
  const broken = H.createShopHours({ userData: root, getAuthState: () => { throw Error('로그인 확인이 안 된다'); } });
  assert.deepEqual(await broken.snapshot(), { unavailable: true }, '로그인을 읽다가 걸려도 저장한 적 없는 것으로 지나가지 않는다');
});

test('저장한 값이 있으면 그것만 보고, 가격 구조의 옛 줄이나 폴더의 표와 견주지 않는다', () => {
  const facts = new Map([['영업시간', { value: '11:00~15:00' }]]), saved = H.withHours(canon, MINE);
  assert.throws(() => orders.settings({ canon, facts }), /「영업시간」 줄이 두 곳에 다르게 적혀[\s\S]*한 번 저장하면 그 값만 봅니다/);
  const rules = orders.settings({ canon: saved, facts });
  assert.deepEqual([rules.hours[1], rules.hours[2], rules.days, rules.leadMinutes, rules.dayLimit], ['10:00', '19:00', ['월요일', '2026-12-25'], 120, 6]);
  assert.throws(() => orders.settings({ canon: H.withHours(canon, { unavailable: true }) }), /저장해 둔 영업시간을 읽지 못했습니다[\s\S]*다시 저장해 주세요/);
  const note = (when, c, more = {}) => { const text = `2026년 12월 ${when} 픽업, 딸기 케이크 1호 한 개, 레터링 없이 주문 가능할까요?`; return shopNote(cakeNote(text), text, { canon: c, today: TODAY, nowHHmm: '09:00', ...more }).warnings.join(' '); };
  assert.match(note('27일 오후 3시', canon), /휴무일입니다/);
  assert.equal(note('27일 오후 3시', saved), '');
  for (const day of ['25일 오후 3시', '28일 오후 3시']) { assert.equal(note(day, canon), ''); assert.match(note(day, saved), /휴무일입니다/); }
  assert.match(note('29일 오후 6시 30분', canon), /영업시간을 확인/);
  assert.equal(note('29일 오후 6시 30분', saved), '');
  assert.match(note('22일 오후 12시', canon), /준비시간이 부족/);
  assert.equal(note('22일 오전 10시', H.withHours(canon, { ...MINE, leadHours: 0 })), '', '바로 되는 가게');
  assert.equal(note('22일 오후 12시', saved, { orderRules: H.withLead({ leadHours: 48, freeLetters: null }, MINE) }), '', '공방 기준의 준비시간도 저장한 것을 따른다');
  assert.match(note('29일 오후 3시', H.withHours(canon, { unavailable: true })), /영업시간을 확인/, '읽지 못했으면 옛 줄로 조용히 넘어가지 않는다');
});

test('가게 업무에서 한 번 적으면 되는 시간과 새 견적이 바로 따르고, 업무 폴더를 바꿔도 남는다', async t => {
  const s = shop('hours', FOLDER);
  t.after(s.done);
  let { model } = await s.studio('open');
  assert.deepEqual(model.hours, { open: '09:00', close: '18:00', closed: [0], holidays: [], leadHours: 4, dayLimit: null, hourly: 2, saved: false, say: '', old: true }, '글로 적어 둔 옛 줄을 칸에 옮겨 보인다');
  const before = JSON.stringify(model.daily.ledger);
  ({ model } = await s.studio('hours', { ...MINE, approved: true }));
  assert.deepEqual(model.hours, { ...MINE, hourly: 2, saved: true, say: '', old: true });
  assert.equal(JSON.stringify(model.daily.ledger), before, '장부에는 적지 않는다');
  const { response } = await s.daily('growth', { op: 'slots', count: 1 });
  assert.ok(response.list.length > 2);
  for (const x of response.list) assert.equal(H.shuts(MINE, x.date, x.time), false, `${x.date} ${x.time}`);
  assert.deepEqual([response.list[0].date, response.list[0].time >= '11:00'], [TODAY, true], '준비시간 두 시간 뒤부터');
  const ask = async (date, time) => (await s.studio('preview', { item: '딸기 케이크 1호', price: 42000, count: 1, date, time, terms: '', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력' })).response.reason;
  assert.match(await ask('2026-12-25', '15:00'), /휴무일입니다/);
  assert.match(await ask('2026-12-28', '15:00'), /휴무일입니다/);
  assert.match(await ask('2026-12-29', '19:00'), /영업시간을 벗어납니다/);
  assert.equal(await ask('2026-12-27', '18:30') || '', '');
  for (const [bad, why] of [[{ close: '09:00' }, /닫는 시각은/], [{ approved: false }, /다시 확인/], [{ dayLimit: '6' }, /하루에 받을/]]) await assert.rejects(s.studio('hours', { ...MINE, approved: true, ...bad }), why);
  await s.run({ action: 'connect' });
  s.on('2027-01-05');
  ({ model } = await s.studio('open'));
  assert.deepEqual([model.hours.saved, model.hours.open, model.hours.holidays], [true, '10:00', []], '폴더와 상관없이 남고, 지난 쉬는 날은 보이지 않는다');
});

test('콜론 앞을 띄어 적은 옛 줄도 칸에 옮겨 보이고, 저장한 뒤에는 이제 쓰지 않는 줄이라고 알린다', async t => {
  const s = shop('hours-spaced', FOLDER, { identity: { industry: '케이크 공방' }, essence: { products: '딸기 케이크', pricing: '딸기 케이크 1호 42,000원;영업시간 : 09:00~18:00;휴무일 : 일요일' } });
  t.after(s.done);
  let { model } = await s.studio('open');
  assert.deepEqual([model.hours.open, model.hours.close, model.hours.closed, model.hours.saved, model.hours.old], ['09:00', '18:00', [0], false, true]);
  ({ model } = await s.studio('hours', { ...MINE, approved: true }));
  assert.deepEqual([model.hours.open, model.hours.saved, model.hours.old], ['10:00', true, true]);
});

test('파일을 읽지 못하면 옛 줄로 돌아가지 않고 다시 저장해 달라고 알린다', async t => {
  const s = shop('hours-broken');
  t.after(s.done);
  await s.studio('hours', { ...MINE, approved: true });
  fs.writeFileSync(fileOf(s.home), '{');
  s.on('2026-12-22', 9, 5);
  const { model, data } = await s.studio('open');
  assert.deepEqual([model.hours.saved, model.hours.open, model.daily.growth.offer], [false, '', false]);
  assert.match(model.hours.say, /다시 저장해 주세요/);
  assert.ok(data.notices.some(x => /저장해 둔 영업시간을 읽지 못했습니다/.test(x)));
  assert.equal((await s.studio('hours', { ...MINE, approved: true })).model.hours.saved, true);
});

test('문 여는 시간을 묻는 손님께는 저장한 값으로 답하고, 영업시간만 저장한 가게에 점검 카드를 세우지 않는다', async () => {
  const at = '2026-12-20', ask = (id, who, text) => ({ 문의번호: id, 고객: who, 날짜: at, 방향: '수신', 내용: text, 동의: '예', 건번호: id });
  const plan = H.withHours({ ...canon, pricing: '딸기 케이크 1호 42,000원\n영업시간: 09:00~18:00\n휴무일: 일요일' }, { ...MINE, holidays: ['2026-12-25', '2027-01-01', '2027-06-01'] });
  const ctx = (more = {}) => ({ tables: { 문의: [ask('1', '손님 가', '몇 시에 문 여나요?'), ask('2', '손님 나', '쉬는 날이 언제인가요?')] }, canon: plan, today: TODAY, nowHHmm: '09:00', sites: [], files: [], state: {}, ...more });
  const [, faq] = await build(ctx());
  assert.match(faq.draft, /영업시간\s+10:00~19:00/);
  assert.match(faq.draft, /휴무일\s+월요일, 12월 25일, 1월 1일/, '두 달 안에 따로 쉬는 날까지 적는다');
  assert.doesNotMatch(faq.draft, /09:00|일요일|6월/);
  // 이어서 쉬면 한 줄로 묶되 하루도 빠뜨리지 않는다
  const offs = async list => (await build(ctx({ canon: H.withHours({}, H.check({ ...MINE, holidays: list }, TODAY)) })))[1].draft;
  assert.match(await offs(['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30']), /휴무일\s+월요일, 12월 25일부터 30일까지/);
  assert.match(await offs(['2026-12-25', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-08', '2027-01-09', '2027-01-15', '2027-01-20', '2027-01-29']), /12월 25일, 12월 30일부터 1월 1일까지, 1월 8일, 1월 9일, 1월 15일, 1월 20일, 1월 29일/);
  // 두 달 안에 시작한 긴 휴무는 그 뒤로 이어져도 끝날까지 적는다. 그 뒤에 시작하는 것은 아직 적지 않는다
  const run = (from, n) => Array.from({ length: n }, (_, i) => new Date(Date.parse(from) + i * 86400000).toISOString().slice(0, 10));
  assert.match(await offs([...run('2027-02-17', 8), '2027-03-05']), /휴무일\s+월요일, 2월 17일부터 24일까지(?!,)/);
  assert.doesNotMatch(await offs(run('2027-02-21', 5)), /2월/);
  // 사이에 늘 쉬는 월요일(2월 22일, 12월 28일)이 끼어도 이어진 휴무다. 따로 적지 않으셔도 끝날까지 알린다
  assert.match(await offs(run('2027-02-17', 12).filter(d => d !== '2027-02-22')), /휴무일\s+월요일, 2월 17일부터 28일까지(?!,)/);
  assert.match(await offs(['2026-12-26', '2026-12-27', '2026-12-29', '2026-12-31']), /12월 26일부터 29일까지, 12월 31일/);
  const [only] = await build(ctx({ canon: H.withHours({}, MINE), tables: {} }));
  assert.equal(only.blocked, true, '영업시간만 저장했다고 점검 카드가 서지 않는다');
  // 같은 뜻으로 적은 안내는 다르다고 하지 않는다
  const shown = [['네이버', '영업시간', '오전 10시~19시'], ['네이버', '휴무일', '매주 월요일']].map(([source, name, text]) => ({ 출처: source, 항목: name, 내용: text, 확인일: at }));
  const [same] = await build(ctx({ tables: { 가게정보: shown.map(r => (r.항목 === '영업시간' ? { ...r, 내용: '10:00~19:00' } : r)) } }));
  assert.match(same.detail, /휴무일 표기가 가게 업무의 영업시간의 내용과 일치합니다/);
  const [other] = await build(ctx({ tables: { 가게정보: [{ ...shown[1], 내용: '일요일' }] } }));
  assert.match(other.title, /고칠 수 있습니다/);
});

/* 견적 비서 쪽: 진짜 공방 기준과 장부 파일을 쓰고, 영업시간만 손에 쥔다 */
function counter(t, first = null) {
  const raw = ruleStore(temp(t), 'fixture-cake'), state = { hours: first, saves: 0, stuck: false };
  const save = async (v, today) => { if (state.stuck) throw Object.assign(Error('STORAGE'), { code: 'STORAGE' }); state.saves++; return (state.hours = H.check(typeof v === 'function' ? v(H.usable(state.hours)) : v, today)); };
  const call = async (name, input = {}) => { const hours = state.hours; return chatAction(name, input, { store: H.shareHours(raw, hours, save), hours, settings: async () => canon, valid: () => true, changed() {} }); };
  const ok = async (name, input) => { const r = await call(name, input); assert.equal(r.ok, true, `${name} ${JSON.stringify(r)}`); return r.data; };
  return { raw, state, call, ok, read: () => ok('shopBook', { op: 'read' }), rules: () => ok('chatRules') };
}

test('견적 비서의 시간표와 가게 업무의 영업시간은 어느 쪽에서 고쳐도 같은 값이다', async t => {
  const f = counter(t);
  let view = await f.read();
  assert.deepEqual([view.revision, view.planning.hours], ['0', null], '저장하기 전에는 예전 그대로다');
  const slots = { open: '11:00', close: '20:00', limit: 4, closed: [2], holidays: [] };
  view = await f.ok('shopBook', { op: 'setHours', revision: view.revision, hours: slots });
  assert.deepEqual(view.planning.hours, slots);
  assert.deepEqual(f.state.hours, { open: '11:00', close: '20:00', closed: [2], holidays: [], leadHours: null, dayLimit: 4 }, '시간표에 없는 준비시간은 비워 둔다');
  // 가게 업무에서 고친다
  const old = view.revision;
  f.state.hours = { ...MINE, leadHours: 5 };
  view = await f.read();
  assert.deepEqual(view.planning.hours, H.toSlots(MINE));
  assert.notEqual(view.revision, old);
  const stale = await f.call('shopBook', { op: 'setHours', revision: old, hours: slots });
  assert.deepEqual([stale.ok, stale.code, f.state.hours.open], [false, 'STALE', '10:00'], '열어 둔 낡은 값으로 덮지 않는다');
  view = await f.ok('shopBook', { op: 'setHours', revision: view.revision, hours: { ...slots, limit: 9 } });
  assert.deepEqual([view.planning.hours.limit, f.state.hours.dayLimit, f.state.hours.leadHours], [9, 9, 5], '시간표를 고쳐도 준비시간은 남는다');
  const { slot } = await f.ok('shopBook', { op: 'trySlot', revision: view.revision, day: '2099-01-01', time: '15:00', count: 10, minutes: 30 });
  assert.deepEqual([slot.ok, slot.limit, slot.reasons], [false, 9, ['limit']]);
  f.state.hours = { unavailable: true };
  assert.equal((await f.read()).planning.hours, null, '읽지 못했으면 옛 시간표를 보이지 않는다');
  const bad = await f.call('shopBook', { op: 'setHours', revision: (await f.read()).revision, hours: { ...slots, closed: [0, 1, 2, 3, 4, 5, 6] } });
  assert.deepEqual([bad.ok, bad.code], [false, 'VALUE']);
});

test('공방 기준의 준비시간도 한 벌이다. 되돌리면 앞서 보던 값으로 돌아가고, 지우면 비운다', async t => {
  const f = counter(t);
  let r = await f.ok('chatSave', { revision: (await f.rules()).revision, leadHours: 48, freeLetters: 10 });
  assert.equal(f.state.saves, 0, '영업시간을 저장하지 않은 가게는 예전 그대로다');
  f.state.hours = { ...MINE, leadHours: 4 };
  const old = r.revision;
  r = await f.rules();
  assert.deepEqual([r.leadHours, r.freeLetters, r.canUndo], [4, 10, false]);
  assert.equal((await f.call('chatSave', { revision: old, leadHours: 1, freeLetters: 10 })).code, 'STALE');
  r = await f.ok('chatSave', { revision: r.revision, leadHours: 6, freeLetters: 12 });
  assert.deepEqual([r.leadHours, r.freeLetters, r.canUndo, f.state.hours.leadHours], [6, 12, true, 6]);
  r = await f.ok('chatUndo', { revision: r.revision });
  assert.deepEqual([r.leadHours, r.freeLetters, f.state.hours.leadHours], [4, 10, 4]);
  r = await f.ok('chatClear', { revision: r.revision });
  assert.deepEqual([r.leadHours, f.state.hours.leadHours, f.state.hours.open], [null, 0, '10:00']);
  assert.equal((await f.rules()).leadHours, null, '바로 되는 가게로 남는다');
});

test('비어 있던 준비시간을 처음 적었다가 되돌리면 다시 비운다. 0시간으로 적어 둔 가게는 0시간으로 돌아간다', async t => {
  const save = async (f, leadHours, freeLetters = null) => f.ok('chatSave', { revision: (await f.rules()).revision, leadHours, freeLetters }), undo = async f => f.ok('chatUndo', { revision: (await f.rules()).revision });
  // 영업시간에 적어 둔 준비시간, 공방 기준에 남아 있던 준비시간
  for (const [kept, old] of [[null, null], [0, null], [4, null], [null, 8], [0, 8]]) {
    const f = counter(t);
    if (old) await save(f, old);
    f.state.hours = { ...MINE, leadHours: kept };
    const before = (await f.rules()).leadHours;
    await save(f, 24);
    assert.equal(f.state.hours.leadHours, 24);
    assert.deepEqual([(await undo(f)).leadHours, f.state.hours], [before, { ...MINE, leadHours: kept }], `${kept} ${old}`);
  }
  // 영업시간을 저장하기 전에 처음 적은 준비시간도, 그 뒤에 영업시간을 저장했다가 되돌리면 빈칸이다
  const g = counter(t);
  await save(g, 24);
  await g.ok('shopBook', { op: 'setHours', revision: (await g.read()).revision, hours: { open: '10:00', close: '19:00', limit: 5, closed: [], holidays: [] } });
  assert.equal(g.state.hours.leadHours, 24);
  await undo(g);
  assert.equal(g.state.hours.leadHours, null);
  // 빈칸으로 돌아가면 예전에 적어 둔 「최소 준비시간: 4시간」을 다시 본다
  const lead = leadHours => orders.settings({ canon: H.withHours(canon, { ...MINE, leadHours }), today: TODAY, nowHHmm: '09:00', tables: {}, state: {} }).leadMinutes;
  assert.deepEqual([lead(null), lead(0)], [240, 0]);
  // 레터링만 고친 뒤 가게 업무에서 준비시간을 적었으면, 되돌려도 그 준비시간은 남는다
  const f = counter(t);
  await save(f, 8, 1);
  f.state.hours = { ...MINE, leadHours: null };
  await save(f, 8, 2);
  f.state.hours = { ...MINE, leadHours: 8 };
  assert.deepEqual([(await undo(f)).freeLetters, f.state.hours.leadHours], [1, 8]);
});

test('견적 비서의 시간표도 저장한 준비시간과 닫는 시각을 가게 업무와 똑같이 본다', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 22, 9).valueOf() });
  const f = counter(t), ask = async time => (await f.ok('shopBook', { op: 'trySlot', revision: (await f.read()).revision, day: TODAY, time, count: 1, minutes: 30 })).slot;
  const shop = time => !orders.availability({ today: TODAY, nowHHmm: '09:00', state: {}, tables: {}, canon: H.withHours({}, f.state.hours) }, [], { date: TODAY, time, count: 1 }, false).reason;
  for (const [leadHours, sees] of [[0, [true, true, true, true, false]], [6, [false, false, true, true, false]], [24, [false, false, false, false, false]]]) {
    f.state.hours = { ...MINE, leadHours };
    for (const [i, time] of ['10:30', '15:00', '15:01', '18:59', '19:00'].entries()) assert.deepEqual([(await ask(time)).ok, shop(time)], [sees[i], sees[i]], `${leadHours}시간 ${time}`);
  }
  assert.deepEqual((await ask('15:00')).reasons, ['lead']);
  // 영업시간을 저장하기 전부터 견적 비서만 쓰던 가게도 공방 기준의 준비시간을 본다
  const g = counter(t);
  await g.ok('chatSave', { revision: (await g.rules()).revision, leadHours: 6, freeLetters: null });
  await g.raw.book({ op: 'setHours', revision: (await g.read()).revision, hours: H.toSlots(MINE) }, () => true);
  const early = (await g.ok('shopBook', { op: 'trySlot', revision: (await g.read()).revision, day: TODAY, time: '14:00', count: 1, minutes: 30 })).slot;
  assert.deepEqual([early.reasons, early.choices[0].time], [['lead'], '15:15']);
});

test('견적 비서의 주문 정리도 저장한 쉬는 날과 준비시간을 본다. 이번 주문만의 기준은 그대로 먼저다', async t => {
  // 견적 비서는 진짜 시계를 보므로 오늘에서 날을 센다. 저장한 준비시간은 서른 날이다
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d; }, ko = d => `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`, iso = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const f = counter(t, H.check({ ...MINE, closed: [], holidays: [iso(day(40))], leadHours: 720 }));
  const organize = async (n, at = '오후 3시', more = {}) => f.ok('chatOrganize', { revision: (await f.rules()).revision, text: `${ko(day(n))} ${at} 픽업, 딸기 케이크 1호 한 개, 레터링 없음`, ...more });
  assert.match((await organize(40)).warnings.join(' '), /휴무일입니다/);
  assert.deepEqual((await organize(41)).warnings, []);
  assert.match((await organize(41, '오후 8시')).warnings.join(' '), /영업시간을 확인/);
  assert.match((await organize(3)).warnings.join(' '), /준비시간이 부족/, '저장한 준비시간을 본다');
  assert.deepEqual((await organize(3, '오후 3시', { once: { leadHours: 3, freeLetters: null } })).warnings, [], '이번만 다르게 적은 짧은 준비시간이 먼저고, 서로 어긋난다고 하지 않는다');
  f.state.hours = { unavailable: true };
  const r = await organize(41);
  assert.deepEqual([r.review, r.draft], [true, '']);
});

test('영업시간을 읽지 못하면 공방 기준에 남은 옛 준비시간을 대신 내놓지 않고, 고치지도 못하게 한다', async t => {
  const f = counter(t);
  const { revision } = await f.ok('chatSave', { revision: (await f.rules()).revision, leadHours: 48, freeLetters: 10 });
  f.state.hours = { unavailable: true };
  const r = await f.rules();
  assert.deepEqual([r.unavailable, r.leadHours, r.freeLetters], [true, null, null]);
  for (const now of [r.revision, revision]) for (const [name, more] of [['chatSave', { leadHours: 6, freeLetters: 10 }], ['chatClear', {}], ['chatUndo', {}]]) assert.equal((await f.call(name, { revision: now, ...more })).code, 'STORE', name);
  assert.deepEqual([f.raw.snapshot().leadHours, f.state.saves], [48, 0]);
  // 시간표를 새로 적으면 살아난다
  await f.ok('shopBook', { op: 'setHours', revision: (await f.read()).revision, hours: { open: '11:00', close: '20:00', limit: 4, closed: [2], holidays: [] } });
  assert.deepEqual([(await f.rules()).leadHours, f.state.hours.open], [48, '11:00']);
});

test('보이는 값을 그대로 저장한 뒤 되돌려도 가게 업무에서 이미 바꾼 준비시간이 옛 값으로 가지 않는다', async t => {
  const f = counter(t);
  await f.ok('chatSave', { revision: (await f.rules()).revision, leadHours: 48, freeLetters: 10 });
  f.state.hours = { ...MINE, leadHours: 4 };
  const seen = await f.rules(), kept = await f.ok('chatSave', { revision: seen.revision, leadHours: 4, freeLetters: 10 });
  assert.deepEqual([kept.leadHours, kept.freeLetters, kept.canUndo], [4, 10, false]);
  assert.equal((await f.call('chatUndo', { revision: kept.revision })).code, 'UNDO');
  assert.deepEqual([(await f.rules()).leadHours, f.state.hours.leadHours, f.state.saves], [4, 4, 0]);
  // 말이 안 되는 값으로 저장하려다 막힌 뒤에도 마찬가지다
  f.state.hours = { ...MINE, leadHours: 7 };
  const again = await f.rules();
  assert.equal((await f.call('chatSave', { revision: again.revision, leadHours: 999, freeLetters: 10 })).code, 'LIMITS');
  assert.deepEqual(await f.rules(), again);
});

test('영업시간 파일에 적지 못했으면 공방 기준도 보던 그대로다. 절반만 바뀌지 않는다', async t => {
  const f = counter(t, { ...MINE, leadHours: 4 });
  await f.ok('chatSave', { revision: (await f.rules()).revision, leadHours: 5, freeLetters: 10 });
  const stuck = async (name, more = {}) => {
    const before = await f.rules(), file = f.state.hours;
    f.state.stuck = true;
    assert.equal((await f.call(name, { revision: before.revision, ...more })).code, 'STORE', name);
    f.state.stuck = false;
    assert.deepEqual([await f.rules(), f.state.hours], [before, file], name);
    return before;
  };
  await stuck('chatClear');
  await stuck('chatSave', { leadHours: 6, freeLetters: 12 });
  let r = await stuck('chatUndo');
  r = await f.ok('chatUndo', { revision: r.revision });
  assert.deepEqual([r.leadHours, r.freeLetters, f.state.hours.leadHours], [4, null, 4], '저장하지 못한 것들을 지나 바로 앞에 저장한 값으로 돌아간다');
  r = await f.ok('chatSave', { revision: r.revision, leadHours: 6, freeLetters: 12 });
  assert.deepEqual([r.leadHours, r.freeLetters, f.state.hours.leadHours], [6, 12, 6], '다시 누르면 저장된다');
});

test('두 창에서 거의 함께 저장해도 먼저 저장한 휴무일이나 시간표가 사라지지 않는다', async t => {
  const root = temp(t), store = H.createShopHours({ userData: root, getAuthState: () => ({ signedIn: true, account: { synk_user_id: 'owner-a' }, sessionGeneration: 1 }) });
  const raw = ruleStore(temp(t), 'fixture-cake'), old = await store.save({ ...MINE, holidays: [], leadHours: 4 }, TODAY), desk = H.shareHours(raw, old, store.save);
  // 견적 비서가 옛 값을 읽어 둔 사이 가게 업무가 휴무일을 더한다
  const added = store.save({ ...old, holidays: ['2026-12-25'] }, TODAY);
  await Promise.all([added, desk.change('chatSave', { revision: desk.snapshot().revision, leadHours: 6, freeLetters: 10 }, () => true)]);
  const both = await store.snapshot();
  assert.deepEqual([both.holidays, both.leadHours], [['2026-12-25'], 6], '준비시간만 바꾸고 나머지는 그때 적혀 있는 것을 둔다');
  // 시간표를 통째로 바꾸는 저장은 본 값과 다르면 멈추고 새로 읽게 한다
  const view = await desk.book({ op: 'read' }, () => true);
  await assert.rejects(desk.book({ op: 'setHours', revision: view.revision, hours: H.toSlots({ ...old, open: '08:00' }) }, () => true), { code: 'STALE' });
  assert.deepEqual(await store.snapshot(), both);
  // 저장한 적이 없던 가게에서 두 창이 함께 처음 저장할 때도 먼저 온 것이 남는다
  const fresh = H.createShopHours({ userData: temp(t), getAuthState: () => ({ signedIn: true, account: { synk_user_id: 'owner-a' }, sessionGeneration: 1 }) }), late = () => Object.assign(Error('늦음'), { code: 'STALE' });
  const [one, two] = await Promise.allSettled([fresh.save(H.swap(null, MINE, late), TODAY), fresh.save(H.swap(null, { ...MINE, open: '07:00' }, late), TODAY)]);
  assert.deepEqual([one.status, two.reason?.code, (await fresh.snapshot()).open], ['fulfilled', 'STALE', '10:00']);
});

test('가게 업무에서 저장을 누르는 순간 견적 비서가 먼저 고쳤으면, 덮지 않고 새로 읽게 한다', async t => {
  const s = shop('hours-race');
  t.after(s.done);
  const { model } = await s.studio('hours', { ...MINE, approved: true }), { save } = s.hours;
  s.hours.save = async (value, today) => { s.hours.save = save; await save({ ...MINE, leadHours: 7 }, today); return save(value, today); };
  const r = await s.api.run({ action: 'studio', revision: (await s.api.snapshot()).data.revision, payload: JSON.stringify({ cmd: 'hours', shop: model.shop, value: { ...MINE, dayLimit: 9, approved: true } }) });
  assert.deepEqual([r.ok, r.code], [false, 'STALE']);
  const now = await s.hours.snapshot();
  assert.deepEqual([now.leadHours, now.dayLimit], [7, 6]);
  assert.equal((await s.studio('hours', { ...now, dayLimit: 9, approved: true })).model.hours.dayLimit, 9);
});

/* 회원 폴더의 진짜 영업시간 파일과 진짜 견적 비서 장부를 함께 쓴다. blind를 켜면 영업시간 파일을 읽는 데만 실패한다 */
async function desk(t, hours, rule) {
  const root = temp(t), state = { blind: false, live: true }, me = { signedIn: true, account: { synk_user_id: 'owner-a' }, sessionGeneration: 1 };
  const io = new Proxy(H.createShopHours.io || fs.promises, { get: (o, k) => (k === 'open' && state.blind ? async (file, flags, ...rest) => { if (String(file).endsWith('.json') && fs.existsSync(file)) throw Object.assign(Error('EIO'), { code: 'EIO' }); return o.open(file, flags, ...rest); } : typeof o[k] === 'function' ? o[k].bind(o) : o[k]) });
  const store = H.createShopHours({ userData: root, getAuthState: () => (state.live ? me : { signedIn: false }), io }), books = temp(t), raw = ruleStore(books, 'fixture-cake');
  if (rule) await raw.change('chatSave', { revision: raw.snapshot().revision, ...rule }, () => true);
  const seen = hours ? await store.save(hours, TODAY) : null;
  // 창을 열 때 읽어 둔 영업시간(seen)을 쥐고 있는 견적 비서
  return { store, raw, state, seen, file: () => path.join(books, fs.readdirSync(books)[0], 'order-rules.sqlite'), win: (now = seen, save = store.save) => H.shareHours(raw, now, save), write: (more, rest = {}) => store.save({ ...seen, ...more, ...rest }, TODAY) };
}
const rule = r => [r.leadHours, r.freeLetters];

test('되돌리기는 늘 방금 보던 값으로 간다. 장부에 남은 옛 값과 우연히 같은 값을 저장해도 그렇다', async t => {
  for (const [first, last] of [[{ leadHours: 12, freeLetters: 8 }, { leadHours: 48, freeLetters: 10 }], [{ leadHours: 24, freeLetters: 5 }, { leadHours: null, freeLetters: 10 }]]) {
    const f = counter(t);
    await f.ok('chatSave', { revision: (await f.rules()).revision, ...first });
    await f.ok('chatSave', { revision: (await f.rules()).revision, ...last });
    f.state.hours = { ...MINE, leadHours: 4 };
    let r = await f.rules();
    assert.deepEqual(rule(r), [4, 10], '가게 업무에서 고친 준비시간이 보인다');
    r = await f.ok('chatSave', { revision: r.revision, ...last });
    assert.deepEqual([...rule(r), r.canUndo, f.state.hours.leadHours], [last.leadHours, 10, true, last.leadHours ?? 0]);
    r = await f.ok('chatUndo', { revision: r.revision });
    assert.deepEqual([...rule(r), f.state.hours.leadHours], [4, 10, 4], JSON.stringify(first));
  }
});

test('준비시간을 고치지 않은 저장은 영업시간 파일을 건드리지 않고, 고친 저장도 그사이 바뀐 준비시간을 덮지 않는다', async t => {
  const f = await desk(t, { ...MINE, leadHours: null }, { leadHours: 4, freeLetters: 10 }), open = f.win();
  await f.write({ leadHours: 7 });
  await open.change('chatSave', { revision: open.snapshot().revision, leadHours: 4, freeLetters: 12 }, () => true);
  assert.deepEqual([(await f.store.snapshot()).leadHours, f.raw.snapshot().freeLetters], [7, 12], '무료 글자만 고쳤다');
  const late = f.win(await f.store.snapshot());
  await f.write({ leadHours: 9 });
  await assert.rejects(late.change('chatSave', { revision: late.snapshot().revision, leadHours: 5, freeLetters: 3 }, () => true), { code: 'STALE' });
  assert.deepEqual([(await f.store.snapshot()).leadHours, f.raw.snapshot().freeLetters], [9, 12], '늦은 저장은 어느 쪽에도 남지 않는다');
});

test('적을 차례에 영업시간 파일을 다시 읽지 못하면 옛 값으로 덮지 않는다', async t => {
  const f = await desk(t, { ...MINE, holidays: [], leadHours: 4 }, { leadHours: 4, freeLetters: 10 }), open = f.win();
  await f.write({ holidays: ['2026-12-25'] });
  f.state.blind = true;
  assert.deepEqual(await f.store.snapshot(), { unavailable: true });
  await assert.rejects(open.change('chatSave', { revision: open.snapshot().revision, leadHours: 6, freeLetters: 10 }, () => true));
  f.state.blind = false;
  const now = await f.store.snapshot();
  assert.deepEqual([now.holidays, now.leadHours, f.raw.snapshot().leadHours], [['2026-12-25'], 4, 4], '그사이 더한 휴무일이 남아 있다');
});

test('파일에 적는 사이 회원이 바뀌면 견적 비서의 기준도 저장 전 그대로다', async t => {
  const f = await desk(t, { ...MINE, leadHours: 4 }, { leadHours: 4, freeLetters: 10 }), before = f.raw.snapshot();
  const open = f.win(f.seen, (...a) => { const work = f.store.save(...a); f.state.live = false; return work; });
  await assert.rejects(open.change('chatSave', { revision: open.snapshot().revision, leadHours: 6, freeLetters: 12 }, () => f.state.live), { code: 'AUTH_CHANGED' });
  f.state.live = true;
  assert.deepEqual(f.raw.snapshot(), before, '무료 글자만 새 값으로 남지 않는다');
  assert.equal((await f.store.snapshot()).leadHours, 4);
});

test('다른 창이 장부를 읽는 중이라 확정하지 못하면, 먼저 적은 영업시간도 저장 전으로 돌아간다', async t => {
  const f = await desk(t, { ...MINE, leadHours: 4 }, { leadHours: 4, freeLetters: 10 }), before = f.raw.snapshot(), ask = { leadHours: 6, freeLetters: 12 };
  const { DatabaseSync } = require('node:sqlite'), other = new DatabaseSync(f.file(), { readOnly: true });
  let busy = false;
  const open = f.win(f.seen, async (...a) => { const saved = await f.store.save(...a); if (!busy) { busy = true; other.exec('BEGIN'); other.prepare('SELECT * FROM studio').all(); } return saved; });
  await assert.rejects(open.change('chatSave', { revision: open.snapshot().revision, ...ask }, () => true));
  other.exec('COMMIT');
  other.close();
  assert.ok(busy, '영업시간 파일에는 먼저 적혔다');
  assert.deepEqual([f.raw.snapshot(), (await f.store.snapshot()).leadHours], [before, 4], '한쪽만 새 값으로 남지 않는다');
  const again = await f.win().change('chatSave', { revision: f.win().snapshot().revision, ...ask }, () => true);
  assert.deepEqual([...rule(again), (await f.store.snapshot()).leadHours], [6, 12, 6], '다시 누르면 두 곳에 함께 남는다');
});

test('시간표를 저장하지 못했으면 견적 비서의 장부에도 적지 않는다', async t => {
  const slots = { open: '11:00', close: '20:00', limit: 4, closed: [2], holidays: [] }, read = f => f.raw.book({ op: 'read' }, () => true);
  // 영업시간을 저장한 적이 없는 가게: 파일에 적지 못하면 견적 비서에만 남는 일이 없다
  const fresh = await desk(t, null), first = await read(fresh);
  await assert.rejects(fresh.win(null, async () => { throw Object.assign(Error('STORAGE'), { code: 'STORAGE' }); }).book({ op: 'setHours', revision: first.revision, hours: slots }, () => true), { code: 'STORAGE' });
  assert.deepEqual([(await read(fresh)).revision, (await read(fresh)).planning.hours], [first.revision, null]);
  // 저장해 둔 가게: 낡은 값으로 누른 저장은 파일도 장부도 바꾸지 않는다
  const f = await desk(t, { ...MINE, holidays: [], leadHours: 4 }), old = f.win(), view = await old.book({ op: 'read' }, () => true);
  await old.book({ op: 'setHours', revision: view.revision, hours: slots }, () => true);
  const now = await f.store.snapshot(), kept = await read(f), late = f.win(now), seen = await late.book({ op: 'read' }, () => true);
  assert.deepEqual([now.open, kept.planning.hours], ['11:00', slots]);
  await f.write({ ...now, holidays: ['2026-12-25'] });
  await assert.rejects(late.book({ op: 'setHours', revision: seen.revision, hours: { ...slots, open: '08:00' } }, () => true), { code: 'STALE' });
  assert.deepEqual([(await read(f)).revision, (await read(f)).planning.hours, (await f.store.snapshot()).open], [kept.revision, slots, '11:00']);
  // 장부가 먼저 바뀐 낡은 창도 파일을 건드리지 않는다
  const last = f.win(await f.store.snapshot()), stale = (await last.book({ op: 'read' }, () => true)).revision;
  await f.raw.book({ op: 'setHours', revision: kept.revision, hours: { ...slots, limit: 5 } }, () => true);
  await assert.rejects(last.book({ op: 'setHours', revision: stale, hours: { ...slots, open: '07:00' } }, () => true), { code: 'STALE' });
  assert.equal((await f.store.snapshot()).open, '11:00');
  await assert.rejects(last.book({ op: 'setHours', revision: stale, hours: slots, more: 1 }, () => true), { code: 'VALUE' });
  // 지난 휴무일은 걷고 적는다. 두 곳에 같은 값이 남는다
  const again = f.win(await f.store.snapshot()), at = await again.book({ op: 'read' }, () => true), shown = await again.book({ op: 'setHours', revision: at.revision, hours: { ...slots, holidays: ['2020-01-01', '2099-01-01'] } }, () => true);
  assert.deepEqual([shown.planning.hours.holidays, (await read(f)).planning.hours.holidays, (await f.store.snapshot()).holidays], [['2099-01-01'], ['2099-01-01'], ['2099-01-01']]);
});

test('저장한 영업시간이 있으면 업무 폴더 표의 옛 영업시간을 손님께 알리지 않는다. 저장한 것을 읽지 못했을 때도 그렇다', async () => {
  const table = [['영업시간', '09:00~18:00'], ['휴무일', '일요일'], ['주차', '건물 지하 1시간 무료']].map(([name, text]) => ({ 출처: '기준', 항목: name, 내용: text, 확인일: '2026-12-20' }));
  const ask = ['몇 시에 문 여나요?', '쉬는 날이 언제인가요?', '주차 가능한가요?', '주차장이 있나요?'].map((text, i) => ({ 문의번호: `${i}`, 고객: `손님 ${i}`, 날짜: '2026-12-20', 방향: '수신', 내용: text, 동의: '예', 건번호: `${i}` }));
  const draft = async plan => (await build({ tables: { 문의: ask, 가게정보: table }, canon: plan, today: TODAY, nowHHmm: '09:00', sites: [], files: [], state: {} })).map(c => c.draft || '').join('\n');
  assert.match(await draft({}), /영업시간\s+09:00~18:00/, '저장한 것이 없으면 표를 쓴다');
  const saved = await draft(H.withHours({}, MINE));
  assert.match(saved, /영업시간\s+10:00~19:00/);
  assert.match(saved, /지하 1시간 무료/);
  assert.doesNotMatch(saved, /09:00|일요일/);
  const lost = await draft(H.withHours({}, { unavailable: true }));
  assert.match(lost, /지하 1시간 무료/);
  assert.doesNotMatch(lost, /09:00|일요일|10:00/, '읽지 못했으면 옛 값으로 답하지 않는다');
});

/* 가게 규칙은 사장님이 정한 것이라, 이미 약속한 때면 알고도 그대로 받을 수 있다(2026-12-25). 넘긴 것은 그 날과 시각에만 통한다 */
const KNOWN = { identity: { industry: '케이크 공방' }, essence: { products: '딸기 케이크', pricing: '딸기 케이크 1호 42,000원;영업시간: 09:00~18:00;휴무일: 월요일;최소 준비시간: 48시간;하루 제작 한도: 3개' } };
const known = (t, name) => {
  const s = shop(name, {}, KNOWN), base = { item: '딸기 케이크 1호', price: 42000, count: 1, date: '2026-12-23', time: '14:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력' };
  t.after(s.done);
  const all = async () => (await s.studio('open')).model.orders;
  return { s, all, see: async v => { const { reason, agree } = (await s.studio('preview', { ...base, ...v })).response; return [reason, agree]; }, of: async id => (await all()).find(o => o.id === id),
    make: async v => { const before = new Set((await all()).map(o => o.id)), { model } = await s.studio('issue', { ...base, ...v, approved: true, checkedDifference: '' }); return model.orders.find(o => !before.has(o.id) || o.id === v?.id); },
    accept: async (o, v = {}) => (await s.studio('accept', { id: o.id, version: o.version, manual: true, approved: true, ...v })).response };
};
const LEAD = '준비시간이 부족합니다. 가게의 준비시간은 48시간인데 29시간 남았습니다.', EVERY = ['lead', 'closed', 'hours', 'slots', 'limit'];

test('받을 수 없는 까닭은 모두 한 번에 말하고, 사장님이 알고 넘기신 것만 지나간다. 지난 시각은 넘기지 못한다', async t => {
  const { s, see } = known(t, 'agree-see');
  assert.deepEqual(await see({}), [LEAD, ['lead']]);
  assert.deepEqual(await see({ agreed: ['lead'] }), ['', []]);
  assert.deepEqual(await see({ date: '2026-12-28', time: '08:00' }), ['휴무일입니다. 영업시간을 벗어납니다.', ['closed', 'hours']]);
  assert.deepEqual(await see({ date: '2026-12-28', time: '08:00', agreed: ['closed'] }), ['영업시간을 벗어납니다.', ['hours']]);
  assert.deepEqual(await see({ time: '08:00', count: 4 }), ['4개는 하루 제작 한도 3개를 넘습니다. 나누어 받을 수 있는지 손님께 여쭤 보세요. 준비시간이 부족합니다. 가게의 준비시간은 48시간인데 23시간 남았습니다. 영업시간을 벗어납니다.', ['limit', 'lead', 'hours']]);
  for (const agreed of ['lead', null, {}, [null, 'all', 1]]) assert.deepEqual(await see({ agreed }), [LEAD, ['lead']], JSON.stringify(agreed));
  for (const [date, time] of [['2026-12-21', '14:00'], ['2026-12-22', '09:00']]) assert.deepEqual(await see({ date, time, agreed: EVERY }), ['이미 지난 시각입니다.', []], `${date} ${time}`);
  // 이 주문의 준비시간을 더 길게 적었으면 그 시간으로 말한다
  assert.deepEqual(await see({ date: '2026-12-24', time: '10:30', leadMinutes: 3000 }), ['준비시간이 부족합니다. 이 주문의 준비시간은 50시간인데 49시간 30분 남았습니다.', ['lead']]);
  assert.equal((await s.studio('open')).model.orders.length, 0, '물어보기만 해서는 적지 않는다');
});

test('준비시간이 모자란 것을 알고 만든 견적은 보내고 확정할 때까지 같은 까닭으로 막지 않는다', async t => {
  const { s, all, see, make, accept, of } = known(t, 'agree-make');
  await assert.rejects(make({}), /준비시간이 부족합니다/);
  const o = await make({ agreed: EVERY });
  assert.deepEqual([o.agreed, o.expires], [{ at: '2026-12-23 14:00', of: ['lead'] }, new Date(2026, 11, 23, 14).getTime()], '실제로 걸린 것만 남기고, 건넬 때까지 답을 받는다');
  assert.match((await s.studio('link', { id: o.id, version: o.version })).response.link, /^https:/);
  s.to(22, 20);
  await accept(o);
  assert.equal((await of(o.id)).confirmed, true);
  // 확정한 약속은 그 날과 시각 그대로면 다시 묻지 않는다. 다른 때로 옮기거나 한도를 넘게 늘리면 다시 묻는다
  const now = { id: o.id, version: o.version };
  assert.deepEqual(await see({ ...now, terms: '초 두 개' }), ['', []]);
  assert.deepEqual((await see({ ...now, time: '15:00' }))[1], ['lead']);
  assert.deepEqual((await see({ ...now, count: 4 }))[1], ['limit']);
  // 걸리는 것이 없는 견적에는 넘긴 표시를 남기지 않는다. 나중에 생긴 까닭을 말없이 넘기지 않는다
  const free = await make({ date: '2026-12-26', agreed: EVERY });
  assert.equal(Object.hasOwn(free, 'agreed'), false);
  assert.equal((await all()).length, 2);
});

test('견적을 보낸 사이에 그날이 찼으면 확정하지 않고 되묻고, 그래도 받기로 하시면 확정한다. 되돌리면 앞 모습 그대로다', async t => {
  const { s, make, accept, of } = known(t, 'agree-full'), day = { date: '2026-12-26', count: 2 };
  const a = await make(day), b = await make({ ...day, time: '15:00' });
  await accept(a);
  const before = JSON.stringify(await of(b.id));
  await assert.rejects(accept(b), /같은 날 2개가 잡혀 있습니다/, '되물을 줄 모르는 화면에는 앞처럼 막는다');
  const { ask } = await accept(b, { agreed: [] });
  assert.deepEqual([ask.agree, /^같은 날 2개가 잡혀 있습니다\. 하루 3개 한도를 넘습니다\.$/.test(ask.reason), JSON.stringify(await of(b.id))], [['limit'], true, before], '되묻기만 하고 적지 않는다');
  await accept(b, { agreed: ask.agree });
  const done = await of(b.id);
  assert.deepEqual([done.confirmed, done.agreed], [true, { at: '2026-12-26 15:00', of: ['limit'], load: { day: 2 } }], '넘은 한도에 이미 잡혀 있던 수를 함께 적는다');
  const { model } = await s.studio('open');
  await s.daily('ledger', { op: 'undo', token: model.daily.ledger.undo.token, approved: true });
  assert.equal(JSON.stringify(await of(b.id)), before);
});

test('한도를 알고 넘긴 견적도 보낸 사이에 그날이 더 차면 확정하기 전에 다시 묻는다. 확정한 뒤에 다른 조건만 바꿀 때는 묻지 않는다', async t => {
  const { make, accept, of, see } = known(t, 'agree-more'), day = { date: '2026-12-26' };
  const big = await make({ ...day, count: 4, agreed: ['limit'] }), small = await make({ ...day, time: '16:00', count: 3 });
  assert.deepEqual(big.agreed, { at: '2026-12-26 14:00', of: ['limit'], load: { day: 0 } });
  await accept(small);
  const { ask } = await accept(big, { agreed: [] });
  assert.deepEqual(ask, { reason: '4개는 하루 제작 한도 3개를 넘습니다. 같은 날 이미 3개가 잡혀 있습니다. 나누어 받을 수 있는지 손님께 여쭤 보세요.', agree: ['limit'] });
  assert.equal((await of(big.id)).confirmed, undefined);
  await accept(big, { agreed: ask.agree });
  assert.deepEqual((await of(big.id)).agreed.load, { day: 3 });
  const other = await make({ ...day, time: '10:00', agreed: ['limit'] });
  await accept(other);
  assert.deepEqual(await see({ ...day, id: big.id, version: big.version, count: 4, terms: '초 두 개' }), ['', []], '이미 잡아 둔 자리다');
  // 그사이 더 차지 않았으면 만들 때 한 번 여쭌 것으로 끝난다
  const late = await make({ date: '2026-12-29', count: 5, agreed: ['limit'] });
  assert.equal((await accept(late, { agreed: [] })).ask, undefined);
});

test('넘기기로 한 한도 말고 다른 한도까지 넘게 됐으면 다시 묻는다: 보낸 뒤에 하루 한도를 낮추셨을 때', () => {
  const { availability } = require('../src/solio-studio-orders.cjs'), date = '2026-12-26', time = '14:00', order = { id: 'q', item: '쿠키', count: 1, date, time };
  const booked = ['09:00', '10:30', time].map((x, i) => ({ ...order, id: `b${i}`, time: x, confirmed: true }));
  const see = (day, agreed, hour = 1) => availability({ today: '2026-12-22', nowHHmm: '09:00', canon: { products: '쿠키', pricing: `쿠키 3,000원${hour ? `;시간당 제작 한도: ${hour}개` : ''}${day ? `;하루 제작 한도: ${day}개` : ''}` }, state: {}, tables: {}, facts: new Map() }, booked, agreed ? { ...order, agreed } : order);
  const first = see(5), agreed = { at: `${date} ${time}`, of: ['limit'], load: first.room };
  assert.deepEqual([first.kinds, first.room], [['limit'], { hour: 1 }], '넘은 한도의 수만 낸다');
  for (const day of [5, 4, 0]) assert.deepEqual(see(day, agreed).kinds, [], `하루 ${day}개`);
  const { kinds, reason } = see(3, agreed);
  assert.deepEqual([kinds, reason], [['limit'], '같은 시간에 1개가 잡혀 있습니다. 시간당 1개 한도를 넘습니다. 같은 날 3개가 잡혀 있습니다. 하루 3개 한도를 넘습니다.']);
  assert.deepEqual(see(3, agreed, 0).kinds, ['limit'], '시간당 한도를 푸셨어도 하루 한도는 처음 넘는 것이다');
  assert.deepEqual(see(3, { ...agreed, load: { hour: 1, day: 3 } }).kinds, []);
  assert.deepEqual(see(3, { ...agreed, load: undefined }).kinds, [], '방금 누르셨거나 이미 확정한 자리다');
});

test('시간당 한도와 하루 한도를 함께 넘으면 둘 다 말한다', () => {
  const { availability } = require('../src/solio-studio-orders.cjs'), pricing = '쿠키 3,000원;시간당 제작 한도: 2개;하루 제작 한도: 3개';
  const ctx = { today: '2026-12-22', nowHHmm: '09:00', canon: { products: '쿠키', pricing }, state: {}, tables: {}, facts: new Map() }, order = { date: '2026-12-24', time: '14:00', item: '쿠키', count: 1 };
  const go = (count, ...booked) => { const { reason, kinds, split } = availability(ctx, booked.map(([n, time], i) => ({ ...order, id: `b${i}`, confirmed: true, count: n, time })), { ...order, count }); return [reason, kinds, split]; };
  const ask = '나누어 받을 수 있는지 손님께 여쭤 보세요.', two = '한 시간에 2개, 하루에 3개까지 준비할 수 있습니다. 나누어 받으실 수 있을까요?', one = '한 시간에 2개까지 준비할 수 있습니다. 나누어 받으실 수 있을까요?';
  assert.deepEqual(go(2), ['', [], undefined]);
  assert.deepEqual(go(4), [`4개는 시간당 제작 한도 2개와 하루 제작 한도 3개를 넘습니다. ${ask}`, ['limit'], two]);
  assert.deepEqual(go(3), [`3개는 시간당 제작 한도 2개를 넘습니다. ${ask}`, ['limit'], one]);
  assert.deepEqual(go(3, [1, '14:30']), [`3개는 시간당 제작 한도 2개를 넘습니다. 같은 날 1개가 잡혀 있습니다. 하루 3개 한도를 넘습니다. ${ask}`, ['limit'], one]);
  assert.deepEqual(go(2, [2, '13:30']), ['같은 시간에 2개가 잡혀 있습니다. 시간당 2개 한도를 넘습니다. 같은 날 2개가 잡혀 있습니다. 하루 3개 한도를 넘습니다.', ['limit'], undefined]);
  assert.deepEqual(go(2, [2, '10:00']), ['같은 날 2개가 잡혀 있습니다. 하루 3개 한도를 넘습니다.', ['limit'], undefined]);
  // 앞뒤로 걸치는 한 시간 가운데 가장 붐비는 때로 센다
  assert.deepEqual(go(1, [1, '13:05'], [1, '14:10']), ['', [], undefined]);
  assert.deepEqual(go(1, [1, '13:40'], [1, '14:30']), ['같은 시간에 2개가 잡혀 있습니다. 시간당 2개 한도를 넘습니다.', ['limit'], undefined]);
});

test('준비시간이 모자란 것을 알고 만든 견적은 그사이 가게의 준비시간이 더 늘어도 확인 주소를 다시 만들 수 있다', async t => {
  const { s, make } = known(t, 'agree-link'), o = await make({ agreed: ['lead'] }), free = await make({ date: '2026-12-26' }), link = async ({ id, version }) => (await s.studio('link', { id, version })).response.link;
  await s.studio('hours', { ...MINE, leadHours: 72, approved: true });
  assert.match(await link(o), /^https:/);
  await assert.rejects(link(free), /준비시간이 늘었습니다/, '알고 넘긴 것이 아니면 전처럼 새 견적으로 다시 확인한다');
});
