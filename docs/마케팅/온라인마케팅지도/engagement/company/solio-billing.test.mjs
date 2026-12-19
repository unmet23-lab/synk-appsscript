import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Duplex } from 'node:stream';
import { Store } from './store.mjs';
import { createSolioCredits } from './solio-credits.mjs';
import { createSolioBilling, planMark, planMode } from './solio-billing.mjs';
import { SOLIO_BILLING as B } from './solio-plans.mjs';
import { atHour, refundOf } from './solio-plan-math.mjs';

// 모든 값은 이 시험만의 가짜다. 실제 상점, 채널, 시크릿, 카드는 쓰지 않는다.
const users = Array.from({ length: 14 }, (_, i) => 'bbbbbbbb-aaaa-4000-8000-' + String(i).padStart(12, '0'));
const [A, D] = users;
const SET = [
  { store: 'test-shop-that-does-not-exist', secret: 'synthetic-only-for-this-test', channel: 'fictional-test-channel-only' },
  { store: 'second-test-shop-for-this-test', secret: 'second-synthetic-secret-only', channel: 'second-fictional-channel-key' },
];
const open = ['test', B.won.basic, B.won.ultra, 'KRW', B.terms].join('-');
const env = { SOLIO_PLAN_API_SECRET: SET[0].secret, SOLIO_PLAN_STORE_ID: SET[0].store, SOLIO_PLAN_TEST_OPEN: open,
  SOLIO_PLAN_TEST_CHANNEL_KEY: SET[0].channel, SOLIO_PLAN_TEST_ACCOUNTS: users.map(planMark).join('.') };
const withSet = (base, n, set) => ({ ...base, ['SOLIO_PLAN_STORE_ID_' + n]: set.store, ['SOLIO_PLAN_API_SECRET_' + n]: set.secret,
  ['SOLIO_PLAN_TEST_CHANNEL_KEY_' + n]: set.channel });
const newest = settings => {
  for (const n of ['_4', '_3', '_2', '']) {
    const store = settings['SOLIO_PLAN_STORE_ID' + n], channel = settings['SOLIO_PLAN_TEST_CHANNEL_KEY' + n];
    if (store && channel && settings['SOLIO_PLAN_API_SECRET' + n]) return { store, channel };
  }
  return { store: SET[0].store, channel: SET[0].channel };
};
const terms = B.terms, day = 86400000, hour = 3600000, minute = 60000;
const start = atHour('2027-01-31', 12), origin = 'https://synk.im';
const basic = { for: 'join', plan: 'basic', won: B.won.basic, terms };
const ultra = { ...basic, plan: 'ultra', won: B.won.ultra };
const pack = { pack: 100, won: 10000, terms };
const top = { for: 'credits', ...pack };
const appPath = '/api/native/solio/plan', site = '/api/store/solio-plan/';
const error = (type, status = 400) => Response.json({ type }, { status });

function portone(clock) {
  const records = new Map(), cards = new Map(), charges = [], cancels = [], deleted = [], drops = [], gets = [], used = [], cancelKeys = new Map(), chargeKeys = new Map();
  const allowed = new Map(SET.map(x => [x.store, new Set([x.secret])])), revoked = new Set();
  // trail: 결제 번호마다 보내기(POST)와 조회(GET)가 닿은 차례
  const pg = { records, cards, charges, cancels, deleted, drops, gets, used, revoked, replies: [], byStore: new Map(), refunds: [],
    outages: 0, cardOutages: 0, lost: new Map(), errors: [], trail: [] };
  // 실패한 결제는 명세(FailedPayment)대로 결제 시각 없이 실제 결제액 0원과 실패 시각, 까닭을 싣는다
  const shape = record => {
    if (record.status !== 'FAILED') return record;
    const { paidAt: _, ...rest } = record;
    return { ...rest, amount: { ...rest.amount, paid: 0 }, failedAt: new Date(clock()).toISOString(), failure: { reason: '카드사 거절' } };
  };
  // 답을 잃은 결제가 뒤늦게 포트원 기록에 나타난다
  pg.appear = (id, status = 'PAID') => records.set(id, shape({ ...pg.lost.get(id), status }));
  pg.allow = (store, secret) => allowed.get(store).add(secret);
  pg.external = (id, n, reason = '외부 취소', status = 'SUCCEEDED') => {
    const p = records.get(id);
    const c = { id: 'cancel-' + p.cancellations.length, reason, totalAmount: n, status };
    p.cancellations.push(c);
    if (status === 'SUCCEEDED') p.amount.cancelled += n;
    p.status = !p.amount.cancelled ? 'PAID' : p.amount.total === p.amount.cancelled ? 'CANCELLED' : 'PARTIAL_CANCELLED';
    return c;
  };
  pg.fetcher = async (url, init) => {
    const u = new URL(url), parts = u.pathname.split('/').slice(1).map(decodeURIComponent), [group, id, action] = parts;
    const data = init.body && JSON.parse(init.body), key = init.headers['Idempotency-Key'];
    // 포트원에 있는 길만 받는다: 카드 조회와 삭제, 등록 카드 결제, 취소, 결제 조회
    const route = group === 'billing-keys' && parts.length === 2 && ['GET', 'DELETE'].includes(init.method) ? 'card'
      : group === 'payments' && parts.length === 3 && init.method === 'POST' && ['billing-key', 'cancel'].includes(action) ? action
      : group === 'payments' && parts.length === 2 && init.method === 'GET' ? 'payment' : '';
    const store = data?.storeId ?? u.searchParams.get('storeId');
    const auth = String(init.headers.Authorization || ''), secret = auth.startsWith('PortOne ') ? auth.slice(8) : '';
    if (u.origin !== 'https://api.portone.io') pg.errors.push('주소');
    if (!route) {
      pg.errors.push('경로 ' + init.method + ' ' + u.pathname);
      return error('NOT_FOUND', 404);
    }
    used.push(secret);
    if (revoked.has(secret)) return error('UNAUTHORIZED', 401);
    if (!allowed.get(store)?.has(secret)) {
      pg.errors.push('인증 ' + store);
      return error('UNAUTHORIZED', 401);
    }
    if (route === 'card') {
      const card = cards.get(id);
      if (init.method === 'DELETE') {
        drops.push(id);
        if (pg.noDrop) return error('FORBIDDEN', 403);
        if (!card || card.store !== store) {
          // [1218d F1] 다른 상점에 있는 카드를 이 상점의 열쇠로 지우려 했다면 장부가 벌을 잘못 고른 것이다.
          // 404를 이미 지운 것으로 치면 원래 상점의 카드가 지워지지 않은 채 남는다
          if (card) pg.errors.push('다른 상점의 카드 지우기');
          return error('BILLING_KEY_NOT_FOUND', 404);
        }
        cards.delete(id);
        deleted.push(id);
        return Response.json({ deletedAt: '2027-01-01T00:00:00.000Z' });
      }
      if (pg.cardGate) await pg.cardGate;
      if (pg.cardOutages > 0) {
        pg.cardOutages--;
        throw Error();
      }
      if (!card || card.store !== store) return error('BILLING_KEY_NOT_FOUND', 404);
      return Response.json({ status: 'ISSUED', storeId: store, billingKey: id, customer: { id: card.customer ?? planMark(card.user) },
        channels: [{ type: card.type ?? 'TEST', key: card.channel }], methods: [{ type: 'BillingKeyPaymentMethodCard', card: { number: '****-****-****-4321', name: '시험카드' } }] });
    }
    if (route === 'billing-key') {
      const card = cards.get(data.billingKey);
      charges.push({ id, key, won: data.amount.total, store, billingKey: data.billingKey });
      pg.trail.push(['POST', id]);
      if (key !== JSON.stringify(id) || !card || card.store !== store || card.channel !== data.channelKey ||
          data.customer.id !== planMark(card.user)) pg.errors.push('수납');
      const kept = chargeKeys.get(store + ' ' + key);
      if (kept && clock() - kept.at < 3 * 3600000) return Response.json(kept.body, { status: kept.status });
      const done = (body, status = 200) => {
        chargeKeys.set(store + ' ' + key, { body, status, at: clock() });
        return Response.json(body, { status });
      };
      if (records.has(id)) {
        if (records.get(id).storeId !== store) pg.errors.push('다른 상점의 같은 번호');
        return done({ type: 'ALREADY_PAID' }, 409);
      }
      const queue = pg.byStore.get(store), reply = pg.only?.(id) || (queue?.length ? queue.shift() : pg.replies.shift());
      // 결제 기록의 채널 종류는 카드 조회가 알려 주는 그 채널의 종류와 같다(조회 단계마다 다르게 보이는 답은 pg.edit로 따로 만든다)
      const record = shape({ id, channel: { type: card?.type ?? 'TEST', key: data.channelKey }, storeId: store, currency: data.currency,
        billingKey: data.billingKey, amount: { ...data.amount, paid: data.amount.total, discount: 0, cancelled: 0 }, paidAt: new Date(clock()).toISOString(),
        status: reply === 'failed' ? 'FAILED' : 'PAID', cancellations: [] });
      if (reply === 'lost') {
        pg.lost.set(id, record);
        throw Error();
      }
      // 명세의 상태값: 같은 열쇠의 요청이 처리 중이면 409, 결제사 거절은 502, 우리 요청 탓은 400
      if (reply === 'busy') return error('IDEMPOTENCY_OUTSTANDING_REQUEST', 409);
      if (reply === 'ours') return done({ type: 'INVALID_REQUEST' }, 400);
      if (reply === 'decline') return done({ type: 'PG_PROVIDER' }, 502);
      records.set(id, record);
      if (reply === 'paidLost') {
        done({});
        throw Error();
      }
      return done({});
    }
    if (route === 'cancel') {
      cancels.push({ key, id, ...data });
      // 환불 열쇠는 환불 번호와 몇 번째 시도인지를 담고, 사유 글에도 같은 값이 있어야 한다. 같은 열쇠는 처음 답을 그대로 돌려준다.
      const tag = typeof key === 'string' ? JSON.parse(key) : '';
      if (!/^sr-[a-f0-9]{32}-\d+$/.test(tag) || !String(data.reason).split(/\s+/).includes(tag)) pg.errors.push('환불 열쇠');
      // 금액이 빠진 취소는 명세대로 남은 금액을 모두 취소한다. 장부는 늘 1원 이상의 정수를 보내야 하니 빠졌거나 양의 정수가 아니면
      // 오류로 적고, 양의 정수가 아닌 금액(음수, 소수, 글)은 받지 않는다
      const whole = data.amount === undefined;
      if (!Number.isSafeInteger(data.amount) || data.amount <= 0) {
        pg.errors.push('환불 금액 ' + data.amount);
        if (!whole) return error('INVALID_REQUEST');
      }
      // 같은 열쇠는 거절까지 처음 답을 그대로 돌려준다. 다시 시도할 때 열쇠를 바꾸지 않으면 같은 거절만 받는다.
      // 없는 결제나 다른 상점의 결제는 열쇠 기록보다 먼저 거절한다. 열쇠 기록은 상점과 결제마다 따로 둔다
      const p = records.get(id);
      if (!p || p.storeId !== store) {
        if (p) pg.errors.push('다른 상점의 환불');
        return error('PAYMENT_NOT_FOUND', 404);
      }
      const slot = store + ' ' + id + ' ' + key, first = cancelKeys.get(slot);
      if (first && clock() - first.at < 3 * 3600000) return first.refused ? error(first.refused, 502) : Response.json({ cancellation: first.cancellation });
      const reply = pg.refunds.shift();
      if (reply === 'lost') throw Error();
      if (reply === 'decline') {
        cancelKeys.set(slot, { refused: 'PG_PROVIDER', at: clock() });
        return error('PG_PROVIDER', 502);
      }
      const won = whole ? p.amount.total - p.amount.cancelled : data.amount;
      if (p.amount.total - p.amount.cancelled !== data.currentCancellableAmount || won > data.currentCancellableAmount) {
        pg.errors.push('환불 한도');
        return error('BALANCE');
      }
      const cancellation = pg.external(id, won, data.reason, reply === 'wait' ? 'REQUESTED' : 'SUCCEEDED');
      cancelKeys.set(slot, { cancellation, at: clock() });
      // 환불은 됐는데 그 답과 바로 뒤의 조회까지 끊긴 때
      if (reply === 'paidLost') {
        pg.outages++;
        throw Error();
      }
      return Response.json({ cancellation });
    }
    gets.push(id);
    pg.trail.push(['GET', id]);
    // [1218d F1] 다른 상점에 있는 결제를 이 상점의 열쇠로 조회했다면 장부가 벌을 잘못 고른 것이다.
    // 404를 기록 없음으로 읽으면 실제로 결제된 줄을 놓친다
    if (records.get(id) && records.get(id).storeId !== store) pg.errors.push('다른 상점의 결제 조회');
    if (pg.outages > 0) {
      pg.outages--;
      throw Error();
    }
    if (pg.absent || !records.has(id) || records.get(id).storeId !== store) return error('PAYMENT_NOT_FOUND', 404);
    const p = structuredClone(records.get(id));
    pg.edit?.(p);
    return Response.json(p);
  };
  return pg;
}

// 지갑을 자리가 없을 때까지 채운다. 넣기의 상한이 고장 나도 시험이 멈추지 않게 횟수를 cap번 남짓으로 묶고,
// 마지막 거절이 자리 없음(FULL)이며 이 MODE에서 보이는 칸이 꼭 cap개가 됐는지 본다. 넣은 수를 돌려준다
function fillWallet(credits, store, user, cap, make) {
  let last = null, n = 0;
  while (n <= cap && (last = credits.give(user, make(n))).ok) n++;
  assert.deepEqual([last.ok, last.code], [false, 'FULL']);
  assert.equal(store.get('solioCredits', user).lots.filter(lot => lot.kind === 'gift' || lot.mode === 'TEST').length, cap);
  return n;
}

test('sellable은 판매가 열리고 등록한 시험 계정일 때만 참이다', async t => {
  const s = setup(t);
  const { sellable } = s.boot({ ...env, SOLIO_PLAN_TEST_ACCOUNTS: planMark(A) });
  assert.equal(sellable(A), true);
  assert.equal(sellable(D), false);
  const closed = await billingWithReady(t, B.ready, false);
  assert.equal(closed({ ...s.config, env, credits: s.credits }).sellable(A), false);
  assert.equal(s.boot({ ...env, SOLIO_PLAN_TEST_OPEN: '' }).sellable(A), false);
  assert.equal(s.boot({}).sellable(A), false);
});

function setup(t, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'solio-billing-'));
  const store = new Store(dir), s = { time: start, store, logs: [] };
  const now = () => s.time, pg = s.pg = portone(now);
  t.after(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
    assert.deepEqual(pg.errors, []);
  });
  s.config = { store, now, fetcher: pg.fetcher, identity: async req => req.user, clientAddress: req => req.user,
    body: async (req, limits) => {
      if (Buffer.byteLength(JSON.stringify(req.data)) > limits.maxBytes) throw Object.assign(Error(), { status: 413 });
      return req.data;
    }, send: (res, status, data) => Object.assign(res, { status, data }), log: event => s.logs.push(event), ...options };
  s.boot = (settings = env, extra = {}) => {
    s.env = settings;
    s.credits = createSolioCredits({ store, now, mode: planMode(settings) || null, salt: 'synthetic' });
    s.billing = createSolioBilling({ ...s.config, env: settings, credits: s.credits, ...extra });
    return s.billing;
  };
  s.boot();
  s.call = async (path, data, user = A, headers = {}, method = 'POST') => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; } };
    const req = { user, data, method, headers: { origin, 'content-type': 'application/json', ...headers } };
    assert.equal(await s.billing.route(req, res, new URL(path, origin)), true);
    return res;
  };
  s.app = async (op, input = {}, user = A) => {
    // 화면은 본 것을 함께 보낸다: 충전과 카드 지우기는 본 카드, 끊기와 예약은 본 기간의 결제 번호, 되돌리기는 본 예약.
    // 시험이 따로 주지 않으면 지금 상태에서 채운다.
    const none = 'so-' + '0'.repeat(32) + '-1-1';
    if (['buy', 'forget'].includes(op) && !('card' in input)) input = { ...input, card: (await s.view(user)).card?.tag ?? '0'.repeat(16) };
    if (op === 'quit' && !('pay' in input)) input = { ...input, pay: (await s.view(user)).quote?.quit?.pay ?? none };
    if (['up', 'down', 'stop', 'keep'].includes(op) && !('pay' in input)) input = { ...input, pay: (await s.view(user)).pay || none };
    if (op === 'keep' && !('do' in input)) input = { ...input, do: (await s.view(user)).next?.do ?? 'stop' };
    if (['up', 'down', 'stop', 'keep'].includes(op) && !('was' in input)) input = { ...input, was: (await s.view(user)).nextTag || '0'.repeat(16) };
    const res = await s.call(appPath, { version: 1, op, ...input }, user);
    assert.equal(res.status, 200, op);
    return res.data;
  };
  s.ticket = async (input = basic, user = A) => {
    const result = await s.app('ticket', input, user);
    assert.equal(result.ok, true, result.code);
    return new URL(result.link).hash.slice(1);
  };
  s.page = async (op, ticket, key) => {
    const res = await s.call(site + op, { version: 1, ticket, ...(key ? { key } : {}) });
    assert.equal(res.status, 200);
    return res.data;
  };
  s.card = async (ticket, user = A, key = randomUUID(), at = newest(s.env)) => {
    pg.cards.set(key, { user, ...at });
    return s.page('card', ticket, key);
  };
  s.join = async (input = basic, user = A) => s.card(await s.ticket(input, user), user);
  s.row = (user = A) => store.get('solioPlans', 'TEST:' + user);
  s.pay = user => store.all('solioPayments').filter(p => !user || p.user === user);
  s.at = async time => {
    s.time = time;
    await s.billing.tick();
  };
  s.run = ms => s.at(s.time + ms);
  s.due = (user = A) => s.at(s.row(user).period.until);
  s.view = async (user = A) => (await s.app('state', {}, user)).state;
  s.issues = why => s.billing.issues().filter(row => row.why === why);
  s.seats = () => store.get('solioPlanSeats', 'TEST')?.users.length ?? 0;
  s.one = id => store.get('solioPayments', id);
  s.bought = (user = A) => s.pay(user).filter(p => p.why === 'credits').at(-1);
  s.buy = (input = {}, user = A) => s.app('buy', { ask: randomUUID(), ...pack, ...input }, user);
  // 지갑을 결제 번호가 붙은 하루짜리 묶음으로 끝(240개)까지 채워, 돈을 낸 묶음도 더는 들어가지 못하게 한다
  s.fill = (user = A) => fillWallet(s.credits, store, user, 240,
    i => ({ id: 'fill-' + i, kind: 'bought', n: 1, until: s.time + 2 * day, pay: 'fill-' + i }));
  return s;
}

test('설정은 번호마다 한 벌로 읽고 덜 갖춘 벌, 짧은 값, 준비 전의 실제 판매는 닫는다', async t => {
  const s = setup(t);
  assert.equal(planMode({}), '');
  assert.equal(planMode({ SOLIO_PLAN_TEST_OPEN_3: open }), 'TEST');
  assert.equal(planMode({ ...env, SOLIO_PLAN_LIVE_OPEN_2: 'x' }), 'LIVE');
  assert.deepEqual([s.billing.enabled, s.billing.mode], [true, 'TEST']);
  const closed = async settings => {
    s.boot(settings);
    assert.equal(s.billing.enabled, false);
    assert.equal((await s.view()).sell, false);
  };
  for (const name of Object.keys(env)) {
    const { [name]: _, ...rest } = env;
    await closed(rest);
  }
  await closed({ ...env, SOLIO_PLAN_API_SECRET: 'short' });
  await closed({ ...env, SOLIO_PLAN_TEST_OPEN: open.replace('KRW', 'USD') });
  await closed({ ...env, SOLIO_PLAN_TEST_OPEN_2: 'test-0-0-KRW-' + terms });
  // 실제 판매의 여는 글이 있으면 덜 갖춰도 시험으로 내려가지 않고 닫힌다. 값 표의 준비 두 칸이 거짓인 판에서는 다 갖춰도 닫힌다.
  const live = { ...env, SOLIO_PLAN_LIVE_OPEN: ['live', B.won.basic, B.won.ultra, 'KRW', terms].join('-') };
  await closed(live);
  assert.equal(s.billing.mode, 'LIVE');
  await closed({ ...live, SOLIO_PLAN_LIVE_CHANNEL_KEY: 'fictional-live-channel-only' });
  assert.throws(() => createSolioBilling({ ...s.config, env, credits: createSolioCredits({ store: s.store, now: () => start }) }), TypeError);
  // 시험 계정 목록은 값이 있는 가장 큰 번호의 것만 본다.
  s.boot({ ...env, SOLIO_PLAN_TEST_ACCOUNTS_2: planMark(D) });
  assert.deepEqual([(await s.view()).sell, (await s.view(D)).sell], [false, true]);
  // 새 카드는 다 갖춘 벌 가운데 가장 큰 번호로 받고, 시크릿이 빠진 벌은 건너뛴다.
  s.boot({ ...withSet(env, 2, SET[1]), SOLIO_PLAN_STORE_ID_3: 'third-store-without-secret', SOLIO_PLAN_TEST_CHANNEL_KEY_3: 'third-channel-without-secret' });
  const page = await s.page('open', await s.ticket());
  assert.deepEqual(page.issue, { storeId: SET[1].store, channelKey: SET[1].channel, customerId: planMark(A), issueName: '솔리오 결제 카드' });
});

// 값 표는 얼려 있어 시험 안에서 준비 칸을 바꿀 수 없다. 지금의 요금제 코드를 임시 폴더에 그대로 옮기고,
// 값 표만 준비 칸을 바꾼 사본으로 불러온다(나머지 모듈은 원래 것을 그대로 다시 내보낸다)
async function billingWithReady(t, ready, selling = B.selling) {
  const dir = mkdtempSync(join(tmpdir(), 'solio-billing-ready-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const real = name => JSON.stringify(new URL('./' + name, import.meta.url).href);
  for (const name of ['request-security.mjs', 'entry-destinations.mjs', 'solio-plan-math.mjs', 'solio-portone.mjs']) {
    writeFileSync(join(dir, name), 'export * from ' + real(name) + ';\n');
  }
  writeFileSync(join(dir, 'solio-plans.mjs'), 'import { SOLIO_BILLING as B } from ' + real('solio-plans.mjs') + ';\nexport * from ' +
    real('solio-plans.mjs') + ';\nexport const SOLIO_BILLING = Object.freeze({ ...B, selling: ' + selling + ', ready: Object.freeze(' + JSON.stringify(ready) + ') });\n');
  writeFileSync(join(dir, 'solio-billing.mjs'), readFileSync(new URL('./solio-billing.mjs', import.meta.url), 'utf8'));
  return (await import(pathToFileURL(join(dir, 'solio-billing.mjs')).href)).createSolioBilling;
}

test('[1218d GF1] 실제 판매는 관리자 목록과 계정 지우기 준비가 모두 끝난 판에서만 열리고, 하나만 끝났으면 닫힌다', async t => {
  const s = setup(t);
  const live = { ...env, SOLIO_PLAN_LIVE_OPEN: ['live', B.won.basic, B.won.ultra, 'KRW', terms].join('-'), SOLIO_PLAN_LIVE_CHANNEL_KEY: 'fictional-live-channel-only' };
  const seen = [];
  for (const ready of [{ issues: true, closeAccount: false }, { issues: false, closeAccount: true }, { issues: true, closeAccount: true }]) {
    const make = await billingWithReady(t, ready);
    const billing = make({ ...s.config, env: live, credits: createSolioCredits({ store: s.store, now: () => s.time, mode: 'LIVE', salt: 'synthetic' }) });
    seen.push([billing.mode, billing.enabled]);
  }
  // 둘 다 끝난 판이 열리는 것을 함께 봐야, 닫힌 까닭이 준비 칸이 아니라 다른 설정 탓이 아님을 안다
  assert.deepEqual(seen, [['LIVE', false], ['LIVE', false], ['LIVE', true]]);
});

test('독자 특전은 구독이 없을 때 기본으로 보이고, 특전을 못 읽으면 무료로, 구독 줄이 깨지면 멈춘다', async t => {
  const s = setup(t);
  let perk = () => new Date(start + 30 * day).toISOString();
  s.boot(env, { perkUntil: (...args) => perk(...args) });
  assert.equal(s.billing.planOf(A), 'basic');
  assert.deepEqual((({ plan, from, readerUntil }) => ({ plan, from, readerUntil }))(await s.view()),
    { plan: 'basic', from: 'reader', readerUntil: '2027-03-02' });
  perk = () => { throw Error('고장'); };
  assert.equal(s.billing.planOf(A), 'free');
  assert.ok(s.logs.some(x => x.event === 'solio-reader-unavailable'));
  perk = () => null;
  assert.equal(s.billing.planOf(A), 'free');
  s.store.put('solioPlans', 'TEST:' + A, { mode: 'TEST', user: A, state: 'odd', drop: [] });
  assert.throws(() => s.billing.planOf(A));
});

test('1월 31일에 든 구독은 2월 28일, 3월 31일, 4월 30일 오전 열 시에 거두고 딸린 크레딧은 그 기간만 산다', async t => {
  const s = setup(t);
  assert.equal((await s.join()).state, 'done');
  let a = s.row();
  assert.deepEqual([a.state, a.plan, a.n, a.months, a.ultra], ['active', 'basic', 1, 1, 0]);
  assert.deepEqual([a.anchor, a.period.fromDay, a.period.untilDay, a.period.until], ['2027-01-31', '2027-01-31', '2027-02-28', atHour('2027-02-28', 10)]);
  // 그 결제의 딸린 크레딧 가운데 지금 쓸 수 있는 수와 그 기한
  const lot = pay => (({ left, until }) => [left, until])(s.credits.payInfo(A, pay));
  assert.deepEqual([lot(a.period.pay), s.credits.view(A).left], [[100, atHour('2027-02-28', 10)], 100]);
  const view = await s.view();
  assert.deepEqual([view.plan, view.until, view.card.last4, view.test], ['basic', '2027-02-28', '4321', true]);
  // 2월 28일, 3월 31일, 4월 30일 모두 오전 9시 59분에는 거두지 않고 10시에 거둔다(장부가 정한 시각이 아니라 날짜와 시각을 직접 준다).
  // 9시 59분에는 앞 기간 묶음이 아직 살아 있어 30개를 쓰고, 10시에 거두면 남은 70개는 없어지고 새 기간의 100개만 남는다.
  // 앞 몫이 남거나 새 몫이 빠지면 합이 170이나 70이 되어 드러난다
  for (const [n, due, next] of [[1, '2027-02-28', '2027-03-31'], [2, '2027-03-31', '2027-04-30'], [3, '2027-04-30', '2027-05-31']]) {
    const pay = s.row().period.pay;
    await s.at(atHour(due, 10) - minute);
    assert.deepEqual([s.pg.charges.length, s.row().n, lot(pay)], [n, n, [100, atHour(due, 10)]], due);
    assert.equal(s.credits.hold(A, { id: 'use-' + n, what: 'scene', n: 30 }).ok, true);
    assert.equal(s.credits.settle(A, { id: 'use-' + n, used: 30 }).ok, true);
    assert.deepEqual([lot(pay), s.credits.view(A).left], [[70, atHour(due, 10)], 70], due);
    await s.at(atHour(due, 10));
    a = s.row();
    assert.deepEqual([s.pg.charges.length, a.n, a.months, a.period.fromDay, a.period.untilDay], [n + 1, n + 1, n + 1, due, next], due);
    assert.deepEqual([lot(pay), lot(a.period.pay), s.credits.view(A).left], [[0, 0], [100, atHour(next, 10)], 100], due);
  }
  assert.deepEqual(s.pg.charges.map(c => c.won), [B.won.basic, B.won.basic, B.won.basic, B.won.basic]);
  assert.match(s.pay()[0].id, /^so-[a-f0-9]{32}-1-1$/);
  await s.join(ultra, D);
  assert.deepEqual([s.row(D).ultra, s.seats()], [1, 1]);
});

test('카드가 거절된 이용표는 다시 쓰지 못하고, 들기 거절은 새 카드만 지우고 옛 카드를 되돌린다', async t => {
  const s = setup(t);
  s.pg.replies.push('decline');
  const ticket = await s.ticket(), first = randomUUID();
  assert.equal((await s.card(ticket, A, first)).state, 'declined');
  assert.equal(s.row().card, null);
  const again = randomUUID();
  assert.equal((await s.card(ticket, A, again)).state, 'closed');
  assert.equal(s.pg.charges.length, 1);
  await s.run(minute);
  // 거절된 새 카드와 닫힌 표에 온 카드를 모두 포트원에서 지운다
  assert.deepEqual([[...s.pg.deleted].sort(), s.row().drop.length], [[first, again].sort(), 0]);
  const old = randomUUID();
  assert.equal((await s.card(await s.ticket(), A, old)).state, 'done');
  const kept = s.row().card.mark, back = (await s.view()).quote.quit.back;
  assert.equal(back, B.won.basic);
  assert.equal((await s.app('quit', { back })).ok, true);
  assert.deepEqual([s.row().state, s.row().card.mark], ['ended', kept]);
  s.pg.replies.push('decline');
  const fresh = randomUUID();
  assert.equal((await s.card(await s.ticket(), A, fresh)).state, 'declined');
  assert.equal(s.row().card.mark, kept);
  await s.run(minute);
  // 거절된 새 카드만 지우고, 되돌린 옛 카드는 포트원에 그대로 둔다
  assert.deepEqual([...s.pg.deleted].sort(), [first, again, fresh].sort());
  assert.deepEqual([s.pg.cards.has(old), s.pg.cards.has(fresh)], [true, false]);
});

test('다음 달이 거절되면 하루 한 번씩 세 번 더 거두고 마지막 거절 뒤에도 E까지 요금제를 두며 E에 끝내고 카드를 지운다', async t => {
  const s = setup(t);
  await s.join();
  s.pg.replies.push('decline', 'decline', 'decline', 'decline');
  await s.due();
  assert.deepEqual([s.row().state, s.row().late], ['late', { due: '2027-02-28', nextDay: '2027-03-01' }]);
  assert.deepEqual((await s.view()).late, { until: '2027-03-03', again: '2027-03-01', won: B.won.basic });
  assert.equal((await s.app('up', { won: B.won.ultra, terms })).code, 'LATE');
  for (const [date, next] of [['2027-03-01', '2027-03-02'], ['2027-03-02', '2027-03-03'], ['2027-03-03', '']]) {
    const before = s.pg.charges.length;
    await s.at(atHour(date, 10) - minute);
    assert.equal(s.pg.charges.length, before);
    await s.at(atHour(date, 10));
    assert.equal(s.row().late.nextDay, next);
  }
  assert.deepEqual(s.pay().map(p => p.id.split('-').slice(2).join('-')), ['1-1', '2-1', '2-2', '2-3', '2-4']);
  await s.at(atHour('2027-03-04', 0) - minute);
  assert.equal(s.billing.planOf(A), 'basic');
  assert.equal(s.pg.charges.length, 5);
  await s.at(atHour('2027-03-04', 0));
  assert.deepEqual([s.row().state, s.row().why, s.row().card, s.row().late], ['ended', 'unpaid', null, null]);
  assert.equal(s.billing.planOf(A), 'free');
  assert.equal(s.pg.deleted.length, 1);
});

test('밀린 달이 결제되면 원래 결제일부터 다음 기간을 잡고, 밀린 동안 끊으면 돌려줄 것 없이 바로 끝난다', async t => {
  const s = setup(t);
  await s.join();
  await s.join(basic, D);
  s.pg.replies.push('decline', 'decline');
  await s.due();
  assert.deepEqual([s.row().state, s.row(D).state], ['late', 'late']);
  assert.deepEqual((await s.view(D)).quote.quit, { pay: s.row(D).period.pay, back: 0, check: false, held: false });
  assert.equal((await s.app('quit', { back: 0 }, D)).ok, true);
  assert.deepEqual([s.row(D).state, s.row(D).why, !!s.row(D).card], ['ended', 'refund', true]);
  await s.at(atHour('2027-03-01', 10));
  const a = s.row();
  assert.deepEqual([a.state, a.late, a.n], ['active', null, 2]);
  assert.deepEqual([a.period.fromDay, a.period.untilDay, a.period.paidDay], ['2027-02-28', '2027-03-31', '2027-03-01']);
  assert.equal(s.credits.view(A).left, 100);
  assert.equal(s.pg.cancels.length, 0);
});

test('우리 설정 탓으로 거절되면 그 벌만 한 시간 멈추고 목록은 한 줄이며 다른 벌의 카드는 그대로 거둔다', async t => {
  const s = setup(t), E = users[2];
  await s.join();
  // E는 A와 같은 1번 벌에 충전 카드만 둔다(구독이 없어 결제일에 함께 거두지 않는다)
  assert.equal((await s.card(await s.ticket(top, E), E)).state, 'done');
  s.boot(withSet(env, 2, SET[1]));
  await s.join(basic, D);
  assert.deepEqual([s.row().card.set, s.row(D).card.set, s.row(E).card.set], [1, 2, 1]);
  s.pg.byStore.set(SET[0].store, ['ours', 'ours']);
  await s.due();
  assert.deepEqual([s.row().state, s.row().n, s.row().late], ['active', 1, null]);
  assert.equal(s.row(D).n, 2);
  assert.deepEqual(s.issues('CONFIG').map(x => x.set), [1], '어느 벌을 고칠지 번호를 보인다');
  // [1218d GF3] 멈춤은 계정이 아니라 벌 단위다. 같은 1번 벌의 다른 계정 E도 그 한 시간 동안은 충전을 보내지 않는다
  const sent = s.pg.charges.length;
  assert.equal((await s.buy({}, E)).code, 'LATER');
  assert.equal(s.pg.charges.length, sent);
  // 서버가 다시 떠도 멈춤이 풀리지 않는다
  s.boot(withSet(env, 2, SET[1]));
  await s.run(30 * minute);
  assert.equal(s.pay(A).length, 2);
  // 한 시간 뒤 다시 거둘 때 또 우리 설정 탓으로 거절돼도 그 벌의 열린 줄이 있으면 목록은 한 줄이다
  await s.at(atHour('2027-02-28', 11));
  assert.deepEqual([s.row().n, s.issues('CONFIG').length], [1, 1]);
  await s.at(atHour('2027-02-28', 12));
  assert.equal(s.row().n, 2);
  assert.ok(s.pay(A).at(-1).id.endsWith('-2-3'));
  assert.equal(s.issues('CONFIG').length, 1);
  // 멈춤이 풀린 뒤에는 E의 충전도 그대로 거둔다(앞의 LATER가 멈춤 때문이었음을 보인다)
  assert.equal((await s.buy({}, E)).ok, true);
});

test('시크릿만 바꾼 새 벌이 생기면 옛 카드도 같은 상점의 새 시크릿으로 거둔다', async t => {
  const s = setup(t);
  await s.join();
  const rotated = { ...SET[0], secret: 'rotated-synthetic-secret-only' };
  s.pg.allow(SET[0].store, rotated.secret);
  s.pg.revoked.add(SET[0].secret);
  s.boot(withSet(env, 2, rotated));
  const from = s.pg.used.length;
  await s.due();
  assert.equal(s.row().n, 2);
  assert.ok(s.pg.used.length > from);
  assert.ok(s.pg.used.slice(from).every(x => x === rotated.secret));
});

test('[1218d F1] 새 번호의 벌을 더한 뒤에도 앞 벌의 결제와 카드는 그 벌의 상점에서 조회하고 돌려주고 지운다', async t => {
  const s = setup(t), E = users[2];
  // 셋 모두 1번 벌로 든다. A는 밖에서 1,000원이 취소돼 끊으면 사람이 확인할 환불이 서고, D는 결제 답을 잃어 기다린다
  await s.join();
  await s.join(basic, E);
  const first = s.row().period.pay, quit = s.row(E).period.pay;
  s.pg.external(first, 1000);
  await s.run(minute);
  s.pg.replies.push('lost');
  assert.equal((await s.join(basic, D)).state, 'waiting');
  const asked = s.row(D).open.pay;
  // 2번 벌을 더한다. 앞의 결제와 카드는 모두 1번 벌의 상점에 있으니, 잘못 고른 벌로 부르면 가짜 포트원이 오류로 적는다
  s.boot(withSet(env, 2, SET[1]));
  // E가 끊으면 조회하고 환불을 보낸 뒤 다시 조회해 끝낸다
  assert.equal((await s.app('quit', { back: (await s.view(E)).quote.quit.back }, E)).ok, true);
  assert.equal(s.one(quit).refund.state, 'done');
  // A의 환불은 사람이 포트원에서 돌려준 뒤 「환불 끝」이 다시 조회해 닫는다
  assert.equal((await s.app('quit', { back: (await s.view()).quote.quit.back })).ok, true);
  assert.equal(s.one(first).refund.state, 'check');
  s.pg.external(first, s.one(first).refund.amount, '사람이 돌려줌');
  assert.deepEqual(await s.billing.refundDone(first, D, '포트원에서 돌려줌'), { ok: true });
  // D의 결제는 10분 뒤 포트원 기록에 나타났다. 사람이 기록 없음으로 닫으려 해도 조회하면 기록이 있어 닫지 않고, 다음 차례가 결제됨으로 맞춘다
  s.time += 11 * minute;
  s.pg.appear(asked);
  assert.deepEqual(await s.billing.closeMissing(asked, D, '기록 없음'), { ok: false, code: 'FOUND' });
  await s.run(minute);
  assert.equal(s.one(asked).state, 'paid');
  // 끊고 남겨 둔 E의 카드를 지우면 1번 벌의 상점에서 지운다
  const [key] = [...s.pg.cards].find(([, card]) => card.user === E);
  assert.equal((await s.app('forget', {}, E)).ok, true);
  await s.run(minute);
  assert.deepEqual(s.pg.errors, []);
  assert.deepEqual([s.pg.deleted.includes(key), s.pg.cards.has(key)], [true, false]);
});

test('적기만 하고 보내지 못한 결제는 관문이 닫힌 뒤 거절로 세지 않고 닫으며 새 카드를 지운다', async t => {
  const s = setup(t), ticket = await s.ticket(), original = s.store.put.bind(s.store);
  let hit = false;
  s.store.put = (kind, id, row) => {
    if (!hit && kind === 'solioPayments' && row.sentAt) {
      hit = true;
      throw Error();
    }
    return original(kind, id, row);
  };
  const key = randomUUID();
  s.pg.cards.set(key, { user: A, ...newest(env) });
  assert.equal((await s.call(site + 'card', { version: 1, ticket, key })).status, 503);
  s.store.put = original;
  assert.equal(s.pay()[0].state, 'asked');
  s.boot({ ...env, SOLIO_PLAN_TEST_ACCOUNTS: planMark(D) });
  await s.run(minute);
  const p = s.pay()[0];
  assert.deepEqual([p.state, p.code, p.sentAt], ['failed', 'CLOSED', null]);
  assert.deepEqual([s.row().open, s.row().card], [null, null]);
  assert.equal(s.pg.charges.length, 0);
  assert.deepEqual(s.pg.deleted, [key]);
  assert.equal((await s.page('look', ticket)).state, 'closed');
});

test('보내지 않기로 한 바로 뒤 같은 장부의 다른 서버가 보낸 결제는 실패로 닫지 않고 조회를 기다린다', async t => {
  const s = setup(t), ticket = await s.ticket(), original = s.store.put.bind(s.store);
  let hit = false;
  s.store.put = (kind, id, row) => {
    if (!hit && kind === 'solioPayments' && row.sentAt) {
      hit = true;
      throw Error();
    }
    return original(kind, id, row);
  };
  const key = randomUUID();
  s.pg.cards.set(key, { user: A, ...newest(env) });
  assert.equal((await s.call(site + 'card', { version: 1, ticket, key })).status, 503);
  s.store.put = original;
  const id = s.pay()[0].id, transaction = s.store.transaction.bind(s.store);
  // 이 서버가 관문이 닫힌 것을 보고 보내지 않기로 한 뒤, 닫는 거래가 시작되기 직전에 다른 서버가 그 결제를 보낸다
  let armed = false, other = false;
  s.store.transaction = fn => {
    if (armed && !other) {
      other = true;
      original('solioPayments', id, { ...s.one(id), sentAt: s.time, firstSentAt: s.time, rev: s.one(id).rev + 1 });
    }
    const out = transaction(fn);
    if (out === '' && !other && s.one(id).state === 'asked') armed = true;
    return out;
  };
  s.boot({ ...env, SOLIO_PLAN_TEST_ACCOUNTS: planMark(D) });
  await s.run(minute);
  s.store.transaction = transaction;
  assert.equal(other, true);
  assert.deepEqual([s.one(id).state, s.one(id).code], ['asked', ''], '다른 서버가 보낸 결제를 거둘 수 없음으로 닫지 않는다');
  assert.equal(s.row().open.pay, id);
});

test('설정 벌을 찾지 못한 결제는 보내지 않았으면 같은 거래에서 닫고 사람이 볼 목록에 올린다', async t => {
  const s = setup(t), ticket = await s.ticket(), original = s.store.put.bind(s.store);
  let hit = false;
  s.store.put = (kind, id, row) => {
    if (!hit && kind === 'solioPayments' && row.sentAt) {
      hit = true;
      throw Error();
    }
    return original(kind, id, row);
  };
  const key = randomUUID();
  s.pg.cards.set(key, { user: A, ...newest(env) });
  assert.equal((await s.call(site + 'card', { version: 1, ticket, key })).status, 503);
  s.store.put = original;
  const id = s.pay()[0].id;
  assert.deepEqual([s.one(id).state, !s.one(id).sentAt], ['asked', true]);
  // 그 결제가 쓴 벌의 채널 열쇠가 바뀌어 벌을 찾지 못한다
  s.boot({ ...env, SOLIO_PLAN_TEST_CHANNEL_KEY: SET[1].channel });
  // [1218d GF4] 닫기와 목록 올리기는 한 거래다. 목록을 적다 멈추면 결제도 닫히지 않은 채 남고, 결제를 닫다 멈추면 목록도 남지 않는다.
  // 둘 중 하나만 남는 차례가 없어야 다음 차례가 둘을 함께 마저 한다
  const listed = () => s.issues('CHANNEL').filter(x => x.pay === id).length;
  for (const fault of [kind => kind === 'solioMoneyIssues', (kind, row) => kind === 'solioPayments' && row.state === 'failed']) {
    let broke = false;
    s.store.put = (kind, key, row) => {
      if (!broke && fault(kind, row)) {
        broke = true;
        throw Error();
      }
      return original(kind, key, row);
    };
    await s.run(minute);
    s.store.put = original;
    assert.equal(broke, true);
    assert.deepEqual([s.one(id).state, s.row().open?.pay, listed()], ['asked', id, 0]);
  }
  await s.run(minute);
  assert.deepEqual([s.one(id).state, s.row().open, s.pg.charges.length], ['failed', null, 0]);
  assert.equal(listed(), 1);
});

test('다른 판매 설정의 바깥 취소 줄은 목록에 보이되 그 설정으로 돌아가 처리한다', async t => {
  const s = setup(t);
  await s.join();
  await s.buy();
  const { id } = s.bought();
  s.pg.external(id, 3000);
  await s.run(day);
  const out = s.issues('OUTSIDE').find(x => x.pay === id);
  // 실제 판매 설정으로 다시 띄워도 시험 설정의 줄은 목록에 남고, 처리함으로 닫히지 않는다
  s.boot({ ...env, SOLIO_PLAN_LIVE_OPEN: 'x' });
  assert.equal(s.billing.mode, 'LIVE');
  assert.ok(s.billing.issues().some(x => x.id === out.id && x.mode === 'TEST' && x.seen === 3000 && x.round === 0));
  assert.deepEqual(s.billing.settleIssue(out.id, D, '다른 설정에서 닫기'), { ok: false, code: 'MODE' });
  assert.deepEqual(s.billing.unfreezePay(id, 0, 3000, 0, D, '다른 설정에서 풀기'), { ok: false, code: 'NONE' });
  s.boot();
  assert.deepEqual(s.billing.settleIssue(out.id, D, '봤음'), { ok: false, code: 'USE_UNFREEZE' });
  assert.ok(s.issues('OUTSIDE').some(x => x.id === out.id));
  // [1218d F3] 원래 설정으로 돌아오면 목록이 보인 값 그대로 풀어 처리하고, 그 바깥 취소 줄이 닫히며 크레딧을 다시 쓸 수 있다
  assert.deepEqual(s.billing.unfreezePay(id, 0, out.seen, out.round, D, '원래 설정에서 풀기'), { ok: true, n: 100, less: 0 });
  assert.equal(s.issues('OUTSIDE').some(x => x.id === out.id), false);
  assert.equal(s.credits.payInfo(A, id).left, 100);
});

test('카드를 조회하는 사이 하루가 지나 이용표가 지워져도 거두지 않고 그 카드를 지운다', async t => {
  const s = setup(t), ticket = await s.ticket(), key = randomUUID();
  s.time += day - minute;
  let release;
  s.pg.cardGate = new Promise(resolve => { release = resolve; });
  s.pg.cards.set(key, { user: A, ...newest(env) });
  const pending = s.page('card', ticket, key);
  await new Promise(resolve => setImmediate(resolve));
  // 조회를 기다리는 사이 하루가 지나고, 새 이용표를 만들며 앞 표를 지운다
  s.time += 2 * minute;
  await s.ticket();
  assert.equal(s.store.all('solioPlanTickets').length, 1);
  s.pg.cardGate = null;
  release();
  assert.equal((await pending).state, 'expired');
  assert.deepEqual([s.pg.charges.length, s.row().card, s.row().open], [0, null, null]);
  await s.run(minute);
  assert.deepEqual(s.pg.deleted, [key]);
});

test('들기 이용표는 연 날의 한국 자정을 넘기지 않고, 충전 이용표는 15분 그대로다', async t => {
  const s = setup(t);
  // 한국 시각 23시 50분에 연 들기 표는 자정까지 10분만 열려 있다. 동의한 화면의 다음 결제일이 자정을 넘겨 바뀌지 않게 한다
  s.time = atHour('2027-02-01', 23) + 50 * minute;
  const join = await s.ticket();
  assert.equal((await s.page('open', join)).leftMs, 10 * minute);
  // 다른 계정의 충전 표는 자정과 상관없이 15분이다(새 표는 같은 계정의 앞 표를 닫으니 다른 계정으로 본다)
  const topUp = await s.ticket(top, D);
  assert.equal((await s.page('open', topUp)).leftMs, B.ticketMs);
  s.time = atHour('2027-02-02', 0) + minute;
  const key = randomUUID();
  assert.equal((await s.card(join, A, key)).state, 'expired');
  assert.deepEqual([s.pg.charges.length, s.row().state], [0, 'none']);
  // [1218d GF5] 자정을 넘긴 0시 1분에도 충전 표는 15분 안이라 카드를 받아 거둔다(자정 마감은 들기 표에만 있다)
  assert.equal((await s.card(topUp, D)).state, 'done');
  assert.deepEqual([s.pg.charges.length, s.credits.view(D).left], [1, 100]);
  await s.run(minute);
  assert.ok(s.pg.deleted.includes(key));
  // 자정이 지난 뒤 새로 연 들기 표는 15분이고, 그날 결제한 날로 기간을 센다
  const fresh = await s.ticket();
  assert.equal((await s.page('open', fresh)).leftMs, B.ticketMs);
  assert.equal((await s.card(fresh)).state, 'done');
  assert.deepEqual([s.row().anchor, s.row().period.untilDay], ['2027-02-02', '2027-03-02']);
});

test('올리기 예약의 결제일에 울트라 자리가 없으면 예약을 지우고 기본 값으로 거두며 그 알림은 다음 기간까지 남긴다', async t => {
  const s = setup(t);
  await s.join();
  assert.equal((await s.app('up', { won: B.won.ultra, terms })).ok, true);
  assert.equal(s.row().next.plan, 'ultra');
  for (const user of users.slice(2, 2 + B.ultraSeats)) assert.equal((await s.join(ultra, user)).state, 'done');
  assert.equal(s.seats(), B.ultraSeats);
  assert.equal((await s.app('ticket', ultra, users[12])).code, 'FULL');
  await s.join(basic, D);
  assert.equal((await s.app('up', { won: B.won.ultra, terms }, D)).code, 'FULL');
  await s.due();
  const a = s.row();
  assert.deepEqual([a.plan, a.price, a.next, a.n], ['basic', B.won.basic, null, 2]);
  assert.equal(s.pay(A).at(-1).amount, B.won.basic);
  assert.deepEqual((await s.view()).notice, { kind: 'seat', at: '2027-02-28' });
  await s.due();
  assert.equal((await s.view()).notice, null);
  // 그달의 첫 시도가 거절돼 다음 날 다시 거뒀어도 알림은 다음 기간까지 남는다
  const mark = s.row(D).period.untilDay;
  s.store.put('solioPlans', 'TEST:' + D, { ...s.row(D), next: { plan: 'ultra', price: B.won.ultra, terms, at: s.time } });
  s.pg.byStore.set(SET[0].store, []);
  s.pg.only = id => id.startsWith('so-' + s.row(D).sub) ? 'decline' : '';
  await s.due(D);
  assert.deepEqual([s.row(D).state, s.row(D).notice.kind], ['late', 'seat']);
  s.pg.only = null;
  await s.run(day);
  assert.deepEqual([s.row(D).state, s.row(D).plan, (await s.view(D)).notice], ['active', 'basic', { kind: 'seat', at: mark }]);
  await s.due(D);
  assert.equal((await s.view(D)).notice, null);
});

test('충전은 같은 요청 번호를 몇 번 눌러도 한 번만 거두고 카드가 없으면 이용표로 받는다', async t => {
  const s = setup(t);
  await s.join();
  const buy = { ask: randomUUID(), ...pack };
  const both = await Promise.all([s.app('buy', buy), s.app('buy', buy)]);
  assert.ok(both.some(x => x.ok));
  assert.ok(both.every(x => x.ok || x.code === 'WAITING'));
  assert.equal(s.pg.charges.filter(c => c.id.startsWith('sc-')).length, 1);
  assert.equal(s.credits.view(A).left, 200);
  assert.equal((await s.app('buy', buy)).ok, true);
  assert.equal(s.pg.charges.length, 2);
  assert.equal((await s.app('buy', { ...buy, pack: 300, won: 30000 })).code, 'CHANGED');
  assert.equal((await s.app('buy', { ask: randomUUID(), pack: 100, won: 9000, terms })).code, 'CHANGED');
  // 같은 요청 번호를 다시 보내거나 값을 바꿔 보내도 지갑은 200개 그대로이고, 그 결제의 충전 묶음은 100개짜리 하나다
  const charged = s.credits.payInfo(A, s.bought().id);
  assert.deepEqual([s.credits.view(A).left, charged.lots, charged.left], [200, 1, 100]);
  assert.equal((await s.app('buy', { ask: randomUUID(), ...pack }, D)).code, 'CARD');
  assert.equal((await s.card(await s.ticket(top, D), D)).state, 'done');
  assert.deepEqual([s.credits.view(D).left, s.row(D).card.last4, s.row(D).state], [100, '4321', 'none']);
  assert.equal((await s.app('ticket', top, D)).code, 'USED');
  const bought = (await s.view(D)).credits.bought;
  assert.deepEqual(bought.map(x => [x.n, x.left, x.back, x.until]), [[100, 100, 10000, '2028-01-31']]);
});

test('가장 먼저 없어지는 충전 크레딧은 같은 날 것을 한데 세고, 딸린 크레딧과 얼린 충전은 넣지 않으며 돌아온 몫은 새 날짜로 보인다', async t => {
  const s = setup(t);
  await s.join();
  assert.equal((await s.view()).credits.soonBought, null);
  await s.buy();
  await s.buy();
  const first = s.bought().id;
  await s.run(day);
  await s.buy();
  let credits = (await s.view()).credits;
  // 딸린 크레딧이 먼저 없어져도 이 칸은 충전한 것만 본다
  assert.deepEqual([credits.soon, credits.soonBought], [{ n: 100, until: '2027-02-28' }, { n: 200, until: '2028-01-31' }]);
  s.pg.external(first, 1000);
  assert.equal((await s.app('refund', { pay: first, won: 10000 })).code, 'FROZEN');
  assert.deepEqual((await s.view()).credits.soonBought, { n: 100, until: '2028-01-31' });
  // 날짜가 지난 뒤 돌아온 몫은 결제한 날이 아니라 새로 받은 서른 날까지 쓴다
  const pay = s.bought().id;
  s.time = s.one(pay).paidAt + 365 * day - minute;
  s.credits.hold(A, { id: 'scene-late', what: 'scene', n: 30, only: 'bought' });
  s.time += 2 * minute;
  s.credits.settle(A, { id: 'scene-late', used: 0 });
  credits = (await s.view()).credits;
  const row = credits.bought.find(x => x.pay === pay);
  assert.deepEqual([row.left, row.until, credits.soonBought], [30, '2028-03-02', { n: 30, until: '2028-03-02' }]);
});

test('충전 환불은 결제마다 남은 것을 한 번 돌려주고, 바깥 취소가 보이면 얼린 뒤 사람이 뺄 수를 적어 풀고 확인해 돌려준다', async t => {
  const s = setup(t);
  await s.join();
  await s.app('buy', { ask: randomUUID(), ...pack });
  const pay = s.pay().find(p => p.why === 'credits').id;
  assert.equal(s.credits.hold(A, { id: 'scene-1', what: 'scene', n: 30, only: 'bought' }).ok, true);
  assert.equal((await s.app('refund', { pay, won: 7000 })).code, 'HELD');
  s.credits.settle(A, { id: 'scene-1', used: 30 });
  assert.equal((await s.app('refund', { pay, won: 10000 })).code, 'CHANGED');
  assert.equal((await s.app('refund', { pay, won: 7000 })).ok, true);
  assert.deepEqual(s.pg.cancels.map(c => [c.amount, c.currentCancellableAmount]), [[7000, 10000]]);
  assert.equal(s.pay().find(p => p.id === pay).refund.state, 'done');
  assert.equal(s.credits.payInfo(A, pay).left, 0);
  assert.equal((await s.app('refund', { pay, won: 0 })).code, 'NONE');
  await s.app('buy', { ask: randomUUID(), ...pack });
  const second = s.pay().filter(p => p.why === 'credits').at(-1).id;
  s.pg.external(second, 3000);
  assert.equal((await s.app('refund', { pay: second, won: 7000 })).code, 'FROZEN');
  assert.equal(s.issues('OUTSIDE').length, 1);
  assert.equal(s.credits.view(A).frozen, 100);
  // 목록은 풀기에 보낼 값(지금 바깥 취소 합과 풀기 차례)을 함께 싣는다
  assert.deepEqual(s.issues('OUTSIDE').map(x => [x.pay, x.won, x.seen, x.round]), [[second, 3000, 3000, 0]]);
  // 사람이 본 바깥 취소 합이나 풀기 차례가 장부와 다르면(그사이 늘었거나 이미 풀었으면) 풀지 않는다.
  assert.deepEqual(s.billing.unfreezePay(second, 30, 1000, 0, D, '옛 화면'), { ok: false, code: 'CHANGED' });
  assert.deepEqual(s.billing.unfreezePay(second, 30, 3000, 1, D, '없는 차례'), { ok: false, code: 'CHANGED' });
  assert.throws(() => s.billing.unfreezePay(second, 30, 3000, -1, D, '틀린 차례'), RangeError);
  assert.deepEqual(s.billing.unfreezePay(second, 101, 3000, 0, D, '확인'), { ok: false, code: 'SHORT', short: 1 });
  assert.deepEqual(s.billing.unfreezePay(second, 30, 3000, 0, D, '바깥에서 30개 몫을 돌려줌'), { ok: true, n: 70, less: 30 });
  // 답을 잃고 같은 요청이 다시 오면 다시 빼지 않고 앞 결과를 돌려준다
  assert.deepEqual(s.billing.unfreezePay(second, 30, 3000, 0, D, '바깥에서 30개 몫을 돌려줌'), { ok: true, n: 70, less: 30, again: true });
  assert.deepEqual(s.billing.unfreezePay(second, 0, 3000, 1, D, '두 번'), { ok: false, code: 'NOT_FROZEN' });
  assert.equal(s.credits.view(A).left, 170);
  // 풀자마자 바깥 취소 줄이 닫힌다. 같은 취소 3,000원과 남은 70개를 그대로 둔 채 하루가 지나도 다시 얼리거나 줄을 새로 세우지 않는다
  assert.equal(s.issues('OUTSIDE').length, 0);
  await s.run(day);
  assert.deepEqual([s.issues('OUTSIDE').length, s.credits.view(A).frozen, s.credits.payInfo(A, second).left, s.one(second).outside], [0, 0, 70, 3000]);
  assert.equal((await s.app('refund', { pay: second, won: 7000 })).ok, true);
  assert.equal(s.pg.cancels.length, 1);
  assert.equal(s.pay().find(p => p.id === second).refund.state, 'check');
  assert.equal(s.issues('CHECK').length, 1);
  // 환불 확인 줄은 결제사 기록을 보는 「환불 끝」으로만 닫는다
  assert.deepEqual(s.billing.settleIssue(s.issues('CHECK')[0].id, D, '닫기'), { ok: false, code: 'USE_REFUNDED' });
  assert.equal((await s.view()).checking, 7000);
  assert.deepEqual(await s.billing.refundDone(second, D, '아직 돌려주지 않음'), { ok: false, code: 'NOT_REFUNDED' }, '앞서 있던 바깥 취소를 이번 환불로 치지 않는다');
  // [1218d GF6] 결제 금액(10,000원) 안에서도 조회된 바깥 취소(3,000원)가 장부에 적힌 것(5,000원)보다 적으면 끝내지 않고 어긋남으로 올린다.
  // 장부 값이 결제 금액을 넘는지만 보면 여기서 「돌려주지 않음」으로 답해 드러난다
  const kept = s.one(second);
  s.store.put('solioPayments', second, { ...kept, outside: 5000 });
  assert.deepEqual(await s.billing.refundDone(second, D, '확인하고 돌려줌'), { ok: false, code: 'CHANGED' });
  assert.equal(s.issues('MISMATCH').length, 1);
  s.store.put('solioPayments', second, { ...s.one(second), outside: kept.outside });
  s.pg.external(second, 7000, '사람이 포트원에서 돌려줌');
  // 조회된 바깥 취소가 장부에 적힌 것보다 적으면 끝내지 않고 어긋남으로 올린다. 사람이 닫은 뒤 다시 보이면 새 줄로 선다
  const saw = s.one(second);
  s.store.put('solioPayments', second, { ...saw, outside: 12000 });
  assert.deepEqual(await s.billing.refundDone(second, D, '확인하고 돌려줌'), { ok: false, code: 'CHANGED' });
  const odd = s.issues('MISMATCH').map(row => row.id);
  assert.equal(odd.length, 1);
  assert.deepEqual(s.billing.settleIssue(odd[0], D, '봤음'), { ok: true });
  assert.deepEqual(s.issues('MISMATCH'), [], '사람이 닫은 줄은 바로 닫힌다');
  assert.deepEqual(await s.billing.refundDone(second, D, '확인하고 돌려줌'), { ok: false, code: 'CHANGED' });
  assert.equal(s.issues('MISMATCH').length, 1);
  assert.notEqual(s.issues('MISMATCH')[0].id, odd[0]);
  s.store.put('solioPayments', second, { ...s.one(second), outside: saw.outside });
  assert.deepEqual(await s.billing.refundDone(second, D, '확인하고 돌려줌'), { ok: true });
  assert.equal(s.issues('CHECK').length, 0, '환불 끝이 그 환불의 확인 줄을 닫는다');
  assert.deepEqual([s.pay().find(p => p.id === second).outside, (await s.view()).checking], [10000, 0]);
  await s.run(day);
  assert.equal(s.credits.view(A).frozen, 0);
  // 사람이 풀면 그 바깥 취소 줄도 닫힌다. 다음 날 맞춰 보기도 같은 취소로 새 줄을 세우지 않는다
  assert.equal(s.issues('OUTSIDE').length, 0);
});

test('환불을 보내다 끊기면 같은 열쇠로만 다시 보내고, 세 번 거절되면 크레딧을 되살리지 않고 사람에게 넘긴다', async t => {
  const s = setup(t);
  await s.join();
  s.pg.refunds.push('lost');
  assert.equal((await s.app('quit', { back: (await s.view()).quote.quit.back })).ok, true);
  const id = s.pay(A)[0].id, refund = pay => s.pay().find(p => p.id === pay).refund;
  assert.equal(refund(id).state, 'asked');
  await s.run(9 * minute);
  assert.equal(s.pg.cancels.length, 1);
  await s.run(minute);
  assert.equal(s.pg.cancels.length, 2);
  assert.equal(s.pg.cancels[0].key, s.pg.cancels[1].key);
  assert.equal(JSON.parse(s.pg.cancels[0].key), refund(id).id + '-1');
  assert.equal(refund(id).state, 'done');
  await s.join(basic, D);
  s.pg.refunds.push('decline', 'decline', 'decline');
  assert.equal((await s.app('quit', { back: (await s.view(D)).quote.quit.back }, D)).ok, true);
  const other = s.pay(D)[0].id;
  assert.deepEqual([refund(other).state, refund(other).tries], ['made', 1]);
  await s.run(hour);
  assert.equal(s.pg.cancels.length, 3);
  await s.run(day);
  assert.deepEqual([refund(other).state, refund(other).tries], ['made', 2]);
  await s.run(day);
  assert.deepEqual([refund(other).state, refund(other).tries], ['stuck', 3]);
  // 같은 환불 번호에 시도 번호 1, 2, 3을 붙여 보내고, 사유 글에도 같은 표시를 싣는다
  const tries = s.pg.cancels.filter(c => c.id === other);
  assert.deepEqual(tries.map(c => JSON.parse(c.key)), [1, 2, 3].map(n => refund(other).id + '-' + n));
  assert.ok(tries.every(c => String(c.reason).split(/\s+/).includes(JSON.parse(c.key))));
  assert.equal(s.issues('REFUND').length, 1);
  assert.equal(s.credits.view(D).left, 0);
  assert.equal(s.pg.cancels.length, 5);
  s.pg.external(other, refund(other).amount - 1);
  assert.deepEqual(await s.billing.refundDone(other, A, '확인'), { ok: false, code: 'NOT_REFUNDED' });
  assert.equal(refund(other).state, 'stuck');
  s.pg.external(other, 1);
  assert.deepEqual(await s.billing.refundDone(other, A, '확인'), { ok: true });
  assert.equal(s.issues('REFUND').length, 0, '환불 끝이 멈춘 환불의 줄을 닫는다');
});

test('지금 끊고 돌려받기는 쓴 만큼 빼고 그날의 금액만 돌려주며, 잡힌 크레딧이 있거나 값이 바뀌면 받지 않는다', async t => {
  const s = setup(t);
  await s.join();
  await s.at(atHour('2027-02-10', 12));
  assert.equal(s.credits.hold(A, { id: 'scene-1', what: 'scene', n: 10 }).ok, true);
  assert.equal((await s.view()).quote.quit.held, true);
  assert.equal((await s.app('quit', { back: 0 })).code, 'HELD');
  s.credits.settle(A, { id: 'scene-1', used: 10 });
  // 1월 31일부터 28일짜리 기간을 2월 10일에 끊으면 남은 날은 2월 11일부터 27일까지 17일이다.
  // 내림(19,900 × 17 ÷ 28) = 12,082원에서 쓴 딸린 크레딧 10개(1,000원)를 빼면 11,082원이다.
  const expect = 11082;
  assert.equal(B.won.basic, 19900);
  assert.deepEqual((await s.view()).quote.quit, { pay: s.row().period.pay, back: expect, check: false, held: false });
  assert.equal((await s.app('quit', { back: expect + 1 })).code, 'CHANGED');
  assert.equal((await s.app('quit', { back: expect })).ok, true);
  assert.deepEqual(s.pg.cancels.map(c => c.amount), [expect]);
  assert.deepEqual([s.row().state, s.row().why, !!s.row().card], ['ended', 'refund', true]);
  assert.deepEqual([s.credits.view(A).left, s.billing.planOf(A)], [0, 'free']);
  assert.equal((await s.app('forget')).ok, true);
  assert.equal((await s.app('forget')).code, 'NONE');
  await s.run(minute);
  assert.equal(s.pg.deleted.length, 1);
});

test('구독 결제의 바깥 일부 취소는 목록에 올리고 돌려받을 금액에서 빼며, 전부 취소되면 구독을 끝낸다', async t => {
  const s = setup(t);
  await s.join();
  const id = s.row().period.pay;
  s.pg.external(id, 5000);
  await s.run(day);
  assert.deepEqual([s.pay().find(p => p.id === id).outside, s.issues('OUTSIDE').length, s.row().state], [5000, 1, 'active']);
  const raw = refundOf({ price: B.won.basic, fromDay: '2027-01-31', untilDay: '2027-02-28', paidDay: '2027-01-31', today: '2027-02-01' }).won;
  assert.deepEqual((await s.view()).quote.quit, { pay: id, back: Math.max(0, Math.min(raw - 5000, B.won.basic - 5000)), check: true, held: false });
  // 2월 10일에는 이레가 지나 일할로 셈한다. 내림(19,900 × 17 ÷ 28) = 12,082원에서 바깥 취소 5,000원을 뺀 7,082원이다(결제 잔액 상한만 씌우면 12,082원)
  await s.at(atHour('2027-02-10', 12));
  assert.deepEqual((await s.view()).quote.quit, { pay: id, back: 7082, check: true, held: false });
  s.pg.external(id, B.won.basic - 5000);
  await s.run(day);
  assert.deepEqual([s.row().state, s.row().why], ['ended', 'outside']);
  assert.equal(s.credits.view(A).left, 0);
  assert.equal(s.issues('OUTSIDE').length, 2);
});

test('409와 보내다 끊긴 결제는 1분마다 조회하고 10분 뒤 같은 번호와 열쇠로 다시 보낸다', async t => {
  for (const reply of ['busy', 'lost']) {
    const s = setup(t);
    s.pg.replies.push(reply);
    const ticket = await s.ticket();
    assert.equal((await s.card(ticket)).state, 'waiting');
    s.boot();
    // 이 결제에 닿은 보내기와 조회의 차례. 처음 보낸 바로 뒤에 한 번 조회하고, 그 뒤 9분 동안은 1분마다 조회만 한다
    const pay = s.pay()[0].id, calls = () => s.pg.trail.filter(([, id]) => id === pay).map(([how]) => how);
    assert.deepEqual(calls(), ['POST', 'GET'], reply);
    for (let i = 1; i <= 9; i++) {
      await s.run(minute);
      assert.deepEqual(calls(), ['POST', ...Array(i + 1).fill('GET')], reply);
    }
    assert.equal(s.pg.charges.length, 1);
    await s.run(minute);
    // 10분째에는 먼저 조회해 기록이 없음을 본 다음에야 같은 번호로 다시 보내고, 다시 보낸 바로 뒤에도 조회한다
    // (그 뒤에 붙는 조회는 결제된 줄을 하루 한 번 맞춰 보는 조회라 빼고 본다)
    assert.deepEqual(calls().slice(0, 14), ['POST', ...Array(11).fill('GET'), 'POST', 'GET'], reply);
    assert.deepEqual(s.pg.charges, [s.pg.charges[0], s.pg.charges[0]]);
    assert.equal((await s.page('look', ticket)).state, 'done');
    assert.deepEqual([s.pay().length, s.credits.view(A).left], [1, 100]);
  }
});

test('줄을 만든 뒤 늦게 처음 보낸 결제도 처음 보낸 때부터 10분 동안 1분마다 보고 그때 같은 열쇠로 다시 보낸다', async t => {
  const s = setup(t), ticket = await s.ticket(), original = s.store.put.bind(s.store);
  let hit = false;
  s.store.put = (kind, id, row) => {
    if (!hit && kind === 'solioPayments' && row.sentAt) {
      hit = true;
      throw Error();
    }
    return original(kind, id, row);
  };
  const key = randomUUID();
  s.pg.cards.set(key, { user: A, ...newest(env) });
  assert.equal((await s.call(site + 'card', { version: 1, ticket, key })).status, 503);
  s.boot();
  s.pg.replies.push('lost');
  const pay = s.pay()[0].id, calls = () => s.pg.trail.filter(([, id]) => id === pay).map(([how]) => how);
  assert.deepEqual(calls(), []);
  await s.run(8 * minute);
  // 처음 보낸 바로 뒤에 한 번 조회하고, 처음 보낸 때부터 9분 동안은 1분마다 조회만 한다
  assert.deepEqual(calls(), ['POST', 'GET']);
  for (let i = 1; i <= 9; i++) {
    await s.run(minute);
    assert.deepEqual(calls(), ['POST', ...Array(i + 1).fill('GET')]);
  }
  assert.equal(s.pg.charges.length, 1);
  await s.run(minute);
  // 10분째에는 먼저 조회해 기록이 없음을 본 다음에야 같은 열쇠로 다시 보낸다(그 뒤의 하루 한 번 맞춰 보기 조회는 빼고 본다)
  assert.deepEqual(calls().slice(0, 14), ['POST', ...Array(11).fill('GET'), 'POST', 'GET']);
  assert.deepEqual(s.pg.charges.map(c => c.key), [s.pg.charges[0].key, s.pg.charges[0].key]);
});

test('결제 뒤 조회에 보이지 않던 결제가 나타나면 다시 보내지 않고 한 번만 반영한다', async t => {
  const s = setup(t);
  s.pg.replies.push('paidLost');
  s.pg.absent = true;
  const ticket = await s.ticket();
  assert.equal((await s.card(ticket)).state, 'waiting');
  s.pg.absent = false;
  await s.run(minute);
  // 나타난 직후와 처음 보낸 때로부터 10분이 지난 뒤 모두: 결제 줄 하나, 기다리는 결제 없음, 첫 기간 한 번, 크레딧 100개, 보내기 한 번
  const once = () => [s.pay().length, s.pay()[0].state, s.row().open, s.row().n, s.row().months, s.credits.view(A).left, s.pg.charges.length];
  assert.deepEqual(once(), [1, 'paid', null, 1, 1, 100, 1]);
  assert.equal((await s.page('look', ticket)).state, 'done');
  await s.run(10 * minute);
  assert.deepEqual(once(), [1, 'paid', null, 1, 1, 100, 1]);
});

test('적은 뒤, 보낸 뒤, 반영 직전에 서버가 멈춰도 한 번만 거두고 한 번만 반영한다', async t => {
  for (const fail of ['before', 'after', 'grant']) {
    const s = setup(t), ticket = await s.ticket(), original = s.store.put.bind(s.store);
    let hit = false;
    s.store.put = (kind, id, row) => {
      if (!hit && ((kind === 'solioPayments' && (fail === 'before' && row.sentAt || fail === 'after' && row.reply)) ||
          (fail === 'grant' && kind === 'solioPlans' && row.state === 'active'))) {
        hit = true;
        throw Error();
      }
      return original(kind, id, row);
    };
    const key = randomUUID();
    s.pg.cards.set(key, { user: A, ...newest(env) });
    assert.equal((await s.call(site + 'card', { version: 1, ticket, key })).status, 503);
    assert.ok(hit);
    assert.equal(s.row().open.pay, s.pay()[0].id);
    assert.equal(s.credits.view(A).left, 0);
    s.boot();
    await s.run(10 * minute);
    assert.equal(s.row().open, null);
    assert.equal(s.pg.charges.length, 1);
    assert.equal(s.credits.view(A).left, 100);
    // 결제 줄은 하나이고 결제됨이며, 구독은 그 결제로 첫 기간을 한 번만 연다
    const [p] = s.pay(), a = s.row();
    assert.deepEqual([s.pay().length, p.state, a.state, a.n, a.months, a.period.pay], [1, 'paid', 'active', 1, 1, p.id], fail);
  }
});

test('금액, 상점, 채널, 빌링키가 다른 결제와 하루 넘게 모르는 결과는 실패로 닫지 않고 사람에게 알린다', async t => {
  // 총액과 실제 결제액을 함께 바꾼 답은 답 안의 금액은 맞고 장부 금액만 다르다
  for (const edit of [p => p.amount.total++, p => { p.amount.total++; p.amount.paid++; }, p => p.storeId = 'other', p => p.channel.type = 'LIVE',
    p => p.channel.key = 'wrong', p => p.billingKey = 'other_key']) {
    const s = setup(t);
    s.pg.edit = edit;
    assert.equal((await s.join(ultra)).state, 'waiting');
    assert.equal(s.issues('MISMATCH').length, 1);
    await s.run(day + minute);
    assert.equal(s.issues('UNKNOWN').length, 1);
    assert.deepEqual([s.row().state, s.pay()[0].state, s.seats()], ['none', 'asked', 1]);
    s.pg.edit = null;
    await s.run(hour);
    assert.equal(s.row().plan, 'ultra');
  }
  // 카드를 받은 뒤 포트원에서 그 채널이 실제 판매 채널로 바뀌면 다음 달 결제 기록에도 실제 채널로 실린다.
  // 카드 조회를 다시 하지 않는 갱신 결제라도 결제 조회의 대조가 이를 잡아, 거둔 것으로 치지 않고 사람에게 알린다
  const s = setup(t), key = randomUUID();
  assert.equal((await s.card(await s.ticket(), A, key)).state, 'done');
  s.pg.cards.get(key).type = 'LIVE';
  await s.due();
  const late = s.pay().find(p => p.n === 2);
  assert.deepEqual([s.pay().length, late.state, late.odd, s.issues('MISMATCH').map(x => x.pay), s.row().state, s.row().n],
    [2, 'asked', true, [late.id], 'active', 1]);
});

test('계정을 지우면 표시만 하고, 맞춰 보기가 구독을 돌려받기처럼 끝내고 남은 충전은 얼려 사람에게 넘긴다', async t => {
  const s = setup(t);
  await s.join();
  await s.app('buy', { ask: randomUUID(), ...pack });
  const ticket = await s.ticket({ for: 'card' });
  const expect = (await s.view()).quote.quit.back;
  assert.deepEqual(s.billing.closeAccount(A.toUpperCase()), { ok: true });
  assert.ok(s.row().closing);
  assert.equal((await s.app('buy', { ask: randomUUID(), ...pack })).code, 'CLOSED');
  assert.equal((await s.app('stop')).code, 'CLOSED');
  assert.equal((await s.page('open', ticket)).state, 'closed');
  await s.run(minute);
  const a = s.row();
  assert.deepEqual([a.state, a.why, a.closing, a.card], ['ended', 'account', 0, null]);
  assert.deepEqual(s.pg.cancels.map(c => c.amount), [expect]);
  assert.equal(s.pg.deleted.length, 1);
  assert.equal(s.credits.view(A).frozen, 100);
  // [1218d G2] 구독에 딸린 크레딧은 구독과 함께 닫혀, 얼린 충전 말고는 쓸 수 있는 크레딧이 남지 않는다
  assert.equal(s.credits.view(A).left, 0);
  assert.equal(s.issues('ACCOUNT').length, 1);
  assert.equal((await s.card(ticket)).state, 'closed');
});

test('이용표는 입력 칸, 크기, 출처, 수명과 하루 열 장을 지키고 새 표를 만들면 앞 표는 닫힌다', async t => {
  const s = setup(t);
  assert.equal((await s.call(appPath, { version: 1, op: 'ticket', ...basic, extra: 1 })).status, 400);
  assert.equal((await s.call(appPath, { version: 1, op: 'ticket', ...basic, plan: 'gold' })).status, 400);
  assert.equal((await s.call(appPath, { version: 2, op: 'state' })).status, 400);
  assert.equal((await s.call(appPath, { version: 1, op: 'refund', pay: 'so-1-1-1', won: 0 })).status, 400);
  assert.equal((await s.call(appPath, { version: 1, op: 'state', pad: 'x'.repeat(5000) })).status, 413);
  const first = await s.ticket();
  assert.equal((await s.call(site + 'open', { version: 1, ticket: first }, A, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await s.call(site + 'open', { version: 1, ticket: first }, A, {}, 'GET')).status, 405);
  const opened = await s.page('open', first);
  assert.deepEqual([opened.state, opened.issue.customerId, opened.monthly, opened.until], ['ready', planMark(A), B.won.basic, '2027-02-28']);
  const second = await s.ticket(), born = s.time;
  assert.equal((await s.page('open', first)).state, 'closed');
  assert.equal((await s.page('open', second)).state, 'ready');
  // 표는 만든 때부터 15분을 산다. 15분이 되기 바로 앞까지는 열리고 15분이 되면 닫힌다
  await s.at(born + 15 * minute - 1);
  assert.equal((await s.page('open', second)).state, 'ready');
  await s.at(born + 15 * minute);
  assert.equal((await s.page('open', second)).state, 'expired');
  // 기한이 지난 표에 받아 온 카드는 거두지 않고 포트원에서 지운다
  const late = randomUUID();
  assert.equal((await s.card(second, A, late)).state, 'expired');
  await s.at(s.time + hour);
  assert.deepEqual([s.pg.deleted, s.pg.cards.has(late)], [[late], false]);
  assert.equal((await s.call(site + 'look', { version: 1, ticket: second })).status, 403);
  // 하루에 열 장까지 만든다. 앞서 만든 두 장에 여덟 장을 더한 열 장째까지는 되고 열한 장째는 거절한다
  for (let n = 3; n <= 10; n++) await s.ticket();
  assert.equal((await s.app('ticket', basic)).code, 'TOO_MANY');
  assert.equal(s.pg.charges.length, 0);
});

test('벌이나 값이 바뀐 이용표로는 거두지 않고 받은 카드를 지운다', async t => {
  const s = setup(t);
  assert.equal((await s.app('ticket', { ...basic, won: 20000 })).code, 'CHANGED');
  assert.equal((await s.app('ticket', { ...basic, terms: 'plan-v0' })).code, 'CHANGED');
  // 정상으로 받은 표라도 카드를 받을 때 표에 적힌 값이나 약관 판이 지금과 다르면 거두지 않고 그 카드를 지운다
  for (const [n, change] of [[1, { won: 20000 }], [2, { terms: 'plan-v0' }]]) {
    const token = await s.ticket(), row = s.store.all('solioPlanTickets').find(x => x.user === A && x.state === 'ready');
    s.store.put('solioPlanTickets', row.id, { ...row, ...change });
    const key = randomUUID();
    assert.equal((await s.card(token, A, key)).state, 'changed');
    assert.equal(s.pg.charges.length, 0);
    await s.run(minute);
    assert.deepEqual([s.pg.deleted.length, s.pg.deleted.at(-1)], [n, key]);
  }
  const ticket = await s.ticket();
  s.boot(withSet(env, 2, SET[1]));
  assert.equal((await s.page('open', ticket)).state, 'changed');
  assert.equal((await s.card(ticket, A, randomUUID(), newest(env))).state, 'changed');
  assert.equal(s.pg.charges.length, 0);
  await s.run(minute);
  assert.equal(s.pg.deleted.length, 3);
  assert.equal((await s.join()).state, 'done');
  assert.equal(s.row().card.set, 2);
});

test('다음 달 예약은 되돌릴 수 있고, 끊기 예약은 결제일에 끝나며 내리기는 거둔 뒤에만 자리를 놓는다', async t => {
  const s = setup(t);
  await s.join();
  assert.equal((await s.app('up', { won: B.won.ultra, terms })).ok, true);
  assert.deepEqual((await s.view()).next, { do: 'up', at: '2027-02-28', won: B.won.ultra });
  assert.equal((await s.app('keep')).ok, true);
  assert.equal(s.row().next, null);
  assert.equal((await s.app('keep')).code, 'NONE');
  assert.equal((await s.app('down', { won: B.won.basic, terms })).code, 'NONE');
  assert.equal((await s.app('up', { won: 98000, terms })).code, 'CHANGED');
  await s.join(ultra, D);
  assert.equal((await s.app('down', { won: B.won.basic, terms }, D)).ok, true);
  assert.equal(s.seats(), 1);
  assert.equal((await s.app('stop')).ok, true);
  assert.deepEqual((await s.view()).next, { do: 'stop', at: '2027-02-28', won: 0 });
  // 내리는 달의 결제를 아직 모르는 동안에는 울트라 자리와 권리를 그대로 두고, 결제가 확인된 뒤에 자리를 놓는다
  s.pg.replies.push('lost');
  await s.due();
  assert.deepEqual([s.row().state, s.row().why, s.row().card], ['ended', 'stop', null]);
  const down = s.row(D).open.pay;
  assert.deepEqual([s.one(down).plan, s.row(D).plan, s.row(D).ultra, s.seats()], ['basic', 'ultra', 1, 1]);
  s.pg.appear(down);
  await s.run(minute);
  assert.deepEqual([s.row(D).plan, s.row(D).ultra, s.seats()], ['basic', 0, 0]);
  assert.equal(s.pg.charges.filter(c => c.won === B.won.basic).length, 2);
  assert.equal(s.pg.deleted.length, 1);
});

test('울트라 둘째 달부터의 할인은 결제가 끝난 지금 기간 안에서만 쓰고 되돌린다', async t => {
  const s = setup(t);
  await s.join(ultra);
  assert.equal(s.billing.discountLeft(A), 0);
  await s.due();
  assert.equal(s.billing.discountLeft(A), B.discount.won);
  const mark = s.billing.useDiscount(A, 10000);
  assert.equal(s.billing.discountLeft(A), B.discount.won - 10000);
  assert.throws(() => s.billing.useDiscount(A, B.discount.won), RangeError);
  // 그 결제의 되돌리기는 바로 남은 할인에 더해지고, 다른 결제 번호로 온 되돌리기는 받지 않아 남은 할인이 그대로다
  s.billing.undoDiscount(A, 4000, mark);
  assert.equal(s.billing.discountLeft(A), B.discount.won - 6000);
  s.billing.undoDiscount(A, 4000, 'other-pay');
  assert.equal(s.billing.discountLeft(A), B.discount.won - 6000);
  s.pg.replies.push('decline');
  s.time = s.row().period.until;
  assert.equal(s.billing.discountLeft(A), 0);
  // [1218d GG2] 남은 할인이 0으로 보이는 때는 실제로 쓰지도 못하고, 쓴 할인 금액도 그대로다(기간이 끝난 때와 밀린 때)
  assert.throws(() => s.billing.useDiscount(A, 1000), RangeError);
  assert.equal(s.row().perks.discount, 6000);
  await s.billing.tick();
  assert.equal(s.row().state, 'late');
  assert.equal(s.billing.discountLeft(A), 0);
  assert.throws(() => s.billing.useDiscount(A, 1000), RangeError);
  assert.equal(s.row().perks.discount, 6000);
});

test('시험 계정에서 빠지면 새로 팔지 않지만 이미 산 사람의 보기, 카드 바꾸기, 충전 환불은 그대로 되고 구독은 E에 끝난다', async t => {
  const s = setup(t);
  await s.join();
  await s.app('buy', { ask: randomUUID(), ...pack });
  s.boot({ ...env, SOLIO_PLAN_TEST_ACCOUNTS: planMark(D) });
  const view = await s.view();
  assert.deepEqual([view.sell, view.bought, view.plan], [false, true, 'basic']);
  assert.equal((await s.app('buy', { ask: randomUUID(), ...pack })).code, 'CLOSED');
  assert.equal((await s.app('up', { won: B.won.ultra, terms })).code, 'CLOSED');
  // 빠진 뒤에 받은 카드 바꾸기 표로 새 카드를 넣으면 카드가 바뀌고 옛 카드는 지울 목록에 들며, 새로 거두지 않는다
  const old = s.row().card.mark, swap = await s.app('ticket', { for: 'card' }), key = randomUUID();
  assert.equal(swap.ok, true);
  assert.equal((await s.card(new URL(swap.link).hash.slice(1), A, key)).state, 'done');
  assert.deepEqual([s.row().card.mark, s.row().drop.map(c => c.mark), s.pg.charges.length],
    [createHash('sha256').update(key).digest('hex'), [old], 2]);
  const pay = s.pay().find(p => p.why === 'credits').id;
  assert.equal((await s.app('refund', { pay, won: 10000 })).ok, true);
  assert.equal(s.pg.cancels.length, 1);
  await s.due();
  assert.equal(s.pg.charges.length, 2);
  // 거두지 못한 동안에는 E 전날까지 쓴다고 보이고 예약을 바꾸는 견적은 보이지 않는다
  const due = await s.view();
  assert.deepEqual([due.overdue, due.quote.up, due.quote.down, due.plan], ['2027-03-03', null, null, 'basic']);
  // 보이는 대로 E 전날인 3월 3일이 끝나는 23시 59분까지는 기본 권리를 그대로 쓰고, 3월 4일 자정에 끝난다
  await s.at(atHour('2027-03-04', 0) - minute);
  assert.deepEqual([s.row().state, s.billing.planOf(A), s.pg.charges.length], ['active', 'basic', 2]);
  await s.at(atHour('2027-03-04', 0));
  assert.deepEqual([s.row().state, s.row().why, s.billing.planOf(A)], ['ended', 'unpaid', 'free']);
});

test('지갑 자리가 모자라 크레딧을 못 넣어도 결제와 권리는 남기고, 자리가 나면 맞춰 보기가 다시 넣는다', async t => {
  const s = setup(t);
  await s.join();
  s.pg.replies.push('busy');
  assert.equal((await s.app('buy', { ask: randomUUID(), ...pack })).code, 'WAITING');
  // 돈을 낸 묶음은 240개까지 들어가니 결제 번호가 붙은 묶음으로 끝까지 채운다. 이미 든 구독 묶음 하나 옆에 239개가 들어가고
  // 다음 한 개는 자리 없음으로 거절된다(넣기의 상한이 고장 나도 시험이 멈추지 않게 횟수를 묶은 도우미로 채운다)
  assert.equal(s.fill(), 239);
  assert.equal((await s.app('buy', { ask: randomUUID(), ...pack })).code, 'BUSY');
  await s.run(10 * minute);
  const p = s.pay().find(x => x.why === 'credits');
  assert.deepEqual([p.state, p.granted], ['paid', false]);
  assert.equal(s.issues('CREDITS').length, 1);
  // [1218d GD3] 다시 넣기를 기다리는 동안에는 처리함으로 닫지 않는다. 닫으면 넣지 못한 채 목록에서만 사라진다
  assert.deepEqual(s.billing.settleIssue(s.issues('CREDITS')[0].id, D, '봤음'), { ok: false, code: 'WAIT_GRANT' });
  assert.equal(s.issues('CREDITS').length, 1);
  s.credits.hold(A, { id: 'use-1', what: 'scene', n: 1 });
  s.credits.settle(A, { id: 'use-1', used: 1 });
  // 다시 넣기는 하루 한 번이다. 같은 날에는 기다리고 다음 날 같은 수로 넣는다.
  await s.run(minute);
  assert.equal(s.pay().find(x => x.why === 'credits').granted, false);
  await s.run(day);
  assert.equal(s.pay().find(x => x.why === 'credits').granted, true);
  assert.equal(s.issues('CREDITS').length, 0);
  assert.equal(s.credits.payInfo(A, p.id).left, 100);
  assert.equal((await s.app('buy', { ask: randomUUID(), ...pack })).code, 'ROOM');
});

test('카드 지우기가 안 되면 한 시간마다 다시 하고 다섯 번째에 사람에게 넘긴 뒤로는 하루 한 번 다시 해 본다', async t => {
  const s = setup(t);
  await s.card(await s.ticket(top, D), D);
  s.pg.noDrop = true;
  assert.equal((await s.app('forget', {}, D)).ok, true);
  assert.equal(s.row(D).card, null);
  await s.run(minute);
  // 네 번째 실패까지는 한 시간이 차기 1분 전에는 다시 하지 않고 한 시간이 차면 다시 하며, 목록에는 올리지 않는다
  for (let i = 1; i <= 4; i++) {
    assert.deepEqual([s.pg.drops.length, s.issues('DROP').length], [i, 0], '시도 ' + i);
    await s.run(hour - minute);
    assert.equal(s.pg.drops.length, i, '시도 ' + i);
    await s.run(minute);
  }
  // 다섯 번째에 사람에게 넘기고, 그 뒤로는 하루가 차야 다시 한다
  assert.deepEqual([s.pg.drops.length, s.pg.deleted.length, s.issues('DROP').length], [5, 0, 1]);
  await s.run(day - minute);
  assert.equal(s.pg.drops.length, 5);
  // 사람이 줄을 닫았는데 다음 날에도 지워지지 않으면 줄이 다시 서고, 지워지면 줄도 닫힌다
  const closed = s.issues('DROP')[0].id;
  assert.deepEqual(s.billing.settleIssue(closed, D, '포트원에 물어봄'), { ok: true });
  assert.deepEqual(s.issues('DROP'), [], '사람이 닫은 줄은 바로 닫힌다');
  await s.run(minute);
  assert.deepEqual([s.pg.drops.length, s.issues('DROP').length], [6, 1]);
  assert.notEqual(s.issues('DROP')[0].id, closed, '다시 실패하면 닫힌 줄을 되살리지 않고 새 줄로 세운다');
  s.pg.noDrop = false;
  await s.run(day);
  assert.deepEqual([s.pg.drops.length, s.pg.deleted.length, s.issues('DROP').length, s.row(D).drop.length], [7, 1, 0, 0]);
});

test('암호화해 둔 카드와 등록한 표시가 다르면 거두지도 지우지도 않고 사람에게 알린다', async t => {
  const s = setup(t);
  await s.join();
  const row = s.row();
  s.store.put('solioPlans', 'TEST:' + A, { ...row, card: { ...row.card, mark: 'f'.repeat(64) } });
  await s.due();
  assert.equal(s.pg.charges.length, 1);
  assert.equal(s.issues('CARD_MISMATCH').length, 1);
  assert.equal(s.pay(A).length, 1);
  assert.equal((await s.app('stop')).ok, true);
  await s.run(minute);
  assert.equal(s.row().state, 'ended');
  assert.equal(s.pg.deleted.length, 0);
  assert.equal(s.issues('CARD_MISMATCH').length, 1);
  // [1218d G1] 결제일에 선 줄을 사람이 닫은 뒤에도 지우기 차례가 그 카드를 만나면, 지우지 않고 지울 목록에 남겨 두며 목록에 새 줄을 세운다
  const [seen] = s.issues('CARD_MISMATCH');
  assert.deepEqual(s.billing.settleIssue(seen.id, D, '봤음'), { ok: true });
  assert.equal(s.issues('CARD_MISMATCH').length, 0);
  await s.run(minute);
  const again = s.issues('CARD_MISMATCH');
  assert.deepEqual([again.length, again[0]?.id !== seen.id], [1, true]);
  assert.deepEqual(s.row().drop.map(card => card.mark), ['f'.repeat(64)]);
  assert.deepEqual([s.pg.drops.length, s.pg.deleted.length], [0, 0]);
});

test('한 계정의 깨진 기록이나 마무리 함수의 오류가 다른 계정의 결제일과 다음 차례를 막지 않는다', async t => {
  let fail = true, swept = 0;
  const s = setup(t, { sweep: async () => { swept++; if (fail) { fail = false; throw Error('고장'); } } });
  await s.join();
  await s.join(basic, D);
  s.store.put('solioPlans', 'TEST:' + A, { ...s.row(), state: 'odd' });
  await s.due(D);
  assert.equal(s.row(D).n, 2);
  // 실패한 줄은 어느 차례였는지와 그 줄을 가리는 짧은 표식, 오류 종류를 적고, 계정은 적지 않는다.
  // [1218d GG3] 오류 종류는 깨진 구독 줄을 읽다 난 오류의 이름(Error) 그대로다. 빠지면(undefined, null) 드러난다
  const broken = s.logs.find(x => x.event === 'solio-billing-row');
  assert.ok(broken && typeof broken.step === 'string' && broken.step && /^[0-9a-f]{12}$/.test(broken.row) && broken.error === 'Error', JSON.stringify(broken));
  assert.equal(JSON.stringify(s.logs).includes(A), false);
  assert.ok(s.logs.some(x => x.event === 'solio-billing-sweep'));
  // 다음 차례도 끝 정리까지 돌고, 그다음 결제일도 거둔다
  const before = swept;
  await s.run(minute);
  assert.equal(swept, before + 1);
  await s.due(D);
  assert.equal(s.row(D).n, 3);
  // 결제 목록을 읽지 못한 차례에도 끝 정리(기한이 지난 심사와 장면)는 돈다
  const all = s.store.all;
  s.store.all = function (kind, ...rest) {
    if (kind === 'solioPayments') throw Error('목록');
    return all.call(this, kind, ...rest);
  };
  const was = swept, failed = s.logs.filter(x => x.event === 'solio-billing-tick').length;
  await s.run(minute);
  s.store.all = all;
  assert.equal(swept, was + 1, '결제 목록을 읽지 못해도 끝 정리를 한다');
  assert.equal(s.logs.filter(x => x.event === 'solio-billing-tick').length, failed + 1);
});

test('같은 구독의 같은 달이 다른 번호로 또 결제되면 뒤의 것을 전부 돌려주고 사람에게 알린다', async t => {
  const s = setup(t);
  await s.join();
  await s.due();
  const paid = s.row().period.pay, row = s.pay().find(p => p.id === paid);
  // 같은 달을 또 거두러 보낸 결제처럼 지급 전 꼴로 만들고 계정의 돈 일(open)도 이 결제에 건다. 앞 결제의 반영 결과는 옮기지 않는다
  const { v, user, mode, set, channel, why, sub, n, plan, price, terms, due, pack: count, amount, card } = row;
  const copy = { v, id: row.id.replace(/-1$/, '-9'), user, mode, set, channel, why, sub, n, try: 9, plan, price, terms, due, pack: count, amount, card,
    ticket: null, state: 'asked', code: '', reply: '', ours: false, at: s.time, sentAt: s.time, firstSentAt: s.time, paidAt: null, checkedAt: null,
    refund: null, previous: null, outside: 0, seenAt: null, granted: null, grantUntil: 0, rev: 0 };
  s.store.put('solioPayments', copy.id, copy);
  s.store.put('solioPlans', 'TEST:' + A, { ...s.row(), open: { pay: copy.id, why, at: s.time } });
  s.pg.records.set(copy.id, { ...structuredClone(s.pg.records.get(paid)), id: copy.id });
  const before = [s.row().n, s.row().months, s.credits.view(A).left];
  await s.run(minute);
  assert.deepEqual([s.row().n, s.row().months, s.credits.view(A).left], before, '같은 달의 권리는 한 번만');
  assert.equal(s.row().open, null, '돌려준 뒤 다음 돈 일이 막히지 않는다');
  assert.equal(s.credits.lotOf(A, copy.id), null);
  const twin = s.pay().find(p => p.id === copy.id);
  assert.deepEqual([twin.state, twin.refund.state], ['paid', 'done']);
  assert.deepEqual(s.pg.cancels.map(c => [c.id, c.amount]), [[copy.id, B.won.basic]]);
  assert.equal(s.issues('DUPLICATE').length, 1);
  assert.equal(s.row().period.pay, paid);
});

test('가입 크레딧은 따로 연 계정에만 주고 PC 한 대에 한 번이다', async t => {
  const s = setup(t);
  const pc = 'a'.repeat(64);
  assert.equal((await s.app('gift', { pc })).code, 'CLOSED');
  s.boot(env, { giftOpen: () => true });
  assert.equal((await s.app('gift', { pc })).ok, true);
  assert.equal(s.credits.view(A).left, 30);
  assert.equal((await s.app('gift', { pc }, D)).code, 'TAKEN');
  assert.equal(s.credits.view(D).left, 0, '같은 PC로 청한 다른 계정에는 넣지 않는다');
  // 이미 받은 계정이 다른 PC 번호로 다시 청해도 주지 않는다
  assert.equal((await s.app('gift', { pc: 'b'.repeat(64) })).code, 'TAKEN');
  assert.equal(s.credits.view(A).left, 30);
  // 받은 적 없는 계정은 처음 쓰는 다른 PC에서는 받는다(모든 뒤 신청을 거절하는 것이 아니다)
  assert.equal((await s.app('gift', { pc: 'c'.repeat(64) }, D)).ok, true);
  assert.deepEqual([s.credits.view(D).left, s.credits.view(A).left], [30, 30]);
});

test('하루 한 번 맞춰 본 뒤 결제일 전에 앞 달이 밖에서 모두 취소됐으면, 거두기 전에 다시 조회해 새 달을 거두지 않는다', async t => {
  const s = setup(t);
  await s.join(ultra);
  const pay = s.row().period.pay;
  // 결제일 오전 9시 59분의 하루 한 번 맞춰 보기가 그날 이 결제를 이미 봤다. 그 뒤에 밖에서 모두 취소된다
  await s.at(s.row().period.until - minute);
  assert.equal(s.one(pay).seenAt, s.time);
  s.pg.external(pay, B.won.ultra);
  await s.due();
  assert.deepEqual([s.row().state, s.row().why, s.row().open, s.pg.charges.length, s.seats(), s.issues('OUTSIDE').length],
    ['ended', 'outside', null, 1, 0, 1]);
});

test('갱신의 답을 기다리는 사이 앞 달이 밖에서 모두 취소되면 다시 보내지 않고, 뒤늦게 된 결제는 모두 돌려준다', async t => {
  const s = setup(t);
  await s.join(ultra);
  const first = s.row().period.pay;
  // 갱신을 보내는 그때 앞 달이 밖에서 취소되고, 갱신의 답은 (다시 보내도) 닿지 않는다
  let id = '';
  s.pg.only = pay => {
    if (!id) {
      id = pay;
      s.pg.external(first, B.won.ultra);
    }
    return pay === id ? 'lost' : '';
  };
  await s.due();
  assert.equal(s.row().open.pay, id);
  // 다음 날 맞춰 보기가 앞 달의 취소를 보고 구독을 끝낸다
  await s.run(day);
  assert.deepEqual([s.row().state, s.row().why, s.row().ultra, s.seats()], ['ended', 'outside', 0, 0]);
  const sent = s.pg.charges.length;
  await s.run(hour);
  assert.equal(s.pg.charges.length, sent, '끝난 구독의 갱신을 다시 보내지 않는다');
  assert.equal((await s.join(ultra, D)).state, 'done');
  s.pg.only = null;
  s.pg.appear(id);
  await s.run(hour);
  assert.deepEqual([s.row().state, s.row().open, s.one(id).state, s.one(id).refund.state], ['ended', null, 'paid', 'done']);
  assert.deepEqual(s.pg.cancels.map(c => [c.id, c.amount]), [[id, B.won.ultra]]);
  assert.deepEqual([s.issues('ENDED').length, s.seats(), s.credits.view(A).left, s.billing.planOf(A)], [1, 1, 0, 'free']);
});

test('밀린 달을 다시 거두는 사이 끝난 구독에 거절이 와도 결제만 정리하고 밀림을 다시 세우지 않는다', async t => {
  const s = setup(t);
  await s.join();
  s.pg.replies.push('decline');
  await s.due();
  const paid = s.row().period.pay;
  // 밀린 달을 다시 거두는 그때 앞 달이 밖에서 취소되고, 그 결제의 답은 (다시 보내도) 닿지 않는다
  let id = '';
  s.pg.only = pay => {
    if (!id) {
      id = pay;
      s.pg.external(paid, B.won.basic);
    }
    return pay === id ? 'lost' : '';
  };
  await s.at(atHour('2027-03-01', 10));
  const { open: asked } = s.row();
  assert.deepEqual([s.row().state, asked.pay, asked.why], ['late', id, 'late']);
  // 다음 날 맞춰 보기가 앞 달의 취소를 보고 구독을 끝낸다
  await s.run(day);
  assert.deepEqual([s.row().state, s.row().late], ['ended', null]);
  s.pg.only = null;
  s.pg.appear(asked.pay, 'FAILED');
  await s.run(hour);
  assert.deepEqual([s.row().state, s.row().late, s.row().open, s.one(asked.pay).state], ['ended', null, null, 'failed']);
  assert.equal((await s.join()).state, 'done');
});

test('자리가 모자라 못 넣은 크레딧은 끊거나 지우거나 밖에서 취소된 뒤에는 넣지 않고, 다시 넣을 때는 그때 적은 수로 넣는다', async t => {
  for (const how of ['keep', 'part', 'quit', 'outside', 'account']) {
    const s = setup(t);
    s.fill();
    assert.equal((await s.join()).state, 'done');
    const id = s.row().period.pay;
    assert.deepEqual([s.one(id).granted, s.issues('CREDITS').length], [false, 1]);
    if (how === 'keep') s.store.put('solioPayments', id, { ...s.one(id), grantN: 70 });
    if (how === 'quit') assert.equal((await s.app('quit', { back: B.won.basic })).ok, true);
    if (how === 'outside') s.pg.external(id, B.won.basic);
    // 구독 결제가 밖에서 일부만 취소되면 요금제가 그대로이므로 크레딧도 그대로 넣는다
    if (how === 'part') s.pg.external(id, 5000);
    if (how === 'account') s.billing.closeAccount(A);
    await s.run(day);
    await s.run(2 * day);
    const kept = { keep: 70, part: 100 }[how] ?? 0;
    assert.equal(s.credits.view(A).left, kept, how);
    assert.equal(s.one(id).granted, kept ? true : null, how);
    assert.equal(s.issues('CREDITS').length, 0, how);
    // 계정을 지우며 이번 기간을 돌려받기로 셈했으면 넣지 못한 크레딧을 따로 올리지 않는다
    assert.equal(s.issues('ACCOUNT').length, 0, how);
  }
});

test('포트원의 기록이 장부와 다르면 끊기와 충전 환불을 멈추고 권리를 그대로 둔다', async t => {
  // 총액만 다른 답, 총액과 실제 결제액을 함께 바꿔 답 안의 금액은 맞고 장부 금액만 다른 답, 조회가 끊긴 때를 저마다 새 장부에서 본다.
  // 조회가 끊긴 것은 어긋남이 아니라 목록에 올리지 않지만, 돌려줄 돈은 조회가 장부와 맞을 때만 셈하니 그동안은 잠시 뒤 다시 누르게 한다
  for (const [name, edit] of [['총액', p => p.amount.total++], ['총액과 결제액', p => { p.amount.total++; p.amount.paid++; }], ['끊김', null]]) {
    const s = setup(t);
    await s.join();
    await s.buy();
    const { back } = (await s.view()).quote.quit, period = s.row().period.pay, pay = s.bought().id;
    const odd = () => s.issues('MISMATCH').map(x => x.pay).sort();
    s.pg.edit = edit;
    if (!edit) s.pg.outages = 2;
    assert.equal((await s.app('quit', { back })).code, 'CHECKING', name);
    assert.deepEqual(odd(), edit ? [period] : [], name);
    assert.equal((await s.app('refund', { pay, won: 10000 })).code, 'CHECKING', name);
    assert.deepEqual(odd(), edit ? [period, pay].sort() : [], name);
    assert.deepEqual([s.row().state, s.credits.view(A).left, s.pg.cancels.length, s.pg.outages], ['active', 200, 0, 0], name);
    s.pg.edit = null;
    assert.equal((await s.app('quit', { back })).ok, true, name);
    await s.run(minute);
    assert.deepEqual([s.row().state, s.pg.cancels.map(c => c.amount)], ['ended', [back]], name);
  }
});

test('앞 기간을 본 끊기 요청은 새 구독을 끊지 않고, 그사이 결제가 밀렸으면 돌려받을 돈부터 다시 보인다', async t => {
  const s = setup(t);
  await s.join();
  const old = { pay: s.row().period.pay, back: B.won.basic };
  assert.equal((await s.app('quit', old)).ok, true);
  await s.join();
  assert.equal((await s.app('quit', old)).code, 'CHANGED');
  assert.equal(s.row().state, 'active');
  const { pay, back } = (await s.view()).quote.quit;
  assert.equal(s.credits.hold(A, { id: 'scene-1', what: 'scene', n: 10 }).ok, true);
  s.pg.replies.push('decline');
  await s.due();
  // 밀려 있어도 딸린 크레딧을 잡은 일이 끝나기 전에는 끊지도 지우지도 않는다
  assert.equal((await s.app('quit', { pay, back: 0 })).code, 'HELD');
  s.credits.settle(A, { id: 'scene-1', used: 10 });
  assert.equal((await s.app('quit', { pay, back })).code, 'CHANGED');
  assert.equal(s.row().state, 'late');
  assert.equal((await s.app('quit', { pay, back: 0 })).ok, true);
  assert.equal(s.pg.cancels.length, 1);
});

test('밀린 계정을 지워도 딸린 크레딧을 잡은 일이 끝난 뒤에 마저 끝낸다', async t => {
  const s = setup(t);
  await s.join();
  assert.equal(s.credits.hold(A, { id: 'scene-1', what: 'scene', n: 10 }).ok, true);
  s.pg.replies.push('decline');
  await s.due();
  s.billing.closeAccount(A);
  await s.run(minute);
  assert.deepEqual([s.row().state, !!s.row().closing], ['late', true]);
  s.credits.settle(A, { id: 'scene-1', used: 0 });
  // [1218d G2] 기간이 끝난 뒤 돌려준 10개는 7일짜리 새 묶음으로 돌아온다. 계정 지우기는 밀린 계정이어도 이 몫까지 닫는다
  assert.equal(s.credits.view(A).left, 10);
  await s.run(minute);
  assert.deepEqual([s.row().state, s.row().why, s.row().closing, s.pg.cancels.length], ['ended', 'account', 0, 0]);
  assert.deepEqual([s.credits.view(A).left, s.credits.view(A).frozen], [0, 0]);
});

test('예약, 되돌리기, 카드 지우기는 화면이 본 기간과 예약과 카드가 그대로일 때만 받는다', async t => {
  const s = setup(t);
  await s.join();
  const now = (await s.view()).pay, old = now.replace(/-1-1$/, '-2-1');
  assert.match(now, /^so-[a-f0-9]{32}-1-1$/);
  // 그사이 다음 기간이 결제됐거나 다시 든 뒤 앞 화면의 요청이 오면 예약을 받지 않는다
  for (const [op, input] of [['up', { won: B.won.ultra, terms }], ['stop', {}], ['keep', { do: 'stop' }]]) {
    assert.equal((await s.app(op, { ...input, pay: old })).code, 'CHANGED', op);
  }
  assert.equal(s.row().next, null);
  assert.equal((await s.app('stop')).ok, true);
  // 되돌리려는 예약이 화면이 본 것과 다르면(그사이 다른 기기에서 바꾼 때) 지우지 않는다
  for (const other of ['up', 'down']) assert.equal((await s.app('keep', { do: other })).code, 'CHANGED', other);
  assert.equal((await s.view()).next.do, 'stop');
  assert.equal((await s.app('keep')).ok, true);
  assert.equal((await s.view()).next, null);
  // 예약이 없는 때로 돌아와도 앞서 본 「예약 없음」의 표식으로는 받지 않는다(그사이 다른 기기에서 예약을 만들었다가 지운 때)
  const none = (await s.view()).nextTag;
  assert.equal((await s.app('up', { won: B.won.ultra, terms, was: none })).ok, true);
  assert.equal((await s.app('keep')).ok, true);
  assert.equal((await s.app('up', { won: B.won.ultra, terms, was: none })).code, 'CHANGED');
  assert.equal(s.row().next, null);
  // 끊은 뒤 남은 카드는 화면이 본 그 카드일 때만 지운다
  assert.equal((await s.app('quit', { back: (await s.view()).quote.quit.back })).ok, true);
  const { tag } = (await s.view()).card;
  assert.equal((await s.app('forget', { card: tag.replace(/^./, c => c === 'f' ? 'e' : 'f') })).code, 'CHANGED');
  assert.equal((await s.view()).card.tag, tag);
  assert.equal((await s.app('forget')).ok, true);
  assert.equal((await s.view()).card, null);
});

test('화면에서 확인한 카드가 그사이 바뀌었으면 충전을 거두지 않는다', async t => {
  const s = setup(t);
  await s.join();
  const { tag } = (await s.view()).card;
  assert.equal((await s.card(await s.ticket({ for: 'card' }))).state, 'done');
  assert.notEqual((await s.view()).card.tag, tag);
  assert.equal((await s.buy({ card: tag })).code, 'CHANGED');
  assert.equal(s.pg.charges.length, 1);
  assert.equal((await s.buy()).ok, true);
});

test('얼린 묶음만 닫거나 풀고, 한 번 푼 묶음도 다시 얼면 또 풀 수 있으며, 덜 빼고 풀어도 환불은 남은 결제 금액까지다', async t => {
  const s = setup(t);
  await s.join();
  await s.buy();
  const { id } = s.bought();
  assert.deepEqual(s.billing.closeFrozen(id, 0, 0, D, '번호를 잘못 적음'), { ok: false, code: 'NOT_FROZEN' });
  // [1218d G3] 풀기도 얼지 않은 결제에는 차례와 메모를 남기지 않고 거절한다
  const unfrozen = s.one(id);
  assert.deepEqual(s.billing.unfreezePay(id, 0, 0, 0, D, '번호를 잘못 적음'), { ok: false, code: 'NOT_FROZEN' });
  assert.deepEqual(s.one(id), unfrozen);
  assert.equal(s.credits.payInfo(A, id).left, 100);
  s.pg.external(id, 3000);
  await s.run(day);
  // 얼린 충전의 바깥 취소 줄은 풀거나 닫아야 닫힌다. 얼어 있는 몫은 쓸 수 있는 몫과 따로 세고, 충전 목록에는 언 채로 보인다
  const out = s.issues('OUTSIDE').find(x => x.pay === id);
  assert.deepEqual(s.billing.settleIssue(out.id, D, '봤음'), { ok: false, code: 'USE_UNFREEZE' });
  assert.deepEqual([s.credits.payInfo(A, id).left, s.credits.payInfo(A, id).stuck], [0, 100]);
  assert.deepEqual((await s.view()).credits.bought.map(x => [x.pay, x.left, x.frozen, x.back]), [[id, 0, true, 0]]);
  // 메모는 최근 20개만 남는다. 메모 수로 일 번호를 정하면 둘째 풀기가 첫 풀기의 답을 다시 받는다
  s.store.put('solioPayments', id, { ...s.one(id), admin: Array.from({ length: 20 }, () => ({ act: 'note' })) });
  assert.deepEqual(s.billing.unfreezePay(id, 0, 3000, 0, D, '빼지 않고 풀기'), { ok: true, n: 100, less: 0 });
  assert.equal(s.issues('OUTSIDE').length, 0);
  assert.equal((await s.view()).credits.bought[0].back, 7000);
  assert.equal((await s.app('refund', { pay: id, won: 10000 })).code, 'CHANGED');
  s.billing.closeAccount(A);
  await s.run(minute);
  assert.equal(s.credits.view(A).frozen, 100);
  // 사람에게 넘기는 돈 줄은 결제 10,000원에서 바깥 취소 3,000원을 뺀 7,000원을 넘지 않는다.
  // 계정 지우기가 언 몫을 돈 줄로 넘기며 풀기 차례를 올린다(풀기로 1, 계정 지우기로 2)
  assert.deepEqual(s.issues('ACCOUNT').map(x => [x.pay, x.won, x.seen, x.round]), [[id, 7000, 3000, 2]]);
  // 앞서 푼 요청이 늦게 다시 와도 계정 지우기로 다시 언 묶음을 풀거나 더 빼지 않는다
  assert.deepEqual(s.billing.unfreezePay(id, 0, 3000, 0, D, '빼지 않고 풀기'), { ok: true, n: 100, less: 0, again: true });
  assert.deepEqual(s.billing.unfreezePay(id, 30, 3000, 0, D, '옛 화면에서 30개'), { ok: false, code: 'CHANGED' });
  // [1218d GE2] 옛 화면의 닫기도 차례가 달라 계정 지우기로 다시 언 몫을 닫지 않는다
  assert.deepEqual(s.billing.closeFrozen(id, 3000, 0, D, '옛 화면에서 닫기'), { ok: false, code: 'CHANGED' });
  assert.deepEqual(s.billing.closeFrozen(id, 3000, 1, D, '옛 화면에서 닫기'), { ok: false, code: 'CHANGED' });
  assert.equal(s.credits.view(A).frozen, 100);
  assert.deepEqual(s.billing.unfreezePay(id, 30, 3000, 2, D, '본인이 다시 씀'), { ok: true, n: 70, less: 30 });
  // [1218d GE3] 그 뒤에 첫 차례의 요청이 다시 와도 그 차례의 결과를 돌려준다(마지막 결과만 남기면 CHANGED가 된다)
  assert.deepEqual(s.billing.unfreezePay(id, 0, 3000, 0, D, '빼지 않고 풀기'), { ok: true, n: 100, less: 0, again: true });
  // 답만이 아니라 지갑에서도 30개를 빼고 70개만 풀었다. 언 몫은 남지 않는다
  assert.deepEqual([s.credits.payInfo(A, id).left, s.credits.payInfo(A, id).stuck], [70, 0]);
  assert.equal((await s.app('refund', { pay: id, won: 7000 })).ok, true);
  assert.deepEqual([s.one(id).refund.state, s.one(id).refund.amount, s.pg.cancels.filter(c => c.id === id).length], ['check', 7000, 0]);
  await s.join(basic, D);
  await s.buy({}, D);
  const other = s.bought(D).id;
  s.pg.external(other, 1000);
  await s.run(day);
  assert.throws(() => s.billing.closeFrozen(other, -1, 0, A, '모두 닫기'), RangeError);
  assert.throws(() => s.billing.closeFrozen(other, 1000, -1, A, '모두 닫기'), RangeError);
  // 관리자가 본 바깥 취소 합이나 풀기 차례가 지금과 다르면(그사이 풀렸다가 다시 언 때) 닫지 않는다
  assert.deepEqual(s.billing.closeFrozen(other, 999, 0, A, '모두 닫기'), { ok: false, code: 'CHANGED' });
  assert.deepEqual(s.billing.closeFrozen(other, 1000, 1, A, '모두 닫기'), { ok: false, code: 'CHANGED' });
  assert.equal(s.credits.view(D).frozen, 100);
  assert.deepEqual(s.billing.closeFrozen(other, 1000, 0, A, '모두 닫기'), { ok: true, n: 100 });
  // 같은 요청이 다시 오면 앞 결과를 돌려주고, 닫기도 차례를 올린다
  assert.deepEqual(s.billing.closeFrozen(other, 1000, 0, A, '모두 닫기'), { ok: true, n: 100, again: true });
  assert.equal(s.one(other).frees, 1);
  assert.equal(s.credits.view(D).frozen, 0);
  // [1218d G3] 닫은 결제는 지금 차례로 풀기가 와도 언 몫이 없어 아무것도 바꾸지 않고 거절한다
  const closed = s.one(other);
  assert.deepEqual(s.billing.unfreezePay(other, 0, 1000, 1, A, '닫은 뒤 풀기'), { ok: false, code: 'NOT_FROZEN' });
  assert.deepEqual(s.one(other), closed);
  // 닫은 100개는 쓸 수 있게 되살아나지 않는다. 그 결제의 묶음에는 남은 것도 언 것도 없고 지갑에는 구독 몫 100개만 남아,
  // 충전 몫으로는 한 개도 잡을 수 없다
  assert.deepEqual([s.credits.payInfo(D, other).left, s.credits.payInfo(D, other).stuck, s.credits.view(D).left], [0, 0, 100]);
  assert.deepEqual(s.credits.hold(D, { id: 'after-close', what: 'scene', n: 1, only: 'bought' }), { ok: false, short: 1 });
  assert.equal(s.issues('OUTSIDE').filter(x => x.pay === other).length, 0);
});

test('[1218d GG5] 빼지 않고 푼 충전 100개를 실제로 돌려받아도 환불 줄은 결제 10,000원에서 바깥 취소 3,000원을 뺀 7,000원이다', async t => {
  const s = setup(t);
  await s.join();
  await s.buy();
  const { id } = s.bought();
  s.pg.external(id, 3000);
  await s.run(day);
  assert.deepEqual(s.billing.unfreezePay(id, 0, 3000, 0, D, '빼지 않고 풀기'), { ok: true, n: 100, less: 0 });
  // 남은 100개를 크레딧 값으로 셈하면 10,000원이라, 남은 수로만 환불 줄을 적으면 여기서 드러난다
  assert.equal(s.credits.payInfo(A, id).left, 100);
  assert.equal((await s.app('refund', { pay: id, won: 7000 })).ok, true);
  // 바깥 취소가 있었던 결제라 보내지 않고 사람이 확인한 뒤 돌려준다. 확인 줄에도 같은 7,000원이 보인다
  const r = s.one(id).refund;
  assert.deepEqual([r.state, r.amount, r.base, s.pg.cancels.length, s.credits.payInfo(A, id).left], ['check', 7000, 3000, 0, 0]);
  assert.deepEqual(s.issues('CHECK').map(x => [x.pay, x.won]), [[id, 7000]]);
  // [1218e GA9] 사람이 포트원에서 7,000원을 돌려주고 「환불 끝」을 누르면 끝난다. 취소 합이 결제 금액(10,000원)과 같아지고,
  // 확인 줄이 닫히며, 다음 날 같은 취소로 다시 얼리거나 줄을 세우지 않는다
  s.pg.external(id, 7000, '사람이 포트원에서 돌려줌');
  assert.deepEqual(await s.billing.refundDone(id, D, '확인하고 돌려줌'), { ok: true });
  const done = s.one(id);
  assert.deepEqual([done.refund.state, done.refund.amount, done.outside, s.issues('CHECK').length, (await s.view()).checking], ['done', 7000, 10000, 0, 0]);
  await s.run(day);
  assert.deepEqual([s.issues('OUTSIDE').length, s.credits.view(A).frozen, s.credits.payInfo(A, id).left], [0, 0, 0]);
});

test('[1218d GD1] 가입 결제를 기다리는 동안 옛 카드가 늦게 와도 지울 목록에 넣지 않고, 결제가 안 되면 그 카드로 되돌린다', async t => {
  const s = setup(t), old = randomUUID(), fresh = randomUUID(), mark = key => createHash('sha256').update(key).digest('hex');
  // 충전으로 카드를 먼저 남긴 계정이 가입 이용표를 둘 연다. 둘째 표를 열면 첫 표는 닫힌다
  assert.equal((await s.card(await s.ticket(top, D), D, old)).state, 'done');
  const first = await s.ticket(basic, D), second = await s.ticket(basic, D);
  s.pg.replies.push('lost');
  assert.equal((await s.card(second, D, fresh)).state, 'waiting');
  const id = s.row(D).open.pay;
  assert.deepEqual([s.row(D).card.mark, s.one(id).previous.mark], [mark(fresh), mark(old)]);
  // 첫 표로 옛 카드가 늦게 와도 결제 줄에 옮겨 둔 카드라 지울 목록에 넣지 않는다
  assert.equal((await s.card(first, D, old)).state, 'closed');
  assert.deepEqual(s.row(D).drop.map(c => c.mark), []);
  // 둘째 표의 결제가 거절되면 옛 카드로 되돌리고 새 카드만 지운다. 옛 카드는 지울 목록에 없고 포트원에서도 지우지 않는다
  s.pg.appear(id, 'FAILED');
  await s.run(minute);
  await s.run(minute);
  assert.deepEqual([s.one(id).state, s.row(D).card.mark], ['failed', mark(old)]);
  assert.deepEqual([s.row(D).drop.some(c => c.mark === mark(old)), s.pg.deleted.includes(fresh), s.pg.deleted.includes(old)], [false, true, false]);
});

test('[1218d GD2] 가입 결제는 자정을 넘겨 다시 보내지 않고, 기록이 없으면 사람이 기록 없음으로 닫는다', async t => {
  const s = setup(t);
  s.time = atHour('2027-01-31', 23) + 50 * minute;
  s.pg.replies.push('lost');
  assert.equal((await s.join()).state, 'waiting');
  const id = s.row().open.pay;
  // 자정을 넘긴 뒤 보낸 지 10분이 지나 기록이 없어도 같은 번호로 다시 보내지 않는다(동의한 날의 다음 결제일과 환불 기한이 밀린다)
  await s.at(atHour('2027-02-01', 0) + minute);
  await s.run(10 * minute);
  assert.deepEqual([s.one(id).state, s.pg.charges.length], ['asked', 1]);
  // 사람이 포트원에 기록이 없음을 확인하면 거둘 수 없음으로 닫고 가입되지 않는다
  assert.deepEqual(await s.billing.closeMissing(id, D, '자정을 넘긴 가입 결제'), { ok: true });
  assert.deepEqual([s.one(id).state, s.one(id).code, s.row().open, s.row().state], ['failed', 'CLOSED', null, 'none']);
});

test('[1218d GD4] 같은 환불 번호로 성공한 취소가 둘이면 금액이 맞는 것이 있어도 끝내지 않고 사람이 본다', async t => {
  const s = setup(t);
  await s.join();
  await s.buy();
  const { id } = s.bought();
  // 충전 100개 가운데 70개를 써서 돌려받을 돈을 결제액의 절반 아래로 만든다
  assert.equal(s.credits.hold(A, { id: 'use-70', what: 'scene', n: 70, only: 'bought' }).ok, true);
  assert.equal(s.credits.settle(A, { id: 'use-70', used: 70 }).ok, true);
  const back = (await s.view()).credits.bought.find(x => x.pay === id).back;
  assert.equal(back, 3000);
  // 포트원 조회에 같은 환불 번호의 취소가 다른 취소 번호로 한 번 더 성공해 보인다(누계 6,000원)
  s.pg.edit = p => {
    const mine = p.cancellations.filter(c => c.status === 'SUCCEEDED' && String(c.reason).startsWith('솔리오 환불 '));
    if (mine.length !== 1) return;
    p.cancellations.push({ ...mine[0], id: mine[0].id + '-again' });
    p.amount.cancelled += mine[0].totalAmount;
    p.status = p.amount.cancelled === p.amount.total ? 'CANCELLED' : 'PARTIAL_CANCELLED';
  };
  assert.equal((await s.app('refund', { pay: id, won: back })).ok, true);
  await s.run(minute);
  assert.deepEqual([s.one(id).refund.state, s.pg.cancels.filter(c => c.id === id).length], ['check', 1]);
  assert.ok(s.billing.issues().some(row => row.pay === id && row.why === 'CHECK'));
});

test('[1218d GE1] 바깥 취소로 언 충전이 계정 지우기의 돈 줄이 되면, 그 전에 본 화면의 풀기와 닫기는 그 정산을 풀거나 닫지 못한다', async t => {
  const s = setup(t);
  await s.join();
  await s.buy();
  const { id } = s.bought();
  assert.equal(s.credits.hold(A, { id: 'use-30', what: 'scene', n: 30, only: 'bought' }).ok, true);
  assert.equal(s.credits.settle(A, { id: 'use-30', used: 30 }).ok, true);
  s.pg.external(id, 1000);
  await s.run(day);
  assert.deepEqual(s.issues('OUTSIDE').filter(x => x.pay === id).map(x => [x.seen, x.round]), [[1000, 0]]);
  assert.equal(s.credits.payInfo(A, id).stuck, 70);
  // 관리자가 이 화면(본 취소 합 1,000원, 차례 0)을 보는 사이 계정 지우기가 언 70개를 돈 줄로 넘긴다
  s.billing.closeAccount(A);
  await s.run(minute);
  assert.deepEqual(s.issues('ACCOUNT').filter(x => x.pay === id).map(x => x.round), [1]);
  // 늦게 온 옛 화면의 풀기와 닫기는 차례가 달라 받지 않는다. 70개는 언 채로 정산을 기다린다
  assert.deepEqual(s.billing.unfreezePay(id, 10, 1000, 0, D, '옛 화면에서 10개 빼고 풀기'), { ok: false, code: 'CHANGED' });
  assert.deepEqual(s.billing.closeFrozen(id, 1000, 0, D, '옛 화면에서 닫기'), { ok: false, code: 'CHANGED' });
  assert.deepEqual([s.credits.payInfo(A, id).stuck, s.credits.payInfo(A, id).left], [70, 0]);
  // 지금 차례로 닫으면 닫히고, 같은 요청이 다시 와도 앞 결과를 돌려준다
  assert.deepEqual(s.billing.closeFrozen(id, 1000, 1, D, '계정 지우기 정산'), { ok: true, n: 70 });
  assert.deepEqual(s.billing.closeFrozen(id, 1000, 1, D, '계정 지우기 정산'), { ok: true, n: 70, again: true });
  assert.equal(s.credits.payInfo(A, id).stuck, 0);
});

test('[1218d GE4] 다른 결제를 기다리는 계정의 충전 환불은 결제사를 조회하지 않고 기다리라고 답한다', async t => {
  const s = setup(t);
  await s.join();
  await s.buy();
  const { id } = s.bought();
  const back = (await s.view()).credits.bought.find(x => x.pay === id).back;
  // 둘째 충전의 답을 잃어 그 결제를 기다리는 동안
  s.pg.replies.push('lost');
  await s.buy();
  assert.ok(s.row().open);
  // 결제사 조회가 끊겨 있어도 조회를 시도하지 않으니 확인 중이 아니라 기다림으로 답한다
  const gets = s.pg.gets.length;
  s.pg.outages = 1;
  const answer = await s.app('refund', { pay: id, won: back });
  assert.deepEqual([answer.ok, answer.code, s.pg.gets.length], [false, 'BUSY', gets]);
  s.pg.outages = 0;
  assert.equal(s.one(id).refund ?? null, null);
});

test('[1218d GE5] 같은 표와 같은 카드의 등록 둘이 겹쳐 앞 요청이 먼저 마치면, 카드 조회가 늦게 끝난 요청도 그 결과를 돌려준다', async t => {
  // 늦게 끝나는 조회는 포트원에 닿지 못했거나(unknown), 그사이 카드의 고객 번호가 다르게 보인다(other)
  for (const late of ['unknown', 'other']) {
    const s = setup(t), key = randomUUID(), ticket = await s.ticket(), tick = () => new Promise(done => setImmediate(done));
    s.pg.cards.set(key, { user: A, ...newest(env) });
    let first, second;
    s.pg.cardGate = new Promise(done => { first = done; });
    const one = s.call(site + 'card', { version: 1, ticket, key });
    await tick();
    s.pg.cardGate = new Promise(done => { second = done; });
    const two = s.call(site + 'card', { version: 1, ticket, key });
    await tick();
    s.pg.cardGate = null;
    first();
    const early = await one;
    assert.deepEqual([early.status, early.data.state], [200, 'done'], late);
    if (late === 'unknown') s.pg.cardOutages = 1;
    else s.pg.cards.get(key).customer = 'someone-else';
    second();
    const slow = await two;
    assert.deepEqual([slow.status, slow.data.state, slow.data.card], [200, 'done', early.data.card], late);
    assert.deepEqual([s.pg.charges.length, s.issues('CARD_MISMATCH').length], [1, 0], late);
  }
});

test('[1218d GE6] 환불 끝과 기록 없음 닫기에서 설정 벌을 찾지 못하면 그 결제를 사람이 볼 목록에 올린다', async t => {
  const s = setup(t);
  await s.join();
  s.pg.refunds.push('decline', 'decline', 'decline');
  assert.equal((await s.app('quit', { back: (await s.view()).quote.quit.back })).ok, true);
  const id = s.pay(A)[0].id;
  await s.run(hour);
  await s.run(day);
  await s.run(day);
  assert.equal(s.one(id).refund.state, 'stuck');
  // 가입 결제를 기다리다 기록 없이 남은 다른 계정의 결제
  s.pg.replies.push('lost');
  assert.equal((await s.join(basic, D)).state, 'waiting');
  const asked = s.row(D).open.pay;
  s.time += 10 * minute;
  // 그 결제들이 쓴 벌의 채널 열쇠가 바뀌어 벌을 찾지 못한다(끝난 구독의 환불은 매일 대조에서 빠진다)
  s.boot({ ...env, SOLIO_PLAN_TEST_CHANNEL_KEY: SET[1].channel });
  assert.deepEqual(await s.billing.refundDone(id, D, '포트원에서 돌려줌'), { ok: false, code: 'CHANNEL' });
  assert.deepEqual(await s.billing.closeMissing(asked, D, '기록 없음'), { ok: false, code: 'CHANNEL' });
  assert.deepEqual(s.issues('CHANNEL').map(x => x.pay).sort(), [asked, id].sort());
  // 다시 눌러도 줄은 하나다
  await s.billing.refundDone(id, D, '포트원에서 돌려줌');
  assert.equal(s.issues('CHANNEL').filter(x => x.pay === id).length, 1);
});

test('채널 종류가 설정과 다르면 그 벌을 닫고, 새 번호의 벌을 더할 때까지 이용표를 만들지 않는다', async t => {
  const s = setup(t), ticket = await s.ticket(), key = randomUUID();
  s.pg.cards.set(key, { user: A, ...newest(env), type: 'LIVE' });
  assert.equal((await s.page('card', ticket, key)).state, 'later');
  assert.deepEqual([s.issues('CONFIG').map(x => x.set), s.pg.charges.length], [[1], 0]);
  s.boot();
  await s.run(day);
  assert.equal((await s.app('ticket', basic)).code, 'LATER');
  s.boot(withSet(env, 2, SET[1]));
  assert.equal((await s.join()).state, 'done');
  assert.equal(s.row().card.set, 2);
  // 열어 둔 시간이 지난 표로 온 카드는 채널 종류가 달라 보여도 벌을 닫지 않고 그 표만 닫는다
  const late = setup(t), old = await late.ticket(), odd = randomUUID();
  late.pg.cards.set(odd, { user: A, ...newest(env), type: 'LIVE' });
  late.time += B.ticketMs + minute;
  assert.equal((await late.page('card', old, odd)).state, 'closed');
  assert.deepEqual([late.issues('CONFIG').length, late.pg.charges.length], [0, 0]);
  assert.equal((await late.join()).state, 'done');
  // [1218d GG6] 살아 있는 표로 카드 조회를 시작했어도 조회하는 사이 열어 둔 시간이 지나면, 거래에서 다시 본 시각으로 그 표만 닫고 벌은 닫지 않는다
  const slow = setup(t), live = await slow.ticket(), strange = randomUUID();
  slow.pg.cards.set(strange, { user: A, ...newest(env), type: 'LIVE' });
  let release;
  slow.pg.cardGate = new Promise(done => { release = done; });
  const pending = slow.page('card', live, strange);
  await new Promise(done => setImmediate(done));
  slow.time += B.ticketMs + minute;
  slow.pg.cardGate = null;
  release();
  assert.equal((await pending).state, 'closed');
  assert.deepEqual([slow.issues('CONFIG').length, slow.pg.charges.length], [0, 0]);
  assert.equal((await slow.join()).state, 'done');
});

test('우리 설정 탓으로 멈춘 한 시간에는 새로 드는 창을 열지 않고 카드 바꾸기만 받는다', async t => {
  const s = setup(t), waiting = await s.ticket(basic, D);
  await s.join();
  s.pg.replies.push('ours');
  assert.equal((await s.buy()).code, 'LATER');
  assert.equal((await s.app('ticket', basic, D)).code, 'LATER');
  assert.equal((await s.page('open', waiting)).state, 'later');
  const paused = randomUUID();
  assert.equal((await s.card(waiting, D, paused)).state, 'later');
  assert.equal((await s.card(await s.ticket({ for: 'card' }))).state, 'done');
  assert.equal(s.pg.charges.length, 2);
  await s.run(hour);
  // 멈춘 동안 받은 카드는 거두지 않고 지운다
  assert.deepEqual([s.pg.deleted.includes(paused), s.pg.cards.has(paused)], [true, false]);
  assert.equal((await s.join(basic, D)).state, 'done');
});

test('결제한 벌이 설정에서 사라지면 보내지 않은 결제는 닫고, 보낸 결제는 사람에게 알리고 기다린다', async t => {
  for (const sent of [false, true]) {
    const s = setup(t), ticket = await s.ticket(), original = s.store.put.bind(s.store), key = randomUUID();
    s.pg.cards.set(key, { user: A, ...newest(env) });
    if (sent) s.pg.replies.push('lost');
    else s.store.put = (kind, id, row) => {
      if (kind === 'solioPayments' && row.sentAt) throw Error();
      return original(kind, id, row);
    };
    assert.equal((await s.call(site + 'card', { version: 1, ticket, key })).status, sent ? 200 : 503);
    s.store.put = original;
    s.boot(withSet({ SOLIO_PLAN_TEST_OPEN: open, SOLIO_PLAN_TEST_ACCOUNTS: env.SOLIO_PLAN_TEST_ACCOUNTS }, 2, SET[1]));
    await s.run(10 * minute);
    const [p] = s.pay();
    assert.deepEqual([p.state, p.code, !!s.row().open, s.pg.charges.length], sent ? ['asked', '', true, 1] : ['failed', 'CLOSED', false, 0]);
    assert.ok(s.issues('CHANNEL').length);
  }
});

test('다 쓴 충전 결제도 기한 안에는 밖에서 취소됐는지 본다', async t => {
  const s = setup(t);
  await s.join();
  await s.buy();
  const { id } = s.bought();
  assert.equal(s.credits.hold(A, { id: 'scene-1', what: 'scene', n: 100, only: 'bought' }).ok, true);
  assert.equal(s.credits.settle(A, { id: 'scene-1', used: 100 }).ok, true);
  // 다 써서 남은 수도 잡힌 수도 0인 결제다
  assert.deepEqual((({ left, held }) => [left, held])(s.credits.payInfo(A, id)), [0, 0]);
  s.pg.external(id, 10000);
  await s.run(day);
  assert.deepEqual([s.one(id).outside, s.issues('OUTSIDE').length], [10000, 1]);
});

test('결제일 오전 열 시가 지나면 예약을 바꾸지 못하고 걸어 둔 끊기 예약을 그대로 지킨다', async t => {
  const s = setup(t);
  await s.join();
  assert.equal((await s.app('stop')).ok, true);
  s.time = s.row().period.until;
  assert.equal((await s.app('up', { won: B.won.ultra, terms })).code, 'BUSY');
  assert.equal((await s.app('down', { won: B.won.basic, terms })).code, 'BUSY');
  assert.equal((await s.app('keep')).code, 'BUSY');
  await s.billing.tick();
  assert.deepEqual([s.row().state, s.row().why, s.pg.charges.length], ['ended', 'stop', 1]);
});

test('환불이 되고 답만 끊기거나 요청 중이면 다시 보내지 않고, 보내기 직전에 남의 취소가 보이면 사람에게 넘긴다', async t => {
  for (const reply of ['paidLost', 'wait', 'decline']) {
    const s = setup(t);
    await s.join();
    const { pay: id } = s.row().period;
    s.pg.refunds.push(reply);
    assert.equal((await s.app('quit', { back: B.won.basic })).ok, true);
    assert.equal(s.one(id).refund.state, reply === 'decline' ? 'made' : 'asked');
    if (reply === 'decline') s.pg.external(id, 1000);
    for (const ms of [minute, 10 * minute, hour, day]) await s.run(ms);
    assert.equal(s.pg.cancels.length, 1, reply);
    if (reply === 'wait') {
      assert.equal(s.one(id).refund.state, 'asked');
      const p = s.pg.records.get(id);
      p.cancellations[0].status = 'SUCCEEDED';
      p.amount.cancelled = B.won.basic;
      p.status = 'CANCELLED';
      await s.run(minute);
    }
    assert.equal(s.one(id).refund.state, reply === 'decline' ? 'check' : 'done', reply);
    assert.equal(s.issues('CHECK').length, reply === 'decline' ? 1 : 0);
  }
});

test('일부가 밖에서 취소된 구독을 끊으면 구독은 끝나고 환불은 사람이 확인한 뒤에 나간다', async t => {
  const s = setup(t);
  await s.join();
  const { pay: id } = s.row().period;
  s.pg.external(id, 5000);
  await s.run(day);
  const { back } = (await s.view()).quote.quit;
  // 가입 다음 날이라 전액을 돌려줄 날이지만 밖에서 취소된 5,000원은 빼고 돌려준다
  assert.equal(back, B.won.basic - 5000);
  assert.equal((await s.app('quit', { back })).ok, true);
  await s.run(day);
  assert.deepEqual([s.row().state, s.one(id).refund.state, s.one(id).refund.amount, s.pg.cancels.length, (await s.view()).checking],
    ['ended', 'check', B.won.basic - 5000, 0, B.won.basic - 5000]);
});

test('남의 고객 번호가 붙은 카드와 남의 결제 번호는 받지 않고 양쪽 다 그대로 둔다', async t => {
  const s = setup(t), ticket = await s.ticket(), key = randomUUID();
  await s.join(basic, D);
  await s.buy({}, D);
  s.pg.cards.set(key, { user: D, ...newest(env) });
  // [1218d GG9] D의 장부는 D의 카드가 A의 표로 오기 전에 적어 두고, 그 요청이 D의 카드와 결제와 지갑을 건드리지 않았는지 본다
  const untouched = JSON.stringify([s.row(D), s.pay(D), s.credits.view(D)]);
  assert.equal((await s.page('card', ticket, key)).state, 'unverified');
  assert.equal(JSON.stringify([s.row(D), s.pay(D), s.credits.view(D)]), untouched);
  await s.run(minute);
  assert.deepEqual([s.row()?.card ?? null, s.pay(A).length, s.pg.cards.has(key), s.pg.deleted.length], [null, 0, true, 0]);
  await s.join();
  const before = JSON.stringify([s.row(D), s.pay(D), s.credits.view(D)]);
  assert.equal((await s.app('refund', { pay: s.bought(D).id, won: 10000 })).code, 'NONE');
  assert.equal((await s.app('quit', { pay: s.row(D).period.pay, back: B.won.basic })).code, 'CHANGED');
  assert.equal(JSON.stringify([s.row(D), s.pay(D), s.credits.view(D)]), before);
  assert.deepEqual([s.row().state, s.pg.cancels.length], ['active', 0]);
});

test('울트라에서 기본으로 내리기로 한 달이 거절되면 저절로 다시 거둘 때도 카드를 바꿀 때도 기본 값으로 거둔다', async t => {
  for (const how of ['auto', 'card']) {
    const s = setup(t);
    await s.join(ultra);
    assert.equal((await s.app('down', { won: B.won.basic, terms })).ok, true);
    s.pg.replies.push('decline');
    await s.due();
    assert.deepEqual([s.row().state, s.seats()], ['late', 1]);
    if (how === 'auto') await s.at(atHour('2027-03-01', 10));
    else assert.equal((await s.card(await s.ticket({ for: 'card' }))).state, 'done');
    assert.deepEqual(s.pg.charges.map(c => c.won), [B.won.ultra, B.won.basic, B.won.basic], how);
    assert.deepEqual([s.row().plan, s.row().next, s.seats(), s.credits.view(A).left], ['basic', null, 0, 100], how);
  }
});

test('답을 잃은 뒤 판매가 닫히면 다시 보내지 않고 조회만 이어 간다', async t => {
  // 시험 계정에서 빠진 때와, 계정은 그대로인데 판매를 여는 글이 바뀐 때
  const out = { SOLIO_PLAN_TEST_ACCOUNTS: planMark(D) }, shut = { SOLIO_PLAN_TEST_OPEN: open + '-off' };
  for (const [reply, closed] of [['lost', out], ['busy', out], ['lost', shut]]) {
    const s = setup(t);
    s.pg.replies.push(reply);
    assert.equal((await s.join()).state, 'waiting');
    s.boot({ ...env, ...closed });
    // [1218d GG10] 닫힌 뒤에도 두 차례(10분째, 한 시간 뒤) 저마다 그 결제를 조회한다. 합만 보면 한 차례에 몰아 묻고 멈춰도 지나간다
    const id = s.pay()[0].id, looked = () => s.pg.gets.filter(x => x === id).length, asked = looked();
    await s.run(10 * minute);
    const first = looked();
    await s.run(hour);
    assert.deepEqual([first > asked, looked() > first], [true, true], reply + ' ' + Object.keys(closed));
    assert.deepEqual([s.pg.charges.length, s.row().open.pay, s.pay()[0].state], [1, s.pay()[0].id, 'asked'], reply + ' ' + Object.keys(closed));
  }
});

test('카드 바꾸기는 카드가 바뀌었는지와 밀린 요금의 결과를 따로 알리고 새 카드로 이어 간다', async t => {
  const only = ({ state, swapped, until, again, last }) => ({ state, swapped, until, again, last });
  // 밀린 구독이 지금 쓰는 카드를 새 카드 바꾸기 표로 다시 보내면 바꾸지도, 밀린 달을 따로 거두지도 않고 표를 닫는다
  const same = setup(t), used = randomUUID();
  assert.equal((await same.card(await same.ticket(), A, used)).state, 'done');
  same.pg.replies.push('decline');
  await same.due();
  assert.equal(same.row().state, 'late');
  const tried = same.pg.charges.length, mark = same.row().card.mark, again = await same.ticket({ for: 'card' });
  assert.deepEqual(only(await same.card(again, A, used)), { state: 'closed', swapped: false, until: '', again: '', last: '' });
  assert.deepEqual([same.pg.charges.length, same.row().card.mark, same.row().state], [tried, mark, 'late']);
  assert.equal((await same.page('look', again)).state, 'closed');
  await same.run(minute);
  assert.equal(same.pg.deleted.includes(used), false, '쓰는 카드는 지우지 않는다');
  const calm = setup(t);
  await calm.join();
  assert.equal((await calm.app('forget')).code, 'USED');
  const old = calm.row().card.mark, shut = await calm.ticket({ for: 'card' }), fresh = randomUUID();
  assert.deepEqual(only(await calm.card(await calm.ticket({ for: 'card' }), A, fresh)), { state: 'done', swapped: true, until: '', again: '', last: '' });
  assert.notEqual(calm.row().card.mark, old);
  assert.deepEqual(only(await calm.card(shut)), { state: 'closed', swapped: false, until: '', again: '', last: '' });
  await calm.run(minute);
  // 바꾸기 전 카드와 닫힌 표에 온 카드만 지우고 새 카드는 남긴다
  assert.deepEqual([calm.pg.deleted.length, calm.pg.deleted.includes(fresh), calm.pg.cards.has(fresh)], [2, false, true]);
  const left = { again: '2027-03-01', last: '2027-03-03' };
  for (const [reply, expect, state] of [
    ['', { state: 'done', swapped: true, until: '2027-03-31', again: '', last: '' }, 'active'],
    ['decline', { state: 'declined', swapped: true, until: '', ...left }, 'late'],
    ['ours', { state: 'later', swapped: true, until: '', ...left }, 'late'],
    ['closed', { state: 'later', swapped: true, until: '', ...left }, 'late'],
  ]) {
    const s = setup(t);
    await s.join();
    s.pg.replies.push('decline');
    await s.due();
    assert.equal((await s.app('forget')).code, 'USED');
    const before = s.row().card.mark, ticket = await s.ticket({ for: 'card' }), sent = s.pg.charges.length, key = randomUUID();
    if (reply === 'closed') s.boot({ ...env, SOLIO_PLAN_TEST_ACCOUNTS: planMark(D) });
    else if (reply) s.pg.replies.push(reply);
    assert.deepEqual(only(await s.card(ticket, A, key)), expect, reply);
    if (reply !== 'closed') assert.equal(s.pg.charges.at(-1).billingKey, key, reply);
    assert.deepEqual(only(await s.page('look', ticket)), expect, reply);
    assert.deepEqual([s.row().state, s.pg.charges.length - sent], [state, reply === 'closed' ? 0 : 1], reply);
    assert.notEqual(s.row().card.mark, before, reply);
    await s.run(minute);
    assert.deepEqual([s.pg.deleted.length, s.pg.deleted.includes(key), s.pg.cards.has(key)], [1, false, true], reply);
  }
});

test('이용표 하나에는 처음 받은 카드만 쓰고, 포트원에 닿지 못했을 때는 같은 카드만 다시 받는다', async t => {
  const s = setup(t), ticket = await s.ticket(), key = randomUUID(), other = randomUUID();
  for (const k of [key, other]) s.pg.cards.set(k, { user: A, ...newest(env) });
  // 처음 받은 카드를 결제사에 확인하는 동안은 연 쪽과 묻는 쪽 모두 기다림으로 본다
  const gate = Promise.withResolvers();
  s.pg.cardGate = gate.promise;
  const first = s.call(site + 'card', { version: 1, ticket, key });
  await new Promise(done => setImmediate(done));
  assert.deepEqual([(await s.page('open', ticket)).state, (await s.page('look', ticket)).state], ['waiting', 'waiting']);
  s.pg.cardOutages = 1;
  gate.resolve();
  s.pg.cardGate = null;
  assert.equal((await first).status, 503);
  // 확인이 끊긴 뒤에는 같은 카드만 다시 받는다: 카드를 들고 묻는 쪽은 준비, 카드 없이 새로 연 쪽은 닫힘
  assert.deepEqual([(await s.page('open', ticket)).state, (await s.page('look', ticket)).state], ['closed', 'ready']);
  assert.equal((await s.page('card', ticket, other)).state, 'closed');
  assert.equal((await s.page('card', ticket, key)).state, 'done');
  assert.equal((await s.page('look', ticket)).state, 'done');
  await s.run(minute);
  assert.deepEqual([s.pg.deleted, s.pg.charges.length], [[other], 1]);
  // 확인되지 않은 카드는 표를 닫는다. 같은 표로 다른 카드를 받지 않는다.
  const next = await s.ticket(basic, D);
  assert.equal((await s.page('card', next, 'not-issued-key')).state, 'unverified');
  assert.equal((await s.card(next, D)).state, 'closed');
  assert.equal((await s.page('look', next)).state, 'unverified');
  assert.equal(s.pg.charges.length, 1);
});

test('닫히거나 지난 이용표로는 그 뒤에 등록한 카드를 보지 못한다', async t => {
  const s = setup(t), first = await s.ticket();
  await s.join();
  const blank = page => [page.state, page.card, page.until, page.fullUntil, 'issue' in page];
  // 묻는 쪽(look)은 연 쪽과 따로 답하니 둘 다 본다
  const looked = page => [page.state, page.card, page.until];
  assert.deepEqual(blank(await s.page('open', first)), ['closed', null, '', '', false]);
  assert.deepEqual(looked(await s.page('look', first)), ['closed', null, '']);
  const swap = await s.ticket({ for: 'card' });
  assert.deepEqual((await s.page('open', swap)).card, { name: '시험카드', last4: '4321' });
  await s.run(15 * minute);
  assert.deepEqual(blank(await s.page('open', swap)), ['expired', null, '', '', false]);
  assert.deepEqual(looked(await s.page('look', swap)), ['expired', null, '']);
  // 지난 뒤에 다른 표로 새 카드를 넣어도 지난 표에는 그 카드가 보이지 않는다(새 표를 만들면 지난 표는 닫힌다)
  assert.equal((await s.card(await s.ticket({ for: 'card' }), A)).state, 'done');
  assert.deepEqual(blank(await s.page('open', swap)), ['closed', null, '', '', false]);
  assert.deepEqual(looked(await s.page('look', swap)), ['closed', null, '']);
});

// 실제 HTTP 파서에 요청을 넘기되 바깥 포트는 열지 않는다.
async function post(server, path, input, headers = {}) {
  const parts = [], done = Promise.withResolvers();
  const socket = new Duplex({ read() {}, write(chunk, encoding, callback) { parts.push(chunk); callback(); } });
  socket.once('finish', done.resolve);
  socket.once('error', done.reject);
  server.emit('connection', socket);
  const raw = input ? JSON.stringify(input) : '';
  const head = { Host: 'company.example.test', 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(raw),
    Connection: 'close', ...headers };
  socket.push((input ? 'POST ' : 'GET ') + path + ' HTTP/1.1\r\n' + Object.entries(head).map(([k, v]) => k + ': ' + v).join('\r\n') + '\r\n\r\n' + raw);
  await done.promise;
  socket.destroy();
  const [meta, body] = Buffer.concat(parts).toString().split('\r\n\r\n');
  const cookies = [...meta.matchAll(/^set-cookie: ([^;]+)/gim)].map(m => m[1]);
  return { status: Number(meta.split(' ')[1]), data: body ? JSON.parse(body) : null, cookies };
}

test('회사 서버가 요금제 길, 솔리오 일의 요금제, 관리자 처리를 잇고 1분마다 한 차례만 돌며 멈출 때 진행 중인 차례를 기다린다', async t => {
  const { createCompanyApp } = await import('./server.mjs');
  const { NATIVE_ENTRY_IDENTITY } = await import('./entry-destinations.mjs');
  const { sealPack } = await import('./solio-work-pack.mjs');
  const { SOLIO_WORK_PATH } = await import('./solio-work.mjs');
  const directory = mkdtempSync(join(tmpdir(), 'solio-plan-server-'));
  const base = 'https://company.example.test', issuer = NATIVE_ENTRY_IDENTITY.issuer;
  const config = { issuer, accountApiUrl: issuer + '/functions/v1/synk-account', publishableKey: 'sb_publishable_synthetic_fixture',
    clientId: 'customer-browser-fixture', redirectUri: base + '/api/customer/synk-id/callback' };
  const session = randomUUID();
  const token = 'synthetic.' + Buffer.from(JSON.stringify({ iss: issuer + '/auth/v1', client_id: NATIVE_ENTRY_IDENTITY.clientId,
    sub: A, session_id: session, iat: start / 1000 - 1, exp: start / 1000 + 3600 })).toString('base64url') + '.fixture';
  const identity = async (url, init) => init.headers.Authorization === 'Bearer ' + token
    ? Response.json({ ok: true, account: { synk_user_id: A, status: 'active' },
      sessions: [{ id: session, current: true, revoked: false, product: 'platform' }] }) : error('AUTH_REQUIRED', 401);
  // hold가 있으면 결제 차례의 끝(sweep)이 그 약속이 풀릴 때까지 기다린다. 도는 차례를 붙잡아 두고 겹친 타이머와 멈추기를 본다
  const pg = portone(() => start);
  let hold = null;
  const adminNow = Date.now(), loginConfig = { ...config, issuer: 'https://login.example.test', clientId: 'messenger-browser' };
  const loginFetch = async url => String(url).endsWith('/oauth/token') ? Response.json({ access_token: 'synthetic-session-token' })
    : Response.json({ ok: true, bound: true, loginAt: new Date(adminNow).toISOString() });
  const packKey = randomBytes(32).toString('base64');
  const job = { quota: 'run', models: ['haiku', 'luna', 'deepseek'], system: 'sample', user: 'sample{{today}}|{{store}}|{{doc}}',
    input: { store: 80, doc: 100 }, out: 100, effort: { luna: 'low', haiku: 'low' },
    schema: { type: 'object', additionalProperties: false, properties: { x: { type: 'string' } }, required: ['x'] },
    check: { kind: 'text', plain: ['x'], must: ['x'], lens: { x: 30 } } };
  let timer, scene, calls = 0, stopped = false;
  const interval = globalThis.setInterval;
  t.mock.method(globalThis, 'setInterval', (fn, ms, ...args) => {
    // 요금제 타이머(60초)는 저절로 돌지 않는 손잡이를 돌려주고 시험이 직접 부른다. 시험이 늦게 돌아도 실제 타이머가 차례를 끼워 넣지 않는다.
    // 서버가 멈출 때 이 손잡이를 지우는지는 끝에서 본다
    if (fn.name === 'reconcilePlans') {
      timer = { fn, ms, handle: interval(() => {}, 2 ** 31 - 1) };
      timer.handle.unref();
      return timer.handle;
    }
    // 장면 타이머(10초)도 저절로 돌지 않는 손잡이를 돌려주고 시험이 직접 부른다. 서버가 멈출 때 이 손잡이도 지우는지 끝에서 본다
    if (String(fn).includes('runScenes')) {
      scene = { fn, ms, handle: interval(() => {}, 2 ** 31 - 1) };
      scene.handle.unref();
      return scene.handle;
    }
    return interval(fn, ms, ...args);
  });
  t.mock.method(globalThis, 'fetch', async () => { throw Error(); });
  const app = createCompanyApp({ dataDir: directory, messengerDataDir: join(directory, 'messenger'), origin: base,
    port: 0, host: '127.0.0.1', platformUrl: base + '/platform/', channelCollectionEnabled: false,
    workNotificationsEnabled: false, deviceNotificationsEnabled: false, synkIdentityConfig: loginConfig, teachingConfig: null,
    // 매니저 토큰은 관리자와 다른 SYNK ID로 확인된다(한 SYNK ID는 회사 계정 하나에만 이어진다).
    // [1218d GG12] 가짜 인증기는 시험이 건넨 두 토큰만 알아본다. 다른 값(인가 코드, 빈 값, 오타)이 넘어오면 SYNK ID가 거절한 것처럼 401로 답한다
    synkIdentityNow: () => adminNow, synkIdentityVerifier: async token => {
      const id = new Map([['synthetic-session-token', D], ['synthetic-manager-token', users[2]]]).get(token);
      if (!id) throw Object.assign(Error(), { status: 401 });
      return { synkUserId: id, expiresAt: adminNow + hour };
    },
    synkIdentityFetch: loginFetch,
    solioWorkEnv: { SOLIO_WORK_OPEN: 'open-to-every-synk-member', SOLIO_WORK_PACK_KEY: packKey, SOLIO_WORK_DEEPSEEK_API_KEY: 'synthetic-fixture' },
    solioWorkPack: sealPack({ v: 1, jobs: { n1: job } }, packKey),
    synkCustomerIdentityConfig: config, synkCustomerIdentityFetch: identity, synkEntryIdentityFetch: identity,
    synkCustomerIdentityNow: () => start, messengerIdentityLinks: [], solioStarterEnv: {}, bookStoreEnv: {},
    messengerDriveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) },
    solioPlanEnv: env, solioPlanFetcher: pg.fetcher, solioPlanSweep: async () => { calls++; if (hold) await hold.promise; },
    clock: () => new Date(start).toISOString() });
  t.after(async () => {
    hold?.resolve();
    await app.stop();
    rmSync(directory, { recursive: true, force: true });
  });
  t.mock.method(app.server, 'listen', function () { this.emit('listening'); return this; });
  await app.start();
  await app.waitForIdle();
  assert.equal(app.store.secret('solio-gift-salt').length, 64);
  assert.equal(calls, 1);
  assert.equal(timer.ms, 60000);
  // 장면 차례는 10초 타이머와 결제 차례의 끝(8-10)에서 돈다. 쉴 때 기다리기는 도는 차례만 기다리고 새 차례를 열지 않는다
  assert.equal(scene.ms, 10000);
  let scans = 0;
  const all = app.store.all;
  app.store.all = function (kind, ...rest) {
    if (kind === 'solioScenesLive') scans++;
    return all.call(this, kind, ...rest);
  };
  await app.waitForIdle();
  assert.equal(scans, 0);
  scene.fn();
  await app.waitForIdle();
  assert.equal(scans, 1);
  const state = { version: 1, op: 'state' };
  assert.equal((await post(app.server, appPath, state)).data.error.code, 'AUTH_REQUIRED');
  const auth = { Authorization: 'Bearer ' + token };
  const result = await post(app.server, appPath, { version: 1, op: 'ticket', ...basic }, auth);
  const ticket = new URL(result.data.link).hash.slice(1);
  const key = randomUUID();
  pg.cards.set(key, { user: A, ...newest(env) });
  assert.equal((await post(app.server, site + 'card', { version: 1, ticket, key }, { Origin: origin })).data.state, 'done');
  assert.equal((await post(app.server, appPath, state, auth)).data.state.plan, 'basic');
  const work = await post(app.server, SOLIO_WORK_PATH, { version: 1, op: 'status', level: 3 }, auth);
  assert.deepEqual([work.data.plan, work.data.level], ['basic', 2]);
  assert.equal((await post(app.server, '/api/admin/solio-money', { op: 'list' }, { Origin: base })).status, 403);
  const password = 'fictional-setup-password';
  const manager = app.store.createUser({ name: '매니저', email: 'manager@demo.test', role: 'manager', password });
  const staffCookie = app.store.mint('session', manager.id, { csrfToken: 'test-csrf' }, 10);
  const staff = { Origin: base, Cookie: 'synk_company_session=' + staffCookie, 'X-CSRF-Token': 'test-csrf' };
  const denied = await post(app.server, '/api/admin/solio-money', { op: 'list' }, staff);
  assert.deepEqual([denied.status, 'issues' in (denied.data || {})], [403, false]);
  const admin = app.store.createUser({ name: '관리자', email: 'admin@demo.test', role: 'admin', password });
  const cookie = app.store.mint('session', admin.id, { csrfToken: 'test-csrf' }, 10);
  const local = { Origin: base, Cookie: 'synk_company_session=' + cookie, 'X-CSRF-Token': 'test-csrf' };
  assert.equal((await post(app.server, '/api/admin/solio-money', { op: 'list' }, local)).data.code, 'SYNK_LOGIN_REQUIRED');
  // 회사 세션 쿠키와 CSRF 값을 이어 받으며 보내는 손님. 관리자와 매니저가 저마다 하나씩 쓴다
  const client = own => {
    const jar = new Map([['synk_company_session', own]]);
    let csrf = 'test-csrf';
    return async (path, input, headers) => {
      const cookie = [...jar].map(([k, v]) => k + '=' + v).join('; ');
      const result = await post(app.server, path, input, { Cookie: cookie, Origin: base, 'X-CSRF-Token': csrf, ...headers });
      for (const item of result.cookies) {
        const [name, value] = item.split('=');
        jar.set(name, value);
      }
      if (result.data?.csrfToken) csrf = result.data.csrfToken;
      return result;
    };
  };
  const request = client(cookie);
  const list = { op: 'list' }, path = '/api/admin/solio-money';
  const link = await request('/api/synk-id/challenge', { action: 'link', currentPassword: password, confirm: true });
  assert.equal(link.status, 200);
  const linked = await request('/api/synk-id/exchange', { challenge: link.data.challenge, confirm: true }, { Authorization: 'Bearer synthetic-session-token' });
  assert.equal(linked.status, 200);
  // 관리자 처리를 실제 결제로 보려고 충전 하나를 먼저 거둔다
  const cardTag = (await post(app.server, appPath, { version: 1, op: 'state' }, auth)).data.state.card.tag;
  assert.equal((await post(app.server, appPath, { version: 1, op: 'buy', ...pack, ask: randomUUID(), card: cardTag }, auth)).data.ok, true);
  const charged = app.store.all('solioPayments').find(p => p.why === 'credits' && p.state === 'paid').id;
  // 따로 얼려 관리자가 닫아 볼 충전도 하나 더 거둔다(아래 「우리 설정 탓」 뒤에는 시계가 멈춰 있어 새로 거두지 못한다)
  assert.equal((await post(app.server, appPath, { version: 1, op: 'buy', ...pack, ask: randomUUID(), card: cardTag }, auth)).data.ok, true);
  const spare = app.store.all('solioPayments').find(p => p.why === 'credits' && p.state === 'paid' && p.id !== charged).id;
  pg.replies.push('ours');
  const shown = await post(app.server, appPath, { version: 1, op: 'state' }, auth);
  await post(app.server, appPath, { version: 1, op: 'buy', ...pack, ask: randomUUID(), card: shown.data.state.card.tag }, auth);
  assert.equal((await request(path, list, { 'X-CSRF-Token': 'bad' })).status, 403);
  const queue = await request(path, list);
  assert.equal(queue.status, 200);
  assert.deepEqual(queue.data.issues.map(x => x.why), ['CONFIG']);
  // 화면이 다른 판매 설정의 줄을 가려내도록 지금 설정이 함께 온다
  assert.deepEqual([queue.data.mode, queue.data.issues[0].mode], ['TEST', 'TEST']);
  assert.ok(!JSON.stringify(queue.data).includes(A));
  // SYNK ID 로그인까지 마친 매니저도 관리자가 아니라 목록을 보거나 처리하지 못하고, 장부는 그대로다.
  // 막힌 까닭이 SYNK ID 로그인이 아니라 관리자가 아니어서인지(SYNK_LOGIN_REQUIRED가 아님)도 본다
  const asManager = client(staffCookie);
  const managerLink = await asManager('/api/synk-id/challenge', { action: 'link', currentPassword: password, confirm: true });
  assert.equal(managerLink.status, 200);
  const managerLinked = await asManager('/api/synk-id/exchange', { challenge: managerLink.data.challenge, confirm: true },
    { Authorization: 'Bearer synthetic-manager-token' });
  assert.deepEqual([managerLinked.status, managerLinked.data.linked], [200, true]);
  const ledger = () => JSON.stringify([app.store.all('solioPayments'), app.store.all('solioPlans')]), kept = ledger();
  // [1218d GH1] 풀기, 환불 끝 적기, 기록 없음 닫기도 매니저에게는 관리자가 아니라서 막힌다(다시 로그인하라는 답으로 새지 않는다)
  for (const ask of [list, { op: 'done', id: queue.data.issues[0].id, note: '매니저가 닫음' }, { op: 'close', pay: charged, seen: 0, round: 0, note: '매니저가 닫음' },
    { op: 'unfreeze', pay: charged, less: 0, seen: 0, round: 0, note: '매니저가 풂' }, { op: 'refunded', pay: charged, note: '매니저가 적음' },
    { op: 'missing', pay: charged, note: '매니저가 닫음' }]) {
    const refused = await asManager(path, ask);
    assert.deepEqual([refused.status, refused.data?.code ?? null, 'issues' in (refused.data || {}), refused.data?.ok ?? null], [403, null, false, null], ask.op);
  }
  assert.deepEqual([ledger(), (await request(path, list)).data.issues], [kept, queue.data.issues]);
  const done = { op: 'done', id: queue.data.issues[0].id, note: '확인 완료' };
  assert.equal((await request(path, done)).data.code, 'REAUTH_REQUIRED');
  for (const ask of [{ op: 'close', pay: charged, seen: 0, round: 0, note: '확인' }, { op: 'unfreeze', pay: charged, less: 0, seen: 0, round: 0, note: '확인' },
    { op: 'refunded', pay: charged, note: '확인' }, { op: 'missing', pay: charged, note: '확인' }]) assert.equal((await request(path, ask)).data.code, 'REAUTH_REQUIRED', ask.op);
  for (const bad of [{ op: 'done', id: 'x', note: '' }, { op: 'list', extra: 1 }, { op: 'close', pay: 'nope', note: '' },
    { op: 'close', pay: 'sc-' + '0'.repeat(32) + '-1', note: '' }, { op: 'close', pay: 'sc-' + '0'.repeat(32) + '-1', seen: -1, round: 0, note: '' },
    // [1218d GC1] 닫기도 풀기 차례가 없거나 틀린 꼴이면 받지 않는다(옛 화면의 닫기가 새로 언 정산을 닫지 못하게)
    { op: 'close', pay: 'sc-' + '0'.repeat(32) + '-1', seen: 0, note: '' }, { op: 'close', pay: 'sc-' + '0'.repeat(32) + '-1', seen: 0, round: -1, note: '' },
    { op: 'unfreeze', pay: 'sc-' + '0'.repeat(32) + '-1', less: -1, seen: 0, round: 0, note: '' }, { op: 'unfreeze', pay: 'sc-' + '0'.repeat(32) + '-1', less: 0, round: 0, note: '' },
    { op: 'unfreeze', pay: 'sc-' + '0'.repeat(32) + '-1', less: 0, seen: 0, note: '' }, { op: 'unfreeze', pay: 'sc-' + '0'.repeat(32) + '-1', less: 0, seen: 0, round: -1, note: '' },
    { op: 'refunded', pay: 'sc-' + '0'.repeat(32) + '-1' },
    { op: 'missing', pay: 'sc-' + '0'.repeat(32) + '-1' }, { op: 'missing', pay: 'nope', note: '' }]) {
    assert.equal((await request(path, bad)).status, 400);
  }
  const login = await request('/api/synk-id/start', { action: 'login', returnTo: 'admin', expectedAccountId: D });
  const flow = new URL(login.data.authorizationUrl).searchParams.get('state');
  assert.equal((await request('/api/synk-id/callback?state=' + flow + '&code=sample-code')).status, 302);
  await request('/api/me');
  assert.equal((await request(path, done)).status, 200);
  assert.deepEqual((await request(path, list)).data.issues, []);
  assert.equal((await request(path, { op: 'done', id: 'f'.repeat(32), note: '' })).status, 404);
  for (const ask of [{ op: 'close', seen: 0, round: 0 }, { op: 'refunded' }, { op: 'missing' }]) {
    const none = await request(path, { ...ask, pay: 'sc-' + '0'.repeat(32) + '-1', note: '없는 결제' });
    assert.deepEqual([none.status, none.data.code], [404, 'NONE']);
  }
  const none = await request(path, { op: 'unfreeze', pay: 'so-' + '0'.repeat(32) + '-1-1', less: 0, seen: 0, round: 0, note: '없는 결제' });
  assert.deepEqual([none.status, none.data.code], [404, 'NONE']);
  // 기록 없음은 보낸 지 10분이 지나고 포트원에 기록이 없는 결제를 거둘 수 없음으로 닫고 기다림을 푼다
  const lost = 'sc-' + 'e'.repeat(32) + '-1', model = app.store.get('solioPayments', charged), plan = app.store.get('solioPlans', 'TEST:' + model.user);
  app.store.put('solioPayments', lost, { ...model, id: lost, sub: 'e'.repeat(32), state: 'asked', reply: 'unknown', code: '', paidAt: null,
    sentAt: start - 11 * minute, firstSentAt: start - 11 * minute, checkedAt: null, refund: null, outside: 0, seenAt: null, granted: null, ticket: null, previous: null });
  app.store.put('solioPlans', 'TEST:' + model.user, { ...plan, open: { pay: lost, why: 'credits', at: start - 11 * minute } });
  const missing = await request(path, { op: 'missing', pay: lost, note: '포트원에 기록이 없음을 확인함' });
  assert.deepEqual([missing.status, missing.data], [200, { ok: true }]);
  assert.deepEqual([app.store.get('solioPayments', lost).state, app.store.get('solioPayments', lost).code, app.store.get('solioPlans', 'TEST:' + model.user).open],
    ['failed', 'CLOSED', null]);
  // 실제 결제에도 관리자가 본 합과 뺄 수가 그대로 닿는다: 바깥 취소로 언 충전을 풀고, 확인 중인 환불을 끝낸다
  pg.external(charged, 3000);
  timer.fn();
  for (let i = 0; calls < 2 && i < 400; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(calls, 2);
  assert.equal(scans, 2, '결제 차례의 끝에서 장면 차례가 돈다');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual((await request(path, list)).data.issues.map(x => [x.why, x.pay, x.won, x.seen, x.round]), [['OUTSIDE', charged, 3000, 3000, 0]]);
  const moved = await request(path, { op: 'close', pay: charged, seen: 2999, round: 0, note: '본 합이 다름' });
  assert.deepEqual([moved.status, moved.data.code], [409, 'CHANGED']);
  // [1218d GH2] 풀기 차례(round)도 받은 그대로 넘긴다. 아직 오지 않은 차례(1)로 온 풀기와 닫기는 「바뀜」으로 돌려보내고 아무것도 풀거나 닫지 않는다
  for (const ask of [{ op: 'unfreeze', pay: charged, less: 30, seen: 3000, round: 1, note: '앞선 차례' }, { op: 'close', pay: charged, seen: 3000, round: 1, note: '앞선 차례' }]) {
    const ahead = await request(path, ask);
    assert.deepEqual([ahead.status, ahead.data.code], [409, 'CHANGED'], ask.op);
  }
  const freed = await request(path, { op: 'unfreeze', pay: charged, less: 30, seen: 3000, round: 0, note: '본인이 30개를 다시 씀' });
  assert.deepEqual([freed.status, freed.data], [200, { ok: true, n: 70, less: 30 }]);
  // 같은 요청이 다시 와도 앞 결과를 돌려주고 더 빼지 않는다
  const twice = await request(path, { op: 'unfreeze', pay: charged, less: 30, seen: 3000, round: 0, note: '본인이 30개를 다시 씀' });
  assert.deepEqual([twice.status, twice.data], [200, { ok: true, n: 70, less: 30, again: true }]);
  assert.equal((await post(app.server, appPath, { version: 1, op: 'refund', pay: charged, won: 7000 }, auth)).data.ok, true);
  const early = await request(path, { op: 'refunded', pay: charged, note: '아직 취소 전' });
  assert.deepEqual([early.status, early.data.code], [409, 'NOT_REFUNDED']);
  pg.external(charged, 7000, '관리자 취소');
  const settled = await request(path, { op: 'refunded', pay: charged, note: '포트원에서 남은 금액을 취소함' });
  assert.deepEqual([settled.status, settled.data], [200, { ok: true }]);
  assert.deepEqual((await request(path, list)).data.issues.map(x => x.why), []);
  // 따로 얼린 충전은 관리자가 본 바깥 취소 합 그대로 닫으면 남은 100개가 모두 닫히고, 그 바깥 취소 줄도 풀린다
  pg.external(spare, 1000);
  assert.equal((await post(app.server, appPath, { version: 1, op: 'refund', pay: spare, won: 9000 }, auth)).data.code, 'FROZEN');
  assert.deepEqual((await request(path, list)).data.issues.map(x => [x.why, x.pay, x.won, x.seen, x.round]), [['OUTSIDE', spare, 1000, 1000, 0]]);
  const shut = await request(path, { op: 'close', pay: spare, seen: 1000, round: 0, note: '바깥에서 나머지를 정리함' });
  assert.deepEqual([shut.status, shut.data], [200, { ok: true, n: 100 }]);
  const reader = createSolioCredits({ store: app.store, now: () => start, mode: planMode(env) || null, salt: app.store.secret('solio-gift-salt') });
  const gone = reader.payInfo(A, spare);
  assert.deepEqual([gone.lots, gone.live, gone.left, gone.stuck, gone.frozen], [1, 0, 0, 0, false]);
  assert.deepEqual((await request(path, list)).data.issues, []);
  // 심사도 같은 지갑을 쓴다. 크레딧 값이 보이고, 끝 알림 없이 기한이 지난 크레딧 심사 표는 1분 차례가 돌려준다(설계 9장)
  assert.equal((await post(app.server, '/api/native/solio/bizplan-review', { op: 'status' }, auth)).data.price, 50);
  // 장면은 만드는 쪽이 이어지기 전에는 닫혀 있다
  assert.deepEqual((({ ready, price }) => ({ ready, price }))((await post(app.server, '/api/native/solio/scenes', { op: 'status' }, auth)).data), { ready: false, price: 30 });
  // 가입 크레딧은 장면 만들기가 열린 뒤에만 준다. 닫힌 동안의 요청은 지갑에도, 지급 기록에도, PC 기록에도 아무것도 남기지 않는다
  const gifts = () => JSON.stringify([app.store.get('solioCredits', A), app.store.all('solioCreditLog'), app.store.all('solioGiftPcs'), app.store.all('solioGiftDays')]);
  const unopened = gifts();
  assert.equal((await post(app.server, '/api/native/solio/plan', { version: 1, op: 'gift', pc: 'ab'.repeat(32) }, auth)).data.code, 'CLOSED');
  assert.equal(gifts(), unopened);
  const wallet = createSolioCredits({ store: app.store, now: () => start - 2 * hour, mode: planMode(env) || null, salt: app.store.secret('solio-gift-salt') });
  const before = wallet.view(A);
  assert.ok(before.left >= 50, String(before.left));
  assert.equal(app.store.transaction(() => wallet.hold(A, { id: 'review:stale-ticket', what: 'review', n: 50, until: start - hour })).ok, true);
  assert.equal(wallet.view(A).held, before.held + 50);
  hold = Promise.withResolvers();
  timer.fn();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 3);
  assert.deepEqual([wallet.view(A).held, wallet.view(A).left], [before.held, before.left], '답을 돌려줄 표가 없으면 크레딧을 돌려준다');
  // 서버가 도는 동안 앞 차례가 끝나지 않았을 때 온 타이머는 새 차례를 열지 않고, 앞 차례가 끝난 뒤에 이어 돌리지도 않는다
  timer.fn();
  hold.resolve();
  await app.waitForIdle();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(calls, 3);
  // 멈출 때는 진행 중인 차례를 기다리고, 멈춘 뒤에는 새 차례를 열지 않는다
  hold = Promise.withResolvers();
  timer.fn();
  for (let i = 0; calls < 4 && i < 400; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(calls, 4);
  const stop = app.stop().then(() => { stopped = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stopped, false);
  hold.resolve();
  await stop;
  const scanned = scans;
  timer.fn();
  scene.fn();
  assert.deepEqual([calls, scans], [4, scanned]);
  // 서버가 멈추며 요금제 타이머와 장면 타이머를 모두 지운다
  assert.deepEqual([timer.handle._destroyed, scene.handle._destroyed], [true, true]);
  assert.deepEqual(pg.errors, []);
});

test('하루 한 번 맞춰 보기는 조회가 끊기면 다음 차례에 다시 보고, 포트원에 없는 결제는 권리를 두고 사람에게 넘긴다', async t => {
  const s = setup(t);
  await s.join();
  s.pg.outages = 1;
  await s.run(minute);
  assert.equal(s.logs.filter(x => x.event === 'solio-billing-row').length, 0);
  assert.equal(s.pay()[0].seenAt, null);
  s.pg.absent = true;
  await s.run(minute);
  assert.equal(s.issues('MISMATCH').length, 1);
  assert.deepEqual([s.row().state, s.billing.planOf(A)], ['active', 'basic']);
  // 없다는 답도 그날 본 것으로 적고, 다음 날 맞춰 보기가 실제로 다시 조회해 새 날짜를 적는다
  assert.equal(s.pay()[0].seenAt, s.time);
  s.pg.absent = false;
  const seenAt = s.time, gets = s.pg.gets.length;
  // 같은 한국 날짜에는 그날이 끝나는 23시 59분까지 몇 번 돌아도 이미 본 결제를 다시 조회하지 않는다
  await s.run(minute);
  await s.at(atHour('2027-02-01', 0) - minute);
  assert.deepEqual([s.pay()[0].seenAt, s.pg.gets.length, s.issues('MISMATCH').length], [seenAt, gets, 1]);
  // [1218d GH4] 날짜가 바뀐 2월 1일 0시에는 마지막 조회(1월 31일 낮)로부터 하루가 지나지 않았어도 바로 다시 조회한다
  await s.run(minute);
  assert.ok(s.time - seenAt < day);
  assert.deepEqual([s.pay()[0].seenAt, s.pg.gets.length], [s.time, gets + 1]);
});

test('화면이 본 예약과 지금 예약이 다르면 늦게 도착한 예약 요청은 받지 않는다', async t => {
  const s = setup(t);
  await s.join();
  const seen = await s.view();
  assert.equal((await s.app('stop')).ok, true);
  // 다른 기기가 앞서 본 화면(예약 없음)으로 보낸 올리기는 끊기 예약을 덮지 않는다
  assert.equal((await s.app('up', { won: B.won.ultra, terms, was: seen.nextTag })).code, 'CHANGED');
  assert.equal((await s.view()).next.do, 'stop');
  // 예약을 지웠다가 같은 종류로 다시 만들면(같은 밀리초라도) 앞 화면의 표식으로는 바꾸지 못한다
  const stopped = await s.view();
  assert.equal((await s.app('keep', { do: 'stop' })).ok, true);
  // 예약을 지워 다시 「없음」이 돼도 처음 본 화면(예약 없음)의 표식과는 다르다. 그 표식으로 늦게 온 올리기는 받지 않는다
  assert.equal(s.row().next, null);
  assert.notEqual((await s.view()).nextTag, seen.nextTag);
  assert.equal((await s.app('up', { won: B.won.ultra, terms, was: seen.nextTag })).code, 'CHANGED');
  assert.equal(s.row().next, null);
  assert.equal((await s.app('stop')).ok, true);
  assert.notEqual((await s.view()).nextTag, stopped.nextTag);
  assert.equal((await s.app('keep', { do: 'stop', was: stopped.nextTag })).code, 'CHANGED');
  assert.equal((await s.view()).next.do, 'stop');
  // 꼴이 다른 표식은 요청 자체를 받지 않는다
  assert.equal((await s.call(appPath, { version: 1, op: 'stop', pay: seen.pay, was: 'x' })).status, 400);
});

test('결제 답이 한 번이라도 장부와 어긋나 보였으면 기록이 사라져 보여도 같은 번호로 다시 보내지 않는다', async t => {
  // 총액만 다른 답과, 총액과 실제 결제액을 함께 바꿔 답 안의 금액은 맞고 장부 금액만 다른 답
  for (const [name, bump] of [['총액', p => p.amount.total++], ['총액과 결제액', p => { p.amount.total++; p.amount.paid++; }]]) {
    const s = setup(t);
    await s.join();
    const first = s.row().period.pay;
    s.pg.replies.push('paidLost');
    // 새 달 결제의 기록만 금액이 다르게 보인다(지금 기간의 결제는 장부와 맞다)
    s.pg.edit = p => p.id !== first && bump(p);
    await s.due();
    const id = s.row().open?.pay, sent = s.pg.charges.length;
    assert.deepEqual([s.one(id)?.state, s.one(id)?.odd, s.issues('MISMATCH').length], ['asked', true, 1], name);
    s.pg.edit = null;
    s.pg.absent = true;
    await s.run(11 * minute);
    await s.run(day);
    assert.equal(s.pg.charges.length, sent, '어긋난 답을 본 결제는 다시 보내지 않는다');
    s.pg.absent = false;
    await s.run(hour);
    assert.equal(s.one(id).state, 'paid', name);
  }
});

test('계정을 지울 때 지금 결제의 기록이 장부와 어긋나 보이면 권리를 그대로 두고 맞춰진 뒤에 마저 끝낸다', async t => {
  const s = setup(t);
  await s.join();
  s.pg.edit = p => p.amount.total++;
  s.billing.closeAccount(A);
  await s.run(minute);
  assert.deepEqual([s.row().state, !!s.row().closing, s.pg.cancels.length, s.issues('MISMATCH').length], ['active', true, 0, 1]);
  s.pg.edit = null;
  await s.run(minute);
  assert.deepEqual([s.row().state, s.row().why, s.row().closing, s.pg.cancels.length], ['ended', 'account', 0, 1]);
});

test('계정을 지울 때 앞 기간 크레딧으로 시작한 일도 끝나기를 기다린다', async t => {
  const s = setup(t);
  await s.join();
  assert.equal(s.credits.hold(A, { id: 'scene-1', what: 'scene', n: 10 }).ok, true);
  await s.due();
  assert.equal(s.row().state, 'active');
  s.billing.closeAccount(A);
  await s.run(minute);
  assert.deepEqual([s.row().state, !!s.row().closing], ['active', true]);
  s.credits.settle(A, { id: 'scene-1', used: 0 });
  await s.run(minute);
  assert.deepEqual([s.row().state, s.row().why, s.row().closing], ['ended', 'account', 0]);
});

test('딸린 크레딧을 한 기간 내내 넣지 못하고 다음 달로 넘어가면 넣지 못한 줄을 사람이 보도록 남긴다', async t => {
  const s = setup(t);
  fillWallet(s.credits, s.store, A, 240, i => ({ id: 'full-' + i, kind: 'bought', n: 1, until: s.time + 90 * day, pay: 'full-' + i }));
  assert.equal((await s.join()).state, 'done');
  const id = s.row().period.pay;
  await s.due();
  assert.notEqual(s.row().period.pay, id);
  await s.run(day);
  assert.equal(s.one(id).granted, null);
  assert.ok(s.issues('CREDITS').some(row => row.pay === id), '앞 달의 넣지 못한 줄이 남는다');
});

test('끝난 이용표는 그 표의 결과만 보이고, 그 뒤에 바뀐 예약과 밀림 일정을 읽지 않는다', async t => {
  const s = setup(t);
  await s.join();
  const old = await s.ticket({ for: 'card' });
  await s.ticket({ for: 'card' });
  assert.equal((await s.app('up', { won: B.won.ultra, terms })).ok, true);
  const shown = await s.page('open', old);
  assert.deepEqual([shown.state, shown.monthly, shown.readerUntil], ['closed', 0, '']);
  await s.at(s.row().period.until - 30 * minute);
  const swap = await s.ticket({ for: 'card' });
  assert.equal((await s.card(swap)).state, 'done');
  s.pg.replies.push('decline');
  await s.due();
  assert.equal(s.row().state, 'late');
  const later = await s.page('look', swap);
  assert.deepEqual([later.state, later.again, later.last], ['done', '', '']);
});

test('첫 달 결제가 확인할 때 이미 밖에서 모두 취소돼 있으면 카드 등록 쪽에 끝과 다음 결제일을 보이지 않는다', async t => {
  const s = setup(t);
  s.pg.edit = p => {
    p.status = 'CANCELLED';
    p.amount.cancelled = p.amount.total;
    p.cancellations = [{ id: 'cancel-0', reason: '외부 취소', totalAmount: p.amount.total, status: 'SUCCEEDED' }];
  };
  const page = await s.join();
  assert.deepEqual([page.state, page.until, s.row().state, s.row().why], ['closed', '', 'ended', 'outside']);
});

test('지울 목록에 든 카드는 다른 이용표로 다시 와도 받지 않는다', async t => {
  const s = setup(t), ticket = await s.ticket(), key = randomUUID(), other = randomUUID();
  for (const k of [key, other]) s.pg.cards.set(k, { user: A, ...newest(env) });
  assert.equal((await s.page('card', ticket, key)).state, 'done');
  assert.equal((await s.page('card', ticket, other)).state, 'closed');
  const next = await s.ticket({ for: 'card' });
  assert.equal((await s.page('card', next, other)).state, 'closed');
  assert.equal(s.pg.charges.length, 1);
  await s.run(minute);
  assert.deepEqual(s.pg.deleted, [other]);
});

test('실패로 보인 결제도 금액이 장부와 다르면 거절로 읽지 않고 사람이 본다', async t => {
  const s = setup(t);
  s.pg.replies.push('failed');
  s.pg.edit = p => p.amount.total++;
  assert.equal((await s.join()).state, 'waiting');
  assert.deepEqual([s.pay()[0].state, s.pay()[0].odd, s.issues('MISMATCH').length], ['asked', true, 1]);
  s.pg.edit = null;
  await s.run(hour);
  assert.equal(s.pay()[0].state, 'failed');
});

test('기한이 지난 심사 같은 끝 정리는 그 차례의 바깥 취소 확인까지 마친 뒤에 부른다', async t => {
  const s = setup(t, { sweep: async () => { s.pg.gets.push('끝 정리'); } });
  await s.join();
  s.pg.gets.length = 0;
  await s.run(day + minute);
  // 하루 한 번의 맞춰 보기가 지금 기간의 결제를 조회한 뒤에 끝 정리가 불린다
  assert.deepEqual(s.pg.gets, [s.row().period.pay, '끝 정리']);
});

test('결제일이 지났는데 아직 거두지 못한 구독은 E 전날까지 쓴다고 보이고 바꾸기 견적을 숨기며, 끊으면 그 자리에서 끝난다', async t => {
  for (const plan of [basic, ultra]) {
    const s = setup(t);
    await s.join(plan);
    s.pg.byStore.set(SET[0].store, ['ours']);
    await s.due();
    assert.deepEqual([s.row().state, s.row().late, s.row().open], ['active', null, null], plan.plan);
    const view = await s.view();
    assert.deepEqual([view.overdue, view.quote.up, view.quote.down, view.plan], ['2027-03-03', null, null, plan.plan]);
    const change = plan.plan === 'basic' ? ['up', { won: B.won.ultra, terms }] : ['down', { won: B.won.basic, terms }];
    assert.equal((await s.app(...change)).code, 'BUSY', plan.plan);
    const sent = s.pg.charges.length;
    assert.equal((await s.app('stop')).ok, true);
    // 결제일이 이미 지났으니 다음 차례를 기다리지 않는다
    assert.deepEqual([s.row().state, s.row().why, s.row().next], ['ended', 'stop', null], plan.plan);
    assert.equal((await s.view()).overdue, '');
    await s.run(2 * hour);
    assert.deepEqual([s.pg.charges.length, s.pg.deleted.length], [sent, 1], plan.plan);
  }
});

test('바깥 취소를 빼면 지금 끊어도 돌려줄 돈이 없을 때는 확인 중으로 보이지 않고 환불 줄도 만들지 않는다', async t => {
  const s = setup(t);
  await s.join();
  const id = s.row().period.pay;
  assert.equal(s.credits.hold(A, { id: 'scene-1', what: 'scene', n: 100 }).ok, true);
  s.credits.settle(A, { id: 'scene-1', used: 100 });
  s.pg.external(id, 5000);
  await s.at(atHour('2027-02-11', 12));
  assert.equal(s.one(id).outside, 5000);
  // 2월 11일에 끊으면 내림(19,900 × 16 ÷ 28) = 11,371원에서 쓴 크레딧 10,000원을 빼 1,371원이고, 바깥 취소 5,000원을 빼면 0원이다
  assert.deepEqual((await s.view()).quote.quit, { pay: id, back: 0, check: false, held: false });
  assert.equal((await s.app('quit', { back: 0 })).ok, true);
  assert.deepEqual([s.row().state, s.one(id).refund ?? null, s.issues('CHECK').length, s.pg.cancels.length, (await s.view()).checking],
    ['ended', null, 0, 0, 0]);
});

test('계정을 지울 때 지갑이 차서 넣지 못한 충전은 그 금액을 돈 줄로 옮기고, 구독에 딸린 크레딧은 돈 줄을 세우지 않는다', async t => {
  const s = setup(t);
  await s.join();
  s.pg.replies.push('busy');
  assert.equal((await s.buy()).code, 'WAITING');
  s.fill();
  await s.run(10 * minute);
  const p = s.bought();
  assert.deepEqual([p.state, p.granted, s.issues('CREDITS').map(x => x.pay)], ['paid', false, [p.id]]);
  s.billing.closeAccount(A);
  await s.run(minute);
  assert.deepEqual([s.row().state, s.row().why], ['ended', 'account']);
  assert.deepEqual([s.one(p.id).granted, s.issues('CREDITS').length], [null, 0]);
  assert.deepEqual(s.issues('ACCOUNT').map(x => [x.pay, x.won]), [[p.id, 10000]]);
  // 구독에 딸린 크레딧을 넣지 못한 채 돌려받을 돈이 없는 마지막 날에 지우면 넣지 못한 줄만 사람이 보도록 남긴다
  const u = setup(t);
  fillWallet(u.credits, u.store, A, 240, i => ({ id: 'full-' + i, kind: 'bought', n: 1, until: u.time + 90 * day, pay: 'full-' + i }));
  assert.equal((await u.join()).state, 'done');
  const sub = u.row().period.pay;
  assert.equal(u.one(sub).granted, false);
  await u.at(atHour('2027-02-27', 12));
  assert.equal((await u.view()).quote.quit.back, 0);
  u.billing.closeAccount(A);
  await u.run(minute);
  assert.deepEqual([u.row().state, u.row().why, u.one(sub).granted, u.one(sub).refund ?? null], ['ended', 'account', null, null]);
  assert.deepEqual(u.issues('CREDITS').map(x => x.pay), [sub]);
  assert.equal(u.issues('ACCOUNT').length, 0);
});

test('계정을 지울 때 지금 결제를 조회하지 못하면 끝내지 않고 다음 차례에 다시 본다', async t => {
  const s = setup(t);
  await s.join();
  s.billing.closeAccount(A);
  s.pg.outages = 100;
  await s.run(minute);
  s.pg.outages = 0;
  assert.deepEqual([s.row().state, !!s.row().closing, s.pg.cancels.length, s.issues('MISMATCH').length], ['active', true, 0, 0]);
  await s.run(minute);
  assert.deepEqual([s.row().state, s.row().why, s.row().closing, s.pg.cancels.length], ['ended', 'account', 0, 1]);
});

test('환불이 거절되거나 답을 잃은 사이 남의 취소가 끼어들면 사람에게 넘기고, 사람이 남은 금액을 마저 취소하면 환불 끝으로 닫힌다', async t => {
  for (const reply of ['decline', 'lost']) {
    const s = setup(t);
    await s.join();
    const { pay: id } = s.row().period;
    s.pg.refunds.push(reply);
    assert.equal((await s.app('quit', { back: B.won.basic })).ok, true);
    assert.equal(s.one(id).refund.state, reply === 'decline' ? 'made' : 'asked', reply);
    s.pg.external(id, 1000);
    for (const ms of [minute, 10 * minute, hour, day]) await s.run(ms);
    assert.deepEqual([s.one(id).refund.state, s.pg.cancels.length, s.issues('CHECK').length], ['check', 1, 1], reply);
    // 포트원에서 남은 금액을 마저 취소하기 전에는 닫지 않는다
    assert.deepEqual(await s.billing.refundDone(id, D, '아직 취소 전'), { ok: false, code: 'NOT_REFUNDED' });
    // 포트원에서 마저 취소하려다 실패한 취소는 돌려준 돈으로 치지 않는다(1218d 아르곤 H1 후속)
    s.pg.external(id, B.won.basic - 1000, '관리자 취소', 'FAILED');
    assert.deepEqual(await s.billing.refundDone(id, D, '취소가 실패함'), { ok: false, code: 'NOT_REFUNDED' }, reply);
    assert.deepEqual([s.one(id).refund.state, s.issues('CHECK').length], ['check', 1], reply);
    s.pg.external(id, B.won.basic - 1000, '관리자 취소');
    assert.deepEqual(await s.billing.refundDone(id, D, '포트원에서 남은 금액을 취소함'), { ok: true });
    assert.deepEqual([s.one(id).refund.state, s.one(id).outside, s.issues('CHECK').length], ['done', B.won.basic, 0], reply);
    await s.run(day);
    assert.equal(s.pg.cancels.length, 1, reply);
  }
});

test('이레 안이라도 할인이나 사람 점검을 썼으면 일할로 셈해 빼고, 다 쓴 딸린 묶음이 지갑 정리로 지워져도 쓴 만큼을 뺀다', async t => {
  const s = setup(t);
  await s.join(ultra);
  await s.due();
  const id = s.row().period.pay;
  // 둘째 달은 2월 28일부터 3월 31일까지 31일이다. 결제한 날 끊으면 이레 안이라 전액이지만, 할인을 쓰면 남은 30일의 일할에서 뺀다
  assert.equal((await s.view()).quote.quit.back, B.won.ultra);
  s.billing.useDiscount(A, 10000);
  const prorated = Math.floor(B.won.ultra * 30 / 31);
  assert.equal((await s.view()).quote.quit.back, prorated - 10000);
  s.store.put('solioPlans', 'TEST:' + A, { ...s.row(), perks: { ...s.row().perks, review: 1 } });
  const back = prorated - 10000 - B.review;
  assert.equal((await s.view()).quote.quit.back, back);
  assert.equal((await s.app('quit', { back })).ok, true);
  assert.deepEqual(s.pg.cancels.map(c => [c.id, c.amount]), [[id, back]]);
  // 할인 없이 사람 점검만 쓴 경우도 이레 안이지만 일할에서 점검 값을 뺀다
  const v = setup(t);
  await v.join(ultra);
  await v.due();
  const reviewed = v.row().period.pay;
  v.store.put('solioPlans', 'TEST:' + A, { ...v.row(), perks: { ...v.row().perks, review: 1 } });
  assert.equal((await v.view()).quote.quit.back, prorated - B.review);
  assert.equal((await v.app('quit', { back: prorated - B.review })).ok, true);
  assert.deepEqual(v.pg.cancels.map(c => [c.id, c.amount]), [[reviewed, prorated - B.review]]);
  // 1월 31일에 든 기본 구독의 딸린 크레딧 100개를 모두 쓰고 2월 1일에 지갑이 차 빈 묶음이 지워져도 쓴 만큼을 뺀다
  const u = setup(t);
  await u.join();
  assert.equal(u.credits.hold(A, { id: 'scene-1', what: 'scene', n: 100 }).ok, true);
  u.credits.settle(A, { id: 'scene-1', used: 100 });
  await u.at(atHour('2027-02-01', 12));
  u.fill();
  assert.equal(u.credits.lotOf(A, u.row().period.pay), null);
  // 내림(19,900 × 26 ÷ 28) = 18,478원에서 쓴 크레딧 10,000원을 빼면 8,478원이다
  assert.equal((await u.view()).quote.quit.back, 8478);
  u.billing.closeAccount(A);
  await u.run(minute);
  assert.deepEqual(u.pg.cancels.map(c => c.amount), [8478]);
});

test('다시 보낸 결제도 답을 잃으면 처음 보낸 때를 기준으로 10분마다 보고 그때 같은 번호와 열쇠로 또 보낸다', async t => {
  for (const reply of ['busy', 'lost']) {
    const s = setup(t);
    s.pg.replies.push(reply, reply);
    const ticket = await s.ticket();
    assert.equal((await s.card(ticket)).state, 'waiting');
    await s.run(10 * minute);
    assert.equal(s.pg.charges.length, 2, reply);
    // 다시 보낸 뒤에도 기준은 처음 보낸 때라 1분마다 보지 않는다
    const asked = s.pg.gets.length;
    for (let i = 1; i <= 9; i++) {
      await s.run(minute);
      assert.equal(s.pg.gets.length, asked, reply);
    }
    await s.run(minute);
    assert.equal(s.pg.charges.length, 3, reply);
    assert.ok(s.pg.charges.every(c => c.id === s.pg.charges[0].id && c.key === s.pg.charges[0].key), reply);
    assert.equal((await s.page('look', ticket)).state, 'done');
    assert.deepEqual([s.pay().length, s.credits.view(A).left], [1, 100]);
  }
});

test('지난 기간의 실제 결제 번호를 본 예약 요청도 지금 기간이 아니면 받지 않는다', async t => {
  const s = setup(t);
  await s.join(ultra);
  const old = (await s.view()).pay;
  await s.due();
  const now = (await s.view()).pay;
  assert.notEqual(now, old);
  assert.equal(s.one(old).state, 'paid');
  for (const [op, input] of [['up', { won: B.won.ultra, terms }], ['down', { won: B.won.basic, terms }], ['stop', {}], ['keep', { do: 'stop' }]]) {
    assert.equal((await s.app(op, { ...input, pay: old })).code, 'CHANGED', op);
  }
  assert.equal(s.row().next, null);
  assert.equal((await s.app('down', { won: B.won.basic, terms })).ok, true);
  assert.equal((await s.view()).next.do, 'down');
  // 되돌릴 예약이 실제로 있어도 지난 기간 번호를 본 되돌리기는 받지 않는다
  assert.equal((await s.app('keep', { do: 'down', pay: old })).code, 'CHANGED');
  assert.equal((await s.view()).next.do, 'down');
  // 기본 구독의 다음 달에도 지난 기간 번호를 본 올리기는 받지 않는다(지금 번호면 받는다)
  const u = setup(t);
  await u.join();
  const before = (await u.view()).pay;
  await u.due();
  assert.equal((await u.app('up', { won: B.won.ultra, terms, pay: before })).code, 'CHANGED');
  assert.equal((await u.app('up', { won: B.won.ultra, terms })).ok, true);
});

test('거절되거나 멈춘 충전은 같은 요청 번호로 다시 눌러도 새로 거두지 않고 앞 결과를 돌려준다', async t => {
  const s = setup(t);
  await s.join();
  for (const [reply, code] of [['decline', 'DECLINED'], ['ours', 'LATER']]) {
    const buy = { ask: randomUUID(), ...pack }, sent = s.pg.charges.length;
    s.pg.replies.push(reply);
    assert.equal((await s.app('buy', buy)).code, code, reply);
    assert.equal(s.pg.charges.length, sent + 1, reply);
    // 같은 요청 번호가 다시 오면 결제사에 다시 보내지 않는다
    assert.equal((await s.app('buy', buy)).code, code, reply);
    assert.equal(s.pg.charges.length, sent + 1, reply);
    await s.run(hour);
    // 한 시간 멈춤이 풀린 뒤에도 같은 요청 번호는 다시 보내지 않고 앞 결과를 돌려준다
    assert.equal((await s.app('buy', buy)).code, code, reply);
    assert.equal(s.pg.charges.length, sent + 1, reply);
  }
  assert.equal(s.credits.view(A).left, 100);
});

test('보냈지만 포트원에 기록이 없는 결제가 다시 보낼 수 없는 계정에서 멈추면 목록 줄을 지키고, 사람이 기록 없음을 확인해 닫는다', async t => {
  // 가. 결제일 요청이 포트원에 닿지 못한 사이 계정 지우기가 왔다
  const s = setup(t);
  await s.join();
  s.pg.replies.push('lost');
  await s.due();
  const pay = s.row().open.pay;
  // 보낸 지 10분이 안 됐으면 닫지 않는다. 그사이 요청이 기록으로 나타날 수 있다
  assert.deepEqual(await s.billing.closeMissing(pay, D, '이르다'), { ok: false, code: 'BUSY' });
  s.billing.closeAccount(A);
  await s.run(11 * minute);
  for (let i = 0; i < 25; i++) await s.run(hour);
  // 기계로는 끝나지 않는다. 지우기와 결제가 함께 멈춰 있고 모름 줄이 선다
  assert.deepEqual([s.row().state, !!s.row().closing, s.one(pay).state], ['active', true, 'asked']);
  assert.deepEqual(s.issues('UNKNOWN').map(x => x.pay), [pay]);
  // 사람이 줄만 닫아도 결제가 끝나지 않았으면 줄이 다시 선다
  assert.deepEqual(s.billing.settleIssue(s.issues('UNKNOWN')[0].id, D, '살펴봄'), { ok: true });
  assert.equal(s.issues('UNKNOWN').length, 0);
  await s.run(hour);
  assert.deepEqual(s.issues('UNKNOWN').map(x => x.pay), [pay]);
  // 조회가 끊기면 닫지 않고, 기록이 없을 때만 거둘 수 없음으로 닫는다
  s.pg.outages = 1;
  assert.deepEqual(await s.billing.closeMissing(pay, D, '끊김'), { ok: false, code: 'UNAVAILABLE' });
  // 닫는 거래가 끊기면 메모도, 목록 줄 닫기도, 거둘 수 없음도 적지 않는다
  const { put } = s.store;
  s.store.put = function (kind, id, value) {
    if (kind === 'solioPayments' && value?.state === 'failed') throw Error('끊김');
    return put.call(this, kind, id, value);
  };
  await assert.rejects(s.billing.closeMissing(pay, D, '끊긴 닫기'));
  s.store.put = put;
  assert.deepEqual([s.one(pay).state, s.one(pay).admin ?? null, s.issues('UNKNOWN').length, s.row().open?.pay], ['asked', null, 1, pay]);
  assert.deepEqual(await s.billing.closeMissing(pay, D, '포트원에 기록이 없음을 확인함'), { ok: true });
  assert.deepEqual([s.one(pay).state, s.one(pay).code, s.one(pay).admin.map(x => x.act), s.issues('UNKNOWN').length], ['failed', 'CLOSED', ['missing'], 0]);
  await s.run(minute);
  assert.deepEqual([s.row().state, s.row().why, s.row().card, s.billing.planOf(A), s.row().open, s.row().closing], ['ended', 'account', null, 'free', null, 0]);
  assert.deepEqual(await s.billing.closeMissing(pay, D, '또'), { ok: false, code: 'NONE' });
  assert.deepEqual(s.billing.issues(), []);
  assert.equal(s.pg.charges.filter(c => c.id === pay).length, 1);

  // 나. 밀린 마지막 날 카드를 바꾸며 거둔 요청이 닿지 못한 채 다시 거둘 기한이 지났다
  const u = setup(t);
  await u.join(basic, D);
  u.pg.replies.push('decline');
  await u.due(D);
  u.time = atHour(u.row(D).late.due, 0) + 4 * day - 5 * minute;
  u.pg.replies.push('lost');
  await u.card(await u.ticket({ for: 'card' }, D), D);
  for (let i = 0; i < 25; i++) await u.run(hour);
  const late = u.row(D).open.pay;
  assert.deepEqual([u.row(D).state, u.one(late).state, u.issues('UNKNOWN').map(x => x.pay)], ['late', 'asked', [late]]);
  assert.deepEqual(await u.billing.closeMissing(late, A, '포트원에 기록이 없음을 확인함'), { ok: true });
  await u.run(minute);
  assert.deepEqual([u.row(D).state, u.row(D).why, u.billing.planOf(D), u.billing.issues().length], ['ended', 'unpaid', 'free', 0]);

  // 다. 그사이 기록이 나타났으면 닫지 않고, 다음 차례가 결제된 것으로 받는다
  const w = setup(t);
  await w.join();
  w.pg.replies.push('lost');
  await w.due();
  const found = w.row().open.pay;
  w.billing.closeAccount(A);
  await w.run(11 * minute);
  await w.run(hour);
  w.pg.appear(found);
  assert.deepEqual(await w.billing.closeMissing(found, D, '확인'), { ok: false, code: 'FOUND' });
  assert.equal(w.one(found).state, 'asked');
  await w.run(hour);
  assert.equal(w.one(found).state, 'paid');
  // 늦게 결제된 달도 계정 지우기를 잃지 않는다. 구독은 계정 지우기로 끝나고 돈 일과 지우기 표시가 풀리며,
  // 결제된 날 바로 지웠으니 쓴 것이 없어 그 결제 금액 전부를 한 번만 돌려준다
  await w.run(minute);
  const back = w.one(found).refund;
  assert.deepEqual([w.row().state, w.row().why, w.row().open, w.row().closing, w.billing.planOf(A)], ['ended', 'account', null, 0, 'free']);
  assert.deepEqual([back.amount, back.state, w.pg.cancels.filter(c => c.id === found).map(c => c.amount)], [B.won.basic, 'done', [B.won.basic]]);
  await w.run(day);
  assert.deepEqual(w.pg.cancels.filter(c => c.id === found).length, 1);

  // 라. 줄만 만들고 한 번도 보내지 못한 결제는 만든 지 10분이 넘고 돈 일(open)이 그 결제를 가리켜도
  // 기록 없음으로 닫지 않고 조회도 하지 않는다. 보내지 않은 결제는 다음 차례의 관문이 닫는다
  const v = setup(t), ticket = await v.ticket(), write = v.store.put.bind(v.store);
  v.store.put = (kind, id, row) => {
    if (kind === 'solioPayments' && row.sentAt) throw Error('끊김');
    return write(kind, id, row);
  };
  const key = randomUUID();
  v.pg.cards.set(key, { user: A, ...newest(env) });
  assert.equal((await v.call(site + 'card', { version: 1, ticket, key })).status, 503);
  v.store.put = write;
  const unsent = v.row().open.pay;
  v.time += 11 * minute;
  assert.deepEqual([v.one(unsent).state, v.one(unsent).sentAt, v.time - v.one(unsent).at, v.pg.charges.length], ['asked', null, 11 * minute, 0]);
  const ledger = () => JSON.stringify([v.one(unsent), v.row(), v.billing.issues()]), saw = ledger(), gets = v.pg.gets.length;
  assert.deepEqual(await v.billing.closeMissing(unsent, D, '보내지 않음'), { ok: false, code: 'BUSY' });
  assert.deepEqual([v.pg.gets.length, ledger()], [gets, saw]);
});

test('지갑 자리 120칸이 번호 없는 묶음으로 차도 결제한 충전과 딸린 크레딧은 넣고 목록 줄을 세우지 않는다', async t => {
  const s = setup(t);
  await s.join();
  s.pg.replies.push('busy');
  assert.equal((await s.buy()).code, 'WAITING');
  fillWallet(s.credits, s.store, A, 120, i => ({ id: 'gift-' + i, kind: 'gift', n: 1, until: s.time + 40 * day, pay: null }));
  assert.equal(s.credits.room(A), false);
  await s.run(10 * minute);
  const p = s.bought();
  assert.deepEqual([p.state, p.granted, s.credits.payInfo(A, p.id).left, s.issues('CREDITS').length], ['paid', true, 100, 0]);
  // 다음 달 딸린 크레딧도 들어간다
  await s.due();
  const month = s.row().period.pay;
  assert.deepEqual([s.one(month).state, s.one(month).granted, s.issues('CREDITS').length], ['paid', true, 0]);
  // 실제로 지갑에 그 기간까지 쓰는 딸린 크레딧 100개가 들어갔다
  assert.deepEqual((({ left, until }) => [left, until])(s.credits.payInfo(A, month)), [100, s.row().period.until]);
  // 새 충전은 자리가 날 때까지 기다린다
  assert.equal((await s.buy()).code, 'ROOM');
});

// 결제 장부의 칸 사이 불변식(12-17 결제 쪽 설계 검토의 확인 대본을 옮겼다)
function ledgerFaults(s, U) {
  // 얼어 있는 몫까지 남은 크레딧으로 센다
  const left = (user, pay) => {
    const info = s.credits.payInfo(user, pay);
    return info.left + info.stuck;
  };
  const bad = [], store = s.store, pays = store.all('solioPayments'), seats = store.get('solioPlanSeats', 'TEST')?.users ?? [], want = new Set();
  for (const user of U) {
    const a = s.row(user), mine = pays.filter(p => p.user === user), asked = mine.filter(p => p.state === 'asked');
    if (asked.length > 1) bad.push('기다리는 결제 둘');
    if (!a) {
      if (mine.length) bad.push('계정 줄 없이 결제 줄');
      continue;
    }
    if (a.open && !(asked.length === 1 && asked[0].id === a.open.pay)) bad.push('open이 기다리는 결제를 가리키지 않음');
    if (!a.open && asked.length) bad.push('open 없이 기다리는 결제');
    if ((a.state === 'late') !== !!a.late) bad.push('밀림 상태와 칸이 다름 ' + a.state);
    if (['none', 'ended'].includes(a.state) && (a.next || a.late || a.ultra)) bad.push('끝난 구독에 예약, 밀림, 울트라가 남음');
    const live = a.state === 'active' || a.state === 'late';
    if (live) {
      const p = store.get('solioPayments', a.period.pay);
      if (!p || p.state !== 'paid' || p.user !== user) bad.push('지금 기간의 결제가 결제됨이 아님');
      // 지금 기간은 이 구독의 이번 달 결제를 가리킨다. 지난달이나 충전 결제를 가리키면 끊기 환불과 바깥 취소 조회가 엉뚱한 결제로 간다
      else if (p.why === 'credits' || JSON.stringify([p.sub, p.n, p.plan, p.price, p.amount, p.terms]) !== JSON.stringify([a.sub, a.n, a.plan, a.price, a.price, a.terms])) {
        bad.push('지금 기간의 결제가 이 구독의 이번 달 결제가 아님');
      }
      if (p?.refund) bad.push('살아 있는 구독의 기간 결제에 환불 줄');
      if (a.plan === 'ultra') want.add(planMark(user));
      if (!a.card && !a.open) bad.push('살아 있는 구독에 카드가 없음');
    }
    if (a.open) {
      const p = store.get('solioPayments', a.open.pay);
      if (p?.plan === 'ultra' && (live || p.why === 'join')) want.add(planMark(user));
    }
    if (a.card && a.drop.some(c => c.mark === a.card.mark)) bad.push('지금 카드가 지울 목록에 있음');
    // 결제를 기다리는 동안 결제 줄에 옮겨 둔 옛 카드도 지울 목록에 없다(결제가 안 되면 그 카드로 되돌린다)
    const kept = a.open && store.get('solioPayments', a.open.pay)?.previous;
    if (kept && a.drop.some(c => c.mark === kept.mark)) bad.push('되돌릴 옛 카드가 지울 목록에 있음');
    // 같은 달에 결제된 구독 결제가 여럿이면 권리는 하나에만 준다. 나머지는 사람에게 넘긴 줄(DUPLICATE, ENDED)이 서 있고,
    // 권리 없이 그때 본 바깥 취소를 뺀 전액을 돌려준다. 그 줄이 없는 결제는 환불 줄이 있든 없든(중도에 끊어 돌려받은 달도)
    // 한 달에 하나뿐이다. 환불 줄만 적고 목록 줄을 빠뜨린 또 결제도 여기서 걸린다
    const twins = new Set(store.all('solioMoneyIssues').filter(row => ['DUPLICATE', 'ENDED'].includes(row.why)).map(row => row.pay));
    const months = new Set();
    for (const p of mine) {
      if (p.state !== 'paid' || p.why === 'credits') continue;
      if (twins.has(p.id)) {
        if (p.refund ? p.refund.amount !== p.amount - p.refund.base : p.outside < p.amount) bad.push('같은 달의 또 결제를 다 돌려주지 않음');
        if (s.credits.lotOf(user, p.id)) bad.push('같은 달의 또 결제에 권리를 줌');
        continue;
      }
      if (months.has(p.sub + '/' + p.n)) bad.push('같은 달을 두 번 거둠');
      months.add(p.sub + '/' + p.n);
    }
    for (const p of mine) {
      const rec = s.pg.records.get(p.id);
      if (p.state === 'failed' && rec && rec.status !== 'FAILED') bad.push('장부는 실패인데 포트원은 ' + rec.status);
      if (p.state === 'paid' && !rec) bad.push('장부는 결제됨인데 포트원 기록이 없음');
      if (p.state === 'paid' && rec && !['PAID', 'PARTIAL_CANCELLED', 'CANCELLED'].includes(rec.status)) bad.push('장부는 결제됨인데 포트원은 ' + rec.status);
      if (rec && rec.amount.cancelled > rec.amount.total) bad.push('포트원 취소가 결제액보다 큼');
      if (p.refund) {
        const r = p.refund, ours = (rec?.cancellations || []).filter(c => c.status === 'SUCCEEDED' && String(c.reason).split(/\s+/).some(w => w.startsWith(r.id)));
        // 환불은 결제액에서 환불을 적을 때 이미 본 바깥 취소(base)를 뺀 만큼을 넘지 않는다
        if (r.amount > p.amount - (r.base || 0)) bad.push('환불 줄이 결제액에서 그때 본 바깥 취소를 뺀 것보다 큼');
        if (ours.length > 1) bad.push('우리 환불이 두 번 성공');
        if (ours.reduce((n, c) => n + c.totalAmount, 0) > r.amount) bad.push('우리 환불 합이 환불 줄보다 큼');
        // 사람이 처리하지 않은 끝난 환불은 그 취소 번호의 성공한 우리 취소 하나가 환불 금액과 꼭 맞는다
        if (r.state === 'done' && !(p.admin || []).some(x => x.act === 'refunded') &&
          !(ours.length === 1 && ours[0].id === r.cancel && ours[0].totalAmount === r.amount)) bad.push('끝난 환불과 맞는 성공한 취소가 없음');
        // 사람이 볼 환불(확인, 멈춤)은 그 결제의 열린 목록 줄이 있다
        if (['check', 'stuck'].includes(r.state) && !s.billing.issues().some(row => row.pay === p.id && ['CHECK', 'REFUND'].includes(row.why))) bad.push('사람이 볼 환불에 목록 줄이 없음');
        if (p.why === 'credits' && left(user, p.id)) bad.push('환불 줄이 있는 충전에 크레딧이 남음');
      }
      if (p.state === 'paid' && p.granted === false && !s.billing.issues().some(row => row.why === 'CREDITS' && row.pay === p.id)) bad.push('넣지 못한 크레딧에 목록 줄이 없음');
    }
    if (a.state === 'ended' && ['refund', 'account', 'outside'].includes(a.why) && a.period && left(user, a.period.pay)) bad.push('끝난 구독의 딸린 크레딧이 남음');
    const tickets = store.all('solioPlanTickets').filter(x => x.user === user);
    if (tickets.filter(x => x.state === 'ready' && s.time < x.until).length > 1) bad.push('살아 있는 이용표 둘');
    for (const x of tickets) if (x.state === 'waiting' && store.get('solioPayments', x.pay)?.state !== 'asked') bad.push('기다리는 이용표인데 결제가 끝남');
  }
  if ([...seats].sort().join() !== [...want].sort().join()) bad.push('울트라 자리 ' + seats.length + ', 기대 ' + want.size);
  if (seats.length > B.ultraSeats) bad.push('울트라 자리가 넘침');
  if (s.pg.errors.length) bad.push('가짜 포트원 오류 ' + s.pg.errors.join('|'));
  return bad;
}

test('고정한 씨앗의 무작위 순서로 결제, 환불, 카드, 계정 지우기, 사람의 처리를 섞어도 장부가 서로 맞고, 멈춘 결제는 목록에 남는다', async () => {
  const card = async (s, u, res) => {
    if (!res.data?.ok) return res.data?.code;
    const key = randomUUID();
    s.pg.cards.set(key, { user: u, store: SET[0].store, channel: SET[0].channel });
    return 'card ' + (await s.call(site + 'card', { version: 1, ticket: new URL(res.data.link).hash.slice(1), key })).data?.state;
  };
  for (let seed = 1; seed <= 8; seed++) {
    let x = seed;
    const r = () => {
      x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
      return x / 4294967296;
    };
    const pick = list => list[Math.floor(r() * list.length)];
    const cleanup = [], s = setup({ after: fn => cleanup.push(fn) }), U = users.slice(0, 4), trace = [], holds = [], bad = [];
    // 장부를 만든 바로 뒤부터 정리 함수를 부르는 try 안에 둔다. 초기 자료의 단언이 깨져도 setup이 남긴 정리가 돈다
    try {
      const ticket = (input, u) => s.call(appPath, { version: 1, op: 'ticket', ...input }, u);
      // 지갑에 아직 열린 잡기는 끝내기가 늘 되고(모두 같은 MODE에서 잡았다), 끝낸 뒤에는 지갑에서 그 잡기가 사라진다
      const finish = (h, used) => {
        const open = () => (s.store.get('solioCredits', h.u)?.holds || []).some(row => row.id === h.id);
        const was = open(), done = s.store.transaction(() => s.credits.settle(h.u, { id: h.id, used }));
        // [1218d GH8] 이 섞기에서 잡기를 끝내는 쪽은 시험뿐이다. 끝내기 전에 지갑에서 사라졌으면 잡힌 크레딧이 기록 없이 없어진 것이다
        if (!was) bad.push('끝내기 전에 지갑에서 사라진 잡기');
        if (was && !done.ok) bad.push('열린 잡기를 끝내지 못함 ' + done.code);
        if (open()) bad.push('끝낸 잡기가 지갑에 남음');
        return done;
      };
      // 계정 지우기를 시작할 때 이미 열려 있던 돈 일. 지우는 동안에는 이것 말고 새 돈 일이 열리지 않는다
      const opened = new Map();
      const closingFaults = () => U.flatMap(user => {
        const a = s.row(user);
        return a?.closing && a.open && a.open.pay !== opened.get(user) ? ['지우는 중인 계정에 새 결제 ' + a.open.why] : [];
      });
      const steps = {
        join: async u => card(s, u, await ticket(pick([basic, ultra]), u)),
        topup: async u => card(s, u, await ticket(top, u)),
        swap: async u => card(s, u, await ticket({ for: 'card' }, u)),
        buy: async u => (await s.buy({}, u)).code,
        up: async u => (await s.app('up', { won: B.won.ultra, terms }, u)).code,
        down: async u => (await s.app('down', { won: B.won.basic, terms }, u)).code,
        stop: async u => (await s.app('stop', {}, u)).code,
        keep: async u => (await s.app('keep', {}, u)).code,
        quit: async u => {
          const quote = (await s.view(u)).quote?.quit;
          return quote ? (await s.app('quit', { pay: quote.pay, back: quote.back }, u)).code : 'none';
        },
        refund: async u => {
          const lot = (await s.view(u)).credits?.bought?.find(b => b.back > 0);
          return lot ? (await s.app('refund', { pay: lot.pay, won: lot.back }, u)).code : 'none';
        },
        forget: async u => (await s.app('forget', {}, u)).code,
        close: async u => {
          if (r() >= 0.15) return 'skip';
          if (!s.row(u)?.closing) opened.set(u, s.row(u)?.open?.pay ?? null);
          s.billing.closeAccount(u);
          return 'closing';
        },
        hold: async u => {
          const id = 'job-' + randomUUID().replace(/-/g, ''), n = pick([10, 30, 50]);
          const res = s.store.transaction(() => s.credits.hold(u, { id, what: 'scene', n, until: s.time + pick([hour, 2 * day]) }));
          if (res.ok) holds.push({ u, id, n });
          return res.ok ? 'held' : 'short';
        },
        settle: async () => {
          const at = Math.floor(r() * holds.length), h = holds[at];
          if (!h) return 'none';
          const used = pick([0, h.n, Math.floor(h.n / 2)]), done = finish(h, used);
          holds.splice(at, 1);
          return 'settled ' + used + ' ' + done.ok;
        },
        time: async () => {
          const ms = pick([minute, minute, 11 * minute, hour, 5 * hour, day, day, 3 * day, 8 * day]);
          await s.run(ms);
          return ms / minute + '분';
        },
        due: async u => {
          const a = s.row(u);
          if (a?.period && s.time < a.period.until) await s.at(a.period.until);
          else await s.run(minute);
          return 'due';
        },
        reply: async () => {
          const reply = pick(['decline', 'decline', 'lost', 'ours', 'paidLost', 'failed', 'busy']);
          s.pg.replies.push(reply);
          return reply;
        },
        rreply: async () => {
          const reply = pick(['decline', 'lost', 'paidLost', 'wait']);
          s.pg.refunds.push(reply);
          return reply;
        },
        clear: async () => {
          s.pg.replies.length = 0;
          s.pg.refunds.length = 0;
          return '';
        },
        appear: async () => {
          const ids = [...s.pg.lost.keys()].filter(id => !s.pg.records.has(id) && s.one(id)?.state === 'asked');
          if (!ids.length) return 'none';
          const id = pick(ids);
          s.pg.appear(id, pick(['PAID', 'PAID', 'FAILED']));
          return id.slice(0, 8);
        },
        outside: async () => {
          const recs = [...s.pg.records.values()].filter(p => p.status !== 'FAILED' && p.amount.total > p.amount.cancelled);
          if (!recs.length) return 'none';
          const p = pick(recs), left = p.amount.total - p.amount.cancelled, n = pick([left, left, Math.min(left, 1000), Math.min(left, 5000)]);
          s.pg.external(p.id, n);
          return p.id.slice(0, 6) + ' ' + n;
        },
        outage: async () => String(s.pg.outages = pick([1, 2, 5])),
        admin: async () => {
          const out = [];
          for (const p of s.pay()) {
            if (['check', 'stuck'].includes(p.refund?.state) && r() < 0.5) {
              const rec = s.pg.records.get(p.id), left = rec ? rec.amount.total - rec.amount.cancelled : 0;
              if (r() < 0.7 && left > 0) s.pg.external(p.id, Math.min(left, p.refund.amount), '사람이 돌려줌');
              out.push((await s.billing.refundDone(p.id, D, '확인')).code || 'refunded');
            }
            if (p.state === 'asked' && r() < 0.2) out.push((await s.billing.closeMissing(p.id, D, '확인')).code || 'missing');
          }
          for (const row of s.billing.issues()) if (r() < 0.3) out.push(s.billing.settleIssue(row.id, D, '확인').code || 'done');
          return out.join(',');
        },
      };
      const weights = { join: 6, topup: 2, swap: 3, buy: 4, up: 2, down: 2, stop: 2, keep: 1, quit: 3, refund: 3, forget: 1, close: 1, hold: 3,
        settle: 3, time: 8, due: 5, reply: 4, rreply: 2, clear: 2, appear: 2, outside: 2, outage: 1, admin: 2 };
      const bag = Object.keys(steps).flatMap(name => Array(weights[name]).fill(name));
      // 무작위 순서만으로는 드물게 생기는 두 가지를 하나씩 두고 시작한다. 같은 달이 두 번 결제된 구독(뒤의 것은 모두 돌려준다)과
      // 사람이 볼 환불(확인 중)이다. 그래야 중복 결제 대조와, 섞인 사람 처리가 환불이 끝나기 전에 그 목록 줄을 닫지 못하는지 보는 대조가 씨앗마다 쓰인다
      const [, , twin, last] = U;
      await s.join(basic, twin);
      const paid = s.row(twin).period.pay, row = s.one(paid);
      const copy = { ...structuredClone(row), id: paid.replace(/-1$/, '-9'), try: 9, state: 'asked', paidAt: null, refund: null, rev: 0 };
      s.store.put('solioPayments', copy.id, copy);
      s.pg.records.set(copy.id, { ...structuredClone(s.pg.records.get(paid)), id: copy.id });
      await s.join(basic, last);
      const first = s.row(last).period.pay;
      s.pg.external(first, 1000);
      await s.run(minute);
      const quote = (await s.view(last)).quote.quit;
      // 끊기 전에 본 바깥 취소 1,000원은 견적에서도 환불 줄에서도 뺀다
      assert.equal(quote.back, B.won.basic - 1000);
      assert.equal((await s.app('quit', { pay: quote.pay, back: quote.back }, last)).ok, true);
      assert.deepEqual([s.one(copy.id).refund.state, s.issues('DUPLICATE').map(x => x.pay)], ['done', [copy.id]]);
      const held = s.one(first).refund;
      assert.deepEqual([held.state, held.amount, held.base, s.issues('CHECK').map(x => x.pay)], ['check', B.won.basic - 1000, 1000, [first]]);
      for (let i = 0; i < 120 && !bad.length; i++) {
        const name = pick(bag), u = pick(U);
        let out;
        try {
          out = await steps[name](u);
        } catch (e) {
          out = '예외 ' + String(e?.message || e).slice(0, 200);
          bad.push(out);
        }
        trace.push(i + ' ' + name + ' ' + u.slice(-2) + ' → ' + out);
        bad.push(...ledgerFaults(s, U), ...closingFaults());
        for (const user of U) await s.view(user).catch(e => bad.push('화면 답 예외 ' + e.message));
      }
      // 바깥 사정이 모두 풀린 사흘 뒤에도 기계로 끝나지 않은 결제는 사람이 볼 목록에 남아 있다
      if (!bad.length) {
        s.pg.replies.length = 0;
        s.pg.refunds.length = 0;
        s.pg.outages = 0;
        // 남은 잡기는 쓰지 않은 것으로 끝낸다. 시험이 잡아 둔 채 둔 잡기 때문에 계정 지우기가 멈추지 않게 한다
        for (const h of holds.splice(0)) finish(h, 0);
        // 씨앗마다 한 계정은 여기서 지우기를 시작해, 사흘 뒤 지우기가 끝났거나 멈춘 결제 때문에만 남았는지를 늘 본다
        if (!s.row(U[0])?.closing) opened.set(U[0], s.row(U[0])?.open?.pay ?? null);
        s.billing.closeAccount(U[0]);
        // 보냈지만 포트원에 기록이 없는 결제와 지금까지 보낸 횟수. 다시 보내거나 사람이 닫기 전에는 시간만으로 끝나지 않는다
        const posts = id => s.pg.charges.filter(c => c.id === id).length;
        const unseen = s.pay().filter(p => p.state === 'asked' && p.sentAt && !s.pg.records.has(p.id)).map(p => [p.id, p.user, posts(p.id)]);
        for (let i = 0; i < 3 * 24; i++) await s.run(hour);
        trace.push('잠잠한 사흘');
        bad.push(...ledgerFaults(s, U), ...closingFaults());
        for (const p of s.pay()) {
          if (p.state === 'asked' && !s.billing.issues().some(row => row.pay === p.id && ['UNKNOWN', 'MISMATCH'].includes(row.why))) bad.push('멈춘 결제에 목록 줄이 없음 ' + p.why);
        }
        for (const [id, user, sent] of unseen) {
          if (posts(id) === sent && (s.one(id).state !== 'asked' || s.row(user)?.open?.pay !== id)) bad.push('다시 보내지도 사람이 닫지도 않은 결제가 끝남 ' + s.one(id).state);
        }
        // 사흘 뒤에도 지우기가 남은 계정은 보낸 결제가 멈춰 돈 일이 열려 있는 때뿐이다
        for (const user of U) {
          const a = s.row(user), open = a?.open && s.one(a.open.pay);
          if (a?.closing && open?.state !== 'asked') bad.push('끝나지 않은 계정 지우기');
        }
      }
    } finally {
      for (const fn of cleanup) fn();
    }
    assert.deepEqual(bad, [], '씨앗 ' + seed + '\n' + trace.slice(-30).join('\n'));
  }
});

test('사람의 환불 끝은 포트원 기록이 장부와 다르게 보이면 끝내지 않고 어긋남 줄을 세우며, 조회하지 못한 때는 아무것도 적지 않는다', async t => {
  const s = setup(t);
  await s.join();
  const { pay: id } = s.row().period;
  s.pg.refunds.push('decline');
  assert.equal((await s.app('quit', { back: B.won.basic })).ok, true);
  s.pg.external(id, 1000);
  for (const ms of [minute, 10 * minute, hour, day]) await s.run(ms);
  assert.equal(s.one(id).refund.state, 'check');
  s.pg.external(id, B.won.basic - 1000, '관리자 취소');
  s.pg.outages = 1;
  const row = s.one(id), open = s.billing.issues();
  assert.deepEqual(await s.billing.refundDone(id, D, '포트원에서 남은 금액을 취소함'), { ok: false, code: 'UNAVAILABLE' });
  assert.deepEqual([s.one(id), s.billing.issues()], [row, open], '조회하지 못한 때는 아무것도 적지 않는다');
  assert.equal(s.issues('MISMATCH').length, 0);
  s.pg.edit = p => { p.amount.total += 1; };
  assert.deepEqual(await s.billing.refundDone(id, D, '포트원에서 남은 금액을 취소함'), { ok: false, code: 'CHANGED' });
  assert.deepEqual([s.one(id).refund.state, s.issues('MISMATCH').map(x => x.pay)], ['check', [id]]);
  s.pg.edit = null;
  assert.deepEqual(await s.billing.refundDone(id, D, '포트원에서 남은 금액을 취소함'), { ok: true });
  assert.deepEqual([s.one(id).refund.state, s.one(id).outside, s.issues('CHECK').length], ['done', B.won.basic, 0]);
});

test('같은 달이 또 결제됐는데 첫 조회에 밖에서 취소된 몫이 보이면 그만큼은 돌려주지 않고, 일부만 취소됐으면 사람이 확인한다', async t => {
  for (const cut of [B.won.basic, 5000]) {
    const s = setup(t);
    await s.join();
    await s.due();
    const paid = s.row().period.pay, row = s.one(paid);
    const copy = { ...structuredClone(row), id: row.id.replace(/-1$/, '-9'), try: 9, state: 'asked', paidAt: null, refund: null, rev: 0 };
    s.store.put('solioPayments', copy.id, copy);
    s.pg.records.set(copy.id, { ...structuredClone(s.pg.records.get(paid)), id: copy.id });
    s.pg.external(copy.id, cut);
    const before = [s.credits.view(A).left, s.row().n, s.row().months];
    await s.run(minute);
    // [1218d GI5] 같은 달의 또 결제에는 권리를 주지 않는다. 그 결제의 크레딧 묶음이 없고, 쓸 수 있는 크레딧과 구독의 달 수도 그대로다
    assert.deepEqual([!!s.credits.lotOf(A, copy.id), s.credits.view(A).left, s.row().n, s.row().months], [false, ...before], String(cut));
    const twin = s.one(copy.id);
    assert.deepEqual([twin.state, twin.outside, twin.refund?.amount ?? 0, twin.refund?.state ?? ''],
      ['paid', cut, B.won.basic - cut, cut === B.won.basic ? '' : 'check'], String(cut));
    assert.equal(s.pg.cancels.filter(c => c.id === copy.id).length, 0, String(cut));
    assert.deepEqual([s.issues('OUTSIDE').length, s.issues('DUPLICATE').length, s.issues('CHECK').length],
      [1, 1, cut === B.won.basic ? 0 : 1], String(cut));
    await s.run(day);
    assert.deepEqual([s.issues('OUTSIDE').length, s.row().period.pay], [1, paid], String(cut));
    // 하루가 지나도 남은 몫을 저절로 돌려주지 않는다. 일부만 취소된 결제는 사람이 확인할 환불과 그 목록 줄이 그대로 남는다
    assert.deepEqual([s.pg.cancels.filter(c => c.id === copy.id).length, s.one(copy.id).refund?.state ?? '', s.issues('CHECK').map(x => x.pay)],
      [0, cut === B.won.basic ? '' : 'check', cut === B.won.basic ? [] : [copy.id]], String(cut));
  }
});

test('넣기 전에 밖에서 일부 취소된 충전은 넣는 그때 얼리고, 그사이 닫은 바깥 취소 줄도 다시 세운다', async t => {
  // [1218d GI6] 거래가 끝날 때마다 그 충전의 묶음을 본다. 넣은 묶음이 얼지 않은 채 끝난 거래가 하나라도 있으면, 그 틈에 다른 요청이 크레딧을 잡을 수 있다
  const watch = (x, pay) => {
    const loose = [];
    x.store.transaction = function (fn) {
      const out = Store.prototype.transaction.call(this, fn), info = x.credits.payInfo(A, pay);
      if (info.lots && !info.frozen) loose.push(info.left);
      return out;
    };
    return () => {
      delete x.store.transaction;
      return loose;
    };
  };
  const s = setup(t);
  await s.join();
  s.pg.replies.push('busy');
  assert.equal((await s.buy()).code, 'WAITING');
  s.fill();
  await s.run(10 * minute);
  const p = s.bought();
  assert.deepEqual([p.state, p.granted], ['paid', false]);
  // 환불을 누르면 조회가 바깥 취소를 본다. 얼 묶음이 아직 없어 사람이 그 줄을 닫을 수 있다
  s.pg.external(p.id, 3000);
  assert.equal((await s.app('refund', { pay: p.id, won: 7000 })).code, 'NONE');
  assert.equal(s.one(p.id).outside, 3000);
  assert.deepEqual(s.billing.settleIssue(s.issues('OUTSIDE')[0].id, D, '봤음'), { ok: true });
  // 자리가 나면 다음 날 넣으면서 얼리고, 사람이 풀거나 닫도록 줄을 다시 세운다
  s.credits.hold(A, { id: 'use-1', what: 'scene', n: 1 });
  s.credits.settle(A, { id: 'use-1', used: 1 });
  const firstLoose = watch(s, p.id);
  await s.run(day);
  assert.deepEqual(firstLoose(), []);
  const info = s.credits.payInfo(A, p.id);
  assert.deepEqual([s.one(p.id).granted, info.frozen, info.left, info.stuck], [true, true, 0, 100]);
  const out = s.issues('OUTSIDE');
  assert.deepEqual(out.map(x => [x.pay, x.won]), [[p.id, 3000]]);
  assert.deepEqual(s.billing.settleIssue(out[0].id, D, '봤음'), { ok: false, code: 'USE_UNFREEZE' });
  assert.deepEqual(s.billing.unfreezePay(p.id, 30, 3000, 0, D, '바깥에서 30개 몫을 돌려줌'), { ok: true, n: 70, less: 30 });
  assert.equal(s.issues('OUTSIDE').length, 0);

  // 환불을 누르지 않아도 넣기 전에 포트원에서 바깥 취소를 먼저 보고, 넣으면서 얼린다
  const q = setup(t);
  await q.join();
  q.pg.replies.push('busy');
  assert.equal((await q.buy()).code, 'WAITING');
  q.fill();
  await q.run(10 * minute);
  const r = q.bought();
  assert.deepEqual([r.state, r.granted, r.outside], ['paid', false, 0]);
  q.pg.external(r.id, 3000);
  q.credits.hold(A, { id: 'use-1', what: 'scene', n: 1 });
  q.credits.settle(A, { id: 'use-1', used: 1 });
  // 조회하지 못한 날에는 넣지 않고, 다음 차례에 다시 본다
  q.pg.outages = 1;
  await q.run(day);
  assert.deepEqual([q.one(r.id).granted, q.credits.payInfo(A, r.id).lots], [false, 0]);
  const laterLoose = watch(q, r.id);
  await q.run(minute);
  assert.deepEqual(laterLoose(), []);
  const seen = q.credits.payInfo(A, r.id);
  assert.deepEqual([q.one(r.id).granted, q.one(r.id).outside, seen.frozen, seen.left, seen.stuck], [true, 3000, true, 0, 100]);
  assert.deepEqual(q.issues('OUTSIDE').map(x => [x.pay, x.won]), [[r.id, 3000]]);
  assert.equal(q.issues('CREDITS').length, 0);
});

test('밀린 구독의 카드를 바꿀 때 앞 달이 그사이 밖에서 모두 취소됐으면 거두지 않고, 조회가 끊기면 카드만 바꾼다', async t => {
  const s = setup(t);
  await s.join();
  s.pg.replies.push('decline');
  await s.due();
  assert.equal(s.row().state, 'late');
  const charged = s.pg.charges.length;
  s.pg.external(s.row().period.pay, B.won.basic);
  assert.equal((await s.card(await s.ticket({ for: 'card' }))).state, 'changed');
  assert.deepEqual([s.pg.charges.length, s.row().state, s.row().why], [charged, 'ended', 'outside']);

  const u = setup(t);
  await u.join();
  u.pg.replies.push('decline');
  await u.due();
  const before = u.pg.charges.length, old = u.row().card.mark;
  u.pg.outages = 1;
  assert.equal((await u.card(await u.ticket({ for: 'card' }))).state, 'later');
  assert.deepEqual([u.pg.charges.length, u.row().state, u.row().open, u.pg.outages], [before, 'late', null, 0]);
  assert.notEqual(u.row().card.mark, old);
  // 다음 차례(다시 거두는 날 오전 10시)에 바꾼 카드로 거둔다
  await u.at(atHour(u.row().late.nextDay, B.hour));
  assert.deepEqual([u.pg.charges.length, u.row().state, u.row().n], [before + 1, 'active', 2]);
});

test('계정을 지울 때 넣지 못한 충전도 먼저 조회해 밖에서 취소된 만큼을 빼고, 조회가 끊기면 다음 차례에 한다', async t => {
  const s = setup(t);
  assert.equal((await s.card(await s.ticket(top))).state, 'done');
  const first = s.bought().id;
  s.pg.replies.push('busy');
  assert.equal((await s.buy()).code, 'WAITING');
  s.fill();
  await s.run(10 * minute);
  const p = s.bought();
  assert.deepEqual([p.state, p.granted], ['paid', false]);
  s.pg.external(p.id, 6000);
  s.billing.closeAccount(A);
  s.pg.outages = 1;
  await s.run(minute);
  assert.deepEqual([!!s.row().closing, s.issues('ACCOUNT').length], [true, 0]);
  await s.run(minute);
  assert.equal(s.row().closing, 0);
  // [1218d GI8] 결제마다 돈 줄은 하나다. 다시 한 차례에서 같은 결제의 줄이 하나 더 서도 드러나게 줄 전체를 견준다
  assert.deepEqual(s.issues('ACCOUNT').map(x => [x.pay, x.won]).sort(), [[first, 10000], [p.id, 4000]].sort());
  assert.equal(s.one(p.id).outside, 6000);
});

test('채널 종류가 다르게 보여도 닫힌 표로 온 카드나 다른 고객 번호의 카드로는 벌을 닫지 않는다', async t => {
  const s = setup(t), used = await s.ticket();
  assert.equal((await s.card(used)).state, 'done');
  const late = randomUUID();
  s.pg.cards.set(late, { user: A, ...newest(env), type: 'LIVE' });
  assert.equal((await s.page('card', used, late)).state, 'closed');
  const fresh = await s.ticket(basic, D), stranger = randomUUID();
  s.pg.cards.set(stranger, { user: D, ...newest(env), type: 'LIVE', customer: planMark(A) });
  assert.equal((await s.page('card', fresh, stranger)).state, 'unverified');
  assert.deepEqual([s.issues('CONFIG').length, s.issues('CARD_MISMATCH').length], [0, 2]);
  assert.equal((await s.app('ticket', basic, D)).ok, true);
});

test('지운 카드를 포트원이 늦게 발급된 것으로 답해도 다시 받지 않고 다시 지우지도 않는다', async t => {
  const s = setup(t), first = await s.ticket(), k1 = randomUUID(), k2 = randomUUID();
  assert.equal((await s.card(first, A, k1)).state, 'done');
  const mark = s.row().card.mark;
  // 쓴 표로 다른 카드가 오면 받지 않고 지울 목록에 넣는다
  assert.equal((await s.card(first, A, k2)).state, 'closed');
  assert.equal(s.row().drop.length, 1);
  await s.run(minute);
  assert.deepEqual([s.pg.deleted, s.row().drop], [[k2], []]);
  // 지우기 전에 읽은 조회처럼 지운 카드를 아직 발급된 것으로 답한다
  s.pg.cards.set(k2, { user: A, ...newest(env) });
  assert.equal((await s.page('card', await s.ticket({ for: 'card' }), k2)).state, 'closed');
  assert.deepEqual([s.row().card.mark, s.row().drop], [mark, []]);
  await s.run(hour);
  assert.deepEqual(s.pg.deleted, [k2]);
});

test('결제 시각 바로 앞에 조회 없이 읽은 차례는 거래 안에서 시각이 지나도 새 달을 거두지 않는다', async t => {
  const s = setup(t);
  await s.join();
  const due = s.row().period.until, { get, transaction } = s.store;
  let inside = false, armed = true, pending = false;
  // 거래 밖에서 구독 줄을 처음 읽은 뒤, 그다음 거래가 열리는 순간 결제 시각이 된다
  s.store.transaction = function (fn) {
    if (pending) {
      pending = false;
      s.time = due;
    }
    inside = true;
    try { return transaction.call(this, fn); } finally { inside = false; }
  };
  s.store.get = function (kind, id) {
    if (armed && !inside && kind === 'solioPlans') {
      armed = false;
      pending = true;
    }
    return get.call(this, kind, id);
  };
  await s.at(due - 1);
  s.store.transaction = transaction;
  s.store.get = get;
  assert.deepEqual([armed, pending, s.time], [false, false, due]);
  assert.deepEqual([s.pg.charges.length, s.row().open, s.row().n], [1, null, 1]);
  await s.run(minute);
  assert.deepEqual([s.pg.charges.length, s.row().n], [2, 2]);
});

test('쓰던 카드와 같은 카드로 다시 들다가 거절돼도 그 카드를 지우지 않는다', async t => {
  const s = setup(t), key = randomUUID();
  assert.equal((await s.card(await s.ticket(), A, key)).state, 'done');
  assert.equal((await s.app('quit', { back: (await s.view()).quote.quit.back })).ok, true);
  const mark = s.row().card.mark, charges = s.pg.charges.length;
  s.pg.replies.push('decline');
  // 등록 단계에서 막힌 것이 아니라, 같은 카드로 실제로 다시 거두러 가서 거절된 길이다
  assert.equal((await s.card(await s.ticket(), A, key)).state, 'declined');
  const tried = s.pay().find(p => p.why === 'join' && p.state === 'failed');
  assert.deepEqual([s.pg.charges.length, s.pg.charges.at(-1).billingKey, tried?.ours, tried?.card], [charges + 1, key, false, mark]);
  assert.deepEqual([s.row().state, s.row().card?.mark, s.row().drop.length], ['ended', mark, 0]);
  await s.run(hour);
  assert.equal(s.pg.deleted.includes(key), false);
});

test('설정의 벌이 바뀐 뒤에 온 카드는 쓴 표의 앞 결과를 싣지 않고, 쓰지 않은 표만 「바뀜」으로 알린다', async t => {
  const s = setup(t), used = await s.ticket(), fresh = await s.ticket(basic, D);
  assert.equal((await s.card(used)).state, 'done');
  s.boot({ ...env, SOLIO_PLAN_TEST_CHANNEL_KEY: 'another-fictional-channel-key' });
  const late = await s.page('card', used, randomUUID());
  assert.deepEqual([late.state, late.card, late.swapped], ['closed', null, false]);
  assert.equal((await s.page('card', fresh, randomUUID())).state, 'changed');
});

test('넣지 못한 충전은 넣을 묶음의 날짜가 지나면 더 넣지 않고 목록 줄을 사람에게 남긴다', async t => {
  const s = setup(t);
  assert.equal((await s.card(await s.ticket(top))).state, 'done');
  s.pg.replies.push('busy');
  assert.equal((await s.buy()).code, 'WAITING');
  fillWallet(s.credits, s.store, A, 240, i => ({ id: 'long-' + i, kind: 'bought', n: 1, until: s.time + 400 * day, pay: 'long-' + i }));
  await s.run(10 * minute);
  const p = s.bought();
  assert.deepEqual([p.state, p.granted, s.issues('CREDITS').length], ['paid', false, 1]);
  await s.at(p.paidAt + 366 * day);
  assert.deepEqual([s.one(p.id).granted, s.credits.payInfo(A, p.id).lots, s.issues('CREDITS').map(x => x.pay)], [null, 0, [p.id]]);
  // 더 넣지 않기로 정해진 뒤에는 사람이 처리함으로 닫는다
  assert.deepEqual(s.billing.settleIssue(s.issues('CREDITS')[0].id, D, '돌려줄지 따로 정함'), { ok: true });
  assert.equal(s.issues('CREDITS').length, 0);
});

test('얼어 있는 충전이 있는 계정을 지우면 언 몫까지 돈 줄에 올린다', async t => {
  const s = setup(t);
  await s.join();
  await s.buy();
  const { id } = s.bought();
  s.pg.external(id, 3000);
  await s.run(day);
  assert.deepEqual([s.credits.payInfo(A, id).left, s.credits.payInfo(A, id).stuck], [0, 100]);
  s.billing.closeAccount(A);
  await s.run(minute);
  // 돈 줄은 결제 10,000원에서 바깥 취소 3,000원을 뺀 7,000원을 넘지 않는다
  assert.deepEqual(s.issues('ACCOUNT').map(x => [x.pay, x.won]), [[id, 7000]]);
  // [1218d GI9] 100개 가운데 50개를 이미 썼으면 돈 줄은 남은 50개 몫 5,000원이다. 결제액에서 바깥 취소만 뺀 7,000원이 아니다
  const u = setup(t);
  await u.join();
  await u.buy();
  const half = u.bought().id;
  assert.equal(u.credits.hold(A, { id: 'use-50', what: 'scene', n: 50, only: 'bought' }).ok, true);
  assert.equal(u.credits.settle(A, { id: 'use-50', used: 50 }).ok, true);
  u.pg.external(half, 3000);
  await u.run(day);
  const rest = u.credits.payInfo(A, half);
  assert.equal(rest.left + rest.stuck, 50);
  u.billing.closeAccount(A);
  await u.run(minute);
  assert.deepEqual(u.issues('ACCOUNT').map(x => [x.pay, x.won]), [[half, 5000]]);
});

test('계정 지우기로 얼린 충전을 사람이 풀어 준 뒤 다시 지우면, 새 일로 다시 얼리고 닫았던 돈 줄 대신 새 줄을 세운다', async t => {
  const s = setup(t);
  await s.join();
  await s.buy();
  const { id } = s.bought();
  s.billing.closeAccount(A);
  await s.run(minute);
  const first = s.issues('ACCOUNT');
  assert.deepEqual([s.credits.view(A).frozen, first.map(x => [x.pay, x.round])], [100, [[id, 1]]]);
  // 사람이 계정 정지를 풀며 묶음을 풀어 준 뒤 돈 줄을 닫는다. [1218e GA1] 묶음이 얼어 있는 동안에는 돈 줄을 먼저 닫지 못한다
  assert.deepEqual(s.billing.settleIssue(first[0].id, D, '정지 해제'), { ok: false, code: 'USE_UNFREEZE' });
  assert.deepEqual(s.billing.unfreezePay(id, 0, 0, 1, D, '정지 해제'), { ok: true, n: 100, less: 0 });
  assert.deepEqual(s.billing.settleIssue(first[0].id, D, '정지 해제'), { ok: true });
  assert.deepEqual([s.credits.view(A).frozen, s.issues('ACCOUNT').length], [0, 0]);
  // 다시 지우면 같은 묶음을 새 일로 얼리고, 사람이 볼 줄도 새로 선다
  s.billing.closeAccount(A);
  await s.run(minute);
  const again = s.issues('ACCOUNT');
  assert.deepEqual([s.credits.view(A).frozen, again.map(x => [x.pay, x.round])], [100, [[id, 3]]]);
  assert.notEqual(again[0].id, first[0].id);
});

test('[1218e GA1] 계정 지우기로 얼린 충전의 돈 줄은 묶음이 얼어 있는 동안 처리함으로 닫지 못하고, 닫기로 언 몫을 정한 뒤에 닫는다', async t => {
  const s = setup(t);
  await s.join();
  await s.buy();
  const { id } = s.bought();
  s.billing.closeAccount(A);
  await s.run(minute);
  const [row] = s.issues('ACCOUNT');
  assert.deepEqual([row.pay, row.won, s.credits.view(A).frozen], [id, 10000, 100]);
  // 바깥 취소가 없는 충전이어도 먼저 닫으면 묶음은 언 채로 목록에서만 사라진다
  assert.deepEqual(s.billing.settleIssue(row.id, D, '먼저 닫기'), { ok: false, code: 'USE_UNFREEZE' });
  assert.deepEqual([s.issues('ACCOUNT').length, s.credits.view(A).frozen], [1, 100]);
  // 사람이 언 묶음을 닫아 언 몫을 정한 뒤에는 돈 줄을 닫는다
  assert.deepEqual(s.billing.closeFrozen(id, 0, 1, D, '돌려준 뒤 닫기'), { ok: true, n: 100 });
  assert.deepEqual(s.billing.settleIssue(row.id, D, '돌려줌'), { ok: true });
  assert.deepEqual([s.issues('ACCOUNT').length, s.credits.view(A).frozen], [0, 0]);
});

test('밀린 달을 새 카드로 거두는 답을 기다리는 사이 구독이 끝나 모두 돌려주면, 카드 바꾸기 표에는 끝이 아니라 닫힘으로 적는다', async t => {
  const s = setup(t);
  await s.join();
  const paid = s.row().period.pay;
  s.pg.replies.push('decline');
  await s.due();
  assert.equal(s.row().state, 'late');
  const ticket = await s.ticket({ for: 'card' });
  // 새 카드로 밀린 달을 거두는 그때 앞 달이 밖에서 모두 취소되고, 그 결제의 답은 (다시 보내도) 닿지 않는다
  let id = '';
  s.pg.only = pay => {
    if (!id) {
      id = pay;
      s.pg.external(paid, B.won.basic);
    }
    return pay === id ? 'lost' : '';
  };
  await s.card(ticket);
  assert.equal(s.row().open.pay, id);
  // 다음 날 맞춰 보기가 앞 달의 취소를 보고 구독을 끝낸다. 그 뒤에 된 결제는 모두 돌려준다
  await s.run(day);
  assert.equal(s.row().state, 'ended');
  s.pg.only = null;
  s.pg.appear(id);
  await s.run(hour);
  assert.deepEqual([s.one(id).state, s.one(id).refund.state, s.issues('ENDED').length], ['paid', 'done', 1]);
  const row = s.store.get('solioPlanTickets', createHash('sha256').update(ticket).digest('hex'));
  assert.deepEqual([row.pay, row.state], [id, 'closed']);
});

test('자정 정각에 끝나는 이용표는 쓸 수 있는 마지막 날을 그 전날로 알린다', async t => {
  const s = setup(t);
  // 한국 시각 23시 45분에 연 들기 표와 충전 표는 자정 정각에 끝난다. 쓸 수 있는 날은 그날까지다
  await s.at(atHour('2027-01-31', 23) + 45 * minute);
  const join = await s.app('ticket', basic);
  assert.deepEqual([join.ok, join.until], [true, '2027-01-31']);
  const charge = await s.app('ticket', { for: 'credits', ...pack });
  assert.deepEqual([charge.ok, charge.until], [true, '2027-01-31']);
  // 자정을 넘기지 않는 표는 연 그날이다
  await s.at(atHour('2027-02-01', 12));
  assert.equal((await s.app('ticket', basic)).until, '2027-02-01');
});

// [1218i] 판 전 점검: 열쇠가 다른 복구본(작업실 백업 시험의 잘못된 열쇠와 같은 꼴)에서도 회사 서버가 뜬다.
// 선물 코드 소금을 읽지 못하면 원본을 덮지 않고, 지갑은 소금이 없어 선물 코드만 닫는다. 로그에도 소금이 나가지 않는다
test('[1218i] 복구한 DB의 열쇠가 맞지 않아도 회사 서버는 뜨고, 선물 코드 소금은 덮지 않은 채 선물 코드만 닫는다', async t => {
  const { createCompanyApp } = await import('./server.mjs');
  const { DatabaseSync } = await import('node:sqlite');
  const directory = mkdtempSync(join(tmpdir(), 'solio-plan-salt-'));
  const apps = new Set();
  const open = () => {
    const app = createCompanyApp({ dataDir: directory, messengerDataDir: join(directory, 'messenger'), port: 0, allowTestHost: true,
      schedule: false, synkIdentityConfig: null, solioPlanEnv: {} });
    apps.add(app);
    return app;
  };
  t.after(async () => {
    for (const app of apps) await app.stop();
    rmSync(directory, { recursive: true, force: true });
  });
  const row = () => {
    const db = new DatabaseSync(join(directory, 'company.sqlite'), { readOnly: true });
    try { return db.prepare("SELECT ciphertext FROM credentials WHERE id = 'solio-gift-salt'").get()?.ciphertext; } finally { db.close(); }
  };
  const first = open();
  const salt = first.store.secret('solio-gift-salt');
  assert.match(salt, /^[0-9a-f]{64}$/);
  await first.stop();
  apps.delete(first);
  const before = row();
  assert.ok(before);
  writeFileSync(join(directory, 'encryption.key'), randomBytes(32), { mode: 0o600 });
  const logs = [];
  for (const method of ['log', 'warn', 'error']) t.mock.method(console, method, (...args) => logs.push(args.map(String).join(' ')));
  const second = open();
  assert.equal(row(), before);
  assert.throws(() => second.store.secret('solio-gift-salt'));
  assert.ok(logs.some(line => line.includes('gift salt unreadable')));
  assert.equal(logs.some(line => line.includes(salt) || line.includes(before)), false);
  // 이때 서버는 지갑에 소금 null을 넘긴다. 소금이 null이면 선물 코드가 CLOSED인 것은 solio-credits 시험이 본다
});
