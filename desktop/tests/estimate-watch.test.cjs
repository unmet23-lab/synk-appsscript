'use strict';
// 메일 문의 먼저 읽어 두기. 메일함을 잇는 자리에서 켜지고, 솔리오를 켤 때와 켜 둔 동안 이은 메일함을 읽는다.
// 앞의 다섯은 앱이 쓰는 본체 그대로에 가짜 메일 서버를 붙여 보고(fixtures/reply-pc.cjs), 뒤의 셋은 메일함이 둘인 때를 지어낸 메일 서비스로 본다.
const { test } = require('node:test'), assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { pc, until, wait, MINUTE, SEOYEON, JIWOO } = require('./fixtures/reply-pc.cjs');
const { createEstimateWindow } = require('../src/estimate-window.cjs');
const { deviceStore, signature, mailSignature } = require('../src/estimate-device.cjs');
const { tally, news, copy } = require('../src/estimate-order-events.cjs');
const ui = require('../src/solio-customer-copy.json');

const watchCard = d => d.cards.find(c => c.id === 'order-watch');
const picks = c => (c?.choices || []).map(x => x.label);
const FIVE = 5 * MINUTE;

test('메일함을 이으면서 켜 두면 첫 확인이 끝나기 전에 꺼도, 다음에 켤 때 이어서 읽어 답장이 서 있다', async t => {
  const { launch, mail } = pc(t);
  mail.arrive(SEOYEON);
  const app = launch();
  assert.deepEqual(picks(watchCard(await app.today())), ['켜 두기'], '메일함을 잇기 전에도 가게 업무에서 켤 수 있다');
  assert.equal((await app.estimate.open()).ok, true);
  const linked = await app.connect({ watch: true });
  assert.equal(linked.ok, true, linked.message);
  assert.deepEqual(linked.data.watch, { on: true, can: true });
  app.closeWindow(); app.kill();
  const next = launch();
  await next.morning();
  const day = await next.today();
  assert.equal(day.mail.on, true);
  assert.deepEqual(picks(watchCard(day)), ['끄기']);
  assert.match((await next.of('김서연')).text, /딸기 케이크/);
  assert.equal(next.windowOpen(), false, '창은 열지 않는다');
  assert.deepEqual(next.state.notes, [], '처음 이을 때 있던 문의를 새 문의라고 알리지 않는다');
});

test('어느 업종이든 켜지고, 켠 뒤에 가게 정보를 고쳐도 이어서 읽는다', async t => {
  const shop = { identity: { brandName: '모루 영상', industry: '영상 편집' }, essence: { products: '유튜브 영상 편집', pricing: '유튜브 영상 편집 10분 150,000원' } };
  const { agree, launch, mail } = pc(t, { shop });
  await agree();
  shop.essence.pricing = '유튜브 영상 편집 10분 170,000원';
  mail.arrive({ ...JIWOO, subject: '편집 문의', text: '안녕하세요. 유튜브 영상 편집 가격이 어떻게 되나요?' });
  const app = launch();
  await app.morning();
  assert.equal((await app.today()).mail.on, true);
  assert.match((await app.of('박지우')).text, /170,000원/);
});

test('꺼 두었으면 켤 때 읽지 않는다. 「켜 두기」를 누르면 창 없이 켜지고, 이은 메일함이 없으면 잇는 화면이 열린다', async t => {
  const { launch, connected, mail } = pc(t), app = launch();
  let r = await app.choose('order-watch', 'on');
  assert.deepEqual([r.ok, r.data.message, r.data.mail.on, app.windowOpen()], [true, ui.link, false, true]);
  app.kill();
  const off = await connected([SEOYEON], false);
  assert.equal((await off.today()).mail.on, false, '잇는 화면에서 칸을 끄셨다');
  off.closeWindow(); off.kill();
  const seen = mail.imap.connections, next = launch();
  await next.today(); await wait(60);
  assert.equal(mail.imap.connections, seen);
  r = await next.choose('order-watch', 'on');
  assert.deepEqual([r.ok, r.data.message, r.data.mail.on, next.windowOpen()], [true, ui.on, true, false]);
  await next.read();
  await next.of('김서연');
  r = await next.choose('order-watch', 'stop');
  assert.deepEqual([r.data.message, r.data.mail.on], [copy.stopped, false]);
  next.kill();
  const last = launch(), at = mail.imap.connections;
  await last.today(); await wait(60);
  assert.equal(mail.imap.connections, at, '끄신 뒤로는 켜도 읽지 않는다');
});

test('비밀번호가 바뀐 메일함은 두 번 확인한 뒤 다시 잇기 카드로 알리고, 거듭 로그인하지 않는다. 다시 이으면 바로 이어진다', async t => {
  const { agree, launch, mail, clock } = pc(t);
  await agree();
  const right = mail.model.password;
  mail.model.password = '바뀐비밀번호';
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const app = launch(), before = mail.imap.connections, lost = async () => (await app.today()).cards.find(c => c.id === 'order-mail-lost');
  const health = async () => (await app.estimate.opsSnapshot()).data.watch.health?.failures;
  // 5분이 지날 때까지, 그리고 그 확인이 끝날 때까지
  const pass = async (n, what) => { t.mock.timers.tick(FIVE); await until(async () => { t.mock.timers.tick(400); return (await health()) >= n; }, what); };
  await app.today();
  await until(async () => { t.mock.timers.tick(400); return (await health()) === 1; }, '첫 실패를 세지 못한다');
  assert.equal(await lost(), undefined, '한 번 거절된 것으로는 말하지 않는다');
  await pass(2, '두 번째 실패를 세지 못한다');
  assert.equal(mail.imap.connections, before + 2);
  const card = await lost();
  assert.match(card.detail, /solio\.sample@naver\.com/);
  assert.deepEqual(app.state.notes, [copy.lostAlert]);
  assert.doesNotMatch(app.state.notes[0], /@/);
  for (let i = 0; i < 3; i++) { t.mock.timers.tick(FIVE); await wait(40); t.mock.timers.tick(400); await wait(20); }
  assert.equal(mail.imap.connections, before + 2, '한 시간 안에는 스스로 다시 로그인하지 않는다');
  assert.ok(await lost());
  clock.at += 61 * MINUTE;
  t.mock.timers.tick(FIVE);
  await until(() => mail.imap.connections === before + 3, '한 시간 뒤에는 다시 본다');
  mail.model.password = right;
  assert.equal((await app.estimate.open()).ok, true);
  const again = await app.connect({ watch: true });
  assert.equal(again.ok, true, again.message);
  await until(async () => (await app.estimate.opsSnapshot())?.data.boxes[0].phase === 'complete', '다시 이은 메일함을 읽지 않는다');
  assert.equal(await lost(), undefined);
  assert.equal((await app.today()).mail.on, true);
});

test('비밀번호가 두 번 거절된 메일함에는 솔리오를 여러 번 다시 켜도 한 시간 안에는 로그인하지 않는다. 직접 누르시면 바로 다시 본다', async t => {
  const { agree, launch, mail, clock } = pc(t);
  await agree();
  mail.model.password = '바뀐비밀번호';
  const start = mail.imap.connections, turn = async () => { const app = launch(); await app.today(); return app; };
  // 앞에 거절된 표시가 남아 있으므로, 새로 들어간 훑기가 끝난 것까지 본다
  const refused = async (app, n) => until(async () => { const box = mail.imap.connections === n && (await app.estimate.opsSnapshot())?.data.boxes?.[0]; return box && box.phase === 'partial' && box.problem === 'MAIL_AUTH'; }, '거절된 것을 알지 못한다');
  for (const n of [1, 2]) { const app = await turn(); await refused(app, start + n); app.kill(); }
  for (let i = 0; i < 3; i++) {
    const app = await turn();
    await wait(60);
    assert.equal(mail.imap.connections, start + 2, '다시 켰다고 또 로그인하지 않는다');
    assert.ok((await app.today()).cards.some(c => c.id === 'order-mail-lost'), '다시 이어 달라는 카드는 켜자마자 서 있다');
    app.kill();
  }
  const app = await turn();
  assert.equal((await app.estimate.open()).ok, true);
  await app.inWindow('scan', {});
  await refused(app, start + 3);
  app.closeWindow(); app.kill();
  clock.at += 61 * MINUTE;
  await refused(await turn(), start + 4);
});

test('다시 잇다가 비밀번호를 틀려도 켜 둔 것은 그대로고, 마지막 메일함을 풀면 조용히 꺼진다', async t => {
  const { connected } = pc(t), app = await connected([], true);
  const wrong = await app.connect({ password: 'wrong', watch: true });
  assert.equal(wrong.ok, false);
  assert.equal((await app.today()).mail.on, true);
  const [box] = (await app.estimate.opsSnapshot()).data.boxes;
  const cut = await app.inWindow('disconnect', { id: box.id, confirm: true });
  assert.deepEqual([cut.ok, cut.data.boxes.length, cut.data.watch.on], [true, 0, false]);
  const day = await app.today();
  assert.equal(day.mail.on, false);
  assert.deepEqual(app.state.notes, [], '직접 푸신 것을 달라졌다고 알리지 않는다');
  assert.ok(!day.notices.includes(copy.deniedResume));
});

/* 메일함이 둘인 때. 메일 서비스만 지어냈고 창과 동의, 알림은 앱 그대로다 */
const owner = 'test-synthetic', shop = { industry: '케이크 공방', products: '딸기 케이크', pricing: '딸기 케이크 1호 45,000원' };
const safe = { isEncryptionAvailable: () => true, encryptString: v => Buffer.from(v).reverse(), decryptString: v => Buffer.from(v).reverse().toString() };
const boxOf = id => ({ id, label: id + '@example.org', provider: 'naver', phase: 'complete', settled: true, completedAt: Date.now() });
const asked = (id, boxId, at = Date.now()) => ({ id, boxId, status: 'reply', evidenceId: id + '-1', lastAt: at, subject: '문의' });
function two(t) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-two-')), local = process.env.LOCALAPPDATA, none = () => {};
  process.env.LOCALAPPDATA = userData;
  t.after(() => { app.close(); if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; fs.rmSync(userData, { recursive: true, force: true }); });
  const boxes = [boxOf('one'), boxOf('two')], state = { rows: [], slow: null, fresh: 0 }, notes = [], handlers = new Map();
  let panel, changed = none;
  class BrowserWindow extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler: none, getURL: () => '', send: none });
    async loadURL(url) { panel = this; this.webContents.mainFrame = { url }; }
    show() {} focus() {} isDestroyed() { return false; } destroy() { this.emit('closed'); }
  }
  const snapshot = () => ({ ok: true, data: { threads: state.rows, boxes: boxes.map(b => ({ ...b })) } });
  const app = createEstimateWindow({ BrowserWindow, ipcMain: { handle: (k, f) => handlers.set(k, f) }, session: { fromPartition: () => ({ setPermissionRequestHandler: none, setPermissionCheckHandler: none, webRequest: { onBeforeRequest: none } }) },
    userData, getBinding: () => ({ owner, generation: 1 }), getParent: none, readPlan: async () => ({ ok: true, canon: { identity: shop } }), safeStorage: safe, deviceEnabled: true, notify: n => { notes.push(n.body); }, onMail: () => { state.fresh++; },
    serviceFactory: args => { changed = args.onChange; return { opened: none, close: none, snapshot, action: async (name, input) => {
      await state.slow;
      if (name === 'disconnect') boxes.splice(boxes.findIndex(b => b.id === input.id), 1); else if (name === 'connect') boxes.push(boxOf('three'));
      return snapshot();
    } }; } });
  return { app, boxes, state, notes, store: deviceStore({ userData, safe, owner }), hear: () => changed(), shut: () => panel.destroy(),
    act: (name, input) => handlers.get('synk:estimate-action')({ sender: panel.webContents, senderFrame: panel.webContents.mainFrame }, name, input) };
}

test('메일함 둘 가운데 하나를 풀면 남은 메일함만 이어서 읽는다. 가게 설정까지 묶인 옛 동의는 풀고 알린다', async t => {
  const f = two(t);
  await f.app.open();
  assert.equal(await f.app.setWatch('on'), ui.on);
  const before = f.store.consent();
  const left = await f.act('disconnect', { id: 'two', confirm: true });
  assert.deepEqual([left.data.boxes.length, left.data.watch.on], [1, true]);
  assert.notEqual(f.store.consent().id, before.id, '남은 메일함으로 새로 적는다');
  assert.deepEqual(f.notes, []);
  const old = two(t);
  old.store.remember({ id: signature(owner, old.boxes, shop, {}), seen: [], since: 1 });
  old.app.sync();
  assert.equal((await old.app.opsSnapshot()).data.watch.enabled, true, '조건이 그대로면 옛 동의도 이어진다');
  await old.app.open();
  assert.equal((await old.act('disconnect', { id: 'two', confirm: true })).data.watch.on, false);
  assert.equal(old.store.consent(), null);
  assert.deepEqual(old.notes, [copy.deniedResume]);
});

test('메일함을 잇거나 푸는 동안 그 창에서 다시 고르시면 끝난 뒤에 마지막에 고르신 것을 따른다. 카드의 「켜 두기」는 받지 않는다', async t => {
  // 카드에서 보신 메일함과 끝난 뒤의 메일함이 다르므로, 카드로는 끄기만 듣고 켜기는 기다려 달라고 한다
  const off = f => f.app.setWatch(false), on = async f => (await f.act('watch', { on: true })).ok, card = async f => (await f.app.setWatch('on')) === copy.setupBusy;
  for (const [name, input, before, press, stays] of [
    ['connect', { watch: true }, false, off, false],
    ['connect', { watch: true }, true, off, false],
    ['disconnect', { id: 'two', confirm: true }, true, off, false],
    ['connect', { watch: false }, true, on, true],
    ['connect', { watch: false }, false, on, true],
    ['connect', { watch: false }, true, card, false],
    ['connect', { watch: false }, false, card, false],
    ['connect', { watch: true }, false, card, true],
  ]) {
    const f = two(t), what = [name, JSON.stringify(input), before].join(' ');
    await f.app.open();
    if (before) assert.equal(await f.app.setWatch('on'), ui.on);
    let go;
    f.state.slow = new Promise(r => { go = r; });
    const doing = f.act(name, input);
    await wait(5);
    assert.ok(await press(f), what);
    go();
    const done = await doing;
    assert.deepEqual([done.ok, done.data.watch.on], [true, stays], what);
    assert.equal(f.store.consent()?.id, stays ? mailSignature(owner, f.boxes, await f.store.config()) : undefined, what + ' 남은 동의');
    assert.deepEqual(f.notes, [], what + ' 직접 고르신 것을 멈췄다고 알리지 않는다');
  }
});

test('누르신 카드가 본 메일함과 지금 이은 메일함이 다르면 켜지 않는다', async t => {
  const f = two(t), key = async () => (await f.app.opsSnapshot()).data.watch.key;
  await f.app.open();
  const seen = await key();
  f.boxes.pop();
  assert.equal(await f.app.setWatch('on', seen), false);
  assert.equal(f.store.consent(), null);
  assert.equal(await f.app.setWatch('on', await key()), ui.on);
  assert.equal(f.store.consent().id, mailSignature(owner, f.boxes, await f.store.config()));
  // 이은 메일함이 없을 때 본 카드로는 그 뒤에 이은 메일함을 켜지 않는다
  const none = two(t);
  none.boxes.length = 0;
  await none.app.open();
  const { scope } = (await none.app.opsSnapshot()).data;
  assert.equal(scope, 'none');
  none.boxes.push(boxOf('one'));
  assert.equal(await none.app.setWatch('on', scope), false);
  assert.equal(none.store.consent(), null);
});

test('연결을 푸는 사이 창을 닫으셔도 남은 메일함은 이어서 읽는다', async t => {
  const f = two(t);
  await f.app.open();
  await f.app.setWatch('on');
  let go;
  f.state.slow = new Promise(r => { go = r; });
  const doing = f.act('disconnect', { id: 'two', confirm: true });
  await wait(5);
  f.shut(); go();
  await doing;
  assert.equal(f.boxes.length, 1);
  assert.equal(f.store.consent()?.id, mailSignature(owner, f.boxes, await f.store.config()));
  assert.deepEqual(f.notes, []);
});

test('메일함이 끊기거나 이어져도, 켠 뒤 첫 확인이 끝나도 「오늘」이 다시 읽는다. 달라진 것이 없으면 알리지 않는다', async t => {
  const f = two(t), seen = async n => { f.hear(); await until(() => f.state.fresh >= n, n + '번째를 알리지 않는다'); await wait(150); assert.equal(f.state.fresh, n); };
  await f.app.open();
  await seen(1);
  f.hear(); await wait(700);
  assert.equal(f.state.fresh, 1);
  Object.assign(f.boxes[0], { phase: 'partial', problem: 'MAIL_AUTH' });
  await seen(2);
  delete f.boxes[0].problem;
  await seen(3);
  // 켜자마자 뒤에서 읽었는데 새 글이 없으면 메일 서비스는 바뀌었다고 알리지 않는다
  const quiet = two(t);
  quiet.store.remember({ id: mailSignature(owner, quiet.boxes, await quiet.store.config()), seen: [], since: 1, mail: true });
  quiet.app.sync();
  await until(() => quiet.state.fresh > 0, '첫 확인이 끝난 것을 알리지 않는다');
});

test('새 메일이 없으면 5분마다의 확인이 지나가도, 보고 계시던 「오늘」에서 누르신 일이 그대로 된다', async t => {
  const s = pc(t), app = await s.connected([SEOYEON], true), last = async () => (await app.estimate.opsSnapshot())?.data.watch?.health?.last;
  await until(async () => await last() >= s.clock.at, '첫 확인이 끝나지 않는다');
  const seen = await app.today();
  s.clock.at += FIVE;
  await app.scan();
  await until(async () => await last() >= s.clock.at, '다음 확인이 끝나지 않는다');
  const r = await app.ops.run({ action: 'month', month: '2026-11', revision: seen.revision });
  assert.equal(r.ok, true, r.message);
});

test('같은 회원의 토큰을 새로 받는 틈에도 견적 비서 창과 켜 둔 확인이 그대로 있고, 회원이 돌아오면 쉰 확인을 바로 잇는다', async t => {
  for (const watch of [true, false]) {
    const s = pc(t), app = await s.connected([SEOYEON], watch);
    let closed = 0;
    app.panel().on('closed', () => { closed++; });
    const back = app.renew();
    // 그 틈에 메일 훑기가 진행을 알리고, 「오늘」이 다시 읽고, 창에서 단추를 누르셨다
    app.estimate.refresh();
    assert.equal(await app.estimate.opsSnapshot(), null);
    assert.equal((await app.inWindow('scan', {})).ok, false, '확인 중에는 받지 않는다');
    s.mail.arrive(JIWOO);
    back();
    if (!watch) await app.scan();
    await until(async () => (await app.replies()).length === 2, '새 문의가 서지 않는다');
    assert.deepEqual([closed, (await app.today()).mail.on], [0, watch]);
    // 창을 닫으시는 때와 겹쳐도 켜 둔 것은 이어진다
    const again = app.renew();
    app.closeWindow();
    again();
    assert.equal((await app.today()).mail.on, watch);
    app.kill();
  }
});

test('앱을 켜자마자 토큰을 새로 받아 먼저 읽어 두기를 다 켜지 못했으면, 회원이 돌아올 때 처음부터 다시 켠다', async t => {
  const s = pc(t);
  await s.agree();
  s.mail.arrive(SEOYEON);
  const app = s.launch();
  app.estimate.sync();
  await new Promise(setImmediate);
  const back = app.renew();
  await wait(150);
  assert.equal((await app.estimate.available()).busy, undefined, '회원이 비어 있는 동안에는 아무것도 하지 않는다');
  back();
  await app.morning();
  assert.equal((await app.replies()).length, 1);
});

test('메일함 하나가 끊겨도 다 읽은 메일함의 새 문의는 알리고, 읽지 못한 메일 한 통 때문에 멈추지 않는다', async t => {
  const f = two(t);
  await f.app.open();
  await f.app.setWatch('on');
  Object.assign(f.boxes[0], { phase: 'partial', settled: true, problem: 'MAIL_NETWORK' });
  f.state.rows = [asked('a', 'one', Date.now() + 1000), asked('b', 'two', Date.now() + 1000)];
  f.hear();
  await until(() => f.notes.length, '새 문의를 알리지 않는다');
  assert.deepEqual(f.notes, ['새 문의가 1건 왔습니다.'], '끊긴 메일함의 앞 자료는 세지 않는다');
  assert.equal((await f.app.opsSnapshot()).data.watch.health.failures, 1);
  // 글을 읽지 못한 메일이 한 통 있어 늘 「일부」로 남는 메일함도 끝까지 읽은 것이다
  delete f.boxes[0].problem;
  Object.assign(f.boxes[0], { completedAt: Date.now() + 5000 }); Object.assign(f.boxes[1], { completedAt: Date.now() + 5000 });
  f.hear();
  await until(() => f.notes.length === 2, '일부로 남은 메일함의 새 문의를 알리지 않는다');
  assert.equal(f.notes[1], '새 문의가 1건 왔습니다.');
  assert.equal((await f.app.opsSnapshot()).data.watch.retrying, false);
});

test('알림은 없는 일을 0건이라고 말하지 않고, 밤새 온 문의를 두 번 말하지 않는다', () => {
  const HOUR = 3600000, now = 10 * HOUR, prior = { id: 'x', since: 0, seen: [], mail: true };
  const first = tally({ threads: [asked('a', 'one', now - 9 * HOUR), asked('b', 'one', now - 60000), { ...asked('c', 'one', now), status: 'review' }] }, prior, now);
  assert.deepEqual(first.event, { n: 2, review: 0, missing: 0 }, '답할 문의인지 모르는 글은 세지 않는다');
  assert.equal(first.next.mail, true, '새 동의의 표시를 잃지 않는다');
  assert.equal(news(first.event), '새 문의가 2건 왔습니다.');
  const later = tally({ threads: [asked('a', 'one', now - 9 * HOUR), asked('b', 'one', now - 60000)] }, first.next, now + HOUR);
  assert.equal(news(later.event), '1시간 넘게 답하지 않은 문의가 1건 있습니다.');
  assert.equal(news({ n: 1, review: 2, missing: 0 }), '새 문의가 1건 왔습니다. 주문을 바꾸거나 취소하겠다는 메일이 2건 있습니다.');
});
