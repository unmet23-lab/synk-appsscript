'use strict';
// 「내 가게」 맡기기의 앱 본체(src/solio-hand.cjs). 3단계 설계 10장과 회사 서버의 손님 길 계약. 자료는 모두 합성이다.

const test = require('node:test');
const assert = require('node:assert/strict');
const {createSolioHand, statusOf, bodyOf, safeLink, ORDERS_URL} = require('../src/solio-hand.cjs');

const ID1 = 'a'.repeat(32), ID2 = 'b'.repeat(32);
const BRIEF = {name: '달빛 베이커리', line: '동네 빵집', field: '제과점', goods: '식빵, 소금빵', guests: '근처 직장인', where: '인스타그램', mood: '따뜻하게', avoid: '과한 할인 느낌'};
const KINDS = [{kind: 's15', n: 2900, days: 10, fixes: 2, gets: '15초 세로 영상 한 편'}, {kind: 'photo', n: 1000, days: 3, fixes: 2, gets: '제품을 든 사진 5장'}];
const order = (changes = {}) => ({
  id: ID1, kind: 's15', state: 'quoted', rev: 2, brief: BRIEF, asked: '2026-12-18',
  quote: {n: 2900, days: 10, gets: '15초 세로 영상 한 편', fixes: 2, say: '', until: '2026-12-25', round: 1},
  offer: {n: 2900, d: 0, due: '2026-12-29'}, hold: null, made: null, trouble: null, fixesLeft: 2, end: null, ...changes,
});
const status = (changes = {}) => ({open: true, today: '2026-12-19', bought: 3000, asksLeft: 5, ever: true, kinds: KINDS, orders: [order()], ...changes});
const TAKE = {op: 'take', id: ID1, rev: 2, n: 2900, due: '2026-12-29'};
const refused = (code, more = {}) => ({status: 409, data: {error: {code, retryable: false}, ...more}});

function setup({replies = [], token = 'token-abc', login = {signedIn: true, sessionGeneration: 1, account: {synk_user_id: 'user-a'}}, open = null} = {}) {
  const calls = [], opened = [], timers = [];
  let auth = login, clock = Date.parse('2026-12-19T01:00:00Z'), changes = 0;
  const queue = [...replies];
  const hand = createSolioHand({
    getAuthState: () => auth,
    getAccessToken: async () => (typeof token === 'function' ? token() : token),
    fetcher: async (url, init) => {
      calls.push({url, init, body: JSON.parse(init.body)});
      const next = queue.length ? queue.shift() : {status: 200, data: {version: 1, status: status()}};
      if (typeof next === 'function') return next(url, init);
      if (next instanceof Error) throw next;
      return {ok: next.status === 200, status: next.status, body: null,
        text: async () => { if (next.unread) throw new Error('읽으면 안 되는 본문'); return typeof next.data === 'string' ? next.data : JSON.stringify(next.data); }};
    },
    openExternal: async link => { if (open) return open(link); opened.push(link); },
    changed: () => { changes++; },
    now: () => clock,
    setTimer: (fn, ms) => { const t = {fn, ms, unref() {}}; timers.push(t); return t; },
    clearTimer: t => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); },
  });
  return {hand, calls, opened, timers, queue, tick: ms => { clock += ms; }, login: value => { auth = value; }, changes: () => changes};
}
async function ready(env) {
  const r = await env.hand.snapshot();
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.key;
}

test('서버 상태는 칸마다 꼴이 맞을 때만 받고, 한 칸이라도 틀리면 상태 전체를 받지 않는다', () => {
  const got = statusOf(status());
  assert.deepEqual(got, status());
  for (const bad of [
    status({open: 'yes'}), status({today: '12/19'}), status({today: '2026-02-30'}), status({bought: -1}), status({bought: 1.5}), status({asksLeft: 1001}), status({ever: 1}), status({ever: undefined}), status({kinds: [KINDS[0], KINDS[0]]}),
    status({kinds: [{...KINDS[0], n: '2900'}]}), status({kinds: [{...KINDS[0], gets: '영상\u0000'}]}), status({orders: [order(), order()]}),
    status({orders: [order({id: 'A'.repeat(32)})]}), status({orders: [order({rev: -1})]}), status({orders: [order({state: 'paid'})]}),
    status({orders: [order({quote: {...order().quote, gets: '영상‮'}})]}), status({orders: [order({offer: {n: 2900, d: 0, due: '2026-12-32'}})]}),
    status({orders: [order({trouble: {why: 'other', at: '2026-12-19'}})]}), status({orders: [order({fixesLeft: 1001})]}),
    status({orders: [order({brief: {...BRIEF, extra: '더'}})]}), status({orders: [order({brief: {...BRIEF, line: '가'.repeat(301)}})]}),
    status({orders: [order({brief: {...BRIEF, mood: '따뜻\n하게'}})]}), status({orders: [order({end: {how: 'owner', used: 1, back: 0, gone: 0, frozen: 0, say: '', at: 'soon'}})]}),
    status({orders: 'none'}), null, [], 'state',
  ]) assert.equal(statusOf(bad), null, JSON.stringify(bad));
  // 모르는 종류의 일은 빼고 받는다. 서버가 나중에 새 끝 모양을 더해도 상태를 버리지 않고 수로 글을 쓴다
  const later = statusOf(status({kinds: [...KINDS, {kind: 'reel', n: 5000, days: 7, fixes: 1, gets: '릴스'}], orders: [order(), order({id: ID2, kind: 'reel'})]}));
  assert.deepEqual([later.kinds.map(k => k.kind), later.orders.map(o => o.id)], [['s15', 'photo'], [ID1]]);
  const ended = statusOf(status({orders: [order({state: 'done', offer: null, end: {how: 'refund-later', used: 0, back: 2900, gone: 0, frozen: 0, say: null, at: '2026-12-19'}})]}));
  assert.deepEqual(ended.orders[0].end, {how: '', used: 0, back: 2900, gone: 0, frozen: 0, say: '', at: '2026-12-19'});
  // 상태와 칸의 짝이 어긋나도(판매가 닫혀 견적 상태에 맡기기 값이 없는 때 따위) 상태를 버리지 않는다. 화면이 빠진 칸을 건너뛴다
  assert.equal(statusOf(status({open: false, orders: [order({offer: null})]})).orders[0].offer, null);
  assert.equal(statusOf(status({orders: [order({state: 'held', quote: null, offer: null})]})).orders[0].hold, null);
  // 보기만 하는 요청서는 가게 이름이 비어도 받는다(보낼 때의 규칙은 서버가 이미 보았다)
  assert.equal(statusOf(status({orders: [order({brief: {...BRIEF, name: ''}})]})).orders[0].brief.name, '');
  // 정해 둔 곳이 아닌 결과물 주소는 열 수 없는 빈 주소로 받는다
  const made = x => statusOf(status({orders: [order({state: 'made', offer: null, made: {link: x, say: '', at: '2026-12-19', auto: '2026-12-26', round: 1}})]})).orders[0].made.link;
  assert.equal(made('https://drive.google.com/file/d/abc/view'), 'https://drive.google.com/file/d/abc/view');
  assert.equal(made('https://evil.example/file'), '');
  assert.equal(made(null), '');
});

test('결과물 주소는 https이고 아이디가 없으며 호스트가 정해 둔 넷 가운데 하나와 정확히 같을 때만 연다', () => {
  for (const ok of ['https://workspace.synk.im/f/abc', 'https://synk.im/x?y=1#z', 'https://drive.google.com/file/d/abc/view', 'https://docs.google.com/document/d/x/edit', 'https://synk.im',
    'https://synk.im:443/x']) assert.equal(safeLink(ok), ok, ok);
  for (const bad of ['http://synk.im/x', 'https://synk.im.evil.example/x', 'https://evil.example/?u=https://synk.im', 'https://user:pw@synk.im/x', 'https://user@synk.im/',
    'https://synk.im:444/x', 'https://synk.im\\@evil.example/', 'https://synk.im/x\u0000', 'https://synk.im/a b', 'https://synk.im/‮x', 'javascript:alert(1)', 'https://drive.google.com.evil.example/',
    'https://evil.example#synk.im', 'https://sub.synk.im/x', 'https://synk.im/' + 'a'.repeat(2048), 'HTTPS://synk.im/x', null, 42, ['https://synk.im/']]) assert.equal(safeLink(bad), '', String(bad));
});

test('화면의 부탁은 서버가 받는 꼴만 건너보내고, 열쇠는 떼고 요청 번호는 받지 않는다', () => {
  const key = 'k-hand-0001';
  assert.deepEqual(bodyOf({key, op: 'ask', kind: 's15', brief: BRIEF}), {op: 'ask', kind: 's15', brief: BRIEF});
  for (const op of ['withdraw', 'refuse', 'confirm', 'reclaim']) assert.deepEqual(bodyOf({key, op, id: ID1, rev: 0}), {op, id: ID1, rev: 0});
  assert.deepEqual(bodyOf({key, ...TAKE}), TAKE);
  assert.deepEqual(bodyOf({key, op: 'trouble', id: ID1, rev: 3, why: 'fix'}), {op: 'trouble', id: ID1, rev: 3, why: 'fix'});
  const many = Object.fromEntries(Object.keys(BRIEF).map(k => [k, '가'.repeat(300)]));
  for (const bad of [
    {op: 'ask', kind: 's15', brief: BRIEF}, {key, op: 'status'}, {key, op: 'ask', kind: 'reel', brief: BRIEF}, {key, op: 'ask', kind: 's15', brief: {...BRIEF, name: '  '}},
    {key, op: 'ask', kind: 's15', brief: {...BRIEF, extra: '더'}}, {key, op: 'ask', kind: 's15', brief: {...BRIEF, line: '가'.repeat(301)}}, {key, op: 'ask', kind: 's15', brief: many},
    {key, op: 'ask', kind: 's15', brief: {...BRIEF, goods: '식빵\n소금빵'}}, {key, op: 'ask', kind: 's15', brief: BRIEF, rid: 'r'.repeat(16)}, {key, version: 1, op: 'ask', kind: 's15', brief: BRIEF},
    {key, op: 'confirm', id: 'x', rev: 0}, {key, op: 'confirm', id: ID1, rev: -1}, {key, op: 'confirm', id: ID1, rev: 1.5}, {key, op: 'confirm', id: ID1},
    {key, ...TAKE, n: 0}, {key, ...TAKE, n: 30001}, {key, ...TAKE, due: '2027-02-29'}, {key, ...TAKE, due: undefined}, {key, op: 'take', id: ID1, rev: 2, n: 2900},
    {key, op: 'trouble', id: ID1, rev: 3, why: 'other'}, {key, op: 'trouble', id: ID1, rev: 3}, null, [],
  ]) assert.equal(bodyOf(bad), null, JSON.stringify(bad));
});

test('상태는 정해 둔 주소에 로그인 토큰으로 묻고, 열 분 안에는 들고 있는 것을 주며, 길이 없는 서버(404)면 구역이 서지 않게 거둔다', async () => {
  const env = setup();
  const r = await env.hand.snapshot();
  assert.equal(r.ok, true);
  assert.match(r.key, /^[\w-]{8,64}$/);
  assert.deepEqual(r.hand, status());
  assert.equal(env.calls[0].url, ORDERS_URL);
  assert.deepEqual(env.calls[0].body, {op: 'status'}, '판 열쇠(version)도 요청 번호도 싣지 않는다');
  assert.equal(env.calls[0].init.method, 'POST');
  assert.equal(env.calls[0].init.headers.Authorization, 'Bearer token-abc');
  assert.equal(env.calls[0].init.redirect, 'error');
  await env.hand.snapshot();
  assert.equal(env.calls.length, 1, '열 분 안에는 서버에 다시 묻지 않는다');
  await env.hand.snapshot({fresh: true});
  assert.equal(env.calls.length, 2);
  // 잠깐 끊기면 앞의 상태를 그대로 주되 끊겼다고 함께 알린다
  env.queue.push({status: 200, data: {version: 2, status: status()}});
  const stale = await env.hand.snapshot({fresh: true});
  assert.deepEqual([stale.ok, stale.code, stale.hand.bought], [true, 'NETWORK', 3000]);
  // 길이 없다는 답은 본문을 읽지 않고 상태를 거둔다
  env.queue.push({status: 404, data: 'Not Found', unread: true});
  assert.deepEqual(await env.hand.snapshot({fresh: true}), {ok: false, code: 'NONE'});
  env.queue.push({status: 401, data: '', unread: true});
  assert.deepEqual(await env.hand.snapshot({fresh: true}), {ok: false, code: 'LOGIN'});
});

test('답을 잃은 부탁을 다시 누르면 같은 요청 번호로 가고, 결과를 받은 뒤의 같은 부탁은 새 번호로 간다', async () => {
  const env = setup();
  const key = await ready(env);
  env.queue.push(new Error('연결이 끊김'));
  assert.deepEqual(await env.hand.act({key, ...TAKE}), {ok: false, code: 'NETWORK'});
  const first = env.calls.at(-1).body;
  assert.deepEqual(Object.keys(first).sort(), ['due', 'id', 'n', 'op', 'rev', 'rid']);
  assert.match(first.rid, /^[A-Za-z0-9_-]{8,64}$/);
  assert.equal(env.timers.length, 1, '답을 잃으면 얼마 동안 상태를 다시 물어 바뀐 내용을 보인다');
  // 같은 부탁: 같은 번호. 서버가 앞서 받은 일이면 두 번 하지 않고 앞 결과를 알려 준다
  env.queue.push({status: 200, data: {version: 1, status: status({bought: 100, orders: [order({state: 'held', rev: 3, offer: null, hold: {n: 2900, d: 0, due: '2026-12-29', reclaim: '2027-01-02'}})]}), order: {}}});
  const done = await env.hand.act({key, ...TAKE});
  assert.equal(done.ok, true);
  assert.equal(done.hand.orders[0].state, 'held');
  assert.equal(env.calls.at(-1).body.rid, first.rid);
  // 결과를 받았으니 다음 같은 부탁은 새 부탁이다
  await env.hand.act({key, ...TAKE});
  assert.notEqual(env.calls.at(-1).body.rid, first.rid);
  // 다른 판(rev)이나 다른 값은 다른 부탁이다
  env.queue.push(new Error('끊김'), new Error('끊김'));
  await env.hand.act({key, op: 'confirm', id: ID1, rev: 3});
  await env.hand.act({key, op: 'confirm', id: ID1, rev: 4});
  assert.notEqual(env.calls.at(-1).body.rid, env.calls.at(-2).body.rid);
});

test('의뢰 보내기는 종류와 요청서가 같은 부탁이 같은 요청 번호를 쓰고, 첫 답 전에 두 번 눌러도 한 번에 하나씩 같은 번호로 간다', async () => {
  let release;
  const gate = new Promise(r => { release = r; });
  const env = setup();
  const key = await ready(env);
  env.queue.push(async () => { await gate; throw new Error('끊김'); });
  const a = env.hand.act({key, op: 'ask', kind: 'photo', brief: BRIEF});
  const b = env.hand.act({key, op: 'ask', kind: 'photo', brief: BRIEF});
  await new Promise(r => setTimeout(r, 0));
  assert.equal(env.calls.length, 2, '앞 부탁의 답을 기다리는 동안 다음 부탁을 보내지 않는다');
  release();
  await Promise.all([a, b]);
  assert.equal(env.calls.length, 3);
  assert.equal(env.calls[1].body.rid, env.calls[2].body.rid);
  // 요청서가 바뀌면 다른 부탁이다
  env.queue.push(new Error('끊김'));
  await env.hand.act({key, op: 'ask', kind: 'photo', brief: {...BRIEF, mood: '차분하게'}});
  assert.notEqual(env.calls.at(-1).body.rid, env.calls[1].body.rid);
});

test('그사이 바뀐 값(CHANGED)이나 모자람(SHORT)은 실린 지금 상태와 함께 돌려주고, 그 부탁의 결과는 아는 것이라 다음에는 새 번호로 간다', async () => {
  const env = setup();
  const key = await ready(env);
  const now = status({orders: [order({rev: 3, offer: {n: 2610, d: 290, due: '2026-12-30'}})]});
  env.queue.push(refused('CHANGED', {status: now, order: now.orders[0]}));
  const r = await env.hand.act({key, ...TAKE});
  assert.deepEqual([r.ok, r.code, r.hand.orders[0].rev, r.hand.orders[0].offer.n], [false, 'CHANGED', 3, 2610]);
  const rid = env.calls.at(-1).body.rid;
  env.queue.push(refused('SHORT', {status: status({bought: 2500}), order: order(), short: 400}));
  const short = await env.hand.act({key, ...TAKE});
  assert.deepEqual([short.code, short.short, short.hand.bought], ['SHORT', 400, 2500]);
  assert.notEqual(env.calls.at(-1).body.rid, rid);
  // 모르는 409 코드는 「그사이 상태가 바뀜」으로, 상태가 실리지 않은 거절은 앞서 들고 있던 상태를 새것처럼 건네지 않는다
  env.queue.push(refused('SOMETHING_NEW'));
  assert.deepEqual(await env.hand.act({key, ...TAKE}), {ok: false, code: 'STATE'});
});

test('서버가 손대지 않은 답(429, 503, 409 BUSY)은 요청 번호를 그대로 두고, 입력이 틀렸다는 답(400)은 새 번호로 다시 시작한다', async () => {
  const env = setup();
  const key = await ready(env);
  const body = {key, op: 'withdraw', id: ID1, rev: 2};
  env.queue.push({status: 429, data: {error: {code: 'RATE_LIMITED', retryable: true}}});
  assert.equal((await env.hand.act(body)).code, 'RATE');
  const rid = env.calls.at(-1).body.rid;
  env.queue.push({status: 503, data: {error: {code: 'TEMPORARY_UNAVAILABLE', retryable: true}}});
  assert.equal((await env.hand.act(body)).code, 'TEMPORARY');
  env.queue.push(refused('BUSY', {status: status()}));
  assert.equal((await env.hand.act(body)).code, 'BUSY');
  env.queue.push({status: 400, data: {error: {code: 'INVALID_INPUT', retryable: false}}});
  assert.equal((await env.hand.act(body)).code, 'VALUE');
  assert.deepEqual(env.calls.slice(-4).map(c => c.body.rid), [rid, rid, rid, rid]);
  await env.hand.act(body);
  assert.notEqual(env.calls.at(-1).body.rid, rid);
  env.queue.push({status: 404, data: {error: {code: 'NOT_FOUND', retryable: false}}});
  assert.equal((await env.hand.act(body)).code, 'NOT_FOUND');
});

test('화면이 읽은 판의 열쇠가 아니면 보내지 않고(STALE), 꼴이 틀린 부탁은 서버에 묻지 않는다(VALUE)', async () => {
  const env = setup();
  const key = await ready(env);
  assert.deepEqual(await env.hand.act({key: 'k-other-0001', ...TAKE}), {ok: false, code: 'STALE'});
  assert.deepEqual(await env.hand.act({key, ...TAKE, n: 0}), {ok: false, code: 'VALUE'});
  assert.equal(env.calls.length, 1);
  // 계정이 바뀌면 앞 열쇠는 낡는다. 같은 사람이 다시 로그인하면 결과를 모르는 부탁의 번호를 이어 쓴다
  env.queue.push(new Error('끊김'));
  await env.hand.act({key, ...TAKE});
  const rid = env.calls.at(-1).body.rid;
  env.login({signedIn: true, sessionGeneration: 2, account: {synk_user_id: 'user-a'}});
  assert.deepEqual(await env.hand.act({key, ...TAKE}), {ok: false, code: 'STALE'});
  const again = await ready(env);
  assert.notEqual(again, key);
  await env.hand.act({key: again, ...TAKE});
  assert.equal(env.calls.at(-1).body.rid, rid);
  env.login({signedIn: true, sessionGeneration: 3, account: {synk_user_id: 'user-b'}});
  const other = await ready(env);
  env.queue.push(new Error('끊김'));
  await env.hand.act({key: other, ...TAKE});
  assert.notEqual(env.calls.at(-1).body.rid, rid, '다른 사람의 부탁 번호는 섞이지 않는다');
  // 로그인을 받지 않는다는 답이면 들고 있던 상태를 거둔다
  env.queue.push({status: 401, data: '', unread: true});
  assert.deepEqual(await env.hand.act({key: other, ...TAKE}), {ok: false, code: 'LOGIN'});
  env.queue.push({status: 401, data: '', unread: true});
  assert.deepEqual(await env.hand.snapshot(), {ok: false, code: 'LOGIN'});
});

test('결과물 열기는 주문 번호만 받고, 들고 있는 상태의 주소를 다시 거른 뒤 기본 브라우저로 연다', async () => {
  const link = 'https://drive.google.com/file/d/abc/view';
  const madeState = l => status({orders: [order({state: 'made', offer: null, hold: {n: 2900, d: 0, due: '2026-12-29', reclaim: '2027-01-02'},
    made: {link: l, say: '', at: '2026-12-19', auto: '2026-12-26', round: 1}})]});
  const env = setup({replies: [{status: 200, data: {version: 1, status: madeState(link)}}]});
  const key = await ready(env);
  assert.deepEqual(await env.hand.open({key, id: ID1}), {ok: true});
  assert.deepEqual(env.opened, [link]);
  assert.deepEqual(await env.hand.open({key, id: ID2}), {ok: false, code: 'LINK'}, '들고 있지 않은 주문');
  assert.deepEqual(await env.hand.open({key: 'k-other-0001', id: ID1}), {ok: false, code: 'STALE'});
  assert.deepEqual(await env.hand.open({key, id: ID1, url: link}), {ok: false, code: 'VALUE'}, '화면은 주소를 건네지 못한다');
  // 정해 둔 곳이 아닌 주소는 받을 때 비워 두어 열지 않는다
  env.queue.push({status: 200, data: {version: 1, status: madeState('https://evil.example/x')}});
  await env.hand.snapshot({fresh: true});
  assert.deepEqual(await env.hand.open({key, id: ID1}), {ok: false, code: 'LINK'});
  assert.equal(env.opened.length, 1);
  const broken = setup({replies: [{status: 200, data: {version: 1, status: madeState(link)}}], open: async () => { throw new Error('브라우저 없음'); }});
  const k2 = await ready(broken);
  assert.deepEqual(await broken.hand.open({key: k2, id: ID1}), {ok: false, code: 'BROWSER'});
});

test('바꾸는 부탁에 로그인을 받지 않는다는 답(403)이 오면 들고 있던 상태와 결과물 주소를 거둔다', async () => {
  const made = {link: 'https://drive.google.com/file/d/x/view', say: '', at: '2026-12-19', auto: '2026-12-26', round: 1};
  for (const code of ['ACCOUNT_UNAVAILABLE', 'CLIENT_FORBIDDEN']) {
    const env = setup({replies: [{status: 200, data: {version: 1, status: status({orders: [order({state: 'made', rev: 4, offer: null, made})]})}}]});
    const key = await ready(env);
    assert.deepEqual(await env.hand.open({key, id: ID1}), {ok: true});
    env.queue.push({status: 403, data: {error: {code, retryable: false}}});
    const before = env.changes();
    assert.deepEqual(await env.hand.act({key, op: 'confirm', id: ID1, rev: 4}), {ok: false, code: 'LOGIN'});
    assert.equal(env.changes(), before + 1, code);
    assert.deepEqual(await env.hand.open({key, id: ID1}), {ok: false, code: 'LINK'});
    assert.equal(env.opened.length, 1);
    env.queue.push({status: 403, data: {error: {code, retryable: false}}});
    assert.deepEqual(await env.hand.snapshot(), {ok: false, code: 'LOGIN'});
  }
});

test('결과를 모르는 부탁은 얼마가 지나도 같은 번호로 가고, 의뢰는 그 종류의 열린 일이 상태에 보이면 끝난 것으로 본다', async () => {
  const env = setup({replies: [{status: 200, data: {version: 1, status: status({orders: []})}}]});
  const key = await ready(env);
  const ask = brief => ({key, op: 'ask', kind: 'photo', brief});
  for (const body of [ask(BRIEF), {key, ...TAKE}]) {
    env.queue.push(new Error('끊김'), new Error('끊김'), new Error('끊김'));
    for (const wait of [9 * 60000, 60000, 3 * 86400000]) { await env.hand.act(body); env.tick(wait); }
    assert.equal(new Set(env.calls.slice(-3).map(c => c.body.rid)).size, 1, body.op);
  }
  // 그사이 읽은 상태에 그 의뢰의 흔적이 없으면(서지 않았으면) 번호를 그대로 둔다
  env.queue.push({status: 200, data: {version: 1, status: status({orders: []})}});
  await env.hand.snapshot({fresh: true});
  env.queue.push(new Error('끊김'));
  await env.hand.act(ask(BRIEF));
  const second = env.calls.at(-1).body.rid;
  assert.equal(second, env.calls[1].body.rid);
  // 그 종류의 열린 일이 보이면(그 의뢰가 섰거나 하나 규칙으로 받지 않는다) 다음 같은 의뢰는 새 번호다
  const photo = order({id: ID2, kind: 'photo', state: 'asked', rev: 0, quote: null, offer: null});
  env.queue.push({status: 200, data: {version: 1, status: status({orders: [photo]})}});
  await env.hand.snapshot({fresh: true});
  env.queue.push(refused('LIMIT_OPEN', {status: status({orders: [photo]})}));
  assert.equal((await env.hand.act(ask(BRIEF))).code, 'LIMIT_OPEN');
  assert.notEqual(env.calls.at(-1).body.rid, second);
  // 철회한 뒤 같은 요청서로 다시 맡기면 새 번호라 새 의뢰가 선다
  const gone = {...photo, state: 'stopped', rev: 1, end: {how: 'withdraw', used: 0, back: 0, gone: 0, frozen: 0, say: '', at: '2026-12-19'}};
  env.queue.push({status: 200, data: {version: 1, status: status({orders: [gone]})}});
  await env.hand.snapshot({fresh: true});
  const rids = new Set(env.calls.filter(c => c.body.op === 'ask').map(c => c.body.rid));
  await env.hand.act(ask(BRIEF));
  assert.ok(!rids.has(env.calls.at(-1).body.rid));
});

test('답을 잃은 의뢰가 다른 PC에서 이미 끝났으면, 상태에서 그 일을 보고 새 번호로 가거나 앞 결과를 받고 다시 누르게 한다', async () => {
  const stopped = id => order({id, kind: 'photo', state: 'stopped', rev: 1, quote: null, offer: null,
    end: {how: 'withdraw', used: 0, back: 0, gone: 0, frozen: 0, say: '', at: '2026-12-19'}});
  const opened = order({id: 'c'.repeat(32), kind: 'photo', state: 'asked', rev: 0, quote: null, offer: null});
  const reply = (orders, mine) => ({status: 200, data: {version: 1, status: status({orders}), ...(mine ? {order: mine} : {})}});
  const env = setup({replies: [reply([stopped(ID1)])]});
  const key = await ready(env), ask = {key, op: 'ask', kind: 'photo', brief: BRIEF};
  env.queue.push(new Error('끊김'));
  await env.hand.act(ask);
  const lost = env.calls.at(-1).body.rid;
  // 번호를 정할 때부터 있던 끝난 일만 보이면 결과를 아직 모른다
  env.queue.push(reply([stopped(ID1)]));
  await env.hand.snapshot({fresh: true});
  env.queue.push(new Error('끊김'));
  await env.hand.act(ask);
  assert.equal(env.calls.at(-1).body.rid, lost);
  // 없던 일이 끝난 채 보이면 그 의뢰는 섰다가 끝난 것이다. 다음 같은 의뢰는 새 번호라 새로 선다
  env.queue.push(reply([stopped(ID2), stopped(ID1)]));
  await env.hand.snapshot({fresh: true});
  env.queue.push(reply([opened, stopped(ID2), stopped(ID1)], opened));
  assert.equal((await env.hand.act(ask)).ok, true);
  assert.notEqual(env.calls.at(-1).body.rid, lost);

  // 상태를 다시 읽기 전에 눌렀으면 서버가 앞 결과(끝난 일)를 돌려준다. 된 것으로 말하지 않고, 다시 누르면 새 번호로 간다
  const early = setup({replies: [reply([])]});
  const mine = {...ask, key: await ready(early)};
  early.queue.push(new Error('끊김'), reply([stopped(ID2)], stopped(ID2)));
  await early.hand.act(mine);
  const again = await early.hand.act(mine);
  assert.deepEqual([again.ok, again.code, again.hand.orders[0].state], [false, 'CHANGED', 'stopped']);
  assert.equal(early.calls.at(-1).body.rid, early.calls.at(-2).body.rid);
  early.queue.push(reply([opened, stopped(ID2)], opened));
  assert.equal((await early.hand.act(mine)).ok, true);
  assert.notEqual(early.calls.at(-1).body.rid, early.calls.at(-2).body.rid);

  // 거둔 뒤 다른 PC에서 다른 요청서로 같은 종류를 새로 열어 두었어도, 앞 결과로 온 것은 거둔 그 일이다. 열린 다른 일을 보고 된 것으로 말하지 않는다
  const other = setup({replies: [reply([])]});
  const theirs = {...ask, key: await ready(other)};
  other.queue.push(new Error('끊김'), reply([opened, stopped(ID2)], stopped(ID2)));
  await other.hand.act(theirs);
  const told = await other.hand.act(theirs);
  assert.deepEqual([told.ok, told.code, told.hand.orders.map(o => o.state)], [false, 'CHANGED', ['asked', 'stopped']]);
  assert.equal(other.calls.at(-1).body.rid, other.calls.at(-2).body.rid);
});

test('의뢰가 아닌 부탁의 번호는 그 주문이 그때 읽은 판에 그대로 있는 동안만 들고 있다', async () => {
  const at = (rev, more = {}) => ({status: 200, data: {version: 1, status: status({orders: [order({rev, ...more})]})}});
  const env = setup({replies: [at(2)]});
  const key = await ready(env), body = {key, ...TAKE};
  env.queue.push(new Error('끊김'));
  await env.hand.act(body);
  const lost = env.calls.at(-1).body.rid;
  // 같은 판이면 결과를 아직 모르니 같은 번호로 간다
  env.queue.push(at(2));
  await env.hand.snapshot({fresh: true});
  env.queue.push(new Error('끊김'));
  await env.hand.act(body);
  assert.equal(env.calls.at(-1).body.rid, lost);
  // 판이 넘어간 것을 보면(앞 부탁이 됐거나 그사이 바뀌었다) 번호를 버린다. 잃은 답이 되풀이돼도 쌓이지 않는다
  env.queue.push(at(3));
  await env.hand.snapshot({fresh: true});
  env.queue.push(new Error('끊김'));
  await env.hand.act(body);
  assert.notEqual(env.calls.at(-1).body.rid, lost);
});

test('견적과 맡길 수는 서버가 받는 1부터 30,000까지만 받고, 종류는 꼴이 맞는 모르는 이름만 건너뛴다', async () => {
  const held = {state: 'held', rev: 3, offer: null, hold: {n: 0, d: 0, due: '2026-12-29', reclaim: '2027-01-02'}};
  for (const bad of [{offer: {n: 0, d: 0, due: '2026-12-29'}}, {offer: {n: 30001, d: 0, due: '2026-12-29'}}, {quote: {...order().quote, n: 0}}, held,
    {kind: null}, {kind: 7}, {kind: 'S15!'}])
    assert.equal(statusOf(status({orders: [order(bad)]})), null, JSON.stringify(bad));
  const {kind, ...noKind} = order();
  assert.equal(statusOf(status({orders: [noKind]})), null);
  assert.equal(statusOf(status({kinds: [...KINDS, {kind: null, n: 1, days: 1, fixes: 0, gets: ''}]})), null);
  assert.equal(statusOf(status({orders: [order(), order({id: ID2, kind: 'reel-30'})]})).orders.length, 1, '새 종류는 건너뛴다');
  // 틀린 수가 오면 앞의 상태를 그대로 두고 끊겼다고 알린다
  const env = setup();
  const key = await ready(env);
  env.queue.push({status: 200, data: {version: 1, status: status({orders: [order({offer: {n: 0, d: 0, due: '2026-12-29'}})]})}});
  const r = await env.hand.snapshot({fresh: true});
  assert.deepEqual([r.ok, r.code, r.hand.orders[0].offer.n, r.key], [true, 'NETWORK', 2900, key]);
});

test('바꾸는 부탁이 된 뒤에도 2분 동안 20초마다 상태를 다시 물어, 끊김이 풀리면 같은 상태여도 알린다', async () => {
  const env = setup({replies: [{status: 200, data: {version: 1, status: status({orders: []})}}]});
  const key = await ready(env);
  const asked = order({id: ID2, kind: 'photo', state: 'asked', rev: 0, quote: null, offer: null});
  env.queue.push({status: 200, data: {version: 1, status: status({orders: [asked]}), order: asked}});
  assert.equal((await env.hand.act({key, op: 'ask', kind: 'photo', brief: BRIEF})).ok, true);
  assert.deepEqual(env.timers.map(t => t.ms), [20000]);
  const quoted = order({id: ID2, kind: 'photo', state: 'quoted', rev: 1});
  env.queue.push({status: 200, data: {version: 1, status: status({orders: [quoted]})}});
  let before = env.changes();
  env.tick(20000);
  await env.timers[0].fn();
  assert.equal(env.changes(), before + 1);
  const seen = await env.hand.snapshot();
  assert.equal(seen.hand.orders[0].state, 'quoted');
  assert.equal(env.calls.length, 3, '다시 물은 상태를 10분 동안 쓴다');
  // 잠깐 끊겼다가 같은 상태로 이어지면 끊김이 풀린 것을 알린다
  env.queue.push(new Error('끊김'));
  await env.hand.snapshot({fresh: true});
  before = env.changes();
  env.queue.push({status: 200, data: {version: 1, status: status({orders: [quoted]})}});
  const back = await env.hand.snapshot({fresh: true});
  assert.equal(back.code, undefined);
  assert.equal(env.changes(), before + 1);
});

test('토큰을 기다리거나 답을 읽는 사이 계정이 바뀌면 앞 부탁을 그만두고, 늦은 답은 새 계정 상태에 섞지 않는다', async () => {
  let gate = null;
  const env = setup({token: () => gate || 'token-abc'});
  const key = await ready(env);
  let release;
  gate = new Promise(r => { release = () => r('token-old'); });
  const pending = env.hand.act({key, ...TAKE});
  await new Promise(r => setTimeout(r, 0));
  env.login({signedIn: true, sessionGeneration: 2, account: {synk_user_id: 'user-b'}});
  env.hand.accountChanged();
  gate = null;
  release();
  assert.deepEqual(await pending, {ok: false, code: 'LOGIN'});
  assert.equal(env.calls.length, 1, '바뀐 뒤 늦게 온 토큰으로 묻지 않는다');
  const other = await ready(env);
  let finish;
  env.queue.push(() => ({ok: true, status: 200, body: null,
    text: () => new Promise(r => { finish = () => r(JSON.stringify({version: 1, status: status({bought: 1})})); })}));
  const late = env.hand.act({key: other, ...TAKE});
  await new Promise(r => setTimeout(r, 0));
  env.login({signedIn: true, sessionGeneration: 3, account: {synk_user_id: 'user-c'}});
  env.hand.accountChanged();
  const before = env.changes();
  finish();
  assert.deepEqual(await late, {ok: false, code: 'LOGIN'});
  assert.equal(env.changes(), before, '앞 계정의 답으로 화면에 알리지 않는다');
  const fresh = await env.hand.snapshot();
  assert.equal(fresh.hand.bought, 3000, '새 계정 상태에 앞 답이 섞이지 않는다');
});

test('조각으로 오는 답은 이어 읽고, 2MB를 넘으면 그 자리에서 그만 읽어 앞의 상태를 그대로 두며, 읽지 않을 답은 본문을 닫는다', async () => {
  const raw = JSON.stringify({version: 1, status: status({bought: 2345})}), bytes = Buffer.from(raw);
  // 실제 fetch처럼 글자 가운데서 끊긴 조각으로 온다(한글 한 글자가 두 조각에 나뉜다)
  const cut = bytes.indexOf(Buffer.from('달')) + 1;
  const env = setup({replies: [() => new Response(new ReadableStream({start(c) { c.enqueue(bytes.subarray(0, cut)); c.enqueue(bytes.subarray(cut)); c.close(); }}), {status: 200})]});
  const first = await env.hand.snapshot();
  assert.deepEqual([first.ok, first.hand.bought, first.hand.orders[0].brief.name], [true, 2345, BRIEF.name]);
  // 끝없이 오는 답은 2MB를 넘는 조각에서 멈추고 나머지를 받지 않는다
  let sent = 0, stopped = false;
  env.queue.push(() => new Response(new ReadableStream({pull(c) { sent++; c.enqueue(new Uint8Array(512 * 1024).fill(32)); }, cancel() { stopped = true; }}), {status: 200}));
  const big = await env.hand.snapshot({fresh: true});
  assert.deepEqual([big.ok, big.code, big.hand.bought], [true, 'NETWORK', 2345]);
  assert.ok(stopped && sent <= 7, '조각 ' + sent);
  // 스트림이 없는 답도 같은 크기에서 받지 않는다
  env.queue.push({status: 200, data: ' '.repeat(2 * 1024 * 1024) + raw});
  assert.equal((await env.hand.snapshot({fresh: true})).code, 'NETWORK');
  // 로그인을 받지 않는다는 답은 본문을 읽지 않고 닫는다
  let closed = false;
  env.queue.push(() => new Response(new ReadableStream({cancel() { closed = true; }}), {status: 401}));
  assert.deepEqual(await env.hand.snapshot({fresh: true}), {ok: false, code: 'LOGIN'});
  assert.equal(closed, true);
});

test('부탁이 도는 중에 로그인이 바뀌거나 본체를 닫으면 요청을 끊고 다시 묻는 타이머를 거두며, 늦은 답으로 알리지 않는다', async () => {
  for (const how of ['account', 'dispose']) {
    const env = setup(), key = await ready(env);
    // 답을 잃은 부탁이 있어 상태를 다시 묻는 타이머가 돈다
    env.queue.push(new Error('끊김'));
    assert.equal((await env.hand.act({key, ...TAKE})).code, 'NETWORK');
    assert.equal(env.timers.length, 1);
    let signal = null, late;
    env.queue.push((_url, init) => { signal = init.signal; return new Promise((resolve, reject) => { late = resolve; signal.addEventListener('abort', () => reject(signal.reason), {once: true}); }); });
    const pending = env.hand.act({key, op: 'refuse', id: ID1, rev: 2});
    await new Promise(r => setTimeout(r, 0));
    assert.equal(signal?.aborted, false, how);
    const before = env.changes(), tick = env.timers[0].fn;
    if (how === 'account') {
      env.login({signedIn: true, sessionGeneration: 2, account: {synk_user_id: 'user-b'}});
      env.hand.accountChanged();
    } else env.hand.dispose();
    assert.deepEqual([signal.aborted, env.timers.length], [true, 0], how);
    late({ok: true, status: 200, body: null, text: async () => JSON.stringify({version: 1, status: status({bought: 1})})});
    const result = await pending;
    assert.deepEqual([result.ok, result.hand], [false, undefined], how);
    // 이미 시작한 다시 묻기도 앞 계정의 이름으로 묻거나 타이머를 다시 세우지 않는다
    const asked = env.calls.length;
    await tick();
    assert.deepEqual([env.changes(), env.timers.length, env.calls.length], [before, 0, asked], how);
    if (how === 'dispose') assert.equal((await env.hand.snapshot()).ok, false);
    else assert.equal((await env.hand.snapshot()).hand.bought, 3000, '새 계정 상태에 앞 답이 섞이지 않는다');
  }
});

test('계정을 쓸 수 없거나 이 앱을 받지 않는다는 답(403)은 로그인 실패로 보고 들고 있던 상태를 거둔다', async () => {
  for (const code of ['ACCOUNT_UNAVAILABLE', 'CLIENT_FORBIDDEN']) {
    const env = setup(), key = await ready(env);
    env.queue.push({status: 403, data: {error: {code, retryable: false}}});
    assert.deepEqual(await env.hand.snapshot({fresh: true}), {ok: false, code: 'LOGIN'}, code);
    assert.equal((await env.hand.open({key, id: ID1})).ok, false, code);
    assert.deepEqual(env.opened, []);
  }
});
