'use strict';
/* 자동 답장 비서의 공식 메일 발송(12-04 후속 1번): 발송 동의 스코프, PKCE 루프백, 암호화 저장과 회원 격리, 계정 전환, RFC 2822 헤더 끼워 넣기 차단, Gmail · Outlook 보내기, 토큰 갱신 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createHash, randomBytes, createCipheriv, createDecipheriv} = require('node:crypto');
const S = require('../src/office-auto-reply-mail-send.cjs');
const readonly = require('../src/office-mail-oauth.cjs');

const GMAIL_SEND = 'openid email https://www.googleapis.com/auth/gmail.send';
const GMAIL_READ = 'https://www.googleapis.com/auth/gmail.readonly';
const OUTLOOK_SEND = 'openid profile email offline_access https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.Send';
const CLIENTS = {gmail: {id: '333333-fixture.apps.googleusercontent.com', secret: 'fixture-desktop-value'}, outlook: {id: '11111111-2222-4333-8444-555555555555'}};
const json = (value, status = 200) => new Response(JSON.stringify(value), {status, headers: {'content-type': 'application/json'}});
const A = {synk_user_id: 'owner-1234567890', sessionGeneration: 1}, B = {synk_user_id: 'tester-1234567890', sessionGeneration: 1};
const key = randomBytes(32);
const secrets = {available: () => true,
  encrypt: v => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv), b = Buffer.concat([c.update(v, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), b]); },
  decrypt: b => { const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); }};
const roots = [];
test.after(() => { for (const r of roots) fs.rmSync(r, {recursive: true, force: true}); });
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-send-')); roots.push(d); return d; };

/* 동의는 가짜(authorize)로, 보내기 길은 가짜 fetch로. live는 지금 로그인이다 */
/* fetch를 주지 않으면 바깥으로 나가지 않는 가짜를 쓴다(연결 해제의 Google 철회도 여기로 온다) */
function host({authorize, fetch, clients = CLIENTS, live = A, secret = secrets, io, revoke, authorized, readOnlyClients} = {}) {
  const o = {live, opened: [], userData: tmp(), revoked: []};
  const net = fetch || (async (url, init) => { if (String(url) === S.SEND_ENDPOINTS.gmail.revoke) { o.revoked.push(String(init.body)); return new Response(null, {status: 200}); } throw new Error('no network in tests: ' + url); });
  o.send = S.createAutoReplyMailSend({userData: o.userData, secrets: secret, current: () => o.live, clients: async () => clients, openExternal: async u => { o.opened.push(u); },
    authorize: authorize || (async ({provider}) => ({address: provider === 'gmail' ? 'office@example.test' : 'desk@example.test', subject: provider + '-subject', refreshToken: 'refresh-' + provider + '-secret', scope: provider === 'gmail' ? GMAIL_SEND : OUTLOOK_SEND})),
    fetch: net, now: () => Date.UTC(2026, 11, 4), io, ...(revoke ? {revoke} : {}), ...(authorized ? {authorized} : {}), ...(readOnlyClients ? {readOnlyClients} : {})});
  return o;
}
const T0 = Date.UTC(2026, 11, 4);
const FROM = {gmail: 'office@example.test', outlook: 'desk@example.test'};
const msg = (provider = 'gmail', extra = {}) => ({provider, fromAddress: FROM[provider], to: 'guest@example.com', subject: '답장', body: '글', ...extra});

test('스코프: 발송 동의만 받고, 읽기 스코프만 있거나 다른 스코프가 섞이면 거절한다', () => {
  S.checkedSendScopes('gmail', GMAIL_SEND);
  S.checkedSendScopes('gmail', 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/gmail.send');
  S.checkedSendScopes('outlook', OUTLOOK_SEND);
  S.checkedSendScopes('outlook', 'Mail.Send User.Read openid profile email');
  S.checkedSendScopes('outlook', 'offline_access https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.Send');
  for (const [p, scope] of [['gmail', 'openid email ' + GMAIL_READ], ['gmail', GMAIL_SEND + ' ' + GMAIL_READ], ['gmail', GMAIL_SEND + ' https://www.googleapis.com/auth/gmail.modify'],
    ['gmail', 'https://www.googleapis.com/auth/gmail.send'], ['gmail', ''], ['outlook', 'offline_access User.Read Mail.Read'], ['outlook', OUTLOOK_SEND + ' Mail.ReadWrite'],
    ['outlook', 'Mail.Send'], ['yahoo', GMAIL_SEND], ['gmail', undefined]])
    assert.throws(() => S.checkedSendScopes(p, scope), {code: 'MAIL_SCOPE'}, p + ' ' + scope);
  // 읽기 전용 메일의 검사는 그대로 발송 스코프를 받지 않는다
  assert.throws(() => readonly.checkedScopes('gmail', GMAIL_SEND), {code: 'MAIL_SCOPE'});
  readonly.checkedScopes('gmail', 'openid email ' + GMAIL_READ);
});

test('Gmail 동의: PKCE S256 · state · 127.0.0.1 루프백으로 발송 스코프만 받고, userinfo로 메일함 주인을 확인한다', async () => {
  let auth; const requests = [];
  const open = async raw => {
    auth = new URL(raw); const back = new URL(auth.searchParams.get('redirect_uri'));
    assert.equal(auth.origin, 'https://accounts.google.com');
    assert.equal(auth.searchParams.get('scope'), GMAIL_SEND);
    assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(back.hostname, '127.0.0.1');
    const wrong = new URL(back); wrong.searchParams.set('state', 'wrong'); wrong.searchParams.set('code', 'stolen');
    const bad = await fetch(wrong);
    assert.equal(bad.status, 400);
    assert.match(bad.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(bad.headers.get('cache-control'), 'no-store');
    back.searchParams.set('code', 'test-code'); back.searchParams.set('state', auth.searchParams.get('state'));
    assert.equal((await fetch(back)).status, 200);
  };
  const net = async (url, init) => {
    requests.push(String(url)); assert.equal(init.redirect, 'error');
    if (requests.length === 1) {
      const form = new URLSearchParams(init.body);
      assert.equal(createHash('sha256').update(form.get('code_verifier')).digest('base64url'), auth.searchParams.get('code_challenge'));
      return json({access_token: 'a', refresh_token: 'r', scope: GMAIL_SEND, token_type: 'Bearer'});
    }
    return json({email_verified: true, email: 'office@example.test', sub: 'google-sub'});
  };
  const got = await S.authorizeSend({provider: 'gmail', client: CLIENTS.gmail, open, fetch: net});
  assert.deepEqual([got.address, got.subject, got.refreshToken, got.scope], ['office@example.test', 'google-sub', 'r', GMAIL_SEND]);
  assert.deepEqual(requests, ['https://oauth2.googleapis.com/token', 'https://openidconnect.googleapis.com/v1/userinfo'], 'Gmail 프로필(읽기 권한)은 묻지 않는다');
  // 읽기 스코프만 돌려준 동의는 발송 연결이 아니다
  const readOnly = async u => String(u).includes('token') ? json({access_token: 'a', refresh_token: 'r', scope: 'openid email ' + GMAIL_READ, token_type: 'Bearer'}) : assert.fail('no identity call');
  const pass = async raw => { const u = new URL(raw), b = new URL(u.searchParams.get('redirect_uri')); b.searchParams.set('code', 'c'); b.searchParams.set('state', u.searchParams.get('state')); await fetch(b); };
  await assert.rejects(S.authorizeSend({provider: 'gmail', client: CLIENTS.gmail, open: pass, fetch: readOnly}), {code: 'MAIL_SCOPE'});
});

test('Outlook 동의: localhost 루프백, Mail.Send 스코프를 다시 적어 교환하고 /me로 주인을 확인한다', async () => {
  const requests = [];
  const open = async raw => { const u = new URL(raw), b = new URL(u.searchParams.get('redirect_uri')); assert.equal(b.hostname, 'localhost'); assert.equal(u.searchParams.get('scope'), OUTLOOK_SEND);
    b.searchParams.set('code', 'c'); b.searchParams.set('state', u.searchParams.get('state')); const r = await fetch(b); assert.equal(r.status, 200); };
  const net = async (url, init) => {
    requests.push(String(url));
    if (requests.length === 1) { assert.equal(new URLSearchParams(init.body).get('scope'), OUTLOOK_SEND); return json({access_token: 'a', refresh_token: 'r', scope: 'Mail.Send User.Read profile openid email', token_type: 'Bearer'}); }
    return json({id: 'graph-id', mail: 'desk@example.test'});
  };
  const got = await S.authorizeSend({provider: 'outlook', client: CLIENTS.outlook, open, fetch: net});
  assert.deepEqual([got.address, got.subject], ['desk@example.test', 'graph-id']);
});

test('동의 창: 기다리는 시간이 지나거나 신호로 멈추면 토큰을 묻지 않는다', async () => {
  await assert.rejects(S.authorizeSend({provider: 'gmail', client: CLIENTS.gmail, open: async () => {}, fetch: () => assert.fail('token'), timeoutMs: 30}), {code: 'MAIL_TIMEOUT'});
  const c = new AbortController();
  await assert.rejects(S.authorizeSend({provider: 'gmail', client: CLIENTS.gmail, open: async () => { setTimeout(() => c.abort(), 5); }, fetch: () => assert.fail('token'), signal: c.signal}), {code: 'MAIL_CANCELLED'});
  await assert.rejects(S.authorizeSend({provider: 'gmail', client: null, open: async () => {}}), {code: 'MAIL_CONFIG'});
});

test('저장: 회원 폴더의 send-grants.enc에 암호화해 넣고, 화면에는 토큰 없이 제공자 · 주소 · 시각만 준다', async () => {
  const o = host();
  assert.deepEqual(await o.send.connect(A, 'gmail'), {ok: true, provider: 'gmail', address: 'office@example.test'});
  const file = path.join(o.userData, 'OfficeAutoReplyMail', A.synk_user_id, 'send-grants.enc');
  const bytes = fs.readFileSync(file);
  assert.ok(!bytes.includes('refresh-gmail-secret') && !bytes.includes('office@example.test'), '평문으로 남지 않는다');
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['send-grants.enc'], '임시 파일이 남지 않는다');
  const s = await o.send.status(A);
  assert.deepEqual(s, {ok: true, configured: {gmail: true, outlook: true}, connections: [{provider: 'gmail', address: 'office@example.test', connectedAt: Date.UTC(2026, 11, 4), reconnect: false}]});
  assert.doesNotMatch(JSON.stringify(s), /refresh|secret|token/i);
  // 다른 회원은 이 연결을 보지 못한다
  o.live = B;
  assert.deepEqual((await o.send.status(B)).connections, []);
  assert.deepEqual(await o.send.status(A), {ok: false, code: 'AUTH_CHANGED'}, '지금 로그인이 아닌 계정으로는 묻지 못한다');
  // 읽기 전용 메일 연결 폴더는 건드리지 않는다
  assert.ok(!fs.existsSync(path.join(o.userData, 'OfficeMail')));
});

test('저장: 암호화를 쓸 수 없거나 OAuth 설정이 없으면 정직하게 알린다', async () => {
  assert.deepEqual(await host({secret: {...secrets, available: () => false}}).send.connect(A, 'gmail'), {ok: false, code: 'MAIL_STORAGE'});
  const none = host({clients: {}});
  assert.deepEqual(await none.send.connect(A, 'gmail'), {ok: false, code: 'MAIL_CONFIG'});
  assert.deepEqual((await none.send.status(A)).configured, {gmail: false, outlook: false});
  assert.deepEqual(await host().send.connect(A, 'yahoo'), {ok: false, code: 'MAIL_CONFIG'});
});

test('저장: 발송 폴더가 정션 · 심링크로 바뀌어 있으면 읽지도 쓰지도 않는다', async () => {
  const o = host(), outside = tmp();
  fs.symlinkSync(outside, path.join(o.userData, 'OfficeAutoReplyMail'), 'junction');
  assert.deepEqual(await o.send.connect(A, 'gmail'), {ok: false, code: 'MAIL_STORAGE'});
  assert.deepEqual(fs.readdirSync(outside), [], '바깥 폴더에 아무것도 쓰지 않았다');
  assert.deepEqual(await o.send.status(A), {ok: false, code: 'MAIL_STORAGE'});
});

test('계정 전환: 동의를 기다리는 동안 로그인이 바뀌면 바로 멈추고 저장하지 않는다', async () => {
  let started;
  const ready = new Promise(r => { started = r; });
  const o = host({authorize: ({signal}) => new Promise((_, reject) => { started(); signal.addEventListener('abort', () => reject(Object.assign(new Error('x'), {code: 'MAIL_CANCELLED'}))); })});
  const pending = o.send.connect(A, 'gmail');
  await ready;
  o.live = B; o.send.accountChanged(B);
  assert.deepEqual(await pending, {ok: false, code: 'AUTH_CHANGED'});
  assert.ok(!fs.existsSync(path.join(o.userData, 'OfficeAutoReplyMail', A.synk_user_id, 'send-grants.enc')));
});

test('RFC 2822: 받는 사람 · 제목의 줄바꿈과 제어 글자, 여러 주소를 막아 헤더 끼워 넣기를 차단한다', () => {
  const ok = {from: 'office@example.test', to: 'guest@example.com', subject: '강의 문의 답장', body: '안녕하세요.\n확인 후 안내해 드리겠습니다.'};
  for (const to of ['guest@example.com\r\nBcc: spy@evil.test', 'guest@example.com\nBcc: spy@evil.test', 'a@example.com, b@example.com', 'a@example.com;b@example.com', '김손님 <guest@example.com>',
    'guest@example.com ', 'guest@@example.com', '@example.com', 'guest@localhost', 'guest@example', 'gu est@example.com', 'a'.repeat(250) + '@example.com', '', 'guest@example.com' + String.fromCharCode(0)])
    assert.throws(() => S.encodeRfc2822({...ok, to}), {code: 'MAIL_ADDRESS'}, JSON.stringify(to));
  for (const subject of ['제목\r\nBcc: spy@evil.test', '제목\nX-Evil: 1', '제목' + String.fromCharCode(0), '가'.repeat(201), '  ', '제목' + String.fromCharCode(0x2028) + 'Bcc: x@y.z'])
    assert.throws(() => S.encodeRfc2822({...ok, subject}), {code: 'MAIL_SUBJECT'}, JSON.stringify(subject));
  for (const body of ['가'.repeat(3001), ' ', 'a' + String.fromCharCode(0) + 'b']) assert.throws(() => S.encodeRfc2822({...ok, body}), {code: 'MAIL_BODY'});
  assert.throws(() => S.encodeRfc2822({...ok, from: 'office@example.test\r\nBcc: x@y.z'}), {code: 'MAIL_ADDRESS'});
  const raw = S.encodeRfc2822({...ok, subject: '가'.repeat(200), body: '첫 줄\n둘째 줄\r\n셋째 줄'});
  const [head, body] = raw.split('\r\n\r\n');
  const names = head.split('\r\n').filter(l => !l.startsWith(' ')).map(l => l.split(':')[0]);
  assert.deepEqual(names, ['From', 'To', 'Subject', 'Date', 'MIME-Version', 'Content-Type', 'Content-Transfer-Encoding'], '헤더는 정해진 일곱 줄뿐이다');
  assert.ok(head.split('\r\n').every(l => l.length <= 78), '접은 헤더 한 줄은 78자를 넘지 않는다');
  assert.match(head, /Content-Type: text\/plain; charset="UTF-8"/);
  const subject = head.split('\r\n').filter(l => l.startsWith('Subject') || l.startsWith(' ')).map(l => l.replace(/^Subject: /, '').trim()).map(w => /^=\?UTF-8\?B\?(.*)\?=$/.exec(w)[1]).map(b => Buffer.from(b, 'base64').toString('utf8')).join('');
  assert.equal(subject, '가'.repeat(200));
  assert.equal(Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8'), '첫 줄\r\n둘째 줄\r\n셋째 줄', '본문은 CRLF로 맞춘 뒤 base64로 싼다');
  assert.equal(S.encodeSubject('Re: hello'), 'Re: hello');
});

/* 보내기 길의 가짜 서버: 토큰 갱신, 주인 확인, 보내기 */
function mailServer(provider, {sub = provider + '-subject', address, scope, sendStatus = 200, refreshError = null, rotate = false} = {}) {
  const seen = [];
  const fetch = async (url, init = {}) => {
    const u = String(url); seen.push({url: u, init});
    if (u.includes('token')) {
      if (refreshError) return json({error: refreshError}, 400);
      return json({access_token: 'fresh-access', token_type: 'Bearer', scope: scope ?? (provider === 'gmail' ? GMAIL_SEND : 'Mail.Send User.Read openid profile email'), ...(rotate ? {refresh_token: 'rotated-refresh'} : {})});
    }
    if (u === S.SEND_ENDPOINTS.gmail.revoke) return new Response(null, {status: 200});
    if (u.includes('userinfo')) return json({email_verified: true, email: address ?? 'office@example.test', sub});
    if (u.includes('/me?')) return json({id: sub, mail: address ?? 'desk@example.test'});
    if (u.endsWith('/messages/send')) return json({id: 'gmail-message-1', threadId: 't1'}, sendStatus);
    if (u.endsWith('/me/sendMail')) return new Response(null, {status: sendStatus === 200 ? 202 : sendStatus});
    throw new Error('unexpected ' + u);
  };
  return {fetch, seen};
}

test('Gmail 보내기: 저장한 동의로 새 토큰을 받고 base64url RFC 2822 글을 messages/send로 보낸다', async () => {
  const srv = mailServer('gmail'), o = host({fetch: srv.fetch});
  await o.send.connect(A, 'gmail');
  const r = await o.send.sendMessage(A, msg('gmail', {subject: '강의 문의 답장', body: '안녕하세요.\n확인 후 안내해 드리겠습니다.'}));
  assert.deepEqual(r, {ok: true, provider: 'gmail', messageId: 'gmail-message-1', dispatched: true});
  const post = srv.seen.find(x => x.url === 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  assert.equal(post.init.method, 'POST');
  assert.equal(post.init.headers.Authorization, 'Bearer fresh-access');
  const {raw} = JSON.parse(post.init.body);
  assert.match(raw, /^[A-Za-z0-9_-]+$/, 'base64url');
  const mail = Buffer.from(raw, 'base64url').toString('utf8');
  assert.match(mail, /^From: office@example\.test\r\nTo: guest@example\.com\r\nSubject: =\?UTF-8\?B\?/);
  assert.equal(new URLSearchParams(srv.seen[0].init.body).get('refresh_token'), 'refresh-gmail-secret');
  // 헤더를 어기는 받는 사람은 토큰을 받기 전에 멈춘다
  const before = srv.seen.length;
  assert.deepEqual(await o.send.sendMessage(A, msg('gmail', {to: 'guest@example.com\r\nBcc: spy@evil.test'})), {ok: false, code: 'MAIL_ADDRESS', dispatched: false});
  assert.equal(srv.seen.length, before);
});

test('손님 글에 잇는 답장: 가게 이름과 앞 글의 번호를 함께 적고, 견적 주소가 붙은 긴 글도 받는다', async () => {
  const srv = mailServer('gmail'), o = host({fetch: srv.fetch});
  await o.send.connect(A, 'gmail');
  const letter = {fromName: '달빛 케이크', messageId: '<a1@example.test>', inReplyTo: '<q1@example.com>', references: ['<q0@example.com>'], most: 6200};
  const body = '네, 가능합니다.\n' + '가'.repeat(4000);
  assert.deepEqual(await o.send.sendMessage(A, msg('gmail', {body})), {ok: false, code: 'MAIL_BODY', dispatched: false});
  assert.equal((await o.send.sendMessage(A, msg('gmail', {body, letter}))).messageId, 'gmail-message-1');
  const post = srv.seen.find(x => x.url.endsWith('/messages/send')), mail = Buffer.from(JSON.parse(post.init.body).raw, 'base64url').toString('utf8');
  assert.match(mail, /^From: =\?UTF-8\?B\?[^\r]+\r\n <office@example\.test>\r\n/);
  assert.match(mail, /\r\nMessage-ID: <a1@example\.test>\r\nIn-Reply-To: <q1@example\.com>\r\nReferences: <q0@example\.com>\r\n <q1@example\.com>\r\n/);
  // 메일 번호의 꼴이 아닌 것은 적지 않는다
  await o.send.sendMessage(A, msg('gmail', {letter: {...letter, inReplyTo: '<abc>', references: ['<abc>', '<q0@example.com>']}}));
  const next = Buffer.from(JSON.parse(srv.seen.findLast(x => x.url.endsWith('/messages/send')).init.body).raw, 'base64url').toString('utf8');
  assert.match(next, /\r\nMessage-ID: <a1@example\.test>\r\nReferences: <q0@example\.com>\r\n/);
  assert.doesNotMatch(next, /In-Reply-To|<abc>/);
});

test('Outlook 보내기: Graph sendMail에 정해진 JSON을 보내고 202 빈 답을 성공으로 받는다', async () => {
  const srv = mailServer('outlook'), o = host({fetch: srv.fetch});
  await o.send.connect(A, 'outlook');
  assert.deepEqual(await o.send.sendMessage(A, msg('outlook', {body: '첫 줄\r\n둘째 줄'})), {ok: true, provider: 'outlook', messageId: '', dispatched: true});
  const post = srv.seen.find(x => x.url === 'https://graph.microsoft.com/v1.0/me/sendMail');
  assert.deepEqual(JSON.parse(post.init.body), {message: {subject: '답장', body: {contentType: 'Text', content: '첫 줄\n둘째 줄'}, toRecipients: [{emailAddress: {address: 'guest@example.com'}}]}, saveToSentItems: true});
  assert.deepEqual(await o.send.sendMessage(A, msg('gmail')), {ok: false, code: 'MAIL_NOT_CONNECTED', dispatched: false}, 'Outlook만 연결돼 있어도 Gmail로 물러나지 않는다');
});

test('토큰 갱신: 새 refreshToken은 암호화해 바꿔 두고, 메일함 주인이 바뀌면 보내지 않으며, 끊긴 동의는 다시 연결로 표시한다', async () => {
  const rot = mailServer('gmail', {rotate: true}), o = host({fetch: rot.fetch});
  await o.send.connect(A, 'gmail');
  await o.send.sendMessage(A, msg());
  const stored = JSON.parse(secrets.decrypt(fs.readFileSync(path.join(o.userData, 'OfficeAutoReplyMail', A.synk_user_id, 'send-grants.enc'))));
  assert.equal(stored.links.gmail.refreshToken, 'rotated-refresh');

  const changed = mailServer('gmail', {sub: 'someone-else'}), c = host({fetch: changed.fetch});
  await c.send.connect(A, 'gmail');
  assert.deepEqual(await c.send.sendMessage(A, msg()), {ok: false, code: 'MAIL_CHANGED', dispatched: false});
  assert.ok(!changed.seen.some(x => x.url.endsWith('/messages/send')), '주인이 바뀐 메일함으로는 보내지 않는다');
  const moved = mailServer('gmail', {address: 'other@example.test'}), m = host({fetch: moved.fetch});
  await m.send.connect(A, 'gmail');
  assert.deepEqual(await m.send.sendMessage(A, msg()), {ok: false, code: 'MAIL_CHANGED', dispatched: false});

  const gone = mailServer('gmail', {refreshError: 'invalid_grant'}), g = host({fetch: gone.fetch});
  await g.send.connect(A, 'gmail');
  assert.deepEqual(await g.send.sendMessage(A, msg()), {ok: false, code: 'MAIL_RECONNECT', dispatched: false, reconnectMarked: true, fromAddress: 'office@example.test', connectedAt: T0});
  assert.equal((await g.send.status(A)).connections[0].reconnect, true);
  assert.deepEqual(await g.send.sendMessage(A, msg()), {ok: false, code: 'MAIL_RECONNECT', dispatched: false, reconnectMarked: true, fromAddress: 'office@example.test', connectedAt: T0}, '다시 연결하기 전에는 보내지 않는다');

  const wide = mailServer('gmail', {scope: GMAIL_SEND + ' ' + GMAIL_READ}), w = host({fetch: wide.fetch});
  await w.send.connect(A, 'gmail');
  assert.deepEqual(await w.send.sendMessage(A, msg()), {ok: false, code: 'MAIL_SCOPE', dispatched: false});
  const denied = mailServer('gmail', {sendStatus: 401}), d = host({fetch: denied.fetch});
  await d.send.connect(A, 'gmail');
  assert.deepEqual(await d.send.sendMessage(A, msg()), {ok: false, code: 'MAIL_RECONNECT', dispatched: true, refused: true, reconnectMarked: true, fromAddress: 'office@example.test', connectedAt: T0});
});

test('계정 전환: 보내는 중에 로그인이 바뀌면 바로 멈추고 보내지 않는다', async () => {
  let release;
  const gate = new Promise(r => { release = r; });
  const base = mailServer('gmail'), posts = [];
  const fetch = async (url, init) => {
    if (String(url).includes('token')) { await new Promise((resolve, reject) => { init.signal.addEventListener('abort', () => reject(new Error('aborted'))); release(); }); }
    if (String(url).endsWith('/messages/send')) posts.push(url);
    return base.fetch(url, init);
  };
  const o = host({fetch});
  await o.send.connect(A, 'gmail');
  const pending = o.send.sendMessage(A, msg());
  await gate;
  o.live = B; o.send.accountChanged(B);
  assert.deepEqual(await pending, {ok: false, code: 'AUTH_CHANGED', dispatched: false});
  assert.equal(posts.length, 0);
});

test('연결 해제: 그 제공자의 동의만 지우고 다른 연결과 다른 회원은 그대로다', async () => {
  const o = host();
  await o.send.connect(A, 'gmail'); await o.send.connect(A, 'outlook');
  assert.deepEqual(await o.send.disconnect(A, 'gmail'), {ok: true, provider: 'gmail', providerRevoked: true, notice: S.REVOKE_NOTE.gmailDone});
  assert.deepEqual((await o.send.status(A)).connections.map(c => c.provider), ['outlook']);
  assert.deepEqual(await o.send.disconnect(A, 'gmail'), {ok: true, provider: 'gmail', providerRevoked: false, notice: S.REVOKE_NOTE.gmailLeft}, '없는 연결을 지워도 괜찮다');
  await o.send.disconnect(A, 'outlook');
  assert.deepEqual((await o.send.status(A)).connections, []);
});

/* ── 1차 검수(GPT 6.2) 회귀 시험 ── */

test('P1-1: 보내기 요청 바로 앞에 beforeDispatch를 기다리고, 실패하면 요청을 보내지 않는다. 나간 뒤 끊기거나 5xx면 MAIL_SEND_UNCERTAIN이다', async () => {
  // 순서: 토큰 → 주인 확인 → beforeDispatch → 보내기
  const order = [], srv = mailServer('gmail'), o = host({fetch: async (u, i) => { if (String(u).endsWith('/messages/send')) order.push('POST'); return srv.fetch(u, i); }});
  await o.send.connect(A, 'gmail');
  assert.equal((await o.send.sendMessage(A, msg('gmail', {beforeDispatch: async info => { order.push('record'); assert.deepEqual(info, {provider: 'gmail', fromAddress: FROM.gmail}); }}))).ok, true);
  assert.deepEqual(order, ['record', 'POST']);
  // 기록 실패: 요청을 보내지 않고 dispatched false
  const posts = [], f = mailServer('gmail'), n = host({fetch: async (u, i) => { if (String(u).endsWith('/messages/send')) posts.push(u); return f.fetch(u, i); }});
  await n.send.connect(A, 'gmail');
  assert.deepEqual(await n.send.sendMessage(A, msg('gmail', {beforeDispatch: async () => { throw Object.assign(new Error('disk'), {code: 'STORAGE'}); }})), {ok: false, code: 'MAIL_RECORD', dispatched: false});
  assert.equal(posts.length, 0);
  // 5xx와 끊김: 보냈는지 모른다
  for (const make of [() => mailServer('gmail', {sendStatus: 503}).fetch, () => { const b = mailServer('gmail').fetch; return async (u, i) => { if (String(u).endsWith('/messages/send')) throw new TypeError('socket hang up'); return b(u, i); }; }]) {
    const u = host({fetch: make()});
    await u.send.connect(A, 'gmail');
    assert.deepEqual(await u.send.sendMessage(A, msg()), {ok: false, code: 'MAIL_SEND_UNCERTAIN', dispatched: true});
  }
  // 제공자가 분명히 받지 않은 400은 보내지 않은 것이다
  const r = host({fetch: mailServer('gmail', {sendStatus: 400}).fetch});
  await r.send.connect(A, 'gmail');
  assert.deepEqual(await r.send.sendMessage(A, msg()), {ok: false, code: 'MAIL_REJECTED', dispatched: true, refused: true});
});

test('P1-2: 토큰 갱신을 기다리는 동안 연결을 해제하면 세대가 올라 진행 중인 발송이 바로 멈추고 보내지 않는다', async () => {
  let release; const gate = new Promise(r => { release = r; });
  const base = mailServer('gmail'), posts = [];
  const fetch = async (url, init) => {
    const u = String(url);
    if (u.includes('token')) await new Promise((resolve, reject) => { init.signal.addEventListener('abort', () => reject(new Error('aborted'))); release(); });
    if (u.endsWith('/messages/send')) posts.push(u);
    return base.fetch(url, init);
  };
  const o = host({fetch});
  await o.send.connect(A, 'gmail');
  const pending = o.send.sendMessage(A, msg());
  await gate;
  const off = await o.send.disconnect(A, 'gmail');
  assert.equal(off.ok, true);
  assert.deepEqual(await pending, {ok: false, code: 'MAIL_DISCONNECTED', dispatched: false});
  assert.equal(posts.length, 0);
  // 갱신이 끝난 뒤 보내기 앞(기록하는 사이)에 해제돼도 보내지 않는다
  const b2 = mailServer('gmail'), p2 = [], o2 = host({fetch: async (u, i) => { if (String(u).endsWith('/messages/send')) p2.push(u); return b2.fetch(u, i); }});
  await o2.send.connect(A, 'gmail');
  assert.deepEqual(await o2.send.sendMessage(A, msg('gmail', {beforeDispatch: async () => { await o2.send.disconnect(A, 'gmail'); }})), {ok: false, code: 'MAIL_DISCONNECTED', dispatched: false});
  assert.equal(p2.length, 0);
  // 해제 뒤 다시 연결해도(새 grantId) 옛 발송은 이어 가지 않는다
  const b3 = mailServer('gmail'), p3 = [], o3 = host({fetch: async (u, i) => { if (String(u).endsWith('/messages/send')) p3.push(u); return b3.fetch(u, i); }});
  await o3.send.connect(A, 'gmail');
  assert.deepEqual(await o3.send.sendMessage(A, msg('gmail', {beforeDispatch: async () => { await o3.send.disconnect(A, 'gmail'); await o3.send.connect(A, 'gmail'); }})), {ok: false, code: 'MAIL_DISCONNECTED', dispatched: false});
  assert.equal(p3.length, 0);
});

test('P1-3: 제공자와 보내는 주소는 꼭 있어야 하고, 첫 연결로 물러나지 않으며, 저장된 주소와 다르면 MAIL_SENDER_CHANGED다', async () => {
  const srv = mailServer('gmail'), o = host({fetch: srv.fetch});
  await o.send.connect(A, 'gmail');
  assert.deepEqual(await o.send.sendMessage(A, {to: 'guest@example.com', subject: '답장', body: '글', fromAddress: FROM.gmail}), {ok: false, code: 'MAIL_CONFIG', dispatched: false});
  assert.deepEqual(await o.send.sendMessage(A, {provider: 'gmail', to: 'guest@example.com', subject: '답장', body: '글'}), {ok: false, code: 'MAIL_SENDER_CHANGED', dispatched: false});
  assert.deepEqual(await o.send.sendMessage(A, msg('gmail', {fromAddress: 'other@example.test'})), {ok: false, code: 'MAIL_SENDER_CHANGED', dispatched: false});
  assert.deepEqual(await o.send.sendMessage(A, msg('outlook')), {ok: false, code: 'MAIL_NOT_CONNECTED', dispatched: false});
  assert.equal(srv.seen.length, 0, '토큰도 묻지 않았다');
});

test('P1-4: 발송 OAuth 설정은 mail-send-oauth-clients.json과 SYNK_MAIL_SEND_*만 읽고 읽기 전용 설정으로 물러나지 않는다', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'mail-oauth-clients.json'), JSON.stringify({gmail: {clientId: '1-read.apps.googleusercontent.com'}, outlook: {clientId: CLIENTS.outlook.id}}));
  assert.deepEqual(await S.readSendClients(dir, {}), {}, '읽기 전용 설정만 있으면 발송 설정은 없다');
  assert.deepEqual(await S.readSendClients(dir, {SYNK_GOOGLE_CLIENT_ID: '1-x.apps.googleusercontent.com'}), {}, '읽기 전용 환경 변수도 보지 않는다');
  fs.writeFileSync(path.join(dir, 'mail-send-oauth-clients.json'), JSON.stringify({gmail: {clientId: '22-send.apps.googleusercontent.com', clientSecret: 's'}}));
  assert.deepEqual(await S.readSendClients(dir, {}), {gmail: {id: '22-send.apps.googleusercontent.com', secret: 's'}});
  assert.deepEqual(await S.readSendClients(dir, {SYNK_MAIL_SEND_GOOGLE_CLIENT_ID: '33-env.apps.googleusercontent.com', SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID: CLIENTS.outlook.id}),
    {gmail: {id: '33-env.apps.googleusercontent.com', secret: ''}, outlook: {id: CLIENTS.outlook.id}});
});

test('P1-4: Gmail 해제는 Google 철회 주소에 토큰을 폼으로 보내고, 실패해도 이 PC의 연결은 지운다. Outlook은 철회 없이 안내한다', async () => {
  const o = host();
  await o.send.connect(A, 'gmail'); await o.send.connect(A, 'outlook');
  const r = await o.send.disconnect(A, 'gmail');
  assert.deepEqual(r, {ok: true, provider: 'gmail', providerRevoked: true, notice: S.REVOKE_NOTE.gmailDone});
  assert.deepEqual(o.revoked, ['token=refresh-gmail-secret']);
  assert.doesNotMatch(JSON.stringify(r), /refresh-gmail-secret/, '답에 토큰이 없다');
  const out = await o.send.disconnect(A, 'outlook');
  assert.deepEqual(out, {ok: true, provider: 'outlook', providerRevoked: false, notice: S.REVOKE_NOTE.outlook});
  assert.equal(o.revoked.length, 1, 'Outlook은 철회 요청을 보내지 않는다');
  // 철회가 실패해도 지운다
  const down = host({fetch: async () => { throw new TypeError('offline'); }});
  await down.send.connect(A, 'gmail');
  assert.deepEqual(await down.send.disconnect(A, 'gmail'), {ok: true, provider: 'gmail', providerRevoked: false, notice: S.REVOKE_NOTE.gmailLeft});
  assert.deepEqual((await down.send.status(A)).connections, []);
  // 철회 요청의 꼴
  const seen = [];
  assert.equal(await S.revokeGoogle('tok-1', async (u, i) => { seen.push([u, i.method, i.headers['Content-Type'], i.body, i.redirect]); return new Response(null, {status: 200}); }), true);
  assert.deepEqual(seen, [['https://oauth2.googleapis.com/revoke', 'POST', 'application/x-www-form-urlencoded', 'token=tok-1', 'error']]);
  assert.equal(await S.revokeGoogle('tok-1', async () => new Response(null, {status: 400})), false);
});

test('P1-5: Outlook은 요청한 여섯 스코프만 받는다. 읽기 · 파일 스코프가 하나라도 섞이면 거절한다', () => {
  assert.equal(S.SEND_ENDPOINTS.outlook.scope, 'openid profile email offline_access https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.Send');
  const requested = S.SEND_ENDPOINTS.outlook.scope.split(' ').map(x => x.toLowerCase().replace('https://graph.microsoft.com/', ''));
  assert.deepEqual([...requested].sort(), [...S.OUTLOOK_SCOPES].sort(), '요청 = 허용');
  S.checkedSendScopes('outlook', S.SEND_ENDPOINTS.outlook.scope);
  for (const extra of ['Files.Read', 'Mail.Read', 'Mail.ReadBasic', 'Mail.ReadWrite', 'https://graph.microsoft.com/Mail.Read', 'Contacts.Read'])
    assert.throws(() => S.checkedSendScopes('outlook', S.SEND_ENDPOINTS.outlook.scope + ' ' + extra), {code: 'MAIL_SCOPE'}, extra);
  assert.throws(() => S.checkedSendScopes('outlook', 'openid profile email offline_access User.Read'), {code: 'MAIL_SCOPE'}, '발송 스코프가 빠졌다');
});

test('P1-6: 볼트는 연 파일에서만 읽는다. 확인과 열기 사이에 파일이 바뀌거나 하드 링크면 MAIL_STORAGE', async () => {
  const o = host();
  await o.send.connect(A, 'gmail');
  const file = path.join(o.userData, 'OfficeAutoReplyMail', A.synk_user_id, 'send-grants.enc');
  // 이름을 본 뒤 여는 사이에 다른 파일(같은 내용)로 바뀐다. 새 파일은 다른 이름으로 먼저 만들어 그 위로 옮긴다.
  // 지운 뒤 같은 이름으로 다시 쓰면 리눅스(ext4)가 방금 풀린 inode 번호를 그대로 내줘서 dev와 ino로는 바뀐 줄 모른다(12-05 wide-tests desktop).
  const swap = {lstat: fs.promises.lstat, realpath: fs.promises.realpath, mkdir: fs.promises.mkdir,
    open: async (p, flags) => { if (p === file && !swap.done) { swap.done = true; const next = file + '.swap'; fs.writeFileSync(next, fs.readFileSync(file)); fs.renameSync(next, file); } return fs.promises.open(p, flags); }};
  const vault = S.createSendVault(o.userData, secrets, swap);
  await assert.rejects(vault.read(A.synk_user_id), {code: 'MAIL_STORAGE'});
  assert.equal(Object.keys(await S.createSendVault(o.userData, secrets).read(A.synk_user_id)).length, 1, '바뀌지 않으면 그대로 읽는다');
  // 하드 링크
  fs.linkSync(file, path.join(o.userData, 'linked.enc'));
  assert.deepEqual(await o.send.status(A), {ok: false, code: 'MAIL_STORAGE'});
});

test('P1-6: 임시 파일을 만들기 직전에 회원 폴더가 정션으로 바뀌면 이름을 바꾸지 않고 바깥 폴더에 아무것도 남기지 않는다', async () => {
  const o = host();
  await o.send.connect(A, 'gmail');
  const dir = path.join(o.userData, 'OfficeAutoReplyMail', A.synk_user_id), outside = tmp();
  const flags = [];
  const io = {lstat: fs.promises.lstat, open: fs.promises.open, realpath: fs.promises.realpath, mkdir: fs.promises.mkdir,
    openSync: (p, f, mode) => { flags.push(f); if (!io.done) { io.done = true; fs.renameSync(dir, dir + '-moved'); fs.symlinkSync(outside, dir, 'junction'); } return fs.openSync(p, f, mode); }};
  const vault = S.createSendVault(o.userData, secrets, io);
  await assert.rejects(vault.write(A.synk_user_id, {}, () => true), {code: 'MAIL_STORAGE'});
  assert.deepEqual(fs.readdirSync(outside), [], '바깥 폴더에 임시 파일도 남지 않는다');
  assert.ok(fs.existsSync(path.join(dir + '-moved', 'send-grants.enc')), '원래 연결 파일은 그대로다');
  assert.equal(flags[0] & fs.constants.O_EXCL, fs.constants.O_EXCL, '임시 파일은 O_EXCL로 새로 만든다');
  assert.equal(flags[0] & fs.constants.O_CREAT, fs.constants.O_CREAT);
});

test('P2-1: 받는 사람 주소: o\'connor는 받고 연속 점 · 앞뒤 점 · 빈칸 · 꺾쇠는 받지 않는다', () => {
  for (const ok of ["o'connor@example.test", 'first.last+tag@sub.example.co.kr']) assert.equal(S.addressOK(ok), true, ok);
  for (const bad of ['person@example..test', 'person..x@example.test', '.person@example.test', 'person.@example.test', 'person@.example.test', 'person@example.test.', 'a b@example.test', '<a@example.test>', 'a@example.123'])
    assert.equal(S.addressOK(bad), false, bad);
  assert.throws(() => S.encodeRfc2822({to: 'person@example..test', subject: '답장', body: '글'}), {code: 'MAIL_ADDRESS'});
});

test('P2-2 · 2차 P2-3: RFC 2822 글에 Date 헤더를 RFC 5322 숫자 오프셋(+0000)으로 단다', async () => {
  const raw = S.encodeRfc2822({from: 'office@example.test', to: 'guest@example.com', subject: '답장', body: '글', date: Date.UTC(2026, 11, 4, 9, 30)});
  assert.match(raw, /\r\nDate: Fri, 04 Dec 2026 09:30:00 \+0000\r\n/);
  assert.doesNotMatch(raw, /GMT/, '옛 꼴 GMT를 쓰지 않는다');
  // 실제 Gmail 보내기에도 본체의 시각으로 단다
  const srv = mailServer('gmail'), o = host({fetch: srv.fetch});
  await o.send.connect(A, 'gmail');
  await o.send.sendMessage(A, msg());
  const mail = Buffer.from(JSON.parse(srv.seen.find(x => x.url.endsWith('/messages/send')).init.body).raw, 'base64url').toString('utf8');
  assert.match(mail, /\r\nDate: Fri, 04 Dec 2026 00:00:00 \+0000\r\n/);
});

test('P2-3: 보내기 API가 401이면 그 연결을 다시 연결 필요로 표시하고, 다시 연결하면 풀린다', async () => {
  const denied = mailServer('gmail', {sendStatus: 401}), o = host({fetch: denied.fetch});
  await o.send.connect(A, 'gmail');
  assert.equal((await o.send.status(A)).connections[0].reconnect, false);
  assert.deepEqual(await o.send.sendMessage(A, msg()), {ok: false, code: 'MAIL_RECONNECT', dispatched: true, refused: true, reconnectMarked: true, fromAddress: 'office@example.test', connectedAt: T0});
  assert.equal((await o.send.status(A)).connections[0].reconnect, true);
  const stored = JSON.parse(secrets.decrypt(fs.readFileSync(path.join(o.userData, 'OfficeAutoReplyMail', A.synk_user_id, 'send-grants.enc'))));
  assert.equal(stored.links.gmail.needsReconnect, true);
  await o.send.connect(A, 'gmail');
  assert.equal((await o.send.status(A)).connections[0].reconnect, false, '다시 연결하면 풀린다');
});

/* ── 2차 검수(GPT 6.2) 회귀 시험 ── */
const stored = o => JSON.parse(secrets.decrypt(fs.readFileSync(path.join(o.userData, 'OfficeAutoReplyMail', A.synk_user_id, 'send-grants.enc')))).links;
/* 보내기 요청에만 정한 답을 주는 가짜 서버 */
function replyWith(provider, status, body) {
  const base = mailServer(provider), posts = [];
  const fetch = async (u, i) => {
    const url = String(u);
    if (url.endsWith('/messages/send') || url.endsWith('/me/sendMail')) { posts.push(url); return body === undefined ? new Response(null, {status}) : json(body, status); }
    return base.fetch(u, i);
  };
  return {fetch, posts};
}

test('2차 P1-3: 5xx는 본문에 ErrorQuotaExceeded · rateLimitExceeded가 있어도 늘 MAIL_SEND_UNCERTAIN이고, 4xx만 확정 거절(refused)이다', async () => {
  for (const [provider, status, body] of [['outlook', 503, {error: {code: 'ErrorQuotaExceeded', message: 'quota'}}], ['gmail', 503, {error: {code: 503, errors: [{reason: 'rateLimitExceeded'}]}}],
    ['gmail', 500, {error: {code: 500, errors: [{reason: 'userRateLimitExceeded'}]}}], ['outlook', 502, {error: 'invalid_grant'}], ['gmail', 599, undefined]]) {
    const srv = replyWith(provider, status, body), o = host({fetch: srv.fetch});
    await o.send.connect(A, provider);
    assert.deepEqual(await o.send.sendMessage(A, msg(provider)), {ok: false, code: 'MAIL_SEND_UNCERTAIN', dispatched: true}, `${provider} ${status}`);
    assert.equal(srv.posts.length, 1);
    assert.equal(stored(o)[provider].needsReconnect, false, '5xx는 다시 연결 표시도 하지 않는다');
  }
  // 4xx는 제공자가 분명히 받지 않았다고 답한 것이다
  for (const [status, body, code] of [[400, {error: {code: 400}}, 'MAIL_REJECTED'], [404, {error: {code: 404}}, 'MAIL_REJECTED'], [422, {error: {code: 422}}, 'MAIL_REJECTED'],
    [429, {error: {code: 429}}, 'MAIL_LIMIT'], [403, {error: {code: 403, errors: [{reason: 'rateLimitExceeded'}]}}, 'MAIL_LIMIT'], [403, {error: {code: 403}}, 'MAIL_SCOPE']]) {
    const o = host({fetch: replyWith('gmail', status, body).fetch});
    await o.send.connect(A, 'gmail');
    assert.deepEqual(await o.send.sendMessage(A, msg()), {ok: false, code, dispatched: true, refused: true}, String(status));
  }
  // sendRequest 단독: 503 + ErrorQuotaExceeded는 refused가 아니다
  const e = await S.sendRequest(async () => json({error: {code: 'ErrorQuotaExceeded'}}, 503), 'https://graph.microsoft.com/v1.0/me/sendMail', {method: 'POST'}).catch(x => x);
  assert.deepEqual([e.code, e.dispatched, e.refused], ['MAIL_NETWORK', true, false]);
});

test('2차 P1-4: 연결 해제는 부르자마자 그 제공자를 막는다. 권한 확인을 기다리는 사이에 들어온 새 발송은 토큰도 묻지 않고 MAIL_DISCONNECTED다', async () => {
  let hold = false, release, waiting;
  const gate = new Promise(r => { release = r; }), blocked = new Promise(r => { waiting = r; });
  const authorized = async () => { if (hold) { hold = false; waiting(); await gate; } return true; };
  const srv = mailServer('gmail'), o = host({fetch: srv.fetch, authorized});
  await o.send.connect(A, 'gmail');
  hold = true;
  const off = o.send.disconnect(A, 'gmail');
  await blocked; // 해제가 권한 확인을 기다리는 중이다
  assert.deepEqual(await o.send.sendMessage(A, msg()), {ok: false, code: 'MAIL_DISCONNECTED', dispatched: false});
  assert.equal(srv.seen.length, 0, '토큰 갱신도 보내기도 하지 않았다');
  release();
  assert.equal((await off).ok, true);
  assert.deepEqual((await o.send.status(A)).connections, []);
  // 해제가 끝나면 막기가 풀려, 다시 연결한 뒤에는 보낼 수 있다
  await o.send.connect(A, 'gmail');
  assert.equal((await o.send.sendMessage(A, msg())).ok, true);
});

test('2차 P1-4: 마지막 권한 확인을 기다리는 사이에 다시 연결(새 grantId)되면, 기다림 없는 마지막 대조가 잡아 옛 토큰으로 보내지 않는다', async () => {
  let armed = false, release, waiting;
  const gate = new Promise(r => { release = r; }), blocked = new Promise(r => { waiting = r; });
  const authorized = async () => { if (armed) { armed = false; waiting(); await gate; } return true; };
  const srv = mailServer('gmail'), posts = [];
  const o = host({authorized, fetch: async (u, i) => { if (String(u).endsWith('/messages/send')) posts.push(i.headers.Authorization); return srv.fetch(u, i); }});
  await o.send.connect(A, 'gmail');
  const before = stored(o).gmail.grantId;
  // 보내는 중 기록(beforeDispatch)을 마친 다음, 보내기 앞의 권한 확인 한 번을 붙잡는다
  const pending = o.send.sendMessage(A, msg('gmail', {beforeDispatch: async () => { armed = true; }}));
  await blocked;
  await o.send.connect(A, 'gmail'); // 같은 주소로 다시 연결: 세대는 그대로이고 grantId만 바뀐다
  assert.notEqual(stored(o).gmail.grantId, before);
  release();
  assert.deepEqual(await pending, {ok: false, code: 'MAIL_DISCONNECTED', dispatched: false});
  assert.equal(posts.length, 0, '옛 동의의 토큰으로 보내지 않았다');
  // 보내기 요청 바로 앞의 마지막 대조와 fetch 사이에는 await가 없다(소스 순서)
  // 윈도우 작업본(core.autocrlf=true)은 줄끝이 CRLF라 아래 \n 맞대기가 빗나가므로 LF로 맞춰 읽는다(12-05)
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'office-auto-reply-mail-send.cjs'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(src, /await still\(\);\n\s+final\(\);\n\s+dispatched = true;\n\s+const res = await sendRequest\(/);
  assert.doesNotMatch(src.slice(src.indexOf('const final = () => {'), src.indexOf('await guard(a);\n        let fresh;')), /await /, 'final()에는 기다림이 없다');
});

test('2차 P1-5: 발송용 Gmail 앱이 읽기 전용과 같은 Google Cloud 프로젝트면 연결을 거절하고, 해제할 때 Google 철회를 건너뛰어 읽기 연결을 지킨다', async () => {
  assert.equal(S.googleProject('333333-fixture.apps.googleusercontent.com'), '333333');
  assert.equal(S.googleProject('not-a-client'), '');
  assert.equal(S.sameGoogleProject('333333-a.apps.googleusercontent.com', '333333-b.apps.googleusercontent.com'), true);
  assert.equal(S.sameGoogleProject('333333-a.apps.googleusercontent.com', '444444-b.apps.googleusercontent.com'), false);
  assert.equal(S.sameGoogleProject('', ''), false);
  let read = {gmail: {id: '333333-reader.apps.googleusercontent.com', secret: ''}};
  let asked = 0;
  const o = host({readOnlyClients: async () => read, authorize: async ({provider}) => { asked++; return {address: FROM[provider], subject: provider + '-subject', refreshToken: 'refresh-' + provider + '-secret', scope: provider === 'gmail' ? GMAIL_SEND : OUTLOOK_SEND}; }});
  assert.deepEqual(await o.send.connect(A, 'gmail'), {ok: false, code: 'MAIL_CONFIG_PROJECT_SHARED', notice: S.REVOKE_NOTE.projectShared});
  assert.equal(S.REVOKE_NOTE.projectShared, '발송용 Gmail OAuth 앱은 읽기 전용과 다른 Google Cloud 프로젝트로 등록해야 합니다.');
  assert.equal(asked, 0, '동의 창을 열지 않았다');
  assert.equal((await o.send.connect(A, 'outlook')).ok, true, 'Outlook은 상관없다');
  // 다른 프로젝트면 연결된다
  read = {gmail: {id: '444444-reader.apps.googleusercontent.com', secret: ''}};
  assert.equal((await o.send.connect(A, 'gmail')).ok, true);
  // 그 뒤 읽기 전용 앱이 발송과 같은 프로젝트로 바뀌었다: 해제는 이 PC의 연결만 지우고 Google 철회를 하지 않는다
  read = {gmail: {id: '333333-reader.apps.googleusercontent.com', secret: ''}};
  assert.deepEqual(await o.send.disconnect(A, 'gmail'), {ok: true, provider: 'gmail', providerRevoked: false, readKept: true, notice: S.REVOKE_NOTE.gmailShared});
  assert.deepEqual(o.revoked, [], '철회 요청을 보내지 않았다');
  assert.deepEqual((await o.send.status(A)).connections.map(c => c.provider), ['outlook']);
  // 읽기 전용 설정을 읽지 못해도 철회하지 않는다(모르면 읽기 연결 쪽을 지킨다)
  read = {gmail: {id: '444444-reader.apps.googleusercontent.com'}};
  await o.send.connect(A, 'gmail');
  const broken = host({readOnlyClients: async () => { throw new Error('io'); }});
  await broken.send.connect(A, 'gmail');
  assert.deepEqual(await broken.send.disconnect(A, 'gmail'), {ok: true, provider: 'gmail', providerRevoked: false, readKept: true, notice: S.REVOKE_NOTE.gmailShared});
  assert.deepEqual(broken.revoked, []);
  // 다른 프로젝트면 예전처럼 철회한다
  assert.deepEqual(await o.send.disconnect(A, 'gmail'), {ok: true, provider: 'gmail', providerRevoked: true, notice: S.REVOKE_NOTE.gmailDone});
  assert.deepEqual(o.revoked, ['token=refresh-gmail-secret']);
});

test('2차 P1-6: 임시 파일을 연 직후 회원 폴더가 정션이면 암호문을 한 바이트도 쓰지 않고 빈 임시 파일만 지운다', async () => {
  const o = host();
  await o.send.connect(A, 'gmail');
  const dir = path.join(o.userData, 'OfficeAutoReplyMail', A.synk_user_id), outside = tmp();
  const writes = [], removed = [];
  const io = {lstat: fs.promises.lstat, open: fs.promises.open, realpath: fs.promises.realpath, mkdir: fs.promises.mkdir,
    // 임시 파일을 여는 바로 그때 회원 폴더를 바깥 폴더를 가리키는 정션으로 바꾼다(임시 파일은 바깥에 생긴다)
    openSync: (p, f, mode) => { if (!io.done) { io.done = true; fs.renameSync(dir, dir + '-moved'); fs.symlinkSync(outside, dir, 'junction'); } return fs.openSync(p, f, mode); },
    writeFileSync: (...x) => { writes.push('writeFileSync'); return fs.writeFileSync(...x); },
    writeSync: (...x) => { writes.push('writeSync'); return fs.writeSync(...x); },
    unlinkSync: p => { removed.push(fs.statSync(p).size); return fs.unlinkSync(p); }};
  const vault = S.createSendVault(o.userData, secrets, io);
  await assert.rejects(vault.write(A.synk_user_id, {}, () => true), {code: 'MAIL_STORAGE'});
  assert.deepEqual(writes, [], '암호문 쓰기를 한 번도 부르지 않았다');
  assert.deepEqual(removed, [0], '바깥에 생긴 임시 파일은 0바이트인 채 지웠다');
  assert.deepEqual(fs.readdirSync(outside), []);
  // 바뀌지 않은 폴더에는 그대로 쓴다
  const plain = host();
  await plain.send.connect(A, 'gmail');
  const seen = [];
  await S.createSendVault(plain.userData, secrets, {lstat: fs.promises.lstat, open: fs.promises.open, realpath: fs.promises.realpath, mkdir: fs.promises.mkdir,
    writeFileSync: (...x) => { seen.push(1); return fs.writeFileSync(...x); }}).write(A.synk_user_id, {}, () => true);
  assert.equal(seen.length, 1);
});

test('2차 P2-1: 옛 동의로 나간 발송의 401은, 그사이 다시 연결한 새 동의를 다시 연결 필요로 덮지 않는다', async () => {
  const base = mailServer('gmail');
  let o;
  const fetch = async (u, i) => {
    if (String(u).endsWith('/messages/send')) { await o.send.connect(A, 'gmail'); return json({error: {code: 401, status: 'UNAUTHENTICATED'}}, 401); }
    return base.fetch(u, i);
  };
  o = host({fetch});
  await o.send.connect(A, 'gmail');
  const old = stored(o).gmail.grantId;
  assert.deepEqual(await o.send.sendMessage(A, msg()), {ok: false, code: 'MAIL_RECONNECT', dispatched: true, refused: true, reconnectMarked: false, fromAddress: 'office@example.test', connectedAt: T0},
    '3차 P2-1: 볼트를 건드리지 않았으면 reconnectMarked: false');
  const now = stored(o).gmail;
  assert.notEqual(now.grantId, old);
  assert.equal(now.needsReconnect, false, '새 동의에는 표시하지 않는다');
  assert.equal((await o.send.status(A)).connections[0].reconnect, false);
});

/* ── 3차 검수(GPT 6.2) 회귀 시험 ── */
const mailVault = require('../src/office-mail-vault.cjs');

test('3차 P1-1: 실제 office-mail-vault 로더에서 읽기 전용 설정(mail-oauth-clients.json)이 깨져 있으면 Google 철회를 보내지 않고 readKept를 돌려준다', async () => {
  const dir = tmp(), file = path.join(dir, 'mail-oauth-clients.json');
  // 로더의 세 상태
  assert.deepEqual(await mailVault.readGmailClientState(dir), {status: 'absent'}, '파일이 없으면 없음');
  fs.writeFileSync(file, '{"gmail": {"clientId": "123456-reader.apps.googleusercontent.com", ');
  assert.deepEqual(await mailVault.readMailClients(dir), {}, '옛 로더는 깨진 파일도 {}로 준다(없음과 구분되지 않는다)');
  assert.deepEqual(await mailVault.readGmailClientState(dir), {status: 'unknown'}, '깨진 JSON은 모름');
  for (const [text, want] of [['[]', 'unknown'], ['"x"', 'unknown'], ['{"gmail": "x"}', 'unknown'], ['{"gmail": {"clientId": "not-a-client"}}', 'unknown'],
    ['{}', 'absent'], ['{"gmail": {"clientId": ""}}', 'absent'], ['{"outlook": {"clientId": "11111111-2222-4333-8444-555555555555"}}', 'absent']]) {
    fs.writeFileSync(file, text);
    assert.equal((await mailVault.readGmailClientState(dir)).status, want, text);
  }
  fs.writeFileSync(file, '\uFEFF{"gmail": {"clientId": "123456-reader.apps.googleusercontent.com"}}');
  assert.deepEqual(await mailVault.readGmailClientState(dir), {status: 'present', gmailClientId: '123456-reader.apps.googleusercontent.com'});
  assert.deepEqual(await mailVault.readGmailClientState('relative/dir'), {status: 'unknown'});
  // 파일 자리가 폴더이면(읽기 오류) 모름이다
  const odd = tmp(); fs.mkdirSync(path.join(odd, 'mail-oauth-clients.json'));
  assert.deepEqual(await mailVault.readGmailClientState(odd), {status: 'unknown'});

  // 실제 로더 경로로 해제: 깨진 설정이면 철회 요청을 보내지 않는다
  fs.writeFileSync(file, '{"gmail": {"clientId": ');
  const o = host({readOnlyClients: () => mailVault.readGmailClientState(dir)});
  assert.equal((await o.send.connect(A, 'gmail')).ok, true);
  assert.deepEqual(await o.send.disconnect(A, 'gmail'), {ok: true, provider: 'gmail', providerRevoked: false, readKept: true, notice: S.REVOKE_NOTE.gmailShared});
  assert.deepEqual(o.revoked, [], 'Google 철회를 보내지 않았다');
  assert.deepEqual((await o.send.status(A)).connections, [], '이 PC의 연결은 지웠다');
  // 파일이 정말 없을 때만 예전처럼 철회한다
  fs.rmSync(file);
  await o.send.connect(A, 'gmail');
  assert.deepEqual(await o.send.disconnect(A, 'gmail'), {ok: true, provider: 'gmail', providerRevoked: true, notice: S.REVOKE_NOTE.gmailDone});
  assert.deepEqual(o.revoked, ['token=refresh-gmail-secret']);
  // 읽기 전용 앱이 있는데 프로젝트 번호를 견줄 수 없으면(present + 꼴 아님) 철회하지 않는다
  const odd2 = host({readOnlyClients: async () => ({status: 'present', gmailClientId: 'reader-without-project'})});
  await odd2.send.connect(A, 'gmail');
  assert.equal((await odd2.send.disconnect(A, 'gmail')).readKept, true);
  assert.deepEqual(odd2.revoked, []);
  // 옛 꼴의 빈 답({})도 없음으로 보지 않는다
  const legacy = host({readOnlyClients: async () => ({})});
  await legacy.send.connect(A, 'gmail');
  assert.equal((await legacy.send.disconnect(A, 'gmail')).readKept, true);
  assert.deepEqual(legacy.revoked, []);
  // 본체 연결: 런타임은 세 상태 로더를 넘긴다
  const runtime = fs.readFileSync(path.join(__dirname, '..', 'src', 'office-task-runtime.cjs'), 'utf8');
  assert.match(runtime, /readOnlyClients:mailOptions\.readOnlyClients\|\|require\('\.\/office-mail-vault\.cjs'\)\.readGmailClientState/);
});

test('3차 P1-3: 400~499 밖의 실패(HTTP 300 등)는 본문에 ErrorQuotaExceeded가 있어도 refused 없이 MAIL_SEND_UNCERTAIN이다', async () => {
  for (const [provider, status, body] of [['outlook', 300, {error: {code: 'ErrorQuotaExceeded'}}], ['gmail', 302, {error: {code: 302, errors: [{reason: 'rateLimitExceeded'}]}}],
    ['gmail', 399, {error: 'invalid_grant'}], ['outlook', 301, {error: {code: 'ErrorAccessDenied'}}]]) {
    const srv = replyWith(provider, status, body), o = host({fetch: srv.fetch});
    await o.send.connect(A, provider);
    assert.deepEqual(await o.send.sendMessage(A, msg(provider)), {ok: false, code: 'MAIL_SEND_UNCERTAIN', dispatched: true}, `${provider} ${status}`);
    assert.equal(stored(o)[provider].needsReconnect, false, '다시 연결 표시도 하지 않는다');
  }
  const e = await S.sendRequest(async () => json({error: {code: 'ErrorQuotaExceeded'}}, 300), 'https://graph.microsoft.com/v1.0/me/sendMail', {method: 'POST'}).catch(x => x);
  assert.deepEqual([e.code, e.dispatched, e.refused], ['MAIL_NETWORK', true, false]);
  // 400과 499는 그대로 확정 거절이다
  for (const status of [400, 499]) {
    const x = await S.sendRequest(async () => json({error: {code: status}}, status), 'https://graph.microsoft.com/v1.0/me/sendMail', {method: 'POST'}).catch(y => y);
    assert.deepEqual([x.code, x.refused], ['MAIL_REJECTED', true], String(status));
  }
});

test('3차 P2-1: 401 답에는 볼트가 그 연결을 실제로 표시했는지(reconnectMarked)와 그 주소를 싣는다', async () => {
  // 표시한 경우: 볼트에 needsReconnect가 적혔고 reconnectMarked: true
  const denied = mailServer('outlook', {sendStatus: 401}), o = host({fetch: denied.fetch});
  await o.send.connect(A, 'outlook');
  assert.deepEqual(await o.send.sendMessage(A, msg('outlook')), {ok: false, code: 'MAIL_RECONNECT', dispatched: true, refused: true, reconnectMarked: true, fromAddress: 'desk@example.test', connectedAt: T0});
  assert.equal(stored(o).outlook.needsReconnect, true);
  // 볼트에 쓰지 못했으면(저장 실패) 표시하지 않았다고 알린다
  const base = mailServer('gmail');
  let p;
  const fetch = async (u, i) => {
    if (String(u).endsWith('/messages/send')) {
      // 보낸 뒤 401이 오기 전에 볼트 파일 자리를 폴더로 바꿔 표시를 적지 못하게 한다
      const f = path.join(p.userData, 'OfficeAutoReplyMail', A.synk_user_id, 'send-grants.enc');
      fs.rmSync(f); fs.mkdirSync(f);
      return json({error: {code: 401}}, 401);
    }
    return base.fetch(u, i);
  };
  p = host({fetch});
  await p.send.connect(A, 'gmail');
  const r = await p.send.sendMessage(A, msg());
  assert.deepEqual([r.code, r.reconnectMarked, r.fromAddress], ['MAIL_RECONNECT', false, 'office@example.test']);
});

// ───────────── 12-05 패키징 기본값(runtime.mailSend) ─────────────
const BUNDLED = {gmail: {clientId: '777777-bundled.apps.googleusercontent.com', clientSecret: 'bundled-desktop-value'}, outlook: {clientId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'}};

test('12-05 패키징: 환경 변수와 설정 파일이 없으면 runtime.mailSend(bundled)를 쓰고, 환경 변수 → 파일 → 패키징 차례를 제공자마다 지킨다', async () => {
  const dir = tmp();
  assert.deepEqual(await S.readSendClients(dir, {}, BUNDLED),
    {gmail: {id: BUNDLED.gmail.clientId, secret: BUNDLED.gmail.clientSecret}, outlook: {id: BUNDLED.outlook.clientId}}, '아무것도 없으면 패키징 기본값');
  assert.deepEqual(await S.readSendClients(dir, {}, null), {}, '패키징 기본값이 없으면 옛 동작 그대로 빈 설정');
  fs.writeFileSync(path.join(dir, 'mail-send-oauth-clients.json'), JSON.stringify({gmail: {clientId: '22-file.apps.googleusercontent.com', clientSecret: 'f'}}));
  assert.deepEqual(await S.readSendClients(dir, {}, BUNDLED),
    {gmail: {id: '22-file.apps.googleusercontent.com', secret: 'f'}, outlook: {id: BUNDLED.outlook.clientId}}, '파일이 패키징보다 먼저, 파일에 없는 제공자만 패키징');
  assert.deepEqual(await S.readSendClients(dir, {SYNK_MAIL_SEND_GOOGLE_CLIENT_ID: '33-env.apps.googleusercontent.com', SYNK_MAIL_SEND_GOOGLE_CLIENT_SECRET: 'e'}, BUNDLED),
    {gmail: {id: '33-env.apps.googleusercontent.com', secret: 'e'}, outlook: {id: BUNDLED.outlook.clientId}}, '환경 변수가 가장 먼저');
  assert.deepEqual(await S.readSendClients(dir, {SYNK_MAIL_SEND_GOOGLE_CLIENT_ID: '33-env.apps.googleusercontent.com', SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID: CLIENTS.outlook.id}, BUNDLED),
    {gmail: {id: '33-env.apps.googleusercontent.com', secret: ''}, outlook: {id: CLIENTS.outlook.id}}, '둘 다 환경 변수면 파일 · 패키징을 보지 않는다');
  assert.deepEqual(await S.readSendClients('relative/dir', {}, BUNDLED),
    {gmail: {id: BUNDLED.gmail.clientId, secret: BUNDLED.gmail.clientSecret}, outlook: {id: BUNDLED.outlook.clientId}}, '상대 경로 폴더는 건너뛰어도 패키징은 쓴다');
});

test('12-05 패키징: Outlook도 설정 파일이 패키징보다 먼저이고, 파일에 Outlook만 있으면 Gmail은 패키징을 쓴다(2차 검수 GC6)', async () => {
  const dir = tmp();
  const fileOutlook = 'cccccccc-dddd-4eee-8fff-000000000000';
  // 메모장이 붙이는 BOM이 있어도 파일을 읽는다(2차 검수 CB7)
  fs.writeFileSync(path.join(dir, 'mail-send-oauth-clients.json'), '\uFEFF' + JSON.stringify({outlook: {clientId: fileOutlook}}));
  assert.deepEqual(await S.readSendClients(dir, {}, BUNDLED),
    {gmail: {id: BUNDLED.gmail.clientId, secret: BUNDLED.gmail.clientSecret}, outlook: {id: fileOutlook}}, '파일의 Outlook이 패키징 Outlook보다 먼저');
  assert.deepEqual(await S.readSendClients(dir, {SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID: CLIENTS.outlook.id}, BUNDLED),
    {gmail: {id: BUNDLED.gmail.clientId, secret: BUNDLED.gmail.clientSecret}, outlook: {id: CLIENTS.outlook.id}}, '환경 변수의 Outlook이 파일보다 먼저');
  fs.writeFileSync(path.join(dir, 'mail-send-oauth-clients.json'), JSON.stringify({outlook: {clientId: 'not-a-guid'}}));
  assert.deepEqual((await S.readSendClients(dir, {}, BUNDLED)).outlook, {id: BUNDLED.outlook.clientId}, '파일의 Outlook 꼴이 틀리면 패키징으로 간다');
});

test('12-05 패키징: bundled에도 GOOGLE_ID · MS_ID · secret 512자 검증을 똑같이 걸고, 읽기 전용 mail-oauth-clients.json으로 물러나지 않는다', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'mail-oauth-clients.json'), JSON.stringify({gmail: {clientId: '1-read.apps.googleusercontent.com'}, outlook: {clientId: CLIENTS.outlook.id}}));
  assert.deepEqual(await S.readSendClients(dir, {}, {gmail: {clientId: 'not-a-google-id', clientSecret: 's'}, outlook: {clientId: 'not-a-guid'}}), {}, '꼴이 틀린 패키징 값은 버리고 읽기 전용으로 가지 않는다');
  assert.deepEqual(await S.readSendClients(dir, {}, {gmail: {clientId: BUNDLED.gmail.clientId, clientSecret: 'x'.repeat(513)}}), {}, '513자 secret은 거절');
  assert.deepEqual(await S.readSendClients(dir, {}, {gmail: {clientId: BUNDLED.gmail.clientId, clientSecret: 'x'.repeat(512)}}), {gmail: {id: BUNDLED.gmail.clientId, secret: 'x'.repeat(512)}}, '512자는 받는다');
  assert.deepEqual(await S.readSendClients(dir, {}, {gmail: {clientId: BUNDLED.gmail.clientId, clientSecret: 42}}), {}, '글이 아닌 secret은 거절');
  assert.deepEqual(await S.readSendClients(dir, {}, {gmail: {clientId: BUNDLED.gmail.clientId}}), {gmail: {id: BUNDLED.gmail.clientId, secret: ''}}, 'secret이 없으면 빈 글');
  for (const bad of [[BUNDLED], 'gmail', 7, true]) assert.deepEqual(await S.readSendClients(dir, {}, bad), {}, '객체가 아닌 패키징 값은 무시');
  assert.deepEqual(await S.readSendClients(dir, {}, {gmail: {id: BUNDLED.gmail.clientId}}), {}, '내부 꼴({id})이 아니라 runtime.json 꼴({clientId})만 받는다');
});

test('12-05 패키징: 기본 폴더는 Windows %LOCALAPPDATA%, macOS ~/Library/Application Support, 그 밖은 XDG 설정 폴더다', () => {
  assert.equal(S.defaultSendClientDir('win32', {LOCALAPPDATA: 'L:\\Local'}, '/home/x'), path.join('L:\\Local', 'synk', 'solio-office-dev', 'office-access'));
  assert.equal(S.defaultSendClientDir('darwin', {}, '/Users/someone'), path.join('/Users/someone', 'Library', 'Application Support', 'synk', 'solio-office-dev', 'office-access'));
  assert.equal(S.defaultSendClientDir('linux', {XDG_CONFIG_HOME: '/cfg'}, '/home/x'), path.join('/cfg', 'synk', 'solio-office-dev', 'office-access'));
  assert.equal(S.defaultSendClientDir('linux', {}, '/home/x'), path.join('/home/x', '.config', 'synk', 'solio-office-dev', 'office-access'));
});

test('12-05 패키징: bundled로 받은 Gmail 앱도 읽기 전용과 같은 Google Cloud 프로젝트면 separateProject가 연결을 거절한다', async () => {
  const dir = tmp();
  const bundledClients = () => S.readSendClients(dir, {}, BUNDLED);
  let asked = 0;
  const o = host({clients: await bundledClients(), readOnlyClients: async () => ({status: 'present', gmailClientId: '777777-reader.apps.googleusercontent.com'}),
    authorize: async ({provider}) => { asked++; return {address: FROM[provider], subject: provider + '-subject', refreshToken: 'refresh-' + provider + '-secret', scope: provider === 'gmail' ? GMAIL_SEND : OUTLOOK_SEND}; }});
  assert.deepEqual(await o.send.connect(A, 'gmail'), {ok: false, code: 'MAIL_CONFIG_PROJECT_SHARED', notice: S.REVOKE_NOTE.projectShared});
  assert.equal(asked, 0, '같은 프로젝트면 동의 창을 열지 않는다');
  const p = host({clients: await bundledClients(), readOnlyClients: async () => ({status: 'present', gmailClientId: '888888-reader.apps.googleusercontent.com'})});
  const r = await p.send.connect(A, 'gmail');
  assert.equal(r.ok, true, '다른 프로젝트면 패키징 앱으로 연결된다');
  const st = await p.send.status(A);
  assert.deepEqual(st.configured, {gmail: true, outlook: true});
});

test('12-05 빌드: 빌드 환경 변수만 꼴 검증 뒤 runtime.mailSend로 바꾸고, 없으면 null, 틀리면 값 없는 오류로 멈춘다', () => {
  const {mailSendFromEnv} = require('../tools/build-platform-release.cjs');
  assert.equal(mailSendFromEnv({}), null, '변수가 없으면 넣지 않는다');
  assert.equal(mailSendFromEnv({SYNK_MAIL_SEND_GOOGLE_CLIENT_ID: '', SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID: ''}), null);
  assert.deepEqual(mailSendFromEnv({SYNK_MAIL_SEND_GOOGLE_CLIENT_ID: BUNDLED.gmail.clientId, SYNK_MAIL_SEND_GOOGLE_CLIENT_SECRET: 'v', SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID: BUNDLED.outlook.clientId}),
    {gmail: {clientId: BUNDLED.gmail.clientId, clientSecret: 'v'}, outlook: {clientId: BUNDLED.outlook.clientId}});
  assert.deepEqual(mailSendFromEnv({SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID: BUNDLED.outlook.clientId}), {outlook: {clientId: BUNDLED.outlook.clientId}});
  const secretValue = 'leak-check-value';
  for (const env of [{SYNK_MAIL_SEND_GOOGLE_CLIENT_ID: 'bad', SYNK_MAIL_SEND_GOOGLE_CLIENT_SECRET: secretValue}, {SYNK_MAIL_SEND_GOOGLE_CLIENT_SECRET: secretValue},
    {SYNK_MAIL_SEND_GOOGLE_CLIENT_ID: BUNDLED.gmail.clientId, SYNK_MAIL_SEND_GOOGLE_CLIENT_SECRET: 'x'.repeat(513)}, {SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID: secretValue},
    {SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID: 'bad'}]) {
    // 틀린 꼴의 ID('bad')도 오류 글에 옮기지 않는다. 넣은 값 어느 것도 오류 글에 없다(2차 검수 GC5)
    assert.throws(() => mailSendFromEnv(env), e => {
      const msg = String(e.message);
      return !msg.includes(secretValue) && !msg.includes('x'.repeat(20)) && !msg.includes('bad') && Object.values(env).every(v => !msg.includes(v));
    }, '오류 글에 값이 없다');
  }
  /* 패키징 값이 그대로 readSendClients의 셋째 차례로 읽힌다 */
  const built = mailSendFromEnv({SYNK_MAIL_SEND_GOOGLE_CLIENT_ID: BUNDLED.gmail.clientId, SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID: BUNDLED.outlook.clientId});
  return S.readSendClients(tmp(), {}, built).then(c => assert.deepEqual(c, {gmail: {id: BUNDLED.gmail.clientId, secret: ''}, outlook: {id: BUNDLED.outlook.clientId}}));
});

test('12-05 연결: 작업 런타임이 mailOptions.bundledSendClients를 발송 설정 셋째 차례로 넘긴다(소스 대조)', () => {
  // 주석에 남은 옛 줄이나 설명 글에 속지 않게 진짜 JS 파서(acorn)로 주석만 걷어 낸 코드를 대조한다(2차 검수 GC4 · 5차 검수 GA6 · GA12)
  const runtimeSrc = codeWithoutComments(fs.readFileSync(path.join(__dirname, '../src/office-task-runtime.cjs'), 'utf8'));
  assert.match(runtimeSrc, /clients:\(\)=>mailSendModule\.readSendClients\(undefined,process\.env,mailOptions\.bundledSendClients\|\|null\)/);
  const mainSrc = codeWithoutComments(fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8'));
  assert.match(mainSrc, /bundledSendClients:runtime\.mailSend\|\|null/);
  assert.doesNotMatch(codeWithoutComments('// bundledSendClients:runtime.mailSend||null\n/* bundledSendClients:runtime.mailSend||null */x=1;'), /bundledSendClients/, '주석 속 줄은 대조에서 빠진다');
  assert.match(codeWithoutComments('const u="http://a";const r=/\\/\\//;const o={bundledSendClients:runtime.mailSend||null}'), /bundledSendClients:runtime\.mailSend\|\|null/, '문자열 · 정규식 안의 // 는 주석이 아니다');
  const buildSrc = codeWithoutComments(fs.readFileSync(path.join(__dirname, '../tools/build-platform-release.cjs'), 'utf8'));
  assert.match(buildSrc, /const mailSend=mailSendFromEnv\(process\.env\);delete runtime\.mailSend;if\(mailSend\)runtime\.mailSend=mailSend;/);
});

test('5차 GA6 · GA12: 빌드 스크립트의 로그 · 보고서 · 산출 JSON에 runtime · mailSend를 싣지 않는다(acorn 구문 트리로 실제 호출을 대조)', () => {
  const file = path.join(__dirname, '../tools/build-platform-release.cjs');
  const leaks = secretLeaks(fs.readFileSync(file, 'utf8'));
  assert.ok(leaks.jsonCalls >= 4, '빌드 스크립트의 json(…) 호출을 실제로 찾았다: ' + leaks.jsonCalls);
  assert.ok(leaks.reportObjects >= 1, '빌드 보고서 객체를 실제로 찾았다');
  assert.ok(leaks.consoleCalls >= 2, 'console 호출을 실제로 찾았다');
  assert.equal(leaks.runtimeWrites, 2, 'runtime은 stage/runtime.json(앱 안)으로만 쓴다');
  assert.deepEqual(leaks.found, [], '로그 · 보고서 · 산출 폴더 JSON · 오류 글 어디에도 runtime · mailSend · 발송 비밀값이 없다');
  // 같은 검사기가 실제로 새는 길을 잡는다(정규식 · 주석 · 문자열 속 괄호에 속지 않는다)
  const bad = src => secretLeaks(src).found.length;
  assert.equal(bad("json(path.join(out,'a.json'),{ok:true,...runtime});"), 1, '펼침');
  assert.equal(bad("json(path.join(out,'b.json'),Object.assign({},runtime.mailSend));"), 1, '함수 호출 속');
  assert.equal(bad("const report={versions:{desktop:1},mailSend};json(file,report);"), 1, '중첩 객체 뒤 보고서 칸');
  assert.equal(bad("json(path.join(out,'a.json'),name.replace(/\\(/g,''));console.log(runtime);"), 1, '정규식 /\\(/ 뒤의 console.log(runtime)');
  assert.equal(bad("json(path.join(out,'a.json'),s.replace(/[)(]/g,'')/*)*/,x);console.error(JSON.stringify({m:runtime['mailSend']}));"), 1, '문자 클래스 · 주석 뒤의 대괄호 접근');
  assert.equal(bad("json(path.join(stage,'other.json'),runtime);"), 1, 'stage여도 runtime.json이 아니면 막는다');
  assert.equal(bad("assert(ok,'bad secret '+gsecret);"), 1, '오류 글에 비밀값 변수');
  assert.equal(bad("json(path.join(stage,'runtime.json'),runtime);const report={ok:true};console.log(JSON.stringify(report));"), 0, '허용된 길');
  // 6차 GA10: 인자가 셋 이상인 json(…)도 보고, 둘째뿐 아니라 뒤 인자 모두에서 runtime · mailSend · 비밀값 변수를 찾는다
  assert.equal(bad("json(path.join(out,'extra.json'),runtime,undefined);"), 1, '셋째 인자가 있는 json(…, runtime, undefined)');
  assert.equal(bad("json(path.join(out,'extra.json'),{ok:true},runtime.mailSend);"), 1, '셋째 인자에 실린 runtime.mailSend');
  assert.equal(bad("json(path.join(stage,'runtime.json'),runtime,{extra:gsecret});"), 1, 'stage/runtime.json이어도 뒤 인자에 비밀값이 있으면 막는다');
  // 6차 GA11: 멤버 대입(result.report = …)도 보고서로 보고, 비밀을 담은 이름 · 속성 접근이 json(…) 값으로 나가면 잡는다
  assert.equal(bad("result.report={runtime};json(path.join(out,'r.json'),result.report);"), 1, 'result.report = { runtime } 뒤 json(…, result.report)');
  assert.equal(bad("out.report={ok:true};json(path.join(out,'r.json'),out.report);"), 0, '비밀이 없는 멤버 보고서는 통과');
  assert.equal(bad("const result={};result['report']={ok:true,mailSend};"), 1, '계산된 속성 이름 report');
  assert.equal(bad("const extra={cfg:runtime};json(path.join(out,'x.json'),extra);"), 1, '비밀을 담은 변수를 거쳐 json(…)으로');
  assert.equal(bad("box.cfg={m:runtime.mailSend};json(path.join(out,'x.json'),{c:box.cfg});"), 1, '비밀을 담은 속성 접근을 거쳐 json(…)으로');
  assert.equal(bad("const extra={ok:true};json(path.join(out,'x.json'),extra);"), 0, '비밀이 없는 변수는 통과');
});

test('5차 GA6 · GA12: 실제 빌드 스크립트를 발송 비밀값과 함께 돌려도 로그 · 오류 · 남은 파일에 비밀 문자열이 0바이트다', async () => {
  const cp = require('node:child_process');
  const SECRET = 'GOCSPX-TEST-SECRET';
  const script = path.join(__dirname, '../tools/build-platform-release.cjs');
  const {mailSendFromEnv} = require(script);
  // 같은 프로세스: 꼴 검증 성공 · 실패 모두 console에 아무것도 남기지 않고, 실패 오류 글에도 값이 없다
  const said = [];
  const orig = {log: console.log, error: console.error, warn: console.warn, info: console.info};
  for (const k of Object.keys(orig)) console[k] = (...a) => { said.push(a.map(String).join(' ')); };
  let built, errText = '';
  try {
    built = mailSendFromEnv({SYNK_MAIL_SEND_GOOGLE_CLIENT_ID: BUNDLED.gmail.clientId, SYNK_MAIL_SEND_GOOGLE_CLIENT_SECRET: SECRET});
    try { mailSendFromEnv({SYNK_MAIL_SEND_GOOGLE_CLIENT_ID: 'bad', SYNK_MAIL_SEND_GOOGLE_CLIENT_SECRET: SECRET}); } catch (e) { errText = String(e.stack || e.message); }
  } finally { Object.assign(console, orig); }
  assert.equal(built.gmail.clientSecret, SECRET, '값은 runtime.mailSend에만 들어간다');
  assert.ok(errText, '틀린 꼴은 멈춘다');
  assert.ok(!errText.includes(SECRET) && !said.join('\n').includes(SECRET));
  // 실제 실행: 빌드 진입점을 비밀값을 든 환경으로 돌린다. 이 시험 PC에는 서명 · 바탕 설치본이 없어 앞 관문에서 멈추지만, 그때까지의 표준 출력 · 오류와
  // 산출 폴더에 비밀 문자열이 한 바이트도 남지 않음을 실제 출력으로 확인한다
  // 6차 CA4: 빈 임시 폴더(--release · --builder)와 아직 없는 산출 폴더(--out)를 넘겨, 빌드 PC의 실제 준비물 · 서명 환경과 무관하게
  // 앞 관문(호스트 · 스냅숏 검증)에서 곧바로 멈추게 한다
  const dir = tmp();
  const emptyRelease = path.join(dir, 'release'), emptyBuilder = path.join(dir, 'builder'), outTmp = path.join(dir, 'out');
  fs.mkdirSync(emptyRelease, {recursive: true}); fs.mkdirSync(emptyBuilder, {recursive: true});
  const env = {...process.env, SYNK_MAIL_SEND_GOOGLE_CLIENT_ID: BUNDLED.gmail.clientId, SYNK_MAIL_SEND_GOOGLE_CLIENT_SECRET: SECRET, SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID: BUNDLED.outlook.clientId};
  for (const k of ['CSC_LINK', 'CSC_KEY_PASSWORD', 'APPLE_ID', 'APPLE_API_KEY']) delete env[k];
  const started = Date.now();
  const run = cp.spawnSync(process.execPath, [script, '--release=' + emptyRelease, '--out=' + outTmp, '--builder=' + emptyBuilder], {env, encoding: 'utf8', timeout: 15000});
  const took = Date.now() - started;
  assert.ok(run.status !== 0 && run.status !== null, '준비물이 없으니 시간 초과가 아니라 실패 코드로 멈춘다: ' + run.status + ' ' + run.signal);
  assert.ok(took < 5000, '앞 관문에서 곧바로 멈춘다(빌드 단계로 들어가지 않는다): ' + took + 'ms');
  assert.ok((run.stderr || '').length > 0, '멈춘 까닭을 실제로 적었다');
  assert.ok(!String(run.stdout).includes(SECRET) && !String(run.stderr).includes(SECRET), '표준 출력 · 오류에 비밀값이 없다');
  const walk = d => fs.existsSync(d) ? fs.readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : [];
  for (const f of walk(dir)) assert.ok(!fs.readFileSync(f).includes(Buffer.from(SECRET)), '남은 파일에 비밀값이 없다: ' + f);
  assert.deepEqual(fs.readdirSync(emptyRelease), [], '빈 release 폴더에 아무것도 쓰지 않았다');
  assert.deepEqual(fs.readdirSync(emptyBuilder), [], '빈 builder 폴더에 아무것도 쓰지 않았다');
});

/* acorn(저장소 루트 package.json에 고정된 진짜 JS 파서)으로 읽는다 */
function parseJs(src) {
  const acorn = require('acorn');
  const comments = [];
  const ast = acorn.parse(src, {ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true, allowReturnOutsideFunction: true, onComment: comments});
  return {ast, comments};
}
/* 소스 글에서 주석만 걷어 낸다. 줄 주석은 지우고(줄바꿈은 남는다) 여러 줄 주석은 빈칸 하나로 바꾼다. 문자열 · 정규식 안의 // 는 파서가 가른다 */
function codeWithoutComments(src) {
  const {comments} = parseJs(src);
  let out = '', at = 0;
  for (const c of comments) { out += src.slice(at, c.start) + (c.type === 'Block' ? ' ' : ''); at = c.end; }
  return out + src.slice(at);
}
function walkAst(node, fn) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) walkAst(n, fn); return; }
  if (typeof node.type === 'string') fn(node);
  for (const [k, v] of Object.entries(node)) if (k !== 'type' && v && typeof v === 'object') walkAst(v, fn);
}
/* 그 표현식 안에서 쓰인 이름(식별자 · 속성 이름 · 문자열 글자 그대로) */
function namesIn(node) {
  const out = new Set();
  walkAst(node, n => { if (n.type === 'Identifier') out.add(n.name); else if (n.type === 'Literal' && typeof n.value === 'string') out.add(n.value); });
  return out;
}
/* 6차 GA11: 속성 이름(「a.report」 「a['report']」)과 변수 · 속성 접근 경로(「result.report」) */
const memberName = n => n?.type !== 'MemberExpression' ? null : !n.computed && n.property.type === 'Identifier' ? n.property.name : n.property.type === 'Literal' ? String(n.property.value) : null;
const refOf = n => n?.type === 'Identifier' ? n.name : n?.type === 'MemberExpression' && memberName(n) !== null && refOf(n.object) ? refOf(n.object) + '.' + memberName(n) : null;
function refsIn(node) {
  const out = [];
  walkAst(node, n => { const r = n.type === 'Identifier' || n.type === 'MemberExpression' ? refOf(n) : null; if (r) out.push(r); });
  return out;
}
const SECRET_NAMES = ['runtime', 'mailSend', 'gsecret', 'gid', 'mid', 'SYNK_MAIL_SEND_GOOGLE_CLIENT_SECRET'];
const isPathJoin = n => n?.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.object.name === 'path' && n.callee.property.name === 'join';
/* 빌드 스크립트 소스에서 비밀값이 나갈 수 있는 호출을 구문 트리로 모두 찾아 runtime · mailSend · 비밀값 변수를 쓰는 것을 돌려준다.
   - json(파일, 값): 값이 runtime을 쓰면 파일이 꼭 path.join(stage,'runtime.json')(앱 안 설정)이어야 한다. 그 밖(out 산출물 · 보고서)은 막는다
   - report 객체, console.* 호출, assert · Error의 오류 글 */
function secretLeaks(src) {
  const {ast} = parseJs(src);
  const found = [];
  let jsonCalls = 0, consoleCalls = 0, reportObjects = 0, runtimeWrites = 0;
  // 6차 GA11: 먼저 비밀 이름을 담은 값을 받은 변수 · 속성 경로(「extra」 「result.report」 「box.cfg」)를 모은다
  const tainted = new Set();
  walkAst(ast, n => {
    const [left, right] = n.type === 'VariableDeclarator' ? [n.id, n.init] : n.type === 'AssignmentExpression' ? [n.left, n.right] : [null, null];
    if (!left || !right || !SECRET_NAMES.some(x => namesIn(right).has(x))) return;
    const key = refOf(left);
    // report 대입은 아래 보고서 검사가 대입 자리에서 이미 잡으니 두 번 세지 않는다
    if (key && key !== 'report' && memberName(left) !== 'report') tainted.add(key);
  });
  const hit = (node, names) => SECRET_NAMES.filter(x => names.has(x)).length ? found.push(src.slice(node.start, node.end).slice(0, 200)) : 0;
  walkAst(ast, n => {
    // 6차 GA10: 인자가 셋 이상이어도 보고, 파일 뒤 인자 모두를 본다. GA11: 비밀을 담은 변수 · 속성 접근(tainted)을 거쳐 나가는 값도 잡는다
    if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'json' && n.arguments.length >= 2) {
      jsonCalls++;
      const [target, value] = n.arguments, rest = n.arguments.slice(1), names = namesIn({type: 'X', a: rest});
      const stageRuntime = isPathJoin(target) && target.arguments[0]?.name === 'stage' && target.arguments[1]?.value === 'runtime.json';
      if (stageRuntime && n.arguments.length === 2 && value.type === 'Identifier' && value.name === 'runtime') { runtimeWrites++; return; }
      if (!SECRET_NAMES.some(x => names.has(x)) && refsIn({type: 'X', a: rest}).some(r => tainted.has(r))) { found.push(src.slice(n.start, n.end).slice(0, 200)); return; }
      hit(n, names);
    } else if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.object.name === 'console') {
      consoleCalls++; hit(n, namesIn({type: 'X', a: n.arguments}));
    } else if ((n.type === 'VariableDeclarator' && n.id.name === 'report' && n.init) || (n.type === 'AssignmentExpression' && (n.left.name === 'report' || memberName(n.left) === 'report'))) {
      reportObjects++; hit(n, namesIn(n.init || n.right));
    } else if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'assert' && n.arguments[1]) {
      hit(n, namesIn(n.arguments[1]));
    } else if (n.type === 'NewExpression' || (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'Error')) {
      if (n.callee.name === 'Error' && n.arguments[0]) hit(n, namesIn(n.arguments[0]));
    }
  });
  return {found, jsonCalls, consoleCalls, reportObjects, runtimeWrites};
}
