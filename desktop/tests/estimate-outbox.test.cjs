'use strict';
// 「보내기」를 누른 답장이 장부에 적히고, 네이버로 나가고, 끊기거나 꺼져도 두 번 나가지 않는지 본다.
// 가짜 IMAP과 SMTP, 지어낸 주소와 글만 쓴다. 진짜 서버에 접속하지 않는다.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const naver = require('../src/estimate-naver.cjs');
const { deliver } = require('../src/estimate-smtp.cjs');
const { createEstimateService } = require('../src/estimate-service.cjs');
const { openVault } = require('../src/estimate-store.cjs');
const { envelopeOf, wordsOf } = require('../src/estimate-outbox.cjs');
const { fromThread } = require('../src/estimate-gmail.cjs');
const { inbox } = require('../src/solio-order-mail.cjs');
const { ADDRESS, PASSWORD, fakeNaver } = require('./fixtures/fake-mail.cjs');

const owner = 'member-reply-test', DAY = 86400000, MINUTE = 60000;
const safe = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(s, 'utf8'), decryptString: b => Buffer.from(b).toString('utf8') };
const SEOYEON = { from: 'seoyeon@example.com', name: '김서연', subject: '딸기 케이크 주문', text: '12월 26일 오후 4시에 딸기 케이크 1호 하나 주문할 수 있을까요?', id: '<q1@example.com>' };
const PARKING = { from: 'minjun@example.com', name: '이민준', subject: '주차 문의', text: '가게 앞에 주차할 수 있나요?', id: '<q2@example.com>' };

function setup(t, options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-outbox-')), services = [];
  t.after(() => { for (const service of services) service.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const clock = { at: Date.UTC(2026, 11, 24, 0, 0) }, now = () => clock.at;
  const mail = fakeNaver({ now, ...options.server });
  const open = () => {
    const service = createEstimateService({
      root, owner, safe, now, isCurrent: () => true, readConfig: async () => ({}), openExternal: () => assert.fail('바깥을 열지 않는다'),
      naver: { ...naver, verifyNaver: o => naver.verifyNaver({ ...o, connect: mail.imap.connect }), scanNaver: o => naver.scanNaver({ ...o, now, connect: mail.imap.connect }) },
      smtp: o => deliver({ ...o, connect: mail.connectSmtp }), ...options.service,
    });
    services.push(service);
    return service;
  };
  return { root, clock, mail, open, service: open() };
}
const list = async service => { const r = await service.reply('list'); assert.equal(r.ok, true, r.message); return r.data; };
async function settled(service) {
  for (let i = 0; i < 400; i++) {
    const { data } = await service.snapshot();
    if (data.boxes.length && data.boxes.every(b => ['complete', 'partial'].includes(b.phase))) return data;
    await new Promise(r => setTimeout(r, 5));
  }
  assert.fail('훑기가 끝나지 않는다');
}
// 앞의 훑기가 막 끝나는 중이면 새로 시작하지 않으므로, 메일함에 새로 들어갈 때까지 다시 부른다
async function rescan({ service, mail }) {
  for (const from = mail.imap.connections; mail.imap.connections === from; await new Promise(r => setTimeout(r, 5))) await service.action('scan');
  await settled(service);
}
async function connected(t, mails, options) {
  const s = setup(t, options);
  mails.forEach((m, i) => s.mail.arrive(m, s.clock.at - (mails.length - i) * 60000));
  assert.equal((await s.service.action('connect', { provider: 'naver', address: ADDRESS, password: PASSWORD })).ok, true);
  await settled(s.service);
  return s;
}
/* Gmail 대화를 담은 금고 하나. 메일 서버 없이 장부의 셈만 볼 때 쓴다. Gmail은 새 글이 오면 그 대화를 처음부터 다시 읽는다 */
function shelf(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-outbox-')), label = 'shop@example.com', clock = { at: Date.UTC(2026, 11, 24, 1, 0) }, talks = new Map(), gone = [];
  let vault = null, box = '', count = 0;
  const open = () => { vault?.close(); vault = openVault({ root, owner, safe, now: () => clock.at }); };
  t.after(() => { vault.close(); fs.rmSync(root, { recursive: true, force: true }); });
  open();
  const join = () => { box = vault.register({ provider: 'gmail', label, subject: label, credential: {} }); };
  join();
  function read() {
    vault.commit(box, { cursor: { provider: 'gmail', generation: 1 }, complete: true, coverage: {}, records: [...[...talks].map(([id, messages]) => { const value = fromThread({ id: box, label }, { id, messages }); return { id: value.id, value }; }), ...gone.splice(0).map(id => ({ id, value: null }))] });
    return vault.outbox.list().targets;
  }
  /* 메일함에서 그 대화를 지웠다 */
  const remove = talk => { gone.push(fromThread({ id: box, label }, { id: talk, messages: talks.get(talk) }).id); talks.delete(talk); };
  function put(talk, label, headers, text, more) {
    clock.at += MINUTE;
    const id = 'm' + ++count;
    talks.set(talk, [...talks.get(talk) || [], { id, internalDate: String(clock.at), labelIds: [label], payload: { mimeType: 'text/plain', headers: Object.entries({ 'Message-ID': '<' + id + '@example.com>', ...headers }).map(([name, value]) => ({ name, value })), body: { data: Buffer.from(text).toString('base64url'), ...more } } }]);
    return read();
  }
  /* 일 분마다 한 통씩 온다. 넣고 바로 다시 읽어 답할 글을 돌려준다 */
  const mail = (talk, who, text, subject = '케이크', more) => put(talk, 'INBOX', { From: who + '@example.com', To: label, Subject: subject }, text, more);
  /* 우리가 넣은 글 번호의 편지가 보낸메일함에 보인다. 손님의 대화로 묶이지 않은 사본이다 */
  const copy = messageId => put('copy' + count, 'SENT', { From: label, To: 'seoyeon@example.com', Subject: 'Re: 케이크', 'Message-ID': messageId }, '네, 가능합니다.');
  const queue = (target, extra) => vault.outbox.queue({ threadId: target.threadId, evidenceId: target.evidenceId, text: '네, 가능합니다.', first: true, ...extra });
  /* 넘기다가 답이 끊긴 답장. mail은 그 편지의 번호다 */
  function lost(target, extra) { const got = queue(target, extra), { messageId } = vault.outbox.letter(got.token); vault.outbox.begin(got.token); assert.equal(vault.outbox.finish(got.token, { state: 'unknown' }).state, 'unknown'); return { ...got, mail: messageId }; }
  return { clock, open, join, read, mail, copy, remove, queue, lost, talks, get book() { return vault.outbox; }, get vault() { return vault; }, forget: () => vault.forget(box), list: () => vault.outbox.list() };
}
const press = async (service, target, extra) => service.reply('queue', { threadId: target.threadId, evidenceId: target.evidenceId, text: '네, 가능합니다. 감사합니다.', first: true, ...extra });
const decode = data => Buffer.from(data.split('\r\n\r\n').slice(1).join('\r\n\r\n'), 'base64').toString('utf8').replace(/\r\n/g, '\n');
const header = (data, name) => new RegExp('^' + name + ': (.*(?:\r\n .*)*)', 'mi').exec(data)?.[1].replace(/\r\n /g, ' ') || '';

test('답장 받을 곳은 보낸 사람이 한 사람으로 분명할 때만 낸다', () => {
  const m = { from: '김서연 <Seoyeon@Example.com>', senderName: '김서연', messageId: '<a@example.com>', parents: ['<p1@example.com>', '깨진 번호'] };
  assert.deepEqual(envelopeOf(m, ADDRESS), { address: 'seoyeon@example.com', name: '김서연', messageId: '<a@example.com>', parents: ['<p1@example.com>'] });
  // 답장 받을 주소를 따로 적었으면 그 주소이고, 이름은 그 주소의 것만 쓴다
  assert.deepEqual([envelopeOf({ ...m, replyTo: '=?UTF-8?B?7KO866y4?= <order@example.com>' }).name, envelopeOf({ ...m, replyTo: 'Order <order@example.com>', replyName: '주문 담당' })].map(x => x.name ?? x), ['', '주문 담당']);
  assert.equal(envelopeOf({ ...m, replyTo: 'Order <order@example.com>' }).address, 'order@example.com');
  // 메일 번호의 꼴이 아니면 이어 적지 않는다. 엉뚱한 대화에 묶이거나 서비스가 글을 물리친다
  assert.deepEqual((({ messageId, parents }) => [messageId, parents])(envelopeOf({ ...m, messageId: '<abc>', parents: ['<abc>', '<@example.com>', '<p1@example.com>'] })), ['', ['<p1@example.com>']]);
  for (const bad of [{ from: 'a@example.com, b@example.com' }, { from: '' }, { replyTo: 'a@example.com, b@example.com' }, { replyTo: '없는 주소' }, { from: 'no-reply@example.com' }, { from: 'noreply+77@example.com' },
    { from: 'shop.no-reply@example.com' }, { from: 'mailer-daemon@example.com' }, { from: ADDRESS }, { bulk: true }, { automatic: true }, { copied: true }, { outgoing: true }, { possibleSelf: true }, { uncertain: '?' }])
    assert.equal(envelopeOf({ ...m, ...bad }, ADDRESS), null, JSON.stringify(bad));
  assert.equal(envelopeOf({ ...m, parents: Array.from({ length: 30 }, (_, i) => '<p' + i + '@example.com>') }).parents.length, 10);
});

describe('네이버 메일함', { concurrency: 6 }, () => {
test('보내기를 누르면 새로 훑어 보고 네이버로 나가며, 손님 글과 같은 대화로 묶이고, 카드가 다시 서지 않는다', async t => {
  const { service, mail, clock } = await connected(t, [SEOYEON, PARKING]);
  const { targets } = await list(service);
  assert.deepEqual(targets.map(x => [x.to.name, x.to.address, x.from, x.first, x.state]), [['이민준', 'minjun@example.com', ADDRESS, true, ''], ['김서연', 'seoyeon@example.com', ADDRESS, true, '']]);
  const target = targets[1];
  assert.equal((await press(service, target, { first: false })).code, 'FIRST');
  const queued = await press(service, target);
  assert.equal(queued.provider, 'naver');
  assert.equal((await press(service, target)).code, 'ALREADY');
  assert.equal((await list(service)).targets.find(x => x.id === target.id).state, 'queued');
  const connections = mail.imap.connections;
  assert.deepEqual(await service.reply('check', { token: queued.token }), { ok: true });
  assert.ok(mail.imap.connections > connections, '누른 뒤 새로 훑는다');
  assert.equal(mail.smtp.mails.length, 0);
  clock.at += 12000;
  assert.deepEqual(await service.reply('send', { token: queued.token, text: '네, 가능합니다. 감사합니다.\n\nhttps://synk.im/shift/solio/confirm/#x', fromName: '달빛 케이크' }), { ok: true, state: 'sent', code: '' });
  const [sent] = mail.smtp.mails;
  assert.deepEqual([sent.from, sent.to], [ADDRESS, ['seoyeon@example.com']]);
  assert.equal(header(sent.data, 'In-Reply-To'), '<q1@example.com>');
  assert.equal(header(sent.data, 'References'), '<q1@example.com>');
  assert.match(header(sent.data, 'Subject'), /^=\?UTF-8\?B\?/);
  assert.equal(decode(sent.data), '네, 가능합니다. 감사합니다.\n\nhttps://synk.im/shift/solio/confirm/#x');
  assert.deepEqual((await list(service)).targets.map(x => x.to.name), ['이민준']);
  // 보낸메일함에 쌓인 우리 답장을 읽어도 그 문의는 답할 문의로 돌아오지 않는다
  await service.action('scan');
  const data = await settled(service);
  assert.equal(data.threads.find(x => x.subject === SEOYEON.subject).status, 'waiting');
  assert.deepEqual((await list(service)).targets.map(x => [x.to.name, x.first]), [['이민준', false]]);
  // 두 번째부터는 보내는 주소를 다시 묻지 않는다
  assert.equal((await press(service, targets[0], { first: false })).ok, true);
});

test('되돌리면 아무것도 나가지 않고, 다시 누른 뒤에 늦게 닿은 앞의 되돌리기는 듣지 않는다', async t => {
  const { service, mail } = await connected(t, [SEOYEON]);
  const [target] = (await list(service)).targets;
  const first = await press(service, target);
  assert.equal((await service.reply('cancel', { token: first.token })).ok, true);
  const again = (await list(service)).targets[0];
  assert.deepEqual([again.state, again.first], ['', true], '처음 누른 것을 되돌리면 보내도 된다는 확인도 거둔다');
  const second = await press(service, target);
  assert.equal((await service.reply('cancel', { token: first.token })).code, 'CANCELLED');
  assert.equal((await service.reply('send', { token: first.token, text: '앞의 글' })).code, 'CANCELLED');
  assert.equal((await service.reply('send', { token: second.token, text: '뒤의 글' })).state, 'sent');
  assert.equal((await service.reply('cancel', { token: second.token })).code, 'CANCELLED');
  assert.equal(mail.smtp.mails.length, 1);
});

test('고쳐 적은 글과 적어 주신 값은 앱을 다시 켜도 남고, 보내면 지운다. 누른 뒤에 늦게 닿은 것은 받지 않는다', async t => {
  const { service, open, mail } = await connected(t, [SEOYEON, PARKING]), order = async (from = service) => (await list(from)).targets.find(x => x.to.name === '김서연');
  const target = await order(), key = { threadId: target.threadId, evidenceId: target.evidenceId };
  assert.deepEqual([target.mine, target.edited], [{ text: '', price: 0, late: false }, false]);
  assert.deepEqual(await service.reply('draft', { ...key, text: '네, 초도 넣어 드릴게요.' }), { ok: true });
  await service.reply('draft', { ...key, price: 45000 });
  const next = open();
  assert.deepEqual((await order(next)).mine, { text: '네, 초도 넣어 드릴게요.', price: 45000, late: false });
  // 견적 비서 창에는 주지 않는다
  assert.doesNotMatch(JSON.stringify(await next.snapshot()), /초도 넣어/);
  // 빈 글을 남기면 앱이 쓴 글로 돌아가고 값은 그대로다
  await next.reply('draft', { ...key, text: ' ' });
  assert.deepEqual((await order(next)).mine, { text: '', price: 45000, late: false });
  await next.reply('draft', { ...key, text: '적던 글' });
  const pressed = await press(next, target, { text: '고친 글', edited: true });
  assert.equal((await next.reply('draft', { ...key, text: '늦게 닿은 글' })).code, 'ALREADY');
  await next.reply('cancel', { token: pressed.token });
  assert.deepEqual((await order(next)).mine, { text: '고친 글', price: 45000, late: false }, '되돌리면 누른 글을 돌려 놓는다');
  // 못 보내면 고친 글은 적던 글로 돌아온다. 앱을 다시 켜도 남는다
  await next.reply('finish', { token: (await press(next, target, { text: '고친 글', edited: true })).token, state: 'failed', code: 'MAIL_NETWORK' });
  assert.deepEqual((({ text, edited, mine }) => [text, edited, mine.text])(await order(next)), ['', false, '고친 글']);
  await next.reply('draft', { ...key, text: '' });
  assert.deepEqual((await order(next)).mine, { text: '', price: 45000, late: false }, '앱이 쓴 글로 되돌린 것도 남는다');
  await next.reply('send', { token: (await press(next, target)).token, text: '네' });
  assert.deepEqual([(await list(next)).targets.map(x => x.to.name), mail.smtp.mails.length], [['이민준'], 1]);
  assert.equal((await next.reply('draft', { ...key, text: '끝난 문의' })).code, 'ANSWERED');
  assert.equal((await next.reply('draft', { threadId: 'naver:none:1', evidenceId: 'x', text: 'ㄱ' })).code, 'ANSWERED');
});

test('적는 사이 손님이 새 글을 보내면 적던 글을 새 글로 옮기고, 다른 데서 답했으면 거둔다', async t => {
  const { service, mail } = await connected(t, [SEOYEON, PARKING]), [parking, order] = (await list(service)).targets;
  for (const x of [parking, order]) await service.reply('draft', { threadId: x.threadId, evidenceId: x.evidenceId, text: x.to.name + ' 님께 적던 글', price: 30000 });
  mail.arrive({ ...SEOYEON, id: '<q3@example.com>', refs: [SEOYEON.id], subject: 'Re: ' + SEOYEON.subject, text: '아, 초도 다섯 개 넣어 주실 수 있나요?' });
  mail.answer({ to: PARKING.from, id: '<mine@example.com>', refs: [PARKING.id], subject: 'Re: ' + PARKING.subject, text: '네, 가게 뒤에 두 대 자리가 있습니다.' });
  await rescan({ service, mail });
  const [left, ...rest] = (await list(service)).targets;
  // 값은 앞 글의 상품에 적은 것이라 새 글에 쓰지 않는다
  assert.deepEqual([left.mine, rest.length], [{ text: '김서연 님께 적던 글', price: 0, late: true }, 0]);
  // 새 글을 보셨다고 할 때까지는 이어 적어도 그 말이 남는다. 앱을 다시 켜도 알릴 수 있다
  await service.reply('draft', { threadId: left.threadId, evidenceId: left.evidenceId, text: '이어 적은 글', late: true });
  assert.deepEqual((await list(service)).targets[0].mine, { text: '이어 적은 글', price: 0, late: true });
  await service.reply('draft', { threadId: left.threadId, evidenceId: left.evidenceId, text: '새 글을 보고 고친 글' });
  assert.equal((await list(service)).targets[0].mine.late, false);
  assert.equal((await service.action('disconnect', { id: (await service.snapshot()).data.boxes[0].id, confirm: true })).ok, true);
  await service.action('connect', { provider: 'naver', address: ADDRESS, password: PASSWORD }); await settled(service);
  assert.deepEqual((await list(service)).targets.map(x => x.mine.text), [''], '연결을 지우면 적어 둔 글도 지운다');
});

test('원래 메일함을 열 주소를 준다. 누른 답장은 원래 메일이 지워졌어도 그 메일함을 연다', async t => {
  const { service, mail } = await connected(t, [SEOYEON]), [{ id, threadId, evidenceId }] = (await list(service)).targets, naver = { ok: true, home: 'https://mail.naver.com/', web: '' };
  assert.deepEqual(await service.reply('where', { threadId, evidenceId }), naver);
  assert.equal((await service.reply('where', { threadId, evidenceId: 'x' })).code, 'STALE');
  assert.equal((await service.reply('where', { id })).code, 'MISSING', '누른 적이 없는 답장이다');
  await service.reply('begin', { token: (await press(service, { threadId, evidenceId })).token });
  mail.inbox.messages.splice(0);
  await rescan({ service, mail });
  assert.equal((await service.reply('where', { threadId, evidenceId })).code, 'STALE');
  assert.deepEqual(await service.reply('where', { id }), naver);
});

test('누른 뒤 손님이 새 글을 쓰거나 다른 데서 답했으면 보내지 않는다', async t => {
  const { service, mail } = await connected(t, [SEOYEON, PARKING]);
  const [parking, order] = (await list(service)).targets;
  const a = await press(service, order), b = await press(service, parking);
  mail.arrive({ ...SEOYEON, id: '<q3@example.com>', refs: [SEOYEON.id], subject: 'Re: ' + SEOYEON.subject, text: '아, 초도 다섯 개 넣어 주실 수 있나요?' });
  mail.answer({ to: PARKING.from, id: '<mine@example.com>', refs: [PARKING.id], subject: 'Re: ' + PARKING.subject, text: '네, 가게 뒤에 두 대 자리가 있습니다.' });
  assert.equal((await service.reply('check', { token: a.token })).code, 'CHANGED');
  assert.equal((await service.reply('check', { token: b.token })).code, 'ANSWERED');
  // 확인을 건너뛰고 보내려 해도 넘기기 바로 앞에서 멈춘다
  assert.deepEqual(await service.reply('send', { token: a.token, text: '네' }), { ok: true, state: 'failed', code: 'CHANGED' });
  assert.deepEqual(await service.reply('finish', { token: b.token, code: 'ANSWERED' }), { ok: true, state: 'failed', code: 'ANSWERED' });
  assert.equal(mail.smtp.mails.length, 0);
  const left = (await list(service)).targets;
  assert.deepEqual(left.map(x => [x.to.name, x.state]), [['김서연', '']], '새 글이 새 카드로 선다');
});

test('확인을 기다리다 늦었거나 그사이 되돌리셨으면, 돌던 훑기가 끝나도 새로 훑지 않는다', async t => {
  for (const [name, code] of [['늦음', 'MAIL_SLOW'], ['되돌림', 'CANCELLED']]) {
    let go = null, hold = false;
    const { service, mail } = await connected(t, [SEOYEON], { service: { wait: name === '늦음' ? 30 : 60000 } }), { connect } = mail.imap;
    mail.imap.connect = async to => { if (hold) await new Promise(done => { go = done; }); return connect(to); };
    const { token } = await press(service, (await list(service)).targets[0]);
    hold = true;
    // 앞의 훑기가 막 끝나는 중이면 새로 시작하지 않으므로, 메일함에 새로 들어갈 때까지 다시 부른다
    for (let i = 0; !go && i < 400; i++) { await service.action('scan'); await new Promise(r => setTimeout(r, 5)); }
    const check = service.reply('check', { token });
    if (name === '늦음') assert.equal((await check).code, code); else assert.equal((await service.reply('cancel', { token })).ok, true);
    const before = mail.imap.connections;
    hold = false; go();
    assert.equal((await check).code, code, name);
    await settled(service); await new Promise(r => setTimeout(r, 60));
    assert.equal(mail.imap.connections - before, 1, name + ': 돌던 훑기 하나만 끝난다');
  }
});

test('누르기 전에 돌던 훑기는 인정하지 않고, 끝까지 못 읽었으면 보내지 않는다', async t => {
  const { service, mail } = await connected(t, [SEOYEON]);
  const [target] = (await list(service)).targets;
  const { token } = await press(service, target);
  assert.equal((await service.reply('check', { token })).ok, true); // 앞의 훑기가 모두 끝난 자리에서 센다
  const connections = mail.imap.connections;
  void service.action('scan');
  assert.equal((await service.reply('check', { token })).ok, true);
  assert.equal(mail.imap.connections - connections, 2, '돌던 훑기가 끝난 뒤 새로 돈다');
  mail.sent.fail = true;
  assert.equal((await service.reply('check', { token })).ok, false);
  mail.sent.fail = false;
  mail.model.password = '바뀐 비밀번호';
  assert.equal((await service.reply('check', { token })).code, 'MAIL_AUTH');
  const slow = await connected(t, [SEOYEON], { service: { wait: 30 } });
  const queued = await press(slow.service, (await list(slow.service)).targets[0]);
  slow.mail.imap.connect = () => new Promise(() => {});
  assert.equal((await slow.service.reply('check', { token: queued.token })).code, 'MAIL_SLOW');
});

for (const [name, on, state, code] of [
  ['접속이 끊김', { greeting: 'drop' }, 'queued', 'MAIL_NETWORK'],
  ['비밀번호가 바뀜', { auth: '535 5.7.1 no' }, 'failed', 'MAIL_AUTH'],
  ['받는 주소를 거절', { rcpt: '550 5.1.1 no such user' }, 'failed', 'MAIL_RECIPIENT'],
  ['글을 넘긴 뒤 끊김', { content: 'drop' }, 'unknown', ''],
]) test('보내다가 ' + name + ': ' + state, async t => {
  const { service, mail } = await connected(t, [SEOYEON], { server: { on, keepSent: false } });
  const [target] = (await list(service)).targets, { token } = await press(service, target);
  assert.deepEqual(await service.reply('send', { token, text: '네, 가능합니다.' }), { ok: true, state, code });
  const now = (await list(service)).targets[0];
  assert.deepEqual([now.state, now.code, now.text], [state, state === 'queued' ? '' : code, state === 'failed' ? '' : '네, 가능합니다. 감사합니다.'], '나가지 않은 글은 지금 자료로 다시 쓴다');
  if (state === 'queued') { delete on.greeting; assert.equal((await service.reply('send', { token, text: '네' })).state, 'sent'); }
  if (state === 'failed') assert.equal((await press(service, target, { first: false })).ok, true, '다시 누를 수 있다');
  if (state === 'unknown') {
    assert.equal((await press(service, target)).code, 'UNSURE', '스스로도, 한 번에도 다시 보내지 않는다');
    assert.equal((await service.reply('settle', { id: target.id, went: false })).ok, true);
    delete on.content;
    const again = await press(service, target);
    assert.equal((await service.reply('send', { token: again.token, text: '네' })).state, 'sent');
    assert.equal(mail.smtp.mails.length, 1);
  }
});

test('보냈는지 모르던 답장은 보낸메일함에서 같은 글 번호가 보이거나 사장님이 정하면 풀린다', async t => {
  const { service, mail } = await connected(t, [SEOYEON, PARKING], { server: { on: { content: 'drop' }, keepSent: false } });
  const [parking, order] = (await list(service)).targets;
  for (const target of [parking, order]) assert.equal((await service.reply('send', { token: (await press(service, target)).token, text: '네' })).state, 'unknown');
  // 대화로 묶이지 않는 사본이어도 글 번호로 알아본다
  const raw = Buffer.from(mail.smtp.took[1].data.replace(/^(?:In-Reply-To|References): .*\r\n/gm, ''), 'latin1');
  mail.sent.messages.push({ uid: 1, raw, date: '24-Dec-2026 09:00:00 +0900' });
  await rescan({ service, mail });
  assert.deepEqual((await list(service)).targets.map(x => [x.to.name, x.state]), [['이민준', 'unknown']]);
  assert.equal((await service.reply('settle', { id: parking.id, went: true })).ok, true);
  assert.deepEqual((await list(service)).targets, []);
  assert.equal((await service.reply('settle', { id: parking.id, went: true })).code, 'STALE');
});

test('보내는 중에 앱이 꺼지면 되돌릴 수 있던 것은 안 보낸 것으로, 넘기던 것은 모르는 것으로 읽는다', async t => {
  const { service, open, mail } = await connected(t, [SEOYEON, PARKING]);
  const [parking, order] = (await list(service)).targets;
  const held = await press(service, parking, { quote: true }), handing = await press(service, order, { quote: true });
  assert.equal((await service.reply('begin', { token: handing.token })).ok, true);
  const next = open(); // 앞의 서비스를 닫지 않아도(워커가 죽은 채여도) 새 금고가 앞의 것을 가른다
  const { targets, spare } = await list(next);
  assert.deepEqual(targets.map(x => [x.to.name, x.state, x.code]), [['김서연', 'unknown', 'CLOSED'], ['이민준', 'failed', 'CLOSED']]);
  assert.deepEqual(spare, [held.quoteId], '가게 장부에 남은 견적을 거둘 번호');
  // 앞의 서비스는 더 보낼 수 없다
  assert.equal((await service.reply('send', { token: held.token, text: '네' })).code, 'CANCELLED');
  assert.equal(mail.smtp.mails.length, 0);
  // 다시 누르면 새 견적이다. 앞의 번호는 가게 장부에서 거뒀다고 적을 때까지 남는다
  const again = await press(next, parking, { quote: true });
  assert.match(again.quoteId, /^[0-9a-f]{16}$/);
  assert.notEqual(again.quoteId, held.quoteId);
  assert.deepEqual((await list(next)).spare, [held.quoteId]);
  assert.deepEqual(await next.reply('quote', { id: held.quoteId, kept: false }), { ok: true });
  assert.deepEqual((await list(next)).spare, []);
});

test('메일함 연결을 지우면 주소와 글이 사라지고, 다시 연결해도 보낸 글에 두 번 답하지 않는다', async t => {
  const { service, mail, root } = await connected(t, [SEOYEON, PARKING], { server: { keepSent: false } });
  const [parking, order] = (await list(service)).targets;
  await service.reply('send', { token: (await press(service, order)).token, text: '네' });
  const left = await press(service, parking, { quote: true });
  await service.reply('begin', { token: left.token });
  const box = (await service.snapshot()).data.boxes[0].id;
  assert.equal((await service.action('disconnect', { id: box, confirm: true })).ok, true);
  await service.action('connect', { provider: 'naver', address: ADDRESS, password: PASSWORD });
  await settled(service);
  const [unsure, ...rest] = (await list(service)).targets;
  assert.deepEqual([unsure.to.name, unsure.state, unsure.text, unsure.first, unsure.quoteId, rest.length], ['이민준', 'unknown', '', true, left.quoteId, 0]);
  // 다시 이은 뒤에 정해도 그 문의가 닫힌다
  assert.equal((await service.reply('settle', { id: unsure.id, went: true })).quoteId, left.quoteId);
  assert.deepEqual((await list(service)).targets, []);
  assert.equal(mail.smtp.mails.length, 1);
  const vault = openVault({ root, owner, safe });
  try { assert.equal(vault.snapshot({}).threads.find(x => x.subject === SEOYEON.subject).status, 'done'); } finally { vault.close(); }
});

test('갔는지 모르는 답장의 원문을 다른 폴더로 옮겨도 같은 글로 알아보고, 새 카드로 서지 않는다', async t => {
  const { service, mail } = await connected(t, [SEOYEON, PARKING], { server: { on: { content: 'drop' }, keepSent: false } });
  const [parking, order] = (await list(service)).targets, sent = await press(service, order);
  assert.equal((await service.reply('send', { token: sent.token, text: '네' })).state, 'unknown');
  const keep = { raw: 'Keep', attrs: [], uidvalidity: 31, messages: mail.inbox.messages.splice(0).map(m => ({ ...m, uid: m.uid + 70 })) };
  mail.model.folders.push(keep);
  await rescan({ service, mail });
  assert.deepEqual((await list(service)).targets.map(x => [x.id, x.state, x.said.length]), [[order.id, 'unknown', 1], [parking.id, '', 1]]);
});

test('편지로 지을 수 없는 글이면 보내는 중으로 남기지 않고 나가지 않은 것으로 적는다', async t => {
  const { service, mail } = await connected(t, [SEOYEON]), [target] = (await list(service)).targets, { token } = await press(service, target);
  assert.deepEqual(await service.reply('send', { token, text: '가'.repeat(7000) }), { ok: true, state: 'failed', code: 'MAIL_BODY' });
  assert.deepEqual([(await list(service)).targets[0].state, mail.smtp.connections], ['failed', 0]);
});

test('같은 손님이 같은 글을 두 번 보내면 하나만 세우고 함께 닫는다. 답한 뒤 또 오면 그때 답한 날을 알린다', async t => {
  const twice = { ...SEOYEON, id: '<q9@example.com>' };
  const { service, mail, clock } = await connected(t, [SEOYEON, twice, { ...twice, from: 'other@example.com', name: '박하나', id: '<q8@example.com>' }]);
  const { targets } = await list(service);
  assert.deepEqual(targets.map(x => [x.to.name, x.twins.length]), [['박하나', 0], ['김서연', 1]], '다른 손님의 같은 글은 묶지 않는다');
  await service.reply('send', { token: (await press(service, targets[1])).token, text: '네' });
  assert.equal(mail.smtp.mails.length, 1);
  assert.deepEqual((await list(service)).targets.map(x => x.to.name), ['박하나']);
  const answered = clock.at;
  clock.at += DAY;
  mail.arrive({ ...SEOYEON, id: '<q10@example.com>' });
  await rescan({ service, mail });
  assert.deepEqual((await list(service)).targets.map(x => [x.to.name, x.answeredAt]), [['김서연', answered], ['박하나', 0]]);
});

test('손님 글 전체는 답할 때까지만 본체에 주고, 문의가 아닌 편지는 담지 않는다', async t => {
  const long = { from: 'long@example.com', name: '정긴글', subject: '단체 주문', text: '단체 주문을 하려고 합니다. 가능할까요?\n' + '행사 순서를 적습니다.\n'.repeat(300), id: '<l1@example.com>' };
  const order = { ...SEOYEON, text: '안녕하세요!\n딸기 케이크 1호 하나 주문하고 싶어요.\n12월 26일 토요일 오후 4시에 픽업할게요.\n가능할까요?' };
  const friend = { from: 'friend@example.com', name: '친구', subject: '저녁', text: '오늘 저녁은 집에서 먹자. 엄마가 김치 가져왔어', id: '<f1@example.com>' };
  const { service, root, mail } = await connected(t, [long, order, friend]);
  const { targets } = await list(service);
  assert.deepEqual(targets.map(x => [x.to.name, x.asks, x.whole, x.files, x.after]), [['김서연', true, true, false, null], ['정긴글', true, false, false, null]]);
  assert.deepEqual([targets[0].said, targets[1].said.map(x => x.length)], [[order.text], [2000]]);
  // 견적 비서 창에는 지금처럼 한 줄 발췌만 간다
  assert.doesNotMatch(JSON.stringify((await service.snapshot()).data), /픽업할게요|행사 순서/);
  const kept = () => { const vault = openVault({ root, owner, safe }); try { return vault.outbox.list().targets.filter(x => x.said.length).length; } finally { vault.close(); } };
  const rows = () => { const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync(path.join(root, fs.readdirSync(root)[0], 'work.sqlite')); try { return db.prepare('SELECT count(*) AS n FROM asks').get().n; } finally { db.close(); } };
  assert.deepEqual([kept(), rows()], [2, 2], '친구의 편지는 담기지 않았다');
  await service.reply('send', { token: (await press(service, targets[0])).token, text: '네' });
  assert.equal(rows(), 1, '답한 글은 지운다');
  // 메일 앱에서 직접 답한 글도 다음 훑기가 끝나면 지운다
  mail.answer({ to: long.from, id: '<mine@example.com>', refs: [long.id], subject: 'Re: ' + long.subject, text: '네, 가능합니다.' });
  await rescan({ service, mail });
  assert.equal(rows(), 0);
});

test('묻는 말 없이 적은 주문도 답할 글로 내고, 보낸 뒤 온 짧은 답은 앞의 답장과 함께 낸다', async t => {
  const plain = { ...SEOYEON, text: '딸기 케이크 1호 하나 주문합니다.' };
  const { service, mail, clock } = await connected(t, [plain]);
  const [target] = (await list(service)).targets;
  assert.deepEqual([target.asks, target.said, target.after], [false, [plain.text], null]);
  // 빠진 것을 여쭙는 답장(more)을 보내면, 손님이 이미 한 말을 남긴다
  const first = await press(service, target, { text: '받으실 날짜와 시각을 알려 주세요.', more: true });
  assert.equal((await service.reply('send', { token: first.token, text: '받으실 날짜와 시각을 알려 주세요.' })).state, 'sent');
  assert.deepEqual((await list(service)).targets, []);
  clock.at += 60000;
  mail.arrive({ ...SEOYEON, id: '<q4@example.com>', refs: [SEOYEON.id], subject: 'Re: ' + SEOYEON.subject, text: '26일 토요일 오후 4시요!' });
  clock.at += 60000;
  await rescan({ service, mail });
  const [answer] = (await list(service)).targets;
  assert.equal(first.quoteId, '', '견적을 함께 보내지 않았다');
  assert.deepEqual([answer.asks, answer.said, answer.after.asked, answer.after.quotes], [false, ['26일 토요일 오후 4시요!'], [plain.text], []]);
  // 견적을 보내면 여쭌 말은 더 남기지 않는다. 뒤에 온 「그걸로 할게요」는 그 견적에 온 답으로 이어진다
  const second = await press(service, answer, { quote: true });
  assert.equal((await service.reply('send', { token: second.token, text: '가능합니다.' })).state, 'sent');
  clock.at += 60000;
  mail.arrive({ ...SEOYEON, id: '<q5@example.com>', refs: [SEOYEON.id], subject: 'Re: ' + SEOYEON.subject, text: '네 좋아요. 그걸로 할게요!' });
  await rescan({ service, mail });
  const [yes] = (await list(service)).targets;
  assert.deepEqual([yes.asks, yes.said, yes.after.asked, yes.after.quotes], [false, ['네 좋아요. 그걸로 할게요!'], [], [second.quoteId]]);
  assert.equal((await service.reply('send', { token: (await press(service, yes)).token, text: '감사합니다.' })).state, 'sent');
  assert.deepEqual((await list(service)).targets, [], '답한 글은 다시 서지 않는다');
});

test('답하기 전에 이어서 온 글은 모두 함께 내고, 짧게 덧붙인 말 때문에 앞의 문의가 사라지지 않는다', async t => {
  const { service, mail, clock, root } = await connected(t, [SEOYEON, PARKING]), of = async name => (await list(service)).targets.find(x => x.to.name === name);
  const add = (m, n, text) => { clock.at += 60000; mail.arrive({ ...m, id: '<' + n + '@example.com>', refs: [m.id], subject: 'Re: ' + m.subject, text }); };
  add(SEOYEON, 'more1', '생크림으로요.');
  await rescan({ service, mail });
  const first = await of('김서연');
  assert.deepEqual([first.asks, first.said, first.whole], [true, [SEOYEON.text, '생크림으로요.'], true]);
  // 견적 비서에서 끝냈다고 표시한 글은 그 뒤에 온 새 글과 함께 읽지 않는다
  const parking = await of('이민준');
  assert.equal((await service.action('mark', { threadId: parking.threadId, evidenceId: parking.evidenceId })).ok, true);
  add(PARKING, 'more2', '몇 시까지 여나요?');
  await rescan({ service, mail });
  assert.deepEqual((await of('이민준')).said, ['몇 시까지 여나요?']);
  // 한 번 답하면 함께 읽은 글을 모두 지우고, 그 뒤에 온 글만 낸다
  clock.at += 60000;
  await service.reply('send', { token: (await press(service, await of('김서연'))).token, text: '네' });
  assert.equal(await of('김서연'), undefined);
  add(SEOYEON, 'more3', '초도 넣어 주실 수 있나요?');
  await rescan({ service, mail });
  assert.deepEqual((await of('김서연')).said, ['초도 넣어 주실 수 있나요?']);
  // 메일 앱에서 답한 뒤에 온 글에도 앞 글을 붙이지 않는다
  clock.at += 60000;
  mail.answer({ to: PARKING.from, id: '<mine@example.com>', refs: [PARKING.id], subject: 'Re: ' + PARKING.subject, text: '저녁 일곱 시까지 엽니다.' });
  add(PARKING, 'more4', '주말에도 여나요?');
  await rescan({ service, mail });
  assert.deepEqual((await of('이민준')).said, ['주말에도 여나요?']);
  assert.equal(new Set(fs.readdirSync(root)).size, 1);
});

test('메일함을 처음부터 다시 읽어도, 보낸메일함에 사본이 없어도 답한 문의는 닫혀 있다', async t => {
  const { service, open, root, mail } = await connected(t, [SEOYEON], { server: { keepSent: false } });
  await service.reply('send', { token: (await press(service, (await list(service)).targets[0])).token, text: '네' });
  service.close();
  const vault = openVault({ root, owner, safe }), [box] = vault.boxes();
  vault.updateBox(box.id, b => { b.excerptIndexVersion = 1; });
  vault.close();
  const next = open();
  await next.opened(); await settled(next);
  assert.deepEqual((await list(next)).targets, []);
  assert.equal((await next.snapshot()).data.threads[0].status, 'done');
  assert.equal(mail.smtp.mails.length, 1);
});

test('갔는지 모르는 답장은 그 뒤에 새 글이 오고 앱을 다시 켜도 먼저 여쭌다. 갔으면 새 글에만, 안 갔으면 모두에 답한다', t => {
  for (const went of [true, false]) {
    const s = shelf(t), [target] = s.mail('a', 'seoyeon', '딸기 케이크 1호 주문할 수 있을까요?'), shown = { rows: [['딸기 케이크 1호', '45,000원']], total: 45000 }, { quoteId } = s.lost(target, { quote: true, shown });
    s.mail('a', 'seoyeon', '초도 넣어 주실 수 있나요?');
    s.open();
    const { targets: [held, ...rest], spare } = s.list();
    // 누르실 때 보신 글과 견적 그대로다. 뒤에 온 글은 새 글이 왔다고만 알린다
    assert.deepEqual([held.id, held.state, held.newer, held.quoteId, held.shown, held.said, held.text, rest.length, spare], [target.id, 'unknown', true, quoteId, shown, ['딸기 케이크 1호 주문할 수 있을까요?'], '네, 가능합니다.', 0, []]);
    assert.throws(() => s.queue(held), { code: 'UNSURE' });
    assert.throws(() => s.book.draft({ threadId: held.threadId, evidenceId: held.evidenceId, text: '적는 글' }), { code: 'ALREADY' });
    s.clock.at += 10 * MINUTE;
    assert.deepEqual(s.book.settle(held.id, went), { quoteId });
    const [next] = s.read();
    assert.deepEqual([next.state, next.newer, next.said], ['', false, [...went ? [] : ['딸기 케이크 1호 주문할 수 있을까요?'], '초도 넣어 주실 수 있나요?']]);
    assert.notEqual(next.id, target.id);
  }
});

test('같은 글 둘에 한 번에 보낸 답장이 정해지기 전에는 다른 하나도 따로 나가지 않고, 정해지면 함께 닫힌다', t => {
  const s = shelf(t);
  s.mail('a', 'seoyeon', '주차할 수 있나요?');
  const [target] = s.mail('b', 'seoyeon', '주차할 수 있나요?'), other = target.twins[0];
  assert.equal(target.twins.length, 1);
  s.lost(target);
  // 누르신 대화에 새 글이 오면 두 대화는 더 이상 같은 글이 아니다
  const [held, ...rest] = s.mail('b', 'seoyeon', '몇 시까지 여나요?');
  assert.deepEqual([held.id, held.threadId, held.state, rest.length], [target.id, target.threadId, 'unknown', 0]);
  const twin = s.vault.snapshot({}).threads.find(x => x.id === other);
  assert.throws(() => s.book.queue({ threadId: twin.id, evidenceId: twin.evidenceId, text: '네', first: true }), { code: /^(?:UNSURE|CHANGED)$/ });
  s.book.settle(held.id, true);
  assert.deepEqual(s.read().map(x => [x.threadId, x.said]), [[target.threadId, ['몇 시까지 여나요?']]]);
});

test('한 대화에 다른 분이 적으면 앞 분께 쓰던 글도, 앞 분의 말과 견적도 그분의 답장에 섞지 않는다', t => {
  const s = shelf(t), [first] = s.mail('a', 'seoyeon', '딸기 케이크 1호 되나요?'), key = x => ({ threadId: x.threadId, evidenceId: x.evidenceId });
  s.book.draft({ ...key(first), text: '김서연 님께 적던 글' });
  const [second] = s.mail('a', 'minjun', '저도 하나 주문할 수 있을까요?');
  assert.deepEqual([second.to.address, second.mine.text, second.said], ['minjun@example.com', '', ['저도 하나 주문할 수 있을까요?']]);
  // 고쳐 누르신 글도 같다. 나가지 못했어도 다른 분의 카드에는 서지 않는다
  const pressed = s.queue(second, { text: '이민준 님께 고친 글', edited: true });
  s.mail('a', 'jiwoo', '몇 시까지 여나요?');
  assert.throws(() => s.book.check(pressed.token), { code: 'CHANGED' });
  s.book.finish(pressed.token, { state: 'failed', code: 'CHANGED' });
  const [third] = s.read();
  assert.deepEqual([third.to.address, third.state, third.text, third.mine.text], ['jiwoo@example.com', '', '', '']);
  const asked = s.queue(third, { more: true });
  s.book.begin(asked.token); s.book.finish(asked.token, { state: 'sent' });
  const [fourth] = s.mail('a', 'haneul', '토요일에도 여나요?');
  assert.deepEqual([fourth.to.address, fourth.after], ['haneul@example.com', null]);
  const [again] = s.mail('a', 'jiwoo', '저녁에 갈게요. 괜찮을까요?');
  assert.deepEqual(again.after?.asked, ['몇 시까지 여나요?']);
});

test('답한 때는 넘긴 때로 센다. 나갔는지 나중에 알아도, 넘긴 뒤에 온 글은 모두 답할 글로 남는다', t => {
  const s = shelf(t), [target] = s.mail('a', 'seoyeon', '딸기 케이크 1호 주문할 수 있을까요?');
  s.lost(target);
  s.mail('a', 'seoyeon', '두 개로 할게요.');
  const [held] = s.mail('a', 'seoyeon', '초도 넣어 주실 수 있나요?');
  s.clock.at += 7 * MINUTE;
  s.book.settle(held.id, true);
  assert.deepEqual(s.read()[0].said, ['두 개로 할게요.', '초도 넣어 주실 수 있나요?']);
});

test('고쳐 누르신 글은 나가지 못했어도 사라지지 않는다. 그사이 새 글이 왔으면 새 글의 카드로 옮겨 드린다', t => {
  const mine = { text: '제가 고친 글이에요.', price: 0, late: true };
  for (const [name, end] of Object.entries({
    '붙잡는 사이 새 글': (s, target) => { const { token } = s.queue(target, { text: mine.text, edited: true }); s.mail('a', 'seoyeon', '초도 되나요?'); assert.throws(() => s.book.check(token), { code: 'CHANGED' }); s.book.finish(token, { state: 'failed', code: 'CHANGED' }); },
    '되돌리기 전에 새 글': (s, target) => { const { token } = s.queue(target, { text: mine.text, edited: true }); s.mail('a', 'seoyeon', '초도 되나요?'); s.book.cancel(token); },
    '못 보낸 뒤 새 글': (s, target) => { const { token } = s.queue(target, { text: mine.text, edited: true }); s.book.finish(token, { state: 'failed', code: 'MAIL_AUTH' }); assert.deepEqual([s.read()[0].state, s.read()[0].mine.text], ['failed', mine.text]); s.mail('a', 'seoyeon', '초도 되나요?'); },
    '모르다가 안 갔다고 정함': (s, target) => { s.lost(target, { text: mine.text, edited: true }); const [held] = s.mail('a', 'seoyeon', '초도 되나요?'); s.book.settle(held.id, false); },
  })) {
    const s = shelf(t), [target] = s.mail('a', 'seoyeon', '딸기 케이크 1호 되나요?');
    end(s, target);
    const [next, ...rest] = s.read();
    assert.deepEqual([next.state, next.mine, rest.length], ['', mine, 0], name);
    // 새 글에 이미 적고 계신 글은 덮지 않는다
    s.book.draft({ threadId: next.threadId, evidenceId: next.evidenceId, text: '새로 적은 글' });
    assert.equal(s.read()[0].mine.text, '새로 적은 글', name);
  }
});

test('나가지 않은 답장의 견적 번호는 본체가 거둘 때까지 남는다', t => {
  const s = shelf(t), [target] = s.mail('a', 'seoyeon', '딸기 케이크 1호 되나요?'), { token, quoteId } = s.queue(target, { quote: true });
  // 적은 바로 뒤 꺼지고 몇 달을 켜지 않았어도, 거뒀다고 적을 때까지 준다
  for (let i = 0; i < 2; i++) { s.clock.at += 91 * DAY; s.open(); assert.deepEqual(s.list().spare, [quoteId]); }
  s.book.quote({ id: quoteId, kept: false });
  assert.deepEqual(s.list().spare, []);
  // 되돌린 것도, 연결을 지운 메일함의 것도 남는다
  const again = shelf(t), [one] = again.mail('a', 'seoyeon', '주차 되나요?'), [two] = again.mail('b', 'minjun', '몇 시까지 여나요?').filter(x => x.id !== one.id);
  const undone = again.queue(one, { quote: true }), left = again.queue(two, { quote: true });
  again.book.cancel(undone.token);
  assert.deepEqual(again.list().spare, [undone.quoteId]);
  again.forget();
  assert.deepEqual(again.list().spare.sort(), [undone.quoteId, left.quoteId].sort());
  assert.throws(() => s.book.cancel(token), { code: 'CANCELLED' });
});

test('못 보낸 답장의 견적 번호는 그 뒤에 견적 없이 보내거나 같은 글과 함께 보내도 거둘 때까지 남고, 보낸 견적으로 세지 않는다', t => {
  const s = shelf(t), [target] = s.mail('a', 'seoyeon', '딸기 케이크 1호 주문할게요.'), failed = s.queue(target, { quote: true });
  s.book.finish(failed.token, { state: 'failed', code: 'MAIL_AUTH' });
  // 견적을 빼고 글만 다시 보냈다
  const plain = s.queue(s.read()[0]);
  s.book.begin(plain.token); s.book.finish(plain.token, { state: 'sent' });
  assert.deepEqual([plain.quoteId, s.list().spare], ['', [failed.quoteId]]);
  assert.deepEqual(s.mail('a', 'seoyeon', '네 그렇게 할게요. 감사합니다!')[0].after.quotes, [], '나가지 않은 견적에 온 답이 아니다');
  // 같은 글이 또 와서 그 글에 답하면 앞의 못 보낸 답장도 함께 닫힌다
  const twice = shelf(t), [first] = twice.mail('a', 'seoyeon', '주차할 수 있나요?'), early = twice.queue(first, { quote: true });
  twice.book.finish(early.token, { state: 'failed', code: 'MAIL_AUTH' });
  const [both] = twice.mail('b', 'seoyeon', '주차할 수 있나요?'), late = twice.queue(both, { quote: true });
  assert.equal(both.twins.length, 1);
  twice.book.begin(late.token); twice.book.finish(late.token, { state: 'sent' });
  assert.deepEqual([twice.read(), twice.list().spare], [[], [early.quoteId]]);
});

test('안 갔다고 하신 답장이 나중에 보낸메일함에서 보이면, 다시 누르신 것은 나가지 않고 그 문의는 답한 것으로 닫힌다', t => {
  const s = shelf(t), [target] = s.mail('a', 'seoyeon', '딸기 케이크 1호 주문할 수 있을까요?'), first = s.lost(target);
  s.book.settle(target.id, false);
  const again = s.queue(s.read()[0], { quote: true });
  assert.deepEqual(s.copy(first.mail), []);
  for (const step of ['check', 'begin', 'cancel']) assert.throws(() => s.book[step](again.token), { code: 'EARLIER' }, step);
  assert.deepEqual(s.book.finish(again.token, { code: 'EARLIER' }), { state: 'failed', code: 'EARLIER' });
  assert.deepEqual([s.list().targets, s.list().spare], [[], [again.quoteId]], '다시 누르며 적은 견적은 거둔다');
  // 이미 넘기던 중이었으면 새 편지도 나갔을 수 있다. 그래도 그 문의에는 답한 것이다
  const twice = shelf(t), [one] = twice.mail('a', 'seoyeon', '주차할 수 있나요?'), lost = twice.lost(one);
  twice.book.settle(one.id, false);
  const { token } = twice.queue(twice.read()[0]);
  twice.book.begin(token);
  twice.copy(lost.mail);
  assert.deepEqual(twice.book.finish(token, { state: 'unknown' }), { state: 'sent', code: '' });
  assert.deepEqual(twice.read(), []);
});

test('보내는 중에 보낸메일함에서 먼저 보이면, 메일 서버의 답이 끊겨도 나간 것으로 안다', t => {
  const s = shelf(t), [target] = s.mail('a', 'seoyeon', '주차할 수 있나요?'), { token } = s.queue(target), { messageId } = s.book.letter(token);
  s.book.begin(token);
  assert.equal(s.read()[0].state, 'sending');
  assert.deepEqual(s.copy(messageId), []);
  assert.deepEqual(s.book.finish(token, { state: 'unknown' }), { state: 'sent', code: '' });
  assert.deepEqual(s.read(), []);
});

test('갔는지 모르는 답장은 원래 메일을 지우거나, 다른 데서 답하거나, 끝냈다고 표시해도 정하실 때까지 남는다. 정하면 뒤에 온 새 문의가 바로 선다', t => {
  for (const [name, change] of Object.entries({
    '지움': s => { s.remove('a'); }, '끝냄': (s, x) => { s.vault.runAction('mark', { threadId: x.threadId, evidenceId: x.evidenceId }); },
    '다른 데서 답함': s => { const { payload } = s.talks.get('a')[0], id = 'web1'; s.clock.at += MINUTE; s.talks.get('a').push({ id, internalDate: String(s.clock.at), labelIds: ['SENT'], payload: { ...payload, headers: Object.entries({ From: 'shop@example.com', To: 'seoyeon@example.com', Subject: 'Re: 케이크', 'Message-ID': '<web1@example.com>' }).map(([name, value]) => ({ name, value })) } }); },
  })) {
    const s = shelf(t), [target] = s.mail('a', 'seoyeon', '딸기 케이크 1호 주문할 수 있을까요?'), { quoteId } = s.lost(target, { quote: true });
    change(s, target);
    const [held, ...rest] = s.read();
    assert.deepEqual([held?.id, held?.state, held?.title, held?.to.address, held?.text, held?.quoteId, held?.newer, rest.length], [target.id, 'unknown', '케이크', 'seoyeon@example.com', '네, 가능합니다.', quoteId, false, 0], name);
    if (name === '지움') { assert.deepEqual(s.book.settle(held.id, false), { quoteId }); assert.deepEqual([s.read(), s.list().spare], [[], [quoteId]]); continue; }
    assert.equal(s.mail('a', 'seoyeon', '초도 넣어 주실 수 있나요?')[0].id, target.id, name + ': 새 글은 앞의 것이 정해진 뒤에 선다');
    s.book.settle(held.id, true);
    assert.deepEqual(s.read().map(x => [x.state, x.said]), [['', ['초도 넣어 주실 수 있나요?']]], name);
  }
});

test('거둔 견적의 답장이 뒤늦게 나간 것으로 드러나면 거두기 전의 주문을 그대로 돌려준다', t => {
  const s = shelf(t), [target] = s.mail('a', 'seoyeon', '딸기 케이크 1호 주문할 수 있을까요?'), { quoteId, mail } = s.lost(target, { quote: true }), order = { order: { id: quoteId, item: '딸기 케이크 1호', price: 45000 }, record: { sentAt: 1 } };
  s.book.settle(target.id, false);
  assert.deepEqual([s.list().spare, s.list().back], [[quoteId], []]);
  s.book.quote({ id: quoteId, order });
  s.book.quote({ id: quoteId, kept: false });
  assert.deepEqual([s.list().spare, s.list().back], [[], []]);
  // 거둔 뒤에는 몇 달이 지나도 주문을 쥐고 있을 까닭이 없다. 보낸 편지가 그 안에 보이면 되살린다
  s.clock.at += 10 * DAY; s.open();
  s.copy(mail);
  for (let i = 0; i < 2; i++) { assert.deepEqual([s.list().spare, s.list().back], [[], [{ id: quoteId, ...order }]]); s.clock.at += 91 * DAY; s.open(); }
  s.book.quote({ id: quoteId, kept: true });
  assert.deepEqual([s.list().spare, s.list().back], [[], []]);
});

test('갔는지 모르는 사이 같은 대화에 다른 분이 적어도, 그 카드는 누르실 때의 손님과 글을 보인다', t => {
  const s = shelf(t), [target] = s.mail('a', 'seoyeon', '딸기 케이크 1호 되나요?');
  s.lost(target);
  const [held, ...rest] = s.mail('a', 'minjun', '저도 하나 주문할 수 있을까요?');
  assert.deepEqual([held.to.address, held.said, held.newer, rest.length], ['seoyeon@example.com', ['딸기 케이크 1호 되나요?'], true, 0]);
  s.book.settle(held.id, true);
  assert.deepEqual(s.read().map(x => [x.to.address, x.said]), [['minjun@example.com', ['저도 하나 주문할 수 있을까요?']]]);
});

test('글 없이 사진만 붙인 편지가 뒤따라도 앞의 문의가 남고, 덜 읽힌 글이 하나라도 있으면 다 읽었다고 하지 않는다', async t => {
  const { service, mail, clock } = await connected(t, [SEOYEON]), photo = Buffer.from([
    'From: seoyeon@example.com', 'To: ' + ADDRESS, 'Subject: Re: photo', 'Message-ID: <p1@example.com>', 'In-Reply-To: <q1@example.com>', 'References: <q1@example.com>', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="b"', '',
    '--b', 'Content-Type: text/plain; charset="UTF-8"', '', '', '--b', 'Content-Type: image/png; name="cake.png"', 'Content-Disposition: attachment; filename="cake.png"', 'Content-Transfer-Encoding: base64', '', 'iVBORw0KGgo=', '--b--', '',
  ].join('\r\n'));
  clock.at += MINUTE;
  mail.inbox.messages.push({ uid: 9, raw: photo, date: '24-Dec-2026 09:01:00 +0900' });
  await rescan({ service, mail });
  const [both] = (await list(service)).targets;
  assert.deepEqual([both.said, both.files, both.asks], [[SEOYEON.text], true, true]);
  // 메일함이 글의 크기를 다르게 알려 준 편지는 일부만 받은 것이다
  const s = shelf(t);
  s.mail('a', 'seoyeon', '딸기 케이크 1호 되나요?', '케이크', { size: 9999 });
  assert.deepEqual((({ said, whole }) => [said.length, whole])(s.mail('a', 'seoyeon', '생크림으로요. 될까요?')[0]), [2, false]);
});

test('이 PC의 시계가 메일 서버보다 빨라도, 답한 뒤에 이어 온 글은 모두 답할 글이다', t => {
  const s = shelf(t), [target] = s.mail('a', 'seoyeon', '딸기 케이크 1호 되나요?');
  s.clock.at += 9 * MINUTE;
  const { token } = s.queue(target);
  s.book.begin(token); s.book.finish(token, { state: 'sent' });
  s.clock.at -= 9 * MINUTE;
  s.mail('a', 'seoyeon', '두 개로 할게요.');
  assert.deepEqual(s.mail('a', 'seoyeon', '초도 넣어 주실 수 있나요?')[0].said, ['두 개로 할게요.', '초도 넣어 주실 수 있나요?']);
});

test('여섯 통으로 나누어 보낸 글은 다 읽었다고 하지 않는다', t => {
  const s = shelf(t);
  let targets;
  for (const text of ['딸기 케이크 되나요?', '1호요.', '초 다섯 개요.', '생크림으로요.', '토요일이요.', '오후 3시요.']) targets = s.mail('a', 'seoyeon', text);
  assert.deepEqual([targets[0].said.length, targets[0].said[0], targets[0].whole], [5, '1호요.', false]);
});

test('끝냈다고 한 글은 Gmail이 대화를 처음부터 다시 읽어도 새 글과 함께 읽지 않는다. 되돌리면 마지막에 끝낸 글만 다시 선다', t => {
  const s = shelf(t), [target] = s.mail('a', 'seoyeon', '주차할 수 있나요?'), at = x => ({ threadId: x.threadId, evidenceId: x.evidenceId });
  s.vault.runAction('mark', at(target));
  assert.deepEqual([s.read(), s.read()], [[], []]);
  assert.deepEqual(s.mail('a', 'seoyeon', '몇 시까지 여나요?')[0].said, ['몇 시까지 여나요?']);
  const [next] = s.read();
  s.vault.runAction('mark', at(next)); s.read();
  s.vault.runAction('reopen', at(next));
  assert.deepEqual(s.read()[0].said, ['몇 시까지 여나요?']);
  // 나누어 보내신 글을 한꺼번에 끝냈다가 되돌리면 그 글이 모두 다시 선다. 거듭 끝냈다고 하셔도 같다
  const [both] = s.mail('a', 'seoyeon', '초도 주시나요?');
  s.vault.runAction('mark', at(both)); s.vault.runAction('mark', at(both)); s.read();
  s.vault.runAction('reopen', at(both));
  assert.deepEqual(s.read()[0].said, ['몇 시까지 여나요?', '초도 주시나요?']);
  // 끝낸 뒤에 온 글은 아직 끝낸 적이 없다. 그 글을 「다시 열기」로 할 일에 올려도 앞서 끝낸 글은 살아나지 않는다
  s.vault.runAction('mark', at(s.read()[0]));
  const [late] = s.mail('a', 'seoyeon', '26일 3시에 갈게요.');
  assert.deepEqual(late.said, ['26일 3시에 갈게요.']);
  s.vault.runAction('reopen', at(late));
  assert.deepEqual(s.read()[0].said, ['26일 3시에 갈게요.']);
});

test('끝냈다고 표시한 문의를 되돌리면, 그사이 메일함을 다시 읽었어도 손님 글이 그대로 선다. 두 달이 지나면 지운다', t => {
  const s = shelf(t), [target] = s.mail('a', 'seoyeon', '주차할 수 있나요?'), at = { threadId: target.threadId, evidenceId: target.evidenceId };
  s.vault.runAction('mark', at);
  assert.deepEqual([s.read(), s.read()], [[], []]);
  s.vault.runAction('reopen', at);
  assert.deepEqual(s.read().map(x => [x.said, x.whole]), [[['주차할 수 있나요?'], true]]);
  const again = { threadId: target.threadId, evidenceId: s.read()[0].evidenceId };
  s.vault.runAction('mark', again);
  s.clock.at += 61 * DAY; s.read();
  s.vault.runAction('reopen', again);
  assert.deepEqual(s.list().targets.map(x => x.said), [[]]);
});

test('물음표나 「부탁」 없이 적은 주문도 가게에 부탁하는 글로 본다', () => {
  const order = (text, subject = '안녕하세요') => wordsOf({ at: 1, subject, text }).order;
  for (const text of ['딸기 케이크 1호 하나 사려고 합니다. 26일 3시입니다.', '딸기 케이크 1호 하나 살게요. 26일 3시에 가겠습니다.', '딸기 케이크 1호로 결정했습니다. 26일 3시에 가겠습니다.', '생크림 케이크로 할게요. 토요일 3시요', '마카롱 20개를 26일에 받고자 합니다.', '딸기 케이크 1호 하나, 26일 오후 3시입니다.', '토요일 2시에 들르겠습니다. 딸기 케이크 1호요']) assert.equal(order(text), true, text);
  assert.deepEqual([order('사진 보내 드립니다.', '케이크 문의드립니다'), order('사진 보내 드립니다.')], [true, false]);
  // 때나 수량 가운데 하나만 적었거나 둘 다 없어도, 사거나 하겠다고 정하셨거나 물건 이름으로 맺으셨으면 주문이다
  for (const text of ['딸기 케이크 1호로 정했습니다.', '딸기 케이크 1호 하나 사겠습니다.', '딸기 케이크 1호 하겠습니다', '마카롱 20개 살게요. 이름은 김서연입니다', '내일 오후 두 시에 딸기 케이크요', '내일 두 시 딸기 케이크 1호', '엄마 생신이라 케이크를 사려고요', '젤네일 받으려고 합니다. 저녁이 좋아요', '초코로 할게요', '토요일에 꽃다발이요', '25일 딸기 케이크', '마카롱 10개요', '커플 반지 맞추려고 합니다']) assert.equal(order(text), true, text);
  // 보내신 분이 하실 일, 인사, 알림의 제목은 주문이 아니다
  for (const text of ['오늘 하루도 수고하셨습니다', '제가 할게요', '확인하겠습니다', '확인 후 회신 하겠습니다', '참고하겠습니다', '사진 두 장 전달드리겠습니다', '내일 회의', '금요일 저녁 약속', '12월 25일 휴무 안내', '12월 이용 내역', '이번 주 뉴스레터', '오늘 즐거웠어요', '네 감사합니다. 내일 봬요', '주말 잘 보내세요', '1월 정산 내역입니다. 확인해 보세요.', '고객님의 구독이 12월 31일에 만료됩니다']) assert.equal(order(text), false, text);
  for (const text of ['딸기 케이크 1호 하나 필요해요.', '딸기 케이크 1호 하나 사고 싶어요.', '26일 3시에 딸기 케이크 1호 하나 가져갈게요.', '명함 200장 인쇄 맡기고 싶습니다.', '메뉴판 번역 맡기려고 합니다.', '딸기 케이크 1호 하나요. 12월 26일 3시요', '토요일에 꽃다발 하나 받고 싶어요', '돌잔치 답례 떡 30개 생각하고 있어요', '젤네일 토요일 2시에 하려고요', '가족사진 찍고 싶어요. 네 명이에요']) assert.equal(order(text), true, text);
  for (const text of ['감사합니다. 좋은 하루 되세요.', '잘 받았습니다. 맛있게 먹었어요', '네 알겠습니다', '이번 주 소식을 전해 드립니다. 새로 나온 기능을 만나 보세요.', '계정에 새로운 기기에서 로그인했습니다.', '세금계산서가 발행되었습니다.', '첨부 파일 보냅니다.']) assert.equal(order(text), false, text);
});

test('끝을 늦게 적어도 확실한 결과는 받고, 정해진 것을 모르는 것으로 되돌리지 않는다. 오래 지난 답장은 넘기지 않는다', t => {
  const s = shelf(t), [target] = s.mail('a', 'seoyeon', '주차할 수 있나요?'), first = s.queue(target);
  assert.deepEqual(s.book.finish(first.token, {}), { state: 'failed', code: '' });
  const second = s.queue(s.read()[0]);
  s.book.begin(second.token);
  assert.deepEqual(s.book.finish(second.token, { code: 'TEMPORARY' }), { state: 'unknown', code: 'TEMPORARY' });
  // 워커가 새로 떠도(다시 연 금고) 앞의 워커가 받은 답은 적는다
  s.open();
  assert.deepEqual(s.book.finish(second.token, { state: 'sent' }), { state: 'sent', code: '' });
  assert.deepEqual(s.book.finish(second.token, { state: 'unknown' }), { state: 'sent', code: '' });
  assert.deepEqual(s.read(), []);
  const third = s.queue(s.mail('a', 'seoyeon', '몇 시까지 여나요?')[0]);
  s.clock.at += 11 * MINUTE;
  assert.throws(() => s.book.begin(third.token), { code: 'CLOSED' });
  assert.equal(s.read()[0].state, 'queued');
});

test('Gmail에서 읽은 손님 글도 금고에 담고, 견적 비서 창에는 주지 않는다', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-outbox-'));
  const vault = openVault({ root, owner, safe, now: () => 5000 });
  t.after(() => { vault.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const label = 'shop@example.com', id = vault.register({ provider: 'gmail', label, subject: label, credential: {} });
  const message = { id: 'm1', internalDate: '1000', labelIds: ['INBOX'], payload: { mimeType: 'text/plain', headers: Object.entries({ From: 'Seoyeon <seoyeon@example.com>', To: label, Subject: '꽃다발', 'Message-ID': '<q1@example.com>' }).map(([name, value]) => ({ name, value })),
    body: { data: Buffer.from('꽃다발 하나 주문할게요.\n내일 오후 3시에 찾으러 갈게요.').toString('base64url') } } };
  const value = fromThread({ id, label }, { id: 't1', messages: [message] });
  vault.commit(id, { cursor: { provider: 'gmail', generation: 1 }, complete: true, coverage: {}, records: [{ id: value.id, value }] });
  const [target] = vault.outbox.list().targets;
  assert.deepEqual([target.asks, target.said, target.to.address, target.provider], [false, ['꽃다발 하나 주문할게요.\n내일 오후 3시에 찾으러 갈게요.'], 'seoyeon@example.com', 'gmail']);
  assert.doesNotMatch(JSON.stringify(vault.snapshot({})), /찾으러/);
});

test('견적 비서 창에 주는 목록에는 주소와 보낼 글이 없고, 새 메일을 확인하는 동안에도 다 읽은 메일함의 카드는 멈추지 않는다', async t => {
  const { service } = await connected(t, [SEOYEON]);
  await press(service, (await list(service)).targets[0]);
  const { data } = await service.snapshot();
  assert.doesNotMatch(JSON.stringify(data), /seoyeon|가능합니다/);
  assert.equal(inbox({ ok: true, data })[0].paused, false);
  assert.equal(inbox({ ok: true, data: { ...data, boxes: data.boxes.map(b => ({ ...b, phase: 'scanning' })) } })[0].paused, false);
  const read = more => { const [{ paused, unread, allowed }] = inbox({ ok: true, data: { ...data, boxes: data.boxes.map(b => ({ ...b, ...more })) } }); return { paused, unread, allowed }; };
  assert.deepEqual(read({ phase: 'scanning', settled: undefined }), { paused: true, unread: true, allowed: false }, '아직 끝까지 읽지 않은 메일함');
  // 다 읽은 뒤에 연결이 끊겼으면 답이 더 왔는지 모르므로 주문은 멈춘다. 답장은 보내기 전에 새로 훑으므로 그대로 보인다
  assert.deepEqual(read({ phase: 'partial', settled: true, problem: 'MAIL_NETWORK' }), { paused: true, unread: false, allowed: false });
  assert.deepEqual(read({ phase: 'partial', settled: true }), { paused: false, unread: false, allowed: true }, '글 한 통을 읽지 못한 메일함');
});

});

test('Gmail 대화도 답장 받을 곳과 우리가 보낸 글 번호를 함께 준다', () => {
  const box = { id: 'box', label: 'shop@example.com' };
  const mail = (id, at, labels, headers, text) => ({ id, internalDate: String(at), labelIds: labels, payload: { mimeType: 'text/plain', headers: Object.entries(headers).map(([name, value]) => ({ name, value })), body: { size: Buffer.byteLength(text), data: Buffer.from(text).toString('base64url') } } });
  const ask = mail('m1', 1000, ['INBOX'], { From: 'Seoyeon <seoyeon@example.com>', To: box.label, Subject: '문의', 'Message-ID': '<q1@example.com>', 'Reply-To': 'Seoyeon <me@example.com>' }, '주차할 수 있나요?');
  const thread = fromThread(box, { id: 't1', messages: [ask] });
  assert.deepEqual([thread.status, thread.replyTo.address, thread.replyTo.name, thread.replyTo.messageId, thread.sentMail], ['reply', 'me@example.com', 'Seoyeon', '<q1@example.com>', []]);
  const said = (at, text, ask) => ({ at, text, whole: true, files: false, ask, order: true });
  assert.deepEqual(thread.words, [{ id: 'm1', from: 'me@example.com', said: said(1000, '주차할 수 있나요?', true) }]);
  const mine = mail('m2', 2000, ['SENT'], { From: box.label, To: 'me@example.com', Subject: 'Re: 문의', 'Message-ID': '<a1@example.com>', 'In-Reply-To': '<q1@example.com>' }, '네, 두 대까지 됩니다.');
  assert.deepEqual(fromThread(box, { id: 't1', messages: [ask, mine] }).sentMail, ['<a1@example.com>']);
  // 우리가 답하기 전에 이어서 온 글은 함께 주고, 답한 뒤에 온 글에는 앞 글을 붙이지 않는다
  const more = (id, at) => mail(id, at, ['INBOX'], { From: 'Seoyeon <seoyeon@example.com>', To: box.label, Subject: 'Re: 문의', 'Message-ID': '<' + id + '@example.com>', 'In-Reply-To': '<q1@example.com>', 'Reply-To': 'Seoyeon <me@example.com>' }, '몇 시까지 여나요?');
  assert.deepEqual(fromThread(box, { id: 't1', messages: [ask, more('m3', 1500)] }).words.map(w => w.id), ['m1', 'm3']);
  assert.deepEqual(fromThread(box, { id: 't1', messages: [ask, mine, more('m4', 3000)] }).words.map(w => w.id), ['m4']);
});
