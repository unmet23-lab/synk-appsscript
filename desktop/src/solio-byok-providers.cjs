'use strict';

const {classifyProviderError, maskProviderResult} = require('./byok-fallback-vault.cjs');

const OUTPUT = 1024;
const MAX_BYTES = 1024 * 1024;
const MAX_TEXT_BYTES = 32768;
// Message framing (role markers, BOS and similar) on top of the question text itself.
const FRAMING_TOKENS = 1024;
// Failures before any request byte left this PC: name lookup, refused or unreachable
// connections and TLS setup. A timeout or a reset after connecting may follow a billed
// generation, so those keep the conservative estimate.
const UNSENT_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'EAI_NONAME', 'EAI_FAIL', 'ECONNREFUSED', 'ENETUNREACH',
  'EHOSTUNREACH', 'ENETDOWN', 'EHOSTDOWN', 'UND_ERR_CONNECT_TIMEOUT']);
const TLS_SETUP = /^(?:ERR_TLS_|ERR_SSL_|CERT_|UNABLE_TO_|DEPTH_ZERO_|SELF_SIGNED_)/u;
const amount = n => Number.isSafeInteger(n) && n >= 0;
const caps = (inputTokens, outputTokens) => ({inputTokens, outputTokens});
const rates = (inputMicrosPerMillion, outputMicrosPerMillion) => ({inputMicrosPerMillion, outputMicrosPerMillion});
const usage = (input, output) => amount(input) && amount(output) ? caps(input, output) : null;
const error = (code, unbilled = false) => Object.assign(new Error(code), {code, unbilled});
function textOnly(value) {
  if (typeof value !== 'string' || !value.trim() || Buffer.byteLength(value) > MAX_TEXT_BYTES) throw error('invalid_text', true);
  return value;
}

// Every provider tokenizer here is byte-level BPE or SentencePiece with byte fallback, so a
// token covers at least one UTF-8 byte of the question. Holding the text's bytes plus framing,
// instead of the whole context window, lets a small daily budget still afford a short question.
// A report above this cap is a meter overrun: its real cost is recorded and the key is paused.
function inputCap(spec, text) {
  return Math.min(spec.input, Buffer.byteLength(text) + FRAMING_TOKENS);
}

function unsent(failure) {
  try {
    for (const layer of [failure, failure?.cause, failure?.cause?.errors?.[0], failure?.cause?.cause]) {
      const code = layer?.code;
      if (typeof code === 'string' && (UNSENT_CODES.has(code) || TLS_SETUP.test(code))) return true;
    }
  } catch { /* An unreadable error proves nothing about delivery. */ }
  return false;
}

// Provider error replies carry no generated answer and are not billed: rate limits (429)
// and server failures (5xx). A gateway timeout (504) may hide a finished generation.
function unbilledStatus(status) {
  return status === 401 || status === 402 || status === 429 || (status >= 500 && status <= 599 && status !== 504);
}

// Pinned public API models and global standard prices, 2026-12-03. No tools,
// premium service tier, retained contexts, server retries or multimodal inputs.
const models = {
  claude: {
    // https://platform.claude.com/docs/en/models/haiku-4-5/overview
    id: 'claude-haiku-4-5-20251001', input: 200000, prices: rates(1000000, 5000000),
    keyFormat: /^sk-ant-[A-Za-z0-9_-]{10,}$/,
    modelBase: 'https://api.anthropic.com/v1/models/', endpoint: 'https://api.anthropic.com/v1/messages',
    headers: key => ({'x-api-key': key, 'anthropic-version': '2023-06-01'}),
    accepts: (model, id) => model?.id === id,
    body: (model, text) => ({model, max_tokens: OUTPUT, service_tier: 'standard_only', messages: [{role: 'user', content: text}]}),
    unpack(data) {
      const u = data.usage;
      // Cache writes require an explicit cache_control which this adapter never sends.
      const cached = u?.cache_read_input_tokens ?? 0;
      const meter = amount(u?.input_tokens) && amount(cached) && !u.cache_creation_input_tokens
        ? usage(u.input_tokens + cached, u.output_tokens) : null;
      return {value: parts(data.content, item => item.type === 'text'), usage: meter};
    },
  },
  openai: {
    // https://developers.openai.com/api/docs/models/gpt-6-luna
    // Reserve the >272K tier incl. 1.25x cache writes, even for short prompts.
    id: 'gpt-6-luna', input: 922000, prices: rates(250000, 750000),
    keyFormat: /^sk-(?!ant-)[A-Za-z0-9_-]{10,}$/,
    modelBase: 'https://api.openai.com/v1/models/', endpoint: 'https://api.openai.com/v1/chat/completions',
    headers: key => ({authorization: 'Bearer ' + key}), accepts: (model, id) => model?.id === id,
    body: (model, text) => ({model, max_completion_tokens: OUTPUT, service_tier: 'default', store: false,
      messages: [{role: 'user', content: text}]}),
    unpack(data) {
      const u = data.usage;
      const meter = usage(u?.prompt_tokens, u?.completion_tokens);
      const consistent = meter && (u.total_tokens == null || u.total_tokens === meter.inputTokens + meter.outputTokens);
      return {value: data.choices?.[0]?.message?.content, usage: consistent ? meter : null};
    },
  },
  gemini: {
    // https://aistudio.google.com/docs/models/gemini-3.5-flash-lite
    // https://aistudio.google.com/docs/thinking#token-limits
    id: 'gemini-3.5-flash-lite', input: 1048576, prices: rates(300000, 2500000),
    keyFormat: /^AIza[A-Za-z0-9_-]{35}$/,
    modelBase: 'https://generativelanguage.googleapis.com/v1beta/models/',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    headers: key => ({'x-goog-api-key': key}),
    accepts: (model, id) => model?.name === 'models/' + id && Array.isArray(model.supportedGenerationMethods)
      && model.supportedGenerationMethods.includes('generateContent') && model.inputTokenLimit === 1048576,
    body: (_id, text) => ({contents: [{role: 'user', parts: [{text}]}],
      generationConfig: {candidateCount: 1, maxOutputTokens: OUTPUT}}),
    unpack(data) {
      const u = data.usageMetadata;
      const output = amount(u?.totalTokenCount) && amount(u?.promptTokenCount)
        ? u.totalTokenCount - u.promptTokenCount : null;
      const meter = usage(u?.promptTokenCount, output);
      // totalTokenCount includes the visible candidate and hidden reasoning.
      const visible = u?.candidatesTokenCount ?? 0, thoughts = u?.thoughtsTokenCount ?? 0;
      const consistent = meter && amount(visible) && amount(thoughts) && output >= visible + thoughts;
      return {value: parts(data.candidates?.[0]?.content?.parts, item => item.thought !== true),
        usage: consistent ? meter : null};
    },
  },
};

function parts(list, include) {
  return Array.isArray(list) ? list.filter(p => p && typeof p.text === 'string' && include(p)).map(p => p.text).join('') : '';
}

async function boundedJSON(response) {
  if (Number(response.headers.get('content-length')) > MAX_BYTES) {
    await response.body?.cancel();
    return null;
  }
  const chunks = [];
  let size = 0;
  if (!response.body) return null;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
}

function createSolioByokProviders({fetch = globalThis.fetch} = {}) {
  if (typeof fetch !== 'function') throw error('transport_unavailable');
  function make(provider, spec) {
    async function send(key, verify, text) {
      if (typeof key !== 'string' || key.length > 512 || key !== key.trim() || !spec.keyFormat.test(key)) {
        throw error('invalid_key', true);
      }
      let response;
      try {
        response = await fetch(verify ? spec.modelBase + spec.id : spec.endpoint, {
          method: verify ? 'GET' : 'POST', headers: {'content-type': 'application/json', ...spec.headers(key)},
          redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
          signal: AbortSignal.timeout(verify ? 15000 : 60000),
          ...(verify ? {} : {body: JSON.stringify(spec.body(spec.id, text))}),
        });
      } catch (failure) { throw error('provider_unavailable', unsent(failure)); }
      let data = null;
      try { data = await boundedJSON(response); } catch { /* HTTP refusal still carries its status. */ }
      if (!response.ok) {
        const rejected = classifyProviderError({status: response.status, body: data}, provider);
        rejected.unbilled = unbilledStatus(response.status) ||
          ['invalid_key', 'invalid_api_key', 'insufficient_quota'].includes(rejected.code);
        throw rejected;
      }
      if (response.redirected || !data || typeof data !== 'object') throw error('invalid_provider_response');
      return data;
    }
    return Object.freeze({
      async verifyKey(key) { return spec.accepts(await send(key, true), spec.id); },
      prepare({text} = {}) {
        const question = textOnly(text);
        return {request: {text: question}, rates: {...spec.prices}, maxTokens: caps(inputCap(spec, question), OUTPUT)};
      },
      async execute({key, request, maxTokens} = {}) {
        const question = textOnly(request?.text);
        if (maxTokens?.inputTokens !== inputCap(spec, question) || maxTokens.outputTokens !== OUTPUT) {
          throw error('invalid_quote', true);
        }
        const data = await send(key, false, question);
        const result = spec.unpack(data);
        // The answer only loses key material; ordinary words such as "risk-management" stay.
        return {value: typeof result.value === 'string' ? maskProviderResult(result.value, [key]) : '', usage: result.usage};
      },
    });
  }
  return Object.freeze(Object.fromEntries(Object.entries(models).map(([name, spec]) => [name, make(name, spec)])));
}

module.exports = {createSolioByokProviders};
