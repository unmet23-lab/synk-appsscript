import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createSolioBizplanReview, apiSchema, usedTokens, SOLIO_BIZPLAN_LIMITS, SOLIO_BIZPLAN_REVIEW_PATH, SOLIO_BIZPLAN_MODEL } from './solio-bizplan-review.mjs';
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
const USAGE = { input_tokens: 100, output_tokens: 20 };
// 실제 공급자처럼 이어받기를 붙인 부르기의 답에만 시도 기록이 온다(이어받지 않은 답에도 하나가 온다)
const usageFor = (init, run = USAGE) => (JSON.parse(init.body).fallbacks ? { ...run, iterations: [{ type: 'message', model: null, ...run }] } : run);
// 공급자의 토큰 세는 길은 값이 들지 않는 부르기라 답 부르기와 따로 답한다. 따로 정하지 않으면 지시문 글자 수만큼 읽는다고 답한다
const counting = (fetchImpl, read = prompt => prompt.length) => async (url, init) => (url.endsWith('/count_tokens')
  ? { ok: true, status: 200, json: async () => ({ input_tokens: read(JSON.parse(init.body).messages[0].content) }) } : fetchImpl(url, init));
function anthropic(options = {}) {
  const fail = options.fail === true, answer = options.answer || ANSWER;
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    if (fail) return { ok: false, status: 500, json: async () => ({ error: { type: 'api_error' } }) };
    return { ok: true, status: 200, json: async () => ({ model: SOLIO_BIZPLAN_MODEL, stop_reason: 'end_turn', usage: usageFor(init), content: [{ type: 'text', text: JSON.stringify(answer) }] }) };
  };
  return { calls, fetchImpl };
}
function setup({ env = KEY, fail = false, user = ALICE, identity = null, store = memoryStore(), clock = { t: Date.parse('2026-12-02T03:00:00Z') }, fetchImpl = null, read = undefined, raw = null, body = null, limits = undefined, stopping = () => false } = {}) {
  const api = anthropic({ fail });
  let reads = 0;
  const who = { user };
  const handler = createSolioBizplanReview({ store, env, fetchImpl: raw || counting(fetchImpl || api.fetchImpl, read), now: () => clock.t,
    identity: identity || (async req => { if (!/^Bearer \S+$/.test(req.headers.authorization || '')) { const e = new Error('AUTH'); throw e; } return who.user; }),
    body: async req => { reads++; return body ? body(req) : req.payload; }, send: (res, status, value) => { res.status = status; res.value = value; res.writableEnded = true; },
    clientAddress: () => '127.0.0.1', limits, stopping });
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

test('심사 한 번: Opus 5.6으로 묻고 답을 돌려주며, 마치면 한 번으로 센다. 계획서 글은 남지 않는다', async () => {
  const s = setup();
  const { start, turn, finish } = await review(s);
  assert.deepEqual(start.free, { limit: 3, used: 0, left: 3 });
  assert.equal(turn.status, 200);
  assert.deepEqual(turn.value, { notes: [{ para: 1, why: '근거가 없습니다' }] });
  assert.equal(finish.counted, true);
  assert.deepEqual(finish.free, { limit: 3, used: 1, left: 2 });
  const sent = s.api.calls[0];
  assert.equal(sent.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(sent.body.model, 'claude-opus-5-6');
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
  assert.deepEqual(Object.keys(s.store.rows.get('solioBizplanUsage/' + ALICE)).sort(), ['appFaults', 'at', 'kept', 'open', 'refunds', 'shorts', 'shut', 'starts', 'used']);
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
  for (let i = 0; i < 14; i++) assert.equal((await s.call({ op: 'turn', ticket: b.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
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
// 'max'(길이 끊김), 'refused'(답을 쓰기 전의 거절), 'nousage'(쓴 양이 빠진 정상 답), 'badjson'(200 봉투가 깨짐), 'net'(답을 기다리다 끊김), { net: 'ECONNREFUSED' }(그 까닭으로 닿지 못함), 'hang'(멈춤 신호가 올 때까지 기다림),
// { after: Promise }(멈춤 신호를 듣지 않고 그때 'ok' — 기다리는 사이 표가 닫힌 경우)
function scripted(plan) {
  const calls = [];
  const fetchImpl = (url, init) => {
    const step = plan.length ? plan.shift() : 'ok';
    const okBody = (usage = usageFor(init)) => ({ ok: true, status: 200, json: async () => ({ model: SOLIO_BIZPLAN_MODEL, stop_reason: 'end_turn', usage, content: [{ type: 'text', text: JSON.stringify(ANSWER) }] }) });
    calls.push(step);
    if (step === 'ok') return Promise.resolve(okBody());
    if (typeof step === 'number') return Promise.resolve({ ok: false, status: step, json: async () => ({}) });
    if (step === 'max') return Promise.resolve({ ok: true, status: 200, json: async () => ({ stop_reason: 'max_tokens', content: [] }) });
    if (step === 'refused') return Promise.resolve({ ok: true, status: 200, json: async () => ({ stop_reason: 'refusal', stop_details: { category: 'bio' }, usage: usageFor(init, { input_tokens: 100, output_tokens: 0 }), content: [] }) });
    if (step === 'nousage') return Promise.resolve(okBody(null));
    if (step === 'norecord') return Promise.resolve(okBody(USAGE));
    if (step === 'badjson') return Promise.resolve({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected end of JSON input'); } });
    if (step === 'net' || step.net) return Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: { code: step.net || 'ECONNRESET' } }));
    if (step.status) return Promise.resolve({ ok: false, status: step.status,
      text: async () => (step.type ? JSON.stringify({ type: 'error', error: { type: step.type, message: step.message || 'x' } }) : '<html>bad gateway</html>') });
    if (step.after) return step.after.then(() => okBody());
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
  let res;
  const stopped = setup({ fetchImpl: keyed(['ok', 'hang'], n => { if (n === 2) res.emit('close'); }).fetchImpl });
  const t2 = await stopped.call({ op: 'start', chars: 10 });
  assert.equal((await stopped.call({ op: 'turn', ticket: t2.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  const gone = await stopped.call({ op: 'turn', ticket: t2.ticket, prompt: 'x', schema: SCHEMA }, { res: r => { res = r; } });
  assert.equal(gone.error.code, 'PROVIDER');
  assert.equal((await stopped.call({ op: 'finish', ticket: t2.ticket, ok: false })).counted, true);
});

test('첫 답 전에 멈춘 심사는 세지 않는다', async () => {
  let res;
  const s = setup({ fetchImpl: keyed(['hang'], () => res.emit('close')).fetchImpl });
  const st = await s.call({ op: 'start', chars: 10 });
  const gone = await s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA }, { res: r => { res = r; } });
  assert.equal(gone.status, 502);
  const done = await s.call({ op: 'finish', ticket: st.ticket, ok: false });
  assert.equal(done.counted, false);
  assert.deepEqual(done.free, { limit: 3, used: 0, left: 3 });
});

// 차례마다 정한 양을 읽고 쓰는 공급자. plan: [읽은 토큰, 쓴 토큰이나 scripted의 답 하나]의 배열. 'full'이면 허락한 길이까지 쓰고, 이어받기가 붙었으면 두 모델이 모두 끝까지 쓴다.
// more: 실제로 읽은 양이 세는 길이 알려 준 값의 몇 배인가
const LINE = { ticket: 428000, day: 1284000 };  // 지킬 선(양을 잡는 선 ticketTokens · dayTokens보다 2% 높다)
const UNDER = 1 / 0.96;  // 공급자가 실제의 96%만 알려 준다
function metered(plan, more = 1) {
  const sent = [];
  let cost = 0, read = 0;
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body), step = plan === 'full' ? null : plan[sent.length];
    sent.push(body);
    if (step && typeof step[1] !== 'number') return scripted([step[1]]).fetchImpl(url, init);
    const run = { input_tokens: step ? step[0] : Math.floor(read * more), output_tokens: step ? step[1] : body.max_tokens }, both = !step && body.fallbacks;
    cost += (run.input_tokens + run.output_tokens * 5) * (both ? 2.25 : 1);
    const usage = both ? { ...run, iterations: [{ type: 'message', ...run }, { type: 'fallback_message', ...run }] } : usageFor(init, run);
    return { ok: true, status: 200, json: async () => ({ model: SOLIO_BIZPLAN_MODEL, stop_reason: 'end_turn', usage, content: [{ type: 'text', text: JSON.stringify(ANSWER) }] }) };
  };
  return { sent, fetchImpl, cost: () => cost, read: prompt => (read = plan === 'full' ? prompt.length : plan[sent.length]?.[0] ?? prompt.length) };
}

test('가장 큰 정직한 심사도 끝까지 간다: PC 앱 본체가 실제 모델로 잰 4만 8천 자 심사와, 양식 안내 2만 자가 붙은 4만 9천 자 심사', async () => {
  const real = [[31484, 27332, 10], [30991, 26795, 1179], [31205, 26549, 1369], [29686, 25489, 10], [22590, 21878, 1293], [63928, 57547, 1355], [63938, 57557, 1420]];
  const guides = [[51603, 46870, 1400], [51110, 46333, 1400], [51324, 46087, 1400], [50967, 46116, 1400], [43065, 41765, 1400], [65136, 58634, 1400], [65146, 58644, 1400]];
  for (const plan of [real, guides]) {
    const m = metered(plan.map(([, read, out]) => [read, out])), s = setup({ fetchImpl: m.fetchImpl, read: m.read });
    const st = await s.call({ op: 'start', chars: 48000 });
    for (const [chars] of plan) assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: '가'.repeat(chars), schema: SCHEMA })).status, 200, String(chars));
    assert.equal(usage(s).open.spent, plan.reduce((n, [, read, out]) => n + read + out * 5, 0), '쓴 양은 잡아 둔 양이 아니라 실제 양이다');
    assert.equal((await s.call({ op: 'finish', ticket: st.ticket, ok: true })).counted, true);
    // 답은 언제나 잰 길이의 네 배 넘게 쓸 수 있었다
    assert.ok(m.sent.every(b => b.max_tokens >= 6000), JSON.stringify(m.sent.map(b => b.max_tokens)));
  }
});

test('지시문 하나는 15만 자까지 받고, 표 하나는 어떤 답이 와도 정해 둔 양을 넘겨 쓰지 않는다', async () => {
  const long = setup(), t0 = await long.call({ op: 'start', chars: 3191 });
  assert.equal((await long.call({ op: 'turn', ticket: t0.ticket, prompt: '가'.repeat(150000), schema: SCHEMA })).status, 200);
  assert.equal((await long.call({ op: 'turn', ticket: t0.ticket, prompt: '가'.repeat(150001), schema: SCHEMA })).error.code, 'TURN_TOO_LONG');
  let seed = 7;
  const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 40; round++) {
    // 홀수 번째 쌍에서는 공급자가 실제보다 4% 적게 센다
    const more = round % 4 < 2 ? 1 : UNDER, m = metered('full', more), s = setup({ fetchImpl: m.fetchImpl, read: m.read });
    const st = await s.call({ op: 'start', chars: 10 });
    let r;
    for (let i = 0; i < 15; i++) { r = await s.call({ op: 'turn', ticket: st.ticket, prompt: 'x'.repeat(1 + rnd(round % 2 ? 150000 : 3000)), schema: SCHEMA }); if (r.status !== 200) break; }
    assert.deepEqual([r.status, r.error, usage(s).open.short], [502, { code: 'PROVIDER', retryable: true }, true]);
    assert.ok(m.cost() <= (more === 1 ? SOLIO_BIZPLAN_LIMITS.ticketTokens : LINE.ticket), String(m.cost()));
    assert.ok(Math.abs(usage(s).open.spent - m.cost()) <= m.sent.length);
  }
});

test('공급자가 읽을 토큰을 실제보다 4% 적게 세어도 표 하나와 하루가 지킬 선을 넘지 않는다', async () => {
  // 한 차례가 표의 몫을 통째로 쓰는 가장 큰 지시문(397,560), 이어받기가 붙는 가장 큰 지시문(152,844), 그보다 작은 것들, 들어가지 않는 것
  for (const [est, turns] of [[397560, 1], [397561, 0], [250000, 1], [152844, 1], [152845, 2], [60000, 2], [2000, 3]]) {
    const m = metered('full', UNDER), read = () => { m.read('x'.repeat(est)); return est; }, s = setup({ fetchImpl: m.fetchImpl, read });
    for (let day = 0, r; day < 4; day++) {
      const st = await s.call({ op: 'start', chars: 10 }), before = m.cost();
      if (st.status !== 200) { assert.equal(st.error.code, 'DAILY_LIMIT'); break; }
      let asked = 0;
      while ((r = await turnOf(s, st.ticket)).status === 200) asked++;
      assert.equal(asked, turns, String(est));
      assert.ok(m.cost() - before <= LINE.ticket, est + ': ' + (m.cost() - before));
      await s.call({ op: 'finish', ticket: st.ticket, ok: false });
    }
    assert.ok(m.cost() <= LINE.day, est + ': ' + m.cost());
  }
});

test('차례마다 같은 지시문으로 읽을 토큰을 먼저 세고, 남은 몫에 맞춰 답의 길이와 이어받기를 정한다', async () => {
  const m = metered(Array(7).fill([10000, 1000])), s = setup({ limits: { ticketTokens: 100000 }, fetchImpl: m.fetchImpl, read: m.read });
  const st = await s.call({ op: 'start', chars: 10 }), codes = [];
  for (let i = 0; i < 7; i++) codes.push((await turnOf(s, st.ticket)).status);
  // 남은 몫 100,000 · 85,000 · 70,000 · 55,000 · 40,000 · 25,000 · 10,000. 읽을 양은 센 값보다 2.5% 더 잡는다
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 200, 502]);
  assert.deepEqual(m.sent.map(b => [b.max_tokens, b.fallbacks]), [[6838, 'default'], [14950, undefined], [11950, undefined], [8950, undefined], [5950, undefined], [2950, undefined]]);
  // 세는 부르기와 답 부르기는 같은 글이다(답의 길이와 이어받기만 다르다)
  const calls = [];
  const s2 = setup({ raw: async (url, init) => { calls.push([url, init]); return counting(scripted(['ok']).fetchImpl)(url, init); } });
  const t2 = await s2.call({ op: 'start', chars: 10 });
  assert.deepEqual((await turnOf(s2, t2.ticket)).value, ANSWER);
  assert.deepEqual(calls.map(([url]) => url), ['https://api.anthropic.com/v1/messages/count_tokens', 'https://api.anthropic.com/v1/messages']);
  const [count, ask] = calls.map(([, init]) => JSON.parse(init.body)), { max_tokens, fallbacks, ...same } = ask;
  assert.deepEqual([max_tokens, fallbacks], [16000, 'default']);
  assert.deepEqual(count, same);
  assert.equal(calls[0][1].headers['x-api-key'], KEY.SOLIO_BIZPLAN_ANTHROPIC_API_KEY);
});

test('읽을 토큰을 세지 못하면(오류 · 닿지 못함 · 이상한 답 · 멈춤) 지시문 바이트 수로 보고 그대로 부른다', async () => {
  const reply = (ok, value) => async () => ({ ok, status: ok ? 200 : 529, json: async () => value });
  const hang = (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true }));
  for (const bad of [reply(false, {}), async () => { throw new TypeError('fetch failed'); }, reply(true, { input_tokens: -1 }), reply(true, null), hang]) {
    let bytes = 0, held = 0;
    const s = setup({ limits: { countMs: 20 }, raw: async (url, init) => {
      if (url.endsWith('/count_tokens')) { bytes = Buffer.byteLength(init.body); return bad(url, init); }
      held = usage(s).open.spent;
      return scripted(['ok']).fetchImpl(url, init);
    } });
    const st = await s.call({ op: 'start', chars: 10 });
    assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: '가'.repeat(1000), schema: SCHEMA })).status, 200);
    assert.ok(bytes > 3000);
    assert.equal(held, Math.ceil((bytes + 16000 * 5) * 2.25));
    // 어림으로 보았어도 답을 받았으면 실패가 아니다
    assert.deepEqual([usage(s).open.spent, usage(s).open.fails, usage(s).open.short], [200, 0, false]);
  }
});

// 세는 길과 답하는 길을 따로 정하는 공급자. counts의 값마다: 수(센 값), 그 밖은 scripted의 답 하나
function counted(counts, plan = []) {
  const tries = [], replies = scripted(plan);
  const raw = async (url, init) => {
    if (!url.endsWith('/count_tokens')) return replies.fetchImpl(url, init);
    tries.push(init.headers['x-api-key']);
    const step = counts.length > 1 ? counts.shift() : counts[0];
    return typeof step === 'number' && step > 999 ? { ok: true, status: 200, json: async () => ({ input_tokens: step }) } : scripted([step]).fetchImpl(url, init);
  };
  return { raw, tries, calls: replies.calls };
}
const BAD_SCHEMA = { status: 400, type: 'invalid_request_error', message: 'output_config.format.schema: too complex' };

test('읽을 토큰을 세는 길이 막히면 다음 키로 한 번 더 센다. 키가 하나면 같은 키로, 지시문 탓 오류면 다시 세지 않는다', async () => {
  const big = '가'.repeat(140000);
  for (const [env, steps, keys] of [[KEYS, [529, 130000], [K1, K2]], [KEYS, [{ status: 401, type: 'authentication_error' }, 130000], [K1, K2]], [KEYS, [CREDIT, 130000], [K1, K2]], [KEYS, ['hang', 130000], [K1, K2]], [KEY, ['net', 130000], Array(2).fill(KEY.SOLIO_BIZPLAN_ANTHROPIC_API_KEY)]]) {
    const c = counted(steps), s = setup({ env, raw: c.raw, limits: { countMs: 40 } });
    const st = await s.call({ op: 'start', chars: 48000 });
    assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: big, schema: SCHEMA })).status, 200);
    assert.deepEqual(c.tries, keys);
  }
  const c = counted([BAD_SCHEMA], [BAD_SCHEMA]), s = setup({ env: KEYS, raw: c.raw });
  const st = await s.call({ op: 'start', chars: 10 });
  assert.equal((await turnOf(s, st.ticket)).error.code, 'PROVIDER');
  assert.equal(c.tries.length, 1);
  assert.equal(usage(s).appFaults, 1);
});

test('읽을 토큰을 세는 데 쓴 시간은 답을 기다리는 시간에서 빼지 않고, 둘을 더해도 PC 앱이 기다리는 280초 안이다', async t => {
  const c = counted([529, 2000]), order = [], s = setup({ raw: (url, init) => { order.push(url.endsWith('/count_tokens') ? '세기' : '답'); return c.raw(url, init); } });
  const st = await s.call({ op: 'start', chars: 10 }), L = SOLIO_BIZPLAN_LIMITS;
  t.mock.method(AbortSignal, 'timeout', ms => { order.push(ms); return new AbortController().signal; });
  assert.equal((await turnOf(s, st.ticket)).status, 200);
  assert.deepEqual(order, [L.ticketMs, L.countMs, '세기', L.countMs, '세기', L.turnMs, '답']);
  assert.ok(L.countMs * 2 + L.turnMs <= 276000);
});

// 몫이 모자라 끝나지 못한 심사의 갈래. [이름, 표의 몫, 세는 길의 답, 답하는 길의 답, 앞 차례의 상태]
const SHORTS = [
  ['앞 차례가 몫을 다 씀', 120000, [2000, 2000, 140000], ['ok', 'ok'], [200, 200]],
  ['세는 길이 꼴을 돌려보냄', 120000, [2000, 2000, BAD_SCHEMA], ['ok', 'ok'], [200, 200]],
  ['쓴 양이 빠진 답이 몫을 잡아 둠', 120000, [2000], ['ok', 'nousage'], [200, 200]],
  ['몫에 맞춰 이어받기를 뺀 차례가 거절됨', 160000, [2000, 60000], ['ok', 'refused'], [200]],
  ['몫에 맞춰 줄인 길이에서 답이 끊김', 200000, [2000, 30000], ['ok', 'max'], [200]],
];

test('몫이 모자라 끝나지 못한 심사는 까닭을 가리지 않고 계정마다 두 번까지 되돌린다', async () => {
  const huge = '가'.repeat(100000);
  for (const [name, ticketTokens, counts, plan, before] of SHORTS) {
    let c;
    const s = setup({ raw: (url, init) => c.raw(url, init), limits: { ticketTokens, dayTokens: 9e6 } });
    for (const [round, counted_] of [false, false, true].entries()) {
      c = counted([...counts], [...plan]);
      const st = await s.call({ op: 'start', chars: 10 });
      for (const status of before) assert.equal((await turnOf(s, st.ticket)).status, status, name);
      const r = await s.call({ op: 'turn', ticket: st.ticket, prompt: huge, schema: SCHEMA });
      assert.deepEqual([r.status, r.error], [502, { code: 'PROVIDER', retryable: true }], name);
      const done = await s.call({ op: 'finish', ticket: st.ticket, ok: false });
      assert.equal(done.counted, counted_, name + round);
      assert.equal((await s.call({ op: 'finish', ticket: st.ticket, ok: false })).counted, counted_, name + round);
    }
    assert.deepEqual([usage(s).used, usage(s).refunds, usage(s).shorts], [1, 2, 2], name);
  }
});

test('몫이 모자랐어도 결과를 낸 심사(ok:true)는 세고, 서버 쪽 실패로 깨진 표는 두 번을 쓰지 않고 되돌린다', async () => {
  const c = counted([2000, 140000]), s = setup({ raw: c.raw, limits: { ticketTokens: 120000 } });
  const st = await s.call({ op: 'start', chars: 10 });
  assert.equal((await turnOf(s, st.ticket)).status, 200);
  assert.equal((await turnOf(s, st.ticket)).status, 502);
  assert.equal((await s.call({ op: 'finish', ticket: st.ticket, ok: true })).counted, true);
  const c2 = counted([2000, 2000, 140000], ['ok', 500]), s2 = setup({ raw: c2.raw, limits: { ticketTokens: 120000 } });
  const t2 = await s2.call({ op: 'start', chars: 10 });
  for (const status of [200, 502, 502]) assert.equal((await turnOf(s2, t2.ticket)).status, status);
  assert.equal((await s2.call({ op: 'finish', ticket: t2.ticket, ok: false })).counted, false);
  assert.deepEqual([usage(s2).refunds, usage(s2).shorts], [1, 0]);
  // 몫이 모자란 표를 새 표가 먼저 닫았어도 나중에 온 ok:false로 되돌린다
  const s3 = setup({ raw: counted([2000, 140000]).raw, limits: { ticketTokens: 120000 } }), t3 = await s3.call({ op: 'start', chars: 10 });
  for (const status of [200, 502]) assert.equal((await turnOf(s3, t3.ticket)).status, status);
  assert.equal((await s3.call({ op: 'start', chars: 10 })).status, 200);
  assert.equal((await s3.call({ op: 'finish', ticket: t3.ticket, ok: false })).counted, false);
});

test('서버 쪽 실패를 겪은 표가 몫이 모자라 끝나지 못하면, 이미 두 번을 되돌린 계정도 되돌리고 그 수에 더하지 않는다', async () => {
  // 실제로 잰 4만 8천 자 심사에서 둘째 차례만 답을 기다리다 끊긴다. 그 차례가 잡아 둔 양 때문에 심사위원 둘이 모두 막힌다
  for (const cut of ['net', { status: 502 }]) {
    const m = metered([[27332, 10], [26795, cut], [26549, 1369], [25489, 10], [21878, 1293], [57547, 1355], [57557, 1420]]);
    const store = memoryStore(), s = setup({ store, fetchImpl: m.fetchImpl, read: m.read });
    store.put('solioBizplanUsage', ALICE, { used: 0, refunds: 2, shorts: 2 });
    const st = await s.call({ op: 'start', chars: 48000 });
    for (const status of [200, 502, 200, 200, 200, 502, 502]) assert.equal((await turnOf(s, st.ticket)).status, status);
    assert.deepEqual([m.sent.length, usage(s).open.short, usage(s).open.failed, usage(s).open.fails, usage(s).open.answers], [5, true, false, 1, 4]);
    assert.equal((await s.call({ op: 'finish', ticket: st.ticket, ok: false })).counted, false);
    assert.deepEqual([usage(s).used, usage(s).refunds, usage(s).shorts], [0, 3, 2]);
  }
});

test('공급자가 토큰을 세어 주지 못해 몫이 모자란 심사도 서버 쪽 실패다: 이미 두 번을 되돌린 계정도 되돌리고 그 수에 더하지 않는다', async () => {
  // 여덟 차례에 228,000을 쓴 뒤 심사위원 둘의 차례다. 센 값으로는 들어가고, 바이트 수로 크게 잡으면 들어가지 않는다
  const used = { used: 0, refunds: 2, shorts: 2 }, judge = '가'.repeat(64000);
  const run = async (steps, codes) => {
    const m = metered([...Array(8).fill([21000, 1500]), [57600, 1400], [57600, 1400]]), c = counted([...Array(8).fill(21000), ...steps]), store = memoryStore();
    const s = setup({ store, env: KEYS, limits: { countMs: 30 }, raw: (url, init) => (url.endsWith('/count_tokens') ? c.raw : m.fetchImpl)(url, init) });
    store.put('solioBizplanUsage', ALICE, used);
    const st = await s.call({ op: 'start', chars: 48000 });
    for (let i = 0; i < 8; i++) assert.equal((await turnOf(s, st.ticket)).status, 200);
    for (const status of codes) assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt: judge, schema: SCHEMA })).status, status);
    const { short, failed, fails } = usage(s).open, done = await s.call({ op: 'finish', ticket: st.ticket, ok: false });
    return [short, failed, fails, done.counted, usage(s).refunds, usage(s).shorts];
  };
  const auth = { status: 401, type: 'authentication_error' }, busy = { status: 429, type: 'rate_limit_error' };
  for (const step of [529, { status: 529, type: 'overloaded_error' }, busy, auth, CREDIT, 'net', 'hang', 'badjson']) assert.deepEqual(await run([step], [502, 502]), [true, true, 2, false, 3, 2], JSON.stringify(step));
  // 한 사람만 막히고 다음 차례가 답을 받은 심사도 되돌린다. 둘째 부르기에서 셌으면 그대로 부른다
  assert.deepEqual(await run([529, 529, 57600], [502, 200]), [true, false, 1, false, 3, 2]);
  assert.deepEqual(await run(['net', 57600, 529, 57600], [200, 200]), [false, false, 0, true, 2, 2]);
  // 지시문이나 꼴 탓에 세지 못한 것은 앱 탓이다. 두 번을 다 쓴 계정은 세고 끝난다
  for (const steps of [[BAD_SCHEMA], [529, BAD_SCHEMA, BAD_SCHEMA]]) assert.deepEqual(await run(steps, [502, 502]), [true, false, 0, true, 2, 2], JSON.stringify(steps));
});

test('공급자가 토큰을 세어 주지 못해 이어받기를 빼거나 길이를 줄인 차례가 끝나지 못한 것도 서버 쪽 실패다', async () => {
  const prompt = '가'.repeat(20000);
  for (const [count, ticketTokens, step, want] of [[529, 160000, 'refused', [1, false]], [529, 120000, 'max', [1, false]], [60000, 160000, 'refused', [0, true]], [60000, 120000, 'max', [0, true]], [529, 420000, 'refused', [0, true]]]) {
    const store = memoryStore(), s = setup({ store, raw: counted([2000, count], ['ok', step]).raw, limits: { ticketTokens } });
    store.put('solioBizplanUsage', ALICE, { used: 0, refunds: 2, shorts: 2 });
    const st = await s.call({ op: 'start', chars: 10 });
    assert.equal((await turnOf(s, st.ticket)).status, 200);
    assert.equal((await s.call({ op: 'turn', ticket: st.ticket, prompt, schema: SCHEMA })).status, 502);
    assert.deepEqual([usage(s).open.fails, (await s.call({ op: 'finish', ticket: st.ticket, ok: false })).counted], want, [count, ticketTokens, step].join(' '));
  }
});

test('글자 수나 차례 수의 문에 막혀 끝나지 못한 심사도 계정마다 두 번까지 되돌린다', async () => {
  for (const [name, limits, prompts, code] of [['차례 수', { turns: 2 }, ['x', 'x', 'x'], 'TICKET_USED_UP'], ['글자 합', { ticketChars: 10 }, ['xxxxx', 'xxxxx', 'x'], 'TICKET_USED_UP'],
    ['지시문 하나', { promptChars: 5 }, ['x', 'x', 'xxxxxx'], 'TURN_TOO_LONG']]) {
    const s = setup({ limits: { ...limits, dayTokens: 9e6 } });
    for (const counted_ of [false, false, true]) {
      const st = await s.call({ op: 'start', chars: 10 }), got = [];
      for (const prompt of prompts) got.push((await s.call({ op: 'turn', ticket: st.ticket, prompt, schema: SCHEMA })).error?.code);
      assert.deepEqual(got, [undefined, undefined, code], name);
      assert.equal((await s.call({ op: 'finish', ticket: st.ticket, ok: false })).counted, counted_, name);
    }
    assert.deepEqual([usage(s).used, usage(s).refunds, usage(s).shorts], [1, 2, 2], name);
  }
});

test('넉넉한 몫에서 거절되거나 길이가 끊긴 차례와, 줄인 몫에서도 답을 받은 차례는 몫 탓이 아니다', async () => {
  for (const [ticketTokens, plan, codes] of [[420000, ['ok', 'refused'], [200, 502]], [420000, ['ok', 'max'], [200, 502]], [120000, ['ok', 'ok'], [200, 200]]]) {
    const s = setup({ raw: counted([2000], [...plan]).raw, limits: { ticketTokens } });
    const st = await s.call({ op: 'start', chars: 10 });
    for (const status of codes) assert.equal((await turnOf(s, st.ticket)).status, status);
    assert.equal((await s.call({ op: 'finish', ticket: st.ticket, ok: false })).counted, true, String(plan));
  }
});

test('막힌 차례도 차례로 세고, 차례를 다 쓴 표는 세는 길도 부르지 않는다', async () => {
  const c = counted([140000]), s = setup({ raw: c.raw, limits: { ticketTokens: 120000 } });
  const st = await s.call({ op: 'start', chars: 10 }), codes = [];
  for (let i = 0; i < 20; i++) codes.push((await turnOf(s, st.ticket)).error.code);
  assert.deepEqual(codes, [...Array(14).fill('PROVIDER'), ...Array(6).fill('TICKET_USED_UP')]);
  assert.equal(c.tries.length, 14);
  assert.deepEqual([usage(s).open.spent, usage(s).open.live], [0, []]);
});

test('만료된 표와 이미 두 차례가 도는 표는 토큰을 세기 전에 돌려보낸다. 세는 사이에도 차례 자리는 잡혀 있다', async () => {
  const c = counted([2000], ['hang', 'hang']);
  let free = null;
  const s = setup({ raw: async (url, init) => { if (free) await free.wait; return c.raw(url, init); } });
  const st = await s.call({ op: 'start', chars: 10 });
  free = {}; free.wait = new Promise(r => { free.go = r; });
  const res = [], beat = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };
  const two = [0, 1].map(i => s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA }, { res: r => { res[i] = r; } }));
  await beat();
  // 둘 다 아직 세는 중이다: 자리와 차례 수는 적혔고 몫은 잡지 않았다
  assert.deepEqual([usage(s).open.live.length, usage(s).open.turns, usage(s).open.spent, c.tries.length], [2, 2, 0, 0]);
  assert.equal((await turnOf(s, st.ticket)).error.code, 'TICKET_USED_UP');
  // 동시에 보낸 세 번째 차례를 돌려보낸 것은 몫이 모자란 것이 아니다
  assert.equal(usage(s).open.short, false);
  free.go(); await beat();
  assert.equal(c.tries.length, 2);
  assert.ok(usage(s).open.spent > 0);
  for (const r of res) r.emit('close');
  await Promise.all(two);
  s.clock.t += 40 * 60000;
  assert.equal((await turnOf(s, st.ticket)).error.code, 'TICKET_GONE');
  assert.equal(c.tries.length, 2);
});

test('토큰을 세는 사이 앱이 끊거나 표가 닫히거나 서버가 멈추면 공급자를 부르지 않고 몫도 쓰지 않는다. 되돌리는 것은 서버가 멈춘 표뿐이다', async () => {
  for (const [how, code, fails, kept] of [['close', 'PROVIDER', 0, true], ['stop', 'PROVIDER', 1, false], ['finish', 'TICKET_GONE', null, true], ['late', 'TICKET_GONE', null, true]]) {
    const c = counted([2000]);
    let res, act = null, stop = false, heard = null;
    const s = setup({ stopping: () => stop, raw: async (url, init) => { if (act) { const go = act; act = null; await go(); heard = init.signal.aborted; } return c.raw(url, init); } });
    const st = await s.call({ op: 'start', chars: 10 }), finish = () => s.call({ op: 'finish', ticket: st.ticket, ok: false });
    assert.equal((await turnOf(s, st.ticket)).status, 200);
    act = async () => { if (how === 'late') s.clock.t += 40 * 60000; else if (how === 'finish') await finish(); else { stop = how === 'stop'; res.emit('close'); } };
    const r = await s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA }, { res: x => { res = x; } });
    stop = false;
    assert.equal(r.error.code, code, how);
    assert.deepEqual(c.calls, ['ok'], how);
    // 세는 부르기도 그 자리에서 멈춘다(만료는 실제 시계로 멈추므로 여기서는 보지 않는다)
    if (how !== 'late') assert.equal(heard, true, how);
    const t = usage(s).open ?? usage(s).shut.at(-1);
    assert.equal(t.spent, 200, how);
    if (fails !== null) assert.deepEqual([t.fails, t.live], [fails, []], how);
    assert.equal((await finish()).counted, kept, how);
  }
});

test('쓴 양의 셈: 앱이 끊거나 시간이 다 된 차례는 잡아 둔 만큼 남고, 공급자가 오류로 돌려보낸 차례는 남지 않는다', async () => {
  const hold = Math.ceil((2 + 16000 * 5) * 2.25);
  const spentAfter = async (step, options = {}) => {
    let res;
    const s = setup({ fetchImpl: keyed([step], () => { if (options.close) res.emit('close'); }).fetchImpl, limits: options.limits });
    const st = await s.call({ op: 'start', chars: 10 });
    await s.call({ op: 'turn', ticket: st.ticket, prompt: 'x', schema: SCHEMA }, { res: r => { res = r; } });
    return usage(s).open.spent;
  };
  assert.equal(await spentAfter('ok'), 200);
  assert.equal(await spentAfter('hang', { close: true }), hold);
  assert.equal(await spentAfter('hang', { limits: { turnMs: 30 } }), hold);
  // 답은 왔지만 쓴 양을 읽을 수 없다
  for (const step of ['badjson', 'max', 'nousage']) assert.equal(await spentAfter(step), hold, step);
  // 이어받기를 붙인 답에 시도 기록이 없으면 어느 모델이 답했는지 모른다. 붙이지 않은 답은 맨 위 usage가 전부다
  assert.equal(await spentAfter('norecord'), hold);
  assert.equal(await spentAfter('norecord', { limits: { ticketTokens: 40000 } }), 200);
  // 답을 기다리다 끊겼거나, 오류를 공급자가 냈는지 알 수 없거나, 처리하다 시간이 다 됐으면 공급자가 이미 답을 만들었을 수 있다
  for (const step of ['net', { net: 'UND_ERR_SOCKET' }, 500, { status: 502 }, { status: 504, type: 'timeout_error' }, { status: 500, type: 'timeout_error' }]) assert.equal(await spentAfter(step), hold, JSON.stringify(step));
  // 요청이 나가지 못했거나 공급자가 오류로 돌려보냈다
  for (const step of [400, 413, { status: 500, type: 'api_error' }, { status: 529, type: 'overloaded_error' }, { status: 429, type: 'rate_limit_error' }, CREDIT, { net: 'ECONNREFUSED' }, { net: 'ENOTFOUND' }, { net: 'UND_ERR_CONNECT_TIMEOUT' }]) assert.equal(await spentAfter(step), 0, JSON.stringify(step));
});

test('쓴 양의 셈: 이어받기를 붙인 차례는 시도 기록을 모두 세고, 답을 쓰기 전의 거절은 값이 나가는 갈래만 센다', () => {
  const text = [{ type: 'text', text: '{}' }], run = (type, input_tokens, output_tokens) => ({ type, input_tokens, output_tokens });
  const handed = category => [{ type: 'fallback', trigger: { type: 'refusal', category } }, ...text];
  const first = run('message', 1000, 0), second = run('fallback_message', 1000, 100);
  // 맨 위 usage는 마지막 시도(답한 시도)의 것이다
  const used = (iterations, data = {}, relay = true) => usedTokens({ stop_reason: 'end_turn', content: text, ...data, usage: { ...iterations?.at?.(-1), iterations } }, relay);
  const refused = stop_details => ({ stop_reason: 'refusal', stop_details, content: [] });
  assert.equal(used([run('message', 1000, 100)]), 1500);
  // 보안 회사의 계획서: 첫 모델이 답을 쓰기 전에 거절한 것은 값이 나가지 않는다. 생물 갈래는 읽은 값이 나간다
  assert.equal(used([first, second], { content: handed('cyber') }), 1875);
  assert.equal(used([first, second], { content: handed('bio') }), 2875);
  // 쓰다가 거절한 것은 어느 갈래든 쓴 만큼 센다
  assert.equal(used([run('message', 1000, 10), second], { content: handed('cyber') }), 2925);
  // 거절이 이어지는 동안은 다음 모델로 바로 간다(fallback 조각 없이 시도 하나)
  assert.equal(used([second]), 1875);
  // 이어받을 모델이 없어 거절로 끝난 차례, 다음 모델로 바로 갔다가 거절된 차례
  assert.deepEqual(['cyber', 'frontier_llm'].map(category => used([first], refused({ category }))), [0, 1000]);
  assert.deepEqual(['cyber', 'bio'].map(category => used([run('fallback_message', 1000, 0)], refused({ category }))), [0, 1250]);
  // 두 모델이 모두 거절한 차례: 마지막 거절의 갈래는 stop_details에, 앞 거절의 갈래는 fallback 조각에 있다. 조각이 없으면 앞 거절은 읽은 만큼 센다
  const both = [first, run('fallback_message', 1000, 0)];
  assert.equal(used(both, { ...refused({ category: 'cyber' }), content: handed('bio').slice(0, 1) }), 1000);
  assert.equal(used(both, { ...refused({ category: 'bio' }), content: handed('cyber').slice(0, 1) }), 1250);
  assert.equal(used(both, refused({ category: 'cyber' })), 1000);
  // 값이 나가지 않는 갈래는 넷이다(갈래 이름이 null인 것도). 갈래가 빠졌거나 처음 보는 갈래면 읽은 만큼 센다
  const took = trigger => used([first, second], { content: [{ type: 'fallback', trigger }, ...text] });
  for (const category of [null, 'cyber', 'cryptanalysis', 'general_harms']) assert.deepEqual([used([first], refused({ category })), took({ category })], [0, 1875], String(category));
  for (const why of [undefined, null, {}, { category: 'new_area' }]) assert.deepEqual([used([first], refused(why)), took(why)], [1000, 2875], JSON.stringify(why));
  // 시도 기록이 없거나, 이어받은 답인데 두 모델 가운데 한쪽이라도 기록이 빠졌으면 쓴 양을 알 수 없다. 맨 위 usage로 대신하지 않는다
  const top = { input_tokens: 1000, output_tokens: 100 };
  for (const iterations of [undefined, null, [], {}]) for (const content of [text, handed('bio')]) assert.equal(usedTokens({ stop_reason: 'end_turn', content, usage: { ...top, iterations } }, true), null, JSON.stringify(iterations));
  for (const iterations of [[first], [second], [first, first], [second, first]]) assert.equal(used(iterations, { content: handed('bio') }), null, JSON.stringify(iterations));
  for (const broken of [{ type: 'message' }, null, { ...second, output_tokens: -1 }, { ...second, input_tokens: '1000' }]) assert.equal(used([first, broken]), null, JSON.stringify(broken));
  // 다른 모델로 바로 간 답은 시도의 종류로만 알 수 있다. 종류가 빠졌거나 처음 보는 종류면 몇 배로 셀지 모른다
  for (const type of [undefined, null, 'other', 'constructor']) assert.equal(used([{ ...second, type }]), null, String(type));
  // 이어받기를 붙이지 않은 차례는 맨 위 usage가 전부다
  const alone = data => usedTokens({ stop_reason: 'end_turn', content: text, usage: top, ...data }, false);
  assert.equal(alone(), 1500);
  assert.equal(alone({ stop_reason: 'max_tokens', content: [], usage: { input_tokens: 1000, output_tokens: 0 } }), 1000);
  assert.deepEqual(['cyber', 'bio', 'new_area'].map(category => alone({ ...refused({ category }), usage: { input_tokens: 1000, output_tokens: 0 } })), [0, 1000, 1000]);
  for (const relay of [true, false]) for (const data of [null, {}, { usage: null }, { usage: {} }, { usage: { input_tokens: 10 } }]) assert.equal(usedTokens(data, relay), null);
});

test('쓴 양의 셈: 시도 기록에서 칸 하나가 빠지거나 모르는 값이어도 실제로 쓴 양보다 적게 세지 않는다', () => {
  const text = { type: 'text', text: '{}' }, first = (n = 0) => ({ type: 'message', input_tokens: 1000, output_tokens: n }), next = (n = 0) => ({ type: 'fallback_message', input_tokens: 1000, output_tokens: n });
  const handed = category => ({ type: 'fallback', trigger: { type: 'refusal', category } }), answer = (iterations, ...content) => ({ stop_reason: 'end_turn', content: [...content, text], usage: { iterations } });
  const refused = (category, iterations, ...content) => ({ stop_reason: 'refusal', stop_details: { type: 'refusal', category }, content, usage: { iterations } });
  // 공급자가 낼 수 있는 답 모두와 실제로 쓴 양: 혼자 답함, 다른 모델로 바로 감, 이어받아 답함, 쓰다가 거절해 이어받음, 거절로 끝남 셋
  const answers = [[answer([first(100)]), 1500], [answer([next(100)]), 1875], [answer([first(10), next(100)], handed('cyber')), 2925],
    ...[['cyber', 0], ['bio', 1]].flatMap(([why, paid]) => [[answer([first(), next(100)], handed(why)), 1875 + 1000 * paid],
      [refused(why, [first()]), 1000 * paid], [refused(why, [next()]), 1250 * paid], [refused(why, [first(), next()], handed(why)), 2250 * paid]])];
  // 답의 모든 칸을 하나씩 빼거나 모르는 값으로 바꾼다
  const spots = (x, at = []) => (x && typeof x === 'object' ? Object.keys(x).flatMap(k => [[...at, k], ...spots(x[k], [...at, k])]) : []);
  let seen = 0;
  for (const [data, real] of answers) {
    assert.equal(usedTokens(data, true), real, JSON.stringify(data));
    for (const at of spots(data)) for (const how of ['빠짐', '모르는 값']) {
      const copy = structuredClone(data), key = at.at(-1), box = at.slice(0, -1).reduce((o, k) => o[k], copy);
      if (how === '모르는 값') box[key] = 'other'; else if (Array.isArray(box)) box.splice(Number(key), 1); else delete box[key];
      const got = usedTokens(copy, true);
      seen += 1;
      assert.ok(got === null || got >= real, `${at.join('.')} ${how}: ${got} < ${real} ${JSON.stringify(data)}`);
    }
  }
  assert.ok(seen > 200, String(seen));
});

test('첫 답 전에 끊는 표를 되풀이해도 계정 하나가 하루 몫을 넘겨 쓰지 못하고, 하루가 지나면 다시 열린다', async () => {
  let res;
  const s = setup({ fetchImpl: keyed(Array(40).fill('hang'), () => res.emit('close')).fetchImpl });
  let opened = 0, r;
  for (;;) {
    r = await s.call({ op: 'start', chars: 10 });
    if (r.status !== 200) break;
    opened++;
    while ((await s.call({ op: 'turn', ticket: r.ticket, prompt: '가'.repeat(60000), schema: SCHEMA }, { res: x => { res = x; } })).status === 502);
    assert.equal((await s.call({ op: 'finish', ticket: r.ticket, ok: false })).counted, false);
  }
  assert.equal(r.status, 429);
  assert.equal(r.error.code, 'DAILY_LIMIT');
  assert.equal(opened, 3);
  assert.ok(usage(s).shut.reduce((n, x) => n + x.spent, 0) <= SOLIO_BIZPLAN_LIMITS.dayTokens);
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 0, left: 3 });
  // 표는 연 뒤 40분까지 쓸 수 있어, 하루에 40분이 더 지나야 그 표가 쓴 양이 하루 몫에서 빠진다
  s.clock.t += 86400000 + 40 * 60000 - 1000;
  assert.equal((await s.call({ op: 'start', chars: 10 })).error.code, 'DAILY_LIMIT');
  s.clock.t += 2000;
  assert.equal((await s.call({ op: 'start', chars: 10 })).status, 200);
});

test('어느 24시간을 잘라 보아도 계정 하나가 쓴 양은 하루 선을 넘지 않는다: 표마다 늦게 쓰고 하루가 지나자마자 다시 여는 계정', async () => {
  for (const [input_tokens, line] of [[100000, SOLIO_BIZPLAN_LIMITS.dayTokens], [Math.floor(100000 * UNDER), LINE.day]]) {
    const spends = [], s = setup({ fetchImpl: async (url, init) => {
      const usage = { input_tokens, output_tokens: JSON.parse(init.body).max_tokens };
      spends.push([s.clock.t, usage.input_tokens + usage.output_tokens * 5]);
      return { ok: true, status: 200, json: async () => ({ stop_reason: 'max_tokens', usage: usageFor(init, usage), content: [] }) };
    }, read: () => 100000 });
    // 10분마다 새 표를 열어 보고, 열리면 만료 직전까지 기다렸다가 쓸 수 있는 만큼 쓴다
    for (let i = 0; i < 6 * 24 * 4; i++) {
      const st = await s.call({ op: 'start', chars: 10 });
      s.clock.t += 10 * 60000;
      if (st.status !== 200) { assert.equal(st.error.code, 'DAILY_LIMIT'); continue; }
      s.clock.t += 29 * 60000;
      while (usage(s).open && !usage(s).open.short) await turnOf(s, st.ticket);
    }
    assert.ok(spends.length > 12);
    for (const [from] of spends) assert.ok(spends.reduce((n, [at, x]) => n + (at >= from && at < from + 86400000 ? x : 0), 0) <= line);
  }
});

test('쓴 양을 적지 않던 앞 판의 표는 하루 몫을 다 쓴 것으로 본다: 오늘 연 계정은 내일 열리고, 열린 채 넘어온 표는 되돌린다', async () => {
  const clock = { t: Date.parse('2026-12-16T12:00:00Z') }, ago = h => new Date(clock.t - h * 3600000).toISOString();
  const id = n => `0000000${n}-0000-4000-8000-000000000000`, old = n => ({ id: id(n), charged: false, broke: false, hurt: false, counted: false, done: true });
  const open = { id: id(9), exp: clock.t + 1800000, boot: 'before', charged: true, failed: false, failMark: 0, down: false, answers: 2, fails: 0, turns: 2, chars: 60000, live: [] };
  const start = async row => {
    const store = memoryStore();
    store.put('solioBizplanUsage', ALICE, { used: 0, refunds: 0, at: [], ...row });
    return (await setup({ store, clock }).call({ op: 'start', chars: 10 })).status;
  };
  assert.equal(await start({ starts: [ago(1)], shut: [old(1)] }), 429);
  assert.equal(await start({ starts: [ago(24.6)], shut: [old(1)] }), 429);
  assert.equal(await start({ starts: [ago(26), ago(25), ago(24.7)], shut: [old(1), old(2), old(3)] }), 200);
  // 하루 몫에 표 하나의 몫이 통째로 남아 있어야 열린다
  assert.equal(await start({ starts: [ago(2), ago(1)], shut: [{ ...old(1), spent: 420000 }, { ...old(2), spent: 420000 }] }), 200);
  assert.equal(await start({ starts: [ago(2), ago(1)], shut: [{ ...old(1), spent: 420000 }, { ...old(2), spent: 420001 }] }), 429);
  // 하루 안에 다른 표를 새 판에서 열었어도 앞 판의 표가 하루를 벗어나기 전에는 열리지 않는다
  assert.equal(await start({ starts: [ago(5), ago(1)], shut: [old(1), { ...old(2), spent: 0 }] }), 429);
  // 닫힌 표는 여덟 개만 남는다. 남아 있지 않은 표는 표 하나의 몫을 다 쓴 것으로 본다
  assert.equal(await start({ starts: [ago(3), ago(2), ago(1)], shut: [] }), 429);
  assert.equal(await start({ starts: [ago(2), ago(1)], shut: [] }), 200);
  const store = memoryStore();
  store.put('solioBizplanUsage', ALICE, { used: 1, refunds: 0, at: [ago(0.1)], starts: [ago(0.2)], open });
  const api = scripted(['ok']), s = setup({ store, clock, fetchImpl: api.fetchImpl });
  assert.equal((await turnOf(s, id(9))).error.code, 'PROVIDER');
  assert.equal(api.calls.length, 0);
  assert.deepEqual((await s.call({ op: 'finish', ticket: id(9), ok: false })).free, { limit: 3, used: 0, left: 3 });
  assert.equal((await s.call({ op: 'start', chars: 10 })).error.code, 'DAILY_LIMIT');
});

test('예약이나 몫 잡기를 적지 못하면 공급자를 부르지 않고, 정산을 적지 못하면 답을 주지 않으며(서버 쪽 실패), 되돌림을 적지 못하면 같은 표로 다시 닫는다', async () => {
  const c = counted([2000], ['ok', 'ok', 500]), store = memoryStore(), s = setup({ store, raw: c.raw });
  const st = await s.call({ op: 'start', chars: PLAN.length });
  // 첫 거래는 예약, 둘째는 몫 잡기, 셋째는 정산이다. 예약을 적지 못하면 세는 길도 부르지 않는다
  for (const [nth, counts, asks, spent] of [[1, 0, 0, 0], [2, 1, 0, 0], [3, 2, 1, 0]]) {
    store.breakIn = nth;
    const r = await turnOf(s, st.ticket);
    assert.deepEqual([r.status, r.value], [503, undefined], String(nth));
    assert.deepEqual([c.tries.length, c.calls.length], [counts, asks], String(nth));
    if (nth < 3) assert.equal(usage(s).open.spent, spent, String(nth));
  }
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 0, left: 3 });
  // 정산을 적지 못한 차례는 잡아 둔 양을 쓴 채로 남는다
  const held = Math.ceil((2000 * 1.025 + 16000 * 5) * 2.25);
  assert.equal(usage(s).open.spent, held);
  assert.equal((await turnOf(s, st.ticket)).status, 200);
  assert.deepEqual([usage(s).open.fails, usage(s).open.spent], [2, held + 200], '끝을 적지 못한 두 차례는 서버 쪽 실패로 센다');
  assert.equal((await turnOf(s, st.ticket)).status, 502);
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
  // 두 차례가 함께 돌다 서버가 다시 떴으면 둘 다 실패로 센다
  const res = [], pair = setup({ store, clock, fetchImpl: scripted(['hang', 'hang']).fetchImpl }), t4 = await pair.call({ op: 'start', chars: 10 });
  const both = [0, 1].map(i => pair.call({ op: 'turn', ticket: t4.ticket, prompt: 'x', schema: SCHEMA }, { res: r => { res[i] = r; } }));
  await new Promise(r => setImmediate(r));
  const next = setup({ store, clock });
  assert.equal((await next.call({ op: 'turn', ticket: t4.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  assert.deepEqual([usage(next).open.fails, usage(next).open.answers, usage(next).open.live], [2, 1, []]);
  for (const r of res) r.emit('close');
  assert.deepEqual((await Promise.all(both)).map(r => r.error.code), ['TICKET_GONE', 'TICKET_GONE']);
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
    solioBizplanEnv: KEY, solioBizplanFetch: counting(api.fetchImpl), clock: () => new Date(stamp).toISOString() });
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
