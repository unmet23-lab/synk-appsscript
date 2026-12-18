// 「내 가게」의 단추에서 회사 서버까지 한 줄로 잇는다: 화면 모델(planInput) → 앱 본체(solio-plan.cjs) → 서버(solio-billing.mjs).
// 서버가 주는 상태의 칸과 앱이 받는 칸, 앱이 보내는 입력과 서버가 받는 입력이 어긋나면 여기서 걸린다. 포트원은 이 시험만의 가짜다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { Store } from './store.mjs';
import { createSolioCredits } from './solio-credits.mjs';
import { createSolioBilling, planMark } from './solio-billing.mjs';
import { SOLIO_BILLING as B } from './solio-plans.mjs';
import { atHour } from './solio-plan-math.mjs';

const root = new URL('../../../../../', import.meta.url), app = new URL('desktop/src/solio-plan.cjs', root);
// 회사 서버 격리 배포 컨테이너(/candidate/)에는 desktop이 없다. 그 밖의 자리에서 파일이 사라지면 조용히 넘기지 않고 실패한다.
const skip = existsSync(new URL('release-manifest.json', root)) && !existsSync(app) ? '앱 파일이 없는 배포 컨테이너' : false;
const USER = 'cccccccc-aaaa-4000-8000-000000000001', minute = 60000, day = 86400000;
const KEYS = { store: 'contract-test-shop-that-does-not-exist', secret: 'contract-synthetic-secret-only', channel: 'contract-test-channel-key-only' };

function portone(clock) {
  const cards = new Map(), payments = new Map(), pg = { cards, payments, replies: [] };
  const fault = (type, status) => Response.json({ type }, { status });
  pg.fetcher = async (url, init) => {
    const [, group, id, action] = new URL(url).pathname.split('/').map(decodeURIComponent), data = init.body && JSON.parse(init.body);
    if (group === 'billing-keys') {
      if (init.method === 'DELETE') return cards.delete(id) ? Response.json({}) : fault('BILLING_KEY_NOT_FOUND', 404);
      return cards.has(id) ? Response.json({ status: 'ISSUED', storeId: KEYS.store, billingKey: id, customer: { id: planMark(USER) },
        channels: [{ type: 'TEST', key: KEYS.channel }], methods: [{ type: 'BillingKeyPaymentMethodCard', card: { number: '****-****-****-4321', name: '시험카드' } }] })
        : fault('BILLING_KEY_NOT_FOUND', 404);
    }
    const p = payments.get(id);
    if (action === 'billing-key') {
      // 거절된 결제는 명세(FailedPayment)대로 결제 시각 없이 실제 결제액 0원과 실패 시각, 까닭을 싣는다
      const paid = pg.replies.shift() !== 'decline', at = new Date(clock()).toISOString();
      payments.set(id, { id, status: paid ? 'PAID' : 'FAILED', channel: { type: 'TEST', key: data.channelKey }, storeId: KEYS.store, currency: data.currency,
        billingKey: data.billingKey, amount: { ...data.amount, paid: paid ? data.amount.total : 0, discount: 0, cancelled: 0 }, cancellations: [],
        ...(paid ? { paidAt: at } : { failedAt: at, failure: { reason: '카드사 거절' } }) });
      return Response.json({});
    }
    if (!p) return fault('PAYMENT_NOT_FOUND', 404);
    if (action === 'cancel') {
      const cancellation = { id: 'c' + p.cancellations.length, reason: data.reason, totalAmount: data.amount, status: 'SUCCEEDED' };
      p.cancellations.push(cancellation);
      p.amount.cancelled += data.amount;
      p.status = p.amount.cancelled === p.amount.total ? 'CANCELLED' : 'PARTIAL_CANCELLED';
      return Response.json({ cancellation });
    }
    return Response.json(structuredClone(p));
  };
  return pg;
}

async function setup(t) {
  const { createSolioPlan } = createRequire(import.meta.url)('../../../../../desktop/src/solio-plan.cjs');
  const model = await import('../../../../../desktop/renderer/solio-plan-model.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'solio-plan-contract-')), store = new Store(dir), s = { time: atHour('2027-01-10', 12), opened: [] };
  const now = () => s.time, pg = s.pg = portone(now);
  const env = { SOLIO_PLAN_STORE_ID: KEYS.store, SOLIO_PLAN_API_SECRET: KEYS.secret, SOLIO_PLAN_TEST_CHANNEL_KEY: KEYS.channel,
    SOLIO_PLAN_TEST_OPEN: ['test', B.won.basic, B.won.ultra, 'KRW', B.terms].join('-'), SOLIO_PLAN_TEST_ACCOUNTS: planMark(USER) };
  const credits = s.credits = createSolioCredits({ store, now, mode: 'TEST', salt: 'synthetic' });
  const billing = createSolioBilling({ store, now, env, credits, fetcher: pg.fetcher, identity: async req => req.user, clientAddress: req => req.user,
    body: async req => req.data, send: (res, status, data) => Object.assign(res, { status, data }), log: () => {} });
  const post = async (path, data, headers = {}) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; } };
    assert.equal(await billing.route({ user: USER, data, method: 'POST', headers: { 'content-type': 'application/json', ...headers } }, res, new URL(path)), true);
    return res;
  };
  const plan = createSolioPlan({
    getAuthState: () => ({ signedIn: true, sessionGeneration: 1, account: { synk_user_id: USER } }), getAccessToken: async () => 'synthetic-token', now,
    fetcher: async (url, init) => {
      const res = await post(url, JSON.parse(init.body));
      s.answer = JSON.parse(JSON.stringify(res.data));
      return { ok: res.status === 200, status: res.status, body: null, text: async () => JSON.stringify(res.data) };
    },
    openExternal: async link => { s.opened.push(link); }, setTimer: () => ({ unref() {} }), clearTimer: () => {},
  });
  t.after(() => {
    plan.dispose();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  // 앱이 거른 상태가 서버가 준 상태와 칸까지 같아야 한다. 칸이 하나라도 빠지거나 꼴이 다르면 화면은 없는 것으로 보인다.
  s.look = async () => {
    const got = await plan.snapshot({ fresh: true });
    assert.equal(got.ok, true, JSON.stringify([got.code, s.answer]));
    assert.deepEqual(got.plan, s.answer.state);
    s.state = got.plan;
    return got.plan;
  };
  // 화면에 실제로 선 단추만 누른다
  s.buttons = () => {
    const { card } = model.planSection(s.state, null, { open: true }, s.time);
    return [...card.columns.map(c => c.act), ...card.rows.flatMap(r => r.acts)].filter(Boolean).map(a => a.arg);
  };
  s.press = async arg => {
    assert.ok(s.buttons().includes(arg), arg + ' 단추가 없다: ' + s.buttons().join(' '));
    const { key } = await plan.snapshot(), result = await plan.act({ key, ...model.planInput(arg, s.state) });
    assert.equal(result.ok, true, arg + ' ' + JSON.stringify([result.code, s.answer]));
    assert.deepEqual(result.plan, s.answer.state);
    s.state = result.plan;
    return result.plan;
  };
  s.card = async () => {
    const key = randomUUID(), ticket = new URL(s.opened.at(-1)).hash.slice(1);
    pg.cards.set(key, {});
    const res = await post('https://workspace.synk.im/api/store/solio-plan/card', { version: 1, ticket, key }, { origin: 'https://synk.im' });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    await s.look();
    return res.data;
  };
  s.at = async time => {
    s.time = time;
    await billing.tick();
    await s.look();
  };
  return s;
}

test('기본으로 들어 충전하고 예약하고 돌려받고 끊기까지, 화면의 단추가 만든 입력을 서버가 그대로 받는다', { skip }, async t => {
  const s = await setup(t);
  assert.deepEqual([(await s.look()).plan, s.buttons().slice(0, 2)], ['free', ['plan:join:basic', 'plan:join:ultra']]);
  await s.press('plan:join:basic');
  assert.equal((await s.card()).state, 'done');
  assert.deepEqual([s.state.plan, s.state.from, s.state.card.last4, s.state.credits.left], ['basic', 'paid', '4321', 100]);
  await s.press('plan:buy:100');
  await s.press('plan:buy:300');
  assert.deepEqual([s.state.credits.left, s.state.credits.soonBought.n], [500, 400], '누를 때마다 새 충전이다');
  await s.press('plan:up');
  assert.equal(s.state.next.do, 'up');
  await s.press('plan:keep');
  await s.press('plan:stop');
  await s.press('plan:keep');
  assert.equal(s.state.next, null);
  await s.press('plan:card');
  assert.equal((await s.card()).swapped, true);
  for (const { pay } of s.state.credits.bought) await s.press('plan:refund:' + pay);
  assert.deepEqual([s.state.credits.left, s.state.refunding], [100, 0]);
  s.time += minute;
  await s.press('plan:quit');
  assert.deepEqual([s.state.plan, s.state.from, s.state.credits.left], ['free', 'none', 0]);
});

test('울트라의 밀린 달, 카드 바꾸기와 끊기, 카드만 등록한 충전과 카드 지우기도 화면에서 서버까지 이어진다', { skip }, async t => {
  const s = await setup(t);
  await s.look();
  await s.press('plan:join:ultra');
  await s.card();
  await s.press('plan:down');
  s.pg.replies.push('decline');
  await s.at(atHour('2027-02-10', 10));
  // 내리기를 예약한 달이 밀렸으니 다시 거둘 값은 기본이다
  assert.deepEqual([s.state.late.won, s.buttons()], [B.won.basic, ['plan:card', 'plan:quit']]);
  await s.press('plan:card');
  assert.equal((await s.card()).state, 'done');
  assert.deepEqual([s.state.plan, s.state.late], ['basic', null]);
  s.pg.replies.push('decline');
  await s.at(atHour('2027-03-10', 10));
  await s.press('plan:quit');
  assert.deepEqual([s.state.plan, s.state.late, s.state.card.last4], ['free', null, '4321']);
  // 끊어도 카드는 남아 충전은 그 카드로 바로 거두고, 카드를 지운 뒤에는 카드 등록 쪽을 거쳐 충전한다
  await s.at(s.time + day);
  await s.press('plan:buy:100');
  assert.equal(s.state.credits.left, 100);
  await s.press('plan:forget');
  assert.equal(s.state.card, null);
  await s.press('plan:buy:300');
  assert.equal((await s.card()).state, 'done');
  assert.deepEqual([s.state.plan, s.state.credits.left, s.state.card.last4], ['free', 400, '4321']);
});
