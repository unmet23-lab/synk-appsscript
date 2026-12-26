'use strict';
// 답장 한 통 보내기. 가짜 서버만 쓴다. 가장 중요한 약속은 「보냈다, 안 보냈다, 모른다」가 실제와 같은 것이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const { deliver, SERVERS } = require('../src/estimate-smtp.cjs');
const { fakeSmtp, USER, ADDRESS, PASSWORD } = require('./fixtures/fake-mail.cjs');

const account = { user: USER, password: PASSWORD };
const DATA = 'From: ' + ADDRESS + '\r\nTo: guest@example.com\r\nSubject: hi\r\n\r\nhello\r\n.hidden dot\r\n';
const send = (server, more = {}) => deliver({ account, from: ADDRESS, to: 'guest@example.com', data: DATA, connect: server.connect, wait: { connect: 300, reply: 300, final: 300 }, ...more });

test('서버가 받았다고 답한 글만 보냈다고 한다. 줄 앞의 점은 그대로 도착하고 비밀번호는 기록에 남지 않는다', async () => {
  for (const ways of ['PLAIN LOGIN', 'LOGIN']) for (const chunk of [1, 7, 4096]) {
    const server = fakeSmtp({ ways, chunk }), marks = [];
    assert.deepEqual(await send(server, { beforeData: () => { marks.push(server.took.length); } }), { state: 'sent' });
    assert.deepEqual(marks, [0], '글을 넘기기 앞에 한 번 적는다');
    assert.equal(server.mails.length, 1);
    assert.equal(server.mails[0].from, ADDRESS);
    assert.deepEqual(server.mails[0].to, ['guest@example.com']);
    assert.equal(server.mails[0].data, DATA);
    assert.doesNotMatch(server.log.join(' '), new RegExp(PASSWORD));
  }
  assert.deepEqual({ ...SERVERS.naver }, { host: 'smtp.naver.com', port: 465 });
});

test('글을 넘기기 전의 실패는 모두 「안 보냈다」이고 까닭을 가른다', async () => {
  const cases = [
    [{ on: { greeting: '554 no service' } }, 'MAIL_PROVIDER', false],
    [{ on: { greeting: 'drop' } }, 'MAIL_NETWORK', true],
    [{ on: { greeting: 'silent' } }, 'MAIL_TIMEOUT', true],
    [{ on: { ehlo: '502 no' } }, 'MAIL_PROVIDER', false],
    [{ ways: 'CRAM-MD5' }, 'MAIL_PROVIDER', false],
    [{ password: 'changed' }, 'MAIL_AUTH', false],
    [{ on: { auth: '454 4.7.0 later' } }, 'MAIL_BUSY', true],
    [{ on: { from: '553 sender' } }, 'MAIL_SENDER', false],
    [{ on: { rcpt: '550 5.1.1 no such user' } }, 'MAIL_RECIPIENT', false],
    [{ on: { rcpt: '451 greylisted' } }, 'MAIL_BUSY', true],
    [{ on: { data: '554 no' } }, 'MAIL_REFUSED', false],
    [{ on: { rcpt: 'drop' } }, 'MAIL_NETWORK', true],
    [{ secure: false }, 'MAIL_TLS', false],
    [{ on: { ehlo: 'not a reply' } }, 'MAIL_PROVIDER', false],
    [{ on: { rcpt: '2500 OK' } }, 'MAIL_PROVIDER', false],
  ];
  for (const [options, code, later] of cases) {
    const server = fakeSmtp(options);
    let marked = 0;
    assert.deepEqual(await send(server, { beforeData: () => { marked++; } }), { state: 'failed', code, later }, JSON.stringify(options));
    assert.equal(server.took.length, 0);
    assert.equal(marked, 0, '넘기지 않은 글을 넘기는 중이라고 적지 않는다');
  }
  const offline = { connect: async () => { throw Error('no network'); } };
  assert.deepEqual(await send(offline), { state: 'failed', code: 'MAIL_NETWORK', later: true });
});

test('글을 넘긴 뒤 끊기거나 답이 없으면 모른다고 한다. 서버가 거절한 것은 안 보낸 것이다', async () => {
  for (const content of ['drop', 'silent', 'what is this', '354 go on', '2500 ERROR', '250OK']) assert.deepEqual(await send(fakeSmtp({ on: { content } })), { state: 'unknown' }, content);
  assert.deepEqual(await send(fakeSmtp({ on: { content: '554 spam' } })), { state: 'failed', code: 'MAIL_REFUSED', later: false });
  assert.deepEqual(await send(fakeSmtp({ on: { content: '452 full' } })), { state: 'failed', code: 'MAIL_BUSY', later: true });
  assert.deepEqual(await send(fakeSmtp({ on: { content: '250' } })), { state: 'sent' }, '말 없이 수만 적은 답도 답이다');
});

test('넘기는 중이라고 적지 못하면 글을 넘기지 않는다', async () => {
  const server = fakeSmtp();
  assert.deepEqual(await send(server, { beforeData: async () => { throw Error('disk full'); } }), { state: 'failed', code: 'NOT_RECORDED', later: false });
  assert.equal(server.took.length, 0);
});

test('묻지 않은 답이 섞여 와도 그것을 「받았다」로 읽지 않는다', async () => {
  // 받는 사람 확인 뒤에 250이 하나 더 왔다. 남은 250을 마지막 답으로 읽으면 넘기지도 않은 글을 보냈다고 하게 된다
  const extra = fakeSmtp({ on: { rcpt: '250 OK\r\n250 OK' }, chunk: 4096 });
  const got = await send(extra);
  assert.equal(got.state, 'failed');
  assert.equal(extra.took.length, 0);
  // 적는 동안 서버가 닫겠다고 했다
  let close;
  const closing = fakeSmtp({ on: { data: ({ sock }) => { sock.feed('354 go\r\n'); close = () => sock.feed('421 closing\r\n'); } }, chunk: 4096 });
  const late = await send(closing, { beforeData: async () => { close(); await new Promise(r => setTimeout(r, 20)); } });
  assert.deepEqual(late, { state: 'failed', code: 'MAIL_BUSY', later: true });
  assert.equal(closing.took.length, 0);
});

test('그만두기는 넘기기 전에는 안 보낸 것이고, 넘긴 뒤에는 모르는 것이다', async () => {
  const early = new AbortController();
  early.abort();
  assert.deepEqual(await send(fakeSmtp(), { signal: early.signal }), { state: 'failed', code: 'CANCELLED', later: false });
  const mid = new AbortController(), server = fakeSmtp({ on: { rcpt: ({ sock }) => { mid.abort(); sock.feed('250 OK\r\n'); } } });
  assert.deepEqual(await send(server, { signal: mid.signal }), { state: 'failed', code: 'CANCELLED', later: false });
  assert.equal(server.took.length, 0);
  const late = new AbortController();
  assert.deepEqual(await send(fakeSmtp({ on: { content: () => late.abort() } }), { signal: late.signal }), { state: 'unknown' });
});

test('주소나 글에 명령을 끼워 넣지 못한다', async () => {
  const server = fakeSmtp();
  for (const more of [{ to: 'a@example.com>\r\nRCPT TO:<b@example.com' }, { to: 'a b@example.com' }, { to: 'a@b, c@d' }, { to: '손님@example.com' }, { to: '' }, { from: ['x', '@naver.com'].join('\n') }]) {
    assert.deepEqual(await send(server, more), { state: 'failed', code: 'MAIL_ADDRESS', later: false });
  }
  for (const data of ['', 'a\nb', 'a\rb', '한글', 'a\0', 'x'.repeat(300000)]) assert.deepEqual(await send(server, { data }), { state: 'failed', code: 'MAIL_BODY', later: false });
  assert.deepEqual(await send(server, { account: { user: 'a', password: '' } }), { state: 'failed', code: 'MAIL_AUTH', later: false });
  assert.equal(server.connections, 0, '접속하기 앞에서 멈춘다');
});
