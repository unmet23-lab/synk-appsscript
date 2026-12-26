import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { setImmediate as tick } from 'node:timers/promises';
import { Duplex } from 'node:stream';
import { createSolioWork, openHash, SOLIO_WORK_PATH } from './solio-work.mjs';
import { SOLIO_PLANS, SOLIO_READ, SOLIO_WORK_LIMITS } from './solio-plans.mjs';
import { slotAt, spreadMs, periodKey, resumeAt, nextAt } from './solio-work-time.mjs';
import { holdTokens, requestBytes, usedTokens } from './solio-work-models.mjs';
import { renderJob, sealPack } from './solio-work-pack.mjs';
import { createNativeBearerIdentity, NATIVE_ENTRY_IDENTITY } from './entry-destinations.mjs';

const USER = 'aaaa1111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222';
const OPEN = 'open-to-every-synk-member';
const PACK_KEY = randomBytes(32).toString('base64');
const KEYS = { SOLIO_WORK_OPEN: OPEN, SOLIO_WORK_PACK_KEY: PACK_KEY, SOLIO_WORK_OPENAI_API_KEY: 'key-one-private',
  SOLIO_WORK_DEEPSEEK_API_KEY: 'key-two-private', SOLIO_WORK_ANTHROPIC_API_KEY: 'key-three-private' };
const job = { quota: 'run', models: ['haiku', 'luna', 'deepseek'], system: 'system-private', user: 'user-private{{today}}|{{store}}|{{doc}}',
  input: { store: 80, doc: 100 }, out: 100, effort: { luna: 'low', haiku: 'low' },
  schema: { type: 'object', additionalProperties: false, properties: { x: { type: 'string' } }, required: ['x'] },
  check: { kind: 'text', plain: ['x'], must: ['x'], lens: { x: 30 } } };
const pack = { v: 1, jobs: { n1: job, n2: { ...job, quota: 'draft' }, n3: { ...job, quota: 'reply' }, n4: { ...job, quota: 'fix' },
  n5: { ...job, quota: 'polish' }, n6: { ...job, input: { store: 50, rows: { max: 2, chars: 20 } }, user: '{{rows}}',
    check: { kind: 'rows', list: 'a', index: 'i', max: 1 }, schema: { type: 'object', additionalProperties: false, required: ['a'],
      properties: { a: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['i'], properties: { i: { type: 'integer' } } } } } } } } };
const sealed = sealPack(pack, PACK_KEY);
const kst = date => Date.parse(date + '+09:00');
const iso = at => new Date(at).toISOString();
const day = '2026-12-16', initial = kst(day + 'T09:30'), spread = spreadMs(USER);
const STATUS = { version: 1, op: 'status', level: 1 };
const ASK = { ...STATUS, op: 'ask', slot: '2026-12-14T07', job: 'n1', store: 'store-private', doc: 'doc-private' };
const DONE = { ...STATUS, op: 'done', slot: ASK.slot, result: 'ok', rows: 2 };
const answer = { x: 'answer-private' };
const rendered = renderJob(job, ASK, day);
const hold = holdTokens('luna', initial, requestBytes('luna', rendered), job.out);
const deepHold = holdTokens('deepseek', initial, requestBytes('deepseek', rendered), job.out);
const haikuHold = holdTokens('haiku', initial, requestBytes('haiku', rendered), job.out);

function memoryStore() {
  let rows = new Map();
  const store = {
    breakIn: 0,
    dump: () => JSON.stringify([...rows]),
    get: (k, id) => structuredClone(rows.get(k + '/' + id) ?? null),
    put: (k, id, v) => rows.set(k + '/' + id, structuredClone(v)),
    transaction(fn) {
      const saved = structuredClone(rows);
      try {
        const result = fn();
        if (store.breakIn && --store.breakIn === 0) throw new Error('SQLITE_BUSY');
        return result;
      } catch (error) { rows = saved; throw error; }
    },
  };
  return store;
}

const response = (data, status = 200) => ({ ok: status === 200, status, json: async () => data });
const failed = (status = 500, type = 'api_error') => response({ error: { type } }, status);
function success(model, value = answer, changes = {}) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (model === 'luna') return response({ status: 'completed', output: [{ content: [{ type: 'output_text', text }] }],
    usage: { input_tokens: 10, input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 }, output_tokens: 2 }, ...changes });
  if (model === 'deepseek') return response({ choices: [{ finish_reason: 'stop', message: { content: text } }],
    usage: { prompt_tokens: 10, completion_tokens: 2 }, ...changes });
  return response({ stop_reason: 'end_turn', content: [{ type: 'text', text }],
    usage: { input_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 2 }, ...changes });
}

function setup({ env = { ...KEYS }, store = memoryStore(), plan = 'free', clock = { t: initial }, fetch = success, ...options } = {}) {
  const calls = [], logs = [];
  let reads = 0;
  const handler = createSolioWork({
    store, env, pack: sealed, now: () => clock.t, identity: async () => USER.toUpperCase(), planOf: () => plan,
    body: async (req, opts) => {
      reads++;
      assert.deepEqual(opts, { maxBytes: 131072, maxChars: 100000 });
      return req.input;
    },
    send: (res, status, value) => { res.output = { status, ...value }; res.writableEnded = true; },
    log: event => logs.push(event),
    fetchImpl: async (url, init) => {
      const model = url.includes('openai') ? 'luna' : url.includes('deepseek') ? 'deepseek' : 'haiku';
      calls.push(model);
      return fetch === success ? success(model) : fetch(model, init, calls.length);
    },
    ...options,
  });
  const call = async (input, { method = 'POST', type = 'application/json', search = '', res = new EventEmitter(), ip = '127.0.0.1' } = {}) => {
    const req = { method, headers: { 'content-type': type }, input, socket: { remoteAddress: ip } };
    assert.equal(await handler(req, res, new URL('https://company.example.test' + SOLIO_WORK_PATH + search)), true);
    return res.output;
  };
  const row = () => store.get('solioWork', USER);
  const daily = (d = day) => store.get('solioWorkDay', d);
  const seed = (quota, n, t = 0) => {
    const cell = { [quota]: { n, t, by: {} } };
    store.put('solioWork', USER, { v: 1, days: { [day]: cell }, months: { '2026-12': cell } });
  };
  return { handler, call, row, daily, calls, logs, env, store, seed, clock, reads: () => reads };
}

// 오류 답에도 판과 서버 시각을 함께 보낸다.
function errorOf(result, status, code, retryable = false) {
  assert.match(String(result?.now), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.deepEqual(result, { status, version: 1, now: result.now, error: { code, retryable } });
}

test('요금제 표의 모든 층과 상한을 얼려 둔다', () => {
  function frozen(value) {
    assert.ok(Object.isFrozen(value));
    for (const x of Object.values(value)) if (x && typeof x === 'object') frozen(x);
  }
  frozen(SOLIO_PLANS);
  frozen(SOLIO_READ);
  frozen(SOLIO_WORK_LIMITS);
});

test('다른 길은 넘기고 멈춤, 방법, 본문 꼴, 로그인 순으로 확인한다', async () => {
  const s = setup({ identity: createNativeBearerIdentity({ customerConfig: null }) });
  assert.equal(await s.handler({}, {}, { pathname: '/' }), false);
  errorOf(await setup({ stopping: () => true }).call(STATUS, { method: 'GET' }), 503, 'TEMPORARY_UNAVAILABLE', true);
  errorOf(await s.call(STATUS, { method: 'GET' }), 405, 'METHOD_NOT_ALLOWED');
  errorOf(await s.call(STATUS, { search: '?x' }), 400, 'INVALID_INPUT');
  errorOf(await s.call(STATUS, { type: 'text/plain' }), 400, 'INVALID_INPUT');
  errorOf(await s.call(ASK), 401, 'AUTH_REQUIRED');
  assert.equal(s.reads(), 0);
  assert.equal(s.row(), null);
});

test('주소와 로그인한 계정의 시도 횟수는 각각 1분 동안 센다', async () => {
  const s = setup({ limits: { perMinute: 1 } });
  assert.equal((await s.call(STATUS)).status, 200);
  errorOf(await s.call(ASK, { ip: '127.0.0.2' }), 429, 'RATE_LIMITED', true);
  assert.equal(s.reads(), 1);
  s.clock.t += 60000;
  assert.equal((await s.call(STATUS)).status, 200);
  const a = setup({ identity: createNativeBearerIdentity({ customerConfig: null }) });
  for (let i = 0; i < 120; i++) assert.equal((await a.call(STATUS)).status, 401);
  errorOf(await a.call(STATUS), 429, 'RATE_LIMITED', true);
});

test('요청마다 판과 허용된 칸, 종류, 길이를 확인한다', async () => {
  const s = setup();
  for (const input of [null, [], {}, { op: 'status', level: 1 }, { ...STATUS, version: 2 }, { ...STATUS, level: 0 },
    { ...STATUS, more: null }, { ...STATUS, op: 'x' }, { ...ASK, rows: [] }, { ...ASK, task: '12345678' }, { ...ASK, user: 'x' },
    { ...ASK, job: 'constructor' }, { ...ASK, store: ' ' }, { ...ASK, doc: 1 }, { ...DONE, rows: 31 }, { ...DONE, rows: 1.5 },
    { ...DONE, result: 'x' }, { ...DONE, job: 'n1' }]) errorOf(await s.call(input), 400, 'INVALID_INPUT');
  errorOf(await s.call({ ...ASK, doc: 'x'.repeat(101) }), 413, 'TOO_LONG');
  errorOf(await setup({ body: () => { throw { status: 413 }; } }).call(ASK), 413, 'TOO_LONG');
  assert.equal(s.row(), null);
  assert.deepEqual(s.calls, []);
});

test('열림 값과 해시를 매번 다시 본다. 상태만 읽을 때 장부가 생기지 않는다', async () => {
  const s = setup();
  delete s.env.SOLIO_WORK_OPEN;
  assert.equal(openHash(USER.toUpperCase()), createHash('sha256').update('solio-work/' + USER).digest('hex').slice(0, 32));
  for (const value of [undefined, '', OPEN + ' ', openHash(OTHER)]) {
    s.env.SOLIO_WORK_OPEN = value;
    assert.deepEqual(await s.call(STATUS), { status: 200, version: 1, now: iso(initial), open: false });
    errorOf(await s.call(ASK), 403, 'CLOSED');
    errorOf(await s.call(DONE), 403, 'CLOSED');
  }
  s.env.SOLIO_WORK_OPEN = openHash(OTHER) + '.' + openHash(USER);
  assert.equal((await s.call(STATUS)).open, true);
  assert.equal(s.row(), null);
  assert.equal((await s.call(ASK)).ok, true);
  s.env.SOLIO_WORK_OPEN = openHash(OTHER);
  for (const name of ['_2', '_3', '_4', '_5']) {
    s.env['SOLIO_WORK_OPEN' + name] = OPEN;
    assert.equal((await s.call(STATUS)).open, name !== '_5', name);
    delete s.env['SOLIO_WORK_OPEN' + name];
  }
  s.env.SOLIO_WORK_OPEN = '';
  errorOf(await s.call(ASK), 403, 'CLOSED');
  s.env.SOLIO_WORK_OPEN = OPEN;
  assert.equal((await s.call(STATUS)).open, true);
});

test('꾸러미가 없거나 잘못되었거나 열쇠가 없으면 열리지 않는다', async () => {
  for (const options of [{ env: { SOLIO_WORK_OPEN: OPEN } }, { pack: null }, { pack: { v: 2 } }]) {
    const s = setup(options);
    assert.equal((await s.call(STATUS)).open, false);
    errorOf(await s.call(ASK), 503, 'NOT_CONFIGURED');
    errorOf(await s.call(DONE), 503, 'NOT_CONFIGURED');
  }
});

test('알 수 없는 요금제는 무료로 보고 세기를 낮춰 회차와 사용량에 반영한다', async () => {
  const s = setup({ plan: 'constructor' });
  const status = await s.call({ ...STATUS, level: 3 });
  assert.deepEqual(status, { status: 200, version: 1, now: iso(initial), open: true, plan: 'free', top: 1, level: 1,
    slot: ASK.slot, next: iso(kst('2026-12-21T07:00') + spread), run: { per: 'week', limit: 45, used: 0 }, use: { pct: 17 } });
  errorOf(await s.call({ ...ASK, job: 'n3' }), 403, 'NOT_IN_PLAN');
  const result = await s.call({ ...ASK, level: 3 });
  assert.deepEqual(result, { status: 200, version: 1, now: iso(initial), ok: true, answer, run: { per: 'week', limit: 45, used: 1 } });
  assert.equal(s.row().runs[0].level, 1);
  assert.equal(s.row().days[day].run.by['1:luna'].n, 1);
  assert.equal((await setup({ plan: 'basic' }).call({ ...STATUS, level: 3 })).level, 2);
});

test('이번 달 포함된 양은 이 세기로 끝낸 최근 열 번의 평균으로 남은 회차를 셈하고, 세기를 바꿔 물으면 그 세기로 다시 센다', async () => {
  const s = setup({ plan: 'ultra' });
  const runs = [];
  // 세기 2로 끝낸 회차 열두 번 가운데 앞의 둘은 최근 열 번 밖이다. 끝내지 않은 회차와 세기 3의 두 번은 평균에 넣지 않는다.
  // 최근 열 번은 오래된 것부터 40,000씩 줄어 평균이 200,000이다. 최근 k번(k는 열 이하)의 평균은 20,000 × k라, 아홉 번으로 세면 20%,
  // 네 번이면 14%처럼 몇 번을 세느냐에 따라 반올림한 값도 모두 달라진다. 열한 번이면 25%, 열두 번 모두로 세면 28%가 된다
  const recent = [380000, 340000, 300000, 260000, 220000, 180000, 140000, 100000, 60000, 20000];
  for (let i = 1; i <= 12; i++) runs.push({ slot: '2026-12-' + String(i).padStart(2, '0') + 'T23', level: 2, at: 1, t: i <= 2 ? 900000 : recent[i - 3], end: 2 });
  runs.push({ slot: '2026-12-13T23', level: 2, at: 1, t: 5000000, end: 0 });
  runs.push({ slot: '2026-12-14T07', level: 3, at: 1, t: 1, end: 2 }, { slot: '2026-12-14T13', level: 3, at: 1, t: 1, end: 2 });
  // 지난달(11월)에 쓴 양은 이번 달 비율에 넣지 않는다
  const months = { '2026-11': { run: { n: 0, t: 9000000, by: {} } }, '2026-12': { run: { n: 0, t: 2845800, by: {} } } };
  s.store.put('solioWork', USER, { v: 1, days: {}, months, runs });
  // 세기 2: (2,845,800 + 남은 16번 × 200,000) ÷ (918,000 × 31) = 21%
  assert.equal((await s.call({ ...STATUS, level: 2 })).use.pct, 21);
  // 세기 3은 끝낸 회차가 둘뿐이라 기준값으로 센다: (2,845,800 + 47 × 102,000) ÷ 28,458,000 = 27%
  assert.equal((await s.call({ ...STATUS, level: 3 })).use.pct, 27);
  // 세기 3을 한 번 더 끝내 정확히 세 번이 되면 기준값 대신 세 번의 평균(300,000)으로 센다: (2,845,800 + 47 × 300,000) ÷ 28,458,000 = 60%
  runs.push({ slot: '2026-12-15T07', level: 3, at: 1, t: 899998, end: 2 });
  s.store.put('solioWork', USER, { ...s.store.get('solioWork', USER), runs });
  assert.equal((await s.call({ ...STATUS, level: 3 })).use.pct, 60);
  // 무료는 한 주 상한 × 그달 월요일 수로 나눈다: 2 × 102,000 ÷ (306,000 × 4) = 17%
  assert.equal((await setup().call({ ...STATUS, level: 3 })).use.pct, 17);
});

test('지난 회차와 미래의 회차를 거절하고 시작한 회차는 하루 안에 이어받는다', async () => {
  const s = setup({ plan: 'ultra' });
  const slot = day + 'T07', input = { ...ASK, level: 3, slot };
  errorOf(await s.call({ ...input, slot: '2026-12-15T23' }), 409, 'STALE', true);
  errorOf(await s.call({ ...input, slot: day + 'T13' }), 409, 'STALE', true);
  assert.equal((await s.call(input)).ok, true);
  s.clock.t += 86400000 - 1;
  assert.equal((await s.call(input)).ok, true);
  s.clock.t++;
  errorOf(await s.call(input), 409, 'STALE', true);
  assert.equal(s.row().runs.length, 1);
  assert.equal(s.row().runs[0].asks, 2);
});

test('첫 요청이 끝 알림이어도 회차가 남고 마지막 결과로 고친다', async () => {
  const s = setup();
  assert.equal((await s.call({ ...DONE, rows: 0, result: 'none' })).ok, true);
  assert.deepEqual(s.row().runs, [{ at: initial, slot: ASK.slot, level: 1, end: initial, asks: 0, calls: 0, t: 0, result: 'none', rows: 0 }]);
  s.clock.t += 1000;
  await s.call(ASK);
  await s.call({ ...DONE, rows: 30, result: 'later' });
  assert.deepEqual(s.row().runs, [{ at: initial, slot: ASK.slot, level: 1, end: initial + 1000, asks: 1, calls: 1, t: 20, result: 'later', rows: 30 }]);
});

test('회차에서 45번을 다 쓰면 다른 몫이 남아도 더 보내지 않고 다음 회차 때를 알린다', async () => {
  const s = setup({ plan: 'ultra' });
  const input = { ...ASK, level: 3, slot: day + 'T07' };
  for (let i = 0; i < 45; i++) assert.equal((await s.call(input)).ok, true);
  const result = await s.call(input);
  assert.equal(result.ok, false);
  assert.equal(result.later, iso(nextAt(3, initial, spread)));
  assert.equal(result.later, iso(kst(day + 'T13:00') + spread));
  assert.deepEqual(result.run, { per: 'day', limit: 135, used: 45 });
  assert.equal(s.calls.length, 45);
  assert.equal(s.row().runs[0].t, 900);
});

test('무료는 월요일부터 합치고 다음 월요일 자정에 새로 센다', async () => {
  const s = setup();
  s.store.put('solioWork', USER, { days: { '2026-12-13': { run: { n: 5 } }, '2026-12-14': { run: { n: 44 } } } });
  assert.equal((await s.call(STATUS)).run.used, 44);
  assert.equal((await s.call(ASK)).run.used, 45);
  s.clock.t = kst('2026-12-20T23:59');
  const capped = await s.call(ASK);
  assert.equal(capped.ok, false);
  assert.equal(capped.later, iso(kst('2026-12-21T07:00') + spread));
  s.clock.t += 60000;
  assert.equal((await s.call(STATUS)).run.used, 0);
  assert.equal((await s.call(ASK)).run.used, 1);
});

test('사용량과 이번 예약의 합이 선에 닿으면 허락하고 넘으면 거절한다', async () => {
  const s = setup();
  s.seed('run', 0, 306000 - hold);
  assert.equal((await s.call(ASK)).ok, true);
  const capped = await s.call(ASK);
  assert.equal(capped.ok, false);
  assert.equal(capped.later, iso(resumeAt('week', initial, spread)));
  assert.equal(s.row().days[day].run.t, 306000 - hold + 20);
  assert.equal(s.daily().calls, 1);
});

test('다음 모델의 예약이 안 들어가면 앞 시도만 정산하고 횟수는 돌려준다', async () => {
  const s = setup({ fetch: model => success(model, 'x') });
  s.seed('run', 5, 306000 - deepHold);
  const result = await s.call(ASK);
  assert.equal(result.ok, false);
  assert.equal(result.run.used, 5);
  assert.equal(result.later, iso(resumeAt('week', initial, spread)));
  assert.deepEqual(s.calls, ['luna']);
  assert.equal(s.row().runs[0].t, 20);
  assert.equal(s.row().days[day].run.t, 306000 - deepHold + 20);
  assert.deepEqual(s.row().open, {});
});

test('한 달 몫의 선에 닿으면 다음 달 아침을 알리고 날짜가 바뀌면 새로 센다', async () => {
  const s = setup({ plan: 'basic' });
  s.seed('reply', 999, 1000000);
  const input = { ...ASK, job: 'n3' };
  assert.equal((await s.call(input)).ok, true);
  assert.equal(s.row().runs[0].t, 0);
  assert.equal((await s.call(input)).later, iso(kst('2027-01-01T07:00') + spread));
  s.clock.t = kst('2027-01-01T00:00');
  assert.equal((await s.call({ ...input, slot: slotAt(1, s.clock.t, spread) })).ok, true);
  assert.equal(s.row().months['2027-01'].reply.n, 1);
  assert.equal(s.row().months['2026-12'].reply.n, 1000);
});

test('작업 번호를 확인하고 같은 달에는 한 번만 센다. 다음 달이면 같은 번호를 다시 센다', async () => {
  const s = setup({ plan: 'basic' });
  const input = { ...ASK, job: 'n2' };
  for (const task of [null, '123', 'a'.repeat(41), 'abcdefgh ', 'a!234567']) errorOf(await s.call({ ...input, task }), 400, 'INVALID_INPUT');
  errorOf(await s.call(input), 400, 'INVALID_INPUT');
  for (const task of ['task0001', 'task0002', 'task0003', 'task0001']) assert.equal((await s.call({ ...input, task })).ok, true);
  assert.equal(s.row().months['2026-12'].draft.n, 3);
  assert.equal(s.row().months['2026-12'].draft.t, 80);
  assert.equal((await s.call({ ...input, task: 'task0004' })).ok, false);
  s.clock.t = kst('2027-01-01T00:00');
  assert.equal((await s.call({ ...input, slot: slotAt(1, s.clock.t, spread), task: 'task0001' })).ok, true);
  assert.equal(s.row().months['2027-01'].draft.n, 1);
});

test('첫 요청이 모두 실패한 번호는 지우고 성공한 번호는 실패해도 남긴다', async () => {
  let fail = true;
  const s = setup({ plan: 'basic', fetch: model => fail ? failed() : success(model) });
  const input = { ...ASK, job: 'n4', task: 'task0001' };
  errorOf(await s.call(input), 502, 'PROVIDER', true);
  assert.deepEqual(s.row().tasks, {});
  assert.equal(s.row().months['2026-12'].fix.n, 0);
  fail = false;
  assert.equal((await s.call(input)).ok, true);
  fail = true;
  errorOf(await s.call(input), 502, 'PROVIDER', true);
  assert.equal(s.row().tasks.task0001.quota, 'fix');
  assert.equal(s.row().months['2026-12'].fix.n, 1);
});

test('같은 작업이 겹쳐 나중에 잡은 요청만 성공해도 횟수가 남는다', async () => {
  for (const first of [true, false]) {
    const gate = Promise.withResolvers();
    const s = setup({ plan: 'basic', fetch: async (model, _, n) => {
      if (n === 1 && !first || n === 2 && first) await gate.promise;
      return n === 2 ? success(model) : failed();
    } });
    const input = { ...ASK, job: 'n2', task: 'task0001' };
    const a = s.call(input), b = s.call(input);
    await tick();
    gate.resolve();
    const results = await Promise.all([a, b]);
    assert.equal(results[0].status, 502);
    assert.equal(results[1].ok, true);
    assert.equal(s.row().months['2026-12'].draft.n, 1);
    assert.equal(s.row().tasks.task0001.quota, 'draft');
  }
});

test('말일 밤에 잡아 다음 달에 끝난 글은 처음 잡은 날과 달에 남는다', async () => {
  const clock = { t: kst('2026-12-31T23:59:59') };
  const s = setup({ plan: 'basic', clock, fetch: model => { clock.t += 2000; return success(model); } });
  const result = await s.call({ ...ASK, slot: slotAt(1, clock.t, spread) });
  assert.equal(result.run.used, 0);
  const row = s.row();
  assert.equal(row.days['2026-12-31'].run.t, 20);
  assert.deepEqual(row.days['2026-12-31'], row.months['2026-12']);
  assert.equal(row.months['2027-01'], undefined);
  assert.equal(s.daily('2026-12-31').calls, 1);
});

test('셋이 겹치면 세 번째는 기다린다. 상태는 진행 중인 횟수를 포함한다', async () => {
  const gate = Promise.withResolvers();
  const s = setup({ fetch: async model => { await gate.promise; return success(model); } });
  const a = s.call(ASK), b = s.call(ASK);
  await tick();
  assert.equal((await s.call(STATUS)).run.used, 2);
  errorOf(await s.call(ASK), 409, 'BUSY', true);
  assert.equal(s.calls.length, 2);
  gate.resolve();
  await Promise.all([a, b]);
  assert.equal(s.row().runs[0].t, 40);
  assert.deepEqual(s.row().open, {});
});

test('다른 예약이 앞서 쓴 양과 다음 시도에 잡은 양을 모두 고려한다', async () => {
  const gate = Promise.withResolvers();
  const s = setup({ fetch: async model => {
    if (model === 'luna') return success(model, 'x');
    await gate.promise;
    return success(model);
  } });
  s.seed('run', 0, 306000 - deepHold - hold - 19);
  const pending = s.call(ASK);
  await tick();
  const [o] = Object.values(s.row().open);
  assert.equal(o.spent, 20);
  assert.equal(o.hold, deepHold);
  assert.equal((await s.call(ASK)).ok, false);
  gate.resolve();
  assert.equal((await pending).ok, true);
  assert.equal(s.row().runs[0].t, 50);
});

test('예약 거래가 실패하면 보내지 않고 정산 거래가 한 번 실패해도 한 번만 센다', async () => {
  const s = setup();
  s.store.breakIn = 1;
  errorOf(await s.call(ASK), 503, 'TEMPORARY_UNAVAILABLE', true);
  assert.equal(s.calls.length, 0);
  assert.equal(s.daily(), null);
  s.store.breakIn = 2;
  assert.equal((await s.call(ASK)).ok, true);
  assert.equal(s.row().days[day].run.n, 1);
  assert.equal(s.row().days[day].run.t, 20);
  assert.deepEqual(s.row().open, {});
  const f = setup({ fetch: () => failed() });
  f.store.breakIn = 4;
  errorOf(await f.call(ASK), 502, 'PROVIDER', true);
  assert.equal(f.row().days[day].run.n, 0);
});

test('서버가 다시 뜨면 끝을 못 적은 예약은 상태에서만 먼저 빼고 다음 쓰기에서 정리한다', async () => {
  const gate = Promise.withResolvers();
  const s = setup({ fetch: async model => {
    if (model === 'luna') return success(model, 'x');
    await gate.promise;
    return success(model);
  } });
  const pending = s.call(ASK);
  await tick();
  const next = setup({ store: s.store });
  const before = s.store.dump();
  assert.equal((await next.call(STATUS)).run.used, 0);
  assert.equal(s.store.dump(), before);
  await next.call(DONE);
  const row = next.row();
  assert.deepEqual(row.open, {});
  assert.equal(row.days[day].run.n, 0);
  assert.equal(row.days[day].run.t, 20 + deepHold);
  assert.equal(row.runs[0].t, 20 + deepHold);
  gate.resolve();
  await pending;
  assert.deepEqual(next.row(), row);
});

test('정산이 계속 실패하면 다음 쓰기에서 이 서버가 놓친 예약을 정리한다', async () => {
  const store = memoryStore(), transaction = store.transaction;
  const s = setup({ store, fetch: model => {
    store.transaction = () => { throw new Error('store-private'); };
    return success(model);
  } });
  errorOf(await s.call(ASK), 503, 'TEMPORARY_UNAVAILABLE', true);
  store.transaction = transaction;
  assert.equal((await s.call(STATUS)).run.used, 0);
  await s.call(DONE);
  assert.equal(s.row().runs[0].t, hold);
  assert.equal(s.row().days[day].run.n, 0);
});

test('오래된 예약은 같은 서버에서도 정리한다', async () => {
  const gate = Promise.withResolvers();
  const s = setup({ fetch: async model => { await gate.promise; return success(model); } });
  const pending = s.call(ASK);
  await tick();
  s.clock.t += 600000;
  assert.equal((await s.call(STATUS)).run.used, 0);
  await s.call(DONE);
  gate.resolve();
  await pending;
  assert.equal(s.row().runs[0].t, hold);
  assert.deepEqual(s.row().open, {});
});

test('장부를 읽을 때 모르는 칸과 잘못된 수를 버리고 쓸 때 보관 범위를 지킨다', async () => {
  const s = setup({ plan: 'basic', limits: { keepRuns: 1, keepTasks: 1 } });
  s.store.put('solioWork', USER, { garbage: 'x', days: { bad: {}, '2026-01-01': {}, [day]: { other: {}, run: { n: '2', t: -1,
    by: { '1:haiku': { in: -1, bad: 1 }, '2:other': {} } } } }, months: { '2020-01': {} }, runs: [null, { slot: '2026-12-07T07', level: 1 }],
    tasks: { task0001: { quota: 'draft', month: '2026-11' } }, open: { bad: {} } });
  assert.equal((await s.call(STATUS)).run.used, 0);
  await s.call({ ...ASK, job: 'n2', task: 'task0002' });
  const row = s.row();
  assert.deepEqual(Object.keys(row.days), [day]);
  assert.deepEqual(Object.keys(row.months), ['2026-12']);
  assert.deepEqual(Object.keys(row.tasks), ['task0002']);
  assert.equal(row.runs.length, 1);
  assert.equal(row.garbage, undefined);
  assert.deepEqual(row.days[day].run, { n: 0, t: 0, by: { '1:haiku': { n: 0, in: 0, cw: 0, cr: 0, out: 0, lost: 0 } } });
});

test('거절한 열쇠 다음에 새 열쇠를 쓰고 한 시간 뒤 다시 처음 것을 쓴다', async () => {
  const seen = [], env = { ...KEYS, SOLIO_WORK_OPENAI_API_KEY_2: 'key-four-private' };
  const s = setup({ env, fetch: (model, init, n) => {
    seen.push(init.headers.authorization);
    return n === 1 ? failed(401) : success(model);
  } });
  assert.equal((await s.call(ASK)).ok, true);
  await s.call(ASK);
  s.clock.t += 3600000;
  await s.call(ASK);
  assert.deepEqual(seen, ['Bearer key-one-private', 'Bearer key-four-private', 'Bearer key-four-private', 'Bearer key-one-private']);
  assert.equal(s.daily().calls, 4);
  assert.equal(s.row().days[day].run.n, 3);
  assert.equal(s.row().days[day].run.t, 60);
});

test('하루 선에는 실패와 열쇠 교체도 포함하고 절반에 닿을 때 하루 한 번만 알린다', async () => {
  const s = setup({ env: { ...KEYS, SOLIO_WORK_OPENAI_API_KEY_2: 'key-four-private' }, limits: { callsPerDay: 4 },
    fetch: (model, init, n) => n === 1 ? failed(403) : n === 2 ? failed(429) : success(model) });
  assert.equal((await s.call(ASK)).ok, true);
  assert.deepEqual(s.calls, ['luna', 'luna', 'deepseek']);
  assert.deepEqual(s.logs, [{ event: 'solio-work-half', day }]);
  const other = setup({ store: s.store, limits: { callsPerDay: 4 }, identity: async () => OTHER });
  assert.equal((await other.call(ASK)).ok, true);
  assert.deepEqual(other.logs, []);
  const result = await s.call(ASK);
  assert.equal(result.ok, false);
  assert.equal(result.later, iso(resumeAt('day', initial, spread)));
  assert.equal(result.run.used, 1);
  assert.deepEqual(s.daily(), { v: 1, calls: 4, warned: true });
  assert.equal(s.calls.length, 3);
});

test('다음 시도에서 하루 선을 만나면 예약 횟수를 돌려주고 쓴 양은 남긴다', async () => {
  const s = setup({ limits: { callsPerDay: 1 }, fetch: model => success(model, 'x') });
  const result = await s.call(ASK);
  assert.equal(result.ok, false);
  assert.equal(result.run.used, 0);
  assert.equal(result.later, iso(resumeAt('day', initial, spread)));
  assert.equal(s.row().runs[0].t, 20);
  assert.equal(s.daily().calls, 1);
});

test('첫 시도의 실패를 가려 다음 모델로 넘기고 각 모델의 쓴 양을 남긴다', async () => {
  for (const [first, expected] of [
    [() => failed(402), 0], [() => failed(400, 'invalid_request_error'), 0], [() => failed(503), 0], [() => failed(429), 0],
    [() => response({}, 502), hold], [() => failed(500, 'timeout_error'), hold],
    [() => { throw { cause: { code: 'ENOTFOUND' } }; }, 0], [() => { throw { cause: { code: 'ECONNRESET' } }; }, hold],
    [() => ({ ok: true, status: 200, json: async () => { throw new Error('x'); } }), hold],
    [() => success('luna', answer, { status: 'incomplete' }), 20],
    [() => success('luna', answer, { output: [{ content: [{ type: 'refusal' }] }] }), 20],
    [() => success('luna', 'x'), 20], [() => success('luna', { x: 3 }), 20], [() => success('luna', { x: '' }), 20],
  ]) {
    const s = setup({ fetch: model => model === 'luna' ? first() : success(model) });
    assert.deepEqual((await s.call(ASK)).answer, answer);
    assert.deepEqual(s.calls, ['luna', 'deepseek']);
    const cell = s.row().days[day].run;
    assert.equal(cell.t, expected + 30);
    assert.equal(cell.by['1:luna'].lost, expected === hold ? hold : 0);
    assert.deepEqual(cell.by['1:deepseek'], { n: 1, in: 10, cw: 0, cr: 0, out: 2, lost: 0 });
  }
});

test('셋째 모델까지 가고 쓴 양이 없는 성공 답은 예약한 만큼 센다', async () => {
  const s = setup({ fetch: model => model === 'haiku' ? success(model, answer, { usage: {} }) : failed() });
  assert.equal((await s.call(ASK)).ok, true);
  assert.deepEqual(s.calls, ['luna', 'deepseek', 'haiku']);
  assert.equal(s.row().runs[0].t, haikuHold);
  assert.equal(s.row().days[day].run.by['1:haiku'].lost, haikuHold);
});

test('세기별 회차는 실패와 모르는 시도를 포함해 각자 쓴 만큼만 합친다', async () => {
  const s = setup({ plan: 'ultra', fetch: (model, init, n) => n === 2 ? response(null, 503) : n > 2 && n <= 4 ? success(model, 'x') : success(model) });
  await s.call(ASK);
  errorOf(await s.call(ASK), 502, 'PROVIDER', true);
  await s.call({ ...ASK, slot: day + 'T07', level: 3 });
  const row = s.row();
  assert.deepEqual(row.runs.map(({ level, t }) => [level, t]), [[1, 20 + hold + 30 + 20], [3, 20]]);
  assert.equal(row.days[day].run.t, row.runs[0].t + row.runs[1].t);
  assert.equal(row.days[day].run.n, 2);
  assert.equal(row.days[day].run.by['3:luna'].n, 1);
});

test('하나뿐인 모델은 1초 뒤 한 번 더 부른다', async () => {
  const env = { SOLIO_WORK_OPEN: OPEN, SOLIO_WORK_PACK_KEY: PACK_KEY, SOLIO_WORK_ANTHROPIC_API_KEY: 'key-one-private' };
  const times = [];
  const s = setup({ env, fetch: (model, init, n) => {
    times.push(performance.now());
    return n === 1 ? failed() : success(model);
  } });
  assert.equal((await s.call(ASK)).ok, true);
  assert.deepEqual(s.calls, ['haiku', 'haiku']);
  assert.ok(times[1] - times[0] >= 990);
});

test('연달아 세 번 실패한 모델은 뒤로 보내고 5분 뒤 다시 앞에 둔다', async () => {
  const s = setup({ fetch: model => model === 'luna' ? failed() : success(model) });
  for (let i = 0; i < 4; i++) await s.call(ASK);
  assert.deepEqual(s.calls, ['luna', 'deepseek', 'luna', 'deepseek', 'luna', 'deepseek', 'deepseek']);
  s.clock.t += 300000;
  await s.call(ASK);
  assert.deepEqual(s.calls.slice(-2), ['luna', 'deepseek']);
});

test('시간을 넘긴 시도는 멈추고 잡아 둔 양을 쓴다', async () => {
  let stopped = false;
  const s = setup({ limits: { modelMs: 10 }, fetch: (model, init) => {
    if (model !== 'luna') return success(model);
    return new Promise(() => init.signal.addEventListener('abort', () => { stopped = true; }));
  } });
  assert.equal((await s.call(ASK)).ok, true);
  assert.equal(stopped, true);
  assert.equal(s.row().days[day].run.by['1:luna'].lost, hold);
});

test('전체 시간에서 5초 미만이 남으면 새 시도를 하지 않는다', async () => {
  const clock = { t: initial };
  const s = setup({ clock, limits: { totalMs: 80000 }, fetch: () => { clock.t += 39000; return failed(); } });
  errorOf(await s.call(ASK), 502, 'PROVIDER', true);
  assert.deepEqual(s.calls, ['luna', 'deepseek']);
  assert.equal(s.row().days[day].run.n, 0);
});

test('꼭 필요한 칸이 비면 더 시도한 뒤 마지막으로 확인한 답을 돌려준다', async () => {
  const s = setup({ fetch: model => model === 'luna' ? success(model, { x: 'x'.repeat(31) }) : failed() });
  const result = await s.call(ASK);
  assert.deepEqual(s.calls, ['luna', 'deepseek', 'haiku']);
  assert.deepEqual(result.answer, { x: '' });
  assert.equal(result.run.used, 1);
});

test('앱이 끊겨도 도는 시도는 정산하고 다음 모델로 보내지 않는다', async () => {
  for (const ok of [true, false]) {
    const res = new EventEmitter();
    const s = setup({ fetch: model => { res.emit('close'); return success(model, ok ? answer : 'x'); } });
    await s.call(ASK, { res });
    assert.deepEqual(s.calls, ['luna']);
    assert.equal(s.row().days[day].run.n, Number(ok));
    assert.equal(s.row().days[day].run.t, 20);
    assert.equal(res.listenerCount('close'), 0);
  }
  const s = setup();
  await s.call(ASK, { res: Object.assign(new EventEmitter(), { destroyed: true }) });
  assert.deepEqual(s.calls, []);
  assert.equal(s.row(), null);
});

test('서버가 멈추기 시작하면 열쇠를 바꾸지 않고 정산한다', async () => {
  let stop = false;
  const s = setup({ env: { ...KEYS, SOLIO_WORK_OPENAI_API_KEY_2: 'key-four-private' }, stopping: () => stop,
    fetch: () => { stop = true; return failed(401); } });
  errorOf(await s.call(ASK), 503, 'TEMPORARY_UNAVAILABLE', true);
  assert.deepEqual(s.calls, ['luna']);
  assert.equal(s.row().days[day].run.n, 0);
});

test('장부와 기록, 실패 답에 원문이나 열쇠를 남기지 않는다', async () => {
  const secret = [job.system, 'user-private', ASK.store, ASK.doc, answer.x, ...Object.values(KEYS).slice(1)];
  const s = setup({ fetch: (model, init, n) => {
    if (n === 1) return success(model);
    if (model === 'luna') return response({ error: { type: job.system, message: secret.join(' ') } }, 400);
    throw new Error(secret.join(' '));
  } });
  assert.deepEqual((await s.call(ASK)).answer, answer);
  const result = await s.call(ASK);
  errorOf(result, 502, 'PROVIDER', true);
  assert.deepEqual(s.logs, [{ event: 'solio-work-config', model: 'luna', status: 400, type: null }]);
  const dump = s.store.dump() + JSON.stringify([result, s.logs]);
  for (const value of secret) assert.ok(!dump.includes(value));
});

// 포트를 열지 않는 시험 환경에서도 실제 HTTP 파서와 회사 서버의 본문 읽기를 거친다.
async function post(server, input, bearer) {
  const chunks = [], done = Promise.withResolvers();
  const socket = new Duplex({ read() {}, write(chunk, encoding, callback) { chunks.push(chunk); callback(); } });
  socket.once('finish', done.resolve);
  socket.once('error', done.reject);
  server.emit('connection', socket);
  const raw = JSON.stringify(input);
  socket.push('POST ' + SOLIO_WORK_PATH + ' HTTP/1.1\r\nHost: company.example.test\r\nContent-Type: application/json\r\n'
    + (bearer ? 'Authorization: Bearer ' + bearer + '\r\n' : '') + 'Content-Length: ' + Buffer.byteLength(raw) + '\r\nConnection: close\r\n\r\n' + raw);
  await done.promise;
  socket.destroy();
  const [head, body] = Buffer.concat(chunks).toString().split('\r\n\r\n');
  return { status: Number(head.split(' ')[1]), ...JSON.parse(body) };
}

test('회사 서버가 꾸러미 없이도 뜨며 PC 앱 로그인 뒤에만 새 길이 열린다', async t => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createCompanyApp } = await import('./server.mjs');
  const origin = 'https://company.example.test', issuer = NATIVE_ENTRY_IDENTITY.issuer;
  const config = { issuer, accountApiUrl: issuer + '/functions/v1/synk-account', publishableKey: 'sb_publishable_synthetic_fixture',
    clientId: 'customer-browser-fixture', redirectUri: origin + '/api/customer/synk-id/callback' };
  const sessionId = '33333333-3333-4333-8333-333333333333';
  const token = 'synthetic.' + Buffer.from(JSON.stringify({ iss: issuer + '/auth/v1', client_id: NATIVE_ENTRY_IDENTITY.clientId,
    sub: USER, session_id: sessionId, iat: initial / 1000 - 1, exp: initial / 1000 + 3600 })).toString('base64url') + '.fixture';
  const identityFetch = async (url, init) => {
    if (String(url) !== config.accountApiUrl || init.headers.Authorization !== 'Bearer ' + token) return new Response(null, { status: 401 });
    return Response.json({ ok: true, account: { synk_user_id: USER, status: 'active' },
      sessions: [{ id: sessionId, current: true, revoked: false, product: 'platform' }] });
  };
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('외부 호출 금지'); });
  for (const solioWorkPack of [undefined, sealed]) {
    const directory = await mkdtemp(join(tmpdir(), 'synk-solio-work-'));
    let app;
    try {
      app = createCompanyApp({ dataDir: directory, messengerDataDir: join(directory, 'messenger'), origin, port: 0, host: '127.0.0.1',
        platformUrl: origin + '/platform/', schedule: false, workNotificationsEnabled: false, deviceNotificationsEnabled: false,
        synkIdentityConfig: null, teachingConfig: null, synkCustomerIdentityConfig: config, synkCustomerIdentityFetch: identityFetch,
        synkEntryIdentityFetch: identityFetch, synkCustomerIdentityNow: () => initial, messengerIdentityLinks: [],
        messengerDriveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) },
        solioWorkEnv: KEYS, solioWorkPack, solioWorkFetch: async () => success('luna'), clock: () => iso(initial) });
      t.mock.method(app.server, 'listen', function () { this.emit('listening'); return this; });
      await app.start();
      errorOf(await post(app.server, STATUS), 401, 'AUTH_REQUIRED');
      errorOf(await post(app.server, STATUS, 'forged.token.value'), 401, 'AUTH_REQUIRED');
      assert.equal((await post(app.server, STATUS, token)).open, !!solioWorkPack);
      if (!solioWorkPack) {
        errorOf(await post(app.server, ASK, token), 503, 'NOT_CONFIGURED');
        continue;
      }
      assert.deepEqual((await post(app.server, ASK, token)).answer, answer);
      assert.equal((await post(app.server, DONE, token)).ok, true);
      assert.equal(app.store.get('solioWork', USER).runs[0].t, 20);
      const tables = app.store.db.prepare('SELECT name FROM sqlite_master WHERE type=\'table\' AND name NOT LIKE \'sqlite_%\'').all();
      const dump = JSON.stringify(tables.map(({ name }) => app.store.db.prepare('SELECT * FROM ' + name).all()));
      assert.doesNotMatch(dump, /(?:answer|store|system|doc|user|key-one)-private/);
    } finally {
      try { await app?.stop(); } finally { await rm(directory, { recursive: true, force: true }); }
    }
  }
});

test('자정에 겹친 요청이 먼저 끝나면 전날 예약의 다음 시도도 같은 주의 새 사용량을 본다', async () => {
  const clock = { t: kst(day + 'T23:59:59') }, gate = Promise.withResolvers();
  const s = setup({ clock, fetch: async (model, init, n) => {
    if (n === 1) {
      await gate.promise;
      return success(model, 'x');
    }
    return success(model, answer, { usage: { input_tokens: hold, input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 }, output_tokens: 0 } });
  } });
  s.seed('run', 0, 306000 - 2 * hold);
  const first = s.call(ASK);
  await tick();
  clock.t += 2000;
  const second = await s.call(ASK);
  gate.resolve();
  assert.equal(second.ok, true);
  assert.equal((await first).ok, false);
  assert.deepEqual(s.calls, ['luna', 'luna']);
  assert.equal(s.row().days[day].run.n, 0);
  assert.equal(s.row().days['2026-12-17'].run.n, 1);
});

test('잠그지 않은 꾸러미나 다른 열쇠로 잠근 꾸러미는 받지 않는다', async () => {
  for (const options of [{ pack }, { pack: sealPack(pack, randomBytes(32).toString('base64')) }, { env: { ...KEYS, SOLIO_WORK_PACK_KEY: undefined } }]) {
    const s = setup(options);
    assert.equal((await s.call(STATUS)).open, false);
    errorOf(await s.call(ASK), 503, 'NOT_CONFIGURED');
  }
  assert.equal((await setup().call(ASK)).ok, true);
});

test('줄 재료의 번호를 붙여 보내고 범위 안에서 확인한 답만 돌려준다', async () => {
  let body;
  const s = setup({ fetch: (model, init) => {
    body = JSON.parse(init.body);
    return success(model, { a: [{ i: 4 }, { i: 2 }, { i: 1 }] });
  } });
  const input = { ...STATUS, op: 'ask', slot: ASK.slot, job: 'n6', store: ASK.store, rows: ['a\nb', '$&{{store}}'] };
  const result = await s.call(input);
  assert.equal(body.input, '1. a b\n2. $&{{store}}');
  assert.deepEqual(result.answer, { a: [{ i: 2 }] });
  errorOf(await s.call({ ...input, rows: ['a', 'b', 'c'] }), 413, 'TOO_LONG');
  errorOf(await s.call({ ...ASK, job: 'n6' }), 400, 'INVALID_INPUT');
});

test('모든 열쇠가 거절되면 쉬는 동안 닫히고 시간이 지나면 다시 열린다', async () => {
  const s = setup({ fetch: () => failed(401) });
  errorOf(await s.call(ASK), 502, 'PROVIDER', true);
  assert.equal((await s.call(STATUS)).open, false);
  errorOf(await s.call(ASK), 503, 'NOT_CONFIGURED');
  assert.equal(s.daily().calls, 3);
  s.clock.t += SOLIO_WORK_LIMITS.keyRestMs;
  assert.equal((await s.call(STATUS)).open, true);
});

test('모델이 모두 쉬면 원래 순서대로 부르고 답을 받은 모델의 실패는 지운다', async () => {
  let fail = true;
  const s = setup({ fetch: model => fail ? failed(503) : success(model) });
  for (let i = 0; i < 3; i++) errorOf(await s.call(ASK), 502, 'PROVIDER', true);
  fail = false;
  await s.call(ASK);
  await s.call(ASK);
  assert.deepEqual(s.calls.slice(-2), ['luna', 'luna']);
});

test('계정이 열려도 일에서 고른 모델의 열쇠가 없으면 보내지 않는다', async () => {
  const env = { SOLIO_WORK_OPEN: OPEN, SOLIO_WORK_PACK_KEY: PACK_KEY, SOLIO_WORK_OPENAI_API_KEY: 'key-one-private' };
  const s = setup({ env, pack: sealPack({ v: 1, jobs: { n1: { ...job, models: ['haiku'] }, n2: job } }, PACK_KEY) });
  assert.equal((await s.call(STATUS)).open, true);
  errorOf(await s.call(ASK), 503, 'NOT_CONFIGURED');
  assert.equal(s.row(), null);
});

test('모두 실패한 요청은 회차 횟수도 돌려주고 실제로 부른 횟수는 따로 막는다', async () => {
  let fail = true;
  const s = setup({ fetch: model => fail ? failed() : success(model) });
  for (let i = 0; i < 46; i++) errorOf(await s.call(ASK), 502, 'PROVIDER', true);
  assert.equal(s.row().runs[0].asks, 0);
  assert.equal(s.row().runs[0].calls, 138);
  assert.equal((await s.call(STATUS)).run.used, 0);
  fail = false;
  assert.equal((await s.call(ASK)).ok, true);
  assert.equal(s.row().runs[0].asks, 1);
  const c = setup({ limits: { runCalls: 4 }, fetch: () => failed() });
  errorOf(await c.call(ASK), 502, 'PROVIDER', true);
  const capped = await c.call(ASK);
  assert.equal(capped.ok, false);
  assert.equal(capped.later, iso(nextAt(1, initial, spread)));
  assert.deepEqual(c.calls, ['luna', 'deepseek', 'haiku', 'luna']);
  assert.equal(c.row().runs[0].asks, 0);
  assert.deepEqual(c.row().open, {});
});

test('다음 모델을 부를 때 이어받은 회차가 하루를 넘겼으면 앞 시도만 정산하고 멈춘다', async () => {
  const clock = { t: kst('2026-12-20T07:30') };
  const s = setup({ clock, fetch: (model, init, n) => {
    if (n === 1) return success(model);
    clock.t += 2000;
    return success(model, 'x');
  } });
  const input = { ...ASK, slot: '2026-12-14T07' };
  assert.equal((await s.call(input)).ok, true);
  clock.t = kst('2026-12-21T07:29:59');
  errorOf(await s.call(input), 409, 'STALE', true);
  assert.deepEqual(s.calls, ['luna', 'luna']);
  const row = s.row();
  assert.deepEqual(row.open, {});
  assert.equal(row.runs[0].t, 40);
  assert.equal(row.runs[0].asks, 1);
});

test('다음 모델을 부를 때 회차가 지났으면 앞 모델의 덜 찬 답이 있어도 409로 멈춘다', async () => {
  const clock = { t: kst('2026-12-20T07:30') };
  const s = setup({ clock, fetch: (model, init, n) => {
    if (n === 1) return success(model);
    clock.t += 2000;
    return success(model, { x: 'x'.repeat(31) });
  } });
  const input = { ...ASK, slot: '2026-12-14T07' };
  assert.equal((await s.call(input)).ok, true);
  clock.t = kst('2026-12-21T07:29:59');
  errorOf(await s.call(input), 409, 'STALE', true);
  assert.deepEqual(s.calls, ['luna', 'luna']);
  assert.deepEqual(s.row().open, {});
  assert.equal(s.row().runs[0].asks, 1, '멈춘 요청은 회차의 판정 수에 남기지 않는다');
});

test('하나뿐인 모델은 다시 불러도 처음 정한 40초 안에서만 쓴다', async () => {
  const clock = { t: initial };
  const env = { SOLIO_WORK_OPEN: OPEN, SOLIO_WORK_PACK_KEY: PACK_KEY, SOLIO_WORK_ANTHROPIC_API_KEY: 'key-one-private' };
  const s = setup({ env, clock, fetch: () => { clock.t += 40000; return failed(500, 'timeout_error'); } });
  errorOf(await s.call(ASK), 502, 'PROVIDER', true);
  assert.deepEqual(s.calls, ['haiku']);
  assert.equal(s.row().days[day].run.t, haikuHold);
});

test('꼴이 어긋나거나 읽지 못한 답을 연달아 준 모델도 뒤로 보낸다', async () => {
  for (const value of [{ x: 3 }, 'x']) {
    const s = setup({ fetch: model => model === 'luna' ? success(model, value) : success(model) });
    for (let i = 0; i < 4; i++) assert.equal((await s.call(ASK)).ok, true);
    assert.deepEqual(s.calls, ['luna', 'deepseek', 'luna', 'deepseek', 'luna', 'deepseek', 'deepseek']);
  }
});

test('앞 모델의 답이 있으면 다음 예약이 막혀도 그 답을 돌려준다', async () => {
  const s = setup({ fetch: model => model === 'luna' ? success(model, { x: 'x'.repeat(31) }) : success(model) });
  s.seed('run', 0, 306000 - deepHold);
  const result = await s.call(ASK);
  assert.equal(result.ok, true);
  assert.deepEqual(result.answer, { x: '' });
  assert.deepEqual(s.calls, ['luna']);
  assert.equal(s.row().days[day].run.n, 1);
  assert.deepEqual(s.row().open, {});
});

test('한 번 분량만 남았을 때 함께 온 두 요청은 하나만 보내고 가장 많이 써도 선을 넘지 않는다', async () => {
  const gate = Promise.withResolvers(), bytes = requestBytes('luna', rendered);
  const most = { input_tokens: bytes + 2000, input_tokens_details: { cached_tokens: 0, cache_write_tokens: bytes + 2000 }, output_tokens: job.out };
  const s = setup({ fetch: async model => { await gate.promise; return success(model, answer, { usage: most }); } });
  s.seed('run', 0, 306000 - hold);
  const first = s.call(ASK);
  await tick();
  assert.equal((await s.call(ASK)).ok, false);
  gate.resolve();
  assert.equal((await first).ok, true);
  assert.deepEqual(s.calls, ['luna']);
  assert.equal(s.row().days[day].run.t, 306000);
});

test('소수가 되는 캐시 읽기 양도 올려 정수로 남기므로 다시 읽을 때 잃지 않는다', async () => {
  const usage = { input_tokens: 15, input_tokens_details: { cached_tokens: 5, cache_write_tokens: 0 }, output_tokens: 2 };
  const s = setup({ fetch: model => success(model, answer, { usage }) });
  await s.call(ASK);
  await s.call(ASK);
  const cell = s.row().days[day].run;
  assert.equal(cell.t, 42);
  assert.deepEqual(cell.by['1:luna'], { n: 2, in: 20, cw: 0, cr: 10, out: 4, lost: 0 });
});

test('하루 선의 절반에 닿는 호출에서 한 번만 알린다', async () => {
  const s = setup({ limits: { callsPerDay: 4 } });
  await s.call(ASK);
  assert.deepEqual(s.logs, []);
  await s.call(ASK);
  assert.deepEqual(s.logs, [{ event: 'solio-work-half', day }]);
  await s.call(ASK);
  assert.deepEqual(s.logs, [{ event: 'solio-work-half', day }]);
  assert.deepEqual(s.daily(), { v: 1, calls: 3, warned: true });
});

test('시계가 날짜 경계를 넘어 잠깐 뒤로 가도 앞서 적은 기록을 지우지 않는다', async () => {
  const clock = { t: kst('2027-01-01T00:00:01') };
  const s = setup({ plan: 'basic', clock });
  const slot = slotAt(1, clock.t, spread);
  assert.equal((await s.call({ ...ASK, slot, job: 'n2', task: 'task0001' })).ok, true);
  clock.t -= 2000;
  assert.equal((await s.call({ ...DONE, slot })).ok, true);
  const row = s.row();
  assert.equal(row.days['2027-01-01'].draft.n, 1);
  assert.equal(row.months['2027-01'].draft.n, 1);
  assert.equal(row.tasks.task0001.month, '2027-01');
  clock.t += 4000;
  assert.equal((await s.call({ ...ASK, slot, job: 'n2', task: 'task0001' })).ok, true);
  assert.equal(s.row().months['2027-01'].draft.n, 1);
});

test('시계가 하루 넘게 뒤로 가도 앞서 적은 다음 날의 기록을 지우지 않는다', async () => {
  const clock = { t: kst('2027-01-01T00:00:01') };
  const s = setup({ plan: 'basic', clock });
  const slot = slotAt(1, clock.t, spread);
  assert.equal((await s.call({ ...ASK, slot, job: 'n2', task: 'task0001' })).ok, true);
  clock.t = kst('2026-12-30T23:59:59');
  assert.equal(slotAt(1, clock.t, spread), slot, '같은 회차 안이다');
  assert.equal((await s.call({ ...DONE, slot })).ok, true);
  const row = s.row();
  assert.equal(row.days['2027-01-01'].draft.n, 1);
  assert.equal(row.months['2027-01'].draft.n, 1);
  assert.equal(row.tasks.task0001.month, '2027-01');
});

// ── 회차 없이 그 자리에서 부르는 일: 손님 문의 읽기 ──
const list = (name, count) => ({ type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', count],
  properties: { n: { type: 'integer' }, [count]: { type: 'integer' } } } });
const readJob = { quota: 'read', models: ['haiku', 'luna'], effort: { haiku: 'low', luna: 'low' }, out: 100,
  system: 'read-system-private', user: '{{today}} {{weekday}}|{{store}}|{{rows}}|{{doc}}',
  input: { store: 20, rows: { max: 3, chars: 20 }, doc: 40 }, check: { kind: 'read', max: 3 },
  schema: { type: 'object', additionalProperties: false, required: ['lines', 'rules', 'date', 'human'],
    properties: { lines: list('lines', 'count'), rules: list('rules', 'times'), date: { type: 'string' }, human: { type: 'boolean' } } } };
const readPack = sealPack({ v: 1, jobs: { ...pack.jobs, r1: readJob } }, PACK_KEY);
const NOW = { version: 1, op: 'now', job: 'r1', store: 'shop-private', rows: ['row-private', 'row two', 'rule-private'], doc: 'guest-private' };
const PICKED = { lines: [{ n: 2, count: 3 }], rules: [{ n: 3, times: 1 }], date: '2026-12-20', human: false };
const fit = (model, init) => success(model, init.body.includes(NOW.doc) ? PICKED : answer);
const opened = ({ fetch = fit, ...more } = {}) => setup({ pack: readPack, read: { live: true, everyone: true }, fetch, ...more });

test('문의 읽기는 기본이 꺼짐이고, 꺼져 있으면 새 꾸러미를 받아도 답과 장부가 글자 하나 다르지 않다', async () => {
  assert.equal(SOLIO_READ.live, false);
  const before = setup({ plan: 'basic' }), after = setup({ plan: 'basic', pack: readPack });
  for (const input of [STATUS, { ...STATUS, level: 3 }, ASK, { ...ASK, job: 'n6', doc: undefined }, { ...ASK, job: 'n2', task: 'task0001' }, DONE, STATUS]) {
    const sent = JSON.parse(JSON.stringify(input));
    assert.equal(JSON.stringify(await after.call(sent)), JSON.stringify(await before.call(sent)));
  }
  assert.equal(after.store.dump(), before.store.dump());
  assert.equal(Object.hasOwn(await after.call(STATUS), 'read'), false);
  const sent = after.calls.length;
  for (const input of [NOW, { ...NOW, level: 1 }, { ...ASK, job: 'r1' }]) errorOf(await after.call(input), 400, 'INVALID_INPUT');
  assert.equal(after.calls.length, sent);
});

test('켜면 회차 없이 그 자리에서 읽고 회차 몫과 따로 센다', async () => {
  let body;
  const s = opened({ fetch: (model, init) => { body = JSON.parse(init.body); return fit(model, init); } });
  const limit = SOLIO_PLANS.free.quotas.read.count;
  assert.deepEqual((await s.call(STATUS)).read, { per: 'day', limit, used: 0 });
  assert.equal(s.row(), null);
  const result = await s.call(NOW);
  assert.deepEqual(result, { status: 200, version: 1, now: iso(initial), ok: true, answer: PICKED, read: { per: 'day', limit, used: 1 } });
  assert.equal(body.input, '2026-12-16 수요일|shop-private|1. row-private\n2. row two\n3. rule-private|guest-private');
  const row = s.row(), cell = { n: 1, t: row.days[day].read.t, by: row.days[day].read.by };
  assert.deepEqual([row.runs, row.open, row.days[day], row.months['2026-12']], [[], {}, { read: cell }, { read: cell }]);
  assert.deepEqual(Object.keys(cell.by), ['1:luna']);
  assert.equal(s.daily().calls, 1);
  assert.equal((await s.call(ASK)).run.used, 1);
  const status = await s.call(STATUS);
  assert.deepEqual([status.run.used, status.read.used], [1, 1]);
});

test('켜도 해시로 적은 시험 계정에서만 먼저 읽고, 모두에게는 따로 켜야 열린다', async () => {
  assert.equal(SOLIO_READ.everyone, false);
  const s = opened({ read: { live: true, everyone: false } }), status = await s.call(STATUS);
  // 회차 일이 모두에게 열려 있어도 문의 읽기는 알리지도 받지도 않는다.
  assert.deepEqual([status.open, Object.hasOwn(status, 'read')], [true, false]);
  errorOf(await s.call(NOW), 403, 'CLOSED');
  assert.equal(s.row(), null);
  assert.equal((await s.call(ASK)).ok, true);
  s.env.SOLIO_WORK_OPEN_2 = openHash(OTHER);
  errorOf(await s.call(NOW), 403, 'CLOSED');
  s.env.SOLIO_WORK_OPEN_2 += '.' + openHash(USER);
  assert.equal((await s.call(STATUS)).read.used, 0);
  assert.equal((await s.call(NOW)).read.used, 1);
  assert.deepEqual(s.calls, ['luna', 'luna']);
  const off = opened({ read: { live: false, everyone: true } });
  assert.equal(Object.hasOwn(await off.call(STATUS), 'read'), false);
  errorOf(await off.call(NOW), 400, 'INVALID_INPUT');
});

test('큰 모델로 읽으면 쓴 양을 그 값의 배수로 세고, 회차 일의 모델은 그대로다', async () => {
  const seen = [], jobs = { ...pack.jobs, r1: { ...readJob, models: ['sonnet'], effort: { sonnet: 'low' } } };
  const s = opened({ pack: sealPack({ v: 1, jobs }, PACK_KEY), fetch: (model, init) => { seen.push(JSON.parse(init.body)); return fit(model, init); } });
  assert.deepEqual((await s.call(NOW)).answer, PICKED);
  assert.deepEqual([seen[0].model, seen[0].output_config.effort], ['claude-sonnet-5-6', 'low']);
  const { t, by } = s.row().days[day].read;
  assert.deepEqual([Object.keys(by), t], [['1:sonnet'], usedTokens('sonnet', initial, { in: 10, cw: 0, cr: 0, out: 2 })]);
  assert.equal((await s.call(ASK)).ok, true);
  assert.equal(seen[1].model, 'gpt-6-luna');
});

test('그 자리에서 부르는 요청은 정한 칸이 모두 있을 때만 받고 두 갈래의 일을 섞지 않는다', async () => {
  const s = opened();
  const without = key => Object.fromEntries(Object.entries(NOW).filter(([k]) => k !== key));
  for (const input of [...['job', 'store', 'rows', 'doc'].map(without), { ...NOW, slot: ASK.slot }, { ...NOW, level: 1 }, { ...NOW, task: 'task0001' },
    { ...NOW, version: 2 }, { ...NOW, job: 'n1' }, { ...NOW, job: 'constructor' }, { ...NOW, rows: [] }, { ...NOW, rows: 'x' }, { ...NOW, rows: [1] }, { ...NOW, rules: ['x'] },
    { ...NOW, doc: ' ' }, { ...ASK, job: 'r1' }, { ...ASK, rows: ['x'] }]) errorOf(await s.call(input), 400, 'INVALID_INPUT');
  for (const input of [{ ...NOW, rows: ['a', 'b', 'c', 'd'] }, { ...NOW, doc: 'x'.repeat(41) }, { ...NOW, rows: ['x'.repeat(21)] }]) {
    errorOf(await s.call(input), 413, 'TOO_LONG');
  }
  assert.deepEqual(s.calls, []);
  assert.equal(s.row(), null);
  s.env.SOLIO_WORK_OPEN = '';
  errorOf(await s.call(NOW), 403, 'CLOSED');
  assert.deepEqual(await s.call(STATUS), { status: 200, version: 1, now: iso(initial), open: false });
});

test('보낸 줄 밖의 번호가 든 답은 버리고 다시 묻고, 계속 벗어나면 횟수를 돌려준다', async () => {
  const wrong = { ...PICKED, lines: [{ n: 1, count: 1 }, { n: 4, count: 1 }] };
  const s = opened({ fetch: model => success(model, model === 'luna' ? wrong : { ...PICKED, date: '모레', won: 1 }) });
  errorOf(await s.call(NOW), 502, 'PROVIDER', true);
  const again = opened({ fetch: model => success(model, model === 'luna' ? wrong : { ...PICKED, date: '모레' }) });
  assert.deepEqual((await again.call(NOW)).answer, { ...PICKED, date: '' });
  assert.deepEqual(again.calls, ['luna', 'haiku']);
  assert.deepEqual([s.row().days[day].read.n, s.row().open], [0, {}]);
  assert.equal((await s.call(STATUS)).read.used, 0);
});

test('하루 몫을 다 쓰면 다음 날을 알리고 회차 몫은 남아 있다', async () => {
  const s = opened(), limit = SOLIO_PLANS.free.quotas.read.count;
  s.seed('read', limit);
  assert.deepEqual(await s.call(NOW), { status: 200, version: 1, now: iso(initial), ok: false, later: iso(resumeAt('day', initial, spread)), read: { per: 'day', limit, used: limit } });
  assert.deepEqual(s.calls, []);
  assert.equal((await s.call(ASK)).ok, true);
  s.clock.t += 86400000;
  assert.equal((await s.call(NOW)).ok, true);
});

test('실패가 되풀이되어도 하루에 부르는 횟수는 몫의 네 배에서 멈춘다', async () => {
  const s = opened({ fetch: () => failed(), limits: { nowCalls: 1 } }), limit = SOLIO_PLANS.free.quotas.read.count;
  let result;
  for (let i = 0; i < limit; i++) result = await s.call(NOW);
  assert.equal(s.calls.length, limit);
  assert.deepEqual([result.ok, result.later, result.read.used], [false, iso(resumeAt('day', initial, spread)), 0]);
  assert.deepEqual(s.row().open, {});
  assert.equal(SOLIO_WORK_LIMITS.nowCalls, 4);
});

test('회차 일이 도는 동안에도 문의를 읽고, 문의끼리는 셋째부터 기다린다', async () => {
  const gate = Promise.withResolvers();
  const s = opened({ fetch: async (model, init) => { await gate.promise; return fit(model, init); } });
  const runs = [s.call(ASK), s.call(ASK)];
  await tick();
  const reads = [s.call(NOW), s.call(NOW)];
  await tick();
  errorOf(await s.call(NOW), 409, 'BUSY', true);
  errorOf(await s.call(ASK), 409, 'BUSY', true);
  assert.equal(Object.values(s.row().open).filter(o => o.slot === null).length, 2);
  assert.equal((await s.call(STATUS)).read.used, 2);
  gate.resolve();
  for (const result of await Promise.all([...runs, ...reads])) assert.equal(result.ok, true);
  assert.deepEqual(s.row().open, {});
  assert.deepEqual([s.row().runs[0].asks, s.row().days[day].read.n], [2, 2]);
});

test('서버가 다시 뜨면 끝을 못 적은 문의 읽기 예약도 정리한다', async () => {
  const store = memoryStore(), first = opened({ store, fetch: () => new Promise(() => {}) });
  first.call(NOW);
  await tick();
  assert.equal(Object.values(store.get('solioWork', USER).open)[0].slot, null);
  const next = opened({ store });
  assert.equal((await next.call(STATUS)).read.used, 0);
  assert.equal((await next.call(NOW)).read.used, 1);
  assert.deepEqual(next.row().open, {});
});

test('문의 읽기는 25초 안에서 끝내고 회차 일의 시간은 그대로다', async () => {
  const clock = { t: initial }, s = opened({ clock, fetch: () => { clock.t += 21000; return failed(); } });
  errorOf(await s.call(NOW), 502, 'PROVIDER', true);
  assert.deepEqual(s.calls, ['luna']);
  errorOf(await s.call(ASK), 502, 'PROVIDER', true);
  assert.deepEqual(s.calls.slice(1), ['luna', 'deepseek', 'haiku']);
});

test('문의를 읽을 때 첫 모델이 멈추면 일찍 끊고 다음 모델이 남은 시간에 읽는다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const clock = { t: initial }, s = opened({ clock, fetch: (model, init) => (model === 'luna' ? new Promise(() => {}) : fit(model, init)) }), result = s.call(NOW);
  await tick();
  clock.t += 15000;
  t.mock.timers.tick(15000);
  assert.deepEqual([(await result).answer, s.calls], [PICKED, ['luna', 'haiku']]);
});

test('켜져 있어도 꾸러미에 그 일이 없거나 부를 모델의 열쇠가 없으면 앱에 열렸다고 하지 않는다', async () => {
  const keys = Object.fromEntries(Object.entries(KEYS).filter(([name]) => !/OPENAI|ANTHROPIC/.test(name)));
  for (const s of [opened({ pack: sealed }), opened({ env: keys })]) {
    const status = await s.call(STATUS);
    assert.deepEqual([status.open, Object.hasOwn(status, 'read')], [true, false]);
  }
});

test('꺼져 있으면 문의 읽기의 모델은 이 길을 열지 않고, 켜져 있어도 그 실패는 회차 일의 모델 차례를 바꾸지 않는다', async () => {
  const only = sealPack({ v: 1, jobs: { n1: { ...job, models: ['luna'], effort: { luna: 'low' } }, r1: { ...readJob, models: ['haiku'], effort: { haiku: 'low' } } } }, PACK_KEY);
  const env = Object.fromEntries(Object.entries(KEYS).filter(([name]) => !/OPENAI/.test(name)));
  assert.equal((await setup({ pack: only, env }).call(STATUS)).open, false);
  const status = await setup({ pack: only, env, read: { live: true, everyone: true } }).call(STATUS);
  assert.deepEqual([status.open, status.read.used], [true, 0]);
  const wrong = { ...PICKED, lines: [{ n: 9, count: 1 }] }, s = opened({ plan: 'basic', fetch: (model, init) => success(model, init.body.includes(NOW.doc) && model === 'luna' ? wrong : init.body.includes(NOW.doc) ? PICKED : answer) });
  for (let i = 0; i < 4; i++) assert.equal((await s.call(NOW)).ok, true);
  assert.deepEqual(s.calls, ['luna', 'haiku', 'luna', 'haiku', 'luna', 'haiku', 'haiku']);
  assert.equal((await s.call(ASK)).ok, true);
  assert.equal(s.calls.at(-1), 'luna');
});

test('문의 읽기의 장부와 기록에 손님 글, 값표, 답을 남기지 않는다', async () => {
  const s = opened(), result = await s.call(NOW);
  assert.equal(result.ok, true);
  const dump = s.store.dump() + JSON.stringify(s.logs);
  for (const value of [readJob.system, NOW.store, ...NOW.rows, NOW.doc, PICKED.date, '"lines"', '"count"']) assert.ok(!dump.includes(value), value);
});
