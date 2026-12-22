import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Duplex } from 'node:stream';
import { Store, hash } from './store.mjs';
import { createSolioOrders, SOLIO_ORDERS_PATH as path } from './solio-orders.mjs';
import { createOwnerAlertsService } from './owner-alerts.mjs';
import { createSolioBilling, planMark } from './solio-billing.mjs';
import { createSolioCredits } from './solio-credits.mjs';
import { SOLIO_BILLING as B, SOLIO_CREDITS as C, SOLIO_ORDERS as O } from './solio-plans.mjs';
import { atHour, kstDay, addDays } from './solio-plan-math.mjs';

const users = Array.from({ length: 12 }, (_, i) => 'aaaaaaaa-bbbb-4000-8000-' + String(i).padStart(12, '0'));
const [A, D, E, F] = users, BY = 'sample-admin', day = 86400000, start = atHour('2027-01-31', 12);
const brief = { name: '가상 가게', line: '시험용', field: '사진', goods: '앨범', guests: '', where: '', mood: '', avoid: '' };
const quote = { ...O.kinds.photo, say: '자료 요청' };
const made = { link: 'https://drive.google.com/fixture', say: '전달' };
const url = new URL(path, 'https://company.example.test'), adminPath = '/api/admin/solio-orders';
const env = { SOLIO_PLAN_API_SECRET: 'synthetic-orders-secret-only', SOLIO_PLAN_STORE_ID: 'orders-test-shop-does-not-exist',
  SOLIO_PLAN_TEST_CHANNEL_KEY: 'fictional-order-test-channel', SOLIO_PLAN_TEST_ACCOUNTS: users.map(planMark).join('.'),
  SOLIO_PLAN_TEST_OPEN: ['test', B.won.basic, B.won.ultra, 'KRW', B.terms].join('-') };
const payId = i => 'sc-' + String(i).padStart(32, '0') + '-1';
let sequence = 0;
const rid = () => 'request_' + (++sequence);
const ask = (kind = 'photo') => ({ op: 'ask', kind, brief, rid: rid() });
const act = ({ id, rev }, op, data = {}) => ({ id, rev, op, rid: rid(), ...data });
const accept = row => act(row, 'take', { n: row.offer.n, due: row.offer.due });
const keys = obj => Object.keys(obj).sort();
const sale = { version: 1, op: 'ticket', for: 'credits', pack: 3000, won: 3000 * C.won, terms: B.terms };
const planPath = '/api/native/solio/plan', cardPath = '/api/store/solio-plan/card';

// 실제 결제 대신 이 시험에서 등록한 카드와 충전만 조회한다.
function portone(now) {
  const payments = new Map();
  return async (address, init) => {
    const [, group, id, action] = new URL(address).pathname.split('/').map(decodeURIComponent);
    const storeId = env.SOLIO_PLAN_STORE_ID, channel = { type: 'TEST', key: env.SOLIO_PLAN_TEST_CHANNEL_KEY };
    if (group === 'billing-keys') {
      if (init.method === 'DELETE') return Response.json({ deletedAt: new Date(now()).toISOString() });
      return Response.json({ status: 'ISSUED', storeId, billingKey: id, customer: { id: planMark(A) }, channels: [channel],
        methods: [{ type: 'BillingKeyPaymentMethodCard', card: { number: '****-****-****-4321', name: '시험카드' } }] });
    }
    if (group === 'payments' && action === 'billing-key') {
      const p = JSON.parse(init.body);
      payments.set(id, { id, storeId, channel, currency: p.currency, billingKey: p.billingKey, status: 'PAID',
        amount: { ...p.amount, paid: p.amount.total, discount: 0, cancelled: 0 }, paidAt: new Date(now()).toISOString(), cancellations: [] });
      return Response.json({});
    }
    if (group === 'payments' && init.method === 'GET' && payments.has(id)) return Response.json(payments.get(id));
    throw new Error('시험에 없는 요청');
  };
}

function setup(t, { alerts = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'solio-orders-')), store = new Store(dir);
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  const s = { store, at: start, selling: true, logs: [], undos: [], notified: [], pushed: [] };
  const now = () => s.at, fetcher = portone(now);
  // 알림 회귀 시험에서만 실제 대표 알림 서비스를 주입한다.
  if (alerts) {
    const notify = ids => s.notified.push({ ids, tx: !!store.db?.isTransaction });
    s.ownerAlerts = createOwnerAlertsService({
      store,
      clock: () => new Date(s.at).toISOString(),
      onChange: ids => { notify(ids); s.pushed.push({ ids, tx: !!store.db?.isTransaction }); },
      onInternalChange: notify,
    });
  }
  const options = { store, now, fetcher, ...(s.ownerAlerts ? { ownerAlerts: s.ownerAlerts } : {}),
    stopping: () => !!s.stop, log: x => s.logs.push(x), clientAddress: req => req.user,
    identity: async req => { await s.wait?.(); return req.user; },
    body: async (req, limits) => {
      s.limits = limits;
      if (Buffer.byteLength(JSON.stringify(req.input)) > limits.maxBytes) throw Object.assign(Error(), { status: 413 });
      return req.input;
    },
    send: (res, http, data) => Object.assign(res, { http, data }) };
  s.boot = (mode = 'TEST') => {
    const credits = s.credits = createSolioCredits({ store, now, mode });
    const billing = s.billing = createSolioBilling({ ...options, env: mode === 'TEST' ? env : mode ? { SOLIO_PLAN_LIVE_OPEN: '' } : {},
      credits, sweep: () => s.orders.sweep() });
    s.orders = createSolioOrders({ ...options, credits, billing: { ...billing,
      sellable: user => s.selling && (mode === 'LIVE' || billing.sellable(user)),
      undoDiscount: (...args) => { s.undos.push(args); return billing.undoDiscount(...args); } } });
  };
  s.boot();
  s.post = async (input, user = A, extra = {}, target = url) => {
    const res = {}, req = { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, input, user, ...extra };
    assert.equal(await s.orders(req, res, target), true);
    return res;
  };
  s.owner = async (input, user = A, code = '') => {
    const { http, data } = await s.post(input, user);
    if (code) {
      const expected = { INVALID_INPUT: 400, NOT_FOUND: 404, TEMPORARY_UNAVAILABLE: 503, RATE_LIMITED: 429 }[code] || 409;
      assert.deepEqual([http, data.error], [expected, { code, retryable: [503, 429].includes(expected) }], input?.op);
      if (expected !== 409) assert.deepEqual(keys(data), ['error']);
      else {
        assert.deepEqual(data.status, s.orders.status(user));
        if (!['CLOSED', 'LIMIT_OPEN', 'LIMIT_DAY', 'MODE'].includes(code)) assert.equal(data.order.id, input.id);
        else assert.ok(!('order' in data));
      }
    } else {
      assert.deepEqual([http, data.version], [200, 1], JSON.stringify([input?.op, data.error]));
      assert.deepEqual(data.status, s.orders.status(user));
    }
    return data;
  };
  s.admin = (input, code = '') => {
    const result = s.orders.admin(input, BY);
    assert.deepEqual([result.ok, result.code || ''], [!code, code], input?.op + ' ' + JSON.stringify(result.code));
    // 409 거절에는 지금 줄이 실리고, 잘못된 입력 · 없는 줄 · 다른 판매 설정 · 잠시 실패에는 싣지 않는다
    if (code) assert.equal(!!result.row, !['INVALID_INPUT', 'NOT_FOUND', 'MODE', 'TEMPORARY_UNAVAILABLE'].includes(code), code);
    if (result.row) assert.equal(result.row.id, input.id);
    return result;
  };
  s.staff = (row, op, fields, code) => s.admin(act(row, op, fields), code).row;
  s.get = row => s.admin({ op: 'get', id: row.id }).row;
  s.raw = row => store.get('solioOrders', row.id);
  s.view = (row, user = A) => s.orders.status(user).orders.find(r => r.id === row.id);
  s.ask = async (kind, user) => (await s.owner(ask(kind), user)).order;
  s.quoted = async (kind = 'photo', user = A, fields = {}) => {
    const row = s.staff(await s.ask(kind, user), 'quote', { ...quote, ...fields });
    return s.view(row, user);
  };
  s.take = async (row, user) => (await s.owner(accept(row), user)).order;
  s.held = async (kind, user, fields) => s.take(await s.quoted(kind, user, fields), user);
  s.trouble = async (row, why = 'diff', user = A) => (await s.owner(act(row, 'trouble', { why }), user)).order;
  s.give = (n = 1000, i = 1, until = s.at + 365 * day, user = A, kind = 'bought') => {
    const id = payId(i);
    assert.deepEqual(s.credits.give(user, { id, kind, n, until, pay: kind === 'gift' ? null : id }), { ok: true, again: false });
    return id;
  };
  s.perk = (user = A, discount = 0, until = s.at + 28 * day, pay = 'period-1') => {
    store.put('solioPlans', 'TEST:' + user, { v: 1, user, mode: 'TEST', rev: 1, state: 'active', plan: 'ultra', ultra: B.discount.from,
      period: { until, pay }, perks: { discount, review: 0 }, drop: [] });
  };
  s.wallet = (user = A) => store.get('solioCredits', user);
  s.logsFor = (row, act) => store.all('solioCreditLog').filter(e => e.id === 'o:' + row.id && e.act === act);
  s.destroyHold = row => {
    const w = s.wallet();
    w.holds = w.holds.filter(h => h.id !== 'o:' + row.id);
    store.put('solioCredits', A, w);
  };
  return s;
}

function registerBoss(store, active = true) {
  store.put('users', 'boss', { id: 'boss', active, role: 'admin' });
  store.put('settings', 'workspaceOwner', { userId: 'boss' });
}

test('새 의뢰와 문제 신고마다 대표에게만 커밋 뒤 1회 알림을 남기고 민감정보를 숨긴다', async t => {
  const s = setup(t, { alerts: true });
  registerBoss(s.store);
  s.store.put('users', 'other-admin', { id: 'other-admin', active: true, role: 'admin' });
  s.give();

  const reqAsk = ask();
  const r1 = (await s.owner(reqAsk)).order;
  assert.equal(r1.rev, 1);
  assert.equal(s.raw(r1).alert, undefined);
  assert.ok(!('alert' in r1) && !('alert' in s.get(r1)));
  // 같은 요청 번호 재전송은 중복 알림을 남기지 않는다.
  const r1Dup = (await s.owner(reqAsk)).order;
  assert.equal(r1Dup.id, r1.id);
  assert.equal(s.store.all('ownerAlerts').length, 1);

  const q1 = s.view(s.staff(r1, 'quote', quote));
  const h1 = await s.take(q1);
  const m1 = s.staff(h1, 'made', made);
  const reqTrouble = act(m1, 'trouble', { why: 'fix' });
  const t1 = (await s.owner(reqTrouble)).order;
  const t1Dup = (await s.owner(reqTrouble)).order;
  assert.equal(t1Dup.rev, t1.rev);
  assert.equal(s.store.all('ownerAlerts').length, 2);

  // 다시 납품한 뒤 새 문제 신고는 다시 1회 알린다.
  const m2 = s.staff(t1, 'made', made);
  const t2 = await s.trouble(m2, 'open');
  assert.equal(s.raw(t2).alert, undefined);

  const rawAlerts = s.store.all('ownerAlerts');
  assert.equal(rawAlerts.length, 3);
  assert.deepEqual(rawAlerts.map(r => r.action).sort(), ['solio-ask', 'solio-trouble', 'solio-trouble']);
  assert.equal(s.notified.length, 3);
  assert.ok(s.notified.every(n => n.tx === false && n.ids.length === 1 && n.ids[0] === 'boss'));
  assert.equal(s.ownerAlerts.list({ id: 'other-admin' }).notifications.length, 0);
  const list = s.ownerAlerts.list({ id: 'boss' }).notifications;
  assert.equal(list.length, 3);
  for (const item of rawAlerts) {
    assert.equal(item.ownerId, 'boss');
    assert.equal(item.actorId, null);
    assert.equal(item.href, undefined);
    assert.equal(item.orderId, r1.id);
    assert.equal(s.orders.admin({ op: 'get', notice: item.id }, 'boss').row.id, r1.id);
    assert.equal(s.orders.admin({ op: 'get', notice: item.id }, 'other-admin').code, 'NOT_FOUND');
    assert.ok(item.text.includes('솔리오') && item.text.includes('맡기기') && item.text.includes('관리자'));
    for (const secret of [A, BY, brief.name, brief.line, reqAsk.rid, reqTrouble.rid, r1.id, made.link, '1000']) {
      assert.ok(!item.text.includes(secret), secret);
    }
  }
  assert.deepEqual(s.pushed, s.notified);
  assert.deepEqual(list.map(item => item.title).sort(), ['솔리오 맡기기 문제 신고', '솔리오 맡기기 문제 신고', '솔리오 맡기기 새 의뢰']);
  for (const item of list) {
    assert.equal(item.href, '/?tab=admin#solioNotice=' + item.id.slice('owner-alert:'.length));
    assert.ok(!item.href.includes(r1.id));
    assert.notEqual(item.pushEligible, false);
    assert.ok(item.title === '솔리오 맡기기 새 의뢰' || item.title === '솔리오 맡기기 문제 신고');
  }
  assert.equal(list.filter(row => row.pushEligible !== false).length, 3);

  // 다른 유형 알림은 기존 전송 방식을 유지한다.
  const other = s.ownerAlerts.record({ actorId: 'boss', action: 'cs-urgent', text: '긴급 문의 확인' });
  assert.ok(other);
  assert.equal(s.notified.length, 4);
  assert.deepEqual(s.notified[3], { ids: ['boss'], tx: false });
  assert.deepEqual(s.pushed, s.notified);
  const afterList = s.ownerAlerts.list({ id: 'boss' }).notifications;
  const pushable = afterList.map(row => ({ ...row })).filter(row => row.pushEligible !== false);
  assert.equal(pushable.length, 4);
  assert.equal(pushable.find(row => row.id === 'owner-alert:' + other.id).title, '긴급 고객 문의');
  assert.equal(s.orders.admin({ op: 'get', notice: other.id }, 'boss').code, 'NOT_FOUND');
  s.store.put('settings', 'workspaceOwner', { userId: 'other-admin' });
  assert.equal(s.ownerAlerts.list({ id: 'boss' }).notifications.filter(n => n.href.includes('solioNotice')).length, 0);
  assert.throws(() => s.ownerAlerts.read({ id: 'boss' }, list[0].id), { status: 404 });
  assert.equal(s.ownerAlerts.readAll({ id: 'boss' }).count, 1);
  assert.ok(rawAlerts.every(row => !s.store.get('ownerAlerts', row.id).readAt));
  for (const by of ['boss', 'other-admin']) assert.equal(s.orders.admin({ op: 'get', notice: rawAlerts[0].id }, by).code, 'NOT_FOUND');
});

test('같은 시각에 사내 알림 200개가 있어도 방금 등록한 의뢰 알림을 남긴다', async t => {
  const s = setup(t, { alerts: true });
  registerBoss(s.store);
  s.give();
  for (let i=0; i<200; i++) {
    const id='z-'+i;
    s.store.put('ownerAlerts', id, { schema:1, id, ownerId:'boss', actorId:null, action:'solio-ask',
      text:'이전 의뢰', createdAt:new Date(s.at).toISOString(), readAt:null });
  }
  const order = await s.ask();
  const saved = s.store.all('ownerAlerts');
  assert.equal(saved.length, 200);
  assert.equal(saved.filter(row => row.text !== '이전 의뢰').length, 1);
  assert.ok(!saved.some(row => row.id === 'z-0'));
  assert.ok(saved.some(row => row.id === 'z-199'));
  assert.equal(s.raw(order).alert, undefined);
});

for (const close of [false, true]) test('문제 신고 알림 저장 실패 후 '+(close?'계정을 지우면 즉시 중단한다':'재시작하면 한 번만 알린다'), async t => {
  const s = setup(t, { alerts: true });
  registerBoss(s.store);
  s.give();
  const order = await s.ask();
  const accepted = await s.take(s.view(s.staff(order, 'quote', quote)));
  const copy = s.staff(accepted, 'made', made);
  const realPut = s.store.put.bind(s.store);
  s.store.put = (kind, key, value) => {
    if (kind === 'ownerAlerts') throw new Error('alert-db-fail');
    return realPut(kind, key, value);
  };
  const issue = await s.trouble(copy, 'fix');
  assert.equal(s.raw(issue).alert.op, 'trouble');
  s.store.put = realPut;
  if (close) {
    s.orders.closeAccount(A);
    assert.equal(s.raw(issue).alert, undefined);
  }
  s.boot();
  s.orders.sweep();
  s.orders.sweep();
  assert.equal(s.raw(issue).alert, undefined);
  assert.equal(s.store.all('ownerAlerts').filter(r => r.action === 'solio-trouble').length, close ? 0 : 1);
});

test('알림 저장 실패에도 의뢰는 보존되고 재시작 뒤 정리에서 다시 보낸다', async t => {
  const s = setup(t, { alerts: true });
  registerBoss(s.store);
  s.give();
  const realPut = s.store.put.bind(s.store);
  let failAlerts = true;
  s.store.put = (kind, key, value) => {
    if (failAlerts && kind === 'ownerAlerts') throw new Error('alert-db-fail');
    return realPut(kind, key, value);
  };

  const order = await s.ask();
  assert.equal(order.rev, 1);
  assert.equal(s.store.all('ownerAlerts').length, 0);
  assert.equal(s.notified.length, 0);
  assert.ok(s.raw(order).alert);
  const listed = s.admin({ op: 'list' });
  assert.equal(listed.ok, true);
  assert.ok(Array.isArray(listed.rows));
  assert.ok(listed.rows.some(r => r.id === order.id));
  assert.ok(!('alert' in s.view(order)) && !('alert' in s.get(order)) && listed.rows.every(r => !('alert' in r)));
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 1 });
  assert.equal(s.store.all('ownerAlerts').length, 0);
  assert.equal(s.notified.length, 0);

  // 장애 복구 후 재시작하면 정리에서 1회 재시도하고 rev는 바꾸지 않는다.
  failAlerts = false;
  s.store.put = realPut;
  s.boot();
  assert.deepEqual(s.orders.sweep(), { done: 1, failed: 0 });
  assert.equal(s.store.all('ownerAlerts').length, 1);
  assert.equal(s.store.all('ownerAlerts')[0].action, 'solio-ask');
  assert.deepEqual(s.notified, [{ ids: ['boss'], tx: false }]);
  assert.equal(s.raw(order).alert, undefined);
  assert.equal(s.raw(order).rev, 1);
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
  assert.equal(s.store.all('ownerAlerts').length, 1);
});

test('알림 저장 뒤 주문 내부표시 제거 실패 시 알림을 롤백하고 다음 정리에서 한 번만 보낸다', async t => {
  const s = setup(t, { alerts: true });
  registerBoss(s.store);
  s.give();
  const realPut = s.store.put.bind(s.store);
  let alertPuts = 0, clearFails = 0, order;
  s.store.put = (kind, key, value) => {
    if (kind === 'ownerAlerts') alertPuts += 1;
    if (kind === 'solioOrders' && s.store.get('solioOrders', key)?.alert && !value?.alert) {
      clearFails += 1;
      throw new Error('order-alert-clear-fail');
    }
    return realPut(kind, key, value);
  };
  try {
    order = await s.ask();
    assert.equal(order.rev, 1);
    assert.equal(alertPuts, 1);
    assert.equal(clearFails, 1);
    assert.equal(s.store.all('ownerAlerts').length, 0);
    assert.ok(s.raw(order)?.alert);
    assert.equal(s.raw(order).rev, 1);
    assert.equal(s.notified.length, 0);
    assert.equal(s.pushed.length, 0);
  } finally {
    s.store.put = realPut;
  }

  assert.deepEqual(s.orders.sweep(), { done: 1, failed: 0 });
  assert.equal(s.store.all('ownerAlerts').length, 1);
  assert.equal(s.store.all('ownerAlerts')[0].action, 'solio-ask');
  assert.deepEqual(s.notified, [{ ids: ['boss'], tx: false }]);
  assert.deepEqual(s.pushed, s.notified);
  assert.equal(s.raw(order).alert, undefined);
  assert.equal(s.raw(order).rev, 1);
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
  assert.equal(s.store.all('ownerAlerts').length, 1);
  assert.equal(s.notified.length, 1);
});

test('대표 미등록 · 비활성 보류 알림은 대표 복구 후에만 전달하고 이후 철회 · 만료 · 다른 모드 · 계정 지움은 추가하지 않는다', async t => {
  const s = setup(t, { alerts: true });
  s.store.put('users', 'other-admin', { id: 'other-admin', active: true, role: 'admin' });
  const o0 = await s.ask('photo', A);
  assert.equal(o0.state, 'asked');
  assert.ok(s.raw(o0).alert);
  assert.equal(s.store.all('ownerAlerts').length, 0);
  assert.equal(s.ownerAlerts.list({ id: 'other-admin' }).notifications.length, 0);
  registerBoss(s.store, false);
  const o1 = await s.ask('photo', D);
  assert.equal(o1.state, 'asked');
  assert.ok(s.raw(o1).alert);
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
  assert.ok(s.raw(o0).alert && s.raw(o1).alert);
  assert.equal(s.store.all('ownerAlerts').length, 0);
  assert.equal(s.ownerAlerts.list({ id: 'other-admin' }).notifications.length, 0);
  assert.equal(s.notified.length, 0);
  registerBoss(s.store, true);
  assert.deepEqual(s.orders.sweep(), { done: 2, failed: 0 });
  assert.equal(s.store.all('ownerAlerts').length, 2);
  assert.equal(s.ownerAlerts.list({ id: 'other-admin' }).notifications.length, 0);
  assert.equal(s.ownerAlerts.list({ id: 'boss' }).notifications.length, 2);
  assert.equal(s.notified.length, 2);
  assert.ok(s.notified.every(n => n.tx === false && n.ids.length === 1 && n.ids[0] === 'boss'));
  assert.equal(s.raw(o0).alert, undefined);
  assert.equal(s.raw(o1).alert, undefined);
  assert.equal(s.raw(o0).rev, 1);
  assert.equal(s.raw(o1).rev, 1);
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
  assert.equal(s.store.all('ownerAlerts').length, 2);

  const realPut = s.store.put.bind(s.store);
  let failAlerts = true;
  s.store.put = (kind, key, value) => {
    if (failAlerts && kind === 'ownerAlerts') throw new Error('alert-db-fail');
    return realPut(kind, key, value);
  };
  const oWithdraw = await s.ask('s15', A);
  const oExpire = await s.ask('s15', D);
  const oMode = await s.ask('photo', E);
  const oClosed = await s.ask('photo', F);
  failAlerts = false;
  s.store.put = realPut;

  // 철회 · 다른 모드 · 종료 · 계정 지움 · 상태 변경 · 만료에서는 기존 2건에서 추가 전송하지 않는다.
  await s.owner(act(oWithdraw, 'withdraw'), A);
  assert.equal(s.raw(oWithdraw).alert, undefined);
  s.boot('LIVE');
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
  assert.ok(s.raw(oMode).alert);
  s.boot('TEST');
  s.stop = true;
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
  s.stop = false;
  s.orders.closeAccount(F);
  assert.ok(s.raw(oClosed).account);
  assert.equal(s.raw(oClosed).alert, undefined);
  s.staff(oMode, 'quote', quote);
  assert.equal(s.raw(oMode).alert, undefined);
  s.at += O.noQuoteDays * day;
  assert.equal(s.orders.sweep().failed, 0);
  assert.equal(s.raw(oExpire).end.how, 'no-quote');
  assert.equal(s.raw(oExpire).alert, undefined);
  assert.equal(s.raw(oClosed).alert, undefined);
  assert.equal(s.store.all('ownerAlerts').length, 2);
  assert.equal(s.notified.length, 2);
});

test('철회 · 만료 · 계정 지움 · 종료 · 모드 격리에서는 알림을 보내지 않는다', async t => {
  const s = setup(t, { alerts: true });
  registerBoss(s.store, true);
  const realPut = s.store.put.bind(s.store);
  let failAlerts = true;
  s.store.put = (kind, key, value) => {
    if (failAlerts && kind === 'ownerAlerts') throw new Error('alert-db-fail');
    return realPut(kind, key, value);
  };
  const oWithdraw = await s.ask('s15', A);
  const oExpire = await s.ask('s15', D);
  const oMode = await s.ask('photo', E);
  const oClosed = await s.ask('photo', F);
  failAlerts = false;
  s.store.put = realPut;

  // 철회 · 다른 모드 · 종료 · 계정 지움 · 상태 변경 · 만료에서는 전송하지 않는다.
  await s.owner(act(oWithdraw, 'withdraw'), A);
  assert.equal(s.raw(oWithdraw).alert, undefined);
  s.boot('LIVE');
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
  assert.ok(s.raw(oMode).alert);
  s.boot('TEST');
  s.stop = true;
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
  s.stop = false;
  s.orders.closeAccount(F);
  assert.ok(s.raw(oClosed).account);
  assert.equal(s.raw(oClosed).alert, undefined);
  s.staff(oMode, 'quote', quote);
  assert.equal(s.raw(oMode).alert, undefined);
  s.at += O.noQuoteDays * day;
  assert.equal(s.orders.sweep().failed, 0);
  assert.equal(s.raw(oExpire).end.how, 'no-quote');
  assert.equal(s.raw(oClosed).alert, undefined);
  assert.equal(s.store.all('ownerAlerts').length, 0);
  assert.equal(s.notified.length, 0);
});

test('사내 전용 알림이 200건을 넘어도 기존 대표 알림을 보존하고 읽기 채널을 분리한다', t => {
  const s = setup(t);
  registerBoss(s.store, true);
  const fixedAt = '2026-04-01T00:00:00.000Z';
  let nowAt = fixedAt;
  const externalCalls = [];
  const internalCalls = [];
  const alerts = createOwnerAlertsService({
    store: s.store,
    clock: () => nowAt,
    onChange: ids => externalCalls.push(ids),
    onInternalChange: ids => internalCalls.push(ids),
  });
  const otherOwnerAlert = {
    schema: 1,
    id: randomUUID(),
    ownerId: 'other-owner',
    actorId: null,
    action: 'solio-ask',
    text: '다른 소유자 알림',
    createdAt: fixedAt,
    readAt: null,
  };
  s.store.put('ownerAlerts', otherOwnerAlert.id, otherOwnerAlert);

  const urgent = alerts.record({ actorId: 'boss', action: 'cs-urgent', text: '기존 긴급 문의' });
  assert.ok(urgent);
  assert.equal(urgent.createdAt, fixedAt);
  assert.deepEqual(externalCalls, [['boss']]);
  assert.deepEqual(internalCalls, []);

  for (let i = 0; i < 201; i++) {
    alerts.record({
      actorId: null,
      action: i % 2 === 0 ? 'solio-ask' : 'solio-trouble',
      text: `솔리오 사내 알림 ${i}`,
    });
  }
  assert.equal(externalCalls.length, 1);
  assert.equal(internalCalls.length, 201);

  const bossStored = s.store.all('ownerAlerts').filter(row => row.ownerId === 'boss');
  assert.equal(bossStored.length, 201);
  assert.ok(s.store.get('ownerAlerts', urgent.id));
  assert.equal(bossStored.filter(row => row.action === 'cs-urgent').length, 1);
  assert.equal(bossStored.filter(row => row.action === 'solio-ask' || row.action === 'solio-trouble').length, 200);
  assert.equal(s.store.get('ownerAlerts', otherOwnerAlert.id)?.id, otherOwnerAlert.id);

  const listed = alerts.list({ id: 'boss' });
  assert.equal(listed.notifications.length, 201);
  assert.equal(listed.unreadCount, 201);
  const listedUrgent = listed.notifications.find(item => item.id === `owner-alert:${urgent.id}`);
  assert.ok(listedUrgent);
  assert.equal(listedUrgent.title, '긴급 고객 문의');
  assert.ok(!('pushEligible' in listedUrgent));
  const expectedIds = [...bossStored]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
    .map(row => `owner-alert:${row.id}`);
  assert.deepEqual(listed.notifications.map(item => item.id), expectedIds);

  externalCalls.length = 0;
  internalCalls.length = 0;
  const oneInternal = bossStored.find(row => row.action === 'solio-ask' || row.action === 'solio-trouble');
  assert.ok(oneInternal);
  const readInternal = alerts.read({ id: 'boss' }, `owner-alert:${oneInternal.id}`);
  assert.equal(readInternal.ok, true);
  assert.equal(readInternal.unreadCount, 200);
  assert.equal(externalCalls.length, 0);
  assert.deepEqual(internalCalls, [['boss']]);

  externalCalls.length = 0;
  internalCalls.length = 0;
  const readUrgent = alerts.read({ id: 'boss' }, `owner-alert:${urgent.id}`);
  assert.equal(readUrgent.ok, true);
  assert.equal(readUrgent.unreadCount, 199);
  assert.deepEqual(externalCalls, [['boss']]);
  assert.equal(internalCalls.length, 0);

  externalCalls.length = 0;
  internalCalls.length = 0;
  const readAllInternal = alerts.readAll({ id: 'boss' });
  assert.deepEqual(readAllInternal, { ok: true, count: 199, unreadCount: 0 });
  assert.equal(externalCalls.length, 0);
  assert.deepEqual(internalCalls, [['boss']]);

  nowAt = '2026-04-01T00:00:01.000Z';
  alerts.record({ actorId: 'boss', action: 'cs-urgent', text: '혼합 확인 기존 문의' });
  alerts.record({ actorId: null, action: 'solio-trouble', text: '혼합 확인 사내 알림' });
  externalCalls.length = 0;
  internalCalls.length = 0;
  const readAllMixed = alerts.readAll({ id: 'boss' });
  assert.deepEqual(readAllMixed, { ok: true, count: 2, unreadCount: 0 });
  assert.deepEqual(externalCalls, [['boss']]);
  assert.equal(internalCalls.length, 0);
});

test('값 표와 손님 답에는 공개할 칸만 있고 요청서와 관리 메모는 암호화된다', async t => {
  const s = setup(t);
  assert.equal(path, '/api/native/solio/orders');
  assert.ok([O, O.hosts, O.kinds, O.kinds.photo, O.kinds.s15].every(Object.isFrozen));
  assert.equal(O.live, false);
  const initial = await s.owner({ op: 'status' }, A.toUpperCase());
  assert.deepEqual(initial, { version: 1, status: { open: true, today: '2027-01-31', bought: 0, asksLeft: 5, ever: false, orders: [],
    kinds: [{ kind: 's15', n: 2900, days: 10, fixes: 2, gets: '15초 세로 영상 한 편' },
      { kind: 'photo', n: 1000, days: 3, fixes: 2, gets: '제품을 든 사진 5장' }] } });
  const input = ask(), r = (await s.owner(input, A.toUpperCase())).order;
  assert.deepEqual(r, { id: hash(A + '/' + input.rid).slice(0, 32), rev: 1, kind: 'photo', state: 'asked', brief, asked: '2027-01-31',
    quote: null, offer: null, hold: null, made: null, trouble: null, fixesLeft: 0, end: null });
  const memo = '담당자만 읽는 메모', q = s.staff(r, 'quote', { ...quote, memo });
  const raw = s.raw(q);
  assert.deepEqual(keys(raw), 'v id user mode kind state rev brief asked quote hold made trouble fixUsed check end acts admin refunds account purged'.split(' ').sort());
  assert.ok([brief.name, BY, memo].every(v => !JSON.stringify(raw).includes(v)));
  assert.deepEqual(s.store.decrypt(raw.brief), brief);
  assert.equal(s.store.decrypt(raw.admin[0].note), memo);
  assert.equal(raw.quote.by, hash(BY));
  assert.equal(raw.admin[0].by, hash(BY));
  assert.deepEqual(keys(raw.acts[0]), ['at', 'op', 'rev', 'rid', 'state', 'who']);
  assert.deepEqual(q.notes, [{ act: 'quote', at: start, text: memo }]);
  assert.deepEqual(q.quote, { ...quote, at: start, until: start + 7 * day, round: 1 });
  assert.deepEqual(s.view(q).quote, { ...quote, until: '2027-02-07', round: 1 });
  assert.deepEqual(s.view(q).offer, { n: 1000, d: 0, due: '2027-02-03' });
  s.give();
  const h = await s.take(s.view(q));
  assert.deepEqual(h.hold, { n: 1000, d: 0, due: '2027-02-03', reclaim: '2027-02-07' });
  const m = s.staff(h, 'made', made);
  assert.deepEqual(m.hold, { n: 1000, list: 1000, d: 0, won: 0, due: atHour('2027-02-04', 0), dueDay: '2027-02-03', at: start });
  assert.deepEqual(m.made, { ...made, at: start, auto: start + 7 * day, round: 1 });
  const tr = await s.trouble(m, 'open');
  assert.deepEqual(tr.trouble, { at: '2027-01-31', why: 'open' });
  assert.deepEqual(tr.made, { ...made, at: '2027-01-31', round: 1, auto: '2027-02-07' });
  const done = await s.owner(act(tr, 'confirm'));
  assert.deepEqual(done.order.end, { how: 'owner', used: 1000, back: 0, gone: 0, frozen: 0, say: '', at: '2027-01-31' });
  assert.deepEqual(keys(done.order), keys(r));
  assert.equal(s.get(r).end.fee, 1000 * C.won * O.fee / 100);
  assert.deepEqual(keys(s.get(r)), 'id mode user kind state rev brief asked quote hold made trouble fixUsed check end refunds lots flags stale notes'.split(' ').sort());
  for (const hidden of [memo, hash(BY), A, payId(1), 'acts', 'refunds', 'check', 'admin', 'mode', 'fee']) assert.ok(!JSON.stringify(done).includes(hidden));
});

test('손님 입구는 인증 뒤에만 본문을 읽고 요청 크기와 횟수, 메서드, 주소, JSON을 가린다', async t => {
  const s = setup(t), input = { op: 'status' };
  assert.equal(await s.orders({}, {}, new URL('/other', url)), false);
  assert.equal((await s.post(input, A, { method: 'GET' })).http, 405);
  assert.equal((await s.post(input, A, {}, new URL('?q=1', url))).http, 400);
  assert.equal((await s.post(input, A, { headers: { 'content-type': 'text/plain' } })).http, 400);
  await s.owner(input, 'bad', 'TEMPORARY_UNAVAILABLE');
  assert.equal(s.limits, undefined);
  await s.owner({ ...ask(), brief: { ...brief, line: '가'.repeat(3000) } }, A, 'INVALID_INPUT');
  assert.deepEqual(s.limits, { maxBytes: 8192 });
  for (let i = 0; i < 120; i++) assert.equal((await s.post(input, D)).http, 200);
  await s.owner(input, D, 'RATE_LIMITED');
  s.at += 60000;
  await s.owner(input, D);
  s.stop = true;
  await s.owner(input, D, 'TEMPORARY_UNAVAILABLE');
});

test('손님 입력은 열쇠, 요청 번호, 정수, 날짜, 여덟 칸과 직렬화한 바이트 수를 엄격히 검사한다', async t => {
  const s = setup(t), a = ask(), r = { id: 'a'.repeat(32), rev: 0 }, take = act(r, 'take', { n: 1, due: '2027-02-28' });
  const invalid = [null, [], {}, { op: 'status', version: 1 }, { op: ['ask'] }, { ...a, kind: 'constructor' }, { ...a, kind: ['s15'] },
    ...['1234567', 'a'.repeat(65), 'abcd/1234', ['12345678']].map(rid => ({ ...a, rid })),
    ...[{}, null, { ...brief, x: '' }, { ...brief, name: '  ' }, { ...brief, goods: 3 }, { ...brief, line: '\n' },
      { ...brief, where: '\u0081' }, { ...brief, where: '\u200b' }, { ...brief, avoid: '사진\u202e' }, { ...brief, name: '가게\ufeff' },
      { ...brief, mood: '\u2028' }, { ...brief, guests: '\u2066손님' }, { ...brief, mood: 'a'.repeat(301) },
      Object.fromEntries(keys(brief).map(k => [k, '밤'.repeat(200)]))].map(brief => ({ ...a, brief })),
    ...[{ id: 'B'.repeat(32) }, { id: 'a'.repeat(33) }, { rev: -1 }, { rev: Number.MAX_SAFE_INTEGER + 1 },
      { n: 0 }, { n: 1.1 }, { n: 30001 }, { due: '2027-02-29' }, { due: '27-1-1' }, { due: ['2027-02-28'] }].map(f => ({ ...take, ...f })),
    act(r, 'trouble', { why: 'unknown' }), act(r, 'confirm', { n: 1 }), act(r, 'note', { memo: 'x' })];
  for (const input of [a, take, act(r, 'withdraw'), act(r, 'refuse'), act(r, 'confirm'), act(r, 'reclaim'), act(r, 'trouble', { why: 'fix' })]) {
    for (const k of keys(input)) { const copy = { ...input }; delete copy[k]; invalid.push(copy); }
    invalid.push({ ...input, extra: 1 });
  }
  for (const input of invalid) await s.owner(input, A, 'INVALID_INPUT');
  assert.deepEqual(s.store.all('solioOrders'), []);
  const full = { ...brief, line: 'a'.repeat(300) };
  await s.owner({ ...a, rid: '_-123456', brief: full });
  await s.owner(take, A, 'NOT_FOUND');
});

test('관리 입력은 빠지거나 남는 칸, 잘못된 값과 허용하지 않은 전달 주소를 거부한다', async t => {
  const s = setup(t);
  s.give();
  const h = await s.held(), q = act(h, 'quote', quote), m = act(h, 'made', made);
  const invalid = [null, {}, [], { op: 'list', extra: 1 }, { op: 'list', user: 'me' }, { op: 'get', id: 'a' },
    { op: 'get', id: h.id, user: A }, { op: 'toString' }, act(h, 'confirm'), act(h, 'force'), act(h, 'note', { memo: '' }),
    act(h, 'force', { memo: ' ' }), act(h, 'settle', { memo: 'a'.repeat(1001) }), act(h, 'cancel', { back: 0 }),
    act(h, 'refund', { pay: '?', won: 1 }), act(h, 'refund', { pay: payId(1), won: 0 }),
    ...[{ n: 999 }, { n: 30001 }, { days: 0 }, { days: 91 }, { days: 3.5 }, { fixes: -1 }, { fixes: 6 }, { gets: '' },
      { gets: 'a'.repeat(301) }, { say: 'a'.repeat(301) }, { say: '말\u200b' }, { say: '\t' }, { gets: '사진\u202e' },
      { gets: '\ufeff사진' }, { memo: false }, { rev: 0.1 }, { rid: 'x' }].map(f => ({ ...q, ...f })),
    { ...m, say: '전달\u2028' }, act(h, 'decline', { say: '\u2066까닭' }), act(h, 'decline', { say: '줄\n바꿈' }),
    ...['http://synk.im', 'https://user@drive.google.com/x', 'https://user:pass@synk.im', 'https://sub.synk.im',
      'https://synk.im.example.test', 'https://synk.im.', 'https://localhost', 'https://127.0.0.1', 'https://[::1]',
      'https://synk.im\\@evil.test', 'https://synk.im/a b', 'https://synk.im/' + 'a'.repeat(2040), 'https://synk.im:8443/x',
      'https://drive.google.com/a\u200bb', 'https://synk.im/\u0001', 'https://docs.google.com/d\u202e', ['https://synk.im']].map(link => ({ ...m, link }))];
  for (const input of [q, m, act(h, 'decline', { say: '' }), act(h, 'cancel', { back: 1 }), act(h, 'settle'),
    act(h, 'note', { memo: 'n' }), act(h, 'force', { memo: 'm' }), act(h, 'refund', { pay: payId(1), won: 1 })]) {
    for (const k of keys(input)) { const copy = { ...input }; delete copy[k]; invalid.push(copy); }
    invalid.push({ ...input, extra: 1 });
  }
  for (const input of invalid) s.admin(input, 'INVALID_INPUT');
  assert.equal(s.get(h).rev, h.rev);
  assert.deepEqual([...O.hosts], ['workspace.synk.im', 'synk.im', 'drive.google.com', 'docs.google.com']);
  for (const host of O.hosts) s.staff(s.get(h), 'made', { ...made, link: 'https://' + host + '/a?foo=bar#x' });
  assert.equal(s.get(h).made.round, 4);
});

test('상태마다 허용하지 않은 동작은 주문과 지갑을 바꾸지 않고 메모는 모든 상태에서 받는다', async t => {
  const s = setup(t), pay = s.give(3000);
  const owner = { withdraw: {}, refuse: {}, take: { n: 1000, due: '2027-02-03' }, confirm: {}, reclaim: {}, trouble: { why: 'fix' } };
  const staff = { quote, decline: { say: '' }, made, settle: {}, cancel: { back: 1000 }, refund: { pay, won: 1 }, force: { memo: '점검' } };
  const allowed = { asked: ['withdraw', 'quote', 'decline'], quoted: ['withdraw', 'refuse', 'take', 'quote', 'decline'],
    held: ['made', 'cancel', 'reclaim', 'force'], made: ['made', 'confirm', 'trouble', 'cancel', 'force'],
    trouble: ['made', 'confirm', 'settle', 'cancel', 'force'], check: ['settle', 'cancel', 'force'], done: ['refund'], stopped: [] };
  async function check(r, state) {
    assert.equal(r.state, state);
    const code = ['check', 'done', 'stopped'].includes(state) ? state.toUpperCase() : 'STATE';
    const snapshot = () => [s.raw(r), s.wallet(), s.store.all('solioCreditLog')], before = snapshot();
    for (const [op, fields] of Object.entries(owner)) if (!allowed[state].includes(op)) await s.owner(act(r, op, fields), A, code);
    for (const [op, fields] of Object.entries(staff)) if (!allowed[state].includes(op)) s.staff(r, op, fields, code);
    assert.deepEqual(snapshot(), before);
    const next = s.staff(r, 'note', { memo: state });
    assert.deepEqual([next.state, next.rev, next.notes[0].text], [state, r.rev + 1, state]);
    return s.view(next);
  }
  const a = await check(await s.ask(), 'asked');
  const q = await check(s.staff(a, 'quote', quote), 'quoted');
  const h = await check(await s.take(q), 'held');
  const m = await check(s.staff(h, 'made', made), 'made');
  const tr = await check(await s.trouble(m), 'trouble');
  s.credits.freeze(A, { pay, id: rid() });
  const c = await check((await s.owner(act(tr, 'confirm'))).order, 'check');
  s.credits.unfreeze(A, { pay, id: rid() });
  await check(s.staff(c, 'settle'), 'done');
  await check((await s.owner(act(await s.ask(), 'withdraw'))).order, 'stopped');
});

test('새 견적과 문제 알림 뒤의 옛 rev는 거절하고 먼저 끝난 동작을 유지한다', async t => {
  const s = setup(t);
  s.give(5000);
  const a = await s.ask(), q = s.staff(a, 'quote', quote);
  const next = s.staff(q, 'quote', { ...quote, n: 1200, fixes: 0 });
  assert.equal(next.quote.round, 2);
  const refused = await s.owner(act(q, 'refuse'), A, 'CHANGED');
  assert.deepEqual(refused.order, s.view(next));
  assert.deepEqual(s.staff(q, 'decline', { say: '' }, 'CHANGED'), next);
  assert.equal((await s.owner(act(next, 'refuse'))).order.end.how, 'refuse');
  const r = await s.ask();
  assert.equal((await s.owner(act(r, 'withdraw'))).order.end.how, 'withdraw');
  s.staff(r, 'quote', quote, 'STOPPED');
  assert.equal(s.staff(await s.ask(), 'decline', { say: '마감' }).end.how, 'decline');
  const declined = s.staff(await s.quoted(), 'decline', { say: '일정' });
  assert.equal(s.view(declined).end.say, '일정');
  assert.equal((await s.owner(act(await s.quoted(), 'withdraw'))).order.end.how, 'withdraw');
  s.at += day;
  const m = s.staff(await s.held(), 'made', made), tr = await s.trouble(m);
  await s.owner(act(m, 'confirm'), A, 'CHANGED');
  assert.equal(s.get(m).state, 'trouble');
  const done = s.staff(tr, 'settle');
  assert.deepEqual([done.state, done.end.how], ['done', 'staff']);
  s.staff(tr, 'cancel', { back: 1000 }, 'DONE');
  const other = s.staff(await s.held(), 'made', made);
  s.staff(other, 'cancel', { back: 1000 });
  await s.owner(act(other, 'confirm'), A, 'STOPPED');
});

test('응답을 잃고 같은 요청을 다시 보내도 잡기와 끝내기는 한 번이고 앞 동작은 지금 줄로 답한다', async t => {
  const s = setup(t), pay = s.give(5000), a = ask();
  const again = async input => {
    const first = await s.owner(input);
    assert.deepEqual(await s.owner(input), first);
    return first.order;
  };
  const staffAgain = input => {
    const result = s.admin(input);
    assert.deepEqual(s.admin(input), result);
    return result.row;
  };
  const row = await again(a);
  const input = act(row, 'quote', { ...quote, memo: '비공개' });
  const q = staffAgain(input);
  assert.deepEqual((await s.owner(a)).order, s.view(q));
  await s.owner(act(q, 'withdraw', { rid: input.rid }), A, 'INVALID_INPUT');
  s.admin(act(q, 'note', { rid: a.rid, memo: '메모' }), 'INVALID_INPUT');
  s.admin(act(q, 'decline', { rid: input.rid, say: '' }), 'INVALID_INPUT');
  await s.owner(act(q, 'refuse'), D, 'NOT_FOUND');
  const take = accept(s.view(q)), h = await again(take);
  await s.owner({ ...take, rid: rid() }, A, 'STATE');
  await s.owner(act(h, 'withdraw', { rid: take.rid }), A, 'INVALID_INPUT');
  assert.deepEqual(s.admin(input).row, s.get(h));
  assert.equal(s.logsFor(h, 'hold').length, 1);
  const m = staffAgain(act(h, 'made', made));
  const tr = await again(act(m, 'trouble', { why: 'fix' }));
  assert.equal(tr.fixesLeft, 1);
  const done = await again(act(tr, 'confirm'));
  assert.deepEqual((await s.owner(take)).order, done);
  assert.equal(s.logsFor(done, 'settle').length, 1);
  const refund = staffAgain(act(done, 'refund', { pay, won: 1, memo: '반환' }));
  assert.equal(refund.refunds.length, 1);
  const note = act(refund, 'note', { memo: '이전' });
  let r = staffAgain(note);
  for (let i = 0; i < 10; i++) r = s.staff(r, 'note', { memo: String(i) });
  assert.deepEqual(s.admin(note, 'CHANGED').row, r);
  assert.equal(s.raw(r).acts.length, 10);
  staffAgain(act(await s.ask(), 'decline', { say: '' }));
  staffAgain(act(await s.held(), 'cancel', { back: 1000 }));
  staffAgain(act(await s.trouble(s.staff(await s.held(), 'made', made)), 'settle'));
  const broken = await s.held();
  s.destroyHold(broken);
  staffAgain(act(broken, 'force', { memo: '확인' }));
});

test('같은 요청 번호의 의뢰라도 종류나 요청서가 다르면 받지 않고, 판매 설정이 바뀌었거나 계정을 지웠으면 앞 결과로 답하지 않는다', async t => {
  const s = setup(t), input = ask(), a = (await s.owner(input)).order;
  for (const other of [{ kind: 's15' }, { brief: { ...brief, goods: '다른 앨범' } }]) await s.owner({ ...input, ...other }, A, 'INVALID_INPUT');
  assert.deepEqual((await s.owner(input)).order, a);
  assert.equal(s.store.all('solioOrders').length, 1);
  // 판매가 닫힌 뒤에 다시 온 같은 의뢰는 이미 선 일을 알려 준다
  s.selling = false;
  assert.deepEqual((await s.owner(input)).order, a);
  s.selling = true;

  s.give(5000);
  const quoting = act(a, 'quote', quote), refuse = act(s.admin(quoting).row, 'refuse');
  await s.owner(refuse);
  const h = await s.held(), cancel = act(h, 'cancel', { back: h.hold.n }), note = act(a, 'note', { rev: a.rev + 2, memo: '확인' });
  s.boot('LIVE');
  for (const again of [input, refuse]) await s.owner(again, A, 'MODE');
  s.admin(quoting, 'MODE');
  // 다른 판매 설정에서도 받는 관리 동작은 답을 잃고 다시 와도 한 번만 한다
  for (const again of [cancel, note]) assert.deepEqual(s.admin(again), s.admin(again));
  assert.equal(s.logsFor(h, 'settle').length, 1);
  assert.equal(s.get(a).notes.length, 1);

  s.boot();
  assert.deepEqual(s.orders.closeAccount(A), { ok: true, n: 2 });
  for (const again of [input, { ...input, kind: 's15' }, refuse]) await s.owner(again, A, 'NOT_FOUND');
});

test('종류별 열린 일과 한국 날짜별 다섯 건을 따로 세고 판매가 닫혀도 맡긴 일은 처리한다', async t => {
  const s = setup(t);
  s.give(4000);
  s.selling = false;
  await s.owner(ask(), A, 'CLOSED');
  s.selling = true;
  const h = await s.held();
  s.at++;
  const q = await s.quoted('s15');
  await s.owner(ask(), A, 'LIMIT_OPEN');
  await s.owner(ask('s15'), A, 'LIMIT_OPEN');
  assert.deepEqual(s.orders.status(A).orders.map(r => r.id), [q.id, h.id]);
  s.selling = false;
  await s.owner(accept(q), A, 'CLOSED');
  await s.owner(act(q, 'refuse'));
  const m = s.staff(h, 'made', made);
  const tr = await s.trouble(m);
  const end = await s.owner(act(tr, 'confirm'));
  assert.equal(end.status.open, false);
  assert.equal(end.status.orders.length, 2);
  s.selling = true;
  for (let i = 0; i < 3; i++) await s.owner(act(await s.ask(), 'withdraw'));
  await s.owner(ask(), A, 'LIMIT_DAY');
  assert.equal(s.orders.status(A).asksLeft, 0);
  assert.equal(s.orders.status(D).asksLeft, 5);
  s.at = atHour('2027-02-01', 0);
  assert.equal(s.orders.status(A).asksLeft, 5);
  const r = await s.ask();
  assert.equal(s.orders.status(A).orders[0].id, r.id);
  s.selling = false;
  await s.owner(act(r, 'withdraw'));
});

test('수정은 정한 횟수까지 받고 다시 넘기면 지난 자동 확인 시각에는 끝나지 않는다', async t => {
  const s = setup(t);
  s.give();
  const h = await s.held();
  s.staff(h, 'cancel', { back: 1001 }, 'INVALID_INPUT');
  s.staff(h, 'cancel', { back: 1 }, 'FULL_ONLY');
  const first = s.staff(h, 'made', made);
  s.staff(first, 'cancel', { back: 1 }, 'FULL_ONLY');
  s.at += day;
  let m = s.staff(first, 'made', made);
  s.at = first.made.auto + 1;
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
  assert.equal(s.get(m).made.round, 2);
  for (const why of ['fix', 'diff', 'open', 'fix']) {
    const tr = await s.trouble(m, why);
    assert.equal(s.get(tr).trouble.round, m.made.round);
    assert.equal(tr.fixesLeft, why === 'fix' && m.made.round === 5 ? 0 : 1);
    s.at = m.made.auto + 1;
    assert.equal(s.orders.sweep().done, 0);
    m = s.staff(tr, 'made', made);
    assert.equal(m.trouble, null);
  }
  await s.owner(act(m, 'trouble', { why: 'fix' }), A, 'FIX_LIMIT');
  const tr = await s.trouble(m, 'diff');
  assert.equal(s.get(tr).fixUsed, 2);
  assert.equal((await s.owner(act(tr, 'confirm'))).order.end.how, 'owner');
});

test('자동 확인 기한이 먼저다. 인증 중 1ms를 넘긴 문제 알림은 DONE이고 정산은 남는다', async t => {
  const s = setup(t);
  s.give(3000);
  const m = s.staff(await s.held(), 'made', made);
  s.at = m.made.auto - 1;
  const gate = Promise.withResolvers();
  s.wait = () => gate.promise;
  const late = s.owner(act(m, 'trouble', { why: 'open' }), A, 'DONE');
  s.at += 2;
  gate.resolve();
  const result = await late;
  assert.equal(result.order.end.how, 'auto');
  assert.deepEqual([s.get(m).state, s.get(m).rev, s.get(m).end.at], ['done', m.rev + 1, m.made.auto + 1]);
  assert.equal(s.logsFor(m, 'settle').length, 1);
  const other = s.staff(await s.held(), 'made', made);
  s.at = other.made.auto - 1;
  assert.equal((await s.trouble(other)).state, 'trouble');
  s.at += 2;
  assert.equal(s.orders.sweep().done, 0);
  assert.equal(s.get(other).state, 'trouble');
});

test('자동 확인 1ms 전후의 관리 동작은 기한 정리 뒤의 상태와 rev를 따르고 CHANGED여도 정리는 남는다', async t => {
  const s = setup(t);
  for (const [op, fields] of [['settle', {}], ['made', made], ['cancel', { back: 1000 }], ['note', { memo: '기록' }]]) {
    for (const delta of [-1, 1]) {
      s.give(1000, ++sequence);
      const m = s.staff(await s.held(), 'made', made);
      s.at = m.made.auto + delta;
      if (delta < 0) {
        s.staff(m, op, fields, op === 'settle' ? 'STATE' : '');
        assert.equal(s.get(m).state, op === 'cancel' ? 'stopped' : 'made');
        if (op !== 'cancel') s.staff(s.get(m), 'cancel', { back: 1000 });
      } else {
        s.staff(m, op, fields, op === 'note' ? 'CHANGED' : 'DONE');
        assert.equal(s.get(m).end.how, 'auto');
        assert.deepEqual(s.get(m).notes, []);
      }
    }
  }
});

test('견적 기한과 견적 없는 14일의 경계에서 맡기기와 늦은 견적을 가른다', async t => {
  const s = setup(t);
  s.give(3000);
  const a = await s.ask();
  s.at += 14 * day - 1;
  const q = s.staff(a, 'quote', quote);
  s.at = q.quote.until - 1;
  const h = await s.take(s.view(q));
  assert.equal(h.state, 'held');
  s.staff(h, 'cancel', { back: 1000 });
  const other = await s.quoted();
  s.at = s.get(other).quote.until + 1;
  const late = await s.owner(accept(other), A, 'STOPPED');
  assert.equal(late.order.end.how, 'quote-old');
  assert.equal(s.credits.view(A).held, 0);
  const r = await s.ask();
  s.at += 14 * day + 1;
  s.staff(r, 'quote', quote, 'STOPPED');
  assert.equal(s.get(r).end.how, 'no-quote');
  const q2 = await s.quoted();
  s.at += 6 * day;
  const renewed = s.staff(q2, 'quote', quote);
  s.at += day;
  assert.equal(s.orders.sweep().done, 0);
  s.at = renewed.quote.until;
  assert.equal(s.orders.sweep().done, 1);
  assert.equal(s.get(renewed).end.how, 'quote-old');
});

test('거두기 첫 자정 1ms 전후와 늦은 넘기기는 먼저 끝난 쪽을 따른다', async t => {
  const s = setup(t);
  s.give(2000);
  const h = await s.held();
  s.at = s.get(h).hold.due;
  assert.ok(s.get(h).flags.includes('late'));
  s.at = atHour(h.hold.reclaim, 0) - 1;
  await s.owner(act(h, 'reclaim'), A, 'TOO_EARLY');
  s.at += 2;
  s.selling = false;
  assert.equal((await s.owner(act(h, 'reclaim'))).order.end.how, 'late');
  s.staff(h, 'made', made, 'STOPPED');
  s.selling = true;
  const next = await s.held();
  s.at = atHour(next.hold.reclaim, 0);
  s.staff(next, 'made', made);
  await s.owner(act(next, 'reclaim'), A, 'STATE');
});

test('받을 날과 문제 알림 뒤 30일의 1ms 전후에는 넘기기와 마무리보다 반환을 먼저 판정한다', async t => {
  const s = setup(t);
  s.give(9000);
  for (const state of ['held', 'trouble']) {
    for (const op of state === 'held' ? ['made'] : ['made', 'settle']) {
      for (const delta of [-1, 1]) {
        const h = await s.held(), row = state === 'held' ? h : await s.trouble(s.staff(h, 'made', made));
        const due = (state === 'held' ? s.get(h).hold.due : s.at) + 30 * day;
        assert.equal(s.get(row).stale, due);
        s.at = due - 7 * day - 1;
        assert.ok(!s.get(row).flags.includes('soon'));
        s.at++;
        assert.ok(s.get(row).flags.includes('soon'));
        s.at = due + delta;
        s.staff(row, op, op === 'made' ? made : {}, delta < 0 ? '' : 'STOPPED');
        const result = s.get(row);
        if (delta > 0) assert.deepEqual([result.end.how, result.end.back], ['late-auto', 1000]);
        else if (op === 'settle') assert.equal(result.end.how, 'staff');
        else s.staff(result, 'cancel', { back: 1000 });
      }
    }
  }
});

test('충전한 것만 잡고 가입과 딸린 묶음, 얼거나 닫히거나 기한이 지난 충전은 남은 수에서 뺀다', async t => {
  const s = setup(t);
  s.give(300, 1, start + day, A, 'gift');
  s.give(600, 2, start + day, A, 'plan');
  s.give(2000, 3, start + 1);
  s.credits.freeze(A, { pay: s.give(1000, 4), id: rid() });
  s.credits.closePay(A, { pay: s.give(1000, 5), id: rid() });
  s.at += 2;
  const pay = s.give(1000, 6);
  assert.equal(s.orders.status(A).bought, 1000);
  const h = await s.held();
  assert.deepEqual(s.get(h).lots, [{ pay, n: 1000, closed: false, frozen: false }]);
  assert.equal(s.orders.status(A).bought, 0);
  assert.equal(s.credits.view(A).left, 900);
  const q = await s.quoted('s15');
  assert.equal((await s.owner(accept(q), A, 'SHORT')).short, 1000);
  assert.equal(s.credits.holdsOf(A).length, 1);
});

test('영상은 영상의 기본 견적으로 모자람, 할인, 받을 날, 수수료를 센다', async t => {
  const s = setup(t), video = O.kinds.s15;
  // 시험의 기본 견적은 사진 값이라, 영상의 값(크레딧, 날수, 받으실 것)을 그대로 넣어 한 번을 끝까지 돈다
  assert.notDeepEqual([video.n, video.days], [O.kinds.photo.n, O.kinds.photo.days]);
  s.give(2500);
  const q = await s.quoted('s15', A, video), due = addDays(kstDay(s.at), video.days);
  assert.deepEqual(q.offer, { d: 0, n: video.n, due });
  assert.deepEqual([q.quote.gets, q.quote.fixes], [video.gets, video.fixes]);
  assert.equal((await s.owner(accept(q), A, 'SHORT')).short, video.n - 2500);
  assert.equal(s.credits.view(A).held, 0);
  // 울트라 할인 10%가 붙으면 가진 2,500으로는 아직 모자라고, 110개를 더 채우면 맡겨진다
  s.perk();
  const off = s.view(q), d = Math.floor(video.n / 10), n = video.n - d;
  assert.deepEqual(off.offer, { d, n, due });
  assert.equal((await s.owner(accept(off), A, 'SHORT')).short, n - 2500);
  s.give(n - 2500, 2);
  const h = await s.take(off);
  assert.deepEqual([h.hold.n, h.hold.d, h.hold.due], [n, d, due]);
  assert.equal(s.billing.discountLeft(A), B.discount.won - d * C.won);
  assert.equal(s.orders.status(A).bought, 0);
  const done = (await s.owner(act(s.view(s.staff(h, 'made', made)), 'confirm'))).order;
  assert.deepEqual([done.end.used, done.end.back], [n, 0]);
  assert.equal(s.get(h).end.fee, n * C.won / 10);
});

test('SHORT와 BUSY에서는 할인과 주문을 쓰지 않는다', async t => {
  const s = setup(t);
  s.perk();
  s.give(800);
  const q = await s.quoted(), input = accept(q), before = s.raw(q);
  const short = await s.owner(input, A, 'SHORT');
  assert.equal(short.short, 100);
  assert.deepEqual(s.raw(q), before);
  assert.equal(s.billing.discountLeft(A), B.discount.won);
  s.give(1000, 2);
  for (let i = 0; i < 40; i++) assert.equal(s.credits.hold(A, { id: rid(), what: 'scene', n: 1 }).ok, true);
  await s.owner(input, A, 'BUSY');
  assert.deepEqual(s.raw(q), before);
  assert.equal(s.credits.holdsOf(A, 'order').length, 0);
  assert.equal(s.billing.discountLeft(A), B.discount.won);
});

// 요청 번호에는 된 결과만 남는다. 모자라서 받지 않은 맡기기는 지갑과 주문을 그대로 두므로, 그 답을 잃은 사장님이 충전한 뒤 같은 번호로 다시
// 누르면 그때의 지갑으로 판단해 맡긴다(거절을 남겨 두면 충전하고 돌아온 사장님이 또 거절을 받는다). 된 뒤에는 몇 번을 보내도 한 번만 잡힌다.
test('받지 않은 맡기기는 번호를 쓰지 않고, 충전 뒤 같은 번호로 한 번만 잡는다', async t => {
  const s = setup(t);
  s.give(400);
  const q = await s.quoted(), input = accept(q), before = s.raw(q);
  assert.equal((await s.owner(input, A, 'SHORT')).short, 600);
  assert.equal((await s.owner(input, A, 'SHORT')).short, 600);
  assert.deepEqual(s.raw(q), before);
  assert.equal(s.credits.view(A).held, 0);
  s.give(1600, 2);
  const taken = (await s.owner(input)).order;
  assert.deepEqual([taken.state, taken.hold.n, s.credits.view(A).held, s.orders.status(A).bought], ['held', 1000, 1000, 1000]);
  const after = s.raw(q);
  assert.deepEqual((await s.owner(input)).order, taken);
  assert.deepEqual(s.raw(q), after);
  assert.deepEqual([s.credits.holdsOf(A, 'order').length, s.orders.status(A).bought], [1, 1000]);
});

test('맡기기 수 대조는 기간이 끝나거나 다른 주문이 할인을 먼저 썼을 때 CHANGED다', async t => {
  const s = setup(t);
  s.give(5000);
  s.perk(A, 0, start + 1);
  const q = await s.quoted();
  assert.deepEqual(q.offer, { d: 100, n: 900, due: '2027-02-03' });
  s.at++;
  const changed = await s.owner(accept(q), A, 'CHANGED');
  assert.equal(changed.order.offer.n, 1000);
  assert.equal(s.credits.view(A).held, 0);
  s.perk(A, B.discount.won - 51 * C.won - 1);
  const seen = s.view(q);
  assert.equal(seen.offer.d, 51);
  const other = await s.held('s15');
  assert.deepEqual([other.hold.n, other.hold.d, s.billing.discountLeft(A)], [949, 51, 1]);
  await s.owner(accept(seen), A, 'CHANGED');
  assert.equal(s.credits.view(A).held, 949);
});

test('맡기기 받을 날 대조는 한국 자정이 지나면 CHANGED다', async t => {
  const s = setup(t);
  s.give();
  s.perk();
  s.at = atHour('2027-02-01', 0) - 1;
  const q = await s.quoted();
  s.at++;
  const next = await s.owner(accept(q), A, 'CHANGED');
  assert.equal(next.order.offer.due, '2027-02-04');
  assert.equal(s.billing.discountLeft(A), B.discount.won);
  assert.equal(s.credits.view(A).held, 0);
  assert.equal((await s.take(next.order)).hold.due, '2027-02-04');
});

test('할인 되돌리기는 전액 반환과 같은 기간에만 적용하고 일부 반환은 수수료를 기록한다', async t => {
  const s = setup(t);
  s.give(5000);
  s.perk();
  const h = await s.held();
  assert.equal(s.billing.discountLeft(A), B.discount.won - 100 * C.won);
  const all = s.staff(h, 'cancel', { back: 900 });
  assert.deepEqual([all.end.used, all.end.back, all.end.fee], [0, 900, 0]);
  assert.equal(s.billing.discountLeft(A), B.discount.won);
  assert.deepEqual(s.undos, [[A, 100 * C.won, 'period-1']]);
  const tr = await s.trouble(s.staff(await s.held(), 'made', made));
  const part = s.staff(tr, 'cancel', { back: 123 });
  assert.deepEqual([part.end.used, part.end.back, part.end.gone, part.end.fee], [777, 123, 0, 7770]);
  assert.equal(s.billing.discountLeft(A), B.discount.won - 100 * C.won);
  assert.equal(s.undos.length, 1);
  const last = await s.held();
  s.perk(A, C.won, s.at + day, 'period-2');
  s.staff(last, 'cancel', { back: 900 });
  assert.equal(s.billing.discountLeft(A), B.discount.won - C.won);
});

test('쓰는 끝 앞에 잡은 몫을 확인해 얼린 결제는 check로 두고 풀린 뒤 원래 이름으로 끝낸다', async t => {
  const s = setup(t);
  for (const how of ['owner', 'auto']) {
    const pay = s.give(1000, ++sequence), m = s.staff(await s.held(), 'made', made);
    s.credits.freeze(A, { pay, id: rid() });
    if (how === 'owner') assert.equal((await s.owner(act(m, 'confirm'))).order.state, 'check');
    else {
      s.at = m.made.auto;
      assert.deepEqual(s.orders.sweep(), { done: 1, failed: 0 });
    }
    const check = s.get(m);
    assert.deepEqual(check.check, { at: s.at, how, seenAt: s.at });
    assert.ok(check.flags.includes('check'));
    assert.equal(s.logsFor(m, 'settle').length, 0);
    assert.equal(s.credits.view(A).held, 1000);
    s.staff(check, 'settle', {}, 'PAY_CHECK');
    s.staff(check, 'cancel', { back: 10 }, 'FULL_ONLY');
    s.at += day - 1;
    assert.equal(s.orders.sweep().done, 0);
    s.at++;
    assert.equal(s.orders.sweep().done, 1);
    assert.deepEqual([s.get(m).check.seenAt, s.get(m).rev], [s.at, check.rev + 1]);
    s.credits.unfreeze(A, { pay, id: rid() });
    assert.equal(s.orders.sweep().done, 0);
    s.at += day;
    assert.equal(s.orders.sweep().done, 1);
    assert.deepEqual([s.get(m).state, s.get(m).end.how, s.get(m).end.used], ['done', how, 1000]);
  }
});

test('얼리거나 닫힌 몫을 마무리나 일부 취소에 쓸 수 없고 전체 반환에는 gone과 frozen을 나눠 적는다', async t => {
  const s = setup(t);
  const first = s.give(300, 1, start + day), second = s.give(200, 2), third = s.give(500, 3);
  const tr = await s.trouble(s.staff(await s.held(), 'made', made));
  s.credits.freeze(A, { pay: first, id: rid() });
  s.staff(tr, 'settle', {}, 'PAY_CHECK');
  s.staff(tr, 'cancel', { back: 700 }, 'PAY_CHECK');
  s.credits.closePay(A, { pay: first, id: rid() });
  s.staff(tr, 'settle', {}, 'PAY_CLOSED');
  s.staff(tr, 'cancel', { back: 999 }, 'PAY_CLOSED');
  assert.equal(s.logsFor(tr, 'settle').length, 0);
  s.credits.freeze(A, { pay: second, id: rid() });
  const c = (await s.owner(act(tr, 'confirm'))).order;
  assert.equal(c.state, 'check');
  assert.deepEqual(s.get(c).flags, ['check', 'closed']);
  s.staff(c, 'settle', {}, 'PAY_CLOSED');
  const { end } = s.staff(c, 'cancel', { back: 1000 });
  assert.deepEqual([end.used, end.back, end.gone, end.frozen], [0, 700, 300, 200]);
  assert.equal(s.credits.payInfo(A, second).stuck, 200);
  assert.equal(s.credits.payInfo(A, third).left, 500);
  assert.equal(s.orders.status(A).bought, 500);
});

test('닫힌 앞 묶음은 확인 뒤 30일에도 쓰지 않고 뒤 묶음만 돌려준다', async t => {
  const s = setup(t);
  const first = s.give(1000, 1, start + 60 * day);
  s.give(1900, 2);
  const m = s.staff(await s.held('s15', A, { n: 2900 }), 'made', made);
  s.credits.closePay(A, { pay: first, id: rid() });
  s.at = m.made.auto + 1;
  await s.owner(act(m, 'trouble', { why: 'fix' }), A, 'CHECK');
  const check = s.get(m);
  assert.equal(check.check.how, 'auto');
  s.at = check.stale - 1;
  s.orders.sweep();
  assert.equal(s.get(m).state, 'check');
  s.at++;
  assert.deepEqual(s.orders.sweep(), { done: 1, failed: 0 });
  const { end } = s.get(m);
  assert.deepEqual([end.how, end.used, end.back, end.gone], ['late-auto', 0, 1900, 1000]);
  assert.equal(s.orders.status(A).bought, 1900);
});

test('기한이 지난 뒤 돌아온 새 묶음도 처음 충전한 결제 번호로 환불을 적는다', async t => {
  const s = setup(t), pay = s.give(1000, 1, start + 1);
  const h = await s.held();
  s.at += day;
  s.staff(h, 'cancel', { back: 1000 });
  const lots = s.credits.view(A).lots;
  assert.equal(lots.length, 1);
  assert.equal(lots[0].until, atHour(addDays(kstDay(s.at), 31), 0));
  assert.notEqual(lots[0].id, pay);
  const m = s.staff(await s.held(), 'made', made);
  assert.equal(s.get(m).lots[0].pay, pay);
  s.at += day;
  const done = (await s.owner(act(m, 'confirm'))).order;
  assert.equal(s.get(done).lots[0].pay, pay);
  assert.equal(s.staff(done, 'refund', { pay, won: 10 }).refunds[0].pay, pay);
});

test('지갑의 중복이나 실패 답과 저장 실패는 거래 전체를 되돌리고 식별 정보를 기록하지 않는다', async t => {
  const s = setup(t);
  s.give(3000);
  s.perk();
  const credits = s.credits, { hold, settle, holdLots } = credits, q = await s.quoted();
  const snapshot = () => [s.raw(q), s.wallet(), s.billing.discountLeft(A), s.store.all('solioCreditLog')];
  const before = snapshot();
  for (const result of [{ ok: true, again: true }, { ok: false, code: 'TAKEN' }, { ok: true }]) {
    credits.hold = (...args) => { hold(...args); return result; };
    await s.owner(accept(q), A, 'TEMPORARY_UNAVAILABLE');
    assert.deepEqual(snapshot(), before);
  }
  credits.hold = hold;
  const put = s.store.put;
  s.store.put = function (kind, ...rest) {
    if (kind === 'solioOrders') throw Error(A + ' ' + brief.name);
    return put.call(this, kind, ...rest);
  };
  await s.owner(accept(q), A, 'TEMPORARY_UNAVAILABLE');
  assert.deepEqual(snapshot(), before);
  s.store.put = put;
  const h = await s.take(q), m = s.staff(h, 'made', made), held = snapshot();
  credits.holdLots = () => null;
  await s.owner(act(m, 'confirm'), A, 'TEMPORARY_UNAVAILABLE');
  assert.deepEqual(snapshot(), held);
  credits.holdLots = holdLots;
  for (const result of [{ ok: false, code: 'MODE' }, { ok: false, code: 'NONE' }, { ok: true, again: true },
    { ok: true, again: false, used: 0, back: 0 }]) {
    credits.settle = (...args) => { settle(...args); return result; };
    s.staff(m, 'cancel', { back: 900 }, 'TEMPORARY_UNAVAILABLE');
    assert.deepEqual(snapshot(), held);
  }
  credits.settle = settle;
  assert.equal(s.logs.length, 9);
  for (const log of s.logs) {
    assert.deepEqual(keys(log), ['id', 'reason', 'stage']);
    assert.equal(log.id, q.id.slice(0, 8));
    assert.ok(!JSON.stringify(log).includes(A) && !JSON.stringify(log).includes(brief.name));
  }
  assert.throws(() => s.store.transaction(() => {
    s.staff(m, 'cancel', { back: 900 });
    throw Error('외부 거래 되돌리기');
  }), /외부 거래/);
  assert.deepEqual(snapshot(), held);
});

test('다른 판매 설정은 손님 동작과 기한 정리를 막고 설정이 돌아오면 밀린 기한을 처리한다', async t => {
  const s = setup(t);
  s.give(5000);
  const q = await s.quoted(), m = s.staff(await s.held('s15'), 'made', made);
  const before = [s.raw(q), s.raw(m)];
  s.boot('LIVE');
  const status = s.orders.status(A);
  assert.deepEqual([status.open, status.bought, status.orders, status.asksLeft, status.ever], [false, 0, [], 5, false]);
  await s.owner(ask(), A, 'CLOSED');
  await s.owner(accept(q), A, 'MODE');
  await s.owner(act(m, 'confirm'), A, 'MODE');
  s.staff(m, 'made', made, 'MODE');
  s.staff(m, 'cancel', { back: 1 }, 'MODE');
  assert.deepEqual(s.get(m).flags, ['mode']);
  s.at = m.made.auto + 1;
  for (const mode of ['LIVE', null]) {
    s.boot(mode);
    assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
    assert.deepEqual([s.raw(q), s.raw(m)], before);
  }
  s.staff(q, 'note', { memo: '확인 대기' });
  s.boot();
  s.selling = false;
  assert.deepEqual(s.orders.sweep(), { done: 2, failed: 0 });
  assert.deepEqual([s.get(q).end.how, s.get(m).end.how], ['quote-old', 'auto']);
});

test('다른 설정에서 전액 취소한 할인은 돌아왔을 때 한 번만 되돌린다', async t => {
  const s = setup(t);
  s.perk();
  s.give(3000);
  const h = await s.held();
  s.boot('LIVE');
  const end = s.staff(h, 'cancel', { back: h.hold.n });
  assert.deepEqual(s.raw(end).end.undo, { won: 100 * C.won, mark: 'period-1' });
  assert.equal(end.end.back, 900);
  assert.equal(s.orders.sweep().done, 0);
  assert.deepEqual(s.undos, []);
  s.boot();
  assert.equal(s.billing.discountLeft(A), B.discount.won - 100 * C.won);
  assert.equal(s.orders.sweep().done, 1);
  assert.equal(s.raw(end).end.undo.done, s.at);
  assert.equal(s.get(end).rev, end.rev + 1);
  assert.equal(s.billing.discountLeft(A), B.discount.won);
  assert.equal(s.orders.sweep().done, 0);
  assert.deepEqual(s.undos, [[A, 100 * C.won, 'period-1']]);
});

test('다른 설정에서 닫은 일을 90일 뒤 정리하면 남은 할인 되돌리기도 거둬, 가린 계정 표시로 할인을 되돌리지 않는다', async t => {
  const s = setup(t);
  s.perk();
  s.give(3000);
  const h = await s.held();
  s.boot('LIVE');
  const end = s.staff(h, 'cancel', { back: h.hold.n });
  assert.deepEqual(s.raw(end).end.undo, { won: 100 * C.won, mark: 'period-1' });
  s.at += O.keepDays * day;
  assert.deepEqual(s.orders.sweep(), { done: 1, failed: 0 });
  assert.deepEqual([s.raw(end).purged, s.raw(end).end.undo], [s.at, null]);
  s.boot();
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
  assert.deepEqual(s.undos, []);
  assert.deepEqual(s.store.all('solioPlans').map(row => row.user), [A]);
  // 정리하기 전에 되돌린 할인은 되돌린 때를 그대로 남긴다
  s.give(1000, 2);
  s.perk(A, 0, s.at + 28 * day, 'period-2');
  const second = await s.held();
  s.boot('LIVE');
  s.staff(second, 'cancel', { back: second.hold.n });
  s.boot();
  assert.equal(s.orders.sweep().done, 1);
  const done = s.raw(second).end.undo.done;
  assert.equal(done, s.at);
  s.at += O.keepDays * day;
  s.orders.sweep();
  assert.deepEqual([s.raw(second).purged, s.raw(second).end.undo.done], [s.at, done]);
  assert.deepEqual(s.undos, [[A, 100 * C.won, 'period-2']]);
});

test('계정 지우기는 모든 설정에서 요청서와 동작을 비우고 넘기기 전의 일만 닫는다', async t => {
  const s = setup(t), input = ask(), a = (await s.owner(input)).order, q = await s.quoted('s15');
  const other = await s.ask('photo', D);
  assert.deepEqual(s.orders.closeAccount(A.toUpperCase()), { ok: true, n: 2 });
  assert.deepEqual(s.orders.closeAccount(A), { ok: true, n: 0 });
  for (const r of [a, q]) {
    assert.deepEqual([s.raw(r).acts, s.raw(r).brief, s.raw(r).account, s.get(r).end.how], [[], null, { gone: start }, 'account']);
    assert.ok(s.get(r).flags.includes('gone'));
  }
  await s.owner(input, A, 'NOT_FOUND');
  assert.deepEqual(s.get(other).brief, brief);
  s.give(3000, 1, start + 100 * day, E);
  s.perk(E);
  const h = await s.held('photo', E);
  const tr = await s.trouble(s.staff(await s.held('s15', E), 'made', made), 'open', E);
  s.boot(null);
  assert.deepEqual(s.store.transaction(() => s.orders.closeAccount(E)), { ok: true, n: 2 });
  assert.deepEqual([s.get(h).end.how, s.get(h).end.back, s.get(tr).state], ['account', 900, 'trouble']);
  assert.equal(s.raw(h).end.undo.mark, 'period-1');
  s.boot();
  assert.equal(s.orders.sweep().done, 1);
  assert.equal(s.credits.view(E).held, 900);
  await s.owner(act(tr, 'confirm'), E, 'NOT_FOUND');
  s.at += 30 * day;
  s.orders.sweep();
  assert.equal(s.get(tr).end.how, 'late-auto');
  assert.equal(s.billing.discountLeft(E), 0);
  s.at += day;
  s.give(1000, 2, s.at + day, F);
  const m = s.staff(await s.held('photo', F), 'made', made);
  s.credits.freeze(F, { pay: payId(2), id: rid() });
  await s.owner(act(m, 'confirm'), F);
  s.orders.closeAccount(F);
  assert.equal(s.get(m).state, 'check');
  assert.equal(s.get(m).brief, null);
});

test('계정 지우기는 잡기가 어긋난 줄이 섞여 있어도 나머지를 모두 닫고, 어긋난 줄은 요청서만 지워 사람이 닫게 남긴다', async t => {
  // 어긋난 줄이 먼저 오든 나중에 오든 같다. 바깥 거래 안에서 불러도 같다
  for (const [i, [at, ruin]] of [[0, 'gone'], [1, 'gone'], [0, 'short'], [1, 'short']].entries()) {
    const s = setup(t);
    s.give(5000);
    s.perk();
    const both = [await s.held('photo'), await s.held('s15')], broken = both[at], good = both[1 - at];
    assert.equal(s.store.all('solioOrders')[at].id, broken.id);
    if (ruin === 'gone') s.destroyHold(broken);
    else {
      const w = s.wallet();
      w.holds.find(x => x.id === 'o:' + broken.id).parts[0].n--;
      s.store.put('solioCredits', A, w);
    }
    const close = () => s.orders.closeAccount(A);
    assert.deepEqual(i % 2 ? s.store.transaction(close) : close(), { ok: true, n: 2 });
    assert.deepEqual([s.get(good).end.how, s.get(good).end.back], ['account', good.hold.n]);
    const left = s.get(broken), raw = s.raw(broken);
    assert.deepEqual([left.state, raw.brief, raw.acts, raw.account], ['held', null, [], { gone: start }]);
    assert.ok(left.flags.includes('broken') && left.flags.includes('gone'));
    assert.deepEqual(s.logs, [{ stage: 'account', id: broken.id.slice(0, 8), reason: 'LOTS' }]);
    assert.deepEqual(close(), { ok: true, n: 0 });
    await s.owner(act(broken, 'withdraw'), A, 'NOT_FOUND');
    assert.equal(s.staff(left, 'force', { memo: '지갑과 대조함' }).end.how, 'force');
    assert.equal(s.billing.discountLeft(A), B.discount.won, '두 일에 쓴 할인이 모두 돌아온다');
    // 수가 맞지 않는 잡기는 주문을 닫아도 지갑에 남아, 사람이 장부를 맞출 때 근거가 된다
    assert.equal(s.credits.holdsOf(A, 'order').length, ruin === 'gone' ? 0 : 1);
  }
});

test('계정 닫기는 이미 넘긴 일의 자동 확인까지 기다리고 남은 충전만 얼린다', async t => {
  const s = setup(t);
  const send = async (target, input) => {
    const res = { setHeader() {} };
    const req = { method: 'POST', input, user: A, headers: { origin: 'https://synk.im', 'content-type': 'application/json' } };
    assert.equal(await s.billing.route(req, res, new URL(target, url)), true);
    assert.equal(res.http, 200);
    return res.data;
  };
  const ticket = new URL((await send(planPath, sale)).link).hash.slice(1);
  const card = await send(cardPath, { version: 1, ticket, key: randomUUID() });
  assert.equal(card.state, 'done');
  const h = await s.held(), m = s.staff(await s.held('s15'), 'made', made);
  const plan = () => s.store.get('solioPlans', 'TEST:' + A);
  assert.deepEqual(s.billing.closeAccount(A), { ok: true });
  assert.deepEqual(s.orders.closeAccount(A), { ok: true, n: 2 });
  assert.equal(s.get(h).end.back, 1000);
  assert.equal(s.get(m).state, 'made');
  assert.equal(s.get(m).brief, null);
  assert.deepEqual(s.orders.status(A).orders, [], '계정을 지운 뒤에는 넘긴 결과물의 주소도 알려 주지 않는다');
  await s.billing.tick();
  assert.ok(plan().closing);
  assert.equal(s.get(m).lots[0].frozen, false);
  s.at = m.made.auto;
  await s.billing.tick();
  assert.deepEqual([s.get(m).end.how, s.get(m).end.used, s.credits.view(A).held], ['auto', 1000, 0]);
  await s.billing.tick();
  assert.deepEqual([plan().closing, s.credits.view(A).frozen], [0, 2000]);
  assert.equal(s.billing.issues().filter(x => x.why === 'ACCOUNT').length, 1);
});

test('끝난 뒤 환불은 결제 번호와 쓴 수를 대조하고 메모와 90일 정리 뒤에도 전체 합이 남는다', async t => {
  const s = setup(t);
  const pay = s.give(3000);
  const m = s.staff(await s.held(), 'made', made);
  const done = (await s.owner(act(m, 'confirm'))).order;
  const tr = await s.trouble(s.staff(await s.held(), 'made', made));
  const partial = s.staff(tr, 'cancel', { back: 999 });
  const wallet = s.wallet();
  s.staff(partial, 'refund', { pay, won: C.won + 1 }, 'REFUND_OVER');
  s.staff(partial, 'refund', { pay: payId(2), won: C.won }, 'INVALID_INPUT');
  s.staff(partial, 'refund', { pay, won: C.won });
  assert.equal(s.raw(partial).end.fee, 0, '쓴 몫을 모두 돌려준 일에는 수수료가 없다');
  let r = s.staff(done, 'refund', { pay, won: 1, memo: '첫 메모' });
  assert.equal(s.raw(r).end.fee, Math.floor((1000 * C.won - 1) * O.fee / 100));
  s.staff(r, 'refund', { pay, won: 1000 * C.won }, 'REFUND_OVER');
  s.boot('LIVE');
  r = s.staff(r, 'refund', { pay, won: 1000 * C.won - 1 });
  assert.equal(s.raw(r).end.fee, 0);
  for (let i = 0; i < 21; i++) r = s.staff(r, 'note', { memo: '내용' + i });
  assert.deepEqual([r.notes.length, r.notes[0].text, r.notes.at(-1).text], [20, '내용20', '내용1']);
  assert.equal(r.refunds.length, 2);
  const sums = { [pay]: 1001 * C.won };
  assert.deepEqual(s.admin({ op: 'list', user: D }).refunds, sums);
  assert.deepEqual(s.wallet(), wallet);
  s.boot();
  s.at += 90 * day - 1;
  assert.equal(s.orders.status(A).orders.length, 2);
  assert.equal(s.orders.sweep().done, 0);
  s.at++;
  assert.equal(s.orders.status(A).orders.length, 0);
  s.boot(null);
  assert.deepEqual(s.orders.sweep(), { done: 2, failed: 0 });
  assert.equal(s.orders.sweep().done, 0);
  const raw = s.raw(r);
  assert.equal(raw.user, 'h:' + hash(A).slice(0, 32));
  assert.deepEqual([raw.brief, raw.quote.say, raw.quote.gets, raw.made.link, raw.made.say, raw.end.say, raw.admin, raw.acts, raw.purged],
    [null, '', '', '', '', '', [], [], s.at]);
  assert.equal(raw.rev, r.rev + 1);
  const all = s.admin({ op: 'list', user: A.toUpperCase() });
  assert.deepEqual([all.rows.length, all.refunds], [2, sums]);
  assert.deepEqual(s.get(r).refunds, r.refunds);
  assert.equal(s.get(r).lots[0].pay, pay);
  assert.equal(raw.refunds[0].by, hash(BY));
  assert.deepEqual(s.wallet(), wallet);
});

test('어긋난 줄은 10분 건너뛰고 다른 줄은 처리하며 기한 뒤에도 메모를 남기고 닫을 수 있다', async t => {
  const s = setup(t);
  s.give(3000);
  const h = await s.held(), next = await s.held('s15');
  s.staff(h, 'force', { memo: '확인' }, 'NOT_BROKEN');
  s.destroyHold(h);
  assert.ok(s.get(h).flags.includes('broken'));
  s.at = s.get(h).stale;
  assert.deepEqual(s.orders.sweep(), { done: 1, failed: 1 });
  assert.equal(s.get(next).end.how, 'late-auto');
  assert.deepEqual(s.logs, [{ stage: 'stale', id: h.id.slice(0, 8), reason: 'LOTS' }]);
  const wallet = s.wallet();
  s.at += 600000 - 1;
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
  s.at++;
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 1 });
  const result = s.staff(h, 'force', { memo: '잡기 없음' });
  assert.deepEqual([result.state, result.end.how, result.end.used, result.end.back, result.end.gone, result.notes[0].text],
    ['stopped', 'force', 0, 0, 0, '잡기 없음']);
  assert.deepEqual(s.wallet(), wallet);
  assert.equal(s.logsFor(h, 'settle').length, 0);
  assert.equal((await s.ask()).state, 'asked');
});

test('관리 목록은 급한 열린 일을 먼저 보이고 판매가 닫혀도 단계별 기한이 지난 일을 정리한다', async t => {
  const s = setup(t);
  const plain = await s.ask(), q = await s.quoted('photo', D);
  s.give(3000, 1, start + 100 * day, E);
  const late = await s.held('photo', E), tr = await s.trouble(s.staff(await s.held('s15', E), 'made', made), 'diff', E);
  s.give(3000);
  const broken = await s.held('s15');
  s.destroyHold(broken);
  const pay = s.give(1000, 1, start + 100 * day, D);
  const m = s.staff(await s.held('s15', D), 'made', made);
  s.credits.freeze(D, { pay, id: rid() });
  await s.owner(act(m, 'confirm'), D);
  s.at = s.get(late).hold.due;
  assert.deepEqual(s.admin({ op: 'list' }).rows.map(r => r.id), [broken, late, m, tr, plain, q].map(r => r.id));
  s.at = start + 14 * day;
  s.selling = false;
  assert.deepEqual(s.orders.sweep(), { done: 3, failed: 0 });
  assert.equal(s.get(plain).end.how, 'no-quote');
  assert.equal(s.get(q).end.how, 'quote-old');
  assert.equal(s.get(m).check.seenAt, s.at);
  s.at = start + 30 * day;
  assert.deepEqual(s.orders.sweep(), { done: 2, failed: 0 });
  assert.equal(s.get(tr).end.how, 'late-auto');
  assert.equal(s.get(m).end.how, 'late-auto');
});

test('맞춰 보기는 단계마다 기한이 이른 50줄을 골라 51번째까지 한 번씩 정리한다', async t => {
  const s = setup(t);
  const a = await s.ask(), first = s.raw(a);
  s.store.transaction(() => {
    for (let i = 1; i <= 50; i++) {
      const id = hash(String(i)).slice(0, 32);
      s.store.put('solioOrders', id, { ...first, id, asked: { at: start - i } });
    }
  });
  s.at += 14 * day;
  assert.deepEqual(s.orders.sweep(), { done: 50, failed: 0 });
  assert.equal(s.get(a).state, 'asked');
  s.at++;
  assert.deepEqual(s.orders.sweep(), { done: 1, failed: 0 });
  assert.equal(s.admin({ op: 'list' }).rows.length, 50);
  assert.equal(s.admin({ op: 'list' }).rows[0].id, a.id);
  assert.equal(s.admin({ op: 'list', user: A }).rows.length, 51);
  const open = await s.ask('s15');
  s.boot(null);
  s.at += 90 * day;
  assert.deepEqual(s.orders.sweep(), { done: 50, failed: 0 });
  assert.equal(s.raw(a).purged, null);
  s.at++;
  assert.deepEqual(s.orders.sweep(), { done: 1, failed: 0 });
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
  assert.equal(s.get(open).state, 'asked');
  assert.equal(s.admin({ op: 'list', user: A }).rows.length, 52);
  assert.ok(s.store.all('solioOrders').filter(r => r.end).every(r => r.purged && r.rev === 3));
});

test('고정 시드로 수백 번 주문해도 계정마다 총량이 맞고 잡은 일은 한 번만 끝난다', async t => {
  const s = setup(t), actors = [A, D, E];
  let seed = 0x1219ab34, count = 0;
  const random = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed * n / 2 ** 32); };
  const check = user => {
    const entries = s.store.all('solioCreditLog').filter(log => log.user === hash(user));
    const total = act => entries.filter(log => log.act === act).reduce((n, log) => n + log.n, 0);
    const wallet = s.wallet(user);
    const left = wallet.lots.reduce((sum, lot) => sum + lot.left, 0);
    const held = wallet.holds.reduce((sum, h) => sum + h.n, 0);
    const expired = entries.filter(log => log.act === 'expire').flatMap(log => log.parts)
      .reduce((sum, p) => sum + (p.to ? 0 : p.n), 0);
    const gone = entries.filter(log => log.act === 'settle').flatMap(log => log.parts)
      .reduce((sum, p) => sum + p.n - p.used - p.back, 0);
    const closed = total('close-pay') + gone;
    assert.equal(left + held + total('settle') + closed + expired, total('give'));
    return { expired, closed, held, spent: total('settle') };
  };
  for (const user of actors) s.give(60000, 1, start + 365 * day, user);
  for (let i = 0; i < 28; i++) {
    s.at += 2 * day;
    for (const user of actors) {
      const pay = s.give(1200 + random(500), i + 2, s.at + day, user);
      const kind = random(2) ? 'photo' : 's15';
      const q = await s.quoted(kind, user, { n: 1000 + random(1000) });
      count += 2;
      if (random(9) === 0) {
        await s.owner(act(q, 'refuse'), user);
        count++;
        continue;
      }
      const h = await s.take(q, user);
      count++;
      const m = s.staff(h, 'made', made);
      count++;
      const which = random(6);
      if (which === 0 || which === 1) {
        if (which) s.credits.freeze(user, { pay, id: rid() });
        else s.credits.closePay(user, { pay, id: rid() });
        const c = (await s.owner(act(m, 'confirm'), user)).order;
        assert.equal(c.state, 'check');
        s.staff(c, 'cancel', { back: h.hold.n });
        count += 2;
      } else if (which === 2) {
        const confirm = act(m, 'confirm');
        await s.owner(confirm, user);
        await s.owner(confirm, user);
        count += 2;
      } else {
        const tr = await s.trouble(m, ['diff', 'open', 'fix'][random(3)], user);
        if (which === 3) s.staff(tr, 'settle');
        else if (which === 4) s.staff(tr, 'cancel', { back: 1 + random(h.hold.n - 1) });
        else {
          const next = s.staff(tr, 'made', made);
          await s.owner(act(next, 'confirm'), user);
          count++;
        }
        count += 2;
      }
      check(user);
    }
  }
  assert.ok(count > 350);
  for (const user of actors) {
    await s.held('s15', user);
    const totals = check(user);
    assert.ok(Object.values(totals).every(n => n > 0));
  }
  const ledger = s.store.all('solioCreditLog');
  for (const row of s.store.all('solioOrders')) {
    if (!row.end) continue;
    const { used, back, gone } = row.end;
    assert.equal(used + back + gone, row.hold?.n ?? 0);
    const settlements = ledger.filter(e => e.id === 'o:' + row.id && e.act === 'settle');
    assert.equal(settlements.length, row.hold ? 1 : 0);
    if (row.hold) assert.equal(settlements[0].n, used);
  }
});

// 바깥 포트 없이 회사 서버의 HTTP 파서와 세션 검사를 그대로 거친다.
async function post(server, target, input, headers = {}) {
  const parts = [], done = Promise.withResolvers();
  const socket = new Duplex({ read() {}, write(chunk, encoding, callback) { parts.push(chunk); callback(); } });
  socket.once('finish', done.resolve);
  socket.once('error', done.reject);
  server.emit('connection', socket);
  const raw = input ? JSON.stringify(input) : '';
  const head = { Host: url.host, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(raw), Connection: 'close', ...headers };
  socket.push((input ? 'POST ' : 'GET ') + target + (target.startsWith('/messenger/') ? ' HTTP/1.0\r\n' : ' HTTP/1.1\r\n') + Object.entries(head).map(([k, v]) => k + ': ' + v).join('\r\n') + '\r\n\r\n' + raw);
  await done.promise;
  socket.destroy();
  const [meta, data] = Buffer.concat(parts).toString().split('\r\n\r\n');
  const cookies = [...meta.matchAll(/^set-cookie: ([^;]+)/gim)].map(m => m[1]);
  return { http: Number(meta.split(' ')[1]), data: data ? JSON.parse(data) : null, cookies };
}

test('회사 서버는 손님 인증과 관리자 세션을 검사하고 시험 충전부터 주문 확인과 1분 정리까지 잇는다', async t => {
  const { createCompanyApp } = await import('./server.mjs');
  const { NATIVE_ENTRY_IDENTITY: native } = await import('./entry-destinations.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'solio-orders-server-')), base = url.origin;
  const config = { issuer: native.issuer, accountApiUrl: native.issuer + '/functions/v1/synk-account',
    publishableKey: 'sb_publishable_synthetic_fixture', clientId: 'customer-browser-fixture', redirectUri: base + '/api/customer/synk-id/callback' };
  let at = start, timer, seen = 0;
  const tokens = new Map();
  const auth = user => {
    const id = randomUUID();
    const token = 'synthetic.' + Buffer.from(JSON.stringify({ iss: native.issuer + '/auth/v1', client_id: native.clientId, sub: user,
      session_id: id, iat: start / 1000 - 1, exp: start / 1000 + 3600 })).toString('base64url') + '.fixture';
    tokens.set('Bearer ' + token, { id, user });
    return { Authorization: 'Bearer ' + token };
  };
  const identity = async (address, init) => {
    const actor = tokens.get(init.headers.Authorization);
    return actor ? Response.json({ ok: true, account: { synk_user_id: actor.user, status: 'active' },
      sessions: [{ id: actor.id, current: true, revoked: false, product: 'platform' }] }) : Response.json({}, { status: 401 });
  };
  const adminNow = Date.now(), loginConfig = { ...config, issuer: 'https://login.example.test', clientId: 'messenger-browser' };
  const loginFetch = async address => String(address).endsWith('/oauth/token') ? Response.json({ access_token: 'synthetic-session-token' })
    : Response.json({ ok: true, bound: true, loginAt: new Date(adminNow).toISOString() });
  const interval = globalThis.setInterval;
  t.mock.method(globalThis, 'setInterval', (fn, ms, ...args) => {
    if (fn.name !== 'reconcilePlans') return interval(fn, ms, ...args);
    timer = { fn, ms };
    return interval(() => {}, 2 ** 31 - 1).unref();
  });
  t.mock.method(globalThis, 'fetch', async () => { throw Error(); });
  const app = createCompanyApp({ webPushEnabled:true, webPushSend:async()=>{ throw Error('연결 금지'); }, dataDir: dir, messengerDataDir: join(dir, 'messenger'), origin: base, port: 0, host: '127.0.0.1',
    platformUrl: base + '/platform/', channelCollectionEnabled: false, workNotificationsEnabled: false, deviceNotificationsEnabled: false,
    synkIdentityConfig: loginConfig, teachingConfig: null, synkIdentityNow: () => adminNow, synkIdentityFetch: loginFetch,
    synkIdentityVerifier: async token => {
      if (token !== 'synthetic-session-token') throw Object.assign(Error(), { status: 401 });
      return { synkUserId: E, expiresAt: adminNow + 3600000 };
    },
    synkCustomerIdentityConfig: config, synkCustomerIdentityFetch: identity, synkEntryIdentityFetch: identity,
    synkCustomerIdentityNow: () => start, messengerIdentityLinks: [], solioStarterEnv: {}, bookStoreEnv: {},
    messengerDriveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) },
    solioPlanEnv: env, solioPlanFetcher: portone(() => at), solioPlanSweep: () => { seen++; },
    clock: () => new Date(at).toISOString() });
  t.after(async () => { await app.stop(); rmSync(dir, { recursive: true, force: true }); });
  t.mock.method(app.server, 'listen', function () { this.emit('listening'); return this; });
  await app.start();
  await app.waitForIdle();
  assert.equal(timer.ms, 60000);
  const send = (...args) => post(app.server, ...args), list = { op: 'list' };
  const unauth = await send(path, { op: 'status' });
  assert.deepEqual([unauth.http, unauth.data.error.code], [401, 'AUTH_REQUIRED']);
  const bearer = auth(A), other = auth(D);
  const owner = async input => {
    const result = await send(path, input, bearer);
    assert.equal(result.http, 200, JSON.stringify(result.data.error));
    return result.data;
  };
  const ticket = new URL((await send(planPath, sale, bearer)).data.link).hash.slice(1);
  const card = await send(cardPath, { version: 1, ticket, key: randomUUID() }, { Origin: 'https://synk.im' });
  assert.equal(card.data.state, 'done');
  assert.equal((await owner({ op: 'status' })).status.bought, 3000);
  const a = (await owner(ask())).order;
  const stolen = await send(path, act(a, 'withdraw'), other);
  assert.deepEqual([stolen.http, stolen.data], [404, { error: { code: 'NOT_FOUND', retryable: false } }]);
  const password = 'fictional-local-password';
  const manager = app.store.createUser({ name: '매니저', email: 'manager@demo.test', role: 'manager', password });
  const admin = app.store.createUser({ name: '관리자', email: 'admin@demo.test', role: 'admin', password });
  app.store.put('settings', 'workspaceOwner', { userId: admin.id });
  const session = (user, fields = {}) => app.store.mint('session', user.id, { csrfToken: 'test-csrf', ...fields }, 10);
  const headers = cookie => ({ Origin: base, Cookie: 'synk_company_session=' + cookie, 'X-CSRF-Token': 'test-csrf' });
  assert.equal((await send(adminPath, list, headers(session(manager)))).http, 403);
  const cookie = session(admin);
  assert.equal((await send(adminPath, list, headers(cookie))).data.code, 'SYNK_LOGIN_REQUIRED');
  const launch = session(admin, { via: 'launch', synkIdentity: true });
  assert.equal((await send(adminPath, list, headers(launch))).http, 403);
  const jar = new Map([['synk_company_session', cookie]]);
  let csrf = 'test-csrf';
  const request = async (target, input, extra = {}) => {
    const Cookie = [...jar].map(([k, v]) => k + '=' + v).join('; ');
    const result = await send(target, input, { Cookie, Origin: base, 'X-CSRF-Token': csrf, ...extra });
    for (const item of result.cookies) { const [k, v] = item.split('='); jar.set(k, v); }
    if (result.data?.csrfToken) csrf = result.data.csrfToken;
    return result;
  };
  const link = await request('/api/synk-id/challenge', { action: 'link', currentPassword: password, confirm: true });
  const linked = await request('/api/synk-id/exchange', { challenge: link.data.challenge, confirm: true }, { Authorization: 'Bearer synthetic-session-token' });
  assert.equal(linked.http, 200);
  const staff = (input, extra) => request(adminPath, input, extra);
  assert.equal((await staff(list, { 'X-CSRF-Token': 'bad' })).http, 403);
  assert.equal((await staff(list, { 'X-Synk-Demo': '1' })).http, 403);
  assert.equal((await request(adminPath + '?x=1', list)).http, 403);
  assert.equal((await staff(list)).data.rows[0].id, a.id);
  assert.equal((await staff({ op: 'get', id: a.id })).data.row.user, A);
  const q = act(a, 'quote', quote), linkedManager = headers(session(manager, { synkIdentity: true }));
  for (const input of [list, q]) {
    const refused = await send(adminPath, input, linkedManager);
    assert.deepEqual([refused.http, refused.data?.code === 'SYNK_LOGIN_REQUIRED'], [403, false]);
  }
  assert.equal(app.store.get('solioOrders', a.id).rev, a.rev);
  const reauth = await staff(q);
  assert.deepEqual([reauth.http, reauth.data], [409, { code: 'REAUTH_REQUIRED' }]);
  const login = await request('/api/synk-id/start', { action: 'login', returnTo: 'admin', expectedAccountId: E });
  const flow = new URL(login.data.authorizationUrl).searchParams.get('state');
  assert.equal((await request('/api/synk-id/callback?state=' + flow + '&code=sample-code')).http, 302);
  await request('/api/me');
  assert.equal((await staff({ op: 'get', id: 'f'.repeat(32) })).http, 404);
  assert.equal((await staff({ ...q, n: 0 })).http, 400);
  assert.equal((await staff(q)).http, 200);
  assert.equal((await staff({ ...q, rid: rid() })).http, 409);
  const offer = (await owner({ op: 'status' })).status.orders[0];
  const h = (await owner(accept(offer))).order;
  const m = (await staff(act(h, 'made', made))).data.row;
  assert.equal((await owner(act(m, 'confirm'))).order.end.used, 1000);
  // 실제 서버 요청에서 대표 알림이 새 의뢰 · 문제 신고마다 1회씩 쌓이는지 확인한다.
  const ticks = t.mock.method(app.deviceNotifications, 'tick', async () => {});
  const seenAlerts = new Set(app.store.all('ownerAlerts').map(r => r.id));
  const takeAlerts = () => {
    const added = app.store.all('ownerAlerts').filter(r => r.action.startsWith('solio-') && !seenAlerts.has(r.id));
    for (const item of added) seenAlerts.add(item.id);
    return added;
  };
  const reqAsk = ask();
  const a2 = (await owner(reqAsk)).order;
  assert.equal((await owner(reqAsk)).order.id, a2.id);
  assert.ok(!('alert' in a2) && !('alert' in (await staff({ op: 'get', id: a2.id })).data.row));
  const askAlerts = takeAlerts();
  assert.equal(askAlerts.length, 1);
  assert.deepEqual([askAlerts[0].ownerId, askAlerts[0].actorId, askAlerts[0].action], [admin.id, null, 'solio-ask']);
  assert.equal((await staff(act(a2, 'quote', quote))).http, 200);
  const h2 = (await owner(accept((await owner({ op: 'status' })).status.orders[0]))).order;
  const sent = (await staff(act(h2, 'made', made))).data.row;
  const tr = (await owner(act(sent, 'trouble', { why: 'fix' }))).order;
  const fixAlerts = takeAlerts();
  assert.equal(fixAlerts.length, 1);
  assert.deepEqual([fixAlerts[0].ownerId, fixAlerts[0].actorId, fixAlerts[0].action], [admin.id, null, 'solio-trouble']);
  const again = (await staff(act(tr, 'made', made))).data.row;
  const problem = (await owner(act(again, 'trouble', { why: 'open' }))).order;
  const openAlerts = takeAlerts();
  assert.equal(openAlerts.length, 1);
  assert.deepEqual([openAlerts[0].ownerId, openAlerts[0].actorId, openAlerts[0].action], [admin.id, null, 'solio-trouble']);
  const part = (await staff(act(problem, 'cancel', { back: 400 }))).data.row;
  assert.deepEqual([part.end.used, part.end.back], [600, 400]);
  const pending = (await owner(ask())).order;
  const pendingAlerts = takeAlerts();
  assert.equal(pendingAlerts.length, 1);
  assert.equal(pendingAlerts[0].action, 'solio-ask');
  const solioAlerts = [...askAlerts, ...fixAlerts, ...openAlerts, ...pendingAlerts];
  for (const item of solioAlerts) {
    assert.ok(item.text.includes('솔리오') && item.text.includes('맡기기') && item.text.includes('관리자'));
    assert.ok(!item.text.includes(brief.name) && !item.text.includes(a2.id) && !item.text.includes(pending.id) && !item.text.includes(made.link));
  }
  await Promise.resolve();
  assert.equal(ticks.mock.callCount(), solioAlerts.length);
  const inbox = await request('/messenger/api/notifications?limit=50');
  assert.equal(inbox.http, 200);
  for (const item of solioAlerts) {
    const shown = inbox.data.items.filter(row => row.id === 'owner-alert:' + item.id);
    assert.equal(shown.length, 1);
    assert.equal(shown[0].text, item.text);
    assert.equal(shown[0].href, '/?tab=admin#solioNotice=' + item.id);
    const detail = await staff({ op: 'get', notice: item.id });
    assert.equal(detail.http, 200);
    assert.equal(detail.data.row.id, item === pendingAlerts[0] ? pending.id : a2.id);
  }
  at += 14 * day;
  const before = seen;
  timer.fn();
  await app.waitForIdle();
  assert.equal(seen, before + 1);
  assert.equal(app.store.get('solioOrders', pending.id).end.how, 'no-quote');
  assert.equal(takeAlerts().length, 0);
  const syntheticAlert = {
    schema: 1,
    id: randomUUID(),
    ownerId: admin.id,
    action: 'cs-urgent',
    text: '가상 시험',
    createdAt: new Date().toISOString(),
    readAt: null,
    actorId: null,
  };
  app.store.put('ownerAlerts', syntheticAlert.id, syntheticAlert);
  const rawPush = await app.messenger.notificationsForCompanyUser(admin.id);
  const pushList = Array.isArray(rawPush) ? rawPush : rawPush?.notifications;
  assert.ok(Array.isArray(pushList));
  const pushIds = new Set(pushList.map(item => item.id));
  for (const item of solioAlerts) {
    assert.ok(pushIds.has(`owner-alert:${item.id}`));
  }
  assert.ok(pushIds.has(`owner-alert:${syntheticAlert.id}`));
});

test('기한을 읽을 수 없는 줄 하나가 같은 단계의 다음 줄을 막지 않는다', async t => {
  const s = setup(t);
  const bad = await s.quoted(), good = await s.quoted('s15');
  s.store.put('solioOrders', bad.id, { ...s.raw(bad), quote: null });
  s.at += 7 * day;
  assert.deepEqual(s.orders.sweep(), { done: 1, failed: 1 });
  assert.equal(s.get(good).end.how, 'quote-old');
  assert.deepEqual(s.logs, [{ stage: 'quote', id: bad.id.slice(0, 8), reason: 'TypeError' }]);
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 0 });
  s.at += O.skipMs;
  assert.deepEqual(s.orders.sweep(), { done: 0, failed: 1 });
});

test('돌려준 원은 결제마다 그 결제로 쓴 몫을 넘지 않는다', async t => {
  const s = setup(t);
  const first = s.give(600, 1), second = s.give(400, 2);
  const done = (await s.owner(act(s.staff(await s.held(), 'made', made), 'confirm'))).order;
  let r = s.get(done);
  assert.deepEqual(Object.fromEntries(r.lots.map(p => [p.pay, p.n])), { [first]: 600, [second]: 400 });
  // 주문 전체로는 남았어도 그 결제로 쓴 몫을 넘으면 받지 않는다
  s.staff(r, 'refund', { pay: second, won: 400 * C.won + 1 }, 'REFUND_OVER');
  r = s.staff(r, 'refund', { pay: second, won: 400 * C.won });
  s.staff(r, 'refund', { pay: second, won: 1 }, 'REFUND_OVER');
  assert.equal(s.raw(r).end.fee, 600 * C.won * O.fee / 100);
  r = s.staff(r, 'refund', { pay: first, won: 600 * C.won });
  s.staff(r, 'refund', { pay: first, won: 1 }, 'REFUND_OVER');
  assert.deepEqual([s.raw(r).end.fee, s.admin({ op: 'list' }).refunds], [0, { [first]: 600 * C.won, [second]: 400 * C.won }]);
});

test('정리한 뒤 더한 메모도 같은 기한이 지나면 다시 지우고, 계정 표시는 한 번만 가린다', async t => {
  const s = setup(t);
  s.give(1000);
  const done = (await s.owner(act(s.staff(await s.held(), 'made', made), 'confirm'))).order;
  s.at += O.keepDays * day;
  assert.equal(s.orders.sweep().done, 1);
  const purged = s.raw(done);
  assert.ok(purged.purged);
  assert.equal(s.staff(s.get(done), 'note', { memo: '정리 뒤 메모' }).notes.length, 1);
  assert.equal(s.orders.sweep().done, 0);
  s.at += O.keepDays * day - 1;
  assert.equal(s.orders.sweep().done, 0);
  s.at++;
  assert.equal(s.orders.sweep().done, 1);
  const again = s.raw(done);
  assert.deepEqual([again.admin, again.user, again.purged], [[], purged.user, s.at]);
  assert.equal(s.orders.sweep().done, 0);
});

test('기한이 지난 의뢰와 견적은 정리 차례를 기다리지 않고 사장님 요청에서 끝나, 새 의뢰를 막거나 상태에 남지 않는다', async t => {
  const s = setup(t);
  const asked = await s.ask('photo');
  s.at += O.noQuoteDays * day;
  const next = (await s.owner(ask('photo'))).order;
  assert.notEqual(next.id, asked.id);
  assert.deepEqual([s.raw(asked).state, s.raw(asked).end.how], ['stopped', 'no-quote']);
  const quoted = await s.quoted('s15');
  s.at += O.quoteDays * day;
  const { status } = await s.owner({ op: 'status' });
  assert.deepEqual([status.orders.find(o => o.id === quoted.id).state, s.raw(quoted).end.how], ['stopped', 'quote-old']);
});

test('답 없이 7일이 지난 결과물과 오래 멈춘 일도 사장님 요청에서 끝나고, 정산되지 않는 줄 하나가 다른 요청을 막지 않는다', async t => {
  const s = setup(t);
  s.give(4000);
  const passed = s.staff(await s.held(), 'made', made);
  s.at += O.autoDays * day - 1;
  await s.owner(ask('photo'), A, 'LIMIT_OPEN');
  s.at++;
  // 정리 차례가 돌기 전이어도 넘긴 지 7일이 지난 일은 확인한 것으로 끝나고, 같은 종류를 새로 맡길 수 있다
  const next = (await s.owner(ask('photo'))).order;
  assert.notEqual(next.id, passed.id);
  assert.deepEqual([s.raw(passed).state, s.raw(passed).end.how, s.raw(passed).end.used, s.credits.view(A).held], ['done', 'auto', 1000, 0]);
  await s.owner(act(next, 'withdraw'));
  const slow = await s.held();
  s.at = s.raw(slow).hold.due + O.staleDays * day;
  assert.equal((await s.owner({ op: 'status' })).status.orders.find(o => o.id === slow.id).end.how, 'late-auto');
  assert.deepEqual([s.raw(slow).end.back, s.credits.view(A).held], [1000, 0]);
  // 잡기가 어긋나 정산되지 않는 줄은 그대로 두고 한 번만 알린 뒤 잠시 건너뛴다. 그동안에도 다른 요청은 이어진다
  const broken = s.staff(await s.held(), 'made', made), { holdLots } = s.credits;
  s.credits.holdLots = () => null;
  s.at += O.autoDays * day;
  assert.equal((await s.owner({ op: 'status' })).status.orders.find(o => o.id === broken.id).state, 'made');
  assert.ok((await s.owner(ask('s15'))).order);
  assert.deepEqual(s.logs.map(x => [x.stage, x.reason]), [['tidy', 'LOTS']]);
  s.credits.holdLots = holdLots;
  s.at += O.skipMs;
  assert.equal((await s.owner({ op: 'status' })).status.orders.find(o => o.id === broken.id).end.how, 'auto');
});

test('사장님 요청에서 기한을 정리하다 저장하지 못한 줄은 되돌린 뒤 알리고, 잠시 뒤 요청에서 다시 정리한다', async t => {
  const s = setup(t), q = await s.quoted('s15'), before = s.raw(q), put = s.store.put;
  s.at += O.quoteDays * day;
  s.store.put = function (kind, ...rest) {
    if (kind === 'solioOrders') { s.store.put = put; throw Error('저장 실패'); }
    return put.call(this, kind, ...rest);
  };
  assert.equal((await s.owner({ op: 'status' })).status.orders[0].state, 'quoted');
  assert.deepEqual(s.raw(q), before);
  assert.deepEqual(s.logs.map(x => [x.stage, x.reason]), [['tidy', 'Error']]);
  // 그사이 그 견적을 맡기려 해도 지난 견적은 받지 않는다
  s.at += O.skipMs;
  const { status } = await s.owner({ op: 'status' });
  assert.deepEqual([status.orders[0].state, s.raw(q).end.how], ['stopped', 'quote-old']);
});

test('사장님 앱에 싣는 끝난 일은 최근 것부터 정해 둔 수까지다', async t => {
  const s = setup(t);
  const first = [];
  for (let i = 0; i < O.recentMax + 2; i++) {
    const row = await s.ask('photo');
    if (i < 2) first.push(row.id);
    await s.owner(act(row, 'withdraw'));
    s.at += 1000;
    if ((i + 1) % O.perDay === 0) s.at += day;
  }
  const open = await s.ask('s15');
  const orders = s.orders.status(A).orders;
  assert.equal(orders.length, 1 + O.recentMax);
  assert.equal(orders[0].id, open.id);
  assert.ok(orders.slice(1).every(o => o.end), '열린 일 뒤에 끝난 일');
  assert.ok(!orders.some(o => first.includes(o.id)), '가장 오래 끝난 일부터 빠진다');
});

test('시험 판매 명단에 없는 계정은 맡길 수 없고 줄도 생기지 않는다', async t => {
  const s = setup(t);
  const stranger = 'aaaaaaaa-bbbb-4000-8000-999999999999';
  assert.ok(!users.includes(stranger));
  s.give(1000);
  await s.owner(ask(), stranger, 'CLOSED');
  assert.deepEqual(s.store.all('solioOrders'), []);
  assert.deepEqual(s.orders.status(stranger).orders, []);
  // 명단에 있는 계정은 같은 판에서 맡길 수 있다
  assert.ok(await s.ask('photo'));
});

test('사장님 상태에는 자기 주문과 요청서만 실린다', async t => {
  const s = setup(t);
  const mineA = (await s.owner({ ...ask('photo'), brief: { ...brief, name: '가 가게' } })).order;
  const mineD = (await s.owner({ ...ask('photo'), brief: { ...brief, name: '나 가게' } }, D)).order;
  for (const [user, own, name] of [[A, mineA, '가 가게'], [D, mineD, '나 가게']]) {
    const { status } = await s.owner({ op: 'status' }, user);
    assert.deepEqual(status.orders.map(o => o.id), [own.id]);
    assert.equal(status.orders[0].brief.name, name);
    assert.ok(!JSON.stringify(status).includes(name === '가 가게' ? '나 가게' : '가 가게'));
  }
});

test('묶음 합이 잡은 수와 다른 잡기는 어긋난 줄로 보이고, 기한 전후 모두 사람이 닫을 수 있다', async t => {
  const s = setup(t);
  s.give(3000);
  const credits = s.credits, { holdLots } = credits;
  const short = (user, id) => holdLots(user, id)?.map((p, i) => i ? p : { ...p, n: p.n - 1 }) ?? null;
  const before = await s.held();
  credits.holdLots = short;
  assert.ok(s.get(before).flags.includes('broken'));
  assert.ok(s.admin({ op: 'list' }).rows.some(r => r.id === before.id && r.flags.includes('broken')));
  const wallet = credits.view(A), holds = credits.holdsOf(A, 'order');
  const closed = s.staff(s.get(before), 'force', { memo: '어긋남' });
  assert.deepEqual([closed.state, closed.end.how], ['stopped', 'force']);
  assert.deepEqual([closed.end.used, closed.end.back, closed.end.gone, closed.end.fee], [0, 0, 0, 0]);
  // 어긋난 줄 닫기는 주문만 닫는다. 무엇이 맞는지 모르는 잡기는 쓰지도 돌려주지도 않고 지갑에 그대로 남아, 사람이 장부를 맞출 때 근거가 된다
  assert.deepEqual([credits.view(A), credits.holdsOf(A, 'order'), holds.length], [wallet, holds, 1]);
  credits.holdLots = holdLots;
  assert.equal(credits.holdLots(A, s.raw(before).hold.id).reduce((n, p) => n + p.n, 0), 1000);
  const after = await s.held('s15');
  credits.holdLots = short;
  s.at = s.raw(after).hold.due + O.reclaimDays * day + 1;
  const late = s.staff(s.get(after), 'force', { memo: '어긋남' });
  assert.equal(late.end.how, 'force');
  credits.holdLots = holdLots;
});

test('맡긴 적이 있는지는 끝난 일이 목록에서 사라지고 계정 표시를 가린 뒤에도 알려 주며, 남의 일이나 다른 판매 설정의 일로는 세지 않는다', async t => {
  const s = setup(t);
  const ever = user => s.orders.status(user).ever;
  assert.deepEqual([ever(A), ever(D)], [false, false]);
  const r = (await s.owner(ask())).order;
  assert.deepEqual([ever(A), ever(A.toUpperCase()), ever(D)], [true, true, false]);
  await s.owner(act(r, 'withdraw'));
  s.at += O.keepDays * day;
  assert.deepEqual([s.orders.status(A).orders, ever(A)], [[], true], '목록에서 사라진 뒤');
  assert.equal(s.orders.sweep().done, 1);
  assert.equal(s.raw(r).user, 'h:' + hash(A).slice(0, 32));
  assert.deepEqual([ever(A), ever(D)], [true, false], '계정 표시를 가린 뒤');
  s.boot('LIVE');
  assert.equal(ever(A), false, '시험 판매의 일은 실제 판매에서 맡긴 적으로 세지 않는다');
});

test('이전 시험 알림에는 푸시를 다시 보내지 않고 연결이 모호하면 상세를 열지 않는다', async t => {
  const s = setup(t, { alerts: true });
  registerBoss(s.store);
  const order = await s.ask();
  const [old] = s.store.all('ownerAlerts');
  delete old.orderId;
  s.store.put('ownerAlerts', old.id, old);
  const find = () => s.orders.admin({ op: 'get', notice: old.id }, 'boss');
  assert.equal(find().row.id, order.id);
  assert.equal(s.ownerAlerts.list({ id: 'boss' }).notifications[0].pushEligible, false);
  assert.equal(s.orders.admin({ op: 'get', id: order.id, notice: old.id }, 'boss').code, 'INVALID_INPUT');
  assert.equal(s.orders.admin({ op: 'get', notice: '../' }, 'boss').code, 'INVALID_INPUT');
  const original = s.raw(order);
  s.store.put('solioOrders', order.id, { ...original, mode: 'LIVE' });
  assert.equal(find().code, 'NOT_FOUND');
  s.store.put('solioOrders', order.id, { ...original, asked: { at: original.asked.at - 1000 } });
  assert.equal(find().code, 'NOT_FOUND');
  s.store.put('solioOrders', order.id, { ...original, asked: { at: original.asked.at - 999 } });
  assert.equal(find().row.id, order.id);
  const other = randomUUID();
  s.store.put('ownerAlerts', other, { ...old, id: other });
  assert.equal(find().code, 'NOT_FOUND');
  s.store.remove('ownerAlerts', other);
  s.store.put('solioOrders', 'b'.repeat(32), { ...s.raw(order), id: 'b'.repeat(32) });
  assert.equal(find().code, 'NOT_FOUND');
});

test('새 의뢰는 알림을 켠 대표 기기에 한 번만 보내고 다른 관리자와 새로 등록한 기기에는 소급하지 않는다', async t => {
  const { createWebPushService, generateVapidKeys } = await import('../../../../../tools/company-messenger/web-push-service.mjs');
  const s = setup(t, { alerts: true }), sent = [];
  registerBoss(s.store);
  s.store.put('users', 'peer', { id: 'peer', role: 'admin', active: true });
  const push = createWebPushService({ db: s.store.db, enabled: true, ...generateVapidKeys(), subject: 'https://workspace.example.test',
    now: () => new Date(s.at).toISOString(), currentSession: async () => true,
    notificationsForUser: id => s.ownerAlerts.list({ id }).notifications.filter(row => row.pushEligible !== false),
    send: async input => {
      assert.equal(await input.authorize(), true);
      assert.equal(input.kind, undefined);
      sent.push(input.endpoint);
      return { statusCode: 201 };
    } });
  const endpoint = device => 'https://fcm.googleapis.com/fcm/send/offline-test-' + device;
  const attach = (id, device) => push.register(id, 'session-' + device, { subscription: { endpoint: endpoint(device) } });
  await attach('boss', 'mobile');
  await attach('peer', 'other');
  s.at += 1000;
  await s.ask();
  await push.tick();
  await attach('boss', 'later');
  await push.tick();
  assert.deepEqual(sent, [endpoint('mobile')]);
  await push.stop();
});
