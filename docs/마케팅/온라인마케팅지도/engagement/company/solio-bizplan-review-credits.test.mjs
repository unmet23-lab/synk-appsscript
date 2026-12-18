import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from './store.mjs';
import { createSolioCredits } from './solio-credits.mjs';
import { createSolioBizplanReview, SOLIO_BIZPLAN_REVIEW_PATH, SOLIO_BIZPLAN_MODEL, SOLIO_BIZPLAN_LIMITS } from './solio-bizplan-review.mjs';

// 크레딧 심사(2단계 설계 9장)만 본다. 무료 심사의 동작은 solio-bizplan-review.test.mjs가 본다
const ALICE = '11111111-1111-4111-8111-111111111111';
const OLD = '33333333-3333-4333-8333-333333333333';
const PLAN = '우리 그래놀라는 2025년 매출 10억 원을 달성했습니다.';
const LONG = 'ㄱ'.repeat(101);
const KEY = { SOLIO_BIZPLAN_ANTHROPIC_API_KEY: 'sk-ant-test-' + 'x'.repeat(30) };
const SCHEMA = { type: 'object', additionalProperties: false, required: ['notes'], properties: { notes: { type: 'array', items: { type: 'string' } } } };
const AT = Date.parse('2026-12-17T03:00:00Z'), MIN = 60000, HOUR = 3600000, DAY = 86400000;
const KIND = 'solioBizplanUsage';
const { ticketMs, creditSettleMs, dayTokens } = SOLIO_BIZPLAN_LIMITS;

const answer = init => ({ ok: true, status: 200, json: async () => ({ model: SOLIO_BIZPLAN_MODEL, stop_reason: 'end_turn',
  usage: { input_tokens: 100, output_tokens: 20, ...(JSON.parse(init.body).fallbacks ? { iterations: [{ type: 'message', model: null, input_tokens: 100, output_tokens: 20 }] } : {}) },
  content: [{ type: 'text', text: JSON.stringify({ notes: ['근거가 없습니다'] }) }] }) });

// 공급자 흉내. plan에 넣은 차례대로 답 부르기에 답한다: answer(기본), fail(서버 쪽 실패), hang(끊기거나 시험이 늦게 답하게 할 때까지 기다림.
// hung에 { resolve, init }을 남긴다)
function provider() {
  const plan = [], hung = [];
  const fetchImpl = async (url, init) => {
    if (url.endsWith('/count_tokens')) return { ok: true, status: 200, json: async () => ({ input_tokens: JSON.parse(init.body).messages[0].content.length }) };
    const step = plan.shift() || 'answer';
    if (step === 'fail') {
      const body = { error: { type: 'api_error' } };
      return { ok: false, status: 500, json: async () => body, text: async () => JSON.stringify(body) };
    }
    if (step === 'hang') {
      return new Promise((resolve, reject) => {
        hung.push({ resolve, init });
        init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
      });
    }
    return answer(init);
  };
  return { plan, hung, fetchImpl };
}

function setup(t, { limits = undefined, give = 0 } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'synk-bizplan-credits-'));
  const store = new Store(directory);
  t.after(() => {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const clock = { t: AT };
  const credits = createSolioCredits({ store, now: () => clock.t, mode: 'TEST' });
  const api = provider();
  const make = (wallet = credits, at = store) => createSolioBizplanReview({ store: at, env: KEY, fetchImpl: api.fetchImpl, now: () => clock.t, credits: wallet,
    identity: async () => ALICE, body: async req => req.payload,
    send: (res, status, value) => { res.status = status; res.value = value; res.writableEnded = true; },
    clientAddress: () => '127.0.0.1', limits });
  const handler = make();
  const call = async (payload, use = handler) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, payload, socket: { remoteAddress: '127.0.0.1' } };
    const res = Object.assign(new EventEmitter(), { headersSent: false, writableEnded: false });
    assert.equal(await use(req, res, new URL('https://workspace.synk.im' + SOLIO_BIZPLAN_REVIEW_PATH)), true);
    return { status: res.status, ...res.value };
  };
  const fund = n => store.transaction(() => credits.give(ALICE, { id: `pack-${n}-${clock.t}`, kind: 'bought', n, until: clock.t + 365 * DAY, pay: `pay-${clock.t}` }));
  if (give) assert.equal(fund(give).ok, true);
  return {
    store, dir: directory, clock, credits, api, call, make, handler,
    left: () => credits.view(ALICE).left,
    held: () => credits.view(ALICE).held,
    row: () => store.get(KIND, ALICE),
    shut: id => store.get(KIND, ALICE).shut.find(x => x.id === id),
    // 무료 세 번을 다 쓴 계정
    useFree: () => store.transaction(() => store.put(KIND, ALICE, { used: 3 })),
  };
}
const start = (s, extra = {}) => s.call({ op: 'start', chars: PLAN.length, ...extra });
const turn = (s, ticket, prompt = PLAN) => s.call({ op: 'turn', ticket, prompt, schema: SCHEMA });
const finish = (s, ticket, ok) => s.call({ op: 'finish', ticket, ok });
const paid = async s => (await start(s, { pay: 'credits' })).ticket;

test('무료가 남아 있으면 크레딧으로 하겠다고 보내도 무료로 열고 크레딧을 잡지 않는다', async t => {
  const s = setup(t, { give: 100 });
  const r = await start(s, { pay: 'credits' });
  assert.deepEqual([r.status, r.paid], [200, undefined]);
  assert.equal(s.left(), 100);
  assert.equal((await turn(s, r.ticket)).status, 200);
  const f = await finish(s, r.ticket, true);
  assert.deepEqual([f.counted, f.free.used, f.credits], [true, 1, undefined]);
  assert.equal(s.left(), 100);
});

test('무료를 다 쓴 계정은 크레딧으로 하기를 보냈을 때만 열고, 여는 거래에서 50개를 잡으며 무료 횟수는 그대로다', async t => {
  const s = setup(t, { give: 100 });
  s.useFree();
  assert.equal((await s.call({ op: 'status' })).price, 50);
  assert.equal((await start(s)).error.code, 'FREE_USED_UP');
  assert.equal((await start(s, { pay: 'free' })).error.code, 'FREE_USED_UP');
  const r = await start(s, { pay: 'credits' });
  assert.deepEqual([r.status, r.paid, r.free.used, r.free.left], [200, 50, 3, 0]);
  assert.deepEqual([s.left(), s.held(), s.row().open.hold], [50, 50, 'review:' + r.ticket]);
  assert.equal((await turn(s, r.ticket)).status, 200);
  const f = await finish(s, r.ticket, true);
  assert.deepEqual([f.counted, f.free.used, f.credits], [true, 3, { paid: 50, used: 50 }]);
  assert.deepEqual([s.left(), s.held()], [50, 0]);
  // 같은 표의 둘째 끝 알림은 장부를 바꾸지 않고 첫 결과를 돌려준다
  const again = await finish(s, r.ticket, false);
  assert.deepEqual([again.counted, again.credits], [true, { paid: 50, used: 50 }]);
  assert.equal(s.left(), 50);
});

test('크레딧이 모자라면 402로 열지 않고 하루 여덟 번 선도 쓰지 않는다', async t => {
  const s = setup(t, { give: 20 });
  s.useFree();
  const r = await start(s, { pay: 'credits' });
  assert.deepEqual([r.status, r.error.code], [402, 'CREDITS_SHORT']);
  assert.deepEqual([s.row().starts, s.row().open, s.left(), s.held()], [[], null, 20, 0]);
});

test('지갑이 없는 서버는 값을 알리지 않고 크레딧 심사를 열지 않는다', async t => {
  const s = setup(t, { give: 100 });
  s.useFree();
  const bare = s.make(null);
  assert.equal((await s.call({ op: 'status' }, bare)).price, undefined);
  assert.equal((await s.call({ op: 'start', chars: PLAN.length, pay: 'credits' }, bare)).error.code, 'FREE_USED_UP');
  assert.equal(s.left(), 100);
});

test('답이 나간 표는 ok:false여도 되돌리는 조건이 없으면 쓴 것이고, 답이 나가지 않은 표는 돌려준다', async t => {
  const s = setup(t, { give: 100 });
  s.useFree();
  const a = await paid(s);
  await turn(s, a);
  assert.deepEqual((await finish(s, a, false)).credits, { paid: 50, used: 50 });
  const b = await paid(s);
  assert.deepEqual((await finish(s, b, true)).credits, { paid: 50, used: 0 });
  assert.equal(s.left(), 50);
});

test('서버 쪽 실패로 깨진 크레딧 표에 ok:false가 오면 돌려주고, 무료 표의 되돌림 수는 건드리지 않는다', async t => {
  const s = setup(t, { give: 100 });
  s.useFree();
  const r = await paid(s);
  assert.equal((await turn(s, r)).status, 200);
  s.api.plan.push('fail');
  assert.equal((await turn(s, r)).status, 502);
  const f = await finish(s, r, false);
  assert.deepEqual([f.counted, f.credits, f.free.used], [false, { paid: 50, used: 0 }, 3]);
  assert.deepEqual([s.row().refunds, s.row().shorts, s.row().kept], [0, 0, 0]);
  assert.equal(s.left(), 100);
});

test('몫이 모자란 차례만 있는 크레딧 표는 ok:false면 몇 번이든 돌려준다(무료 표의 두 번 상한을 쓰지 않는다)', async t => {
  const s = setup(t, { give: 200, limits: { promptChars: 100 } });
  s.useFree();
  for (let i = 0; i < 3; i++) {
    const r = await paid(s);
    assert.equal((await turn(s, r)).status, 200);
    assert.equal((await turn(s, r, LONG)).error.code, 'TURN_TOO_LONG');
    assert.deepEqual((await finish(s, r, false)).credits, { paid: 50, used: 0 });
  }
  assert.deepEqual([s.left(), s.row().shorts, s.row().refunds], [200, 0, 0]);
});

test('닫힌 뒤 30분 안의 첫 finish만 앱의 ok를 보고, 그 뒤의 finish는 맞춰 보기 규칙으로 끝낸다', async t => {
  const s = setup(t, { give: 100, limits: { promptChars: 100 } });
  s.useFree();
  const late = await paid(s);
  await turn(s, late);
  await turn(s, late, LONG);
  // 기한(40분)에 닫힌 것을 31분 뒤에야 알아챈다. 닫힌 시각은 기한이라 30분 창이 다시 열리지 않는다
  s.clock.t += ticketMs + creditSettleMs + MIN;
  const f = await finish(s, late, false);
  assert.deepEqual(f.credits, { paid: 50, used: 50 });
  assert.equal(s.shut(late).closedAt, AT + ticketMs);
  const fresh = await paid(s);
  await turn(s, fresh);
  await turn(s, fresh, LONG);
  s.clock.t += ticketMs + creditSettleMs - MIN;
  assert.deepEqual((await finish(s, fresh, false)).credits, { paid: 50, used: 0 });
  assert.equal(s.left(), 50);
});

test('finish가 오지 않은 크레딧 표는 잡기 기한 뒤 맞춰 보기가 끝내고, 다시 불러도 같은 표를 두 번 끝내지 않는다', async t => {
  const s = setup(t, { give: 200, limits: { promptChars: 100 } });
  s.useFree();
  // 답이 나간 표, 답이 나가지 않은 표, 서버 쪽 실패로 깨진 표, 몫이 모자란 차례만 있는 표
  const a = await paid(s);
  await turn(s, a);
  const b = await paid(s);
  const c = await paid(s);
  await turn(s, c);
  s.api.plan.push('fail');
  await turn(s, c);
  const d = await paid(s);
  await turn(s, d);
  await turn(s, d, LONG);
  assert.equal(s.left(), 0);
  assert.deepEqual(s.handler.settleDue(), { settled: 0, failed: 0 });
  s.clock.t += ticketMs + creditSettleMs + 1;
  assert.deepEqual(s.handler.settleDue(), { settled: 4, failed: 0 });
  assert.deepEqual([a, b, c, d].map(id => [s.shut(id).done, s.shut(id).usedCredits]), [[true, 50], [true, 0], [true, 0], [true, 50]]);
  assert.deepEqual([s.left(), s.held()], [100, 0]);
  assert.deepEqual(s.handler.settleDue(), { settled: 0, failed: 0 });
  // 그 뒤에 온 finish는 장부를 바꾸지 않고 끝낸 결과를 돌려준다
  assert.deepEqual((await finish(s, a, false)).credits, { paid: 50, used: 50 });
  assert.equal(s.left(), 100);
});

test('맞춰 보기는 기한이 지나도 아직 열린 표의 잡기는 건드리지 않고 세지도 않으며, 표가 사라진 잡기는 돌려준다', async t => {
  const s = setup(t, { give: 100 });
  s.useFree();
  const r = await paid(s);
  await turn(s, r);
  // 잡기 기한이 표보다 먼저 온 때: 표가 열려 있는 동안은 끝내지 않는다
  s.store.transaction(() => assert.equal(s.credits.soon(ALICE, { id: 'review:' + r, until: s.clock.t + MIN }).ok, true));
  s.clock.t += 2 * MIN;
  assert.deepEqual(s.handler.settleDue(), { settled: 0, failed: 0 });
  assert.deepEqual([s.row().open.id, s.left(), s.held()], [r, 50, 50]);
  // 계정 행이 지워진 때. 열린 표였던 잡기는 그 표의 기한까지 건너뛰니 기한에 돌려준다
  s.store.transaction(() => s.store.put(KIND, ALICE, { used: 3 }));
  assert.deepEqual(s.handler.settleDue(), { settled: 0, failed: 0 });
  s.clock.t = AT + ticketMs;
  assert.deepEqual(s.handler.settleDue(), { settled: 1, failed: 0 });
  assert.deepEqual([s.left(), s.held()], [100, 0]);
});

test('차례 도중 기한이 지나 닫힌 크레딧 표는 broke로 굳어, ok:false에 돌려준다', async t => {
  const s = setup(t, { give: 100 });
  s.useFree();
  const r = await paid(s);
  assert.equal((await turn(s, r)).status, 200);
  s.api.plan.push('hang');
  const pending = turn(s, r);
  for (let i = 0; !s.api.hung.length; i++) {
    if (i > 2000) assert.fail('차례가 공급자를 부르지 않았다');
    await new Promise(done => setImmediate(done));
  }
  // 기한이 지났다. 다음 거래 맨 앞의 정리가 도는 차례째로 표를 닫는다
  s.clock.t += ticketMs;
  assert.equal((await start(s, { pay: 'credits' })).status, 200);
  // 운영에서는 기한에 표 만료 타이머가 이 부르기를 멈춘다. 가짜 시계는 실제 타이머를 움직이지 못하니, 여기서는 표가 닫힌 뒤에 공급자의
  // 답이 늦게 온 것으로 차례를 끝낸다. 닫힌 표의 답은 돌려주지 않는다(전에는 차례 시간 한도 270초를 실제로 기다린 뒤에야 끝났다)
  const late = s.api.hung[0];
  late.resolve(answer(late.init));
  assert.equal((await pending).error.code, 'TICKET_GONE');
  assert.deepEqual([s.shut(r).broke, s.shut(r).charged], [true, true]);
  assert.deepEqual((await finish(s, r, false)).credits, { paid: 50, used: 0 });
  assert.deepEqual([s.left(), s.held()], [50, 50]);
});

test('크레딧을 끝내지 않은 닫힌 크레딧 표는 최근 여덟 개 셈에 넣지 않고 끝날 때까지 남는다', async t => {
  const s = setup(t, { give: 500 });
  s.useFree();
  const tickets = [];
  for (let i = 0; i < 10; i++) {
    tickets.push(await paid(s));
    s.clock.t += 3 * HOUR;
  }
  assert.equal(s.row().shut.length, 9);
  assert.equal(s.left(), 0);
  // 가장 오래된 표도 남아 있어 finish를 받는다(답이 나가지 않았으니 돌려준다). 이 거래 맨 앞에서 마지막 표도 기한이 지나 닫힌다
  assert.deepEqual((await finish(s, tickets[0], true)).credits, { paid: 50, used: 0 });
  assert.deepEqual([s.row().shut.length, s.left()], [10, 50]);
  // 끝낸 표는 여덟 개 셈에 들어가, 모두 끝낸 뒤에는 오래된 둘이 빠진다
  for (const id of tickets.slice(1)) assert.deepEqual((await finish(s, id, true)).credits, { paid: 50, used: 0 });
  assert.equal(s.left(), 500);
  assert.equal((await finish(s, tickets[0], true)).error.code, 'TICKET_GONE');
  assert.equal((await finish(s, tickets[1], true)).error.code, 'TICKET_GONE');
  assert.deepEqual((await finish(s, tickets[2], false)).credits, { paid: 50, used: 0 });
  assert.equal(s.row().shut.length, 8);
});

test('판매 설정이 바뀌어 다른 MODE에서 잡은 크레딧은 쓴 것으로 세지 않고 돌려준다', async t => {
  const s = setup(t, { give: 100 });
  s.useFree();
  const r = await paid(s);
  await turn(s, r);
  const live = s.make(createSolioCredits({ store: s.store, now: () => s.clock.t, mode: 'LIVE' }));
  const f = await s.call({ op: 'finish', ticket: r, ok: true }, live);
  assert.deepEqual(f.credits, { paid: 50, used: 0 });
  assert.equal(s.left(), 100);
});

test('크레딧 표는 하루 몫을 보지 않고 열고, 그 표가 쓴 양은 무료 표의 하루 몫에 넣지 않는다', async t => {
  const s = setup(t, { give: 100, limits: { dayTokens: SOLIO_BIZPLAN_LIMITS.ticketTokens } });
  // 무료 세 번을 다 쓰고 하루 몫을 꽉 채운 계정도 크레딧으로는 연다
  s.store.transaction(() => s.store.put(KIND, ALICE, { used: 3, starts: [new Date(AT - HOUR).toISOString()],
    shut: [{ id: OLD, spent: dayTokens, charged: true, counted: true, done: true }] }));
  assert.equal((await start(s, { pay: 'credits' })).status, 200);
  // 하루 몫을 꽉 채운 것이 크레딧 표뿐이면 무료 표도 연다(연 기록은 크레딧 표가 여는 꼴 그대로: 시각, 낸 크레딧, 표 번호)
  const paidShut = [{ id: OLD, spent: dayTokens, charged: true, counted: true, done: true, paid: 50, hold: 'review:' + OLD, closedAt: AT - HOUR, usedCredits: 50 }];
  s.store.transaction(() => s.store.put(KIND, ALICE, { used: 2, starts: [{ at: new Date(AT - HOUR).toISOString(), paid: 50, id: OLD }], shut: paidShut }));
  const free = await start(s);
  assert.deepEqual([free.status, free.paid], [200, undefined]);
  // 표 번호가 없는 옛 연 기록이 크레딧 표와 짝지어지면 몫을 다 쓴 것으로 본다
  s.store.transaction(() => s.store.put(KIND, ALICE, { used: 2, starts: [new Date(AT - HOUR).toISOString()], shut: paidShut }));
  assert.equal((await start(s)).error?.code, 'DAILY_LIMIT');
});

test('무료가 남아 있으면 pay에 free를 보내도 무료로 연다', async t => {
  const s = setup(t, { give: 100 });
  const r = await start(s, { pay: 'free' });
  assert.deepEqual([r.status, r.paid, r.free.left, s.left(), s.held()], [200, undefined, 3, 100, 0]);
});

test('새 표가 앞 크레딧 표를 일찍 닫으면 맞춰 보기가 닫힌 뒤 30분에 그 잡기를 끝낸다', async t => {
  const s = setup(t, { give: 100 });
  s.useFree();
  const a = await paid(s);
  s.clock.t += MIN;
  const b = await paid(s);
  assert.deepEqual([s.left(), s.held()], [0, 100]);
  s.clock.t += creditSettleMs - 1;
  assert.deepEqual(s.handler.settleDue(), { settled: 0, failed: 0 });
  s.clock.t += 1;
  assert.deepEqual(s.handler.settleDue(), { settled: 1, failed: 0 });
  // 답이 나가지 않은 표라 돌려준다. 열린 B는 그대로다
  assert.deepEqual([s.shut(a).done, s.shut(a).usedCredits, s.left(), s.held(), s.row().open.id], [true, 0, 50, 50, b]);
});

test('첫 finish 때 지갑을 쓰지 못해도 앱이 보낸 ok를 표에 남겨, 맞춰 보기와 다시 부르기가 그 말을 따른다', async t => {
  const s = setup(t, { give: 100, limits: { promptChars: 100 } });
  s.useFree();
  const a = await paid(s);
  await turn(s, a);
  await turn(s, a, LONG);
  await paid(s);
  assert.equal((await s.call({ op: 'finish', ticket: a, ok: false }, s.make(null))).status, 503);
  assert.deepEqual([s.shut(a).said, s.shut(a).done, s.held()], [false, false, 100]);
  s.clock.t += creditSettleMs + 1;
  assert.deepEqual(s.handler.settleDue(), { settled: 1, failed: 0 });
  // 답은 나갔지만 몫이 모자란 차례가 있었고 앱이 ok:false라 했으니 돌려준다
  assert.deepEqual([s.shut(a).usedCredits, s.left(), s.held()], [0, 50, 50]);
  assert.deepEqual((await finish(s, a, true)).credits, { paid: 50, used: 0 });
});

test('닫힌 표 목록에서 밀려난 크레딧 표도 하루 몫에 넣지 않는다', async t => {
  const s = setup(t, { give: 50, limits: { dayTokens: 840000 } });
  s.useFree();
  for (let i = 0; i < 8; i++) {
    const id = await paid(s);
    assert.deepEqual((await finish(s, id, true)).credits, { paid: 50, used: 0 });
    s.clock.t += MIN;
  }
  s.clock.t += DAY;
  // 나중에 되돌림을 받아 무료 한 번이 남은 계정. 답 없이 무료 표 둘을 열고 닫는다
  s.store.transaction(() => s.store.put(KIND, ALICE, { ...s.row(), used: 2 }));
  for (let i = 0; i < 2; i++) {
    const r = await start(s);
    assert.equal(r.status, 200);
    assert.equal((await finish(s, r.ticket, true)).counted, false);
  }
  assert.deepEqual([s.row().starts.length, s.row().shut.length], [10, 8]);
  assert.equal((await start(s)).status, 200);
});

test('표는 끝났는데 잡기만 남았으면 맞춰 보기가 표에 적힌 결과로 끝내고, 이미 끝난 잡기는 세지 않는다', async t => {
  const s = setup(t, { give: 100 });
  const id = '44444444-4444-4444-8444-444444444444';
  s.store.transaction(() => {
    assert.equal(s.credits.hold(ALICE, { id: 'review:' + id, what: 'review', n: 50, until: AT + MIN }).ok, true);
    s.store.put(KIND, ALICE, { used: 3, shut: [{ id, spent: 10, charged: true, counted: true, done: true, paid: 50, hold: 'review:' + id, closedAt: AT, usedCredits: 50 }] });
  });
  s.clock.t += 2 * MIN;
  const stale = s.credits.overdue(20, 'review');
  assert.deepEqual(s.handler.settleDue(), { settled: 1, failed: 0 });
  assert.deepEqual([s.left(), s.held()], [50, 0]);
  // 끝내기 전에 목록을 읽은 다른 처리자가 같은 잡기를 다시 보아도 장부를 바꾸지 않고 세지 않는다
  assert.deepEqual(s.make({ ...s.credits, overdue: () => stale }).settleDue(), { settled: 0, failed: 0 });
  assert.deepEqual([s.left(), s.held()], [50, 0]);
});

test('맞춰 보기에서 끝내지 못한 잡기는 실패로 세고 10분 동안 건너뛰어 뒤의 잡기를 막지 않는다', async t => {
  const s = setup(t, { give: 100 });
  const lost = ['55555555-5555-4555-8555-555555555555', '66666666-6666-4666-8666-666666666666'];
  s.store.transaction(() => lost.forEach((id, i) => assert.equal(s.credits.hold(ALICE, { id: 'review:' + id, what: 'review', n: 50, until: AT + (i + 1) * MIN }).ok, true)));
  let down = true;
  const broken = { ...s.credits, settle: (user, q) => (down && q.id === 'review:' + lost[0] ? { ok: false, code: 'BUSY' } : s.credits.settle(user, q)) };
  const h = s.make(broken);
  s.clock.t += 3 * MIN;
  assert.deepEqual(h.settleDue(1), { settled: 0, failed: 1 });
  assert.deepEqual(h.settleDue(1), { settled: 1, failed: 0 });
  assert.deepEqual(h.settleDue(1), { settled: 0, failed: 0 });
  assert.deepEqual([s.left(), s.held()], [50, 50]);
  // 10분이 지나면 건너뛰던 같은 처리기가 다시 끝내 본다
  down = false;
  s.clock.t += 10 * MIN;
  assert.deepEqual(h.settleDue(1), { settled: 1, failed: 0 });
  assert.deepEqual([s.left(), s.held()], [100, 0]);
});

test('두 서버가 같은 장부 파일을 나눠 써도 같은 잔액을 두 번 잡거나 같은 잡기를 두 번 끝내지 않는다', async t => {
  const s = setup(t, { give: 50 });
  const store2 = new Store(s.dir);
  try {
    store2.db.exec('PRAGMA busy_timeout=50');
    const credits2 = createSolioCredits({ store: store2, now: () => s.clock.t, mode: 'TEST' });
    // 한 서버가 거래 안에 있는 동안 다른 서버는 쓰기 거래를 열지 못한다. 잔액을 읽고 잡는 사이에 끼어들 수 없다
    s.store.transaction(() => {
      assert.equal(s.credits.view(ALICE).left, 50);
      assert.throws(() => store2.transaction(() => credits2.hold(ALICE, { id: 'scene:other', what: 'scene', n: 50 })), /locked|busy/i);
      assert.equal(s.credits.hold(ALICE, { id: 'review:first', what: 'review', n: 50, until: AT + MIN }).ok, true);
    });
    // 둘째 서버는 첫 서버가 잡은 몫을 보고 같은 잔액을 다시 잡지 못한다
    assert.deepEqual(store2.transaction(() => credits2.hold(ALICE, { id: 'scene:other', what: 'scene', n: 50 })), { ok: false, short: 50 });
    assert.deepEqual([credits2.view(ALICE).left, credits2.view(ALICE).held], [0, 50]);
    // 두 서버의 맞춰 보기가 같은 잡기를 함께 보아도 한 번만 끝낸다(둘째 서버는 첫 서버가 끝내기 전에 목록을 읽었다)
    s.clock.t += 2 * MIN;
    const stale = credits2.overdue(20, 'review');
    assert.equal(stale.length, 1);
    assert.deepEqual(s.handler.settleDue(), { settled: 1, failed: 0 });
    assert.deepEqual(s.make({ ...credits2, overdue: () => stale }, store2).settleDue(), { settled: 0, failed: 0 });
    assert.deepEqual([s.left(), s.held(), credits2.view(ALICE).left], [50, 0, 50]);
  } finally {
    store2.close();
  }
});

test('첫 finish 때 지갑 쓰기가 예외를 던져도 앱의 ok는 표에 남아 맞춰 보기가 그 말을 따른다', async t => {
  const s = setup(t, { give: 100, limits: { promptChars: 100 } });
  s.useFree();
  const a = await paid(s);
  await turn(s, a);
  await turn(s, a, LONG);
  const throwing = s.make({ ...s.credits, settle: () => { throw Error('disk I/O error'); } });
  assert.equal((await s.call({ op: 'finish', ticket: a, ok: false }, throwing)).status, 503);
  assert.deepEqual([s.shut(a).said, s.shut(a).done, s.held()], [false, false, 50]);
  s.clock.t += creditSettleMs;
  assert.deepEqual(s.handler.settleDue(), { settled: 1, failed: 0 });
  assert.deepEqual([s.shut(a).usedCredits, s.left(), s.held()], [0, 100, 0]);
});

test('다른 프로세스가 크레딧 표를 끝내도 그 사이 끊긴 차례가 없으면 깨진 표로 보지 않는다', async t => {
  const s = setup(t, { give: 100 });
  s.useFree();
  const a = await paid(s);
  assert.equal((await turn(s, a)).status, 200);
  const other = s.make();
  assert.deepEqual((await s.call({ op: 'finish', ticket: a, ok: false }, other)).credits, { paid: 50, used: 50 });
  assert.equal(s.shut(a).broke, false);
  // 끝 알림 없이 다른 프로세스의 맞춰 보기가 기한 뒤에 끝내도 같다
  const b = await paid(s);
  assert.equal((await turn(s, b)).status, 200);
  s.clock.t += ticketMs + creditSettleMs;
  assert.deepEqual(other.settleDue(), { settled: 1, failed: 0 });
  assert.deepEqual([s.shut(b).broke, s.shut(b).usedCredits, s.left(), s.held()], [false, 50, 0, 0]);
});

test('지갑이 없는 처리기는 열린 크레딧 표를 finish로도 새 표로도 일찍 닫지 않아, 크레딧 표가 닫힌 시각은 언제나 실제로 닫힌 때다', async t => {
  const s = setup(t, { give: 100 });
  s.useFree();
  const a = await paid(s);
  assert.equal((await turn(s, a)).status, 200);
  s.clock.t += MIN;
  assert.equal((await s.call({ op: 'finish', ticket: a, ok: true }, s.make(null))).status, 503);
  assert.deepEqual([s.row().open.id, s.held()], [a, 50], '지갑 없이는 닫지 않는다');
  // 되돌림을 받아 무료 한 번이 남은 계정이 지갑 없는 처리기에서 무료 표를 열려 해도 열린 크레딧 표를 닫지 않는다
  s.store.transaction(() => s.store.put(KIND, ALICE, { ...s.row(), used: 2 }));
  assert.equal((await s.call({ op: 'start', chars: PLAN.length }, s.make(null))).status, 503);
  assert.deepEqual([s.row().open.id, s.row().used], [a, 2]);
  // 지갑이 있는 처리기에서 무료 표를 열면 그때 닫히고, 닫힌 시각은 실제로 닫힌 때다. 지갑 없는 처리기가 받은 앱의 첫 말(ok:true)이 남아 있다
  s.clock.t += MIN;
  assert.equal((await start(s)).status, 200);
  assert.deepEqual([s.shut(a).closedAt, s.shut(a).said], [AT + 2 * MIN, true]);
  s.clock.t = AT + 2 * MIN + creditSettleMs - 1;
  assert.deepEqual(s.handler.settleDue(), { settled: 0, failed: 0 });
  s.clock.t += 1;
  assert.deepEqual(s.handler.settleDue(), { settled: 1, failed: 0 });
  assert.deepEqual([s.shut(a).usedCredits, s.left(), s.held()], [50, 50, 0]);
});

test('잡기의 기한이 일찍 와도 맞춰 보기는 닫힌 뒤 30분이 되기 전에는 끝내지 않고, 꼭 30분에 온 finish는 맞춰 보기와 같은 규칙으로 끝낸다', async t => {
  const s = setup(t, { give: 200, limits: { promptChars: 100 } });
  s.useFree();
  const a = await paid(s);
  await turn(s, a);
  await turn(s, a, LONG);
  s.store.transaction(() => assert.equal(s.credits.soon(ALICE, { id: 'review:' + a, until: s.clock.t + MIN }).ok, true));
  s.clock.t += 2 * MIN;
  const b = await paid(s);
  assert.deepEqual(s.handler.settleDue(), { settled: 0, failed: 0 });
  s.clock.t += MIN;
  assert.deepEqual((await finish(s, a, false)).credits, { paid: 50, used: 0 });
  // 닫힌 뒤 꼭 30분: 앱의 말을 받지 않는다. 몫이 모자란 차례만 있는 표는 쓴 것으로 끝난다
  await turn(s, b);
  await turn(s, b, LONG);
  const closing = s.clock.t;
  await paid(s);
  s.clock.t = closing + creditSettleMs;
  const f = await finish(s, b, false);
  assert.deepEqual([f.credits, s.shut(b).said], [{ paid: 50, used: 50 }, undefined]);
});

test('지갑이 없는 처리기가 받은 열린 크레딧 표의 첫 finish는 열린 표에 남아, 앱이 다시 부르지 않아도 표가 기한에 닫힌 뒤 그 말대로 끝난다', async t => {
  const s = setup(t, { give: 100, limits: { promptChars: 100 } });
  s.useFree();
  const a = await paid(s);
  await turn(s, a);
  await turn(s, a, LONG);
  assert.equal((await s.call({ op: 'finish', ticket: a, ok: false }, s.make(null))).status, 503);
  assert.deepEqual([s.row().open.id, s.row().open.said, s.held()], [a, false, 50], '표는 열린 채 앱의 말만 남는다');
  // 앱이 다시 부르지 않는다. 표가 기한(40분)에 닫히고 30분 뒤 맞춰 보기가 앱의 말대로 끝낸다(몫이 모자란 차례가 있어 돌려준다)
  s.clock.t = AT + ticketMs + creditSettleMs;
  assert.deepEqual(s.handler.settleDue(), { settled: 1, failed: 0 });
  assert.deepEqual([s.shut(a).said, s.shut(a).usedCredits, s.left(), s.held()], [false, 0, 100, 0]);
});

test('닫으며 잡기의 기한을 앞당기는 지갑 쓰기가 예외를 던져도 표 닫기와 앱의 첫 finish는 남고, 그 계정의 다음 거래가 기한을 다시 앞당긴다', async t => {
  const s = setup(t, { give: 200, limits: { promptChars: 100 } });
  s.useFree();
  const a = await paid(s);
  await turn(s, a);
  await turn(s, a, LONG);
  const broken = s.make({ ...s.credits, soon: () => { throw Error('disk I/O error'); }, settle: () => { throw Error('disk I/O error'); } });
  assert.equal((await s.call({ op: 'finish', ticket: a, ok: false }, broken)).status, 503);
  assert.deepEqual([s.row().open, s.shut(a).said, s.shut(a).closedAt, s.held()], [null, false, AT, 50]);
  // 잡기의 기한은 처음 그대로(표가 가장 늦게 닫히는 때 + 30분)라 닫힌 뒤 30분에는 아직 맞춰 보기에 보이지 않는다
  s.clock.t = AT + creditSettleMs;
  assert.deepEqual(s.handler.settleDue(), { settled: 0, failed: 0 });
  // 이 계정의 다음 거래(새 표 열기)가 기한을 앞당겨, 맞춰 보기가 앱의 말대로 끝낸다(몫이 모자란 차례가 있어 돌려준다)
  const b = await paid(s);
  assert.deepEqual(s.handler.settleDue(), { settled: 1, failed: 0 });
  assert.deepEqual([s.shut(a).usedCredits, s.row().open.id, s.left(), s.held()], [0, b, 150, 50]);
});

test('맞춰 보기는 닫힌 뒤 30분을 기다리는 잡기를 그때까지 건너뛰어, 기다리는 잡기가 뒤의 잡기를 막지 않는다', async t => {
  const s = setup(t, { give: 100 });
  s.useFree();
  const a = await paid(s);
  await turn(s, a);
  s.store.transaction(() => assert.equal(s.credits.soon(ALICE, { id: 'review:' + a, until: AT + MIN }).ok, true));
  s.clock.t += MIN;
  await paid(s);
  // 다른 계정의, 표가 남지 않은 잡기
  const BOB = '22222222-2222-4222-8222-222222222222', lost = 'review:dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  s.store.transaction(() => {
    assert.equal(s.credits.give(BOB, { id: 'pack-bob', kind: 'bought', n: 50, until: AT + 365 * DAY, pay: 'pay-bob' }).ok, true);
    assert.equal(s.credits.hold(BOB, { id: lost, what: 'review', n: 50, until: AT + 2 * MIN }).ok, true);
  });
  s.clock.t += 2 * MIN;
  assert.deepEqual(s.handler.settleDue(1), { settled: 0, failed: 0 }, 'a는 닫힌 뒤 30분까지 기다린다');
  assert.deepEqual(s.handler.settleDue(1), { settled: 1, failed: 0 }, '기다리는 a를 건너뛰고 다른 계정의 잡기를 돌려준다');
  assert.equal(s.credits.view(BOB).left, 50);
});

test('크레딧 표시를 잃은 행의 잡기는 표가 열려 있는 동안 건드리지 않고 기한에 돌려주며, 다른 표와 무료 횟수는 바꾸지 않는다', async t => {
  const s = setup(t, { give: 200 });
  s.useFree();
  // 행에서 표의 크레딧 표시(paid, hold)만 지운다. 판매를 연 뒤 크레딧을 모르는 판으로 되돌렸을 때 생길 수 있는 행이다
  const strip = id => s.store.transaction(() => {
    const row = s.row();
    for (const x of [row.open, ...row.shut]) if (x?.id === id) { delete x.paid; delete x.hold; }
    s.store.put(KIND, ALICE, row);
  });
  // a는 앱이 ok:true로 끝내 50개를 썼다
  const a = await paid(s);
  await turn(s, a);
  assert.deepEqual((await finish(s, a, true)).credits, { paid: 50, used: 50 });
  // b는 답이 나간 채 기한에 닫힌 뒤 표시를 잃었다
  const b = await paid(s);
  await turn(s, b);
  s.clock.t += ticketMs;
  const c = await paid(s);
  assert.equal(s.shut(b).paid, 50);
  strip(b);
  // c는 열린 채 표시를 잃었고, 그 잡기의 기한이 표보다 먼저 왔다
  strip(c);
  s.store.transaction(() => assert.equal(s.credits.soon(ALICE, { id: 'review:' + c, until: s.clock.t + MIN }).ok, true));
  s.clock.t += 2 * MIN;
  assert.deepEqual(s.handler.settleDue(), { settled: 0, failed: 0 });
  assert.deepEqual([s.left(), s.held()], [50, 100]);
  // b는 잡기 기한(닫힌 뒤 30분)에 돌려준다. 열린 c와 끝난 a, 무료 횟수는 그대로다
  s.clock.t += creditSettleMs;
  assert.deepEqual(s.handler.settleDue(), { settled: 1, failed: 0 });
  assert.deepEqual([s.left(), s.held(), s.row().open.id, s.row().used, s.row().refunds, s.shut(a).usedCredits], [100, 50, c, 3, 0, 50]);
  // c는 표가 기한에 닫힌 뒤 돌려준다
  s.clock.t += ticketMs;
  assert.deepEqual(s.handler.settleDue(), { settled: 1, failed: 0 });
  assert.deepEqual([s.left(), s.held(), s.row().used, s.row().refunds], [150, 0, 3, 0]);
  for (const id of [b, c]) {
    const done = s.store.transaction(() => s.credits.settle(ALICE, { id: 'review:' + id, used: 50 }));
    assert.deepEqual([done.ok, done.again, done.used], [true, true, 0], id);
  }
});

test('지갑 있는 처리기, 지갑 없는 처리기, 지갑 쓰기가 던지는 처리기를 고정한 씨앗으로 섞어도 잡힌 크레딧이 남지 않고 표마다 설계 9장의 규칙대로 끝난다', async () => {
  // 12-17 크레딧 심사 설계 검토의 확인 대본(probe-mix)을 옮겼다. 맞춰 보기를 넉넉히 돌린 끝에 표마다 「답이 나갔고, 앱의 첫 말이
  // ok:false이면서 몫이 모자란 표가 아니면 50, 아니면 0」으로 끝났는지 지갑의 끝내기 기록으로 본다
  for (let seed = 1; seed <= 15; seed++) {
    let x = seed;
    const r = () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const pick = list => list[Math.floor(r() * list.length)];
    const cleanup = [], s = setup({ after: fn => cleanup.push(fn) }, { give: 100000, limits: { promptChars: 100, startsPerDay: 100000 } });
    s.useFree();
    const none = s.make(null), broken = s.make({ ...s.credits, soon: () => { throw Error('io'); }, settle: () => { throw Error('io'); } });
    const model = new Map(), log = [];
    let open = null;
    try {
      for (let i = 0; i < 70; i++) {
        const op = pick(['start', 'turn', 'turn', 'long', 'finish', 'finish', 'tick', 'wait', 'wait', 'due']);
        if (open && s.clock.t >= model.get(open).exp) {
          model.get(open).closed = model.get(open).exp;
          open = null;
        }
        const roll = r(), use = roll < 0.7 ? s.handler : roll < 0.85 ? none : broken;
        const name = use === s.handler ? '지갑' : use === none ? '없음' : '던짐';
        if (op === 'wait') {
          s.clock.t += pick([1, 5, 12, 29, 30, 31, 41]) * MIN - pick([0, 0, 1]);
          log.push('wait ' + (s.clock.t - AT) / MIN);
          continue;
        }
        if (op === 'due' || op === 'tick') {
          log.push('due ' + JSON.stringify(s.handler.settleDue()));
          continue;
        }
        if (op === 'start') {
          const out = await s.call({ op: 'start', chars: PLAN.length, pay: 'credits' }, use);
          log.push('start(' + name + ') ' + out.status + ' ' + (out.error?.code ?? out.ticket?.slice(0, 4)));
          if (out.status === 200) {
            if (open) model.get(open).closed = s.clock.t;
            open = out.ticket;
            model.set(open, { exp: s.clock.t + ticketMs, charged: false, short: false, closed: null, said: undefined, settled: false });
          }
          continue;
        }
        const ids = [...model.keys()];
        if (!ids.length) continue;
        const id = op === 'finish' ? pick(ids.slice(-3)) : open ?? ids.at(-1), m = model.get(id);
        if (op === 'turn' || op === 'long') {
          const out = await s.call({ op: 'turn', ticket: id, prompt: op === 'long' ? LONG : PLAN, schema: SCHEMA }, use);
          log.push(op + '(' + name + ') ' + id.slice(0, 4) + ' ' + out.status + ' ' + (out.error?.code ?? ''));
          if (id === open && out.status === 200) m.charged = true;
          if (id === open && op === 'long' && out.status === 413) m.short = true;
          continue;
        }
        const ok = r() < 0.5, out = await s.call({ op: 'finish', ticket: id, ok }, use);
        log.push('finish(' + name + ') ' + id.slice(0, 4) + ' ok:' + ok + ' → ' + out.status + ' ' + (out.error?.code ?? JSON.stringify(out.credits)));
        if (out.error?.code === 'TICKET_GONE') continue;
        // 지갑 없는 처리기는 크레딧 표를 닫지 않고 첫 말만 남긴다
        if (id === open && use !== none) {
          m.closed = s.clock.t;
          open = null;
        }
        if (m.said === undefined && (m.closed === null || s.clock.t - m.closed < creditSettleMs) && !m.settled) m.said = ok;
        if (out.status === 200) m.settled = true;
      }
      for (let i = 0; i < 12; i++) {
        s.clock.t += 11 * MIN;
        s.handler.settleDue(50);
      }
      const wrong = [];
      for (const [id, m] of model) {
        const done = s.store.transaction(() => s.credits.settle(ALICE, { id: 'review:' + id, used: 0 }));
        const want = m.charged && !(m.said === false && m.short) ? 50 : 0;
        if (!done.ok || !done.again || done.used !== want) wrong.push(id.slice(0, 4) + ' 바람 ' + want + ' 실제 ' + (done.ok ? done.used : 'none') + ' ' + JSON.stringify(m));
      }
      assert.deepEqual([s.held(), s.row().shut.filter(t => t.paid && !t.done).length, wrong], [0, 0, []], '씨앗 ' + seed + '\n' + log.join('\n'));
    } finally {
      for (const fn of cleanup) fn();
    }
  }
});
