import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createSolioBizplanReview, apiSchema, SOLIO_BIZPLAN_REVIEW_PATH, SOLIO_BIZPLAN_MODEL } from './solio-bizplan-review.mjs';
import { createNativeBearerIdentity } from './entry-destinations.mjs';

const ALICE = '11111111-1111-4111-8111-111111111111', BOB = '22222222-2222-4222-8222-222222222222';
const PLAN = '우리 그래놀라는 2025년 매출 10억 원을 달성했습니다. 비밀 문장 가나다라.';
const KEY = { SOLIO_BIZPLAN_ANTHROPIC_API_KEY: 'sk-ant-test-' + 'x'.repeat(30) };
const SCHEMA = { type: 'object', additionalProperties: false, required: ['notes'], properties: { notes: { type: 'array', maxItems: 12, items: { type: 'object', additionalProperties: false, required: ['para', 'why'],
  properties: { para: { type: 'integer', minimum: 1, maximum: 400 }, why: { type: 'string', maxLength: 200 } } } } } };

// 실제 저장소처럼 거래 안에서 던지면 되돌린다. breakIn = n이면 지금부터 n번째 거래가 COMMIT에서 실패한다(SQLITE_BUSY 흉내)
function memoryStore() {
  const rows = new Map();
  const store = { rows, breakIn: 0, get: (k, id) => (rows.has(k + '/' + id) ? structuredClone(rows.get(k + '/' + id)) : null), put: (k, id, v) => { rows.set(k + '/' + id, structuredClone(v)); return v; },
    transaction: fn => {
      const fail = store.breakIn > 0 && --store.breakIn === 0;
      const saved = new Map([...rows].map(([k, v]) => [k, structuredClone(v)]));
      const undo = () => { rows.clear(); for (const [k, v] of saved) rows.set(k, v); };
      let result;
      try { result = fn(); } catch (error) { undo(); throw error; }
      if (fail) { undo(); throw new Error('SQLITE_BUSY'); }
      return result;
    } };
  return store;
}
const ANSWER = { notes: [{ para: 1, why: '근거가 없습니다' }] };
function anthropic(options = {}) {
  const fail = options.fail === true, answer = options.answer || ANSWER;
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    if (fail) return { ok: false, status: 500, json: async () => ({ error: { type: 'api_error' } }) };
    return { ok: true, status: 200, json: async () => ({ model: SOLIO_BIZPLAN_MODEL, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(answer) }] }) };
  };
  return { calls, fetchImpl };
}
function setup({ env = KEY, fail = false, user = ALICE, identity = null, store = memoryStore(), clock = { t: Date.parse('2026-12-02T03:00:00Z') }, fetchImpl = null, body = null, limits = undefined } = {}) {
  const api = anthropic({ fail });
  let reads = 0;
  const who = { user };
  const handler = createSolioBizplanReview({ store, env, fetchImpl: fetchImpl || api.fetchImpl, now: () => clock.t,
    identity: identity || (async req => { if (!/^Bearer \S+$/.test(req.headers.authorization || '')) { const e = new Error('AUTH'); throw e; } return who.user; }),
    body: async req => { reads++; return body ? body(req) : req.payload; }, send: (res, status, value) => { res.status = status; res.value = value; res.writableEnded = true; },
    clientAddress: () => '127.0.0.1', limits });
  const call = async (payload, { auth = true, res: watch = null } = {}) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer t' } : {}) }, payload, socket: { remoteAddress: '127.0.0.1' } };
    const res = Object.assign(new EventEmitter(), { headersSent: false, writableEnded: false });
    if (watch) watch(res);
    const handled = await handler(req, res, new URL('https://workspace.synk.im' + SOLIO_BIZPLAN_REVIEW_PATH));
    assert.equal(handled, true);
    return { status: res.status, ...res.value };
  };
  return { call, api, store, who, clock, reads: () => reads };
}
const review = async (s, { ok = true } = {}) => {
  const start = await s.call({ op: 'start', chars: PLAN.length });
  assert.equal(start.status, 200);
  const turn = await s.call({ op: 'turn', ticket: start.ticket, prompt: PLAN, schema: SCHEMA });
  return { start, turn, finish: await s.call({ op: 'finish', ticket: start.ticket, ok }) };
};

test('로그인하지 않은 부르기는 본문을 읽지 않고 401로 끝난다(실제 Bearer 확인)', async () => {
  const identity = createNativeBearerIdentity({ customerConfig: null });
  const s = setup({ identity });
  const r = await s.call({ op: 'status' }, { auth: false });
  assert.equal(r.status, 401);
  assert.deepEqual(r.error, { code: 'AUTH_REQUIRED', retryable: false });
  assert.equal(s.reads(), 0);
});

test('다른 길은 다루지 않는다', async () => {
  const s = setup();
  const handler = createSolioBizplanReview({ store: memoryStore(), identity: async () => ALICE, body: async () => ({}), send: () => {} });
  assert.equal(await handler({ method: 'POST', headers: {} }, new EventEmitter(), new URL('https://workspace.synk.im/api/native/other')), false);
  assert.equal((await s.call({ op: 'nope' })).status, 400);
});

test('처음에는 무료 심사 3번이 남았고 계획서는 5만 자까지다', async () => {
  const s = setup();
  const r = await s.call({ op: 'status' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.free, { limit: 3, used: 0, left: 3 });
  assert.equal(r.maxChars, 50000);
  assert.equal(r.ready, true);
});

test('5만 자를 넘는 계획서는 표를 열지 않고 횟수도 쓰지 않는다', async () => {
  const s = setup();
  const r = await s.call({ op: 'start', chars: 50001 });
  assert.equal(r.status, 413);
  assert.equal(r.error.code, 'PLAN_TOO_LONG');
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 0, left: 3 });
});

test('심사 한 번: Opus 5.5로 묻고 답을 돌려주며, 마치면 한 번으로 센다. 계획서 글은 남지 않는다', async () => {
  const s = setup();
  const { start, turn, finish } = await review(s);
  assert.deepEqual(start.free, { limit: 3, used: 0, left: 3 });
  assert.equal(turn.status, 200);
  assert.deepEqual(turn.value, { notes: [{ para: 1, why: '근거가 없습니다' }] });
  assert.equal(finish.counted, true);
  assert.deepEqual(finish.free, { limit: 3, used: 1, left: 2 });
  const sent = s.api.calls[0];
  assert.equal(sent.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(sent.body.model, 'claude-opus-5-5');
  assert.equal(sent.init.headers['x-api-key'], KEY.SOLIO_BIZPLAN_ANTHROPIC_API_KEY);
  assert.equal(sent.body.messages[0].content, PLAN);
  // Structured outputs가 받지 않는 제약은 빼고 보낸다
  const item = sent.body.output_config.format.schema.properties.notes;
  assert.equal(item.maxItems, undefined);
  assert.equal(item.items.properties.para.minimum, undefined);
  assert.equal(item.items.properties.why.maxLength, undefined);
  assert.equal(sent.body.output_config.effort, 'low');
  // 서버에 남는 것은 횟수와 시각뿐이다
  const kept = JSON.stringify([...s.store.rows.values()]);
  assert.doesNotMatch(kept, /그래놀라|가나다라|근거가 없습니다/);
  assert.deepEqual(Object.keys(s.store.rows.get('solioBizplanUsage/' + ALICE)).sort(), ['appFaults', 'at', 'kept', 'open', 'refunds', 'shut', 'starts', 'used']);
});

test('답을 하나도 받지 못한 심사는 세지 않는다', async () => {
  const s = setup({ fail: true });
  const { turn, finish } = await review(s, { ok: true });
  assert.equal(turn.status, 502);
  assert.deepEqual(turn.error, { code: 'PROVIDER', retryable: true });
  assert.equal(finish.counted, false);
  assert.deepEqual(finish.free, { limit: 3, used: 0, left: 3 });
});

test('세 번을 다 쓰면 정해진 실패 모양으로 답한다', async () => {
  const s = setup();
  for (let i = 0; i < 3; i++) assert.equal((await review(s)).finish.counted, true);
  const r = await s.call({ op: 'start', chars: 100 });
  assert.equal(r.status, 403);
  assert.deepEqual(r.error, { code: 'FREE_USED_UP', retryable: false });
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 3, left: 0 });
});

test('세지 않는 표를 되풀이해 열면 하루 여덟 번에서 막는다', async () => {
  const s = setup();
  for (let i = 0; i < 8; i++) { const r = await s.call({ op: 'start', chars: 10 }); assert.equal(r.status, 200); await s.call({ op: 'finish', ticket: r.ticket, ok: false }); }
  const r = await s.call({ op: 'start', chars: 10 });
  assert.equal(r.status, 429);
  assert.equal(r.error.code, 'DAILY_LIMIT');
  s.clock.t += 86400000 + 1000;
  assert.equal((await s.call({ op: 'start', chars: 10 })).status, 200);
});

test('표는 연 계정만 쓰고, 새 표가 앞 표를 닫으며, 차례 수를 넘지 못한다', async () => {
  const s = setup();
  const a = await s.call({ op: 'start', chars: 10 });
  s.who.user = BOB;
  assert.equal((await s.call({ op: 'turn', ticket: a.ticket, prompt: 'x', schema: SCHEMA })).error.code, 'TICKET_GONE');
  s.who.user = ALICE;
  const b = await s.call({ op: 'start', chars: 10 });
  const closedA = await s.call({ op: 'finish', ticket: a.ticket, ok: true });
  assert.equal(closedA.status, 200);
  assert.equal(closedA.counted, false);
  assert.equal((await s.call({ op: 'turn', ticket: a.ticket, prompt: 'x', schema: SCHEMA })).error.code, 'TICKET_GONE');
  for (let i = 0; i < 16; i++) assert.equal((await s.call({ op: 'turn', ticket: b.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  assert.equal((await s.call({ op: 'turn', ticket: b.ticket, prompt: 'x', schema: SCHEMA })).error.code, 'TICKET_USED_UP');
  assert.equal((await s.call({ op: 'turn', ticket: b.ticket, prompt: 'y'.repeat(150001), schema: SCHEMA })).error.code, 'TURN_TOO_LONG');
});

test('키가 없으면 표를 열지 않는다', async () => {
  const s = setup({ env: {} });
  assert.equal((await s.call({ op: 'status' })).ready, false);
  const r = await s.call({ op: 'start', chars: 10 });
  assert.equal(r.status, 503);
  assert.equal(r.error.code, 'NOT_CONFIGURED');
});

test('꼴 고르기: 모든 object를 닫고 $ref는 받지 않는다', () => {
  const out = apiSchema({ type: 'object', properties: { a: { type: 'object', properties: { b: { type: 'string', maxLength: 3 } } }, c: { type: 'array', minItems: 1, maxItems: 4, items: { type: 'integer' } } } });
  assert.equal(out.additionalProperties, false);
  assert.equal(out.properties.a.additionalProperties, false);
  assert.equal(out.properties.c.minItems, 1);
  assert.equal(out.properties.c.maxItems, undefined);
  assert.throws(() => apiSchema({ type: 'object', properties: { a: { $ref: '#/x' } } }));
  assert.throws(() => apiSchema({ type: 'array' }));
});

test('꼴 고르기: 칸 이름이 꼴 낱말과 같아도 칸을 지우지 않는다', () => {
  const out = apiSchema({ type: 'object', required: ['pattern', 'maxLength'], properties: { pattern: { type: 'string', pattern: '^a' }, maxLength: { type: 'integer', minimum: 1 } } });
  assert.deepEqual(Object.keys(out.properties).sort(), ['maxLength', 'pattern']);
  assert.deepEqual(out.properties.pattern, { type: 'string' });
  assert.deepEqual(out.properties.maxLength, { type: 'integer' });
  assert.deepEqual(out.required, ['pattern', 'maxLength']);
  assert.throws(() => apiSchema({ type: 'object', properties: { a: 'string' } }));
});

// 차례마다 공급자 답을 정한다: 'ok', 숫자(그 HTTP 상태, 형 없는 빈 본문), { status, type, message }(Anthropic 오류 본문, type이 없으면 HTML 본문),
// 'max'(길이 끊김), 'badjson'(200 봉투가 깨짐), 'net'(닿지 못함), 'hang'(멈춤 신호가 올 때까지 기다림),
// { after: Promise }(멈춤 신호를 듣지 않고 그때 'ok' — 기다리는 사이 표가 닫힌 경우)
function scripted(plan) {
  const calls = [];
  const okBody = () => ({ ok: true, status: 200, json: async () => ({ model: SOLIO_BIZPLAN_MODEL, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(ANSWER) }] }) });
  const fetchImpl = (url, init) => {
    const step = plan.length ? plan.shift() : 'ok';
    calls.push(step);
    if (step === 'ok') return Promise.resolve(okBody());
    if (typeof step === 'number') return Promise.resolve({ ok: false, status: step, json: async () => ({}) });
    if (step === 'max') return Promise.resolve({ ok: true, status: 200, json: async () => ({ stop_reason: 'max_tokens', content: [] }) });
    if (step === 'badjson') return Promise.resolve({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected end of JSON input'); } });
    if (step === 'net') return Promise.reject(new TypeError('fetch failed'));
    if (step.status) return Promise.resolve({ ok: false, status: step.status,
      text: async () => (step.type ? JSON.stringify({ type: 'error', error: { type: step.type, message: step.message || 'x' } }) : '<html>bad gateway</html>') });
    if (step.after) return step.after.then(okBody);
    return new Promise((resolve, reject) => {
      if (init.signal.aborted) return reject(init.signal.reason);
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
    });
  };
  return { calls, fetchImpl };
}
const usage = s => s.store.rows.get('solioBizplanUsage/' + ALICE);

// 키 돌림(12-04): 키 여럿을 두고, 공급자가 어느 키로 불렸는지 적는다
const KEYS = { SOLIO_BIZPLAN_ANTHROPIC_API_KEY: 'sk-ant-one-' + 'a'.repeat(30), SOLIO_BIZPLAN_ANTHROPIC_API_KEY_2: 'sk-ant-two-' + 'b'.repeat(30),
  SOLIO_BIZPLAN_ANTHROPIC_API_KEY_3: 'sk-ant-three-' + 'c'.repeat(30) };
const [K1, K2, K3] = Object.values(KEYS);
const CREDIT = { status: 400, type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.' };
function keyed(plan, onCall = null) {
  const sc = scripted(plan), used = [];
  return { used, fetchImpl: (url, init) => { used.push(init.headers['x-api-key']); if (onCall) onCall(used.length); return sc.fetchImpl(url, init); } };
}
const turnOf = (s, ticket) => s.call({ op: 'turn', ticket, prompt: PLAN, schema: SCHEMA });

test('키 돌림: 크레딧이 떨어진 키는 쉬고 같은 차례를 다음 키로 보내며, 다음 차례부터는 처음부터 다음 키로 간다', async () => {
  const k = keyed([CREDIT, 'ok', 'ok']);
  const s = setup({ env: KEYS, fetchImpl: k.fetchImpl });
  const start = await s.call({ op: 'start', chars: PLAN.length });
  const first = await turnOf(s, start.ticket);
  assert.equal(first.status, 200);
  assert.deepEqual(first.value, ANSWER);
  assert.deepEqual(k.used, [K1, K2]);
  assert.equal((await turnOf(s, start.ticket)).status, 200);
  assert.deepEqual(k.used, [K1, K2, K2]);
  const done = await s.call({ op: 'finish', ticket: start.ticket, ok: true });
  assert.equal(done.counted, true);
  // 키 탓 거절 하나는 서버 쪽 실패로 남지 않는다(같은 차례가 다음 키로 답을 받았다)
  assert.equal(usage(s).appFaults, 0);
});

test('키 돌림: 키 · 권한 · 결제 · 크레딧 · 막힌 조직 거절만 다음 키로 넘기고, 429 · 5xx · 닿지 못함 · 앱 탓 오류는 넘기지 않는다', async () => {
  const swap = [{ status: 401, type: 'authentication_error' }, { status: 403, type: 'permission_error' }, { status: 402, type: 'billing_error' }, 401, 403, CREDIT,
    { status: 400, type: 'invalid_request_error', message: 'This organization has been disabled.' }];
  for (const step of swap) {
    const k = keyed([step, 'ok']);
    const s = setup({ env: KEYS, fetchImpl: k.fetchImpl });
    const start = await s.call({ op: 'start', chars: PLAN.length });
    assert.equal((await turnOf(s, start.ticket)).status, 200, JSON.stringify(step));
    assert.deepEqual(k.used, [K1, K2], JSON.stringify(step));
  }
  const stay = [{ status: 429, type: 'rate_limit_error' }, { status: 529, type: 'overloaded_error' }, { status: 500, type: 'api_error' }, 502, 'net', 'badjson',
    { status: 400, type: 'invalid_request_error', message: 'output_config.format.schema: property "Your credit balance is too low" is invalid' }, { status: 413, type: 'request_too_large' }];
  for (const step of stay) {
    const k = keyed([step, 'ok']);
    const s = setup({ env: KEYS, fetchImpl: k.fetchImpl });
    const start = await s.call({ op: 'start', chars: PLAN.length });
    assert.equal((await turnOf(s, start.ticket)).status, 502, JSON.stringify(step));
    assert.deepEqual(k.used, [K1], JSON.stringify(step));
    // 그 키는 쉬지 않는다: 다음 차례도 첫 키로 간다
    assert.equal((await turnOf(s, start.ticket)).status, 200, JSON.stringify(step));
    assert.deepEqual(k.used, [K1, K1], JSON.stringify(step));
  }
});

test('키 돌림: 모든 키가 거절하면 서버 쪽 실패로 되돌리고, 쉬는 동안은 표를 열지 않으며, 6시간 뒤 다시 써 본다', async () => {
  const k = keyed([CREDIT, { status: 401, type: 'authentication_error' }, CREDIT, 'ok']);
  const s = setup({ env: KEYS, fetchImpl: k.fetchImpl });
  const start = await s.call({ op: 'start', chars: PLAN.length });
  const turn = await turnOf(s, start.ticket);
  assert.equal(turn.status, 502);
  assert.deepEqual(turn.error, { code: 'PROVIDER', retryable: true });
  assert.deepEqual(k.used, [K1, K2, K3]);
  const done = await s.call({ op: 'finish', ticket: start.ticket, ok: false });
  assert.equal(done.counted, false);
  assert.equal(usage(s).appFaults, 0);
  // 모든 키가 쉬는 동안: 준비 안 됨, 표를 열지 않음(하루 표 수도 쓰지 않음)
  assert.equal((await s.call({ op: 'status' })).ready, false);
  const starts = usage(s).starts.length;
  const blocked = await s.call({ op: 'start', chars: PLAN.length });
  assert.equal(blocked.status, 503);
  assert.deepEqual(blocked.error, { code: 'TEMPORARY_UNAVAILABLE', retryable: true });
  assert.equal(usage(s).starts.length, starts);
  // 6시간이 지나면 처음 키부터 다시 써 본다
  s.clock.t += 6 * 3600000 + 1;
  assert.equal((await s.call({ op: 'status' })).ready, true);
  const again = await s.call({ op: 'start', chars: PLAN.length });
  assert.equal((await turnOf(s, again.ticket)).status, 200);
  assert.deepEqual(k.used, [K1, K2, K3, K1]);
});

test('키 돌림: 차례는 솔리오 키 · _2 ~ _12 · PATH 키 순이고, 같은 값은 한 번만 쓰며, 앱이 끊은 뒤에는 다음 키로 부르지 않는다', async () => {
  const P = 'sk-ant-path-' + 'p'.repeat(30), X = 'sk-ant-x-' + 'x'.repeat(30), Y = 'sk-ant-y-' + 'y'.repeat(30);
  const k = keyed([CREDIT, CREDIT, CREDIT, 'ok']);
  const s = setup({ env: { PATH_CASES_ANTHROPIC_API_KEY: P, SOLIO_BIZPLAN_ANTHROPIC_API_KEY_12: Y, SOLIO_BIZPLAN_ANTHROPIC_API_KEY_7: X,
    SOLIO_BIZPLAN_ANTHROPIC_API_KEY_2: X, SOLIO_BIZPLAN_ANTHROPIC_API_KEY_5: 'short' }, fetchImpl: k.fetchImpl });
  // 번호 키 하나만 있어도 준비된 것이고(PATH 키 없이), 키 꼴이 아닌 값만 있으면 비어 있는 것과 같다
  assert.equal((await setup({ env: { SOLIO_BIZPLAN_ANTHROPIC_API_KEY_12: Y } }).call({ op: 'status' })).ready, true);
  const shortOnly = setup({ env: { SOLIO_BIZPLAN_ANTHROPIC_API_KEY_5: 'short' } });
  assert.equal((await shortOnly.call({ op: 'status' })).ready, false);
  assert.equal((await shortOnly.call({ op: 'start', chars: PLAN.length })).error.code, 'NOT_CONFIGURED');
  const start = await s.call({ op: 'start', chars: PLAN.length });
  assert.equal((await turnOf(s, start.ticket)).status, 502);
  // _2(X) → _7(X와 같아 건너뜀) → _12(Y, 끝 번호) → PATH
  assert.deepEqual(k.used, [X, Y, P]);
  // 앱이 첫 거절을 받는 사이 끊었으면 같은 차례를 다음 키로 다시 부르지 않는다
  let res = null;
  const c = keyed([CREDIT, 'ok'], () => res.emit('close'));
  const s2 = setup({ env: KEYS, fetchImpl: c.fetchImpl });
  const t2 = await s2.call({ op: 'start', chars: PLAN.length });
  const cut = await s2.call({ op: 'turn', ticket: t2.ticket, prompt: PLAN, schema: SCHEMA }, { res: r => { res = r; } });
  assert.equal(cut.status, 502);
  assert.deepEqual(c.used, [K1]);
  // 끊긴 차례가 겪은 것은 키 거절이라 서버 쪽 실패로 남는다(앞 차례가 센 표라면 ok:false 닫기에 되돌려진다)
  assert.equal(usage(s2).open.fails, 1);
  assert.equal(usage(s2).open.failed, true);
  assert.equal((await s2.call({ op: 'finish', ticket: t2.ticket, ok: false })).counted, false);
});

test('키 돌림: 답을 받은 표에서 다음 차례의 마지막 키가 거절되는 사이 앱이 끊어도, ok:false로 닫으면 되돌린다', async () => {
  let res = null, calls = 0;
  const one = { SOLIO_BIZPLAN_ANTHROPIC_API_KEY: K1 };
  const k = keyed(['ok', CREDIT], n => { calls = n; if (n === 2) res.emit('close'); });
  const s = setup({ env: one, fetchImpl: k.fetchImpl });
  const start = await s.call({ op: 'start', chars: PLAN.length });
  assert.equal((await turnOf(s, start.ticket)).status, 200);
  assert.equal(usage(s).used, 1);
  await s.call({ op: 'turn', ticket: start.ticket, prompt: PLAN, schema: SCHEMA }, { res: r => { res = r; } });
  assert.equal(calls, 2);
  const done = await s.call({ op: 'finish', ticket: start.ticket, ok: false });
  assert.equal(done.counted, false);
  assert.equal(usage(s).used, 0);
  assert.equal(usage(s).refunds, 1);
});

test('키 돌림: 429 · 5xx는 billing_error 형이 붙어도 키를 바꾸지 않는다', async () => {
  for (const step of [{ status: 429, type: 'billing_error' }, { status: 503, type: 'billing_error' }, { status: 500, type: 'authentication_error' }]) {
    const k = keyed([step, 'ok']);
    const s = setup({ env: KEYS, fetchImpl: k.fetchImpl });
    const start = await s.call({ op: 'start', chars: PLAN.length });
    const turn = await turnOf(s, start.ticket);
    assert.equal(turn.status, 502, JSON.stringify(step));
    assert.deepEqual(k.used, [K1], JSON.stringify(step));
    if (step.status === 429) assert.equal(turn.error.code, 'PROVIDER_BUSY');
  }
});

test('횟수는 서버가 센다: 앱이 ok:false로 닫아도 답을 받았으면 세고, 닫지 않고 버린 표도 센다', async () => {
  const s = setup();
  const r = await review(s, { ok: false });
  assert.equal(r.turn.status, 200);
  assert.equal(r.finish.counted, true);
  assert.deepEqual(r.finish.free, { limit: 3, used: 1, left: 2 });
  const a = await s.call({ op: 'start', chars: PLAN.length });
  assert.equal((await s.call({ op: 'turn', ticket: a.ticket, prompt: PLAN, schema: SCHEMA })).status, 200);
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 2, left: 1 });
  s.clock.t += 41 * 60000;
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 2, left: 1 });
  // 만료로 닫힌 표도 finish를 받아 그 결과(센 채로)를 돌려준다. 서버 쪽 실패가 없었으니 ok:false여도 되돌리지 않는다
  const late = await s.call({ op: 'finish', ticket: a.ticket, ok: false });
  assert.equal(late.status, 200);
  assert.equal(late.counted, true);
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 2, left: 1 });
  assert.equal((await s.call({ op: 'finish', ticket: '33333333-3333-4333-8333-333333333333', ok: false })).error.code, 'TICKET_GONE');
});

test('공급자 쪽 실패(5xx · 429 · 닿지 못함)를 겪은 표만 ok:false로 되돌리고, 되돌림에 한도는 없다', async () => {
  const api = scripted(['ok', 500, 'ok', 529, 'ok', 429, 'ok', 'net']);
  const s = setup({ fetchImpl: api.fetchImpl });
  for (const code of ['PROVIDER', 'PROVIDER', 'PROVIDER_BUSY', 'PROVIDER']) {
    const start = await s.call({ op: 'start', chars: PLAN.length });
    assert.equal((await s.call({ op: 'turn', ticket: start.ticket, prompt: PLAN, schema: SCHEMA })).status, 200);
    assert.equal((await s.call({ op: 'turn', ticket: start.ticket, prompt: PLAN, schema: SCHEMA })).error.code, code);
    const done = await s.call({ op: 'finish', ticket: start.ticket, ok: false });
    assert.equal(done.counted, false);
    assert.deepEqual(done.free, { limit: 3, used: 0, left: 3 });
  }
  assert.equal(usage(s).refunds, 4);
  // 공급자 실패를 겪었어도 앱이 ok:true로 닫으면(남은 답으로 심사를 끝냄) 센다
  const api2 = scripted(['ok', 500]);
  const s2 = setup({ fetchImpl: api2.fetchImpl });
  const st = await s2.call({ op: 'start', chars: 10 });
  assert.equal((await s2.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  assert.equal((await s2.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA })).status, 502);
  assert.equal((await s2.call({ op: 'finish', ticket: st.ticket, ok: true })).counted, true);
});

test('앱이 일으킬 수 있는 실패(지시문 · 길이 끊김 · 서버 시간 한도 · 멈춤)는 되돌리지 않는다', async () => {
  for (const step of [400, 'max']) {
    const api = scripted(['ok', step]);
    const s = setup({ fetchImpl: api.fetchImpl });
    const st = await s.call({ op: 'start', chars: 10 });
    assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
    assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA })).status, 502);
    assert.equal((await s.call({ op: 'finish', ticket: st.ticket, ok: false })).counted, true, String(step));
  }
  const timed = setup({ fetchImpl: scripted(['ok', 'hang']).fetchImpl, limits: { turnMs: 30 } });
  const t1 = await timed.call({ op: 'start', chars: 10 });
  assert.equal((await timed.call({ op: 'turn', ticket: t1.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  assert.equal((await timed.call({ op: 'turn', ticket: t1.ticket, prompt: 'x', schema: SCHEMA })).error.code, 'PROVIDER');
  assert.equal((await timed.call({ op: 'finish', ticket: t1.ticket, ok: false })).counted, true);
  const stopped = setup({ fetchImpl: scripted(['ok', 'hang']).fetchImpl });
  const t2 = await stopped.call({ op: 'start', chars: 10 });
  assert.equal((await stopped.call({ op: 'turn', ticket: t2.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  const gone = await stopped.call({ op: 'turn', ticket: t2.ticket, prompt: 'x', schema: SCHEMA }, { res: res => setTimeout(() => res.emit('close'), 5) });
  assert.equal(gone.error.code, 'PROVIDER');
  assert.equal((await stopped.call({ op: 'finish', ticket: t2.ticket, ok: false })).counted, true);
});

test('첫 답 전에 멈춘 심사는 세지 않는다', async () => {
  const s = setup({ fetchImpl: scripted(['hang']).fetchImpl });
  const st = await s.call({ op: 'start', chars: 10 });
  const gone = await s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA }, { res: res => setTimeout(() => res.emit('close'), 5) });
  assert.equal(gone.status, 502);
  const done = await s.call({ op: 'finish', ticket: st.ticket, ok: false });
  assert.equal(done.counted, false);
  assert.deepEqual(done.free, { limit: 3, used: 0, left: 3 });
});

test('지시문 크기는 알린 계획서 크기와 상관없이 차례 하나 15만 자 · 표 하나 90만 자까지 받는다', async () => {
  const s = setup();
  const st = await s.call({ op: 'start', chars: 3191 });
  // 양식 안내 3만 자가 붙은 DOCX의 실제 묶음 지시문(검수 GA4)
  assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: '가'.repeat(50898), schema: SCHEMA })).status, 200);
  assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: '가'.repeat(150001), schema: SCHEMA })).error.code, 'TURN_TOO_LONG');
  for (let i = 0; i < 5; i++) assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: '가'.repeat(150000), schema: SCHEMA })).status, 200);
  assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: '가'.repeat(99103), schema: SCHEMA })).error.code, 'TICKET_USED_UP');
  assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: '가'.repeat(99102), schema: SCHEMA })).status, 200);
  // PC 앱 본체가 4만 8,462자 계획서와 큰 회사 장부로 실제 보낸 차례 크기(12-02 잼)
  const real = await s.call({ op: 'start', chars: 48462 });
  for (const n of [30495, 30496, 30571, 30570, 19567, 14997, 57371, 57381]) assert.equal((await s.call({ op: 'turn', ticket: real.ticket, prompt: '가'.repeat(n), schema: SCHEMA })).status, 200);
  const done = await s.call({ op: 'finish', ticket: real.ticket, ok: true });
  assert.equal(done.counted, true);
  assert.deepEqual(done.free, { limit: 3, used: 2, left: 1 });
});

test('예약 쓰기가 실패하면 공급자를 부르지 않고, 정산 쓰기가 실패하면 답을 주지 않으며(서버 쪽 실패), 되돌림 쓰기가 실패하면 같은 표로 다시 닫는다', async () => {
  const store = memoryStore();
  const api = scripted(['ok', 'ok', 500]);
  const s = setup({ store, fetchImpl: api.fetchImpl });
  const st = await s.call({ op: 'start', chars: PLAN.length });
  store.breakIn = 1;
  const early = await s.call({ op: 'turn', ticket: st.ticket, prompt: PLAN, schema: SCHEMA });
  assert.equal(early.status, 503);
  assert.equal(api.calls.length, 0);
  store.breakIn = 2;
  const lost = await s.call({ op: 'turn', ticket: st.ticket, prompt: PLAN, schema: SCHEMA });
  assert.equal(lost.status, 503);
  assert.equal(lost.value, undefined);
  assert.equal(api.calls.length, 1);
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 0, left: 3 });
  assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: PLAN, schema: SCHEMA })).status, 200);
  assert.equal(usage(s).open.fails, 1, '끝을 적지 못한 차례는 서버 쪽 실패로 센다');
  assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: PLAN, schema: SCHEMA })).status, 502);
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 1, left: 2 });
  store.breakIn = 1;
  const failed = await s.call({ op: 'finish', ticket: st.ticket, ok: false });
  assert.equal(failed.status, 503);
  assert.equal(failed.error.retryable, true);
  const again = await s.call({ op: 'finish', ticket: st.ticket, ok: false });
  assert.equal(again.status, 200);
  assert.equal(again.counted, false);
  assert.deepEqual(again.free, { limit: 3, used: 0, left: 3 });
  // 응답을 잃은 앱이 다시 물어도 처음 결과를 돌려주고 두 번 되돌리지 않는다
  const third = await s.call({ op: 'finish', ticket: st.ticket, ok: false });
  assert.equal(third.status, 200);
  assert.equal(third.counted, false);
  assert.equal(usage(s).refunds, 1);
});

test('새 표가 닫은 표의 늦은 답은 돌려주지 않고 세지 않아, 무료 3번을 넘겨 세지 않는다', async () => {
  const store = memoryStore();
  store.put('solioBizplanUsage', ALICE, { used: 2, refunds: 0, at: [], starts: [] });
  let release;
  const s = setup({ store, fetchImpl: scripted([{ after: new Promise(r => { release = r; }) }, 'ok']).fetchImpl });
  const a = await s.call({ op: 'start', chars: PLAN.length });
  const pending = s.call({ op: 'turn', ticket: a.ticket, prompt: PLAN, schema: SCHEMA });
  await new Promise(r => setImmediate(r));
  const b = await s.call({ op: 'start', chars: PLAN.length });
  assert.equal(b.status, 200);
  release();
  const late = await pending;
  assert.equal(late.status, 409);
  assert.equal(late.error.code, 'TICKET_GONE');
  assert.equal(late.value, undefined);
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 2, left: 1 });
  const closedA = await s.call({ op: 'finish', ticket: a.ticket, ok: true });
  assert.equal(closedA.status, 200);
  assert.equal(closedA.counted, false);
  assert.equal((await s.call({ op: 'turn', ticket: b.ticket, prompt: PLAN, schema: SCHEMA })).status, 200);
  const done = await s.call({ op: 'finish', ticket: b.ticket, ok: true });
  assert.equal(done.counted, true);
  assert.deepEqual(done.free, { limit: 3, used: 3, left: 0 });
  assert.equal(usage(s).used, 3);
  assert.equal((await s.call({ op: 'start', chars: 10 })).error.code, 'FREE_USED_UP');
});

test('ok:false로 닫으면 기다리던 차례는 멈추고, 되돌린 횟수를 늦은 답이 다시 쓰지 않는다', async () => {
  const s = setup({ fetchImpl: scripted(['ok', 500, 'hang']).fetchImpl });
  const st = await s.call({ op: 'start', chars: 10 });
  assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA })).status, 502);
  const pending = s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA });
  await new Promise(r => setImmediate(r));
  const done = await s.call({ op: 'finish', ticket: st.ticket, ok: false });
  assert.equal(done.counted, false);
  assert.equal((await pending).error.code, 'TICKET_GONE');
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 0, left: 3 });
  assert.equal(usage(s).refunds, 1);
});

// 한 표를 열고 정한 공급자 답대로 차례를 보낸 뒤 finish(ok)한다
async function ticketRun(steps, { ok = false, store = memoryStore(), clock = undefined } = {}) {
  const s = setup({ store, clock, fetchImpl: scripted([...steps]).fetchImpl });
  const st = await s.call({ op: 'start', chars: 10 });
  const codes = [];
  for (let i = 0; i < steps.length; i++) codes.push((await s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA })).status);
  return { s, st, codes, done: await s.call({ op: 'finish', ticket: st.ticket, ok }) };
}

test('공급자 401 · 403 · 404 · 402 · 크레딧 소진 · 프록시 오류 · 깨진 봉투도 서버 쪽 실패라 되돌린다(검수 -c GA1)', async () => {
  const server = [{ status: 401, type: 'authentication_error' }, { status: 403, type: 'permission_error' }, { status: 404, type: 'not_found_error' },
    { status: 402, type: 'billing_error' }, { status: 429, type: 'rate_limit_error' }, { status: 529, type: 'overloaded_error' },
    { status: 400, type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.' },
    { status: 400, type: 'invalid_request_error', message: 'This organization has been disabled.' }, { status: 502 }, 'badjson', 'net'];
  for (const step of server) {
    const { codes, done } = await ticketRun(['ok', step]);
    assert.deepEqual(codes, [200, 502], JSON.stringify(step));
    assert.equal(done.counted, false, JSON.stringify(step));
    assert.deepEqual(done.free, { limit: 3, used: 0, left: 3 });
  }
});

test('앱이 일으킬 수 있는 공급자 오류(지시문 · 크기)는 되돌리지 않고 그 수를 잰다. 크레딧 문장이 오류 글 앞자리가 아니면 앱 탓이다', async () => {
  const app = [{ status: 400, type: 'invalid_request_error', message: 'output_config.format.schema: property "Your credit balance is too low" is invalid' },
    { status: 413, type: 'request_too_large' }, { status: 400, type: 'invalid_request_error', message: 'prompt is too long' }, 400, 413, 422, { status: 400 }];
  for (const step of app) {
    const { s, codes, done } = await ticketRun(['ok', step]);
    assert.deepEqual(codes, [200, 502], JSON.stringify(step));
    assert.equal(done.counted, true, JSON.stringify(step));
    assert.equal(usage(s).appFaults, 1, JSON.stringify(step));
  }
});

test('되돌림은 마지막으로 끝난 차례나 실패 수로 가른다: 실패 뒤 다시 받은 답이 더 많으면 센다(검수 -c GA2)', async () => {
  // GA2 재현: 200 → 500 → 같은 요청 다시 200 → ok:false. 서버 쪽 실패를 겪고도 센 표로 잰다
  const retried = await ticketRun(['ok', 500, 'ok']);
  assert.equal(retried.done.counted, true);
  assert.equal(usage(retried.s).kept, 1);
  assert.equal(usage(retried.s).refunds, 0);
  // 마지막 차례가 서버 쪽 실패
  assert.equal((await ticketRun(['ok', 'ok', 500])).done.counted, false);
  // 정직한 앱은 실패한 묶음을 다시 보내지 않고 넘어간다: 묶음 절반이 공급자 과부하로 실패한 읽기는 마지막 차례가 답이어도 되돌린다
  assert.equal((await ticketRun(['ok', 529, 529, 529, 'ok', 'ok'])).done.counted, false);
  assert.equal((await ticketRun(['ok', 'ok', 529, 'ok'])).done.counted, true);
  // ok:true로 닫으면 실패를 겪었어도 센다
  assert.equal((await ticketRun(['ok', 529, 529], { ok: true })).done.counted, true);
});

test('서버가 다시 떠도 finish는 같은 결과이고 두 번 되돌리지 않는다(검수 -c GA4)', async () => {
  const store = memoryStore(), clock = { t: Date.parse('2026-12-02T03:00:00Z') };
  const counted = await ticketRun(['ok'], { ok: true, store, clock });
  assert.equal(counted.done.counted, true);
  const refunded = await ticketRun(['ok', 500], { ok: false, store, clock });
  assert.equal(refunded.done.counted, false);
  const after = setup({ store, clock });
  for (const [r, expected] of [[counted, true], [refunded, false]]) {
    const again = await after.call({ op: 'finish', ticket: r.st.ticket, ok: false });
    assert.equal(again.status, 200);
    assert.equal(again.counted, expected);
    assert.deepEqual(again.free, { limit: 3, used: 1, left: 2 });
  }
  assert.equal(usage(after).refunds, 1);
});

test('서버가 다시 뜨면서 끊긴 차례와 표가 열린 사이의 재시작은 서버 쪽 실패다. 재시작 뒤에도 같은 표의 차례 수와 글자 합이 이어진다', async () => {
  const store = memoryStore(), clock = { t: Date.parse('2026-12-02T03:00:00Z') };
  // 차례가 도는 중 서버가 다시 뜸 → 새 프로세스로 보낸 ok:false는 되돌린다
  const before = setup({ store, clock, fetchImpl: scripted(['ok', 'hang']).fetchImpl });
  const st = await before.call({ op: 'start', chars: 10 });
  assert.equal((await before.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  let oldRes;
  const cutTurn = before.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA }, { res: res => { oldRes = res; } });
  await new Promise(r => setImmediate(r));
  const after = setup({ store, clock });
  const done = await after.call({ op: 'finish', ticket: st.ticket, ok: false });
  assert.equal(done.counted, false);
  assert.deepEqual(done.free, { limit: 3, used: 0, left: 3 });
  oldRes.emit('close');
  assert.equal((await cutTurn).error.code, 'TICKET_GONE');
  // 돌던 차례 없이 판 교체(돌던 차례는 정상으로 끝나고 새 요청은 문 앞 503) → 새 판에서 차례를 이어 받고, ok:false면 되돌린다
  const one = setup({ store, clock, limits: { turns: 3 } });
  const t2 = await one.call({ op: 'start', chars: 10 });
  assert.equal((await one.call({ op: 'turn', ticket: t2.ticket, prompt: 'x'.repeat(10), schema: SCHEMA })).status, 200);
  const two = setup({ store, clock, limits: { turns: 3 } });
  assert.equal((await two.call({ op: 'turn', ticket: t2.ticket, prompt: 'x'.repeat(10), schema: SCHEMA })).status, 200);
  assert.equal((await two.call({ op: 'turn', ticket: t2.ticket, prompt: 'x'.repeat(10), schema: SCHEMA })).status, 200);
  assert.equal((await two.call({ op: 'turn', ticket: t2.ticket, prompt: 'x', schema: SCHEMA })).error.code, 'TICKET_USED_UP');
  assert.equal(usage(two).open.chars, 30);
  const closed = await two.call({ op: 'finish', ticket: t2.ticket, ok: false });
  assert.equal(closed.counted, false);
  // 같은 프로세스 안에서 처음부터 끝까지 간 표는 그대로 센다
  const three = await two.call({ op: 'start', chars: 10 });
  assert.equal((await two.call({ op: 'turn', ticket: three.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  assert.equal((await two.call({ op: 'finish', ticket: three.ticket, ok: false })).counted, true);
});

test('표 만료: 만료 뒤에 온 답은 돌려주지도 세지도 않고, 만료 시각에 공급자 부르기를 멈추며, finish는 처음 결과를 돌려준다(검수 -c GA5)', async () => {
  // GA5 재현: 39분에 차례를 시작해 다른 요청 없이 41분에 답이 옴
  let release;
  const s = setup({ fetchImpl: scripted([{ after: new Promise(r => { release = r; }) }]).fetchImpl });
  const st = await s.call({ op: 'start', chars: 10 });
  s.clock.t += 39 * 60000;
  const pending = s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA });
  await new Promise(r => setImmediate(r));
  s.clock.t += 2 * 60000;
  release();
  const late = await pending;
  assert.equal(late.status, 409);
  assert.equal(late.error.code, 'TICKET_GONE');
  assert.equal(late.value, undefined);
  const done = await s.call({ op: 'finish', ticket: st.ticket, ok: true });
  assert.equal(done.status, 200);
  assert.equal(done.counted, false);
  assert.deepEqual(done.free, { limit: 3, used: 0, left: 3 });
  // 실제 시간으로 만료 시각이 되면 기다리던 부르기를 멈춘다. 앞서 받은 답은 센 채로, 만료는 서버 쪽 실패가 아니다
  const short = setup({ fetchImpl: scripted(['ok', 'hang']).fetchImpl, limits: { ticketMs: 60 } });
  const t2 = await short.call({ op: 'start', chars: 10 });
  assert.equal((await short.call({ op: 'turn', ticket: t2.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  const cut = await short.call({ op: 'turn', ticket: t2.ticket, prompt: 'x', schema: SCHEMA });
  assert.equal(cut.error.code, 'TICKET_GONE');
  assert.equal(usage(short).open, null);
  const closed = await short.call({ op: 'finish', ticket: t2.ticket, ok: false });
  assert.equal(closed.status, 200);
  assert.equal(closed.counted, true);
});

test('표가 닫힌 뒤 끊긴 차례는 표 상태를 바꾸지 않는다: 실패 뒤 다시 시도하는 사이 새 표가 열려도 닫는 순간의 실패대로 되돌린다', async () => {
  const s = setup({ fetchImpl: scripted(['ok', 500, 'hang', 'ok']).fetchImpl });
  const a = await s.call({ op: 'start', chars: 10 });
  assert.equal((await s.call({ op: 'turn', ticket: a.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  assert.equal((await s.call({ op: 'turn', ticket: a.ticket, prompt: 'x', schema: SCHEMA })).status, 502);
  const retry = s.call({ op: 'turn', ticket: a.ticket, prompt: 'x', schema: SCHEMA });
  await new Promise(r => setImmediate(r));
  const b = await s.call({ op: 'start', chars: 10 });
  assert.equal((await retry).error.code, 'TICKET_GONE');
  const lateFinish = await s.call({ op: 'finish', ticket: a.ticket, ok: false });
  assert.equal(lateFinish.counted, false);
  assert.equal((await s.call({ op: 'turn', ticket: b.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  assert.deepEqual((await s.call({ op: 'finish', ticket: b.ticket, ok: true })).free, { limit: 3, used: 1, left: 2 });
});

test('함께 돌던 차례가 서버 쪽 실패 뒤에 끝나도 실패를 덮지 않는다. 실패 뒤에 시작한 차례만 덮는다(검수 -d-끝판 A1)', async () => {
  // 서버 쪽 실패(A) 뒤에 함께 돌던 B가 답을 받음 → ok:false면 되돌린다
  let release;
  const s = setup({ fetchImpl: scripted(['ok', 'ok', { after: new Promise(r => { release = r; }) }, 500]).fetchImpl });
  const st = await s.call({ op: 'start', chars: 10 });
  for (let i = 0; i < 2; i++) assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  const b = s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA });
  await new Promise(r => setImmediate(r));
  assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA })).status, 502);
  release();
  assert.equal((await b).status, 200);
  assert.equal((await s.call({ op: 'finish', ticket: st.ticket, ok: false })).counted, false);
  // 앱이 실패를 보고 함께 돌던 차례를 끊은 뒤 ok:false → 되돌린다
  const s2 = setup({ fetchImpl: scripted(['ok', 'ok', 'hang', 500]).fetchImpl });
  const t2 = await s2.call({ op: 'start', chars: 10 });
  for (let i = 0; i < 2; i++) assert.equal((await s2.call({ op: 'turn', ticket: t2.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  let resB;
  const b2 = s2.call({ op: 'turn', ticket: t2.ticket, prompt: 'x', schema: SCHEMA }, { res: res => { resB = res; } });
  await new Promise(r => setImmediate(r));
  assert.equal((await s2.call({ op: 'turn', ticket: t2.ticket, prompt: 'x', schema: SCHEMA })).status, 502);
  resB.emit('close');
  assert.equal((await b2).status, 502);
  assert.equal((await s2.call({ op: 'finish', ticket: t2.ticket, ok: false })).counted, false);
  // 실패 뒤에 새로 시작한 차례가 답을 받으면 덮고, 답이 더 많으니 센다
  const s3 = setup({ fetchImpl: scripted(['ok', 'ok', 500, 'ok']).fetchImpl });
  const t3 = await s3.call({ op: 'start', chars: 10 });
  for (const code of [200, 200, 502, 200]) assert.equal((await s3.call({ op: 'turn', ticket: t3.ticket, prompt: 'x', schema: SCHEMA })).status, code);
  assert.equal((await s3.call({ op: 'finish', ticket: t3.ticket, ok: false })).counted, true);
});

test('로그인 확인과 본문 읽기를 기다리는 사이 앱이 끊었으면 예약도 공급자 부르기도 하지 않고 세지 않는다(검수 -d-끝판 A2)', async () => {
  const api = scripted(['ok']);
  const s = setup({ fetchImpl: api.fetchImpl });
  const st = await s.call({ op: 'start', chars: 10 });
  await s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA }, { res: res => { res.destroyed = true; } });
  assert.equal(api.calls.length, 0);
  assert.equal(usage(s).open.turns, 0);
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 0, left: 3 });
  const done = await s.call({ op: 'finish', ticket: st.ticket, ok: false });
  assert.equal(done.counted, false);
  // 답을 받는 사이 연결이 끊겨 'close'를 못 들었어도 응답 상태로 보고 세지 않는다
  let release, resLate;
  const s2 = setup({ fetchImpl: scripted([{ after: new Promise(r => { release = r; }) }]).fetchImpl });
  const t2 = await s2.call({ op: 'start', chars: 10 });
  const late = s2.call({ op: 'turn', ticket: t2.ticket, prompt: 'x', schema: SCHEMA }, { res: res => { resLate = res; } });
  await new Promise(r => setImmediate(r));
  resLate.destroyed = true;
  release();
  await late;
  assert.deepEqual((await s2.call({ op: 'status' })).free, { limit: 3, used: 0, left: 3 });
});

test('본문이 너무 크면 PC 앱이 아는 TURN_TOO_LONG으로 답한다', async () => {
  const s = setup({ body: () => { throw Object.assign(new Error('big'), { status: 413 }); } });
  const r = await s.call({ op: 'turn' });
  assert.equal(r.status, 413);
  assert.deepEqual(r.error, { code: 'TURN_TOO_LONG', retryable: false });
});

test('실제 회사 서버: 로그인 없는 부르기는 401, 로그인한 PC 앱은 심사하고 DB에는 계획서 글이 없다', async t => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createCompanyApp } = await import('./server.mjs');
  const { NATIVE_ENTRY_IDENTITY } = await import('./entry-destinations.mjs');
  const origin = 'https://company.example.test', issuer = NATIVE_ENTRY_IDENTITY.issuer, stamp = Date.parse('2026-12-02T00:00:00Z');
  const config = { issuer, accountApiUrl: issuer + '/functions/v1/synk-account', publishableKey: 'sb_publishable_synthetic_fixture', clientId: 'customer-browser-fixture', redirectUri: origin + '/api/customer/synk-id/callback' };
  const sessionId = '33333333-3333-4333-8333-333333333333';
  const token = 'synthetic.' + Buffer.from(JSON.stringify({ iss: issuer + '/auth/v1', client_id: NATIVE_ENTRY_IDENTITY.clientId, sub: ALICE, session_id: sessionId,
    iat: Math.floor(stamp / 1000) - 1, exp: Math.floor(stamp / 1000) + 3600 })).toString('base64url') + '.fixture';
  const identityFetch = async (url, init) => {
    assert.equal(String(url), config.accountApiUrl);
    if (!init.headers.Authorization.endsWith('.fixture')) return new Response(null, { status: 401 });
    return Response.json({ ok: true, account: { synk_user_id: ALICE, status: 'active' }, sessions: [{ id: sessionId, current: true, revoked: false, product: 'platform' }] });
  };
  const api = anthropic();
  const directory = await mkdtemp(join(tmpdir(), 'synk-solio-bizplan-'));
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw Error('Network disabled in solio bizplan fixture'); };
  let app;
  t.after(async () => { try { if (app) await app.stop(); } finally { globalThis.fetch = originalFetch; await rm(directory, { recursive: true, force: true }); } });
  app = createCompanyApp({ dataDir: directory, messengerDataDir: join(directory, 'messenger'), port: 0, host: '127.0.0.1', origin, allowTestHost: true,
    platformUrl: origin + '/platform/', schedule: false, workNotificationsEnabled: false, deviceNotificationsEnabled: false, synkIdentityConfig: null, teachingConfig: null,
    synkCustomerIdentityConfig: config, synkCustomerIdentityFetch: identityFetch, synkEntryIdentityFetch: identityFetch, synkCustomerIdentityNow: () => stamp,
    messengerIdentityLinks: [], messengerDriveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) },
    solioBizplanEnv: KEY, solioBizplanFetch: api.fetchImpl, clock: () => new Date(stamp).toISOString() });
  const address = await app.start(), base = `http://127.0.0.1:${address.port}`;
  const post = async (input, bearer) => {
    const r = await originalFetch(base + SOLIO_BIZPLAN_REVIEW_PATH, { method: 'POST', signal: AbortSignal.timeout(6000),
      headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) }, body: JSON.stringify(input) });
    return { status: r.status, data: await r.json() };
  };
  const anon = await post({ op: 'status' });
  assert.equal(anon.status, 401);
  assert.deepEqual(anon.data, { error: { code: 'AUTH_REQUIRED', retryable: false } });
  assert.equal((await post({ op: 'status' }, 'forged.token.value')).status, 401);
  const start = await post({ op: 'start', chars: PLAN.length }, token);
  assert.equal(start.status, 200);
  const turn = await post({ op: 'turn', ticket: start.data.ticket, prompt: PLAN, schema: SCHEMA }, token);
  assert.equal(turn.status, 200);
  assert.equal(api.calls.length, 1);
  const finish = await post({ op: 'finish', ticket: start.data.ticket, ok: true }, token);
  assert.deepEqual(finish.data.free, { limit: 3, used: 1, left: 2 });
  const tables = app.store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(({ name }) => name);
  const dump = JSON.stringify(tables.map(name => app.store.db.prepare('SELECT * FROM ' + name).all()));
  assert.doesNotMatch(dump, /그래놀라|가나다라/);
  assert.match(dump, /solioBizplanUsage/);
});
