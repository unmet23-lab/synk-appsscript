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
    // GA3: Google AI Studio의 기존 AIza(39자)와 새 AQ. 키 형식을 모두 받아들이고 실제 검증은 공급자에 맡긴다
    keyFormat: /^(?:AIza[A-Za-z0-9_-]{35}|AQ\.[A-Za-z0-9._-]{20,})$/,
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

// ───────────── 디자인실 전용(2026-12-08 설계 2.2 (4)) ─────────────
// 질문 경로(ask)의 OUTPUT 1024와 모델은 그대로 두고, 본체 안의 디자인실만 이 어댑터를 쓴다.
// 예약은 표준 단가와 최대 토큰으로 잡고, 공급자가 알린 실제 사용량으로 정산한다.
const DESIGN_OUTPUT = 16384;
const DESIGN_MAX_PROMPT_BYTES = 160 * 1024;
const DESIGN_MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const DESIGN_TIMEOUT = Object.freeze({text: 240000, image: 35000});
const DESIGN_MAX_SCHEMA_BYTES = 64 * 1024;
const IMAGE_SIZES = new Set(['1024x1024', '1536x1024', '1024x1536']);
const UNBILLED_CLAUDE_REFUSAL_CATEGORIES = new Set([undefined, null, 'cyber', 'general_harms']);
const designText = {
  // https://platform.claude.com/docs/en/about-claude/pricing (Sonnet 5.5 standard $2 / $10 per MTok).
  // claude-sonnet-4-5-20250929는 2026-11-30에 종료됐다(GA1)
  claude: {...models.claude, id: 'claude-sonnet-5-5', prices: rates(2000000, 10000000),
    body: (model, text, out) => ({model, max_tokens: out, service_tier: 'standard_only', messages: [{role: 'user', content: text}]}),
    unpack(data) {
      const base = models.claude.unpack(data);
      // r7 GB1 · r8 GA2: Anthropic 출력 전 무과금 거절은 빈 content, output_tokens === 0, 무과금 범주(cyber · general_harms · 미지정)만 허용한다(bio · frontier_llm · reasoning_extraction은 과금 유지)
      const noBlocks = Array.isArray(data?.content) && data.content.length === 0;
      const unbilledRefusal = data?.stop_reason === 'refusal' && noBlocks && !String(base.value || '').trim()
        && base.usage !== null && data?.usage?.output_tokens === 0
        && UNBILLED_CLAUDE_REFUSAL_CATEGORIES.has(data?.stop_details?.category);
      return {...base, truncated: data?.stop_reason === 'max_tokens', refused: data?.stop_reason === 'refusal' && !unbilledRefusal, unbilledRefusal};
    }},
  // GA5 · r6 GB1: GPT-6 Luna <=272K 표준 단가(일반 입력 $0.10 · 캐시 읽기 $0.01 · 캐시 쓰기 $0.125(1.25x) · 출력 $0.50/MTok)
  openai: {...models.openai, prices: rates(100000, 500000), cacheWriteFactor: 1.25,
    body: (model, text, out) => ({model, max_completion_tokens: out, service_tier: 'default', store: false, messages: [{role: 'user', content: text}]}),
    unpack(data) {
      const u = data.usage;
      const totalIn = u?.prompt_tokens, outTok = u?.completion_tokens;
      const cached = u?.prompt_tokens_details?.cached_tokens ?? 0;
      const cacheWrite = u?.prompt_tokens_details?.cache_write_tokens ?? 0;
      const consistent = amount(totalIn) && amount(outTok) && amount(cached) && amount(cacheWrite) && (cached + cacheWrite) <= totalIn
        && (u.total_tokens == null || u.total_tokens === totalIn + outTok);
      const effIn = consistent ? (totalIn - cached - cacheWrite) + Math.ceil(cached / 10) + Math.ceil((cacheWrite * 5) / 4) : null;
      const fin = data?.choices?.[0]?.finish_reason;
      return {value: data.choices?.[0]?.message?.content, usage: consistent ? caps(effIn, outTok) : null, truncated: fin === 'length', refused: fin === 'content_filter'};
    }},
  // r6 GB2: Gemini 3.5 Flash-Lite 캐시 입력(0.1x) 할인 반영 및 MAX_TOKENS · SAFETY 감지
  gemini: {...models.gemini,
    body: (_id, text, out) => ({contents: [{role: 'user', parts: [{text}]}], generationConfig: {candidateCount: 1, maxOutputTokens: out}}),
    unpack(data) {
      const u = data.usageMetadata;
      const prompt = u?.promptTokenCount, total = u?.totalTokenCount;
      const output = amount(total) && amount(prompt) ? total - prompt : null;
      const visible = u?.candidatesTokenCount ?? 0, thoughts = u?.thoughtsTokenCount ?? 0, cached = u?.cachedContentTokenCount ?? 0;
      const consistent = amount(prompt) && amount(output) && amount(visible) && amount(thoughts) && amount(cached)
        && cached <= prompt && output >= visible + thoughts;
      const effIn = consistent ? (prompt - cached) + Math.ceil(cached / 10) : null;
      const fin = data?.candidates?.[0]?.finishReason;
      return {value: parts(data.candidates?.[0]?.content?.parts, item => item.thought !== true),
        usage: consistent ? usage(effIn, output) : null, truncated: fin === 'MAX_TOKENS', refused: fin === 'SAFETY' || fin === 'RECITATION'};
    }},
};
const geminiAspect = size => (size === '1536x1024' ? '3:2' : size === '1024x1536' ? '2:3' : '1:1');
const designImage = {
  // https://platform.openai.com/docs/pricing (gpt-image-2.6-flare standard: text in $5, image out $30 per MTok).
  // gpt-image-1은 2026-10-23에 종료됐다(GA2). outputCap 6240은 1024x1024 · 1536x1024 · 1024x1536 medium의 보수 상한이다.
  // 포장 판에서 sharp 없이 Electron nativeImage가 늘 디코딩 · 크기 검증 · 압축할 수 있게 JPEG로 받는다
  openai: {id: 'gpt-image-2.6-flare', prices: rates(5000000, 30000000), outputCap: 6240, endpoint: 'https://api.openai.com/v1/images/generations',
    headers: key => ({authorization: 'Bearer ' + key}), keyFormat: models.openai.keyFormat,
    body: (text, size) => ({model: 'gpt-image-2.6-flare', prompt: text, n: 1, size, quality: 'medium', complexity: 'medium', output_format: 'jpeg', moderation: 'auto'}),
    unpack(data) {
      const b64 = typeof data?.data?.[0]?.b64_json === 'string' ? data.data[0].b64_json : '';
      const u = data?.usage;
      // r7 GB3: total_tokens 합계 불일치나 이미지가 있는데 output_tokens가 0이면 보수 정산(usage: null)으로 넘긴다
      const meter = usage(u?.input_tokens, u?.output_tokens);
      const consistent = meter && (u?.total_tokens == null || u.total_tokens === meter.inputTokens + meter.outputTokens) && (!b64 || meter.outputTokens > 0);
      return {b64, mime: 'image/jpeg', usage: consistent ? meter : null};
    }},
  // GA2 · r5 GA3: https://aistudio.google.com/docs/models/gemini-3.1-flash-image#pricing
  // 공식 표준 단가: 입력 $0.50/MTok, 추론 $3/MTok(1단위), 이미지 출력 $60/MTok(20단위 · 1K=1,120토큰=$0.0672).
  // 출력 단가를 $3/MTok로 두고 이미지 토큰을 20배 환산하면 추론 1토큰도 반올림 오차 없이 정확히 합산된다(outputCap 40960 = 2048*20)
  gemini: {id: 'gemini-3.1-flash-image', prices: rates(500000, 3000000), outputCap: 40960, flat: false,
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent',
    headers: key => ({'x-goog-api-key': key}), keyFormat: models.gemini.keyFormat,
    body: (text, size) => ({contents: [{role: 'user', parts: [{text}]}],
      generationConfig: {candidateCount: 1, maxOutputTokens: 2048, responseModalities: ['IMAGE'], imageConfig: {aspectRatio: geminiAspect(size), imageSize: '1K'}}}),
    unpack(data) {
      const list = data?.candidates?.[0]?.content?.parts;
      const part = Array.isArray(list) ? list.find(p => typeof p?.inlineData?.data === 'string') : undefined;
      const u = data?.usageMetadata;
      const prompt = u?.promptTokenCount;
      const total = u?.totalTokenCount;
      const thoughts = u?.thoughtsTokenCount ?? 0;
      const rawOut = amount(total) && amount(prompt) && total >= prompt ? total - prompt : null;
      // r6 GB3 · r7 GB4: candidatesTokenCount가 총량과 어긋나거나 실제 이미지를 반환했는데 이미지 토큰이 0이면 보수 정산(usage: null)으로 넘긴다
      const hasCand = u?.candidatesTokenCount !== undefined;
      const rawImgTokens = rawOut !== null && amount(thoughts) && rawOut >= thoughts
        ? (hasCand
          ? (amount(u.candidatesTokenCount) && u.candidatesTokenCount + thoughts === rawOut ? u.candidatesTokenCount : null)
          : rawOut - thoughts)
        : null;
      const imgTokens = rawImgTokens !== null && (!part || rawImgTokens > 0) ? rawImgTokens : null;
      // 추론 토큰($3/MTok = 1x) + 이미지 출력 토큰($60/MTok = 20x) 정확 합산 후 원장에서 한 번만 올림
      const effOut = imgTokens !== null ? imgTokens * 20 + thoughts : null;
      const meter = usage(prompt, effOut);
      if (!part) return {b64: '', mime: 'image/png', usage: meter};
      return {b64: part.inlineData.data, mime: typeof part.inlineData.mimeType === 'string' ? part.inlineData.mimeType : 'image/png', usage: meter};
    }},
};
function designPrompt(value) {
  if (typeof value !== 'string' || !value.trim() || Buffer.byteLength(value) > DESIGN_MAX_PROMPT_BYTES) throw error('invalid_text', true);
  return value;
}
/* GA6: 생략했을 때만 기본값이다. 범위 밖의 값은 조용히 바꾸지 않고 예약 전에 거절한다 */
function designOutput(maxTokens) {
  if (maxTokens === undefined) return DESIGN_OUTPUT;
  if (!Number.isSafeInteger(maxTokens) || maxTokens < 256 || maxTokens > DESIGN_OUTPUT) throw error('invalid_max_tokens', true);
  return maxTokens;
}
/* GA10: 부른 쪽이 고른 기다림 한도(양의 정수, 종류별 최대) */
function designTimeout(kind, timeoutMs) {
  if (timeoutMs === undefined) return DESIGN_TIMEOUT[kind];
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > DESIGN_TIMEOUT[kind]) throw error('invalid_timeout', true);
  return timeoutMs;
}
function designSignal(signal) {
  if (signal !== undefined && signal !== null && !(signal instanceof AbortSignal)) throw error('invalid_signal', true);
  return signal ?? undefined;
}

// ───────────── GA9 · GB1 · GB2: 응답 JSON의 구조 검증(JSON Schema 부분집합) ─────────────
const SCHEMA_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object', 'null']);
const SCHEMA_KEYS = new Set(['type', 'required', 'properties', 'items', 'additionalProperties', 'minItems', 'maxItems', 'minLength', 'maxLength', 'minimum', 'maximum', 'enum', 'pattern', 'description', 'title']);
const plainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const nonNegInt = v => Number.isSafeInteger(v) && v >= 0;
function schemaShapeOK(schema, depth = 0) {
  if (!plainObject(schema) || depth > 16) return false;
  for (const k of Object.keys(schema)) if (!SCHEMA_KEYS.has(k)) return false;
  const types = schema.type === undefined ? [] : Array.isArray(schema.type) ? schema.type : [schema.type];
  // GB5: type이 빈 배열이면 어떤 값도 통과할 수 없는 깨진 스키마므로 예약 전에 거절한다
  if (Array.isArray(schema.type) && types.length === 0) return false;
  if (!types.every(t => SCHEMA_TYPES.has(t))) return false;
  if (schema.required !== undefined && !(Array.isArray(schema.required) && schema.required.every(k => typeof k === 'string'))) return false;
  if (schema.properties !== undefined && !(plainObject(schema.properties) && Object.values(schema.properties).every(s => schemaShapeOK(s, depth + 1)))) return false;
  if (schema.items !== undefined && !schemaShapeOK(schema.items, depth + 1)) return false;
  if (schema.additionalProperties !== undefined && typeof schema.additionalProperties !== 'boolean' && !schemaShapeOK(schema.additionalProperties, depth + 1)) return false;
  for (const k of ['minItems', 'maxItems', 'minLength', 'maxLength']) if (schema[k] !== undefined && !nonNegInt(schema[k])) return false;
  if (schema.minItems !== undefined && schema.maxItems !== undefined && schema.minItems > schema.maxItems) return false;
  if (schema.minLength !== undefined && schema.maxLength !== undefined && schema.minLength > schema.maxLength) return false;
  for (const k of ['minimum', 'maximum']) if (schema[k] !== undefined && (typeof schema[k] !== 'number' || !Number.isFinite(schema[k]))) return false;
  if (schema.minimum !== undefined && schema.maximum !== undefined && schema.minimum > schema.maximum) return false;
  if (schema.enum !== undefined && !(Array.isArray(schema.enum) && schema.enum.length > 0)) return false;
  if (schema.pattern !== undefined) {
    if (typeof schema.pattern !== 'string' || schema.pattern.length > 128) return false;
    try { new RegExp(schema.pattern); } catch { return false; }
  }
  if (schema.description !== undefined && typeof schema.description !== 'string') return false;
  if (schema.title !== undefined && typeof schema.title !== 'string') return false;
  return true;
}
/* 요청 전에 스키마를 새 객체로 다시 만든다(원본 참조 · 이상한 원형을 끊는다). 꼴이 틀리면 예약 전에 거절 */
function designSchema(schema) {
  if (schema === undefined || schema === null) return null;
  let copy;
  try {
    const text = JSON.stringify(schema);
    if (typeof text !== 'string' || Buffer.byteLength(text) > DESIGN_MAX_SCHEMA_BYTES) throw error('invalid_schema', true);
    copy = JSON.parse(text);
  } catch { throw error('invalid_schema', true); }
  if (!schemaShapeOK(copy)) throw error('invalid_schema', true);
  return copy;
}
/* GB1: 스키마를 공급자 요청 본문에도 싣고, 그 바이트까지 prepare() 입력 토큰 예약에 포함한다 */
function wirePrompt(question, shape) {
  if (!shape) return question;
  return `${question}\n\n[JSON 출력 형식: 아래 JSON Schema를 정확히 따르는 JSON만 반환하세요]\n${JSON.stringify(shape)}`;
}
function typeMatches(value, type) {
  switch (type) {
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'integer': return Number.isInteger(value);
    case 'boolean': return typeof value === 'boolean';
    case 'array': return Array.isArray(value);
    case 'object': return plainObject(value);
    case 'null': return value === null;
    default: return false;
  }
}
function matchesSchema(value, schema, depth = 0) {
  if (depth > 64) return false;
  if (!plainObject(schema)) return true;
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some(t => typeMatches(value, t))) return false;
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return false;
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) return false;
    if (schema.maxLength !== undefined && value.length > schema.maxLength) return false;
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value)) return false;
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) return false;
    if (schema.maximum !== undefined && value > schema.maximum) return false;
  }
  if (plainObject(value)) {
    if (Array.isArray(schema.required) && !schema.required.every(k => Object.hasOwn(value, k))) return false;
    const props = plainObject(schema.properties) ? schema.properties : null;
    for (const [k, v] of Object.entries(value)) {
      if (props && Object.hasOwn(props, k)) {
        if (!matchesSchema(v, props[k], depth + 1)) return false;
      } else if (schema.additionalProperties === false) {
        return false;
      } else if (plainObject(schema.additionalProperties)) {
        if (!matchesSchema(v, schema.additionalProperties, depth + 1)) return false;
      }
    }
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) return false;
    if (schema.maxItems !== undefined && value.length > schema.maxItems) return false;
    if (plainObject(schema.items) && !value.every(item => matchesSchema(item, schema.items, depth + 1))) return false;
  }
  return true;
}
/* 응답 글이 유효한 JSON이고 요청한 스키마를 충족하는지. 앞뒤 코드 울타리 하나는 벗겨 읽고, 통과하면 벗긴 JSON 글을 돌려준다(GB2) */
function extractSchemaJson(text, schema) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```[a-z0-9_-]*\s*\n?([\s\S]*?)\n?\s*```$/i);
  const body = fenced ? fenced[1].trim() : trimmed;
  let value;
  try { value = JSON.parse(body); } catch { return null; }
  return matchesSchema(value, schema) ? body : null;
}
function satisfiesSchema(text, schema) {
  return extractSchemaJson(text, schema) !== null;
}

const timedOut = (failure, signal) => failure?.name === 'TimeoutError' || failure?.name === 'AbortError' || signal?.aborted === true;
async function boundedDesignJSON(response, signal) {
  if (Number(response.headers.get('content-length')) > DESIGN_MAX_RESPONSE_BYTES) { await response.body?.cancel(); return null; }
  if (!response.body) return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > DESIGN_MAX_RESPONSE_BYTES) return null;
    chunks.push(chunk);
  }
  // 본문을 다 읽은 뒤에도 한도가 지났으면 늦은 답이다(부른 쪽은 이미 기다림을 끝냈다)
  if (signal?.aborted) throw Object.assign(new Error('TIMEOUT'), {name: 'TimeoutError'});
  return JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
}

function createSolioByokDesignProviders({fetch = globalThis.fetch} = {}) {
  if (typeof fetch !== 'function') throw error('transport_unavailable');
  async function post(provider, spec, key, endpoint, body, timeoutMs, outer) {
    if (typeof key !== 'string' || key.length > 512 || key !== key.trim() || !spec.keyFormat.test(key)) throw error('invalid_key', true);
    // 보내기 전에 부른 쪽이 이미 그만뒀으면 한 바이트도 보내지 않는다
    if (outer?.aborted) throw error('TIMEOUT', true);
    const timer = AbortSignal.timeout(timeoutMs);
    const signal = outer ? AbortSignal.any([timer, outer]) : timer;
    let response;
    try {
      response = await fetch(endpoint, {method: 'POST', headers: {'content-type': 'application/json', ...spec.headers(key)},
        redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal, body: JSON.stringify(body)});
    } catch (failure) {
      // GA10: 기다림 한도 · 부른 쪽 취소는 TIMEOUT으로 남긴다. 보냈을 수 있으면 과금 가능(unbilled=false)이다
      if (timedOut(failure, signal)) throw error('TIMEOUT', unsent(failure));
      throw error('provider_unavailable', unsent(failure));
    }
    let data = null;
    try { data = await boundedDesignJSON(response, signal); }
    catch (failure) {
      // 성공 응답의 본문을 읽다 한도가 지나면 이미 생성 · 과금됐을 수 있다. 거절 응답은 상태 번호가 판단한다
      if (response.ok && timedOut(failure, signal)) throw error('TIMEOUT', unsent(failure));
    }
    if (!response.ok) {
      const rejected = classifyProviderError({status: response.status, body: data}, provider);
      // GA4: 입력 · 권한 · 모델 검증 단계의 확정 4xx 거절(400 · 403 · 404 · 422)은 생성 전 거절이므로 무과금 해제한다
      rejected.unbilled = unbilledStatus(response.status) || [400, 403, 404, 422].includes(response.status)
        || ['invalid_key', 'invalid_api_key', 'insufficient_quota'].includes(rejected.code);
      throw rejected;
    }
    if (response.redirected || !data || typeof data !== 'object') throw error('invalid_provider_response');
    return data;
  }
  function designInputCap(spec, wired) {
    const base = inputCap(spec, wired);
    return spec.cacheWriteFactor ? Math.ceil(base * spec.cacheWriteFactor) : base;
  }
  function text(provider, spec) {
    return Object.freeze({
      prepare({prompt, maxTokens, schema, timeoutMs} = {}) {
        const question = designPrompt(prompt);
        const out = designOutput(maxTokens);
        const request = {text: question, out, timeoutMs: designTimeout('text', timeoutMs)};
        const shape = designSchema(schema);
        if (shape) request.schema = shape;
        const wired = wirePrompt(question, shape);
        return {request, rates: {...spec.prices}, maxTokens: caps(designInputCap(spec, wired), out), model: spec.id};
      },
      async execute({key, request, maxTokens, signal} = {}) {
        const question = designPrompt(request?.text);
        // GB3: request.out 누락·범위 밖은 예약 상한 없이 전송되지 않게 실행 단계에서도 반드시 검증한다
        if (request?.out === undefined) throw error('invalid_quote', true);
        const out = designOutput(request.out);
        const wait = designTimeout('text', request.timeoutMs);
        const shape = request.schema === undefined ? null : designSchema(request.schema);
        const wired = wirePrompt(question, shape);
        if (maxTokens?.inputTokens !== designInputCap(spec, wired) || maxTokens.outputTokens !== out) throw error('invalid_quote', true);
        const data = await post(provider, spec, key, spec.endpoint, spec.body(spec.id, wired, out), wait, designSignal(signal));
        const result = spec.unpack(data);
        const rawValue = typeof result.value === 'string' ? maskProviderResult(result.value, [key]) : '';
        // r7 GB1 · GB2 · r6 GB4: 무출력 거절은 무과금, 출력 한도 절단 · 필터 중단은 미완성 오류로 거절한다
        if (result.unbilledRefusal) throw error('AI_FORMAT', true);
        if (result.truncated) throw Object.assign(error('AI_TRUNCATED', false), {usage: result.usage ?? null});
        if (result.refused) throw Object.assign(error('AI_FORMAT', false), {usage: result.usage ?? null});
        // GA9 · GB2: 스키마를 어긴 답은 성공이 아니다. 통과하면 코드 울타리를 벗긴 순수 JSON 문자열을 돌려준다
        if (shape) {
          const cleanJson = extractSchemaJson(rawValue, shape);
          if (cleanJson === null) throw Object.assign(error('AI_FORMAT', false), {usage: result.usage ?? null});
          return {value: cleanJson, usage: result.usage};
        }
        // GA6: 스키마 없는 텍스트 요청도 표시할 본문이 비었으면 사용량은 정산하되 실패(AI_FORMAT)로 알린다
        if (!rawValue.trim()) throw Object.assign(error('AI_FORMAT', false), {usage: result.usage ?? null});
        return {value: rawValue, usage: result.usage};
      },
    });
  }
  function image(provider, spec) {
    const FMT_SET = new Set(['jpeg', 'png', 'webp']);
    return Object.freeze({
      prepare({prompt, size = '1024x1024', timeoutMs, outputFormat} = {}) {
        const question = designPrompt(prompt);
        if (Buffer.byteLength(question) > 4000) throw error('invalid_text', true);
        // GB4: 지원 목록에 없는 크기를 1024x1024로 조용히 바꾸지 않고 예약 전에 거절한다
        if (!IMAGE_SIZES.has(size)) throw error('invalid_size', true);
        if (outputFormat !== undefined && !FMT_SET.has(outputFormat)) throw error('invalid_request', true);
        const input = spec.flat ? 1 : Buffer.byteLength(question) + FRAMING_TOKENS;
        return {request: {text: question, size, timeoutMs: designTimeout('image', timeoutMs), ...(outputFormat ? {outputFormat} : {})}, rates: {...spec.prices},
          maxTokens: caps(input, spec.outputCap), model: spec.id};
      },
      async execute({key, request, maxTokens, signal} = {}) {
        const question = designPrompt(request?.text);
        // GB3: prepare()와 똑같이 4,000바이트 제한과 예약 입력 토큰 대조를 실행 단계에서도 강제한다
        if (Buffer.byteLength(question) > 4000) throw error('invalid_text', true);
        const expectedInput = spec.flat ? 1 : Buffer.byteLength(question) + FRAMING_TOKENS;
        if (!IMAGE_SIZES.has(request?.size) || maxTokens?.inputTokens !== expectedInput || maxTokens?.outputTokens !== spec.outputCap) throw error('invalid_quote', true);
        const wait = designTimeout('image', request.timeoutMs);
        const data = await post(provider, spec, key, spec.endpoint, spec.body(question, request.size), wait, designSignal(signal));
        const result = spec.unpack(data);
        // 그림 바이트는 문자열 가림(maskProviderResult)을 거치지 않게 Buffer로 따로 건넨다(base64 안의 우연한 글자 조합을 지우지 않는다)
        const bytes = result.b64 && /^[A-Za-z0-9+/=\s]+$/.test(result.b64) ? Buffer.from(result.b64, 'base64') : null;
        if (!bytes || !bytes.length) throw Object.assign(error('invalid_provider_response'), {usage: result.usage ?? null});
        return {value: '', binary: bytes, mime: result.mime, usage: result.usage};
      },
    });
  }
  return Object.freeze({
    claude: Object.freeze({text: text('claude', designText.claude)}),
    openai: Object.freeze({text: text('openai', designText.openai), image: image('openai', designImage.openai)}),
    gemini: Object.freeze({text: text('gemini', designText.gemini), image: image('gemini', designImage.gemini)}),
  });
}

module.exports = {createSolioByokProviders, createSolioByokDesignProviders, DESIGN_OUTPUT, DESIGN_TIMEOUT, satisfiesSchema};
