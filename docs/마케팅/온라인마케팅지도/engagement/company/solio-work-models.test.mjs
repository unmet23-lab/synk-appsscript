import test from 'node:test';
import assert from 'node:assert/strict';
import { modelKeys, modelRequest, usageOf, usedTokens, holdTokens, requestBytes, readAnswer, connectionFailure, httpFailure } from './solio-work-models.mjs';

const schema = { type: 'object' }, job = { system: 's', user: 'u', schema, out: 50, effort: { luna: 'low', haiku: 'medium', sonnet: 'low' } };
const luna = { input_tokens: 100, input_tokens_details: { cached_tokens: 20, cache_write_tokens: 4 }, output_tokens: 5 };
const haiku = { input_tokens: 76, cache_creation_input_tokens: 4, cache_read_input_tokens: 20, output_tokens: 5 };
const deep = { prompt_cache_hit_tokens: 20, prompt_cache_miss_tokens: 76, completion_tokens: 5 };
const stamp = time => Date.parse('2026-12-16T' + time + ':00+09:00');

test('luna는 저장을 끄고 답 꼴을 지정하며 글 조각을 차례로 잇는다', () => {
  const { url, headers, body } = modelRequest('luna', 'k', job);
  assert.equal(url, 'https://api.openai.com/v1/responses');
  assert.equal(headers.authorization, 'Bearer k');
  assert.deepEqual(body, { model: 'gpt-6-luna', instructions: 's', input: 'u', store: false, service_tier: 'default',
    reasoning: { effort: 'low' }, max_output_tokens: 50, text: { format: { type: 'json_schema', name: 'answer', strict: true, schema } } });
  const output = ['{', '}'].map(text => ({ content: [{ type: 'output_text', text }] }));
  assert.deepEqual(readAnswer('luna', { status: 'completed', output, usage: luna }).value, {});
  output.push({ content: [{ type: 'refusal' }] });
  assert.equal(readAnswer('luna', { status: 'completed', output }).kind, 'refusal');
  assert.equal(readAnswer('luna', { status: 'incomplete' }).kind, 'length');
  assert.equal(readAnswer('luna', { status: 'incomplete', incomplete_details: { reason: 'content_filter' } }).kind, 'refusal');
  assert.equal(readAnswer('luna', { status: 'in_progress' }).kind, 'provider');
});

test('deepseek은 첫 글 끝에 json 낱말과 답 꼴을 붙이고 끝난 답만 읽는다', () => {
  const { url, headers, body } = modelRequest('deepseek', 'k', job);
  assert.equal(url, 'https://api.deepseek.com/chat/completions');
  assert.equal(headers.authorization, 'Bearer k');
  const content = 's\n\n답은 아래 꼴을 따르는 json 객체 하나로 씁니다.\n' + JSON.stringify(schema);
  assert.deepEqual(body, { model: 'deepseek-flash', messages: [{ role: 'system', content }, { role: 'user', content: 'u' }],
    response_format: { type: 'json_object' }, max_tokens: 50, stream: false });
  for (const [finish_reason, kind] of [['stop', 'answer'], ['length', 'length'], ['content_filter', 'refusal']]) {
    assert.equal(readAnswer('deepseek', { choices: [{ finish_reason, message: { content: '{}' } }] }).kind, kind);
  }
});

test('haiku는 지정한 머리글과 출력 설정만 보내며 거절과 길이 끊김을 가른다', () => {
  const { url, headers, body } = modelRequest('haiku', 'k', job);
  assert.equal(url, 'https://api.anthropic.com/v1/messages');
  assert.deepEqual(headers, { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', 'x-api-key': 'k' });
  assert.deepEqual(body, { model: 'claude-haiku-5-5', max_tokens: 50, system: 's', messages: [{ role: 'user', content: 'u' }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } } });
  assert.equal(readAnswer('haiku', { stop_reason: 'refusal' }).kind, 'refusal');
  assert.equal(readAnswer('haiku', { stop_reason: 'max_tokens' }).kind, 'length');
  assert.equal(readAnswer('haiku', { stop_reason: 'end_turn', content: [{ type: 'text', text: '{' }] }).kind, 'invalid');
  assert.equal(readAnswer('haiku', { stop_reason: 'end_turn', content: [{ type: 'text', text: '{}' }] }).kind, 'answer');
  // 글을 꺼내지 못한 답도 읽은 사용량은 남긴다.
  const usage = { input_tokens: 9000, output_tokens: 3 };
  for (const stop_reason of ['end_turn', 'pause_turn', 'stop_sequence']) {
    assert.deepEqual(readAnswer('haiku', { stop_reason, content: [], usage }), { kind: 'provider', usage: { in: 9000, cw: 0, cr: 0, out: 3 } });
  }
});

test('sonnet은 haiku와 모델 이름, 생각 세기만 다르게 보내고 쓴 양을 스무 배로 센다', () => {
  const small = modelRequest('haiku', 'k', job), big = modelRequest('sonnet', 'k', job);
  assert.deepEqual(big, { ...small, body: { ...small.body, model: 'claude-sonnet-5-6', output_config: { ...small.body.output_config, effort: 'low' } } });
  const env = { SOLIO_WORK_ANTHROPIC_API_KEY: 'a', SOLIO_WORK_OPENAI_API_KEY: 'b' };
  assert.deepEqual(modelKeys('sonnet', env), modelKeys('haiku', env));
  const used = usageOf('sonnet', haiku);
  assert.deepEqual(used, usageOf('haiku', haiku));
  assert.deepEqual([usedTokens('haiku', 0, used), usedTokens('sonnet', 0, used)], [108, 2160]);
  assert.equal(holdTokens('sonnet', 0, 11, 4), 50675);
  assert.equal(readAnswer('sonnet', { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"a":1}' }] }).value.a, 1);
  // 답이 정한 꼴에 끝내 맞지 않으면 글이 와도 쓰지 않는다. 읽은 사용량은 남긴다.
  assert.deepEqual(readAnswer('sonnet', { stop_reason: 'schema_enforcement_failed', content: [{ type: 'text', text: '{}' }], usage: { input_tokens: 9, output_tokens: 1 } }),
    { kind: 'provider', usage: { in: 9, cw: 0, cr: 0, out: 1 } });
  assert.equal(httpFailure('sonnet', 400, { error: { message: 'Your credit balance is too low.' } }).kind, 'key');
});

test('모델마다 다른 사용량을 같은 네 칸에 옮긴다', () => {
  const expected = { in: 76, cw: 4, cr: 20, out: 5 };
  assert.deepEqual(usageOf('luna', luna), expected);
  assert.deepEqual(usageOf('luna', { ...luna, input_tokens_details: { cached_tokens: 20 }, cache_write_tokens: 4 }), expected);
  assert.deepEqual(usageOf('haiku', haiku), expected);
  assert.deepEqual(usageOf('deepseek', deep), { ...expected, cw: 0 });
  assert.deepEqual(usageOf('deepseek', { prompt_tokens: 30, completion_tokens: 1 }), { in: 30, cw: 0, cr: 0, out: 1 });
  assert.deepEqual(usageOf('deepseek', { ...deep, prompt_tokens: 96 }), { ...expected, cw: 0 });
  assert.equal(usedTokens('haiku', 0, expected), 108);
  assert.equal(usedTokens('luna', 0, { ...expected, cw: 1 }), 105);
  assert.equal(holdTokens('haiku', 0, 11, 4), 2534);
});

test('읽은 양이나 쓴 양이 빠졌거나 수가 잘못됐으면 못 읽은 것으로 친다', () => {
  for (const [m, u] of [['luna', { ...luna, input_tokens: 23 }], ['luna', { ...luna, input_tokens: undefined }], ['luna', { ...luna, output_tokens: undefined }],
    ['luna', { ...luna, input_tokens_details: { cached_tokens: '20' } }], ['luna', { ...luna, cache_write_tokens: -1 }],
    ['haiku', { ...haiku, output_tokens: -1 }], ['haiku', { ...haiku, input_tokens: null }], ['haiku', { ...haiku, cache_read_input_tokens: 0.5 }],
    ['deepseek', { ...deep, completion_tokens: 1.5 }], ['deepseek', { prompt_cache_miss_tokens: 2, prompt_tokens: 5, completion_tokens: 1 }],
    ['deepseek', { prompt_tokens: 1000, prompt_cache_miss_tokens: 0, prompt_cache_hit_tokens: 0, completion_tokens: 1 }]]) {
    assert.equal(usageOf(m, u), null);
  }
});

test('캐시 칸을 빼거나 비워 보낸 답은 캐시를 쓰지 않은 것으로 센다', () => {
  const plain = { in: 100, cw: 0, cr: 0, out: 5 };
  for (const usage of [{ input_tokens: 100, output_tokens: 5 }, { input_tokens: 100, input_tokens_details: {}, output_tokens: 5 },
    { input_tokens: 100, input_tokens_details: { cached_tokens: 0 }, output_tokens: 5 }]) assert.deepEqual(usageOf('luna', usage), plain);
  assert.deepEqual(usageOf('luna', { ...luna, input_tokens_details: { cached_tokens: 20 } }), { in: 80, cw: 0, cr: 20, out: 5 });
  assert.deepEqual(usageOf('haiku', { input_tokens: 100, output_tokens: 5 }), plain);
  assert.deepEqual(usageOf('haiku', { input_tokens: 100, cache_creation_input_tokens: null, cache_read_input_tokens: null, output_tokens: 5 }), plain);
});

test('deepseek의 배수는 한국 평일 시각을 따르고 1분 안에 값이 오르면 높게 세며 마지막에 한 번 올린다', () => {
  const used = at => usedTokens('deepseek', at, { in: 1, cr: 0, cw: 0, out: 0 });
  for (const time of ['09:58', '13:00', '14:58', '19:00']) assert.equal(used(stamp(time)), 2);
  for (const time of ['09:59', '10:00', '12:59', '14:59', '15:00', '18:59']) assert.equal(used(stamp(time)), 3);
  assert.equal(used(stamp('11:00') + 3 * 86400000), 2);
  assert.equal(holdTokens('deepseek', stamp('10:00'), 10, 10), 7688);
});

test('잡는 양은 보내는 본문 전부를 캐시 쓰기로 세고 답 상한을 다 쓴 양보다 적지 않다', () => {
  const at = stamp('09:59') + 30000;
  for (const model of ['luna', 'deepseek', 'haiku', 'sonnet']) {
    for (const system of ['s', '가'.repeat(3000), 'a"\\\n'.repeat(500)]) {
      const big = { ...job, system, user: '나'.repeat(1000) };
      const bytes = requestBytes(model, big);
      assert.ok(bytes >= Buffer.byteLength(system + big.user));
      const worst = { in: 0, cw: bytes + 2000, cr: 0, out: big.out };
      assert.ok(usedTokens(model, at, worst) <= holdTokens(model, at, bytes, big.out));
      assert.ok(usedTokens(model, at, { in: bytes + 2000, cw: 0, cr: 0, out: big.out }) <= holdTokens(model, at, bytes, big.out));
    }
  }
});

test('같은 열쇠는 한 번만 고르고 네 번째까지만 읽는다', () => {
  const name = 'SOLIO_WORK_OPENAI_API_KEY';
  const env = { [name]: 'a', [name + '_2']: 'a', [name + '_3']: ' ', [name + '_4']: 'b', [name + '_5']: 'c' };
  assert.deepEqual(modelKeys('luna', env).map(x => x.value), ['a', 'b']);
});

test('열쇠 거절과 설정 오류, 공급자 오류에서 쓴 양을 구분한다', () => {
  for (const status of [401, 402, 403]) assert.deepEqual(httpFailure('deepseek', status), { kind: 'key', usage: { in: 0, cw: 0, cr: 0, out: 0 } });
  for (const status of [400, 429]) {
    // 결제 거절은 모델이 읽지 않았으니 쓴 양이 없다.
    for (const k of ['type', 'code']) assert.deepEqual(httpFailure('luna', status, { error: { [k]: 'insufficient_quota' } }), { kind: 'key', usage: { in: 0, cw: 0, cr: 0, out: 0 } });
    assert.deepEqual(httpFailure('haiku', status, { error: { message: 'Your credit balance is too low.' } }), { kind: 'key', usage: { in: 0, cw: 0, cr: 0, out: 0 } });
  }
  for (const status of [400, 404, 413, 422]) assert.equal(httpFailure('haiku', status, { error: { message: 'x Your credit balance is too low' } }).kind, 'config');
  // 형을 적지 않은 거절과 시간 초과는 모델이 읽었는지 모른다.
  assert.equal(httpFailure('haiku', 400, { error: { message: 'x' } }).usage, null);
  assert.equal(httpFailure('haiku', 400, { error: { type: 'invalid_request_error' } }).usage.in, 0);
  for (const status of [429, 500]) assert.equal(httpFailure('luna', status).usage, null);
  for (const status of [408, 504]) assert.equal(httpFailure('luna', status, { error: { type: 'api_error' } }).usage, null);
  assert.equal(httpFailure('haiku', 503, { error: { type: 'timeout_error' } }).usage, null);
  for (const status of [429, 500, 503, 529]) assert.equal(httpFailure('luna', status, { error: { type: 'api_error' } }).usage.in, 0);
});

test('연결 전에 실패한 시도만 쓴 양을 0으로 둔다', () => {
  for (const code of ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']) {
    assert.equal(connectionFailure({ cause: { code } }).usage.out, 0);
  }
  assert.equal(connectionFailure({ cause: { code: 'ECONNRESET' } }).usage, null);
});
