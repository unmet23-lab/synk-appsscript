import { peakAt } from './solio-work-time.mjs';

export const MODELS = Object.freeze(['luna', 'deepseek', 'haiku', 'sonnet']);
const CLAUDE = 'https://api.anthropic.com/v1/messages';
const provider = {
  luna: ['OPENAI', 'https://api.openai.com/v1/responses', 'gpt-6-luna'],
  deepseek: ['DEEPSEEK', 'https://api.deepseek.com/chat/completions', 'deepseek-flash'],
  haiku: ['ANTHROPIC', CLAUDE, 'claude-haiku-5-5'],
  sonnet: ['ANTHROPIC', CLAUDE, 'claude-sonnet-5-6'],
};
const claude = model => provider[model][1] === CLAUDE;
const UNSENT = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);
const zero = Object.freeze({ in: 0, cw: 0, cr: 0, out: 0 });
const whole = n => Number.isSafeInteger(n) && n >= 0;

export function modelKeys(model, env) {
  const prefix = 'SOLIO_WORK_' + provider[model][0] + '_API_KEY';
  const keys = [];
  for (const suffix of ['', '_2', '_3', '_4']) {
    const name = prefix + suffix, value = env[name];
    if (typeof value === 'string' && /^\S+$/.test(value) && !keys.some(k => k.value === value)) keys.push({ name, value });
  }
  return keys;
}

export function modelRequest(model, key, { system, user, schema, effort, out }) {
  const [, url, name] = provider[model];
  const headers = { 'content-type': 'application/json' };
  if (claude(model)) {
    headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
  } else headers.authorization = 'Bearer ' + key;

  const message = { role: 'user', content: user };
  if (model === 'luna') {
    return { url, headers, body: { model: name, instructions: system, input: user, store: false, service_tier: 'default',
      reasoning: { effort: effort.luna }, max_output_tokens: out,
      text: { format: { type: 'json_schema', name: 'answer', strict: true, schema } } } };
  }
  if (model === 'deepseek') {
    // 딥시크의 JSON 답은 보내는 글에 json 낱말이 있어야 받는다.
    const content = system + '\n\n답은 아래 꼴을 따르는 json 객체 하나로 씁니다.\n' + JSON.stringify(schema);
    return { url, headers, body: { model: name, messages: [{ role: 'system', content }, message],
      response_format: { type: 'json_object' }, max_tokens: out, stream: false } };
  }
  return { url, headers, body: { model: name, max_tokens: out, system, messages: [message],
    output_config: { effort: effort[model], format: { type: 'json_schema', schema } } } };
}

// 캐시를 쓰지 않은 답은 그 칸을 빼거나 비워 보낼 수 있다. 그때는 0으로 보고, 적혀 있는데 수가 아니면 못 읽은 것으로 친다.
export function usageOf(model, usage) {
  if (!usage) return null;
  let amounts;
  if (model === 'luna') {
    const detail = usage.input_tokens_details;
    const cw = usage.cache_write_tokens ?? detail?.cache_write_tokens ?? 0, cr = detail?.cached_tokens ?? 0;
    if (![usage.input_tokens, cw, cr].every(whole)) return null;
    amounts = { in: usage.input_tokens - cw - cr, cw, cr, out: usage.output_tokens };
  } else if (model === 'deepseek') {
    const split = Object.hasOwn(usage, 'prompt_cache_miss_tokens') || Object.hasOwn(usage, 'prompt_cache_hit_tokens');
    // 합과 나눈 칸이 함께 오면 서로 맞을 때만 믿는다.
    if (split && Object.hasOwn(usage, 'prompt_tokens')
      && usage.prompt_cache_miss_tokens + usage.prompt_cache_hit_tokens !== usage.prompt_tokens) return null;
    amounts = { in: split ? usage.prompt_cache_miss_tokens : usage.prompt_tokens, cw: 0,
      cr: split ? usage.prompt_cache_hit_tokens : 0, out: usage.completion_tokens };
  } else {
    amounts = { in: usage.input_tokens, cw: usage.cache_creation_input_tokens ?? 0, cr: usage.cache_read_input_tokens ?? 0, out: usage.output_tokens };
  }
  return Object.values(amounts).every(whole) ? amounts : null;
}

// 쓴 양은 haiku의 들어가는 토큰 하나를 1로 센다. sonnet은 들어가고 나오는 값이 모두 그 스무 배다.
// 딥시크는 값이 두 배인 시간대에 걸치기만 해도 높은 배수로 센다. 한 시도는 1분 안에 끝난다.
const factor = (model, at) => model === 'sonnet' ? 20 : model !== 'deepseek' ? 1 : peakAt(at) || peakAt(at + 60000) ? 3 : 1.5;

export function usedTokens(model, at, usage) {
  if (!usage) return null;
  const scaled = (usage.in * 20 + usage.cw * 25 + usage.cr * 2 + usage.out * 100) * factor(model, at);
  return Number.isSafeInteger(scaled) ? Math.ceil(scaled / 20) : null;
}

export function requestBytes(model, job) {
  return Buffer.byteLength(JSON.stringify(modelRequest(model, '', job).body));
}

// 잡는 양은 실제로 쓸 수 있는 양의 위쪽 한계다. 한 토큰은 적어도 1바이트이므로 보내는 본문의 바이트 수를 넘지 않는다.
// 그 전부와 공급자가 덧붙이는 틀(2,000)을 캐시 쓰기 값(1.25배)으로 세고, 답 상한을 모두 쓴 양(5배)을 더한다.
export function holdTokens(model, at, bytes, out) {
  return Math.ceil(((bytes + 2000) * 25 + out * 100) * factor(model, at) / 20);
}

export function connectionFailure(error) {
  return { kind: 'provider', usage: UNSENT.has(error?.cause?.code ?? error?.code) ? zero : null };
}

// 오류 글에는 보낸 글이 섞일 수 있어 기록할 형도 아는 이름만 고른다.
const types = new Set(['invalid_request_error', 'invalid_request', 'request_too_large', 'not_found_error',
  'invalid_json', 'invalid_parameter', 'unprocessable_entity_error', 'context_length_exceeded', 'invalid_model']);

export function httpFailure(model, status, data) {
  const error = data?.error;
  const type = typeof error?.type === 'string' ? error.type : '';
  const exhausted = claude(model) ? typeof error?.message === 'string' && error.message.startsWith('Your credit balance is too low')
    : model === 'luna' && [type, error?.code].includes('insufficient_quota');
  // 인증과 결제 거절, 공급자가 형을 적어 보낸 거절만 쓴 양이 없다고 본다. 시간 초과는 모델이 이미 읽었을 수 있다.
  const timeout = [408, 504].includes(status) || type === 'timeout_error';
  const usage = [401, 402, 403].includes(status) || exhausted || (type && !timeout) ? zero : null;
  if ([401, 402, 403].includes(status) || ([400, 429].includes(status) && exhausted)) return { kind: 'key', usage };
  if ([400, 404, 413, 422].includes(status)) return { kind: 'config', usage, status, type: types.has(type) ? type : null };
  return { kind: 'provider', usage };
}

export function readAnswer(model, data) {
  const usage = usageOf(model, data?.usage);
  let text;
  if (model === 'luna') {
    const parts = Array.isArray(data?.output) ? data.output.flatMap(item => Array.isArray(item?.content) ? item.content : []) : [];
    if (parts.some(x => x?.type === 'refusal') || data?.incomplete_details?.reason === 'content_filter') return { kind: 'refusal', usage };
    if (data?.status === 'incomplete') return { kind: 'length', usage };
    if (data?.status === 'completed') text = joinText(parts, 'output_text');
  } else if (model === 'deepseek') {
    const choice = data?.choices?.[0];
    if (choice?.finish_reason === 'content_filter') return { kind: 'refusal', usage };
    if (choice?.finish_reason === 'length') return { kind: 'length', usage };
    if (choice?.finish_reason === 'stop') text = choice.message?.content;
  } else {
    if (data?.stop_reason === 'refusal') return { kind: 'refusal', usage };
    if (data?.stop_reason === 'max_tokens') return { kind: 'length', usage };
    if (data?.stop_reason === 'end_turn') text = joinText(data.content, 'text');
  }
  if (typeof text !== 'string') return { kind: 'provider', usage };
  try { return { kind: 'answer', usage, value: JSON.parse(text) }; }
  catch { return { kind: 'invalid', usage }; }
}

function joinText(parts, type) {
  if (!Array.isArray(parts)) return;
  const chunks = parts.filter(part => part?.type === type);
  if (chunks.length && chunks.every(part => typeof part.text === 'string')) return chunks.map(part => part.text).join('');
}
