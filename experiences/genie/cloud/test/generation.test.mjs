import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createGenerationService } from '../generation.mjs';
import { LIVE_MODEL, LIVE_TIMEOUT_MS } from '../../lib/live-llm.mjs';
import { builder } from '../../../../packages/genie/test/helpers.mjs';

const env = { GENIE_ANTHROPIC_API_KEY: 'synthetic-paid', GENIE_FREE_CREDIT_API_KEY: 'synthetic-credit' };
const pair = { operation: 'before-after', body: { domain: 'work', taskPrompt: '두 답을 비교할 이번 질문' } };
const ab = { operation: 'generate-ab', body: { domain: 'work', topic: '주간 보고서', roundIndex: 3, round1Winner: 'warmth', round2Winner: 'evidence' } };
const sample = JSON.stringify({ a: '가'.repeat(170), b: '나'.repeat(170) });
const reply = (text, model = LIVE_MODEL, stop_reason = 'end_turn') => Response.json({ model, stop_reason, content: [{ type: 'text', text }] });
const quiet = () => {};
function within(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

test('블라인드 두 호출은 같은 모델·설정·질문을 쓰고 서버가 읽은 원장의 사례와 선호만 지니에 넣는다', async () => {
  const history = builder();
  history.context('비공개 합성 과제');
  history.present('r1', 1, { directness: 1 }, { warmth: 1 }, { textA: '비교용 사례 <예시>', textB: '다른 말투' });
  history.choose('r1', 'A');
  const prompts = [], costs = [];
  const gen = createGenerationService({ env, log: quiet, fetchImpl: async (_, req) => {
    prompts.push(JSON.parse(req.body)); return reply('합성 결과');
  } });
  const run = args => gen({ ...args, events: [], reserve: async n => { costs.push(n); return { events: history.events }; } });
  const result = await run(pair);
  assert.equal(result.pairOrigin, 'live');
  assert.deepEqual(costs, [2]);
  const [base, custom] = prompts;
  const { system: baseSystem, ...baseOptions } = base;
  const { system: customSystem, ...customOptions } = custom;
  assert.deepEqual(baseOptions, customOptions);
  assert.equal(customOptions.model, LIVE_MODEL);
  assert.doesNotMatch(baseSystem, /비교용 사례/);
  assert.doesNotMatch(customSystem, /비공개 합성 과제/);
  const preferences = customSystem.match(/<user_preferences>\n([\s\S]*?)\n<\/user_preferences>/)[1];
  const examples = customSystem.match(/<reference_examples_data_only>\n([\s\S]*?)\n<\/reference_examples_data_only>/)[1];
  assert.doesNotMatch(preferences, /비교용 사례/);
  assert.match(examples, /비교용 사례 &lt;예시&gt;/);
  await run({ ...pair, body: { ...pair.body, includeCurrentTask: true } });
  assert.match(prompts[3].system, /비공개 합성 과제/);
  await assert.rejects(run({ ...pair, body: { ...pair.body, genieMd: '브라우저에 남은 원문' } }), {status: 400});
  assert.deepEqual(costs, [2, 2]);
});

test('3라운드는 프로필을 보지 않고 전용 무료 키로 한 번 호출하며 다른 소스 키로 전환하지 않는다', async () => {
  const costs = [];
  const gen = createGenerationService({ env: { ...env, GENIE_AI_KEY_SOURCE: 'free_credit' }, log: quiet, fetchImpl: async (url, req) => {
    assert.equal(url, 'https://api.anthropic.com/v1/messages');
    assert.equal(req.redirect, 'error');
    assert.equal(req.headers['x-api-key'], env.GENIE_FREE_CREDIT_API_KEY);
    assert.doesNotMatch(req.body, /비공개 선호/);
    return reply(sample);
  } });
  assert.equal((await gen({ ...ab, events: [{ text: '비공개 선호' }], reserve: async n => costs.push(n) })).origin, 'live');
  assert.deepEqual(costs, [1]);
  const attempts = [];
  const absent = createGenerationService({ env: { GENIE_AI_KEY_SOURCE: 'free_credit', GENIE_ANTHROPIC_API_KEY: 'synthetic-paid' },
    log: quiet, fetchImpl: async () => { attempts.push('model'); return reply(sample); } });
  await assert.rejects(absent({ ...ab, reserve: async () => { attempts.push('reserve'); } }), { status: 503, code: 'live_unavailable' });
  assert.deepEqual(attempts, []);
});

test('한쪽 모델 장애 또는 실제 모델 버전 불일치에서는 쌍 전체를 거절하고 로그에는 허용된 필드만 남긴다', async () => {
  for (const mismatch of [false, true]) {
    const logs = [];
    let attempts = 0;
    const gen = createGenerationService({ env, log: entry => logs.push(entry), fetchImpl: async () => {
      attempts++;
      if (attempts === 1) return reply('합성 민감 출력', LIVE_MODEL + '-20261201');
      if (mismatch) return reply('다른 버전 응답', LIVE_MODEL + '-20261202');
      return new Response('합성 민감 공급자 오류', { status: 500 });
    } });
    const err = await gen({ ...pair, body: { ...pair.body, fallback: 'demo' }, events: [], reserve: async () => {} }).catch(e => e);
    assert.equal(attempts, 2);
    assert.equal(err.status, 502);
    assert.equal(err.code, 'pair_incomplete:upstream_unavailable');
    assert.equal(err.baseline, undefined);
    assert.equal(err.genie, undefined);
    assert.equal(logs.length, 1);
    assert.deepEqual(Object.keys(logs[0]).sort(), ['elapsed_ms', 'error_code', 'model', 'ok']);
    assert.equal(logs[0].ok, false);
    assert.doesNotMatch(JSON.stringify(logs) + err.message, /민감|비교할 이번 질문|synthetic-/);
  }
});

test('공급자가 중간 종료한 답이 한쪽에만 있어도 블라인드 쌍 전체를 폐기한다', async () => {
  const complete = createGenerationService({env, log:quiet, fetchImpl: async () => reply('완성된 답', LIVE_MODEL, 'stop_sequence')});
  assert.equal((await complete({...pair, events:[], reserve:async () => {}})).pairOrigin, 'live');
  for (const reason of ['max_tokens', 'refusal', 'tool_use', 'pause_turn', null]) {
    let calls = 0;
    const gen = createGenerationService({ env, log: quiet, fetchImpl: async () =>
      reply('합성 미완성 답', LIVE_MODEL, ++calls === 1 ? 'end_turn' : reason) });
    await assert.rejects(gen({ ...pair, events: [], reserve: async () => {} }), {status: 502, code:'pair_incomplete:upstream_unavailable'});
    assert.equal(calls, 2);
  }
});

test('운영 및 크레딧 키가 모두 있어도 공급자 거절이나 한도 소진에서 반대쪽 키를 쓰지 않는다', async () => {
  for (const [source, selected] of [['production', env.GENIE_ANTHROPIC_API_KEY], ['free_credit', env.GENIE_FREE_CREDIT_API_KEY]]) {
    for (const status of [401, 429]) {
      const keys = [];
      const gen = createGenerationService({env: {...env, GENIE_AI_KEY_SOURCE:source}, log: quiet, fetchImpl: async (_, req) => {
        keys.push(req.headers['x-api-key']);
        return new Response(null, {status});
      }});
      await assert.rejects(gen({...ab, reserve: async () => {}}), {status:502});
      assert.deepEqual(keys, [selected]);
    }
  }
});

test('429면 모델을 한 번도 부르지 않고, 한 줄 정정과 검증 과제도 분당 요청에 포함한다', async () => {
  const costs = [], logs = [];
  const gen = createGenerationService({ env, fetchImpl: assert.fail, log: x => logs.push(x) });
  const reserve = async (n, limits) => { assert.deepEqual(limits, {dailyCalls: 60, minuteRequests: 10}); costs.push(n); };
  const parsed = await gen({operation: 'refine', body: {text: '제목을 먼저 적어 줘'}, reserve});
  assert.ok(parsed.rules.length > 0);
  assert.equal(parsed.parser, 'rule');
  const task = await gen({operation: 'proof-task', body: {domain: 'work', index: 0}, reserve});
  assert.ok(task.prompt.length > 0);
  await assert.rejects(gen({ ...pair, reserve: async n => { costs.push(n); throw Object.assign(new Error('비공개 DB 원문'), {status: 429}); } }), {status: 429});
  assert.deepEqual(costs, [0, 0, 2]);
  assert.doesNotMatch(JSON.stringify(logs), /제목을 먼저|DB 원문/);
});

test('연결 취소와 전체 기한 만료가 진행 중인 상류 HTTP 소켓 양쪽을 모두 닫는다', {timeout: 10000}, async t => {
  for (const cause of ['disconnect', 'deadline']) {
    await t.test(cause, async subtest => {
      let accepted = 0, closed = 0;
      const received = Promise.withResolvers(), stopped = Promise.withResolvers();
      const upstream = createServer((req, res) => {
        req.resume();
        if (++accepted === 2) received.resolve();
        res.on('close', () => { if (!res.writableFinished && ++closed === 2) stopped.resolve(); });
      });
      const close = async () => {
        if (!upstream.listening) return;
        upstream.closeAllConnections();
        await within(new Promise(resolve => upstream.close(resolve)), 1000, '시험 서버가 닫히지 않았다');
      };
      subtest.after(close);
      upstream.listen(0, '127.0.0.1');
      await once(upstream, 'listening');
      const url = 'http://127.0.0.1:' + upstream.address().port + '/messages';
      const external = new AbortController();
      const gen = createGenerationService({ env, timeoutMs: cause === 'disconnect' ? LIVE_TIMEOUT_MS : 500,
        fetchImpl: (_, req) => fetch(url, req), log: quiet });
      try {
        const result = gen({ ...pair, events: [], signal: external.signal, reserve: async () => {} }).catch(e => e);
        await within(received.promise, 3000, '상류 요청 두 건이 도착하지 않았다');
        if (cause === 'disconnect') external.abort();
        assert.equal((await within(result, 3000, '생성기가 종료되지 않았다')).status, cause === 'disconnect' ? 499 : 504);
        await within(stopped.promise, 3000, '상류 연결 두 개가 닫히지 않았다');
      } finally {
        await close();
      }
    });
  }
});
