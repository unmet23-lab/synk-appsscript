'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {createSolioByokProviders} = require('../src/solio-byok-providers.cjs');

const table = [
  {provider: 'claude', id: 'claude-haiku-4-5-20251001', origin: 'https://api.anthropic.com', path: '/v1/messages',
    key: ['sk-', 'ant-', 'offline-only-synthetic'].join(''), metadata: id => ({id}), ceiling: 6149,
    reply: {content: [{type: 'text', text: 'A'}, {type: 'thinking', text: 'hidden'}, {type: 'text', text: 'B'}],
      usage: {input_tokens: 15, output_tokens: 8}}},
  {provider: 'openai', id: 'gpt-6-luna', origin: 'https://api.openai.com', path: '/v1/chat/completions',
    key: ['sk-', 'offline-only-synthetic'].join(''), metadata: id => ({id}), ceiling: 1026,
    reply: {choices: [{message: {content: 'AB'}}], usage: {prompt_tokens: 15, completion_tokens: 8, total_tokens: 23}}},
  {provider: 'gemini', id: 'gemini-3.5-flash-lite', origin: 'https://generativelanguage.googleapis.com',
    path: '/v1beta/models/gemini-3.5-flash-lite:generateContent', key: 'AIza' + 'x'.repeat(35), ceiling: 2869,
    metadata: id => ({name: 'models/' + id, supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576}),
    reply: {candidates: [{content: {parts: [{text: 'A'}, {thought: true, text: 'hidden'}, {text: 'B'}]}}],
      usageMetadata: {promptTokenCount: 15, totalTokenCount: 23, candidatesTokenCount: 2, thoughtsTokenCount: 6}}},
];
const json = (value, status = 200) => new Response(JSON.stringify(value), {status});
const adapted = (provider, fetch) => createSolioByokProviders({fetch})[provider];
function send(adapter, key, options = {}) {
  const quote = adapter.prepare({text: 'local synthetic request'});
  return adapter.execute({key, request: quote.request, maxTokens: quote.maxTokens, ...options});
}

for (const spec of table) {
  const {provider, id, key} = spec;
  test(provider + ' verifies only the expected fixed-model metadata with a non-generating request', async () => {
    const seen = [];
    const adapter = adapted(provider, async (url, init) => {
      seen.push({url, init});
      return json(spec.metadata(id));
    });
    assert.equal(await adapter.verifyKey(key), true);
    const [{url, init}] = seen;
    assert.equal(seen.length, 1);
    assert.equal(new URL(url).origin, spec.origin);
    assert.ok(url.endsWith('/models/' + id));
    assert.ok(!url.includes(key));
    assert.equal(init.method, 'GET');
    assert.equal(init.body, undefined);
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
    assert.equal(await adapted(provider, async () => json(spec.metadata('other-model'))).verifyKey(key), false);
  });

  test(provider + ' quotes an exact question-bound ceiling and serializes only allowed billing fields', async () => {
    let calls = 0;
    const adapter = adapted(provider, async (url, init) => {
      calls++;
      assert.equal(url, spec.origin + spec.path);
      assert.equal(init.method, 'POST');
      assert.equal(init.redirect, 'error');
      assert.equal(init.referrerPolicy, 'no-referrer');
      assert.ok(init.signal instanceof AbortSignal);
      const body = JSON.parse(init.body);
      assert.ok(!JSON.stringify(body).includes(key));
      assert.ok(!JSON.stringify(body).includes('override'));
      assert.ok(Object.values(init.headers).some(value => value === key || value === 'Bearer ' + key));
      if (provider !== 'gemini') assert.equal(body.model, id);
      assert.equal(body.max_tokens ?? body.max_completion_tokens ?? body.generationConfig.maxOutputTokens, 1024);
      return json(spec.reply);
    });
    const quote = adapter.prepare({text: 'hello', model: 'override', tools: ['override'], headers: {override: key}});
    const estimated = Math.ceil((quote.maxTokens.inputTokens * quote.rates.inputMicrosPerMillion
      + quote.maxTokens.outputTokens * quote.rates.outputMicrosPerMillion) / 1000000);
    assert.equal(estimated, spec.ceiling);
    const result = await adapter.execute({key, request: {...quote.request, url: 'override', model: 'override'},
      maxTokens: quote.maxTokens});
    assert.equal(calls, 1);
    assert.deepEqual(result, {value: 'AB', usage: {inputTokens: 15, outputTokens: 8}});
  });

  test(provider + ' does not send if the quoted maximum, text or key belongs to another request shape', async () => {
    const adapter = adapted(provider, () => assert.fail('unexpected HTTP call'));
    for (const text of [undefined, ['part'], '   ', '가'.repeat(11000)]) {
      assert.throws(() => adapter.prepare({text}), /invalid_text/);
    }
    await assert.rejects(send(adapter, key, {maxTokens: {inputTokens: 1, outputTokens: 1}}), /invalid_quote/);
    await assert.rejects(send(adapter, key, {request: {text: ''}}), /invalid_text/);
    await assert.rejects(adapter.verifyKey(table.find(s => s.provider !== provider).key), /invalid_key/);
  });

  test(provider + ' handles missing usage conservatively and preserves no provider message in a transport error', async () => {
    const response = {...spec.reply};
    delete response.usage;
    delete response.usageMetadata;
    const adapter = adapted(provider, async () => json(response));
    assert.deepEqual(await send(adapter, key), {value: 'AB', usage: null});
    let count = 0;
    const network = adapted(provider, async () => { count++; throw new Error(key); });
    await assert.rejects(send(network, key), e => e.code === 'provider_unavailable' && !e.unbilled && !e.stack.includes(key));
    assert.equal(count, 1);
  });

  test(provider + ' preserves 402 even when the response is not JSON and never exports the raw error body', async () => {
    const adapter = adapted(provider, async () => new Response(key, {status: 402}));
    await assert.rejects(send(adapter, key), e => e.status === 402 && e.unbilled === true && !String(e.stack).includes(key));
  });
}

test('Claude omits cache controls and refuses to undercount an unexpected cache write or malformed usage', async () => {
  const c = table[0];
  let fields = {input_tokens: 12, output_tokens: 9, cache_read_input_tokens: 3};
  const adapter = adapted(c.provider, async (_url, init) => {
    assert.ok(!init.body.includes('cache_control'));
    return json({...c.reply, usage: fields});
  });
  assert.deepEqual((await send(adapter, c.key)).usage, {inputTokens: 15, outputTokens: 9});
  fields.cache_creation_input_tokens = 200;
  assert.equal((await send(adapter, c.key)).usage, null);
  fields = {input_tokens: '12', output_tokens: 9};
  assert.equal((await send(adapter, c.key)).usage, null);
});

test('Gemini requires generation support and its recorded input ceiling at registration', async () => {
  const g = table[2];
  for (const change of [{supportedGenerationMethods: []}, {inputTokenLimit: 1048577}]) {
    const adapter = adapted(g.provider, async () => json({...g.metadata(g.id), ...change}));
    assert.equal(await adapter.verifyKey(g.key), false);
  }
});

test('Gemini omits hidden text but includes reasoning tokens and treats an inconsistent meter as unknown', async () => {
  const g = table[2];
  const meter = {promptTokenCount: 15, totalTokenCount: 30, candidatesTokenCount: 4, thoughtsTokenCount: 11};
  const adapter = adapted(g.provider, async () => json({...g.reply, usageMetadata: meter}));
  assert.deepEqual(await send(adapter, g.key), {value: 'AB', usage: {inputTokens: 15, outputTokens: 15}});
  meter.totalTokenCount = 20;
  assert.equal((await send(adapter, g.key)).usage, null);
});

test('OpenAI quota and Gemini invalid-key replies open a classified circuit without retaining echoed credentials', async () => {
  const [o, g] = table.slice(1);
  for (const [spec, status, body, code] of [[o, 429, {error: {code: 'insufficient_quota', message: o.key}}, 'insufficient_quota'],
    [g, 400, {error: {details: [{reason: 'API_KEY_INVALID'}], message: g.key}}, 'invalid_key']]) {
    const adapter = adapted(spec.provider, async () => json(body, status));
    await assert.rejects(send(adapter, spec.key), e =>
      e.code === code && e.unbilled === true && !String(e.stack).includes(spec.key));
  }
});

test('malformed, excessively large, or redirected successful responses are uncertain billed outcomes', async () => {
  const o = table[1];
  const bodies = [() => new Response('{'), () => new Response('x'.repeat(1048577)),
    () => { const response = json(o.reply); Object.defineProperty(response, 'redirected', {value: true}); return response; }];
  for (const response of bodies) {
    const adapter = adapted(o.provider, async () => response());
    await assert.rejects(send(adapter, o.key), e => e.code === 'invalid_provider_response' && !e.unbilled);
  }
});

const quoteOf = (provider, text) => {
  const quote = adapted(provider, () => assert.fail('unexpected HTTP call')).prepare({text});
  return Math.ceil((quote.maxTokens.inputTokens * quote.rates.inputMicrosPerMillion
    + quote.maxTokens.outputTokens * quote.rates.outputMicrosPerMillion) / 1000000);
};

test('[P2-3] 예약액은 문맥 창이 아니라 질문의 바이트와 최대 출력으로 잡아 작은 하루 예산에서도 쓸 수 있다', () => {
  // A one-cent daily budget used to refuse every question: the old quotes were $0.205 to $0.317.
  for (const {provider} of table) {
    const short = quoteOf(provider, '오늘 회의 요약해 줘');
    assert.ok(short < 10_000, provider + ' short question fits a $0.01 budget: ' + short);
    const longest = quoteOf(provider, 'a'.repeat(32768));
    assert.ok(longest < 50_000, provider + ' longest question stays below $0.05: ' + longest);
    assert.ok(longest > short);
  }
  // Multi-byte text holds one token per UTF-8 byte, never fewer.
  const quote = adapted('claude', () => assert.fail()).prepare({text: '가나다'});
  assert.equal(quote.maxTokens.inputTokens, Buffer.byteLength('가나다') + 1024);
});

test('[P2-3] 질문 바이트 안의 실제 사용량은 상한 위반이 아니고, 다른 질문의 견적으로는 보내지 않는다', async () => {
  const c = table[0];
  const text = 'x'.repeat(4000);
  const quote = adapted(c.provider, () => assert.fail()).prepare({text});
  const adapter = adapted(c.provider, async () => json({...c.reply, usage: {input_tokens: 4000, output_tokens: 1024}}));
  const reply = await adapter.execute({key: c.key, request: quote.request, maxTokens: quote.maxTokens});
  assert.ok(reply.usage.inputTokens <= quote.maxTokens.inputTokens);
  assert.ok(reply.usage.outputTokens <= quote.maxTokens.outputTokens);
  const other = adapted(c.provider, () => assert.fail()).prepare({text: 'short'});
  await assert.rejects(adapter.execute({key: c.key, request: quote.request, maxTokens: other.maxTokens}), /invalid_quote/);
});

test('[P2-4] 답을 만들지 않은 429 · 5xx 거절은 청구가 없어 예약을 풀고, 504는 보수적으로 남긴다', async () => {
  for (const spec of table) {
    for (const status of [429, 500, 502, 503, 529]) {
      const adapter = adapted(spec.provider, async () => json({error: {type: 'overloaded_error', message: spec.key}}, status));
      await assert.rejects(send(adapter, spec.key), e =>
        e.status === status && e.unbilled === true && !String(e.stack).includes(spec.key), spec.provider + ' ' + status);
    }
    const gateway = adapted(spec.provider, async () => json({error: {message: 'timeout'}}, 504));
    await assert.rejects(send(gateway, spec.key), e => e.status === 504 && e.unbilled === false);
  }
});

test('[P2-4] 연결 전에 끝난 네트워크 실패는 청구가 없고, 연결 뒤 시간 초과는 청구됐을 수 있다', async () => {
  const o = table[1];
  const failing = cause => adapted(o.provider, async () => { throw Object.assign(new TypeError('fetch failed'), {cause}); });
  for (const code of ['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT', 'CERT_HAS_EXPIRED',
    'ERR_TLS_CERT_ALTNAME_INVALID']) {
    await assert.rejects(send(failing(Object.assign(Error(o.key), {code})), o.key),
      e => e.code === 'provider_unavailable' && e.unbilled === true && !String(e.stack).includes(o.key), code);
  }
  const happyEyeballs = Object.assign(new AggregateError([Object.assign(Error(), {code: 'ECONNREFUSED'})]), {});
  await assert.rejects(send(failing(happyEyeballs), o.key), e => e.unbilled === true);
  for (const cause of [Object.assign(Error(), {code: 'ECONNRESET'}), Object.assign(Error(), {code: 'UND_ERR_SOCKET'}),
    new DOMException('timed out', 'TimeoutError')]) {
    await assert.rejects(send(failing(cause), o.key), e => e.code === 'provider_unavailable' && e.unbilled === false);
  }
});

test('[P2-1] 유료 답의 일반 낱말은 그대로 두고 실제 키만 가린다', async () => {
  const o = table[1];
  const prose = 'risk-management, SK-Hynix 실적, Bearer authentication 흐름, task-id와 sk-learn';
  const adapter = adapted(o.provider, async () => json({...o.reply,
    choices: [{message: {content: prose + ' / ' + o.key}}]}));
  const {value} = await send(adapter, o.key);
  assert.equal(value, prose + ' / [REDACTED]');
});
