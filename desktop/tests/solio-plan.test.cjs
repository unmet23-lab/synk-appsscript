'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {createSolioPlan, stateOf, bodyOf, PLAN_URL} = require('../src/solio-plan.cjs');

const PAY = 'sc-' + 'b'.repeat(32) + '-1';
const LINK = 'https://synk.im/shift/solio/plan/#' + 'c'.repeat(64);
const MONTH = 'so-' + 'd'.repeat(32) + '-1-1', TAG = 'e'.repeat(16), WAS = 'f'.repeat(16);
const BUY = {version: 1, op: 'buy', pack: 300, won: 30000, terms: 'plan-v1', card: TAG};

function full(changes = {}) {
  return {
    sell: true, bought: true, plan: 'basic', from: 'paid', readerUntil: '', test: true, won: 19900, until: '2027-01-17', pay: MONTH, nextTag: WAS, overdue: '',
    next: null, late: null, busy: null, closing: false, notice: null, card: {name: '신한카드', last4: '1234', tag: TAG}, forget: false,
    refunding: 0, checking: 0,
    credits: {left: 130, held: 0, frozen: 0, soon: {n: 100, until: '2027-01-17'},
      bought: [{pay: PAY, n: 300, left: 30, held: 0, frozen: false, until: '2027-12-01', back: 3000, refund: ''}]},
    quote: {up: {won: 99000, seats: 3}, down: null, quit: {pay: MONTH, back: 12300, check: false, held: false}},
    plans: [{id: 'basic', won: 19900, credits: 100, seats: null}, {id: 'ultra', won: 99000, credits: 600, seats: 3}],
    packs: [100, 300, 1000, 3000].map(n => ({n, won: n * 100})), terms: 'plan-v1', termsUrl: 'https://synk.im/shift/solio/plan/terms/',
    ...changes,
  };
}

function setup({replies = [], token = 'token-abc', login = {signedIn: true, sessionGeneration: 1, account: {synk_user_id: 'user-a'}}} = {}) {
  const calls = [], opened = [], timers = [];
  let auth = login, clock = Date.parse('2026-12-17T01:00:00Z'), changes = 0;
  const queue = [...replies];
  const plan = createSolioPlan({
    getAuthState: () => auth,
    getAccessToken: async () => (typeof token === 'function' ? token() : token),
    fetcher: async (url, init) => {
      calls.push({url, init, body: JSON.parse(init.body)});
      const next = queue.length ? queue.shift() : {status: 200, data: {version: 1, ok: true, state: full()}};
      if (typeof next === 'function') return next(url, init);
      if (next instanceof Error) throw next;
      return {ok: next.status === 200, status: next.status, body: null, text: async () => (typeof next.data === 'string' ? next.data : JSON.stringify(next.data))};
    },
    openExternal: async link => { opened.push(link); },
    changed: () => { changes++; },
    now: () => clock,
    setTimer: (fn, ms) => { const t = {fn, ms, unref() {}}; timers.push(t); return t; },
    clearTimer: t => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); },
  });
  return {
    plan, calls, opened, timers, queue,
    tick: ms => { clock += ms; }, login: value => { auth = value; }, changes: () => changes,
    fire: async () => { const t = timers.shift(); await t.fn(); },
  };
}

test('서버 상태는 꼴이 맞을 때만 받고, 금액 한 칸이라도 틀리면 상태 전체를 받지 않는다', () => {
  assert.deepEqual(stateOf(full()).credits.bought[0], {pay: PAY, n: 300, left: 30, held: 0, frozen: false, until: '2027-12-01', back: 3000, refund: ''});
  assert.equal(stateOf(full()).credits.soonBought, null);
  assert.deepEqual(stateOf(full({credits: {...full().credits, soonBought: {n: 120, until: '2026-12-31'}}})).credits.soonBought, {n: 120, until: '2026-12-31'});
  assert.deepEqual(stateOf({sell: false, bought: false, plan: 'free', from: 'none', readerUntil: ''}),
    {sell: false, bought: false, plan: 'free', from: 'none', readerUntil: ''});
  for (const bad of [
    full({won: -1}), full({won: 1.5}), full({won: '19900'}), full({refunding: 2 ** 60}), full({plan: 'gold'}), full({until: '1/17'}),
    full({card: {name: '신한카드\u0000', last4: '1234', tag: TAG}}), full({card: {name: '신한카드', last4: '12345', tag: TAG}}),
    full({card: {name: '신한카드', last4: '1234'}}), full({late: {until: '2027-01-20', again: ''}}),
    full({quote: {up: null, down: null, quit: {pay: PAY, back: 100, check: false, held: false}}}),
    full({next: {do: 'later', at: '2027-01-17', won: 0}}), full({termsUrl: 'https://evil.example/terms'}), full({terms: 'plan v1'}),
    full({credits: {...full().credits, bought: [{...full().credits.bought[0], pay: 'so-x'}]}}),
    full({quote: {up: {won: 99000}, down: null, quit: null}}), full({plans: new Array(4).fill(full().plans[0])}), null, [], 'state',
  ]) assert.equal(stateOf(bad), null);
  // [1218 앱 GA9 GA10] 글이어야 할 칸에 글이 아닌 값(없음, 배열)이 오거나, 꼴만 맞고 달력에 없는 날이면 상태 전체를 받지 않는다
  const {terms: _terms, ...noTerms} = full();
  for (const bad of [
    noTerms, full({terms: null}), full({termsUrl: undefined}), full({pay: [MONTH]}), full({nextTag: [WAS]}), full({card: {name: '신한카드', last4: ['1234'], tag: TAG}}),
    full({card: {name: '신한카드', last4: '1234', tag: [TAG]}}), full({credits: {...full().credits, bought: [{...full().credits.bought[0], pay: [PAY]}]}}),
    full({quote: {up: null, down: null, quit: {pay: [MONTH], back: 100, check: false, held: false}}}),
    full({until: '2027-02-29'}), full({until: '2027-13-40'}), full({until: '2027-04-31'}), full({credits: {...full().credits, soon: {n: 100, until: '2027-00-10'}}}),
  ]) assert.equal(stateOf(bad), null, JSON.stringify(bad));
  assert.equal(stateOf(full({until: '2028-02-29'})).until, '2028-02-29', '윤년의 2월 29일은 받는다');
  // 서버가 나중에 새 종류의 알림이나 까닭을 더해도 옛 앱이 상태를 통째로 버리지 않는다
  const later = stateOf(full({busy: {why: 'order'}, notice: {kind: 'gift', at: 'soon'}}));
  assert.deepEqual([later.busy, later.notice, later.won], [{why: ''}, null, 19900]);
  assert.deepEqual(stateOf(full({notice: {kind: 'seat', at: '2027-01-17'}})).notice, {kind: 'seat', at: '2027-01-17'});
  assert.deepEqual(stateOf(full({late: {until: '2027-01-20', again: '2027-01-18', won: 9900}})).late, {until: '2027-01-20', again: '2027-01-18', won: 9900});
});

test('화면의 부탁은 서버가 받는 꼴만 건너보내고 열쇠는 떼어 낸다', () => {
  const key = 'k';
  assert.deepEqual(bodyOf({key, version: 1, op: 'stop', pay: MONTH, was: WAS}), {version: 1, op: 'stop', pay: MONTH, was: WAS});
  assert.deepEqual(bodyOf({key, version: 1, op: 'ticket', for: 'card'}), {version: 1, op: 'ticket', for: 'card'});
  assert.deepEqual(bodyOf({key, version: 1, op: 'ticket', for: 'join', plan: 'basic', won: 19900, terms: 'plan-v1'}).plan, 'basic');
  assert.deepEqual(bodyOf({key, ...BUY}), BUY);
  assert.deepEqual(bodyOf({key, version: 1, op: 'keep', pay: MONTH, do: 'up', was: WAS}), {version: 1, op: 'keep', pay: MONTH, do: 'up', was: WAS});
  assert.deepEqual(bodyOf({key, version: 1, op: 'forget', card: TAG}), {version: 1, op: 'forget', card: TAG});
  assert.deepEqual(bodyOf({key, version: 1, op: 'up', won: 99000, terms: 'plan-v1', pay: MONTH, was: WAS}).pay, MONTH);
  // 결제일이 지났는데 아직 결제하지 못한 날과 이번 기간의 결제 번호. 옛 서버가 두 칸을 보내지 않아도 상태를 받는다
  assert.deepEqual([stateOf(full({overdue: '2027-01-19'})).overdue, stateOf(full()).pay], ['2027-01-19', MONTH]);
  const {pay, overdue, ...old} = full();
  assert.deepEqual([stateOf(old).pay, stateOf(old).overdue], ['', '']);
  for (const bad of [full({pay: PAY}), full({overdue: 'soon'}), full({nextTag: 'x'})]) assert.equal(stateOf(bad), null);
  assert.equal(stateOf(full({nextTag: ''})).nextTag, '');
  assert.deepEqual(bodyOf({key, version: 1, op: 'quit', pay: MONTH, back: 12300}), {version: 1, op: 'quit', pay: MONTH, back: 12300});
  assert.deepEqual(bodyOf({key, version: 1, op: 'refund', pay: PAY, won: 3000}).pay, PAY);
  for (const bad of [
    {version: 1, op: 'stop', pay: MONTH, was: WAS}, {key, version: 2, op: 'stop', pay: MONTH, was: WAS}, {key, version: 1, op: 'stop', pay: MONTH, was: WAS, extra: 1}, {key, version: 1, op: 'state'},
    {key, version: 1, op: 'gift', pc: 'a'.repeat(64)}, {key, version: 1, op: 'ticket', for: 'join', plan: 'free', won: 0, terms: 'plan-v1'},
    {key, ...BUY, card: ''}, {key, ...BUY, ask: '6f1c2d3e-4b5a-4c6d-8e7f-001122334455'}, {key, version: 1, op: 'buy', pack: 300, won: 30000, terms: 'plan-v1'},
    {key, version: 1, op: 'quit', pay: MONTH, back: -1}, {key, version: 1, op: 'quit', pay: PAY, back: 0}, {key, version: 1, op: 'quit', back: 12300},
    {key, version: 1, op: 'up', won: 99000, terms: 'plan v1', pay: MONTH, was: WAS}, {key, version: 1, op: 'up', won: 99000, terms: 'plan-v1'},
    {key, version: 1, op: 'stop'}, {key, version: 1, op: 'stop', pay: PAY, was: WAS}, {key, version: 1, op: 'keep', pay: MONTH},
    {key, version: 1, op: 'stop', pay: MONTH}, {key, version: 1, op: 'stop', pay: MONTH, was: 'x'}, {key, version: 1, op: 'keep', pay: MONTH, do: 'up'},
    {key, version: 1, op: 'up', won: 99000, terms: 'plan-v1', pay: MONTH},
    {key, version: 1, op: 'keep', pay: MONTH, do: 'later', was: WAS}, {key, version: 1, op: 'forget'}, {key, version: 1, op: 'forget', card: 'x'},
    null, [],
  ]) assert.equal(bodyOf(bad), null, JSON.stringify(bad));
  // [1218 앱 GA9 GA12 카본 A3] 한 칸만 바꾼 부탁: 글이어야 할 칸에 배열이나 없음이 오거나 묶음이 0개 이하면 거절한다
  for (const bad of [
    {key, ...BUY, terms: undefined}, {key, ...BUY, terms: null}, {key, ...BUY, terms: ['plan-v1']}, {key, ...BUY, card: [TAG]}, {key, ...BUY, pack: 0}, {key, ...BUY, pack: -300},
    {key, version: 1, op: 'ticket', for: 'credits', pack: 0, won: 0, terms: 'plan-v1'},
    {key, version: 1, op: 'stop', pay: [MONTH], was: WAS}, {key, version: 1, op: 'stop', pay: MONTH, was: [WAS]},
    {key, version: 1, op: 'forget', card: [TAG]}, {key, version: 1, op: 'refund', pay: [PAY], won: 3000}, {key, version: 1, op: 'quit', pay: [MONTH], back: 0},
    {key, version: 1, op: 'up', won: 99000, terms: ['plan-v1'], pay: MONTH, was: WAS},
  ]) assert.equal(bodyOf(bad), null, JSON.stringify(bad));
  assert.equal(bodyOf({key, version: 1, op: 'ticket', for: 'credits', pack: 100, won: 10000, terms: 'plan-v1'}).pack, 100);
});

test('상태는 로그인 토큰으로 회사 서버에 묻고 10분 동안 다시 묻지 않는다. 로그인을 받지 않으면 앞의 상태도 거둔다', async () => {
  const s = setup({replies: [
    {status: 200, data: {version: 1, ok: true, state: full()}},
    {status: 200, data: {version: 1, ok: true, state: full({won: 99000, plan: 'ultra'})}},
    {status: 503, data: {error: {code: 'TEMPORARY_UNAVAILABLE', retryable: true}}},
    {status: 401, data: {error: {code: 'AUTH_REQUIRED', retryable: false}}},
  ]});
  const first = await s.plan.snapshot();
  assert.equal(first.ok, true);
  assert.equal(first.plan.until, '2027-01-17');
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].url, PLAN_URL);
  assert.deepEqual(s.calls[0].body, {version: 1, op: 'state'});
  assert.equal(s.calls[0].init.headers.Authorization, 'Bearer token-abc');
  assert.deepEqual([s.calls[0].init.method, s.calls[0].init.redirect, s.calls[0].init.credentials], ['POST', 'error', 'omit']);
  s.tick(9 * 60000);
  assert.equal((await s.plan.snapshot()).key, first.key);
  assert.equal(s.calls.length, 1);
  assert.equal((await s.plan.snapshot({fresh: true})).plan.plan, 'ultra');
  // 잠깐 끊기면 앞의 상태를 그대로 보이고 끊긴 것만 알린다
  const down = await s.plan.snapshot({fresh: true});
  assert.deepEqual([down.ok, down.code, down.plan.plan], [true, 'NETWORK', 'ultra']);
  assert.deepEqual(await s.plan.snapshot({fresh: true}), {ok: false, code: 'LOGIN'});
  assert.ok(s.changes() >= 3);
});

test('함께 들어온 상태 요청은 한 번만 묻고, 로그인이 바뀌면 열쇠가 바뀌어 앞 화면의 부탁을 받지 않는다', async () => {
  let release;
  const s = setup({replies: [() => new Promise(resolve => { release = () => resolve({ok: true, status: 200, body: null, text: async () => JSON.stringify({version: 1, ok: true, state: full()})}); })]});
  const a = s.plan.snapshot(), b = s.plan.snapshot();
  await new Promise(r => setImmediate(r));
  release();
  const [x, y] = await Promise.all([a, b]);
  assert.equal(s.calls.length, 1);
  assert.equal(x.key, y.key);
  s.login({signedIn: true, sessionGeneration: 2, account: {synk_user_id: 'user-a'}});
  assert.deepEqual(await s.plan.act({key: x.key, version: 1, op: 'stop', pay: MONTH, was: WAS}), {ok: false, code: 'STALE'});
  const fresh = await s.plan.snapshot();
  assert.notEqual(fresh.key, x.key);
  s.login({signedIn: false});
  assert.deepEqual(await s.plan.snapshot(), {ok: false, code: 'LOGIN'});
  assert.deepEqual(await s.plan.act({key: fresh.key, version: 1, op: 'stop', pay: MONTH, was: WAS}), {ok: false, code: 'LOGIN'});
});

test('답을 기다리는 사이 로그인이 바뀌면 그 답을 버린다', async () => {
  let release;
  const s = setup({replies: [{status: 200, data: {version: 1, ok: true, state: full()}},
    () => new Promise(resolve => { release = () => resolve({ok: true, status: 200, body: null, text: async () => JSON.stringify({version: 1, ok: true, state: full({plan: 'ultra'})})}); })]});
  const {key} = await s.plan.snapshot();
  const pending = s.plan.act({key, version: 1, op: 'stop', pay: MONTH, was: WAS});
  await new Promise(r => setImmediate(r));
  s.login({signedIn: true, sessionGeneration: 9, account: {synk_user_id: 'user-b'}});
  s.plan.accountChanged();
  release();
  assert.deepEqual(await pending, {ok: false, code: 'LOGIN'});
  const next = await s.plan.snapshot();
  assert.equal(next.plan.plan, 'basic');
});

test('카드 등록 쪽은 서버가 준 synk.im 주소일 때만 브라우저로 열고, 이용표가 살아 있는 동안 20초마다 상태를 다시 묻는다', async () => {
  const s = setup({replies: [
    {status: 200, data: {version: 1, ok: true, state: full()}},
    {status: 200, data: {version: 1, ok: true, state: full(), link: LINK, until: '2026-12-17'}},
    {status: 200, data: {version: 1, ok: true, state: full({card: {name: '국민카드', last4: '9876', tag: TAG}})}},
    {status: 200, data: {version: 1, ok: true, state: full(), link: 'https://evil.example/#' + 'c'.repeat(64)}},
  ]});
  const {key} = await s.plan.snapshot();
  const result = await s.plan.act({key, version: 1, op: 'ticket', for: 'card'});
  assert.equal(result.ok, true);
  assert.deepEqual(s.opened, [LINK]);
  assert.deepEqual(s.calls[1].body, {version: 1, op: 'ticket', for: 'card'});
  assert.equal(s.timers.length, 1);
  assert.equal(s.timers[0].ms, 20000);
  s.tick(20000);
  await s.fire();
  assert.equal((await s.plan.snapshot()).plan.card.last4, '9876');
  assert.equal(s.timers.length, 1);
  // 다른 곳을 가리키는 주소는 열지 않는다
  assert.deepEqual(await s.plan.act({key, version: 1, op: 'ticket', for: 'card'}), {ok: false, code: 'NETWORK', plan: (await s.plan.snapshot()).plan});
  assert.deepEqual(s.opened, [LINK]);
  // 이용표가 지나면 더 묻지 않는다
  s.tick(16 * 60000);
  await s.fire();
  assert.equal(s.timers.length, 0);
});

test('서버가 거절한 부탁은 그 까닭과 새 상태를 함께 돌려주고, 돈 일은 한 번에 하나씩 보낸다', async () => {
  const order = [];
  let release;
  const s = setup({replies: [
    {status: 200, data: {version: 1, ok: true, state: full()}},
    () => new Promise(resolve => { order.push('quit'); release = () => resolve({ok: true, status: 200, body: null, text: async () => JSON.stringify({version: 1, ok: false, code: 'CHANGED', state: full({quote: {up: null, down: null, quit: {pay: MONTH, back: 11000, check: false, held: false}}})})}); }),
    () => { order.push('refund'); return {ok: true, status: 200, body: null, text: async () => JSON.stringify({version: 1, ok: true, state: full({refunding: 3000})})}; },
    {status: 429, data: {error: {code: 'RATE_LIMITED', retryable: true}}},
    {status: 200, data: '<html>'},
    {status: 200, data: {version: 1, ok: true, state: full({won: -5})}},
  ]});
  const {key} = await s.plan.snapshot();
  const quit = s.plan.act({key, version: 1, op: 'quit', pay: MONTH, back: 12300});
  const refund = s.plan.act({key, version: 1, op: 'refund', pay: PAY, won: 3000});
  await new Promise(r => setImmediate(r));
  assert.deepEqual(order, ['quit']);
  release();
  const done = await quit;
  assert.deepEqual([done.ok, done.code, done.plan.quote.quit.back], [false, 'CHANGED', 11000]);
  assert.deepEqual([(await refund).ok, (await refund).plan.refunding], [true, 3000]);
  assert.deepEqual(order, ['quit', 'refund']);
  assert.deepEqual(await s.plan.act({key, version: 1, op: 'stop', pay: MONTH, was: WAS}), {ok: false, code: 'RATE'});
  assert.deepEqual(await s.plan.act({key, version: 1, op: 'stop', pay: MONTH, was: WAS}), {ok: false, code: 'NETWORK'});
  assert.deepEqual(await s.plan.act({key, version: 1, op: 'stop', pay: MONTH, was: WAS}), {ok: false, code: 'NETWORK'});
  assert.deepEqual(await s.plan.act({key, version: 1, op: 'stop', extra: true}), {ok: false, code: 'VALUE'});
  assert.equal(s.calls.length, 6);
});

test('답을 잃은 충전을 다시 누르면 같은 요청 번호를 보내 두 번 거두지 않고, 결과를 받은 뒤에는 새 번호를 보낸다', async () => {
  const good = {status: 200, data: {version: 1, ok: true, state: full()}};
  const s = setup({replies: [good, new Error('끊김'), good, good]});
  const {key} = await s.plan.snapshot();
  const buy = (input = {}) => s.plan.act({key, ...BUY, ...input}), asks = () => s.calls.filter(c => c.body.op === 'buy').map(c => c.body.ask);
  assert.deepEqual(await buy(), {ok: false, code: 'NETWORK'});
  assert.equal(s.timers.length, 1, '답만 잃었을 수 있어 상태를 다시 묻는다');
  assert.equal((await buy()).ok, true);
  assert.equal((await buy()).ok, true);
  const [lost, again, fresh] = asks();
  assert.match(lost, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
  assert.equal(again, lost);
  assert.notEqual(fresh, lost);
  // 다른 묶음은 다른 충전이다
  s.queue.push(new Error('끊김'), good);
  await buy();
  await buy({pack: 100, won: 10000});
  const [, , , first, other] = asks();
  assert.notEqual(other, first);
  // [1218 앱 GA1] 다시 물은 상태에 새 충전이나 월 결제가 보여도 그것이 이 번호의 것인지 앱은 모른다. 이 번호의 결과를 받을 때까지 같은 번호로 보낸다
  const paid = full({credits: {...full().credits, bought: [...full().credits.bought, {...full().credits.bought[0], pay: 'sc-' + 'f'.repeat(32) + '-1'}]}});
  s.queue.push(new Error('끊김'), {status: 200, data: {version: 1, ok: true, state: paid}}, {status: 200, data: {version: 1, ok: true, state: full({busy: {why: 'month'}})}}, good, good);
  await buy();
  await s.plan.snapshot({fresh: true});
  await s.plan.snapshot({fresh: true});
  await buy();
  await buy();
  const last = asks().slice(-3);
  assert.equal(last[0], first, '다른 묶음을 사도 답을 못 받은 충전의 번호는 그대로다');
  assert.equal(last[1], last[0], '결과를 받기 전에는 같은 번호');
  assert.notEqual(last[2], last[0], '결과를 받은 뒤에는 새 번호');
});

test('답을 기다리는 결제가 생기면 끝나는 대로 보이게 다시 묻고, 열여섯 분이 지나면 그만 묻는다', async () => {
  const waiting = {status: 200, data: {version: 1, ok: false, code: 'WAITING', state: full({busy: {why: 'credits'}})}};
  const busy = {status: 200, data: {version: 1, ok: true, state: full({busy: {why: 'credits'}})}};
  const s = setup({replies: [{status: 200, data: {version: 1, ok: true, state: full()}}, waiting, busy, busy]});
  const {key} = await s.plan.snapshot();
  assert.equal(s.timers.length, 0);
  assert.equal((await s.plan.act({key, ...BUY})).code, 'WAITING');
  assert.equal(s.timers.length, 1);
  s.tick(20000);
  await s.fire();
  assert.equal(s.timers.length, 1);
  assert.equal((await s.plan.snapshot()).plan.busy.why, 'credits');
  // 아직도 기다리는 중이라고 해서 묻는 시간을 늘리지 않는다
  s.tick(16 * 60000);
  await s.fire();
  assert.equal(s.timers.length, 0);
});

test('누른 일과 엇갈려 늦게 온 옛 상태는 그 일의 새 상태를 덮지 않는다', async () => {
  let release;
  const s = setup({replies: [
    {status: 200, data: {version: 1, ok: true, state: full()}},
    () => new Promise(resolve => { release = () => resolve({ok: true, status: 200, body: null, text: async () => JSON.stringify({version: 1, ok: true, state: full()})}); }),
    {status: 200, data: {version: 1, ok: true, state: full({next: {do: 'stop', at: '2027-01-17', won: 0}})}},
  ]});
  const {key} = await s.plan.snapshot();
  const old = s.plan.snapshot({fresh: true});
  await new Promise(r => setImmediate(r));
  assert.equal((await s.plan.act({key, version: 1, op: 'stop', pay: MONTH, was: WAS})).plan.next.do, 'stop');
  release();
  assert.equal((await old).plan.next.do, 'stop');
  assert.equal((await s.plan.snapshot()).plan.next.do, 'stop');
});

test('토큰을 못 받거나 이상한 토큰이면 보내지 않고, 닫은 뒤에는 묻지 않는다', async () => {
  const s = setup({token: 'has space'});
  assert.deepEqual(await s.plan.snapshot(), {ok: false, code: 'LOGIN'});
  assert.equal(s.calls.length, 0);
  const t = setup({token: () => { throw new Error('x'); }});
  assert.deepEqual(await t.plan.snapshot(), {ok: false, code: 'LOGIN'});
  const u = setup();
  u.plan.dispose();
  assert.deepEqual(await u.plan.snapshot(), {ok: false, code: 'LOGIN'});
  assert.equal(u.calls.length, 0);
});

test('약관은 서버가 준 synk.im 주소만 열고, 상태를 받기 전이나 다른 주소면 열지 않는다', async () => {
  const s = setup({replies: [
    {status: 200, data: {version: 1, ok: true, state: full()}},
  ]});
  // 상태를 받기 전에는 열 주소가 없다
  assert.deepEqual(await s.plan.terms(), {ok: false, code: 'NETWORK'});
  assert.deepEqual(s.opened, []);
  await s.plan.snapshot();
  assert.deepEqual(await s.plan.terms(), {ok: true});
  assert.deepEqual(s.opened, ['https://synk.im/shift/solio/plan/terms/']);
  assert.equal(s.calls.length, 1, '약관을 여는 데 서버에 다시 묻지 않는다');
  // 브라우저를 열지 못하면 그렇게 말한다
  const broken = createSolioPlan({getAuthState: () => ({signedIn: true, sessionGeneration: 1, account: {synk_user_id: 'user-a'}}), getAccessToken: async () => 'token-abc',
    fetcher: async () => ({ok: true, status: 200, body: null, text: async () => JSON.stringify({version: 1, ok: true, state: full()})}),
    openExternal: async () => { throw new Error('no browser'); }});
  await broken.snapshot();
  assert.deepEqual(await broken.terms(), {ok: false, code: 'BROWSER'});
  // 로그인이 없으면 열지 않는다
  s.login({signedIn: false});
  assert.deepEqual(await s.plan.terms(), {ok: false, code: 'LOGIN'});
  assert.equal(s.opened.length, 1);
});

test('[1218 앱 GA2] 첫 답이 오기 전에 같은 충전이 두 번 들어와도 같은 번호로 보내고, 다시 로그인한 같은 사람도 결과를 받기 전의 번호를 이어 쓴다', async () => {
  let release;
  const good = {status: 200, data: {version: 1, ok: true, state: full()}};
  const s = setup({replies: [good, () => new Promise(resolve => { release = () => resolve({ok: true, status: 200, body: null, text: async () => JSON.stringify({version: 1, ok: true, state: full()})}); })]});
  const {key} = await s.plan.snapshot();
  const one = s.plan.act({key, ...BUY}), two = s.plan.act({key, ...BUY});
  await new Promise(r => setImmediate(r));
  release();
  assert.equal((await one).ok, true);
  assert.equal((await two).ok, true);
  const asks = s.calls.filter(c => c.body.op === 'buy').map(c => c.body.ask);
  assert.equal(asks.length, 2);
  assert.equal(asks[1], asks[0], '두 번째 부탁은 서버에서 앞 결제의 결과를 받는다');
  // 답을 잃은 번호는 다른 사람에게 가지 않고, 같은 사람이 다시 로그인하면 이어 쓴다
  s.queue.push(new Error('끊김'));
  await s.plan.act({key, ...BUY});
  const lost = s.calls.at(-1).body.ask;
  s.login({signedIn: true, sessionGeneration: 2, account: {synk_user_id: 'user-b'}});
  const b = await s.plan.snapshot();
  await s.plan.act({key: b.key, ...BUY});
  assert.notEqual(s.calls.at(-1).body.ask, lost, '다른 사람은 제 번호를 쓴다');
  s.login({signedIn: true, sessionGeneration: 3, account: {synk_user_id: 'user-a'}});
  const a = await s.plan.snapshot();
  await s.plan.act({key: a.key, ...BUY});
  assert.equal(s.calls.at(-1).body.ask, lost, '다시 로그인한 같은 사람은 결과를 받기 전의 번호를 이어 쓴다');
});

test('[1218 앱 GA3] 서버가 결과를 모른다고 답한 충전은 번호를 그대로 두고 다시 묻는다. 거절된 상태 조회는 받은 상태로 치지 않는다', async () => {
  const s = setup({replies: [
    {status: 200, data: {version: 1, ok: true, state: full()}},
    {status: 200, data: {version: 1, ok: false, code: 'NETWORK', state: full()}},
    {status: 200, data: {version: 1, ok: false, state: full()}},
    {status: 200, data: {version: 1, ok: false, code: 'NETWORK', state: full({plan: 'ultra', won: 99000})}},
  ]});
  const {key} = await s.plan.snapshot();
  assert.equal((await s.plan.act({key, ...BUY})).code, 'NETWORK');
  assert.equal(s.timers.length, 1, '답을 잃은 때처럼 다시 묻는다');
  assert.equal((await s.plan.act({key, ...BUY})).code, 'NETWORK', '까닭이 빠진 거절도 결과를 모르는 것으로 본다');
  const asks = s.calls.filter(c => c.body.op === 'buy').map(c => c.body.ask);
  assert.equal(asks[1], asks[0]);
  // 상태를 묻는 일에 거절이 오면 앞서 받은 상태를 그대로 두고 받지 못했다고 알린다
  const read = await s.plan.snapshot({fresh: true});
  assert.deepEqual([read.ok, read.code, read.plan.plan], [true, 'NETWORK', 'basic']);
});

test('[1218 앱 GA4] 판매 중이던 상태에서 판매가 닫힌 다섯 칸 상태가 오면 앞의 판매 상태를 거둔다', async () => {
  const shut = {sell: false, bought: false, plan: 'free', from: 'none', readerUntil: ''};
  const s = setup({replies: [{status: 200, data: {version: 1, ok: true, state: full()}}, {status: 200, data: {version: 1, ok: true, state: shut}}]});
  assert.equal((await s.plan.snapshot()).plan.sell, true);
  const after = await s.plan.snapshot({fresh: true});
  assert.deepEqual([after.ok, after.code, after.plan], [true, undefined, shut]);
});

test('[1218 앱 GA5] 로그인을 받지 않는다는 답은 본문이 비었거나 JSON이 아니어도 로그인 실패로 보고 앞의 상태를 거둔다', async () => {
  for (const data of ['', '<html>401</html>']) {
    const s = setup({replies: [{status: 200, data: {version: 1, ok: true, state: full()}}, {status: 401, data}]});
    await s.plan.snapshot();
    const before = s.changes();
    assert.deepEqual(await s.plan.snapshot({fresh: true}), {ok: false, code: 'LOGIN'}, JSON.stringify(data));
    assert.ok(s.changes() > before, '화면에 알린다');
    const t = setup({replies: [{status: 200, data: {version: 1, ok: true, state: full()}}, {status: 401, data}]});
    const {key} = await t.plan.snapshot();
    assert.deepEqual(await t.plan.act({key, version: 1, op: 'stop', pay: MONTH, was: WAS}), {ok: false, code: 'LOGIN'});
  }
});

test('[1218 앱 GA7 카본 A2] 누른 일보다 먼저 시작한 조회가 늦게 실패해도 그 일의 새 상태를 지우지 않고, 같은 실패가 되풀이되면 다시 알리지 않는다', async () => {
  for (const late of [{status: 503, data: {error: {code: 'TEMPORARY_UNAVAILABLE', retryable: true}}}, {status: 401, data: {error: {code: 'AUTH_REQUIRED', retryable: false}}}]) {
    let release;
    const s = setup({replies: [
      {status: 200, data: {version: 1, ok: true, state: full()}},
      () => new Promise(resolve => { release = () => resolve({ok: false, status: late.status, body: null, text: async () => JSON.stringify(late.data)}); }),
      {status: 200, data: {version: 1, ok: true, state: full({next: {do: 'stop', at: '2027-01-17', won: 0}})}},
    ]});
    const {key} = await s.plan.snapshot();
    const old = s.plan.snapshot({fresh: true});
    await new Promise(r => setImmediate(r));
    assert.equal((await s.plan.act({key, version: 1, op: 'stop', pay: MONTH, was: WAS})).ok, true);
    release();
    const seen = await old;
    assert.deepEqual([seen.ok, seen.code, seen.plan?.next?.do], [true, undefined, 'stop'], String(late.status));
    assert.equal((await s.plan.snapshot()).plan.next.do, 'stop');
  }
  // 끊긴 채로 다시 물어도 처음 한 번만 알린다(알림을 받은 화면이 곧바로 다시 물어 끝없이 돌지 않게)
  const down = {status: 503, data: {error: {code: 'TEMPORARY_UNAVAILABLE', retryable: true}}};
  const s = setup({replies: [down, down, down]});
  await s.plan.snapshot();
  const once = s.changes();
  await s.plan.snapshot();
  await s.plan.snapshot();
  assert.deepEqual([once, s.changes()], [1, 1]);
});

test('[1218 앱 GA8] 토큰을 기다리는 동안에도 시한과 계정 바뀜을 따르고, 늦게 온 토큰으로는 보내지 않는다', async () => {
  const calls = [], gives = [];
  // AbortSignal.timeout의 타이머는 프로세스를 붙잡지 않으니 잠깐 붙잡아 둔다. 끝없이 붙잡지 않게 한 번만 건다
  const alive = setTimeout(() => {}, 10000);
  const make = limit => createSolioPlan({
    getAuthState: () => ({signedIn: true, sessionGeneration: 1, account: {synk_user_id: 'user-a'}}),
    getAccessToken: () => new Promise(resolve => { gives.push(resolve); }),
    fetcher: async (url, init) => { calls.push(init); return {ok: true, status: 200, body: null, text: async () => JSON.stringify({version: 1, ok: true, state: full()})}; },
    openExternal: async () => {}, limit,
  });
  try {
    const slow = make(30);
    const started = Date.now();
    assert.deepEqual(await slow.snapshot(), {ok: false, code: 'NETWORK'});
    assert.ok(Date.now() - started < 5000);
    // 계정이 바뀌면 기다리던 일이 바로 끝난다
    const held = make(60000);
    const pending = held.snapshot();
    for (let i = 0; i < 20 && gives.length < 2; i++) await new Promise(r => setImmediate(r));
    held.accountChanged();
    assert.deepEqual(await pending, {ok: false, code: 'LOGIN'});
    for (const give of gives) give('token-abc');
    await new Promise(r => setTimeout(r, 20));
    assert.equal(calls.length, 0, '늦게 온 토큰으로 보내지 않는다');
    slow.dispose();
    held.dispose();
  } finally {
    clearTimeout(alive);
  }
});

test('[1218 앱 GA11] 카드 등록 쪽을 여는 사이 로그인이 바뀌면 앞 로그인의 상태를 돌려주지 않는다', async () => {
  for (const broken of [false, true]) {
    let finish, auth = {signedIn: true, sessionGeneration: 1, account: {synk_user_id: 'user-a'}};
    const replies = [{version: 1, ok: true, state: full()}, {version: 1, ok: true, state: full(), link: LINK, until: '2026-12-17'}];
    const plan = createSolioPlan({
      getAuthState: () => auth, getAccessToken: async () => 'token-abc',
      fetcher: async () => ({ok: true, status: 200, body: null, text: async () => JSON.stringify(replies.shift() || {version: 1, ok: true, state: full()})}),
      openExternal: () => new Promise((resolve, reject) => { finish = () => (broken ? reject(new Error('no browser')) : resolve()); }),
    });
    const {key} = await plan.snapshot();
    const pending = plan.act({key, version: 1, op: 'ticket', for: 'card'});
    for (let i = 0; i < 40 && !finish; i++) await new Promise(r => setImmediate(r));
    auth = {signedIn: true, sessionGeneration: 2, account: {synk_user_id: 'user-b'}};
    plan.accountChanged();
    finish();
    assert.deepEqual(await pending, {ok: false, code: 'LOGIN'}, broken ? '열지 못함' : '열림');
    plan.dispose();
  }
});

test('[1218 앱 카본 A4] 답 본문은 나눠 와도 모아 읽고 256KB를 넘으면 받지 않는다. 계정이 바뀌거나 닫으면 하던 요청을 끊는다', async () => {
  const body = JSON.stringify({version: 1, ok: true, state: full()});
  const chunks = (text, size) => ({async *[Symbol.asyncIterator]() { const b = Buffer.from(text); for (let i = 0; i < b.length; i += size) yield b.subarray(i, i + size); }});
  const make = reply => createSolioPlan({getAuthState: () => ({signedIn: true, sessionGeneration: 1, account: {synk_user_id: 'user-a'}}), getAccessToken: async () => 'token-abc',
    fetcher: async (url, init) => reply(init), openExternal: async () => {}});
  const split = make(() => ({ok: true, status: 200, body: chunks(body, 7), text: async () => { throw new Error('본문은 한 번만 읽는다'); }}));
  assert.equal((await split.snapshot()).plan.until, '2027-01-17');
  const huge = JSON.stringify({version: 1, ok: true, state: full(), pad: 'x'.repeat(256 * 1024)});
  assert.deepEqual(await make(() => ({ok: true, status: 200, body: chunks(huge, 65536), text: async () => huge})).snapshot(), {ok: false, code: 'NETWORK'});
  assert.deepEqual(await make(() => ({ok: true, status: 200, body: null, text: async () => huge})).snapshot(), {ok: false, code: 'NETWORK'});
  for (const end of ['accountChanged', 'dispose']) {
    let seen;
    const hold = make(init => { seen = init.signal; return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))); });
    const pending = hold.snapshot();
    for (let i = 0; i < 20 && !seen; i++) await new Promise(r => setImmediate(r));
    hold[end]();
    assert.equal(seen.aborted, true, end);
    assert.deepEqual(await pending, {ok: false, code: 'LOGIN'}, end);
  }
});

test('[1218 앱 둘째 GA1] 강제 조회를 기다리는 사이 누른 일이 끊겨 실패해도, 그 조회가 로그인 거절로 끝나면 앞의 상태를 거두고 화면에 알린다', async () => {
  let release;
  const s = setup({replies: [
    {status: 200, data: {version: 1, ok: true, state: full()}},
    () => new Promise(resolve => { release = () => resolve({ok: false, status: 401, body: null, text: async () => JSON.stringify({error: {code: 'AUTH_REQUIRED', retryable: false}})}); }),
    new Error('끊김'),
  ]});
  const {key} = await s.plan.snapshot();
  const old = s.plan.snapshot({fresh: true});
  await new Promise(r => setImmediate(r));
  assert.deepEqual(await s.plan.act({key, version: 1, op: 'stop', pay: MONTH, was: WAS}), {ok: false, code: 'NETWORK'});
  const before = s.changes();
  release();
  assert.deepEqual(await old, {ok: false, code: 'LOGIN'}, '카드와 결제 정보가 남지 않는다');
  assert.ok(s.changes() > before, '화면에 알린다');
  // 누른 일이 새 상태를 받았으면 늦게 온 거절은 그 상태를 지우지 않는다(위 GA7 시험)
});

test('[1218 앱 둘째 GA2] 차례를 기다리는 사이 계정이 바뀌어도, 늦게 거절된 토큰이 아무도 받지 않은 오류로 남지 않는다', async () => {
  let given = 0;
  const s = setup({token: () => { if (given++ === 0) return 'token-abc'; throw new Error('로그인이 끝났습니다'); }});
  const {key} = await s.plan.snapshot();
  const loose = [], onLoose = error => { loose.push(error); };
  process.on('unhandledRejection', onLoose);
  try {
    const pending = s.plan.act({key, version: 1, op: 'stop', pay: MONTH, was: WAS});
    s.plan.accountChanged();
    assert.deepEqual(await pending, {ok: false, code: 'LOGIN'});
    for (let i = 0; i < 3; i++) await new Promise(r => setImmediate(r));
    assert.equal(given, 2, '차례가 돌 때 토큰을 물었다');
    assert.deepEqual(loose, []);
  } finally {
    process.off('unhandledRejection', onLoose);
  }
});

test('[1218 앱 둘째 GA3] 로그인 거절은 본문을 읽기 전에 가르고, 누른 일이 로그인 거절로 끝나면 상태를 거둔 것을 한 번 알린다', async () => {
  let cancels = 0;
  const cut = () => ({ok: false, status: 401, text: async () => { throw new Error('끊김'); },
    body: {async *[Symbol.asyncIterator]() { throw new Error('끊김'); }, cancel: async () => { cancels++; }}});
  const s = setup({replies: [{status: 200, data: {version: 1, ok: true, state: full()}}, cut]});
  await s.plan.snapshot();
  assert.deepEqual(await s.plan.snapshot({fresh: true}), {ok: false, code: 'LOGIN'}, '읽다가 끊긴 본문도 로그인 실패다');
  assert.equal(cancels, 1, '읽지 않은 본문은 닫는다');
  // 누른 일이 로그인 거절로 끝나면 상태를 거두고 화면에 한 번 알린다. 알림을 받은 화면이 다시 물어도 같은 실패에는 다시 알리지 않는다
  const t = setup({replies: [{status: 200, data: {version: 1, ok: true, state: full()}}, {status: 401, data: ''}, {status: 401, data: ''}, {status: 401, data: ''}]});
  const {key} = await t.plan.snapshot();
  const before = t.changes();
  assert.deepEqual(await t.plan.act({key, version: 1, op: 'stop', pay: MONTH, was: WAS}), {ok: false, code: 'LOGIN'});
  assert.equal(t.changes(), before + 1, '상태를 거둔 것을 화면에 알린다');
  const asked = t.calls.length;
  assert.deepEqual(await t.plan.snapshot(), {ok: false, code: 'LOGIN'});
  assert.equal(t.calls.length, asked + 1, '거둔 뒤에는 서버에 다시 묻는다');
  assert.equal(t.changes(), before + 1, '같은 실패에는 다시 알리지 않는다');
  // 누른 일이 다시 로그인 거절을 받아도 이미 거둔 상태라 다시 알리지 않는다
  assert.deepEqual(await t.plan.act({key, version: 1, op: 'stop', pay: MONTH, was: WAS}), {ok: false, code: 'LOGIN'});
  assert.equal(t.calls.length, asked + 2, '누른 일은 서버에 보낸다');
  assert.equal(t.changes(), before + 1, '누른 일의 같은 로그인 거절에도 다시 알리지 않는다');
});
